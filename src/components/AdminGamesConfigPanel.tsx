import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Gamepad2,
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
  filterPlayersByGamesConfig,
  GAMES_CONFIG_BOUNDS,
  GAMES_DIFFICULTY_PRESETS,
  normalizeGamesConfig,
  type GamesConfig,
  type GamesConfigValues,
  type GamesDifficultyPreset,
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
