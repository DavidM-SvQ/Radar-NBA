import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Activity,
  Check,
  Copy,
  FileSpreadsheet,
  Newspaper,
  RefreshCw,
  Scale,
  Target,
  X,
} from 'lucide-react';
import type {
  ExperienceMode,
  GameNarrativePayload,
  GameOfficialReportData,
  GameShotMapPayload,
  PlayerSummary,
  ShotZoneId,
  TeamSummary,
} from '../types/nba';
import {
  fetchGameShotMapClient,
  peekCachedGameShotMapClient,
} from '../utils/shotMapClient';
import { hexToRgba, resolveTeamMatchupColors } from '../utils/teamLogos';
import {
  STICKY_THEAD_CLASS,
  sortRows,
  useTableSort,
} from '../utils/tableSort';
import { MetricInfoTooltip, SortableTh } from './MetricUiHelpers';
import { TeamLogo } from './NbaVisuals';
import { useThemeStyle } from '../context/ThemeStyleContext';
import {
  renderEditorialParagraphs,
  renderHighlightedInline,
} from './editorialTextRenderers';
import {
  buildCompletePasoBMarkdown,
  formatDurationHuman,
  ScoutingTabSuspenseFallback,
  type ModalTabId,
} from './scouting/scoutingHelpers';
import { ScoutingChronicleTab } from './scouting/ScoutingChronicleTab';
import { isEditableKeyboardTarget } from '../utils/keyboardShortcuts';
import type { RecentHistoryEntry } from '../utils/recentHistory';
import { appLogger } from '../utils/logger';

// Re-export para compatibilidad 100% con importadores existentes
export { renderEditorialParagraphs, renderHighlightedInline };

// Pestañas secundarias con carga diferida (Fase 26D — code-splitting bajo demanda)
const GameShotMapTab = lazy(() =>
  import('./shotmap/GameShotMapTab').then((m) => ({ default: m.GameShotMapTab }))
);
const ScoutingTimelineTab = lazy(
  () => import('./scouting/ScoutingTimelineTab')
);
const ScoutingHeadToHeadTab = lazy(
  () => import('./scouting/ScoutingHeadToHeadTab')
);
const ScoutingBoxscoreTab = lazy(
  () => import('./scouting/ScoutingBoxscoreTab')
);

interface GameScoutingReportModalProps {
  eventId: string | null;
  experienceMode: ExperienceMode;
  onClose: () => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onRecordRecentGame?: (
    entry: Omit<Extract<RecentHistoryEntry, { kind: 'game' }>, 'key' | 'visitedAt'>
  ) => void;
  shortcutsBlocked?: boolean;
  teams?: TeamSummary[];
  players?: PlayerSummary[];
}

