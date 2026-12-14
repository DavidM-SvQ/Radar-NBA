/**
 * Lightweight public configuration & alerts client (Fase 30A).
 * Separated from `adminAuthClient.ts` so the initial public bundle avoids
 * pulling 3,800+ lines of Admin-only mutation, bounds, and preview logic.
 */
import type {
  AutoStreaksConfig,
  ExperienceMetricsConfig,
  GameDayAlertsPayload,
  InspectorDefaultKpisConfig,
  MilestoneNotificationsPayload,
  WebFeatureFlags,
} from '../types/nba';
import {
  DEFAULT_AUTO_STREAKS_CONFIG,
  normalizeAutoStreaksConfig,
} from './autoStreaksConfig';
import {
  DEFAULT_EXPERIENCE_METRICS_CONFIG,
  normalizeExperienceMetricsConfig,
} from './experienceMetricsCatalog';
import {
  DEFAULT_PLAYER_NBA_KPI_KEYS,
  DEFAULT_TEAM_NBA_KPI_KEYS,
} from './inspectorKpis/defaultKpiKeys';
import {
  DEFAULT_SIDEBAR_MENU_CONFIG,
  normalizeSidebarMenuConfig,
  readLocalSidebarMenuConfig,
  writeLocalSidebarMenuConfig,
  type SidebarMenuConfig,
} from './sidebarMenuConfig';
import {
  DEFAULT_DAILY_SUMMARY_CONFIG,
  normalizeDailySummaryConfig,
  readLocalDailySummaryConfig,
  writeLocalDailySummaryConfig,
  type DailySummaryConfig,
} from './dailySummaryConfig';
import {
  DEFAULT_NEWS_HUB_CONFIG,
  normalizeNewsHubConfig,
  readLocalNewsHubConfig,
  writeLocalNewsHubConfig,
  type NewsHubConfig,
} from './newsHubConfig';
import {
  DEFAULT_FORM_INDEX_CONFIG,
  normalizeFormIndexConfig,
  readLocalFormIndexConfig,
  writeLocalFormIndexConfig,
  type FormIndexConfig,
} from './formIndexConfig';
import {
  DEFAULT_GAMEDAY_LAYOUT_CONFIG,
  normalizeGamedayLayoutConfig,
  readLocalGamedayLayoutConfig,
  writeLocalGamedayLayoutConfig,
  type GamedayLayoutConfig,
} from './gamedayLayoutConfig';
import {
  DEFAULT_CAREER_HIGH_PACE_CONFIG,
  normalizeCareerHighPaceConfig,
  readLocalCareerHighPaceConfig,
  writeLocalCareerHighPaceConfig,
  type CareerHighPaceConfig,
} from './careerHighPaceConfig';
import {
  DEFAULT_GAMES_CONFIG,
  normalizeGamesConfig,
  readLocalGamesConfig,
  writeLocalGamesConfig,
  type GamesConfig,
} from './gamesConfig';
import {
  invalidateSwrCache,
  seedSwrCache,
  swrFetchJson,
} from './swrHttpClient';
import {
  isSpecialEventThemeMode,
  sanitizeSpecialEventDynamicAnchors,
  sanitizeSpecialEventOverrides,
} from './specialEventsTheme';

export const PUBLIC_CONFIG_FRESH_TTL_MS = 2 * 60 * 1000;
export const PUBLIC_CONFIG_STALE_TTL_MS = 10 * 60 * 1000;
export const PUBLIC_ALERTS_FRESH_TTL_MS = 90 * 1000;
export const PUBLIC_ALERTS_STALE_TTL_MS = 5 * 60 * 1000;

