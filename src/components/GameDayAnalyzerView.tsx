import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  MessageSquareQuote,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import type {
  ExperienceMode,
  GameDayAlertsPayload,
  GameDayChroniclePayload,
  GameDayHeroicClincher,
  GameDayMatchupCard,
  GameDayPayload,
  GameDayPlayerLine,
  InjuriesRotationPayload,
  MilestoneNotificationCategory,
  MilestoneNotificationItem,
  PlayerSummary,
  TeamSummary,
} from '../types/nba';
import { fetchGameDayAlerts } from '../utils/adminAuthClient';
import {
  DEFAULT_GAMEDAY_LAYOUT_CONFIG,
  GAMEDAY_SECTION_META,
  normalizeGamedayLayoutConfig,
  type GamedayLayoutConfig,
  type GamedaySectionId,
} from '../utils/gamedayLayoutConfig';
import { buildInjuriesLookupIndex } from '../utils/injuriesClient';
import { formatSigned } from '../utils/analytics';
import {
  renderEditorialParagraphs,
  renderHighlightedInline,
} from './editorialTextRenderers';

const GameScoutingReportModal = lazy(() =>
  import('./GameScoutingReportModal').then((m) => ({
    default: m.GameScoutingReportModal,
  }))
);
import {
  ButtonWithHoverTooltip,
  MetricInfoTooltip,
  SortableTh,
} from './MetricUiHelpers';
import {
  STICKY_THEAD_CLASS,
  sortRows,
  useTableSort,
} from '../utils/tableSort';
import { PlayerAvatar, TeamLogo, getTeamBrandColors } from './NbaVisuals';
import { useThemeStyle } from '../context/ThemeStyleContext';
import { useExperienceMetrics } from '../context/ExperienceMetricsContext';

function inferGameDayStreakMetricKey(st: any): string {
  const direct = st?.metricKey || st?.ruleMetricId;
  if (typeof direct === 'string' && direct.trim()) return direct;
  const hay = `${st?.id || ''} ${st?.thresholdLabel || ''} ${st?.unit || ''}`.toLowerCase();
  if (hay.includes('ts%') || hay.includes('true shooting')) return 'tsPct';
  if (hay.includes('efg')) return 'efgPct';
  if (hay.includes('gmsc') || hay.includes('game score')) return 'gameScore';
  if (hay.includes('usg') || hay.includes('uso')) return 'usgEst';
  if (hay.includes('pra')) return 'pra';
  if (hay.includes('stocks')) return 'stocks';
  if (hay.includes('ast/to')) return 'astTo';
  if (hay.includes('doble-doble') || hay.includes('dd2')) return 'doubleDouble';
  if (hay.includes('triple-doble') || hay.includes('td3')) return 'tripleDouble';
  if (hay.includes('3p%') || hay.includes('triple%')) return 'fg3Pct';
  if (hay.includes('3pm') || hay.includes('triple')) return 'fg3m';
  if (hay.includes('oreb') || hay.includes('reb. of')) return 'oreb';
  if (hay.includes('reb')) return 'rebounds';
  if (hay.includes('ast') || hay.includes('asist')) return 'assists';
  if (hay.includes('stl') || hay.includes('robo')) return 'steals';
  if (hay.includes('blk') || hay.includes('tap')) return 'blocks';
  if (hay.includes('tov') || hay.includes('pérd')) return 'turnovers';
  if (hay.includes('min')) return 'minutes';
  return 'points';
}

interface GameDayAnalyzerViewProps {
  players?: PlayerSummary[];
  teams?: TeamSummary[];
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
}

type AlertsCategoryFilter =
  | 'all'
  | 'records'
  | 'game'
  | 'heroic'
  | 'cumulative_imminent'
  | 'streak';

type PerformanceTypeFilter = 'all' | 'explosion' | 'slump' | 'role';

interface UnifiedPerformanceRow {
  rowKey: string;
  kind: 'explosion' | 'slump' | 'role';
  signalRank: number;
  signalLabel: string;
  playerId: string;
  playerName: string;
  teamAbbr: string;
  position: string;
  opponentAbbr: string;
  isHome: boolean;
  result: string;
  driverTag: string;
  nightDisplay: string;
  deltaDisplay: string;
  baselineDisplay: string;
  deltaSortValue: number;
  points: number;
  rebounds: number;
  assists: number;
  minutes: number;
  minutesAvg: number;
  minutesDelta: number;
  fgm?: number;
  fga?: number;
  gameScore: number;
  usgEst?: number;
  usgAvg?: number;
  usgDelta?: number;
  fgaAvg?: number;
  plusMinus?: number;
  overlapsSection03?: boolean;
  roleHeadline?: string;
  visibleSecondary: any[];
  visibleTriggered: any[];
}

function extractAlertCoveredMetrics(item: MilestoneNotificationItem): Set<string> {
  const covered = new Set<string>();
  if (!item || item.isImminent || item.entityType !== 'player') return covered;
  const id = String(item.id || '');
  const prefix = id.split(':')[0];

  if (prefix === 'pts') covered.add('points');
  else if (prefix === '3pm') covered.add('fg3m');
  else if (prefix === 'ast' || prefix === 'clean') covered.add('assists');
  else if (prefix === 'reb') covered.add('rebounds');
  else if (prefix === 'eff') covered.add('tsPct');
  else if (prefix === 'def') covered.add('stocks');
  else if (prefix === 'shpts') {
    const text = `${item.badgeText || ''} ${item.detail || ''}`;
    if (/\bPTS\b/.test(text)) covered.add('points');
    if (/\bREB\b/.test(text)) covered.add('rebounds');
    if (/\bAST\b/.test(text)) covered.add('assists');
    if (/\b3PM\b/.test(text)) covered.add('fg3m');
    if (/\b(ROB|TAP)\b/.test(text)) covered.add('stocks');
  }

  return covered;
}

function mapAlertCategoryToGroup(cat: MilestoneNotificationCategory): Exclude<AlertsCategoryFilter, 'all'> {
  if (cat === 'record') return 'records';
  if (cat === 'heroic') return 'heroic';
  if (cat === 'cumulative' || cat === 'imminent') return 'cumulative_imminent';
  if (cat === 'streak') return 'streak';
  return 'game';
}

function formatAlertCategoryLabelEs(item: MilestoneNotificationItem): string {
  if (item.isImminent || item.category === 'imminent') return 'Hito inminente';
  switch (item.category) {
    case 'record':
      return 'Récord';
    case 'heroic':
      return 'Clutch / Heroica';
    case 'triple_double':
      return 'Exhibición múltiple';
    case 'defense':
      return 'Impacto defensivo';
    case 'team':
      return 'Exhibición colectiva';
    case 'cumulative':
      return 'Barrera acumulada';
    case 'streak':
      return 'Racha';
    case 'scoring':
    default:
      return 'Actuación individual';
  }
}

function getAlertSeverityRank(item: MilestoneNotificationItem): number {
  if (item.severity === 'epic') return 4;
  if (item.severity === 'high') return 3;
  if (item.isImminent || item.category === 'imminent') return 2;
  return 1;
}

const SHORT_WEEKDAYS_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const SHORT_MONTHS_ES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

function formatCalendarChipDate(isoDate: string): {
  weekday: string;
  dayMonth: string;
  fullLabel: string;
} {
  const clean = (isoDate || '').slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return { weekday: '', dayMonth: clean, fullLabel: clean };
  }
  const [y, m, d] = parts;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const weekday = SHORT_WEEKDAYS_ES[dt.getUTCDay()] || '';
  const month = SHORT_MONTHS_ES[dt.getUTCMonth()] || '';
  return {
    weekday,
    dayMonth: `${d} ${month}`,
    fullLabel: `${weekday} ${d} ${month} ${y}`,
  };
}

