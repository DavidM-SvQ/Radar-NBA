// @ts-nocheck
import crypto from "crypto";
import zlib from "zlib";
import { buildExtendedPlayerBenchmarks, seasonCycleDay } from "../../utils/playerInspectorAnalytics.ts";
import { NBA_TEAMS_MAP } from "../../utils/teamLogos.ts";
import { packBootstrapWirePayload, populateTeamComputedFields } from "../../utils/bootstrapWireCodec.ts";
import {
  applyCdnDeltaGamesTo2027,
  getDataIntegrityStatus,
  hasNbaSeasonSnapshotOnDisk,
  hydrateSeasonDatasetFromSnapshot,
  readNbaSeasonSnapshotFromDisk,
  readNbaSnapshotFromDisk,
  serializeSeasonDatasetForSnapshot,
  writeNbaBiosSnapshotToDisk,
  writeNbaSeasonSnapshotToDisk,
} from "../nbaSnapshotStore.ts";
import { syncNbaAdvancedSnapshotToDisk } from "../nbaAdvancedStatsService.ts";
import { isCircuitOpen } from "../circuitBreaker.ts";
import {
  __name,
  EAST_TEAM_ABBRS,
  NBA_STATS_HEADERS,
  cachedFetchJson,
  computeHollingerGameScore,
  diffDaysIso,
  formatUtcToEasternDateIso,
  formatUtcToMadridTime,
  getPlayerBiosMap,
  getShortTeamName,
  isSnapshotOnlyRuntime,
  meanNums,
  normalizeEspnAbbr,
  normalizeText,
  parseMatchupField,
  parseNbaResultSet,
  round1,
  round2,
  staticScheduleByGameId,
  toPct100,
} from "./nbaCoreUtils.ts";

