import { createScoutingDataFetchers } from "./scouting/scoutingDataFetchers.ts";
import { createScoutingPlayByPlay } from "./scouting/scoutingPlayByPlay.ts";
import { createScoutingGameReport } from "./scouting/scoutingGameReport.ts";
import { createScoutingGameNarrative } from "./scouting/scoutingGameNarrative.ts";
import { createScoutingDailyChronicle } from "./scouting/scoutingDailyChronicle.ts";
import { purgeSharedPersistedNarrativeCache } from "./scouting/scoutingNarrativeCache.ts";
import { translateMedicalDetailEs } from "./scouting/scoutingMedicalEs.ts";

export interface ScoutingEngineDeps {
  cachedFetchJson: (...args: any[]) => Promise<any>;
  getFullLeagueMemory: () => Promise<any>;
  getPlayerBiosMap: (forceRefresh?: boolean) => Promise<any>;
  getGameDayPayload: (dateIso?: string, forceRefresh?: boolean) => Promise<any>;
  getMilestoneNotificationsConfig?: () => Promise<any>;
}

export function createScoutingEngine(deps: ScoutingEngineDeps) {
  const {
    fetchLivePressContext,
    fetchEspnFullGameRecap,
    fetchNbaOfficialBlueprintAndMatchups,
    fetchSlateEspnFullRecaps,
    fetchLeagueScheduleGames,
    fetchEspnInjuriesByName,
    fetchLiveTeamHeadCoaches,
    resolveEspnEventIdForGame,
    resolveTeamNextGameInfo,
  } = createScoutingDataFetchers(deps);

  const {
    fetchPlayByPlayFoulOuts,
    fetchPlayByPlayHighlights,
  } = createScoutingPlayByPlay(deps, resolveEspnEventIdForGame);

  const {
    buildGameOfficialReportData,
  } = createScoutingGameReport(deps, {
    fetchLeagueScheduleGames,
    fetchEspnInjuriesByName,
    fetchPlayByPlayFoulOuts,
    fetchPlayByPlayHighlights,
    resolveTeamNextGameInfo,
  });

  const {
    buildDeterministicGameNarrative,
    buildGameNarrativePayload,
  } = createScoutingGameNarrative(deps, {
    buildGameOfficialReportData,
    fetchLivePressContext,
    fetchEspnFullGameRecap,
    fetchNbaOfficialBlueprintAndMatchups,
    fetchLiveTeamHeadCoaches,
  });

  const {
    evaluateSlateChronicleReadiness,
    buildGameDayChroniclePayload,
    startAutoDailyChronicleScheduler,
  } = createScoutingDailyChronicle(deps, {
    fetchLeagueScheduleGames,
    fetchLivePressContext,
    fetchPlayByPlayHighlights,
    fetchSlateEspnFullRecaps,
    fetchNbaOfficialBlueprintAndMatchups,
    fetchLiveTeamHeadCoaches,
  });

  return {
    buildGameOfficialReportData,
    buildGameNarrativePayload,
    buildDeterministicGameNarrative,
    buildGameDayChroniclePayload,
    evaluateSlateChronicleReadiness,
    startAutoDailyChronicleScheduler,
    fetchLeagueScheduleGames,
    fetchEspnInjuriesByName,
    purgeNarrativeCache: purgeSharedPersistedNarrativeCache,
  };
}

export {
  purgeSharedPersistedNarrativeCache,
  translateMedicalDetailEs,
};
