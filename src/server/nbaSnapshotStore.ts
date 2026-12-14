// @ts-nocheck
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";
import { STATIC_SCHEDULE_2027, addDaysIso, getEasternTodayIso } from "../utils/staticSchedule.ts";
import { NBA_TEAMS_MAP } from "../utils/teamLogos.ts";
import { executeWithCircuitBreaker, identifyProviderFromUrl } from "./circuitBreaker.ts";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const NBA_CDN_HEADERS = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36", Referer: "https://www.nba.com/", Origin: "https://www.nba.com", Accept: "application/json" };
const EAST_TEAM_ABBRS = new Set(["ATL", "BOS", "BKN", "CHA", "CHI", "CLE", "DET", "IND", "MIA", "MIL", "NYK", "ORL", "PHI", "TOR", "WAS"]);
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
function diffDaysIso(olderIso, newerIso) {
  const a = Date.parse(`${olderIso.slice(0, 10)}T12:00:00Z`);
  const b = Date.parse(`${newerIso.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  const days = Math.round((b - a) / (24 * 60 * 60 * 1e3)) - 1;
  return Math.max(0, days);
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
function parseCdnIsoMinutes(raw) {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return round1(raw);
  }
  const str = String(raw || "").trim();
  if (!str) return 0;
  const isoMatch = str.match(/^PT(\d+)M(\d+(?:\.\d+)?)S$/i);
  if (isoMatch) {
    const mins = Number(isoMatch[1]) || 0;
    const secs = Number(isoMatch[2]) || 0;
    return round1(mins + secs / 60);
  }
  const colonMatch = str.match(/^(\d+):(\d{1,2})$/);
  if (colonMatch) {
    const mins = Number(colonMatch[1]) || 0;
    const secs = Number(colonMatch[2]) || 0;
    return round1(mins + secs / 60);
  }
  const n = Number(str);
  return Number.isFinite(n) ? round1(n) : 0;
}
function computeHollingerGameScore(s) {
  return round1(s.pts + 0.4 * s.fgm - 0.7 * s.fga - 0.4 * (s.fta - s.ftm) + 0.7 * s.oreb + 0.3 * s.dreb + s.stl + 0.7 * s.ast + 0.7 * s.blk - 0.4 * s.pf - s.tov);
}
function utcToEasternDateIso(utcStr) {
  if (!utcStr) return "";
  const dt = new Date(utcStr);
  if (Number.isNaN(dt.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(dt);
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  const d = parts.find((p) => p.type === "day")?.value;
  return y && m && d ? `${y}-${m}-${d}` : "";
}
function normalizeScheduleDateToEasternIso(estRaw, gdDateRaw, utcRaw) {
  const estTrim = String(estRaw || "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(estTrim)) {
    return estTrim.slice(0, 10);
  }
  for (const candidate of [estTrim, String(gdDateRaw || "").trim()]) {
    const slashMatch = candidate.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (slashMatch) {
      return `${slashMatch[3]}-${slashMatch[1]}-${slashMatch[2]}`;
    }
  }
  const utcTrim = String(utcRaw || "").trim();
  if (utcTrim.includes("T")) {
    const converted = utcToEasternDateIso(utcTrim);
    if (converted) return converted;
  }
  return utcTrim.slice(0, 10);
}
function getDataFileCandidatePaths(fileName: string): string[] {
  const candidates = [
    path.resolve(process.cwd(), "data", fileName),
    path.resolve(__dirname, "data", fileName),
    path.resolve(__dirname, "..", "data", fileName),
    path.resolve(__dirname, "..", "..", "data", fileName),
    path.resolve(__dirname, "..", "..", "..", "data", fileName),
  ];
  return Array.from(new Set(candidates));
}

function getPrimaryDataFileWritePath(fileName: string): string {
  const cwdData = path.resolve(process.cwd(), "data");
  if (fs.existsSync(cwdData)) {
    return path.join(cwdData, fileName);
  }
  return path.resolve(__dirname, "../../data", fileName);
}

function findExistingDataFilePath(fileName: string): string | null {
  for (const filePath of getDataFileCandidatePaths(fileName)) {
    if (fs.existsSync(filePath)) return filePath;
  }
  return null;
}

function writeGzipJsonAtomic(targetPath: string, payload: unknown, level = 9) {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const jsonBuffer = Buffer.from(JSON.stringify(payload), "utf8");
  const gzBuffer = zlib.gzipSync(jsonBuffer, { level });
  const tmpPath = `${targetPath}.tmp`;
  fs.writeFileSync(tmpPath, gzBuffer);
  fs.renameSync(tmpPath, targetPath);
  const stat = fs.statSync(targetPath);
  return {
    filePath: targetPath,
    mtimeMs: stat.mtimeMs,
    bytesCompressed: gzBuffer.byteLength,
    bytesUncompressed: jsonBuffer.byteLength,
  };
}

interface SeasonSnapshotDescriptor {
  yearToken: "2027" | "2026" | "2025" | "2024";
  propKey: "s2027" | "s2026" | "s2025" | "s2024";
  seasonCode: "2026-27" | "2025-26" | "2024-25" | "2023-24";
  fileName: string;
  minPlayers: number;
}

const SEASON_SNAPSHOT_DESCRIPTORS: Record<string, SeasonSnapshotDescriptor> = {
  "2026-27": { yearToken: "2027", propKey: "s2027", seasonCode: "2026-27", fileName: "nba-snapshot-2027.json.gz", minPlayers: 100 },
  "2027": { yearToken: "2027", propKey: "s2027", seasonCode: "2026-27", fileName: "nba-snapshot-2027.json.gz", minPlayers: 100 },
  s2027: { yearToken: "2027", propKey: "s2027", seasonCode: "2026-27", fileName: "nba-snapshot-2027.json.gz", minPlayers: 100 },
  "2025-26": { yearToken: "2026", propKey: "s2026", seasonCode: "2025-26", fileName: "nba-snapshot-2026.json.gz", minPlayers: 300 },
  "2026": { yearToken: "2026", propKey: "s2026", seasonCode: "2025-26", fileName: "nba-snapshot-2026.json.gz", minPlayers: 300 },
  s2026: { yearToken: "2026", propKey: "s2026", seasonCode: "2025-26", fileName: "nba-snapshot-2026.json.gz", minPlayers: 300 },
  "2024-25": { yearToken: "2025", propKey: "s2025", seasonCode: "2024-25", fileName: "nba-snapshot-2025.json.gz", minPlayers: 300 },
  "2025": { yearToken: "2025", propKey: "s2025", seasonCode: "2024-25", fileName: "nba-snapshot-2025.json.gz", minPlayers: 300 },
  s2025: { yearToken: "2025", propKey: "s2025", seasonCode: "2024-25", fileName: "nba-snapshot-2025.json.gz", minPlayers: 300 },
  "2023-24": { yearToken: "2024", propKey: "s2024", seasonCode: "2023-24", fileName: "nba-snapshot-2024.json.gz", minPlayers: 300 },
  "2024": { yearToken: "2024", propKey: "s2024", seasonCode: "2023-24", fileName: "nba-snapshot-2024.json.gz", minPlayers: 300 },
  s2024: { yearToken: "2024", propKey: "s2024", seasonCode: "2023-24", fileName: "nba-snapshot-2024.json.gz", minPlayers: 300 },
};

function resolveSeasonSnapshotDescriptor(seasonOrKey: string): SeasonSnapshotDescriptor | null {
  return SEASON_SNAPSHOT_DESCRIPTORS[String(seasonOrKey || "").trim()] || null;
}

function isValidSeasonDatasetPayload(ds: any, minPlayers = 0): boolean {
  if (!ds || typeof ds !== "object") return false;
  if (!Array.isArray(ds.teams) || ds.teams.length < 30) return false;
  if (!Array.isArray(ds.players) || ds.players.length < minPlayers) return false;
  return true;
}

let memoryBiosSnapshotCache: { filePath: string; mtimeMs: number; bios: any[]; generatedAt?: string } | null = null;
const memorySeasonSnapshotCache = new Map<
  string,
  { filePath: string; mtimeMs: number; dataset: any; generatedAt?: string; lastSyncedSource?: string }
>();

function readNbaBiosSnapshotFromDisk(): any[] | null {
  for (const filePath of getDataFileCandidatePaths("nba-bios.json.gz")) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const stat = fs.statSync(filePath);
      if (
        memoryBiosSnapshotCache &&
        memoryBiosSnapshotCache.filePath === filePath &&
        memoryBiosSnapshotCache.mtimeMs === stat.mtimeMs
      ) {
        return memoryBiosSnapshotCache.bios;
      }
      const compressed = fs.readFileSync(filePath);
      const parsed = JSON.parse(zlib.gunzipSync(compressed).toString("utf8"));
      const biosArr = Array.isArray(parsed?.bios) ? parsed.bios : Array.isArray(parsed) ? parsed : null;
      if (!biosArr || biosArr.length < 250) {
        console.warn(`[RadarNBA Bios Snapshot] Archivo ignorado por validación incompleta: ${filePath}`);
        continue;
      }
      memoryBiosSnapshotCache = {
        filePath,
        mtimeMs: stat.mtimeMs,
        bios: biosArr,
        generatedAt: parsed?.generatedAt,
      };
      return biosArr;
    } catch (err) {
      console.warn(`[RadarNBA Bios Snapshot] No se pudo leer ${filePath}:`, err);
    }
  }
  const legacySnap = readNbaSnapshotFromDisk();
  return Array.isArray(legacySnap?.bios) ? legacySnap.bios : null;
}

function writeNbaBiosSnapshotToDisk(bios: any[], meta?: { generatedAt?: string; lastSyncedSource?: string }) {
  if (!Array.isArray(bios) || bios.length < 250) {
    throw new Error("Validación abortada: el listado de fichas biográficas NBA está incompleto.");
  }
  const generatedAt = meta?.generatedAt || new Date().toISOString();
  const payload = {
    version: 1,
    generatedAt,
    lastSyncedSource: meta?.lastSyncedSource || "nba_official_hybrid",
    bios,
  };
  const targetPath = getPrimaryDataFileWritePath("nba-bios.json.gz");
  const written = writeGzipJsonAtomic(targetPath, payload, 9);
  memoryBiosSnapshotCache = {
    filePath: written.filePath,
    mtimeMs: written.mtimeMs,
    bios,
    generatedAt,
  };
  return written;
}

function hasNbaSeasonSnapshotOnDisk(seasonOrKey: string): boolean {
  const desc = resolveSeasonSnapshotDescriptor(seasonOrKey);
  if (!desc) return false;
  return Boolean(findExistingDataFilePath(desc.fileName));
}

function readNbaSeasonSnapshotFromDisk(seasonOrKey: string): any | null {
  const desc = resolveSeasonSnapshotDescriptor(seasonOrKey);
  if (!desc) return null;

  for (const filePath of getDataFileCandidatePaths(desc.fileName)) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const stat = fs.statSync(filePath);
      const cached = memorySeasonSnapshotCache.get(desc.propKey);
      if (cached && cached.filePath === filePath && cached.mtimeMs === stat.mtimeMs) {
        return cached.dataset;
      }
      const compressed = fs.readFileSync(filePath);
      const parsed = JSON.parse(zlib.gunzipSync(compressed).toString("utf8"));
      const dataset = parsed?.data && typeof parsed.data === "object" ? parsed.data : parsed;
      if (!isValidSeasonDatasetPayload(dataset, desc.minPlayers)) {
        console.warn(`[RadarNBA Season Snapshot] Archivo ignorado por validación incompleta: ${filePath}`);
        continue;
      }
      memorySeasonSnapshotCache.set(desc.propKey, {
        filePath,
        mtimeMs: stat.mtimeMs,
        dataset,
        generatedAt: parsed?.generatedAt,
        lastSyncedSource: parsed?.lastSyncedSource || dataset?.dataSource,
      });
      return dataset;
    } catch (err) {
      console.warn(`[RadarNBA Season Snapshot] No se pudo leer ${filePath}:`, err);
    }
  }

  // Retrocompatible fallback to legacy monolithic snapshot if modular file is not yet on disk
  const legacySnap = readNbaSnapshotFromDisk();
  const legacySeason = legacySnap?.[desc.propKey];
  if (isValidSeasonDatasetPayload(legacySeason, desc.minPlayers)) {
    return legacySeason;
  }
  return null;
}

function writeNbaSeasonSnapshotToDisk(
  seasonOrKey: string,
  datasetPayload: any,
  meta?: { generatedAt?: string; lastSyncedSource?: string }
) {
  const desc = resolveSeasonSnapshotDescriptor(seasonOrKey);
  if (!desc) {
    throw new Error(`Temporada desconocida para snapshot modular: ${seasonOrKey}`);
  }
  if (!isValidSeasonDatasetPayload(datasetPayload, desc.minPlayers)) {
    throw new Error(
      `Validación de seguridad abortada: el snapshot de temporada ${desc.seasonCode} está incompleto y NO sobrescribirá los datos existentes.`
    );
  }
  const generatedAt = meta?.generatedAt || new Date().toISOString();
  const lastSyncedSource = meta?.lastSyncedSource || datasetPayload.dataSource || "nba_official_hybrid";
  const envelope = {
    version: 1,
    seasonKey: desc.propKey,
    seasonCode: desc.seasonCode,
    generatedAt,
    lastSyncedSource,
    data: datasetPayload,
  };
  const targetPath = getPrimaryDataFileWritePath(desc.fileName);
  const written = writeGzipJsonAtomic(targetPath, envelope, 9);
  memorySeasonSnapshotCache.set(desc.propKey, {
    filePath: written.filePath,
    mtimeMs: written.mtimeMs,
    dataset: datasetPayload,
    generatedAt,
    lastSyncedSource,
  });
  return {
    ...written,
    seasonCode: desc.seasonCode,
    generatedAt,
  };
}

function getSnapshotCandidatePaths() {
  return getDataFileCandidatePaths("nba-snapshot.json.gz");
}
function getPrimarySnapshotWritePath() {
  return getPrimaryDataFileWritePath("nba-snapshot.json.gz");
}
let memorySnapshotCache: { filePath: string; mtimeMs: number; snapshot: any } | null = null;
let legacyMonolithIdleTimer: ReturnType<typeof setTimeout> | null = null;
let legacyMonolithLoadsCount = 0;
const LEGACY_MONOLITH_IDLE_TTL_MS = 90 * 1000;

function scheduleLegacyMonolithEviction() {
  if (legacyMonolithIdleTimer) clearTimeout(legacyMonolithIdleTimer);
  legacyMonolithIdleTimer = setTimeout(() => {
    memorySnapshotCache = null;
    legacyMonolithIdleTimer = null;
  }, LEGACY_MONOLITH_IDLE_TTL_MS);
  if (typeof legacyMonolithIdleTimer.unref === "function") {
    legacyMonolithIdleTimer.unref();
  }
}

function isValidSnapshotPayload(candidate) {
  if (!candidate || typeof candidate !== "object") return false;
  const snap = candidate;
  if (snap.version !== 1) return false;
  if (!Array.isArray(snap.bios) || snap.bios.length < 250) return false;
  if (!snap.s2026 || !Array.isArray(snap.s2026.teams) || snap.s2026.teams.length < 30 || !Array.isArray(snap.s2026.players) || snap.s2026.players.length < 300) {
    return false;
  }
  if (!snap.s2027 || !Array.isArray(snap.s2027.teams) || snap.s2027.teams.length < 30 || !Array.isArray(snap.s2027.players)) {
    return false;
  }
  if (snap.s2025 && (!Array.isArray(snap.s2025.teams) || snap.s2025.teams.length < 30 || !Array.isArray(snap.s2025.players))) {
    return false;
  }
  if (snap.s2024 && (!Array.isArray(snap.s2024.teams) || snap.s2024.teams.length < 30 || !Array.isArray(snap.s2024.players))) {
    return false;
  }
  return true;
}
function readNbaSnapshotFromDisk() {
  for (const filePath of getSnapshotCandidatePaths()) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const stat = fs.statSync(filePath);
      if (memorySnapshotCache && memorySnapshotCache.filePath === filePath && memorySnapshotCache.mtimeMs === stat.mtimeMs) {
        scheduleLegacyMonolithEviction();
        return memorySnapshotCache.snapshot;
      }
      const compressed = fs.readFileSync(filePath);
      const jsonStr = zlib.gunzipSync(compressed).toString("utf8");
      const parsed = JSON.parse(jsonStr);
      if (!isValidSnapshotPayload(parsed)) {
        console.warn(`[RadarNBA Snapshot] Archivo ignorado por validaci\xF3n incompleta: ${filePath}`);
        continue;
      }
      legacyMonolithLoadsCount += 1;
      memorySnapshotCache = { filePath, mtimeMs: stat.mtimeMs, snapshot: parsed };
      scheduleLegacyMonolithEviction();
      return parsed;
    } catch (err) {
      console.warn(`[RadarNBA Snapshot] No se pudo leer ${filePath}:`, err);
    }
  }
  return null;
}
function writeNbaSnapshotToDisk(snapshot) {
  if (!isValidSnapshotPayload(snapshot)) {
    throw new Error("Validación de seguridad abortada: el snapshot generado está incompleto y NO sobrescribirá los datos existentes.");
  }
  const targetPath = getPrimarySnapshotWritePath();
  const written = writeGzipJsonAtomic(targetPath, snapshot, 9);
  memorySnapshotCache = { filePath: targetPath, mtimeMs: written.mtimeMs, snapshot };
  scheduleLegacyMonolithEviction();
  return { filePath: targetPath, bytesCompressed: written.bytesCompressed, bytesUncompressed: written.bytesUncompressed };
}

export interface NbaHeroicShotsSnapshotPayload {
  version?: 1;
  season: string;
  generatedAt: string;
  scannedGameIds?: string[];
  items: any[];
  playerCounts: Record<string, { buzzerBeaters: number; gameWinners: number; otTyingBuzzers: number }>;
  teamCounts: Record<string, { buzzerBeaters: number; gameWinners: number; otTyingBuzzers: number }>;
}

export interface NbaAdvancedSnapshotPayload {
  version: 1;
  season: string;
  generatedAt: string;
  source: string;
  shotZones: { player: any; team: any };
  clutch: { player: any; team: any };
  defenseHustle: { player: any; team: any };
  tracking: { player: any; team: any };
  playtypes: { player: any; team: any };
  scoring: { player: any; team: any };
  fourFactors: { player: any; team: any };
  violations: { player: any; team: any };
  lineups: { lineups5: any; lineups3?: any; lineups2: any };
  onOffByTeam: Record<string, any[]>;
  heroicShots?: NbaHeroicShotsSnapshotPayload;
  benchmarks: {
    player: Record<string, { mean: number; sd: number }>;
    team: Record<string, { mean: number; sd: number }>;
  };
}

let memoryHeroicShotsCache: { filePath: string; mtimeMs: number; payload: NbaHeroicShotsSnapshotPayload } | null = null;

function isValidHeroicShotsPayload(candidate: any): candidate is NbaHeroicShotsSnapshotPayload {
  if (!candidate || typeof candidate !== "object") return false;
  if (!Array.isArray(candidate.items)) return false;
  return true;
}

function readNbaHeroicShotsFromDisk(): NbaHeroicShotsSnapshotPayload | null {
  for (const filePath of getDataFileCandidatePaths("nba-heroic-shots.json.gz")) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const stat = fs.statSync(filePath);
      if (
        memoryHeroicShotsCache &&
        memoryHeroicShotsCache.filePath === filePath &&
        memoryHeroicShotsCache.mtimeMs === stat.mtimeMs
      ) {
        return memoryHeroicShotsCache.payload;
      }
      const compressed = fs.readFileSync(filePath);
      const parsed = JSON.parse(zlib.gunzipSync(compressed).toString("utf8"));
      if (!isValidHeroicShotsPayload(parsed)) {
        console.warn(`[RadarNBA Heroic Shots Snapshot] Archivo ignorado por validación incompleta: ${filePath}`);
        continue;
      }
      memoryHeroicShotsCache = { filePath, mtimeMs: stat.mtimeMs, payload: parsed };
      return parsed;
    } catch (err) {
      console.warn(`[RadarNBA Heroic Shots Snapshot] No se pudo leer ${filePath}:`, err);
    }
  }
  // Retrocompatible fallback if micro-snapshot file does not exist yet
  const coreSnap = readNbaAdvancedCoreSnapshotFromDisk();
  if (coreSnap?.heroicShots && isValidHeroicShotsPayload(coreSnap.heroicShots)) {
    return coreSnap.heroicShots;
  }
  const advSnap = readNbaAdvancedSnapshotFromDisk();
  if (advSnap?.heroicShots && isValidHeroicShotsPayload(advSnap.heroicShots)) {
    return advSnap.heroicShots;
  }
  return null;
}

function writeNbaHeroicShotsToDisk(payload: NbaHeroicShotsSnapshotPayload) {
  if (!isValidHeroicShotsPayload(payload)) {
    throw new Error("Validación abortada: el micro-snapshot de Buzzer Beaters & Game Winners es inválido.");
  }
  const normalized: NbaHeroicShotsSnapshotPayload = {
    version: 1,
    season: payload.season || "2026-27",
    generatedAt: payload.generatedAt || new Date().toISOString(),
    scannedGameIds: Array.isArray(payload.scannedGameIds) ? payload.scannedGameIds : [],
    items: payload.items,
    playerCounts: payload.playerCounts || {},
    teamCounts: payload.teamCounts || {},
  };
  const targetPath = getPrimaryDataFileWritePath("nba-heroic-shots.json.gz");
  const written = writeGzipJsonAtomic(targetPath, normalized, 9);
  memoryHeroicShotsCache = {
    filePath: written.filePath,
    mtimeMs: written.mtimeMs,
    payload: normalized,
  };
  return {
    ...written,
    itemsCount: normalized.items.length,
    generatedAt: normalized.generatedAt,
  };
}

function getAdvancedSnapshotCandidatePaths(): string[] {
  return getDataFileCandidatePaths("nba-advanced-snapshot.json.gz");
}

function getPrimaryAdvancedSnapshotWritePath(): string {
  return getPrimaryDataFileWritePath("nba-advanced-snapshot.json.gz");
}

let memoryAdvancedSnapshotCache: { filePath: string; mtimeMs: number; snapshot: NbaAdvancedSnapshotPayload } | null = null;
let memoryAdvancedLineupsOnlyCache: {
  filePath: string;
  mtimeMs: number;
  season: string;
  generatedAt: string;
  lineups: NbaAdvancedSnapshotPayload["lineups"];
} | null = null;
let memoryAdvancedCoreSnapshotCache: { filePath: string; mtimeMs: number; snapshot: NbaAdvancedSnapshotPayload } | null = null;
let advancedMonolithIdleTimer: ReturnType<typeof setTimeout> | null = null;
let advancedMonolithLoadsCount = 0;
const ADVANCED_MONOLITH_IDLE_TTL_MS = 5 * 60 * 1000;

function scheduleAdvancedMonolithEviction() {
  if (advancedMonolithIdleTimer) clearTimeout(advancedMonolithIdleTimer);
  advancedMonolithIdleTimer = setTimeout(() => {
    memoryAdvancedSnapshotCache = null;
    memoryAdvancedLineupsOnlyCache = null;
    advancedMonolithIdleTimer = null;
  }, ADVANCED_MONOLITH_IDLE_TTL_MS);
  if (typeof advancedMonolithIdleTimer.unref === "function") {
    advancedMonolithIdleTimer.unref();
  }
}

function isValidAdvancedCoreSnapshotPayload(candidate: any): candidate is NbaAdvancedSnapshotPayload {
  if (!candidate || typeof candidate !== "object") return false;
  if (candidate.version !== 1) return false;
  if (!candidate.shotZones?.player || !candidate.shotZones?.team) return false;
  if (!candidate.clutch?.player || !candidate.clutch?.team) return false;
  if (!candidate.defenseHustle?.player || !candidate.defenseHustle?.team) return false;
  if (!candidate.tracking?.player || !candidate.tracking?.team) return false;
  if (!candidate.playtypes?.player || !candidate.playtypes?.team) return false;
  if (!candidate.scoring?.player || !candidate.scoring?.team) return false;
  if (!candidate.fourFactors?.player || !candidate.fourFactors?.team) return false;
  if (!candidate.violations?.player || !candidate.violations?.team) return false;
  if (!candidate.onOffByTeam || typeof candidate.onOffByTeam !== "object") return false;
  if (!candidate.benchmarks?.player || !candidate.benchmarks?.team) return false;
  return true;
}

function isValidAdvancedSnapshotPayload(candidate: any): candidate is NbaAdvancedSnapshotPayload {
  if (!isValidAdvancedCoreSnapshotPayload(candidate)) return false;
  if (!candidate.lineups?.lineups5 || !candidate.lineups?.lineups2) return false;
  return true;
}

function readNbaAdvancedCoreSnapshotFromDisk(): NbaAdvancedSnapshotPayload | null {
  for (const filePath of getDataFileCandidatePaths("nba-advanced-core.json.gz")) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const stat = fs.statSync(filePath);
      if (
        memoryAdvancedCoreSnapshotCache &&
        memoryAdvancedCoreSnapshotCache.filePath === filePath &&
        memoryAdvancedCoreSnapshotCache.mtimeMs === stat.mtimeMs
      ) {
        return memoryAdvancedCoreSnapshotCache.snapshot;
      }
      const compressed = fs.readFileSync(filePath);
      const parsed = JSON.parse(zlib.gunzipSync(compressed).toString("utf8"));
      if (!isValidAdvancedCoreSnapshotPayload(parsed)) {
        console.warn(`[RadarNBA Advanced Core Snapshot] Archivo ignorado por validación incompleta: ${filePath}`);
        continue;
      }
      memoryAdvancedCoreSnapshotCache = { filePath, mtimeMs: stat.mtimeMs, snapshot: parsed };
      return parsed;
    } catch (err) {
      console.warn(`[RadarNBA Advanced Core Snapshot] No se pudo leer ${filePath}:`, err);
    }
  }
  return readNbaAdvancedSnapshotFromDisk();
}

function writeNbaAdvancedCoreSnapshotToDisk(snapshot: NbaAdvancedSnapshotPayload) {
  if (!isValidAdvancedCoreSnapshotPayload(snapshot)) {
    throw new Error("Validación abortada: el snapshot avanzado core está incompleto.");
  }
  const { heroicShots: _omittedHeroicShots, ...restWithoutHeroic } = snapshot;
  const corePayload: NbaAdvancedSnapshotPayload = {
    ...restWithoutHeroic,
    lineups: {
      lineups5: { items: [] },
      lineups3: { items: [] },
      lineups2: { items: [] },
    },
  };
  const targetPath = getPrimaryDataFileWritePath("nba-advanced-core.json.gz");
  const written = writeGzipJsonAtomic(targetPath, corePayload, 9);
  memoryAdvancedCoreSnapshotCache = {
    filePath: written.filePath,
    mtimeMs: written.mtimeMs,
    snapshot: corePayload,
  };
  return written;
}

/**
 * Strict on-demand reader for the heavy Lineups matrix (39+ MB uncompressed).
 * Extracts ONLY `.lineups` + metadata into a 5-minute idle-evicting cache so the
 * other 8 layers already held in `nba-advanced-core.json.gz` are not duplicated in RAM.
 */
function readNbaLineupsOnlyFromDisk(): {
  season: string;
  generatedAt: string;
  lineups: NbaAdvancedSnapshotPayload["lineups"];
} | null {
  for (const filePath of getAdvancedSnapshotCandidatePaths()) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const stat = fs.statSync(filePath);
      if (
        memoryAdvancedLineupsOnlyCache &&
        memoryAdvancedLineupsOnlyCache.filePath === filePath &&
        memoryAdvancedLineupsOnlyCache.mtimeMs === stat.mtimeMs
      ) {
        scheduleAdvancedMonolithEviction();
        return {
          season: memoryAdvancedLineupsOnlyCache.season,
          generatedAt: memoryAdvancedLineupsOnlyCache.generatedAt,
          lineups: memoryAdvancedLineupsOnlyCache.lineups,
        };
      }
      if (
        memoryAdvancedSnapshotCache &&
        memoryAdvancedSnapshotCache.filePath === filePath &&
        memoryAdvancedSnapshotCache.mtimeMs === stat.mtimeMs
      ) {
        const snap = memoryAdvancedSnapshotCache.snapshot;
        memoryAdvancedLineupsOnlyCache = {
          filePath,
          mtimeMs: stat.mtimeMs,
          season: snap.season,
          generatedAt: snap.generatedAt,
          lineups: snap.lineups,
        };
        scheduleAdvancedMonolithEviction();
        return {
          season: snap.season,
          generatedAt: snap.generatedAt,
          lineups: snap.lineups,
        };
      }
      const compressed = fs.readFileSync(filePath);
      const jsonStr = zlib.gunzipSync(compressed).toString("utf8");
      const parsed = JSON.parse(jsonStr);
      if (!parsed?.lineups?.lineups5 || !parsed?.lineups?.lineups2) {
        console.warn(`[RadarNBA Lineups Snapshot] Archivo ignorado por validación incompleta: ${filePath}`);
        continue;
      }
      advancedMonolithLoadsCount += 1;
      memoryAdvancedLineupsOnlyCache = {
        filePath,
        mtimeMs: stat.mtimeMs,
        season: parsed.season || "2026-27",
        generatedAt: parsed.generatedAt || new Date().toISOString(),
        lineups: parsed.lineups,
      };
      scheduleAdvancedMonolithEviction();
      return {
        season: memoryAdvancedLineupsOnlyCache.season,
        generatedAt: memoryAdvancedLineupsOnlyCache.generatedAt,
        lineups: memoryAdvancedLineupsOnlyCache.lineups,
      };
    } catch (err) {
      console.warn(`[RadarNBA Lineups Snapshot] No se pudo leer ${filePath}:`, err);
    }
  }
  return null;
}

function readNbaAdvancedSnapshotFromDisk(): NbaAdvancedSnapshotPayload | null {
  for (const filePath of getAdvancedSnapshotCandidatePaths()) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const stat = fs.statSync(filePath);
      if (
        memoryAdvancedSnapshotCache &&
        memoryAdvancedSnapshotCache.filePath === filePath &&
        memoryAdvancedSnapshotCache.mtimeMs === stat.mtimeMs
      ) {
        scheduleAdvancedMonolithEviction();
        return memoryAdvancedSnapshotCache.snapshot;
      }
      const compressed = fs.readFileSync(filePath);
      const jsonStr = zlib.gunzipSync(compressed).toString("utf8");
      const parsed = JSON.parse(jsonStr);
      if (!isValidAdvancedSnapshotPayload(parsed)) {
        console.warn(`[RadarNBA Advanced Snapshot] Archivo ignorado por validación incompleta: ${filePath}`);
        continue;
      }
      advancedMonolithLoadsCount += 1;
      memoryAdvancedSnapshotCache = { filePath, mtimeMs: stat.mtimeMs, snapshot: parsed };
      memoryAdvancedLineupsOnlyCache = {
        filePath,
        mtimeMs: stat.mtimeMs,
        season: parsed.season || "2026-27",
        generatedAt: parsed.generatedAt || new Date().toISOString(),
        lineups: parsed.lineups,
      };
      scheduleAdvancedMonolithEviction();
      return parsed;
    } catch (err) {
      console.warn(`[RadarNBA Advanced Snapshot] No se pudo leer ${filePath}:`, err);
    }
  }
  return null;
}

function getSnapshotMemoryStats() {
  return {
    legacyMonolithLoadedInRam: Boolean(memorySnapshotCache),
    legacyMonolithLoadsCount,
    advancedMonolithLoadedInRam: Boolean(memoryAdvancedSnapshotCache),
    lineupsOnlyLoadedInRam: Boolean(memoryAdvancedLineupsOnlyCache),
    advancedMonolithLoadsCount,
    coreSnapshotLoadedInRam: Boolean(memoryAdvancedCoreSnapshotCache),
    heroicMicroSnapshotLoadedInRam: Boolean(memoryHeroicShotsCache),
    biosLoadedInRam: Boolean(memoryBiosSnapshotCache),
    modularSeasonsLoadedInRam: [...memorySeasonSnapshotCache.keys()],
  };
}

function writeNbaAdvancedSnapshotToDisk(snapshot: NbaAdvancedSnapshotPayload) {
  if (!isValidAdvancedSnapshotPayload(snapshot)) {
    throw new Error(
      "Validación de seguridad abortada: el snapshot avanzado generado está incompleto y NO sobrescribirá los datos existentes."
    );
  }
  const targetPath = getPrimaryAdvancedSnapshotWritePath();
  const written = writeGzipJsonAtomic(targetPath, snapshot, 9);
  memoryAdvancedSnapshotCache = { filePath: targetPath, mtimeMs: written.mtimeMs, snapshot };

  let coreMeta = null;
  let heroicMeta = null;
  try {
    coreMeta = writeNbaAdvancedCoreSnapshotToDisk(snapshot);
  } catch (err) {
    console.warn("[RadarNBA] No se pudo escribir nba-advanced-core.json.gz:", err);
  }
  if (snapshot.heroicShots && isValidHeroicShotsPayload(snapshot.heroicShots)) {
    try {
      heroicMeta = writeNbaHeroicShotsToDisk(snapshot.heroicShots);
    } catch (err) {
      console.warn("[RadarNBA] No se pudo escribir nba-heroic-shots.json.gz:", err);
    }
  }

  return {
    filePath: targetPath,
    bytesCompressed: written.bytesCompressed,
    bytesUncompressed: written.bytesUncompressed,
    season: snapshot.season,
    generatedAt: snapshot.generatedAt,
    coreSnapshot: coreMeta,
    heroicSnapshot: heroicMeta,
  };
}

function readNbaSnapshotMetadataFromDisk() {
  const s2027Path = findExistingDataFilePath("nba-snapshot-2027.json.gz");
  const biosPath = findExistingDataFilePath("nba-bios.json.gz");
  const heroicPath = findExistingDataFilePath("nba-heroic-shots.json.gz");
  const legacyPath = findExistingDataFilePath("nba-snapshot.json.gz");
  const activePath = s2027Path || legacyPath;
  if (!activePath) {
    return {
      snapshotLoaded: false,
      modularSnapshots: false,
      heroicMicroSnapshot: false,
      snapshotGeneratedAt: null,
    };
  }
  const cached2027 = memorySeasonSnapshotCache.get("s2027");
  const cachedBios = memoryBiosSnapshotCache;
  const cachedLegacy = memorySnapshotCache;
  let generatedAt =
    cached2027?.generatedAt ||
    cachedBios?.generatedAt ||
    cachedLegacy?.snapshot?.generatedAt ||
    null;
  if (!generatedAt) {
    try {
      generatedAt = new Date(fs.statSync(activePath).mtimeMs).toISOString();
    } catch {
      generatedAt = null;
    }
  }
  return {
    snapshotLoaded: true,
    modularSnapshots: Boolean(s2027Path && biosPath),
    heroicMicroSnapshot: Boolean(heroicPath),
    snapshotGeneratedAt: generatedAt,
  };
}
function serializeSeasonDatasetForSnapshot(ds) {
  return { seasonCode: ds.seasonCode, dataSource: ds.dataSource, teams: [...ds.teamsByAbbr.values()].map((t) => ({ ...t, advanced: t.advanced ? { ...t.advanced } : void 0, games: t.games.map((g) => ({ ...g })) })), players: [...ds.playersById.values()].map((p) => ({ ...p, advanced: p.advanced ? { ...p.advanced } : void 0, games: p.games.map((g) => ({ ...g })) })) };
}
function hydrateSeasonDatasetFromSnapshot(serialized) {
  const teamsByAbbr = new Map();
  const tmUsageCtx = new Map();
  for (const t of serialized.teams) {
    const clonedTeamGames = t.games.map((g) => {
      const tmPlays = (Number(g.fga) || 0) + 0.44 * (Number(g.fta) || 0) + (Number(g.tov) || 0);
      const rawGameMins = g.poss && g.pace ? g.poss / Math.max(70, g.pace) * 48 : 48;
      const gameMins = Math.max(48, rawGameMins);
      if (tmPlays > 0 && g.eventId) {
        tmUsageCtx.set(`${g.eventId}:${t.abbreviation}`, { tmPlays, gameMins });
      }
      return { ...g };
    });
    teamsByAbbr.set(t.abbreviation, { ...t, advanced: t.advanced ? { ...t.advanced } : void 0, games: clonedTeamGames });
  }
  const playersById = new Map();
  for (const p of serialized.players) {
    const clonedPlayerGames = p.games.map((g) => {
      const mins = Number(g.minutes) || 0;
      const tAbbr = g.teamAbbr || p.teamAbbr;
      const ctx = g.eventId && tAbbr ? tmUsageCtx.get(`${g.eventId}:${tAbbr}`) : null;
      const plPlays = (Number(g.fga) || 0) + 0.44 * (Number(g.fta) || 0) + (Number(g.turnovers) || 0);
      const tmPlays = ctx && ctx.tmPlays > 0 ? ctx.tmPlays : ((Number(ctx?.poss) || 99) * 1.135);
      const gameMins = Math.max(ctx ? ctx.gameMins : 48, mins);
      const usgEst = mins > 0 && tmPlays > 0 ? round1(Math.min(55, Math.max(0, plPlays / (tmPlays * (mins / gameMins)) * 100))) : 0;
      return { ...g, usgEst };
    });
    playersById.set(p.id, { ...p, advanced: p.advanced ? { ...p.advanced } : void 0, games: clonedPlayerGames });
  }
  return { seasonCode: serialized.seasonCode, dataSource: serialized.dataSource, teamsByAbbr, playersById };
}
async function fetchCdnJsonWithTimeout(url, timeoutMs) {
  const provider = identifyProviderFromUrl(url);
  return executeWithCircuitBreaker(provider, async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { headers: NBA_CDN_HEADERS, signal: controller.signal });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} from ${url}`);
      }
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  });
}
const ESPN_ABBR_TO_NBA = { GS: "GSW", NY: "NYK", NO: "NOP", SA: "SAS", UTAH: "UTA", WSH: "WAS" };
function normalizeEspnTricode(raw) {
  const up = String(raw || "").trim().toUpperCase();
  return ESPN_ABBR_TO_NBA[up] || up;
}
function normalizeLookupNamePlain(raw) {
  return (raw || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9\s]/g, " ").replace(/\b(jr|sr|ii|iii|iv)\b/gi, " ").replace(/\s+/g, " ").trim().toLowerCase();
}
const SPECIAL_GAMES_FILE_2027 = "nba-special-games-2027.json.gz";
let memorySpecialGamesCache: { filePath: string; mtimeMs: number; games: any[]; generatedAt: string | null } | null = null;
let liveCdnSchedule2027Cache: {
  fetchedAtMs: number;
  regularSeasonGames: Array<{
    gameId: string;
    dateIso: string;
    dateTimeUtc: string;
    awayAbbr: string;
    homeAbbr: string;
    confirmedFinal: boolean;
    gameLabel: string;
    arenaName: string;
    arenaCity: string;
  }>;
  specialExhibitionGames: Array<{
    gameId: string;
    dateIso: string;
    dateTimeUtc: string;
    awayAbbr: string;
    homeAbbr: string;
    confirmedFinal: boolean;
    competitionType: string;
    competitionLabel: string;
    gameLabel: string;
    arenaName: string;
    arenaCity: string;
  }>;
} | null = null;
let liveCdnScheduleInflight: Promise<any> | null = null;
const specialGamesPermanentCache = new Map();
let specialGamesHydratedAtMs = 0;

