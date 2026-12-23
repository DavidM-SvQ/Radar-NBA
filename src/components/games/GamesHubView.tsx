import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  Award,
  Bell,
  Briefcase,
  CalendarCheck2,
  CheckCircle2,
  Crosshair,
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
  gridConfigNeedsHistoryIndex,
  type GamesConfig,
  type GridHistoryIndexPayload,
} from '../../utils/gamesConfig';
import {
  computeGlobalHubSummary,
  getGamesTodayIso,
  loadGamesStorageState,
  saveGamesStorageState,
  type GamesStorageState,
} from '../../utils/gamesStorage';
import { openBrowserNotificationsModal } from '../../utils/browserNotificationsEngine';
import { settlePendingQuinielaSlips } from '../../utils/quinielaEngine';
import { useUserAuth } from '../../context/UserAuthContext';
import { LocalBadgesShelf } from './LocalBadgesShelf';

const BlindShotChartGame = lazy(() =>
  import('./BlindShotChartGame').then((m) => ({ default: m.BlindShotChartGame }))
);
const ContractDraftQuizGame = lazy(() =>
  import('./ContractDraftQuizGame').then((m) => ({ default: m.ContractDraftQuizGame }))
);
const HigherLowerGame = lazy(() =>
  import('./HigherLowerGame').then((m) => ({ default: m.HigherLowerGame }))
);
const MysteryPlayerGame = lazy(() =>
  import('./MysteryPlayerGame').then((m) => ({ default: m.MysteryPlayerGame }))
);
const NbaGridGame = lazy(() =>
  import('./NbaGridGame').then((m) => ({ default: m.NbaGridGame }))
);
const QuinielaGame = lazy(() =>
  import('./QuinielaGame').then((m) => ({ default: m.QuinielaGame }))
);

