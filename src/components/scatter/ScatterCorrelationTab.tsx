import { useEffect, useMemo, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import type { PlayerSummary } from '../../types/nba';
import { mean } from '../../utils/analytics';
import type { CorrelationMatrixOutput } from '../../utils/correlationMatrixEngine';
import {
  findScatterMetric,
  resolvePlayerScatterMetricValue,
  type ScatterMetricDefinition,
} from '../../utils/scatterMetricsCatalog';
import {
  PLAYER_CORRELATION_PACKS,
  TEAM_CORRELATION_PACKS,
  type CorrelationPackId,
} from '../../utils/scatterPresets';
import { runCorrelationMatrixInWorker } from '../../workers/analyticsWorkerClient';
import {
  attachPlayerSnapshotData,
  type AdvSnapshotCacheMap,
  type EnrichedTeamMetricData,
  type HeroicSnapshotCacheMap,
} from './scatterHelpers';

import type { IndexedZeroCostAnalytics } from '../../utils/zeroCostClient';

export interface ScatterCorrelationTabProps {
  enrichedTeams: EnrichedTeamMetricData[];
  players: PlayerSummary[];
  teamCatalogMetrics: ScatterMetricDefinition[];
  playerCatalogMetrics: ScatterMetricDefinition[];
  playerAdvCache: AdvSnapshotCacheMap;
  heroicCache: HeroicSnapshotCacheMap;
  zeroCostData?: IndexedZeroCostAnalytics | null;
  seasonToken: string;
  minGames: number;
  minMpg: number;
  isMetricAllowed: (metricId: string) => boolean;
  corrScope: 'teams' | 'players';
  setCorrScope: (s: 'teams' | 'players') => void;
  corrPackId: CorrelationPackId;
  setCorrPackId: (id: CorrelationPackId) => void;
  corrTargetMetricId: string;
  setCorrTargetMetricId: (id: string) => void;
  onOpenPairInScatter: (
    scope: 'teams' | 'players',
    metricXId: string,
    metricYId: string
  ) => void;
}

export default function ScatterCorrelationTab({
  enrichedTeams,
  players,
  teamCatalogMetrics,
  playerCatalogMetrics,
  playerAdvCache,
  heroicCache,
  zeroCostData,
  seasonToken,
  minGames,
  minMpg,
  isMetricAllowed,
  corrScope,
  setCorrScope,
  corrPackId,
  setCorrPackId,
  corrTargetMetricId,
  setCorrTargetMetricId,
  onOpenPairInScatter,
}: ScatterCorrelationTabProps) {
  const attachPlayerSnapshot = (p: PlayerSummary, tok: string) =>
    attachPlayerSnapshotData(p, tok, playerAdvCache, heroicCache, zeroCostData);

  // Qualified players snapshot matrix rows (computed on demand when Correlation tab uses Players)
  const correlationPlayersStats = useMemo(() => {
    if (corrScope !== 'players') return [];
    const neededIds = Array.from(
      new Set([...playerCatalogMetrics.map((m) => m.id), corrTargetMetricId])
    );

    const qualified = players.filter((p) => {
      if (p.games.length < Math.max(5, minGames)) return false;
      const avgMin = mean(p.games.map((g) => g.minutes));
      return avgMin >= Math.max(12, minMpg);
    });
    const sourcePlayers =
      qualified.length >= 15
        ? qualified
        : players.filter((p) => p.games.length >= 1);

    return sourcePlayers.map((p) => {
      const pSnap = attachPlayerSnapshot(p, seasonToken);
      const stats: Record<string, number | null> = {};
      for (const id of neededIds) {
        const def = findScatterMetric(id, 'player');
        stats[id] = resolvePlayerScatterMetricValue(pSnap, def.id, def.decimals);
      }
      return { id: p.id, stats };
    });
  }, [
    corrScope,
    corrTargetMetricId,
    playerCatalogMetrics,
    players,
    minGames,
    minMpg,
    playerAdvCache,
    heroicCache,
    zeroCostData,
    seasonToken,
  ]);

  const correlationTeamsStats = useMemo(
    () => enrichedTeams.map((t) => ({ id: t.id, stats: t.stats })),
    [enrichedTeams]
  );

  // Metadata + input rows for Multi-Scope, Multi-Pack 10-Layer Correlation Matrix
  const correlationMeta = useMemo(() => {
    
    const isPlayers = corrScope === 'players';
    const packs = isPlayers ? PLAYER_CORRELATION_PACKS : TEAM_CORRELATION_PACKS;
    const activePack = packs.find((p) => p.id === corrPackId) || packs[0];
    const entityStatsRows = isPlayers
      ? correlationPlayersStats
      : correlationTeamsStats;

    if (entityStatsRows.length < 3) return null;

    const allowedPackMetricIds = activePack.metricIds.filter((id) =>
      isMetricAllowed(id)
    );
    const effectivePackMetricIds =
      allowedPackMetricIds.length >= 2
        ? allowedPackMetricIds
        : (isPlayers ? playerCatalogMetrics : teamCatalogMetrics)
            .slice(0, 8)
            .map((m) => m.id);

    const metricDefs = effectivePackMetricIds.map((id) => {
      const def = findScatterMetric(id, isPlayers ? 'player' : 'team');
      return {
        id: def.id,
        label: def.shortLabel,
        fullLabel: def.label,
        desc: def.description,
        lowerIsBetter: def.lowerIsBetter,
      };
    });

    const targetDef = findScatterMetric(
      corrTargetMetricId,
      isPlayers ? 'player' : 'team'
    );

    const rankingSourceDefs = (
      isPlayers ? playerCatalogMetrics : teamCatalogMetrics
    )
      .filter((m) => m.id !== targetDef.id)
      .map((m) => ({
        id: m.id,
        label: m.shortLabel,
        fullLabel: m.label,
        desc: m.description,
        lowerIsBetter: m.lowerIsBetter,
      }));

    return {
      isPlayers,
      entityStatsRows,
      activePack,
      packs,
      targetDef,
      keyMetrics: metricDefs,
      rankingSourceDefs,
    };
  }, [
    corrScope,
    corrPackId,
    corrTargetMetricId,
    correlationTeamsStats,
    correlationPlayersStats,
    teamCatalogMetrics,
    playerCatalogMetrics,
    isMetricAllowed,
  ]);

  // Fase 10C: Matriz de correlación multicapa 16×16 calculada en Web Worker dedicado
  const [correlationWorkerResult, setCorrelationWorkerResult] = useState<{
    meta: NonNullable<typeof correlationMeta>;
    output: CorrelationMatrixOutput;
  } | null>(null);

  useEffect(() => {
    if (!correlationMeta) {
      
      setCorrelationWorkerResult(null);
      return;
    }

    let cancelled = false;
    const snapshotMeta = correlationMeta;

    void runCorrelationMatrixInWorker({
      entityStatsRows: snapshotMeta.entityStatsRows,
      metricDefs: snapshotMeta.keyMetrics,
      targetDef: {
        id: snapshotMeta.targetDef.id,
        lowerIsBetter: snapshotMeta.targetDef.lowerIsBetter,
      },
      rankingSourceDefs: snapshotMeta.rankingSourceDefs,
    }).then((output) => {
      if (cancelled) return;
      setCorrelationWorkerResult({ meta: snapshotMeta, output });
    }).catch(() => {
      // Ignore transient correlation worker errors and keep current UI responsive
    });

    return () => {
      cancelled = true;
    };
  }, [correlationMeta]);

  const correlationData = useMemo(() => {
    if (!correlationWorkerResult) return null;
    const { meta, output } = correlationWorkerResult;
    return {
      isPlayers: meta.isPlayers,
      sampleCount: output.sampleCount,
      activePack: meta.activePack,
      packs: meta.packs,
      targetDef: meta.targetDef,
      keyMetrics: meta.keyMetrics,
      matrix: output.matrix,
      topStrongestPairs: output.topStrongestPairs,
      targetRanking: output.targetRanking,
    };
  }, [correlationWorkerResult]);

  if (!correlationData) {
    return (
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-6 text-center text-xs text-slate-400">
        Calculando matriz de correlaciones multicapa...
      </div>
    );
  }

  return (
        <div className="space-y-4">
          {/* Controls Header: Scope (Teams vs Players) + Pack Selector (10 Layers) + Target Metric */}
          <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-orange-400" />
                  Matriz de Correlaciones Multicapa (10 Capas NBA.com)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Explora qué estadísticas están más conectadas matemáticamente entre sí. Haz click en cualquier celda o pareja destacada para abrirla en el gráfico 2D.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Scope switcher: Teams vs Players */}
                <div className="inline-flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setCorrScope('teams');
                      setCorrTargetMetricId('winPct');
                    }}
                    className={`min-h-[28px] px-3 py-1 rounded-md font-semibold transition-colors ${
                      corrScope === 'teams'
                        ? 'bg-orange-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Equipos NBA (30)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCorrScope('players');
                      setCorrTargetMetricId('gameScore');
                    }}
                    className={`min-h-[28px] px-3 py-1 rounded-md font-semibold transition-colors ${
                      corrScope === 'players'
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Jugadores NBA
                  </button>
                </div>

                {/* Target metric selector for ranking */}
                <div className="h-9 flex items-center gap-1.5 bg-[#0B1120] border border-[#1E293B] rounded-md px-2.5">
                  <span className="text-[10px] font-bold uppercase text-slate-400">
                    Comparar vs:
                  </span>
                  <select
                    value={corrTargetMetricId}
                    onChange={(e) => setCorrTargetMetricId(e.target.value)}
                    className="bg-transparent text-xs font-semibold text-orange-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75"
                  >
                    {(corrScope === 'teams'
                      ? [
                          { id: 'winPct', label: '% Victorias' },
                          { id: 'netRtg', label: 'NetRtg' },
                          { id: 'offRtg', label: 'OffRtg' },
                          { id: 'defRtg', label: 'DefRtg' },
                          { id: 'clWPct', label: '%V Clutch' },
                        ]
                      : [
                          { id: 'gameScore', label: 'Game Score (GmSc)' },
                          { id: 'points', label: 'Puntos (PTS)' },
                          { id: 'pie', label: 'PIE% Impacto' },
                          { id: 'tsPct', label: 'TS% Eficiencia' },
                          { id: 'netRtg', label: 'NetRtg (Impacto Neto)' },
                          { id: 'plusMinus', label: '+/- en pista' },
                        ]
                    ).map((opt) => (
                      <option key={opt.id} value={opt.id} className="bg-[#0B1120] text-slate-200">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* 4 Thematic Matrix Packs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-2 border-t border-[#1E293B]">
              {correlationData.packs.map((pack) => {
                const isActive = correlationData.activePack.id === pack.id;
                return (
                  <button
                    key={pack.id}
                    type="button"
                    onClick={() => setCorrPackId(pack.id)}
                    className={`p-2.5 text-left rounded-lg border transition-all text-xs ${
                      isActive
                        ? 'bg-orange-500/15 border-orange-500/60 text-orange-200'
                        : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:bg-[#182338]'
                    }`}
                  >
                    <span className="font-bold block truncate text-slate-100">{pack.label}</span>
                    <span className="text-[10px] text-slate-400 line-clamp-2 mt-0.5 leading-tight">
                      {pack.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Top 3 Auto-Discovered High-Correlation Pairs in Active Pack */}
          {correlationData.topStrongestPairs.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {correlationData.topStrongestPairs.map((pair, idx) => (
                <button
                  key={`${pair.idA}-${pair.idB}`}
                  type="button"
                  onClick={() => {
                    onOpenPairInScatter(correlationData.isPlayers ? 'players' : 'teams', pair.idA, pair.idB);
                  }}
                  className="bg-[#131C2E] hover:bg-[#182338] border border-emerald-500/30 hover:border-emerald-400/60 rounded-lg p-3.5 text-left transition-all space-y-1.5 group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] uppercase font-bold text-emerald-400 tracking-wider">
                      #{idx + 1} Correlación más fuerte del bloque
                    </span>
                    <span
                      className={`font-mono text-xs font-bold ${
                        pair.r >= 0 ? 'text-emerald-300' : 'text-sky-300'
                      }`}
                    >
                      r = {pair.r >= 0 ? `+${pair.r.toFixed(2)}` : pair.r.toFixed(2)}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-100 group-hover:text-orange-300 transition-colors">
                    {pair.labelA} vs {pair.labelB}
                  </h4>
                  <p className="text-[11px] text-slate-400 flex items-center justify-between">
                    <span>Click para abrir dispersión 2D</span>
                    <span className="font-mono">n = {pair.n}</span>
                  </p>
                </button>
              ))}
            </div>
          )}

          {/* Ranking of Factors Most Correlated with Target Metric */}
          <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] pb-2">
              <div>
                <h3 className="text-sm font-bold text-slate-100">
                  Métricas Más Correlacionadas con {correlationData.targetDef.shortLabel}
                </h3>
                <p className="text-xs text-slate-400">
                  Coeficiente de Pearson (r) · Haz click en cualquier barra para graficar esa métrica vs {correlationData.targetDef.shortLabel}
                </p>
              </div>
              <span className="text-[11px] font-mono text-orange-400">
                Muestra: {correlationData.sampleCount}{' '}
                {correlationData.isPlayers ? 'jugadores cualificados' : 'franquicias'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              {correlationData.targetRanking.map((factor) => {
                const isPositiveEffect = factor.effectiveImpact >= 0;
                const barWidth = Math.min(100, Math.round(factor.absR * 100));

                return (
                  <button
                    key={factor.id}
                    type="button"
                    onClick={() => {
                      onOpenPairInScatter(correlationData.isPlayers ? 'players' : 'teams', factor.id, correlationData.targetDef.id);
                    }}
                    className="p-2.5 bg-[#0B1120] hover:bg-[#182338] border border-[#1E293B] hover:border-orange-500/40 rounded-lg space-y-1.5 text-left transition-colors"
                  >
                    <div className="flex items-center justify-between text-xs gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-bold text-slate-200 truncate">{factor.label}</span>
                        {factor.lowerIsBetter && (
                          <span className="text-[10px] text-emerald-400 font-mono shrink-0">
                            (Menor mejor)
                          </span>
                        )}
                      </div>
                      <span
                        className={`font-mono font-bold shrink-0 ${
                          isPositiveEffect ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        r = {factor.rawR >= 0 ? `+${factor.rawR.toFixed(2)}` : factor.rawR.toFixed(2)}
                      </span>
                    </div>

                    <div className="w-full bg-[#1E293B] h-1.5 rounded overflow-hidden">
                      <div
                        className={`h-full rounded transition-all duration-300 ${
                          isPositiveEffect ? 'bg-emerald-500' : 'bg-rose-500'
                        }`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-slate-400 gap-2">
                      <span className="truncate">{factor.desc}</span>
                      <span className="font-mono shrink-0">Fuerza: {barWidth}%</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Full N x N Pearson Correlation Heatmap Matrix */}
          <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] pb-2">
              <div>
                <h3 className="text-sm font-bold text-slate-100">
                  Matriz Cruzada de Correlaciones ({correlationData.keyMetrics.length}×{correlationData.keyMetrics.length}) · {correlationData.activePack.label}
                </h3>
                <p className="text-xs text-slate-400">
                  Haz click en cualquier celda para cargar automáticamente ese par de métricas en el gráfico de{' '}
                  {correlationData.isPlayers ? 'jugadores' : 'equipos'}
                </p>
              </div>
              <div className="flex items-center gap-2 text-[10px] text-slate-400">
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded bg-emerald-500 inline-block" /> Positiva (+1.0)
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded bg-slate-700 inline-block" /> Neutra (0.0)
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded bg-rose-500 inline-block" /> Negativa (-1.0)
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-[11px] font-mono text-center border-collapse">
                <thead>
                  <tr className="border-b border-[#1E293B]">
                    <th className="p-2 text-left text-slate-400 font-sans sticky left-0 bg-[#131C2E] z-10">
                      Métrica
                    </th>
                    {correlationData.keyMetrics.map((m) => (
                      <th
                        key={m.id}
                        title={m.fullLabel}
                        className="p-1.5 text-slate-300 font-semibold whitespace-nowrap"
                      >
                        {m.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]/50">
                  {correlationData.matrix.map((row) => (
                    <tr key={row.metricA.id} className="hover:bg-[#182338]/40">
                      <td
                        title={row.metricA.fullLabel}
                        className="p-1.5 text-left font-sans font-bold text-slate-300 whitespace-nowrap sticky left-0 bg-[#131C2E] z-10 border-r border-[#1E293B]/60"
                      >
                        {row.metricA.label}
                        {row.metricA.lowerIsBetter && (
                          <span className="text-[10px] text-emerald-400 font-normal ml-1">⬇</span>
                        )}
                      </td>
                      {correlationData.keyMetrics.map((col) => {
                        const r = row.correlations[col.id] ?? 0;
                        const isSelf = row.metricA.id === col.id;

                        let bgClass = 'bg-slate-800/30 text-slate-400';
                        if (!isSelf) {
                          if (r >= 0.6) bgClass = 'bg-emerald-500/30 text-emerald-300 font-bold';
                          else if (r >= 0.3) bgClass = 'bg-emerald-500/15 text-emerald-400';
                          else if (r <= -0.6) bgClass = 'bg-rose-500/30 text-rose-300 font-bold';
                          else if (r <= -0.3) bgClass = 'bg-rose-500/15 text-rose-400';
                          else bgClass = 'bg-[#0B1120] text-slate-400';
                        } else {
                          bgClass = 'bg-orange-500/20 text-orange-400 font-bold';
                        }

                        return (
                          <td
                            key={col.id}
                            onClick={() => {
                              if (!isSelf) {
                                onOpenPairInScatter(correlationData.isPlayers ? 'players' : 'teams', col.id, row.metricA.id);
                              }
                            }}
                            title={`Graficar ${row.metricA.label} vs ${col.label} (r = ${r.toFixed(2)})`}
                            className={`p-1.5 transition-transform cursor-pointer hover:scale-105 border border-[#1E293B]/30 ${bgClass}`}
                          >
                            {isSelf ? '1.0' : r.toFixed(2)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
  );
}
