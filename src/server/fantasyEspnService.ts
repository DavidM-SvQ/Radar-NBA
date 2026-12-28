// @ts-nocheck
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { OFFICIAL_LEAGUE_RULES, normalizePlayerLookupKey } from "../utils/fantasyScoring.ts";
import { STATIC_SCHEDULE_2027, buildAllSeasonFantasyWeeks, buildWeeklyWindowsFromSchedule, getEasternTodayIso } from "../utils/staticSchedule.ts";
import { translateMedicalDetailEs } from "./scoutingEngine.ts";
import { executeUpstashCommand, getRedisRestConfig } from "./upstashRedis.ts";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = [path.resolve(process.cwd(), "data"), path.resolve(__dirname, "../data"), path.resolve(__dirname, "../../data")].find((p) => fs.existsSync(p)) || path.resolve(process.cwd(), "data");
const MANUAL_STATE_FILE = path.join(DATA_DIR, "fantasy-manual-league.json");
const SERVERLESS_TMP_STATE_FILE = "/tmp/radarnba-fantasy-manual-league.json";
const FANTASY_REDIS_KEY = "radarnba:fantasy:manual_league_v1";

function getFantasyStorageBackendInfo() {
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    return { storageMode: "upstash-redis", cloudConfigured: true };
  }
  if (process.env.VERCEL) {
    return { storageMode: "tmp-ephemeral", cloudConfigured: false };
  }
  return { storageMode: "local-disk", cloudConfigured: false };
}

