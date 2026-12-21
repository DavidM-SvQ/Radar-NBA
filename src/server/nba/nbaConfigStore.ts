// @ts-nocheck
import fs from "fs";
import path from "path";
import { executeUpstashCommand, getRedisRestConfig } from "../upstashRedis.ts";
import { DEFAULT_PLAYER_NBA_KPI_KEYS, DEFAULT_TEAM_NBA_KPI_KEYS } from "../../utils/nbaInspectorAllKpis.ts";
import { DEFAULT_EXPERIENCE_METRICS_CONFIG, DEFAULT_SIMPLE_METRIC_IDS, normalizeExperienceMetricsConfig } from "../../utils/experienceMetricsCatalog.ts";
import {
  DEFAULT_AUTO_STREAKS_CONFIG,
  DEFAULT_AUTO_STREAKS_CONFIG_VALUES,
  normalizeAutoStreaksConfig,
} from "../../utils/autoStreaksConfig.ts";
import {
  DEFAULT_SIDEBAR_MENU_CONFIG,
  DEFAULT_SIDEBAR_MENU_CONFIG_VALUES,
  normalizeSidebarMenuConfig,
} from "../../utils/sidebarMenuConfig.ts";
import {
  DEFAULT_DAILY_SUMMARY_CONFIG,
  DEFAULT_DAILY_SUMMARY_CONFIG_VALUES,
  normalizeDailySummaryConfig,
} from "../../utils/dailySummaryConfig.ts";
import {
  DEFAULT_NEWS_HUB_CONFIG,
  DEFAULT_NEWS_HUB_CONFIG_VALUES,
  normalizeNewsHubConfig,
} from "../../utils/newsHubConfig.ts";
import {
  DEFAULT_FORM_INDEX_CONFIG,
  DEFAULT_FORM_INDEX_CONFIG_VALUES,
  normalizeFormIndexConfig,
} from "../../utils/formIndexConfig.ts";
import {
  DEFAULT_GAMEDAY_LAYOUT_CONFIG,
  DEFAULT_GAMEDAY_LAYOUT_CONFIG_VALUES,
  normalizeGamedayLayoutConfig,
} from "../../utils/gamedayLayoutConfig.ts";
import {
  DEFAULT_GROUPING_PRIORITY_ORDER,
  sanitizeGroupingPriorityOrder,
} from "../../utils/alertGrouping.ts";
import {
  isSpecialEventThemeMode,
  sanitizeSpecialEventOverrides,
} from "../../utils/specialEventsTheme.ts";
import {
  DEFAULT_ADMIN_MENU_ORDER,
  DEFAULT_ADMIN_MENU_ORDER_CONFIG,
  normalizeAdminMenuOrderConfig,
} from "../../utils/adminMenuConfig.ts";
import {
  DEFAULT_CAREER_HIGH_PACE_CONFIG,
  DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES,
  normalizeCareerHighPaceConfig,
} from "../../utils/careerHighPaceConfig.ts";
import {
  DEFAULT_GAMES_CONFIG,
  DEFAULT_GAMES_CONFIG_VALUES,
  normalizeGamesConfig,
} from "../../utils/gamesConfig.ts";

export const milestoneNotificationsCache = { value: null as any };

const GAMEDAY_THRESHOLDS_FILE = path.resolve(process.cwd(), "data", "gameday-thresholds-config.json");
const AUTO_STREAKS_CONFIG_FILE = path.resolve(process.cwd(), "data", "auto-streaks-config.json");
const AUTO_STREAKS_CONFIG_TMP_FILE = path.resolve("/tmp", "radarnba-auto-streaks-config.json");

let activeAutoStreaksConfig = normalizeAutoStreaksConfig(DEFAULT_AUTO_STREAKS_CONFIG);

function initAutoStreaksConfigFromDisk() {
  const candidates = [AUTO_STREAKS_CONFIG_FILE, AUTO_STREAKS_CONFIG_TMP_FILE];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && Array.isArray(parsed.rules)) {
          activeAutoStreaksConfig = normalizeAutoStreaksConfig(parsed);
          return;
        }
      }
    } catch {
      // Ignore disk read errors
    }
  }
}
initAutoStreaksConfigFromDisk();

function getAutoStreaksConfig() {
  return normalizeAutoStreaksConfig(activeAutoStreaksConfig);
}

function updateAutoStreaksConfig(values) {
  const normalized = normalizeAutoStreaksConfig({
    ...values,
    updatedAt: Date.now(),
  });
  activeAutoStreaksConfig = normalized;
  milestoneNotificationsCache.value = null;
  let persisted = false;
  try {
    const dir = path.dirname(AUTO_STREAKS_CONFIG_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(AUTO_STREAKS_CONFIG_FILE, JSON.stringify(normalized, null, 2), "utf-8");
    persisted = true;
  } catch {
    // Fallback to /tmp on read-only serverless runtimes (Vercel)
  }
  if (!persisted) {
    try {
      fs.writeFileSync(AUTO_STREAKS_CONFIG_TMP_FILE, JSON.stringify(normalized, null, 2), "utf-8");
    } catch {
      // Ignore /tmp write error
    }
  }
  return getAutoStreaksConfig();
}

function resetAutoStreaksConfigDefaults() {
  const reset = normalizeAutoStreaksConfig({
    ...DEFAULT_AUTO_STREAKS_CONFIG_VALUES,
    updatedAt: Date.now(),
  });
  activeAutoStreaksConfig = reset;
  milestoneNotificationsCache.value = null;
  for (const filePath of [AUTO_STREAKS_CONFIG_FILE, AUTO_STREAKS_CONFIG_TMP_FILE]) {
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch {
      // Ignore unlink errors
    }
  }
  return getAutoStreaksConfig();
}

export const DEFAULT_EXPLOSION_CATEGORY_ORDER = [
  "career_high",
  "scoring",
  "shooting",
  "threes",
  "rebounds",
  "assists",
  "stocks",
];

function normalizeExplosionCategoryOrder(raw) {
  const validSet = new Set(DEFAULT_EXPLOSION_CATEGORY_ORDER);
  const out = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string" && validSet.has(item) && !out.includes(item)) {
        out.push(item);
      }
    }
  }
  for (const fallback of DEFAULT_EXPLOSION_CATEGORY_ORDER) {
    if (!out.includes(fallback)) out.push(fallback);
  }
  return out;
}

const GAMEDAY_THRESHOLDS_TMP_FILE = path.resolve("/tmp", "radarnba-gameday-thresholds.json");

export const DEFAULT_GAMEDAY_THRESHOLDS = {
  // 03A. Noches de Explosión
  explosionShootingTsDiff: 10.0,
  explosion3pMinMade: 4,
  explosion3pDelta: 3.0,
  explosionRebMinTotal: 10,
  explosionRebDelta: 4.0,
  explosionAstMinTotal: 8,
  explosionAstDelta: 4.0,
  explosionStocksMinTotal: 5,
  explosionStocksDelta: 2.5,
  explosionMinutesDelta: 5.0,
  explosionScoringPtsDelta: 8.0,
  explosionZScoreThreshold: 1.8,
  explosionCategoryOrder: [...DEFAULT_EXPLOSION_CATEGORY_ORDER],

  // 03B. Batacazos de Titulares
  starterMinMinutesAvg: 24.0,
  starterMinPointsAvg: 14.0,
  slumpScoringDropPts: 7.5,
  slumpShootingMaxTsPct: 42.0,
  slumpShootingTsDrop: 12.0,
  slumpFoulsTroubleCount: 5,
  slumpFoulsMinutesCut: 6.0,
  slumpTurnoversCount: 5,
  slumpTurnoversDelta: 2.5,
  slump3pSpecialistAvg: 2.0,
  slump3pDropDelta: 2.0,
  slumpAstFacilitatorAvg: 6.0,
  slumpAstDropDelta: 3.5,
  slumpRebInteriorAvg: 8.5,
  slumpRebDropDelta: 4.5,
  slumpMinutesCutDelta: 8.0,
};

let activeGamedayThresholds = {
  ...DEFAULT_GAMEDAY_THRESHOLDS,
  explosionCategoryOrder: [...DEFAULT_EXPLOSION_CATEGORY_ORDER],
  updatedAt: 0,
};

function initGamedayThresholdsFromDisk() {
  for (const candidate of [GAMEDAY_THRESHOLDS_FILE, GAMEDAY_THRESHOLDS_TMP_FILE]) {
    try {
      if (fs.existsSync(candidate)) {
        const raw = fs.readFileSync(candidate, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.explosionShootingTsDiff === "number") {
          activeGamedayThresholds = {
            ...DEFAULT_GAMEDAY_THRESHOLDS,
            ...parsed,
            explosionCategoryOrder: normalizeExplosionCategoryOrder(parsed.explosionCategoryOrder),
          };
          return;
        }
      }
    } catch {
      // Ignore disk read errors
    }
  }
}
initGamedayThresholdsFromDisk();

function getGamedayThresholdsConfig() {
  return {
    ...activeGamedayThresholds,
    explosionCategoryOrder: normalizeExplosionCategoryOrder(activeGamedayThresholds.explosionCategoryOrder),
  };
}

