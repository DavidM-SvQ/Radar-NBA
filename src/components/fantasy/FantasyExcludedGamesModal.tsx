import { useMemo, useState } from 'react';
import {
  Ban,
  Calendar,
  CheckCircle2,
  RotateCcw,
  Search,
  Trophy,
  X,
} from 'lucide-react';
import type {
  FantasyExcludedGame,
  FantasyManualLeagueState,
  TeamSummary,
} from '../../types/nba';
import { TeamLogo } from '../NbaVisuals';

export interface SeasonUniqueGameRow {
  eventId: string;
  date: string;
  awayAbbr: string;
  homeAbbr: string;
  awayScore: number;
  homeScore: number;
  gamesOnDateCount: number;
}

export interface FantasyExcludedGamesContentProps {
  activeSeasonLabel: string;
  teams: TeamSummary[];
  leagueState: FantasyManualLeagueState;
  onToggleExcludeGame: (
    game: {
      eventId: string;
      date: string;
      awayAbbr?: string;
      homeAbbr?: string;
    },
    exclude: boolean,
    reason?: string
  ) => void;
}

export interface FantasyExcludedGamesModalProps extends FantasyExcludedGamesContentProps {
  onClose: () => void;
}

const REASON_PRESETS = [
  'Final NBA Cup (No puntúa en Fantasy)',
  'Partido especial / Exhibición',
  'Ajuste reglamentario de liga',
] as const;

