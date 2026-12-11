import { ArrowRight, Star } from 'lucide-react';
import type {
  ActiveSection,
  ExperienceMode,
  WindowSize,
} from '../../types/nba';
import { formatSigned } from '../../utils/numberFormatters';
import {
  VS_NBA_METRIC_OPTIONS,
  type VsNbaMetricKey,
  type VsNbaPerformanceRow,
} from '../../utils/dailySummaryAnalytics';
import {
  STICKY_THEAD_CLASS,
  sortRows,
  useTableSort,
} from '../../utils/tableSort';
import {
  NbaComparisonBar,
  SortableTh,
} from '../MetricUiHelpers';
import { MiniSparkline, PlayerAvatar } from '../NbaVisuals';
import { StickyTableScrollContainer } from '../StickyTableScrollContainer';
import { useHoverPreview } from '../../context/HoverPreviewContext';

interface HomeVsNbaTabPanelProps {
  rows: VsNbaPerformanceRow[];
  vsNbaMetric: VsNbaMetricKey;
  onChangeVsNbaMetric: (m: VsNbaMetricKey) => void;
  allowedMetrics: typeof VS_NBA_METRIC_OPTIONS;
  windowSize: WindowSize;
  minMinutes: number;
  experienceMode: ExperienceMode;
  watchlistIds: Set<string>;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onNavigateSection: (section: ActiveSection) => void;
  onResetFilters: () => void;
}

