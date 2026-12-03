// @ts-nocheck
import fs from "fs";
import path from "path";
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
  return {
    groups: activeSidebarMenuConfig.groups.map((g) => ({
      id: g.id,
      label: g.label,
      itemIds: [...g.itemIds],
    })),
    hiddenIds: [...activeSidebarMenuConfig.hiddenIds],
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

const MILESTONE_NOTIFICATIONS_FILE = path.resolve(process.cwd(), "data", "milestone-notifications-config.json");

export const DEFAULT_MILESTONE_NOTIFICATIONS_CONFIG = {
  enabled: true,
  lookbackDays: 2,
  maxNotifications: 40,
  minSeverity: "all",
  dedupePlayerGame: true,

  scoringMilestoneEnabled: true,
  scoringThreshold: 40,
  seasonHighPtsEnabled: true,
  seasonHighMinPts: 35,
  seasonHighMinGames: 8,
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
  threePointThreshold: 8,
  assistExplosionEnabled: true,
  assistExplosionThreshold: 14,
  reboundExplosionEnabled: true,
  reboundExplosionThreshold: 18,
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
  gameScoreThreshold: 38,
  plusMinusMilestoneEnabled: false,
  plusMinusThreshold: 25,
  teamBlowoutEnabled: true,
  teamMarginThreshold: 25,
  teamPointsThreshold: 135,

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
  seasonOrebStep: 50,
  cumAstEnabled: true,
  seasonAstStep: 150,
  cumStlEnabled: true,
  seasonStlStep: 30,
  cumBlkEnabled: true,
  seasonBlkStep: 30,
  teamSeasonWinsMilestoneEnabled: true,
  teamSeasonWinsStep: 10,

  imminentMilestonesEnabled: true,
  imminentPtsWithin: 15,
  imminentOtherWithin: 3,
  streakMilestoneEnabled: true,
  streakBrokenEnabled: true,
  streakMinGames: 0,
  teamWinStreakEnabled: true,
  teamWinStreakMin: 0,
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
    seasonHighMinGames: numClamp(values?.seasonHighMinGames, d.seasonHighMinGames, 2, 30),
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
    imminentPtsWithin: numClamp(values?.imminentPtsWithin, d.imminentPtsWithin, 5, 60),
    imminentOtherWithin: numClamp(values?.imminentOtherWithin, d.imminentOtherWithin, 1, 15),
    streakMilestoneEnabled: boolVal(values?.streakMilestoneEnabled, d.streakMilestoneEnabled),
    streakBrokenEnabled: boolVal(values?.streakBrokenEnabled, d.streakBrokenEnabled),
    streakMinGames: numClamp(values?.streakMinGames, d.streakMinGames, 0, 25),
    teamWinStreakEnabled: boolVal(values?.teamWinStreakEnabled, d.teamWinStreakEnabled),
    teamWinStreakMin: numClamp(values?.teamWinStreakMin, d.teamWinStreakMin, 0, 25),
  };
}

function initMilestoneNotificationsConfigFromDisk() {
  try {
    if (fs.existsSync(MILESTONE_NOTIFICATIONS_FILE)) {
      const raw = fs.readFileSync(MILESTONE_NOTIFICATIONS_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        activeMilestoneNotificationsConfig = {
          ...sanitizeMilestoneNotificationsConfig(parsed),
          updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0,
        };
      }
    }
  } catch {
    // Ignore disk read errors
  }
}
initMilestoneNotificationsConfigFromDisk();

function getMilestoneNotificationsConfig() {
  return { ...activeMilestoneNotificationsConfig };
}

function updateMilestoneNotificationsConfig(values) {
  const updated = {
    ...sanitizeMilestoneNotificationsConfig(values),
    updatedAt: Date.now(),
  };
  activeMilestoneNotificationsConfig = updated;
  milestoneNotificationsCache.value = null;
  try {
    const dir = path.dirname(MILESTONE_NOTIFICATIONS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(MILESTONE_NOTIFICATIONS_FILE, JSON.stringify(updated, null, 2), "utf-8");
  } catch {
    // Ignore disk write errors in read-only runtimes
  }
  return { ...activeMilestoneNotificationsConfig };
}

function resetMilestoneNotificationsConfigDefaults() {
  const reset = {
    ...DEFAULT_MILESTONE_NOTIFICATIONS_CONFIG,
    updatedAt: Date.now(),
  };
  activeMilestoneNotificationsConfig = reset;
  milestoneNotificationsCache.value = null;
  try {
    if (fs.existsSync(MILESTONE_NOTIFICATIONS_FILE)) {
      fs.unlinkSync(MILESTONE_NOTIFICATIONS_FILE);
    }
  } catch {
    // Ignore unlink errors
  }
  return { ...activeMilestoneNotificationsConfig };
}

export function normalizeThresholdsConfig(raw) {
  return {
    ...DEFAULT_GAMEDAY_THRESHOLDS,
    ...(raw && typeof raw === "object" ? raw : {}),
    explosionCategoryOrder: normalizeExplosionCategoryOrder(raw?.explosionCategoryOrder),
  };
}

export {
  DEFAULT_AUTO_STREAKS_CONFIG_VALUES,
  DEFAULT_SIDEBAR_MENU_CONFIG_VALUES,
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
  getInspectorKpiDefaultsConfig,
  updateInspectorKpiDefaultsConfig,
  resetInspectorKpiDefaultsConfig,
  sanitizeMilestoneNotificationsConfig,
  getMilestoneNotificationsConfig,
  updateMilestoneNotificationsConfig,
  resetMilestoneNotificationsConfigDefaults,
};
