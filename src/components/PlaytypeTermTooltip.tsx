import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { PlaytypeGlossaryEntry } from '../utils/playtypeGlossary';

interface PlaytypeTermTooltipProps {
  entry: PlaytypeGlossaryEntry;
  children: ReactNode;
  bold?: boolean;
  className?: string;
}

/**
 * Inline interactive tactical playterm wrapper.
 * Shows a clean floating explanation card on desktop hover / keyboard focus
 * and toggles on mobile tap without breaking inline text flow.
 */
export const PlaytypeTermTooltip = memo(function PlaytypeTermTooltip({
  entry,
  children,
  bold = false,
  className = '',
}: PlaytypeTermTooltipProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    flipAbove: boolean;
  } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);

  const updatePosition = () => {
    if (!btnRef.current || typeof window === 'undefined') return;
    const rect = btnRef.current.getBoundingClientRect();
    const tooltipWidth = Math.min(316, window.innerWidth - 24);
    let left = rect.left + rect.width / 2 - tooltipWidth / 2;
    left = Math.max(12, Math.min(window.innerWidth - tooltipWidth - 12, left));

    const spaceBelow = window.innerHeight - rect.bottom;
    const flipAbove = spaceBelow < 220 && rect.top > spaceBelow;
    const rawTop = flipAbove ? rect.top - 8 : rect.bottom + 8;
    const top = flipAbove
      ? Math.max(16, rawTop)
      : Math.min(window.innerHeight - 24, rawTop);

    setCoords({ top, left, flipAbove });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const onOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (
        (target && btnRef.current?.contains(target)) ||
        (target && popRef.current?.contains(target))
      ) {
        return;
      }
      setOpen(false);
    };
    const onScrollOrResize = () => setOpen(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside, { passive: true });
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open]);

  const canHover = () =>
    typeof window !== 'undefined' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={`Explicación de la jugada: ${entry.title}`}
        aria-expanded={open}
        onMouseEnter={() => {
          if (!canHover()) return;
          updatePosition();
          setOpen(true);
        }}
        onMouseLeave={() => {
          if (!canHover()) return;
          setOpen(false);
        }}
        onFocus={() => {
          updatePosition();
          setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.stopPropagation();
          updatePosition();
          setOpen((prev) => !prev);
        }}
        className={`inline p-0 m-0 bg-transparent border-0 align-baseline cursor-help underline decoration-sky-400/60 decoration-dashed underline-offset-[3px] hover:text-sky-300 hover:decoration-sky-300 focus:outline-none focus-visible:ring-1 focus-visible:ring-sky-400/80 rounded-sm transition-colors touch-manipulation ${
          bold ? 'font-bold text-white' : 'text-sky-100/95'
        } ${className}`.trim()}
      >
        {children}
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popRef}
            role="tooltip"
            onClick={(e) => e.stopPropagation()}
            style={{
              top: coords.top,
              left: coords.left,
              transform: coords.flipAbove ? 'translateY(-100%)' : undefined,
            }}
            className="fixed z-[98] w-[316px] max-w-[calc(100vw-24px)] max-h-[70vh] overflow-y-auto p-3.5 rounded-xl bg-[#0B1120]/98 backdrop-blur-md border border-sky-500/35 shadow-2xl text-left pointer-events-auto sm:pointer-events-none"
          >
            <p className="text-[10px] font-mono uppercase tracking-wider text-sky-400/90">
              {entry.category}
            </p>
            <p className="mt-0.5 text-xs font-bold text-white leading-snug">
              {entry.title}
            </p>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-200 font-normal whitespace-normal">
              {entry.shortExplanation}
            </p>
            <p className="mt-2 pt-1.5 border-t border-[#1E293B] text-[11px] leading-relaxed text-slate-300 font-normal whitespace-normal">
              <span className="text-sky-300 font-semibold">En pista: </span>
              {entry.howToSpotIt}
            </p>
            {entry.nbaBenchmark && (
              <p className="mt-1.5 pt-1.5 border-t border-[#1E293B] text-[10.5px] font-mono leading-snug text-slate-400 whitespace-normal">
                {entry.nbaBenchmark}
              </p>
            )}
          </div>,
          document.body
        )}
    </>
  );
});
