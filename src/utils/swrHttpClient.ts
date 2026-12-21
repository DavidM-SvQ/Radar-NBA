/**
 * Cliente HTTP unificado con caché SWR (Stale-While-Revalidate),
 * deduplicación de peticiones en vuelo, reintentos con backoff exponencial
 * ante microcortes/errores transitorios e invalidación selectiva.
 *
 * Fase 26A — Arquitectura Técnica de RadarNBA.
 */

import { recordLastOfflineSync } from './pwaOfflineSupport';

export interface SwrCacheEntry<T = unknown> {
  data: T;
  fetchedAt: number;
  freshTtlMs: number;
  staleTtlMs: number;
}

export interface SwrFetchOptions<T> {
  /** Clave única de caché (ej. 'nba:contracts', 'nba:gameday-alerts:2026-12-06') */
  key: string;
  /** URL relativa o absoluta a solicitar */
  url: string;
  /** Tiempo en ms durante el cual la caché se considera fresca (sin revalidar). Defecto: 5 min */
  freshTtlMs?: number;
  /** Tiempo total en ms durante el cual se sirve caché al instante mientras revalida en segundo plano. Defecto: 3 × freshTtlMs */
  staleTtlMs?: number;
  /** Fuerza solicitud a red ignorando la caché actual */
  forceRefresh?: boolean;
  /** Número de reintentos ante fallos de red o HTTP 408/429/5xx. Defecto: 2 */
  retries?: number;
  /** Retardo base de backoff en ms. Defecto: 350 */
  retryBaseDelayMs?: number;
  /** Timeout por intento en ms (0 = desactivado). Defecto: 20000 */
  timeoutMs?: number;
  /** Opciones adicionales para fetch */
  fetchInit?: RequestInit;
  /** Mensaje de error por defecto si el servidor no devuelve `error` */
  fallbackErrorMessage?: string;
  /** Validador opcional para descartar entradas obsoletas o incompletas */
  validate?: (data: T) => boolean;
  /** Transformador/normalizador opcional sobre el JSON crudo recibido */
  transform?: (raw: unknown) => T;
  /** Callback ejecutado tanto en respuesta directa como tras revalidación silenciosa */
  onUpdate?: (data: T) => void;
}

export interface PeekSwrOptions<T> {
  /** Si es true (por defecto), devuelve también entradas dentro de la ventana stale-while-revalidate */
  allowStale?: boolean;
  /** Sobrescribe la ventana de validez máxima en ms */
  maxAgeMs?: number;
  /** Validador opcional */
  validate?: (data: T) => boolean;
}

type CacheListener<T = unknown> = (data: T) => void;

const DEFAULT_FRESH_TTL_MS = 5 * 60 * 1000;
const DEFAULT_RETRIES = 2;
const DEFAULT_RETRY_BASE_MS = 350;
const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_CACHE_ENTRIES = 120;

const cacheStore = new Map<string, SwrCacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const keyGenerations = new Map<string, number>();
const listenersByKey = new Map<string, Set<CacheListener>>();

function getGeneration(key: string): number {
  return keyGenerations.get(key) ?? 0;
}

function bumpGeneration(key: string): void {
  keyGenerations.set(key, getGeneration(key) + 1);
}

function touchLruEntry(key: string, entry: SwrCacheEntry<unknown>): void {
  if (cacheStore.has(key)) {
    cacheStore.delete(key);
  }
  cacheStore.set(key, entry);
  while (cacheStore.size > MAX_CACHE_ENTRIES) {
    const oldestKey = cacheStore.keys().next().value;
    if (oldestKey === undefined) break;
    cacheStore.delete(oldestKey);
  }
}

function notifyListeners<T>(key: string, data: T): void {
  const subs = listenersByKey.get(key);
  if (!subs || subs.size === 0) return;
  for (const listener of subs) {
    try {
      listener(data);
    } catch {
      // Un listener defectuoso no debe interrumpir al resto
    }
  }
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

class HttpStatusError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'HttpStatusError';
    this.status = status;
    this.retryable = isRetryableStatus(status);
  }
}

