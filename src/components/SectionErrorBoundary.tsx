import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Home, RotateCcw, X } from 'lucide-react';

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

interface SectionErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class SectionErrorBoundary extends Component<
  SectionErrorBoundaryProps,
  SectionErrorBoundaryState
> {
  public state: SectionErrorBoundaryState = {
    hasError: false,
    errorMessage: null,
  };

  public static getDerivedStateFromError(error: Error): SectionErrorBoundaryState {
    const rawMsg =
      error && typeof error.message === 'string' && error.message.trim().length > 0
        ? error.message.trim().slice(0, 220)
        : null;
    return {
      hasError: true,
      errorMessage: rawMsg,
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    const label = this.props.sectionLabel || 'sección';
    console.error(`[RadarNBA ErrorBoundary:${label}]`, error, info.componentStack);
  }

  public componentDidUpdate(prevProps: SectionErrorBoundaryProps): void {
    if (
      this.state.hasError &&
      prevProps.resetKey !== this.props.resetKey
    ) {
      this.setState({ hasError: false, errorMessage: null });
    }
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, errorMessage: null });
    this.props.onReset?.();
  };

  private handleCloseOverlay = (): void => {
    this.setState({ hasError: false, errorMessage: null });
    if (this.props.onClose) {
      this.props.onClose();
    } else {
      this.props.onReset?.();
    }
  };

  private handleGoHome = (): void => {
    this.setState({ hasError: false, errorMessage: null });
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
              {variant === 'root'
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
            <span>Reintentar sección</span>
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
