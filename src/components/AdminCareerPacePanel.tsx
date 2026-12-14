import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Crown,
  Info,
  Loader2,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Target,
  Zap,
} from 'lucide-react';
import {
  CAREER_HIGH_PACE_CONFIG_BOUNDS,
  CAREER_PACE_GAME_METRICS,
  DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES,
  formatCareerPaceValue,
  type CareerHighPaceConfig,
  type CareerHighPaceConfigValues,
  type CareerHighPaceResponse,
  type CareerPaceSingleGameMetricKey,
} from '../utils/careerHighPaceConfig';
import {
  fetchAdminCareerHighPaceConfig,
  previewAdminCareerHighPaceConfig,
  resetAdminCareerHighPaceConfigDefaults,
  updateAdminCareerHighPaceConfig,
} from '../utils/adminAuthClient';
import { MetricInfoTooltip } from './MetricUiHelpers';

interface AdminCareerPacePanelProps {
  currentConfig: CareerHighPaceConfig;
  onConfigSaved: (saved: CareerHighPaceConfig) => void;
  onLockSession: () => void;
}

const SINGLE_GAME_SAFE_GUIDE: Record<
  CareerPaceSingleGameMetricKey,
  {
    recLabel: string;
    warnAbove: number;
    helpDesc: string;
    caution: string;
  }
> = {
  pts: {
    recLabel: 'Rec. 2–4',
    warnAbove: 5,
    helpDesc:
      'Puntos de diferencia máxima respecto al récord personal en 1 partido para aparecer en "A las puertas".',
    caution:
      'Si pasas de 5 PTS, muchos partidos simplemente notables entrarán como si hubieran rozado un récord.',
  },
  reb: {
    recLabel: 'Rec. 1–2',
    warnAbove: 3,
    helpDesc:
      'Rebotes totales de margen máximo por debajo del Career High en 1 partido.',
    caution:
      'Por encima de 3 REB se disparan los avisos en pívots y jugadores con topes bajos.',
  },
  ast: {
    recLabel: 'Rec. 1–2',
    warnAbove: 3,
    helpDesc:
      'Asistencias de margen máximo por debajo del récord personal en 1 encuentro.',
    caution:
      'Por encima de 3 AST genera demasiado ruido en exteriores con topes de 4–6 asistencias.',
  },
  fg3m: {
    recLabel: 'Rec. 1',
    warnAbove: 2,
    helpDesc:
      'Triples anotados de distancia máxima respecto al récord de 1 noche.',
    caution:
      'Con 3+ triples de margen cualquier noche corriente de un tirador aparecería como cercana al récord.',
  },
  stl: {
    recLabel: 'Rec. 1',
    warnAbove: 1,
    helpDesc:
      'Robos de margen máximo respecto al tope histórico de 1 partido.',
    caution:
      'En robos, un margen de 2+ genera avisos masivos porque la mayoría de topes están entre 3 y 6.',
  },
  blk: {
    recLabel: 'Rec. 1',
    warnAbove: 1,
    helpDesc:
      'Tapones de margen máximo respecto al tope histórico de 1 partido.',
    caution:
      'En tapones, subir de 1 satura la tabla con partidos de 1–2 tapones de jugadores exteriores.',
  },
  pra: {
    recLabel: 'Rec. 3–5',
    warnAbove: 6,
    helpDesc:
      'Suma Puntos + Rebotes + Asistencias de margen máximo frente al mejor PRA de carrera.',
    caution:
      'Por encima de 6 PRA empiezan a entrar partidos buenos pero lejos de una noche histórica.',
  },
  gameScore: {
    recLabel: 'Rec. 1.5–3.0',
    warnAbove: 4.0,
    helpDesc:
      'Puntos de valoración Game Score de margen máximo por debajo del techo individual en 1 partido.',
    caution:
      'Por encima de 4.0 GmSc amplía demasiado la lista de jugadores "rozando" su mejor actuación.',
  },
};

const QUICK_PRESETS: Array<{
  id: 'strict' | 'balanced' | 'wide';
  label: string;
  hint: string;
  values: CareerHighPaceConfigValues;
}> = [
  {
    id: 'strict',
    label: 'Estricto (Solo élite)',
    hint: '≥3 temp. · 3% vol · 1.0 pt % · 10 PJ mín.',
    values: {
      nearAvgVolumePct: 3,
      nearAvgPctPoints: 1.0,
      nearSingleGameMargins: {
        pts: 2,
        reb: 1,
        ast: 1,
        fg3m: 1,
        stl: 1,
        blk: 1,
        pra: 2,
        gameScore: 1.5,
      },
      minSeasonsPlayed: 3,
      minCurrentSeasonGp: 10,
      minPriorSeasonGp: 15,
      treatTieAsBeating: true,
    },
  },
  {
    id: 'balanced',
    label: 'Equilibrado (Recomendado)',
    hint: '≥2 temp. · 5% vol · 1.5 pts % · 5 PJ mín.',
    values: {
      ...DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES,
      nearSingleGameMargins: {
        ...DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES.nearSingleGameMargins,
      },
    },
  },
  {
    id: 'wide',
    label: 'Amplio (Radar abierto)',
    hint: '≥2 temp. · 8% vol · 2.5 pts % · 5 PJ mín.',
    values: {
      nearAvgVolumePct: 8,
      nearAvgPctPoints: 2.5,
      nearSingleGameMargins: {
        pts: 4,
        reb: 2,
        ast: 2,
        fg3m: 2,
        stl: 1,
        blk: 1,
        pra: 5,
        gameScore: 3.5,
      },
      minSeasonsPlayed: 2,
      minCurrentSeasonGp: 5,
      minPriorSeasonGp: 8,
      treatTieAsBeating: true,
    },
  },
];

function toValues(cfg: CareerHighPaceConfig): CareerHighPaceConfigValues {
  return {
    nearAvgVolumePct: cfg.nearAvgVolumePct,
    nearAvgPctPoints: cfg.nearAvgPctPoints,
    nearSingleGameMargins: {
      pts: cfg.nearSingleGameMargins.pts,
      reb: cfg.nearSingleGameMargins.reb,
      ast: cfg.nearSingleGameMargins.ast,
      fg3m: cfg.nearSingleGameMargins.fg3m,
      stl: cfg.nearSingleGameMargins.stl,
      blk: cfg.nearSingleGameMargins.blk,
      pra: cfg.nearSingleGameMargins.pra,
      gameScore: cfg.nearSingleGameMargins.gameScore,
    },
    minSeasonsPlayed: cfg.minSeasonsPlayed,
    minCurrentSeasonGp: cfg.minCurrentSeasonGp,
    minPriorSeasonGp: cfg.minPriorSeasonGp,
    treatTieAsBeating: cfg.treatTieAsBeating,
  };
}