export const SWR_PUBLIC_KEYS = {
  publicConfigBundle: 'nba:public:config-bundle',
  webFeatureFlags: 'nba:public:web-feature-flags',
  inspectorKpiDefaults: 'nba:public:inspector-kpi-defaults',
  milestoneNotifications: 'nba:public:notifications',
  gamedayAlertsPrefix: 'nba:public:gameday-alerts:',
  autoStreaksConfig: 'nba:public:streaks-config',
  experienceMetricsConfig: 'nba:public:experience-metrics-config',
  sidebarMenuConfig: 'nba:public:sidebar-menu-config',
  dailySummaryConfig: 'nba:public:daily-summary-config',
  newsHubConfig: 'nba:public:news-hub-config',
  formIndexConfig: 'nba:public:form-index-config',
  gamedayLayoutConfig: 'nba:public:gameday-layout',
  careerHighPaceConfig: 'nba:public:career-pace-config',
  gamesConfig: 'nba:public:games-config',
} as const;

export function invalidatePublicConfigBundleCache(): void {
  invalidateSwrCache(SWR_PUBLIC_KEYS.publicConfigBundle);
}

// ── Web Feature Flags ──

const WEB_FEATURE_FLAGS_BACKUP_KEY = 'radarnba_web_feature_flags_v2';

export const DEFAULT_WEB_FEATURE_FLAGS: WebFeatureFlags = {
  showHeroicBadges: false,
  themeStyle: 'v3_broadcast',
  defaultVisualDensity: 'editorial',
  defaultColorMode: 'dark',
  defaultSeasonMode: '2027',
  defaultPlayerMatchWindow: 18,
  minZScore: 1.5,
  minPctDelta: 15,
  minMinutes: 18,
  specialEventMode: 'auto',
  specialEventPixelArt: true,
  specialEventOverrides: {},
  updatedAt: 0,
};

export function normalizeWebFeatureFlags(raw: unknown): WebFeatureFlags | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.showHeroicBadges !== 'boolean' &&
    obj.themeStyle !== 'v2_editorial' &&
    obj.themeStyle !== 'classic' &&
    obj.themeStyle !== 'v3_broadcast' &&
    obj.defaultVisualDensity !== 'editorial' &&
    obj.defaultVisualDensity !== 'compact' &&
    obj.defaultColorMode !== 'dark' &&
    obj.defaultColorMode !== 'light' &&
    obj.defaultSeasonMode === undefined &&
    obj.specialEventMode === undefined &&
    obj.specialEventOverrides === undefined &&
    typeof obj.specialEventPixelArt !== 'boolean'
  ) {
    return null;
  }
  const numOr = (v: unknown, min: number, max: number, fb: number, dec = 0) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fb;
    const c = Math.max(min, Math.min(max, n));
    return dec > 0 ? Math.round(c * 10 ** dec) / 10 ** dec : Math.round(c);
  };
  return {
    showHeroicBadges:
      typeof obj.showHeroicBadges === 'boolean'
        ? obj.showHeroicBadges
        : DEFAULT_WEB_FEATURE_FLAGS.showHeroicBadges,
    themeStyle:
      obj.themeStyle === 'classic' ||
      obj.themeStyle === 'v2_editorial' ||
      obj.themeStyle === 'v3_broadcast'
        ? obj.themeStyle
        : DEFAULT_WEB_FEATURE_FLAGS.themeStyle,
    defaultVisualDensity:
      obj.defaultVisualDensity === 'compact' ||
      obj.defaultVisualDensity === 'editorial'
        ? obj.defaultVisualDensity
        : DEFAULT_WEB_FEATURE_FLAGS.defaultVisualDensity,
    defaultColorMode:
      obj.defaultColorMode === 'light' ||
      obj.defaultColorMode === 'dark'
        ? obj.defaultColorMode
        : DEFAULT_WEB_FEATURE_FLAGS.defaultColorMode,
    defaultSeasonMode:
      obj.defaultSeasonMode === '2027' ||
      obj.defaultSeasonMode === '2026' ||
      obj.defaultSeasonMode === '2025' ||
      obj.defaultSeasonMode === '2024'
        ? obj.defaultSeasonMode
        : DEFAULT_WEB_FEATURE_FLAGS.defaultSeasonMode,
    defaultPlayerMatchWindow: numOr(
      obj.defaultPlayerMatchWindow,
      3,
      82,
      DEFAULT_WEB_FEATURE_FLAGS.defaultPlayerMatchWindow ?? 18,
      0
    ),
    minZScore: numOr(
      obj.minZScore,
      0.5,
      3.0,
      DEFAULT_WEB_FEATURE_FLAGS.minZScore ?? 1.5,
      1
    ),
    minPctDelta: numOr(
      obj.minPctDelta,
      5,
      50,
      DEFAULT_WEB_FEATURE_FLAGS.minPctDelta ?? 15,
      0
    ),
    minMinutes: numOr(
      obj.minMinutes,
      5,
      35,
      DEFAULT_WEB_FEATURE_FLAGS.minMinutes ?? 18,
      0
    ),
    specialEventMode: isSpecialEventThemeMode(obj.specialEventMode)
      ? obj.specialEventMode
      : DEFAULT_WEB_FEATURE_FLAGS.specialEventMode,
    specialEventPixelArt:
      typeof obj.specialEventPixelArt === 'boolean'
        ? obj.specialEventPixelArt
        : DEFAULT_WEB_FEATURE_FLAGS.specialEventPixelArt,
    specialEventOverrides: sanitizeSpecialEventOverrides(obj.specialEventOverrides),
    specialEventDynamicAnchors: sanitizeSpecialEventDynamicAnchors(
      obj.specialEventDynamicAnchors
    ),
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : 0,
  };
}