export function FantasyExcludedGamesContent({
  activeSeasonLabel,
  teams,
  leagueState,
  onToggleExcludeGame,
}: FantasyExcludedGamesContentProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [defaultReason, setDefaultReason] = useState<string>(REASON_PRESETS[0]);
  const [manualEventId, setManualEventId] = useState('');
  const [manualDate, setManualDate] = useState('');
  const [manualTeams, setManualTeams] = useState('');

  const excludedMap = leagueState.excludedGames || {};
  const excludedList = useMemo(
    () =>
      Object.values(excludedMap).sort((a, b) =>
        (b.date || '').localeCompare(a.date || '') ||
        (b.excludedAt || 0) - (a.excludedAt || 0)
      ),
    [excludedMap]
  );

  // Build deduplicated list of all active-season games from team game logs
  const seasonGames = useMemo<SeasonUniqueGameRow[]>(() => {
    const byId = new Map<string, Omit<SeasonUniqueGameRow, 'gamesOnDateCount'>>();
    for (const team of teams) {
      const abbr = team.abbreviation;
      for (const g of team.games || []) {
        if (g.seasonLabel !== activeSeasonLabel || !g.eventId) continue;
        const existing = byId.get(g.eventId);
        if (existing) continue;
        const homeAbbr = g.isHome ? abbr : g.opponentAbbr;
        const awayAbbr = g.isHome ? g.opponentAbbr : abbr;
        const homeScore = g.isHome ? g.pointsFor : g.pointsAgainst;
        const awayScore = g.isHome ? g.pointsAgainst : g.pointsFor;
        byId.set(g.eventId, {
          eventId: g.eventId,
          date: g.date,
          awayAbbr,
          homeAbbr,
          awayScore,
          homeScore,
        });
      }
    }
    const countsByDate = new Map<string, number>();
    for (const row of byId.values()) {
      countsByDate.set(row.date, (countsByDate.get(row.date) || 0) + 1);
    }
    return Array.from(byId.values())
      .map((row) => ({
        ...row,
        gamesOnDateCount: countsByDate.get(row.date) || 1,
      }))
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) || b.eventId.localeCompare(a.eventId)
      );
  }, [teams, activeSeasonLabel]);

  const availableDates = useMemo(() => {
    const set = new Set<string>();
    for (const g of seasonGames) set.add(g.date);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [seasonGames]);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return seasonGames.filter((g) => {
      if (dateFilter && g.date !== dateFilter) return false;
      if (!q) return true;
      const hay = `${g.date} ${g.awayAbbr} ${g.homeAbbr} ${g.eventId}`.toLowerCase();
      return hay.includes(q);
    });
  }, [seasonGames, searchQuery, dateFilter]);

  const handleManualAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = manualEventId.trim();
    if (!cleanId || !/^[a-zA-Z0-9:_-]{3,48}$/.test(cleanId)) return;
    const parts = manualTeams
      .trim()
      .toUpperCase()
      .split(/[@\s-]+/)
      .filter(Boolean);
    onToggleExcludeGame(
      {
        eventId: cleanId,
        date: manualDate.trim(),
        awayAbbr: parts[0]?.slice(0, 5),
        homeAbbr: parts[1]?.slice(0, 5),
      },
      true,
      defaultReason.trim() || REASON_PRESETS[0]
    );
    setManualEventId('');
    setManualDate('');
    setManualTeams('');
  };

  return (
    <div className="space-y-5">
      {/* Active Exclusions Summary */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Partidos actualmente excluidos ({excludedList.length})
              </h4>
              {excludedList.length > 0 && (
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  Aplicado a totales semanales, medias y auditoría
                </span>
              )}
            </div>

            {excludedList.length === 0 ? (
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-[#1E293B] text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  No hay partidos excluidos ahora mismo. Todos los encuentros disputados en {activeSeasonLabel} suman puntos Fantasy.
                </span>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#1E293B] rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50/60 dark:bg-rose-950/15">
                {excludedList.map((ex: FantasyExcludedGame) => (
                  <div
                    key={ex.eventId}
                    className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200 shrink-0">
                        {ex.date || 'Sin fecha'}
                      </span>
                      {ex.awayAbbr && ex.homeAbbr ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                          <TeamLogo abbr={ex.awayAbbr} size="xs" />
                          <span>{ex.awayAbbr}</span>
                          <span className="text-slate-400 font-normal">@</span>
                          <TeamLogo abbr={ex.homeAbbr} size="xs" />
                          <span>{ex.homeAbbr}</span>
                        </span>
                      ) : null}
                      <span className="text-xs text-rose-700 dark:text-rose-300 truncate">
                        {ex.reason}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 hidden sm:inline">
                        ID {ex.eventId}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onToggleExcludeGame(
                          {
                            eventId: ex.eventId,
                            date: ex.date,
                            awayAbbr: ex.awayAbbr,
                            homeAbbr: ex.homeAbbr,
                          },
                          false
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-[#131C2E] border border-slate-300 dark:border-[#283548] text-slate-700 dark:text-slate-200 hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 transition-colors whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restaurar puntuación</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Default Reason Selector */}
          <section className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-[#1E293B] space-y-2.5">
            <label
              htmlFor="fantasy-exclude-reason"
              className="block text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              Motivo que se aplicará al excluir un partido
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {REASON_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDefaultReason(preset)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
                    defaultReason === preset
                      ? 'bg-amber-500/15 border-amber-500/60 text-amber-800 dark:text-amber-200 font-semibold'
                      : 'bg-white dark:bg-[#131C2E] border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              id="fantasy-exclude-reason"
              type="text"
              maxLength={120}
              value={defaultReason}
              onChange={(e) => setDefaultReason(e.target.value)}
              placeholder="Ej: Final NBA Cup (No cuenta para ESPN Fantasy)"
              className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#131C2E] border border-slate-300 dark:border-[#283548] text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
            />
          </section>

          {/* Season Games Picker */}
          <section className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Partidos disputados en {activeSeasonLabel} ({filteredGames.length})
              </h4>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:flex-initial">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Equipo, fecha o ID..."
                    className="w-full sm:w-48 pl-8 pr-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#0B1120] border border-slate-300 dark:border-[#283548] text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                  />
                </div>
                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    aria-label="Filtrar partidos por fecha"
                    value={dateFilter}
                    onChange={(e) => setDateFilter(e.target.value)}
                    className="pl-8 pr-3 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-[#0B1120] border border-slate-300 dark:border-[#283548] text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                  >
                    <option value="">Todas las fechas</option>
                    {availableDates.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                {(searchQuery || dateFilter) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setDateFilter('');
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white underline"
                  >
                    Limpiar
                  </button>
                )}
              </div>
            </div>

            {filteredGames.length === 0 ? (
              <div className="p-6 text-center rounded-lg border border-slate-200 dark:border-[#1E293B] text-xs text-slate-500 dark:text-slate-400">
                No se encontraron partidos con ese filtro.
              </div>
            ) : (
              <div className="border border-slate-200 dark:border-[#1E293B] rounded-lg overflow-hidden">
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-200 dark:divide-[#1E293B]">
                  {filteredGames.slice(0, 120).map((g) => {
                    const isExcluded = Boolean(excludedMap[g.eventId]);
                    const isLikelyCupFinal =
                      g.gamesOnDateCount === 1 && g.date.slice(5, 7) === '12';
                    return (
                      <div
                        key={g.eventId}
                        className={`px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                          isExcluded
                            ? 'bg-rose-50/70 dark:bg-rose-950/20'
                            : 'hover:bg-slate-50 dark:hover:bg-[#131C2E]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400 w-[78px] shrink-0">
                            {g.date}
                          </span>
                          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                            <TeamLogo abbr={g.awayAbbr} size="xs" />
                            <span className="w-8">{g.awayAbbr}</span>
                            <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                              {g.awayScore}-{g.homeScore}
                            </span>
                            <span className="w-8 text-right">{g.homeAbbr}</span>
                            <TeamLogo abbr={g.homeAbbr} size="xs" />
                          </div>
                          {isLikelyCupFinal && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                              <Trophy className="w-3.5 h-3.5 shrink-0" />
                              <span>Partido único dic. (posible Final NBA Cup)</span>
                            </span>
                          )}
                          <span className="text-[11px] font-mono text-slate-400 hidden md:inline">
                            {g.eventId}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            onToggleExcludeGame(
                              {
                                eventId: g.eventId,
                                date: g.date,
                                awayAbbr: g.awayAbbr,
                                homeAbbr: g.homeAbbr,
                              },
                              !isExcluded,
                              defaultReason.trim() || REASON_PRESETS[0]
                            )
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
                            isExcluded
                              ? 'bg-white dark:bg-[#131C2E] border-emerald-500/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                              : 'bg-rose-500/10 border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20'
                          }`}
                        >
                          {isExcluded ? (
                            <>
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Restaurar</span>
                            </>
                          ) : (
                            <>
                              <Ban className="w-3.5 h-3.5" />
                              <span>Excluir (0 pts)</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Manual EventId Exclusion Fallback (for live / not-yet-synced games) */}
          <form
            onSubmit={handleManualAdd}
            className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-[#1E293B] space-y-2.5"
          >
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Excluir manualmente por ID de partido (si aún no aparece en el snapshot)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={manualEventId}
                onChange={(e) => setManualEventId(e.target.value)}
                placeholder="ID partido NBA (ej: 0062600001)"
                className="sm:col-span-4 px-2.5 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-[#131C2E] border border-slate-300 dark:border-[#283548] text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
              />
              <input
                type="date"
                value={manualDate}
                onChange={(e) => setManualDate(e.target.value)}
                className="sm:col-span-3 px-2.5 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-[#131C2E] border border-slate-300 dark:border-[#283548] text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
              />
              <input
                type="text"
                value={manualTeams}
                onChange={(e) => setManualTeams(e.target.value)}
                placeholder="Cruce (ej: MIL@OKC)"
                className="sm:col-span-3 px-2.5 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-[#131C2E] border border-slate-300 dark:border-[#283548] text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
              />
              <button
                type="submit"
                disabled={!manualEventId.trim()}
                className="sm:col-span-2 px-3 py-1.5 text-xs font-semibold rounded-lg bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-white dark:text-slate-950 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
              >
                Añadir
              </button>
            </div>
          </form>
    </div>
  );
}

export function FantasyExcludedGamesModal({
  activeSeasonLabel,
  teams,
  leagueState,
  onToggleExcludeGame,
  onClose,
}: FantasyExcludedGamesModalProps) {
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Gestor de partidos excluidos del Fantasy"
    >
      <div
        className="fixed inset-0 bg-slate-950/75 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-4xl max-h-[90vh] flex flex-col bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B] rounded-xl shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1E293B] flex items-start justify-between gap-4 shrink-0">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Ban className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0" />
              <span>Partidos Excluidos del Fantasy (0 pts)</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Marca encuentros concretos (como la Final de la NBA Cup) para que no sumen puntos ni distorsionen medias Fantasy. Seguirán visibles en los desgloses con etiqueta Excluido · 0 pts.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar gestor de partidos excluidos"
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#182338] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1">
          <FantasyExcludedGamesContent
            activeSeasonLabel={activeSeasonLabel}
            teams={teams}
            leagueState={leagueState}
            onToggleExcludeGame={onToggleExcludeGame}
          />
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-[#1E293B] flex items-center justify-between gap-3 shrink-0 bg-slate-50/70 dark:bg-[#0B1120]/70">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Los cambios se sincronizan automáticamente con tu liga privada Fantasy.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-slate-200 dark:bg-[#182338] hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 whitespace-nowrap"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
