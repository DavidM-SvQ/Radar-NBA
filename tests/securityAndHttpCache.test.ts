import zlib from 'node:zlib';
import type { Request, Response } from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { maskClientIpForAudit } from '../src/server/adminAuditLogService';
import {
  clearHttpCompressionCache,
  nbaHttpCompressionAndCacheMiddleware,
  sendPreserializedJsonBuffers,
} from '../src/server/httpCompressionCache';
import {
  ADMIN_CSRF_HEADER_NAME,
  ADMIN_CSRF_HEADER_VALUE,
  buildAdminSessionCookieHeader,
  buildClearAdminSessionCookieHeader,
  isStandaloneSecureCookieContext,
  requireAdminCsrfProtection,
} from '../src/server/securityMiddleware';

function createMockReq(overrides: Partial<Request> = {}): Request {
  return {
    method: 'GET',
    path: '/test',
    baseUrl: '',
    originalUrl: '/api/nba/test',
    query: {},
    headers: {},
    secure: false,
    socket: { remoteAddress: '127.0.0.1' },
    ...overrides,
  } as unknown as Request;
}

function createMockRes() {
  const headers = new Map<string, string>();
  let statusCode = 200;
  let resolvedBody: Buffer | null = null;
  let ended = false;
  let resolveDone!: () => void;
  const done = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });

  const res = {
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    get writableEnded() {
      return ended;
    },
    destroyed: false,
    setHeader(name: string, value: string | number | readonly string[]) {
      headers.set(name.toLowerCase(), Array.isArray(value) ? value.join(', ') : String(value));
      return this;
    },
    getHeader(name: string) {
      return headers.get(name.toLowerCase());
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: unknown) {
      headers.set('content-type', 'application/json; charset=utf-8');
      resolvedBody = Buffer.from(JSON.stringify(payload), 'utf8');
      ended = true;
      resolveDone();
      return this;
    },
    end(chunk?: Buffer | string) {
      if (chunk !== undefined) {
        resolvedBody = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
      }
      ended = true;
      resolveDone();
      return this;
    },
  } as unknown as Response;

  return {
    res,
    headers,
    done,
    getStatus: () => statusCode,
    getBody: () => resolvedBody,
  };
}

