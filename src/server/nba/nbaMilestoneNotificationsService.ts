// @ts-nocheck
import { getLeagueHeroicShots } from "../nbaAdvancedStatsService.ts";
import { translateHeroicShotActionCompactEs } from "../../utils/heroicPlayEs.ts";
import {
  consolidatePlayerGameAlerts,
  sanitizeGroupingPriorityOrder,
} from "../../utils/alertGrouping.ts";
import { getPlayerPriorCareerBaseline } from "../nbaCareerHistoryService.ts";
import {
  getAutoStreaksConfig,
  getMilestoneNotificationsConfig,
  loadMilestoneNotificationsConfig,
  milestoneNotificationsCache,
  sanitizeMilestoneNotificationsConfig,
} from "./nbaConfigStore.ts";
import {
  compileUnifiedPlayerStreakRules,
  compileUnifiedTeamExtraStreakRules,
  diffDaysIso,
  evaluateBestDynamicPlayerStreak,
  evaluateBrokenCareerHighs,
  getPlayerBiosMap,
  getUnifiedTeamWinLossStreakConfig,
  isHeroicClincherWithinAdminWindow,
  meanNums,
  parseHeroicClockSecondsSafe,
  round1,
  stdDevNums,
} from "./nbaCoreUtils.ts";
import { buildSingleSeasonDataset, getFullLeagueMemory } from "./nbaDatasetAndBootstrap.ts";
import { getCompletedSpecialExhibitionGames2027 } from "../nbaSnapshotStore.ts";
import { buildLeagueContractsPayload } from "../contractsService.ts";
import {
  TPE_ALERT_MAX_DAYS,
  TPE_ALERT_MIN_AMOUNT,
  TPE_CRITICAL_MAX_DAYS,
  flattenLeagueTradeExceptions,
  formatTpeDateEs,
  getExpiringTradeExceptionAlerts,
} from "../../utils/tradeExceptionsEngine.ts";

function mapNotifIdToTriggerKey(notifId) {
  const id = String(notifId || "");
  if (id.startsWith("pts:")) return "scoringMilestoneEnabled";
  if (id.startsWith("shpts:")) return "seasonHighPtsEnabled";
  if (id.startsWith("ch:")) return "careerHighEnabled";
  if (id.startsWith("3pm:")) return "threePointExplosionEnabled";
  if (id.startsWith("ast:")) return "assistExplosionEnabled";
  if (id.startsWith("reb:")) return "reboundExplosionEnabled";
  if (id.startsWith("oreb:")) return "orebExplosionEnabled";
  if (id.startsWith("td:")) return "tripleDoubleEnabled";
  if (id.startsWith("2020:")) return "twentyTwentyEnabled";
  if (id.startsWith("dd:")) return "doubleDoubleEnabled";
  if (id.startsWith("eff:")) return "efficiencySniperEnabled";
  if (id.startsWith("clean:")) return "cleanPlaymakerEnabled";
  if (id.startsWith("def:")) return "defenseMilestoneEnabled";
  if (id.startsWith("gmsc:")) return "gameScoreMilestoneEnabled";
  if (id.startsWith("pm:")) return "plusMinusMilestoneEnabled";
  if (id.startsWith("tblow:")) return "teamBlowoutEnabled";
  if (id.startsWith("heroic:bb:")) return "heroicBuzzerEnabled";
  if (id.startsWith("heroic:ot:")) return "heroicOtTieEnabled";
  if (id.startsWith("heroic:gw:")) return "heroicGameWinnerEnabled";
  if (id.startsWith("heroic:dist:")) return "heroicLongRangeEnabled";
  if (id.startsWith("cumpts:")) return "cumPointsEnabled";
  if (id.startsWith("cum3p:")) return "cum3pmEnabled";
  if (id.startsWith("cumreb:")) return "cumRebEnabled";
  if (id.startsWith("cumoreb:")) return "cumOrebEnabled";
  if (id.startsWith("cumast:")) return "cumAstEnabled";
  if (id.startsWith("cumstl:")) return "cumStlEnabled";
  if (id.startsWith("cumblk:")) return "cumBlkEnabled";
  if (id.startsWith("twins:")) return "teamSeasonWinsMilestoneEnabled";
  if (id.startsWith("imm")) return "imminentMilestonesEnabled";
  if (id.startsWith("stk:") || id.startsWith("stkbrk:")) return "streakMilestoneEnabled";
  if (
    id.startsWith("tstreak:") ||
    id.startsWith("tstreakbrk:") ||
    id.startsWith("tlossstreak:") ||
    id.startsWith("tstatstk:")
  ) return "teamWinStreakEnabled";
  return null;
}

function buildCrossSeasonGamesMap(full) {
  const map = new Map();
  if (!full || !Array.isArray(full.allPlayers)) return map;
  for (const pl of full.allPlayers) {
    if (!pl || !pl.id || !Array.isArray(pl.games) || pl.games.length === 0) continue;
    const sorted = [...pl.games].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    map.set(String(pl.id), sorted);
  }
  return map;
}

function resolveStreakGamesDesc(playerId, seasonGamesDesc, crossSeasonGamesMap, maxDateIso = "") {
  if (!crossSeasonGamesMap) return seasonGamesDesc;
  const combined = crossSeasonGamesMap.get(String(playerId));
  if (!combined || combined.length === 0) return seasonGamesDesc;
  const filtered = maxDateIso
    ? combined.filter((g) => String(g.date || "").slice(0, 10) <= maxDateIso)
    : combined;
  return filtered.length > 0 ? filtered : seasonGamesDesc;
}

function resolveBrokenStreakSeverity(run, requiredGames) {
  if (run >= Math.max(20, requiredGames + 10)) return "epic";
  if (run >= requiredGames + 4) return "high";
  return "info";
}

function isBetterStreakCandidate(cand, prev) {
  if (!prev) return true;
  if (cand.importanceScore > prev.importanceScore + 1e-6) return true;
  if (Math.abs(cand.importanceScore - prev.importanceScore) <= 1e-6) {
    if (cand.run !== prev.run) return cand.run > prev.run;
    return cand.priority < prev.priority;
  }
  return false;
}

function compareStreakCandidatesDesc(a, b) {
  if (isBetterStreakCandidate(a, b)) return -1;
  if (isBetterStreakCandidate(b, a)) return 1;
  return 0;
}

function evaluatePlayerStreakCandidates(streakGamesDesc, rules, opts) {
  const streakBrokenEnabled = opts?.streakBrokenEnabled !== false;
  const allowBothActiveAndBroken = opts?.allowBothActiveAndBroken !== false;
  const includeDetails = opts?.includeDetails !== false;
  const latestG = streakGamesDesc[0];
  if (!latestG) return { active: null, otherActive: [], broken: null, otherBroken: [] };

  const allActive = [];
  const allBroken = [];

  for (const sr of rules) {
    if (streakGamesDesc.length < sr.requiredGames) continue;
    const hitLatest = sr.check(latestG);
    if (hitLatest) {
      const dyn = evaluateBestDynamicPlayerStreak(streakGamesDesc, sr);
      if (dyn) {
        const vals = dyn.vals || [];
        const avgNum = vals.length > 0 ? vals.reduce((acc, v) => acc + Number(v || 0), 0) / vals.length : null;
        allActive.push({
          kind: "active",
          run: dyn.run,
          requiredGames: sr.requiredGames,
          priority: sr.priority,
          importanceScore: dyn.importanceScore,
          metricId: sr.rule.metricId,
          ruleId: sr.rule.id,
          label: includeDetails ? sr.formatCompactLabel(dyn.exactThreshold) : "",
          avgDuringStreak: avgNum !== null && Number.isFinite(avgNum) ? Math.round(avgNum * 10) / 10 : null,
          unit: sr.unit || "",
          isBinary: Boolean(sr.isBinary),
        });
      }
    } else if (streakBrokenEnabled) {
      const dynBroken = evaluateBestDynamicPlayerStreak(streakGamesDesc.slice(1), sr);
      if (dynBroken) {
        const vals = dynBroken.vals || [];
        const avgNum = vals.length > 0 ? vals.reduce((acc, v) => acc + Number(v || 0), 0) / vals.length : null;
        allBroken.push({
          kind: "broken",
          run: dynBroken.run,
          requiredGames: sr.requiredGames,
          priority: sr.priority,
          importanceScore: dynBroken.importanceScore,
          metricId: sr.rule.metricId,
          ruleId: sr.rule.id,
          label: includeDetails ? sr.formatCompactLabel(dynBroken.exactThreshold) : "",
          avgDuringStreak: avgNum !== null && Number.isFinite(avgNum) ? Math.round(avgNum * 10) / 10 : null,
          unit: sr.unit || "",
          isBinary: Boolean(sr.isBinary),
        });
      }
    }
  }

  allActive.sort(compareStreakCandidatesDesc);
  allBroken.sort(compareStreakCandidatesDesc);

  const bestActive = allActive[0] || null;
  const otherActive = allActive.slice(1);
  let bestBroken = allBroken[0] || null;
  let otherBroken = allBroken.slice(1);

  if (!allowBothActiveAndBroken && bestActive) {
    bestBroken = null;
    otherBroken = [];
  }

  return { active: bestActive, otherActive, broken: bestBroken, otherBroken };
}

function buildPlayerExtraStreakSubItems(playerId, teamAbbr, extras, kind, eventId, opponentAbbr) {
  if (!Array.isArray(extras) || extras.length === 0) return [];
  if (kind === "broken") {
    return extras.map((sub) => {
      const avgPart =
        !sub.isBinary && sub.avgDuringStreak !== null && sub.unit
          ? ` (promediaba ${sub.avgDuringStreak}${sub.unit === "%" ? "%" : ` ${sub.unit}`})`
          : "";
      return {
        id: `stkbrk:${playerId}:${sub.ruleId}:${eventId}`,
        category: "streak",
        severity: resolveBrokenStreakSeverity(sub.run, sub.requiredGames),
        title: `Fin de ${sub.label} (${sub.run} PJ)`,
        detail: `Se corta su serie de ${sub.run} partidos consecutivos con ${sub.label} ante ${opponentAbbr}${avgPart}.`,
        badgeText: `Fin ${sub.run} PJ`,
        triggerKey: "streakMilestoneEnabled",
      };
    });
  }
  return extras.map((sub) => {
    const avgPart =
      !sub.isBinary && sub.avgDuringStreak !== null && sub.unit
        ? ` · media de ${sub.avgDuringStreak}${sub.unit === "%" ? "%" : ` ${sub.unit}`}`
        : "";
    return {
      id: `stk:${playerId}:${sub.ruleId}:${sub.run}`,
      category: "streak",
      severity: sub.run >= sub.requiredGames + 4 ? "epic" : "high",
      title: `${sub.label} (${sub.run} PJ seguidos)`,
      detail: `Encadena ${sub.run} encuentros consecutivos logrando ${sub.label}${avgPart} (${teamAbbr}).`,
      badgeText: `Racha ${sub.run} PJ`,
      triggerKey: "streakMilestoneEnabled",
    };
  });
}

function evaluateTeamExtraActiveStreaks(tGamesDesc, teamRules, tm) {
  if (!Array.isArray(tGamesDesc) || tGamesDesc.length === 0 || !Array.isArray(teamRules) || teamRules.length === 0) {
    return { hits: [], subItems: [] };
  }
  const latestG = tGamesDesc[0];
  const hits = [];
  for (const sr of teamRules) {
    if (tGamesDesc.length < sr.requiredGames) continue;
    if (!sr.check(latestG)) continue;
    const dyn = evaluateBestDynamicPlayerStreak(tGamesDesc, sr);
    if (!dyn) continue;
    const vals = dyn.vals || [];
    const avgNum = vals.length > 0 ? vals.reduce((acc, v) => acc + Number(v || 0), 0) / vals.length : null;
    hits.push({
      run: dyn.run,
      requiredGames: sr.requiredGames,
      priority: sr.priority,
      importanceScore: dyn.importanceScore,
      metricId: sr.rule.metricId,
      ruleId: sr.rule.id,
      label: sr.formatCompactLabel(dyn.exactThreshold),
      avgDuringStreak: avgNum !== null && Number.isFinite(avgNum) ? Math.round(avgNum * 10) / 10 : null,
      unit: sr.unit || "",
    });
  }
  hits.sort(compareStreakCandidatesDesc);
  const subItems = hits.map((h) => {
    const avgPart =
      h.avgDuringStreak !== null && h.unit
        ? ` · media de ${h.avgDuringStreak}${h.unit === "%" ? "%" : ` ${h.unit}`}`
        : "";
    return {
      id: `tstatstk:${tm.id}:${h.ruleId}:${h.run}`,
      category: "streak",
      severity: h.run >= h.requiredGames + 3 ? "epic" : "high",
      title: `${h.label} (${h.run} PJ seguidos)`,
      detail: `${tm.name} encadena ${h.run} partidos consecutivos con ${h.label}${avgPart}.`,
      badgeText: `Racha ${h.run} PJ`,
      triggerKey: "teamWinStreakEnabled",
    };
  });
  return { hits, subItems };
}

