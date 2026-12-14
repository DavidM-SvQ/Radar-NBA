import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Flame,
  Gauge,
  HeartPulse,
  Loader2,
  RotateCcw,
  Save,
  Sliders,
  Tag,
} from 'lucide-react';
import {
  DEFAULT_FORM_INDEX_CONFIG_VALUES,
  FORM_INDEX_CONFIG_BOUNDS,
  type FormIndexConfig,
  type FormIndexConfigValues,
} from '../utils/formIndexConfig';
import {
  fetchAdminFormIndexConfig,
  resetAdminFormIndexConfigDefaults,
  updateAdminFormIndexConfig,
} from '../utils/adminAuthClient';

interface AdminFormIndexPanelProps {
  currentConfig: FormIndexConfig;
  onConfigSaved: (saved: FormIndexConfig) => void;
  onLockSession: () => void;
}

function toValues(cfg: FormIndexConfig): FormIndexConfigValues {
  return {
    levelWeightPct: cfg.levelWeightPct,
    surgeWeightPct: cfg.surgeWeightPct,
    consistencyWeightPct: cfg.consistencyWeightPct,
    hotMin: cfg.hotMin,
    strongMin: cfg.strongMin,
    risingMin: cfg.risingMin,
    steadyMin: cfg.steadyMin,
    hotLabel: cfg.hotLabel,
    strongLabel: cfg.strongLabel,
    risingLabel: cfg.risingLabel,
    steadyLabel: cfg.steadyLabel,
    slumpLabel: cfg.slumpLabel,
    unavailableLabel: cfg.unavailableLabel,
    maxMissedTeamGames: cfg.maxMissedTeamGames,
    maxDaysInactive: cfg.maxDaysInactive,
    minMinutesFloor: cfg.minMinutesFloor,
  };
}

