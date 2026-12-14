import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import {
  BookOpen,
  CalendarDays,
  ChevronDown,
  SlidersHorizontal,
  Star,
} from "lucide-react";
import {
  WINDOW_SIZE_PRESETS,
  type ActiveSection,
  type ExperienceMode,
  type SeasonMode,
  type ThresholdSettings,
} from "../../types/nba";
import {
  FILTER_PRESETS,
  describeSliderSurpriseLevel,
  detectActivePreset,
} from "../../utils/humanize";
import { MetricInfoTooltip } from "../MetricUiHelpers";
import { ALL_AVAILABLE_SEASONS, DEFAULT_THRESHOLDS } from "./appLazyViews";

export interface AppTemporalControlsBarProps {
  activeSection: ActiveSection;
  experienceMode: ExperienceMode;
  seasonMode: SeasonMode;
  selectedSeasonTokens: string[];
  settings: ThresholdSettings;
  activePreset: ReturnType<typeof detectActivePreset>;
  onlyWatchlist: boolean;
  watchlistIds: Set<string>;
  temporalSampleOpen: boolean;
  showThresholdBar: boolean;
  setTemporalSampleOpen: Dispatch<SetStateAction<boolean>>;
  setShowThresholdBar: Dispatch<SetStateAction<boolean>>;
  setSeasonMode: Dispatch<SetStateAction<SeasonMode>>;
  setSettings: Dispatch<SetStateAction<ThresholdSettings>>;
  setOnlyWatchlist: Dispatch<SetStateAction<boolean>>;
  handleToggleSeasonMode: (seasonId: string) => void;
  handleNavigateSection: (section: ActiveSection, opts?: { replace?: boolean }) => void;
}