export function readLocalWebFeatureFlags(): WebFeatureFlags | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(WEB_FEATURE_FLAGS_BACKUP_KEY);
    if (!raw) return null;
    return normalizeWebFeatureFlags(JSON.parse(raw));
  } catch {
    // Ignore parse error
  }
  return null;
}

export function writeLocalWebFeatureFlags(flags: WebFeatureFlags): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(WEB_FEATURE_FLAGS_BACKUP_KEY, JSON.stringify(flags));
  } catch {
    // Ignore storage error
  }
}

export async function fetchPublicWebFeatureFlags(): Promise<WebFeatureFlags> {
  try {
    return await swrFetchJson<WebFeatureFlags>({
      key: SWR_PUBLIC_KEYS.webFeatureFlags,
      url: '/api/nba/web-feature-flags',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as { flags?: unknown };
        const normalized = normalizeWebFeatureFlags(data?.flags);
        if (!normalized) throw new Error('Invalid web feature flags');
        return normalized;
      },
      onUpdate: (normalized) => {
        writeLocalWebFeatureFlags(normalized);
      },
    });
  } catch {
    // Network fallback
  }
  return readLocalWebFeatureFlags() ?? { ...DEFAULT_WEB_FEATURE_FLAGS };
}

// ── Inspector Default KPIs ──

const INSPECTOR_KPI_DEFAULTS_BACKUP_KEY = 'radarnba_inspector_kpi_defaults_v1';

export const CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG: InspectorDefaultKpisConfig = {
  playerDefaultKpiKeys: [...DEFAULT_PLAYER_NBA_KPI_KEYS],
  teamDefaultKpiKeys: [...DEFAULT_TEAM_NBA_KPI_KEYS],
  updatedAt: 0,
};

export function sanitizeClientKpiKeys(raw: unknown, fallback: string[]): string[] {
  if (!Array.isArray(raw)) return [...fallback];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of raw) {
    const k = String(item || '').trim();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    clean.push(k);
    if (clean.length >= 80) break;
  }
  return clean.length > 0 ? clean : [...fallback];
}

export function normalizeClientKpiConfig(raw: unknown): InspectorDefaultKpisConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<InspectorDefaultKpisConfig>;
  return {
    playerDefaultKpiKeys: sanitizeClientKpiKeys(
      obj.playerDefaultKpiKeys,
      CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.playerDefaultKpiKeys
    ),
    teamDefaultKpiKeys: sanitizeClientKpiKeys(
      obj.teamDefaultKpiKeys,
      CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.teamDefaultKpiKeys
    ),
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : 0,
  };
}