export function HomeVsNbaTabPanel({
  rows,
  vsNbaMetric,
  onChangeVsNbaMetric,
  allowedMetrics,
  windowSize,
  minMinutes,
  experienceMode,
  watchlistIds,
  onToggleWatchlist,
  onInspectEntity,
  onNavigateSection,
  onResetFilters,
}: HomeVsNbaTabPanelProps) {
  const { showPreview, hidePreview } = useHoverPreview();
  const {
    sortKey,
    sortAsc,
    toggleSort,
  } = useTableSort<'watched' | 'name' | 'value' | 'zVsNba' | 'vsNbaPct' | 'self'>(
    null,
    false,
    ['name']
  );

  const activeMeta =
    allowedMetrics.find((m) => m.key === vsNbaMetric) || VS_NBA_METRIC_OPTIONS[0];
  const isComposite = activeMeta.key === 'composite';

  const displayRows = !sortKey
    ? rows
    : sortRows(
        rows,
        (r) => {
          switch (sortKey) {
            case 'watched':
              return watchlistIds.has(`player:${r.playerId}`);
            case 'name':
              return r.playerName;
            case 'value':
              return r.windowAvg;
            case 'zVsNba':
              return r.zVsNba;
            case 'vsNbaPct':
              return r.nbaPct;
            case 'self':
              return r.absDeltaVsSelf;
          }
        },
        sortAsc
      );

  const formatMetricVal = (val: number) => {
    if (isComposite) return `${formatSigned(val, 2)}σ`;
    const numStr = activeMeta.signed
      ? formatSigned(val, activeMeta.decimals)
      : val.toFixed(activeMeta.decimals);
    return `${numStr}${activeMeta.unit === '%' ? '%' : ''}`;
  };

  const renderStabilityText = (r: VsNbaPerformanceRow) => {
    const toneClass =
      r.stabilityTone === 'surge'
        ? 'text-emerald-400'
        : r.stabilityTone === 'slump'
        ? 'text-rose-400'
        : 'text-slate-300';
    const prefix =
      r.stabilityTone === 'surge'
        ? '▲ '
        : r.stabilityTone === 'slump'
        ? '▼ '
        : '• ';

    return (
      <div>
        <div className={`text-xs font-medium ${toneClass}`}>
          {prefix}
          {r.stabilityLabel}
        </div>
        <div className="text-[11px] font-mono tabular-nums text-slate-400">
          Media propia {formatMetricVal(r.seasonAvg)}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* Compact Metric Selector Strip + Directorio Link */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
          {allowedMetrics.map((m) => {
            const active = vsNbaMetric === m.key;
            return (
              <button
                key={m.key}
                type="button"
                title={m.label}
                onClick={() => onChangeVsNbaMetric(m.key)}
                className={`min-h-[28px] px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-orange-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                }`}
              >
                {m.shortLabel}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 text-xs text-slate-400">
          <span className="font-mono tabular-nums whitespace-nowrap">
            Corte ≥{Math.max(18, minMinutes - 2)} MIN · {activeMeta.label}
          </span>
          <button
            type="button"
            onClick={() => onNavigateSection('players')}
            className="inline-flex items-center gap-1 font-medium text-orange-400 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0"
          >
            <span>Directorio NBA</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Vs NBA Table */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
        {displayRows.length === 0 ? (
          <div className="py-10 px-6 text-center space-y-2">
            <p className="text-sm font-medium text-slate-200">
              Sin jugadores cualificados frente a la media NBA con los filtros actuales.
            </p>
            <button
              type="button"
              onClick={onResetFilters}
              className="px-3 py-1.5 text-xs font-semibold text-orange-400 hover:text-orange-300 transition-colors"
            >
              Restablecer filtros
            </button>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#1E293B]">
              {displayRows.map((r) => {
                const wKey = `player:${r.playerId}`;
                const watched = watchlistIds.has(wKey);
                const isPos = r.direction === 'positive';

                return (
                  <div
                    key={r.playerId}
                    onClick={() => onInspectEntity('player', r.playerId)}
                    className="p-3.5 space-y-2.5 active:bg-[#182338] cursor-pointer transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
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

                      <button
                        type="button"
                        aria-label="Alternar seguimiento"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleWatchlist(wKey);
                        }}
                        className="min-w-[40px] min-h-[40px] -m-1.5 flex items-center justify-center text-slate-400 active:text-orange-400 shrink-0"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            watched ? 'fill-orange-400 text-orange-400' : ''
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#1E293B]/70">
                      <div className="min-w-0">
                        <div className="text-[11px] font-mono tabular-nums text-slate-400 truncate">
                          {r.statLineSummary}
                        </div>
                        <div className="mt-1">{renderStabilityText(r)}</div>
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

                    <NbaComparisonBar
                      value={r.windowAvg}
                      benchmark={r.benchmark}
                      showValueLabel={r.showValueLabel}
                    />
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <StickyTableScrollContainer className="hidden md:block">
              <table className="w-full text-left border-collapse">
                <thead className={STICKY_THEAD_CLASS}>
                  <tr className="text-xs text-slate-400">
                    <SortableTh
                      label="Seg."
                      active={sortKey === 'watched'}
                      asc={sortAsc}
                      onSort={() => toggleSort('watched')}
                      align="left"
                      className="py-2.5 pl-4 pr-2 w-12"
                      compact
                    />
                    <SortableTh
                      label="Jugador y línea reciente"
                      active={sortKey === 'name'}
                      asc={sortAsc}
                      onSort={() => toggleSort('name')}
                      align="left"
                      className="py-2.5 px-3 sticky-col-first"
                    />
                    <SortableTh
                      label={`Últ. ${windowSize} PJ`}
                      helpKey={activeMeta.helpKey}
                      active={sortKey === 'value'}
                      asc={sortAsc}
                      onSort={() => toggleSort('value')}
                      align="right"
                      className="py-2.5 px-3"
                    />
                    <SortableTh
                      label="Distancia vs Media NBA"
                      helpKey="vsNbaComposite"
                      active={sortKey === 'zVsNba'}
                      asc={sortAsc}
                      onSort={() => toggleSort('zVsNba')}
                      align="right"
                      className="py-2.5 px-3"
                    />
                    <SortableTh
                      label="Posición en la liga"
                      helpKey="vsLeagueBar"
                      active={sortKey === 'vsNbaPct'}
                      asc={sortAsc}
                      onSort={() => toggleSort('vsNbaPct')}
                      align="left"
                      className="py-2.5 px-3 min-w-[225px]"
                    />
                    <SortableTh
                      label="Contexto vs su media"
                      helpKey="stabilityContext"
                      active={sortKey === 'self'}
                      asc={sortAsc}
                      onSort={() => toggleSort('self')}
                      align="left"
                      className="py-2.5 pl-3 pr-4 min-w-[165px]"
                    />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B] text-sm">
                  {displayRows.map((r) => {
                    const wKey = `player:${r.playerId}`;
                    const watched = watchlistIds.has(wKey);
                    const isPos = r.direction === 'positive';

                    return (
                      <tr
                        key={r.playerId}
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
                            className="p-1 rounded text-slate-400 hover:text-orange-400"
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
                              positiveIsGood={vsNbaMetric !== 'turnovers'}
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
                                  activeMeta.unit === '%' ? ' pt' : ''
                                )}`}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {isComposite
                              ? `Media rotación 0.00σ`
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
                          {renderStabilityText(r)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </StickyTableScrollContainer>
          </>
        )}
      </div>
    </div>
  );
}