function valuesEqual(
  a: CareerHighPaceConfigValues,
  b: CareerHighPaceConfigValues
): boolean {
  return (
    a.nearAvgVolumePct === b.nearAvgVolumePct &&
    a.nearAvgPctPoints === b.nearAvgPctPoints &&
    a.minSeasonsPlayed === b.minSeasonsPlayed &&
    a.minCurrentSeasonGp === b.minCurrentSeasonGp &&
    a.minPriorSeasonGp === b.minPriorSeasonGp &&
    a.treatTieAsBeating === b.treatTieAsBeating &&
    a.nearSingleGameMargins.pts === b.nearSingleGameMargins.pts &&
    a.nearSingleGameMargins.reb === b.nearSingleGameMargins.reb &&
    a.nearSingleGameMargins.ast === b.nearSingleGameMargins.ast &&
    a.nearSingleGameMargins.fg3m === b.nearSingleGameMargins.fg3m &&
    a.nearSingleGameMargins.stl === b.nearSingleGameMargins.stl &&
    a.nearSingleGameMargins.blk === b.nearSingleGameMargins.blk &&
    a.nearSingleGameMargins.pra === b.nearSingleGameMargins.pra &&
    a.nearSingleGameMargins.gameScore === b.nearSingleGameMargins.gameScore
  );
}

type PreviewSnapshot = {
  summary: CareerHighPaceResponse['summary'];
  veteranEvaluatedPlayers: number;
  rookieEvaluatedPlayers: number;
};

function formatImpactDelta(delta: number): {
  label: string;
  toneClass: string;
} {
  if (delta > 0) {
    return { label: `+${delta} vs guardado`, toneClass: 'text-amber-300' };
  }
  if (delta < 0) {
    return { label: `${delta} vs guardado`, toneClass: 'text-sky-300' };
  }
  return { label: 'Sin cambio vs guardado', toneClass: 'text-slate-500' };
}

function formatCompactDelta(delta: number): {
  label: string;
  toneClass: string;
} | null {
  if (delta === 0) return null;
  if (delta > 0) {
    return { label: `+${delta}`, toneClass: 'text-amber-300' };
  }
  return { label: `${delta}`, toneClass: 'text-sky-300' };
}