export function readLocalInspectorKpiDefaults(): InspectorDefaultKpisConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(INSPECTOR_KPI_DEFAULTS_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      (Array.isArray(parsed.playerDefaultKpiKeys) || Array.isArray(parsed.teamDefaultKpiKeys))
    ) {
      return normalizeClientKpiConfig(parsed);
    }
  } catch {
    // Ignore storage error
  }
  return null;
}

export function writeLocalInspectorKpiDefaults(cfg: InspectorDefaultKpisConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(INSPECTOR_KPI_DEFAULTS_BACKUP_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage error
  }
}

export async function fetchPublicInspectorKpiDefaults(): Promise<InspectorDefaultKpisConfig> {
  try {
    return await swrFetchJson<InspectorDefaultKpisConfig>({
      key: SWR_PUBLIC_KEYS.inspectorKpiDefaults,
      url: '/api/nba/inspector-kpi-defaults',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as { config?: unknown };
        if (!data?.config) throw new Error('Invalid inspector KPI defaults');
        return normalizeClientKpiConfig(data.config);
      },
      onUpdate: (normalized) => {
        writeLocalInspectorKpiDefaults(normalized);
      },
    });
  } catch {
    // Network fallback
  }
  return (
    readLocalInspectorKpiDefaults() ?? {
      playerDefaultKpiKeys: [...CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.playerDefaultKpiKeys],
      teamDefaultKpiKeys: [...CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.teamDefaultKpiKeys],
      updatedAt: 0,
    }
  );
}

// ── Auto Streaks Config ──

const AUTO_STREAKS_CONFIG_BACKUP_KEY = 'radarnba_auto_streaks_config_v2';

export function readLocalAutoStreaksConfig(): AutoStreaksConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(AUTO_STREAKS_CONFIG_BACKUP_KEY);
    if (!raw) return null;
    return normalizeAutoStreaksConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeLocalAutoStreaksConfig(cfg: AutoStreaksConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(AUTO_STREAKS_CONFIG_BACKUP_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchPublicAutoStreaksConfig(): Promise<AutoStreaksConfig> {
  try {
    return await swrFetchJson<AutoStreaksConfig>({
      key: SWR_PUBLIC_KEYS.autoStreaksConfig,
      url: '/api/nba/streaks-config',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as { config?: unknown };
        if (!data?.config) throw new Error('Invalid auto streaks config');
        return normalizeAutoStreaksConfig(data.config);
      },
      onUpdate: (normalized) => {
        writeLocalAutoStreaksConfig(normalized);
      },
    });
  } catch {
    // Network fallback
  }
  return readLocalAutoStreaksConfig() ?? normalizeAutoStreaksConfig(DEFAULT_AUTO_STREAKS_CONFIG);
}

// ── Experience Metrics Config ──

const EXPERIENCE_METRICS_BACKUP_KEY = 'radarnba_experience_metrics_config_v1';

export function readLocalExperienceMetricsConfig(): ExperienceMetricsConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(EXPERIENCE_METRICS_BACKUP_KEY);
    if (!raw) return null;
    return normalizeExperienceMetricsConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeLocalExperienceMetricsConfig(cfg: ExperienceMetricsConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(EXPERIENCE_METRICS_BACKUP_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage error
  }
}

export async function fetchPublicExperienceMetricsConfig(): Promise<ExperienceMetricsConfig> {
  try {
    return await swrFetchJson<ExperienceMetricsConfig>({
      key: SWR_PUBLIC_KEYS.experienceMetricsConfig,
      url: '/api/nba/experience-metrics-config',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as { config?: unknown };
        if (!data?.config) throw new Error('Invalid experience metrics config');
        return normalizeExperienceMetricsConfig(data.config);
      },
      onUpdate: (normalized) => {
        writeLocalExperienceMetricsConfig(normalized);
      },
    });
  } catch {
    // Network fallback
  }
  return (
    readLocalExperienceMetricsConfig() ??
    normalizeExperienceMetricsConfig(DEFAULT_EXPERIENCE_METRICS_CONFIG)
  );
}

// ── Sidebar Menu, Daily Summary, Form Index, Gameday Layout, Career Pace, Games ──

