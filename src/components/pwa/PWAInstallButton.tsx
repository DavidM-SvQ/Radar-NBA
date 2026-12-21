import { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  /** Variante compacta para cabecera o extendida para cajón móvil / menú Vista */
  variant?: 'header' | 'menu';
  onAction?: () => void;
}

export function PWAInstallButton({
  variant = 'header',
  onAction,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Si ya se ejecuta como app instalada (standalone), no mostramos el botón
  if (isInstalled) {
    return null;
  }

  // Flujo Chromium / Android / Desktop con prompt nativo
  if (isInstallable) {
    if (variant === 'menu') {
      return (
        <button
          type="button"
          onClick={() => {
            onAction?.();
            void install();
          }}
          className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Instalar app RadarNBA</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => void install()}
        title="Instalar RadarNBA como app en tu dispositivo (incluye modo offline)"
        aria-label="Instalar aplicación RadarNBA"
        className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-2.5 py-1.5 rounded-lg border bg-orange-500/15 hover:bg-orange-500/25 border-orange-500/40 text-orange-300 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden xl:inline">Instalar app</span>
      </button>
    );
  }

  // Flujo iOS Safari (WebKit no soporta beforeinstallprompt)
  if (isIOS) {
    return (
      <>
        {variant === 'menu' ? (
          <button
            type="button"
            onClick={() => {
              onAction?.();
              setShowIOSGuide(true);
            }}
            className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[#131C2E] hover:bg-[#182338] border border-orange-500/35 text-orange-300 text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
            <span>Instalar en iPhone / iPad</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            title="Cómo instalar RadarNBA en tu pantalla de inicio (iOS Safari)"
            aria-label="Instalar RadarNBA en iPhone o iPad"
            className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-2.5 py-1.5 rounded-lg border bg-[#131C2E] hover:bg-[#182338] border-orange-500/35 text-orange-300 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline">Instalar iOS</span>
          </button>
        )}

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-pwa-guide-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-xl bg-[#0F172A] border border-[#283548] p-5 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <h3
                    id="ios-pwa-guide-title"
                    className="font-display text-base font-bold text-slate-100"
                  >
                    Instalar RadarNBA en iOS
                  </h3>
                  <p className="text-xs text-slate-400">
                    Añade acceso directo a pantalla completa con consulta offline.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Cerrar instrucciones"
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-[#182338]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <ol className="space-y-2.5 text-xs text-slate-200">
                <li className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#131C2E] border border-[#1E293B]">
                  <span className="font-mono font-bold text-orange-400 shrink-0">1.</span>
                  <span>
                    Pulsa el botón{' '}
                    <strong className="inline-flex items-center gap-1 text-slate-100">
                      <Share className="w-3.5 h-3.5 text-sky-400" /> Compartir
                    </strong>{' '}
                    en la barra inferior de Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#131C2E] border border-[#1E293B]">
                  <span className="font-mono font-bold text-orange-400 shrink-0">2.</span>
                  <span>
                    Desliza hacia abajo y selecciona{' '}
                    <strong className="text-slate-100">
                      Añadir a pantalla de inicio
                    </strong>
                    .
                  </span>
                </li>
                <li className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#131C2E] border border-[#1E293B]">
                  <span className="font-mono font-bold text-orange-400 shrink-0">3.</span>
                  <span>
                    Confirma pulsando <strong className="text-slate-100">Añadir</strong>{' '}
                    para abrir RadarNBA como app nativa.
                  </span>
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-semibold transition-colors"
              >
                Entendido
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
