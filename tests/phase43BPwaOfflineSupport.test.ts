import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  canRegisterSwProbeResponse,
  formatLastSyncRelativeEs,
  isCacheableNbaApiPath,
} from '../src/utils/pwaOfflineSupport';

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  // PNG signature check
  expect(buf.subarray(0, 8)).toEqual(
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  );
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

describe('Fase 43B — PWA Instalable y Modo Offline Real', () => {
  it('provides compliant PNG and SVG icon assets in public/ with exact required dimensions', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    expect(fs.existsSync(path.join(publicDir, 'icon.svg'))).toBe(true);
    expect(readPngDimensions(path.join(publicDir, 'apple-touch-icon.png'))).toEqual({
      width: 180,
      height: 180,
    });
    expect(readPngDimensions(path.join(publicDir, 'pwa-192x192.png'))).toEqual({
      width: 192,
      height: 192,
    });
    expect(readPngDimensions(path.join(publicDir, 'pwa-512x512.png'))).toEqual({
      width: 512,
      height: 512,
    });
    expect(
      readPngDimensions(path.join(publicDir, 'pwa-maskable-512x512.png'))
    ).toEqual({
      width: 512,
      height: 512,
    });
  });

  it('includes iOS Safari apple-touch-icon PNG and PWA mobile tags in index.html', () => {
    const html = fs.readFileSync(
      path.resolve(process.cwd(), 'index.html'),
      'utf-8'
    );
    expect(html).toContain('rel="apple-touch-icon" href="/apple-touch-icon.png"');
    expect(html).toContain('name="apple-mobile-web-app-capable" content="yes"');
    expect(html).toContain('name="theme-color"');
    expect(html).toContain('rel="icon" type="image/svg+xml" href="/icon.svg"');
  });

  it('restricts offline API caching strictly to GET /api/nba/* and never caches admin or mutations', () => {
    expect(isCacheableNbaApiPath('/api/nba/bootstrap', 'GET')).toBe(true);
    expect(isCacheableNbaApiPath('/api/nba/injuries', 'GET')).toBe(true);
    expect(isCacheableNbaApiPath('/api/nba/bootstrap', 'POST')).toBe(false);
    expect(isCacheableNbaApiPath('/api/admin/login', 'GET')).toBe(false);
    expect(isCacheableNbaApiPath('/api/admin/config', 'POST')).toBe(false);
    expect(isCacheableNbaApiPath('/api/health', 'GET')).toBe(false);
  });

  it('formats relative Spanish offline sync labels accurately', () => {
    const now = 1_750_000_000_000;
    expect(formatLastSyncRelativeEs(null, now)).toContain('caché');
    expect(formatLastSyncRelativeEs(now - 20_000, now)).toBe(
      'actualizado hace instantes'
    );
    expect(formatLastSyncRelativeEs(now - 12 * 60_000, now)).toBe(
      'últ. sincronización hace 12 min'
    );
    expect(formatLastSyncRelativeEs(now - 3 * 60 * 60_000, now)).toBe(
      'últ. sincronización hace 3 horas'
    );
    expect(formatLastSyncRelativeEs(now - 2 * 24 * 60 * 60_000, now)).toBe(
      'últ. sincronización hace 2 días'
    );
  });

  it('rejects redirected or non-JavaScript Service Worker probe responses before registration', () => {
    expect(
      canRegisterSwProbeResponse({
        type: 'basic',
        redirected: false,
        status: 200,
        contentType: 'application/javascript; charset=utf-8',
      })
    ).toBe(true);
    expect(
      canRegisterSwProbeResponse({
        type: 'opaqueredirect',
        redirected: false,
        status: 0,
        contentType: null,
      })
    ).toBe(false);
    expect(
      canRegisterSwProbeResponse({
        type: 'basic',
        redirected: true,
        status: 200,
        contentType: 'application/javascript',
      })
    ).toBe(false);
    expect(
      canRegisterSwProbeResponse({
        type: 'basic',
        redirected: false,
        status: 200,
        contentType: 'text/html; charset=utf-8',
      })
    ).toBe(false);
  });
});
