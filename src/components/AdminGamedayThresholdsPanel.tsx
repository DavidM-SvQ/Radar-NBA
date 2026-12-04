import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Info,
  LayoutList,
  Minus,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import type {
  ExplosionCategoryId,
  GamedayThresholdsConfig,
  GamedayThresholdsConfigValues,
  GamedayThresholdsNumericKey,
  GamedayThresholdsNumericValues,
} from '../types/nba';
import {
  DEFAULT_GAMEDAY_LAYOUT_CONFIG,
  DEFAULT_GAMEDAY_LAYOUT_CONFIG_VALUES,
  GAMEDAY_SECTION_META,
  normalizeGamedayLayoutConfig,
  type GamedayLayoutConfig,
  type GamedayLayoutConfigValues,
  type GamedaySectionId,
} from '../utils/gamedayLayoutConfig';
import {
  DEFAULT_EXPLOSION_CATEGORY_ORDER,
  DEFAULT_GAMEDAY_THRESHOLDS_VALUES,
  EXPLOSION_CATEGORY_META,
  GAMEDAY_THRESHOLDS_BOUNDS,
  GAMEDAY_THRESHOLDS_NUMERIC_KEYS,
  fetchAdminGamedayLayoutConfig,
  fetchAdminGamedayThresholds,
  normalizeExplosionCategoryOrder,
  previewAdminGamedayThresholdsCounts,
  resetAdminGamedayLayoutConfigDefaults,
  resetAdminGamedayThresholdsDefaults,
  updateAdminGamedayLayoutConfig,
  updateAdminGamedayThresholds,
  type GamedayThresholdCountsPreview,
} from '../utils/adminAuthClient';

interface AdminGamedayThresholdsPanelProps {
  onLockSession?: () => void;
  onOpenNotificationsConfig?: () => void;
  layoutConfig?: GamedayLayoutConfig;
  onLayoutConfigSaved?: (saved: GamedayLayoutConfig) => void;
}

type DraftValues = Record<GamedayThresholdsNumericKey, string>;

function valuesToDraft(values: GamedayThresholdsConfigValues): DraftValues {
  const result: Partial<DraftValues> = {};
  for (const key of GAMEDAY_THRESHOLDS_NUMERIC_KEYS) {
    result[key] = String(values[key] ?? DEFAULT_GAMEDAY_THRESHOLDS_VALUES[key]);
  }
  return result as DraftValues;
}

