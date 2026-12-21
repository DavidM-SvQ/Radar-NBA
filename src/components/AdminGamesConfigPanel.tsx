import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Gamepad2,
  Grid3X3,
  RefreshCw,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Users,
} from 'lucide-react';
import type { PlayerSummary } from '../types/nba';
import {
  fetchAdminGamesConfig,
  resetAdminGamesConfigDefaults,
  updateAdminGamesConfig,
} from '../utils/adminAuthClient';
import {
  DEFAULT_GAMES_CONFIG_VALUES,
  DEFAULT_GRID_CATEGORIES,
  filterPlayersByGamesConfig,
  GAMES_CONFIG_BOUNDS,
  GAMES_DIFFICULTY_PRESETS,
  getGridDifficultyLabel,
  GRID_CATEGORY_OPTIONS,
  GRID_DIFFICULTY_PRESETS,
  GRID_SEASON_OPTIONS,
  normalizeGamesConfig,
  type GamesConfig,
  type GamesConfigValues,
  type GamesDifficultyPreset,
  type GridCategoriesConfig,
  type GridDifficultyPreset,
  type GridSeasonSource,
  type MysteryOpeningClueMode,
} from '../utils/gamesConfig';
import { TeamLogo } from './NbaVisuals';

interface AdminGamesConfigPanelProps {
  players: PlayerSummary[];
  currentConfig: GamesConfig;
  onConfigSaved: (saved: GamesConfig) => void;
  onLockSession: () => void;
}

