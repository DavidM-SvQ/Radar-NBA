import { useMemo } from 'react';
import type {
  NbaTeamDossierAdvancedResponse,
  PlayerSummary,
  SearchPlayerResult,
  TeamInjuryRotationImpact,
  TeamSummary,
} from '../../types/nba';
import { mean, round1 } from '../../utils/analytics';
import { getImpactTierMeta } from '../../utils/injuriesClient';
import type { InspectorStatScale } from '../../utils/nbaInspectorAllKpis';
import type { CareerHighKpiBadge } from '../CareerHistoryPanel';
import { InjuryStatusBadge } from '../InjuryStatusBadge';
import { InspectorAllNbaKpisPanel } from '../InspectorAllNbaKpisPanel';
import { MetricInfoTooltip } from '../MetricUiHelpers';
import { TeamSeasonLeadersPanel } from '../TeamSeasonLeadersPanel';
import { KpiPercentileCard } from './inspectorHelpers';

export interface TeamOverviewTabProps {
  team: TeamSummary;
  players: PlayerSummary[];
  teams: TeamSummary[];
  statScale: InspectorStatScale;
  setStatScale: (next: InspectorStatScale) => void;
  teamAdvancedDossier: NbaTeamDossierAdvancedResponse | null;
  loadingAdvanced: boolean;
  teamNbaKpiKeys: string[];
  handleChangeTeamNbaKpiKeys: (next: string[]) => void;
  effectiveTeamDefaults: string[];
  teamAllKpisOpen: boolean;
  setTeamAllKpisOpen: (open: boolean) => void;
  teamInjuryImpact: TeamInjuryRotationImpact | null;
  teamCareerHighKpis: Record<string, CareerHighKpiBadge>;
  onSelectRosterPlayer: (p: SearchPlayerResult) => Promise<void> | void;
  setActiveInspectorTab: (
    tab: 'overview' | 'charts' | 'gamelog' | 'career' | 'contract_draft' | 'roster' | 'nba_lab'
  ) => void;
}