function clampDecimal(
  value: number,
  min: number,
  max: number,
  decimals = 1
): number {
  if (!Number.isFinite(value)) return min;
  const clamped = Math.min(max, Math.max(min, value));
  const factor = Math.pow(10, decimals);
  return Math.round(clamped * factor) / factor;
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export const AdminCareerPacePanel: React.FC<AdminCareerPacePanelProps> = ({
  currentConfig,
  onConfigSaved,
  onLockSession,
}) => {
  const [savedValues, setSavedValues] = useState<CareerHighPaceConfigValues>(
    () => toValues(currentConfig)
  );
  const [draft, setDraft] = useState<CareerHighPaceConfigValues>(() =>
    toValues(currentConfig)
  );
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<PreviewSnapshot | null>(null);
  const [savedPreviewData, setSavedPreviewData] =
    useState<PreviewSnapshot | null>(null);

  const onConfigSavedRef = useRef(onConfigSaved);
  const onLockSessionRef = useRef(onLockSession);
  const previewSeqRef = useRef(0);
  const savedPreviewSeqRef = useRef(0);
  onConfigSavedRef.current = onConfigSaved;
  onLockSessionRef.current = onLockSession;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchAdminCareerHighPaceConfig()
      .then((res) => {
        if (cancelled) return;
        setLoading(false);
        if (res.unauthorized) {
          onLockSessionRef.current();
          return;
        }
        if (res.ok && res.config) {
          const vals = toValues(res.config);
          setSavedValues(vals);
          setDraft(vals);
          onConfigSavedRef.current(res.config);
        } else if (res.error) {
          setFeedback({ kind: 'error', text: res.error });
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Keep baseline snapshot of the currently saved configuration for real-time delta comparison
  useEffect(() => {
    const seq = ++savedPreviewSeqRef.current;
    previewAdminCareerHighPaceConfig(savedValues)
      .then((res) => {
        if (seq !== savedPreviewSeqRef.current) return;
        if (res.unauthorized) {
          onLockSessionRef.current();
          return;
        }
        if (res.ok && res.summary) {
          setSavedPreviewData({
            summary: res.summary,
            veteranEvaluatedPlayers: res.veteranEvaluatedPlayers ?? 0,
            rookieEvaluatedPlayers: res.rookieEvaluatedPlayers ?? 0,
          });
        }
      })
      .catch(() => {
        // Non-blocking baseline preview
      });
  }, [savedValues]);

  // Snappy debounced real-time impact preview on real 2026-27 NBA dataset
  useEffect(() => {
    const seq = ++previewSeqRef.current;
    setPreviewLoading(true);
    const timer = window.setTimeout(() => {
      previewAdminCareerHighPaceConfig(draft)
        .then((res) => {
          if (seq !== previewSeqRef.current) return;
          setPreviewLoading(false);
          if (res.unauthorized) {
            onLockSessionRef.current();
            return;
          }
          if (res.ok && res.summary) {
            setPreviewData({
              summary: res.summary,
              veteranEvaluatedPlayers: res.veteranEvaluatedPlayers ?? 0,
              rookieEvaluatedPlayers: res.rookieEvaluatedPlayers ?? 0,
            });
          }
        })
        .catch(() => {
          if (seq === previewSeqRef.current) setPreviewLoading(false);
        });
    }, 150);

    return () => {
      window.clearTimeout(timer);
    };
  }, [draft]);

  const isDirty = useMemo(
    () => !valuesEqual(draft, savedValues),
    [draft, savedValues]
  );

  const updateField = <K extends keyof CareerHighPaceConfigValues>(
    key: K,
    value: CareerHighPaceConfigValues[K]
  ) => {
    setFeedback(null);
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const updateGameMargin = (
    metricKey: CareerPaceSingleGameMetricKey,
    value: number
  ) => {
    setFeedback(null);
    setDraft((prev) => ({
      ...prev,
      nearSingleGameMargins: {
        ...prev.nearSingleGameMargins,
        [metricKey]: value,
      },
    }));
  };

  const applyPreset = (values: CareerHighPaceConfigValues) => {
    setFeedback(null);
    setDraft({
      ...values,
      nearSingleGameMargins: { ...values.nearSingleGameMargins },
    });
  };

  const handleSave = async () => {
    if (saving || !isDirty) return;
    setSaving(true);
    setFeedback(null);
    const res = await updateAdminCareerHighPaceConfig(draft);
    setSaving(false);
    if (res.unauthorized) {
      onLockSession();
      return;
    }
    if (res.ok && res.config) {
      const vals = toValues(res.config);
      setSavedValues(vals);
      setDraft(vals);
      onConfigSaved(res.config);
      setFeedback({
        kind: 'success',
        text: 'Rangos del Radar de Career High guardados y aplicados en Hitos, Jugadores, Fichas y Glosario.',
      });
    } else {
      setFeedback({
        kind: 'error',
        text:
          res.error ||
          'No se pudo guardar la configuración del Radar de Career High.',
      });
    }
  };

  const handleReset = async () => {
    if (resetting) return;
    setResetting(true);
    setFeedback(null);
    const res = await resetAdminCareerHighPaceConfigDefaults();
    setResetting(false);
    if (res.unauthorized) {
      onLockSession();
      return;
    }
    if (res.ok && res.config) {
      const vals = toValues(res.config);
      setSavedValues(vals);
      setDraft(vals);
      onConfigSaved(res.config);
      setFeedback({
        kind: 'success',
        text: 'Valores por defecto del Radar de Career High restablecidos.',
      });
    } else {
      setFeedback({
        kind: 'error',
        text:
          res.error || 'No se pudieron restablecer los valores por defecto.',
      });
    }
  };

  const examplePtsThreshold = useMemo(() => {
    const base = 20.0;
    const minVal = base * (1 - draft.nearAvgVolumePct / 100);
    return minVal.toFixed(1);
  }, [draft.nearAvgVolumePct]);

  const exampleTsThreshold = useMemo(() => {
    const base = 60.0;
    const minVal = base - draft.nearAvgPctPoints;
    return minVal.toFixed(1);
  }, [draft.nearAvgPctPoints]);

  // Safety warnings to avoid inflated/noisy outputs
  const activeWarnings = useMemo(() => {
    const list: string[] = [];
    if (draft.nearAvgVolumePct > 9) {
      list.push(
        `Margen de volumen muy amplio (${draft.nearAvgVolumePct.toFixed(
          1
        )}%): por encima del 8–9% aparecerán demasiados jugadores lejos de su récord real.`
      );
    }
    if (draft.nearAvgPctPoints > 2.5) {
      list.push(
        `Margen de eficiencia alto (${draft.nearAvgPctPoints.toFixed(
          1
        )} pts %): en TS%/TC%/3P%, superar 2.5 pts suele saturar la zona "A las puertas".`
      );
    }
    if (draft.minSeasonsPlayed > 6) {
      list.push(
        `Filtro de experiencia muy restrictivo (≥${draft.minSeasonsPlayed} temporadas): dejará fuera a muchos jugadores jóvenes en plena explosión (2.º a 5.º año).`
      );
    }
    if (draft.minCurrentSeasonGp < 4) {
      list.push(
        `Mínimo actual bajo (${draft.minCurrentSeasonGp} PJ): con menos de 4–5 partidos, una sola buena noche crea falsos récords de promedio.`
      );
    }
    if (draft.minPriorSeasonGp < 6) {
      list.push(
        `Mínimo histórico bajo (${draft.minPriorSeasonGp} PJ): las temporadas previas con muy pocos partidos deforman el techo real de carrera.`
      );
    }
    const wideGames = CAREER_PACE_GAME_METRICS.filter(
      (m) => draft.nearSingleGameMargins[m.key] > SINGLE_GAME_SAFE_GUIDE[m.key].warnAbove
    );
    if (wideGames.length > 0) {
      list.push(
        `Márgenes 1P muy abiertos en ${wideGames
          .map((m) => m.shortLabel)
          .join(', ')}: pueden entrar partidos corrientes en "Rozando tope 1P".`
      );
    }
    return list;
  }, [draft]);

  const liveMetrics = useMemo(() => {
    if (!previewData) return null;
    const s = previewData.summary;
    const avgTotal =
      s.veteransAvgTotalMatching ?? s.veteransBeatingAvg + s.veteransNearAvgOnly;
    const gameTotal =
      s.veteransGameTotalMatching ??
      s.veteransBeatingGame + s.veteransNearGameOnly;
    const totalMatching =
      s.veteransTotalMatching ?? Math.max(avgTotal, gameTotal);
    const eligible = previewData.veteranEvaluatedPlayers;
    const sharePct =
      eligible > 0 ? Math.round((totalMatching / eligible) * 1000) / 10 : 0;
    const excludedByExperience = s.excludedByExperienceCount ?? 0;

    const saved = savedPreviewData?.summary;
    const savedAvgTotal = saved
      ? saved.veteransAvgTotalMatching ??
        saved.veteransBeatingAvg + saved.veteransNearAvgOnly
      : null;
    const savedGameTotal = saved
      ? saved.veteransGameTotalMatching ??
        saved.veteransBeatingGame + saved.veteransNearGameOnly
      : null;
    const savedTotalMatching = saved
      ? saved.veteransTotalMatching ??
        Math.max(savedAvgTotal ?? 0, savedGameTotal ?? 0)
      : null;

    return {
      totalMatching,
      avgTotal,
      gameTotal,
      eligible,
      sharePct,
      excludedByExperience,
      deltas:
        isDirty && saved && savedTotalMatching !== null
          ? {
              totalMatching: totalMatching - savedTotalMatching,
              avgTotal: avgTotal - (savedAvgTotal ?? avgTotal),
              gameTotal: gameTotal - (savedGameTotal ?? gameTotal),
              beatingAvg: s.veteransBeatingAvg - saved.veteransBeatingAvg,
              nearAvgOnly: s.veteransNearAvgOnly - saved.veteransNearAvgOnly,
              beatingGame: s.veteransBeatingGame - saved.veteransBeatingGame,
              nearGameOnly: s.veteransNearGameOnly - saved.veteransNearGameOnly,
            }
          : null,
    };
  }, [previewData, savedPreviewData, isDirty]);

  const highPreviewShare = useMemo(() => {
    if (!previewData || previewData.veteranEvaluatedPlayers <= 0) return false;
    const nearAvgRatio =
      previewData.summary.veteransNearAvgOnly / previewData.veteranEvaluatedPlayers;
    const nearGameRatio =
      previewData.summary.veteransNearGameOnly / previewData.veteranEvaluatedPlayers;
    return nearAvgRatio > 0.38 || nearGameRatio > 0.35;
  }, [previewData]);

  return (
    <div className="space-y-5">
      {/* Header & Action Bar */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <Crown className="w-5 h-5 text-orange-400 shrink-0" />
            <h3 className="text-base sm:text-lg font-bold text-slate-100">
              Radar de Career High · Configuración de &ldquo;A las puertas&rdquo;
            </h3>
            {loading && (
              <Loader2 className="w-4 h-4 text-orange-400 animate-spin shrink-0" />
            )}
          </div>
          <p className="text-xs text-slate-400 max-w-2xl">
            Ajusta los márgenes para detectar jugadores cerca de batir su récord personal. Comprueba el contador en vivo antes de guardar para evitar inflar las listas con ruido.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={resetting || saving}
            onClick={() => void handleReset()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white bg-[#0B1120] border border-[#1E293B] hover:border-slate-600 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            {resetting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RotateCcw className="w-3.5 h-3.5" />
            )}
            <span>Restablecer por defecto</span>
          </button>

          <button
            type="button"
            disabled={saving || resetting || !isDirty}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-orange-500 hover:bg-orange-400 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>{isDirty ? 'Guardar cambios' : 'Guardado'}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-lg border text-xs font-medium flex items-center gap-2 ${
            feedback.kind === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          {feedback.kind === 'success' ? (
            <Check className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Quick Calibrated Presets */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Perfiles seguros precalibrados (1 clic)</span>
          </div>
          <span className="text-[11px] text-slate-400">
            Parten de rangos realistas para evitar listas desorbitadas
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {QUICK_PRESETS.map((preset) => {
            const active = valuesEqual(draft, preset.values);
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.values)}
                className={`text-left px-3.5 py-2.5 rounded-lg border transition-colors ${
                  active
                    ? 'bg-orange-500/10 border-orange-500/40 text-slate-100'
                    : 'bg-[#0B1120]/70 border-[#1E293B] hover:border-slate-600 text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">{preset.label}</span>
                  {active && (
                    <span className="text-[10px] font-mono text-orange-400 font-semibold">
                      Activo
                    </span>
                  )}
                </div>
                <div className="mt-0.5 text-[11px] font-mono text-slate-400">
                  {preset.hint}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Real-Time Impact Counter & Live Preview Strip */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <Target className="w-4 h-4 text-orange-400 shrink-0" />
            <span>Contador de impacto en tiempo real · 2026-27</span>
            {previewLoading && (
              <Loader2 className="w-3.5 h-3.5 text-orange-400 animate-spin shrink-0" />
            )}
          </div>
          {previewData && liveMetrics && (
            <span className="text-[11px] text-slate-400 font-mono tabular-nums">
              {liveMetrics.eligible} elegibles (≥{draft.minSeasonsPlayed} temp.) ·{' '}
              {previewData.rookieEvaluatedPlayers} rookies
              {liveMetrics.excludedByExperience > 0
                ? ` · ${liveMetrics.excludedByExperience} con <${draft.minSeasonsPlayed} temp. excluidos`
                : ' excluidos por defecto'}
            </span>
          )}
        </div>

        {/* Hero Real-Time Total Counter */}
        <div className="px-4 py-3.5 border-b border-[#1E293B] bg-[#0B1120]/50 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-[11px] font-medium text-slate-400">
              Jugadores únicos que cumplen el criterio actual (promedios y/o topes 1P)
            </div>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-3xl font-bold font-mono tabular-nums text-orange-400 leading-none">
                {liveMetrics ? liveMetrics.totalMatching : '—'}
              </span>
              {liveMetrics && (
                <span className="text-xs font-mono tabular-nums text-slate-300">
                  de {liveMetrics.eligible} elegibles ({liveMetrics.sharePct.toFixed(1)}%)
                </span>
              )}
              {liveMetrics?.deltas && (() => {
                const d = formatImpactDelta(liveMetrics.deltas.totalMatching);
                return (
                  <span
                    className={`text-xs font-mono tabular-nums font-semibold ${d.toneClass}`}
                  >
                    {d.label}
                  </span>
                );
              })()}
            </div>
          </div>

          {liveMetrics && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs font-mono tabular-nums">
              <div className="space-y-0.5">
                <div className="text-[10.5px] font-sans text-slate-500">
                  En radar de promedios
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="font-bold text-slate-100">
                    {liveMetrics.avgTotal}
                  </span>
                  {liveMetrics.deltas &&
                    (() => {
                      const d = formatCompactDelta(liveMetrics.deltas.avgTotal);
                      return d ? (
                        <span className={`text-[11px] font-semibold ${d.toneClass}`}>
                          ({d.label})
                        </span>
                      ) : null;
                    })()}
                </div>
              </div>
              <div className="space-y-0.5">
                <div className="text-[10.5px] font-sans text-slate-500">
                  En radar de topes 1P
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="font-bold text-slate-100">
                    {liveMetrics.gameTotal}
                  </span>
                  {liveMetrics.deltas &&
                    (() => {
                      const d = formatCompactDelta(liveMetrics.deltas.gameTotal);
                      return d ? (
                        <span className={`text-[11px] font-semibold ${d.toneClass}`}>
                          ({d.label})
                        </span>
                      ) : null;
                    })()}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
          <div className="p-4 space-y-1">
            <div className="text-[11px] font-medium text-slate-400">
              Superando promedios
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono tabular-nums text-emerald-400">
                {previewData ? previewData.summary.veteransBeatingAvg : '—'}
              </span>
              {liveMetrics?.deltas &&
                (() => {
                  const d = formatCompactDelta(liveMetrics.deltas.beatingAvg);
                  return d ? (
                    <span className={`text-xs font-mono tabular-nums font-semibold ${d.toneClass}`}>
                      {d.label}
                    </span>
                  ) : null;
                })()}
            </div>
            <div className="text-[11px] text-slate-500">
              En ritmo de récord (≥{draft.minSeasonsPlayed} temp.)
            </div>
          </div>

          <div className="p-4 space-y-1">
            <div className="text-[11px] font-medium text-slate-400">
              A las puertas (promedios)
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono tabular-nums text-amber-400">
                {previewData ? previewData.summary.veteransNearAvgOnly : '—'}
              </span>
              {liveMetrics?.deltas &&
                (() => {
                  const d = formatCompactDelta(liveMetrics.deltas.nearAvgOnly);
                  return d ? (
                    <span className={`text-xs font-mono tabular-nums font-semibold ${d.toneClass}`}>
                      {d.label}
                    </span>
                  ) : null;
                })()}
            </div>
            <div className="text-[11px] text-slate-500">
              Solo en zona &ldquo;A las puertas&rdquo;
            </div>
          </div>

          <div className="p-4 space-y-1">
            <div className="text-[11px] font-medium text-slate-400">
              Topes de 1P batidos
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono tabular-nums text-emerald-400">
                {previewData ? previewData.summary.veteransBeatingGame : '—'}
              </span>
              {liveMetrics?.deltas &&
                (() => {
                  const d = formatCompactDelta(liveMetrics.deltas.beatingGame);
                  return d ? (
                    <span className={`text-xs font-mono tabular-nums font-semibold ${d.toneClass}`}>
                      {d.label}
                    </span>
                  ) : null;
                })()}
            </div>
            <div className="text-[11px] text-slate-500">
              Jugadores con nuevo CH en 26-27
            </div>
          </div>

          <div className="p-4 space-y-1">
            <div className="text-[11px] font-medium text-slate-400">
              Rozando tope de 1P
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono tabular-nums text-amber-400">
                {previewData ? previewData.summary.veteransNearGameOnly : '—'}
              </span>
              {liveMetrics?.deltas &&
                (() => {
                  const d = formatCompactDelta(liveMetrics.deltas.nearGameOnly);
                  return d ? (
                    <span className={`text-xs font-mono tabular-nums font-semibold ${d.toneClass}`}>
                      {d.label}
                    </span>
                  ) : null;
                })()}
            </div>
            <div className="text-[11px] text-slate-500">
              Quedaron dentro del margen 1P
            </div>
          </div>
        </div>

        {(activeWarnings.length > 0 || highPreviewShare) && (
          <div className="px-4 py-3 border-t border-amber-500/25 bg-amber-500/5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Aviso de calibración para evitar ruido o datos inflados</span>
            </div>
            <ul className="space-y-1 text-[11px] text-amber-200/90 leading-relaxed">
              {activeWarnings.map((msg, idx) => (
                <li key={idx}>· {msg}</li>
              ))}
              {highPreviewShare && (
                <li>
                  · Más de un tercio de los veteranos evaluados cae ahora en &ldquo;A las puertas&rdquo;. Si prefieres una lista más selecta, reduce los márgenes o aplica el perfil <strong>Equilibrado</strong>.
                </li>
              )}
            </ul>
          </div>
        )}
      </div>

      {/* Section 01: Season Averages Margins */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-orange-400">
              01.
            </span>
            <Sliders className="w-4 h-4 text-orange-400 shrink-0" />
            <h4 className="text-sm font-semibold text-slate-100">
              Rango &ldquo;A las puertas&rdquo; en Promedios de Temporada
            </h4>
          </div>
          <span className="text-[11px] text-slate-400">
            Solo afecta a quién entra en &ldquo;A las puertas&rdquo; (no altera a quienes ya superan su récord)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Volume Relative Percentage */}
          <div className="space-y-2.5 p-3.5 bg-[#0B1120]/70 rounded-lg">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="nearAvgVolumePct"
                  className="text-xs font-semibold text-slate-100"
                >
                  Promedios de volumen (margen %)
                </label>
                <MetricInfoTooltip
                  align="left"
                  customHelp={{
                    title: 'Margen porcentual en promedios de volumen',
                    simpleDesc:
                      'Define qué porcentaje por debajo del récord personal previo sigue contando como "A las puertas" en estadísticas de volumen (PTS, REB, AST, 3PM, ROB, TAP, MIN, PRA y GmSc).',
                    calculation:
                      'Entra si: Actual < Récord previo y (Récord previo − Actual) / Récord previo ≤ Margen %.',
                    benchmarkText:
                      'Zona segura recomendada: 3% a 7%. Por encima del 9–10% se llena de jugadores que están lejos de batir su marca.',
                  }}
                />
              </div>
              <span
                className={`font-mono tabular-nums text-sm font-bold ${
                  draft.nearAvgVolumePct > 9 ? 'text-rose-400' : 'text-amber-400'
                }`}
              >
                ≤ {draft.nearAvgVolumePct.toFixed(1)}%
              </span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Aplica a <span className="text-slate-200 font-medium">PTS, REB, AST, 3PM, ROB, TAP, MIN, PRA y GmSc</span>. Ejemplo: si el récord previo es <span className="font-mono text-slate-200">20.0 PTS</span>, entra desde <span className="font-mono text-amber-300">{examplePtsThreshold} PTS</span>.
            </p>
            <div className="flex items-center gap-3">
              <input
                id="nearAvgVolumePct"
                type="range"
                min={CAREER_HIGH_PACE_CONFIG_BOUNDS.nearAvgVolumePct.min}
                max={CAREER_HIGH_PACE_CONFIG_BOUNDS.nearAvgVolumePct.max}
                step={0.5}
                value={draft.nearAvgVolumePct}
                onChange={(e) =>
                  updateField(
                    'nearAvgVolumePct',
                    clampDecimal(
                      Number(e.target.value),
                      CAREER_HIGH_PACE_CONFIG_BOUNDS.nearAvgVolumePct.min,
                      CAREER_HIGH_PACE_CONFIG_BOUNDS.nearAvgVolumePct.max,
                      1
                    )
                  )
                }
                className="flex-1 accent-orange-500 cursor-pointer"
              />
              <input
                type="number"
                min={CAREER_HIGH_PACE_CONFIG_BOUNDS.nearAvgVolumePct.min}
                max={CAREER_HIGH_PACE_CONFIG_BOUNDS.nearAvgVolumePct.max}
                step={0.5}
                value={draft.nearAvgVolumePct}
                onChange={(e) =>
                  updateField(
                    'nearAvgVolumePct',
                    clampDecimal(
                      Number(e.target.value),
                      CAREER_HIGH_PACE_CONFIG_BOUNDS.nearAvgVolumePct.min,
                      CAREER_HIGH_PACE_CONFIG_BOUNDS.nearAvgVolumePct.max,
                      1
                    )
                  )
                }
                className="w-20 px-2 py-1 bg-[#131C2E] border border-[#1E293B] rounded text-xs font-mono tabular-nums text-slate-100 text-right focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px] font-mono">
              <span className="text-emerald-400/90">Zona segura: 3%–7%</span>
              <span className="text-slate-500">
                Límite {CAREER_HIGH_PACE_CONFIG_BOUNDS.nearAvgVolumePct.min}%–
                {CAREER_HIGH_PACE_CONFIG_BOUNDS.nearAvgVolumePct.max}% · Def.{' '}
                {DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES.nearAvgVolumePct}%
              </span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed pt-1 border-t border-[#1E293B]/60">
              <span className="text-slate-300 font-medium">Impacto:</span> subirlo de más incluye a jugadores en temporadas normales; bajarlo a 1–2% solo muestra a quien está a décimas exactas.
            </p>
          </div>

          {/* Efficiency Percentage Points */}
          <div className="space-y-2.5 p-3.5 bg-[#0B1120]/70 rounded-lg">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="nearAvgPctPoints"
                  className="text-xs font-semibold text-slate-100"
                >
                  Porcentajes de tiro y eficiencia (pts %)
                </label>
                <MetricInfoTooltip
                  align="left"
                  customHelp={{
                    title: 'Margen en puntos porcentuales (TS%, TC%, 3P%, TL%)',
                    simpleDesc:
                      'Diferencia absoluta en puntos porcentuales (no porcentaje relativo) para los porcentajes de acierto.',
                    calculation:
                      'Entra si: Actual < Récord previo y (Récord previo − Actual) ≤ pts %.',
                    benchmarkText:
                      'Zona segura recomendada: 1.0 a 2.0 pts. En porcentajes de tiro, 3–5 pts ya es una brecha enorme.',
                  }}
                />
              </div>
              <span
                className={`font-mono tabular-nums text-sm font-bold ${
                  draft.nearAvgPctPoints > 2.5 ? 'text-rose-400' : 'text-amber-400'
                }`}
              >
                ≤ {draft.nearAvgPctPoints.toFixed(1)} pts
              </span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Aplica a <span className="text-slate-200 font-medium">TS%, TC%, 3P% y TL%</span>. Ejemplo: si el récord previo es <span className="font-mono text-slate-200">60.0% TS%</span>, entra desde <span className="font-mono text-amber-300">{exampleTsThreshold}%</span>.
            </p>
            <div className="flex items-center gap-3">
              <input
                id="nearAvgPctPoints"
                type="range"
                min={CAREER_HIGH_PACE_CONFIG_BOUNDS.nearAvgPctPoints.min}
                max={CAREER_HIGH_PACE_CONFIG_BOUNDS.nearAvgPctPoints.max}
                step={0.1}
                value={draft.nearAvgPctPoints}
                onChange={(e) =>
                  updateField(
                    'nearAvgPctPoints',
                    clampDecimal(
                      Number(e.target.value),
                      CAREER_HIGH_PACE_CONFIG_BOUNDS.nearAvgPctPoints.min,
                      CAREER_HIGH_PACE_CONFIG_BOUNDS.nearAvgPctPoints.max,
                      1
                    )
                  )
                }
                className="flex-1 accent-orange-500 cursor-pointer"
              />
              <input
                type="number"
                min={CAREER_HIGH_PACE_CONFIG_BOUNDS.nearAvgPctPoints.min}
                max={CAREER_HIGH_PACE_CONFIG_BOUNDS.nearAvgPctPoints.max}
                step={0.1}
                value={draft.nearAvgPctPoints}
                onChange={(e) =>
                  updateField(
                    'nearAvgPctPoints',
                    clampDecimal(
                      Number(e.target.value),
                      CAREER_HIGH_PACE_CONFIG_BOUNDS.nearAvgPctPoints.min,
                      CAREER_HIGH_PACE_CONFIG_BOUNDS.nearAvgPctPoints.max,
                      1
                    )
                  )
                }
                className="w-20 px-2 py-1 bg-[#131C2E] border border-[#1E293B] rounded text-xs font-mono tabular-nums text-slate-100 text-right focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px] font-mono">
              <span className="text-emerald-400/90">Zona segura: 1.0–2.0 pts</span>
              <span className="text-slate-500">
                Límite {CAREER_HIGH_PACE_CONFIG_BOUNDS.nearAvgPctPoints.min}–
                {CAREER_HIGH_PACE_CONFIG_BOUNDS.nearAvgPctPoints.max} pts · Def.{' '}
                {DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES.nearAvgPctPoints}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed pt-1 border-t border-[#1E293B]/60">
              <span className="text-slate-300 font-medium">Impacto:</span> en eficiencia de tiro, 4–5 pts de margen equivalen a pasar de tirador élite a tirador medio; mantenlo bajo para señal limpia.
            </p>
          </div>
        </div>
      </div>

      {/* Section 02: Single-Game Career High Margins */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-orange-400">
              02.
            </span>
            <Zap className="w-4 h-4 text-orange-400 shrink-0" />
            <h4 className="text-sm font-semibold text-slate-100">
              Distancia máxima &ldquo;A las puertas&rdquo; en Topes de 1 Partido (2026-27)
            </h4>
          </div>
          <span className="text-[11px] text-slate-400">
            Unidades máximas por debajo del Career High previo en una sola noche
          </span>
        </div>

        <p className="text-[11.5px] text-slate-400 leading-relaxed flex items-start gap-2">
          <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
          <span>
            Solo se usa para detectar partidos de 2026-27 donde el jugador se quedó a las puertas de su mejor noche histórica. En estadísticas pequeñas (<strong>3PM, ROB, TAP</strong>) conviene dejarlo en <strong>1 unidad</strong> para no inflar la tabla.
          </span>
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {CAREER_PACE_GAME_METRICS.map((spec) => {
            const currentVal = draft.nearSingleGameMargins[spec.key];
            const defaultVal =
              DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES.nearSingleGameMargins[
                spec.key
              ];
            const guide = SINGLE_GAME_SAFE_GUIDE[spec.key];
            const isHigh = currentVal > guide.warnAbove;
            return (
              <div
                key={spec.key}
                className="p-3 bg-[#0B1120]/70 rounded-lg space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <span className="text-xs font-semibold text-slate-200">
                      {spec.shortLabel}
                    </span>
                    <MetricInfoTooltip
                      align="left"
                      customHelp={{
                        title: `Margen 1P — ${spec.label}`,
                        simpleDesc: guide.helpDesc,
                        calculation: `Entra en "A las puertas" si (CH previo − Mejor 2026-27) ≤ ${formatCareerPaceValue(currentVal, spec.decimals)}.`,
                        benchmarkText: `${guide.recLabel} · ${guide.caution}`,
                      }}
                    />
                  </div>
                  <span
                    className={`font-mono tabular-nums text-xs font-bold ${
                      isHigh ? 'text-rose-400' : 'text-amber-400'
                    }`}
                  >
                    ≤ {formatCareerPaceValue(currentVal, spec.decimals)}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {spec.label}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={spec.minBound}
                    max={spec.maxBound}
                    step={spec.step}
                    value={currentVal}
                    onChange={(e) =>
                      updateGameMargin(
                        spec.key,
                        spec.decimals === 0
                          ? clampInt(
                              Number(e.target.value),
                              spec.minBound,
                              spec.maxBound
                            )
                          : clampDecimal(
                              Number(e.target.value),
                              spec.minBound,
                              spec.maxBound,
                              spec.decimals
                            )
                      )
                    }
                    className="flex-1 accent-orange-500 cursor-pointer"
                  />
                  <input
                    type="number"
                    min={spec.minBound}
                    max={spec.maxBound}
                    step={spec.step}
                    value={currentVal}
                    onChange={(e) =>
                      updateGameMargin(
                        spec.key,
                        spec.decimals === 0
                          ? clampInt(
                              Number(e.target.value),
                              spec.minBound,
                              spec.maxBound
                            )
                          : clampDecimal(
                              Number(e.target.value),
                              spec.minBound,
                              spec.maxBound,
                              spec.decimals
                            )
                      )
                    }
                    className="w-16 px-1.5 py-1 bg-[#131C2E] border border-[#1E293B] rounded text-xs font-mono tabular-nums text-slate-100 text-right focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                  />
                </div>
                <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                  <span className={isHigh ? 'text-rose-400' : 'text-emerald-400/90'}>
                    {isHigh ? 'Muy amplio' : guide.recLabel}
                  </span>
                  <span className="text-slate-500">
                    Def. {formatCareerPaceValue(defaultVal, spec.decimals)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 03: Experience, Sample Thresholds & Tie Rule */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-orange-400">
              03.
            </span>
            <Target className="w-4 h-4 text-orange-400 shrink-0" />
            <h4 className="text-sm font-semibold text-slate-100">
              Experiencia mínima, muestra y criterio en caso de empate exacto
            </h4>
          </div>
          <span className="text-[11px] text-slate-400">
            Controla qué jugadores entran en el conteo y qué temporadas previas cuentan como récord
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-3.5 bg-[#0B1120]/70 rounded-lg space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="minSeasonsPlayed"
                  className="text-xs font-semibold text-slate-200"
                >
                  Mín. temporadas NBA disputadas (incl. 2026-27)
                </label>
                <MetricInfoTooltip
                  align="left"
                  customHelp={{
                    title: 'Temporadas NBA mínimas disputadas',
                    simpleDesc:
                      'Exige un número mínimo de temporadas totales en la NBA (contando la actual 2026-27) para entrar en el radar de Career High, evitando inflar el conteo con jugadores recién llegados.',
                    calculation: `Elegible si (temporadas previas + 1) ≥ ${draft.minSeasonsPlayed}. Ej.: 2 excluye rookies; 3 excluye rookies y jugadores de 2.º año.`,
                    benchmarkText:
                      'Zona segura: 2 a 4 temporadas. Subirlo por encima de 6 oculta a estrellas jóvenes en plena progresión.',
                  }}
                />
              </div>
              <span
                className={`font-mono tabular-nums text-sm font-bold ${
                  draft.minSeasonsPlayed > 6 ? 'text-rose-400' : 'text-slate-100'
                }`}
              >
                ≥ {draft.minSeasonsPlayed} temp.
              </span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Con <strong className="text-slate-300">2 temp.</strong> se excluye solo a rookies; con <strong className="text-slate-300">3 temp.</strong> también a jugadores de 2.º año (sophomores), donde el salto estadístico suele ser automático.
            </p>
            <div className="flex items-center gap-3">
              <input
                id="minSeasonsPlayed"
                type="range"
                min={CAREER_HIGH_PACE_CONFIG_BOUNDS.minSeasonsPlayed.min}
                max={CAREER_HIGH_PACE_CONFIG_BOUNDS.minSeasonsPlayed.max}
                step={1}
                value={draft.minSeasonsPlayed}
                onChange={(e) =>
                  updateField(
                    'minSeasonsPlayed',
                    clampInt(
                      Number(e.target.value),
                      CAREER_HIGH_PACE_CONFIG_BOUNDS.minSeasonsPlayed.min,
                      CAREER_HIGH_PACE_CONFIG_BOUNDS.minSeasonsPlayed.max
                    )
                  )
                }
                className="flex-1 accent-orange-500 cursor-pointer"
              />
              <input
                type="number"
                min={CAREER_HIGH_PACE_CONFIG_BOUNDS.minSeasonsPlayed.min}
                max={CAREER_HIGH_PACE_CONFIG_BOUNDS.minSeasonsPlayed.max}
                step={1}
                value={draft.minSeasonsPlayed}
                onChange={(e) =>
                  updateField(
                    'minSeasonsPlayed',
                    clampInt(
                      Number(e.target.value),
                      CAREER_HIGH_PACE_CONFIG_BOUNDS.minSeasonsPlayed.min,
                      CAREER_HIGH_PACE_CONFIG_BOUNDS.minSeasonsPlayed.max
                    )
                  )
                }
                className="w-16 px-2 py-1 bg-[#131C2E] border border-[#1E293B] rounded text-xs font-mono tabular-nums text-slate-100 text-right focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
              />
            </div>
            <div className="flex items-center justify-between gap-1 text-[10.5px] font-mono">
              <span className="text-emerald-400/90">Zona segura: 2–4 temp.</span>
              <span className="text-slate-500">
                Límite {CAREER_HIGH_PACE_CONFIG_BOUNDS.minSeasonsPlayed.min}–
                {CAREER_HIGH_PACE_CONFIG_BOUNDS.minSeasonsPlayed.max} · Def.{' '}
                {DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES.minSeasonsPlayed} temp.
              </span>
            </div>
          </div>

          <div className="p-3.5 bg-[#0B1120]/70 rounded-lg space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="minCurrentSeasonGp"
                  className="text-xs font-semibold text-slate-200"
                >
                  Mín. PJ temporada 2026-27
                </label>
                <MetricInfoTooltip
                  align="left"
                  customHelp={{
                    title: 'Partidos mínimos en 2026-27',
                    simpleDesc:
                      'Exige un mínimo de partidos disputados este curso para evaluar promedios de temporada.',
                    calculation: `Solo se evalúan promedios si PJ 2026-27 ≥ ${draft.minCurrentSeasonGp}.`,
                    benchmarkText:
                      'Zona segura: 5 a 15 PJ. Si lo bajas a 1–3 PJ, jugadores recién recuperados con 1 buen partido saldrán en falso récord.',
                  }}
                />
              </div>
              <span
                className={`font-mono tabular-nums text-sm font-bold ${
                  draft.minCurrentSeasonGp < 4 ? 'text-rose-400' : 'text-slate-100'
                }`}
              >
                {draft.minCurrentSeasonGp} PJ
              </span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Filtra muestras minúsculas en el curso actual. <strong className="text-slate-300">No bajes de 4–5 PJ</strong> o una sola noche disparará promedios irreales; subirlo a 15+ oculta a recién regresados de lesión.
            </p>
            <input
              id="minCurrentSeasonGp"
              type="range"
              min={CAREER_HIGH_PACE_CONFIG_BOUNDS.minCurrentSeasonGp.min}
              max={CAREER_HIGH_PACE_CONFIG_BOUNDS.minCurrentSeasonGp.max}
              step={1}
              value={draft.minCurrentSeasonGp}
              onChange={(e) =>
                updateField(
                  'minCurrentSeasonGp',
                  clampInt(
                    Number(e.target.value),
                    CAREER_HIGH_PACE_CONFIG_BOUNDS.minCurrentSeasonGp.min,
                    CAREER_HIGH_PACE_CONFIG_BOUNDS.minCurrentSeasonGp.max
                  )
                )
              }
              className="w-full accent-orange-500 cursor-pointer"
            />
            <div className="flex items-center justify-between gap-1 text-[10.5px] font-mono">
              <span className="text-emerald-400/90">Zona segura: 5–15 PJ</span>
              <span className="text-slate-500">
                Def. {DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES.minCurrentSeasonGp} PJ
              </span>
            </div>
          </div>

          <div className="p-3.5 bg-[#0B1120]/70 rounded-lg space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="minPriorSeasonGp"
                  className="text-xs font-semibold text-slate-200"
                >
                  Mín. PJ en temporada récord previa
                </label>
                <MetricInfoTooltip
                  align="left"
                  customHelp={{
                    title: 'Partidos mínimos en temporada histórica previa',
                    simpleDesc:
                      'Descarta cursos pasados en los que un jugador apenas jugó (ej. 2 partidos antes de lesionarse con un 80% TS% ficticio) para que no bloqueen ni distorsionen su récord real.',
                    calculation: `Solo cualifican temporadas pasadas con PJ ≥ ${draft.minPriorSeasonGp}.`,
                    benchmarkText:
                      'Zona segura: 8 a 20 PJ. Si lo subes demasiado (30–40 PJ), ignorarás temporadas pasadas válidas de jugadores que sufrieron lesiones a mitad de año.',
                  }}
                />
              </div>
              <span
                className={`font-mono tabular-nums text-sm font-bold ${
                  draft.minPriorSeasonGp < 6 ? 'text-rose-400' : 'text-slate-100'
                }`}
              >
                {draft.minPriorSeasonGp} PJ
              </span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Evita comparar contra temporadas antiguas de 2–3 partidos. Si lo pones <strong className="text-slate-300">muy alto (30+)</strong>, descartarás campañas previas reales de lesionados y saldrán récords artificiales.
            </p>
            <input
              id="minPriorSeasonGp"
              type="range"
              min={CAREER_HIGH_PACE_CONFIG_BOUNDS.minPriorSeasonGp.min}
              max={CAREER_HIGH_PACE_CONFIG_BOUNDS.minPriorSeasonGp.max}
              step={1}
              value={draft.minPriorSeasonGp}
              onChange={(e) =>
                updateField(
                  'minPriorSeasonGp',
                  clampInt(
                    Number(e.target.value),
                    CAREER_HIGH_PACE_CONFIG_BOUNDS.minPriorSeasonGp.min,
                    CAREER_HIGH_PACE_CONFIG_BOUNDS.minPriorSeasonGp.max
                  )
                )
              }
              className="w-full accent-orange-500 cursor-pointer"
            />
            <div className="flex items-center justify-between gap-1 text-[10.5px] font-mono">
              <span className="text-emerald-400/90">Zona segura: 8–20 PJ</span>
              <span className="text-slate-500">
                Def. {DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES.minPriorSeasonGp} PJ
              </span>
            </div>
          </div>

          <div className="p-3.5 bg-[#0B1120]/70 rounded-lg space-y-2.5 flex flex-col justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5">
                <div className="text-xs font-semibold text-slate-200">
                  Empate exacto con el récord
                </div>
                <MetricInfoTooltip
                  align="left"
                  customHelp={{
                    title: 'Regla para empate exacto con el récord',
                    simpleDesc:
                      'Elige si igualar exactamente la mejor marca previa (ej. 30 PTS igualando CH de 30, o 8.5 REB igualando 8.5) aparece en verde (Superando / Igualando) o en ámbar (A las puertas de romperlo).',
                    calculation:
                      'Si Actual = Récord previo → grupo verde si está activo, o grupo ámbar si se desactiva.',
                    benchmarkText:
                      'Recomendado: "Superando / Igualando", siguiendo el criterio habitual NBA al igualar un Career High.',
                  }}
                />
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                No genera ruido: solo decide si igualar la marca exacta se muestra en verde (<em>Igualando récord</em>) o en ámbar (<em>A las puertas</em> de superarlo por +1).
              </p>
            </div>
            <div className="inline-flex bg-[#131C2E] border border-[#1E293B] p-1 rounded-lg w-full">
              <button
                type="button"
                onClick={() => updateField('treatTieAsBeating', true)}
                className={`flex-1 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  draft.treatTieAsBeating
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Superando / Igualando
              </button>
              <button
                type="button"
                onClick={() => updateField('treatTieAsBeating', false)}
                className={`flex-1 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  !draft.treatTieAsBeating
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                A las puertas
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