export async function fetchPublicSidebarMenuConfig(): Promise<SidebarMenuConfig> {
  try {
    return await swrFetchJson<SidebarMenuConfig>({
      key: SWR_PUBLIC_KEYS.sidebarMenuConfig,
      url: '/api/nba/sidebar-menu-config',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as { config?: unknown };
        if (!data?.config) throw new Error('Invalid sidebar menu config');
        return normalizeSidebarMenuConfig(data.config);
      },
      onUpdate: (normalized) => {
        writeLocalSidebarMenuConfig(normalized);
      },
    });
  } catch {
    // Network fallback
  }
  return (
    readLocalSidebarMenuConfig() ??
    normalizeSidebarMenuConfig(DEFAULT_SIDEBAR_MENU_CONFIG)
  );
}

export async function fetchPublicDailySummaryConfig(): Promise<DailySummaryConfig> {
  try {
    return await swrFetchJson<DailySummaryConfig>({
      key: SWR_PUBLIC_KEYS.dailySummaryConfig,
      url: '/api/nba/daily-summary-config',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as { config?: unknown };
        if (!data?.config) throw new Error('Invalid daily summary config');
        return normalizeDailySummaryConfig(data.config);
      },
      onUpdate: (normalized) => {
        writeLocalDailySummaryConfig(normalized);
      },
    });
  } catch {
    // Network fallback
  }
  return (
    readLocalDailySummaryConfig() ??
    normalizeDailySummaryConfig(DEFAULT_DAILY_SUMMARY_CONFIG)
  );
}

export async function fetchPublicFormIndexConfig(): Promise<FormIndexConfig> {
  try {
    return await swrFetchJson<FormIndexConfig>({
      key: SWR_PUBLIC_KEYS.formIndexConfig,
      url: '/api/nba/form-index-config',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as { config?: unknown };
        if (!data?.config) throw new Error('Invalid form index config');
        return normalizeFormIndexConfig(data.config);
      },
      onUpdate: (normalized) => {
        writeLocalFormIndexConfig(normalized);
      },
    });
  } catch {
    // Network fallback
  }
  return (
    readLocalFormIndexConfig() ??
    normalizeFormIndexConfig(DEFAULT_FORM_INDEX_CONFIG)
  );
}

export async function fetchPublicGamedayLayoutConfig(): Promise<GamedayLayoutConfig> {
  try {
    return await swrFetchJson<GamedayLayoutConfig>({
      key: SWR_PUBLIC_KEYS.gamedayLayoutConfig,
      url: '/api/nba/gameday/layout',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as { config?: unknown };
        if (!data?.config) throw new Error('Invalid gameday layout config');
        return normalizeGamedayLayoutConfig(data.config);
      },
      onUpdate: (normalized) => {
        writeLocalGamedayLayoutConfig(normalized);
      },
    });
  } catch {
    // Network fallback
  }
  return (
    readLocalGamedayLayoutConfig() ??
    normalizeGamedayLayoutConfig(DEFAULT_GAMEDAY_LAYOUT_CONFIG)
  );
}

export async function fetchPublicCareerHighPaceConfig(): Promise<CareerHighPaceConfig> {
  try {
    return await swrFetchJson<CareerHighPaceConfig>({
      key: SWR_PUBLIC_KEYS.careerHighPaceConfig,
      url: '/api/nba/career-pace-config',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as { config?: unknown };
        if (!data?.config) throw new Error('Invalid career pace config');
        return normalizeCareerHighPaceConfig(data.config);
      },
      onUpdate: (normalized) => {
        writeLocalCareerHighPaceConfig(normalized);
      },
    });
  } catch {
    // Network fallback
  }
  return (
    readLocalCareerHighPaceConfig() ??
    normalizeCareerHighPaceConfig(DEFAULT_CAREER_HIGH_PACE_CONFIG)
  );
}

