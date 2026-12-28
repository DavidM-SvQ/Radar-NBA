// @ts-nocheck
import { NBA_TEAMS_MAP } from "../../utils/teamLogos.ts";
import { readNbaBiosSnapshotFromDisk } from "../nbaSnapshotStore.ts";
import { enrichBiosWithEspnRosters } from "../seasonAwardsService.ts";
import { executeWithCircuitBreaker, identifyProviderFromUrl, isCircuitOpen } from "../circuitBreaker.ts";
import { STATIC_SCHEDULE_2027 } from "../../utils/staticSchedule.ts";
import {
  TEAM_STREAK_METRIC_MAP,
  compareRuleThreshold,
  formatDynamicNumericValue,
  isBinaryStreakMetric,
  normalizeAutoStreaksConfig,
  quantizeDynamicThreshold,
} from "../../utils/autoStreaksConfig.ts";
import { STREAK_METRIC_OPTIONS } from "../../utils/streakMetricsCatalog.ts";

const UNIFIED_PLAYER_STREAK_METRIC_MAP = new Map(STREAK_METRIC_OPTIONS.map((m) => [m.id, m]));
const UNIFIED_PLAYER_STREAK_PRIORITY = [
  "tripleDouble",
  "doubleDouble",
  "points",
  "pra",
  "ptsReb",
  "ptsAst",
  "fg3m",
  "assists",
  "rebounds",
  "stocks",
  "steals",
  "blocks",
];
const UNIFIED_PLAYER_STREAK_PRIORITY_RANK = new Map(
  UNIFIED_PLAYER_STREAK_PRIORITY.map((id, idx) => [id, idx])
);

function compileUnifiedPlayerStreakRules(autoStreaksCfg, optionalBellMinGames = 0) {
  const bellFloor = Number(optionalBellMinGames || 0);
  return (autoStreaksCfg?.rules || [])
    .filter(
      (r) =>
        r.enabled &&
        r.entityType === "player" &&
        r.isPositive &&
        (UNIFIED_PLAYER_STREAK_PRIORITY_RANK.has(r.metricId) || r.isCustom)
    )
    .map((rule) => {
      const metricDef = UNIFIED_PLAYER_STREAK_METRIC_MAP.get(rule.metricId);
      if (!metricDef) return null;
      const baseRequiredGames =
        rule.minGamesOverride && rule.minGamesOverride >= 2
          ? rule.minGamesOverride
          : autoStreaksCfg.minStreakGames;
      const requiredGames = bellFloor > 0 ? Math.max(baseRequiredGames, bellFloor) : baseRequiredGames;
      const cleanUnit = (rule.unit || metricDef.unit || "").trim();
      const passesGuards = (game) => {
        if (rule.minMinutes && rule.minMinutes > 0 && Number(game.minutes || 0) < rule.minMinutes) {
          return false;
        }
        if (rule.minAttempts && rule.minAttempts > 0) {
          if (rule.metricId === "fg3Pct" || rule.metricId === "fg3m") {
            if (Number(game.fg3a || 0) < rule.minAttempts) return false;
          } else if (rule.metricId === "ftPct" || rule.metricId === "ftm") {
            if (Number(game.fta || 0) < rule.minAttempts) return false;
          } else if (rule.metricId === "fg2Pct" || rule.metricId === "fg2m") {
            if (Math.max(0, Number(game.fga || 0) - Number(game.fg3a || 0)) < rule.minAttempts) return false;
          } else if (Number(game.fga || 0) < rule.minAttempts) {
            return false;
          }
        } else if (metricDef.qualifies && !metricDef.qualifies(game)) {
          return false;
        }
        return true;
      };
      const valFn = (game) => metricDef.getValue(game);
      const checkFn = (game) => {
        if (!passesGuards(game)) return false;
        const v = valFn(game);
        return Number.isFinite(v) && compareRuleThreshold(v, rule.operator, rule.threshold);
      };
      const isUpperBound = rule.operator === "lte" || rule.operator === "lt";
      const isBinary = isBinaryStreakMetric(rule.metricId);
      const formatCompactLabel = (exactThr) => {
        if (rule.metricId === "tripleDouble") return "Triple-Doble";
        if (rule.metricId === "doubleDouble") return "Doble-Doble";
        const isSigned = rule.metricId === "plusMinus";
        const valStr = formatDynamicNumericValue(exactThr, isSigned);
        if (cleanUnit === "%") {
          const sym = isUpperBound ? "≤" : "≥";
          return `${sym}${valStr}% ${rule.metricLabel}`;
        }
        if (rule.operator === "lte") return `≤${valStr} ${cleanUnit || rule.metricLabel}`;
        if (rule.operator === "lt") return `<${valStr} ${cleanUnit || rule.metricLabel}`;
        if (rule.operator === "gt") return `>${valStr} ${cleanUnit || rule.metricLabel}`;
        return `${valStr}+ ${cleanUnit || rule.metricLabel}`;
      };
      const computeExactLabelFromVals = (vals) => {
        if (isBinary || !Array.isArray(vals) || vals.length === 0) {
          return formatCompactLabel(rule.threshold);
        }
        const rawExt = isUpperBound ? Math.max(...vals) : Math.min(...vals);
        const exactThr = isUpperBound
          ? Math.min(rule.threshold, quantizeDynamicThreshold(rawExt, rule.metricId, rule.operator))
          : Math.max(rule.threshold, quantizeDynamicThreshold(rawExt, rule.metricId, rule.operator));
        return formatCompactLabel(exactThr);
      };
      return {
        rule,
        unit: cleanUnit || rule.metricLabel,
        step: metricDef.step ?? 1,
        baseRequiredGames,
        requiredGames,
        priority: UNIFIED_PLAYER_STREAK_PRIORITY_RANK.get(rule.metricId) ?? 50,
        isUpperBound,
        isBinary,
        val: valFn,
        check: checkFn,
        formatCompactLabel,
        computeExactLabelFromVals,
      };
    })
    .filter((x) => x !== null)
    .sort((a, b) => a.priority - b.priority);
}

