import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Database,
  LayoutGrid,
  Plus,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  ExperienceMetricsConfig,
  InspectorDefaultKpisConfig,
  ThresholdSettings,
} from '../../types/nba';
import {
  CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG,
  fetchAdminInspectorKpiDefaults,
  fetchAdminWebFeatureFlags,
  resetAdminInspectorKpiDefaults,
  updateAdminInspectorKpiDefaults,
  updateAdminWebFeatureFlags,
} from '../../utils/adminAuthClient';
import {
  NBA_ALL_KPIS_CATALOG,
  NBA_ALL_KPIS_MAP,
  NBA_KPI_LAYERS,
  type NbaKpiLayerId,
} from '../../utils/nbaInspectorAllKpis';
import { AdminExperienceMetricsPanel } from '../AdminExperienceMetricsPanel';

interface AdminMetricsAndCardsHubPanelProps {
  currentExperienceConfig: ExperienceMetricsConfig;
  onExperienceConfigSaved: (saved: ExperienceMetricsConfig) => void;
  inspectorDefaultKpis?: InspectorDefaultKpisConfig;
  onInspectorDefaultKpisChange?: (cfg: InspectorDefaultKpisConfig) => void;
  settings?: ThresholdSettings;
  onSettingsChange?: (updater: (prev: ThresholdSettings) => ThresholdSettings) => void;
  onLockSession: () => void;
}

type MetricsHubSubTab = 'experience' | 'cards_kpis' | 'detection';

