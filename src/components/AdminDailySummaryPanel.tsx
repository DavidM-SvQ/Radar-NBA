import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Check,
  Flame,
  HeartPulse,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  Loader2,
  Newspaper,
  RotateCcw,
  Save,
  Shield,
} from 'lucide-react';
import { WINDOW_SIZE_PRESETS, type WindowSize } from '../types/nba';
import type {
  DeviationsReferenceMode,
  HomeDirectionFilter,
} from '../utils/dailySummaryAnalytics';
import {
  DAILY_SUMMARY_CONFIG_BOUNDS,
  DEFAULT_DAILY_SUMMARY_CONFIG_VALUES,
  DEFAULT_HOME_KPI_ORDER,
  HOME_KPI_CATALOG,
  normalizeHomeKpiOrder,
  type DailySummaryConfig,
  type DailySummaryConfigValues,
  type DailySummaryEntityScope,
  type HomeKpiId,
} from '../utils/dailySummaryConfig';
import {
  fetchAdminDailySummaryConfig,
  resetAdminDailySummaryConfigDefaults,
  updateAdminDailySummaryConfig,
} from '../utils/adminAuthClient';

interface AdminDailySummaryPanelProps {
  currentConfig: DailySummaryConfig;
  onConfigSaved: (saved: DailySummaryConfig) => void;
  onLockSession: () => void;
}

const HOME_KPI_BY_ID = new Map(HOME_KPI_CATALOG.map((item) => [item.id, item]));

function toValues(cfg: DailySummaryConfig): DailySummaryConfigValues {
  return {
    defaultHomeLayout: cfg.defaultHomeLayout === 'tabs' ? 'tabs' : 'stacked',
    allowUserHomeLayoutSwitch: cfg.allowUserHomeLayoutSwitch !== false,
    defaultDeviationsMode: cfg.defaultDeviationsMode,
    defaultEntityScope: cfg.defaultEntityScope,
    defaultWindowSize: cfg.defaultWindowSize,
    defaultDirection: cfg.defaultDirection,
    deviationsLimit: cfg.deviationsLimit,
    streaksLimit: cfg.streaksLimit,
    teamsPerColumn: cfg.teamsPerColumn,
    injuriesPerColumn: cfg.injuriesPerColumn,
    showNewsBlock: cfg.showNewsBlock,
    newsLimit: cfg.newsLimit,
    newsWindowHours: cfg.newsWindowHours,
    kpiOrder: normalizeHomeKpiOrder(cfg.kpiOrder),
  };
}

