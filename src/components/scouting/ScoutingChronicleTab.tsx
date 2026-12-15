import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Clock,
  ExternalLink,
  FileText,
  Info,
  MessageSquareQuote,
  RefreshCw,
  Shield,
  Target,
  Zap,
} from 'lucide-react';
import type {
  GameInactiveOrDnpItem,
  GameNarrativePayload,
  GameOfficialReportData,
  GameShotMapPayload,
  ShotZoneId,
} from '../../types/nba';
import {
  renderEditorialParagraphs,
  renderHighlightedInline,
} from '../editorialTextRenderers';
import { NbaBlueprintTrackingPanel } from '../NbaBlueprintTrackingPanel';
import { PlayerAvatar, TeamLogo } from '../NbaVisuals';
import {
  formatAbsenceDetailNote,
  getAbsenceStatusMeta,
} from './scoutingHelpers';
import { ScoutingNextGamesSection } from './ScoutingNextGamesSection';
import { ChronicleShotMapPreviewCard } from '../shotmap/ChronicleShotMapPreviewCard';
import { useThemeStyle } from '../../context/ThemeStyleContext';

export interface ScoutingChronicleTabProps {
  eventId: string;
  report: GameOfficialReportData;
  narrative: GameNarrativePayload | null;
  loadingNarrative: boolean;
  narrativeError: string | null;
  onRetryNarrative: () => void;
  shotMap?: GameShotMapPayload | null;
  loadingShotMap?: boolean;
  shotMapError?: string | null;
  onRetryShotMap?: () => void;
  onOpenShotMapTab?: (zoneId?: ShotZoneId | null) => void;
  onClose: () => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
}

function ClosingLineupInfoButton() {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    flipAbove: boolean;
  } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);

  const updatePosition = () => {
    if (!btnRef.current || typeof window === 'undefined') return;
    const rect = btnRef.current.getBoundingClientRect();
    const tooltipWidth = Math.min(312, window.innerWidth - 24);
    const left = Math.max(
      12,
      Math.min(window.innerWidth - tooltipWidth - 12, rect.left - 8)
    );
    const spaceBelow = window.innerHeight - rect.bottom;
    const flipAbove = spaceBelow < 220 && rect.top > spaceBelow;
    const rawTop = flipAbove ? rect.top - 8 : rect.bottom + 8;
    const top = flipAbove
      ? Math.max(16, rawTop)
      : Math.min(window.innerHeight - 24, rawTop);
    setCoords({ top, left, flipAbove });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (
        (target && btnRef.current?.contains(target)) ||
        (target && popRef.current?.contains(target))
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onScrollOrResize = () => setOpen(false);

    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside, { passive: true });
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label="Explicación de quintetos de cierre"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          updatePosition();
          setOpen((prev) => !prev);
        }}
        className={`inline-flex items-center justify-center p-1 rounded-md transition-colors shrink-0 touch-manipulation focus:outline-none focus-visible:ring-1 focus-visible:ring-orange-400 ${
          open
            ? 'text-orange-400 bg-orange-500/10'
            : 'text-slate-400 hover:text-orange-400 active:text-orange-400'
        }`}
      >
        <Info className="w-3.5 h-3.5" />
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popRef}
            role="dialog"
            aria-label="¿Qué es el quinteto de cierre?"
            onClick={(e) => e.stopPropagation()}
            style={{
              top: coords.top,
              left: coords.left,
              transform: coords.flipAbove ? 'translateY(-100%)' : undefined,
            }}
            className="fixed z-[95] w-[312px] max-w-[calc(100vw-24px)] p-3.5 rounded-xl bg-[#0B1120]/98 backdrop-blur-md border border-[#283548] shadow-2xl text-left"
          >
            <p className="text-xs font-semibold text-orange-400 leading-snug">
              ¿Qué es el quinteto de cierre?
            </p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-200 font-normal">
              Son los{' '}
              <span className="text-slate-100 font-medium">
                5 jugadores de cada equipo que estaban en pista al sonar la bocina final
              </span>{' '}
              (0:00 del último cuarto o de la última prórroga).
            </p>
            <p className="mt-1.5 pt-1.5 border-t border-[#1E293B] text-[11px] leading-relaxed text-slate-300 font-normal">
              <span className="text-orange-300 font-medium">Cómo se obtiene: </span>
              Se parte de los cinco titulares iniciales y se reconstruyen todas las
              sustituciones oficiales del Play-by-Play hasta el final. En partidos ya
              sentenciados antes del cierre reflejará a la unidad de rotación que acabó
              el encuentro.
            </p>
          </div>,
          document.body
        )}
    </>
  );
}