const UNIFIED_STREAK_PRESTIGE_MULTIPLIER = {
  tripleDouble: 4.5,
  doubleDouble: 2.1,
  points: 1.25,
  assists: 1.15,
  fg3m: 1.15,
  rebounds: 0.95,
  pra: 0.9,
  ptsReb: 0.86,
  ptsAst: 0.86,
  stocks: 0.8,
  steals: 0.7,
  blocks: 0.7,
  team_diff: 1.2,
  team_net_rtg: 1.2,
  team_pts_for: 1.1,
  team_pts_against: 1.1,
  team_off_rtg: 1.05,
  team_def_rtg: 1.05,
  team_fg3m: 1.0,
  team_fgPct: 1.0,
  team_fg3Pct: 0.95,
  team_ast: 0.95,
  team_reb: 0.95,
  team_tov: 0.9,
  team_oreb: 0.85,
  team_stl: 0.85,
  team_blk: 0.85,
};

function getUnifiedStreakPrestigeMultiplier(metricId) {
  return UNIFIED_STREAK_PRESTIGE_MULTIPLIER[String(metricId || "")] ?? 1.0;
}

const UNIFIED_TEAM_EXTRA_STREAK_PRIORITY = [
  "team_diff",
  "team_net_rtg",
  "team_pts_for",
  "team_pts_against",
  "team_off_rtg",
  "team_def_rtg",
  "team_fg3m",
  "team_fgPct",
  "team_fg3Pct",
  "team_ast",
  "team_reb",
  "team_tov",
  "team_oreb",
  "team_stl",
  "team_blk",
];
const UNIFIED_TEAM_EXTRA_STREAK_PRIORITY_RANK = new Map(
  UNIFIED_TEAM_EXTRA_STREAK_PRIORITY.map((id, idx) => [id, idx])
);