describe('securityMiddleware & adminAuditLogService', () => {
  const originalVercel = process.env.VERCEL;

  afterEach(() => {
    if (originalVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = originalVercel;
    clearHttpCompressionCache();
  });

  it('masks IPv4 and IPv6 addresses for privacy-safe audit logs', () => {
    expect(maskClientIpForAudit('203.0.113.45')).toBe('203.0.113.x');
    expect(maskClientIpForAudit('::ffff:198.51.100.77')).toBe('198.51.100.x');
    expect(maskClientIpForAudit('2001:db8:85a3:0:0:8a2e:370:7334')).toBe('2001:db8::*');
    expect(maskClientIpForAudit('')).toBe('unknown');
  });

  it('uses SameSite=Strict on standalone Vercel HTTPS and SameSite=None; Partitioned in embedded HTTPS preview', () => {
    process.env.VERCEL = '1';
    const standaloneReq = createMockReq({
      headers: {
        host: 'radarnba.vercel.app',
        'x-forwarded-proto': 'https',
        'sec-fetch-dest': 'empty',
        'sec-fetch-site': 'same-origin',
      },
    });
    expect(isStandaloneSecureCookieContext(standaloneReq)).toBe(true);
    const strictCookie = buildAdminSessionCookieHeader('tok123', 3600, standaloneReq);
    expect(strictCookie).toContain('HttpOnly; Secure; SameSite=Strict');
    expect(strictCookie).not.toContain('SameSite=None');

    const clearStrict = buildClearAdminSessionCookieHeader(standaloneReq);
    expect(clearStrict).toContain('SameSite=Strict');
    expect(clearStrict).toContain('Max-Age=0');

    // Embedded iframe preview context (AI Studio) must keep SameSite=None; Partitioned
    delete process.env.VERCEL;
    const embeddedReq = createMockReq({
      headers: {
        host: 'preview.run.app',
        'x-forwarded-proto': 'https',
        'sec-fetch-site': 'cross-site',
      },
    });
    expect(isStandaloneSecureCookieContext(embeddedReq)).toBe(false);
    const embeddedCookie = buildAdminSessionCookieHeader('tok123', 3600, embeddedReq);
    expect(embeddedCookie).toContain('HttpOnly; Secure; SameSite=None; Partitioned');
  });

  it('blocks cross-site CSRF state-changing requests and allows matching host Origin with CSRF header', () => {
    const evilReq = createMockReq({
      method: 'POST',
      headers: {
        host: 'radarnba.vercel.app',
        origin: 'https://attacker.example.com',
        [ADMIN_CSRF_HEADER_NAME]: ADMIN_CSRF_HEADER_VALUE,
      },
    });
    const evilRes = createMockRes();
    let evilNext = false;
    requireAdminCsrfProtection(evilReq, evilRes.res, () => {
      evilNext = true;
    });
    expect(evilNext).toBe(false);
    expect(evilRes.getStatus()).toBe(403);

    const trustedReq = createMockReq({
      method: 'POST',
      headers: {
        host: 'radarnba.vercel.app',
        origin: 'https://radarnba.vercel.app',
        [ADMIN_CSRF_HEADER_NAME]: ADMIN_CSRF_HEADER_VALUE,
      },
    });
    const trustedRes = createMockRes();
    let trustedNext = false;
    requireAdminCsrfProtection(trustedReq, trustedRes.res, () => {
      trustedNext = true;
    });
    expect(trustedNext).toBe(true);
  });
});

describe('httpCompressionCache async compression & ETag', () => {
  afterEach(() => {
    clearHttpCompressionCache();
  });

  it('compresses large pre-serialized JSON asynchronously with Brotli and honors ETag 304', async () => {
    const largePayload = {
      ok: true,
      items: Array.from({ length: 120 }, (_, i) => ({
        id: `p-${i}`,
        name: `Jugador ${i}`,
        pts: 20 + (i % 15),
      })),
    };
    const buffers = {
      jsonBuffer: Buffer.from(JSON.stringify(largePayload), 'utf8'),
    };

    const reqBr = createMockReq({
      headers: { 'accept-encoding': 'gzip, deflate, br' },
    });
    const mockRes1 = createMockRes();
    sendPreserializedJsonBuffers(reqBr, mockRes1.res, buffers, 'public, max-age=30');
    await mockRes1.done;

    expect(mockRes1.getStatus()).toBe(200);
    expect(mockRes1.headers.get('content-encoding')).toBe('br');
    const etag = mockRes1.headers.get('etag');
    expect(etag).toBeTruthy();

    const decompressed = zlib.brotliDecompressSync(mockRes1.getBody()!).toString('utf8');
    expect(JSON.parse(decompressed)).toEqual(largePayload);

    // Conditional request with matching ETag returns 304 Not Modified
    const req304 = createMockReq({
      headers: {
        'accept-encoding': 'br',
        'if-none-match': etag!,
      },
    });
    const mockRes304 = createMockRes();
    sendPreserializedJsonBuffers(req304, mockRes304.res, buffers, 'public, max-age=30');
    await mockRes304.done;
    expect(mockRes304.getStatus()).toBe(304);
  });

  it('caches GET /api/nba/* responses in LRU and serves async Gzip on MISS then HIT', async () => {
    const payload = {
      season: '2026-27',
      rows: Array.from({ length: 80 }, (_, idx) => ({ idx, label: `Metric row ${idx}` })),
    };

    // First request -> MISS
    const req1 = createMockReq({
      method: 'GET',
      baseUrl: '/api/nba',
      path: '/awards',
      originalUrl: '/api/nba/awards?season=2027',
      headers: { 'accept-encoding': 'gzip' },
    });
    const res1 = createMockRes();
    nbaHttpCompressionAndCacheMiddleware(req1, res1.res, () => {
      res1.res.json(payload);
    });
    await res1.done;

    expect(res1.headers.get('x-radarnba-cache')).toBe('MISS');
    expect(res1.headers.get('content-encoding')).toBe('gzip');
    expect(JSON.parse(zlib.gunzipSync(res1.getBody()!).toString('utf8'))).toEqual(payload);

    // Second request -> HIT from LRU
    const req2 = createMockReq({
      method: 'GET',
      baseUrl: '/api/nba',
      path: '/awards',
      originalUrl: '/api/nba/awards?season=2027',
      headers: { 'accept-encoding': 'gzip' },
    });
    const res2 = createMockRes();
    let nextCalled = false;
    nbaHttpCompressionAndCacheMiddleware(req2, res2.res, () => {
      nextCalled = true;
    });
    await res2.done;

    expect(nextCalled).toBe(false);
    expect(res2.headers.get('x-radarnba-cache')).toBe('HIT');
    expect(JSON.parse(zlib.gunzipSync(res2.getBody()!).toString('utf8'))).toEqual(payload);
  });
});
