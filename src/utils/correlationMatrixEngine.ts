export interface CorrelationMetricDescriptor {
  id: string;
  label: string;
  fullLabel: string;
  desc: string;
  lowerIsBetter?: boolean;
}

export interface CorrelationEntityStatsRow {
  id: string;
  stats: Record<string, number | null>;
}

export interface CorrelationMatrixRow {
  metricA: {
    id: string;
    label: string;
    fullLabel: string;
    lowerIsBetter?: boolean;
  };
  correlations: Record<string, number>;
}

export interface CorrelationStrongPair {
  idA: string;
  labelA: string;
  idB: string;
  labelB: string;
  r: number;
  absR: number;
  n: number;
}

export interface CorrelationTargetRankItem {
  id: string;
  label: string;
  fullLabel: string;
  desc: string;
  lowerIsBetter?: boolean;
  rawR: number;
  effectiveImpact: number;
  absR: number;
  n: number;
}

export interface CorrelationMatrixInput {
  entityStatsRows: CorrelationEntityStatsRow[];
  metricDefs: CorrelationMetricDescriptor[];
  targetDef: {
    id: string;
    lowerIsBetter?: boolean;
  };
  rankingSourceDefs: CorrelationMetricDescriptor[];
}

export interface CorrelationMatrixOutput {
  sampleCount: number;
  matrix: CorrelationMatrixRow[];
  topStrongestPairs: CorrelationStrongPair[];
  targetRanking: CorrelationTargetRankItem[];
}

/**
 * Exact Pearson correlation coefficient rounded to 2 decimal places.
 * Pure, DOM-free helper shared by main thread and analytics Web Worker.
 */
export function calculatePearsonCorrelation(x: number[], y: number[]): number {
  const n = Math.min(x.length, y.length);
  if (n < 3) return 0;

  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i += 1) {
    sumX += x[i];
    sumY += y[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = x[i] - meanX;
    const dy = y[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }

  const den = Math.sqrt(denX * denY);
  if (den === 0 || !Number.isFinite(den)) return 0;
  const r = num / den;
  return Math.max(-1, Math.min(1, Math.round(r * 100) / 100));
}

function computePairedPearson(
  rows: CorrelationEntityStatsRow[],
  idA: string,
  idB: string,
): { r: number; n: number } {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const stats = rows[i].stats;
    const va = stats[idA];
    const vb = stats[idB];
    if (
      va !== null &&
      va !== undefined &&
      vb !== null &&
      vb !== undefined &&
      !Number.isNaN(va) &&
      !Number.isNaN(vb)
    ) {
      xs.push(va);
      ys.push(vb);
    }
  }
  return { r: calculatePearsonCorrelation(xs, ys), n: xs.length };
}

/**
 * Computes the symmetric N×N correlation matrix (up to 16×16), top 3 strongest pairs,
 * and top 14 catalog metrics correlated with `targetDef`.
 * Exploits matrix symmetry (computes upper triangle only) to halve Pearson passes.
 */
export function computeCorrelationMatrixPayload(
  input: CorrelationMatrixInput,
): CorrelationMatrixOutput {
  const { entityStatsRows, metricDefs, targetDef, rankingSourceDefs } = input;
  const count = metricDefs.length;

  const rowRecords: Array<Record<string, number>> = Array.from(
    { length: count },
    () => ({}),
  );
  const pairCandidates: CorrelationStrongPair[] = [];

  for (let idxA = 0; idxA < count; idxA += 1) {
    const mA = metricDefs[idxA];
    rowRecords[idxA][mA.id] = 1.0;

    for (let idxB = idxA + 1; idxB < count; idxB += 1) {
      const mB = metricDefs[idxB];
      const { r, n } = computePairedPearson(entityStatsRows, mA.id, mB.id);
      rowRecords[idxA][mB.id] = r;
      rowRecords[idxB][mA.id] = r;

      if (n >= 5) {
        pairCandidates.push({
          idA: mA.id,
          labelA: mA.label,
          idB: mB.id,
          labelB: mB.label,
          r,
          absR: Math.abs(r),
          n,
        });
      }
    }
  }

  const matrix: CorrelationMatrixRow[] = metricDefs.map((mA, idxA) => ({
    metricA: {
      id: mA.id,
      label: mA.label,
      fullLabel: mA.fullLabel,
      lowerIsBetter: mA.lowerIsBetter,
    },
    correlations: rowRecords[idxA],
  }));

  const topStrongestPairs = pairCandidates
    .sort((a, b) => b.absR - a.absR)
    .slice(0, 3);

  const targetRanking: CorrelationTargetRankItem[] = [];
  for (let i = 0; i < rankingSourceDefs.length; i += 1) {
    const m = rankingSourceDefs[i];
    if (m.id === targetDef.id) continue;

    const { r: rawR, n } = computePairedPearson(entityStatsRows, m.id, targetDef.id);
    if (n < 5) continue;

    const signFlip =
      (m.lowerIsBetter ? -1 : 1) * (targetDef.lowerIsBetter ? -1 : 1);
    const effectiveImpact = rawR * signFlip;

    targetRanking.push({
      id: m.id,
      label: m.label,
      fullLabel: m.fullLabel,
      desc: m.desc,
      lowerIsBetter: m.lowerIsBetter,
      rawR,
      effectiveImpact,
      absR: Math.abs(rawR),
      n,
    });
  }

  targetRanking.sort((a, b) => b.absR - a.absR);

  return {
    sampleCount: entityStatsRows.length,
    matrix,
    topStrongestPairs,
    targetRanking: targetRanking.slice(0, 14),
  };
}
