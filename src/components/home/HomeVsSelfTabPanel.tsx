import { ArrowRight, Star } from 'lucide-react';
import type {
  ActiveSection,
  AnomalySignal,
  ExperienceMode,
  PlayerSummary,
  TeamSummary,
  TrendBreakoutAlert,
  TrendBreakoutAxis,
  WindowSize,
} from '../../types/nba';
import { formatSigned } from '../../utils/numberFormatters';
import {
  describeZScoreHuman,
  evaluateVsLeague,
  isAnomalyPositive,
  plainAnomalyExplanation,
  plainMetricName,
  resolveSignalBenchmark,
  type LeagueBenchmarks,
} from '../../utils/humanize';
import { getSignalSparklineValues } from '../../utils/dailySummaryAnalytics';
import type { DailySummaryEntityScope } from '../../utils/dailySummaryConfig';
import {
  STICKY_THEAD_CLASS,
  sortRows,
  useTableSort,
} from '../../utils/tableSort';
import {
  BreakdownDetailCell,
  MetricInfoTooltip,
  NbaComparisonBar,
  SortableTh,
} from '../MetricUiHelpers';
import { EntityBadge, MiniSparkline } from '../NbaVisuals';
import { StickyTableScrollContainer } from '../StickyTableScrollContainer';
import { useHoverPreview } from '../../context/HoverPreviewContext';

export interface BreakoutAxisSummaryItem {
  id: TrendBreakoutAxis;
  label: string;
  subtitle: string;
  helpKey: string;
  totalCount: number;
  posCount: number;
  negCount: number;
  topAlert: TrendBreakoutAlert | null;
}

interface HomeVsSelfTabPanelProps {
  breakoutAxesSummary: BreakoutAxisSummaryItem[];
  activeBreakoutAxis: 'all' | TrendBreakoutAxis;
  onChangeBreakoutAxis: (axis: 'all' | TrendBreakoutAxis) => void;
  onOpenBreakoutAxisInRadar: (axis: 'all' | TrendBreakoutAxis) => void;
  entityScope: DailySummaryEntityScope;
  onChangeEntityScope: (scope: DailySummaryEntityScope) => void;
  protagonistRows: AnomalySignal[];
  totalScopedAnomalies: number;
  windowSize: WindowSize;
  experienceMode: ExperienceMode;
  playersById: Map<string, PlayerSummary>;
  teamsById: Map<string, TeamSummary>;
  benchmarks: LeagueBenchmarks;
  watchlistIds: Set<string>;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onNavigateSection: (section: ActiveSection) => void;
  onResetFilters: () => void;
}

