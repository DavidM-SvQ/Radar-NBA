import {
  forwardRef,
  useCallback,
  useEffect,
  useRef,
  type HTMLAttributes,
  type MutableRefObject,
  type ReactNode,
} from 'react';

export interface StickyTableScrollContainerProps
  extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  className?: string;
}

/**
 * Horizontal scroll wrapper for wide analytical tables.
 * Tracks `scrollLeft > 2` and toggles `data-scrolled-x="true"` so `.sticky-col-first`
 * renders a subtle right-edge elevation shadow only while scrolled horizontally.
 * Supports ref forwarding for virtualized tables (`useTableVirtualizer`).
 */
export const StickyTableScrollContainer = forwardRef<
  HTMLDivElement,
  StickyTableScrollContainerProps
>(function StickyTableScrollContainer(
  { children, className = '', onScroll, ...rest },
  forwardedRef
) {
  const localRef = useRef<HTMLDivElement | null>(null);

  const setMergedRef = useCallback(
    (node: HTMLDivElement | null) => {
      localRef.current = node;
      if (typeof forwardedRef === 'function') {
        forwardedRef(node);
      } else if (forwardedRef) {
        (forwardedRef as MutableRefObject<HTMLDivElement | null>).current = node;
      }
    },
    [forwardedRef]
  );

  useEffect(() => {
    const el = localRef.current;
    if (!el) return;

    const syncScrollState = () => {
      if (el.scrollLeft > 2) {
        if (el.getAttribute('data-scrolled-x') !== 'true') {
          el.setAttribute('data-scrolled-x', 'true');
        }
      } else if (el.hasAttribute('data-scrolled-x')) {
        el.removeAttribute('data-scrolled-x');
      }
    };

    syncScrollState();
    el.addEventListener('scroll', syncScrollState, { passive: true });
    window.addEventListener('resize', syncScrollState, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(syncScrollState);
      ro.observe(el);
    }

    return () => {
      el.removeEventListener('scroll', syncScrollState);
      window.removeEventListener('resize', syncScrollState);
      if (ro) ro.disconnect();
    };
  }, []);

  return (
    <div
      ref={setMergedRef}
      onScroll={onScroll}
      className={`overflow-x-auto relative w-full ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
});

/**
 * Smooth transition container for date/filter/season updates.
 * Keeps previous data visible with subtle opacity attenuation and a crisp 2px
 * top progress bar (compositor-only, prefers-reduced-motion safe).
 */
export function SmoothUpdateRegion({
  isUpdating,
  children,
  className = '',
  label = 'Actualizando datos…',
}: {
  isUpdating: boolean;
  children: ReactNode;
  className?: string;
  label?: string;
}) {
  return (
    <div
      aria-busy={isUpdating || undefined}
      className={`relative ${className}`}
    >
      {isUpdating && (
        <div
          role="progressbar"
          aria-label={label}
          className="sticky top-0 left-0 right-0 h-[2px] w-full overflow-hidden bg-slate-800/70 z-30 pointer-events-none rounded-full"
        >
          <div className="h-full w-1/3 bg-gradient-to-r from-transparent via-amber-400 to-sky-400 smooth-update-bar" />
        </div>
      )}
      <div
        className={`transition-opacity duration-200 motion-reduce:transition-none ${
          isUpdating ? 'opacity-70' : 'opacity-100'
        }`}
      >
        {children}
      </div>
    </div>
  );
}