const seasonDatasetCache = /* @__PURE__ */ new Map();
const seasonDatasetInflight = /* @__PURE__ */ new Map();
async function buildSingleSeasonDataset(seasonCode, forceRefresh = false, options) {
  const forceLive = Boolean(options?.forceLiveStats);
  const ttlMs = seasonCode === "2026-27" ? 4 * 60 * 1e3 : 6 * 60 * 60 * 1e3;
  if (!forceRefresh && !forceLive) {
    const hit = seasonDatasetCache.get(seasonCode);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.data;
    }
  }
  const existing = seasonDatasetInflight.get(seasonCode);
  if (existing && !forceRefresh && !forceLive) {
    return existing;
  }
  const promise = (async () => {
    const seasonSnap = readNbaSeasonSnapshotFromDisk(seasonCode);
    if (
      (seasonCode === "2025-26" || seasonCode === "2024-25" || seasonCode === "2023-24") &&
      !forceLive &&
      seasonSnap
    ) {
      const hydratedClosed = hydrateSeasonDatasetFromSnapshot(seasonSnap);
      seasonDatasetCache.set(seasonCode, { expiresAt: Date.now() + ttlMs, data: hydratedClosed });
      return hydratedClosed;
    }
    const biosMap = await getPlayerBiosMap(forceRefresh, { forceLiveStats: forceLive });
    if (isSnapshotOnlyRuntime() && !forceLive) {
      const createEmptyTeamsMap = __name(() => new Map(Object.values(NBA_TEAMS_MAP).map((tm) => [tm.abbr, { id: tm.id, name: tm.name, shortName: tm.abbr === "POR" ? "Trail Blazers" : tm.name.split(" ").slice(-1)[0] || tm.name, abbreviation: tm.abbr, conference: EAST_TEAM_ABBRS.has(tm.abbr) ? "Este" : "Oeste", wins: 0, losses: 0, winPct: 0, playoffSeed: 0, gamesBehind: "-", streakCode: "-", homeRecord: "0-0", roadRecord: "0-0", lastTenRecord: "0-0", avgPointsFor: 0, avgPointsAgainst: 0, differential: 0, games: [] }])), "createEmptyTeamsMap");
      if (seasonCode === "2025-26" || seasonCode === "2024-25" || seasonCode === "2023-24") {
        const fallbackClosed = seasonSnap ? hydrateSeasonDatasetFromSnapshot(seasonSnap) : { seasonCode, dataSource: "espn_fallback", teamsByAbbr: createEmptyTeamsMap(), playersById: /* @__PURE__ */ new Map() };
        seasonDatasetCache.set(seasonCode, { expiresAt: Date.now() + ttlMs, data: fallbackClosed });
        return fallbackClosed;
      }
      const hydrated27 = seasonSnap ? hydrateSeasonDatasetFromSnapshot(seasonSnap) : { seasonCode: "2026-27", dataSource: "nba_official_hybrid", teamsByAbbr: createEmptyTeamsMap(), playersById: /* @__PURE__ */ new Map() };
      await applyCdnDeltaGamesTo2027(hydrated27, biosMap, { maxGamesToFetch: options?.cdnMaxGames ?? 64, timeoutBudgetMs: options?.cdnTimeoutMs ?? 5500, forceRefresh });
      seasonDatasetCache.set(seasonCode, { expiresAt: Date.now() + ttlMs, data: hydrated27 });
      return hydrated27;
    }
    const encSeason = encodeURIComponent(seasonCode);
    const standingsUrl = `https://stats.nba.com/stats/leaguestandingsv3?GroupBy=conf&LeagueID=00&Season=${encSeason}&SeasonType=Regular%20Season&Section=overall`;
    let standingsRes: PromiseSettledResult<any>;
    if (!forceLive && seasonSnap && seasonCode === "2026-27") {
      if (isCircuitOpen("nba_stats")) {
        const base27 = hydrateSeasonDatasetFromSnapshot(seasonSnap);
        await applyCdnDeltaGamesTo2027(base27, biosMap, { maxGamesToFetch: options?.cdnMaxGames ?? 64, timeoutBudgetMs: options?.cdnTimeoutMs ?? 5500, forceRefresh });
        seasonDatasetCache.set(seasonCode, { expiresAt: Date.now() + ttlMs, data: base27 });
        return base27;
      }
      const [probeRes] = await Promise.allSettled([
        cachedFetchJson(standingsUrl, ttlMs, NBA_STATS_HEADERS, 5500, forceRefresh),
      ]);
      const probeRows = probeRes.status === "fulfilled" ? parseNbaResultSet(probeRes.value) : [];
      if (probeRows.length === 0) {
        const base27 = hydrateSeasonDatasetFromSnapshot(seasonSnap);
        await applyCdnDeltaGamesTo2027(base27, biosMap, { maxGamesToFetch: options?.cdnMaxGames ?? 64, timeoutBudgetMs: options?.cdnTimeoutMs ?? 5500, forceRefresh });
        seasonDatasetCache.set(seasonCode, { expiresAt: Date.now() + ttlMs, data: base27 });
        return base27;
      }
      standingsRes = probeRes;
    } else {
      const [sRes] = await Promise.allSettled([
        cachedFetchJson(standingsUrl, ttlMs, NBA_STATS_HEADERS, 11e3, forceRefresh),
      ]);
      standingsRes = sRes;
    }
    const [teamLogsRes, playerLogsRes, teamAdvRes, teamMiscRes, teamHustleRes, playerAdvRes, playerMiscRes, playerHustleRes] = await Promise.allSettled([cachedFetchJson(`https://stats.nba.com/stats/leaguegamelog?Counter=0&DateFrom=&DateTo=&Direction=DESC&LeagueID=00&PlayerOrTeam=T&Season=${encSeason}&SeasonType=Regular%20Season&Sorter=DATE`, ttlMs, NBA_STATS_HEADERS, 14e3, forceRefresh), cachedFetchJson(`https://stats.nba.com/stats/leaguegamelog?Counter=0&DateFrom=&DateTo=&Direction=DESC&LeagueID=00&PlayerOrTeam=P&Season=${encSeason}&SeasonType=Regular%20Season&Sorter=DATE`, ttlMs, NBA_STATS_HEADERS, 16e3, forceRefresh), cachedFetchJson(`https://stats.nba.com/stats/leaguedashteamstats?Conference=&DateFrom=&DateTo=&Division=&GameScope=&GameSegment=&Height=&ISTRound=&LastNGames=0&LeagueID=00&Location=&MeasureType=Advanced&Month=0&OpponentTeamID=0&Outcome=&PORound=0&PaceAdjust=N&PerMode=PerGame&Period=0&PlayerExperience=&PlayerPosition=&PlusMinus=N&Rank=N&Season=${encSeason}&SeasonType=Regular%20Season&ShotClockRange=&StarterBench=&TeamID=0&TwoWay=0&VsConference=&VsDivision=`, ttlMs, NBA_STATS_HEADERS, 11e3, forceRefresh), cachedFetchJson(`https://stats.nba.com/stats/leaguedashteamstats?Conference=&DateFrom=&DateTo=&Division=&GameScope=&GameSegment=&Height=&ISTRound=&LastNGames=0&LeagueID=00&Location=&MeasureType=Misc&Month=0&OpponentTeamID=0&Outcome=&PORound=0&PaceAdjust=N&PerMode=PerGame&Period=0&PlayerExperience=&PlayerPosition=&PlusMinus=N&Rank=N&Season=${encSeason}&SeasonType=Regular%20Season&ShotClockRange=&StarterBench=&TeamID=0&TwoWay=0&VsConference=&VsDivision=`, ttlMs, NBA_STATS_HEADERS, 11e3, forceRefresh), cachedFetchJson(`https://stats.nba.com/stats/leaguehustlestatsteam?College=&Conference=&Country=&DateFrom=&DateTo=&Division=&DraftPick=&DraftYear=&GameScope=&Height=&ISTRound=&LastNGames=0&LeagueID=00&Location=&Month=0&OpponentTeamID=0&Outcome=&PORound=0&PaceAdjust=N&PerMode=PerGame&PlayerExperience=&PlayerPosition=&PlusMinus=N&Rank=N&Season=${encSeason}&SeasonType=Regular%20Season&TeamID=0&VsConference=&VsDivision=&Weight=`, ttlMs, NBA_STATS_HEADERS, 11e3, forceRefresh), cachedFetchJson(`https://stats.nba.com/stats/leaguedashplayerstats?College=&Conference=&Country=&DateFrom=&DateTo=&Division=&DraftPick=&DraftYear=&GameScope=&GameSegment=&Height=&ISTRound=&LastNGames=0&LeagueID=00&Location=&MeasureType=Advanced&Month=0&OpponentTeamID=0&Outcome=&PORound=0&PaceAdjust=N&PerMode=PerGame&Period=0&PlayerExperience=&PlayerPosition=&PlusMinus=N&Rank=N&Season=${encSeason}&SeasonType=Regular%20Season&ShotClockRange=&StarterBench=&TeamID=0&VsConference=&VsDivision=&Weight=`, ttlMs, NBA_STATS_HEADERS, 12e3, forceRefresh), cachedFetchJson(`https://stats.nba.com/stats/leaguedashplayerstats?College=&Conference=&Country=&DateFrom=&DateTo=&Division=&DraftPick=&DraftYear=&GameScope=&GameSegment=&Height=&ISTRound=&LastNGames=0&LeagueID=00&Location=&MeasureType=Misc&Month=0&OpponentTeamID=0&Outcome=&PORound=0&PaceAdjust=N&PerMode=PerGame&Period=0&PlayerExperience=&PlayerPosition=&PlusMinus=N&Rank=N&Season=${encSeason}&SeasonType=Regular%20Season&ShotClockRange=&StarterBench=&TeamID=0&VsConference=&VsDivision=&Weight=`, ttlMs, NBA_STATS_HEADERS, 12e3, forceRefresh), cachedFetchJson(`https://stats.nba.com/stats/leaguehustlestatsplayer?College=&Conference=&Country=&DateFrom=&DateTo=&Division=&DraftPick=&DraftYear=&GameScope=&Height=&ISTRound=&LastNGames=0&LeagueID=00&Location=&Month=0&OpponentTeamID=0&Outcome=&PORound=0&PaceAdjust=N&PerMode=PerGame&PlayerExperience=&PlayerPosition=&PlusMinus=N&Rank=N&Season=${encSeason}&SeasonType=Regular%20Season&TeamID=0&VsConference=&VsDivision=&Weight=`, ttlMs, NBA_STATS_HEADERS, 12e3, forceRefresh)]);
    const rawTeamLogs = teamLogsRes.status === "fulfilled" ? parseNbaResultSet(teamLogsRes.value) : [];
    const rawPlayerLogs = playerLogsRes.status === "fulfilled" ? parseNbaResultSet(playerLogsRes.value) : [];
    const rawStandings = standingsRes.status === "fulfilled" ? parseNbaResultSet(standingsRes.value) : [];
    const rawTeamAdv = teamAdvRes.status === "fulfilled" ? parseNbaResultSet(teamAdvRes.value) : [];
    const rawTeamMisc = teamMiscRes.status === "fulfilled" ? parseNbaResultSet(teamMiscRes.value) : [];
    const rawTeamHustle = teamHustleRes.status === "fulfilled" ? parseNbaResultSet(teamHustleRes.value) : [];
    const rawPlayerAdv = playerAdvRes.status === "fulfilled" ? parseNbaResultSet(playerAdvRes.value) : [];
    const rawPlayerMisc = playerMiscRes.status === "fulfilled" ? parseNbaResultSet(playerMiscRes.value) : [];
    const rawPlayerHustle = playerHustleRes.status === "fulfilled" ? parseNbaResultSet(playerHustleRes.value) : [];
    const teamsByAbbr = /* @__PURE__ */ new Map();
    const teamIdToAbbr = /* @__PURE__ */ new Map();
    for (const [abbr, meta] of Object.entries(NBA_TEAMS_MAP)) {
      teamIdToAbbr.set(meta.id, abbr);
      teamsByAbbr.set(abbr, { id: meta.id, name: meta.name, shortName: getShortTeamName(abbr, meta.name), abbreviation: abbr, conference: EAST_TEAM_ABBRS.has(abbr) ? "Este" : "Oeste", wins: 0, losses: 0, winPct: 0, playoffSeed: 8, gamesBehind: "0.0", streakCode: "\u2014", homeRecord: "0-0", roadRecord: "0-0", lastTenRecord: "0-0", avgPointsFor: 0, avgPointsAgainst: 0, differential: 0, games: [] });
    }
    const byGameId = /* @__PURE__ */ new Map();
    for (const r of rawTeamLogs) {
      const gid = String(r.GAME_ID || "").trim();
      if (!gid) continue;
      const list = byGameId.get(gid) || [];
      list.push(r);
      byGameId.set(gid, list);
    }
    const teamGameContextMap = /* @__PURE__ */ new Map();
    for (const [gid, pair] of byGameId.entries()) {
      for (const row of pair) {
        const abbr = String(row.TEAM_ABBREVIATION || "").trim().toUpperCase();
        const teamSummary = teamsByAbbr.get(abbr);
        if (!teamSummary) continue;
        const oppRow = pair.find((x) => String(x.TEAM_ABBREVIATION || "").trim().toUpperCase() !== abbr);
        const parsedMatchup = parseMatchupField(String(row.MATCHUP || ""), abbr);
        const oppAbbr = oppRow ? String(oppRow.TEAM_ABBREVIATION || "").trim().toUpperCase() : parsedMatchup.opponentAbbr;
        const oppName = NBA_TEAMS_MAP[oppAbbr]?.name || String(oppRow?.TEAM_NAME || oppAbbr);
        const ptsFor = Number(row.PTS) || 0;
        const pm = Number(row.PLUS_MINUS) || 0;
        const ptsAgainst = oppRow ? Number(oppRow.PTS) || 0 : Math.max(0, ptsFor - pm);
        const fgm = Number(row.FGM) || 0;
        const fga = Number(row.FGA) || 0;
        const fg3m = Number(row.FG3M) || 0;
        const fg3a = Number(row.FG3A) || 0;
        const ftm = Number(row.FTM) || 0;
        const fta = Number(row.FTA) || 0;
        const oreb = Number(row.OREB) || 0;
        const dreb = Number(row.DREB) || 0;
        const reb = Number(row.REB) || oreb + dreb;
        const ast = Number(row.AST) || 0;
        const stl = Number(row.STL) || 0;
        const blk = Number(row.BLK) || 0;
        const tov = Number(row.TOV) || 0;
        const rawMin = Number(row.MIN) || 240;
        const gameMins = Math.max(48, rawMin / 5);
        const oppFgm = Number(oppRow?.FGM) || fgm;
        const oppFga = Number(oppRow?.FGA) || fga;
        const oppFta = Number(oppRow?.FTA) || fta;
        const oppOreb = Number(oppRow?.OREB) || oreb;
        const oppDreb = Number(oppRow?.DREB) || dreb;
        const oppTov = Number(oppRow?.TOV) || tov;
        const selfPoss = fga + 0.4 * fta - 1.07 * (oreb / Math.max(1, oreb + oppDreb)) * (fga - fgm) + tov;
        const oppPoss = oppFga + 0.4 * oppFta - 1.07 * (oppOreb / Math.max(1, oppOreb + dreb)) * (oppFga - oppFgm) + oppTov;
        const poss = Math.max(1, round1(0.5 * (selfPoss + oppPoss)));
        const pace = round1(poss / gameMins * 48);
        const offRtg = round1(ptsFor / poss * 100);
        const defRtg = round1(ptsAgainst / poss * 100);
        const netRtg = round1(offRtg - defRtg);
        const fgPct = fga > 0 ? round1(fgm / fga * 100) : 0;
        const fg3Pct = fg3a > 0 ? round1(fg3m / fg3a * 100) : 0;
        const ftPct = fta > 0 ? round1(ftm / fta * 100) : 0;
        const efgPct = fga > 0 ? round1((fgm + 0.5 * fg3m) / fga * 100) : 0;
        const tsDenom = 2 * (fga + 0.44 * fta);
        const tsPct = tsDenom > 0 ? round1(ptsFor / tsDenom * 100) : 0;
        const orebPct = oreb + oppDreb > 0 ? round1(oreb / (oreb + oppDreb) * 100) : 0;
        const tovDenom = fga + 0.44 * fta + tov;
        const tovPct = tovDenom > 0 ? round1(tov / tovDenom * 100) : 0;
        const result = String(row.WL || "").toUpperCase() === "W" || ptsFor > ptsAgainst ? "W" : "L";
        const dateStr = String(row.GAME_DATE || "").slice(0, 10);
        const tLog = { eventId: gid, date: dateStr, seasonLabel: seasonCode, opponentAbbr: oppAbbr, opponentName: oppName, isHome: parsedMatchup.isHome, result, pointsFor: ptsFor, pointsAgainst: ptsAgainst, differential: ptsFor - ptsAgainst, totalPoints: ptsFor + ptsAgainst, restDays: null, isBackToBack: false, fgm, fga, fgPct, fg3m, fg3a, fg3Pct, ftm, fta, ftPct, oreb, dreb, reb, ast, stl, blk, tov, poss, offRtg, defRtg, netRtg, pace, efgPct, tsPct, orebPct, tovPct };
        teamSummary.games.push(tLog);
      }
    }
    for (const tm of teamsByAbbr.values()) {
      tm.games.sort((a, b) => b.date.localeCompare(a.date));
      for (let i = 0; i < tm.games.length; i++) {
        const cur = tm.games[i];
        const prev = tm.games[i + 1];
        if (prev) {
          const rd = diffDaysIso(prev.date, cur.date);
          cur.restDays = rd;
          cur.isBackToBack = rd === 0;
        }
        const awayPts = cur.isHome ? cur.pointsAgainst : cur.pointsFor;
        const homePts = cur.isHome ? cur.pointsFor : cur.pointsAgainst;
        teamGameContextMap.set(`${cur.eventId}:${tm.abbreviation}`, { scoreDisplay: `${awayPts}-${homePts}`, opponentName: cur.opponentName, opponentAbbr: cur.opponentAbbr, isHome: cur.isHome, result: cur.result, poss: cur.poss, tmPlays: cur.fga + 0.44 * cur.fta + cur.tov, gameMins: Math.max(48, cur.poss / Math.max(70, cur.pace) * 48), restDays: cur.restDays, isBackToBack: cur.isBackToBack });
      }
      if (tm.games.length > 0) {
        const w = tm.games.filter((g) => g.result === "W").length;
        const l = tm.games.length - w;
        tm.wins = w;
        tm.losses = l;
        tm.winPct = round2(w / tm.games.length);
        tm.avgPointsFor = round1(meanNums(tm.games.map((g) => g.pointsFor)));
        tm.avgPointsAgainst = round1(meanNums(tm.games.map((g) => g.pointsAgainst)));
        tm.differential = round1(tm.avgPointsFor - tm.avgPointsAgainst);
        const homeG = tm.games.filter((g) => g.isHome);
        const roadG = tm.games.filter((g) => !g.isHome);
        const l10G = tm.games.slice(0, 10);
        tm.homeRecord = `${homeG.filter((g) => g.result === "W").length}-${homeG.filter((g) => g.result === "L").length}`;
        tm.roadRecord = `${roadG.filter((g) => g.result === "W").length}-${roadG.filter((g) => g.result === "L").length}`;
        tm.lastTenRecord = `${l10G.filter((g) => g.result === "W").length}-${l10G.filter((g) => g.result === "L").length}`;
        const firstRes = tm.games[0].result;
        let sc = 0;
        for (const g of tm.games) {
          if (g.result === firstRes) sc++;
          else break;
        }
        tm.streakCode = `${firstRes}${sc}`;
      }
    }
    for (const s of rawStandings) {
      const tid = String(s.TeamID || "").trim();
      const abbr = teamIdToAbbr.get(tid);
      if (!abbr) continue;
      const tm = teamsByAbbr.get(abbr);
      if (!tm) continue;
      tm.wins = Number(s.WINS ?? tm.wins);
      tm.losses = Number(s.LOSSES ?? tm.losses);
      tm.winPct = Number(s.WinPCT ?? tm.winPct);
      tm.playoffSeed = Number(s.PlayoffRank || s.LeagueRank || tm.playoffSeed);
      tm.gamesBehind = String(s.ConferenceGamesBack ?? "0.0");
      if (s.strCurrentStreak) {
        tm.streakCode = String(s.strCurrentStreak).replace(/\s+/g, "");
      }
      if (s.HOME) tm.homeRecord = String(s.HOME).trim();
      if (s.ROAD) tm.roadRecord = String(s.ROAD).trim();
      if (s.L10) tm.lastTenRecord = String(s.L10).trim();
      if (s.PointsPG) tm.avgPointsFor = round1(Number(s.PointsPG));
      if (s.OppPointsPG) tm.avgPointsAgainst = round1(Number(s.OppPointsPG));
      if (s.DiffPointsPG !== void 0 && s.DiffPointsPG !== null) {
        tm.differential = round1(Number(s.DiffPointsPG));
      }
    }
    for (const conf of ["Este", "Oeste"]) {
      const peers = [...teamsByAbbr.values()].filter((t) => t.conference === conf).sort((a, b) => b.winPct - a.winPct || b.wins - a.wins || b.differential - a.differential);
      peers.forEach((t, idx) => {
        if (!rawStandings.length || !t.playoffSeed) {
          t.playoffSeed = idx + 1;
        }
      });
    }
    const teamMiscById = /* @__PURE__ */ new Map();
    for (const r of rawTeamMisc) teamMiscById.set(String(r.TEAM_ID), r);
    const teamHustleById = /* @__PURE__ */ new Map();
    for (const r of rawTeamHustle) teamHustleById.set(String(r.TEAM_ID), r);
    for (const r of rawTeamAdv) {
      const tid = String(r.TEAM_ID || "").trim();
      const abbr = teamIdToAbbr.get(tid);
      if (!abbr) continue;
      const tm = teamsByAbbr.get(abbr);
      if (!tm) continue;
      const misc = teamMiscById.get(tid) || {};
      const hus = teamHustleById.get(tid) || {};
      const adv = { gp: Number(r.GP) || tm.games.length, offRtg: round1(Number(r.OFF_RATING) || 0), defRtg: round1(Number(r.DEF_RATING) || 0), netRtg: round1(Number(r.NET_RATING) || 0), pace: round1(Number(r.PACE) || 99.5), pie: toPct100(r.PIE), efgPct: toPct100(r.EFG_PCT), tsPct: toPct100(r.TS_PCT), astPct: toPct100(r.AST_PCT), astTo: round2(Number(r.AST_TO) || 0), astRatio: round1(Number(r.AST_RATIO) || 0), orebPct: toPct100(r.OREB_PCT), drebPct: toPct100(r.DREB_PCT), rebPct: toPct100(r.REB_PCT), tovPct: toPct100(r.TM_TOV_PCT), ptsPaint: round1(Number(misc.PTS_PAINT) || 0), oppPtsPaint: round1(Number(misc.OPP_PTS_PAINT) || 0), pts2ndChance: round1(Number(misc.PTS_2ND_CHANCE) || 0), oppPts2ndChance: round1(Number(misc.OPP_PTS_2ND_CHANCE) || 0), ptsFastBreak: round1(Number(misc.PTS_FB) || 0), oppPtsFb: round1(Number(misc.OPP_PTS_FB) || 0), ptsOffTov: round1(Number(misc.PTS_OFF_TOV) || 0), oppPtsOffTov: round1(Number(misc.OPP_PTS_OFF_TOV) || 0), blka: round1(Number(misc.BLKA) || 0), pf: round1(Number(misc.PF) || 0), pfd: round1(Number(misc.PFD) || 0), contestedShots: round1(Number(hus.CONTESTED_SHOTS) || 0), contestedShots2pt: round1(Number(hus.CONTESTED_SHOTS_2PT) || 0), contestedShots3pt: round1(Number(hus.CONTESTED_SHOTS_3PT) || 0), deflections: round1(Number(hus.DEFLECTIONS) || 0), chargesDrawn: round2(Number(hus.CHARGES_DRAWN) || 0), screenAssists: round1(Number(hus.SCREEN_ASSISTS) || 0), screenAstPts: round1(Number(hus.SCREEN_AST_PTS) || 0), looseBalls: round1(Number(hus.LOOSE_BALLS_RECOVERED) || 0), offLooseBalls: round1(Number(hus.OFF_LOOSE_BALLS_RECOVERED) || 0), defLooseBalls: round1(Number(hus.DEF_LOOSE_BALLS_RECOVERED) || 0), boxOuts: round1(Number(hus.BOX_OUTS) || 0), offBoxOuts: round1(Number(hus.OFF_BOXOUTS) || 0), defBoxOuts: round1(Number(hus.DEF_BOXOUTS) || 0), boxOutTeamRebs: round1(Number(hus.BOX_OUT_PLAYER_TEAM_REBS ?? hus.BOX_OUT_TEAM_REBS) || 0), boxOutPlayerRebs: round1(Number(hus.BOX_OUT_PLAYER_REBS) || 0) };
      tm.advanced = adv;
    }
    const playerAdvById = /* @__PURE__ */ new Map();
    for (const r of rawPlayerAdv) playerAdvById.set(String(r.PLAYER_ID), r);
    const playerMiscById = /* @__PURE__ */ new Map();
    for (const r of rawPlayerMisc) playerMiscById.set(String(r.PLAYER_ID), r);
    const playerHustleById = /* @__PURE__ */ new Map();
    for (const r of rawPlayerHustle) playerHustleById.set(String(r.PLAYER_ID), r);
    const playersById = /* @__PURE__ */ new Map();
    for (const row of rawPlayerLogs) {
      const pid = String(row.PLAYER_ID || "").trim();
      if (!pid) continue;
      const gid = String(row.GAME_ID || "").trim();
      const tAbbr = String(row.TEAM_ABBREVIATION || "").trim().toUpperCase();
      const tMeta = NBA_TEAMS_MAP[tAbbr];
      const bio = biosMap.get(pid);
      let pSummary = playersById.get(pid);
      if (!pSummary) {
        const activeTeamAbbr = seasonCode === "2025-26" ? tAbbr || bio?.teamAbbr || "NBA" : bio?.teamAbbr && NBA_TEAMS_MAP[bio.teamAbbr] ? bio.teamAbbr : tAbbr || "NBA";
        const activeTeamMeta = NBA_TEAMS_MAP[activeTeamAbbr] || tMeta;
        pSummary = { id: pid, name: String(row.PLAYER_NAME || bio?.name || pid).trim(), teamId: activeTeamMeta?.id || String(row.TEAM_ID || bio?.teamId || ""), teamAbbr: activeTeamAbbr, teamName: activeTeamMeta?.name || String(row.TEAM_NAME || activeTeamAbbr), position: bio?.position || "G-F", jersey: bio?.jersey || void 0, height: bio?.height || void 0, country: bio?.country || void 0, ...(bio?.birthYear ? { birthYear: bio.birthYear } : {}), ...(bio?.fromYear ? { fromYear: bio.fromYear } : {}), ...(bio?.draftYear ? { draftYear: bio.draftYear } : {}), ...(typeof bio?.experienceYears === "number" ? { experienceYears: bio.experienceYears } : {}), games: [] };
        playersById.set(pid, pSummary);
      }
      const ctx = teamGameContextMap.get(`${gid}:${tAbbr}`);
      const parsedMatch = parseMatchupField(String(row.MATCHUP || ""), tAbbr);
      const oppAbbr = ctx?.opponentAbbr || parsedMatch.opponentAbbr;
      const oppName = ctx?.opponentName || NBA_TEAMS_MAP[oppAbbr]?.name || oppAbbr;
      const isHome = ctx ? ctx.isHome : parsedMatch.isHome;
      const result = ctx?.result || (String(row.WL || "").toUpperCase() === "W" ? "W" : "L");
      const minutes = round1(Number(row.MIN) || 0);
      const pts = Number(row.PTS) || 0;
      const reb = Number(row.REB) || 0;
      const oreb = Number(row.OREB) || 0;
      const dreb = Number(row.DREB) || 0;
      const ast = Number(row.AST) || 0;
      const stl = Number(row.STL) || 0;
      const blk = Number(row.BLK) || 0;
      const tov = Number(row.TOV) || 0;
      const pf = Number(row.PF) || 0;
      const pm = Number(row.PLUS_MINUS) || 0;
      const fgm = Number(row.FGM) || 0;
      const fga = Number(row.FGA) || 0;
      const fg3m = Number(row.FG3M) || 0;
      const fg3a = Number(row.FG3A) || 0;
      const ftm = Number(row.FTM) || 0;
      const fta = Number(row.FTA) || 0;
      const fgPct = fga > 0 ? round1(fgm / fga * 100) : 0;
      const fg3Pct = fg3a > 0 ? round1(fg3m / fg3a * 100) : 0;
      const ftPct = fta > 0 ? round1(ftm / fta * 100) : 0;
      const efgPct = fga > 0 ? round1((fgm + 0.5 * fg3m) / fga * 100) : 0;
      const tsDenom = 2 * (fga + 0.44 * fta);
      const tsPct = tsDenom > 0 ? round1(pts / tsDenom * 100) : 0;
      const teamPoss = ctx?.poss || 99;
      const tmPlays = ctx?.tmPlays && ctx.tmPlays > 0 ? ctx.tmPlays : teamPoss * 1.135;
      const gameMins = Math.max(ctx?.gameMins || 48, minutes);
      const plPoss = fga + 0.44 * fta + tov;
      const usgEst = minutes > 0 && tmPlays > 0 ? round1(Math.min(55, Math.max(0, plPoss / (tmPlays * (minutes / gameMins)) * 100))) : 0;
      const gmSc = computeHollingerGameScore({ pts, fgm, fga, ftm, fta, oreb, dreb, stl, ast, blk, pf, tov });
      const gLog = { eventId: gid, date: String(row.GAME_DATE || "").slice(0, 10), seasonLabel: seasonCode, teamAbbr: tAbbr || pSummary.teamAbbr, teamId: tMeta?.id || String(row.TEAM_ID || pSummary.teamId || ""), opponentAbbr: oppAbbr, opponentName: oppName, isHome, result, scoreDisplay: ctx?.scoreDisplay || "", restDays: ctx?.restDays ?? null, isBackToBack: ctx?.isBackToBack ?? false, minutes, points: pts, rebounds: reb, oreb, dreb, assists: ast, steals: stl, blocks: blk, stocks: stl + blk, turnovers: tov, fouls: pf, plusMinus: pm, fgm, fga, fgPct, fg3m, fg3a, fg3Pct, ftm, fta, ftPct, pra: pts + reb + ast, tsPct, efgPct, usgEst, gameScore: gmSc };
      pSummary.games.push(gLog);
    }
    for (const [pid, p] of playersById.entries()) {
      p.games.sort((a, b) => b.date.localeCompare(a.date));
      const latestLogTeam = p.games[0]?.teamAbbr;
      if (latestLogTeam && NBA_TEAMS_MAP[latestLogTeam] && (seasonCode === "2025-26" || !NBA_TEAMS_MAP[p.teamAbbr])) {
        const meta = NBA_TEAMS_MAP[latestLogTeam];
        p.teamAbbr = latestLogTeam;
        p.teamId = meta.id;
        p.teamName = meta.name;
      }
      for (let i = 0; i < p.games.length; i++) {
        const cur = p.games[i];
        const prev = p.games[i + 1];
        if (prev) {
          const rd = diffDaysIso(prev.date, cur.date);
          cur.restDays = rd;
          cur.isBackToBack = rd === 0;
        }
      }
      const advR = playerAdvById.get(pid);
      if (advR) {
        const miscR = playerMiscById.get(pid) || {};
        const husR = playerHustleById.get(pid) || {};
        const pAdv = { gp: Number(advR.GP) || p.games.length, usgPct: toPct100(advR.USG_PCT), tsPct: toPct100(advR.TS_PCT), efgPct: toPct100(advR.EFG_PCT), offRtg: round1(Number(advR.OFF_RATING) || 0), defRtg: round1(Number(advR.DEF_RATING) || 0), netRtg: round1(Number(advR.NET_RATING) || 0), pie: toPct100(advR.PIE), pace: round1(Number(advR.PACE) || 99.5), astPct: toPct100(advR.AST_PCT), astTo: round2(Number(advR.AST_TO) || 0), astRatio: round1(Number(advR.AST_RATIO) || 0), orebPct: toPct100(advR.OREB_PCT), drebPct: toPct100(advR.DREB_PCT), rebPct: toPct100(advR.REB_PCT), tovPct: toPct100(advR.TM_TOV_PCT ?? advR.E_TOV_PCT), ptsPaint: round1(Number(miscR.PTS_PAINT) || 0), pts2ndChance: round1(Number(miscR.PTS_2ND_CHANCE) || 0), ptsFastBreak: round1(Number(miscR.PTS_FB) || 0), ptsOffTov: round1(Number(miscR.PTS_OFF_TOV) || 0), oppPtsPaint: round1(Number(miscR.OPP_PTS_PAINT) || 0), oppPts2ndChance: round1(Number(miscR.OPP_PTS_2ND_CHANCE) || 0), oppPtsFb: round1(Number(miscR.OPP_PTS_FB) || 0), oppPtsOffTov: round1(Number(miscR.OPP_PTS_OFF_TOV) || 0), foulsDrawn: round1(Number(miscR.PFD) || 0), blka: round1(Number(miscR.BLKA) || 0), pf: round1(Number(miscR.PF) || 0), contestedShots: round1(Number(husR.CONTESTED_SHOTS) || 0), contestedShots2pt: round1(Number(husR.CONTESTED_SHOTS_2PT) || 0), contestedShots3pt: round1(Number(husR.CONTESTED_SHOTS_3PT) || 0), deflections: round1(Number(husR.DEFLECTIONS) || 0), chargesDrawn: round2(Number(husR.CHARGES_DRAWN) || 0), screenAssists: round1(Number(husR.SCREEN_ASSISTS) || 0), screenAstPts: round1(Number(husR.SCREEN_AST_PTS) || 0), looseBalls: round1(Number(husR.LOOSE_BALLS_RECOVERED) || 0), offLooseBalls: round1(Number(husR.OFF_LOOSE_BALLS_RECOVERED) || 0), defLooseBalls: round1(Number(husR.DEF_LOOSE_BALLS_RECOVERED) || 0), boxOuts: round1(Number(husR.BOX_OUTS) || 0), offBoxOuts: round1(Number(husR.OFF_BOXOUTS) || 0), defBoxOuts: round1(Number(husR.DEF_BOXOUTS) || 0), boxOutTeamRebs: round1(Number(husR.BOX_OUT_PLAYER_TEAM_REBS ?? husR.BOX_OUT_TEAM_REBS) || 0), boxOutPlayerRebs: round1(Number(husR.BOX_OUT_PLAYER_REBS) || 0) };
        p.advanced = pAdv;
      }
    }
    if (rawTeamLogs.length === 0 || rawPlayerLogs.length === 0) {
      if ((seasonCode === "2024-25" || seasonCode === "2023-24" || seasonCode === "2025-26") && seasonSnap) {
        const fallbackClosed = hydrateSeasonDatasetFromSnapshot(seasonSnap);
        seasonDatasetCache.set(seasonCode, { expiresAt: Date.now() + ttlMs, data: fallbackClosed });
        return fallbackClosed;
      }
      if (seasonCode === "2026-27") {
        const base27 = seasonSnap ? hydrateSeasonDatasetFromSnapshot(seasonSnap) : { seasonCode: "2026-27", dataSource: "nba_official_hybrid", teamsByAbbr, playersById };
        await applyCdnDeltaGamesTo2027(base27, biosMap, { maxGamesToFetch: options?.cdnMaxGames ?? 60, timeoutBudgetMs: options?.cdnTimeoutMs ?? 8e3, forceRefresh: true });
        seasonDatasetCache.set(seasonCode, { expiresAt: Date.now() + ttlMs, data: base27 });
        return base27;
      }
    }
    const built = { seasonCode, dataSource: rawTeamLogs.length > 0 ? "nba_official_hybrid" : "espn_fallback", teamsByAbbr, playersById };
    if (seasonCode === "2026-27") {
      await applyCdnDeltaGamesTo2027(built, biosMap, { maxGamesToFetch: options?.cdnMaxGames ?? 16, timeoutBudgetMs: options?.cdnTimeoutMs ?? 4500, forceRefresh });
    }
    seasonDatasetCache.set(seasonCode, { expiresAt: Date.now() + ttlMs, data: built });
    return built;
  })();
  seasonDatasetInflight.set(seasonCode, promise);
  try {
    return await promise;
  } finally {
    seasonDatasetInflight.delete(seasonCode);
  }
}
async function getFullLeagueMemory(forceRefresh = false) {
  const [s2027, s2026] = await Promise.all([buildSingleSeasonDataset("2026-27", forceRefresh), buildSingleSeasonDataset("2025-26", false)]);
  const teams = [];
  for (const abbr of Object.keys(NBA_TEAMS_MAP)) {
    const t27 = s2027.teamsByAbbr.get(abbr);
    const t26 = s2026.teamsByAbbr.get(abbr);
    if (!t27 && !t26) continue;
    const base = t27 && t27.games.length > 0 ? t27 : t26 || t27;
    const combinedGames = [...t27?.games || [], ...t26?.games || []].sort((a, b) => b.date.localeCompare(a.date));
    teams.push(populateTeamComputedFields({ ...base, advanced: t27?.advanced || t26?.advanced, games: combinedGames }));
  }
  teams.sort((a, b) => b.winPct - a.winPct || b.wins - a.wins || b.differential - a.differential);
  const allPids = /* @__PURE__ */ new Set([...s2027.playersById.keys(), ...s2026.playersById.keys()]);
  const allPlayers = [];
  for (const pid of allPids) {
    const p27 = s2027.playersById.get(pid);
    const p26 = s2026.playersById.get(pid);
    const primary = p27 || p26;
    const mergedGames = [...p27?.games || [], ...p26?.games || []].sort((a, b) => b.date.localeCompare(a.date));
    if (mergedGames.length === 0) continue;
    allPlayers.push({ ...primary, jersey: p27?.jersey || p26?.jersey, height: p27?.height || p26?.height, country: p27?.country || p26?.country, birthYear: p27?.birthYear ?? p26?.birthYear, fromYear: p27?.fromYear ?? p26?.fromYear, draftYear: p27?.draftYear ?? p26?.draftYear, experienceYears: p27?.experienceYears ?? p26?.experienceYears, advanced: p27?.advanced || p26?.advanced, games: mergedGames });
  }
  allPlayers.sort((a, b) => {
    const aRecent = meanNums(a.games.slice(0, 10).map((g) => g.points));
    const bRecent = meanNums(b.games.slice(0, 10).map((g) => g.points));
    return bRecent - aRecent || a.id.localeCompare(b.id);
  });
  return { teams, allPlayers, s2027, s2026 };
}

