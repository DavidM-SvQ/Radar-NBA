import { useEffect, useMemo, useState } from 'react';
import type {
  ExperienceMode,
  NbaAdvancedBenchmarkStat,
  NbaTeamDossierAdvancedResponse,
  TeamSummary,
  WindowSize,
} from '../../types/nba';
import {
  computeTeamTakeaways,
  formatShortDate,
  formatSigned,
  mean,
} from '../../utils/analytics';
import {
  computePlainTeamTakeaways,
  type LeagueBenchmarks,
} from '../../utils/humanize';
import {
  formatMetricNumber,
  type InspectorReferenceMode,
} from '../../utils/playerInspectorAnalytics';
import {
  getKpiMeta,
  NBA_ALL_KPIS_CATALOG,
  NBA_ALL_KPIS_MAP,
  NBA_KPI_LAYERS,
  resolveKpiGameSeries,
  type InspectorKpiContext,
  type InspectorNbaKpiDef,
  type InspectorStatScale,
  type NbaKpiLayerId,
} from '../../utils/nbaInspectorAllKpis';
import { useExperienceMetrics } from '../../context/ExperienceMetricsContext';
import { NbaAggregateDistributionChart } from '../InspectorAllLayerChartHelpers';
import { MetricInfoTooltip } from '../MetricUiHelpers';

export interface TeamChartsTabProps {
  team: TeamSummary;
  experienceMode: ExperienceMode;
  benchmarks: LeagueBenchmarks;
  windowSize: WindowSize;
  statScale: InspectorStatScale;
  teamAdvancedDossier: NbaTeamDossierAdvancedResponse | null;
  chartLeagueBenchmarks: Record<string, NbaAdvancedBenchmarkStat>;
}

