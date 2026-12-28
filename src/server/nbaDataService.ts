import { NBA_TEAMS_MAP } from "../utils/teamLogos.ts";
import { createScoutingEngine } from "./scoutingEngine.ts";
import { buildFantasyEspnSyncPayload } from "./fantasyEspnService.ts";
import { buildSeasonAwardsPayload } from "./seasonAwardsService.ts";
import { syncNbaAdvancedSnapshotToDisk } from "./nbaAdvancedStatsService.ts";
import {
  getCareerHighPaceResponse,
  getCareerLeadersResponse,
  getGridHistoryIndexResponse,
  getPlayerCareerProfile,
  getTeamCareerHistory,
  invalidateCareerPaceServerCache,
} from "./nbaCareerHistoryService.ts";
import { buildInjuriesRotationPayload } from "./injuriesRotationService.ts";
import { buildLeagueContractsPayload } from "./contractsService.ts";
import { buildDraftHistoryPayload } from "./draftHistoryService.ts";
import { buildFutureDraftPicksPayload } from "./futureDraftPicksService.ts";
import { getOrBuildZeroCostAnalytics } from "./zeroCostAnalyticsService.ts";

import {
  DEFAULT_AUTO_STREAKS_CONFIG_VALUES,
  DEFAULT_EXPERIENCE_METRICS_CONFIG_VALUES,
  DEFAULT_EXPLOSION_CATEGORY_ORDER,
  DEFAULT_GAMEDAY_THRESHOLDS,
  DEFAULT_INSPECTOR_KPI_CONFIG,
  DEFAULT_MILESTONE_NOTIFICATIONS_CONFIG,
  DEFAULT_SIDEBAR_MENU_CONFIG_VALUES,
  DEFAULT_DAILY_SUMMARY_CONFIG_VALUES,
  DEFAULT_NEWS_HUB_CONFIG_VALUES,
  DEFAULT_FORM_INDEX_CONFIG_VALUES,
  DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES,
  DEFAULT_GAMEDAY_LAYOUT_CONFIG_VALUES,
  DEFAULT_GAMES_CONFIG_VALUES,
  DEFAULT_WEB_FEATURE_FLAGS,
  getAutoStreaksConfig,
  getDailySummaryConfig,
  getNewsHubConfig,
  loadNewsHubConfig,
  getFormIndexConfig,
  getCareerHighPaceConfig,
  loadCareerHighPaceConfig,
  getGamedayLayoutConfig,
  loadGamedayLayoutConfig,
  getGamesConfig,
  loadGamesConfig,
  getExperienceMetricsConfig,
  getGamedayThresholdsConfig,
  getInspectorKpiDefaultsConfig,
  getMilestoneNotificationsConfig,
  loadMilestoneNotificationsConfig,
  getSidebarMenuConfig,
  getWebFeatureFlags,
  resetAutoStreaksConfigDefaults,
  resetDailySummaryConfigDefaults,
  resetNewsHubConfigDefaultsAsync,
  resetFormIndexConfigDefaults,
  resetCareerHighPaceConfigDefaults,
  resetCareerHighPaceConfigDefaultsAsync,
  resetGamedayLayoutConfigDefaultsAsync,
  resetGamesConfigDefaultsAsync,
  resetExperienceMetricsConfigDefaults,
  resetGamedayThresholdsConfigDefaults,
  resetInspectorKpiDefaultsConfig,
  resetMilestoneNotificationsConfigDefaults,
  resetMilestoneNotificationsConfigDefaultsAsync,
  resetSidebarMenuConfigDefaults,
  updateAutoStreaksConfig,
  updateDailySummaryConfig,
  updateNewsHubConfigAsync,
  updateFormIndexConfig,
  updateCareerHighPaceConfig,
  updateCareerHighPaceConfigAsync,
  updateGamedayLayoutConfigAsync,
  updateGamesConfigAsync,
  updateExperienceMetricsConfig,
  updateGamedayThresholdsConfig,
  updateInspectorKpiDefaultsConfig,
  updateMilestoneNotificationsConfig,
  updateMilestoneNotificationsConfigAsync,
  updateSidebarMenuConfig,
  loadAdminMenuOrderConfig,
  updateAdminMenuOrderConfigAsync,
  resetAdminMenuOrderConfigDefaultsAsync,
  updateWebFeatureFlags,
  loadReadAlertsState,
  updateReadAlertsState,
} from "./nba/nbaConfigStore.ts";

