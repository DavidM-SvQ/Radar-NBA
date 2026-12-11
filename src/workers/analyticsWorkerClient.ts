import type {
  AutoStreaksConfigValues,
  PlayerSummary,
  TeamSummary,
  ThresholdSettings,
} from '../types/nba';
import type { StreakSeasonReferenceSlices } from '../utils/autoStreaksEngine';
import type {
  CorrelationEntityStatsRow,
  CorrelationMatrixOutput,
  CorrelationMetricDescriptor,
} from '../utils/correlationMatrixEngine';
import type {
  AnalyticsBundleResponsePayload,
  AnalyticsWorkerInboundMessage,
  AnalyticsWorkerOutboundMessage,
  CorrelationMatrixResponsePayload,
} from './analytics.worker';

export interface RunAnalyticsBundleParams {
  players: PlayerSummary[];
  teams: TeamSummary[];
  seasonReferenceSlices: StreakSeasonReferenceSlices;
  settings: ThresholdSettings;
  autoStreaksConfig: AutoStreaksConfigValues;
  needStreaks: boolean;
  needAnomalies: boolean;
  needBreakouts: boolean;
  needConsistency: boolean;
}

export interface RunCorrelationMatrixParams {
  entityStatsRows: CorrelationEntityStatsRow[];
  metricDefs: CorrelationMetricDescriptor[];
  targetDef: {
    id: string;
    lowerIsBetter?: boolean;
  };
  rankingSourceDefs: CorrelationMetricDescriptor[];
}

interface PendingResolver {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
}

let workerInstance: Worker | null = null;
let workerDisabled = false;
let nextRequestId = 1;
const pendingRequests = new Map<number, PendingResolver>();

// Reference-identity tracking so unchanged datasets are never re-cloned across postMessage
let datasetVersionCounter = 0;
let lastSyncedPlayersRef: PlayerSummary[] | null = null;
let lastSyncedTeamsRef: TeamSummary[] | null = null;
let lastSyncedSlicesRef: StreakSeasonReferenceSlices | null = null;

let corrRowsVersionCounter = 0;
let lastSyncedCorrRowsRef: CorrelationEntityStatsRow[] | null = null;

function resetWorkerState(): void {
  if (workerInstance) {
    try {
      workerInstance.terminate();
    } catch {
      // ignore termination errors
    }
    workerInstance = null;
  }
  lastSyncedPlayersRef = null;
  lastSyncedTeamsRef = null;
  lastSyncedSlicesRef = null;
  lastSyncedCorrRowsRef = null;

  for (const [, pending] of pendingRequests) {
    pending.reject(new Error('Analytics Web Worker reset'));
  }
  pendingRequests.clear();
}

function getOrCreateWorker(): Worker | null {
  if (workerDisabled || typeof Worker === 'undefined') return null;
  if (workerInstance) return workerInstance;

  try {
    const worker = new Worker(new URL('./analytics.worker.ts', import.meta.url), {
      type: 'module',
    });

    worker.onmessage = (event: MessageEvent<AnalyticsWorkerOutboundMessage>) => {
      const msg = event.data;
      if (!msg) return;
      const pending = pendingRequests.get(msg.requestId);
      if (!pending) return;
      pendingRequests.delete(msg.requestId);

      if (msg.type === 'WORKER_ERROR') {
        pending.reject(new Error(msg.error));
      } else if (msg.type === 'ANALYTICS_BUNDLE_RESULT') {
        pending.resolve(msg.payload);
      } else if (msg.type === 'CORRELATION_MATRIX_RESULT') {
        pending.resolve(msg.payload);
      }
    };

    worker.onerror = () => {
      workerDisabled = true;
      resetWorkerState();
    };

    workerInstance = worker;
    return worker;
  } catch {
    workerDisabled = true;
    return null;
  }
}

async function runAnalyticsBundleFallback(
  params: RunAnalyticsBundleParams,
): Promise<AnalyticsBundleResponsePayload> {
  const {
    computeConsistencyTable,
    detectActiveStreaks,
    detectAnomalies,
    detectTrendBreakouts,
  } = await import('../utils/analytics');
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const out: AnalyticsBundleResponsePayload = { durationMs: 0 };

  const needsSharedStreaks =
    params.needStreaks || params.needAnomalies || params.needBreakouts;

  const streaks = needsSharedStreaks
    ? detectActiveStreaks(
        params.players,
        params.teams,
        params.autoStreaksConfig.minStreakGames,
        params.settings.windowSize,
        params.seasonReferenceSlices,
        params.autoStreaksConfig,
      )
    : [];

  if (params.needStreaks) {
    out.streaks = streaks;
  }
  if (params.needAnomalies) {
    out.anomalies = detectAnomalies(
      params.players,
      params.teams,
      params.settings,
      streaks,
    );
  }
  if (params.needBreakouts) {
    out.trendBreakouts = detectTrendBreakouts(
      params.players,
      params.settings,
      streaks,
    );
  }
  if (params.needConsistency) {
    out.consistencyRows = computeConsistencyTable(
      params.players,
      params.settings.minMinutes,
      params.settings.windowSize,
    );
  }

  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  out.durationMs = Math.round((now - t0) * 10) / 10;
  return out;
}

