import { useEffect, useState } from 'react';
import { RefreshCw, WifiOff, X } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/usePWAInstall';
import {
  PWA_UPDATE_AVAILABLE_EVENT,
  applyPendingPwaUpdate,
  formatLastSyncRelativeEs,
  readLastOfflineSync,
} from '../../utils/pwaOfflineSupport';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [dismissedOffline, setDismissedOffline] = useState(false);

  useEffect(() => {
    if (isOnline) {
      setDismissedOffline(false);
    }
  }, [isOnline]);

  useEffect(() => {
    const onUpdate = () => setUpdateAvailable(true);
    window.addEventListener(PWA_UPDATE_AVAILABLE_EVENT, onUpdate);
    return () => {
      window.removeEventListener(PWA_UPDATE_AVAILABLE_EVENT, onUpdate);
    };
  }, []);

  const showOfflineBanner = !isOnline && !dismissedOffline;

  if (!showOfflineBanner && !updateAvailable) {
    return null;
  }

  const lastSyncLabel = formatLastSyncRelativeEs(readLastOfflineSync());

  return (
    <div className="fixed bottom-16 lg:bottom-4 left-3 right-3 sm:left-4 sm:right-auto z-50 flex flex-col gap-2 max-w-md pointer-events-none">
      {showOfflineBanner && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-auto flex items-center justify-between gap-3 rounded-xl bg-[#0F172A]/95 backdrop-blur-md border border-amber-500/45 px-3.5 py-2.5 shadow-xl"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-amber-200">
                Modo sin conexión — Usando datos en caché
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {lastSyncLabel} · Se actualizará al recuperar red
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDismissedOffline(true)}
            aria-label="Ocultar aviso sin conexión"
            className="p-1 rounded-md text-slate-400 hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {updateAvailable && isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-auto flex items-center justify-between gap-3 rounded-xl bg-[#0F172A]/95 backdrop-blur-md border border-sky-500/45 px-3.5 py-2.5 shadow-xl"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <RefreshCw className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="text-xs font-medium text-slate-100 truncate">
              Nueva versión de RadarNBA lista
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void applyPendingPwaUpdate()}
              className="px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-[11px] font-semibold transition-colors"
            >
              Actualizar
            </button>
            <button
              type="button"
              onClick={() => setUpdateAvailable(false)}
              aria-label="Cerrar aviso de actualización"
              className="p-1 rounded-md text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
