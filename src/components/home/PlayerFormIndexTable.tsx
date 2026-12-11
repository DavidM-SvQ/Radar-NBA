import { useMemo, useRef, useState } from 'react';
import { ArrowRight, Eye, EyeOff, Star } from 'lucide-react';
import { useTableVirtualizer } from '../../hooks/useTableVirtualizer';
import type { ActiveSection, ExperienceMode } from '../../types/nba';
import { formatSigned } from '../../utils/numberFormatters';
import type { PlayerFormIndexRow } from '../../utils/formIndex';
import {
  DEFAULT_FORM_INDEX_CONFIG,
  normalizeFormIndexConfig,
  type FormIndexConfig,
} from '../../utils/formIndexConfig';
import { STICKY_THEAD_CLASS, sortRows } from '../../utils/tableSort';
import { SortableTh } from '../MetricUiHelpers';
import { MiniSparkline, PlayerAvatar } from '../NbaVisuals';
import type { ActiveStreakMeta } from '../anomaly/AnomalyVsNbaTables';
import {
  MobilePaginationBar,
  useMobileCardPagination,
} from '../anomaly/MobileCardPaginator';
import { StickyTableScrollContainer } from '../StickyTableScrollContainer';
import { useHoverPreview } from '../../context/HoverPreviewContext';
import {
  PlayerQuickActions,
  type PlayerQuickTradePayload,
} from '../PlayerQuickActions';

type FormSortField =
  | 'watched'
  | 'name'
  | 'formScore'
  | 'levelScore'
  | 'surgeScore'
  | 'consistencyScore';

interface PlayerFormIndexTableProps {
  rows: PlayerFormIndexRow[];
  windowSize: number;
  minMinutes: number;
  formConfig?: FormIndexConfig;
  experienceMode: ExperienceMode;
  watchlistIds: Set<string>;
  activeStreaksByPlayerId?: Map<string, ActiveStreakMeta>;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onNavigateSection?: (section: ActiveSection) => void;
  onResetFilters: () => void;
  maxHeightClass?: string;
  includeUnavailable?: boolean;
  onToggleIncludeUnavailable?: (next: boolean) => void;
  excludedUnavailableCount?: number;
  onOpenInDuel?: (playerId: string) => void;
  onOpenTradeMachine?: (payload: PlayerQuickTradePayload) => void;
}

function getTierColorClass(tierId: PlayerFormIndexRow['tierId']): string {
  switch (tierId) {
    case 'hot':
      return 'text-emerald-400';
    case 'strong':
      return 'text-emerald-300';
    case 'rising':
      return 'text-sky-400';
    case 'steady':
      return 'text-slate-300';
    case 'slump':
      return 'text-rose-400';
  }
}

function getBarColorClass(tierId: PlayerFormIndexRow['tierId']): string {
  switch (tierId) {
    case 'hot':
      return 'bg-emerald-400';
    case 'strong':
      return 'bg-emerald-500';
    case 'rising':
      return 'bg-sky-400';
    case 'steady':
      return 'bg-slate-500';
    case 'slump':
      return 'bg-rose-500';
  }
}