function compileUnifiedTeamExtraStreakRules(autoStreaksCfg, optionalBellMinGames = 0) {
  const bellFloor = Number(optionalBellMinGames || 0);
  return (autoStreaksCfg?.rules || [])
    .filter(
      (r) =>
        r.enabled &&
        r.entityType === "team" &&
        r.isPositive &&
        r.metricId !== "team_win" &&
        r.metricId !== "team_loss" &&
        (UNIFIED_TEAM_EXTRA_STREAK_PRIORITY_RANK.has(r.metricId) || r.isCustom)
    )
    .map((rule) => {
      const metricDef = TEAM_STREAK_METRIC_MAP.get(rule.metricId);
      if (!metricDef || metricDef.isBinary) return null;
      const baseRequiredGames =
        rule.minGamesOverride && rule.minGamesOverride >= 2
          ? rule.minGamesOverride
          : autoStreaksCfg.minStreakGames;
      const requiredGames = bellFloor > 0 ? Math.max(baseRequiredGames, bellFloor) : baseRequiredGames;
      const cleanUnit = (rule.unit || metricDef.unit || "").trim();
      const valFn = (game) => metricDef.getValue(game);
      const checkFn = (game) => {
        const v = valFn(game);
        return Number.isFinite(v) && compareRuleThreshold(v, rule.operator, rule.threshold);
      };
      const isUpperBound = rule.operator === "lte" || rule.operator === "lt";
      const formatCompactLabel = (exactThr) => {
        const isSigned = rule.metricId === "team_diff" || rule.metricId === "team_net_rtg";
        const valStr = formatDynamicNumericValue(exactThr, isSigned);
        if (rule.metricId === "team_pts_against") {
          return isUpperBound ? `≤${valStr} PTS recibidos` : `${valStr}+ PTS recibidos`;
        }
        if (rule.metricId === "team_pts_for") {
          return isUpperBound ? `≤${valStr} PTS anotados` : `${valStr}+ PTS anotados`;
        }
        if (rule.metricId === "team_diff") {
          return isUpperBound ? `≤${valStr} PTS margen` : `${valStr} PTS margen`;
        }
        if (rule.metricId === "team_net_rtg") {
          return isUpperBound ? `≤${valStr} NetRtg` : `${valStr} NetRtg`;
        }
        if (rule.metricId === "team_off_rtg") {
          return isUpperBound ? `≤${valStr} OffRtg` : `${valStr}+ OffRtg`;
        }
        if (rule.metricId === "team_def_rtg") {
          return isUpperBound ? `≤${valStr} DefRtg` : `${valStr}+ DefRtg`;
        }
        if (cleanUnit === "%") {
          const sym = isUpperBound ? "≤" : "≥";
          const shortTag =
            rule.metricId === "team_fgPct"
              ? "TC"
              : rule.metricId === "team_fg3Pct"
              ? "3P"
              : rule.metricLabel;
          return `${sym}${valStr}% ${shortTag}`;
        }
        if (rule.operator === "lte") return `≤${valStr} ${cleanUnit || rule.metricLabel}`;
        if (rule.operator === "lt") return `<${valStr} ${cleanUnit || rule.metricLabel}`;
        if (rule.operator === "gt") return `>${valStr} ${cleanUnit || rule.metricLabel}`;
        return `${valStr}+ ${cleanUnit || rule.metricLabel}`;
      };
      const computeExactLabelFromVals = (vals) => {
        if (!Array.isArray(vals) || vals.length === 0) {
          return formatCompactLabel(rule.threshold);
        }
        const rawExt = isUpperBound ? Math.max(...vals) : Math.min(...vals);
        const exactThr = isUpperBound
          ? Math.min(rule.threshold, quantizeDynamicThreshold(rawExt, rule.metricId, rule.operator))
          : Math.max(rule.threshold, quantizeDynamicThreshold(rawExt, rule.metricId, rule.operator));
        return formatCompactLabel(exactThr);
      };
      return {
        rule,
        unit: cleanUnit || metricDef.shortLabel || rule.metricLabel,
        step: metricDef.step ?? 1,
        baseRequiredGames,
        requiredGames,
        priority: UNIFIED_TEAM_EXTRA_STREAK_PRIORITY_RANK.get(rule.metricId) ?? 50,
        isUpperBound,
        isBinary: false,
        val: valFn,
        check: checkFn,
        formatCompactLabel,
        computeExactLabelFromVals,
      };
    })
    .filter((x) => x !== null)
    .sort((a, b) => a.priority - b.priority);
}

