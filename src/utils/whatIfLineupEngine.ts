import type {
  CbaSeasonThresholds,
  LeagueContractsPayload,
  PlayerContractRecord,
  PlayerSummary,
} from '../types/nba';
import { normalizeSearchText, round1 } from './analytics';
import { formatSalaryShort } from './contractsClient';

export type LineupSlotKey = 'PG' | 'SG' | 'SF' | 'PF' | 'C';

export const LINEUP_SLOTS: ReadonlyArray<{
  key: LineupSlotKey;
  shortLabel: string;
  labelEs: string;
  roleHintEs: string;
}> = [
  { key: 'PG', shortLabel: '1·PG', labelEs: 'Base', roleHintEs: 'Dirección y creación' },
  { key: 'SG', shortLabel: '2·SG', labelEs: 'Escolta', roleHintEs: 'Spacing y amenaza exterior' },
  { key: 'SF', shortLabel: '3·SF', labelEs: 'Alero', roleHintEs: 'Versatilidad two-way' },
  { key: 'PF', shortLabel: '4·PF', labelEs: 'Ala-Pívot', roleHintEs: 'Físico, ayudas y rebote' },
  { key: 'C', shortLabel: '5·C', labelEs: 'Pívot', roleHintEs: 'Protección de aro e interior' },
];

export type WhatIfPresetId = 'all_nba' | 'five_out' | 'defensive_wall' | 'under25';

export interface WhatIfPresetMeta {
  id: WhatIfPresetId;
  label: string;
  shortLabel: string;
  descriptionEs: string;
}

export const WHAT_IF_PRESETS: ReadonlyArray<WhatIfPresetMeta> = [
  {
    id: 'all_nba',
    label: 'All-NBA 2026–27',
    shortLabel: 'All-NBA',
    descriptionEs: 'Quinteto de máximo impacto global por posición (1–5) según producción real.',
  },
  {
    id: 'five_out',
    label: '5-Out Tiradores',
    shortLabel: '5-Out',
    descriptionEs: 'Cinco amenazas fiables desde el triple (incluido pívot abierto) para abrir la pista.',
  },
  {
    id: 'defensive_wall',
    label: 'Muro Defensivo',
    shortLabel: 'Defensa',
    descriptionEs: 'Especialistas en tapones, robos, envergadura e impacto defensivo colectivo.',
  },
  {
    id: 'under25',
    label: 'Núcleo Sub-25',
    shortLabel: 'Sub-25',
    descriptionEs: 'Mejor quinteto joven de la NBA (≤25 años) equilibrado en los cinco puestos.',
  },
];

export const DEFAULT_CBA_2026_27_THRESHOLDS: CbaSeasonThresholds = {
  seasonLabel: '2026-27',
  salaryFloor: 148_464_000,
  salaryCap: 164_960_000,
  luxuryTax: 200_430_000,
  firstApron: 209_020_000,
  secondApron: 221_690_000,
  nonTaxpayerMle: 15_100_000,
  roomMle: 9_400_000,
  taxpayerMle: 6_100_000,
  biAnnualException: 5_400_000,
  rookieMinimum: 1_270_000,
  veteranMinimum: 2_300_000,
  twoWaySalary: 636_000,
};

export interface WhatIfContractsIndex {
  byPlayerId: Map<string, PlayerContractRecord>;
  byNormName: Map<string, PlayerContractRecord>;
  thresholds: CbaSeasonThresholds;
}

export interface WhatIfPlayerProfile {
  player: PlayerSummary;
  slotKey: LineupSlotKey;
  heightCm: number;
  heightMetricLabel: string;
  age: number | null;
  gamesPlayed: number;
  minutesPg: number;
  ptsPg: number;
  rebPg: number;
  orebPg: number;
  astPg: number;
  stlPg: number;
  blkPg: number;
  tovPg: number;
  fg3mPg: number;
  fg3aPg: number;
  fg3Pct: number;
  tsPct: number;
  usgPct: number;
  gmSc: number;
  plusMinus: number;
  astToRatio: number;
  offRtg: number | null;
  defRtg: number | null;
  deflectionsPg: number;
  isReliableShooter: boolean;
  isPrimaryCreator: boolean;
  isRimProtector: boolean;
  isPerimeterDefender: boolean;
  salary2627: number;
  salaryIsOfficial: boolean;
  salaryIsTwoWay: boolean;
  contractOption: string | null;
}

export type TacticalAxisId =
  | 'spacing'
  | 'playmaking'
  | 'rimAndGlass'
  | 'perimeterDefense'
  | 'efficiency';

export interface TacticalAxisResult {
  id: TacticalAxisId;
  label: string;
  shortLabel: string;
  score: number; // 0..100
  detailMetric: string;
  tone: 'positive' | 'warning' | 'negative' | 'neutral';
}

export type UsageStatus = 'balanced' | 'warning' | 'critical' | 'underused';

export interface TacticalAlertItem {
  id: string;
  severity: 'critical' | 'warning' | 'positive';
  title: string;
  detail: string;
}

export type LineupCbaStatusTier =
  | 'holgado'
  | 'equilibrado'
  | 'tenso'
  | 'apron_critico';

export interface WhatIfLineupCbaSummary {
  thresholds: CbaSeasonThresholds;
  combinedSalary: number;
  officialContractsCount: number;
  estimatedContractsCount: number;
  pctOfCap: number;
  pctOfTax: number;
  pctOfFirstApron: number;
  pctOfSecondApron: number;
  remainingToCap: number;
  remainingToTax: number;
  remainingToFirstApron: number;
  remainingToSecondApron: number;
  avgBenchSlotToSecondApron: number;
  statusTier: LineupCbaStatusTier;
  statusLabel: string;
  summaryEs: string;
}

export interface WhatIfLineupEvaluation {
  label: string;
  slots: WhatIfPlayerProfile[];
  isComplete: boolean;
  distinctTeamsCount: number;
  projectedOffRtg: number;
  projectedDefRtg: number;
  projectedNetRtg: number;
  synergyScore: number; // 0..100
  totalUsgPct: number;
  usageStatus: UsageStatus;
  usagePenaltyOffRtg: number;
  usageLabelEs: string;
  axes: TacticalAxisResult[];
  alerts: TacticalAlertItem[];
  totals: {
    pts: number;
    reb: number;
    ast: number;
    stl: number;
    blk: number;
    tov: number;
    fg3a: number;
    weightedFg3Pct: number;
    weightedTsPct: number;
    avgHeightCm: number;
    avgAge: number | null;
    reliableShootersCount: number;
    primaryCreatorsCount: number;
    rimProtectorsCount: number;
  };
  cba: WhatIfLineupCbaSummary;
  verdictTitle: string;
  verdictSummary: string;
  verdictTone: 'positive' | 'warning' | 'negative' | 'neutral';
}

