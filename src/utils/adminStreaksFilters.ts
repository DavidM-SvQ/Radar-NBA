import type { AutoStreakRuleConfig } from '../types/nba';
import type { NbaMetricBenchmark } from './autoStreaksEngine';

export type StickyDiagnosticFilter = 'noisy' | 'deviation' | 'no_hits';

export const STICKY_DIAGNOSTIC_FILTERS: readonly StickyDiagnosticFilter[] = [
  'noisy',
  'deviation',
  'no_hits',
] as const;

export interface RuleMeanDeviationInfo {
  /** Signed difference: rule.threshold - benchmark.mean */
  diff: number;
  /** Absolute difference: |rule.threshold - benchmark.mean| */
  absDiff: number;
  /** Signed percentage difference vs |mean|, null if mean is near zero */
  pctDiff: number | null;
  /** Absolute difference divided by league IQR (p75 - p25) */
  iqrRatio: number;
  /** Comparable magnitude for sorting by biggest deviation */
  score: number;
  /** True when the threshold materially deviates from the NBA mean */
  isDeviated: boolean;
  /** Direction relative to NBA mean */
  direction: 'above' | 'below' | 'aligned';
}

export interface StickyDiagnosticBuckets {
  noisy: Set<string>;
  deviation: Set<string>;
  no_hits: Set<string>;
}

export interface DiagnosticRuleContext {
  hitsByRuleId: Map<string, number>;
  benchmarks: Map<string, NbaMetricBenchmark>;
  noisyThreshold: number;
  getStep: (rule: Pick<AutoStreakRuleConfig, 'entityType' | 'metricId'>) => number;
  isBinary: (rule: Pick<AutoStreakRuleConfig, 'entityType' | 'metricId'>) => boolean;
}

const DEVIATION_MIN_IQR_RATIO = 0.4;
const DEVIATION_MIN_PCT = 15;
const EPSILON = 1e-6;

export function isStickyDiagnosticFilter(value: string): value is StickyDiagnosticFilter {
  return value === 'noisy' || value === 'deviation' || value === 'no_hits';
}

/**
 * Evaluates whether a rule's threshold meaningfully deviates from the live NBA mean.
 * Rules snapped onto the NBA mean via `=Media` (within 1 metric step) are treated as aligned.
 */
export function computeRuleMeanDeviation(
  rule: Pick<AutoStreakRuleConfig, 'threshold'>,
  benchmark: NbaMetricBenchmark | undefined,
  step: number,
  isBinaryRule: boolean
): RuleMeanDeviationInfo | null {
  if (isBinaryRule || !benchmark || benchmark.sampleSize === 0) {
    return null;
  }

  const safeStep = step > 0 ? step : 1;
  const diff = Math.round((rule.threshold - benchmark.mean) * 100) / 100;
  const absDiff = Math.abs(diff);
  const absMean = Math.abs(benchmark.mean);
  const pctDiff = absMean >= safeStep ? Math.round((diff / absMean) * 1000) / 10 : null;
  const absPctDiff = pctDiff !== null ? Math.abs(pctDiff) : null;

  const iqr = Math.max(0, benchmark.p75 - benchmark.p25);
  const effectiveSpread = iqr > 0 ? iqr : Math.max(safeStep, absMean * 0.25);
  const iqrRatio = effectiveSpread > 0 ? absDiff / effectiveSpread : 0;

  // Thresholds within a single step of the NBA mean (e.g. right after clicking "=Media")
  // are considered aligned, never flagged as deviated.
  const exceedsSingleStep = absDiff > safeStep + EPSILON;
  const isDeviated =
    exceedsSingleStep &&
    (iqrRatio >= DEVIATION_MIN_IQR_RATIO ||
      (absPctDiff !== null && absPctDiff >= DEVIATION_MIN_PCT));

  const score = Math.max(iqrRatio, absPctDiff !== null ? absPctDiff / 35 : 0);
  const direction: 'above' | 'below' | 'aligned' = !isDeviated
    ? 'aligned'
    : diff > 0
      ? 'above'
      : 'below';

  return {
    diff,
    absDiff,
    pctDiff,
    iqrRatio,
    score,
    isDeviated,
    direction,
  };
}

export function doesRuleMatchDiagnosticFilter(
  rule: AutoStreakRuleConfig,
  filter: StickyDiagnosticFilter,
  ctx: DiagnosticRuleContext
): boolean {
  if (!rule.enabled) return false;

  if (filter === 'noisy') {
    const hits = ctx.hitsByRuleId.get(rule.id) ?? 0;
    return hits > ctx.noisyThreshold;
  }

  if (filter === 'no_hits') {
    const hits = ctx.hitsByRuleId.get(rule.id) ?? 0;
    return hits === 0;
  }

  // filter === 'deviation'
  const bm = ctx.benchmarks.get(`${rule.entityType}:${rule.metricId}`);
  const dev = computeRuleMeanDeviation(rule, bm, ctx.getStep(rule), ctx.isBinary(rule));
  return Boolean(dev?.isDeviated);
}

export function buildDiagnosticBuckets(
  rules: readonly AutoStreakRuleConfig[],
  ctx: DiagnosticRuleContext
): StickyDiagnosticBuckets {
  const buckets: StickyDiagnosticBuckets = {
    noisy: new Set<string>(),
    deviation: new Set<string>(),
    no_hits: new Set<string>(),
  };

  for (const rule of rules) {
    if (doesRuleMatchDiagnosticFilter(rule, 'noisy', ctx)) {
      buckets.noisy.add(rule.id);
    }
    if (doesRuleMatchDiagnosticFilter(rule, 'deviation', ctx)) {
      buckets.deviation.add(rule.id);
    }
    if (doesRuleMatchDiagnosticFilter(rule, 'no_hits', ctx)) {
      buckets.no_hits.add(rule.id);
    }
  }

  return buckets;
}

/**
 * Merges newly matching rule IDs into existing sticky buckets without ever
 * removing previously pinned IDs (items only leave when buckets are reset on Save/Reset).
 */
export function mergeStickyDiagnosticBuckets(
  previous: StickyDiagnosticBuckets,
  live: StickyDiagnosticBuckets
): StickyDiagnosticBuckets {
  const nextNoisy = new Set<string>(previous.noisy);
  const nextDeviation = new Set<string>(previous.deviation);
  const nextNoHits = new Set<string>(previous.no_hits);

  for (const id of live.noisy) nextNoisy.add(id);
  for (const id of live.deviation) nextDeviation.add(id);
  for (const id of live.no_hits) nextNoHits.add(id);

  return {
    noisy: nextNoisy,
    deviation: nextDeviation,
    no_hits: nextNoHits,
  };
}

/**
 * Counts how many rules currently pinned in a sticky category no longer match
 * the live draft condition and will exit that category once saved.
 */
export function countPendingExitRules(
  rules: readonly AutoStreakRuleConfig[],
  stickyIds: ReadonlySet<string>,
  liveIds: ReadonlySet<string>
): number {
  let pending = 0;
  for (const rule of rules) {
    if (stickyIds.has(rule.id) && !liveIds.has(rule.id)) {
      pending++;
    }
  }
  return pending;
}