function evaluateBestDynamicPlayerStreak(gamesDesc, sr) {
  if (!Array.isArray(gamesDesc) || gamesDesc.length < sr.requiredGames) return null;
  const prestigeMult = getUnifiedStreakPrestigeMultiplier(sr.rule?.metricId);

  if (sr.isBinary) {
    const vals = [];
    for (const gItem of gamesDesc) {
      if (sr.check(gItem)) vals.push(sr.val(gItem));
      else break;
    }
    const run = vals.length;
    if (run < sr.requiredGames) return null;
    return {
      run,
      exactThreshold: sr.rule.threshold,
      vals,
      importanceScore: run * prestigeMult,
    };
  }

  const vals = [];
  const extrema = [];
  let runningExt = 0;

  for (let i = 0; i < gamesDesc.length; i++) {
    const gItem = gamesDesc[i];
    if (!sr.check(gItem)) break;
    const v = sr.val(gItem);
    if (!Number.isFinite(v)) break;
    vals.push(v);
    if (i === 0) {
      runningExt = v;
    } else {
      runningExt = sr.isUpperBound ? Math.max(runningExt, v) : Math.min(runningExt, v);
    }
    const quantized = quantizeDynamicThreshold(runningExt, sr.rule.metricId, sr.rule.operator);
    const clamped = sr.isUpperBound
      ? Math.min(sr.rule.threshold, quantized)
      : Math.max(sr.rule.threshold, quantized);
    extrema.push(clamped);
  }

  const maxCount = vals.length;
  if (maxCount < sr.requiredGames) return null;

  const step = Number(sr.step || 1);
  const normScale = Math.max(Math.abs(Number(sr.rule.threshold || 0)), step * 3, 1);

  let best = null;
  for (let len = sr.requiredGames; len <= maxCount; len++) {
    const exactThreshold = extrema[len - 1];
    if (len < maxCount && extrema[len] === exactThreshold) continue;
    const excess = sr.isUpperBound
      ? Math.max(0, sr.rule.threshold - exactThreshold)
      : Math.max(0, exactThreshold - sr.rule.threshold);
    const difficultyBonus = excess / normScale;
    const importanceScore = len * prestigeMult * (1 + 0.9 * difficultyBonus);

    if (
      !best ||
      importanceScore > best.importanceScore + 1e-6 ||
      (Math.abs(importanceScore - best.importanceScore) <= 1e-6 &&
        (sr.isUpperBound
          ? exactThreshold < best.exactThreshold
          : exactThreshold > best.exactThreshold))
    ) {
      best = {
        run: len,
        exactThreshold,
        vals: vals.slice(0, len),
        importanceScore,
      };
    }
  }

  return best;
}

function getUnifiedTeamWinLossStreakConfig(autoStreaksCfg, optionalBellMinGames = 0) {
  const bellFloor = Number(optionalBellMinGames || 0);
  const winRule = (autoStreaksCfg?.rules || []).find((r) => r.entityType === "team" && r.metricId === "team_win");
  const lossRule = (autoStreaksCfg?.rules || []).find((r) => r.entityType === "team" && r.metricId === "team_loss");
  const winEnabled = winRule ? Boolean(winRule.enabled) : true;
  const lossEnabled = lossRule ? Boolean(lossRule.enabled) : false;
  const winBaseMin =
    winRule?.minGamesOverride && winRule.minGamesOverride >= 2
      ? winRule.minGamesOverride
      : autoStreaksCfg.minStreakGames;
  const lossBaseMin =
    lossRule?.minGamesOverride && lossRule.minGamesOverride >= 2
      ? lossRule.minGamesOverride
      : autoStreaksCfg.minStreakGames;
  return {
    winEnabled,
    lossEnabled,
    winBaseMin,
    lossBaseMin,
    winRequiredGames: bellFloor > 0 ? Math.max(winBaseMin, bellFloor) : winBaseMin,
    lossRequiredGames: bellFloor > 0 ? Math.max(lossBaseMin, bellFloor) : lossBaseMin,
  };
}

