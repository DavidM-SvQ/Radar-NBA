import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Filter,
  ListOrdered,
  Loader2,
  Newspaper,
  RotateCcw,
  Save,
  Trophy,
} from 'lucide-react';
import type { NbaNewsCategory, TeamSummary } from '../types/nba';
import {
  ALL_NEWS_RECORD_TYPES,
  DEFAULT_ALL_TAB_CATEGORIES,
  DEFAULT_ALLOWED_RECORD_TYPES,
  DEFAULT_NEWS_TAB_ORDER,
  NEWS_RECORD_TYPE_CATALOG,
  normalizeAllTabCategories,
  normalizeAllowedRecordTypes,
  normalizeNewsTabOrder,
  type NewsHubConfig,
  type NewsHubConfigValues,
  type NewsImpactOption,
  type NewsRecordTypeId,
  type NewsWindowOption,
} from '../utils/newsHubConfig';
import { getNewsCategoryMeta } from '../utils/newsClient';
import {
  fetchAdminNewsHubConfig,
  resetAdminNewsHubConfigDefaults,
  updateAdminNewsHubConfig,
} from '../utils/adminAuthClient';

interface AdminNewsHubPanelProps {
  currentConfig: NewsHubConfig;
  teams: TeamSummary[];
  onConfigSaved: (saved: NewsHubConfig) => void;
  onLockSession: () => void;
}

function toValues(cfg: NewsHubConfig): NewsHubConfigValues {
  return {
    defaultWindow: cfg.defaultWindow,
    defaultImpact: cfg.defaultImpact,
    defaultTeam: cfg.defaultTeam,
    hideGameRecaps: cfg.hideGameRecaps,
    tabOrder: normalizeNewsTabOrder(cfg.tabOrder),
    allTabCategories: normalizeAllTabCategories(cfg.allTabCategories),
    allowedRecordTypes: normalizeAllowedRecordTypes(cfg.allowedRecordTypes),
  };
}

