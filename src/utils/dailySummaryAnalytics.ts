import type {
  AnomalySignal,
  PlayerGameLog,
  PlayerSummary,
  StreakEntry,
  TeamSummary,
  WindowSize,
} from '../types/nba';
import { formatSigned, mean, round1, stdDev } from './numberFormatters';
import {
  evaluateVsLeague,
  type LeagueBenchmarks,
  type MetricBenchmark,
} from './humanize';

export type HomeDirectionFilter = 'balanced' | 'positive' | 'negative';
export type DeviationsReferenceMode = 'form' | 'vs_self' | 'vs_nba';

export type StreakCategoryFilterId =
  | 'all'
  | 'scoring'
  | 'rebounding'
  | 'playmaking'
  | 'shooting'
  | 'defense'
  | 'combos'
  | 'efficiency';

export type AbsoluteMetricKey =
  | 'pts'
  | 'reb'
  | 'ast'
  | 'fg3m'
  | 'stocks'
  | 'pra'
  | 'min'
  | 'gmSc'
  | 'tsPct'
  | 'efgPct'
  | 'fg3Pct'
  | 'usgPct'
  | 'plusMinus'
  | 'astTo'
  | 'ptsPer36'
  | 'praPer36'
  | 'ptsPerShot'
  | 'oreb';

export type VsNbaMetricKey =
  | 'composite'
  | 'pts'
  | 'reb'
  | 'ast'
  | 'fg3m'
  | 'fga'
  | 'fgPct'
  | 'min'
  | 'steals'
  | 'blocks'
  | 'turnovers'
  | 'stocks'
  | 'pra'
  | 'tsPct'
  | 'efgPct'
  | 'usgPct'
  | 'gmSc'
  | 'plusMinus';

export interface AbsoluteMetricMeta {
  key: AbsoluteMetricKey;
  shortLabel: string;
  label: string;
  unit: string;
  decimals: number;
  signed?: boolean;
  isAdvanced?: boolean;
  helpKey: string;
  experienceMetricKey: string;
  bottomGuardLabel: string;
}

export interface VsNbaMetricMeta {
  key: VsNbaMetricKey;
  shortLabel: string;
  label: string;
  unit: string;
  decimals: number;
  signed?: boolean;
  isAdvanced?: boolean;
  helpKey: string;
  experienceMetricKey: string;
}

export const STREAK_CATEGORY_FILTERS: Array<{
  id: StreakCategoryFilterId;
  label: string;
}> = [
  { id: 'all', label: 'Todas' },
  { id: 'scoring', label: 'Anotación' },
  { id: 'rebounding', label: 'Rebote' },
  { id: 'playmaking', label: 'Asistencias' },
  { id: 'shooting', label: 'Triples y Tiro' },
  { id: 'defense', label: 'Defensa' },
  { id: 'combos', label: 'Combos / Hitos' },
  { id: 'efficiency', label: 'Eficiencia / Rol' },
];

export const ABSOLUTE_METRIC_OPTIONS: AbsoluteMetricMeta[] = [
  // Basic / Core metrics
  {
    key: 'pts',
    shortLabel: 'PTS',
    label: 'Puntos',
    unit: ' PTS',
    decimals: 1,
    helpKey: 'points',
    experienceMetricKey: 'pts',
    bottomGuardLabel: 'Rotación con minutos',
  },
  {
    key: 'reb',
    shortLabel: 'REB',
    label: 'Rebotes',
    unit: ' REB',
    decimals: 1,
    helpKey: 'rebounds',
    experienceMetricKey: 'reb',
    bottomGuardLabel: 'Aleros/Pívots o ≥4.5 REB base',
  },
  {
    key: 'ast',
    shortLabel: 'AST',
    label: 'Asistencias',
    unit: ' AST',
    decimals: 1,
    helpKey: 'assists',
    experienceMetricKey: 'ast',
    bottomGuardLabel: 'Bases/Exteriores o ≥3.0 AST base',
  },
  {
    key: 'fg3m',
    shortLabel: '3PM',
    label: 'Triples',
    unit: ' 3PM',
    decimals: 1,
    helpKey: 'fg3m',
    experienceMetricKey: 'fg3m',
    bottomGuardLabel: 'Tiradores con ≥3.0 3PA/PJ',
  },
  {
    key: 'stocks',
    shortLabel: 'STK',
    label: 'Robos + Tap.',
    unit: ' STK',
    decimals: 1,
    helpKey: 'stocks',
    experienceMetricKey: 'stocks',
    bottomGuardLabel: 'Rotación con minutos',
  },
  {
    key: 'pra',
    shortLabel: 'PRA',
    label: 'PTS+REB+AST',
    unit: ' PRA',
    decimals: 1,
    helpKey: 'pra',
    experienceMetricKey: 'pra',
    bottomGuardLabel: 'Rotación con minutos',
  },
  {
    key: 'min',
    shortLabel: 'MIN',
    label: 'Minutos',
    unit: ' MIN',
    decimals: 1,
    helpKey: 'minutes',
    experienceMetricKey: 'min',
    bottomGuardLabel: 'Titulares habituales (≥24 MIN base)',
  },
  // Advanced metrics (expanded)
  {
    key: 'gmSc',
    shortLabel: 'GmSc',
    label: 'Game Score',
    unit: ' GmSc',
    decimals: 1,
    isAdvanced: true,
    helpKey: 'gameScore',
    experienceMetricKey: 'gmSc',
    bottomGuardLabel: 'Rotación con minutos',
  },
  {
    key: 'tsPct',
    shortLabel: 'TS%',
    label: 'Acierto Real (TS%)',
    unit: '%',
    decimals: 1,
    isAdvanced: true,
    helpKey: 'tsPct',
    experienceMetricKey: 'tsPct',
    bottomGuardLabel: 'Volumen ≥6 TCI/PJ',
  },
  {
    key: 'efgPct',
    shortLabel: 'eFG%',
    label: 'Tiro Efectivo (eFG%)',
    unit: '%',
    decimals: 1,
    isAdvanced: true,
    helpKey: 'efgPct',
    experienceMetricKey: 'efgPct',
    bottomGuardLabel: 'Volumen ≥6 TCI/PJ',
  },
  {
    key: 'fg3Pct',
    shortLabel: '3P%',
    label: 'Acierto Triple (3P%)',
    unit: '%',
    decimals: 1,
    isAdvanced: true,
    helpKey: 'fg3Pct',
    experienceMetricKey: 'fg3Pct',
    bottomGuardLabel: 'Tiradores ≥3.5 3PA/PJ',
  },
  {
    key: 'usgPct',
    shortLabel: 'USG%',
    label: 'Uso Ofensivo (USG%)',
    unit: '%',
    decimals: 1,
    isAdvanced: true,
    helpKey: 'usgEst',
    experienceMetricKey: 'usgPct',
    bottomGuardLabel: 'Rotación con minutos',
  },
  {
    key: 'plusMinus',
    shortLabel: '+/-',
    label: 'Más/Menos (+/-)',
    unit: '',
    decimals: 1,
    signed: true,
    isAdvanced: true,
    helpKey: 'plusMinus',
    experienceMetricKey: 'plusMinus',
    bottomGuardLabel: 'Rotación con minutos',
  },
  {
    key: 'astTo',
    shortLabel: 'AST/PER',
    label: 'Ratio AST/Pérdidas',
    unit: 'x',
    decimals: 2,
    isAdvanced: true,
    helpKey: 'astTo',
    experienceMetricKey: 'astTo',
    bottomGuardLabel: 'Generadores ≥3.0 AST o Bases',
  },
  {
    key: 'ptsPer36',
    shortLabel: 'PTS/36',
    label: 'Puntos por 36 min',
    unit: '',
    decimals: 1,
    isAdvanced: true,
    helpKey: 'ptsPer36',
    experienceMetricKey: 'ptsPer36',
    bottomGuardLabel: 'Rotación con minutos',
  },
  {
    key: 'praPer36',
    shortLabel: 'PRA/36',
    label: 'PRA por 36 min',
    unit: '',
    decimals: 1,
    isAdvanced: true,
    helpKey: 'praPer36',
    experienceMetricKey: 'praPer36',
    bottomGuardLabel: 'Rotación con minutos',
  },
  {
    key: 'ptsPerShot',
    shortLabel: 'PTS/TCI',
    label: 'Rentabilidad por tiro',
    unit: '',
    decimals: 2,
    isAdvanced: true,
    helpKey: 'ptsPerShot',
    experienceMetricKey: 'ptsPerShot',
    bottomGuardLabel: 'Volumen ≥6 TCI/PJ',
  },
  {
    key: 'oreb',
    shortLabel: 'OR',
    label: 'Rebotes Ofensivos',
    unit: ' OR',
    decimals: 1,
    isAdvanced: true,
    helpKey: 'oreb',
    experienceMetricKey: 'oreb',
    bottomGuardLabel: 'Interiores (F/C) o ≥1.5 OR base',
  },
];