function clampField(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export const AdminFormIndexPanel: React.FC<AdminFormIndexPanelProps> = ({
  currentConfig,
  onConfigSaved,
  onLockSession,
}) => {
  const [savedValues, setSavedValues] = useState<FormIndexConfigValues>(() =>
    toValues(currentConfig)
  );
  const [draft, setDraft] = useState<FormIndexConfigValues>(() =>
    toValues(currentConfig)
  );
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const onConfigSavedRef = useRef(onConfigSaved);
  const onLockSessionRef = useRef(onLockSession);
  onConfigSavedRef.current = onConfigSaved;
  onLockSessionRef.current = onLockSession;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchAdminFormIndexConfig()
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

  const isDirty = useMemo(() => {
    return (
      draft.levelWeightPct !== savedValues.levelWeightPct ||
      draft.surgeWeightPct !== savedValues.surgeWeightPct ||
      draft.consistencyWeightPct !== savedValues.consistencyWeightPct ||
      draft.hotMin !== savedValues.hotMin ||
      draft.strongMin !== savedValues.strongMin ||
      draft.risingMin !== savedValues.risingMin ||
      draft.steadyMin !== savedValues.steadyMin ||
      draft.hotLabel !== savedValues.hotLabel ||
      draft.strongLabel !== savedValues.strongLabel ||
      draft.risingLabel !== savedValues.risingLabel ||
      draft.steadyLabel !== savedValues.steadyLabel ||
      draft.slumpLabel !== savedValues.slumpLabel ||
      draft.unavailableLabel !== savedValues.unavailableLabel ||
      draft.maxMissedTeamGames !== savedValues.maxMissedTeamGames ||
      draft.maxDaysInactive !== savedValues.maxDaysInactive ||
      draft.minMinutesFloor !== savedValues.minMinutesFloor
    );
  }, [draft, savedValues]);

  const weightSum =
    draft.levelWeightPct + draft.surgeWeightPct + draft.consistencyWeightPct;
  const weightsValid = weightSum === 100;
  const thresholdsValid =
    draft.hotMin > draft.strongMin &&
    draft.strongMin > draft.risingMin &&
    draft.risingMin > draft.steadyMin;
  const labelsValid =
    draft.hotLabel.trim().length > 0 &&
    draft.strongLabel.trim().length > 0 &&
    draft.risingLabel.trim().length > 0 &&
    draft.steadyLabel.trim().length > 0 &&
    draft.slumpLabel.trim().length > 0 &&
    draft.unavailableLabel.trim().length > 0;
  const canSave = isDirty && weightsValid && thresholdsValid && labelsValid;

  const updateField = <K extends keyof FormIndexConfigValues>(
    key: K,
    value: FormIndexConfigValues[K]
  ) => {
    setFeedback(null);
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    if (saving || !canSave) return;
    setSaving(true);
    setFeedback(null);
    const payload: FormIndexConfigValues = {
      ...draft,
      hotLabel: draft.hotLabel.trim(),
      strongLabel: draft.strongLabel.trim(),
      risingLabel: draft.risingLabel.trim(),
      steadyLabel: draft.steadyLabel.trim(),
      slumpLabel: draft.slumpLabel.trim(),
      unavailableLabel: draft.unavailableLabel.trim(),
    };
    const res = await updateAdminFormIndexConfig(payload);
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
        text: 'Baremos, ponderaciones y etiquetas de Estado de Forma guardados y aplicados globalmente.',
      });
    } else {
      setFeedback({
        kind: 'error',
        text:
          res.error ||
          'No se pudo guardar la configuración de Estado de Forma.',
      });
    }
  };

  const handleReset = async () => {
    if (resetting) return;
    setResetting(true);
    setFeedback(null);
    const res = await resetAdminFormIndexConfigDefaults();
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
        text: 'Valores por defecto de Estado de Forma restablecidos.',
      });
    } else {
      setFeedback({
        kind: 'error',
        text: res.error || 'No se pudieron restablecer los valores por defecto.',
      });
    }
  };

  const handleAutoBalanceWeights = () => {
    const remaining = 100 - draft.levelWeightPct - draft.surgeWeightPct;
    if (
      remaining >= FORM_INDEX_CONFIG_BOUNDS.consistencyWeightPct.min &&
      remaining <= FORM_INDEX_CONFIG_BOUNDS.consistencyWeightPct.max
    ) {
      updateField('consistencyWeightPct', remaining);
      return;
    }
    const total = Math.max(1, weightSum);
    const lvl = clampField(
      (draft.levelWeightPct / total) * 100,
      FORM_INDEX_CONFIG_BOUNDS.levelWeightPct.min,
      FORM_INDEX_CONFIG_BOUNDS.levelWeightPct.max
    );
    const srg = clampField(
      (draft.surgeWeightPct / total) * 100,
      FORM_INDEX_CONFIG_BOUNDS.surgeWeightPct.min,
      FORM_INDEX_CONFIG_BOUNDS.surgeWeightPct.max
    );
    const con = clampField(
      100 - lvl - srg,
      FORM_INDEX_CONFIG_BOUNDS.consistencyWeightPct.min,
      FORM_INDEX_CONFIG_BOUNDS.consistencyWeightPct.max
    );
    setFeedback(null);
    setDraft((prev) => ({
      ...prev,
      levelWeightPct: 100 - srg - con,
      surgeWeightPct: srg,
      consistencyWeightPct: con,
    }));
  };

  return (
    <div className="space-y-5">
      {/* Header & Action Bar */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <Flame className="w-5 h-5 text-orange-400 shrink-0" />
            <h3 className="text-base sm:text-lg font-bold text-slate-100">
              Configuración de Estados de Forma (0–100)
            </h3>
            {loading && (
              <Loader2 className="w-4 h-4 text-orange-400 animate-spin shrink-0" />
            )}
          </div>
          <p className="text-xs text-slate-400 max-w-2xl">
            Personaliza el peso de los 3 pilares del Índice de Forma, los baremos de corte, las etiquetas visibles en toda la web y el filtro automático de bajas e inactividad.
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
            disabled={saving || resetting || !canSave}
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

      {/* Card 1: Ponderaciones de los 3 Pilares */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-orange-400">
              01.
            </span>
            <Sliders className="w-4 h-4 text-orange-400 shrink-0" />
            <h4 className="text-sm font-semibold text-slate-100">
              Ponderación de los 3 Pilares del Índice de Forma
            </h4>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`px-2.5 py-1 rounded text-xs font-mono tabular-nums font-semibold border ${
                weightsValid
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              Suma: {weightSum}% / 100%
            </span>
            {!weightsValid && (
              <button
                type="button"
                onClick={handleAutoBalanceWeights}
                className="px-2.5 py-1 rounded text-xs font-medium bg-[#0B1120] border border-[#1E293B] hover:border-orange-500/50 text-orange-300 transition-colors"
              >
                Ajustar a 100%
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              key: 'levelWeightPct' as const,
              title: 'Pilar 1 · Nivel NBA en la ventana',
              hint: `Rango ${FORM_INDEX_CONFIG_BOUNDS.levelWeightPct.min}–${FORM_INDEX_CONFIG_BOUNDS.levelWeightPct.max}% · Defecto ${DEFAULT_FORM_INDEX_CONFIG_VALUES.levelWeightPct}%`,
              bounds: FORM_INDEX_CONFIG_BOUNDS.levelWeightPct,
              accent: 'text-orange-400',
            },
            {
              key: 'surgeWeightPct' as const,
              title: 'Pilar 2 · Salto vs Media Propia',
              hint: `Rango ${FORM_INDEX_CONFIG_BOUNDS.surgeWeightPct.min}–${FORM_INDEX_CONFIG_BOUNDS.surgeWeightPct.max}% · Defecto ${DEFAULT_FORM_INDEX_CONFIG_VALUES.surgeWeightPct}%`,
              bounds: FORM_INDEX_CONFIG_BOUNDS.surgeWeightPct,
              accent: 'text-emerald-400',
            },
            {
              key: 'consistencyWeightPct' as const,
              title: 'Pilar 3 · Regularidad en la ventana',
              hint: `Rango ${FORM_INDEX_CONFIG_BOUNDS.consistencyWeightPct.min}–${FORM_INDEX_CONFIG_BOUNDS.consistencyWeightPct.max}% · Defecto ${DEFAULT_FORM_INDEX_CONFIG_VALUES.consistencyWeightPct}%`,
              bounds: FORM_INDEX_CONFIG_BOUNDS.consistencyWeightPct,
              accent: 'text-sky-400',
            },
          ].map((item) => (
            <div
              key={item.key}
              className="p-4 bg-[#0B1120]/70 border border-[#1E293B] rounded-lg space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-xs font-semibold ${item.accent}`}>
                  {item.title}
                </span>
                <span className="font-mono text-sm font-bold text-slate-100 tabular-nums">
                  {draft[item.key]}%
                </span>
              </div>
              <p className="text-[11px] text-slate-400">{item.hint}</p>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={item.bounds.min}
                  max={item.bounds.max}
                  value={draft[item.key]}
                  onChange={(e) =>
                    updateField(
                      item.key,
                      clampField(
                        Number(e.target.value),
                        item.bounds.min,
                        item.bounds.max
                      )
                    )
                  }
                  className="flex-1 accent-orange-500 cursor-pointer"
                />
                <input
                  type="number"
                  min={item.bounds.min}
                  max={item.bounds.max}
                  value={draft[item.key]}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    if (!Number.isFinite(parsed)) return;
                    updateField(
                      item.key,
                      clampField(parsed, item.bounds.min, item.bounds.max)
                    );
                  }}
                  aria-label={item.title}
                  className="w-16 px-2 py-1 text-xs font-mono tabular-nums text-center bg-[#131C2E] border border-[#1E293B] rounded-md text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                />
              </div>
            </div>
          ))}
        </div>

        {!weightsValid && (
          <p className="text-xs text-rose-400 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              Los 3 pilares deben sumar exactamente 100% para poder guardar (ahora suman {weightSum}%).
            </span>
          </p>
        )}
      </div>

      {/* Card 2: Baremos y Etiquetas de Nivel */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-orange-400">
              02.
            </span>
            <Gauge className="w-4 h-4 text-orange-400 shrink-0" />
            <h4 className="text-sm font-semibold text-slate-100">
              Baremos (0–100) y Etiquetas de Estado de Forma
            </h4>
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            Orden descendente obligatorio
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {/* Tier 1: En llamas */}
          <div className="p-3.5 bg-[#0B1120]/70 border border-orange-500/30 rounded-lg space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-orange-300">
                Nivel 1 · Máximo
              </span>
              <span className="font-mono text-[11px] text-orange-400 tabular-nums">
                ≥ {draft.hotMin} pts
              </span>
            </div>
            <div className="grid grid-cols-[1fr_76px] gap-2">
              <input
                type="text"
                maxLength={32}
                value={draft.hotLabel}
                onChange={(e) => updateField('hotLabel', e.target.value)}
                placeholder="En llamas"
                aria-label="Etiqueta Nivel 1"
                className="w-full px-2.5 py-1.5 text-xs bg-[#131C2E] border border-[#1E293B] rounded-md text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
              />
              <input
                type="number"
                min={FORM_INDEX_CONFIG_BOUNDS.hotMin.min}
                max={FORM_INDEX_CONFIG_BOUNDS.hotMin.max}
                value={draft.hotMin}
                onChange={(e) => {
                  const parsed = Number(e.target.value);
                  if (!Number.isFinite(parsed)) return;
                  updateField(
                    'hotMin',
                    clampField(
                      parsed,
                      FORM_INDEX_CONFIG_BOUNDS.hotMin.min,
                      FORM_INDEX_CONFIG_BOUNDS.hotMin.max
                    )
                  );
                }}
                aria-label="Mínimo Nivel 1"
                className="w-full px-2 py-1.5 text-xs font-mono tabular-nums text-center bg-[#131C2E] border border-[#1E293B] rounded-md text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
              />
            </div>
          </div>

          {/* Tier 2: Muy en forma */}
          <div className="p-3.5 bg-[#0B1120]/70 border border-emerald-500/30 rounded-lg space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-emerald-300">
                Nivel 2 · Alto
              </span>
              <span className="font-mono text-[11px] text-emerald-400 tabular-nums">
                {draft.strongMin}–{Math.max(draft.strongMin, draft.hotMin - 1)} pts
              </span>
            </div>
            <div className="grid grid-cols-[1fr_76px] gap-2">
              <input
                type="text"
                maxLength={32}
                value={draft.strongLabel}
                onChange={(e) => updateField('strongLabel', e.target.value)}
                placeholder="Muy en forma"
                aria-label="Etiqueta Nivel 2"
                className="w-full px-2.5 py-1.5 text-xs bg-[#131C2E] border border-[#1E293B] rounded-md text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
              />
              <input
                type="number"
                min={FORM_INDEX_CONFIG_BOUNDS.strongMin.min}
                max={FORM_INDEX_CONFIG_BOUNDS.strongMin.max}
                value={draft.strongMin}
                onChange={(e) => {
                  const parsed = Number(e.target.value);
                  if (!Number.isFinite(parsed)) return;
                  updateField(
                    'strongMin',
                    clampField(
                      parsed,
                      FORM_INDEX_CONFIG_BOUNDS.strongMin.min,
                      FORM_INDEX_CONFIG_BOUNDS.strongMin.max
                    )
                  );
                }}
                aria-label="Mínimo Nivel 2"
                className="w-full px-2 py-1.5 text-xs font-mono tabular-nums text-center bg-[#131C2E] border border-[#1E293B] rounded-md text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
              />
            </div>
          </div>

          {/* Tier 3: Al alza */}
          <div className="p-3.5 bg-[#0B1120]/70 border border-sky-500/30 rounded-lg space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-sky-300">
                Nivel 3 · Positivo
              </span>
              <span className="font-mono text-[11px] text-sky-400 tabular-nums">
                {draft.risingMin}–{Math.max(draft.risingMin, draft.strongMin - 1)} pts
              </span>
            </div>
            <div className="grid grid-cols-[1fr_76px] gap-2">
              <input
                type="text"
                maxLength={32}
                value={draft.risingLabel}
                onChange={(e) => updateField('risingLabel', e.target.value)}
                placeholder="Al alza"
                aria-label="Etiqueta Nivel 3"
                className="w-full px-2.5 py-1.5 text-xs bg-[#131C2E] border border-[#1E293B] rounded-md text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
              />
              <input
                type="number"
                min={FORM_INDEX_CONFIG_BOUNDS.risingMin.min}
                max={FORM_INDEX_CONFIG_BOUNDS.risingMin.max}
                value={draft.risingMin}
                onChange={(e) => {
                  const parsed = Number(e.target.value);
                  if (!Number.isFinite(parsed)) return;
                  updateField(
                    'risingMin',
                    clampField(
                      parsed,
                      FORM_INDEX_CONFIG_BOUNDS.risingMin.min,
                      FORM_INDEX_CONFIG_BOUNDS.risingMin.max
                    )
                  );
                }}
                aria-label="Mínimo Nivel 3"
                className="w-full px-2 py-1.5 text-xs font-mono tabular-nums text-center bg-[#131C2E] border border-[#1E293B] rounded-md text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
              />
            </div>
          </div>

          {/* Tier 4: Estable */}
          <div className="p-3.5 bg-[#0B1120]/70 border border-[#1E293B] rounded-lg space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-200">
                Nivel 4 · Neutro
              </span>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {draft.steadyMin}–{Math.max(draft.steadyMin, draft.risingMin - 1)} pts
              </span>
            </div>
            <div className="grid grid-cols-[1fr_76px] gap-2">
              <input
                type="text"
                maxLength={32}
                value={draft.steadyLabel}
                onChange={(e) => updateField('steadyLabel', e.target.value)}
                placeholder="Estable"
                aria-label="Etiqueta Nivel 4"
                className="w-full px-2.5 py-1.5 text-xs bg-[#131C2E] border border-[#1E293B] rounded-md text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
              />
              <input
                type="number"
                min={FORM_INDEX_CONFIG_BOUNDS.steadyMin.min}
                max={FORM_INDEX_CONFIG_BOUNDS.steadyMin.max}
                value={draft.steadyMin}
                onChange={(e) => {
                  const parsed = Number(e.target.value);
                  if (!Number.isFinite(parsed)) return;
                  updateField(
                    'steadyMin',
                    clampField(
                      parsed,
                      FORM_INDEX_CONFIG_BOUNDS.steadyMin.min,
                      FORM_INDEX_CONFIG_BOUNDS.steadyMin.max
                    )
                  );
                }}
                aria-label="Mínimo Nivel 4"
                className="w-full px-2 py-1.5 text-xs font-mono tabular-nums text-center bg-[#131C2E] border border-[#1E293B] rounded-md text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
              />
            </div>
          </div>

          {/* Tier 5: En bache */}
          <div className="p-3.5 bg-[#0B1120]/70 border border-rose-500/30 rounded-lg space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-rose-300">
                Nivel 5 · Bajo rendimiento
              </span>
              <span className="font-mono text-[11px] text-rose-400 tabular-nums">
                &lt; {draft.steadyMin} pts
              </span>
            </div>
            <input
              type="text"
              maxLength={32}
              value={draft.slumpLabel}
              onChange={(e) => updateField('slumpLabel', e.target.value)}
              placeholder="En bache"
              aria-label="Etiqueta Nivel 5"
              className="w-full px-2.5 py-1.5 text-xs bg-[#131C2E] border border-[#1E293B] rounded-md text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
            />
          </div>

          {/* Unavailable Label */}
          <div className="p-3.5 bg-[#0B1120]/70 border border-slate-700/60 rounded-lg space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-300 inline-flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-slate-400" />
                <span>Etiqueta de Baja / Inactivo</span>
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                Excluido del Top
              </span>
            </div>
            <input
              type="text"
              maxLength={32}
              value={draft.unavailableLabel}
              onChange={(e) => updateField('unavailableLabel', e.target.value)}
              placeholder="Inactivo / Baja"
              aria-label="Etiqueta de Baja o Inactivo"
              className="w-full px-2.5 py-1.5 text-xs bg-[#131C2E] border border-[#1E293B] rounded-md text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
            />
          </div>
        </div>

        {!thresholdsValid && (
          <p className="text-xs text-rose-400 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              Los baremos deben cumplir orden estrictamente descendente: Nivel 1 ({draft.hotMin}) &gt; Nivel 2 ({draft.strongMin}) &gt; Nivel 3 ({draft.risingMin}) &gt; Nivel 4 ({draft.steadyMin}).
            </span>
          </p>
        )}
        {!labelsValid && (
          <p className="text-xs text-rose-400 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>Todas las etiquetas de estado deben tener al menos 1 carácter.</span>
          </p>
        )}
      </div>

      {/* Card 3: Filtro Automático de Bajas e Inactividad */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2 pb-2 border-b border-[#1E293B]">
          <span className="font-mono text-xs font-semibold text-orange-400">
            03.
          </span>
          <HeartPulse className="w-4 h-4 text-rose-400 shrink-0" />
          <h4 className="text-sm font-semibold text-slate-100">
            Filtro Automático de Lesiones, Bajas e Inactividad
          </h4>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 bg-[#0B1120]/70 border border-[#1E293B] rounded-lg space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-100">
                Máx. partidos perdidos del equipo
              </span>
              <span className="font-mono text-sm font-bold text-orange-400 tabular-nums">
                {draft.maxMissedTeamGames} PJ
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Si su franquicia ha jugado ≥{draft.maxMissedTeamGames} partidos desde la última aparición del jugador, se marca como inactivo y sale del ranking en forma.
            </p>
            <input
              type="number"
              min={FORM_INDEX_CONFIG_BOUNDS.maxMissedTeamGames.min}
              max={FORM_INDEX_CONFIG_BOUNDS.maxMissedTeamGames.max}
              value={draft.maxMissedTeamGames}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (!Number.isFinite(parsed)) return;
                updateField(
                  'maxMissedTeamGames',
                  clampField(
                    parsed,
                    FORM_INDEX_CONFIG_BOUNDS.maxMissedTeamGames.min,
                    FORM_INDEX_CONFIG_BOUNDS.maxMissedTeamGames.max
                  )
                );
              }}
              aria-label="Máximo partidos perdidos del equipo"
              className="w-24 px-2.5 py-1.5 text-xs font-mono tabular-nums text-center bg-[#131C2E] border border-[#1E293B] rounded-md text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
            />
          </div>

          <div className="p-4 bg-[#0B1120]/70 border border-[#1E293B] rounded-lg space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-100">
                Máx. días sin disputar partido
              </span>
              <span className="font-mono text-sm font-bold text-orange-400 tabular-nums">
                {draft.maxDaysInactive} días
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Si han pasado ≥{draft.maxDaysInactive} días naturales respecto al partido más reciente de la liga o del equipo, queda excluido.
            </p>
            <input
              type="number"
              min={FORM_INDEX_CONFIG_BOUNDS.maxDaysInactive.min}
              max={FORM_INDEX_CONFIG_BOUNDS.maxDaysInactive.max}
              value={draft.maxDaysInactive}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (!Number.isFinite(parsed)) return;
                updateField(
                  'maxDaysInactive',
                  clampField(
                    parsed,
                    FORM_INDEX_CONFIG_BOUNDS.maxDaysInactive.min,
                    FORM_INDEX_CONFIG_BOUNDS.maxDaysInactive.max
                  )
                );
              }}
              aria-label="Máximo días sin disputar partido"
              className="w-24 px-2.5 py-1.5 text-xs font-mono tabular-nums text-center bg-[#131C2E] border border-[#1E293B] rounded-md text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
            />
          </div>

          <div className="p-4 bg-[#0B1120]/70 border border-[#1E293B] rounded-lg space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-sky-400" />
                <span>Suelo mínimo de minutos</span>
              </span>
              <span className="font-mono text-sm font-bold text-orange-400 tabular-nums">
                {draft.minMinutesFloor} MIN
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Minutos promedio mínimos requeridos en el tramo reciente (combinado con el umbral global menos 4 MIN) para evitar ruido de minutos basura.
            </p>
            <input
              type="number"
              min={FORM_INDEX_CONFIG_BOUNDS.minMinutesFloor.min}
              max={FORM_INDEX_CONFIG_BOUNDS.minMinutesFloor.max}
              value={draft.minMinutesFloor}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (!Number.isFinite(parsed)) return;
                updateField(
                  'minMinutesFloor',
                  clampField(
                    parsed,
                    FORM_INDEX_CONFIG_BOUNDS.minMinutesFloor.min,
                    FORM_INDEX_CONFIG_BOUNDS.minMinutesFloor.max
                  )
                );
              }}
              aria-label="Suelo mínimo de minutos"
              className="w-24 px-2.5 py-1.5 text-xs font-mono tabular-nums text-center bg-[#131C2E] border border-[#1E293B] rounded-md text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminFormIndexPanel;
