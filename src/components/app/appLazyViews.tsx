import {
  lazy,
  useMemo,
  useRef,
  type ComponentType,
  type LazyExoticComponent,
} from "react";
import type {
  ActiveSection,
  AnomalySignal,
  ConsistencyEntry,
  ExperienceMode,
  PlayerSummary,
  SeasonMode,
  StreakEntry,
  TeamSummary,
  ThresholdSettings,
  TrendBreakoutAlert,
} from "../../types/nba";
import { computeLeagueBenchmarks } from "../../utils/humanize";

export type { AdminZoneSection } from "../../utils/adminMenuConfig";

export type PreloadableLazyComponent<T extends ComponentType<any>> =
  LazyExoticComponent<T> & {
    preload: () => Promise<{ default: T } | null>;
  };

export function lazyWithPreload<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): PreloadableLazyComponent<T> {
  let cachedPromise: Promise<{ default: T }> | null = null;
  const retryDelaysMs = [400, 1100];

  const loadWithRetries = async (): Promise<{ default: T }> => {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
      try {
        return await factory();
      } catch (err) {
        lastErr = err;
        if (attempt < retryDelaysMs.length) {
          await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
        }
      }
    }
    throw lastErr;
  };

  const load = () => {
    if (!cachedPromise) {
      cachedPromise = loadWithRetries().catch((err) => {
        cachedPromise = null;
        throw err;
      });
    }
    return cachedPromise;
  };

  const LazyComp = lazy(load) as PreloadableLazyComponent<T>;
  // Speculative preloading (e.g. sidebar hover) must never emit unhandled promise rejections
  LazyComp.preload = () => load().catch(() => null);
  return LazyComp;
}

