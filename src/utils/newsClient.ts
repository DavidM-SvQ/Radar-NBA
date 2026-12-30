import type { LeagueNewsPayload, NbaNewsCategory } from '../types/nba';
import {
  invalidateSwrCache,
  peekSwrCache,
  swrFetchJson,
} from './swrHttpClient';

const NEWS_SWR_KEY = 'nba:news';
const CLIENT_FRESH_TTL_MS = 5 * 60 * 1000;
const CLIENT_STALE_TTL_MS = 20 * 60 * 1000;

export function peekCachedNewsClient(): LeagueNewsPayload | null {
  return peekSwrCache<LeagueNewsPayload>(NEWS_SWR_KEY, {
    allowStale: true,
  });
}

export function invalidateNewsClientCache(): void {
  invalidateSwrCache(NEWS_SWR_KEY);
}

export async function fetchLeagueNewsClient(
  forceRefresh = false
): Promise<LeagueNewsPayload> {
  return swrFetchJson<LeagueNewsPayload>({
    key: NEWS_SWR_KEY,
    url: forceRefresh ? '/api/nba/news?refresh=1' : '/api/nba/news',
    freshTtlMs: CLIENT_FRESH_TTL_MS,
    staleTtlMs: CLIENT_STALE_TTL_MS,
    timeoutMs: 25_000,
    retries: 1,
    forceRefresh,
    validate: (data) => Boolean(data && Array.isArray(data.items) && data.items.length > 0),
    fallbackErrorMessage:
      'No se pudo cargar la Central de Noticias NBA.',
  });
}

export interface NewsArticleSummaryResponse {
  ok: boolean;
  id: string;
  headlineEs: string;
  detailedSummaryEs: string;
  whyItMattersEs?: string;
  bulletsEs: string[];
  listTitleEs?: string;
  listItemsEs?: string[];
  source: 'gemini_ai' | 'cached_ai' | 'fallback';
  error?: string;
}

export interface SummarizeNewsClientInput {
  id: string;
  headlineEs: string;
  summaryEs: string;
  rawHeadlineEn?: string;
  rawDescriptionEn?: string;
  sourceName: string;
  sourceUrl?: string;
  category: NbaNewsCategory;
  teamAbbrs: string[];
  bulletsEs?: string[];
  translationSource?: 'gemini_ai' | 'native_es' | 'deterministic_es';
  detailedSummaryEs?: string;
}

const summaryMemoryCache = new Map<string, NewsArticleSummaryResponse>();
const inflightSummaryRequests = new Map<string, Promise<NewsArticleSummaryResponse>>();

export function peekCachedNewsSummary(id: string): NewsArticleSummaryResponse | null {
  return summaryMemoryCache.get(id) || null;
}

/**
 * Native internal RadarNBA items (injuries, milestones, previews, transactions, TPEs) without
 * an external sourceUrl already contain verified Spanish copy & live context cards — open them
 * instantaneously (0ms) without waiting for a redundant Gemini round-trip.
 */
export function shouldAutoSummarizeNewsItem(item: {
  sourceUrl?: string;
  translationSource?: string;
  detailedSummaryEs?: string;
}): boolean {
  if (item.detailedSummaryEs) return false;
  if (!item.sourceUrl && item.translationSource === 'native_es') return false;
  return true;
}

export async function summarizeNewsItemClient(
  item: SummarizeNewsClientInput
): Promise<NewsArticleSummaryResponse> {
  const cached = summaryMemoryCache.get(item.id);
  if (cached) return cached;

  const existing = inflightSummaryRequests.get(item.id);
  if (existing) return existing;

  const reqPromise = (async () => {
    const res = await fetch('/api/nba/news/summarize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: item.id,
        headlineEs: item.headlineEs,
        summaryEs: item.summaryEs,
        rawHeadlineEn: item.rawHeadlineEn,
        rawDescriptionEn: item.rawDescriptionEn,
        sourceName: item.sourceName,
        sourceUrl: item.sourceUrl,
        category: item.category,
        teamAbbrs: item.teamAbbrs,
        bulletsEs: item.bulletsEs,
        translationSource: item.translationSource,
      }),
    });

    const data = (await res.json().catch(() => null)) as NewsArticleSummaryResponse | null;
    if (!res.ok || !data?.ok) {
      throw new Error(data?.error || 'No se pudo generar el resumen en español.');
    }
    summaryMemoryCache.set(item.id, data);
    return data;
  })().finally(() => {
    inflightSummaryRequests.delete(item.id);
  });

  inflightSummaryRequests.set(item.id, reqPromise);
  return reqPromise;
}

