import fs from "fs";
import path from "path";
import { executeUpstashCommand, getRedisRestConfig } from "../upstashRedis.ts";
import { bumpEditorialCacheEpoch, loadEditorialConfig } from "../editorialConfigService.ts";
import { sanitizeNarrativePayloadCourtDistances } from "./scoutingTextAndSanitizers.ts";

export const reportMemoryCache = new Map();
export const reportInflight = new Map();
export const reportInflightStartedAt = new Map();
const NARRATIVE_DISK_CACHE_FILE = process.env.VERCEL
  ? "/tmp/radarnba-narratives-cache.json"
  : path.resolve(process.cwd(), "data", "scouting-narratives-cache.json");
let diskNarrativeStoreCache: Record<string, { expiresAt: number; data: any }> | null = null;
let diskNarrativeFlushTimer: ReturnType<typeof setTimeout> | null = null;

function loadDiskNarrativeStore(): Record<string, { expiresAt: number; data: any }> {
  if (diskNarrativeStoreCache) return diskNarrativeStoreCache;
  try {
    if (fs.existsSync(NARRATIVE_DISK_CACHE_FILE)) {
      const raw = fs.readFileSync(NARRATIVE_DISK_CACHE_FILE, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const now = Date.now();
        const pruned: Record<string, { expiresAt: number; data: any }> = {};
        for (const [k, v] of Object.entries(parsed)) {
          if (v && typeof v === "object" && typeof (v as any).expiresAt === "number" && (v as any).expiresAt > now && (v as any).data) {
            pruned[k] = v as { expiresAt: number; data: any };
          }
        }
        diskNarrativeStoreCache = pruned;
        return diskNarrativeStoreCache;
      }
    }
  } catch {
  }
  diskNarrativeStoreCache = {};
  return diskNarrativeStoreCache;
}

