import {
  forwardRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type HTMLAttributes,
  type MutableRefObject,
  type ReactNode,
} from 'react';

export interface StickyTableScrollContainerProps
  extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  className?: string;
}

const OUTER_LAYOUT_CLASS_RE =
  /^(?:hidden|block|flex|inline-flex|grid|flex-1|grow|shrink-0|(?:sm|md|lg|xl|2xl):(?:hidden|block|flex|inline-flex|grid))$/;

function splitWrapperClasses(className: string): {
  outerClass: string;
  innerClass: string;
} {
  const outer: string[] = [];
  const inner: string[] = [];
  for (const token of className.split(/\s+/).filter(Boolean)) {
    if (OUTER_LAYOUT_CLASS_RE.test(token)) {
      outer.push(token);
    } else {
      inner.push(token);
    }
  }
  return {
    outerClass: outer.join(' '),
    innerClass: inner.join(' '),
  };
}

/**
 * Horizontal scroll wrapper for wide analytical tables.
 * Tracks `scrollLeft > 2` (`data-scrolled-x="true"`) for `.sticky-col-first` shadow,
 * plus right-edge overflow so wide tables render a subtle fade and a discreet
 * mobile "Desliza →" cue until the user starts scrolling horizontally.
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
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [hasScrolledX, setHasScrolledX] = useState(false);

  const { outerClass, innerClass } = useMemo(
    () => splitWrapperClasses(className),
    [className]
  );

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
      const scrolled = el.scrollLeft > 2;
      if (scrolled) {
        if (el.getAttribute('data-scrolled-x') !== 'true') {
          el.setAttribute('data-scrolled-x', 'true');
        }
      } else if (el.hasAttribute('data-scrolled-x')) {
        el.removeAttribute('data-scrolled-x');
      }

      const remainingRight = el.scrollWidth - el.clientWidth - el.scrollLeft;
      const nextCanScrollRight = remainingRight > 6;
      const nextHasScrolledX = el.scrollLeft > 12;

      setCanScrollRight((prev) => (prev === nextCanScrollRight ? prev : nextCanScrollRight));
      setHasScrolledX((prev) => (prev === nextHasScrolledX ? prev : nextHasScrolledX));
    };

    syncScrollState();
    el.addEventListener('scroll', syncScrollState, { passive: true });
    window.addEventListener('resize', syncScrollState, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(syncScrollState);
      ro.observe(el);
      if (el.firstElementChild) {
        ro.observe(el.firstElementChild);
      }
    }

    return () => {
      el.removeEventListener('scroll', syncScrollState);
      window.removeEventListener('resize', syncScrollState);
      if (ro) ro.disconnect();
    };
  }, []);

  return (
    <div className={`relative w-full ${outerClass}`}>
      <div
        ref={setMergedRef}
        onScroll={onScroll}
        className={`overflow-x-auto relative w-full ${innerClass}`}
        {...rest}
      >
        {children}
      </div>

      {/* Subtle right-edge fade indicating horizontal scroll availability */}
      {canScrollRight && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-0 bottom-0 w-7 z-20 bg-gradient-to-l from-white/95 via-white/55 to-transparent dark:from-[#0D1526]/95 dark:via-[#0D1526]/45 dark:to-transparent"
        />
      )}

      {/* Discreet mobile swipe cue until user starts scrolling */}
      {canScrollRight && !hasScrolledX && (
        <span
          aria-hidden="true"
          className="md:hidden pointer-events-none absolute top-1.5 right-1.5 z-20 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-white/95 dark:bg-[#0D1526]/95 border border-[#C4D3E4] dark:border-amber-400/35 text-[10.5px] font-semibold text-slate-700 dark:text-amber-300 shadow-xs"
        >
          Desliza →
        </span>
      )}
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
      className="relative"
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
        } ${className}`}
      >
        {children}
      </div>
    </div>
  );
}
