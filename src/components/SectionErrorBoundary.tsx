import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Home, RotateCcw, X } from 'lucide-react';
import { appLogger } from '../utils/logger';

export type SectionErrorBoundaryVariant = 'section' | 'drawer' | 'modal' | 'root';

export interface SectionErrorBoundaryProps {
  children: ReactNode;
  sectionLabel?: string;
  resetKey?: string | number | null;
  variant?: SectionErrorBoundaryVariant;
  onReset?: () => void;
  onClose?: () => void;
  onNavigateHome?: () => void;
}

const STALE_RELOAD_STORAGE_KEY = 'radarnba_stale_chunk_reload_ts';
const STALE_RELOAD_COOLDOWN_MS = 15_000;

function isStaleModuleOrHookDispatcherError(error: Error | null | undefined): boolean {
  const msg = String(error?.message || '');
  return (
    /Cannot read properties of null \(reading '(?:useState|useMemo|useEffect|useRef|useContext|useCallback|useReducer|useLayoutEffect|useSyncExternalStore)'\)/i.test(
      msg
    ) ||
    /Invalid hook call/i.test(msg) ||
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /Importing a module script failed/i.test(msg) ||
    /Loading chunk [\w-]+ failed/i.test(msg)
  );
}

function tryGuardedReloadForStaleBundle(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const now = Date.now();
    const lastTs = Number(window.sessionStorage.getItem(STALE_RELOAD_STORAGE_KEY) || '0');
    if (Number.isFinite(lastTs) && lastTs > 0 && now - lastTs < STALE_RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(STALE_RELOAD_STORAGE_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

interface SectionErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
  isStaleBundleError: boolean;
}

export class SectionErrorBoundary extends Component<
  SectionErrorBoundaryProps,
  SectionErrorBoundaryState
> {
  public state: SectionErrorBoundaryState = {
    hasError: false,
    errorMessage: null,
    isStaleBundleError: false,
  };

  public static getDerivedStateFromError(error: Error): SectionErrorBoundaryState {
    const rawMsg =
      error && typeof error.message === 'string' && error.message.trim().length > 0
        ? error.message.trim().slice(0, 220)
        : null;
    return {
      hasError: true,
      errorMessage: rawMsg,
      isStaleBundleError: isStaleModuleOrHookDispatcherError(error),
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    const label = this.props.sectionLabel || 'sección';
    appLogger.error(`ErrorBoundary:${label}`, error.message || 'Render error', {
      error,
      componentStack: info.componentStack,
    });
    if (isStaleModuleOrHookDispatcherError(error)) {
      tryGuardedReloadForStaleBundle();
    }
  }

  public componentDidUpdate(prevProps: SectionErrorBoundaryProps): void {
    if (
      this.state.hasError &&
      prevProps.resetKey !== this.props.resetKey
    ) {
      this.setState({ hasError: false, errorMessage: null, isStaleBundleError: false });
    }
  }

  private handleRetry = (): void => {
    if (this.state.isStaleBundleError) {
      this.handleReloadPage();
      return;
    }
    this.setState({ hasError: false, errorMessage: null, isStaleBundleError: false });
    this.props.onReset?.();
  };

  private handleCloseOverlay = (): void => {
    this.setState({ hasError: false, errorMessage: null, isStaleBundleError: false });
    if (this.props.onClose) {
      this.props.onClose();
    } else {
      this.props.onReset?.();
    }
  };

  private handleGoHome = (): void => {
    this.setState({ hasError: false, errorMessage: null, isStaleBundleError: false });
    this.props.onNavigateHome?.();
  };

  private handleReloadPage = (): void => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { sectionLabel, variant = 'section', onNavigateHome, onClose } = this.props;
    const titleLabel = sectionLabel ? `en ${sectionLabel}` : 'en esta sección';
    const isOverlay = variant === 'drawer' || variant === 'modal';

    const card = (
      <div
        role="alert"
        className={`w-full rounded-2xl border border-amber-500/35 bg-[#111827] shadow-xl ${
          variant === 'root' ? 'max-w-lg p-6 sm:p-8' : 'max-w-xl p-5 sm:p-6'
        }`}
      >
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0 text-amber-400">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-sm sm:text-base font-bold text-slate-100 leading-snug">
                No se pudo mostrar el contenido {titleLabel}
              </h2>
              {isOverlay && onClose && (
                <button
                  type="button"
                  onClick={this.handleCloseOverlay}
                  aria-label="Cerrar panel"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#1E293B] transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              {this.state.isStaleBundleError
                ? 'Se detectó una actualización reciente de módulos en la sesión actual. Recarga la página para sincronizar la versión activa de RadarNBA.'
                : variant === 'root'
                ? 'Se ha producido un fallo inesperado al renderizar la aplicación. Puedes reintentar o recargar la página.'
                : 'Se produjo un fallo puntual al renderizar esta vista o uno de sus gráficos. El resto de RadarNBA sigue disponible.'}
            </p>
          </div>
        </div>

        {this.state.errorMessage && (
          <details className="mt-4 rounded-xl border border-[#1E293B] bg-[#0B1120]/70 px-3.5 py-2.5 text-xs text-slate-400">
            <summary className="cursor-pointer select-none font-medium text-slate-300 hover:text-slate-100 transition-colors">
              Ver detalle técnico del error
            </summary>
            <p className="mt-2 font-mono text-[11px] leading-relaxed text-amber-300/90 break-words">
              {this.state.errorMessage}
            </p>
          </details>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={this.handleRetry}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-400 text-slate-950 font-semibold text-xs transition-colors shadow-sm"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{this.state.isStaleBundleError ? 'Recargar RadarNBA' : 'Reintentar sección'}</span>
          </button>

          {variant === 'section' && onNavigateHome && (
            <button
              type="button"
              onClick={this.handleGoHome}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#1E293B] bg-[#0F172A] hover:bg-[#1E293B] text-slate-200 font-medium text-xs transition-colors"
            >
              <Home className="w-3.5 h-3.5 text-slate-400" />
              <span>Ir al inicio</span>
            </button>
          )}

          {isOverlay && onClose && (
            <button
              type="button"
              onClick={this.handleCloseOverlay}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#1E293B] bg-[#0F172A] hover:bg-[#1E293B] text-slate-200 font-medium text-xs transition-colors"
            >
              <X className="w-3.5 h-3.5 text-slate-400" />
              <span>Cerrar</span>
            </button>
          )}

          {variant === 'root' && (
            <button
              type="button"
              onClick={this.handleReloadPage}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#1E293B] bg-[#0F172A] hover:bg-[#1E293B] text-slate-200 font-medium text-xs transition-colors"
            >
              <span>Recargar RadarNBA</span>
            </button>
          )}
        </div>
      </div>
    );

    if (variant === 'drawer') {
      return (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-end">
          <div className="w-full max-w-2xl h-full bg-[#0F172A] border-l border-[#1E293B] p-6 flex items-center justify-center">
            {card}
          </div>
        </div>
      );
    }

    if (variant === 'modal') {
      return (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          {card}
        </div>
      );
    }

    if (variant === 'root') {
      return (
        <div className="min-h-screen w-full bg-[#0A0F1C] text-slate-100 flex items-center justify-center p-4">
          {card}
        </div>
      );
    }

    return (
      <div className="w-full py-10 sm:py-14 flex items-center justify-center">
        {card}
      </div>
    );
  }
}
