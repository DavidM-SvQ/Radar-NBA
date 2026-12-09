import { Fragment, useCallback, useMemo, useState } from 'react';
import { ChevronDown, Eye, TrendingUp } from 'lucide-react';
import { formatSigned } from '../../utils/analytics';
import { MetricInfoTooltip, SortableTh } from '../MetricUiHelpers';
import { STICKY_THEAD_CLASS, sortRows, useTableSort } from '../../utils/tableSort';
import { PlayerAvatar } from '../NbaVisuals';
import { useExperienceMetrics } from '../../context/ExperienceMetricsContext';
import { StickyTableScrollContainer } from '../StickyTableScrollContainer';
import { useHoverPreview } from '../../context/HoverPreviewContext';
import type {
  PerformanceTypeFilter,
  UnifiedPerformanceRow,
} from './gamedayHelpers';

interface GameDayPerformanceSectionProps {
  unifiedPerformanceRows: UnifiedPerformanceRow[];
  omittedExplosionsCount: number;
  showRepeatedFrom03: boolean;
  onToggleShowRepeatedFrom03: () => void;
  sectionNumber: string;
  alertsSectionNumber: string;
  hiddenOnMobile: boolean;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
}

export function GameDayPerformanceSection({
  unifiedPerformanceRows,
  omittedExplosionsCount,
  showRepeatedFrom03,
  onToggleShowRepeatedFrom03,
  sectionNumber,
  alertsSectionNumber,
  hiddenOnMobile,
  onInspectEntity,
}: GameDayPerformanceSectionProps) {
  const { isMetricAllowed } = useExperienceMetrics();
  const { showPreview, hidePreview } = useHoverPreview();
  const allowUsg = isMetricAllowed('usgEst');

  const [performanceTypeFilter, setPerformanceTypeFilter] =
    useState<PerformanceTypeFilter>('all');
  const [expandedExplosionIds, setExpandedExplosionIds] = useState<
    Record<string, boolean>
  >({});

  const toggleExplosionDetails = useCallback((playerId: string) => {
    setExpandedExplosionIds((prev) => ({
      ...prev,
      [playerId]: !prev[playerId],
    }));
  }, []);

  const {
    sortKey: perfSortKey,
    sortAsc: perfSortAsc,
    toggleSort: togglePerfSort,
  } = useTableSort<'playerName' | 'signalRank' | 'deltaValue' | 'minutesDelta'>(
    'signalRank',
    false,
    ['playerName']
  );

  const performanceCounts = useMemo(() => {
    const counts = { all: unifiedPerformanceRows.length, explosion: 0, slump: 0, role: 0 };
    for (const row of unifiedPerformanceRows) {
      counts[row.kind] += 1;
    }
    return counts;
  }, [unifiedPerformanceRows]);

  const filteredPerformanceRows = useMemo(() => {
    if (performanceTypeFilter === 'all') return unifiedPerformanceRows;
    return unifiedPerformanceRows.filter((row) => row.kind === performanceTypeFilter);
  }, [unifiedPerformanceRows, performanceTypeFilter]);

  const sortedPerformanceRows = useMemo(() => {
    return sortRows(
      filteredPerformanceRows,
      (row) => {
        switch (perfSortKey) {
          case 'playerName':
            return row.playerName;
          case 'deltaValue':
            return row.deltaSortValue;
          case 'minutesDelta':
            return row.minutesDelta;
          case 'signalRank':
          default:
            return row.signalRank;
        }
      },
      perfSortAsc
    );
  }, [filteredPerformanceRows, perfSortKey, perfSortAsc]);

  return (
            <section
              className={`space-y-3 ${hiddenOnMobile ? 'hidden lg:block' : ''}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
                    <h2 className="text-sm font-semibold text-slate-100 truncate">
                      {sectionNumber}. Rendimiento y Rotación vs Media 25 PJ
                    </h2>
                    <MetricInfoTooltip helpKey="gamedayExplosions" align="left" />
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 tabular-nums">
                    <span>Media últimas 25 jornadas</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {showRepeatedFrom03
                        ? `Mostrando también métricas repetidas de ${alertsSectionNumber}`
                        : `Deduplicado por métrica vs ${alertsSectionNumber}`}
                    </span>
                    {!showRepeatedFrom03 && omittedExplosionsCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{omittedExplosionsCount} omitidos</span>
                      </>
                    )}
                  </div>
                </div>

                {/* Segmented Signal Type Filter + Dedupe Toggle */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar">
                    {(
                      [
                        { id: 'all', label: `Todo (${performanceCounts.all})` },
                        { id: 'explosion', label: `Explosiones ▲ (${performanceCounts.explosion})` },
                        { id: 'slump', label: `Batacazos ▼ (${performanceCounts.slump})` },
                        { id: 'role', label: `Minutos y Rol (${performanceCounts.role})` },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setPerformanceTypeFilter(tab.id)}
                        className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                          performanceTypeFilter === tab.id
                            ? 'bg-orange-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={onToggleShowRepeatedFrom03}
                    aria-pressed={showRepeatedFrom03}
                    title="Alternar entre ocultar o mostrar métricas que ya aparecen como alerta individual en la sección 03"
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      showRepeatedFrom03
                        ? 'bg-orange-500/15 border-orange-500/40 text-orange-300'
                        : 'bg-[#131C2E] border-[#1E293B] text-slate-300 hover:text-white'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Mostrar repetidos de {alertsSectionNumber}
                      {omittedExplosionsCount > 0 ? ` (${omittedExplosionsCount})` : ''}
                    </span>
                  </button>
                </div>
              </div>

              <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg overflow-hidden">
                {sortedPerformanceRows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    Sin desviaciones estadísticas ni cambios de rol destacados con este filtro en la jornada seleccionada.
                  </div>
                ) : (
                  <>
                    {/* Mobile Compact List */}
                    <div className="sm:hidden divide-y divide-[#1E293B] max-h-[680px] overflow-y-auto">
                      {sortedPerformanceRows.map((row) => {
                        const isExpanded = Boolean(expandedExplosionIds[row.rowKey]);
                        const toneText =
                          row.kind === 'explosion'
                            ? 'text-emerald-400'
                            : row.kind === 'slump'
                            ? 'text-rose-400'
                            : 'text-orange-400';
                        return (
                          <div
                            key={row.rowKey}
                            onClick={() => onInspectEntity('player', row.playerId)}
                            className="p-3.5 hover:bg-[#182338] active:bg-[#182338] cursor-pointer transition-colors space-y-1.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <PlayerAvatar
                                  playerId={row.playerId}
                                  name={row.playerName}
                                  teamAbbr={row.teamAbbr}
                                  showTeamBadge
                                  size="sm"
                                />
                                <div className="min-w-0 flex-1">
                                  <p className="text-sm font-semibold text-slate-100 truncate">
                                    {row.playerName}
                                  </p>
                                  <p className="text-xs text-slate-400 truncate">
                                    <span className={`font-semibold ${toneText}`}>{row.signalLabel}</span>
                                    {showRepeatedFrom03 && row.overlapsSection03 && (
                                      <>
                                        <span className="text-slate-600 mx-1">·</span>
                                        <span className="text-amber-300/90 font-medium">
                                          En {alertsSectionNumber}
                                        </span>
                                      </>
                                    )}
                                    <span className="text-slate-600 mx-1">·</span>
                                    <span>{row.driverTag}</span>
                                  </p>
                                  <p className="text-[11px] text-slate-400 truncate">
                                    {row.teamAbbr} {row.isHome ? 'vs' : '@'} {row.opponentAbbr}
                                    {row.result ? ` (${row.result})` : ''}
                                  </p>
                                </div>
                              </div>
                              <div className="text-right font-mono tabular-nums shrink-0">
                                <div className={`text-sm font-bold whitespace-nowrap ${toneText}`}>
                                  {row.nightDisplay}
                                </div>
                                <div className="text-[11px] font-semibold text-slate-200 whitespace-nowrap">
                                  {row.deltaDisplay}
                                </div>
                                <div className="text-[10px] text-slate-400 whitespace-nowrap">
                                  vs {row.baselineDisplay}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-xs text-slate-300 font-mono tabular-nums pt-0.5">
                              <span>
                                {row.minutes.toFixed(0)} MIN ({formatSigned(row.minutesDelta, 1)} vs {row.minutesAvg.toFixed(0)}m)
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {allowUsg && row.usgEst !== undefined
                                  ? `USG ${row.usgEst.toFixed(1)}%`
                                  : row.fga !== undefined
                                  ? `${row.fga} TCI`
                                  : ''}
                                {typeof row.plusMinus === 'number'
                                  ? `${allowUsg && row.usgEst !== undefined || row.fga !== undefined ? ' · ' : ''}${formatSigned(row.plusMinus, 0)} +/-`
                                  : ''}
                              </span>
                            </div>

                            {row.visibleSecondary.length > 0 && (
                              <div onClick={(e) => e.stopPropagation()} className="pt-1">
                                <button
                                  type="button"
                                  onClick={() => toggleExplosionDetails(row.rowKey)}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 hover:text-emerald-300"
                                >
                                  <span>
                                    {isExpanded
                                      ? 'Ocultar métricas extra'
                                      : `+${row.visibleSecondary.length} métricas destacadas`}
                                  </span>
                                  <ChevronDown
                                    className={`w-3 h-3 transition-transform ${
                                      isExpanded ? 'rotate-180' : ''
                                    }`}
                                  />
                                </button>
                                {isExpanded && (
                                  <div className="mt-1.5 space-y-1 text-[11px] text-slate-300 border-t border-[#1E293B] pt-1.5">
                                    {row.visibleSecondary.map((sec: any) => (
                                      <div key={sec.id} className="flex items-center justify-between gap-2">
                                        <span>{sec.shortLabel || sec.metricLabel}</span>
                                        <span className="font-mono tabular-nums">
                                          {sec.nightDisplay} ({sec.deltaDisplay} vs {sec.baselineDisplay})
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop Sortable Table */}
                    <StickyTableScrollContainer className="hidden sm:block max-h-[640px]">
                      <table className="w-full min-w-[760px] table-fixed text-left border-collapse">
                        <colgroup>
                          <col className="w-[29%]" />
                          <col className="w-[24%]" />
                          <col className="w-[25%]" />
                          <col className="w-[22%]" />
                        </colgroup>
                        <thead className={STICKY_THEAD_CLASS}>
                          <tr className="text-xs text-slate-400">
                            <SortableTh
                              label="Jugador"
                              active={perfSortKey === 'playerName'}
                              asc={perfSortAsc}
                              onSort={() => togglePerfSort('playerName')}
                              align="left"
                              className="py-2.5 pl-4 pr-2 text-xs sticky-col-first"
                            />
                            <SortableTh
                              label="Señal"
                              active={perfSortKey === 'signalRank'}
                              asc={perfSortAsc}
                              onSort={() => togglePerfSort('signalRank')}
                              align="left"
                              className="py-2.5 px-2 text-xs"
                            />
                            <SortableTh
                              label="Desviación vs Media 25 PJ"
                              active={perfSortKey === 'deltaValue'}
                              asc={perfSortAsc}
                              onSort={() => togglePerfSort('deltaValue')}
                              align="right"
                              className="py-2.5 px-2 text-xs text-right"
                            />
                            <SortableTh
                              label="Rotación / Carga"
                              active={perfSortKey === 'minutesDelta'}
                              asc={perfSortAsc}
                              onSort={() => togglePerfSort('minutesDelta')}
                              align="right"
                              className="py-2.5 pl-2 pr-4 text-xs text-right"
                            />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1E293B] text-sm">
                          {sortedPerformanceRows.map((row) => {
                            const isExpanded = Boolean(expandedExplosionIds[row.rowKey]);
                            const toneText =
                              row.kind === 'explosion'
                                ? 'text-emerald-400'
                                : row.kind === 'slump'
                                ? 'text-rose-400'
                                : 'text-orange-400';

                            return (
                              <Fragment key={row.rowKey}>
                                <tr
                                  onClick={() => onInspectEntity('player', row.playerId)}
                                  className="hover:bg-[#182338] cursor-pointer transition-colors"
                                >
                                  <td
                                    className="py-2.5 pl-4 pr-2 min-w-0 align-middle sticky-col-first"
                                    onMouseEnter={(e) =>
                                      showPreview(
                                        {
                                          type: 'player',
                                          id: row.playerId,
                                          name: row.playerName,
                                        },
                                        e.currentTarget
                                      )
                                    }
                                    onMouseLeave={hidePreview}
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <PlayerAvatar
                                        playerId={row.playerId}
                                        name={row.playerName}
                                        teamAbbr={row.teamAbbr}
                                        showTeamBadge
                                        size="sm"
                                      />
                                      <div className="min-w-0 flex-1">
                                        <div
                                          className="font-semibold text-xs sm:text-sm text-slate-100 truncate"
                                          title={row.playerName}
                                        >
                                          {row.playerName}
                                        </div>
                                        <div className="text-[11px] text-slate-400 truncate">
                                          {row.teamAbbr}
                                          {row.position ? ` · ${row.position}` : ''} ·{' '}
                                          {row.isHome ? 'vs' : '@'} {row.opponentAbbr}
                                          {row.result ? ` (${row.result})` : ''}
                                        </div>
                                      </div>
                                    </div>
                                  </td>

                                  <td className="py-2.5 px-2 min-w-0 align-middle">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className={`text-xs font-semibold truncate ${toneText}`}>
                                        {row.signalLabel}
                                      </span>
                                      {showRepeatedFrom03 && row.overlapsSection03 && (
                                        <span className="text-[11px] text-amber-300/90 font-medium whitespace-nowrap shrink-0">
                                          · En {alertsSectionNumber}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="text-[11px] text-slate-300 truncate" title={row.driverTag}>
                                        {row.driverTag}
                                      </span>
                                      {row.visibleSecondary.length > 0 && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            toggleExplosionDetails(row.rowKey);
                                          }}
                                          className="inline-flex items-center gap-0.5 text-[10px] font-mono text-emerald-400 hover:text-emerald-300 shrink-0 whitespace-nowrap"
                                          title="Ver métricas secundarias destacadas"
                                        >
                                          <span>+{row.visibleSecondary.length}</span>
                                          <ChevronDown
                                            className={`w-3 h-3 transition-transform ${
                                              isExpanded ? 'rotate-180' : ''
                                            }`}
                                          />
                                        </button>
                                      )}
                                    </div>
                                  </td>

                                  <td className="py-2.5 px-2 text-right font-mono tabular-nums align-middle">
                                    <div className={`text-xs sm:text-sm font-bold whitespace-nowrap ${toneText}`}>
                                      {row.nightDisplay}
                                    </div>
                                    <div className="text-[11px] text-slate-300 whitespace-nowrap">
                                      <span className="font-semibold">{row.deltaDisplay}</span>{' '}
                                      <span className="text-slate-400">vs {row.baselineDisplay}</span>
                                    </div>
                                  </td>

                                  <td className="py-2.5 pl-2 pr-4 text-right font-mono tabular-nums align-middle">
                                    <div className="font-semibold text-xs sm:text-sm text-slate-100 whitespace-nowrap">
                                      {row.minutes.toFixed(0)} MIN{' '}
                                      <span
                                        className={`text-[11px] font-medium ${
                                          row.minutesDelta >= 4
                                            ? 'text-emerald-400'
                                            : row.minutesDelta <= -4
                                            ? 'text-rose-400'
                                            : 'text-slate-400'
                                        }`}
                                      >
                                        ({formatSigned(row.minutesDelta, 1)} vs {row.minutesAvg.toFixed(0)}m)
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-slate-400 whitespace-nowrap">
                                      {allowUsg && row.usgEst !== undefined
                                        ? `USG ${row.usgEst.toFixed(1)}% (${formatSigned(row.usgDelta ?? 0, 1)})`
                                        : row.fga !== undefined
                                        ? `${row.fga} TCI${row.fgaAvg !== undefined ? ` (vs ${row.fgaAvg.toFixed(1)})` : ''}`
                                        : ''}
                                      {typeof row.plusMinus === 'number'
                                        ? `${(allowUsg && row.usgEst !== undefined) || row.fga !== undefined ? ' · ' : ''}${formatSigned(row.plusMinus, 0)} +/-`
                                        : ''}
                                    </div>
                                  </td>
                                </tr>

                                {isExpanded && row.visibleSecondary.length > 0 && (
                                  <tr className="bg-[#0B1120]/65">
                                    <td colSpan={4} className="px-4 py-2 text-[11px] text-slate-300">
                                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                                        <span className="font-semibold text-emerald-400">
                                          También destacó en:
                                        </span>
                                        {row.visibleSecondary.map((sec: any) => (
                                          <span key={sec.id} className="font-mono tabular-nums">
                                            <strong className="font-sans font-medium text-slate-200">
                                              {sec.shortLabel || sec.metricLabel}:
                                            </strong>{' '}
                                            {sec.nightDisplay}{' '}
                                            <span className="text-slate-400">
                                              ({sec.deltaDisplay} vs {sec.baselineDisplay})
                                            </span>
                                          </span>
                                        ))}
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </StickyTableScrollContainer>
                  </>
                )}
              </div>
            </section>
  );
}