async function fetchLiveScoreboardGames(dateIso?: string, forceRefresh = false) {
  const cleanDateIso = dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? dateIso : "";

  // 1) Primary source when fetching current NBA slate: official NBA CDN todaysScoreboard
  // Gives official 10-digit NBA gameId, exact NBA Eastern slate date, live period/clock, and zero UTC midnight drift.
  if (!cleanDateIso) {
    try {
      const cdnRaw = await cachedFetchJson(
        "https://cdn.nba.com/static/json/liveData/scoreboard/todaysScoreboard_00.json",
        2 * 60 * 1e3,
        {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Referer: "https://www.nba.com/",
          Origin: "https://www.nba.com",
        },
        isSnapshotOnlyRuntime() ? 2500 : 3800,
        forceRefresh
      );
      const sb = cdnRaw?.scoreboard;
      const cdnSlateDate = /^\d{4}-\d{2}-\d{2}$/.test(String(sb?.gameDate || "").slice(0, 10))
        ? String(sb.gameDate).slice(0, 10)
        : "";
      const cdnGames = Array.isArray(sb?.games) ? sb.games : [];
      if (cdnGames.length > 0) {
        const list = [];
        for (const g of cdnGames) {
          const awayAbbr = String(g?.awayTeam?.teamTricode || "").trim().toUpperCase();
          const homeAbbr = String(g?.homeTeam?.teamTricode || "").trim().toUpperCase();
          if (!NBA_TEAMS_MAP[awayAbbr] || !NBA_TEAMS_MAP[homeAbbr]) continue;
          const gameStatus = Number(g?.gameStatus) || 0;
          const rawStatusText = String(g?.gameStatusText || "").trim();
          const isLive = gameStatus === 2;
          const isCompleted = gameStatus === 3 || /^final/i.test(rawStatusText);
          const utcStr = String(g?.gameTimeUTC || "").trim();
          const gameSlateDate =
            cdnSlateDate || formatUtcToEasternDateIso(utcStr) || String(g?.gameEt || "").slice(0, 10);
          const startTimeEs = formatUtcToMadridTime(utcStr);
          list.push({
            id: String(g?.gameId || `${gameSlateDate}-${awayAbbr}-${homeAbbr}`),
            date: gameSlateDate,
            statusText: isCompleted
              ? rawStatusText || "Final"
              : isLive
              ? rawStatusText || "En vivo"
              : startTimeEs
              ? `${startTimeEs}h`
              : rawStatusText || "Programado",
            isLive,
            isCompleted,
            startTimeEs,
            awayAbbr,
            awayName: NBA_TEAMS_MAP[awayAbbr]?.name || awayAbbr,
            awayScore: Number(g?.awayTeam?.score) || 0,
            homeAbbr,
            homeName: NBA_TEAMS_MAP[homeAbbr]?.name || homeAbbr,
            homeScore: Number(g?.homeTeam?.score) || 0,
          });
        }
        if (list.length > 0) {
          return list;
        }
      }
    } catch {
      // Fall through silently to ESPN fallback
    }
  }

  // 2) Fallback (or explicit historical/future date query): ESPN scoreboard normalized to NBA Eastern date
  try {
    const qs = cleanDateIso ? `?dates=${cleanDateIso.replace(/-/g, "")}` : "";
    const raw = await cachedFetchJson(
      `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard${qs}`,
      2 * 60 * 1e3,
      {},
      isSnapshotOnlyRuntime() ? 3500 : 7e3,
      forceRefresh
    );
    const espnDayDate = /^\d{4}-\d{2}-\d{2}$/.test(String(raw?.day?.date || "").slice(0, 10))
      ? String(raw.day.date).slice(0, 10)
      : "";
    const events = Array.isArray(raw?.events) ? raw.events : [];
    const list = [];
    for (const ev of events) {
      const comp = ev?.competitions?.[0];
      const competitors = Array.isArray(comp?.competitors) ? comp.competitors : [];
      const awayC = competitors.find((c) => c?.homeAway === "away");
      const homeC = competitors.find((c) => c?.homeAway === "home");
      if (!awayC || !homeC) continue;
      const awayAbbr = normalizeEspnAbbr(awayC?.team?.abbreviation || "");
      const homeAbbr = normalizeEspnAbbr(homeC?.team?.abbreviation || "");
      if (!NBA_TEAMS_MAP[awayAbbr] || !NBA_TEAMS_MAP[homeAbbr]) continue;
      const stateStr = String(ev?.status?.type?.state || "").toLowerCase();
      const isLive = stateStr === "in";
      const isCompleted = stateStr === "post";
      const gameSlateDate =
        cleanDateIso ||
        espnDayDate ||
        formatUtcToEasternDateIso(ev?.date) ||
        String(ev?.date || "").slice(0, 10);
      const startTimeEs = formatUtcToMadridTime(ev?.date);
      list.push({
        id: String(ev?.id || ""),
        date: gameSlateDate,
        statusText: isCompleted
          ? String(ev?.status?.type?.shortDetail || "Final")
          : isLive
          ? String(ev?.status?.type?.shortDetail || ev?.status?.type?.detail || "En vivo")
          : startTimeEs
          ? `${startTimeEs}h`
          : String(ev?.status?.type?.shortDetail || "Programado"),
        isLive,
        isCompleted,
        startTimeEs,
        awayAbbr,
        awayName: NBA_TEAMS_MAP[awayAbbr]?.name || String(awayC?.team?.displayName || awayAbbr),
        awayScore: Number(awayC?.score) || 0,
        homeAbbr,
        homeName: NBA_TEAMS_MAP[homeAbbr]?.name || String(homeC?.team?.displayName || homeAbbr),
        homeScore: Number(homeC?.score) || 0,
      });
    }
    return list;
  } catch {
    return [];
  }
}
async function getScoreboardDeltaPayload(dateIso?: string, forceRefresh = false, clientSinceHash?: string) {
  const games = await fetchLiveScoreboardGames(dateIso, forceRefresh);
  const scoreFingerprint = games
    .map((g) => `${g.id}:${g.date}:${g.statusText}:${g.isLive ? 1 : 0}:${g.isCompleted ? 1 : 0}:${g.awayScore}:${g.homeScore}`)
    .join("|");
  const serverHash = crypto.createHash("md5").update(scoreFingerprint || "empty").digest("hex").slice(0, 16);
  const liveCount = games.filter((g) => g.isLive).length;

  if (clientSinceHash && clientSinceHash === serverHash) {
    return {
      unmodified: true,
      hash: serverHash,
      liveCount,
      timestamp: new Date().toISOString(),
      gamesCount: games.length,
    };
  }

  let changedGames: any[] | undefined = undefined;
  if (clientSinceHash && clientSinceHash !== serverHash) {
    changedGames = games.filter((g) => g.isLive || g.isCompleted);
  }

  return {
    unmodified: false,
    hash: serverHash,
    liveCount,
    timestamp: new Date().toISOString(),
    games,
    changedGames,
  };
}
function enrichPlayersWithBiosMeta(playersList, biosMap) {
  for (const p of playersList) {
    const bio = biosMap.get(p.id);
    if (!bio) continue;
    if (!p.country && bio.country) p.country = bio.country;
    if (!p.birthYear && bio.birthYear) p.birthYear = bio.birthYear;
    if (!p.fromYear && bio.fromYear) p.fromYear = bio.fromYear;
    if (!p.draftYear && bio.draftYear) p.draftYear = bio.draftYear;
    if (typeof p.experienceYears !== "number" && typeof bio.experienceYears === "number") {
      p.experienceYears = bio.experienceYears;
    }
  }
  return playersList;
}
async function getBootstrapPayload(seasonMode = "continuous", forceRefresh = false) {
  if (seasonMode === "2027") {
    const [s2027, biosMap2, scoreboard2] = await Promise.all([buildSingleSeasonDataset("2026-27", forceRefresh), getPlayerBiosMap(false), fetchLiveScoreboardGames(void 0, forceRefresh)]);
    const teams = [...s2027.teamsByAbbr.values()].map((t) => populateTeamComputedFields(t)).sort((a, b) => b.winPct - a.winPct || b.wins - a.wins || b.differential - a.differential);
    const players = enrichPlayersWithBiosMeta([...s2027.playersById.values()].sort((a, b) => meanNums(b.games.map((g) => g.points)) - meanNums(a.games.map((g) => g.points))), biosMap2);
    const dataIntegrity = getDataIntegrityStatus(s2027);
    return { seasonMode, dataSource: s2027.dataSource, totalLeaguePlayersAvailable: Math.max(biosMap2.size, players.length), allPlayersLoaded: true, generatedAt: (/* @__PURE__ */ new Date()).toISOString(), teams, players, scoreboard: scoreboard2, dataIntegrity };
  }
  if (seasonMode === "2026") {
    const [s2026, biosMap2, scoreboard2] = await Promise.all([buildSingleSeasonDataset("2025-26", false), getPlayerBiosMap(false), fetchLiveScoreboardGames(void 0, false)]);
    const teams = [...s2026.teamsByAbbr.values()].map((t) => populateTeamComputedFields(t)).sort((a, b) => b.winPct - a.winPct || b.wins - a.wins || b.differential - a.differential);
    const players = enrichPlayersWithBiosMeta([...s2026.playersById.values()].sort((a, b) => meanNums(b.games.map((g) => g.points)) - meanNums(a.games.map((g) => g.points))), biosMap2);
    return { seasonMode, dataSource: s2026.dataSource, totalLeaguePlayersAvailable: Math.max(biosMap2.size, players.length), allPlayersLoaded: true, generatedAt: (/* @__PURE__ */ new Date()).toISOString(), teams, players, scoreboard: scoreboard2 };
  }
  if (seasonMode === "2025") {
    const [s2025, biosMap2, scoreboard2] = await Promise.all([buildSingleSeasonDataset("2024-25", false), getPlayerBiosMap(false), fetchLiveScoreboardGames(void 0, false)]);
    const teams = [...s2025.teamsByAbbr.values()].map((t) => populateTeamComputedFields(t)).sort((a, b) => b.winPct - a.winPct || b.wins - a.wins || b.differential - a.differential);
    const players = enrichPlayersWithBiosMeta([...s2025.playersById.values()].sort((a, b) => meanNums(b.games.map((g) => g.points)) - meanNums(a.games.map((g) => g.points))), biosMap2);
    return { seasonMode, dataSource: s2025.dataSource, totalLeaguePlayersAvailable: Math.max(biosMap2.size, players.length), allPlayersLoaded: true, generatedAt: (/* @__PURE__ */ new Date()).toISOString(), teams, players, scoreboard: scoreboard2 };
  }
  if (seasonMode === "2024") {
    const [s2024, biosMap2, scoreboard2] = await Promise.all([buildSingleSeasonDataset("2023-24", false), getPlayerBiosMap(false), fetchLiveScoreboardGames(void 0, false)]);
    const teams = [...s2024.teamsByAbbr.values()].map((t) => populateTeamComputedFields(t)).sort((a, b) => b.winPct - a.winPct || b.wins - a.wins || b.differential - a.differential);
    const players = enrichPlayersWithBiosMeta([...s2024.playersById.values()].sort((a, b) => meanNums(b.games.map((g) => g.points)) - meanNums(a.games.map((g) => g.points))), biosMap2);
    return { seasonMode, dataSource: s2024.dataSource, totalLeaguePlayersAvailable: Math.max(biosMap2.size, players.length), allPlayersLoaded: true, generatedAt: (/* @__PURE__ */ new Date()).toISOString(), teams, players, scoreboard: scoreboard2 };
  }
  const [full, biosMap, scoreboard] = await Promise.all([getFullLeagueMemory(forceRefresh), getPlayerBiosMap(false), fetchLiveScoreboardGames(void 0, forceRefresh)]);
  enrichPlayersWithBiosMeta(full.allPlayers, biosMap);
  const dataIntegrity = getDataIntegrityStatus(full.s2027);
  return { seasonMode, dataSource: full.s2027.dataSource, totalLeaguePlayersAvailable: Math.max(biosMap.size, full.allPlayers.length), allPlayersLoaded: true, generatedAt: (/* @__PURE__ */ new Date()).toISOString(), teams: full.teams, players: full.allPlayers, scoreboard, dataIntegrity };
}
const bootstrapWireBuffersCache = /* @__PURE__ */ new Map();
const bootstrapWireInflight = /* @__PURE__ */ new Map();
async function getBootstrapWireBuffers(seasonMode = "continuous", forceRefresh = false) {
  if (forceRefresh) {
    bootstrapWireBuffersCache.delete("2027");
    bootstrapWireBuffersCache.delete("continuous");
    if (seasonMode === "2026") {
      bootstrapWireBuffersCache.delete("2026");
    }
    if (seasonMode === "2025") {
      bootstrapWireBuffersCache.delete("2025");
    }
    if (seasonMode === "2024") {
      bootstrapWireBuffersCache.delete("2024");
    }
  } else {
    const hit = bootstrapWireBuffersCache.get(seasonMode);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.data;
    }
    const inflight = bootstrapWireInflight.get(seasonMode);
    if (inflight) {
      return inflight;
    }
  }
  const ttlMs = (seasonMode === "2026" || seasonMode === "2025" || seasonMode === "2024") ? 10 * 60 * 1e3 : 90 * 1e3;
  const promise = (async () => {
    const rawPayload = await getBootstrapPayload(seasonMode, forceRefresh);
    const wirePayload = packBootstrapWirePayload(rawPayload);
    const jsonBuffer = Buffer.from(JSON.stringify(wirePayload), "utf8");
    const gzipBuffer = zlib.gzipSync(jsonBuffer, { level: 6 });
    const entry = { wirePayload, jsonBuffer, gzipBuffer };
    bootstrapWireBuffersCache.set(seasonMode, { expiresAt: Date.now() + ttlMs, data: entry });
    return entry;
  })();
  bootstrapWireInflight.set(seasonMode, promise);
  try {
    return await promise;
  } finally {
    bootstrapWireInflight.delete(seasonMode);
  }
}
async function getBootstrapWirePayload(seasonMode = "continuous", forceRefresh = false) {
  const { wirePayload } = await getBootstrapWireBuffers(seasonMode, forceRefresh);
  return wirePayload;
}
async function searchLeaguePlayers(query) {
  const norm = normalizeText(query);
  if (norm.length < 2) return [];
  const [biosMap, full] = await Promise.all([getPlayerBiosMap(false), getFullLeagueMemory(false)]);
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const p of full.allPlayers) {
    if (normalizeText(`${p.name} ${p.teamAbbr} ${p.teamName}`).includes(norm)) {
      seen.add(p.id);
      out.push({ id: p.id, name: p.name, teamAbbr: p.teamAbbr, position: p.position });
      if (out.length >= 16) return out;
    }
  }
  for (const b of biosMap.values()) {
    if (seen.has(b.id)) continue;
    if (normalizeText(`${b.name} ${b.teamAbbr}`).includes(norm)) {
      seen.add(b.id);
      out.push({ id: b.id, name: b.name, teamAbbr: b.teamAbbr, position: b.position });
      if (out.length >= 20) break;
    }
  }
  return out;
}
async function getSinglePlayerSummary(playerId, seasonMode = "continuous") {
  if (seasonMode === "2027") {
    const [s2027, biosMap] = await Promise.all([buildSingleSeasonDataset("2026-27", false), getPlayerBiosMap(false)]);
    const p = s2027.playersById.get(playerId);
    if (p) return p;
    const bio = biosMap.get(playerId);
    if (!bio) return null;
    const tMeta = NBA_TEAMS_MAP[bio.teamAbbr];
    return { id: bio.id, name: bio.name, teamId: bio.teamId || tMeta?.id || "", teamAbbr: bio.teamAbbr || "NBA", teamName: tMeta?.name || bio.teamAbbr || "NBA", position: bio.position || "G-F", jersey: bio.jersey || void 0, height: bio.height || void 0, country: bio.country || void 0, ...(bio.birthYear ? { birthYear: bio.birthYear } : {}), ...(bio.fromYear ? { fromYear: bio.fromYear } : {}), ...(bio.draftYear ? { draftYear: bio.draftYear } : {}), ...(typeof bio.experienceYears === "number" ? { experienceYears: bio.experienceYears } : {}), games: [] };
  }
  if (seasonMode === "2026") {
    const [s2026, biosMap] = await Promise.all([buildSingleSeasonDataset("2025-26", false), getPlayerBiosMap(false)]);
    const p = s2026.playersById.get(playerId);
    if (p) return p;
    const bio = biosMap.get(playerId);
    if (!bio) return null;
    const tMeta = NBA_TEAMS_MAP[bio.teamAbbr];
    return { id: bio.id, name: bio.name, teamId: bio.teamId || tMeta?.id || "", teamAbbr: bio.teamAbbr || "NBA", teamName: tMeta?.name || bio.teamAbbr || "NBA", position: bio.position || "G-F", jersey: bio.jersey || void 0, height: bio.height || void 0, country: bio.country || void 0, ...(bio.birthYear ? { birthYear: bio.birthYear } : {}), ...(bio.fromYear ? { fromYear: bio.fromYear } : {}), ...(bio.draftYear ? { draftYear: bio.draftYear } : {}), ...(typeof bio.experienceYears === "number" ? { experienceYears: bio.experienceYears } : {}), games: [] };
  }
  if (seasonMode === "2025") {
    const [s2025, biosMap] = await Promise.all([buildSingleSeasonDataset("2024-25", false), getPlayerBiosMap(false)]);
    const p = s2025.playersById.get(playerId);
    if (p) return p;
    const bio = biosMap.get(playerId);
    if (!bio) return null;
    const tMeta = NBA_TEAMS_MAP[bio.teamAbbr];
    return { id: bio.id, name: bio.name, teamId: bio.teamId || tMeta?.id || "", teamAbbr: bio.teamAbbr || "NBA", teamName: tMeta?.name || bio.teamAbbr || "NBA", position: bio.position || "G-F", jersey: bio.jersey || void 0, height: bio.height || void 0, country: bio.country || void 0, ...(bio.birthYear ? { birthYear: bio.birthYear } : {}), ...(bio.fromYear ? { fromYear: bio.fromYear } : {}), ...(bio.draftYear ? { draftYear: bio.draftYear } : {}), ...(typeof bio.experienceYears === "number" ? { experienceYears: bio.experienceYears } : {}), games: [] };
  }
  if (seasonMode === "2024") {
    const [s2024, biosMap] = await Promise.all([buildSingleSeasonDataset("2023-24", false), getPlayerBiosMap(false)]);
    const p = s2024.playersById.get(playerId);
    if (p) return p;
    const bio = biosMap.get(playerId);
    if (!bio) return null;
    const tMeta = NBA_TEAMS_MAP[bio.teamAbbr];
    return { id: bio.id, name: bio.name, teamId: bio.teamId || tMeta?.id || "", teamAbbr: bio.teamAbbr || "NBA", teamName: tMeta?.name || bio.teamAbbr || "NBA", position: bio.position || "G-F", jersey: bio.jersey || void 0, height: bio.height || void 0, country: bio.country || void 0, ...(bio.birthYear ? { birthYear: bio.birthYear } : {}), ...(bio.fromYear ? { fromYear: bio.fromYear } : {}), ...(bio.draftYear ? { draftYear: bio.draftYear } : {}), ...(typeof bio.experienceYears === "number" ? { experienceYears: bio.experienceYears } : {}), games: [] };
  }
  const [full, biosMap] = await Promise.all([getFullLeagueMemory(false), getPlayerBiosMap(false)]);
  const p = full.allPlayers.find((x) => x.id === playerId);
  if (p) return p;
  const bio = biosMap.get(playerId);
  if (!bio) return null;
  const tMeta = NBA_TEAMS_MAP[bio.teamAbbr];
  return { id: bio.id, name: bio.name, teamId: bio.teamId || tMeta?.id || "", teamAbbr: bio.teamAbbr || "NBA", teamName: tMeta?.name || bio.teamAbbr || "NBA", position: bio.position || "G-F", jersey: bio.jersey || void 0, height: bio.height || void 0, country: bio.country || void 0, ...(bio.birthYear ? { birthYear: bio.birthYear } : {}), ...(bio.fromYear ? { fromYear: bio.fromYear } : {}), ...(bio.draftYear ? { draftYear: bio.draftYear } : {}), ...(typeof bio.experienceYears === "number" ? { experienceYears: bio.experienceYears } : {}), games: [] };
}
let cachedInspectorBenchmarks = null;
async function getPlayerInspectorDossier(playerId) {
  const [full, biosMap] = await Promise.all([getFullLeagueMemory(false), getPlayerBiosMap(false)]);
  const pContinuous = full.allPlayers.find((x) => x.id === playerId);
  const p2027 = full.s2027.playersById.get(playerId);
  const p2026 = full.s2026.playersById.get(playerId);
  let player = pContinuous || null;
  if (!player) {
    const bio = biosMap.get(playerId);
    if (!bio) return null;
    const tMeta = NBA_TEAMS_MAP[bio.teamAbbr];
    player = { id: bio.id, name: bio.name, teamId: bio.teamId || tMeta?.id || "", teamAbbr: bio.teamAbbr || "NBA", teamName: tMeta?.name || bio.teamAbbr || "NBA", position: bio.position || "G-F", jersey: bio.jersey || void 0, height: bio.height || void 0, country: bio.country || void 0, ...(bio.birthYear ? { birthYear: bio.birthYear } : {}), ...(bio.fromYear ? { fromYear: bio.fromYear } : {}), ...(bio.draftYear ? { draftYear: bio.draftYear } : {}), ...(typeof bio.experienceYears === "number" ? { experienceYears: bio.experienceYears } : {}), games: [] };
  }
  const now = Date.now();
  if (!cachedInspectorBenchmarks || cachedInspectorBenchmarks.expiresAt <= now) {
    let latestLeagueDate2027 = "";
    for (const t of full.s2027.teamsByAbbr.values()) {
      if (t.games[0]?.date && t.games[0].date > latestLeagueDate2027) {
        latestLeagueDate2027 = t.games[0].date;
      }
    }
    if (!latestLeagueDate2027) {
      latestLeagueDate2027 = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    }
    const cutoffCycle = seasonCycleDay(latestLeagueDate2027);
    const players2027 = [...full.s2027.playersById.values()];
    const players2026 = [...full.s2026.playersById.values()];
    cachedInspectorBenchmarks = { expiresAt: now + 5 * 60 * 1e3, latestLeagueDate2027, benchmarksByScope: { continuous: buildExtendedPlayerBenchmarks(full.allPlayers), s2027: buildExtendedPlayerBenchmarks(players2027), s2026: buildExtendedPlayerBenchmarks(players2026), sameDate2026: buildExtendedPlayerBenchmarks(players2026, (g) => seasonCycleDay(g.date) <= cutoffCycle) } };
  }
  return { player, advanced2027: p2027?.advanced, advanced2026: p2026?.advanced, latestLeagueDate2027: cachedInspectorBenchmarks.latestLeagueDate2027, benchmarksByScope: cachedInspectorBenchmarks.benchmarksByScope };
}
async function getTeamRoster(teamId) {
  const biosMap = await getPlayerBiosMap(false);
  const rawUpper = String(teamId || "").toUpperCase().trim();
  const matchedMeta =
    NBA_TEAMS_MAP[rawUpper] ||
    Object.values(NBA_TEAMS_MAP).find((tm) => String(tm.id) === String(teamId));
  const targetAbbr = matchedMeta?.abbr || "";
  const targetId = matchedMeta?.id || String(teamId || "");
  const roster = [];
  const seen = /* @__PURE__ */ new Set();
  for (const b of biosMap.values()) {
    if (b.teamId === targetId || (targetAbbr && b.teamAbbr === targetAbbr)) {
      seen.add(b.id);
      roster.push({ id: b.id, name: b.name, position: b.position || "JUG", jersey: b.jersey || "0", height: b.height || void 0, country: b.country || void 0, ...(b.birthYear ? { birthYear: b.birthYear } : {}) });
    }
  }
  if (roster.length === 0 && targetAbbr) {
    const s2027 = await buildSingleSeasonDataset("2026-27", false);
    for (const p of s2027.playersById.values()) {
      if (p.teamAbbr === targetAbbr && !seen.has(p.id)) {
        seen.add(p.id);
        roster.push({ id: p.id, name: p.name, position: p.position || "JUG", jersey: p.jersey || "0", height: p.height, country: p.country, ...(p.birthYear ? { birthYear: p.birthYear } : {}) });
      }
    }
  }
  roster.sort((a, b) => {
    const na = parseInt(a.jersey, 10);
    const nb = parseInt(b.jersey, 10);
    if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
    return a.name.localeCompare(b.name);
  });
  return roster;
}

