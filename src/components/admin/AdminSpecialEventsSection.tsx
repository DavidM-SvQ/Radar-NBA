import { useMemo, useState } from 'react';
import {
  CalendarDays,
  Eye,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  SpecialEventDynamicAnchors,
  SpecialEventId,
  SpecialEventOverridesMap,
  SpecialEventThemeMode,
} from '../../types/nba';
import {
  SPECIAL_EVENTS_CATALOG,
  SPECIAL_EVENT_IDS,
  detectAutoSpecialEvent,
  formatResolvedWindowLabelEs,
  getEventActiveDaysCount,
  getEventTimelineStatus,
  resolveSpecialEventSchedule,
  type SpecialEventTimelineStatus,
} from '../../utils/specialEventsTheme';
import { getEasternTodayIso } from '../../utils/staticSchedule';
import { SpecialEventPixelSprite } from '../SpecialEventPixelArt';

type EventFilterId = 'all' | 'active' | 'upcoming' | 'customized' | 'disabled';

interface AdminSpecialEventsSectionProps {
  draftMode: SpecialEventThemeMode;
  draftPixelArt: boolean;
  draftOverrides: SpecialEventOverridesMap;
  dynamicAnchors?: SpecialEventDynamicAnchors;
  saving: boolean;
  isPreviewing: boolean;
  previewMode: SpecialEventThemeMode | null;
  onChangeMode: (nextMode: SpecialEventThemeMode) => void;
  onChangePixelArt: (nextPixelArt: boolean) => void;
  onChangeOverrides: (nextOverrides: SpecialEventOverridesMap) => void;
  onStartPreview: (
    mode: SpecialEventThemeMode,
    pixelArt: boolean,
    overrides?: SpecialEventOverridesMap
  ) => void;
  onClearPreview: () => void;
}

const STATUS_META: Record<
  SpecialEventTimelineStatus,
  { label: string; textClass: string }
> = {
  active: { label: 'Activo hoy', textClass: 'text-emerald-400 font-semibold' },
  upcoming: { label: 'Próximo', textClass: 'text-sky-300 font-medium' },
  ended: { label: 'Finalizado', textClass: 'text-slate-400' },
  disabled: { label: 'Desactivado', textClass: 'text-rose-400 font-medium' },
};

const SOURCE_LABELS = {
  admin_override: 'Personalizado Admin',
  nba_live: 'Auto NBA (resultados)',
  calendar_default: 'Calendario oficial 26-27',
} as const;

