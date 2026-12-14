import { describe, it, expect } from 'vitest';
import type { AutoStreakRuleConfig } from '../src/types/nba';
import type { NbaMetricBenchmark } from '../src/utils/autoStreaksEngine';
import {
  buildDiagnosticBuckets,
  computeRuleMeanDeviation,
  countPendingExitRules,
  isStickyDiagnosticFilter,
  mergeStickyDiagnosticBuckets,
  type DiagnosticRuleContext,
} from '../src/utils/adminStreaksFilters';

function makeRule(overrides: Partial<AutoStreakRuleConfig>): AutoStreakRuleConfig {
  return {
    id: overrides.id ?? 'r_points',
    entityType: overrides.entityType ?? 'player',
    metricId: overrides.metricId ?? 'points',
    category: overrides.category ?? 'scoring',
    metricLabel: overrides.metricLabel ?? 'PTS',
    label: overrides.label ?? '20+ PTS',
    operator: overrides.operator ?? 'gte',
    threshold: overrides.threshold ?? 20,
    minGamesOverride: overrides.minGamesOverride ?? null,
    minMinutes: overrides.minMinutes ?? null,
    minAttempts: overrides.minAttempts ?? null,
    groupSingle: null,
    breakoutAxis: null,
    unit: overrides.unit ?? ' PTS',
    isPositive: overrides.isPositive ?? true,
    enabled: overrides.enabled ?? true,
    isCustom: overrides.isCustom ?? false,
  };
}