function readNbaSpecialGamesFromDisk(): any[] {
  const filePath = findExistingDataFilePath(SPECIAL_GAMES_FILE_2027);
  if (!filePath) return [];
  try {
    const stat = fs.statSync(filePath);
    if (memorySpecialGamesCache && memorySpecialGamesCache.filePath === filePath && memorySpecialGamesCache.mtimeMs === stat.mtimeMs) {
      return memorySpecialGamesCache.games;
    }
    const parsed = JSON.parse(zlib.gunzipSync(fs.readFileSync(filePath)).toString("utf8"));
    const games = Array.isArray(parsed?.games) ? parsed.games : Array.isArray(parsed) ? parsed : [];
    memorySpecialGamesCache = { filePath, mtimeMs: stat.mtimeMs, games, generatedAt: parsed?.generatedAt || null };
    return games;
  } catch (err) {
    console.warn(`[RadarNBA Special Games] No se pudo leer ${filePath}:`, err);
    return [];
  }
}

function writeNbaSpecialGamesToDisk(games: any[], meta?: { generatedAt?: string }) {
  const targetPath = getPrimaryDataFileWritePath(SPECIAL_GAMES_FILE_2027);
  const generatedAt = meta?.generatedAt || new Date().toISOString();
  const payload = {
    version: 1,
    seasonCode: "2026-27",
    generatedAt,
    games,
  };
  const written = writeGzipJsonAtomic(targetPath, payload, 9);
  memorySpecialGamesCache = { filePath: targetPath, mtimeMs: written.mtimeMs, games, generatedAt };
  return {
    filePath: targetPath,
    bytesCompressed: written.bytesCompressed,
    bytesUncompressed: written.bytesUncompressed,
    gamesCount: games.length,
    generatedAt,
  };
}

