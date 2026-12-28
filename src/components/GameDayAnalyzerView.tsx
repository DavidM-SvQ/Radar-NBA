import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  RefreshCw,
} from 'lucide-react';
import type {
  ExperienceMode,
  GameDayAlertsPayload,
  GameDayChroniclePayload,
  GameDayPayload,
  InjuriesRotationPayload,
  PlayerSummary,
  ScoreboardGame,
  StreakEntry,
  TeamSummary,
} from '../types/nba';
import { buildNextDaySlatePreview } from '../utils/matchupPreviewEngine';
import { NextDayPreviewsSection } from './NextDayPreviewsSection';
import { MatchupPreviewModal } from './MatchupPreviewModal';
import { fetchGameDayAlerts } from '../utils/publicConfigClient';
import {
  DEFAULT_GAMEDAY_LAYOUT_CONFIG,
  GAMEDAY_SECTION_META,
  normalizeGamedayLayoutConfig,
  type GamedayLayoutConfig,
  type GamedaySectionId,
} from '../utils/gamedayLayoutConfig';
import { buildInjuriesLookupIndex } from '../utils/injuriesClient';
import { MetricInfoTooltip } from './MetricUiHelpers';
import { useExperienceMetrics } from '../context/ExperienceMetricsContext';
import {
  buildDailyChronicleMarkdown,
  buildSection03CoveredMetricsByPlayer,
  buildUnifiedPerformanceRows,
  formatCalendarChipDate,
  inferGameDayStreakMetricKey,
} from './gameday/gamedayHelpers';
import {
  GameDayIdealFiveSection,
  GameDayKpiPulseStrip,
} from './gameday/GameDayKpiAndIdealFive';
import { GameDayAlertsSection } from './gameday/GameDayAlertsSection';
import { GameDayMatchupsSection } from './gameday/GameDayMatchupsSection';
import { GameDayPerformanceSection } from './gameday/GameDayPerformanceSection';
import { GameDayLinealTitlesSection } from './gameday/GameDayLinealTitlesSection';
import { SmoothUpdateRegion } from './StickyTableScrollContainer';
import { SectionErrorBoundary } from './SectionErrorBoundary';
import { isEditableKeyboardTarget } from '../utils/keyboardShortcuts';
import type { RecentHistoryEntry } from '../utils/recentHistory';

const GameDayChronicleBody = lazy(
  () => import('./gameday/GameDayChronicleBody')
);

const GameScoutingReportModal = lazy(() =>
  import('./GameScoutingReportModal').then((m) => ({
    default: m.GameScoutingReportModal,
  }))
);

interface GameDayAnalyzerViewProps {
  players?: PlayerSummary[];
  teams?: TeamSummary[];
  streaks?: StreakEntry[];
  scoreboard?: ScoreboardGame[];
  experienceMode: ExperienceMode;
  watchlistIds: Set<string>;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  externalRefreshCounter: number;
  selectedDateParam?: string | null;
  onChangeDateParam?: (date: string, mode: 'push' | 'replace') => void;
  selectedReportEventIdProp?: string | null;
  onChangeReportEventId?: (eventId: string | null) => void;
  injuriesData?: InjuriesRotationPayload | null;
  layoutConfig?: GamedayLayoutConfig;
  onRecordRecentGame?: (
    entry: Omit<Extract<RecentHistoryEntry, { kind: 'game' }>, 'key' | 'visitedAt'>
  ) => void;
  onOpenLinealTitlesHub?: () => void;
  shortcutsBlocked?: boolean;
}