function evaluateBrokenCareerHighs(game, chBase, notifCfg) {
  const broken = [];
  if (!chBase?.hasHistoricalSnapshot || chBase.priorCareerGp < notifCfg.careerHighMinGames) {
    return broken;
  }
  const pts = Number(game.points || 0);
  const reb = Number(game.rebounds || 0);
  const ast = Number(game.assists || 0);
  const fg3m = Number(game.fg3m || 0);
  const stl = Number(game.steals || 0);
  const blk = Number(game.blocks || 0);
  if (pts >= notifCfg.careerHighMinPts && pts > chBase.priorHighs.pts) {
    broken.push({ label: "PTS", metricKey: "points", val: pts, prev: chBase.priorHighs.pts, name: "puntos" });
  }
  if (reb >= notifCfg.careerHighMinReb && reb > chBase.priorHighs.reb) {
    broken.push({ label: "REB", metricKey: "rebounds", val: reb, prev: chBase.priorHighs.reb, name: "rebotes" });
  }
  if (ast >= notifCfg.careerHighMinAst && ast > chBase.priorHighs.ast) {
    broken.push({ label: "AST", metricKey: "assists", val: ast, prev: chBase.priorHighs.ast, name: "asistencias" });
  }
  if (fg3m >= notifCfg.careerHighMin3pm && fg3m > chBase.priorHighs.fg3m) {
    broken.push({ label: "3PM", metricKey: "fg3m", val: fg3m, prev: chBase.priorHighs.fg3m, name: "triples" });
  }
  if (stl >= notifCfg.careerHighMinStlBlk && stl > chBase.priorHighs.stl) {
    broken.push({ label: "ROB", metricKey: "stocks", val: stl, prev: chBase.priorHighs.stl, name: "robos" });
  }
  if (blk >= notifCfg.careerHighMinStlBlk && blk > chBase.priorHighs.blk) {
    broken.push({ label: "TAP", metricKey: "stocks", val: blk, prev: chBase.priorHighs.blk, name: "tapones" });
  }
  return broken;
}

