import {
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type MouseEvent,
} from 'react';
import {
  ArrowUpRight,
  BellRing,
  Check,
  Download,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useHoverPreview } from '../../context/HoverPreviewContext';
import type { PlayerSummary, TeamSummary } from '../../types/nba';
import { openBrowserNotificationsModal } from '../../utils/browserNotificationsEngine';
import { buildTableSnapshotBlob } from '../../utils/exportImageCard';
import {
  SCOUTING_RULE_PRESETS,
  evaluateScoutingRules,
  formatScoutingRuleFormula,
  getMetricsForEntityAndCondition,
  getScoutingMetricOption,
  parseImportedScoutingRulesJson,
  serializeScoutingRulesJson,
  type ScoutingComparator,
  type ScoutingConditionType,
  type ScoutingEntityType,
  type ScoutingMetricKey,
  type ScoutingRule,
  type ScoutingRuleMatch,
  type ScoutingRuleScope,
  type ScoutingWindowSize,
} from '../../utils/scoutingRulesEngine';
import { ExportImageButton } from '../ExportImageButton';
import { PlayerAvatar, TeamLogo } from '../NbaVisuals';

interface MyNbaScoutingRulesPanelProps {
  players: PlayerSummary[];
  teams: TeamSummary[];
  watchlistIds: Set<string>;
  seasonLabel: string;
  rules: ScoutingRule[];
  matches: ScoutingRuleMatch[];
  onChangeRules: (nextRules: ScoutingRule[]) => void;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectEntity: (type: 'player' | 'team', id: string) => void;
}

interface RuleDraft {
  id?: string;
  name: string;
  customNameTouched: boolean;
  enabled: boolean;
  entityType: ScoutingEntityType;
  scope: ScoutingRuleScope;
  targetEntityId: string;
  targetEntityLabel: string;
  conditionType: ScoutingConditionType;
  metric: ScoutingMetricKey;
  comparator: ScoutingComparator;
  threshold: number;
  windowSize: ScoutingWindowSize;
  streakLength: number;
}

function buildSuggestedRuleName(draft: Omit<RuleDraft, 'name' | 'customNameTouched'>): string {
  const opt = getScoutingMetricOption(draft.metric);
  const op = draft.comparator === 'gte' ? '≥' : '≤';
  if (draft.entityType === 'team' && (draft.metric === 'winStreak' || draft.metric === 'lossStreak')) {
    const kind = draft.metric === 'winStreak' ? 'victorias seguidas' : 'derrotas seguidas';
    return `≥${Math.max(2, Math.round(draft.threshold))} ${kind}`;
  }
  const valStr = opt.unit === '%' ? `${draft.threshold}%` : `${draft.threshold}`;
  if (draft.conditionType === 'streak') {
    return `${opt.shortLabel} ${op} ${valStr} (${draft.streakLength} PJ seg.)`;
  }
  if (draft.conditionType === 'roleDelta') {
    const sign = draft.threshold > 0 ? '+' : '';
    return `Δ ${opt.shortLabel} ${op} ${sign}${valStr} en L${draft.windowSize}`;
  }
  return `${opt.shortLabel} ${op} ${valStr} en L${draft.windowSize}`;
}

function createInitialDraft(hasWatchlist: boolean): RuleDraft {
  const base: Omit<RuleDraft, 'name' | 'customNameTouched'> = {
    enabled: true,
    entityType: 'player',
    scope: hasWatchlist ? 'watchlist' : 'all',
    targetEntityId: '',
    targetEntityLabel: '',
    conditionType: 'roleDelta',
    metric: 'minutes',
    comparator: 'gte',
    threshold: 5,
    windowSize: 5,
    streakLength: 3,
  };
  return {
    ...base,
    name: buildSuggestedRuleName(base),
    customNameTouched: false,
  };
}

function getRuleSignature(rule: Omit<ScoutingRule, 'id' | 'createdAt' | 'name' | 'enabled'>): string {
  return [
    rule.entityType,
    rule.scope,
    rule.targetEntityId || '',
    rule.conditionType,
    rule.metric,
    rule.comparator,
    rule.threshold,
    rule.windowSize,
    rule.streakLength,
  ].join('|');
}

