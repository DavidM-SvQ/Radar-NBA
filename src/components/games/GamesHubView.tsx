import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarCheck2,
  CheckCircle2,
  Flame,
  Gamepad2,
  Grid3X3,
  HelpCircle,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  DraftHistoryPayload,
  InjuriesRotationPayload,
  LeagueContractsPayload,
  PlayerSummary,
  ScoreboardGame,
  TeamSummary,
} from '../../types/nba';
import { fetchLeagueContractsClient } from '../../utils/contractsClient';
import { fetchDraftHistoryClient } from '../../utils/draftClient';
import {
  getGamesDifficultyLabel,
  type GamesConfig,
} from '../../utils/gamesConfig';
import {
  computeGlobalHubSummary,
  getGamesTodayIso,
  loadGamesStorageState,
  saveGamesStorageState,
  type GamesStorageState,
} from '../../utils/gamesStorage';
import { settlePendingQuinielaSlips } from '../../utils/quinielaEngine';
import { MysteryPlayerGame } from './MysteryPlayerGame';
import { NbaGridGame } from './NbaGridGame';
import { QuinielaGame } from './QuinielaGame';

export type ActiveGameSubView = 'hub' | 'mystery' | 'grid' | 'quiniela';

interface GamesHubViewProps {
  players: PlayerSummary[];
  teams: TeamSummary[];
  scoreboard: ScoreboardGame[];
  injuriesData: InjuriesRotationPayload | null;
  gamesConfig: GamesConfig;
  onInspectPlayer: (playerId: string) => void;
}

