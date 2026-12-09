import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export const DEFAULT_MOBILE_CARD_PAGE_SIZE = 6;

export function useMobileCardPagination<T>(
  items: readonly T[],
  resetKey: string | number,
  pageSize: number = DEFAULT_MOBILE_CARD_PAGE_SIZE
) {
  const [page, setPage] = useState(1);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [resetKey, pageSize]);

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const startIdx = (safePage - 1) * pageSize;
  const endIdx = Math.min(startIdx + pageSize, totalItems);
  const pageItems = items.slice(startIdx, endIdx);

  const handleChangePage = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    if (clamped === safePage) return;
    setPage(clamped);
    requestAnimationFrame(() => {
      containerRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    });
  };

  return {
    containerRef,
    page: safePage,
    totalPages,
    totalItems,
    startIdx,
    endIdx,
    pageItems,
    setPage: handleChangePage,
  };
}

interface MobilePaginationBarProps {
  page: number;
  totalPages: number;
  totalItems: number;
  startIdx: number;
  endIdx: number;
  onPageChange: (nextPage: number) => void;
  entityLabel?: string;
}

export function MobilePaginationBar({
  page,
  totalPages,
  totalItems,
  startIdx,
  endIdx,
  onPageChange,
  entityLabel = 'registros',
}: MobilePaginationBarProps) {
  if (totalItems === 0 || totalPages <= 1) return null;

  return (
    <div className="px-3.5 py-2.5 bg-[#0F172A]/85 border-t border-[#1E293B] flex items-center justify-between gap-2">
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
        className="min-h-[40px] px-3 py-1.5 inline-flex items-center gap-1 rounded-lg border border-[#1E293B] bg-[#131C2E] text-xs font-medium text-slate-200 hover:bg-[#182338] disabled:opacity-35 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 touch-manipulation"
      >
        <ChevronLeft className="w-3.5 h-3.5 text-orange-400" />
        <span>Anterior</span>
      </button>

      <div className="text-center min-w-0 font-mono tabular-nums">
        <div className="text-[11px] font-semibold text-slate-200 whitespace-nowrap">
          {startIdx + 1}–{endIdx} de {totalItems}
        </div>
        <div className="text-[10px] text-slate-400 whitespace-nowrap">
          Pág {page}/{totalPages} · {entityLabel}
        </div>
      </div>

      <button
        type="button"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
        className="min-h-[40px] px-3 py-1.5 inline-flex items-center gap-1 rounded-lg border border-[#1E293B] bg-[#131C2E] text-xs font-medium text-slate-200 hover:bg-[#182338] disabled:opacity-35 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 touch-manipulation"
      >
        <span>Siguiente</span>
        <ChevronRight className="w-3.5 h-3.5 text-orange-400" />
      </button>
    </div>
  );
}