async function fetchJsonWithRetry<T>(
  url: string,
  options: {
    retries: number;
    retryBaseDelayMs: number;
    timeoutMs: number;
    fetchInit?: RequestInit;
    fallbackErrorMessage: string;
    transform?: (raw: unknown) => T;
  }
): Promise<T> {
  const {
    retries,
    retryBaseDelayMs,
    timeoutMs,
    fetchInit,
    fallbackErrorMessage,
    transform,
  } = options;

  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (fetchInit?.signal?.aborted) {
      throw new DOMException('La solicitud fue cancelada.', 'AbortError');
    }

    let timeoutController: AbortController | null = null;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let signal = fetchInit?.signal;

    if (timeoutMs > 0 && !signal && typeof AbortController !== 'undefined') {
      timeoutController = new AbortController();
      signal = timeoutController.signal;
      timeoutId = setTimeout(() => {
        timeoutController?.abort();
      }, timeoutMs);
    }

    try {
      const res = await fetch(url, {
        ...fetchInit,
        signal,
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        const msg =
          (errBody && typeof errBody.error === 'string' && errBody.error) ||
          fallbackErrorMessage;
        throw new HttpStatusError(msg, res.status);
      }

      const raw = await res.json();
      if (url.startsWith('/api/nba/')) {
        recordLastOfflineSync();
      }
      return transform ? transform(raw) : (raw as T);
    } catch (err) {
      lastError = err;

      // No reintentar si el llamador abortó manualmente
      if (fetchInit?.signal?.aborted) {
        throw err;
      }

      // No reintentar en errores 4xx definitivos (salvo 408/429)
      if (err instanceof HttpStatusError && !err.retryable) {
        throw err;
      }

      if (attempt < retries) {
        const jitter = Math.floor(Math.random() * 120);
        const delayMs = retryBaseDelayMs * Math.pow(2, attempt) + jitter;
        await sleep(delayMs);
      }
    } finally {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error(fallbackErrorMessage);
}

/**
 * Consulta síncrona de la caché SWR en memoria sin disparar red.
 */
export function peekSwrCache<T>(
  key: string,
  options?: PeekSwrOptions<T>
): T | null {
  const entry = cacheStore.get(key) as SwrCacheEntry<T> | undefined;
  if (!entry) return null;

  const age = Date.now() - entry.fetchedAt;
  const allowStale = options?.allowStale ?? true;
  const maxAge =
    options?.maxAgeMs ?? (allowStale ? entry.staleTtlMs : entry.freshTtlMs);

  if (age > maxAge) {
    return null;
  }
  if (options?.validate && !options.validate(entry.data)) {
    return null;
  }
  return entry.data;
}

/**
 * Inserta o actualiza manualmente una entrada en la caché SWR y avisa a suscriptores.
 * Útil tras una mutación exitosa (ej. al guardar configuración desde Admin).
 */
export function seedSwrCache<T>(
  key: string,
  data: T,
  freshTtlMs = DEFAULT_FRESH_TTL_MS,
  staleTtlMs = freshTtlMs * 3
): void {
  touchLruEntry(key, {
    data,
    fetchedAt: Date.now(),
    freshTtlMs,
    staleTtlMs: Math.max(freshTtlMs, staleTtlMs),
  });
  notifyListeners(key, data);
}

/**
 * Invalida una clave exacta o todas las claves que empiecen por `prefix`
 * (cuando `keyOrPrefix` termina en `'*'` o `matchPrefix` es true).
 */
export function invalidateSwrCache(
  keyOrPrefix: string,
  matchPrefix = false
): void {
  const usePrefix = matchPrefix || keyOrPrefix.endsWith('*');
  const cleanPrefix = keyOrPrefix.endsWith('*')
    ? keyOrPrefix.slice(0, -1)
    : keyOrPrefix;

  if (!usePrefix) {
    bumpGeneration(cleanPrefix);
    cacheStore.delete(cleanPrefix);
    inFlightRequests.delete(cleanPrefix);
    return;
  }

  for (const key of Array.from(cacheStore.keys())) {
    if (key.startsWith(cleanPrefix)) {
      bumpGeneration(key);
      cacheStore.delete(key);
    }
  }
  for (const key of Array.from(inFlightRequests.keys())) {
    if (key.startsWith(cleanPrefix)) {
      bumpGeneration(key);
      inFlightRequests.delete(key);
    }
  }
}

/**
 * Suscripción ligera a actualizaciones de una clave (incluyendo revalidaciones SWR en segundo plano).
 */
export function subscribeSwrCache<T>(
  key: string,
  listener: CacheListener<T>
): () => void {
  let set = listenersByKey.get(key);
  if (!set) {
    set = new Set();
    listenersByKey.set(key, set);
  }
  const typedListener = listener as CacheListener;
  set.add(typedListener);
  return () => {
    const current = listenersByKey.get(key);
    if (!current) return;
    current.delete(typedListener);
    if (current.size === 0) {
      listenersByKey.delete(key);
    }
  };
}

/**
 * Ejecuta una lectura JSON con semántica completa Stale-While-Revalidate:
 * 1) Dentro de `freshTtlMs`: devuelve caché al instante sin red.
 * 2) Entre `freshTtlMs` y `staleTtlMs`: devuelve caché al instante (cero esqueletos)
 *    y lanza una revalidación deduplicada en segundo plano.
 * 3) Expirado o `forceRefresh=true`: deduplica peticiones simultáneas en vuelo
 *    y aplica reintentos automáticos con backoff exponencial.
 */
export async function swrFetchJson<T>(options: SwrFetchOptions<T>): Promise<T> {
  const {
    key,
    url,
    freshTtlMs = DEFAULT_FRESH_TTL_MS,
    staleTtlMs = freshTtlMs * 3,
    forceRefresh = false,
    retries = DEFAULT_RETRIES,
    retryBaseDelayMs = DEFAULT_RETRY_BASE_MS,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    fetchInit,
    fallbackErrorMessage = 'No se pudo completar la solicitud de datos.',
    validate,
    transform,
    onUpdate,
  } = options;

  const effectiveStaleTtlMs = Math.max(freshTtlMs, staleTtlMs);
  const now = Date.now();
  const cached = cacheStore.get(key) as SwrCacheEntry<T> | undefined;
  const cachedValid = cached ? (!validate || validate(cached.data)) : false;

  const launchNetworkFetch = (): Promise<T> => {
    const inFlightKey = forceRefresh ? `${key}::refresh` : key;
    const existing = inFlightRequests.get(inFlightKey) as Promise<T> | undefined;
    if (existing) {
      return existing;
    }

    const requestGeneration = getGeneration(key);
    const req = fetchJsonWithRetry<T>(url, {
      retries,
      retryBaseDelayMs,
      timeoutMs,
      fetchInit,
      fallbackErrorMessage,
      transform,
    })
      .then((data) => {
        if (getGeneration(key) === requestGeneration) {
          touchLruEntry(key, {
            data,
            fetchedAt: Date.now(),
            freshTtlMs,
            staleTtlMs: effectiveStaleTtlMs,
          });
          notifyListeners(key, data);
        }
        onUpdate?.(data);
        return data;
      })
      .finally(() => {
        if (inFlightRequests.get(inFlightKey) === req) {
          inFlightRequests.delete(inFlightKey);
        }
      });

    inFlightRequests.set(inFlightKey, req);
    return req;
  };

  if (!forceRefresh && cached && cachedValid) {
    const age = now - cached.fetchedAt;
    if (age <= freshTtlMs) {
      return cached.data;
    }
    if (age <= effectiveStaleTtlMs) {
      // Stale-While-Revalidate: sirve de inmediato y revalida en segundo plano silenciosamente
      void launchNetworkFetch().catch(() => {
        // Revalidación silenciosa: si falla, se mantiene el dato stale ya servido
      });
      return cached.data;
    }
  }

  return launchNetworkFetch();
}

export function getSwrCacheDiagnostics(): {
  cachedEntries: number;
  inFlightCount: number;
  keys: string[];
} {
  return {
    cachedEntries: cacheStore.size,
    inFlightCount: inFlightRequests.size,
    keys: Array.from(cacheStore.keys()),
  };
}