export async function fetchPublicGamesConfig(): Promise<GamesConfig> {
  try {
    return await swrFetchJson<GamesConfig>({
      key: SWR_PUBLIC_KEYS.gamesConfig,
      url: '/api/nba/games-config',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as { config?: unknown };
        if (!data?.config) throw new Error('Invalid games config');
        return normalizeGamesConfig(data.config as Partial<GamesConfig>);
      },
      onUpdate: (normalized) => {
        writeLocalGamesConfig(normalized);
      },
    });
  } catch {
    // Network fallback
  }
  return readLocalGamesConfig() ?? normalizeGamesConfig(DEFAULT_GAMES_CONFIG);
}

// ── Public Notifications & GameDay Alerts ──

export async function fetchPublicMilestoneNotifications(
  forceRefresh = false
): Promise<MilestoneNotificationsPayload | null> {
  try {
    const url = forceRefresh ? '/api/nba/notifications?refresh=1' : '/api/nba/notifications';
    return await swrFetchJson<MilestoneNotificationsPayload>({
      key: SWR_PUBLIC_KEYS.milestoneNotifications,
      url,
      freshTtlMs: PUBLIC_ALERTS_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_ALERTS_STALE_TTL_MS,
      forceRefresh,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as Partial<MilestoneNotificationsPayload> | null;
        if (data && typeof data.enabled === 'boolean' && Array.isArray(data.notifications)) {
          return data as MilestoneNotificationsPayload;
        }
        throw new Error('Invalid milestone notifications payload');
      },
    });
  } catch {
    // Non-blocking fallback
  }
  return null;
}

export async function fetchGameDayAlerts(
  date?: string,
  forceRefresh = false
): Promise<GameDayAlertsPayload | null> {
  try {
    const params = new URLSearchParams();
    if (date) params.set('date', date);
    if (forceRefresh) params.set('refresh', '1');
    const qs = params.toString();
    const cacheKey = `${SWR_PUBLIC_KEYS.gamedayAlertsPrefix}${date || 'latest'}`;
    return await swrFetchJson<GameDayAlertsPayload>({
      key: cacheKey,
      url: `/api/nba/gameday/alerts${qs ? `?${qs}` : ''}`,
      freshTtlMs: PUBLIC_ALERTS_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_ALERTS_STALE_TTL_MS,
      forceRefresh,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as Partial<GameDayAlertsPayload> | null;
        if (data && typeof data.enabled === 'boolean' && Array.isArray(data.alerts)) {
          return data as GameDayAlertsPayload;
        }
        throw new Error('Invalid gameday alerts payload');
      },
    });
  } catch {
    // Non-blocking fallback
  }
  return null;
}

// ── Unified Public Config Bundle (1 HTTP request on boot instead of 10) ──

export interface PublicConfigBundle {
  webFeatureFlags: WebFeatureFlags;
  inspectorKpiDefaults: InspectorDefaultKpisConfig;
  autoStreaksConfig: AutoStreaksConfig;
  experienceMetricsConfig: ExperienceMetricsConfig;
  sidebarMenuConfig: SidebarMenuConfig;
  dailySummaryConfig: DailySummaryConfig;
  newsHubConfig: NewsHubConfig;
  formIndexConfig: FormIndexConfig;
  careerHighPaceConfig: CareerHighPaceConfig;
  gamedayLayoutConfig: GamedayLayoutConfig;
  gamesConfig: GamesConfig;
}