export function ScoutingChronicleTab({
  eventId,
  report,
  narrative,
  loadingNarrative,
  narrativeError,
  onRetryNarrative,
  shotMap = null,
  loadingShotMap = false,
  shotMapError = null,
  onRetryShotMap,
  onOpenShotMapTab,
  onClose,
  onInspectEntity,
}: ScoutingChronicleTabProps) {
  const { isV3 } = useThemeStyle();
  const [absenceFilter, setAbsenceFilter] = useState<
    'all' | 'injury' | 'in_game' | 'technical'
  >('all');

  useEffect(() => {
    setAbsenceFilter('all');
  }, [eventId]);

  // Combine all absences and in-game setbacks across both sides with explicit classification counts
  const allIncidencesAndAbsences = useMemo(() => {
    if (!report) return [];
    const list: Array<{ teamAbbr: string; item: GameInactiveOrDnpItem }> = [];
    for (const item of report.away.absencesAndDnp) {
      list.push({ teamAbbr: report.away.abbr, item });
    }
    for (const item of report.home.absencesAndDnp) {
      list.push({ teamAbbr: report.home.abbr, item });
    }
    list.sort(
      (a, b) =>
        (a.item.priorityRank ?? 8) - (b.item.priorityRank ?? 8) ||
        (b.item.ptsAvg ?? 0) - (a.item.ptsAvg ?? 0)
    );
    return list;
  }, [report]);

  const absenceSummary = useMemo(() => {
    let injuredOrMedicalCount = 0;
    let foulOutCount = 0;
    let inGameSetbackCount = 0;
    let technicalCount = 0;
    let restOrOtherCount = 0;

    for (const { item } of allIncidencesAndAbsences) {
      if (item.statusType === 'coach_decision' || item.statusType === 'gleague') {
        technicalCount++;
      } else if (item.statusType === 'foul_out') {
        foulOutCount++;
      } else if (item.statusType === 'in_game_setback') {
        inGameSetbackCount++;
      } else if (item.statusType === 'injury' || !item.statusType) {
        injuredOrMedicalCount++;
      } else {
        restOrOtherCount++;
      }
    }

    const inGameCount = foulOutCount + inGameSetbackCount;
    const medicalOnlyTotal = injuredOrMedicalCount + restOrOtherCount;

    const filtered = allIncidencesAndAbsences.filter(({ item }) => {
      if (absenceFilter === 'injury') {
        return (
          item.statusType === 'injury' ||
          item.statusType === 'rest' ||
          item.statusType === 'suspension_personal' ||
          !item.statusType
        );
      }
      if (absenceFilter === 'in_game') {
        return (
          item.statusType === 'foul_out' ||
          item.statusType === 'in_game_setback'
        );
      }
      if (absenceFilter === 'technical') {
        return (
          item.statusType === 'coach_decision' ||
          item.statusType === 'gleague'
        );
      }
      return true;
    });

    return {
      injuredOrMedicalCount,
      foulOutCount,
      inGameSetbackCount,
      inGameCount,
      technicalCount,
      restOrOtherCount,
      medicalOnlyTotal,
      filtered,
    };
  }, [allIncidencesAndAbsences, absenceFilter]);

  const gameHighlightEntities = useMemo(() => {
    if (!report) return [];
    const set = new Set<string>();
    for (const side of [report.away, report.home]) {
      if (side.name) set.add(side.name);
      if (side.shortName) set.add(side.shortName);
      for (const p of [...side.starters, ...side.bench]) {
        if (p.name) {
          set.add(p.name);
          if (p.jersey) set.add(`#${p.jersey} ${p.name}`);
        }
        if (p.shortName && p.shortName.length >= 5) {
          set.add(p.shortName);
        }
      }
      for (const a of side.absencesAndDnp) {
        if (a.name) {
          set.add(a.name);
          if (a.jersey) set.add(`#${a.jersey} ${a.name}`);
        }
      }
    }
    return Array.from(set);
  }, [report]);

  return (
                <article className="bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg p-5 sm:p-7 space-y-7">
                  {loadingNarrative && !narrative ? (
                    <div className="space-y-5">
                      <div className="flex items-center gap-2 text-xs text-orange-400">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>
                          Redactando crónica periodística e informe táctico de scouting...
                        </span>
                      </div>
                      <div className="space-y-2.5 animate-pulse max-w-3xl">
                        <div className="h-7 w-4/5 bg-[#1E293B] rounded" />
                        <div className="h-4 w-full bg-[#1E293B] rounded" />
                        <div className="h-4 w-10/12 bg-[#1E293B] rounded" />
                      </div>
                    </div>
                  ) : (
                    <>
                      {narrativeError && !narrative && (
                        <div className="bg-[#0B1120]/80 border border-rose-500/35 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                          <span className="text-rose-300">{narrativeError}</span>
                          <button
                            type="button"
                            onClick={() => {
                              onRetryNarrative();
                            }}
                            className="min-h-[34px] px-3.5 py-1.5 font-semibold bg-orange-500 text-slate-950 rounded-lg hover:bg-orange-400 transition-colors whitespace-nowrap"
                          >
                            Reintentar crónica
                          </button>
                        </div>
                      )}

                      {/* EDITORIAL FRONT-PAGE MASTHEAD */}
                      {narrative && (
                        <header className="space-y-2.5 border-b border-[#1E293B] pb-4 sm:pb-5">
                          {/* Compact Mobile-Friendly Metadata Bar: Tipo, Hora y Tiempo */}
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] sm:text-xs text-slate-300 font-mono">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] sm:text-xs font-semibold bg-orange-500/10 text-orange-400 border border-orange-500/30 font-sans">
                              <FileText className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-orange-400 shrink-0" />
                              <span className="hidden sm:inline">
                                {narrative.engineMode === 'gemini_search'
                                  ? 'Crónica Periodística con IA (Gemini)'
                                  : 'Crónica Determinista de Partido'}
                              </span>
                              <span className="sm:hidden">
                                {narrative.engineMode === 'gemini_search' ? 'Crónica IA' : 'Crónica Determinista'}
                              </span>

                              {narrative.engineMode !== 'gemini_search' && (
                                <span
                                  className="group/diag relative inline-flex items-center ml-0.5 cursor-help"
                                  tabIndex={0}
                                  aria-label="Motivo de la crónica determinista"
                                >
                                  <AlertTriangle className="w-3 h-3 text-amber-400 hover:text-amber-200 transition-colors shrink-0" />
                                  <span
                                    role="tooltip"
                                    className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-72 sm:w-80 p-2.5 rounded-lg bg-slate-900/95 text-slate-200 border border-amber-500/40 shadow-2xl text-[11px] leading-relaxed font-normal opacity-0 group-hover/diag:opacity-100 group-focus-within/diag:opacity-100 transition-opacity z-50 backdrop-blur-md"
                                  >
                                    <span className="block font-semibold text-amber-300 mb-1">
                                      {narrative.missingApiKey
                                        ? 'Falta GEMINI_API_KEY en el entorno'
                                        : narrative.quotaExhausted || narrative.fallbackReason === 'quota_exhausted_429'
                                        ? 'Límite de cuota diaria alcanzado (Free Tier)'
                                        : narrative.overload503 || String(narrative.fallbackReason || '').startsWith('overload_503')
                                        ? 'Alta demanda temporal en Gemini'
                                        : 'Agotado tiempo de respuesta de IA'}
                                    </span>
                                    {narrative.missingApiKey
                                      ? 'El backend no detecta la variable GEMINI_API_KEY en este entorno de ejecución.'
                                      : narrative.quotaExhausted || narrative.fallbackReason === 'quota_exhausted_429'
                                      ? 'Se alcanzó el límite diario de peticiones para este modelo Gemini en el Free Tier de Google AI Studio.'
                                      : narrative.overload503 || String(narrative.fallbackReason || '').startsWith('overload_503')
                                      ? 'Los modelos de Gemini experimentaron un pico puntual de demanda (503). Se muestra esta crónica determinista de respaldo sin pérdida de datos; puedes pulsar "Reintentar con IA" en unos segundos.'
                                      : 'La llamada a los modelos de Gemini agotó el tiempo de espera o la API no respondió a tiempo. Se muestra esta crónica determinista de respaldo sin pérdida de datos.'}
                                    <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-900/95" />
                                  </span>
                                </span>
                              )}
                            </span>

                            {narrative.engineMode !== 'gemini_search' && (
                              <button
                                type="button"
                                disabled={loadingNarrative}
                                onClick={() => {
                                  onRetryNarrative();
                                }}
                                className="inline-flex items-center gap-1.5 min-h-[28px] px-2.5 py-0.5 rounded-md text-[11px] font-sans font-semibold bg-orange-500 hover:bg-orange-400 text-slate-950 disabled:opacity-60 transition-colors whitespace-nowrap"
                              >
                                <RefreshCw className={`w-3 h-3 shrink-0 ${loadingNarrative ? 'animate-spin' : ''}`} />
                                <span>{loadingNarrative ? 'Generando con IA...' : 'Reintentar con IA'}</span>
                              </button>
                            )}

                            <span className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-md bg-slate-800/80 text-slate-300 border border-slate-700/60">
                              <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="hidden sm:inline">Hora: </span>
                              <span>
                                {new Date(narrative.generatedAt || Date.now()).toLocaleTimeString('es-ES', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </span>

                            <span className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-md bg-slate-800/80 text-slate-300 border border-slate-700/60">
                              <Zap className="w-3 h-3 text-orange-400 shrink-0" />
                              <span className="hidden sm:inline">Tiempo: </span>
                              <span>{narrative.generationTimeMs ? `${(narrative.generationTimeMs / 1000).toFixed(1)}s` : '0.9s'}</span>
                            </span>

                            {narrative.chronicleVersion && (
                              <span className="text-[11px] font-mono text-slate-400">
                                <span aria-hidden="true" className="mr-1.5 text-slate-600">·</span>
                                <span
                                  className={
                                    narrative.chronicleVersion === 'v2_tactical'
                                      ? 'text-orange-300 font-semibold'
                                      : 'text-slate-300'
                                  }
                                >
                                  {narrative.chronicleVersion === 'v2_tactical'
                                    ? 'v2 Táctica'
                                    : 'v1 Clásica'}
                                </span>
                              </span>
                            )}

                            {(narrative.archiveMeta || report.archiveMeta) && (
                              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                                <span aria-hidden="true" className="mr-1.5 text-slate-600">·</span>
                                <span
                                  className={
                                    (narrative.archiveMeta || report.archiveMeta)?.status === 'sealed'
                                      ? 'text-emerald-400'
                                      : 'text-sky-400'
                                  }
                                >
                                  {(narrative.archiveMeta || report.archiveMeta)?.status === 'sealed'
                                    ? 'Archivo sellado'
                                    : 'Archivo consolidado'}
                                </span>
                              </span>
                            )}

                            <span className="hidden md:inline text-slate-400 font-mono text-[11px] ml-auto">
                              {report.arenaName}, {report.arenaCity} · {report.attendanceFormatted}
                            </span>
                          </div>

                          <h3 className="font-display text-xl sm:text-2xl lg:text-[26px] font-bold text-slate-100 leading-tight w-full">
                            {narrative.pressHeadline}
                          </h3>

                          <p className="text-sm sm:text-base text-slate-200 leading-relaxed w-full font-medium text-justify hyphens-auto">
                            {renderHighlightedInline(
                              narrative.pressLead,
                              gameHighlightEntities
                            )}
                          </p>

                          {/* NEW v2 BLOCK: 3 CLAVES TÁCTICAS DEL PARTIDO */}
                          {Array.isArray(narrative.tacticalKeys) &&
                            narrative.tacticalKeys.length > 0 && (
                              <div className="pt-3 space-y-2">
                                <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                                  3 Claves Tácticas · Por qué se decidió el partido
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                  {narrative.tacticalKeys.slice(0, 3).map((tk, idx) => (
                                    <div
                                      key={`${tk.title}-${idx}`}
                                      className="rounded-lg bg-[#0B1120]/90 border border-[#1E293B] p-3.5 space-y-1.5"
                                    >
                                      <div className="flex items-baseline gap-2">
                                        <span className="font-mono tabular-nums text-[10px] font-bold text-orange-400 shrink-0">
                                          0{idx + 1}
                                        </span>
                                        <h5 className="text-xs font-bold text-slate-100 leading-snug">
                                          {tk.title}
                                        </h5>
                                      </div>
                                      <p className="text-xs text-slate-300 leading-relaxed">
                                        {renderHighlightedInline(
                                          tk.summary,
                                          gameHighlightEntities
                                        )}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                        </header>
                      )}

                      {/* SECTION 01: GUION Y PUNTO DE QUIEBRE */}
                      {narrative && (
                        <section
                          id="match-sec-flow"
                          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
                        >
                          <div className={`lg:col-span-8 space-y-2.5 ${isV3 ? 'v3-editorial-prose' : ''}`}>
                            <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                              01 · Desarrollo del Encuentro
                            </p>
                            <h4 className="font-display text-base sm:text-lg font-bold text-slate-100">
                              Guion y Punto de Quiebre
                            </h4>
                            {Array.isArray(report.heroicClinchers) &&
                              report.heroicClinchers.length > 0 && (
                                <div className="space-y-1.5">
                                  {report.heroicClinchers.map((hc, hcIdx) => {
                                    const isBB = hc.shotType === 'buzzer_beater';
                                    return (
                                      <div
                                        key={hc.id || `${hc.shotType}-${hcIdx}`}
                                        className={`flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border px-2.5 py-1.5 text-xs leading-snug ${
                                          isBB
                                            ? 'bg-orange-500/10 border-orange-500/35 text-orange-100'
                                            : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-100'
                                        }`}
                                      >
                                        <span
                                          className={`inline-flex items-center gap-1.5 font-semibold ${
                                            isBB ? 'text-orange-300' : 'text-emerald-300'
                                          }`}
                                        >
                                          {isBB ? (
                                            <Zap className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                                          ) : (
                                            <Target className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                          )}
                                          <span>
                                            {isBB
                                              ? 'Buzzer Beater sobre la bocina'
                                              : 'Game Winner decisivo'}
                                          </span>
                                        </span>
                                        <span className="font-mono text-[11px] text-slate-300">
                                          ({isBB ? `0.0s · reloj ${hc.clock}` : hc.clock} · {hc.periodLabel})
                                        </span>
                                        <span className="text-slate-500" aria-hidden="true">
                                          ·
                                        </span>
                                        <span className="font-semibold text-white">
                                          {hc.jersey ? `#${hc.jersey} ` : ''}
                                          {hc.playerName} ({hc.teamAbbr})
                                        </span>
                                        {hc.actionEs ? (
                                          <span className="text-slate-300">— {hc.actionEs}</span>
                                        ) : null}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            {renderEditorialParagraphs(narrative.gameFlowSection, {
                              dropCap: true,
                              highlightEntities: gameHighlightEntities,
                            })}
                          </div>

                          <aside className="lg:col-span-4 bg-[#0B1120]/80 border border-[#1E293B] rounded-lg p-4 space-y-3">
                            <div className="flex items-center justify-between gap-2 border-b border-[#1E293B] pb-2">
                              <span className="text-xs font-semibold text-slate-200">
                                Radiografía del Guion
                              </span>
                              <span className="font-mono tabular-nums text-[11px] text-orange-300">
                                {report.away.score}-{report.home.score}
                              </span>
                            </div>

                            <dl className="divide-y divide-[#1E293B]/70 text-xs">
                              <div className="py-2 flex items-center justify-between gap-2">
                                <dt className="text-slate-400">Tramo decisivo</dt>
                                <dd className="font-mono tabular-nums font-semibold text-orange-300 text-right">
                                  {report.decisivePeriodLabel}
                                </dd>
                              </div>
                              {report.leadChanges !== null && (
                                <div className="py-2 flex items-center justify-between gap-2">
                                  <dt className="text-slate-400">Cambios / Empates</dt>
                                  <dd className="font-mono tabular-nums text-slate-200">
                                    {report.leadChanges} líd. · {report.timesTied ?? 0} emp.
                                  </dd>
                                </div>
                              )}
                              <div className="pt-2 flex items-center justify-between gap-2">
                                <dt className="text-slate-400">Ritmo (Pace)</dt>
                                <dd className="font-mono tabular-nums text-slate-200">
                                  {report.away.totals.pace.toFixed(1)} pos.
                                </dd>
                              </div>
                            </dl>
                          </aside>
                        </section>
                      )}

                      {/* SECTION 02: PIZARRA, AJUSTES Y DEDICATED PARTE DE BAJAS E INCIDENCIAS CARD */}
                      {narrative && (
                        <section
                          id="match-sec-chalkboard"
                          className="pt-6 border-t border-[#1E293B] grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
                        >
                          <div className="lg:col-span-8 space-y-3">
                            <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                              02 · Lectura Táctica del Scout
                            </p>
                            <h4 className="font-display text-base sm:text-lg font-bold text-slate-100">
                              Pizarra, Ajustes y Rotación
                            </h4>
                            {renderEditorialParagraphs(narrative.chalkboardSection, {
                              highlightEntities: gameHighlightEntities,
                            })}
                            {narrative.dynamicSpotlight && (
                              <div className="pt-3 border-t border-[#1E293B]/70 space-y-1.5">
                                <h5 className="text-sm font-semibold text-orange-300">
                                  Foco Especial · {narrative.dynamicSpotlight.title}
                                </h5>
                                {renderEditorialParagraphs(
                                  narrative.dynamicSpotlight.body,
                                  {
                                    highlightEntities: gameHighlightEntities,
                                  }
                                )}
                              </div>
                            )}
                          </div>

                          {/* Dedicated Side Card: Parte de Bajas, Lesiones vs Decisión Técnica e Incidencias */}
                          <aside className="lg:col-span-4 bg-[#0B1120]/80 border border-[#1E293B] rounded-lg p-4 space-y-3">
                            <div className="space-y-1.5 border-b border-[#1E293B] pb-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-100">
                                  Parte de Bajas e Incidencias
                                </span>
                                <span className="text-[10px] text-slate-400 font-mono tabular-nums">
                                  Acta NBA oficial
                                </span>
                              </div>

                              {allIncidencesAndAbsences.length > 0 && (
                                <p className="text-[11px] font-mono tabular-nums text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                  {absenceSummary.injuredOrMedicalCount > 0 && (
                                    <span className="text-rose-400 font-medium">
                                      {absenceSummary.injuredOrMedicalCount}{' '}
                                      {absenceSummary.injuredOrMedicalCount === 1
                                        ? 'lesionado'
                                        : 'lesionados'}
                                    </span>
                                  )}
                                  {absenceSummary.foulOutCount > 0 && (
                                    <>
                                      {absenceSummary.injuredOrMedicalCount > 0 && (
                                        <span aria-hidden="true">·</span>
                                      )}
                                      <span className="text-orange-400 font-medium">
                                        {absenceSummary.foulOutCount}{' '}
                                        {absenceSummary.foulOutCount === 1
                                          ? 'expulsado'
                                          : 'expulsados'}
                                      </span>
                                    </>
                                  )}
                                  {absenceSummary.inGameSetbackCount > 0 && (
                                    <>
                                      {(absenceSummary.injuredOrMedicalCount > 0 ||
                                        absenceSummary.foulOutCount > 0) && (
                                        <span aria-hidden="true">·</span>
                                      )}
                                      <span className="text-amber-300 font-medium">
                                        {absenceSummary.inGameSetbackCount}{' '}
                                        {absenceSummary.inGameSetbackCount === 1
                                          ? 'percance en pista'
                                          : 'percances en pista'}
                                      </span>
                                    </>
                                  )}
                                  {absenceSummary.restOrOtherCount > 0 && (
                                    <>
                                      {(absenceSummary.injuredOrMedicalCount > 0 ||
                                        absenceSummary.inGameCount > 0) && (
                                        <span aria-hidden="true">·</span>
                                      )}
                                      <span className="text-amber-300">
                                        {absenceSummary.restOrOtherCount} descanso/otros
                                      </span>
                                    </>
                                  )}
                                  {absenceSummary.technicalCount > 0 && (
                                    <>
                                      {(absenceSummary.injuredOrMedicalCount > 0 ||
                                        absenceSummary.inGameCount > 0 ||
                                        absenceSummary.restOrOtherCount > 0) && (
                                        <span aria-hidden="true">·</span>
                                      )}
                                      <span className="text-slate-400">
                                        {absenceSummary.technicalCount} decisión técnica
                                      </span>
                                    </>
                                  )}
                                </p>
                              )}
                            </div>

                            {allIncidencesAndAbsences.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg">
                                {(
                                  [
                                    {
                                      id: 'all',
                                      label: `Todas (${allIncidencesAndAbsences.length})`,
                                    },
                                    {
                                      id: 'injury',
                                      label: `Lesión (${absenceSummary.medicalOnlyTotal})`,
                                    },
                                    {
                                      id: 'in_game',
                                      label: `${
                                        absenceSummary.inGameSetbackCount === 0 &&
                                        absenceSummary.foulOutCount > 0
                                          ? 'Expulsados'
                                          : 'En pista'
                                      } (${absenceSummary.inGameCount})`,
                                    },
                                    {
                                      id: 'technical',
                                      label: `Dec. técnica (${absenceSummary.technicalCount})`,
                                    },
                                  ] as const
                                ).map((tab) => (
                                  <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setAbsenceFilter(tab.id)}
                                    className={`flex-1 min-h-[28px] px-1.5 py-0.5 text-[10.5px] sm:text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                                      absenceFilter === tab.id
                                        ? 'bg-orange-500 text-slate-950 font-semibold'
                                        : 'text-slate-300 hover:text-white'
                                    }`}
                                  >
                                    {tab.label}
                                  </button>
                                ))}
                              </div>
                            )}

                            {allIncidencesAndAbsences.length === 0 ? (
                              <p className="text-xs text-slate-400 italic">
                                Sin bajas médicas, descartes técnicos ni incidencias en pista registrados en este encuentro.
                              </p>
                            ) : absenceSummary.filtered.length === 0 ? (
                              <div className="space-y-1.5 text-xs text-slate-400">
                                <p className="italic">
                                  {absenceFilter === 'injury'
                                    ? 'Sin bajas médicas ni descansos registrados en este encuentro.'
                                    : absenceFilter === 'in_game'
                                      ? 'Sin expulsados por faltas ni percances físicos en pista en este encuentro.'
                                      : 'Sin jugadores en esta categoría para este partido.'}
                                </p>
                                {absenceFilter !== 'all' && (
                                  <button
                                    type="button"
                                    onClick={() => setAbsenceFilter('all')}
                                    className="text-[11px] font-medium text-orange-400 hover:text-orange-300 underline underline-offset-2 transition-colors"
                                  >
                                    Ver todas las incidencias ({allIncidencesAndAbsences.length})
                                  </button>
                                )}
                              </div>
                            ) : (
                              <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                                {absenceSummary.filtered.map(({ teamAbbr, item }, idx) => {
                                  const meta = getAbsenceStatusMeta(item);
                                  const detailNote = formatAbsenceDetailNote(item);
                                  return (
                                    <div
                                      key={`${teamAbbr}-${item.jersey}-${item.name}-${idx}`}
                                      onClick={() => {
                                        if (item.playerId) {
                                          onClose();
                                          onInspectEntity('player', item.playerId);
                                        }
                                      }}
                                      className={`p-2.5 rounded border text-xs transition-colors ${
                                        meta.cardClass
                                      } ${
                                        item.playerId
                                          ? 'cursor-pointer hover:border-orange-500/40'
                                          : ''
                                      }`}
                                    >
                                      <div className="flex items-start gap-2.5">
                                        <div className="mt-0.5 shrink-0">
                                          <PlayerAvatar
                                            playerId={item.playerId}
                                            name={item.name}
                                            teamAbbr={teamAbbr}
                                            size="xs"
                                          />
                                        </div>

                                        <div className="min-w-0 flex-1 space-y-1">
                                          <div className="flex items-baseline justify-between gap-2">
                                            <p className="min-w-0 text-xs font-semibold text-slate-100 leading-snug break-words">
                                              <span className="font-mono tabular-nums text-slate-400 mr-1">
                                                #{item.jersey}
                                              </span>
                                              <span>{item.name}</span>
                                            </p>
                                            <span className="font-mono text-[10px] font-bold text-orange-400 shrink-0">
                                              {teamAbbr}
                                            </span>
                                          </div>

                                          <p className="text-[11px] leading-snug">
                                            <span
                                              className={`font-semibold ${meta.textClass}`}
                                            >
                                              {meta.label}
                                            </span>
                                            {detailNote && (
                                              <>
                                                <span
                                                  className="text-slate-500 mx-1.5"
                                                  aria-hidden="true"
                                                >
                                                  ·
                                                </span>
                                                <span
                                                  className={
                                                    meta.isTechnical
                                                      ? 'text-slate-400'
                                                      : 'text-slate-300'
                                                  }
                                                >
                                                  {detailNote}
                                                </span>
                                              </>
                                            )}
                                          </p>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </aside>
                        </section>
                      )}

                      {/* NEW v2 SECTION 02B: EMPAREJAMIENTOS, AJUSTES DE BANQUILLO & FOUR FACTORS */}
                      {narrative &&
                        (narrative.defensiveMatchupsSection ||
                          narrative.tacticalProfile ||
                          (narrative.officialTracking &&
                            (narrative.officialTracking.defensiveSpotlights.length > 0 ||
                              narrative.officialTracking.gravitySpotlights.length > 0 ||
                              narrative.officialTracking.leverageSpotlights.length > 0))) && (
                          <section
                            id="match-sec-defensive-matchups"
                            className="pt-6 border-t border-[#1E293B] space-y-5"
                          >
                            {(narrative.defensiveMatchupsSection || narrative.tacticalProfile) && (
                              <div
                                className={
                                  narrative.defensiveMatchupsSection
                                    ? 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'
                                    : 'space-y-3'
                                }
                              >
                                {narrative.defensiveMatchupsSection && (
                                  <div className="lg:col-span-8 space-y-3">
                                    <div className="flex items-center gap-2">
                                      <Shield className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                                      <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                                        02B · Emparejamientos y Ajustes de Banquillo
                                      </p>
                                    </div>
                                    <h4 className="font-display text-base sm:text-lg font-bold text-slate-100">
                                      Emparejamientos Defensivos y Ajustes de los Entrenadores
                                    </h4>
                                    {renderEditorialParagraphs(narrative.defensiveMatchupsSection, {
                                      highlightEntities: gameHighlightEntities,
                                    })}
                                  </div>
                                )}

                                {narrative.tacticalProfile && (
                                  <aside
                                    className={`${
                                      narrative.defensiveMatchupsSection ? 'lg:col-span-4' : 'w-full'
                                    } bg-[#0B1120]/80 border border-[#1E293B] rounded-lg p-4 ${
                                      narrative.defensiveMatchupsSection
                                        ? 'space-y-3.5'
                                        : 'grid grid-cols-1 md:grid-cols-12 gap-5 items-start'
                                    }`}
                                  >
                                    <div
                                      className={
                                        narrative.defensiveMatchupsSection
                                          ? 'space-y-3'
                                          : 'md:col-span-7 space-y-3'
                                      }
                                    >
                                      <div className="flex items-center justify-between gap-2 border-b border-[#1E293B] pb-2">
                                        <span className="text-xs font-semibold text-slate-100">
                                          Four Factors y Perfil de Tiro
                                        </span>
                                        <span className="font-mono tabular-nums text-[11px] text-slate-400">
                                          {narrative.tacticalProfile.away.abbr} vs{' '}
                                          {narrative.tacticalProfile.home.abbr}
                                        </span>
                                      </div>

                                      <div className="divide-y divide-[#1E293B]/70 text-xs">
                                        {[
                                          {
                                            label: 'eFG% (Tiro efectivo)',
                                            awayVal: narrative.tacticalProfile.away.efgPct,
                                            homeVal: narrative.tacticalProfile.home.efgPct,
                                            suffix: '%',
                                            lowerIsBetter: false,
                                          },
                                          {
                                            label: 'TOV% (% Pérdidas)',
                                            awayVal: narrative.tacticalProfile.away.tovPct,
                                            homeVal: narrative.tacticalProfile.home.tovPct,
                                            suffix: '%',
                                            lowerIsBetter: true,
                                          },
                                          {
                                            label: 'OREB% (Reb. ofensivo)',
                                            awayVal: narrative.tacticalProfile.away.orebPct,
                                            homeVal: narrative.tacticalProfile.home.orebPct,
                                            suffix: '%',
                                            lowerIsBetter: false,
                                          },
                                          {
                                            label: 'FTr (Ratio tiro libre)',
                                            awayVal: narrative.tacticalProfile.away.ftRate,
                                            homeVal: narrative.tacticalProfile.home.ftRate,
                                            suffix: '%',
                                            lowerIsBetter: false,
                                          },
                                          {
                                            label: 'AST% (Canastas asist.)',
                                            awayVal: narrative.tacticalProfile.away.astPct,
                                            homeVal: narrative.tacticalProfile.home.astPct,
                                            suffix: '%',
                                            lowerIsBetter: false,
                                          },
                                          {
                                            label: '3PAr (Volumen triple)',
                                            awayVal: narrative.tacticalProfile.away.threePointRatePct,
                                            homeVal: narrative.tacticalProfile.home.threePointRatePct,
                                            suffix: '%',
                                            lowerIsBetter: false,
                                            neutral: true,
                                          },
                                        ].map((row) => {
                                          const awayBetter =
                                            !row.neutral &&
                                            (row.lowerIsBetter
                                              ? row.awayVal < row.homeVal - 0.05
                                              : row.awayVal > row.homeVal + 0.05);
                                          const homeBetter =
                                            !row.neutral &&
                                            (row.lowerIsBetter
                                              ? row.homeVal < row.awayVal - 0.05
                                              : row.homeVal > row.awayVal + 0.05);
                                          return (
                                            <div
                                              key={row.label}
                                              className="py-1.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
                                            >
                                              <span className="text-[11px] text-slate-400">
                                                {row.label}
                                              </span>
                                              <div className="flex items-center gap-2 font-mono tabular-nums text-[11px]">
                                                <span
                                                  className={
                                                    awayBetter
                                                      ? 'text-emerald-300 font-semibold'
                                                      : 'text-slate-300'
                                                  }
                                                >
                                                  {row.awayVal.toFixed(1)}
                                                  {row.suffix}
                                                </span>
                                                <span className="text-slate-600">/</span>
                                                <span
                                                  className={
                                                    homeBetter
                                                      ? 'text-emerald-300 font-semibold'
                                                      : 'text-slate-300'
                                                  }
                                                >
                                                  {row.homeVal.toFixed(1)}
                                                  {row.suffix}
                                                </span>
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>

                                    <div
                                      className={`${
                                        narrative.defensiveMatchupsSection
                                          ? 'pt-2 border-t border-[#1E293B]'
                                          : 'md:col-span-5 md:border-l md:border-[#1E293B] md:pl-5'
                                      } space-y-2.5 text-[11px]`}
                                    >
                                      <div>
                                        <span className="text-slate-400">Factor decisivo: </span>
                                        <span className="font-semibold text-orange-300">
                                          {narrative.tacticalProfile.decisiveFactorLabel}
                                        </span>
                                      </div>

                                      {(narrative.tacticalProfile.closingLineupAway.length > 0 ||
                                        narrative.tacticalProfile.closingLineupHome.length > 0) && (
                                        <div className="space-y-1.5 pt-1.5 border-t border-[#1E293B]/60">
                                          <div className="flex items-center gap-1.5">
                                            <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">
                                              Quintetos de cierre
                                            </p>
                                            <ClosingLineupInfoButton />
                                          </div>
                                          {narrative.tacticalProfile.closingLineupAway.length > 0 && (
                                            <p className="text-slate-300 leading-snug">
                                              <span className="font-mono font-semibold text-orange-300 mr-1.5">
                                                {narrative.tacticalProfile.away.abbr}:
                                              </span>
                                              {narrative.tacticalProfile.closingLineupAway.join(', ')}
                                            </p>
                                          )}
                                          {narrative.tacticalProfile.closingLineupHome.length > 0 && (
                                            <p className="text-slate-300 leading-snug">
                                              <span className="font-mono font-semibold text-sky-300 mr-1.5">
                                                {narrative.tacticalProfile.home.abbr}:
                                              </span>
                                              {narrative.tacticalProfile.closingLineupHome.join(', ')}
                                            </p>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  </aside>
                                )}
                              </div>
                            )}

                            {narrative.officialTracking && (
                              <NbaBlueprintTrackingPanel
                                tracking={narrative.officialTracking}
                              />
                            )}
                          </section>
                        )}

                      {/* FASE 36: RESUMEN COMPACTO DEL MAPA DE DISPAROS POR ZONAS */}
                      {onOpenShotMapTab && (
                        <div className="pt-6 border-t border-[#1E293B]">
                          <ChronicleShotMapPreviewCard
                            shotMap={shotMap}
                            loading={loadingShotMap}
                            error={shotMapError}
                            onRetry={onRetryShotMap || (() => {})}
                            onOpenFullShotMap={onOpenShotMapTab}
                          />
                        </div>
                      )}

                      {/* SECTION 03: FACTOR X Y DUELO DE LÍDERES */}
                      {narrative && (
                        <section
                          id="match-sec-xfactor"
                          className="pt-6 border-t border-[#1E293B] grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
                        >
                          <div className="lg:col-span-8 space-y-2.5">
                            <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                              03 · Protagonistas en Pista
                            </p>
                            <h4 className="font-display text-base sm:text-lg font-bold text-slate-100">
                              Factor X y Duelo de Líderes
                            </h4>
                            {renderEditorialParagraphs(narrative.xFactorSection, {
                              highlightEntities: gameHighlightEntities,
                            })}
                          </div>

                          <aside className="lg:col-span-4 bg-[#0B1120]/80 border border-[#1E293B] rounded-lg p-4 space-y-3">
                            <div className="flex items-center justify-between gap-2 border-b border-[#1E293B] pb-2">
                              <span className="text-xs font-semibold text-slate-200">
                                Referencias del Partido
                              </span>
                            </div>

                            <div className="divide-y divide-[#1E293B]/70">
                              {[
                                {
                                  role: `Líder ${report.away.abbr}`,
                                  teamAbbr: report.away.abbr,
                                  entry: report.away.podium[0],
                                },
                                {
                                  role: `Líder ${report.home.abbr}`,
                                  teamAbbr: report.home.abbr,
                                  entry: report.home.podium[0],
                                },
                              ]
                                .filter((item) => Boolean(item.entry))
                                .map(({ role, teamAbbr, entry }) => (
                                  <div
                                    key={`${role}-${entry.playerId}`}
                                    className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onClose();
                                        onInspectEntity('player', entry.playerId);
                                      }}
                                      className="flex items-center gap-2.5 min-w-0 text-left hover:text-orange-300 transition-colors"
                                    >
                                      <PlayerAvatar
                                        playerId={entry.playerId}
                                        name={entry.name}
                                        teamAbbr={teamAbbr}
                                        showTeamBadge
                                        size="sm"
                                      />
                                      <div className="min-w-0">
                                        <p className="text-[11px] text-slate-400">{role}</p>
                                        <p className="text-xs font-semibold text-slate-100 leading-snug break-words">
                                          <span className="font-mono text-orange-300 mr-1">
                                            #{entry.jersey}
                                          </span>
                                          {entry.name}
                                        </p>
                                        <p className="font-mono tabular-nums text-[11px] text-slate-300">
                                          {entry.points} PTS · {entry.rebounds} REB · {entry.assists} AST
                                        </p>
                                      </div>
                                    </button>
                                  </div>
                                ))}
                            </div>
                          </aside>
                        </section>
                      )}

                      {/* SECTION 04: ESPAÑOLES (Clean Paragraphs/Cards per Player) */}
                      <section
                        id="match-sec-spanish"
                        className="pt-6 border-t border-[#1E293B] space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                              04 · Radar Español
                            </p>
                            <h4 className="font-display text-base sm:text-lg font-bold text-slate-100">
                              Españoles
                            </h4>
                          </div>
                          {report.spanishPlayersReport.hasSpanishPlayers && (
                            <span className="text-xs font-medium text-amber-300">
                              Presencia española registrada en acta
                            </span>
                          )}
                        </div>

                        {report.spanishPlayersReport.details.length > 0 ? (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {report.spanishPlayersReport.details.map((sp) => (
                              <button
                                key={sp.playerId}
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onInspectEntity('player', sp.playerId);
                                }}
                                className="p-3.5 rounded-lg border border-[#1E293B] bg-[#0B1120]/80 hover:border-orange-500/50 text-left transition-colors space-y-1 block w-full"
                              >
                                <div className="flex items-start gap-2.5">
                                  <PlayerAvatar
                                    playerId={sp.playerId}
                                    name={sp.name}
                                    teamAbbr={sp.teamAbbr}
                                    showTeamBadge
                                    size="sm"
                                  />
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex items-baseline justify-between gap-2">
                                      <p className="min-w-0 text-xs font-bold text-slate-100 leading-snug break-words">
                                        <span className="font-mono text-orange-300 mr-1">
                                          #{sp.jersey}
                                        </span>
                                        {sp.name} ({sp.teamAbbr})
                                      </p>
                                      <span className="text-[10px] font-semibold text-amber-300 shrink-0">
                                        {sp.played ? 'Participó' : 'Sin MIN'}
                                      </span>
                                    </div>
                                    <p className="font-mono tabular-nums text-xs text-slate-300 leading-relaxed">
                                      {sp.lineSummary}
                                    </p>
                                  </div>
                                </div>
                              </button>
                            ))}
                          </div>
                        ) : (
                          renderEditorialParagraphs(
                            narrative?.spanishSection || report.spanishPlayersReport.summaryLine,
                            { highlightEntities: gameHighlightEntities }
                          )
                        )}
                      </section>

                      {/* NEW v2 SECTION 04B (CONDITIONAL): VOCES DEL VESTUARIO */}
                      {narrative &&
                        Array.isArray(narrative.postgameQuotes) &&
                        narrative.postgameQuotes.length > 0 && (
                          <section
                            id="match-sec-quotes"
                            className="pt-6 border-t border-[#1E293B] space-y-3"
                          >
                            <div className="flex items-center gap-2">
                              <MessageSquareQuote className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                              <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                                04B · Declaraciones Post-Partido Verificadas
                              </p>
                            </div>
                            <h4 className="font-display text-base sm:text-lg font-bold text-slate-100">
                              Voces del Vestuario
                            </h4>
                            <div
                              className={`grid grid-cols-1 ${
                                narrative.postgameQuotes.length > 1 ? 'md:grid-cols-2' : ''
                              } gap-3`}
                            >
                              {narrative.postgameQuotes.slice(0, 2).map((q, idx) => (
                                <blockquote
                                  key={`${q.speaker}-${idx}`}
                                  className="rounded-lg bg-[#0B1120]/85 border border-[#1E293B] p-4 flex flex-col justify-between gap-3"
                                >
                                  <p className="text-xs sm:text-[13px] text-slate-200 italic leading-relaxed">
                                    «{q.quoteEs}»
                                  </p>
                                  <footer className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1E293B]/70 text-[11px]">
                                    <span className="font-semibold text-slate-100">
                                      {q.speaker}
                                      {q.teamAbbr && (
                                        <span className="font-mono text-orange-400 ml-1.5">
                                          {q.teamAbbr}
                                        </span>
                                      )}
                                    </span>
                                    {q.sourceTitle && (
                                      <span className="text-slate-400 font-mono text-[10px]">
                                        Vía {q.sourceTitle}
                                      </span>
                                    )}
                                  </footer>
                                </blockquote>
                              ))}
                            </div>
                          </section>
                        )}
                    </>
                  )}

                  {/* SECTION 05: HITOS, VEREDICTO Y PODIO */}
                  <section
                    id="match-sec-podium"
                    className="pt-6 border-t border-[#1E293B] space-y-5"
                  >
                    <div>
                      <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                        05 · Cierre y Valoraciones Oficiales
                      </p>
                      <h4 className="font-display text-base sm:text-lg font-bold text-slate-100">
                        Hitos, Veredicto del Scout y Podio del Partido
                      </h4>
                    </div>

                    {narrative &&
                      renderEditorialParagraphs(narrative.verdictSection, {
                        highlightEntities: gameHighlightEntities,
                      })}

                    {/* VISUAL 3-COLUMN STAR PODIUM */}
                    <div className="space-y-4 pt-1">
                      {[report.away, report.home].map((side) => (
                        <div key={side.abbr} className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="inline-flex items-center gap-2 font-semibold text-slate-100">
                              <TeamLogo
                                abbr={side.abbr}
                                teamId={side.teamId}
                                size="xs"
                              />
                              <span>
                                Podio {side.name} ({side.abbr})
                              </span>
                            </span>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            {side.podium.map((p) => (
                              <button
                                key={p.playerId}
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onInspectEntity('player', p.playerId);
                                }}
                                className="rounded-lg border p-3.5 bg-[#0F172A] hover:bg-[#182338] border-[#1E293B] hover:border-orange-500/40 text-left transition-colors flex flex-col justify-between gap-2.5"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <PlayerAvatar
                                    playerId={p.playerId}
                                    name={p.name}
                                    teamAbbr={side.abbr}
                                    showTeamBadge
                                    size="sm"
                                  />
                                  <div className="min-w-0">
                                    <span className="block text-[11px] font-medium text-amber-300">
                                      {'⭐'.repeat(p.stars)} Estrella
                                    </span>
                                    <p className="text-sm font-bold text-slate-100 truncate">
                                      #{p.jersey} {p.name}
                                    </p>
                                  </div>
                                </div>
                                <p className="font-mono tabular-nums text-xs text-slate-200">
                                  {p.points}P · {p.rebounds}R · {p.assists}A ({p.gameScore.toFixed(1)} GmSc)
                                </p>
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  <ScoutingNextGamesSection
                    report={report}
                    onClose={onClose}
                    onInspectEntity={onInspectEntity}
                  />

                  {/* VERIFIED SOURCES & GROUNDING FOOTER */}
                  {narrative &&
                    Array.isArray(narrative.sources) &&
                    narrative.sources.length > 0 && (
                      <footer className="pt-5 border-t border-[#1E293B] space-y-2">
                        <p className="text-[11px] font-medium text-slate-400 tracking-wide">
                          Fuentes y referencias verificadas
                        </p>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px]">
                          {narrative.sources.slice(0, 8).map((src, idx) => (
                            <a
                              key={`${src.uri}-${idx}`}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-slate-300 hover:text-orange-300 transition-colors underline decoration-slate-600/70 underline-offset-2"
                            >
                              <span className="truncate max-w-[260px]">{src.title}</span>
                              <ExternalLink className="w-3 h-3 shrink-0 text-slate-500" />
                            </a>
                          ))}
                        </div>
                      </footer>
                    )}
                </article>
  );
}