function updateGamedayThresholdsConfig(values) {
  const updated = {
    ...activeGamedayThresholds,
    ...values,
    explosionCategoryOrder: normalizeExplosionCategoryOrder(
      values?.explosionCategoryOrder ?? activeGamedayThresholds.explosionCategoryOrder
    ),
    updatedAt: Date.now(),
  };
  activeGamedayThresholds = updated;
  const serialized = JSON.stringify(updated, null, 2);
  let wrotePrimary = false;
  try {
    const dir = path.dirname(GAMEDAY_THRESHOLDS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(GAMEDAY_THRESHOLDS_FILE, serialized, "utf-8");
    wrotePrimary = true;
  } catch {
    // Ignore disk write errors in read-only runtimes
  }
  if (!wrotePrimary) {
    try {
      fs.writeFileSync(GAMEDAY_THRESHOLDS_TMP_FILE, serialized, "utf-8");
    } catch {
      // Ignore fallback write errors
    }
  }
  return getGamedayThresholdsConfig();
}

function resetGamedayThresholdsConfigDefaults() {
  const reset = {
    ...DEFAULT_GAMEDAY_THRESHOLDS,
    explosionCategoryOrder: [...DEFAULT_EXPLOSION_CATEGORY_ORDER],
    updatedAt: Date.now(),
  };
  activeGamedayThresholds = reset;
  for (const target of [GAMEDAY_THRESHOLDS_FILE, GAMEDAY_THRESHOLDS_TMP_FILE]) {
    try {
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    } catch {
      // Ignore unlink errors
    }
  }
  return getGamedayThresholdsConfig();
}

const WEB_FEATURE_FLAGS_FILE = path.resolve(process.cwd(), "data", "web-feature-flags.json");
const WEB_FEATURE_FLAGS_TMP_FILE = path.resolve("/tmp", "radarnba-web-feature-flags.json");

export const DEFAULT_WEB_FEATURE_FLAGS = {
  showHeroicBadges: false,
  themeStyle: "v3_broadcast",
  defaultVisualDensity: "editorial",
  defaultColorMode: "dark",
  specialEventMode: "auto",
  specialEventPixelArt: true,
  specialEventOverrides: {},
  defaultSeasonMode: "2027",
  defaultPlayerMatchWindow: 18,
  minZScore: 1.5,
  minPctDelta: 15,
  minMinutes: 18,
};

let activeWebFeatureFlags = { ...DEFAULT_WEB_FEATURE_FLAGS, updatedAt: 0 };

function sanitizeWebFeatureFlagsPayload(parsed, base) {
  const validSeason =
    parsed?.defaultSeasonMode === "2027" ||
    parsed?.defaultSeasonMode === "2026" ||
    parsed?.defaultSeasonMode === "2025" ||
    parsed?.defaultSeasonMode === "2024"
      ? parsed.defaultSeasonMode
      : base.defaultSeasonMode;
  const validSpecialEventMode = isSpecialEventThemeMode(parsed?.specialEventMode)
    ? parsed.specialEventMode
    : base.specialEventMode ?? "auto";
  const validSpecialEventOverrides =
    parsed?.specialEventOverrides !== undefined
      ? sanitizeSpecialEventOverrides(parsed.specialEventOverrides)
      : sanitizeSpecialEventOverrides(base.specialEventOverrides);
  const clampNum = (val, min, max, fallback, decimals = 0) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    const clamped = Math.max(min, Math.min(max, n));
    return decimals > 0 ? Math.round(clamped * 10 ** decimals) / 10 ** decimals : Math.round(clamped);
  };
  return {
    showHeroicBadges:
      typeof parsed?.showHeroicBadges === "boolean"
        ? parsed.showHeroicBadges
        : base.showHeroicBadges,
    themeStyle:
      parsed?.themeStyle === "classic" ||
      parsed?.themeStyle === "v2_editorial" ||
      parsed?.themeStyle === "v3_broadcast"
        ? parsed.themeStyle
        : base.themeStyle,
    defaultVisualDensity:
      parsed?.defaultVisualDensity === "compact" ||
      parsed?.defaultVisualDensity === "editorial"
        ? parsed.defaultVisualDensity
        : base.defaultVisualDensity ?? "editorial",
    defaultColorMode:
      parsed?.defaultColorMode === "light" ||
      parsed?.defaultColorMode === "dark"
        ? parsed.defaultColorMode
        : base.defaultColorMode ?? "dark",
    specialEventMode: validSpecialEventMode,
    specialEventPixelArt:
      typeof parsed?.specialEventPixelArt === "boolean"
        ? parsed.specialEventPixelArt
        : base.specialEventPixelArt ?? true,
    specialEventOverrides: validSpecialEventOverrides,
    defaultSeasonMode: validSeason,
    defaultPlayerMatchWindow: clampNum(parsed?.defaultPlayerMatchWindow, 3, 82, base.defaultPlayerMatchWindow, 0),
    minZScore: clampNum(parsed?.minZScore, 0.5, 3.0, base.minZScore, 1),
    minPctDelta: clampNum(parsed?.minPctDelta, 5, 50, base.minPctDelta, 0),
    minMinutes: clampNum(parsed?.minMinutes, 5, 35, base.minMinutes, 0),
    updatedAt: typeof parsed?.updatedAt === "number" ? parsed.updatedAt : base.updatedAt ?? 0,
  };
}

function initWebFeatureFlagsFromDisk() {
  for (const candidatePath of [WEB_FEATURE_FLAGS_FILE, WEB_FEATURE_FLAGS_TMP_FILE]) {
    try {
      if (fs.existsSync(candidatePath)) {
        const raw = fs.readFileSync(candidatePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          activeWebFeatureFlags = sanitizeWebFeatureFlagsPayload(parsed, {
            ...DEFAULT_WEB_FEATURE_FLAGS,
            updatedAt: 0,
          });
          return;
        }
      }
    } catch {
      // Try fallback path
    }
  }
}
initWebFeatureFlagsFromDisk();

function getWebFeatureFlags() {
  return { ...activeWebFeatureFlags };
}

