import type {
  DraftHistoryPayload,
  DraftPickTier,
  FutureDraftPickCategory,
  FutureDraftPicksPayload,
} from '../types/nba';
import {
  invalidateSwrCache,
  peekSwrCache,
  swrFetchJson,
} from './swrHttpClient';

const DRAFT_HISTORY_SWR_KEY = 'nba:draft:history';
const FUTURE_PICKS_SWR_KEY = 'nba:draft:future-picks';
const CLIENT_FRESH_TTL_MS = 15 * 60 * 1000;
const CLIENT_STALE_TTL_MS = 45 * 60 * 1000;

function isValidFuturePicksPayload(data: FutureDraftPicksPayload): boolean {
  const samplePick = data.teams?.[0]?.picks?.[0];
  return !samplePick || Boolean(samplePick.explanationEs);
}

export function peekCachedDraftHistoryClient(): DraftHistoryPayload | null {
  return peekSwrCache<DraftHistoryPayload>(DRAFT_HISTORY_SWR_KEY, {
    allowStale: true,
  });
}

export function invalidateDraftClientsCache(): void {
  invalidateSwrCache('nba:draft:*');
}

export async function fetchDraftHistoryClient(
  forceRefresh = false
): Promise<DraftHistoryPayload> {
  return swrFetchJson<DraftHistoryPayload>({
    key: DRAFT_HISTORY_SWR_KEY,
    url: forceRefresh
      ? '/api/nba/draft/history?refresh=1'
      : '/api/nba/draft/history',
    freshTtlMs: CLIENT_FRESH_TTL_MS,
    staleTtlMs: CLIENT_STALE_TTL_MS,
    forceRefresh,
    fallbackErrorMessage:
      'No se pudo cargar el archivo histórico del Draft NBA.',
  });
}

export function peekCachedFutureDraftPicksClient(): FutureDraftPicksPayload | null {
  return peekSwrCache<FutureDraftPicksPayload>(FUTURE_PICKS_SWR_KEY, {
    allowStale: true,
    validate: isValidFuturePicksPayload,
  });
}

export async function fetchFutureDraftPicksClient(
  forceRefresh = false
): Promise<FutureDraftPicksPayload> {
  return swrFetchJson<FutureDraftPicksPayload>({
    key: FUTURE_PICKS_SWR_KEY,
    url: forceRefresh
      ? '/api/nba/draft/future-picks?refresh=1'
      : '/api/nba/draft/future-picks',
    freshTtlMs: CLIENT_FRESH_TTL_MS,
    staleTtlMs: CLIENT_STALE_TTL_MS,
    forceRefresh,
    validate: isValidFuturePicksPayload,
    fallbackErrorMessage:
      'No se pudo cargar el inventario de rondas futuras.',
  });
}

export function getFuturePickCategoryMeta(category: FutureDraftPickCategory): {
  label: string;
  shortLabel: string;
  textClass: string;
  bgClass: string;
} {
  switch (category) {
    case 'own':
      return {
        label: 'Propia sin cargas',
        shortLabel: 'Propia',
        textClass: 'text-emerald-300',
        bgClass: 'bg-emerald-500/15 border-emerald-500/35',
      };
    case 'incoming':
      return {
        label: 'Recibida de otra franquicia',
        shortLabel: 'Recibida',
        textClass: 'text-sky-300',
        bgClass: 'bg-sky-500/15 border-sky-500/35',
      };
    case 'swap_favorable':
      return {
        label: 'Derecho de Swap favorable',
        shortLabel: 'Swap +',
        textClass: 'text-amber-300',
        bgClass: 'bg-amber-500/15 border-amber-500/35',
      };
    case 'swap_encumbered':
      return {
        label: 'Sujeta a intercambio (Swap −) de otro equipo',
        shortLabel: 'Swap −',
        textClass: 'text-orange-300',
        bgClass: 'bg-orange-500/15 border-orange-500/35',
      };
    case 'outgoing':
    default:
      return {
        label: 'Traspasada / Cedida',
        shortLabel: 'Cedida',
        textClass: 'text-rose-300',
        bgClass: 'bg-rose-500/15 border-rose-500/30',
      };
  }
}

export function getDraftTierMeta(tier: DraftPickTier): {
  labelEs: string;
  shortLabel: string;
  textClass: string;
  borderClass: string;
} {
  switch (tier) {
    case 'lottery':
      return {
        labelEs: 'Lotería (Top 14)',
        shortLabel: 'Lotería',
        textClass: 'text-amber-300',
        borderClass: 'border-amber-400/35',
      };
    case 'first_round':
      return {
        labelEs: '1ª Ronda (15–30)',
        shortLabel: '1ª Ronda',
        textClass: 'text-sky-300',
        borderClass: 'border-sky-400/35',
      };
    case 'second_round':
    default:
      return {
        labelEs: '2ª Ronda (31+)',
        shortLabel: '2ª Ronda',
        textClass: 'text-emerald-400',
        borderClass: 'border-emerald-400/35',
      };
  }
}

export function formatDraftTradeNoteEs(note: string | null | undefined): string {
  const raw = String(note || '').trim();
  if (!raw) return '';
  return raw
    .replace(/^Rights traded to /i, 'Derechos traspasados a ')
    .replace(/^Traded to /i, 'Traspasado a ')
    .replace(/^Draft rights traded to /i, 'Derechos traspasados a ')
    .replace(/^From /i, 'Vía ');
}