export function TeamOverviewTab({
  team,
  players,
  teams,
  statScale,
  setStatScale,
  teamAdvancedDossier,
  loadingAdvanced,
  teamNbaKpiKeys,
  handleChangeTeamNbaKpiKeys,
  effectiveTeamDefaults,
  teamAllKpisOpen,
  setTeamAllKpisOpen,
  teamInjuryImpact,
  teamCareerHighKpis,
  onSelectRosterPlayer,
  setActiveInspectorTab,
}: TeamOverviewTabProps) {
  const leagueTeamStats = useMemo(() => {
    if (!teams || teams.length === 0) return {};
    return {
      efgPct: teams
        .map((t) => t.efgPct)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0),
      tovPct: teams
        .map((t) => t.tovPct)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0),
      orebPct: teams
        .map((t) => t.orebPct)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0),
      ftRate: teams
        .map((t) => t.ftRate)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0),
    };
  }, [teams]);

  const teamDeanFactors = useMemo(() => {
    const sumFgm = team.games.reduce((s, g) => s + (g.fgm || 0), 0);
    const sumFga = team.games.reduce((s, g) => s + (g.fga || 0), 0);
    const sumFg3m = team.games.reduce((s, g) => s + (g.fg3m || 0), 0);
    const sumFta = team.games.reduce((s, g) => s + (g.fta || 0), 0);
    const sumTov = team.games.reduce((s, g) => s + (g.tov || 0), 0);
    const sumOreb = team.games.reduce((s, g) => s + (g.oreb || 0), 0);

    const efg =
      typeof team.efgPct === 'number' && team.efgPct > 0
        ? team.efgPct
        : typeof team.advanced?.efgPct === 'number' && team.advanced.efgPct > 0
        ? team.advanced.efgPct
        : sumFga > 0
        ? round1(((sumFgm + 0.5 * sumFg3m) / sumFga) * 100)
        : 0;

    const poss = sumFga + 0.44 * sumFta + sumTov;
    const tov =
      typeof team.tovPct === 'number' && team.tovPct > 0
        ? team.tovPct
        : typeof team.advanced?.tovPct === 'number' && team.advanced.tovPct > 0
        ? team.advanced.tovPct
        : poss > 0
        ? round1((sumTov / poss) * 100)
        : 0;

    const oreb =
      typeof team.orebPct === 'number' && team.orebPct > 0
        ? team.orebPct
        : typeof team.advanced?.orebPct === 'number' && team.advanced.orebPct > 0
        ? team.advanced.orebPct
        : team.games.length > 0 && sumFga > 0
        ? round1((sumOreb / (sumOreb + Math.max(1, sumFga * 0.34))) * 100)
        : 0;

    const ftr =
      typeof team.ftRate === 'number' && team.ftRate > 0
        ? team.ftRate
        : sumFga > 0
        ? Math.round((sumFta / sumFga) * 1000) / 1000
        : 0;

    return { efgPct: efg, tovPct: tov, orebPct: oreb, ftRate: ftr };
  }, [team]);

  return (
                <>
                  {/* ENFERMERÍA Y REAJUSTE DE ROTACIÓN (Fase 12) */}
                  {teamInjuryImpact && teamInjuryImpact.totalInjured > 0 && (
                    <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 sm:p-5 space-y-3.5 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] pb-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-bold text-slate-100">
                              Enfermería y Reajuste de Rotación
                            </h3>
                            <span
                              className={`text-[11px] font-semibold ${
                                getImpactTierMeta(teamInjuryImpact.impactTier).textClass
                              }`}
                            >
                              · {getImpactTierMeta(teamInjuryImpact.impactTier).label}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400">
                            {teamInjuryImpact.outOrIrCount} bajas confirmadas (Out/IR) y{' '}
                            {teamInjuryImpact.questionableOrDtdCount} en duda · Carga vacante estimada:{' '}
                            <span className="font-mono text-slate-200">
                              -{teamInjuryImpact.vacatedMinutes.toFixed(0)} MIN
                            </span>
                            ,{' '}
                            <span className="font-mono text-slate-200">
                              -{teamInjuryImpact.vacatedPoints.toFixed(1)} PTS
                            </span>
                            ,{' '}
                            <span className="font-mono text-slate-200">
                              -{teamInjuryImpact.vacatedUsage.toFixed(1)}% USG
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Jugadores en parte médico ({teamInjuryImpact.injuries.length})
                          </div>
                          <div className="divide-y divide-[#1E293B] bg-[#0B1120] border border-[#1E293B] rounded-md">
                            {teamInjuryImpact.injuries.slice(0, 6).map((inj) => (
                              <div
                                key={`${inj.id}-${inj.name}`}
                                className="px-3 py-2 flex items-start justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {inj.playerId ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void onSelectRosterPlayer({
                                            id: inj.playerId!,
                                            name: inj.name,
                                            teamAbbr: inj.teamAbbr,
                                            teamName: team.name,
                                            position: inj.position,
                                            headshotUrl: inj.headshotUrl,
                                          })
                                        }
                                        className="font-semibold text-slate-100 hover:text-orange-400 transition-colors text-left"
                                      >
                                        {inj.name}
                                      </button>
                                    ) : (
                                      <span className="font-semibold text-slate-100">
                                        {inj.name}
                                      </span>
                                    )}
                                    <InjuryStatusBadge injury={inj} compact />
                                  </div>
                                  <div className="text-[11px] text-slate-400 truncate mt-0.5">
                                    {inj.detailEs}
                                    {inj.returnDate ? ` · Retorno: ${inj.returnDate}` : ''}
                                  </div>
                                </div>
                                <div className="text-right font-mono text-[11px] text-slate-300 shrink-0">
                                  {inj.minutesPg > 0 ? `${inj.minutesPg.toFixed(1)}m` : '—'}
                                  {inj.pointsPg > 0 ? ` · ${inj.pointsPg.toFixed(1)}p` : ''}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                            Beneficiarios directos en la rotación
                          </div>
                          {teamInjuryImpact.beneficiaries.length === 0 ? (
                            <div className="bg-[#0B1120] border border-[#1E293B] rounded-md p-3 text-xs text-slate-400">
                              Sin reajuste significativo de minutos con el parte actual.
                            </div>
                          ) : (
                            <div className="divide-y divide-[#1E293B] bg-[#0B1120] border border-[#1E293B] rounded-md">
                              {teamInjuryImpact.beneficiaries.slice(0, 4).map((ben) => (
                                <button
                                  key={ben.playerId}
                                  type="button"
                                  onClick={() =>
                                    void onSelectRosterPlayer({
                                      id: ben.playerId,
                                      name: ben.name,
                                      teamAbbr: ben.teamAbbr,
                                      teamName: team.name,
                                      position: ben.position,
                                      headshotUrl: ben.headshotUrl,
                                    })
                                  }
                                  className="w-full text-left px-3 py-2 hover:bg-[#182338] transition-colors flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="min-w-0">
                                    <div className="font-semibold text-slate-100 truncate">
                                      {ben.name}{' '}
                                      <span className="text-[11px] font-normal text-slate-400">
                                        ({ben.position})
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-slate-400 truncate">
                                      {ben.roleShiftLabel}
                                      {ben.triggeredBy.length > 0
                                        ? ` · por ${ben.triggeredBy.map((t) => t.name).join(', ')}`
                                        : ''}
                                    </div>
                                  </div>
                                  <div className="text-right font-mono text-[11px] shrink-0">
                                    <div className="text-emerald-400 font-semibold">
                                      +{ben.projectedMinDelta.toFixed(1)}m · +
                                      {ben.projectedUsgDelta.toFixed(1)}% USG
                                    </div>
                                    <div className="text-orange-300">
                                      +{ben.projectedPtsDelta.toFixed(1)} PTS
                                    </div>
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </section>
                  )}

                  {/* 0.5. TEAM SEASON LEADERS BLOCK */}
                  <TeamSeasonLeadersPanel
                    team={team}
                    players={players}
                    onOffSplits={teamAdvancedDossier?.onOffSplits}
                    onSelectPlayer={(leaderPlayer) =>
                      void onSelectRosterPlayer({
                        id: leaderPlayer.id,
                        name: leaderPlayer.name,
                        teamAbbr: leaderPlayer.teamAbbr || team.abbreviation,
                        teamName: team.name,
                        position: leaderPlayer.position,
                        headshotUrl: leaderPlayer.headshotUrl,
                      })
                    }
                  />

                  {/* 1. DEAN OLIVER 4 FACTORS BLOCK (FIRST) */}
                  <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 sm:p-5 space-y-4 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] pb-3">
                      <div>
                        <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                          <span>Cuatro Factores de Dean Oliver</span>
                          <MetricInfoTooltip helpKey="four_factors" align="left" />
                        </h3>
                        <p className="text-xs text-slate-400">
                          Los 4 pilares estadísticos que determinan el éxito colectivo en la NBA
                        </p>
                      </div>
                      <span className="text-xs font-mono text-orange-400 font-semibold px-2.5 py-1 bg-orange-500/10 border border-orange-500/30 rounded-lg">
                        Modelo Dean Oliver
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <KpiPercentileCard
                        label="1. Eficiencia Tiro (eFG%)"
                        value={`${teamDeanFactors.efgPct.toFixed(1)}%`}
                        numericVal={teamDeanFactors.efgPct}
                        allLeagueVals={leagueTeamStats.efgPct || []}
                        nbaMean={
                          leagueTeamStats.efgPct?.length
                            ? round1(mean(leagueTeamStats.efgPct))
                            : teamDeanFactors.efgPct
                        }
                        helpKey="efgPct"
                        decimals={1}
                        suffix="%"
                      />

                      <KpiPercentileCard
                        label="2. Pérdidas (TOV%)"
                        value={`${teamDeanFactors.tovPct.toFixed(1)}%`}
                        numericVal={teamDeanFactors.tovPct}
                        allLeagueVals={leagueTeamStats.tovPct || []}
                        nbaMean={
                          leagueTeamStats.tovPct?.length
                            ? round1(mean(leagueTeamStats.tovPct))
                            : teamDeanFactors.tovPct
                        }
                        helpKey="tovPct"
                        decimals={1}
                        suffix="%"
                        lowerIsBetter
                      />

                      <KpiPercentileCard
                        label="3. Reb. Ofensivo (OREB%)"
                        value={`${teamDeanFactors.orebPct.toFixed(1)}%`}
                        numericVal={teamDeanFactors.orebPct}
                        allLeagueVals={leagueTeamStats.orebPct || []}
                        nbaMean={
                          leagueTeamStats.orebPct?.length
                            ? round1(mean(leagueTeamStats.orebPct))
                            : teamDeanFactors.orebPct
                        }
                        helpKey="orebPct"
                        decimals={1}
                        suffix="%"
                      />

                      <KpiPercentileCard
                        label="4. Tiros Libres (FT Rate)"
                        value={teamDeanFactors.ftRate.toFixed(2)}
                        numericVal={teamDeanFactors.ftRate}
                        allLeagueVals={leagueTeamStats.ftRate || []}
                        nbaMean={
                          leagueTeamStats.ftRate?.length
                            ? Math.round(mean(leagueTeamStats.ftRate) * 100) / 100
                            : teamDeanFactors.ftRate
                        }
                        helpKey="ftRate"
                        decimals={2}
                      />
                    </div>
                  </section>

                  {/* 2. UNIFIED TEAM KPIs & NBA PERCENTILES BLOCK (10 Capas Personalizable) */}
                  <InspectorAllNbaKpisPanel
                    sectionId="inspector-team-all-nba-kpis"
                    entityType="team"
                    statScale={statScale}
                    onChangeStatScale={setStatScale}
                    team={team}
                    players={players}
                    teams={teams}
                    teamDossier={teamAdvancedDossier}
                    loadingAdvanced={loadingAdvanced}
                    activeKeys={teamNbaKpiKeys}
                    onChangeActiveKeys={handleChangeTeamNbaKpiKeys}
                    defaultKeys={effectiveTeamDefaults}
                    externalOpen={teamAllKpisOpen}
                    onExternalOpenChange={setTeamAllKpisOpen}
                    careerHighKpis={teamCareerHighKpis}
                    onOpenCareerTab={() => setActiveInspectorTab('career')}
                    title="KPIs Colectivos, Percentiles NBA & Oficiales NBA.com (10 Capas · Personalizable)"
                    subtitle="Estadísticas colectivas con percentil frente a las 30 franquicias y media NBA. Personaliza qué KPIs mostrar o explora las 10 capas."
                    headerExtra={
                      <span className="text-xs font-mono text-orange-400 font-semibold px-2.5 py-1 bg-orange-500/10 border border-orange-500/30 rounded-lg whitespace-nowrap">
                        Balance {team.wins}-{team.losses} (Win% {(team.winPct * 100).toFixed(1)}%)
                      </span>
                    }
                  />
                </>
  );
}
