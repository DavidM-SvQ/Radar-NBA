import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { executeUpstashCommand, getRedisRestConfig } from "./upstashRedis.ts";

export interface AdminAuditEntry {
  id: string;
  timestamp: number;
  action: string;
  method: string;
  path: string;
  status: number;
  outcome: "ok" | "denied" | "error";
  ipMasked: string;
  detail?: string;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR =
  [
    path.resolve(process.cwd(), "data"),
    path.resolve(__dirname, "../data"),
    path.resolve(__dirname, "../../data"),
  ].find((p) => fs.existsSync(p)) || path.resolve(process.cwd(), "data");

const AUDIT_LOG_FILE = path.join(DATA_DIR, "admin-audit-log.json");
const SERVERLESS_TMP_AUDIT_LOG_FILE = "/tmp/radarnba-admin-audit-log.json";
const REDIS_ADMIN_AUDIT_LOG_KEY = "radarnba:admin:audit_log_v1";
const REDIS_TIMEOUT_MS = 2500;
const MAX_AUDIT_ENTRIES = 200;

let memoryEntries: AdminAuditEntry[] | null = null;
let hydratedFromRedis = false;

export function maskClientIpForAudit(rawIp: string | undefined): string {
  const clean = String(rawIp || "")
    .trim()
    .replace(/^::ffff:/i, "");
  if (!clean) return "unknown";
  const ipv4Parts = clean.split(".");
  if (ipv4Parts.length === 4 && ipv4Parts.every((p) => /^\d{1,3}$/.test(p))) {
    return `${ipv4Parts[0]}.${ipv4Parts[1]}.${ipv4Parts[2]}.x`;
  }
  if (clean.includes(":")) {
    const segs = clean.split(":").filter(Boolean);
    return segs.length > 0 ? `${segs.slice(0, 2).join(":")}::*` : "ipv6";
  }
  return "masked";
}

function sanitizeAuditEntries(raw: unknown): AdminAuditEntry[] {
  if (!Array.isArray(raw)) return [];
  const valid: AdminAuditEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    if (
      typeof obj.id !== "string" ||
      typeof obj.timestamp !== "number" ||
      typeof obj.action !== "string" ||
      typeof obj.method !== "string" ||
      typeof obj.path !== "string" ||
      typeof obj.status !== "number"
    ) {
      continue;
    }
    valid.push({
      id: obj.id.slice(0, 48),
      timestamp: obj.timestamp,
      action: obj.action.slice(0, 64),
      method: obj.method.slice(0, 12),
      path: obj.path.slice(0, 160),
      status: obj.status,
      outcome: obj.outcome === "denied" || obj.outcome === "error" ? obj.outcome : "ok",
      ipMasked: typeof obj.ipMasked === "string" ? obj.ipMasked.slice(0, 48) : "masked",
      ...(typeof obj.detail === "string" && obj.detail.trim()
        ? { detail: obj.detail.trim().slice(0, 180) }
        : {}),
    });
  }
  return valid.slice(0, MAX_AUDIT_ENTRIES);
}

function readAuditEntriesFromDisk(): AdminAuditEntry[] {
  const candidates = process.env.VERCEL
    ? [SERVERLESS_TMP_AUDIT_LOG_FILE, AUDIT_LOG_FILE]
    : [AUDIT_LOG_FILE];
  for (const target of candidates) {
    try {
      if (!fs.existsSync(target)) continue;
      const raw = fs.readFileSync(target, "utf8");
      const parsed = JSON.parse(raw);
      return sanitizeAuditEntries(parsed);
    } catch {
      // Ignore corrupt/unreadable file and try fallback
    }
  }
  return [];
}

function writeAuditEntriesToDisk(entries: AdminAuditEntry[]): void {
  try {
    const payload = JSON.stringify(entries.slice(0, MAX_AUDIT_ENTRIES), null, 2);
    const target = process.env.VERCEL ? SERVERLESS_TMP_AUDIT_LOG_FILE : AUDIT_LOG_FILE;
    if (!process.env.VERCEL) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, payload, { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmp, target);
  } catch {
    // Non-fatal in read-only runtimes
  }
}

function ensureMemoryLoaded(): AdminAuditEntry[] {
  if (!memoryEntries) {
    memoryEntries = readAuditEntriesFromDisk();
  }
  return memoryEntries;
}

export async function recordAdminAuditEvent(input: {
  action: string;
  method: string;
  path: string;
  status: number;
  ip?: string;
  detail?: string;
}): Promise<AdminAuditEntry> {
  const outcome: AdminAuditEntry["outcome"] =
    input.status >= 500
      ? "error"
      : input.status === 401 || input.status === 403 || input.status === 429
      ? "denied"
      : "ok";

  const entry: AdminAuditEntry = {
    id: crypto.randomBytes(8).toString("hex"),
    timestamp: Date.now(),
    action: String(input.action || "admin_action").slice(0, 64),
    method: String(input.method || "POST").toUpperCase().slice(0, 12),
    path: String(input.path || "/api/admin").split("?")[0].slice(0, 160),
    status: Number(input.status) || 200,
    outcome,
    ipMasked: maskClientIpForAudit(input.ip),
    ...(input.detail && input.detail.trim()
      ? { detail: input.detail.trim().slice(0, 180) }
      : {}),
  };

  const current = ensureMemoryLoaded();
  const next = [entry, ...current].slice(0, MAX_AUDIT_ENTRIES);
  memoryEntries = next;
  writeAuditEntriesToDisk(next);

  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    try {
      await executeUpstashCommand(
        redisCfg,
        ["LPUSH", REDIS_ADMIN_AUDIT_LOG_KEY, JSON.stringify(entry)],
        REDIS_TIMEOUT_MS
      );
      await executeUpstashCommand(
        redisCfg,
        ["LTRIM", REDIS_ADMIN_AUDIT_LOG_KEY, "0", String(MAX_AUDIT_ENTRIES - 1)],
        REDIS_TIMEOUT_MS
      );
    } catch {
      // Keep local memory/disk audit log even if Redis blips
    }
  }

  return entry;
}

export async function getAdminAuditLog(limit = 50): Promise<{
  entries: AdminAuditEntry[];
  storage: "upstash-redis" | "disk";
  totalStored: number;
}> {
  const safeLimit = Math.max(1, Math.min(MAX_AUDIT_ENTRIES, Math.floor(limit || 50)));
  const redisCfg = getRedisRestConfig();
  if (redisCfg) {
    try {
      const rawList = await executeUpstashCommand(
        redisCfg,
        ["LRANGE", REDIS_ADMIN_AUDIT_LOG_KEY, "0", String(safeLimit - 1)],
        REDIS_TIMEOUT_MS
      );
      if (Array.isArray(rawList)) {
        const parsed = rawList
          .map((item) => {
            if (typeof item === "string") {
              try {
                return JSON.parse(item);
              } catch {
                return null;
              }
            }
            return item;
          })
          .filter(Boolean);
        const clean = sanitizeAuditEntries(parsed);
        if (!hydratedFromRedis && clean.length > 0) {
          memoryEntries = clean;
          hydratedFromRedis = true;
        }
        return {
          entries: clean.slice(0, safeLimit),
          storage: "upstash-redis",
          totalStored: clean.length,
        };
      }
    } catch {
      // Fall back to local memory/disk entries
    }
  }

  const local = ensureMemoryLoaded();
  return {
    entries: local.slice(0, safeLimit),
    storage: "disk",
    totalStored: local.length,
  };
}