function sanitizeManualFantasyState(raw) {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw;
  const updatedAt = typeof obj.updatedAt === "number" && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now();
  const myTeamName = typeof obj.myTeamName === "string" && obj.myTeamName.trim() ? obj.myTeamName.trim().slice(0, 80) : "Mi Equipo Fantasy";
  const roster = [];
  const seenRoster = new Set();
  if (Array.isArray(obj.roster)) {
    for (const item of obj.roster) {
      if (!item || typeof item !== "object") continue;
      const r = item;
      const pid = String(r.playerId || "").trim();
      const slot = r.slot === "bench" ? "bench" : r.slot === "ir" ? "ir" : "starter";
      if (pid && !seenRoster.has(pid) && roster.length < OFFICIAL_LEAGUE_RULES.maxContracts) {
        seenRoster.add(pid);
        roster.push({ playerId: pid, slot });
      }
    }
  }
  const takenRivalIds = Array.isArray(obj.takenRivalIds) ? Array.from(new Set(obj.takenRivalIds.map((x) => String(x || "").trim()).filter(Boolean))) : [];
  const rivalRosters = {};
  if (obj.rivalRosters && typeof obj.rivalRosters === "object") {
    for (const [k, v] of Object.entries(obj.rivalRosters)) {
      const cleanKey = String(k || "").trim().slice(0, 40);
      if (!cleanKey || !Array.isArray(v)) continue;
      rivalRosters[cleanKey] = Array.from(new Set(v.map((x) => String(x || "").trim()).filter(Boolean)));
    }
  }
  const rivalTeamNames = {};
  if (obj.rivalTeamNames && typeof obj.rivalTeamNames === "object") {
    for (const [k, v] of Object.entries(obj.rivalTeamNames)) {
      const cleanKey = String(k || "").trim().slice(0, 40);
      if (!cleanKey || typeof v !== "string") continue;
      rivalTeamNames[cleanKey] = v.slice(0, 80);
    }
  }
  const gameCorrections = {};
  if (obj.gameCorrections && typeof obj.gameCorrections === "object") {
    for (const [k, v] of Object.entries(obj.gameCorrections)) {
      const cleanKey = String(k || "").trim().slice(0, 80);
      if (!cleanKey || !v || typeof v !== "object") continue;
      const numDelta = typeof v.fptsDelta === "number" && Number.isFinite(v.fptsDelta) ? v.fptsDelta : 0;
      const reason = typeof v.reason === "string" ? v.reason.slice(0, 150) : "";
      if (Math.abs(numDelta) > 0.001 || reason) {
        gameCorrections[cleanKey] = {
          fptsDelta: Number(numDelta.toFixed(2)),
          reason,
          updatedAt: typeof v.updatedAt === "number" ? v.updatedAt : Date.now(),
        };
      }
    }
  }
  if (!gameCorrections["1642349:0022600007"] && !gameCorrections["1642349:2026-10-22"]) {
    gameCorrections["1642349:0022600007"] = {
      fptsDelta: 2.5,
      reason: "6 stocks en ESPN/BBRef vs 5 en NBA.com (+2.5 FPTS)",
      updatedAt: Date.now(),
    };
    gameCorrections["1642349:2026-10-22"] = {
      fptsDelta: 2.5,
      reason: "6 stocks en ESPN/BBRef vs 5 en NBA.com (+2.5 FPTS)",
      updatedAt: Date.now(),
    };
  }
  const excludedGames = {};
  if (obj.excludedGames && typeof obj.excludedGames === "object") {
    let count = 0;
    for (const [k, v] of Object.entries(obj.excludedGames)) {
      if (count >= 80) break;
      const cleanKey = String(k || "").trim().slice(0, 48);
      if (!cleanKey || !v || typeof v !== "object") continue;
      if (cleanKey === "__proto__" || cleanKey === "constructor" || cleanKey === "prototype") continue;
      const eventId = String(v.eventId || cleanKey).trim().slice(0, 48);
      const date = typeof v.date === "string" ? v.date.trim().slice(0, 20) : "";
      const awayAbbr = typeof v.awayAbbr === "string" && v.awayAbbr.trim() ? v.awayAbbr.trim().toUpperCase().slice(0, 10) : void 0;
      const homeAbbr = typeof v.homeAbbr === "string" && v.homeAbbr.trim() ? v.homeAbbr.trim().toUpperCase().slice(0, 10) : void 0;
      const reason = typeof v.reason === "string" && v.reason.trim() ? v.reason.trim().slice(0, 140) : "Partido excluido del Fantasy";
      excludedGames[eventId] = {
        eventId,
        date,
        ...(awayAbbr ? { awayAbbr } : {}),
        ...(homeAbbr ? { homeAbbr } : {}),
        reason,
        excludedAt: typeof v.excludedAt === "number" && Number.isFinite(v.excludedAt) ? v.excludedAt : Date.now(),
      };
      count += 1;
    }
  }
  return { updatedAt, myTeamName, roster, takenRivalIds, rivalRosters, rivalTeamNames, gameCorrections, excludedGames };
}
function readManualFantasyStateFromDisk() {
  const candidates = process.env.VERCEL ? [SERVERLESS_TMP_STATE_FILE, MANUAL_STATE_FILE] : [MANUAL_STATE_FILE];
  for (const target of candidates) {
    try {
      if (!fs.existsSync(target)) continue;
      const content = fs.readFileSync(target, "utf8");
      const parsed = JSON.parse(content);
      const valid = sanitizeManualFantasyState(parsed);
      if (valid) return valid;
    } catch {
    }
  }
  return null;
}
function persistNormalizedStateToLocalDisk(toSave) {
  try {
    if (process.env.VERCEL) {
      const tmpTarget = `${SERVERLESS_TMP_STATE_FILE}.tmp`;
      fs.writeFileSync(tmpTarget, JSON.stringify(toSave, null, 2), "utf8");
      fs.renameSync(tmpTarget, SERVERLESS_TMP_STATE_FILE);
    } else {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmpFile = `${MANUAL_STATE_FILE}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(toSave, null, 2), "utf8");
      fs.renameSync(tmpFile, MANUAL_STATE_FILE);
    }
  } catch (err) {
    console.error("Error writing fantasy-manual-league.json:", err);
  }
}
function writeManualFantasyStateToDisk(rawState) {
  const sanitized = sanitizeManualFantasyState(rawState);
  if (!sanitized) return null;
  const toSave = { ...sanitized, updatedAt: Math.max(sanitized.updatedAt, Date.now()) };
  persistNormalizedStateToLocalDisk(toSave);
  return toSave;
}
async function readManualFantasyState() {
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    try {
      const rawResult = await executeUpstashCommand(redisCfg, ["GET", FANTASY_REDIS_KEY]);
      if (rawResult !== null && rawResult !== void 0) {
        const parsed = typeof rawResult === "string" ? JSON.parse(rawResult) : rawResult;
        const valid = sanitizeManualFantasyState(parsed);
        if (valid) return valid;
      }
      return null;
    } catch (err) {
      console.error("Error reading Fantasy state from Upstash Redis:", err);
    }
  }
  return readManualFantasyStateFromDisk();
}
async function writeManualFantasyState(rawState) {
  const sanitized = sanitizeManualFantasyState(rawState);
  if (!sanitized) return null;
  const toSave = { ...sanitized, updatedAt: Math.max(sanitized.updatedAt, Date.now()) };
  persistNormalizedStateToLocalDisk(toSave);
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    await executeUpstashCommand(redisCfg, ["SET", FANTASY_REDIS_KEY, JSON.stringify(toSave)]);
  }
  return toSave;
}
function getEffectiveScheduleGames(scheduleGames, referenceTodayIso) {
  if (Array.isArray(scheduleGames) && scheduleGames.length >= 200) return scheduleGames;
  // Never serve 2026-27 static fallback in 2027-28+ if live feed happens to be sparse
  if (referenceTodayIso <= "2027-06-30") {
    return scheduleGames.length > 0 ? scheduleGames : STATIC_SCHEDULE_2027;
  }
  return scheduleGames;
}
function buildWeeklyWindows(scheduleGames, referenceTodayIso) {
  const effectiveGames = getEffectiveScheduleGames(scheduleGames, referenceTodayIso);
  return buildWeeklyWindowsFromSchedule(effectiveGames, referenceTodayIso);
}
function mapInjuryStatusToSpanish(rawStatus, rawDetail) {
  const stLow = (rawStatus || "").toLowerCase().trim();
  const detLow = (rawDetail || "").toLowerCase().trim();
  const translated = translateMedicalDetailEs(rawDetail);
  const combinedText = `${detLow} ${(translated || "").toLowerCase()}`;

  const hasRestKeywords = /\b(?:rest|load management|injury management|recovery|descanso|dosificaci|gesti[oó]n de cargas)\b/i.test(
    combinedText
  );
  const hasLongTermKeywords =
    /\b(?:surgery|fracture|torn|acl|mcl|achilles|meniscus|indefinitely|months|season-ending|out for season|re-evaluated|extended|cirug|rotura|cruzado|fractur|meses|indefinid|temporada|prolongad|aquiles|menisco|8-10|6-8|4-6|3-4|2-4)\b/i.test(
      combinedText
    ) ||
    ((combinedText.includes("semanas") || combinedText.includes("weeks")) &&
      !combinedText.includes("esta semana") &&
      !combinedText.includes("this week") &&
      !combinedText.includes("proxima semana") &&
      !combinedText.includes("next week"));

  if (stLow.includes("suspension") || detLow.includes("suspension")) {
    return {
      severity: "suspended",
      absenceTier: "long_term",
      statusLabelEs: "Sancionado",
      detailEs: translated || "Sanci\xF3n disciplinaria oficial NBA",
    };
  }
  if (
    stLow.includes("injured reserve") ||
    stLow === "ir" ||
    /\b(?:out for season|season-ending)\b/i.test(detLow)
  ) {
    return {
      severity: "ir",
      absenceTier: "long_term",
      statusLabelEs: "Lista IR (Larga duraci\xF3n)",
      detailEs: translated || "En reserva de lesionados de larga duraci\xF3n",
    };
  }
  if (stLow.includes("out")) {
    if (hasLongTermKeywords) {
      let finalDetail = translated;
      if (!finalDetail || finalDetail === "baja médica") {
        if (/patellar/i.test(detLow) || /8-10/i.test(detLow)) {
          finalDetail = "Rotura de tendón rotuliano (~8-10 semanas de baja)";
        } else if (/achilles/i.test(detLow)) {
          finalDetail = "Rotura de tendón de Aquiles (Baja indefinida)";
        } else if (/acl/i.test(detLow) || /cruzado/i.test(detLow)) {
          finalDetail = "Rotura de ligamento cruzado anterior";
        } else if (/meniscus|menisco/i.test(detLow)) {
          finalDetail = "Lesión de menisco / cirugía";
        } else if (/surgery|cirug/i.test(detLow)) {
          finalDetail = "Intervención quirúrgica (Larga duración)";
        } else {
          finalDetail = "Baja médica prolongada confirmada";
        }
      }
      return {
        severity: "out",
        absenceTier: "long_term",
        statusLabelEs: "Baja larga duración",
        detailEs: finalDetail,
      };
    }
    if (hasRestKeywords) {
      return {
        severity: "out",
        absenceTier: "b2b_rest",
        statusLabelEs: "Baja por descanso",
        detailEs: translated || "Descanso puntual / gesti\xF3n de cargas",
      };
    }
    return {
      severity: "out",
      absenceTier: "punctual",
      statusLabelEs: "Baja puntual (Corto plazo)",
      detailEs: translated || "Baja puntual confirmada en parte oficial",
    };
  }
  if (stLow.includes("doubtful")) {
    return {
      severity: "doubtful",
      absenceTier: "punctual",
      statusLabelEs: "Muy dudoso (Puntual)",
      detailEs: translated || "Participaci\xF3n muy improbable en el pr\xF3ximo partido",
    };
  }
  if (stLow.includes("day-to-day") || stLow.includes("dtd")) {
    return {
      severity: "dtd",
      absenceTier: hasRestKeywords ? "b2b_rest" : "punctual",
      statusLabelEs: hasRestKeywords ? "DTD (Gesti\xF3n cargas)" : "D\xEDa a d\xEDa (DTD)",
      detailEs: translated || "Seguimiento diario previo al partido",
    };
  }
  if (stLow.includes("probable")) {
    return {
      severity: "probable",
      absenceTier: hasRestKeywords ? "b2b_rest" : "punctual",
      statusLabelEs: "Probable",
      detailEs: translated || "Molestias leves, previsto disponible",
    };
  }
  if (stLow.includes("questionable")) {
    return {
      severity: "questionable",
      absenceTier: hasRestKeywords ? "b2b_rest" : "punctual",
      statusLabelEs: hasRestKeywords ? "Duda (Descanso/B2B)" : "Cuestionable (Puntual)",
      detailEs: translated || "En evaluaci\xF3n m\xE9dica previa al partido",
    };
  }
  return {
    severity: "questionable",
    absenceTier: "punctual",
    statusLabelEs: "Seguimiento m\xE9dico",
    detailEs: translated || "Observaci\xF3n m\xE9dica en parte de equipo",
  };
}
let cachedNbaContext = null;
async function buildFantasyEspnSyncPayload(params) {
  const { allPlayers, fetchLeagueScheduleGames, fetchEspnInjuriesByName, forceRefresh = false } = params;
  const [savedState, backendInfo] = await Promise.all([
    readManualFantasyState(),
    Promise.resolve(getFantasyStorageBackendInfo()),
  ]);
  const todayIso = getEasternTodayIso();
  if (
    !forceRefresh &&
    cachedNbaContext &&
    cachedNbaContext.expiresAt > Date.now() &&
    cachedNbaContext.todayIso === todayIso &&
    (!cachedNbaContext.nextLockTransitionMs || Date.now() < cachedNbaContext.nextLockTransitionMs)
  ) {
    return { ...cachedNbaContext.payloadBase, savedState, ...backendInfo };
  }
  const playersByNorm = new Map();
  const playersByRawNorm = new Map();
  for (const p of allPlayers) {
    const k1 = normalizePlayerLookupKey(p.name);
    const k2 = (p.name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9\s]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
    if (k1) {
      const arr = playersByNorm.get(k1) || [];
      arr.push(p);
      playersByNorm.set(k1, arr);
    }
    if (k2) {
      const arr = playersByRawNorm.get(k2) || [];
      arr.push(p);
      playersByRawNorm.set(k2, arr);
    }
  }
  const resolveNbaPlayerId = (fullName) => {
    let raw = fullName || "";
    if (/chet\s+holmgrem/i.test(raw)) raw = "Chet Holmgren";
    const kRaw = raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9\s]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
    const kClean = normalizePlayerLookupKey(raw);
    const cands = playersByRawNorm.get(kRaw) || playersByNorm.get(kClean) || [];
    return cands.length > 0 ? cands[0].id : null;
  };
  const [scheduleGames, rawInjuriesMap] = await Promise.all([fetchLeagueScheduleGames(forceRefresh), fetchEspnInjuriesByName(forceRefresh)]);
  const effectiveScheduleGames = getEffectiveScheduleGames(scheduleGames, todayIso);
  const weeks = buildWeeklyWindowsFromSchedule(effectiveScheduleGames, todayIso);
  const seasonWeeks = buildAllSeasonFantasyWeeks(weeks, todayIso, effectiveScheduleGames);
  const injuriesByNormName = {};
  const injuriesByPlayerId = {};
  for (const [normKey, rawInj] of rawInjuriesMap.entries()) {
    const mapped = mapInjuryStatusToSpanish(rawInj.status, rawInj.detail);
    const alert = {
      playerNameNorm: normKey,
      displayName: normKey,
      severity: mapped.severity,
      absenceTier: mapped.absenceTier,
      statusLabelEs: mapped.statusLabelEs,
      detailEs: mapped.detailEs,
    };
    injuriesByNormName[normKey] = alert;
    const matchedNbaId = resolveNbaPlayerId(normKey);
    if (matchedNbaId) {
      const pObj = allPlayers.find((p) => p.id === matchedNbaId);
      if (pObj) {
        alert.displayName = pObj.name;
      }
      injuriesByPlayerId[matchedNbaId] = alert;
    }
  }
  const currentWin = weeks.find((w) => w.id === "current");
  const currentMondayFirstGame = currentWin
    ? effectiveScheduleGames
        .filter((g) => !g.isCupPending && g.dateIso === currentWin.startIso && g.dateTimeUtc && g.dateTimeUtc.includes("T"))
        .sort((a, b) => a.dateTimeUtc.localeCompare(b.dateTimeUtc))[0]
    : null;
  const parsedLockMs = currentMondayFirstGame ? Date.parse(currentMondayFirstGame.dateTimeUtc) : NaN;
  const nextLockTransitionMs = Number.isFinite(parsedLockMs) && parsedLockMs > Date.now() ? parsedLockMs : null;
  const rosterPlayers = (allPlayers || []).filter(
    (p) => p && p.id && p.name && p.teamAbbr && p.teamAbbr !== "NBA" && String(p.teamAbbr).length === 3
  );
  const payloadBase = { generatedAt: (new Date()).toISOString(), injuriesByNormName, injuriesByPlayerId, weeks, seasonWeeks, defaultWeekId: "current", rosterPlayers };
  cachedNbaContext = { expiresAt: Date.now() + 5 * 60 * 1e3, todayIso, nextLockTransitionMs, payloadBase };
  return { ...payloadBase, savedState, ...backendInfo };
}
export {
  buildFantasyEspnSyncPayload,
  getFantasyStorageBackendInfo,
  readManualFantasyState,
  readManualFantasyStateFromDisk,
  sanitizeManualFantasyState,
  writeManualFantasyState,
  writeManualFantasyStateToDisk
};