function classifySpecialExhibitionMeta(gameId: string, rawLabel: string, rawSubLabel: string) {
  const combined = `${rawLabel} ${rawSubLabel}`.trim();
  if (/cup|championship|ist/i.test(combined) || /^006\d{7}$/.test(gameId)) {
    return {
      competitionType: "nba_cup_final",
      competitionLabel: "Final Emirates NBA Cup",
      gameLabel: combined || "Emirates NBA Cup Championship",
    };
  }
  return {
    competitionType: "special_exhibition",
    competitionLabel: combined || "Partido especial NBA",
    gameLabel: combined || "Partido especial NBA",
  };
}

async function fetchLiveCdnSchedule2027(timeoutMs = 3200, forceRefresh = false) {
  const nowMs = Date.now();
  const todayEt = getEasternTodayIso();
  const monthDay = todayEt.slice(5, 10);
  const inCupWindow = monthDay >= "11-25" && monthDay <= "12-20";
  const ttlMs = inCupWindow ? 10 * 60 * 1e3 : 45 * 60 * 1e3;
  if (!forceRefresh && liveCdnSchedule2027Cache && nowMs - liveCdnSchedule2027Cache.fetchedAtMs < ttlMs) {
    return liveCdnSchedule2027Cache;
  }
  if (!forceRefresh && liveCdnScheduleInflight) {
    return liveCdnScheduleInflight;
  }
  const promise = (async () => {
    try {
      const raw = await fetchCdnJsonWithTimeout(
        "https://cdn.nba.com/static/json/staticData/scheduleLeagueV2_1.json",
        Math.min(4500, Math.max(1200, timeoutMs))
      );
      const gameDates = Array.isArray(raw?.leagueSchedule?.gameDates) ? raw.leagueSchedule.gameDates : [];
      const regById = new Map();
      const specById = new Map();
      for (const gd of gameDates) {
        const gamesArr = Array.isArray(gd?.games) ? gd.games : [];
        for (const g of gamesArr) {
          const gameId = String(g?.gameId || "").trim();
          const isReg27 = /^00226\d{5}$/.test(gameId);
          const isSpec27 = /^00626\d{5}$/.test(gameId);
          if (!isReg27 && !isSpec27) continue;
          const awayAbbr = String(g?.awayTeam?.teamTricode || "").trim().toUpperCase();
          const homeAbbr = String(g?.homeTeam?.teamTricode || "").trim().toUpperCase();
          if (!NBA_TEAMS_MAP[awayAbbr] || !NBA_TEAMS_MAP[homeAbbr]) continue;
          const utcStr = String(g?.gameDateTimeUTC || g?.gameDateUTC || "").trim();
          const dateIso = normalizeScheduleDateToEasternIso(g?.gameDateEst, gd?.gameDate, utcStr);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) continue;
          const statusNum = Number(g?.gameStatus) || 0;
          const statusTxt = String(g?.gameStatusText || "").trim();
          const confirmedFinal = statusNum === 3 || /^final/i.test(statusTxt);
          const rawLabel = String(g?.gameLabel || "").trim();
          const rawSubLabel = String(g?.gameSubLabel || "").trim();
          const gameLabel = [rawLabel, rawSubLabel].filter(Boolean).join(" · ");
          const arenaName = String(g?.arenaName || "").trim();
          const arenaCity = String(g?.arenaCity || "").trim();
          if (isReg27) {
            regById.set(gameId, {
              gameId,
              dateIso,
              dateTimeUtc: utcStr,
              awayAbbr,
              homeAbbr,
              confirmedFinal,
              gameLabel,
              arenaName,
              arenaCity,
            });
          } else {
            const meta = classifySpecialExhibitionMeta(gameId, rawLabel, rawSubLabel);
            specById.set(gameId, {
              gameId,
              dateIso,
              dateTimeUtc: utcStr,
              awayAbbr,
              homeAbbr,
              confirmedFinal,
              competitionType: meta.competitionType,
              competitionLabel: meta.competitionLabel,
              gameLabel: meta.gameLabel,
              arenaName,
              arenaCity,
            });
          }
        }
      }
      if (regById.size > 0 || specById.size > 0) {
        liveCdnSchedule2027Cache = {
          fetchedAtMs: Date.now(),
          regularSeasonGames: [...regById.values()],
          specialExhibitionGames: [...specById.values()],
        };
      }
      return liveCdnSchedule2027Cache;
    } catch {
      return liveCdnSchedule2027Cache;
    }
  })();
  liveCdnScheduleInflight = promise;
  try {
    return await promise;
  } finally {
    if (liveCdnScheduleInflight === promise) {
      liveCdnScheduleInflight = null;
    }
  }
}