export function MyNbaScoutingRulesPanel({
  players,
  teams,
  watchlistIds,
  seasonLabel,
  rules,
  matches,
  onChangeRules,
  onToggleWatchlist,
  onInspectEntity,
}: MyNbaScoutingRulesPanelProps) {
  const { showPreview, hidePreview } = useHoverPreview();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [draft, setDraft] = useState<RuleDraft>(() =>
    createInitialDraft(watchlistIds.size > 0)
  );
  const [entitySearch, setEntitySearch] = useState('');
  const [selectedRuleFilter, setSelectedRuleFilter] = useState<string>('all');
  const [entityTypeFilter, setEntityTypeFilter] = useState<'all' | 'player' | 'team'>('all');
  const [onlyOutsideWatchlist, setOnlyOutsideWatchlist] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const showFeedback = (tone: 'ok' | 'err', text: string) => {
    setFeedback({ tone, text });
    window.setTimeout(() => {
      setFeedback((curr) => (curr?.text === text ? null : curr));
    }, 3600);
  };

  const activeRulesCount = useMemo(
    () => rules.filter((r) => r.enabled).length,
    [rules]
  );

  const existingSignatures = useMemo(
    () => new Set(rules.map((r) => getRuleSignature(r))),
    [rules]
  );

  const matchesCountByRule = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of matches) {
      map.set(m.ruleId, (map.get(m.ruleId) ?? 0) + 1);
    }
    return map;
  }, [matches]);

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (selectedRuleFilter !== 'all' && m.ruleId !== selectedRuleFilter) return false;
      if (entityTypeFilter !== 'all' && m.entityType !== entityTypeFilter) return false;
      if (onlyOutsideWatchlist && m.isInWatchlist) return false;
      return true;
    });
  }, [matches, selectedRuleFilter, entityTypeFilter, onlyOutsideWatchlist]);

  const availableMetrics = useMemo(
    () => getMetricsForEntityAndCondition(draft.entityType, draft.conditionType),
    [draft.entityType, draft.conditionType]
  );

  const isTeamResultStreak =
    draft.entityType === 'team' &&
    (draft.metric === 'winStreak' || draft.metric === 'lossStreak');

  const draftPreviewRule = useMemo<ScoutingRule>(() => {
    const cleanThreshold = Number.isFinite(draft.threshold) ? draft.threshold : 0;
    return {
      id: draft.id || '__preview__',
      name: draft.name.trim() || buildSuggestedRuleName(draft),
      enabled: true,
      entityType: draft.entityType,
      scope: draft.scope,
      targetEntityId: draft.scope === 'specific' ? draft.targetEntityId : undefined,
      targetEntityLabel: draft.scope === 'specific' ? draft.targetEntityLabel : undefined,
      conditionType: draft.conditionType,
      metric: draft.metric,
      comparator: isTeamResultStreak ? 'gte' : draft.comparator,
      threshold: cleanThreshold,
      windowSize: draft.windowSize,
      streakLength: isTeamResultStreak
        ? Math.max(2, Math.min(10, Math.round(cleanThreshold || 2)))
        : draft.streakLength,
      createdAt: 0,
    };
  }, [draft, isTeamResultStreak]);

  const draftLiveMatchCount = useMemo(() => {
    if (!isEditorOpen) return 0;
    if (draftPreviewRule.scope === 'specific' && !draftPreviewRule.targetEntityId) {
      return 0;
    }
    return evaluateScoutingRules({
      rules: [draftPreviewRule],
      players,
      teams,
      watchlistIds,
    }).length;
  }, [isEditorOpen, draftPreviewRule, players, teams, watchlistIds]);

  const searchableEntities = useMemo(() => {
    const q = entitySearch.trim().toLowerCase();
    if (draft.entityType === 'player') {
      const list = q
        ? players.filter(
            (p) =>
              p.name.toLowerCase().includes(q) ||
              p.teamAbbr.toLowerCase().includes(q)
          )
        : players.slice().sort((a, b) => (b.ptsAvg ?? 0) - (a.ptsAvg ?? 0));
      return list.slice(0, 8).map((p) => ({
        id: p.id,
        label: p.name,
        sub: `${p.teamAbbr} · ${p.position || 'NBA'}`,
        teamAbbr: p.teamAbbr,
      }));
    }
    const list = q
      ? teams.filter(
          (t) =>
            t.name.toLowerCase().includes(q) ||
            t.abbreviation.toLowerCase().includes(q)
        )
      : teams.slice().sort((a, b) => b.wins - a.wins);
    return list.slice(0, 8).map((t) => ({
      id: t.id,
      label: t.name,
      sub: `${t.abbreviation} · ${t.wins}-${t.losses}`,
      teamAbbr: t.abbreviation,
    }));
  }, [draft.entityType, entitySearch, players, teams]);

  const updateDraft = (patch: Partial<RuleDraft>) => {
    setDraft((prev) => {
      const next: RuleDraft = { ...prev, ...patch };
      if (!next.customNameTouched) {
        next.name = buildSuggestedRuleName(next);
      }
      return next;
    });
  };

  const handleEntityTypeChange = (entityType: ScoutingEntityType) => {
    const nextMetrics = getMetricsForEntityAndCondition(entityType, draft.conditionType);
    const fallbackCondition: ScoutingConditionType =
      nextMetrics.length > 0 ? draft.conditionType : 'streak';
    const validMetrics = getMetricsForEntityAndCondition(entityType, fallbackCondition);
    const nextMetric = validMetrics[0]?.key ?? (entityType === 'team' ? 'netRtg' : 'minutes');
    const opt = getScoutingMetricOption(nextMetric);
    setEntitySearch('');
    updateDraft({
      entityType,
      conditionType: fallbackCondition,
      metric: nextMetric,
      threshold: opt.defaultThreshold[fallbackCondition],
      comparator: 'gte',
      targetEntityId: '',
      targetEntityLabel: '',
    });
  };

  const handleConditionChange = (conditionType: ScoutingConditionType) => {
    const validMetrics = getMetricsForEntityAndCondition(draft.entityType, conditionType);
    const keepCurrent = validMetrics.some((m) => m.key === draft.metric);
    const nextMetric = keepCurrent
      ? draft.metric
      : validMetrics[0]?.key ?? (draft.entityType === 'team' ? 'netRtg' : 'minutes');
    const opt = getScoutingMetricOption(nextMetric);
    updateDraft({
      conditionType,
      metric: nextMetric,
      threshold: opt.defaultThreshold[conditionType],
    });
  };

  const handleMetricChange = (metric: ScoutingMetricKey) => {
    const opt = getScoutingMetricOption(metric);
    updateDraft({
      metric,
      threshold: opt.defaultThreshold[draft.conditionType],
      comparator:
        metric === 'defRtg' || metric === 'turnovers' || metric === 'pointsAgainst'
          ? 'lte'
          : 'gte',
    });
  };

  const openNewRuleEditor = () => {
    setDraft(createInitialDraft(watchlistIds.size > 0));
    setEntitySearch('');
    setIsEditorOpen(true);
  };

  const openEditRuleEditor = (rule: ScoutingRule) => {
    setDraft({
      id: rule.id,
      name: rule.name,
      customNameTouched: true,
      enabled: rule.enabled,
      entityType: rule.entityType,
      scope: rule.scope,
      targetEntityId: rule.targetEntityId || '',
      targetEntityLabel: rule.targetEntityLabel || '',
      conditionType: rule.conditionType,
      metric: rule.metric,
      comparator: rule.comparator,
      threshold: rule.threshold,
      windowSize: rule.windowSize,
      streakLength: rule.streakLength,
    });
    setEntitySearch('');
    setIsEditorOpen(true);
  };

  const handleSaveRule = () => {
    if (draft.scope === 'specific' && !draft.targetEntityId) {
      showFeedback(
        'err',
        `Selecciona un ${draft.entityType === 'player' ? 'jugador' : 'equipo'} concreto antes de guardar.`
      );
      return;
    }
    const cleanThreshold = Number(draft.threshold);
    if (!Number.isFinite(cleanThreshold)) {
      showFeedback('err', 'Introduce un umbral numérico válido.');
      return;
    }
    const finalName = (draft.name.trim() || buildSuggestedRuleName(draft)).slice(0, 80);
    const finalRule: ScoutingRule = {
      id: draft.id || `rule_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: finalName,
      enabled: draft.enabled,
      entityType: draft.entityType,
      scope: draft.scope,
      targetEntityId: draft.scope === 'specific' ? draft.targetEntityId : undefined,
      targetEntityLabel: draft.scope === 'specific' ? draft.targetEntityLabel : undefined,
      conditionType: draft.conditionType,
      metric: draft.metric,
      comparator: isTeamResultStreak ? 'gte' : draft.comparator,
      threshold: Math.round(cleanThreshold * 10) / 10,
      windowSize: draft.windowSize,
      streakLength: isTeamResultStreak
        ? Math.max(2, Math.min(10, Math.round(cleanThreshold)))
        : Math.max(2, Math.min(10, Math.round(draft.streakLength))),
      createdAt: draft.id
        ? rules.find((r) => r.id === draft.id)?.createdAt ?? Date.now()
        : Date.now(),
    };

    if (draft.id) {
      onChangeRules(rules.map((r) => (r.id === draft.id ? finalRule : r)));
      showFeedback('ok', `Regla «${finalRule.name}» actualizada.`);
    } else {
      onChangeRules([finalRule, ...rules]);
      showFeedback('ok', `Regla «${finalRule.name}» creada y activa.`);
    }
    setIsEditorOpen(false);
  };

  const handleTogglePreset = (presetId: string) => {
    const preset = SCOUTING_RULE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const sig = getRuleSignature(preset.rule);
    const existing = rules.find((r) => getRuleSignature(r) === sig);
    if (existing) {
      onChangeRules(rules.filter((r) => r.id !== existing.id));
      if (selectedRuleFilter === existing.id) setSelectedRuleFilter('all');
      showFeedback('ok', `Plantilla «${preset.label}» retirada.`);
      return;
    }
    const created: ScoutingRule = {
      ...preset.rule,
      id: `preset_${preset.id}_${Date.now()}`,
      createdAt: Date.now(),
    };
    onChangeRules([created, ...rules]);
    showFeedback('ok', `Plantilla «${preset.label}» activada en tu radar.`);
  };

  const handleToggleRuleEnabled = (ruleId: string) => {
    onChangeRules(
      rules.map((r) => (r.id === ruleId ? { ...r, enabled: !r.enabled } : r))
    );
  };

  const handleDeleteRule = (ruleId: string) => {
    const target = rules.find((r) => r.id === ruleId);
    onChangeRules(rules.filter((r) => r.id !== ruleId));
    if (selectedRuleFilter === ruleId) setSelectedRuleFilter('all');
    if (target) {
      showFeedback('ok', `Regla «${target.name}» eliminada.`);
    }
  };

  const handleExportJson = () => {
    if (rules.length === 0) {
      showFeedback('err', 'No tienes reglas guardadas todavía para exportar.');
      return;
    }
    const json = serializeScoutingRulesJson(rules);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `radarnba-reglas-scouting-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showFeedback('ok', `${rules.length} reglas exportadas a JSON.`);
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseImportedScoutingRulesJson(text);
      const currentSigs = new Set(rules.map((r) => getRuleSignature(r)));
      const uniqueNew = imported.filter((r) => !currentSigs.has(getRuleSignature(r)));
      if (uniqueNew.length === 0) {
        showFeedback('ok', 'Todas las reglas del archivo ya estaban presentes en tu lista.');
        return;
      }
      onChangeRules([...uniqueNew, ...rules]);
      showFeedback(
        'ok',
        `${uniqueNew.length} ${uniqueNew.length === 1 ? 'regla importada' : 'reglas importadas'} correctamente.`
      );
    } catch (err) {
      showFeedback(
        'err',
        err instanceof Error ? err.message : 'No se pudo leer el archivo JSON.'
      );
    }
  };

  const handleBuildMatchesPng = async () => {
    const topRows = filteredMatches.slice(0, 12);
    const activeFilterName =
      selectedRuleFilter === 'all'
        ? 'Todas las reglas activas'
        : rules.find((r) => r.id === selectedRuleFilter)?.name || 'Regla seleccionada';

    return buildTableSnapshotBlob({
      filename: `radarnba-scouting-alertas-${new Date().toISOString().slice(0, 10)}.png`,
      categoryTag: `MI NBA · SCOUTING PERSONALIZADO · ${seasonLabel}`,
      title: 'Radar de Reglas de Scouting Activas',
      subtitle: `${activeFilterName} · ${filteredMatches.length} alertas disparadas sobre ${activeRulesCount} reglas activas`,
      entityColumnLabel: 'Jugador / Equipo',
      entityColumnWeight: 2.2,
      showRank: true,
      kpis: [
        { label: 'Reglas activas', value: String(activeRulesCount), tone: 'sky' },
        { label: 'Alertas disparadas', value: String(filteredMatches.length), tone: 'accent' },
        {
          label: 'En Mi NBA',
          value: String(filteredMatches.filter((m) => m.isInWatchlist).length),
          tone: 'positive',
        },
      ],
      columns: [
        { key: 'rule', label: 'Regla', align: 'left', widthWeight: 1.8 },
        { key: 'signal', label: 'Señal detectada', align: 'left', widthWeight: 2.1 },
        { key: 'value', label: 'Valor', align: 'right', widthWeight: 0.9 },
        { key: 'delta', label: 'vs Temp.', align: 'right', widthWeight: 0.9 },
      ],
      rows: topRows.map((m, idx) => ({
        rank: idx + 1,
        teamAbbr: m.teamAbbr,
        entityName: m.entityName,
        entitySubtext:
          m.entityType === 'player'
            ? `${m.teamAbbr}${m.position ? ` · ${m.position}` : ''}${m.isInWatchlist ? ' · ★ Mi NBA' : ''}`
            : `${m.teamAbbr} · Equipo${m.isInWatchlist ? ' · ★ Mi NBA' : ''}`,
        cells: {
          rule: { text: m.ruleName, tone: 'neutral' },
          signal: {
            text: m.headline,
            subtext: m.detail,
            tone: m.severity === 'high' ? 'accent' : 'sky',
          },
          value: {
            text: Number.isInteger(m.value) ? String(m.value) : m.value.toFixed(1),
            tone: 'neutral',
          },
          delta: {
            text:
              m.deltaValue === null
                ? '—'
                : `${m.deltaValue > 0 ? '+' : ''}${m.deltaValue.toFixed(1)}`,
            tone:
              m.deltaValue === null
                ? 'muted'
                : m.deltaValue > 0
                ? 'positive'
                : m.deltaValue < 0
                ? 'negative'
                : 'neutral',
          },
        },
      })),
      editorialVerdict: topRows[0]
        ? `Alerta principal: ${topRows[0].entityName} (${topRows[0].teamAbbr}) — ${topRows[0].headline}.`
        : 'Radar personalizado de reglas de scouting en RadarNBA.',
    });
  };

  const getHoverProps = (entityType: ScoutingEntityType, id: string, name: string) => ({
    onMouseEnter: (e: MouseEvent<HTMLElement>) =>
      showPreview({ type: entityType, id, name }, e.currentTarget),
    onMouseLeave: () => hidePreview(),
    onFocus: (e: FocusEvent<HTMLElement>) =>
      showPreview({ type: entityType, id, name }, e.currentTarget),
    onBlur: () => hidePreview(),
  });

  const currentMetricOpt = getScoutingMetricOption(draft.metric);

  return (
    <div className="space-y-6">
      {/* Header & Action Bar */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <BellRing className="w-4 h-4 text-orange-400 shrink-0" />
              <h3 className="font-display text-lg font-bold text-slate-100">
                Reglas de Scouting Personalizadas
              </h3>
            </div>
            <p className="text-xs text-slate-400">
              Define condiciones de rachas, promedios recientes (L3/L5/L10) o saltos de rol sobre tus favoritos o toda la NBA. Se evalúan automáticamente con cada actualización.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => (isEditorOpen ? setIsEditorOpen(false) : openNewRuleEditor())}
              className="min-h-[34px] px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {isEditorOpen ? (
                <>
                  <X className="w-3.5 h-3.5 shrink-0" />
                  <span>Cerrar editor</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>Nueva regla</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => openBrowserNotificationsModal()}
              title="Activar o configurar notificaciones nativas del navegador para tus reglas de scouting"
              className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-[#1E293B] bg-[#0B1120] hover:bg-[#182338] hover:border-orange-500/45 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <BellRing className="w-3.5 h-3.5 text-orange-400 shrink-0" />
              <span className="hidden sm:inline">Avisos navegador</span>
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              disabled={rules.length === 0}
              title="Descargar copia de seguridad de tus reglas en JSON"
              className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-[#1E293B] bg-[#0B1120] hover:bg-[#182338] text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="hidden sm:inline">Exportar JSON</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Importar reglas desde un archivo JSON guardado"
              className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-[#1E293B] bg-[#0B1120] hover:bg-[#182338] text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="hidden sm:inline">Importar JSON</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleImportFile(e)}
              className="hidden"
            />

            <ExportImageButton
              onBuildImage={handleBuildMatchesPng}
              disabled={filteredMatches.length === 0}
              label="PNG Alertas"
              title="Exportar alertas de scouting activas en imagen PNG (Claro u Oscuro)"
            />
          </div>
        </div>

        {/* Inline Feedback Notice */}
        {feedback && (
          <div
            role="status"
            className={`px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 ${
              feedback.tone === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Cerrar aviso"
              className="opacity-75 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Quick 1-Click Presets */}
        <div className="pt-3 border-t border-[#1E293B] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              Plantillas rápidas de scouting (1 clic)
            </span>
            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
              {activeRulesCount} {activeRulesCount === 1 ? 'regla activa' : 'reglas activas'} · {matches.length}{' '}
              {matches.length === 1 ? 'alerta' : 'alertas'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {SCOUTING_RULE_PRESETS.map((preset) => {
              const isAdded = existingSignatures.has(getRuleSignature(preset.rule));
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleTogglePreset(preset.id)}
                  className={`text-left p-2.5 rounded-lg border transition-colors flex items-start justify-between gap-2.5 ${
                    isAdded
                      ? 'bg-orange-500/10 border-orange-500/40 text-slate-100'
                      : 'bg-[#0B1120] border-[#1E293B] hover:bg-[#182338] text-slate-200'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{preset.label}</div>
                    <div className="text-[11px] text-slate-400 line-clamp-2 mt-0.5 leading-snug">
                      {preset.description}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 mt-0.5 text-[11px] font-semibold inline-flex items-center gap-1 ${
                      isAdded ? 'text-orange-300' : 'text-slate-400'
                    }`}
                  >
                    {isAdded ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Activa</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        <span>Activar</span>
                      </>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Collapsible Rule Builder / Editor */}
      {isEditorOpen && (
        <div className="bg-[#131C2E] border border-orange-500/40 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#1E293B]">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-orange-400" />
              <h4 className="font-display text-sm sm:text-base font-bold text-slate-100">
                {draft.id ? 'Editar regla de scouting' : 'Crear regla personalizada'}
              </h4>
            </div>
            <span className="text-xs font-mono tabular-nums text-sky-300">
              {draftLiveMatchCount === 0
                ? '0 coincidencias hoy'
                : `${draftLiveMatchCount} ${
                    draftLiveMatchCount === 1 ? 'alerta hoy' : 'alertas hoy'
                  }`}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Entity Type */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                1. Tipo de entidad
              </label>
              <div className="grid grid-cols-2 gap-1.5 bg-[#0B1120] p-1 rounded-lg border border-[#1E293B]">
                {(
                  [
                    { key: 'player', label: 'Jugador' },
                    { key: 'team', label: 'Equipo' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => handleEntityTypeChange(opt.key)}
                    className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      draft.entityType === opt.key
                        ? 'bg-orange-500 text-slate-950'
                        : 'text-slate-300 hover:bg-[#182338]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Scope */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                2. Alcance de vigilancia
              </label>
              <select
                value={draft.scope}
                onChange={(e) => {
                  const scope = e.target.value as ScoutingRuleScope;
                  updateDraft({
                    scope,
                    targetEntityId: scope === 'specific' ? draft.targetEntityId : '',
                    targetEntityLabel: scope === 'specific' ? draft.targetEntityLabel : '',
                  });
                }}
                className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#0B1120] border border-[#1E293B] text-xs text-slate-100 focus:outline-none focus:border-orange-500"
              >
                <option value="watchlist">Mi NBA (solo mis favoritos ★)</option>
                <option value="all">Toda la liga NBA (radar global)</option>
                <option value="specific">
                  {draft.entityType === 'player' ? 'Jugador concreto...' : 'Equipo concreto...'}
                </option>
              </select>
            </div>

            {/* Condition Type */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                3. Tipo de condición
              </label>
              <select
                value={draft.conditionType}
                onChange={(e) => handleConditionChange(e.target.value as ScoutingConditionType)}
                className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#0B1120] border border-[#1E293B] text-xs text-slate-100 focus:outline-none focus:border-orange-500"
              >
                <option value="streak">Racha consecutiva (2–10 PJ)</option>
                <option value="windowAvg">Promedio reciente (L3 / L5 / L10)</option>
                <option value="roleDelta">Cambio de rol vs temporada (Δ L3/L5/L10)</option>
              </select>
            </div>

            {/* Specific Entity Picker (conditional) */}
            {draft.scope === 'specific' && (
              <div className="md:col-span-2 lg:col-span-3 space-y-2 p-3 rounded-lg bg-[#0B1120] border border-[#1E293B]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Seleccionar {draft.entityType === 'player' ? 'jugador' : 'equipo'} objetivo
                  </label>
                  {draft.targetEntityId && (
                    <span className="text-xs font-semibold text-orange-300">
                      Seleccionado: {draft.targetEntityLabel}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={entitySearch}
                    onChange={(e) => setEntitySearch(e.target.value)}
                    placeholder={
                      draft.entityType === 'player'
                        ? 'Buscar jugador por nombre o equipo (ej. Wembanyama, BOS)...'
                        : 'Buscar franquicia (ej. Celtics, OKC)...'
                    }
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#131C2E] border border-[#1E293B] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5">
                  {searchableEntities.map((item) => {
                    const selected = draft.targetEntityId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() =>
                          updateDraft({
                            targetEntityId: item.id,
                            targetEntityLabel: item.label,
                          })
                        }
                        className={`px-2.5 py-1.5 rounded-md border text-left text-xs flex items-center gap-2 transition-colors ${
                          selected
                            ? 'bg-orange-500/15 border-orange-500 text-slate-100'
                            : 'bg-[#131C2E] border-[#1E293B] hover:bg-[#182338] text-slate-300'
                        }`}
                      >
                        <TeamLogo abbr={item.teamAbbr} size="xs" />
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{item.label}</div>
                          <div className="text-[10px] text-slate-400 truncate">{item.sub}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Metric */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                4. Métrica
              </label>
              <select
                value={draft.metric}
                onChange={(e) => handleMetricChange(e.target.value as ScoutingMetricKey)}
                className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#0B1120] border border-[#1E293B] text-xs text-slate-100 focus:outline-none focus:border-orange-500"
              >
                {availableMetrics.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Comparator & Threshold */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                5. {isTeamResultStreak ? 'Mínimo de partidos seguidos' : 'Umbral objetivo'}
              </label>
              <div className="flex items-center gap-2">
                {!isTeamResultStreak && (
                  <div className="inline-flex rounded-lg border border-[#1E293B] bg-[#0B1120] p-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateDraft({ comparator: 'gte' })}
                      className={`px-2.5 py-1 text-xs font-mono font-bold rounded-md transition-colors ${
                        draft.comparator === 'gte'
                          ? 'bg-orange-500 text-slate-950'
                          : 'text-slate-300 hover:bg-[#182338]'
                      }`}
                      title="Mayor o igual que"
                    >
                      ≥
                    </button>
                    <button
                      type="button"
                      onClick={() => updateDraft({ comparator: 'lte' })}
                      className={`px-2.5 py-1 text-xs font-mono font-bold rounded-md transition-colors ${
                        draft.comparator === 'lte'
                          ? 'bg-orange-500 text-slate-950'
                          : 'text-slate-300 hover:bg-[#182338]'
                      }`}
                      title="Menor o igual que"
                    >
                      ≤
                    </button>
                  </div>
                )}
                <div className="relative flex-1">
                  <input
                    type="number"
                    step={currentMetricOpt.step}
                    min={isTeamResultStreak ? 2 : -150}
                    max={isTeamResultStreak ? 15 : 150}
                    value={Number.isFinite(draft.threshold) ? draft.threshold : ''}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      updateDraft({ threshold: Number.isFinite(v) ? v : 0 });
                    }}
                    className="w-full min-h-[36px] pl-3 pr-14 py-1.5 rounded-lg bg-[#0B1120] border border-[#1E293B] text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-orange-500"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-slate-400 pointer-events-none">
                    {currentMetricOpt.unit}
                  </span>
                </div>
              </div>
            </div>

            {/* Window Size OR Streak Length */}
            {!isTeamResultStreak && (
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                  6. {draft.conditionType === 'streak' ? 'Duración de la racha' : 'Ventana reciente'}
                </label>
                {draft.conditionType === 'streak' ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={2}
                      max={10}
                      step={1}
                      value={draft.streakLength}
                      onChange={(e) =>
                        updateDraft({ streakLength: Math.max(2, Math.min(10, Number(e.target.value))) })
                      }
                      className="flex-1 accent-orange-500"
                    />
                    <span className="min-w-[68px] text-right font-mono tabular-nums text-xs font-semibold text-slate-200">
                      {draft.streakLength} PJ seg.
                    </span>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-1.5 bg-[#0B1120] p-1 rounded-lg border border-[#1E293B]">
                    {([3, 5, 10] as ScoutingWindowSize[]).map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => updateDraft({ windowSize: w })}
                        className={`py-1.5 text-xs font-mono font-semibold rounded-md transition-colors ${
                          draft.windowSize === w
                            ? 'bg-orange-500 text-slate-950'
                            : 'text-slate-300 hover:bg-[#182338]'
                        }`}
                      >
                        L{w}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Custom Rule Name */}
            <div className="md:col-span-2 lg:col-span-3 space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                Nombre de la regla
              </label>
              <input
                type="text"
                maxLength={80}
                value={draft.name}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    name: e.target.value,
                    customNameTouched: true,
                  }))
                }
                placeholder="Ej. Despegue de minutos en segunda unidad..."
                className="w-full min-h-[36px] px-3 py-1.5 rounded-lg bg-[#0B1120] border border-[#1E293B] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-orange-500"
              />
            </div>
          </div>

          {/* Live Formula Preview & Save Buttons */}
          <div className="pt-3 border-t border-[#1E293B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-300">
              <span className="text-slate-500 mr-1.5">Fórmula:</span>
              <span className="font-mono text-slate-200">
                {formatScoutingRuleFormula(draftPreviewRule)}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="min-h-[34px] px-3 py-1.5 rounded-lg border border-[#1E293B] bg-[#0B1120] hover:bg-[#182338] text-xs font-medium text-slate-300 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveRule}
                className="min-h-[34px] px-4 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-semibold transition-colors"
              >
                {draft.id ? 'Guardar cambios' : 'Guardar regla'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Split: Active Alerts Feed + Configured Rules List */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left/Primary Column: Triggered Alerts Today */}
        <section className="xl:col-span-7 bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#1E293B] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-base font-bold text-slate-100">
                  Alertas disparadas hoy
                </h4>
                <p className="text-[11px] text-slate-400">
                  Coincidencias ordenadas por prioridad (tus favoritos de Mi NBA primero)
                </p>
              </div>
              <span className="font-mono tabular-nums text-xs font-semibold text-orange-300">
                {filteredMatches.length}{' '}
                {filteredMatches.length === 1 ? 'coincidencia' : 'coincidencias'}
              </span>
            </div>

            {/* Feed Filters */}
            {matches.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedRuleFilter}
                  onChange={(e) => setSelectedRuleFilter(e.target.value)}
                  aria-label="Filtrar alertas por regla"
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#0B1120] border border-[#1E293B] text-xs text-slate-200 focus:outline-none focus:border-orange-500 max-w-full sm:max-w-[260px]"
                >
                  <option value="all">Todas las reglas ({matches.length})</option>
                  {rules.map((r) => {
                    const cnt = matchesCountByRule.get(r.id) ?? 0;
                    return (
                      <option key={r.id} value={r.id}>
                        {r.name} ({cnt})
                      </option>
                    );
                  })}
                </select>

                <div className="inline-flex rounded-lg border border-[#1E293B] bg-[#0B1120] p-0.5 text-[11px]">
                  {(
                    [
                      { key: 'all', label: 'Todos' },
                      { key: 'player', label: 'Jugadores' },
                      { key: 'team', label: 'Equipos' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setEntityTypeFilter(tab.key)}
                      className={`px-2 py-1 rounded-md font-medium transition-colors ${
                        entityTypeFilter === tab.key
                          ? 'bg-[#182338] text-slate-100'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {matches.some((m) => !m.isInWatchlist) && (
                  <button
                    type="button"
                    onClick={() => setOnlyOutsideWatchlist((v) => !v)}
                    className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                      onlyOutsideWatchlist
                        ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                        : 'bg-[#0B1120] border-[#1E293B] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Solo descubrimientos NBA
                  </button>
                )}
              </div>
            )}
          </div>

          {rules.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm font-medium text-slate-200">
                Aún no tienes reglas de scouting configuradas
              </p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Activa cualquiera de las plantillas rápidas de arriba con un clic o crea tu propia regla personalizada para vigilar rachas, minutos o eficiencia.
              </p>
              <button
                type="button"
                onClick={openNewRuleEditor}
                className="min-h-[34px] px-3.5 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Crear primera regla</span>
              </button>
            </div>
          ) : filteredMatches.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-200">
                Ninguna alerta coincide con el filtro actual
              </p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                {watchlistIds.size === 0 &&
                rules.some((r) => r.enabled && r.scope === 'watchlist')
                  ? 'Tienes reglas configuradas sobre «Mi NBA», pero todavía no has marcado favoritos con estrella. Añade favoritos o cambia el alcance a «Toda la liga NBA».'
                  : 'Tus reglas están vigilando activamente. Cuando un jugador o equipo cruce los umbrales tras la siguiente jornada aparecerá aquí.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#1E293B]">
              {filteredMatches.slice(0, 40).map((m) => {
                const entityKey = `${m.entityType}:${m.entityId}`;
                return (
                  <div
                    key={m.id}
                    className="p-3.5 sm:px-5 hover:bg-[#182338]/70 transition-colors flex items-start justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="pt-0.5 shrink-0">
                        {m.entityType === 'player' ? (
                          <PlayerAvatar
                            playerId={m.entityId}
                            name={m.entityName}
                            teamAbbr={m.teamAbbr}
                            size="sm"
                          />
                        ) : (
                          <TeamLogo abbr={m.teamAbbr} size="sm" />
                        )}
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <button
                            type="button"
                            onClick={() => onInspectEntity(m.entityType, m.entityId)}
                            {...getHoverProps(m.entityType, m.entityId, m.entityName)}
                            className="font-semibold text-sm text-slate-100 hover:text-orange-400 transition-colors inline-flex items-center gap-1 text-left"
                          >
                            <span>{m.entityName}</span>
                            <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          </button>
                          <span className="text-[11px] font-mono text-slate-400">
                            {m.teamAbbr}
                            {m.position ? ` · ${m.position}` : ''}
                          </span>
                          <span className="text-[11px] text-slate-500">· {m.ruleName}</span>
                        </div>

                        <div
                          className={`text-xs font-semibold font-mono tabular-nums ${
                            m.severity === 'high' ? 'text-orange-300' : 'text-sky-300'
                          }`}
                        >
                          {m.headline}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                          {m.detail}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleWatchlist(entityKey)}
                        title={
                          m.isInWatchlist
                            ? 'En tu lista Mi NBA (clic para quitar)'
                            : 'Añadir a tu lista Mi NBA ★'
                        }
                        aria-label={
                          m.isInWatchlist ? 'Quitar de Mi NBA' : 'Añadir a Mi NBA'
                        }
                        className={`p-1.5 rounded-lg border transition-colors ${
                          m.isInWatchlist
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
                            : 'bg-[#0B1120] border-[#1E293B] text-slate-400 hover:text-amber-300 hover:border-amber-500/40'
                        }`}
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${m.isInWatchlist ? 'fill-amber-400' : ''}`}
                        />
                      </button>
                    </div>
                  </div>
                );
              })}
              {filteredMatches.length > 40 && (
                <div className="px-5 py-2.5 text-[11px] text-slate-400 text-center">
                  Mostrando las 40 alertas prioritarias de {filteredMatches.length} totales. Filtra por regla para acotar la vista.
                </div>
              )}
            </div>
          )}
        </section>

        {/* Right Column: Configured Rules Manager */}
        <section className="xl:col-span-5 bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#1E293B] flex items-center justify-between gap-2">
            <div>
              <h4 className="font-display text-base font-bold text-slate-100">
                Mis reglas configuradas
              </h4>
              <p className="text-[11px] text-slate-400">
                Guardadas en tu dispositivo · Pausa, edita o filtra cada condición
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs text-slate-400">
              {rules.length} {rules.length === 1 ? 'regla' : 'reglas'}
            </span>
          </div>

          {rules.length === 0 ? (
            <div className="p-6 text-xs text-slate-400 text-center">
              Tu panel de reglas está vacío. Usa las plantillas rápidas o pulsa «Nueva regla».
            </div>
          ) : (
            <div className="divide-y divide-[#1E293B]">
              {rules.map((rule) => {
                const hitCount = matchesCountByRule.get(rule.id) ?? 0;
                const isSelected = selectedRuleFilter === rule.id;
                return (
                  <div
                    key={rule.id}
                    className={`p-3.5 sm:px-4 transition-colors space-y-2 ${
                      !rule.enabled
                        ? 'opacity-55'
                        : isSelected
                        ? 'bg-orange-500/5'
                        : 'hover:bg-[#182338]/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedRuleFilter((curr) =>
                            curr === rule.id ? 'all' : rule.id
                          )
                        }
                        className="text-left min-w-0 flex-1"
                        title="Filtrar alertas de esta regla"
                      >
                        <div className="text-xs font-semibold text-slate-100 truncate">
                          {rule.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 mt-0.5 leading-snug">
                          {formatScoutingRuleFormula(rule)}
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleRuleEnabled(rule.id)}
                          role="switch"
                          aria-checked={rule.enabled}
                          title={rule.enabled ? 'Pausar regla' : 'Activar regla'}
                          className={`w-8 h-4.5 rounded-full transition-colors relative p-0.5 ${
                            rule.enabled ? 'bg-emerald-500' : 'bg-slate-600'
                          }`}
                        >
                          <span
                            className={`block w-3.5 h-3.5 rounded-full bg-white transition-transform ${
                              rule.enabled ? 'translate-x-3.5' : 'translate-x-0'
                            }`}
                          />
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditRuleEditor(rule)}
                          title="Editar regla"
                          aria-label={`Editar regla ${rule.name}`}
                          className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-[#182338] transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteRule(rule.id)}
                          title="Eliminar regla"
                          aria-label={`Eliminar regla ${rule.name}`}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-500">
                        {rule.enabled ? 'Vigilancia activa' : 'En pausa'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedRuleFilter((curr) =>
                            curr === rule.id ? 'all' : rule.id
                          )
                        }
                        className={`font-mono tabular-nums font-semibold ${
                          hitCount > 0 ? 'text-orange-300 hover:underline' : 'text-slate-500'
                        }`}
                      >
                        {hitCount} {hitCount === 1 ? 'alerta hoy' : 'alertas hoy'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
