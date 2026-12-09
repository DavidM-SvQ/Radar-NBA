import type {
  NbaAdvancedBenchmarkStat,
  NbaPlayerDossierAdvancedResponse,
  PlayerSummary,
} from '../../types/nba';
import { formatSigned } from '../../utils/analytics';
import { evaluateReferenceComparison } from '../../utils/playerInspectorAnalytics';
import { MetricInfoTooltip } from '../MetricUiHelpers';
import {
  ClutchAndDefensePanel,
  FourFactorsFullPanel,
  HeroicShotsPanel,
  PlaytypesPanel,
  ScoringSplitsPanel,
  ShotZonesCourtPanel,
  ViolationsPanel,
} from '../NbaAdvancedModules';

export interface PlayerNbaLabTabProps {
  player: PlayerSummary;
  playerAdvancedDossier: NbaPlayerDossierAdvancedResponse | null;
  loadingAdvanced: boolean;
  chartLeagueBenchmarks: Record<string, NbaAdvancedBenchmarkStat>;
  showHeroicBadges: boolean;
}

export default function PlayerNbaLabTab({
  player,
  playerAdvancedDossier,
  loadingAdvanced,
  chartLeagueBenchmarks,
  showHeroicBadges,
}: PlayerNbaLabTabProps) {
  return (
                <section className="space-y-6">
                  {loadingAdvanced && !playerAdvancedDossier ? (
                    <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-8 text-center text-xs text-slate-400">
                      Cargando estadísticas avanzadas oficiales de NBA.com...
                    </div>
                  ) : (
                    <>
                      {playerAdvancedDossier?.shotZones && (
                        <ShotZonesCourtPanel
                          zones={playerAdvancedDossier.shotZones}
                          title={`Mapa de Tiro por Zonas: ${player.name}`}
                          subtitle={`Temporada 2026-27 · ${player.teamName || player.teamAbbr}`}
                        />
                      )}

                      {Boolean(playerAdvancedDossier?.playtypesOff?.length || playerAdvancedDossier?.playtypesDef?.length) && (
                        <PlaytypesPanel
                          playtypes={{
                            entityId: player.id,
                            entityName: player.name,
                            teamId: player.teamId || '',
                            teamAbbr: player.teamAbbr,
                            gp: player.gamesPlayed || 0,
                            totalPossOff: 0,
                            topPlayTypeOff: playerAdvancedDossier?.playtypesOff?.[0] || null,
                            topPlayTypeDef: playerAdvancedDossier?.playtypesDef?.[0] || null,
                            offensive: playerAdvancedDossier?.playtypesOff || [],
                            defensive: playerAdvancedDossier?.playtypesDef || [],
                          }}
                          entityName={player.name}
                          entityType="player"
                        />
                      )}

                      <ClutchAndDefensePanel
                        clutch={playerAdvancedDossier?.clutch}
                        defenseHustle={playerAdvancedDossier?.defenseHustle}
                        tracking={playerAdvancedDossier?.tracking}
                        entityName={player.name}
                        leagueBenchmarks={chartLeagueBenchmarks}
                      />

                      {showHeroicBadges && (
                        <HeroicShotsPanel
                          shots={playerAdvancedDossier?.heroicShots || []}
                          entityName={player.name}
                          entityType="player"
                        />
                      )}

                      {playerAdvancedDossier?.scoring && (
                        <ScoringSplitsPanel
                          scoring={playerAdvancedDossier.scoring}
                          entityName={player.name}
                          leagueBenchmarks={chartLeagueBenchmarks}
                        />
                      )}

                      {playerAdvancedDossier?.fourFactors && (
                        <FourFactorsFullPanel
                          fourFactors={playerAdvancedDossier.fourFactors}
                          entityName={player.name}
                          leagueBenchmarks={chartLeagueBenchmarks}
                        />
                      )}

                      {playerAdvancedDossier?.violations && (
                        <ViolationsPanel
                          violations={playerAdvancedDossier.violations}
                          entityName={player.name}
                          leagueBenchmarks={chartLeagueBenchmarks}
                        />
                      )}

                      {playerAdvancedDossier?.onOffSplit && (
                        <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 sm:p-5 space-y-3">
                          <div className="border-b border-[#1E293B] pb-2.5">
                            <h4 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                              <span>Impacto Individual On / Off Court</span>
                              <MetricInfoTooltip helpKey="onOffSwing" />
                            </h4>
                            <p className="text-xs text-slate-400">
                              Diferencial colectivo con {player.name} en pista (ON) vs banquillo (OFF) comparado con la Media NBA
                            </p>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                            {([
                              {
                                label: 'Minutos ON',
                                value: playerAdvancedDossier.onOffSplit.minOn,
                                display: playerAdvancedDossier.onOffSplit.minOn.toFixed(1),
                                tone: 'text-slate-100',
                                bench: chartLeagueBenchmarks.basic_min,
                                signed: false,
                                lowerIsBetter: false,
                              },
                              {
                                label: 'NetRtg ON',
                                value: playerAdvancedDossier.onOffSplit.netRtgOn,
                                display: formatSigned(playerAdvancedDossier.onOffSplit.netRtgOn),
                                tone: playerAdvancedDossier.onOffSplit.netRtgOn >= 0 ? 'text-emerald-400' : 'text-rose-400',
                                bench: chartLeagueBenchmarks.adv_onOffNetOn || { mean: 0.0, sd: 5.5 },
                                signed: true,
                                lowerIsBetter: false,
                              },
                              {
                                label: 'NetRtg OFF',
                                value: playerAdvancedDossier.onOffSplit.netRtgOff,
                                display: formatSigned(playerAdvancedDossier.onOffSplit.netRtgOff),
                                tone: playerAdvancedDossier.onOffSplit.netRtgOff >= 0 ? 'text-emerald-400' : 'text-rose-400',
                                bench: chartLeagueBenchmarks.adv_onOffNetOff || { mean: 0.0, sd: 5.5 },
                                signed: true,
                                lowerIsBetter: false,
                              },
                              {
                                label: 'Diferencial Net (+/-)',
                                value: playerAdvancedDossier.onOffSplit.netDiff,
                                display: formatSigned(playerAdvancedDossier.onOffSplit.netDiff),
                                tone: playerAdvancedDossier.onOffSplit.netDiff >= 0 ? 'text-emerald-400' : 'text-rose-400',
                                bench: chartLeagueBenchmarks.adv_onOffNetDiff || { mean: 0.0, sd: 6.2 },
                                signed: true,
                                lowerIsBetter: false,
                              },
                            ]).map((card) => {
                              const ev = evaluateReferenceComparison(
                                card.value,
                                card.bench ? card.bench.mean : NaN,
                                card.bench ? card.bench.sd : NaN,
                                'nba',
                                {
                                  decimals: 1,
                                  suffix: '',
                                  signed: card.signed,
                                  lowerIsBetter: card.lowerIsBetter,
                                  hasRefData: Boolean(card.bench),
                                }
                              );
                              return (
                                <div key={card.label} className="p-3 rounded-lg bg-[#0B1120] border border-[#1E293B] space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] text-slate-400 font-sans uppercase font-bold truncate">
                                      {card.label}
                                    </span>
                                    <span className={`text-base font-bold ${card.tone}`}>{card.display}</span>
                                  </div>
                                  <div className="w-full">
                                    <div className="flex items-center justify-between gap-1 text-[10px] font-sans mb-1 whitespace-nowrap">
                                      <span className={`font-medium truncate ${ev.textClass}`}>
                                        {ev.statusLabel}
                                        {ev.hasRef ? ` (${ev.deltaFormatted})` : ''}
                                      </span>
                                      <span className="font-mono text-slate-400 shrink-0">
                                        {ev.hasRef ? `Media NBA: ${ev.refFormatted}` : ev.refFormatted}
                                      </span>
                                    </div>
                                    <div className="relative h-1.5 bg-[#131C2E] border border-[#1E293B] rounded overflow-hidden">
                                      <div
                                        className={`h-full rounded-l ${ev.barClass}`}
                                        style={{ width: `${ev.pct}%` }}
                                      />
                                      <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[2px] bg-slate-100/80" />
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </section>
  );
}