async function discoverCandidateCompletedGames2027(timeoutMs) {
  const todayIso = getEasternTodayIso();
  const nowMs = Date.now();
  const byGameId = new Map();
  const liveNotFinalIds = new Set();
  const maybeAddCandidate = (sg, confirmedFinal = false) => {
    if (!/^00226\d{5}$/.test(sg.gameId)) return;
    if (sg.dateIso > todayIso) return;
    if (!confirmedFinal && sg.dateIso === todayIso && sg.dateTimeUtc) {
      const tipMs = Date.parse(sg.dateTimeUtc);
      if (!Number.isNaN(tipMs) && nowMs - tipMs < 95 * 60 * 1e3) {
        return;
      }
    }
    const prev = byGameId.get(sg.gameId);
    byGameId.set(sg.gameId, {
      gameId: sg.gameId,
      dateIso: sg.dateIso,
      dateTimeUtc: sg.dateTimeUtc || prev?.dateTimeUtc || "",
      awayAbbr: sg.awayAbbr,
      homeAbbr: sg.homeAbbr,
      confirmedFinal: Boolean(confirmedFinal || prev?.confirmedFinal),
    });
  };
  for (const sg of STATIC_SCHEDULE_2027) {
    maybeAddCandidate(sg, false);
  }
  const [liveSchedRes, sbRes] = await Promise.allSettled([
    fetchLiveCdnSchedule2027(Math.min(2800, Math.max(1200, timeoutMs)), false),
    fetchCdnJsonWithTimeout("https://cdn.nba.com/static/json/liveData/scoreboard/todaysScoreboard_00.json", Math.min(2e3, Math.max(900, timeoutMs))),
  ]);
  if (liveSchedRes.status === "fulfilled" && liveSchedRes.value?.regularSeasonGames?.length) {
    for (const lg of liveSchedRes.value.regularSeasonGames) {
      maybeAddCandidate(lg, lg.confirmedFinal);
    }
  }
  if (sbRes.status === "fulfilled" && sbRes.value) {
    const sb = sbRes.value;
    const sbDateRaw = String(sb?.scoreboard?.gameDate || "").slice(0, 10);
    const sbGames = Array.isArray(sb?.scoreboard?.games) ? sb.scoreboard.games : [];
    for (const g of sbGames) {
      const gameId = String(g?.gameId || "").trim();
      if (!/^00226\d{5}$/.test(gameId)) continue;
      const statusNum = Number(g?.gameStatus) || 0;
      const statusTxt = String(g?.gameStatusText || "").trim();
      const isFinal = statusNum === 3 || /^final/i.test(statusTxt);
      if (!isFinal) {
        liveNotFinalIds.add(gameId);
        byGameId.delete(gameId);
        continue;
      }
      const awayAbbr = String(g?.awayTeam?.teamTricode || "").trim().toUpperCase();
      const homeAbbr = String(g?.homeTeam?.teamTricode || "").trim().toUpperCase();
      if (!NBA_TEAMS_MAP[awayAbbr] || !NBA_TEAMS_MAP[homeAbbr]) continue;
      const utcStr = String(g?.gameTimeUTC || g?.gameEt || "").trim();
      const dateIso = /^\d{4}-\d{2}-\d{2}$/.test(sbDateRaw) ? sbDateRaw : normalizeScheduleDateToEasternIso("", "", utcStr) || todayIso;
      byGameId.set(gameId, { gameId, dateIso, dateTimeUtc: utcStr, awayAbbr, homeAbbr, confirmedFinal: true });
    }
  }
  for (const openId of liveNotFinalIds) {
    byGameId.delete(openId);
  }
  const list = [...byGameId.values()];
  list.sort((a, b) => (b.dateIso + "T" + (b.dateTimeUtc || "")).localeCompare(a.dateIso + "T" + (a.dateTimeUtc || "")));
  return list;
}