export const AdminNewsHubPanel: React.FC<AdminNewsHubPanelProps> = ({
  currentConfig,
  teams,
  onConfigSaved,
  onLockSession,
}) => {
  const [savedValues, setSavedValues] = useState<NewsHubConfigValues>(() =>
    toValues(currentConfig)
  );
  const [draft, setDraft] = useState<NewsHubConfigValues>(() =>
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

  const sortedTeams = useMemo(
    () => [...teams].sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [teams]
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchAdminNewsHubConfig()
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
      draft.defaultWindow !== savedValues.defaultWindow ||
      draft.defaultImpact !== savedValues.defaultImpact ||
      draft.defaultTeam !== savedValues.defaultTeam ||
      draft.hideGameRecaps !== savedValues.hideGameRecaps ||
      draft.tabOrder.join('|') !== savedValues.tabOrder.join('|') ||
      [...draft.allTabCategories].sort().join('|') !==
        [...savedValues.allTabCategories].sort().join('|') ||
      [...draft.allowedRecordTypes].sort().join('|') !==
        [...savedValues.allowedRecordTypes].sort().join('|')
    );
  }, [draft, savedValues]);

  const moveTabSlot = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= draft.tabOrder.length ||
      toIndex >= draft.tabOrder.length
    ) {
      return;
    }
    setFeedback(null);
    setDraft((prev) => {
      const next = [...prev.tabOrder];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return { ...prev, tabOrder: next };
    });
  };

  const toggleAllTabCategory = (cat: NbaNewsCategory) => {
    setFeedback(null);
    setDraft((prev) => {
      const has = prev.allTabCategories.includes(cat);
      if (has && prev.allTabCategories.length <= 1) {
        return prev; // Keep at least 1 category in "Todas"
      }
      const next = has
        ? prev.allTabCategories.filter((c) => c !== cat)
        : [...prev.allTabCategories, cat];
      return { ...prev, allTabCategories: next };
    });
  };

  const toggleRecordType = (id: NewsRecordTypeId) => {
    setFeedback(null);
    setDraft((prev) => {
      const has = prev.allowedRecordTypes.includes(id);
      const next = has
        ? prev.allowedRecordTypes.filter((r) => r !== id)
        : [...prev.allowedRecordTypes, id];
      return { ...prev, allowedRecordTypes: next };
    });
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setFeedback(null);
    const res = await updateAdminNewsHubConfig(draft);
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
        text: 'Configuración de Central de Noticias guardada y aplicada globalmente.',
      });
    } else {
      setFeedback({
        kind: 'error',
        text:
          res.error ||
          'No se pudo guardar la configuración de Central de Noticias.',
      });
    }
  };

  const handleReset = async () => {
    if (resetting) return;
    setResetting(true);
    setFeedback(null);
    const res = await resetAdminNewsHubConfigDefaults();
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
        text: 'Valores por defecto de Central de Noticias restablecidos.',
      });
    } else {
      setFeedback({
        kind: 'error',
        text:
          res.error ||
          'No se pudieron restablecer los valores por defecto.',
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Action Bar */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <Newspaper className="w-5 h-5 text-orange-400 shrink-0" />
            <h3 className="text-base sm:text-lg font-bold text-slate-100">
              Configuración de Central de Noticias NBA
            </h3>
            {loading && (
              <Loader2 className="w-4 h-4 text-orange-400 animate-spin shrink-0" />
            )}
          </div>
          <p className="text-xs text-slate-400 max-w-2xl">
            Personaliza los filtros iniciales al abrir Noticias, el orden de las pestañas editoriales, qué categorías aparecen en «Todas» y qué récords o hitos son lo bastante relevantes para mostrarse en la sección «Récords».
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

      {/* Card 1: Default Filters */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2 pb-2 border-b border-[#1E293B]">
          <span className="font-mono text-xs font-semibold text-orange-400">
            01.
          </span>
          <Filter className="w-4 h-4 text-orange-400 shrink-0" />
          <h4 className="text-sm font-semibold text-slate-100">
            Filtros por defecto al abrir Central de Noticias
          </h4>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Default Window */}
          <div className="p-4 bg-[#0B1120]/70 border border-[#1E293B] rounded-lg space-y-2.5">
            <div>
              <div className="text-xs font-semibold text-slate-100">
                Ventana temporal inicial
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Por defecto 24h para mostrar lo más fresco del día.
              </p>
            </div>
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg">
              {(['24h', '72h', '7d', '30d'] as NewsWindowOption[]).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => {
                    setFeedback(null);
                    setDraft((prev) => ({ ...prev, defaultWindow: w }));
                  }}
                  className={`min-h-[30px] px-3 py-1 text-xs font-mono tabular-nums rounded-md transition-colors ${
                    draft.defaultWindow === w
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>

          {/* Default Impact */}
          <div className="p-4 bg-[#0B1120]/70 border border-[#1E293B] rounded-lg space-y-2.5">
            <div>
              <div className="text-xs font-semibold text-slate-100">
                Relevancia por defecto
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Nivel mínimo de prioridad editorial al cargar la portada.
              </p>
            </div>
            <select
              value={draft.defaultImpact}
              onChange={(e) => {
                setFeedback(null);
                setDraft((prev) => ({
                  ...prev,
                  defaultImpact: e.target.value as NewsImpactOption,
                }));
              }}
              aria-label="Relevancia por defecto"
              className="w-full min-h-[36px] px-2.5 py-1.5 text-xs bg-[#131C2E] border border-[#1E293B] rounded-lg text-slate-100 focus:outline-none focus:border-orange-500"
            >
              <option value="all">Toda relevancia</option>
              <option value="breaking">Solo Última hora</option>
              <option value="featured">Destacadas y Última hora</option>
            </select>
          </div>

          {/* Default Team */}
          <div className="p-4 bg-[#0B1120]/70 border border-[#1E293B] rounded-lg space-y-2.5">
            <div>
              <div className="text-xs font-semibold text-slate-100">
                Equipo por defecto
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Muestra toda la NBA o enfoca por defecto en una franquicia.
              </p>
            </div>
            <select
              value={draft.defaultTeam}
              onChange={(e) => {
                setFeedback(null);
                setDraft((prev) => ({ ...prev, defaultTeam: e.target.value }));
              }}
              aria-label="Equipo por defecto"
              className="w-full min-h-[36px] px-2.5 py-1.5 text-xs bg-[#131C2E] border border-[#1E293B] rounded-lg text-slate-100 focus:outline-none focus:border-orange-500"
            >
              <option value="ALL">Todos los equipos</option>
              {sortedTeams.map((t) => (
                <option key={t.id} value={t.abbreviation}>
                  {t.abbreviation} · {t.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Default Hide Game Recaps toggle */}
        <button
          type="button"
          role="checkbox"
          aria-checked={draft.hideGameRecaps}
          onClick={() => {
            setFeedback(null);
            setDraft((prev) => ({
              ...prev,
              hideGameRecaps: !prev.hideGameRecaps,
            }));
          }}
          className={`w-full p-3.5 rounded-lg border text-left transition-colors flex items-start gap-3 ${
            draft.hideGameRecaps
              ? 'bg-orange-500/10 border-orange-500/40'
              : 'bg-[#0B1120]/70 border-[#1E293B] hover:border-slate-700'
          }`}
        >
          <div
            className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
              draft.hideGameRecaps
                ? 'bg-orange-500 border-orange-500 text-slate-950'
                : 'border-slate-600 bg-[#131C2E]'
            }`}
          >
            {draft.hideGameRecaps && <Check className="w-3 h-3 stroke-[3]" />}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-100">
              Ocultar reportes de partido externos por defecto
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Filtra automáticamente en Actualidad y Portada las crónicas de resultados de ESPN/CBS para evitar duplicar lo que ya analiza el motor propio de Analizador de Jornadas.
            </div>
          </div>
        </button>
      </div>

      {/* Card 2: Tab Order & "Todas" Inclusion */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-orange-400">
              02.
            </span>
            <ListOrdered className="w-4 h-4 text-orange-400 shrink-0" />
            <h4 className="text-sm font-semibold text-slate-100">
              Orden de pestañas y contenido de «Todas»
            </h4>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setDraft((prev) => ({
                  ...prev,
                  allTabCategories: [...DEFAULT_ALL_TAB_CATEGORIES],
                }));
              }}
              className="text-slate-300 hover:text-orange-400 transition-colors"
            >
              Incluir todas en «Todas»
            </button>
            <span className="text-slate-600">·</span>
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setDraft((prev) => ({
                  ...prev,
                  tabOrder: [...DEFAULT_NEWS_TAB_ORDER],
                }));
              }}
              className="text-slate-300 hover:text-orange-400 transition-colors"
            >
              Restaurar orden inicial
            </button>
          </div>
        </div>

        <p className="text-[11px] text-slate-400">
          Reordena las pestañas que aparecen tras «Todas» y decide qué secciones alimentan la portada general cuando «Todas» está activa ({draft.allTabCategories.length} de {draft.tabOrder.length} activas en «Todas»).
        </p>

        <div className="bg-[#0B1120]/70 border border-[#1E293B] rounded-lg divide-y divide-[#1E293B]">
          {draft.tabOrder.map((cat, idx) => {
            const meta = getNewsCategoryMeta(cat);
            const inAll = draft.allTabCategories.includes(cat);
            const isLastInAll = inAll && draft.allTabCategories.length <= 1;

            return (
              <div
                key={cat}
                className="p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <span className="font-mono tabular-nums text-xs font-bold text-orange-400 w-6 text-center shrink-0">
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-bold ${meta.textClass}`}>
                        {meta.shortLabelEs}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        ({meta.labelEs})
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {meta.descriptionEs}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    disabled={isLastInAll}
                    onClick={() => toggleAllTabCategory(cat)}
                    title={
                      isLastInAll
                        ? 'Debe quedar al menos una categoría activa en Todas'
                        : 'Activar o excluir esta categoría de la pestaña Todas'
                    }
                    className={`min-h-[32px] px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors whitespace-nowrap disabled:opacity-50 ${
                      inAll
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-[#131C2E] border-[#1E293B] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {inAll ? 'Incluida en «Todas»' : 'Excluida de «Todas»'}
                  </button>

                  <select
                    value={idx + 1}
                    onChange={(e) => moveTabSlot(idx, Number(e.target.value) - 1)}
                    aria-label={`Posición para ${meta.shortLabelEs}`}
                    className="min-h-[32px] px-2 py-1 text-xs font-mono tabular-nums bg-[#131C2E] border border-[#1E293B] rounded-md text-slate-200 focus:outline-none focus:border-orange-500"
                  >
                    {draft.tabOrder.map((_, optIdx) => (
                      <option key={optIdx} value={optIdx + 1}>
                        Pos. {optIdx + 1}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveTabSlot(idx, idx - 1)}
                    aria-label={`Subir ${meta.shortLabelEs}`}
                    className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center bg-[#131C2E] border border-[#1E293B] hover:border-orange-500/50 text-slate-300 hover:text-white rounded-md disabled:opacity-35 transition-colors"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === draft.tabOrder.length - 1}
                    onClick={() => moveTabSlot(idx, idx + 1)}
                    aria-label={`Bajar ${meta.shortLabelEs}`}
                    className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center bg-[#131C2E] border border-[#1E293B] hover:border-orange-500/50 text-slate-300 hover:text-white rounded-md disabled:opacity-35 transition-colors"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Card 3: Curated Récords & Milestones Selector */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-orange-400">
              03.
            </span>
            <Trophy className="w-4 h-4 text-sky-400 shrink-0" />
            <h4 className="text-sm font-semibold text-slate-100">
              Selección editorial para la pestaña «Récords»
            </h4>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setDraft((prev) => ({
                  ...prev,
                  allowedRecordTypes: [...DEFAULT_ALLOWED_RECORD_TYPES],
                }));
              }}
              className="px-2.5 py-1 rounded-md bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-orange-400 transition-colors"
            >
              Selección Élite (4)
            </button>
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setDraft((prev) => ({
                  ...prev,
                  allowedRecordTypes: ['heroic', 'career_high'],
                }));
              }}
              className="px-2.5 py-1 rounded-md bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-orange-400 transition-colors"
            >
              Solo Récords y Clutch (2)
            </button>
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setDraft((prev) => ({
                  ...prev,
                  allowedRecordTypes: [...ALL_NEWS_RECORD_TYPES],
                }));
              }}
              className="px-2.5 py-1 rounded-md bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-orange-400 transition-colors"
            >
              Activar todos (12)
            </button>
          </div>
        </div>

        <p className="text-[11px] text-slate-400">
          El detalle completo de cada jornada vive en «Analizador de Jornadas». Aquí eliges únicamente los logros con valor periodístico que deben entrar en «Récords» ({draft.allowedRecordTypes.length} activos).
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {NEWS_RECORD_TYPE_CATALOG.map((rec) => {
            const active = draft.allowedRecordTypes.includes(rec.id);
            return (
              <button
                key={rec.id}
                type="button"
                onClick={() => toggleRecordType(rec.id)}
                className={`p-3 rounded-lg border text-left transition-colors flex items-start gap-3 ${
                  active
                    ? 'bg-sky-500/10 border-sky-500/40'
                    : 'bg-[#0B1120]/70 border-[#1E293B] hover:border-slate-700'
                }`}
              >
                <div
                  className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                    active
                      ? 'bg-sky-500 border-sky-500 text-slate-950'
                      : 'border-slate-600 bg-[#131C2E]'
                  }`}
                >
                  {active && <Check className="w-3 h-3 stroke-[3]" />}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-100">
                    {rec.labelEs}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                    {rec.shortDescEs}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default AdminNewsHubPanel;