export function AdminGamesConfigPanel({
  players,
  currentConfig,
  onConfigSaved,
  onLockSession,
}: AdminGamesConfigPanelProps) {
  const [draft, setDraft] = useState<GamesConfigValues>(() => {
    const n = normalizeGamesConfig(currentConfig);
    const { updatedAt: _u, ...vals } = n;
    return vals;
  });
  const [loadingServer, setLoadingServer] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingServer(true);
    void fetchAdminGamesConfig().then((res) => {
      if (!active) return;
      setLoadingServer(false);
      if (res.unauthorized) {
        onLockSession();
        return;
      }
      if (res.ok && res.config) {
        const { updatedAt: _u, ...vals } = normalizeGamesConfig(res.config);
        setDraft(vals);
      }
    });
    return () => {
      active = false;
    };
  }, [onLockSession]);

  const eligiblePool = useMemo(
    () => filterPlayersByGamesConfig(players, draft),
    [players, draft]
  );

  const samplePlayers = useMemo(() => {
    const sorted = [...eligiblePool].sort((a, b) => (b.ptsAvg || 0) - (a.ptsAvg || 0));
    if (sorted.length <= 8) return sorted;
    // Show a realistic mix: top stars + mid-tier + edge of threshold
    const picks = [
      sorted[0],
      sorted[Math.floor(sorted.length * 0.15)],
      sorted[Math.floor(sorted.length * 0.35)],
      sorted[Math.floor(sorted.length * 0.55)],
      sorted[Math.floor(sorted.length * 0.78)],
      sorted[sorted.length - 1],
    ].filter(Boolean);
    return picks;
  }, [eligiblePool]);

  const handleSelectPreset = (preset: GamesDifficultyPreset) => {
    if (preset === 'custom') {
      setDraft((prev) => ({ ...prev, difficultyPreset: 'custom' }));
      return;
    }
    const meta = GAMES_DIFFICULTY_PRESETS[preset];
    setDraft((prev) => ({
      ...prev,
      difficultyPreset: preset,
      minMinutesPerGame: meta.minMinutesPerGame,
      minGamesPlayed: meta.minGamesPlayed,
    }));
  };

  const handleToggleGridSeason = (season: GridSeasonSource) => {
    setDraft((prev) => {
      const exists = prev.gridSeasons.includes(season);
      if (exists && prev.gridSeasons.length <= 1) {
        return prev; // Always keep at least 1 active season
      }
      const nextRaw = exists
        ? prev.gridSeasons.filter((s) => s !== season)
        : [...prev.gridSeasons, season];
      const ordered = GRID_SEASON_OPTIONS.map((o) => o.id).filter((s) => nextRaw.includes(s));
      return { ...prev, gridSeasons: ordered };
    });
  };

  const handleSelectGridDifficulty = (preset: Exclude<GridDifficultyPreset, 'custom'>) => {
    const meta = GRID_DIFFICULTY_PRESETS[preset];
    setDraft((prev) => ({
      ...prev,
      gridDifficultyPreset: preset,
      gridMinCandidatesPerCell: meta.minCandidatesPerCell,
    }));
  };

  const handleChangeGridMinCandidates = (rawVal: number) => {
    const clamped = Math.max(
      GAMES_CONFIG_BOUNDS.gridMinCandidatesPerCell.min,
      Math.min(GAMES_CONFIG_BOUNDS.gridMinCandidatesPerCell.max, Math.round(rawVal || 1))
    );
    let nextPreset: GridDifficultyPreset = 'custom';
    if (clamped === GRID_DIFFICULTY_PRESETS.easy.minCandidatesPerCell) nextPreset = 'easy';
    else if (clamped === GRID_DIFFICULTY_PRESETS.medium.minCandidatesPerCell) nextPreset = 'medium';
    else if (clamped === GRID_DIFFICULTY_PRESETS.hard.minCandidatesPerCell) nextPreset = 'hard';
    setDraft((prev) => ({
      ...prev,
      gridDifficultyPreset: nextPreset,
      gridMinCandidatesPerCell: clamped,
    }));
  };

  const handleToggleGridCategory = (key: keyof GridCategoriesConfig) => {
    setDraft((prev) => {
      const currentVal = prev.gridCategories[key];
      const enabledCount = Object.values(prev.gridCategories).filter(Boolean).length;
      if (currentVal && enabledCount <= 1) {
        return prev; // Always keep at least 1 category active
      }
      return {
        ...prev,
        gridCategories: {
          ...prev.gridCategories,
          [key]: !currentVal,
        },
      };
    });
  };

  const enabledGridCategoriesCount = useMemo(
    () => Object.values(draft.gridCategories).filter(Boolean).length,
    [draft.gridCategories]
  );

  const gridSummaryWarning = useMemo(() => {
    if (enabledGridCategoriesCount < 2) {
      return 'Con solo 1 familia de preguntas activa, el tablero puede quedarse sin cruces variados y recurrir al respaldo automático.';
    }
    if (draft.gridMinCandidatesPerCell >= 7) {
      return `Un mínimo de ≥${draft.gridMinCandidatesPerCell} opciones por casilla es muy exigente; si un cruce no lo alcanza, el motor relajará el umbral automáticamente para evitar tableros vacíos.`;
    }
    return null;
  }, [enabledGridCategoriesCount, draft.gridMinCandidatesPerCell]);

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    const res = await updateAdminGamesConfig(draft);
    setSaving(false);
    if (res.unauthorized) {
      onLockSession();
      return;
    }
    if (res.ok && res.config) {
      const { updatedAt: _u, ...vals } = res.config;
      setDraft(vals);
      onConfigSaved(res.config);
      setStatusMsg({
        type: 'ok',
        text: 'Configuración de Juegos y Retos guardada y aplicada en toda la web.',
      });
    } else {
      setStatusMsg({
        type: 'error',
        text: res.error || 'No se pudo guardar la configuración.',
      });
    }
  };

  const handleReset = async () => {
    setResetting(true);
    setStatusMsg(null);
    const res = await resetAdminGamesConfigDefaults();
    setResetting(false);
    if (res.unauthorized) {
      onLockSession();
      return;
    }
    if (res.ok && res.config) {
      const { updatedAt: _u, ...vals } = res.config;
      setDraft(vals);
      onConfigSaved(res.config);
      setStatusMsg({
        type: 'ok',
        text: 'Valores base restablecidos (Rotación habitual ≥18 MIN/P + modo Práctica activo).',
      });
    } else {
      setStatusMsg({
        type: 'error',
        text: res.error || 'No se pudieron restablecer los valores base.',
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Gamepad2 className="w-5 h-5 text-orange-400" />
            <h3 className="font-display text-lg font-bold text-slate-100">
              Juegos y Retos NBA
            </h3>
          </div>
          <p className="text-xs text-slate-400">
            Controla la visibilidad del icono en cabecera, los juegos habilitados, la dificultad del jugador misterioso y el bono de la Quiniela.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={resetting || saving}
            onClick={() => void handleReset()}
            className="min-h-[38px] px-3 rounded-lg bg-[#0B1120] hover:bg-[#182338] border border-[#1E293B] text-xs font-medium text-slate-300 hover:text-white inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Valores base</span>
          </button>
          <button
            type="button"
            disabled={saving || resetting || loadingServer}
            onClick={() => void handleSave()}
            className="min-h-[38px] px-4 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            {saving ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>{saving ? 'Guardando...' : 'Guardar cambios'}</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center gap-2 ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-200'
              : 'bg-rose-500/12 border-rose-500/35 text-rose-200'
          }`}
        >
          <Check className="w-4 h-4 shrink-0" />
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Visibility & Active Games */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-5 space-y-4">
        <h4 className="text-sm font-bold text-slate-100">Visibilidad y Catálogo de Juegos</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[
            {
              key: 'enabled' as const,
              title: 'Activar Plataforma de Juegos',
              desc: 'Muestra el icono de Juegos en la barra superior de cabecera.',
            },
            {
              key: 'practiceModeEnabled' as const,
              title: 'Modo Práctica Ilimitado',
              desc: 'Permite encadenar partidas extra sin alterar la racha del reto diario.',
            },
            {
              key: 'mysteryEnabled' as const,
              title: 'Juego 1 · ¿Quién es el Jugador?',
              desc: 'Reto de 6 intentos con tabla verde/ámbar, pista inicial alterna y pistas progresivas.',
            },
            {
              key: 'gridEnabled' as const,
              title: 'Juego 2 · Rejilla NBA 3×3',
              desc: 'Tablero de 9 casillas con cruces mixtos de equipos, estadísticas, salario y draft.',
            },
            {
              key: 'quinielaEnabled' as const,
              title: 'Juego 3 · Quiniela de la Jornada',
              desc: 'Pronósticos de la próxima noche NBA con Partido Clave y liquidación automática.',
            },
          ].map((item) => {
            const checked = draft[item.key];
            return (
              <label
                key={item.key}
                className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-[#0B1120] border border-[#1E293B] hover:border-slate-700 cursor-pointer transition-colors"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-slate-100">{item.title}</div>
                  <div className="text-[11px] text-slate-400 leading-relaxed">{item.desc}</div>
                </div>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, [item.key]: e.target.checked }))
                  }
                  className="mt-0.5 w-4 h-4 accent-orange-500 rounded cursor-pointer shrink-0"
                />
              </label>
            );
          })}
        </div>
      </div>

      {/* Difficulty Presets & Custom Pool Thresholds */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h4 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-amber-400" />
              <span>Dificultad del Reto «¿Quién es el Jugador?»</span>
            </h4>
            <p className="text-xs text-slate-400">
              Define qué jugadores 2026-27 pueden salir elegidos como objetivo diario y en práctica.
            </p>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-[#0B1120] border border-[#1E293B] text-xs font-mono tabular-nums text-amber-300 shrink-0 inline-flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            <span>{eligiblePool.length} jugadores elegibles</span>
          </div>
        </div>

        {/* Preset Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {(
            ['stars', 'rotation', 'deep_rotation', 'all_league'] as const
          ).map((presetId) => {
            const meta = GAMES_DIFFICULTY_PRESETS[presetId];
            const active = draft.difficultyPreset === presetId;
            return (
              <button
                key={presetId}
                type="button"
                onClick={() => handleSelectPreset(presetId)}
                className={`p-3 rounded-xl border text-left space-y-1 transition-colors ${
                  active
                    ? 'bg-orange-500/15 border-orange-400 text-slate-100'
                    : 'bg-[#0B1120] border-[#1E293B] hover:border-slate-600 text-slate-300'
                }`}
              >
                <div className="text-xs font-bold">{meta.shortLabel}</div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400">
                  ≥{meta.minMinutesPerGame} MIN · ≥{meta.minGamesPlayed} PJ
                </div>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => handleSelectPreset('custom')}
            className={`p-3 rounded-xl border text-left space-y-1 transition-colors ${
              draft.difficultyPreset === 'custom'
                ? 'bg-orange-500/15 border-orange-400 text-slate-100'
                : 'bg-[#0B1120] border-[#1E293B] hover:border-slate-600 text-slate-300'
            }`}
          >
            <div className="text-xs font-bold">Personalizado</div>
            <div className="text-[11px] text-slate-400">Umbrales a medida</div>
          </button>
        </div>

        {/* Sliders */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-3.5 rounded-xl bg-[#0B1120] border border-[#1E293B] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="games-min-mpg" className="font-semibold text-slate-200">
                Minutos mínimos por partido (MIN/P)
              </label>
              <span className="font-mono tabular-nums font-bold text-amber-300">
                ≥ {draft.minMinutesPerGame} MIN
              </span>
            </div>
            <input
              id="games-min-mpg"
              type="range"
              min={GAMES_CONFIG_BOUNDS.minMinutesPerGame.min}
              max={GAMES_CONFIG_BOUNDS.minMinutesPerGame.max}
              step={1}
              value={draft.minMinutesPerGame}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  difficultyPreset: 'custom',
                  minMinutesPerGame: Number(e.target.value),
                }))
              }
              className="w-full accent-orange-500"
            />
          </div>

          <div className="p-3.5 rounded-xl bg-[#0B1120] border border-[#1E293B] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="games-min-gp" className="font-semibold text-slate-200">
                Partidos mínimos jugados (2026-27)
              </label>
              <span className="font-mono tabular-nums font-bold text-amber-300">
                ≥ {draft.minGamesPlayed} PJ
              </span>
            </div>
            <input
              id="games-min-gp"
              type="range"
              min={GAMES_CONFIG_BOUNDS.minGamesPlayed.min}
              max={GAMES_CONFIG_BOUNDS.minGamesPlayed.max}
              step={1}
              value={draft.minGamesPlayed}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  difficultyPreset: 'custom',
                  minGamesPlayed: Number(e.target.value),
                }))
              }
              className="w-full accent-orange-500"
            />
          </div>
        </div>

        {/* Live Sample Preview */}
        {samplePlayers.length > 0 && (
          <div className="pt-3 border-t border-[#1E293B] space-y-2">
            <div className="text-[11px] font-semibold text-slate-400">
              Muestra representativa del pool resultante (de estrella a borde del umbral):
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {samplePlayers.map((p) => (
                <div
                  key={p.id}
                  className="px-2.5 py-2 rounded-lg bg-[#080E1B] border border-[#1E293B] space-y-0.5"
                >
                  <div className="flex items-center gap-1.5">
                    <TeamLogo abbr={p.teamAbbr} size="xs" />
                    <span className="text-[11px] font-semibold text-slate-100 truncate">
                      {p.name}
                    </span>
                  </div>
                  <div className="font-mono tabular-nums text-[10px] text-slate-400">
                    {(p.minutesAvg ?? 0).toFixed(1)} MIN · {(p.ptsAvg ?? 0).toFixed(1)} PTS
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 3x3 NBA Grid Dedicated Configuration */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#1E293B]">
          <div>
            <h4 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Grid3X3 className="w-4 h-4 text-orange-400" />
              <span>Configuración de Rejilla NBA 3×3</span>
            </h4>
            <p className="text-xs text-slate-400 mt-0.5">
              Define qué temporadas, qué mínimo de respuestas válidas por casilla y qué familias de criterios utiliza el generador diario y de práctica.
            </p>
          </div>
          <div className="font-mono tabular-nums text-[11px] text-slate-300 bg-[#0B1120] border border-[#1E293B] rounded-lg px-3 py-1.5 whitespace-nowrap shrink-0">
            {draft.gridSeasons.length} temp. · ≥{draft.gridMinCandidatesPerCell} opc. · {enabledGridCategoriesCount}/8 categorías
          </div>
        </div>

        {/* 1. Seasons */}
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
            <span className="text-xs font-bold text-slate-200">
              1. Temporadas para las preguntas estadísticas
            </span>
            <span className="text-[11px] text-slate-400">
              Cada casilla estadística indicará su temporada exacta ({draft.gridSeasons.map((s) => GRID_SEASON_OPTIONS.find((o) => o.id === s)?.shortTag).join(' / ')}).
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {GRID_SEASON_OPTIONS.map((opt) => {
              const active = draft.gridSeasons.includes(opt.id);
              const isOnlyOne = active && draft.gridSeasons.length === 1;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleToggleGridSeason(opt.id)}
                  aria-pressed={active}
                  disabled={isOnlyOne}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    active
                      ? 'bg-orange-500/12 border-orange-500/55 text-slate-100'
                      : 'bg-[#0B1120] border-[#1E293B] hover:border-[#2E3F5E] text-slate-300'
                  } ${isOnlyOne ? 'cursor-not-allowed' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold">{opt.label}</span>
                    <span
                      className={`font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                        active
                          ? 'bg-orange-500/20 border-orange-400/50 text-orange-200'
                          : 'bg-[#080E1B] border-[#1E293B] text-slate-500'
                      }`}
                    >
                      {opt.shortTag}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1 leading-snug">{opt.description}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Difficulty by minimum valid options per cell */}
        <div className="pt-4 border-t border-[#1E293B] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
            <span className="text-xs font-bold text-slate-200">
              2. Dificultad (opciones válidas mínimas por casilla)
            </span>
            <span className="font-mono tabular-nums text-[11px] text-amber-300">
              {getGridDifficultyLabel(draft)}
            </span>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(['easy', 'medium', 'hard'] as const).map((presetId) => {
                const meta = GRID_DIFFICULTY_PRESETS[presetId];
                const active = draft.gridDifficultyPreset === presetId;
                return (
                  <button
                    key={presetId}
                    type="button"
                    onClick={() => handleSelectGridDifficulty(presetId)}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      active
                        ? 'bg-sky-500/15 border-sky-400/60 text-slate-100'
                        : 'bg-[#0B1120] border-[#1E293B] hover:border-[#2E3F5E] text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold">{meta.shortLabel}</span>
                      {active && <Check className="w-3.5 h-3.5 text-sky-300 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                      {meta.description}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-5 p-3.5 rounded-xl bg-[#0B1120] border border-[#1E293B] flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <label htmlFor="grid-min-candidates" className="font-semibold text-slate-200">
                  Mínimo editable por casilla
                </label>
                <input
                  id="grid-min-candidates"
                  type="number"
                  min={GAMES_CONFIG_BOUNDS.gridMinCandidatesPerCell.min}
                  max={GAMES_CONFIG_BOUNDS.gridMinCandidatesPerCell.max}
                  value={draft.gridMinCandidatesPerCell}
                  onChange={(e) => handleChangeGridMinCandidates(Number(e.target.value))}
                  className="w-16 px-2 py-1 rounded-md bg-[#080E1B] border border-[#283548] text-center font-mono tabular-nums text-xs font-bold text-amber-300 focus:outline-none focus:border-orange-500"
                />
              </div>
              <input
                type="range"
                aria-label="Mínimo de jugadores válidos por casilla"
                min={GAMES_CONFIG_BOUNDS.gridMinCandidatesPerCell.min}
                max={GAMES_CONFIG_BOUNDS.gridMinCandidatesPerCell.max}
                step={1}
                value={draft.gridMinCandidatesPerCell}
                onChange={(e) => handleChangeGridMinCandidates(Number(e.target.value))}
                className="w-full accent-orange-500"
              />
              <div className="flex items-center justify-between font-mono text-[10px] text-slate-500">
                <span>1 (extremo)</span>
                <span>3 (estándar)</span>
                <span>5 (fácil)</span>
                <span>12 (muy amplio)</span>
              </div>
            </div>
          </div>
        </div>

        {/* 3. Ratios & Categories */}
        <div className="pt-4 border-t border-[#1E293B] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-slate-200 block">
                3. Ratios estadísticos y categorías permitidas
              </span>
              <span className="text-[11px] text-slate-400">
                Por defecto solo se activan ratios básicos junto a Equipos y Conferencia/División.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    gridCategories: { ...DEFAULT_GRID_CATEGORIES },
                  }))
                }
                className="px-2.5 py-1 rounded-lg bg-[#0B1120] hover:bg-[#182338] border border-[#283548] text-[11px] font-semibold text-slate-300 whitespace-nowrap"
              >
                Solo básicos (defecto)
              </button>
              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    gridCategories: {
                      basicStats: true,
                      advancedStats: true,
                      team: true,
                      conferenceDiv: true,
                      nationality: true,
                      salary: true,
                      draft: true,
                      profile: true,
                    },
                  }))
                }
                className="px-2.5 py-1 rounded-lg bg-[#0B1120] hover:bg-[#182338] border border-[#283548] text-[11px] font-semibold text-sky-300 whitespace-nowrap"
              >
                Activar todas
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Ratios Estadísticos */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-400/90">
                Ratios estadísticos (por temporada marcada)
              </div>
              <div className="space-y-2">
                {GRID_CATEGORY_OPTIONS.filter((c) => c.group === 'stats').map((cat) => {
                  const active = draft.gridCategories[cat.key];
                  return (
                    <label
                      key={cat.key}
                      className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                        active
                          ? 'bg-emerald-500/10 border-emerald-500/40 text-slate-100'
                          : 'bg-[#0B1120] border-[#1E293B] text-slate-400'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => handleToggleGridCategory(cat.key)}
                        className="mt-0.5 accent-emerald-400"
                      />
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-xs font-semibold text-slate-100">{cat.label}</div>
                        <div className="text-[11px] text-slate-400 leading-snug">
                          {cat.description}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Atributos y Contexto */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300/90">
                Equipo, nacionalidad, salario, draft y perfil
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {GRID_CATEGORY_OPTIONS.filter((c) => c.group === 'context').map((cat) => {
                  const active = draft.gridCategories[cat.key];
                  return (
                    <label
                      key={cat.key}
                      className={`flex items-start gap-2 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                        active
                          ? 'bg-emerald-500/10 border-emerald-500/40 text-slate-100'
                          : 'bg-[#0B1120] border-[#1E293B] text-slate-400'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => handleToggleGridCategory(cat.key)}
                        className="mt-0.5 accent-emerald-400 shrink-0"
                      />
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-xs font-semibold text-slate-100 leading-tight">
                          {cat.label}
                        </div>
                        <div className="text-[10px] text-slate-400 leading-snug">
                          {cat.description}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {gridSummaryWarning && (
            <div className="px-3.5 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{gridSummaryWarning}</span>
            </div>
          )}
        </div>
      </div>

      {/* Opening Clue Mode + Quiniela Key Game Bonus */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-5 space-y-3">
          <h4 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-sky-400" />
            <span>Pista Inicial de «¿Quién es el Jugador?»</span>
          </h4>
          <p className="text-xs text-slate-400">
            Elige si el reto diario alterna automáticamente entre la línea estadística y la silueta de tiro, o si prefieres fijar uno.
          </p>
          <div className="space-y-2">
            {(
              [
                {
                  id: 'alternate',
                  label: 'Alternar cada día (Recomendado)',
                  desc: 'Un día arranca con Línea Estadística 26-27 y al siguiente con Silueta de Mapa de Tiro NBA.',
                },
                {
                  id: 'stats',
                  label: 'Siempre Línea Estadística 26-27',
                  desc: 'Muestra PTS, REB, AST, %TC, %T3, TS% y MIN desde el intento 1.',
                },
                {
                  id: 'shot_chart',
                  label: 'Siempre Silueta de Mapa de Tiro NBA',
                  desc: 'Muestra el mapa de calor anónimo por zonas como pista de apertura.',
                },
              ] as Array<{ id: MysteryOpeningClueMode; label: string; desc: string }>
            ).map((opt) => (
              <label
                key={opt.id}
                className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                  draft.mysteryOpeningClueMode === opt.id
                    ? 'bg-sky-500/12 border-sky-400/50 text-slate-100'
                    : 'bg-[#0B1120] border-[#1E293B] text-slate-300'
                }`}
              >
                <input
                  type="radio"
                  name="opening-clue-mode"
                  checked={draft.mysteryOpeningClueMode === opt.id}
                  onChange={() =>
                    setDraft((prev) => ({ ...prev, mysteryOpeningClueMode: opt.id }))
                  }
                  className="mt-0.5 accent-sky-400"
                />
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold">{opt.label}</div>
                  <div className="text-[11px] text-slate-400">{opt.desc}</div>
                </div>
              </label>
            ))}
          </div>
        </div>

        <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-5 space-y-4">
          <h4 className="text-sm font-bold text-slate-100">
            Bono del Partido Clave (Quiniela)
          </h4>
          <p className="text-xs text-slate-400">
            Puntos extra que suma acertar el Partido Clave de la jornada además del punto base por victoria.
          </p>
          <div className="p-4 rounded-xl bg-[#0B1120] border border-[#1E293B] space-y-3">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="quiniela-bonus" className="font-semibold text-slate-200">
                Bono Partido Clave
              </label>
              <span className="font-mono tabular-nums font-bold text-amber-300">
                +{draft.quinielaKeyGameBonus} extra (Total {1 + draft.quinielaKeyGameBonus} pts)
              </span>
            </div>
            <input
              id="quiniela-bonus"
              type="range"
              min={GAMES_CONFIG_BOUNDS.quinielaKeyGameBonus.min}
              max={GAMES_CONFIG_BOUNDS.quinielaKeyGameBonus.max}
              step={1}
              value={draft.quinielaKeyGameBonus}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  quinielaKeyGameBonus: Number(e.target.value),
                }))
              }
              className="w-full accent-orange-500"
            />
            <div className="text-[11px] text-slate-400">
              Valor por defecto: +{DEFAULT_GAMES_CONFIG_VALUES.quinielaKeyGameBonus} extra ({1 + DEFAULT_GAMES_CONFIG_VALUES.quinielaKeyGameBonus} pts totales).
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