export function prefetchNewsSummaryClient(item: SummarizeNewsClientInput): void {
  if (!shouldAutoSummarizeNewsItem(item)) return;
  if (summaryMemoryCache.has(item.id) || inflightSummaryRequests.has(item.id)) return;
  void summarizeNewsItemClient(item).catch(() => {});
}

export interface NewsCategoryMeta {
  category: NbaNewsCategory;
  labelEs: string;
  shortLabelEs: string;
  descriptionEs: string;
  textClass: string;
  accentHex: string;
}

export const NEWS_CATEGORY_ORDER: NbaNewsCategory[] = [
  'breaking_news',
  'trade_market',
  'rumor',
  'injury',
  'milestone',
  'preview',
  'coaching_league',
];

export function getNewsCategoryMeta(category: NbaNewsCategory): NewsCategoryMeta {
  switch (category) {
    case 'breaking_news':
      return {
        category,
        labelEs: 'Actualidad NBA',
        shortLabelEs: 'Actualidad',
        descriptionEs: 'Noticias generales del día sobre partidos, jugadores, premios y declaraciones.',
        textClass: 'text-orange-500 dark:text-amber-400',
        accentHex: '#F59E0B',
      };
    case 'trade_market':
      return {
        category,
        labelEs: 'Mercado y Traspasos',
        shortLabelEs: 'Mercado',
        descriptionEs: 'Traspasos confirmados, fichajes, renovaciones, waivers y contratos.',
        textClass: 'text-emerald-600 dark:text-emerald-400',
        accentHex: '#10B981',
      };
    case 'rumor':
      return {
        category,
        labelEs: 'Rumores',
        shortLabelEs: 'Rumores',
        descriptionEs: 'Seguimiento de despachos, negociaciones abiertas e interés en el mercado.',
        textClass: 'text-violet-600 dark:text-violet-400',
        accentHex: '#8B5CF6',
      };
    case 'injury':
      return {
        category,
        labelEs: 'Lesiones',
        shortLabelEs: 'Lesiones',
        descriptionEs: 'Nuevas bajas médicas, altas y cambios en estado DTD / Questionable.',
        textClass: 'text-rose-600 dark:text-rose-400',
        accentHex: '#F43F5E',
      };
    case 'milestone':
      return {
        category,
        labelEs: 'Récords y Clutch',
        shortLabelEs: 'Récords',
        descriptionEs: 'Selección configurable de buzzer beaters, Career Highs, triples-dobles y récords.',
        textClass: 'text-sky-600 dark:text-sky-400',
        accentHex: '#38BDF8',
      };
    case 'preview':
      return {
        category,
        labelEs: 'Previas',
        shortLabelEs: 'Previas',
        descriptionEs: 'Partidos clave de la próxima jornada NBA y análisis previo.',
        textClass: 'text-teal-600 dark:text-teal-400',
        accentHex: '#14B8A6',
      };
    case 'coaching_league':
    default:
      return {
        category: 'coaching_league',
        labelEs: 'Banquillos y Liga',
        shortLabelEs: 'Liga',
        descriptionEs: 'Institucional NBA: entrenadores, expansión, sanciones, reglas CBA y arbitraje.',
        textClass: 'text-amber-600 dark:text-amber-300',
        accentHex: '#D97706',
      };
  }
}

export function formatNewsRelativeTimeEs(isoTimestamp: string): string {
  const ms = Date.parse(isoTimestamp);
  if (!Number.isFinite(ms)) return '';
  const diffMin = Math.round((Date.now() - ms) / 60000);
  if (diffMin < 1) return 'Hace un instante';
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) return `Hace ${diffHours} h`;
  const diffDays = Math.round(diffHours / 24);
  if (diffDays === 1) return 'Ayer';
  if (diffDays < 7) return `Hace ${diffDays} días`;
  try {
    return new Intl.DateTimeFormat('es-ES', {
      day: 'numeric',
      month: 'short',
    }).format(new Date(ms));
  } catch {
    return isoTimestamp.slice(0, 10);
  }
}

export function formatNewsDayHeadingEs(dateIso: string): string {
  const clean = String(dateIso || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;

  const nowEt = new Date(Date.now() - 5 * 60 * 60 * 1000);
  const todayIso = nowEt.toISOString().slice(0, 10);
  const yesterdayIso = new Date(nowEt.getTime() - 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const parsed = new Date(`${clean}T12:00:00Z`);
  let formatted = clean;
  try {
    formatted = new Intl.DateTimeFormat('es-ES', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(parsed);
    formatted = formatted.charAt(0).toUpperCase() + formatted.slice(1);
  } catch {
    formatted = clean;
  }

  if (clean === todayIso) return `Hoy · ${formatted}`;
  if (clean === yesterdayIso) return `Ayer · ${formatted}`;
  return formatted;
}
