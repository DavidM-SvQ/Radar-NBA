import {
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Award,
  BookOpen,
  CalendarDays,
  Compass,
  DollarSign,
  Flame,
  Gamepad2,
  GraduationCap,
  HeartPulse,
  LayoutGrid,
  ListOrdered,
  Lock,
  Newspaper,
  RefreshCw,
  Shield,
  Sparkles,
  Star,
  Swords,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type {
  ActiveSection,
  AnomalySignal,
  AutoStreaksConfig,
  AwardCategoryId,
  AwardSeasonScope,
  BootstrapPayload,
  ConsistencyEntry,
  DataIntegrityStatus,
  DraftHistoryPayload,
  ExperienceMetricsConfig,
  ExperienceMode,
  ZeroCostMetricId,
  ZeroCostScope,
  FutureDraftPicksPayload,
  InjuriesRotationPayload,
  LeagueContractsPayload,
  LeagueNewsPayload,
  InspectorDefaultKpisConfig,
  MilestonesPayload,
  NbaNewsItem,
  PlayerSummary,
  ScoreboardGame,
  SearchPlayerResult,
  SeasonAwardsPayload,
  SeasonMode,
  StreakEntry,
  TeamSummary,
  ThresholdSettings,
  TrendBreakoutAlert,
  TrendBreakoutAxis,
  WindowSize,
} from './types/nba';
import { runAnalyticsBundleInWorker } from './workers/analyticsWorkerClient';
import {
  computeLeagueBenchmarks,
  detectActivePreset,
  type LeagueBenchmarks,
} from './utils/humanize';
import type { TradePlayoffsScenario } from './utils/tradePlayoffsBridgeEngine';
import { LiveGamedayBanner } from './components/LiveGamedayBanner';
import { BroadcastScoreboardRibbon } from './components/BroadcastScoreboardRibbon';
import { GuidedHomeView } from './components/GuidedHomeView';
import { useThemeStyle } from './context/ThemeStyleContext';
import { useColorMode } from './context/ColorModeContext';
import { useVisualDensity } from './context/VisualDensityContext';
import { HoverPreviewProvider } from './context/HoverPreviewContext';
import {
  KeyboardChordToast,
  KeyboardShortcutsModal,
} from './components/KeyboardShortcutsModal';
import type { PlayerQuickTradePayload } from './components/PlayerQuickActions';
import { SmoothUpdateRegion } from './components/StickyTableScrollContainer';
import {
  useTrackInspectedRecentHistory,
  useWatchlistAndPreferences,
} from './hooks/useWatchlistAndPreferences';
import { useAppShortcuts } from './hooks/useAppShortcuts';
import { SectionErrorBoundary } from './components/SectionErrorBoundary';
import { ExperienceMetricsProvider } from './context/ExperienceMetricsContext';
import { SidebarMenuConfigProvider } from './context/SidebarMenuConfigContext';

const SECTION_ERROR_LABELS: Partial<Record<ActiveSection, string>> = {
  home: 'Resumen del Día',
  news: 'Central de Noticias',
  gameday: 'Analizador de Jornadas',
  standings: 'Clasificación y Playoffs',
  my_nba: 'Mi NBA',
  players: 'Explorador de Jugadores',
  teams: 'Explorador de Equipos',
  duel: 'Duelo 1v1',
  comparator: 'Comparador de Tramos',
  anomalies: 'Radar de Anomalías',
  streaks: 'Rachas y Consistencia',
  awards: 'Carrera por los Premios',
  milestones: 'Hitos y Récords',
  heroic: 'Buzzer Beaters y Clutch',
  injuries: 'Lesiones y Rotaciones',
  contracts: 'Contratos y Trade Machine',
  draft: 'Draft NBA',
  lineups: 'Quintetos y Alineaciones',
  games: 'Juegos y Retos',
  glossary: 'Guía y Glosario',
  fantasy_espn: 'Zona Privada Admin',
};
import { DEFAULT_EXPERIENCE_METRICS_CONFIG } from './utils/experienceMetricsCatalog';
import {
  DEFAULT_SIDEBAR_MENU_CONFIG,
  getSectionDisplayLabel,
  readLocalSidebarMenuConfig,
  type SidebarMenuConfig,
} from './utils/sidebarMenuConfig';
import {
  parseRouteFromSearch,
  readRadarHistoryMeta,
  syncBrowserUrl,
  type AppRouteState,
  type FantasyUrlTab,
} from './utils/urlRouting';
import {
  fetchBootstrapClient,
  getCachedSeasonSlicesClient,
  loadSingleSeasonSliceClient,
  peekCachedBootstrapClient,
  subscribeBootstrapSlicesClient,
} from './utils/bootstrapWireCodec';
import {
  CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG,
  fetchPublicConfigBundle,
  readLocalAutoStreaksConfig,
} from './utils/publicConfigClient';
import { DEFAULT_AUTO_STREAKS_CONFIG } from './utils/autoStreaksConfig';
import {
  DEFAULT_CAREER_HIGH_PACE_CONFIG,
  readLocalCareerHighPaceConfig,
  type CareerHighPaceConfig,
} from './utils/careerHighPaceConfig';
import {
  DEFAULT_DAILY_SUMMARY_CONFIG,
  readLocalDailySummaryConfig,
  type DailySummaryConfig,
} from './utils/dailySummaryConfig';
import {
  DEFAULT_NEWS_HUB_CONFIG,
  readLocalNewsHubConfig,
  writeLocalNewsHubConfig,
  type NewsHubConfig,
} from './utils/newsHubConfig';
import {
  DEFAULT_FORM_INDEX_CONFIG,
  readLocalFormIndexConfig,
  type FormIndexConfig,
} from './utils/formIndexConfig';
import {
  DEFAULT_GAMEDAY_LAYOUT_CONFIG,
  readLocalGamedayLayoutConfig,
  type GamedayLayoutConfig,
} from './utils/gamedayLayoutConfig';
import {
  DEFAULT_GAMES_CONFIG,
  readLocalGamesConfig,
  type GamesConfig,
} from './utils/gamesConfig';
import {
  fetchInjuriesReportClient,
  peekCachedInjuriesReportClient,
} from './utils/injuriesClient';
import {
  fetchLeagueContractsClient,
  peekCachedContractsClient,
} from './utils/contractsClient';
import {
  fetchDraftHistoryClient,
  fetchFutureDraftPicksClient,
  peekCachedDraftHistoryClient,
  peekCachedFutureDraftPicksClient,
} from './utils/draftClient';
import {
  fetchLeagueNewsClient,
  peekCachedNewsClient,
} from './utils/newsClient';
import {
  ALL_AVAILABLE_SEASONS,
  AnomalyRadarView,
  AppAdminWorkspace,
  ContractsHubView,
  DEFAULT_THRESHOLDS,
  DraftHubView,
  EMPTY_ANOMALIES,
  EMPTY_BENCHMARKS,
  EMPTY_BREAKOUTS,
  EMPTY_CONSISTENCY,
  EMPTY_SLICE_REFS,
  EMPTY_STREAKS,
  EntityInspectorDrawer,
  GameDayAnalyzerView,
  GamesHubView,
  GlobalCommandPalette,
  GlossaryView,
  HeadToHeadBattleView,
  HeroicShotsView,
  InjuriesRotationView,
  LineupsExplorerView,
  MyNbaHubView,
  NewsHubView,
  NewsReadingDrawer,
  PlayersExplorerView,
  RangeComparatorView,
  StandingsPlayoffsHubView,
  ScatterAnalyticsView,
  SeasonAwardsView,
  SeasonMilestonesView,
  SectionViewSkeleton,
  StreaksConsistencyView,
  TeamsExplorerView,
  preloadSectionChunk,
  useOnDemandMemo,
  type AdminZoneSection,
} from './components/app/appLazyViews';
import {
  AppMobileBottomBar,
  AppSidebarAndMobileDrawer,
  AppTopHeader,
} from './components/app/AppNavigationChrome';
import { AppTemporalControlsBar } from './components/app/AppTemporalControlsBar';
import { useSpecialEvent } from './context/SpecialEventContext';
import {
  SpecialEventBanner,
  SpecialEventHairline,
} from './components/SpecialEventPixelArt';
import { OfflineIndicator } from './components/pwa/OfflineIndicator';
import { BrowserNotificationsModal } from './components/notifications/BrowserNotificationsModal';
import { useBrowserNotifications } from './hooks/useBrowserNotifications';
import {
  BROWSER_NOTIFS_OPEN_EVENT,
  type BrowserNotificationTarget,
} from './utils/browserNotificationsEngine';
import {
  persistRecentSections,
  readRecentSections,
  recordRecentSection,
} from './utils/navigationUxPrefs';
import {
  USER_CLOUD_PREFS_APPLIED_EVENT,
  useUserAuth,
} from './context/UserAuthContext';
import { UserAccountModal } from './components/auth/UserAccountModal';
import type { SyncedUserPreferences } from './utils/userCloudSync';

export { ALL_AVAILABLE_SEASONS };

export default function App() {
  const { themeStyle, isV2, isV3, setThemeStyle } = useThemeStyle();
  const { colorMode, setColorMode, applyServerDefaultColorMode } = useColorMode();
  const { density, setDensity, applyServerDefaultDensity } = useVisualDensity();
  const { applyServerSpecialEventConfig } = useSpecialEvent();
  const { schedulePreferencesSync } = useUserAuth();
  const [isWorkerUpdating, setIsWorkerUpdating] = useState(false);
  const hasLoadedPlayersRef = useRef(false);
  const initialRoute = useMemo(
    () =>
      parseRouteFromSearch(
        typeof window !== 'undefined' ? window.location.search : '',
        typeof window !== 'undefined' ? window.location.pathname : '/'
      ),
    []
  );
  const routeRef = useRef<AppRouteState>(initialRoute);

  const [activeSection, setActiveSection] = useState<ActiveSection>(
    initialRoute.section
  );
  const [recentSections, setRecentSections] = useState<ActiveSection[]>(() =>
    readRecentSections()
  );

  useEffect(() => {
    setRecentSections((prev) => {
      const next = recordRecentSection(activeSection, prev);
      persistRecentSections(next);
      return next;
    });
  }, [activeSection]);
  const {
    experienceMode,
    setExperienceMode,
    v3SidebarCollapsed,
    v3ScoreboardOpen,
    handleToggleV3Sidebar,
    handleToggleV3Scoreboard,
    seasonMode,
    setSeasonMode,
    selectedSeasonTokens,
    homeAwardsScope,
    handleToggleSeasonMode,
    settings,
    setSettings,
    watchlistIds,
    setWatchlistIds,
    onlyWatchlist,
    setOnlyWatchlist,
    handleToggleWatchlist,
    recentHistory,
    recordRecentEntry,
    handleClearRecentHistory,
    handleRecordRecentGame,
  } = useWatchlistAndPreferences();

  const currentCloudPreferences = useMemo<SyncedUserPreferences>(
    () => ({
      watchlistIds: Array.from(watchlistIds),
      experienceMode,
      colorMode,
      visualDensity: density,
      themeStyle,
      seasonMode,
    }),
    [watchlistIds, experienceMode, colorMode, density, themeStyle, seasonMode]
  );

  // Merge cloud preferences into local state when a user signs in with Google
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onCloudPrefs = (ev: Event) => {
      const prefs = (ev as CustomEvent<SyncedUserPreferences>).detail;
      if (!prefs) return;
      if (Array.isArray(prefs.watchlistIds) && prefs.watchlistIds.length > 0) {
        setWatchlistIds((prev) => new Set([...prev, ...prefs.watchlistIds]));
      }
      if (prefs.experienceMode === 'simple' || prefs.experienceMode === 'advanced') {
        setExperienceMode(prefs.experienceMode);
      }
      if (prefs.colorMode === 'dark' || prefs.colorMode === 'light') {
        setColorMode(prefs.colorMode);
      }
      if (prefs.visualDensity === 'editorial' || prefs.visualDensity === 'compact') {
        setDensity(prefs.visualDensity);
      }
      if (
        prefs.themeStyle === 'classic' ||
        prefs.themeStyle === 'v2_editorial' ||
        prefs.themeStyle === 'v3_broadcast'
      ) {
        setThemeStyle(prefs.themeStyle);
      }
      if (prefs.seasonMode) {
        setSeasonMode(prefs.seasonMode);
      }
    };
    window.addEventListener(USER_CLOUD_PREFS_APPLIED_EVENT, onCloudPrefs);
    return () => {
      window.removeEventListener(USER_CLOUD_PREFS_APPLIED_EVENT, onCloudPrefs);
    };
  }, [
    setWatchlistIds,
    setExperienceMode,
    setColorMode,
    setDensity,
    setThemeStyle,
    setSeasonMode,
  ]);

  // Debounced cloud sync whenever signed-in user updates watchlist or UI preferences
  useEffect(() => {
    schedulePreferencesSync(currentCloudPreferences);
  }, [currentCloudPreferences, schedulePreferencesSync]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [temporalSampleOpen, setTemporalSampleOpen] = useState(false);
  const [showThresholdBar, setShowThresholdBar] = useState<boolean>(false);
  const [showHeroicBadges, setShowHeroicBadges] = useState<boolean>(false);
  const [inspectorDefaultKpis, setInspectorDefaultKpis] =
    useState<InspectorDefaultKpisConfig>(CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG);

  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [players, setPlayers] = useState<PlayerSummary[]>([]);
  const [seasonSliceTick, setSeasonSliceTick] = useState(0);
  const [totalLeaguePlayersAvailable, setTotalLeaguePlayersAvailable] = useState(0);
  const [allPlayersLoaded, setAllPlayersLoaded] = useState(false);
  const [loadingAllPlayers, setLoadingAllPlayers] = useState(false);
  const [scoreboard, setScoreboard] = useState<ScoreboardGame[]>([]);
  const [dataIntegrity, setDataIntegrity] = useState<DataIntegrityStatus | null>(null);
  const [gapBannerDismissed, setGapBannerDismissed] = useState(false);
  const recentCompletedScoreboard = useMemo(() => {
    const liveCompleted = scoreboard.filter((g) => Boolean(g.isCompleted));
    if (liveCompleted.length > 0) {
      let latestCompletedDate = '';
      for (const g of liveCompleted) {
        const d = String(g.date || '').slice(0, 10);
        if (d > latestCompletedDate) latestCompletedDate = d;
      }
      const sameDateGames = latestCompletedDate
        ? liveCompleted.filter((g) => String(g.date || '').slice(0, 10) === latestCompletedDate)
        : liveCompleted;
      return {
        date: latestCompletedDate || liveCompleted[0].date || '',
        games: sameDateGames,
      };
    }

    let latestDate = '';
    for (const tm of teams) {
      for (const gm of tm.games || []) {
        const d = String(gm.date || '').slice(0, 10);
        if (d > latestDate) latestDate = d;
      }
    }
    if (!latestDate) {
      return { date: '', games: [] as ScoreboardGame[] };
    }

    const byEventId = new Map<string, ScoreboardGame>();
    for (const tm of teams) {
      for (const gm of tm.games || []) {
        const d = String(gm.date || '').slice(0, 10);
        if (d !== latestDate) continue;
        const eid =
          gm.eventId ||
          `${d}-${[tm.abbreviation, gm.opponentAbbr].sort().join('-')}`;
        if (byEventId.has(eid)) continue;
        const awayAbbr = gm.isHome ? gm.opponentAbbr : tm.abbreviation;
        const homeAbbr = gm.isHome ? tm.abbreviation : gm.opponentAbbr;
        const awayScore = gm.isHome ? gm.pointsAgainst : gm.pointsFor;
        const homeScore = gm.isHome ? gm.pointsFor : gm.pointsAgainst;
        byEventId.set(eid, {
          id: eid,
          date: latestDate,
          statusText: 'Final',
          isLive: false,
          isCompleted: true,
          awayAbbr,
          awayName: awayAbbr,
          awayScore,
          homeAbbr,
          homeName: homeAbbr,
          homeScore,
        });
      }
    }

    return {
      date: latestDate,
      games: Array.from(byEventId.values()),
    };
  }, [scoreboard, teams]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [addingPlayerId, setAddingPlayerId] = useState<string | null>(null);

  const [milestonesData, setMilestonesData] = useState<MilestonesPayload | null>(null);
  const [milestonesLoading, setMilestonesLoading] = useState(false);
  const [milestonesError, setMilestonesError] = useState<string | null>(null);
  const [injuriesData, setInjuriesData] = useState<InjuriesRotationPayload | null>(() =>
    peekCachedInjuriesReportClient()
  );
  const [injuriesLoading, setInjuriesLoading] = useState<boolean>(false);
  const [injuriesError, setInjuriesError] = useState<string | null>(null);
  const [contractsData, setContractsData] = useState<LeagueContractsPayload | null>(() =>
    peekCachedContractsClient()
  );
  const [contractsLoading, setContractsLoading] = useState<boolean>(false);
  const [contractsError, setContractsError] = useState<string | null>(null);
  const [newsData, setNewsData] = useState<LeagueNewsPayload | null>(() =>
    peekCachedNewsClient()
  );
  const [newsLoading, setNewsLoading] = useState<boolean>(false);
  const [newsError, setNewsError] = useState<string | null>(null);
  const [selectedNewsItem, setSelectedNewsItem] = useState<NbaNewsItem | null>(null);
  const [draftData, setDraftData] = useState<DraftHistoryPayload | null>(() =>
    peekCachedDraftHistoryClient()
  );
  const [draftLoading, setDraftLoading] = useState<boolean>(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [futurePicksData, setFuturePicksData] = useState<FutureDraftPicksPayload | null>(() =>
    peekCachedFutureDraftPicksClient()
  );
  const [futurePicksLoading, setFuturePicksLoading] = useState<boolean>(false);
  const [futurePicksError, setFuturePicksError] = useState<string | null>(null);
  const [preselectTradeTeamAbbr, setPreselectTradeTeamAbbr] = useState<string | null>(null);
  const [preselectContractTarget, setPreselectContractTarget] = useState<{
    mode: 'sheets' | 'tpe' | 'trademachine' | 'transactions';
    teamAbbr: string;
    contractRecordId?: string | null;
    playerId?: string | null;
    playerName?: string | null;
    tpeId?: string | null;
    capSheetSubMode?: 'current' | 'multiyear';
    preserveDraft?: boolean;
  } | null>(null);
  const [activeTradePlayoffsScenario, setActiveTradePlayoffsScenario] =
    useState<TradePlayoffsScenario | null>(null);
  const [preselectDraftTarget, setPreselectDraftTarget] = useState<{
    year: number;
    tab?: 'class' | 'redraft';
  } | null>(null);
  const [preselectZeroCostNav, setPreselectZeroCostNav] = useState<{
    scope: ZeroCostScope;
    metricId: ZeroCostMetricId;
    nonce: number;
  } | null>(null);
  const [preselectStandingsNav, setPreselectStandingsNav] = useState<{
    tab: 'standings' | 'interconf' | 'playoffs' | 'sos_fatigue' | 'lineal_titles';
    focusTeamAbbr?: string | null;
    nonce: number;
  } | null>(null);
  const [preselectMythNav, setPreselectMythNav] = useState<{
    entityType: 'team' | 'player';
    entityId: string;
    teamAbbr?: string;
    nonce: number;
  } | null>(null);
  const [awardsByScope, setAwardsByScope] = useState<
    Record<AwardSeasonScope, SeasonAwardsPayload | null>
  >({
    '2027': null,
    '2026': null,
  });
  const [awardsSeasonScope, setAwardsSeasonScope] = useState<AwardSeasonScope>('2027');
  const [awardsLoading, setAwardsLoading] = useState(false);
  const [awardsError, setAwardsError] = useState<string | null>(null);
  const homeAwardsPrefetchRef = useRef<Set<AwardSeasonScope>>(new Set());
  const [gamedayRefreshCounter, setGamedayRefreshCounter] = useState(0);
  const [heroicRefreshCounter, setHeroicRefreshCounter] = useState(0);
  const [isPrivateUnlocked, setIsPrivateUnlocked] = useState<boolean>(false);
  const [checkingAdminSession, setCheckingAdminSession] = useState<boolean>(
    () => initialRoute.section === 'fantasy_espn'
  );
  const skipNextAdminSessionCheckRef = useRef<boolean>(false);
  const dailyChronicleWarmedRef = useRef<boolean>(false);
  const dailyChronicleWarmAbortRef = useRef<AbortController | null>(null);
  const dailyChronicleWarmTimerRef = useRef<number | null>(null);
  const [autoStreaksConfig, setAutoStreaksConfig] = useState<AutoStreaksConfig>(
    () => readLocalAutoStreaksConfig() || DEFAULT_AUTO_STREAKS_CONFIG
  );
  const [experienceMetricsConfig, setExperienceMetricsConfig] =
    useState<ExperienceMetricsConfig>(DEFAULT_EXPERIENCE_METRICS_CONFIG);
  const [sidebarMenuConfig, setSidebarMenuConfig] = useState<SidebarMenuConfig>(
    () => readLocalSidebarMenuConfig() || DEFAULT_SIDEBAR_MENU_CONFIG
  );
  const [dailySummaryConfig, setDailySummaryConfig] =
    useState<DailySummaryConfig>(
      () => readLocalDailySummaryConfig() || DEFAULT_DAILY_SUMMARY_CONFIG
    );
  const [newsHubConfig, setNewsHubConfig] = useState<NewsHubConfig>(
    () => readLocalNewsHubConfig() || DEFAULT_NEWS_HUB_CONFIG
  );
  const [formIndexConfig, setFormIndexConfig] = useState<FormIndexConfig>(
    () => readLocalFormIndexConfig() || DEFAULT_FORM_INDEX_CONFIG
  );
  const [careerPaceConfig, setCareerPaceConfig] = useState<CareerHighPaceConfig>(
    () => readLocalCareerHighPaceConfig() || DEFAULT_CAREER_HIGH_PACE_CONFIG
  );
  const [gamedayLayoutConfig, setGamedayLayoutConfig] = useState<GamedayLayoutConfig>(
    () => readLocalGamedayLayoutConfig() || DEFAULT_GAMEDAY_LAYOUT_CONFIG
  );
  const [gamesConfig, setGamesConfig] = useState<GamesConfig>(
    () => readLocalGamesConfig() || DEFAULT_GAMES_CONFIG
  );
  const [adminZoneSection, setAdminZoneSection] = useState<AdminZoneSection>('fantasy');
  const [lastManualSyncAt, setLastManualSyncAt] = useState<number | null>(null);
  const [refreshCooldownActive, setRefreshCooldownActive] = useState(false);
  const refreshCooldownTimerRef = useRef<number | null>(null);

  // URL-synced Inspector, Jornadas, Comparator, Duel & Fantasy sub-routing state
  const [inspected, setInspected] = useState<{
    type: 'player' | 'team' | null;
    id: string | null;
  }>({
    type: initialRoute.inspectedType,
    id: initialRoute.inspectedId,
  });

  const [gamedayDateParam, setGamedayDateParam] = useState<string | null>(
    initialRoute.gamedayDate
  );
  const [gamedayReportId, setGamedayReportId] = useState<string | null>(
    initialRoute.gamedayReportId
  );

  const [comparatorTarget, setComparatorTarget] = useState<{
    type: 'player' | 'team';
    id?: string;
  }>({
    type: initialRoute.comparatorType,
    id: initialRoute.comparatorId || undefined,
  });

  const [duelTarget, setDuelTarget] = useState<{
    playerAId?: string;
    playerBId?: string;
  }>({
    playerAId: initialRoute.duelPlayerAId || undefined,
    playerBId: initialRoute.duelPlayerBId || undefined,
  });

  const [fantasyTab, setFantasyTab] = useState<FantasyUrlTab>(
    initialRoute.fantasyTab
  );

  const [awardCategory, setAwardCategory] = useState<AwardCategoryId>(
    initialRoute.awardCategory
  );
  const [requestedBreakoutAxis, setRequestedBreakoutAxis] = useState<
    'all' | TrendBreakoutAxis
  >('all');
  const [requestedMilestonesTab, setRequestedMilestonesTab] = useState<
    'top10' | 'season_2027' | 'career_pace' | 'career_history' | null
  >(() => {
    if (typeof window === 'undefined') return null;
    const rawView = new URLSearchParams(window.location.search).get('view')?.trim();
    if (rawView === 'career_pace') return 'career_pace';
    if (rawView === 'top10') return 'top10';
    return null;
  });
  const [requestedLineupsTab, setRequestedLineupsTab] = useState<
    'real' | 'quintetos' | 'lab' | 'whatif' | null
  >(() => {
    if (typeof window === 'undefined') return null;
    const rawView = new URLSearchParams(window.location.search).get('view')?.trim();
    if (rawView === 'lineup_lab') return 'lab';
    if (rawView === 'whatif_lineups') return 'whatif';
    return null;
  });
  const [requestedLabTeamId, setRequestedLabTeamId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    if (params.get('view')?.trim() === 'lineup_lab') {
      return params.get('labTeam')?.trim() || params.get('team')?.trim() || null;
    }
    return null;
  });

  // LocalStorage persistence for settings, watchlist, seasonMode, and experienceMode
  // is managed inside useWatchlistAndPreferences.

  useEffect(() => {
    return subscribeBootstrapSlicesClient(() => {
      setSeasonSliceTick((t) => t + 1);
    });
  }, []);

  // Auto-streaks config is hydrated as part of the unified public-config-bundle below.

  const applyRouteState = useCallback((next: AppRouteState) => {
    routeRef.current = next;
    setActiveSection(next.section);
    setInspected({ type: next.inspectedType, id: next.inspectedId });
    setGamedayDateParam(next.gamedayDate);
    setGamedayReportId(next.gamedayReportId);
    setComparatorTarget({
      type: next.comparatorType,
      id: next.comparatorId || undefined,
    });
    setDuelTarget({
      playerAId: next.duelPlayerAId || undefined,
      playerBId: next.duelPlayerBId || undefined,
    });
    setFantasyTab(next.fantasyTab);
    setAwardCategory(next.awardCategory);
  }, []);

  const commitRoute = useCallback(
    (
      updater: (prev: AppRouteState) => AppRouteState,
      mode: 'push' | 'replace',
      openedOverlay: 'inspector' | 'game_report' | null = null
    ) => {
      const next = updater(routeRef.current);
      applyRouteState(next);
      syncBrowserUrl(next, mode, openedOverlay);
    },
    [applyRouteState]
  );

  const handleLockAdminSession = useCallback(() => {
    skipNextAdminSessionCheckRef.current = true;
    setIsPrivateUnlocked(false);
    setCheckingAdminSession(false);
    void import('./utils/adminAuthClient').then(({ logoutAdminSession }) =>
      logoutAdminSession()
    );
  }, []);

  // Verify HttpOnly admin session cookie against server when opening /admin
  useEffect(() => {
    if (activeSection !== 'fantasy_espn' || isPrivateUnlocked) {
      setCheckingAdminSession(false);
      return;
    }
    if (skipNextAdminSessionCheckRef.current) {
      skipNextAdminSessionCheckRef.current = false;
      setCheckingAdminSession(false);
      return;
    }
    let cancelled = false;
    setCheckingAdminSession(true);
    void (async () => {
      const { verifyStoredAdminSession } = await import('./utils/adminAuthClient');
      const valid = await verifyStoredAdminSession();
      if (!cancelled) {
        setIsPrivateUnlocked(valid);
        setCheckingAdminSession(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeSection, isPrivateUnlocked]);

  // Sync Browser Back / Forward buttons (popstate)
  useEffect(() => {
    const handlePopState = () => {
      setMobileMenuOpen(false);
      const parsed = parseRouteFromSearch(
        window.location.search,
        window.location.pathname
      );
      applyRouteState(parsed);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [applyRouteState]);

  const handleChangeExperienceMode = useCallback((mode: ExperienceMode) => {
    setExperienceMode(mode);
  }, []);

  const handleNavigateSection = useCallback(
    (section: ActiveSection) => {
      setMobileMenuOpen(false);
      commitRoute(
        (prev) => ({
          ...prev,
          section,
          inspectedType: null,
          inspectedId: null,
          gamedayDate: section === 'gameday' ? null : prev.gamedayDate,
          gamedayReportId: null,
        }),
        'push',
        null
      );
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [commitRoute]
  );

  const handleChangeWindowSize = useCallback((w: WindowSize) => {
    setSettings((prev) => ({ ...prev, windowSize: w }));
  }, []);

  const handleOpenBreakoutAxis = useCallback(
    (axis: 'all' | TrendBreakoutAxis) => {
      setRequestedBreakoutAxis(axis);
      setMobileMenuOpen(false);
      commitRoute(
        (prev) => ({
          ...prev,
          section: 'anomalies',
          inspectedType: null,
          inspectedId: null,
          gamedayReportId: null,
        }),
        'push',
        null
      );
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [commitRoute]
  );

  const importedDirectoryPlayersRef = useRef<Map<string, PlayerSummary>>(
    new Map()
  );

  const applyBootstrapPayload = useCallback((payload: BootstrapPayload) => {
    const basePlayers = payload.players || [];
    const extraPlayers: PlayerSummary[] = [];
    if (importedDirectoryPlayersRef.current.size > 0) {
      const existingIds = new Set(basePlayers.map((p) => p.id));
      for (const extra of importedDirectoryPlayersRef.current.values()) {
        if (!existingIds.has(extra.id)) {
          extraPlayers.push(extra);
        }
      }
    }

    setTeams(payload.teams || []);
    if (basePlayers.length > 0) {
      hasLoadedPlayersRef.current = true;
    }
    setPlayers(
      extraPlayers.length > 0 ? [...extraPlayers, ...basePlayers] : basePlayers
    );
    setTotalLeaguePlayersAvailable(
      payload.totalLeaguePlayersAvailable || basePlayers.length
    );
    setAllPlayersLoaded(Boolean(payload.allPlayersLoaded));
    setScoreboard(payload.scoreboard || []);
    if (payload.dataIntegrity) {
      setDataIntegrity(payload.dataIntegrity);
    }
  }, []);

  const fetchBootstrap = useCallback(
    async (
      mode: SeasonMode,
      isManualRefresh = false,
      requestAllPlayers = false
    ) => {
      setErrorMsg(null);

      // Zero-latency switch when target season dataset is already in client memory
      if (!isManualRefresh && !requestAllPlayers) {
        const cached = peekCachedBootstrapClient(mode);
        if (cached) {
          applyBootstrapPayload(cached);
          setLoading(false);
          return;
        }
      }

      if (requestAllPlayers && !isManualRefresh) {
        setLoadingAllPlayers(true);
      } else if (isManualRefresh || hasLoadedPlayersRef.current) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const payload = await fetchBootstrapClient(mode, {
          forceRefresh: isManualRefresh,
        });
        applyBootstrapPayload(payload);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'No se pudo conectar con la fuente de datos NBA.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingAllPlayers(false);
      }
    },
    [applyBootstrapPayload]
  );

  const fetchMilestones = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setMilestonesLoading(true);
    }
    setMilestonesError(null);

    try {
      const url = isManualRefresh
        ? '/api/nba/milestones?refresh=1'
        : '/api/nba/milestones';
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error('No se pudieron obtener los hitos comparativos de temporada.');
      }
      const payload = (await res.json()) as MilestonesPayload;
      setMilestonesData(payload);
    } catch (err) {
      setMilestonesError(
        err instanceof Error
          ? err.message
          : 'Error al conectar con el servidor de hitos NBA.'
      );
    } finally {
      setMilestonesLoading(false);
      if (isManualRefresh) {
        setRefreshing(false);
      }
    }
  }, []);

  const fetchInjuriesReport = useCallback(async (isManualRefresh = false) => {
    setInjuriesError(null);
    if (!isManualRefresh) {
      const cached = peekCachedInjuriesReportClient();
      if (cached) {
        setInjuriesData(cached);
        return;
      }
      setInjuriesLoading(true);
    } else {
      setInjuriesLoading(true);
    }
    try {
      const payload = await fetchInjuriesReportClient(isManualRefresh);
      setInjuriesData(payload);
    } catch (err) {
      setInjuriesError(
        err instanceof Error
          ? err.message
          : 'No se pudo obtener el parte diario de lesiones NBA.'
      );
    } finally {
      setInjuriesLoading(false);
    }
  }, []);

  const fetchContractsReport = useCallback(async (isManualRefresh = false) => {
    setContractsError(null);
    if (!isManualRefresh) {
      const cached = peekCachedContractsClient();
      if (cached) {
        setContractsData(cached);
        return;
      }
      setContractsLoading(true);
    } else {
      setContractsLoading(true);
    }
    try {
      const payload = await fetchLeagueContractsClient(isManualRefresh);
      setContractsData(payload);
    } catch (err) {
      setContractsError(
        err instanceof Error
          ? err.message
          : 'No se pudieron obtener las nóminas y contratos de la NBA.'
      );
    } finally {
      setContractsLoading(false);
    }
  }, []);

  const fetchNewsHub = useCallback(async (isManualRefresh = false) => {
    setNewsError(null);
    if (!isManualRefresh) {
      const cached = peekCachedNewsClient();
      if (cached) {
        setNewsData(cached);
        return;
      }
      setNewsLoading(true);
    } else {
      setNewsLoading(true);
    }
    try {
      const payload = await fetchLeagueNewsClient(isManualRefresh);
      setNewsData(payload);
    } catch (err) {
      setNewsError(
        err instanceof Error
          ? err.message
          : 'No se pudo cargar la Central de Noticias NBA.'
      );
    } finally {
      setNewsLoading(false);
    }
  }, []);

  const fetchDraftHistory = useCallback(async (isManualRefresh = false) => {
    setDraftError(null);
    if (!isManualRefresh) {
      const cached = peekCachedDraftHistoryClient();
      if (cached) {
        setDraftData(cached);
        return;
      }
      setDraftLoading(true);
    } else {
      setDraftLoading(true);
    }
    try {
      const payload = await fetchDraftHistoryClient(isManualRefresh);
      setDraftData(payload);
    } catch (err) {
      setDraftError(
        err instanceof Error
          ? err.message
          : 'No se pudo cargar el archivo histórico del Draft NBA.'
      );
    } finally {
      setDraftLoading(false);
    }
  }, []);

  const fetchFutureDraftPicks = useCallback(async (isManualRefresh = false) => {
    setFuturePicksError(null);
    if (!isManualRefresh) {
      const cached = peekCachedFutureDraftPicksClient();
      if (cached) {
        setFuturePicksData(cached);
        return;
      }
      setFuturePicksLoading(true);
    } else {
      setFuturePicksLoading(true);
    }
    try {
      const payload = await fetchFutureDraftPicksClient(isManualRefresh);
      setFuturePicksData(payload);
    } catch (err) {
      setFuturePicksError(
        err instanceof Error
          ? err.message
          : 'No se pudo cargar el inventario de rondas futuras 2027–2033.'
      );
    } finally {
      setFuturePicksLoading(false);
    }
  }, []);

  const fetchAwards = useCallback(
    async (scope: AwardSeasonScope, isManualRefresh = false) => {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setAwardsLoading(true);
      }
      setAwardsError(null);

      try {
        const params = new URLSearchParams({ season: scope });
        if (isManualRefresh) {
          params.set('refresh', '1');
        }
        const res = await fetch(`/api/nba/awards?${params.toString()}`);
        if (!res.ok) {
          throw new Error('No se pudieron obtener las clasificaciones de Premios NBA.');
        }
        const payload = (await res.json()) as SeasonAwardsPayload;
        setAwardsByScope((prev) => ({
          ...prev,
          [scope]: payload,
        }));
      } catch (err) {
        setAwardsError(
          err instanceof Error
            ? err.message
            : 'Error al conectar con el motor de premios NBA.'
        );
      } finally {
        setAwardsLoading(false);
        if (isManualRefresh) {
          setRefreshing(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    void fetchBootstrap(seasonMode, false, false);
  }, [seasonMode, fetchBootstrap]);

  useEffect(() => {
    let cancelled = false;
    void fetchPublicConfigBundle().then((bundle) => {
      if (cancelled) return;
      const flags = bundle.webFeatureFlags;
      setShowHeroicBadges(Boolean(flags.showHeroicBadges));
      if (
        flags.themeStyle === 'classic' ||
        flags.themeStyle === 'v2_editorial' ||
        flags.themeStyle === 'v3_broadcast'
      ) {
        setThemeStyle(flags.themeStyle);
      }
      if (
        flags.defaultVisualDensity === 'compact' ||
        flags.defaultVisualDensity === 'editorial'
      ) {
        applyServerDefaultDensity(flags.defaultVisualDensity);
      }
      if (
        flags.defaultColorMode === 'light' ||
        flags.defaultColorMode === 'dark'
      ) {
        applyServerDefaultColorMode(flags.defaultColorMode);
      }
      applyServerSpecialEventConfig(
        flags.specialEventMode,
        flags.specialEventPixelArt,
        flags.specialEventOverrides,
        flags.specialEventDynamicAnchors
      );
      if (flags.updatedAt > 0) {
        if (
          flags.defaultSeasonMode === '2027' ||
          flags.defaultSeasonMode === '2026' ||
          flags.defaultSeasonMode === '2025' ||
          flags.defaultSeasonMode === '2024'
        ) {
          setSeasonMode(flags.defaultSeasonMode);
        }
        setSettings((prev) => ({
          ...prev,
          defaultPlayerMatchWindow:
            typeof flags.defaultPlayerMatchWindow === 'number'
              ? flags.defaultPlayerMatchWindow
              : prev.defaultPlayerMatchWindow,
          minZScore:
            typeof flags.minZScore === 'number' ? flags.minZScore : prev.minZScore,
          minPctDelta:
            typeof flags.minPctDelta === 'number'
              ? flags.minPctDelta
              : prev.minPctDelta,
          minMinutes:
            typeof flags.minMinutes === 'number'
              ? flags.minMinutes
              : prev.minMinutes,
        }));
      }

      if (bundle.autoStreaksConfig) {
        setAutoStreaksConfig(bundle.autoStreaksConfig);
      }
      setExperienceMetricsConfig(bundle.experienceMetricsConfig);
      setSidebarMenuConfig(bundle.sidebarMenuConfig);
      setDailySummaryConfig(bundle.dailySummaryConfig);
      if (bundle.newsHubConfig) {
        setNewsHubConfig(bundle.newsHubConfig);
      }
      if (bundle.dailySummaryConfig.updatedAt > 0) {
        setSettings((prev) => ({
          ...prev,
          windowSize: bundle.dailySummaryConfig.defaultWindowSize,
        }));
      }
      setFormIndexConfig(bundle.formIndexConfig);
      setCareerPaceConfig(bundle.careerHighPaceConfig);
      setGamedayLayoutConfig(bundle.gamedayLayoutConfig);
      setGamesConfig(bundle.gamesConfig);
      setInspectorDefaultKpis(bundle.inspectorKpiDefaults);
    });
    void fetchInjuriesReport(false);
    void fetchContractsReport(false);
    return () => {
      cancelled = true;
    };
  }, [
    setThemeStyle,
    applyServerDefaultDensity,
    applyServerDefaultColorMode,
    applyServerSpecialEventConfig,
    fetchInjuriesReport,
    fetchContractsReport,
  ]);

  useEffect(() => {
    if (!gamesConfig.enabled && activeSection === 'games') {
      handleNavigateSection('home');
    }
  }, [gamesConfig.enabled, activeSection, handleNavigateSection]);

  useEffect(() => {
    if (activeSection !== 'milestones') return;
    if (milestonesData) return;
    void fetchMilestones(false);
  }, [activeSection, milestonesData, fetchMilestones]);

  useEffect(() => {
    if (activeSection !== 'contracts') return;
    if (contractsData) return;
    void fetchContractsReport(false);
  }, [activeSection, contractsData, fetchContractsReport]);

  useEffect(() => {
    if (activeSection !== 'home' && activeSection !== 'news') return;
    if (newsData) return;
    void fetchNewsHub(false);
  }, [activeSection, newsData, fetchNewsHub]);

  useEffect(() => {
    if (activeSection !== 'draft') return;
    if (draftData) return;
    void fetchDraftHistory(false);
  }, [activeSection, draftData, fetchDraftHistory]);

  useEffect(() => {
    if (activeSection !== 'draft' && activeSection !== 'contracts') return;
    if (futurePicksData) return;
    void fetchFutureDraftPicks(false);
  }, [activeSection, futurePicksData, fetchFutureDraftPicks]);

  useEffect(() => {
    return () => {
      if (dailyChronicleWarmTimerRef.current !== null) {
        window.clearTimeout(dailyChronicleWarmTimerRef.current);
        dailyChronicleWarmTimerRef.current = null;
      }
      dailyChronicleWarmAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (loading || errorMsg || teams.length === 0) return;
    if (dailyChronicleWarmedRef.current) return;
    dailyChronicleWarmedRef.current = true;
    const targetUrl = gamedayDateParam
      ? `/api/nba/gameday/chronicle?date=${encodeURIComponent(gamedayDateParam)}`
      : '/api/nba/gameday/chronicle';
    dailyChronicleWarmTimerRef.current = window.setTimeout(() => {
      dailyChronicleWarmTimerRef.current = null;
      const controller = new AbortController();
      dailyChronicleWarmAbortRef.current = controller;
      void fetch(targetUrl, { signal: controller.signal }).catch(() => {
        // Precalentamiento silencioso en segundo plano para dejar lista la crónica compartida
      });
    }, 1200);
  }, [loading, errorMsg, teams.length, gamedayDateParam]);

  useEffect(() => {
    if (activeSection !== 'awards') return;
    if (awardsByScope[awardsSeasonScope]) return;
    void fetchAwards(awardsSeasonScope, false);
  }, [activeSection, awardsSeasonScope, awardsByScope, fetchAwards]);

  useEffect(() => {
    if (activeSection !== 'home' || loading || teams.length === 0) return;
    if (awardsByScope[homeAwardsScope]) return;
    if (homeAwardsPrefetchRef.current.has(homeAwardsScope)) return;
    homeAwardsPrefetchRef.current.add(homeAwardsScope);
    const controller = new AbortController();
    void fetch(`/api/nba/awards?season=${encodeURIComponent(homeAwardsScope)}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? (res.json() as Promise<SeasonAwardsPayload>) : null))
      .then((payload) => {
        if (payload) {
          setAwardsByScope((prev) => ({
            ...prev,
            [homeAwardsScope]: payload,
          }));
        }
      })
      .catch(() => {
        homeAwardsPrefetchRef.current.delete(homeAwardsScope);
      });
    return () => {
      controller.abort();
      homeAwardsPrefetchRef.current.delete(homeAwardsScope);
    };
  }, [activeSection, loading, teams.length, homeAwardsScope, awardsByScope]);

  useEffect(() => {
    if (activeSection !== 'scatter' || loading) return;
    const { s2027 } = getCachedSeasonSlicesClient();
    if (!s2027) {
      void loadSingleSeasonSliceClient('2027', false).catch(() => {
        // Non-blocking fallback while 2026-27 reference slice loads
      });
    }
  }, [activeSection, loading]);

  useEffect(() => {
    return () => {
      if (refreshCooldownTimerRef.current !== null) {
        window.clearTimeout(refreshCooldownTimerRef.current);
      }
    };
  }, []);

  const isRefreshIrrelevantView =
    activeSection === 'glossary' ||
    (activeSection === 'awards' && awardsSeasonScope === '2026') ||
    (!['gameday', 'injuries', 'contracts', 'milestones', 'fantasy_espn', 'awards', 'glossary'].includes(
      activeSection
    ) &&
      ['2026', '2025', '2024'].includes(seasonMode));

  const handleManualRefresh = useCallback(() => {
    if (isRefreshIrrelevantView || refreshCooldownActive) return;
    setLastManualSyncAt(Date.now());
    setRefreshCooldownActive(true);
    if (refreshCooldownTimerRef.current !== null) {
      window.clearTimeout(refreshCooldownTimerRef.current);
    }
    refreshCooldownTimerRef.current = window.setTimeout(() => {
      setRefreshCooldownActive(false);
      refreshCooldownTimerRef.current = null;
    }, 30_000);

    void fetchBootstrap(seasonMode, true, allPlayersLoaded);
    void fetchInjuriesReport(true);
    void fetchContractsReport(true);
    if (activeSection === 'milestones' || milestonesData) {
      void fetchMilestones(true);
    }
    if (activeSection === 'awards' || awardsByScope[awardsSeasonScope]) {
      void fetchAwards(awardsSeasonScope, true);
    }
    setGamedayRefreshCounter((c) => c + 1);
    if (activeSection === 'heroic') {
      setHeroicRefreshCounter((c) => c + 1);
    }
  }, [
    isRefreshIrrelevantView,
    refreshCooldownActive,
    fetchBootstrap,
    fetchInjuriesReport,
    fetchMilestones,
    fetchAwards,
    seasonMode,
    allPlayersLoaded,
    activeSection,
    milestonesData,
    awardsByScope,
    awardsSeasonScope,
  ]);

  const handleLoadAllPlayers = useCallback(() => {
    void fetchBootstrap(seasonMode, false, true);
  }, [fetchBootstrap, seasonMode]);

  const ensurePlayerInMemory = useCallback(
    async (playerId: string) => {
      if (!playerId || players.some((p) => p.id === playerId)) return;
      try {
        const res = await fetch(
          `/api/nba/player/${encodeURIComponent(playerId)}?seasonMode=continuous`
        );
        if (res.ok) {
          const json = (await res.json()) as { player?: PlayerSummary };
          if (json.player) {
            importedDirectoryPlayersRef.current.set(json.player.id, json.player);
            setPlayers((prev) =>
              prev.some((p) => p.id === json.player!.id)
                ? prev
                : [json.player!, ...prev]
            );
          }
        }
      } catch {
        // Ignore transient network errors; EntityInspectorDrawer also fetches its own dossier
      }
    },
    [players]
  );

  // Hydrate any external player IDs referenced in deep-linked URLs or Mi NBA watchlist after initial bootstrap
  useEffect(() => {
    if (loading || players.length === 0) return;
    const candidateIds = [
      inspected.type === 'player' ? inspected.id : null,
      duelTarget.playerAId,
      duelTarget.playerBId,
      comparatorTarget.type === 'player' ? comparatorTarget.id : null,
    ].filter((x): x is string => Boolean(x));

    if (activeSection === 'my_nba') {
      for (const key of watchlistIds) {
        if (key.startsWith('player:')) {
          const pid = key.slice('player:'.length).trim();
          if (pid) candidateIds.push(pid);
        }
      }
    }

    for (const pid of candidateIds) {
      if (!players.some((p) => p.id === pid)) {
        void ensurePlayerInMemory(pid);
      }
    }
  }, [
    loading,
    players,
    activeSection,
    watchlistIds,
    inspected.type,
    inspected.id,
    duelTarget.playerAId,
    duelTarget.playerBId,
    comparatorTarget.type,
    comparatorTarget.id,
    ensurePlayerInMemory,
  ]);

  const handleInspectEntity = useCallback(
    (entityType: 'player' | 'team', entityId: string) => {
      void EntityInspectorDrawer.preload();
      const wasClosed = !routeRef.current.inspectedType;
      if (entityType === 'player') {
        void ensurePlayerInMemory(entityId);
      }
      commitRoute(
        (prev) => ({
          ...prev,
          inspectedType: entityType,
          inspectedId: entityId,
        }),
        'push',
        wasClosed ? 'inspector' : null
      );
    },
    [commitRoute, ensurePlayerInMemory]
  );

  const handleCloseInspector = useCallback(() => {
    commitRoute(
      (prev) => ({
        ...prev,
        inspectedType: null,
        inspectedId: null,
      }),
      'replace',
      null
    );
  }, [commitRoute]);

  const handleGamedayDateChange = useCallback(
    (date: string, mode: 'push' | 'replace') => {
      commitRoute(
        (prev) => ({
          ...prev,
          gamedayDate: date,
          gamedayReportId:
            prev.gamedayDate && prev.gamedayDate !== date
              ? null
              : prev.gamedayReportId,
        }),
        mode,
        null
      );
    },
    [commitRoute]
  );

  const handleOpenGamedayDate = useCallback(
    (date: string) => {
      setMobileMenuOpen(false);
      commitRoute(
        (prev) => ({
          ...prev,
          section: 'gameday',
          inspectedType: null,
          inspectedId: null,
          gamedayDate: date || prev.gamedayDate,
          gamedayReportId: null,
        }),
        'push',
        null
      );
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [commitRoute]
  );

  const handleGamedayReportChange = useCallback(
    (eventId: string | null) => {
      if (eventId) {
        const wasClosed = !routeRef.current.gamedayReportId;
        commitRoute(
          (prev) => ({
            ...prev,
            gamedayReportId: eventId,
          }),
          'push',
          wasClosed ? 'game_report' : null
        );
        return;
      }

      const meta = readRadarHistoryMeta();
      if (
        meta.depth > 0 &&
        meta.openedOverlay === 'game_report' &&
        !routeRef.current.inspectedType
      ) {
        window.history.back();
        return;
      }

      commitRoute(
        (prev) => ({
          ...prev,
          gamedayReportId: null,
        }),
        'replace',
        null
      );
    },
    [commitRoute]
  );

  const handleOpenInComparator = useCallback(
    (entityType: 'player' | 'team', entityId: string) => {
      setMobileMenuOpen(false);
      commitRoute(
        (prev) => ({
          ...prev,
          section: 'comparator',
          comparatorType: entityType,
          comparatorId: entityId,
          inspectedType: null,
          inspectedId: null,
        }),
        'push',
        null
      );
    },
    [commitRoute]
  );

  const handleComparatorSelectionChange = useCallback(
    (entityType: 'player' | 'team', entityId: string) => {
      if (routeRef.current.section !== 'comparator') return;
      if (
        routeRef.current.comparatorType === entityType &&
        routeRef.current.comparatorId === entityId
      ) {
        return;
      }
      commitRoute(
        (prev) => ({
          ...prev,
          comparatorType: entityType,
          comparatorId: entityId,
        }),
        'replace',
        null
      );
    },
    [commitRoute]
  );

  const handleDuelPairChange = useCallback(
    (playerAId: string, playerBId: string) => {
      if (routeRef.current.section !== 'duel') return;
      if (
        routeRef.current.duelPlayerAId === playerAId &&
        routeRef.current.duelPlayerBId === playerBId
      ) {
        return;
      }
      commitRoute(
        (prev) => ({
          ...prev,
          duelPlayerAId: playerAId,
          duelPlayerBId: playerBId,
        }),
        'replace',
        null
      );
    },
    [commitRoute]
  );

  const handleFantasyTabChange = useCallback(
    (tab: FantasyUrlTab) => {
      commitRoute(
        (prev) => ({
          ...prev,
          fantasyTab: tab,
        }),
        'push',
        null
      );
    },
    [commitRoute]
  );

  const handleOpenInDuel = useCallback(
    (playerAId: string, playerBId?: string) => {
      setMobileMenuOpen(false);
      void HeadToHeadBattleView.preload();
      commitRoute(
        (prev) => ({
          ...prev,
          section: 'duel',
          duelPlayerAId: playerAId,
          duelPlayerBId:
            playerBId && playerBId !== playerAId
              ? playerBId
              : prev.duelPlayerAId && prev.duelPlayerAId !== playerAId
              ? prev.duelPlayerAId
              : prev.duelPlayerBId,
          inspectedType: null,
          inspectedId: null,
        }),
        'push',
        null
      );
    },
    [commitRoute]
  );

  const handleNavigateAwardFromPalette = useCallback(
    (category: AwardCategoryId) => {
      setMobileMenuOpen(false);
      void SeasonAwardsView.preload();
      commitRoute(
        (prev) => ({
          ...prev,
          section: 'awards',
          awardCategory: category,
          inspectedType: null,
          inspectedId: null,
        }),
        'push',
        null
      );
    },
    [commitRoute]
  );

  const handleNavigateTop10FromPalette = useCallback(() => {
    setMobileMenuOpen(false);
    setRequestedMilestonesTab('top10');
    void SeasonMilestonesView.preload();
    commitRoute(
      (prev) => ({
        ...prev,
        section: 'milestones',
        inspectedType: null,
        inspectedId: null,
      }),
      'push',
      null
    );
  }, [commitRoute]);

  const handleNavigateCareerPaceFromPalette = useCallback(() => {
    setMobileMenuOpen(false);
    setRequestedMilestonesTab('career_pace');
    void SeasonMilestonesView.preload();
    commitRoute(
      (prev) => ({
        ...prev,
        section: 'milestones',
        inspectedType: null,
        inspectedId: null,
      }),
      'push',
      null
    );
  }, [commitRoute]);

  const handleNavigateIdealLineupsFromPalette = useCallback(() => {
    setMobileMenuOpen(false);
    setRequestedLineupsTab('quintetos');
    void LineupsExplorerView.preload();
    commitRoute(
      (prev) => ({
        ...prev,
        section: 'lineups',
        inspectedType: null,
        inspectedId: null,
      }),
      'push',
      null
    );
  }, [commitRoute]);

  const handleOpenLineupLab = useCallback(
    (teamId?: string) => {
      setMobileMenuOpen(false);
      setRequestedLineupsTab('lab');
      setRequestedLabTeamId(teamId || null);
      void LineupsExplorerView.preload();
      commitRoute(
        (prev) => ({
          ...prev,
          section: 'lineups',
          inspectedType: null,
          inspectedId: null,
        }),
        'push',
        null
      );
    },
    [commitRoute]
  );

  const preloadCommandPalette = useCallback(() => {
    void GlobalCommandPalette.preload();
  }, []);

  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    shortcutsHelpOpen,
    setShortcutsHelpOpen,
    chordPending,
  } = useAppShortcuts({
    mobileMenuOpen,
    setMobileMenuOpen,
    hasActiveModal: Boolean((inspected.type && inspected.id) || gamedayReportId),
    onNavigateSection: handleNavigateSection,
    preloadCommandPalette,
  });

  const handleOpenRecentGame = useCallback(
    (eventId: string, date?: string) => {
      setMobileMenuOpen(false);
      void GameDayAnalyzerView.preload();
      commitRoute(
        (prev) => ({
          ...prev,
          section: 'gameday',
          gamedayDate: date || prev.gamedayDate,
          gamedayReportId: eventId,
          inspectedType: null,
          inspectedId: null,
        }),
        'push',
        null
      );
    },
    [commitRoute]
  );

  const handleOpenPlayerTradeMachine = useCallback(
    (payload: PlayerQuickTradePayload) => {
      setMobileMenuOpen(false);
      setPreselectContractTarget({
        mode: 'trademachine',
        teamAbbr: payload.teamAbbr,
        contractRecordId: payload.contractRecordId,
        playerId: payload.playerId,
        playerName: payload.playerName,
      });
      if (!contractsData) {
        void fetchContractsReport(false);
      }
      handleNavigateSection('contracts');
    },
    [contractsData, fetchContractsReport, handleNavigateSection]
  );

  // Record inspected player or team automatically in Recent History (last 8)
  useTrackInspectedRecentHistory(inspected, players, teams, recordRecentEntry);

  const handleAwardCategoryChange = useCallback(
    (category: AwardCategoryId) => {
      commitRoute(
        (prev) => ({
          ...prev,
          awardCategory: category,
        }),
        'push',
        null
      );
    },
    [commitRoute]
  );

  const importExternalPlayer = useCallback(
    async (
      item: SearchPlayerResult,
      openInspectorAfter = true
    ): Promise<PlayerSummary | null> => {
      const existing = players.find((p) => p.id === item.id);
      if (existing) {
        if (openInspectorAfter) {
          handleInspectEntity('player', existing.id);
        }
        return existing;
      }

      setAddingPlayerId(item.id);
      try {
        const params = new URLSearchParams({
          seasonMode,
          name: item.name,
          teamAbbr: item.teamAbbr,
          position: item.position,
        });
        const res = await fetch(
          `/api/nba/player/${encodeURIComponent(item.id)}?${params.toString()}`
        );
        if (res.ok) {
          const json = (await res.json()) as { player?: PlayerSummary };
          if (json.player) {
            importedDirectoryPlayersRef.current.set(json.player.id, json.player);
            setPlayers((prev) => {
              if (prev.some((p) => p.id === json.player!.id)) return prev;
              return [json.player!, ...prev];
            });
            if (openInspectorAfter) {
              handleInspectEntity('player', json.player.id);
            }
            return json.player;
          }
        }
        return null;
      } finally {
        setAddingPlayerId(null);
      }
    },
    [players, seasonMode, handleInspectEntity]
  );

  const handleAddExternalPlayer = useCallback(
    async (item: SearchPlayerResult) => {
      await importExternalPlayer(item, true);
    },
    [importExternalPlayer]
  );

  const handleAddPlayerForComparator = useCallback(
    async (item: SearchPlayerResult) => {
      return importExternalPlayer(item, false);
    },
    [importExternalPlayer]
  );

  // Defer interactive slider adjustments so controls remain 60fps while heavy rankings recompute
  const deferredSettings = useDeferredValue(settings);

  const isFantasyRosterActive =
    activeSection === 'fantasy_espn' &&
    isPrivateUnlocked &&
    adminZoneSection === 'fantasy';

  const needsStreaks =
    !loading &&
    players.length > 0 &&
    (activeSection === 'home' ||
      activeSection === 'my_nba' ||
      activeSection === 'anomalies' ||
      activeSection === 'streaks' ||
      isFantasyRosterActive);

  const needsAnomalies =
    !loading &&
    players.length > 0 &&
    (activeSection === 'home' ||
      activeSection === 'my_nba' ||
      activeSection === 'anomalies');

  const needsTrendBreakouts =
    !loading &&
    players.length > 0 &&
    (activeSection === 'home' ||
      activeSection === 'anomalies' ||
      activeSection === 'streaks' ||
      isFantasyRosterActive);

  const needsConsistencyRows =
    !loading && players.length > 0 && activeSection === 'streaks';

  const isInspectorOpen = Boolean(inspected.type && inspected.id);
  const needsBenchmarks =
    !loading &&
    (players.length > 0 || teams.length > 0) &&
    (isInspectorOpen ||
      activeSection === 'home' ||
      activeSection === 'my_nba' ||
      activeSection === 'anomalies' ||
      activeSection === 'duel' ||
      activeSection === 'comparator' ||
      activeSection === 'teams' ||
      activeSection === 'players');

  const needsSeasonSlices =
    needsStreaks ||
    (!loading && (players.length > 0 || teams.length > 0) && activeSection === 'scatter');

  const seasonSlicesMemo = useOnDemandMemo(
    needsSeasonSlices,
    EMPTY_SLICE_REFS,
    () => {
      const { s2027, s2026 } = getCachedSeasonSlicesClient();
      return {
        players2027: s2027?.players,
        players2026: s2026?.players,
        teams2027: s2027?.teams,
        teams2026: s2026?.teams,
      };
    },
    [seasonSliceTick]
  );
  const seasonReferenceSlices = seasonSlicesMemo.value;

  // Fase 10C: Analítica pesada en cliente ejecutada en Web Worker dedicado
  const [workerAnalytics, setWorkerAnalytics] = useState<{
    streaks: StreakEntry[];
    anomalies: AnomalySignal[];
    trendBreakouts: TrendBreakoutAlert[];
    consistencyRows: ConsistencyEntry[];
    hasComputedStreaks: boolean;
    hasComputedAnomalies: boolean;
  }>({
    streaks: EMPTY_STREAKS,
    anomalies: EMPTY_ANOMALIES,
    trendBreakouts: EMPTY_BREAKOUTS,
    consistencyRows: EMPTY_CONSISTENCY,
    hasComputedStreaks: false,
    hasComputedAnomalies: false,
  });

  const analyticsReqSeqRef = useRef(0);
  const analyticsInputsRef = useRef<{
    players: PlayerSummary[] | null;
    teams: TeamSummary[] | null;
    slices: typeof seasonReferenceSlices | null;
    streaksKey: string;
    anomaliesKey: string;
    breakoutsKey: string;
    consistencyKey: string;
  }>({
    players: null,
    teams: null,
    slices: null,
    streaksKey: '',
    anomaliesKey: '',
    breakoutsKey: '',
    consistencyKey: '',
  });

  const autoStreaksConfigKey = useMemo(
    () => JSON.stringify(autoStreaksConfig),
    [autoStreaksConfig]
  );

  useEffect(() => {
    if (players.length === 0) {
      analyticsReqSeqRef.current += 1;
      analyticsInputsRef.current = {
        players: null,
        teams: null,
        slices: null,
        streaksKey: '',
        anomaliesKey: '',
        breakoutsKey: '',
        consistencyKey: '',
      };
      setWorkerAnalytics((prev) =>
        prev.hasComputedStreaks || prev.hasComputedAnomalies
          ? {
              streaks: EMPTY_STREAKS,
              anomalies: EMPTY_ANOMALIES,
              trendBreakouts: EMPTY_BREAKOUTS,
              consistencyRows: EMPTY_CONSISTENCY,
              hasComputedStreaks: false,
              hasComputedAnomalies: false,
            }
          : prev
      );
      return;
    }

    const prevInputs = analyticsInputsRef.current;
    const datasetChanged =
      prevInputs.players !== players ||
      prevInputs.teams !== teams ||
      prevInputs.slices !== seasonReferenceSlices;

    if (datasetChanged) {
      prevInputs.players = players;
      prevInputs.teams = teams;
      prevInputs.slices = seasonReferenceSlices;
      prevInputs.streaksKey = '';
      prevInputs.anomaliesKey = '';
      prevInputs.breakoutsKey = '';
      prevInputs.consistencyKey = '';
    }

    const settingsKey = JSON.stringify(deferredSettings);
    const streaksKey = `${deferredSettings.windowSize}|${autoStreaksConfigKey}`;
    const anomaliesKey = `${settingsKey}|${streaksKey}`;
    const breakoutsKey = `${settingsKey}|${streaksKey}`;
    const consistencyKey = `${deferredSettings.minMinutes}|${deferredSettings.windowSize}`;

    const needStreaksNow = needsStreaks && prevInputs.streaksKey !== streaksKey;
    const needAnomaliesNow =
      needsAnomalies && prevInputs.anomaliesKey !== anomaliesKey;
    const needBreakoutsNow =
      needsTrendBreakouts && prevInputs.breakoutsKey !== breakoutsKey;
    const needConsistencyNow =
      needsConsistencyRows && prevInputs.consistencyKey !== consistencyKey;

    if (
      !needStreaksNow &&
      !needAnomaliesNow &&
      !needBreakoutsNow &&
      !needConsistencyNow
    ) {
      return;
    }

    const seq = ++analyticsReqSeqRef.current;
    let cancelled = false;
    setIsWorkerUpdating(true);

    void runAnalyticsBundleInWorker({
      players,
      teams,
      seasonReferenceSlices,
      settings: deferredSettings,
      autoStreaksConfig,
      needStreaks: needStreaksNow,
      needAnomalies: needAnomaliesNow,
      needBreakouts: needBreakoutsNow,
      needConsistency: needConsistencyNow,
    })
      .then((result) => {
        if (cancelled || analyticsReqSeqRef.current !== seq) return;
        if (needStreaksNow) analyticsInputsRef.current.streaksKey = streaksKey;
        if (needAnomaliesNow) analyticsInputsRef.current.anomaliesKey = anomaliesKey;
        if (needBreakoutsNow) analyticsInputsRef.current.breakoutsKey = breakoutsKey;
        if (needConsistencyNow) {
          analyticsInputsRef.current.consistencyKey = consistencyKey;
        }

        setWorkerAnalytics((prev) => ({
          streaks: result.streaks ?? prev.streaks,
          anomalies: result.anomalies ?? prev.anomalies,
          trendBreakouts: result.trendBreakouts ?? prev.trendBreakouts,
          consistencyRows: result.consistencyRows ?? prev.consistencyRows,
          hasComputedStreaks: prev.hasComputedStreaks || Boolean(result.streaks),
          hasComputedAnomalies:
            prev.hasComputedAnomalies || Boolean(result.anomalies),
        }));
      })
      .catch(() => {
        // Keep last valid computed analytics state on transient worker/computation errors
      })
      .finally(() => {
        if (!cancelled && analyticsReqSeqRef.current === seq) {
          setIsWorkerUpdating(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    players,
    teams,
    seasonReferenceSlices,
    deferredSettings,
    autoStreaksConfig,
    autoStreaksConfigKey,
    needsStreaks,
    needsAnomalies,
    needsTrendBreakouts,
    needsConsistencyRows,
  ]);

  const streaks = workerAnalytics.streaks;
  const anomalies = workerAnalytics.anomalies;
  const trendBreakouts = workerAnalytics.trendBreakouts;
  const consistencyRows = workerAnalytics.consistencyRows;

  const benchmarksMemo = useOnDemandMemo<LeagueBenchmarks>(
    needsBenchmarks,
    EMPTY_BENCHMARKS,
    () => computeLeagueBenchmarks(players, teams),
    [players, teams]
  );
  const benchmarks = benchmarksMemo.value;

  const activePreset = useMemo(() => detectActivePreset(settings), [settings]);

  const navItems: Array<{
    id: ActiveSection;
    label: string;
    count?: number;
    icon: typeof Activity;
  }> = [
    {
      id: 'home',
      label: getSectionDisplayLabel(sidebarMenuConfig, 'home', 'Resumen del Día'),
      icon: Compass,
    },
    {
      id: 'news',
      label: getSectionDisplayLabel(sidebarMenuConfig, 'news', 'Central de Noticias'),
      count: newsData?.summary.last24hCount,
      icon: Newspaper,
    },
    {
      id: 'gameday',
      label: getSectionDisplayLabel(sidebarMenuConfig, 'gameday', 'Analizador de Jornadas'),
      icon: CalendarDays,
    },
    {
      id: 'standings',
      label: getSectionDisplayLabel(sidebarMenuConfig, 'standings', 'Clasificación y Playoffs'),
      icon: ListOrdered,
    },
    {
      id: 'injuries',
      label: getSectionDisplayLabel(sidebarMenuConfig, 'injuries', 'Parte de Lesiones'),
      count: injuriesData?.summary.outOrIrCount,
      icon: HeartPulse,
    },
    {
      id: 'contracts',
      label: getSectionDisplayLabel(sidebarMenuConfig, 'contracts', 'Contratos y Trade Machine'),
      count: contractsData?.summary.totalTeams,
      icon: DollarSign,
    },
    {
      id: 'draft',
      label: getSectionDisplayLabel(sidebarMenuConfig, 'draft', 'Draft NBA'),
      count: draftData?.summary.totalClasses,
      icon: GraduationCap,
    },
    {
      id: 'anomalies',
      label: getSectionDisplayLabel(sidebarMenuConfig, 'anomalies', 'Radar de Anomalías'),
      count: workerAnalytics.hasComputedAnomalies ? anomalies.length : undefined,
      icon: Activity,
    },
    {
      id: 'streaks',
      label: getSectionDisplayLabel(sidebarMenuConfig, 'streaks', 'Rachas y Consistencia'),
      count: workerAnalytics.hasComputedStreaks ? streaks.length : undefined,
      icon: Flame,
    },
    {
      id: 'duel',
      label: getSectionDisplayLabel(sidebarMenuConfig, 'duel', 'Duelo Directo 1v1'),
      icon: Swords,
    },
    {
      id: 'comparator',
      label: getSectionDisplayLabel(sidebarMenuConfig, 'comparator', 'Comparador de Tramos'),
      icon: ArrowLeftRight,
    },
    {
      id: 'awards',
      label: getSectionDisplayLabel(sidebarMenuConfig, 'awards', 'Premios de Temporada'),
      count: 8,
      icon: Award,
    },
    {
      id: 'milestones',
      label: getSectionDisplayLabel(sidebarMenuConfig, 'milestones', 'Hitos de Temporada'),
      count: milestonesData
        ? milestonesData.singleGameRecords.length +
          milestonesData.seasonLeaders.length
        : undefined,
      icon: Trophy,
    },
    {
      id: 'heroic',
      label: getSectionDisplayLabel(sidebarMenuConfig, 'heroic', 'Buzzer Beaters'),
      icon: Zap,
    },
    {
      id: 'teams',
      label: getSectionDisplayLabel(sidebarMenuConfig, 'teams', 'Equipos NBA'),
      count: teams.length,
      icon: Shield,
    },
    {
      id: 'players',
      label: getSectionDisplayLabel(sidebarMenuConfig, 'players', 'Jugadores NBA'),
      count: players.length,
      icon: Users,
    },
    {
      id: 'lineups',
      label: getSectionDisplayLabel(sidebarMenuConfig, 'lineups', 'Alineaciones'),
      icon: Users,
    },
    {
      id: 'scatter',
      label: getSectionDisplayLabel(sidebarMenuConfig, 'scatter', 'Explorador Analítico'),
      icon: LayoutGrid,
    },
    {
      id: 'glossary',
      label: getSectionDisplayLabel(sidebarMenuConfig, 'glossary', 'Glosario y Guía'),
      icon: BookOpen,
    },
  ];

  const activeNavMeta =
    activeSection === 'fantasy_espn'
      ? { id: 'fantasy_espn' as const, label: 'Zona Privada · Admin', icon: Shield }
      : activeSection === 'games'
      ? { id: 'games' as const, label: 'Juegos NBA', icon: Gamepad2 }
      : activeSection === 'my_nba'
      ? { id: 'my_nba' as const, label: 'Mi NBA', icon: Star }
      : navItems.find((n) => n.id === activeSection) || navItems[0];

  const v3NavGroups = useMemo(() => {
    const byId = new Map(navItems.map((n) => [n.id, n]));
    const hiddenSet = new Set<string>(sidebarMenuConfig.hiddenIds || []);
    return sidebarMenuConfig.groups
      .map((group) => ({
        id: group.id,
        label: group.label,
        items: group.itemIds
          .filter((id) => id === 'home' || !hiddenSet.has(id))
          .map((id) => byId.get(id))
          .filter((item): item is (typeof navItems)[number] => Boolean(item)),
      }))
      .filter((group) => group.items.length > 0);
  }, [navItems, sidebarMenuConfig]);

  const orderedVisibleNavItems = useMemo(
    () => v3NavGroups.flatMap((g) => g.items),
    [v3NavGroups]
  );

  const activeGroupLabel = useMemo(() => {
    if (activeSection === 'fantasy_espn') return 'Sistema';
    if (activeSection === 'games') return 'Entretenimiento';
    if (activeSection === 'my_nba') return 'Personal';
    const found = v3NavGroups.find((g) =>
      g.items.some((item) => item.id === activeSection)
    );
    return found?.label || 'RadarNBA';
  }, [activeSection, v3NavGroups]);

  const liveScoreboardGames = useMemo(
    () => scoreboard.filter((g) => Boolean(g.isLive)),
    [scoreboard]
  );

  const [browserNotifsModalOpen, setBrowserNotifsModalOpen] = useState(false);

  const handleNavigateBrowserNotificationTarget = useCallback(
    (target: BrowserNotificationTarget) => {
      if (target.dateIso && target.section === 'gameday') {
        handleOpenGamedayDate(target.dateIso);
        return;
      }
      if (target.entityType && target.entityId) {
        if (target.section) {
          handleNavigateSection(target.section);
        }
        handleInspectEntity(target.entityType, target.entityId);
        return;
      }
      if (target.section) {
        handleNavigateSection(target.section);
      }
    },
    [handleInspectEntity, handleNavigateSection, handleOpenGamedayDate]
  );

  const browserNotifs = useBrowserNotifications({
    players,
    teams,
    scoreboard,
    watchlistIds,
    gamesEnabled: gamesConfig.enabled,
    onNavigateTarget: handleNavigateBrowserNotificationTarget,
  });

  const handleOpenBrowserNotificationsModal = useCallback(() => {
    browserNotifs.markHistorySeen();
    setBrowserNotifsModalOpen(true);
  }, [browserNotifs]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOpen = () => {
      handleOpenBrowserNotificationsModal();
    };
    window.addEventListener(BROWSER_NOTIFS_OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener(BROWSER_NOTIFS_OPEN_EVENT, onOpen);
    };
  }, [handleOpenBrowserNotificationsModal]);

  return (
    <ExperienceMetricsProvider
      experienceMode={experienceMode}
      config={experienceMetricsConfig}
    >
      <SidebarMenuConfigProvider config={sidebarMenuConfig}>
      <HoverPreviewProvider
        players={players}
        teams={teams}
        injuriesData={injuriesData}
        onInspectEntity={handleInspectEntity}
        onOpenInDuel={handleOpenInDuel}
        onOpenTradeMachine={handleOpenPlayerTradeMachine}
      >
      <div className="min-h-screen bg-[#0B1120] text-slate-100 flex">
      <AppSidebarAndMobileDrawer
        isV2={isV2}
        isV3={isV3}
        loading={loading}
        activeSection={activeSection}
        experienceMode={experienceMode}
        v3SidebarCollapsed={v3SidebarCollapsed}
        v3NavGroups={v3NavGroups}
        orderedVisibleNavItems={orderedVisibleNavItems}
        recentCompletedScoreboard={recentCompletedScoreboard}
        recentSections={recentSections}
        mobileMenuOpen={mobileMenuOpen}
        gamesEnabled={gamesConfig.enabled}
        watchlistCount={watchlistIds.size}
        setMobileMenuOpen={setMobileMenuOpen}
        setCommandPaletteOpen={setCommandPaletteOpen}
        handleToggleV3Sidebar={handleToggleV3Sidebar}
        handleChangeExperienceMode={handleChangeExperienceMode}
        handleNavigateSection={handleNavigateSection}
        handleOpenGamedayDate={handleOpenGamedayDate}
      />

      {/* Main Content Workspace */}
      <div
        className={`flex-1 min-w-0 flex flex-col ${
          isV3
            ? `transition-[padding] duration-200 ease-out ${
                v3SidebarCollapsed ? 'lg:pl-[72px]' : 'lg:pl-64'
              }`
            : 'lg:pl-64'
        }`}
      >
        <SpecialEventHairline />

        <AppTopHeader
          isV3={isV3}
          loading={loading}
          refreshing={refreshing}
          awardsLoading={awardsLoading}
          milestonesLoading={milestonesLoading}
          isRefreshIrrelevantView={isRefreshIrrelevantView}
          refreshCooldownActive={refreshCooldownActive}
          lastManualSyncAt={lastManualSyncAt}
          activeSection={activeSection}
          activeNavMeta={activeNavMeta}
          experienceMode={experienceMode}
          activeGroupLabel={activeGroupLabel}
          gamesEnabled={gamesConfig.enabled}
          watchlistCount={watchlistIds.size}
          defaultHomeLayout={dailySummaryConfig.defaultHomeLayout}
          allowUserHomeLayoutSwitch={dailySummaryConfig.allowUserHomeLayoutSwitch}
          browserNotifsActive={browserNotifs.isActive}
          browserNotifsUnreadCount={browserNotifs.unreadHistoryCount}
          onOpenBrowserNotifications={handleOpenBrowserNotificationsModal}
          setMobileMenuOpen={setMobileMenuOpen}
          setCommandPaletteOpen={setCommandPaletteOpen}
          handleChangeExperienceMode={handleChangeExperienceMode}
          handleNavigateSection={handleNavigateSection}
          handleManualRefresh={handleManualRefresh}
        />

        {/* Collapsible Top Scoreboard Ribbon (exclusively in Broadcast 3.0) */}
        {isV3 && (
          <BroadcastScoreboardRibbon
            liveGames={liveScoreboardGames}
            recentGames={recentCompletedScoreboard.games}
            recentDate={recentCompletedScoreboard.date}
            isOpen={v3ScoreboardOpen}
            onToggleOpen={handleToggleV3Scoreboard}
            onOpenDate={(d) =>
              d ? handleOpenGamedayDate(d) : handleNavigateSection('gameday')
            }
            onOpenGameday={() => handleNavigateSection('gameday')}
          />
        )}

        {/* Workspace Body */}
        <main
          key={isV3 ? `v3-${activeSection}` : 'default-main'}
          className={`flex-1 min-w-0 overflow-x-clip max-w-[1440px] w-full mx-auto ${
            isV3
              ? 'v3-main-reveal px-4 sm:px-7 pt-4 sm:pt-6 pb-24 lg:pb-8 space-y-5 sm:space-y-6'
              : 'px-3 sm:px-6 pt-3.5 sm:pt-5 pb-24 lg:pb-6 space-y-4 sm:space-y-5'
          }`}
        >
          {/* Special NBA Calendar Event Banner (NBA Cup, Playoffs, Conf Finals, NBA Finals) */}
          <SpecialEventBanner />

          {/* Top Live Gameday Banner (shown in v1/v2 or if Broadcast 3.0 ribbon is collapsed during live games) */}
          {(!isV3 || !v3ScoreboardOpen) && (
            <LiveGamedayBanner
              scoreboard={scoreboard}
              activeSection={activeSection}
              onOpenGameday={() => handleNavigateSection('gameday')}
            />
          )}

          {/* Discreet Data Gap Notice (strictly hidden unless actual finished games are missing) */}
          {dataIntegrity &&
            (dataIntegrity.hasGap || dataIntegrity.missingGamesCount > 0) &&
            !gapBannerDismissed && (
              <div
                role="status"
                className="bg-[#131C2E] border border-amber-500/35 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0 text-slate-200">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  <p className="leading-snug">
                    <span className="font-semibold text-amber-300">Datos en consolidación:</span>{' '}
                    faltan{' '}
                    <span className="font-mono tabular-nums font-semibold text-white">
                      {dataIntegrity.missingGamesCount}
                    </span>{' '}
                    {dataIntegrity.missingGamesCount === 1
                      ? 'partido finalizado'
                      : 'partidos finalizados'}
                    {dataIntegrity.missingDateRange
                      ? dataIntegrity.missingDateRange.from === dataIntegrity.missingDateRange.to
                        ? ` (${dataIntegrity.missingDateRange.from})`
                        : ` (${dataIntegrity.missingDateRange.from} – ${dataIntegrity.missingDateRange.to})`
                      : ''}
                    . Algunas rachas o estados de forma se actualizarán al completarse la sincronización.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setGapBannerDismissed(false);
                      void fetchBootstrap(seasonMode, true);
                    }}
                    className="px-2.5 py-1 rounded-md border border-[#334155] bg-[#0B1120] text-[11px] font-semibold text-slate-200 hover:border-amber-400/60 hover:text-white transition-colors"
                  >
                    Reintentar
                  </button>
                  <button
                    type="button"
                    onClick={() => setGapBannerDismissed(true)}
                    aria-label="Ocultar aviso"
                    className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-[#1E293B] transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

          <AppTemporalControlsBar
            activeSection={activeSection}
            experienceMode={experienceMode}
            seasonMode={seasonMode}
            selectedSeasonTokens={selectedSeasonTokens}
            settings={settings}
            activePreset={activePreset}
            onlyWatchlist={onlyWatchlist}
            watchlistIds={watchlistIds}
            temporalSampleOpen={temporalSampleOpen}
            showThresholdBar={showThresholdBar}
            setTemporalSampleOpen={setTemporalSampleOpen}
            setShowThresholdBar={setShowThresholdBar}
            setSeasonMode={setSeasonMode}
            setSettings={setSettings}
            setOnlyWatchlist={setOnlyWatchlist}
            handleToggleSeasonMode={handleToggleSeasonMode}
            handleNavigateSection={handleNavigateSection}
          />

          {/* Error Recovery State */}
          {errorMsg &&
            activeSection !== 'milestones' &&
            activeSection !== 'heroic' &&
            activeSection !== 'awards' &&
            activeSection !== 'glossary' && (
            <div className="bg-[#131C2E] border border-rose-500/40 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-rose-300">
                  Incidencia al consultar datos NBA en tiempo real
                </p>
                <p className="text-xs text-slate-400 mt-0.5">{errorMsg}</p>
              </div>
              <button
                type="button"
                onClick={() => void fetchBootstrap(seasonMode, false)}
                className="px-4 py-2 text-xs font-semibold bg-orange-500 text-slate-950 rounded-lg hover:bg-orange-400 transition-colors whitespace-nowrap shrink-0"
              >
                Reintentar conexión
              </button>
            </div>
          )}

          <SmoothUpdateRegion
            isUpdating={refreshing || isWorkerUpdating || settings !== deferredSettings}
            label="Actualizando datos y filtros NBA…"
          >
          <SectionErrorBoundary
            variant="section"
            sectionLabel={SECTION_ERROR_LABELS[activeSection] || 'esta sección'}
            resetKey={`${activeSection}:${seasonMode}`}
            onNavigateHome={
              activeSection !== 'home'
                ? () => handleNavigateSection('home')
                : undefined
            }
          >
          <Suspense fallback={<SectionViewSkeleton />}>
            {activeSection === 'glossary' ? (
              <GlossaryView
                onNavigateSection={handleNavigateSection}
                formIndexConfig={formIndexConfig}
                careerPaceConfig={careerPaceConfig}
              />
            ) : activeSection === 'fantasy_espn' ? (
              <AppAdminWorkspace
                checkingAdminSession={checkingAdminSession}
                isPrivateUnlocked={isPrivateUnlocked}
                setIsPrivateUnlocked={setIsPrivateUnlocked}
                adminZoneSection={adminZoneSection}
                setAdminZoneSection={setAdminZoneSection}
                players={players}
                teams={teams}
                trendBreakouts={trendBreakouts}
                seasonReferenceSlices={seasonReferenceSlices}
                autoStreaksConfig={autoStreaksConfig}
                setAutoStreaksConfig={setAutoStreaksConfig}
                experienceMetricsConfig={experienceMetricsConfig}
                setExperienceMetricsConfig={setExperienceMetricsConfig}
                sidebarMenuConfig={sidebarMenuConfig}
                setSidebarMenuConfig={setSidebarMenuConfig}
                dailySummaryConfig={dailySummaryConfig}
                onDailySummaryConfigSaved={(saved) => {
                  setDailySummaryConfig(saved);
                  setSettings((prev) => ({
                    ...prev,
                    windowSize: saved.defaultWindowSize,
                  }));
                }}
                newsHubConfig={newsHubConfig}
                onNewsHubConfigSaved={(saved) => {
                  setNewsHubConfig(saved);
                  writeLocalNewsHubConfig(saved);
                }}
                formIndexConfig={formIndexConfig}
                onFormIndexConfigSaved={setFormIndexConfig}
                careerPaceConfig={careerPaceConfig}
                onCareerPaceConfigSaved={setCareerPaceConfig}
                gamedayLayoutConfig={gamedayLayoutConfig}
                onGamedayLayoutConfigSaved={setGamedayLayoutConfig}
                gamesConfig={gamesConfig}
                onGamesConfigSaved={setGamesConfig}
                fantasyTab={fantasyTab}
                handleFantasyTabChange={handleFantasyTabChange}
                injuriesData={injuriesData}
                seasonMode={seasonMode}
                setSeasonMode={setSeasonMode}
                settings={settings}
                setSettings={setSettings}
                showHeroicBadges={showHeroicBadges}
                setShowHeroicBadges={setShowHeroicBadges}
                inspectorDefaultKpis={inspectorDefaultKpis}
                setInspectorDefaultKpis={setInspectorDefaultKpis}
                setGamedayRefreshCounter={setGamedayRefreshCounter}
                handleOpenBreakoutAxis={handleOpenBreakoutAxis}
                handleInspectEntity={handleInspectEntity}
                handleLockAdminSession={handleLockAdminSession}
              />
            ) : activeSection === 'games' ? (
              <GamesHubView
                players={players}
                teams={teams}
                scoreboard={scoreboard}
                injuriesData={injuriesData}
                gamesConfig={gamesConfig}
                onInspectPlayer={(id) => handleInspectEntity('player', id)}
              />
            ) : activeSection === 'gameday' ? (
              <GameDayAnalyzerView
                players={players}
                teams={teams}
                streaks={streaks}
                scoreboard={scoreboard}
                experienceMode={experienceMode}
                watchlistIds={watchlistIds}
                onToggleWatchlist={handleToggleWatchlist}
                onInspectEntity={handleInspectEntity}
                externalRefreshCounter={gamedayRefreshCounter}
                selectedDateParam={gamedayDateParam}
                onChangeDateParam={handleGamedayDateChange}
                selectedReportEventIdProp={gamedayReportId}
                onChangeReportEventId={handleGamedayReportChange}
                injuriesData={injuriesData}
                layoutConfig={gamedayLayoutConfig}
                onRecordRecentGame={handleRecordRecentGame}
                onOpenLinealTitlesHub={() => {
                  setPreselectStandingsNav({
                    tab: 'lineal_titles',
                    focusTeamAbbr: null,
                    nonce: Date.now(),
                  });
                  handleNavigateSection('standings');
                }}
                shortcutsBlocked={
                  commandPaletteOpen || shortcutsHelpOpen || isInspectorOpen
                }
              />
            ) : activeSection === 'my_nba' ? (
              <MyNbaHubView
                teams={teams}
                players={players}
                scoreboard={scoreboard}
                injuriesData={injuriesData}
                streaks={streaks}
                anomalies={anomalies}
                seasonLabel={
                  selectedSeasonTokens.length === 1
                    ? selectedSeasonTokens[0] === '2027'
                      ? '2026-27'
                      : selectedSeasonTokens[0] === '2026'
                        ? '2025-26'
                        : selectedSeasonTokens[0] === '2025'
                          ? '2024-25'
                          : '2023-24'
                    : 'Multi-Temp.'
                }
                experienceMode={experienceMode}
                watchlistIds={watchlistIds}
                onToggleWatchlist={handleToggleWatchlist}
                onInspectEntity={handleInspectEntity}
                onOpenGamedayDate={handleOpenGamedayDate}
              />
            ) : activeSection === 'standings' ? (
              <StandingsPlayoffsHubView
                teams={teams}
                players={players}
                seasonLabel={
                  selectedSeasonTokens.length === 1
                    ? selectedSeasonTokens[0] === '2027'
                      ? '2026-27'
                      : selectedSeasonTokens[0] === '2026'
                        ? '2025-26'
                        : selectedSeasonTokens[0] === '2025'
                          ? '2024-25'
                          : '2023-24'
                    : 'Multi-Temp.'
                }
                experienceMode={experienceMode}
                watchlistIds={watchlistIds}
                onToggleWatchlist={handleToggleWatchlist}
                onInspectEntity={handleInspectEntity}
                initialStandingsNav={preselectStandingsNav}
                tradeScenario={activeTradePlayoffsScenario}
                onReturnToTradeMachine={() => {
                  setPreselectContractTarget({
                    mode: 'trademachine',
                    teamAbbr: '',
                    preserveDraft: true,
                  });
                  handleNavigateSection('contracts');
                }}
                onClearTradeScenario={() => setActiveTradePlayoffsScenario(null)}
              />
            ) : activeSection === 'news' ? (
              <NewsHubView
                data={newsData}
                loading={newsLoading && !newsData}
                error={newsError}
                teams={teams}
                watchlistIds={watchlistIds}
                newsHubConfig={newsHubConfig}
                onRefresh={() => void fetchNewsHub(true)}
                onSelectNewsItem={setSelectedNewsItem}
                onInspectEntity={handleInspectEntity}
              />
            ) : activeSection === 'injuries' ? (
              <InjuriesRotationView
                injuriesData={injuriesData}
                loading={injuriesLoading && !injuriesData}
                errorMsg={injuriesError}
                watchlistIds={watchlistIds}
                onlyWatchlist={onlyWatchlist}
                onToggleWatchlist={handleToggleWatchlist}
                onInspectEntity={handleInspectEntity}
                onNavigateSection={handleNavigateSection}
                onRefresh={() => void fetchInjuriesReport(true)}
              />
            ) : activeSection === 'contracts' ? (
              <ContractsHubView
                contractsData={contractsData}
                futurePicksData={futurePicksData}
                players={players}
                teams={teams}
                watchlistIds={watchlistIds}
                loading={contractsLoading && !contractsData}
                errorMsg={contractsError}
                preselectTradeTeamAbbr={preselectTradeTeamAbbr}
                onClearPreselectTradeTeam={() => setPreselectTradeTeamAbbr(null)}
                preselectContractTarget={preselectContractTarget}
                onClearPreselectContractTarget={() => setPreselectContractTarget(null)}
                onInspectEntity={handleInspectEntity}
                onNavigateSection={handleNavigateSection}
                onSimulateTradeInPlayoffs={(scenario) => {
                  setActiveTradePlayoffsScenario(scenario);
                  setPreselectStandingsNav({
                    tab: 'playoffs',
                    nonce: Date.now(),
                  });
                  handleNavigateSection('standings');
                }}
                onRefresh={() => void fetchContractsReport(true)}
              />
            ) : activeSection === 'draft' ? (
              <DraftHubView
                draftData={draftData}
                loading={draftLoading && !draftData}
                errorMsg={draftError}
                futurePicksData={futurePicksData}
                futurePicksLoading={futurePicksLoading && !futurePicksData}
                futurePicksError={futurePicksError}
                preselectDraftTarget={preselectDraftTarget}
                onClearPreselectDraftTarget={() => setPreselectDraftTarget(null)}
                onInspectEntity={handleInspectEntity}
                onRefresh={() => void fetchDraftHistory(true)}
                onRefreshFuturePicks={() => void fetchFutureDraftPicks(true)}
                onOpenTradeMachine={(teamAbbr) => {
                  setPreselectTradeTeamAbbr(teamAbbr);
                  handleNavigateSection('contracts');
                }}
              />
            ) : activeSection === 'awards' ? (
              <SeasonAwardsView
                data={awardsByScope[awardsSeasonScope]}
                loading={awardsLoading && !awardsByScope[awardsSeasonScope]}
                errorMsg={awardsError}
                players={players}
                teams={teams}
                seasonScope={awardsSeasonScope}
                onChangeSeasonScope={setAwardsSeasonScope}
                activeCategory={awardCategory}
                onChangeCategory={handleAwardCategoryChange}
                experienceMode={experienceMode}
                watchlistIds={watchlistIds}
                onlyWatchlist={onlyWatchlist}
                onToggleOnlyWatchlist={() => setOnlyWatchlist((prev) => !prev)}
                onToggleWatchlist={handleToggleWatchlist}
                onInspectEntity={handleInspectEntity}
                onRetry={() => void fetchAwards(awardsSeasonScope, false)}
              />
            ) : activeSection === 'milestones' ? (
              <SeasonMilestonesView
                data={milestonesData}
                loading={milestonesLoading && !milestonesData}
                errorMsg={milestonesError}
                players={players}
                teams={teams}
                seasonToken={selectedSeasonTokens[0] || '2027'}
                experienceMode={experienceMode}
                watchlistIds={watchlistIds}
                onlyWatchlist={onlyWatchlist}
                onToggleOnlyWatchlist={() => setOnlyWatchlist((prev) => !prev)}
                onToggleWatchlist={handleToggleWatchlist}
                injuriesData={injuriesData}
                allPlayersLoaded={allPlayersLoaded}
                loadingAllPlayers={loadingAllPlayers}
                totalLeaguePlayersAvailable={totalLeaguePlayersAvailable}
                onLoadAllPlayers={handleLoadAllPlayers}
                requestedTab={requestedMilestonesTab}
                onConsumeRequestedTab={() => setRequestedMilestonesTab(null)}
                onSwitchToAdvanced={() => handleChangeExperienceMode('advanced')}
                onRetry={() => void fetchMilestones(false)}
                onInspectEntity={handleInspectEntity}
                onOpenInDuel={handleOpenInDuel}
                onOpenTradeMachine={handleOpenPlayerTradeMachine}
                careerPaceConfig={careerPaceConfig}
              />
            ) : activeSection === 'heroic' ? (
              <HeroicShotsView
                players={players}
                teams={teams}
                experienceMode={experienceMode}
                watchlistIds={watchlistIds}
                onlyWatchlist={onlyWatchlist}
                onToggleOnlyWatchlist={() => setOnlyWatchlist((prev) => !prev)}
                onToggleWatchlist={handleToggleWatchlist}
                onInspectEntity={handleInspectEntity}
                onOpenGamedayDate={handleOpenGamedayDate}
                refreshCounter={heroicRefreshCounter}
              />
            ) : loading ? (
              <SectionViewSkeleton />
            ) : (
              <>
                {activeSection === 'home' && (
                  <GuidedHomeView
                    players={players}
                    teams={teams}
                    anomalies={anomalies}
                    trendBreakouts={trendBreakouts}
                    streaks={streaks}
                    benchmarks={benchmarks}
                    windowSize={settings.windowSize}
                    minMinutes={settings.minMinutes}
                    onChangeWindowSize={handleChangeWindowSize}
                    onOpenBreakoutAxis={handleOpenBreakoutAxis}
                    experienceMode={experienceMode}
                    watchlistIds={watchlistIds}
                    onlyWatchlist={onlyWatchlist}
                    onToggleWatchlist={handleToggleWatchlist}
                    onInspectEntity={handleInspectEntity}
                    onOpenInDuel={handleOpenInDuel}
                    onOpenTradeMachine={handleOpenPlayerTradeMachine}
                    onNavigateSection={handleNavigateSection}
                    injuriesData={injuriesData}
                    newsData={newsData}
                    newsLoading={newsLoading && !newsData}
                    onSelectNewsItem={setSelectedNewsItem}
                    dailySummaryConfig={dailySummaryConfig}
                    newsHubConfig={newsHubConfig}
                    formIndexConfig={formIndexConfig}
                    seasonAwardsData={awardsByScope[homeAwardsScope]}
                    onOpenMvpAwards={() => {
                      setAwardsSeasonScope(homeAwardsScope);
                      handleNavigateAwardFromPalette('mvp');
                    }}
                  />
                )}

                {activeSection === 'anomalies' && (
                  <AnomalyRadarView
                    signals={anomalies}
                    trendBreakouts={trendBreakouts}
                    streaks={streaks}
                    players={players}
                    teams={teams}
                    benchmarks={benchmarks}
                    experienceMode={experienceMode}
                    watchlistIds={watchlistIds}
                    onlyWatchlist={onlyWatchlist}
                    onToggleWatchlist={handleToggleWatchlist}
                    onInspectEntity={handleInspectEntity}
                    onOpenInDuel={handleOpenInDuel}
                    onOpenTradeMachine={handleOpenPlayerTradeMachine}
                    onResetThresholds={() => {
                      setSettings(DEFAULT_THRESHOLDS);
                      setOnlyWatchlist(false);
                    }}
                    windowSize={settings.windowSize}
                    minMinutes={settings.minMinutes}
                    onChangeWindowSize={handleChangeWindowSize}
                    initialBreakoutAxis={requestedBreakoutAxis}
                    onConsumeInitialAxis={() => setRequestedBreakoutAxis('all')}
                    onNavigateStreaks={() => handleNavigateSection('streaks')}
                    injuriesData={injuriesData}
                    formIndexConfig={formIndexConfig}
                  />
                )}

                {activeSection === 'scatter' && (
                  <ScatterAnalyticsView
                    players={players}
                    teams={teams}
                    currentSeasonTeams={seasonReferenceSlices.teams2027}
                    currentSeasonPlayers={seasonReferenceSlices.players2027}
                    seasonToken={selectedSeasonTokens[0] || '2027'}
                    benchmarks={benchmarks}
                    experienceMode={experienceMode}
                    watchlistIds={watchlistIds}
                    onToggleWatchlist={handleToggleWatchlist}
                    onInspectEntity={handleInspectEntity}
                    windowSize={settings.windowSize}
                    initialZeroCostNav={preselectZeroCostNav}
                    initialMythNav={preselectMythNav}
                  />
                )}

                {activeSection === 'streaks' && (
                  <StreaksConsistencyView
                    players={players}
                    teams={teams}
                    players2027={seasonReferenceSlices.players2027}
                    players2026={seasonReferenceSlices.players2026}
                    streaks={streaks}
                    consistencyRows={consistencyRows}
                    trendBreakouts={trendBreakouts}
                    windowSize={settings.windowSize}
                    onChangeWindowSize={handleChangeWindowSize}
                    experienceMode={experienceMode}
                    watchlistIds={watchlistIds}
                    onlyWatchlist={onlyWatchlist}
                    onToggleWatchlist={handleToggleWatchlist}
                    onInspectEntity={handleInspectEntity}
                    minStreakGames={autoStreaksConfig.minStreakGames}
                    allPlayersLoaded={allPlayersLoaded}
                    loadingAllPlayers={loadingAllPlayers}
                    totalLeaguePlayersAvailable={totalLeaguePlayersAvailable}
                    onLoadAllPlayers={handleLoadAllPlayers}
                  />
                )}

                {activeSection === 'duel' && (
                  <HeadToHeadBattleView
                    players={players}
                    teams={teams}
                    experienceMode={experienceMode}
                    benchmarks={benchmarks}
                    seasonMode={seasonMode}
                    onChangeSeasonMode={setSeasonMode}
                    windowSize={settings.windowSize}
                    onChangeWindowSize={(w) =>
                      setSettings((prev) => ({ ...prev, windowSize: w }))
                    }
                    watchlistIds={watchlistIds}
                    onToggleWatchlist={handleToggleWatchlist}
                    onInspectEntity={handleInspectEntity}
                    onAddExternalPlayer={handleAddPlayerForComparator}
                    onSwitchToAdvanced={() => handleChangeExperienceMode('advanced')}
                    initialPlayerAId={duelTarget.playerAId}
                    initialPlayerBId={duelTarget.playerBId}
                    onPairChange={handleDuelPairChange}
                    allPlayersLoaded={allPlayersLoaded}
                    loadingAllPlayers={loadingAllPlayers}
                    totalLeaguePlayersAvailable={totalLeaguePlayersAvailable}
                    onLoadAllPlayers={handleLoadAllPlayers}
                  />
                )}

                {activeSection === 'comparator' && (
                  <RangeComparatorView
                    players={players}
                    teams={teams}
                    experienceMode={experienceMode}
                    benchmarks={benchmarks}
                    onSwitchToAdvanced={() => handleChangeExperienceMode('advanced')}
                    initialEntityType={comparatorTarget.type}
                    initialEntityId={comparatorTarget.id}
                    onSelectionChange={handleComparatorSelectionChange}
                    onInspectEntity={handleInspectEntity}
                    onAddExternalPlayer={handleAddPlayerForComparator}
                  />
                )}

                {activeSection === 'teams' && (
                  <TeamsExplorerView
                    teams={teams}
                    players={players}
                    experienceMode={experienceMode}
                    benchmarks={benchmarks}
                    seasonToken={selectedSeasonTokens[0] || '2027'}
                    onSwitchToAdvanced={() => handleChangeExperienceMode('advanced')}
                    windowSize={settings.windowSize}
                    watchlistIds={watchlistIds}
                    onlyWatchlist={onlyWatchlist}
                    onToggleWatchlist={handleToggleWatchlist}
                    onInspectEntity={handleInspectEntity}
                    showHeroicBadges={showHeroicBadges}
                    injuriesData={injuriesData}
                  />
                )}

                {activeSection === 'players' && (
                  <PlayersExplorerView
                    players={players}
                    teams={teams}
                    experienceMode={experienceMode}
                    benchmarks={benchmarks}
                    seasonToken={selectedSeasonTokens[0] || '2027'}
                    onSwitchToAdvanced={() => handleChangeExperienceMode('advanced')}
                    totalLeaguePlayersAvailable={totalLeaguePlayersAvailable}
                    allPlayersLoaded={allPlayersLoaded}
                    loadingAllPlayers={loadingAllPlayers}
                    onLoadAllPlayers={handleLoadAllPlayers}
                    windowSize={settings.windowSize}
                    formConfig={formIndexConfig}
                    watchlistIds={watchlistIds}
                    onlyWatchlist={onlyWatchlist}
                    onToggleWatchlist={handleToggleWatchlist}
                    onInspectEntity={handleInspectEntity}
                    onOpenInDuel={handleOpenInDuel}
                    onOpenTradeMachine={handleOpenPlayerTradeMachine}
                    onAddExternalPlayer={handleAddExternalPlayer}
                    addingPlayerId={addingPlayerId}
                    showHeroicBadges={showHeroicBadges}
                    injuriesData={injuriesData}
                    careerPaceConfig={careerPaceConfig}
                  />
                )}

                {activeSection === 'lineups' && (
                  <LineupsExplorerView
                    teams={teams}
                    players={players}
                    seasonToken={selectedSeasonTokens[0] || '2027'}
                    experienceMode={experienceMode}
                    watchlistIds={watchlistIds}
                    onlyWatchlist={onlyWatchlist}
                    onToggleOnlyWatchlist={() => setOnlyWatchlist((prev) => !prev)}
                    onToggleWatchlist={handleToggleWatchlist}
                    onInspectEntity={handleInspectEntity}
                    injuriesData={injuriesData}
                    allPlayersLoaded={allPlayersLoaded}
                    loadingAllPlayers={loadingAllPlayers}
                    totalLeaguePlayersAvailable={totalLeaguePlayersAvailable}
                    onLoadAllPlayers={handleLoadAllPlayers}
                    requestedTab={requestedLineupsTab}
                    onConsumeRequestedTab={() => setRequestedLineupsTab(null)}
                    requestedLabTeamId={requestedLabTeamId}
                    onConsumeRequestedLabTeamId={() => setRequestedLabTeamId(null)}
                  />
                )}
              </>
            )}
          </Suspense>
          </SectionErrorBoundary>
          </SmoothUpdateRegion>

          {/* Discreet Workspace Page Footer (accessible on mobile & desktop) */}
          <footer className="pt-4 mt-6 border-t border-[#1E293B]/70 flex items-center justify-between text-xs text-slate-500">
            <span>RadarNBA · Analítica y Scouting</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShortcutsHelpOpen(true)}
                className="min-h-[40px] px-2.5 inline-flex items-center gap-1.5 text-slate-500 hover:text-orange-400 active:text-orange-300 font-mono text-xs transition-colors"
                title="Guía de atajos de teclado (?)"
              >
                <span className="px-1.5 py-0.5 rounded bg-[#1E293B]/80 border border-slate-700/70 text-[10px] font-bold text-slate-400">
                  ?
                </span>
                <span className="hidden sm:inline">Atajos</span>
              </button>
              <button
                type="button"
                onClick={() => handleNavigateSection('fantasy_espn')}
                className="min-h-[40px] px-2.5 -mr-2 inline-flex items-center gap-1.5 text-slate-500 hover:text-orange-400 active:text-orange-300 font-mono text-xs transition-colors"
                title="Zona Privada Admin"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Admin</span>
              </button>
            </div>
          </footer>
        </main>
      </div>

      <AppMobileBottomBar
        activeSection={activeSection}
        mobileMenuOpen={mobileMenuOpen}
        watchlistCount={watchlistIds.size}
        setMobileMenuOpen={setMobileMenuOpen}
        handleNavigateSection={handleNavigateSection}
      />

      {/* Unified Side Inspector Drawer / Mobile Bottom Sheet (lazy-loaded on demand) */}
      {isInspectorOpen && (
        <SectionErrorBoundary
          variant="drawer"
          sectionLabel="la Ficha Inspectora"
          resetKey={`${inspected.type}:${inspected.id}`}
          onClose={handleCloseInspector}
        >
          <Suspense
            fallback={
              <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-end">
                <div className="w-full max-w-2xl h-full bg-[#0F172A] border-l border-[#1E293B] p-6 flex items-center justify-center gap-2.5 text-xs font-medium text-slate-300">
                  <RefreshCw className="w-4 h-4 text-orange-400 animate-spin shrink-0" />
                  <span>Cargando ficha completa...</span>
                </div>
              </div>
            }
          >
            <EntityInspectorDrawer
              entityType={inspected.type}
              entityId={inspected.id}
              players={players}
              teams={teams}
              experienceMode={experienceMode}
              benchmarks={benchmarks}
              onSwitchToAdvanced={() => handleChangeExperienceMode('advanced')}
              windowSize={settings.windowSize}
              defaultPlayerMatchWindow={settings.defaultPlayerMatchWindow}
              watchlistIds={watchlistIds}
              onToggleWatchlist={handleToggleWatchlist}
              onClose={handleCloseInspector}
              onOpenInComparator={handleOpenInComparator}
              onSelectRosterPlayer={handleAddExternalPlayer}
              showHeroicBadges={showHeroicBadges}
              defaultPlayerKpiKeys={inspectorDefaultKpis.playerDefaultKpiKeys}
              defaultTeamKpiKeys={inspectorDefaultKpis.teamDefaultKpiKeys}
              injuriesData={injuriesData}
              contractsData={contractsData}
              draftData={draftData}
              contractsLoading={contractsLoading}
              draftLoading={draftLoading}
              contractsError={contractsError}
              draftError={draftError}
              onEnsureContractsLoaded={() => void fetchContractsReport(false)}
              onEnsureDraftLoaded={() => void fetchDraftHistory(false)}
              onOpenTradeMachine={handleOpenPlayerTradeMachine}
              onOpenInDuel={handleOpenInDuel}
              onOpenTeamCapSheet={(teamAbbr) => {
                setPreselectContractTarget({
                  mode: 'sheets',
                  teamAbbr,
                  capSheetSubMode: 'current',
                });
                handleCloseInspector();
                handleNavigateSection('contracts');
              }}
              onOpenTeamMultiYearCapSheet={(teamAbbr) => {
                setPreselectContractTarget({
                  mode: 'sheets',
                  teamAbbr,
                  capSheetSubMode: 'multiyear',
                });
                handleCloseInspector();
                handleNavigateSection('contracts');
              }}
              onOpenTeamTradeExceptions={(teamAbbr) => {
                setPreselectContractTarget({
                  mode: 'tpe',
                  teamAbbr,
                });
                handleCloseInspector();
                handleNavigateSection('contracts');
              }}
              onUseTpeInTradeMachine={(tpe) => {
                setPreselectContractTarget({
                  mode: 'trademachine',
                  teamAbbr: tpe.teamAbbr,
                  tpeId: tpe.id,
                });
                handleCloseInspector();
                handleNavigateSection('contracts');
              }}
              onOpenDraftClass={(year) => {
                setPreselectDraftTarget({ year, tab: 'class' });
                handleCloseInspector();
                handleNavigateSection('draft');
              }}
              onOpenLineupLab={handleOpenLineupLab}
              onOpenZeroCostHub={(scope, metricId) => {
                setPreselectZeroCostNav({ scope, metricId, nonce: Date.now() });
                handleCloseInspector();
                handleNavigateSection('scatter');
              }}
              onOpenSosFatigueHub={(teamAbbr) => {
                setPreselectStandingsNav({
                  tab: 'sos_fatigue',
                  focusTeamAbbr: teamAbbr,
                  nonce: Date.now(),
                });
                handleCloseInspector();
                handleNavigateSection('standings');
              }}
              onOpenMythsHub={(entityType, entityId, teamAbbr) => {
                setPreselectMythNav({
                  entityType,
                  entityId,
                  teamAbbr,
                  nonce: Date.now(),
                });
                handleCloseInspector();
                handleNavigateSection('scatter');
              }}
              careerPaceConfig={careerPaceConfig}
              shortcutsBlocked={commandPaletteOpen || shortcutsHelpOpen}
            />
          </Suspense>
        </SectionErrorBoundary>
      )}

      {/* Global Command Palette (Ctrl+K / Cmd+K) */}
      {commandPaletteOpen && (
        <SectionErrorBoundary
          variant="modal"
          sectionLabel="el Buscador Rápido"
          resetKey={commandPaletteOpen ? 'open' : 'closed'}
          onClose={() => setCommandPaletteOpen(false)}
        >
          <Suspense fallback={null}>
            <GlobalCommandPalette
              open={commandPaletteOpen}
              onClose={() => setCommandPaletteOpen(false)}
              players={players}
              teams={teams}
              watchlistIds={watchlistIds}
              activeSection={activeSection}
              experienceMode={experienceMode}
              recentHistory={recentHistory}
              onClearRecentHistory={handleClearRecentHistory}
              onOpenRecentGame={handleOpenRecentGame}
              onNavigateSection={handleNavigateSection}
              onNavigateAward={handleNavigateAwardFromPalette}
              onNavigateTop10={handleNavigateTop10FromPalette}
              onNavigateCareerPace={handleNavigateCareerPaceFromPalette}
              onNavigateIdealLineups={handleNavigateIdealLineupsFromPalette}
              onNavigateLineupLab={handleOpenLineupLab}
              onNavigateWhatIfLineups={() => {
                setRequestedLineupsTab('whatif');
                handleNavigateSection('lineups');
              }}
              onNavigateTradeExceptions={() => {
                setPreselectContractTarget({
                  mode: 'tpe',
                  teamAbbr: '',
                });
                if (!contractsData) {
                  void fetchContractsReport(false);
                }
                handleNavigateSection('contracts');
              }}
              onNavigateSosFatigue={() => {
                setPreselectStandingsNav({
                  tab: 'sos_fatigue',
                  focusTeamAbbr: null,
                  nonce: Date.now(),
                });
                handleNavigateSection('standings');
              }}
              onNavigateLinealTitles={() => {
                setPreselectStandingsNav({
                  tab: 'lineal_titles',
                  focusTeamAbbr: null,
                  nonce: Date.now(),
                });
                handleNavigateSection('standings');
              }}
              onNavigateMyths={() => {
                setPreselectMythNav({
                  entityType: 'team',
                  entityId: '',
                  nonce: Date.now(),
                });
                handleNavigateSection('scatter');
              }}
              onToggleExperienceMode={() =>
                handleChangeExperienceMode(
                  experienceMode === 'simple' ? 'advanced' : 'simple'
                )
              }
              onInspectEntity={handleInspectEntity}
              onOpenInComparator={handleOpenInComparator}
              onOpenInDuel={handleOpenInDuel}
              onOpenTradeMachine={handleOpenPlayerTradeMachine}
              onOpenShortcutsHelp={() => setShortcutsHelpOpen(true)}
              onImportExternalPlayer={handleAddPlayerForComparator}
            />
          </Suspense>
        </SectionErrorBoundary>
      )}

      {/* News Reading Slide-Over Drawer (Central de Noticias + Portada) */}
      {selectedNewsItem && (
        <SectionErrorBoundary
          variant="modal"
          sectionLabel="el Lector de Noticias"
          resetKey={selectedNewsItem.id}
          onClose={() => setSelectedNewsItem(null)}
        >
          <Suspense fallback={null}>
            <NewsReadingDrawer
              item={selectedNewsItem}
              players={players}
              teams={teams}
              onClose={() => setSelectedNewsItem(null)}
              onInspectEntity={(type, id) => {
                setSelectedNewsItem(null);
                handleInspectEntity(type, id);
              }}
              onNavigateSection={handleNavigateSection}
              onOpenTransactionsHub={() => {
                const targetTeam = selectedNewsItem.teamAbbrs[0] || '';
                setPreselectContractTarget({
                  mode: 'transactions',
                  teamAbbr: targetTeam,
                });
                handleNavigateSection('contracts');
              }}
              onOpenGamedayDate={handleOpenGamedayDate}
              onItemSummarized={(itemId, patch) => {
                setSelectedNewsItem((prev) =>
                  prev && prev.id === itemId ? { ...prev, ...patch } : prev
                );
                setNewsData((prev) =>
                  prev
                    ? {
                        ...prev,
                        items: prev.items.map((it) =>
                          it.id === itemId ? { ...it, ...patch } : it
                        ),
                      }
                    : prev
                );
              }}
            />
          </Suspense>
        </SectionErrorBoundary>
      )}

      {/* Keyboard Shortcuts Guide Modal (?) & Floating G-Chord HUD */}
      <KeyboardShortcutsModal
        open={shortcutsHelpOpen}
        onClose={() => setShortcutsHelpOpen(false)}
      />
      <BrowserNotificationsModal
        open={browserNotifsModalOpen}
        onClose={() => setBrowserNotifsModalOpen(false)}
        supported={browserNotifs.supported}
        isIOSNonStandalone={browserNotifs.isIOSNonStandalone}
        permission={browserNotifs.permission}
        prefs={browserNotifs.prefs}
        isActive={browserNotifs.isActive}
        gamesEnabled={gamesConfig.enabled}
        watchlistCount={watchlistIds.size}
        history={browserNotifs.history}
        onUpdatePrefs={browserNotifs.updatePrefs}
        onRequestPermissionAndEnable={browserNotifs.requestPermissionAndEnable}
        onSendTest={browserNotifs.sendTestNotification}
        onCheckNow={browserNotifs.checkNow}
        onClearHistory={browserNotifs.clearHistory}
        onNavigateTarget={handleNavigateBrowserNotificationTarget}
      />
      <UserAccountModal
        currentPreferences={currentCloudPreferences}
        watchlistCount={watchlistIds.size}
      />
      <KeyboardChordToast visible={chordPending} />
      <OfflineIndicator />
      </div>
      </HoverPreviewProvider>
      </SidebarMenuConfigProvider>
    </ExperienceMetricsProvider>
  );
}
