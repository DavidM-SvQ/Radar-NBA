import { FlaskConical } from 'lucide-react';
import type {
  NbaAdvancedBenchmarkStat,
  NbaTeamDossierAdvancedResponse,
  SearchPlayerResult,
  TeamSummary,
} from '../../types/nba';
import {
  ClutchAndDefensePanel,
  FourFactorsFullPanel,
  HeroicShotsPanel,
  OnOffSplitsPanel,
  PlaytypesPanel,
  ScoringSplitsPanel,
  ShotZonesCourtPanel,
  TeamLineupsPanel,
  ViolationsPanel,
} from '../NbaAdvancedModules';

export interface TeamNbaLabTabProps {
  team: TeamSummary;
  teamAdvancedDossier: NbaTeamDossierAdvancedResponse | null;
  loadingAdvanced: boolean;
  chartLeagueBenchmarks: Record<string, NbaAdvancedBenchmarkStat>;
  showHeroicBadges: boolean;
  onOpenLineupLab?: (teamId: string) => void;
  onSelectRosterPlayer: (p: SearchPlayerResult) => Promise<void> | void;
}

export default function TeamNbaLabTab({
  team,
  teamAdvancedDossier,
  loadingAdvanced,
  chartLeagueBenchmarks,
  showHeroicBadges,
  onOpenLineupLab,
  onSelectRosterPlayer,
}: TeamNbaLabTabProps) {
  return (
                <section className="space-y-6">
                  {loadingAdvanced && !teamAdvancedDossier ? (
                    <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-8 text-center text-xs text-slate-400">
                      Cargando estadísticas avanzadas oficiales de NBA.com...
                    </div>
                  ) : (
                    <>
                      {teamAdvancedDossier?.shotZones && (
                        <ShotZonesCourtPanel
                          zones={teamAdvancedDossier.shotZones}
                          title={`Mapa Colectivo de Tiro por Zonas: ${team.name}`}
                          subtitle={`Temporada 2026-27 · Promedios Oficiales de Franquicia`}
                        />
                      )}

                      {Boolean(teamAdvancedDossier?.playtypesOff?.length || teamAdvancedDossier?.playtypesDef?.length) && (
                        <PlaytypesPanel
                          playtypes={{
                            entityId: team.id,
                            entityName: team.name,
                            teamId: team.id,
                            teamAbbr: team.abbreviation,
                            gp: (team.wins + team.losses) || team.games?.length || 0,
                            totalPossOff: 0,
                            topPlayTypeOff: teamAdvancedDossier?.playtypesOff?.[0] || null,
                            topPlayTypeDef: teamAdvancedDossier?.playtypesDef?.[0] || null,
                            offensive: teamAdvancedDossier?.playtypesOff || [],
                            defensive: teamAdvancedDossier?.playtypesDef || [],
                          }}
                          entityName={team.name}
                          entityType="team"
                        />
                      )}

                      <ClutchAndDefensePanel
                        clutch={teamAdvancedDossier?.clutch}
                        defenseHustle={teamAdvancedDossier?.defenseHustle}
                        tracking={teamAdvancedDossier?.tracking}
                        entityName={team.name}
                        leagueBenchmarks={chartLeagueBenchmarks}
                      />

                      {teamAdvancedDossier?.fourFactors && (
                        <FourFactorsFullPanel
                          fourFactors={teamAdvancedDossier.fourFactors}
                          entityName={team.name}
                          leagueBenchmarks={chartLeagueBenchmarks}
                        />
                      )}

                      {teamAdvancedDossier?.scoring && (
                        <ScoringSplitsPanel
                          scoring={teamAdvancedDossier.scoring}
                          entityName={team.name}
                          leagueBenchmarks={chartLeagueBenchmarks}
                        />
                      )}

                      {teamAdvancedDossier?.violations && (
                        <ViolationsPanel
                          violations={teamAdvancedDossier.violations}
                          entityName={team.name}
                          leagueBenchmarks={chartLeagueBenchmarks}
                        />
                      )}

                      {onOpenLineupLab && (
                        <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-0.5 min-w-0">
                            <p className="text-xs font-semibold text-slate-100">
                              ¿Quieres combinar quintetos, comparar A vs B o ver la matriz de sinergias de {team.abbreviation}?
                            </p>
                            <p className="text-[11px] text-slate-400">
                              Abre el Laboratorio de Quintetos y Sinergias On/Off con {team.name} preseleccionado.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenLineupLab(team.id)}
                            className="min-h-[34px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-orange-500 text-slate-950 text-xs font-semibold hover:bg-orange-400 transition-colors whitespace-nowrap shrink-0"
                          >
                            <FlaskConical className="w-3.5 h-3.5" />
                            <span>Abrir en Laboratorio On/Off</span>
                          </button>
                        </div>
                      )}

                      {teamAdvancedDossier?.onOffSplits && teamAdvancedDossier.onOffSplits.length > 0 && (
                        <OnOffSplitsPanel
                          splits={teamAdvancedDossier.onOffSplits}
                          title={`Impacto On / Off Court de la Plantilla (${team.abbreviation})`}
                          leagueBenchmarks={chartLeagueBenchmarks}
                        />
                      )}

                      <TeamLineupsPanel
                        lineups5={teamAdvancedDossier?.lineups5}
                        lineups3={teamAdvancedDossier?.lineups3}
                        lineups2={teamAdvancedDossier?.lineups2}
                        teamAbbr={team.abbreviation}
                        onInspectPlayer={(pId, pName) => {
                          void onSelectRosterPlayer({
                            id: pId,
                            name: pName || pId,
                            teamAbbr: team.abbreviation,
                            position: '',
                          });
                        }}
                      />

                      {showHeroicBadges && (
                        <HeroicShotsPanel
                          shots={teamAdvancedDossier?.heroicShots || []}
                          entityName={team.name}
                          entityType="team"
                          onInspectPlayer={(pId, pName) => {
                            void onSelectRosterPlayer({
                              id: pId,
                              name: pName || pId,
                              teamAbbr: team.abbreviation,
                              position: '',
                            });
                          }}
                        />
                      )}
                    </>
                  )}
                </section>
  );
}