function updateWebFeatureFlags(values) {
  const updated = sanitizeWebFeatureFlagsPayload(
    { ...values, updatedAt: Date.now() },
    activeWebFeatureFlags
  );
  activeWebFeatureFlags = updated;
  for (const targetPath of [WEB_FEATURE_FLAGS_FILE, WEB_FEATURE_FLAGS_TMP_FILE]) {
    try {
      const dir = path.dirname(targetPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(targetPath, JSON.stringify(updated, null, 2), "utf-8");
      break;
    } catch {
      // Fallback to /tmp in read-only runtimes
    }
  }
  return { ...activeWebFeatureFlags };
}

const EXPERIENCE_METRICS_CONFIG_FILE = path.resolve(process.cwd(), "data", "experience-metrics-config.json");
const EXPERIENCE_METRICS_CONFIG_TMP_FILE = path.resolve("/tmp", "radarnba-experience-metrics-config.json");

export const DEFAULT_EXPERIENCE_METRICS_CONFIG_VALUES = {
  simpleMetricIds: [...DEFAULT_SIMPLE_METRIC_IDS],
};

let activeExperienceMetricsConfig = normalizeExperienceMetricsConfig(DEFAULT_EXPERIENCE_METRICS_CONFIG);

function initExperienceMetricsConfigFromDisk() {
  for (const candidatePath of [EXPERIENCE_METRICS_CONFIG_FILE, EXPERIENCE_METRICS_CONFIG_TMP_FILE]) {
    try {
      if (fs.existsSync(candidatePath)) {
        const raw = fs.readFileSync(candidatePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          activeExperienceMetricsConfig = normalizeExperienceMetricsConfig(parsed);
          return;
        }
      }
    } catch {
      // Try next path
    }
  }
}
initExperienceMetricsConfigFromDisk();

function getExperienceMetricsConfig() {
  return {
    simpleMetricIds: [...activeExperienceMetricsConfig.simpleMetricIds],
    updatedAt: activeExperienceMetricsConfig.updatedAt,
  };
}

function updateExperienceMetricsConfig(values) {
  const normalized = normalizeExperienceMetricsConfig({
    ...values,
    updatedAt: Date.now(),
  });
  activeExperienceMetricsConfig = normalized;
  for (const targetPath of [EXPERIENCE_METRICS_CONFIG_FILE, EXPERIENCE_METRICS_CONFIG_TMP_FILE]) {
    try {
      const dir = path.dirname(targetPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(targetPath, JSON.stringify(normalized, null, 2), "utf-8");
      break;
    } catch {
      // Fallback to /tmp in read-only runtimes
    }
  }
  return getExperienceMetricsConfig();
}

function resetExperienceMetricsConfigDefaults() {
  const reset = normalizeExperienceMetricsConfig({
    simpleMetricIds: [...DEFAULT_SIMPLE_METRIC_IDS],
    updatedAt: Date.now(),
  });
  activeExperienceMetricsConfig = reset;
  for (const targetPath of [EXPERIENCE_METRICS_CONFIG_FILE, EXPERIENCE_METRICS_CONFIG_TMP_FILE]) {
    try {
      if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
    } catch {
      // Ignore unlink errors
    }
  }
  return getExperienceMetricsConfig();
}

const SIDEBAR_MENU_CONFIG_FILE = path.resolve(process.cwd(), "data", "sidebar-menu-config.json");
const SIDEBAR_MENU_CONFIG_TMP_FILE = path.resolve("/tmp", "radarnba-sidebar-menu-config.json");

let activeSidebarMenuConfig = normalizeSidebarMenuConfig(DEFAULT_SIDEBAR_MENU_CONFIG);

function initSidebarMenuConfigFromDisk() {
  for (const candidatePath of [SIDEBAR_MENU_CONFIG_FILE, SIDEBAR_MENU_CONFIG_TMP_FILE]) {
    try {
      if (fs.existsSync(candidatePath)) {
        const raw = fs.readFileSync(candidatePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          activeSidebarMenuConfig = normalizeSidebarMenuConfig(parsed);
          return;
        }
      }
    } catch {
      // Try next path
    }
  }
}
initSidebarMenuConfigFromDisk();

function getSidebarMenuConfig() {
  const clonedSubmenus: Record<string, { order: string[]; labels: Record<string, string>; hiddenIds: string[] }> = {};
  for (const [secId, subCfg] of Object.entries(activeSidebarMenuConfig.submenus || {})) {
    if (!subCfg) continue;
    clonedSubmenus[secId] = {
      order: [...subCfg.order],
      labels: { ...subCfg.labels },
      hiddenIds: [...subCfg.hiddenIds],
    };
  }
  return {
    groups: activeSidebarMenuConfig.groups.map((g) => ({
      id: g.id,
      label: g.label,
      itemIds: [...g.itemIds],
    })),
    hiddenIds: [...activeSidebarMenuConfig.hiddenIds],
    sectionLabels: { ...(activeSidebarMenuConfig.sectionLabels || {}) },
    submenus: clonedSubmenus,
    updatedAt: activeSidebarMenuConfig.updatedAt,
  };
}

function updateSidebarMenuConfig(values) {
  const normalized = normalizeSidebarMenuConfig({
    ...values,
    updatedAt: Date.now(),
  });
  activeSidebarMenuConfig = normalized;
  for (const targetPath of [SIDEBAR_MENU_CONFIG_FILE, SIDEBAR_MENU_CONFIG_TMP_FILE]) {
    try {
      const dir = path.dirname(targetPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(targetPath, JSON.stringify(normalized, null, 2), "utf-8");
      break;
    } catch {
      // Fallback to /tmp in read-only runtimes
    }
  }
  return getSidebarMenuConfig();
}

function resetSidebarMenuConfigDefaults() {
  const reset = normalizeSidebarMenuConfig({
    ...DEFAULT_SIDEBAR_MENU_CONFIG_VALUES,
    updatedAt: Date.now(),
  });
  activeSidebarMenuConfig = reset;
  for (const targetPath of [SIDEBAR_MENU_CONFIG_FILE, SIDEBAR_MENU_CONFIG_TMP_FILE]) {
    try {
      if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
    } catch {
      // Ignore unlink errors
    }
  }
  return getSidebarMenuConfig();
}

const DAILY_SUMMARY_CONFIG_FILE = path.resolve(process.cwd(), "data", "daily-summary-config.json");
const DAILY_SUMMARY_CONFIG_TMP_FILE = path.resolve("/tmp", "radarnba-daily-summary-config.json");

let activeDailySummaryConfig = normalizeDailySummaryConfig(DEFAULT_DAILY_SUMMARY_CONFIG);

function initDailySummaryConfigFromDisk() {
  for (const candidatePath of [DAILY_SUMMARY_CONFIG_FILE, DAILY_SUMMARY_CONFIG_TMP_FILE]) {
    try {
      if (fs.existsSync(candidatePath)) {
        const raw = fs.readFileSync(candidatePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          activeDailySummaryConfig = normalizeDailySummaryConfig(parsed);
          return;
        }
      }
    } catch {
      // Try next path
    }
  }
}
initDailySummaryConfigFromDisk();

function getDailySummaryConfig() {
  return { ...activeDailySummaryConfig };
}

function updateDailySummaryConfig(values) {
  const normalized = normalizeDailySummaryConfig({
    ...values,
    updatedAt: Date.now(),
  });
  activeDailySummaryConfig = normalized;
  for (const targetPath of [DAILY_SUMMARY_CONFIG_FILE, DAILY_SUMMARY_CONFIG_TMP_FILE]) {
    try {
      const dir = path.dirname(targetPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(targetPath, JSON.stringify(normalized, null, 2), "utf-8");
      break;
    } catch {
      // Fallback to /tmp in read-only runtimes
    }
  }
  return getDailySummaryConfig();
}

function resetDailySummaryConfigDefaults() {
  const reset = normalizeDailySummaryConfig({
    ...DEFAULT_DAILY_SUMMARY_CONFIG_VALUES,
    updatedAt: Date.now(),
  });
  activeDailySummaryConfig = reset;
  for (const targetPath of [DAILY_SUMMARY_CONFIG_FILE, DAILY_SUMMARY_CONFIG_TMP_FILE]) {
    try {
      if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
    } catch {
      // Ignore unlink errors
    }
  }
  return getDailySummaryConfig();
}

const NEWS_HUB_CONFIG_FILE = path.resolve(process.cwd(), "data", "news-hub-config.json");
const NEWS_HUB_CONFIG_TMP_FILE = path.resolve("/tmp", "radarnba-news-hub-config.json");
const NEWS_HUB_CONFIG_REDIS_KEY = "radarnba:news_hub_config:v1";

let activeNewsHubConfig = normalizeNewsHubConfig(DEFAULT_NEWS_HUB_CONFIG);

function initNewsHubConfigFromDisk() {
  for (const candidatePath of [NEWS_HUB_CONFIG_FILE, NEWS_HUB_CONFIG_TMP_FILE]) {
    try {
      if (fs.existsSync(candidatePath)) {
        const raw = fs.readFileSync(candidatePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          activeNewsHubConfig = normalizeNewsHubConfig(parsed);
          return;
        }
      }
    } catch {
      // Try next path
    }
  }
}
initNewsHubConfigFromDisk();

function getNewsHubConfig() {
  return { ...activeNewsHubConfig };
}

async function loadNewsHubConfig() {
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    try {
      const raw = await executeUpstashCommand(redisCfg, ["GET", NEWS_HUB_CONFIG_REDIS_KEY], 3000);
      if (typeof raw === "string" && raw.trim()) {
        const parsed = normalizeNewsHubConfig(JSON.parse(raw));
        if (parsed.updatedAt >= activeNewsHubConfig.updatedAt) {
          activeNewsHubConfig = parsed;
        }
      }
    } catch {
      // Fall back to disk/memory
    }
  }
  return getNewsHubConfig();
}

async function updateNewsHubConfigAsync(values) {
  const normalized = normalizeNewsHubConfig({
    ...values,
    updatedAt: Date.now(),
  });
  activeNewsHubConfig = normalized;
  for (const targetPath of [NEWS_HUB_CONFIG_FILE, NEWS_HUB_CONFIG_TMP_FILE]) {
    try {
      const dir = path.dirname(targetPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(targetPath, JSON.stringify(normalized, null, 2), "utf-8");
      break;
    } catch {
      // Fallback to /tmp
    }
  }
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    await executeUpstashCommand(redisCfg, ["SET", NEWS_HUB_CONFIG_REDIS_KEY, JSON.stringify(normalized)], 3500).catch(() => {});
  }
  return getNewsHubConfig();
}

async function resetNewsHubConfigDefaultsAsync() {
  const reset = normalizeNewsHubConfig({
    ...DEFAULT_NEWS_HUB_CONFIG_VALUES,
    updatedAt: Date.now(),
  });
  activeNewsHubConfig = reset;
  for (const targetPath of [NEWS_HUB_CONFIG_FILE, NEWS_HUB_CONFIG_TMP_FILE]) {
    try {
      if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
    } catch {
      // Ignore unlink errors
    }
  }
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    await executeUpstashCommand(redisCfg, ["SET", NEWS_HUB_CONFIG_REDIS_KEY, JSON.stringify(reset)], 3500).catch(() => {});
  }
  return getNewsHubConfig();
}

const FORM_INDEX_CONFIG_FILE = path.resolve(process.cwd(), "data", "form-index-config.json");
const FORM_INDEX_CONFIG_TMP_FILE = path.resolve("/tmp", "radarnba-form-index-config.json");

let activeFormIndexConfig = normalizeFormIndexConfig(DEFAULT_FORM_INDEX_CONFIG);

function initFormIndexConfigFromDisk() {
  for (const candidatePath of [FORM_INDEX_CONFIG_FILE, FORM_INDEX_CONFIG_TMP_FILE]) {
    try {
      if (fs.existsSync(candidatePath)) {
        const raw = fs.readFileSync(candidatePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          activeFormIndexConfig = normalizeFormIndexConfig(parsed);
          return;
        }
      }
    } catch {
      // Try next path
    }
  }
}
initFormIndexConfigFromDisk();

function getFormIndexConfig() {
  return { ...activeFormIndexConfig };
}

function updateFormIndexConfig(values) {
  const normalized = normalizeFormIndexConfig({
    ...values,
    updatedAt: Date.now(),
  });
  activeFormIndexConfig = normalized;
  for (const targetPath of [FORM_INDEX_CONFIG_FILE, FORM_INDEX_CONFIG_TMP_FILE]) {
    try {
      const dir = path.dirname(targetPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(targetPath, JSON.stringify(normalized, null, 2), "utf-8");
      break;
    } catch {
      // Fallback to /tmp in read-only runtimes
    }
  }
  return getFormIndexConfig();
}

function resetFormIndexConfigDefaults() {
  const reset = normalizeFormIndexConfig({
    ...DEFAULT_FORM_INDEX_CONFIG_VALUES,
    updatedAt: Date.now(),
  });
  activeFormIndexConfig = reset;
  for (const targetPath of [FORM_INDEX_CONFIG_FILE, FORM_INDEX_CONFIG_TMP_FILE]) {
    try {
      if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
    } catch {
      // Ignore unlink errors
    }
  }
  return getFormIndexConfig();
}

const CAREER_HIGH_PACE_CONFIG_FILE = path.resolve(process.cwd(), "data", "career-high-pace-config.json");
const CAREER_HIGH_PACE_CONFIG_TMP_FILE = path.resolve("/tmp", "radarnba-career-high-pace-config.json");
const CAREER_HIGH_PACE_REDIS_KEY = "radarnba:career-high-pace-config:v1";
const CAREER_HIGH_PACE_MEMORY_TTL_MS = 1000 * 30;

let activeCareerHighPaceConfig = normalizeCareerHighPaceConfig(DEFAULT_CAREER_HIGH_PACE_CONFIG);
let lastCareerHighPaceSyncAt = 0;

function readCareerHighPaceConfigFromDisk() {
  for (const candidatePath of [CAREER_HIGH_PACE_CONFIG_FILE, CAREER_HIGH_PACE_CONFIG_TMP_FILE]) {
    try {
      if (fs.existsSync(candidatePath)) {
        const raw = fs.readFileSync(candidatePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          return normalizeCareerHighPaceConfig(parsed);
        }
      }
    } catch {
      // Try next path
    }
  }
  return null;
}

function writeCareerHighPaceConfigToDisk(config) {
  for (const targetPath of [CAREER_HIGH_PACE_CONFIG_FILE, CAREER_HIGH_PACE_CONFIG_TMP_FILE]) {
    try {
      const dir = path.dirname(targetPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const tmp = `${targetPath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(config, null, 2), "utf-8");
      fs.renameSync(tmp, targetPath);
      return;
    } catch {
      // Fallback to /tmp in read-only runtimes
    }
  }
}

function initCareerHighPaceConfigFromDisk() {
  const fromDisk = readCareerHighPaceConfigFromDisk();
  if (fromDisk) {
    activeCareerHighPaceConfig = fromDisk;
  }
}
initCareerHighPaceConfigFromDisk();

function getCareerHighPaceConfig() {
  return {
    ...activeCareerHighPaceConfig,
    nearSingleGameMargins: { ...activeCareerHighPaceConfig.nearSingleGameMargins },
  };
}

async function loadCareerHighPaceConfig(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && lastCareerHighPaceSyncAt > 0 && now - lastCareerHighPaceSyncAt < CAREER_HIGH_PACE_MEMORY_TTL_MS) {
    return getCareerHighPaceConfig();
  }
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    try {
      const raw = await executeUpstashCommand(redisCfg, ["GET", CAREER_HIGH_PACE_REDIS_KEY], 2500);
      if (raw) {
        const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
        if (parsed && typeof parsed === "object") {
          const normalized = normalizeCareerHighPaceConfig(parsed);
          activeCareerHighPaceConfig = normalized;
          lastCareerHighPaceSyncAt = now;
          writeCareerHighPaceConfigToDisk(normalized);
          return getCareerHighPaceConfig();
        }
      }
    } catch {
      // Fallback to disk/memory
    }
  }
  const fromDisk = readCareerHighPaceConfigFromDisk();
  if (fromDisk) {
    activeCareerHighPaceConfig = fromDisk;
  }
  lastCareerHighPaceSyncAt = now;
  return getCareerHighPaceConfig();
}

function updateCareerHighPaceConfig(values) {
  const normalized = normalizeCareerHighPaceConfig({
    ...values,
    updatedAt: Date.now(),
  });
  activeCareerHighPaceConfig = normalized;
  lastCareerHighPaceSyncAt = Date.now();
  writeCareerHighPaceConfigToDisk(normalized);
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    executeUpstashCommand(redisCfg, ["SET", CAREER_HIGH_PACE_REDIS_KEY, JSON.stringify(normalized)], 3500).catch(() => {});
  }
  return getCareerHighPaceConfig();
}

async function updateCareerHighPaceConfigAsync(values) {
  const normalized = normalizeCareerHighPaceConfig({
    ...values,
    updatedAt: Date.now(),
  });
  activeCareerHighPaceConfig = normalized;
  lastCareerHighPaceSyncAt = Date.now();
  writeCareerHighPaceConfigToDisk(normalized);
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    await executeUpstashCommand(redisCfg, ["SET", CAREER_HIGH_PACE_REDIS_KEY, JSON.stringify(normalized)], 3500);
  }
  return getCareerHighPaceConfig();
}

function resetCareerHighPaceConfigDefaults() {
  const reset = normalizeCareerHighPaceConfig({
    ...DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES,
    updatedAt: Date.now(),
  });
  activeCareerHighPaceConfig = reset;
  lastCareerHighPaceSyncAt = Date.now();
  for (const targetPath of [CAREER_HIGH_PACE_CONFIG_FILE, CAREER_HIGH_PACE_CONFIG_TMP_FILE]) {
    try {
      if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
    } catch {
      // Ignore unlink errors
    }
  }
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    executeUpstashCommand(redisCfg, ["SET", CAREER_HIGH_PACE_REDIS_KEY, JSON.stringify(reset)], 3500).catch(() => {});
  }
  return getCareerHighPaceConfig();
}

async function resetCareerHighPaceConfigDefaultsAsync() {
  const reset = normalizeCareerHighPaceConfig({
    ...DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES,
    updatedAt: Date.now(),
  });
  activeCareerHighPaceConfig = reset;
  lastCareerHighPaceSyncAt = Date.now();
  for (const targetPath of [CAREER_HIGH_PACE_CONFIG_FILE, CAREER_HIGH_PACE_CONFIG_TMP_FILE]) {
    try {
      if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
    } catch {
      // Ignore unlink errors
    }
  }
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    await executeUpstashCommand(redisCfg, ["SET", CAREER_HIGH_PACE_REDIS_KEY, JSON.stringify(reset)], 3500);
  }
  return getCareerHighPaceConfig();
}

const INSPECTOR_KPI_DEFAULTS_FILE = path.resolve(process.cwd(), "data", "inspector-kpi-defaults.json");

export const DEFAULT_INSPECTOR_KPI_CONFIG = {
  playerDefaultKpiKeys: [...DEFAULT_PLAYER_NBA_KPI_KEYS],
  teamDefaultKpiKeys: [...DEFAULT_TEAM_NBA_KPI_KEYS],
};

let activeInspectorKpiConfig = {
  playerDefaultKpiKeys: [...DEFAULT_INSPECTOR_KPI_CONFIG.playerDefaultKpiKeys],
  teamDefaultKpiKeys: [...DEFAULT_INSPECTOR_KPI_CONFIG.teamDefaultKpiKeys],
  updatedAt: 0,
};

function sanitizeKpiKeyArray(rawList, fallbackList) {
  if (!Array.isArray(rawList)) return [...fallbackList];
  const seen = new Set();
  const clean = [];
  for (const item of rawList) {
    const key = String(item || "").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    clean.push(key);
    if (clean.length >= 80) break;
  }
  return clean.length > 0 ? clean : [...fallbackList];
}

function initInspectorKpiConfigFromDisk() {
  try {
    if (fs.existsSync(INSPECTOR_KPI_DEFAULTS_FILE)) {
      const raw = fs.readFileSync(INSPECTOR_KPI_DEFAULTS_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      if (parsed && (Array.isArray(parsed.playerDefaultKpiKeys) || Array.isArray(parsed.teamDefaultKpiKeys))) {
        activeInspectorKpiConfig = {
          playerDefaultKpiKeys: sanitizeKpiKeyArray(parsed.playerDefaultKpiKeys, DEFAULT_INSPECTOR_KPI_CONFIG.playerDefaultKpiKeys),
          teamDefaultKpiKeys: sanitizeKpiKeyArray(parsed.teamDefaultKpiKeys, DEFAULT_INSPECTOR_KPI_CONFIG.teamDefaultKpiKeys),
          updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0,
        };
      }
    }
  } catch {
    // Ignore disk read errors
  }
}
initInspectorKpiConfigFromDisk();

function getInspectorKpiDefaultsConfig() {
  return {
    playerDefaultKpiKeys: [...activeInspectorKpiConfig.playerDefaultKpiKeys],
    teamDefaultKpiKeys: [...activeInspectorKpiConfig.teamDefaultKpiKeys],
    updatedAt: activeInspectorKpiConfig.updatedAt,
  };
}

function updateInspectorKpiDefaultsConfig(values) {
  const updated = {
    playerDefaultKpiKeys: sanitizeKpiKeyArray(values?.playerDefaultKpiKeys, DEFAULT_INSPECTOR_KPI_CONFIG.playerDefaultKpiKeys),
    teamDefaultKpiKeys: sanitizeKpiKeyArray(values?.teamDefaultKpiKeys, DEFAULT_INSPECTOR_KPI_CONFIG.teamDefaultKpiKeys),
    updatedAt: Date.now(),
  };
  activeInspectorKpiConfig = updated;
  try {
    const dir = path.dirname(INSPECTOR_KPI_DEFAULTS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(INSPECTOR_KPI_DEFAULTS_FILE, JSON.stringify(updated, null, 2), "utf-8");
  } catch {
    // Ignore disk write errors in read-only runtimes
  }
  return getInspectorKpiDefaultsConfig();
}

function resetInspectorKpiDefaultsConfig() {
  const reset = {
    playerDefaultKpiKeys: [...DEFAULT_INSPECTOR_KPI_CONFIG.playerDefaultKpiKeys],
    teamDefaultKpiKeys: [...DEFAULT_INSPECTOR_KPI_CONFIG.teamDefaultKpiKeys],
    updatedAt: Date.now(),
  };
  activeInspectorKpiConfig = reset;
  try {
    if (fs.existsSync(INSPECTOR_KPI_DEFAULTS_FILE)) {
      fs.unlinkSync(INSPECTOR_KPI_DEFAULTS_FILE);
    }
  } catch {
    // Ignore unlink errors
  }
  return getInspectorKpiDefaultsConfig();
}

const MILESTONE_NOTIFICATIONS_REPO_FILE = path.resolve(process.cwd(), "data", "milestone-notifications-config.json");
const MILESTONE_NOTIFICATIONS_FILE = process.env.VERCEL
  ? "/tmp/radarnba-milestone-notifications-config.json"
  : MILESTONE_NOTIFICATIONS_REPO_FILE;
const MILESTONE_NOTIFICATIONS_REDIS_KEY = "radarnba:milestone-notifications:config:v1";
const MILESTONE_CONFIG_MEMORY_TTL_MS = 15_000;

const READ_ALERTS_DISK_FILE = process.env.VERCEL
  ? "/tmp/radarnba-gameday-read-alerts.json"
  : path.resolve(process.cwd(), "data", "gameday-read-alerts.json");
const READ_ALERTS_REDIS_KEY = "radarnba:gameday:read-alerts:v1";
const READ_ALERTS_MEMORY_TTL_MS = 10_000;
const MAX_PERSISTED_READ_ALERT_IDS = 1200;

const VALID_MILESTONE_TRIGGER_KEYS = new Set([
  "scoringMilestoneEnabled",
  "seasonHighPtsEnabled",
  "careerHighEnabled",
  "threePointExplosionEnabled",
  "assistExplosionEnabled",
  "reboundExplosionEnabled",
  "orebExplosionEnabled",
  "tripleDoubleEnabled",
  "twentyTwentyEnabled",
  "doubleDoubleEnabled",
  "efficiencySniperEnabled",
  "cleanPlaymakerEnabled",
  "defenseMilestoneEnabled",
  "gameScoreMilestoneEnabled",
  "plusMinusMilestoneEnabled",
  "teamBlowoutEnabled",
  "heroicBuzzerEnabled",
  "heroicOtTieEnabled",
  "heroicGameWinnerEnabled",
  "heroicLongRangeEnabled",
  "cumPointsEnabled",
  "cum3pmEnabled",
  "cumRebEnabled",
  "cumOrebEnabled",
  "cumAstEnabled",
  "cumStlEnabled",
  "cumBlkEnabled",
  "teamSeasonWinsMilestoneEnabled",
  "imminentMilestonesEnabled",
  "streakMilestoneEnabled",
  "teamWinStreakEnabled",
]);

const VALID_NBA_AVG_THRESHOLD_KEYS = new Set([
  "scoringThreshold",
  "seasonHighMinPts",
  "seasonHighMinGamesPct",
  "seasonHighMinReb",
  "seasonHighMinAst",
  "seasonHighMin3pm",
  "seasonHighMinStlBlk",
  "threePointThreshold",
  "assistExplosionThreshold",
  "reboundExplosionThreshold",
  "orebExplosionThreshold",
  "twentyTwentyPtsMin",
  "twentyTwentySecMin",
  "doubleDoubleMinPts",
  "efficiencyMinPts",
  "efficiencyMinFgPct",
  "cleanPlaymakerMinAst",
  "cleanPlaymakerMinPts",
  "defenseMinBlk",
  "defenseMinStl",
  "defenseComboMinEach",
  "gameScoreThreshold",
  "plusMinusThreshold",
  "teamMarginThreshold",
  "teamPointsThreshold",
  "seasonPointsStep",
  "season3pmStep",
  "seasonRebStep",
  "seasonOrebStep",
  "seasonAstStep",
  "seasonStlStep",
  "seasonBlkStep",
  "teamSeasonWinsStep",
]);

export const DEFAULT_MILESTONE_NOTIFICATIONS_CONFIG = {
  enabled: true,
  lookbackDays: 1,
  maxNotifications: 50,
  minSeverity: "all",
  dedupePlayerGame: true,

  scoringMilestoneEnabled: true,
  scoringThreshold: 35,
  seasonHighPtsEnabled: true,
  seasonHighMinPts: 35,
  seasonHighMinGamesPct: 35,
  seasonHighMinReb: 16,
  seasonHighMinAst: 13,
  seasonHighMin3pm: 7,
  seasonHighMinStlBlk: 5,
  careerHighEnabled: true,
  careerHighMinGames: 30,
  careerHighMinPts: 32,
  careerHighMinReb: 15,
  careerHighMinAst: 12,
  careerHighMin3pm: 7,
  careerHighMinStlBlk: 5,
  threePointExplosionEnabled: true,
  threePointThreshold: 7,
  assistExplosionEnabled: true,
  assistExplosionThreshold: 12,
  reboundExplosionEnabled: true,
  reboundExplosionThreshold: 16,
  orebExplosionEnabled: true,
  orebExplosionThreshold: 7,
  tripleDoubleEnabled: true,
  tripleDoubleMinStat: 10,
  twentyTwentyEnabled: true,
  twentyTwentyPtsMin: 20,
  twentyTwentySecMin: 15,
  doubleDoubleEnabled: false,
  doubleDoubleMinPts: 15,
  efficiencySniperEnabled: true,
  efficiencyMinPts: 25,
  efficiencyMinFgPct: 75,
  cleanPlaymakerEnabled: true,
  cleanPlaymakerMinAst: 8,
  cleanPlaymakerMinPts: 15,

  defenseMilestoneEnabled: true,
  defenseMinBlk: 5,
  defenseMinStl: 5,
  defenseComboMinEach: 3,
  gameScoreMilestoneEnabled: true,
  gameScoreThreshold: 32,
  plusMinusMilestoneEnabled: false,
  plusMinusThreshold: 25,
  teamBlowoutEnabled: true,
  teamMarginThreshold: 20,
  teamPointsThreshold: 130,

  heroicBuzzerEnabled: true,
  heroicOtTieEnabled: true,
  heroicGameWinnerEnabled: true,
  heroicGameWinnerMaxSec: 10,
  heroicLongRangeEnabled: true,
  heroicLongRangeMinFt: 38,

  cumPointsEnabled: true,
  seasonPointsStep: 500,
  cum3pmEnabled: true,
  season3pmStep: 100,
  cumRebEnabled: true,
  seasonRebStep: 200,
  cumOrebEnabled: true,
  seasonOrebStep: 75,
  cumAstEnabled: true,
  seasonAstStep: 150,
  cumStlEnabled: true,
  seasonStlStep: 40,
  cumBlkEnabled: true,
  seasonBlkStep: 40,
  teamSeasonWinsMilestoneEnabled: true,
  teamSeasonWinsStep: 15,

  imminentMilestonesEnabled: true,
  imminentOnlyTeamsPlayedThatNight: true,
  imminentPtsWithin: 15,
  imminentOtherWithin: 3,
  streakMilestoneEnabled: true,
  streakBrokenEnabled: true,
  streakAllowBothActiveAndBroken: true,
  streakCrossSeasonEnabled: true,
  streakMinGames: 8,
  teamWinStreakEnabled: true,
  teamWinStreakMin: 5,
  noGroupTriggerKeys: [
    "heroicBuzzerEnabled",
    "heroicOtTieEnabled",
    "heroicGameWinnerEnabled",
    "heroicLongRangeEnabled",
  ],
  priorityTriggerKeys: [
    "scoringMilestoneEnabled",
    "seasonHighPtsEnabled",
    "careerHighEnabled",
    "threePointExplosionEnabled",
    "assistExplosionEnabled",
    "reboundExplosionEnabled",
    "orebExplosionEnabled",
    "tripleDoubleEnabled",
    "twentyTwentyEnabled",
    "doubleDoubleEnabled",
    "efficiencySniperEnabled",
    "cleanPlaymakerEnabled",
    "defenseMilestoneEnabled",
    "gameScoreMilestoneEnabled",
    "plusMinusMilestoneEnabled",
    "teamBlowoutEnabled",
    "heroicBuzzerEnabled",
    "heroicOtTieEnabled",
    "heroicGameWinnerEnabled",
    "heroicLongRangeEnabled",
  ],
  groupingPriorityOrder: [...DEFAULT_GROUPING_PRIORITY_ORDER],
  nbaAvgAutoEnabled: true,
  nbaAvgMinGamesPct: 60,
  nbaAvgManualOverrideKeys: [],
};

let activeMilestoneNotificationsConfig = {
  ...DEFAULT_MILESTONE_NOTIFICATIONS_CONFIG,
  updatedAt: 0,
};


function sanitizeMilestoneNotificationsConfig(values) {
  const numClamp = (v, def, min, max) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return def;
    return Math.min(max, Math.max(min, Math.round(n)));
  };
  const boolVal = (v, def) => (typeof v === "boolean" ? v : def);
  const sevVal = (v, def) => (v === "all" || v === "high" || v === "epic" ? v : def);
  const d = DEFAULT_MILESTONE_NOTIFICATIONS_CONFIG;
  return {
    enabled: boolVal(values?.enabled, d.enabled),
    lookbackDays: numClamp(values?.lookbackDays, d.lookbackDays, 1, 14),
    maxNotifications: numClamp(values?.maxNotifications, d.maxNotifications, 5, 100),
    minSeverity: sevVal(values?.minSeverity, d.minSeverity),
    dedupePlayerGame: boolVal(values?.dedupePlayerGame, d.dedupePlayerGame),

    scoringMilestoneEnabled: boolVal(values?.scoringMilestoneEnabled, d.scoringMilestoneEnabled),
    scoringThreshold: numClamp(values?.scoringThreshold, d.scoringThreshold, 20, 80),
    seasonHighPtsEnabled: boolVal(values?.seasonHighPtsEnabled, d.seasonHighPtsEnabled),
    seasonHighMinPts: numClamp(values?.seasonHighMinPts, d.seasonHighMinPts, 15, 65),
    seasonHighMinGamesPct: numClamp(
      values?.seasonHighMinGamesPct ??
        (typeof values?.seasonHighMinGames === "number"
          ? Math.round(((values.seasonHighMinGames / 23) * 100) / 5) * 5
          : undefined),
      d.seasonHighMinGamesPct,
      5,
      90
    ),
    seasonHighMinReb: numClamp(values?.seasonHighMinReb, d.seasonHighMinReb, 8, 30),
    seasonHighMinAst: numClamp(values?.seasonHighMinAst, d.seasonHighMinAst, 6, 25),
    seasonHighMin3pm: numClamp(values?.seasonHighMin3pm, d.seasonHighMin3pm, 4, 16),
    seasonHighMinStlBlk: numClamp(values?.seasonHighMinStlBlk, d.seasonHighMinStlBlk, 3, 10),
    careerHighEnabled: boolVal(values?.careerHighEnabled, d.careerHighEnabled),
    careerHighMinGames: numClamp(values?.careerHighMinGames, d.careerHighMinGames, 5, 150),
    careerHighMinPts: numClamp(values?.careerHighMinPts, d.careerHighMinPts, 15, 65),
    careerHighMinReb: numClamp(values?.careerHighMinReb, d.careerHighMinReb, 8, 30),
    careerHighMinAst: numClamp(values?.careerHighMinAst, d.careerHighMinAst, 6, 25),
    careerHighMin3pm: numClamp(values?.careerHighMin3pm, d.careerHighMin3pm, 4, 16),
    careerHighMinStlBlk: numClamp(values?.careerHighMinStlBlk, d.careerHighMinStlBlk, 3, 10),
    threePointExplosionEnabled: boolVal(values?.threePointExplosionEnabled, d.threePointExplosionEnabled),
    threePointThreshold: numClamp(values?.threePointThreshold, d.threePointThreshold, 4, 16),
    assistExplosionEnabled: boolVal(values?.assistExplosionEnabled, d.assistExplosionEnabled),
    assistExplosionThreshold: numClamp(values?.assistExplosionThreshold, d.assistExplosionThreshold, 8, 25),
    reboundExplosionEnabled: boolVal(values?.reboundExplosionEnabled, d.reboundExplosionEnabled),
    reboundExplosionThreshold: numClamp(values?.reboundExplosionThreshold, d.reboundExplosionThreshold, 10, 30),
    orebExplosionEnabled: boolVal(values?.orebExplosionEnabled, d.orebExplosionEnabled),
    orebExplosionThreshold: numClamp(values?.orebExplosionThreshold, d.orebExplosionThreshold, 4, 15),
    tripleDoubleEnabled: boolVal(values?.tripleDoubleEnabled, d.tripleDoubleEnabled),
    tripleDoubleMinStat: numClamp(values?.tripleDoubleMinStat, d.tripleDoubleMinStat, 8, 15),
    twentyTwentyEnabled: boolVal(values?.twentyTwentyEnabled, d.twentyTwentyEnabled),
    twentyTwentyPtsMin: numClamp(values?.twentyTwentyPtsMin, d.twentyTwentyPtsMin, 15, 40),
    twentyTwentySecMin: numClamp(values?.twentyTwentySecMin, d.twentyTwentySecMin, 10, 25),
    doubleDoubleEnabled: boolVal(values?.doubleDoubleEnabled, d.doubleDoubleEnabled),
    doubleDoubleMinPts: numClamp(values?.doubleDoubleMinPts, d.doubleDoubleMinPts, 10, 35),
    efficiencySniperEnabled: boolVal(values?.efficiencySniperEnabled, d.efficiencySniperEnabled),
    efficiencyMinPts: numClamp(values?.efficiencyMinPts, d.efficiencyMinPts, 15, 45),
    efficiencyMinFgPct: numClamp(values?.efficiencyMinFgPct, d.efficiencyMinFgPct, 60, 95),
    cleanPlaymakerEnabled: boolVal(values?.cleanPlaymakerEnabled, d.cleanPlaymakerEnabled),
    cleanPlaymakerMinAst: numClamp(values?.cleanPlaymakerMinAst, d.cleanPlaymakerMinAst, 5, 18),
    cleanPlaymakerMinPts: numClamp(values?.cleanPlaymakerMinPts, d.cleanPlaymakerMinPts, 10, 35),

    defenseMilestoneEnabled: boolVal(values?.defenseMilestoneEnabled, d.defenseMilestoneEnabled),
    defenseMinBlk: numClamp(values?.defenseMinBlk, d.defenseMinBlk, 3, 12),
    defenseMinStl: numClamp(values?.defenseMinStl, d.defenseMinStl, 3, 12),
    defenseComboMinEach: numClamp(values?.defenseComboMinEach, d.defenseComboMinEach, 2, 6),
    gameScoreMilestoneEnabled: boolVal(values?.gameScoreMilestoneEnabled, d.gameScoreMilestoneEnabled),
    gameScoreThreshold: numClamp(values?.gameScoreThreshold, d.gameScoreThreshold, 25, 60),
    plusMinusMilestoneEnabled: boolVal(values?.plusMinusMilestoneEnabled, d.plusMinusMilestoneEnabled),
    plusMinusThreshold: numClamp(values?.plusMinusThreshold, d.plusMinusThreshold, 15, 45),
    teamBlowoutEnabled: boolVal(values?.teamBlowoutEnabled, d.teamBlowoutEnabled),
    teamMarginThreshold: numClamp(values?.teamMarginThreshold, d.teamMarginThreshold, 15, 50),
    teamPointsThreshold: numClamp(values?.teamPointsThreshold, d.teamPointsThreshold, 120, 165),

    heroicBuzzerEnabled: boolVal(values?.heroicBuzzerEnabled, d.heroicBuzzerEnabled),
    heroicOtTieEnabled: boolVal(values?.heroicOtTieEnabled, d.heroicOtTieEnabled),
    heroicGameWinnerEnabled: boolVal(values?.heroicGameWinnerEnabled, d.heroicGameWinnerEnabled),
    heroicGameWinnerMaxSec: numClamp(values?.heroicGameWinnerMaxSec, d.heroicGameWinnerMaxSec, 1, 24),
    heroicLongRangeEnabled: boolVal(values?.heroicLongRangeEnabled, d.heroicLongRangeEnabled),
    heroicLongRangeMinFt: numClamp(values?.heroicLongRangeMinFt, d.heroicLongRangeMinFt, 20, 75),

    cumPointsEnabled: boolVal(values?.cumPointsEnabled, d.cumPointsEnabled),
    seasonPointsStep: numClamp(values?.seasonPointsStep, d.seasonPointsStep, 200, 1000),
    cum3pmEnabled: boolVal(values?.cum3pmEnabled, d.cum3pmEnabled),
    season3pmStep: numClamp(values?.season3pmStep, d.season3pmStep, 25, 200),
    cumRebEnabled: boolVal(values?.cumRebEnabled, d.cumRebEnabled),
    seasonRebStep: numClamp(values?.seasonRebStep, d.seasonRebStep, 100, 500),
    cumOrebEnabled: boolVal(values?.cumOrebEnabled, d.cumOrebEnabled),
    seasonOrebStep: numClamp(values?.seasonOrebStep, d.seasonOrebStep, 25, 200),
    cumAstEnabled: boolVal(values?.cumAstEnabled, d.cumAstEnabled),
    seasonAstStep: numClamp(values?.seasonAstStep, d.seasonAstStep, 100, 500),
    cumStlEnabled: boolVal(values?.cumStlEnabled, d.cumStlEnabled),
    seasonStlStep: numClamp(values?.seasonStlStep, d.seasonStlStep, 15, 100),
    cumBlkEnabled: boolVal(values?.cumBlkEnabled, d.cumBlkEnabled),
    seasonBlkStep: numClamp(values?.seasonBlkStep, d.seasonBlkStep, 15, 100),
    teamSeasonWinsMilestoneEnabled: boolVal(values?.teamSeasonWinsMilestoneEnabled, d.teamSeasonWinsMilestoneEnabled),
    teamSeasonWinsStep: numClamp(values?.teamSeasonWinsStep, d.teamSeasonWinsStep, 5, 25),

    imminentMilestonesEnabled: boolVal(values?.imminentMilestonesEnabled, d.imminentMilestonesEnabled),
    imminentOnlyTeamsPlayedThatNight: boolVal(values?.imminentOnlyTeamsPlayedThatNight, d.imminentOnlyTeamsPlayedThatNight),
    imminentPtsWithin: numClamp(values?.imminentPtsWithin, d.imminentPtsWithin, 5, 60),
    imminentOtherWithin: numClamp(values?.imminentOtherWithin, d.imminentOtherWithin, 1, 15),
    streakMilestoneEnabled: boolVal(values?.streakMilestoneEnabled, d.streakMilestoneEnabled),
    streakBrokenEnabled: boolVal(values?.streakBrokenEnabled, d.streakBrokenEnabled),
    streakAllowBothActiveAndBroken: boolVal(values?.streakAllowBothActiveAndBroken, d.streakAllowBothActiveAndBroken),
    streakCrossSeasonEnabled: boolVal(values?.streakCrossSeasonEnabled, d.streakCrossSeasonEnabled),
    streakMinGames: numClamp(values?.streakMinGames, d.streakMinGames, 0, 25),
    teamWinStreakEnabled: boolVal(values?.teamWinStreakEnabled, d.teamWinStreakEnabled),
    teamWinStreakMin: numClamp(values?.teamWinStreakMin, d.teamWinStreakMin, 0, 25),
    noGroupTriggerKeys: Array.isArray(values?.noGroupTriggerKeys)
      ? [...new Set(values.noGroupTriggerKeys.map((k) => String(k || "").trim()).filter((k) => VALID_MILESTONE_TRIGGER_KEYS.has(k)))]
      : [...d.noGroupTriggerKeys],
    priorityTriggerKeys: Array.isArray(values?.priorityTriggerKeys)
      ? [...new Set(values.priorityTriggerKeys.map((k) => String(k || "").trim()).filter((k) => VALID_MILESTONE_TRIGGER_KEYS.has(k)))]
      : [...d.priorityTriggerKeys],
    groupingPriorityOrder: sanitizeGroupingPriorityOrder(values?.groupingPriorityOrder),
    nbaAvgAutoEnabled: boolVal(values?.nbaAvgAutoEnabled, d.nbaAvgAutoEnabled),
    nbaAvgMinGamesPct: numClamp(values?.nbaAvgMinGamesPct, d.nbaAvgMinGamesPct, 10, 90),
    nbaAvgManualOverrideKeys: Array.isArray(values?.nbaAvgManualOverrideKeys)
      ? [...new Set(values.nbaAvgManualOverrideKeys.map((k) => String(k || "").trim()).filter((k) => VALID_NBA_AVG_THRESHOLD_KEYS.has(k)))]
      : [...d.nbaAvgManualOverrideKeys],
  };
}

let lastMilestoneConfigSyncAt = 0;
let inflightMilestoneConfigLoad = null;

function readMilestoneConfigFromDisk() {
  const candidates =
    MILESTONE_NOTIFICATIONS_FILE === MILESTONE_NOTIFICATIONS_REPO_FILE
      ? [MILESTONE_NOTIFICATIONS_FILE]
      : [MILESTONE_NOTIFICATIONS_FILE, MILESTONE_NOTIFICATIONS_REPO_FILE];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          return {
            ...sanitizeMilestoneNotificationsConfig(parsed),
            updatedAt: typeof parsed.updatedAt === "number" && Number.isFinite(parsed.updatedAt) ? parsed.updatedAt : 0,
          };
        }
      }
    } catch {
      // Ignore disk read errors
    }
  }
  return null;
}

function writeMilestoneConfigToDisk(cfg) {
  const targets =
    MILESTONE_NOTIFICATIONS_FILE === MILESTONE_NOTIFICATIONS_REPO_FILE
      ? [MILESTONE_NOTIFICATIONS_FILE, "/tmp/radarnba-milestone-notifications-config.json"]
      : [MILESTONE_NOTIFICATIONS_FILE];
  for (const filePath of targets) {
    try {
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const tmp = `${filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2), "utf-8");
      fs.renameSync(tmp, filePath);
      return;
    } catch {
      // Fallback to next path on read-only serverless runtimes
    }
  }
}

function initMilestoneNotificationsConfigFromDisk() {
  const fromDisk = readMilestoneConfigFromDisk();
  if (fromDisk) {
    activeMilestoneNotificationsConfig = fromDisk;
  }
}
initMilestoneNotificationsConfigFromDisk();

function getMilestoneNotificationsConfig() {
  return { ...activeMilestoneNotificationsConfig };
}

async function loadMilestoneNotificationsConfig(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && lastMilestoneConfigSyncAt > 0 && now - lastMilestoneConfigSyncAt < MILESTONE_CONFIG_MEMORY_TTL_MS) {
    return { ...activeMilestoneNotificationsConfig };
  }
  if (!forceRefresh && inflightMilestoneConfigLoad) {
    const res = await inflightMilestoneConfigLoad;
    return { ...res };
  }
  const loader = (async () => {
    const redisCfg = getRedisRestConfig();
    if (redisCfg) {
      try {
        const raw = await executeUpstashCommand(redisCfg, ["GET", MILESTONE_NOTIFICATIONS_REDIS_KEY], 2500);
        if (raw) {
          const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
          if (parsed && typeof parsed === "object") {
            const normalized = {
              ...sanitizeMilestoneNotificationsConfig(parsed),
              updatedAt: typeof parsed.updatedAt === "number" && Number.isFinite(parsed.updatedAt) ? parsed.updatedAt : Date.now(),
            };
            activeMilestoneNotificationsConfig = normalized;
            lastMilestoneConfigSyncAt = Date.now();
            writeMilestoneConfigToDisk(normalized);
            return normalized;
          }
        }
      } catch {
        // Fall back to disk or in-memory value
      }
    }
    const fromDisk = readMilestoneConfigFromDisk();
    if (fromDisk) {
      activeMilestoneNotificationsConfig = fromDisk;
    }
    lastMilestoneConfigSyncAt = Date.now();
    return activeMilestoneNotificationsConfig;
  })();
  inflightMilestoneConfigLoad = loader;
  try {
    const resolved = await loader;
    return { ...resolved };
  } finally {
    if (inflightMilestoneConfigLoad === loader) {
      inflightMilestoneConfigLoad = null;
    }
  }
}

function updateMilestoneNotificationsConfig(values) {
  const updated = {
    ...sanitizeMilestoneNotificationsConfig(values),
    updatedAt: Date.now(),
  };
  activeMilestoneNotificationsConfig = updated;
  lastMilestoneConfigSyncAt = Date.now();
  milestoneNotificationsCache.value = null;
  writeMilestoneConfigToDisk(updated);
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    executeUpstashCommand(redisCfg, ["SET", MILESTONE_NOTIFICATIONS_REDIS_KEY, JSON.stringify(updated)], 3500).catch(() => {});
  }
  return { ...activeMilestoneNotificationsConfig };
}

async function updateMilestoneNotificationsConfigAsync(values) {
  const updated = {
    ...sanitizeMilestoneNotificationsConfig(values),
    updatedAt: Date.now(),
  };
  activeMilestoneNotificationsConfig = updated;
  lastMilestoneConfigSyncAt = Date.now();
  milestoneNotificationsCache.value = null;
  writeMilestoneConfigToDisk(updated);
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    await executeUpstashCommand(redisCfg, ["SET", MILESTONE_NOTIFICATIONS_REDIS_KEY, JSON.stringify(updated)], 3500);
  }
  return { ...activeMilestoneNotificationsConfig };
}