export function PlayerFormIndexTable({
  rows,
  windowSize,
  minMinutes,
  formConfig,
  experienceMode,
  watchlistIds,
  activeStreaksByPlayerId,
  onToggleWatchlist,
  onInspectEntity,
  onNavigateSection,
  onResetFilters,
  maxHeightClass = 'max-h-[68vh]',
  includeUnavailable = false,
  onToggleIncludeUnavailable,
  excludedUnavailableCount = 0,
  onOpenInDuel,
  onOpenTradeMachine,
}: PlayerFormIndexTableProps) {
  const { showPreview, hidePreview } = useHoverPreview();
  const cfg = useMemo(
    () => (formConfig ? normalizeFormIndexConfig(formConfig) : DEFAULT_FORM_INDEX_CONFIG),
    [formConfig]
  );
  const [sortField, setSortField] = useState<FormSortField | null>(null);
  const [sortAsc, setSortAsc] = useState(false);

  const handleSort = (field: FormSortField) => {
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
          case 'formScore':
            return r.isUnavailable ? -1 : r.formScore;
          case 'levelScore':
            return r.levelScore;
          case 'surgeScore':
            return r.surgeScore;
          case 'consistencyScore':
            return r.consistencyScore;
        }
      },
      sortAsc
    );
  }, [rows, sortField, sortAsc, watchlistIds]);

  const mobilePagination = useMobileCardPagination(
    sortedRows,
    `${sortField ?? 'default'}:${sortAsc}:${sortedRows.length}:${windowSize}:${includeUnavailable}`
  );

  const desktopScrollRef = useRef<HTMLDivElement | null>(null);
  const desktopTbodyRef = useRef<HTMLTableSectionElement | null>(null);
  const desktopVirtual = useTableVirtualizer({
    itemCount: sortedRows.length,
    estimateRowHeight: 68,
    overscan: 10,
    threshold: 45,
    scrollContainerRef: desktopScrollRef,
    tbodyRef: desktopTbodyRef,
    resetKey: `${sortField ?? 'default'}|${sortAsc}|${sortedRows.length}|${windowSize}|${includeUnavailable}`,
  });
  const desktopVisibleRows = useMemo(
    () => sortedRows.slice(desktopVirtual.startIndex, desktopVirtual.endIndex),
    [sortedRows, desktopVirtual.startIndex, desktopVirtual.endIndex]
  );

  const mobileSortOptions: Array<{ id: FormSortField; label: string }> = [
    { id: 'formScore', label: 'Forma (0-100)' },
    { id: 'levelScore', label: 'Nivel NBA' },
    { id: 'surgeScore', label: 'Salto vs media' },
    { id: 'consistencyScore', label: 'Regularidad' },
  ];

  return (
    <div className="space-y-3">
      {/* Form Status & Formula Control Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {onToggleIncludeUnavailable && (
            <button
              type="button"
              onClick={() => onToggleIncludeUnavailable(!includeUnavailable)}
              title={`Los jugadores con parte médico Out/IR/Susp o que llevan ≥${cfg.maxMissedTeamGames} partidos de equipo o ≥${cfg.maxDaysInactive} días sin jugar se excluyen por defecto`}
              className={`min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                includeUnavailable
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-300 font-medium'
                  : 'bg-[#131C2E] border-[#1E293B] text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              {includeUnavailable ? (
                <Eye className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              )}
              <span>
                {includeUnavailable
                  ? 'Incluyendo bajas'
                  : excludedUnavailableCount > 0
                  ? `Sin bajas (${excludedUnavailableCount} ocultos)`
                  : 'Sin bajas'}
              </span>
            </button>
          )}
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 text-xs text-slate-400">
          <span className="font-mono tabular-nums whitespace-nowrap">
            Corte ≥{Math.max(cfg.minMinutesFloor, minMinutes - 4)} MIN · {cfg.levelWeightPct}% Nivel · {cfg.surgeWeightPct}% Salto · {cfg.consistencyWeightPct}% Reg.
          </span>
          {onNavigateSection && (
            <button
              type="button"
              onClick={() => onNavigateSection('players')}
              className="inline-flex items-center gap-1 font-medium text-orange-400 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Directorio NBA</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Form Index Table */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
        {sortedRows.length === 0 ? (
          <div className="py-10 px-6 text-center space-y-2">
            <p className="text-sm font-medium text-slate-200">
              Sin jugadores cualificados para el índice de forma en la ventana de {windowSize} partidos.
            </p>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Prueba a ajustar la ventana de partidos, ampliar el filtro de dirección o revisar el umbral mínimo de minutos.
            </p>
            <button
              type="button"
              onClick={onResetFilters}
              className="px-3.5 py-1.5 text-xs font-semibold bg-orange-500 text-slate-950 rounded-lg hover:bg-orange-400 transition-colors whitespace-nowrap shrink-0"
            >
              Restablecer filtros recomendados
            </button>
          </div>
        ) : (
          <>
            {/* Mobile Sort + Paginated Cards */}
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
                {mobilePagination.pageItems.map((r, idx) => {
                  const wKey = `player:${r.playerId}`;
                  const watched = watchlistIds.has(wKey);
                  const streak = activeStreaksByPlayerId?.get(r.playerId);
                  const tierColor = getTierColorClass(r.tierId);
                  const barColor = getBarColorClass(r.tierId);

                  return (
                    <div
                      key={r.playerId}
                      onClick={() => onInspectEntity('player', r.playerId)}
                      className="p-3.5 hover:bg-[#182338] active:bg-[#182338] cursor-pointer transition-colors space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-5 text-right text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                            {mobilePagination.startIdx + idx + 1}
                          </span>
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
                              {r.position ? ` · ${r.position}` : ''} ·{' '}
                              {r.windowMinutes.toFixed(0)}m ({r.sampleGames} PJ)
                              {!r.isUnavailable && r.injuryTag ? (
                                <span className="text-amber-300"> · {r.injuryTag}</span>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <div
                          className={`text-right font-mono tabular-nums shrink-0 ${
                            r.isUnavailable ? 'opacity-70' : ''
                          }`}
                        >
                          <div className={`text-base font-bold ${r.isUnavailable ? 'text-slate-300' : tierColor}`}>
                            {r.formScore.toFixed(1)}
                            <span className="text-[11px] font-normal text-slate-500">
                              /100
                            </span>
                          </div>
                          <div className={`text-[11px] font-medium ${r.isUnavailable ? 'text-rose-400' : tierColor}`}>
                            {r.isUnavailable ? cfg.unavailableLabel : r.tierLabel}
                          </div>
                        </div>
                      </div>

                      {r.isUnavailable && r.unavailableReason && (
                        <div className="text-[11px] font-mono tabular-nums text-rose-400 truncate">
                          {r.unavailableReason} · último registro previo
                        </div>
                      )}

                      <div className="w-full h-1.5 bg-[#0B1120] rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${r.isUnavailable ? 'bg-slate-600' : barColor}`}
                          style={{ width: `${Math.min(100, Math.max(4, r.formScore))}%` }}
                        />
                      </div>

                      <div className="text-[11px] font-mono tabular-nums text-slate-400 truncate">
                        {r.statLineSummary}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-300">
                        <span>Nivel {r.levelScore.toFixed(0)} · P{r.nbaPct}</span>
                        <span
                          className={
                            r.gmScDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }
                        >
                          Salto {r.surgeScore.toFixed(0)} ({formatSigned(r.gmScDelta, 1)} GmSc)
                        </span>
                        <span>
                          Reg. {r.consistencyScore.toFixed(0)} ({r.positiveGamesCount}/{r.sampleGames})
                        </span>
                      </div>

                      {streak && (
                        <div className="text-[11px] font-mono tabular-nums text-orange-300 truncate">
                          Racha activa: {streak.count} PJ · {streak.label}
                        </div>
                      )}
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

            {/* Desktop Full Table */}
            <StickyTableScrollContainer
              ref={desktopScrollRef}
              className={`hidden md:block overflow-y-auto ${maxHeightClass}`}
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
                      label={`Jugador y línea (${windowSize} PJ)`}
                      align="left"
                      active={sortField === 'name'}
                      asc={sortAsc}
                      onSort={() => handleSort('name')}
                      className="py-3 px-3 sticky-col-first"
                    />
                    <SortableTh
                      label="Índice Forma"
                      helpKey="formIndex"
                      align="right"
                      active={sortField === 'formScore'}
                      asc={sortAsc}
                      onSort={() => handleSort('formScore')}
                      className="py-3 px-3 min-w-[180px]"
                    />
                    <SortableTh
                      label={`Nivel NBA (${cfg.levelWeightPct}%)`}
                      helpKey="formLevel"
                      align="right"
                      active={sortField === 'levelScore'}
                      asc={sortAsc}
                      onSort={() => handleSort('levelScore')}
                      className="py-3 px-3"
                    />
                    <SortableTh
                      label={`Salto vs Media (${cfg.surgeWeightPct}%)`}
                      helpKey="formSurge"
                      align="right"
                      active={sortField === 'surgeScore'}
                      asc={sortAsc}
                      onSort={() => handleSort('surgeScore')}
                      className="py-3 px-3"
                    />
                    <SortableTh
                      label={`Regularidad (${cfg.consistencyWeightPct}%)`}
                      helpKey="formConsistency"
                      align="left"
                      active={sortField === 'consistencyScore'}
                      asc={sortAsc}
                      onSort={() => handleSort('consistencyScore')}
                      className="py-3 pl-3 pr-4 min-w-[195px]"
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
                  {desktopVisibleRows.map((r, idx) => {
                    const wKey = `player:${r.playerId}`;
                    const watched = watchlistIds.has(wKey);
                    const streak = activeStreaksByPlayerId?.get(r.playerId);
                    const tierColor = getTierColorClass(r.tierId);
                    const barColor = getBarColorClass(r.tierId);

                    return (
                      <tr
                        key={r.playerId}
                        data-virtual-row="true"
                        onClick={() => onInspectEntity('player', r.playerId)}
                        className="group hover:bg-[#182338] cursor-pointer transition-colors"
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
                            <span className="w-5 text-right text-xs font-mono tabular-nums text-slate-500 shrink-0">
                              {desktopVirtual.startIndex + idx + 1}
                            </span>
                            <PlayerAvatar
                              playerId={r.playerId}
                              name={r.playerName}
                              headshotUrl={r.headshotUrl}
                              teamAbbr={r.teamAbbr}
                              showTeamBadge
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="font-medium text-slate-100 whitespace-nowrap flex items-center gap-1.5">
                                <span>
                                  {r.playerName}{' '}
                                  <span className="text-xs font-normal text-slate-400">
                                    · {r.teamAbbr}
                                    {r.position ? ` · ${r.position}` : ''} ·{' '}
                                    {r.windowMinutes.toFixed(0)}m ({r.sampleGames} PJ)
                                  </span>
                                  {!r.isUnavailable && r.injuryTag ? (
                                    <span className="text-[11px] font-mono text-amber-300">
                                      {' '}
                                      · {r.injuryTag}
                                    </span>
                                  ) : null}
                                </span>
                                <PlayerQuickActions
                                  variant="table"
                                  playerId={r.playerId}
                                  playerName={r.playerName}
                                  teamAbbr={r.teamAbbr}
                                  onOpenInDuel={onOpenInDuel}
                                  onOpenTradeMachine={onOpenTradeMachine}
                                />
                              </div>
                              <div className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
                                {r.statLineSummary}
                              </div>
                              {r.isUnavailable && r.unavailableReason && (
                                <div className="text-[11px] font-mono tabular-nums text-rose-400 whitespace-nowrap">
                                  {r.unavailableReason} · tramo previo a la baja
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                            r.isUnavailable ? 'opacity-70' : ''
                          }`}
                        >
                          <div className="inline-flex items-center justify-end gap-2.5">
                            <MiniSparkline
                              values={r.sparkValues}
                              referenceValue={r.seasonGmSc}
                              width={52}
                              height={16}
                              positiveIsGood
                              title={`Evolución Game Score en los últimos ${r.sparkValues.length} PJ frente a su media base (${r.seasonGmSc.toFixed(1)})`}
                            />
                            <div className="min-w-[82px]">
                              <div className={`text-sm font-bold ${r.isUnavailable ? 'text-slate-300' : tierColor}`}>
                                {r.formScore.toFixed(1)}{' '}
                                <span className="text-[11px] font-normal text-slate-500">
                                  /100
                                </span>
                              </div>
                              <div className={`text-[11px] font-sans font-medium ${r.isUnavailable ? 'text-rose-400' : tierColor}`}>
                                {r.isUnavailable ? cfg.unavailableLabel : r.tierLabel}
                              </div>
                            </div>
                          </div>
                          <div className="mt-1 ml-auto w-28 h-1 bg-[#0B1120] rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${r.isUnavailable ? 'bg-slate-600' : barColor}`}
                              style={{ width: `${Math.min(100, Math.max(4, r.formScore))}%` }}
                            />
                          </div>
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-slate-100">
                            {r.levelScore.toFixed(0)}
                            <span className="text-[11px] font-normal text-slate-500">
                              /100
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {experienceMode === 'advanced'
                              ? `P${r.nbaPct} · ${formatSigned(r.compositeZVsNba, 2)}σ`
                              : `Top ${Math.max(1, 100 - r.nbaPct)}% NBA (P${r.nbaPct})`}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <div
                            className={`font-semibold ${
                              r.gmScDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {r.gmScDelta >= 0 ? '▲' : '▼'} {r.surgeScore.toFixed(0)}
                            <span className="text-[11px] font-normal text-slate-500">
                              /100
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {formatSigned(r.gmScDelta, 1)} GmSc ·{' '}
                            {formatSigned(r.ptsDelta, 1)} PTS
                          </div>
                        </td>

                        <td className="py-2.5 pl-3 pr-4 whitespace-nowrap">
                          <div className="text-xs font-mono tabular-nums font-medium text-slate-200">
                            {r.consistencyScore.toFixed(0)}/100{' '}
                            <span className="text-[11px] font-normal text-slate-400">
                              · {r.positiveGamesCount}/{r.sampleGames} en nivel
                            </span>
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-400">
                            GmSc {r.windowGmSc.toFixed(1)} (base {r.seasonGmSc.toFixed(1)})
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
          </>
        )}
      </div>
    </div>
  );
}
