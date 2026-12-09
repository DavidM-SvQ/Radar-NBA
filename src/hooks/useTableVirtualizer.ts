import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { useVisualDensity } from '../context/VisualDensityContext';

export interface UseTableVirtualizerOptions {
  /** Total number of rows in the dataset. */
  itemCount: number;
  /** Estimated height in pixels for each row before DOM measurement. */
  estimateRowHeight: number;
  /** Extra rows rendered above and below the visible viewport for smooth 60 FPS scrolling. */
  overscan?: number;
  /** Below or equal to this row count, virtualization is bypassed and all rows render natively. */
  threshold?: number;
  /** Disable virtualization dynamically (e.g. mobile cards or inactive tab). */
  enabled?: boolean;
  /**
   * Optional scrollable container ref (e.g. a wrapper with `overflow-auto max-h-[72vh]`).
   * When omitted, the hook automatically virtualizes against `window` scroll.
   */
  scrollContainerRef?: RefObject<HTMLElement | null>;
  /** Ref attached to the `<tbody>` element for accurate viewport offset and row height measurement. */
  tbodyRef: RefObject<HTMLTableSectionElement | null>;
  /**
   * Optional key representing active sort/filter/tab state.
   * When changed in container-scroll mode, scrolls back to the top so users never land on an empty spacer.
   */
  resetKey?: string | number;
}

export interface UseTableVirtualizerResult {
  isVirtualized: boolean;
  startIndex: number;
  endIndex: number;
  topSpacerPx: number;
  bottomSpacerPx: number;
  totalHeightPx: number;
  measuredRowHeight: number;
}

interface VisibleRange {
  start: number;
  end: number;
}

/**
 * Zero-dependency 60 FPS table row virtualizer supporting both container-scroll
 * (`overflow-auto max-h-*`) and full-page window-scroll `<table>` layouts.
 *
 * Preserves native `<table>` semantics, sticky `<thead>`, column alignment,
 * and React row interactions while keeping DOM node counts flat.
 */