function scheduleDiskNarrativeFlush() {
  if (diskNarrativeFlushTimer) return;
  diskNarrativeFlushTimer = setTimeout(() => {
    diskNarrativeFlushTimer = null;
    try {
      const store = loadDiskNarrativeStore();
      const now = Date.now();
      const entries = Object.entries(store)
        .filter(([, v]) => v && v.expiresAt > now)
        .slice(-250);
      const compact = Object.fromEntries(entries);
      diskNarrativeStoreCache = compact;
      if (!process.env.VERCEL) {
        fs.mkdirSync(path.dirname(NARRATIVE_DISK_CACHE_FILE), { recursive: true });
      }
      const tmp = `${NARRATIVE_DISK_CACHE_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(compact), "utf8");
      fs.renameSync(tmp, NARRATIVE_DISK_CACHE_FILE);
    } catch {
    }
  }, 400);
}

export async function readSharedPersistedNarrative(cacheKey: string) {
  const mem = reportMemoryCache.get(cacheKey);
  if (mem && mem.expiresAt > Date.now()) {
    return sanitizeNarrativePayloadCourtDistances(mem.data);
  }
  const diskStore = loadDiskNarrativeStore();
  const diskHit = diskStore[cacheKey];
  if (diskHit && diskHit.expiresAt > Date.now() && diskHit.data) {
    const cleanData = sanitizeNarrativePayloadCourtDistances(diskHit.data);
    reportMemoryCache.set(cacheKey, { ...diskHit, data: cleanData });
    return cleanData;
  }
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    try {
      const raw = await executeUpstashCommand(redisCfg, ["GET", `radarnba:nar:${cacheKey}`], 2500);
      if (raw) {
        const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
        if (parsed && parsed.expiresAt > Date.now() && parsed.data) {
          const cleanData = sanitizeNarrativePayloadCourtDistances(parsed.data);
          const cleanEntry = { ...parsed, data: cleanData };
          reportMemoryCache.set(cacheKey, cleanEntry);
          diskStore[cacheKey] = cleanEntry;
          scheduleDiskNarrativeFlush();
          return cleanData;
        }
      }
    } catch {
    }
  }
  return null;
}

export async function writeSharedPersistedNarrative(cacheKey: string, data: any, ttlMs: number) {
  const entry = { expiresAt: Date.now() + ttlMs, data };
  reportMemoryCache.set(cacheKey, entry);
  if (data?.engineMode !== "gemini_search") return;
  const diskStore = loadDiskNarrativeStore();
  diskStore[cacheKey] = entry;
  scheduleDiskNarrativeFlush();
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    try {
      const ttlSec = Math.max(60, Math.round(ttlMs / 1000));
      await executeUpstashCommand(
        redisCfg,
        ["SET", `radarnba:nar:${cacheKey}`, JSON.stringify(entry), "EX", String(ttlSec)],
        3000
      );
    } catch {
    }
  }
}

export async function purgeSharedPersistedNarrativeCache(opts: {
  scope: "all" | "date" | "game";
  date?: string;
  eventId?: string;
}) {
  const scope = opts.scope;
  const redisCfg = getRedisRestConfig();
  const diskStore = loadDiskNarrativeStore();
  let clearedLocalKeys = 0;

  if (scope === "all") {
    for (const k of [...reportMemoryCache.keys()]) {
      if (k.startsWith("game_narrative_") || k.startsWith("gameday_chronicle_")) {
        reportMemoryCache.delete(k);
        clearedLocalKeys += 1;
      }
    }
    for (const k of Object.keys(diskStore)) {
      if (k.startsWith("game_narrative_") || k.startsWith("gameday_chronicle_")) {
        delete diskStore[k];
      }
    }
    scheduleDiskNarrativeFlush();
    const updatedCfg = await bumpEditorialCacheEpoch();
    return {
      clearedScope: "all" as const,
      cacheEpoch: updatedCfg.cacheEpoch,
      clearedLocalKeys,
      clearedAt: Date.now(),
    };
  }

  const currentCfg = await loadEditorialConfig(true);
  const targetKeys: string[] = [];
  if (scope === "date" && opts.date) {
    targetKeys.push(
      `gameday_chronicle_v34:v2_tactical:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v33:v2_tactical:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v32:v2_tactical:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v31:v2_tactical:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v30:v2_tactical:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v29:v2_tactical:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v28:v2_tactical:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v27:v2_tactical:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v26:v2_tactical:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v25:v2_tactical:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v24:v2_tactical:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v24:v1_classic:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v23:v2_tactical:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v23:v1_classic:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v22:v2_tactical:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v22:v1_classic:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v21:v2_tactical:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v21:v1_classic:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v20:v2_tactical:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v20:v1_classic:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v19:v2_tactical:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v19:v1_classic:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v18:v2_tactical:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v18:v1_classic:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v18:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v17:e${currentCfg.cacheEpoch}:${opts.date}`,
      `gameday_chronicle_v16:${opts.date}`
    );
    for (const k of [...reportMemoryCache.keys()]) {
      if (k.startsWith("gameday_chronicle_") && k.endsWith(`:${opts.date}`)) {
        reportMemoryCache.delete(k);
        clearedLocalKeys += 1;
      }
    }
    for (const k of Object.keys(diskStore)) {
      if (k.startsWith("gameday_chronicle_") && k.endsWith(`:${opts.date}`)) {
        delete diskStore[k];
      }
    }
  } else if (scope === "game" && opts.eventId) {
    targetKeys.push(
      `game_narrative_v26:v2_tactical:e${currentCfg.cacheEpoch}:${opts.eventId}`,
      `game_narrative_v25:v2_tactical:e${currentCfg.cacheEpoch}:${opts.eventId}`,
      `game_narrative_v24:v2_tactical:e${currentCfg.cacheEpoch}:${opts.eventId}`,
      `game_narrative_v23:v2_tactical:e${currentCfg.cacheEpoch}:${opts.eventId}`,
      `game_narrative_v22:v2_tactical:e${currentCfg.cacheEpoch}:${opts.eventId}`,
      `game_narrative_v21:v2_tactical:e${currentCfg.cacheEpoch}:${opts.eventId}`,
      `game_narrative_v21:v1_classic:e${currentCfg.cacheEpoch}:${opts.eventId}`,
      `game_narrative_v20:v2_tactical:e${currentCfg.cacheEpoch}:${opts.eventId}`,
      `game_narrative_v20:v1_classic:e${currentCfg.cacheEpoch}:${opts.eventId}`,
      `game_narrative_v19:v2_tactical:e${currentCfg.cacheEpoch}:${opts.eventId}`,
      `game_narrative_v19:v1_classic:e${currentCfg.cacheEpoch}:${opts.eventId}`,
      `game_narrative_v18:v2_tactical:e${currentCfg.cacheEpoch}:${opts.eventId}`,
      `game_narrative_v18:v1_classic:e${currentCfg.cacheEpoch}:${opts.eventId}`,
      `game_narrative_v18:e${currentCfg.cacheEpoch}:${opts.eventId}`,
      `game_narrative_v17:e${currentCfg.cacheEpoch}:${opts.eventId}`,
      `game_narrative_v16:${opts.eventId}`
    );
    for (const k of [...reportMemoryCache.keys()]) {
      if (k.startsWith("game_narrative_") && k.endsWith(`:${opts.eventId}`)) {
        reportMemoryCache.delete(k);
        clearedLocalKeys += 1;
      }
    }
    for (const k of Object.keys(diskStore)) {
      if (k.startsWith("game_narrative_") && k.endsWith(`:${opts.eventId}`)) {
        delete diskStore[k];
      }
    }
  }

  scheduleDiskNarrativeFlush();
  if (redisCfg && targetKeys.length > 0) {
    try {
      await executeUpstashCommand(
        redisCfg,
        ["DEL", ...targetKeys.map((k) => `radarnba:nar:${k}`)],
        3000
      );
    } catch {
      // Ignore transient Redis delete errors
    }
  }

  return {
    clearedScope: scope,
    target: opts.date || opts.eventId || null,
    cacheEpoch: currentCfg.cacheEpoch,
    clearedLocalKeys,
    clearedAt: Date.now(),
  };
}