function buildLocalFallbackPublicConfigBundle(): PublicConfigBundle {
  return {
    webFeatureFlags: readLocalWebFeatureFlags() ?? { ...DEFAULT_WEB_FEATURE_FLAGS },
    inspectorKpiDefaults: readLocalInspectorKpiDefaults() ?? {
      playerDefaultKpiKeys: [...CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.playerDefaultKpiKeys],
      teamDefaultKpiKeys: [...CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.teamDefaultKpiKeys],
      updatedAt: 0,
    },
    autoStreaksConfig:
      readLocalAutoStreaksConfig() ?? normalizeAutoStreaksConfig(DEFAULT_AUTO_STREAKS_CONFIG),
    experienceMetricsConfig:
      readLocalExperienceMetricsConfig() ??
      normalizeExperienceMetricsConfig(DEFAULT_EXPERIENCE_METRICS_CONFIG),
    sidebarMenuConfig:
      readLocalSidebarMenuConfig() ?? normalizeSidebarMenuConfig(DEFAULT_SIDEBAR_MENU_CONFIG),
    dailySummaryConfig:
      readLocalDailySummaryConfig() ?? normalizeDailySummaryConfig(DEFAULT_DAILY_SUMMARY_CONFIG),
    newsHubConfig:
      readLocalNewsHubConfig() ?? normalizeNewsHubConfig(DEFAULT_NEWS_HUB_CONFIG),
    formIndexConfig:
      readLocalFormIndexConfig() ?? normalizeFormIndexConfig(DEFAULT_FORM_INDEX_CONFIG),
    careerHighPaceConfig:
      readLocalCareerHighPaceConfig() ??
      normalizeCareerHighPaceConfig(DEFAULT_CAREER_HIGH_PACE_CONFIG),
    gamedayLayoutConfig:
      readLocalGamedayLayoutConfig() ??
      normalizeGamedayLayoutConfig(DEFAULT_GAMEDAY_LAYOUT_CONFIG),
    gamesConfig: readLocalGamesConfig() ?? normalizeGamesConfig(DEFAULT_GAMES_CONFIG),
  };
}

function persistAndSeedBundle(bundle: PublicConfigBundle): void {
  writeLocalWebFeatureFlags(bundle.webFeatureFlags);
  writeLocalInspectorKpiDefaults(bundle.inspectorKpiDefaults);
  writeLocalAutoStreaksConfig(bundle.autoStreaksConfig);
  writeLocalExperienceMetricsConfig(bundle.experienceMetricsConfig);
  writeLocalSidebarMenuConfig(bundle.sidebarMenuConfig);
  writeLocalDailySummaryConfig(bundle.dailySummaryConfig);
  writeLocalNewsHubConfig(bundle.newsHubConfig);
  writeLocalFormIndexConfig(bundle.formIndexConfig);
  writeLocalCareerHighPaceConfig(bundle.careerHighPaceConfig);
  writeLocalGamedayLayoutConfig(bundle.gamedayLayoutConfig);
  writeLocalGamesConfig(bundle.gamesConfig);

  seedSwrCache(
    SWR_PUBLIC_KEYS.webFeatureFlags,
    bundle.webFeatureFlags,
    PUBLIC_CONFIG_FRESH_TTL_MS,
    PUBLIC_CONFIG_STALE_TTL_MS
  );
  seedSwrCache(
    SWR_PUBLIC_KEYS.inspectorKpiDefaults,
    bundle.inspectorKpiDefaults,
    PUBLIC_CONFIG_FRESH_TTL_MS,
    PUBLIC_CONFIG_STALE_TTL_MS
  );
  seedSwrCache(
    SWR_PUBLIC_KEYS.autoStreaksConfig,
    bundle.autoStreaksConfig,
    PUBLIC_CONFIG_FRESH_TTL_MS,
    PUBLIC_CONFIG_STALE_TTL_MS
  );
  seedSwrCache(
    SWR_PUBLIC_KEYS.experienceMetricsConfig,
    bundle.experienceMetricsConfig,
    PUBLIC_CONFIG_FRESH_TTL_MS,
    PUBLIC_CONFIG_STALE_TTL_MS
  );
  seedSwrCache(
    SWR_PUBLIC_KEYS.sidebarMenuConfig,
    bundle.sidebarMenuConfig,
    PUBLIC_CONFIG_FRESH_TTL_MS,
    PUBLIC_CONFIG_STALE_TTL_MS
  );
  seedSwrCache(
    SWR_PUBLIC_KEYS.dailySummaryConfig,
    bundle.dailySummaryConfig,
    PUBLIC_CONFIG_FRESH_TTL_MS,
    PUBLIC_CONFIG_STALE_TTL_MS
  );
  seedSwrCache(
    SWR_PUBLIC_KEYS.newsHubConfig,
    bundle.newsHubConfig,
    PUBLIC_CONFIG_FRESH_TTL_MS,
    PUBLIC_CONFIG_STALE_TTL_MS
  );
  seedSwrCache(
    SWR_PUBLIC_KEYS.formIndexConfig,
    bundle.formIndexConfig,
    PUBLIC_CONFIG_FRESH_TTL_MS,
    PUBLIC_CONFIG_STALE_TTL_MS
  );
  seedSwrCache(
    SWR_PUBLIC_KEYS.careerHighPaceConfig,
    bundle.careerHighPaceConfig,
    PUBLIC_CONFIG_FRESH_TTL_MS,
    PUBLIC_CONFIG_STALE_TTL_MS
  );
  seedSwrCache(
    SWR_PUBLIC_KEYS.gamedayLayoutConfig,
    bundle.gamedayLayoutConfig,
    PUBLIC_CONFIG_FRESH_TTL_MS,
    PUBLIC_CONFIG_STALE_TTL_MS
  );
  seedSwrCache(
    SWR_PUBLIC_KEYS.gamesConfig,
    bundle.gamesConfig,
    PUBLIC_CONFIG_FRESH_TTL_MS,
    PUBLIC_CONFIG_STALE_TTL_MS
  );
}

