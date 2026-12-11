import { Star, TrendingDown, TrendingUp } from 'lucide-react';
import type { WindowSize } from '../../types/nba';
import { formatSigned } from '../../utils/numberFormatters';
import {
  ABSOLUTE_METRIC_OPTIONS,
  type AbsoluteMetricKey,
  type AbsoluteMetricMeta,
  type AbsoluteWindowExtremeRow,
  type HomeDirectionFilter,
} from '../../utils/dailySummaryAnalytics';
import { MetricInfoTooltip } from '../MetricUiHelpers';
import { MiniSparkline, PlayerAvatar } from '../NbaVisuals';

interface HomeAbsoluteExtremesSectionProps {
  absoluteMetric: AbsoluteMetricKey;
  onChangeAbsoluteMetric: (m: AbsoluteMetricKey) => void;
  allowedAbsoluteMetrics: AbsoluteMetricMeta[];
  topLeaders: AbsoluteWindowExtremeRow[];
  bottomFloors: AbsoluteWindowExtremeRow[];
  directionFilter: HomeDirectionFilter;
  onChangeDirectionFilter: (dir: HomeDirectionFilter) => void;
  windowSize: WindowSize;
  minMinutes: number;
  watchlistIds: Set<string>;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
}

export function HomeAbsoluteExtremesSection({
  absoluteMetric,
  onChangeAbsoluteMetric,
  allowedAbsoluteMetrics,
  topLeaders,
  bottomFloors,
  directionFilter,
  onChangeDirectionFilter,
  windowSize,
  minMinutes,
  watchlistIds,
  onToggleWatchlist,
  onInspectEntity,
}: HomeAbsoluteExtremesSectionProps) {
  const activeMetricMeta =
    allowedAbsoluteMetrics.find((m) => m.key === absoluteMetric) ||
    ABSOLUTE_METRIC_OPTIONS[0];

  const basicMetrics = allowedAbsoluteMetrics.filter((m) => !m.isAdvanced);
  const advancedMetrics = allowedAbsoluteMetrics.filter((m) => m.isAdvanced);

  const leadersLimit = directionFilter === 'positive' ? 10 : 6;
  const floorsLimit = directionFilter === 'negative' ? 10 : 6;
  const visibleLeaders = topLeaders.slice(0, leadersLimit);
  const visibleFloors = bottomFloors.slice(0, floorsLimit);

  const showLeadersColumn = directionFilter !== 'negative';
  const showFloorsColumn = directionFilter !== 'positive';
  const isTwoColExtremes = showLeadersColumn && showFloorsColumn;

  const formatMetricNumber = (val: number) => {
    const numStr = activeMetricMeta.signed
      ? formatSigned(val, activeMetricMeta.decimals)
      : val.toFixed(activeMetricMeta.decimals);
    if (activeMetricMeta.unit === '%') return `${numStr}%`;
    if (activeMetricMeta.unit === 'x') return `${numStr}x`;
    return numStr;
  };

  const formatMetricDelta = (delta: number) => {
    const suffix =
      activeMetricMeta.unit === '%'
        ? ' pt'
        : activeMetricMeta.unit === 'x'
        ? 'x'
        : '';
    return formatSigned(delta, activeMetricMeta.decimals, suffix);
  };

  const renderExtremeRow = (
    row: AbsoluteWindowExtremeRow,
    idx: number,
    isLeader: boolean
  ) => {
    const wKey = `player:${row.playerId}`;
    const watched = watchlistIds.has(wKey);
    const deltaGood = row.absDeltaVsSelf >= 0;

    return (
      <div
        key={`${isLeader ? 'top' : 'bot'}-${row.playerId}`}
        onClick={() => onInspectEntity('player', row.playerId)}
        className="px-3.5 py-2.5 hover:bg-[#182338] active:bg-[#182338] cursor-pointer transition-colors flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-4 text-right text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
            {idx + 1}
          </span>
          <button
            type="button"
            aria-label="Alternar seguimiento"
            onClick={(e) => {
              e.stopPropagation();
              onToggleWatchlist(wKey);
            }}
            className="p-1 -m-1 text-slate-500 hover:text-orange-400 shrink-0"
          >
            <Star
              className={`w-3.5 h-3.5 ${
                watched ? 'fill-orange-400 text-orange-400' : ''
              }`}
            />
          </button>
          <PlayerAvatar
            playerId={row.playerId}
            name={row.playerName}
            headshotUrl={row.headshotUrl}
            teamAbbr={row.teamAbbr}
            showTeamBadge
            size="sm"
          />
          <div className="min-w-0">
            <div className="text-sm font-medium text-slate-100 truncate leading-tight">
              {row.playerName}
            </div>
            <div className="text-[11px] text-slate-400 truncate font-mono tabular-nums">
              {row.teamAbbr}
              {row.position ? ` · ${row.position}` : ''} ·{' '}
              {row.windowMinutes.toFixed(0)}m ·{' '}
              <span className="text-slate-500">{row.recentLineSummary}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden sm:block">
            <MiniSparkline
              values={row.sparkValues}
              referenceValue={row.seasonAvg}
              width={48}
              height={16}
              signedZero={Boolean(activeMetricMeta.signed)}
              positiveIsGood
              title={`Últimos ${row.sparkValues.length} PJ vs media temporada (${formatMetricNumber(
                row.seasonAvg
              )})`}
            />
          </div>
          <div className="text-right font-mono tabular-nums">
            <div
              className={`text-sm font-semibold ${
                isLeader ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatMetricNumber(row.windowAvg)}
              <span className="text-[11px] font-normal text-slate-400 ml-1">
                (base {formatMetricNumber(row.seasonAvg)})
              </span>
            </div>
            <div className="text-[11px] text-slate-400">
              <span className={deltaGood ? 'text-emerald-400' : 'text-rose-400'}>
                {deltaGood ? '▲' : '▼'} {formatMetricDelta(row.absDeltaVsSelf)}
              </span>
              <span className="text-slate-600 mx-1">·</span>
              <span>P{row.nbaPct} NBA</span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section className="space-y-3">
      {/* Section 03 Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono tabular-nums text-xs font-semibold text-orange-400 shrink-0">
            03.
          </span>
          <TrendingUp className="w-4 h-4 text-orange-400 shrink-0" />
          <h2 className="text-sm sm:text-base font-semibold text-slate-100 truncate">
            Extremos Absolutos Recientes (Últimos {windowSize} PJ)
          </h2>
          <MetricInfoTooltip helpKey={activeMetricMeta.helpKey} align="left" />
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg self-start sm:self-auto">
          <button
            type="button"
            onClick={() => onChangeDirectionFilter('balanced')}
            className={`min-h-[28px] px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
              directionFilter === 'balanced'
                ? 'bg-orange-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-[#182338]'
            }`}
          >
            + y −
          </button>
          <button
            type="button"
            onClick={() => onChangeDirectionFilter('positive')}
            className={`min-h-[28px] px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
              directionFilter === 'positive'
                ? 'bg-emerald-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-[#182338]'
            }`}
          >
            ▲ Líderes
          </button>
          <button
            type="button"
            onClick={() => onChangeDirectionFilter('negative')}
            className={`min-h-[28px] px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
              directionFilter === 'negative'
                ? 'bg-rose-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-[#182338]'
            }`}
          >
            ▼ Suelos
          </button>
        </div>
      </div>

      {/* Metric Selector Bar: Core + Expanded Advanced Metrics */}
      <div className="flex flex-wrap items-center gap-y-1.5 gap-x-1 p-1.5 bg-[#131C2E] border border-[#1E293B] rounded-lg">
        {basicMetrics.map((m) => {
          const active = absoluteMetric === m.key;
          return (
            <button
              key={m.key}
              type="button"
              title={m.label}
              onClick={() => onChangeAbsoluteMetric(m.key)}
              className={`min-h-[28px] px-2.5 py-1 text-xs font-mono tabular-nums rounded-md transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-orange-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              {m.shortLabel}
            </button>
          );
        })}

        {advancedMetrics.length > 0 && (
          <>
            <span className="h-4 w-px bg-[#1E293B] mx-1.5 hidden sm:inline-block shrink-0" />
            <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 px-1 whitespace-nowrap shrink-0">
              Avanzadas
            </span>
            {advancedMetrics.map((m) => {
              const active = absoluteMetric === m.key;
              return (
                <button
                  key={m.key}
                  type="button"
                  title={m.label}
                  onClick={() => onChangeAbsoluteMetric(m.key)}
                  className={`min-h-[28px] px-2.5 py-1 text-xs font-mono tabular-nums rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  {m.shortLabel}
                </button>
              );
            })}
          </>
        )}
      </div>

      {/* Leaders & Rotation Floors Grid */}
      <div
        className={`bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden grid grid-cols-1 ${
          isTwoColExtremes
            ? 'xl:grid-cols-2 divide-y xl:divide-y-0 xl:divide-x divide-[#1E293B]'
            : ''
        }`}
      >
        {showLeadersColumn && (
          <div className="min-w-0">
            <div className="px-3.5 py-2.5 border-b border-[#1E293B] flex items-center justify-between gap-2 bg-[#0F172A]/60">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400 truncate">
                <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                <span>▲ Líderes absolutos en {activeMetricMeta.label}</span>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
                Top {visibleLeaders.length} · Últ. {windowSize} PJ
              </span>
            </div>
            {visibleLeaders.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Sin jugadores disponibles con los filtros actuales.
              </div>
            ) : (
              <div className="divide-y divide-[#1E293B]/80">
                {visibleLeaders.map((row, idx) => renderExtremeRow(row, idx, true))}
              </div>
            )}
          </div>
        )}

        {showFloorsColumn && (
          <div className="min-w-0">
            <div className="px-3.5 py-2.5 border-b border-[#1E293B] flex items-center justify-between gap-2 bg-[#0F172A]/60">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-400 truncate">
                <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                <span>▼ Suelos de rotación en {activeMetricMeta.label}</span>
              </div>
              <span className="text-[11px] text-slate-400 truncate">
                ≥{Math.max(20, minMinutes)} MIN · {activeMetricMeta.bottomGuardLabel}
              </span>
            </div>
            {visibleFloors.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Sin titulares que cumplan el corte con los filtros actuales.
              </div>
            ) : (
              <div className="divide-y divide-[#1E293B]/80">
                {visibleFloors.map((row, idx) => renderExtremeRow(row, idx, false))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