import {
  cachedFetchJson,
  getPlayerBiosMap,
} from "./nba/nbaCoreUtils.ts";

import {
  buildSingleSeasonDataset,
  fetchLiveScoreboardGames,
  getBootstrapPayload,
  getBootstrapWireBuffers,
  getBootstrapWirePayload,
  getFullLeagueMemory,
  getPlayerInspectorDossier,
  getScoreboardDeltaPayload,
  getSinglePlayerSummary,
  getTeamRoster,
  searchLeaguePlayers,
  syncNbaSnapshotToDisk,
} from "./nba/nbaDatasetAndBootstrap.ts";

import {
  getAvailableGameDayDates,
  getGameDayPayload,
  getGamedayThresholdsSeasonCounts,
  getLinealTitlesForDate,
} from "./nba/nbaGameDayService.ts";

import { getMilestonesPayload } from "./nba/nbaMilestonesService.ts";

import {
  getGameDayAlertsPayload,
  getMilestoneNotificationsNbaAvgThresholds,
  getMilestoneNotificationsPayload,
  getMilestoneNotificationsSeasonCounts,
  resolveMilestoneNotificationsConfigWithNbaAvg,
} from "./nba/nbaMilestoneNotificationsService.ts";

const scoutingEngine = createScoutingEngine({
  getFullLeagueMemory: async () => {
    const full = await getFullLeagueMemory(false);
    return { teams: full.teams, allPlayers: full.allPlayers };
  },
  getPlayerBiosMap: (forceRefresh?: boolean) => getPlayerBiosMap(forceRefresh),
  getGameDayPayload,
  getMilestoneNotificationsConfig: async () => getMilestoneNotificationsConfig(),
  cachedFetchJson,
});

async function getFantasyEspnSyncPayload(forceRefresh = false) {
  const biosMap = await getPlayerBiosMap(false);
  const lightweightPlayers = [...biosMap.values()].map((b) => ({
    id: b.id,
    name: b.name,
    teamId: b.teamId,
    teamAbbr: b.teamAbbr,
    teamName: NBA_TEAMS_MAP[b.teamAbbr]?.name || b.teamAbbr,
    position: b.position || "G-F",
    jersey: b.jersey || void 0,
    height: b.height || void 0,
    country: b.country || void 0,
    ...(b.birthYear ? { birthYear: b.birthYear } : {}),
    games: [],
  }));
  return buildFantasyEspnSyncPayload({
    allPlayers: lightweightPlayers,
    fetchLeagueScheduleGames: scoutingEngine.fetchLeagueScheduleGames,
    fetchEspnInjuriesByName: scoutingEngine.fetchEspnInjuriesByName,
    forceRefresh,
  });
}

async function getSeasonAwardsPayload(seasonScope = "2027", forceRefresh = false) {
  const [full, biosMap] = await Promise.all([
    getFullLeagueMemory(forceRefresh),
    getPlayerBiosMap(false),
  ]);
  return buildSeasonAwardsPayload({ full, biosMap, seasonScope, forceRefresh });
}

async function getPlayerCareerHistoryPayload(playerId: string) {
  const [s27, biosById] = await Promise.all([
    buildSingleSeasonDataset("2026-27", false),
    getPlayerBiosMap(false),
  ]);
  return getPlayerCareerProfile(playerId, s27, biosById);
}

async function getTeamCareerHistoryPayload(teamIdOrAbbr: string) {
  const s27 = await buildSingleSeasonDataset("2026-27", false);
  return getTeamCareerHistory(teamIdOrAbbr, s27);
}

async function getCareerLeadersPayload(scope = "regular") {
  const [s27, biosById] = await Promise.all([
    buildSingleSeasonDataset("2026-27", false),
    getPlayerBiosMap(false),
  ]);
  return getCareerLeadersResponse(scope, s27, biosById);
}