export const NewsHubView = lazyWithPreload(() =>
  import('../news/NewsHubView').then((m) => ({
    default: m.NewsHubView,
  }))
);
export const NewsReadingDrawer = lazyWithPreload(() =>
  import('../news/NewsReadingDrawer').then((m) => ({
    default: m.NewsReadingDrawer,
  }))
);
export const GameDayAnalyzerView = lazyWithPreload(() =>
  import('../GameDayAnalyzerView').then((m) => ({
    default: m.GameDayAnalyzerView,
  }))
);
export const StandingsPlayoffsHubView = lazyWithPreload(() =>
  import('../standings/StandingsPlayoffsHubView').then((m) => ({
    default: m.StandingsPlayoffsHubView,
  }))
);
export const InjuriesRotationView = lazyWithPreload(() =>
  import('../InjuriesRotationView').then((m) => ({
    default: m.InjuriesRotationView,
  }))
);
export const ContractsHubView = lazyWithPreload(() =>
  import('../ContractsHubView').then((m) => ({
    default: m.ContractsHubView,
  }))
);
export const DraftHubView = lazyWithPreload(() =>
  import('../DraftHubView').then((m) => ({
    default: m.DraftHubView,
  }))
);
export const AnomalyRadarView = lazyWithPreload(() =>
  import('../AnomalyRadarView').then((m) => ({
    default: m.AnomalyRadarView,
  }))
);
export const StreaksConsistencyView = lazyWithPreload(() =>
  import('../StreaksConsistencyView').then((m) => ({
    default: m.StreaksConsistencyView,
  }))
);
export const HeadToHeadBattleView = lazyWithPreload(() =>
  import('../HeadToHeadBattleView').then((m) => ({
    default: m.HeadToHeadBattleView,
  }))
);
export const RangeComparatorView = lazyWithPreload(() =>
  import('../RangeComparatorView').then((m) => ({
    default: m.RangeComparatorView,
  }))
);
export const TeamsExplorerView = lazyWithPreload(() =>
  import('../TeamsExplorerView').then((m) => ({
    default: m.TeamsExplorerView,
  }))
);
export const PlayersExplorerView = lazyWithPreload(() =>
  import('../PlayersExplorerView').then((m) => ({
    default: m.PlayersExplorerView,
  }))
);
export const LineupsExplorerView = lazyWithPreload(() =>
  import('../LineupsExplorerView').then((m) => ({
    default: m.LineupsExplorerView,
  }))
);
export const SeasonMilestonesView = lazyWithPreload(() =>
  import('../SeasonMilestonesView').then((m) => ({
    default: m.SeasonMilestonesView,
  }))
);
export const HeroicShotsView = lazyWithPreload(() =>
  import('../HeroicShotsView').then((m) => ({
    default: m.HeroicShotsView,
  }))
);
export const SeasonAwardsView = lazyWithPreload(() =>
  import('../SeasonAwardsView').then((m) => ({
    default: m.SeasonAwardsView,
  }))
);
export const GlossaryView = lazyWithPreload(() =>
  import('../GlossaryView').then((m) => ({
    default: m.GlossaryView,
  }))
);
export const ScatterAnalyticsView = lazyWithPreload(() =>
  import('../ScatterAnalyticsView').then((m) => ({
    default: m.ScatterAnalyticsView,
  }))
);
export const FantasyEspnAssistantView = lazyWithPreload(() =>
  import('../FantasyEspnAssistantView').then((m) => ({
    default: m.FantasyEspnAssistantView,
  }))
);
export const GamesHubView = lazyWithPreload(() =>
  import('../games/GamesHubView').then((m) => ({
    default: m.GamesHubView,
  }))
);
export const MyNbaHubView = lazyWithPreload(() =>
  import('../mynba/MyNbaHubView').then((m) => ({
    default: m.MyNbaHubView,
  }))
);
export const AppAdminWorkspace = lazyWithPreload(() =>
  import('./AppAdminWorkspace').then((m) => ({
    default: m.AppAdminWorkspace,
  }))
);
export const AdminSecurityConfigPanel = lazyWithPreload(() =>
  import('../AdminSecurityConfigPanel').then((m) => ({
    default: m.AdminSecurityConfigPanel,
  }))
);
export const AdminGamedayThresholdsPanel = lazyWithPreload(() =>
  import('../AdminGamedayThresholdsPanel').then((m) => ({
    default: m.AdminGamedayThresholdsPanel,
  }))
);
export const AdminMilestoneNotificationsPanel = lazyWithPreload(() =>
  import('../AdminMilestoneNotificationsPanel').then((m) => ({
    default: m.AdminMilestoneNotificationsPanel,
  }))
);
export const AdminEditorialConfigPanel = lazyWithPreload(() =>
  import('../AdminEditorialConfigPanel').then((m) => ({
    default: m.AdminEditorialConfigPanel,
  }))
);
export const AdminArchivePanel = lazyWithPreload(() =>
  import('../AdminArchivePanel').then((m) => ({
    default: m.AdminArchivePanel,
  }))
);
export const AdminStreaksConfigPanel = lazyWithPreload(() =>
  import('../AdminStreaksConfigPanel').then((m) => ({
    default: m.AdminStreaksConfigPanel,
  }))
);
export const AdminExperienceMetricsPanel = lazyWithPreload(() =>
  import('../AdminExperienceMetricsPanel').then((m) => ({
    default: m.AdminExperienceMetricsPanel,
  }))
);
export const AdminDataSourcesPanel = lazyWithPreload(() =>
  import('../AdminDataSourcesPanel').then((m) => ({
    default: m.AdminDataSourcesPanel,
  }))
);
export const AdminSidebarMenuPanel = lazyWithPreload(() =>
  import('../AdminSidebarMenuPanel').then((m) => ({
    default: m.AdminSidebarMenuPanel,
  }))
);
export const AdminDailySummaryPanel = lazyWithPreload(() =>
  import('../AdminDailySummaryPanel').then((m) => ({
    default: m.AdminDailySummaryPanel,
  }))
);
export const AdminNewsHubPanel = lazyWithPreload(() =>
  import('../AdminNewsHubPanel').then((m) => ({
    default: m.AdminNewsHubPanel,
  }))
);
export const AdminFormIndexPanel = lazyWithPreload(() =>
  import('../AdminFormIndexPanel').then((m) => ({
    default: m.AdminFormIndexPanel,
  }))
);
export const AdminCareerPacePanel = lazyWithPreload(() =>
  import('../AdminCareerPacePanel').then((m) => ({
    default: m.AdminCareerPacePanel,
  }))
);
export const AdminGamesConfigPanel = lazyWithPreload(() =>
  import('../AdminGamesConfigPanel').then((m) => ({
    default: m.AdminGamesConfigPanel,
  }))
);
export const AdminWebAppearancePanel = lazyWithPreload(() =>
  import('../admin/AdminWebAppearancePanel').then((m) => ({
    default: m.AdminWebAppearancePanel,
  }))
);
export const AdminSpecialEventsPanel = lazyWithPreload(() =>
  import('../admin/AdminSpecialEventsPanel').then((m) => ({
    default: m.AdminSpecialEventsPanel,
  }))
);
export const AdminMetricsAndCardsHubPanel = lazyWithPreload(() =>
  import('../admin/AdminMetricsAndCardsHubPanel').then((m) => ({
    default: m.AdminMetricsAndCardsHubPanel,
  }))
);
export const EntityInspectorDrawer = lazyWithPreload(() =>
  import('../EntityInspectorDrawer').then((m) => ({
    default: m.EntityInspectorDrawer,
  }))
);
export const GlobalCommandPalette = lazyWithPreload(() =>
  import('../GlobalCommandPalette').then((m) => ({
    default: m.GlobalCommandPalette,
  }))
);

