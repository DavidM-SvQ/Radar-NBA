import { useMemo, useRef, useState } from 'react';
import { Star } from 'lucide-react';
import { useTableVirtualizer } from '../../hooks/useTableVirtualizer';
import type { ExperienceMode, WindowSize } from '../../types/nba';
import { formatSigned } from '../../utils/analytics';
import {
  TEAM_VS_NBA_METRIC_OPTIONS,
  VS_NBA_METRIC_OPTIONS,
  type TeamVsNbaMetricKey,
  type TeamVsNbaPerformanceRow,
  type VsNbaMetricKey,
  type VsNbaPerformanceRow,
} from '../../utils/dailySummaryAnalytics';
import { STICKY_THEAD_CLASS, sortRows } from '../../utils/tableSort';
import { NbaComparisonBar, SortableTh } from '../MetricUiHelpers';
import { MiniSparkline, PlayerAvatar, TeamLogo } from '../NbaVisuals';
import {
  MobilePaginationBar,
  useMobileCardPagination,
} from './MobileCardPaginator';
import { StickyTableScrollContainer } from '../StickyTableScrollContainer';
import { useHoverPreview } from '../../context/HoverPreviewContext';

export interface ActiveStreakMeta {
  count: number;
  label: string;
}

type PlayerVsNbaSortField =
  | 'watched'
  | 'name'
  | 'value'
  | 'zVsNba'
  | 'vsNbaPct'
  | 'self';

interface PlayerVsNbaExplorerTableProps {
  rows: VsNbaPerformanceRow[];
  metricKey: VsNbaMetricKey;
  windowSize: WindowSize;
  experienceMode: ExperienceMode;
  watchlistIds: Set<string>;
  activeStreaksByPlayerId: Map<string, ActiveStreakMeta>;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onResetFilters: () => void;
}