export function GameScoutingReportModal({
  eventId,
  experienceMode,
  onClose,
  onInspectEntity,
  onRecordRecentGame,
  shortcutsBlocked = false,
  teams = [],
  players = [],
}: GameScoutingReportModalProps) {
  const { isV3 } = useThemeStyle();
  const [activeTab, setActiveTab] = useState<ModalTabId>('scouting');
  const [report, setReport] = useState<GameOfficialReportData | null>(null);
  const [narrative, setNarrative] = useState<GameNarrativePayload | null>(null);
  const [shotMap, setShotMap] = useState<GameShotMapPayload | null>(null);
  const [loadingBox, setLoadingBox] = useState<boolean>(false);
  const [loadingNarrative, setLoadingNarrative] = useState<boolean>(false);
  const [loadingShotMap, setLoadingShotMap] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [narrativeError, setNarrativeError] = useState<string | null>(null);
  const [shotMapError, setShotMapError] = useState<string | null>(null);
  const [shotMapInitialZoneId, setShotMapInitialZoneId] = useState<ShotZoneId | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const activeRequestIdRef = useRef<number>(0);
  const narrativeAbortRef = useRef<AbortController | null>(null);

  const {
    sortKey: quarterSortKey,
    sortAsc: quarterSortAsc,
    toggleSort: toggleQuarterSort,
    setSortKey: setQuarterSortKey,
  } = useTableSort<string>(null, false, ['team']);

  const matchupColors = useMemo(() => {
    if (!report) {
      return {
        awayColor: '#38BDF8',
        homeColor: '#F97316',
        awayUsedSecondary: false,
      };
    }
    return resolveTeamMatchupColors(report.away.abbr, report.home.abbr);
  }, [report]);

  const fetchGameNarrativeOnly = useCallback(
    (targetEventId: string, forceRefresh: boolean, reqId: number) => {
      if (narrativeAbortRef.current) {
        narrativeAbortRef.current.abort();
      }
      const controller = new AbortController();
      narrativeAbortRef.current = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), 65000);

      setLoadingNarrative(true);
      setNarrativeError(null);
      const qs = forceRefresh ? '?refresh=1' : '';

      fetch(
        `/api/nba/game/${encodeURIComponent(targetEventId)}/narrative${qs}`,
        {
          signal: controller.signal,
        }
      )
        .then(async (res) => {
          if (!res.ok) {
            throw new Error('No se pudo redactar la crónica del encuentro.');
          }
          const nar = (await res.json()) as GameNarrativePayload;
          if (activeRequestIdRef.current === reqId) {
            setNarrative(nar);
            setNarrativeError(null);
          }
        })
        .catch((err) => {
          if (activeRequestIdRef.current !== reqId) return;
          appLogger.warn('GameScoutingReport', 'Narrative fetch warning', err);
          setNarrativeError(
            'La redacción automática tardó más de lo previsto. Puedes reintentarla al instante.'
          );
        })
        .finally(() => {
          window.clearTimeout(timeoutId);
          if (activeRequestIdRef.current === reqId) {
            setLoadingNarrative(false);
          }
        });
    },
    []
  );

  const fetchGameShotMapOnly = useCallback(
    (targetEventId: string, forceRefresh: boolean, reqId: number) => {
      const cached = !forceRefresh ? peekCachedGameShotMapClient(targetEventId) : null;
      if (cached) {
        setShotMap(cached);
        setLoadingShotMap(false);
        setShotMapError(null);
      } else {
        setLoadingShotMap(true);
        setShotMapError(null);
      }

      fetchGameShotMapClient(targetEventId, forceRefresh)
        .then((sm) => {
          if (activeRequestIdRef.current === reqId) {
            setShotMap(sm);
            setShotMapError(null);
          }
        })
        .catch((err) => {
          if (activeRequestIdRef.current !== reqId) return;
          setShotMapError(
            err instanceof Error
              ? err.message
              : 'No se pudo cargar el mapa de disparos del partido.'
          );
        })
        .finally(() => {
          if (activeRequestIdRef.current === reqId) {
            setLoadingShotMap(false);
          }
        });
    },
    []
  );

  const loadFullGameReport = useCallback(
    async (targetEventId: string, forceRefresh = false) => {
      const reqId = ++activeRequestIdRef.current;
      setLoadingBox(true);
      setErrorMsg(null);
      setNarrativeError(null);
      setShotMapError(null);
      if (!forceRefresh) {
        setReport(null);
        setNarrative(null);
        setShotMap(peekCachedGameShotMapClient(targetEventId));
      }

      const qs = forceRefresh ? '?refresh=1' : '';

      // Stage 1: Fast Official Boxscore, Quarters, Podium & Zero-N/D Tables
      fetch(`/api/nba/game/${encodeURIComponent(targetEventId)}/boxscore${qs}`)
        .then(async (res) => {
          if (!res.ok) {
            throw new Error('No se pudo cargar el acta oficial del encuentro.');
          }
          const data = (await res.json()) as GameOfficialReportData;
          if (activeRequestIdRef.current === reqId) {
            setReport(data);
          }
        })
        .catch((err) => {
          if (activeRequestIdRef.current !== reqId) return;
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'Error al recuperar los datos del partido.'
          );
        })
        .finally(() => {
          if (activeRequestIdRef.current === reqId) {
            setLoadingBox(false);
          }
        });

      // Stage 2: Parallel Gemini Scouting & Journalistic Chronicle
      fetchGameNarrativeOnly(targetEventId, forceRefresh, reqId);

      // Stage 3: Parallel Official Play-by-Play Shot Map
      fetchGameShotMapOnly(targetEventId, forceRefresh, reqId);
    },
    [fetchGameNarrativeOnly, fetchGameShotMapOnly]
  );

  const handleRetryNarrative = useCallback(() => {
    if (!eventId) return;
    const reqId = ++activeRequestIdRef.current;
    fetchGameNarrativeOnly(eventId, true, reqId);
  }, [eventId, fetchGameNarrativeOnly]);

  const handleRetryShotMap = useCallback(() => {
    if (!eventId) return;
    const reqId = activeRequestIdRef.current;
    fetchGameShotMapOnly(eventId, true, reqId);
  }, [eventId, fetchGameShotMapOnly]);

  const handleOpenShotMapTab = useCallback((zoneId?: ShotZoneId | null) => {
    setShotMapInitialZoneId(zoneId ?? null);
    setActiveTab('shotmap');
  }, []);

  useEffect(() => {
    if (!eventId) {
      activeRequestIdRef.current += 1;
      if (narrativeAbortRef.current) {
        narrativeAbortRef.current.abort();
        narrativeAbortRef.current = null;
      }
      return;
    }
    setActiveTab('scouting');
    setShotMapInitialZoneId(null);
    setQuarterSortKey(null);
    setCopied(false);
    void loadFullGameReport(eventId, false);
    return () => {
      if (narrativeAbortRef.current) {
        narrativeAbortRef.current.abort();
      }
    };
  }, [eventId, loadFullGameReport, setQuarterSortKey]);

  useEffect(() => {
    if (!eventId || !report || !onRecordRecentGame) return;
    onRecordRecentGame({
      kind: 'game',
      eventId,
      date: report.gameDate || '',
      awayAbbr: report.away.abbr,
      homeAbbr: report.home.abbr,
      awayScore: report.away.score,
      homeScore: report.home.score,
      label: `${report.away.abbr} ${report.away.score} - ${report.home.score} ${report.home.abbr}`,
    });
  }, [eventId, report, onRecordRecentGame]);

  useEffect(() => {
    if (!eventId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || shortcutsBlocked) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableKeyboardTarget(e.target)) return;
      if (e.key === '1') {
        e.preventDefault();
        setActiveTab('scouting');
      } else if (e.key === '2') {
        e.preventDefault();
        setActiveTab('shotmap');
      } else if (e.key === '3') {
        e.preventDefault();
        setActiveTab('timeline');
      } else if (e.key === '4') {
        e.preventDefault();
        setActiveTab('headToHead');
      } else if (e.key === '5') {
        e.preventDefault();
        setActiveTab('boxscore');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [eventId, onClose, shortcutsBlocked]);

  const handleCopyPasoB = useCallback(async () => {
    if (!report) return;
    const md = buildCompletePasoBMarkdown(report, narrative);
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback textarea copy
      const ta = document.createElement('textarea');
      ta.value = md;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  }, [report, narrative]);

  if (!eventId) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 lg:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Informe de scouting y crónica del partido"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl h-[94vh] sm:h-auto sm:max-h-[92vh] bg-[#0B1120] border border-[#1E293B] rounded-t-2xl sm:rounded-xl overflow-hidden flex flex-col"
      >
        {/* TOP STICKY BAR: Compact 2-row header on mobile, full scouting bar on desktop */}
        <div
          style={
            isV3 && report
              ? {
                  backgroundImage: `linear-gradient(90deg, ${hexToRgba(
                    matchupColors.awayColor,
                    0.16
                  )} 0%, transparent 45%, ${hexToRgba(
                    matchupColors.homeColor,
                    0.16
                  )} 100%)`,
                }
              : undefined
          }
          className="px-3.5 sm:px-6 py-2.5 sm:py-3.5 bg-[#131C2E] border-b border-[#1E293B] flex flex-col gap-1.5 shrink-0"
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="text-[11px] text-slate-400 truncate min-w-0">
              <span className="font-semibold text-orange-400 sm:hidden">
                RadarNBA
              </span>
              <span className="font-semibold text-orange-400 hidden sm:inline">
                RadarNBA · Informe de Scouting
              </span>
              {report && (
                <>
                  <span className="font-mono tabular-nums">
                    {' '}
                    · {report.date}
                  </span>
                  <span className="hidden sm:inline">
                    {' '}
                    · Temporada {report.seasonLabel}
                  </span>
                  {formatDurationHuman(report.durationMinutes) && (
                    <span className="hidden md:inline">
                      {' '}
                      · Duración {formatDurationHuman(report.durationMinutes)}
                    </span>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {report && (
                <button
                  type="button"
                  onClick={() => void handleCopyPasoB()}
                  className="min-h-[40px] sm:min-h-[36px] px-2.5 sm:px-3 py-1 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border border-[#1E293B] bg-[#0B1120] text-slate-200 hover:border-orange-500/50 hover:text-orange-300 transition-colors whitespace-nowrap"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400">Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-orange-400" />
                      <span className="hidden sm:inline">Copiar informe</span>
                      <span className="sm:hidden">Copiar</span>
                    </>
                  )}
                </button>
              )}

              {eventId && (
                <button
                  type="button"
                  title="Actualizar acta y regenerar crónica"
                  disabled={loadingNarrative || loadingBox}
                  onClick={() => void loadFullGameReport(eventId, true)}
                  className="min-h-[40px] min-w-[40px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-lg border border-[#1E293B] bg-[#0B1120] text-slate-300 hover:text-orange-400 disabled:opacity-40 transition-colors"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${
                      loadingNarrative || loadingBox
                        ? 'animate-spin text-orange-400'
                        : ''
                    }`}
                  />
                </button>
              )}

              <button
                type="button"
                aria-label="Cerrar informe"
                onClick={onClose}
                className="min-h-[40px] min-w-[40px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-lg border border-[#1E293B] bg-[#0B1120] text-slate-300 hover:text-white hover:bg-[#182338] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="min-w-0">
            {loadingBox && !report ? (
              <div className="h-5 sm:h-6 w-56 sm:w-[460px] bg-[#1E293B] rounded animate-pulse" />
            ) : report ? (
              <>
                <div className="flex sm:hidden items-center justify-between gap-2 min-w-0">
                  <h2 className="text-[15px] font-bold text-slate-100 leading-tight truncate">
                    {report.away.shortName}{' '}
                    <span className="font-mono tabular-nums">
                      {report.away.score} - {report.home.score}
                    </span>{' '}
                    {report.home.shortName}
                  </h2>
                </div>
                <div className="hidden sm:flex items-center gap-2.5 min-w-0">
                  <div className="flex items-center gap-1.5 shrink-0">
                    <TeamLogo
                      abbr={report.away.abbr}
                      teamId={report.away.teamId}
                      size="sm"
                      framed
                    />
                    <TeamLogo
                      abbr={report.home.abbr}
                      teamId={report.home.teamId}
                      size="sm"
                      framed
                    />
                  </div>
                  <h2 className="text-lg font-bold text-slate-100 leading-snug">
                    {report.pasoBTitle}
                  </h2>
                </div>
                {report.officials.length > 0 && (
                  <p className="hidden sm:block mt-0.5 text-[11px] text-slate-400 truncate">
                    Árbitros en acta: {report.officials.join(', ')}
                  </p>
                )}
              </>
            ) : (
              <h2 className="text-sm sm:text-base font-semibold text-slate-200 truncate">
                Informe táctico del encuentro
              </h2>
            )}
          </div>
        </div>

        {/* SCROLLABLE BODY */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {errorMsg && !report ? (
            <div className="bg-[#131C2E] border border-rose-500/40 rounded-lg p-6 text-center space-y-3">
              <p className="text-sm font-semibold text-rose-300">{errorMsg}</p>
              <button
                type="button"
                onClick={() => eventId && void loadFullGameReport(eventId, true)}
                className="min-h-[40px] px-4 py-2 text-xs font-semibold bg-orange-500 text-slate-950 rounded-lg hover:bg-orange-400 transition-colors"
              >
                Reintentar carga
              </button>
            </div>
          ) : loadingBox && !report ? (
            <div className="space-y-4">
              <div className="h-28 bg-[#131C2E] border border-[#1E293B] rounded-lg animate-pulse" />
              <div className="h-64 bg-[#131C2E] border border-[#1E293B] rounded-lg animate-pulse" />
            </div>
          ) : report ? (
            <>
              {/* MOBILE-ONLY COMPACT MATCH CONTEXT (venue, duration, officials) inside scrollable area */}
              <div className="sm:hidden text-[11px] text-slate-400 leading-relaxed space-y-0.5 px-0.5">
                <p>
                  {report.arenaName}, {report.arenaCity} (
                  {report.attendanceFormatted})
                  {formatDurationHuman(report.durationMinutes)
                    ? ` · Duración ${formatDurationHuman(report.durationMinutes)}`
                    : ''}
                </p>
                {report.officials.length > 0 && (
                  <p className="text-slate-500">
                    Árbitros: {report.officials.join(', ')}
                  </p>
                )}
              </div>

              {/* ALWAYS-VISIBLE QUARTER-BY-QUARTER SCOREBOARD & GAME FLOW STRIP */}
              <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg overflow-hidden">
                <div className="px-4 py-2.5 border-b border-[#1E293B] bg-[#0F172A]/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-slate-200">
                      Marcador por Cuartos y Flujo de Partido
                    </span>
                    <MetricInfoTooltip
                      helpKey="gameReportQuarters"
                      align="left"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-400 font-mono tabular-nums">
                    <span>
                      Tramo clave:{' '}
                      <strong className="text-orange-300 font-semibold">
                        {report.decisivePeriodLabel}
                      </strong>
                    </span>
                    {report.leadChanges !== null && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{report.leadChanges} cambios de líder</span>
                      </>
                    )}
                    {report.timesTied !== null && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{report.timesTied} empates</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="overflow-auto max-h-[36vh]">
                  <table className="w-full text-left border-collapse font-mono tabular-nums text-xs sm:text-sm">
                    <thead className={STICKY_THEAD_CLASS}>
                      <tr className="border-b border-[#1E293B] text-[11px] text-slate-400">
                        <SortableTh
                          label="Equipo (Récord)"
                          align="left"
                          compact
                          active={quarterSortKey === 'team'}
                          asc={quarterSortAsc}
                          onSort={() => toggleQuarterSort('team')}
                          className="py-2 pl-4 pr-3 font-sans"
                        />
                        {report.periods.map((p) => {
                          const pKey = `period_${p.period}`;
                          return (
                            <SortableTh
                              key={p.period}
                              label={p.label}
                              align="center"
                              compact
                              active={quarterSortKey === pKey}
                              asc={quarterSortAsc}
                              onSort={() => toggleQuarterSort(pKey)}
                              className="py-2 px-2.5"
                            />
                          );
                        })}
                        <SortableTh
                          label="FINAL"
                          align="right"
                          compact
                          active={quarterSortKey === 'final'}
                          asc={quarterSortAsc}
                          onSort={() => toggleQuarterSort('final')}
                          className="py-2 px-3 font-semibold text-slate-200"
                        />
                        {experienceMode === 'advanced' && (
                          <SortableTh
                            label="OffRtg · eFG%"
                            align="right"
                            compact
                            active={quarterSortKey === 'adv'}
                            asc={quarterSortAsc}
                            onSort={() => toggleQuarterSort('adv')}
                            className="py-2 pl-2 pr-4 hidden md:table-cell"
                          />
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E293B]">
                      {(() => {
                        const baseSides = [
                          { side: report.away, isAway: true },
                          { side: report.home, isAway: false },
                        ];
                        const quarterSides = quarterSortKey
                          ? sortRows(
                              baseSides,
                              ({ side, isAway }) => {
                                if (quarterSortKey === 'team') return side.name;
                                if (quarterSortKey === 'final')
                                  return side.score;
                                if (quarterSortKey === 'adv')
                                  return side.totals.offRtg;
                                if (quarterSortKey.startsWith('period_')) {
                                  const pNum = Number(
                                    quarterSortKey.replace('period_', '')
                                  );
                                  const found = report.periods.find(
                                    (x) => x.period === pNum
                                  );
                                  if (!found) return 0;
                                  return isAway
                                    ? found.awayScore
                                    : found.homeScore;
                                }
                                return side.score;
                              },
                              quarterSortAsc
                            )
                          : baseSides;
                        return quarterSides;
                      })().map(({ side, isAway }) => (
                        <tr key={side.abbr} className="hover:bg-[#182338]/60">
                          <td className="py-2.5 pl-4 pr-3 font-sans whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onInspectEntity('team', side.teamId);
                              }}
                              className="inline-flex items-center gap-2 text-left hover:text-orange-300 transition-colors"
                            >
                              <TeamLogo
                                abbr={side.abbr}
                                teamId={side.teamId}
                                size="xs"
                              />
                              <span
                                className={`font-mono text-xs font-bold ${
                                  side.isWinner
                                    ? 'text-orange-400'
                                    : 'text-slate-400'
                                }`}
                              >
                                {side.abbr}
                              </span>
                              <span
                                className={
                                  side.isWinner
                                    ? 'font-semibold text-slate-100'
                                    : 'text-slate-300'
                                }
                              >
                                {side.name}
                              </span>
                              <span className="font-mono text-[11px] text-slate-400">
                                ({side.recordAfter})
                              </span>
                            </button>
                          </td>
                          {report.periods.map((p) => {
                            const myQ = isAway ? p.awayScore : p.homeScore;
                            const oppQ = isAway ? p.homeScore : p.awayScore;
                            const wonQ = myQ > oppQ;
                            return (
                              <td
                                key={p.period}
                                className={`py-2.5 px-2.5 text-center ${
                                  wonQ
                                    ? 'font-semibold text-slate-100'
                                    : 'text-slate-400'
                                }`}
                              >
                                {myQ}
                              </td>
                            );
                          })}
                          <td
                            className={`py-2.5 px-3 text-right text-base sm:text-lg ${
                              side.isWinner
                                ? 'font-bold text-orange-400'
                                : 'font-semibold text-slate-300'
                            }`}
                          >
                            {side.score}
                          </td>
                          {experienceMode === 'advanced' && (
                            <td className="py-2.5 pl-2 pr-4 text-right text-xs text-slate-400 hidden md:table-cell whitespace-nowrap">
                              {side.totals.offRtg.toFixed(1)} ·{' '}
                              {side.totals.efgPct.toFixed(1)}%
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* 5-TAB INTERACTIVE SWITCHER */}
              <div className="flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-x-auto no-scrollbar">
                {(
                  [
                    {
                      id: 'scouting',
                      label: '1. Crónica y Scouting',
                      icon: Newspaper,
                    },
                    {
                      id: 'shotmap',
                      label: '2. Mapa de Tiro',
                      icon: Target,
                    },
                    {
                      id: 'timeline',
                      label: '3. Línea de Tiempo',
                      icon: Activity,
                    },
                    {
                      id: 'headToHead',
                      label: '4. Estadísticas',
                      icon: Scale,
                    },
                    {
                      id: 'boxscore',
                      label: '5. Acta Oficial (Box Score)',
                      icon: FileSpreadsheet,
                    },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`min-h-[42px] sm:min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 flex-1 ${
                        active
                          ? 'bg-orange-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* TAB 1: EDITORIAL MAGAZINE LAYOUT (Eager default) */}
              {activeTab === 'scouting' && (
                <ScoutingChronicleTab
                  eventId={eventId}
                  report={report}
                  narrative={narrative}
                  loadingNarrative={loadingNarrative}
                  narrativeError={narrativeError}
                  onRetryNarrative={handleRetryNarrative}
                  shotMap={shotMap}
                  loadingShotMap={loadingShotMap}
                  shotMapError={shotMapError}
                  onRetryShotMap={handleRetryShotMap}
                  onOpenShotMapTab={handleOpenShotMapTab}
                  onClose={onClose}
                  onInspectEntity={onInspectEntity}
                />
              )}

              {/* TAB 2: MAPA DE TIRO POR ZONAS (Lazy code-split) */}
              {activeTab === 'shotmap' && (
                <Suspense
                  fallback={
                    <ScoutingTabSuspenseFallback label="Cargando mapa de disparos por zonas y dominadores..." />
                  }
                >
                  <GameShotMapTab
                    shotMap={shotMap}
                    loading={loadingShotMap}
                    error={shotMapError}
                    initialZoneId={shotMapInitialZoneId}
                    onRetry={handleRetryShotMap}
                    onInspectPlayer={(pid) => {
                      onClose();
                      onInspectEntity('player', pid);
                    }}
                  />
                </Suspense>
              )}

              {/* TAB 3: LÍNEA DE TIEMPO INTERACTIVA & PARCIALES (Lazy code-split) */}
              {activeTab === 'timeline' && (
                <Suspense
                  fallback={
                    <ScoutingTabSuspenseFallback label="Construyendo línea de tiempo, Win Probability y parciales decisivos..." />
                  }
                >
                  <ScoutingTimelineTab
                    report={report}
                    shotMap={shotMap}
                    loadingShotMap={loadingShotMap}
                    shotMapError={shotMapError}
                    matchupColors={matchupColors}
                    onRetryShotMap={handleRetryShotMap}
                    onClose={onClose}
                    onInspectEntity={onInspectEntity}
                  />
                </Suspense>
              )}

              {/* TAB 4: ESTADÍSTICAS (Lazy code-split) */}
              {activeTab === 'headToHead' && (
                <Suspense
                  fallback={
                    <ScoutingTabSuspenseFallback label="Cargando comparativa de 23 métricas y duelo de líderes..." />
                  }
                >
                  <ScoutingHeadToHeadTab
                    eventId={eventId}
                    report={report}
                    matchupColors={matchupColors}
                    onClose={onClose}
                    onInspectEntity={onInspectEntity}
                    teams={teams}
                    players={players}
                  />
                </Suspense>
              )}

              {/* TAB 4: HOJA OFICIAL NBA.COM (Lazy code-split) */}
              {activeTab === 'boxscore' && (
                <Suspense
                  fallback={
                    <ScoutingTabSuspenseFallback label="Cargando planilla oficial NBA.com (Box Score)..." />
                  }
                >
                  <ScoutingBoxscoreTab
                    eventId={eventId}
                    report={report}
                    matchupColors={matchupColors}
                    onClose={onClose}
                    onInspectEntity={onInspectEntity}
                  />
                </Suspense>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
