import type { GameDayShotMapPayload, GameShotMapPayload } from '../types/nba';
import {
  sanitizeGameDayShotMapPayload,
  sanitizeGameShotMapPayload,
} from './shotZonesMapEngine';
import { peekSwrCache, swrFetchJson } from './swrHttpClient';

function gameShotMapCacheKey(eventId: string): string {
  return `nba:game-shotmap:v1:${eventId}`;
}

function gameDayShotMapCacheKey(date?: string): string {
  return `nba:gameday-shotmap:v1:${date ? date.slice(0, 10) : 'latest'}`;
}

export function peekCachedGameShotMapClient(eventId: string): GameShotMapPayload | null {
  if (!eventId) return null;
  const cached = peekSwrCache<GameShotMapPayload>(gameShotMapCacheKey(eventId));
  return cached ? sanitizeGameShotMapPayload(cached) : null;
}

export async function fetchGameShotMapClient(
  eventId: string,
  forceRefresh = false
): Promise<GameShotMapPayload> {
  const qs = forceRefresh ? '?refresh=1' : '';
  const payload = await swrFetchJson<GameShotMapPayload>({
    key: gameShotMapCacheKey(eventId),
    url: `/api/nba/game/${encodeURIComponent(eventId)}/shotmap${qs}`,
    freshTtlMs: 10 * 60 * 1000,
    staleTtlMs: 60 * 60 * 1000,
    forceRefresh,
    timeoutMs: 25_000,
    fallbackErrorMessage: 'No se pudo cargar el mapa de disparos del partido.',
  });
  return sanitizeGameShotMapPayload(payload);
}

export function peekCachedGameDayShotMapClient(date?: string): GameDayShotMapPayload | null {
  const cached = peekSwrCache<GameDayShotMapPayload>(gameDayShotMapCacheKey(date));
  return cached ? sanitizeGameDayShotMapPayload(cached) : null;
}

export async function fetchGameDayShotMapClient(
  date?: string,
  forceRefresh = false
): Promise<GameDayShotMapPayload> {
  const params = new URLSearchParams();
  if (date) params.set('date', date.slice(0, 10));
  if (forceRefresh) params.set('refresh', '1');
  const qs = params.toString() ? `?${params.toString()}` : '';
  const payload = await swrFetchJson<GameDayShotMapPayload>({
    key: gameDayShotMapCacheKey(date),
    url: `/api/nba/gameday/shotmap${qs}`,
    freshTtlMs: 10 * 60 * 1000,
    staleTtlMs: 60 * 60 * 1000,
    forceRefresh,
    timeoutMs: 45_000,
    fallbackErrorMessage: 'No se pudo cargar el mapa de disparos de la jornada.',
  });
  return sanitizeGameDayShotMapPayload(payload);
}