async function runCorrelationMatrixFallback(
  params: RunCorrelationMatrixParams,
): Promise<CorrelationMatrixOutput> {
  const { computeCorrelationMatrixPayload } = await import(
    '../utils/correlationMatrixEngine'
  );
  return computeCorrelationMatrixPayload(params);
}

/**
 * Executes heavy NBA client analytics (`detectActiveStreaks`, `detectAnomalies`,
 * `detectTrendBreakouts`, `computeConsistencyTable`) off the main thread in a
 * dedicated Web Worker, with reference-based dataset caching and automatic
 * main-thread fallback if Workers are unavailable.
 */
export async function runAnalyticsBundleInWorker(
  params: RunAnalyticsBundleParams,
): Promise<AnalyticsBundleResponsePayload> {
  if (
    !params.needStreaks &&
    !params.needAnomalies &&
    !params.needBreakouts &&
    !params.needConsistency
  ) {
    return { durationMs: 0 };
  }

  const worker = getOrCreateWorker();
  if (!worker) {
    return runAnalyticsBundleFallback(params);
  }

  try {
    const datasetChanged =
      lastSyncedPlayersRef !== params.players ||
      lastSyncedTeamsRef !== params.teams ||
      lastSyncedSlicesRef !== params.seasonReferenceSlices;

    if (datasetChanged) {
      datasetVersionCounter += 1;
      lastSyncedPlayersRef = params.players;
      lastSyncedTeamsRef = params.teams;
      lastSyncedSlicesRef = params.seasonReferenceSlices;

      const syncMsg: AnalyticsWorkerInboundMessage = {
        type: 'SYNC_DATASET',
        datasetVersion: datasetVersionCounter,
        players: params.players,
        teams: params.teams,
        seasonReferenceSlices: params.seasonReferenceSlices,
      };
      worker.postMessage(syncMsg);
    }

    const requestId = nextRequestId++;
    const reqMsg: AnalyticsWorkerInboundMessage = {
      type: 'COMPUTE_ANALYTICS_BUNDLE',
      requestId,
      payload: {
        datasetVersion: datasetVersionCounter,
        settings: params.settings,
        autoStreaksConfig: params.autoStreaksConfig,
        needStreaks: params.needStreaks,
        needAnomalies: params.needAnomalies,
        needBreakouts: params.needBreakouts,
        needConsistency: params.needConsistency,
      },
    };

    const result = await new Promise<AnalyticsBundleResponsePayload>(
      (resolve, reject) => {
        pendingRequests.set(requestId, {
          resolve: resolve as (v: unknown) => void,
          reject,
        });
        worker.postMessage(reqMsg);
      },
    );
    return result;
  } catch {
    return runAnalyticsBundleFallback(params);
  }
}

/**
 * Executes the multi-layer N×N correlation matrix and target-metric ranking
 * inside the dedicated analytics Web Worker, caching `entityStatsRows` by reference
 * so switching packs or target metrics avoids cloning row arrays.
 */
export async function runCorrelationMatrixInWorker(
  params: RunCorrelationMatrixParams,
): Promise<CorrelationMatrixOutput> {
  const worker = getOrCreateWorker();
  if (!worker) {
    return runCorrelationMatrixFallback(params);
  }

  try {
    if (lastSyncedCorrRowsRef !== params.entityStatsRows) {
      corrRowsVersionCounter += 1;
      lastSyncedCorrRowsRef = params.entityStatsRows;
      const syncMsg: AnalyticsWorkerInboundMessage = {
        type: 'SYNC_CORRELATION_ROWS',
        rowsVersion: corrRowsVersionCounter,
        rows: params.entityStatsRows,
      };
      worker.postMessage(syncMsg);
    }

    const requestId = nextRequestId++;
    const reqMsg: AnalyticsWorkerInboundMessage = {
      type: 'COMPUTE_CORRELATION_MATRIX',
      requestId,
      payload: {
        rowsVersion: corrRowsVersionCounter,
        metricDefs: params.metricDefs,
        targetDef: params.targetDef,
        rankingSourceDefs: params.rankingSourceDefs,
      },
    };

    const response = await new Promise<CorrelationMatrixResponsePayload>(
      (resolve, reject) => {
        pendingRequests.set(requestId, {
          resolve: resolve as (v: unknown) => void,
          reject,
        });
        worker.postMessage(reqMsg);
      },
    );
    return response.result;
  } catch {
    return runCorrelationMatrixFallback(params);
  }
}