function buildSpecialExhibitionGameRecord(ref, cdnGame, biosMap) {
  const awayTeamCdn = cdnGame.awayTeam || {};
  const homeTeamCdn = cdnGame.homeTeam || {};
  const awayAbbr = String(awayTeamCdn.teamTricode || ref.awayAbbr).trim().toUpperCase();
  const homeAbbr = String(homeTeamCdn.teamTricode || ref.homeAbbr).trim().toUpperCase();
  if (!NBA_TEAMS_MAP[awayAbbr] || !NBA_TEAMS_MAP[homeAbbr]) return null;
  const extractTeamTotals = (cdnSide) => {
    const st = cdnSide.statistics || {};
    const playersArr = Array.isArray(cdnSide.players) ? cdnSide.players : [];
    const sumPl = (field) => playersArr.reduce((acc, p) => acc + (Number(p?.statistics?.[field]) || 0), 0);
    const pts = Number(cdnSide.score) || Number(st.points) || sumPl("points");
    const fgm = Number(st.fieldGoalsMade) || sumPl("fieldGoalsMade");
    const fga = Number(st.fieldGoalsAttempted) || sumPl("fieldGoalsAttempted");
    const fg3m = Number(st.threePointersMade) || sumPl("threePointersMade");
    const fg3a = Number(st.threePointersAttempted) || sumPl("threePointersAttempted");
    const ftm = Number(st.freeThrowsMade) || sumPl("freeThrowsMade");
    const fta = Number(st.freeThrowsAttempted) || sumPl("freeThrowsAttempted");
    const oreb = Number(st.reboundsOffensive) || sumPl("reboundsOffensive");
    const dreb = Number(st.reboundsDefensive) || sumPl("reboundsDefensive");
    const reb = Number(st.reboundsTotal) || Number(st.reboundsPersonal) || oreb + dreb;
    const ast = Number(st.assists) || sumPl("assists");
    const stl = Number(st.steals) || sumPl("steals");
    const blk = Number(st.blocks) || sumPl("blocks");
    const tov = Number(st.turnoversTotal) || Number(st.turnovers) || sumPl("turnovers");
    const teamTotalMins = parseCdnIsoMinutes(st.minutes) || playersArr.reduce((acc, p) => acc + parseCdnIsoMinutes(p?.statistics?.minutes), 0) || 240;
    return { pts, fgm, fga, fg3m, fg3a, ftm, fta, oreb, dreb, reb, ast, stl, blk, tov, gameMins: Math.max(48, teamTotalMins / 5) };
  };
  const aw = extractTeamTotals(awayTeamCdn);
  const hm = extractTeamTotals(homeTeamCdn);
  if (aw.pts <= 0 && hm.pts <= 0) return null;
  const gameMins = Math.max(aw.gameMins, hm.gameMins, 48);
  const awPossRaw = aw.fga + 0.4 * aw.fta - 1.07 * (aw.oreb / Math.max(1, aw.oreb + hm.dreb)) * (aw.fga - aw.fgm) + aw.tov;
  const hmPossRaw = hm.fga + 0.4 * hm.fta - 1.07 * (hm.oreb / Math.max(1, hm.oreb + aw.dreb)) * (hm.fga - hm.fgm) + hm.tov;
  const poss = Math.max(1, round1(0.5 * (awPossRaw + hmPossRaw)));
  const pace = round1(poss / gameMins * 48);
  const buildTeamLog = (me, opp, oppAbbr, isHome) => {
    const offRtg = round1(me.pts / poss * 100);
    const defRtg = round1(opp.pts / poss * 100);
    const netRtg = round1(offRtg - defRtg);
    const fgPct = me.fga > 0 ? round1(me.fgm / me.fga * 100) : 0;
    const fg3Pct = me.fg3a > 0 ? round1(me.fg3m / me.fg3a * 100) : 0;
    const ftPct = me.fta > 0 ? round1(me.ftm / me.fta * 100) : 0;
    const efgPct = me.fga > 0 ? round1((me.fgm + 0.5 * me.fg3m) / me.fga * 100) : 0;
    const tsDenom = 2 * (me.fga + 0.44 * me.fta);
    const tsPct = tsDenom > 0 ? round1(me.pts / tsDenom * 100) : 0;
    const orebPct = me.oreb + opp.dreb > 0 ? round1(me.oreb / (me.oreb + opp.dreb) * 100) : 0;
    const tovDenom = me.fga + 0.44 * me.fta + me.tov;
    const tovPct = tovDenom > 0 ? round1(me.tov / tovDenom * 100) : 0;
    return {
      eventId: ref.gameId,
      date: ref.dateIso,
      seasonLabel: "2026-27",
      opponentAbbr: oppAbbr,
      opponentName: NBA_TEAMS_MAP[oppAbbr]?.name || oppAbbr,
      isHome,
      result: me.pts > opp.pts ? "W" : "L",
      pointsFor: me.pts,
      pointsAgainst: opp.pts,
      differential: me.pts - opp.pts,
      totalPoints: me.pts + opp.pts,
      restDays: null,
      isBackToBack: false,
      fgm: me.fgm,
      fga: me.fga,
      fgPct,
      fg3m: me.fg3m,
      fg3a: me.fg3a,
      fg3Pct,
      ftm: me.ftm,
      fta: me.fta,
      ftPct,
      oreb: me.oreb,
      dreb: me.dreb,
      reb: me.reb,
      ast: me.ast,
      stl: me.stl,
      blk: me.blk,
      tov: me.tov,
      poss,
      offRtg,
      defRtg,
      netRtg,
      pace,
      efgPct,
      tsPct,
      orebPct,
      tovPct,
      isExhibition: true,
      competitionType: ref.competitionType || "nba_cup_final",
      competitionLabel: ref.competitionLabel || "Final Emirates NBA Cup",
    };
  };
  const awayLog = buildTeamLog(aw, hm, homeAbbr, false);
  const homeLog = buildTeamLog(hm, aw, awayAbbr, true);
  const scoreDisplay = `${aw.pts}-${hm.pts}`;
  const awTmPlays = Math.max(1, aw.fga + 0.44 * aw.fta + aw.tov);
  const hmTmPlays = Math.max(1, hm.fga + 0.44 * hm.fta + hm.tov);
  const playerLogs = [];
  for (const sideInfo of [
    { cdnSide: awayTeamCdn, teamAbbr: awayAbbr, oppAbbr: homeAbbr, isHome: false, result: awayLog.result, tmPlays: awTmPlays },
    { cdnSide: homeTeamCdn, teamAbbr: homeAbbr, oppAbbr: awayAbbr, isHome: true, result: homeLog.result, tmPlays: hmTmPlays },
  ]) {
    const cdnPlayers = Array.isArray(sideInfo.cdnSide.players) ? sideInfo.cdnSide.players : [];
    const teamMeta = NBA_TEAMS_MAP[sideInfo.teamAbbr];
    for (const cp of cdnPlayers) {
      const pid = String(cp?.personId || "").trim();
      if (!pid) continue;
      const playedFlag = String(cp?.played || "") === "1";
      const minutes = parseCdnIsoMinutes(cp?.statistics?.minutes);
      if (!playedFlag || minutes <= 0) continue;
      const bio = biosMap?.get ? biosMap.get(pid) : null;
      const fullName = String(cp?.name || "").trim() || [cp?.firstName, cp?.familyName].map((s) => String(s || "").trim()).filter(Boolean).join(" ") || bio?.name || pid;
      const pos = String(cp?.position || "").trim() || bio?.position || "G-F";
      const jersey = String(cp?.jerseyNum ?? bio?.jersey ?? "").trim();
      const st = cp.statistics || {};
      const pts = Number(st.points) || 0;
      const oreb = Number(st.reboundsOffensive) || 0;
      const dreb = Number(st.reboundsDefensive) || 0;
      const reb = Number(st.reboundsTotal) || oreb + dreb;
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
      const efgPct = fga > 0 ? round1((fgm + 0.5 * fg3m) / fga * 100) : 0;
      const tsDenom = 2 * (fga + 0.44 * fta);
      const tsPct = tsDenom > 0 ? round1(pts / tsDenom * 100) : 0;
      const plPoss = fga + 0.44 * fta + tov;
      const effGameMins = Math.max(gameMins, minutes);
      const usgEst = minutes > 0 && sideInfo.tmPlays > 0 ? round1(Math.min(55, Math.max(0, plPoss / (sideInfo.tmPlays * (minutes / effGameMins)) * 100))) : 0;
      const gmSc = computeHollingerGameScore({ pts, fgm, fga, ftm, fta, oreb, dreb, stl, ast, blk, pf, tov });
      const isStarter = cp?.starter === "1" || cp?.starter === true || cp?.starter === 1;
      playerLogs.push({
        playerId: pid,
        playerName: fullName,
        position: pos,
        jersey,
        eventId: ref.gameId,
        date: ref.dateIso,
        seasonLabel: "2026-27",
        teamAbbr: sideInfo.teamAbbr,
        teamId: teamMeta?.id || "",
        opponentAbbr: sideInfo.oppAbbr,
        opponentName: NBA_TEAMS_MAP[sideInfo.oppAbbr]?.name || sideInfo.oppAbbr,
        isHome: sideInfo.isHome,
        result: sideInfo.result,
        scoreDisplay,
        restDays: null,
        isBackToBack: false,
        isStarter,
        minutes,
        points: pts,
        rebounds: reb,
        oreb,
        dreb,
        assists: ast,
        steals: stl,
        blocks: blk,
        stocks: stl + blk,
        turnovers: tov,
        fouls: pf,
        plusMinus: pm,
        fgm,
        fga,
        fgPct,
        fg3m,
        fg3a,
        fg3Pct,
        ftm,
        fta,
        ftPct,
        pra: pts + reb + ast,
        tsPct,
        efgPct,
        usgEst,
        gameScore: gmSc,
        isExhibition: true,
      });
    }
  }
  return {
    eventId: ref.gameId,
    date: ref.dateIso,
    seasonLabel: "2026-27",
    competitionType: ref.competitionType || "nba_cup_final",
    competitionLabel: ref.competitionLabel || "Final Emirates NBA Cup",
    gameLabel: ref.gameLabel || "Emirates NBA Cup Championship",
    isExhibition: true,
    awayAbbr,
    homeAbbr,
    arenaName: String(cdnGame?.arena?.arenaName || ref.arenaName || "").trim(),
    arenaCity: String(cdnGame?.arena?.arenaCity || ref.arenaCity || "").trim(),
    awayLog,
    homeLog,
    playerLogs,
  };
}

async function getCompletedSpecialExhibitionGames2027(biosMap = null, options?: { forceRefresh?: boolean; timeoutMs?: number }) {
  const forceRefresh = Boolean(options?.forceRefresh);
  const timeoutMs = options?.timeoutMs ?? 3500;
  const diskGames = readNbaSpecialGamesFromDisk();
  for (const dg of diskGames) {
    if (dg?.eventId && !specialGamesPermanentCache.has(dg.eventId)) {
      specialGamesPermanentCache.set(dg.eventId, dg);
    }
  }
  const nowMs = Date.now();
  const todayIso = getEasternTodayIso();
  const shouldCheckLive = forceRefresh || nowMs - specialGamesHydratedAtMs > 10 * 60 * 1e3;
  if (shouldCheckLive) {
    specialGamesHydratedAtMs = nowMs;
    try {
      const liveSched = await fetchLiveCdnSchedule2027(timeoutMs, forceRefresh);
      const specRefs = (liveSched?.specialExhibitionGames || []).filter((ref) => {
        if (ref.dateIso > todayIso) return false;
        if (ref.confirmedFinal) return true;
        if (ref.dateIso < todayIso) return true;
        if (ref.dateTimeUtc) {
          const tipMs = Date.parse(ref.dateTimeUtc);
          return !Number.isNaN(tipMs) && nowMs - tipMs >= 100 * 60 * 1e3;
        }
        return false;
      });
      for (const ref of specRefs) {
        if (!forceRefresh && specialGamesPermanentCache.has(ref.gameId)) continue;
        try {
          const cachedBox = cdnBoxscorePermanentCache.get(ref.gameId);
          let gameObj = cachedBox || null;
          if (!gameObj) {
            const raw = await fetchCdnJsonWithTimeout(
              `https://cdn.nba.com/static/json/liveData/boxscore/boxscore_${ref.gameId}.json`,
              Math.min(2800, Math.max(900, timeoutMs))
            );
            gameObj = raw?.game || null;
          }
          if (!gameObj) continue;
          const statusNum = Number(gameObj.gameStatus) || 0;
          const statusTxt = String(gameObj.gameStatusText || "").trim();
          const isFinal = statusNum === 3 || /^final/i.test(statusTxt);
          if (!isFinal) continue;
          cdnBoxscorePermanentCache.set(ref.gameId, gameObj);
          const rec = buildSpecialExhibitionGameRecord(ref, gameObj, biosMap);
          if (rec) {
            specialGamesPermanentCache.set(ref.gameId, rec);
          }
        } catch {
          // Non-blocking fallback
        }
      }
    } catch {
      // Offline / snapshot-only mode: keep persisted disk games
    }
  }
  return [...specialGamesPermanentCache.values()].sort((a, b) =>
    String(b.date || "").localeCompare(String(a.date || "")) || String(b.eventId || "").localeCompare(String(a.eventId || ""))
  );
}