export type ActiveGameSubView =
  | 'hub'
  | 'mystery'
  | 'grid'
  | 'quiniela'
  | 'contract_draft'
  | 'blind_shot'
  | 'higher_lower';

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
  const { user, scheduleGamesProgressSync } = useUserAuth();
  const [subView, setSubView] = useState<ActiveGameSubView>('hub');
  const [storageState, setStorageState] = useState<GamesStorageState>(() =>
    loadGamesStorageState()
  );
  const [contractsData, setContractsData] = useState<LeagueContractsPayload | null>(null);
  const [draftData, setDraftData] = useState<DraftHistoryPayload | null>(null);
  const [gridHistoryIndex, setGridHistoryIndex] = useState<GridHistoryIndexPayload | null>(null);
  const [gridHistoryLoading, setGridHistoryLoading] = useState(false);

  const todayIso = useMemo(() => getGamesTodayIso(), []);
  const needsGridHistory = useMemo(
    () => gridConfigNeedsHistoryIndex(gamesConfig),
    [gamesConfig]
  );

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

  // Load compact 2025-26 + career history index lazily ONLY when Admin enabled those seasons for the Grid
  useEffect(() => {
    if (!needsGridHistory || gridHistoryIndex) return;
    let cancelled = false;
    setGridHistoryLoading(true);
    fetch('/api/nba/games/grid-history-index')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && data.players && typeof data.players === 'object') {
          setGridHistoryIndex({
            generatedAt: String(data.generatedAt || ''),
            playerCount: Number(data.playerCount) || 0,
            players: data.players,
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setGridHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [needsGridHistory, gridHistoryIndex]);

  // Automatically settle any completed Quiniela slips when team results arrive
  useEffect(() => {
    if (!teams || teams.length === 0) return;
    setStorageState((prev) => {
      const { nextState, settledNow } = settlePendingQuinielaSlips(prev, teams, scoreboard);
      if (settledNow > 0) {
        saveGamesStorageState(nextState);
        scheduleGamesProgressSync();
        return nextState;
      }
      return prev;
    });
  }, [teams, scoreboard, scheduleGamesProgressSync]);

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
      scheduleGamesProgressSync();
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

  const enabledDailyGamesCount =
    (gamesConfig.mysteryEnabled ? 1 : 0) +
    (gamesConfig.gridEnabled ? 1 : 0) +
    (gamesConfig.quinielaEnabled ? 1 : 0) +
    2;

  return (
    <div className="space-y-6">
      {/* Top Sub-Navigation & Sound Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0D1526] border border-[#1E293B]">
          <button
            type="button"
            onClick={() => setSubView('hub')}
            className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              subView === 'hub'
                ? 'bg-orange-500 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-[#182338]'
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5 shrink-0" />
            <span>Hub</span>
          </button>

          {gamesConfig.mysteryEnabled && (
            <button
              type="button"
              onClick={() => setSubView('mystery')}
              className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                subView === 'mystery'
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5 shrink-0" />
              <span>¿Quién es?</span>
            </button>
          )}

          {gamesConfig.gridEnabled && (
            <button
              type="button"
              onClick={() => setSubView('grid')}
              className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                subView === 'grid'
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5 shrink-0" />
              <span>Rejilla 3×3</span>
            </button>
          )}

          {gamesConfig.quinielaEnabled && (
            <button
              type="button"
              onClick={() => setSubView('quiniela')}
              className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                subView === 'quiniela'
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              <CalendarCheck2 className="w-3.5 h-3.5 shrink-0" />
              <span>Quiniela</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSubView('contract_draft')}
            className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              subView === 'contract_draft'
                ? 'bg-orange-500 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-[#182338]'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5 shrink-0" />
            <span>Contrato/Draft</span>
          </button>

          <button
            type="button"
            onClick={() => setSubView('blind_shot')}
            className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              subView === 'blind_shot'
                ? 'bg-orange-500 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-[#182338]'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5 shrink-0" />
            <span>Tiro a Ciegas</span>
          </button>

          <button
            type="button"
            onClick={() => setSubView('higher_lower')}
            className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              subView === 'higher_lower'
                ? 'bg-orange-500 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-[#182338]'
            }`}
          >
            <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
            <span>Mayor o Menor</span>
          </button>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => openBrowserNotificationsModal()}
            title="Activar o configurar el recordatorio diario de Juegos NBA en tu navegador"
            className="min-h-[36px] px-3 rounded-lg bg-[#131C2E] border border-[#1E293B] hover:border-orange-500/45 text-xs font-medium text-slate-300 hover:text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Bell className="w-3.5 h-3.5 text-orange-400" />
            <span>Recordatorio</span>
          </button>

          <button
            type="button"
            onClick={handleToggleSound}
            aria-pressed={storageState.soundEnabled}
            className="min-h-[36px] px-3 rounded-lg bg-[#131C2E] border border-[#1E293B] hover:border-slate-600 text-xs font-medium text-slate-300 hover:text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            {storageState.soundEnabled ? (
              <>
                <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                <span>Sonido activo</span>
              </>
            ) : (
              <>
                <VolumeX className="w-3.5 h-3.5 text-slate-500" />
                <span>Silenciado</span>
              </>
            )}
          </button>
        </div>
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
                  Pon a prueba tu lectura de la temporada 2026-27 con 6 retos interactivos sobre estadísticas reales, cartas de tiro, salarios CBA y Draft.{' '}
                  {user
                    ? 'Tu progreso e insignias se sincronizan automáticamente con tu cuenta de Google.'
                    : 'Todo tu progreso e insignias se guardan localmente (inicia sesión con Google para sincronizarlos en la nube).'}
                </p>
              </div>
              <div className="text-xs text-slate-400 font-mono tabular-nums shrink-0">
                Nivel activo: <span className="text-slate-200 font-semibold">{getGamesDifficultyLabel(gamesConfig)}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#080E1B] border border-[#1E293B] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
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
                  {summary.dailyCompletedCount}/{enabledDailyGamesCount}
                </div>
              </div>
              <div className="p-3.5 sm:p-4">
                <div className="text-[11px] text-slate-400">Insignias locales</div>
                <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-sky-300 mt-1 inline-flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>
                    {summary.badgesUnlocked}/{summary.badgesTotal}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 6 Modular Game Cards (3×2 Balanced Grid) */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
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
                      Adivina al jugador oculto en 6 intentos combinando tabla verde/ámbar y pistas progresivas de estadística, altura, edad y nacionalidad.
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

            {/* Game 4: Adivina el Contrato / Draft */}
            <div className="bg-[#131C2E] border border-[#1E293B] hover:border-orange-500/40 rounded-2xl p-5 flex flex-col justify-between gap-5 transition-colors">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center text-orange-400">
                    <Briefcase className="w-5 h-5" />
                  </div>
                  {summary.contractDraftDoneToday ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                      <CheckCircle2 className="w-4 h-4" /> Completado hoy
                    </span>
                  ) : (
                    <span className="text-xs font-semibold text-orange-300">5 preguntas listas</span>
                  )}
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-display text-lg font-bold text-slate-100">
                    Adivina el Contrato / Draft
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Reto rápido de 5 preguntas combinando salarios reales 2026-27 y picks históricos del Draft (2001–2026), con resumen estilo Wordle.
                  </p>
                </div>
                <div className="pt-2 border-t border-[#1E293B] flex items-center justify-between text-xs font-mono tabular-nums text-slate-400">
                  <span>Plenos 5/5: {storageState.contractDraftStats.perfectRuns}</span>
                  <span>Racha: {storageState.contractDraftStats.currentStreak}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSubView('contract_draft')}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-orange-500/20 hover:bg-orange-500/30 border border-orange-400/40 text-orange-200 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <span>{summary.contractDraftDoneToday ? 'Revisar / Práctica' : 'Jugar 5 preguntas'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {/* Game 5: Mapa de Tiro a Ciegas */}
            <div className="bg-[#131C2E] border border-[#1E293B] hover:border-amber-400/40 rounded-2xl p-5 flex flex-col justify-between gap-5 transition-colors">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
                    <Crosshair className="w-5 h-5" />
                  </div>
                  {summary.blindShotDoneToday ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                      <CheckCircle2 className="w-4 h-4" /> Completado hoy
                    </span>
                  ) : (
                    <span className="text-xs font-semibold text-amber-300">Carta de tiro lista</span>
                  )}
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-display text-lg font-bold text-slate-100">
                    Mapa de Tiro a Ciegas
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Identifica al jugador viendo únicamente su media pista oficial de 6 zonas (volumen y eficiencia frente a la media NBA) en 5 intentos.
                  </p>
                </div>
                <div className="pt-2 border-t border-[#1E293B] flex items-center justify-between text-xs font-mono tabular-nums text-slate-400">
                  <span>Victorias: {storageState.blindShotStats.won}/{storageState.blindShotStats.played}</span>
                  <span>Racha: {storageState.blindShotStats.currentStreak}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSubView('blind_shot')}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <span>{summary.blindShotDoneToday ? 'Ver resultado / Práctica' : 'Abrir Mapa a Ciegas'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {/* Game 6: Mayor o Menor (Higher / Lower) */}
            <div className="bg-[#131C2E] border border-[#1E293B] hover:border-sky-400/40 rounded-2xl p-5 flex flex-col justify-between gap-5 transition-colors">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-300">
                    <ArrowUpDown className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-mono tabular-nums font-semibold text-sky-300">
                    Récord: {storageState.higherLowerStats.bestStreak}
                  </span>
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-display text-lg font-bold text-slate-100">
                    Mayor o Menor
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Racha infinita cara a cara comparando PTS, REB, AST, triples, TS%, Stocks, minutos y salario 2026-27 entre jugadores NBA.
                  </p>
                </div>
                <div className="pt-2 border-t border-[#1E293B] flex items-center justify-between text-xs font-mono tabular-nums text-slate-400">
                  <span>Partidas: {storageState.higherLowerStats.gamesPlayed}</span>
                  <span>Aciertos: {storageState.higherLowerStats.totalCorrect}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSubView('higher_lower')}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <span>Iniciar racha infinita</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Local Achievements & Wordle Summary Shelf */}
          <LocalBadgesShelf storageState={storageState} todayIso={todayIso} />
        </div>
      )}

      {subView !== 'hub' && (
        <Suspense
          fallback={
            <div className="bg-[#131C2E] border border-[#1E293B] rounded-2xl p-8 flex flex-col items-center justify-center gap-3 min-h-[280px]">
              <div className="w-8 h-8 rounded-full border-2 border-orange-500 border-t-transparent animate-spin" />
              <div className="text-xs font-medium text-slate-400">
                Cargando tablero del juego...
              </div>
            </div>
          }
        >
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
              historyIndex={gridHistoryIndex}
              historyLoading={gridHistoryLoading}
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

          {subView === 'contract_draft' && (
            <ContractDraftQuizGame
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

          {subView === 'blind_shot' && (
            <BlindShotChartGame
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

          {subView === 'higher_lower' && (
            <HigherLowerGame
              players={players}
              contractsData={contractsData}
              draftData={draftData}
              todayIso={todayIso}
              storageState={storageState}
              onUpdateStorage={handleUpdateStorage}
            />
          )}
        </Suspense>
      )}
    </div>
  );
}