export interface WhatIfAxisComparison {
  id: TacticalAxisId;
  label: string;
  shortLabel: string;
  scoreA: number;
  scoreB: number;
  delta: number; // A - B
  detailA: string;
  detailB: string;
  winner: 'A' | 'B' | 'tie';
}

export interface WhatIfComparisonResult {
  evalA: WhatIfLineupEvaluation;
  evalB: WhatIfLineupEvaluation;
  deltaOffRtg: number; // A - B (higher better)
  deltaDefRtg: number; // A - B (lower better)
  deltaNetRtg: number; // A - B (higher better)
  deltaSynergyScore: number; // A - B
  deltaUsgPct: number; // A - B
  deltaSalary: number; // A - B
  deltaCapPct: number; // A - B
  winProbA: number; // 8..92
  winProbB: number; // 8..92
  overallWinner: 'A' | 'B' | 'tie';
  axesWonA: number;
  axesWonB: number;
  axisComparisons: WhatIfAxisComparison[];
  headlineEs: string;
  keyEdgeEs: string;
}

const REFERENCE_SEASON_YEAR = 2026;
const LEAGUE_AVG_RTG = 114.5;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function safeNum(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function defaultHeightCmByPos(position?: string): number {
  const p = (position || '').toUpperCase();
  if (p.includes('C') && !p.includes('F')) return 211;
  if (p.includes('PF') || p.includes('F-C') || p.includes('C-F')) return 206;
  if (p.includes('SF') || p === 'F' || p.includes('F-G')) return 201;
  if (p.includes('SG') || p.includes('G-F')) return 196;
  if (p.includes('PG') || p === 'G') return 191;
  return 199;
}

export function parseHeightCm(height?: string, position?: string): number {
  if (height && typeof height === 'string') {
    const cleaned = height.trim();
    const imp = cleaned.match(/(\d)\s*[-'’]\s*(\d{1,2})/);
    if (imp) {
      const feet = Number(imp[1]);
      const inches = Number(imp[2]);
      if (feet >= 5 && feet <= 8 && inches >= 0 && inches <= 11) {
        return Math.round((feet * 12 + inches) * 2.54);
      }
    }
    const cmMatch = cleaned.match(/^(\d{3})\s*cm$/i);
    if (cmMatch) {
      const cm = Number(cmMatch[1]);
      if (cm >= 165 && cm <= 240) return cm;
    }
    const mMatch = cleaned.match(/^([12]\.\d{2})\s*m?$/i);
    if (mMatch) {
      const cm = Math.round(Number(mMatch[1]) * 100);
      if (cm >= 165 && cm <= 240) return cm;
    }
  }
  return defaultHeightCmByPos(position);
}

export function formatHeightMetric(cm: number): string {
  if (!Number.isFinite(cm) || cm <= 0) return '—';
  return `${(cm / 100).toFixed(2)} m`;
}

export function inferPositionalOrder(position?: string, heightCm?: number): number {
  const p = (position || '').toUpperCase().trim();
  const h = heightCm ?? defaultHeightCmByPos(position);
  let base = 3.0;
  if (p === 'PG') base = 1.0;
  else if (p === 'G' || p === 'PG-SG') base = 1.5;
  else if (p === 'SG' || p === 'SG-PG') base = 2.0;
  else if (p === 'G-F' || p === 'SG-SF') base = 2.5;
  else if (p === 'SF' || p === 'F-G') base = 3.0;
  else if (p === 'F' || p === 'SF-PF') base = 3.5;
  else if (p === 'PF' || p === 'PF-SF') base = 4.0;
  else if (p === 'F-C' || p === 'PF-C' || p === 'C-F') base = 4.6;
  else if (p === 'C') base = 5.0;
  else {
    // Fallback by height
    if (h <= 193) base = 1.2;
    else if (h <= 198) base = 2.1;
    else if (h <= 203) base = 3.0;
    else if (h <= 208) base = 4.0;
    else base = 5.0;
  }
  // Tiny height tie-breaker so 5 players sort cleanly into 1..5
  return base + (h - 200) * 0.008;
}

export function buildWhatIfContractsIndex(
  payload: LeagueContractsPayload | null | undefined
): WhatIfContractsIndex {
  const byPlayerId = new Map<string, PlayerContractRecord>();
  const byNormName = new Map<string, PlayerContractRecord>();
  const thresholds = payload?.thresholds ?? DEFAULT_CBA_2026_27_THRESHOLDS;

  if (payload?.teams) {
    for (const team of payload.teams) {
      for (const rec of team.players || []) {
        if (rec.playerId) {
          byPlayerId.set(String(rec.playerId), rec);
        }
        const norm = normalizeSearchText(rec.nameNorm || rec.name || '');
        if (norm && !byNormName.has(norm)) {
          byNormName.set(norm, rec);
        }
      }
    }
  }

  return { byPlayerId, byNormName, thresholds };
}

export function lookupPlayerContract(
  player: PlayerSummary,
  contractsIndex: WhatIfContractsIndex
): PlayerContractRecord | null {
  const byId = contractsIndex.byPlayerId.get(String(player.id));
  if (byId) return byId;
  const norm = normalizeSearchText(player.name);
  if (!norm) return null;
  return contractsIndex.byNormName.get(norm) ?? null;
}

export function extractWhatIfPlayerProfile(
  player: PlayerSummary,
  slotKey: LineupSlotKey,
  contractsIndex: WhatIfContractsIndex
): WhatIfPlayerProfile {
  const games = Array.isArray(player.games) ? player.games : [];
  const gp = Math.max(1, safeNum(player.gamesPlayed, games.length || 1));

  const meanFromGames = (selector: (g: PlayerSummary['games'][number]) => number): number | null => {
    if (games.length === 0) return null;
    let total = 0;
    let count = 0;
    for (const g of games) {
      const v = selector(g);
      if (typeof v === 'number' && Number.isFinite(v)) {
        total += v;
        count += 1;
      }
    }
    return count > 0 ? total / count : null;
  };

  const minutesPg = round1(safeNum(player.minutesAvg, meanFromGames((g) => g.minutes) ?? 26));
  const ptsPg = round1(safeNum(player.ptsAvg, meanFromGames((g) => g.points) ?? 12));
  const rebPg = round1(safeNum(player.rebAvg, meanFromGames((g) => g.rebounds) ?? 4.5));
  const orebPg = round1(meanFromGames((g) => g.oreb) ?? rebPg * 0.24);
  const astPg = round1(safeNum(player.astAvg, meanFromGames((g) => g.assists) ?? 3.0));
  const stlPg = round1(safeNum(player.stlAvg, meanFromGames((g) => g.steals) ?? 0.9));
  const blkPg = round1(safeNum(player.blkAvg, meanFromGames((g) => g.blocks) ?? 0.5));
  const tovPg = round1(safeNum(player.tovAvg, meanFromGames((g) => g.turnovers) ?? 1.7));

  const fg3mFromGames = meanFromGames((g) => g.fg3m);
  const fg3aFromGames = meanFromGames((g) => g.fg3a);
  const fg3PctRaw = safeNum(player.fg3Pct, meanFromGames((g) => g.fg3Pct) ?? 35.0);
  const fg3Pct = round1(fg3PctRaw <= 1 && fg3PctRaw > 0 ? fg3PctRaw * 100 : fg3PctRaw);

  // Estimate 3PA gracefully when games log isn't embedded in compact payloads
  const fg3aPg = round1(
    fg3aFromGames !== null
      ? fg3aFromGames
      : fg3Pct >= 28
      ? clamp((ptsPg * 0.24) + (fg3Pct >= 37 ? 1.4 : 0.4), 0.5, 9.5)
      : 0.6
  );
  const fg3mPg = round1(
    fg3mFromGames !== null ? fg3mFromGames : (fg3aPg * fg3Pct) / 100
  );

  const tsRaw = safeNum(
    player.advanced?.tsPct ?? player.tsPct,
    meanFromGames((g) => g.tsPct) ?? 57.0
  );
  const tsPct = round1(tsRaw <= 1 && tsRaw > 0 ? tsRaw * 100 : tsRaw);

  // Usage %: prefer official advanced USG%, then player.usgAvg, then games usgEst, then box proxy
  const advUsg = player.advanced?.usgPct;
  const avgUsg = player.usgAvg;
  const gameUsg = meanFromGames((g) => g.usgEst);
  let usgRaw =
    typeof advUsg === 'number' && advUsg > 5
      ? advUsg
      : typeof avgUsg === 'number' && avgUsg > 5
      ? avgUsg
      : gameUsg !== null && gameUsg > 5
      ? gameUsg
      : clamp(11.5 + ptsPg * 0.64 + astPg * 0.42 + tovPg * 1.1 - (minutesPg < 20 ? 1.8 : 0), 11, 38);
  if (usgRaw <= 1 && usgRaw > 0) usgRaw *= 100;
  const usgPct = round1(clamp(usgRaw, 9.5, 42.0));

  const gmSc = round1(
    safeNum(
      player.gameScoreAvg,
      meanFromGames((g) => g.gameScore) ??
        ptsPg * 0.72 + rebPg * 0.45 + astPg * 0.65 + stlPg + blkPg * 0.75 - tovPg * 0.9
    )
  );
  const plusMinus = round1(safeNum(player.plusMinusAvg, meanFromGames((g) => g.plusMinus) ?? 0));
  const astToRatio = round1(
    typeof player.advanced?.astTo === 'number' && player.advanced.astTo > 0
      ? player.advanced.astTo
      : astPg / Math.max(0.6, tovPg)
  );

  const heightCm = parseHeightCm(player.height, player.position);
  const contract = lookupPlayerContract(player, contractsIndex);
  const age =
    contract?.age ??
    (typeof player.birthYear === 'number' && player.birthYear > 1970
      ? REFERENCE_SEASON_YEAR - player.birthYear
      : null);

  const deflectionsPg = round1(safeNum(player.advanced?.deflections, 0));
  const offRtg =
    typeof player.advanced?.offRtg === 'number' && player.advanced.offRtg > 70
      ? round1(player.advanced.offRtg)
      : null;
  const defRtg =
    typeof player.advanced?.defRtg === 'number' && player.advanced.defRtg > 70
      ? round1(player.advanced.defRtg)
      : null;

  const isReliableShooter =
    (fg3Pct >= 35.5 && fg3aPg >= 2.8) || (fg3Pct >= 38.0 && fg3aPg >= 2.0);
  const isPrimaryCreator =
    astPg >= 5.2 || (astPg >= 4.2 && astToRatio >= 2.25);
  const isRimProtector =
    blkPg >= 1.2 || (heightCm >= 208 && blkPg >= 0.85);
  const isPerimeterDefender =
    stlPg >= 1.25 ||
    deflectionsPg >= 2.4 ||
    (stlPg >= 1.0 && heightCm >= 195 && heightCm <= 207);

  const fallbackMinSalary = contractsIndex.thresholds.veteranMinimum;
  const salary2627 =
    contract && contract.salary > 0 ? contract.salary : fallbackMinSalary;
  const salaryIsOfficial = Boolean(
    contract && contract.salary > 0 && contract.dataQuality === 'official_espn'
  );
  const salaryIsTwoWay = Boolean(contract?.isTwoWay);
  const contractOption =
    contract?.optionType && contract.optionType !== 'GTD'
      ? contract.optionType
      : null;

  return {
    player,
    slotKey,
    heightCm,
    heightMetricLabel: formatHeightMetric(heightCm),
    age,
    gamesPlayed: gp,
    minutesPg,
    ptsPg,
    rebPg,
    orebPg,
    astPg,
    stlPg,
    blkPg,
    tovPg,
    fg3mPg,
    fg3aPg,
    fg3Pct,
    tsPct,
    usgPct,
    gmSc,
    plusMinus,
    astToRatio,
    offRtg,
    defRtg,
    deflectionsPg,
    isReliableShooter,
    isPrimaryCreator,
    isRimProtector,
    isPerimeterDefender,
    salary2627,
    salaryIsOfficial,
    salaryIsTwoWay,
    contractOption,
  };
}

function scoreTone(score: number): 'positive' | 'warning' | 'negative' | 'neutral' {
  if (score >= 74) return 'positive';
  if (score >= 54) return 'neutral';
  if (score >= 42) return 'warning';
  return 'negative';
}

export function evaluateWhatIfLineup(
  playersBySlot: ReadonlyArray<{ slotKey: LineupSlotKey; player: PlayerSummary }>,
  contractsIndex: WhatIfContractsIndex,
  label = 'Quinteto What-If'
): WhatIfLineupEvaluation {
  const slots = playersBySlot.map((entry) =>
    extractWhatIfPlayerProfile(entry.player, entry.slotKey, contractsIndex)
  );
  const isComplete = slots.length === 5;
  const distinctTeamsCount = new Set(slots.map((s) => s.player.teamAbbr.toUpperCase())).size;

  const totalPts = round1(slots.reduce((acc, s) => acc + s.ptsPg, 0));
  const totalReb = round1(slots.reduce((acc, s) => acc + s.rebPg, 0));
  const totalOreb = round1(slots.reduce((acc, s) => acc + s.orebPg, 0));
  const totalAst = round1(slots.reduce((acc, s) => acc + s.astPg, 0));
  const totalStl = round1(slots.reduce((acc, s) => acc + s.stlPg, 0));
  const totalBlk = round1(slots.reduce((acc, s) => acc + s.blkPg, 0));
  const totalTov = round1(slots.reduce((acc, s) => acc + s.tovPg, 0));
  const totalFg3a = round1(slots.reduce((acc, s) => acc + s.fg3aPg, 0));
  const totalFg3m = slots.reduce((acc, s) => acc + s.fg3mPg, 0);
  const weightedFg3Pct =
    totalFg3a > 0 ? round1((totalFg3m / totalFg3a) * 100) : 0;

  const ptsWeightSum = Math.max(1, slots.reduce((acc, s) => acc + Math.max(4, s.ptsPg), 0));
  const weightedTsPct = round1(
    slots.reduce((acc, s) => acc + s.tsPct * Math.max(4, s.ptsPg), 0) / ptsWeightSum
  );

  const avgHeightCm =
    slots.length > 0
      ? Math.round(slots.reduce((acc, s) => acc + s.heightCm, 0) / slots.length)
      : 200;
  const ages = slots.map((s) => s.age).filter((a): a is number => a !== null);
  const avgAge = ages.length > 0 ? round1(ages.reduce((a, b) => a + b, 0) / ages.length) : null;

  const reliableShootersCount = slots.filter((s) => s.isReliableShooter).length;
  const primaryCreatorsCount = slots.filter((s) => s.isPrimaryCreator).length;
  const rimProtectorsCount = slots.filter((s) => s.isRimProtector).length;
  const perimeterDefendersCount = slots.filter((s) => s.isPerimeterDefender).length;

  // Usage equilibrium (Σ USG%)
  const totalUsgPct = round1(slots.reduce((acc, s) => acc + s.usgPct, 0));
  let usageStatus: UsageStatus = 'balanced';
  let usagePenaltyOffRtg = 0;
  let usageLabelEs = 'Distribución equilibrada de balón';

  if (totalUsgPct > 125) {
    usageStatus = 'critical';
    usagePenaltyOffRtg = round1(2.2 + (totalUsgPct - 125) * 0.34);
    usageLabelEs = 'Conflicto crítico de balón (Σ USG% > 125%)';
  } else if (totalUsgPct > 115) {
    usageStatus = 'warning';
    usagePenaltyOffRtg = round1((totalUsgPct - 115) * 0.22);
    usageLabelEs = 'Aviso de solapamiento de uso (Σ USG% > 115%)';
  } else if (totalUsgPct < 86 && isComplete) {
    usageStatus = 'underused';
    usagePenaltyOffRtg = round1((86 - totalUsgPct) * 0.14);
    usageLabelEs = 'Falta de generador de alto volumen (Σ USG% < 86%)';
  }

  // 5 Tactical Axes (0..100)
  const spacingRaw =
    32 +
    (weightedFg3Pct - 33.5) * 4.2 +
    clamp(totalFg3a - 14, -8, 18) * 1.45 +
    reliableShootersCount * 6.5;
  const spacingScore = Math.round(clamp(spacingRaw, 15, 99));

  const teamAstTo = totalAst / Math.max(2.5, totalTov);
  const playmakingRaw =
    26 +
    clamp(totalAst - 12, -8, 22) * 2.15 +
    clamp(teamAstTo - 1.7, -0.8, 1.5) * 14 +
    Math.min(2, primaryCreatorsCount) * 8.5;
  const playmakingScore = Math.round(clamp(playmakingRaw, 15, 99));

  const maxHeightCm = slots.reduce((m, s) => Math.max(m, s.heightCm), 0);
  const rimAndGlassRaw =
    22 +
    clamp(totalBlk - 2.0, -2, 6.5) * 7.2 +
    clamp(totalReb - 22, -10, 18) * 1.35 +
    clamp(totalOreb - 4.5, -3, 6) * 2.2 +
    clamp(avgHeightCm - 198, -8, 12) * 1.2 +
    (rimProtectorsCount >= 1 ? 10 : -8) +
    (maxHeightCm >= 210 ? 5 : 0);
  const rimAndGlassScore = Math.round(clamp(rimAndGlassRaw, 15, 99));

  const avgDefRtgDiff =
    slots.filter((s) => s.defRtg !== null).length > 0
      ? slots
          .filter((s) => s.defRtg !== null)
          .reduce((acc, s) => acc + (LEAGUE_AVG_RTG - (s.defRtg as number)), 0) /
        slots.filter((s) => s.defRtg !== null).length
      : 0;
  const totalDeflections = slots.reduce((acc, s) => acc + s.deflectionsPg, 0);
  const perimeterRaw =
    30 +
    clamp(totalStl - 3.5, -2.5, 5.5) * 7.5 +
    perimeterDefendersCount * 6.5 +
    clamp(avgDefRtgDiff, -6, 6) * 2.4 +
    clamp(totalDeflections - 7, -4, 10) * 1.2 +
    (avgHeightCm >= 198 && avgHeightCm <= 207 ? 5 : 0);
  const perimeterDefenseScore = Math.round(clamp(perimeterRaw, 15, 99));

  const avgGmSc =
    slots.length > 0 ? slots.reduce((acc, s) => acc + s.gmSc, 0) / slots.length : 10;
  const efficiencyRaw =
    24 +
    (weightedTsPct - 55.0) * 4.4 +
    clamp(avgGmSc - 11, -6, 14) * 2.9 +
    clamp(totalPts - 68, -22, 48) * 0.48 -
    usagePenaltyOffRtg * 1.9;
  const efficiencyScore = Math.round(clamp(efficiencyRaw, 15, 99));

  const axes: TacticalAxisResult[] = [
    {
      id: 'spacing',
      label: 'Spacing y Tiro Exterior',
      shortLabel: 'Spacing',
      score: spacingScore,
      detailMetric: `${weightedFg3Pct.toFixed(1)}% 3P · ${reliableShootersCount}/5 tiradores`,
      tone: scoreTone(spacingScore),
    },
    {
      id: 'playmaking',
      label: 'Creación y Manejo',
      shortLabel: 'Creación',
      score: playmakingScore,
      detailMetric: `${totalAst.toFixed(1)} AST · ${teamAstTo.toFixed(2)} AST/TOV`,
      tone: scoreTone(playmakingScore),
    },
    {
      id: 'rimAndGlass',
      label: 'Protección de Aro y Rebote',
      shortLabel: 'Aro / Reb.',
      score: rimAndGlassScore,
      detailMetric: `${totalBlk.toFixed(1)} BLK · ${totalReb.toFixed(1)} REB · ${formatHeightMetric(avgHeightCm)}`,
      tone: scoreTone(rimAndGlassScore),
    },
    {
      id: 'perimeterDefense',
      label: 'Defensa Perimetral',
      shortLabel: 'Def. Perím.',
      score: perimeterDefenseScore,
      detailMetric: `${totalStl.toFixed(1)} STL · ${perimeterDefendersCount}/5 exteriores`,
      tone: scoreTone(perimeterDefenseScore),
    },
    {
      id: 'efficiency',
      label: 'Eficiencia y Producción',
      shortLabel: 'Eficiencia',
      score: efficiencyScore,
      detailMetric: `${weightedTsPct.toFixed(1)}% TS · ${totalPts.toFixed(0)} PTS comb.`,
      tone: scoreTone(efficiencyScore),
    },
  ];

  // Calibrated OffRtg / DefRtg / NetRtg projection around NBA average (114.5)
  const offPlayersWithAdv = slots.filter((s) => s.offRtg !== null);
  const avgAdvOffDelta =
    offPlayersWithAdv.length > 0
      ? offPlayersWithAdv.reduce((acc, s) => acc + ((s.offRtg as number) - LEAGUE_AVG_RTG), 0) /
        offPlayersWithAdv.length
      : 0;
  const boxOffDelta =
    (weightedTsPct - 57.5) * 0.48 +
    (avgGmSc - 13.5) * 0.42 +
    (totalPts - 82) * 0.065;
  const blendedOffImpact =
    offPlayersWithAdv.length >= 3
      ? avgAdvOffDelta * 0.42 + boxOffDelta * 0.58
      : boxOffDelta * 0.85 + avgAdvOffDelta * 0.15;

  const spacingBonusOff = (spacingScore - 58) * 0.095;
  const playmakingBonusOff = (playmakingScore - 58) * 0.065;
  const projectedOffRtg = round1(
    clamp(
      LEAGUE_AVG_RTG +
        blendedOffImpact +
        spacingBonusOff +
        playmakingBonusOff -
        usagePenaltyOffRtg,
      98.0,
      131.5
    )
  );

  const defPlayersWithAdv = slots.filter((s) => s.defRtg !== null);
  const avgAdvDefImprovement =
    defPlayersWithAdv.length > 0
      ? defPlayersWithAdv.reduce((acc, s) => acc + (LEAGUE_AVG_RTG - (s.defRtg as number)), 0) /
        defPlayersWithAdv.length
      : 0;
  const rimDefDelta = (rimAndGlassScore - 58) * 0.095;
  const perimDefDelta = (perimeterDefenseScore - 58) * 0.09;
  const noRimPenaltyDef = rimProtectorsCount === 0 && totalBlk < 3.0 ? 1.7 : 0;
  const smallBallPenaltyDef = avgHeightCm < 196 ? 1.4 : 0;

  const projectedDefRtg = round1(
    clamp(
      LEAGUE_AVG_RTG -
        (avgAdvDefImprovement * 0.45 + rimDefDelta + perimDefDelta) +
        noRimPenaltyDef +
        smallBallPenaltyDef,
      99.5,
      127.0
    )
  );

  const projectedNetRtg = round1(projectedOffRtg - projectedDefRtg);

  // Structural alerts
  const alerts: TacticalAlertItem[] = [];

  if (usageStatus === 'critical') {
    alerts.push({
      id: 'usage_critical',
      severity: 'critical',
      title: `Sobrecarga crítica de balón (Σ USG% ${totalUsgPct.toFixed(1)}%)`,
      detail: `Supera el umbral de 125%: demasiadas estrellas necesitando bote en estático (−${usagePenaltyOffRtg.toFixed(1)} OffRtg por rendimiento decreciente).`,
    });
  } else if (usageStatus === 'warning') {
    alerts.push({
      id: 'usage_warning',
      severity: 'warning',
      title: `Aviso de solapamiento de uso (Σ USG% ${totalUsgPct.toFixed(1)}%)`,
      detail: `Por encima del 115% recomendado: requiere sacrificio off-ball de al menos un generador (−${usagePenaltyOffRtg.toFixed(1)} OffRtg estimado).`,
    });
  } else if (usageStatus === 'underused') {
    alerts.push({
      id: 'usage_low',
      severity: 'warning',
      title: `Bajo volumen ofensivo primario (Σ USG% ${totalUsgPct.toFixed(1)}%)`,
      detail: 'Quinteto orientado al rol sin un anotador de alto volumen para resolver posesiones cerradas.',
    });
  }

  if (isComplete && (reliableShootersCount < 2 || weightedFg3Pct < 34.0)) {
    alerts.push({
      id: 'low_spacing',
      severity: reliableShootersCount <= 1 ? 'critical' : 'warning',
      title: `Spacing comprometido (${reliableShootersCount}/5 tiradores · ${weightedFg3Pct.toFixed(1)}% 3P)`,
      detail: 'Las defensas pueden colapsar la pintura y negar líneas de penetración al faltarte amenaza exterior constante.',
    });
  }

  if (isComplete && rimProtectorsCount === 0 && totalBlk < 3.0) {
    alerts.push({
      id: 'no_rim_protector',
      severity: 'warning',
      title: `Sin protector de aro puro (${totalBlk.toFixed(1)} BLK combinados)`,
      detail: 'Riesgo elevado en defensa de pintura y segundas oportunidades ante interiores dominantes (+1.7 DefRtg penalizado).',
    });
  }

  if (isComplete && primaryCreatorsCount === 0 && totalAst < 16.5) {
    alerts.push({
      id: 'no_primary_creator',
      severity: 'warning',
      title: `Falta de creador primario (${totalAst.toFixed(1)} AST combinadas)`,
      detail: 'Ningún jugador supera el perfil de generador principal; ataque expuesto en media pista bajo presión.',
    });
  }

  if (isComplete && avgHeightCm < 196) {
    alerts.push({
      id: 'small_ball_extreme',
      severity: 'warning',
      title: `Quinteto ultra-small (${formatHeightMetric(avgHeightCm)} de media)`,
      detail: 'Ventaja de velocidad y cambios, pero penalización estructural en rebote defensivo y emparejamientos interiores.',
    });
  } else if (isComplete && avgHeightCm >= 210) {
    alerts.push({
      id: 'jumbo_lineup',
      severity: 'warning',
      title: `Quinteto gigante (${formatHeightMetric(avgHeightCm)} de media)`,
      detail: 'Dominio físico absoluto cerca del aro, con mayor exposición ante ataques rápidos en transición y perimetrales veloces.',
    });
  }

  // Overall Synergy Score (0..100)
  const weightedAxesAvg =
    spacingScore * 0.23 +
    playmakingScore * 0.19 +
    rimAndGlassScore * 0.20 +
    perimeterDefenseScore * 0.17 +
    efficiencyScore * 0.21;
  const structuralAlertPenalty =
    (usageStatus === 'critical' ? 9 : usageStatus === 'warning' ? 3.5 : 0) +
    (reliableShootersCount <= 1 ? 6 : 0) +
    (rimProtectorsCount === 0 && totalBlk < 3.0 ? 4 : 0) +
    (primaryCreatorsCount === 0 && totalAst < 16.5 ? 4 : 0);
  const synergyScore = Math.round(
    clamp(weightedAxesAvg - structuralAlertPenalty, 12, 99)
  );

  if (isComplete && alerts.length === 0 && synergyScore >= 72) {
    alerts.push({
      id: 'balanced_elite',
      severity: 'positive',
      title: 'Encaje táctico sin fisuras estructurales',
      detail: `Equilibrio óptimo entre spacing (${reliableShootersCount}/5), uso de balón (${totalUsgPct.toFixed(1)}%) y protección interior.`,
    });
  }

  // CBA 2026-27 Salary Cap & Aprons Analysis
  const thresholds = contractsIndex.thresholds;
  const combinedSalary = Math.round(slots.reduce((acc, s) => acc + s.salary2627, 0));
  const officialContractsCount = slots.filter((s) => s.salaryIsOfficial).length;
  const estimatedContractsCount = slots.length - officialContractsCount;

  const pctOfCap = round1((combinedSalary / thresholds.salaryCap) * 100);
  const pctOfTax = round1((combinedSalary / thresholds.luxuryTax) * 100);
  const pctOfFirstApron = round1((combinedSalary / thresholds.firstApron) * 100);
  const pctOfSecondApron = round1((combinedSalary / thresholds.secondApron) * 100);

  const remainingToCap = thresholds.salaryCap - combinedSalary;
  const remainingToTax = thresholds.luxuryTax - combinedSalary;
  const remainingToFirstApron = thresholds.firstApron - combinedSalary;
  const remainingToSecondApron = thresholds.secondApron - combinedSalary;
  const avgBenchSlotToSecondApron = Math.round(remainingToSecondApron / 9);

  let statusTier: LineupCbaStatusTier = 'equilibrado';
  let statusLabel = 'Encaje CBA viable';
  let summaryEs = '';

  if (combinedSalary >= thresholds.firstApron) {
    statusTier = 'apron_critico';
    statusLabel = 'Inviable bajo Aprons';
    summaryEs = `Solo los 5 titulares suman ${formatSalaryShort(combinedSalary)} (${pctOfCap.toFixed(1)}% del Cap) y superan ya el 1er Apron antes de añadir 9 suplentes.`;
  } else if (pctOfCap > 100) {
    statusTier = 'apron_critico';
    statusLabel = 'Presión extrema de Aprons';
    summaryEs = `El quinteto consume el ${pctOfCap.toFixed(1)}% del Salary Cap; quedarían ${formatSalaryShort(Math.max(0, avgBenchSlotToSecondApron))}/ficha para 9 suplentes antes del 2º Apron.`;
  } else if (pctOfCap > 84) {
    statusTier = 'tenso';
    statusLabel = 'Zona Luxury Tax / 1er Apron';
    summaryEs = `Alta concentración salarial (${pctOfCap.toFixed(1)}% del Cap): exige contratos de novato o mínimos en el banquillo para evitar el 2º Apron.`;
  } else if (pctOfCap > 65) {
    statusTier = 'equilibrado';
    statusLabel = 'Estructura contendiente sostenible';
    summaryEs = `Margen razonable (${formatSalaryShort(remainingToSecondApron)} hasta el 2º Apron) para construir una rotación de 9 suplentes sólida.`;
  } else {
    statusTier = 'holgado';
    statusLabel = 'Flexibilidad salarial máxima';
    summaryEs = `Quinteto de altísima eficiencia financiera (${pctOfCap.toFixed(1)}% del Cap): deja ${formatSalaryShort(remainingToCap)} bajo el propio Salary Cap.`;
  }

  const cba: WhatIfLineupCbaSummary = {
    thresholds,
    combinedSalary,
    officialContractsCount,
    estimatedContractsCount,
    pctOfCap,
    pctOfTax,
    pctOfFirstApron,
    pctOfSecondApron,
    remainingToCap,
    remainingToTax,
    remainingToFirstApron,
    remainingToSecondApron,
    avgBenchSlotToSecondApron,
    statusTier,
    statusLabel,
    summaryEs,
  };

  // Editorial Verdict
  let verdictTitle = 'Quinteto competitivo equilibrado';
  let verdictSummary = '';
  let verdictTone: 'positive' | 'warning' | 'negative' | 'neutral' = 'neutral';

  const signedNet = `${projectedNetRtg >= 0 ? '+' : ''}${projectedNetRtg.toFixed(1)}`;
  if (projectedNetRtg >= 8.5 && usageStatus === 'balanced' && synergyScore >= 76) {
    verdictTone = 'positive';
    verdictTitle = 'Quinteto de calibre campeonato';
    verdictSummary = `Proyección sobresaliente (${signedNet} NetRtg · Sinergia ${synergyScore}/100) con reparto sano de balón (${totalUsgPct.toFixed(1)}% USG) y ${reliableShootersCount}/5 tiradores fiables.`;
  } else if (usageStatus === 'critical') {
    verdictTone = 'warning';
    verdictTitle = 'Talento desbordante con cuello de botella de balón';
    verdictSummary = `A pesar del talento bruto (${signedNet} NetRtg), el Σ USG% de ${totalUsgPct.toFixed(1)}% penaliza −${usagePenaltyOffRtg.toFixed(1)} puntos en OffRtg por solapamiento de generadores.`;
  } else if (projectedNetRtg >= 4.0) {
    verdictTone = 'positive';
    verdictTitle = 'Quinteto de Playoffs con identidad clara';
    verdictSummary = `Proyección sólida (${signedNet} NetRtg · Off ${projectedOffRtg.toFixed(1)} / Def ${projectedDefRtg.toFixed(1)}). ${alerts[0] ? `Punto a vigilar: ${alerts[0].title.toLowerCase()}.` : 'Balance fiable en ambos lados de la pista.'}`;
  } else if (projectedNetRtg >= -1.0) {
    verdictTone = 'neutral';
    verdictTitle = 'Unidad competitiva con margen de ajuste';
    verdictSummary = `Impacto neto cercano a la media NBA (${signedNet} NetRtg). Sustituir 1 pieza para reforzar ${axes.slice().sort((a, b) => a.score - b.score)[0]?.shortLabel.toLowerCase() || 'el encaje'} dispararía su techo.`;
  } else {
    verdictTone = 'negative';
    verdictTitle = 'Desajuste estructural en ambos lados';
    verdictSummary = `Proyección negativa (${signedNet} NetRtg · Sinergia ${synergyScore}/100) lastrada por carencias en ${axes
      .slice()
      .sort((a, b) => a.score - b.score)
      .slice(0, 2)
      .map((a) => a.shortLabel.toLowerCase())
      .join(' y ')}.`;
  }

  return {
    label,
    slots,
    isComplete,
    distinctTeamsCount,
    projectedOffRtg,
    projectedDefRtg,
    projectedNetRtg,
    synergyScore,
    totalUsgPct,
    usageStatus,
    usagePenaltyOffRtg,
    usageLabelEs,
    axes,
    alerts,
    totals: {
      pts: totalPts,
      reb: totalReb,
      ast: totalAst,
      stl: totalStl,
      blk: totalBlk,
      tov: totalTov,
      fg3a: totalFg3a,
      weightedFg3Pct,
      weightedTsPct,
      avgHeightCm,
      avgAge,
      reliableShootersCount,
      primaryCreatorsCount,
      rimProtectorsCount,
    },
    cba,
    verdictTitle,
    verdictSummary,
    verdictTone,
  };
}

function assignFivePlayersToSlots(
  fivePlayers: PlayerSummary[]
): Array<{ slotKey: LineupSlotKey; player: PlayerSummary }> {
  const ordered = fivePlayers
    .slice(0, 5)
    .sort((a, b) => {
      const scoreA = inferPositionalOrder(a.position, parseHeightCm(a.height, a.position));
      const scoreB = inferPositionalOrder(b.position, parseHeightCm(b.height, b.position));
      return scoreA - scoreB;
    });
  return ordered.map((player, idx) => ({
    slotKey: LINEUP_SLOTS[idx].key,
    player,
  }));
}

export function buildRealTeamStartingLineup(
  players: PlayerSummary[],
  teamAbbr: string
): Array<{ slotKey: LineupSlotKey; player: PlayerSummary }> {
  const target = teamAbbr.trim().toUpperCase();
  const teamRoster = players.filter(
    (p) => (p.teamAbbr || '').trim().toUpperCase() === target
  );
  if (teamRoster.length === 0) return [];

  const ranked = [...teamRoster].sort((a, b) => {
    const startsA =
      safeNum(a.advanced?.gamesStarted, 0) ||
      (Array.isArray(a.games) ? a.games.filter((g) => g.isStarter).length : 0);
    const startsB =
      safeNum(b.advanced?.gamesStarted, 0) ||
      (Array.isArray(b.games) ? b.games.filter((g) => g.isStarter).length : 0);
    const gpA = Math.max(1, safeNum(a.gamesPlayed, a.games?.length || 1));
    const gpB = Math.max(1, safeNum(b.gamesPlayed, b.games?.length || 1));
    const minA = safeNum(a.minutesAvg, 0);
    const minB = safeNum(b.minutesAvg, 0);

    // Weight starter share + minutes * sqrt(gp) so real starters surface cleanly
    const weightA = startsA * 2.2 + minA * Math.sqrt(gpA) * 0.45 + safeNum(a.ptsAvg, 0) * 0.6;
    const weightB = startsB * 2.2 + minB * Math.sqrt(gpB) * 0.45 + safeNum(b.ptsAvg, 0) * 0.6;
    return weightB - weightA;
  });

  return assignFivePlayersToSlots(ranked.slice(0, 5));
}

function matchesSlotBucket(player: PlayerSummary, slotKey: LineupSlotKey): boolean {
  const posScore = inferPositionalOrder(player.position, parseHeightCm(player.height, player.position));
  switch (slotKey) {
    case 'PG':
      return posScore <= 1.85;
    case 'SG':
      return posScore >= 1.4 && posScore <= 2.75;
    case 'SF':
      return posScore >= 2.2 && posScore <= 3.7;
    case 'PF':
      return posScore >= 3.2 && posScore <= 4.6;
    case 'C':
      return posScore >= 4.25;
  }
}

export function buildWhatIfPresetLineup(
  presetId: WhatIfPresetId,
  players: PlayerSummary[],
  contractsIndex: WhatIfContractsIndex
): Array<{ slotKey: LineupSlotKey; player: PlayerSummary }> {
  if (players.length < 5) {
    return assignFivePlayersToSlots(players);
  }

  // Filter to meaningful rotation contributors when enough players exist
  const qualified = players.filter(
    (p) => safeNum(p.gamesPlayed, p.games?.length || 0) >= 8 && safeNum(p.minutesAvg, 0) >= 18
  );
  const pool = qualified.length >= 25 ? qualified : players;

  const profiles = pool.map((p) =>
    extractWhatIfPlayerProfile(p, 'SF', contractsIndex)
  );

  const scoreCandidate = (prof: WhatIfPlayerProfile, slotKey: LineupSlotKey): number => {
    switch (presetId) {
      case 'all_nba': {
        const netBonus =
          prof.offRtg !== null && prof.defRtg !== null
            ? (prof.offRtg - prof.defRtg) * 0.45
            : prof.plusMinus * 0.65;
        return (
          prof.gmSc * 2.4 +
          prof.ptsPg * 0.55 +
          prof.astPg * 0.5 +
          prof.rebPg * 0.35 +
          netBonus
        );
      }
      case 'five_out': {
        const pctBonus = prof.fg3Pct >= 35 ? (prof.fg3Pct - 32) * 3.1 : -20;
        const volBonus = Math.min(9, prof.fg3aPg) * 3.8;
        const bigStretchBonus = slotKey === 'C' && prof.fg3aPg >= 3.0 && prof.fg3Pct >= 34 ? 14 : 0;
        return pctBonus + volBonus + prof.tsPct * 0.55 + prof.gmSc * 0.5 + bigStretchBonus;
      }
      case 'defensive_wall': {
        const defRtgBonus =
          prof.defRtg !== null ? (LEAGUE_AVG_RTG - prof.defRtg) * 2.3 : 0;
        const rimBonus =
          slotKey === 'C' || slotKey === 'PF' ? prof.blkPg * 11 + prof.rebPg * 1.1 : prof.blkPg * 5;
        const perimBonus =
          slotKey === 'PG' || slotKey === 'SG' || slotKey === 'SF'
            ? prof.stlPg * 12 + prof.deflectionsPg * 2.2
            : prof.stlPg * 6;
        return (
          rimBonus +
          perimBonus +
          defRtgBonus +
          (prof.heightCm - 196) * 0.35 +
          prof.gmSc * 0.55
        );
      }
      case 'under25': {
        const isYoung = prof.age !== null ? prof.age <= 25 : (prof.player.birthYear ?? 1995) >= 2001;
        if (!isYoung) return -999;
        return (
          prof.gmSc * 2.3 +
          prof.ptsPg * 0.6 +
          prof.astPg * 0.45 +
          prof.rebPg * 0.35 +
          prof.tsPct * 0.25
        );
      }
    }
  };

  const usedIds = new Set<string>();
  const picked: Array<{ slotKey: LineupSlotKey; player: PlayerSummary }> = [];

  for (const slot of LINEUP_SLOTS) {
    const slotCandidates = profiles
      .filter((prof) => !usedIds.has(prof.player.id) && matchesSlotBucket(prof.player, slot.key))
      .sort((a, b) => scoreCandidate(b, slot.key) - scoreCandidate(a, slot.key));

    const fallbackCandidates = profiles
      .filter((prof) => !usedIds.has(prof.player.id))
      .sort((a, b) => scoreCandidate(b, slot.key) - scoreCandidate(a, slot.key));

    const chosen =
      (slotCandidates[0] && scoreCandidate(slotCandidates[0], slot.key) > -500
        ? slotCandidates[0]
        : fallbackCandidates[0]) || null;

    if (chosen) {
      usedIds.add(chosen.player.id);
      picked.push({ slotKey: slot.key, player: chosen.player });
    }
  }

  return picked;
}

export function compareWhatIfLineups(
  evalA: WhatIfLineupEvaluation,
  evalB: WhatIfLineupEvaluation
): WhatIfComparisonResult {
  const deltaOffRtg = round1(evalA.projectedOffRtg - evalB.projectedOffRtg);
  const deltaDefRtg = round1(evalA.projectedDefRtg - evalB.projectedDefRtg);
  const deltaNetRtg = round1(evalA.projectedNetRtg - evalB.projectedNetRtg);
  const deltaSynergyScore = Math.round(evalA.synergyScore - evalB.synergyScore);
  const deltaUsgPct = round1(evalA.totalUsgPct - evalB.totalUsgPct);
  const deltaSalary = evalA.cba.combinedSalary - evalB.cba.combinedSalary;
  const deltaCapPct = round1(evalA.cba.pctOfCap - evalB.cba.pctOfCap);

  const axisComparisons: WhatIfAxisComparison[] = evalA.axes.map((axA) => {
    const axB = evalB.axes.find((b) => b.id === axA.id) || axA;
    const delta = Math.round(axA.score - axB.score);
    const winner: 'A' | 'B' | 'tie' =
      delta >= 2 ? 'A' : delta <= -2 ? 'B' : 'tie';
    return {
      id: axA.id,
      label: axA.label,
      shortLabel: axA.shortLabel,
      scoreA: axA.score,
      scoreB: axB.score,
      delta,
      detailA: axA.detailMetric,
      detailB: axB.detailMetric,
      winner,
    };
  });

  const axesWonA = axisComparisons.filter((a) => a.winner === 'A').length;
  const axesWonB = axisComparisons.filter((a) => a.winner === 'B').length;

  // Logistic matchup probability calibrated to NBA NetRtg spreads
  const rawProbA = 100 / (1 + Math.exp(-deltaNetRtg / 5.2));
  const winProbA = round1(clamp(rawProbA, 8, 92));
  const winProbB = round1(100 - winProbA);

  const overallWinner: 'A' | 'B' | 'tie' =
    deltaNetRtg >= 0.8 ? 'A' : deltaNetRtg <= -0.8 ? 'B' : 'tie';

  const bestEdgeA = axisComparisons.slice().sort((x, y) => y.delta - x.delta)[0];
  const bestEdgeB = axisComparisons.slice().sort((x, y) => x.delta - y.delta)[0];

  let headlineEs = 'Empate técnico entre ambos quintetos';
  let keyEdgeEs = `Diferencial mínimo (${deltaNetRtg >= 0 ? '+' : ''}${deltaNetRtg.toFixed(1)} NetRtg): el duelo se decidiría en ejecución de posesiones finales.`;

  if (overallWinner === 'A') {
    headlineEs = `${evalA.label} parte como favorito (+${deltaNetRtg.toFixed(1)} NetRtg)`;
    keyEdgeEs = `Ventaja decisiva en ${bestEdgeA.label.toLowerCase()} (+${bestEdgeA.delta} pts de sinergia) con ${winProbA.toFixed(0)}% de probabilidad estimada en duelo directo.`;
  } else if (overallWinner === 'B') {
    headlineEs = `${evalB.label} parte como favorito (+${Math.abs(deltaNetRtg).toFixed(1)} NetRtg)`;
    keyEdgeEs = `Superioridad marcada en ${bestEdgeB.label.toLowerCase()} (+${Math.abs(bestEdgeB.delta)} pts de sinergia) con ${winProbB.toFixed(0)}% de probabilidad estimada en duelo directo.`;
  }

  return {
    evalA,
    evalB,
    deltaOffRtg,
    deltaDefRtg,
    deltaNetRtg,
    deltaSynergyScore,
    deltaUsgPct,
    deltaSalary,
    deltaCapPct,
    winProbA,
    winProbB,
    overallWinner,
    axesWonA,
    axesWonB,
    axisComparisons,
    headlineEs,
    keyEdgeEs,
  };
}