async function syncSpecialExhibitionGames2027ToDisk(biosMap = null, options?: { generatedAt?: string }) {
  const games = await getCompletedSpecialExhibitionGames2027(biosMap, { forceRefresh: true, timeoutMs: 6000 });
  if (games.length === 0) return null;
  return writeNbaSpecialGamesToDisk(games, { generatedAt: options?.generatedAt });
}
async function fetchEspnFallbackForMissingRefs(stillMissing, biosMap, remainingBudgetMs, lookbackDays = 3) {
  if (stillMissing.length === 0 || remainingBudgetMs < 900) return [];
  const todayIso = getEasternTodayIso();
  const minDateIso = addDaysIso(todayIso, -Math.max(3, lookbackDays));
  const recentMissing = stillMissing.filter((r) => r.dateIso >= minDateIso);
  if (recentMissing.length === 0) return [];
  const bioByNormAndTeam = new Map();
  const bioByNormOnly = new Map();
  for (const b of biosMap.values()) {
    const n = normalizeLookupNamePlain(b.name);
    if (!n) continue;
    bioByNormAndTeam.set(`${n}|${b.teamAbbr}`, b);
    if (!bioByNormOnly.has(n)) bioByNormOnly.set(n, b);
  }
  const maxDates = lookbackDays > 3 ? 12 : 3;
  const datesToQuery = Array.from(new Set(recentMissing.map((r) => r.dateIso))).slice(0, maxDates);
  const startedAt = Date.now();
  const recovered = [];
  for (const dateIso of datesToQuery) {
    const budgetLeft = remainingBudgetMs - (Date.now() - startedAt);
    if (budgetLeft < 700) break;
    const ymd = dateIso.replace(/-/g, "");
    try {
      const sb = await fetchCdnJsonWithTimeout(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${ymd}`, Math.min(1800, budgetLeft));
      const events = Array.isArray(sb?.events) ? sb.events : [];
      const matchingPairs = [];
      for (const ev of events) {
        const comp = ev?.competitions?.[0];
        const completed = Boolean(comp?.status?.type?.completed || ev?.status?.type?.completed);
        if (!completed) continue;
        const competitors = Array.isArray(comp?.competitors) ? comp.competitors : [];
        const awayComp = competitors.find((c) => c?.homeAway === "away");
        const homeComp = competitors.find((c) => c?.homeAway === "home");
        const awayAbbr = normalizeEspnTricode(awayComp?.team?.abbreviation);
        const homeAbbr = normalizeEspnTricode(homeComp?.team?.abbreviation);
        const refMatch = recentMissing.find((r) => r.dateIso === dateIso && r.awayAbbr === awayAbbr && r.homeAbbr === homeAbbr);
        const espnEventId = String(ev?.id || "").trim();
        if (refMatch && espnEventId) {
          matchingPairs.push({ ref: refMatch, espnEventId });
        }
      }
      if (matchingPairs.length === 0) continue;
      const summaries = await Promise.allSettled(matchingPairs.map(async ({ ref, espnEventId }) => {
        const sumRaw = await fetchCdnJsonWithTimeout(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${espnEventId}`, Math.min(2200, Math.max(800, remainingBudgetMs - (Date.now() - startedAt))));
        const bsPlayers = Array.isArray(sumRaw?.boxscore?.players) ? sumRaw.boxscore.players : [];
        const headerComps = sumRaw?.header?.competitions?.[0]?.competitors || [];
        const buildCdnSide = (targetAbbr) => {
          const pBlock = bsPlayers.find((b) => normalizeEspnTricode(b?.team?.abbreviation) === targetAbbr);
          const hComp = headerComps.find((c) => normalizeEspnTricode(c?.team?.abbreviation) === targetAbbr);
          const statGroup = pBlock?.statistics?.[0] || {};
          const labels = Array.isArray(statGroup.labels) ? statGroup.labels.map((l) => String(l || "").toUpperCase()) : [];
          const athletes = Array.isArray(statGroup.athletes) ? statGroup.athletes : [];
          const idxOf = (lbl) => labels.indexOf(lbl);
          const parseMadeAtt = (val) => {
            const m = String(val || "").match(/^(\d+)-(\d+)$/);
            return m ? [Number(m[1]) || 0, Number(m[2]) || 0] : [0, 0];
          };
          const playersOut = [];
          for (const athEntry of athletes) {
            if (athEntry?.didNotPlay) continue;
            const statsArr = Array.isArray(athEntry?.stats) ? athEntry.stats.map(String) : [];
            if (statsArr.length === 0) continue;
            const rawName = String(athEntry?.athlete?.displayName || "").trim();
            const normName = normalizeLookupNamePlain(rawName);
            const matchedBio = bioByNormAndTeam.get(`${normName}|${targetAbbr}`) || bioByNormOnly.get(normName);
            const personId = matchedBio?.id || `espn_${String(athEntry?.athlete?.id || normName)}`;
            const minStr = statsArr[idxOf("MIN")] || "0";
            const mins = parseCdnIsoMinutes(minStr);
            if (mins <= 0) continue;
            const [fgm, fga] = parseMadeAtt(statsArr[idxOf("FG")]);
            const [fg3m, fg3a] = parseMadeAtt(statsArr[idxOf("3PT")]);
            const [ftm, fta] = parseMadeAtt(statsArr[idxOf("FT")]);
            const oreb = Number(statsArr[idxOf("OREB")]) || 0;
            const dreb = Number(statsArr[idxOf("DREB")]) || 0;
            const reb = Number(statsArr[idxOf("REB")]) || oreb + dreb;
            const ast = Number(statsArr[idxOf("AST")]) || 0;
            const stl = Number(statsArr[idxOf("STL")]) || 0;
            const blk = Number(statsArr[idxOf("BLK")]) || 0;
            const tov = Number(statsArr[idxOf("TO")]) || 0;
            const pf = Number(statsArr[idxOf("PF")]) || 0;
            const pm = Number(statsArr[idxOf("+/-")]) || 0;
            const pts = Number(statsArr[idxOf("PTS")]) || 0;
            const starterFlag = athEntry?.starter === true ? "1" : "0";
            playersOut.push({ personId, name: matchedBio?.name || rawName, position: matchedBio?.position || String(athEntry?.athlete?.position?.abbreviation || "G-F"), jerseyNum: matchedBio?.jersey || String(athEntry?.athlete?.jersey || ""), starter: starterFlag, played: "1", statistics: { minutes: minStr, points: pts, fieldGoalsMade: fgm, fieldGoalsAttempted: fga, threePointersMade: fg3m, threePointersAttempted: fg3a, freeThrowsMade: ftm, freeThrowsAttempted: fta, reboundsOffensive: oreb, reboundsDefensive: dreb, reboundsTotal: reb, assists: ast, steals: stl, blocks: blk, turnovers: tov, foulsPersonal: pf, plusMinusPoints: pm } });
          }
          const scoreNum = Number(hComp?.score) || playersOut.reduce((acc, p) => acc + (Number(p.statistics.points) || 0), 0);
          return { teamTricode: targetAbbr, score: scoreNum, statistics: {}, players: playersOut };
        };
        const awaySide = buildCdnSide(ref.awayAbbr);
        const homeSide = buildCdnSide(ref.homeAbbr);
        if (awaySide.score <= 0 || homeSide.score <= 0) {
          throw new Error("Incomplete ESPN boxscore");
        }
        const synthesized = { gameId: ref.gameId, gameStatus: 3, gameStatusText: "Final", awayTeam: awaySide, homeTeam: homeSide };
        cdnBoxscorePermanentCache.set(ref.gameId, synthesized);
        return { ref, cdnGame: synthesized };
      }));
      for (const s of summaries) {
        if (s.status === "fulfilled") {
          recovered.push(s.value);
        }
      }
    } catch {
    }
  }
  return recovered;
}
const SNAPSHOT_STALE_THRESHOLD_HOURS = 36;
const cdnBoxscorePermanentCache = new Map();
const cdnNotYetFinalCooldown = new Map();
let lastDeltaIntegrityReport: {
  checkedAt: string;
  checkedAtMs: number;
  snapshotGamesCount: number;
  snapshotLastGameDate: string | null;
  latestCompletedGameDate: string | null;
  recoveredDeltaGames: number;
  missingGamesCount: number;
  missingDateRange: { from: string; to: string } | null;
  hasGap: boolean;
} | null = null;

function collectDatasetGameStats(dataset: { teamsByAbbr?: Map<string, any> } | { teams?: any[] } | null): {
  eventIds: Set<string>;
  gamesCount: number;
  lastGameDate: string | null;
} {
  const eventIds = new Set<string>();
  let lastGameDate: string | null = null;
  if (!dataset) return { eventIds, gamesCount: 0, lastGameDate: null };
  const teamsIter =
    "teamsByAbbr" in dataset && dataset.teamsByAbbr
      ? dataset.teamsByAbbr.values()
      : Array.isArray((dataset as any).teams)
      ? (dataset as any).teams
      : [];
  for (const tm of teamsIter) {
    const games = Array.isArray(tm?.games) ? tm.games : [];
    for (const g of games) {
      if (g?.eventId) eventIds.add(String(g.eventId));
      const d = typeof g?.date === "string" ? g.date.slice(0, 10) : "";
      if (d && (!lastGameDate || d > lastGameDate)) {
        lastGameDate = d;
      }
    }
  }
  return { eventIds, gamesCount: eventIds.size, lastGameDate };
}

function getConservativeCompletedScheduleRefs2027(): Array<{
  gameId: string;
  dateIso: string;
  dateTimeUtc: string;
  awayAbbr: string;
  homeAbbr: string;
}> {
  const todayIso = getEasternTodayIso();
  const nowMs = Date.now();
  const byId = new Map<string, {
    gameId: string;
    dateIso: string;
    dateTimeUtc: string;
    awayAbbr: string;
    homeAbbr: string;
  }>();
  const combinedSource = [
    ...STATIC_SCHEDULE_2027,
    ...(liveCdnSchedule2027Cache?.regularSeasonGames || []),
  ];
  for (const sg of combinedSource) {
    if (!/^00226\d{5}$/.test(sg.gameId)) continue;
    if (sg.dateIso > todayIso) continue;
    const isConfirmedFinal = Boolean((sg as any).confirmedFinal);
    if (!isConfirmedFinal) {
      if (sg.dateIso === todayIso) {
        if (!sg.dateTimeUtc) continue;
        const tipMs = Date.parse(sg.dateTimeUtc);
        // 210 minutes (3.5h) after tipoff to avoid false alarms during in-progress games
        if (Number.isNaN(tipMs) || nowMs - tipMs < 210 * 60 * 1e3) continue;
      } else if (sg.dateTimeUtc) {
        const tipMs = Date.parse(sg.dateTimeUtc);
        // Late West Coast games from yesterday ET may still be playing in early AM UTC
        if (!Number.isNaN(tipMs) && nowMs - tipMs < 210 * 60 * 1e3) continue;
      }
    }
    byId.set(sg.gameId, {
      gameId: sg.gameId,
      dateIso: sg.dateIso,
      dateTimeUtc: sg.dateTimeUtc || "",
      awayAbbr: sg.awayAbbr,
      homeAbbr: sg.homeAbbr,
    });
  }
  const out = [...byId.values()];
  out.sort((a, b) => (a.dateIso + "T" + a.dateTimeUtc).localeCompare(b.dateIso + "T" + b.dateTimeUtc));
  return out;
}

