/**
 * Scoped client logger for RadarNBA.
 * Emits prefixed warnings/errors in browser/dev runtimes while staying silent during automated tests.
 */
const isTestEnv =
  typeof process !== 'undefined' &&
  Boolean(process.env?.VITEST || process.env?.NODE_ENV === 'test');

export const appLogger = {
  warn(scope: string, message: string, detail?: unknown): void {
    if (isTestEnv) return;
    if (detail !== undefined) {
      console.warn(`[RadarNBA:${scope}] ${message}`, detail);
    } else {
      console.warn(`[RadarNBA:${scope}] ${message}`);
    }
  },
  error(scope: string, message: string, detail?: unknown): void {
    if (isTestEnv) return;
    if (detail !== undefined) {
      console.error(`[RadarNBA:${scope}] ${message}`, detail);
    } else {
      console.error(`[RadarNBA:${scope}] ${message}`);
    }
  },
};