export function GamesHubView({
  players,
  teams,
  scoreboard,
  injuriesData,
  gamesConfig,
  onInspectPlayer,
}: GamesHubViewProps) {
  const [subView, setSubView] = useState<ActiveGameSubView>('hub');
  const [storageState, setStorageState] = useState<GamesStorageState>(() =>
    loadGamesStorageState()
  );
  const [contractsData, setContractsData] = useState<LeagueContractsPayload | null>(null);
  const [draftData, setDraftData] = useState<DraftHistoryPayload | null>(null);

  const todayIso = useMemo(() => getGamesTodayIso(), []);

  // Load contracts + draft lazily on entering the Games Hub
  useEffect(() => {
    let cancelled = false;
    void fetchLeagueContractsClient(false)
      .then((res) => {
        if (!cancelled) setContractsData(res);
      })
      .catch(() => {});
    void fetchDraftHistoryClient(false)
      .then((res) => {
        if (!cancelled) setDraftData(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Automatically settle any completed Quiniela slips when team results arrive
  useEffect(() => {
    if (!teams || teams.length === 0) return;
    setStorageState((prev) => {
      const { nextState, settledNow } = settlePendingQuinielaSlips(prev, teams, scoreboard);
      if (settledNow > 0) {
        saveGamesStorageState(nextState);
        return nextState;
      }
      return prev;
    });
  }, [teams, scoreboard]);

  // If Admin disables a currently open game, safely return to Hub
  useEffect(() => {
    if (subView === 'mystery' && !gamesConfig.mysteryEnabled) setSubView('hub');
    if (subView === 'grid' && !gamesConfig.gridEnabled) setSubView('hub');
    if (subView === 'quiniela' && !gamesConfig.quinielaEnabled) setSubView('hub');
  }, [subView, gamesConfig]);

  const handleUpdateStorage = (
    updater: (prev: GamesStorageState) => GamesStorageState
  ) => {
    setStorageState((prev) => {
      const next = updater(prev);
      saveGamesStorageState(next);
      return next;
    });
  };

  const handleToggleSound = () => {
    handleUpdateStorage((prev) => ({
      ...prev,
      soundEnabled: !prev.soundEnabled,
    }));
  };

  const summary = useMemo(
    () => computeGlobalHubSummary(storageState, todayIso),
    [storageState, todayIso]
  );

  const enabledGamesCount =
    (gamesConfig.mysteryEnabled ? 1 : 0) +
    (gamesConfig.gridEnabled ? 1 : 0) +
    (gamesConfig.quinielaEnabled ? 1 : 0);

  return (
    <div className="space-y-6">
      {/* Top Sub-Navigation & Sound Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0D1526] border border-[#1E293B]">
          <button
            type="button"
            onClick={() => setSubView('hub')}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              subView === 'hub'
                ? 'bg-orange-500 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-[#182338]'
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5" />
            <span>Hub de Juegos</span>
          </button>

          {gamesConfig.mysteryEnabled && (
            <button
              type="button"
              onClick={() => setSubView('mystery')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                subView === 'mystery'
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>¿Quién es el Jugador?</span>
            </button>
          )}

          {gamesConfig.gridEnabled && (
            <button
              type="button"
              onClick={() => setSubView('grid')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                subView === 'grid'
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5" />
              <span>Rejilla 3×3</span>
            </button>
          )}

          {gamesConfig.quinielaEnabled && (
            <button
              type="button"
              onClick={() => setSubView('quiniela')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                subView === 'quiniela'
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              <CalendarCheck2 className="w-3.5 h-3.5" />
              <span>Quiniela</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleToggleSound}
          aria-pressed={storageState.soundEnabled}
          className="self-start sm:self-auto min-h-[38px] px-3 rounded-lg bg-[#131C2E] border border-[#1E293B] hover:border-slate-600 text-xs font-medium text-slate-300 hover:text-white inline-flex items-center gap-1.5 transition-colors"
        >
          {storageState.soundEnabled ? (
            <>
              <Volume2 className="w-3.5 h-3.5 text-amber-400" />
              <span>Sonido activo</span>
            </>
          ) : (
            <>
              <VolumeX className="w-3.5 h-3.5 text-slate-500" />
              <span>Sonido silenciado</span>
            </>
          )}
        </button>
      </div>

      {subView === 'hub' && (
        <div className="space-y-6">
          {/* Global Scoreboard Hero */}
          <div className="bg-[#131C2E] border border-[#1E293B] rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-amber-400">
                  Plataforma de Retos Diarios · Temporada 2026-27
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-100 tracking-tight">
                  Juegos y Scouting NBA
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
                  Pon a prueba tu lectura de la temporada 2026-27 con datos reales de eficiencia, mapas de tiro, salarios y draft. Tu racha y marcador se guardan automáticamente en este dispositivo.
                </p>
              </div>
              <div className="text-xs text-slate-400 font-mono tabular-nums shrink-0">
                Nivel activo: <span className="text-slate-200 font-semibold">{getGamesDifficultyLabel(gamesConfig)}</span>
              </div>
            </div>

            <div className="grid grid-cols-3 bg-[#080E1B] border border-[#1E293B] rounded-xl divide-x divide-[#1E293B]">
              <div className="p-3.5 sm:p-4">
                <div className="text-[11px] text-slate-400">Puntos globales</div>
                <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-amber-300 mt-1 inline-flex items-center gap-1.5">
                  <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>{summary.totalPoints}</span>
                </div>
              </div>
              <div className="p-3.5 sm:p-4">
                <div className="text-[11px] text-slate-400">Mejor racha activa</div>
                <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-orange-400 mt-1 inline-flex items-center gap-1.5">
                  <Flame className="w-4 h-4 text-orange-400 shrink-0" />
                  <span>{summary.bestActiveStreak} d</span>
                </div>
              </div>
              <div className="p-3.5 sm:p-4">
                <div className="text-[11px] text-slate-400">Retos de hoy</div>
                <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-emerald-400 mt-1">
                  {summary.dailyCompletedCount}/{enabledGamesCount}
                </div>
              </div>
            </div>
          </div>

          {/* 3 Modular Game Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {gamesConfig.mysteryEnabled && (
              <div className="bg-[#131C2E] border border-[#1E293B] hover:border-amber-500/40 rounded-2xl p-5 flex flex-col justify-between gap-5 transition-colors">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                      <HelpCircle className="w-5 h-5" />
                    </div>
                    {summary.mysteryDoneToday ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                        <CheckCircle2 className="w-4 h-4" /> Completado hoy
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-amber-300">Reto diario listo</span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="font-display text-lg font-bold text-slate-100">
                      ¿Quién es el Jugador?
                    </h3>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Adivina al jugador oculto en 6 intentos combinando tabla verde/ámbar, pistas progresivas y pista inicial alterna entre línea 26-27 y mapa de tiro NBA.
                    </p>
                  </div>
                  <div className="pt-2 border-t border-[#1E293B] flex items-center justify-between text-xs font-mono tabular-nums text-slate-400">
                    <span>Victorias: {storageState.mysteryStats.won}/{storageState.mysteryStats.played}</span>
                    <span>Racha: {storageState.mysteryStats.currentStreak}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSubView('mystery')}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <span>{summary.mysteryDoneToday ? 'Ver resultado / Práctica' : 'Jugar reto diario'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {gamesConfig.gridEnabled && (
              <div className="bg-[#131C2E] border border-[#1E293B] hover:border-sky-500/40 rounded-2xl p-5 flex flex-col justify-between gap-5 transition-colors">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
                      <Grid3X3 className="w-5 h-5" />
                    </div>
                    {summary.gridDoneToday ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                        <CheckCircle2 className="w-4 h-4" /> Completada hoy
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-sky-300">Tablero 3×3 listo</span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="font-display text-lg font-bold text-slate-100">
                      Rejilla NBA 3×3
                    </h3>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Cruza equipos y conferencias con estadísticas 2026-27, salarios y draft. 9 vidas, índice de rareza y explorador completo de soluciones.
                    </p>
                  </div>
                  <div className="pt-2 border-t border-[#1E293B] flex items-center justify-between text-xs font-mono tabular-nums text-slate-400">
                    <span>Plenos 9/9: {storageState.gridStats.perfectGrids}</span>
                    <span>Racha: {storageState.gridStats.currentStreak}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSubView('grid')}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <span>{summary.gridDoneToday ? 'Revisar / Práctica 3×3' : 'Abrir Rejilla 3×3'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {gamesConfig.quinielaEnabled && (
              <div className="bg-[#131C2E] border border-[#1E293B] hover:border-emerald-500/40 rounded-2xl p-5 flex flex-col justify-between gap-5 transition-colors">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                      <CalendarCheck2 className="w-5 h-5" />
                    </div>
                    {summary.quinielaPickedToday ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                        <CheckCircle2 className="w-4 h-4" /> Quiniela sellada
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-emerald-300">Jornada abierta</span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="font-display text-lg font-bold text-slate-100">
                      Quiniela de la Jornada
                    </h3>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Elige a los ganadores de la próxima noche NBA con bono extra en el Partido Clave (+{1 + gamesConfig.quinielaKeyGameBonus} pts) y corrección automática.
                    </p>
                  </div>
                  <div className="pt-2 border-t border-[#1E293B] flex items-center justify-between text-xs font-mono tabular-nums text-slate-400">
                    <span>Puntos: {storageState.quinielaStats.totalPoints}</span>
                    <span>Racha: {storageState.quinielaStats.currentStreak}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSubView('quiniela')}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <span>{summary.quinielaPickedToday ? 'Editar pronósticos' : 'Hacer Quiniela'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {subView === 'mystery' && gamesConfig.mysteryEnabled && (
        <MysteryPlayerGame
          players={players}
          teams={teams}
          contractsData={contractsData}
          draftData={draftData}
          gamesConfig={gamesConfig}
          todayIso={todayIso}
          storageState={storageState}
          onUpdateStorage={handleUpdateStorage}
          onInspectPlayer={onInspectPlayer}
        />
      )}

      {subView === 'grid' && gamesConfig.gridEnabled && (
        <NbaGridGame
          players={players}
          contractsData={contractsData}
          draftData={draftData}
          gamesConfig={gamesConfig}
          todayIso={todayIso}
          storageState={storageState}
          onUpdateStorage={handleUpdateStorage}
          onInspectPlayer={onInspectPlayer}
        />
      )}

      {subView === 'quiniela' && gamesConfig.quinielaEnabled && (
        <QuinielaGame
          teams={teams}
          players={players}
          scoreboard={scoreboard}
          injuriesData={injuriesData}
          gamesConfig={gamesConfig}
          storageState={storageState}
          onUpdateStorage={handleUpdateStorage}
        />
      )}
    </div>
  );
}
