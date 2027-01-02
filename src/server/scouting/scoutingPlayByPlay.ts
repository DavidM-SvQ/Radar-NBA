import { analyzeGamePlayByPlayHeroicShots, mapEspnSummaryPlaysToNbaActions } from "../nbaAdvancedStatsService.ts";
import { translateHeroicShotActionCompactEs } from "../../utils/heroicPlayEs.ts";
import {
  buildGameShotMapFromShots,
  normalizeEspnPlayShot,
  normalizeNbaPbpShotAction,
} from "../../utils/shotZonesMapEngine.ts";
import type { GameShotMapPayload, GameShotPoint } from "../../types/nba.ts";
import {
  NBA_LIVE_HEADERS,
  buildShortPlayerName,
  computeGameTimeRemaining,
  formatPbpPeriodLabel,
  normalizeEspnTeamAbbr,
  normalizePlain,
  parsePbpClockRemaining,
  round1,
} from "./scoutingConstants.ts";

export function createScoutingPlayByPlay(
  deps: any,
  resolveEspnEventIdForGame: (gameDate: any, awayAbbr: any, homeAbbr: any, forceRefresh?: boolean) => Promise<string>
) {
  let nbaCdnBlockedUntil = 0;
  const shouldSkipNbaCdn = () => Date.now() < nbaCdnBlockedUntil;
  const noteNbaCdnFailure = (err: unknown) => {
    const msg = String(err instanceof Error ? err.message : err || "");
    if (/403|401|forbidden|blocked|timeout|abort|econn|fetch failed/i.test(msg)) {
      nbaCdnBlockedUntil = Date.now() + 5 * 60 * 1000;
    }
  };

  async function fetchPlayByPlayFoulOuts(
    eventId: string,
    fouledOutTargets: any[],
    seasonLabel: string,
    forceRefresh = false,
    matchupMeta: { gameDate?: string; awayAbbr?: string; homeAbbr?: string } | null = null
  ) {
    const out = new Map();
    if (!Array.isArray(fouledOutTargets) || fouledOutTargets.length === 0 || !eventId) {
      return out;
    }
    const normalizedTargets = fouledOutTargets.map((t) =>
      typeof t === "string"
        ? { playerId: t, name: "", teamAbbr: "" }
        : { playerId: String(t?.playerId || ""), name: String(t?.name || ""), teamAbbr: String(t?.teamAbbr || "").toUpperCase() }
    );
    const ttl = seasonLabel === "2026-27" ? 15 * 60 * 1e3 : 180 * 60 * 1e3;
    try {
      let actions = [];
      if (/^00\d{8}$/.test(eventId) && !shouldSkipNbaCdn()) {
        try {
          const pbp = await deps.cachedFetchJson(`https://cdn.nba.com/static/json/liveData/playbyplay/playbyplay_${eventId}.json`, ttl, NBA_LIVE_HEADERS, 4500, forceRefresh);
          if (Array.isArray(pbp?.game?.actions)) {
            actions = pbp.game.actions;
          }
        } catch (err) {
          noteNbaCdnFailure(err);
        }
      }
      if (actions.length === 0) {
        try {
          const espnEventId = !/^00\d{8}$/.test(eventId)
            ? eventId
            : await resolveEspnEventIdForGame(matchupMeta?.gameDate, matchupMeta?.awayAbbr, matchupMeta?.homeAbbr, forceRefresh);
          if (espnEventId) {
            const espnSummary = await deps.cachedFetchJson(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${espnEventId}`, ttl, {}, 7500, forceRefresh);
            const espnMapped = mapEspnSummaryPlaysToNbaActions(espnSummary, matchupMeta?.awayAbbr, matchupMeta?.homeAbbr);
            if (espnMapped.length > 0) {
              actions = espnMapped;
            }
          }
        } catch {
        }
      }
      if (actions.length === 0) return out;
      for (const target of normalizedTargets) {
        const pid = target.playerId;
        const numPid = Number(pid);
        const normTargetName = normalizePlain(target.name);
        const nameParts = normTargetName.split(/\s+/).filter(Boolean);
        const firstInitial = nameParts.length > 1 ? nameParts[0][0] : "";
        const lastName = nameParts.length > 1 ? nameParts.slice(1).join(" ") : nameParts[0] || "";
        const initialLast = nameParts.length > 1 ? `${firstInitial}. ${lastName}` : normTargetName;
        const playerFouls = actions.filter((a: any) => {
          const actType = String(a?.actionType || "").toLowerCase();
          const descRaw = String(a?.description || "");
          const descLow = descRaw.toLowerCase();
          if (actType === "ejection" || descLow.includes("ejection")) return false;
          if (actType !== "foul" && !descLow.includes("foul")) return false;
          const subType = String(a?.subType || "").toLowerCase();
          if (subType.includes("technical") || subType.includes("defense 3 second") || descLow.includes("technical foul") || descLow.includes("defensive 3 second")) {
            return false;
          }
          if (numPid && Number(a?.personId) === numPid) return true;
          const actTeam = String(a?.teamTricode || "").toUpperCase();
          if (target.teamAbbr && actTeam && actTeam !== target.teamAbbr) return false;
          if (!normTargetName) return false;
          const actionPlayerNorm = normalizePlain(a?.playerNameI || a?.playerName || "");
          if (actionPlayerNorm) {
            if (actionPlayerNorm === normTargetName || actionPlayerNorm === initialLast) return true;
            if (firstInitial && lastName.length >= 3 && actionPlayerNorm.startsWith(firstInitial) && actionPlayerNorm.endsWith(lastName)) {
              return true;
            }
          }
          const descNorm = normalizePlain(descRaw);
          if (descNorm.startsWith(normTargetName) || descNorm.startsWith(initialLast)) {
            return true;
          }
          return false;
        });
        if (playerFouls.length === 0) continue;
        const exactSixth =
          playerFouls.find((a: any) => Number(a?.foulPersonalTotal) === 6 || /\b(?:P6|6\s*PF)\b/i.test(String(a?.description || ""))) ||
          (playerFouls.length >= 6 ? playerFouls[5] : playerFouls[playerFouls.length - 1]);
        const pNum = Number(exactSixth?.period) || 4;
        const periodLabel = formatPbpPeriodLabel(pNum);
        const clockRemaining = parsePbpClockRemaining(exactSixth?.clock, pNum);
        const key = pid || target.name;
        if (key && clockRemaining) {
          out.set(key, { periodLabel, clockRemaining, periodNum: pNum });
        }
      }
    } catch {
    }
    return out;
  }
  async function fetchPlayByPlayHighlights(
    eventId: string,
    awayAbbr: string,
    homeAbbr: string,
    winnerAbbr: string,
    seasonLabel: string,
    forceRefresh = false,
    gameDate = "",
    closingContext: any = null,
    knownEspnEventId = ""
  ) {
    const emptyRes = { keyRun: null, breakpoint: null, clutchPlays: [], clutchExecution: null, playerHotSpurts: [], heroicClinchers: [], formattedDossierBlock: "" };
    if (!eventId) return emptyRes;
    let actions = [];
    const ttl = seasonLabel === "2026-27" ? 15 * 60 * 1000 : 180 * 60 * 1000;
    if (/^00\d{8}$/.test(eventId) && !shouldSkipNbaCdn()) {
      try {
        const pbp = await deps.cachedFetchJson(`https://cdn.nba.com/static/json/liveData/playbyplay/playbyplay_${eventId}.json`, ttl, NBA_LIVE_HEADERS, 4500, forceRefresh);
        if (Array.isArray(pbp?.game?.actions)) {
          actions = pbp.game.actions;
        }
      } catch (err) {
        noteNbaCdnFailure(err);
      }
    }
    if (actions.length === 0) {
      try {
        const espnEventId = knownEspnEventId
          ? String(knownEspnEventId).trim()
          : !/^00\d{8}$/.test(eventId)
          ? eventId
          : await resolveEspnEventIdForGame(gameDate, awayAbbr, homeAbbr, forceRefresh);
        const espnSummary = espnEventId
          ? await deps.cachedFetchJson(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${espnEventId}`, ttl, {}, 6500, forceRefresh)
          : null;
        const espnMapped = mapEspnSummaryPlaysToNbaActions(espnSummary, awayAbbr, homeAbbr);
        if (espnMapped.length > 0) {
          actions = espnMapped;
        }
      } catch {
      }
    }
    if (actions.length === 0) return emptyRes;

    const clockToSec = (clockStr: string) => {
      const str = String(clockStr || "").trim();
      if (!str) return 0;
      const iso = /^PT(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i.exec(str);
      if (iso && (iso[1] !== undefined || iso[2] !== undefined)) {
        return (Number(iso[1]) || 0) * 60 + (Number(iso[2]) || 0);
      }
      if (str.includes(":")) {
        const parts = str.split(":");
        const m = Number(parts[0]) || 0;
        const s = Number(parts[1]) || 0;
        return m * 60 + s;
      }
      return Number(str) || 0;
    };

    // Index all tactical timeouts called during the game
    const timeoutEvents = [];
    for (const a of actions) {
      const actType = String(a?.actionType || "").toLowerCase();
      const subType = String(a?.subType || "").toLowerCase();
      const desc = String(a?.description || "").toLowerCase();
      const isTimeout = actType.includes("timeout") || subType.includes("timeout") || desc.includes("timeout") || desc.includes("tiempo muerto");
      if (!isTimeout) continue;
      const pNum = Number(a?.period) || 1;
      const periodLabel = formatPbpPeriodLabel(pNum);
      const clock = parsePbpClockRemaining(a?.clock, pNum) || "0:00";
      const clockSec = clockToSec(clock);
      let teamAbbr = String(a?.teamTricode || "").toUpperCase();
      if (!teamAbbr || (teamAbbr !== awayAbbr && teamAbbr !== homeAbbr)) {
        if (desc.includes(awayAbbr.toLowerCase())) teamAbbr = awayAbbr;
        else if (desc.includes(homeAbbr.toLowerCase())) teamAbbr = homeAbbr;
      }
      timeoutEvents.push({
        period: pNum,
        periodLabel,
        clock,
        clockSec,
        teamAbbr,
        description: String(a?.description || "").trim(),
      });
    }

    const scoringEvents = [];
    let currentAway = 0;
    let currentHome = 0;

    for (const a of actions) {
      const pNum = Number(a?.period) || 1;
      const periodLabel = formatPbpPeriodLabel(pNum);
      const clockRemaining = parsePbpClockRemaining(a?.clock, pNum) || "0:00";
      const teamAbbr = String(a?.teamTricode || "").toUpperCase();
      const desc = String(a?.description || "").trim();
      const playerName = String(a?.playerNameI || a?.playerName || "").trim();
      const parsedAway = Number(a?.scoreAway);
      const parsedHome = Number(a?.scoreHome);
      let ptsAdded = 0;
      if (Number.isFinite(parsedAway) && Number.isFinite(parsedHome) && (parsedAway > currentAway || parsedHome > currentHome)) {
        ptsAdded = (parsedAway - currentAway) + (parsedHome - currentHome);
        currentAway = Math.max(currentAway, parsedAway);
        currentHome = Math.max(currentHome, parsedHome);
      } else {
        const actType = String(a?.actionType || "").toLowerCase();
        const shotRes = String(a?.shotResult || "").toLowerCase();
        if (actType === "made" || shotRes === "made" || Number(a?.pointsTotal) > 0) {
          ptsAdded = Number(a?.pointsTotal) || 2;
          if (teamAbbr === awayAbbr) currentAway += ptsAdded;
          else if (teamAbbr === homeAbbr) currentHome += ptsAdded;
        }
      }

      if (ptsAdded > 0 && desc) {
        scoringEvents.push({
          period: pNum,
          periodLabel,
          clock: clockRemaining,
          teamAbbr,
          description: desc,
          playerName,
          points: ptsAdded,
          awayScore: currentAway,
          homeScore: currentHome,
        });
      }
    }

    if (scoringEvents.length === 0) return emptyRes;

    const formatRunSpan = (startP: string, startClk: string, endP: string, endClk: string) =>
      startP === endP
        ? `en el ${startP} (reloj ${startClk} a ${endClk})`
        : `entre el ${startP} (${startClk}) y el ${endP} (${endClk})`;

    let bestRun = {
      scoringTeamAbbr: "",
      defendingTeamAbbr: "",
      runPoints: 0,
      opponentPoints: 0,
      startPeriod: 0,
      endPeriod: 0,
      endEventIndex: -1,
      periodLabel: "",
      endPeriodLabel: "",
      startClock: "",
      endClock: "",
      summary: "",
      timeoutCalled: null as any,
      isEarlyRun: false,
      wasErasedOrTightLater: false,
      isDecisiveRun: false,
    };
    for (const team of [awayAbbr, homeAbbr]) {
      const oppTeam = team === awayAbbr ? homeAbbr : awayAbbr;
      let runPts = 0;
      let oppPts = 0;
      let startEv = scoringEvents[0];
      let endEv = scoringEvents[0];
      let endEvIdx = 0;
      for (let idx = 0; idx < scoringEvents.length; idx++) {
        const ev = scoringEvents[idx];
        if (ev.teamAbbr === team) {
          if (runPts === 0) startEv = ev;
          runPts += ev.points;
          endEv = ev;
          endEvIdx = idx;
        } else if (ev.teamAbbr === oppTeam) {
          if (runPts > bestRun.runPoints && runPts >= 7) {
            bestRun = {
              scoringTeamAbbr: team,
              defendingTeamAbbr: oppTeam,
              runPoints: runPts,
              opponentPoints: oppPts,
              startPeriod: startEv.period,
              endPeriod: endEv.period,
              endEventIndex: endEvIdx,
              periodLabel: startEv.periodLabel,
              endPeriodLabel: endEv.periodLabel,
              startClock: startEv.clock,
              endClock: endEv.clock,
              summary: `Parcial de ${runPts}-${oppPts} para ${team} ${formatRunSpan(startEv.periodLabel, startEv.clock, endEv.periodLabel, endEv.clock)}`,
              timeoutCalled: null,
              isEarlyRun: endEv.period <= 2,
              wasErasedOrTightLater: false,
              isDecisiveRun: false,
            };
          }
          if (runPts > 0) {
            oppPts += ev.points;
            if (oppPts > 4) {
              runPts = 0;
              oppPts = 0;
            }
          }
        }
      }
      if (runPts > bestRun.runPoints && runPts >= 7) {
        bestRun = {
          scoringTeamAbbr: team,
          defendingTeamAbbr: oppTeam,
          runPoints: runPts,
          opponentPoints: oppPts,
          startPeriod: startEv.period,
          endPeriod: endEv.period,
          endEventIndex: endEvIdx,
          periodLabel: startEv.periodLabel,
          endPeriodLabel: endEv.periodLabel,
          startClock: startEv.clock,
          endClock: endEv.clock,
          summary: `Parcial de ${runPts}-${oppPts} para ${team} ${formatRunSpan(startEv.periodLabel, startEv.clock, endEv.periodLabel, endEv.clock)}`,
          timeoutCalled: null,
          isEarlyRun: endEv.period <= 2,
          wasErasedOrTightLater: false,
          isDecisiveRun: false,
        };
      }
    }

    // Check if defending coach called a timeout during or immediately after the key run
    if (bestRun.runPoints >= 7) {
      const runStartSec = clockToSec(bestRun.startClock);
      const runEndSec = clockToSec(bestRun.endClock);
      const isCrossPeriodRun = bestRun.periodLabel !== bestRun.endPeriodLabel;
      const provokedTimeout = timeoutEvents.find((t) => {
        const teamMatches = t.teamAbbr === bestRun.defendingTeamAbbr || !t.teamAbbr;
        if (!teamMatches) return false;
        if (!isCrossPeriodRun) {
          return (
            t.periodLabel === bestRun.periodLabel &&
            t.clockSec <= runStartSec &&
            t.clockSec >= runEndSec - 40
          );
        }
        return (
          (t.periodLabel === bestRun.periodLabel && t.clockSec <= runStartSec) ||
          (t.periodLabel === bestRun.endPeriodLabel && t.clockSec >= runEndSec - 40)
        );
      });
      if (provokedTimeout) {
        bestRun.timeoutCalled = {
          teamAbbr: bestRun.defendingTeamAbbr,
          periodLabel: provokedTimeout.periodLabel,
          clock: provokedTimeout.clock,
        };
        const toMoment = isCrossPeriodRun
          ? `${provokedTimeout.periodLabel} ${provokedTimeout.clock}`
          : `reloj ${provokedTimeout.clock}`;
        bestRun.summary = `Parcial de ${bestRun.runPoints}-${bestRun.opponentPoints} para ${bestRun.scoringTeamAbbr} ${formatRunSpan(bestRun.periodLabel, bestRun.startClock, bestRun.endPeriodLabel, bestRun.endClock)} que obligó a parar el partido con tiempo muerto de ${bestRun.defendingTeamAbbr} (${toMoment})`;
      }
    }

    let lastLeadChange = null;
    const isWinningTeamHome = winnerAbbr === homeAbbr;
    for (let i = 0; i < scoringEvents.length; i++) {
      const ev = scoringEvents[i];
      const prevAway = i > 0 ? scoringEvents[i - 1].awayScore : 0;
      const prevHome = i > 0 ? scoringEvents[i - 1].homeScore : 0;
      const wasWinnerAhead = isWinningTeamHome ? prevHome > prevAway : prevAway > prevHome;
      const isWinnerAhead = isWinningTeamHome ? ev.homeScore > ev.awayScore : ev.awayScore > ev.homeScore;
      if (!wasWinnerAhead && isWinnerAhead) {
        let stayedAhead = true;
        for (let j = i + 1; j < scoringEvents.length; j++) {
          const futureEv = scoringEvents[j];
          const futureWinnerAhead = isWinningTeamHome ? futureEv.homeScore > futureEv.awayScore : futureEv.awayScore > futureEv.homeScore;
          if (!futureWinnerAhead) {
            stayedAhead = false;
            break;
          }
        }
        if (stayedAhead) {
          const evClockSec = clockToSec(ev.clock);
          const isEarlyControl = ev.period === 1 && evClockSec >= 420;
          const scorerLabel = ev.playerName || ev.description;
          let summary = "";
          if (ev.period === 1 && evClockSec >= 600) {
            summary = `Control de principio a fin: ${winnerAbbr} se puso por delante en los compases iniciales del 1Q (${ev.awayScore}-${ev.homeScore}) y ya no volvió a ceder la iniciativa en todo el partido`;
          } else if (isEarlyControl) {
            summary = `Dominio desde el arranque: ${winnerAbbr} tomó la delantera en los primeros minutos del 1Q (${ev.awayScore}-${ev.homeScore}) y mandó en el marcador hasta el final`;
          } else if (ev.period >= 4 && evClockSec <= 300) {
            summary = `Canasta clave de ${scorerLabel} (${winnerAbbr}) a falta de ${ev.clock} del ${ev.periodLabel} (${ev.awayScore}-${ev.homeScore}) para tomar la delantera definitiva`;
          } else {
            const momentLabel =
              evClockSec >= 540
                ? `en el inicio del ${ev.periodLabel}`
                : evClockSec >= 300
                ? `en el ecuador del ${ev.periodLabel} (reloj ${ev.clock})`
                : `en el tramo final del ${ev.periodLabel} (a ${ev.clock} del cierre del cuarto)`;
            summary = `${winnerAbbr} tomó la delantera definitiva ${momentLabel} con canasta de ${scorerLabel} (${ev.awayScore}-${ev.homeScore}) y ya no volvió a ir por detrás`;
          }
          lastLeadChange = {
            winningTeamAbbr: winnerAbbr,
            period: ev.period,
            periodLabel: ev.periodLabel,
            clock: ev.clock,
            playerScoreName: scorerLabel,
            awayScore: ev.awayScore,
            homeScore: ev.homeScore,
            isEarlyControl,
            isTightClutchAfter: false,
            summary,
          };
          break;
        }
      }
    }

    // Clutch = Last 5 minutes (300s) of 4Q or Overtime with margin <= 5
    const clutchPlays = [];
    for (const ev of scoringEvents) {
      if (ev.period >= 4) {
        const secsRemaining = clockToSec(ev.clock);
        const margin = Math.abs(ev.awayScore - ev.homeScore);
        if (secsRemaining <= 300 && margin <= 5) {
          clutchPlays.push({
            periodLabel: ev.periodLabel,
            clock: ev.clock,
            teamAbbr: ev.teamAbbr,
            description: ev.description,
            scoreMargin: margin,
          });
          if (clutchPlays.length >= 6) break;
        }
      }
    }

    // Individual consecutive player hot spurts
    const playerHotSpurts = [];
    let currentStreakPlayer = "";
    let currentStreak3PCount = 0;
    let currentStreakPts = 0;
    for (const ev of scoringEvents) {
      const is3P = /\b3pt\b|\btriple\b|\b3-pt\b|\bthree[\s-]point\b|\b3-point\b/i.test(ev.description) || ev.points === 3;
      if (ev.playerName && ev.playerName === currentStreakPlayer) {
        if (is3P) currentStreak3PCount++;
        currentStreakPts += ev.points;
        if (currentStreak3PCount >= 3 || currentStreakPts >= 8) {
          playerHotSpurts.push({
            playerName: ev.playerName,
            teamAbbr: ev.teamAbbr,
            periodLabel: ev.periodLabel,
            clock: ev.clock,
            count3P: currentStreak3PCount,
            points: currentStreakPts,
            summary: currentStreak3PCount >= 3
              ? `${ev.playerName} (${ev.teamAbbr}) encadenó ${currentStreak3PCount} triples consecutivos en el ${ev.periodLabel} (reloj ${ev.clock})`
              : `${ev.playerName} (${ev.teamAbbr}) firmó una racha personal de ${currentStreakPts} puntos seguidos en el ${ev.periodLabel} (reloj ${ev.clock})`,
          });
          currentStreakPlayer = "";
          currentStreak3PCount = 0;
          currentStreakPts = 0;
        }
      } else {
        currentStreakPlayer = ev.playerName || "";
        currentStreak3PCount = is3P ? 1 : 0;
        currentStreakPts = ev.points;
      }
    }

    // Early foul trouble (3rd in 1Q, 4th in 2Q) & 6-foul ejections
    const earlyFoulTroubles = [];
    const foulOuts = [];
    const playerFoulMap = new Map();
    for (const a of actions) {
      const actType = String(a?.actionType || "").toLowerCase();
      const desc = String(a?.description || "").toLowerCase();
      const isFoul = actType === "foul" || desc.includes("foul") || desc.includes("falta");
      if (!isFoul) continue;
      const subType = String(a?.subType || "").toLowerCase();
      if (subType.includes("technical") || subType.includes("defense 3 second") || desc.includes("technical foul") || desc.includes("defensive 3 second")) continue;

      const pid = String(a?.personId || a?.playerNameI || a?.playerName || "").trim();
      if (!pid) continue;
      const pName = String(a?.playerNameI || a?.playerName || pid).trim();
      const teamAbbr = String(a?.teamTricode || "").toUpperCase();
      const pNum = Number(a?.period) || 1;
      const periodLabel = formatPbpPeriodLabel(pNum);
      const clock = parsePbpClockRemaining(a?.clock, pNum) || "0:00";

      const entry = playerFoulMap.get(pid) || { fouls: 0, logged1Q: false, logged2Q: false, loggedOut: false };
      const explicitTotal = Number(a?.foulPersonalTotal);
      entry.fouls = Number.isFinite(explicitTotal) && explicitTotal > 0 ? explicitTotal : entry.fouls + 1;
      playerFoulMap.set(pid, entry);

      if ((entry.fouls >= 6 || /\b(?:P6|6\s*PF)\b/i.test(String(a?.description || ""))) && !entry.loggedOut) {
        entry.loggedOut = true;
        foulOuts.push({
          playerId: String(a?.personId || ""),
          playerName: pName,
          teamAbbr,
          periodLabel,
          clock,
          summary: `${pName} (${teamAbbr}) fue expulsado por seis faltas en el ${periodLabel} faltando ${clock}`,
        });
      } else if (pNum === 1 && entry.fouls >= 3 && !entry.logged1Q) {
        entry.logged1Q = true;
        earlyFoulTroubles.push({
          playerName: pName,
          teamAbbr,
          periodLabel: "1Q",
          clock,
          foulCount: entry.fouls,
          summary: `${pName} (${teamAbbr}) cometió su 3ª falta en el 1er cuarto (reloj ${clock}) y tuvo que ir al banquillo tempranamente por acumulación de faltas`,
        });
      } else if (pNum === 2 && entry.fouls >= 4 && !entry.logged2Q) {
        entry.logged2Q = true;
        earlyFoulTroubles.push({
          playerName: pName,
          teamAbbr,
          periodLabel: "2Q",
          clock,
          foulCount: entry.fouls,
          summary: `${pName} (${teamAbbr}) cargó con su 4ª falta en el 2º cuarto (reloj ${clock}) condicionando su presencia antes del descanso`,
        });
      }
    }

    // Official NBA Clutch = Last 5 minutes (300s) of 4Q or Overtime when score margin <= 5 pts
    let isClutchGame = false;
    for (const ev of scoringEvents) {
      if (ev.period >= 4) {
        const sec = clockToSec(ev.clock);
        const margin = Math.abs(ev.awayScore - ev.homeScore);
        if (sec <= 300 && margin <= 5) {
          isClutchGame = true;
          break;
        }
      }
    }
    const finalMarginPbp = scoringEvents.length > 0
      ? Math.abs(scoringEvents[scoringEvents.length - 1].awayScore - scoringEvents[scoringEvents.length - 1].homeScore)
      : 99;
    if (!isClutchGame && scoringEvents.length > 0 && finalMarginPbp <= 5) {
      isClutchGame = true;
    }

    // Evaluate whether bestRun was actually decisive vs. an early/neutralized run in a tight game
    if (bestRun.runPoints >= 7) {
      let dippedToOnePossessionAfter = false;
      const runTeamIsHome = bestRun.scoringTeamAbbr === homeAbbr;
      for (let j = bestRun.endEventIndex + 1; j < scoringEvents.length; j++) {
        const fut = scoringEvents[j];
        const runTeamLead = runTeamIsHome ? fut.homeScore - fut.awayScore : fut.awayScore - fut.homeScore;
        if (runTeamLead <= 3) {
          dippedToOnePossessionAfter = true;
          break;
        }
      }
      bestRun.isEarlyRun = bestRun.endPeriod <= 2;
      bestRun.wasErasedOrTightLater =
        isClutchGame ||
        finalMarginPbp <= 6 ||
        dippedToOnePossessionAfter ||
        bestRun.scoringTeamAbbr !== winnerAbbr;
      bestRun.isDecisiveRun =
        bestRun.scoringTeamAbbr === winnerAbbr &&
        !bestRun.isEarlyRun &&
        !bestRun.wasErasedOrTightLater;
    }

    if (lastLeadChange && lastLeadChange.period <= 2) {
      let hadTightLateGame = isClutchGame || finalMarginPbp <= 6;
      if (!hadTightLateGame) {
        for (const ev of scoringEvents) {
          if (ev.period >= 4 && Math.abs(ev.awayScore - ev.homeScore) <= 4) {
            hadTightLateGame = true;
            break;
          }
        }
      }
      if (hadTightLateGame) {
        lastLeadChange.isTightClutchAfter = true;
      }
    }

    const liveHeroicClinchers = actions.length > 0
      ? analyzeGamePlayByPlayHeroicShots({ game: { actions } }, {
          gameId: String(eventId),
          date: gameDate || "",
          seasonLabel: seasonLabel || "2026-27",
          homeAbbr,
          awayAbbr,
          homeId: "",
          awayId: "",
        }).filter((s) => s.shotType === "buzzer_beater" || s.shotType === "game_winner")
      : [];

    let clutchExecution = null;
    if (isClutchGame) {
      const clutchStats: Record<string, any> = {
        [awayAbbr]: { teamAbbr: awayAbbr, fgm: 0, fga: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, points: 0, turnovers: 0, playerShots: new Map<string, any>() },
        [homeAbbr]: { teamAbbr: homeAbbr, fgm: 0, fga: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, points: 0, turnovers: 0, playerShots: new Map<string, any>() },
      };

      const loserAbbr = winnerAbbr === awayAbbr ? homeAbbr : awayAbbr;
      let decisiveWinnerPlay: { playerName: string; actionEs: string; clockDisplay: string; periodLabel: string; scoreLabel: string; sec: number; period: number } | null = null;
      let finalLoserStop: { playerName: string; type: "fallo" | "pérdida"; clockDisplay: string; periodLabel: string; sec: number; period: number } | null = null;

      for (const a of actions) {
        const pNum = Number(a?.period) || 1;
        if (pNum < 4) continue;
        const rawSec = clockToSec(String(a?.clock || ""));
        const clock = parsePbpClockRemaining(a?.clock, pNum) || "00:00";
        const sec = rawSec > 0 ? rawSec : clockToSec(clock);
        if (sec > 300) continue;

        const actType = String(a?.actionType || "").toLowerCase();
        const subType = String(a?.subType || "").toLowerCase();
        const shotResult = String(a?.shotResult || "").toLowerCase();
        const desc = String(a?.description || "").trim();
        const descLow = desc.toLowerCase();
        let teamAbbr = String(a?.teamTricode || "").toUpperCase();
        if (!teamAbbr || (teamAbbr !== awayAbbr && teamAbbr !== homeAbbr)) {
          if (descLow.includes(awayAbbr.toLowerCase())) teamAbbr = awayAbbr;
          else if (descLow.includes(homeAbbr.toLowerCase())) teamAbbr = homeAbbr;
        }
        if (teamAbbr !== awayAbbr && teamAbbr !== homeAbbr) continue;

        const teamObj = clutchStats[teamAbbr];
        const rawPlayer = String(a?.playerNameI || a?.playerName || "").trim();
        const pName = rawPlayer || (desc.split(" ")[0] || "Equipo");
        const pEntry = teamObj.playerShots.get(pName) || { name: pName, fgm: 0, fga: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, points: 0, turnovers: 0 };

        const is3P =
          actType === "3pt" ||
          subType.includes("3pt") ||
          descLow.includes("3pt") ||
          descLow.includes("triple") ||
          descLow.includes("3-pt") ||
          descLow.includes("three point") ||
          descLow.includes("3-point");
        const isFT = actType.includes("freethrow") || descLow.includes("free throw") || descLow.includes("tiro libre");
        const isTurnover = actType.includes("turnover") || descLow.includes("turnover") || descLow.includes("pérdida") || descLow.includes("bad pass") || descLow.includes("lost ball") || descLow.includes("traveling") || descLow.includes("offensive foul");
        const isMade = shotResult === "made" || descLow.includes("makes") || actType === "made" || Number(a?.pointsTotal) > 0;
        const isMissed = shotResult === "missed" || descLow.includes("misses") || descLow.includes("falla");
        const clockDisplay = sec < 60 && /^\d+(?:\.\d+)?$/.test(String(a?.clock || "").trim())
          ? `${Number(a.clock).toFixed(1)}s`
          : clock;
        const periodLabel = formatPbpPeriodLabel(pNum);

        if (isTurnover) {
          teamObj.turnovers++;
          pEntry.turnovers++;
          if (teamAbbr === loserAbbr && sec <= 35) {
            finalLoserStop = { playerName: pName, type: "pérdida", clockDisplay, periodLabel, sec, period: pNum };
          }
        } else if (isFT) {
          teamObj.fta++;
          pEntry.fta++;
          if (isMade) {
            teamObj.ftm++;
            teamObj.points += 1;
            pEntry.ftm++;
            pEntry.points += 1;
            if (teamAbbr === winnerAbbr && sec <= 60) {
              const sA = Number(a?.scoreAway) || 0;
              const sH = Number(a?.scoreHome) || 0;
              const wS = winnerAbbr === homeAbbr ? sH : sA;
              const lS = winnerAbbr === homeAbbr ? sA : sH;
              if (wS > lS) {
                decisiveWinnerPlay = { playerName: pName, actionEs: "un tiro libre clave", clockDisplay, periodLabel, scoreLabel: `${wS}-${lS}`, sec, period: pNum };
              }
            }
          }
        } else if (isMade || isMissed || actType === "2pt" || actType === "3pt" || actType === "shot") {
          teamObj.fga++;
          pEntry.fga++;
          if (is3P) {
            teamObj.fg3a++;
            pEntry.fg3a++;
          }
          if (isMade) {
            const pts = is3P ? 3 : 2;
            teamObj.fgm++;
            teamObj.points += pts;
            pEntry.fgm++;
            pEntry.points += pts;
            if (is3P) {
              teamObj.fg3m++;
              pEntry.fg3m++;
            }
            if (teamAbbr === winnerAbbr && sec <= 90) {
              const sA = Number(a?.scoreAway) || 0;
              const sH = Number(a?.scoreHome) || 0;
              const wS = winnerAbbr === homeAbbr ? sH : sA;
              const lS = winnerAbbr === homeAbbr ? sA : sH;
              if (wS > lS) {
                decisiveWinnerPlay = {
                  playerName: pName,
                  actionEs: translateHeroicShotActionCompactEs(desc),
                  clockDisplay,
                  periodLabel,
                  scoreLabel: `${wS}-${lS}`,
                  sec,
                  period: pNum,
                };
              }
            }
          } else if (isMissed && teamAbbr === loserAbbr && sec <= 30) {
            finalLoserStop = { playerName: pName, type: "fallo", clockDisplay, periodLabel, sec, period: pNum };
          }
        }
        teamObj.playerShots.set(pName, pEntry);
      }

      const totalClutchFga = clutchStats[awayAbbr].fga + clutchStats[homeAbbr].fga;
      const totalClutchTov = clutchStats[awayAbbr].turnovers + clutchStats[homeAbbr].turnovers;

      if (totalClutchFga > 0 || totalClutchTov > 0) {
        const winnerStats = clutchStats[winnerAbbr] || { fgm: 0, fga: 0, fg3m: 0, fg3a: 0, points: 0, turnovers: 0, playerShots: new Map() };
        const loserStats = clutchStats[loserAbbr] || { fgm: 0, fga: 0, fg3m: 0, fg3a: 0, points: 0, turnovers: 0, playerShots: new Map() };

        const winnerPlayers: any[] = Array.from(winnerStats.playerShots.values())
          .filter((p: any) => p.fga > 0 || p.points > 0 || p.turnovers > 0)
          .sort((a: any, b: any) => (b.points * 2 + b.fgm) - (a.points * 2 + a.fgm));

        const loserPlayers: any[] = Array.from(loserStats.playerShots.values())
          .filter((p: any) => p.fga > 0 || p.points > 0 || p.turnovers > 0)
          .sort((a: any, b: any) => (b.points * 2 + b.fgm + b.turnovers) - (a.points * 2 + a.fgm + a.turnovers));

        const winnerDetail = winnerPlayers.slice(0, 2).map((p) =>
          `${p.name} (${p.fgm}/${p.fga} TC${p.fg3m > 0 ? `, ${p.fg3m} T3` : ""}${p.points > 0 ? `, ${p.points} pts` : ""})`
        ).join(" y ");

        const loserDetail = loserPlayers.slice(0, 2).map((p) =>
          `${p.name} (${p.fgm}/${p.fga} TC${p.turnovers > 0 ? `, ${p.turnovers} PER` : ""}${p.points > 0 ? `, ${p.points} pts` : ""})`
        ).join(" y ");

        const finalTimeout = timeoutEvents.find((t) => t.period >= 4 && t.clockSec <= 35);

        const winnerLine = `${winnerAbbr} firmó ${winnerStats.fgm}/${winnerStats.fga} en tiros de campo (${winnerStats.points} pts${winnerStats.fg3m > 0 ? `, ${winnerStats.fg3m} triple(s)` : ""}) y ${winnerStats.turnovers === 0 ? "cero pérdidas" : `${winnerStats.turnovers} pérdida(s)`}${winnerDetail ? ` liderado por ${winnerDetail}` : ""}`;
        const loserLine = `${loserAbbr} registró ${loserStats.fgm}/${loserStats.fga} TC (${loserStats.points} pts) y ${loserStats.turnovers > 0 ? `${loserStats.turnovers} pérdida(s) crítica(s)` : "cero pérdidas"}${loserDetail ? ` (${loserDetail})` : ""}`;

        let decisivePlaySummary = "";
        const topClincher = liveHeroicClinchers[0];
        if (topClincher) {
          const tag = topClincher.shotType === "buzzer_beater" ? "sobre la bocina (0.0s)" : `a falta de ${topClincher.clock} del ${topClincher.periodLabel}`;
          decisivePlaySummary = `${topClincher.playerName} (${topClincher.teamAbbr}) decidió el choque con ${translateHeroicShotActionCompactEs(topClincher.description)} ${tag} para poner el ${topClincher.finalScoreTeam}-${topClincher.finalScoreOpp}`;
        } else if (decisiveWinnerPlay) {
          decisivePlaySummary = `${decisiveWinnerPlay.playerName} (${winnerAbbr}) anotó ${decisiveWinnerPlay.actionEs} a falta de ${decisiveWinnerPlay.clockDisplay} del ${decisiveWinnerPlay.periodLabel} (${decisiveWinnerPlay.scoreLabel})`;
        }
        if (
          decisivePlaySummary &&
          finalLoserStop &&
          (!decisiveWinnerPlay || finalLoserStop.period > decisiveWinnerPlay.period || finalLoserStop.sec <= decisiveWinnerPlay.sec)
        ) {
          decisivePlaySummary +=
            finalLoserStop.type === "pérdida"
              ? `, antes de una pérdida definitiva de ${finalLoserStop.playerName} (${loserAbbr}) a ${finalLoserStop.clockDisplay} del final`
              : `, sin respuesta rival tras el fallo de ${finalLoserStop.playerName} (${loserAbbr}) a ${finalLoserStop.clockDisplay} del bocinazo`;
        }

        let summaryNarrative = `En el tramo clutch (últimos 5 minutos con margen ≤5 pts), ${winnerLine}, mientras que ${loserLine}`;
        if (decisivePlaySummary) {
          summaryNarrative += `. Desenlace: ${decisivePlaySummary}`;
        }
        if (finalTimeout) {
          summaryNarrative += `, con tiempo muerto táctico de ${finalTimeout.teamAbbr} a falta de ${finalTimeout.clock}`;
        }

        clutchExecution = {
          isClutchGame: true,
          summaryNarrative,
          decisivePlaySummary,
          breakdownLine: `${winnerAbbr}: ${winnerStats.fgm}/${winnerStats.fga} TC, ${winnerStats.points} PTS, ${winnerStats.turnovers} PER (${winnerDetail || "sin tiros"}) | ${loserAbbr}: ${loserStats.fgm}/${loserStats.fga} TC, ${loserStats.points} PTS, ${loserStats.turnovers} PER (${loserDetail || "sin tiros"})`,
          winner: { ...winnerStats, teamAbbr: winnerAbbr },
          loser: { ...loserStats, teamAbbr: loserAbbr },
          finalTimeout: finalTimeout ? { teamAbbr: finalTimeout.teamAbbr, clock: finalTimeout.clock } : null,
        };
      }
    }

    const keyRun = bestRun.runPoints >= 7 ? bestRun : null;
    const lines = [];
    if (keyRun) {
      lines.push(
        keyRun.isDecisiveRun
          ? `- PARCIAL DECISIVO E INTERVENCIÓN TÁCTICA: ${keyRun.summary}`
          : `- PARCIAL TEMPRANO / PASAJERO (NO FUE QUIEBRE DEFINITIVO — el rival reaccionó y el partido siguió igualado después): ${keyRun.summary}`
      );
    }
    if (lastLeadChange) {
      lines.push(
        lastLeadChange.isTightClutchAfter
          ? `- VENTAJA TEMPRANA SIN ROMPER EL PARTIDO (NO FUE QUIEBRE DEFINITIVO — el duelo siguió apretado hasta el tramo final): ${lastLeadChange.summary}`
          : lastLeadChange.isEarlyControl
          ? `- CONTROL DEL MARCADOR: ${lastLeadChange.summary}`
          : `- PUNTO DE QUIEBRE Y VENTAJA DEFINITIVA: ${lastLeadChange.summary}`
      );
    }
    for (const hc of liveHeroicClinchers) {
      const tag = hc.shotType === "buzzer_beater" ? "BUZZER BEATER (BB · 0.0s)" : `GAME WINNER (GW · ${hc.clock} en ${hc.periodLabel})`;
      const actionEs = translateHeroicShotActionCompactEs(hc.description);
      lines.push(`- CANASTA GANADORA DECISIVA (${tag}): ${hc.playerName} (${hc.teamAbbr}) firmó ${actionEs} para cerrar el triunfo ${hc.finalScoreTeam}-${hc.finalScoreOpp}`);
    }
    if (clutchExecution && clutchExecution.isClutchGame && clutchExecution.summaryNarrative) {
      lines.push(`- EJECUCIÓN CLUTCH (ÚLTIMOS 5 MINUTOS, MARGEN ≤5 PTS): ${clutchExecution.summaryNarrative}`);
      if (clutchExecution.breakdownLine) lines.push(`  * Reparto de tiros y pérdidas: ${clutchExecution.breakdownLine}`);
    }
    if (playerHotSpurts.length > 0) lines.push(`- RÁFAGAS Y TRIPLES CONSECUTIVOS DE JUGADOR: ${playerHotSpurts.map((s) => s.summary).join("; ")}`);
    if (earlyFoulTroubles.length > 0) lines.push(`- PROBLEMAS DE FALTAS TEMPRANAS EN TITULARES/ROTACIÓN (1Q/2Q): ${earlyFoulTroubles.map((e) => e.summary).join("; ")}`);
    if (foulOuts.length > 0) lines.push(`- EXPULSADOS POR 6 FALTAS (PLAY-BY-PLAY): ${foulOuts.map((f) => f.summary).join("; ")}`);
    if (clutchPlays.length > 0 && (!clutchExecution || !clutchExecution.isClutchGame)) {
      lines.push(`- ACCIONES CLUTCH (ÚLTIMOS 5 MIN ≤5 PTS): ${clutchPlays.map((c) => `[${c.periodLabel} ${c.clock}] ${c.teamAbbr}: ${c.description} (margen ${c.scoreMargin} pts)`).join("; ")}`);
    }

    // Exact 0:00 closing-5 lineups (via full-game PBP substitution replay -> CDN oncourt -> reverse final-period scan)
    // and direct defensive duels (blocks & steals) from PBP
    const maxPeriodNum = actions.reduce((acc: number, a: any) => Math.max(acc, Number(a?.period) || 1), 4);
    const resolveClosingLineupForTeam = (teamAbbr: string, boxPlayers: any[], cdnPlayers: any[]): string[] => {
      const keyToDisplay = new Map<string, string>();
      const normNameToKey = new Map<string, string>();

      const registerPlayer = (rawId: any, rawDisplay: string, rawFullName?: string) => {
        const cleanFull = String(rawFullName || rawDisplay || "").trim();
        const cleanDisplay = String(rawDisplay || (cleanFull ? buildShortPlayerName(cleanFull) : "")).trim();
        if (!cleanDisplay || cleanDisplay.length < 2 || /^team\b/i.test(cleanDisplay)) return "";
        const idStr = rawId !== undefined && rawId !== null && String(rawId).trim() !== "" && String(rawId).trim() !== "0"
          ? String(rawId).trim()
          : "";
        const normFull = normalizePlain(cleanFull || cleanDisplay);
        const normShort = normalizePlain(cleanDisplay);
        const key = idStr ? `id:${idStr}` : `name:${normShort || normFull}`;
        if (!keyToDisplay.has(key)) {
          keyToDisplay.set(key, cleanDisplay);
        }
        if (normFull && !normNameToKey.has(normFull)) normNameToKey.set(normFull, key);
        if (normShort && !normNameToKey.has(normShort)) normNameToKey.set(normShort, key);
        return key;
      };

      const starterKeys: string[] = [];
      const cdnOnCourtKeys: string[] = [];

      if (Array.isArray(boxPlayers)) {
        for (const p of boxPlayers) {
          const disp = p?.shortName || buildShortPlayerName(p?.name || "");
          const key = registerPlayer(p?.playerId, disp, p?.name);
          if (key && p?.isStarter && !starterKeys.includes(key)) {
            starterKeys.push(key);
          }
        }
      }
      if (Array.isArray(cdnPlayers)) {
        for (const cp of cdnPlayers) {
          const full = `${cp?.firstName || ""} ${cp?.familyName || ""}`.trim() || cp?.name || cp?.nameI || "";
          const disp = cp?.nameI || buildShortPlayerName(full, cp?.firstName, cp?.familyName);
          const key = registerPlayer(cp?.personId, disp, full);
          if (key && String(cp?.starter || "") === "1" && !starterKeys.includes(key)) {
            starterKeys.push(key);
          }
          if (key && String(cp?.oncourt || "") === "1" && !cdnOnCourtKeys.includes(key)) {
            cdnOnCourtKeys.push(key);
          }
        }
      }

      const resolveActionPlayerKey = (rawPid: any, rawName: string): string => {
        const pidStr = rawPid !== undefined && rawPid !== null && String(rawPid).trim() !== "" && String(rawPid).trim() !== "0"
          ? String(rawPid).trim()
          : "";
        if (pidStr && keyToDisplay.has(`id:${pidStr}`)) return `id:${pidStr}`;
        const cleanRaw = String(rawName || "").trim();
        if (!cleanRaw || /^team\b/i.test(cleanRaw)) return "";
        const normRaw = normalizePlain(cleanRaw);
        if (normRaw && normNameToKey.has(normRaw)) return normNameToKey.get(normRaw)!;
        const shortRaw = buildShortPlayerName(cleanRaw);
        const normShort = normalizePlain(shortRaw);
        if (normShort && normNameToKey.has(normShort)) return normNameToKey.get(normShort)!;
        return registerPlayer(pidStr, cleanRaw.includes(".") ? cleanRaw : shortRaw, cleanRaw);
      };

      // Layer 1: Chronological full-game substitution replay from the 5 starters
      if (starterKeys.length === 5) {
        const onCourt = new Set<string>(starterKeys);
        let subCount = 0;
        for (const a of actions) {
          const tAbbr = String(a?.teamTricode || "").toUpperCase();
          if (tAbbr !== teamAbbr) continue;
          const actType = String(a?.actionType || "").toLowerCase();
          const subType = String(a?.subType || "").toLowerCase();
          const desc = String(a?.description || "").trim();

          if (actType === "substitution") {
            const rawName =
              String(a?.playerNameI || a?.playerName || "").trim() ||
              desc.replace(/^SUB\s+(?:out|in):\s*/i, "").trim();
            const pKey = resolveActionPlayerKey(a?.personId, rawName);
            if (!pKey) continue;
            if (subType === "out" || /^SUB\s+out:/i.test(desc)) {
              onCourt.delete(pKey);
              subCount++;
            } else if (subType === "in" || /^SUB\s+in:/i.test(desc)) {
              onCourt.add(pKey);
              subCount++;
            }
          } else if (/enters the game for/i.test(desc)) {
            const m = /^(.+?)\s+enters the game for\s+(.+?)\.?$/i.exec(desc);
            if (m) {
              const inKey = resolveActionPlayerKey("", m[1]);
              const outKey = resolveActionPlayerKey("", m[2]);
              if (outKey) onCourt.delete(outKey);
              if (inKey) onCourt.add(inKey);
              subCount++;
            }
          }
        }
        if (onCourt.size === 5 && subCount > 0) {
          return Array.from(onCourt).map((k) => keyToDisplay.get(k) || k).filter(Boolean);
        }
      }

      // Layer 2: Official NBA CDN boxscore oncourt="1" flag (when exactly 5)
      if (cdnOnCourtKeys.length === 5) {
        return cdnOnCourtKeys.map((k) => keyToDisplay.get(k) || k).filter(Boolean);
      }

      // Layer 3: Reverse-chronological scan from 0:00 backwards across the final period
      const reverseClosingKeys: string[] = [];
      const subbedOutBeforeBuzzer = new Set<string>();
      for (let i = actions.length - 1; i >= 0; i--) {
        const a = actions[i];
        const pNum = Number(a?.period) || 1;
        if (pNum < maxPeriodNum) break;
        const tAbbr = String(a?.teamTricode || "").toUpperCase();
        if (tAbbr !== teamAbbr) continue;
        const actType = String(a?.actionType || "").toLowerCase();
        const subType = String(a?.subType || "").toLowerCase();
        const desc = String(a?.description || "").trim();
        if (actType.includes("timeout")) continue;

        if (actType === "substitution") {
          const rawName =
            String(a?.playerNameI || a?.playerName || "").trim() ||
            desc.replace(/^SUB\s+(?:out|in):\s*/i, "").trim();
          const pKey = resolveActionPlayerKey(a?.personId, rawName);
          if (!pKey) continue;
          if (subType === "out" || /^SUB\s+out:/i.test(desc)) {
            if (!reverseClosingKeys.includes(pKey)) {
              subbedOutBeforeBuzzer.add(pKey);
            }
          } else if (subType === "in" || /^SUB\s+in:/i.test(desc)) {
            if (!subbedOutBeforeBuzzer.has(pKey) && !reverseClosingKeys.includes(pKey) && reverseClosingKeys.length < 5) {
              reverseClosingKeys.push(pKey);
            }
          }
        } else if (/enters the game for/i.test(desc)) {
          const m = /^(.+?)\s+enters the game for\s+(.+?)\.?$/i.exec(desc);
          if (m) {
            const inKey = resolveActionPlayerKey("", m[1]);
            const outKey = resolveActionPlayerKey("", m[2]);
            if (outKey && !reverseClosingKeys.includes(outKey)) subbedOutBeforeBuzzer.add(outKey);
            if (inKey && !subbedOutBeforeBuzzer.has(inKey) && !reverseClosingKeys.includes(inKey) && reverseClosingKeys.length < 5) {
              reverseClosingKeys.push(inKey);
            }
          }
        } else {
          const pKey = resolveActionPlayerKey(a?.personId, String(a?.playerNameI || a?.playerName || "").trim());
          if (pKey && !subbedOutBeforeBuzzer.has(pKey) && !reverseClosingKeys.includes(pKey) && reverseClosingKeys.length < 5) {
            reverseClosingKeys.push(pKey);
          }
        }
        if (reverseClosingKeys.length >= 5) break;
      }

      return reverseClosingKeys.map((k) => keyToDisplay.get(k) || k).filter(Boolean);
    };

    const closingPlayersMap: Record<string, string[]> = {
      [awayAbbr]: resolveClosingLineupForTeam(awayAbbr, closingContext?.awayPlayers, closingContext?.cdnAwayPlayers),
      [homeAbbr]: resolveClosingLineupForTeam(homeAbbr, closingContext?.homePlayers, closingContext?.cdnHomePlayers),
    };

    const duelCounts = new Map<string, { defender: string; defTeam: string; victim: string; vicTeam: string; type: "tapón" | "robo"; count: number; lastPeriod: string }>();
    const addDuel = (defender: string, defTeam: string, victim: string, vicTeam: string, type: "tapón" | "robo", periodLabel: string) => {
      const defClean = String(defender || "").trim();
      const vicClean = String(victim || "").trim();
      if (!defClean || !vicClean || defClean.length < 3 || vicClean.length < 3) return;
      if (defClean.toLowerCase() === vicClean.toLowerCase()) return;
      const key = `${type}|${defTeam}|${defClean.toLowerCase()}|${vicClean.toLowerCase()}`;
      const existing = duelCounts.get(key);
      if (existing) {
        existing.count += 1;
        existing.lastPeriod = periodLabel;
      } else {
        duelCounts.set(key, { defender: defClean, defTeam, victim: vicClean, vicTeam, type, count: 1, lastPeriod: periodLabel });
      }
    };

    for (let i = 0; i < actions.length; i++) {
      const a = actions[i];
      const pNum = Number(a?.period) || 1;
      const periodLabel = formatPbpPeriodLabel(pNum);
      const clockStr = parsePbpClockRemaining(a?.clock, pNum) || "0:00";
      const tAbbr = String(a?.teamTricode || "").toUpperCase();
      const actType = String(a?.actionType || "").toLowerCase();
      const desc = String(a?.description || "").trim();
      const pName = String(a?.playerNameI || a?.playerName || "").trim();

      // 1) NBA CDN paired block (actionType === 'block' adjacent to a missed shot at same period+clock)
      if (actType === "block" && pName && (tAbbr === awayAbbr || tAbbr === homeAbbr)) {
        const oppAbbr = tAbbr === awayAbbr ? homeAbbr : awayAbbr;
        const neighbor = [actions[i - 1], actions[i + 1]].find((n) => {
          if (!n) return false;
          const nTeam = String(n?.teamTricode || "").toUpperCase();
          const nPeriod = Number(n?.period) || 0;
          const nClock = parsePbpClockRemaining(n?.clock, nPeriod) || "";
          return nTeam === oppAbbr && nPeriod === pNum && nClock === clockStr && (String(n?.shotResult || "").toLowerCase() === "missed" || /miss/i.test(String(n?.description || "")));
        });
        const victim = String(neighbor?.playerNameI || neighbor?.playerName || "").trim();
        if (victim) addDuel(pName, tAbbr, victim, oppAbbr, "tapón", periodLabel);
      } else if (/\bblocks\b/i.test(desc)) {
        // ESPN PBP format: "Victor Wembanyama blocks LeBron James's 2-foot layup"
        const m = /^([A-Z][A-Za-z.' -]{2,32})\s+blocks\s+([A-Z][A-Za-z.' -]{2,32}?)(?:'s|’s|\s+shot|\s+layup|\s+dunk|\s+jumper)/i.exec(desc);
        if (m && (tAbbr === awayAbbr || tAbbr === homeAbbr)) {
          const oppAbbr = tAbbr === awayAbbr ? homeAbbr : awayAbbr;
          addDuel(m[1], tAbbr, m[2], oppAbbr, "tapón", periodLabel);
        }
      }

      // 2) NBA CDN paired steal (actionType === 'steal' adjacent to opponent turnover at same period+clock)
      if (actType === "steal" && pName && (tAbbr === awayAbbr || tAbbr === homeAbbr)) {
        const oppAbbr = tAbbr === awayAbbr ? homeAbbr : awayAbbr;
        const neighbor = [actions[i - 1], actions[i + 1]].find((n) => {
          if (!n) return false;
          const nTeam = String(n?.teamTricode || "").toUpperCase();
          const nPeriod = Number(n?.period) || 0;
          const nClock = parsePbpClockRemaining(n?.clock, nPeriod) || "";
          return nTeam === oppAbbr && nPeriod === pNum && nClock === clockStr && String(n?.actionType || "").toLowerCase().includes("turnover");
        });
        const victim = String(neighbor?.playerNameI || neighbor?.playerName || "").trim();
        if (victim) addDuel(pName, tAbbr, victim, oppAbbr, "robo", periodLabel);
      } else if (/\bsteals\b/i.test(desc)) {
        // ESPN PBP format: "Jamal Murray bad pass (Alex Caruso steals)"
        const m = /^([A-Z][A-Za-z.' -]{2,32})\s+(?:bad pass|lost ball|turnover).*?\(([A-Z][A-Za-z.' -]{2,32})\s+steals\)/i.exec(desc);
        if (m && (tAbbr === awayAbbr || tAbbr === homeAbbr)) {
          const defTeam = tAbbr === awayAbbr ? homeAbbr : awayAbbr;
          addDuel(m[2], defTeam, m[1], tAbbr, "robo", periodLabel);
        }
      }
    }

    const defensiveDuels = Array.from(duelCounts.values())
      .sort((a, b) => b.count - a.count || (a.type === "tapón" ? -1 : 1))
      .slice(0, 6)
      .map((d) =>
        d.count > 1
          ? `${d.defender} (${d.defTeam}) — ${d.count} ${d.type === "tapón" ? "tapones" : "robos"} directos ante ${d.victim} (${d.vicTeam})`
          : `${d.defender} (${d.defTeam}) — ${d.type} directo ante ${d.victim} (${d.vicTeam}) en ${d.lastPeriod}`
      );

    return {
      keyRun,
      breakpoint: lastLeadChange,
      clutchPlays,
      clutchExecution,
      playerHotSpurts,
      earlyFoulTroubles,
      foulOuts,
      heroicClinchers: liveHeroicClinchers,
      closingLineupAway: closingPlayersMap[awayAbbr],
      closingLineupHome: closingPlayersMap[homeAbbr],
      closingLineupVersion: 2,
      defensiveDuels,
      formattedDossierBlock: lines.join("\n"),
    };
  }

  async function fetchGameShotMapData(
    eventId: string,
    awayAbbr: string,
    homeAbbr: string,
    gameDate = "",
    seasonLabel = "2026-27",
    forceRefresh = false,
    scores?: { awayScore?: number | null; homeScore?: number | null }
  ): Promise<GameShotMapPayload> {
    const cleanAway = String(awayAbbr || "").toUpperCase();
    const cleanHome = String(homeAbbr || "").toUpperCase();
    const ttl = seasonLabel === "2026-27" ? 15 * 60 * 1000 : 180 * 60 * 1000;
    const shots: GameShotPoint[] = [];
    let source: "nba_pbp" | "espn_pbp" | "none" = "none";

    // Primary source: Official NBA CDN Live Play-by-Play JSON
    if (/^00\d{8}$/.test(String(eventId || ""))) {
      try {
        const pbp = await deps.cachedFetchJson(
          `https://cdn.nba.com/static/json/liveData/playbyplay/playbyplay_${eventId}.json`,
          ttl,
          NBA_LIVE_HEADERS,
          8500,
          forceRefresh
        );
        const actions = Array.isArray(pbp?.game?.actions) ? pbp.game.actions : [];
        if (actions.length > 0) {
          for (let i = 0; i < actions.length; i++) {
            const pt = normalizeNbaPbpShotAction(actions[i], cleanAway, cleanHome, i);
            if (pt) shots.push(pt);
          }
          if (shots.length > 0) {
            source = "nba_pbp";
          }
        }
      } catch {
        // Fall back to ESPN Summary plays
      }
    }

    // Fallback source: ESPN Summary plays (coordinates + shootingPlay)
    if (shots.length === 0) {
      try {
        const espnEventId = !/^00\d{8}$/.test(String(eventId || ""))
          ? eventId
          : await resolveEspnEventIdForGame(gameDate, cleanAway, cleanHome, forceRefresh);
        if (espnEventId) {
          const espnSummary = await deps.cachedFetchJson(
            `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${espnEventId}`,
            ttl,
            {},
            8000,
            forceRefresh
          );
          const teamIdToAbbr = new Map<string, string>();
          const comps = espnSummary?.header?.competitions?.[0]?.competitors;
          if (Array.isArray(comps)) {
            for (const c of comps) {
              const tid = String(c?.team?.id || "");
              const abbr = normalizeEspnTeamAbbr(c?.team?.abbreviation || "");
              if (tid && abbr) teamIdToAbbr.set(tid, abbr);
            }
          }
          const athleteIdToName = new Map<string, string>();
          for (const grp of Array.isArray(espnSummary?.boxscore?.players) ? espnSummary.boxscore.players : []) {
            for (const statBlock of Array.isArray(grp?.statistics) ? grp.statistics : []) {
              for (const a of Array.isArray(statBlock?.athletes) ? statBlock.athletes : []) {
                const aid = String(a?.athlete?.id || "").trim();
                const name = String(a?.athlete?.displayName || "").trim();
                if (aid && name) athleteIdToName.set(aid, name);
              }
            }
          }
          const espnPlays = Array.isArray(espnSummary?.plays) ? espnSummary.plays : [];
          for (let i = 0; i < espnPlays.length; i++) {
            const pt = normalizeEspnPlayShot(espnPlays[i], cleanAway, cleanHome, teamIdToAbbr, i, athleteIdToName);
            if (pt) shots.push(pt);
          }
          if (shots.length > 0) {
            source = "espn_pbp";
          }
        }
      } catch {
        // Leave empty gracefully
      }
    }

    return buildGameShotMapFromShots(
      {
        eventId: String(eventId || ""),
        gameDate: String(gameDate || "").slice(0, 10),
        awayAbbr: cleanAway,
        homeAbbr: cleanHome,
        awayScore: scores?.awayScore ?? null,
        homeScore: scores?.homeScore ?? null,
        source,
      },
      shots
    );
  }

  return {
    fetchPlayByPlayFoulOuts,
    fetchPlayByPlayHighlights,
    fetchGameShotMapData,
  };
}
