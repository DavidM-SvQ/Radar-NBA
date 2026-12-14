import { lazy, memo, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useTableVirtualizer } from '../hooks/useTableVirtualizer';
import {
  Activity,
  BarChart3,
  Flame,
  Search,
  Shield,
  Star,
  Users,
  Zap,
} from 'lucide-react';
import {
  WINDOW_SIZE_PRESETS,
  type AnomalySignal,
  type ExperienceMode,
  type InjuriesRotationPayload,
  type PlayerSummary,
  type StreakEntry,
  type TeamSummary,
  type TrendBreakoutAlert,
  type TrendBreakoutAxis,
  type WindowComparisonStrip,
  type WindowSize,
} from '../types/nba';
import {
  DEFAULT_UNIFIED_FILTERS,
  buildEntityLookupContext,
  matchesEntityUnifiedFilters,
  matchesPlayerUnifiedFilters,
  matchesTeamUnifiedFilters,
  type UnifiedTableFiltersState,
} from '../utils/entityFilters';
import { UnifiedEntityFilterBar } from './UnifiedEntityFilterBar';
import { formatSigned, normalizeSearchText } from '../utils/analytics';
import {
  TEAM_VS_NBA_METRIC_OPTIONS,
  VS_NBA_METRIC_OPTIONS,
  computeTeamVsNbaPerformances,
  computeVsNbaPerformances,
  type DeviationsReferenceMode,
  type TeamVsNbaMetricKey,
  type VsNbaMetricKey,
} from '../utils/dailySummaryAnalytics';
import {
  describeZScoreHuman,
  evaluateVsLeague,
  isAnomalyPositive,
  plainAnomalyExplanation,
  plainMetricName,
  resolveSignalBenchmark,
  type LeagueBenchmarks,
} from '../utils/humanize';
import { STICKY_THEAD_CLASS, sortRows } from '../utils/tableSort';
import {
  BreakdownDetailCell,
  MetricInfoTooltip,
  NbaComparisonBar,
  SortableTh,
} from './MetricUiHelpers';
import { EntityBadge, PlayerAvatar } from './NbaVisuals';
import { ExportImageButton } from './ExportImageButton';
import { buildTableSnapshotBlob } from '../utils/exportImageCard';
import { useExperienceMetrics } from '../context/ExperienceMetricsContext';
import {
  PlayerVsNbaExplorerTable,
  TeamVsNbaExplorerTable,
  type ActiveStreakMeta,
} from './anomaly/AnomalyVsNbaTables';
import {
  MobilePaginationBar,
  useMobileCardPagination,
} from './anomaly/MobileCardPaginator';
const PlayerFormIndexTable = lazy(() =>
  import('./home/PlayerFormIndexTable').then((m) => ({
    default: m.PlayerFormIndexTable,
  }))
);
import { computePlayerFormIndex } from '../utils/formIndex';
import {
  DEFAULT_FORM_INDEX_CONFIG,
  normalizeFormIndexConfig,
  type FormIndexConfig,
} from '../utils/formIndexConfig';
import {
  PlayerQuickActions,
  type PlayerQuickTradePayload,
} from './PlayerQuickActions';

interface AnomalyRadarViewProps {
  signals: AnomalySignal[];
  trendBreakouts: TrendBreakoutAlert[];
  streaks?: StreakEntry[];
  players?: PlayerSummary[];
  teams?: TeamSummary[];
  benchmarks: LeagueBenchmarks;
  experienceMode: ExperienceMode;
  watchlistIds: Set<string>;
  onlyWatchlist: boolean;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onResetThresholds: () => void;
  windowSize: WindowSize;
  minMinutes?: number;
  onChangeWindowSize: (w: WindowSize) => void;
  initialBreakoutAxis?: 'all' | TrendBreakoutAxis;
  onConsumeInitialAxis?: () => void;
  onNavigateStreaks?: () => void;
  injuriesData?: InjuriesRotationPayload | null;
  formIndexConfig?: FormIndexConfig;
  onOpenInDuel?: (playerId: string) => void;
  onOpenTradeMachine?: (payload: PlayerQuickTradePayload) => void;
}

type PlayerAnomalyFilterId =
  | 'all'
  | 'positive'
  | 'negative'
  | 'points'
  | 'rebounds'
  | 'assists'
  | 'triples'
  | 'shots'
  | 'minutes'
  | 'defense'
  | 'turnovers'
  | 'usage'
  | 'efficiency'
  | 'impact';

type TeamAnomalyFilterId =
  | 'all'
  | 'pointsFor'
  | 'pointsAgainst'
  | 'differential'
  | 'fg3m'
  | 'fgPct'
  | 'reb'
  | 'oreb'
  | 'ast'
  | 'tov'
  | 'defense_active'
  | 'netRtg'
  | 'offRtg'
  | 'defRtg'
  | 'pace'
  | 'efgPct';

type SortField =
  | 'watched'
  | 'entityName'
  | 'metricLabel'
  | 'baselineAvg'
  | 'windowAvg'
  | 'pctDelta'
  | 'zScore'
  | 'vsNba'
  | 'streakAndRead';
type BreakoutSortField =
  | 'watched'
  | 'playerName'
  | 'axisAlert'
  | 'windowAvg'
  | 'baselineAvg'
  | 'absDelta'
  | 'breakoutScore'
  | 'streakRead';

const CompactWindowStrip = memo(function CompactWindowStrip({
  windows,
  activeWindow,
  decimals = 1,
  suffix = '',
}: {
  windows: WindowComparisonStrip;
  activeWindow: WindowSize;
  decimals?: number;
  suffix?: string;
}) {
  const cells: Array<{ key: 'season' | WindowSize; label: string; val: number }> = [
    { key: 'season', label: 'Temp', val: windows.season },
    { key: 10, label: '10P', val: windows.l10 },
    { key: 5, label: '5P', val: windows.l5 },
    { key: 3, label: '3P', val: windows.l3 },
  ];

  return (
    <div className="inline-grid grid-cols-4 gap-1.5 font-mono tabular-nums text-[11px]">
      {cells.map((c) => {
        const isActive = c.key === activeWindow;
        return (
          <div
            key={String(c.key)}
            className={`px-1.5 py-0.5 rounded text-right ${
              isActive
                ? 'bg-[#0B1120] border border-orange-500/45 text-orange-300 font-semibold'
                : 'bg-[#0B1120]/55 border border-[#1E293B]/80 text-slate-300'
            }`}
          >
            <div className="text-[10.5px] leading-none text-slate-500 font-sans mb-0.5">
              {c.label}
            </div>
            <div className="leading-tight">
              {c.val.toFixed(decimals)}
              {suffix}
            </div>
          </div>
        );
      })}
    </div>
  );
});

const DivergenceMeterBar = memo(function DivergenceMeterBar({
  pctDelta,
  zScore,
  isPositive,
}: {
  pctDelta: number;
  zScore: number;
  isPositive: boolean;
}) {
  // Visualizes deviation magnitude from center baseline (50%)
  const rawSpan = Math.max(Math.abs(zScore) * 16, Math.abs(pctDelta) * 0.85);
  const clampedHalfPct = Math.max(7, Math.min(48, Math.round(rawSpan)));

  return (
    <div className="relative h-2 w-full bg-[#0B1120] border border-[#1E293B] rounded overflow-hidden">
      <div
        title="Media de temporada"
        className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[2px] bg-slate-200/75 z-10"
      />
      {isPositive ? (
        <div
          className="absolute top-0 bottom-0 bg-emerald-500 rounded-r transition-transform"
          style={{ left: '50%', width: `${clampedHalfPct}%` }}
        />
      ) : (
        <div
          className="absolute top-0 bottom-0 bg-rose-500 rounded-l transition-transform"
          style={{
            left: `${50 - clampedHalfPct}%`,
            width: `${clampedHalfPct}%`,
          }}
        />
      )}
    </div>
  );
});

interface AnomalyBlockTableProps {
  rows: AnomalySignal[];
  benchmarks: LeagueBenchmarks;
  experienceMode: ExperienceMode;
  windowSize: WindowSize;
  watchlistIds: Set<string>;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  subjectColumnLabel: string;
  emptyTitle: string;
  emptySubtitle: string;
  onResetThresholds?: () => void;
  onOpenInDuel?: (playerId: string) => void;
  onOpenTradeMachine?: (payload: PlayerQuickTradePayload) => void;
}

