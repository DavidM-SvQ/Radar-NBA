import type {
  AnomalySignal,
  AutoStreaksConfigValues,
  ConsistencyEntry,
  PlayerSummary,
  StreakEntry,
  TeamSummary,
  ThresholdSettings,
  TrendBreakoutAlert,
} from '../types/nba';
import type { StreakSeasonReferenceSlices } from '../utils/autoStreaksEngine';
import {
  computeConsistencyTable,
  detectActiveStreaks,
  detectAnomalies,
  detectTrendBreakouts,
} from '../utils/analytics';
import {
  computeCorrelationMatrixPayload,
  type CorrelationEntityStatsRow,
  type CorrelationMatrixOutput,
  type CorrelationMetricDescriptor,
} from '../utils/correlationMatrixEngine';

export interface AnalyticsBundleRequestPayload {
  datasetVersion: number;
  settings: ThresholdSettings;
  autoStreaksConfig: AutoStreaksConfigValues;
  needStreaks: boolean;
  needAnomalies: boolean;
  needBreakouts: boolean;
  needConsistency: boolean;
}

export interface AnalyticsBundleResponsePayload {
  streaks?: StreakEntry[];
  anomalies?: AnomalySignal[];
  trendBreakouts?: TrendBreakoutAlert[];
  consistencyRows?: ConsistencyEntry[];
  durationMs: number;
}

export interface CorrelationMatrixRequestPayload {
  rowsVersion: number;
  metricDefs: CorrelationMetricDescriptor[];
  targetDef: {
    id: string;
    lowerIsBetter?: boolean;
  };
  rankingSourceDefs: CorrelationMetricDescriptor[];
}

export interface CorrelationMatrixResponsePayload {
  result: CorrelationMatrixOutput;
  durationMs: number;
}

export type AnalyticsWorkerInboundMessage =
  | {
      type: 'SYNC_DATASET';
      datasetVersion: number;
      players: PlayerSummary[];
      teams: TeamSummary[];
      seasonReferenceSlices: StreakSeasonReferenceSlices;
    }
  | {
      type: 'COMPUTE_ANALYTICS_BUNDLE';
      requestId: number;
      payload: AnalyticsBundleRequestPayload;
    }
  | {
      type: 'SYNC_CORRELATION_ROWS';
      rowsVersion: number;
      rows: CorrelationEntityStatsRow[];
    }
  | {
      type: 'COMPUTE_CORRELATION_MATRIX';
      requestId: number;
      payload: CorrelationMatrixRequestPayload;
    };

export type AnalyticsWorkerOutboundMessage =
  | {
      type: 'ANALYTICS_BUNDLE_RESULT';
      requestId: number;
      payload: AnalyticsBundleResponsePayload;
    }
  | {
      type: 'CORRELATION_MATRIX_RESULT';
      requestId: number;
      payload: CorrelationMatrixResponsePayload;
    }
  | {
      type: 'WORKER_ERROR';
      requestId: number;
      error: string;
    };

let cachedDatasetVersion = -1;
let cachedPlayers: PlayerSummary[] = [];
let cachedTeams: TeamSummary[] = [];
let cachedSeasonSlices: StreakSeasonReferenceSlices = {};

let cachedStreaksKey = '';
let cachedStreaksValue: StreakEntry[] = [];

let cachedCorrRowsVersion = -1;
let cachedCorrRows: CorrelationEntityStatsRow[] = [];

function buildStreaksCacheKey(
  datasetVersion: number,
  windowSize: number,
  autoStreaksConfig: AutoStreaksConfigValues,
): string {
  return `${datasetVersion}|${windowSize}|${JSON.stringify(autoStreaksConfig)}`;
}

const workerScope = self as unknown as {
  onmessage: ((ev: MessageEvent<AnalyticsWorkerInboundMessage>) => void) | null;
  postMessage: (message: AnalyticsWorkerOutboundMessage) => void;
};

workerScope.onmessage = (event: MessageEvent<AnalyticsWorkerInboundMessage>) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === 'SYNC_DATASET') {
    cachedDatasetVersion = msg.datasetVersion;
    cachedPlayers = msg.players;
    cachedTeams = msg.teams;
    cachedSeasonSlices = msg.seasonReferenceSlices;
    cachedStreaksKey = '';
    cachedStreaksValue = [];
    return;
  }

  if (msg.type === 'SYNC_CORRELATION_ROWS') {
    cachedCorrRowsVersion = msg.rowsVersion;
    cachedCorrRows = msg.rows;
    return;
  }

  if (msg.type === 'COMPUTE_ANALYTICS_BUNDLE') {
    const { requestId, payload } = msg;
    const t0 = performance.now();
    try {
      if (payload.datasetVersion !== cachedDatasetVersion) {
        throw new Error(
          `Dataset version mismatch in worker (${payload.datasetVersion} !== ${cachedDatasetVersion})`,
        );
      }

      const out: AnalyticsBundleResponsePayload = {
        durationMs: 0,
      };

      const needsSharedStreaks =
        payload.needStreaks || payload.needAnomalies || payload.needBreakouts;

      let resolvedStreaks: StreakEntry[] = cachedStreaksValue;
      if (needsSharedStreaks) {
        const key = buildStreaksCacheKey(
          payload.datasetVersion,
          payload.settings.windowSize,
          payload.autoStreaksConfig,
        );
        if (cachedStreaksKey !== key) {
          resolvedStreaks = detectActiveStreaks(
            cachedPlayers,
            cachedTeams,
            payload.autoStreaksConfig.minStreakGames,
            payload.settings.windowSize,
            cachedSeasonSlices,
            payload.autoStreaksConfig,
          );
          cachedStreaksKey = key;
          cachedStreaksValue = resolvedStreaks;
        }
        if (payload.needStreaks) {
          out.streaks = resolvedStreaks;
        }
      }

      if (payload.needAnomalies) {
        out.anomalies = detectAnomalies(
          cachedPlayers,
          cachedTeams,
          payload.settings,
          resolvedStreaks,
        );
      }

      if (payload.needBreakouts) {
        out.trendBreakouts = detectTrendBreakouts(
          cachedPlayers,
          payload.settings,
          resolvedStreaks,
        );
      }

      if (payload.needConsistency) {
        out.consistencyRows = computeConsistencyTable(
          cachedPlayers,
          payload.settings.minMinutes,
          payload.settings.windowSize,
        );
      }

      out.durationMs = Math.round((performance.now() - t0) * 10) / 10;

      workerScope.postMessage({
        type: 'ANALYTICS_BUNDLE_RESULT',
        requestId,
        payload: out,
      });
    } catch (err) {
      workerScope.postMessage({
        type: 'WORKER_ERROR',
        requestId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  if (msg.type === 'COMPUTE_CORRELATION_MATRIX') {
    const { requestId, payload } = msg;
    const t0 = performance.now();
    try {
      if (payload.rowsVersion !== cachedCorrRowsVersion) {
        throw new Error(
          `Correlation rows version mismatch in worker (${payload.rowsVersion} !== ${cachedCorrRowsVersion})`,
        );
      }
      const result = computeCorrelationMatrixPayload({
        entityStatsRows: cachedCorrRows,
        metricDefs: payload.metricDefs,
        targetDef: payload.targetDef,
        rankingSourceDefs: payload.rankingSourceDefs,
      });
      workerScope.postMessage({
        type: 'CORRELATION_MATRIX_RESULT',
        requestId,
        payload: {
          result,
          durationMs: Math.round((performance.now() - t0) * 10) / 10,
        },
      });
    } catch (err) {
      workerScope.postMessage({
        type: 'WORKER_ERROR',
        requestId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
};
