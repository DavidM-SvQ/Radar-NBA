/**
 * Lightweight pure numeric/text formatting helpers extracted from `analytics.ts`
 * so home & UI components do not pull heavy analytics engines into the initial bundle.
 */

export function mean(values: number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i];
  return sum / values.length;
}

export function stdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const avg = mean(values);
  let sqDiffSum = 0;
  for (let i = 0; i < values.length; i++) {
    const diff = values[i] - avg;
    sqDiffSum += diff * diff;
  }
  return Math.sqrt(sqDiffSum / values.length);
}

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function normalizeSearchText(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function formatSigned(val: number, decimals = 1, suffix = ''): string {
  const fixed = Math.abs(val).toFixed(decimals);
  if (val > 0.04) return `+${fixed}${suffix}`;
  if (val < -0.04) return `-${fixed}${suffix}`;
  return `0.0${suffix}`;
}

export function formatShortDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
}
