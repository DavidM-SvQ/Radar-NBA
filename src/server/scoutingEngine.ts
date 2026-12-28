import { createScoutingDataFetchers } from "./scouting/scoutingDataFetchers.ts";
import { createScoutingPlayByPlay } from "./scouting/scoutingPlayByPlay.ts";
import { createScoutingGameReport } from "./scouting/scoutingGameReport.ts";
import { createScoutingGameNarrative } from "./scouting/scoutingGameNarrative.ts";
import { createScoutingDailyChronicle } from "./scouting/scoutingDailyChronicle.ts";
import { purgeSharedPersistedNarrativeCache } from "./scouting/scoutingNarrativeCache.ts";
import { translateMedicalDetailEs } from "./scouting/scoutingMedicalEs.ts";
import {
  readArchivedGameBoxscore,
  readArchivedGameDay,
  readArchivedGameShotMap,
  saveOpportunisticGameShotMap,
} from "./gamedayArchiveService.ts";
import { buildGameDayShotMapFromGames } from "../utils/shotZonesMapEngine.ts";
import type { GameDayShotMapPayload, GameShotMapPayload } from "../types/nba.ts";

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
    fetchGameShotMapData,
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
    hydrateChroniclePayloadBenchmarks,
    startAutoDailyChronicleScheduler,
  } = createScoutingDailyChronicle(deps, {
    fetchLeagueScheduleGames,
    fetchLivePressContext,
    fetchPlayByPlayHighlights,
    fetchSlateEspnFullRecaps,
    fetchNbaOfficialBlueprintAndMatchups,
    fetchLiveTeamHeadCoaches,
    fetchEspnInjuriesByName,
  });

  async function buildGameShotMapPayload(
    eventId: string,
    forceRefresh = false,
    metaHint?: {
      awayAbbr?: string;
      homeAbbr?: string;
      gameDate?: string;
      seasonLabel?: string;
      awayScore?: number | null;
      homeScore?: number | null;
    }
  ): Promise<GameShotMapPayload> {
    let awayAbbr = String(metaHint?.awayAbbr || "").toUpperCase();
    let homeAbbr = String(metaHint?.homeAbbr || "").toUpperCase();
    let gameDate = String(metaHint?.gameDate || "").slice(0, 10);
    let seasonLabel = String(metaHint?.seasonLabel || "2026-27");
    let awayScore: number | null = metaHint?.awayScore ?? null;
    let homeScore: number | null = metaHint?.homeScore ?? null;

    if (!awayAbbr || !homeAbbr || !gameDate) {
      try {
        const archivedBox = await readArchivedGameBoxscore(eventId);
        if (archivedBox?.boxscore) {
          awayAbbr = awayAbbr || String(archivedBox.boxscore.away?.abbr || "").toUpperCase();
          homeAbbr = homeAbbr || String(archivedBox.boxscore.home?.abbr || "").toUpperCase();
          gameDate = gameDate || String(archivedBox.boxscore.date || "").slice(0, 10);
          seasonLabel = archivedBox.boxscore.seasonLabel || seasonLabel;
          awayScore = awayScore ?? (Number.isFinite(Number(archivedBox.boxscore.away?.score)) ? Number(archivedBox.boxscore.away.score) : null);
          homeScore = homeScore ?? (Number.isFinite(Number(archivedBox.boxscore.home?.score)) ? Number(archivedBox.boxscore.home.score) : null);
        }
      } catch {
        // Continue to schedule/boxscore lookup
      }
    }

    if (!awayAbbr || !homeAbbr || !gameDate) {
      try {
        const sched = await fetchLeagueScheduleGames(false);
        const match = Array.isArray(sched)
          ? sched.find((g: any) => String(g?.gameId || g?.eventId || "") === String(eventId))
          : null;
        if (match) {
          awayAbbr = awayAbbr || String(match.awayTeam?.teamTricode || match.awayAbbr || "").toUpperCase();
          homeAbbr = homeAbbr || String(match.homeTeam?.teamTricode || match.homeAbbr || "").toUpperCase();
          gameDate = gameDate || String(match.gameDateIso || match.date || "").slice(0, 10);
        }
      } catch {
        // Fallback to full official report
      }
    }

    if (!awayAbbr || !homeAbbr) {
      try {
        const report = await buildGameOfficialReportData(eventId, false);
        if (report) {
          awayAbbr = awayAbbr || String(report.away?.abbr || "").toUpperCase();
          homeAbbr = homeAbbr || String(report.home?.abbr || "").toUpperCase();
          gameDate = gameDate || String(report.date || "").slice(0, 10);
          seasonLabel = report.seasonLabel || seasonLabel;
          awayScore = awayScore ?? (Number.isFinite(Number(report.away?.score)) ? Number(report.away.score) : null);
          homeScore = homeScore ?? (Number.isFinite(Number(report.home?.score)) ? Number(report.home.score) : null);
        }
      } catch {
        // Proceed with best-effort metadata
      }
    }

    return fetchGameShotMapData(
      eventId,
      awayAbbr,
      homeAbbr,
      gameDate,
      seasonLabel,
      forceRefresh,
      { awayScore, homeScore }
    );
  }

  async function buildGameDayShotMapPayload(
    requestedDate?: string,
    forceRefresh = false
  ): Promise<GameDayShotMapPayload> {
    const cleanDate = String(requestedDate || "").slice(0, 10);
    let gameday: any = null;
    if (!forceRefresh && cleanDate) {
      try {
        const archivedDay = await readArchivedGameDay(cleanDate);
        if (archivedDay?.gameday) {
          gameday = archivedDay.gameday;
        }
      } catch {
        // Fall through to live gameday computation
      }
    }
    if (!gameday) {
      gameday = await deps.getGameDayPayload(cleanDate || undefined, forceRefresh);
    }

    const targetDate = String(gameday?.selectedDate || cleanDate || "").slice(0, 10);
    const seasonLabel = String(gameday?.seasonLabel || "2026-27");
    const matchups: any[] = Array.isArray(gameday?.matchups) ? gameday.matchups : [];

    if (matchups.length === 0) {
      return buildGameDayShotMapFromGames(targetDate, 0, []);
    }

    const collected: Array<{
      shotMap: GameShotMapPayload;
      awayScore?: number | null;
      homeScore?: number | null;
    }> = [];

    const concurrency = Math.min(4, matchups.length);
    let cursor = 0;

    await Promise.all(
      Array.from({ length: concurrency }, async () => {
        while (true) {
          const idx = cursor;
          cursor += 1;
          if (idx >= matchups.length) break;
          const m = matchups[idx];
          const eventId = String(m?.eventId || "").trim();
          if (!eventId) continue;

          const awayAbbr = String(m?.away?.abbr || "").toUpperCase();
          const homeAbbr = String(m?.home?.abbr || "").toUpperCase();
          const awayScore = Number.isFinite(Number(m?.away?.score)) ? Number(m.away.score) : null;
          const homeScore = Number.isFinite(Number(m?.home?.score)) ? Number(m.home.score) : null;

          let shotMap: GameShotMapPayload | null = null;
          if (!forceRefresh) {
            try {
              const cachedGame = await readArchivedGameShotMap(eventId, targetDate);
              if (cachedGame?.shotMap && cachedGame.shotMap.totalShots > 0) {
                shotMap = cachedGame.shotMap;
              }
            } catch {
              // Compute below
            }
          }

          if (!shotMap) {
            try {
              shotMap = await buildGameShotMapPayload(eventId, forceRefresh, {
                awayAbbr,
                homeAbbr,
                gameDate: targetDate,
                seasonLabel,
                awayScore,
                homeScore,
              });
              if (shotMap && shotMap.totalShots > 0) {
                await saveOpportunisticGameShotMap(eventId, shotMap, targetDate, { flushDisk: false });
              }
            } catch {
              shotMap = null;
            }
          }

          if (shotMap && shotMap.totalShots > 0) {
            collected.push({ shotMap, awayScore, homeScore });
          }
        }
      })
    );

    const rawDayMap = buildGameDayShotMapFromGames(targetDate, matchups.length, collected);
    return hydrateGameDayShotMapPlayerPoints(rawDayMap);
  }

  async function hydrateGameDayShotMapPlayerPoints(
    payload: GameDayShotMapPayload
  ): Promise<GameDayShotMapPayload> {
    if (!payload || !Array.isArray(payload.players) || payload.players.length === 0) {
      return payload;
    }
    const needsPlayers = payload.players.some((p) => typeof p.gamePts !== "number");
    const needsTeams = payload.teams.some((t) => typeof t.gamePts !== "number");
    if (!needsPlayers && !needsTeams) return payload;

    const eventIds = Array.from(
      new Set(
        payload.players
          .map((p) => String(p.eventId || "").trim())
          .filter(Boolean)
      )
    );
    const ptsByEventPlayer = new Map<string, number>();
    const ptsByEventTeamName = new Map<string, number>();
    const ptsByEventTeam = new Map<string, number>();

    await Promise.all(
      eventIds.map(async (eid) => {
        try {
          const archived = await readArchivedGameBoxscore(eid);
          let box = archived?.boxscore;
          if (!box) {
            box = await Promise.race([
              buildGameOfficialReportData(eid, false).catch(() => null),
              new Promise((resolve) => setTimeout(() => resolve(null), 2200)),
            ]);
          }
          if (!box) return;
          for (const side of [box.away, box.home]) {
            if (!side) continue;
            const abbr = String(side.abbr || "").toUpperCase();
            if (abbr && Number.isFinite(Number(side.score))) {
              ptsByEventTeam.set(`${eid}:${abbr}`, Number(side.score));
            }
            const roster = [
              ...(Array.isArray(side.starters) ? side.starters : []),
              ...(Array.isArray(side.bench) ? side.bench : []),
            ];
            for (const pl of roster) {
              const pts = Number(pl?.points);
              if (!Number.isFinite(pts)) continue;
              const pid = String(pl?.playerId || "").trim();
              if (pid) ptsByEventPlayer.set(`${eid}:${pid}`, pts);
              const shortN = String(pl?.shortName || pl?.name || "").trim().toLowerCase();
              if (abbr && shortN) ptsByEventTeamName.set(`${eid}:${abbr}:${shortN}`, pts);
            }
          }
        } catch {
          // Graceful fallback to FG points
        }
      })
    );

    const hydratedPlayers = payload.players.map((p) => {
      if (typeof p.gamePts === "number") return p;
      const eid = String(p.eventId || "").trim();
      const pid = String(p.playerId || "").trim();
      const abbr = String(p.teamAbbr || "").toUpperCase();
      const pName = String(p.playerName || "").trim().toLowerCase();
      const found =
        ptsByEventPlayer.get(`${eid}:${pid}`) ??
        ptsByEventTeamName.get(`${eid}:${abbr}:${pName}`);
      return typeof found === "number" ? { ...p, gamePts: found } : p;
    });

    const hydratedTeams = payload.teams.map((t) => {
      if (typeof t.gamePts === "number") return t;
      const eid = String(t.eventId || "").trim();
      const abbr = String(t.teamAbbr || "").toUpperCase();
      const found = ptsByEventTeam.get(`${eid}:${abbr}`);
      return typeof found === "number" ? { ...t, gamePts: found } : t;
    });

    return {
      ...payload,
      players: hydratedPlayers,
      teams: hydratedTeams,
    };
  }

  return {
    buildGameOfficialReportData,
    buildGameNarrativePayload,
    buildDeterministicGameNarrative,
    buildGameDayChroniclePayload,
    hydrateChroniclePayloadBenchmarks,
    buildGameShotMapPayload,
    buildGameDayShotMapPayload,
    hydrateGameDayShotMapPlayerPoints,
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
