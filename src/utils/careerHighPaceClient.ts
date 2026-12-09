import type {
  CareerHighPaceResponse,
  CareerPacePlayerEntry,
} from './careerHighPaceConfig';
import {
  invalidateSwrCache,
  peekSwrCache,
  swrFetchJson,
} from './swrHttpClient';

const CAREER_PACE_SWR_KEY = 'nba:history:career-pace';
const CLIENT_FRESH_TTL_MS = 5 * 60 * 1000;
const CLIENT_STALE_TTL_MS = 20 * 60 * 1000;

export function getCachedCareerHighPace(): CareerHighPaceResponse | null {
  return peekSwrCache<CareerHighPaceResponse>(CAREER_PACE_SWR_KEY, {
    allowStale: true,
  });
}

export function invalidateCareerHighPaceClientCache(): void {
  invalidateSwrCache(CAREER_PACE_SWR_KEY);
}

export async function fetchCareerHighPaceCached(
  forceRefresh = false
): Promise<CareerHighPaceResponse> {
  return swrFetchJson<CareerHighPaceResponse>({
    key: CAREER_PACE_SWR_KEY,
    url: '/api/nba/history/career-pace',
    freshTtlMs: CLIENT_FRESH_TTL_MS,
    staleTtlMs: CLIENT_STALE_TTL_MS,
    forceRefresh,
    fetchInit: { method: 'GET', cache: 'no-store' },
    fallbackErrorMessage:
      'No se pudo cargar el radar de ritmo de Career High.',
  });
}

export function buildCareerPaceByPlayerIdMap(
  payload: CareerHighPaceResponse | null
): Map<string, CareerPacePlayerEntry> {
  const map = new Map<string, CareerPacePlayerEntry>();
  if (!payload || !Array.isArray(payload.players)) return map;
  for (const entry of payload.players) {
    map.set(entry.playerId, entry);
  }
  return map;
}
