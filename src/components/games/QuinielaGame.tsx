import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  Eye,
  EyeOff,
  Flame,
  History,
  Save,
  Star,
  Trophy,
  X,
} from 'lucide-react';
import type {
  InjuriesRotationPayload,
  PlayerSummary,
  ScoreboardGame,
  TeamSummary,
} from '../../types/nba';
import { playGameSound } from '../../utils/gamesAudioFx';
import type { GamesConfig } from '../../utils/gamesConfig';
import type { GamesStorageState, QuinielaSlipRecord } from '../../utils/gamesStorage';
import {
  buildQuinielaSlate,
  buildQuinielaSnapshots,
} from '../../utils/quinielaEngine';
import { TeamLogo, getTeamBrandColors } from '../NbaVisuals';

interface QuinielaGameProps {
  teams: TeamSummary[];
  players: PlayerSummary[];
  scoreboard: ScoreboardGame[];
  injuriesData: InjuriesRotationPayload | null;
  gamesConfig: GamesConfig;
  storageState: GamesStorageState;
  onUpdateStorage: (updater: (prev: GamesStorageState) => GamesStorageState) => void;
}

export function QuinielaGame({
  teams,
  players,
  scoreboard,
  injuriesData,
  gamesConfig,
  storageState,
  onUpdateStorage,
}: QuinielaGameProps) {
  const [showFavoriteHint, setShowFavoriteHint] = useState(true);
  const [justSaved, setJustSaved] = useState(false);

  const slateModel = useMemo(
    () =>
      buildQuinielaSlate({
        teams,
        players,
        scoreboard,
        injuriesData,
        keyGameBonus: gamesConfig.quinielaKeyGameBonus,
      }),
    [teams, players, scoreboard, injuriesData, gamesConfig.quinielaKeyGameBonus]
  );

  const slateDateIso = slateModel?.slate.dateIso || null;
  const savedSlip: QuinielaSlipRecord | null = slateDateIso
    ? storageState.quinielaByDate[slateDateIso] || null
    : null;

  const [draftPicks, setDraftPicks] = useState<Record<string, string>>(
    () => savedSlip?.picks || {}
  );

  useEffect(() => {
    setDraftPicks(savedSlip?.picks || {});
  }, [slateDateIso, savedSlip?.savedAt]);

  const totalGamesInSlate = slateModel?.games.length || 0;
  const pickedCount = useMemo(() => {
    if (!slateModel) return 0;
    return slateModel.games.filter((g) => Boolean(draftPicks[g.preview.gameId])).length;
  }, [slateModel, draftPicks]);

  const isDirty = useMemo(() => {
    const prev = savedSlip?.picks || {};
    const keys = new Set([...Object.keys(prev), ...Object.keys(draftPicks)]);
    for (const k of keys) {
      if (prev[k] !== draftPicks[k]) return true;
    }
    return false;
  }, [savedSlip, draftPicks]);

  const handleTogglePick = (gameId: string, teamAbbr: string) => {
    if (savedSlip?.settled) return;
    setDraftPicks((prev) => ({
      ...prev,
      [gameId]: teamAbbr,
    }));
    playGameSound('tap', storageState.soundEnabled);
  };

  const handleSaveSlip = () => {
    if (!slateModel || !slateDateIso || pickedCount === 0) return;
    const snapshots = buildQuinielaSnapshots(slateModel);
    onUpdateStorage((prev) => ({
      ...prev,
      quinielaByDate: {
        ...prev.quinielaByDate,
        [slateDateIso]: {
          dateIso: slateDateIso,
          picks: { ...draftPicks },
          keyGameId: slateModel.keyGameId,
          keyGameBonus: gamesConfig.quinielaKeyGameBonus,
          games: snapshots,
          savedAt: Date.now(),
          settled: false,
        },
      },
    }));
    playGameSound('hit', storageState.soundEnabled);
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 2200);
  };

  const historySlips = useMemo(() => {
    return Object.values(storageState.quinielaByDate)
      .filter((s) => s.dateIso !== slateDateIso || s.settled)
      .sort((a, b) => b.dateIso.localeCompare(a.dateIso))
      .slice(0, 10);
  }, [storageState.quinielaByDate, slateDateIso]);

  const accuracyPct =
    storageState.quinielaStats.totalPicks > 0
      ? Math.round(
          (storageState.quinielaStats.correctPicks / storageState.quinielaStats.totalPicks) * 100
        )
      : null;

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-100 tracking-tight">
              Quiniela de la Jornada NBA
            </h2>
            {slateModel && (
              <span className="text-xs font-mono text-amber-300">
                · {slateModel.slate.fullLabel}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            +1 pt por acierto · Partido Clave otorga{' '}
            <span className="font-mono tabular-nums font-semibold text-amber-300">
              +{1 + gamesConfig.quinielaKeyGameBonus} pts
            </span>{' '}
            · Liquidación automática al finalizar la jornada.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFavoriteHint((v) => !v)}
            className="min-h-[36px] px-3 text-xs font-medium rounded-lg bg-[#080E1B] border border-[#1E293B] hover:border-slate-600 text-slate-300 hover:text-white inline-flex items-center gap-1.5 transition-colors"
          >
            {showFavoriteHint ? (
              <>
                <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                <span>Ocultar favorito analítico</span>
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5 text-sky-400" />
                <span>Mostrar favorito analítico</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Quiniela Personal Scoreboard */}
      <div className="grid grid-cols-2 sm:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#1E293B]">
        <div className="p-3.5 text-center">
          <div className="text-[11px] text-slate-400">Puntos totales</div>
          <div className="font-mono tabular-nums text-xl font-bold text-amber-300 mt-0.5">
            {storageState.quinielaStats.totalPoints}
          </div>
        </div>
        <div className="p-3.5 text-center">
          <div className="text-[11px] text-slate-400">Acierto global</div>
          <div className="font-mono tabular-nums text-xl font-bold text-emerald-400 mt-0.5">
            {accuracyPct !== null ? `${accuracyPct}%` : '—'}
          </div>
        </div>
        <div className="p-3.5 text-center">
          <div className="text-[11px] text-slate-400">Racha activa</div>
          <div className="font-mono tabular-nums text-xl font-bold text-orange-400 mt-0.5 inline-flex items-center gap-1">
            <Flame className="w-4 h-4" />
            <span>{storageState.quinielaStats.currentStreak}</span>
          </div>
        </div>
        <div className="p-3.5 text-center">
          <div className="text-[11px] text-slate-400">Partidos Clave</div>
          <div className="font-mono tabular-nums text-xl font-bold text-sky-300 mt-0.5">
            {storageState.quinielaStats.keyGamesHit}
          </div>
        </div>
      </div>

      {/* Active Upcoming Slate */}
      {!slateModel ? (
        <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-6 text-center space-y-2">
          <CalendarDays className="w-6 h-6 text-slate-500 mx-auto" />
          <div className="text-sm font-semibold text-slate-200">
            No hay próxima jornada NBA pendiente en el calendario
          </div>
          <p className="text-xs text-slate-400">
            Cuando se abra la siguiente fecha oficial 2026-27 aparecerán aquí los cruces para sellar tu quiniela.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Save Bar */}
          <div className="bg-[#0E1627] border border-[#1E293B] rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-300">
              Pronósticos marcados:{' '}
              <span className="font-mono tabular-nums font-bold text-slate-100">
                {pickedCount}/{totalGamesInSlate}
              </span>
              {savedSlip && !isDirty && (
                <span className="ml-2 text-emerald-400 font-medium">
                  · ✓ Quiniela guardada
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={pickedCount === 0 || (!isDirty && Boolean(savedSlip))}
              onClick={handleSaveSlip}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              {justSaved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
              <span>
                {justSaved
                  ? 'Quiniela sellada'
                  : savedSlip
                  ? 'Actualizar pronósticos'
                  : 'Guardar quiniela'}
              </span>
            </button>
          </div>

          {/* Matchup Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {slateModel.games.map(({ preview, isKeyGame, pointsIfHit }) => {
              const selected = draftPicks[preview.gameId] || null;
              const awaySelected = selected === preview.away.abbr;
              const homeSelected = selected === preview.home.abbr;
              const awayProb = preview.thermometer.awayWinProb;
              const homeProb = preview.thermometer.homeWinProb;
              const favAbbr = preview.thermometer.favoriteAbbr;
              const awayBrand = getTeamBrandColors(preview.away.abbr, preview.away.teamId);
              const homeBrand = getTeamBrandColors(preview.home.abbr, preview.home.teamId);

              return (
                <div
                  key={preview.gameId}
                  className={`rounded-xl border p-4 space-y-3 transition-colors ${
                    isKeyGame
                      ? 'md:col-span-2 bg-gradient-to-br from-[#162036] via-[#131C2E] to-[#1A1A26] border-amber-500/45'
                      : 'bg-[#131C2E] border-[#1E293B]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      {isKeyGame && (
                        <span className="inline-flex items-center gap-1 text-amber-300 font-bold">
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                          <span>Partido Clave (+{pointsIfHit} pts)</span>
                        </span>
                      )}
                      {!isKeyGame && (
                        <span className="font-mono text-[11px] text-slate-400">+1 pt</span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                      {preview.tipoffEs}
                    </div>
                  </div>

                  {/* Two Pickable Team Sides */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {[
                      { side: preview.away, isHome: false, active: awaySelected },
                      { side: preview.home, isHome: true, active: homeSelected },
                    ].map(({ side, isHome, active }) => {
                      // l10Sequence is newest-first; show last 5 chronologically (oldest -> newest)
                      const l5Chrono = side.l10Sequence.slice(0, 5).reverse();
                      const l5Wins = l5Chrono.filter((r) => r === 'W').length;
                      const l5Losses = l5Chrono.length - l5Wins;

                      return (
                        <button
                          key={side.abbr}
                          type="button"
                          onClick={() => handleTogglePick(preview.gameId, side.abbr)}
                          aria-pressed={active}
                          className={`min-h-[76px] p-3 rounded-xl border text-left flex items-center justify-between gap-2.5 transition-all duration-150 ${
                            active
                              ? 'bg-orange-500/18 border-orange-400 text-slate-100 shadow-sm'
                              : 'bg-[#080E1B] border-[#1E293B] hover:border-slate-600 text-slate-300'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <TeamLogo abbr={side.abbr} size="sm" />
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-1.5">
                                <span className="font-display font-bold text-sm text-slate-100">
                                  {side.abbr}
                                </span>
                                <span className="text-[10px] text-slate-400">
                                  {isHome ? 'Local' : 'Visit.'}
                                </span>
                              </div>
                              <div className="font-mono tabular-nums text-[11px] text-slate-400 truncate">
                                {side.record} · {side.restLabel}
                              </div>
                              {l5Chrono.length > 0 && (
                                <div
                                  className="flex items-center gap-1 pt-0.5"
                                  title={`Últimos ${l5Chrono.length} partidos (de más antiguo a más reciente): ${l5Wins}V-${l5Losses}D`}
                                >
                                  <span className="text-[10px] text-slate-500 font-medium">
                                    Últ. 5:
                                  </span>
                                  <div className="inline-flex items-center gap-0.5">
                                    {l5Chrono.map((res, idx) => (
                                      <span
                                        key={idx}
                                        className={`w-4 h-4 rounded-[4px] font-mono text-[10.5px] font-bold inline-flex items-center justify-center border ${
                                          res === 'W'
                                            ? 'bg-emerald-500/20 border-emerald-500/35 text-emerald-300'
                                            : 'bg-rose-500/20 border-rose-500/35 text-rose-300'
                                        }`}
                                      >
                                        {res === 'W' ? 'V' : 'D'}
                                      </span>
                                    ))}
                                  </div>
                                  <span className="font-mono tabular-nums text-[10px] text-slate-400 ml-0.5">
                                    {l5Wins}-{l5Losses}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                          <div
                            className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                              active
                                ? 'bg-orange-500 border-orange-400 text-slate-950'
                                : 'border-slate-600 text-transparent'
                            }`}
                          >
                            <Check className="w-3 h-3" />
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Analytical Favorite Stacked Probability Bar */}
                  {showFavoriteHint && (
                    <div className="pt-2 border-t border-[#1E293B]/80 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                        <span
                          className={
                            favAbbr === preview.away.abbr
                              ? 'text-slate-100 font-bold'
                              : 'text-slate-400'
                          }
                        >
                          {preview.away.abbr} {awayProb}%
                          {favAbbr === preview.away.abbr && (
                            <span className="ml-1 text-amber-300 font-sans font-semibold text-[10px]">
                              · Favorito
                            </span>
                          )}
                        </span>
                        <span className="hidden sm:inline font-sans text-[10px] text-slate-400">
                          {preview.thermometer.closenessLabel}
                        </span>
                        <span
                          className={
                            favAbbr === preview.home.abbr
                              ? 'text-slate-100 font-bold'
                              : 'text-slate-400'
                          }
                        >
                          {favAbbr === preview.home.abbr && (
                            <span className="mr-1 text-amber-300 font-sans font-semibold text-[10px]">
                              Favorito ·
                            </span>
                          )}
                          {homeProb}% {preview.home.abbr}
                        </span>
                      </div>
                      <svg
                        viewBox="0 0 100 6"
                        preserveAspectRatio="none"
                        className="w-full h-2.5 rounded-full overflow-hidden bg-[#080E1B] border border-[#1E293B] block"
                        role="img"
                        aria-label={`Probabilidad analítica: ${preview.away.abbr} ${awayProb}% frente a ${preview.home.abbr} ${homeProb}%`}
                      >
                        <rect
                          x="0"
                          y="0"
                          width={Math.max(2, awayProb - 0.5)}
                          height="6"
                          fill={awayBrand.primary}
                          fillOpacity={favAbbr === preview.away.abbr ? 0.95 : 0.45}
                        />
                        <rect
                          x={Math.min(98, awayProb + 0.5)}
                          y="0"
                          width={Math.max(2, homeProb - 0.5)}
                          height="6"
                          fill={homeBrand.primary}
                          fillOpacity={favAbbr === preview.home.abbr ? 0.95 : 0.45}
                        />
                        <line
                          x1="50"
                          y1="0"
                          x2="50"
                          y2="6"
                          stroke="#E2E8F0"
                          strokeOpacity="0.45"
                          strokeWidth="0.6"
                        />
                      </svg>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Historical / Pending Slips */}
      {historySlips.length > 0 && (
        <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 pb-2 border-b border-[#1E293B]">
            <History className="w-4 h-4 text-sky-400" />
            <h3 className="text-sm font-bold text-slate-100">Historial de Quinielas</h3>
          </div>
          <div className="space-y-2.5">
            {historySlips.map((slip) => (
              <div
                key={slip.dateIso}
                className="p-3 rounded-lg bg-[#080E1B] border border-[#1E293B] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                    <span className="font-mono">{slip.dateIso}</span>
                    {slip.settled ? (
                      <span className="text-emerald-400 font-mono tabular-nums">
                        · {slip.correctCount}/{slip.totalGames} aciertos · +{slip.pointsEarned} pts
                      </span>
                    ) : (
                      <span className="text-amber-300">
                        · Pendiente de resultados ({Object.keys(slip.picks).length} pronósticos)
                      </span>
                    )}
                    {slip.settled && slip.keyGameHit && (
                      <span className="text-amber-300 inline-flex items-center gap-0.5 text-[11px]">
                        <Trophy className="w-3 h-3" /> Clave
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-slate-400">
                    {slip.games
                      .filter((g) => Boolean(slip.picks[g.gameId]))
                      .map((g) => {
                        const res = slip.resultsByGameId?.[g.gameId];
                        const pick = slip.picks[g.gameId];
                        return (
                          <span
                            key={g.gameId}
                            className={
                              res
                                ? res.hit
                                  ? 'text-emerald-300'
                                  : 'text-rose-300'
                                : 'text-slate-300'
                            }
                          >
                            {res ? (res.hit ? '✓' : '✕') : '·'} {pick}
                            {g.isKeyGame ? '★' : ''}
                          </span>
                        );
                      })}
                  </div>
                </div>
                {slip.settled && (
                  <div className="shrink-0">
                    {(slip.correctCount || 0) / Math.max(1, slip.totalGames || 1) >= 0.5 ||
                    slip.keyGameHit ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                        <Check className="w-3.5 h-3.5" /> Racha mantenida
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-400">
                        <X className="w-3.5 h-3.5" /> Racha cortada
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
