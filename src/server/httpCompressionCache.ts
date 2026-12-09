import crypto from "crypto";
import zlib from "zlib";
import type { NextFunction, Request, Response } from "express";

export interface PreserializedJsonBuffers {
  jsonBuffer: Buffer;
  gzipBuffer?: Buffer;
  brBuffer?: Buffer;
  etag?: string;
}

interface CachedHttpEntry {
  urlKey: string;
  etag: string;
  contentType: string;
  cacheControl: string;
  jsonBuffer: Buffer;
  gzipBuffer: Buffer | null;
  brBuffer: Buffer | null;
  byteWeight: number;
  expiresAt: number;
}

const MIN_COMPRESS_BYTES = 1024;
const MAX_CACHE_ENTRIES = 64;
const MAX_CACHE_TOTAL_BYTES = 16 * 1024 * 1024; // 16 MB cap

const httpResponseLru = new Map<string, CachedHttpEntry>();
let totalCachedBytes = 0;

const metrics = {
  hits: 0,
  misses: 0,
  notModified304: 0,
  brotliResponses: 0,
  gzipResponses: 0,
  rawBytesBeforeCompression: 0,
  compressedBytesSent: 0,
};

// Mutable or user-state endpoints that must never be served from shared response cache
const NON_CACHEABLE_PREFIXES = [
  "/api/nba/team-logo/",
  "/api/nba/fantasy/",
  "/api/nba/gameday/alerts-state",
  "/api/nba/bootstrap",
  "/api/nba/scoreboard",
];

function computeWeakEtag(buf: Buffer): string {
  const hash = crypto.createHash("sha1").update(buf).digest("base64url").slice(0, 14);
  return `W/"${buf.byteLength.toString(16)}-${hash}"`;
}