function AnomalyBlockTable({
  rows,
  benchmarks,
  experienceMode,
  windowSize,
  watchlistIds,
  onToggleWatchlist,
  onInspectEntity,
  subjectColumnLabel,
  emptyTitle,
  emptySubtitle,
  onResetThresholds,
  onOpenInDuel,
  onOpenTradeMachine,
}: AnomalyBlockTableProps) {
  const [sortField, setSortField] = useState<SortField>('zScore');
  const [sortAsc, setSortAsc] = useState(false);

  const sortedRows = useMemo(() => {
    return sortRows(
      rows,
      (sig) => {
        switch (sortField) {
          case 'watched':
            return watchlistIds.has(`${sig.entityType}:${sig.entityId}`) ? 1 : 0;
          case 'entityName':
            return sig.entityName;
          case 'metricLabel':
            return experienceMode === 'simple'
              ? plainMetricName(sig.metricKey, sig.metricLabel)
              : sig.metricLabel;
          case 'baselineAvg':
            return sig.baselineAvg;
          case 'windowAvg':
            return sig.windowAvg;
          case 'pctDelta':
            return Math.abs(sig.pctDelta);
          case 'zScore':
            return Math.abs(sig.zScore);
          case 'vsNba': {
            const benchInfo = resolveSignalBenchmark(sig, benchmarks);
            return evaluateVsLeague(benchInfo.value, benchInfo.benchmark).pct;
          }
          case 'streakAndRead':
            return (
              (sig.activeStreakCount || 0) * 100 +
              (sig.sustainabilityTone === 'solid' ||
              sig.sustainabilityTone === 'sustainable'
                ? 2
                : sig.sustainabilityTone === 'warning'
                ? 1
                : 0)
            );
          default:
            return Math.abs(sig.zScore);
        }
      },
      sortAsc
    );
  }, [rows, sortField, sortAsc, watchlistIds, experienceMode, benchmarks]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(field === 'entityName' || field === 'metricLabel');
    }
  };

  const mobilePagination = useMobileCardPagination(
    sortedRows,
    `${subjectColumnLabel}:${sortField}:${sortAsc}:${sortedRows.length}:${windowSize}`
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
    resetKey: `${subjectColumnLabel}|${sortField}|${sortAsc}|${sortedRows.length}|${windowSize}|${experienceMode}`,
  });
  const desktopVisibleRows = useMemo(
    () => sortedRows.slice(desktopVirtual.startIndex, desktopVirtual.endIndex),
    [sortedRows, desktopVirtual.startIndex, desktopVirtual.endIndex]
  );

  if (sortedRows.length === 0) {
    return (
      <div className="py-10 px-6 text-center">
        <p className="text-sm font-medium text-slate-200">{emptyTitle}</p>
        <p className="mt-1 text-xs text-slate-400 max-w-md mx-auto">
          {emptySubtitle}
        </p>
        {onResetThresholds && (
          <button
            type="button"
            onClick={onResetThresholds}
            className="mt-3.5 px-3.5 py-1.5 text-xs font-semibold bg-orange-500 text-slate-950 rounded-lg hover:bg-orange-400 transition-colors whitespace-nowrap shrink-0"
          >
            Restablecer filtros recomendados
          </button>
        )}
      </div>
    );
  }

  const mobileSortOptions: Array<{ id: SortField; label: string }> = [
    {
      id: 'zScore',
      label: experienceMode === 'simple' ? 'Magnitud' : 'Desv. |Z|',
    },
    { id: 'pctDelta', label: 'Cambio %' },
    { id: 'windowAvg', label: `Últ. ${windowSize} PJ` },
    { id: 'baselineAvg', label: experienceMode === 'simple' ? 'Habitual' : 'Base' },
  ];

  return (
    <div>
      {/* Mobile Sort Strip + Paginated Card List (< md) */}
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
          {mobilePagination.pageItems.map((sig) => {
            const wKey = `${sig.entityType}:${sig.entityId}`;
            const isWatched = watchlistIds.has(wKey);
            const isUp = sig.absDelta >= 0;
            const isGood = isAnomalyPositive(sig);
            const humanMag = describeZScoreHuman(sig.zScore, isGood);
            const plainExp = plainAnomalyExplanation(sig);
            const benchInfo = resolveSignalBenchmark(sig, benchmarks);

            return (
              <div
                key={sig.id}
                onClick={() => onInspectEntity(sig.entityType, sig.entityId)}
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
                          isWatched ? 'fill-orange-400 text-orange-400' : ''
                        }`}
                      />
                    </button>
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
                        {sig.subtitle}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="inline-flex items-center gap-1 text-xs font-semibold text-slate-100">
                      <span>
                        {experienceMode === 'simple'
                          ? plainMetricName(sig.metricKey, sig.metricLabel)
                          : sig.metricLabel}
                      </span>
                      <MetricInfoTooltip
                        helpKey={sig.metricKey}
                        fallbackTitle={sig.metricLabel}
                        align="right"
                      />
                    </div>
                    <div className={`text-[11px] ${humanMag.textClass}`}>
                      {experienceMode === 'simple'
                        ? humanMag.label
                        : `Z ${formatSigned(sig.zScore, 2, 'σ')} · ${humanMag.label}`}
                    </div>
                  </div>
                </div>

                {sig.windows ? (
                  <div className="flex items-center justify-between gap-2 bg-[#0B1120]/70 border border-[#1E293B]/80 rounded-lg px-2.5 py-2">
                    <CompactWindowStrip
                      windows={sig.windows}
                      activeWindow={windowSize}
                      decimals={1}
                      suffix={sig.unit === '%' ? '%' : ''}
                    />
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div
                        className={`text-xs font-semibold ${
                          isGood ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {isUp ? '▲ ' : '▼ '}
                        {formatSigned(sig.pctDelta, 1, '%')}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {formatSigned(sig.absDelta, 1)}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2 bg-[#0B1120]/70 border border-[#1E293B]/80 rounded-lg px-3 py-2 text-xs">
                    <div>
                      <div className="text-[11px] text-slate-400">
                        {experienceMode === 'simple' ? 'Habitual' : 'Base'}
                      </div>
                      <div className="font-mono tabular-nums text-slate-300 mt-0.5">
                        {sig.baselineAvg.toFixed(1)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">
                        Últ. {windowSize} PJ
                      </div>
                      <div className="font-mono tabular-nums font-semibold text-slate-100 mt-0.5">
                        {sig.windowAvg.toFixed(1)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-slate-400">Cambio</div>
                      <div
                        className={`font-mono tabular-nums font-semibold mt-0.5 ${
                          isGood ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {isUp ? '▲ ' : '▼ '}
                        {formatSigned(sig.pctDelta, 1, '%')}
                      </div>
                    </div>
                  </div>
                )}

                <NbaComparisonBar
                  value={benchInfo.value}
                  benchmark={benchInfo.benchmark}
                  showValueLabel={benchInfo.showValueLabel}
                />

                <div className="text-xs leading-relaxed">
                  {experienceMode === 'simple' ? (
                    <p className="text-slate-300">
                      <span className="font-medium text-slate-100">
                        {plainExp.headline}:
                      </span>{' '}
                      <span className="text-slate-400">{plainExp.detail}</span>
                      {sig.activeStreakLabel && (sig.activeStreakCount || 0) > 0 && (
                        <span className="text-orange-300 font-medium">
                          {' · '}Racha {sig.activeStreakCount} PJ ({sig.activeStreakLabel})
                        </span>
                      )}
                    </p>
                  ) : (
                    <p className="text-slate-400">
                      <span
                        className={`font-medium ${
                          sig.sustainabilityTone === 'solid'
                            ? 'text-emerald-400'
                            : sig.sustainabilityTone === 'warning'
                            ? 'text-amber-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {sig.sustainabilityTone === 'warning' ? '◆ ' : ''}
                        {sig.sustainabilityLabel}
                      </span>
                      {' · '}
                      <span>{sig.contextNote}</span>
                      {sig.activeStreakLabel && (sig.activeStreakCount || 0) > 0 && (
                        <span className="text-orange-300 font-medium">
                          {' · '}Racha {sig.activeStreakCount} PJ ({sig.activeStreakLabel})
                        </span>
                      )}
                    </p>
                  )}
                </div>

                {sig.entityType === 'player' && (onOpenInDuel || onOpenTradeMachine) && (
                  <PlayerQuickActions
                    playerId={sig.entityId}
                    playerName={sig.entityName}
                    teamAbbr={sig.teamAbbr}
                    onOpenInDuel={onOpenInDuel}
                    onOpenTradeMachine={onOpenTradeMachine}
                    variant="mobile"
                  />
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
          entityLabel={subjectColumnLabel === 'Franquicia' ? 'equipos' : 'señales'}
        />
      </div>

      {/* Desktop Full Table (md+) */}
      <div
        ref={desktopScrollRef}
        className="hidden md:block overflow-auto max-h-[68vh]"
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
                label={subjectColumnLabel}
                align="left"
                active={sortField === 'entityName'}
                asc={sortAsc}
                onSort={() => handleSort('entityName')}
                className="py-3 px-3"
              />
              <SortableTh
                label={
                  experienceMode === 'simple'
                    ? 'Qué está cambiando'
                    : 'Señal y Métrica'
                }
                helpKey="zScore"
                align="left"
                active={sortField === 'metricLabel'}
                asc={sortAsc}
                onSort={() => handleSort('metricLabel')}
                className="py-3 px-3"
              />
              <SortableTh
                label={experienceMode === 'simple' ? 'Habitual' : 'Temporada'}
                helpKey="baselineAvg"
                align="right"
                active={sortField === 'baselineAvg'}
                asc={sortAsc}
                onSort={() => handleSort('baselineAvg')}
                className="py-3 px-3"
              />
              <SortableTh
                label={`Últ. ${windowSize} PJ`}
                helpKey="windowAvg"
                align="right"
                active={sortField === 'windowAvg'}
                asc={sortAsc}
                onSort={() => handleSort('windowAvg')}
                className="py-3 px-3"
              />
              <SortableTh
                label="Cambio %"
                helpKey="pctDelta"
                align="right"
                active={sortField === 'pctDelta'}
                asc={sortAsc}
                onSort={() => handleSort('pctDelta')}
                className="py-3 px-3"
              />
              <SortableTh
                label={experienceMode === 'simple' ? 'Magnitud' : 'Desv. Z'}
                helpKey={
                  experienceMode === 'simple' ? 'magnitudeSimple' : 'zScore'
                }
                align="right"
                active={sortField === 'zScore'}
                asc={sortAsc}
                onSort={() => handleSort('zScore')}
                className="py-3 px-3"
              />
              <SortableTh
                label="Estadística vs Media NBA"
                helpKey="vsLeagueBar"
                align="left"
                active={sortField === 'vsNba'}
                asc={sortAsc}
                onSort={() => handleSort('vsNba')}
                className="py-3 px-3 min-w-[215px]"
              />
              <SortableTh
                label={
                  experienceMode === 'simple'
                    ? 'Explicación y racha'
                    : 'Lectura, ventanas y racha'
                }
                align="left"
                active={sortField === 'streakAndRead'}
                asc={sortAsc}
                onSort={() => handleSort('streakAndRead')}
                className="py-3 pl-3 pr-4 min-w-[240px]"
              />
            </tr>
          </thead>
          <tbody ref={desktopTbodyRef} className="divide-y divide-[#1E293B] text-sm">
            {desktopVirtual.topSpacerPx > 0 && (
              <tr aria-hidden="true" className="border-0 pointer-events-none">
                <td
                  colSpan={9}
                  className="p-0 border-0"
                  style={{ height: `${desktopVirtual.topSpacerPx}px` }}
                />
              </tr>
            )}
            {desktopVisibleRows.map((sig) => {
              const wKey = `${sig.entityType}:${sig.entityId}`;
              const isWatched = watchlistIds.has(wKey);
              const isUp = sig.absDelta >= 0;
              const isGood = isAnomalyPositive(sig);
              const humanMag = describeZScoreHuman(sig.zScore, isGood);
              const plainExp = plainAnomalyExplanation(sig);
              const benchInfo = resolveSignalBenchmark(sig, benchmarks);

              return (
                <tr
                  key={sig.id}
                  data-virtual-row="true"
                  onClick={() => onInspectEntity(sig.entityType, sig.entityId)}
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
                          isWatched ? 'fill-orange-400 text-orange-400' : ''
                        }`}
                      />
                    </button>
                  </td>
                  <td className="py-2.5 px-3">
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
                        <div className="font-medium text-slate-100 whitespace-nowrap flex items-center gap-1.5">
                          <span>{sig.entityName}</span>
                          {sig.entityType === 'player' && (
                            <PlayerQuickActions
                              variant="table"
                              playerId={sig.entityId}
                              playerName={sig.entityName}
                              teamAbbr={sig.teamAbbr}
                              onOpenInDuel={onOpenInDuel}
                              onOpenTradeMachine={onOpenTradeMachine}
                            />
                          )}
                        </div>
                        <div className="text-xs text-slate-400 whitespace-nowrap">
                          {sig.subtitle}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="inline-flex items-center gap-1.5 font-medium text-slate-200 whitespace-nowrap">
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
                    <div className="text-xs text-slate-400 whitespace-nowrap">
                      {experienceMode === 'simple'
                        ? isGood
                          ? 'Evolución positiva'
                          : 'Evolución negativa'
                        : sig.categoryLabel}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                    {sig.baselineAvg.toFixed(1)}
                    {sig.unit === '%' ? '%' : ''}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    <div className="font-semibold text-slate-100">
                      {sig.windowAvg.toFixed(1)}
                      {sig.unit === '%' ? '%' : ''}
                    </div>
                    {sig.windows && (
                      <div className="text-[10.5px] text-slate-400">
                        10P {sig.windows.l10.toFixed(1)} · 5P{' '}
                        {sig.windows.l5.toFixed(1)} · 3P{' '}
                        {sig.windows.l3.toFixed(1)}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    <span
                      className={
                        isGood
                          ? 'text-emerald-400 font-medium'
                          : 'text-rose-400 font-medium'
                      }
                    >
                      {isUp ? '▲' : '▼'} {formatSigned(sig.pctDelta, 1, '%')}
                    </span>
                    <div className="text-xs text-slate-400">
                      {formatSigned(
                        sig.absDelta,
                        1,
                        sig.unit === '%' ? ' pp' : ''
                      )}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    {experienceMode === 'simple' ? (
                      <span className={`text-xs ${humanMag.textClass}`}>
                        {humanMag.label}
                      </span>
                    ) : (
                      <div>
                        <span
                          className={`font-mono tabular-nums ${
                            Math.abs(sig.zScore) >= 1.8
                              ? 'text-orange-400 font-semibold'
                              : 'text-slate-200 font-medium'
                          }`}
                        >
                          {formatSigned(sig.zScore, 2, 'σ')}
                        </span>
                        <div className={`text-[11px] ${humanMag.textClass}`}>
                          {humanMag.label}
                        </div>
                      </div>
                    )}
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
                      } (${formatSigned(sig.pctDelta, 1, '%')})`}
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
                      {experienceMode === 'simple' ? (
                        <>
                          <div className="text-xs font-medium text-slate-100 truncate">
                            {plainExp.headline}
                          </div>
                          <div className="text-xs text-slate-400 line-clamp-1 mt-0.5">
                            {plainExp.detail}
                          </div>
                        </>
                      ) : (
                        <>
                          <div
                            className={`text-xs font-medium truncate ${
                              sig.sustainabilityTone === 'solid'
                                ? 'text-emerald-400'
                                : sig.sustainabilityTone === 'warning'
                                ? 'text-amber-400'
                                : 'text-rose-400'
                            }`}
                          >
                            {sig.sustainabilityTone === 'warning' ? '◆ ' : ''}
                            {sig.sustainabilityLabel}
                          </div>
                          <div className="text-xs text-slate-400 line-clamp-1 mt-0.5">
                            {sig.contextNote}
                          </div>
                        </>
                      )}
                      {sig.activeStreakLabel && (sig.activeStreakCount || 0) > 0 && (
                        <div className="text-[11px] font-mono tabular-nums text-orange-300 mt-0.5 truncate">
                          Racha activa: {sig.activeStreakCount} PJ ·{' '}
                          {sig.activeStreakLabel}
                        </div>
                      )}
                    </BreakdownDetailCell>
                  </td>
                </tr>
              );
            })}
            {desktopVirtual.bottomSpacerPx > 0 && (
              <tr aria-hidden="true" className="border-0 pointer-events-none">
                <td
                  colSpan={9}
                  className="p-0 border-0"
                  style={{ height: `${desktopVirtual.bottomSpacerPx}px` }}
                />
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const BREAKOUT_AXES_META: Array<{
  id: TrendBreakoutAxis;
  titleSimple: string;
  titleAdvanced: string;
  subtitleSimple: string;
  subtitleAdvanced: string;
  helpKey: string;
}> = [
  {
    id: 'exterior',
    titleSimple: 'Tiro Exterior',
    titleAdvanced: 'Tiro Exterior (3P% · 3PM · 3PA)',
    subtitleSimple: 'Muñeca caliente o sequía en triples',
    subtitleAdvanced: 'Acierto ponderado y luz verde exterior',
    helpKey: 'breakoutExterior',
  },
  {
    id: 'minutes_usage',
    titleSimple: 'Minutos y Uso',
    titleAdvanced: 'Minutos y Uso (MIN · USG% · TCI)',
    subtitleSimple: 'Más o menos tiempo en pista y balón',
    subtitleAdvanced: 'Rotación estructural y absorción ofensiva',
    helpKey: 'breakoutMinutesUsage',
  },
  {
    id: 'efficiency',
    titleSimple: 'Eficiencia de Tiro',
    titleAdvanced: 'Eficiencia (TS% · eFG% · GmSc)',
    subtitleSimple: 'Aprovechamiento real de sus lanzamientos',
    subtitleAdvanced: 'Conversión verdadera ponderada vs temporada',
    helpKey: 'breakoutEfficiency',
  },
];

export function AnomalyRadarView({
  signals,
  trendBreakouts,
  streaks = [],
  players = [],
  teams = [],
  benchmarks,
  experienceMode,
  watchlistIds,
  onlyWatchlist,
  onToggleWatchlist,
  onInspectEntity,
  onResetThresholds,
  windowSize,
  minMinutes = 20,
  onChangeWindowSize,
  initialBreakoutAxis = 'all',
  onConsumeInitialAxis,
  onNavigateStreaks,
  injuriesData = null,
  formIndexConfig = DEFAULT_FORM_INDEX_CONFIG,
  onOpenInDuel,
  onOpenTradeMachine,
}: AnomalyRadarViewProps) {
  const resolvedFormConfig = useMemo(
    () => normalizeFormIndexConfig(formIndexConfig),
    [formIndexConfig]
  );
  const { isMetricAllowed } = useExperienceMetrics();

  const allowedSignals = useMemo(
    () => signals.filter((s) => isMetricAllowed(s.metricKey)),
    [signals, isMetricAllowed]
  );

  const allowedBreakouts = useMemo(
    () => trendBreakouts.filter((b) => isMetricAllowed(b.metricKey)),
    [trendBreakouts, isMetricAllowed]
  );

  const [directionFilter, setDirectionFilter] = useState<
    'all' | 'positive' | 'negative'
  >('all');
  const [breakoutAxisFilter, setBreakoutAxisFilter] = useState<
    'all' | TrendBreakoutAxis
  >(initialBreakoutAxis);
  const [onlyWithActiveStreak, setOnlyWithActiveStreak] = useState(false);
  const [breakoutSortField, setBreakoutSortField] =
    useState<BreakoutSortField>('breakoutScore');
  const [breakoutSortAsc, setBreakoutSortAsc] = useState(false);

  const [playerReferenceMode, setPlayerReferenceMode] =
    useState<DeviationsReferenceMode>('form');
  const [customWindowInput, setCustomWindowInput] = useState<string>(
    String(windowSize)
  );
  const [includeUnavailableForm, setIncludeUnavailableForm] = useState(false);
  const [playerVsNbaMetric, setPlayerVsNbaMetric] =
    useState<VsNbaMetricKey>('composite');
  const [teamReferenceMode, setTeamReferenceMode] =
    useState<Exclude<DeviationsReferenceMode, 'form'>>('vs_self');
  const [teamVsNbaMetric, setTeamVsNbaMetric] =
    useState<TeamVsNbaMetricKey>('composite');

  useEffect(() => {
    setCustomWindowInput(String(windowSize));
  }, [windowSize]);

  const commitCustomWindow = (raw: string) => {
    const parsed = Number(raw);
    if (!raw.trim() || !Number.isFinite(parsed)) {
      setCustomWindowInput(String(windowSize));
      return;
    }
    const clamped = Math.max(1, Math.min(82, Math.round(parsed)));
    setCustomWindowInput(String(clamped));
    if (clamped !== windowSize) onChangeWindowSize(clamped);
  };

  const [playerCategoryFilter, setPlayerCategoryFilter] =
    useState<PlayerAnomalyFilterId>('all');
  const [teamMetricFilter, setTeamMetricFilter] =
    useState<TeamAnomalyFilterId>('all');
  const [query, setQuery] = useState('');
  const [unifiedFilters, setUnifiedFilters] = useState<UnifiedTableFiltersState>(
    DEFAULT_UNIFIED_FILTERS
  );

  const entityLookup = useMemo(
    () => buildEntityLookupContext(players, teams),
    [players, teams]
  );

  const { activeStreaksByPlayerId, activeStreaksByTeamId } = useMemo(() => {
    const pMap = new Map<string, ActiveStreakMeta>();
    const tMap = new Map<string, ActiveStreakMeta>();

    for (const st of streaks) {
      if (st.count <= 0) continue;
      const target = st.entityType === 'player' ? pMap : tMap;
      const prev = target.get(st.entityId);
      if (!prev || st.count > prev.count) {
        target.set(st.entityId, {
          count: st.count,
          label: st.thresholdLabel || st.metricLabel,
        });
      }
    }

    for (const sig of signals) {
      if (!sig.activeStreakLabel || !(sig.activeStreakCount && sig.activeStreakCount > 0)) {
        continue;
      }
      const target = sig.entityType === 'player' ? pMap : tMap;
      const prev = target.get(sig.entityId);
      if (!prev || sig.activeStreakCount > prev.count) {
        target.set(sig.entityId, {
          count: sig.activeStreakCount,
          label: sig.activeStreakLabel,
        });
      }
    }

    return { activeStreaksByPlayerId: pMap, activeStreaksByTeamId: tMap };
  }, [streaks, signals]);

  const allowedPlayerVsNbaMetrics = useMemo(() => {
    return VS_NBA_METRIC_OPTIONS.filter((m) => {
      if (m.key === 'composite') return true;
      if (experienceMode === 'advanced') return true;
      return isMetricAllowed(m.experienceMetricKey);
    });
  }, [experienceMode, isMetricAllowed]);

  const effectivePlayerVsNbaMetric: VsNbaMetricKey = useMemo(() => {
    if (allowedPlayerVsNbaMetrics.some((m) => m.key === playerVsNbaMetric)) {
      return playerVsNbaMetric;
    }
    return 'composite';
  }, [allowedPlayerVsNbaMetrics, playerVsNbaMetric]);

  const allowedTeamVsNbaMetrics = useMemo(() => {
    return TEAM_VS_NBA_METRIC_OPTIONS.filter((m) => {
      if (m.key === 'composite') return true;
      return isMetricAllowed(m.experienceMetricKey);
    });
  }, [isMetricAllowed]);

  const effectiveTeamVsNbaMetric: TeamVsNbaMetricKey = useMemo(() => {
    if (allowedTeamVsNbaMetrics.some((m) => m.key === teamVsNbaMetric)) {
      return teamVsNbaMetric;
    }
    return 'composite';
  }, [allowedTeamVsNbaMetrics, teamVsNbaMetric]);

  useEffect(() => {
    if (initialBreakoutAxis && initialBreakoutAxis !== 'all') {
      setBreakoutAxisFilter(initialBreakoutAxis);
      onConsumeInitialAxis?.();
    }
  }, [initialBreakoutAxis, onConsumeInitialAxis]);

  const handleBreakoutSort = (field: BreakoutSortField) => {
    if (breakoutSortField === field) {
      setBreakoutSortAsc((prev) => !prev);
    } else {
      setBreakoutSortField(field);
      setBreakoutSortAsc(field === 'playerName' || field === 'axisAlert');
    }
  };

  // Scoped breakouts (respecting watchlist, search, direction, axis, streak toggle)
  const { axisCardsSummary, filteredBreakouts, totalScopedBreakouts } =
    useMemo(() => {
      const q = normalizeSearchText(query.trim());

      const basePool = allowedBreakouts.filter((b) => {
        const wKey = `player:${b.playerId}`;
        if (onlyWatchlist && !watchlistIds.has(wKey)) return false;
        if (directionFilter !== 'all' && b.direction !== directionFilter) {
          return false;
        }
        if (onlyWithActiveStreak && !b.activeStreakLabel) return false;
        if (
          !matchesPlayerUnifiedFilters(
            { id: b.playerId, teamAbbr: b.teamAbbr, position: b.position },
            unifiedFilters,
            entityLookup
          )
        ) {
          return false;
        }
        if (q) {
          const hay = normalizeSearchText(
            `${b.playerName} ${b.teamAbbr} ${b.axisLabel} ${b.badgeLabel} ${b.metricLabel} ${b.secondaryLabel}`
          );
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      const visibleAxesMeta = BREAKOUT_AXES_META.filter((meta) => {
        if (experienceMode === 'advanced') return true;
        if (meta.id === 'efficiency') {
          return (
            isMetricAllowed('tsPct') ||
            isMetricAllowed('efgPct') ||
            isMetricAllowed('gameScore')
          );
        }
        if (meta.id === 'exterior') {
          return isMetricAllowed('fg3m') || isMetricAllowed('fg3Pct');
        }
        if (meta.id === 'minutes_usage') {
          return isMetricAllowed('minutes') || isMetricAllowed('usgEst') || isMetricAllowed('fga');
        }
        return true;
      });

      const axisMap = visibleAxesMeta.map((meta) => {
        const items = basePool.filter((b) => b.axis === meta.id);
        const pos = items.filter((b) => b.direction === 'positive').length;
        const neg = items.filter((b) => b.direction === 'negative').length;
        return {
          ...meta,
          total: items.length,
          pos,
          neg,
          topAlert: items[0] || null,
        };
      });

      const axisFiltered =
        breakoutAxisFilter === 'all'
          ? basePool
          : basePool.filter((b) => b.axis === breakoutAxisFilter);

      const sorted = sortRows(
        axisFiltered,
        (b) => {
          switch (breakoutSortField) {
            case 'watched':
              return watchlistIds.has(`player:${b.playerId}`) ? 1 : 0;
            case 'playerName':
              return b.playerName;
            case 'axisAlert':
              return `${b.axisLabel} ${b.badgeLabel}`;
            case 'windowAvg':
              return b.windowAvg;
            case 'baselineAvg':
              return b.baselineAvg;
            case 'absDelta':
              return Math.abs(b.absDelta);
            case 'breakoutScore':
              return b.breakoutScore;
            case 'streakRead':
              return (
                (b.activeStreakCount || 0) * 100 +
                (b.sustainabilityTone === 'solid'
                  ? 2
                  : b.sustainabilityTone === 'warning'
                  ? 1
                  : 0)
              );
            default:
              return b.breakoutScore;
          }
        },
        breakoutSortAsc
      );

      return {
        axisCardsSummary: axisMap,
        filteredBreakouts: sorted,
        totalScopedBreakouts: basePool.length,
      };
    }, [
      allowedBreakouts,
      experienceMode,
      isMetricAllowed,
      onlyWatchlist,
      watchlistIds,
      directionFilter,
      onlyWithActiveStreak,
      unifiedFilters,
      entityLookup,
      query,
      breakoutAxisFilter,
      breakoutSortField,
      breakoutSortAsc,
    ]);

  const breakoutsMobilePagination = useMobileCardPagination(
    filteredBreakouts,
    `${breakoutAxisFilter}:${directionFilter}:${onlyWithActiveStreak}:${breakoutSortField}:${breakoutSortAsc}:${query}:${filteredBreakouts.length}:${windowSize}`
  );

  const breakoutsScrollRef = useRef<HTMLDivElement | null>(null);
  const breakoutsTbodyRef = useRef<HTMLTableSectionElement | null>(null);
  const breakoutsVirtual = useTableVirtualizer({
    itemCount: filteredBreakouts.length,
    estimateRowHeight: 68,
    overscan: 10,
    threshold: 40,
    scrollContainerRef: breakoutsScrollRef,
    tbodyRef: breakoutsTbodyRef,
    resetKey: `${breakoutAxisFilter}|${directionFilter}|${onlyWithActiveStreak}|${breakoutSortField}|${breakoutSortAsc}|${query}|${filteredBreakouts.length}|${windowSize}|${experienceMode}`,
  });
  const desktopVisibleBreakouts = useMemo(
    () =>
      filteredBreakouts.slice(
        breakoutsVirtual.startIndex,
        breakoutsVirtual.endIndex
      ),
    [filteredBreakouts, breakoutsVirtual.startIndex, breakoutsVirtual.endIndex]
  );

  const { playerSignals, teamSignals } = useMemo(() => {
    const q = normalizeSearchText(query.trim());

    const pRows: AnomalySignal[] = [];
    const tRows: AnomalySignal[] = [];

    for (const s of allowedSignals) {
      const wKey = `${s.entityType}:${s.entityId}`;
      if (onlyWatchlist && !watchlistIds.has(wKey)) continue;
      if (onlyWithActiveStreak && !s.activeStreakLabel) continue;
      const positive = isAnomalyPositive(s);
      if (directionFilter === 'positive' && !positive) continue;
      if (directionFilter === 'negative' && positive) continue;

      if (
        !matchesEntityUnifiedFilters(
          {
            entityType: s.entityType,
            entityId: s.entityId,
            teamAbbr: s.teamAbbr,
          },
          unifiedFilters,
          entityLookup
        )
      ) {
        continue;
      }

      if (q) {
        const hay = normalizeSearchText(
          `${s.entityName} ${s.teamAbbr} ${s.metricLabel} ${s.categoryLabel} ${s.contextNote}`
        );
        if (!hay.includes(q)) continue;
      }

      if (s.entityType === 'player') {
        let matchesPlayerCat = false;
        switch (playerCategoryFilter) {
          case 'all':
            matchesPlayerCat = true;
            break;
          case 'positive':
            matchesPlayerCat = isAnomalyPositive(s);
            break;
          case 'negative':
            matchesPlayerCat = !isAnomalyPositive(s);
            break;
          case 'points':
            matchesPlayerCat = s.metricKey === 'points';
            break;
          case 'rebounds':
            matchesPlayerCat = s.metricKey === 'rebounds' || s.metricKey === 'oreb';
            break;
          case 'assists':
            matchesPlayerCat = s.metricKey === 'assists';
            break;
          case 'triples':
            matchesPlayerCat =
              s.metricKey === 'fg3m' ||
              s.metricKey === 'fg3Pct' ||
              s.metricKey === 'fg3a';
            break;
          case 'shots':
            matchesPlayerCat =
              s.metricKey === 'fga' ||
              s.metricKey === 'fgPct' ||
              s.metricKey === 'fta';
            break;
          case 'minutes':
            matchesPlayerCat = s.metricKey === 'minutes';
            break;
          case 'defense':
            matchesPlayerCat =
              s.metricKey === 'steals' ||
              s.metricKey === 'blocks' ||
              s.metricKey === 'stocks';
            break;
          case 'turnovers':
            matchesPlayerCat = s.metricKey === 'turnovers';
            break;
          case 'usage':
            matchesPlayerCat = s.metricKey === 'usgEst';
            break;
          case 'efficiency':
            matchesPlayerCat =
              s.metricKey === 'tsPct' || s.metricKey === 'efgPct';
            break;
          case 'impact':
            matchesPlayerCat =
              s.metricKey === 'gameScore' || s.metricKey === 'pra';
            break;
        }
        if (matchesPlayerCat) {
          pRows.push(s);
        }
      } else {
        const matchesTeamCat =
          teamMetricFilter === 'all' ||
          (teamMetricFilter === 'defense_active'
            ? s.metricKey === 'stl' || s.metricKey === 'blk'
            : s.metricKey === teamMetricFilter);
        if (matchesTeamCat) {
          tRows.push(s);
        }
      }
    }

    return { playerSignals: pRows, teamSignals: tRows };
  }, [
    allowedSignals,
    watchlistIds,
    onlyWatchlist,
    onlyWithActiveStreak,
    directionFilter,
    unifiedFilters,
    entityLookup,
    query,
    playerCategoryFilter,
    teamMetricFilter,
  ]);

  const { playerVsNbaRows, playerVsNbaTotalCount } = useMemo(() => {
    const q = normalizeSearchText(query.trim());
    const baseData = computeVsNbaPerformances(
      players,
      effectivePlayerVsNbaMetric,
      windowSize,
      minMinutes,
      benchmarks,
      players
    );
    const totalCount = baseData.positiveRows.length + baseData.negativeRows.length;

    const pool =
      directionFilter === 'positive'
        ? baseData.positiveRows
        : directionFilter === 'negative'
        ? baseData.negativeRows
        : [...baseData.positiveRows, ...baseData.negativeRows].sort(
            (a, b) => Math.abs(b.zVsNba) - Math.abs(a.zVsNba)
          );

    const filtered = pool.filter((r) => {
      if (onlyWatchlist && !watchlistIds.has(`player:${r.playerId}`)) return false;
      if (onlyWithActiveStreak && !activeStreaksByPlayerId.has(r.playerId)) {
        return false;
      }
      if (
        !matchesPlayerUnifiedFilters(
          { id: r.playerId, teamAbbr: r.teamAbbr, position: r.position },
          unifiedFilters,
          entityLookup
        )
      ) {
        return false;
      }
      if (q) {
        const hay = normalizeSearchText(
          `${r.playerName} ${r.teamAbbr} ${r.position} ${r.tierLabel} ${r.stabilityLabel}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return { playerVsNbaRows: filtered, playerVsNbaTotalCount: totalCount };
  }, [
    players,
    effectivePlayerVsNbaMetric,
    windowSize,
    minMinutes,
    benchmarks,
    directionFilter,
    onlyWatchlist,
    watchlistIds,
    onlyWithActiveStreak,
    activeStreaksByPlayerId,
    unifiedFilters,
    entityLookup,
    query,
  ]);

  const {
    playerFormRows,
    playerFormTotalCount,
    playerFormTopPlayer,
    playerFormExcludedCount,
  } = useMemo(() => {
    const q = normalizeSearchText(query.trim());
    const baseData = computePlayerFormIndex(
      players,
      windowSize,
      minMinutes,
      benchmarks,
      {
        teams,
        injuriesData,
        includeUnavailable: includeUnavailableForm,
        formConfig: resolvedFormConfig,
      }
    );

    const pool =
      directionFilter === 'positive'
        ? baseData.positiveRows
        : directionFilter === 'negative'
        ? baseData.negativeRows
        : baseData.allRows;

    const filtered = pool.filter((r) => {
      if (onlyWatchlist && !watchlistIds.has(`player:${r.playerId}`)) return false;
      if (onlyWithActiveStreak && !activeStreaksByPlayerId.has(r.playerId)) {
        return false;
      }
      if (
        !matchesPlayerUnifiedFilters(
          { id: r.playerId, teamAbbr: r.teamAbbr, position: r.position },
          unifiedFilters,
          entityLookup
        )
      ) {
        return false;
      }
      if (q) {
        const hay = normalizeSearchText(
          `${r.playerName} ${r.teamAbbr} ${r.position} ${r.tierLabel} ${r.statLineSummary}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return {
      playerFormRows: filtered,
      playerFormTotalCount: baseData.allRows.length,
      playerFormTopPlayer: filtered.find((r) => !r.isUnavailable) || baseData.topPlayer,
      playerFormExcludedCount: baseData.excludedUnavailableCount,
    };
  }, [
    players,
    teams,
    injuriesData,
    windowSize,
    includeUnavailableForm,
    resolvedFormConfig,
    minMinutes,
    benchmarks,
    directionFilter,
    onlyWatchlist,
    watchlistIds,
    onlyWithActiveStreak,
    activeStreaksByPlayerId,
    unifiedFilters,
    entityLookup,
    query,
  ]);

  const { teamVsNbaRows, teamVsNbaTotalCount } = useMemo(() => {
    const q = normalizeSearchText(query.trim());
    const teamsById = new Map(teams.map((t) => [t.id, t]));
    const baseData = computeTeamVsNbaPerformances(
      teams,
      effectiveTeamVsNbaMetric,
      windowSize,
      benchmarks
    );
    const totalCount = baseData.allRows.length;

    const pool =
      directionFilter === 'positive'
        ? baseData.positiveRows
        : directionFilter === 'negative'
        ? baseData.negativeRows
        : baseData.allRows;

    const filtered = pool.filter((r) => {
      if (onlyWatchlist && !watchlistIds.has(`team:${r.teamId}`)) return false;
      if (onlyWithActiveStreak && !activeStreaksByTeamId.has(r.teamId)) {
        return false;
      }
      const teamObj = teamsById.get(r.teamId);
      if (teamObj && !matchesTeamUnifiedFilters(teamObj, unifiedFilters)) {
        return false;
      }
      if (q) {
        const hay = normalizeSearchText(
          `${r.teamName} ${r.teamAbbr} ${r.conference} ${r.tierLabel} ${r.stabilityLabel}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return { teamVsNbaRows: filtered, teamVsNbaTotalCount: totalCount };
  }, [
    teams,
    effectiveTeamVsNbaMetric,
    windowSize,
    benchmarks,
    directionFilter,
    onlyWatchlist,
    watchlistIds,
    onlyWithActiveStreak,
    activeStreaksByTeamId,
    unifiedFilters,
    query,
  ]);

  const statsSummary = useMemo(() => {
    const allPlayers = allowedSignals.filter((s) => s.entityType === 'player');
    const allTeams = allowedSignals.filter((s) => s.entityType === 'team');
    const surges = allowedSignals.filter((s) => isAnomalyPositive(s)).length;
    const slumps = allowedSignals.filter((s) => !isAnomalyPositive(s)).length;
    const posBreakouts = allowedBreakouts.filter(
      (b) => b.direction === 'positive'
    ).length;
    const negBreakouts = allowedBreakouts.filter(
      (b) => b.direction === 'negative'
    ).length;
    const topSignal = allowedSignals[0];
    return {
      playerCount: allPlayers.length,
      teamCount: allTeams.length,
      surges,
      slumps,
      posBreakouts,
      negBreakouts,
      topSignal,
    };
  }, [allowedSignals, allowedBreakouts]);

  const playerCategories: Array<{
    id: PlayerAnomalyFilterId;
    label: string;
  }> = useMemo(() => {
    const list: Array<{
      id: PlayerAnomalyFilterId;
      label: string;
    }> = [
      { id: 'all', label: 'Todas' },
      { id: 'positive', label: experienceMode === 'simple' ? 'En subida' : 'Explosiones' },
      { id: 'negative', label: experienceMode === 'simple' ? 'En bache' : 'Bajones' },
    ];
    if (isMetricAllowed('points')) {
      list.push({ id: 'points', label: 'Puntos' });
    }
    if (isMetricAllowed('rebounds')) {
      list.push({ id: 'rebounds', label: 'Rebotes' });
    }
    if (isMetricAllowed('assists')) {
      list.push({ id: 'assists', label: 'Asistencias' });
    }
    if (isMetricAllowed('fg3m') || isMetricAllowed('fg3Pct')) {
      list.push({ id: 'triples', label: 'Triples' });
    }
    if (isMetricAllowed('fga') || isMetricAllowed('fgPct') || isMetricAllowed('fta')) {
      list.push({ id: 'shots', label: 'Tiros' });
    }
    if (isMetricAllowed('minutes')) {
      list.push({ id: 'minutes', label: 'Minutos' });
    }
    if (
      isMetricAllowed('steals') ||
      isMetricAllowed('blocks') ||
      isMetricAllowed('stocks')
    ) {
      list.push({ id: 'defense', label: 'Defensa' });
    }
    if (isMetricAllowed('turnovers')) {
      list.push({ id: 'turnovers', label: 'Pérdidas' });
    }
    if (isMetricAllowed('usgEst')) {
      list.push({ id: 'usage', label: 'Uso USG%' });
    }
    if (isMetricAllowed('tsPct') || isMetricAllowed('efgPct')) {
      list.push({
        id: 'efficiency',
        label: experienceMode === 'simple' ? 'Eficiencia tiro' : 'Eficiencia TS%',
      });
    }
    if (isMetricAllowed('gameScore') || isMetricAllowed('pra')) {
      list.push({ id: 'impact', label: 'Impacto GmSc' });
    }
    return list;
  }, [experienceMode, isMetricAllowed]);

  const teamCategories: Array<{
    id: TeamAnomalyFilterId;
    label: string;
  }> = useMemo(() => {
    const candidates: Array<{
      id: Exclude<TeamAnomalyFilterId, 'all'>;
      label: string;
      allowed: boolean;
    }> = [
      { id: 'pointsFor', label: 'Puntos anotados', allowed: isMetricAllowed('pointsFor') },
      {
        id: 'pointsAgainst',
        label: 'Puntos recibidos',
        allowed: isMetricAllowed('pointsAgainst'),
      },
      { id: 'differential', label: 'Margen (+/-)', allowed: isMetricAllowed('differential') },
      { id: 'fg3m', label: 'Triples', allowed: isMetricAllowed('fg3m') },
      { id: 'fgPct', label: 'Tiros (TC%)', allowed: isMetricAllowed('fgPct') },
      { id: 'reb', label: 'Rebotes', allowed: isMetricAllowed('rebounds') },
      { id: 'oreb', label: 'Reb. Ofensivos', allowed: isMetricAllowed('oreb') },
      { id: 'ast', label: 'Asistencias', allowed: isMetricAllowed('assists') },
      { id: 'tov', label: 'Pérdidas', allowed: isMetricAllowed('turnovers') },
      {
        id: 'defense_active',
        label: 'Robos / Tapones',
        allowed: isMetricAllowed('steals') || isMetricAllowed('blocks'),
      },
      { id: 'netRtg', label: 'Net Rating', allowed: isMetricAllowed('netRtg') },
      { id: 'offRtg', label: 'Ataque (OffRtg)', allowed: isMetricAllowed('offRtg') },
      { id: 'defRtg', label: 'Defensa (DefRtg)', allowed: isMetricAllowed('defRtg') },
      { id: 'pace', label: 'Ritmo (Pace)', allowed: isMetricAllowed('pace') },
      { id: 'efgPct', label: 'Tiro Efectivo (eFG%)', allowed: isMetricAllowed('efgPct') },
    ];
    return [
      { id: 'all' as const, label: 'Todas' },
      ...candidates
        .filter((c) => c.allowed)
        .map(({ id, label }) => ({ id, label })),
    ];
  }, [isMetricAllowed]);

  useEffect(() => {
    if (!playerCategories.some((c) => c.id === playerCategoryFilter)) {
      setPlayerCategoryFilter('all');
    }
  }, [playerCategories, playerCategoryFilter]);

  useEffect(() => {
    if (!teamCategories.some((c) => c.id === teamMetricFilter)) {
      setTeamMetricFilter('all');
    }
  }, [teamCategories, teamMetricFilter]);

  const topHuman = statsSummary.topSignal
    ? describeZScoreHuman(
        statsSummary.topSignal.zScore,
        isAnomalyPositive(statsSummary.topSignal)
      )
    : null;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Row 1: Homogeneous 4-Column Flat Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg overflow-hidden [&>*:nth-child(odd)]:border-r [&>*:nth-child(odd)]:border-[#1E293B] [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(-n+2)]:border-[#1E293B] lg:[&>*]:border-b-0 lg:[&>*]:border-r lg:[&>*:last-child]:border-r-0">
        <div className="p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-1 text-xs text-slate-400">
            <span className="truncate">Rupturas de tendencia</span>
            <MetricInfoTooltip helpKey="trendBreakouts" />
          </div>
          <p className="mt-1 text-xl sm:text-2xl font-semibold font-mono tabular-nums text-slate-100">
            <span className="text-emerald-400">
              ▲ {statsSummary.posBreakouts}
            </span>
            <span className="mx-1.5 text-slate-600">/</span>
            <span className="text-rose-400">▼ {statsSummary.negBreakouts}</span>
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-400 truncate">
            Triple, Minutos/Uso y Eficiencia
          </p>
        </div>

        <div className="p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-1 text-xs text-slate-400">
            <span className="truncate">
              {experienceMode === 'simple'
                ? 'Desviaciones globales'
                : 'Anomalías jugadores y equipos'}
            </span>
            <MetricInfoTooltip helpKey="zScore" />
          </div>
          <p className="mt-1 text-xl sm:text-2xl font-semibold font-mono tabular-nums text-slate-100">
            {statsSummary.playerCount}{' '}
            <span className="text-sm font-normal text-slate-400">
              jug · {statsSummary.teamCount} eq
            </span>
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-400 truncate">
            Últ. {windowSize} PJ vs media de temporada
          </p>
        </div>

        <div className="p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-1 text-xs text-slate-400">
            <span className="truncate">Balance Subida / Bache</span>
            <MetricInfoTooltip helpKey="pctDelta" />
          </div>
          <p className="mt-1 text-xl sm:text-2xl font-semibold font-mono tabular-nums text-slate-100">
            <span className="text-emerald-400">▲ {statsSummary.surges}</span>
            <span className="mx-1.5 sm:mx-2 text-slate-600">/</span>
            <span className="text-rose-400">▼ {statsSummary.slumps}</span>
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-400 truncate">
            Señales positivas vs negativas
          </p>
        </div>

        <div
          onClick={() =>
            statsSummary.topSignal &&
            onInspectEntity(
              statsSummary.topSignal.entityType,
              statsSummary.topSignal.entityId
            )
          }
          className={`p-3.5 sm:p-4 transition-colors ${
            statsSummary.topSignal
              ? 'hover:bg-[#182338] active:bg-[#182338] cursor-pointer'
              : ''
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-xs text-slate-400">
            <span className="truncate">
              {experienceMode === 'simple'
                ? 'Mayor sorpresa hoy'
                : 'Mayor desviación (|Z|)'}
            </span>
            <MetricInfoTooltip helpKey="zScore" align="right" />
          </div>
          <div className="mt-1.5 flex items-center gap-2.5 min-w-0">
            {statsSummary.topSignal && (
              <EntityBadge
                entityType={statsSummary.topSignal.entityType}
                entityId={statsSummary.topSignal.entityId}
                name={statsSummary.topSignal.entityName}
                teamAbbr={statsSummary.topSignal.teamAbbr}
                showTeamBadge={statsSummary.topSignal.entityType === 'player'}
                size="sm"
              />
            )}
            <div className="min-w-0">
              <p className="text-base sm:text-lg font-semibold text-slate-100 truncate leading-tight">
                {statsSummary.topSignal
                  ? statsSummary.topSignal.entityName
                  : '—'}
              </p>
              <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-orange-400 truncate">
                {statsSummary.topSignal
                  ? experienceMode === 'simple'
                    ? `${topHuman?.label} · ${formatSigned(
                        statsSummary.topSignal.pctDelta,
                        0,
                        '%'
                      )}`
                    : `${statsSummary.topSignal.metricLabel} · Z ${formatSigned(
                        statsSummary.topSignal.zScore
                      )}σ`
                  : 'Sin señales con filtro actual'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Configurable Window Quick Bar (3 / 5 / 7 / 10 / 15 / 20 / Custom PJ vs Temporada) + Sign Toggle + Streak Filter + Search */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Quick Time Window Selector */}
          <div className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
            <span className="px-2 text-[11px] text-slate-400 hidden sm:inline whitespace-nowrap shrink-0">
              Ventana:
            </span>
            {WINDOW_SIZE_PRESETS.map((w) => {
              const active = windowSize === w;
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() => onChangeWindowSize(w)}
                  className={`px-2.5 py-1 text-xs font-mono rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  {w} PJ
                </button>
              );
            })}
            <label className="inline-flex items-center gap-1 pl-1.5 pr-1 text-[11px] text-slate-400 whitespace-nowrap shrink-0 border-l border-[#1E293B]">
              <span className="hidden md:inline">Pers.:</span>
              <input
                type="number"
                min={1}
                max={82}
                value={customWindowInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  setCustomWindowInput(raw);
                  if (raw.trim() === '') return;
                  const parsed = Number(raw);
                  if (!Number.isFinite(parsed)) return;
                  const clamped = Math.max(1, Math.min(82, Math.round(parsed)));
                  if (clamped !== windowSize) onChangeWindowSize(clamped);
                }}
                onBlur={() => commitCustomWindow(customWindowInput)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitCustomWindow(customWindowInput);
                    e.currentTarget.blur();
                  }
                }}
                aria-label="Ventana personalizada en partidos"
                className="w-11 py-0.5 px-1 text-center text-xs font-mono tabular-nums bg-[#0B1120] border border-[#1E293B] rounded text-orange-300 font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
              />
              <span className="font-mono">PJ</span>
            </label>
          </div>

          {/* Direction Sign Selector */}
          <div className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
            <button
              type="button"
              onClick={() => setDirectionFilter('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                directionFilter === 'all'
                  ? 'bg-orange-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              Todas
            </button>
            <button
              type="button"
              onClick={() => setDirectionFilter('positive')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                directionFilter === 'positive'
                  ? 'bg-emerald-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              ▲ Positivas
            </button>
            <button
              type="button"
              onClick={() => setDirectionFilter('negative')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                directionFilter === 'negative'
                  ? 'bg-rose-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              ▼ Negativas
            </button>
          </div>

          {/* Active Streak Cross-Filter */}
          <button
            type="button"
            onClick={() => setOnlyWithActiveStreak((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              onlyWithActiveStreak
                ? 'bg-orange-500/15 border-orange-500/50 text-orange-300'
                : 'bg-[#131C2E] border-[#1E293B] text-slate-300 hover:text-white hover:bg-[#182338]'
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-orange-400 shrink-0" />
            <span>Con racha activa</span>
          </button>
        </div>

        <div className="relative w-full xl:w-80 shrink-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrar jugador, equipo o métrica..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#131C2E] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500 transition-colors"
          />
        </div>
      </div>

      <UnifiedEntityFilterBar
        filters={unifiedFilters}
        onChange={setUnifiedFilters}
        players={players}
        teams={teams}
        entityScope="mixed"
        shownCount={
          filteredBreakouts.length +
          (playerReferenceMode === 'form'
            ? playerFormRows.length
            : playerReferenceMode === 'vs_self'
            ? playerSignals.length
            : playerVsNbaRows.length) +
          (teamReferenceMode === 'vs_self'
            ? teamSignals.length
            : teamVsNbaRows.length)
        }
        totalCount={
          trendBreakouts.length +
          (playerReferenceMode === 'form'
            ? playerFormTotalCount
            : playerReferenceMode === 'vs_self'
            ? signals.filter((s) => s.entityType === 'player').length
            : playerVsNbaTotalCount) +
          (teamReferenceMode === 'vs_self'
            ? signals.filter((s) => s.entityType === 'team').length
            : teamVsNbaTotalCount)
        }
        unitLabel="alertas"
      />

      {/* BLOCK 01: Rupturas de Tendencia y Sostenibilidad */}
      <section className="space-y-3">
        <div className="space-y-2.5">
          {/* Row 1: Editorial Title */}
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono tabular-nums text-xs sm:text-sm font-semibold text-orange-400 shrink-0">
              01.
            </span>
            <Zap className="w-4 h-4 text-orange-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-semibold text-slate-100 truncate">
              Rupturas de Tendencia y Sostenibilidad
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
              · {filteredBreakouts.length}
            </span>
            <MetricInfoTooltip helpKey="trendBreakouts" align="left" />
          </div>

          {/* Row 2: Selectors cleanly placed BELOW the title */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
              <button
                type="button"
                onClick={() => setBreakoutAxisFilter('all')}
                className={`min-h-[30px] px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  breakoutAxisFilter === 'all'
                    ? 'bg-orange-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                }`}
              >
                Todos los ejes ({totalScopedBreakouts})
              </button>
              {axisCardsSummary.map((ax) => {
                const active = breakoutAxisFilter === ax.id;
                return (
                  <button
                    key={ax.id}
                    type="button"
                    onClick={() => setBreakoutAxisFilter(ax.id)}
                    className={`min-h-[30px] px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-orange-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                    }`}
                  >
                    {ax.titleSimple} ({ax.total})
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {onNavigateStreaks && (
                <button
                  type="button"
                  onClick={onNavigateStreaks}
                  className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-orange-400 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Evaluar rachas →</span>
                </button>
              )}

              <ExportImageButton
                disabled={filteredBreakouts.length === 0}
                onBuildImage={async () => {
                  const dateSlug = new Date().toISOString().slice(0, 10);
                  const topRows = filteredBreakouts.slice(0, 18);
                  const filename = `radarnba-rupturas-tendencia-${dateSlug}.png`;
                  return buildTableSnapshotBlob({
                    filename,
                    categoryTag: 'RADAR DE ANOMALÍAS · RUPTURA DE TENDENCIA',
                    title: `Rupturas de Tendencia y Sostenibilidad (Últ. ${windowSize} PJ vs Base)`,
                    subtitle: `${filteredBreakouts.length} alertas activas en Tiro Exterior, Minutos/Uso y Eficiencia`,
                    entityColumnLabel: 'JUGADOR',
                    entityColumnWeight: 2.2,
                    kpis: [
                      {
                        label: 'RUPTURAS ACTIVAS',
                        value: `${filteredBreakouts.length}`,
                        sublabel: `Ventana Últ. ${windowSize} PJ`,
                        tone: 'accent',
                      },
                      {
                        label: 'SUBIDAS / BAJADAS',
                        value: `${
                          filteredBreakouts.filter((b) => b.direction === 'positive').length
                        } ↑ · ${
                          filteredBreakouts.filter((b) => b.direction !== 'positive').length
                        } ↓`,
                        tone: 'positive',
                      },
                    ],
                    columns: [
                      { key: 'axis', label: 'EJE / SEÑAL', align: 'left', widthWeight: 1.55 },
                      { key: 'base', label: 'MEDIA BASE', align: 'right', widthWeight: 0.95 },
                      { key: 'win', label: `ÚLT. ${windowSize} PJ`, align: 'right', widthWeight: 1.0 },
                      { key: 'delta', label: 'CAMBIO', align: 'right', widthWeight: 1.1 },
                      { key: 'z', label: 'Z-SCORE', align: 'right', widthWeight: 0.9 },
                    ],
                    rows: topRows.map((b, idx) => ({
                      rank: idx + 1,
                      teamAbbr: b.teamAbbr,
                      entityName: b.playerName,
                      entitySubtext: `${b.position} · ${b.sustainabilityLabel}`,
                      cells: {
                        axis: {
                          text: b.badgeLabel,
                          subtext: b.metricLabel,
                          tone: b.direction === 'positive' ? 'positive' : 'negative',
                        },
                        base: { text: `${b.baselineAvg.toFixed(b.decimals)}${b.unit}` },
                        win: {
                          text: `${b.windowAvg.toFixed(b.decimals)}${b.unit}`,
                          tone: b.direction === 'positive' ? 'positive' : 'negative',
                        },
                        delta: {
                          text: `${formatSigned(b.absDelta, b.decimals)}${b.unit}`,
                          subtext: `${formatSigned(b.pctDelta, 0)}%`,
                          tone: b.direction === 'positive' ? 'positive' : 'negative',
                        },
                        z: { text: `${formatSigned(b.zScore, 2)}σ`, tone: 'accent' },
                      },
                    })),
                    footerNote: `Mostrando top ${topRows.length} de ${filteredBreakouts.length} rupturas de tendencia`,
                  });
                }}
              />
            </div>
          </div>
        </div>

        {/* 3-Column Interactive Axis Summary Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg overflow-hidden divide-y md:divide-y-0 md:divide-x divide-[#1E293B]">
          {axisCardsSummary.map((ax) => {
            const isSelected = breakoutAxisFilter === ax.id;
            const top = ax.topAlert;
            return (
              <div
                key={ax.id}
                onClick={() =>
                  setBreakoutAxisFilter((prev) =>
                    prev === ax.id ? 'all' : ax.id
                  )
                }
                className={`p-3.5 sm:p-4 cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-[#182338]'
                    : 'hover:bg-[#182338]/75 active:bg-[#182338]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`text-xs font-semibold truncate ${
                        isSelected ? 'text-orange-300' : 'text-slate-100'
                      }`}
                    >
                      {experienceMode === 'simple'
                        ? ax.titleSimple
                        : ax.titleAdvanced}
                    </span>
                    <MetricInfoTooltip helpKey={ax.helpKey} align="left" />
                  </div>
                  <div className="font-mono tabular-nums text-xs shrink-0">
                    <span className="text-emerald-400 font-semibold">
                      ▲ {ax.pos}
                    </span>
                    <span className="mx-1 text-slate-600">/</span>
                    <span className="text-rose-400 font-semibold">
                      ▼ {ax.neg}
                    </span>
                  </div>
                </div>

                <p className="mt-0.5 text-[11px] text-slate-400 truncate">
                  {experienceMode === 'simple'
                    ? ax.subtitleSimple
                    : ax.subtitleAdvanced}
                </p>

                {top ? (
                  <div className="mt-2.5 pt-2.5 border-t border-[#1E293B]/80 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <PlayerAvatar
                        playerId={top.playerId}
                        name={top.playerName}
                        teamAbbr={top.teamAbbr}
                        showTeamBadge
                        size="xs"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-100 truncate">
                          {top.playerName}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {top.badgeLabel}
                        </p>
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div
                        className={`text-xs font-semibold ${
                          top.direction === 'positive'
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {top.direction === 'positive' ? '▲ ' : '▼ '}
                        {top.windowAvg.toFixed(top.decimals)}
                        {top.unit === '%' ? '%' : ''}
                      </div>
                      <div className="text-[10.5px] text-slate-400">
                        Base {top.baselineAvg.toFixed(top.decimals)}
                        {top.unit === '%' ? '%' : ''}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2.5 pt-2.5 border-t border-[#1E293B]/80 text-[11px] text-slate-500">
                    Sin alertas activas en este eje con el filtro actual.
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* Breakout Alerts Data Grid */}
        <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
          {filteredBreakouts.length === 0 ? (
            <div className="py-10 px-6 text-center">
              <p className="text-sm font-medium text-slate-200">
                No hay rupturas de tendencia para la combinación de filtros seleccionada.
              </p>
              <p className="mt-1 text-xs text-slate-400 max-w-md mx-auto">
                Prueba a mostrar todos los ejes o selecciona la sensibilidad
                &ldquo;Amplio (Ver más)&rdquo; para detectar giros incipientes.
              </p>
              <button
                type="button"
                onClick={() => {
                  setBreakoutAxisFilter('all');
                  setDirectionFilter('all');
                  setOnlyWithActiveStreak(false);
                  setQuery('');
                  setUnifiedFilters(DEFAULT_UNIFIED_FILTERS);
                  onResetThresholds();
                }}
                className="mt-3.5 px-3.5 py-1.5 text-xs font-semibold bg-orange-500 text-slate-950 rounded-lg hover:bg-orange-400 transition-colors whitespace-nowrap shrink-0"
              >
                Restablecer filtros recomendados
              </button>
            </div>
          ) : (
            <>
              {/* Mobile Paginated Cards (< md) */}
              <div ref={breakoutsMobilePagination.containerRef} className="md:hidden">
              <div className="divide-y divide-[#1E293B]">
                {breakoutsMobilePagination.pageItems.map((b) => {
                  const wKey = `player:${b.playerId}`;
                  const watched = watchlistIds.has(wKey);
                  const isPos = b.direction === 'positive';

                  return (
                    <div
                      key={b.id}
                      onClick={() => onInspectEntity('player', b.playerId)}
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
                            playerId={b.playerId}
                            name={b.playerName}
                            teamAbbr={b.teamAbbr}
                            showTeamBadge
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-slate-100 truncate">
                              {b.playerName}
                            </div>
                            <div className="text-xs text-slate-400 truncate">
                              {b.teamAbbr} · {b.position} · {b.axisLabel}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div
                            className={`text-xs font-semibold ${
                              isPos ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {isPos ? '▲ ' : '▼ '}
                            {b.badgeLabel}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-400">
                            {formatSigned(
                              b.absDelta,
                              b.decimals,
                              b.unit === '%' ? ' pp' : b.unit
                            )}{' '}
                            · Z {formatSigned(b.zScore, 1, 'σ')}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 bg-[#0B1120]/70 border border-[#1E293B]/80 rounded-lg px-2.5 py-2">
                        <CompactWindowStrip
                          windows={b.windows}
                          activeWindow={windowSize}
                          decimals={b.decimals}
                          suffix={b.unit === '%' ? '%' : ''}
                        />
                        <div className="w-20 shrink-0 space-y-1">
                          <DivergenceMeterBar
                            pctDelta={b.pctDelta}
                            zScore={b.zScore}
                            isPositive={isPos}
                          />
                          <div className="text-[10px] font-mono tabular-nums text-right text-slate-400">
                            {b.sampleGames} vs {b.baselineGames} PJ
                          </div>
                        </div>
                      </div>

                      <div className="text-xs leading-relaxed">
                        <p className="text-slate-300">
                          <span className="font-medium text-slate-100">
                            {experienceMode === 'simple'
                              ? b.headlineSimple
                              : b.headlineAdvanced}
                            :
                          </span>{' '}
                          <span className="text-slate-400">
                            {experienceMode === 'simple'
                              ? b.detailSimple
                              : b.secondaryLabel}
                          </span>
                        </p>
                        {b.activeStreakLabel && b.activeStreakCount > 0 && (
                          <p className="mt-1 text-[11px] font-mono tabular-nums text-orange-300">
                            Racha activa: {b.activeStreakCount} PJ ·{' '}
                            {b.activeStreakLabel}
                          </p>
                        )}
                      </div>

                      {(onOpenInDuel || onOpenTradeMachine) && (
                        <PlayerQuickActions
                          playerId={b.playerId}
                          playerName={b.playerName}
                          teamAbbr={b.teamAbbr}
                          onOpenInDuel={onOpenInDuel}
                          onOpenTradeMachine={onOpenTradeMachine}
                          variant="mobile"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
              <MobilePaginationBar
                page={breakoutsMobilePagination.page}
                totalPages={breakoutsMobilePagination.totalPages}
                totalItems={breakoutsMobilePagination.totalItems}
                startIdx={breakoutsMobilePagination.startIdx}
                endIdx={breakoutsMobilePagination.endIdx}
                onPageChange={breakoutsMobilePagination.setPage}
                entityLabel="rupturas"
              />
              </div>

              {/* Desktop Table (md+) */}
              <div
                ref={breakoutsScrollRef}
                className="hidden md:block overflow-auto max-h-[66vh]"
              >
                <table className="w-full text-left border-collapse">
                  <thead className={STICKY_THEAD_CLASS}>
                    <tr className="border-b border-[#1E293B] text-xs text-slate-400">
                      <SortableTh
                        label="Seg."
                        align="left"
                        compact
                        active={breakoutSortField === 'watched'}
                        asc={breakoutSortAsc}
                        onSort={() => handleBreakoutSort('watched')}
                        className="py-3 pl-4 pr-2 w-10"
                      />
                      <SortableTh
                        label="Jugador"
                        align="left"
                        active={breakoutSortField === 'playerName'}
                        asc={breakoutSortAsc}
                        onSort={() => handleBreakoutSort('playerName')}
                        className="py-3 px-3"
                      />
                      <SortableTh
                        label="Eje y alerta de ruptura"
                        helpKey="trendBreakouts"
                        align="left"
                        active={breakoutSortField === 'axisAlert'}
                        asc={breakoutSortAsc}
                        onSort={() => handleBreakoutSort('axisAlert')}
                        className="py-3 px-3"
                      />
                      <SortableTh
                        label="Progresión Temp · 10P · 5P · 3P"
                        helpKey="multiWindowCompare"
                        align="left"
                        active={breakoutSortField === 'windowAvg'}
                        asc={breakoutSortAsc}
                        onSort={() => handleBreakoutSort('windowAvg')}
                        className="py-3 px-3"
                      />
                      <SortableTh
                        label={`Salto (Últ. ${windowSize} PJ)`}
                        helpKey="pctDelta"
                        align="right"
                        active={breakoutSortField === 'absDelta'}
                        asc={breakoutSortAsc}
                        onSort={() => handleBreakoutSort('absDelta')}
                        className="py-3 px-3"
                      />
                      <SortableTh
                        label={
                          experienceMode === 'simple'
                            ? 'Intensidad'
                            : 'Índice Ruptura'
                        }
                        helpKey="zScore"
                        align="right"
                        active={breakoutSortField === 'breakoutScore'}
                        asc={breakoutSortAsc}
                        onSort={() => handleBreakoutSort('breakoutScore')}
                        className="py-3 px-3"
                      />
                      <SortableTh
                        label={
                          experienceMode === 'simple'
                            ? 'Lectura clara y racha'
                            : 'Desglose técnico y sostenibilidad'
                        }
                        align="left"
                        active={breakoutSortField === 'streakRead'}
                        asc={breakoutSortAsc}
                        onSort={() => handleBreakoutSort('streakRead')}
                        className="py-3 pl-3 pr-4 min-w-[250px]"
                      />
                    </tr>
                  </thead>
                  <tbody ref={breakoutsTbodyRef} className="divide-y divide-[#1E293B] text-sm">
                    {breakoutsVirtual.topSpacerPx > 0 && (
                      <tr aria-hidden="true" className="border-0 pointer-events-none">
                        <td
                          colSpan={7}
                          className="p-0 border-0"
                          style={{ height: `${breakoutsVirtual.topSpacerPx}px` }}
                        />
                      </tr>
                    )}
                    {desktopVisibleBreakouts.map((b) => {
                      const wKey = `player:${b.playerId}`;
                      const watched = watchlistIds.has(wKey);
                      const isPos = b.direction === 'positive';

                      return (
                        <tr
                          key={b.id}
                          data-virtual-row="true"
                          onClick={() => onInspectEntity('player', b.playerId)}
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
                                  watched
                                    ? 'fill-orange-400 text-orange-400'
                                    : ''
                                }`}
                              />
                            </button>
                          </td>

                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2.5">
                              <PlayerAvatar
                                playerId={b.playerId}
                                name={b.playerName}
                                teamAbbr={b.teamAbbr}
                                showTeamBadge
                                size="sm"
                              />
                              <div>
                                <div className="font-medium text-slate-100 whitespace-nowrap">
                                  {b.playerName}
                                </div>
                                <div className="text-xs text-slate-400 whitespace-nowrap">
                                  {b.teamAbbr} · {b.position} · Base{' '}
                                  {b.baselineGames} PJ
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <span
                                className={`font-semibold text-xs ${
                                  isPos ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                {isPos ? '▲' : '▼'} {b.badgeLabel}
                              </span>
                              <MetricInfoTooltip
                                helpKey={b.metricKey}
                                fallbackTitle={b.metricLabel}
                                align="left"
                                iconClassName="w-3 h-3"
                              />
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              {b.axisLabel} · {b.metricLabel}
                            </div>
                          </td>

                          <td className="py-2.5 px-3">
                            <CompactWindowStrip
                              windows={b.windows}
                              activeWindow={windowSize}
                              decimals={b.decimals}
                              suffix={b.unit === '%' ? '%' : ''}
                            />
                          </td>

                          <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            <div
                              className={`font-semibold ${
                                isPos ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {isPos ? '▲ ' : '▼ '}
                              {formatSigned(
                                b.absDelta,
                                b.decimals,
                                b.unit === '%' ? ' pp' : b.unit
                              )}
                            </div>
                            <div className="w-24 ml-auto mt-1">
                              <DivergenceMeterBar
                                pctDelta={b.pctDelta}
                                zScore={b.zScore}
                                isPositive={isPos}
                              />
                            </div>
                          </td>

                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div
                              className={`font-mono tabular-nums font-semibold ${
                                b.severity === 'extreme'
                                  ? 'text-orange-400'
                                  : 'text-slate-100'
                              }`}
                            >
                              {experienceMode === 'simple'
                                ? b.severity === 'extreme'
                                  ? 'Ruptura fuerte'
                                  : b.severity === 'high'
                                  ? 'Cambio claro'
                                  : 'Giro notable'
                                : `${formatSigned(b.zScore, 2, 'σ')}`}
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-slate-400">
                              {formatSigned(b.pctDelta, 0, '%')} vs base
                            </div>
                          </td>

                          <td className="py-2.5 pl-3 pr-4 max-w-md">
                            <BreakdownDetailCell
                              entityName={`${b.playerName} (${b.teamAbbr})`}
                              badgeLabel={`${isPos ? '▲' : '▼'} ${b.badgeLabel} · ${b.metricLabel}`}
                              badgeTone={isPos ? 'positive' : 'negative'}
                              diagnosisLabel={b.sustainabilityLabel}
                              diagnosisTone={b.sustainabilityTone}
                              headline={
                                experienceMode === 'simple'
                                  ? b.headlineSimple
                                  : b.headlineAdvanced
                              }
                              detailText={
                                experienceMode === 'simple'
                                  ? b.detailSimple
                                  : b.detailAdvanced
                              }
                              secondaryText={b.secondaryLabel}
                              windowsSummary={`Temp ${b.windows.season.toFixed(
                                b.decimals
                              )}${b.unit === '%' ? '%' : ''} · 10P ${b.windows.l10.toFixed(
                                b.decimals
                              )}${b.unit === '%' ? '%' : ''} · 5P ${b.windows.l5.toFixed(
                                b.decimals
                              )}${b.unit === '%' ? '%' : ''} · 3P ${b.windows.l3.toFixed(
                                b.decimals
                              )}${b.unit === '%' ? '%' : ''}`}
                              streakText={
                                b.activeStreakLabel && b.activeStreakCount > 0
                                  ? `Racha activa: ${b.activeStreakCount} PJ · ${b.activeStreakLabel}`
                                  : null
                              }
                            >
                              {experienceMode === 'simple' ? (
                                <>
                                  <div className="text-xs font-medium text-slate-100 truncate">
                                    {b.headlineSimple}
                                  </div>
                                  <div className="text-xs text-slate-400 line-clamp-1 mt-0.5">
                                    {b.detailSimple}
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div
                                    className={`text-xs font-medium truncate ${
                                      b.sustainabilityTone === 'solid'
                                        ? 'text-emerald-400'
                                        : b.sustainabilityTone === 'warning'
                                        ? 'text-amber-400'
                                        : 'text-rose-400'
                                    }`}
                                  >
                                    {b.sustainabilityTone === 'warning'
                                      ? '◆ '
                                      : ''}
                                    {b.sustainabilityLabel}
                                  </div>
                                  <div className="text-xs font-mono tabular-nums text-slate-400 line-clamp-1 mt-0.5">
                                    {b.secondaryLabel}
                                  </div>
                                </>
                              )}
                              {b.activeStreakLabel && b.activeStreakCount > 0 && (
                                <div className="text-[11px] font-mono tabular-nums text-orange-300 mt-0.5 truncate">
                                  Racha activa: {b.activeStreakCount} PJ ·{' '}
                                  {b.activeStreakLabel}
                                </div>
                              )}
                            </BreakdownDetailCell>
                          </td>
                        </tr>
                      );
                    })}
                    {breakoutsVirtual.bottomSpacerPx > 0 && (
                      <tr aria-hidden="true" className="border-0 pointer-events-none">
                        <td
                          colSpan={7}
                          className="p-0 border-0"
                          style={{ height: `${breakoutsVirtual.bottomSpacerPx}px` }}
                        />
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </section>

      {/* BLOCK 02: Explorador Completo de Desviaciones (Solo jugadores) */}
      <section className="space-y-3">
        <div className="space-y-2.5">
          {/* Row 1: Editorial Title */}
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono tabular-nums text-xs sm:text-sm font-semibold text-orange-400 shrink-0">
              02.
            </span>
            <Users className="w-4 h-4 text-orange-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-semibold text-slate-100 truncate">
              Explorador Completo de Desviaciones (Solo jugadores)
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
              ·{' '}
              {playerReferenceMode === 'vs_self'
                ? playerSignals.length
                : playerReferenceMode === 'vs_nba'
                ? playerVsNbaRows.length
                : playerFormRows.length}
            </span>
            <MetricInfoTooltip
              helpKey={
                playerReferenceMode === 'vs_self'
                  ? 'zScore'
                  : playerReferenceMode === 'vs_nba'
                  ? 'vsNbaComposite'
                  : 'formIndex'
              }
              align="left"
            />
          </div>

          {/* Row 2: Coherent Selectors BELOW Title (Estado de Forma | Vs su Media Habitual | Vs Media NBA + Category/Metric + Export) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 max-w-full">
              <div
                role="tablist"
                aria-label="Referencia de comparación jugadores"
                className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={playerReferenceMode === 'form'}
                  onClick={() => setPlayerReferenceMode('form')}
                  className={`min-h-[30px] inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    playerReferenceMode === 'form'
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  <Flame className="w-3.5 h-3.5 shrink-0" />
                  <span>Estado de Forma</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={playerReferenceMode === 'vs_self'}
                  onClick={() => setPlayerReferenceMode('vs_self')}
                  className={`min-h-[30px] inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    playerReferenceMode === 'vs_self'
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  <Activity className="w-3.5 h-3.5 shrink-0" />
                  <span>Vs su Media Habitual</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={playerReferenceMode === 'vs_nba'}
                  onClick={() => setPlayerReferenceMode('vs_nba')}
                  className={`min-h-[30px] inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    playerReferenceMode === 'vs_nba'
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                  <span>Vs Media NBA</span>
                </button>
              </div>

              {playerReferenceMode === 'vs_self' ? (
                <div className="flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
                  {playerCategories.map((cat) => {
                    const active = playerCategoryFilter === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setPlayerCategoryFilter(cat.id)}
                        className={`min-h-[30px] px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-orange-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
              ) : playerReferenceMode === 'vs_nba' ? (
                <div className="flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
                  {allowedPlayerVsNbaMetrics.map((m) => {
                    const active = effectivePlayerVsNbaMetric === m.key;
                    return (
                      <button
                        key={m.key}
                        type="button"
                        title={m.label}
                        onClick={() => setPlayerVsNbaMetric(m.key)}
                        className={`min-h-[30px] px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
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
              ) : null}
            </div>

            <ExportImageButton
              disabled={
                playerReferenceMode === 'vs_self'
                  ? playerSignals.length === 0
                  : playerReferenceMode === 'vs_nba'
                  ? playerVsNbaRows.length === 0
                  : playerFormRows.length === 0
              }
              onBuildImage={async () => {
                const dateSlug = new Date().toISOString().slice(0, 10);
                if (playerReferenceMode === 'form') {
                  const topRows = playerFormRows.slice(0, 18);
                  return buildTableSnapshotBlob({
                    filename: `radarnba-radar-forma-${windowSize}pj-${dateSlug}.png`,
                    categoryTag: 'RADAR DE ANOMALÍAS · ESTADO DE FORMA',
                    title: `Estado de Forma en Jugadores (Últimos ${windowSize} PJ)`,
                    subtitle: `${playerFormRows.length} jugadores cualificados · ${resolvedFormConfig.levelWeightPct}% Nivel NBA · ${resolvedFormConfig.surgeWeightPct}% Salto Propio · ${resolvedFormConfig.consistencyWeightPct}% Regularidad`,
                    entityColumnLabel: 'JUGADOR',
                    entityColumnWeight: 2.2,
                    kpis: [
                      {
                        label: 'VENTANA ANALIZADA',
                        value: `Últ. ${windowSize} PJ`,
                        sublabel: `Corte ≥${Math.max(resolvedFormConfig.minMinutesFloor, minMinutes - 4)} MIN`,
                        tone: 'accent',
                      },
                      {
                        label: '#1 MÁS EN FORMA',
                        value: playerFormTopPlayer
                          ? playerFormTopPlayer.playerName
                          : '—',
                        sublabel: playerFormTopPlayer
                          ? `${playerFormTopPlayer.formScore.toFixed(1)}/100 · ${playerFormTopPlayer.tierLabel}`
                          : undefined,
                        tone: 'positive',
                      },
                    ],
                    columns: [
                      {
                        key: 'form',
                        label: 'ÍNDICE FORMA',
                        align: 'right',
                        widthWeight: 1.1,
                      },
                      {
                        key: 'level',
                        label: 'NIVEL NBA',
                        align: 'right',
                        widthWeight: 1.0,
                      },
                      {
                        key: 'surge',
                        label: 'SALTO PROPIO',
                        align: 'right',
                        widthWeight: 1.15,
                      },
                      {
                        key: 'cons',
                        label: 'REGULARIDAD',
                        align: 'left',
                        widthWeight: 1.2,
                      },
                    ],
                    rows: topRows.map((r, idx) => ({
                      rank: idx + 1,
                      teamAbbr: r.teamAbbr,
                      entityName: r.playerName,
                      entitySubtext: r.isUnavailable && r.unavailableReason
                        ? `${r.unavailableReason} · ${r.statLineSummary}`
                        : r.statLineSummary,
                      cells: {
                        form: {
                          text: `${r.formScore.toFixed(1)}/100`,
                          subtext: r.isUnavailable ? resolvedFormConfig.unavailableLabel : r.tierLabel,
                          tone: r.isUnavailable
                            ? 'negative'
                            : r.formScore >= resolvedFormConfig.risingMin
                            ? 'positive'
                            : r.formScore < resolvedFormConfig.steadyMin
                            ? 'negative'
                            : 'accent',
                        },
                        level: {
                          text: `${r.levelScore.toFixed(0)}/100`,
                          subtext: `P${r.nbaPct}`,
                        },
                        surge: {
                          text: `${r.surgeScore.toFixed(0)}/100`,
                          subtext: `${formatSigned(r.gmScDelta, 1)} GmSc`,
                          tone: r.gmScDelta >= 0 ? 'positive' : 'negative',
                        },
                        cons: {
                          text: `${r.consistencyScore.toFixed(0)}/100`,
                          subtext: `${r.positiveGamesCount}/${r.sampleGames} en nivel`,
                        },
                      },
                    })),
                    footerNote: `Mostrando top ${topRows.length} de ${playerFormRows.length} jugadores en forma (Últ. ${windowSize} PJ)`,
                  });
                }
                if (playerReferenceMode === 'vs_nba') {
                  const meta =
                    allowedPlayerVsNbaMetrics.find(
                      (m) => m.key === effectivePlayerVsNbaMetric
                    ) || VS_NBA_METRIC_OPTIONS[0];
                  const isComp = meta.key === 'composite';
                  const topRows = playerVsNbaRows.slice(0, 18);
                  return buildTableSnapshotBlob({
                    filename: `radarnba-anomalias-jugadores-vs-nba-${dateSlug}.png`,
                    categoryTag: 'RADAR DE ANOMALÍAS · JUGADORES VS MEDIA NBA',
                    title: `${meta.label} en Jugadores frente a Media NBA (Últ. ${windowSize} PJ)`,
                    subtitle: `${playerVsNbaRows.length} jugadores cualificados · Corte ≥${Math.max(18, minMinutes - 2)} MIN`,
                    entityColumnLabel: 'JUGADOR',
                    entityColumnWeight: 2.2,
                    columns: [
                      {
                        key: 'val',
                        label: `ÚLT. ${windowSize} PJ`,
                        align: 'right',
                        widthWeight: 1.0,
                      },
                      {
                        key: 'dist',
                        label: 'VS MEDIA NBA',
                        align: 'right',
                        widthWeight: 1.15,
                      },
                      {
                        key: 'pct',
                        label: 'NIVEL LIGA',
                        align: 'right',
                        widthWeight: 1.05,
                      },
                      {
                        key: 'ctx',
                        label: 'CONTEXTO PROPIO',
                        align: 'left',
                        widthWeight: 1.35,
                      },
                    ],
                    rows: topRows.map((r, idx) => ({
                      rank: idx + 1,
                      teamAbbr: r.teamAbbr,
                      entityName: r.playerName,
                      entitySubtext: r.statLineSummary,
                      cells: {
                        val: {
                          text: isComp
                            ? `${formatSigned(r.windowAvg, 2)}σ`
                            : `${r.windowAvg.toFixed(meta.decimals)}${
                                meta.unit === '%' ? '%' : ''
                              }`,
                          tone: r.direction === 'positive' ? 'positive' : 'negative',
                        },
                        dist: {
                          text: isComp
                            ? `${formatSigned(r.zVsNba, 2)}σ`
                            : `${formatSigned(r.absDiffVsNba, 1)} vs NBA`,
                          subtext: isComp
                            ? 'Media 0.00σ'
                            : `NBA ${r.nbaMean.toFixed(1)}`,
                          tone: r.direction === 'positive' ? 'positive' : 'negative',
                        },
                        pct: {
                          text: r.tierLabel,
                          subtext: `P${r.nbaPct}`,
                          tone: r.direction === 'positive' ? 'positive' : 'negative',
                        },
                        ctx: {
                          text: r.stabilityLabel,
                          subtext: `Propia ${
                            isComp
                              ? `${formatSigned(r.seasonAvg, 2)}σ`
                              : `${r.seasonAvg.toFixed(meta.decimals)}${
                                  meta.unit === '%' ? '%' : ''
                                }`
                          }`,
                        },
                      },
                    })),
                    footerNote: `Mostrando top ${topRows.length} de ${playerVsNbaRows.length} jugadores frente a media NBA`,
                  });
                }

                const topRows = playerSignals.slice(0, 18);
                const filename = `radarnba-anomalias-jugadores-${dateSlug}.png`;
                return buildTableSnapshotBlob({
                  filename,
                  categoryTag: 'RADAR DE ANOMALÍAS · JUGADORES',
                  title: `Desviaciones en Jugadores vs Media Habitual (Últ. ${windowSize} PJ)`,
                  subtitle: `${playerSignals.length} anomalías detectadas frente a media base`,
                  entityColumnLabel: 'JUGADOR',
                  entityColumnWeight: 2.2,
                  columns: [
                    { key: 'metric', label: 'MÉTRICA', align: 'left', widthWeight: 1.5 },
                    { key: 'base', label: 'HABITUAL', align: 'right', widthWeight: 0.95 },
                    { key: 'win', label: `ÚLT. ${windowSize} PJ`, align: 'right', widthWeight: 1.0 },
                    { key: 'delta', label: 'VARIACIÓN', align: 'right', widthWeight: 1.1 },
                    { key: 'z', label: 'Z-SCORE', align: 'right', widthWeight: 0.95 },
                  ],
                  rows: topRows.map((sig, idx) => {
                    const pos = isAnomalyPositive(sig);
                    return {
                      rank: idx + 1,
                      teamAbbr: sig.teamAbbr,
                      entityName: sig.entityName,
                      entitySubtext: sig.subtitle,
                      cells: {
                        metric: {
                          text: plainMetricName(sig.metricKey, sig.metricLabel),
                          tone: pos ? 'positive' : 'negative',
                        },
                        base: { text: `${sig.baselineAvg.toFixed(1)}${sig.unit}` },
                        win: {
                          text: `${sig.windowAvg.toFixed(1)}${sig.unit}`,
                          tone: pos ? 'positive' : 'negative',
                        },
                        delta: {
                          text: `${formatSigned(sig.pctDelta, 1)}%`,
                          subtext: `${formatSigned(sig.absDelta, 1)}${sig.unit}`,
                          tone: pos ? 'positive' : 'negative',
                        },
                        z: { text: `${formatSigned(sig.zScore, 2)}σ`, tone: 'accent' },
                      },
                    };
                  }),
                  footerNote: `Mostrando top ${topRows.length} de ${playerSignals.length} desviaciones estadísticas`,
                });
              }}
            />
          </div>
        </div>

        {playerReferenceMode === 'form' ? (
          <Suspense
            fallback={
              <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-6 text-xs text-slate-400">
                Cargando Índice de Forma...
              </div>
            }
          >
            <PlayerFormIndexTable
              rows={playerFormRows}
              windowSize={windowSize}
              minMinutes={minMinutes}
              formConfig={resolvedFormConfig}
              experienceMode={experienceMode}
              watchlistIds={watchlistIds}
              activeStreaksByPlayerId={activeStreaksByPlayerId}
              onToggleWatchlist={onToggleWatchlist}
              onInspectEntity={onInspectEntity}
              onOpenInDuel={onOpenInDuel}
              onOpenTradeMachine={onOpenTradeMachine}
              includeUnavailable={includeUnavailableForm}
              onToggleIncludeUnavailable={setIncludeUnavailableForm}
              excludedUnavailableCount={playerFormExcludedCount}
              onResetFilters={() => {
                setDirectionFilter('all');
                setIncludeUnavailableForm(false);
                setOnlyWithActiveStreak(false);
                setQuery('');
                setUnifiedFilters(DEFAULT_UNIFIED_FILTERS);
                onResetThresholds();
              }}
            />
          </Suspense>
        ) : (
          <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
            {playerReferenceMode === 'vs_self' ? (
              <AnomalyBlockTable
                rows={playerSignals}
                benchmarks={benchmarks}
                experienceMode={experienceMode}
                windowSize={windowSize}
                watchlistIds={watchlistIds}
                onToggleWatchlist={onToggleWatchlist}
                onInspectEntity={onInspectEntity}
                onOpenInDuel={onOpenInDuel}
                onOpenTradeMachine={onOpenTradeMachine}
                subjectColumnLabel="Jugador"
                emptyTitle="Sin cambios llamativos en jugadores para el filtro actual."
                emptySubtitle='Elige el modo rápido "Amplio (Ver más)" en la barra superior para detectar tendencias más suaves.'
                onResetThresholds={() => {
                  setDirectionFilter('all');
                  setPlayerCategoryFilter('all');
                  setOnlyWithActiveStreak(false);
                  setQuery('');
                  setUnifiedFilters(DEFAULT_UNIFIED_FILTERS);
                  onResetThresholds();
                }}
              />
            ) : (
              <PlayerVsNbaExplorerTable
                rows={playerVsNbaRows}
                metricKey={effectivePlayerVsNbaMetric}
                windowSize={windowSize}
                experienceMode={experienceMode}
                watchlistIds={watchlistIds}
                activeStreaksByPlayerId={activeStreaksByPlayerId}
                onToggleWatchlist={onToggleWatchlist}
                onInspectEntity={onInspectEntity}
                onResetFilters={() => {
                  setDirectionFilter('all');
                  setPlayerVsNbaMetric('composite');
                  setOnlyWithActiveStreak(false);
                  setQuery('');
                  setUnifiedFilters(DEFAULT_UNIFIED_FILTERS);
                  onResetThresholds();
                }}
              />
            )}
          </div>
        )}
      </section>

      {/* BLOCK 03: Explorador Completo de Desviaciones (Solo equipos) */}
      <section className="space-y-3">
        <div className="space-y-2.5">
          {/* Row 1: Editorial Title */}
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono tabular-nums text-xs sm:text-sm font-semibold text-orange-400 shrink-0">
              03.
            </span>
            <Shield className="w-4 h-4 text-orange-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-semibold text-slate-100 truncate">
              Explorador Completo de Desviaciones (Solo equipos)
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
              ·{' '}
              {teamReferenceMode === 'vs_self'
                ? teamSignals.length
                : teamVsNbaRows.length}
            </span>
            <MetricInfoTooltip
              helpKey={
                teamReferenceMode === 'vs_self' ? 'netRtg' : 'vsNbaComposite'
              }
              align="left"
            />
          </div>

          {/* Row 2: Coherent Selectors BELOW Title (Vs su Media Habitual | Vs Media NBA + Metrics + Export) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 max-w-full">
              <div
                role="tablist"
                aria-label="Referencia de comparación equipos"
                className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={teamReferenceMode === 'vs_self'}
                  onClick={() => setTeamReferenceMode('vs_self')}
                  className={`min-h-[30px] inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    teamReferenceMode === 'vs_self'
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  <Activity className="w-3.5 h-3.5 shrink-0" />
                  <span>Vs su Media Habitual</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={teamReferenceMode === 'vs_nba'}
                  onClick={() => setTeamReferenceMode('vs_nba')}
                  className={`min-h-[30px] inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    teamReferenceMode === 'vs_nba'
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                  <span>Vs Media NBA</span>
                </button>
              </div>

              {teamReferenceMode === 'vs_self' ? (
                <div className="flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
                  {teamCategories.map((cat) => {
                    const active = teamMetricFilter === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setTeamMetricFilter(cat.id)}
                        className={`min-h-[30px] px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-orange-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
                  {allowedTeamVsNbaMetrics.map((m) => {
                    const active = effectiveTeamVsNbaMetric === m.key;
                    return (
                      <button
                        key={m.key}
                        type="button"
                        title={m.label}
                        onClick={() => setTeamVsNbaMetric(m.key)}
                        className={`min-h-[30px] px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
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
              )}
            </div>

            <ExportImageButton
              disabled={
                teamReferenceMode === 'vs_self'
                  ? teamSignals.length === 0
                  : teamVsNbaRows.length === 0
              }
              onBuildImage={async () => {
                const dateSlug = new Date().toISOString().slice(0, 10);
                if (teamReferenceMode === 'vs_nba') {
                  const meta =
                    allowedTeamVsNbaMetrics.find(
                      (m) => m.key === effectiveTeamVsNbaMetric
                    ) || TEAM_VS_NBA_METRIC_OPTIONS[0];
                  const isComp = meta.key === 'composite';
                  const topRows = teamVsNbaRows.slice(0, 18);
                  return buildTableSnapshotBlob({
                    filename: `radarnba-anomalias-equipos-vs-nba-${dateSlug}.png`,
                    categoryTag: 'RADAR DE ANOMALÍAS · EQUIPOS VS MEDIA NBA',
                    title: `${meta.label} en Equipos frente a Media NBA (Últ. ${windowSize} PJ)`,
                    subtitle: `${teamVsNbaRows.length} franquicias analizadas frente al promedio de la liga`,
                    entityColumnLabel: 'FRANQUICIA',
                    entityColumnWeight: 2.2,
                    columns: [
                      {
                        key: 'val',
                        label: `ÚLT. ${windowSize} PJ`,
                        align: 'right',
                        widthWeight: 1.0,
                      },
                      {
                        key: 'dist',
                        label: 'VS MEDIA NBA',
                        align: 'right',
                        widthWeight: 1.15,
                      },
                      {
                        key: 'pct',
                        label: 'NIVEL LIGA',
                        align: 'right',
                        widthWeight: 1.05,
                      },
                      {
                        key: 'ctx',
                        label: 'CONTEXTO PROPIO',
                        align: 'left',
                        widthWeight: 1.35,
                      },
                    ],
                    rows: topRows.map((r, idx) => ({
                      rank: idx + 1,
                      teamAbbr: r.teamAbbr,
                      entityName: r.teamName,
                      entitySubtext: `${r.recordLabel} · Últ. ${r.sampleGames}P: ${r.recentRecordLabel}`,
                      cells: {
                        val: {
                          text: isComp
                            ? `${formatSigned(r.windowAvg, 2)}σ`
                            : `${meta.signed ? formatSigned(r.windowAvg, 1) : r.windowAvg.toFixed(1)}${meta.unit}`,
                          tone: r.direction === 'positive' ? 'positive' : 'negative',
                        },
                        dist: {
                          text: isComp
                            ? `${formatSigned(r.zVsNba, 2)}σ`
                            : `${formatSigned(r.absDiffVsNba, 1)} vs NBA`,
                          subtext: isComp
                            ? 'Media 0.00σ'
                            : `NBA ${r.nbaMean.toFixed(1)}`,
                          tone: r.direction === 'positive' ? 'positive' : 'negative',
                        },
                        pct: {
                          text: r.tierLabel,
                          subtext: `P${r.nbaPct}`,
                          tone: r.direction === 'positive' ? 'positive' : 'negative',
                        },
                        ctx: {
                          text: r.stabilityLabel,
                          subtext: `Propia ${
                            isComp
                              ? `${formatSigned(r.seasonAvg, 2)}σ`
                              : `${meta.signed ? formatSigned(r.seasonAvg, 1) : r.seasonAvg.toFixed(1)}`
                          }`,
                        },
                      },
                    })),
                    footerNote: `Mostrando top ${topRows.length} de ${teamVsNbaRows.length} franquicias frente a media NBA`,
                  });
                }

                const topRows = teamSignals.slice(0, 18);
                return buildTableSnapshotBlob({
                  filename: `radarnba-anomalias-equipos-${dateSlug}.png`,
                  categoryTag: 'RADAR DE ANOMALÍAS · EQUIPOS',
                  title: `Desviaciones en Equipos vs Media Habitual (Últ. ${windowSize} PJ)`,
                  subtitle: `${teamSignals.length} anomalías colectivas detectadas frente a media base`,
                  entityColumnLabel: 'FRANQUICIA',
                  entityColumnWeight: 2.2,
                  columns: [
                    { key: 'metric', label: 'MÉTRICA', align: 'left', widthWeight: 1.5 },
                    { key: 'base', label: 'HABITUAL', align: 'right', widthWeight: 0.95 },
                    { key: 'win', label: `ÚLT. ${windowSize} PJ`, align: 'right', widthWeight: 1.0 },
                    { key: 'delta', label: 'VARIACIÓN', align: 'right', widthWeight: 1.1 },
                    { key: 'z', label: 'Z-SCORE', align: 'right', widthWeight: 0.95 },
                  ],
                  rows: topRows.map((sig, idx) => {
                    const pos = isAnomalyPositive(sig);
                    return {
                      rank: idx + 1,
                      teamAbbr: sig.teamAbbr,
                      entityName: sig.entityName,
                      entitySubtext: sig.subtitle,
                      cells: {
                        metric: {
                          text: plainMetricName(sig.metricKey, sig.metricLabel),
                          tone: pos ? 'positive' : 'negative',
                        },
                        base: { text: `${sig.baselineAvg.toFixed(1)}${sig.unit}` },
                        win: {
                          text: `${sig.windowAvg.toFixed(1)}${sig.unit}`,
                          tone: pos ? 'positive' : 'negative',
                        },
                        delta: {
                          text: `${formatSigned(sig.pctDelta, 1)}%`,
                          subtext: `${formatSigned(sig.absDelta, 1)}${sig.unit}`,
                          tone: pos ? 'positive' : 'negative',
                        },
                        z: { text: `${formatSigned(sig.zScore, 2)}σ`, tone: 'accent' },
                      },
                    };
                  }),
                  footerNote: `Mostrando top ${topRows.length} de ${teamSignals.length} desviaciones colectivas`,
                });
              }}
            />
          </div>
        </div>

        <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
          {teamReferenceMode === 'vs_self' ? (
            <AnomalyBlockTable
              rows={teamSignals}
              benchmarks={benchmarks}
              experienceMode={experienceMode}
              windowSize={windowSize}
              watchlistIds={watchlistIds}
              onToggleWatchlist={onToggleWatchlist}
              onInspectEntity={onInspectEntity}
              subjectColumnLabel="Franquicia"
              emptyTitle="Sin cambios bruscos en equipos con el filtro actual."
              emptySubtitle='Prueba el botón rápido "Amplio (Ver más)" arriba o selecciona la muestra "Continuo" para contar con más partidos.'
              onResetThresholds={() => {
                setDirectionFilter('all');
                setTeamMetricFilter('all');
                setOnlyWithActiveStreak(false);
                setQuery('');
                setUnifiedFilters(DEFAULT_UNIFIED_FILTERS);
                onResetThresholds();
              }}
            />
          ) : (
            <TeamVsNbaExplorerTable
              rows={teamVsNbaRows}
              metricKey={effectiveTeamVsNbaMetric}
              windowSize={windowSize}
              experienceMode={experienceMode}
              watchlistIds={watchlistIds}
              activeStreaksByTeamId={activeStreaksByTeamId}
              onToggleWatchlist={onToggleWatchlist}
              onInspectEntity={onInspectEntity}
              onResetFilters={() => {
                setDirectionFilter('all');
                setTeamVsNbaMetric('composite');
                setOnlyWithActiveStreak(false);
                setQuery('');
                setUnifiedFilters(DEFAULT_UNIFIED_FILTERS);
                onResetThresholds();
              }}
            />
          )}
        </div>
      </section>
    </div>
  );
}
