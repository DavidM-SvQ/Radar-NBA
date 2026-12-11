/**
 * Lightweight PNG export preferences & browser clipboard/download utilities.
 * Extracted from `exportImageCard.ts` (78 KB) so `ExportImageButton` does not
 * pull the full Canvas rendering engine into the initial bundle.
 */

export type ExportColorMode = 'auto' | 'light' | 'dark';

export const EDITORIAL_VERDICT_STORAGE_KEY =
  'radarnba_export_editorial_verdict_v1';
export const EDITORIAL_VERDICT_TOGGLE_EVENT =
  'radarnba:editorial-verdict-toggle';
export const EXPORT_COLOR_MODE_STORAGE_KEY = 'radarnba_export_color_mode_v1';
export const EXPORT_COLOR_MODE_EVENT = 'radarnba:export-color-mode-change';
export const RADARNBA_SIGNATURE_DOMAIN = 'radar-nba.vercel.app';

export function getExportColorMode(): ExportColorMode {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = window.localStorage.getItem(EXPORT_COLOR_MODE_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'auto') {
      return raw;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'auto';
}

export function setExportColorMode(mode: ExportColorMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(EXPORT_COLOR_MODE_STORAGE_KEY, mode);
    window.dispatchEvent(
      new CustomEvent(EXPORT_COLOR_MODE_EVENT, {
        detail: { mode },
      })
    );
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

export function cycleExportColorMode(
  current: ExportColorMode = getExportColorMode()
): ExportColorMode {
  return current === 'auto' ? 'light' : current === 'light' ? 'dark' : 'auto';
}

export function resolveEffectiveExportColorMode(
  override?: ExportColorMode
): 'dark' | 'light' {
  const pref = override ?? getExportColorMode();
  if (pref === 'light' || pref === 'dark') return pref;
  if (typeof document !== 'undefined') {
    if (
      document.documentElement.classList.contains('light') ||
      document.documentElement.getAttribute('data-color-mode') === 'light'
    ) {
      return 'light';
    }
  }
  return 'dark';
}

export function getExportEditorialVerdictEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(EDITORIAL_VERDICT_STORAGE_KEY);
    if (raw === null) return true;
    return raw !== 'false' && raw !== '0';
  } catch {
    return true;
  }
}

export function setExportEditorialVerdictEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      EDITORIAL_VERDICT_STORAGE_KEY,
      enabled ? 'true' : 'false'
    );
    window.dispatchEvent(
      new CustomEvent(EDITORIAL_VERDICT_TOGGLE_EVENT, {
        detail: { enabled },
      })
    );
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

export function sanitizeExportFilename(raw: string): string {
  const base = (raw || 'radarnba-export')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\.png$/i, '')
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return `${base || 'radarnba-export'}.png`;
}

export function downloadPngBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = sanitizeExportFilename(filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function canCopyImageToClipboard(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof ClipboardItem !== 'undefined' &&
    Boolean(navigator.clipboard?.write)
  );
}

export async function copyPngBlobToClipboard(blob: Blob): Promise<boolean> {
  if (!canCopyImageToClipboard()) return false;
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'image/png': blob,
      }),
    ]);
    return true;
  } catch {
    return false;
  }
}

export async function copyPngPromiseToClipboard(
  blobPromise: Promise<Blob>
): Promise<boolean> {
  if (!canCopyImageToClipboard()) return false;
  // Pass Promise<Blob> directly to preserve user activation gesture on Safari/Chromium
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'image/png': blobPromise,
      }),
    ]);
    return true;
  } catch {
    try {
      const blob = await blobPromise;
      return await copyPngBlobToClipboard(blob);
    } catch {
      return false;
    }
  }
}