function resetMilestoneNotificationsConfigDefaults() {
  const reset = {
    ...DEFAULT_MILESTONE_NOTIFICATIONS_CONFIG,
    updatedAt: Date.now(),
  };
  activeMilestoneNotificationsConfig = reset;
  lastMilestoneConfigSyncAt = Date.now();
  milestoneNotificationsCache.value = null;
  writeMilestoneConfigToDisk(reset);
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    executeUpstashCommand(redisCfg, ["SET", MILESTONE_NOTIFICATIONS_REDIS_KEY, JSON.stringify(reset)], 3500).catch(() => {});
  }
  return { ...activeMilestoneNotificationsConfig };
}

async function resetMilestoneNotificationsConfigDefaultsAsync() {
  const reset = {
    ...DEFAULT_MILESTONE_NOTIFICATIONS_CONFIG,
    updatedAt: Date.now(),
  };
  activeMilestoneNotificationsConfig = reset;
  lastMilestoneConfigSyncAt = Date.now();
  milestoneNotificationsCache.value = null;
  writeMilestoneConfigToDisk(reset);
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    await executeUpstashCommand(redisCfg, ["SET", MILESTONE_NOTIFICATIONS_REDIS_KEY, JSON.stringify(reset)], 3500);
  }
  return { ...activeMilestoneNotificationsConfig };
}

