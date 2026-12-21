import { useMemo } from 'react';
import { Crown, Minus, Plus } from 'lucide-react';
import type {
  DraftHistoryPayload,
  ExperienceMode,
  InjuryPlayerReportItem,
  LeagueContractsPayload,
  NbaPlayerDossierAdvancedResponse,
  PlayerGameLog,
  PlayerSummary,
  RotationBeneficiaryItem,
  SearchPlayerResult,
  TeamInjuryRotationImpact,
  TeamSummary,
  WindowSize,
  ZeroCostMetricId,
  ZeroCostScope,
} from '../../types/nba';
import { computePlayerTakeaways } from '../../utils/analytics';
import {
  computePlainPlayerTakeaways,
  type LeagueBenchmarks,
} from '../../utils/humanize';
import {
  formatMetricNumber,
  PLAYER_METRICS_MAP,
  type InspectorReferenceMode,
  type OwnBaselineMode,
  type PlayerSamplePreset,
} from '../../utils/playerInspectorAnalytics';
import {
  CAREER_PACE_GAME_METRICS,
  formatCareerPaceValue,
  type CareerPaceSingleGameItem,
} from '../../utils/careerHighPaceConfig';
import type { InspectorStatScale } from '../../utils/nbaInspectorAllKpis';
import type { CareerHighKpiBadge } from '../CareerHistoryPanel';
import { InjuryStatusBadge } from '../InjuryStatusBadge';
import { InspectorAllNbaKpisPanel } from '../InspectorAllNbaKpisPanel';
import { MetricInfoTooltip } from '../MetricUiHelpers';
import { PlayerContractDraftSummaryStrip } from '../PlayerContractDraftPanel';
import { ReferenceSelectorBar } from './inspectorHelpers';
import { EntityMythsRealityBlock } from './EntityMythsRealityBlock';
import { ZeroCostInspectorBlock } from './ZeroCostInspectorBlock';

export interface PlayerOverviewTabProps {
  player: PlayerSummary;
  players: PlayerSummary[];
  teams: TeamSummary[];
  experienceMode: ExperienceMode;
  benchmarks: LeagueBenchmarks;
  windowSize: WindowSize;
  statScale: InspectorStatScale;
  setStatScale: (next: InspectorStatScale) => void;
  playerAdvancedDossier: NbaPlayerDossierAdvancedResponse | null;
  loadingAdvanced: boolean;
  playerNbaKpiKeys: string[];
  handleChangePlayerNbaKpiKeys: (next: string[]) => void;
  effectivePlayerDefaults: string[];
  playerAllKpisOpen: boolean;
  setPlayerAllKpisOpen: (open: boolean) => void;
  playerInjury: InjuryPlayerReportItem | null;
  playerTeamInjuryImpact: TeamInjuryRotationImpact | null;
  playerBeneficiaryOpportunity: RotationBeneficiaryItem | null;
  onSelectRosterPlayer: (p: SearchPlayerResult) => Promise<void> | void;
  activeCareerHighSummary: CareerHighKpiBadge[];
  activeCareerHighBeating: CareerHighKpiBadge[];
  activeCareerHighNear: CareerHighKpiBadge[];
  veteranSingleGameItems: CareerPaceSingleGameItem[];
  veteranSingleGameBeating: CareerPaceSingleGameItem[];
  veteranSingleGameNear: CareerPaceSingleGameItem[];
  playerCareerHighKpis: Record<string, CareerHighKpiBadge>;
  contractsData: LeagueContractsPayload | null;
  draftData: DraftHistoryPayload | null;
  contractsLoading: boolean;
  draftLoading: boolean;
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
  sampleSelection: {
    games: PlayerGameLog[];
    titleShort: string;
    subtitle: string;
    benchmarkScope: string;
    cutoffDateIso: string;
  };
  kpiRefMode: InspectorReferenceMode;
  setKpiRefMode: (mode: InspectorReferenceMode) => void;
  ownBaselineMode: OwnBaselineMode;
  setOwnBaselineMode: (mode: OwnBaselineMode) => void;
  ownCustomK: number;
  setOwnCustomK: (k: number) => void;
  ownBaselineSelection: {
    games: PlayerGameLog[];
    label: string;
    shortLabel: string;
  };
  setActiveInspectorTab: (
    tab: 'overview' | 'charts' | 'gamelog' | 'career' | 'contract_draft' | 'roster' | 'nba_lab'
  ) => void;
  onOpenZeroCostHub?: (scope: ZeroCostScope, metricId: ZeroCostMetricId) => void;
  onOpenMythsHub?: (
    entityType: 'team' | 'player',
    entityId: string,
    teamAbbr?: string
  ) => void;
}