async function getGridHistoryIndexPayload() {
  const [s27, biosById] = await Promise.all([
    buildSingleSeasonDataset("2026-27", false),
    getPlayerBiosMap(false),
  ]);
  return getGridHistoryIndexResponse(s27, biosById);
}

async function getCareerHighPacePayload(overrideConfig: any = null) {
  const [s27, biosById, storedCfg] = await Promise.all([
    buildSingleSeasonDataset("2026-27", false),
    getPlayerBiosMap(false),
    overrideConfig ? Promise.resolve(overrideConfig) : loadCareerHighPaceConfig(false),
  ]);
  const cfg = overrideConfig || storedCfg || getCareerHighPaceConfig();
  return getCareerHighPaceResponse(s27, biosById, cfg, {
    skipCache: Boolean(overrideConfig),
  });
}

function updateCareerHighPaceConfigAndInvalidate(values: any) {
  const updated = updateCareerHighPaceConfig(values);
  invalidateCareerPaceServerCache();
  return updated;
}

async function updateCareerHighPaceConfigAsyncAndInvalidate(values: any) {
  const updated = await updateCareerHighPaceConfigAsync(values);
  invalidateCareerPaceServerCache();
  return updated;
}

function resetCareerHighPaceConfigDefaultsAndInvalidate() {
  const restored = resetCareerHighPaceConfigDefaults();
  invalidateCareerPaceServerCache();
  return restored;
}

async function resetCareerHighPaceConfigDefaultsAsyncAndInvalidate() {
  const restored = await resetCareerHighPaceConfigDefaultsAsync();
  invalidateCareerPaceServerCache();
  return restored;
}

async function getInjuriesReportPayload(forceRefresh = false) {
  const [s27, biosById] = await Promise.all([
    buildSingleSeasonDataset("2026-27", false),
    getPlayerBiosMap(false),
  ]);
  return buildInjuriesRotationPayload({
    s27,
    biosById,
    cachedFetchJson,
    forceRefresh,
  });
}

async function getContractsPayload(forceRefresh = false) {
  const [s27, biosById] = await Promise.all([
    buildSingleSeasonDataset("2026-27", false),
    getPlayerBiosMap(false),
  ]);
  return buildLeagueContractsPayload({
    s27,
    biosById,
    cachedFetchJson,
    forceRefresh,
  });
}

async function getDraftHistoryPayload(forceRefresh = false) {
  const s27 = await buildSingleSeasonDataset("2026-27", false);
  const playersList =
    s27?.playersById instanceof Map
      ? Array.from(s27.playersById.values())
      : Array.isArray(s27?.players)
      ? s27.players
      : [];
  return buildDraftHistoryPayload({
    players: playersList,
    forceRefresh,
  });
}

async function getFutureDraftPicksPayload(forceRefresh = false) {
  return buildFutureDraftPicksPayload({ forceRefresh });
}

async function getZeroCostAnalyticsPayload(forceRefresh = false) {
  const s27 = await buildSingleSeasonDataset("2026-27", false);
  return getOrBuildZeroCostAnalytics({
    s27,
    getContracts: () => getContractsPayload(false),
    getInjuries: () => getInjuriesReportPayload(false),
    forceRefresh,
  });
}