let activeReadAlertsState = { readIds: [], updatedAt: 0 };
let lastReadAlertsSyncAt = 0;

function normalizeReadAlertIdsList(rawList) {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set();
  const ordered = [];
  for (const rawItem of rawList) {
    const clean = typeof rawItem === "string" ? rawItem.trim() : "";
    if (!clean || clean.length > 120) continue;
    if (seen.has(clean)) continue;
    seen.add(clean);
    ordered.push(clean);
  }
  return ordered.length > MAX_PERSISTED_READ_ALERT_IDS
    ? ordered.slice(-MAX_PERSISTED_READ_ALERT_IDS)
    : ordered;
}

function readReadAlertsStateFromDisk() {
  const candidates = [READ_ALERTS_DISK_FILE, "/tmp/radarnba-gameday-read-alerts.json"];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          return {
            readIds: normalizeReadAlertIdsList(parsed.readIds),
            updatedAt: typeof parsed.updatedAt === "number" && Number.isFinite(parsed.updatedAt) ? parsed.updatedAt : 0,
          };
        }
      }
    } catch {
      // Ignore disk read errors
    }
  }
  return null;
}

function writeReadAlertsStateToDisk(state) {
  const targets =
    READ_ALERTS_DISK_FILE === "/tmp/radarnba-gameday-read-alerts.json"
      ? [READ_ALERTS_DISK_FILE]
      : [READ_ALERTS_DISK_FILE, "/tmp/radarnba-gameday-read-alerts.json"];
  for (const filePath of targets) {
    try {
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const tmp = `${filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2), "utf-8");
      fs.renameSync(tmp, filePath);
      return;
    } catch {
      // Ignore read-only disk errors
    }
  }
}

function initReadAlertsStateFromDisk() {
  const fromDisk = readReadAlertsStateFromDisk();
  if (fromDisk) {
    activeReadAlertsState = fromDisk;
  }
}
initReadAlertsStateFromDisk();

async function loadReadAlertsState(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && lastReadAlertsSyncAt > 0 && now - lastReadAlertsSyncAt < READ_ALERTS_MEMORY_TTL_MS) {
    return { readIds: [...activeReadAlertsState.readIds], updatedAt: activeReadAlertsState.updatedAt };
  }
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    try {
      const raw = await executeUpstashCommand(redisCfg, ["GET", READ_ALERTS_REDIS_KEY], 2500);
      if (raw) {
        const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
        if (parsed && typeof parsed === "object") {
          const normalized = {
            readIds: normalizeReadAlertIdsList(parsed.readIds),
            updatedAt: typeof parsed.updatedAt === "number" && Number.isFinite(parsed.updatedAt) ? parsed.updatedAt : Date.now(),
          };
          activeReadAlertsState = normalized;
          lastReadAlertsSyncAt = now;
          writeReadAlertsStateToDisk(normalized);
          return { readIds: [...normalized.readIds], updatedAt: normalized.updatedAt };
        }
      }
    } catch {
      // Fall back to disk/memory
    }
  }
  const fromDisk = readReadAlertsStateFromDisk();
  if (fromDisk) {
    activeReadAlertsState = fromDisk;
  }
  lastReadAlertsSyncAt = now;
  return { readIds: [...activeReadAlertsState.readIds], updatedAt: activeReadAlertsState.updatedAt };
}

async function updateReadAlertsState(input) {
  const current = await loadReadAlertsState(true);
  const removeSet = new Set(normalizeReadAlertIdsList(input?.remove || []));
  const addList = normalizeReadAlertIdsList(input?.add || []);
  const addSet = new Set(addList);
  const retained = current.readIds.filter((id) => !removeSet.has(id) && !addSet.has(id));
  const merged = normalizeReadAlertIdsList([...retained, ...addList.filter((id) => !removeSet.has(id))]);
  const nextState = {
    readIds: merged,
    updatedAt: Date.now(),
  };
  activeReadAlertsState = nextState;
  lastReadAlertsSyncAt = Date.now();
  writeReadAlertsStateToDisk(nextState);
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    await executeUpstashCommand(redisCfg, ["SET", READ_ALERTS_REDIS_KEY, JSON.stringify(nextState)], 3500);
  }
  return { readIds: [...nextState.readIds], updatedAt: nextState.updatedAt };
}

const GAMEDAY_LAYOUT_CONFIG_FILE = path.resolve(process.cwd(), "data", "gameday-layout-config.json");
const GAMEDAY_LAYOUT_CONFIG_TMP_FILE = path.resolve("/tmp", "radarnba-gameday-layout-config.json");
const GAMEDAY_LAYOUT_REDIS_KEY = "radarnba:gameday:layout:v1";
const GAMEDAY_LAYOUT_MEMORY_TTL_MS = 15000;

let activeGamedayLayoutConfig = normalizeGamedayLayoutConfig(DEFAULT_GAMEDAY_LAYOUT_CONFIG);
let lastGamedayLayoutSyncAt = 0;

function readGamedayLayoutConfigFromDisk() {
  const candidates = [GAMEDAY_LAYOUT_CONFIG_FILE, GAMEDAY_LAYOUT_CONFIG_TMP_FILE];
  for (const candidatePath of candidates) {
    try {
      if (fs.existsSync(candidatePath)) {
        const raw = fs.readFileSync(candidatePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          return normalizeGamedayLayoutConfig(parsed);
        }
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

function writeGamedayLayoutConfigToDisk(config) {
  for (const targetPath of [GAMEDAY_LAYOUT_CONFIG_FILE, GAMEDAY_LAYOUT_CONFIG_TMP_FILE]) {
    try {
      const dir = path.dirname(targetPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const tmp = `${targetPath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(config, null, 2), "utf-8");
      fs.renameSync(tmp, targetPath);
      return;
    } catch {
      // Fallback to /tmp in read-only runtimes
    }
  }
}