export function preloadSectionChunk(section: ActiveSection): void {
  switch (section) {
    case 'home':
      break;
    case 'news':
      void NewsHubView.preload();
      void NewsReadingDrawer.preload();
      break;
    case 'gameday':
      void GameDayAnalyzerView.preload();
      break;
    case 'standings':
      void StandingsPlayoffsHubView.preload();
      break;
    case 'injuries':
      void InjuriesRotationView.preload();
      break;
    case 'contracts':
      void ContractsHubView.preload();
      break;
    case 'draft':
      void DraftHubView.preload();
      break;
    case 'anomalies':
      void AnomalyRadarView.preload();
      break;
    case 'streaks':
      void StreaksConsistencyView.preload();
      break;
    case 'duel':
      void HeadToHeadBattleView.preload();
      break;
    case 'comparator':
      void RangeComparatorView.preload();
      break;
    case 'teams':
      void TeamsExplorerView.preload();
      break;
    case 'players':
      void PlayersExplorerView.preload();
      break;
    case 'lineups':
      void LineupsExplorerView.preload();
      break;
    case 'milestones':
      void SeasonMilestonesView.preload();
      break;
    case 'heroic':
      void HeroicShotsView.preload();
      break;
    case 'awards':
      void SeasonAwardsView.preload();
      break;
    case 'glossary':
      void GlossaryView.preload();
      break;
    case 'games':
      void GamesHubView.preload();
      break;
    case 'my_nba':
      void MyNbaHubView.preload();
      break;
    case 'fantasy_espn':
      void AppAdminWorkspace.preload();
      void FantasyEspnAssistantView.preload();
      void AdminSecurityConfigPanel.preload();
      void AdminMilestoneNotificationsPanel.preload();
      void AdminEditorialConfigPanel.preload();
      void AdminArchivePanel.preload();
      void AdminExperienceMetricsPanel.preload();
      void AdminDataSourcesPanel.preload();
      void AdminSidebarMenuPanel.preload();
      void AdminDailySummaryPanel.preload();
      void AdminNewsHubPanel.preload();
      void AdminFormIndexPanel.preload();
      void AdminCareerPacePanel.preload();
      void AdminGamesConfigPanel.preload();
      void AdminWebAppearancePanel.preload();
      void AdminSpecialEventsPanel.preload();
      void AdminMetricsAndCardsHubPanel.preload();
      break;
  }
}

export const EMPTY_STREAKS: StreakEntry[] = [];
export const EMPTY_ANOMALIES: AnomalySignal[] = [];
export const EMPTY_BREAKOUTS: TrendBreakoutAlert[] = [];
export const EMPTY_CONSISTENCY: ConsistencyEntry[] = [];
export const EMPTY_SLICE_REFS: {
  players2027?: PlayerSummary[];
  players2026?: PlayerSummary[];
  teams2027?: TeamSummary[];
  teams2026?: TeamSummary[];
} = {};
export const EMPTY_BENCHMARKS = computeLeagueBenchmarks([], []);

export function areDepsIdentical(
  prev: readonly unknown[],
  next: readonly unknown[]
): boolean {
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i++) {
    if (!Object.is(prev[i], next[i])) return false;
  }
  return true;
}

export function useOnDemandMemo<T>(
  enabled: boolean,
  emptyFallback: T,
  factory: () => T,
  deps: readonly unknown[]
): { value: T; hasComputed: boolean } {
  const cacheRef = useRef<{ deps: readonly unknown[]; value: T } | null>(null);
  return useMemo(() => {
    if (cacheRef.current && areDepsIdentical(cacheRef.current.deps, deps)) {
      return { value: cacheRef.current.value, hasComputed: true };
    }
    if (!enabled) {
      return { value: emptyFallback, hasComputed: false };
    }
    const computedValue = factory();
    cacheRef.current = { deps, value: computedValue };
    return { value: computedValue, hasComputed: true };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps]);
}