export async function fetchPublicConfigBundle(): Promise<PublicConfigBundle> {
  try {
    return await swrFetchJson<PublicConfigBundle>({
      key: SWR_PUBLIC_KEYS.publicConfigBundle,
      url: '/api/nba/public-config-bundle',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET' },
      transform: (raw) => {
        const data = raw as Record<string, unknown>;
        if (!data || data.ok !== true) {
          throw new Error('Invalid public config bundle');
        }
        const localFallback = buildLocalFallbackPublicConfigBundle();
        return {
          webFeatureFlags:
            normalizeWebFeatureFlags(data.webFeatureFlags) ?? localFallback.webFeatureFlags,
          inspectorKpiDefaults: data.inspectorKpiDefaults
            ? normalizeClientKpiConfig(data.inspectorKpiDefaults)
            : localFallback.inspectorKpiDefaults,
          autoStreaksConfig: data.autoStreaksConfig
            ? normalizeAutoStreaksConfig(data.autoStreaksConfig)
            : localFallback.autoStreaksConfig,
          experienceMetricsConfig: data.experienceMetricsConfig
            ? normalizeExperienceMetricsConfig(data.experienceMetricsConfig)
            : localFallback.experienceMetricsConfig,
          sidebarMenuConfig: data.sidebarMenuConfig
            ? normalizeSidebarMenuConfig(data.sidebarMenuConfig)
            : localFallback.sidebarMenuConfig,
          dailySummaryConfig: data.dailySummaryConfig
            ? normalizeDailySummaryConfig(data.dailySummaryConfig)
            : localFallback.dailySummaryConfig,
          newsHubConfig: data.newsHubConfig
            ? normalizeNewsHubConfig(data.newsHubConfig)
            : localFallback.newsHubConfig,
          formIndexConfig: data.formIndexConfig
            ? normalizeFormIndexConfig(data.formIndexConfig)
            : localFallback.formIndexConfig,
          careerHighPaceConfig: data.careerHighPaceConfig
            ? normalizeCareerHighPaceConfig(data.careerHighPaceConfig)
            : localFallback.careerHighPaceConfig,
          gamedayLayoutConfig: data.gamedayLayoutConfig
            ? normalizeGamedayLayoutConfig(data.gamedayLayoutConfig)
            : localFallback.gamedayLayoutConfig,
          gamesConfig: data.gamesConfig
            ? normalizeGamesConfig(data.gamesConfig as Partial<GamesConfig>)
            : localFallback.gamesConfig,
        };
      },
      onUpdate: (bundle) => {
        persistAndSeedBundle(bundle);
      },
    });
  } catch {
    // Offline/network fallback to local backups + defaults
  }
  return buildLocalFallbackPublicConfigBundle();
}