function initGamedayLayoutConfigFromDisk() {
  const fromDisk = readGamedayLayoutConfigFromDisk();
  if (fromDisk) {
    activeGamedayLayoutConfig = fromDisk;
  }
}
initGamedayLayoutConfigFromDisk();

function getGamedayLayoutConfig() {
  return normalizeGamedayLayoutConfig(activeGamedayLayoutConfig);
}

async function loadGamedayLayoutConfig(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && lastGamedayLayoutSyncAt > 0 && now - lastGamedayLayoutSyncAt < GAMEDAY_LAYOUT_MEMORY_TTL_MS) {
    return getGamedayLayoutConfig();
  }
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    try {
      const raw = await executeUpstashCommand(redisCfg, ["GET", GAMEDAY_LAYOUT_REDIS_KEY], 2500);
      if (raw) {
        const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
        if (parsed && typeof parsed === "object") {
          const normalized = normalizeGamedayLayoutConfig(parsed);
          activeGamedayLayoutConfig = normalized;
          lastGamedayLayoutSyncAt = now;
          writeGamedayLayoutConfigToDisk(normalized);
          return getGamedayLayoutConfig();
        }
      }
    } catch {
      // Fallback to disk/memory
    }
  }
  const fromDisk = readGamedayLayoutConfigFromDisk();
  if (fromDisk) {
    activeGamedayLayoutConfig = fromDisk;
  }
  lastGamedayLayoutSyncAt = now;
  return getGamedayLayoutConfig();
}

