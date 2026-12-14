import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type {
  NbaAdvancedBenchmarkStat,
  NbaPlayerDossierAdvancedResponse,
  PlayerGameLog,
  PlayerSummary,
} from '../../types/nba';
import { formatShortDate } from '../../utils/analytics';
import {
  formatMetricNumber,
  resolveOwnBaselineSelection,
  type InspectorReferenceMode,
  type OwnBaselineMode,
  type PlayerSamplePreset,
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
import { ReferenceSelectorBar } from './inspectorHelpers';

export interface PlayerChartsTabProps {
  player: PlayerSummary;
  statScale: InspectorStatScale;
  playerAdvancedDossier: NbaPlayerDossierAdvancedResponse | null;
  chartLeagueBenchmarks: Record<string, NbaAdvancedBenchmarkStat>;
  allPlayerGames: PlayerGameLog[];
  sampleGames: PlayerGameLog[];
  samplePreset: PlayerSamplePreset;
  setSamplePreset: (preset: PlayerSamplePreset) => void;
  handleSelectSamplePreset: (preset: PlayerSamplePreset) => void;
  effectiveSliderCount: number;
  setSliderCount: (count: number) => void;
  totalAvailableGames: number;
  count2026: number;
  count2027: number;
  latestLeagueDate2027: string;
  sampleSelection: {
    games: PlayerGameLog[];
    titleShort: string;
    subtitle: string;
    benchmarkScope: string;
    cutoffDateIso: string;
  };
}

export default function PlayerChartsTab({
  player,
  statScale,
  playerAdvancedDossier,
  chartLeagueBenchmarks,
  allPlayerGames,
  sampleGames,
  samplePreset,
  setSamplePreset,
  handleSelectSamplePreset,
  effectiveSliderCount,
  setSliderCount,
  totalAvailableGames,
  count2026,
  count2027,
  latestLeagueDate2027,
  sampleSelection,
}: PlayerChartsTabProps) {
  const { isMetricAllowed } = useExperienceMetrics();
  const [chartRefMode, setChartRefMode] = useState<InspectorReferenceMode>('own');
  const [chartOwnBaselineMode, setChartOwnBaselineMode] =
    useState<OwnBaselineMode>('prev_25_no_last');
  const [chartOwnCustomK, setChartOwnCustomK] = useState<number>(25);
  const [chartOwnExcludeLatest, setChartOwnExcludeLatest] = useState<boolean>(true);
  const [pChartKpiKey, setPChartKpiKey] = useState<string>('basic_pts');
  const [chartLayerId, setChartLayerId] = useState<NbaKpiLayerId>('basic');
  const [chartLayoutMode, setChartLayoutMode] = useState<'timeline' | 'parallel'>('timeline');
  const [parallelAlign, setParallelAlign] = useState<'opening' | 'recent'>('opening');
  const [hoveredChartIdx, setHoveredChartIdx] = useState<number | null>(null);

  useEffect(() => {
    setHoveredChartIdx(null);
    setChartLayerId('basic');
  }, [player.id]);

  useEffect(() => {
    setHoveredChartIdx(null);
    if (samplePreset === 'same_date_compare') {
      setChartOwnBaselineMode('same_date_2026');
      setChartRefMode('own');
    }
  }, [samplePreset]);

  const setActiveChartKpiKey = (k: string) => setPChartKpiKey(k);

  const scopedChartCatalog = useMemo<InspectorNbaKpiDef[]>(
    () =>
      NBA_ALL_KPIS_CATALOG.filter(
        (k) => (k.scope === 'both' || k.scope === 'player') && isMetricAllowed(k.key)
      ),
    [isMetricAllowed]
  );

  const chartLayerKpis = useMemo(
    () => scopedChartCatalog.filter((k) => k.layer === chartLayerId),
    [scopedChartCatalog, chartLayerId]
  );

  const activeChartKpiDef = useMemo<InspectorNbaKpiDef>(() => {
    const found = NBA_ALL_KPIS_MAP[pChartKpiKey];
    if (
      found &&
      (found.scope === 'both' || found.scope === 'player') &&
      isMetricAllowed(found.key)
    ) {
      return found;
    }
    return scopedChartCatalog[0] || NBA_ALL_KPIS_CATALOG[0];
  }, [pChartKpiKey, scopedChartCatalog, isMetricAllowed]);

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
    () => resolveKpiGameSeries(activeChartKpiDef.key, 'player'),
    [activeChartKpiDef.key]
  );

  const chartOwnBaselineSelection = useMemo(
    () =>
      resolveOwnBaselineSelection(
        allPlayerGames,
        sampleGames,
        chartOwnBaselineMode,
        chartOwnCustomK,
        latestLeagueDate2027,
        chartOwnExcludeLatest
      ),
    [
      allPlayerGames,
      sampleGames,
      chartOwnBaselineMode,
      chartOwnCustomK,
      latestLeagueDate2027,
      chartOwnExcludeLatest,
    ]
  );

  const inspectorKpiCtx: InspectorKpiContext = useMemo(
    () => ({
      entityType: 'player',
      statScale,
      player,
      playerDossier: playerAdvancedDossier,
    }),
    [player, statScale, playerAdvancedDossier]
  );

  const chartData = useMemo(() => {
    if (!activeChartSeries?.playerGameValue || !activeChartSeries?.playerSliceValue) {
      return { values: [] as number[], base: 0, baseLabel: '', pointsMeta: [] as Array<{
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
      }> };
    }
    const chrono = [...sampleGames].reverse();
    const values = chrono.map((g) => activeChartSeries.playerGameValue!(g));

    let base = 0;
    let baseLabel = '';
    if (chartRefMode === 'nba') {
      const nb = chartLeagueBenchmarks[activeChartKpiDef.key];
      base = nb ? nb.mean : 0;
      baseLabel = `Media NBA (${formatMetricNumber(
        base,
        activeChartKpiMeta.decimals,
        activeChartKpiMeta.suffix,
        activeChartKpiMeta.signed
      )})`;
    } else {
      const refGames =
        chartOwnBaselineSelection.games.length > 0
          ? chartOwnBaselineSelection.games
          : allPlayerGames;
      base =
        refGames.length > 0 ? activeChartSeries.playerSliceValue!(refGames) : 0;
      baseLabel = `Su media habitual · ${chartOwnBaselineSelection.shortLabel} (${formatMetricNumber(
        base,
        activeChartKpiMeta.decimals,
        activeChartKpiMeta.suffix,
        activeChartKpiMeta.signed
      )})`;
    }

    const pointsMeta = chrono.map((g, idx) => ({
      idx,
      dateLabel: formatShortDate(g.date),
      seasonShort: g.seasonLabel === '2026-27' ? '26/27' : '25/26',
      isCurrentSeason: g.seasonLabel === '2026-27',
      matchupLabel: `${g.isHome ? 'vs' : '@'} ${g.opponentAbbr}`,
      result: g.result,
      minutes: g.minutes,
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
    sampleGames,
    chartRefMode,
    chartLeagueBenchmarks,
    activeChartKpiDef.key,
    activeChartKpiMeta,
    chartOwnBaselineSelection,
    allPlayerGames,
  ]);

  const parallelChartData = useMemo(() => {
    type ParallelSeriesPoint = {
      slot: number;
      seasonGameNum: number;
      value: number;
      formattedValue: string;
      dateLabel: string;
      matchupLabel: string;
      result: 'W' | 'L';
      minutes: number;
    };

    if (!activeChartSeries?.playerGameValue || !activeChartSeries?.playerSliceValue) {
      return {
        slotCount: 0,
        series27: [] as ParallelSeriesPoint[],
        series26: [] as ParallelSeriesPoint[],
        bySlot27: new Map<number, ParallelSeriesPoint>(),
        bySlot26: new Map<number, ParallelSeriesPoint>(),
        mean27: null as number | null,
        mean26: null as number | null,
      };
    }

    const chrono27 = allPlayerGames
      .filter((g) => g.seasonLabel === '2026-27')
      .slice()
      .reverse();
    const chrono26 = allPlayerGames
      .filter((g) => g.seasonLabel === '2025-26')
      .slice()
      .reverse();

    const maxEither = Math.max(chrono27.length, chrono26.length);
    let targetSlots = 18;
    if (samplePreset === 'continuous_both' || samplePreset === 'season_2026') {
      targetSlots = Math.max(2, maxEither);
    } else if (
      samplePreset === 'season_2027' ||
      samplePreset === 'same_date_compare'
    ) {
      targetSlots = Math.max(
        2,
        chrono27.length > 1 ? chrono27.length : Math.min(18, maxEither)
      );
    } else {
      targetSlots = Math.max(
        2,
        Math.min(maxEither, Math.max(chrono27.length, effectiveSliderCount))
      );
    }

    const sub27 =
      parallelAlign === 'opening'
        ? chrono27.slice(0, targetSlots)
        : chrono27.slice(Math.max(0, chrono27.length - targetSlots));
    const sub26 =
      parallelAlign === 'opening'
        ? chrono26.slice(0, targetSlots)
        : chrono26.slice(Math.max(0, chrono26.length - targetSlots));

    const slotCount = Math.max(sub27.length, sub26.length);

    const buildSeries = (
      subset: PlayerGameLog[],
      fullSeasonLen: number
    ): ParallelSeriesPoint[] => {
      const slotOffset =
        parallelAlign === 'recent' ? Math.max(0, slotCount - subset.length) : 0;
      const gameNumOffset =
        parallelAlign === 'recent'
          ? Math.max(0, fullSeasonLen - subset.length)
          : 0;
      return subset.map((g, idx) => {
        const val = activeChartSeries.playerGameValue!(g);
        return {
          slot: slotOffset + idx,
          seasonGameNum: gameNumOffset + idx + 1,
          value: val,
          formattedValue: formatMetricNumber(
            val,
            activeChartKpiMeta.decimals,
            activeChartKpiMeta.suffix,
            activeChartKpiMeta.signed
          ),
          dateLabel: formatShortDate(g.date),
          matchupLabel: `${g.isHome ? 'vs' : '@'} ${g.opponentAbbr}`,
          result: g.result,
          minutes: g.minutes,
        };
      });
    };

    const series27 = buildSeries(sub27, chrono27.length);
    const series26 = buildSeries(sub26, chrono26.length);

    const bySlot27 = new Map<number, ParallelSeriesPoint>();
    series27.forEach((p) => bySlot27.set(p.slot, p));
    const bySlot26 = new Map<number, ParallelSeriesPoint>();
    series26.forEach((p) => bySlot26.set(p.slot, p));

    const mean27 =
      sub27.length > 0 ? activeChartSeries.playerSliceValue!(sub27) : null;
    const mean26 =
      sub26.length > 0 ? activeChartSeries.playerSliceValue!(sub26) : null;

    return {
      slotCount,
      series27,
      series26,
      bySlot27,
      bySlot26,
      mean27,
      mean26,
    };
  }, [
    activeChartSeries,
    allPlayerGames,
    samplePreset,
    effectiveSliderCount,
    parallelAlign,
    activeChartKpiMeta,
  ]);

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

  const sampleCount26 = chartData.pointsMeta.filter((p) => !p.isCurrentSeason).length;
  const sampleCount27 = chartData.pointsMeta.filter((p) => p.isCurrentSeason).length;
  const activePointMeta =
    hoveredChartIdx !== null && chartData.pointsMeta[hoveredChartIdx]
      ? chartData.pointsMeta[hoveredChartIdx]
      : chartData.pointsMeta[chartData.pointsMeta.length - 1] || null;

  const parallelAllValues: number[] = [
    ...parallelChartData.series27.map((p) => p.value),
    ...parallelChartData.series26.map((p) => p.value),
    ...(parallelChartData.mean27 !== null ? [parallelChartData.mean27] : []),
    ...(parallelChartData.mean26 !== null ? [parallelChartData.mean26] : []),
  ];
  const pMinVal = parallelAllValues.length ? Math.min(...parallelAllValues) : 0;
  const pMaxVal = parallelAllValues.length ? Math.max(...parallelAllValues) : 10;
  const pRawSpan = pMaxVal - pMinVal;
  const pSpan = pRawSpan > 0 ? pRawSpan : Math.max(1, Math.abs(pMaxVal) * 0.2 || 2);

  const pToX = (slot: number) =>
    parallelChartData.slotCount <= 1
      ? svgW / 2
      : padX + (slot / (parallelChartData.slotCount - 1)) * (svgW - padX * 2);
  const pToY = (v: number) =>
    svgH - padY - ((v - pMinVal) / pSpan) * (svgH - padY * 2);

  const parallelPoints27 = parallelChartData.series27
    .map((p) => `${pToX(p.slot)},${pToY(p.value)}`)
    .join(' ');
  const parallelPoints26 = parallelChartData.series26
    .map((p) => `${pToX(p.slot)},${pToY(p.value)}`)
    .join(' ');

  const defaultParallelSlot =
    parallelAlign === 'opening' && parallelChartData.series27.length > 0
      ? parallelChartData.series27[parallelChartData.series27.length - 1].slot
      : Math.max(0, parallelChartData.slotCount - 1);

  const activeParallelSlot =
    hoveredChartIdx !== null &&
    hoveredChartIdx >= 0 &&
    hoveredChartIdx < parallelChartData.slotCount
      ? hoveredChartIdx
      : defaultParallelSlot;

  const activeParallel27 = parallelChartData.bySlot27.get(activeParallelSlot) || null;
  const activeParallel26 = parallelChartData.bySlot26.get(activeParallelSlot) || null;

  return (
                <section className="space-y-4">
                  {/* Sample range slider & presets for charts */}
                  <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-200">
                        Muestra de partidos y rango temporal (Gráficos)
                      </span>
                      <span className="text-xs font-mono text-orange-400 font-medium">
                        {sampleSelection.titleShort}
                      </span>
                    </div>
                    {/* Slider Control for exact game count */}
                    <div className="flex items-center gap-3 pt-0.5">
                      <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">
                        Nº partidos:
                      </span>
                      <button
                        type="button"
                        aria-label="Restar un partido a la muestra"
                        disabled={totalAvailableGames <= 1}
                        onClick={() => {
                          setSamplePreset('slider');
                          setSliderCount(Math.max(1, effectiveSliderCount - 1));
                        }}
                        className="p-1.5 rounded-md bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-white disabled:opacity-40 transition-colors shrink-0"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="range"
                        aria-label="Elegir número de partidos en la muestra"
                        min={1}
                        max={Math.max(1, totalAvailableGames)}
                        value={
                          samplePreset === 'slider'
                            ? effectiveSliderCount
                            : Math.max(1, sampleGames.length || 1)
                        }
                        onChange={(e) => {
                          const next = parseInt(e.target.value, 10);
                          if (!Number.isNaN(next)) {
                            setSamplePreset('slider');
                            setSliderCount(next);
                            setHoveredChartIdx(null);
                          }
                        }}
                        className="w-full h-1.5 bg-[#0B1120] rounded-lg accent-orange-500 cursor-pointer"
                      />
                      <button
                        type="button"
                        aria-label="Sumar un partido a la muestra"
                        disabled={totalAvailableGames <= 1}
                        onClick={() => {
                          setSamplePreset('slider');
                          setSliderCount(
                            Math.min(totalAvailableGames, effectiveSliderCount + 1)
                          );
                        }}
                        className="p-1.5 rounded-md bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-white disabled:opacity-40 transition-colors shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-mono tabular-nums text-xs font-semibold text-slate-100 min-w-[64px] text-right whitespace-nowrap shrink-0">
                        {samplePreset === 'slider'
                          ? `${effectiveSliderCount} / ${totalAvailableGames}`
                          : `${sampleGames.length} PJ`}
                      </span>
                    </div>
                    {/* Predefined Range Presets */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#1E293B]">
                      {(
                        [
                          {
                            id: 'slider',
                            label: `Últimos ${effectiveSliderCount} PJ (Slider)`,
                          },
                          {
                            id: 'season_2026',
                            label: `Temporada 2025/26 (${count2026})`,
                          },
                          {
                            id: 'season_2027',
                            label: `Temporada 2026/27 (${count2027})`,
                          },
                          {
                            id: 'continuous_both',
                            label: 'Temporada 2025/26 completa + 2026/27',
                          },
                          {
                            id: 'same_date_compare',
                            label: 'Misma fecha temporada 2025/26 y 2026/27',
                          },
                        ] as const
                      ).map((preset) => {
                        const active = samplePreset === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => handleSelectSamplePreset(preset.id)}
                            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                              active
                                ? 'bg-orange-500 text-slate-950 border-orange-500 font-semibold'
                                : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:text-white hover:border-slate-600'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
              {/* SECTION 1 (FIRST): Evolución temporal o distribución NBA en 10 Capas */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div>
                    <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                      <span>
                        {!activeChartSeries
                          ? `Distribución NBA y comparativa: ${activeChartKpiDef.label}`
                          : chartLayoutMode === 'timeline'
                          ? `Evolución en ${sampleSelection.titleShort.toLowerCase()}`
                          : `Evolución comparada 26/27 vs 25/26 (${parallelChartData.slotCount} PJ)`}
                      </span>
                      <MetricInfoTooltip
                        helpKey={activeChartKpiDef.helpKey}
                        fallbackTitle={activeChartKpiDef.label}
                        align="left"
                      />
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                      {!activeChartSeries ? (
                        <span>
                          Métrica oficial agregada de temporada NBA.com (con media NBA y desviación estándar)
                        </span>
                      ) : chartLayoutMode === 'timeline' ? (
                        <>
                          {sampleCount26 > 0 && (
                            <span className="inline-flex items-center gap-1.5">
                              <span className="inline-block w-3 h-0.5 bg-sky-400" />
                              <span className="w-2 h-2 rounded-full bg-[#082F49] border border-sky-400 -ml-2.5 mr-0.5" />
                              <span className="text-sky-300 font-medium">
                                2025/26
                              </span>
                              <span className="font-mono tabular-nums text-slate-400">
                                ({sampleCount26} PJ)
                              </span>
                            </span>
                          )}
                          {sampleCount27 > 0 && (
                            <span className="inline-flex items-center gap-1.5">
                              <span className="inline-block w-3 h-0.5 bg-orange-500" />
                              <span className="w-2 h-2 rounded-full bg-orange-500 border border-orange-300 -ml-2.5 mr-0.5" />
                              <span className="text-orange-300 font-medium">
                                2026/27
                              </span>
                              <span className="font-mono tabular-nums text-slate-400">
                                ({sampleCount27} PJ)
                              </span>
                            </span>
                          )}
                          {seasonTransitions.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-slate-400">
                              <span className="inline-block h-3 border-l border-dashed border-slate-400" />
                              <span>Cambio de curso</span>
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="inline-block w-3 h-0.5 bg-orange-500" />
                            <span className="text-orange-300 font-medium">
                              2026/27 ({parallelChartData.series27.length} PJ)
                            </span>
                            {parallelChartData.mean27 !== null && (
                              <span className="font-mono tabular-nums text-slate-400">
                                · Media{' '}
                                {formatMetricNumber(
                                  parallelChartData.mean27,
                                  activeChartKpiMeta.decimals,
                                  activeChartKpiMeta.suffix,
                                  activeChartKpiMeta.signed
                                )}
                              </span>
                            )}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="inline-block w-3 h-0.5 bg-sky-400" />
                            <span className="text-sky-300 font-medium">
                              2025/26 ({parallelChartData.series26.length} PJ)
                            </span>
                            {parallelChartData.mean26 !== null && (
                              <span className="font-mono tabular-nums text-slate-400">
                                · Media{' '}
                                {formatMetricNumber(
                                  parallelChartData.mean26,
                                  activeChartKpiMeta.decimals,
                                  activeChartKpiMeta.suffix,
                                  activeChartKpiMeta.signed
                                )}
                              </span>
                            )}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Chart Disposition Switch when per-game series is available */}
                  {activeChartSeries && (
                    <div className="inline-flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setChartLayoutMode('timeline');
                          setHoveredChartIdx(null);
                        }}
                        className={`px-2.5 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap ${
                          chartLayoutMode === 'timeline'
                            ? 'bg-[#1E293B] text-slate-100 font-semibold'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Secuencia continua
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setChartLayoutMode('parallel');
                          setHoveredChartIdx(null);
                        }}
                        className={`px-2.5 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap ${
                          chartLayoutMode === 'parallel'
                            ? 'bg-orange-500 text-slate-950 font-semibold'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        2 líneas (26/27 vs 25/26)
                      </button>
                    </div>
                  )}
                </div>

                {/* Secondary Reference / Alignment Controls */}
                {activeChartSeries && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {chartLayoutMode === 'timeline' ? (
                      <>
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                          <span>Línea punteada: {chartData.baseLabel}</span>
                          {chartRefMode === 'own' && (
                            <MetricInfoTooltip
                              helpKey="chartOwnBaseline"
                              align="left"
                              iconClassName="w-3.5 h-3.5"
                            />
                          )}
                        </span>
                        <ReferenceSelectorBar
                          mode={chartRefMode}
                          onChangeMode={setChartRefMode}
                          ownMode={chartOwnBaselineMode}
                          onChangeOwnMode={setChartOwnBaselineMode}
                          ownCustomK={chartOwnCustomK}
                          maxGames={totalAvailableGames}
                          onChangeOwnCustomK={setChartOwnCustomK}
                          ownShortLabel={chartOwnBaselineSelection.shortLabel}
                          ownLabelOverride="Su media habitual"
                          excludeLatestInCustomK={chartOwnExcludeLatest}
                          onChangeExcludeLatestInCustomK={setChartOwnExcludeLatest}
                        />
                      </>
                    ) : (
                      <>
                        <span className="text-[11px] text-slate-400">
                          Ambas temporadas comparten el mismo eje horizontal de
                          partidos
                        </span>
                        <div className="inline-flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
                          <button
                            type="button"
                            onClick={() => {
                              setParallelAlign('opening');
                              setHoveredChartIdx(null);
                            }}
                            className={`px-2 py-1 text-[11px] rounded-md transition-colors whitespace-nowrap ${
                              parallelAlign === 'opening'
                                ? 'bg-[#1E293B] text-orange-300 font-semibold'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            Mismo inicio (PJ 1→N)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setParallelAlign('recent');
                              setHoveredChartIdx(null);
                            }}
                            className={`px-2 py-1 text-[11px] rounded-md transition-colors whitespace-nowrap ${
                              parallelAlign === 'recent'
                                ? 'bg-[#1E293B] text-orange-300 font-semibold'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            Últimos PJ de cada curso
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}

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
                      entityName={player.name}
                    />
                  ) : (
                    <>
                      {/* Live Point / Dual-Season Readout Header */}
                      {chartLayoutMode === 'timeline' ? (
                        activePointMeta &&
                        vals.length > 0 && (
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
                              <span className="text-slate-600">·</span>
                              <span className="font-mono text-slate-400">
                                {activePointMeta.minutes} MIN
                              </span>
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
                        )
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs pb-2 border-b border-[#1E293B]">
                          <div className="flex items-center gap-2 font-mono tabular-nums text-slate-300">
                            <span className="font-semibold text-slate-200">
                              Tramo #{activeParallelSlot + 1}
                            </span>
                            <span className="text-slate-600">·</span>
                            <span className="text-orange-300">
                              26/27:{' '}
                              {activeParallel27
                                ? `${activeParallel27.formattedValue} (${activeParallel27.dateLabel} ${activeParallel27.matchupLabel})`
                                : 'Sin disputar'}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
                            <span className="text-sky-300">
                              25/26:{' '}
                              {activeParallel26
                                ? `${activeParallel26.formattedValue} (${activeParallel26.dateLabel} ${activeParallel26.matchupLabel})`
                                : '—'}
                            </span>
                            {activeParallel27 && activeParallel26 && (
                              <>
                                <span className="text-slate-600">·</span>
                                {(() => {
                                  const rawDiff =
                                    activeParallel27.value - activeParallel26.value;
                                  const improved =
                                    rawDiff === 0
                                      ? null
                                      : !activeChartKpiMeta.lowerIsBetter
                                      ? rawDiff > 0
                                      : rawDiff < 0;
                                  return (
                                    <span
                                      className={
                                        improved === null
                                          ? 'text-slate-400'
                                          : improved
                                          ? 'text-emerald-400 font-semibold'
                                          : 'text-rose-400 font-semibold'
                                      }
                                    >
                                      Dif:{' '}
                                      {formatMetricNumber(
                                        rawDiff,
                                        activeChartKpiMeta.decimals,
                                        activeChartKpiMeta.suffix,
                                        true
                                      )}
                                    </span>
                                  );
                                })()}
                              </>
                            )}
                          </div>
                        </div>
                      )}

                      {/* SVG Canvas */}
                      {chartLayoutMode === 'timeline' ? (
                        vals.length > 1 ? (
                          <svg
                            viewBox={`0 0 ${svgW} ${svgH}`}
                            className="w-full h-44 overflow-visible select-none"
                            onMouseLeave={() => setHoveredChartIdx(null)}
                          >
                            {/* Axis Labels */}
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
                              Secuencia temporal de partidos (Muestra: {sampleSelection.titleShort})
                            </text>

                            {/* Dotted Reference Line */}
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

                            {/* Vertical Season Separator Lines (25/26 | 26/27) */}
                            {seasonTransitions.map((tr, tIdx) => (
                              <g key={`tr-${tIdx}`} className="pointer-events-none">
                                <line
                                  x1={tr.x}
                                  y1={8}
                                  x2={tr.x}
                                  y2={svgH - 8}
                                  stroke="#64748B"
                                  strokeDasharray="3 3"
                                  strokeWidth="1.3"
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

                            {/* Contiguous Same-Season Trend Polylines */}
                            {seasonSegments.map((seg, sIdx) =>
                              seg.count > 1 ? (
                                <polyline
                                  key={`seg-${sIdx}`}
                                  fill="none"
                                  stroke={
                                    seg.isCurrentSeason ? '#F97316' : '#38BDF8'
                                  }
                                  strokeWidth={vals.length > 45 ? '1.6' : '2.2'}
                                  points={seg.pointsAttr}
                                />
                              ) : null
                            )}

                            {/* Season-Colored Data Points */}
                            {vals.map((v, i) => {
                              const meta = chartData.pointsMeta[i];
                              const isCurrSeason = Boolean(meta?.isCurrentSeason);
                              const isHovered = hoveredChartIdx === i;
                              const dense = vals.length > 40;
                              const r = isHovered
                                ? 5.5
                                : isCurrSeason
                                ? dense
                                  ? 3.3
                                  : 4.3
                                : dense
                                ? 2.4
                                : 3.4;

                              const isSeasonBoundary =
                                (i > 0 &&
                                  chartData.pointsMeta[i - 1]?.isCurrentSeason !==
                                    isCurrSeason) ||
                                (i < vals.length - 1 &&
                                  chartData.pointsMeta[i + 1]?.isCurrentSeason !==
                                    isCurrSeason);

                              const showValueTag =
                                isHovered ||
                                (!dense &&
                                  (i === vals.length - 1 ||
                                    i === 0 ||
                                    isSeasonBoundary));

                              return (
                                <g
                                  key={i}
                                  className="cursor-pointer"
                                  onMouseEnter={() => setHoveredChartIdx(i)}
                                  onClick={() => setHoveredChartIdx(i)}
                                >
                                  <circle
                                    cx={toX(i)}
                                    cy={toY(v)}
                                    r={10}
                                    fill="transparent"
                                  />
                                  <circle
                                    cx={toX(i)}
                                    cy={toY(v)}
                                    r={r}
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
                                  {showValueTag && (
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
                        ) : (
                          <p className="text-xs text-slate-400 py-8 text-center">
                            Se necesitan al menos 2 partidos en la muestra para
                            trazar la evolución temporal.
                          </p>
                        )
                      ) : parallelChartData.slotCount > 1 ? (
                        <svg
                          viewBox={`0 0 ${svgW} ${svgH}`}
                          className="w-full h-44 overflow-visible select-none"
                          onMouseLeave={() => setHoveredChartIdx(null)}
                        >
                          {/* Axis Labels */}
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
                            Comparativa por Tramo de Partidos (26/27 vs 25/26)
                          </text>

                          {/* Dual Season Dashed Mean Lines */}
                          {parallelChartData.mean26 !== null && (
                            <line
                              x1={padX}
                              y1={pToY(parallelChartData.mean26)}
                              x2={svgW - padX}
                              y2={pToY(parallelChartData.mean26)}
                              stroke="#38BDF8"
                              strokeOpacity="0.4"
                              strokeDasharray="4 4"
                              strokeWidth="1.1"
                            />
                          )}
                          {parallelChartData.mean27 !== null && (
                            <line
                              x1={padX}
                              y1={pToY(parallelChartData.mean27)}
                              x2={svgW - padX}
                              y2={pToY(parallelChartData.mean27)}
                              stroke="#F97316"
                              strokeOpacity="0.45"
                              strokeDasharray="4 4"
                              strokeWidth="1.1"
                            />
                          )}

                          {/* Active Slot Vertical Guide */}
                          <line
                            x1={pToX(activeParallelSlot)}
                            y1={10}
                            x2={pToX(activeParallelSlot)}
                            y2={svgH - 16}
                            stroke="#475569"
                            strokeDasharray="2 3"
                            strokeWidth="1"
                          />

                          {/* X-Axis Slot Labels */}
                          <text
                            x={padX}
                            y={svgH - 3}
                            textAnchor="start"
                            className="fill-slate-500 text-[10.5px] font-mono"
                          >
                            PJ 1
                          </text>
                          {parallelChartData.slotCount >= 5 && (
                            <text
                              x={pToX(Math.floor(parallelChartData.slotCount / 2))}
                              y={svgH - 3}
                              textAnchor="middle"
                              className="fill-slate-500 text-[10.5px] font-mono"
                            >
                              PJ {Math.floor(parallelChartData.slotCount / 2) + 1}
                            </text>
                          )}
                          <text
                            x={svgW - padX}
                            y={svgH - 3}
                            textAnchor="end"
                            className="fill-slate-500 text-[10.5px] font-mono"
                          >
                            PJ {parallelChartData.slotCount}
                          </text>

                          {/* 2025/26 Polyline (Sky Blue) */}
                          {parallelChartData.series26.length > 1 && (
                            <polyline
                              fill="none"
                              stroke="#38BDF8"
                              strokeOpacity="0.88"
                              strokeWidth={
                                parallelChartData.slotCount > 45 ? '1.5' : '2'
                              }
                              points={parallelPoints26}
                            />
                          )}

                          {/* 2026/27 Polyline (Amber-Orange, foreground) */}
                          {parallelChartData.series27.length > 1 && (
                            <polyline
                              fill="none"
                              stroke="#F97316"
                              strokeWidth={
                                parallelChartData.slotCount > 45 ? '1.8' : '2.4'
                              }
                              points={parallelPoints27}
                            />
                          )}

                          {/* 2025/26 Points */}
                          {parallelChartData.series26.map((pt) => {
                            const isActive = pt.slot === activeParallelSlot;
                            const dense = parallelChartData.slotCount > 40;
                            return (
                              <circle
                                key={`p26-${pt.slot}`}
                                cx={pToX(pt.slot)}
                                cy={pToY(pt.value)}
                                r={isActive ? 4.8 : dense ? 2.1 : 3.1}
                                fill={isActive ? '#7DD3FC' : '#082F49'}
                                stroke={isActive ? '#FFFFFF' : '#38BDF8'}
                                strokeWidth="1.4"
                              />
                            );
                          })}

                          {/* 2026/27 Points */}
                          {parallelChartData.series27.map((pt) => {
                            const isActive = pt.slot === activeParallelSlot;
                            const dense = parallelChartData.slotCount > 40;
                            const showLabel =
                              isActive ||
                              (!dense &&
                                pt.slot ===
                                  parallelChartData.series27[
                                    parallelChartData.series27.length - 1
                                  ]?.slot);
                            return (
                              <g key={`p27-${pt.slot}`}>
                                <circle
                                  cx={pToX(pt.slot)}
                                  cy={pToY(pt.value)}
                                  r={isActive ? 5.4 : dense ? 3 : 4}
                                  fill={isActive ? '#FDBA74' : '#F97316'}
                                  stroke={isActive ? '#FFFFFF' : '#FDBA74'}
                                  strokeWidth="1.5"
                                />
                                {showLabel && (
                                  <text
                                    x={pToX(pt.slot)}
                                    y={Math.max(13, pToY(pt.value) - 8)}
                                    textAnchor="middle"
                                    className="fill-orange-200 text-[10px] font-mono font-semibold pointer-events-none"
                                  >
                                    {formatMetricNumber(
                                      pt.value,
                                      activeChartKpiMeta.decimals,
                                      '',
                                      activeChartKpiMeta.signed
                                    )}
                                  </text>
                                )}
                              </g>
                            );
                          })}

                          {/* Interactive Hit Columns across all X-Axis Slots */}
                          {Array.from({ length: parallelChartData.slotCount }).map(
                            (_, sIdx) => {
                              const colW =
                                parallelChartData.slotCount <= 1
                                  ? svgW
                                  : (svgW - padX * 2) /
                                    (parallelChartData.slotCount - 1);
                              return (
                                <rect
                                  key={`hit-${sIdx}`}
                                  x={pToX(sIdx) - colW / 2}
                                  y={0}
                                  width={Math.max(12, colW)}
                                  height={svgH}
                                  fill="transparent"
                                  className="cursor-pointer"
                                  onMouseEnter={() => setHoveredChartIdx(sIdx)}
                                  onClick={() => setHoveredChartIdx(sIdx)}
                                />
                              );
                            }
                          )}
                        </svg>
                      ) : (
                        <p className="text-xs text-slate-400 py-8 text-center">
                          Se necesitan al menos 2 partidos para comparar la
                          evolución en paralelo.
                        </p>
                      )}
                    </>
                  )}

                  {/* Bottom Selectors: Organized across ALL 10 NBA.com KPI Layers */}
                  <div className="pt-3 border-t border-[#1E293B] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-300">
                        Estadística o KPI representado (10 Capas NBA.com · {scopedChartCatalog.length} métricas):
                      </span>
                      <span className="text-[10.5px] font-mono text-slate-400">
                        {activeChartSeries ? 'Serie partido a partido' : 'Distribución NBA + Peer Layer'}
                      </span>
                    </div>

                    {/* 10 Layer Tabs */}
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
                                const firstSeries = layerItems.find((k) => Boolean(resolveKpiGameSeries(k.key, 'player'))) || layerItems[0];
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

                    {/* KPI Chips inside Active Layer */}
                    <div className="max-h-40 overflow-y-auto pr-1 flex flex-wrap gap-1.5">
                      {chartLayerKpis.map((kDef) => {
                        const active = activeChartKpiDef.key === kDef.key;
                        const hasSeries = Boolean(resolveKpiGameSeries(kDef.key, 'player'));
                        return (
                          <button
                            key={kDef.key}
                            type="button"
                            title={`${kDef.label}${hasSeries ? ' · Serie partido a partido' : ' · Comparativa liga NBA'}`}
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
            </section>
  );
}