export function PlayerVsNbaExplorerTable({
  rows,
  metricKey,
  windowSize,
  experienceMode,
  watchlistIds,
  activeStreaksByPlayerId,
  onToggleWatchlist,
  onInspectEntity,
  onResetFilters,
}: PlayerVsNbaExplorerTableProps) {
  const { showPreview, hidePreview } = useHoverPreview();
  const [sortField, setSortField] = useState<PlayerVsNbaSortField | null>(null);
  const [sortAsc, setSortAsc] = useState(false);

  const activeMeta =
    VS_NBA_METRIC_OPTIONS.find((m) => m.key === metricKey) ||
    VS_NBA_METRIC_OPTIONS[0];
  const isComposite = activeMeta.key === 'composite';

  const handleSort = (field: PlayerVsNbaSortField) => {
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(field === 'name');
    }
  };

  const sortedRows = useMemo(() => {
    if (!sortField) return rows;
    return sortRows(
      rows,
      (r) => {
        switch (sortField) {
          case 'watched':
            return watchlistIds.has(`player:${r.playerId}`) ? 1 : 0;
          case 'name':
            return r.playerName;
          case 'value':
            return r.windowAvg;
          case 'zVsNba':
            return Math.abs(r.zVsNba);
          case 'vsNbaPct':
            return r.nbaPct;
          case 'self':
            return r.absDeltaVsSelf;
        }
      },
      sortAsc
    );
  }, [rows, sortField, sortAsc, watchlistIds]);

  const formatMetricVal = (val: number) => {
    if (isComposite) return `${formatSigned(val, 2)}σ`;
    const numStr = activeMeta.signed
      ? formatSigned(val, activeMeta.decimals)
      : val.toFixed(activeMeta.decimals);
    return `${numStr}${activeMeta.unit === '%' ? '%' : ''}`;
  };

  const mobilePagination = useMobileCardPagination(
    sortedRows,
    `p:${metricKey}:${sortField ?? 'default'}:${sortAsc}:${sortedRows.length}:${windowSize}`
  );

  const desktopScrollRef = useRef<HTMLDivElement | null>(null);
  const desktopTbodyRef = useRef<HTMLTableSectionElement | null>(null);
  const desktopVirtual = useTableVirtualizer({
    itemCount: sortedRows.length,
    estimateRowHeight: 64,
    overscan: 10,
    threshold: 45,
    scrollContainerRef: desktopScrollRef,
    tbodyRef: desktopTbodyRef,
    resetKey: `p|${metricKey}|${sortField ?? 'default'}|${sortAsc}|${sortedRows.length}|${windowSize}`,
  });
  const desktopVisibleRows = useMemo(
    () => sortedRows.slice(desktopVirtual.startIndex, desktopVirtual.endIndex),
    [sortedRows, desktopVirtual.startIndex, desktopVirtual.endIndex]
  );

  if (sortedRows.length === 0) {
    return (
      <div className="py-10 px-6 text-center">
        <p className="text-sm font-medium text-slate-200">
          Sin jugadores cualificados frente a la media NBA con los filtros actuales.
        </p>
        <p className="mt-1 text-xs text-slate-400 max-w-md mx-auto">
          Prueba a ampliar la búsqueda, quitar el filtro de racha activa o cambiar la dirección.
        </p>
        <button
          type="button"
          onClick={onResetFilters}
          className="mt-3.5 px-3.5 py-1.5 text-xs font-semibold bg-orange-500 text-slate-950 rounded-lg hover:bg-orange-400 transition-colors whitespace-nowrap shrink-0"
        >
          Restablecer filtros recomendados
        </button>
      </div>
    );
  }

  const mobileSortOptions: Array<{ id: PlayerVsNbaSortField; label: string }> = [
    { id: 'zVsNba', label: 'Distancia NBA' },
    { id: 'value', label: `Últ. ${windowSize} PJ` },
    { id: 'vsNbaPct', label: 'Percentil NBA' },
    { id: 'self', label: 'Vs su media' },
  ];

  return (
    <div>
      {/* Mobile Sort Strip + Paginated Cards */}
      <div ref={mobilePagination.containerRef} className="md:hidden">
        <div className="px-3.5 py-2 bg-[#0F172A]/70 border-b border-[#1E293B] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
            Ordenar:
          </span>
          {mobileSortOptions.map((opt) => {
            const active = sortField === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSort(opt.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#1E293B] text-orange-400 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
                {active ? (sortAsc ? ' ↑' : ' ↓') : ''}
              </button>
            );
          })}
        </div>

        <div className="divide-y divide-[#1E293B]">
          {mobilePagination.pageItems.map((r) => {
            const wKey = `player:${r.playerId}`;
            const watched = watchlistIds.has(wKey);
            const isPos = r.direction === 'positive';
            const streak = activeStreaksByPlayerId.get(r.playerId);

            return (
              <div
                key={r.playerId}
                onClick={() => onInspectEntity('player', r.playerId)}
                className="p-3.5 hover:bg-[#182338] active:bg-[#182338] cursor-pointer transition-colors space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      aria-label="Alternar seguimiento"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleWatchlist(wKey);
                      }}
                      className="p-2 -m-1.5 rounded text-slate-400 hover:text-orange-400 shrink-0 touch-manipulation"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          watched ? 'fill-orange-400 text-orange-400' : ''
                        }`}
                      />
                    </button>
                    <PlayerAvatar
                      playerId={r.playerId}
                      name={r.playerName}
                      headshotUrl={r.headshotUrl}
                      teamAbbr={r.teamAbbr}
                      showTeamBadge
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-100 truncate">
                        {r.playerName}
                      </div>
                      <div className="text-xs text-slate-400 truncate font-mono tabular-nums">
                        {r.teamAbbr}
                        {r.position ? ` · ${r.position}` : ''} · {r.windowMinutes.toFixed(0)}m
                      </div>
                    </div>
                  </div>

                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div
                      className={`text-sm font-semibold ${
                        isPos ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {isPos ? '▲' : '▼'} {formatMetricVal(r.windowAvg)}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {isComposite
                        ? `${r.tierLabel} · P${r.nbaPct}`
                        : `${formatSigned(r.absDiffVsNba, 1)} vs NBA (${r.nbaMean.toFixed(1)})`}
                    </div>
                  </div>
                </div>

                <div className="text-[11px] font-mono tabular-nums text-slate-400 truncate">
                  {r.statLineSummary}
                </div>

                <NbaComparisonBar
                  value={r.windowAvg}
                  benchmark={r.benchmark}
                  showValueLabel={r.showValueLabel}
                />

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span
                    className={`font-medium ${
                      r.stabilityTone === 'surge'
                        ? 'text-emerald-400'
                        : r.stabilityTone === 'slump'
                        ? 'text-rose-400'
                        : 'text-slate-300'
                    }`}
                  >
                    {r.stabilityTone === 'surge'
                      ? '▲ '
                      : r.stabilityTone === 'slump'
                      ? '▼ '
                      : '• '}
                    {r.stabilityLabel} · Media propia {formatMetricVal(r.seasonAvg)}
                  </span>
                  {streak && (
                    <span className="text-[11px] font-mono tabular-nums text-orange-300">
                      Racha {streak.count} PJ · {streak.label}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <MobilePaginationBar
          page={mobilePagination.page}
          totalPages={mobilePagination.totalPages}
          totalItems={mobilePagination.totalItems}
          startIdx={mobilePagination.startIdx}
          endIdx={mobilePagination.endIdx}
          onPageChange={mobilePagination.setPage}
          entityLabel="jugadores"
        />
      </div>

      {/* Desktop Full Scrollable Table */}
      <StickyTableScrollContainer
        ref={desktopScrollRef}
        className="hidden md:block overflow-y-auto max-h-[68vh]"
      >
        <table className="w-full text-left border-collapse">
          <thead className={STICKY_THEAD_CLASS}>
            <tr className="border-b border-[#1E293B] text-xs text-slate-400">
              <SortableTh
                label="Seg."
                align="left"
                compact
                active={sortField === 'watched'}
                asc={sortAsc}
                onSort={() => handleSort('watched')}
                className="py-3 pl-4 pr-2 w-10"
              />
              <SortableTh
                label="Jugador y línea reciente"
                align="left"
                active={sortField === 'name'}
                asc={sortAsc}
                onSort={() => handleSort('name')}
                className="py-3 px-3 sticky-col-first"
              />
              <SortableTh
                label={`Últ. ${windowSize} PJ`}
                helpKey={activeMeta.helpKey}
                align="right"
                active={sortField === 'value'}
                asc={sortAsc}
                onSort={() => handleSort('value')}
                className="py-3 px-3"
              />
              <SortableTh
                label="Distancia vs Media NBA"
                helpKey="vsNbaComposite"
                align="right"
                active={sortField === 'zVsNba'}
                asc={sortAsc}
                onSort={() => handleSort('zVsNba')}
                className="py-3 px-3"
              />
              <SortableTh
                label="Posición en la liga"
                helpKey="vsLeagueBar"
                align="left"
                active={sortField === 'vsNbaPct'}
                asc={sortAsc}
                onSort={() => handleSort('vsNbaPct')}
                className="py-3 px-3 min-w-[225px]"
              />
              <SortableTh
                label="Contexto vs su media y racha"
                helpKey="stabilityContext"
                align="left"
                active={sortField === 'self'}
                asc={sortAsc}
                onSort={() => handleSort('self')}
                className="py-3 pl-3 pr-4 min-w-[220px]"
              />
            </tr>
          </thead>
          <tbody ref={desktopTbodyRef} className="divide-y divide-[#1E293B] text-sm">
            {desktopVirtual.topSpacerPx > 0 && (
              <tr aria-hidden="true" className="border-0 pointer-events-none">
                <td
                  colSpan={6}
                  className="p-0 border-0"
                  style={{ height: `${desktopVirtual.topSpacerPx}px` }}
                />
              </tr>
            )}
            {desktopVisibleRows.map((r) => {
              const wKey = `player:${r.playerId}`;
              const watched = watchlistIds.has(wKey);
              const isPos = r.direction === 'positive';
              const streak = activeStreaksByPlayerId.get(r.playerId);

              return (
                <tr
                  key={r.playerId}
                  data-virtual-row="true"
                  onClick={() => onInspectEntity('player', r.playerId)}
                  className="hover:bg-[#182338] cursor-pointer transition-colors"
                >
                  <td
                    className="py-2.5 pl-4 pr-2"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleWatchlist(wKey);
                    }}
                  >
                    <button
                      type="button"
                      aria-label="Alternar seguimiento"
                      className="p-1 rounded text-slate-400 hover:text-orange-400 transition-colors"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          watched ? 'fill-orange-400 text-orange-400' : ''
                        }`}
                      />
                    </button>
                  </td>
                  <td
                    className="py-2.5 px-3 sticky-col-first"
                    onMouseEnter={(e) =>
                      showPreview(
                        {
                          type: 'player',
                          id: r.playerId,
                          name: r.playerName,
                          abbr: r.teamAbbr,
                        },
                        e.currentTarget
                      )
                    }
                    onMouseLeave={hidePreview}
                  >
                    <div className="flex items-center gap-2.5">
                      <PlayerAvatar
                        playerId={r.playerId}
                        name={r.playerName}
                        headshotUrl={r.headshotUrl}
                        teamAbbr={r.teamAbbr}
                        showTeamBadge
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="font-medium text-slate-100 whitespace-nowrap">
                          {r.playerName}{' '}
                          <span className="text-xs font-normal text-slate-400">
                            · {r.teamAbbr}
                            {r.position ? ` · ${r.position}` : ''} ·{' '}
                            {r.windowMinutes.toFixed(0)}m
                          </span>
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
                          {r.statLineSummary}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-2.5">
                      <MiniSparkline
                        values={r.sparkValues}
                        referenceValue={isComposite ? undefined : r.nbaMean}
                        width={48}
                        height={16}
                        positiveIsGood={metricKey !== 'turnovers'}
                        title={
                          isComposite
                            ? `Evolución Game Score en los últimos ${r.sparkValues.length} PJ`
                            : `Últimos ${r.sparkValues.length} PJ frente a media NBA (${r.nbaMean.toFixed(1)})`
                        }
                      />
                      <span
                        className={`font-semibold ${
                          isPos ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatMetricVal(r.windowAvg)}
                      </span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    <div
                      className={`font-semibold ${
                        isPos ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {isPos ? '▲' : '▼'}{' '}
                      {isComposite
                        ? `${formatSigned(r.zVsNba, 2)}σ`
                        : `${formatSigned(
                            r.absDiffVsNba,
                            1,
                            activeMeta.unit === '%' ? ' pp' : ''
                          )}`}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {isComposite
                        ? 'Media rotación 0.00σ'
                        : `Media NBA ${r.nbaMean.toFixed(1)}${
                            activeMeta.unit === '%' ? '%' : ''
                          }${
                            experienceMode === 'advanced'
                              ? ` · ${formatSigned(r.zVsNba, 2)}σ`
                              : ''
                          }`}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <NbaComparisonBar
                      value={r.windowAvg}
                      benchmark={r.benchmark}
                      compact
                      showValueLabel={r.showValueLabel}
                    />
                  </td>
                  <td className="py-2.5 pl-3 pr-4 whitespace-nowrap">
                    <div
                      className={`text-xs font-medium ${
                        r.stabilityTone === 'surge'
                          ? 'text-emerald-400'
                          : r.stabilityTone === 'slump'
                          ? 'text-rose-400'
                          : 'text-slate-300'
                      }`}
                    >
                      {r.stabilityTone === 'surge'
                        ? '▲ '
                        : r.stabilityTone === 'slump'
                        ? '▼ '
                        : '• '}
                      {r.stabilityLabel}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-400">
                      Media propia {formatMetricVal(r.seasonAvg)}
                    </div>
                    {streak && (
                      <div className="text-[11px] font-mono tabular-nums text-orange-300 mt-0.5 truncate max-w-[230px]">
                        Racha activa: {streak.count} PJ · {streak.label}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
            {desktopVirtual.bottomSpacerPx > 0 && (
              <tr aria-hidden="true" className="border-0 pointer-events-none">
                <td
                  colSpan={6}
                  className="p-0 border-0"
                  style={{ height: `${desktopVirtual.bottomSpacerPx}px` }}
                />
              </tr>
            )}
          </tbody>
        </table>
      </StickyTableScrollContainer>
    </div>
  );
}

type TeamVsNbaSortField =
  | 'watched'
  | 'name'
  | 'value'
  | 'zVsNba'
  | 'vsNbaPct'
  | 'self';

interface TeamVsNbaExplorerTableProps {
  rows: TeamVsNbaPerformanceRow[];
  metricKey: TeamVsNbaMetricKey;
  windowSize: WindowSize;
  experienceMode: ExperienceMode;
  watchlistIds: Set<string>;
  activeStreaksByTeamId: Map<string, ActiveStreakMeta>;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onResetFilters: () => void;
}

export function TeamVsNbaExplorerTable({
  rows,
  metricKey,
  windowSize,
  experienceMode,
  watchlistIds,
  activeStreaksByTeamId,
  onToggleWatchlist,
  onInspectEntity,
  onResetFilters,
}: TeamVsNbaExplorerTableProps) {
  const { showPreview, hidePreview } = useHoverPreview();
  const [sortField, setSortField] = useState<TeamVsNbaSortField | null>(null);
  const [sortAsc, setSortAsc] = useState(false);

  const activeMeta =
    TEAM_VS_NBA_METRIC_OPTIONS.find((m) => m.key === metricKey) ||
    TEAM_VS_NBA_METRIC_OPTIONS[0];
  const isComposite = activeMeta.key === 'composite';

  const handleSort = (field: TeamVsNbaSortField) => {
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(field === 'name');
    }
  };

  const sortedRows = useMemo(() => {
    if (!sortField) return rows;
    return sortRows(
      rows,
      (r) => {
        switch (sortField) {
          case 'watched':
            return watchlistIds.has(`team:${r.teamId}`) ? 1 : 0;
          case 'name':
            return r.teamName;
          case 'value':
            return r.windowAvg;
          case 'zVsNba':
            return Math.abs(r.zVsNba);
          case 'vsNbaPct':
            return r.nbaPct;
          case 'self':
            return r.absDeltaVsSelf;
        }
      },
      sortAsc
    );
  }, [rows, sortField, sortAsc, watchlistIds]);

  const formatMetricVal = (val: number) => {
    if (isComposite) return `${formatSigned(val, 2)}σ`;
    const numStr = activeMeta.signed
      ? formatSigned(val, activeMeta.decimals)
      : val.toFixed(activeMeta.decimals);
    return `${numStr}${activeMeta.unit}`;
  };

  const mobilePagination = useMobileCardPagination(
    sortedRows,
    `t:${metricKey}:${sortField ?? 'default'}:${sortAsc}:${sortedRows.length}:${windowSize}`
  );

  if (sortedRows.length === 0) {
    return (
      <div className="py-10 px-6 text-center">
        <p className="text-sm font-medium text-slate-200">
          Sin franquicias cualificadas frente a la media NBA con los filtros actuales.
        </p>
        <p className="mt-1 text-xs text-slate-400 max-w-md mx-auto">
          Prueba a ampliar la búsqueda, quitar el filtro de racha activa o cambiar la dirección.
        </p>
        <button
          type="button"
          onClick={onResetFilters}
          className="mt-3.5 px-3.5 py-1.5 text-xs font-semibold bg-orange-500 text-slate-950 rounded-lg hover:bg-orange-400 transition-colors whitespace-nowrap shrink-0"
        >
          Restablecer filtros recomendados
        </button>
      </div>
    );
  }

  const mobileSortOptions: Array<{ id: TeamVsNbaSortField; label: string }> = [
    { id: 'zVsNba', label: 'Distancia NBA' },
    { id: 'value', label: `Últ. ${windowSize} PJ` },
    { id: 'vsNbaPct', label: 'Percentil NBA' },
    { id: 'self', label: 'Vs su media' },
  ];

  return (
    <div>
      {/* Mobile Sort Strip + Paginated Cards */}
      <div ref={mobilePagination.containerRef} className="md:hidden">
        <div className="px-3.5 py-2 bg-[#0F172A]/70 border-b border-[#1E293B] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
            Ordenar:
          </span>
          {mobileSortOptions.map((opt) => {
            const active = sortField === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSort(opt.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#1E293B] text-orange-400 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
                {active ? (sortAsc ? ' ↑' : ' ↓') : ''}
              </button>
            );
          })}
        </div>

        <div className="divide-y divide-[#1E293B]">
          {mobilePagination.pageItems.map((r) => {
            const wKey = `team:${r.teamId}`;
            const watched = watchlistIds.has(wKey);
            const isPos = r.direction === 'positive';
            const streak = activeStreaksByTeamId.get(r.teamId);

            return (
              <div
                key={r.teamId}
                onClick={() => onInspectEntity('team', r.teamId)}
                className="p-3.5 hover:bg-[#182338] active:bg-[#182338] cursor-pointer transition-colors space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      aria-label="Alternar seguimiento"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleWatchlist(wKey);
                      }}
                      className="p-2 -m-1.5 rounded text-slate-400 hover:text-orange-400 shrink-0 touch-manipulation"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          watched ? 'fill-orange-400 text-orange-400' : ''
                        }`}
                      />
                    </button>
                    <TeamLogo
                      abbr={r.teamAbbr}
                      teamId={r.teamId}
                      logoUrl={r.logoUrl}
                      size="sm"
                      framed
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-100 truncate">
                        {r.teamName}
                      </div>
                      <div className="text-xs text-slate-400 truncate font-mono tabular-nums">
                        {r.recordLabel} · Últ. {r.sampleGames}P: {r.recentRecordLabel} · {r.streakCode}
                      </div>
                    </div>
                  </div>

                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div
                      className={`text-sm font-semibold ${
                        isPos ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {isPos ? '▲' : '▼'} {formatMetricVal(r.windowAvg)}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {isComposite
                        ? `${r.tierLabel} · P${r.nbaPct}`
                        : `${formatSigned(
                            r.absDiffVsNba,
                            1,
                            activeMeta.unit === '%' ? ' pp' : ''
                          )} vs NBA (${r.nbaMean.toFixed(1)}${
                            activeMeta.unit === '%' ? '%' : ''
                          })`}
                    </div>
                  </div>
                </div>

                <div className="text-[11px] font-mono tabular-nums text-slate-400 truncate">
                  {r.statLineSummary}
                </div>

                <NbaComparisonBar
                  value={r.windowAvg}
                  benchmark={r.benchmark}
                  showValueLabel={r.showValueLabel}
                />

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span
                    className={`font-medium ${
                      r.stabilityTone === 'surge'
                        ? 'text-emerald-400'
                        : r.stabilityTone === 'slump'
                        ? 'text-rose-400'
                        : 'text-slate-300'
                    }`}
                  >
                    {r.stabilityTone === 'surge'
                      ? '▲ '
                      : r.stabilityTone === 'slump'
                      ? '▼ '
                      : '• '}
                    {r.stabilityLabel} · Media propia {formatMetricVal(r.seasonAvg)}
                  </span>
                  {streak && (
                    <span className="text-[11px] font-mono tabular-nums text-orange-300">
                      Racha {streak.count} PJ · {streak.label}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <MobilePaginationBar
          page={mobilePagination.page}
          totalPages={mobilePagination.totalPages}
          totalItems={mobilePagination.totalItems}
          startIdx={mobilePagination.startIdx}
          endIdx={mobilePagination.endIdx}
          onPageChange={mobilePagination.setPage}
          entityLabel="equipos"
        />
      </div>

      {/* Desktop Full Scrollable Table */}
      <StickyTableScrollContainer className="hidden md:block overflow-y-auto max-h-[68vh]">
        <table className="w-full text-left border-collapse">
          <thead className={STICKY_THEAD_CLASS}>
            <tr className="border-b border-[#1E293B] text-xs text-slate-400">
              <SortableTh
                label="Seg."
                align="left"
                compact
                active={sortField === 'watched'}
                asc={sortAsc}
                onSort={() => handleSort('watched')}
                className="py-3 pl-4 pr-2 w-10"
              />
              <SortableTh
                label="Franquicia y perfil reciente"
                align="left"
                active={sortField === 'name'}
                asc={sortAsc}
                onSort={() => handleSort('name')}
                className="py-3 px-3 sticky-col-first"
              />
              <SortableTh
                label={`Últ. ${windowSize} PJ`}
                helpKey={activeMeta.helpKey}
                align="right"
                active={sortField === 'value'}
                asc={sortAsc}
                onSort={() => handleSort('value')}
                className="py-3 px-3"
              />
              <SortableTh
                label="Distancia vs Media NBA"
                helpKey="vsNbaComposite"
                align="right"
                active={sortField === 'zVsNba'}
                asc={sortAsc}
                onSort={() => handleSort('zVsNba')}
                className="py-3 px-3"
              />
              <SortableTh
                label="Posición en la liga"
                helpKey="vsLeagueBar"
                align="left"
                active={sortField === 'vsNbaPct'}
                asc={sortAsc}
                onSort={() => handleSort('vsNbaPct')}
                className="py-3 px-3 min-w-[225px]"
              />
              <SortableTh
                label="Contexto vs su media y racha"
                helpKey="stabilityContext"
                align="left"
                active={sortField === 'self'}
                asc={sortAsc}
                onSort={() => handleSort('self')}
                className="py-3 pl-3 pr-4 min-w-[220px]"
              />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B] text-sm">
            {sortedRows.map((r) => {
              const wKey = `team:${r.teamId}`;
              const watched = watchlistIds.has(wKey);
              const isPos = r.direction === 'positive';
              const streak = activeStreaksByTeamId.get(r.teamId);

              return (
                <tr
                  key={r.teamId}
                  onClick={() => onInspectEntity('team', r.teamId)}
                  className="hover:bg-[#182338] cursor-pointer transition-colors"
                >
                  <td
                    className="py-2.5 pl-4 pr-2"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleWatchlist(wKey);
                    }}
                  >
                    <button
                      type="button"
                      aria-label="Alternar seguimiento"
                      className="p-1 rounded text-slate-400 hover:text-orange-400 transition-colors"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          watched ? 'fill-orange-400 text-orange-400' : ''
                        }`}
                      />
                    </button>
                  </td>
                  <td
                    className="py-2.5 px-3 sticky-col-first"
                    onMouseEnter={(e) =>
                      showPreview(
                        {
                          type: 'team',
                          id: r.teamId,
                          name: r.teamName,
                          abbr: r.teamAbbr,
                        },
                        e.currentTarget
                      )
                    }
                    onMouseLeave={hidePreview}
                  >
                    <div className="flex items-center gap-2.5">
                      <TeamLogo
                        abbr={r.teamAbbr}
                        teamId={r.teamId}
                        logoUrl={r.logoUrl}
                        size="sm"
                        framed
                      />
                      <div className="min-w-0">
                        <div className="font-medium text-slate-100 whitespace-nowrap">
                          {r.teamName}{' '}
                          <span className="text-xs font-normal text-slate-400 font-mono tabular-nums">
                            ({r.recordLabel}) · Últ. {r.sampleGames}P: {r.recentRecordLabel}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
                          {r.statLineSummary}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-2.5">
                      <MiniSparkline
                        values={r.sparkValues}
                        referenceValue={isComposite ? undefined : r.nbaMean}
                        width={48}
                        height={16}
                        positiveIsGood={!r.lowerIsBetter}
                        title={
                          isComposite
                            ? `Evolución Net Rating en los últimos ${r.sparkValues.length} PJ`
                            : `Últimos ${r.sparkValues.length} PJ frente a media NBA (${r.nbaMean.toFixed(1)})`
                        }
                      />
                      <span
                        className={`font-semibold ${
                          isPos ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatMetricVal(r.windowAvg)}
                      </span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    <div
                      className={`font-semibold ${
                        isPos ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {isPos ? '▲' : '▼'}{' '}
                      {isComposite
                        ? `${formatSigned(r.zVsNba, 2)}σ`
                        : `${formatSigned(
                            r.absDiffVsNba,
                            1,
                            activeMeta.unit === '%' ? ' pp' : ''
                          )}`}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {isComposite
                        ? 'Media liga 0.00σ'
                        : `Media NBA ${r.nbaMean.toFixed(1)}${
                            activeMeta.unit === '%' ? '%' : ''
                          }${
                            experienceMode === 'advanced'
                              ? ` · ${formatSigned(r.zVsNba, 2)}σ`
                              : ''
                          }`}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <NbaComparisonBar
                      value={r.windowAvg}
                      benchmark={r.benchmark}
                      compact
                      showValueLabel={r.showValueLabel}
                    />
                  </td>
                  <td className="py-2.5 pl-3 pr-4 whitespace-nowrap">
                    <div
                      className={`text-xs font-medium ${
                        r.stabilityTone === 'surge'
                          ? 'text-emerald-400'
                          : r.stabilityTone === 'slump'
                          ? 'text-rose-400'
                          : 'text-slate-300'
                      }`}
                    >
                      {r.stabilityTone === 'surge'
                        ? '▲ '
                        : r.stabilityTone === 'slump'
                        ? '▼ '
                        : '• '}
                      {r.stabilityLabel}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-400">
                      Media propia {formatMetricVal(r.seasonAvg)} · Racha {r.streakCode}
                    </div>
                    {streak && (
                      <div className="text-[11px] font-mono tabular-nums text-orange-300 mt-0.5 truncate max-w-[230px]">
                        Racha activa: {streak.count} PJ · {streak.label}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </StickyTableScrollContainer>
    </div>
  );
}