function getDataIntegrityStatus(liveDataset2027?: { teamsByAbbr?: Map<string, any> } | null) {
  const nowMs = Date.now();
  const checkedAt = new Date(nowMs).toISOString();
  const runtime = process.env.VERCEL ? "vercel-serverless" : "node-server";

  // Ensure 2026-27 disk snapshot metadata is hydrated in memory so /api/health always sees real generatedAt & games
  let diskSnap27 = readNbaSeasonSnapshotFromDisk("2026-27");
  const snapMeta = readNbaSnapshotMetadataFromDisk();
  const snapshotGeneratedAt = snapMeta.snapshotGeneratedAt || null;
  const generatedMs = snapshotGeneratedAt ? Date.parse(snapshotGeneratedAt) : Number.NaN;
  const snapshotAgeHours = Number.isFinite(generatedMs)
    ? Math.max(0, round1((nowMs - generatedMs) / 3600000))
    : null;

  const diskStats = collectDatasetGameStats(diskSnap27);
  const completedSchedule = getConservativeCompletedScheduleRefs2027();
  const latestScheduleCompletedDate =
    completedSchedule.length > 0 ? completedSchedule[completedSchedule.length - 1].dateIso : null;

  const pendingOnDisk = completedSchedule.filter((r) => !diskStats.eventIds.has(r.gameId));
  // Only flag stale (>36h) when active-season completed games exist that haven't been consolidated to disk
  const isStale =
    snapshotAgeHours !== null &&
    snapshotAgeHours > SNAPSHOT_STALE_THRESHOLD_HOURS &&
    pendingOnDisk.length > 0;

  let recoveredDeltaGames = 0;
  let missingGamesCount = 0;
  let missingDateRange: { from: string; to: string } | null = null;
  let hasGap = false;
  let latestCompletedGameDate = latestScheduleCompletedDate || diskStats.lastGameDate;

  if (liveDataset2027) {
    const liveStats = collectDatasetGameStats(liveDataset2027);
    recoveredDeltaGames = Math.max(0, liveStats.gamesCount - diskStats.gamesCount);
    if (liveStats.lastGameDate && (!latestCompletedGameDate || liveStats.lastGameDate > latestCompletedGameDate)) {
      latestCompletedGameDate = liveStats.lastGameDate;
    }
    const stillMissing = completedSchedule.filter((r) => {
      if (liveStats.eventIds.has(r.gameId)) return false;
      const coolUntil = cdnNotYetFinalCooldown.get(r.gameId) || 0;
      if (coolUntil > nowMs) return false;
      return true;
    });
    missingGamesCount = stillMissing.length;
    if (stillMissing.length > 0) {
      missingDateRange = {
        from: stillMissing[0].dateIso,
        to: stillMissing[stillMissing.length - 1].dateIso,
      };
      hasGap = true;
    }
    if (lastDeltaIntegrityReport && nowMs - lastDeltaIntegrityReport.checkedAtMs < 15 * 60 * 1e3) {
      recoveredDeltaGames = Math.max(recoveredDeltaGames, lastDeltaIntegrityReport.recoveredDeltaGames);
    }
  } else if (lastDeltaIntegrityReport && nowMs - lastDeltaIntegrityReport.checkedAtMs < 15 * 60 * 1e3) {
    recoveredDeltaGames = lastDeltaIntegrityReport.recoveredDeltaGames;
    missingGamesCount = lastDeltaIntegrityReport.missingGamesCount;
    missingDateRange = lastDeltaIntegrityReport.missingDateRange;
    hasGap = lastDeltaIntegrityReport.hasGap;
    if (
      lastDeltaIntegrityReport.latestCompletedGameDate &&
      (!latestCompletedGameDate || lastDeltaIntegrityReport.latestCompletedGameDate > latestCompletedGameDate)
    ) {
      latestCompletedGameDate = lastDeltaIntegrityReport.latestCompletedGameDate;
    }
  } else if (pendingOnDisk.length > 0) {
    // Cold /api/health before any bootstrap run:
    // Only mark as a real gap if snapshot is stale (>36h) or pending backlog exceeds normal 1-day cron margin
    const todayIso = getEasternTodayIso();
    const twoDaysAgoIso = addDaysIso(todayIso, -2);
    const hasMultiDayPending = pendingOnDisk[0].dateIso <= twoDaysAgoIso || pendingOnDisk.length > 16;
    if (isStale || hasMultiDayPending) {
      missingGamesCount = pendingOnDisk.length;
      missingDateRange = {
        from: pendingOnDisk[0].dateIso,
        to: pendingOnDisk[pendingOnDisk.length - 1].dateIso,
      };
      hasGap = true;
    }
  }

  const status: "ok" | "degraded" = isStale || hasGap ? "degraded" : "ok";
  return {
    status,
    staleThresholdHours: SNAPSHOT_STALE_THRESHOLD_HOURS,
    snapshotGeneratedAt,
    snapshotAgeHours,
    isStale,
    snapshotGamesCount: diskStats.gamesCount,
    snapshotLastGameDate: diskStats.lastGameDate,
    latestCompletedGameDate,
    recoveredDeltaGames,
    missingGamesCount,
    missingDateRange,
    hasGap,
    runtime,
    checkedAt,
  };
}

