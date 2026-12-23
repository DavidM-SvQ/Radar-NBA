import React, { useEffect } from 'react';
import { Filter, RotateCcw, X } from 'lucide-react';

export interface MobileFilterBottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  activeCount: number;
  shownCount?: number;
  totalCount?: number;
  unitLabel?: string;
  onReset?: () => void;
  children: React.ReactNode;
}

export const MobileFilterBottomSheet: React.FC<MobileFilterBottomSheetProps> = ({
  open,
  onClose,
  title = 'Filtros de tabla',
  activeCount,
  shownCount,
  totalCount,
  unitLabel = 'resultados',
  onReset,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const ctaLabel =
    typeof shownCount === 'number'
      ? `Ver ${shownCount} ${unitLabel}`
      : 'Aplicar filtros';

  return (
    <div
      className="sm:hidden fixed inset-0 z-50 flex flex-col justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Cerrar panel de filtros"
        onClick={onClose}
        className="absolute inset-0 bg-black/65 backdrop-blur-[2px]"
      />

      {/* Slide-up Sheet */}
      <div className="relative z-10 w-full max-h-[86dvh] bg-[#0F172A] border-t border-[#283548] rounded-t-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Handle bar */}
        <div className="pt-2.5 pb-1 flex justify-center shrink-0">
          <span className="w-10 h-1 rounded-full bg-slate-600/70" aria-hidden="true" />
        </div>

        {/* Header */}
        <div className="px-4 py-2.5 border-b border-[#1E293B] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Filter className="w-4 h-4 text-orange-400 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-100 truncate">
              {title}
            </h3>
            {activeCount > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-orange-500/15 border border-orange-500/30 text-[10.5px] font-mono font-semibold text-orange-300 shrink-0">
                {activeCount}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar filtros"
            className="w-9 h-9 -mr-1.5 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white active:bg-[#182338] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Context count strip */}
        {typeof shownCount === 'number' && typeof totalCount === 'number' && (
          <div className="px-4 py-2 bg-[#0B1120]/70 border-b border-[#1E293B]/70 text-[11px] font-mono text-slate-400 shrink-0">
            Mostrando <strong className="text-slate-100">{shownCount}</strong> de{' '}
            <strong className="text-slate-300">{totalCount}</strong> {unitLabel}
          </div>
        )}

        {/* Scrollable Filter Controls */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3.5 space-y-3">
          {children}
        </div>

        {/* Sticky Footer CTA */}
        <div className="px-4 py-3 border-t border-[#1E293B] bg-[#0B1120]/95 pb-safe flex items-center gap-2.5 shrink-0">
          {activeCount > 0 && onReset && (
            <button
              type="button"
              onClick={onReset}
              className="min-h-[42px] px-3.5 py-2 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#131C2E] hover:bg-[#182338] border border-[#1E293B] text-xs font-medium text-slate-300 hover:text-orange-300 transition-colors shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Limpiar</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[42px] px-4 py-2 inline-flex items-center justify-center rounded-lg bg-orange-500 hover:bg-orange-400 active:scale-[0.99] text-slate-950 text-xs font-semibold transition-all"
          >
            {ctaLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