export function GameDayAnalyzerView({
  players: _players = [],
  teams: _teams = [],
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
}: GameDayAnalyzerViewProps) {
  const { isV2, isV3 } = useThemeStyle();
  const injuriesIndex = useMemo(
    () => buildInjuriesLookupIndex(injuriesData),
    [injuriesData]
  );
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
  const [alertsCategoryFilter, setAlertsCategoryFilter] =
    useState<AlertsCategoryFilter>('all');
  const [alertsEntityFilter, setAlertsEntityFilter] = useState<
    'all' | 'player' | 'team'
  >('all');
  const [alertsSeverityFilter, setAlertsSeverityFilter] = useState<
    'all' | 'high' | 'epic'
  >('all');
  const [alertsOnlyWatchlist, setAlertsOnlyWatchlist] = useState<boolean>(false);
  const [alertsSearchQuery, setAlertsSearchQuery] = useState<string>('');
  const {
    sortKey: alertsSortKey,
    sortAsc: alertsSortAsc,
    toggleSort: toggleAlertsSort,
  } = useTableSort<'entityName' | 'categorySort' | 'metricSort' | 'matchupSort'>(
    'categorySort',
    false,
    ['entityName', 'matchupSort']
  );

  // Unified Performance & Rotation table state (04A + 04B + 05A)
  const [performanceTypeFilter, setPerformanceTypeFilter] =
    useState<PerformanceTypeFilter>('all');
  const [showRepeatedFrom03, setShowRepeatedFrom03] = useState<boolean>(false);
  const {
    sortKey: perfSortKey,
    sortAsc: perfSortAsc,
    toggleSort: togglePerfSort,
  } = useTableSort<'playerName' | 'signalRank' | 'deltaValue' | 'minutesDelta'>(
    'signalRank',
    false,
    ['playerName']
  );

  // Interactive UI filters & expanded states
  const [mobileSectionTab, setMobileSectionTab] = useState<
    'all' | 'alerts' | 'games' | 'performance'
  >('all');
  const [matchupFilter, setMatchupFilter] = useState<'all' | 'close' | 'watchlist'>(
    'all'
  );
  const [expandedEventIds, setExpandedEventIds] = useState<Set<string>>(new Set());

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

  const [expandedExplosionIds, setExpandedExplosionIds] = useState<
    Record<string, boolean>
  >({});

  const toggleExplosionDetails = useCallback((playerId: string) => {
    setExpandedExplosionIds((prev) => ({
      ...prev,
      [playerId]: !prev[playerId],
    }));
  }, []);

  const handleSetReportEventId = useCallback(
    (nextEventId: string | null) => {
      setSelectedReportEventId(nextEventId);
      onChangeReportEventId?.(nextEventId);
    },
    [onChangeReportEventId]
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

    const radarMd = ch.tacticalRadar
      ? [
          '## Radar Táctico de la Noche',
          ...ch.tacticalRadar.keys.map((k, idx) => `${idx + 1}. **${k.title}**: ${k.summary}`),
          ch.tacticalRadar.extremes.length > 0
            ? `Extremos Four Factors: ${ch.tacticalRadar.extremes.map((e) => `${e.label}: ${e.teamAbbr} (${e.valueDisplay}, ${e.matchupLabel})`).join(' · ')}`
            : '',
        ]
          .filter(Boolean)
          .join('\n')
      : '';
    const dynamicMd = ch.dynamicSections
      .map((sec) => `## ${sec.title}\n${sec.body}`)
      .join('\n\n');
    const vocesMd =
      ch.nightQuotes && ch.nightQuotes.length > 0
        ? [
            '## Voces de la Noche',
            ...ch.nightQuotes.map(
              (q) =>
                `> «${q.quoteEs}» — **${q.speaker}**${q.teamAbbr ? ` (${q.teamAbbr}${q.matchup ? ` · ${q.matchup}` : ''})` : ''}${q.sourceTitle ? ` · Vía ${q.sourceTitle}` : ''}`
            ),
          ].join('\n')
        : '';
    const clavesMd = ch.clavesList
      .map((item, idx) => `${idx + 1}. **${item.title}**: ${item.detail}`)
      .join('\n');

    const pizarrasCollectiveMd =
      ch.tacticalCollective && ch.engineMode !== 'upcoming_not_played'
        ? ch.tacticalCollective.chalkboardLeaders?.length
          ? `Líderes de Pizarra Oficial: ${ch.tacticalCollective.chalkboardLeaders
              .map((c) => `${c.label}: ${c.teamAbbr} ${c.value} PTS (${c.matchupLabel})`)
              .join(' · ')}`
          : ''
        : '';

    const text = [
      `# ${ch.headline}`,
      `_${ch.lead}_`,
      '',
      dynamicMd,
      '',
      '## Pizarras',
      radarMd,
      pizarrasCollectiveMd,
      ch.pizarrasSection,
      '',
      '## Hitos',
      ch.hitosSection,
      '',
      '## Españoles',
      ch.espanolesSection,
      vocesMd ? '' : null,
      vocesMd,
      '',
      '## Claves',
      clavesMd,
    ]
      .filter((line): line is string => line !== null && line !== undefined && (line === '' || Boolean(line)))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n');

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
    void fetchGameDay(
      selectedDateParam || undefined,
      false,
      selectedDateParam ? 'none' : 'replace'
    );
    void loadAlertsForDate(selectedDateParam || undefined, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (
      selectedDateParam &&
      data &&
      selectedDateParam !== data.selectedDate &&
      !switchingDate
    ) {
      setSelectedDate(selectedDateParam);
      setExpandedEventIds(new Set());
      setChronicleOpen(false);
      setChronicleError(null);
      void fetchGameDay(selectedDateParam, false, 'none');
      void loadAlertsForDate(selectedDateParam, false);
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
      if (!nextDate || nextDate === selectedDate) return;
      setSelectedDate(nextDate);
      setExpandedEventIds(new Set());
      setChronicleOpen(false);
      setChronicleError(null);
      onChangeDateParam?.(nextDate, 'push');
      void fetchGameDay(nextDate, false, 'none');
      void loadAlertsForDate(nextDate, false);
    },
    [selectedDate, fetchGameDay, loadAlertsForDate, onChangeDateParam]
  );

  const toggleExpandMatchup = useCallback((eventId: string) => {
    setExpandedEventIds((prev) => {
      const next = new Set(prev);
      if (next.has(eventId)) next.delete(eventId);
      else next.add(eventId);
      return next;
    });
  }, []);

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
  const latestDateOption = availableDates[0] || null;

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

  const filteredMatchups = useMemo(() => {
    if (!data) return [];
    return data.matchups.filter((m) => {
      if (matchupFilter === 'close') return m.margin <= 5;
      if (matchupFilter === 'watchlist') {
        const teamWatched =
          watchlistIds.has(`team:${m.away.teamId}`) ||
          watchlistIds.has(`team:${m.home.teamId}`);
        if (teamWatched) return true;
        const playerWatched =
          m.away.rotationPlayers.some((p) =>
            watchlistIds.has(`player:${p.playerId}`)
          ) ||
          m.home.rotationPlayers.some((p) =>
            watchlistIds.has(`player:${p.playerId}`)
          );
        return playerWatched;
      }
      return true;
    });
  }, [data, matchupFilter, watchlistIds]);

  const { isMetricAllowed } = useExperienceMetrics();
  const allowGmSc = isMetricAllowed('gameScore');
  const allowTsPct = isMetricAllowed('tsPct');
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
      (r: any) => Math.abs(Number(r.minutesDelta || 0)) >= 5.0 || Number(r.fga || 0) >= Number(r.fgaAvg || 0) + 3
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
      if (GAMEDAY_SECTION_META[id].supportsNumbering) {
        idx += 1;
        map.set(id, `0${idx}`);
      }
    }
    return map;
  }, [orderedVisibleSections]);

  useEffect(() => {
    const visibleSet = new Set(orderedVisibleSections);
    if (
      (mobileSectionTab === 'alerts' && !visibleSet.has('alerts_table')) ||
      (mobileSectionTab === 'games' && !visibleSet.has('matchups')) ||
      (mobileSectionTab === 'performance' && !visibleSet.has('performance_table'))
    ) {
      setMobileSectionTab('all');
    }
  }, [orderedVisibleSections, mobileSectionTab]);

  const chronicleHighlightEntities = useMemo(() => {
    if (!data) return [];
    const set = new Set<string>();
    if (data.mvpOfTheNight?.playerName) set.add(data.mvpOfTheNight.playerName);
    if (data.statementTeamWin?.teamName) set.add(data.statementTeamWin.teamName);
    for (const p of data.idealFive) {
      if (p.playerName) set.add(p.playerName);
    }
    for (const e of data.explosions) {
      if (e.playerName) set.add(e.playerName);
    }
    for (const s of data.slumps) {
      if (s.playerName) set.add(s.playerName);
    }
    for (const r of data.roleShifts) {
      if (r.playerName) set.add(r.playerName);
    }
    for (const st of data.streakShifts) {
      if (st.playerName) set.add(st.playerName);
    }
    for (const m of data.matchups) {
      for (const side of [m.away, m.home]) {
        if (side.name) set.add(side.name);
        if (side.topPlayer?.playerName) set.add(side.topPlayer.playerName);
        for (const rp of side.rotationPlayers) {
          if (rp.playerName) set.add(rp.playerName);
        }
      }
    }
    return Array.from(set);
  }, [data]);

  const matchupLookup = useMemo(() => {
    const byEvent = new Map<string, GameDayMatchupCard>();
    const byTeam = new Map<string, GameDayMatchupCard>();
    for (const m of data?.matchups || []) {
      if (m.eventId) byEvent.set(m.eventId, m);
      if (m.away?.abbr) byTeam.set(m.away.abbr.toUpperCase(), m);
      if (m.home?.abbr) byTeam.set(m.home.abbr.toUpperCase(), m);
    }
    return { byEvent, byTeam };
  }, [data?.matchups]);

  const dateAlerts = useMemo(() => alertsData?.alerts || [], [alertsData]);
  const alertsCategoryCounts = useMemo(() => {
    const counts = {
      all: dateAlerts.length,
      records: 0,
      game: 0,
      heroic: 0,
      cumulative_imminent: 0,
      streak: 0,
    };
    for (const item of dateAlerts) {
      counts[mapAlertCategoryToGroup(item.category)] += 1;
    }
    return counts;
  }, [dateAlerts]);

  const filteredDateAlerts = useMemo(() => {
    const q = alertsSearchQuery.trim().toLowerCase();
    return dateAlerts.filter((item) => {
      if (
        alertsCategoryFilter !== 'all' &&
        mapAlertCategoryToGroup(item.category) !== alertsCategoryFilter
      ) {
        return false;
      }
      if (alertsEntityFilter !== 'all' && item.entityType !== alertsEntityFilter) {
        return false;
      }
      if (alertsSeverityFilter === 'epic' && item.severity !== 'epic') {
        return false;
      }
      if (
        alertsSeverityFilter === 'high' &&
        item.severity !== 'epic' &&
        item.severity !== 'high'
      ) {
        return false;
      }
      if (
        alertsOnlyWatchlist &&
        !watchlistIds.has(`${item.entityType}:${item.entityId}`)
      ) {
        return false;
      }
      if (q) {
        const haystack = `${item.title} ${item.detail} ${item.entityName} ${item.teamAbbr} ${item.badgeText}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    dateAlerts,
    alertsCategoryFilter,
    alertsEntityFilter,
    alertsSeverityFilter,
    alertsOnlyWatchlist,
    alertsSearchQuery,
    watchlistIds,
  ]);

  const enrichedAlertsRows = useMemo(() => {
    return filteredDateAlerts.map((item) => {
      const directMatchup = item.eventId
        ? matchupLookup.byEvent.get(item.eventId)
        : undefined;
      const teamMatchup =
        !item.isImminent && item.teamAbbr
          ? matchupLookup.byTeam.get(item.teamAbbr.toUpperCase())
          : undefined;
      const matchup = directMatchup || teamMatchup;
      const resolvedEventId =
        item.eventId || (!item.isImminent && matchup?.eventId ? matchup.eventId : null);
      const matchupLabel = matchup
        ? `${matchup.away.abbr} @ ${matchup.home.abbr} · ${matchup.away.score}-${matchup.home.score}`
        : item.opponentAbbr && item.teamAbbr
        ? `${item.teamAbbr} vs ${item.opponentAbbr}`
        : item.isImminent
        ? 'Próximo partido'
        : 'Temporada 2026-27';

      return {
        item,
        resolvedEventId,
        matchupLabel,
        severityRank: getAlertSeverityRank(item),
        categoryLabel: formatAlertCategoryLabelEs(item),
      };
    });
  }, [filteredDateAlerts, matchupLookup]);

  const sortedAlertsRows = useMemo(() => {
    return sortRows(
      enrichedAlertsRows,
      (row) => {
        switch (alertsSortKey) {
          case 'entityName':
            return row.item.entityName;
          case 'matchupSort':
            return row.matchupLabel;
          case 'metricSort':
            return `${row.item.title || ''} ${row.item.badgeText || ''}`.trim();
          case 'categorySort':
          default:
            return row.severityRank * 100 + (row.item.mergedCount ?? 1);
        }
      },
      alertsSortAsc
    );
  }, [enrichedAlertsRows, alertsSortKey, alertsSortAsc]);

  const section03CoveredMetricsByPlayer = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const item of dateAlerts) {
      const covered = extractAlertCoveredMetrics(item);
      if (covered.size === 0 || !item.entityId) continue;
      const pid = String(item.entityId);
      let existing = map.get(pid);
      if (!existing) {
        existing = new Set<string>();
        map.set(pid, existing);
      }
      for (const mk of covered) existing.add(mk);
    }
    return map;
  }, [dateAlerts]);

  const { rows: unifiedPerformanceRows, omittedExplosionsCount } = useMemo(() => {
    const rows: UnifiedPerformanceRow[] = [];
    let omittedCount = 0;

    for (const item of allowedExplosions) {
      const rawTriggered = Array.isArray(item.triggeredMetrics)
        ? item.triggeredMetrics
        : [];
      const visibleTriggered = rawTriggered.filter(
        (m: any) =>
          m.id === 'career_high' || !m.metricKey || isMetricAllowed(m.metricKey)
      );
      // Skip pure Career-High-only records that had no relative 25-game spike (already in 03 Récords)
      const hasOnlyCareerHigh =
        (visibleTriggered.length > 0 &&
          visibleTriggered.every((m: any) => m.id === 'career_high')) ||
        (item.triggerCategoryId === 'career_high' && visibleTriggered.length === 0);
      if (hasOnlyCareerHigh) continue;

      const relativeTriggered = visibleTriggered.filter(
        (m: any) => m.id !== 'career_high'
      );
      const rawSecondary = Array.isArray(item.secondaryHighlights)
        ? item.secondaryHighlights
        : [];
      const visibleSecondaryAll = rawSecondary.filter(
        (m: any) =>
          m.id !== 'career_high' && (!m.metricKey || isMetricAllowed(m.metricKey))
      );

      const coveredBy03 = section03CoveredMetricsByPlayer.get(String(item.playerId));
      let hasOverlapWith03 = false;
      let activeTriggered = relativeTriggered;

      if (relativeTriggered.length > 0) {
        const uncovered = coveredBy03
          ? relativeTriggered.filter((m: any) => !coveredBy03.has(String(m.metricKey || '')))
          : relativeTriggered;
        hasOverlapWith03 = uncovered.length < relativeTriggered.length;
        if (uncovered.length === 0) {
          omittedCount += 1;
          if (!showRepeatedFrom03) continue;
        }
        activeTriggered = showRepeatedFrom03 ? relativeTriggered : uncovered;
      } else {
        const fallbackKey = String(item.triggerMetricKey || 'points');
        hasOverlapWith03 = Boolean(coveredBy03?.has(fallbackKey));
        if (hasOverlapWith03) {
          omittedCount += 1;
          if (!showRepeatedFrom03) continue;
        }
      }

      let driverTag = String(item.driverTag || 'Explosión');
      let nightDisplay = String(item.triggerNightDisplay || `${item.points} PTS`);
      const rawItemDelta = String(item.triggerDeltaDisplay || formatSigned(item.ptsDelta, 1));
      let deltaDisplay = rawItemDelta.startsWith('+') ? rawItemDelta : `+${rawItemDelta}`;
      let baselineDisplay = String(
        item.triggerBaselineDisplay || Number(item.ptsAvg ?? 0).toFixed(1)
      );
      let deltaNumeric = Number(item.triggerDeltaNumeric ?? item.ptsDelta ?? 0);
      let secondaryList = visibleSecondaryAll;

      if (activeTriggered.length > 0) {
        const primary = activeTriggered[0];
        const relDelta = String(primary.deltaDisplay || deltaDisplay);
        driverTag = primary.tag || driverTag;
        nightDisplay = primary.nightDisplay || nightDisplay;
        deltaDisplay = relDelta.startsWith('+') ? relDelta : `+${relDelta}`;
        baselineDisplay = primary.baselineDisplay || baselineDisplay;
        deltaNumeric = Number(primary.deltaNumeric ?? deltaNumeric);
        secondaryList = activeTriggered.slice(1);
      }

      const minVal = Number(item.minutes ?? 0);
      const minAvgVal = Number(item.minutesAvg ?? 0);
      const minDeltaVal =
        typeof item.minutesDelta === 'number'
          ? item.minutesDelta
          : minVal - minAvgVal;
      const usgVal = typeof item.usgEst === 'number' ? item.usgEst : undefined;
      const usgAvgVal = typeof item.usgAvg === 'number' ? item.usgAvg : undefined;
      const usgDeltaVal =
        typeof item.usgDelta === 'number'
          ? item.usgDelta
          : usgVal !== undefined && usgAvgVal !== undefined
          ? usgVal - usgAvgVal
          : undefined;

      rows.push({
        rowKey: `exp:${item.playerId}`,
        kind: 'explosion',
        signalRank: 300 + Math.abs(deltaNumeric),
        signalLabel: 'Explosión ▲',
        playerId: item.playerId,
        playerName: item.playerName,
        teamAbbr: item.teamAbbr,
        position: item.position || '',
        opponentAbbr: item.opponentAbbr,
        isHome: Boolean(item.isHome),
        result: item.result || '',
        driverTag,
        nightDisplay,
        deltaDisplay: `▲ ${deltaDisplay}`,
        baselineDisplay,
        deltaSortValue: deltaNumeric,
        points: Number(item.points ?? 0),
        rebounds: Number(item.rebounds ?? 0),
        assists: Number(item.assists ?? 0),
        minutes: minVal,
        minutesAvg: minAvgVal,
        minutesDelta: minDeltaVal,
        fgm: item.fgm,
        fga: item.fga,
        fgaAvg: typeof item.fgaAvg === 'number' ? item.fgaAvg : undefined,
        usgEst: usgVal,
        usgAvg: usgAvgVal,
        usgDelta: usgDeltaVal,
        plusMinus: typeof item.plusMinus === 'number' ? item.plusMinus : undefined,
        overlapsSection03: hasOverlapWith03,
        gameScore: Number(item.gameScore ?? 0),
        visibleSecondary: secondaryList,
        visibleTriggered: activeTriggered,
      });
    }

    for (const item of allowedSlumps) {
      const rawDelta = String(item.triggerDeltaDisplay || formatSigned(item.ptsDelta, 1));
      const cleanDelta = rawDelta.startsWith('-') || rawDelta.startsWith('+')
        ? rawDelta
        : `-${rawDelta}`;
      const minVal = Number(item.minutes ?? 0);
      const minAvgVal = Number(item.minutesAvg ?? 0);
      const minDeltaVal =
        typeof item.minutesDelta === 'number'
          ? item.minutesDelta
          : minVal - minAvgVal;
      const usgVal = typeof item.usgEst === 'number' ? item.usgEst : undefined;
      const usgAvgVal = typeof item.usgAvg === 'number' ? item.usgAvg : undefined;
      const usgDeltaVal =
        typeof item.usgDelta === 'number'
          ? item.usgDelta
          : usgVal !== undefined && usgAvgVal !== undefined
          ? usgVal - usgAvgVal
          : undefined;
      rows.push({
        rowKey: `slump:${item.playerId}`,
        kind: 'slump',
        signalRank: 200 + Math.abs(Number(item.ptsDelta ?? 0)),
        signalLabel: 'Batacazo ▼',
        playerId: item.playerId,
        playerName: item.playerName,
        teamAbbr: item.teamAbbr,
        position: item.position || '',
        opponentAbbr: item.opponentAbbr,
        isHome: Boolean(item.isHome),
        result: item.result || '',
        driverTag: String(item.driverTag || 'Batacazo'),
        nightDisplay: String(item.triggerNightDisplay || `${item.points} PTS`),
        deltaDisplay: `▼ ${cleanDelta}`,
        baselineDisplay: String(
          item.triggerBaselineDisplay || Number(item.ptsAvg ?? 0).toFixed(1)
        ),
        deltaSortValue: -Math.abs(Number(item.triggerDeltaNumeric ?? item.ptsDelta ?? 0)),
        points: Number(item.points ?? 0),
        rebounds: Number(item.rebounds ?? 0),
        assists: Number(item.assists ?? 0),
        minutes: minVal,
        minutesAvg: minAvgVal,
        minutesDelta: minDeltaVal,
        fgm: item.fgm,
        fga: item.fga,
        fgaAvg: typeof item.fgaAvg === 'number' ? item.fgaAvg : undefined,
        usgEst: usgVal,
        usgAvg: usgAvgVal,
        usgDelta: usgDeltaVal,
        plusMinus: typeof item.plusMinus === 'number' ? item.plusMinus : undefined,
        gameScore: Number(item.gameScore ?? 0),
        visibleSecondary: [],
        visibleTriggered: [],
      });
    }

    for (const r of allowedRoleShifts) {
      const driverTag =
        r.shiftType === 'dual_breakout'
          ? 'Minutos + Uso'
          : r.shiftType === 'minutes_spike'
          ? 'Pico de Minutos'
          : 'Pico de Uso (USG%)';
      const minVal = Number(r.minutes ?? 0);
      const minAvgVal = Number(r.minutesAvg ?? 0);
      rows.push({
        rowKey: `role:${r.playerId}`,
        kind: 'role',
        signalRank: 100 + Math.abs(Number(r.minutesDelta ?? 0)),
        signalLabel: 'Minutos y Rol',
        playerId: r.playerId,
        playerName: r.playerName,
        teamAbbr: r.teamAbbr,
        position: r.position || '',
        opponentAbbr: r.opponentAbbr,
        isHome: Boolean(r.isHome),
        result: r.result || '',
        driverTag,
        nightDisplay: `${minVal.toFixed(0)} MIN`,
        deltaDisplay: `▲ ${formatSigned(Number(r.minutesDelta ?? 0), 1)}m`,
        baselineDisplay: `${minAvgVal.toFixed(1)}m base`,
        deltaSortValue: Number(r.minutesDelta ?? 0),
        points: Number(r.points ?? 0),
        rebounds: Number(r.rebounds ?? 0),
        assists: Number(r.assists ?? 0),
        minutes: minVal,
        minutesAvg: minAvgVal,
        minutesDelta: Number(r.minutesDelta ?? 0),
        fga: r.fga,
        gameScore: Number(r.gameScore ?? 0),
        usgEst: Number(r.usgEst ?? 0),
        usgAvg: typeof r.usgAvg === 'number' ? r.usgAvg : undefined,
        usgDelta: Number(r.usgDelta ?? 0),
        fgaAvg: typeof r.fgaAvg === 'number' ? r.fgaAvg : undefined,
        plusMinus: typeof r.plusMinus === 'number' ? r.plusMinus : undefined,
        roleHeadline:
          experienceMode === 'simple' ? r.headlineSimple : r.headlineAdvanced,
        visibleSecondary: [],
        visibleTriggered: [],
      });
    }

    return { rows, omittedExplosionsCount: omittedCount };
  }, [allowedExplosions, allowedSlumps, allowedRoleShifts, section03CoveredMetricsByPlayer, showRepeatedFrom03, isMetricAllowed, experienceMode]);

  const performanceCounts = useMemo(() => {
    const counts = { all: unifiedPerformanceRows.length, explosion: 0, slump: 0, role: 0 };
    for (const row of unifiedPerformanceRows) {
      counts[row.kind] += 1;
    }
    return counts;
  }, [unifiedPerformanceRows]);

  const filteredPerformanceRows = useMemo(() => {
    if (performanceTypeFilter === 'all') return unifiedPerformanceRows;
    return unifiedPerformanceRows.filter((row) => row.kind === performanceTypeFilter);
  }, [unifiedPerformanceRows, performanceTypeFilter]);

  const sortedPerformanceRows = useMemo(() => {
    return sortRows(
      filteredPerformanceRows,
      (row) => {
        switch (perfSortKey) {
          case 'playerName':
            return row.playerName;
          case 'deltaValue':
            return row.deltaSortValue;
          case 'minutesDelta':
            return row.minutesDelta;
          case 'signalRank':
          default:
            return row.signalRank;
        }
      },
      perfSortAsc
    );
  }, [filteredPerformanceRows, perfSortKey, perfSortAsc]);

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
  const ptsDiffVsLeague =
    data.pulse.avgTotalPoints - data.pulse.leagueAvgTotalPoints;
  const brokenCount = allowedStreakShifts.filter((s: any) => s.status === 'broken').length;
  const extendedCount = allowedStreakShifts.filter(
    (s: any) => s.status === 'extended'
  ).length;

  const isSectionHiddenOnMobile = (id: GamedaySectionId): boolean => {
    if (mobileSectionTab === 'all') return false;
    if (mobileSectionTab === 'alerts') return id !== 'alerts_table';
    if (mobileSectionTab === 'games') return id !== 'matchups';
    if (mobileSectionTab === 'performance') return id !== 'performance_table';
    return false;
  };

  const getPositionSortRank = (rawPos: string): number => {
    const p = String(rawPos || '').trim().toUpperCase();
    if (p === 'PG' || p === 'B' || p === 'BASE') return 1;
    if (p === 'G') return 2;
    if (p === 'SG' || p === 'E' || p === 'ESCOLTA') return 3;
    if (p === 'G-F') return 4;
    if (p === 'F-G') return 5;
    if (p === 'SF' || p === 'A' || p === 'ALERO') return 6;
    if (p === 'F') return 7;
    if (p === 'PF' || p === 'AP' || p === 'ALA-PIVOT' || p === 'ALA-PÍVOT') return 8;
    if (p === 'F-C') return 9;
    if (p === 'C-F') return 10;
    if (p === 'C' || p === 'P' || p === 'PIVOT' || p === 'PÍVOT') return 11;
    return 12;
  };

  const getOrderedProtagonists = (players: GameDayPlayerLine[]): GameDayPlayerLine[] => {
    if (!players || players.length === 0) return [];
    const explicitStarters = players.filter((p) => p.isStarter === true);
    let starters: GameDayPlayerLine[] = [];
    let bench: GameDayPlayerLine[] = [];

    if (explicitStarters.length >= 5) {
      starters = explicitStarters.slice(0, 5);
      const starterIds = new Set(starters.map((s) => s.playerId));
      bench = players.filter((p) => !starterIds.has(p.playerId));
    } else {
      const sortedByMins = [...players].sort(
        (a, b) => b.minutes - a.minutes || b.gameScore - a.gameScore
      );
      starters = sortedByMins.slice(0, 5);
      const starterIds = new Set(starters.map((s) => s.playerId));
      bench = players.filter((p) => !starterIds.has(p.playerId));
    }

    const sortedStarters = [...starters].sort((a, b) => {
      const ra = getPositionSortRank(a.position);
      const rb = getPositionSortRank(b.position);
      if (ra !== rb) return ra - rb;
      return b.gameScore - a.gameScore || b.minutes - a.minutes;
    });

    const sortedBench = [...bench].sort(
      (a, b) => b.gameScore - a.gameScore || b.points - a.points || b.minutes - a.minutes
    );
    const bestSixthMan = sortedBench[0];

    return bestSixthMan ? [...sortedStarters.slice(0, 5), bestSixthMan] : sortedStarters.slice(0, 5);
  };

  const renderPlayerQuickRow = (p: GameDayPlayerLine) => {
    const watched = watchlistIds.has(`player:${p.playerId}`);
    const posLabel = String(p.position || '').trim();
    return (
      <div
        key={p.playerId}
        onClick={() => onInspectEntity('player', p.playerId)}
        className="px-2.5 py-1.5 hover:bg-[#182338] active:bg-[#182338] cursor-pointer transition-colors text-xs space-y-0.5"
      >
        {/* Línea 1 (Identidad) & Línea 2 (Box score principal con salto si en ancho no cabe) */}
        <div className="flex items-baseline justify-between gap-x-2 gap-y-0.5 flex-wrap">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <button
              type="button"
              aria-label={`Alternar favorito ${p.playerName}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggleWatchlist(`player:${p.playerId}`);
              }}
              className="w-5 h-5 -ml-0.5 flex items-center justify-center rounded text-slate-500 hover:text-orange-400 shrink-0"
            >
              <Star
                className={`w-3 h-3 ${
                  watched ? 'fill-orange-400 text-orange-400' : ''
                }`}
              />
            </button>
            <PlayerAvatar
              playerId={p.playerId}
              name={p.playerName}
              teamAbbr={p.teamAbbr}
              size="xs"
            />
            <div className="flex items-center gap-1 min-w-0 flex-1">
              {posLabel && (
                <span className="font-mono text-[10px] font-semibold text-slate-400 shrink-0">
                  {posLabel}
                </span>
              )}
              <span
                title={p.playerName}
                className="font-semibold text-slate-100 text-xs leading-tight break-words"
              >
                {p.playerName}
              </span>
            </div>
          </div>

          <div className="font-mono tabular-nums text-xs font-bold text-slate-100 whitespace-nowrap pl-6 sm:pl-0 shrink-0 ml-auto">
            {p.points}P · {p.rebounds}R · {p.assists}A
          </div>
        </div>

        {/* Línea 3: El resto de los datos (minutos, tiro e impacto / valoración) */}
        <div className="pl-6 sm:pl-7 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400">
          <div className="truncate min-w-0 text-slate-400">
            <span>{p.minutes.toFixed(0)}m</span>
            <span className="text-slate-600" aria-hidden="true"> · </span>
            <span>{p.fgm}/{p.fga} TC</span>
            {p.fg3m > 0 && (
              <>
                <span className="text-slate-600" aria-hidden="true"> · </span>
                <span>{p.fg3m} T3</span>
              </>
            )}
          </div>

          <div className="shrink-0 text-right whitespace-nowrap">
            {experienceMode === 'advanced' ? (
              <span className="text-orange-300 font-medium">
                GmSc {p.gameScore.toFixed(1)}
              </span>
            ) : (
              <span
                className={
                  p.plusMinus > 0
                    ? 'text-emerald-400 font-medium'
                    : p.plusMinus < 0
                    ? 'text-rose-400 font-medium'
                    : 'text-slate-400 font-medium'
                }
              >
                {p.plusMinus >= 0 ? `+${p.plusMinus}` : p.plusMinus} +/-
              </span>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderMatchupCard = (m: GameDayMatchupCard) => {
    const isExpanded = expandedEventIds.has(m.eventId);
    const takeaways =
      experienceMode === 'simple'
        ? m.keyTakeawaysSimple
        : m.keyTakeawaysAdvanced;
    const contextColorClass =
      m.contextTone === 'amber'
        ? 'text-amber-300'
        : m.contextTone === 'emerald'
        ? 'text-emerald-400'
        : 'text-slate-400';

    const matchHighlightEntities = [
      m.away.name,
      m.home.name,
      m.away.shortName,
      m.home.shortName,
      ...m.away.rotationPlayers.map((p) => p.playerName),
      ...m.home.rotationPlayers.map((p) => p.playerName),
    ].filter((x): x is string => Boolean(x));

    const awayBrand = getTeamBrandColors(m.away.abbr, m.away.teamId);
    const homeBrand = getTeamBrandColors(m.home.abbr, m.home.teamId);

    return (
      <article
        key={m.eventId}
        className="bg-[#131C2E] border border-[#1E293B] hover:border-orange-500/40 rounded-xl sm:rounded-lg overflow-hidden flex flex-col justify-between transition-colors"
      >
        {isV2 && (
          <div
            aria-hidden="true"
            className="h-[3px] w-full shrink-0"
            style={{
              background: `linear-gradient(90deg, ${awayBrand.primary} 0%, ${awayBrand.primary} 45%, ${homeBrand.primary} 55%, ${homeBrand.primary} 100%)`,
            }}
          />
        )}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setSelectedReportEventId(m.eventId)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setSelectedReportEventId(m.eventId);
            }
          }}
          className="cursor-pointer focus:outline-none"
        >
          {/* Top Metadata Line (Zero-Pill clean inline typography) */}
          <div className="px-4 py-2.5 border-b border-[#1E293B] bg-[#0F172A]/60 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 min-w-0 truncate">
              {Array.isArray(m.heroicClinchers) && m.heroicClinchers.length > 0 && (() => {
                const leadHc = m.heroicClinchers[0];
                const isBB = leadHc.shotType === 'buzzer_beater';
                return (
                  <>
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap shrink-0 ${
                        isBB
                          ? 'bg-orange-500/15 border-orange-500/40 text-orange-300'
                          : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      }`}
                    >
                      {isBB ? (
                        <Zap className="w-3 h-3 text-orange-400 shrink-0" />
                      ) : (
                        <Target className="w-3 h-3 text-emerald-400 shrink-0" />
                      )}
                      <span>{isBB ? 'Buzzer Beater' : 'Game Winner'}</span>
                    </span>
                    <span className="text-slate-600" aria-hidden="true">
                      ·
                    </span>
                  </>
                );
              })()}
              <span className={`font-semibold whitespace-nowrap ${contextColorClass}`}>
                {m.contextTag}
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="font-mono tabular-nums text-slate-400 whitespace-nowrap">
                Dif. {m.margin} pts
              </span>
              {experienceMode === 'advanced' && (
                <>
                  <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-slate-400 hidden sm:inline whitespace-nowrap">
                    Pace {m.pace.toFixed(1)}
                  </span>
                </>
              )}
            </div>
            <span className="font-mono tabular-nums text-[11px] text-orange-300/90 whitespace-nowrap shrink-0">
              Total {m.totalPoints} PTS · Ver crónica →
            </span>
          </div>

          {/* Scoreboard Rows (Visitor & Home) */}
          <div className="p-4 space-y-2.5 border-b border-[#1E293B]">
            {[
              { side: m.away, roleLabel: 'Visitante' },
              { side: m.home, roleLabel: 'Local' },
            ].map(({ side, roleLabel }) => {
              const teamWatched = watchlistIds.has(`team:${side.teamId}`);
              return (
                <div
                  key={side.abbr}
                  className="flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={`Alternar seguimiento ${side.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleWatchlist(`team:${side.teamId}`);
                      }}
                      className="min-w-[32px] min-h-[32px] -ml-1.5 flex items-center justify-center rounded text-slate-500 hover:text-orange-400 shrink-0"
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${
                          teamWatched ? 'fill-orange-400 text-orange-400' : ''
                        }`}
                      />
                    </button>
                    <TeamLogo
                      abbr={side.abbr}
                      teamId={side.teamId}
                      size="sm"
                      framed
                    />
                    <div className="text-left min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`font-mono text-xs font-bold whitespace-nowrap ${
                            side.isWinner
                              ? 'text-orange-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {side.abbr}
                        </span>
                        <span
                          className={`text-sm truncate ${
                            side.isWinner
                              ? 'font-semibold text-slate-100'
                              : 'font-normal text-slate-300'
                          }`}
                        >
                          {side.name}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono tabular-nums flex flex-wrap items-center gap-x-1.5">
                        <span>{side.recordAfter}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-sans">{roleLabel}</span>
                        {side.isBackToBack && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-300 font-sans">
                              Sin descanso (B2B)
                            </span>
                          </>
                        )}
                        {(() => {
                          const teamInj = injuriesIndex.byTeamAbbr.get(
                            side.abbr.toUpperCase()
                          );
                          if (!teamInj || teamInj.totalInjured === 0) return null;
                          const tip = teamInj.injuries
                            .slice(0, 5)
                            .map((x) => `${x.name} (${x.shortTag}: ${x.detailEs})`)
                            .join(' | ');
                          const summaryTxt =
                            teamInj.outOrIrCount > 0
                              ? `${teamInj.outOrIrCount} Out/IR`
                              : `${teamInj.totalInjured} en parte`;
                          return (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                title={`Parte médico actual ${side.abbr}: ${tip}`}
                                className="font-sans text-rose-300/90"
                              >
                                Parte: {summaryTxt}
                                {teamInj.vacatedMinutes >= 15
                                  ? ` (-${teamInj.vacatedMinutes.toFixed(0)}m)`
                                  : ''}
                              </span>
                            </>
                          );
                        })()}
                        {experienceMode === 'advanced' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{side.efgPct.toFixed(1)}% eFG</span>
                            <span aria-hidden="true">·</span>
                            <span>{side.fg3m} T3</span>
                            <span aria-hidden="true">·</span>
                            <span>{side.tov} PER</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`font-mono tabular-nums text-xl sm:text-2xl shrink-0 ${
                      side.isWinner
                        ? 'font-bold text-slate-100'
                        : 'font-medium text-slate-400'
                    }`}
                  >
                    {side.score}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Star Matchup Strip */}
          {(m.away.topPlayer || m.home.topPlayer) && (
            <div className="px-4 py-2.5 border-b border-[#1E293B] bg-[#0B1120]/45 grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3 text-xs">
              {[m.away.topPlayer, m.home.topPlayer].map((tp, idx) =>
                tp ? (
                  <button
                    key={tp.playerId}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onInspectEntity('player', tp.playerId);
                    }}
                    className="flex items-center justify-between gap-2 text-left hover:text-orange-300 transition-colors min-w-0"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <PlayerAvatar
                        playerId={tp.playerId}
                        name={tp.playerName}
                        teamAbbr={tp.teamAbbr}
                        size="xs"
                      />
                      <span className="truncate font-medium text-slate-200">
                        <span className="font-mono text-slate-400 mr-1.5">
                          {tp.teamAbbr}
                        </span>
                        {tp.playerName}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-300 whitespace-nowrap shrink-0">
                      {tp.points}P · {tp.rebounds}R · {tp.assists}A
                    </span>
                  </button>
                ) : (
                  <div key={idx} className="text-slate-500">
                    —
                  </div>
                )
              )}
            </div>
          )}

          {/* Heroic Clincher Callout (Buzzer Beater / Game Winner) */}
          {Array.isArray(m.heroicClinchers) && m.heroicClinchers.length > 0 && (
            <div className="px-4 py-2 border-b border-[#1E293B] bg-[#0B1120]/70 space-y-1.5">
              {m.heroicClinchers.map((hc, hcIdx) => {
                const isBB = hc.shotType === 'buzzer_beater';
                return (
                  <div
                    key={hc.id || `${hc.eventId}-${hc.shotType}-${hcIdx}`}
                    className={`flex items-start gap-2 rounded-md border px-2.5 py-1.5 text-xs ${
                      isBB
                        ? 'bg-orange-500/10 border-orange-500/35 text-orange-100'
                        : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-100'
                    }`}
                  >
                    {isBB ? (
                      <Zap className="w-3.5 h-3.5 text-orange-400 shrink-0 mt-0.5" />
                    ) : (
                      <Target className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1 leading-snug">
                      <span
                        className={`font-semibold ${
                          isBB ? 'text-orange-300' : 'text-emerald-300'
                        }`}
                      >
                        {isBB ? 'Buzzer Beater sobre la bocina' : 'Game Winner decisivo'}
                      </span>{' '}
                      <span className="font-mono text-[11px] text-slate-300">
                        ({isBB ? `0.0s · reloj ${hc.clock}` : `${hc.clock}`} · {hc.periodLabel})
                      </span>
                      <span className="text-slate-400"> · </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (hc.playerId) onInspectEntity('player', hc.playerId);
                        }}
                        className="font-semibold text-white hover:text-orange-300 underline-offset-2 hover:underline"
                      >
                        {hc.jersey ? `#${hc.jersey} ` : ''}
                        {hc.playerName}
                      </button>{' '}
                      <span className="font-mono text-[11px] text-slate-400">
                        ({hc.teamAbbr})
                      </span>
                      {hc.actionEs ? (
                        <span className="text-slate-300"> — {hc.actionEs}</span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 2 Automatic Tactical Game Keys */}
          <div className="px-4 py-3 space-y-1.5">
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex items-center justify-between text-[11px] text-slate-400"
            >
              <span className="font-medium text-slate-300">
                Claves del partido
              </span>
              <MetricInfoTooltip
                helpKey="gamedayMatchKeys"
                align="right"
                iconClassName="w-3 h-3"
              />
            </div>
            <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
              {takeaways.map((sentence, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="font-mono text-orange-400 shrink-0 mt-0.5">
                    {idx + 1}.
                  </span>
                  <span>
                    {renderHighlightedInline(sentence, matchHighlightEntities)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Action Bar: Full Scouting Report Modal + Quick Inline Players Drawer */}
        <div className="border-t border-[#1E293B]">
          <div className="grid grid-cols-2 divide-x divide-[#1E293B]">
            <button
              type="button"
              onClick={() => handleSetReportEventId(m.eventId)}
              className="min-h-[44px] px-3 py-2 flex items-center justify-center gap-1.5 text-xs font-semibold text-orange-400 hover:bg-[#182338] active:bg-[#182338] transition-colors whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>Informe y crónica</span>
            </button>

            <button
              type="button"
              onClick={() => toggleExpandMatchup(m.eventId)}
              className="min-h-[44px] px-3 py-2 flex items-center justify-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white hover:bg-[#182338] active:bg-[#182338] transition-colors whitespace-nowrap"
            >
              <span>
                {isExpanded
                  ? 'Ocultar protagonistas'
                  : `Protagonistas (${
                      m.away.rotationPlayers.length +
                      m.home.rotationPlayers.length
                    })`}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform shrink-0 ${
                  isExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>

          {isExpanded && (
            <div className="border-t border-[#1E293B] bg-[#0B1120]/60 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#1E293B]">
              {[m.away, m.home].map((side) => (
                <div key={side.abbr} className="divide-y divide-[#1E293B]/70 min-w-0">
                  <div className="px-2.5 py-1.5 bg-[#0F172A]/80 flex items-center justify-between text-[11px] text-slate-300 gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => onInspectEntity('team', side.teamId)}
                      className="inline-flex items-center gap-1.5 font-semibold hover:text-orange-300 transition-colors min-w-0 truncate"
                    >
                      <TeamLogo abbr={side.abbr} teamId={side.teamId} size="xs" />
                      <span className="truncate">
                        {side.shortName || side.name} ({side.score})
                      </span>
                    </button>
                    <span className="font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                      {experienceMode === 'advanced'
                        ? `OffRtg ${side.offRtg.toFixed(1)}`
                        : `${side.ast} AST · ${side.reb} REB`}
                    </span>
                  </div>
                  {side.rotationPlayers.length === 0 ? (
                    <p className="p-2.5 text-xs text-slate-500">
                      Sin desglose individual registrado en esta fecha.
                    </p>
                  ) : (
                    getOrderedProtagonists(side.rotationPlayers).map(renderPlayerQuickRow)
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </article>
    );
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
                Jornada del {activeDateFormatted.fullLabel}
              </h2>
              {switchingDate && (
                <RefreshCw className="w-3.5 h-3.5 text-orange-400 animate-spin shrink-0" />
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Temporada {data.seasonLabel} · {data.pulse.gamesCount}{' '}
              {data.pulse.gamesCount === 1
                ? 'partido disputado'
                : 'partidos disputados'}{' '}
              · Resumen integral sin abrir hojas individuales
            </p>
          </div>

          {/* Prev / Calendar Select / Next Controls */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
            <button
              type="button"
              disabled={!prevOlderDate || switchingDate}
              onClick={() => prevOlderDate && handleSelectDate(prevOlderDate.date)}
              className="min-h-[42px] sm:min-h-[36px] px-2.5 sm:px-3 py-1.5 inline-flex items-center gap-1 text-xs font-medium rounded-lg border border-[#1E293B] bg-[#0B1120] text-slate-200 hover:bg-[#182338] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <ChevronLeft className="w-4 h-4 text-orange-400" />
              <span>Anterior</span>
            </button>

            <div className="relative flex-1 sm:flex-initial min-w-[175px]">
              <select
                aria-label="Seleccionar fecha del calendario NBA"
                value={data.selectedDate}
                onChange={(e) => handleSelectDate(e.target.value)}
                className="w-full min-h-[42px] sm:min-h-[36px] px-3 py-1.5 text-xs font-mono tabular-nums bg-[#0B1120] border border-[#1E293B] rounded-lg text-slate-100 focus:outline-none focus:border-orange-500"
              >
                {datesBySeason.s2027.length > 0 && (
                  <optgroup label="Temporada 2026-27 (Actual)">
                    {datesBySeason.s2027.map((d) => {
                      const fmt = formatCalendarChipDate(d.date);
                      return (
                        <option key={d.date} value={d.date}>
                          {fmt.fullLabel} ({d.gamesCount} PJ)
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
              disabled={!nextNewerDate || switchingDate}
              onClick={() => nextNewerDate && handleSelectDate(nextNewerDate.date)}
              className="min-h-[42px] sm:min-h-[36px] px-2.5 sm:px-3 py-1.5 inline-flex items-center gap-1 text-xs font-medium rounded-lg border border-[#1E293B] bg-[#0B1120] text-slate-200 hover:bg-[#182338] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Siguiente</span>
              <ChevronRight className="w-4 h-4 text-orange-400" />
            </button>

            {latestDateOption && latestDateOption.date !== data.selectedDate && (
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

        {/* Horizontal 7-Day Quick Scroller */}
        {quickStripDates.length > 0 && (
          <div className="pt-2.5 border-t border-[#1E293B] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {quickStripDates.map((d) => {
              const active = d.date === data.selectedDate;
              const fmt = formatCalendarChipDate(d.date);
              return (
                <button
                  key={d.date}
                  type="button"
                  onClick={() => handleSelectDate(d.date)}
                  className={`min-h-[44px] px-3 py-1.5 rounded-lg border text-left transition-colors whitespace-nowrap shrink-0 flex-1 min-w-[104px] ${
                    active
                      ? 'bg-orange-500 border-orange-500 text-slate-950 font-semibold'
                      : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:bg-[#182338] hover:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span>{fmt.weekday}</span>
                    <span
                      className={`font-mono tabular-nums ${
                        active ? 'text-slate-950/85' : 'text-slate-400'
                      }`}
                    >
                      {d.gamesCount} PJ
                    </span>
                  </div>
                  <div className="text-xs font-mono tabular-nums mt-0.5">
                    {fmt.dayMonth}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Mobile Ergonomic Sub-Tab Bar (respects Admin block visibility) */}
      {(() => {
        const visibleSet = new Set(orderedVisibleSections);
        const mobileTabs: Array<{
          id: 'all' | 'alerts' | 'games' | 'performance';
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
            <div
              key={sectionId}
              className={isSectionHiddenOnMobile(sectionId) ? 'hidden lg:block' : ''}
            >
              {/* Homogeneous 4-Column KPI Summary Strip (with (i) Info Tooltips) */}
              <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg overflow-hidden [&>*:nth-child(odd)]:border-r [&>*:nth-child(odd)]:border-[#1E293B] [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(-n+2)]:border-[#1E293B] lg:[&>*]:border-b-0 lg:[&>*]:border-r lg:[&>*:last-child]:border-r-0">
        {/* KPI 1: Pulso de la Jornada */}
        <div className="p-3.5 sm:p-4 min-w-0 flex flex-col">
          <div className="flex items-start justify-between gap-1.5 text-[11px] sm:text-xs text-slate-400 leading-snug">
            <span>Pulso de la jornada</span>
            <div className="shrink-0">
              <MetricInfoTooltip helpKey="gamedayPulse" />
            </div>
          </div>
          <p className="mt-1.5 text-sm sm:text-base font-semibold font-mono tabular-nums text-slate-100 leading-snug">
            {data.pulse.gamesCount} PJ · {data.pulse.avgTotalPoints.toFixed(1)}{' '}
            <span className="text-[11px] font-sans font-normal text-slate-400">
              PTS
            </span>
          </p>
          <p className="mt-1 text-[11px] sm:text-xs font-mono tabular-nums text-slate-300 leading-snug">
            {data.pulse.closeGamesCount} apretados (≤5)
          </p>
          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400 leading-snug">
            {formatSigned(ptsDiffVsLeague, 1)} vs media NBA
          </p>
        </div>

        {/* KPI 2: MVP de la Noche */}
        <div
          onClick={() =>
            data.mvpOfTheNight &&
            onInspectEntity('player', data.mvpOfTheNight.playerId)
          }
          className={`p-3.5 sm:p-4 min-w-0 flex flex-col transition-colors ${
            data.mvpOfTheNight
              ? 'hover:bg-[#182338] active:bg-[#182338] cursor-pointer'
              : ''
          }`}
        >
          <div className="flex items-start justify-between gap-1.5 text-[11px] sm:text-xs text-slate-400 leading-snug">
            <span>MVP de la noche</span>
            <div className="shrink-0">
              <MetricInfoTooltip helpKey="gamedayMvp" />
            </div>
          </div>
          <div className="mt-1.5 flex items-start gap-2.5 min-w-0">
            {data.mvpOfTheNight && (
              <div className="shrink-0 pt-0.5">
                <PlayerAvatar
                  playerId={data.mvpOfTheNight.playerId}
                  name={data.mvpOfTheNight.playerName}
                  teamAbbr={data.mvpOfTheNight.teamAbbr}
                  showTeamBadge
                  size="sm"
                />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm sm:text-base font-semibold text-slate-100 leading-snug break-words">
                {data.mvpOfTheNight ? data.mvpOfTheNight.playerName : '—'}
              </p>
              {data.mvpOfTheNight ? (
                <>
                  <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-orange-400 leading-snug">
                    {data.mvpOfTheNight.points}P · {data.mvpOfTheNight.rebounds}R ·{' '}
                    {data.mvpOfTheNight.assists}A
                  </p>
                  <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400 leading-snug">
                    GmSc {data.mvpOfTheNight.gameScore.toFixed(1)}
                  </p>
                </>
              ) : (
                <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-slate-400 leading-snug">
                  Sin registros
                </p>
              )}
            </div>
          </div>
        </div>

        {/* KPI 3: Mayor Explosión Individual */}
        <div
          onClick={() =>
            data.topExplosion &&
            onInspectEntity('player', data.topExplosion.playerId)
          }
          className={`p-3.5 sm:p-4 min-w-0 flex flex-col transition-colors ${
            data.topExplosion
              ? 'hover:bg-[#182338] active:bg-[#182338] cursor-pointer'
              : ''
          }`}
        >
          <div className="flex items-start justify-between gap-1.5 text-[11px] sm:text-xs text-slate-400 leading-snug">
            <span>Mayor explosión vs media 2026-27</span>
            <div className="shrink-0">
              <MetricInfoTooltip helpKey="gamedaySingleZ" />
            </div>
          </div>
          <div className="mt-1.5 flex items-start gap-2.5 min-w-0">
            {data.topExplosion && (
              <div className="shrink-0 pt-0.5">
                <PlayerAvatar
                  playerId={data.topExplosion.playerId}
                  name={data.topExplosion.playerName}
                  teamAbbr={data.topExplosion.teamAbbr}
                  showTeamBadge
                  size="sm"
                />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm sm:text-base font-semibold text-slate-100 leading-snug break-words">
                {data.topExplosion ? data.topExplosion.playerName : '—'}
              </p>
              {data.topExplosion ? (
                <>
                  <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-emerald-400 leading-snug">
                    ▲{' '}
                    {data.topExplosion.triggerNightDisplay ||
                      `${data.topExplosion.points} PTS`}{' '}
                    (
                    {data.topExplosion.triggerDeltaDisplay
                      ? data.topExplosion.triggerDeltaDisplay.startsWith('+') ||
                        data.topExplosion.triggerDeltaDisplay.startsWith('-')
                        ? data.topExplosion.triggerDeltaDisplay
                        : (data.topExplosion.triggerDeltaNumeric >= 0 ? '+' : '') +
                          data.topExplosion.triggerDeltaDisplay
                      : formatSigned(data.topExplosion.ptsDelta, 1)}
                    )
                  </p>
                  <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400 leading-snug break-words">
                    {data.topExplosion.triggerCategoryId === 'career_high'
                      ? `vs ${data.topExplosion.triggerBaselineDisplay}`
                      : `vs media 26-27: ${
                          data.topExplosion.triggerBaselineDisplay ||
                          data.topExplosion.ptsAvg.toFixed(1)
                        }`}
                  </p>
                </>
              ) : (
                <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-slate-400 leading-snug">
                  Sin explosiones atípicas
                </p>
              )}
            </div>
          </div>
        </div>

        {/* KPI 4: Golpe en la Mesa Colectivo */}
        <div
          onClick={() =>
            data.statementTeamWin &&
            onInspectEntity('team', data.statementTeamWin.teamId)
          }
          className={`p-3.5 sm:p-4 min-w-0 flex flex-col transition-colors ${
            data.statementTeamWin
              ? 'hover:bg-[#182338] active:bg-[#182338] cursor-pointer'
              : ''
          }`}
        >
          <div className="flex items-start justify-between gap-1.5 text-[11px] sm:text-xs text-slate-400 leading-snug">
            <span>Golpe en la mesa</span>
            <div className="shrink-0">
              <MetricInfoTooltip helpKey="gamedayTeamStatement" />
            </div>
          </div>
          <div className="mt-1.5 flex items-start gap-2.5 min-w-0">
            {data.statementTeamWin && (
              <div className="shrink-0 pt-0.5">
                <TeamLogo
                  abbr={data.statementTeamWin.teamAbbr}
                  teamId={data.statementTeamWin.teamId}
                  size="sm"
                  framed
                />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm sm:text-base font-semibold text-slate-100 leading-snug break-words">
                {data.statementTeamWin ? data.statementTeamWin.teamName : '—'}
              </p>
              {data.statementTeamWin ? (
                <>
                  <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-slate-200 leading-snug">
                    {data.statementTeamWin.isHome ? 'vs' : '@'}{' '}
                    {data.statementTeamWin.opponentAbbr} ·{' '}
                    {data.statementTeamWin.scoreDisplay} (+
                    {data.statementTeamWin.margin})
                  </p>
                  <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400 leading-snug break-words">
                    {experienceMode === 'advanced'
                      ? (data.statementTeamWin.summaryAdvanced || '')
                          .replace(/\s*\([^)]*\)\s*$/, '')
                          .trim() ||
                        `NetRtg +${Number(data.statementTeamWin.netRtg ?? 0).toFixed(1)} · ${Number(data.statementTeamWin.efgPct ?? 0).toFixed(1)}% eFG`
                      : `${Number(data.statementTeamWin.efgPct ?? 0).toFixed(1)}% eFG`}
                  </p>
                </>
              ) : (
                <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-slate-400 leading-snug">
                  —
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
            </div>
          );
        }

        if (sectionId === 'chronicle') {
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
              {chronicleByDate[data.selectedDate]
                ? chronicleByDate[data.selectedDate].headline
                : `Lectura periodística y táctica integral de los ${data.pulse.gamesCount} partidos del ${activeDateFormatted.dayMonth} (tendencias, figuras, hitos y actualidad NBA)`}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
            {chronicleOpen && chronicleByDate[data.selectedDate] && (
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
            {loadingChronicle && !chronicleByDate[data.selectedDate] ? (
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
            ) : chronicleError && !chronicleByDate[data.selectedDate] ? (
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
            ) : chronicleByDate[data.selectedDate] ? (
              (() => {
                const ch = chronicleByDate[data.selectedDate];
                const effectiveTacticalCollective =
                  ch.engineMode !== 'upcoming_not_played' ? ch.tacticalCollective : undefined;

                const hasNightQuotes = Boolean(ch.nightQuotes && ch.nightQuotes.length > 0);
                const clincherMap = new Map<string, GameDayHeroicClincher>();
                const addClincherItem = (hc: GameDayHeroicClincher | undefined | null) => {
                  if (!hc || (hc.shotType !== 'buzzer_beater' && hc.shotType !== 'game_winner')) return;
                  const eid = String(hc.eventId || hc.gameId || '');
                  const key = `${eid}:${hc.shotType}`;
                  if (!eid || clincherMap.has(key)) return;
                  clincherMap.set(key, { ...hc, eventId: eid });
                };
                for (const hc of ch.heroicClinchers || []) addClincherItem(hc);
                for (const m of data.matchups) {
                  for (const hc of m.heroicClinchers || []) addClincherItem(hc);
                }
                const effectiveClinchers = Array.from(clincherMap.values());
                const clinchersByEvent = new Map<string, GameDayHeroicClincher[]>();
                for (const hc of effectiveClinchers) {
                  const arr = clinchersByEvent.get(hc.eventId) || [];
                  arr.push(hc);
                  clinchersByEvent.set(hc.eventId, arr);
                }
                const matchCardByEvent = new Map(data.matchups.map((m) => [m.eventId, m]));
                const renderedClincherKeysInChapters = new Set<string>();
                const matchParagraphClinchers = (paraText: string): GameDayHeroicClincher[] => {
                  if (effectiveClinchers.length === 0) return [];
                  const low = paraText.toLowerCase();
                  const hasTerm = (term: string | undefined | null) => {
                    const clean = String(term || '').trim().toLowerCase();
                    if (!clean || clean.length < 2) return false;
                    if (clean.length <= 3) {
                      const esc = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                      return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`).test(low);
                    }
                    return low.includes(clean);
                  };
                  const matched: GameDayHeroicClincher[] = [];
                  for (const hc of effectiveClinchers) {
                    const dedupKey = `${hc.eventId}:${hc.shotType}`;
                    if (renderedClincherKeysInChapters.has(dedupKey)) continue;
                    const mc = matchCardByEvent.get(hc.eventId);
                    const scoreMatch = mc
                      ? low.includes(`${mc.away.score}-${mc.home.score}`) ||
                        low.includes(`${mc.home.score}-${mc.away.score}`)
                      : false;
                    const teamA = mc
                      ? hasTerm(mc.away.abbr) || hasTerm(mc.away.shortName) || hasTerm(mc.away.name)
                      : hasTerm(hc.teamAbbr);
                    const teamB = mc
                      ? hasTerm(mc.home.abbr) || hasTerm(mc.home.shortName) || hasTerm(mc.home.name)
                      : hasTerm(hc.opponentAbbr);
                    const fullPlayer = String(hc.playerName || '').trim();
                    const surname = fullPlayer.split(/\s+/).slice(-1)[0] || '';
                    const playerMentioned =
                      hasTerm(fullPlayer) || (surname.length >= 4 && hasTerm(surname));
                    if (scoreMatch || (teamA && teamB) || (playerMentioned && (teamA || teamB))) {
                      renderedClincherKeysInChapters.add(dedupKey);
                      matched.push(hc);
                    }
                  }
                  return matched;
                };

                let anchorIdx = 1;
                const jumpAnchors = [
                  ...ch.dynamicSections.map((sec, i) => ({
                    id: `chron-dyn-${i}`,
                    label: `${String(anchorIdx++).padStart(2, '0')}. ${i === 0 ? 'Foco principal' : i === 1 ? 'Segundo foco' : 'Panorama de la cartelera'}`,
                  })),
                  { id: 'chron-sec-pizarras', label: `${String(anchorIdx++).padStart(2, '0')}. Pizarras` },
                  ...(ch.tacticalRadar ? [{ id: 'chron-sec-radar', label: `${String(anchorIdx++).padStart(2, '0')}. Radar Táctico` }] : []),
                  { id: 'chron-sec-hitos', label: `${String(anchorIdx++).padStart(2, '0')}. Hitos` },
                  { id: 'chron-sec-espanoles', label: `${String(anchorIdx++).padStart(2, '0')}. Españoles` },
                  ...(hasNightQuotes ? [{ id: 'chron-sec-voces', label: `${String(anchorIdx++).padStart(2, '0')}. Voces` }] : []),
                  { id: 'chron-sec-claves', label: `${String(anchorIdx++).padStart(2, '0')}. Claves` },
                ];

                return (
                  <article className="space-y-7">
                    {/* EDITORIAL FRONT-PAGE MASTHEAD */}
                    <header className="space-y-3 border-b border-[#1E293B] pb-5">
                      <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2.5 gap-y-2">
                        <span className="font-semibold text-orange-400">
                          RadarNBA · Revista Matinal de Scouting
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {activeDateFormatted.fullLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {ch.gamesCount} partidos analizados
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-300">
                          {ch.chronicleVersion === 'v1_classic' ? 'v1 Clásica' : ch.tacticalRadar ? 'v2 Táctica' : 'v1 Clásica'}
                        </span>
                        {ch.groundingUsed && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-sky-400">AP/ESPN + Web</span>
                          </>
                        )}
                      </div>

                      {/* CHRONICLE TYPE & TIME METADATA BADGES */}
                      <div className="flex flex-wrap items-center gap-2 pt-1 pb-0.5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${
                            ch.engineMode === 'gemini_search'
                              ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                              : ch.engineMode === 'upcoming_not_played'
                              ? 'bg-slate-800/80 text-slate-300 border border-slate-700/70'
                              : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                          }`}
                        >
                          <Sparkles
                            className={`w-3.5 h-3.5 shrink-0 ${
                              ch.engineMode === 'gemini_search'
                                ? 'text-cyan-400'
                                : ch.engineMode === 'upcoming_not_played'
                                ? 'text-slate-400'
                                : 'text-amber-400'
                            }`}
                          />
                          <span>
                            {ch.engineMode === 'gemini_search'
                              ? 'Crónica Periodística con IA (Gemini)'
                              : ch.engineMode === 'upcoming_not_played'
                              ? ch.slateStatus === 'cooldown_1h'
                                ? 'Jornada Finalizada · Cierre Oficial (1h)'
                                : ch.slateStatus === 'in_progress'
                                ? 'Jornada en Curso · Esperando Final'
                                : 'Jornada Pendiente de Disputa'
                              : 'Crónica Determinista de Emergencia'}
                          </span>

                          {ch.engineMode !== 'gemini_search' && ch.engineMode !== 'upcoming_not_played' && (
                            <span
                              className="group/diag relative inline-flex items-center ml-0.5 cursor-help"
                              tabIndex={0}
                              aria-label="Motivo de la crónica determinista"
                            >
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 hover:text-amber-200 transition-colors shrink-0" />
                              <span
                                role="tooltip"
                                className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-72 sm:w-80 p-2.5 rounded-lg bg-slate-900/95 text-slate-200 border border-amber-500/40 shadow-2xl text-[11px] leading-relaxed font-normal opacity-0 group-hover/diag:opacity-100 group-focus-within/diag:opacity-100 transition-opacity z-50 backdrop-blur-md"
                              >
                                <span className="block font-semibold text-amber-300 mb-1">
                                  {ch.missingApiKey
                                    ? 'Falta GEMINI_API_KEY en el entorno'
                                    : ch.quotaExhausted || ch.fallbackReason === 'quota_exhausted_429'
                                    ? 'Límite de cuota diaria alcanzado (Free Tier)'
                                    : ch.overload503 || String(ch.fallbackReason || '').startsWith('overload_503')
                                    ? 'Alta demanda temporal en Gemini'
                                    : 'Agotado tiempo de respuesta de IA'}
                                </span>
                                {ch.missingApiKey
                                  ? 'El backend no detecta la variable GEMINI_API_KEY en este entorno de ejecución (Vercel Preview/Dev o local). Asegúrate de que la variable esté asignada a todos los entornos en Vercel o en tu .env.'
                                  : ch.quotaExhausted || ch.fallbackReason === 'quota_exhausted_429'
                                  ? 'Has alcanzado el límite diario de 20 peticiones del plan gratuito (Free Tier) de Google AI Studio para este modelo. La cuota se restablece automáticamente cada 24 horas, o puedes utilizar una clave con facturación habilitada.'
                                  : ch.overload503 || String(ch.fallbackReason || '').startsWith('overload_503')
                                  ? 'Los modelos de Gemini experimentaron un pico puntual de demanda (503). Se muestra esta crónica determinista de respaldo sin pérdida de datos. Pulsa "Reintentar con IA" en unos segundos.'
                                  : 'La llamada a los modelos de Gemini agotó el tiempo de espera o la API no respondió a tiempo. Se muestra esta crónica determinista de respaldo sin pérdida de datos. Pulsa "Reintentar con IA" para volver a intentar la generación.'}
                                <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-900/95" />
                              </span>
                            </span>
                          )}
                        </span>

                        {ch.engineMode !== 'gemini_search' && ch.engineMode !== 'upcoming_not_played' && (
                          <button
                            type="button"
                            disabled={loadingChronicle}
                            onClick={() => void fetchDailyChronicle(data.selectedDate, true)}
                            className="inline-flex items-center gap-1.5 min-h-[30px] px-3 py-1 rounded-md text-xs font-semibold bg-orange-500 hover:bg-orange-400 text-slate-950 disabled:opacity-60 transition-colors whitespace-nowrap"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loadingChronicle ? 'animate-spin' : ''}`} />
                            <span>{loadingChronicle ? 'Generando con IA...' : 'Reintentar con IA'}</span>
                          </button>
                        )}

                        {ch.engineMode === 'upcoming_not_played' &&
                          (ch.slateStatus === 'cooldown_1h' || ch.slateStatus === 'in_progress') && (
                            <button
                              type="button"
                              disabled={loadingChronicle}
                              onClick={() => void fetchDailyChronicle(data.selectedDate, false)}
                              className="inline-flex items-center gap-1.5 min-h-[30px] px-3 py-1 rounded-md text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/70 disabled:opacity-60 transition-colors whitespace-nowrap"
                            >
                              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loadingChronicle ? 'animate-spin' : ''}`} />
                              <span>{loadingChronicle ? 'Comprobando...' : 'Comprobar estado'}</span>
                            </button>
                          )}

                        {ch.engineMode === 'upcoming_not_played' && ch.chronicleReadyAt ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs bg-slate-800/80 text-slate-300 border border-slate-700/60 font-mono">
                            <Clock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                            Auto-generación:{' '}
                            {new Date(ch.chronicleReadyAt).toLocaleString('es-ES', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs bg-slate-800/80 text-slate-300 border border-slate-700/60 font-mono">
                            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            Elaborada:{' '}
                            {new Date(ch.generatedAt).toLocaleString('es-ES', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        )}

                        {ch.engineMode !== 'upcoming_not_played' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs bg-slate-800/80 text-slate-300 border border-slate-700/60 font-mono">
                            <Zap className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                            Tiempo de Redacción: {ch.generationTimeMs ? `${(ch.generationTimeMs / 1000).toFixed(1)}s` : '0.8s'}
                          </span>
                        )}
                      </div>

                      <h3 className="font-display text-xl sm:text-2xl lg:text-[28px] font-bold text-slate-100 leading-tight text-balance max-w-4xl">
                        {ch.headline}
                      </h3>

                      <p className="text-sm sm:text-base text-slate-200 font-medium leading-relaxed w-full text-justify hyphens-auto">
                        {renderHighlightedInline(
                          ch.lead,
                          chronicleHighlightEntities
                        )}
                      </p>

                      {/* Quick Section Jump Index */}
                      <nav
                        aria-label="Índice de la crónica de la jornada"
                        className="pt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400"
                      >
                        <span className="text-slate-500">Apartados:</span>
                        {jumpAnchors.map((anc, aIdx) => (
                          <span
                            key={anc.id}
                            className="inline-flex items-center gap-2.5"
                          >
                            {aIdx > 0 && (
                              <span className="text-slate-600" aria-hidden="true">
                                ·
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                document
                                  .getElementById(anc.id)
                                  ?.scrollIntoView({
                                    behavior: 'smooth',
                                    block: 'start',
                                  })
                              }
                              className="hover:text-orange-300 transition-colors text-left truncate max-w-[220px]"
                            >
                              {anc.label}
                            </button>
                          </span>
                        ))}
                      </nav>
                    </header>

                    {/* DYNAMIC CHAPTERS (1-3 AI-Curated Chapters for Tonight's Slate) */}
                    {ch.dynamicSections.map((sec, idx) => {
                      const isPanoramaSec =
                        idx >= 2 || /panorama de la cartelera/i.test(String(sec.kicker || ''));
                      const rawTitle = String(sec.title || '').trim();
                      const rawBody = String(sec.body || '').trim();
                      const titleIsMatchupScoreline =
                        isPanoramaSec && /\b\d{2,3}\s*[-–—]\s*\d{2,3}\b/.test(rawTitle);
                      const displayTitle = titleIsMatchupScoreline
                        ? 'Resumen del resto de la cartelera'
                        : rawTitle;
                      const rawParagraphs = rawBody
                        .split(/\n{2,}/)
                        .map((b) => b.trim().replace(/^\*{1,2}\s+(?=\S)/, ''))
                        .filter(Boolean);
                      const displayParagraphs = rawParagraphs.map((para, pIdx) => {
                        if (titleIsMatchupScoreline && pIdx === 0) {
                          const cleanLead = rawTitle.replace(/[.:—–-]+$/, '').trim();
                          return `**${cleanLead}.** ${para}`;
                        }
                        if (isPanoramaSec) {
                          const sepMatch = /^([^\n:]{4,120}?)\s*::\s*(.+)$/s.exec(para);
                          if (sepMatch) {
                            const lead = sepMatch[1].replace(/\*\*/g, '').replace(/[.:—–-]+$/, '').trim();
                            const rest = sepMatch[2].trim().replace(/^\*{1,2}\s+(?=\S)/, '');
                            if (lead && rest) return `**${lead}.** ${rest}`;
                          }
                        }
                        return para;
                      });

                      return (
                      <section
                        key={idx}
                        id={`chron-dyn-${idx}`}
                        className={
                          idx === 0
                            ? 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'
                            : 'pt-6 border-t border-[#1E293B] space-y-2.5'
                        }
                      >
                        <div
                          className={`${
                            idx === 0
                              ? 'lg:col-span-8 space-y-2.5'
                              : 'space-y-2.5'
                          }${isV3 ? ' v3-editorial-prose' : ''}`}
                        >
                          <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                            0{idx + 1} · {sec.kicker || 'Tema de Apertura'}
                          </p>
                          <h4 className="font-display text-base sm:text-lg font-bold text-slate-100 text-balance">
                            {displayTitle}
                          </h4>
                          <div className="space-y-3.5 text-[14px] sm:text-[15px] leading-[1.76] text-slate-300 w-full">
                            {displayParagraphs.map((para, pIdx) => {
                                const paraClinchers = matchParagraphClinchers(para);
                                return (
                                  <div key={pIdx} className="space-y-2">
                                    {paraClinchers.map((hc, hcIdx) => {
                                      const isBB = hc.shotType === 'buzzer_beater';
                                      return (
                                        <div
                                          key={hc.id || `${hc.eventId}-${hc.shotType}-${hcIdx}`}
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
                                          <button
                                            type="button"
                                            onClick={() =>
                                              hc.playerId && onInspectEntity('player', hc.playerId)
                                            }
                                            className="font-semibold text-white hover:text-orange-300 hover:underline underline-offset-2"
                                          >
                                            {hc.playerName} ({hc.teamAbbr})
                                          </button>
                                          {hc.actionEs ? (
                                            <span className="text-slate-300">— {hc.actionEs}</span>
                                          ) : null}
                                          {hc.scoreDisplay ? (
                                            <button
                                              type="button"
                                              onClick={() => setSelectedReportEventId(hc.eventId)}
                                              className="ml-auto font-mono text-[11px] text-orange-300 hover:text-orange-200 underline-offset-2 hover:underline"
                                            >
                                              {hc.scoreDisplay} →
                                            </button>
                                          ) : null}
                                        </div>
                                      );
                                    })}
                                    <p
                                      className={`text-justify hyphens-auto ${
                                        idx === 0 && pIdx === 0
                                          ? 'first-letter:float-left first-letter:font-display first-letter:text-3xl sm:first-letter:text-4xl first-letter:font-bold first-letter:leading-none first-letter:mr-2.5 first-letter:mt-1 first-letter:text-orange-400'
                                          : ''
                                      }`.trim()}
                                    >
                                      {renderHighlightedInline(
                                        para.replace(/\n/g, ' '),
                                        chronicleHighlightEntities
                                      )}
                                    </p>
                                  </div>
                                );
                              })}
                          </div>
                        </div>

                        {/* Embedded Proof Card on Chapter 1: Quinteto Ideal de la Noche */}
                        {idx === 0 && data.idealFive.length > 0 && (
                          <aside className="lg:col-span-4 bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-3">
                            <div className="flex items-center justify-between gap-2 border-b border-[#1E293B] pb-2">
                              <span className="text-xs font-semibold text-slate-200">
                                Quinteto Ideal del Día
                              </span>
                              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                                Top 5 GmSc
                              </span>
                            </div>

                            <div className="divide-y divide-[#1E293B]/80">
                              {data.idealFive.slice(0, 5).map((p, pIdx) => (
                                <button
                                  key={p.playerId}
                                  type="button"
                                  onClick={() =>
                                    onInspectEntity('player', p.playerId)
                                  }
                                  className="w-full py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-left hover:text-orange-300 transition-colors"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <PlayerAvatar
                                      playerId={p.playerId}
                                      name={p.playerName}
                                      teamAbbr={p.teamAbbr}
                                      size="xs"
                                    />
                                    <div className="min-w-0">
                                      <p className="text-xs font-semibold text-slate-100 truncate">
                                        <span className="font-mono text-orange-400 mr-1">
                                          {pIdx + 1}.
                                        </span>
                                        {p.playerName}{' '}
                                        <span className="font-mono font-normal text-slate-400">
                                          ({p.teamAbbr})
                                        </span>
                                      </p>
                                      <p className="font-mono tabular-nums text-[11px] text-slate-400">
                                        {p.points}P · {p.rebounds}R · {p.assists}A
                                      </p>
                                    </div>
                                  </div>
                                  <span className="font-mono tabular-nums text-xs font-semibold text-orange-300 shrink-0">
                                    {p.gameScore.toFixed(1)}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </aside>
                        )}
                      </section>
                      );
                    })}

                    {/* FIXED SECTION: PIZARRAS (Radar Táctico de la Noche + 70% Tactical Prose / 30% Vertical Chalkboard Leaders) */}
                    <section
                      id="chron-sec-pizarras"
                      className="pt-6 border-t border-[#1E293B] space-y-5"
                    >
                      <div className="flex flex-wrap items-end justify-between gap-3">
                        <div className="space-y-1">
                          <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                            0{ch.dynamicSections.length + 1} · Lectura Táctica Colectiva
                          </p>
                          <h4 className="font-display text-base sm:text-lg font-bold text-slate-100">
                            Pizarras
                          </h4>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400 font-mono tabular-nums">
                          <span>Pace medio {data.pulse.avgPace.toFixed(1)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{ch.gamesCount} partidos</span>
                          {effectiveTacticalCollective?.b2bSplit ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-300">
                                B2B {effectiveTacticalCollective.b2bSplit.b2bWins}-
                                {effectiveTacticalCollective.b2bSplit.b2bLosses} (
                                {effectiveTacticalCollective.b2bSplit.b2bNetRtg >= 0 ? '+' : ''}
                                {effectiveTacticalCollective.b2bSplit.b2bNetRtg.toFixed(1)} NetRtg)
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>

                      {/* RADAR TÁCTICO DE LA NOCHE (Relocated into Section 04) */}
                      {ch.tacticalRadar && (
                        <div
                          id="chron-sec-radar"
                          className="space-y-4 border-b border-[#1E293B] pb-5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Shield className="w-4 h-4 text-orange-400 shrink-0" />
                              <h5 className="font-display text-sm sm:text-base font-bold text-slate-100">
                                Radar Táctico de la Noche
                              </h5>
                            </div>
                            <span className="text-[11px] font-mono text-slate-400">
                              Four Factors · Cartelera completa
                            </span>
                          </div>

                          {/* 3 Concise Causal Tactical Keys */}
                          {ch.tacticalRadar.keys.length > 0 && (
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                              {ch.tacticalRadar.keys.slice(0, 3).map((k, kIdx) => (
                                <div
                                  key={kIdx}
                                  className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5 space-y-1.5"
                                >
                                  <div className="flex items-baseline gap-2">
                                    <span className="font-mono tabular-nums text-[11px] font-bold text-orange-400">
                                      0{kIdx + 1}
                                    </span>
                                    <h6 className="text-xs sm:text-[13px] font-semibold text-slate-100 leading-snug">
                                      {k.title}
                                    </h6>
                                  </div>
                                  <p className="text-xs text-slate-300 leading-relaxed">
                                    {renderHighlightedInline(
                                      k.summary,
                                      chronicleHighlightEntities
                                    )}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* 4 Clickable Four Factors & Defensive Extremes */}
                          {ch.tacticalRadar.extremes.length > 0 && (
                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                              {ch.tacticalRadar.extremes.map((ext, eIdx) => {
                                const extClincher = (clinchersByEvent.get(ext.eventId) || [])[0];
                                return (
                                  <button
                                    key={`${ext.eventId}-${eIdx}`}
                                    type="button"
                                    onClick={() => setSelectedReportEventId(ext.eventId)}
                                    className="text-left bg-[#0B1120] hover:bg-[#131C2E] border border-[#1E293B] hover:border-orange-500/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 rounded-lg p-3 transition-colors group"
                                  >
                                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                                      <span className="truncate inline-flex items-center gap-1">
                                        {extClincher && (
                                          extClincher.shotType === 'buzzer_beater' ? (
                                            <Zap className="w-3 h-3 text-orange-400 shrink-0" />
                                          ) : (
                                            <Target className="w-3 h-3 text-emerald-400 shrink-0" />
                                          )
                                        )}
                                        <span className="truncate">{ext.label}</span>
                                      </span>
                                      <span className="inline-flex items-center gap-1.5 font-mono font-bold text-orange-400 group-hover:text-orange-300">
                                        <TeamLogo abbr={ext.teamAbbr} size="xs" />
                                        <span>{ext.teamAbbr}</span>
                                      </span>
                                    </div>
                                    <div className="mt-1 flex items-baseline justify-between gap-2">
                                      <span className="font-mono tabular-nums text-base sm:text-lg font-bold text-slate-100">
                                        {ext.valueDisplay}
                                      </span>
                                      <span className="text-[10px] font-mono tabular-nums text-slate-400 truncate">
                                        {ext.matchupLabel}
                                      </span>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {/* 3-4 Tactical Prose Paragraphs (Left) + Vertical Official Chalkboard Leaders (Right) */}
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                        <div
                          className={`${
                            effectiveTacticalCollective &&
                            effectiveTacticalCollective.chalkboardLeaders.length > 0
                              ? 'lg:col-span-8'
                              : 'lg:col-span-12'
                          } space-y-2.5${isV3 ? ' v3-editorial-prose' : ''}`}
                        >
                          {renderEditorialParagraphs(ch.pizarrasSection, {
                            highlightEntities: chronicleHighlightEntities,
                          })}
                        </div>

                        {effectiveTacticalCollective &&
                          effectiveTacticalCollective.chalkboardLeaders.length > 0 && (
                            <aside className="lg:col-span-4 bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-3">
                              <div className="flex items-center justify-between gap-2 border-b border-[#1E293B] pb-2">
                                <span className="text-xs font-semibold text-slate-200">
                                  Líderes de Pizarra Oficial
                                </span>
                                <span className="font-mono tabular-nums text-[11px] text-slate-400">
                                  Acta oficial
                                </span>
                              </div>

                              <div className="divide-y divide-[#1E293B]/80 text-xs">
                                {effectiveTacticalCollective.chalkboardLeaders.map((leader) => (
                                  <button
                                    key={`${leader.key}-${leader.eventId}-${leader.teamAbbr}`}
                                    type="button"
                                    onClick={() => setSelectedReportEventId(leader.eventId)}
                                    className="w-full py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2.5 text-left hover:text-orange-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 rounded transition-colors group"
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <TeamLogo abbr={leader.teamAbbr} size="sm" />
                                      <div className="min-w-0">
                                        <p className="text-[11px] text-slate-400 truncate">
                                          {leader.label}
                                        </p>
                                        <p className="font-semibold text-slate-100 group-hover:text-orange-300 truncate transition-colors">
                                          {leader.teamAbbr}{' '}
                                          <span className="font-mono font-normal text-[11px] text-slate-400">
                                            · {leader.matchupLabel}
                                          </span>
                                        </p>
                                        <p className="text-[11px] text-slate-400 truncate">
                                          {leader.detailText}
                                        </p>
                                      </div>
                                    </div>
                                    <div className="text-right shrink-0 space-y-0.5">
                                      <p className="font-mono tabular-nums text-xs font-semibold text-orange-300">
                                        {leader.value} PTS
                                      </p>
                                      <p className="text-[10px] text-slate-500 group-hover:text-orange-400 font-medium transition-colors">
                                        Acta →
                                      </p>
                                    </div>
                                  </button>
                                ))}
                              </div>
                            </aside>
                          )}
                      </div>
                    </section>

                    {/* FIXED SECTION: HITOS (70% Prose / 30% Explosions & Streaks Card) */}
                    <section
                      id="chron-sec-hitos"
                      className="pt-6 border-t border-[#1E293B] grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
                    >
                      <div className={`lg:col-span-8 space-y-2.5${isV3 ? ' v3-editorial-prose' : ''}`}>
                        <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                          0{ch.dynamicSections.length + 2} · Récords, Explosiones y Rachas
                        </p>
                        <h4 className="font-display text-base sm:text-lg font-bold text-slate-100">
                          Hitos
                        </h4>
                        {renderEditorialParagraphs(ch.hitosSection, {
                          highlightEntities: chronicleHighlightEntities,
                        })}
                      </div>

                      <aside className="lg:col-span-4 bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2 border-b border-[#1E293B] pb-2">
                          <span className="text-xs font-semibold text-slate-200">
                            Radar de Picos y Rachas
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-slate-400">
                            {extendedCount} seg. · {brokenCount} rot.
                          </span>
                        </div>

                        <div className="divide-y divide-[#1E293B]/80 text-xs">
                          {data.explosions.slice(0, 2).map((exp) => (
                            <button
                              key={`exp-${exp.playerId}`}
                              type="button"
                              onClick={() =>
                                onInspectEntity('player', exp.playerId)
                              }
                              className="w-full py-2 first:pt-0 flex items-center justify-between gap-2 text-left hover:text-orange-300 transition-colors"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <PlayerAvatar
                                  playerId={exp.playerId}
                                  name={exp.playerName}
                                  teamAbbr={exp.teamAbbr}
                                  size="xs"
                                />
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-100 truncate">
                                    {exp.playerName}{' '}
                                    <span className="font-mono font-normal text-slate-400">
                                      ({exp.teamAbbr})
                                    </span>
                                  </p>
                                  <p className="text-[11px] text-slate-400 truncate">
                                    Explosión · Media {exp.ptsAvg.toFixed(1)} PTS
                                  </p>
                                </div>
                              </div>
                              <span className="font-mono tabular-nums font-semibold text-emerald-400 shrink-0">
                                {exp.points} PTS (+{exp.ptsDelta.toFixed(1)})
                              </span>
                            </button>
                          ))}

                          {data.streakShifts.slice(0, 2).map((st, idx) => (
                            <button
                              key={`st-${st.playerId}-${idx}`}
                              type="button"
                              onClick={() =>
                                onInspectEntity('player', st.playerId)
                              }
                              className="w-full py-2 last:pb-0 flex items-center justify-between gap-2 text-left hover:text-orange-300 transition-colors"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <PlayerAvatar
                                  playerId={st.playerId}
                                  name={st.playerName}
                                  teamAbbr={st.teamAbbr}
                                  size="xs"
                                />
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-100 truncate">
                                    {st.playerName}{' '}
                                    <span className="font-mono font-normal text-slate-400">
                                      ({st.teamAbbr})
                                    </span>
                                  </p>
                                  <p className="text-[11px] text-slate-400 truncate">
                                    {st.thresholdLabel}
                                  </p>
                                </div>
                              </div>
                              <span
                                className={`font-mono tabular-nums text-[11px] font-semibold shrink-0 ${
                                  st.status === 'broken'
                                    ? 'text-rose-400'
                                    : 'text-amber-300'
                                }`}
                              >
                                {st.status === 'broken'
                                  ? `Fin (${st.streakCount} PJ)`
                                  : `${st.streakCount} PJ`}
                              </span>
                            </button>
                          ))}
                        </div>
                      </aside>
                    </section>

                    {/* FIXED SECTION: ESPAÑOLES (70% Prose / 30% Radar Español Card) */}
                    <section
                      id="chron-sec-espanoles"
                      className="pt-6 border-t border-[#1E293B] grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
                    >
                      <div className={`lg:col-span-8 space-y-2.5${isV3 ? ' v3-editorial-prose' : ''}`}>
                        <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                          0{ch.dynamicSections.length + 3} · Seguimiento Especial
                        </p>
                        <h4 className="font-display text-base sm:text-lg font-bold text-slate-100">
                          Españoles
                        </h4>
                        {renderEditorialParagraphs(ch.espanolesSection, {
                          highlightEntities: chronicleHighlightEntities,
                        })}
                      </div>

                      <aside className="lg:col-span-4 bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2 border-b border-[#1E293B] pb-2">
                          <span className="text-xs font-semibold text-slate-200">
                            Acta de Españoles
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-slate-400">
                            {data.selectedDate}
                          </span>
                        </div>
                        {(() => {
                          const rawText =
                            ch.spanishPlayersSummary ||
                            'Sin minutos registrados en los encuentros de esta fecha.';
                          const items = rawText
                            .split(/\s*·\s*|\n+/)
                            .map((p) => p.trim())
                            .filter(Boolean);
                          return (
                            <div className="space-y-2 pt-1">
                              {items.map((itemText, idx) => (
                                <div
                                  key={idx}
                                  className="p-2.5 rounded-lg border border-[#1E293B] bg-[#0B1120] text-xs tabular-nums text-slate-200 leading-relaxed"
                                >
                                  {renderHighlightedInline(
                                    itemText,
                                    chronicleHighlightEntities
                                  )}
                                </div>
                              ))}
                            </div>
                          );
                        })()}
                      </aside>
                    </section>

                    {/* V2 TACTICAL BLOCK: VOCES DE LA NOCHE (Strictly conditional on verified quotes) */}
                    {hasNightQuotes && ch.nightQuotes && (
                      <section
                        id="chron-sec-voces"
                        className="pt-6 border-t border-[#1E293B] space-y-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                              0{ch.dynamicSections.length + 4} · Declaraciones Post-Partido Verificadas
                            </p>
                            <h4 className="font-display text-base sm:text-lg font-bold text-slate-100 flex items-center gap-2">
                              <MessageSquareQuote className="w-4 h-4 text-orange-400 shrink-0" />
                              <span>Voces de la Noche</span>
                            </h4>
                          </div>
                        </div>

                        <div
                          className={`grid grid-cols-1 ${
                            ch.nightQuotes.length >= 3
                              ? 'lg:grid-cols-3'
                              : ch.nightQuotes.length === 2
                              ? 'md:grid-cols-2'
                              : ''
                          } gap-3.5`}
                        >
                          {ch.nightQuotes.map((q, qIdx) => (
                            <blockquote
                              key={qIdx}
                              className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 flex flex-col justify-between gap-3"
                            >
                              <p className="text-xs sm:text-[13px] text-slate-200 italic leading-relaxed">
                                «{q.quoteEs}»
                              </p>
                              <footer className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1E293B]/80 text-[11px]">
                                <span className="font-semibold text-slate-100">
                                  {q.speaker}
                                  {q.teamAbbr ? (
                                    <span className="font-mono text-orange-400 ml-1.5">
                                      {q.teamAbbr}
                                    </span>
                                  ) : null}
                                  {q.matchup ? (
                                    <span className="font-mono text-slate-400 ml-1.5">
                                      · {q.matchup}
                                    </span>
                                  ) : null}
                                </span>
                                {q.sourceTitle && (
                                  <span className="text-slate-400">
                                    Vía {q.sourceTitle}
                                  </span>
                                )}
                              </footer>
                            </blockquote>
                          ))}
                        </div>
                      </section>
                    )}

                    {/* FIXED SECTION: CLAVES (Numbered Visual Takeaway Grid) */}
                    {ch.clavesList.length > 0 && (
                      <section
                        id="chron-sec-claves"
                        className="pt-6 border-t border-[#1E293B] space-y-3.5"
                      >
                        <div>
                          <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                            0{ch.dynamicSections.length + (hasNightQuotes ? 5 : 4)} · Síntesis Ejecutiva
                          </p>
                          <h4 className="font-display text-base sm:text-lg font-bold text-slate-100">
                            Claves
                          </h4>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                          {ch.clavesList.map((item, cIdx) => (
                            <div
                              key={cIdx}
                              className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-1.5"
                            >
                              <div className="flex items-baseline gap-2">
                                <span className="font-mono tabular-nums text-xs font-bold text-orange-400">
                                  0{cIdx + 1}.
                                </span>
                                <h5 className="text-sm font-semibold text-slate-100">
                                  {item.title}
                                </h5>
                              </div>
                              <p className="text-xs sm:text-[13px] text-slate-300 leading-relaxed text-justify hyphens-auto">
                                {renderHighlightedInline(
                                  item.detail,
                                  chronicleHighlightEntities
                                )}
                              </p>
                            </div>
                          ))}
                        </div>
                      </section>
                    )}

                    {/* Grounding News Sources */}
                    {ch.sources.length > 0 && (
                      <footer className="pt-4 border-t border-[#1E293B] space-y-1.5">
                        <p className="text-[11px] text-slate-400">
                          Fuentes oficiales y referencias de actualidad NBA consultadas:
                        </p>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                          {ch.sources.slice(0, 8).map((src, idx) => (
                            <a
                              key={idx}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-orange-400 hover:text-orange-300 hover:underline"
                            >
                              <span className="truncate max-w-[240px]">
                                {src.title}
                              </span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ))}
                        </div>
                      </footer>
                    )}
                  </article>
                );
              })()
            ) : null}
          </div>
        )}
      </section>
            </div>
          );
        }

        if (sectionId === 'ideal_five') {
          if (data.idealFive.length === 0) return null;
          const secNum = visibleSectionNumberMap.get('ideal_five') || '01';
          return (
            <section
              key={sectionId}
              className={`space-y-3 ${isSectionHiddenOnMobile(sectionId) ? 'hidden lg:block' : ''}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Trophy className="w-4 h-4 text-orange-400 shrink-0" />
                  <h2 className="text-sm font-semibold text-slate-100 truncate">
                    {secNum}. Quinteto Ideal de la Noche (Los 5 Reyes de la Jornada)
                  </h2>
                  <MetricInfoTooltip helpKey="gamedayIdealFive" align="left" />
                </div>
                <span className="text-xs text-slate-400 hidden sm:inline whitespace-nowrap">
                  Ordenados por valoración integral Game Score
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2.5">
                {data.idealFive.map((p, idx) => {
                  const watched = watchlistIds.has(`player:${p.playerId}`);
                  const playerBrand = getTeamBrandColors(p.teamAbbr, null);
                  return (
                    <div
                      key={p.playerId}
                      onClick={() => onInspectEntity('player', p.playerId)}
                      style={
                        isV2
                          ? {
                              borderTopColor: idx === 0 ? '#F59E0B' : `${playerBrand.primary}88`,
                              borderTopWidth: '2px',
                              background:
                                idx === 0
                                  ? 'linear-gradient(180deg, rgba(245, 158, 11, 0.08) 0%, #0F182B 55%)'
                                  : `linear-gradient(180deg, ${playerBrand.primary}14 0%, #0F182B 50%)`,
                            }
                          : undefined
                      }
                      className="min-w-0 bg-[#131C2E] border border-[#1E293B] hover:border-orange-500/40 hover:bg-[#182338] active:bg-[#182338] rounded-lg p-3 cursor-pointer transition-colors flex flex-col justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-start justify-between gap-1.5 min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <PlayerAvatar
                              playerId={p.playerId}
                              name={p.playerName}
                              teamAbbr={p.teamAbbr}
                              showTeamBadge
                              size="sm"
                              accentTone={idx === 0 ? 'orange' : 'default'}
                            />
                            <div className="min-w-0">
                              <p className="font-mono text-[10px] text-orange-400 font-semibold truncate">
                                #{idx + 1} {idx === 0 ? '· MVP Noche' : '· Quinteto'}
                              </p>
                              <p
                                title={p.playerName}
                                className="text-xs font-semibold text-slate-100 truncate"
                              >
                                {p.playerName}
                              </p>
                              <p className="text-[11px] text-slate-400 truncate">
                                {p.teamAbbr} · {p.isHome ? 'vs' : '@'} {p.opponentAbbr} ({p.result})
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label={`Alternar seguimiento ${p.playerName}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleWatchlist(`player:${p.playerId}`);
                            }}
                            className="w-7 h-7 -m-1 flex items-center justify-center rounded-md text-slate-400 hover:text-orange-400 shrink-0"
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${
                                watched ? 'fill-orange-400 text-orange-400' : ''
                              }`}
                            />
                          </button>
                        </div>

                        <div className="mt-2.5 pt-2 border-t border-[#1E293B] font-mono tabular-nums min-w-0">
                          <p className="text-sm font-bold text-slate-100 truncate">
                            {p.points}P · {p.rebounds}R · {p.assists}A
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-300 truncate">
                            {allowGmSc ? `GmSc ${p.gameScore.toFixed(1)} · ` : ''}
                            {allowTsPct
                              ? `${p.tsPct.toFixed(0)}% TS · `
                              : p.fga > 0
                              ? `${Math.round((p.fgm / p.fga) * 100)}% TC · `
                              : ''}
                            {p.plusMinus >= 0 ? `+${p.plusMinus}` : p.plusMinus}
                          </p>
                          <p className="mt-0.5 text-[11px] text-emerald-400 truncate">
                            {p.ptsDelta >= 0
                              ? `▲ +${p.ptsDelta.toFixed(1)} vs media (${p.ptsBaselineAvg.toFixed(
                                  1
                                )})`
                              : `Media: ${p.ptsBaselineAvg.toFixed(1)} PTS`}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-0.5 text-[11px] text-slate-400">
                        <span className="truncate">{p.position} · {p.minutes.toFixed(0)} MIN</span>
                        <span className="text-orange-400/90 font-medium shrink-0">Ficha →</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        }

        if (sectionId === 'alerts_table') {
          const secNum = visibleSectionNumberMap.get('alerts_table') || '02';
          return (
            <section
              key={sectionId}
              className={`space-y-3 ${isSectionHiddenOnMobile(sectionId) ? 'hidden lg:block' : ''}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <Bell className="w-4 h-4 text-orange-400 shrink-0" />
                    <h2 className="text-sm font-semibold text-slate-100 truncate">
                      {secNum}. Hitos, Récords y Alertas (incluye Rachas)
                    </h2>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 font-mono tabular-nums">
                    <span>{activeDateFormatted.fullLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{dateAlerts.length} alertas registradas</span>
                    {alertsData && !alertsData.isLatestDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-sans text-slate-500">
                          Hitos inminentes visibles solo en la fecha más reciente
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg overflow-hidden">
                {/* Filter Controls Toolbar */}
                <div className="p-3 border-b border-[#1E293B] bg-[#0F172A]/60 space-y-2.5">
                  <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar">
                    {(
                      [
                        {
                          id: 'all',
                          label: `Todas (${alertsCategoryCounts.all})`,
                          helpTitle: 'Todas las alertas de la jornada',
                          helpDescription:
                            'Muestra el listado completo sin filtrar: récords, acciones heroicas, proezas de partido, rachas y barreras acumuladas o inminentes.',
                        },
                        {
                          id: 'records',
                          label: `Récords (${alertsCategoryCounts.records})`,
                          helpTitle: 'Récords personales y de temporada',
                          helpDescription:
                            'Máximos históricos de carrera NBA (Career Highs verificados) y mejores marcas de la temporada 2026-27 en puntos, rebotes, asistencias, triples, robos o tapones.',
                        },
                        {
                          id: 'heroic',
                          label: `Heroicas (${alertsCategoryCounts.heroic})`,
                          helpTitle: 'Acciones Heroicas y Clutch',
                          helpDescription:
                            'Canastas decisivas sobre la bocina (buzzer beaters 0.0s), tiros para forzar prórroga, game winners en los segundos finales y lanzamientos lejanos anotados.',
                        },
                        {
                          id: 'game',
                          label: `Partido (${alertsCategoryCounts.game})`,
                          helpTitle: 'Proezas estadísticas en el partido',
                          helpDescription:
                            'Triples-dobles, dobles-dobles destacados, exhibiciones combinadas (20-15 / 20-20), explosiones anotadoras, lluvias de triples, muros defensivos y exhibiciones colectivas.',
                        },
                        {
                          id: 'streak',
                          label: `Rachas (${alertsCategoryCounts.streak})`,
                          helpTitle: 'Rachas activas y rachas rotas',
                          helpDescription:
                            'Series estadísticas prolongadas que siguen vigentes y rachas destacadas que se cortaron en la jornada tanto de jugadores como de equipos.',
                        },
                        {
                          id: 'cumulative_imminent',
                          label: `Acumulados e Inminentes (${alertsCategoryCounts.cumulative_imminent})`,
                          helpTitle: 'Barreras acumuladas e hitos inminentes',
                          helpDescription:
                            'Cifras redondas de carrera o temporada superadas esa noche (PTS, 3PM, REB, AST, ROB, TAP) y jugadores que quedan a las puertas de un hito en su próximo partido.',
                        },
                      ] as const
                    ).map((tab) => (
                      <ButtonWithHoverTooltip
                        key={tab.id}
                        label={tab.label}
                        helpTitle={tab.helpTitle}
                        helpDescription={tab.helpDescription}
                        onClick={() => setAlertsCategoryFilter(tab.id)}
                        className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                          alertsCategoryFilter === tab.id
                            ? 'bg-orange-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      />
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
                        {(
                          [
                            { id: 'all', label: 'Todos' },
                            { id: 'player', label: 'Jugadores' },
                            { id: 'team', label: 'Equipos' },
                          ] as const
                        ).map((ent) => (
                          <button
                            key={ent.id}
                            type="button"
                            onClick={() => setAlertsEntityFilter(ent.id)}
                            className={`min-h-[28px] px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                              alertsEntityFilter === ent.id
                                ? 'bg-orange-500 text-slate-950 font-semibold'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            {ent.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
                        {(
                          [
                            { id: 'all', label: 'Todas sev.' },
                            { id: 'high', label: 'Destacadas+' },
                            { id: 'epic', label: 'Solo Épicas' },
                          ] as const
                        ).map((sev) => (
                          <button
                            key={sev.id}
                            type="button"
                            onClick={() => setAlertsSeverityFilter(sev.id)}
                            className={`min-h-[28px] px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                              alertsSeverityFilter === sev.id
                                ? 'bg-orange-500 text-slate-950 font-semibold'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            {sev.label}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => setAlertsOnlyWatchlist((v) => !v)}
                        className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                          alertsOnlyWatchlist
                            ? 'bg-orange-500/15 border-orange-500/40 text-orange-300'
                            : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:text-white'
                        }`}
                      >
                        <Star className="w-3 h-3 shrink-0" />
                        <span>Favoritos</span>
                      </button>
                    </div>

                    <div className="relative flex-1 min-w-[200px] sm:max-w-[260px]">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={alertsSearchQuery}
                        onChange={(e) => setAlertsSearchQuery(e.target.value)}
                        placeholder="Filtrar jugador, equipo o hito..."
                        className="w-full min-h-[34px] pl-8 pr-3 py-1 bg-[#0B1120] border border-[#1E293B] rounded-lg text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-orange-500/60"
                      />
                    </div>
                  </div>
                </div>

                {/* Alerts Table States */}
                {loadingAlerts && !alertsData ? (
                  <div className="divide-y divide-[#1E293B]">
                    {[0, 1, 2, 3].map((i) => (
                      <div key={i} className="p-3.5 flex items-center justify-between gap-3 animate-pulse">
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          <div className="w-9 h-9 rounded-full bg-[#1E293B] shrink-0" />
                          <div className="space-y-1.5 flex-1">
                            <div className="h-3.5 w-56 bg-[#1E293B] rounded" />
                            <div className="h-3 w-72 bg-[#1E293B] rounded" />
                          </div>
                        </div>
                        <div className="h-5 w-28 bg-[#1E293B] rounded shrink-0" />
                      </div>
                    ))}
                  </div>
                ) : alertsData && !alertsData.enabled ? (
                  <div className="p-8 text-center space-y-1.5">
                    <p className="text-sm font-medium text-slate-200">
                      El sistema de alertas e hitos está desactivado en Zona Admin.
                    </p>
                    <p className="text-xs text-slate-400">
                      Actívalo desde la pestaña Alertas de Jornada en Administración para detectar récords, rachas e hitos en cada fecha.
                    </p>
                  </div>
                ) : sortedAlertsRows.length === 0 ? (
                  <div className="p-8 text-center space-y-2.5">
                    <p className="text-sm font-medium text-slate-200">
                      {dateAlerts.length === 0
                        ? 'No se superaron umbrales de alerta configurados en esta fecha.'
                        : 'Ninguna alerta de esta jornada coincide con los filtros activos.'}
                    </p>
                    {dateAlerts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setAlertsCategoryFilter('all');
                          setAlertsEntityFilter('all');
                          setAlertsSeverityFilter('all');
                          setAlertsOnlyWatchlist(false);
                          setAlertsSearchQuery('');
                        }}
                        className="px-3.5 py-1.5 text-xs font-semibold bg-orange-500 text-slate-950 rounded-lg hover:bg-orange-400 transition-colors whitespace-nowrap"
                      >
                        Restablecer filtros ({dateAlerts.length})
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Mobile Compact Rows */}
                    <div className="sm:hidden divide-y divide-[#1E293B] max-h-[620px] overflow-y-auto">
                      {sortedAlertsRows.map(({ item, resolvedEventId, matchupLabel, categoryLabel }) => {
                        const sevText = item.isImminent
                          ? 'Inminente'
                          : item.severity === 'epic'
                          ? 'Épica'
                          : item.severity === 'high'
                          ? 'Destacada'
                          : 'Aviso';
                        const sevColor = item.isImminent
                          ? 'text-cyan-300'
                          : item.severity === 'epic'
                          ? 'text-amber-300'
                          : item.severity === 'high'
                          ? 'text-orange-400'
                          : 'text-slate-400';

                        return (
                          <div
                            key={item.id}
                            onClick={() => {
                              if (resolvedEventId) {
                                handleSetReportEventId(resolvedEventId);
                              } else {
                                onInspectEntity(item.entityType, item.entityId);
                              }
                            }}
                            className="px-3.5 py-3 hover:bg-[#182338] active:bg-[#182338] cursor-pointer transition-colors space-y-1.5"
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              {item.entityType === 'player' ? (
                                <PlayerAvatar
                                  playerId={item.entityId}
                                  name={item.entityName}
                                  teamAbbr={item.teamAbbr}
                                  showTeamBadge
                                  size="sm"
                                />
                              ) : (
                                <TeamLogo
                                  abbr={item.teamAbbr}
                                  teamId={item.entityId}
                                  size="sm"
                                  framed
                                />
                              )}
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-xs">
                                  <span className={`font-semibold ${sevColor}`}>{sevText}</span>
                                  <span className="text-slate-600" aria-hidden="true">·</span>
                                  <span className="text-slate-400">{categoryLabel}</span>
                                  <span className="text-slate-600" aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums font-semibold text-slate-200">
                                    {item.badgeText}
                                  </span>
                                </div>
                                <p className="text-sm font-semibold text-slate-100 leading-snug">
                                  {item.title}
                                </p>
                                <p className="text-xs text-slate-300 tabular-nums leading-relaxed">
                                  {item.detail}
                                </p>
                                <div className="pt-0.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                                  <span>{matchupLabel}</span>
                                  <span className="text-orange-400 font-sans font-medium">
                                    {resolvedEventId ? 'Acta →' : 'Ficha →'}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop Sortable Table */}
                    <div className="hidden sm:block overflow-auto max-h-[620px]">
                      <table className="w-full table-fixed text-left border-collapse">
                        <colgroup>
                          <col className="w-[26%]" />
                          <col className="w-[19%]" />
                          <col className="w-[35%]" />
                          <col className="w-[20%]" />
                        </colgroup>
                        <thead className={STICKY_THEAD_CLASS}>
                          <tr className="text-xs text-slate-400">
                            <SortableTh
                              label="Entidad"
                              active={alertsSortKey === 'entityName'}
                              asc={alertsSortAsc}
                              onSort={() => toggleAlertsSort('entityName')}
                              align="left"
                              className="py-2.5 pl-4 pr-2 text-xs"
                            />
                            <SortableTh
                              label="Tipo"
                              active={alertsSortKey === 'categorySort'}
                              asc={alertsSortAsc}
                              onSort={() => toggleAlertsSort('categorySort')}
                              align="left"
                              className="py-2.5 px-2 text-xs"
                            />
                            <SortableTh
                              label="Hito"
                              active={alertsSortKey === 'metricSort'}
                              asc={alertsSortAsc}
                              onSort={() => toggleAlertsSort('metricSort')}
                              align="left"
                              className="py-2.5 px-2 text-xs"
                            />
                            <SortableTh
                              label="Partido"
                              active={alertsSortKey === 'matchupSort'}
                              asc={alertsSortAsc}
                              onSort={() => toggleAlertsSort('matchupSort')}
                              align="right"
                              className="py-2.5 pl-2 pr-4 text-xs text-right"
                            />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1E293B] text-sm">
                          {sortedAlertsRows.map(({ item, resolvedEventId, matchupLabel, categoryLabel }) => {
                            const sevText = item.isImminent
                              ? 'Inminente'
                              : item.severity === 'epic'
                              ? 'Épica'
                              : item.severity === 'high'
                              ? 'Destacada'
                              : 'Aviso';
                            const sevColor = item.isImminent
                              ? 'text-cyan-300'
                              : item.severity === 'epic'
                              ? 'text-amber-300'
                              : item.severity === 'high'
                              ? 'text-orange-400'
                              : 'text-slate-400';

                            return (
                              <tr
                                key={item.id}
                                onClick={() => {
                                  if (resolvedEventId) {
                                    handleSetReportEventId(resolvedEventId);
                                  } else {
                                    onInspectEntity(item.entityType, item.entityId);
                                  }
                                }}
                                className="hover:bg-[#182338] cursor-pointer transition-colors"
                              >
                                <td className="py-2.5 pl-4 pr-2 min-w-0 align-middle">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    {item.entityType === 'player' ? (
                                      <PlayerAvatar
                                        playerId={item.entityId}
                                        name={item.entityName}
                                        teamAbbr={item.teamAbbr}
                                        showTeamBadge
                                        size="sm"
                                      />
                                    ) : (
                                      <TeamLogo
                                        abbr={item.teamAbbr}
                                        teamId={item.entityId}
                                        size="sm"
                                        framed
                                      />
                                    )}
                                    <div className="min-w-0 flex-1">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onInspectEntity(item.entityType, item.entityId);
                                        }}
                                        className="font-semibold text-xs sm:text-sm text-slate-100 hover:text-orange-300 truncate block max-w-full text-left"
                                        title={`Ver ficha de ${item.entityName}`}
                                      >
                                        {item.entityName}
                                      </button>
                                      <div className="text-[11px] font-mono text-slate-400 truncate">
                                        {item.teamAbbr}
                                        {item.entityType === 'team' ? ' · Equipo' : ''}
                                      </div>
                                    </div>
                                  </div>
                                </td>

                                <td className="py-2.5 px-2 min-w-0 align-middle">
                                  <div className={`text-xs font-semibold truncate ${sevColor}`}>
                                    {sevText}
                                  </div>
                                  <div className="text-[11px] text-slate-400 truncate">
                                    {categoryLabel}
                                  </div>
                                </td>

                                <td className="py-2.5 px-2 min-w-0 align-middle">
                                  <div className="flex items-baseline gap-1.5 min-w-0">
                                    <span className="font-mono tabular-nums text-xs font-bold text-slate-100 shrink-0">
                                      {item.badgeText}
                                    </span>
                                    <span className="text-slate-600 shrink-0" aria-hidden="true">·</span>
                                    <span className="text-xs font-semibold text-slate-200 truncate" title={item.title}>
                                      {item.title}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-slate-400 tabular-nums truncate mt-0.5" title={item.detail}>
                                    {item.detail}
                                  </p>
                                </td>

                                <td className="py-2.5 pl-2 pr-4 text-right align-middle">
                                  <div className="font-mono tabular-nums text-xs font-medium text-slate-200 whitespace-nowrap">
                                    {matchupLabel}
                                  </div>
                                  <div className="text-[11px] text-orange-400 font-medium whitespace-nowrap">
                                    {resolvedEventId ? 'Acta →' : 'Ficha →'}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </section>
          );
        }

        if (sectionId === 'matchups') {
          const secNum = visibleSectionNumberMap.get('matchups') || '03';
          return (
            <section
              key={sectionId}
              className={`space-y-3 ${isSectionHiddenOnMobile(sectionId) ? 'hidden lg:block' : ''}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Activity className="w-4 h-4 text-orange-400 shrink-0" />
                  <h2 className="text-sm font-semibold text-slate-100">
                    {secNum}. Radiografía de los {data.matchups.length} Partidos y Claves del Resultado
                  </h2>
                  <MetricInfoTooltip helpKey="gamedayMatchKeys" align="left" />
                </div>

                {/* Interactive Matchup Filter Buttons */}
                <div className="flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar">
                  {(
                    [
                      { id: 'all', label: `Todos (${data.matchups.length})` },
                      {
                        id: 'close',
                        label: `Apretados (${data.pulse.closeGamesCount})`,
                      },
                      { id: 'watchlist', label: 'Mis favoritos' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setMatchupFilter(f.id)}
                      className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                        matchupFilter === f.id
                          ? 'bg-orange-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredMatchups.length === 0 ? (
                <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg py-10 px-6 text-center">
                  <p className="text-sm font-medium text-slate-200">
                    No hay partidos en esta fecha que coincidan con el filtro seleccionado.
                  </p>
                  <button
                    type="button"
                    onClick={() => setMatchupFilter('all')}
                    className="mt-3 px-3.5 py-1.5 text-xs font-semibold bg-orange-500 text-slate-950 rounded-lg hover:bg-orange-400 transition-colors"
                  >
                    Mostrar todos los partidos ({data.matchups.length})
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
                  {filteredMatchups.map(renderMatchupCard)}
                </div>
              )}
            </section>
          );
        }

        if (sectionId === 'performance_table') {
          const secNum = visibleSectionNumberMap.get('performance_table') || '04';
          return (
            <section
              key={sectionId}
              className={`space-y-3 ${isSectionHiddenOnMobile(sectionId) ? 'hidden lg:block' : ''}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
                    <h2 className="text-sm font-semibold text-slate-100 truncate">
                      {secNum}. Rendimiento y Rotación vs Media 25 PJ
                    </h2>
                    <MetricInfoTooltip helpKey="gamedayExplosions" align="left" />
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 tabular-nums">
                    <span>Media últimas 25 jornadas</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {showRepeatedFrom03
                        ? `Mostrando también métricas repetidas de ${visibleSectionNumberMap.get('alerts_table') || '03'}`
                        : `Deduplicado por métrica vs ${visibleSectionNumberMap.get('alerts_table') || '03'}`}
                    </span>
                    {!showRepeatedFrom03 && omittedExplosionsCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{omittedExplosionsCount} omitidos</span>
                      </>
                    )}
                  </div>
                </div>

                {/* Segmented Signal Type Filter + Dedupe Toggle */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar">
                    {(
                      [
                        { id: 'all', label: `Todo (${performanceCounts.all})` },
                        { id: 'explosion', label: `Explosiones ▲ (${performanceCounts.explosion})` },
                        { id: 'slump', label: `Batacazos ▼ (${performanceCounts.slump})` },
                        { id: 'role', label: `Minutos y Rol (${performanceCounts.role})` },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setPerformanceTypeFilter(tab.id)}
                        className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                          performanceTypeFilter === tab.id
                            ? 'bg-orange-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowRepeatedFrom03((v) => !v)}
                    aria-pressed={showRepeatedFrom03}
                    title="Alternar entre ocultar o mostrar métricas que ya aparecen como alerta individual en la sección 03"
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      showRepeatedFrom03
                        ? 'bg-orange-500/15 border-orange-500/40 text-orange-300'
                        : 'bg-[#131C2E] border-[#1E293B] text-slate-300 hover:text-white'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Mostrar repetidos de {visibleSectionNumberMap.get('alerts_table') || '03'}
                      {omittedExplosionsCount > 0 ? ` (${omittedExplosionsCount})` : ''}
                    </span>
                  </button>
                </div>
              </div>

              <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg overflow-hidden">
                {sortedPerformanceRows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    Sin desviaciones estadísticas ni cambios de rol destacados con este filtro en la jornada seleccionada.
                  </div>
                ) : (
                  <>
                    {/* Mobile Compact List */}
                    <div className="sm:hidden divide-y divide-[#1E293B] max-h-[680px] overflow-y-auto">
                      {sortedPerformanceRows.map((row) => {
                        const isExpanded = Boolean(expandedExplosionIds[row.rowKey]);
                        const toneText =
                          row.kind === 'explosion'
                            ? 'text-emerald-400'
                            : row.kind === 'slump'
                            ? 'text-rose-400'
                            : 'text-orange-400';
                        return (
                          <div
                            key={row.rowKey}
                            onClick={() => onInspectEntity('player', row.playerId)}
                            className="p-3.5 hover:bg-[#182338] active:bg-[#182338] cursor-pointer transition-colors space-y-1.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <PlayerAvatar
                                  playerId={row.playerId}
                                  name={row.playerName}
                                  teamAbbr={row.teamAbbr}
                                  showTeamBadge
                                  size="sm"
                                />
                                <div className="min-w-0 flex-1">
                                  <p className="text-sm font-semibold text-slate-100 truncate">
                                    {row.playerName}
                                  </p>
                                  <p className="text-xs text-slate-400 truncate">
                                    <span className={`font-semibold ${toneText}`}>{row.signalLabel}</span>
                                    {showRepeatedFrom03 && row.overlapsSection03 && (
                                      <>
                                        <span className="text-slate-600 mx-1">·</span>
                                        <span className="text-amber-300/90 font-medium">
                                          En {visibleSectionNumberMap.get('alerts_table') || '03'}
                                        </span>
                                      </>
                                    )}
                                    <span className="text-slate-600 mx-1">·</span>
                                    <span>{row.driverTag}</span>
                                  </p>
                                  <p className="text-[11px] text-slate-400 truncate">
                                    {row.teamAbbr} {row.isHome ? 'vs' : '@'} {row.opponentAbbr}
                                    {row.result ? ` (${row.result})` : ''}
                                  </p>
                                </div>
                              </div>
                              <div className="text-right font-mono tabular-nums shrink-0">
                                <div className={`text-sm font-bold whitespace-nowrap ${toneText}`}>
                                  {row.nightDisplay}
                                </div>
                                <div className="text-[11px] font-semibold text-slate-200 whitespace-nowrap">
                                  {row.deltaDisplay}
                                </div>
                                <div className="text-[10px] text-slate-400 whitespace-nowrap">
                                  vs {row.baselineDisplay}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-xs text-slate-300 font-mono tabular-nums pt-0.5">
                              <span>
                                {row.minutes.toFixed(0)} MIN ({formatSigned(row.minutesDelta, 1)} vs {row.minutesAvg.toFixed(0)}m)
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {allowUsg && row.usgEst !== undefined
                                  ? `USG ${row.usgEst.toFixed(1)}%`
                                  : row.fga !== undefined
                                  ? `${row.fga} TCI`
                                  : ''}
                                {typeof row.plusMinus === 'number'
                                  ? `${allowUsg && row.usgEst !== undefined || row.fga !== undefined ? ' · ' : ''}${formatSigned(row.plusMinus, 0)} +/-`
                                  : ''}
                              </span>
                            </div>

                            {row.visibleSecondary.length > 0 && (
                              <div onClick={(e) => e.stopPropagation()} className="pt-1">
                                <button
                                  type="button"
                                  onClick={() => toggleExplosionDetails(row.rowKey)}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 hover:text-emerald-300"
                                >
                                  <span>
                                    {isExpanded
                                      ? 'Ocultar métricas extra'
                                      : `+${row.visibleSecondary.length} métricas destacadas`}
                                  </span>
                                  <ChevronDown
                                    className={`w-3 h-3 transition-transform ${
                                      isExpanded ? 'rotate-180' : ''
                                    }`}
                                  />
                                </button>
                                {isExpanded && (
                                  <div className="mt-1.5 space-y-1 text-[11px] text-slate-300 border-t border-[#1E293B] pt-1.5">
                                    {row.visibleSecondary.map((sec: any) => (
                                      <div key={sec.id} className="flex items-center justify-between gap-2">
                                        <span>{sec.shortLabel || sec.metricLabel}</span>
                                        <span className="font-mono tabular-nums">
                                          {sec.nightDisplay} ({sec.deltaDisplay} vs {sec.baselineDisplay})
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop Sortable Table */}
                    <div className="hidden sm:block overflow-auto max-h-[640px]">
                      <table className="w-full table-fixed text-left border-collapse">
                        <colgroup>
                          <col className="w-[29%]" />
                          <col className="w-[24%]" />
                          <col className="w-[25%]" />
                          <col className="w-[22%]" />
                        </colgroup>
                        <thead className={STICKY_THEAD_CLASS}>
                          <tr className="text-xs text-slate-400">
                            <SortableTh
                              label="Jugador"
                              active={perfSortKey === 'playerName'}
                              asc={perfSortAsc}
                              onSort={() => togglePerfSort('playerName')}
                              align="left"
                              className="py-2.5 pl-4 pr-2 text-xs"
                            />
                            <SortableTh
                              label="Señal"
                              active={perfSortKey === 'signalRank'}
                              asc={perfSortAsc}
                              onSort={() => togglePerfSort('signalRank')}
                              align="left"
                              className="py-2.5 px-2 text-xs"
                            />
                            <SortableTh
                              label="Desviación vs Media 25 PJ"
                              active={perfSortKey === 'deltaValue'}
                              asc={perfSortAsc}
                              onSort={() => togglePerfSort('deltaValue')}
                              align="right"
                              className="py-2.5 px-2 text-xs text-right"
                            />
                            <SortableTh
                              label="Rotación / Carga"
                              active={perfSortKey === 'minutesDelta'}
                              asc={perfSortAsc}
                              onSort={() => togglePerfSort('minutesDelta')}
                              align="right"
                              className="py-2.5 pl-2 pr-4 text-xs text-right"
                            />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1E293B] text-sm">
                          {sortedPerformanceRows.map((row) => {
                            const isExpanded = Boolean(expandedExplosionIds[row.rowKey]);
                            const toneText =
                              row.kind === 'explosion'
                                ? 'text-emerald-400'
                                : row.kind === 'slump'
                                ? 'text-rose-400'
                                : 'text-orange-400';

                            return (
                              <Fragment key={row.rowKey}>
                                <tr
                                  onClick={() => onInspectEntity('player', row.playerId)}
                                  className="hover:bg-[#182338] cursor-pointer transition-colors"
                                >
                                  <td className="py-2.5 pl-4 pr-2 min-w-0 align-middle">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <PlayerAvatar
                                        playerId={row.playerId}
                                        name={row.playerName}
                                        teamAbbr={row.teamAbbr}
                                        showTeamBadge
                                        size="sm"
                                      />
                                      <div className="min-w-0 flex-1">
                                        <div
                                          className="font-semibold text-xs sm:text-sm text-slate-100 truncate"
                                          title={row.playerName}
                                        >
                                          {row.playerName}
                                        </div>
                                        <div className="text-[11px] text-slate-400 truncate">
                                          {row.teamAbbr}
                                          {row.position ? ` · ${row.position}` : ''} ·{' '}
                                          {row.isHome ? 'vs' : '@'} {row.opponentAbbr}
                                          {row.result ? ` (${row.result})` : ''}
                                        </div>
                                      </div>
                                    </div>
                                  </td>

                                  <td className="py-2.5 px-2 min-w-0 align-middle">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className={`text-xs font-semibold truncate ${toneText}`}>
                                        {row.signalLabel}
                                      </span>
                                      {showRepeatedFrom03 && row.overlapsSection03 && (
                                        <span className="text-[11px] text-amber-300/90 font-medium whitespace-nowrap shrink-0">
                                          · En {visibleSectionNumberMap.get('alerts_table') || '03'}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="text-[11px] text-slate-300 truncate" title={row.driverTag}>
                                        {row.driverTag}
                                      </span>
                                      {row.visibleSecondary.length > 0 && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            toggleExplosionDetails(row.rowKey);
                                          }}
                                          className="inline-flex items-center gap-0.5 text-[10px] font-mono text-emerald-400 hover:text-emerald-300 shrink-0 whitespace-nowrap"
                                          title="Ver métricas secundarias destacadas"
                                        >
                                          <span>+{row.visibleSecondary.length}</span>
                                          <ChevronDown
                                            className={`w-3 h-3 transition-transform ${
                                              isExpanded ? 'rotate-180' : ''
                                            }`}
                                          />
                                        </button>
                                      )}
                                    </div>
                                  </td>

                                  <td className="py-2.5 px-2 text-right font-mono tabular-nums align-middle">
                                    <div className={`text-xs sm:text-sm font-bold whitespace-nowrap ${toneText}`}>
                                      {row.nightDisplay}
                                    </div>
                                    <div className="text-[11px] text-slate-300 whitespace-nowrap">
                                      <span className="font-semibold">{row.deltaDisplay}</span>{' '}
                                      <span className="text-slate-400">vs {row.baselineDisplay}</span>
                                    </div>
                                  </td>

                                  <td className="py-2.5 pl-2 pr-4 text-right font-mono tabular-nums align-middle">
                                    <div className="font-semibold text-xs sm:text-sm text-slate-100 whitespace-nowrap">
                                      {row.minutes.toFixed(0)} MIN{' '}
                                      <span
                                        className={`text-[11px] font-medium ${
                                          row.minutesDelta >= 4
                                            ? 'text-emerald-400'
                                            : row.minutesDelta <= -4
                                            ? 'text-rose-400'
                                            : 'text-slate-400'
                                        }`}
                                      >
                                        ({formatSigned(row.minutesDelta, 1)} vs {row.minutesAvg.toFixed(0)}m)
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-slate-400 whitespace-nowrap">
                                      {allowUsg && row.usgEst !== undefined
                                        ? `USG ${row.usgEst.toFixed(1)}% (${formatSigned(row.usgDelta ?? 0, 1)})`
                                        : row.fga !== undefined
                                        ? `${row.fga} TCI${row.fgaAvg !== undefined ? ` (vs ${row.fgaAvg.toFixed(1)})` : ''}`
                                        : ''}
                                      {typeof row.plusMinus === 'number'
                                        ? `${(allowUsg && row.usgEst !== undefined) || row.fga !== undefined ? ' · ' : ''}${formatSigned(row.plusMinus, 0)} +/-`
                                        : ''}
                                    </div>
                                  </td>
                                </tr>

                                {isExpanded && row.visibleSecondary.length > 0 && (
                                  <tr className="bg-[#0B1120]/65">
                                    <td colSpan={4} className="px-4 py-2 text-[11px] text-slate-300">
                                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                                        <span className="font-semibold text-emerald-400">
                                          También destacó en:
                                        </span>
                                        {row.visibleSecondary.map((sec: any) => (
                                          <span key={sec.id} className="font-mono tabular-nums">
                                            <strong className="font-sans font-medium text-slate-200">
                                              {sec.shortLabel || sec.metricLabel}:
                                            </strong>{' '}
                                            {sec.nightDisplay}{' '}
                                            <span className="text-slate-400">
                                              ({sec.deltaDisplay} vs {sec.baselineDisplay})
                                            </span>
                                          </span>
                                        ))}
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </section>
          );
        }

        return null;
      })}

      {/* FULL PASO B + NBA.COM GAME BOOK SCOUTING REPORT MODAL (lazy-loaded on demand) */}
      {activeReportEventId && (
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
          />
        </Suspense>
      )}
    </div>
  );
}