export default function TeamChartsTab({
  team,
  experienceMode,
  benchmarks,
  windowSize,
  statScale,
  teamAdvancedDossier,
  chartLeagueBenchmarks,
}: TeamChartsTabProps) {
  const { isMetricAllowed } = useExperienceMetrics();
  const [chartRefMode, setChartRefMode] = useState<InspectorReferenceMode>('own');
  const [tChartKpiKey, setTChartKpiKey] = useState<string>(
    experienceMode === 'simple' ? 'basic_diff' : 'adv_netRtg'
  );
  const [chartLayerId, setChartLayerId] = useState<NbaKpiLayerId>(
    experienceMode === 'simple' ? 'basic' : 'advanced'
  );
  const [hoveredChartIdx, setHoveredChartIdx] = useState<number | null>(null);

  useEffect(() => {
    setHoveredChartIdx(null);
    setChartLayerId(experienceMode === 'simple' ? 'basic' : 'advanced');
  }, [team.id]);

  useEffect(() => {
    if (experienceMode === 'simple' && tChartKpiKey === 'adv_netRtg') {
      setTChartKpiKey('basic_diff');
    }
  }, [experienceMode, tChartKpiKey]);

  const setActiveChartKpiKey = (k: string) => setTChartKpiKey(k);

  const scopedChartCatalog = useMemo<InspectorNbaKpiDef[]>(
    () =>
      NBA_ALL_KPIS_CATALOG.filter(
        (k) => (k.scope === 'both' || k.scope === 'team') && isMetricAllowed(k.key)
      ),
    [isMetricAllowed]
  );

  const chartLayerKpis = useMemo(
    () => scopedChartCatalog.filter((k) => k.layer === chartLayerId),
    [scopedChartCatalog, chartLayerId]
  );

  const activeChartKpiDef = useMemo<InspectorNbaKpiDef>(() => {
    const found = NBA_ALL_KPIS_MAP[tChartKpiKey];
    if (
      found &&
      (found.scope === 'both' || found.scope === 'team') &&
      isMetricAllowed(found.key)
    ) {
      return found;
    }
    return scopedChartCatalog[0] || NBA_ALL_KPIS_CATALOG[0];
  }, [tChartKpiKey, scopedChartCatalog, isMetricAllowed]);

  useEffect(() => {
    if (
      scopedChartCatalog.length > 0 &&
      !scopedChartCatalog.some((k) => k.layer === chartLayerId)
    ) {
      setChartLayerId(activeChartKpiDef.layer);
    }
  }, [scopedChartCatalog, chartLayerId, activeChartKpiDef.layer]);

  const activeChartKpiMeta = useMemo(
    () => getKpiMeta(activeChartKpiDef, 'per_game'),
    [activeChartKpiDef]
  );

  const activeChartSeries = useMemo(
    () => resolveKpiGameSeries(activeChartKpiDef.key, 'team'),
    [activeChartKpiDef.key]
  );

  const inspectorKpiCtx: InspectorKpiContext = useMemo(
    () => ({
      entityType: 'team',
      statScale,
      team,
      teamDossier: teamAdvancedDossier,
    }),
    [team, statScale, teamAdvancedDossier]
  );

  const chartData = useMemo(() => {
    if (!activeChartSeries?.teamGameValue || !activeChartSeries?.teamSliceValue) {
      return {
        values: [] as number[],
        base: 0,
        baseLabel: '',
        pointsMeta: [] as Array<{
          idx: number;
          dateLabel: string;
          seasonShort: string;
          isCurrentSeason: boolean;
          matchupLabel: string;
          result: 'W' | 'L';
          minutes: number;
          value: number;
          formattedValue: string;
          deltaFormatted: string;
        }>,
      };
    }
    const recentChrono = [...team.games.slice(0, 28)].reverse();
    const values = recentChrono.map((g) => activeChartSeries.teamGameValue!(g));
    const nb = chartLeagueBenchmarks[activeChartKpiDef.key];
    const ownBase = activeChartSeries.teamSliceValue(team.games);
    const base = chartRefMode === 'nba' && nb ? nb.mean : ownBase;
    const baseLabel =
      chartRefMode === 'nba' && nb
        ? `Media NBA (${formatMetricNumber(
            base,
            activeChartKpiMeta.decimals,
            activeChartKpiMeta.suffix,
            activeChartKpiMeta.signed
          )})`
        : `Su media habitual (${formatMetricNumber(
            base,
            activeChartKpiMeta.decimals,
            activeChartKpiMeta.suffix,
            activeChartKpiMeta.signed
          )})`;
    const pointsMeta = recentChrono.map((g, idx) => ({
      idx,
      dateLabel: formatShortDate(g.date),
      seasonShort: g.seasonLabel === '2026-27' ? '26/27' : '25/26',
      isCurrentSeason: g.seasonLabel === '2026-27',
      matchupLabel: `${g.isHome ? 'vs' : '@'} ${g.opponentAbbr}`,
      result: g.result,
      minutes: 48,
      value: values[idx],
      formattedValue: formatMetricNumber(
        values[idx],
        activeChartKpiMeta.decimals,
        activeChartKpiMeta.suffix,
        activeChartKpiMeta.signed
      ),
      deltaFormatted: formatMetricNumber(
        values[idx] - base,
        activeChartKpiMeta.decimals,
        activeChartKpiMeta.suffix,
        true
      ),
    }));
    return { values, base, baseLabel, pointsMeta };
  }, [
    activeChartSeries,
    team.games,
    chartLeagueBenchmarks,
    activeChartKpiDef.key,
    chartRefMode,
    activeChartKpiMeta,
  ]);

  const takeaways = useMemo(
    () =>
      experienceMode === 'simple'
        ? computePlainTeamTakeaways(team, windowSize, benchmarks)
        : computeTeamTakeaways(team, windowSize),
    [team, experienceMode, windowSize, benchmarks]
  );

  const teamSplits = useMemo(() => {
    const home = team.games.filter((g) => g.isHome);
    const away = team.games.filter((g) => !g.isHome);
    const b2b = team.games.filter((g) => g.isBackToBack);
    const rest = team.games.filter((g) => !g.isBackToBack);
    if (experienceMode === 'simple') {
      return [
        {
          label: `En Casa (${team.homeRecord})`,
          value: home.length
            ? `${formatSigned(mean(home.map((g) => g.differential)))} pts margen`
            : '—',
        },
        {
          label: `Fuera (${team.roadRecord})`,
          value: away.length
            ? `${formatSigned(mean(away.map((g) => g.differential)))} pts margen`
            : '—',
        },
        {
          label: `Con descanso (${rest.length} PJ)`,
          value: rest.length
            ? `${formatSigned(mean(rest.map((g) => g.differential)))} pts margen`
            : '—',
        },
        {
          label: `Sin descanso (${b2b.length} PJ)`,
          value: b2b.length
            ? `${formatSigned(mean(b2b.map((g) => g.differential)))} pts margen`
            : '—',
        },
      ];
    }
    return [
      {
        label: `Casa (${team.homeRecord})`,
        value: home.length
          ? `${formatSigned(mean(home.map((g) => g.netRtg)))} NetRtg`
          : '—',
      },
      {
        label: `Fuera (${team.roadRecord})`,
        value: away.length
          ? `${formatSigned(mean(away.map((g) => g.netRtg)))} NetRtg`
          : '—',
      },
      {
        label: `Descansado (${rest.length} PJ)`,
        value: rest.length
          ? `${formatSigned(mean(rest.map((g) => g.netRtg)))} NetRtg`
          : '—',
      },
      {
        label: `Back-to-Back (${b2b.length} PJ)`,
        value: b2b.length
          ? `${formatSigned(mean(b2b.map((g) => g.netRtg)))} NetRtg`
          : '—',
      },
    ];
  }, [team, experienceMode]);

  const svgW = 620;
  const svgH = 175;
  const padX = 45;
  const padY = 28;
  const vals = chartData.values;
  const minVal = vals.length ? Math.min(...vals, chartData.base) : 0;
  const maxVal = vals.length ? Math.max(...vals, chartData.base) : 10;
  const rawSpan = maxVal - minVal;
  const span = rawSpan > 0 ? rawSpan : Math.max(1, Math.abs(maxVal) * 0.2 || 2);

  const toX = (i: number) =>
    vals.length <= 1
      ? svgW / 2
      : padX + (i / (vals.length - 1)) * (svgW - padX * 2);
  const toY = (v: number) =>
    svgH - padY - ((v - minVal) / span) * (svgH - padY * 2);
  const baseLineY = toY(chartData.base);

  const seasonSegments: Array<{
    isCurrentSeason: boolean;
    pointsAttr: string;
    count: number;
  }> = [];
  for (let i = 0; i < vals.length; i++) {
    const isCurr = Boolean(chartData.pointsMeta[i]?.isCurrentSeason);
    const coord = `${toX(i)},${toY(vals[i])}`;
    const prevSeg = seasonSegments[seasonSegments.length - 1];
    if (prevSeg && prevSeg.isCurrentSeason === isCurr) {
      prevSeg.pointsAttr += ` ${coord}`;
      prevSeg.count += 1;
    } else {
      seasonSegments.push({ isCurrentSeason: isCurr, pointsAttr: coord, count: 1 });
    }
  }

  const seasonTransitions: Array<{
    x: number;
    leftLabel: string;
    rightLabel: string;
    leftCurrent: boolean;
    rightCurrent: boolean;
  }> = [];
  for (let i = 1; i < chartData.pointsMeta.length; i++) {
    const prevMeta = chartData.pointsMeta[i - 1];
    const currMeta = chartData.pointsMeta[i];
    if (prevMeta.isCurrentSeason !== currMeta.isCurrentSeason) {
      seasonTransitions.push({
        x: (toX(i - 1) + toX(i)) / 2,
        leftLabel: prevMeta.seasonShort,
        rightLabel: currMeta.seasonShort,
        leftCurrent: prevMeta.isCurrentSeason,
        rightCurrent: currMeta.isCurrentSeason,
      });
    }
  }

  const activePointMeta =
    hoveredChartIdx !== null && chartData.pointsMeta[hoveredChartIdx]
      ? chartData.pointsMeta[hoveredChartIdx]
      : chartData.pointsMeta[chartData.pointsMeta.length - 1] || null;

  return (
                <>
                  <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                          <span>
                            {!activeChartSeries
                              ? `Distribución NBA y comparativa: ${activeChartKpiDef.label}`
                              : `Evolución en sus últimos ${vals.length} partidos`}
                          </span>
                          <MetricInfoTooltip
                            helpKey={activeChartKpiDef.helpKey}
                            fallbackTitle={activeChartKpiDef.label}
                            align="left"
                          />
                        </h3>
                        <p className="text-xs text-slate-400">
                          {!activeChartSeries
                            ? 'Agregado oficial de temporada NBA.com (con media de la liga y desviación estándar)'
                            : `Línea punteada: ${chartData.baseLabel} · 25/26 | 26/27`}
                        </p>
                      </div>

                      {activeChartSeries && (
                        <div className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg">
                          <button
                            type="button"
                            onClick={() => setChartRefMode('own')}
                            className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap ${
                              chartRefMode === 'own'
                                ? 'bg-orange-500 text-slate-950 font-semibold'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            Su media
                          </button>
                          <button
                            type="button"
                            onClick={() => setChartRefMode('nba')}
                            className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap ${
                              chartRefMode === 'nba'
                                ? 'bg-orange-500 text-slate-950 font-semibold'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            Media NBA
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5 space-y-3">
                      {!activeChartSeries ? (
                        <NbaAggregateDistributionChart
                          activeKpi={activeChartKpiDef}
                          layerKpis={chartLayerKpis}
                          ctx={inspectorKpiCtx}
                          statScale={statScale}
                          leagueBenchmarks={chartLeagueBenchmarks}
                          onSelectKpiKey={(k) => {
                            setActiveChartKpiKey(k);
                            setHoveredChartIdx(null);
                          }}
                          entityName={team.name}
                        />
                      ) : vals.length > 1 ? (
                        <>
                          {activePointMeta && (
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs pb-2 border-b border-[#1E293B]">
                              <div className="flex items-center gap-1.5 text-slate-300">
                                <span
                                  className={`font-mono font-semibold ${
                                    activePointMeta.isCurrentSeason
                                      ? 'text-orange-300'
                                      : 'text-sky-300'
                                  }`}
                                >
                                  {activePointMeta.seasonShort}
                                </span>
                                <span className="text-slate-600">·</span>
                                <span className="font-mono text-slate-400">
                                  {activePointMeta.dateLabel}
                                </span>
                                <span className="text-slate-600">·</span>
                                <span
                                  className={
                                    activePointMeta.result === 'W'
                                      ? 'text-emerald-400 font-semibold'
                                      : 'text-rose-400 font-semibold'
                                  }
                                >
                                  {activePointMeta.result}
                                </span>
                                <span>{activePointMeta.matchupLabel}</span>
                              </div>
                              <div className="flex items-center gap-2 font-mono tabular-nums">
                                <span className="font-semibold text-slate-100">
                                  {activeChartKpiDef.shortLabel}:{' '}
                                  {activePointMeta.formattedValue}
                                </span>
                                <span className="text-slate-400">
                                  ({activePointMeta.deltaFormatted} vs línea)
                                </span>
                              </div>
                            </div>
                          )}

                          <svg
                            viewBox={`0 0 ${svgW} ${svgH}`}
                            className="w-full h-44 overflow-visible select-none"
                            onMouseLeave={() => setHoveredChartIdx(null)}
                          >
                            <text
                              transform={`rotate(-90, 15, ${svgH / 2})`}
                              x={15}
                              y={svgH / 2}
                              textAnchor="middle"
                              className="fill-slate-500 text-[10px] font-bold uppercase tracking-wider"
                            >
                              {activeChartKpiDef.shortLabel}
                            </text>

                            <text
                              x={svgW / 2}
                              y={svgH - 4}
                              textAnchor="middle"
                              className="fill-slate-500 text-[10px] font-semibold"
                            >
                              Historial reciente de partidos ({vals.length} PJ)
                            </text>

                            <line
                              x1={padX}
                              y1={baseLineY}
                              x2={svgW - padX}
                              y2={baseLineY}
                              stroke="#94A3B8"
                              strokeDasharray="4 4"
                              strokeWidth="1.2"
                            />
                            <text
                              x={svgW - padX}
                              y={Math.max(12, baseLineY - 5)}
                              textAnchor="end"
                              className="fill-slate-400 text-[10px] font-mono"
                            >
                              Ref:{' '}
                              {formatMetricNumber(
                                chartData.base,
                                activeChartKpiMeta.decimals,
                                activeChartKpiMeta.suffix,
                                activeChartKpiMeta.signed
                              )}
                            </text>

                            {seasonTransitions.map((tr, tIdx) => (
                              <g key={`t-tr-${tIdx}`} className="pointer-events-none">
                                <line
                                  x1={tr.x}
                                  y1={8}
                                  x2={tr.x}
                                  y2={svgH - 8}
                                  stroke="#64748B"
                                  strokeDasharray="3 3"
                                  strokeWidth="1.2"
                                />
                                <text
                                  x={tr.x - 5}
                                  y={13}
                                  textAnchor="end"
                                  fill={tr.leftCurrent ? '#FB923C' : '#38BDF8'}
                                  className="text-[10.5px] font-mono font-semibold"
                                >
                                  {tr.leftLabel}
                                </text>
                                <text
                                  x={tr.x + 5}
                                  y={13}
                                  textAnchor="start"
                                  fill={tr.rightCurrent ? '#FB923C' : '#38BDF8'}
                                  className="text-[10.5px] font-mono font-semibold"
                                >
                                  {tr.rightLabel}
                                </text>
                              </g>
                            ))}

                            {seasonSegments.map((seg, sIdx) =>
                              seg.count > 1 ? (
                                <polyline
                                  key={`t-seg-${sIdx}`}
                                  fill="none"
                                  stroke={seg.isCurrentSeason ? '#F97316' : '#38BDF8'}
                                  strokeWidth="2.1"
                                  points={seg.pointsAttr}
                                />
                              ) : null
                            )}

                            {vals.map((v, i) => {
                              const isCurrSeason = Boolean(
                                chartData.pointsMeta[i]?.isCurrentSeason
                              );
                              const isHovered = hoveredChartIdx === i;
                              return (
                                <g
                                  key={i}
                                  className="cursor-pointer"
                                  onMouseEnter={() => setHoveredChartIdx(i)}
                                  onClick={() => setHoveredChartIdx(i)}
                                >
                                  <circle cx={toX(i)} cy={toY(v)} r={10} fill="transparent" />
                                  <circle
                                    cx={toX(i)}
                                    cy={toY(v)}
                                    r={isHovered ? 5.5 : isCurrSeason ? 4.2 : 3.2}
                                    fill={
                                      isHovered
                                        ? isCurrSeason
                                          ? '#FDBA74'
                                          : '#7DD3FC'
                                        : isCurrSeason
                                        ? '#F97316'
                                        : '#082F49'
                                    }
                                    stroke={
                                      isHovered
                                        ? '#FFFFFF'
                                        : isCurrSeason
                                        ? '#FDBA74'
                                        : '#38BDF8'
                                    }
                                    strokeWidth="1.5"
                                  />
                                  {(isHovered || i === vals.length - 1 || i === 0) && (
                                    <text
                                      x={toX(i)}
                                      y={Math.max(14, toY(v) - 8)}
                                      textAnchor="middle"
                                      className="fill-slate-200 text-[10px] font-mono pointer-events-none"
                                    >
                                      {formatMetricNumber(
                                        v,
                                        activeChartKpiMeta.decimals,
                                        '',
                                        activeChartKpiMeta.signed
                                      )}
                                    </text>
                                  )}
                                </g>
                              );
                            })}
                          </svg>
                        </>
                      ) : (
                        <p className="text-xs text-slate-400 py-8 text-center">
                          Muestra insuficiente para trazar serie temporal.
                        </p>
                      )}

                      {/* 10 Layer Selector Inside Team Charts */}
                      <div className="pt-3 border-t border-[#1E293B] space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-300">
                            Estadística o KPI representado (10 Capas NBA.com · {scopedChartCatalog.length} métricas):
                          </span>
                          <span className="text-[10.5px] font-mono text-slate-400">
                            {activeChartSeries ? 'Serie partido a partido' : 'Distribución NBA + Peer Layer'}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {NBA_KPI_LAYERS.map((layer) => {
                            const layerItems = scopedChartCatalog.filter((k) => k.layer === layer.id);
                            if (layerItems.length === 0) return null;
                            const active = chartLayerId === layer.id;
                            return (
                              <button
                                key={layer.id}
                                type="button"
                                onClick={() => {
                                  setChartLayerId(layer.id);
                                  if (!layerItems.some((k) => k.key === activeChartKpiDef.key)) {
                                    const firstSeries =
                                      layerItems.find((k) => Boolean(resolveKpiGameSeries(k.key, 'team'))) ||
                                      layerItems[0];
                                    setActiveChartKpiKey(firstSeries.key);
                                  }
                                  setHoveredChartIdx(null);
                                }}
                                className={`px-2 py-1 text-[11px] rounded-md border transition-colors whitespace-nowrap ${
                                  active
                                    ? 'bg-orange-500 text-slate-950 border-orange-500 font-semibold'
                                    : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:text-white'
                                }`}
                              >
                                {layer.shortLabel}{' '}
                                <span className={active ? 'text-slate-900/80' : 'text-slate-500'}>
                                  ({layerItems.length})
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        <div className="max-h-40 overflow-y-auto pr-1 flex flex-wrap gap-1.5">
                          {chartLayerKpis.map((kDef) => {
                            const active = activeChartKpiDef.key === kDef.key;
                            return (
                              <button
                                key={kDef.key}
                                type="button"
                                title={kDef.label}
                                onClick={() => {
                                  setActiveChartKpiKey(kDef.key);
                                  setHoveredChartIdx(null);
                                }}
                                className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors whitespace-nowrap shrink-0 ${
                                  active
                                    ? 'bg-orange-500 text-slate-950 border-orange-500 font-semibold'
                                    : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:text-white hover:border-slate-600'
                                }`}
                              >
                                {kDef.shortLabel}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </section>

                  <section className="space-y-2.5">
                    <h3 className="text-sm font-semibold text-slate-100">
                      Datos a tener en cuenta y contexto analítico
                    </h3>
                    <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg divide-y divide-[#1E293B]">
                      {takeaways.map((note, idx) => (
                        <div
                          key={idx}
                          className="px-4 py-3 text-xs text-slate-200 leading-relaxed"
                        >
                          {note}
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="space-y-2.5">
                    <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                      <span>Desglose por contexto (Localía y Descanso)</span>
                      <MetricInfoTooltip helpKey="splitContext" align="left" />
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-[#1E293B]">
                      {teamSplits.map((sp, idx) => (
                        <div key={idx} className="p-3">
                          <div className="flex items-center justify-between gap-1 text-[11px] text-slate-400">
                            <span className="truncate">{sp.label}</span>
                            <MetricInfoTooltip
                              helpKey="splitContext"
                              iconClassName="w-3 h-3"
                            />
                          </div>
                          <p className="mt-1 text-xs font-semibold font-mono tabular-nums text-slate-100">
                            {sp.value}
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>
                </>
  );
}