export function AdminMetricsAndCardsHubPanel({
  currentExperienceConfig,
  onExperienceConfigSaved,
  inspectorDefaultKpis,
  onInspectorDefaultKpisChange,
  settings,
  onSettingsChange,
  onLockSession,
}: AdminMetricsAndCardsHubPanelProps) {
  const [subTab, setSubTab] = useState<MetricsHubSubTab>('experience');

  // Inspector default KPIs state
  const [kpiTab, setKpiTab] = useState<'player' | 'team'>('player');
  const [kpiSearch, setKpiSearch] = useState('');
  const [kpiLayerFilter, setKpiLayerFilter] = useState<'all' | NbaKpiLayerId>('all');
  const [savingKpis, setSavingKpis] = useState(false);
  const [kpisFeedback, setKpisFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const [savedKpisConfig, setSavedKpisConfig] = useState<InspectorDefaultKpisConfig>(
    () =>
      inspectorDefaultKpis ?? {
        playerDefaultKpiKeys: [
          ...CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.playerDefaultKpiKeys,
        ],
        teamDefaultKpiKeys: [
          ...CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.teamDefaultKpiKeys,
        ],
        updatedAt: 0,
      }
  );
  const [draftPlayerKpiKeys, setDraftPlayerKpiKeys] = useState<string[]>(
    () =>
      inspectorDefaultKpis?.playerDefaultKpiKeys ?? [
        ...CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.playerDefaultKpiKeys,
      ]
  );
  const [draftTeamKpiKeys, setDraftTeamKpiKeys] = useState<string[]>(
    () =>
      inspectorDefaultKpis?.teamDefaultKpiKeys ?? [
        ...CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.teamDefaultKpiKeys,
      ]
  );

  // Statistical detection & player card sample window state
  const [savedDetection, setSavedDetection] = useState({
    defaultPlayerMatchWindow: settings?.defaultPlayerMatchWindow ?? 18,
    minZScore: settings?.minZScore ?? 1.2,
    minPctDelta: settings?.minPctDelta ?? 16,
    minMinutes: settings?.minMinutes ?? 22,
  });
  const [draftPlayerMatchWindow, setDraftPlayerMatchWindow] = useState(
    settings?.defaultPlayerMatchWindow ?? 18
  );
  const [draftMinZScore, setDraftMinZScore] = useState(settings?.minZScore ?? 1.2);
  const [draftMinPctDelta, setDraftMinPctDelta] = useState(
    settings?.minPctDelta ?? 16
  );
  const [draftMinMinutes, setDraftMinMinutes] = useState(
    settings?.minMinutes ?? 22
  );
  const [savingDetection, setSavingDetection] = useState(false);
  const [detectionFeedback, setDetectionFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadCardsAndDetection = useCallback(async () => {
    const [kpisRes, flagsRes] = await Promise.all([
      fetchAdminInspectorKpiDefaults(),
      fetchAdminWebFeatureFlags(),
    ]);
    if (kpisRes.unauthorized || flagsRes.unauthorized) {
      onLockSession();
      return;
    }
    if (kpisRes.ok && kpisRes.config) {
      setSavedKpisConfig(kpisRes.config);
      setDraftPlayerKpiKeys([...kpisRes.config.playerDefaultKpiKeys]);
      setDraftTeamKpiKeys([...kpisRes.config.teamDefaultKpiKeys]);
      onInspectorDefaultKpisChange?.(kpisRes.config);
    }
    if (flagsRes.ok && flagsRes.flags) {
      const f = flagsRes.flags;
      const nextWin =
        typeof f.defaultPlayerMatchWindow === 'number'
          ? f.defaultPlayerMatchWindow
          : settings?.defaultPlayerMatchWindow ?? 18;
      const nextZ =
        typeof f.minZScore === 'number' ? f.minZScore : settings?.minZScore ?? 1.2;
      const nextPct =
        typeof f.minPctDelta === 'number'
          ? f.minPctDelta
          : settings?.minPctDelta ?? 16;
      const nextMin =
        typeof f.minMinutes === 'number'
          ? f.minMinutes
          : settings?.minMinutes ?? 22;
      setSavedDetection({
        defaultPlayerMatchWindow: nextWin,
        minZScore: nextZ,
        minPctDelta: nextPct,
        minMinutes: nextMin,
      });
      setDraftPlayerMatchWindow(nextWin);
      setDraftMinZScore(nextZ);
      setDraftMinPctDelta(nextPct);
      setDraftMinMinutes(nextMin);
    }
  }, [onLockSession, onInspectorDefaultKpisChange, settings]);

  useEffect(() => {
    void loadCardsAndDetection();
  }, [loadCardsAndDetection]);

  const activeDraftKpiKeys =
    kpiTab === 'player' ? draftPlayerKpiKeys : draftTeamKpiKeys;
  const setActiveDraftKpiKeys = (updater: (prev: string[]) => string[]) => {
    if (kpiTab === 'player') {
      setDraftPlayerKpiKeys(updater);
    } else {
      setDraftTeamKpiKeys(updater);
    }
    setKpisFeedback(null);
  };

  const kpiLayerShortMap = useMemo(
    () =>
      Object.fromEntries(NBA_KPI_LAYERS.map((l) => [l.id, l.shortLabel])) as Record<
        NbaKpiLayerId,
        string
      >,
    []
  );

  const scopedAdminKpiCatalog = useMemo(
    () => NBA_ALL_KPIS_CATALOG.filter((k) => k.scope === 'both' || k.scope === kpiTab),
    [kpiTab]
  );

  const filteredAdminKpiCatalog = useMemo(() => {
    const q = kpiSearch.trim().toLowerCase();
    return scopedAdminKpiCatalog.filter((k) => {
      if (kpiLayerFilter !== 'all' && k.layer !== kpiLayerFilter) return false;
      if (!q) return true;
      const hay = `${k.label} ${k.shortLabel} ${k.keywords || ''} ${
        kpiLayerShortMap[k.layer]
      }`.toLowerCase();
      return hay.includes(q);
    });
  }, [scopedAdminKpiCatalog, kpiLayerFilter, kpiSearch, kpiLayerShortMap]);

  const kpisDirty = useMemo(() => {
    const sameList = (a: string[], b: string[]) =>
      a.length === b.length && a.every((v, idx) => v === b[idx]);
    return (
      !sameList(draftPlayerKpiKeys, savedKpisConfig.playerDefaultKpiKeys) ||
      !sameList(draftTeamKpiKeys, savedKpisConfig.teamDefaultKpiKeys)
    );
  }, [draftPlayerKpiKeys, draftTeamKpiKeys, savedKpisConfig]);

  const detectionDirty = useMemo(() => {
    return (
      draftPlayerMatchWindow !== savedDetection.defaultPlayerMatchWindow ||
      Math.abs(draftMinZScore - savedDetection.minZScore) > 0.001 ||
      draftMinPctDelta !== savedDetection.minPctDelta ||
      draftMinMinutes !== savedDetection.minMinutes
    );
  }, [
    draftPlayerMatchWindow,
    draftMinZScore,
    draftMinPctDelta,
    draftMinMinutes,
    savedDetection,
  ]);

  const moveDraftKpi = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    setActiveDraftKpiKeys((prev) => {
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const toggleDraftKpi = (key: string) => {
    setActiveDraftKpiKeys((prev) => {
      if (prev.includes(key)) {
        if (prev.length <= 1) return prev;
        return prev.filter((k) => k !== key);
      }
      if (prev.length >= 80) return prev;
      return [...prev, key];
    });
  };

  const handleSaveInspectorKpis = async () => {
    if (
      savingKpis ||
      draftPlayerKpiKeys.length === 0 ||
      draftTeamKpiKeys.length === 0
    ) {
      return;
    }
    setSavingKpis(true);
    setKpisFeedback(null);
    const res = await updateAdminInspectorKpiDefaults({
      playerDefaultKpiKeys: draftPlayerKpiKeys,
      teamDefaultKpiKeys: draftTeamKpiKeys,
    });
    setSavingKpis(false);
    if (res.unauthorized) {
      onLockSession();
      return;
    }
    if (res.ok && res.config) {
      setSavedKpisConfig(res.config);
      setDraftPlayerKpiKeys([...res.config.playerDefaultKpiKeys]);
      setDraftTeamKpiKeys([...res.config.teamDefaultKpiKeys]);
      onInspectorDefaultKpisChange?.(res.config);
      setKpisFeedback({
        kind: 'success',
        text: `KPIs por defecto y orden guardados (${res.config.playerDefaultKpiKeys.length} Jugador · ${res.config.teamDefaultKpiKeys.length} Equipo).`,
      });
    } else {
      setKpisFeedback({
        kind: 'error',
        text: res.error || 'No se pudieron guardar los KPIs por defecto.',
      });
    }
  };

  const handleResetInspectorKpis = async () => {
    if (savingKpis) return;
    setSavingKpis(true);
    setKpisFeedback(null);
    const res = await resetAdminInspectorKpiDefaults();
    setSavingKpis(false);
    if (res.unauthorized) {
      onLockSession();
      return;
    }
    if (res.ok && res.config) {
      setSavedKpisConfig(res.config);
      setDraftPlayerKpiKeys([...res.config.playerDefaultKpiKeys]);
      setDraftTeamKpiKeys([...res.config.teamDefaultKpiKeys]);
      onInspectorDefaultKpisChange?.(res.config);
      setKpisFeedback({
        kind: 'success',
        text: 'Restaurados los 20 KPIs por defecto y orden recomendado para Jugador y Equipo.',
      });
    } else {
      setKpisFeedback({
        kind: 'error',
        text: res.error || 'No se pudieron restablecer los KPIs por defecto.',
      });
    }
  };

  const handleSaveDetection = async () => {
    if (savingDetection) return;
    setSavingDetection(true);
    setDetectionFeedback(null);
    const res = await updateAdminWebFeatureFlags({
      defaultPlayerMatchWindow: draftPlayerMatchWindow,
      minZScore: draftMinZScore,
      minPctDelta: draftMinPctDelta,
      minMinutes: draftMinMinutes,
    });
    setSavingDetection(false);
    if (res.unauthorized) {
      onLockSession();
      return;
    }
    if (res.ok && res.flags) {
      const f = res.flags;
      const savedWin = f.defaultPlayerMatchWindow ?? draftPlayerMatchWindow;
      const savedZ = f.minZScore ?? draftMinZScore;
      const savedPct = f.minPctDelta ?? draftMinPctDelta;
      const savedMin = f.minMinutes ?? draftMinMinutes;
      setSavedDetection({
        defaultPlayerMatchWindow: savedWin,
        minZScore: savedZ,
        minPctDelta: savedPct,
        minMinutes: savedMin,
      });
      setDraftPlayerMatchWindow(savedWin);
      setDraftMinZScore(savedZ);
      setDraftMinPctDelta(savedPct);
      setDraftMinMinutes(savedMin);
      onSettingsChange?.((prev) => ({
        ...prev,
        defaultPlayerMatchWindow: savedWin,
        minZScore: savedZ,
        minPctDelta: savedPct,
        minMinutes: savedMin,
      }));
      setDetectionFeedback({
        kind: 'success',
        text: `Sensibilidad y muestra guardadas (${savedWin} PJ · Z ${savedZ}σ · Δ ${savedPct}% · ${savedMin} min).`,
      });
    } else {
      setDetectionFeedback({
        kind: 'error',
        text:
          res.error || 'No se pudo guardar la sensibilidad de detección.',
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* Cohesive Sub-Tab Bar */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-slate-100">
            Métricas, Fichas y Sensibilidad de Detección
          </h2>
          <p className="text-xs text-slate-400">
            Centraliza qué estadísticas ve cada perfil, el orden de KPIs en fichas públicas y los umbrales globales de detección.
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 bg-[#0B1120] border border-[#1E293B] p-1 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('experience')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              subTab === 'experience'
                ? 'bg-orange-500 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-[#182338]'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
            <span>
              Modo Sencillo / Avanzado ({currentExperienceConfig.simpleMetricIds.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('cards_kpis')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              subTab === 'cards_kpis'
                ? 'bg-orange-500 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-[#182338]'
            }`}
          >
            <Database className="w-3.5 h-3.5 shrink-0" />
            <span>
              KPIs en Fichas ({draftPlayerKpiKeys.length}/{draftTeamKpiKeys.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('detection')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              subTab === 'detection'
                ? 'bg-orange-500 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-[#182338]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>Muestra y Sensibilidad</span>
          </button>
        </div>
      </div>

      {/* Sub-tab 1: Modo Sencillo / Avanzado */}
      {subTab === 'experience' && (
        <AdminExperienceMetricsPanel
          currentConfig={currentExperienceConfig}
          onConfigSaved={onExperienceConfigSaved}
          onLockSession={onLockSession}
        />
      )}

      {/* Sub-tab 2: KPIs por Defecto y Orden (Fichas de Jugador y Equipo) */}
      {subTab === 'cards_kpis' && (
        <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E293B] pb-3.5">
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Database className="w-4 h-4 text-orange-400 shrink-0" />
                <h3 className="text-sm font-bold text-slate-100">
                  KPIs por Defecto y Orden (Fichas de Jugador y Equipo)
                </h3>
                <span className="text-xs font-mono tabular-nums text-orange-300">
                  {draftPlayerKpiKeys.length} Jugador · {draftTeamKpiKeys.length} Equipo
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Configura qué KPIs salen seleccionados de serie en las fichas públicas y el orden exacto (#1, #2…) en la cuadrícula.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="inline-flex items-center bg-[#0B1120] border border-[#1E293B] rounded-lg p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setKpiTab('player');
                    setKpiLayerFilter('all');
                    setKpiSearch('');
                  }}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                    kpiTab === 'player'
                      ? 'bg-orange-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Jugador ({draftPlayerKpiKeys.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setKpiTab('team');
                    setKpiLayerFilter('all');
                    setKpiSearch('');
                  }}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                    kpiTab === 'team'
                      ? 'bg-orange-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Equipo ({draftTeamKpiKeys.length})
                </button>
              </div>

              <button
                type="button"
                disabled={savingKpis}
                onClick={() => void handleResetInspectorKpis()}
                className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#0B1120] hover:bg-[#182338] border border-[#1E293B] rounded-lg text-slate-300 hover:text-orange-300 transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restaurar 20 por defecto</span>
              </button>

              <button
                type="button"
                disabled={savingKpis || !kpisDirty}
                onClick={() => void handleSaveInspectorKpis()}
                className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap disabled:opacity-50 ${
                  kpisDirty
                    ? 'bg-orange-500 hover:bg-orange-400 text-slate-950 border-orange-500'
                    : 'bg-[#0B1120] text-slate-400 border-[#1E293B]'
                }`}
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingKpis ? 'Guardando...' : 'Guardar KPIs y orden'}</span>
              </button>
            </div>
          </div>

          {kpisFeedback && (
            <div
              role="status"
              className={`rounded-lg px-3.5 py-2.5 text-xs border flex items-center justify-between gap-3 ${
                kpisFeedback.kind === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                  : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {kpisFeedback.kind === 'success' ? (
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                )}
                <span className="font-medium">{kpisFeedback.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setKpisFeedback(null)}
                className="text-slate-400 hover:text-slate-200 p-1 shrink-0"
                aria-label="Cerrar aviso"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Left: Ordered active KPIs list */}
            <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">
                  Orden activo en {kpiTab === 'player' ? 'Ficha de Jugador' : 'Ficha de Equipo'} ({activeDraftKpiKeys.length})
                </span>
                <span className="text-[11px] text-slate-500">Usa ▲ / ▼ para reordenar</span>
              </div>

              <div className="max-h-80 overflow-y-auto pr-1 space-y-1">
                {activeDraftKpiKeys.map((key, idx) => {
                  const def = NBA_ALL_KPIS_MAP[key];
                  const label = def?.label || key;
                  const layerLabel = def ? kpiLayerShortMap[def.layer] : '';
                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-[#131C2E] border border-[#1E293B] text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono tabular-nums text-[11px] font-bold text-orange-400 w-6 shrink-0">
                          #{idx + 1}
                        </span>
                        <span className="truncate text-slate-200 font-medium" title={label}>
                          {label}
                        </span>
                        {layerLabel && (
                          <span className="text-[11px] text-slate-500 hidden sm:inline shrink-0">
                            · {layerLabel.replace(/^\d+\.\s*/, '')}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveDraftKpi(idx, -1)}
                          title="Subir posición"
                          className="p-1 rounded bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-white disabled:opacity-30"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === activeDraftKpiKeys.length - 1}
                          onClick={() => moveDraftKpi(idx, 1)}
                          title="Bajar posición"
                          className="p-1 rounded bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-white disabled:opacity-30"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={activeDraftKpiKeys.length <= 1}
                          onClick={() => toggleDraftKpi(key)}
                          title="Quitar de los KPIs por defecto"
                          className="p-1 rounded bg-[#0B1120] border border-[#1E293B] text-slate-400 hover:text-rose-400 disabled:opacity-30"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right: Searchable 10-layer KPI catalog */}
            <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3.5 space-y-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={kpiSearch}
                  onChange={(e) => setKpiSearch(e.target.value)}
                  placeholder="Buscar KPI para añadir o quitar (eFG%, PACE, DRIVES, WIN%, CLUTCH...)"
                  className="w-full pl-8 pr-7 py-1.5 text-xs bg-[#131C2E] border border-[#1E293B] rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75"
                />
                {kpiSearch && (
                  <button
                    type="button"
                    onClick={() => setKpiSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setKpiLayerFilter('all')}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                    kpiLayerFilter === 'all'
                      ? 'bg-orange-500 text-slate-950 border-orange-500'
                      : 'bg-[#131C2E] border-[#1E293B] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Todas ({scopedAdminKpiCatalog.length})
                </button>
                {NBA_KPI_LAYERS.map((l) => {
                  const hasLayerItems = scopedAdminKpiCatalog.some(
                    (k) => k.layer === l.id
                  );
                  if (!hasLayerItems) return null;
                  return (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => setKpiLayerFilter(l.id)}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors whitespace-nowrap ${
                        kpiLayerFilter === l.id
                          ? 'bg-orange-500 text-slate-950 border-orange-500 font-semibold'
                          : 'bg-[#131C2E] border-[#1E293B] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {l.shortLabel}
                    </button>
                  );
                })}
              </div>

              <div className="max-h-60 overflow-y-auto pr-1 flex flex-wrap gap-1.5">
                {filteredAdminKpiCatalog.map((def) => {
                  const selected = activeDraftKpiKeys.includes(def.key);
                  return (
                    <button
                      key={def.key}
                      type="button"
                      onClick={() => toggleDraftKpi(def.key)}
                      className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border transition-colors whitespace-nowrap ${
                        selected
                          ? 'bg-orange-500 text-slate-950 border-orange-500 font-semibold'
                          : 'bg-[#131C2E] border-[#1E293B] text-slate-300 hover:text-white hover:border-slate-600'
                      }`}
                    >
                      {selected ? (
                        <Check className="w-3 h-3 shrink-0" />
                      ) : (
                        <Plus className="w-3 h-3 shrink-0 text-slate-500" />
                      )}
                      <span>{def.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Sub-tab 3: Muestra de Ficha y Sensibilidad de Detección */}
      {subTab === 'detection' && (
        <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E293B] pb-3.5">
            <div className="space-y-0.5">
              <h3 className="text-sm font-bold text-slate-100">
                Muestra de Ficha y Sensibilidad de Detección de Anomalías
              </h3>
              <p className="text-xs text-slate-400">
                Define cuántos partidos recientes carga por defecto el historial de ficha de jugador y los umbrales globales (Z-Score, Delta % y minutos mínimos) del Radar de Anomalías.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {detectionDirty && (
                <button
                  type="button"
                  disabled={savingDetection}
                  onClick={() => {
                    setDraftPlayerMatchWindow(
                      savedDetection.defaultPlayerMatchWindow
                    );
                    setDraftMinZScore(savedDetection.minZScore);
                    setDraftMinPctDelta(savedDetection.minPctDelta);
                    setDraftMinMinutes(savedDetection.minMinutes);
                    setDetectionFeedback(null);
                  }}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0B1120] hover:bg-[#182338] text-slate-300 border border-[#1E293B] transition-colors whitespace-nowrap"
                >
                  Descartar
                </button>
              )}
              <button
                type="button"
                disabled={savingDetection || !detectionDirty}
                onClick={() => void handleSaveDetection()}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-orange-500 hover:bg-orange-400 text-slate-950 transition-colors whitespace-nowrap disabled:opacity-45"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {savingDetection ? 'Guardando...' : 'Guardar parámetros'}
                </span>
              </button>
            </div>
          </div>

          {detectionFeedback && (
            <div
              role="status"
              className={`rounded-lg px-3.5 py-2.5 text-xs border flex items-center justify-between gap-3 ${
                detectionFeedback.kind === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                  : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {detectionFeedback.kind === 'success' ? (
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                )}
                <span className="font-medium">{detectionFeedback.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setDetectionFeedback(null)}
                className="text-slate-400 hover:text-slate-200 p-1 shrink-0"
                aria-label="Cerrar aviso"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {/* Player Match Sample Window */}
            <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3.5 space-y-2">
              <div>
                <span className="block text-xs font-semibold text-slate-200">
                  Muestra Ficha Jugador
                </span>
                <span className="block text-[11px] text-slate-400">
                  Partidos mostrados al abrir un dossier (3–82 PJ)
                </span>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setDraftPlayerMatchWindow((prev) => Math.max(3, prev - 1));
                    setDetectionFeedback(null);
                  }}
                  className="w-8 h-8 rounded bg-[#131C2E] text-slate-200 hover:text-white border border-[#1E293B] flex items-center justify-center text-sm font-bold"
                >
                  −
                </button>
                <span className="flex-1 text-center font-mono tabular-nums text-sm font-bold text-orange-400">
                  {draftPlayerMatchWindow} PJ
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDraftPlayerMatchWindow((prev) => Math.min(82, prev + 1));
                    setDetectionFeedback(null);
                  }}
                  className="w-8 h-8 rounded bg-[#131C2E] text-slate-200 hover:text-white border border-[#1E293B] flex items-center justify-center text-sm font-bold"
                >
                  +
                </button>
              </div>
            </div>

            {/* Z-Score */}
            <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3.5 space-y-2">
              <div>
                <span className="block text-xs font-semibold text-slate-200">
                  Sensibilidad Z-Score
                </span>
                <span className="block text-[11px] text-slate-400">
                  Desviación típica mínima para detectar anomalía (0.5–3.0 σ)
                </span>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setDraftMinZScore((prev) =>
                      Math.max(0.5, Math.round((prev - 0.1) * 10) / 10)
                    );
                    setDetectionFeedback(null);
                  }}
                  className="w-8 h-8 rounded bg-[#131C2E] text-slate-200 hover:text-white border border-[#1E293B] flex items-center justify-center text-sm font-bold"
                >
                  −
                </button>
                <span className="flex-1 text-center font-mono tabular-nums text-sm font-bold text-orange-400">
                  {draftMinZScore.toFixed(1)} σ
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDraftMinZScore((prev) =>
                      Math.min(3.0, Math.round((prev + 0.1) * 10) / 10)
                    );
                    setDetectionFeedback(null);
                  }}
                  className="w-8 h-8 rounded bg-[#131C2E] text-slate-200 hover:text-white border border-[#1E293B] flex items-center justify-center text-sm font-bold"
                >
                  +
                </button>
              </div>
            </div>

            {/* Delta % */}
            <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3.5 space-y-2">
              <div>
                <span className="block text-xs font-semibold text-slate-200">
                  Delta Mínimo %
                </span>
                <span className="block text-[11px] text-slate-400">
                  Variación porcentual mínima respecto a la media (5–50%)
                </span>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setDraftMinPctDelta((prev) => Math.max(5, prev - 1));
                    setDetectionFeedback(null);
                  }}
                  className="w-8 h-8 rounded bg-[#131C2E] text-slate-200 hover:text-white border border-[#1E293B] flex items-center justify-center text-sm font-bold"
                >
                  −
                </button>
                <span className="flex-1 text-center font-mono tabular-nums text-sm font-bold text-orange-400">
                  {draftMinPctDelta}%
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDraftMinPctDelta((prev) => Math.min(50, prev + 1));
                    setDetectionFeedback(null);
                  }}
                  className="w-8 h-8 rounded bg-[#131C2E] text-slate-200 hover:text-white border border-[#1E293B] flex items-center justify-center text-sm font-bold"
                >
                  +
                </button>
              </div>
            </div>

            {/* Min Minutes */}
            <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3.5 space-y-2">
              <div>
                <span className="block text-xs font-semibold text-slate-200">
                  Minutos Mínimos
                </span>
                <span className="block text-[11px] text-slate-400">
                  Suelo de rotación para filtrar ruido de banquillo (5–35 m)
                </span>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setDraftMinMinutes((prev) => Math.max(5, prev - 1));
                    setDetectionFeedback(null);
                  }}
                  className="w-8 h-8 rounded bg-[#131C2E] text-slate-200 hover:text-white border border-[#1E293B] flex items-center justify-center text-sm font-bold"
                >
                  −
                </button>
                <span className="flex-1 text-center font-mono tabular-nums text-sm font-bold text-orange-400">
                  {draftMinMinutes} min
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDraftMinMinutes((prev) => Math.min(35, prev + 1));
                    setDetectionFeedback(null);
                  }}
                  className="w-8 h-8 rounded bg-[#131C2E] text-slate-200 hover:text-white border border-[#1E293B] flex items-center justify-center text-sm font-bold"
                >
                  +
                </button>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