describe('adminStreaksFilters', () => {
  const ptsBenchmark: NbaMetricBenchmark = {
    entityType: 'player',
    metricId: 'points',
    mean: 14.4,
    p10: 6,
    p25: 9,
    p75: 19,
    p90: 25,
    sampleSize: 2000,
  };

  const plusMinusBenchmark: NbaMetricBenchmark = {
    entityType: 'player',
    metricId: 'plusMinus',
    mean: 0.1,
    p10: -13,
    p25: -7,
    p75: 7,
    p90: 14,
    sampleSize: 2000,
  };

  it('flags thresholds that materially deviate from NBA mean while keeping =Media aligned', () => {
    // Aligned (snapped via =Media: 14.4 -> 15, within 1 step)
    const aligned = computeRuleMeanDeviation({ threshold: 15 }, ptsBenchmark, 1, false);
    expect(aligned).not.toBeNull();
    expect(aligned!.isDeviated).toBe(false);
    expect(aligned!.direction).toBe('aligned');

    // Deviated above NBA mean (20 vs 14.4 => +5.6, +38.9%, 0.56 IQR)
    const high = computeRuleMeanDeviation({ threshold: 20 }, ptsBenchmark, 1, false);
    expect(high).not.toBeNull();
    expect(high!.isDeviated).toBe(true);
    expect(high!.direction).toBe('above');
    expect(high!.diff).toBeCloseTo(5.6, 1);

    // Deviated below NBA mean (8 vs 14.4 => -6.4, -44.4%, 0.64 IQR)
    const low = computeRuleMeanDeviation({ threshold: 8 }, ptsBenchmark, 1, false);
    expect(low).not.toBeNull();
    expect(low!.isDeviated).toBe(true);
    expect(low!.direction).toBe('below');

    // Zero-centered stat (plusMinus): IQR handles near-zero mean safely
    const pmAligned = computeRuleMeanDeviation({ threshold: 0 }, plusMinusBenchmark, 1, false);
    expect(pmAligned!.isDeviated).toBe(false);
    expect(pmAligned!.pctDiff).toBeNull();

    const pmDeviated = computeRuleMeanDeviation({ threshold: 10 }, plusMinusBenchmark, 1, false);
    expect(pmDeviated!.isDeviated).toBe(true);
    expect(pmDeviated!.direction).toBe('above');

    // Binary rules never have a numeric mean deviation
    expect(computeRuleMeanDeviation({ threshold: 1 }, ptsBenchmark, 1, true)).toBeNull();
  });

  it('classifies noisy (>10), deviation, and zero-active-streaks rules accurately', () => {
    const noisyRule = makeRule({ id: 'r_noisy', threshold: 15, enabled: true });
    const deviatedZeroRule = makeRule({ id: 'r_dev_zero', threshold: 26, enabled: true });
    const disabledRule = makeRule({ id: 'r_disabled', threshold: 35, enabled: false });
    const normalRule = makeRule({ id: 'r_normal', threshold: 15, enabled: true });

    const benchmarks = new Map<string, NbaMetricBenchmark>([
      ['player:points', ptsBenchmark],
    ]);

    const ctx: DiagnosticRuleContext = {
      hitsByRuleId: new Map<string, number>([
        ['r_noisy', 14],
        ['r_dev_zero', 0],
        ['r_disabled', 0],
        ['r_normal', 4],
      ]),
      benchmarks,
      noisyThreshold: 10,
      getStep: () => 1,
      isBinary: () => false,
    };

    const buckets = buildDiagnosticBuckets(
      [noisyRule, deviatedZeroRule, disabledRule, normalRule],
      ctx
    );

    expect([...buckets.noisy]).toEqual(['r_noisy']);
    expect([...buckets.deviation]).toEqual(['r_dev_zero']);
    expect([...buckets.no_hits]).toEqual(['r_dev_zero']);
    // Disabled rules are excluded from all three active diagnostic selectors
    expect(buckets.noisy.has('r_disabled')).toBe(false);
    expect(buckets.deviation.has('r_disabled')).toBe(false);
    expect(buckets.no_hits.has('r_disabled')).toBe(false);
  });

  it('retains edited rules inside sticky diagnostic categories until Save and tracks pending exits', () => {
    expect(isStickyDiagnosticFilter('noisy')).toBe(true);
    expect(isStickyDiagnosticFilter('deviation')).toBe(true);
    expect(isStickyDiagnosticFilter('no_hits')).toBe(true);
    expect(isStickyDiagnosticFilter('all')).toBe(false);

    const rNoisy = makeRule({ id: 'r_noisy', threshold: 15 });
    const rDevZero = makeRule({ id: 'r_dev_zero', threshold: 26 });

    const benchmarks = new Map<string, NbaMetricBenchmark>([
      ['player:points', ptsBenchmark],
    ]);

    // Saved baseline before user edits
    const savedBuckets = buildDiagnosticBuckets([rNoisy, rDevZero], {
      hitsByRuleId: new Map([
        ['r_noisy', 15],
        ['r_dev_zero', 0],
      ]),
      benchmarks,
      noisyThreshold: 10,
      getStep: () => 1,
      isBinary: () => false,
    });

    // After user edits thresholds (not yet saved):
    // - r_noisy now has 5 hits (no longer noisy)
    // - r_dev_zero threshold lowered to 15 (aligned with NBA mean AND now has 3 active streaks)
    const editedRules = [
      { ...rNoisy, threshold: 18 },
      { ...rDevZero, threshold: 15 },
    ];
    const liveBuckets = buildDiagnosticBuckets(editedRules, {
      hitsByRuleId: new Map([
        ['r_noisy', 5],
        ['r_dev_zero', 3],
      ]),
      benchmarks,
      noisyThreshold: 10,
      getStep: () => 1,
      isBinary: () => false,
    });

    // Live buckets reflect resolved status immediately
    expect(liveBuckets.noisy.has('r_noisy')).toBe(false);
    expect(liveBuckets.deviation.has('r_dev_zero')).toBe(false);
    expect(liveBuckets.no_hits.has('r_dev_zero')).toBe(false);

    // Sticky merged buckets keep edited rules visible until Save
    const stickyVisible = mergeStickyDiagnosticBuckets(savedBuckets, liveBuckets);
    expect(stickyVisible.noisy.has('r_noisy')).toBe(true);
    expect(stickyVisible.deviation.has('r_dev_zero')).toBe(true);
    expect(stickyVisible.no_hits.has('r_dev_zero')).toBe(true);

    // Pending exit counter knows how many rows will leave once Save is clicked
    expect(countPendingExitRules(editedRules, stickyVisible.noisy, liveBuckets.noisy)).toBe(1);
    expect(countPendingExitRules(editedRules, stickyVisible.deviation, liveBuckets.deviation)).toBe(
      1
    );
    expect(countPendingExitRules(editedRules, stickyVisible.no_hits, liveBuckets.no_hits)).toBe(1);
  });
});