async function updateGamedayLayoutConfigAsync(values) {
  const normalized = normalizeGamedayLayoutConfig({
    ...values,
    updatedAt: Date.now(),
  });
  activeGamedayLayoutConfig = normalized;
  lastGamedayLayoutSyncAt = Date.now();
  writeGamedayLayoutConfigToDisk(normalized);
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    await executeUpstashCommand(redisCfg, ["SET", GAMEDAY_LAYOUT_REDIS_KEY, JSON.stringify(normalized)], 3500);
  }
  return getGamedayLayoutConfig();
}

async function resetGamedayLayoutConfigDefaultsAsync() {
  const reset = normalizeGamedayLayoutConfig({
    ...DEFAULT_GAMEDAY_LAYOUT_CONFIG_VALUES,
    updatedAt: Date.now(),
  });
  activeGamedayLayoutConfig = reset;
  lastGamedayLayoutSyncAt = Date.now();
  for (const targetPath of [GAMEDAY_LAYOUT_CONFIG_FILE, GAMEDAY_LAYOUT_CONFIG_TMP_FILE]) {
    try {
      if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
    } catch {
      // Ignore unlink errors
    }
  }
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    await executeUpstashCommand(redisCfg, ["SET", GAMEDAY_LAYOUT_REDIS_KEY, JSON.stringify(reset)], 3500);
  }
  return getGamedayLayoutConfig();
}

export function normalizeThresholdsConfig(raw) {
  return {
    ...DEFAULT_GAMEDAY_THRESHOLDS,
    ...(raw && typeof raw === "object" ? raw : {}),
    explosionCategoryOrder: normalizeExplosionCategoryOrder(raw?.explosionCategoryOrder),
  };
}

const GAMES_CONFIG_FILE = path.resolve(process.cwd(), "data", "games-config.json");
const GAMES_CONFIG_TMP_FILE = path.resolve("/tmp", "radarnba-games-config.json");
const GAMES_CONFIG_REDIS_KEY = "radarnba:games-config:v1";
const GAMES_CONFIG_MEMORY_TTL_MS = 1000 * 30;