export function PlayerOverviewTab({
  player,
  players,
  teams,
  experienceMode,
  benchmarks,
  windowSize,
  statScale,
  setStatScale,
  playerAdvancedDossier,
  loadingAdvanced,
  playerNbaKpiKeys,
  handleChangePlayerNbaKpiKeys,
  effectivePlayerDefaults,
  playerAllKpisOpen,
  setPlayerAllKpisOpen,
  playerInjury,
  playerTeamInjuryImpact,
  playerBeneficiaryOpportunity,
  onSelectRosterPlayer,
  activeCareerHighSummary,
  activeCareerHighBeating,
  activeCareerHighNear,
  veteranSingleGameItems,
  veteranSingleGameBeating,
  veteranSingleGameNear,
  playerCareerHighKpis,
  contractsData,
  draftData,
  contractsLoading,
  draftLoading,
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
  sampleSelection,
  kpiRefMode,
  setKpiRefMode,
  ownBaselineMode,
  setOwnBaselineMode,
  ownCustomK,
  setOwnCustomK,
  ownBaselineSelection,
  setActiveInspectorTab,
  onOpenZeroCostHub,
  onOpenMythsHub,
}: PlayerOverviewTabProps) {
  const setHoveredChartIdx = (_idx: number | null) => {};

  const playerContextualSplits = useMemo(() => {
    const buildSplitCard = (
      title: string,
      subset: PlayerGameLog[],
      showRecord = true
    ) => {
      if (subset.length === 0) {
        return {
          title,
          countLabel: '0 PJ',
          primaryLine: 'Sin partidos en este tramo',
          secondaryLine: '—',
        };
      }
      const wins = subset.filter((g) => g.result === 'W').length;
      const losses = subset.length - wins;
      const pts = PLAYER_METRICS_MAP.points.sliceValue(subset);
      const reb = PLAYER_METRICS_MAP.rebounds.sliceValue(subset);
      const ast = PLAYER_METRICS_MAP.assists.sliceValue(subset);
      const ts = PLAYER_METRICS_MAP.tsPct.sliceValue(subset);
      const pm = PLAYER_METRICS_MAP.plusMinus.sliceValue(subset);

      return {
        title,
        countLabel: showRecord
          ? `${subset.length} PJ · ${wins}-${losses}`
          : `${subset.length} PJ`,
        primaryLine: `${pts.toFixed(1)} PTS · ${reb.toFixed(1)} REB · ${ast.toFixed(1)} AST`,
        secondaryLine: `${ts.toFixed(1)}% TS · ${formatMetricNumber(pm, 1, '', true)} +/-`,
      };
    };

    return [
      buildSplitCard('En Casa', sampleGames.filter((g) => g.isHome), true),
      buildSplitCard('Fuera de Casa', sampleGames.filter((g) => !g.isHome), true),
      buildSplitCard('Con Descanso (≥1d)', sampleGames.filter((g) => !g.isBackToBack), true),
      buildSplitCard('Back-to-Back (0d)', sampleGames.filter((g) => g.isBackToBack), true),
      buildSplitCard('En Victorias', sampleGames.filter((g) => g.result === 'W'), false),
      buildSplitCard('En Derrotas', sampleGames.filter((g) => g.result === 'L'), false),
    ];
  }, [sampleGames]);

  const takeaways = useMemo(() => {
    const scopedPlayer: PlayerSummary = {
      ...player,
      games: sampleGames.length >= 2 ? sampleGames : allPlayerGames,
    };
    return experienceMode === 'simple'
      ? computePlainPlayerTakeaways(scopedPlayer, windowSize, benchmarks)
      : computePlayerTakeaways(scopedPlayer, windowSize);
  }, [player, sampleGames, allPlayerGames, experienceMode, windowSize, benchmarks]);

  return (
                <>
                  {/* PARTE MÉDICO / OPORTUNIDAD DE ROTACIÓN (Fase 12) */}
                  {player && playerInjury && (
                    <section className="bg-[#131C2E] border border-rose-500/30 rounded-lg p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-300">
                              Parte Médico Oficial
                            </span>
                            <InjuryStatusBadge injury={playerInjury} />
                          </div>
                          <p className="text-xs text-slate-200 leading-relaxed">
                            {playerInjury.detailEs}
                          </p>
                          <p className="text-[11px] text-slate-400 font-mono">
                            {playerInjury.returnDate
                              ? `Retorno est.: ${playerInjury.returnDate}`
                              : 'Retorno pendiente de reevaluación médica'}
                            {' · '}Impacto vacante est.: {playerInjury.minutesPg.toFixed(1)} MIN ·{' '}
                            {playerInjury.pointsPg.toFixed(1)} PTS · {playerInjury.usgPct.toFixed(1)}% USG
                          </p>
                        </div>
                      </div>

                      {playerTeamInjuryImpact &&
                        playerTeamInjuryImpact.beneficiaries.length > 0 && (
                          <div className="pt-2.5 border-t border-[#1E293B] space-y-2">
                            <div className="text-[11px] font-medium text-slate-400">
                              Quién absorbe sus minutos y Usage % en {player.teamAbbr}:
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                              {playerTeamInjuryImpact.beneficiaries
                                .slice(0, 3)
                                .map((ben) => (
                                  <button
                                    key={ben.playerId}
                                    type="button"
                                    onClick={() =>
                                      void onSelectRosterPlayer({
                                        id: ben.playerId,
                                        name: ben.name,
                                        teamAbbr: ben.teamAbbr,
                                        teamName: player.teamName,
                                        position: ben.position,
                                        headshotUrl: ben.headshotUrl,
                                      })
                                    }
                                    className="text-left bg-[#0B1120] hover:bg-[#182338] border border-[#1E293B] hover:border-emerald-500/40 rounded-md px-3 py-2 transition-colors"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-xs font-semibold text-slate-100 truncate">
                                        {ben.name}
                                      </span>
                                      <span className="text-[11px] font-mono font-semibold text-emerald-400 shrink-0">
                                        +{ben.projectedMinDelta.toFixed(1)}m
                                      </span>
                                    </div>
                                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                                      +{ben.projectedUsgDelta.toFixed(1)}% USG · +
                                      {ben.projectedPtsDelta.toFixed(1)} PTS
                                    </div>
                                  </button>
                                ))}
                            </div>
                          </div>
                        )}
                    </section>
                  )}

                  {player && !playerInjury && playerBeneficiaryOpportunity && (
                    <section className="bg-[#131C2E] border border-emerald-500/30 rounded-lg p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                          Oportunidad en Rotación por Bajas de {player.teamAbbr}
                        </span>
                        <span className="text-xs font-mono font-semibold text-emerald-300">
                          +{playerBeneficiaryOpportunity.projectedMinDelta.toFixed(1)} MIN · +
                          {playerBeneficiaryOpportunity.projectedUsgDelta.toFixed(1)}% USG · +
                          {playerBeneficiaryOpportunity.projectedPtsDelta.toFixed(1)} PTS
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {playerBeneficiaryOpportunity.roleShiftLabel}
                        {playerBeneficiaryOpportunity.triggeredBy.length > 0
                          ? ` (${playerBeneficiaryOpportunity.triggeredBy.map((t) => t.name).join(', ')})`
                          : ''}
                        . Proyección estimada:{' '}
                        <span className="font-mono text-slate-100">
                          {(
                            playerBeneficiaryOpportunity.baseMinutesPg +
                            playerBeneficiaryOpportunity.projectedMinDelta
                          ).toFixed(1)}{' '}
                          MIN
                        </span>{' '}
                        y{' '}
                        <span className="font-mono text-slate-100">
                          {(
                            playerBeneficiaryOpportunity.basePointsPg +
                            playerBeneficiaryOpportunity.projectedPtsDelta
                          ).toFixed(1)}{' '}
                          PTS
                        </span>
                        {playerBeneficiaryOpportunity.empiricalGamesWithout > 0
                          ? ` (muestra real sin lesionado: ${playerBeneficiaryOpportunity.empiricalGamesWithout} PJ)`
                          : ''}
                        .
                      </p>
                    </section>
                  )}

                  {/* BANDA RESUMEN EN RITMO DE RÉCORD PERSONAL (Fase 28) */}
                  {player &&
                    (activeCareerHighSummary.length > 0 ||
                      veteranSingleGameItems.length > 0) && (
                      <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5 sm:p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Crown
                              className={`w-4 h-4 shrink-0 ${
                                activeCareerHighBeating.length > 0 ||
                                veteranSingleGameBeating.length > 0
                                  ? 'text-emerald-400'
                                  : 'text-amber-400'
                              }`}
                            />
                            <div className="min-w-0">
                              <h3 className="text-xs font-semibold text-slate-100">
                                En ritmo de récord personal (2026-27)
                              </h3>
                              <p className="text-[11px] text-slate-400">
                                {[
                                  activeCareerHighBeating.length > 0
                                    ? `${activeCareerHighBeating.length} ${
                                        activeCareerHighBeating.length === 1
                                          ? 'promedio en récord'
                                          : 'promedios en récord'
                                      }`
                                    : null,
                                  activeCareerHighNear.length > 0
                                    ? `${activeCareerHighNear.length} a las puertas en promedio`
                                    : null,
                                  veteranSingleGameBeating.length > 0
                                    ? `${veteranSingleGameBeating.length} ${
                                        veteranSingleGameBeating.length === 1
                                          ? 'nuevo tope 1P'
                                          : 'nuevos topes 1P'
                                      }`
                                    : null,
                                  veteranSingleGameNear.length > 0
                                    ? `${veteranSingleGameNear.length} rozando tope 1P`
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveInspectorTab('career')}
                            className="text-[11px] font-semibold text-orange-400 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0"
                          >
                            Ver Trayectoria &amp; Highs →
                          </button>
                        </div>

                        {activeCareerHighSummary.length > 0 && (
                          <div className="pt-2 border-t border-[#1E293B]/80 space-y-1.5">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Promedios de temporada
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-2">
                              {activeCareerHighSummary.map((item) => {
                                const isNear = item.status === 'near';
                                const isTied = item.status === 'tied';
                                return (
                                  <div
                                    key={item.shortLabel}
                                    className="flex flex-col min-w-0"
                                  >
                                    <div className="flex items-baseline justify-between gap-1.5">
                                      <span className="text-[11px] font-semibold text-slate-200 truncate">
                                        {item.shortLabel}
                                      </span>
                                      <span
                                        className={`text-[10px] font-semibold whitespace-nowrap ${
                                          isNear
                                            ? 'text-amber-400'
                                            : 'text-emerald-400'
                                        }`}
                                      >
                                        {isNear
                                          ? 'A las puertas'
                                          : isTied
                                          ? 'Igualando'
                                          : 'Superando'}
                                      </span>
                                    </div>
                                    <div className="flex items-baseline gap-1.5 font-mono tabular-nums text-xs">
                                      <span className="font-bold text-slate-100">
                                        {item.currentFormatted}
                                      </span>
                                      <span className="text-[10px] text-slate-400 truncate">
                                        ant. {item.prevBestFormatted} ({item.prevBestSeason})
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {veteranSingleGameItems.length > 0 && (
                          <div className="pt-2 border-t border-[#1E293B]/80 space-y-1.5">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Topes de 1 partido en 2026-27
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-2">
                              {veteranSingleGameItems.map((item) => {
                                const spec = CAREER_PACE_GAME_METRICS.find(
                                  (m) => m.key === item.metricKey
                                );
                                const decimals = spec?.decimals ?? 0;
                                const isNear = item.status === 'near';
                                const isTied = item.status === 'tied';
                                return (
                                  <div
                                    key={item.metricKey}
                                    className="flex flex-col min-w-0"
                                  >
                                    <div className="flex items-baseline justify-between gap-1.5">
                                      <span className="text-[11px] font-semibold text-slate-200 truncate">
                                        {item.shortLabel} 1P
                                      </span>
                                      <span
                                        className={`text-[10px] font-semibold whitespace-nowrap ${
                                          isNear
                                            ? 'text-amber-400'
                                            : 'text-emerald-400'
                                        }`}
                                      >
                                        {isNear
                                          ? `A ${formatCareerPaceValue(
                                              item.gapToRecord,
                                              decimals
                                            )}`
                                          : isTied
                                          ? 'Igualado'
                                          : `+${formatCareerPaceValue(
                                              item.delta,
                                              decimals
                                            )} nuevo`}
                                      </span>
                                    </div>
                                    <div className="flex items-baseline gap-1.5 font-mono tabular-nums text-xs">
                                      <span className="font-bold text-slate-100">
                                        {formatCareerPaceValue(
                                          item.seasonBestValue,
                                          decimals
                                        )}
                                      </span>
                                      <span className="text-[10px] text-slate-400 truncate">
                                        vs CH {formatCareerPaceValue(item.prevCareerHigh, decimals)}
                                        {item.opponentAbbr ? ` · ${item.opponentAbbr}` : ''}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </section>
                    )}

                  {/* BANDA RESUMEN CONTRATO Y DRAFT (Fase 21) */}
                  {player && (
                    <PlayerContractDraftSummaryStrip
                      player={player}
                      contractsData={contractsData}
                      draftData={draftData}
                      loadingContracts={contractsLoading}
                      loadingDraft={draftLoading}
                      onOpenFullTab={() => setActiveInspectorTab('contract_draft')}
                    />
                  )}

                  {/* MASTER FILTER BAR: Configurable Sample Slider + Predefined Ranges */}
              <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-200">
                      Muestra de partidos y rango temporal
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {sampleSelection.subtitle}
                    </p>
                  </div>
                  <div className="font-mono tabular-nums text-xs text-orange-300 font-semibold whitespace-nowrap">
                    {sampleSelection.titleShort}
                  </div>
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
              </section>



              {/* UNIFIED PLAYER KPIs BLOCK (10 Capas + Media NBA / Datos propios · Personalizable) */}
              <InspectorAllNbaKpisPanel
                sectionId="inspector-player-all-nba-kpis"
                entityType="player"
                statScale={statScale}
                onChangeStatScale={setStatScale}
                player={player}
                players={players}
                teams={teams}
                playerDossier={playerAdvancedDossier}
                loadingAdvanced={loadingAdvanced}
                activeKeys={playerNbaKpiKeys}
                onChangeActiveKeys={handleChangePlayerNbaKpiKeys}
                defaultKeys={effectivePlayerDefaults}
                externalOpen={playerAllKpisOpen}
                onExternalOpenChange={setPlayerAllKpisOpen}
                sampleGames={sampleGames}
                referenceMode={kpiRefMode}
                ownBaselineGames={ownBaselineSelection.games}
                ownBaselineShortLabel={ownBaselineSelection.shortLabel}
                careerHighKpis={
                  samplePreset === 'season_2027' ? playerCareerHighKpis : undefined
                }
                onOpenCareerTab={() => setActiveInspectorTab('career')}
                title={
                  kpiRefMode === 'nba'
                    ? 'Nivel comparado frente a la Media de la NBA & KPIs Oficiales'
                    : 'Nivel comparado frente a sus Datos propios & KPIs Oficiales'
                }
                subtitle={`Muestra evaluada: ${sampleSelection.titleShort} · Marca blanca central = ${
                  kpiRefMode === 'nba'
                    ? 'promedio rotación NBA'
                    : ownBaselineSelection.shortLabel
                } · Personaliza entre todas las capas NBA.com.`}
                headerExtra={
                  <ReferenceSelectorBar
                    mode={kpiRefMode}
                    onChangeMode={setKpiRefMode}
                    ownMode={ownBaselineMode}
                    onChangeOwnMode={setOwnBaselineMode}
                    ownCustomK={ownCustomK}
                    maxGames={totalAvailableGames}
                    onChangeOwnCustomK={setOwnCustomK}
                    ownShortLabel={ownBaselineSelection.shortLabel}
                  />
                }
              />



              {/* SECTION 4: Desglose por contexto (Governed by active sample filter) */}
              <section className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                    <span>Desglose por contexto</span>
                    <MetricInfoTooltip helpKey="splitContext" align="left" />
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    Calculado sobre {sampleSelection.titleShort}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 bg-[#131C2E] border border-[#1E293B] rounded-lg">
                  {playerContextualSplits.map((sp, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 border-b sm:border-r border-[#1E293B] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-300">
                          {sp.title}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-slate-400">
                          {sp.countLabel}
                        </span>
                      </div>
                      <p className="text-xs font-semibold font-mono tabular-nums text-slate-100">
                        {sp.primaryLine}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-400">
                        {sp.secondaryLine}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              {/* Analytical Takeaways over sample */}
              {takeaways.length > 0 && (
                <section className="space-y-2.5">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Lecturas clave del tramo seleccionado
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
              )}

              {/* Perfil Avanzado · 10 Métricas Pro (Coste Cero — Fase 37A) */}
              <ZeroCostInspectorBlock
                entityType="player"
                entityId={player.id}
                teamAbbr={player.teamAbbr}
                onOpenZeroCostHub={onOpenZeroCostHub}
              />

              {/* Verificador Automático Mitos vs Realidad (Fase 38) */}
              <EntityMythsRealityBlock
                entityType="player"
                player={player}
                allTeams={teams}
                allPlayers={players}
                onOpenMythsHub={onOpenMythsHub}
              />
                </>
  );
}
