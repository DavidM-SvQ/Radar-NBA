import { useState, type ReactNode } from 'react';
import {
  ArrowRight,
  HeartPulse,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import type {
  FantasyAbsenceTier,
  FantasyInjurySeverity,
  FantasyManualLeagueState,
  FantasyWeekWindow,
  InjuriesRotationPayload,
} from '../../types/nba';
import { OFFICIAL_LEAGUE_RULES } from '../../utils/fantasyScoring';
import { PlayerAvatar } from '../NbaVisuals';
import type {
  InjuryRotationCardData,
  MyRosterEnrichedItem,
  StreamingRadarAlert,
  StreamingRoleBreakoutMeta,
  WeeklyLineupCoverageData,
} from './fantasyAssistantHelpers';

type RadarViewFilter = 'all' | 'chollos' | 'beneficiaries' | 'medical';

interface FantasyMarketRadarTabProps {
  leagueState: FantasyManualLeagueState;
  activeWeek: FantasyWeekWindow | null;
  myRosterEnriched: MyRosterEnrichedItem[];
  effectiveDropMember: MyRosterEnrichedItem | null;
  setSelectedDropPlayerId: (id: string) => void;
  weeklyLineupCoverage: WeeklyLineupCoverageData;
  streamingRadarAlerts: StreamingRadarAlert[];
  injuryWaiverOpportunities: InjuriesRotationPayload['topBeneficiaries'];
  injuryTierFilter: 'all' | 'punctual_b2b' | 'long_term';
  setInjuryTierFilter: (tier: 'all' | 'punctual_b2b' | 'long_term') => void;
  injuryRotationCards: InjuryRotationCardData[];
  roleBreakoutByPlayerId: Map<string, StreamingRoleBreakoutMeta>;
  onExecuteWaiverSwap: (addPlayerId: string, dropPlayerId?: string) => void;
  onFilterWaiversByBreakouts: () => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onOpenRadarMinutesUsage?: () => void;
  renderSeverityText: (
    severity: FantasyInjurySeverity,
    statusLabelEs?: string,
    absenceTier?: FantasyAbsenceTier,
    absenceLabelEs?: string
  ) => ReactNode;
  renderAvailabilityLabel: (playerId: string) => ReactNode;
}

export function FantasyMarketRadarTab({
  leagueState,
  activeWeek,
  myRosterEnriched,
  effectiveDropMember,
  setSelectedDropPlayerId,
  weeklyLineupCoverage,
  streamingRadarAlerts,
  injuryWaiverOpportunities,
  injuryTierFilter,
  setInjuryTierFilter,
  injuryRotationCards,
  roleBreakoutByPlayerId,
  onExecuteWaiverSwap,
  onFilterWaiversByBreakouts,
  onInspectEntity,
  onOpenRadarMinutesUsage,
  renderSeverityText,
  renderAvailabilityLabel,
}: FantasyMarketRadarTabProps) {
  const [radarFilter, setRadarFilter] = useState<RadarViewFilter>('all');

  const showChollos = radarFilter === 'all' || radarFilter === 'chollos';
  const showBeneficiaries =
    radarFilter === 'all' || radarFilter === 'beneficiaries';
  const showMedical = radarFilter === 'all' || radarFilter === 'medical';

  return (
    <div className="space-y-5 min-w-0 max-w-full">
      {/* Unified Radar Control Strip */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-3.5 min-w-0 max-w-full">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
              <span className="font-semibold text-emerald-400">
                Radar Unificado de Bajas y Chollos
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Huecos ({activeWeek?.label || 'Semana'}):{' '}
                <strong className="text-amber-300 font-mono tabular-nums">
                  {weeklyLineupCoverage.gapDaysSummaryLabel}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {streamingRadarAlerts.length} chollos · {injuryWaiverOpportunities.length} beneficiarios libres · {injuryRotationCards.length} alertas médicas
              </span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Reúne en un solo panel las rupturas de minutos y uso en agentes libres, los relevos beneficiados por lesiones y los partes médicos o riesgos de descanso en Back-to-Back.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onFilterWaiversByBreakouts}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-orange-500/15 border border-orange-500/45 hover:bg-orange-500/25 text-orange-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <span>Ver rupturas en tabla</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
            {onOpenRadarMinutesUsage && (
              <button
                type="button"
                onClick={onOpenRadarMinutesUsage}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#0B1120] border border-[#1E293B] hover:border-slate-600 text-slate-300 hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <span>Radar Min/Uso</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-[#1E293B] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Segmented Focus Filter */}
          <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg overflow-x-auto max-w-full">
            {(
              [
                { id: 'all', label: 'Todo el radar' },
                {
                  id: 'chollos',
                  label: `Chollos Min/Uso (${streamingRadarAlerts.length})`,
                },
                {
                  id: 'beneficiaries',
                  label: `Beneficiarios libres (${injuryWaiverOpportunities.length})`,
                },
                {
                  id: 'medical',
                  label: `Partes y B2B (${injuryRotationCards.length})`,
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRadarFilter(opt.id)}
                className={`min-h-[34px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  radarFilter === opt.id
                    ? 'bg-[#1E293B] text-orange-400 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Drop target selector for direct Add x Drop from Radar */}
          {myRosterEnriched.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
              <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">
                Corte al fichar:
              </span>
              <select
                value={effectiveDropMember?.player.id || ''}
                onChange={(e) => setSelectedDropPlayerId(e.target.value)}
                className="w-full sm:w-64 px-3 py-2 text-xs bg-[#0B1120] border border-[#1E293B] rounded-lg text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 focus:border-orange-500"
              >
                {myRosterEnriched
                  .slice()
                  .sort(
                    (a, b) =>
                      a.weekly.lockAdjustedFpts - b.weekly.lockAdjustedFpts
                  )
                  .map((r) => (
                    <option key={r.player.id} value={r.player.id}>
                      {r.player.name} ({r.player.teamAbbr}) ·{' '}
                      {r.weekly.lockAdjustedFpts.toFixed(1)} FPTS sem.
                    </option>
                  ))}
              </select>
            </div>
          )}
        </div>
      </section>

      {/* Block 1: Role Breakouts & Streaming Opportunities (Free Agents) */}
      {showChollos && (
        <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden divide-y divide-[#1E293B] min-w-0 max-w-full">
          <div className="px-4 py-3.5 bg-[#0F172A]/70 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Oportunidades de Streaming por Subida de Rol (Libres)</span>
              </h3>
              <p className="text-xs text-slate-400">
                Agentes libres con salto reciente en minutos y Usage % que además cubren huecos en tu semana activa.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              {streamingRadarAlerts.length} detectados
            </span>
          </div>

          {streamingRadarAlerts.length === 0 ? (
            <div className="p-6 text-xs text-slate-400 text-center">
              No se detectan agentes libres con ruptura positiva de minutos o uso en este momento.
            </div>
          ) : (
            <div className="divide-y divide-[#1E293B]/80">
              {streamingRadarAlerts
                .slice(0, 8)
                .map(({ item, meta, netWeekGain }) => (
                  <div
                    key={item.player.id}
                    className="px-4 py-3 hover:bg-[#182338] transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-start sm:items-center gap-3 min-w-0">
                      <PlayerAvatar
                        playerId={item.player.id}
                        name={item.player.name}
                        teamAbbr={item.player.teamAbbr}
                        size="sm"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              onInspectEntity('player', item.player.id)
                            }
                            className="font-semibold text-sm text-slate-100 hover:text-orange-400 transition-colors text-left"
                          >
                            {item.player.name}
                          </button>
                          <span className="font-mono text-slate-400">
                            {item.player.teamAbbr} · {item.player.position}
                          </span>
                          {meta.promotedToStarter && (
                            <>
                              <span className="text-slate-600" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-emerald-400 font-semibold">
                                Nuevo titular
                              </span>
                            </>
                          )}
                          {meta.radarVerified && meta.radarZScore !== null && (
                            <>
                              <span className="text-slate-600" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-mono tabular-nums text-orange-400">
                                Z {meta.radarZScore >= 0 ? '+' : ''}
                                {meta.radarZScore.toFixed(1)}
                              </span>
                            </>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2 text-[11px] font-mono tabular-nums text-slate-300">
                          <span>
                            MIN {meta.minSeason.toFixed(1)} →{' '}
                            <strong className="text-emerald-400">
                              {meta.minRecent.toFixed(1)}
                            </strong>{' '}
                            ({meta.minDelta >= 0 ? '+' : ''}
                            {meta.minDelta.toFixed(1)})
                          </span>
                          <span className="text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span>
                            USG {meta.usgSeason.toFixed(1)}% →{' '}
                            <strong className="text-slate-100">
                              {meta.usgRecent.toFixed(1)}%
                            </strong>{' '}
                            ({meta.usgDelta >= 0 ? '+' : ''}
                            {meta.usgDelta.toFixed(1)}%)
                          </span>
                          {meta.teammateOutName && (
                            <>
                              <span className="text-slate-600" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-sans text-amber-300">
                                Relevo por baja de {meta.teammateOutName}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4 shrink-0 font-mono tabular-nums">
                      <div className="text-left lg:text-right">
                        <span className="text-slate-200 font-semibold block">
                          {item.weekly.playableGamesEst}/
                          {item.teamSched.gamesCount} PJ est.
                          {meta.gapGamesCount > 0 && (
                            <span className="text-amber-300">
                              {' '}
                              · {meta.gapGamesCount} en huecos (
                              {meta.gapDayShortLabels.join(', ')})
                            </span>
                          )}
                        </span>
                        <span className="text-[11px] text-slate-400 font-sans">
                          {meta.sustainabilityLabel}
                        </span>
                      </div>

                      <div className="text-right min-w-[92px]">
                        <span className="font-bold text-orange-400 block">
                          {item.weekly.lockAdjustedFpts.toFixed(1)} FPTS
                        </span>
                        <span
                          className={`text-[11px] ${
                            netWeekGain >= 0
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                          }`}
                        >
                          {netWeekGain >= 0 ? '+' : ''}
                          {netWeekGain.toFixed(1)} vs corte
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          onExecuteWaiverSwap(
                            item.player.id,
                            effectiveDropMember?.player.id
                          )
                        }
                        className="min-h-[36px] px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 font-sans font-semibold text-xs transition-colors whitespace-nowrap shrink-0"
                      >
                        {myRosterEnriched.length >=
                        OFFICIAL_LEAGUE_RULES.maxContracts
                          ? 'Alta × Corte'
                          : 'Fichar'}
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </section>
      )}

      {/* Block 2: Injury-Driven Rotation Beneficiaries Free in League */}
      {showBeneficiaries && (
        <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden divide-y divide-[#1E293B] min-w-0 max-w-full">
          <div className="px-4 py-3.5 bg-[#0F172A]/70 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <HeartPulse className="w-4 h-4 text-rose-400 shrink-0" />
                <span>Beneficiarios de Lesiones Libres en tu Liga</span>
              </h3>
              <p className="text-xs text-slate-400">
                Jugadores disponibles en waivers que absorben minutos y volumen directo por bajas confirmadas en su equipo.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              {injuryWaiverOpportunities.length} libres
            </span>
          </div>

          {injuryWaiverOpportunities.length === 0 ? (
            <div className="p-6 text-xs text-slate-400 text-center">
              No hay beneficiarios directos de lesiones disponibles como agentes libres en este momento.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 divide-y md:divide-y-0 md:gap-px bg-[#1E293B]">
              {injuryWaiverOpportunities.map((ben) => (
                <div
                  key={ben.playerId}
                  className="bg-[#131C2E] hover:bg-[#182338] px-4 py-3.5 transition-colors flex flex-col justify-between gap-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onInspectEntity('player', ben.playerId)}
                      className="flex items-center gap-2.5 min-w-0 text-left group"
                    >
                      <PlayerAvatar
                        playerId={ben.playerId}
                        name={ben.name}
                        headshotUrl={ben.headshotUrl}
                        teamAbbr={ben.teamAbbr}
                        showTeamBadge
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-100 group-hover:text-orange-400 transition-colors truncate">
                          {ben.name}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {ben.teamAbbr} · {ben.position} · Libre
                        </div>
                      </div>
                    </button>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="text-xs font-bold text-orange-400">
                        +{ben.projectedFptsDelta.toFixed(1)} FPTS
                      </div>
                      <div className="text-[10px] text-emerald-400">
                        +{ben.projectedMinDelta.toFixed(1)}m · +
                        {ben.projectedUsgDelta.toFixed(1)}% USG
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#1E293B]/60">
                    <p className="text-[11px] text-slate-400 truncate">
                      {ben.roleShiftLabel}
                      {ben.triggeredBy.length > 0
                        ? ` · por ${ben.triggeredBy.map((t) => t.name).join(', ')}`
                        : ''}
                      {ben.empiricalGamesWithout > 0
                        ? ` · ${ben.empiricalGamesWithout} PJ sin baja`
                        : ''}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        onExecuteWaiverSwap(
                          ben.playerId,
                          effectiveDropMember?.player.id
                        )
                      }
                      className="px-2.5 py-1 rounded-md bg-[#0B1120] border border-[#1E293B] hover:border-orange-500/60 text-orange-300 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
                    >
                      {myRosterEnriched.length >=
                      OFFICIAL_LEAGUE_RULES.maxContracts
                        ? 'Alta × Corte'
                        : 'Fichar'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Block 3: Medical Alerts & B2B Lock Risk + Same-Team Replacements */}
      {showMedical && (
        <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 sm:p-5 space-y-4 min-w-0 max-w-full">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
            <div className="min-w-0 space-y-0.5">
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Partes Médicos, Riesgo B2B y Relevos de Rotación</span>
              </h3>
              <p className="text-xs text-slate-400">
                Distingue bajas puntuales o descansos en Back-to-Back frente a bajas de larga duración (0.0 PJ) y señala los compañeros sanos que ganan minutos.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg text-xs overflow-x-auto max-w-full shrink-0">
              {(
                [
                  { id: 'all', label: 'Todas las alertas' },
                  { id: 'punctual_b2b', label: 'Puntuales y B2B' },
                  { id: 'long_term', label: 'Larga duración (Out/IR)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setInjuryTierFilter(opt.id)}
                  className={`px-2.5 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                    injuryTierFilter === opt.id
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {injuryRotationCards.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              No se registran partes médicos ni alertas de descanso en este filtro.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {injuryRotationCards.map(
                ({ injItem, isOnMyRoster, beneficiaries }) => (
                  <div
                    key={injItem.player.id}
                    className={`bg-[#0B1120] border rounded-lg p-3.5 space-y-2.5 ${
                      isOnMyRoster ? 'border-rose-500/45' : 'border-[#1E293B]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <PlayerAvatar
                          playerId={injItem.player.id}
                          name={injItem.player.name}
                          teamAbbr={injItem.player.teamAbbr}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                onInspectEntity('player', injItem.player.id)
                              }
                              className="font-semibold text-sm text-slate-100 hover:text-orange-400 truncate text-left"
                            >
                              {injItem.player.name}
                            </button>
                            {isOnMyRoster && (
                              <span className="text-[11px] font-semibold text-orange-400 whitespace-nowrap">
                                · {leagueState.myTeamName}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-400 font-mono tabular-nums">
                            {injItem.player.teamAbbr} · {injItem.player.position}{' '}
                            · {injItem.stats.seasonAvgFpts.toFixed(1)} FPTS/PJ
                          </div>
                        </div>
                      </div>

                      <div className="text-right text-xs shrink-0">
                        {renderSeverityText(
                          injItem.severity,
                          injItem.injury?.statusLabelEs,
                          injItem.weekly.absenceTier,
                          injItem.weekly.absenceLabelEs
                        )}
                        <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                          {injItem.weekly.playableGamesEst}/
                          {injItem.teamSched.gamesCount} PJ est. ·{' '}
                          {injItem.weekly.lockAdjustedFpts.toFixed(1)} FPTS
                        </div>
                      </div>
                    </div>

                    {(injItem.injury?.detailEs ||
                      injItem.weekly.riskWarningEs) && (
                      <p className="text-xs text-slate-300">
                        {injItem.injury?.detailEs
                          ? `Parte médico: ${injItem.injury.detailEs}`
                          : injItem.weekly.riskWarningEs}
                      </p>
                    )}

                    {beneficiaries.length > 0 && (
                      <div className="pt-2 border-t border-[#1E293B] space-y-1.5">
                        <p className="text-[11px] text-slate-400">
                          Compañeros sanos que suben rotación (
                          {injItem.player.teamAbbr}):
                        </p>
                        {beneficiaries.map((ben) => {
                          const benBreakout = roleBreakoutByPlayerId.get(
                            ben.player.id
                          );
                          return (
                            <div
                              key={ben.player.id}
                              className="flex items-center justify-between gap-2 text-xs"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  onInspectEntity('player', ben.player.id)
                                }
                                className="text-slate-200 hover:text-orange-400 font-medium truncate text-left"
                              >
                                {ben.player.name} ({ben.player.position}) ·{' '}
                                {renderAvailabilityLabel(ben.player.id)}
                                {benBreakout && (
                                  <span className="text-emerald-400 font-mono tabular-nums ml-1">
                                    · +{benBreakout.minDelta.toFixed(1)} MIN
                                  </span>
                                )}
                              </button>
                              <span className="font-mono tabular-nums text-slate-300 shrink-0">
                                {ben.stats.last5AvgFpts.toFixed(1)} FPTS (5P) ·{' '}
                                {ben.teamSched.gamesCount} PJ
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