function parseHeroicClockSecondsSafe(hc) {
  if (Number.isFinite(Number(hc?.clockSeconds))) return Number(hc.clockSeconds);
  const clean = String(hc?.clock || "").trim().replace(/s$/i, "");
  const m = clean.match(/^(\d+):(\d+(?:\.\d+)?)$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const n = Number(clean);
  return Number.isFinite(n) ? n : 99;
}

function isHeroicClincherWithinAdminWindow(hc, notifCfg) {
  if (!hc) return false;
  if (hc.shotType === "buzzer_beater") return true;
  if (hc.shotType === "game_winner") {
    const maxSec = Number(notifCfg?.heroicGameWinnerMaxSec ?? 10);
    return parseHeroicClockSecondsSafe(hc) <= maxSec;
  }
  return false;
}

function isSnapshotOnlyRuntime() {
  return Boolean(process.env.VERCEL) || process.env.NBA_SNAPSHOT_ONLY === "1";
}
const staticScheduleByGameId = new Map(STATIC_SCHEDULE_2027.map((s) => [s.gameId, s]));
const NBA_STATS_HEADERS = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36", Referer: "https://www.nba.com/", Origin: "https://www.nba.com", Accept: "application/json, text/plain, */*", "x-nba-stats-origin": "stats", "x-nba-stats-token": "true", "Accept-Language": "en-US,en;q=0.9" };
const EAST_TEAM_ABBRS = new Set(["ATL", "BOS", "BKN", "CHA", "CHI", "CLE", "DET", "IND", "MIA", "MIL", "NYK", "ORL", "PHI", "TOR", "WAS"]);
const jsonCache = new Map();
const jsonInflight = new Map();
function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}
function round2(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}
function meanNums(arr) {
  if (arr.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  return sum / arr.length;
}
function stdDevNums(arr) {
  if (arr.length < 2) return 0;
  const avg = meanNums(arr);
  let sq = 0;
  for (let i = 0; i < arr.length; i++) {
    const d = arr[i] - avg;
    sq += d * d;
  }
  return Math.sqrt(sq / arr.length);
}
function toPct100(raw) {
  const n = Number(raw) || 0;
  if (n === 0) return 0;
  if (Math.abs(n) <= 1.5) return round1(n * 100);
  return round1(n);
}
function normalizeText(str) {
  return (str || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}
function normalizeEspnAbbr(raw) {
  const up = (raw || "").trim().toUpperCase();
  const map = { GS: "GSW", NY: "NYK", NO: "NOP", SA: "SAS", UTAH: "UTA", WSH: "WAS" };
  return map[up] || up;
}
function getShortTeamName(abbr, fullName) {
  const meta = NBA_TEAMS_MAP[abbr];
  if (meta) {
    if (abbr === "POR") return "Trail Blazers";
    const parts2 = meta.name.split(" ");
    return parts2[parts2.length - 1] || meta.name;
  }
  const clean = (fullName || abbr).trim();
  const parts = clean.split(" ");
  return parts[parts.length - 1] || clean;
}
async function cachedFetchJson(url, ttlMs = 5 * 60 * 1e3, headers = {}, timeoutMs = 12e3, forceRefresh = false) {
  if (!forceRefresh) {
    const hit = jsonCache.get(url);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.value;
    }
  }
  const inflight = jsonInflight.get(url);
  if (inflight && !forceRefresh) {
    return inflight;
  }
  const provider = identifyProviderFromUrl(url);
  const p = executeWithCircuitBreaker(
    provider,
    async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, { headers, signal: controller.signal });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} fetching ${url}`);
        }
        const data = await res.json();
        jsonCache.set(url, { expiresAt: Date.now() + ttlMs, value: data });
        return data;
      } finally {
        clearTimeout(timer);
      }
    },
    (err) => {
      const staleHit = jsonCache.get(url);
      if (staleHit) {
        console.log(`[CircuitBreaker Fallback] Sirviendo caché stale para ${url} debido a: ${err.message}`);
        return staleHit.value;
      }
      throw err;
    }
  );
  jsonInflight.set(url, p);
  try {
    return await p;
  } finally {
    jsonInflight.delete(url);
  }
}
function parseNbaResultSet(raw) {
  const rs = Array.isArray(raw?.resultSets) ? raw.resultSets[0] : raw?.resultSet;
  if (!rs || !Array.isArray(rs.headers) || !Array.isArray(rs.rowSet)) {
    return [];
  }
  const headers = rs.headers;
  const rows = rs.rowSet;
  const out = new Array(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const obj = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = r[j];
    }
    out[i] = obj;
  }
  return out;
}
function computeHollingerGameScore(s) {
  return round1(s.pts + 0.4 * s.fgm - 0.7 * s.fga - 0.4 * (s.fta - s.ftm) + 0.7 * s.oreb + 0.3 * s.dreb + s.stl + 0.7 * s.ast + 0.7 * s.blk - 0.4 * s.pf - s.tov);
}
function parseMatchupField(matchupRaw, selfAbbr) {
  const str = String(matchupRaw || "").trim();
  if (str.includes("@")) {
    const parts = str.split("@").map((s) => s.trim().toUpperCase());
    return { isHome: false, opponentAbbr: parts[1] || selfAbbr };
  }
  if (/vs\.?/i.test(str)) {
    const parts = str.split(/vs\.?/i).map((s) => s.trim().toUpperCase());
    return { isHome: true, opponentAbbr: parts[1] || selfAbbr };
  }
  return { isHome: true, opponentAbbr: "NBA" };
}
function diffDaysIso(olderIso, newerIso) {
  const a = Date.parse(`${olderIso.slice(0, 10)}T12:00:00Z`);
  const b = Date.parse(`${newerIso.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  const days = Math.round((b - a) / (24 * 60 * 60 * 1e3)) - 1;
  return Math.max(0, days);
}
let cachedBios = null;
async function getPlayerBiosMap(forceRefresh = false, options: any = {}) {
  const forceLive = Boolean(options?.forceLiveStats);
  if (!forceRefresh && !forceLive && cachedBios && cachedBios.expiresAt > Date.now()) {
    return cachedBios.map;
  }
  const map = new Map();
  const biosList = readNbaBiosSnapshotFromDisk();
  if (biosList?.length) {
    for (const b of biosList) {
      if (b?.id) {
        map.set(b.id, { ...b });
      }
    }
  }
  if ((isSnapshotOnlyRuntime() || (!forceLive && map.size >= 250 && isCircuitOpen("nba_stats"))) && !forceLive) {
    cachedBios = { expiresAt: Date.now() + 60 * 60 * 1e3, map };
    return map;
  }
  const bioTimeoutMs = map.size >= 250 && !forceLive ? 5500 : 12e3;
  const need2026Live = forceLive || map.size < 450;
  const requests = [];
  if (need2026Live) {
    requests.push(cachedFetchJson("https://stats.nba.com/stats/playerindex?College=&Country=&DraftPick=&DraftRound=&DraftYear=&Height=&Historical=0&LeagueID=00&Season=2025-26&SeasonType=Regular%20Season&TeamID=0&Weight=", 6 * 60 * 60 * 1e3, NBA_STATS_HEADERS, bioTimeoutMs, forceRefresh || forceLive));
  }
  requests.push(cachedFetchJson("https://stats.nba.com/stats/playerindex?College=&Country=&DraftPick=&DraftRound=&DraftYear=&Height=&Historical=0&LeagueID=00&Season=2026-27&SeasonType=Regular%20Season&TeamID=0&Weight=", 60 * 60 * 1e3, NBA_STATS_HEADERS, bioTimeoutMs, forceRefresh || forceLive));
  const settledList = await Promise.allSettled(requests);
  let statsRowsParsed = 0;
  for (const settled of settledList) {
    if (settled.status !== "fulfilled") continue;
    const rows = parseNbaResultSet(settled.value);
    for (const r of rows) {
      const id = String(r.PERSON_ID || "").trim();
      if (!id) continue;
      statsRowsParsed++;
      const prev = map.get(id);
      const first = String(r.PLAYER_FIRST_NAME || "").trim();
      const last = String(r.PLAYER_LAST_NAME || "").trim();
      const name = [first, last].filter(Boolean).join(" ").trim();
      const teamAbbr = String(r.TEAM_ABBREVIATION || "").trim().toUpperCase();
      const teamId = String(r.TEAM_ID || "").trim() || NBA_TEAMS_MAP[teamAbbr]?.id || "";
      const fromYear = Number(r.FROM_YEAR) || prev?.fromYear;
      const draftYear = Number(r.DRAFT_YEAR) || prev?.draftYear;
      map.set(id, { id, name: name || prev?.name || id, teamId, teamAbbr: teamAbbr || "NBA", position: String(r.POSITION || prev?.position || "G-F").trim() || "G-F", jersey: String(r.JERSEY_NUMBER ?? prev?.jersey ?? "").trim(), height: String(r.HEIGHT || prev?.height || "").trim(), country: String(r.COUNTRY || prev?.country || "").trim(), ...(prev?.birthYear ? { birthYear: prev.birthYear } : {}), ...(fromYear ? { fromYear } : {}), ...(draftYear ? { draftYear } : {}), ...(typeof prev?.experienceYears === "number" ? { experienceYears: prev.experienceYears } : {}) });
    }
  }
  if (forceLive) {
    await enrichBiosWithEspnRosters(map, { forceRefresh: true, updateActiveTeams: statsRowsParsed === 0, timeoutMs: 6e3 });
  }
  cachedBios = { expiresAt: Date.now() + 60 * 60 * 1e3, map };
  return map;
}

function formatUtcToEasternDateIso(utcIso?: string): string {
  if (!utcIso) return "";
  const dt = new Date(utcIso);
  if (Number.isNaN(dt.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(dt);
  } catch {
    return "";
  }
}
function formatUtcToMadridTime(utcIso?: string): string | undefined {
  if (!utcIso) return undefined;
  const dt = new Date(utcIso);
  if (Number.isNaN(dt.getTime())) return undefined;
  try {
    return new Intl.DateTimeFormat("es-ES", {
      timeZone: "Europe/Madrid",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(dt);
  } catch {
    return undefined;
  }
}

export {
  UNIFIED_PLAYER_STREAK_METRIC_MAP,
  UNIFIED_PLAYER_STREAK_PRIORITY,
  UNIFIED_PLAYER_STREAK_PRIORITY_RANK,
  compileUnifiedPlayerStreakRules,
  compileUnifiedTeamExtraStreakRules,
  getUnifiedStreakPrestigeMultiplier,
  evaluateBestDynamicPlayerStreak,
  getUnifiedTeamWinLossStreakConfig,
  evaluateBrokenCareerHighs,
  parseHeroicClockSecondsSafe,
  isHeroicClincherWithinAdminWindow,
  isSnapshotOnlyRuntime,
  staticScheduleByGameId,
  NBA_STATS_HEADERS,
  EAST_TEAM_ABBRS,
  round1,
  round2,
  meanNums,
  stdDevNums,
  toPct100,
  normalizeText,
  normalizeEspnAbbr,
  getShortTeamName,
  cachedFetchJson,
  parseNbaResultSet,
  computeHollingerGameScore,
  parseMatchupField,
  diffDaysIso,
  getPlayerBiosMap,
  formatUtcToEasternDateIso,
  formatUtcToMadridTime,
};