export function AppTemporalControlsBar(props: AppTemporalControlsBarProps) {
  const {
    activeSection,
    experienceMode,
    seasonMode,
    selectedSeasonTokens,
    settings,
    activePreset,
    onlyWatchlist,
    watchlistIds,
    temporalSampleOpen,
    showThresholdBar,
    setTemporalSampleOpen,
    setShowThresholdBar,
    setSeasonMode,
    setSettings,
    setOnlyWatchlist,
    handleToggleSeasonMode,
    handleNavigateSection,
  } = props;

  const [customWindowInput, setCustomWindowInput] = useState(
    String(settings.windowSize)
  );

  useEffect(() => {
    setCustomWindowInput(String(settings.windowSize));
  }, [settings.windowSize]);

  const commitCustomWindow = (raw: string) => {
    const parsed = Number(raw);
    if (!raw.trim() || !Number.isFinite(parsed)) {
      setCustomWindowInput(String(settings.windowSize));
      return;
    }
    const clamped = Math.max(1, Math.min(82, Math.round(parsed)));
    setCustomWindowInput(String(clamped));
    if (clamped !== settings.windowSize) {
      setSettings((prev) => ({ ...prev, windowSize: clamped }));
    }
  };

  return (
    <>
          {/* Homogeneous Global "Muestra temporal:" Container (collapsed by default across all viewports) */}
          {activeSection !== 'milestones' &&
            activeSection !== 'heroic' &&
            activeSection !== 'awards' &&
            activeSection !== 'glossary' &&
            activeSection !== 'fantasy_espn' &&
            activeSection !== 'games' &&
            activeSection !== 'my_nba' &&
            activeSection !== 'standings' &&
            activeSection !== 'duel' &&
            activeSection !== 'gameday' && (
            <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg px-3 py-1.5">
              {/* Compact Single-Line Summary Header (always visible; collapsed height ~40px) */}
              <div className="flex items-center justify-between gap-2 min-h-[32px]">
                <button
                  type="button"
                  onClick={() => setTemporalSampleOpen((prev) => !prev)}
                  aria-expanded={temporalSampleOpen}
                  className="flex-1 min-w-0 flex items-center gap-1.5 sm:gap-2 text-left text-xs py-1 rounded-md text-slate-300 hover:text-white transition-colors"
                >
                  <CalendarDays className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                  <span className="text-slate-400 whitespace-nowrap shrink-0">
                    {experienceMode === 'simple' ? 'Temporada:' : 'Muestra temporal:'}
                  </span>
                  <span className="font-semibold text-slate-100 truncate">
                    {selectedSeasonTokens.length === 1
                      ? selectedSeasonTokens[0] === '2027'
                        ? '2026-27 (Actual)'
                        : selectedSeasonTokens[0] === '2026'
                          ? '2025-26 Completa'
                          : selectedSeasonTokens[0] === '2025'
                            ? '2024-25 Completa'
                            : '2023-24 Completa'
                      : selectedSeasonTokens.length === 4
                        ? 'Todas las temporadas (2023-27)'
                        : `${selectedSeasonTokens
                            .map((s) => (s === '2027' ? '26-27' : s === '2026' ? '25-26' : s === '2025' ? '24-25' : '23-24'))
                            .join(' + ')} (${selectedSeasonTokens.length} temp.)`}
                  </span>
                  <span className="text-slate-600 shrink-0" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-orange-400 font-semibold whitespace-nowrap shrink-0">
                    Últ. {settings.windowSize} PJ
                  </span>
                  <span className="hidden md:inline text-slate-600 shrink-0" aria-hidden="true">
                    ·
                  </span>
                  <span className="hidden md:inline text-slate-400 whitespace-nowrap shrink-0">
                    Sensibilidad:{' '}
                    <span className="text-slate-200 font-medium">
                      {activePreset === 'custom'
                        ? 'Ajuste manual'
                        : FILTER_PRESETS[activePreset].label}
                    </span>
                  </span>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setOnlyWatchlist((prev) => !prev)}
                    aria-label="Filtrar solo favoritos"
                    title="Mostrar únicamente jugadores y equipos marcados en favoritos"
                    className={`min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      onlyWatchlist
                        ? 'bg-orange-500/15 border-orange-500/50 text-orange-300'
                        : 'bg-[#0B1120] hover:bg-[#182338] border-[#1E293B] text-slate-300 hover:text-white'
                    }`}
                  >
                    <Star
                      className={`w-3.5 h-3.5 ${
                        onlyWatchlist ? 'fill-orange-400 text-orange-400' : ''
                      }`}
                    />
                    <span className="hidden sm:inline">Favoritos</span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-400">
                      ({watchlistIds.size})
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTemporalSampleOpen((prev) => !prev)}
                    aria-expanded={temporalSampleOpen}
                    className={`min-h-[30px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      temporalSampleOpen || activePreset === 'custom'
                        ? 'bg-[#182338] border-orange-500/40 text-orange-300'
                        : 'bg-[#0B1120] hover:bg-[#182338] border-[#1E293B] text-slate-200 hover:text-white'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-orange-400" />
                    <span className="hidden sm:inline">
                      {temporalSampleOpen ? 'Plegar' : 'Cambiar'}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
                        temporalSampleOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Optimized Single-Band Expanded Controls */}
              {temporalSampleOpen && (
                <div className="mt-2 pt-2 border-t border-[#1E293B] space-y-2.5 pb-1">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 max-w-full">
                      {/* 1. Multi-Season Dataset Selector */}
                      <div className="flex items-center gap-1.5 max-w-full">
                        <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">
                          {experienceMode === 'simple' ? 'Temporadas:' : 'Muestra:'}
                        </span>
                        <div className="inline-flex items-center gap-1 p-0.5 bg-[#0B1120] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
                          {ALL_AVAILABLE_SEASONS.map((m) => {
                            const isSelected = selectedSeasonTokens.includes(m.id);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                title={
                                  isSelected
                                    ? `Marcada. Pulsa para desmarcar ${m.label}`
                                    : `Pulsa para añadir ${m.label} a la muestra analítica`
                                }
                                onClick={() => handleToggleSeasonMode(m.id)}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-all whitespace-nowrap shrink-0 ${
                                  isSelected
                                    ? 'bg-orange-500 text-slate-950 font-bold shadow-sm'
                                    : 'text-slate-400 hover:text-slate-200 hover:bg-[#1E293B]'
                                }`}
                              >
                                <span
                                  className={`w-3.5 h-3.5 rounded flex items-center justify-center text-[10.5px] font-bold transition-colors ${
                                    isSelected
                                      ? 'bg-slate-950/20 text-slate-950'
                                      : 'border border-slate-600 text-transparent'
                                  }`}
                                >
                                  ✓
                                </span>
                                <span>{m.label}</span>
                              </button>
                            );
                          })}
                        </div>

                        {/* Quick Presets */}
                        <div className="hidden sm:inline-flex items-center gap-1 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setSeasonMode('2027')}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors ${
                              seasonMode === '2027'
                                ? 'text-orange-400 font-bold'
                                : 'text-slate-500 hover:text-slate-300'
                            }`}
                          >
                            Solo Actual
                          </button>
                          <span className="text-slate-600">·</span>
                          <button
                            type="button"
                            onClick={() => setSeasonMode('2027,2026')}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors ${
                              seasonMode === '2027,2026'
                                ? 'text-orange-400 font-bold'
                                : 'text-slate-500 hover:text-slate-300'
                            }`}
                          >
                            Últ. 2 (25-27)
                          </button>
                          <span className="text-slate-600">·</span>
                          <button
                            type="button"
                            onClick={() => setSeasonMode('2027,2026,2025,2024')}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors ${
                              seasonMode === '2027,2026,2025,2024'
                                ? 'text-orange-400 font-bold'
                                : 'text-slate-500 hover:text-slate-300'
                            }`}
                          >
                            Todas (4)
                          </button>
                        </div>
                      </div>

                      {/* 2. Rolling Window Selector */}
                      <div className="flex flex-wrap items-center gap-1.5 max-w-full">
                        <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">
                          Ventana:
                        </span>
                        <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#0B1120] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
                          {WINDOW_SIZE_PRESETS.map((w) => (
                            <button
                              key={w}
                              type="button"
                              onClick={() =>
                                setSettings((prev) => ({ ...prev, windowSize: w }))
                              }
                              className={`px-2 py-1 text-xs font-mono tabular-nums rounded-md transition-colors whitespace-nowrap shrink-0 ${
                                settings.windowSize === w
                                  ? 'bg-orange-500 text-slate-950 font-semibold'
                                  : 'text-slate-300 hover:text-white'
                              }`}
                            >
                              {w} PJ
                            </button>
                          ))}
                        </div>
                        <label className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#0B1120] border border-[#1E293B] rounded-lg text-xs text-slate-300 whitespace-nowrap shrink-0">
                          <span className="text-[11px] text-slate-400">Pers.:</span>
                          <input
                            type="number"
                            min={1}
                            max={82}
                            value={customWindowInput}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setCustomWindowInput(raw);
                              if (raw.trim() === '') return;
                              const parsed = Number(raw);
                              if (!Number.isFinite(parsed)) return;
                              const clamped = Math.max(1, Math.min(82, Math.round(parsed)));
                              if (clamped !== settings.windowSize) {
                                setSettings((prev) => ({ ...prev, windowSize: clamped }));
                              }
                            }}
                            onBlur={() => commitCustomWindow(customWindowInput)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                commitCustomWindow(customWindowInput);
                                e.currentTarget.blur();
                              }
                            }}
                            aria-label="Ventana personalizada en partidos"
                            className="w-11 py-0.5 px-1 text-center text-xs font-mono tabular-nums bg-[#131C2E] border border-[#1E293B] rounded text-orange-300 font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                          />
                          <span className="text-[11px] font-mono text-slate-400">PJ</span>
                        </label>
                      </div>

                      {/* 3. Sensitivity Presets */}
                      <div className="flex items-center gap-1.5 max-w-full">
                        <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">
                          Sensibilidad:
                        </span>
                        <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#0B1120] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
                          {(['broad', 'balanced', 'blockbusters'] as const).map(
                            (presetKey) => {
                              const preset = FILTER_PRESETS[presetKey];
                              const isActive = activePreset === presetKey;
                              const shortLabel =
                                presetKey === 'broad'
                                  ? 'Amplio'
                                  : presetKey === 'balanced'
                                    ? 'Equilibrado'
                                    : 'Bombazos';
                              return (
                                <button
                                  key={presetKey}
                                  type="button"
                                  title={`${preset.label}: ${preset.shortHint}`}
                                  onClick={() =>
                                    setSettings((prev) => ({
                                      ...prev,
                                      ...preset.values,
                                    }))
                                  }
                                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                                    isActive
                                      ? 'bg-orange-500 text-slate-950 font-semibold'
                                      : 'text-slate-300 hover:text-white'
                                  }`}
                                >
                                  {shortLabel}
                                </button>
                              );
                            }
                          )}
                        </div>
                      </div>
                    </div>

                    {/* 4. Fine-Tuning Sliders Toggle (folded by default) */}
                    <div className="flex items-center gap-2 ml-auto">
                      <button
                        type="button"
                        onClick={() => setShowThresholdBar((prev) => !prev)}
                        aria-expanded={showThresholdBar}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                          showThresholdBar
                            ? 'bg-[#182338] border-[#283548] text-orange-300'
                            : 'bg-[#0B1120] hover:bg-[#182338] border-[#1E293B] text-slate-300 hover:text-white'
                        }`}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5 text-orange-400" />
                        <span>
                          {showThresholdBar ? 'Ocultar ajustes finos' : 'Ajustes finos'}
                        </span>
                        <ChevronDown
                          className={`w-3 h-3 text-slate-400 transition-transform duration-150 ${
                            showThresholdBar ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleNavigateSection('glossary')}
                        className="md:hidden text-xs font-medium text-orange-400 whitespace-nowrap"
                      >
                        Guía →
                      </button>
                    </div>
                  </div>

                  {/* Fine-Tuning Sliders (collapsed by default unless user opens "Ajustes finos") */}
                  {showThresholdBar && (
                    <div className="pt-2.5 border-t border-[#1E293B] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
                      <div>
                        <div className="flex items-center justify-between text-slate-300 mb-1 gap-2">
                          <span className="inline-flex items-center gap-1.5">
                            <span>Nivel de sorpresa</span>
                            <MetricInfoTooltip helpKey="zScore" align="left" />
                          </span>
                          <span className="font-mono tabular-nums text-orange-400 font-semibold shrink-0">
                            {experienceMode === 'simple'
                              ? describeSliderSurpriseLevel(settings.minZScore)
                              : `${describeSliderSurpriseLevel(settings.minZScore)} · ${settings.minZScore.toFixed(1)}σ`}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.8}
                          max={2.4}
                          step={0.1}
                          value={settings.minZScore}
                          onChange={(e) =>
                            setSettings((prev) => ({
                              ...prev,
                              minZScore: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-orange-500"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-slate-300 mb-1 gap-2">
                          <span className="inline-flex items-center gap-1.5">
                            <span>Cambio mínimo</span>
                            <MetricInfoTooltip helpKey="pctDelta" align="left" />
                          </span>
                          <span className="font-mono tabular-nums text-orange-400 font-semibold shrink-0">
                            {settings.minPctDelta}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={8}
                          max={35}
                          step={2}
                          value={settings.minPctDelta}
                          onChange={(e) =>
                            setSettings((prev) => ({
                              ...prev,
                              minPctDelta: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-orange-500"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-slate-300 mb-1 gap-2">
                          <span className="inline-flex items-center gap-1.5">
                            <span>Minutos mínimos</span>
                            <MetricInfoTooltip helpKey="minMinutesFilter" align="right" />
                          </span>
                          <span className="font-mono tabular-nums text-slate-200 font-semibold shrink-0">
                            ≥ {settings.minMinutes} MIN
                          </span>
                        </div>
                        <input
                          type="range"
                          min={12}
                          max={34}
                          step={2}
                          value={settings.minMinutes}
                          onChange={(e) =>
                            setSettings((prev) => ({
                              ...prev,
                              minMinutes: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-orange-500"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-slate-300 mb-1 gap-2">
                          <span className="inline-flex items-center gap-1.5">
                            <span>Partidos en racha</span>
                            <MetricInfoTooltip helpKey="consecutiveStreak" align="right" />
                          </span>
                          <span className="font-mono tabular-nums text-slate-200 font-semibold shrink-0">
                            {settings.minStreakGames}+ PJ
                          </span>
                        </div>
                        <input
                          type="range"
                          min={2}
                          max={7}
                          step={1}
                          value={settings.minStreakGames}
                          onChange={(e) =>
                            setSettings((prev) => ({
                              ...prev,
                              minStreakGames: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-orange-500"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
    </>
  );
}