export function GameDayAnalyzerView({
  players = [],
  teams = [],
  streaks = [],
  scoreboard = [],
  experienceMode,
  watchlistIds,
  onToggleWatchlist,
  onInspectEntity,
  externalRefreshCounter,
  selectedDateParam,
  onChangeDateParam,
  selectedReportEventIdProp,
  onChangeReportEventId,
  injuriesData = null,
  layoutConfig,
  onRecordRecentGame,
  onOpenLinealTitlesHub,
  shortcutsBlocked = false,
}: GameDayAnalyzerViewProps) {
  const injuriesIndex = useMemo(
    () => buildInjuriesLookupIndex(injuriesData),
    [injuriesData]
  );
  const nextDaySlate = useMemo(
    () =>
      buildNextDaySlatePreview({
        teams,
        players,
        streaks,
        scoreboard,
        injuriesData,
      }),
    [teams, players, streaks, scoreboard, injuriesData]
  );
  const [viewingNextDayPreview, setViewingNextDayPreview] = useState<boolean>(false);
  const [activePreviewGameId, setActivePreviewGameId] = useState<string | null>(null);
  const activePreviewGame = useMemo(() => {
    if (!activePreviewGameId || !nextDaySlate) return null;
    return (
      nextDaySlate.games.find((g) => g.gameId === activePreviewGameId) || null
    );
  }, [activePreviewGameId, nextDaySlate]);
  const [selectedDate, setSelectedDate] = useState<string>(
    () => selectedDateParam || ''
  );
  const [data, setData] = useState<GameDayPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [switchingDate, setSwitchingDate] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Unified Alerts & Milestones state (date-scoped, uncapped)
  const [alertsData, setAlertsData] = useState<GameDayAlertsPayload | null>(null);
  const [loadingAlerts, setLoadingAlerts] = useState<boolean>(false);

  // Shared toggle between Section 03 (Alerts) & Section 04 (Performance) so mobile tab counter stays exact
  const [showRepeatedFrom03, setShowRepeatedFrom03] = useState<boolean>(false);
  const toggleShowRepeatedFrom03 = useCallback(() => {
    setShowRepeatedFrom03((prev) => !prev);
  }, []);

  // Mobile section sub-tabs
  const [mobileSectionTab, setMobileSectionTab] = useState<
    'all' | 'alerts' | 'games' | 'performance' | 'titles' | 'previews'
  >('all');

  // Global Daily Chronicle (folded by default every morning) + Match Report Modal state
  const [chronicleOpen, setChronicleOpen] = useState<boolean>(false);
  const [chronicleByDate, setChronicleByDate] = useState<
    Record<string, GameDayChroniclePayload>
  >({});
  const [loadingChronicle, setLoadingChronicle] = useState<boolean>(false);
  const [chronicleError, setChronicleError] = useState<string | null>(null);
  const [copiedChronicle, setCopiedChronicle] = useState<boolean>(false);
  const [selectedReportEventId, setSelectedReportEventId] = useState<string | null>(
    () => selectedReportEventIdProp ?? null
  );

  const activeReportEventId =
    selectedReportEventIdProp !== undefined
      ? selectedReportEventIdProp
      : selectedReportEventId;

  const handleSetReportEventId = useCallback(
    (nextEventId: string | null) => {
      setSelectedReportEventId(nextEventId);
      onChangeReportEventId?.(nextEventId);
      if (nextEventId && onRecordRecentGame && data?.matchups?.length) {
        const matched = data.matchups.find((g) => g.eventId === nextEventId);
        if (matched) {
          onRecordRecentGame({
            kind: 'game',
            eventId: matched.eventId,
            date: data.selectedDate || selectedDate || '',
            awayAbbr: matched.away.abbr,
            homeAbbr: matched.home.abbr,
            awayScore: matched.away.score,
            homeScore: matched.home.score,
            label: `${matched.away.abbr} ${matched.away.score} - ${matched.home.score} ${matched.home.abbr}`,
          });
        }
      }
    },
    [onChangeReportEventId, onRecordRecentGame, data, selectedDate]
  );

  const fetchGameDay = useCallback(
    async (
      targetDate?: string,
      forceRefresh = false,
      historyMode: 'push' | 'replace' | 'none' = 'none'
    ) => {
      if (!data) {
        setLoading(true);
      } else {
        setSwitchingDate(true);
      }
      setErrorMsg(null);

      try {
        const params = new URLSearchParams();
        if (targetDate) params.set('date', targetDate);
        if (forceRefresh) params.set('refresh', '1');
        const qs = params.toString();
        const res = await fetch(`/api/nba/gameday${qs ? `?${qs}` : ''}`, {
          cache: 'no-store',
        });
        if (!res.ok) {
          throw new Error(
            'No se pudo obtener la radiografía de la jornada seleccionada.'
          );
        }
        const payload = (await res.json()) as GameDayPayload;
        setData(payload);
        setSelectedDate(payload.selectedDate);
        if (historyMode !== 'none' && payload.selectedDate) {
          onChangeDateParam?.(payload.selectedDate, historyMode);
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Error de conexión al consultar la jornada NBA.'
        );
      } finally {
        setLoading(false);
        setSwitchingDate(false);
      }
    },
    [data, onChangeDateParam]
  );

  const loadAlertsForDate = useCallback(
    async (targetDate?: string, forceRefresh = false) => {
      setLoadingAlerts(true);
      try {
        const res = await fetchGameDayAlerts(targetDate, forceRefresh);
        if (res) {
          setAlertsData(res);
        }
      } finally {
        setLoadingAlerts(false);
      }
    },
    []
  );

  const fetchDailyChronicle = useCallback(
    async (targetDate: string, forceRefresh = false) => {
      if (!targetDate) return;
      if (!forceRefresh && chronicleByDate[targetDate]?.engineMode === 'gemini_search') {
        return;
      }
      setLoadingChronicle(true);
      setChronicleError(null);
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 75000);
      try {
        const params = new URLSearchParams({ date: targetDate });
        if (forceRefresh) params.set('refresh', '1');
        const res = await fetch(
          `/api/nba/gameday/chronicle?${params.toString()}`,
          { signal: controller.signal }
        );
        if (!res.ok) {
          throw new Error(
            'No se pudo redactar la crónica global de esta jornada.'
          );
        }
        const payload = (await res.json()) as GameDayChroniclePayload;
        setChronicleByDate((prev) => ({
          ...prev,
          [payload.date]: payload,
        }));
      } catch (err) {
        setChronicleError(
          err instanceof Error && err.name !== 'AbortError'
            ? err.message
            : 'La redacción de la crónica tardó más de lo previsto. Pulsa para reintentar.'
        );
      } finally {
        window.clearTimeout(timeoutId);
        setLoadingChronicle(false);
      }
    },
    [chronicleByDate]
  );

  const handleToggleChronicle = useCallback(() => {
    const activeDate = data?.selectedDate || selectedDate;
    if (!chronicleOpen) {
      setChronicleOpen(true);
      if (activeDate) {
        void fetchDailyChronicle(activeDate, false);
      }
    } else {
      setChronicleOpen(false);
    }
  }, [chronicleOpen, data?.selectedDate, selectedDate, fetchDailyChronicle]);

  const handleCopyChronicle = useCallback(async () => {
    const activeDate = data?.selectedDate || selectedDate;
    const ch = activeDate ? chronicleByDate[activeDate] : undefined;
    if (!ch) return;

    const text = buildDailyChronicleMarkdown(ch);

    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedChronicle(true);
    setTimeout(() => setCopiedChronicle(false), 2200);
  }, [chronicleByDate, data?.selectedDate, selectedDate]);

  useEffect(() => {
    setViewingNextDayPreview(false);
    void fetchGameDay(
      selectedDateParam || undefined,
      false,
      selectedDateParam ? 'none' : 'replace'
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep date-scoped alerts strictly synchronized with the active gameday selectedDate
  useEffect(() => {
    if (!data?.selectedDate) return;
    if (alertsData?.selectedDate === data.selectedDate) return;
    void loadAlertsForDate(data.selectedDate, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.selectedDate]);

  const availableDates = data?.availableDates || [];
  const currentIndex = useMemo(() => {
    if (!data) return -1;
    return availableDates.findIndex((d) => d.date === data.selectedDate);
  }, [availableDates, data]);

  // Descending order: index + 1 is older (anterior), index - 1 is newer (siguiente)
  const prevOlderDate =
    currentIndex >= 0 && currentIndex + 1 < availableDates.length
      ? availableDates[currentIndex + 1]
      : null;
  const nextNewerDate =
    currentIndex > 0 ? availableDates[currentIndex - 1] : null;
  const latestDateOption = useMemo(() => {
    if (availableDates.length === 0) return null;
    const incompleteDates = new Set<string>();
    for (const lg of data?.liveOrScheduledToday || []) {
      const lgDate = String(lg?.date || '').slice(0, 10);
      if (lgDate && !lg.isCompleted) {
        incompleteDates.add(lgDate);
      }
    }
    return (
      availableDates.find((d) => !incompleteDates.has(d.date)) ||
      availableDates[0]
    );
  }, [availableDates, data?.liveOrScheduledToday]);

  useEffect(() => {
    if (!data || switchingDate) return;
    if (selectedDateParam) {
      if (selectedDateParam !== data.selectedDate) {
        setViewingNextDayPreview(false);
        setSelectedDate(selectedDateParam);
        setChronicleOpen(false);
        setChronicleError(null);
        void fetchGameDay(selectedDateParam, false, 'none');
        void loadAlertsForDate(selectedDateParam, false);
      }
    } else {
      setViewingNextDayPreview(false);
      if (latestDateOption && latestDateOption.date !== data.selectedDate) {
        setSelectedDate(latestDateOption.date);
        setChronicleOpen(false);
        setChronicleError(null);
        void fetchGameDay(latestDateOption.date, false, 'replace');
        void loadAlertsForDate(latestDateOption.date, false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDateParam]);

  useEffect(() => {
    if (externalRefreshCounter > 0) {
      void fetchGameDay(selectedDate || undefined, true, 'none');
      void loadAlertsForDate(selectedDate || undefined, true);
      if (chronicleOpen && selectedDate) {
        void fetchDailyChronicle(selectedDate, true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalRefreshCounter]);

  const handleSelectDate = useCallback(
    (nextDate: string) => {
      if (!nextDate) return;
      if (nextDate === '__NEXT_DAY__') {
        if (nextDaySlate) setViewingNextDayPreview(true);
        return;
      }
      setViewingNextDayPreview(false);
      if (nextDate === selectedDate) return;
      setSelectedDate(nextDate);
      setChronicleOpen(false);
      setChronicleError(null);
      onChangeDateParam?.(nextDate, 'push');
      void fetchGameDay(nextDate, false, 'none');
      void loadAlertsForDate(nextDate, false);
    },
    [selectedDate, fetchGameDay, loadAlertsForDate, onChangeDateParam, nextDaySlate]
  );

  // Atajos de teclado contextuales del Analizador de Jornadas (← / → / C / P / Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || shortcutsBlocked) return;
      if (activePreviewGameId) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setActivePreviewGameId(null);
        }
        return;
      }
      if (activeReportEventId) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableKeyboardTarget(e.target)) return;

      if (e.key === 'ArrowLeft') {
        if (viewingNextDayPreview) {
          e.preventDefault();
          setViewingNextDayPreview(false);
          const fallbackDate = latestDateOption?.date || selectedDate || availableDates[0]?.date;
          if (fallbackDate && fallbackDate !== selectedDate) {
            handleSelectDate(fallbackDate);
          }
        } else if (prevOlderDate) {
          e.preventDefault();
          handleSelectDate(prevOlderDate.date);
        }
      } else if (e.key === 'ArrowRight') {
        if (!viewingNextDayPreview) {
          if (nextNewerDate) {
            e.preventDefault();
            handleSelectDate(nextNewerDate.date);
          } else if (nextDaySlate && nextDaySlate.games.length > 0) {
            e.preventDefault();
            handleSelectDate('__NEXT_DAY__');
          }
        }
      } else if (e.key === 'c' || e.key === 'C') {
        if (!viewingNextDayPreview) {
          e.preventDefault();
          handleToggleChronicle();
        }
      } else if (e.key === 'p' || e.key === 'P') {
        if (nextDaySlate && nextDaySlate.games.length > 0) {
          e.preventDefault();
          setViewingNextDayPreview((prev) => !prev);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    shortcutsBlocked,
    activePreviewGameId,
    activeReportEventId,
    viewingNextDayPreview,
    latestDateOption,
    selectedDate,
    availableDates,
    prevOlderDate,
    nextNewerDate,
    nextDaySlate,
    handleSelectDate,
    handleToggleChronicle,
  ]);

  // 7-date quick strip centered around selectedDate so user always sees adjacent days
  const quickStripDates = useMemo(() => {
    if (availableDates.length <= 7) return [...availableDates].reverse();
    const idx = Math.max(0, currentIndex);
    const start = Math.max(0, Math.min(idx - 3, availableDates.length - 7));
    return availableDates.slice(start, start + 7).reverse();
  }, [availableDates, currentIndex]);

  const datesBySeason = useMemo(() => {
    const s2027 = availableDates.filter((d) => d.seasonLabel === '2026-27');
    const s2026 = availableDates.filter((d) => d.seasonLabel !== '2026-27');
    return { s2027, s2026 };
  }, [availableDates]);

  const { isMetricAllowed } = useExperienceMetrics();
  const allowUsg = isMetricAllowed('usgEst');

  const allowedExplosions = useMemo(() => {
    if (!data) return [];
    return data.explosions.filter((item: any) => {
      if (item.triggerCategoryId === 'career_high') return true;
      if (!item.triggerMetricKey || isMetricAllowed(item.triggerMetricKey)) {
        return true;
      }
      if (Array.isArray(item.triggeredMetrics) && item.triggeredMetrics.length > 0) {
        return item.triggeredMetrics.some(
          (m: any) => m.id === 'career_high' || !m.metricKey || isMetricAllowed(m.metricKey)
        );
      }
      return false;
    });
  }, [data, isMetricAllowed]);

  const allowedSlumps = useMemo(() => {
    if (!data) return [];
    return data.slumps.filter((item: any) =>
      !item.triggerMetricKey ? true : isMetricAllowed(item.triggerMetricKey)
    );
  }, [data, isMetricAllowed]);

  const allowedRoleShifts = useMemo(() => {
    if (!data) return [];
    if (allowUsg) return data.roleShifts;
    return data.roleShifts.filter(
      (r: any) =>
        Math.abs(Number(r.minutesDelta || 0)) >= 5.0 ||
        Number(r.fga || 0) >= Number(r.fgaAvg || 0) + 3
    );
  }, [data, allowUsg]);

  const allowedStreakShifts = useMemo(() => {
    if (!data) return [];
    return data.streakShifts.filter((s: any) =>
      isMetricAllowed(inferGameDayStreakMetricKey(s))
    );
  }, [data, isMetricAllowed]);

  const normalizedLayout = useMemo(
    () => normalizeGamedayLayoutConfig(layoutConfig ?? DEFAULT_GAMEDAY_LAYOUT_CONFIG),
    [layoutConfig]
  );

  const orderedVisibleSections = useMemo(() => {
    const hiddenSet = new Set<GamedaySectionId>(normalizedLayout.hiddenSections);
    return normalizedLayout.sectionOrder.filter((id) => !hiddenSet.has(id));
  }, [normalizedLayout]);

  const visibleSectionNumberMap = useMemo(() => {
    const map = new Map<GamedaySectionId, string>();
    let idx = 0;
    for (const id of orderedVisibleSections) {
      if (id === 'king_and_potato' && !data?.linealTitles) continue;
      if (id === 'next_day_previews' && !nextDaySlate) continue;
      if (GAMEDAY_SECTION_META[id].supportsNumbering) {
        idx += 1;
        map.set(id, `0${idx}`);
      }
    }
    return map;
  }, [orderedVisibleSections, data?.linealTitles, nextDaySlate]);

  useEffect(() => {
    const visibleSet = new Set(orderedVisibleSections);
    if (
      (mobileSectionTab === 'alerts' && !visibleSet.has('alerts_table')) ||
      (mobileSectionTab === 'games' && !visibleSet.has('matchups')) ||
      (mobileSectionTab === 'performance' && !visibleSet.has('performance_table')) ||
      (mobileSectionTab === 'titles' && (!visibleSet.has('king_and_potato') || !data?.linealTitles)) ||
      (mobileSectionTab === 'previews' && (!visibleSet.has('next_day_previews') || !nextDaySlate))
    ) {
      setMobileSectionTab('all');
    }
  }, [orderedVisibleSections, mobileSectionTab, data?.linealTitles, nextDaySlate]);

  const dateAlerts = useMemo(() => alertsData?.alerts || [], [alertsData]);

  const section03CoveredMetricsByPlayer = useMemo(
    () => buildSection03CoveredMetricsByPlayer(dateAlerts),
    [dateAlerts]
  );

  const { rows: unifiedPerformanceRows, omittedExplosionsCount } = useMemo(
    () =>
      buildUnifiedPerformanceRows({
        allowedExplosions,
        allowedSlumps,
        allowedRoleShifts,
        section03CoveredMetricsByPlayer,
        showRepeatedFrom03,
        isMetricAllowed,
        experienceMode,
      }),
    [
      allowedExplosions,
      allowedSlumps,
      allowedRoleShifts,
      section03CoveredMetricsByPlayer,
      showRepeatedFrom03,
      isMetricAllowed,
      experienceMode,
    ]
  );

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg p-4 space-y-3 animate-pulse">
          <div className="h-5 w-64 bg-[#1E293B] rounded" />
          <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
            {Array.from({ length: 7 }).map((_, idx) => (
              <div key={idx} className="h-11 bg-[#1E293B] rounded-lg" />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="p-4 space-y-2 animate-pulse">
              <div className="h-3 w-28 bg-[#1E293B] rounded" />
              <div className="h-6 w-36 bg-[#1E293B] rounded" />
              <div className="h-3 w-40 bg-[#1E293B] rounded" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-44 bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg p-4 animate-pulse space-y-3"
            >
              <div className="h-4 w-48 bg-[#1E293B] rounded" />
              <div className="h-8 w-full bg-[#1E293B] rounded" />
              <div className="h-12 w-full bg-[#1E293B] rounded" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (errorMsg && !data) {
    return (
      <div className="bg-[#131C2E] border border-rose-500/40 rounded-xl sm:rounded-lg p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-rose-300">
            No se pudo cargar el Analizador de Jornadas
          </p>
          <p className="text-xs text-slate-400 mt-1">{errorMsg}</p>
        </div>
        <button
          type="button"
          onClick={() => void fetchGameDay(selectedDate || undefined, false)}
          className="min-h-[40px] px-4 py-2 text-xs font-semibold bg-orange-500 hover:bg-orange-400 text-slate-950 rounded-lg transition-colors whitespace-nowrap"
        >
          Reintentar carga
        </button>
      </div>
    );
  }

  if (!data) return null;

  const activeDateFormatted = formatCalendarChipDate(data.selectedDate);
  const brokenCount = allowedStreakShifts.filter((s: any) => s.status === 'broken').length;
  const extendedCount = allowedStreakShifts.filter(
    (s: any) => s.status === 'extended'
  ).length;

  const isSectionHiddenOnMobile = (id: GamedaySectionId): boolean => {
    if (mobileSectionTab === 'all') return false;
    if (mobileSectionTab === 'alerts') return id !== 'alerts_table';
    if (mobileSectionTab === 'games') return id !== 'matchups';
    if (mobileSectionTab === 'performance') return id !== 'performance_table';
    if (mobileSectionTab === 'titles') return id !== 'king_and_potato';
    if (mobileSectionTab === 'previews') return id !== 'next_day_previews';
    return false;
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* BLOCK 0: Smart Calendar Navigation Bar */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-orange-400 shrink-0" />
              <h2 className="text-sm sm:text-base font-semibold text-slate-100 truncate">
                {viewingNextDayPreview && nextDaySlate
                  ? `Próxima jornada · ${nextDaySlate.fullLabel}`
                  : `Jornada del ${activeDateFormatted.fullLabel}`}
              </h2>
              {switchingDate && (
                <RefreshCw className="w-3.5 h-3.5 text-orange-400 animate-spin shrink-0" />
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              {viewingNextDayPreview && nextDaySlate ? (
                <>
                  Temporada 2026–27 · {nextDaySlate.games.length}{' '}
                  {nextDaySlate.games.length === 1
                    ? 'partido programado'
                    : 'partidos programados'}{' '}
                  · Previas tácticas deterministas y Termómetro de Favorito
                </>
              ) : (
                <>
                  Temporada {data.seasonLabel} · {data.pulse.gamesCount}{' '}
                  {data.pulse.gamesCount === 1
                    ? 'partido disputado'
                    : 'partidos disputados'}{' '}
                  · Resumen integral sin abrir hojas individuales
                  {data.archiveMeta && (
                    <span className="font-mono tabular-nums">
                      {' · '}
                      <span
                        className={
                          data.archiveMeta.status === 'sealed'
                            ? 'text-emerald-400'
                            : 'text-sky-400'
                        }
                      >
                        {data.archiveMeta.status === 'sealed'
                          ? 'Archivo sellado'
                          : data.archiveMeta.daysUntilSeal > 0
                          ? `Consolidada · Sella en ${data.archiveMeta.daysUntilSeal} d`
                          : 'Archivo consolidado'}
                      </span>
                    </span>
                  )}
                </>
              )}
            </p>
            {!viewingNextDayPreview && data.isExhibitionSlate && (
              <p className="mt-1.5 text-[11px] text-amber-300/95">
                {data.specialEventLabel || 'Final Emirates NBA Cup'} · Partido especial de campeonato: marcador y boxscore oficiales, sin cómputo en clasificación ni estadísticas de Temporada Regular.
              </p>
            )}
          </div>

          {/* Prev / Calendar Select / Next Controls */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
            <button
              type="button"
              disabled={(!viewingNextDayPreview && !prevOlderDate) || switchingDate}
              onClick={() => {
                if (viewingNextDayPreview) {
                  setViewingNextDayPreview(false);
                  return;
                }
                if (prevOlderDate) handleSelectDate(prevOlderDate.date);
              }}
              className="min-h-[42px] sm:min-h-[36px] px-2.5 sm:px-3 py-1.5 inline-flex items-center gap-1 text-xs font-medium rounded-lg border border-[#1E293B] bg-[#0B1120] text-slate-200 hover:bg-[#182338] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <ChevronLeft className="w-4 h-4 text-orange-400" />
              <span>Anterior</span>
            </button>

            <div className="relative flex-1 sm:flex-initial min-w-[175px]">
              <select
                aria-label="Seleccionar fecha del calendario NBA"
                value={viewingNextDayPreview && nextDaySlate ? '__NEXT_DAY__' : data.selectedDate}
                onChange={(e) => handleSelectDate(e.target.value)}
                className="w-full min-h-[42px] sm:min-h-[36px] px-3 py-1.5 text-xs font-mono tabular-nums bg-[#0B1120] border border-[#1E293B] rounded-lg text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
              >
                {nextDaySlate && (
                  <optgroup label="Próxima jornada (Previas tácticas)">
                    <option value="__NEXT_DAY__">
                      Próxima · {nextDaySlate.fullLabel} ({nextDaySlate.games.length} PJ)
                    </option>
                  </optgroup>
                )}
                {datesBySeason.s2027.length > 0 && (
                  <optgroup label="Temporada 2026-27 (Actual)">
                    {datesBySeason.s2027.map((d) => {
                      const fmt = formatCalendarChipDate(d.date);
                      return (
                        <option key={d.date} value={d.date}>
                          {fmt.fullLabel}
                          {d.specialEventLabel ? ` · ${d.specialEventLabel}` : ''} ({d.gamesCount} PJ)
                        </option>
                      );
                    })}
                  </optgroup>
                )}
                {datesBySeason.s2026.length > 0 && (
                  <optgroup label="Temporada 2025-26 (Histórico)">
                    {datesBySeason.s2026.map((d) => {
                      const fmt = formatCalendarChipDate(d.date);
                      return (
                        <option key={d.date} value={d.date}>
                          {fmt.fullLabel} ({d.gamesCount} PJ)
                        </option>
                      );
                    })}
                  </optgroup>
                )}
              </select>
            </div>

            <button
              type="button"
              disabled={
                switchingDate ||
                viewingNextDayPreview ||
                (!nextNewerDate && !nextDaySlate)
              }
              onClick={() => {
                if (nextNewerDate) {
                  handleSelectDate(nextNewerDate.date);
                } else if (nextDaySlate) {
                  setViewingNextDayPreview(true);
                }
              }}
              className="min-h-[42px] sm:min-h-[36px] px-2.5 sm:px-3 py-1.5 inline-flex items-center gap-1 text-xs font-medium rounded-lg border border-[#1E293B] bg-[#0B1120] text-slate-200 hover:bg-[#182338] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Siguiente</span>
              <ChevronRight className="w-4 h-4 text-orange-400" />
            </button>

            {latestDateOption &&
              (viewingNextDayPreview || latestDateOption.date !== data.selectedDate) && (
                <button
                  type="button"
                  onClick={() => handleSelectDate(latestDateOption.date)}
                  className="min-h-[42px] sm:min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 transition-colors whitespace-nowrap shrink-0"
                >
                  Última jornada
                </button>
              )}
          </div>
        </div>

        {/* Horizontal Quick Scroller (Played dates + single Next Day slot) */}
        {(quickStripDates.length > 0 || nextDaySlate) && (
          <div className="pt-2.5 border-t border-[#1E293B] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {quickStripDates.map((d) => {
              const active = !viewingNextDayPreview && d.date === data.selectedDate;
              const isSpecial = Boolean(d.isExhibition || d.specialEventLabel);
              const fmt = formatCalendarChipDate(d.date);
              return (
                <button
                  key={d.date}
                  type="button"
                  onClick={() => handleSelectDate(d.date)}
                  className={`min-h-[44px] px-3 py-1.5 rounded-lg border text-left transition-colors whitespace-nowrap shrink-0 flex-1 min-w-[104px] ${
                    active
                      ? 'bg-orange-500 border-orange-500 text-slate-950 font-semibold'
                      : isSpecial
                      ? 'bg-[#0B1120] border-amber-500/45 text-amber-100 hover:bg-[#182338] hover:text-white'
                      : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:bg-[#182338] hover:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span>{fmt.weekday}</span>
                    <span
                      className={`font-mono tabular-nums ${
                        active
                          ? 'text-slate-950/85'
                          : isSpecial
                          ? 'text-amber-300'
                          : 'text-slate-400'
                      }`}
                    >
                      {isSpecial ? 'Copa' : `${d.gamesCount} PJ`}
                    </span>
                  </div>
                  <div className="text-xs font-mono tabular-nums mt-0.5">
                    {fmt.dayMonth}
                  </div>
                </button>
              );
            })}

            {nextDaySlate && (
              <button
                type="button"
                onClick={() => setViewingNextDayPreview(true)}
                className={`min-h-[44px] px-3 py-1.5 rounded-lg border text-left transition-colors whitespace-nowrap shrink-0 flex-1 min-w-[120px] ${
                  viewingNextDayPreview
                    ? 'bg-orange-500 border-orange-500 text-slate-950 font-semibold'
                    : 'bg-[#0B1120] border-orange-500/40 text-slate-200 hover:bg-[#182338] hover:text-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span
                    className={
                      viewingNextDayPreview
                        ? 'text-slate-950'
                        : 'text-orange-400 font-semibold'
                    }
                  >
                    Próxima
                  </span>
                  <span
                    className={`font-mono tabular-nums ${
                      viewingNextDayPreview ? 'text-slate-950/85' : 'text-slate-400'
                    }`}
                  >
                    {nextDaySlate.games.length} PJ
                  </span>
                </div>
                <div className="text-xs font-mono tabular-nums mt-0.5">
                  {nextDaySlate.weekdayShort} {nextDaySlate.dayMonthShort}
                </div>
              </button>
            )}
          </div>
        )}
      </section>

      {/* NEXT-DAY TACTICAL PREVIEWS MODE (strictly single next day) */}
      <SmoothUpdateRegion
        isUpdating={switchingDate || loadingAlerts}
        label="Actualizando jornada NBA…"
        className="space-y-7 sm:space-y-9"
      >
      {viewingNextDayPreview && nextDaySlate ? (
        <NextDayPreviewsSection
          slate={nextDaySlate}
          mode="full"
          onOpenPreview={(gameId) => setActivePreviewGameId(gameId)}
          onInspectEntity={onInspectEntity}
        />
      ) : (
        <>
          {/* Mobile Ergonomic Sub-Tab Bar (respects Admin block visibility) */}
          {(() => {
            const visibleSet = new Set(orderedVisibleSections);
            const mobileTabs: Array<{
              id: 'all' | 'alerts' | 'games' | 'performance' | 'titles' | 'previews';
              label: string;
            }> = [{ id: 'all', label: 'Todo' }];
            if (visibleSet.has('alerts_table')) {
              mobileTabs.push({ id: 'alerts', label: `Alertas (${dateAlerts.length})` });
            }
            if (visibleSet.has('matchups')) {
              mobileTabs.push({ id: 'games', label: `Partidos (${data.matchups.length})` });
            }
            if (visibleSet.has('performance_table')) {
              mobileTabs.push({
                id: 'performance',
                label: `Rendimiento (${unifiedPerformanceRows.length})`,
              });
            }
            if (visibleSet.has('king_and_potato') && data.linealTitles) {
              mobileTabs.push({
                id: 'titles',
                label: 'Rey y Patata',
              });
            }
            if (visibleSet.has('next_day_previews') && nextDaySlate) {
              mobileTabs.push({
                id: 'previews',
                label: `Previas (${nextDaySlate.games.length})`,
              });
            }
            if (mobileTabs.length <= 1) return null;
            return (
              <div className="lg:hidden flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-x-auto no-scrollbar">
                {mobileTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMobileSectionTab(tab.id)}
                    className={`min-h-[38px] px-3 text-[11px] font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      mobileSectionTab === tab.id
                        ? 'bg-orange-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            );
          })()}

          {orderedVisibleSections.map((sectionId) => {
            if (sectionId === 'kpi_pulse') {
              return (
                <GameDayKpiPulseStrip
                  key={sectionId}
                  data={data}
                  experienceMode={experienceMode}
                  hiddenOnMobile={isSectionHiddenOnMobile(sectionId)}
                  onInspectEntity={onInspectEntity}
                />
              );
            }

            if (sectionId === 'chronicle') {
              const activeChronicle = chronicleByDate[data.selectedDate];
              return (
                <div
                  key={sectionId}
                  className={isSectionHiddenOnMobile(sectionId) ? 'hidden lg:block' : ''}
                >
                  {/* COLLAPSIBLE GLOBAL DAILY CHRONICLE (Folded by default every morning) */}
                  <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg overflow-hidden">
                    <div className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <BookOpen className="w-4 h-4 text-orange-400 shrink-0" />
                          <h2 className="text-sm font-semibold text-slate-100 truncate">
                            Crónica Global y Scouting de la Jornada
                          </h2>
                          <MetricInfoTooltip
                            helpKey="gamedayGlobalChronicle"
                            align="left"
                          />
                        </div>
                        <p className="mt-0.5 text-xs text-slate-400 truncate">
                          {activeChronicle
                            ? activeChronicle.headline
                            : `Lectura periodística y táctica integral de los ${data.pulse.gamesCount} partidos del ${activeDateFormatted.dayMonth} (tendencias, figuras, hitos y actualidad NBA)`}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                        {chronicleOpen && activeChronicle && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleCopyChronicle()}
                              className="min-h-[42px] sm:min-h-[36px] px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium rounded-lg border border-[#1E293B] bg-[#0B1120] text-slate-200 hover:border-orange-500/40 hover:text-orange-300 transition-colors whitespace-nowrap"
                            >
                              {copiedChronicle ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                  <span className="text-emerald-400">Copiada</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5 text-orange-400" />
                                  <span>Copiar</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              title="Actualizar crónica con búsqueda de actualidad NBA"
                              disabled={loadingChronicle}
                              onClick={() => void fetchDailyChronicle(data.selectedDate, true)}
                              className="min-h-[42px] min-w-[42px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-lg border border-[#1E293B] bg-[#0B1120] text-slate-300 hover:text-orange-400 disabled:opacity-40 transition-colors"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${
                                  loadingChronicle ? 'animate-spin text-orange-400' : ''
                                }`}
                              />
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={handleToggleChronicle}
                          className={`min-h-[44px] sm:min-h-[38px] px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap flex-1 sm:flex-initial ${
                            chronicleOpen
                              ? 'border border-[#1E293B] bg-[#0B1120] text-slate-200 hover:bg-[#182338]'
                              : 'bg-orange-500 hover:bg-orange-400 text-slate-950'
                          }`}
                        >
                          <span>
                            {chronicleOpen
                              ? 'Plegar crónica'
                              : 'Leer crónica de la jornada'}
                          </span>
                          <ChevronDown
                            className={`w-4 h-4 transition-transform ${
                              chronicleOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    {chronicleOpen && (
                      <div className="border-t border-[#1E293B] bg-[#0B1120]/50 p-4 sm:p-6">
                        {loadingChronicle && !activeChronicle ? (
                          <div className="space-y-4">
                            <div className="flex items-center gap-2 text-xs text-orange-400">
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              <span>
                                Analizando los {data.pulse.gamesCount} encuentros y contrastando actualidad NBA...
                              </span>
                            </div>
                            <div className="space-y-2.5 animate-pulse max-w-3xl">
                              <div className="h-6 w-4/5 bg-[#1E293B] rounded" />
                              <div className="h-4 w-full bg-[#1E293B] rounded" />
                              <div className="h-4 w-11/12 bg-[#1E293B] rounded" />
                            </div>
                            <div className="pt-2 space-y-2.5 animate-pulse max-w-3xl">
                              <div className="h-4 w-full bg-[#1E293B] rounded" />
                              <div className="h-4 w-5/6 bg-[#1E293B] rounded" />
                              <div className="h-4 w-3/4 bg-[#1E293B] rounded" />
                            </div>
                          </div>
                        ) : chronicleError && !activeChronicle ? (
                          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                            <span className="text-rose-300">{chronicleError}</span>
                            <button
                              type="button"
                              onClick={() => void fetchDailyChronicle(data.selectedDate, true)}
                              className="px-3.5 py-1.5 font-semibold bg-orange-500 text-slate-950 rounded-lg hover:bg-orange-400 transition-colors"
                            >
                              Reintentar redacción
                            </button>
                          </div>
                        ) : activeChronicle ? (
                          <Suspense
                            fallback={
                              <div className="flex items-center gap-2 text-xs text-orange-400 py-4">
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                <span>Maquetando crónica editorial de la jornada...</span>
                              </div>
                            }
                          >
                            <GameDayChronicleBody
                              chronicle={activeChronicle}
                              data={data}
                              activeDateFormatted={activeDateFormatted}
                              brokenCount={brokenCount}
                              extendedCount={extendedCount}
                              loadingChronicle={loadingChronicle}
                              onRefreshChronicle={(date, force = true) =>
                                void fetchDailyChronicle(date, force)
                              }
                              onOpenReport={handleSetReportEventId}
                              onInspectEntity={onInspectEntity}
                            />
                          </Suspense>
                        ) : null}
                      </div>
                    )}
                  </section>
                </div>
              );
            }

            if (sectionId === 'ideal_five') {
              const secNum = visibleSectionNumberMap.get('ideal_five') || '01';
              return (
                <GameDayIdealFiveSection
                  key={sectionId}
                  data={data}
                  sectionNumber={secNum}
                  hiddenOnMobile={isSectionHiddenOnMobile(sectionId)}
                  watchlistIds={watchlistIds}
                  onToggleWatchlist={onToggleWatchlist}
                  onInspectEntity={onInspectEntity}
                />
              );
            }

            if (sectionId === 'alerts_table') {
              const secNum = visibleSectionNumberMap.get('alerts_table') || '02';
              return (
                <GameDayAlertsSection
                  key={sectionId}
                  data={data}
                  alertsData={alertsData}
                  dateAlerts={dateAlerts}
                  loadingAlerts={loadingAlerts}
                  sectionNumber={secNum}
                  hiddenOnMobile={isSectionHiddenOnMobile(sectionId)}
                  activeDateFormatted={activeDateFormatted}
                  watchlistIds={watchlistIds}
                  onInspectEntity={onInspectEntity}
                  onOpenReport={handleSetReportEventId}
                />
              );
            }

            if (sectionId === 'matchups') {
              const secNum = visibleSectionNumberMap.get('matchups') || '03';
              return (
                <GameDayMatchupsSection
                  key={sectionId}
                  data={data}
                  sectionNumber={secNum}
                  hiddenOnMobile={isSectionHiddenOnMobile(sectionId)}
                  experienceMode={experienceMode}
                  watchlistIds={watchlistIds}
                  injuriesIndex={injuriesIndex}
                  onToggleWatchlist={onToggleWatchlist}
                  onInspectEntity={onInspectEntity}
                  onOpenReport={handleSetReportEventId}
                />
              );
            }

            if (sectionId === 'performance_table') {
              const secNum = visibleSectionNumberMap.get('performance_table') || '04';
              return (
                <GameDayPerformanceSection
                  key={sectionId}
                  unifiedPerformanceRows={unifiedPerformanceRows}
                  omittedExplosionsCount={omittedExplosionsCount}
                  showRepeatedFrom03={showRepeatedFrom03}
                  onToggleShowRepeatedFrom03={toggleShowRepeatedFrom03}
                  sectionNumber={secNum}
                  alertsSectionNumber={visibleSectionNumberMap.get('alerts_table') || '03'}
                  hiddenOnMobile={isSectionHiddenOnMobile(sectionId)}
                  onInspectEntity={onInspectEntity}
                />
              );
            }

            if (sectionId === 'king_and_potato') {
              if (!data.linealTitles) return null;
              const secNum = visibleSectionNumberMap.get('king_and_potato') || '05';
              return (
                <GameDayLinealTitlesSection
                  key={sectionId}
                  linealTitles={data.linealTitles}
                  sectionNumber={secNum}
                  hiddenOnMobile={isSectionHiddenOnMobile(sectionId)}
                  onInspectEntity={onInspectEntity}
                  onOpenReport={handleSetReportEventId}
                  onOpenLinealTitlesHub={onOpenLinealTitlesHub}
                />
              );
            }

            if (sectionId === 'next_day_previews') {
              if (!nextDaySlate) return null;
              const secNum = visibleSectionNumberMap.get('next_day_previews') || '06';
              return (
                <div
                  key={sectionId}
                  className={isSectionHiddenOnMobile(sectionId) ? 'hidden lg:block' : ''}
                >
                  <NextDayPreviewsSection
                    slate={nextDaySlate}
                    mode="strip"
                    sectionNumber={secNum}
                    onOpenPreview={(gameId) => setActivePreviewGameId(gameId)}
                    onSwitchToNextDayView={() => setViewingNextDayPreview(true)}
                    onInspectEntity={onInspectEntity}
                  />
                </div>
              );
            }

            return null;
          })}
        </>
      )}
      </SmoothUpdateRegion>

      {/* TACTICAL PREVIEW MODAL FOR NEXT-DAY SCHEDULED GAMES */}
      {activePreviewGame && nextDaySlate && (
        <MatchupPreviewModal
          preview={activePreviewGame}
          allGamesOfDay={nextDaySlate.games}
          dateFullLabel={nextDaySlate.fullLabel}
          onSelectGame={(gameId) => setActivePreviewGameId(gameId)}
          onClose={() => setActivePreviewGameId(null)}
          onInspectEntity={onInspectEntity}
          allTeams={teams}
          allPlayers={players}
        />
      )}

      {/* FULL PASO B + NBA.COM GAME BOOK SCOUTING REPORT MODAL (lazy-loaded on demand) */}
      {activeReportEventId && (
        <SectionErrorBoundary
          variant="modal"
          sectionLabel="el Informe del Partido"
          resetKey={activeReportEventId}
          onClose={() => handleSetReportEventId(null)}
        >
          <Suspense
            fallback={
              <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
                <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl px-5 py-4 flex items-center gap-2.5 text-xs font-medium text-slate-200 shadow-2xl">
                  <RefreshCw className="w-4 h-4 text-orange-400 animate-spin shrink-0" />
                  <span>Cargando acta e informe del partido...</span>
                </div>
              </div>
            }
          >
            <GameScoutingReportModal
              eventId={activeReportEventId}
              experienceMode={experienceMode}
              onClose={() => handleSetReportEventId(null)}
              onInspectEntity={onInspectEntity}
              onRecordRecentGame={onRecordRecentGame}
              shortcutsBlocked={shortcutsBlocked}
              teams={teams}
              players={players}
            />
          </Suspense>
        </SectionErrorBoundary>
      )}
    </div>
  );
}