let activeGamesConfig = normalizeGamesConfig(DEFAULT_GAMES_CONFIG);
let lastGamesConfigSyncAt = 0;

function readGamesConfigFromDisk() {
  for (const candidatePath of [GAMES_CONFIG_FILE, GAMES_CONFIG_TMP_FILE]) {
    try {
      if (fs.existsSync(candidatePath)) {
        const raw = fs.readFileSync(candidatePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          return normalizeGamesConfig(parsed);
        }
      }
    } catch {
      // Try next path
    }
  }
  return null;
}

function writeGamesConfigToDisk(config) {
  for (const targetPath of [GAMES_CONFIG_FILE, GAMES_CONFIG_TMP_FILE]) {
    try {
      const dir = path.dirname(targetPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const tmp = `${targetPath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(config, null, 2), "utf-8");
      fs.renameSync(tmp, targetPath);
      return;
    } catch {
      // Fallback to /tmp in read-only runtimes
    }
  }
}

function initGamesConfigFromDisk() {
  const fromDisk = readGamesConfigFromDisk();
  if (fromDisk) {
    activeGamesConfig = fromDisk;
  }
}
initGamesConfigFromDisk();

function getGamesConfig() {
  return { ...activeGamesConfig };
}

async function loadGamesConfig(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && lastGamesConfigSyncAt > 0 && now - lastGamesConfigSyncAt < GAMES_CONFIG_MEMORY_TTL_MS) {
    return getGamesConfig();
  }
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    try {
      const raw = await executeUpstashCommand(redisCfg, ["GET", GAMES_CONFIG_REDIS_KEY], 2500);
      if (raw) {
        const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
        if (parsed && typeof parsed === "object") {
          const normalized = normalizeGamesConfig(parsed);
          activeGamesConfig = normalized;
          lastGamesConfigSyncAt = now;
          writeGamesConfigToDisk(normalized);
          return getGamesConfig();
        }
      }
    } catch {
      // Fallback to disk/memory
    }
  }
  const fromDisk = readGamesConfigFromDisk();
  if (fromDisk) {
    activeGamesConfig = fromDisk;
  }
  lastGamesConfigSyncAt = now;
  return getGamesConfig();
}

async function updateGamesConfigAsync(values) {
  const normalized = normalizeGamesConfig({
    ...values,
    updatedAt: Date.now(),
  });
  activeGamesConfig = normalized;
  lastGamesConfigSyncAt = Date.now();
  writeGamesConfigToDisk(normalized);
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    await executeUpstashCommand(redisCfg, ["SET", GAMES_CONFIG_REDIS_KEY, JSON.stringify(normalized)], 3500);
  }
  return getGamesConfig();
}

async function resetGamesConfigDefaultsAsync() {
  const reset = normalizeGamesConfig({
    ...DEFAULT_GAMES_CONFIG_VALUES,
    updatedAt: Date.now(),
  });
  activeGamesConfig = reset;
  lastGamesConfigSyncAt = Date.now();
  for (const targetPath of [GAMES_CONFIG_FILE, GAMES_CONFIG_TMP_FILE]) {
    try {
      if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
    } catch {
      // Ignore unlink errors
    }
  }
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    await executeUpstashCommand(redisCfg, ["SET", GAMES_CONFIG_REDIS_KEY, JSON.stringify(reset)], 3500);
  }
  return getGamesConfig();
}

const ADMIN_MENU_ORDER_FILE = path.resolve(process.cwd(), "data", "admin-menu-order.json");
const ADMIN_MENU_ORDER_TMP_FILE = path.resolve("/tmp", "radarnba-admin-menu-order.json");
const ADMIN_MENU_ORDER_REDIS_KEY = "radarnba:admin-menu-order:v1";
const ADMIN_MENU_ORDER_MEMORY_TTL_MS = 1000 * 30;

let activeAdminMenuOrderConfig = normalizeAdminMenuOrderConfig(DEFAULT_ADMIN_MENU_ORDER_CONFIG);
let lastAdminMenuOrderSyncAt = 0;

function readAdminMenuOrderFromDisk() {
  for (const candidatePath of [ADMIN_MENU_ORDER_FILE, ADMIN_MENU_ORDER_TMP_FILE]) {
    try {
      if (fs.existsSync(candidatePath)) {
        const raw = fs.readFileSync(candidatePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          return normalizeAdminMenuOrderConfig(parsed);
        }
      }
    } catch {
      // Try next path
    }
  }
  return null;
}

function writeAdminMenuOrderToDisk(config) {
  for (const targetPath of [ADMIN_MENU_ORDER_FILE, ADMIN_MENU_ORDER_TMP_FILE]) {
    try {
      const dir = path.dirname(targetPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const tmp = `${targetPath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(config, null, 2), "utf-8");
      fs.renameSync(tmp, targetPath);
      return;
    } catch {
      // Fallback to /tmp in read-only runtimes
    }
  }
}

function initAdminMenuOrderFromDisk() {
  const fromDisk = readAdminMenuOrderFromDisk();
  if (fromDisk) {
    activeAdminMenuOrderConfig = fromDisk;
  }
}
initAdminMenuOrderFromDisk();

function getAdminMenuOrderConfig() {
  return {
    order: [...activeAdminMenuOrderConfig.order],
    updatedAt: activeAdminMenuOrderConfig.updatedAt,
  };
}

async function loadAdminMenuOrderConfig(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && lastAdminMenuOrderSyncAt > 0 && now - lastAdminMenuOrderSyncAt < ADMIN_MENU_ORDER_MEMORY_TTL_MS) {
    return getAdminMenuOrderConfig();
  }
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    try {
      const raw = await executeUpstashCommand(redisCfg, ["GET", ADMIN_MENU_ORDER_REDIS_KEY], 2500);
      if (raw) {
        const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
        if (parsed && typeof parsed === "object") {
          const normalized = normalizeAdminMenuOrderConfig(parsed);
          activeAdminMenuOrderConfig = normalized;
          lastAdminMenuOrderSyncAt = now;
          writeAdminMenuOrderToDisk(normalized);
          return getAdminMenuOrderConfig();
        }
      }
    } catch {
      // Fallback to disk/memory
    }
  }
  const fromDisk = readAdminMenuOrderFromDisk();
  if (fromDisk) {
    activeAdminMenuOrderConfig = fromDisk;
  }
  lastAdminMenuOrderSyncAt = now;
  return getAdminMenuOrderConfig();
}

async function updateAdminMenuOrderConfigAsync(values) {
  const normalized = normalizeAdminMenuOrderConfig({
    order: values?.order,
    updatedAt: Date.now(),
  });
  activeAdminMenuOrderConfig = normalized;
  lastAdminMenuOrderSyncAt = Date.now();
  writeAdminMenuOrderToDisk(normalized);
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    await executeUpstashCommand(redisCfg, ["SET", ADMIN_MENU_ORDER_REDIS_KEY, JSON.stringify(normalized)], 3500);
  }
  return getAdminMenuOrderConfig();
}

async function resetAdminMenuOrderConfigDefaultsAsync() {
  const reset = normalizeAdminMenuOrderConfig({
    order: [...DEFAULT_ADMIN_MENU_ORDER],
    updatedAt: Date.now(),
  });
  activeAdminMenuOrderConfig = reset;
  lastAdminMenuOrderSyncAt = Date.now();
  for (const targetPath of [ADMIN_MENU_ORDER_FILE, ADMIN_MENU_ORDER_TMP_FILE]) {
    try {
      if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
    } catch {
      // Ignore unlink errors
    }
  }
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    await executeUpstashCommand(redisCfg, ["SET", ADMIN_MENU_ORDER_REDIS_KEY, JSON.stringify(reset)], 3500);
  }
  return getAdminMenuOrderConfig();
}

export {
  DEFAULT_AUTO_STREAKS_CONFIG_VALUES,
  DEFAULT_SIDEBAR_MENU_CONFIG_VALUES,
  DEFAULT_DAILY_SUMMARY_CONFIG_VALUES,
  DEFAULT_NEWS_HUB_CONFIG_VALUES,
  DEFAULT_FORM_INDEX_CONFIG_VALUES,
  DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES,
  DEFAULT_GAMEDAY_LAYOUT_CONFIG_VALUES,
  DEFAULT_GAMES_CONFIG_VALUES,
  getAutoStreaksConfig,
  updateAutoStreaksConfig,
  resetAutoStreaksConfigDefaults,
  normalizeExplosionCategoryOrder,
  getGamedayThresholdsConfig,
  updateGamedayThresholdsConfig,
  resetGamedayThresholdsConfigDefaults,
  getWebFeatureFlags,
  updateWebFeatureFlags,
  getExperienceMetricsConfig,
  updateExperienceMetricsConfig,
  resetExperienceMetricsConfigDefaults,
  getSidebarMenuConfig,
  updateSidebarMenuConfig,
  resetSidebarMenuConfigDefaults,
  getAdminMenuOrderConfig,
  loadAdminMenuOrderConfig,
  updateAdminMenuOrderConfigAsync,
  resetAdminMenuOrderConfigDefaultsAsync,
  getDailySummaryConfig,
  updateDailySummaryConfig,
  resetDailySummaryConfigDefaults,
  getNewsHubConfig,
  loadNewsHubConfig,
  updateNewsHubConfigAsync,
  resetNewsHubConfigDefaultsAsync,
  getFormIndexConfig,
  updateFormIndexConfig,
  resetFormIndexConfigDefaults,
  getCareerHighPaceConfig,
  loadCareerHighPaceConfig,
  updateCareerHighPaceConfig,
  updateCareerHighPaceConfigAsync,
  resetCareerHighPaceConfigDefaults,
  resetCareerHighPaceConfigDefaultsAsync,
  getGamedayLayoutConfig,
  loadGamedayLayoutConfig,
  updateGamedayLayoutConfigAsync,
  resetGamedayLayoutConfigDefaultsAsync,
  getGamesConfig,
  loadGamesConfig,
  updateGamesConfigAsync,
  resetGamesConfigDefaultsAsync,
  getInspectorKpiDefaultsConfig,
  updateInspectorKpiDefaultsConfig,
  resetInspectorKpiDefaultsConfig,
  sanitizeMilestoneNotificationsConfig,
  getMilestoneNotificationsConfig,
  loadMilestoneNotificationsConfig,
  updateMilestoneNotificationsConfig,
  updateMilestoneNotificationsConfigAsync,
  resetMilestoneNotificationsConfigDefaults,
  resetMilestoneNotificationsConfigDefaultsAsync,
  loadReadAlertsState,
  updateReadAlertsState,
};