export const VS_NBA_METRIC_OPTIONS: VsNbaMetricMeta[] = [
  {
    key: 'composite',
    shortLabel: 'Global NBA',
    label: 'Índice Global vs NBA',
    unit: 'σ',
    decimals: 2,
    helpKey: 'vsNbaComposite',
    experienceMetricKey: 'pts',
  },
  {
    key: 'pts',
    shortLabel: 'PTS',
    label: 'Puntos',
    unit: ' PTS',
    decimals: 1,
    helpKey: 'points',
    experienceMetricKey: 'pts',
  },
  {
    key: 'reb',
    shortLabel: 'REB',
    label: 'Rebotes',
    unit: ' REB',
    decimals: 1,
    helpKey: 'rebounds',
    experienceMetricKey: 'reb',
  },
  {
    key: 'ast',
    shortLabel: 'AST',
    label: 'Asistencias',
    unit: ' AST',
    decimals: 1,
    helpKey: 'assists',
    experienceMetricKey: 'ast',
  },
  {
    key: 'fg3m',
    shortLabel: 'Triples',
    label: 'Triples anotados',
    unit: ' 3PM',
    decimals: 1,
    helpKey: 'fg3m',
    experienceMetricKey: 'fg3m',
  },
  {
    key: 'fga',
    shortLabel: 'Tiros',
    label: 'Tiros intentados (TCI)',
    unit: ' TCI',
    decimals: 1,
    helpKey: 'fga',
    experienceMetricKey: 'fga',
  },
  {
    key: 'fgPct',
    shortLabel: 'TC%',
    label: 'Acierto de campo (TC%)',
    unit: '%',
    decimals: 1,
    helpKey: 'fgPct',
    experienceMetricKey: 'fgPct',
  },
  {
    key: 'min',
    shortLabel: 'Minutos',
    label: 'Minutos',
    unit: ' MIN',
    decimals: 1,
    helpKey: 'minutes',
    experienceMetricKey: 'minutes',
  },
  {
    key: 'steals',
    shortLabel: 'Robos',
    label: 'Robos de balón',
    unit: ' ROB',
    decimals: 1,
    helpKey: 'steals',
    experienceMetricKey: 'steals',
  },
  {
    key: 'blocks',
    shortLabel: 'Tapones',
    label: 'Tapones',
    unit: ' TAP',
    decimals: 1,
    helpKey: 'blocks',
    experienceMetricKey: 'blocks',
  },
  {
    key: 'turnovers',
    shortLabel: 'Pérdidas',
    label: 'Pérdidas de balón',
    unit: ' PER',
    decimals: 1,
    helpKey: 'turnovers',
    experienceMetricKey: 'turnovers',
  },
  {
    key: 'stocks',
    shortLabel: 'STK',
    label: 'Stocks',
    unit: ' STK',
    decimals: 1,
    helpKey: 'stocks',
    experienceMetricKey: 'stocks',
  },
  {
    key: 'pra',
    shortLabel: 'PRA',
    label: 'PRA',
    unit: ' PRA',
    decimals: 1,
    helpKey: 'pra',
    experienceMetricKey: 'pra',
  },
  {
    key: 'tsPct',
    shortLabel: 'TS%',
    label: 'Acierto Real',
    unit: '%',
    decimals: 1,
    isAdvanced: true,
    helpKey: 'tsPct',
    experienceMetricKey: 'tsPct',
  },
  {
    key: 'efgPct',
    shortLabel: 'eFG%',
    label: 'Tiro Efectivo',
    unit: '%',
    decimals: 1,
    isAdvanced: true,
    helpKey: 'efgPct',
    experienceMetricKey: 'efgPct',
  },
  {
    key: 'usgPct',
    shortLabel: 'USG%',
    label: 'Uso Ofensivo',
    unit: '%',
    decimals: 1,
    isAdvanced: true,
    helpKey: 'usgEst',
    experienceMetricKey: 'usgPct',
  },
  {
    key: 'gmSc',
    shortLabel: 'GmSc',
    label: 'Game Score',
    unit: ' GmSc',
    decimals: 1,
    isAdvanced: true,
    helpKey: 'gameScore',
    experienceMetricKey: 'gmSc',
  },
  {
    key: 'plusMinus',
    shortLabel: '+/-',
    label: 'Más/Menos',
    unit: '',
    decimals: 1,
    signed: true,
    isAdvanced: true,
    helpKey: 'plusMinus',
    experienceMetricKey: 'plusMinus',
  },
];

export interface AbsoluteWindowExtremeRow {
  playerId: string;
  playerName: string;
  teamAbbr: string;
  position: string;
  headshotUrl?: string;
  metricKey: AbsoluteMetricKey;
  windowAvg: number;
  seasonAvg: number;
  absDeltaVsSelf: number;
  pctDeltaVsSelf: number;
  windowMinutes: number;
  sampleGames: number;
  sparkValues: number[];
  recentLineSummary: string;
  benchmark: MetricBenchmark;
  showValueLabel: string;
  nbaPct: number;
  direction: 'positive' | 'negative';
}

export type StabilityContextTone = 'standard' | 'surge' | 'slump';

export interface VsNbaPerformanceRow {
  playerId: string;
  playerName: string;
  teamAbbr: string;
  position: string;
  headshotUrl?: string;
  metricKey: VsNbaMetricKey;
  windowAvg: number;
  seasonAvg: number;
  absDeltaVsSelf: number;
  nbaMean: number;
  absDiffVsNba: number;
  zVsNba: number;
  nbaPct: number;
  tierLabel: 'Élite NBA' | 'Destacado' | 'En media NBA' | 'Bajo media';
  benchmark: MetricBenchmark;
  showValueLabel: string;
  statLineSummary: string;
  windowMinutes: number;
  sampleGames: number;
  sparkValues: number[];
  stabilityLabel: 'Estándar habitual' | 'Pico reciente' | 'Bache reciente';
  stabilityTone: StabilityContextTone;
  direction: 'positive' | 'negative';
}

export function selectBalancedRows<T>(
  posItems: T[],
  negItems: T[],
  direction: HomeDirectionFilter,
  totalLimit: number,
  getKey: (item: T) => string
): T[] {
  if (direction === 'positive') return posItems.slice(0, totalLimit);
  if (direction === 'negative') return negItems.slice(0, totalLimit);

  const halfPos = Math.ceil(totalLimit / 2);
  const halfNeg = Math.floor(totalLimit / 2);

  const picked: T[] = [];
  const seen = new Set<string>();

  const takeFrom = (arr: T[], maxToAdd: number) => {
    let added = 0;
    for (const item of arr) {
      if (added >= maxToAdd || picked.length >= totalLimit) break;
      const k = getKey(item);
      if (seen.has(k)) continue;
      seen.add(k);
      picked.push(item);
      added++;
    }
  };

  takeFrom(posItems, halfPos);
  takeFrom(negItems, halfNeg);

  if (picked.length < totalLimit) {
    takeFrom(posItems, totalLimit - picked.length);
  }
  if (picked.length < totalLimit) {
    takeFrom(negItems, totalLimit - picked.length);
  }

  return picked;
}