async function getMilestoneNotificationsPayload(forceRefresh = false, overrideConfig = null) {
  const isOverride = Boolean(overrideConfig);
  let cfg = isOverride
    ? sanitizeMilestoneNotificationsConfig(overrideConfig)
    : await loadMilestoneNotificationsConfig(forceRefresh);
  if (!cfg.enabled) {
    return {
      enabled: false,
      generatedAt: (new Date()).toISOString(),
      latestDate: "",
      notifications: [],
      summary: { total: 0, epicCount: 0, imminentCount: 0, totalBeforeCap: 0, consolidatedCount: 0 },
    };
  }
  const activeAutoStreaksNow = getAutoStreaksConfig();
  if (
    !isOverride &&
    !forceRefresh &&
    milestoneNotificationsCache.value &&
    milestoneNotificationsCache.value.expiresAt > Date.now() &&
    milestoneNotificationsCache.value.configUpdatedAt === cfg.updatedAt &&
    milestoneNotificationsCache.value.autoStreaksUpdatedAt === activeAutoStreaksNow.updatedAt
  ) {
    return milestoneNotificationsCache.value.payload;
  }

  const s27 = await buildSingleSeasonDataset("2026-27", forceRefresh);
  const fullForCrossSeason =
    cfg.streakCrossSeasonEnabled !== false
      ? await getFullLeagueMemory(forceRefresh).catch(() => null)
      : null;
  const crossSeasonGamesMap =
    cfg.streakCrossSeasonEnabled !== false && fullForCrossSeason
      ? buildCrossSeasonGamesMap(fullForCrossSeason)
      : null;
  const players = [...(s27?.playersById?.values() || [])];
  const teams = [...(s27?.teamsByAbbr?.values() || [])];
  cfg = applyNbaAvgAutoToConfig(cfg, players, teams).effectiveCfg;
  const maxTeamGames = Math.max(1, ...teams.map((t) => (t.games || []).length));
  const seasonHighMinGamesReq = Math.max(
    2,
    Math.ceil((maxTeamGames * (cfg.seasonHighMinGamesPct ?? 35)) / 100)
  );
  const unifiedPlayerStreakRules = compileUnifiedPlayerStreakRules(activeAutoStreaksNow, cfg.streakMinGames);
  const unifiedTeamStreakCfg = getUnifiedTeamWinLossStreakConfig(activeAutoStreaksNow, cfg.teamWinStreakMin);
  const unifiedTeamExtraStreakRules = compileUnifiedTeamExtraStreakRules(activeAutoStreaksNow, cfg.teamWinStreakMin);

  const allDatesSet = new Set();
  for (const t of teams) {
    for (const g of t.games || []) {
      const d = String(g.date || "").slice(0, 10);
      if (d) allDatesSet.add(d);
    }
  }
  const sortedDates = [...allDatesSet].sort((a, b) => b.localeCompare(a));
  const latestDate = sortedDates[0] || "";
  const activeDatesSet = new Set(sortedDates.slice(0, cfg.lookbackDays));
  const teamsPlayedOnLatestDate = new Set();
  if (latestDate) {
    for (const t of teams) {
      if ((t.games || []).some((g) => String(g.date || "").slice(0, 10) === latestDate)) {
        if (t.abbreviation) teamsPlayedOnLatestDate.add(t.abbreviation);
      }
    }
  }

  const notifications = [];
  const seenIds = new Set();
  const pushNotif = (item, priority = 50) => {
    if (!item || !item.id || seenIds.has(item.id)) return;
    seenIds.add(item.id);
    notifications.push({ ...item, _priority: priority });
  };

  const fmtNum = (n) => Number(n || 0).toLocaleString("es-ES");
  const parseClockSec = (clockStr) => {
    const clean = String(clockStr || "").trim().replace(/s$/i, "");
    const m = clean.match(/^(\d+):(\d+(?:\.\d+)?)$/);
    if (m) return Number(m[1]) * 60 + Number(m[2]);
    const n = Number(clean);
    return Number.isFinite(n) ? n : 99;
  };

  for (const p of players) {
    const rawGames = p.games || [];
    if (rawGames.length === 0) continue;
    const gamesDesc = [...rawGames].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    const chrono = [...gamesDesc].reverse();

    let cumPts = 0;
    let cum3pm = 0;
    let cumReb = 0;
    let cumOreb = 0;
    let cumAst = 0;
    let cumStl = 0;
    let cumBlk = 0;
    let priorMaxPts = 0;
    let priorMaxReb = 0;
    let priorMaxAst = 0;
    let priorMax3pm = 0;
    let priorMaxStl = 0;
    let priorMaxBlk = 0;

    for (let idx = 0; idx < chrono.length; idx++) {
      const g = chrono[idx];
      const dateIso = String(g.date || "").slice(0, 10);
      const prevCumPts = cumPts;
      const prevCum3pm = cum3pm;
      const prevCumReb = cumReb;
      const prevCumOreb = cumOreb;
      const prevCumAst = cumAst;
      const prevCumStl = cumStl;
      const prevCumBlk = cumBlk;

      const pts = Number(g.points || 0);
      const reb = Number(g.rebounds || 0);
      const oreb = Number(g.oreb || 0);
      const ast = Number(g.assists || 0);
      const stl = Number(g.steals || 0);
      const blk = Number(g.blocks || 0);
      const fg3m = Number(g.fg3m || 0);
      const tov = Number(g.turnovers || 0);
      const fgPct = Number(g.fgPct || 0);
      const fga = Number(g.fga || 0);
      const fgm = Number(g.fgm || 0);
      const gmSc = Number(g.gameScore || 0);
      const pm = Number(g.plusMinus || 0);

      cumPts += pts;
      cum3pm += fg3m;
      cumReb += reb;
      cumOreb += oreb;
      cumAst += ast;
      cumStl += stl;
      cumBlk += blk;

      const inWindow = activeDatesSet.has(dateIso);
      const teamAbbr = g.teamAbbr || p.teamAbbr || "";
      const gameCtx = `${g.isHome ? "vs" : "@"} ${g.opponentAbbr} (${g.result}${g.scoreDisplay ? ` ${g.scoreDisplay}` : ""})`;

      if (inWindow) {
        const tdMin = cfg.tripleDoubleMinStat;
        const tdCats = [pts, reb, ast].filter((v) => v >= tdMin).length;
        const ddCats = [pts, reb, ast, stl, blk].filter((v) => v >= 10).length;

        // 7. Triples-Dobles Oficiales (solo PTS, REB y AST)
        if (cfg.tripleDoubleEnabled && tdCats === 3) {
          pushNotif({
            id: `td:${p.id}:${g.eventId}`,
            category: "triple_double",
            severity: pts >= 35 ? "epic" : "high",
            title: `Triple-Doble de ${p.name}`,
            detail: `${pts} PTS · ${reb} REB · ${ast} AST · ${teamAbbr} ${gameCtx}`,
            badgeText: "Triple-Doble",
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 92);
        } else if (cfg.doubleDoubleEnabled && ddCats >= 2 && pts >= cfg.doubleDoubleMinPts) {
          // 9. Dobles-Dobles Destacados
          pushNotif({
            id: `dd:${p.id}:${g.eventId}`,
            category: "triple_double",
            severity: "info",
            title: `Doble-Doble destacado de ${p.name}`,
            detail: `${pts} PTS · ${reb} REB · ${ast} AST · ${teamAbbr} ${gameCtx}`,
            badgeText: "Doble-Doble",
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 35);
        }

        // 8. Exhibiciones Combinadas (20-20 / 20-15 configurable)
        if (
          cfg.twentyTwentyEnabled &&
          pts >= cfg.twentyTwentyPtsMin &&
          (reb >= cfg.twentyTwentySecMin || ast >= cfg.twentyTwentySecMin)
        ) {
          const hitReb = reb >= cfg.twentyTwentySecMin;
          const statTag = hitReb && ast >= cfg.twentyTwentySecMin
            ? `${pts}P + ${reb}R + ${ast}A`
            : hitReb
              ? `${pts}P + ${reb}R`
              : `${pts}P + ${ast}A`;
          pushNotif({
            id: `2020:${p.id}:${g.eventId}`,
            category: "triple_double",
            severity: "epic",
            title: `Exhibición combinada de ${p.name}`,
            detail: `${pts} PTS · ${reb} REB · ${ast} AST · ${teamAbbr} ${gameCtx}`,
            badgeText: statTag,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 90);
        }

        // 1. Explosión Anotadora
        if (cfg.scoringMilestoneEnabled && pts >= cfg.scoringThreshold) {
          pushNotif({
            id: `pts:${p.id}:${g.eventId}`,
            category: "scoring",
            severity: pts >= cfg.scoringThreshold + 10 ? "epic" : "high",
            title: `${p.name} firma ${pts} puntos`,
            detail: `${fgm}/${fga} TC · ${fg3m}/${g.fg3a} T3 · ${Number(g.tsPct || 0).toFixed(1)}% TS · ${teamAbbr} ${gameCtx}`,
            badgeText: `${pts} PTS`,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 84 + Math.min(15, pts - cfg.scoringThreshold));
        }

        // 2B. Nuevo Récord Personal de Carrera (Career High histórico verificado — unificado con 03A)
        const brokenChCats = new Set();
        if (cfg.careerHighEnabled) {
          const chBase = getPlayerPriorCareerBaseline(p.id, chrono, idx);
          const brokenCh = evaluateBrokenCareerHighs(g, chBase, cfg);
          for (const b of brokenCh) brokenChCats.add(b.label);
          if (brokenCh.length > 0) {
            const primary = brokenCh[0];
            const summaryText = brokenCh
              .map((b) => `${b.val} ${b.label} (antes: ${b.prev})`)
              .join(" · ");
            pushNotif({
              id: `ch:${p.id}:${g.eventId}`,
              category: "record",
              severity: "epic",
              title: `Nuevo Career High de ${p.name}`,
              detail: `${summaryText} · ${pts}P/${reb}R/${ast}A · ${teamAbbr} ${gameCtx}`,
              badgeText: `Career High ${primary.val} ${primary.label}`,
              date: dateIso,
              entityType: "player",
              entityId: p.id,
              entityName: p.name,
              teamAbbr,
              eventId: g.eventId,
              opponentAbbr: g.opponentAbbr,
            }, 96);
          }
        }

        // 2. Máximo de Temporada Multi-Estadística (excluyendo categorías ya cubiertas por Career High)
        if (cfg.seasonHighPtsEnabled && idx + 1 >= seasonHighMinGamesReq) {
          const brokenSh = [];
          if (!brokenChCats.has("PTS") && pts >= cfg.seasonHighMinPts && pts > priorMaxPts) {
            brokenSh.push({ label: "PTS", val: pts, prev: priorMaxPts });
          }
          if (!brokenChCats.has("REB") && reb >= cfg.seasonHighMinReb && reb > priorMaxReb) {
            brokenSh.push({ label: "REB", val: reb, prev: priorMaxReb });
          }
          if (!brokenChCats.has("AST") && ast >= cfg.seasonHighMinAst && ast > priorMaxAst) {
            brokenSh.push({ label: "AST", val: ast, prev: priorMaxAst });
          }
          if (!brokenChCats.has("3PM") && fg3m >= cfg.seasonHighMin3pm && fg3m > priorMax3pm) {
            brokenSh.push({ label: "3PM", val: fg3m, prev: priorMax3pm });
          }
          if (!brokenChCats.has("ROB") && stl >= cfg.seasonHighMinStlBlk && stl > priorMaxStl) {
            brokenSh.push({ label: "ROB", val: stl, prev: priorMaxStl });
          }
          if (!brokenChCats.has("TAP") && blk >= cfg.seasonHighMinStlBlk && blk > priorMaxBlk) {
            brokenSh.push({ label: "TAP", val: blk, prev: priorMaxBlk });
          }
          if (brokenSh.length > 0) {
            const primary = brokenSh[0];
            const summaryText = brokenSh
              .map((b) => `${b.val} ${b.label} (antes: ${b.prev})`)
              .join(" · ");
            pushNotif({
              id: `shpts:${p.id}:${g.eventId}`,
              category: "record",
              severity: (primary.label === "PTS" && pts >= 45) || brokenSh.length >= 2 ? "epic" : "high",
              title: `Máximo de temporada de ${p.name}`,
              detail: `${summaryText} en 2026-27 · ${pts}P/${reb}R/${ast}A · ${teamAbbr} ${gameCtx}`,
              badgeText: `Máx. Temp. ${primary.val} ${primary.label}`,
              date: dateIso,
              entityType: "player",
              entityId: p.id,
              entityName: p.name,
              teamAbbr,
              eventId: g.eventId,
              opponentAbbr: g.opponentAbbr,
            }, 76);
          }
        }

        // 3. Lluvia de Triples
        if (cfg.threePointExplosionEnabled && fg3m >= cfg.threePointThreshold) {
          pushNotif({
            id: `3pm:${p.id}:${g.eventId}`,
            category: "scoring",
            severity: fg3m >= cfg.threePointThreshold + 2 ? "epic" : "high",
            title: `Lluvia de ${fg3m} triples de ${p.name}`,
            detail: `${fg3m}/${g.fg3a} desde el perímetro y ${pts} PTS · ${teamAbbr} ${gameCtx}`,
            badgeText: `${fg3m} Triples`,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 80);
        }

        // 4. Festival de Asistencias
        if (cfg.assistExplosionEnabled && ast >= cfg.assistExplosionThreshold) {
          pushNotif({
            id: `ast:${p.id}:${g.eventId}`,
            category: "scoring",
            severity: ast >= cfg.assistExplosionThreshold + 4 ? "epic" : "high",
            title: `Festival de ${ast} asistencias de ${p.name}`,
            detail: `${pts} PTS · ${ast} AST · ${tov} PER · ${teamAbbr} ${gameCtx}`,
            badgeText: `${ast} AST`,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 74);
        }

        // 5. Dominio en el Rebote Total
        if (cfg.reboundExplosionEnabled && reb >= cfg.reboundExplosionThreshold) {
          pushNotif({
            id: `reb:${p.id}:${g.eventId}`,
            category: "scoring",
            severity: reb >= cfg.reboundExplosionThreshold + 4 ? "epic" : "high",
            title: `Dominio en el rebote de ${p.name}: ${reb} REB`,
            detail: `${oreb} ofensivos + ${Number(g.dreb || Math.max(0, reb - oreb))} defensivos · ${pts} PTS · ${teamAbbr} ${gameCtx}`,
            badgeText: `${reb} REB`,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 73);
        }

        // 6. Rey del Rebote Ofensivo
        if (cfg.orebExplosionEnabled && oreb >= cfg.orebExplosionThreshold) {
          pushNotif({
            id: `oreb:${p.id}:${g.eventId}`,
            category: "scoring",
            severity: oreb >= cfg.orebExplosionThreshold + 3 ? "epic" : "high",
            title: `Recital en rebote ofensivo de ${p.name}`,
            detail: `${oreb} rebotes ofensivos (${reb} REB totales) y ${pts} PTS · ${teamAbbr} ${gameCtx}`,
            badgeText: `${oreb} OREB`,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 66);
        }

        // 10. Francotirador Letal (% TC)
        if (
          cfg.efficiencySniperEnabled &&
          pts >= cfg.efficiencyMinPts &&
          fga >= 8 &&
          fgPct >= cfg.efficiencyMinFgPct
        ) {
          pushNotif({
            id: `eff:${p.id}:${g.eventId}`,
            category: "scoring",
            severity: fgPct >= 85 && pts >= 30 ? "epic" : "high",
            title: `Puntería quirúrgica de ${p.name} (${fgPct.toFixed(1)}% TC)`,
            detail: `${pts} PTS con ${fgm}/${fga} en tiros de campo · ${teamAbbr} ${gameCtx}`,
            badgeText: `${fgm}/${fga} (${fgPct.toFixed(0)}%)`,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 71);
        }

        // 11. Dirección Impecable (0 Pérdidas)
        if (
          cfg.cleanPlaymakerEnabled &&
          tov === 0 &&
          ast >= cfg.cleanPlaymakerMinAst &&
          pts >= cfg.cleanPlaymakerMinPts
        ) {
          pushNotif({
            id: `clean:${p.id}:${g.eventId}`,
            category: "scoring",
            severity: ast >= 12 ? "epic" : "high",
            title: `Dirección perfecta de ${p.name}: ${ast} AST y 0 pérdidas`,
            detail: `${pts} PTS y ${ast} asistencias sin entregar ni un balón · ${teamAbbr} ${gameCtx}`,
            badgeText: `${ast} AST · 0 PER`,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 70);
        }

        // 12. Muros Defensivos (baremos configurables: BLK, STL y Combo STL+BLK)
        const hitBlkWall = blk >= cfg.defenseMinBlk;
        const hitStlWall = stl >= cfg.defenseMinStl;
        const hitComboWall = stl >= cfg.defenseComboMinEach && blk >= cfg.defenseComboMinEach;
        if (cfg.defenseMilestoneEnabled && (hitBlkWall || hitStlWall || hitComboWall)) {
          const stocks = stl + blk;
          pushNotif({
            id: `def:${p.id}:${g.eventId}`,
            category: "defense",
            severity: stocks >= 8 || blk >= 6 || stl >= 6 ? "epic" : "high",
            title: `Muro defensivo de ${p.name}`,
            detail: `${stl} robos y ${blk} tapones (${stocks} stocks) · ${pts} PTS · ${teamAbbr} ${gameCtx}`,
            badgeText: hitBlkWall && !hitStlWall ? `${blk} TAP` : hitStlWall && !hitBlkWall ? `${stl} ROB` : `${stl}R + ${blk}T`,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 78);
        }

        // 13. Valoración MVP de la Noche (Game Score)
        if (cfg.gameScoreMilestoneEnabled && gmSc >= cfg.gameScoreThreshold) {
          pushNotif({
            id: `gmsc:${p.id}:${g.eventId}`,
            category: "scoring",
            severity: gmSc >= cfg.gameScoreThreshold + 8 ? "epic" : "high",
            title: `Noche de MVP de ${p.name} (${gmSc.toFixed(1)} GmSc)`,
            detail: `${pts} PTS · ${reb} REB · ${ast} AST · ${stl} ROB · ${blk} TAP · ${teamAbbr} ${gameCtx}`,
            badgeText: `${gmSc.toFixed(1)} GmSc`,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 82);
        }

        // 14. Impacto Extremo en Pista (+/-)
        if (cfg.plusMinusMilestoneEnabled && pm >= cfg.plusMinusThreshold) {
          pushNotif({
            id: `pm:${p.id}:${g.eventId}`,
            category: "defense",
            severity: pm >= cfg.plusMinusThreshold + 10 ? "epic" : "high",
            title: `Impacto brutal en pista de ${p.name}: +${pm}`,
            detail: `Balance de +${pm} con él en cancha (${pts} PTS, ${reb} REB, ${ast} AST) · ${teamAbbr} ${gameCtx}`,
            badgeText: `+${pm} (+/-)`,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 64);
        }

        // 20-26. Barreras Acumuladas de Temporada (PTS, 3PM, REB, OREB, AST, STL, BLK)
        const cumulativeChecks = [
          {
            enabled: cfg.cumPointsEnabled,
            step: cfg.seasonPointsStep,
            prev: prevCumPts,
            curr: cumPts,
            key: "cumpts",
            noun: "puntos",
            unit: "PTS",
            epicFloor: 1500,
            priority: 69,
          },
          {
            enabled: cfg.cum3pmEnabled,
            step: cfg.season3pmStep,
            prev: prevCum3pm,
            curr: cum3pm,
            key: "cum3p",
            noun: "triples",
            unit: "3PM",
            epicFloor: 200,
            priority: 63,
          },
          {
            enabled: cfg.cumRebEnabled,
            step: cfg.seasonRebStep,
            prev: prevCumReb,
            curr: cumReb,
            key: "cumreb",
            noun: "rebotes totales",
            unit: "REB",
            epicFloor: 600,
            priority: 62,
          },
          {
            enabled: cfg.cumOrebEnabled,
            step: cfg.seasonOrebStep,
            prev: prevCumOreb,
            curr: cumOreb,
            key: "cumoreb",
            noun: "rebotes ofensivos",
            unit: "OREB",
            epicFloor: 150,
            priority: 60,
          },
          {
            enabled: cfg.cumAstEnabled,
            step: cfg.seasonAstStep,
            prev: prevCumAst,
            curr: cumAst,
            key: "cumast",
            noun: "asistencias",
            unit: "AST",
            epicFloor: 450,
            priority: 63,
          },
          {
            enabled: cfg.cumStlEnabled,
            step: cfg.seasonStlStep,
            prev: prevCumStl,
            curr: cumStl,
            key: "cumstl",
            noun: "robos de balón",
            unit: "STL",
            epicFloor: 90,
            priority: 60,
          },
          {
            enabled: cfg.cumBlkEnabled,
            step: cfg.seasonBlkStep,
            prev: prevCumBlk,
            curr: cumBlk,
            key: "cumblk",
            noun: "tapones",
            unit: "BLK",
            epicFloor: 90,
            priority: 60,
          },
        ];

        for (const ck of cumulativeChecks) {
          if (!ck.enabled || ck.step <= 0) continue;
          const prevB = Math.floor(ck.prev / ck.step);
          const nextB = Math.floor(ck.curr / ck.step);
          if (nextB > prevB && nextB >= 1) {
            const barrier = nextB * ck.step;
            pushNotif({
              id: `${ck.key}:${p.id}:${barrier}`,
              category: "cumulative",
              severity: barrier >= ck.epicFloor ? "epic" : "high",
              title: `${p.name} supera los ${fmtNum(barrier)} ${ck.unit} en 2026-27`,
              detail: `Alcanza ${fmtNum(ck.curr)} ${ck.noun} acumulados en ${idx + 1} partidos (${teamAbbr}).`,
              badgeText: `${fmtNum(barrier)} ${ck.unit}`,
              date: dateIso,
              entityType: "player",
              entityId: p.id,
              entityName: p.name,
              teamAbbr,
              eventId: g.eventId,
              opponentAbbr: g.opponentAbbr,
            }, ck.priority);
          }
        }
      }

      if (pts > priorMaxPts) priorMaxPts = pts;
      if (reb > priorMaxReb) priorMaxReb = reb;
      if (ast > priorMaxAst) priorMaxAst = ast;
      if (fg3m > priorMax3pm) priorMax3pm = fg3m;
      if (stl > priorMaxStl) priorMaxStl = stl;
      if (blk > priorMaxBlk) priorMaxBlk = blk;
    }

    // 28. Hitos Inminentes ("A las puertas" en todas las estadísticas habilitadas)
    const passesPlayerImminentTeamFilter =
      !cfg.imminentOnlyTeamsPlayedThatNight ||
      teamsPlayedOnLatestDate.has(p.teamAbbr);
    if (cfg.imminentMilestonesEnabled && latestDate && passesPlayerImminentTeamFilter) {
      const imminentChecks = [
        { enabled: cfg.cumPointsEnabled, curr: cumPts, step: cfg.seasonPointsStep, within: cfg.imminentPtsWithin, minBase: 100, unit: "PTS", noun: "puntos", key: "immpts" },
        { enabled: cfg.cum3pmEnabled, curr: cum3pm, step: cfg.season3pmStep, within: cfg.imminentOtherWithin, minBase: 25, unit: "3PM", noun: "triples", key: "imm3p" },
        { enabled: cfg.cumRebEnabled, curr: cumReb, step: cfg.seasonRebStep, within: cfg.imminentOtherWithin * 2, minBase: 60, unit: "REB", noun: "rebotes", key: "immreb" },
        { enabled: cfg.cumOrebEnabled, curr: cumOreb, step: cfg.seasonOrebStep, within: cfg.imminentOtherWithin, minBase: 20, unit: "OREB", noun: "rebotes ofensivos", key: "immoreb" },
        { enabled: cfg.cumAstEnabled, curr: cumAst, step: cfg.seasonAstStep, within: cfg.imminentOtherWithin * 2, minBase: 50, unit: "AST", noun: "asistencias", key: "immast" },
        { enabled: cfg.cumStlEnabled, curr: cumStl, step: cfg.seasonStlStep, within: Math.max(1, Math.round(cfg.imminentOtherWithin * 0.5)), minBase: 12, unit: "STL", noun: "robos", key: "immstl" },
        { enabled: cfg.cumBlkEnabled, curr: cumBlk, step: cfg.seasonBlkStep, within: Math.max(1, Math.round(cfg.imminentOtherWithin * 0.5)), minBase: 12, unit: "BLK", noun: "tapones", key: "immblk" },
      ];
      for (const ic of imminentChecks) {
        if (!ic.enabled || ic.curr < ic.minBase) continue;
        const nextBarrier = (Math.floor(ic.curr / ic.step) + 1) * ic.step;
        const remaining = nextBarrier - ic.curr;
        if (remaining > 0 && remaining <= ic.within) {
          pushNotif({
            id: `${ic.key}:${p.id}:${nextBarrier}`,
            category: "imminent",
            severity: "info",
            title: `Hito inminente: ${p.name} a ${remaining} ${ic.unit} de ${fmtNum(nextBarrier)}`,
            detail: `Acumula ${fmtNum(ic.curr)} ${ic.noun} en 2026-27 (${p.teamAbbr}); puede cruzar la barrera en su próximo encuentro.`,
            badgeText: `-${remaining} ${ic.unit}`,
            date: latestDate,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr: p.teamAbbr,
            isImminent: true,
          }, 42);
        }
      }
    }

    // 29. Rachas Individuales Activas / Rotas (100% unificado con Rachas Automáticas + filtro opcional de campana)
    if (cfg.streakMilestoneEnabled && unifiedPlayerStreakRules.length > 0) {
      const latestG = gamesDesc[0];
      const latestGDate = String(latestG.date || "").slice(0, 10);
      if (activeDatesSet.has(latestGDate)) {
        const streakGamesDesc = resolveStreakGamesDesc(p.id, gamesDesc, crossSeasonGamesMap, latestGDate);
        const {
          active: activeCand,
          otherActive,
          broken: brokenCand,
          otherBroken,
        } = evaluatePlayerStreakCandidates(
          streakGamesDesc,
          unifiedPlayerStreakRules,
          {
            streakBrokenEnabled: cfg.streakBrokenEnabled !== false,
            allowBothActiveAndBroken: cfg.streakAllowBothActiveAndBroken !== false,
            includeDetails: true,
          }
        );
        if (activeCand) {
          const milestoneBoost =
            activeCand.metricId === "tripleDouble" ? 4 : activeCand.metricId === "doubleDouble" ? 2 : 0;
          const activeTeamAbbr = latestG.teamAbbr || p.teamAbbr;
          const extraActiveItems = buildPlayerExtraStreakSubItems(
            p.id,
            activeTeamAbbr,
            otherActive,
            "active",
            latestG.eventId,
            latestG.opponentAbbr
          );
          pushNotif({
            id: `stk:${p.id}:${activeCand.ruleId}:${activeCand.run}`,
            category: "streak",
            severity: activeCand.run >= activeCand.requiredGames + 4 ? "epic" : "high",
            title: `Racha vigente de ${p.name}: ${activeCand.run} partidos seguidos`,
            detail: `Encadena ${activeCand.run} encuentros consecutivos logrando ${activeCand.label} (${activeTeamAbbr}).`,
            badgeText: `Racha ${activeCand.run} PJ`,
            date: latestGDate,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr: activeTeamAbbr,
            eventId: latestG.eventId,
            ...(extraActiveItems.length > 0
              ? { mergedCount: 1 + extraActiveItems.length, mergedItems: extraActiveItems }
              : {}),
          }, 79 + milestoneBoost + Math.min(10, activeCand.run - activeCand.requiredGames));
        }
        if (brokenCand) {
          const avgSuffix =
            !brokenCand.isBinary && brokenCand.avgDuringStreak !== null && brokenCand.unit
              ? ` (promediaba ${brokenCand.avgDuringStreak} ${brokenCand.unit} en la serie)`
              : "";
          const brokenTeamAbbr = latestG.teamAbbr || p.teamAbbr;
          const extraBrokenItems = buildPlayerExtraStreakSubItems(
            p.id,
            brokenTeamAbbr,
            otherBroken,
            "broken",
            latestG.eventId,
            latestG.opponentAbbr
          );
          pushNotif({
            id: `stkbrk:${p.id}:${brokenCand.ruleId}:${latestG.eventId}`,
            category: "streak",
            severity: resolveBrokenStreakSeverity(brokenCand.run, brokenCand.requiredGames),
            title: `Fin de racha de ${p.name} (${brokenCand.run} PJ)`,
            detail: `Se corta su serie de ${brokenCand.run} partidos consecutivos con ${brokenCand.label} ante ${latestG.opponentAbbr}${avgSuffix}.`,
            badgeText: `Fin ${brokenCand.run} PJ`,
            date: latestGDate,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr: brokenTeamAbbr,
            eventId: latestG.eventId,
            ...(extraBrokenItems.length > 0
              ? { mergedCount: 1 + extraBrokenItems.length, mergedItems: extraBrokenItems }
              : {}),
          }, 58 + Math.min(24, brokenCand.run - brokenCand.requiredGames));
        }
      }
    }
  }

  for (const tm of teams) {
    const rawTGames = tm.games || [];
    if (rawTGames.length === 0) continue;
    const tGamesDesc = [...rawTGames].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    const tLatest = tGamesDesc[0];
    const tLatestDate = String(tLatest.date || "").slice(0, 10);
    const totalWins = tGamesDesc.filter((g) => g.result === "W").length;

    // 15. Paliza o Exhibición Colectiva de Equipo
    if (cfg.teamBlowoutEnabled) {
      for (const tg of tGamesDesc) {
        const tgDate = String(tg.date || "").slice(0, 10);
        if (!activeDatesSet.has(tgDate)) continue;
        const margin = Number(tg.differential || 0);
        const ptsFor = Number(tg.pointsFor || 0);
        if (tg.result === "W" && (margin >= cfg.teamMarginThreshold || ptsFor >= cfg.teamPointsThreshold)) {
          const isPtsHit = ptsFor >= cfg.teamPointsThreshold;
          const isMarginHit = margin >= cfg.teamMarginThreshold;
          pushNotif({
            id: `tblow:${tm.id}:${tg.eventId}`,
            category: "team",
            severity: margin >= cfg.teamMarginThreshold + 10 || ptsFor >= cfg.teamPointsThreshold + 10 ? "epic" : "high",
            title: isMarginHit
              ? `Exhibición colectiva de ${tm.name}: +${margin} PTS`
              : `Festival ofensivo de ${tm.name}: ${ptsFor} PTS`,
            detail: `Victoria ${tg.pointsFor}-${tg.pointsAgainst} ${tg.isHome ? "vs" : "@"} ${tg.opponentAbbr}${isPtsHit ? ` (${ptsFor} PTS anotados)` : ""}.`,
            badgeText: isMarginHit ? `+${margin} DIF` : `${ptsFor} PTS`,
            date: tgDate,
            entityType: "team",
            entityId: tm.id,
            entityName: tm.name,
            teamAbbr: tm.abbreviation,
            eventId: tg.eventId,
            opponentAbbr: tg.opponentAbbr,
          }, 72);
        }
      }
    }

    // 30. Racha de Victorias / Derrotas Consecutivas (Equipos — sincronizado con Rachas Automáticas)
    if (cfg.teamWinStreakEnabled && activeDatesSet.has(tLatestDate)) {
      const teamExtra = evaluateTeamExtraActiveStreaks(tGamesDesc, unifiedTeamExtraStreakRules, tm);
      let emittedTeamPrimaryStreak = false;
      if (unifiedTeamStreakCfg.winEnabled) {
        let winRun = 0;
        for (const gItem of tGamesDesc) {
          if (gItem.result === "W") winRun++;
          else break;
        }
        if (winRun >= unifiedTeamStreakCfg.winRequiredGames) {
          emittedTeamPrimaryStreak = true;
          pushNotif({
            id: `tstreak:${tm.id}:${winRun}`,
            category: "streak",
            severity: winRun >= unifiedTeamStreakCfg.winRequiredGames + 2 ? "epic" : "high",
            title: `Racha activa: ${tm.name} suma ${winRun} victorias seguidas`,
            detail: `Balance general de ${tm.record} tras imponerse ${tLatest.pointsFor}-${tLatest.pointsAgainst} ${tLatest.isHome ? "vs" : "@"} ${tLatest.opponentAbbr}.`,
            badgeText: `${winRun}V seguidas`,
            date: tLatestDate,
            entityType: "team",
            entityId: tm.id,
            entityName: tm.name,
            teamAbbr: tm.abbreviation,
            eventId: tLatest.eventId,
            opponentAbbr: tLatest.opponentAbbr,
            ...(teamExtra.subItems.length > 0
              ? { mergedCount: 1 + teamExtra.subItems.length, mergedItems: teamExtra.subItems }
              : {}),
          }, 88 + Math.min(10, winRun));
        } else if (tLatest.result === "L" && cfg.streakBrokenEnabled !== false) {
          let brokenTeamRun = 0;
          for (const gItem of tGamesDesc.slice(1)) {
            if (gItem.result === "W") brokenTeamRun++;
            else break;
          }
          if (brokenTeamRun >= unifiedTeamStreakCfg.winRequiredGames) {
            emittedTeamPrimaryStreak = true;
            pushNotif({
              id: `tstreakbrk:${tm.id}:${tLatest.eventId}`,
              category: "streak",
              severity: brokenTeamRun >= unifiedTeamStreakCfg.winRequiredGames + 3 ? "epic" : "high",
              title: `Se corta la racha de ${tm.name} (${brokenTeamRun}V seguidas)`,
              detail: `Cayó ${tLatest.pointsFor}-${tLatest.pointsAgainst} ${tLatest.isHome ? "vs" : "@"} ${tLatest.opponentAbbr} tras ${brokenTeamRun} triunfos consecutivos.`,
              badgeText: `Fin ${brokenTeamRun}V`,
              date: tLatestDate,
              entityType: "team",
              entityId: tm.id,
              entityName: tm.name,
              teamAbbr: tm.abbreviation,
              eventId: tLatest.eventId,
              opponentAbbr: tLatest.opponentAbbr,
              ...(teamExtra.subItems.length > 0
                ? { mergedCount: 1 + teamExtra.subItems.length, mergedItems: teamExtra.subItems }
                : {}),
            }, 84 + Math.min(10, brokenTeamRun));
          }
        }
      }
      if (unifiedTeamStreakCfg.lossEnabled) {
        let lossRun = 0;
        for (const gItem of tGamesDesc) {
          if (gItem.result === "L") lossRun++;
          else break;
        }
        if (lossRun >= unifiedTeamStreakCfg.lossRequiredGames) {
          const attachExtras = !emittedTeamPrimaryStreak && teamExtra.subItems.length > 0;
          emittedTeamPrimaryStreak = true;
          pushNotif({
            id: `tlossstreak:${tm.id}:${lossRun}`,
            category: "streak",
            severity: lossRun >= unifiedTeamStreakCfg.lossRequiredGames + 3 ? "high" : "info",
            title: `Mala racha: ${tm.name} acumula ${lossRun} derrotas seguidas`,
            detail: `Balance general de ${tm.record} tras caer ${tLatest.pointsFor}-${tLatest.pointsAgainst} ${tLatest.isHome ? "vs" : "@"} ${tLatest.opponentAbbr}.`,
            badgeText: `${lossRun}D seguidas`,
            date: tLatestDate,
            entityType: "team",
            entityId: tm.id,
            entityName: tm.name,
            teamAbbr: tm.abbreviation,
            eventId: tLatest.eventId,
            opponentAbbr: tLatest.opponentAbbr,
            ...(attachExtras
              ? { mergedCount: 1 + teamExtra.subItems.length, mergedItems: teamExtra.subItems }
              : {}),
          }, 58 + Math.min(8, lossRun));
        }
      }
      if (!emittedTeamPrimaryStreak && teamExtra.hits.length > 0) {
        const topTeamStat = teamExtra.hits[0];
        if (topTeamStat.run >= Math.max(8, topTeamStat.requiredGames + 3)) {
          const restTeamSubs = teamExtra.subItems.slice(1);
          pushNotif({
            id: `tstatstk:${tm.id}:${topTeamStat.ruleId}:${topTeamStat.run}`,
            category: "streak",
            severity: topTeamStat.run >= topTeamStat.requiredGames + 5 ? "epic" : "high",
            title: `Racha colectiva de ${tm.name}: ${topTeamStat.run} partidos seguidos`,
            detail: `Encadena ${topTeamStat.run} encuentros consecutivos logrando ${topTeamStat.label} (${tm.record}).`,
            badgeText: `Racha ${topTeamStat.run} PJ`,
            date: tLatestDate,
            entityType: "team",
            entityId: tm.id,
            entityName: tm.name,
            teamAbbr: tm.abbreviation,
            eventId: tLatest.eventId,
            opponentAbbr: tLatest.opponentAbbr,
            ...(restTeamSubs.length > 0
              ? { mergedCount: 1 + restTeamSubs.length, mergedItems: restTeamSubs }
              : {}),
          }, 80 + Math.min(8, topTeamStat.run - topTeamStat.requiredGames));
        }
      }
    }

    // 27. Barrera Acumulada: Victorias de Equipo en Temporada (10, 20, 30...)
    if (cfg.teamSeasonWinsMilestoneEnabled && cfg.teamSeasonWinsStep > 0) {
      const tChrono = [...tGamesDesc].reverse();
      let cumW = 0;
      for (const tg of tChrono) {
        const prevW = cumW;
        if (tg.result === "W") cumW++;
        const tgDate = String(tg.date || "").slice(0, 10);
        if (!activeDatesSet.has(tgDate) || tg.result !== "W") continue;
        const prevWB = Math.floor(prevW / cfg.teamSeasonWinsStep);
        const nextWB = Math.floor(cumW / cfg.teamSeasonWinsStep);
        if (nextWB > prevWB && nextWB >= 1) {
          const winsBarrier = nextWB * cfg.teamSeasonWinsStep;
          pushNotif({
            id: `twins:${tm.id}:${winsBarrier}`,
            category: "cumulative",
            severity: winsBarrier >= 40 ? "epic" : "high",
            title: `${tm.name} alcanza ${winsBarrier} victorias en 2026-27`,
            detail: `Suma ${cumW} triunfos acumulados en la temporada (${tm.record}) tras vencer ${tg.pointsFor}-${tg.pointsAgainst} a ${tg.opponentAbbr}.`,
            badgeText: `${winsBarrier}V temp.`,
            date: tgDate,
            entityType: "team",
            entityId: tm.id,
            entityName: tm.name,
            teamAbbr: tm.abbreviation,
            eventId: tg.eventId,
          }, 61);
        }
      }
    }

    // Hito Inminente de Victorias de Temporada
    const passesTeamImminentFilter =
      !cfg.imminentOnlyTeamsPlayedThatNight ||
      teamsPlayedOnLatestDate.has(tm.abbreviation);
    if (
      cfg.imminentMilestonesEnabled &&
      cfg.teamSeasonWinsMilestoneEnabled &&
      cfg.teamSeasonWinsStep > 0 &&
      latestDate &&
      passesTeamImminentFilter
    ) {
      const nextWinBarrier = (Math.floor(totalWins / cfg.teamSeasonWinsStep) + 1) * cfg.teamSeasonWinsStep;
      if (totalWins >= Math.max(4, cfg.teamSeasonWinsStep - 2) && nextWinBarrier - totalWins === 1) {
        pushNotif({
          id: `immtwins:${tm.id}:${nextWinBarrier}`,
          category: "imminent",
          severity: "info",
          title: `Hito colectivo inminente: ${tm.name} a 1 triunfo de ${nextWinBarrier}V`,
          detail: `Con ${tm.record}, los ${tm.shortName} están a una victoria de sumar ${nextWinBarrier} triunfos en 2026-27.`,
          badgeText: `A 1V de ${nextWinBarrier}`,
          date: latestDate,
          entityType: "team",
          entityId: tm.id,
          entityName: tm.name,
          teamAbbr: tm.abbreviation,
          isImminent: true,
        }, 40);
      }
    }
  }

  // Grupo 3: Clutch & Buzzer Beaters (16. Buzzer Beater, 17. Empate OT, 18. Game Winner, 19. Canasta Lejana)
  if (
    cfg.heroicBuzzerEnabled ||
    cfg.heroicOtTieEnabled ||
    cfg.heroicGameWinnerEnabled ||
    cfg.heroicLongRangeEnabled
  ) {
    try {
      const heroicResp = await getLeagueHeroicShots("2027", false);
      const heroicItems = Array.isArray(heroicResp?.items) ? heroicResp.items : [];
      for (const hc of heroicItems) {
        const hcDate = String(hc.date || "").slice(0, 10);
        if (!activeDatesSet.has(hcDate)) continue;
        const shotType = String(hc.shotType || "");
        const clockSec = Number.isFinite(Number(hc.clockSeconds)) ? Number(hc.clockSeconds) : parseClockSec(hc.clock);
        const distFt = Number(hc.shotDistance ?? hc.shotDistanceFt ?? 0);
        const actionEs = translateHeroicShotActionCompactEs(String(hc.description || ""));
        const heroicPlayerName =
          s27?.playersById?.get(String(hc.playerId || ""))?.name || hc.playerName;

        if (shotType === "buzzer_beater" && cfg.heroicBuzzerEnabled) {
          pushNotif({
            id: `heroic:bb:${hc.id}`,
            category: "heroic",
            severity: "epic",
            title: `Buzzer Beater (0.0s) de ${heroicPlayerName}`,
            detail: `${hc.teamAbbr} ${hc.finalScoreTeam}-${hc.finalScoreOpp} vs ${hc.opponentAbbr} (${hc.periodLabel}): ${actionEs}`,
            badgeText: "⚡ Buzzer Beater",
            date: hcDate,
            entityType: "player",
            entityId: hc.playerId || hc.teamId,
            entityName: heroicPlayerName,
            teamAbbr: hc.teamAbbr,
            eventId: hc.gameId,
            opponentAbbr: hc.opponentAbbr,
          }, 98);
        } else if (shotType === "ot_tie_buzzer" && cfg.heroicOtTieEnabled) {
          pushNotif({
            id: `heroic:ot:${hc.id}`,
            category: "heroic",
            severity: "epic",
            title: `Empate sobre la bocina de ${heroicPlayerName}`,
            detail: `${hc.teamAbbr} ${hc.finalScoreTeam}-${hc.finalScoreOpp} vs ${hc.opponentAbbr} (${hc.periodLabel}): ${actionEs}`,
            badgeText: "⏱️ Empate OT",
            date: hcDate,
            entityType: "player",
            entityId: hc.playerId || hc.teamId,
            entityName: heroicPlayerName,
            teamAbbr: hc.teamAbbr,
            eventId: hc.gameId,
            opponentAbbr: hc.opponentAbbr,
          }, 95);
        } else if (
          shotType === "game_winner" &&
          cfg.heroicGameWinnerEnabled &&
          clockSec <= cfg.heroicGameWinnerMaxSec
        ) {
          pushNotif({
            id: `heroic:gw:${hc.id}`,
            category: "heroic",
            severity: "epic",
            title: `Game Winner (${hc.clock}) de ${heroicPlayerName}`,
            detail: `${hc.teamAbbr} ${hc.finalScoreTeam}-${hc.finalScoreOpp} vs ${hc.opponentAbbr} (${hc.periodLabel}): ${actionEs}`,
            badgeText: `🎯 GW ${hc.clock}`,
            date: hcDate,
            entityType: "player",
            entityId: hc.playerId || hc.teamId,
            entityName: heroicPlayerName,
            teamAbbr: hc.teamAbbr,
            eventId: hc.gameId,
            opponentAbbr: hc.opponentAbbr,
          }, 94);
        }

        if (cfg.heroicLongRangeEnabled && distFt >= cfg.heroicLongRangeMinFt) {
          pushNotif({
            id: `heroic:dist:${hc.id}`,
            category: "heroic",
            severity: "epic",
            title: `Lanzamiento heroico desde ${distFt.toFixed(1)} ft de ${heroicPlayerName}`,
            detail: `${hc.teamAbbr} vs ${hc.opponentAbbr} (${hc.clock} · ${hc.periodLabel}): ${actionEs}`,
            badgeText: `📏 ${distFt.toFixed(0)} ft`,
            date: hcDate,
            entityType: "player",
            entityId: hc.playerId || hc.teamId,
            entityName: heroicPlayerName,
            teamAbbr: hc.teamAbbr,
            eventId: hc.gameId,
            opponentAbbr: hc.opponentAbbr,
          }, 93);
        }
      }
    } catch {
      // Non-fatal if heroic snapshot unavailable
    }
  }

  // Grupo 4: Alertas automáticas de caducidad de Trade Exceptions (TPE <30d y >=$5M)
  try {
    const contractsPayload = await buildLeagueContractsPayload({
      players,
      teams,
      forceRefresh: false,
    });
    const expiringTpes = getExpiringTradeExceptionAlerts(
      flattenLeagueTradeExceptions(contractsPayload),
      TPE_ALERT_MIN_AMOUNT,
      TPE_ALERT_MAX_DAYS
    ).slice(0, 6);
    const alertDate = latestDate || new Date().toISOString().slice(0, 10);
    for (const tpe of expiringTpes) {
      const matchedTeam = teams.find(
        (tm) => String(tm.abbreviation || "").toUpperCase() === tpe.teamAbbr.toUpperCase()
      );
      const amountM = `$${(tpe.amount / 1_000_000).toFixed(1)}M`;
      const isCritical = tpe.daysRemaining <= TPE_CRITICAL_MAX_DAYS;
      pushNotif(
        {
          id: `tpeexp:${tpe.teamAbbr}:${tpe.id}`,
          category: "imminent",
          severity: isCritical ? "epic" : "high",
          title:
            tpe.daysRemaining === 0
              ? `Caduca hoy: TPE de ${amountM} de ${tpe.teamName}`
              : `TPE por caducar (${tpe.daysRemaining}d): ${tpe.teamName} (${amountM})`,
          detail: `${tpe.originSummaryEs}. Caduca el ${formatTpeDateEs(tpe.expirationDate)} · ${
            tpe.cbaEligibility === "usable"
              ? "Utilizable en traspasos (activa Hard Cap al 1er Apron)"
              : "Bloqueada actualmente por Apron"
          }.`,
          badgeText: tpe.daysRemaining === 0 ? "TPE HOY" : `TPE ${tpe.daysRemaining}d`,
          date: alertDate,
          entityType: "team",
          entityId: matchedTeam?.id || tpe.teamAbbr,
          entityName: tpe.teamName,
          teamAbbr: tpe.teamAbbr,
          isImminent: true,
        },
        isCritical ? 86 : 74
      );
    }
  } catch {
    // Non-fatal if contracts snapshot unavailable
  }

  const noGroupSet = new Set(Array.isArray(cfg.noGroupTriggerKeys) ? cfg.noGroupTriggerKeys : []);
  const prioritySet = new Set(Array.isArray(cfg.priorityTriggerKeys) ? cfg.priorityTriggerKeys : []);
  const isPriorityNotif = (item) => {
    const key = mapNotifIdToTriggerKey(item?.id);
    return Boolean(key && prioritySet.has(key));
  };
  const isNoGroupNotif = (item) => {
    const key = mapNotifIdToTriggerKey(item?.id);
    return Boolean(key && noGroupSet.has(key));
  };

  const severityRank = { epic: 3, high: 2, info: 1 };
  notifications.sort((a, b) => {
    const dateCmp = String(b.date || "").localeCompare(String(a.date || ""));
    if (dateCmp !== 0) return dateCmp;
    const prioFlagA = isPriorityNotif(a) ? 1 : 0;
    const prioFlagB = isPriorityNotif(b) ? 1 : 0;
    if (prioFlagA !== prioFlagB) return prioFlagB - prioFlagA;
    const immA = a.isImminent ? 0 : 1;
    const immB = b.isImminent ? 0 : 1;
    if (immA !== immB) return immB - immA;
    const sevCmp = (severityRank[b.severity] || 0) - (severityRank[a.severity] || 0);
    if (sevCmp !== 0) return sevCmp;
    const prioCmp = Number(b._priority || 0) - Number(a._priority || 0);
    if (prioCmp !== 0) return prioCmp;
    return a.title.localeCompare(b.title);
  });

  // Filtro de relevancia mínima configurado en Admin
  const severityFiltered = notifications.filter((n) => {
    if (cfg.minSeverity === "epic") return n.severity === "epic";
    if (cfg.minSeverity === "high") return n.severity === "epic" || n.severity === "high";
    return true;
  });

  // Consolidación anti-ruido según prioridad configurable en Admin
  const consolidatedResult = consolidatePlayerGameAlerts(
    severityFiltered,
    {
      dedupePlayerGame: Boolean(cfg.dedupePlayerGame),
      noGroupTriggerKeys: Array.isArray(cfg.noGroupTriggerKeys) ? cfg.noGroupTriggerKeys : [],
      priorityTriggerKeys: Array.isArray(cfg.priorityTriggerKeys) ? cfg.priorityTriggerKeys : [],
      groupingPriorityOrder: sanitizeGroupingPriorityOrder(cfg.groupingPriorityOrder),
    },
    { appendExtraBadgesToDetail: true }
  );
  const consolidatedCount = consolidatedResult.collapsedCount;
  const postDedupe = consolidatedResult.alerts;

  // Exención de tope y prioridad: las métricas marcadas como Prioritarias salen primero y nunca se recortan por maxNotifications
  const exemptItems = [];
  const cappedPool = [];
  for (const item of postDedupe) {
    if (isPriorityNotif(item)) {
      exemptItems.push(item);
    } else {
      cappedPool.push(item);
    }
  }
  const remainingSlots = Math.max(0, cfg.maxNotifications - exemptItems.length);
  const selectedSet = new Set([...exemptItems, ...cappedPool.slice(0, remainingSlots)]);
  const capped = postDedupe
    .filter((item) => selectedSet.has(item))
    .map((item) => {
      const { _priority, ...rest } = item;
      return rest;
    });
  const payload = {
    enabled: true,
    generatedAt: (new Date()).toISOString(),
    latestDate,
    notifications: capped,
    summary: {
      total: capped.length,
      epicCount: capped.filter((n) => n.severity === "epic").length,
      imminentCount: capped.filter((n) => Boolean(n.isImminent)).length,
      totalBeforeCap: postDedupe.length,
      consolidatedCount,
    },
  };
  if (!isOverride) {
    milestoneNotificationsCache.value = {
      expiresAt: Date.now() + 3 * 60 * 1e3,
      configUpdatedAt: cfg.updatedAt,
      autoStreaksUpdatedAt: activeAutoStreaksNow.updatedAt,
      payload,
    };
  }
  return payload;
}

async function getMilestoneNotificationsSeasonCounts(rawConfig) {
  const baseCfg = sanitizeMilestoneNotificationsConfig(rawConfig || getMilestoneNotificationsConfig());
  const s27 = await buildSingleSeasonDataset("2026-27", false);
  const fullForPreviewCrossSeason =
    baseCfg.streakCrossSeasonEnabled !== false
      ? await getFullLeagueMemory(false).catch(() => null)
      : null;
  const previewCrossSeasonGamesMap =
    baseCfg.streakCrossSeasonEnabled !== false && fullForPreviewCrossSeason
      ? buildCrossSeasonGamesMap(fullForPreviewCrossSeason)
      : null;
  const players = [...(s27?.playersById?.values() || [])];
  const teams = [...(s27?.teamsByAbbr?.values() || [])];
  const { effectiveCfg: cfg, nbaAvgMeta } = applyNbaAvgAutoToConfig(baseCfg, players, teams);
  const maxTeamGames = Math.max(1, ...teams.map((t) => (t.games || []).length));
  const seasonHighMinGamesReq = Math.max(
    2,
    Math.ceil((maxTeamGames * (cfg.seasonHighMinGamesPct ?? 35)) / 100)
  );

  const allDatesSet = new Set();
  for (const t of teams) {
    for (const g of t.games || []) {
      const d = String(g.date || "").slice(0, 10);
      if (d) allDatesSet.add(d);
    }
  }
  const sortedDates = [...allDatesSet].sort((a, b) => b.localeCompare(a));
  const previewLatestDate = sortedDates[0] || "";
  const activeDatesSet = new Set(sortedDates.slice(0, cfg.lookbackDays));
  const previewTeamsPlayedOnLatestDate = new Set();
  if (previewLatestDate) {
    for (const t of teams) {
      if ((t.games || []).some((g) => String(g.date || "").slice(0, 10) === previewLatestDate)) {
        if (t.abbreviation) previewTeamsPlayedOnLatestDate.add(t.abbreviation);
      }
    }
  }

  const makeEmptyCounts = () => ({
    scoringMilestoneEnabled: 0,
    seasonHighPtsEnabled: 0,
    careerHighEnabled: 0,
    threePointExplosionEnabled: 0,
    assistExplosionEnabled: 0,
    reboundExplosionEnabled: 0,
    orebExplosionEnabled: 0,
    tripleDoubleEnabled: 0,
    twentyTwentyEnabled: 0,
    doubleDoubleEnabled: 0,
    efficiencySniperEnabled: 0,
    cleanPlaymakerEnabled: 0,
    defenseMilestoneEnabled: 0,
    gameScoreMilestoneEnabled: 0,
    plusMinusMilestoneEnabled: 0,
    teamBlowoutEnabled: 0,
    heroicBuzzerEnabled: 0,
    heroicOtTieEnabled: 0,
    heroicGameWinnerEnabled: 0,
    heroicLongRangeEnabled: 0,
    cumPointsEnabled: 0,
    cum3pmEnabled: 0,
    cumRebEnabled: 0,
    cumOrebEnabled: 0,
    cumAstEnabled: 0,
    cumStlEnabled: 0,
    cumBlkEnabled: 0,
    teamSeasonWinsMilestoneEnabled: 0,
    imminentMilestonesEnabled: 0,
    streakMilestoneEnabled: 0,
    teamWinStreakEnabled: 0,
  });

  const seasonCounts = makeEmptyCounts();
  const recentCounts = makeEmptyCounts();
  const seasonRawCounts = makeEmptyCounts();
  const recentRawCounts = makeEmptyCounts();
  const bellCounts = makeEmptyCounts();
  const absorbedCounts = makeEmptyCounts();

  const passesMinSeverity = (sev) => {
    if (cfg.minSeverity === "epic") return sev === "epic";
    if (cfg.minSeverity === "high") return sev === "epic" || sev === "high";
    return true;
  };

  const bump = (key, inWin, sev = "high") => {
    seasonRawCounts[key] += 1;
    if (inWin) recentRawCounts[key] += 1;
    if (passesMinSeverity(sev)) {
      seasonCounts[key] += 1;
      if (inWin) recentCounts[key] += 1;
    }
  };

  const parseClockSec = (clockStr) => {
    const clean = String(clockStr || "").trim().replace(/s$/i, "");
    const m = clean.match(/^(\d+):(\d+(?:\.\d+)?)$/);
    if (m) return Number(m[1]) * 60 + Number(m[2]);
    const n = Number(clean);
    return Number.isFinite(n) ? n : 99;
  };

  const previewAutoStreaksCfg = getAutoStreaksConfig();
  const previewPlayerStreakRules = compileUnifiedPlayerStreakRules(previewAutoStreaksCfg, cfg.streakMinGames);
  const previewTeamStreakCfg = getUnifiedTeamWinLossStreakConfig(previewAutoStreaksCfg, cfg.teamWinStreakMin);

  for (const p of players) {
    const rawGames = p.games || [];
    if (rawGames.length === 0) continue;
    const gamesDesc = [...rawGames].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    const chrono = [...gamesDesc].reverse();

    let cumPts = 0;
    let cum3pm = 0;
    let cumReb = 0;
    let cumOreb = 0;
    let cumAst = 0;
    let cumStl = 0;
    let cumBlk = 0;
    let priorMaxPts = 0;
    let priorMaxReb = 0;
    let priorMaxAst = 0;
    let priorMax3pm = 0;
    let priorMaxStl = 0;
    let priorMaxBlk = 0;

    // Track distinct streak episodes across the season per unified Rachas Automáticas rule
    const streakRuns = new Map();

    for (let idx = 0; idx < chrono.length; idx++) {
      const g = chrono[idx];
      const dateIso = String(g.date || "").slice(0, 10);
      const inWin = activeDatesSet.has(dateIso);

      const prevCumPts = cumPts;
      const prevCum3pm = cum3pm;
      const prevCumReb = cumReb;
      const prevCumOreb = cumOreb;
      const prevCumAst = cumAst;
      const prevCumStl = cumStl;
      const prevCumBlk = cumBlk;

      const pts = Number(g.points || 0);
      const reb = Number(g.rebounds || 0);
      const oreb = Number(g.oreb || 0);
      const ast = Number(g.assists || 0);
      const stl = Number(g.steals || 0);
      const blk = Number(g.blocks || 0);
      const fg3m = Number(g.fg3m || 0);
      const tov = Number(g.turnovers || 0);
      const fgPct = Number(g.fgPct || 0);
      const fga = Number(g.fga || 0);
      const gmSc = Number(g.gameScore || 0);
      const pm = Number(g.plusMinus || 0);

      cumPts += pts;
      cum3pm += fg3m;
      cumReb += reb;
      cumOreb += oreb;
      cumAst += ast;
      cumStl += stl;
      cumBlk += blk;

      if (pts >= cfg.scoringThreshold) {
        bump("scoringMilestoneEnabled", inWin, pts >= cfg.scoringThreshold + 10 ? "epic" : "high");
      }
      const brokenChCats = new Set();
      {
        const chBase = getPlayerPriorCareerBaseline(p.id, chrono, idx);
        const brokenCh = evaluateBrokenCareerHighs(g, chBase, cfg);
        for (const b of brokenCh) brokenChCats.add(b.label);
        if (brokenChCats.size > 0) bump("careerHighEnabled", inWin, "epic");
      }
      if (idx + 1 >= seasonHighMinGamesReq) {
        const chSkip = (cat) => cfg.careerHighEnabled && brokenChCats.has(cat);
        const shCats = [];
        if (!chSkip("PTS") && pts >= cfg.seasonHighMinPts && pts > priorMaxPts) shCats.push("PTS");
        if (!chSkip("REB") && reb >= cfg.seasonHighMinReb && reb > priorMaxReb) shCats.push("REB");
        if (!chSkip("AST") && ast >= cfg.seasonHighMinAst && ast > priorMaxAst) shCats.push("AST");
        if (!chSkip("3PM") && fg3m >= cfg.seasonHighMin3pm && fg3m > priorMax3pm) shCats.push("3PM");
        if (!chSkip("ROB") && stl >= cfg.seasonHighMinStlBlk && stl > priorMaxStl) shCats.push("ROB");
        if (!chSkip("TAP") && blk >= cfg.seasonHighMinStlBlk && blk > priorMaxBlk) shCats.push("TAP");
        if (shCats.length > 0) {
          const shSev = (shCats[0] === "PTS" && pts >= 45) || shCats.length >= 2 ? "epic" : "high";
          bump("seasonHighPtsEnabled", inWin, shSev);
        }
      }
      if (fg3m >= cfg.threePointThreshold) {
        bump("threePointExplosionEnabled", inWin, fg3m >= cfg.threePointThreshold + 2 ? "epic" : "high");
      }
      if (ast >= cfg.assistExplosionThreshold) {
        bump("assistExplosionEnabled", inWin, ast >= cfg.assistExplosionThreshold + 4 ? "epic" : "high");
      }
      if (reb >= cfg.reboundExplosionThreshold) {
        bump("reboundExplosionEnabled", inWin, reb >= cfg.reboundExplosionThreshold + 4 ? "epic" : "high");
      }
      if (oreb >= cfg.orebExplosionThreshold) {
        bump("orebExplosionEnabled", inWin, oreb >= cfg.orebExplosionThreshold + 3 ? "epic" : "high");
      }

      // Triple-Doble Oficial: solo PTS, REB y AST
      const tdMin = cfg.tripleDoubleMinStat;
      const isCustomTd = pts >= tdMin && reb >= tdMin && ast >= tdMin;
      if (isCustomTd) {
        bump("tripleDoubleEnabled", inWin, pts >= 35 ? "epic" : "high");
      }
      const ddCats = [pts, reb, ast, stl, blk].filter((v) => v >= 10).length;
      if (ddCats >= 2 && pts >= cfg.doubleDoubleMinPts && !(cfg.tripleDoubleEnabled && isCustomTd)) {
        bump("doubleDoubleEnabled", inWin, "info");
      }

      if (pts >= cfg.twentyTwentyPtsMin && (reb >= cfg.twentyTwentySecMin || ast >= cfg.twentyTwentySecMin)) {
        bump("twentyTwentyEnabled", inWin, "epic");
      }
      if (pts >= cfg.efficiencyMinPts && fga >= 8 && fgPct >= cfg.efficiencyMinFgPct) {
        bump("efficiencySniperEnabled", inWin, fgPct >= 85 && pts >= 30 ? "epic" : "high");
      }
      if (tov === 0 && ast >= cfg.cleanPlaymakerMinAst && pts >= cfg.cleanPlaymakerMinPts) {
        bump("cleanPlaymakerEnabled", inWin, ast >= 12 ? "epic" : "high");
      }
      if (blk >= cfg.defenseMinBlk || stl >= cfg.defenseMinStl || (stl >= cfg.defenseComboMinEach && blk >= cfg.defenseComboMinEach)) {
        const stocks = stl + blk;
        bump("defenseMilestoneEnabled", inWin, stocks >= 8 || blk >= 6 || stl >= 6 ? "epic" : "high");
      }
      if (gmSc >= cfg.gameScoreThreshold) {
        bump("gameScoreMilestoneEnabled", inWin, gmSc >= cfg.gameScoreThreshold + 8 ? "epic" : "high");
      }
      if (pm >= cfg.plusMinusThreshold) {
        bump("plusMinusMilestoneEnabled", inWin, pm >= cfg.plusMinusThreshold + 10 ? "epic" : "high");
      }

      if (cfg.seasonPointsStep > 0) {
        const prevB = Math.floor(prevCumPts / cfg.seasonPointsStep);
        const nextB = Math.floor(cumPts / cfg.seasonPointsStep);
        if (nextB > prevB && nextB >= 1) {
          bump("cumPointsEnabled", inWin, nextB * cfg.seasonPointsStep >= 1500 ? "epic" : "high");
        }
      }
      if (cfg.season3pmStep > 0) {
        const prevB = Math.floor(prevCum3pm / cfg.season3pmStep);
        const nextB = Math.floor(cum3pm / cfg.season3pmStep);
        if (nextB > prevB && nextB >= 1) {
          bump("cum3pmEnabled", inWin, nextB * cfg.season3pmStep >= 200 ? "epic" : "high");
        }
      }
      if (cfg.seasonRebStep > 0) {
        const prevB = Math.floor(prevCumReb / cfg.seasonRebStep);
        const nextB = Math.floor(cumReb / cfg.seasonRebStep);
        if (nextB > prevB && nextB >= 1) {
          bump("cumRebEnabled", inWin, nextB * cfg.seasonRebStep >= 600 ? "epic" : "high");
        }
      }
      if (cfg.seasonOrebStep > 0) {
        const prevB = Math.floor(prevCumOreb / cfg.seasonOrebStep);
        const nextB = Math.floor(cumOreb / cfg.seasonOrebStep);
        if (nextB > prevB && nextB >= 1) {
          bump("cumOrebEnabled", inWin, nextB * cfg.seasonOrebStep >= 150 ? "epic" : "high");
        }
      }
      if (cfg.seasonAstStep > 0) {
        const prevB = Math.floor(prevCumAst / cfg.seasonAstStep);
        const nextB = Math.floor(cumAst / cfg.seasonAstStep);
        if (nextB > prevB && nextB >= 1) {
          bump("cumAstEnabled", inWin, nextB * cfg.seasonAstStep >= 450 ? "epic" : "high");
        }
      }
      if (cfg.seasonStlStep > 0) {
        const prevB = Math.floor(prevCumStl / cfg.seasonStlStep);
        const nextB = Math.floor(cumStl / cfg.seasonStlStep);
        if (nextB > prevB && nextB >= 1) {
          bump("cumStlEnabled", inWin, nextB * cfg.seasonStlStep >= 90 ? "epic" : "high");
        }
      }
      if (cfg.seasonBlkStep > 0) {
        const prevB = Math.floor(prevCumBlk / cfg.seasonBlkStep);
        const nextB = Math.floor(cumBlk / cfg.seasonBlkStep);
        if (nextB > prevB && nextB >= 1) {
          bump("cumBlkEnabled", inWin, nextB * cfg.seasonBlkStep >= 90 ? "epic" : "high");
        }
      }

      // Season episodes reaching unified rule requiredGames (with optional bell floor)
      for (const sr of previewPlayerStreakRules) {
        const prevRun = streakRuns.get(sr.rule.id) || 0;
        if (sr.check(g)) {
          const nextRun = prevRun + 1;
          streakRuns.set(sr.rule.id, nextRun);
          if (nextRun === sr.requiredGames) {
            seasonRawCounts.streakMilestoneEnabled += 1;
            if (passesMinSeverity("high")) {
              seasonCounts.streakMilestoneEnabled += 1;
            }
          } else if (nextRun === sr.requiredGames + 4 && cfg.minSeverity === "epic") {
            seasonCounts.streakMilestoneEnabled += 1;
          }
        } else {
          streakRuns.set(sr.rule.id, 0);
        }
      }

      if (pts > priorMaxPts) priorMaxPts = pts;
      if (reb > priorMaxReb) priorMaxReb = reb;
      if (ast > priorMaxAst) priorMaxAst = ast;
      if (fg3m > priorMax3pm) priorMax3pm = fg3m;
      if (stl > priorMaxStl) priorMaxStl = stl;
      if (blk > priorMaxBlk) priorMaxBlk = blk;
    }

    // Recent active/broken streaks count (matches payload logic 1:1 including severity)
    if (previewPlayerStreakRules.length > 0) {
      const latestG = gamesDesc[0];
      const latestGDate = String(latestG.date || "").slice(0, 10);
      if (activeDatesSet.has(latestGDate)) {
        const streakGamesDesc = resolveStreakGamesDesc(p.id, gamesDesc, previewCrossSeasonGamesMap, latestGDate);
        const { active: activeCand, broken: brokenCand } = evaluatePlayerStreakCandidates(
          streakGamesDesc,
          previewPlayerStreakRules,
          {
            streakBrokenEnabled: cfg.streakBrokenEnabled !== false,
            allowBothActiveAndBroken: cfg.streakAllowBothActiveAndBroken !== false,
            includeDetails: false,
          }
        );
        if (activeCand) {
          const stkSev = activeCand.run >= activeCand.requiredGames + 4 ? "epic" : "high";
          recentRawCounts.streakMilestoneEnabled += 1;
          if (passesMinSeverity(stkSev)) {
            recentCounts.streakMilestoneEnabled += 1;
          }
        }
        if (brokenCand) {
          const stkSev = resolveBrokenStreakSeverity(brokenCand.run, brokenCand.requiredGames);
          recentRawCounts.streakMilestoneEnabled += 1;
          if (passesMinSeverity(stkSev)) {
            recentCounts.streakMilestoneEnabled += 1;
          }
        }
      }
    }

    // Current imminent player milestones (severity: info)
    const passesPreviewPlayerImminentTeam =
      !cfg.imminentOnlyTeamsPlayedThatNight ||
      previewTeamsPlayedOnLatestDate.has(p.teamAbbr);
    if (passesPreviewPlayerImminentTeam) {
      const immChecks = [
        { enabled: cfg.cumPointsEnabled, curr: cumPts, step: cfg.seasonPointsStep, within: cfg.imminentPtsWithin, minBase: 100 },
        { enabled: cfg.cum3pmEnabled, curr: cum3pm, step: cfg.season3pmStep, within: cfg.imminentOtherWithin, minBase: 25 },
        { enabled: cfg.cumRebEnabled, curr: cumReb, step: cfg.seasonRebStep, within: cfg.imminentOtherWithin * 2, minBase: 60 },
        { enabled: cfg.cumOrebEnabled, curr: cumOreb, step: cfg.seasonOrebStep, within: cfg.imminentOtherWithin, minBase: 20 },
        { enabled: cfg.cumAstEnabled, curr: cumAst, step: cfg.seasonAstStep, within: cfg.imminentOtherWithin * 2, minBase: 50 },
        { enabled: cfg.cumStlEnabled, curr: cumStl, step: cfg.seasonStlStep, within: Math.max(1, Math.round(cfg.imminentOtherWithin * 0.5)), minBase: 12 },
        { enabled: cfg.cumBlkEnabled, curr: cumBlk, step: cfg.seasonBlkStep, within: Math.max(1, Math.round(cfg.imminentOtherWithin * 0.5)), minBase: 12 },
      ];
      for (const ic of immChecks) {
        if (!ic.enabled || ic.curr < ic.minBase || ic.step <= 0) continue;
        const nextB = (Math.floor(ic.curr / ic.step) + 1) * ic.step;
        const rem = nextB - ic.curr;
        if (rem > 0 && rem <= ic.within) {
          bump("imminentMilestonesEnabled", true, "info");
        }
      }
    }
  }

  for (const tm of teams) {
    const rawTGames = tm.games || [];
    if (rawTGames.length === 0) continue;
    const tGamesDesc = [...rawTGames].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    const tChrono = [...tGamesDesc].reverse();
    let cumW = 0;
    let tRun = 0;
    let tLossRun = 0;

    for (const tg of tChrono) {
      const tgDate = String(tg.date || "").slice(0, 10);
      const inWin = activeDatesSet.has(tgDate);
      const margin = Number(tg.differential || 0);
      const ptsFor = Number(tg.pointsFor || 0);
      if (tg.result === "W" && (margin >= cfg.teamMarginThreshold || ptsFor >= cfg.teamPointsThreshold)) {
        const tbSev = margin >= cfg.teamMarginThreshold + 10 || ptsFor >= cfg.teamPointsThreshold + 10 ? "epic" : "high";
        bump("teamBlowoutEnabled", inWin, tbSev);
      }
      const prevW = cumW;
      if (tg.result === "W") {
        cumW += 1;
        tRun += 1;
        tLossRun = 0;
        if (previewTeamStreakCfg.winEnabled) {
          if (tRun === previewTeamStreakCfg.winRequiredGames) {
            seasonRawCounts.teamWinStreakEnabled += 1;
            if (passesMinSeverity("high")) seasonCounts.teamWinStreakEnabled += 1;
          } else if (tRun === previewTeamStreakCfg.winRequiredGames + 2 && cfg.minSeverity === "epic") {
            seasonCounts.teamWinStreakEnabled += 1;
          }
        }
        if (cfg.teamSeasonWinsStep > 0) {
          const prevWB = Math.floor(prevW / cfg.teamSeasonWinsStep);
          const nextWB = Math.floor(cumW / cfg.teamSeasonWinsStep);
          if (nextWB > prevWB && nextWB >= 1) {
            const winsBarrier = nextWB * cfg.teamSeasonWinsStep;
            bump("teamSeasonWinsMilestoneEnabled", inWin, winsBarrier >= 40 ? "epic" : "high");
          }
        }
      } else {
        tRun = 0;
        tLossRun += 1;
        if (previewTeamStreakCfg.lossEnabled) {
          if (tLossRun === previewTeamStreakCfg.lossRequiredGames) {
            seasonRawCounts.teamWinStreakEnabled += 1;
            if (passesMinSeverity("info")) seasonCounts.teamWinStreakEnabled += 1;
          } else if (tLossRun === previewTeamStreakCfg.lossRequiredGames + 3 && cfg.minSeverity === "high") {
            seasonCounts.teamWinStreakEnabled += 1;
          }
        }
      }
    }

    const tLatest = tGamesDesc[0];
    const tLatestDate = String(tLatest.date || "").slice(0, 10);
    if (activeDatesSet.has(tLatestDate)) {
      if (previewTeamStreakCfg.winEnabled) {
        let winRun = 0;
        for (const gItem of tGamesDesc) {
          if (gItem.result === "W") winRun++;
          else break;
        }
        if (winRun >= previewTeamStreakCfg.winRequiredGames) {
          const wSev = winRun >= previewTeamStreakCfg.winRequiredGames + 2 ? "epic" : "high";
          recentRawCounts.teamWinStreakEnabled += 1;
          if (passesMinSeverity(wSev)) recentCounts.teamWinStreakEnabled += 1;
        } else if (tLatest.result === "L" && cfg.streakBrokenEnabled !== false) {
          let brokenRun = 0;
          for (const gItem of tGamesDesc.slice(1)) {
            if (gItem.result === "W") brokenRun++;
            else break;
          }
          if (brokenRun >= previewTeamStreakCfg.winRequiredGames) {
            recentRawCounts.teamWinStreakEnabled += 1;
            if (passesMinSeverity("info")) recentCounts.teamWinStreakEnabled += 1;
          }
        }
      }
      if (previewTeamStreakCfg.lossEnabled) {
        let lossRun = 0;
        for (const gItem of tGamesDesc) {
          if (gItem.result === "L") lossRun++;
          else break;
        }
        if (lossRun >= previewTeamStreakCfg.lossRequiredGames) {
          const lSev = lossRun >= previewTeamStreakCfg.lossRequiredGames + 3 ? "high" : "info";
          recentRawCounts.teamWinStreakEnabled += 1;
          if (passesMinSeverity(lSev)) recentCounts.teamWinStreakEnabled += 1;
        }
      }
    }

    const passesPreviewTeamImminent =
      !cfg.imminentOnlyTeamsPlayedThatNight ||
      previewTeamsPlayedOnLatestDate.has(tm.abbreviation);
    if (cfg.teamSeasonWinsMilestoneEnabled && cfg.teamSeasonWinsStep > 0 && passesPreviewTeamImminent) {
      const nextWinB = (Math.floor(cumW / cfg.teamSeasonWinsStep) + 1) * cfg.teamSeasonWinsStep;
      if (cumW >= Math.max(4, cfg.teamSeasonWinsStep - 2) && nextWinB - cumW === 1) {
        bump("imminentMilestonesEnabled", true, "info");
      }
    }
  }

  let heroicItemsForBench = [];
  try {
    const heroicResp = await getLeagueHeroicShots("2027", false);
    const heroicItems = Array.isArray(heroicResp?.items) ? heroicResp.items : [];
    heroicItemsForBench = heroicItems;
    for (const hc of heroicItems) {
      const hcDate = String(hc.date || "").slice(0, 10);
      const inWin = activeDatesSet.has(hcDate);
      const shotType = String(hc.shotType || "");
      const clockSec = Number.isFinite(Number(hc.clockSeconds)) ? Number(hc.clockSeconds) : parseClockSec(hc.clock);
      const distFt = Number(hc.shotDistance ?? hc.shotDistanceFt ?? 0);
      if (shotType === "buzzer_beater") bump("heroicBuzzerEnabled", inWin, "epic");
      else if (shotType === "ot_tie_buzzer") bump("heroicOtTieEnabled", inWin, "epic");
      else if (shotType === "game_winner" && clockSec <= cfg.heroicGameWinnerMaxSec) {
        bump("heroicGameWinnerEnabled", inWin, "epic");
      }
      if (distFt >= cfg.heroicLongRangeMinFt) bump("heroicLongRangeEnabled", inWin, "epic");
    }
  } catch {
    // Non-fatal if heroic snapshot unavailable
  }

  let totalEnabledRecentAlerts = 0;
  for (const key of Object.keys(recentCounts)) {
    if (cfg[key]) {
      totalEnabledRecentAlerts += recentCounts[key];
    }
  }

  let estimatedFinalAlerts = totalEnabledRecentAlerts;
  let cappedBellTotal = Math.min(totalEnabledRecentAlerts, cfg.maxNotifications);
  try {
    const simPayload = await getMilestoneNotificationsPayload(false, { ...cfg, enabled: true });
    if (simPayload?.summary && typeof simPayload.summary.totalBeforeCap === "number") {
      estimatedFinalAlerts = simPayload.summary.totalBeforeCap;
    }
    if (Array.isArray(simPayload?.notifications)) {
      cappedBellTotal = simPayload.notifications.length;
      for (const notif of simPayload.notifications) {
        const primaryKey = mapNotifIdToTriggerKey(notif.id);
        if (primaryKey && primaryKey in bellCounts) {
          bellCounts[primaryKey] += 1;
        }
        if (Array.isArray(notif.mergedItems)) {
          for (const sub of notif.mergedItems) {
            const subKey = mapNotifIdToTriggerKey(sub.id);
            if (subKey && subKey in absorbedCounts) {
              absorbedCounts[subKey] += 1;
            }
          }
        }
      }
    }
  } catch {
    // Fallback to raw count if simulation fails
  }

  const nbaBenchmarks = computeMilestoneNbaBenchmarks(players, teams, maxTeamGames, heroicItemsForBench);

  return {
    seasonCounts,
    recentCounts,
    seasonRawCounts,
    recentRawCounts,
    bellCounts,
    absorbedCounts,
    totalDates: sortedDates.length,
    totalEnabledRecentAlerts,
    estimatedFinalAlerts,
    cappedBellTotal,
    nbaBenchmarks,
    nbaAvgMeta,
  };
}

let cachedNbaBenchmarksKey = "";
let cachedNbaBenchmarksVal = null;

function computeMilestoneNbaBenchmarks(players, teams, maxTeamGames, heroicItems) {
  const totalTeamGamesSum = teams.reduce((acc, t) => acc + (t.games || []).length, 0);
  const cacheKey = `${players.length}:${totalTeamGamesSum}:${maxTeamGames}:${heroicItems.length}`;
  if (cachedNbaBenchmarksVal && cachedNbaBenchmarksKey === cacheKey) {
    return cachedNbaBenchmarksVal;
  }

  const pctile = (arr, q) => {
    if (!arr.length) return 0;
    const sorted = [...arr].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * q)));
    return sorted[idx];
  };

  let allPlayersWithGames = 0;
  let allPlayersGamesSum = 0;
  for (const p of players) {
    const len = (p.games || []).length;
    if (len > 0) {
      allPlayersWithGames += 1;
      allPlayersGamesSum += len;
    }
  }
  const avgPlayerGames = allPlayersWithGames > 0 ? allPlayersGamesSum / allPlayersWithGames : 0;
  const avgPlayerGamesPct = maxTeamGames > 0 ? Math.round((avgPlayerGames / maxTeamGames) * 100) : 0;

  const minQualGames = Math.max(1, Math.ceil(maxTeamGames * 0.6));
  let qualPlayers = players.filter((p) => (p.games || []).length >= minQualGames);
  if (qualPlayers.length === 0) {
    qualPlayers = players.filter((p) => (p.games || []).length > 0);
  }

  let nGames = 0;
  let sumPts = 0;
  let sumReb = 0;
  let sumOreb = 0;
  let sumAst = 0;
  let sum3pm = 0;
  let sumStl = 0;
  let sumBlk = 0;
  let sumGmSc = 0;
  let sumFgm = 0;
  let sumFga = 0;

  let eff8N = 0;
  let eff8PtsSum = 0;
  const eff8FgPctArr = [];

  let pmPosN = 0;
  let pmPosSum = 0;
  const pmAll = [];

  let ddN = 0;
  let ddPtsSum = 0;

  let cleanN = 0;
  let cleanAstSum = 0;
  let cleanPtsSum = 0;

  const gPts = [];
  const gReb = [];
  const gOreb = [];
  const gAst = [];
  const g3pm = [];
  const gStl = [];
  const gBlk = [];
  const gGmSc = [];

  let sumShPts = 0;
  let sumShReb = 0;
  let sumShAst = 0;
  let sumSh3pm = 0;
  let sumShStlBlk = 0;

  let sumCumPts = 0;
  let maxCumPts = 0;
  let sumCum3pm = 0;
  let maxCum3pm = 0;
  let sumCumReb = 0;
  let maxCumReb = 0;
  let sumCumOreb = 0;
  let maxCumOreb = 0;
  let sumCumAst = 0;
  let maxCumAst = 0;
  let sumCumStl = 0;
  let maxCumStl = 0;
  let sumCumBlk = 0;
  let maxCumBlk = 0;

  for (const p of qualPlayers) {
    let mp = 0;
    let mr = 0;
    let ma = 0;
    let m3 = 0;
    let msb = 0;
    let cp = 0;
    let c3 = 0;
    let cr = 0;
    let co = 0;
    let ca = 0;
    let cs = 0;
    let cb = 0;

    for (const g of p.games || []) {
      const pts = Number(g.points || 0);
      const reb = Number(g.rebounds || 0);
      const oreb = Number(g.oreb || 0);
      const ast = Number(g.assists || 0);
      const fg3m = Number(g.fg3m || 0);
      const stl = Number(g.steals || 0);
      const blk = Number(g.blocks || 0);
      const fgm = Number(g.fgm || 0);
      const fga = Number(g.fga || 0);
      const ftm = Number(g.ftm || 0);
      const fta = Number(g.fta || 0);
      const tov = Number(g.turnovers || 0);
      const pf = Number(g.fouls || 0);
      const pm = Number(g.plusMinus || 0);
      const dreb = Math.max(0, reb - oreb);
      const gmsc =
        Number.isFinite(Number(g.gameScore)) && Number(g.gameScore) !== 0
          ? Number(g.gameScore)
          : pts +
            0.4 * fgm -
            0.7 * fga -
            0.4 * (fta - ftm) +
            0.7 * oreb +
            0.3 * dreb +
            stl +
            0.7 * ast +
            0.7 * blk -
            0.4 * pf -
            tov;

      nGames += 1;
      sumPts += pts;
      sumReb += reb;
      sumOreb += oreb;
      sumAst += ast;
      sum3pm += fg3m;
      sumStl += stl;
      sumBlk += blk;
      sumGmSc += gmsc;
      sumFgm += fgm;
      sumFga += fga;

      if (fga >= 8) {
        eff8N += 1;
        eff8PtsSum += pts;
        eff8FgPctArr.push((fgm / fga) * 100);
      }
      if (pm > 0) {
        pmPosN += 1;
        pmPosSum += pm;
      }
      pmAll.push(pm);
      const ddCats = [pts, reb, ast, stl, blk].filter((v) => v >= 10).length;
      if (ddCats >= 2) {
        ddN += 1;
        ddPtsSum += pts;
      }
      if (tov === 0 && ast >= 3) {
        cleanN += 1;
        cleanAstSum += ast;
        cleanPtsSum += pts;
      }

      gPts.push(pts);
      gReb.push(reb);
      gOreb.push(oreb);
      gAst.push(ast);
      g3pm.push(fg3m);
      gStl.push(stl);
      gBlk.push(blk);
      gGmSc.push(gmsc);

      if (pts > mp) mp = pts;
      if (reb > mr) mr = reb;
      if (ast > ma) ma = ast;
      if (fg3m > m3) m3 = fg3m;
      if (Math.max(stl, blk) > msb) msb = Math.max(stl, blk);

      cp += pts;
      c3 += fg3m;
      cr += reb;
      co += oreb;
      ca += ast;
      cs += stl;
      cb += blk;
    }

    sumShPts += mp;
    sumShReb += mr;
    sumShAst += ma;
    sumSh3pm += m3;
    sumShStlBlk += msb;

    sumCumPts += cp;
    sumCum3pm += c3;
    sumCumReb += cr;
    sumCumOreb += co;
    sumCumAst += ca;
    sumCumStl += cs;
    sumCumBlk += cb;
    if (cp > maxCumPts) maxCumPts = cp;
    if (c3 > maxCum3pm) maxCum3pm = c3;
    if (cr > maxCumReb) maxCumReb = cr;
    if (co > maxCumOreb) maxCumOreb = co;
    if (ca > maxCumAst) maxCumAst = ca;
    if (cs > maxCumStl) maxCumStl = cs;
    if (cb > maxCumBlk) maxCumBlk = cb;
  }

  let tGames = 0;
  let tPtsSum = 0;
  let tWinCount = 0;
  let tWinMarginSum = 0;
  let totalTeamWins = 0;
  let maxTeamWins = 0;
  const teamWinStreakRuns = [];
  let maxTeamWinStreak = 0;

  for (const tm of teams) {
    const sorted = [...(tm.games || [])].sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
    let tmWins = 0;
    let run = 0;
    for (const tg of sorted) {
      tGames += 1;
      tPtsSum += Number(tg.pointsFor || 0);
      if (tg.result === "W") {
        tmWins += 1;
        tWinCount += 1;
        tWinMarginSum += Number(tg.differential || 0);
        run += 1;
        if (run > maxTeamWinStreak) maxTeamWinStreak = run;
      } else {
        if (run > 0) teamWinStreakRuns.push(run);
        run = 0;
      }
    }
    if (run > 0) teamWinStreakRuns.push(run);
    totalTeamWins += tmWins;
    if (tmWins > maxTeamWins) maxTeamWins = tmWins;
  }

  const gwSecs = [];
  const heroicDists = [];
  for (const hc of heroicItems || []) {
    if (String(hc.shotType || "") === "game_winner" && Number.isFinite(Number(hc.clockSeconds))) {
      gwSecs.push(Number(hc.clockSeconds));
    }
    const dist = Number(hc.shotDistance ?? hc.shotDistanceFt ?? 0);
    if (dist > 0) heroicDists.push(dist);
  }

  const denom = Math.max(1, nGames);
  const qCount = Math.max(1, qualPlayers.length);

  const result = {
    season: "2026-27",
    maxTeamGames,
    avgPlayerGames: round1(avgPlayerGames),
    avgPlayerGamesPct,
    pts: round1(sumPts / denom),
    reb: round1(sumReb / denom),
    oreb: round1(sumOreb / denom),
    ast: round1(sumAst / denom),
    fg3m: round1(sum3pm / denom),
    stl: round1(sumStl / denom),
    blk: round1(sumBlk / denom),
    gmsc: round1(sumGmSc / denom),
    fgPct: round1(sumFga > 0 ? (sumFgm / sumFga) * 100 : 46.0),
    effMin8FgaPts: round1(eff8N > 0 ? eff8PtsSum / eff8N : sumPts / denom),
    effMin8FgaFgPctP99: Math.round(pctile(eff8FgPctArr, 0.99) || 80),
    plusMinusPosAvg: round1(pmPosN > 0 ? pmPosSum / pmPosN : 10.0),
    plusMinusP99: Math.round(pctile(pmAll, 0.99) || 25),
    ddAvgPts: round1(ddN > 0 ? ddPtsSum / ddN : 20.0),
    cleanAvgAst: round1(cleanN > 0 ? cleanAstSum / cleanN : 4.0),
    cleanAvgPts: round1(cleanN > 0 ? cleanPtsSum / cleanN : 11.5),
    p99Pts: Math.round(pctile(gPts, 0.99)),
    p99Reb: Math.round(pctile(gReb, 0.99)),
    p99Oreb: Math.round(pctile(gOreb, 0.99)),
    p99Ast: Math.round(pctile(gAst, 0.99)),
    p99Fg3m: Math.round(pctile(g3pm, 0.99)),
    p99Stl: Math.round(pctile(gStl, 0.99)),
    p99Blk: Math.round(pctile(gBlk, 0.99)),
    p99GmSc: Math.round(pctile(gGmSc, 0.99)),
    avgSeasonHighPts: round1(sumShPts / qCount),
    avgSeasonHighReb: round1(sumShReb / qCount),
    avgSeasonHighAst: round1(sumShAst / qCount),
    avgSeasonHigh3pm: round1(sumSh3pm / qCount),
    avgSeasonHighStlBlk: round1(sumShStlBlk / qCount),
    cumAvgPts: Math.round(sumCumPts / qCount),
    cumMaxPts: maxCumPts,
    cumAvg3pm: Math.round(sumCum3pm / qCount),
    cumMax3pm: maxCum3pm,
    cumAvgReb: Math.round(sumCumReb / qCount),
    cumMaxReb: maxCumReb,
    cumAvgOreb: Math.round(sumCumOreb / qCount),
    cumMaxOreb: maxCumOreb,
    cumAvgAst: Math.round(sumCumAst / qCount),
    cumMaxAst: maxCumAst,
    cumAvgStl: Math.round(sumCumStl / qCount),
    cumMaxStl: maxCumStl,
    cumAvgBlk: Math.round(sumCumBlk / qCount),
    cumMaxBlk: maxCumBlk,
    teamAvgPts: round1(tGames > 0 ? tPtsSum / tGames : 113.0),
    teamAvgWinMargin: round1(tWinCount > 0 ? tWinMarginSum / tWinCount : 12.0),
    teamAvgWins: round1(teams.length > 0 ? totalTeamWins / teams.length : 10.0),
    teamMaxWins: maxTeamWins,
    teamAvgWinStreak: round1(
      teamWinStreakRuns.length > 0
        ? teamWinStreakRuns.reduce((a, b) => a + b, 0) / teamWinStreakRuns.length
        : 2.0
    ),
    teamMaxWinStreak: maxTeamWinStreak,
    heroicAvgGwSec: gwSecs.length > 0 ? round1(gwSecs.reduce((a, b) => a + b, 0) / gwSecs.length) : null,
    heroicAvgDistFt: heroicDists.length > 0 ? round1(heroicDists.reduce((a, b) => a + b, 0) / heroicDists.length) : null,
  };

  cachedNbaBenchmarksKey = cacheKey;
  cachedNbaBenchmarksVal = result;
  return result;
}

let cachedNbaAvgCalKey = "";
let cachedNbaAvgCalVal = null;

function computeMilestoneNbaAvgCalibrationSync(players, teams, minGamesPctRaw = 60) {
  const minGamesPct = Math.min(90, Math.max(10, Math.round(Number(minGamesPctRaw) || 60)));
  const maxTeamGames = Math.max(1, ...teams.map((t) => (t.games || []).length));
  const totalTeamGamesSum = teams.reduce((acc, t) => acc + (t.games || []).length, 0);
  const cacheKey = `${players.length}:${totalTeamGamesSum}:${maxTeamGames}:${minGamesPct}`;
  if (cachedNbaAvgCalVal && cachedNbaAvgCalKey === cacheKey) {
    return cachedNbaAvgCalVal;
  }

  const minGamesRequired = Math.max(1, Math.ceil((maxTeamGames * minGamesPct) / 100));

  let qualifiedPlayers = players.filter((p) => (p.games || []).length >= minGamesRequired);
  if (qualifiedPlayers.length === 0) {
    qualifiedPlayers = players.filter((p) => (p.games || []).length > 0);
  }

  const snap = (val, min, max, step = 1) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return min;
    const rounded = Math.round(n / step) * step;
    return Math.min(max, Math.max(min, rounded));
  };

  const pctile = (arr, q) => {
    if (!arr.length) return 0;
    const sorted = [...arr].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * q)));
    return sorted[idx];
  };

  let nGames = 0;
  let sumPts = 0;
  let sumReb = 0;
  let sumOreb = 0;
  let sumAst = 0;
  let sum3pm = 0;
  let sumStl = 0;
  let sumBlk = 0;
  let sumGmSc = 0;
  let sumFgm = 0;
  let sumFga = 0;

  const gPts = [];
  const gReb = [];
  const gOreb = [];
  const gAst = [];
  const g3pm = [];
  const gStl = [];
  const gBlk = [];
  const gGmSc = [];

  for (const p of qualifiedPlayers) {
    for (const g of p.games || []) {
      const pts = Number(g.points || 0);
      const reb = Number(g.rebounds || 0);
      const oreb = Number(g.oreb || 0);
      const ast = Number(g.assists || 0);
      const fg3m = Number(g.fg3m || 0);
      const stl = Number(g.steals || 0);
      const blk = Number(g.blocks || 0);
      const fgm = Number(g.fgm || 0);
      const fga = Number(g.fga || 0);
      const ftm = Number(g.ftm || 0);
      const fta = Number(g.fta || 0);
      const tov = Number(g.turnovers || 0);
      const pf = Number(g.fouls || 0);
      const dreb = Math.max(0, reb - oreb);
      const gmsc =
        Number.isFinite(Number(g.gameScore)) && Number(g.gameScore) !== 0
          ? Number(g.gameScore)
          : pts +
            0.4 * fgm -
            0.7 * fga -
            0.4 * (fta - ftm) +
            0.7 * oreb +
            0.3 * dreb +
            stl +
            0.7 * ast +
            0.7 * blk -
            0.4 * pf -
            tov;

      nGames += 1;
      sumPts += pts;
      sumReb += reb;
      sumOreb += oreb;
      sumAst += ast;
      sum3pm += fg3m;
      sumStl += stl;
      sumBlk += blk;
      sumGmSc += gmsc;
      sumFgm += fgm;
      sumFga += fga;

      gPts.push(pts);
      gReb.push(reb);
      gOreb.push(oreb);
      gAst.push(ast);
      g3pm.push(fg3m);
      gStl.push(stl);
      gBlk.push(blk);
      gGmSc.push(gmsc);
    }
  }

  const denom = Math.max(1, nGames);
  const avgPts = sumPts / denom;
  const avgReb = sumReb / denom;
  const avgOreb = sumOreb / denom;
  const avgAst = sumAst / denom;
  const avg3pm = sum3pm / denom;
  const avgStl = sumStl / denom;
  const avgBlk = sumBlk / denom;
  const avgGmSc = sumGmSc / denom;
  const avgFgPct = sumFga > 0 ? (sumFgm / sumFga) * 100 : 46.0;

  let tGames = 0;
  let tPtsSum = 0;
  let tWinCount = 0;
  let tWinMarginSum = 0;
  let totalTeamWins = 0;
  for (const tm of teams) {
    let tmWins = 0;
    for (const tg of tm.games || []) {
      tGames += 1;
      tPtsSum += Number(tg.pointsFor || 0);
      if (tg.result === "W") {
        tmWins += 1;
        tWinCount += 1;
        tWinMarginSum += Number(tg.differential || 0);
      }
    }
    totalTeamWins += tmWins;
  }
  const avgTeamPts = tGames > 0 ? tPtsSum / tGames : 113.0;
  const avgWinMargin = tWinCount > 0 ? tWinMarginSum / tWinCount : 12.0;
  const avgTeamWins = teams.length > 0 ? totalTeamWins / teams.length : 10.0;

  const p98Pts = pctile(gPts, 0.98);
  const p985Pts = pctile(gPts, 0.985);
  const p99Pts = pctile(gPts, 0.99);
  const p985Reb = pctile(gReb, 0.985);
  const p99Reb = pctile(gReb, 0.99);
  const p985Ast = pctile(gAst, 0.985);
  const p99Ast = pctile(gAst, 0.99);
  const p99Oreb = pctile(gOreb, 0.99);
  const p99_3pm = pctile(g3pm, 0.99);
  const p99Stl = pctile(gStl, 0.99);
  const p995Stl = pctile(gStl, 0.995);
  const p99Blk = pctile(gBlk, 0.99);
  const p995Blk = pctile(gBlk, 0.995);
  const p99GmSc = pctile(gGmSc, 0.99);

  const thresholds = {
    scoringThreshold: snap(Math.max(avgPts * 3.1, p99Pts), 20, 80, 5),
    seasonHighMinPts: snap(p985Pts, 15, 65, 1),
    seasonHighMinGamesPct: snap(Math.round(minGamesPct * 0.6), 5, 90, 5),
    seasonHighMinReb: snap(p99Reb, 8, 30, 1),
    seasonHighMinAst: snap(p99Ast, 6, 25, 1),
    seasonHighMin3pm: snap(p99_3pm, 4, 16, 1),
    seasonHighMinStlBlk: snap(Math.max(p99Stl, p99Blk), 3, 10, 1),
    threePointThreshold: snap(Math.max(p99_3pm + 1, Math.round(avg3pm * 5.0)), 4, 16, 1),
    assistExplosionThreshold: snap(Math.max(p99Ast + 1, Math.round(avgAst * 4.4)), 8, 25, 1),
    reboundExplosionThreshold: snap(Math.max(p99Reb + 1, Math.round(avgReb * 3.5)), 10, 30, 1),
    orebExplosionThreshold: snap(Math.max(p99Oreb, Math.round(avgOreb * 5.0)), 4, 15, 1),
    twentyTwentyPtsMin: snap(avgPts * 1.75, 15, 40, 5),
    twentyTwentySecMin: snap(p985Reb, 10, 25, 1),
    doubleDoubleMinPts: snap(avgPts * 1.35, 10, 35, 5),
    efficiencyMinPts: snap(avgPts * 2.15, 15, 45, 5),
    efficiencyMinFgPct: snap(avgFgPct + 25, 60, 95, 5),
    cleanPlaymakerMinAst: snap(avgAst * 3.0, 5, 18, 1),
    cleanPlaymakerMinPts: snap(avgPts * 1.35, 10, 35, 5),
    defenseMinBlk: snap(Math.max(p995Blk, Math.round(avgBlk * 8.5)), 3, 12, 1),
    defenseMinStl: snap(Math.max(p995Stl, Math.round(avgStl * 5.5)), 3, 12, 1),
    defenseComboMinEach: snap(Math.round((avgStl + avgBlk) * 2.3), 2, 6, 1),
    gameScoreThreshold: snap(p99GmSc, 25, 60, 1),
    plusMinusThreshold: snap(avgWinMargin * 1.9, 15, 45, 5),
    teamMarginThreshold: snap(avgWinMargin * 1.7, 15, 50, 5),
    teamPointsThreshold: snap(avgTeamPts + 18, 120, 165, 5),
    seasonPointsStep: snap(avgPts * 40, 200, 1000, 50),
    season3pmStep: snap(avg3pm * 60, 25, 200, 25),
    seasonRebStep: snap(avgReb * 45, 100, 500, 50),
    seasonOrebStep: snap(avgOreb * 60, 25, 200, 25),
    seasonAstStep: snap(avgAst * 55, 100, 500, 25),
    seasonStlStep: snap(avgStl * 45, 15, 100, 5),
    seasonBlkStep: snap(avgBlk * 70, 15, 100, 5),
    teamSeasonWinsStep: snap(avgTeamWins * 1.35, 5, 25, 5),
  };

  const out = {
    thresholds,
    meta: {
      season: "2026-27",
      minGamesPct,
      minGamesRequired,
      maxTeamGames,
      qualifiedPlayersCount: qualifiedPlayers.length,
      totalPlayersCount: players.length,
      qualifiedGamesCount: nGames,
      leagueAverages: {
        pts: round1(avgPts),
        reb: round1(avgReb),
        oreb: round1(avgOreb),
        ast: round1(avgAst),
        fg3m: round1(avg3pm),
        stl: round1(avgStl),
        blk: round1(avgBlk),
        gmsc: round1(avgGmSc),
        fgPct: round1(avgFgPct),
        teamPts: round1(avgTeamPts),
        winMargin: round1(avgWinMargin),
      },
    },
  };
  cachedNbaAvgCalKey = cacheKey;
  cachedNbaAvgCalVal = out;
  return out;
}

function applyNbaAvgAutoToConfig(cfg, players, teams) {
  if (!cfg?.nbaAvgAutoEnabled) {
    return { effectiveCfg: cfg, nbaAvgMeta: undefined };
  }
  const cal = computeMilestoneNbaAvgCalibrationSync(players, teams, cfg.nbaAvgMinGamesPct ?? 60);
  const manualSet = new Set(Array.isArray(cfg.nbaAvgManualOverrideKeys) ? cfg.nbaAvgManualOverrideKeys : []);
  const merged = { ...cfg };
  for (const [k, v] of Object.entries(cal.thresholds)) {
    if (!manualSet.has(k)) {
      merged[k] = v;
    }
  }
  return { effectiveCfg: merged, nbaAvgMeta: cal.meta };
}

async function getMilestoneNotificationsNbaAvgThresholds(minGamesPctRaw = 60) {
  const s27 = await buildSingleSeasonDataset("2026-27", false);
  const players = [...(s27?.playersById?.values() || [])];
  const teams = [...(s27?.teamsByAbbr?.values() || [])];
  return computeMilestoneNbaAvgCalibrationSync(players, teams, minGamesPctRaw);
}

async function resolveMilestoneNotificationsConfigWithNbaAvg(rawCfg) {
  const base = sanitizeMilestoneNotificationsConfig(rawCfg || getMilestoneNotificationsConfig());
  const preservedUpdatedAt = typeof rawCfg?.updatedAt === "number" ? rawCfg.updatedAt : 0;
  if (!base.nbaAvgAutoEnabled) {
    return { config: { ...base, updatedAt: preservedUpdatedAt }, nbaAvgMeta: undefined };
  }
  const s27 = await buildSingleSeasonDataset("2026-27", false);
  const players = [...(s27?.playersById?.values() || [])];
  const teams = [...(s27?.teamsByAbbr?.values() || [])];
  const { effectiveCfg, nbaAvgMeta } = applyNbaAvgAutoToConfig(base, players, teams);
  return {
    config: { ...effectiveCfg, updatedAt: preservedUpdatedAt },
    nbaAvgMeta,
  };
}

async function getGameDayAlertsPayload(requestedDate = "", forceRefresh = false) {
  let cfg = await loadMilestoneNotificationsConfig(forceRefresh);
  const [full, biosMap] = await Promise.all([
    getFullLeagueMemory(forceRefresh),
    getPlayerBiosMap(false),
  ]);
  const specialGames = await getCompletedSpecialExhibitionGames2027(biosMap, { forceRefresh });
  const dateSeasonMap = new Map();
  for (const t of full?.teams || []) {
    for (const g of t.games || []) {
      const d = String(g.date || "").slice(0, 10);
      if (!d) continue;
      if (!dateSeasonMap.has(d)) {
        dateSeasonMap.set(d, g.seasonLabel || "2026-27");
      }
    }
  }
  for (const sg of specialGames || []) {
    const d = String(sg?.date || "").slice(0, 10);
    if (!d) continue;
    if (!dateSeasonMap.has(d)) {
      dateSeasonMap.set(d, sg.seasonLabel || "2026-27");
    }
  }
  const availableDates = [...dateSeasonMap.entries()]
    .map(([date, seasonLabel]) => ({ date, seasonLabel }))
    .sort((a, b) => b.date.localeCompare(a.date));
  const latestDate = availableDates[0]?.date || "";
  const cleanReq = String(requestedDate || "").slice(0, 10);
  const selectedOpt = availableDates.find((d) => d.date === cleanReq) || availableDates[0];
  const selectedDate = selectedOpt?.date || latestDate;
  const seasonLabel = selectedOpt?.seasonLabel || "2026-27";
  const isLatestDate = Boolean(selectedDate && selectedDate === latestDate);

  if (!cfg.enabled || !selectedDate) {
    return {
      enabled: Boolean(cfg.enabled),
      selectedDate,
      latestDate,
      seasonLabel,
      isLatestDate,
      generatedAt: (new Date()).toISOString(),
      alerts: [],
      summary: {
        total: 0,
        epicCount: 0,
        highCount: 0,
        infoCount: 0,
        imminentCount: 0,
        recordsCount: 0,
        streaksCount: 0,
      },
    };
  }

  const seasonData =
    seasonLabel === "2026-27"
      ? full?.s2027 || (await buildSingleSeasonDataset("2026-27", forceRefresh))
      : await buildSingleSeasonDataset(seasonLabel, forceRefresh);
  const players = [...(seasonData?.playersById?.values() || [])];
  const teams = [...(seasonData?.teamsByAbbr?.values() || [])];
  cfg = applyNbaAvgAutoToConfig(cfg, players, teams).effectiveCfg;

  const activeAutoStreaksNow = getAutoStreaksConfig();
  const maxTeamGames = Math.max(1, ...teams.map((t) => (t.games || []).length));
  const seasonHighMinGamesReq = Math.max(
    2,
    Math.ceil((maxTeamGames * (cfg.seasonHighMinGamesPct ?? 35)) / 100)
  );
  const unifiedPlayerStreakRules = compileUnifiedPlayerStreakRules(activeAutoStreaksNow, cfg.streakMinGames);
  const unifiedTeamStreakCfg = getUnifiedTeamWinLossStreakConfig(activeAutoStreaksNow, cfg.teamWinStreakMin);
  const unifiedTeamExtraStreakRules = compileUnifiedTeamExtraStreakRules(activeAutoStreaksNow, cfg.teamWinStreakMin);
  const gamedayCrossSeasonGamesMap =
    cfg.streakCrossSeasonEnabled !== false && full
      ? buildCrossSeasonGamesMap(full)
      : null;
  const specialGamesForDate = (specialGames || []).filter(
    (sg) => String(sg?.date || "").slice(0, 10) === selectedDate
  );
  const teamsPlayedOnSelectedDate = new Set();
  for (const t of teams) {
    if ((t.games || []).some((g) => String(g.date || "").slice(0, 10) === selectedDate)) {
      if (t.abbreviation) teamsPlayedOnSelectedDate.add(t.abbreviation);
    }
  }
  for (const sg of specialGamesForDate) {
    if (sg.awayAbbr) teamsPlayedOnSelectedDate.add(String(sg.awayAbbr).toUpperCase());
    if (sg.homeAbbr) teamsPlayedOnSelectedDate.add(String(sg.homeAbbr).toUpperCase());
  }

  const alerts = [];
  const seenIds = new Set();
  const pushAlert = (item, priority = 50) => {
    if (!item || !item.id || seenIds.has(item.id)) return;
    seenIds.add(item.id);
    alerts.push({
      ...item,
      triggerKey: mapNotifIdToTriggerKey(item.id),
      _priority: priority,
    });
  };

  const fmtNum = (n) => Number(n || 0).toLocaleString("es-ES");
  const parseClockSec = (clockStr) => {
    const clean = String(clockStr || "").trim().replace(/s$/i, "");
    const m = clean.match(/^(\d+):(\d+(?:\.\d+)?)$/);
    if (m) return Number(m[1]) * 60 + Number(m[2]);
    const n = Number(clean);
    return Number.isFinite(n) ? n : 99;
  };

  for (const p of players) {
    const rawGames = p.games || [];
    if (rawGames.length === 0) continue;
    const gamesDescAll = [...rawGames].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    const gamesDescUpToDate = gamesDescAll.filter((g) => String(g.date || "").slice(0, 10) <= selectedDate);
    if (gamesDescUpToDate.length === 0) continue;
    const chrono = [...gamesDescAll].reverse();

    let cumPts = 0;
    let cum3pm = 0;
    let cumReb = 0;
    let cumOreb = 0;
    let cumAst = 0;
    let cumStl = 0;
    let cumBlk = 0;
    let priorMaxPts = 0;
    let priorMaxReb = 0;
    let priorMaxAst = 0;
    let priorMax3pm = 0;
    let priorMaxStl = 0;
    let priorMaxBlk = 0;

    for (let idx = 0; idx < chrono.length; idx++) {
      const g = chrono[idx];
      const dateIso = String(g.date || "").slice(0, 10);
      if (dateIso > selectedDate) break;

      const prevCumPts = cumPts;
      const prevCum3pm = cum3pm;
      const prevCumReb = cumReb;
      const prevCumOreb = cumOreb;
      const prevCumAst = cumAst;
      const prevCumStl = cumStl;
      const prevCumBlk = cumBlk;

      const pts = Number(g.points || 0);
      const reb = Number(g.rebounds || 0);
      const oreb = Number(g.oreb || 0);
      const ast = Number(g.assists || 0);
      const stl = Number(g.steals || 0);
      const blk = Number(g.blocks || 0);
      const fg3m = Number(g.fg3m || 0);
      const tov = Number(g.turnovers || 0);
      const fgPct = Number(g.fgPct || 0);
      const fga = Number(g.fga || 0);
      const fgm = Number(g.fgm || 0);
      const gmSc = Number(g.gameScore || 0);
      const pm = Number(g.plusMinus || 0);

      cumPts += pts;
      cum3pm += fg3m;
      cumReb += reb;
      cumOreb += oreb;
      cumAst += ast;
      cumStl += stl;
      cumBlk += blk;

      if (dateIso === selectedDate) {
        const teamAbbr = g.teamAbbr || p.teamAbbr || "";
        const gameCtx = `${g.isHome ? "vs" : "@"} ${g.opponentAbbr} (${g.result}${g.scoreDisplay ? ` ${g.scoreDisplay}` : ""})`;
        const tdMin = cfg.tripleDoubleMinStat;
        const tdCats = [pts, reb, ast].filter((v) => v >= tdMin).length;
        const ddCats = [pts, reb, ast, stl, blk].filter((v) => v >= 10).length;

        if (cfg.tripleDoubleEnabled && tdCats === 3) {
          pushAlert({
            id: `td:${p.id}:${g.eventId}`,
            category: "triple_double",
            severity: pts >= 35 ? "epic" : "high",
            title: `Triple-Doble de ${p.name}`,
            detail: `${pts} PTS · ${reb} REB · ${ast} AST · ${teamAbbr} ${gameCtx}`,
            badgeText: "Triple-Doble",
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 92);
        } else if (cfg.doubleDoubleEnabled && ddCats >= 2 && pts >= cfg.doubleDoubleMinPts) {
          pushAlert({
            id: `dd:${p.id}:${g.eventId}`,
            category: "triple_double",
            severity: "info",
            title: `Doble-Doble destacado de ${p.name}`,
            detail: `${pts} PTS · ${reb} REB · ${ast} AST · ${teamAbbr} ${gameCtx}`,
            badgeText: "Doble-Doble",
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 35);
        }

        if (
          cfg.twentyTwentyEnabled &&
          pts >= cfg.twentyTwentyPtsMin &&
          (reb >= cfg.twentyTwentySecMin || ast >= cfg.twentyTwentySecMin)
        ) {
          const hitReb = reb >= cfg.twentyTwentySecMin;
          const statTag = hitReb && ast >= cfg.twentyTwentySecMin
            ? `${pts}P + ${reb}R + ${ast}A`
            : hitReb
              ? `${pts}P + ${reb}R`
              : `${pts}P + ${ast}A`;
          pushAlert({
            id: `2020:${p.id}:${g.eventId}`,
            category: "triple_double",
            severity: "epic",
            title: `Exhibición combinada de ${p.name}`,
            detail: `${pts} PTS · ${reb} REB · ${ast} AST · ${teamAbbr} ${gameCtx}`,
            badgeText: statTag,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 90);
        }

        if (cfg.scoringMilestoneEnabled && pts >= cfg.scoringThreshold) {
          pushAlert({
            id: `pts:${p.id}:${g.eventId}`,
            category: "scoring",
            severity: pts >= cfg.scoringThreshold + 10 ? "epic" : "high",
            title: `${p.name} firma ${pts} puntos`,
            detail: `${fgm}/${fga} TC · ${fg3m}/${g.fg3a} T3 · ${Number(g.tsPct || 0).toFixed(1)}% TS · ${teamAbbr} ${gameCtx}`,
            badgeText: `${pts} PTS`,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 84 + Math.min(15, pts - cfg.scoringThreshold));
        }

        const brokenChCats = new Set();
        if (cfg.careerHighEnabled) {
          const chBase = getPlayerPriorCareerBaseline(p.id, chrono, idx);
          const brokenCh = evaluateBrokenCareerHighs(g, chBase, cfg);
          for (const b of brokenCh) brokenChCats.add(b.label);
          if (brokenCh.length > 0) {
            const primary = brokenCh[0];
            const summaryText = brokenCh
              .map((b) => `${b.val} ${b.label} (antes: ${b.prev})`)
              .join(" · ");
            pushAlert({
              id: `ch:${p.id}:${g.eventId}`,
              category: "record",
              severity: "epic",
              title: `Nuevo Career High de ${p.name}`,
              detail: `${summaryText} · ${pts}P/${reb}R/${ast}A · ${teamAbbr} ${gameCtx}`,
              badgeText: `Career High ${primary.val} ${primary.label}`,
              date: dateIso,
              entityType: "player",
              entityId: p.id,
              entityName: p.name,
              teamAbbr,
              eventId: g.eventId,
              opponentAbbr: g.opponentAbbr,
            }, 96);
          }
        }

        if (cfg.seasonHighPtsEnabled && idx + 1 >= seasonHighMinGamesReq) {
          const brokenSh = [];
          if (!brokenChCats.has("PTS") && pts >= cfg.seasonHighMinPts && pts > priorMaxPts) {
            brokenSh.push({ label: "PTS", val: pts, prev: priorMaxPts });
          }
          if (!brokenChCats.has("REB") && reb >= cfg.seasonHighMinReb && reb > priorMaxReb) {
            brokenSh.push({ label: "REB", val: reb, prev: priorMaxReb });
          }
          if (!brokenChCats.has("AST") && ast >= cfg.seasonHighMinAst && ast > priorMaxAst) {
            brokenSh.push({ label: "AST", val: ast, prev: priorMaxAst });
          }
          if (!brokenChCats.has("3PM") && fg3m >= cfg.seasonHighMin3pm && fg3m > priorMax3pm) {
            brokenSh.push({ label: "3PM", val: fg3m, prev: priorMax3pm });
          }
          if (!brokenChCats.has("ROB") && stl >= cfg.seasonHighMinStlBlk && stl > priorMaxStl) {
            brokenSh.push({ label: "ROB", val: stl, prev: priorMaxStl });
          }
          if (!brokenChCats.has("TAP") && blk >= cfg.seasonHighMinStlBlk && blk > priorMaxBlk) {
            brokenSh.push({ label: "TAP", val: blk, prev: priorMaxBlk });
          }
          if (brokenSh.length > 0) {
            const primary = brokenSh[0];
            const summaryText = brokenSh
              .map((b) => `${b.val} ${b.label} (antes: ${b.prev})`)
              .join(" · ");
            pushAlert({
              id: `shpts:${p.id}:${g.eventId}`,
              category: "record",
              severity: (primary.label === "PTS" && pts >= 45) || brokenSh.length >= 2 ? "epic" : "high",
              title: `Máximo de temporada de ${p.name}`,
              detail: `${summaryText} en ${seasonLabel} · ${pts}P/${reb}R/${ast}A · ${teamAbbr} ${gameCtx}`,
              badgeText: `Máx. Temp. ${primary.val} ${primary.label}`,
              date: dateIso,
              entityType: "player",
              entityId: p.id,
              entityName: p.name,
              teamAbbr,
              eventId: g.eventId,
              opponentAbbr: g.opponentAbbr,
            }, 76);
          }
        }

        if (cfg.threePointExplosionEnabled && fg3m >= cfg.threePointThreshold) {
          pushAlert({
            id: `3pm:${p.id}:${g.eventId}`,
            category: "scoring",
            severity: fg3m >= cfg.threePointThreshold + 2 ? "epic" : "high",
            title: `Lluvia de ${fg3m} triples de ${p.name}`,
            detail: `${fg3m}/${g.fg3a} desde el perímetro y ${pts} PTS · ${teamAbbr} ${gameCtx}`,
            badgeText: `${fg3m} Triples`,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 80);
        }

        if (cfg.assistExplosionEnabled && ast >= cfg.assistExplosionThreshold) {
          pushAlert({
            id: `ast:${p.id}:${g.eventId}`,
            category: "scoring",
            severity: ast >= cfg.assistExplosionThreshold + 4 ? "epic" : "high",
            title: `Festival de ${ast} asistencias de ${p.name}`,
            detail: `${pts} PTS · ${ast} AST · ${tov} PER · ${teamAbbr} ${gameCtx}`,
            badgeText: `${ast} AST`,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 74);
        }

        if (cfg.reboundExplosionEnabled && reb >= cfg.reboundExplosionThreshold) {
          pushAlert({
            id: `reb:${p.id}:${g.eventId}`,
            category: "scoring",
            severity: reb >= cfg.reboundExplosionThreshold + 4 ? "epic" : "high",
            title: `Dominio en el rebote de ${p.name}: ${reb} REB`,
            detail: `${oreb} ofensivos + ${Number(g.dreb || Math.max(0, reb - oreb))} defensivos · ${pts} PTS · ${teamAbbr} ${gameCtx}`,
            badgeText: `${reb} REB`,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 73);
        }

        if (cfg.orebExplosionEnabled && oreb >= cfg.orebExplosionThreshold) {
          pushAlert({
            id: `oreb:${p.id}:${g.eventId}`,
            category: "scoring",
            severity: oreb >= cfg.orebExplosionThreshold + 3 ? "epic" : "high",
            title: `Recital en rebote ofensivo de ${p.name}`,
            detail: `${oreb} rebotes ofensivos (${reb} REB totales) y ${pts} PTS · ${teamAbbr} ${gameCtx}`,
            badgeText: `${oreb} OREB`,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 66);
        }

        if (
          cfg.efficiencySniperEnabled &&
          pts >= cfg.efficiencyMinPts &&
          fga >= 8 &&
          fgPct >= cfg.efficiencyMinFgPct
        ) {
          pushAlert({
            id: `eff:${p.id}:${g.eventId}`,
            category: "scoring",
            severity: fgPct >= 85 && pts >= 30 ? "epic" : "high",
            title: `Puntería quirúrgica de ${p.name} (${fgPct.toFixed(1)}% TC)`,
            detail: `${pts} PTS con ${fgm}/${fga} en tiros de campo · ${teamAbbr} ${gameCtx}`,
            badgeText: `${fgm}/${fga} (${fgPct.toFixed(0)}%)`,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 71);
        }

        if (
          cfg.cleanPlaymakerEnabled &&
          tov === 0 &&
          ast >= cfg.cleanPlaymakerMinAst &&
          pts >= cfg.cleanPlaymakerMinPts
        ) {
          pushAlert({
            id: `clean:${p.id}:${g.eventId}`,
            category: "scoring",
            severity: ast >= 12 ? "epic" : "high",
            title: `Dirección perfecta de ${p.name}: ${ast} AST y 0 pérdidas`,
            detail: `${pts} PTS y ${ast} asistencias sin entregar ni un balón · ${teamAbbr} ${gameCtx}`,
            badgeText: `${ast} AST · 0 PER`,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 70);
        }

        const hitBlkWall = blk >= cfg.defenseMinBlk;
        const hitStlWall = stl >= cfg.defenseMinStl;
        const hitComboWall = stl >= cfg.defenseComboMinEach && blk >= cfg.defenseComboMinEach;
        if (cfg.defenseMilestoneEnabled && (hitBlkWall || hitStlWall || hitComboWall)) {
          const stocks = stl + blk;
          pushAlert({
            id: `def:${p.id}:${g.eventId}`,
            category: "defense",
            severity: stocks >= 8 || blk >= 6 || stl >= 6 ? "epic" : "high",
            title: `Muro defensivo de ${p.name}`,
            detail: `${stl} robos y ${blk} tapones (${stocks} stocks) · ${pts} PTS · ${teamAbbr} ${gameCtx}`,
            badgeText: hitBlkWall && !hitStlWall ? `${blk} TAP` : hitStlWall && !hitBlkWall ? `${stl} ROB` : `${stl}R + ${blk}T`,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 78);
        }

        if (cfg.gameScoreMilestoneEnabled && gmSc >= cfg.gameScoreThreshold) {
          pushAlert({
            id: `gmsc:${p.id}:${g.eventId}`,
            category: "scoring",
            severity: gmSc >= cfg.gameScoreThreshold + 8 ? "epic" : "high",
            title: `Noche de MVP de ${p.name} (${gmSc.toFixed(1)} GmSc)`,
            detail: `${pts} PTS · ${reb} REB · ${ast} AST · ${stl} ROB · ${blk} TAP · ${teamAbbr} ${gameCtx}`,
            badgeText: `${gmSc.toFixed(1)} GmSc`,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 82);
        }

        if (cfg.plusMinusMilestoneEnabled && pm >= cfg.plusMinusThreshold) {
          pushAlert({
            id: `pm:${p.id}:${g.eventId}`,
            category: "defense",
            severity: pm >= cfg.plusMinusThreshold + 10 ? "epic" : "high",
            title: `Impacto brutal en pista de ${p.name}: +${pm}`,
            detail: `Balance de +${pm} con él en cancha (${pts} PTS, ${reb} REB, ${ast} AST) · ${teamAbbr} ${gameCtx}`,
            badgeText: `+${pm} (+/-)`,
            date: dateIso,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr,
            eventId: g.eventId,
            opponentAbbr: g.opponentAbbr,
          }, 64);
        }

        const cumulativeChecks = [
          { enabled: cfg.cumPointsEnabled, step: cfg.seasonPointsStep, prev: prevCumPts, curr: cumPts, key: "cumpts", noun: "puntos", unit: "PTS", epicFloor: 1500, priority: 69 },
          { enabled: cfg.cum3pmEnabled, step: cfg.season3pmStep, prev: prevCum3pm, curr: cum3pm, key: "cum3p", noun: "triples", unit: "3PM", epicFloor: 200, priority: 63 },
          { enabled: cfg.cumRebEnabled, step: cfg.seasonRebStep, prev: prevCumReb, curr: cumReb, key: "cumreb", noun: "rebotes totales", unit: "REB", epicFloor: 600, priority: 62 },
          { enabled: cfg.cumOrebEnabled, step: cfg.seasonOrebStep, prev: prevCumOreb, curr: cumOreb, key: "cumoreb", noun: "rebotes ofensivos", unit: "OREB", epicFloor: 150, priority: 60 },
          { enabled: cfg.cumAstEnabled, step: cfg.seasonAstStep, prev: prevCumAst, curr: cumAst, key: "cumast", noun: "asistencias", unit: "AST", epicFloor: 450, priority: 63 },
          { enabled: cfg.cumStlEnabled, step: cfg.seasonStlStep, prev: prevCumStl, curr: cumStl, key: "cumstl", noun: "robos de balón", unit: "STL", epicFloor: 90, priority: 60 },
          { enabled: cfg.cumBlkEnabled, step: cfg.seasonBlkStep, prev: prevCumBlk, curr: cumBlk, key: "cumblk", noun: "tapones", unit: "BLK", epicFloor: 90, priority: 60 },
        ];
        for (const ck of cumulativeChecks) {
          if (!ck.enabled || ck.step <= 0) continue;
          const prevB = Math.floor(ck.prev / ck.step);
          const nextB = Math.floor(ck.curr / ck.step);
          if (nextB > prevB && nextB >= 1) {
            const barrier = nextB * ck.step;
            pushAlert({
              id: `${ck.key}:${p.id}:${barrier}`,
              category: "cumulative",
              severity: barrier >= ck.epicFloor ? "epic" : "high",
              title: `${p.name} supera los ${fmtNum(barrier)} ${ck.unit} en ${seasonLabel}`,
              detail: `Alcanza ${fmtNum(ck.curr)} ${ck.noun} acumulados en ${idx + 1} partidos (${teamAbbr}).`,
              badgeText: `${fmtNum(barrier)} ${ck.unit}`,
              date: dateIso,
              entityType: "player",
              entityId: p.id,
              entityName: p.name,
              teamAbbr,
              eventId: g.eventId,
              opponentAbbr: g.opponentAbbr,
            }, ck.priority);
          }
        }
      }

      if (pts > priorMaxPts) priorMaxPts = pts;
      if (reb > priorMaxReb) priorMaxReb = reb;
      if (ast > priorMaxAst) priorMaxAst = ast;
      if (fg3m > priorMax3pm) priorMax3pm = fg3m;
      if (stl > priorMaxStl) priorMaxStl = stl;
      if (blk > priorMaxBlk) priorMaxBlk = blk;
    }

    // Hitos Inminentes únicamente en la jornada más reciente
    const passesDatePlayerImminentTeam =
      !cfg.imminentOnlyTeamsPlayedThatNight ||
      teamsPlayedOnSelectedDate.has(p.teamAbbr);
    if (cfg.imminentMilestonesEnabled && isLatestDate && passesDatePlayerImminentTeam) {
      const imminentChecks = [
        { enabled: cfg.cumPointsEnabled, curr: cumPts, step: cfg.seasonPointsStep, within: cfg.imminentPtsWithin, minBase: 100, unit: "PTS", noun: "puntos", key: "immpts" },
        { enabled: cfg.cum3pmEnabled, curr: cum3pm, step: cfg.season3pmStep, within: cfg.imminentOtherWithin, minBase: 25, unit: "3PM", noun: "triples", key: "imm3p" },
        { enabled: cfg.cumRebEnabled, curr: cumReb, step: cfg.seasonRebStep, within: cfg.imminentOtherWithin * 2, minBase: 60, unit: "REB", noun: "rebotes", key: "immreb" },
        { enabled: cfg.cumOrebEnabled, curr: cumOreb, step: cfg.seasonOrebStep, within: cfg.imminentOtherWithin, minBase: 20, unit: "OREB", noun: "rebotes ofensivos", key: "immoreb" },
        { enabled: cfg.cumAstEnabled, curr: cumAst, step: cfg.seasonAstStep, within: cfg.imminentOtherWithin * 2, minBase: 50, unit: "AST", noun: "asistencias", key: "immast" },
        { enabled: cfg.cumStlEnabled, curr: cumStl, step: cfg.seasonStlStep, within: Math.max(1, Math.round(cfg.imminentOtherWithin * 0.5)), minBase: 12, unit: "STL", noun: "robos", key: "immstl" },
        { enabled: cfg.cumBlkEnabled, curr: cumBlk, step: cfg.seasonBlkStep, within: Math.max(1, Math.round(cfg.imminentOtherWithin * 0.5)), minBase: 12, unit: "BLK", noun: "tapones", key: "immblk" },
      ];
      for (const ic of imminentChecks) {
        if (!ic.enabled || ic.curr < ic.minBase) continue;
        const nextBarrier = (Math.floor(ic.curr / ic.step) + 1) * ic.step;
        const remaining = nextBarrier - ic.curr;
        if (remaining > 0 && remaining <= ic.within) {
          pushAlert({
            id: `${ic.key}:${p.id}:${nextBarrier}`,
            category: "imminent",
            severity: "info",
            title: `Hito inminente: ${p.name} a ${remaining} ${ic.unit} de ${fmtNum(nextBarrier)}`,
            detail: `Acumula ${fmtNum(ic.curr)} ${ic.noun} en ${seasonLabel} (${p.teamAbbr}); puede cruzar la barrera en su próximo encuentro.`,
            badgeText: `-${remaining} ${ic.unit}`,
            date: selectedDate,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr: p.teamAbbr,
            isImminent: true,
          }, 42);
        }
      }
    }

    // Rachas Individuales Activas / Rotas evaluadas hasta selectedDate
    if (cfg.streakMilestoneEnabled && unifiedPlayerStreakRules.length > 0) {
      const latestG = gamesDescUpToDate[0];
      const latestGDate = String(latestG?.date || "").slice(0, 10);
      if (latestG && latestGDate === selectedDate) {
        const streakGamesDesc = resolveStreakGamesDesc(
          p.id,
          gamesDescUpToDate,
          gamedayCrossSeasonGamesMap,
          selectedDate
        );
        const {
          active: activeCand,
          otherActive,
          broken: brokenCand,
          otherBroken,
        } = evaluatePlayerStreakCandidates(
          streakGamesDesc,
          unifiedPlayerStreakRules,
          {
            streakBrokenEnabled: cfg.streakBrokenEnabled !== false,
            allowBothActiveAndBroken: cfg.streakAllowBothActiveAndBroken !== false,
            includeDetails: true,
          }
        );
        if (activeCand) {
          const milestoneBoost =
            activeCand.metricId === "tripleDouble" ? 4 : activeCand.metricId === "doubleDouble" ? 2 : 0;
          const activeTeamAbbr = latestG.teamAbbr || p.teamAbbr;
          const extraActiveItems = buildPlayerExtraStreakSubItems(
            p.id,
            activeTeamAbbr,
            otherActive,
            "active",
            latestG.eventId,
            latestG.opponentAbbr
          );
          pushAlert({
            id: `stk:${p.id}:${activeCand.ruleId}:${activeCand.run}`,
            category: "streak",
            severity: activeCand.run >= activeCand.requiredGames + 4 ? "epic" : "high",
            title: `Racha vigente de ${p.name}: ${activeCand.run} partidos seguidos`,
            detail: `Encadena ${activeCand.run} encuentros consecutivos logrando ${activeCand.label} (${activeTeamAbbr}).`,
            badgeText: `Racha ${activeCand.run} PJ`,
            date: latestGDate,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr: activeTeamAbbr,
            eventId: latestG.eventId,
            opponentAbbr: latestG.opponentAbbr,
            ...(extraActiveItems.length > 0
              ? { mergedCount: 1 + extraActiveItems.length, mergedItems: extraActiveItems }
              : {}),
          }, 79 + milestoneBoost + Math.min(10, activeCand.run - activeCand.requiredGames));
        }
        if (brokenCand) {
          const avgSuffix =
            !brokenCand.isBinary && brokenCand.avgDuringStreak !== null && brokenCand.unit
              ? ` (promediaba ${brokenCand.avgDuringStreak} ${brokenCand.unit} en la serie)`
              : "";
          const brokenTeamAbbr = latestG.teamAbbr || p.teamAbbr;
          const extraBrokenItems = buildPlayerExtraStreakSubItems(
            p.id,
            brokenTeamAbbr,
            otherBroken,
            "broken",
            latestG.eventId,
            latestG.opponentAbbr
          );
          pushAlert({
            id: `stkbrk:${p.id}:${brokenCand.ruleId}:${latestG.eventId}`,
            category: "streak",
            severity: resolveBrokenStreakSeverity(brokenCand.run, brokenCand.requiredGames),
            title: `Fin de racha de ${p.name} (${brokenCand.run} PJ)`,
            detail: `Se corta su serie de ${brokenCand.run} partidos consecutivos con ${brokenCand.label} ante ${latestG.opponentAbbr}${avgSuffix}.`,
            badgeText: `Fin ${brokenCand.run} PJ`,
            date: latestGDate,
            entityType: "player",
            entityId: p.id,
            entityName: p.name,
            teamAbbr: brokenTeamAbbr,
            eventId: latestG.eventId,
            opponentAbbr: latestG.opponentAbbr,
            ...(extraBrokenItems.length > 0
              ? { mergedCount: 1 + extraBrokenItems.length, mergedItems: extraBrokenItems }
              : {}),
          }, 58 + Math.min(24, brokenCand.run - brokenCand.requiredGames));
        }
      }
    }
  }

  for (const tm of teams) {
    const rawTGames = tm.games || [];
    if (rawTGames.length === 0) continue;
    const tGamesDescAll = [...rawTGames].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    const tGamesDescUpToDate = tGamesDescAll.filter((g) => String(g.date || "").slice(0, 10) <= selectedDate);
    if (tGamesDescUpToDate.length === 0) continue;
    const tLatest = tGamesDescUpToDate[0];
    const tLatestDate = String(tLatest.date || "").slice(0, 10);
    const totalWinsUpToDate = tGamesDescUpToDate.filter((g) => g.result === "W").length;
    const totalLossesUpToDate = tGamesDescUpToDate.length - totalWinsUpToDate;
    const recordUpToDate = `${totalWinsUpToDate}-${totalLossesUpToDate}`;

    if (cfg.teamBlowoutEnabled) {
      for (const tg of tGamesDescUpToDate) {
        const tgDate = String(tg.date || "").slice(0, 10);
        if (tgDate !== selectedDate) continue;
        const margin = Number(tg.differential || 0);
        const ptsFor = Number(tg.pointsFor || 0);
        if (tg.result === "W" && (margin >= cfg.teamMarginThreshold || ptsFor >= cfg.teamPointsThreshold)) {
          const isPtsHit = ptsFor >= cfg.teamPointsThreshold;
          const isMarginHit = margin >= cfg.teamMarginThreshold;
          pushAlert({
            id: `tblow:${tm.id}:${tg.eventId}`,
            category: "team",
            severity: margin >= cfg.teamMarginThreshold + 10 || ptsFor >= cfg.teamPointsThreshold + 10 ? "epic" : "high",
            title: isMarginHit
              ? `Exhibición colectiva de ${tm.name}: +${margin} PTS`
              : `Festival ofensivo de ${tm.name}: ${ptsFor} PTS`,
            detail: `Victoria ${tg.pointsFor}-${tg.pointsAgainst} ${tg.isHome ? "vs" : "@"} ${tg.opponentAbbr}${isPtsHit ? ` (${ptsFor} PTS anotados)` : ""}.`,
            badgeText: isMarginHit ? `+${margin} DIF` : `${ptsFor} PTS`,
            date: tgDate,
            entityType: "team",
            entityId: tm.id,
            entityName: tm.name,
            teamAbbr: tm.abbreviation,
            eventId: tg.eventId,
            opponentAbbr: tg.opponentAbbr,
          }, 72);
        }
      }
    }

    if (cfg.teamWinStreakEnabled && tLatestDate === selectedDate) {
      const teamExtra = evaluateTeamExtraActiveStreaks(tGamesDescUpToDate, unifiedTeamExtraStreakRules, tm);
      let emittedTeamPrimaryStreak = false;
      if (unifiedTeamStreakCfg.winEnabled) {
        let winRun = 0;
        for (const gItem of tGamesDescUpToDate) {
          if (gItem.result === "W") winRun++;
          else break;
        }
        if (winRun >= unifiedTeamStreakCfg.winRequiredGames) {
          emittedTeamPrimaryStreak = true;
          pushAlert({
            id: `tstreak:${tm.id}:${winRun}`,
            category: "streak",
            severity: winRun >= unifiedTeamStreakCfg.winRequiredGames + 2 ? "epic" : "high",
            title: `Racha activa: ${tm.name} suma ${winRun} victorias seguidas`,
            detail: `Balance de ${recordUpToDate} tras imponerse ${tLatest.pointsFor}-${tLatest.pointsAgainst} ${tLatest.isHome ? "vs" : "@"} ${tLatest.opponentAbbr}.`,
            badgeText: `${winRun}V seguidas`,
            date: tLatestDate,
            entityType: "team",
            entityId: tm.id,
            entityName: tm.name,
            teamAbbr: tm.abbreviation,
            eventId: tLatest.eventId,
            opponentAbbr: tLatest.opponentAbbr,
            ...(teamExtra.subItems.length > 0
              ? { mergedCount: 1 + teamExtra.subItems.length, mergedItems: teamExtra.subItems }
              : {}),
          }, 88 + Math.min(10, winRun));
        } else if (tLatest.result === "L" && cfg.streakBrokenEnabled !== false) {
          let brokenTeamRun = 0;
          for (const gItem of tGamesDescUpToDate.slice(1)) {
            if (gItem.result === "W") brokenTeamRun++;
            else break;
          }
          if (brokenTeamRun >= unifiedTeamStreakCfg.winRequiredGames) {
            emittedTeamPrimaryStreak = true;
            pushAlert({
              id: `tstreakbrk:${tm.id}:${tLatest.eventId}`,
              category: "streak",
              severity: brokenTeamRun >= unifiedTeamStreakCfg.winRequiredGames + 3 ? "epic" : "high",
              title: `Se corta la racha de ${tm.name} (${brokenTeamRun}V seguidas)`,
              detail: `Cayó ${tLatest.pointsFor}-${tLatest.pointsAgainst} ${tLatest.isHome ? "vs" : "@"} ${tLatest.opponentAbbr} tras ${brokenTeamRun} triunfos consecutivos.`,
              badgeText: `Fin ${brokenTeamRun}V`,
              date: tLatestDate,
              entityType: "team",
              entityId: tm.id,
              entityName: tm.name,
              teamAbbr: tm.abbreviation,
              eventId: tLatest.eventId,
              opponentAbbr: tLatest.opponentAbbr,
              ...(teamExtra.subItems.length > 0
                ? { mergedCount: 1 + teamExtra.subItems.length, mergedItems: teamExtra.subItems }
                : {}),
            }, 84 + Math.min(10, brokenTeamRun));
          }
        }
      }
      if (unifiedTeamStreakCfg.lossEnabled) {
        let lossRun = 0;
        for (const gItem of tGamesDescUpToDate) {
          if (gItem.result === "L") lossRun++;
          else break;
        }
        if (lossRun >= unifiedTeamStreakCfg.lossRequiredGames) {
          const attachExtras = !emittedTeamPrimaryStreak && teamExtra.subItems.length > 0;
          emittedTeamPrimaryStreak = true;
          pushAlert({
            id: `tlossstreak:${tm.id}:${lossRun}`,
            category: "streak",
            severity: lossRun >= unifiedTeamStreakCfg.lossRequiredGames + 3 ? "high" : "info",
            title: `Mala racha: ${tm.name} acumula ${lossRun} derrotas seguidas`,
            detail: `Balance de ${recordUpToDate} tras caer ${tLatest.pointsFor}-${tLatest.pointsAgainst} ${tLatest.isHome ? "vs" : "@"} ${tLatest.opponentAbbr}.`,
            badgeText: `${lossRun}D seguidas`,
            date: tLatestDate,
            entityType: "team",
            entityId: tm.id,
            entityName: tm.name,
            teamAbbr: tm.abbreviation,
            eventId: tLatest.eventId,
            opponentAbbr: tLatest.opponentAbbr,
            ...(attachExtras
              ? { mergedCount: 1 + teamExtra.subItems.length, mergedItems: teamExtra.subItems }
              : {}),
          }, 58 + Math.min(8, lossRun));
        }
      }
      if (!emittedTeamPrimaryStreak && teamExtra.hits.length > 0) {
        const topTeamStat = teamExtra.hits[0];
        if (topTeamStat.run >= Math.max(8, topTeamStat.requiredGames + 3)) {
          const restTeamSubs = teamExtra.subItems.slice(1);
          pushAlert({
            id: `tstatstk:${tm.id}:${topTeamStat.ruleId}:${topTeamStat.run}`,
            category: "streak",
            severity: topTeamStat.run >= topTeamStat.requiredGames + 5 ? "epic" : "high",
            title: `Racha colectiva de ${tm.name}: ${topTeamStat.run} partidos seguidos`,
            detail: `Encadena ${topTeamStat.run} encuentros consecutivos logrando ${topTeamStat.label} (${recordUpToDate}).`,
            badgeText: `Racha ${topTeamStat.run} PJ`,
            date: tLatestDate,
            entityType: "team",
            entityId: tm.id,
            entityName: tm.name,
            teamAbbr: tm.abbreviation,
            eventId: tLatest.eventId,
            opponentAbbr: tLatest.opponentAbbr,
            ...(restTeamSubs.length > 0
              ? { mergedCount: 1 + restTeamSubs.length, mergedItems: restTeamSubs }
              : {}),
          }, 80 + Math.min(8, topTeamStat.run - topTeamStat.requiredGames));
        }
      }
    }

    if (cfg.teamSeasonWinsMilestoneEnabled && cfg.teamSeasonWinsStep > 0) {
      const tChrono = [...tGamesDescUpToDate].reverse();
      let cumW = 0;
      for (const tg of tChrono) {
        const prevW = cumW;
        if (tg.result === "W") cumW++;
        const tgDate = String(tg.date || "").slice(0, 10);
        if (tgDate !== selectedDate || tg.result !== "W") continue;
        const prevWB = Math.floor(prevW / cfg.teamSeasonWinsStep);
        const nextWB = Math.floor(cumW / cfg.teamSeasonWinsStep);
        if (nextWB > prevWB && nextWB >= 1) {
          const winsBarrier = nextWB * cfg.teamSeasonWinsStep;
          pushAlert({
            id: `twins:${tm.id}:${winsBarrier}`,
            category: "cumulative",
            severity: winsBarrier >= 40 ? "epic" : "high",
            title: `${tm.name} alcanza ${winsBarrier} victorias en ${seasonLabel}`,
            detail: `Suma ${cumW} triunfos acumulados en la temporada (${recordUpToDate}) tras vencer ${tg.pointsFor}-${tg.pointsAgainst} a ${tg.opponentAbbr}.`,
            badgeText: `${winsBarrier}V temp.`,
            date: tgDate,
            entityType: "team",
            entityId: tm.id,
            entityName: tm.name,
            teamAbbr: tm.abbreviation,
            eventId: tg.eventId,
            opponentAbbr: tg.opponentAbbr,
          }, 61);
        }
      }
    }

    const passesDateTeamImminent =
      !cfg.imminentOnlyTeamsPlayedThatNight ||
      teamsPlayedOnSelectedDate.has(tm.abbreviation);
    if (
      cfg.imminentMilestonesEnabled &&
      cfg.teamSeasonWinsMilestoneEnabled &&
      cfg.teamSeasonWinsStep > 0 &&
      isLatestDate &&
      passesDateTeamImminent
    ) {
      const nextWinBarrier = (Math.floor(totalWinsUpToDate / cfg.teamSeasonWinsStep) + 1) * cfg.teamSeasonWinsStep;
      if (totalWinsUpToDate >= Math.max(4, cfg.teamSeasonWinsStep - 2) && nextWinBarrier - totalWinsUpToDate === 1) {
        pushAlert({
          id: `immtwins:${tm.id}:${nextWinBarrier}`,
          category: "imminent",
          severity: "info",
          title: `Hito colectivo inminente: ${tm.name} a 1 triunfo de ${nextWinBarrier}V`,
          detail: `Con ${recordUpToDate}, los ${tm.shortName} están a una victoria de sumar ${nextWinBarrier} triunfos en ${seasonLabel}.`,
          badgeText: `A 1V de ${nextWinBarrier}`,
          date: selectedDate,
          entityType: "team",
          entityId: tm.id,
          entityName: tm.name,
          teamAbbr: tm.abbreviation,
          isImminent: true,
        }, 40);
      }
    }
  }

  // Partidos especiales / exhibición de campeonato (ej. Final NBA Cup 006...) en selectedDate:
  // Evalúa proezas individuales y colectivas del partido sin alterar récords, acumulados ni rachas de Temporada Regular.
  for (const sg of specialGamesForDate) {
    const sgDate = String(sg?.date || "").slice(0, 10);
    const compTag = sg.competitionLabel || "Final Emirates NBA Cup";
    for (const pl of sg.playerLogs || []) {
      const pName = String(pl.playerName || pl.playerId || "Jugador");
      const pId = String(pl.playerId || "");
      const teamAbbr = String(pl.teamAbbr || "");
      const oppAbbr = String(pl.opponentAbbr || "");
      const pts = Number(pl.points || 0);
      const reb = Number(pl.rebounds || 0);
      const oreb = Number(pl.oreb || 0);
      const ast = Number(pl.assists || 0);
      const stl = Number(pl.steals || 0);
      const blk = Number(pl.blocks || 0);
      const fg3m = Number(pl.fg3m || 0);
      const fg3a = Number(pl.fg3a || 0);
      const tov = Number(pl.turnovers || 0);
      const fgPct = Number(pl.fgPct || 0);
      const fga = Number(pl.fga || 0);
      const fgm = Number(pl.fgm || 0);
      const gmSc = Number(pl.gameScore || 0);
      const pm = Number(pl.plusMinus || 0);
      const gameCtx = `${pl.isHome ? "vs" : "@"} ${oppAbbr} (${pl.result}${pl.scoreDisplay ? ` ${pl.scoreDisplay}` : ""} · ${compTag})`;

      const tdMin = cfg.tripleDoubleMinStat;
      const tdCats = [pts, reb, ast].filter((v) => v >= tdMin).length;
      const ddCats = [pts, reb, ast, stl, blk].filter((v) => v >= 10).length;

      if (cfg.tripleDoubleEnabled && tdCats === 3) {
        pushAlert({
          id: `td:${pId}:${sg.eventId}`,
          category: "triple_double",
          severity: pts >= 35 ? "epic" : "high",
          title: `Triple-Doble de ${pName}`,
          detail: `${pts} PTS · ${reb} REB · ${ast} AST · ${teamAbbr} ${gameCtx}`,
          badgeText: "Triple-Doble",
          date: sgDate,
          entityType: "player",
          entityId: pId,
          entityName: pName,
          teamAbbr,
          eventId: sg.eventId,
          opponentAbbr: oppAbbr,
        }, 92);
      } else if (cfg.doubleDoubleEnabled && ddCats >= 2 && pts >= cfg.doubleDoubleMinPts) {
        pushAlert({
          id: `dd:${pId}:${sg.eventId}`,
          category: "triple_double",
          severity: "info",
          title: `Doble-Doble destacado de ${pName}`,
          detail: `${pts} PTS · ${reb} REB · ${ast} AST · ${teamAbbr} ${gameCtx}`,
          badgeText: "Doble-Doble",
          date: sgDate,
          entityType: "player",
          entityId: pId,
          entityName: pName,
          teamAbbr,
          eventId: sg.eventId,
          opponentAbbr: oppAbbr,
        }, 35);
      }

      if (
        cfg.twentyTwentyEnabled &&
        pts >= cfg.twentyTwentyPtsMin &&
        (reb >= cfg.twentyTwentySecMin || ast >= cfg.twentyTwentySecMin)
      ) {
        const hitReb = reb >= cfg.twentyTwentySecMin;
        const statTag = hitReb && ast >= cfg.twentyTwentySecMin
          ? `${pts}P + ${reb}R + ${ast}A`
          : hitReb
            ? `${pts}P + ${reb}R`
            : `${pts}P + ${ast}A`;
        pushAlert({
          id: `2020:${pId}:${sg.eventId}`,
          category: "triple_double",
          severity: "epic",
          title: `Exhibición combinada de ${pName}`,
          detail: `${pts} PTS · ${reb} REB · ${ast} AST · ${teamAbbr} ${gameCtx}`,
          badgeText: statTag,
          date: sgDate,
          entityType: "player",
          entityId: pId,
          entityName: pName,
          teamAbbr,
          eventId: sg.eventId,
          opponentAbbr: oppAbbr,
        }, 90);
      }

      if (cfg.scoringMilestoneEnabled && pts >= cfg.scoringThreshold) {
        pushAlert({
          id: `pts:${pId}:${sg.eventId}`,
          category: "scoring",
          severity: pts >= cfg.scoringThreshold + 10 ? "epic" : "high",
          title: `${pName} firma ${pts} puntos`,
          detail: `${fgm}/${fga} TC · ${fg3m}/${fg3a} T3 · ${Number(pl.tsPct || 0).toFixed(1)}% TS · ${teamAbbr} ${gameCtx}`,
          badgeText: `${pts} PTS`,
          date: sgDate,
          entityType: "player",
          entityId: pId,
          entityName: pName,
          teamAbbr,
          eventId: sg.eventId,
          opponentAbbr: oppAbbr,
        }, 84 + Math.min(15, pts - cfg.scoringThreshold));
      }

      if (cfg.threePointExplosionEnabled && fg3m >= cfg.threePointThreshold) {
        pushAlert({
          id: `3pm:${pId}:${sg.eventId}`,
          category: "scoring",
          severity: fg3m >= cfg.threePointThreshold + 2 ? "epic" : "high",
          title: `Lluvia de ${fg3m} triples de ${pName}`,
          detail: `${fg3m}/${fg3a} desde el perímetro y ${pts} PTS · ${teamAbbr} ${gameCtx}`,
          badgeText: `${fg3m} Triples`,
          date: sgDate,
          entityType: "player",
          entityId: pId,
          entityName: pName,
          teamAbbr,
          eventId: sg.eventId,
          opponentAbbr: oppAbbr,
        }, 80);
      }

      if (cfg.assistExplosionEnabled && ast >= cfg.assistExplosionThreshold) {
        pushAlert({
          id: `ast:${pId}:${sg.eventId}`,
          category: "scoring",
          severity: ast >= cfg.assistExplosionThreshold + 4 ? "epic" : "high",
          title: `Festival de ${ast} asistencias de ${pName}`,
          detail: `${pts} PTS · ${ast} AST · ${tov} PER · ${teamAbbr} ${gameCtx}`,
          badgeText: `${ast} AST`,
          date: sgDate,
          entityType: "player",
          entityId: pId,
          entityName: pName,
          teamAbbr,
          eventId: sg.eventId,
          opponentAbbr: oppAbbr,
        }, 74);
      }

      if (cfg.reboundExplosionEnabled && reb >= cfg.reboundExplosionThreshold) {
        pushAlert({
          id: `reb:${pId}:${sg.eventId}`,
          category: "scoring",
          severity: reb >= cfg.reboundExplosionThreshold + 4 ? "epic" : "high",
          title: `Dominio en el rebote de ${pName}: ${reb} REB`,
          detail: `${oreb} ofensivos + ${Number(pl.dreb || Math.max(0, reb - oreb))} defensivos · ${pts} PTS · ${teamAbbr} ${gameCtx}`,
          badgeText: `${reb} REB`,
          date: sgDate,
          entityType: "player",
          entityId: pId,
          entityName: pName,
          teamAbbr,
          eventId: sg.eventId,
          opponentAbbr: oppAbbr,
        }, 73);
      }

      if (cfg.orebExplosionEnabled && oreb >= cfg.orebExplosionThreshold) {
        pushAlert({
          id: `oreb:${pId}:${sg.eventId}`,
          category: "scoring",
          severity: oreb >= cfg.orebExplosionThreshold + 3 ? "epic" : "high",
          title: `Recital en rebote ofensivo de ${pName}`,
          detail: `${oreb} rebotes ofensivos (${reb} REB totales) y ${pts} PTS · ${teamAbbr} ${gameCtx}`,
          badgeText: `${oreb} OREB`,
          date: sgDate,
          entityType: "player",
          entityId: pId,
          entityName: pName,
          teamAbbr,
          eventId: sg.eventId,
          opponentAbbr: oppAbbr,
        }, 66);
      }

      if (cfg.efficiencySniperEnabled && pts >= cfg.efficiencyMinPts && fga >= 8 && fgPct >= cfg.efficiencyMinFgPct) {
        pushAlert({
          id: `eff:${pId}:${sg.eventId}`,
          category: "scoring",
          severity: fgPct >= 85 && pts >= 30 ? "epic" : "high",
          title: `Puntería quirúrgica de ${pName} (${fgPct.toFixed(1)}% TC)`,
          detail: `${pts} PTS con ${fgm}/${fga} en tiros de campo · ${teamAbbr} ${gameCtx}`,
          badgeText: `${fgm}/${fga} (${fgPct.toFixed(0)}%)`,
          date: sgDate,
          entityType: "player",
          entityId: pId,
          entityName: pName,
          teamAbbr,
          eventId: sg.eventId,
          opponentAbbr: oppAbbr,
        }, 71);
      }

      if (cfg.cleanPlaymakerEnabled && tov === 0 && ast >= cfg.cleanPlaymakerMinAst && pts >= cfg.cleanPlaymakerMinPts) {
        pushAlert({
          id: `clean:${pId}:${sg.eventId}`,
          category: "scoring",
          severity: ast >= 12 ? "epic" : "high",
          title: `Dirección perfecta de ${pName}: ${ast} AST y 0 pérdidas`,
          detail: `${pts} PTS y ${ast} asistencias sin entregar ni un balón · ${teamAbbr} ${gameCtx}`,
          badgeText: `${ast} AST · 0 PER`,
          date: sgDate,
          entityType: "player",
          entityId: pId,
          entityName: pName,
          teamAbbr,
          eventId: sg.eventId,
          opponentAbbr: oppAbbr,
        }, 70);
      }

      const hitBlkWall = blk >= cfg.defenseMinBlk;
      const hitStlWall = stl >= cfg.defenseMinStl;
      const hitComboWall = stl >= cfg.defenseComboMinEach && blk >= cfg.defenseComboMinEach;
      if (cfg.defenseMilestoneEnabled && (hitBlkWall || hitStlWall || hitComboWall)) {
        const stocks = stl + blk;
        pushAlert({
          id: `def:${pId}:${sg.eventId}`,
          category: "defense",
          severity: stocks >= 8 || blk >= 6 || stl >= 6 ? "epic" : "high",
          title: `Muro defensivo de ${pName}`,
          detail: `${stl} robos y ${blk} tapones (${stocks} stocks) · ${pts} PTS · ${teamAbbr} ${gameCtx}`,
          badgeText: hitBlkWall && !hitStlWall ? `${blk} TAP` : hitStlWall && !hitBlkWall ? `${stl} ROB` : `${stl}R + ${blk}T`,
          date: sgDate,
          entityType: "player",
          entityId: pId,
          entityName: pName,
          teamAbbr,
          eventId: sg.eventId,
          opponentAbbr: oppAbbr,
        }, 78);
      }

      if (cfg.gameScoreMilestoneEnabled && gmSc >= cfg.gameScoreThreshold) {
        pushAlert({
          id: `gmsc:${pId}:${sg.eventId}`,
          category: "scoring",
          severity: gmSc >= cfg.gameScoreThreshold + 8 ? "epic" : "high",
          title: `Noche de MVP de ${pName} (${gmSc.toFixed(1)} GmSc)`,
          detail: `${pts} PTS · ${reb} REB · ${ast} AST · ${stl} ROB · ${blk} TAP · ${teamAbbr} ${gameCtx}`,
          badgeText: `${gmSc.toFixed(1)} GmSc`,
          date: sgDate,
          entityType: "player",
          entityId: pId,
          entityName: pName,
          teamAbbr,
          eventId: sg.eventId,
          opponentAbbr: oppAbbr,
        }, 82);
      }

      if (cfg.plusMinusMilestoneEnabled && pm >= cfg.plusMinusThreshold) {
        pushAlert({
          id: `pm:${pId}:${sg.eventId}`,
          category: "defense",
          severity: pm >= cfg.plusMinusThreshold + 10 ? "epic" : "high",
          title: `Impacto brutal en pista de ${pName}: +${pm}`,
          detail: `Balance de +${pm} con él en cancha (${pts} PTS, ${reb} REB, ${ast} AST) · ${teamAbbr} ${gameCtx}`,
          badgeText: `+${pm} (+/-)`,
          date: sgDate,
          entityType: "player",
          entityId: pId,
          entityName: pName,
          teamAbbr,
          eventId: sg.eventId,
          opponentAbbr: oppAbbr,
        }, 64);
      }
    }

    if (cfg.teamBlowoutEnabled) {
      for (const [abbrKey, tg] of [
        [sg.awayAbbr, sg.awayLog],
        [sg.homeAbbr, sg.homeLog],
      ]) {
        if (!tg) continue;
        const tmObj = teams.find((t) => t.abbreviation === abbrKey);
        const margin = Number(tg.differential || 0);
        const ptsFor = Number(tg.pointsFor || 0);
        if (tg.result === "W" && (margin >= cfg.teamMarginThreshold || ptsFor >= cfg.teamPointsThreshold)) {
          const isPtsHit = ptsFor >= cfg.teamPointsThreshold;
          const isMarginHit = margin >= cfg.teamMarginThreshold;
          const tmName = tmObj?.name || abbrKey;
          pushAlert({
            id: `tblow:${tmObj?.id || abbrKey}:${sg.eventId}`,
            category: "team",
            severity: margin >= cfg.teamMarginThreshold + 10 || ptsFor >= cfg.teamPointsThreshold + 10 ? "epic" : "high",
            title: isMarginHit
              ? `Exhibición colectiva de ${tmName}: +${margin} PTS`
              : `Festival ofensivo de ${tmName}: ${ptsFor} PTS`,
            detail: `Victoria ${tg.pointsFor}-${tg.pointsAgainst} ${tg.isHome ? "vs" : "@"} ${tg.opponentAbbr}${isPtsHit ? ` (${ptsFor} PTS anotados)` : ""} · ${compTag}.`,
            badgeText: isMarginHit ? `+${margin} DIF` : `${ptsFor} PTS`,
            date: sgDate,
            entityType: "team",
            entityId: tmObj?.id || abbrKey,
            entityName: tmName,
            teamAbbr: abbrKey,
            eventId: sg.eventId,
            opponentAbbr: tg.opponentAbbr,
          }, 72);
        }
      }
    }
  }

  if (
    cfg.heroicBuzzerEnabled ||
    cfg.heroicOtTieEnabled ||
    cfg.heroicGameWinnerEnabled ||
    cfg.heroicLongRangeEnabled
  ) {
    try {
      const heroicSeasonToken = seasonLabel === "2025-26" ? "2026" : "2027";
      const heroicResp = await getLeagueHeroicShots(heroicSeasonToken, false);
      const heroicItems = Array.isArray(heroicResp?.items) ? heroicResp.items : [];
      for (const hc of heroicItems) {
        const hcDate = String(hc.date || "").slice(0, 10);
        if (hcDate !== selectedDate) continue;
        const shotType = String(hc.shotType || "");
        const clockSec = Number.isFinite(Number(hc.clockSeconds)) ? Number(hc.clockSeconds) : parseClockSec(hc.clock);
        const distFt = Number(hc.shotDistance ?? hc.shotDistanceFt ?? 0);
        const actionEs = translateHeroicShotActionCompactEs(String(hc.description || ""));
        const heroicPlayerName =
          seasonData?.playersById?.get(String(hc.playerId || ""))?.name || hc.playerName;

        if (shotType === "buzzer_beater" && cfg.heroicBuzzerEnabled) {
          pushAlert({
            id: `heroic:bb:${hc.id}`,
            category: "heroic",
            severity: "epic",
            title: `Buzzer Beater (0.0s) de ${heroicPlayerName}`,
            detail: `${hc.teamAbbr} ${hc.finalScoreTeam}-${hc.finalScoreOpp} vs ${hc.opponentAbbr} (${hc.periodLabel}): ${actionEs}`,
            badgeText: "⚡ Buzzer Beater",
            date: hcDate,
            entityType: "player",
            entityId: hc.playerId || hc.teamId,
            entityName: heroicPlayerName,
            teamAbbr: hc.teamAbbr,
            eventId: hc.gameId,
            opponentAbbr: hc.opponentAbbr,
          }, 98);
        } else if (shotType === "ot_tie_buzzer" && cfg.heroicOtTieEnabled) {
          pushAlert({
            id: `heroic:ot:${hc.id}`,
            category: "heroic",
            severity: "epic",
            title: `Empate sobre la bocina de ${heroicPlayerName}`,
            detail: `${hc.teamAbbr} ${hc.finalScoreTeam}-${hc.finalScoreOpp} vs ${hc.opponentAbbr} (${hc.periodLabel}): ${actionEs}`,
            badgeText: "⏱️ Empate OT",
            date: hcDate,
            entityType: "player",
            entityId: hc.playerId || hc.teamId,
            entityName: heroicPlayerName,
            teamAbbr: hc.teamAbbr,
            eventId: hc.gameId,
            opponentAbbr: hc.opponentAbbr,
          }, 95);
        } else if (
          shotType === "game_winner" &&
          cfg.heroicGameWinnerEnabled &&
          clockSec <= cfg.heroicGameWinnerMaxSec
        ) {
          pushAlert({
            id: `heroic:gw:${hc.id}`,
            category: "heroic",
            severity: "epic",
            title: `Game Winner (${hc.clock}) de ${heroicPlayerName}`,
            detail: `${hc.teamAbbr} ${hc.finalScoreTeam}-${hc.finalScoreOpp} vs ${hc.opponentAbbr} (${hc.periodLabel}): ${actionEs}`,
            badgeText: `🎯 GW ${hc.clock}`,
            date: hcDate,
            entityType: "player",
            entityId: hc.playerId || hc.teamId,
            entityName: heroicPlayerName,
            teamAbbr: hc.teamAbbr,
            eventId: hc.gameId,
            opponentAbbr: hc.opponentAbbr,
          }, 94);
        }

        if (cfg.heroicLongRangeEnabled && distFt >= cfg.heroicLongRangeMinFt) {
          pushAlert({
            id: `heroic:dist:${hc.id}`,
            category: "heroic",
            severity: "epic",
            title: `Lanzamiento heroico desde ${distFt.toFixed(1)} ft de ${heroicPlayerName}`,
            detail: `${hc.teamAbbr} vs ${hc.opponentAbbr} (${hc.clock} · ${hc.periodLabel}): ${actionEs}`,
            badgeText: `📏 ${distFt.toFixed(0)} ft`,
            date: hcDate,
            entityType: "player",
            entityId: hc.playerId || hc.teamId,
            entityName: heroicPlayerName,
            teamAbbr: hc.teamAbbr,
            eventId: hc.gameId,
            opponentAbbr: hc.opponentAbbr,
          }, 93);
        }
      }
    } catch {
      // Non-fatal if heroic snapshot unavailable
    }
  }

  const prioritySet = new Set(Array.isArray(cfg.priorityTriggerKeys) ? cfg.priorityTriggerKeys : []);
  const isPriorityAlert = (item) => Boolean(item?.triggerKey && prioritySet.has(item.triggerKey));
  const severityRank = { epic: 3, high: 2, info: 1 };

  const filteredBySeverity = alerts.filter((n) => {
    if (cfg.minSeverity === "epic") return n.severity === "epic";
    if (cfg.minSeverity === "high") return n.severity === "epic" || n.severity === "high";
    return true;
  });

  filteredBySeverity.sort((a, b) => {
    const prioFlagA = isPriorityAlert(a) ? 1 : 0;
    const prioFlagB = isPriorityAlert(b) ? 1 : 0;
    if (prioFlagA !== prioFlagB) return prioFlagB - prioFlagA;
    const immA = a.isImminent ? 0 : 1;
    const immB = b.isImminent ? 0 : 1;
    if (immA !== immB) return immB - immA;
    const sevCmp = (severityRank[b.severity] || 0) - (severityRank[a.severity] || 0);
    if (sevCmp !== 0) return sevCmp;
    const prioCmp = Number(b._priority || 0) - Number(a._priority || 0);
    if (prioCmp !== 0) return prioCmp;
    return a.title.localeCompare(b.title);
  });

  const cleanAlerts = filteredBySeverity.map((item) => {
    const { _priority, ...rest } = item;
    return rest;
  });

  return {
    enabled: true,
    selectedDate,
    latestDate,
    seasonLabel,
    isLatestDate,
    generatedAt: (new Date()).toISOString(),
    alerts: cleanAlerts,
    summary: {
      total: cleanAlerts.length,
      epicCount: cleanAlerts.filter((n) => n.severity === "epic").length,
      highCount: cleanAlerts.filter((n) => n.severity === "high").length,
      infoCount: cleanAlerts.filter((n) => n.severity === "info").length,
      imminentCount: cleanAlerts.filter((n) => Boolean(n.isImminent)).length,
      recordsCount: cleanAlerts.filter((n) => n.category === "record").length,
      streaksCount: cleanAlerts.filter((n) => n.category === "streak").length,
    },
    groupingPolicy: {
      dedupePlayerGame: Boolean(cfg.dedupePlayerGame),
      noGroupTriggerKeys: Array.isArray(cfg.noGroupTriggerKeys) ? [...cfg.noGroupTriggerKeys] : [],
      priorityTriggerKeys: Array.isArray(cfg.priorityTriggerKeys) ? [...cfg.priorityTriggerKeys] : [],
      groupingPriorityOrder: sanitizeGroupingPriorityOrder(cfg.groupingPriorityOrder),
    },
  };
}

export {
  getGameDayAlertsPayload,
  getMilestoneNotificationsPayload,
  getMilestoneNotificationsSeasonCounts,
  getMilestoneNotificationsNbaAvgThresholds,
  resolveMilestoneNotificationsConfigWithNbaAvg,
};