async function applyCdnDeltaGamesTo2027(dataset, biosMap, options) {
  const maxGamesToFetch = options?.maxGamesToFetch ?? 64;
  const timeoutBudgetMs = options?.timeoutBudgetMs ?? 5500;
  const forceRefresh = options?.forceRefresh ?? false;
  const startedAt = Date.now();
  const baseStats = collectDatasetGameStats(dataset);
  const candidateRefs = await discoverCandidateCompletedGames2027(Math.min(1600, timeoutBudgetMs));
  if (candidateRefs.length === 0) {
    lastDeltaIntegrityReport = {
      checkedAt: new Date().toISOString(),
      checkedAtMs: Date.now(),
      snapshotGamesCount: baseStats.gamesCount,
      snapshotLastGameDate: baseStats.lastGameDate,
      latestCompletedGameDate: baseStats.lastGameDate,
      recoveredDeltaGames: 0,
      missingGamesCount: 0,
      missingDateRange: null,
      hasGap: false,
    };
    return 0;
  }
  const existingEventIds = new Set(baseStats.eventIds);
  const nowMs = Date.now();
  const allMissingRefs = candidateRefs
    .filter((ref) => {
      if (existingEventIds.has(ref.gameId)) return false;
      if (!forceRefresh && !ref.confirmedFinal) {
        const coolUntil = cdnNotYetFinalCooldown.get(ref.gameId) || 0;
        if (coolUntil > nowMs) return false;
      }
      return true;
    })
    // CRITICAL: Chronological ascending order (oldest missing date first) so multi-day recovery never leaves mid-season holes
    .sort((a, b) =>
      (a.dateIso + "T" + (a.dateTimeUtc || "")).localeCompare(b.dateIso + "T" + (b.dateTimeUtc || ""))
    );

  const latestCandidateDate = candidateRefs.reduce(
    (maxD, r) => (r.dateIso > maxD ? r.dateIso : maxD),
    baseStats.lastGameDate || ""
  ) || null;

  if (allMissingRefs.length === 0) {
    const diskStats = collectDatasetGameStats(readNbaSeasonSnapshotFromDisk("2026-27"));
    const recoveredVsDisk = Math.max(0, baseStats.gamesCount - diskStats.gamesCount);
    lastDeltaIntegrityReport = {
      checkedAt: new Date().toISOString(),
      checkedAtMs: Date.now(),
      snapshotGamesCount: diskStats.gamesCount || baseStats.gamesCount,
      snapshotLastGameDate: diskStats.lastGameDate || baseStats.lastGameDate,
      latestCompletedGameDate: latestCandidateDate || baseStats.lastGameDate,
      recoveredDeltaGames: recoveredVsDisk,
      missingGamesCount: 0,
      missingDateRange: null,
      hasGap: false,
    };
    return 0;
  }

  const missingRefs = allMissingRefs.slice(0, maxGamesToFetch);
  const deferredRefs = allMissingRefs.slice(maxGamesToFetch);
  const fetchedGames = [];
  const failedRefs = [];
  const notYetFinalIds = new Set<string>();
  const batchSize = 10;
  for (let i = 0; i < missingRefs.length; i += batchSize) {
    const elapsed = Date.now() - startedAt;
    const remainingMs = timeoutBudgetMs - elapsed;
    if (remainingMs < 550) {
      failedRefs.push(...missingRefs.slice(i));
      break;
    }
    const slice = missingRefs.slice(i, i + batchSize);
    const settled = await Promise.allSettled(slice.map(async (ref) => {
      const memHit = cdnBoxscorePermanentCache.get(ref.gameId);
      if (memHit) return { ref, cdnGame: memHit };
      const raw = await fetchCdnJsonWithTimeout(`https://cdn.nba.com/static/json/liveData/boxscore/boxscore_${ref.gameId}.json`, Math.min(2200, Math.max(650, remainingMs)));
      const gameObj = raw?.game;
      if (!gameObj) {
        throw new Error(`Empty CDN boxscore for ${ref.gameId}`);
      }
      const statusNum = Number(gameObj.gameStatus) || 0;
      const statusTxt = String(gameObj.gameStatusText || "").trim();
      const isFinal = statusNum === 3 || /^final/i.test(statusTxt);
      if (!isFinal) {
        cdnNotYetFinalCooldown.set(ref.gameId, Date.now() + 3 * 60 * 1e3);
        throw new Error(`Game ${ref.gameId} not yet Final (${statusTxt})`);
      }
      cdnBoxscorePermanentCache.set(ref.gameId, gameObj);
      return { ref, cdnGame: gameObj };
    }));
    for (let idx = 0; idx < settled.length; idx++) {
      const s = settled[idx];
      if (s.status === "fulfilled") {
        fetchedGames.push(s.value);
      } else {
        const reason = String(s.reason || "");
        if (reason.includes("not yet Final")) {
          notYetFinalIds.add(slice[idx].gameId);
        } else {
          failedRefs.push(slice[idx]);
        }
      }
    }
  }
  if (failedRefs.length > 0) {
    const remainingForEspn = timeoutBudgetMs - (Date.now() - startedAt);
    if (remainingForEspn >= 900) {
      const oldestFailedDate = failedRefs[0]?.dateIso;
      const daysBackNeeded = oldestFailedDate
        ? Math.max(3, Math.min(14, diffDaysIso(oldestFailedDate, getEasternTodayIso()) + 1))
        : 3;
      const lookbackDays = options?.lookbackDays ?? (timeoutBudgetMs >= 15e3 ? 14 : daysBackNeeded);
      const espnRecovered = await fetchEspnFallbackForMissingRefs(failedRefs, biosMap, remainingForEspn, lookbackDays);
      fetchedGames.push(...espnRecovered);
    }
  }
  const recoveredIds = new Set(fetchedGames.map((fg) => fg.ref.gameId));
  const conservativeCompletedIds = new Set(getConservativeCompletedScheduleRefs2027().map((r) => r.gameId));
  const unrecoveredRefs = [...failedRefs, ...deferredRefs]
    .filter((r) => {
      if (recoveredIds.has(r.gameId) || notYetFinalIds.has(r.gameId)) return false;
      // Only count confirmed-final or conservatively-completed games as actual missing gaps
      return Boolean(r.confirmedFinal) || conservativeCompletedIds.has(r.gameId);
    })
    .sort((a, b) => (a.dateIso + "T" + (a.dateTimeUtc || "")).localeCompare(b.dateIso + "T" + (b.dateTimeUtc || "")));

  lastDeltaIntegrityReport = {
    checkedAt: new Date().toISOString(),
    checkedAtMs: Date.now(),
    snapshotGamesCount: baseStats.gamesCount,
    snapshotLastGameDate: baseStats.lastGameDate,
    latestCompletedGameDate: latestCandidateDate,
    recoveredDeltaGames: fetchedGames.length,
    missingGamesCount: unrecoveredRefs.length,
    missingDateRange:
      unrecoveredRefs.length > 0
        ? {
            from: unrecoveredRefs[0].dateIso,
            to: unrecoveredRefs[unrecoveredRefs.length - 1].dateIso,
          }
        : null,
    hasGap: unrecoveredRefs.length > 0,
  };
  if (fetchedGames.length === 0) return 0;
  const touchedPlayers = new Set();
  for (const { ref, cdnGame } of fetchedGames) {
    const awayTeamCdn = cdnGame.awayTeam || {};
    const homeTeamCdn = cdnGame.homeTeam || {};
    const awayAbbr = String(awayTeamCdn.teamTricode || ref.awayAbbr).trim().toUpperCase();
    const homeAbbr = String(homeTeamCdn.teamTricode || ref.homeAbbr).trim().toUpperCase();
    const awayTeamSummary = dataset.teamsByAbbr.get(awayAbbr);
    const homeTeamSummary = dataset.teamsByAbbr.get(homeAbbr);
    if (!awayTeamSummary || !homeTeamSummary) continue;
    if (awayTeamSummary.games.some((x) => x.eventId === ref.gameId)) continue;
    const extractTeamTotals = (cdnSide) => {
      const st = cdnSide.statistics || {};
      const playersArr = Array.isArray(cdnSide.players) ? cdnSide.players : [];
      const sumPl = (field) => playersArr.reduce((acc, p) => acc + (Number(p?.statistics?.[field]) || 0), 0);
      const pts = Number(cdnSide.score) || Number(st.points) || sumPl("points");
      const fgm = Number(st.fieldGoalsMade) || sumPl("fieldGoalsMade");
      const fga = Number(st.fieldGoalsAttempted) || sumPl("fieldGoalsAttempted");
      const fg3m = Number(st.threePointersMade) || sumPl("threePointersMade");
      const fg3a = Number(st.threePointersAttempted) || sumPl("threePointersAttempted");
      const ftm = Number(st.freeThrowsMade) || sumPl("freeThrowsMade");
      const fta = Number(st.freeThrowsAttempted) || sumPl("freeThrowsAttempted");
      const oreb = Number(st.reboundsOffensive) || sumPl("reboundsOffensive");
      const dreb = Number(st.reboundsDefensive) || sumPl("reboundsDefensive");
      const reb = Number(st.reboundsTotal) || Number(st.reboundsPersonal) || oreb + dreb;
      const ast = Number(st.assists) || sumPl("assists");
      const stl = Number(st.steals) || sumPl("steals");
      const blk = Number(st.blocks) || sumPl("blocks");
      const tov = Number(st.turnoversTotal) || Number(st.turnovers) || sumPl("turnovers");
      const teamTotalMins = parseCdnIsoMinutes(st.minutes) || playersArr.reduce((acc, p) => acc + parseCdnIsoMinutes(p?.statistics?.minutes), 0) || 240;
      return { pts, fgm, fga, fg3m, fg3a, ftm, fta, oreb, dreb, reb, ast, stl, blk, tov, gameMins: Math.max(48, teamTotalMins / 5) };
    };
    const aw = extractTeamTotals(awayTeamCdn);
    const hm = extractTeamTotals(homeTeamCdn);
    if (aw.pts <= 0 && hm.pts <= 0) continue;
    const gameMins = Math.max(aw.gameMins, hm.gameMins, 48);
    const awPossRaw = aw.fga + 0.4 * aw.fta - 1.07 * (aw.oreb / Math.max(1, aw.oreb + hm.dreb)) * (aw.fga - aw.fgm) + aw.tov;
    const hmPossRaw = hm.fga + 0.4 * hm.fta - 1.07 * (hm.oreb / Math.max(1, hm.oreb + aw.dreb)) * (hm.fga - hm.fgm) + hm.tov;
    const poss = Math.max(1, round1(0.5 * (awPossRaw + hmPossRaw)));
    const pace = round1(poss / gameMins * 48);
    const buildTeamLog = (me, opp, oppAbbr, isHome) => {
      const offRtg = round1(me.pts / poss * 100);
      const defRtg = round1(opp.pts / poss * 100);
      const netRtg = round1(offRtg - defRtg);
      const fgPct = me.fga > 0 ? round1(me.fgm / me.fga * 100) : 0;
      const fg3Pct = me.fg3a > 0 ? round1(me.fg3m / me.fg3a * 100) : 0;
      const ftPct = me.fta > 0 ? round1(me.ftm / me.fta * 100) : 0;
      const efgPct = me.fga > 0 ? round1((me.fgm + 0.5 * me.fg3m) / me.fga * 100) : 0;
      const tsDenom = 2 * (me.fga + 0.44 * me.fta);
      const tsPct = tsDenom > 0 ? round1(me.pts / tsDenom * 100) : 0;
      const orebPct = me.oreb + opp.dreb > 0 ? round1(me.oreb / (me.oreb + opp.dreb) * 100) : 0;
      const tovDenom = me.fga + 0.44 * me.fta + me.tov;
      const tovPct = tovDenom > 0 ? round1(me.tov / tovDenom * 100) : 0;
      return { eventId: ref.gameId, date: ref.dateIso, seasonLabel: "2026-27", opponentAbbr: oppAbbr, opponentName: NBA_TEAMS_MAP[oppAbbr]?.name || oppAbbr, isHome, result: me.pts > opp.pts ? "W" : "L", pointsFor: me.pts, pointsAgainst: opp.pts, differential: me.pts - opp.pts, totalPoints: me.pts + opp.pts, restDays: null, isBackToBack: false, fgm: me.fgm, fga: me.fga, fgPct, fg3m: me.fg3m, fg3a: me.fg3a, fg3Pct, ftm: me.ftm, fta: me.fta, ftPct, oreb: me.oreb, dreb: me.dreb, reb: me.reb, ast: me.ast, stl: me.stl, blk: me.blk, tov: me.tov, poss, offRtg, defRtg, netRtg, pace, efgPct, tsPct, orebPct, tovPct };
    };
    const awayLog = buildTeamLog(aw, hm, homeAbbr, false);
    const homeLog = buildTeamLog(hm, aw, awayAbbr, true);
    awayTeamSummary.games.push(awayLog);
    homeTeamSummary.games.push(homeLog);
    const scoreDisplay = `${aw.pts}-${hm.pts}`;
    const awTmPlays = Math.max(1, aw.fga + 0.44 * aw.fta + aw.tov);
    const hmTmPlays = Math.max(1, hm.fga + 0.44 * hm.fta + hm.tov);
    for (const sideInfo of [{ cdnSide: awayTeamCdn, teamAbbr: awayAbbr, oppAbbr: homeAbbr, isHome: false, result: awayLog.result, tmPlays: awTmPlays }, { cdnSide: homeTeamCdn, teamAbbr: homeAbbr, oppAbbr: awayAbbr, isHome: true, result: homeLog.result, tmPlays: hmTmPlays }]) {
      const cdnPlayers = Array.isArray(sideInfo.cdnSide.players) ? sideInfo.cdnSide.players : [];
      const teamMeta = NBA_TEAMS_MAP[sideInfo.teamAbbr];
      for (const cp of cdnPlayers) {
        const pid = String(cp?.personId || "").trim();
        if (!pid) continue;
        const fullName = String(cp?.name || "").trim() || [cp?.firstName, cp?.familyName].map((s) => String(s || "").trim()).filter(Boolean).join(" ");
        const pos = String(cp?.position || "").trim();
        const jersey = String(cp?.jerseyNum ?? "").trim();
        const existingBio = biosMap.get(pid);
        if (!existingBio) {
          biosMap.set(pid, { id: pid, name: fullName || pid, teamId: teamMeta?.id || "", teamAbbr: sideInfo.teamAbbr, position: pos || "G-F", jersey, height: "", country: "" });
        } else if (sideInfo.teamAbbr && NBA_TEAMS_MAP[sideInfo.teamAbbr]) {
          existingBio.teamAbbr = sideInfo.teamAbbr;
          existingBio.teamId = teamMeta?.id || existingBio.teamId;
          if (jersey) existingBio.jersey = jersey;
          if (pos) existingBio.position = pos;
        }
        const playedFlag = String(cp?.played || "") === "1";
        const minutes = parseCdnIsoMinutes(cp?.statistics?.minutes);
        if (!playedFlag || minutes <= 0) continue;
        const bio = biosMap.get(pid);
        let pSummary = dataset.playersById.get(pid);
        if (!pSummary) {
          pSummary = { id: pid, name: fullName || bio?.name || pid, teamId: teamMeta?.id || bio?.teamId || "", teamAbbr: sideInfo.teamAbbr, teamName: teamMeta?.name || sideInfo.teamAbbr, position: pos || bio?.position || "G-F", jersey: jersey || bio?.jersey || void 0, height: bio?.height || void 0, country: bio?.country || void 0, ...(bio?.birthYear ? { birthYear: bio.birthYear } : {}), ...(bio?.fromYear ? { fromYear: bio.fromYear } : {}), ...(bio?.draftYear ? { draftYear: bio.draftYear } : {}), ...(typeof bio?.experienceYears === "number" ? { experienceYears: bio.experienceYears } : {}), games: [] };
          dataset.playersById.set(pid, pSummary);
        } else {
          pSummary.teamAbbr = sideInfo.teamAbbr;
          pSummary.teamId = teamMeta?.id || pSummary.teamId;
          pSummary.teamName = teamMeta?.name || pSummary.teamName;
          if (!pSummary.birthYear && bio?.birthYear) pSummary.birthYear = bio.birthYear;
          if (!pSummary.country && bio?.country) pSummary.country = bio.country;
          if (!pSummary.fromYear && bio?.fromYear) pSummary.fromYear = bio.fromYear;
          if (!pSummary.draftYear && bio?.draftYear) pSummary.draftYear = bio.draftYear;
          if (typeof pSummary.experienceYears !== "number" && typeof bio?.experienceYears === "number") {
            pSummary.experienceYears = bio.experienceYears;
          }
        }
        if (pSummary.games.some((g) => g.eventId === ref.gameId)) continue;
        const st = cp.statistics || {};
        const pts = Number(st.points) || 0;
        const oreb = Number(st.reboundsOffensive) || 0;
        const dreb = Number(st.reboundsDefensive) || 0;
        const reb = Number(st.reboundsTotal) || oreb + dreb;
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
        const efgPct = fga > 0 ? round1((fgm + 0.5 * fg3m) / fga * 100) : 0;
        const tsDenom = 2 * (fga + 0.44 * fta);
        const tsPct = tsDenom > 0 ? round1(pts / tsDenom * 100) : 0;
        const plPoss = fga + 0.44 * fta + tov;
        const effGameMins = Math.max(gameMins, minutes);
        const usgEst = minutes > 0 && sideInfo.tmPlays > 0 ? round1(Math.min(55, Math.max(0, plPoss / (sideInfo.tmPlays * (minutes / effGameMins)) * 100))) : 0;
        const gmSc = computeHollingerGameScore({ pts, fgm, fga, ftm, fta, oreb, dreb, stl, ast, blk, pf, tov });
        const isStarter = cp?.starter === "1" || cp?.starter === true || cp?.starter === 1;
        const pLog = { eventId: ref.gameId, date: ref.dateIso, seasonLabel: "2026-27", teamAbbr: sideInfo.teamAbbr, teamId: teamMeta?.id || pSummary.teamId, opponentAbbr: sideInfo.oppAbbr, opponentName: NBA_TEAMS_MAP[sideInfo.oppAbbr]?.name || sideInfo.oppAbbr, isHome: sideInfo.isHome, result: sideInfo.result, scoreDisplay, restDays: null, isBackToBack: false, isStarter, minutes, points: pts, rebounds: reb, oreb, dreb, assists: ast, steals: stl, blocks: blk, stocks: stl + blk, turnovers: tov, fouls: pf, plusMinus: pm, fgm, fga, fgPct, fg3m, fg3a, fg3Pct, ftm, fta, ftPct, pra: pts + reb + ast, tsPct, efgPct, usgEst, gameScore: gmSc };
        pSummary.games.push(pLog);
        touchedPlayers.add(pid);
      }
    }
  }
  for (const [abbr, tm] of dataset.teamsByAbbr.entries()) {
    if (!tm.shortName) {
      tm.shortName = getShortTeamName(abbr, tm.name);
    }
    if (!tm.conference) {
      tm.conference = EAST_TEAM_ABBRS.has(abbr) ? "Este" : "Oeste";
    }
    tm.games.sort((a, b) => b.date.localeCompare(a.date));
    for (let i = 0; i < tm.games.length; i++) {
      const cur = tm.games[i];
      const prev = tm.games[i + 1];
      if (prev) {
        const rd = diffDaysIso(prev.date, cur.date);
        cur.restDays = rd;
        cur.isBackToBack = rd === 0;
      } else {
        cur.restDays = null;
        cur.isBackToBack = false;
      }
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
  for (const conf of ["Este", "Oeste"]) {
    const peers = [...dataset.teamsByAbbr.values()].filter((t) => t.conference === conf).sort((a, b) => b.winPct - a.winPct || b.wins - a.wins || b.differential - a.differential);
    const leader = peers[0];
    peers.forEach((t, idx) => {
      t.playoffSeed = idx + 1;
      if (leader) {
        const gb = (leader.wins - t.wins + (t.losses - leader.losses)) / 2;
        t.gamesBehind = gb <= 0 ? "0.0" : gb.toFixed(1);
      }
    });
  }
  for (const pid of touchedPlayers) {
    const p = dataset.playersById.get(pid);
    if (!p) continue;
    p.games.sort((a, b) => b.date.localeCompare(a.date));
    for (let i = 0; i < p.games.length; i++) {
      const cur = p.games[i];
      const prev = p.games[i + 1];
      if (prev) {
        const rd = diffDaysIso(prev.date, cur.date);
        cur.restDays = rd;
        cur.isBackToBack = rd === 0;
      } else {
        cur.restDays = null;
        cur.isBackToBack = false;
      }
    }
  }
  dataset.dataSource = "nba_official_hybrid";
  return fetchedGames.length;
}
export {
  SNAPSHOT_STALE_THRESHOLD_HOURS,
  applyCdnDeltaGamesTo2027,
  fetchLiveCdnSchedule2027,
  getAdvancedSnapshotCandidatePaths,
  getCompletedSpecialExhibitionGames2027,
  getDataIntegrityStatus,
  getPrimaryAdvancedSnapshotWritePath,
  getPrimarySnapshotWritePath,
  getSnapshotCandidatePaths,
  getSnapshotMemoryStats,
  hasNbaSeasonSnapshotOnDisk,
  hydrateSeasonDatasetFromSnapshot,
  isValidAdvancedCoreSnapshotPayload,
  isValidAdvancedSnapshotPayload,
  isValidHeroicShotsPayload,
  isValidSeasonDatasetPayload,
  isValidSnapshotPayload,
  readNbaAdvancedCoreSnapshotFromDisk,
  readNbaAdvancedSnapshotFromDisk,
  readNbaBiosSnapshotFromDisk,
  readNbaHeroicShotsFromDisk,
  readNbaLineupsOnlyFromDisk,
  readNbaSeasonSnapshotFromDisk,
  readNbaSnapshotFromDisk,
  readNbaSnapshotMetadataFromDisk,
  readNbaSpecialGamesFromDisk,
  serializeSeasonDatasetForSnapshot,
  syncSpecialExhibitionGames2027ToDisk,
  writeNbaAdvancedCoreSnapshotToDisk,
  writeNbaAdvancedSnapshotToDisk,
  writeNbaBiosSnapshotToDisk,
  writeNbaHeroicShotsToDisk,
  writeNbaSeasonSnapshotToDisk,
  writeNbaSnapshotToDisk,
  writeNbaSpecialGamesToDisk
};