const STREAK_ENTRY_PRESTIGE_WEIGHT: Record<string, number> = {
  tripleDouble: 4.5,
  doubleDouble: 2.1,
  points: 1.25,
  assists: 1.15,
  fg3m: 1.15,
  gameScore: 1.05,
  tsPct: 1.05,
  efgPct: 1.0,
  rebounds: 0.95,
  pra: 0.9,
  ptsReb: 0.86,
  ptsAst: 0.86,
  stocks: 0.8,
  dreb: 0.72,
  oreb: 0.75,
  steals: 0.7,
  blocks: 0.7,
  fgm: 0.78,
  fga: 0.72,
  fg2m: 0.75,
  fg2a: 0.7,
  tsa: 0.7,
};

export function computeStreakEntryPrestigeScore(st: StreakEntry): number {
  const metricId = String(st.ruleMetricId || '');
  const mult = STREAK_ENTRY_PRESTIGE_WEIGHT[metricId] ?? 0.85;
  return st.count * mult;
}

export function classifyStreakCategory(st: StreakEntry): StreakCategoryFilterId {
  const m = String(st.ruleMetricId || st.id || '').toLowerCase();
  const lbl = String(st.metricLabel || '').toLowerCase();

  if (
    m.includes('double') ||
    m.includes('dd2') ||
    m.includes('td3') ||
    m.includes('pra') ||
    m.includes('ptsreb') ||
    m.includes('ptsast') ||
    m.includes('rebast') ||
    lbl.includes('doble') ||
    lbl.includes('pts+reb') ||
    lbl.includes('pts+ast') ||
    lbl.includes('reb+ast')
  ) {
    return 'combos';
  }
  if (
    m.includes('reb') ||
    m.includes('oreb') ||
    m.includes('dreb') ||
    lbl.includes('rebot')
  ) {
    return 'rebounding';
  }
  if (
    (m.includes('ast') && !m.includes('astto') && !m.includes('astratio')) ||
    lbl === 'asistencias'
  ) {
    return 'playmaking';
  }
  if (
    m.includes('stl') ||
    m.includes('blk') ||
    m.includes('steal') ||
    m.includes('block') ||
    m.includes('stock') ||
    lbl.includes('robo') ||
    lbl.includes('tap') ||
    lbl.includes('stock')
  ) {
    return 'defense';
  }
  if (
    m.includes('3p') ||
    m.includes('fg3') ||
    m.includes('fgpct') ||
    m.includes('fg2pct') ||
    m.includes('ftpct') ||
    m.includes('efg') ||
    m.includes('threerate') ||
    m.includes('cold_3') ||
    m.includes('cold_fg') ||
    m.includes('cold_ft') ||
    lbl.includes('triple') ||
    lbl.includes('tiro de campo') ||
    lbl.includes('tiros libres') ||
    lbl.includes('tiro efectivo')
  ) {
    return 'shooting';
  }
  if (
    m.includes('points') ||
    m.includes('pts') ||
    m.includes('fgm') ||
    m.includes('fga') ||
    m.includes('fg2') ||
    m.includes('tsa') ||
    m.includes('ftm') ||
    m.includes('fta') ||
    lbl.includes('punto') ||
    lbl.includes('anotad')
  ) {
    return 'scoring';
  }
  return 'efficiency';
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function computeWeightedTsPct(games: PlayerGameLog[]): number {
  if (games.length === 0) return 0;
  let pts = 0;
  let fga = 0;
  let fta = 0;
  for (const g of games) {
    pts += Number(g.points) || 0;
    fga += Number(g.fga) || 0;
    fta += Number(g.fta) || 0;
  }
  const denom = 2 * (fga + 0.44 * fta);
  if (denom > 0) return round1((pts / denom) * 100);
  return round1(mean(games.map((g) => g.tsPct)));
}

function computeWeightedEfgPct(games: PlayerGameLog[]): number {
  if (games.length === 0) return 0;
  let fgm = 0;
  let fg3m = 0;
  let fga = 0;
  for (const g of games) {
    fgm += Number(g.fgm) || 0;
    fg3m += Number(g.fg3m) || 0;
    fga += Number(g.fga) || 0;
  }
  if (fga > 0) return round1(((fgm + 0.5 * fg3m) / fga) * 100);
  return round1(mean(games.map((g) => g.efgPct)));
}

function computeWeightedFg3Pct(games: PlayerGameLog[]): number {
  if (games.length === 0) return 0;
  let fg3m = 0;
  let fg3a = 0;
  for (const g of games) {
    fg3m += Number(g.fg3m) || 0;
    fg3a += Number(g.fg3a) || 0;
  }
  if (fg3a > 0) return round1((fg3m / fg3a) * 100);
  return round1(mean(games.map((g) => g.fg3Pct)));
}

function computeWeightedAstTo(games: PlayerGameLog[]): number {
  if (games.length === 0) return 0;
  let ast = 0;
  let tov = 0;
  for (const g of games) {
    ast += Number(g.assists) || 0;
    tov += Number(g.turnovers) || 0;
  }
  if (tov === 0) return round2(ast);
  return round2(ast / tov);
}

function computeWeightedPer36(
  games: PlayerGameLog[],
  getter: (g: PlayerGameLog) => number
): number {
  if (games.length === 0) return 0;
  let totalVal = 0;
  let totalMin = 0;
  for (const g of games) {
    totalVal += getter(g);
    totalMin += Number(g.minutes) || 0;
  }
  if (totalMin <= 0) return 0;
  return round1((totalVal / totalMin) * 36);
}

function computeWeightedPtsPerShot(games: PlayerGameLog[]): number {
  if (games.length === 0) return 0;
  let pts = 0;
  let fga = 0;
  for (const g of games) {
    pts += Number(g.points) || 0;
    fga += Number(g.fga) || 0;
  }
  if (fga <= 0) return 0;
  return round2(pts / fga);
}

function getGameMetricValue(
  g: PlayerGameLog,
  key: AbsoluteMetricKey | VsNbaMetricKey
): number {
  switch (key) {
    case 'pts':
      return g.points;
    case 'reb':
      return g.rebounds;
    case 'oreb':
      return g.oreb;
    case 'ast':
      return g.assists;
    case 'fg3m':
      return g.fg3m;
    case 'fg3Pct':
      return g.fg3Pct;
    case 'fga':
      return g.fga;
    case 'fgPct':
      return g.fgPct;
    case 'steals':
      return g.steals;
    case 'blocks':
      return g.blocks;
    case 'turnovers':
      return g.turnovers;
    case 'stocks':
      return g.stocks;
    case 'pra':
      return g.pra;
    case 'gmSc':
      return g.gameScore;
    case 'tsPct':
      return g.tsPct;
    case 'efgPct':
      return g.efgPct;
    case 'usgPct':
      return g.usgEst;
    case 'plusMinus':
      return g.plusMinus;
    case 'astTo':
      return g.turnovers > 0 ? round2(g.assists / g.turnovers) : g.assists;
    case 'ptsPer36':
      return g.minutes > 0 ? round1((g.points / g.minutes) * 36) : 0;
    case 'praPer36':
      return g.minutes > 0 ? round1((g.pra / g.minutes) * 36) : 0;
    case 'ptsPerShot':
      return g.fga > 0 ? round2(g.points / g.fga) : 0;
    case 'min':
      return g.minutes;
    case 'composite':
    default:
      return g.gameScore;
  }
}

function computeWeightedFgPct(games: PlayerGameLog[]): number {
  if (games.length === 0) return 0;
  let fgm = 0;
  let fga = 0;
  for (const g of games) {
    fgm += Number(g.fgm) || 0;
    fga += Number(g.fga) || 0;
  }
  if (fga > 0) return round1((fgm / fga) * 100);
  return round1(mean(games.map((g) => g.fgPct)));
}

function computeSliceMetricAvg(
  games: PlayerGameLog[],
  key: AbsoluteMetricKey | Exclude<VsNbaMetricKey, 'composite'>
): number {
  if (games.length === 0) return 0;
  switch (key) {
    case 'fgPct':
      return computeWeightedFgPct(games);
    case 'tsPct':
      return computeWeightedTsPct(games);
    case 'efgPct':
      return computeWeightedEfgPct(games);
    case 'fg3Pct':
      return computeWeightedFg3Pct(games);
    case 'astTo':
      return computeWeightedAstTo(games);
    case 'ptsPer36':
      return computeWeightedPer36(games, (g) => Number(g.points) || 0);
    case 'praPer36':
      return computeWeightedPer36(games, (g) => Number(g.pra) || 0);
    case 'ptsPerShot':
      return computeWeightedPtsPerShot(games);
    default:
      return round1(mean(games.map((g) => getGameMetricValue(g, key))));
  }
}

function getDynamicDerivedBenchmark(
  players: PlayerSummary[],
  key: 'plusMinus' | 'astTo' | 'ptsPer36' | 'praPer36' | 'ptsPerShot'
): { benchmark: MetricBenchmark; suffix: string } {
  const pool = players.filter(
    (p) => p.games.length >= 2 && mean(p.games.map((g) => g.minutes)) >= 15
  );

  if (key === 'plusMinus') {
    const vals = pool.map((p) => mean(p.games.map((g) => g.plusMinus)));
    const sd = vals.length >= 5 ? Math.max(2.2, round1(stdDev(vals))) : 3.8;
    return {
      benchmark: { mean: 0, sd, decimals: 1, suffix: '' },
      suffix: '',
    };
  }
  if (key === 'astTo') {
    const vals = pool
      .filter((p) => mean(p.games.map((g) => g.assists)) >= 2.0)
      .map((p) => computeWeightedAstTo(p.games));
    const avg = vals.length >= 5 ? round2(mean(vals)) : 2.1;
    const sd = vals.length >= 5 ? Math.max(0.45, round2(stdDev(vals))) : 0.85;
    return {
      benchmark: { mean: avg, sd, decimals: 2, suffix: 'x' },
      suffix: 'x',
    };
  }
  if (key === 'ptsPer36') {
    const vals = pool.map((p) => computeWeightedPer36(p.games, (g) => g.points));
    const avg = vals.length >= 5 ? round1(mean(vals)) : 18.2;
    const sd = vals.length >= 5 ? Math.max(3.0, round1(stdDev(vals))) : 5.4;
    return {
      benchmark: { mean: avg, sd, decimals: 1, suffix: ' PTS/36' },
      suffix: ' PTS/36',
    };
  }
  if (key === 'praPer36') {
    const vals = pool.map((p) => computeWeightedPer36(p.games, (g) => g.pra));
    const avg = vals.length >= 5 ? round1(mean(vals)) : 29.4;
    const sd = vals.length >= 5 ? Math.max(4.5, round1(stdDev(vals))) : 8.2;
    return {
      benchmark: { mean: avg, sd, decimals: 1, suffix: ' PRA/36' },
      suffix: ' PRA/36',
    };
  }
  // ptsPerShot
  const vals = pool
    .filter((p) => mean(p.games.map((g) => g.fga)) >= 5)
    .map((p) => computeWeightedPtsPerShot(p.games));
  const avg = vals.length >= 5 ? round2(mean(vals)) : 1.24;
  const sd = vals.length >= 5 ? Math.max(0.12, round2(stdDev(vals))) : 0.18;
  return {
    benchmark: { mean: avg, sd, decimals: 2, suffix: ' PTS/TCI' },
    suffix: ' PTS/TCI',
  };
}

function getPlayerMetricBenchmark(
  key: AbsoluteMetricKey | Exclude<VsNbaMetricKey, 'composite'>,
  benchmarks: LeagueBenchmarks,
  allPlayers: PlayerSummary[]
): { benchmark: MetricBenchmark; suffix: string } {
  switch (key) {
    case 'reb':
      return { benchmark: { ...benchmarks.player.reb, suffix: ' REB' }, suffix: ' REB' };
    case 'oreb':
      return { benchmark: { ...benchmarks.player.oreb, suffix: ' OR' }, suffix: ' OR' };
    case 'ast':
      return { benchmark: { ...benchmarks.player.ast, suffix: ' AST' }, suffix: ' AST' };
    case 'fg3m':
      return { benchmark: { ...benchmarks.player.fg3m, suffix: ' 3PM' }, suffix: ' 3PM' };
    case 'fg3Pct':
      return { benchmark: { ...benchmarks.player.fg3Pct, suffix: '% 3P' }, suffix: '% 3P' };
    case 'stocks':
      return { benchmark: { ...benchmarks.player.stocks, suffix: ' STK' }, suffix: ' STK' };
    case 'pra':
      return { benchmark: { ...benchmarks.player.pra, suffix: ' PRA' }, suffix: ' PRA' };
    case 'gmSc':
      return { benchmark: { ...benchmarks.player.gmSc, suffix: ' GmSc' }, suffix: ' GmSc' };
    case 'tsPct':
      return { benchmark: { ...benchmarks.player.tsPct, suffix: '% TS' }, suffix: '% TS' };
    case 'efgPct':
      return { benchmark: { ...benchmarks.player.efgPct, suffix: '% eFG' }, suffix: '% eFG' };
    case 'usgPct':
      return { benchmark: { ...benchmarks.player.usgPct, suffix: '% USG' }, suffix: '% USG' };
    case 'min':
      return { benchmark: { ...benchmarks.player.min, suffix: ' MIN' }, suffix: ' MIN' };
    case 'fga':
      return { benchmark: { ...benchmarks.player.fga, suffix: ' TCI' }, suffix: ' TCI' };
    case 'fgPct':
      return { benchmark: { ...benchmarks.player.fgPct, suffix: '% TC' }, suffix: '% TC' };
    case 'steals':
      return { benchmark: { ...benchmarks.player.steals, suffix: ' ROB' }, suffix: ' ROB' };
    case 'blocks':
      return { benchmark: { ...benchmarks.player.blocks, suffix: ' TAP' }, suffix: ' TAP' };
    case 'turnovers':
      return { benchmark: { ...benchmarks.player.turnovers, suffix: ' PER' }, suffix: ' PER' };
    case 'plusMinus':
    case 'astTo':
    case 'ptsPer36':
    case 'praPer36':
    case 'ptsPerShot':
      return getDynamicDerivedBenchmark(allPlayers, key);
    case 'pts':
    default:
      return { benchmark: { ...benchmarks.player.pts, suffix: ' PTS' }, suffix: ' PTS' };
  }
}

export function computeAbsoluteWindowExtremes(
  players: PlayerSummary[],
  metricKey: AbsoluteMetricKey,
  windowSize: WindowSize,
  minMinutes: number,
  benchmarks: LeagueBenchmarks,
  allPlayersForBenchmarks?: PlayerSummary[]
): {
  topLeaders: AbsoluteWindowExtremeRow[];
  bottomFloors: AbsoluteWindowExtremeRow[];
} {
  const minSample = Math.min(2, windowSize);
  const effectiveRotationMin = Math.max(20, minMinutes);
  const meta =
    ABSOLUTE_METRIC_OPTIONS.find((m) => m.key === metricKey) ||
    ABSOLUTE_METRIC_OPTIONS[0];
  const { benchmark, suffix } = getPlayerMetricBenchmark(
    metricKey,
    benchmarks,
    allPlayersForBenchmarks || players
  );

  const topPool: AbsoluteWindowExtremeRow[] = [];
  const bottomPool: AbsoluteWindowExtremeRow[] = [];

  for (const p of players) {
    if (!p.games || p.games.length < minSample) continue;
    const slice = p.games.slice(0, Math.min(windowSize, p.games.length));
    const windowMin = mean(slice.map((g) => g.minutes));
    const seasonMin = mean(p.games.map((g) => g.minutes));

    if (windowMin < 14) continue;

    const sliceFga = slice.reduce((acc, g) => acc + (g.fga || 0), 0);
    const sliceFg3a = slice.reduce((acc, g) => acc + (g.fg3a || 0), 0);
    const sliceAst = slice.reduce((acc, g) => acc + (g.assists || 0), 0);

    // Shooting/efficiency volume guards apply to BOTH leaders and floors so 1-for-1 games never distort
    if (
      (metricKey === 'tsPct' || metricKey === 'efgPct' || metricKey === 'ptsPerShot') &&
      sliceFga < slice.length * 6
    ) {
      continue;
    }
    if (metricKey === 'fg3Pct' && sliceFg3a < slice.length * 3.5) {
      continue;
    }
    if (metricKey === 'astTo' && sliceAst < slice.length * 2.5) {
      continue;
    }
    if (
      (metricKey === 'ptsPer36' || metricKey === 'praPer36' || metricKey === 'usgPct') &&
      windowMin < 18
    ) {
      continue;
    }

    const windowAvg = computeSliceMetricAvg(slice, metricKey);
    const seasonAvg = computeSliceMetricAvg(p.games, metricKey);
    const absDeltaVsSelf =
      meta.decimals === 2
        ? round2(windowAvg - seasonAvg)
        : round1(windowAvg - seasonAvg);
    const pctDeltaVsSelf =
      Math.abs(seasonAvg) > 0.1
        ? Math.round(((windowAvg - seasonAvg) / Math.abs(seasonAvg)) * 100)
        : 0;

    const sparkSlice = p.games
      .slice(0, Math.min(Math.max(windowSize, 6), p.games.length))
      .reverse();
    const sparkValues = sparkSlice.map((g) => getGameMetricValue(g, metricKey));

    const winPts = round1(mean(slice.map((g) => g.points)));
    const winReb = round1(mean(slice.map((g) => g.rebounds)));
    const winAst = round1(mean(slice.map((g) => g.assists)));
    const recentLineSummary = `${winPts.toFixed(1)} PTS · ${winReb.toFixed(1)} REB · ${winAst.toFixed(1)} AST`;

    const evalNba = evaluateVsLeague(windowAvg, benchmark);
    const showValueLabel = meta.signed
      ? `${formatSigned(windowAvg, meta.decimals)}${suffix}`
      : `${windowAvg.toFixed(meta.decimals)}${suffix}`;

    const baseRow = {
      playerId: p.id,
      playerName: p.name,
      teamAbbr: p.teamAbbr,
      position: p.position || '',
      headshotUrl: p.headshotUrl,
      metricKey,
      windowAvg,
      seasonAvg,
      absDeltaVsSelf,
      pctDeltaVsSelf,
      windowMinutes: round1(windowMin),
      sampleGames: slice.length,
      sparkValues,
      recentLineSummary,
      benchmark,
      showValueLabel,
      nbaPct: evalNba.pct,
    };

    topPool.push({ ...baseRow, direction: 'positive' });

    const isRotationPlayer =
      Math.max(seasonMin, windowMin) >= effectiveRotationMin &&
      (metricKey === 'min'
        ? seasonMin >= Math.max(24, effectiveRotationMin)
        : windowMin >= Math.max(16, effectiveRotationMin - 4));

    if (!isRotationPlayer) continue;

    let passesRoleGuard = true;
    const pos = String(p.position || '').toUpperCase();
    if (metricKey === 'fg3m') {
      passesRoleGuard = mean(p.games.map((g) => g.fg3a)) >= 3.0;
    } else if (metricKey === 'ast' || metricKey === 'astTo') {
      passesRoleGuard = mean(p.games.map((g) => g.assists)) >= 3.0 || pos.includes('G');
    } else if (metricKey === 'reb') {
      passesRoleGuard =
        mean(p.games.map((g) => g.rebounds)) >= 4.5 || pos.includes('C') || pos.includes('F');
    } else if (metricKey === 'oreb') {
      passesRoleGuard =
        mean(p.games.map((g) => g.oreb)) >= 1.5 || pos.includes('C') || pos.includes('F');
    }

    if (passesRoleGuard) {
      bottomPool.push({ ...baseRow, direction: 'negative' });
    }
  }

  topPool.sort((a, b) => b.windowAvg - a.windowAvg || b.windowMinutes - a.windowMinutes);
  bottomPool.sort((a, b) => a.windowAvg - b.windowAvg || b.windowMinutes - a.windowMinutes);

  return {
    topLeaders: topPool,
    bottomFloors: bottomPool,
  };
}

function clampZ(z: number): number {
  return Math.max(-3.5, Math.min(4.5, z));
}

function computeCompositeZVsNba(
  games: PlayerGameLog[],
  benchmarks: LeagueBenchmarks
): number {
  const pts = mean(games.map((g) => g.points));
  const reb = mean(games.map((g) => g.rebounds));
  const ast = mean(games.map((g) => g.assists));
  const fg3m = mean(games.map((g) => g.fg3m));
  const stocks = mean(games.map((g) => g.stocks));
  const tsPct = computeWeightedTsPct(games);

  const zPts = clampZ(evaluateVsLeague(pts, benchmarks.player.pts).z);
  const zReb = clampZ(evaluateVsLeague(reb, benchmarks.player.reb).z);
  const zAst = clampZ(evaluateVsLeague(ast, benchmarks.player.ast).z);
  const z3m = clampZ(evaluateVsLeague(fg3m, benchmarks.player.fg3m).z);
  const zStk = clampZ(evaluateVsLeague(stocks, benchmarks.player.stocks).z);
  const zTs = clampZ(evaluateVsLeague(tsPct, benchmarks.player.tsPct).z);

  return (
    zPts * 0.28 +
    zReb * 0.16 +
    zAst * 0.18 +
    z3m * 0.1 +
    zStk * 0.12 +
    zTs * 0.16
  );
}

const COMPOSITE_BENCHMARK: MetricBenchmark = {
  mean: 0,
  sd: 0.72,
  decimals: 2,
  suffix: 'σ',
};

export function computeVsNbaPerformances(
  players: PlayerSummary[],
  metricKey: VsNbaMetricKey,
  windowSize: WindowSize,
  minMinutes: number,
  benchmarks: LeagueBenchmarks,
  allPlayersForBenchmarks?: PlayerSummary[]
): {
  positiveRows: VsNbaPerformanceRow[];
  negativeRows: VsNbaPerformanceRow[];
  topOverallPositive: VsNbaPerformanceRow | null;
} {
  const minSample = Math.min(2, windowSize);
  const minWindowMinutes = Math.max(18, minMinutes - 2);
  const minSeasonMinutes = Math.max(16, minMinutes - 4);

  const posPool: VsNbaPerformanceRow[] = [];
  const negPool: VsNbaPerformanceRow[] = [];

  for (const p of players) {
    if (!p.games || p.games.length < minSample) continue;
    const slice = p.games.slice(0, Math.min(windowSize, p.games.length));
    const windowMin = mean(slice.map((g) => g.minutes));
    const seasonMin = mean(p.games.map((g) => g.minutes));

    if (windowMin < minWindowMinutes || seasonMin < minSeasonMinutes) continue;

    const sliceFga = slice.reduce((acc, g) => acc + (g.fga || 0), 0);
    if (
      (metricKey === 'tsPct' || metricKey === 'efgPct' || metricKey === 'fgPct') &&
      sliceFga < slice.length * 5
    ) {
      continue;
    }

    const winPts = round1(mean(slice.map((g) => g.points)));
    const winReb = round1(mean(slice.map((g) => g.rebounds)));
    const winAst = round1(mean(slice.map((g) => g.assists)));
    const winTs = computeWeightedTsPct(slice);
    const statLineSummary = `${winPts.toFixed(1)} PTS · ${winReb.toFixed(1)} REB · ${winAst.toFixed(1)} AST · ${winTs.toFixed(0)}% TS`;

    const sparkSlice = p.games
      .slice(0, Math.min(Math.max(windowSize, 6), p.games.length))
      .reverse();

    let windowAvg: number;
    let seasonAvg: number;
    let nbaMean: number;
    let absDiffVsNba: number;
    let zVsNba: number;
    let seasonZVsNba: number;
    let benchmark: MetricBenchmark;
    let showValueLabel: string;
    let sparkValues: number[];

    if (metricKey === 'composite') {
      zVsNba = round2(computeCompositeZVsNba(slice, benchmarks));
      seasonZVsNba = round2(computeCompositeZVsNba(p.games, benchmarks));
      windowAvg = zVsNba;
      seasonAvg = seasonZVsNba;
      nbaMean = 0;
      absDiffVsNba = zVsNba;
      benchmark = COMPOSITE_BENCHMARK;
      showValueLabel = `${formatSigned(zVsNba, 2)}σ NBA`;
      sparkValues = sparkSlice.map((g) => g.gameScore);
    } else {
      const resolved = getPlayerMetricBenchmark(
        metricKey,
        benchmarks,
        allPlayersForBenchmarks || players
      );
      benchmark = resolved.benchmark;
      windowAvg = computeSliceMetricAvg(slice, metricKey);
      seasonAvg = computeSliceMetricAvg(p.games, metricKey);
      nbaMean = benchmark.mean;
      absDiffVsNba = round1(windowAvg - nbaMean);
      zVsNba = round2(evaluateVsLeague(windowAvg, benchmark).z);
      seasonZVsNba = round2(evaluateVsLeague(seasonAvg, benchmark).z);
      showValueLabel =
        metricKey === 'plusMinus'
          ? `${formatSigned(windowAvg, 1)} +/-`
          : `${windowAvg.toFixed(1)}${resolved.suffix}`;
      sparkValues = sparkSlice.map((g) => getGameMetricValue(g, metricKey));
    }

    const evalNba = evaluateVsLeague(windowAvg, benchmark);
    const selfZDelta = zVsNba - seasonZVsNba;
    let stabilityLabel: VsNbaPerformanceRow['stabilityLabel'] = 'Estándar habitual';
    let stabilityTone: StabilityContextTone = 'standard';
    if (selfZDelta >= 0.45) {
      stabilityLabel = 'Pico reciente';
      stabilityTone = 'surge';
    } else if (selfZDelta <= -0.45) {
      stabilityLabel = 'Bache reciente';
      stabilityTone = 'slump';
    }

    const row: VsNbaPerformanceRow = {
      playerId: p.id,
      playerName: p.name,
      teamAbbr: p.teamAbbr,
      position: p.position || '',
      headshotUrl: p.headshotUrl,
      metricKey,
      windowAvg,
      seasonAvg,
      absDeltaVsSelf: round2(windowAvg - seasonAvg),
      nbaMean,
      absDiffVsNba,
      zVsNba,
      nbaPct: evalNba.pct,
      tierLabel: evalNba.tierLabel,
      benchmark,
      showValueLabel,
      statLineSummary,
      windowMinutes: round1(windowMin),
      sampleGames: slice.length,
      sparkValues,
      stabilityLabel,
      stabilityTone,
      direction: zVsNba >= 0 ? 'positive' : 'negative',
    };

    if (zVsNba >= 0) {
      posPool.push(row);
    } else {
      negPool.push(row);
    }
  }

  posPool.sort((a, b) => b.zVsNba - a.zVsNba || b.windowAvg - a.windowAvg);
  negPool.sort((a, b) => a.zVsNba - b.zVsNba || a.windowAvg - b.windowAvg);

  return {
    positiveRows: posPool,
    negativeRows: negPool,
    topOverallPositive: posPool[0] || null,
  };
}

export function getSignalSparklineValues(
  sig: AnomalySignal,
  playersById: Map<string, PlayerSummary>,
  teamsById: Map<string, TeamSummary>,
  count = 10
): number[] | null {
  if (sig.entityType === 'player') {
    const p = playersById.get(sig.entityId);
    if (!p || p.games.length < 2) return null;
    const recent = p.games.slice(0, Math.min(count, p.games.length)).reverse();
    const mapped = recent.map((g) => {
      switch (sig.metricKey) {
        case 'pts':
        case 'points':
          return g.points;
        case 'reb':
        case 'rebounds':
          return g.rebounds;
        case 'oreb':
          return g.oreb;
        case 'dreb':
          return g.dreb;
        case 'ast':
        case 'assists':
          return g.assists;
        case 'stl':
        case 'steals':
          return g.steals;
        case 'blk':
        case 'blocks':
          return g.blocks;
        case 'stocks':
          return g.stocks;
        case 'fg3m':
          return g.fg3m;
        case 'fg3a':
          return g.fg3a;
        case 'fg3Pct':
          return g.fg3Pct;
        case 'fga':
          return g.fga;
        case 'fta':
          return g.fta;
        case 'fgPct':
          return g.fgPct;
        case 'tsPct':
          return g.tsPct;
        case 'efgPct':
          return g.efgPct;
        case 'min':
        case 'minutes':
          return g.minutes;
        case 'usgEst':
        case 'usgPct':
          return g.usgEst;
        case 'gmSc':
        case 'gameScore':
          return g.gameScore;
        case 'pra':
          return g.pra;
        case 'tov':
        case 'turnovers':
          return g.turnovers;
        case 'plusMinus':
          return g.plusMinus;
        default:
          return NaN;
      }
    });
    return mapped.every((v) => Number.isFinite(v)) ? mapped : null;
  }

  const t = teamsById.get(sig.entityId);
  if (!t || t.games.length < 2) return null;
  const recent = t.games.slice(0, Math.min(count, t.games.length)).reverse();
  const mapped = recent.map((g) => {
    switch (sig.metricKey) {
      case 'pointsFor':
      case 'avgPointsFor':
        return g.pointsFor;
      case 'pointsAgainst':
      case 'avgPointsAgainst':
        return g.pointsAgainst;
      case 'differential':
        return g.differential;
      case 'offRtg':
        return g.offRtg;
      case 'defRtg':
        return g.defRtg;
      case 'netRtg':
        return g.netRtg;
      case 'pace':
        return g.pace;
      case 'fgPct':
        return g.fga > 0 ? (g.fgm / g.fga) * 100 : 47;
      case 'efgPct':
        return g.efgPct;
      case 'tsPct':
        return g.tsPct;
      case 'orebPct':
        return g.orebPct;
      case 'tovPct':
        return g.tovPct;
      case 'reb':
        return g.reb;
      case 'oreb':
        return g.oreb;
      case 'ast':
        return g.ast;
      case 'tov':
        return g.tov;
      case 'stl':
        return g.stl;
      case 'blk':
        return g.blk;
      case 'fg3m':
        return g.fg3m;
      default:
        return NaN;
    }
  });
  return mapped.every((v) => Number.isFinite(v)) ? mapped : null;
}

export function getStreakSparklineValues(
  st: StreakEntry,
  playersById: Map<string, PlayerSummary>,
  count = 8
): number[] | null {
  if (st.entityType !== 'player') return null;
  const p = playersById.get(st.entityId);
  if (!p || p.games.length < 2) return null;
  const take = Math.min(Math.max(count, st.count), p.games.length, 12);
  const recent = p.games.slice(0, take).reverse();
  const m = String(st.ruleMetricId || st.id || '').toLowerCase();

  const mapped = recent.map((g) => {
    if (m.includes('pra')) return g.pra;
    if (m.includes('ptsreb')) return g.points + g.rebounds;
    if (m.includes('ptsast')) return g.points + g.assists;
    if (m.includes('rebast')) return g.rebounds + g.assists;
    if (m.includes('oreb')) return g.oreb;
    if (m.includes('dreb')) return g.dreb;
    if (m.includes('reb')) return g.rebounds;
    if (m.includes('ast')) return g.assists;
    if (m.includes('stock')) return g.stocks;
    if (m.includes('stl') || m.includes('steal')) return g.steals;
    if (m.includes('blk') || m.includes('block')) return g.blocks;
    if (m.includes('3pct') || m.includes('fg3pct')) return g.fg3Pct;
    if (m.includes('3pm') || m.includes('fg3m') || m.includes('cold_3pm')) return g.fg3m;
    if (m.includes('fg3a')) return g.fg3a;
    if (m.includes('ts')) return g.tsPct;
    if (m.includes('efg')) return g.efgPct;
    if (m.includes('fgpct') || m.includes('cold_fg')) return g.fgPct;
    if (m.includes('ftpct') || m.includes('cold_ft')) return g.ftPct;
    if (m.includes('gmsc') || m.includes('gamescore')) return g.gameScore;
    if (m.includes('usg')) return g.usgEst;
    if (m.includes('min')) return g.minutes;
    if (m.includes('tov') || m.includes('turnover') || m.includes('to_slump')) return g.turnovers;
    if (m.includes('foul')) return g.fouls;
    if (m.includes('plusminus') || m.includes('_pm')) return g.plusMinus;
    return g.points;
  });

  return mapped.every((v) => Number.isFinite(v)) ? mapped : null;
}

export type TeamVsNbaMetricKey =
  | 'composite'
  | 'pointsFor'
  | 'pointsAgainst'
  | 'differential'
  | 'fg3m'
  | 'fgPct'
  | 'reb'
  | 'oreb'
  | 'ast'
  | 'tov'
  | 'stl'
  | 'blk'
  | 'netRtg'
  | 'offRtg'
  | 'defRtg'
  | 'pace'
  | 'efgPct';

export interface TeamVsNbaMetricMeta {
  key: TeamVsNbaMetricKey;
  shortLabel: string;
  label: string;
  unit: string;
  decimals: number;
  signed?: boolean;
  lowerIsBetter?: boolean;
  helpKey: string;
  experienceMetricKey: string;
}

export const TEAM_VS_NBA_METRIC_OPTIONS: TeamVsNbaMetricMeta[] = [
  {
    key: 'composite',
    shortLabel: 'Global NBA',
    label: 'Índice Global vs NBA',
    unit: 'σ',
    decimals: 2,
    helpKey: 'vsNbaComposite',
    experienceMetricKey: 'differential',
  },
  {
    key: 'pointsFor',
    shortLabel: 'Puntos anotados',
    label: 'Puntos anotados',
    unit: ' PTS',
    decimals: 1,
    helpKey: 'pointsFor',
    experienceMetricKey: 'pointsFor',
  },
  {
    key: 'pointsAgainst',
    shortLabel: 'Puntos recibidos',
    label: 'Puntos recibidos',
    unit: ' PTS',
    decimals: 1,
    lowerIsBetter: true,
    helpKey: 'pointsAgainst',
    experienceMetricKey: 'pointsAgainst',
  },
  {
    key: 'differential',
    shortLabel: 'Margen (+/-)',
    label: 'Margen (+/-)',
    unit: ' PTS',
    decimals: 1,
    signed: true,
    helpKey: 'differential',
    experienceMetricKey: 'differential',
  },
  {
    key: 'fg3m',
    shortLabel: 'Triples',
    label: 'Triples anotados',
    unit: ' 3PM',
    decimals: 1,
    helpKey: 'fg3m',
    experienceMetricKey: 'fg3m',
  },
  {
    key: 'fgPct',
    shortLabel: 'Tiros (TC%)',
    label: 'Acierto de campo (TC%)',
    unit: '%',
    decimals: 1,
    helpKey: 'fgPct',
    experienceMetricKey: 'fgPct',
  },
  {
    key: 'reb',
    shortLabel: 'Rebotes',
    label: 'Rebotes totales',
    unit: ' REB',
    decimals: 1,
    helpKey: 'rebounds',
    experienceMetricKey: 'rebounds',
  },
  {
    key: 'oreb',
    shortLabel: 'Reb. Ofensivos',
    label: 'Rebotes ofensivos',
    unit: ' OR',
    decimals: 1,
    helpKey: 'oreb',
    experienceMetricKey: 'oreb',
  },
  {
    key: 'ast',
    shortLabel: 'Asistencias',
    label: 'Asistencias',
    unit: ' AST',
    decimals: 1,
    helpKey: 'assists',
    experienceMetricKey: 'assists',
  },
  {
    key: 'tov',
    shortLabel: 'Pérdidas',
    label: 'Pérdidas de balón',
    unit: ' PER',
    decimals: 1,
    lowerIsBetter: true,
    helpKey: 'turnovers',
    experienceMetricKey: 'turnovers',
  },
  {
    key: 'stl',
    shortLabel: 'Robos',
    label: 'Robos de balón',
    unit: ' ROB',
    decimals: 1,
    helpKey: 'steals',
    experienceMetricKey: 'steals',
  },
  {
    key: 'blk',
    shortLabel: 'Tapones',
    label: 'Tapones',
    unit: ' TAP',
    decimals: 1,
    helpKey: 'blocks',
    experienceMetricKey: 'blocks',
  },
  {
    key: 'netRtg',
    shortLabel: 'Net Rating',
    label: 'Net Rating',
    unit: '',
    decimals: 1,
    signed: true,
    helpKey: 'netRtg',
    experienceMetricKey: 'netRtg',
  },
  {
    key: 'offRtg',
    shortLabel: 'Ataque (OffRtg)',
    label: 'Ataque (OffRtg)',
    unit: '',
    decimals: 1,
    helpKey: 'offRtg',
    experienceMetricKey: 'offRtg',
  },
  {
    key: 'defRtg',
    shortLabel: 'Defensa (DefRtg)',
    label: 'Defensa (DefRtg)',
    unit: '',
    decimals: 1,
    lowerIsBetter: true,
    helpKey: 'defRtg',
    experienceMetricKey: 'defRtg',
  },
  {
    key: 'pace',
    shortLabel: 'Ritmo (Pace)',
    label: 'Ritmo (Pace)',
    unit: '',
    decimals: 1,
    helpKey: 'pace',
    experienceMetricKey: 'pace',
  },
  {
    key: 'efgPct',
    shortLabel: 'Tiro Efectivo (eFG%)',
    label: 'Tiro Efectivo (eFG%)',
    unit: '%',
    decimals: 1,
    helpKey: 'efgPct',
    experienceMetricKey: 'efgPct',
  },
];

export interface TeamVsNbaPerformanceRow {
  teamId: string;
  teamName: string;
  teamAbbr: string;
  conference: string;
  logoUrl?: string;
  recordLabel: string;
  recentRecordLabel: string;
  streakCode: string;
  metricKey: TeamVsNbaMetricKey;
  windowAvg: number;
  seasonAvg: number;
  absDeltaVsSelf: number;
  nbaMean: number;
  absDiffVsNba: number;
  zVsNba: number;
  nbaPct: number;
  tierLabel: 'Élite NBA' | 'Destacado' | 'En media NBA' | 'Bajo media';
  benchmark: MetricBenchmark;
  showValueLabel: string;
  statLineSummary: string;
  sampleGames: number;
  sparkValues: number[];
  stabilityLabel: 'Pico reciente' | 'Estándar habitual' | 'Bache reciente';
  stabilityTone: StabilityContextTone;
  direction: 'positive' | 'negative';
  lowerIsBetter: boolean;
}

function getTeamGameValue(
  g: TeamSummary['games'][number],
  key: Exclude<TeamVsNbaMetricKey, 'composite'>
): number {
  switch (key) {
    case 'pointsFor':
      return g.pointsFor;
    case 'pointsAgainst':
      return g.pointsAgainst;
    case 'differential':
      return g.differential;
    case 'fg3m':
      return g.fg3m;
    case 'fgPct':
      return g.fga > 0 ? round1((g.fgm / g.fga) * 100) : 47;
    case 'reb':
      return g.reb;
    case 'oreb':
      return g.oreb;
    case 'ast':
      return g.ast;
    case 'tov':
      return g.tov;
    case 'stl':
      return g.stl;
    case 'blk':
      return g.blk;
    case 'netRtg':
      return g.netRtg;
    case 'offRtg':
      return g.offRtg;
    case 'defRtg':
      return g.defRtg;
    case 'pace':
      return g.pace;
    case 'efgPct':
      return g.efgPct;
  }
}

function computeTeamSliceAvg(
  games: TeamSummary['games'],
  key: Exclude<TeamVsNbaMetricKey, 'composite'>
): number {
  if (games.length === 0) return 0;
  if (key === 'fgPct') {
    const m = games.reduce((s, g) => s + g.fgm, 0);
    const a = games.reduce((s, g) => s + g.fga, 0);
    return a > 0 ? round1((m / a) * 100) : 47;
  }
  return round1(mean(games.map((g) => getTeamGameValue(g, key))));
}

function getTeamBenchmark(
  key: Exclude<TeamVsNbaMetricKey, 'composite'>,
  benchmarks: LeagueBenchmarks
): { benchmark: MetricBenchmark; suffix: string } {
  switch (key) {
    case 'pointsFor':
      return {
        benchmark: { ...benchmarks.team.avgPointsFor, suffix: ' PTS' },
        suffix: ' PTS',
      };
    case 'pointsAgainst':
      return {
        benchmark: { ...benchmarks.team.avgPointsAgainst, suffix: ' PTS' },
        suffix: ' PTS',
      };
    case 'differential':
      return {
        benchmark: { ...benchmarks.team.differential, suffix: ' PTS' },
        suffix: ' PTS',
      };
    case 'fg3m':
      return {
        benchmark: { ...benchmarks.team.fg3mAvg, suffix: ' 3PM' },
        suffix: ' 3PM',
      };
    case 'fgPct':
      return {
        benchmark: { ...benchmarks.team.fgPct, suffix: '% TC' },
        suffix: '% TC',
      };
    case 'reb':
      return {
        benchmark: { ...benchmarks.team.rebAvg, suffix: ' REB' },
        suffix: ' REB',
      };
    case 'oreb':
      return {
        benchmark: { ...benchmarks.team.orebAvg, suffix: ' OR' },
        suffix: ' OR',
      };
    case 'ast':
      return {
        benchmark: { ...benchmarks.team.astAvg, suffix: ' AST' },
        suffix: ' AST',
      };
    case 'tov':
      return {
        benchmark: { ...benchmarks.team.tovAvg, suffix: ' PER' },
        suffix: ' PER',
      };
    case 'stl':
      return {
        benchmark: { ...benchmarks.team.stlAvg, suffix: ' ROB' },
        suffix: ' ROB',
      };
    case 'blk':
      return {
        benchmark: { ...benchmarks.team.blkAvg, suffix: ' TAP' },
        suffix: ' TAP',
      };
    case 'netRtg':
      return {
        benchmark: { ...benchmarks.team.netRtg, suffix: '' },
        suffix: '',
      };
    case 'offRtg':
      return {
        benchmark: { ...benchmarks.team.offRtg, suffix: '' },
        suffix: '',
      };
    case 'defRtg':
      return {
        benchmark: { ...benchmarks.team.defRtg, suffix: '' },
        suffix: '',
      };
    case 'pace':
      return {
        benchmark: { ...benchmarks.team.pace, suffix: '' },
        suffix: '',
      };
    case 'efgPct':
      return {
        benchmark: { ...benchmarks.team.efgPct, suffix: '% eFG' },
        suffix: '% eFG',
      };
  }
}

function computeTeamCompositeZVsNba(
  games: TeamSummary['games'],
  benchmarks: LeagueBenchmarks
): number {
  const net = mean(games.map((g) => g.netRtg));
  const off = mean(games.map((g) => g.offRtg));
  const def = mean(games.map((g) => g.defRtg));
  const diff = mean(games.map((g) => g.differential));

  const zNet = clampZ(evaluateVsLeague(net, benchmarks.team.netRtg).z);
  const zOff = clampZ(evaluateVsLeague(off, benchmarks.team.offRtg).z);
  const zDef = clampZ(evaluateVsLeague(def, benchmarks.team.defRtg).z);
  const zDiff = clampZ(evaluateVsLeague(diff, benchmarks.team.differential).z);

  return zNet * 0.35 + zOff * 0.25 + zDef * 0.25 + zDiff * 0.15;
}

export function computeTeamVsNbaPerformances(
  teams: TeamSummary[],
  metricKey: TeamVsNbaMetricKey,
  windowSize: WindowSize,
  benchmarks: LeagueBenchmarks
): {
  positiveRows: TeamVsNbaPerformanceRow[];
  negativeRows: TeamVsNbaPerformanceRow[];
  allRows: TeamVsNbaPerformanceRow[];
} {
  const minSample = Math.min(2, windowSize);
  const meta =
    TEAM_VS_NBA_METRIC_OPTIONS.find((m) => m.key === metricKey) ||
    TEAM_VS_NBA_METRIC_OPTIONS[0];
  const lowerIsBetter = Boolean(meta.lowerIsBetter);

  const posPool: TeamVsNbaPerformanceRow[] = [];
  const negPool: TeamVsNbaPerformanceRow[] = [];

  for (const t of teams) {
    if (!t.games || t.games.length < minSample) continue;
    const slice = t.games.slice(0, Math.min(windowSize, t.games.length));
    const recWins = slice.filter((g) => g.result === 'W').length;
    const recLosses = slice.length - recWins;

    const winOff = round1(mean(slice.map((g) => g.offRtg)));
    const winDef = round1(mean(slice.map((g) => g.defRtg)));
    const winNet = round1(mean(slice.map((g) => g.netRtg)));
    const winDiff = round1(mean(slice.map((g) => g.differential)));
    const statLineSummary = `Off ${winOff.toFixed(1)} · Def ${winDef.toFixed(1)} · Net ${formatSigned(winNet, 1)} · Margen ${formatSigned(winDiff, 1)}`;

    const sparkSlice = t.games
      .slice(0, Math.min(Math.max(windowSize, 8), t.games.length))
      .reverse();

    let windowAvg: number;
    let seasonAvg: number;
    let nbaMean: number;
    let absDiffVsNba: number;
    let zVsNba: number;
    let seasonZVsNba: number;
    let benchmark: MetricBenchmark;
    let showValueLabel: string;
    let sparkValues: number[];

    if (metricKey === 'composite') {
      zVsNba = round2(computeTeamCompositeZVsNba(slice, benchmarks));
      seasonZVsNba = round2(computeTeamCompositeZVsNba(t.games, benchmarks));
      windowAvg = zVsNba;
      seasonAvg = seasonZVsNba;
      nbaMean = 0;
      absDiffVsNba = zVsNba;
      benchmark = COMPOSITE_BENCHMARK;
      showValueLabel = `${formatSigned(zVsNba, 2)}σ NBA`;
      sparkValues = sparkSlice.map((g) => g.netRtg);
    } else {
      const resolved = getTeamBenchmark(metricKey, benchmarks);
      benchmark = resolved.benchmark;
      windowAvg = computeTeamSliceAvg(slice, metricKey);
      seasonAvg = computeTeamSliceAvg(t.games, metricKey);
      nbaMean = benchmark.mean;
      absDiffVsNba = round1(windowAvg - nbaMean);
      zVsNba = round2(evaluateVsLeague(windowAvg, benchmark).z);
      seasonZVsNba = round2(evaluateVsLeague(seasonAvg, benchmark).z);
      showValueLabel = meta.signed
        ? `${formatSigned(windowAvg, 1)}${resolved.suffix}`
        : `${windowAvg.toFixed(1)}${resolved.suffix}`;
      sparkValues = sparkSlice.map((g) => getTeamGameValue(g, metricKey));
    }

    const evalNba = evaluateVsLeague(windowAvg, benchmark);
    const selfZDelta = zVsNba - seasonZVsNba;
    let stabilityLabel: TeamVsNbaPerformanceRow['stabilityLabel'] =
      'Estándar habitual';
    let stabilityTone: StabilityContextTone = 'standard';
    if (selfZDelta >= 0.45) {
      stabilityLabel = 'Pico reciente';
      stabilityTone = 'surge';
    } else if (selfZDelta <= -0.45) {
      stabilityLabel = 'Bache reciente';
      stabilityTone = 'slump';
    }

    const row: TeamVsNbaPerformanceRow = {
      teamId: t.id,
      teamName: t.name,
      teamAbbr: t.abbreviation,
      conference: t.conference,
      logoUrl: t.logoUrl,
      recordLabel: `${t.wins}-${t.losses}`,
      recentRecordLabel: `${recWins}-${recLosses}`,
      streakCode: t.streakCode || '—',
      metricKey,
      windowAvg,
      seasonAvg,
      absDeltaVsSelf: round2(windowAvg - seasonAvg),
      nbaMean,
      absDiffVsNba,
      zVsNba,
      nbaPct: evalNba.pct,
      tierLabel: evalNba.tierLabel,
      benchmark,
      showValueLabel,
      statLineSummary,
      sampleGames: slice.length,
      sparkValues,
      stabilityLabel,
      stabilityTone,
      direction: zVsNba >= 0 ? 'positive' : 'negative',
      lowerIsBetter,
    };

    if (zVsNba >= 0) {
      posPool.push(row);
    } else {
      negPool.push(row);
    }
  }

  posPool.sort((a, b) => b.zVsNba - a.zVsNba || b.windowAvg - a.windowAvg);
  negPool.sort((a, b) => a.zVsNba - b.zVsNba || a.windowAvg - b.windowAvg);

  const allRows = [...posPool, ...negPool].sort(
    (a, b) => Math.abs(b.zVsNba) - Math.abs(a.zVsNba)
  );

  return {
    positiveRows: posPool,
    negativeRows: negPool,
    allRows,
  };
}

