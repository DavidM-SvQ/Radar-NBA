import type {
  ZeroCostAnalyticsPayload,
  ZeroCostPlayerRow,
  ZeroCostTeamRow,
} from '../types/nba';
import { peekSwrCache, swrFetchJson } from './swrHttpClient';

const ZERO_COST_ENDPOINT = '/api/nba/analytics/zero-cost';
const ZERO_COST_SWR_KEY = 'radarnba:zero-cost-analytics:v1';
const ZERO_COST_TTL_MS = 5 * 60 * 1000;

export interface IndexedZeroCostAnalytics {
  payload: ZeroCostAnalyticsPayload;
  playersById: Record<string, ZeroCostPlayerRow>;
  teamsById: Record<string, ZeroCostTeamRow>;
  teamsByAbbr: Record<string, ZeroCostTeamRow>;
}

const indexWeakCache = new WeakMap<ZeroCostAnalyticsPayload, IndexedZeroCostAnalytics>();

export function indexZeroCostPayload(
  payload: ZeroCostAnalyticsPayload
): IndexedZeroCostAnalytics {
  const existing = indexWeakCache.get(payload);
  if (existing) return existing;

  const playersById: Record<string, ZeroCostPlayerRow> = {};
  for (const p of payload.players || []) {
    playersById[String(p.playerId)] = p;
  }
  const teamsById: Record<string, ZeroCostTeamRow> = {};
  const teamsByAbbr: Record<string, ZeroCostTeamRow> = {};
  for (const t of payload.teams || []) {
    teamsById[String(t.teamId)] = t;
    teamsByAbbr[String(t.teamAbbr).toUpperCase()] = t;
  }

  const indexed: IndexedZeroCostAnalytics = {
    payload,
    playersById,
    teamsById,
    teamsByAbbr,
  };
  indexWeakCache.set(payload, indexed);
  return indexed;
}

export function peekCachedZeroCostAnalytics(): IndexedZeroCostAnalytics | null {
  const raw = peekSwrCache<ZeroCostAnalyticsPayload>(ZERO_COST_SWR_KEY);
  return raw ? indexZeroCostPayload(raw) : null;
}

export async function fetchZeroCostAnalyticsClient(
  forceRefresh = false
): Promise<IndexedZeroCostAnalytics> {
  const url = forceRefresh ? `${ZERO_COST_ENDPOINT}?refresh=1` : ZERO_COST_ENDPOINT;
  const payload = await swrFetchJson<ZeroCostAnalyticsPayload>({
    key: ZERO_COST_SWR_KEY,
    url,
    freshTtlMs: ZERO_COST_TTL_MS,
    forceRefresh,
  });
  return indexZeroCostPayload(payload);
}
