import { useMemo, useState } from 'react';
import { Check, Plus, Search, Star, X } from 'lucide-react';
import type { PlayerSummary } from '../../types/nba';
import { normalizeSearchText } from '../../utils/analytics';
import type { StandingsReport } from '../../utils/standingsPlayoffsEngine';
import { PlayerAvatar, TeamLogo } from '../NbaVisuals';

interface MyNbaFavoritePickerProps {
  report: StandingsReport;
  players: PlayerSummary[];
  watchlistIds: Set<string>;
  onToggleWatchlist: (entityKey: string) => void;
  onClose?: () => void;
  showCloseButton?: boolean;
}

export function MyNbaFavoritePicker({
  report,
  players,
  watchlistIds,
  onToggleWatchlist,
  onClose,
  showCloseButton = true,
}: MyNbaFavoritePickerProps) {
  const [query, setQuery] = useState('');

  const featuredStars = useMemo(() => {
    return players
      .map((p) => {
        const games = p.games || [];
        const gp = games.length;
        if (gp < 5) return null;
        let pts = 0;
        let reb = 0;
        let ast = 0;
        for (const g of games) {
          pts += Number(g.points || 0);
          reb += Number(g.rebounds || 0);
          ast += Number(g.assists || 0);
        }
        const ppg = pts / gp;
        const rpg = reb / gp;
        const apg = ast / gp;
        return {
          player: p,
          ppg,
          rpg,
          apg,
          score: ppg + rpg * 0.5 + apg * 0.7,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.score - a.score)
      .slice(0, 12);
  }, [players]);

  const searchResults = useMemo(() => {
    const q = normalizeSearchText(query);
    if (!q || q.length < 2) return null;

    const matchedTeams = report.league
      .filter(
        (t) =>
          normalizeSearchText(t.name).includes(q) ||
          normalizeSearchText(t.abbr).includes(q) ||
          normalizeSearchText(t.division).includes(q)
      )
      .slice(0, 6);

    const matchedPlayers = players
      .filter(
        (p) =>
          normalizeSearchText(p.name).includes(q) ||
          normalizeSearchText(p.teamAbbr).includes(q)
      )
      .sort((a, b) => (b.games?.length || 0) - (a.games?.length || 0))
      .slice(0, 10);

    return { matchedTeams, matchedPlayers };
  }, [query, report.league, players]);

  const eastAlphabetical = useMemo(
    () => [...report.east].sort((a, b) => a.abbr.localeCompare(b.abbr)),
    [report.east]
  );
  const westAlphabetical = useMemo(
    () => [...report.west].sort((a, b) => a.abbr.localeCompare(b.abbr)),
    [report.west]
  );

  return (
    <section
      aria-label="Configurador visual de Mi NBA"
      className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-5"
    >
      {/* Picker Header + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-[#1E293B]">
        <div className="space-y-0.5">
          <h3 className="font-display text-base font-bold text-slate-100">
            Elige tus equipos y estrellas NBA
          </h3>
          <p className="text-xs text-slate-400">
            Pulsa cualquier franquicia o jugador para añadirlo o retirarlo al instante de tu portada personal.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 md:w-72">
            <Search className="w-3.5 h-3.5 text-orange-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar franquicia o jugador…"
              aria-label="Buscar franquicia o jugador NBA"
              className="w-full min-h-[38px] pl-8 pr-8 py-1.5 rounded-lg bg-[#080E1B] border border-[#1E293B] focus:border-orange-500 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {showCloseButton && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#0B1120] hover:bg-[#182338] border border-[#1E293B] text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Listo
            </button>
          )}
        </div>
      </div>

      {/* Live Search Results Mode */}
      {searchResults ? (
        <div className="space-y-4">
          {searchResults.matchedTeams.length === 0 &&
          searchResults.matchedPlayers.length === 0 ? (
            <p className="text-xs text-slate-400 py-3">
              No se encontraron franquicias ni jugadores para «{query}».
            </p>
          ) : (
            <>
              {searchResults.matchedTeams.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-300">
                    Franquicias ({searchResults.matchedTeams.length})
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                    {searchResults.matchedTeams.map((t) => {
                      const key = `team:${t.teamId}`;
                      const active = watchlistIds.has(key);
                      return (
                        <button
                          key={t.abbr}
                          type="button"
                          onClick={() => onToggleWatchlist(key)}
                          className={`min-h-[44px] px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 text-left transition-colors ${
                            active
                              ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                              : 'bg-[#0B1120] hover:bg-[#182338] border-[#1E293B] text-slate-200'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <TeamLogo abbr={t.abbr} size="xs" />
                            <span className="min-w-0">
                              <span className="block text-xs font-bold truncate">
                                {t.abbr}
                              </span>
                              <span className="block text-[10px] font-mono tabular-nums text-slate-400">
                                {t.wins}-{t.losses}
                              </span>
                            </span>
                          </span>
                          {active ? (
                            <Check className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          ) : (
                            <Plus className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {searchResults.matchedPlayers.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-300">
                    Jugadores ({searchResults.matchedPlayers.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {searchResults.matchedPlayers.map((p) => {
                      const key = `player:${p.id}`;
                      const active = watchlistIds.has(key);
                      const gp = p.games?.length || 0;
                      const ppg =
                        gp > 0
                          ? (p.games || []).reduce(
                              (s, g) => s + Number(g.points || 0),
                              0
                            ) / gp
                          : 0;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => onToggleWatchlist(key)}
                          className={`min-h-[44px] px-3 py-2 rounded-lg border flex items-center justify-between gap-2 text-left transition-colors ${
                            active
                              ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                              : 'bg-[#0B1120] hover:bg-[#182338] border-[#1E293B] text-slate-200'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <PlayerAvatar
                              playerId={p.id}
                              name={p.name}
                              teamAbbr={p.teamAbbr}
                              size="xs"
                            />
                            <span className="min-w-0">
                              <span className="block text-xs font-semibold truncate">
                                {p.name}
                              </span>
                              <span className="block text-[10px] font-mono tabular-nums text-slate-400">
                                {p.teamAbbr} · {p.position || 'NBA'} · {ppg.toFixed(1)} PTS
                              </span>
                            </span>
                          </span>
                          <Star
                            className={`w-3.5 h-3.5 shrink-0 ${
                              active
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-500'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {/* 30 NBA Franchises Split by Conference */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            {(
              [
                { title: 'Conferencia Este (15)', list: eastAlphabetical, tone: 'text-sky-300' },
                { title: 'Conferencia Oeste (15)', list: westAlphabetical, tone: 'text-orange-300' },
              ] as const
            ).map((conf) => (
              <div key={conf.title} className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className={`text-xs font-semibold ${conf.tone}`}>{conf.title}</h4>
                  <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {
                      conf.list.filter((t) => watchlistIds.has(`team:${t.teamId}`))
                        .length
                    }{' '}
                    activos
                  </span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                  {conf.list.map((t) => {
                    const key = `team:${t.teamId}`;
                    const active = watchlistIds.has(key);
                    return (
                      <button
                        key={t.abbr}
                        type="button"
                        onClick={() => onToggleWatchlist(key)}
                        aria-pressed={active}
                        title={`${t.name} (${t.wins}-${t.losses})`}
                        className={`min-h-[42px] px-2 py-1.5 rounded-lg border flex items-center justify-between gap-1.5 transition-colors ${
                          active
                            ? 'bg-amber-500/15 border-amber-400/55 text-amber-200'
                            : 'bg-[#0B1120] hover:bg-[#182338] border-[#1E293B] text-slate-300 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <TeamLogo abbr={t.abbr} size="xs" />
                          <span className="min-w-0 text-left">
                            <span className="block text-[11px] font-bold leading-tight">
                              {t.abbr}
                            </span>
                            <span className="block text-[10px] font-mono tabular-nums text-slate-400 leading-tight">
                              {t.wins}-{t.losses}
                            </span>
                          </span>
                        </span>
                        {active && (
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Featured NBA Stars Quick-Pick */}
          {featuredStars.length > 0 && (
            <div className="pt-4 border-t border-[#1E293B] space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-slate-200">
                  Estrellas y líderes de la temporada
                </h4>
                <span className="text-[11px] text-slate-500">
                  Acceso rápido en 1 clic
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2">
                {featuredStars.map(({ player, ppg, rpg, apg }) => {
                  const key = `player:${player.id}`;
                  const active = watchlistIds.has(key);
                  return (
                    <button
                      key={player.id}
                      type="button"
                      onClick={() => onToggleWatchlist(key)}
                      aria-pressed={active}
                      className={`min-h-[44px] px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 text-left transition-colors ${
                        active
                          ? 'bg-amber-500/15 border-amber-400/55 text-amber-100'
                          : 'bg-[#0B1120] hover:bg-[#182338] border-[#1E293B] text-slate-200'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <PlayerAvatar
                          playerId={player.id}
                          name={player.name}
                          teamAbbr={player.teamAbbr}
                          size="xs"
                        />
                        <span className="min-w-0">
                          <span className="block text-xs font-semibold truncate">
                            {player.name}
                          </span>
                          <span className="block text-[10px] font-mono tabular-nums text-slate-400 truncate">
                            {player.teamAbbr} · {ppg.toFixed(1)}P · {rpg.toFixed(1)}R · {apg.toFixed(1)}A
                          </span>
                        </span>
                      </span>
                      <Star
                        className={`w-3.5 h-3.5 shrink-0 ${
                          active
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-slate-500'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
