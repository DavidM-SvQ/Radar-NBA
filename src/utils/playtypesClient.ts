import type { NbaPlaytypeEntitySummary } from '../types/nba';
import { swrFetchJson } from './swrHttpClient';

export interface PlaytypesBundlePayload {
  seasonToken: string;
  teamItems: NbaPlaytypeEntitySummary[];
  playerItems: NbaPlaytypeEntitySummary[];
  fetchedAt: number;
}

const bundleCache = new Map<string, PlaytypesBundlePayload>();
const inflightMap = new Map<string, Promise<PlaytypesBundlePayload>>();

export function peekCachedPlaytypesBundle(
  seasonToken = '2027'
): PlaytypesBundlePayload | null {
  return bundleCache.get(seasonToken) ?? null;
}

export async function fetchSharedPlaytypesBundle(
  seasonToken = '2027',
  forceRefresh = false
): Promise<PlaytypesBundlePayload> {
  if (!forceRefresh) {
    const cached = bundleCache.get(seasonToken);
    if (cached) return cached;
    const inflight = inflightMap.get(seasonToken);
    if (inflight) return inflight;
  }

  const task = (async () => {
    const [teamRes, playerRes] = await Promise.all([
      swrFetchJson<{ items?: NbaPlaytypeEntitySummary[] }>({
        key: `playtypes:team:${seasonToken}`,
        url: `/api/nba/advanced/teams?category=playtypes&season=${encodeURIComponent(
          seasonToken
        )}`,
        freshTtlMs: 30 * 60 * 1000,
        forceRefresh,
      }).catch(() => ({ items: [] as NbaPlaytypeEntitySummary[] })),
      swrFetchJson<{ items?: NbaPlaytypeEntitySummary[] }>({
        key: `playtypes:player:${seasonToken}`,
        url: `/api/nba/advanced/players?category=playtypes&season=${encodeURIComponent(
          seasonToken
        )}`,
        freshTtlMs: 30 * 60 * 1000,
        forceRefresh,
      }).catch(() => ({ items: [] as NbaPlaytypeEntitySummary[] })),
    ]);

    const payload: PlaytypesBundlePayload = {
      seasonToken,
      teamItems: Array.isArray(teamRes?.items) ? teamRes.items : [],
      playerItems: Array.isArray(playerRes?.items) ? playerRes.items : [],
      fetchedAt: Date.now(),
    };
    bundleCache.set(seasonToken, payload);
    return payload;
  })().finally(() => {
    inflightMap.delete(seasonToken);
  });

  inflightMap.set(seasonToken, task);
  return task;
}
