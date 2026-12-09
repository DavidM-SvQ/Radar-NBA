import type {
  NbaHeroicShotCountSummary,
  NbaHeroicShotEntry,
  NbaHeroicShotsResponse,
} from '../types/nba';
import {
  invalidateSwrCache,
  peekSwrCache,
  swrFetchJson,
} from './swrHttpClient';
export { translatePlayDescriptionEs } from './heroicPlayEs';

const HEROIC_SHOTS_SWR_KEY = 'nba:advanced:heroic-shots:all';
const CLIENT_FRESH_TTL_MS = 10 * 60 * 1000;
const CLIENT_STALE_TTL_MS = 30 * 60 * 1000;

function resolveTargetSeasonLabel(seasonToken?: string): string | null {
  if (!seasonToken || seasonToken === 'all' || seasonToken === 'continuous') {
    return null;
  }
  const clean = seasonToken.trim();
  if (clean === '2027' || clean === '2026-27') return '2026-27';
  if (clean === '2026' || clean === '2025-26') return '2025-26';
  if (clean === '2025' || clean === '2024-25') return '2024-25';
  if (clean === '2024' || clean === '2023-24') return '2023-24';
  return clean;
}

function buildCountsFromItems(items: NbaHeroicShotEntry[]): {
  playerCounts: Record<string, NbaHeroicShotCountSummary>;
  teamCounts: Record<string, NbaHeroicShotCountSummary>;
} {
  const playerCounts: Record<string, NbaHeroicShotCountSummary> = {};
  const teamCounts: Record<string, NbaHeroicShotCountSummary> = {};

  const ensure = (
    map: Record<string, NbaHeroicShotCountSummary>,
    key: string
  ) => {
    if (!key) return null;
    if (!map[key]) {
      map[key] = { buzzerBeaters: 0, gameWinners: 0, otTyingBuzzers: 0 };
    }
    return map[key];
  };

  for (const shot of items) {
    const pBucket = ensure(playerCounts, String(shot.playerId || ''));
    const tIdBucket = ensure(teamCounts, String(shot.teamId || ''));
    const tAbbrBucket = ensure(
      teamCounts,
      String(shot.teamAbbr || '').toUpperCase()
    );
    const inc = (b: NbaHeroicShotCountSummary | null) => {
      if (!b) return;
      if (shot.shotType === 'buzzer_beater') {
        b.buzzerBeaters += 1;
        b.gameWinners += 1;
      } else if (shot.shotType === 'game_winner') {
        b.gameWinners += 1;
      } else if (shot.shotType === 'ot_tying_buzzer') {
        b.otTyingBuzzers += 1;
      }
    };
    inc(pBucket);
    inc(tIdBucket);
    inc(tAbbrBucket);
  }

  return { playerCounts, teamCounts };
}

function sliceHeroicResponseForSeason(
  allPayload: NbaHeroicShotsResponse,
  seasonToken?: string
): NbaHeroicShotsResponse {
  const targetLabel = resolveTargetSeasonLabel(seasonToken);
  if (!targetLabel) {
    return allPayload;
  }
  const filteredItems = (allPayload.items || []).filter(
    (item) => item.seasonLabel === targetLabel
  );
  const { playerCounts, teamCounts } = buildCountsFromItems(filteredItems);
  return {
    season: targetLabel,
    generatedAt: allPayload.generatedAt,
    totalEvents: filteredItems.length,
    items: filteredItems,
    playerCounts,
    teamCounts,
  };
}

export function peekCachedHeroicShots(
  seasonToken?: string
): NbaHeroicShotsResponse | null {
  const cached = peekSwrCache<NbaHeroicShotsResponse>(HEROIC_SHOTS_SWR_KEY, {
    allowStale: true,
  });
  return cached ? sliceHeroicResponseForSeason(cached, seasonToken) : null;
}

export function invalidateHeroicShotsClientCache(): void {
  invalidateSwrCache(HEROIC_SHOTS_SWR_KEY);
}

/**
 * Cliente compartido con caché SWR y deduplicación en vuelo:
 * consulta el archivo completo (`season=all`) una única vez y filtra cualquier temporada en cliente,
 * evitando peticiones repetidas entre Equipos, Jugadores, Explorador Analítico y Buzzer Beaters.
 */
export async function fetchSharedHeroicShots(
  seasonToken?: string,
  forceRefresh = false
): Promise<NbaHeroicShotsResponse> {
  const params = new URLSearchParams({ season: 'all' });
  if (forceRefresh) params.set('refresh', '1');

  const payload = await swrFetchJson<NbaHeroicShotsResponse>({
    key: HEROIC_SHOTS_SWR_KEY,
    url: `/api/nba/advanced/heroic-shots?${params.toString()}`,
    freshTtlMs: CLIENT_FRESH_TTL_MS,
    staleTtlMs: CLIENT_STALE_TTL_MS,
    forceRefresh,
    fallbackErrorMessage:
      'No se pudo cargar el archivo histórico de Buzzer Beaters y Game Winners.',
  });
  return sliceHeroicResponseForSeason(payload, seasonToken);
}