function areOrdersEqual(
  a: ExplosionCategoryId[],
  b: ExplosionCategoryId[]
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function AdminGamedayThresholdsPanel({
  onLockSession,
  onOpenNotificationsConfig,
  layoutConfig,
  onLayoutConfigSaved,
}: AdminGamedayThresholdsPanelProps) {
  const [layoutLoading, setLayoutLoading] = useState<boolean>(true);
  const [layoutSaving, setLayoutSaving] = useState<boolean>(false);
  const [layoutResetting, setLayoutResetting] = useState<boolean>(false);
  const [savedLayout, setSavedLayout] = useState<GamedayLayoutConfig>(() =>
    normalizeGamedayLayoutConfig(layoutConfig ?? DEFAULT_GAMEDAY_LAYOUT_CONFIG)
  );
  const [layoutDraft, setLayoutDraft] = useState<GamedayLayoutConfigValues>(() => {
    const norm = normalizeGamedayLayoutConfig(layoutConfig ?? DEFAULT_GAMEDAY_LAYOUT_CONFIG);
    return {
      sectionOrder: norm.sectionOrder,
      hiddenSections: norm.hiddenSections,
    };
  });
  const [layoutFeedback, setLayoutFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [resetting, setResetting] = useState<boolean>(false);
  const [activeGroup, setActiveGroup] = useState<'all' | '03A' | '03B'>('all');

  const [savedConfig, setSavedConfig] = useState<GamedayThresholdsConfig>({
    ...DEFAULT_GAMEDAY_THRESHOLDS_VALUES,
    explosionCategoryOrder: [...DEFAULT_EXPLOSION_CATEGORY_ORDER],
    updatedAt: 0,
  });
  const [defaults, setDefaults] = useState<GamedayThresholdsConfigValues>({
    ...DEFAULT_GAMEDAY_THRESHOLDS_VALUES,
    explosionCategoryOrder: [...DEFAULT_EXPLOSION_CATEGORY_ORDER],
  });
  const [draft, setDraft] = useState<DraftValues>(() =>
    valuesToDraft(DEFAULT_GAMEDAY_THRESHOLDS_VALUES)
  );
  const [categoryOrder, setCategoryOrder] = useState<ExplosionCategoryId[]>(
    () => [...DEFAULT_EXPLOSION_CATEGORY_ORDER]
  );

  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    const res = await fetchAdminGamedayThresholds();
    setLoading(false);
    if (res.unauthorized && onLockSession) {
      onLockSession();
      return;
    }
    if (res.ok && res.config) {
      const normalizedOrder = normalizeExplosionCategoryOrder(
        res.config.explosionCategoryOrder
      );
      setSavedConfig({
        ...res.config,
        explosionCategoryOrder: normalizedOrder,
      });
      if (res.defaults) {
        setDefaults({
          ...res.defaults,
          explosionCategoryOrder: normalizeExplosionCategoryOrder(
            res.defaults.explosionCategoryOrder
          ),
        });
      }
      setDraft(valuesToDraft(res.config));
      setCategoryOrder(normalizedOrder);
    } else if (res.error) {
      setFeedback({ kind: 'error', text: res.error });
    }
  }, [onLockSession]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    let cancelled = false;
    setLayoutLoading(true);
    void fetchAdminGamedayLayoutConfig().then((res) => {
      if (cancelled) return;
      setLayoutLoading(false);
      if (res.unauthorized && onLockSession) {
        onLockSession();
        return;
      }
      if (res.ok && res.config) {
        const norm = normalizeGamedayLayoutConfig(res.config);
        setSavedLayout(norm);
        setLayoutDraft({
          sectionOrder: norm.sectionOrder,
          hiddenSections: norm.hiddenSections,
        });
      } else if (res.error) {
        setLayoutFeedback({ kind: 'error', text: res.error });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [onLockSession]);

  const hiddenSet = useMemo(
    () => new Set<GamedaySectionId>(layoutDraft.hiddenSections),
    [layoutDraft.hiddenSections]
  );
  const visibleCount = layoutDraft.sectionOrder.length - hiddenSet.size;

  const isLayoutDirty = useMemo(() => {
    if (layoutDraft.sectionOrder.join('|') !== savedLayout.sectionOrder.join('|')) {
      return true;
    }
    const savedHiddenSorted = [...savedLayout.hiddenSections].sort().join('|');
    const draftHiddenSorted = [...layoutDraft.hiddenSections].sort().join('|');
    return savedHiddenSorted !== draftHiddenSorted;
  }, [layoutDraft, savedLayout]);

  const isLayoutDefault = useMemo(() => {
    return (
      layoutDraft.sectionOrder.join('|') ===
        DEFAULT_GAMEDAY_LAYOUT_CONFIG_VALUES.sectionOrder.join('|') &&
      layoutDraft.hiddenSections.length === 0
    );
  }, [layoutDraft]);

  const handleMoveLayoutSection = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= layoutDraft.sectionOrder.length) return;
    setLayoutDraft((prev) => {
      const next = [...prev.sectionOrder];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return { ...prev, sectionOrder: next };
    });
    setLayoutFeedback(null);
  };

  const handleToggleLayoutSectionVisibility = (sectionId: GamedaySectionId) => {
    setLayoutDraft((prev) => {
      const currentlyHidden = prev.hiddenSections.includes(sectionId);
      if (currentlyHidden) {
        return {
          ...prev,
          hiddenSections: prev.hiddenSections.filter((id) => id !== sectionId),
        };
      }
      // Enforce minimum 1 visible block
      if (prev.hiddenSections.length >= prev.sectionOrder.length - 1) {
        return prev;
      }
      return {
        ...prev,
        hiddenSections: [...prev.hiddenSections, sectionId],
      };
    });
    setLayoutFeedback(null);
  };

  const handleSaveLayout = async () => {
    if (layoutSaving) return;
    setLayoutSaving(true);
    setLayoutFeedback(null);
    const res = await updateAdminGamedayLayoutConfig({
      sectionOrder: layoutDraft.sectionOrder,
      hiddenSections: layoutDraft.hiddenSections,
    });
    setLayoutSaving(false);
    if (res.unauthorized && onLockSession) {
      onLockSession();
      return;
    }
    if (res.ok && res.config) {
      const norm = normalizeGamedayLayoutConfig(res.config);
      setSavedLayout(norm);
      setLayoutDraft({
        sectionOrder: norm.sectionOrder,
        hiddenSections: norm.hiddenSections,
      });
      onLayoutConfigSaved?.(norm);
      setLayoutFeedback({
        kind: 'success',
        text: 'Orden y visibilidad de bloques guardados. Se aplican al instante en el Analizador de Jornadas.',
      });
    } else {
      setLayoutFeedback({
        kind: 'error',
        text: res.error || 'No se pudo guardar el orden de bloques.',
      });
    }
  };

  const handleResetLayoutDefaults = async () => {
    if (layoutResetting) return;
    setLayoutResetting(true);
    setLayoutFeedback(null);
    const res = await resetAdminGamedayLayoutConfigDefaults();
    setLayoutResetting(false);
    if (res.unauthorized && onLockSession) {
      onLockSession();
      return;
    }
    if (res.ok && res.config) {
      const norm = normalizeGamedayLayoutConfig(res.config);
      setSavedLayout(norm);
      setLayoutDraft({
        sectionOrder: norm.sectionOrder,
        hiddenSections: norm.hiddenSections,
      });
      onLayoutConfigSaved?.(norm);
      setLayoutFeedback({
        kind: 'success',
        text: 'Disposición de bloques restablecida al orden por defecto.',
      });
    } else {
      setLayoutFeedback({
        kind: 'error',
        text: res.error || 'No se pudo restablecer el orden por defecto.',
      });
    }
  };

  // Validation for numeric thresholds
  const fieldValidation = useMemo(() => {
    const errors: Partial<Record<GamedayThresholdsNumericKey, string>> = {};
    const parsedValues: Partial<GamedayThresholdsNumericValues> = {};
    let hasErrors = false;

    for (const key of GAMEDAY_THRESHOLDS_NUMERIC_KEYS) {
      const bound = GAMEDAY_THRESHOLDS_BOUNDS[key];
      const rawStr = draft[key]?.trim();
      const num = Number(rawStr);

      if (!rawStr || Number.isNaN(num)) {
        errors[key] = 'Debe ser un número válido.';
        hasErrors = true;
      } else if (num < bound.min || num > bound.max) {
        errors[key] = `Rango permitido: ${bound.min} a ${bound.max} ${bound.unit}.`;
        hasErrors = true;
      } else {
        parsedValues[key] = Math.round(num * 100) / 100;
      }
    }

    return {
      errors,
      parsedValues: parsedValues as GamedayThresholdsNumericValues,
      hasErrors,
    };
  }, [draft]);

  const [previewCounts, setPreviewCounts] = useState<GamedayThresholdCountsPreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    if (loading || fieldValidation.hasErrors) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoadingPreview(true);
      setPreviewError(null);
      const res = await previewAdminGamedayThresholdsCounts(
        {
          ...fieldValidation.parsedValues,
          explosionCategoryOrder: normalizeExplosionCategoryOrder(categoryOrder),
        },
        controller.signal
      );
      if (controller.signal.aborted) return;
      setLoadingPreview(false);
      if (res.unauthorized && onLockSession) {
        onLockSession();
        return;
      }
      if (res.ok && res.preview) {
        setPreviewCounts(res.preview);
      } else if (res.error) {
        setPreviewError(res.error);
      }
    }, 150);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [fieldValidation, categoryOrder, loading, onLockSession]);

  const isOrderDirty = useMemo(
    () =>
      !areOrdersEqual(
        categoryOrder,
        normalizeExplosionCategoryOrder(savedConfig.explosionCategoryOrder)
      ),
    [categoryOrder, savedConfig.explosionCategoryOrder]
  );

  const isOrderDefault = useMemo(
    () =>
      areOrdersEqual(
        categoryOrder,
        normalizeExplosionCategoryOrder(defaults.explosionCategoryOrder)
      ),
    [categoryOrder, defaults.explosionCategoryOrder]
  );

  const hasDirtyFields = useMemo(() => {
    if (isOrderDirty) return true;
    for (const key of GAMEDAY_THRESHOLDS_NUMERIC_KEYS) {
      const currentParsed = Number(draft[key]);
      const saved = savedConfig[key];
      if (Number.isNaN(currentParsed) || Math.abs(currentParsed - saved) > 0.001) {
        return true;
      }
    }
    return false;
  }, [draft, savedConfig, isOrderDirty]);

  const handleFieldChange = (
    key: GamedayThresholdsNumericKey,
    value: string
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setFeedback(null);
  };

  const handleStep = (key: GamedayThresholdsNumericKey, delta: number) => {
    const bound = GAMEDAY_THRESHOLDS_BOUNDS[key];
    const current = Number(draft[key]) || defaults[key];
    const nextVal = Math.min(
      bound.max,
      Math.max(bound.min, Math.round((current + delta) * 10) / 10)
    );
    handleFieldChange(key, String(nextVal));
  };

  const handleMoveCategory = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= categoryOrder.length) return;
    setCategoryOrder((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
    setFeedback(null);
  };

  const handleRestoreDefaultOrder = () => {
    setCategoryOrder(
      normalizeExplosionCategoryOrder(defaults.explosionCategoryOrder)
    );
    setFeedback(null);
  };

  const handleSave = async () => {
    if (fieldValidation.hasErrors) {
      setFeedback({
        kind: 'error',
        text: 'Corrige los valores fuera de rango antes de guardar.',
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    const res = await updateAdminGamedayThresholds({
      ...fieldValidation.parsedValues,
      explosionCategoryOrder: normalizeExplosionCategoryOrder(categoryOrder),
    });
    setSaving(false);

    if (res.unauthorized && onLockSession) {
      onLockSession();
      return;
    }

    if (res.ok && res.config) {
      const nextOrder = normalizeExplosionCategoryOrder(
        res.config.explosionCategoryOrder
      );
      setSavedConfig({ ...res.config, explosionCategoryOrder: nextOrder });
      setDraft(valuesToDraft(res.config));
      setCategoryOrder(nextOrder);
      setFeedback({
        kind: 'success',
        text: 'Criterios y jerarquía de prioridades actualizados. Se aplicarán de inmediato en 03A Explosiones y 03B Batacazos.',
      });
    } else {
      setFeedback({
        kind: 'error',
        text: res.error || 'Error al guardar los criterios en el servidor.',
      });
    }
  };

  const handleResetDefaults = async () => {
    setResetting(true);
    setFeedback(null);
    const res = await resetAdminGamedayThresholdsDefaults();
    setResetting(false);

    if (res.unauthorized && onLockSession) {
      onLockSession();
      return;
    }

    if (res.ok && res.config) {
      const nextOrder = normalizeExplosionCategoryOrder(
        res.config.explosionCategoryOrder
      );
      setSavedConfig({ ...res.config, explosionCategoryOrder: nextOrder });
      setDraft(valuesToDraft(res.config));
      setCategoryOrder(nextOrder);
      setFeedback({
        kind: 'success',
        text: 'Criterios y jerarquía restablecidos a los valores recomendados de RadarNBA.',
      });
    } else {
      setFeedback({
        kind: 'error',
        text: res.error || 'Error al restaurar los criterios recomendados.',
      });
    }
  };

  const keys03A = GAMEDAY_THRESHOLDS_NUMERIC_KEYS.filter(
    (k) => GAMEDAY_THRESHOLDS_BOUNDS[k].group === '03A'
  );

  const keys03B = GAMEDAY_THRESHOLDS_NUMERIC_KEYS.filter(
    (k) => GAMEDAY_THRESHOLDS_BOUNDS[k].group === '03B'
  );

  const getThresholdHitCount = (key: GamedayThresholdsNumericKey): number | undefined => {
    if (!previewCounts) return undefined;
    const cA = previewCounts.counts03A;
    const cB = previewCounts.counts03B;
    switch (key) {
      case 'explosionShootingTsDiff': return cA.shooting;
      case 'explosion3pMinMade':
      case 'explosion3pDelta': return cA.threes;
      case 'explosionRebMinTotal':
      case 'explosionRebDelta': return cA.rebounds;
      case 'explosionAstMinTotal':
      case 'explosionAstDelta': return cA.assists;
      case 'explosionStocksMinTotal':
      case 'explosionStocksDelta': return cA.stocks;
      case 'explosionScoringPtsDelta':
      case 'explosionZScoreThreshold': return cA.scoring;
      case 'slumpScoringDropPts': return cB.scoring_drop;
      case 'slumpShootingMaxTsPct':
      case 'slumpShootingTsDrop': return cB.shooting_slump;
      case 'slumpFoulsTroubleCount':
      case 'slumpFoulsMinutesCut': return cB.foul_trouble;
      case 'slumpTurnoversCount':
      case 'slumpTurnoversDelta': return cB.turnovers;
      case 'slump3pSpecialistAvg':
      case 'slump3pDropDelta': return cB.threes_disaster;
      case 'slumpAstFacilitatorAvg':
      case 'slumpAstDropDelta': return cB.ast_blackout;
      case 'slumpRebInteriorAvg':
      case 'slumpRebDropDelta': return cB.reb_blackout;
      case 'slumpMinutesCutDelta': return cB.minutes_cut;
      default: return undefined;
    }
  };

  const renderThresholdControl = (key: GamedayThresholdsNumericKey) => {
    const bound = GAMEDAY_THRESHOLDS_BOUNDS[key];
    const error = fieldValidation.errors[key];
    const rawVal = draft[key] ?? '';
    const numVal = Number(rawVal);
    const isDefault =
      !Number.isNaN(numVal) && Math.abs(numVal - defaults[key]) < 0.001;
    const isDirty =
      !Number.isNaN(numVal) && Math.abs(numVal - savedConfig[key]) > 0.001;
    const hitCount = getThresholdHitCount(key);

    return (
      <div
        key={key}
        className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3.5 space-y-2 hover:border-slate-700 transition-colors"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h4 className="text-xs font-semibold text-slate-100 flex items-center gap-1.5 flex-wrap">
              <span>{bound.label}</span>
              {isDirty && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-orange-500/15 text-orange-400 border border-orange-500/30">
                  Modificado
                </span>
              )}
            </h4>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
              {bound.description}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {typeof hitCount === 'number' && (
              <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-800 text-slate-300 border border-slate-700 font-mono" title="Detecciones estimadas con este umbral">
                {hitCount} det.
              </span>
            )}
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              Base: {defaults[key]} {bound.unit}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => handleStep(key, -bound.step)}
            className="w-8 h-8 rounded-lg bg-[#131C2E] hover:bg-[#1E293B] text-slate-300 hover:text-white border border-[#1E293B] flex items-center justify-center transition-colors shrink-0 disabled:opacity-40"
            disabled={!Number.isNaN(numVal) && numVal <= bound.min}
            title="Reducir umbral"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>

          <div className="relative flex-1">
            <input
              type="text"
              value={rawVal}
              onChange={(e) => handleFieldChange(key, e.target.value)}
              className={`w-full px-3 py-1.5 bg-[#131C2E] border rounded-lg text-xs font-mono font-semibold text-slate-100 text-center focus:outline-none focus:ring-1 transition-all ${
                error
                  ? 'border-rose-500/80 focus:ring-rose-500 text-rose-300'
                  : isDirty
                  ? 'border-orange-500/80 focus:ring-orange-500'
                  : 'border-[#1E293B] focus:border-slate-600 focus:ring-slate-500'
              }`}
            />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-400 pointer-events-none">
              {bound.unit}
            </span>
          </div>

          <button
            type="button"
            onClick={() => handleStep(key, bound.step)}
            className="w-8 h-8 rounded-lg bg-[#131C2E] hover:bg-[#1E293B] text-slate-300 hover:text-white border border-[#1E293B] flex items-center justify-center transition-colors shrink-0 disabled:opacity-40"
            disabled={!Number.isNaN(numVal) && numVal >= bound.max}
            title="Aumentar umbral"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          {!isDefault && (
            <button
              type="button"
              onClick={() => handleFieldChange(key, String(defaults[key]))}
              className="px-2 py-1.5 text-[10px] font-mono text-slate-400 hover:text-orange-300 hover:bg-[#131C2E] rounded border border-[#1E293B] transition-colors whitespace-nowrap shrink-0"
              title="Restablecer este campo al valor recomendado"
            >
              Restaurar
            </button>
          )}
        </div>

        {error && (
          <p className="text-[11px] font-mono text-rose-400 flex items-center gap-1">
            <AlertCircle className="w-3 h-3 shrink-0" />
            <span>{error}</span>
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* BLOCK 1: Orden y Visibilidad de Bloques en Analizador de Jornadas */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden shadow-xl">
        <div className="p-4 sm:px-5 sm:py-4 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2">
              <LayoutList className="w-4 h-4 text-orange-400 shrink-0" />
              <h2 className="text-sm sm:text-base font-bold text-slate-100 truncate">
                Orden y Visibilidad de Bloques en Analizador de Jornadas
              </h2>
            </div>
            <p className="text-xs text-slate-400">
              Reorganiza el orden vertical de los 6 bloques principales u oculta los que no necesites ver en pantalla ({visibleCount}/6 visibles).
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              disabled={layoutResetting || layoutLoading || isLayoutDefault}
              onClick={() => void handleResetLayoutDefaults()}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0B1120] hover:bg-[#182338] disabled:opacity-50 text-slate-300 hover:text-white border border-[#1E293B] rounded-lg transition-colors whitespace-nowrap"
            >
              <RotateCcw
                className={`w-3.5 h-3.5 text-slate-400 ${
                  layoutResetting ? 'animate-spin' : ''
                }`}
              />
              <span>Orden por defecto</span>
            </button>

            <button
              type="button"
              disabled={layoutSaving || layoutLoading || !isLayoutDirty}
              onClick={() => void handleSaveLayout()}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-orange-500 hover:bg-orange-400 text-slate-950 disabled:opacity-50 disabled:hover:bg-orange-500 rounded-lg shadow-sm transition-colors whitespace-nowrap"
            >
              {layoutSaving ? (
                <RotateCcw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{layoutSaving ? 'Guardando...' : 'Guardar disposición'}</span>
            </button>
          </div>
        </div>

        {layoutFeedback && (
          <div
            className={`px-4 py-2.5 text-xs flex items-center justify-between gap-2 border-b border-[#1E293B] ${
              layoutFeedback.kind === 'success'
                ? 'bg-emerald-500/10 text-emerald-300'
                : 'bg-rose-500/10 text-rose-300'
            }`}
          >
            <div className="flex items-center gap-2">
              {layoutFeedback.kind === 'success' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              )}
              <span>{layoutFeedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setLayoutFeedback(null)}
              className="text-slate-400 hover:text-white text-xs font-mono"
            >
              ✕
            </button>
          </div>
        )}

        <div className="p-4 sm:p-5 space-y-3">
          {layoutLoading ? (
            <div className="space-y-2">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-14 bg-[#0B1120] rounded-lg animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="divide-y divide-[#1E293B] border border-[#1E293B] rounded-lg bg-[#0B1120] overflow-hidden">
              {(() => {
                let numberedRank = 0;
                return layoutDraft.sectionOrder.map((sectionId, idx) => {
                  const meta = GAMEDAY_SECTION_META[sectionId];
                  const isHidden = hiddenSet.has(sectionId);
                  const canHide = isHidden || visibleCount > 1;
                  if (!isHidden && meta.supportsNumbering) {
                    numberedRank += 1;
                  }
                  const dynamicPrefix =
                    !isHidden && meta.supportsNumbering
                      ? `0${numberedRank}. `
                      : '';

                  return (
                    <div
                      key={sectionId}
                      className={`px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                        isHidden
                          ? 'bg-[#0B1120]/60 opacity-65'
                          : 'hover:bg-[#131C2E]/70'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-7 h-7 rounded-md bg-[#131C2E] border border-[#1E293B] font-mono tabular-nums text-xs font-bold text-orange-400 flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs sm:text-sm font-semibold text-slate-100">
                              {dynamicPrefix}
                              {meta.label}
                            </span>
                            {isHidden && (
                              <span className="text-[11px] font-mono text-rose-400">
                                · Oculto
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                            {meta.shortDesc}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleLayoutSectionVisibility(sectionId)}
                          disabled={!canHide}
                          title={
                            isHidden
                              ? 'Mostrar bloque en Analizador'
                              : canHide
                              ? 'Ocultar bloque en Analizador'
                              : 'Debe permanecer al menos un bloque visible'
                          }
                          className={`min-h-[32px] px-2.5 py-1 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-35 ${
                            isHidden
                              ? 'bg-[#131C2E] border-[#1E293B] text-slate-300 hover:border-emerald-500/40 hover:text-emerald-300'
                              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/15'
                          }`}
                        >
                          {isHidden ? (
                            <>
                              <EyeOff className="w-3.5 h-3.5 shrink-0" />
                              <span className="hidden sm:inline">Oculto</span>
                            </>
                          ) : (
                            <>
                              <Eye className="w-3.5 h-3.5 shrink-0" />
                              <span className="hidden sm:inline">Visible</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleMoveLayoutSection(idx, -1)}
                          disabled={idx === 0}
                          aria-label={`Subir ${meta.label}`}
                          title="Subir bloque"
                          className="w-8 h-8 rounded-md bg-[#131C2E] hover:bg-[#1E293B] disabled:opacity-30 text-slate-300 hover:text-white border border-[#1E293B] flex items-center justify-center transition-colors shrink-0"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleMoveLayoutSection(idx, 1)}
                          disabled={idx === layoutDraft.sectionOrder.length - 1}
                          aria-label={`Bajar ${meta.label}`}
                          title="Bajar bloque"
                          className="w-8 h-8 rounded-md bg-[#131C2E] hover:bg-[#1E293B] disabled:opacity-30 text-slate-300 hover:text-white border border-[#1E293B] flex items-center justify-center transition-colors shrink-0"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span>
              El selector de fecha y la tira de 7 días permanecen fijos en la parte superior para facilitar la navegación.
            </span>
            {isLayoutDirty && (
              <span className="font-mono text-orange-400 font-semibold">
                ● Cambios de disposición sin guardar
              </span>
            )}
          </div>
        </div>
      </section>

      {/* BLOCK 2: Criterios Analíticos de Detección */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden shadow-xl">
        {/* Top Header Bar */}
        <div className="p-4 sm:px-5 sm:py-4 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
              <h2 className="text-sm sm:text-base font-bold text-slate-100 truncate">
                Criterios Analíticos de Detección: Explosiones y Batacazos
              </h2>
            </div>
            <p className="text-xs text-slate-400">
              Configura la jerarquía inteligente multi-métrica y los umbrales mínimos para la tabla de Rendimiento y Rotación (7 categorías de Explosiones y 8 arquetipos de Batacazos).
            </p>
          </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={resetting || loading}
            onClick={() => void handleResetDefaults()}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0B1120] hover:bg-[#182338] disabled:opacity-50 text-slate-300 hover:text-white border border-[#1E293B] rounded-lg transition-colors whitespace-nowrap"
            title="Volver a los valores analíticos por defecto"
          >
            <RotateCcw
              className={`w-3.5 h-3.5 text-slate-400 ${
                resetting ? 'animate-spin' : ''
              }`}
            />
            <span>Valores recomendados</span>
          </button>

          <button
            type="button"
            disabled={saving || loading || !hasDirtyFields || fieldValidation.hasErrors}
            onClick={() => void handleSave()}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 disabled:opacity-50 disabled:hover:bg-emerald-500 rounded-lg shadow-sm transition-colors whitespace-nowrap"
          >
            {saving ? (
              <RotateCcw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>{saving ? 'Guardando...' : 'Guardar criterios'}</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`px-4 py-2.5 text-xs flex items-center justify-between gap-2 border-b border-[#1E293B] ${
            feedback.kind === 'success'
              ? 'bg-emerald-500/10 text-emerald-300'
              : 'bg-rose-500/10 text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.kind === 'success' ? (
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-white text-xs font-mono"
          >
            ✕
          </button>
        </div>
      )}

      {/* Filter Switcher by Section */}
      <div className="px-4 py-3 bg-[#0B1120]/40 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 bg-[#0B1120] border border-[#1E293B] p-1 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveGroup('all')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
              activeGroup === 'all'
                ? 'bg-slate-700 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Todos ({GAMEDAY_THRESHOLDS_NUMERIC_KEYS.length} umbrales + jerarquía)
          </button>
          <button
            type="button"
            onClick={() => setActiveGroup('03A')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
              activeGroup === '03A'
                ? 'bg-emerald-500 text-slate-950 shadow-sm'
                : 'text-slate-400 hover:text-emerald-400'
            }`}
          >
            <TrendingUp className="w-3 h-3" />
            <span>03A. Explosiones (▲)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveGroup('03B')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
              activeGroup === '03B'
                ? 'bg-rose-500 text-slate-950 shadow-sm'
                : 'text-slate-400 hover:text-rose-400'
            }`}
          >
            <TrendingDown className="w-3 h-3" />
            <span>03B. Batacazos (▼)</span>
          </button>
        </div>

        <div className="text-xs text-slate-400 font-mono tabular-nums">
          {hasDirtyFields ? (
            <span className="text-orange-400 font-semibold">
              ● Tienes cambios pendientes de guardar
            </span>
          ) : (
            <span className="text-slate-400">
              Sincronizado con el motor analítico
            </span>
          )}
        </div>
      </div>

      {/* Live Simulation Summary Strip */}
      <div className="px-4 py-2.5 bg-[#0B1120]/80 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-slate-300">
          <Sparkles className="w-3.5 h-3.5 text-orange-400 shrink-0" />
          <span>Simulación en vivo (Temporada 2026-27):</span>
          {loadingPreview ? (
            <span className="text-slate-400 font-mono text-[11px]">Calculando...</span>
          ) : previewCounts ? (
            <span className="font-mono font-bold text-white tabular-nums">
              03A Explosiones: <strong className="text-emerald-400">{previewCounts.total03A}</strong> · 03B Batacazos: <strong className="text-rose-400">{previewCounts.total03B}</strong> (Total: <strong className="text-orange-400">{previewCounts.totalCombined}</strong> alertas)
            </span>
          ) : (
            <span className="text-slate-400 font-mono text-[11px]">Listo</span>
          )}
        </div>
        {previewError && (
          <span className="text-[11px] text-amber-400">Error simulación: {previewError}</span>
        )}
      </div>

      {/* Content Area */}
      {loading ? (
        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-28 bg-[#0B1120] rounded-lg animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="p-4 sm:p-5 space-y-6">
          {/* Section 03A: Explosiones */}
          {(activeGroup === 'all' || activeGroup === '03A') && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] pb-2">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <h3 className="text-xs sm:text-sm font-bold text-slate-100 uppercase tracking-wider">
                    03A. Noches de Explosión vs Media 2026-27 (▲) — 7 Categorías Inteligentes
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-emerald-400">
                  Evaluación multi-métrica · Minutos en Rendimiento y Rotación
                </span>
              </div>

              {/* Priority Hierarchy Reorder Block */}
              <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <ArrowUpDown className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <h4 className="text-xs sm:text-sm font-semibold text-slate-100">
                        Jerarquía de prioridad para la etiqueta principal
                      </h4>
                      {isOrderDirty && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-orange-500/15 text-orange-400 border border-orange-500/30">
                          Orden modificado
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Cuando un jugador explota en varias métricas a la vez, la tarjeta destacará la de mayor prioridad en esta lista y mostrará el resto en el bloque «También destacó en».
                    </p>
                  </div>
                  {!isOrderDefault && (
                    <button
                      type="button"
                      onClick={handleRestoreDefaultOrder}
                      className="px-2.5 py-1 text-[11px] font-mono text-slate-300 hover:text-orange-300 bg-[#131C2E] hover:bg-[#182338] rounded-md border border-[#1E293B] transition-colors shrink-0"
                    >
                      Restaurar orden
                    </button>
                  )}
                </div>

                <div className="divide-y divide-[#1E293B] border border-[#1E293B] rounded-lg bg-[#131C2E]/60 overflow-hidden">
                  {categoryOrder.map((catId, index) => {
                    const meta = EXPLOSION_CATEGORY_META[catId];
                    const isCareerHigh = catId === 'career_high';
                    return (
                      <div
                        key={catId}
                        className="px-3 py-2 flex items-center justify-between gap-3 hover:bg-[#182338]/70 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-md font-mono text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                              index === 0
                                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                : 'bg-[#0B1120] text-slate-300 border border-[#1E293B]'
                            }`}
                          >
                            #{index + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {isCareerHigh && (
                                <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              )}
                              <span className="text-xs font-semibold text-slate-100">
                                {meta.label}
                              </span>
                              {isCareerHigh && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-500/10 text-amber-300 border border-amber-500/30">
                                  Umbrales unificados con Alertas de Jornada
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                              {meta.description}
                              {isCareerHigh && onOpenNotificationsConfig && (
                                <>
                                  {' '}
                                  <button
                                    type="button"
                                    onClick={onOpenNotificationsConfig}
                                    className="text-orange-400 hover:text-orange-300 underline underline-offset-2 font-medium"
                                  >
                                    Ajustar baremos de Career High en Alertas de Jornada →
                                  </button>
                                </>
                              )}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleMoveCategory(index, -1)}
                            disabled={index === 0}
                            className="w-7 h-7 rounded-md bg-[#0B1120] hover:bg-[#1E293B] disabled:opacity-30 text-slate-300 hover:text-white border border-[#1E293B] flex items-center justify-center transition-colors"
                            title="Subir prioridad"
                            aria-label={`Subir prioridad de ${meta.label}`}
                          >
                            <ChevronUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveCategory(index, 1)}
                            disabled={index === categoryOrder.length - 1}
                            className="w-7 h-7 rounded-md bg-[#0B1120] hover:bg-[#1E293B] disabled:opacity-30 text-slate-300 hover:text-white border border-[#1E293B] flex items-center justify-center transition-colors"
                            title="Bajar prioridad"
                            aria-label={`Bajar prioridad de ${meta.label}`}
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-start gap-2 text-[11px] text-slate-400 bg-[#131C2E]/50 border border-[#1E293B]/80 rounded-md px-3 py-2">
                  <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>
                    La antigua categoría «Expansión de minutos y rol» se evalúa en su propio filtro dentro de{' '}
                    <strong className="text-slate-200 font-medium">
                      Rendimiento y Rotación vs Media 25 PJ
                    </strong>
                    .
                  </span>
                </div>
              </div>

              {/* Numeric Thresholds for 03A */}
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {keys03A.map(renderThresholdControl)}
              </div>
            </div>
          )}

          {/* Section 03B: Batacazos */}
          {(activeGroup === 'all' || activeGroup === '03B') && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-[#1E293B] pb-2">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-rose-400" />
                  <h3 className="text-xs sm:text-sm font-bold text-slate-100 uppercase tracking-wider">
                    Batacazos de Titulares vs Media 2026-27 (▼) — Los 8 Arquetipos y Filtro de Titular
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-rose-400">
                  8 etiquetas activas
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {keys03B.map(renderThresholdControl)}
              </div>
            </div>
          )}
        </div>
      )}
      </section>
    </div>
  );
}
