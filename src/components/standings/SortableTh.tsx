import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

export type SortDirection = 'asc' | 'desc';

interface SortableThProps<K extends string> {
  label: string;
  sortKey: K;
  activeSortKey: K | null;
  sortDir: SortDirection;
  onSort: (key: K) => void;
  align?: 'left' | 'right' | 'center';
  className?: string;
  title?: string;
}

export function SortableTh<K extends string>({
  label,
  sortKey,
  activeSortKey,
  sortDir,
  onSort,
  align = 'right',
  className = '',
  title,
}: SortableThProps<K>) {
  const isActive = activeSortKey === sortKey;
  const ariaSort = isActive ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none';

  const justifyClass =
    align === 'left'
      ? 'justify-start'
      : align === 'center'
      ? 'justify-center'
      : 'justify-end';

  return (
    <th
      scope="col"
      aria-sort={ariaSort}
      title={title}
      className={`py-2.5 px-2 font-semibold select-none ${
        align === 'left' ? 'text-left' : align === 'center' ? 'text-center' : 'text-right'
      } ${className}`}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`group inline-flex items-center gap-1 w-full whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-orange-400 rounded ${justifyClass} ${
          isActive ? 'text-orange-300' : 'text-slate-400 hover:text-slate-100'
        }`}
      >
        <span>{label}</span>
        {isActive ? (
          sortDir === 'asc' ? (
            <ArrowUp className="w-3 h-3 shrink-0 text-orange-400" aria-hidden="true" />
          ) : (
            <ArrowDown className="w-3 h-3 shrink-0 text-orange-400" aria-hidden="true" />
          )
        ) : (
          <ArrowUpDown
            className="w-3 h-3 shrink-0 text-slate-600 opacity-70 group-hover:opacity-100 group-hover:text-slate-300 transition-opacity"
            aria-hidden="true"
          />
        )}
      </button>
    </th>
  );
}