async function syncNbaSnapshotToDisk(options) {
  const prev2027 = readNbaSeasonSnapshotFromDisk("2026-27");
  const prevGames2027 = prev2027 ? Math.round(prev2027.teams.reduce((acc, t) => acc + t.games.length, 0) / 2) : 0;
  const forceFull2026 = Boolean(options?.forceFull2026) || !hasNbaSeasonSnapshotOnDisk("2025-26");
  const biosMap = await getPlayerBiosMap(true, { forceLiveStats: true });

  let statsLiveSucceeded = false;
  try {
    const probe = await cachedFetchJson("https://stats.nba.com/stats/leaguestandingsv3?GroupBy=conf&LeagueID=00&Season=2026-27&SeasonType=Regular%20Season&Section=overall", 60 * 1e3, NBA_STATS_HEADERS, 8e3, true);
    statsLiveSucceeded = parseNbaResultSet(probe).length >= 30;
  } catch {
    statsLiveSucceeded = false;
  }

  const s2027 = await buildSingleSeasonDataset("2026-27", true, { forceLiveStats: true, cdnMaxGames: 180, cdnTimeoutMs: 4e4 });
  if (prev2027) {
    const prevPlayersById = new Map(prev2027.players.map((p) => [p.id, p]));
    for (const [pid, curP] of s2027.playersById.entries()) {
      if (!curP.advanced) {
        const prevP = prevPlayersById.get(pid);
        if (prevP?.advanced) curP.advanced = { ...prevP.advanced };
      }
    }
    const prevTeamsByAbbr = new Map(prev2027.teams.map((t) => [t.abbreviation, t]));
    for (const [abbr, curT] of s2027.teamsByAbbr.entries()) {
      if (!curT.advanced) {
        const prevT = prevTeamsByAbbr.get(abbr);
        if (prevT?.advanced) curT.advanced = { ...prevT.advanced };
      }
    }
  }

  const generatedAt = (/* @__PURE__ */ new Date()).toISOString();
  const lastSyncedSource = statsLiveSucceeded ? "nba_stats_live" : "cdn_delta_only";
  const serialized2027 = serializeSeasonDatasetForSnapshot(s2027);
  const teamGames2027 = Math.round(serialized2027.teams.reduce((acc, t) => acc + t.games.length, 0) / 2);

  if (teamGames2027 < prevGames2027) {
    throw new Error(`Guardia de no-regresi\xF3n activada: el nuevo snapshot ten\xEDa ${teamGames2027} partidos 2026-27 frente a ${prevGames2027} previos.`);
  }

  // 1.Sincronización Diaria Ligera: reescribir solo bios + temporada activa 2026-27
  const biosList = [...biosMap.values()];
  const biosWritten = writeNbaBiosSnapshotToDisk(biosList, { generatedAt, lastSyncedSource });
  const s2027Written = writeNbaSeasonSnapshotToDisk("2026-27", serialized2027, { generatedAt, lastSyncedSource });

  // 2. Solo reescribir 2025-26 si se solicitó --full o si no existía el archivo modular en disco
  let serialized2026 = null;
  if (forceFull2026) {
    const s2026 = await buildSingleSeasonDataset("2025-26", true, { forceLiveStats: true });
    serialized2026 = serializeSeasonDatasetForSnapshot(s2026);
    writeNbaSeasonSnapshotToDisk("2025-26", serialized2026, { generatedAt, lastSyncedSource });
  } else {
    serialized2026 = readNbaSeasonSnapshotFromDisk("2025-26");
  }

  // 3. Garantizar que archivos modulares cerrados 2024-25 y 2023-24 existan sin reescribirlos en sync diario
  if (!hasNbaSeasonSnapshotOnDisk("2024-25")) {
    const s2025Snap = readNbaSeasonSnapshotFromDisk("2024-25");
    if (s2025Snap) writeNbaSeasonSnapshotToDisk("2024-25", s2025Snap, { generatedAt, lastSyncedSource });
  }
  if (!hasNbaSeasonSnapshotOnDisk("2023-24")) {
    const s2024Snap = readNbaSeasonSnapshotFromDisk("2023-24");
    if (s2024Snap) writeNbaSeasonSnapshotToDisk("2023-24", s2024Snap, { generatedAt, lastSyncedSource });
  }

  const teamGames2026 = serialized2026 ? Math.round(serialized2026.teams.reduce((acc, t) => acc + t.games.length, 0) / 2) : 0;
  const players2026 = serialized2026?.players?.length || 0;

  let advancedSnapshotMeta = null;
  try {
    advancedSnapshotMeta = await syncNbaAdvancedSnapshotToDisk({ forceLive: statsLiveSucceeded });
  } catch (advErr) {
    console.warn("[RadarNBA] Fallo secundario generando snapshot avanzado:", advErr);
  }

  return {
    filePath: s2027Written.filePath,
    biosFilePath: biosWritten.filePath,
    bytesCompressed: s2027Written.bytesCompressed + biosWritten.bytesCompressed,
    bytesUncompressed: s2027Written.bytesUncompressed + biosWritten.bytesUncompressed,
    lastSyncedSource,
    biosCount: biosList.length,
    players2026,
    players2027: serialized2027.players.length,
    teamGames2026,
    teamGames2027,
    advancedSnapshot: advancedSnapshotMeta,
  };
}

export {
  buildSingleSeasonDataset,
  getFullLeagueMemory,
  fetchLiveScoreboardGames,
  getScoreboardDeltaPayload,
  enrichPlayersWithBiosMeta,
  getBootstrapPayload,
  getBootstrapWireBuffers,
  getBootstrapWirePayload,
  searchLeaguePlayers,
  getSinglePlayerSummary,
  getPlayerInspectorDossier,
  getTeamRoster,
  syncNbaSnapshotToDisk,
};