export {
  DEFAULT_EXPLOSION_CATEGORY_ORDER,
  DEFAULT_GAMEDAY_THRESHOLDS,
  DEFAULT_WEB_FEATURE_FLAGS,
  DEFAULT_EXPERIENCE_METRICS_CONFIG_VALUES,
  DEFAULT_INSPECTOR_KPI_CONFIG,
  DEFAULT_MILESTONE_NOTIFICATIONS_CONFIG,
  buildSingleSeasonDataset,
  cachedFetchJson,
  fetchLiveScoreboardGames,
  getBootstrapPayload,
  getBootstrapWireBuffers,
  getBootstrapWirePayload,
  getCareerHighPacePayload,
  getCareerLeadersPayload,
  getContractsPayload,
  getDraftHistoryPayload,
  getFutureDraftPicksPayload,
  getFantasyEspnSyncPayload,
  getFullLeagueMemory,
  getGameDayPayload,
  getLinealTitlesForDate,
  getGamedayThresholdsConfig,
  getGamedayThresholdsSeasonCounts,
  updateGamedayThresholdsConfig,
  resetGamedayThresholdsConfigDefaults,
  DEFAULT_AUTO_STREAKS_CONFIG_VALUES,
  getAutoStreaksConfig,
  updateAutoStreaksConfig,
  resetAutoStreaksConfigDefaults,
  getExperienceMetricsConfig,
  updateExperienceMetricsConfig,
  resetExperienceMetricsConfigDefaults,
  DEFAULT_SIDEBAR_MENU_CONFIG_VALUES,
  getSidebarMenuConfig,
  updateSidebarMenuConfig,
  resetSidebarMenuConfigDefaults,
  loadAdminMenuOrderConfig,
  updateAdminMenuOrderConfigAsync,
  resetAdminMenuOrderConfigDefaultsAsync,
  DEFAULT_DAILY_SUMMARY_CONFIG_VALUES,
  getDailySummaryConfig,
  updateDailySummaryConfig,
  resetDailySummaryConfigDefaults,
  DEFAULT_NEWS_HUB_CONFIG_VALUES,
  getNewsHubConfig,
  loadNewsHubConfig,
  updateNewsHubConfigAsync,
  resetNewsHubConfigDefaultsAsync,
  DEFAULT_FORM_INDEX_CONFIG_VALUES,
  getFormIndexConfig,
  updateFormIndexConfig,
  resetFormIndexConfigDefaults,
  DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES,
  getCareerHighPaceConfig,
  loadCareerHighPaceConfig,
  updateCareerHighPaceConfigAndInvalidate as updateCareerHighPaceConfig,
  updateCareerHighPaceConfigAsyncAndInvalidate as updateCareerHighPaceConfigAsync,
  resetCareerHighPaceConfigDefaultsAndInvalidate as resetCareerHighPaceConfigDefaults,
  resetCareerHighPaceConfigDefaultsAsyncAndInvalidate as resetCareerHighPaceConfigDefaultsAsync,
  DEFAULT_GAMEDAY_LAYOUT_CONFIG_VALUES,
  getGamedayLayoutConfig,
  loadGamedayLayoutConfig,
  updateGamedayLayoutConfigAsync,
  resetGamedayLayoutConfigDefaultsAsync,
  DEFAULT_GAMES_CONFIG_VALUES,
  getGamesConfig,
  loadGamesConfig,
  updateGamesConfigAsync,
  resetGamesConfigDefaultsAsync,
  getWebFeatureFlags,
  updateWebFeatureFlags,
  getInspectorKpiDefaultsConfig,
  updateInspectorKpiDefaultsConfig,
  resetInspectorKpiDefaultsConfig,
  getInjuriesReportPayload,
  getAvailableGameDayDates,
  getGameDayAlertsPayload,
  getMilestoneNotificationsConfig,
  loadMilestoneNotificationsConfig,
  updateMilestoneNotificationsConfig,
  updateMilestoneNotificationsConfigAsync,
  resetMilestoneNotificationsConfigDefaults,
  resetMilestoneNotificationsConfigDefaultsAsync,
  loadReadAlertsState,
  updateReadAlertsState,
  getMilestoneNotificationsNbaAvgThresholds,
  getMilestoneNotificationsPayload,
  getMilestoneNotificationsSeasonCounts,
  resolveMilestoneNotificationsConfigWithNbaAvg,
  getMilestonesPayload,
  getPlayerBiosMap,
  getPlayerCareerHistoryPayload,
  getGridHistoryIndexPayload,
  getPlayerInspectorDossier,
  getSeasonAwardsPayload,
  getScoreboardDeltaPayload,
  getSinglePlayerSummary,
  getTeamCareerHistoryPayload,
  getTeamRoster,
  scoutingEngine,
  searchLeaguePlayers,
  syncNbaAdvancedSnapshotToDisk,
  syncNbaSnapshotToDisk,
  getZeroCostAnalyticsPayload,
};
