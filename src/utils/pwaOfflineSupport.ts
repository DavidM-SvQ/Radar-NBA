export const PWA_LAST_SYNC_STORAGE_KEY = 'radarnba_last_offline_sync_v1';
export const PWA_API_CACHE_NAME = 'radarnba-api-cache';
export const PWA_MEDIA_CACHE_NAME = 'radarnba-media-cache';

export const PWA_OFFLINE_READY_EVENT = 'radarnba:pwa-offline-ready';
export const PWA_UPDATE_AVAILABLE_EVENT = 'radarnba:pwa-update-available';

let swRegistered = false;
let pendingUpdateFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
let lastRecordedSyncMs = 0;

/**
 * Determina si una petición API es segura y elegible para caché offline Network-First.
 * Nunca cachea rutas privadas /api/admin/*, /api/health ni mutaciones POST/PUT/DELETE.
 */
export function isCacheableNbaApiPath(
  pathname: string,
  method = 'GET'
): boolean {
  if (String(method || 'GET').toUpperCase() !== 'GET') return false;
  if (!pathname.startsWith('/api/nba/')) return false;
  if (pathname.startsWith('/api/admin/')) return false;
  return true;
}

/**
 * Registra en localStorage la marca temporal de la última respuesta NBA recibida con red.
 * Aplica throttle de 30s para evitar escrituras redundantes.
 */
export function recordLastOfflineSync(now = Date.now()): void {
  if (typeof window === 'undefined') return;
  if (now - lastRecordedSyncMs < 30_000) return;
  lastRecordedSyncMs = now;
  try {
    window.localStorage.setItem(PWA_LAST_SYNC_STORAGE_KEY, String(now));
  } catch {
    // Ignore storage quota errors
  }
}

export function readLastOfflineSync(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PWA_LAST_SYNC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function formatLastSyncRelativeEs(
  timestampMs: number | null,
  nowMs = Date.now()
): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) {
    return 'datos locales en caché';
  }
  const diffMin = Math.max(0, Math.round((nowMs - timestampMs) / 60_000));
  if (diffMin < 1) return 'actualizado hace instantes';
  if (diffMin < 60) return `últ. sincronización hace ${diffMin} min`;
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) {
    return `últ. sincronización hace ${diffHours} ${diffHours === 1 ? 'hora' : 'horas'}`;
  }
  const diffDays = Math.round(diffHours / 24);
  return `últ. sincronización hace ${diffDays} ${diffDays === 1 ? 'día' : 'días'}`;
}

export function syncPwaThemeColorMeta(mode: 'light' | 'dark'): void {
  if (typeof document === 'undefined') return;
  const color = mode === 'light' ? '#F7F5F0' : '#0B1120';
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.content = color;
}

export async function applyPendingPwaUpdate(): Promise<void> {
  if (pendingUpdateFn) {
    await pendingUpdateFn(true);
    return;
  }
  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}

export function canRegisterSwProbeResponse(probe: {
  type?: string;
  redirected?: boolean;
  status: number;
  contentType?: string | null;
}): boolean {
  if (probe.type === 'opaqueredirect' || probe.redirected) return false;
  if (probe.status < 200 || probe.status >= 300) return false;
  const ct = String(probe.contentType || '').toLowerCase();
  return ct.includes('javascript') || ct.includes('ecmascript');
}

/**
 * Inicializa el Service Worker generado por vite-plugin-pwa con comprobación previa
 * anti-redirección (evita errores en proxies autenticados/iframes) y manejo seguro.
 */
export function initPwaServiceWorker(): void {
  if (swRegistered || typeof window === 'undefined') return;
  if (!('serviceWorker' in navigator)) return;
  if (import.meta.env.DEV && import.meta.env.VITE_ENABLE_DEV_PWA !== 'true') {
    return;
  }
  swRegistered = true;

  const swUrl = import.meta.env.DEV ? '/dev-sw.js?dev-sw' : '/sw.js';

  void (async () => {
    try {
      const probe = await fetch(swUrl, {
        method: 'GET',
        redirect: 'manual',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const ok = canRegisterSwProbeResponse({
        type: probe.type,
        redirected: probe.redirected,
        status: probe.status,
        contentType: probe.headers.get('content-type'),
      });
      if (!ok) {
        return;
      }

      const { registerSW } = await import('virtual:pwa-register');
      pendingUpdateFn = registerSW({
        immediate: true,
        onOfflineReady() {
          window.dispatchEvent(new CustomEvent(PWA_OFFLINE_READY_EVENT));
        },
        onNeedRefresh() {
          window.dispatchEvent(new CustomEvent(PWA_UPDATE_AVAILABLE_EVENT));
        },
        onRegisterError() {
          // Degradación silenciosa si el navegador o iframe restringe Service Workers
        },
      });
    } catch {
      // Safe fallback in test, offline first-visit, or restricted preview environments
    }
  })();
}