export function SectionViewSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="p-4 space-y-2 animate-pulse">
            <div className="h-3 w-28 bg-[#1E293B] rounded" />
            <div className="h-7 w-16 bg-[#1E293B] rounded" />
            <div className="h-3 w-36 bg-[#1E293B] rounded" />
          </div>
        ))}
      </div>
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden divide-y divide-[#1E293B]">
        {Array.from({ length: 9 }).map((_, idx) => (
          <div
            key={idx}
            className="h-11 px-4 flex items-center justify-between gap-4 animate-pulse"
          >
            <div className="h-3.5 w-44 bg-[#1E293B] rounded" />
            <div className="h-3.5 w-28 bg-[#1E293B] rounded" />
            <div className="h-3.5 w-16 bg-[#1E293B] rounded" />
            <div className="h-3.5 w-52 bg-[#1E293B] rounded hidden md:block" />
          </div>
        ))}
      </div>
    </div>
  );
}

export const STORAGE_THRESHOLDS_KEY = 'courtpulse_nba_thresholds_v1';
export const STORAGE_WATCHLIST_KEY = 'courtpulse_nba_watchlist_v2';
export const STORAGE_SEASON_KEY = 'courtpulse_nba_season_v1';
export const STORAGE_EXP_MODE_KEY = 'courtpulse_nba_exp_mode_v1';

export const DEFAULT_THRESHOLDS: ThresholdSettings = {
  windowSize: 5,
  defaultPlayerMatchWindow: 18,
  minZScore: 1.2,
  minPctDelta: 16,
  minMinutes: 22,
  minStreakGames: 5,
};

export function loadSavedThresholds(): ThresholdSettings {
  try {
    const raw = localStorage.getItem(STORAGE_THRESHOLDS_KEY);
    if (!raw) return DEFAULT_THRESHOLDS;
    const parsed = JSON.parse(raw) as Partial<ThresholdSettings>;
    return {
      windowSize:
        typeof parsed.windowSize === 'number' &&
        parsed.windowSize >= 1 &&
        parsed.windowSize <= 82
          ? Math.round(parsed.windowSize)
          : DEFAULT_THRESHOLDS.windowSize,
      defaultPlayerMatchWindow:
        typeof parsed.defaultPlayerMatchWindow === 'number' &&
        parsed.defaultPlayerMatchWindow >= 1 &&
        parsed.defaultPlayerMatchWindow <= 82
          ? parsed.defaultPlayerMatchWindow
          : DEFAULT_THRESHOLDS.defaultPlayerMatchWindow,
      minZScore:
        typeof parsed.minZScore === 'number'
          ? parsed.minZScore
          : DEFAULT_THRESHOLDS.minZScore,
      minPctDelta:
        typeof parsed.minPctDelta === 'number'
          ? parsed.minPctDelta
          : DEFAULT_THRESHOLDS.minPctDelta,
      minMinutes:
        typeof parsed.minMinutes === 'number'
          ? parsed.minMinutes
          : DEFAULT_THRESHOLDS.minMinutes,
      minStreakGames:
        typeof parsed.minStreakGames === 'number'
          ? parsed.minStreakGames
          : DEFAULT_THRESHOLDS.minStreakGames,
    };
  } catch {
    return DEFAULT_THRESHOLDS;
  }
}

export function loadSavedWatchlist(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_WATCHLIST_KEY);
    if (!raw) {
      // Official NBA.com IDs: Nikola Jokić, Victor Wembanyama, Luka Dončić
      return new Set(['player:203999', 'player:1641705', 'player:1629029']);
    }
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export const ALL_AVAILABLE_SEASONS = [
  {
    id: '2027',
    label: '2026-27 (Actual)',
    short: '26-27',
    hint: 'Temporada regular actual en curso 2026-27',
  },
  {
    id: '2026',
    label: '2025-26',
    short: '25-26',
    hint: 'Temporada regular 2025-26 completa (82 PJ)',
  },
  {
    id: '2025',
    label: '2024-25',
    short: '24-25',
    hint: 'Temporada regular 2024-25 completa (82 PJ)',
  },
  {
    id: '2024',
    label: '2023-24',
    short: '23-24',
    hint: 'Temporada regular 2023-24 completa (82 PJ)',
  },
] as const;

export function loadSavedSeasonMode(): SeasonMode {
  try {
    const raw = localStorage.getItem(STORAGE_SEASON_KEY);
    if (!raw) return '2027';
    const parts = raw.split(/[,+]/).map((s) => s.trim()).filter(Boolean);
    const valid = parts.every((p) => p === '2027' || p === '2026' || p === '2025' || p === '2024');
    if (valid && parts.length > 0) return raw as SeasonMode;
    return '2027';
  } catch {
    return '2027';
  }
}

export function loadSavedExperienceMode(): ExperienceMode {
  try {
    const raw = localStorage.getItem(STORAGE_EXP_MODE_KEY);
    if (raw === 'simple' || raw === 'advanced') return raw;
    return 'simple';
  } catch {
    return 'simple';
  }
}