export const AdminDailySummaryPanel: React.FC<AdminDailySummaryPanelProps> = ({
  currentConfig,
  onConfigSaved,
  onLockSession,
}) => {
  const [savedValues, setSavedValues] = useState<DailySummaryConfigValues>(() =>
    toValues(currentConfig)
  );
  const [draft, setDraft] = useState<DailySummaryConfigValues>(() =>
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
    fetchAdminDailySummaryConfig()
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
      draft.defaultHomeLayout !== savedValues.defaultHomeLayout ||
      draft.allowUserHomeLayoutSwitch !== savedValues.allowUserHomeLayoutSwitch ||
      draft.defaultDeviationsMode !== savedValues.defaultDeviationsMode ||
      draft.defaultEntityScope !== savedValues.defaultEntityScope ||
      draft.defaultWindowSize !== savedValues.defaultWindowSize ||
      draft.defaultDirection !== savedValues.defaultDirection ||
      draft.deviationsLimit !== savedValues.deviationsLimit ||
      draft.streaksLimit !== savedValues.streaksLimit ||
      draft.teamsPerColumn !== savedValues.teamsPerColumn ||
      draft.injuriesPerColumn !== savedValues.injuriesPerColumn ||
      draft.showNewsBlock !== savedValues.showNewsBlock ||
      draft.newsLimit !== savedValues.newsLimit ||
      draft.newsWindowHours !== savedValues.newsWindowHours ||
      draft.kpiOrder.join('|') !== savedValues.kpiOrder.join('|')
    );
  }, [draft, savedValues]);

  const updateField = <K extends keyof DailySummaryConfigValues>(
    key: K,
    value: DailySummaryConfigValues[K]
  ) => {
    setFeedback(null);
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const moveKpiSlot = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= draft.kpiOrder.length ||
      toIndex >= draft.kpiOrder.length
    ) {
      return;
    }
    setFeedback(null);
    setDraft((prev) => {
      const next = [...prev.kpiOrder];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return { ...prev, kpiOrder: next };
    });
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setFeedback(null);
    const res = await updateAdminDailySummaryConfig(draft);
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
        text: 'Configuración de Resumen del Día guardada y aplicada globalmente.',
      });
    } else {
      setFeedback({
        kind: 'error',
        text:
          res.error || 'No se pudo guardar la configuración de Resumen del Día.',
      });
    }
  };

  const handleReset = async () => {
    if (resetting) return;
    setResetting(true);
    setFeedback(null);
    const res = await resetAdminDailySummaryConfigDefaults();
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
        text: 'Valores por defecto de Resumen del Día restablecidos.',
      });
    } else {
      setFeedback({
        kind: 'error',
        text: res.error || 'No se pudieron restablecer los valores por defecto.',
      });
    }
  };

  const renderNumberControl = (
    label: string,
    hint: string,
    icon: React.ReactNode,
    value: number,
    min: number,
    max: number,
    presets: number[],
    onChange: (val: number) => void
  ) => (
    <div className="p-4 bg-[#0B1120]/70 border border-[#1E293B] rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="min-w-0 space-y-0.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
          {icon}
          <span>{label}</span>
        </div>
        <p className="text-[11px] text-slate-400">{hint}</p>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        {presets.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onChange(p)}
            className={`min-h-[30px] px-2.5 py-1 text-xs font-mono tabular-nums rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              value === p
                ? 'bg-orange-500 border-orange-500 text-slate-950 font-semibold'
                : 'bg-[#131C2E] border-[#1E293B] text-slate-300 hover:text-white hover:bg-[#182338]'
            }`}
          >
            {p}
          </button>
        ))}
        <input
          type="number"
          min={min}
          max={max}
          value={value}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (!Number.isFinite(parsed)) return;
            onChange(Math.min(max, Math.max(min, Math.round(parsed))));
          }}
          aria-label={label}
          className="w-16 min-h-[30px] px-2 py-1 text-xs font-mono tabular-nums text-center bg-[#131C2E] border border-[#1E293B] rounded-md text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
        />
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Header & Action Bar */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <LayoutDashboard className="w-5 h-5 text-orange-400 shrink-0" />
            <h3 className="text-base sm:text-lg font-bold text-slate-100">
              Configuración de Resumen del Día
            </h3>
            {loading && (
              <Loader2 className="w-4 h-4 text-orange-400 animate-spin shrink-0" />
            )}
          </div>
          <p className="text-xs text-slate-400 max-w-2xl">
            Define los selectores por defecto del Bloque 01 (referencia, entidades, ventana de partidos y dirección) y la cantidad de registros visibles en cada bloque del Resumen del Día.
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

      {/* Card 00: Formato de Portada (Vista Completa vs Por Pestañas) */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2 pb-2 border-b border-[#1E293B]">
          <span className="font-mono text-xs font-semibold text-orange-400">
            00.
          </span>
          <LayoutDashboard className="w-4 h-4 text-orange-400 shrink-0" />
          <h4 className="text-sm font-semibold text-slate-100">
            Tipo de Portada (Resumen del Día) y Preferencia de Usuario
          </h4>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => updateField('defaultHomeLayout', 'stacked')}
            className={`p-4 rounded-lg border text-left transition-all space-y-1.5 ${
              draft.defaultHomeLayout === 'stacked'
                ? 'bg-orange-500/12 border-orange-500/60 ring-1 ring-orange-500/30'
                : 'bg-[#0B1120]/70 border-[#1E293B] hover:border-slate-600'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-100">
                <Layers className="w-4 h-4 text-orange-400 shrink-0" />
                <span>Vista completa (Clásica)</span>
              </span>
              {draft.defaultHomeLayout === 'stacked' && (
                <span className="px-2 py-0.5 rounded bg-orange-500 text-slate-950 text-[10px] font-bold uppercase tracking-wider">
                  Preferente
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Portada clásica con los 8 KPIs visibles arriba y todos los bloques seguidos (Noticias, Desviaciones, Rachas, Extremos, Equipos y Lesiones) para lectura continua.
            </p>
          </button>

          <button
            type="button"
            onClick={() => updateField('defaultHomeLayout', 'tabs')}
            className={`p-4 rounded-lg border text-left transition-all space-y-1.5 ${
              draft.defaultHomeLayout === 'tabs'
                ? 'bg-orange-500/12 border-orange-500/60 ring-1 ring-orange-500/30'
                : 'bg-[#0B1120]/70 border-[#1E293B] hover:border-slate-600'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-100">
                <LayoutGrid className="w-4 h-4 text-sky-400 shrink-0" />
                <span>Por pestañas (Modular)</span>
              </span>
              {draft.defaultHomeLayout === 'tabs' && (
                <span className="px-2 py-0.5 rounded bg-orange-500 text-slate-950 text-[10px] font-bold uppercase tracking-wider">
                  Preferente
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Portada modular con accesos directos matutinos, KPIs compactos en móvil y pestañas independientes por bloque para evitar scroll largo.
            </p>
          </button>
        </div>

        <div className="p-3.5 bg-[#0B1120]/70 border border-[#1E293B] rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="text-xs font-semibold text-slate-100">
              Permitir que cada usuario elija su tipo de portada
            </div>
            <p className="text-[11px] text-slate-400">
              Si está activo, cada visitante puede alternar entre Vista completa y Por pestañas desde el menú «Vista» o en la propia portada (guardado en su navegador). Si se desactiva, se aplica siempre la portada preferente elegida arriba.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={draft.allowUserHomeLayoutSwitch}
            onClick={() =>
              updateField(
                'allowUserHomeLayoutSwitch',
                !draft.allowUserHomeLayoutSwitch
              )
            }
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
              draft.allowUserHomeLayoutSwitch
                ? 'bg-orange-500 border-orange-400'
                : 'bg-[#131C2E] border-slate-600'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                draft.allowUserHomeLayoutSwitch ? 'translate-x-5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Card 1: Block 01 Default Selectors */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2 pb-2 border-b border-[#1E293B]">
          <span className="font-mono text-xs font-semibold text-orange-400">
            01.
          </span>
          <Activity className="w-4 h-4 text-orange-400 shrink-0" />
          <h4 className="text-sm font-semibold text-slate-100">
            Selectores por defecto · Desviaciones Positivas y Negativas
          </h4>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Default Reference Mode */}
          <div className="p-4 bg-[#0B1120]/70 border border-[#1E293B] rounded-lg space-y-2.5">
            <div>
              <div className="text-xs font-semibold text-slate-100">
                Referencia de comparación inicial
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Elige si el Bloque 01 abre en Estado de Forma, frente a su media habitual o frente a la media NBA.
              </p>
            </div>
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg">
              {(
                [
                  {
                    id: 'form',
                    label: 'Estado de Forma',
                    icon: Flame,
                  },
                  {
                    id: 'vs_self',
                    label: 'Vs su Media Habitual',
                    icon: Activity,
                  },
                  {
                    id: 'vs_nba',
                    label: 'Vs Media NBA',
                    icon: BarChart3,
                  },
                ] as Array<{
                  id: DeviationsReferenceMode;
                  label: string;
                  icon: typeof Activity;
                }>
              ).map((opt) => {
                const Icon = opt.icon;
                const active = draft.defaultDeviationsMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateField('defaultDeviationsMode', opt.id)}
                    className={`min-h-[30px] inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-orange-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Default Entity Scope */}
          <div className="p-4 bg-[#0B1120]/70 border border-[#1E293B] rounded-lg space-y-2.5">
            <div>
              <div className="text-xs font-semibold text-slate-100">
                Entidades por defecto (Vs su Media Habitual)
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Define si se muestran jugadores y equipos juntos, solo jugadores o solo equipos.
              </p>
            </div>
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg">
              {(
                [
                  { id: 'all', label: 'Incluir Equipos' },
                  { id: 'player', label: 'Solo Jugadores' },
                  { id: 'team', label: 'Solo Equipos' },
                ] as Array<{ id: DailySummaryEntityScope; label: string }>
              ).map((opt) => {
                const active = draft.defaultEntityScope === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateField('defaultEntityScope', opt.id)}
                    className={`min-h-[30px] px-3 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-orange-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Default Window Size */}
          <div className="p-4 bg-[#0B1120]/70 border border-[#1E293B] rounded-lg space-y-2.5">
            <div>
              <div className="text-xs font-semibold text-slate-100">
                Ventana de partidos por defecto
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Tramo reciente inicial aplicado al abrir Resumen del Día (presets o personalizado 1–82 PJ).
              </p>
            </div>
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg">
              {(WINDOW_SIZE_PRESETS as readonly number[]).map((w) => {
                const active = draft.defaultWindowSize === w;
                return (
                  <button
                    key={w}
                    type="button"
                    onClick={() => updateField('defaultWindowSize', w as WindowSize)}
                    className={`min-h-[30px] px-2.5 py-1 text-xs font-mono tabular-nums rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-orange-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                    }`}
                  >
                    {w} PJ
                  </button>
                );
              })}
              <div className="inline-flex items-center gap-1 pl-1.5 border-l border-[#1E293B]">
                <span className="text-[11px] text-slate-400">Pers.</span>
                <input
                  type="number"
                  min={1}
                  max={82}
                  value={draft.defaultWindowSize}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    if (!Number.isFinite(parsed)) return;
                    updateField(
                      'defaultWindowSize',
                      Math.min(82, Math.max(1, Math.round(parsed))) as WindowSize
                    );
                  }}
                  aria-label="Ventana de partidos por defecto personalizada"
                  className="w-14 min-h-[28px] px-1.5 py-0.5 text-xs font-mono tabular-nums text-center bg-[#0B1120] border border-[#1E293B] rounded-md text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                />
              </div>
            </div>
          </div>

          {/* Default Direction */}
          <div className="p-4 bg-[#0B1120]/70 border border-[#1E293B] rounded-lg space-y-2.5">
            <div>
              <div className="text-xs font-semibold text-slate-100">
                Orientación por defecto (+ y −)
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Muestra por defecto un equilibrio de subidas y bajones, o filtra a un único sentido.
              </p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg">
              {(
                [
                  { id: 'balanced', label: '+ y − (Equilibrio)', activeCls: 'bg-orange-500 text-slate-950' },
                  { id: 'positive', label: '▲ Positivas', activeCls: 'bg-emerald-500 text-slate-950' },
                  { id: 'negative', label: '▼ Negativas', activeCls: 'bg-rose-500 text-slate-950' },
                ] as Array<{
                  id: HomeDirectionFilter;
                  label: string;
                  activeCls: string;
                }>
              ).map((opt) => {
                const active = draft.defaultDirection === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateField('defaultDirection', opt.id)}
                    className={`min-h-[30px] px-3 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? `${opt.activeCls} font-semibold`
                        : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Card 2: Row Limits per Block */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
          <h4 className="text-sm font-semibold text-slate-100">
            Número de registros visibles por bloque
          </h4>
          <span className="text-[11px] font-mono tabular-nums text-slate-400">
            Por defecto: {DEFAULT_DAILY_SUMMARY_CONFIG_VALUES.deviationsLimit} /{' '}
            {DEFAULT_DAILY_SUMMARY_CONFIG_VALUES.streaksLimit} /{' '}
            {DEFAULT_DAILY_SUMMARY_CONFIG_VALUES.teamsPerColumn}+{DEFAULT_DAILY_SUMMARY_CONFIG_VALUES.teamsPerColumn} /{' '}
            {DEFAULT_DAILY_SUMMARY_CONFIG_VALUES.injuriesPerColumn}+{DEFAULT_DAILY_SUMMARY_CONFIG_VALUES.injuriesPerColumn}
          </span>
        </div>

        <div className="space-y-3">
          {renderNumberControl(
            'Bloque 01 · Desviaciones Positivas y Negativas',
            `Total de filas mostradas en la tabla principal (rango ${DAILY_SUMMARY_CONFIG_BOUNDS.deviationsLimit.min}–${DAILY_SUMMARY_CONFIG_BOUNDS.deviationsLimit.max}).`,
            <Activity className="w-3.5 h-3.5 text-orange-400 shrink-0" />,
            draft.deviationsLimit,
            DAILY_SUMMARY_CONFIG_BOUNDS.deviationsLimit.min,
            DAILY_SUMMARY_CONFIG_BOUNDS.deviationsLimit.max,
            [8, 10, 15, 20],
            (val) => updateField('deviationsLimit', val)
          )}

          {renderNumberControl(
            'Bloque 02 · Rachas Consecutivas Activas',
            `Total de rachas mostradas en la tabla (rango ${DAILY_SUMMARY_CONFIG_BOUNDS.streaksLimit.min}–${DAILY_SUMMARY_CONFIG_BOUNDS.streaksLimit.max}).`,
            <Flame className="w-3.5 h-3.5 text-orange-400 shrink-0" />,
            draft.streaksLimit,
            DAILY_SUMMARY_CONFIG_BOUNDS.streaksLimit.min,
            DAILY_SUMMARY_CONFIG_BOUNDS.streaksLimit.max,
            [8, 10, 12, 15],
            (val) => updateField('streaksLimit', val)
          )}

          {renderNumberControl(
            'Bloque 04 · Equipos Destacados (por columna)',
            `Equipos en cada columna: Dominantes y En Bache (${draft.teamsPerColumn} y ${draft.teamsPerColumn}, rango ${DAILY_SUMMARY_CONFIG_BOUNDS.teamsPerColumn.min}–${DAILY_SUMMARY_CONFIG_BOUNDS.teamsPerColumn.max}).`,
            <Shield className="w-3.5 h-3.5 text-orange-400 shrink-0" />,
            draft.teamsPerColumn,
            DAILY_SUMMARY_CONFIG_BOUNDS.teamsPerColumn.min,
            DAILY_SUMMARY_CONFIG_BOUNDS.teamsPerColumn.max,
            [3, 5, 8, 10],
            (val) => updateField('teamsPerColumn', val)
          )}

          {renderNumberControl(
            'Bloque 05 · Parte de Lesiones e Impacto (por columna)',
            `Elementos en cada columna: Equipos condicionados y Beneficiarios (${draft.injuriesPerColumn} y ${draft.injuriesPerColumn}, rango ${DAILY_SUMMARY_CONFIG_BOUNDS.injuriesPerColumn.min}–${DAILY_SUMMARY_CONFIG_BOUNDS.injuriesPerColumn.max}).`,
            <HeartPulse className="w-3.5 h-3.5 text-rose-400 shrink-0" />,
            draft.injuriesPerColumn,
            DAILY_SUMMARY_CONFIG_BOUNDS.injuriesPerColumn.min,
            DAILY_SUMMARY_CONFIG_BOUNDS.injuriesPerColumn.max,
            [3, 5, 8, 10],
            (val) => updateField('injuriesPerColumn', val)
          )}

          {/* Bloque 00: Noticias NBA en Portada */}
          <div className="p-4 bg-[#0B1120]/70 border border-[#1E293B] rounded-lg space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                  <Newspaper className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Bloque 00 · Actualidad y Noticias NBA (zona alta de Portada)</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Muestra un resumen editorial con las noticias más relevantes justo debajo de los KPIs superiores del Resumen del Día.
                </p>
              </div>
              <button
                type="button"
                onClick={() => updateField('showNewsBlock', !draft.showNewsBlock)}
                className={`min-h-[30px] px-3 py-1 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                  draft.showNewsBlock
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                    : 'bg-[#131C2E] border-[#1E293B] text-slate-400 hover:text-white'
                }`}
              >
                {draft.showNewsBlock ? 'Visible en Portada' : 'Oculto en Portada'}
              </button>
            </div>

            {draft.showNewsBlock && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#1E293B]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-300">Noticias visibles (3–8)</span>
                  <div className="flex items-center gap-1">
                    {[3, 4, 5, 6, 8].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => updateField('newsLimit', n)}
                        className={`min-h-[28px] px-2 py-0.5 text-xs font-mono tabular-nums rounded border transition-colors ${
                          draft.newsLimit === n
                            ? 'bg-orange-500 border-orange-500 text-slate-950 font-semibold'
                            : 'bg-[#131C2E] border-[#1E293B] text-slate-300 hover:text-white'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-300">Ventana temporal (horas)</span>
                  <div className="flex items-center gap-1">
                    {[
                      { h: 24, label: '24h' },
                      { h: 48, label: '48h' },
                      { h: 72, label: '72h' },
                      { h: 168, label: '7d' },
                    ].map((opt) => (
                      <button
                        key={opt.h}
                        type="button"
                        onClick={() => updateField('newsWindowHours', opt.h)}
                        className={`min-h-[28px] px-2 py-0.5 text-xs font-mono tabular-nums rounded border transition-colors ${
                          draft.newsWindowHours === opt.h
                            ? 'bg-orange-500 border-orange-500 text-slate-950 font-semibold'
                            : 'bg-[#131C2E] border-[#1E293B] text-slate-300 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Card 3: Order of the 8 Top KPIs (2 rows of 4) */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-orange-400">
              03.
            </span>
            <LayoutGrid className="w-4 h-4 text-orange-400 shrink-0" />
            <h4 className="text-sm font-semibold text-slate-100">
              Orden de los 8 KPIs Superiores (2 filas de 4)
            </h4>
          </div>
          <button
            type="button"
            onClick={() => updateField('kpiOrder', [...DEFAULT_HOME_KPI_ORDER])}
            disabled={draft.kpiOrder.join('|') === DEFAULT_HOME_KPI_ORDER.join('|')}
            className="text-xs font-medium text-slate-300 hover:text-orange-400 disabled:opacity-40 transition-colors"
          >
            Restaurar orden inicial
          </button>
        </div>

        <p className="text-[11px] text-slate-400">
          Las posiciones 1 a 4 forman la primera fila superior en escritorio y las posiciones 5 a 8 forman la segunda fila. Usa las flechas o el selector de posición para reordenarlos.
        </p>

        <div className="bg-[#0B1120]/70 border border-[#1E293B] rounded-lg divide-y divide-[#1E293B]">
          {draft.kpiOrder.map((kpiId: HomeKpiId, idx: number) => {
            const meta = HOME_KPI_BY_ID.get(kpiId);
            if (!meta) return null;
            const rowNum = idx < 4 ? 1 : 2;
            const colNum = (idx % 4) + 1;
            return (
              <div
                key={kpiId}
                className={`p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  idx === 4 ? 'border-t-2 border-t-orange-500/30' : ''
                }`}
              >
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <div className="shrink-0 flex items-center gap-2 font-mono tabular-nums text-xs">
                    <span className="w-6 text-center font-bold text-orange-400">
                      #{idx + 1}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      F{rowNum}·C{colNum}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 truncate">
                      {meta.label}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {meta.shortDesc}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                  <select
                    value={idx + 1}
                    onChange={(e) => {
                      const nextPos = Number(e.target.value) - 1;
                      moveKpiSlot(idx, nextPos);
                    }}
                    aria-label={`Posición para ${meta.label}`}
                    className="min-h-[34px] px-2 py-1 text-xs font-mono tabular-nums bg-[#131C2E] border border-[#1E293B] rounded-md text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                  >
                    {draft.kpiOrder.map((_, optIdx) => (
                      <option key={optIdx} value={optIdx + 1}>
                        Pos. {optIdx + 1}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveKpiSlot(idx, idx - 1)}
                    aria-label={`Subir ${meta.label}`}
                    className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center bg-[#131C2E] border border-[#1E293B] hover:border-orange-500/50 text-slate-300 hover:text-white rounded-md disabled:opacity-35 transition-colors"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === draft.kpiOrder.length - 1}
                    onClick={() => moveKpiSlot(idx, idx + 1)}
                    aria-label={`Bajar ${meta.label}`}
                    className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center bg-[#131C2E] border border-[#1E293B] hover:border-orange-500/50 text-slate-300 hover:text-white rounded-md disabled:opacity-35 transition-colors"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default AdminDailySummaryPanel;
