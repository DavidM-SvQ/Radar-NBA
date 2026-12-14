import type {
  LeagueTransactionsPayload,
  TransactionCategory,
} from '../types/nba';
import {
  invalidateSwrCache,
  peekSwrCache,
  swrFetchJson,
} from './swrHttpClient';

const TRANSACTIONS_SWR_KEY = 'nba:transactions';
const CLIENT_FRESH_TTL_MS = 10 * 60 * 1000;
const CLIENT_STALE_TTL_MS = 30 * 60 * 1000;

export function peekCachedTransactionsClient(): LeagueTransactionsPayload | null {
  return peekSwrCache<LeagueTransactionsPayload>(TRANSACTIONS_SWR_KEY, {
    allowStale: true,
  });
}

export function invalidateTransactionsClientCache(): void {
  invalidateSwrCache(TRANSACTIONS_SWR_KEY);
}

export async function fetchLeagueTransactionsClient(
  forceRefresh = false
): Promise<LeagueTransactionsPayload> {
  return swrFetchJson<LeagueTransactionsPayload>({
    key: TRANSACTIONS_SWR_KEY,
    url: forceRefresh ? '/api/nba/transactions?refresh=1' : '/api/nba/transactions',
    freshTtlMs: CLIENT_FRESH_TTL_MS,
    staleTtlMs: CLIENT_STALE_TTL_MS,
    forceRefresh,
    fallbackErrorMessage:
      'No se pudo cargar el Centro de Fichajes y Traspasos NBA.',
  });
}

export function formatTransactionDateEs(isoDate: string): string {
  const clean = String(isoDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  const parsed = new Date(`${clean}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return clean;
  try {
    return new Intl.DateTimeFormat('es-ES', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(parsed);
  } catch {
    return clean;
  }
}

export interface TransactionCategoryMeta {
  category: TransactionCategory;
  shortLabelEs: string;
  textClass: string;
  accentHex: string;
}

export function getTransactionCategoryMeta(
  category: TransactionCategory
): TransactionCategoryMeta {
  switch (category) {
    case 'trade':
      return {
        category,
        shortLabelEs: 'Traspaso',
        textClass: 'text-orange-400',
        accentHex: '#FB923C',
      };
    case 'extension':
      return {
        category,
        shortLabelEs: 'Renovación',
        textClass: 'text-emerald-400',
        accentHex: '#34D399',
      };
    case 'signing':
      return {
        category,
        shortLabelEs: 'Fichaje',
        textClass: 'text-sky-400',
        accentHex: '#38BDF8',
      };
    case 'two_way':
      return {
        category,
        shortLabelEs: 'Two-Way',
        textClass: 'text-indigo-400',
        accentHex: '#818CF8',
      };
    case 'conversion':
      return {
        category,
        shortLabelEs: 'Conversión',
        textClass: 'text-teal-400',
        accentHex: '#2DD4BF',
      };
    case 'option':
      return {
        category,
        shortLabelEs: 'Opción CBA',
        textClass: 'text-amber-400',
        accentHex: '#FBBF24',
      };
    case 'waiver':
    default:
      return {
        category: 'waiver',
        shortLabelEs: 'Corte / Buyout',
        textClass: 'text-rose-400',
        accentHex: '#FB7185',
      };
  }
}