export function useTableVirtualizer({
  itemCount,
  estimateRowHeight,
  overscan = 10,
  threshold = 60,
  enabled = true,
  scrollContainerRef,
  tbodyRef,
  resetKey,
}: UseTableVirtualizerOptions): UseTableVirtualizerResult {
  const { density, isCompact } = useVisualDensity();
  const adjustedEstimate = isCompact
    ? Math.max(28, Math.round(estimateRowHeight * 0.76))
    : estimateRowHeight;
  const safeEstimate = Math.max(24, Math.round(adjustedEstimate));
  const shouldVirtualize = enabled && itemCount > threshold;

  const [measuredRowHeight, setMeasuredRowHeight] = useState<number>(safeEstimate);
  const [range, setRange] = useState<VisibleRange>(() => ({
    start: 0,
    end: Math.min(itemCount, Math.max(24, overscan * 2 + 12)),
  }));

  const rowHeightRef = useRef<number>(measuredRowHeight);
  rowHeightRef.current = measuredRowHeight;

  const itemCountRef = useRef<number>(itemCount);
  itemCountRef.current = itemCount;

  const rafIdRef = useRef<number | null>(null);
  const prevResetKeyRef = useRef<string | number | undefined>(resetKey);

  // Sync estimated height if caller changes row density mode (e.g. simple vs pro)
  useEffect(() => {
    setMeasuredRowHeight(safeEstimate);
  }, [safeEstimate]);

  const computeRange = useCallback((): VisibleRange => {
    const count = itemCountRef.current;
    if (count <= 0) return { start: 0, end: 0 };

    const rowH = Math.max(24, rowHeightRef.current);
    const tbody = tbodyRef.current;
    const container = scrollContainerRef?.current ?? null;

    let visibleTopPx = 0;
    let visibleBottomPx = rowH * 20;

    if (container) {
      const containerHeight = container.clientHeight || 640;
      let tbodyOffsetInContainer = 0;
      if (tbody) {
        const containerRect = container.getBoundingClientRect();
        const tbodyRect = tbody.getBoundingClientRect();
        tbodyOffsetInContainer = Math.max(
          0,
          tbodyRect.top - containerRect.top + container.scrollTop,
        );
      }
      const relativeScrollTop = container.scrollTop - tbodyOffsetInContainer;
      visibleTopPx = Math.max(0, relativeScrollTop);
      visibleBottomPx = Math.max(0, relativeScrollTop + containerHeight);
    } else if (typeof window !== 'undefined') {
      const viewportHeight = window.innerHeight || 800;
      if (tbody) {
        const tbodyTop = tbody.getBoundingClientRect().top;
        visibleTopPx = Math.max(0, -tbodyTop);
        visibleBottomPx = Math.max(0, viewportHeight - tbodyTop);
      } else {
        visibleTopPx = 0;
        visibleBottomPx = viewportHeight;
      }
    }

    const totalPx = count * rowH;
    // Keep a small pre-warm slice if table is completely below/above viewport
    if (visibleBottomPx <= 0) {
      return { start: 0, end: Math.min(count, Math.max(16, overscan * 2)) };
    }
    if (visibleTopPx >= totalPx) {
      const tailCount = Math.max(16, overscan * 2);
      return { start: Math.max(0, count - tailCount), end: count };
    }

    const rawStart = Math.floor(visibleTopPx / rowH) - overscan;
    const rawEnd = Math.ceil(visibleBottomPx / rowH) + overscan;

    const start = Math.max(0, Math.min(count - 1, rawStart));
    const end = Math.max(start + 1, Math.min(count, rawEnd));

    return { start, end };
  }, [overscan, scrollContainerRef, tbodyRef]);

  const scheduleUpdate = useCallback(() => {
    if (!shouldVirtualize) return;
    if (rafIdRef.current !== null) return;
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      const next = computeRange();
      setRange((prev) =>
        prev.start === next.start && prev.end === next.end ? prev : next,
      );
    });
  }, [computeRange, shouldVirtualize]);

  // Measure actual rendered row height once visible rows mount
  useEffect(() => {
    if (!shouldVirtualize) return;
    const tbody = tbodyRef.current;
    if (!tbody) return;

    const rows = tbody.querySelectorAll<HTMLTableRowElement>('tr[data-virtual-row="true"]');
    if (rows.length === 0) return;

    const sampleLimit = Math.min(rows.length, 8);
    let sum = 0;
    let valid = 0;
    for (let i = 0; i < sampleLimit; i += 1) {
      const h = rows[i].getBoundingClientRect().height;
      if (h >= 24 && h <= 240) {
        sum += h;
        valid += 1;
      }
    }
    if (valid === 0) return;

    const avg = Math.round(sum / valid);
    if (Math.abs(avg - rowHeightRef.current) >= 2) {
      setMeasuredRowHeight(avg);
    }
  }, [shouldVirtualize, range.start, range.end, itemCount, tbodyRef, density]);

  // Reset container scroll on sort/filter change
  useEffect(() => {
    if (prevResetKeyRef.current === resetKey) return;
    prevResetKeyRef.current = resetKey;

    const container = scrollContainerRef?.current;
    if (container && container.scrollTop > 0) {
      container.scrollTop = 0;
    }
    if (shouldVirtualize) {
      const next = computeRange();
      setRange((prev) =>
        prev.start === next.start && prev.end === next.end ? prev : next,
      );
    }
  }, [resetKey, scrollContainerRef, shouldVirtualize, computeRange]);

  // Recalculate when dataset size, measured row height, or activation changes
  useEffect(() => {
    if (!shouldVirtualize) return;
    const next = computeRange();
    setRange((prev) =>
      prev.start === next.start && prev.end === next.end ? prev : next,
    );
  }, [shouldVirtualize, itemCount, measuredRowHeight, computeRange]);

  // Subscribe to scroll and resize events
  useEffect(() => {
    if (!shouldVirtualize || typeof window === 'undefined') return;

    const container = scrollContainerRef?.current ?? null;
    const scrollTarget: EventTarget = container ?? window;

    scrollTarget.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });

    let resizeObserver: ResizeObserver | null = null;
    if (container && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(scheduleUpdate);
      resizeObserver.observe(container);
    }

    return () => {
      scrollTarget.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      if (resizeObserver) resizeObserver.disconnect();
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [shouldVirtualize, scrollContainerRef, scheduleUpdate]);

  const totalHeightPx = itemCount * measuredRowHeight;

  if (!shouldVirtualize) {
    return {
      isVirtualized: false,
      startIndex: 0,
      endIndex: itemCount,
      topSpacerPx: 0,
      bottomSpacerPx: 0,
      totalHeightPx,
      measuredRowHeight,
    };
  }

  // Clamp synchronously on render so filtering down to fewer rows never causes an out-of-range slice
  const clampedStart = Math.max(0, Math.min(itemCount, range.start));
  const clampedEnd = Math.max(clampedStart, Math.min(itemCount, range.end));

  const topSpacerPx = clampedStart * measuredRowHeight;
  const bottomSpacerPx = Math.max(0, (itemCount - clampedEnd) * measuredRowHeight);

  return {
    isVirtualized: true,
    startIndex: clampedStart,
    endIndex: clampedEnd,
    topSpacerPx,
    bottomSpacerPx,
    totalHeightPx,
    measuredRowHeight,
  };
}