export function AdminSpecialEventsSection({
  draftMode,
  draftPixelArt,
  draftOverrides,
  dynamicAnchors,
  saving,
  isPreviewing,
  previewMode,
  onChangeMode,
  onChangePixelArt,
  onChangeOverrides,
  onStartPreview,
  onClearPreview,
}: AdminSpecialEventsSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<EventFilterId>('all');

  const todayEtIso = getEasternTodayIso();

  const schedule = useMemo(
    () => resolveSpecialEventSchedule(draftOverrides, dynamicAnchors),
    [draftOverrides, dynamicAnchors]
  );

  const detectedTodayId = useMemo(
    () => detectAutoSpecialEvent(todayEtIso, draftOverrides, dynamicAnchors),
    [todayEtIso, draftOverrides, dynamicAnchors]
  );

  const counts = useMemo(() => {
    let active = 0;
    let upcoming = 0;
    let customized = 0;
    let disabled = 0;
    for (const id of SPECIAL_EVENT_IDS) {
      const win = schedule[id];
      const st = getEventTimelineStatus(win, todayEtIso);
      if (st === 'active') active += 1;
      if (st === 'upcoming') upcoming += 1;
      if (st === 'disabled') disabled += 1;
      if (win.isCustomized) customized += 1;
    }
    return {
      total: SPECIAL_EVENT_IDS.length,
      active,
      upcoming,
      customized,
      disabled,
    };
  }, [schedule, todayEtIso]);

  const filteredIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SPECIAL_EVENT_IDS.filter((id) => {
      const meta = SPECIAL_EVENTS_CATALOG[id];
      const win = schedule[id];
      const st = getEventTimelineStatus(win, todayEtIso);

      if (statusFilter === 'active' && st !== 'active') return false;
      if (statusFilter === 'upcoming' && st !== 'upcoming') return false;
      if (statusFilter === 'customized' && !win.isCustomized) return false;
      if (statusFilter === 'disabled' && st !== 'disabled') return false;

      if (!q) return true;
      return (
        meta.shortLabel.toLowerCase().includes(q) ||
        meta.title.toLowerCase().includes(q) ||
        meta.category.toLowerCase().includes(q) ||
        meta.visualChangesSummary.toLowerCase().includes(q) ||
        meta.autoRuleDescription.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, statusFilter, schedule, todayEtIso]);

  const updateEventOverride = (
    eventId: SpecialEventId,
    updater: (
      current: SpecialEventOverridesMap[SpecialEventId] | undefined
    ) => SpecialEventOverridesMap[SpecialEventId] | undefined
  ) => {
    const next: SpecialEventOverridesMap = { ...draftOverrides };
    const updatedEntry = updater(next[eventId]);
    if (
      !updatedEntry ||
      (updatedEntry.enabled === undefined &&
        !updatedEntry.startDate &&
        !updatedEntry.endDate)
    ) {
      delete next[eventId];
    } else {
      next[eventId] = updatedEntry;
    }
    onChangeOverrides(next);
    if (isPreviewing && previewMode === 'auto') {
      onStartPreview('auto', draftPixelArt, next);
    }
  };

  const handleToggleEnabled = (eventId: SpecialEventId) => {
    const currentlyEnabled = schedule[eventId].enabled;
    updateEventOverride(eventId, (cur) => {
      const nextEnabled = !currentlyEnabled;
      const base = { ...(cur || {}) };
      if (nextEnabled) {
        delete base.enabled;
      } else {
        base.enabled = false;
      }
      return base;
    });
  };

  const handleDateChange = (
    eventId: SpecialEventId,
    field: 'startDate' | 'endDate',
    value: string
  ) => {
    const trimmed = value.trim();
    const win = schedule[eventId];
    updateEventOverride(eventId, (cur) => {
      const base = { ...(cur || {}) };
      if (!trimmed) {
        delete base.startDate;
        delete base.endDate;
        return base;
      }
      const nextStart = field === 'startDate' ? trimmed : base.startDate || win.startDate;
      const nextEnd = field === 'endDate' ? trimmed : base.endDate || win.endDate;
      if (field === 'startDate' && nextStart > nextEnd) {
        base.startDate = nextStart;
        base.endDate = nextStart;
      } else if (field === 'endDate' && nextEnd < nextStart) {
        base.startDate = nextEnd;
        base.endDate = nextEnd;
      } else {
        base.startDate = nextStart;
        base.endDate = nextEnd;
      }
      return base;
    });
  };

  const handleResetEvent = (eventId: SpecialEventId) => {
    updateEventOverride(eventId, () => undefined);
  };

  const handleResetAllOverrides = () => {
    onChangeOverrides({});
    if (isPreviewing && previewMode === 'auto') {
      onStartPreview('auto', draftPixelArt, {});
    }
  };

  const handleSelectMode = (nextMode: SpecialEventThemeMode) => {
    onChangeMode(nextMode);
    if (isPreviewing) {
      onStartPreview(nextMode, draftPixelArt, draftOverrides);
    }
  };

  const liveDetectionSourceLabel =
    dynamicAnchors?.liveSource === 'nba_schedule_live'
      ? 'Calendario oficial NBA en vivo'
      : dynamicAnchors?.liveSource === 'nba_snapshot'
      ? 'Snapshot oficial NBA + calendario 26-27'
      : 'Calendario oficial 2026-27';

  return (
    <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg overflow-hidden">
      {/* Header & Global Controls */}
      <div className="p-4 space-y-3 border-b border-[#1E293B]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <h4 className="text-xs font-semibold text-slate-100">
                Eventos Especiales NBA, Calendario Dinámico y Pixel Art
              </h4>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Gestiona los {counts.total} eventos del curso NBA. La Copa NBA y las rondas de Playoffs se sincronizan automáticamente con los partidos reales, y puedes editar fechas o activar/desactivar cualquier evento individualmente.
              </p>
            </div>
          </div>

          <div className="text-[11px] font-mono tabular-nums text-right shrink-0 space-y-0.5">
            <div className="text-amber-300 font-medium">
              Hoy (ET): {todayEtIso} ·{' '}
              {detectedTodayId
                ? SPECIAL_EVENTS_CATALOG[detectedTodayId].shortLabel
                : 'Temporada regular'}
            </div>
            <div className="text-[10px] text-slate-400">
              Fuente dinámica: {liveDetectionSourceLabel}
            </div>
          </div>
        </div>

        {/* Global Mode Bar + Pixel Art + Live Preview */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[#131C2E] border border-[#1E293B]">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSelectMode('auto')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  draftMode === 'auto'
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Automático
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSelectMode('off')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  draftMode === 'off'
                    ? 'bg-slate-200 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Desactivado
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <label
                htmlFor="admin-special-event-force-select"
                className="text-[11px] text-slate-400 whitespace-nowrap"
              >
                Forzar evento:
              </label>
              <select
                id="admin-special-event-force-select"
                disabled={saving}
                value={draftMode !== 'auto' && draftMode !== 'off' ? draftMode : ''}
                onChange={(e) => {
                  const val = e.target.value;
                  handleSelectMode(
                    val ? (val as SpecialEventId) : 'auto'
                  );
                }}
                className="bg-[#131C2E] border border-[#1E293B] text-slate-200 text-xs rounded-lg px-2.5 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <option value="">Ninguno (usar modo automático)</option>
                {SPECIAL_EVENT_IDS.map((evId) => (
                  <option key={evId} value={evId}>
                    {SPECIAL_EVENTS_CATALOG[evId].shortLabel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={draftPixelArt}
                disabled={saving}
                onChange={(e) => {
                  const nextVal = e.target.checked;
                  onChangePixelArt(nextVal);
                  if (isPreviewing) {
                    onStartPreview(
                      previewMode ?? draftMode,
                      nextVal,
                      draftOverrides
                    );
                  }
                }}
                className="w-4 h-4 rounded accent-amber-400"
              />
              <span className="text-xs font-medium text-slate-200 whitespace-nowrap">
                Sprites Pixel Art
              </span>
            </label>

            <button
              type="button"
              onClick={() =>
                onStartPreview(draftMode, draftPixelArt, draftOverrides)
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#131C2E] hover:bg-[#1C2A44] text-amber-300 border border-amber-500/40 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isPreviewing ? 'Actualizar vista previa' : 'Vista previa actual'}
              </span>
            </button>

            {isPreviewing && (
              <button
                type="button"
                onClick={onClearPreview}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/35 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
              >
                <X className="w-3.5 h-3.5 shrink-0" />
                <span>Salir</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Filter & Summary Bar */}
      <div className="px-4 py-2.5 bg-[#0F172A]/70 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar evento o cambio..."
              className="pl-8 pr-3 py-1.5 w-52 sm:w-60 bg-[#0B1120] border border-[#1E293B] rounded-lg text-xs text-slate-200 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            />
          </div>

          <div className="inline-flex items-center gap-1 p-0.5 bg-[#0B1120] border border-[#1E293B] rounded-lg overflow-x-auto max-w-full">
            {(
              [
                { id: 'all', label: `Todos (${counts.total})` },
                { id: 'active', label: `Activos hoy (${counts.active})` },
                { id: 'upcoming', label: `Próximos (${counts.upcoming})` },
                { id: 'customized', label: `Editados (${counts.customized})` },
                { id: 'disabled', label: `Off (${counts.disabled})` },
              ] as Array<{ id: EventFilterId; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap font-mono tabular-nums ${
                  statusFilter === tab.id
                    ? 'bg-[#1E293B] text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-slate-400">
          <span className="font-mono tabular-nums hidden md:inline">
            Prioridad automática: Override Admin · Auto NBA · Calendario 26-27
          </span>
          {counts.customized > 0 && (
            <button
              type="button"
              disabled={saving}
              onClick={handleResetAllOverrides}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-300 hover:text-amber-200 whitespace-nowrap disabled:opacity-50"
            >
              <RotateCcw className="w-3 h-3 shrink-0" />
              <span>Restaurar todos ({counts.customized})</span>
            </button>
          )}
        </div>
      </div>

      {/* Detailed Events Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[860px]">
          <thead>
            <tr className="border-b border-[#1E293B] bg-[#0B1120] text-[11px] font-semibold text-slate-400">
              <th className="py-2.5 pl-4 pr-3 w-[25%]">Evento y regla automática</th>
              <th className="py-2.5 px-3 w-[27%]">Cambio visual en la web</th>
              <th className="py-2.5 px-3 w-[26%]">Fechas activas (ET · Desde / Hasta)</th>
              <th className="py-2.5 px-3 w-[11%]">Estado</th>
              <th className="py-2.5 pl-3 pr-4 w-[11%] text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B] text-xs">
            {filteredIds.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-400 text-xs">
                  No hay eventos que coincidan con el filtro seleccionado.
                </td>
              </tr>
            ) : (
              filteredIds.map((eventId) => {
                const meta = SPECIAL_EVENTS_CATALOG[eventId];
                const win = schedule[eventId];
                const status = getEventTimelineStatus(win, todayEtIso);
                const statusInfo = STATUS_META[status];
                const activeDays = getEventActiveDaysCount(win);
                const isPreviewingThis = isPreviewing && previewMode === eventId;
                const isForced = draftMode === eventId;
                const isMultiStopAuto = Boolean(
                  win.activeDates && win.activeDates.length > 1
                );

                return (
                  <tr
                    key={eventId}
                    className={`transition-colors ${
                      status === 'active'
                        ? 'bg-emerald-500/[0.04] hover:bg-emerald-500/[0.07]'
                        : !win.enabled
                        ? 'opacity-60 hover:opacity-85 hover:bg-[#131C2E]/40'
                        : 'hover:bg-[#131C2E]/50'
                    }`}
                  >
                    {/* Col 1: Sprite + Title + Rule */}
                    <td className="py-3 pl-4 pr-3 align-top">
                      <div className="flex items-start gap-2.5">
                        <div className="w-8 h-8 rounded-md bg-[#131C2E] border border-[#1E293B] flex items-center justify-center shrink-0 mt-0.5">
                          <SpecialEventPixelSprite eventId={eventId} size={22} />
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-slate-100">
                              {meta.shortLabel}
                            </span>
                            {isForced && (
                              <span className="text-[10px] font-mono text-amber-300">
                                · Forzado
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {meta.category}
                            <span className="mx-1 text-slate-600" aria-hidden="true">·</span>
                            Prioridad {meta.priority}
                          </div>
                          <p className="text-[11px] text-slate-500 leading-snug">
                            {meta.autoRuleDescription}
                          </p>
                        </div>
                      </div>
                    </td>

                    {/* Col 2: Visual Changes Applied */}
                    <td className="py-3 px-3 align-top">
                      <div className="space-y-1.5">
                        <div
                          className={`h-[3px] w-24 rounded-full ${meta.hairlineClass}`}
                          title="Gradiente de la línea superior 2 px"
                        />
                        <p className="text-[11px] text-slate-300 leading-relaxed">
                          {meta.visualChangesSummary}
                        </p>
                      </div>
                    </td>

                    {/* Col 3: Editable Date Range (Desde / Hasta) */}
                    <td className="py-3 px-3 align-top">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="date"
                            aria-label={`Fecha desde para ${meta.shortLabel}`}
                            disabled={saving}
                            value={win.startDate}
                            onChange={(e) =>
                              handleDateChange(eventId, 'startDate', e.target.value)
                            }
                            className="bg-[#131C2E] border border-[#1E293B] hover:border-slate-600 text-slate-200 text-[11px] font-mono tabular-nums rounded px-2 py-1 w-[124px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                          />
                          <span className="text-slate-500 text-[11px]">→</span>
                          <input
                            type="date"
                            aria-label={`Fecha hasta para ${meta.shortLabel}`}
                            disabled={saving}
                            value={win.endDate}
                            onChange={(e) =>
                              handleDateChange(eventId, 'endDate', e.target.value)
                            }
                            className="bg-[#131C2E] border border-[#1E293B] hover:border-slate-600 text-slate-200 text-[11px] font-mono tabular-nums rounded px-2 py-1 w-[124px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                          />
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span className="text-slate-300">
                            {isMultiStopAuto
                              ? `${activeDays} sedes (${formatResolvedWindowLabelEs(win)})`
                              : `${activeDays} ${activeDays === 1 ? 'día' : 'días'}`}
                          </span>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span
                            className={
                              win.source === 'admin_override'
                                ? 'text-amber-300'
                                : win.source === 'nba_live'
                                ? 'text-emerald-400'
                                : 'text-slate-400'
                            }
                          >
                            {SOURCE_LABELS[win.source]}
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* Col 4: Timeline Status */}
                    <td className="py-3 px-3 align-top">
                      <div className="space-y-1">
                        <div className={`text-xs ${statusInfo.textClass}`}>
                          {statusInfo.label}
                        </div>
                        <div className="text-[10px] text-slate-500 leading-snug">
                          {win.source === 'admin_override'
                            ? `Auto: ${win.defaultStartDate}${
                                win.defaultEndDate !== win.defaultStartDate
                                  ? ` → ${win.defaultEndDate}`
                                  : ''
                              }`
                            : win.sourceDetail}
                        </div>
                      </div>
                    </td>

                    {/* Col 5: Actions (Toggle + Preview + Reset) */}
                    <td className="py-3 pl-3 pr-4 align-top">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleToggleEnabled(eventId)}
                          title={
                            win.enabled
                              ? 'Desactivar este evento en modo automático'
                              : 'Activar este evento en modo automático'
                          }
                          aria-pressed={win.enabled}
                          className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                            win.enabled
                              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/20'
                              : 'bg-[#131C2E] border-[#1E293B] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {win.enabled ? 'On' : 'Off'}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            isPreviewingThis
                              ? onClearPreview()
                              : onStartPreview(eventId, draftPixelArt, draftOverrides)
                          }
                          title={
                            isPreviewingThis
                              ? 'Salir de la vista previa'
                              : `Ver vista previa en vivo de ${meta.shortLabel}`
                          }
                          className={`p-1.5 rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                            isPreviewingThis
                              ? 'bg-amber-400 text-slate-950 border-amber-300'
                              : 'bg-[#131C2E] border-[#1E293B] text-slate-300 hover:text-amber-300 hover:border-amber-500/40'
                          }`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        {win.isCustomized && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleResetEvent(eventId)}
                            title="Restaurar fechas y estado automáticos"
                            className="p-1.5 rounded border bg-[#131C2E] border-[#1E293B] text-slate-400 hover:text-amber-300 hover:border-amber-500/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Subtle footer note */}
      <div className="px-4 py-2.5 border-t border-[#1E293B] bg-[#0F172A]/40 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <CalendarDays className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span>
            Todas las ventanas se evalúan en hora oficial del Este (ET). Pulsa <strong className="text-slate-200">Guardar configuración web</strong> arriba para aplicar los cambios a todos los usuarios.
          </span>
        </span>
      </div>
    </div>
  );
}