function etagMatchesHeader(ifNoneMatchHeader: string | string[] | undefined, etag: string): boolean {
  if (!ifNoneMatchHeader) return false;
  const raw = Array.isArray(ifNoneMatchHeader) ? ifNoneMatchHeader.join(",") : String(ifNoneMatchHeader);
  if (raw.trim() === "*") return true;
  const normalizedTarget = etag.replace(/^W\//i, "").trim();
  for (const part of raw.split(",")) {
    const candidate = part.trim().replace(/^W\//i, "").trim();
    if (candidate && candidate === normalizedTarget) {
      return true;
    }
  }
  return false;
}

function compressBrotli(buf: Buffer): Buffer {
  return zlib.brotliCompressSync(buf, {
    params: {
      [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
      [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT,
    },
  });
}

function compressGzip(buf: Buffer): Buffer {
  return zlib.gzipSync(buf, { level: 6 });
}

function resolvePreferredEncoding(req: Request): "br" | "gzip" | "identity" {
  const acceptEnc = String(req.headers["accept-encoding"] || "").toLowerCase();
  if (acceptEnc.includes("br")) return "br";
  if (acceptEnc.includes("gzip")) return "gzip";
  return "identity";
}

function resolveRouteCachePolicy(reqPath: string): { ttlMs: number; cacheControl: string } | null {
  for (const prefix of NON_CACHEABLE_PREFIXES) {
    if (reqPath.startsWith(prefix)) return null;
  }
  if (reqPath.startsWith("/api/nba/draft/") || reqPath.startsWith("/api/nba/history/")) {
    return { ttlMs: 180_000, cacheControl: "public, max-age=60, s-maxage=180, stale-while-revalidate=300" };
  }
  if (
    reqPath.startsWith("/api/nba/advanced/") ||
    reqPath.startsWith("/api/nba/contracts") ||
    reqPath.startsWith("/api/nba/injuries") ||
    reqPath.startsWith("/api/nba/awards")
  ) {
    return { ttlMs: 120_000, cacheControl: "public, max-age=45, s-maxage=120, stale-while-revalidate=240" };
  }
  if (
    reqPath.startsWith("/api/nba/gameday") ||
    reqPath.startsWith("/api/nba/milestones") ||
    reqPath.startsWith("/api/nba/notifications") ||
    reqPath.startsWith("/api/nba/player/") ||
    reqPath.startsWith("/api/nba/team/") ||
    reqPath.startsWith("/api/nba/game/")
  ) {
    return { ttlMs: 45_000, cacheControl: "public, max-age=20, s-maxage=45, stale-while-revalidate=90" };
  }
  if (reqPath.startsWith("/api/nba/")) {
    return { ttlMs: 30_000, cacheControl: "public, max-age=15, s-maxage=30, stale-while-revalidate=60" };
  }
  return null;
}

function evictEntry(key: string) {
  const existing = httpResponseLru.get(key);
  if (!existing) return;
  totalCachedBytes = Math.max(0, totalCachedBytes - existing.byteWeight);
  httpResponseLru.delete(key);
}

function setLruEntry(entry: CachedHttpEntry) {
  evictEntry(entry.urlKey);
  if (entry.byteWeight > MAX_CACHE_TOTAL_BYTES / 2) {
    return; // Do not allow a single giant response to dominate cache budget
  }
  httpResponseLru.set(entry.urlKey, entry);
  totalCachedBytes += entry.byteWeight;

  while (httpResponseLru.size > MAX_CACHE_ENTRIES || totalCachedBytes > MAX_CACHE_TOTAL_BYTES) {
    const oldestKey = httpResponseLru.keys().next().value;
    if (!oldestKey) break;
    evictEntry(oldestKey);
  }
}

function stripRefreshParam(originalUrl: string): string {
  try {
    const u = new URL(originalUrl, "http://localhost");
    u.searchParams.delete("refresh");
    u.searchParams.sort();
    const qs = u.searchParams.toString();
    return qs ? `${u.pathname}?${qs}` : u.pathname;
  } catch {
    return originalUrl;
  }
}

function sendCompressedEntry(req: Request, res: Response, entry: CachedHttpEntry, cacheStatus: "HIT" | "MISS") {
  res.setHeader("Content-Type", entry.contentType);
  res.setHeader("Vary", "Accept-Encoding");
  res.setHeader("ETag", entry.etag);
  if (!res.getHeader("Cache-Control")) {
    res.setHeader("Cache-Control", entry.cacheControl);
  }
  res.setHeader("X-RadarNBA-Cache", cacheStatus);

  if (etagMatchesHeader(req.headers["if-none-match"], entry.etag)) {
    metrics.notModified304 += 1;
    res.status(304).end();
    return;
  }

  const enc = entry.jsonBuffer.byteLength >= MIN_COMPRESS_BYTES ? resolvePreferredEncoding(req) : "identity";
  if (enc === "br") {
    if (!entry.brBuffer) {
      entry.brBuffer = compressBrotli(entry.jsonBuffer);
      const added = entry.brBuffer.byteLength;
      entry.byteWeight += added;
      if (httpResponseLru.has(entry.urlKey)) totalCachedBytes += added;
    }
    metrics.brotliResponses += 1;
    metrics.rawBytesBeforeCompression += entry.jsonBuffer.byteLength;
    metrics.compressedBytesSent += entry.brBuffer.byteLength;
    res.setHeader("Content-Encoding", "br");
    res.setHeader("Content-Length", String(entry.brBuffer.byteLength));
    res.end(entry.brBuffer);
    return;
  }

  if (enc === "gzip") {
    if (!entry.gzipBuffer) {
      entry.gzipBuffer = compressGzip(entry.jsonBuffer);
      const added = entry.gzipBuffer.byteLength;
      entry.byteWeight += added;
      if (httpResponseLru.has(entry.urlKey)) totalCachedBytes += added;
    }
    metrics.gzipResponses += 1;
    metrics.rawBytesBeforeCompression += entry.jsonBuffer.byteLength;
    metrics.compressedBytesSent += entry.gzipBuffer.byteLength;
    res.setHeader("Content-Encoding", "gzip");
    res.setHeader("Content-Length", String(entry.gzipBuffer.byteLength));
    res.end(entry.gzipBuffer);
    return;
  }

  res.setHeader("Content-Length", String(entry.jsonBuffer.byteLength));
  res.end(entry.jsonBuffer);
}

/**
 * Sends pre-serialized JSON buffers (e.g. /api/nba/bootstrap & /api/nba/scoreboard)
 * with Brotli/Gzip negotiation and ETag/304 conditional response support.
 */
export function sendPreserializedJsonBuffers(
  req: Request,
  res: Response,
  buffers: PreserializedJsonBuffers,
  cacheControl: string
) {
  const etag = buffers.etag || (buffers.etag = computeWeakEtag(buffers.jsonBuffer));
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Vary", "Accept-Encoding");
  res.setHeader("Cache-Control", cacheControl);
  res.setHeader("ETag", etag);

  if (etagMatchesHeader(req.headers["if-none-match"], etag)) {
    metrics.notModified304 += 1;
    res.status(304).end();
    return;
  }

  const enc = buffers.jsonBuffer.byteLength >= MIN_COMPRESS_BYTES ? resolvePreferredEncoding(req) : "identity";
  if (enc === "br") {
    if (!buffers.brBuffer) {
      buffers.brBuffer = compressBrotli(buffers.jsonBuffer);
    }
    metrics.brotliResponses += 1;
    metrics.rawBytesBeforeCompression += buffers.jsonBuffer.byteLength;
    metrics.compressedBytesSent += buffers.brBuffer.byteLength;
    res.setHeader("Content-Encoding", "br");
    res.setHeader("Content-Length", String(buffers.brBuffer.byteLength));
    res.end(buffers.brBuffer);
    return;
  }

  if (enc === "gzip") {
    if (!buffers.gzipBuffer) {
      buffers.gzipBuffer = compressGzip(buffers.jsonBuffer);
    }
    metrics.gzipResponses += 1;
    metrics.rawBytesBeforeCompression += buffers.jsonBuffer.byteLength;
    metrics.compressedBytesSent += buffers.gzipBuffer.byteLength;
    res.setHeader("Content-Encoding", "gzip");
    res.setHeader("Content-Length", String(buffers.gzipBuffer.byteLength));
    res.end(buffers.gzipBuffer);
    return;
  }

  res.setHeader("Content-Length", String(buffers.jsonBuffer.byteLength));
  res.end(buffers.jsonBuffer);
}

/**
 * Express middleware for public /api/nba/* GET endpoints:
 * - Serves pre-compressed Brotli/Gzip buffers from a bounded LRU cache
 * - Handles weak ETag + HTTP 304 Not Modified automatically
 * - Compresses uncached JSON responses (>1 KB) transparently with Brotli or Gzip
 * - Never caches admin, non-GET, ?refresh=1, or Cache-Control: no-store responses
 */
export function nbaHttpCompressionAndCacheMiddleware(req: Request, res: Response, next: NextFunction) {
  if (req.method !== "GET") {
    next();
    return;
  }

  const fullPath = `${req.baseUrl || ""}${req.path || ""}`;
  if (fullPath.startsWith("/api/nba/team-logo/")) {
    next();
    return;
  }

  const refreshFlag = String(req.query?.refresh || "").toLowerCase();
  const isForcedRefresh = refreshFlag === "1" || refreshFlag === "true";
  const cachePolicy = resolveRouteCachePolicy(fullPath);
  const urlKey = stripRefreshParam(req.originalUrl || fullPath);

  if (cachePolicy && !isForcedRefresh) {
    const cached = httpResponseLru.get(urlKey);
    if (cached) {
      if (cached.expiresAt > Date.now()) {
        // Refresh LRU order
        httpResponseLru.delete(urlKey);
        httpResponseLru.set(urlKey, cached);
        metrics.hits += 1;
        sendCompressedEntry(req, res, cached, "HIT");
        return;
      }
      evictEntry(urlKey);
    }
  } else if (isForcedRefresh) {
    evictEntry(urlKey);
  }

  const originalJson = res.json.bind(res);
  res.json = ((body: any) => {
    // Preserve native behavior for error codes, already-encoded payloads, or no-store responses
    const statusCode = res.statusCode || 200;
    const existingEnc = res.getHeader("Content-Encoding");
    const existingCc = String(res.getHeader("Cache-Control") || "").toLowerCase();
    const isNoStore = existingCc.includes("no-store") || existingCc.includes("private");

    if (statusCode !== 200 || existingEnc) {
      return originalJson(body);
    }

    let jsonBuffer: Buffer;
    try {
      jsonBuffer = Buffer.from(JSON.stringify(body), "utf8");
    } catch {
      return originalJson(body);
    }

    const etag = computeWeakEtag(jsonBuffer);
    const cacheControl =
      String(res.getHeader("Cache-Control") || "") ||
      (cachePolicy ? cachePolicy.cacheControl : "no-cache");

    const entry: CachedHttpEntry = {
      urlKey,
      etag,
      contentType: "application/json; charset=utf-8",
      cacheControl,
      jsonBuffer,
      gzipBuffer: null,
      brBuffer: null,
      byteWeight: jsonBuffer.byteLength,
      expiresAt: cachePolicy ? Date.now() + cachePolicy.ttlMs : 0,
    };

    metrics.misses += 1;

    if (cachePolicy && !isNoStore) {
      setLruEntry(entry);
    }

    sendCompressedEntry(req, res, entry, "MISS");
    return res;
  }) as Response["json"];

  next();
}

export function clearHttpCompressionCache(prefix?: string) {
  if (!prefix) {
    httpResponseLru.clear();
    totalCachedBytes = 0;
    return;
  }
  for (const key of [...httpResponseLru.keys()]) {
    if (key.startsWith(prefix)) {
      evictEntry(key);
    }
  }
}

export function getHttpCompressionCacheStats() {
  const avgSavingsPct =
    metrics.rawBytesBeforeCompression > 0
      ? Math.round(
          ((metrics.rawBytesBeforeCompression - metrics.compressedBytesSent) /
            metrics.rawBytesBeforeCompression) *
            1000
        ) / 10
      : 0;
  return {
    entries: httpResponseLru.size,
    maxEntries: MAX_CACHE_ENTRIES,
    cachedBytes: totalCachedBytes,
    maxCachedBytes: MAX_CACHE_TOTAL_BYTES,
    hits: metrics.hits,
    misses: metrics.misses,
    notModified304: metrics.notModified304,
    brotliResponses: metrics.brotliResponses,
    gzipResponses: metrics.gzipResponses,
    rawBytesBeforeCompression: metrics.rawBytesBeforeCompression,
    compressedBytesSent: metrics.compressedBytesSent,
    avgSavingsPct,
  };
}
