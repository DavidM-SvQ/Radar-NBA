// @ts-nocheck
import { STATIC_SCHEDULE_2027 } from "../../utils/staticSchedule.ts";
import { NBA_TEAMS_MAP } from "../../utils/teamLogos.ts";
import { getLeagueHeroicShots } from "../nbaAdvancedStatsService.ts";
import { getCompletedSpecialExhibitionGames2027 } from "../nbaSnapshotStore.ts";
import { translateHeroicShotActionCompactEs } from "../../utils/heroicPlayEs.ts";
import {
  KNOWN_SPANISH_NBA_PLAYERS,
  NBA_LIVE_HEADERS,
  NBA_TEAM_ARENAS,
  buildShortPlayerName,
  computeHollingerGmSc,
  formatThousandsEs,
  isSpanishPlayerCheck,
  normalizeEspnTeamAbbr,
  normalizePlain,
  parseIsoMinutes,
  round1,
  sanitizeJersey,
} from "./scoutingConstants.ts";
import { reportInflight, reportInflightStartedAt, reportMemoryCache } from "./scoutingNarrativeCache.ts";
import { classifyAbsenceOrDnp, translateMedicalDetailEs } from "./scoutingMedicalEs.ts";

export function createScoutingGameReport(
  deps: any,
  helpers: {
    fetchLeagueScheduleGames: (forceRefresh?: boolean) => Promise<any[]>;
    fetchEspnInjuriesByName: (forceRefresh?: boolean) => Promise<Map<string, any>>;
    fetchPlayByPlayFoulOuts: (...args: any[]) => Promise<Map<string, any>>;
    fetchPlayByPlayHighlights: (...args: any[]) => Promise<any>;
    resolveTeamNextGameInfo: (params: any) => Promise<any>;
  }
) {
  const {
    fetchLeagueScheduleGames,
    fetchEspnInjuriesByName,
    fetchPlayByPlayFoulOuts,
    fetchPlayByPlayHighlights,
    resolveTeamNextGameInfo,
  } = helpers;

  async function computeGameOfficialReportData(eventId, forceRefresh = false, cacheKey = `game_official_report_v6:${eventId}`) {
    const [full, biosMap, scheduleGames] = await Promise.all([deps.getFullLeagueMemory(), deps.getPlayerBiosMap(forceRefresh), fetchLeagueScheduleGames(forceRefresh)]);
    let homeTeamObj;
    let homeLog;
    let awayTeamObj;
    let awayLog;
    let specGame = null;
    const staticSched = scheduleGames.find((s) => s.gameId === eventId) || STATIC_SCHEDULE_2027.find((s) => s.gameId === eventId);
    for (const t of full.teams) {
      const g = t.games.find((x) => x.eventId === eventId);
      if (g) {
        const isHome = staticSched ? t.abbreviation === staticSched.homeAbbr : g.isHome;
        if (isHome) {
          homeTeamObj = t;
          homeLog = { ...g, isHome: true };
        } else {
          awayTeamObj = t;
          awayLog = { ...g, isHome: false };
        }
      }
    }
    if (!homeTeamObj || !homeLog || !awayTeamObj || !awayLog) {
      const specialGames = await getCompletedSpecialExhibitionGames2027(biosMap, { forceRefresh });
      specGame = specialGames.find((sg) => sg.eventId === eventId) || null;
      if (specGame) {
        homeTeamObj = full.teams.find((t) => t.abbreviation === specGame.homeAbbr);
        awayTeamObj = full.teams.find((t) => t.abbreviation === specGame.awayAbbr);
        if (homeTeamObj && awayTeamObj) {
          homeLog = { ...specGame.homeLog, isHome: true };
          awayLog = { ...specGame.awayLog, isHome: false };
        }
      }
    }
    if (!homeTeamObj || !homeLog || !awayTeamObj || !awayLog) {
      throw new Error(`Encuentro ${eventId} no encontrado en el registro oficial NBA.`);
    }
    const gameDate = homeLog.date.slice(0, 10);
    const seasonLabel = homeLog.seasonLabel;
    const homeAbbr = homeTeamObj.abbreviation;
    const awayAbbr = awayTeamObj.abbreviation;
    const playerById = new Map();
    for (const p of full.allPlayers) {
      playerById.set(p.id, p);
    }
    const espnInjuriesMap = seasonLabel === "2026-27" ? await fetchEspnInjuriesByName(forceRefresh) : new Map();
    let cdnGame = null;
    if (/^00\d{8}$/.test(eventId)) {
      const ttl = seasonLabel === "2026-27" ? 10 * 60 * 1e3 : 120 * 60 * 1e3;
      try {
        const bj = await deps.cachedFetchJson(`https://cdn.nba.com/static/json/liveData/boxscore/boxscore_${eventId}.json`, ttl, NBA_LIVE_HEADERS, 9e3, forceRefresh);
        if (bj && bj.game) {
          cdnGame = bj.game;
        }
      } catch (err) {
        console.warn(`NBA CDN boxscore fallback for ${eventId}:`, err);
      }
    }

    const cdnAwayPeriods = Array.isArray(cdnGame?.awayTeam?.periods) ? cdnGame.awayTeam.periods : [];
    const cdnHomePeriods = Array.isArray(cdnGame?.homeTeam?.periods) ? cdnGame.homeTeam.periods : [];

    let espnEventData = null;
    if (cdnAwayPeriods.length === 0 || cdnHomePeriods.length === 0 || !cdnGame?.attendance || !cdnGame?.officials?.length) {
      try {
        const yyyymmdd = gameDate.replace(/-/g, "");
        const sbData = await deps.cachedFetchJson(
          `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${yyyymmdd}`,
          15 * 60 * 1000,
          {},
          6500,
          forceRefresh
        );
        const events = Array.isArray(sbData?.events) ? sbData.events : [];
        for (const ev of events) {
          const comp = ev?.competitions?.[0];
          const competitors = Array.isArray(comp?.competitors) ? comp.competitors : [];
          const awayComp = competitors.find((c) => normalizeEspnTeamAbbr(c?.team?.abbreviation || "") === awayAbbr);
          const homeComp = competitors.find((c) => normalizeEspnTeamAbbr(c?.team?.abbreviation || "") === homeAbbr);
          if (awayComp && homeComp) {
            espnEventData = {
              evId: String(ev?.id || ""),
              awayLinescores: Array.isArray(awayComp.linescores) ? awayComp.linescores : [],
              homeLinescores: Array.isArray(homeComp.linescores) ? homeComp.linescores : [],
              attendance: Number(comp?.attendance) || 0,
              officials: Array.isArray(comp?.officials)
                ? comp.officials.map((o) => String(o?.fullName || o?.displayName || o?.name || "").trim()).filter(Boolean)
                : [],
              venueName: String(comp?.venue?.fullName || "").trim(),
              venueCity: String(comp?.venue?.address?.city || "").trim(),
            };
            break;
          }
        }
      } catch (err) {
        console.warn(`ESPN Scoreboard fallback for ${gameDate} ${awayAbbr}@${homeAbbr}:`, err);
      }
    }

    const fallbackArena = NBA_TEAM_ARENAS[homeAbbr] || { arenaName: `Pabellón de ${homeTeamObj.shortName}`, arenaCity: homeTeamObj.name };
    const arenaName = String(cdnGame?.arena?.arenaName || "").trim() || String(specGame?.arenaName || "").trim() || String(espnEventData?.venueName || "").trim() || fallbackArena.arenaName;
    const arenaCity = String(cdnGame?.arena?.arenaCity || "").trim() || String(specGame?.arenaCity || "").trim() || String(espnEventData?.venueCity || "").trim() || fallbackArena.arenaCity;
    const rawAttendance = Number(cdnGame?.attendance) || Number(espnEventData?.attendance) || 0;
    const attendance = rawAttendance > 0 ? rawAttendance : null;
    const attendanceFormatted = attendance !== null ? `${formatThousandsEs(attendance)} espectadores` : "Aforo oficial NBA";
    const rawDuration = Number(cdnGame?.duration) || 0;
    const durationMinutes = rawDuration > 0 ? rawDuration : 135;
    const cdnOfficials = Array.isArray(cdnGame?.officials) ? cdnGame.officials.map((o) => String(o?.name || "").trim()).filter(Boolean) : [];
    const officials = cdnOfficials.length > 0 ? cdnOfficials : (espnEventData?.officials || []);

    const periods = [];
    if (cdnAwayPeriods.length > 0 && cdnHomePeriods.length > 0) {
      const maxLen = Math.max(cdnAwayPeriods.length, cdnHomePeriods.length);
      for (let i = 0; i < maxLen; i++) {
        const ap = cdnAwayPeriods[i];
        const hp = cdnHomePeriods[i];
        const pNum = Number(ap?.period || hp?.period || i + 1);
        const isOt = pNum > 4 || String(ap?.periodType || "").toUpperCase() === "OVERTIME";
        const otIdx = pNum - 4;
        periods.push({ period: pNum, label: isOt ? (maxLen > 5 ? `PR${otIdx}` : "PR") : `${pNum}Q`, isOvertime: isOt, awayScore: Number(ap?.score) || 0, homeScore: Number(hp?.score) || 0 });
      }
    } else if (espnEventData && espnEventData.awayLinescores.length > 0 && espnEventData.homeLinescores.length > 0) {
      const maxLen = Math.max(espnEventData.awayLinescores.length, espnEventData.homeLinescores.length);
      for (let i = 0; i < maxLen; i++) {
        const ap = espnEventData.awayLinescores[i];
        const hp = espnEventData.homeLinescores[i];
        const pNum = i + 1;
        const isOt = pNum > 4;
        const otIdx = pNum - 4;
        periods.push({ period: pNum, label: isOt ? (maxLen > 5 ? `PR${otIdx}` : "PR") : `${pNum}Q`, isOvertime: isOt, awayScore: Number(ap?.value) || 0, homeScore: Number(hp?.value) || 0 });
      }
    }
    const isOvertime = periods.some((p) => p.isOvertime);
    const overtimeCount = periods.filter((p) => p.isOvertime).length;
    const winnerSideKey = awayLog.pointsFor > homeLog.pointsFor ? "away" : "home";
    const winnerAbbr = winnerSideKey === "away" ? awayAbbr : homeAbbr;
    let decisivePeriodLabel = Math.abs(awayLog.pointsFor - homeLog.pointsFor) <= 5 ? "Desenlace en el clutch final" : `Dominio sostenido de ${winnerAbbr}`;
    if (periods.length > 0) {
      let bestSwing = -999;
      let bestP = periods[0];
      for (const p of periods) {
        const swing = winnerSideKey === "away" ? p.awayScore - p.homeScore : p.homeScore - p.awayScore;
        if (swing > bestSwing) {
          bestSwing = swing;
          bestP = p;
        }
      }
      if (bestP.isOvertime) {
        decisivePeriodLabel = `${bestP.label} (${bestP.awayScore}-${bestP.homeScore} \xB7 +${bestSwing} ${winnerAbbr})`;
      } else if (bestSwing >= 6) {
        decisivePeriodLabel = `${bestP.label} (${bestP.awayScore}-${bestP.homeScore} \xB7 +${bestSwing} ${winnerAbbr})`;
      } else {
        const p4 = periods.find((p) => p.period === 4) || bestP;
        decisivePeriodLabel = `Cierre en ${p4.label} (${p4.awayScore}-${p4.homeScore})`;
      }
    }
    const computeRecordUpToDate = (tm) => {
      const slice = tm.games.filter((g) => g.seasonLabel === seasonLabel && g.date.slice(0, 10) <= gameDate);
      const w = slice.filter((g) => g.result === "W").length;
      const l = slice.length - w;
      return `${w}-${l}`;
    };
    const spanishDetails = [];
    const milestonesList = [];
    const seenSpanishIds = new Set();
    const buildSideReport = (sideRole, teamObj, teamLog, cdnTeam, oppAbbr) => {
      const abbr = teamObj.abbreviation;
      const isWinner = teamLog.result === "W";
      const starters = [];
      const bench = [];
      const absencesAndDnp = [];
      const playedIdsTonight = new Set();
      const listedIdsTonight = new Set();
      const cdnPlayers = Array.isArray(cdnTeam?.players) ? cdnTeam.players : [];
      if (cdnPlayers.length > 0) {
        for (const cp of cdnPlayers) {
          const pid = String(cp?.personId || "");
          if (pid) listedIdsTonight.add(pid);
          const bio = pid ? biosMap.get(pid) : void 0;
          const fullName = String(cp?.name || "").trim() || bio?.name || "Jugador NBA";
          const shortName = buildShortPlayerName(fullName, cp?.firstName, cp?.familyName);
          const jersey = sanitizeJersey(cp?.jerseyNum, bio?.jersey);
          const position = String(cp?.position || "").trim() || bio?.position || "JUG";
          const country = bio?.country || "";
          const isSpanish = isSpanishPlayerCheck(fullName, country);
          const playedFlag = String(cp?.played || "") === "1";
          const statusStr = String(cp?.status || "ACTIVE").toUpperCase();
          const minParsed = parseIsoMinutes(cp?.statistics?.minutes);
          if (!playedFlag || statusStr !== "ACTIVE" || minParsed.decimal <= 0) {
            const isActiveOnBench = statusStr === "ACTIVE";
            const category = isActiveOnBench ? "dnp_bench" : "inactive";
            const espnInj = espnInjuriesMap.get(normalizePlain(fullName));
            const classified = classifyAbsenceOrDnp(isActiveOnBench, cp?.notPlayingReason, cp?.notPlayingDescription, espnInj);
            const plMem = pid ? playerById.get(pid) : void 0;
            const sLogs = plMem ? plMem.games.filter((g) => g.seasonLabel === seasonLabel) : [];
            const avgMin = sLogs.length >= 2 ? round1(sLogs.reduce((s, g) => s + g.minutes, 0) / sLogs.length) : void 0;
            const avgPts = sLogs.length >= 2 ? round1(sLogs.reduce((s, g) => s + g.points, 0) / sLogs.length) : void 0;
            const baselineTail = avgMin !== void 0 && avgPts !== void 0 && avgMin >= 12 && classified.statusType !== "coach_decision" && classified.statusType !== "gleague" ? ` \xB7 Media ${avgPts.toFixed(1)} PTS y ${avgMin.toFixed(1)} MIN` : "";
            const enrichedNote = `${classified.note}${baselineTail}`;
            absencesAndDnp.push({ playerId: pid || void 0, name: fullName, jersey, category, statusType: classified.statusType, statusLabel: classified.statusLabel, statusTone: classified.statusTone, priorityRank: classified.priorityRank, ptsAvg: avgPts, minAvg: avgMin, note: enrichedNote, isSpanish });
            if (isSpanish && pid && !seenSpanishIds.has(pid)) {
              seenSpanishIds.add(pid);
              spanishDetails.push({ playerId: pid, name: fullName, jersey, teamAbbr: abbr, played: false, lineSummary: `#${jersey} ${fullName} (${abbr}) \u2014 ${classified.statusLabel}: ${enrichedNote}` });
            }
            continue;
          }
          playedIdsTonight.add(pid);
          const st = cp.statistics || {};
          const pts = Number(st.points) || 0;
          const reb = Number(st.reboundsTotal) || 0;
          const oreb = Number(st.reboundsOffensive) || 0;
          const dreb = Number(st.reboundsDefensive) || 0;
          const ast = Number(st.assists) || 0;
          const stl = Number(st.steals) || 0;
          const blk = Number(st.blocks) || 0;
          const tov = Number(st.turnovers) || 0;
          const pf = Number(st.foulsPersonal) || 0;
          const pm = Number(st.plusMinusPoints) || 0;
          const fgm = Number(st.fieldGoalsMade) || 0;
          const fga = Number(st.fieldGoalsAttempted) || 0;
          const fg3m = Number(st.threePointersMade) || 0;
          const fg3a = Number(st.threePointersAttempted) || 0;
          const ftm = Number(st.freeThrowsMade) || 0;
          const fta = Number(st.freeThrowsAttempted) || 0;
          const fgPct = fga > 0 ? round1(fgm / fga * 100) : 0;
          const fg3Pct = fg3a > 0 ? round1(fg3m / fg3a * 100) : 0;
          const ftPct = fta > 0 ? round1(ftm / fta * 100) : 0;
          const tsDenom = 2 * (fga + 0.44 * fta);
          const tsPct = tsDenom > 0 ? round1(pts / tsDenom * 100) : 0;
          const gmSc = computeHollingerGmSc({ points: pts, fgm, fga, ftm, fta, oreb, dreb, stl, ast, blk, pf, tov });
          const tens = [pts, reb, ast, stl, blk].filter((v) => v >= 10).length;
          const tripleDouble = pts >= 10 && reb >= 10 && ast >= 10;
          const doubleDouble = !tripleDouble && tens >= 2;
          const lineObj = { playerId: pid, name: fullName, shortName, jersey, position, country, isSpanish, isStarter: String(cp?.starter || "") === "1", minutes: minParsed.decimal, minutesFormatted: minParsed.formatted, points: pts, rebounds: reb, oreb, dreb, assists: ast, steals: stl, blocks: blk, turnovers: tov, fouls: pf, plusMinus: pm, fgm, fga, fgPct, fg3m, fg3a, fg3Pct, ftm, fta, ftPct, tsPct, gameScore: gmSc, ptsPaint: typeof st.pointsInThePaint === "number" ? st.pointsInThePaint : void 0, ptsFastBreak: typeof st.pointsFastBreak === "number" ? st.pointsFastBreak : void 0, doubleDouble, tripleDouble };
          if (lineObj.isStarter) starters.push(lineObj);
          else bench.push(lineObj);
          if (isSpanish && !seenSpanishIds.has(pid)) {
            seenSpanishIds.add(pid);
            spanishDetails.push({ playerId: pid, name: fullName, jersey, teamAbbr: abbr, played: true, lineSummary: `#${jersey} ${fullName} (${abbr}): ${pts} PTS, ${reb} REB, ${ast} AST en ${minParsed.formatted} min (${fgm}/${fga} TC, ${pm >= 0 ? `+${pm}` : pm})` });
          }
          if (tripleDouble || doubleDouble) {
            milestonesList.push({ playerId: pid, name: fullName, jersey, teamAbbr: abbr, type: tripleDouble ? "TD" : "DD", detail: `#${jersey} ${fullName} (${abbr}): ${pts} PTS \xB7 ${reb} REB \xB7 ${ast} AST${stl >= 10 ? ` \xB7 ${stl} ROB` : ""}${blk >= 10 ? ` \xB7 ${blk} TAP` : ""}` });
          }
        }
      } else if (specGame && Array.isArray(specGame.playerLogs) && specGame.playerLogs.length > 0) {
        const memMatched = [];
        for (const pl of specGame.playerLogs) {
          if (pl.teamAbbr !== abbr) continue;
          const pid = String(pl.playerId || "");
          playedIdsTonight.add(pid);
          listedIdsTonight.add(pid);
          const bio = biosMap.get(pid);
          const fullName = String(pl.playerName || bio?.name || pid);
          const jersey = sanitizeJersey(pl.jersey, bio?.jersey);
          const country = bio?.country || "";
          const isSpanish = isSpanishPlayerCheck(fullName, country);
          const tens = [pl.points, pl.rebounds, pl.assists, pl.steals, pl.blocks].filter((v) => v >= 10).length;
          const tripleDouble = pl.points >= 10 && pl.rebounds >= 10 && pl.assists >= 10;
          const doubleDouble = !tripleDouble && tens >= 2;
          const minParsed = parseIsoMinutes(pl.minutes);
          const lineObj = { playerId: pid, name: fullName, shortName: buildShortPlayerName(fullName), jersey, position: pl.position || bio?.position || "JUG", country, isSpanish, isStarter: Boolean(pl.isStarter), minutes: pl.minutes, minutesFormatted: minParsed.formatted, points: pl.points, rebounds: pl.rebounds, oreb: pl.oreb, dreb: pl.dreb, assists: pl.assists, steals: pl.steals, blocks: pl.blocks, turnovers: pl.turnovers, fouls: pl.fouls, plusMinus: pl.plusMinus, fgm: pl.fgm, fga: pl.fga, fgPct: pl.fgPct, fg3m: pl.fg3m, fg3a: pl.fg3a, fg3Pct: pl.fg3Pct, ftm: pl.ftm, fta: pl.fta, ftPct: pl.ftPct, tsPct: pl.tsPct, gameScore: pl.gameScore, ptsPaint: Math.max(0, (pl.fgm - pl.fg3m) * 2), doubleDouble, tripleDouble };
          memMatched.push(lineObj);
          if (isSpanish && !seenSpanishIds.has(pid)) {
            seenSpanishIds.add(pid);
            spanishDetails.push({ playerId: pid, name: fullName, jersey, teamAbbr: abbr, played: true, lineSummary: `#${jersey} ${fullName} (${abbr}): ${pl.points} PTS, ${pl.rebounds} REB, ${pl.assists} AST en ${minParsed.formatted} min` });
          }
          if (tripleDouble || doubleDouble) {
            milestonesList.push({ playerId: pid, name: fullName, jersey, teamAbbr: abbr, type: tripleDouble ? "TD" : "DD", detail: `#${jersey} ${fullName} (${abbr}): ${pl.points} PTS \xB7 ${pl.rebounds} REB \xB7 ${pl.assists} AST` });
          }
        }
        memMatched.sort((a, b) => Number(b.isStarter) - Number(a.isStarter) || b.minutes - a.minutes);
        memMatched.forEach((pl, idx) => {
          if (pl.isStarter || (starters.length < 5 && idx < 5)) starters.push({ ...pl, isStarter: true });
          else bench.push({ ...pl, isStarter: false });
        });
      } else {
        const memMatched = [];
        for (const p of full.allPlayers) {
          const g = p.games.find((x) => x.eventId === eventId);
          if (!g) continue;
          const belongsHere = g.opponentAbbr === oppAbbr || g.isHome && sideRole === "home" || !g.isHome && sideRole === "away";
          if (!belongsHere) continue;
          playedIdsTonight.add(p.id);
          listedIdsTonight.add(p.id);
          const bio = biosMap.get(p.id);
          const jersey = sanitizeJersey(p.jersey, bio?.jersey);
          const country = p.country || bio?.country || "";
          const isSpanish = isSpanishPlayerCheck(p.name, country);
          const tens = [g.points, g.rebounds, g.assists, g.steals, g.blocks].filter((v) => v >= 10).length;
          const tripleDouble = g.points >= 10 && g.rebounds >= 10 && g.assists >= 10;
          const doubleDouble = !tripleDouble && tens >= 2;
          const minParsed = parseIsoMinutes(g.minutes);
          const lineObj = { playerId: p.id, name: p.name, shortName: buildShortPlayerName(p.name), jersey, position: p.position || bio?.position || "JUG", country, isSpanish, isStarter: false, minutes: g.minutes, minutesFormatted: minParsed.formatted, points: g.points, rebounds: g.rebounds, oreb: g.oreb, dreb: g.dreb, assists: g.assists, steals: g.steals, blocks: g.blocks, turnovers: g.turnovers, fouls: g.fouls, plusMinus: g.plusMinus, fgm: g.fgm, fga: g.fga, fgPct: g.fgPct, fg3m: g.fg3m, fg3a: g.fg3a, fg3Pct: g.fg3Pct, ftm: g.ftm, fta: g.fta, ftPct: g.ftPct, tsPct: g.tsPct, gameScore: g.gameScore, ptsPaint: Math.max(0, (g.fgm - g.fg3m) * 2), doubleDouble, tripleDouble };
          memMatched.push(lineObj);
          if (isSpanish && !seenSpanishIds.has(p.id)) {
            seenSpanishIds.add(p.id);
            spanishDetails.push({ playerId: p.id, name: p.name, jersey, teamAbbr: abbr, played: true, lineSummary: `#${jersey} ${p.name} (${abbr}): ${g.points} PTS, ${g.rebounds} REB, ${g.assists} AST en ${minParsed.formatted} min` });
          }
          if (tripleDouble || doubleDouble) {
            milestonesList.push({ playerId: p.id, name: p.name, jersey, teamAbbr: abbr, type: tripleDouble ? "TD" : "DD", detail: `#${jersey} ${p.name} (${abbr}): ${g.points} PTS \xB7 ${g.rebounds} REB \xB7 ${g.assists} AST` });
          }
        }
        memMatched.sort((a, b) => b.minutes - a.minutes);
        memMatched.forEach((pl, idx) => {
          pl.isStarter = idx < 5;
          if (idx < 5) starters.push(pl);
          else bench.push(pl);
        });
      }
      if (seasonLabel === "2026-27") {
        for (const p of full.allPlayers) {
          if (p.teamAbbr !== abbr) continue;
          const bio = biosMap.get(p.id);
          const isSp = isSpanishPlayerCheck(p.name, p.country || bio?.country);
          const seasonGames = p.games.filter((g) => g.seasonLabel === "2026-27");
          if (isSp && !seenSpanishIds.has(p.id)) {
            seenSpanishIds.add(p.id);
            const j = sanitizeJersey(p.jersey, bio?.jersey);
            const spInj = espnInjuriesMap.get(normalizePlain(p.name));
            const spCleanInj = spInj ? translateMedicalDetailEs(spInj.detail) : "";
            spanishDetails.push({ playerId: p.id, name: p.name, jersey: j, teamAbbr: abbr, played: false, lineSummary: spInj ? `#${j} ${p.name} (${abbr}) \u2014 Lesionado: Parte m\xE9dico (${spCleanInj || "baja m\xE9dica"})` : `#${j} ${p.name} (${abbr}) \u2014 Decisi\xF3n t\xE9cnica: Fuera de convocatoria sin parte m\xE9dico activo` });
          }
          if (playedIdsTonight.has(p.id) || listedIdsTonight.has(p.id)) continue;
          if (seasonGames.length < 2) continue;
          const avgMin = seasonGames.reduce((s, g) => s + g.minutes, 0) / seasonGames.length;
          const avgPts = seasonGames.reduce((s, g) => s + g.points, 0) / seasonGames.length;
          if (avgMin >= 14.5) {
            const espnInj = espnInjuriesMap.get(normalizePlain(p.name));
            const cleanInj = espnInj ? translateMedicalDetailEs(espnInj.detail) : "";
            absencesAndDnp.unshift({ playerId: p.id, name: p.name, jersey: sanitizeJersey(p.jersey, bio?.jersey), category: "rotation_absence", statusType: espnInj ? "injury" : "coach_decision", statusLabel: espnInj ? "Lesionado" : "Decisi\xF3n t\xE9cnica", statusTone: espnInj ? "rose" : "slate", priorityRank: espnInj ? 3 : 6, ptsAvg: round1(avgPts), minAvg: round1(avgMin), note: espnInj ? `Parte m\xE9dico: ${cleanInj || "baja m\xE9dica confirmada"} \xB7 Media ${avgPts.toFixed(1)} PTS y ${avgMin.toFixed(1)} MIN` : `Fuera de convocatoria sin parte m\xE9dico activo (media ${avgPts.toFixed(1)} PTS \xB7 ${avgMin.toFixed(1)} MIN)`, isSpanish: isSp });
          }
        }
        for (const b of biosMap.values()) {
          if (b.teamAbbr !== abbr) continue;
          if (isSpanishPlayerCheck(b.name, b.country) && !seenSpanishIds.has(b.id)) {
            seenSpanishIds.add(b.id);
            const j = sanitizeJersey(b.jersey);
            spanishDetails.push({ playerId: b.id, name: b.name, jersey: j, teamAbbr: abbr, played: false, lineSummary: `#${j} ${b.name} (${abbr}): en plantilla oficial, sin participaci\xF3n en el encuentro` });
          }
        }
      }
      starters.sort((a, b) => b.minutes - a.minutes || b.points - a.points);
      bench.sort((a, b) => b.minutes - a.minutes || b.points - a.points);
      const allPlayed = [...starters, ...bench];
      const cdnStats = cdnTeam?.statistics || {};
      const sumFouls = allPlayed.reduce((s, x) => s + x.fouls, 0);
      const sumBenchPts = bench.reduce((s, x) => s + x.points, 0);
      const teamPossEst = teamLog.fga + 0.44 * teamLog.fta + teamLog.tov;
      for (const pl of allPlayed) {
        const plPoss = pl.fga + 0.44 * pl.fta + pl.turnovers;
        if (teamPossEst > 0 && pl.minutes > 0) {
          const usgVal = plPoss / (teamPossEst * (pl.minutes / 48)) * 20;
          pl.usgEst = round1(Math.min(55, Math.max(0, usgVal)));
        } else {
          pl.usgEst = 0;
        }
        const plSummary = playerById.get(pl.playerId);
        const seasonLogs = plSummary ? plSummary.games.filter((g) => g.seasonLabel === seasonLabel && g.minutes > 0) : [];
        const otherSeasonGames = seasonLogs.filter((g) => g.eventId !== eventId);
        if (otherSeasonGames.length >= 1) {
          const totalGamesSample = otherSeasonGames.length + 1;
          const highs = {};
          const evalSeasonHigh = (colKey, tonightVal, extractOther, opts) => {
            if (opts?.qualifyTonight === false) return;
            if ((opts?.minPositive ?? true) && tonightVal <= 0) return;
            const eligibleOthers = opts?.qualifyOther ? otherSeasonGames.filter(opts.qualifyOther) : otherSeasonGames;
            if (eligibleOthers.length === 0) return;
            let maxOther = -Infinity;
            let tiedCount = 0;
            const eps = opts?.eps ?? 0.05;
            for (const og of eligibleOthers) {
              const v = extractOther(og);
              if (v > maxOther) maxOther = v;
            }
            if (!Number.isFinite(maxOther)) return;
            for (const og of eligibleOthers) {
              if (Math.abs(extractOther(og) - tonightVal) <= eps) {
                tiedCount++;
              }
            }
            if (tonightVal > maxOther + eps) {
              highs[colKey] = { mode: "sole", prevBest: round1(maxOther), gamesPlayed: totalGamesSample };
            } else if (Math.abs(tonightVal - maxOther) <= eps) {
              if (opts?.skipRoutinePerfectTie && tonightVal >= 99.9 && tiedCount >= 2) {
                return;
              }
              highs[colKey] = { mode: "tied", prevBest: round1(maxOther), gamesPlayed: totalGamesSample };
            }
          };
          evalSeasonHigh("min", pl.minutes, (g) => g.minutes, { eps: 0.09 });
          evalSeasonHigh("pts", pl.points, (g) => g.points);
          evalSeasonHigh("fgm", pl.fgm, (g) => g.fgm);
          evalSeasonHigh("fga", pl.fga, (g) => g.fga);
          evalSeasonHigh("fgPct", pl.fgPct, (g) => g.fgPct, { qualifyTonight: pl.fga >= 4, qualifyOther: (g) => g.fga >= 4, eps: 0.15, skipRoutinePerfectTie: true });
          evalSeasonHigh("fg3m", pl.fg3m, (g) => g.fg3m);
          evalSeasonHigh("fg3a", pl.fg3a, (g) => g.fg3a);
          evalSeasonHigh("fg3Pct", pl.fg3Pct, (g) => g.fg3Pct, { qualifyTonight: pl.fg3a >= 3, qualifyOther: (g) => g.fg3a >= 3, eps: 0.15, skipRoutinePerfectTie: true });
          evalSeasonHigh("ftm", pl.ftm, (g) => g.ftm);
          evalSeasonHigh("fta", pl.fta, (g) => g.fta);
          evalSeasonHigh("ftPct", pl.ftPct, (g) => g.ftPct, { qualifyTonight: pl.fta >= 4, qualifyOther: (g) => g.fta >= 4, eps: 0.15, skipRoutinePerfectTie: true });
          evalSeasonHigh("oreb", pl.oreb, (g) => g.oreb);
          evalSeasonHigh("dreb", pl.dreb, (g) => g.dreb);
          evalSeasonHigh("reb", pl.rebounds, (g) => g.rebounds);
          evalSeasonHigh("ast", pl.assists, (g) => g.assists);
          evalSeasonHigh("stl", pl.steals, (g) => g.steals);
          evalSeasonHigh("blk", pl.blocks, (g) => g.blocks);
          evalSeasonHigh("plusMinus", pl.plusMinus, (g) => g.plusMinus, { minPositive: true });
          evalSeasonHigh("gameScore", pl.gameScore, (g) => g.gameScore, { minPositive: true, eps: 0.09 });
          evalSeasonHigh("tsPct", pl.tsPct, (g) => g.tsPct, { qualifyTonight: pl.fga + pl.fta >= 5, qualifyOther: (g) => g.fga + g.fta >= 5, eps: 0.15 });
          evalSeasonHigh("usgEst", pl.usgEst || 0, (g) => g.usgEst || 0, { qualifyTonight: pl.minutes >= 10, qualifyOther: (g) => g.minutes >= 10, eps: 0.25 });
          if (Object.keys(highs).length > 0) {
            pl.seasonHighs = highs;
          }
        }
        const hasSeasonBase = seasonLogs.length >= 3;
        const avgMin = hasSeasonBase ? seasonLogs.reduce((s, g) => s + g.minutes, 0) / seasonLogs.length : void 0;
        const avgPts = hasSeasonBase ? seasonLogs.reduce((s, g) => s + g.points, 0) / seasonLogs.length : void 0;
        if (pl.fouls >= 6) {
          const roundedMin = Math.round(pl.minutes);
          absencesAndDnp.unshift({ playerId: pl.playerId, name: pl.name, jersey: pl.jersey, category: "foul_out", statusType: "foul_out", statusLabel: "Expulsado (6 faltas)", statusTone: "amber", priorityRank: 1, minutesPlayed: roundedMin, note: `Expulsado por 6 faltas personales (${roundedMin}') \xB7 ${pl.points} PTS \xB7 ${pl.rebounds} REB`, ptsAvg: avgPts !== void 0 ? round1(avgPts) : void 0, minAvg: avgMin !== void 0 ? round1(avgMin) : void 0, reason: "6 Faltas personales", isSpanish: pl.isSpanish });
        } else if (avgMin !== void 0 && avgPts !== void 0 && avgMin >= 16 && pl.minutes <= Math.min(11.5, avgMin * 0.42)) {
          const espnInj = espnInjuriesMap.get(normalizePlain(pl.name));
          const cleanInj = espnInj ? translateMedicalDetailEs(espnInj.detail) : "";
          absencesAndDnp.unshift({ playerId: pl.playerId, name: pl.name, jersey: pl.jersey, category: "in_game_setback", statusType: "in_game_setback", statusLabel: "Percance en pista", statusTone: "amber", priorityRank: 2, minutesPlayed: Math.round(pl.minutes), note: `Salida prematura${cleanInj ? ` (${cleanInj})` : ""} \xB7 Solo ${pl.minutesFormatted} min en pista (media habitual: ${avgMin.toFixed(1)} MIN \xB7 ${avgPts.toFixed(1)} PTS)`, ptsAvg: round1(avgPts), minAvg: round1(avgMin), reason: "Retirado prematuramente durante el encuentro", isSpanish: pl.isSpanish });
        }
      }
      absencesAndDnp.sort((a, b) => (a.priorityRank ?? 8) - (b.priorityRank ?? 8) || (b.ptsAvg ?? 0) - (a.ptsAvg ?? 0));
      const totals = { points: teamLog.pointsFor, fgm: teamLog.fgm, fga: teamLog.fga, fgPct: teamLog.fgPct, fg3m: teamLog.fg3m, fg3a: teamLog.fg3a, fg3Pct: teamLog.fg3Pct, ftm: teamLog.ftm, fta: teamLog.fta, ftPct: teamLog.ftPct, reb: teamLog.reb, oreb: teamLog.oreb, dreb: teamLog.dreb, ast: teamLog.ast, stl: teamLog.stl, blk: teamLog.blk, tov: teamLog.tov, fouls: typeof cdnStats.foulsPersonal === "number" ? cdnStats.foulsPersonal : sumFouls, efgPct: teamLog.efgPct, tsPct: teamLog.tsPct, offRtg: teamLog.offRtg, defRtg: teamLog.defRtg, netRtg: teamLog.netRtg, pace: teamLog.pace, ptsPaint: typeof cdnStats.pointsInThePaint === "number" ? cdnStats.pointsInThePaint : Math.round(teamLog.pointsFor * 0.42), ptsFastBreak: typeof cdnStats.pointsFastBreak === "number" ? cdnStats.pointsFastBreak : Math.round(teamLog.pointsFor * 0.14), ptsOffTov: typeof cdnStats.pointsFromTurnovers === "number" ? cdnStats.pointsFromTurnovers : Math.round(teamLog.tov * 1.1), ptsSecondChance: typeof cdnStats.pointsSecondChance === "number" ? cdnStats.pointsSecondChance : Math.round(teamLog.oreb * 1.25), benchPoints: typeof cdnStats.benchPoints === "number" ? cdnStats.benchPoints : sumBenchPts, biggestLead: typeof cdnStats.biggestLead === "number" ? cdnStats.biggestLead : 12, biggestRun: typeof cdnStats.biggestScoringRun === "number" ? cdnStats.biggestScoringRun : 8 };
      const rankedForPodium = [...allPlayed].map((pl) => ({ pl, podiumScore: round1(pl.gameScore + 0.22 * pl.plusMinus + (isWinner ? 1.5 : 0)) })).sort((a, b) => b.podiumScore - a.podiumScore || b.pl.gameScore - a.pl.gameScore || b.pl.points - a.pl.points).slice(0, 3);
      const podium = rankedForPodium.map((item, idx) => ({ stars: 3 - idx, playerId: item.pl.playerId, jersey: item.pl.jersey, name: item.pl.name, position: item.pl.position, points: item.pl.points, rebounds: item.pl.rebounds, assists: item.pl.assists, plusMinus: item.pl.plusMinus, fgm: item.pl.fgm, fga: item.pl.fga, tsPct: item.pl.tsPct, shortLine: `${item.pl.points}P \xB7 ${item.pl.rebounds}R \xB7 ${item.pl.assists}A \xB7 ${item.pl.plusMinus >= 0 ? `+${item.pl.plusMinus}` : item.pl.plusMinus}`, gameScore: item.pl.gameScore, podiumScore: item.podiumScore }));
      const placeholderNextGame = { hasScheduledGame: false, record: computeRecordUpToDate(teamObj), conference: teamObj.conference, conferenceRank: teamObj.playoffSeed || 1, streakCode: teamObj.streakCode || "\u2014", opponentAbbr: "", opponentName: "", isHome: true, dateFormatted: "", timeFormatted: "", arenaName: "", arenaCity: "" };
      return { teamId: teamObj.id, abbr, name: teamObj.name, shortName: teamObj.shortName, recordAfter: placeholderNextGame.record, score: teamLog.pointsFor, isWinner, isBackToBack: teamLog.isBackToBack, starters, bench, totals, absencesAndDnp, podium, nextGame: placeholderNextGame };
    };
    const awaySide = buildSideReport("away", awayTeamObj, awayLog, cdnGame?.awayTeam, homeAbbr);
    const homeSide = buildSideReport("home", homeTeamObj, homeLog, cdnGame?.homeTeam, awayAbbr);
    const fouledOutTargets = [
      ...awaySide.absencesAndDnp.filter((item) => item.statusType === "foul_out").map((item) => ({ playerId: item.playerId ? String(item.playerId) : "", name: item.name, teamAbbr: awaySide.abbr })),
      ...homeSide.absencesAndDnp.filter((item) => item.statusType === "foul_out").map((item) => ({ playerId: item.playerId ? String(item.playerId) : "", name: item.name, teamAbbr: homeSide.abbr })),
    ];
    const [foulOutTimings, awayNextGame, homeNextGame, pbpHighlights, heroicSnapshotResp] = await Promise.all([
      fetchPlayByPlayFoulOuts(eventId, fouledOutTargets, seasonLabel, forceRefresh, { gameDate, awayAbbr, homeAbbr }),
      resolveTeamNextGameInfo({ currentEventId: eventId, teamObj: awayTeamObj, recordAfter: awaySide.recordAfter, fullTeams: full.teams, gameDate, seasonLabel, scheduleGames, forceRefresh }),
      resolveTeamNextGameInfo({ currentEventId: eventId, teamObj: homeTeamObj, recordAfter: homeSide.recordAfter, fullTeams: full.teams, gameDate, seasonLabel, scheduleGames, forceRefresh }),
      fetchPlayByPlayHighlights(eventId, awayAbbr, homeAbbr, winnerAbbr, seasonLabel, forceRefresh, gameDate, {
        awayPlayers: [...awaySide.starters, ...awaySide.bench],
        homePlayers: [...homeSide.starters, ...homeSide.bench],
        cdnAwayPlayers: cdnGame?.awayTeam?.players,
        cdnHomePlayers: cdnGame?.homeTeam?.players,
      }),
      getLeagueHeroicShots("all", false).catch(() => null),
    ]);
    awaySide.nextGame = awayNextGame;
    homeSide.nextGame = homeNextGame;
    if (foulOutTimings.size > 0 || (pbpHighlights?.foulOuts && pbpHighlights.foulOuts.length > 0)) {
      for (const side of [awaySide, homeSide]) {
        const allPl = [...side.starters, ...side.bench];
        for (const item of side.absencesAndDnp) {
          if (item.statusType === "foul_out") {
            let timing = (item.playerId && foulOutTimings.get(item.playerId)) || foulOutTimings.get(item.name);
            if (!timing && pbpHighlights?.foulOuts?.length) {
              const normItemName = normalizePlain(item.name);
              const lastName = normItemName.split(/\s+/).slice(-1)[0] || "";
              const matchFo = pbpHighlights.foulOuts.find((f) =>
                (item.playerId && f.playerId === item.playerId) ||
                normalizePlain(f.playerName) === normItemName ||
                (lastName.length >= 3 && normalizePlain(f.playerName).endsWith(lastName) && (!f.teamAbbr || f.teamAbbr === side.abbr))
              );
              if (matchFo) {
                timing = { periodLabel: matchFo.periodLabel, clockRemaining: matchFo.clock };
              }
            }
            if (timing) {
              item.foulOutPeriod = timing.periodLabel;
              item.foulOutClock = timing.clockRemaining;
              const plLine = allPl.find((p) => (item.playerId && p.playerId === item.playerId) || normalizePlain(p.name) === normalizePlain(item.name));
              const roundedMin = plLine ? Math.round(plLine.minutes) : (item.minutesPlayed ?? null);
              if (roundedMin !== null) item.minutesPlayed = roundedMin;
              const minTag = roundedMin !== null ? ` (${roundedMin}')` : "";
              const statTail = plLine ? ` · ${plLine.points} PTS · ${plLine.rebounds} REB` : "";
              item.note = `Expulsado por 6 faltas${minTag} en el ${timing.periodLabel} faltando ${timing.clockRemaining}${statTail}`;
            }
          }
        }
      }
    }
    if (periods.length > 0) {
      const parsePeriodOrder = (lbl: string): number => {
        const up = String(lbl || "").toUpperCase().trim();
        if (up.endsWith("Q")) return Number(up.replace("Q", "")) || 4;
        if (up === "PR" || up === "OT") return 5;
        const otMatch = /^(?:PR|OT)(\d+)$/.exec(up);
        if (otMatch) return 4 + (Number(otMatch[1]) || 1);
        return 4;
      };
      const finalMargin = Math.abs(awayLog.pointsFor - homeLog.pointsFor);
      const getWinnerSwing = (p: typeof periods[number]) =>
        winnerSideKey === "away" ? p.awayScore - p.homeScore : p.homeScore - p.awayScore;

      if (isOvertime) {
        const otPeriods = periods.filter((p) => p.isOvertime);
        const lastOt = otPeriods[otPeriods.length - 1] || periods[periods.length - 1];
        const otSwing = getWinnerSwing(lastOt);
        decisivePeriodLabel = `${lastOt.label} (${lastOt.awayScore}-${lastOt.homeScore}${otSwing > 0 ? ` · +${otSwing} ${winnerAbbr}` : ""})`;
      } else if (pbpHighlights?.clutchExecution?.isClutchGame || finalMargin <= 5) {
        const p4 = periods.find((p) => p.period === 4) || periods[periods.length - 1];
        const p4Swing = getWinnerSwing(p4);
        decisivePeriodLabel = p4Swing > 0
          ? `Clutch ${p4.label} (${p4.awayScore}-${p4.homeScore} · +${p4Swing} ${winnerAbbr})`
          : `Clutch ${p4.label} (${p4.awayScore}-${p4.homeScore})`;
      } else {
        let minDecisiveOrder = 1;
        if (pbpHighlights?.breakpoint?.periodLabel) {
          minDecisiveOrder = Math.max(1, parsePeriodOrder(pbpHighlights.breakpoint.periodLabel));
        } else {
          // Without PBP, ensure an early quarter isn't labeled decisive if a later quarter erased the cushion
          let cumAway = 0;
          let cumHome = 0;
          for (const p of periods) {
            cumAway += p.awayScore;
            cumHome += p.homeScore;
            const cumWinnerLead = winnerSideKey === "away" ? cumAway - cumHome : cumHome - cumAway;
            if (p.period < 4 && cumWinnerLead <= 4) {
              minDecisiveOrder = Math.max(minDecisiveOrder, p.period + 1);
            }
          }
        }
        const eligiblePeriods = periods.filter((p) => p.period >= minDecisiveOrder);
        const searchPool = eligiblePeriods.length > 0 ? eligiblePeriods : periods;
        let bestSwing = -999;
        let bestP = searchPool[searchPool.length - 1];
        for (const p of searchPool) {
          const swing = getWinnerSwing(p);
          if (swing > bestSwing) {
            bestSwing = swing;
            bestP = p;
          }
        }
        if (bestSwing >= 6) {
          decisivePeriodLabel = `${bestP.label} (${bestP.awayScore}-${bestP.homeScore} · +${bestSwing} ${winnerAbbr})`;
        } else if (pbpHighlights?.breakpoint?.periodLabel) {
          const bpOrder = parsePeriodOrder(pbpHighlights.breakpoint.periodLabel);
          const bpPeriodObj = periods.find((p) => p.period === bpOrder) || periods.find((p) => p.period === 4) || bestP;
          const bpSwing = getWinnerSwing(bpPeriodObj);
          decisivePeriodLabel = bpSwing > 0
            ? `Quiebre en ${bpPeriodObj.label} (${bpPeriodObj.awayScore}-${bpPeriodObj.homeScore} · +${bpSwing} ${winnerAbbr})`
            : `Quiebre en ${bpPeriodObj.label} (${bpPeriodObj.awayScore}-${bpPeriodObj.homeScore})`;
        } else {
          const p4 = periods.find((p) => p.period === 4) || bestP;
          decisivePeriodLabel = `Cierre en ${p4.label} (${p4.awayScore}-${p4.homeScore})`;
        }
      }
    }
    let leaguePaceSum = 0;
    let leaguePaceCount = 0;
    for (const tm of full.teams) {
      for (const gm of tm.games) {
        if (gm.seasonLabel === seasonLabel && gm.pace > 75 && gm.pace < 125) {
          leaguePaceSum += gm.pace;
          leaguePaceCount++;
        }
      }
    }
    const leagueAvgPace = leaguePaceCount > 0 ? round1(leaguePaceSum / leaguePaceCount) : 99.6;
    const matchPace = round1((awaySide.totals.pace + homeSide.totals.pace) / 2 || awaySide.totals.pace);
    const paceDiffVsLeague = round1(matchPace - leagueAvgPace);
    const leadChanges = typeof cdnGame?.homeTeam?.statistics?.leadChanges === "number" ? cdnGame.homeTeam.statistics.leadChanges : null;
    const timesTied = typeof cdnGame?.homeTeam?.statistics?.timesTied === "number" ? cdnGame.homeTeam.statistics.timesTied : null;
    const otSuffix = isOvertime ? overtimeCount > 1 ? ` (${overtimeCount} PR)` : " (PR)" : "";
    const pasoBTitle = `${awaySide.name} vs ${homeSide.name} | ${awaySide.score}-${homeSide.score}${otSuffix} | ${arenaName}, ${arenaCity} (${attendanceFormatted})`;
    const teamComparisonRows = [];
    const pushTeamRow = (opts) => {
      const dec = opts.decimals ?? 0;
      const suf = opts.suffix ?? "";
      const rawDiff = opts.awayVal - opts.homeVal;
      let betterSide = "tie";
      if (Math.abs(rawDiff) > 0.04) {
        if (opts.lowerIsBetter) {
          betterSide = opts.awayVal < opts.homeVal ? "away" : "home";
        } else {
          betterSide = opts.awayVal > opts.homeVal ? "away" : "home";
        }
      }
      const winnerAbbrRow = betterSide === "away" ? awaySide.abbr : betterSide === "home" ? homeSide.abbr : "";
      const absStr = dec === 0 ? `${Math.round(Math.abs(rawDiff))}${suf}` : `${Math.abs(rawDiff).toFixed(dec)}${suf}`;
      const diffDisplay = betterSide === "tie" ? "Igualado" : `+${absStr} ${winnerAbbrRow}`;
      teamComparisonRows.push({ key: opts.key, label: opts.label, helpKey: opts.helpKey, awayDisplay: opts.awayDisplay, homeDisplay: opts.homeDisplay, awayNumeric: opts.awayVal, homeNumeric: opts.homeVal, diffDisplay, betterSide, section: opts.section, lowerIsBetter: opts.lowerIsBetter });
    };
    const at = awaySide.totals;
    const ht = homeSide.totals;
    pushTeamRow({ key: "pts", label: "Puntos Totales", helpKey: "ptsBase", awayVal: at.points, homeVal: ht.points, awayDisplay: `${at.points}`, homeDisplay: `${ht.points}`, section: "scoring_shooting" });
    pushTeamRow({ key: "fg", label: "Tiros de Campo (TC \xB7 %)", helpKey: "fgPct", awayVal: at.fgPct, homeVal: ht.fgPct, awayDisplay: `${at.fgm}/${at.fga} (${at.fgPct.toFixed(1)}%)`, homeDisplay: `${ht.fgm}/${ht.fga} (${ht.fgPct.toFixed(1)}%)`, decimals: 1, suffix: "%", section: "scoring_shooting" });
    pushTeamRow({ key: "fg3", label: "Triples (T3 \xB7 %)", helpKey: "fg3Pct", awayVal: at.fg3Pct, homeVal: ht.fg3Pct, awayDisplay: `${at.fg3m}/${at.fg3a} (${at.fg3Pct.toFixed(1)}%)`, homeDisplay: `${ht.fg3m}/${ht.fg3a} (${ht.fg3Pct.toFixed(1)}%)`, decimals: 1, suffix: "%", section: "scoring_shooting" });
    pushTeamRow({ key: "ft", label: "Tiros Libres (TL \xB7 %)", helpKey: "ftPct", awayVal: at.ftm, homeVal: ht.ftm, awayDisplay: `${at.ftm}/${at.fta} (${at.ftPct.toFixed(1)}%)`, homeDisplay: `${ht.ftm}/${ht.fta} (${ht.ftPct.toFixed(1)}%)`, suffix: " TL", section: "scoring_shooting" });
    pushTeamRow({ key: "efg", label: "Tiro Efectivo (eFG%)", helpKey: "efgPct", awayVal: at.efgPct, homeVal: ht.efgPct, awayDisplay: `${at.efgPct.toFixed(1)}%`, homeDisplay: `${ht.efgPct.toFixed(1)}%`, decimals: 1, suffix: "%", section: "efficiency_tactics" });
    pushTeamRow({ key: "ts", label: "Acierto Real (TS%)", helpKey: "tsPct", awayVal: at.tsPct, homeVal: ht.tsPct, awayDisplay: `${at.tsPct.toFixed(1)}%`, homeDisplay: `${ht.tsPct.toFixed(1)}%`, decimals: 1, suffix: "%", section: "efficiency_tactics" });
    pushTeamRow({ key: "offRtg", label: "Eficiencia Ofensiva (OffRtg)", helpKey: "offRtg", awayVal: at.offRtg, homeVal: ht.offRtg, awayDisplay: `${at.offRtg.toFixed(1)}`, homeDisplay: `${ht.offRtg.toFixed(1)}`, decimals: 1, section: "efficiency_tactics" });
    pushTeamRow({ key: "paint", label: "Puntos en la pintura (PITP)", helpKey: "ptsPaint", awayVal: at.ptsPaint ?? 0, homeVal: ht.ptsPaint ?? 0, awayDisplay: `${at.ptsPaint ?? 0}`, homeDisplay: `${ht.ptsPaint ?? 0}`, section: "efficiency_tactics" });
    pushTeamRow({ key: "secondChance", label: "Puntos 2\xAA oportunidad", helpKey: "pts2ndChance", awayVal: at.ptsSecondChance ?? 0, homeVal: ht.ptsSecondChance ?? 0, awayDisplay: `${at.ptsSecondChance ?? 0}`, homeDisplay: `${ht.ptsSecondChance ?? 0}`, section: "efficiency_tactics" });
    pushTeamRow({ key: "fastbreak", label: "Puntos contraataque (FB PTS)", helpKey: "ptsFastBreak", awayVal: at.ptsFastBreak ?? 0, homeVal: ht.ptsFastBreak ?? 0, awayDisplay: `${at.ptsFastBreak ?? 0}`, homeDisplay: `${ht.ptsFastBreak ?? 0}`, section: "efficiency_tactics" });
    pushTeamRow({ key: "ptsOffTov", label: "Puntos tras p\xE9rdidas", helpKey: "ptsOffTov", awayVal: at.ptsOffTov ?? 0, homeVal: ht.ptsOffTov ?? 0, awayDisplay: `${at.ptsOffTov ?? 0}`, homeDisplay: `${ht.ptsOffTov ?? 0}`, section: "efficiency_tactics" });
    pushTeamRow({ key: "bench", label: "Puntos banquillo", helpKey: "benchPts", awayVal: at.benchPoints, homeVal: ht.benchPoints, awayDisplay: `${at.benchPoints}`, homeDisplay: `${ht.benchPoints}`, section: "efficiency_tactics" });
    const away3PAr = at.fga > 0 ? round1(at.fg3a / at.fga * 100) : 0;
    const home3PAr = ht.fga > 0 ? round1(ht.fg3a / ht.fga * 100) : 0;
    pushTeamRow({ key: "threeRatio", label: "Ratio tiros de 3 (3PAr %)", helpKey: "threeRatio", awayVal: away3PAr, homeVal: home3PAr, awayDisplay: `${away3PAr.toFixed(1)}% (${at.fg3a} int)`, homeDisplay: `${home3PAr.toFixed(1)}% (${ht.fg3a} int)`, decimals: 1, suffix: "%", section: "efficiency_tactics" });
    pushTeamRow({ key: "reb", label: "Rebotes Totales (REB)", helpKey: "rebBase", awayVal: at.reb, homeVal: ht.reb, awayDisplay: `${at.reb} (${at.oreb} OF / ${at.dreb} DEF)`, homeDisplay: `${ht.reb} (${ht.oreb} OF / ${ht.dreb} DEF)`, section: "reb_playmaking_defense" });
    pushTeamRow({ key: "oreb", label: "Rebote Ofensivo (OREB \xB7 %)", helpKey: "orebPct", awayVal: at.oreb, homeVal: ht.oreb, awayDisplay: `${at.oreb} (${awayLog.orebPct.toFixed(1)}%)`, homeDisplay: `${ht.oreb} (${homeLog.orebPct.toFixed(1)}%)`, suffix: " OR", section: "reb_playmaking_defense" });
    pushTeamRow({ key: "ast", label: "Asistencias (AST)", helpKey: "astBase", awayVal: at.ast, homeVal: ht.ast, awayDisplay: `${at.ast}`, homeDisplay: `${ht.ast}`, section: "reb_playmaking_defense" });
    pushTeamRow({ key: "stl", label: "Robos (ROB)", helpKey: "steals", awayVal: at.stl, homeVal: ht.stl, awayDisplay: `${at.stl}`, homeDisplay: `${ht.stl}`, section: "reb_playmaking_defense" });
    pushTeamRow({ key: "blk", label: "Tapones (TAP)", helpKey: "blocks", awayVal: at.blk, homeVal: ht.blk, awayDisplay: `${at.blk}`, homeDisplay: `${ht.blk}`, section: "reb_playmaking_defense" });
    pushTeamRow({ key: "tov", label: "P\xE9rdidas de Bal\xF3n (PER)", helpKey: "tov", awayVal: at.tov, homeVal: ht.tov, awayDisplay: `${at.tov}`, homeDisplay: `${ht.tov}`, lowerIsBetter: true, suffix: " menos", section: "reb_playmaking_defense" });
    pushTeamRow({ key: "tovPct", label: "% P\xE9rdidas (TOV%)", helpKey: "tovPct", awayVal: awayLog.tovPct, homeVal: homeLog.tovPct, awayDisplay: `${awayLog.tovPct.toFixed(1)}%`, homeDisplay: `${homeLog.tovPct.toFixed(1)}%`, decimals: 1, lowerIsBetter: true, suffix: "%", section: "reb_playmaking_defense" });
    const awayAstTov = at.tov > 0 ? round1(at.ast / at.tov) : at.ast;
    const homeAstTov = ht.tov > 0 ? round1(ht.ast / ht.tov) : ht.ast;
    pushTeamRow({ key: "astTov", label: "Ratio Asist / P\xE9rd", helpKey: "astTo", awayVal: awayAstTov, homeVal: homeAstTov, awayDisplay: `${awayAstTov.toFixed(2)}`, homeDisplay: `${homeAstTov.toFixed(2)}`, decimals: 2, section: "reb_playmaking_defense" });
    pushTeamRow({ key: "pf", label: "Faltas Personales (FP)", helpKey: "personalFouls", awayVal: at.fouls, homeVal: ht.fouls, awayDisplay: `${at.fouls}`, homeDisplay: `${ht.fouls}`, lowerIsBetter: true, suffix: " menos", section: "reb_playmaking_defense" });
    const awayPool = [...awaySide.starters, ...awaySide.bench];
    const homePool = [...homeSide.starters, ...homeSide.bench];
    const leaderComparisonRows = [];
    const pickTopLeader = (pool, getter, tieBreakMoreMinutes = false) => {
      if (pool.length === 0) return null;
      return [...pool].sort((a, b) => {
        const diff = getter(b) - getter(a);
        if (Math.abs(diff) > 0.01) return diff;
        if (tieBreakMoreMinutes) {
          return b.minutes - a.minutes || b.fga - a.fga;
        }
        if (b.gameScore !== a.gameScore) return b.gameScore - a.gameScore;
        return a.minutes - b.minutes;
      })[0];
    };
    const playerByNameKey = new Map();
    for (const p of full.allPlayers) {
      playerByNameKey.set(normalizePlain(p.name), p);
    }
    const resolvePlayerBaselineLogs = (playerId, fullName) => {
      const summary = playerById.get(playerId) || playerByNameKey.get(normalizePlain(fullName));
      if (!summary) return { logs: [] };
      const seasonLogs = summary.games.filter((g) => g.seasonLabel === seasonLabel && g.minutes > 0);
      if (seasonLogs.length >= 2) {
        return { summary, logs: seasonLogs };
      }
      const allActiveLogs = summary.games.filter((g) => g.minutes > 0);
      return { summary, logs: allActiveLogs.length >= 2 ? allActiveLogs : [] };
    };
    const avgOf = (logs, fn) => {
      if (logs.length === 0) return null;
      const sum = logs.reduce((acc, g) => acc + fn(g), 0);
      return round1(sum / logs.length);
    };
    const leaderDefs = [{ key: "min", label: "Minutos Jugados", groupLabel: "I. Volumen Base y Tableros", helpKey: "minBase", getter: (p) => p.minutes, formatStat: (p) => `${p.minutesFormatted}`, baselineGetter: (logs) => avgOf(logs, (g) => g.minutes), deltaUnit: "m", surgeThreshold: 3, isElite: (v) => v >= 38, decimals: 1, diffSuffix: "m" }, { key: "pts", label: "Puntos", groupLabel: "I. Volumen Base y Tableros", helpKey: "ptsBase", getter: (p) => p.points, formatStat: (p) => `${p.points} PTS`, baselineGetter: (logs) => avgOf(logs, (g) => g.points), surgeThreshold: 3, isElite: (v) => v >= 30, diffSuffix: " PTS" }, { key: "reb", label: "Rebotes Totales", groupLabel: "I. Volumen Base y Tableros", helpKey: "rebBase", getter: (p) => p.rebounds, formatStat: (p) => `${p.rebounds} REB`, baselineGetter: (logs) => avgOf(logs, (g) => g.rebounds), surgeThreshold: 2, isElite: (v) => v >= 13, diffSuffix: " REB" }, { key: "ast", label: "Asistencias", groupLabel: "I. Volumen Base y Tableros", helpKey: "astBase", getter: (p) => p.assists, formatStat: (p) => `${p.assists} AST`, baselineGetter: (logs) => avgOf(logs, (g) => g.assists), surgeThreshold: 1.8, isElite: (v) => v >= 10, diffSuffix: " AST" }, { key: "oreb", label: "Rebotes Ofensivos", groupLabel: "I. Volumen Base y Tableros", helpKey: "orebBase", getter: (p) => p.oreb, formatStat: (p) => `${p.oreb} OREB`, baselineGetter: (logs) => avgOf(logs, (g) => g.oreb), surgeThreshold: 1.2, isElite: (v) => v >= 5, diffSuffix: " OR" }, { key: "tc", label: "Tiros de Campo Anotados", groupLabel: "II. Producci\xF3n de Tiro y Eficiencia", helpKey: "fgmMade", getter: (p) => p.fgm, formatStat: (p) => `${p.fgm}/${p.fga} TC`, baselineGetter: (logs) => avgOf(logs, (g) => g.fgm), surgeThreshold: 2, isElite: (v) => v >= 11, diffSuffix: " TC" }, { key: "fg3m", label: "Triples Anotados", groupLabel: "II. Producci\xF3n de Tiro y Eficiencia", helpKey: "fg3m", getter: (p) => p.fg3m, formatStat: (p) => `${p.fg3m}/${p.fg3a} T3`, baselineGetter: (logs) => avgOf(logs, (g) => g.fg3m), surgeThreshold: 1.2, isElite: (v) => v >= 5, diffSuffix: " T3" }, { key: "tl", label: "Tiros Libres Anotados", groupLabel: "II. Producci\xF3n de Tiro y Eficiencia", helpKey: "ftmMade", getter: (p) => p.ftm, formatStat: (p) => `${p.ftm}/${p.fta} TL`, baselineGetter: (logs) => avgOf(logs, (g) => g.ftm), surgeThreshold: 1.8, isElite: (v) => v >= 8, diffSuffix: " TL" }, { key: "tsPct", label: "Acierto Real (TS%)", groupLabel: "II. Producci\xF3n de Tiro y Eficiencia", helpKey: "tsPct", filter: (p) => p.fga >= 6, getter: (p) => p.tsPct, formatStat: (p) => `${p.tsPct.toFixed(1)}%`, baselineGetter: (logs, summary) => {
      if (logs.length === 0) return summary?.advanced?.tsPct ?? null;
      const pts = logs.reduce((s, g) => s + g.points, 0);
      const fga = logs.reduce((s, g) => s + g.fga, 0);
      const fta = logs.reduce((s, g) => s + g.fta, 0);
      const denom = 2 * (fga + 0.44 * fta);
      return denom > 0 ? round1(pts / denom * 100) : avgOf(logs, (g) => g.tsPct);
    }, deltaUnit: "%", surgeThreshold: 4.5, isElite: (v, p) => p.fga >= 6 && v >= 70, decimals: 1, diffSuffix: "%" }, { key: "tov", label: "P\xE9rdidas", groupLabel: "III. Control de Bal\xF3n y Defensa", helpKey: "leaderTurnovers", getter: (p) => p.turnovers, formatStat: (p) => `${p.turnovers} PER`, baselineGetter: (logs) => avgOf(logs, (g) => g.turnovers), surgeThreshold: 0.8, isElite: (v) => v <= 1, lowerIsBetter: true, diffSuffix: " menos" }, { key: "astTo", label: "Ratio Asistencias/P\xE9rdidas", groupLabel: "III. Control de Bal\xF3n y Defensa", helpKey: "astTo", filter: (p) => p.assists >= 4, getter: (p) => p.turnovers > 0 ? round1(p.assists / p.turnovers) : p.assists, formatStat: (p) => `${(p.turnovers > 0 ? round1(p.assists / p.turnovers) : p.assists).toFixed(1)} A/P`, baselineGetter: (logs) => {
      if (logs.length === 0) return null;
      const ast = logs.reduce((s, g) => s + g.assists, 0);
      const tov = logs.reduce((s, g) => s + g.turnovers, 0);
      return round1(ast / Math.max(1, tov));
    }, surgeThreshold: 1, isElite: (v, p) => p.assists >= 5 && v >= 4.5, decimals: 1 }, { key: "stl", label: "Robos de Bal\xF3n", groupLabel: "III. Control de Bal\xF3n y Defensa", helpKey: "steals", getter: (p) => p.steals, formatStat: (p) => `${p.steals} ROB`, baselineGetter: (logs) => avgOf(logs, (g) => g.steals), surgeThreshold: 0.8, isElite: (v) => v >= 3, diffSuffix: " ROB" }, { key: "blk", label: "Tapones", groupLabel: "III. Control de Bal\xF3n y Defensa", helpKey: "blocks", getter: (p) => p.blocks, formatStat: (p) => `${p.blocks} TAP`, baselineGetter: (logs) => avgOf(logs, (g) => g.blocks), surgeThreshold: 0.8, isElite: (v) => v >= 3, diffSuffix: " TAP" }, { key: "pm", label: "Impacto M\xE1s / Menos", groupLabel: "IV. Impacto Avanzado y Rotaci\xF3n", helpKey: "plusMinusBase", getter: (p) => p.plusMinus, formatStat: (p) => `${p.plusMinus >= 0 ? `+${p.plusMinus}` : p.plusMinus}`, baselineGetter: (logs) => avgOf(logs, (g) => g.plusMinus), surgeThreshold: 4, isElite: (v) => v >= 15 }, { key: "gmSc", label: "Valoraci\xF3n (GmSc)", groupLabel: "IV. Impacto Avanzado y Rotaci\xF3n", helpKey: "gmSc", getter: (p) => p.gameScore, formatStat: (p) => `${p.gameScore.toFixed(1)}`, baselineGetter: (logs) => avgOf(logs, (g) => g.gameScore), surgeThreshold: 3, isElite: (v) => v >= 24, decimals: 1 }, { key: "usgEst", label: "Uso Ofensivo Est. (USG%)", groupLabel: "IV. Impacto Avanzado y Rotaci\xF3n", helpKey: "usgPct", filter: (p) => p.minutes >= 12, getter: (p) => p.usgEst || 0, formatStat: (p) => `${(p.usgEst || 0).toFixed(1)}%`, baselineGetter: (logs, summary) => {
      if (seasonLabel === "2026-27" && summary?.advanced?.usgPct) {
        return round1(summary.advanced.usgPct);
      }
      return avgOf(logs, (g) => g.usgEst || 0);
    }, deltaUnit: "%", surgeThreshold: 3, isElite: (v) => v >= 32, decimals: 1, diffSuffix: "%" }, { key: "sixthMan", label: "Mejor Suplente (6\xBA Hombre)", groupLabel: "IV. Impacto Avanzado y Rotaci\xF3n", helpKey: "sixthMan", filter: (p) => !p.isStarter, getter: (p) => p.gameScore, formatStat: (p) => `${p.points}P \xB7 ${p.gameScore.toFixed(1)} GmSc`, baselineGetter: (logs) => avgOf(logs, (g) => g.gameScore), surgeThreshold: 2.5, isElite: (v) => v >= 14, decimals: 1, diffSuffix: " GmSc" }];
    const buildLeaderDeltaMeta = (val, player, def) => {
      const { summary, logs } = resolvePlayerBaselineLogs(player.playerId, player.name);
      const avg = def.baselineGetter(logs, summary);
      if (avg === null || !Number.isFinite(avg)) return {};
      const rawDelta = round1(val - avg);
      const effectiveDelta = def.lowerIsBetter ? -rawDelta : rawDelta;
      const unit = def.deltaUnit || "";
      const threshold = def.surgeThreshold ?? 1.5;
      let deltaDisplay;
      if (Math.abs(rawDelta) < 0.05) {
        deltaDisplay = "= media";
      } else {
        const signed = rawDelta > 0 ? `+${rawDelta.toFixed(1)}` : rawDelta.toFixed(1);
        deltaDisplay = `${signed}${unit} vs media`;
      }
      const deltaTone = effectiveDelta >= threshold ? "positive" : effectiveDelta <= -threshold ? "negative" : "neutral";
      return { avg, deltaVsAvg: rawDelta, deltaDisplay, deltaTone };
    };
    for (const def of leaderDefs) {
      const aFiltered = def.filter ? awayPool.filter(def.filter) : awayPool;
      const hFiltered = def.filter ? homePool.filter(def.filter) : homePool;
      const aL = pickTopLeader(aFiltered.length > 0 ? aFiltered : awayPool, def.getter, Boolean(def.lowerIsBetter));
      const hL = pickTopLeader(hFiltered.length > 0 ? hFiltered : homePool, def.getter, Boolean(def.lowerIsBetter));
      if (!aL || !hL) continue;
      const aVal = def.getter(aL);
      const hVal = def.getter(hL);
      const rawDiff = aVal - hVal;
      let betterSide = "tie";
      if (Math.abs(rawDiff) >= 0.05) {
        if (def.lowerIsBetter) {
          betterSide = aVal < hVal ? "away" : "home";
        } else {
          betterSide = aVal > hVal ? "away" : "home";
        }
      }
      const dec = def.decimals ?? 0;
      const suf = def.diffSuffix ?? "";
      const absStr = dec === 0 ? `${Math.round(Math.abs(rawDiff))}${suf}` : `${Math.abs(rawDiff).toFixed(dec)}${suf}`;
      const winAbbr = betterSide === "away" ? awaySide.abbr : betterSide === "home" ? homeSide.abbr : "";
      const diffDisplay = betterSide === "tie" ? "Igualado" : `+${absStr} ${winAbbr}`;
      const awayStatDisplay = def.formatStat(aL);
      const homeStatDisplay = def.formatStat(hL);
      const awayDeltaMeta = buildLeaderDeltaMeta(aVal, aL, def);
      const homeDeltaMeta = buildLeaderDeltaMeta(hVal, hL, def);
      leaderComparisonRows.push({ categoryKey: def.key, categoryLabel: def.label, groupLabel: def.groupLabel, helpKey: def.helpKey, awayPlayerId: aL.playerId, awayJersey: aL.jersey, awayShortName: aL.shortName, awayPlayerName: aL.name, awayStatDisplay, awayFormatted: `#${aL.jersey} ${aL.shortName} (${awayStatDisplay}${awayDeltaMeta.deltaDisplay ? ` \xB7 ${awayDeltaMeta.deltaDisplay}` : ""})`, awayValue: aVal, awayAvg: awayDeltaMeta.avg, awayDeltaVsAvg: awayDeltaMeta.deltaVsAvg, awayDeltaDisplay: awayDeltaMeta.deltaDisplay, awayDeltaTone: awayDeltaMeta.deltaTone, awayIsElite: def.isElite ? def.isElite(aVal, aL) : false, homePlayerId: hL.playerId, homeJersey: hL.jersey, homeShortName: hL.shortName, homePlayerName: hL.name, homeStatDisplay, homeFormatted: `#${hL.jersey} ${hL.shortName} (${homeStatDisplay}${homeDeltaMeta.deltaDisplay ? ` \xB7 ${homeDeltaMeta.deltaDisplay}` : ""})`, homeValue: hVal, homeAvg: homeDeltaMeta.avg, homeDeltaVsAvg: homeDeltaMeta.deltaVsAvg, homeDeltaDisplay: homeDeltaMeta.deltaDisplay, homeDeltaTone: homeDeltaMeta.deltaTone, homeIsElite: def.isElite ? def.isElite(hVal, hL) : false, diffDisplay, lowerIsBetter: def.lowerIsBetter, betterSide });
    }
    const hasSpanishPlayers = spanishDetails.length > 0;
    const spanishSummaryLine = hasSpanishPlayers ? spanishDetails.map((s) => s.lineSummary).join(" \xB7 ") : `Sin representaci\xF3n espa\xF1ola en las plantillas de ${awaySide.shortName} ni ${homeSide.shortName} en este encuentro.`;
    const gwMaxSec = Number(deps.getMilestoneNotificationsConfig?.()?.heroicGameWinnerMaxSec ?? 10);
    const isAllowedClincher = (x) => {
      if (!x) return false;
      if (x.shotType === "buzzer_beater") return true;
      if (x.shotType !== "game_winner") return false;
      const cs = Number(x.clockSeconds);
      if (Number.isFinite(cs)) return cs <= gwMaxSec;
      const clean = String(x.clock || "").trim().replace(/s$/i, "");
      const m = clean.match(/^(\d+):(\d+(?:\.\d+)?)$/);
      const parsed = m ? Number(m[1]) * 60 + Number(m[2]) : Number(clean);
      return Number.isFinite(parsed) ? parsed <= gwMaxSec : true;
    };
    const rawSnapshotClinchers = Array.isArray(heroicSnapshotResp?.items)
      ? heroicSnapshotResp.items.filter((x) => String(x?.gameId || "") === String(eventId) && isAllowedClincher(x))
      : [];
    const baseClinchers = rawSnapshotClinchers.length > 0
      ? rawSnapshotClinchers
      : (Array.isArray(pbpHighlights?.heroicClinchers) ? pbpHighlights.heroicClinchers.filter(isAllowedClincher) : []);
    const allBoxPlayersById = new Map();
    for (const pl of [...awaySide.starters, ...awaySide.bench, ...homeSide.starters, ...homeSide.bench]) {
      if (pl?.playerId) allBoxPlayersById.set(String(pl.playerId), pl);
    }
    const heroicClinchers = baseClinchers.map((hc) => {
      const pid = String(hc?.playerId || "");
      const boxPl = pid ? allBoxPlayersById.get(pid) : null;
      const memPl = pid ? playerById.get(pid) : null;
      const bio = pid ? biosMap.get(pid) : null;
      const fullName = boxPl?.name || memPl?.name || bio?.name || hc?.playerName || "Jugador";
      const jersey = boxPl?.jersey || sanitizeJersey(memPl?.jersey, bio?.jersey);
      const isBB = hc?.shotType === "buzzer_beater";
      return {
        shotType: hc.shotType,
        tagLabel: isBB ? "Buzzer Beater sobre la bocina (BB)" : "Game Winner decisivo (GW)",
        playerId: pid,
        playerName: fullName,
        jersey,
        teamAbbr: String(hc?.teamAbbr || winnerAbbr),
        opponentAbbr: String(hc?.opponentAbbr || (winnerAbbr === awayAbbr ? homeAbbr : awayAbbr)),
        periodLabel: String(hc?.periodLabel || "4Q"),
        clock: String(hc?.clock || "0.0"),
        clockSeconds: Number(hc?.clockSeconds ?? 0),
        points: Number(hc?.points || 2),
        shotDistance: hc?.shotDistance ?? null,
        actionEs: translateHeroicShotActionCompactEs(String(hc?.description || "")),
      };
    });
    const report = { eventId, date: gameDate, seasonLabel, pasoBTitle, arenaName, arenaCity, attendance, attendanceFormatted, durationMinutes, officials, isOvertime, overtimeCount, decisivePeriodLabel, leadChanges, timesTied, leagueAvgPace, paceDiffVsLeague, periods, away: awaySide, home: homeSide, spanishPlayersReport: { hasSpanishPlayers, summaryLine: spanishSummaryLine, details: spanishDetails }, milestonesList, teamComparisonRows, leaderComparisonRows, pbpHighlights, heroicClinchers };
    const missingFoulOutClock = [...awaySide.absencesAndDnp, ...homeSide.absencesAndDnp].some(
      (a) => a.statusType === "foul_out" && (!a.foulOutPeriod || !a.foulOutClock)
    );
    const ttlMs = missingFoulOutClock ? 60 * 1e3 : (seasonLabel === "2026-27" ? 10 * 60 * 1e3 : 120 * 60 * 1e3);
    reportMemoryCache.set(cacheKey, { expiresAt: Date.now() + ttlMs, data: report });
    return report;
  }
  async function buildGameOfficialReportData(eventId, forceRefresh = false) {
    const cacheKey = `game_official_report_v11:${eventId}`;
    if (!forceRefresh) {
      const cached = reportMemoryCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.data;
      }
    }
    const inflightKey = `official_report_inflight:${eventId}`;
    const existing = reportInflight.get(inflightKey);
    const existingStart = reportInflightStartedAt.get(inflightKey) || 0;
    if (existing && (!forceRefresh || Date.now() - existingStart < 2500)) {
      return existing;
    }
    const p = computeGameOfficialReportData(eventId, forceRefresh, cacheKey);
    reportInflight.set(inflightKey, p);
    reportInflightStartedAt.set(inflightKey, Date.now());
    try {
      return await p;
    } finally {
      if (reportInflight.get(inflightKey) === p) {
        reportInflight.delete(inflightKey);
        reportInflightStartedAt.delete(inflightKey);
      }
    }
  }

  return {
    computeGameOfficialReportData,
    buildGameOfficialReportData,
  };
}
