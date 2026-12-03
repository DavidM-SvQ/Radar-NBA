// @ts-nocheck
import { NBA_TEAMS_MAP } from "../utils/teamLogos.ts";
import { createScoutingEngine } from "./scoutingEngine.ts";
import { buildFantasyEspnSyncPayload } from "./fantasyEspnService.ts";
import { buildSeasonAwardsPayload } from "./seasonAwardsService.ts";
import { syncNbaAdvancedSnapshotToDisk } from "./nbaAdvancedStatsService.ts";
import {
  getCareerLeadersResponse,
  getPlayerCareerProfile,
  getTeamCareerHistory,
} from "./nbaCareerHistoryService.ts";
import { buildInjuriesRotationPayload } from "./injuriesRotationService.ts";
import { buildLeagueContractsPayload } from "./contractsService.ts";
import { buildDraftHistoryPayload } from "./draftHistoryService.ts";
import { buildFutureDraftPicksPayload } from "./futureDraftPicksService.ts";

import {
  DEFAULT_AUTO_STREAKS_CONFIG_VALUES,
  DEFAULT_EXPERIENCE_METRICS_CONFIG_VALUES,
  DEFAULT_EXPLOSION_CATEGORY_ORDER,
  DEFAULT_GAMEDAY_THRESHOLDS,
  DEFAULT_INSPECTOR_KPI_CONFIG,
  DEFAULT_MILESTONE_NOTIFICATIONS_CONFIG,
  DEFAULT_SIDEBAR_MENU_CONFIG_VALUES,
  DEFAULT_WEB_FEATURE_FLAGS,
  getAutoStreaksConfig,
  getExperienceMetricsConfig,
  getGamedayThresholdsConfig,
  getInspectorKpiDefaultsConfig,
  getMilestoneNotificationsConfig,
  getSidebarMenuConfig,
  getWebFeatureFlags,
  resetAutoStreaksConfigDefaults,
  resetExperienceMetricsConfigDefaults,
  resetGamedayThresholdsConfigDefaults,
  resetInspectorKpiDefaultsConfig,
  resetMilestoneNotificationsConfigDefaults,
  resetSidebarMenuConfigDefaults,
  updateAutoStreaksConfig,
  updateExperienceMetricsConfig,
  updateGamedayThresholdsConfig,
  updateInspectorKpiDefaultsConfig,
  updateMilestoneNotificationsConfig,
  updateSidebarMenuConfig,
  updateWebFeatureFlags,
} from "./nba/nbaConfigStore.ts";

import {
  __name,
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
  getGameDayPayload,
  getGamedayThresholdsSeasonCounts,
} from "./nba/nbaGameDayService.ts";

import { getMilestonesPayload } from "./nba/nbaMilestonesService.ts";

import {
  getMilestoneNotificationsPayload,
  getMilestoneNotificationsSeasonCounts,
} from "./nba/nbaMilestoneNotificationsService.ts";

const scoutingEngine = createScoutingEngine({
  getFullLeagueMemory: __name(async () => {
    const full = await getFullLeagueMemory(false);
    return { teams: full.teams, allPlayers: full.allPlayers };
  }, "getFullLeagueMemory"),
  getPlayerBiosMap,
  getGameDayPayload,
  getMilestoneNotificationsConfig,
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

async function getPlayerCareerHistoryPayload(playerId) {
  const [s27, biosById] = await Promise.all([
    buildSingleSeasonDataset("2026-27", false),
    getPlayerBiosMap(false),
  ]);
  return getPlayerCareerProfile(playerId, s27, biosById);
}

async function getTeamCareerHistoryPayload(teamIdOrAbbr) {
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
  getCareerLeadersPayload,
  getContractsPayload,
  getDraftHistoryPayload,
  getFutureDraftPicksPayload,
  getFantasyEspnSyncPayload,
  getFullLeagueMemory,
  getGameDayPayload,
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
  getWebFeatureFlags,
  updateWebFeatureFlags,
  getInspectorKpiDefaultsConfig,
  updateInspectorKpiDefaultsConfig,
  resetInspectorKpiDefaultsConfig,
  getInjuriesReportPayload,
  getMilestoneNotificationsConfig,
  updateMilestoneNotificationsConfig,
  resetMilestoneNotificationsConfigDefaults,
  getMilestoneNotificationsPayload,
  getMilestoneNotificationsSeasonCounts,
  getMilestonesPayload,
  getPlayerBiosMap,
  getPlayerCareerHistoryPayload,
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
};
