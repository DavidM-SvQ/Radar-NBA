import { Activity, Calendar, Clock, MapPin } from 'lucide-react';
import type { GameOfficialReportData } from '../../types/nba';
import { TeamLogo } from '../NbaVisuals';

export interface ScoutingNextGamesSectionProps {
  report: GameOfficialReportData;
  onClose: () => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
}

export function ScoutingNextGamesSection({
  report,
  onClose,
  onInspectEntity,
}: ScoutingNextGamesSectionProps) {
  // SECTION 06: PRÓXIMOS PARTIDOS (Balance, Posición Conferencia, Racha W-L, Rival, Día/Hora y Estadio)
  return (
                  <section
                    id="match-sec-next-games"
                    className="pt-6 border-t border-[#1E293B] space-y-4"
                  >
                    <div className="flex flex-wrap items-end justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                          06 · Próximos partidos
                        </p>
                        <h4 className="font-display text-base sm:text-lg font-bold text-slate-100">
                          Clasificación tras el Encuentro y Siguiente Cita Oficial
                        </h4>
                      </div>
                      <span className="text-xs text-slate-400 font-mono tabular-nums">
                        Balance · Conferencia · Racha · Calendario NBA
                      </span>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {(
                        [
                          { side: report.away, role: 'Visitante' },
                          { side: report.home, role: 'Local' },
                        ] as const
                      ).map(({ side, role }) => {
                        const ng = side.nextGame;
                        const isWinStreak = ng.streakCode.startsWith('W');
                        const isLossStreak = ng.streakCode.startsWith('L');
                        const arenaFull = ng.arenaName
                          ? `${ng.arenaName}${ng.arenaCity ? `, ${ng.arenaCity}` : ''}`
                          : 'Pabellón oficial por confirmar';

                        return (
                          <div
                            key={`next-${side.abbr}`}
                            className="bg-[#0F172A] border border-[#1E293B] rounded-lg overflow-hidden flex flex-col justify-between"
                          >
                            {/* Team Header */}
                            <div className="px-4 py-3 flex items-center justify-between gap-2 bg-[#0B1120]/65 border-b border-[#1E293B]">
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onInspectEntity('team', side.teamId);
                                }}
                                className="inline-flex items-center gap-2.5 min-w-0 text-left hover:text-orange-300 transition-colors"
                              >
                                <TeamLogo
                                  abbr={side.abbr}
                                  teamId={side.teamId}
                                  size="sm"
                                  framed
                                />
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-slate-100 truncate">
                                    {side.name}
                                  </p>
                                  <p className="text-[11px] text-slate-400 font-mono">
                                    {side.abbr} · {role}
                                  </p>
                                </div>
                              </button>

                              <span
                                className={`text-xs font-semibold ${
                                  side.isWinner
                                    ? 'text-emerald-400'
                                    : 'text-slate-400'
                                }`}
                              >
                                {side.isWinner ? 'Victoria hoy' : 'Derrota hoy'}
                              </span>
                            </div>

                            {/* 4-Metric Standings, Streak & Rest/Fatigue Strip */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-[#1E293B] border-b border-[#1E293B] bg-[#131C2E]/60">
                              <div className="px-2.5 py-2.5 text-center">
                                <p className="text-[10px] uppercase tracking-wide text-slate-400">
                                  Balance V-D
                                </p>
                                <p className="mt-0.5 font-mono tabular-nums text-sm font-bold text-slate-100">
                                  {ng.record}
                                </p>
                              </div>
                              <div className="px-2.5 py-2.5 text-center">
                                <p className="text-[10px] uppercase tracking-wide text-slate-400">
                                  Tabla Conf.
                                </p>
                                <p className="mt-0.5 font-mono tabular-nums text-sm font-bold text-orange-300">
                                  {ng.conferenceRank}º {ng.conference}
                                </p>
                              </div>
                              <div className="px-2.5 py-2.5 text-center">
                                <p className="text-[10px] uppercase tracking-wide text-slate-400">
                                  Racha W-L
                                </p>
                                <p
                                  className={`mt-0.5 font-mono tabular-nums text-sm font-bold ${
                                    isWinStreak
                                      ? 'text-emerald-400'
                                      : isLossStreak
                                      ? 'text-rose-400'
                                      : 'text-slate-200'
                                  }`}
                                >
                                  {ng.streakCode}
                                </p>
                              </div>
                              <div className="px-2.5 py-2.5 text-center">
                                <p className="text-[10px] uppercase tracking-wide text-slate-400">
                                  Descanso
                                </p>
                                <p
                                  className={`mt-0.5 font-mono tabular-nums text-sm font-bold whitespace-nowrap ${
                                    ng.fatigueTone === 'rose'
                                      ? 'text-rose-400'
                                      : ng.fatigueTone === 'emerald'
                                      ? 'text-emerald-400'
                                      : 'text-slate-200'
                                  }`}
                                >
                                  {ng.fatigueShort || '—'}
                                </p>
                              </div>
                            </div>

                            {/* Next Opponent, Date/Time, Arena & Fatigue */}
                            <div className="p-4 space-y-2.5 text-xs">
                              {ng.hasScheduledGame ? (
                                <>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] uppercase tracking-wide text-slate-400 font-medium">
                                      Próximo rival
                                    </span>
                                    <span
                                      className={`text-[11px] font-semibold ${
                                        ng.isHome
                                          ? 'text-emerald-400'
                                          : 'text-sky-300'
                                      }`}
                                    >
                                      {ng.isHome
                                        ? 'Factor cancha (Local)'
                                        : 'Gira exterior (Visitante)'}
                                    </span>
                                  </div>

                                  <div className="flex items-center justify-between gap-3 py-1">
                                    {ng.opponentTeamId ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onClose();
                                          onInspectEntity(
                                            'team',
                                            ng.opponentTeamId!
                                          );
                                        }}
                                        className="inline-flex items-center gap-2.5 min-w-0 text-left hover:text-orange-300 transition-colors"
                                      >
                                        <TeamLogo
                                          abbr={ng.opponentAbbr}
                                          teamId={ng.opponentTeamId}
                                          size="sm"
                                          framed
                                        />
                                        <div className="min-w-0">
                                          <p className="text-sm font-bold text-slate-100 truncate">
                                            <span className="font-mono text-orange-400 mr-1.5">
                                              {ng.isHome ? 'vs' : '@'}
                                            </span>
                                            {ng.opponentName}
                                          </p>
                                          <p className="text-[11px] font-mono text-slate-400">
                                            {side.abbr} {ng.isHome ? 'vs' : '@'}{' '}
                                            {ng.opponentAbbr}
                                          </p>
                                        </div>
                                      </button>
                                    ) : (
                                      <div className="inline-flex items-center gap-2.5 min-w-0">
                                        {ng.opponentAbbr && (
                                          <TeamLogo
                                            abbr={ng.opponentAbbr}
                                            size="sm"
                                            framed
                                          />
                                        )}
                                        <div className="min-w-0">
                                          <p className="text-sm font-bold text-slate-100 truncate">
                                            <span className="font-mono text-orange-400 mr-1.5">
                                              {ng.isHome ? 'vs' : '@'}
                                            </span>
                                            {ng.opponentName}
                                          </p>
                                          <p className="text-[11px] font-mono text-slate-400">
                                            {side.abbr} {ng.isHome ? 'vs' : '@'}{' '}
                                            {ng.opponentAbbr}
                                          </p>
                                        </div>
                                      </div>
                                    )}
                                  </div>

                                  <div className="pt-2 border-t border-[#1E293B]/80 space-y-1.5 text-xs text-slate-300">
                                    <div className="flex items-center gap-2">
                                      <Calendar className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                                      <span className="font-medium text-slate-200">
                                        {ng.dateFormatted}
                                      </span>
                                      <span aria-hidden="true" className="text-slate-500">
                                        ·
                                      </span>
                                      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                      <span className="font-mono tabular-nums text-slate-300">
                                        {ng.timeFormatted}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-2 text-slate-300">
                                      <MapPin className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                                      <span className="truncate">{arenaFull}</span>
                                    </div>
                                    {ng.fatigueDetail && (
                                      <div className="flex items-center gap-2">
                                        <Activity
                                          className={`w-3.5 h-3.5 shrink-0 ${
                                            ng.isBackToBackNext
                                              ? 'text-rose-400'
                                              : ng.fatigueTone === 'emerald'
                                              ? 'text-emerald-400'
                                              : 'text-slate-400'
                                          }`}
                                        />
                                        <span
                                          className={
                                            ng.isBackToBackNext
                                              ? 'font-semibold text-rose-400'
                                              : ng.fatigueTone === 'emerald'
                                              ? 'text-emerald-400 font-medium'
                                              : 'text-slate-300'
                                          }
                                        >
                                          {ng.isBackToBackNext
                                            ? `Fatiga: ${ng.fatigueDetail}`
                                            : `Descanso: ${ng.fatigueDetail}`}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                </>
                              ) : (
                                <div className="py-2 space-y-1.5 text-slate-400">
                                  <p className="font-semibold text-slate-300">
                                    {ng.opponentName}
                                  </p>
                                  <p className="text-[11px]">
                                    {ng.dateFormatted}
                                    {arenaFull ? ` · Sede base: ${arenaFull}` : ''}
                                  </p>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
  );
}