export function HomeVsSelfTabPanel({
  breakoutAxesSummary,
  activeBreakoutAxis,
  onChangeBreakoutAxis,
  onOpenBreakoutAxisInRadar,
  entityScope,
  onChangeEntityScope,
  protagonistRows,
  totalScopedAnomalies,
  windowSize,
  experienceMode,
  playersById,
  teamsById,
  benchmarks,
  watchlistIds,
  onToggleWatchlist,
  onInspectEntity,
  onNavigateSection,
  onResetFilters,
}: HomeVsSelfTabPanelProps) {
  const { showPreview, hidePreview } = useHoverPreview();
  const {
    sortKey: protSortKey,
    sortAsc: protSortAsc,
    toggleSort: toggleProtSort,
  } = useTableSort<
    'watched' | 'name' | 'zScore' | 'pctDelta' | 'vsNba' | 'headline'
  >('zScore', false, ['name', 'headline']);

  const sortedRows = sortRows(
    protagonistRows,
    (sig) => {
      switch (protSortKey) {
        case 'watched':
          return watchlistIds.has(`${sig.entityType}:${sig.entityId}`);
        case 'name':
          return sig.entityName;
        case 'pctDelta':
          return Math.abs(sig.pctDelta);
        case 'vsNba': {
          const b = resolveSignalBenchmark(sig, benchmarks);
          return evaluateVsLeague(b.value, b.benchmark).pct;
        }
        case 'headline':
          return plainAnomalyExplanation(sig).headline;
        case 'zScore':
        default:
          return Math.abs(sig.zScore);
      }
    },
    protSortAsc
  );

  return (
    <div className="space-y-3">
      {/* Compact Axis Filter & Entity Scope Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
        {entityScope === 'team' ? (
          <div className="text-xs text-slate-400">
            Mostrando únicamente anomalías colectivas de franquicias NBA ({totalScopedAnomalies} señales activas).
          </div>
        ) : (
          <div className="flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
            <button
              type="button"
              onClick={() => onChangeBreakoutAxis('all')}
              className={`min-h-[28px] px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeBreakoutAxis === 'all'
                  ? 'bg-orange-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              Todos los ejes ({totalScopedAnomalies})
            </button>
            {breakoutAxesSummary.map((axis) => {
              const active = activeBreakoutAxis === axis.id;
              return (
                <button
                  key={axis.id}
                  type="button"
                  onClick={() => onChangeBreakoutAxis(active ? 'all' : axis.id)}
                  className={`min-h-[28px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  <span>{axis.label}</span>
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      active ? 'text-slate-900/80' : 'text-slate-500'
                    }`}
                  >
                    {axis.posCount}▲/{axis.negCount}▼
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
          <div className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg">
            <button
              type="button"
              onClick={() => onChangeEntityScope('all')}
              className={`min-h-[28px] px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                entityScope === 'all'
                  ? 'bg-[#1E293B] text-orange-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Incluir Equipos
            </button>
            <button
              type="button"
              onClick={() => onChangeEntityScope('player')}
              className={`min-h-[28px] px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                entityScope === 'player'
                  ? 'bg-[#1E293B] text-orange-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Solo Jugadores
            </button>
            <button
              type="button"
              onClick={() => onChangeEntityScope('team')}
              className={`min-h-[28px] px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                entityScope === 'team'
                  ? 'bg-[#1E293B] text-orange-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Solo Equipos
            </button>
          </div>

          <button
            type="button"
            onClick={() => onOpenBreakoutAxisInRadar(activeBreakoutAxis)}
            className="inline-flex items-center gap-1 text-xs font-medium text-orange-400 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0"
          >
            <span>Radar completo</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Anomalies Table */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
        {sortedRows.length === 0 ? (
          <div className="py-10 px-6 text-center space-y-2">
            <p className="text-sm font-medium text-slate-200">
              No hay desviaciones destacadas frente a su media con los filtros actuales.
            </p>
            <p className="text-xs text-slate-400">
              Puedes quitar el filtro de eje o ampliar la sensibilidad en la barra superior.
            </p>
            <div className="pt-1 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onResetFilters}
                className="px-3 py-1.5 text-xs font-semibold text-orange-400 hover:text-orange-300 transition-colors"
              >
                Restablecer filtros
              </button>
              <button
                type="button"
                onClick={() => onNavigateSection('anomalies')}
                className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors"
              >
                Ir al Radar de Anomalías
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#1E293B]">
              {sortedRows.map((sig) => {
                const wKey = `${sig.entityType}:${sig.entityId}`;
                const watched = watchlistIds.has(wKey);
                const isGood = isAnomalyPositive(sig);
                const isUp = sig.absDelta >= 0;
                const higherIsGood = isUp ? isGood : !isGood;
                const humanMag = describeZScoreHuman(sig.zScore, isGood);
                const plainExp = plainAnomalyExplanation(sig);
                const benchInfo = resolveSignalBenchmark(sig, benchmarks);
                const sparkValues = getSignalSparklineValues(
                  sig,
                  playersById,
                  teamsById
                );

                return (
                  <div
                    key={sig.id}
                    onClick={() => onInspectEntity(sig.entityType, sig.entityId)}
                    className="p-3.5 space-y-2.5 active:bg-[#182338] cursor-pointer transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <EntityBadge
                          entityType={sig.entityType}
                          entityId={sig.entityId}
                          name={sig.entityName}
                          teamAbbr={sig.teamAbbr}
                          showTeamBadge={sig.entityType === 'player'}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-slate-100 truncate">
                            {sig.entityName}
                          </div>
                          <div className="text-xs text-slate-400 truncate">
                            {sig.entityType === 'team' ? 'Equipo · ' : ''}
                            {sig.subtitle}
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
                        <div className="inline-flex items-center gap-1 text-xs font-medium text-slate-200">
                          <span className="truncate">
                            {experienceMode === 'simple'
                              ? plainMetricName(sig.metricKey, sig.metricLabel)
                              : sig.metricLabel}
                          </span>
                          <MetricInfoTooltip
                            helpKey={sig.metricKey}
                            fallbackTitle={sig.metricLabel}
                            align="left"
                            iconClassName="w-3 h-3"
                          />
                        </div>
                        <div className={`text-[11px] ${humanMag.textClass}`}>
                          {humanMag.label}
                          {experienceMode === 'advanced'
                            ? ` · Z ${formatSigned(sig.zScore, 2, 'σ')}`
                            : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        {sparkValues && (
                          <MiniSparkline
                            values={sparkValues}
                            referenceValue={sig.baselineAvg}
                            width={48}
                            height={16}
                            positiveIsGood={higherIsGood}
                          />
                        )}
                        <div className="text-right font-mono tabular-nums">
                          <div className="text-sm font-semibold text-slate-100">
                            {sig.windowAvg.toFixed(1)}{' '}
                            <span className="text-[11px] font-normal text-slate-400">
                              (era {sig.baselineAvg.toFixed(1)})
                            </span>
                          </div>
                          <div
                            className={`text-xs font-semibold ${
                              isGood ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {isUp ? '▲' : '▼'} {formatSigned(sig.pctDelta, 0, '%')}
                          </div>
                        </div>
                      </div>
                    </div>

                    <NbaComparisonBar
                      value={benchInfo.value}
                      benchmark={benchInfo.benchmark}
                      showValueLabel={benchInfo.showValueLabel}
                    />

                    <div className="text-xs leading-relaxed">
                      <span className="font-medium text-slate-100">
                        {plainExp.headline}
                      </span>
                      <span className="text-slate-400">
                        {' · '}
                        {experienceMode === 'simple'
                          ? plainExp.detail
                          : sig.contextNote || plainExp.detail}
                      </span>
                    </div>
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
                      active={protSortKey === 'watched'}
                      asc={protSortAsc}
                      onSort={() => toggleProtSort('watched')}
                      align="left"
                      className="py-2.5 pl-4 pr-2 w-12"
                      compact
                    />
                    <SortableTh
                      label={
                        entityScope === 'player'
                          ? 'Jugador'
                          : entityScope === 'team'
                          ? 'Equipo'
                          : 'Jugador / Equipo'
                      }
                      active={protSortKey === 'name'}
                      asc={protSortAsc}
                      onSort={() => toggleProtSort('name')}
                      align="left"
                      className="py-2.5 px-3 sticky-col-first"
                    />
                    <SortableTh
                      label="Aspecto destacado"
                      helpKey="zScore"
                      active={protSortKey === 'zScore'}
                      asc={protSortAsc}
                      onSort={() => toggleProtSort('zScore')}
                      align="left"
                      className="py-2.5 px-3"
                    />
                    <SortableTh
                      label={`Últ. ${windowSize} vs Habitual`}
                      helpKey="windowAvg"
                      active={protSortKey === 'pctDelta'}
                      asc={protSortAsc}
                      onSort={() => toggleProtSort('pctDelta')}
                      align="right"
                      className="py-2.5 px-3"
                    />
                    <SortableTh
                      label="Nivel vs Media NBA"
                      helpKey="vsLeagueBar"
                      active={protSortKey === 'vsNba'}
                      asc={protSortAsc}
                      onSort={() => toggleProtSort('vsNba')}
                      align="left"
                      className="py-2.5 px-3 min-w-[215px]"
                    />
                    <SortableTh
                      label="Lectura rápida"
                      active={protSortKey === 'headline'}
                      asc={protSortAsc}
                      onSort={() => toggleProtSort('headline')}
                      align="left"
                      className="py-2.5 pl-3 pr-4 min-w-[240px]"
                    />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B] text-sm">
                  {sortedRows.map((sig) => {
                    const wKey = `${sig.entityType}:${sig.entityId}`;
                    const watched = watchlistIds.has(wKey);
                    const isGood = isAnomalyPositive(sig);
                    const isUp = sig.absDelta >= 0;
                    const higherIsGood = isUp ? isGood : !isGood;
                    const humanMag = describeZScoreHuman(sig.zScore, isGood);
                    const plainExp = plainAnomalyExplanation(sig);
                    const benchInfo = resolveSignalBenchmark(sig, benchmarks);
                    const sparkValues = getSignalSparklineValues(
                      sig,
                      playersById,
                      teamsById
                    );

                    return (
                      <tr
                        key={sig.id}
                        onClick={() => onInspectEntity(sig.entityType, sig.entityId)}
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
                                type: sig.entityType,
                                id: sig.entityId,
                                name: sig.entityName,
                                abbr: sig.teamAbbr,
                              },
                              e.currentTarget
                            )
                          }
                          onMouseLeave={hidePreview}
                        >
                          <div className="flex items-center gap-2.5">
                            <EntityBadge
                              entityType={sig.entityType}
                              entityId={sig.entityId}
                              name={sig.entityName}
                              teamAbbr={sig.teamAbbr}
                              showTeamBadge={sig.entityType === 'player'}
                              size="sm"
                            />
                            <div>
                              <div className="font-medium text-slate-100 whitespace-nowrap">
                                {sig.entityName}
                              </div>
                              <div className="text-xs text-slate-400 whitespace-nowrap">
                                {sig.entityType === 'team' ? 'Equipo · ' : ''}
                                {sig.subtitle}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 font-medium text-slate-200">
                            <span>
                              {experienceMode === 'simple'
                                ? plainMetricName(sig.metricKey, sig.metricLabel)
                                : sig.metricLabel}
                            </span>
                            <MetricInfoTooltip
                              helpKey={sig.metricKey}
                              fallbackTitle={sig.metricLabel}
                              align="left"
                            />
                          </div>
                          <div className={`text-xs ${humanMag.textClass}`}>
                            {humanMag.label}
                            {experienceMode === 'advanced'
                              ? ` · Z ${formatSigned(sig.zScore, 2, 'σ')}`
                              : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2.5">
                            {sparkValues && (
                              <MiniSparkline
                                values={sparkValues}
                                referenceValue={sig.baselineAvg}
                                width={52}
                                height={16}
                                positiveIsGood={higherIsGood}
                                title={`Últimos ${sparkValues.length} PJ frente a habitual (${sig.baselineAvg.toFixed(1)})`}
                              />
                            )}
                            <div>
                              <div className="font-semibold text-slate-100">
                                {sig.windowAvg.toFixed(1)}{' '}
                                <span className="text-xs font-normal text-slate-400">
                                  (era {sig.baselineAvg.toFixed(1)})
                                </span>
                              </div>
                              <div
                                className={`text-xs font-medium ${
                                  isGood ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                {isUp ? '▲' : '▼'} {formatSigned(sig.pctDelta, 0, '%')}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <NbaComparisonBar
                            value={benchInfo.value}
                            benchmark={benchInfo.benchmark}
                            compact
                            showValueLabel={benchInfo.showValueLabel}
                          />
                        </td>
                        <td className="py-2.5 pl-3 pr-4 max-w-md">
                          <BreakdownDetailCell
                            entityName={`${sig.entityName}${
                              sig.entityType === 'player' ? ` (${sig.teamAbbr})` : ''
                            }`}
                            badgeLabel={`${isUp ? '▲' : '▼'} ${
                              experienceMode === 'simple'
                                ? plainMetricName(sig.metricKey, sig.metricLabel)
                                : sig.metricLabel
                            } (${formatSigned(sig.pctDelta, 0, '%')})`}
                            badgeTone={isGood ? 'positive' : 'negative'}
                            diagnosisLabel={
                              experienceMode === 'advanced'
                                ? sig.sustainabilityLabel
                                : undefined
                            }
                            diagnosisTone={sig.sustainabilityTone}
                            headline={plainExp.headline}
                            detailText={
                              experienceMode === 'simple'
                                ? plainExp.detail
                                : sig.contextNote || plainExp.detail
                            }
                            secondaryText={
                              sig.takeaways && sig.takeaways.length > 0
                                ? sig.takeaways.join(' · ')
                                : undefined
                            }
                            windowsSummary={
                              sig.windows
                                ? `Temp ${sig.windows.season.toFixed(1)}${
                                    sig.unit === '%' ? '%' : ''
                                  } · 10P ${sig.windows.l10.toFixed(1)}${
                                    sig.unit === '%' ? '%' : ''
                                  } · 5P ${sig.windows.l5.toFixed(1)}${
                                    sig.unit === '%' ? '%' : ''
                                  } · 3P ${sig.windows.l3.toFixed(1)}${
                                    sig.unit === '%' ? '%' : ''
                                  }`
                                : undefined
                            }
                            streakText={
                              sig.activeStreakLabel && (sig.activeStreakCount || 0) > 0
                                ? `Racha activa: ${sig.activeStreakCount} PJ · ${sig.activeStreakLabel}`
                                : null
                            }
                          >
                            <div className="text-xs font-medium text-slate-100 truncate">
                              {plainExp.headline}
                            </div>
                            <div className="text-xs text-slate-400 line-clamp-1 mt-0.5">
                              {experienceMode === 'simple'
                                ? plainExp.detail
                                : sig.contextNote || plainExp.detail}
                            </div>
                          </BreakdownDetailCell>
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
