import type {
  CareerScope,
  CareerSeasonLine,
  PlayerCareerProfile,
  PlayerSummary,
} from '../types/nba';

export type TrajectoryAxisMode = 'age' | 'seasonIndex';
export type TrajectoryValueMode = 'averages' | 'cumulative';

export type TrajectoryAverageMetricKey =
  | 'ptsPg'
  | 'rebPg'
  | 'astPg'
  | 'tsPct'
  | 'praPg'
  | 'gmScPg';

export type TrajectoryCumulativeMetricKey =
  | 'pts'
  | 'reb'
  | 'ast'
  | 'pra'
  | 'fg3m'
  | 'gp';

export type TrajectoryMetricKey =
  | TrajectoryAverageMetricKey
  | TrajectoryCumulativeMetricKey;

export interface TrajectoryMetricMeta {
  key: TrajectoryMetricKey;
  mode: TrajectoryValueMode;
  label: string;
  shortLabel: string;
  unit: string;
  decimals: number;
  description: string;
}

export const TRAJECTORY_AVERAGE_METRICS: TrajectoryMetricMeta[] = [
  {
    key: 'ptsPg',
    mode: 'averages',
    label: 'Puntos por partido (PTS)',
    shortLabel: 'PTS',
    unit: 'PTS',
    decimals: 1,
    description: 'Promedio anotador por partido en cada temporada.',
  },
  {
    key: 'rebPg',
    mode: 'averages',
    label: 'Rebotes por partido (REB)',
    shortLabel: 'REB',
    unit: 'REB',
    decimals: 1,
    description: 'Promedio de rebotes totales por partido.',
  },
  {
    key: 'astPg',
    mode: 'averages',
    label: 'Asistencias por partido (AST)',
    shortLabel: 'AST',
    unit: 'AST',
    decimals: 1,
    description: 'Promedio de asistencias por partido.',
  },
  {
    key: 'tsPct',
    mode: 'averages',
    label: 'True Shooting % (TS%)',
    shortLabel: 'TS%',
    unit: '%',
    decimals: 1,
    description: 'Eficiencia real de tiro combinando tiros de 2, triples y tiros libres.',
  },
  {
    key: 'praPg',
    mode: 'averages',
    label: 'PRA por partido (PTS+REB+AST)',
    shortLabel: 'PRA',
    unit: 'PRA',
    decimals: 1,
    description: 'Producción combinada de puntos, rebotes y asistencias por partido.',
  },
  {
    key: 'gmScPg',
    mode: 'averages',
    label: 'Game Score medio (GmSc)',
    shortLabel: 'GmSc',
    unit: 'GmSc',
    decimals: 1,
    description: 'Valoración global media por partido según fórmula de John Hollinger.',
  },
];

export const TRAJECTORY_CUMULATIVE_METRICS: TrajectoryMetricMeta[] = [
  {
    key: 'pts',
    mode: 'cumulative',
    label: 'Puntos acumulados',
    shortLabel: 'PTS acum.',
    unit: 'PTS',
    decimals: 0,
    description: 'Curva acumulada de puntos totales anotados hasta esa edad o temporada.',
  },
  {
    key: 'reb',
    mode: 'cumulative',
    label: 'Rebotes acumulados',
    shortLabel: 'REB acum.',
    unit: 'REB',
    decimals: 0,
    description: 'Curva acumulada de rebotes totales capturados en carrera.',
  },
  {
    key: 'ast',
    mode: 'cumulative',
    label: 'Asistencias acumuladas',
    shortLabel: 'AST acum.',
    unit: 'AST',
    decimals: 0,
    description: 'Curva acumulada de asistencias repartidas en carrera.',
  },
  {
    key: 'pra',
    mode: 'cumulative',
    label: 'PRA acumulado',
    shortLabel: 'PRA acum.',
    unit: 'PRA',
    decimals: 0,
    description: 'Suma acumulada de puntos, rebotes y asistencias a lo largo de la trayectoria.',
  },
  {
    key: 'fg3m',
    mode: 'cumulative',
    label: 'Triples anotados acumulados',
    shortLabel: '3PM acum.',
    unit: '3PM',
    decimals: 0,
    description: 'Total acumulado de triples convertidos hasta ese punto de su carrera.',
  },
  {
    key: 'gp',
    mode: 'cumulative',
    label: 'Partidos disputados acumulados',
    shortLabel: 'PJ acum.',
    unit: 'PJ',
    decimals: 0,
    description: 'Durabilidad y volumen acumulado de partidos oficiales disputados.',
  },
];

export const ALL_TRAJECTORY_METRICS: TrajectoryMetricMeta[] = [
  ...TRAJECTORY_AVERAGE_METRICS,
  ...TRAJECTORY_CUMULATIVE_METRICS,
];

export function getTrajectoryMetricMeta(
  metricKey: TrajectoryMetricKey
): TrajectoryMetricMeta {
  return (
    ALL_TRAJECTORY_METRICS.find((m) => m.key === metricKey) ??
    TRAJECTORY_AVERAGE_METRICS[0]
  );
}

export function getDefaultMetricForValueMode(
  mode: TrajectoryValueMode
): TrajectoryMetricKey {
  return mode === 'cumulative' ? 'pts' : 'ptsPg';
}

export interface TrajectoryColorSlot {
  id: string;
  name: string;
  strokeDark: string;
  strokeLight: string;
  softDark: string;
  softLight: string;
  textClass: string;
  borderClass: string;
  bgClass: string;
}

export const TRAJECTORY_COLOR_PALETTE: TrajectoryColorSlot[] = [
  {
    id: 'amber',
    name: 'Naranja Editorial',
    strokeDark: '#FB923C',
    strokeLight: '#EA580C',
    softDark: 'rgba(251, 146, 60, 0.16)',
    softLight: 'rgba(234, 88, 12, 0.12)',
    textClass: 'text-orange-600 dark:text-orange-300',
    borderClass: 'border-orange-500/45',
    bgClass: 'bg-orange-500/12',
  },
  {
    id: 'cobalt',
    name: 'Azul Cobalto',
    strokeDark: '#38BDF8',
    strokeLight: '#2563EB',
    softDark: 'rgba(56, 189, 248, 0.16)',
    softLight: 'rgba(37, 99, 235, 0.12)',
    textClass: 'text-blue-600 dark:text-sky-300',
    borderClass: 'border-blue-500/45 dark:border-sky-400/45',
    bgClass: 'bg-blue-500/10 dark:bg-sky-500/12',
  },
  {
    id: 'emerald',
    name: 'Esmeralda',
    strokeDark: '#34D399',
    strokeLight: '#059669',
    softDark: 'rgba(52, 211, 153, 0.16)',
    softLight: 'rgba(5, 150, 105, 0.12)',
    textClass: 'text-emerald-700 dark:text-emerald-300',
    borderClass: 'border-emerald-500/45',
    bgClass: 'bg-emerald-500/10 dark:bg-emerald-500/12',
  },
  {
    id: 'violet',
    name: 'Violeta',
    strokeDark: '#A78BFA',
    strokeLight: '#7C3AED',
    softDark: 'rgba(167, 139, 250, 0.16)',
    softLight: 'rgba(124, 58, 237, 0.12)',
    textClass: 'text-violet-700 dark:text-violet-300',
    borderClass: 'border-violet-500/45',
    bgClass: 'bg-violet-500/10 dark:bg-violet-500/12',
  },
];

export interface TrajectoryPlayerInput {
  playerId: string;
  name: string;
  teamAbbr: string;
  position: string;
  headshotUrl?: string;
  birthYear?: number | null;
  birthDate?: string | null;
  profile: PlayerCareerProfile;
}

export interface TrajectoryPoint {
  x: number;
  xLabel: string;
  season: string;
  seasonIndex: number;
  age: number;
  ageEstimated: boolean;
  teamAbbr: string;
  gp: number;
  averages: Record<TrajectoryAverageMetricKey, number>;
  cumulative: Record<TrajectoryCumulativeMetricKey, number>;
  value: number;
}

export interface PlayerTrajectorySeries {
  playerId: string;
  name: string;
  shortName: string;
  teamAbbr: string;
  position: string;
  headshotUrl?: string;
  birthYear?: number | null;
  colorIndex: number;
  palette: TrajectoryColorSlot;
  seasonsCount: number;
  totalGp: number;
  points: TrajectoryPoint[];
  pointsByX: Record<number, TrajectoryPoint>;
  peakPoint: TrajectoryPoint | null;
  latestPoint: TrajectoryPoint | null;
}

export interface TrajectoryComparisonResult {
  axisMode: TrajectoryAxisMode;
  valueMode: TrajectoryValueMode;
  metricKey: TrajectoryMetricKey;
  metricMeta: TrajectoryMetricMeta;
  careerScope: CareerScope;
  series: PlayerTrajectorySeries[];
  xValues: number[];
  commonXValues: number[];
  defaultFocusX: number | null;
  yMin: number;
  yMax: number;
  leaderAtFocus: {
    playerId: string;
    name: string;
    shortName: string;
    value: number;
    x: number;
    season: string;
  } | null;
  overallPeak: {
    playerId: string;
    name: string;
    shortName: string;
    value: number;
    x: number;
    season: string;
  } | null;
  editorialVerdict: string;
}

export interface TrajectoryPreset {
  id: string;
  label: string;
  subtitle: string;
  playerIds: string[];
  recommendedAxis?: TrajectoryAxisMode;
  recommendedValueMode?: TrajectoryValueMode;
  recommendedMetric?: TrajectoryMetricKey;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function formatShortPlayerName(fullName: string): string {
  const parts = String(fullName || '').trim().split(/\s+/);
  if (parts.length <= 1) return fullName;
  const first = parts[0];
  const rest = parts.slice(1).join(' ');
  return `${first.charAt(0)}. ${rest}`;
}

export function parseSeasonStartYear(season: string): number | null {
  const match = String(season || '').trim().match(/^(\d{4})/);
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  return Number.isFinite(year) ? year : null;
}

/**
 * Resolves NBA season age using the official Feb 1 cutoff when birthDate is available,
 * or seasonStartYear - birthYear (exact for ~91.5% of birth dates) when only birthYear exists.
 */
export function computeSeasonAge(
  season: string,
  opts: {
    birthDate?: string | null;
    birthYear?: number | null;
    fallbackSeasonIndex?: number;
  }
): { age: number; estimated: boolean } {
  const startYear = parseSeasonStartYear(season);
  const endYear = startYear !== null ? startYear + 1 : 2027;

  if (opts.birthDate && /^\d{4}-\d{2}-\d{2}$/.test(opts.birthDate.trim())) {
    const [byStr, bmStr, bdStr] = opts.birthDate.trim().split('-');
    const by = Number.parseInt(byStr, 10);
    const bm = Number.parseInt(bmStr, 10);
    const bd = Number.parseInt(bdStr, 10);
    if (Number.isFinite(by) && Number.isFinite(bm) && Number.isFinite(bd)) {
      const hadBirthdayByFeb1 = bm < 2 || (bm === 2 && bd <= 1);
      const age = endYear - by - (hadBirthdayByFeb1 ? 0 : 1);
      if (age >= 17 && age <= 50) {
        return { age, estimated: false };
      }
    }
  }

  if (
    typeof opts.birthYear === 'number' &&
    Number.isFinite(opts.birthYear) &&
    opts.birthYear >= 1955 &&
    opts.birthYear <= 2012 &&
    startYear !== null
  ) {
    const age = startYear - opts.birthYear;
    if (age >= 17 && age <= 50) {
      return { age, estimated: false };
    }
  }

  const idx = Math.max(0, opts.fallbackSeasonIndex ?? 0);
  return { age: 19 + idx, estimated: true };
}

function recomputeSeasonDerived(line: CareerSeasonLine): CareerSeasonLine {
  const gp = Math.max(1, line.gp);
  const tsa = line.fga + 0.44 * line.fta;
  const tsPct = tsa > 0 ? round1((line.pts / (2 * tsa)) * 100) : line.tsPct;
  const efgPct =
    line.fga > 0 ? round1(((line.fgm + 0.5 * line.fg3m) / line.fga) * 100) : line.efgPct;
  const fgPct = line.fga > 0 ? round1((line.fgm / line.fga) * 100) : line.fgPct;
  const fg3Pct = line.fg3a > 0 ? round1((line.fg3m / line.fg3a) * 100) : line.fg3Pct;
  const ftPct = line.fta > 0 ? round1((line.ftm / line.fta) * 100) : line.ftPct;

  // Hollinger Game Score per game
  const gmScTotal =
    line.pts +
    0.4 * line.fgm -
    0.7 * line.fga -
    0.4 * (line.fta - line.ftm) +
    0.7 * line.oreb +
    0.3 * line.dreb +
    line.stl +
    0.7 * line.ast +
    0.7 * line.blk -
    0.4 * line.pf -
    line.tov;
  const gmScPg =
    line.fga > 0 || line.pts > 0 ? round1(gmScTotal / gp) : round1(line.gmScPg);

  return {
    ...line,
    minPg: round1(line.min / gp),
    ptsPg: round1(line.pts / gp),
    rebPg: round1(line.reb / gp),
    astPg: round1(line.ast / gp),
    stlPg: round1(line.stl / gp),
    blkPg: round1(line.blk / gp),
    tovPg: round1(line.tov / gp),
    fgPct,
    fg3Pct,
    ftPct,
    tsPct,
    efgPct,
    gmScPg,
  };
}

/**
 * Ensures chronological order (oldest -> newest) and collapses any duplicate
 * season rows (e.g. mid-season trades) into one consolidated season entry.
 */
export function consolidateCareerSeasons(
  seasons: CareerSeasonLine[]
): CareerSeasonLine[] {
  const valid = (seasons || []).filter((s) => s && s.gp > 0 && Boolean(s.season));
  const grouped = new Map<string, CareerSeasonLine[]>();

  for (const row of valid) {
    const key = row.season.trim();
    const list = grouped.get(key) ?? [];
    list.push(row);
    grouped.set(key, list);
  }

  const consolidated: CareerSeasonLine[] = [];

  for (const [season, rows] of grouped.entries()) {
    if (rows.length === 1) {
      consolidated.push(rows[0]);
      continue;
    }

    // If a pre-consolidated TOT row exists, prefer it; otherwise sum individual team stints
    const totRow = rows.find((r) => r.teamAbbr.toUpperCase() === 'TOT');
    if (totRow) {
      consolidated.push(totRow);
      continue;
    }

    const teams = Array.from(
      new Set(
        rows
          .map((r) => r.teamAbbr.trim().toUpperCase())
          .filter(Boolean)
      )
    );
    const merged: CareerSeasonLine = {
      season,
      teamAbbr: teams.length <= 2 ? teams.join('/') : 'TOT',
      gp: 0,
      wins: 0,
      losses: 0,
      min: 0,
      pts: 0,
      reb: 0,
      oreb: 0,
      dreb: 0,
      ast: 0,
      stl: 0,
      blk: 0,
      tov: 0,
      pf: 0,
      fgm: 0,
      fga: 0,
      fg3m: 0,
      fg3a: 0,
      ftm: 0,
      fta: 0,
      plusMinus: 0,
      dd2: 0,
      td3: 0,
      minPg: 0,
      ptsPg: 0,
      rebPg: 0,
      astPg: 0,
      stlPg: 0,
      blkPg: 0,
      tovPg: 0,
      fgPct: 0,
      fg3Pct: 0,
      ftPct: 0,
      tsPct: 0,
      efgPct: 0,
      gmScPg: 0,
    };

    for (const r of rows) {
      merged.gp += r.gp;
      merged.wins += r.wins;
      merged.losses += r.losses;
      merged.min += r.min;
      merged.pts += r.pts;
      merged.reb += r.reb;
      merged.oreb += r.oreb;
      merged.dreb += r.dreb;
      merged.ast += r.ast;
      merged.stl += r.stl;
      merged.blk += r.blk;
      merged.tov += r.tov;
      merged.pf += r.pf;
      merged.fgm += r.fgm;
      merged.fga += r.fga;
      merged.fg3m += r.fg3m;
      merged.fg3a += r.fg3a;
      merged.ftm += r.ftm;
      merged.fta += r.fta;
      merged.plusMinus += r.plusMinus;
      merged.dd2 += r.dd2;
      merged.td3 += r.td3;
    }

    consolidated.push(recomputeSeasonDerived(merged));
  }

  consolidated.sort((a, b) => {
    const ya = parseSeasonStartYear(a.season) ?? 0;
    const yb = parseSeasonStartYear(b.season) ?? 0;
    if (ya !== yb) return ya - yb;
    return a.season.localeCompare(b.season);
  });

  return consolidated;
}

export function formatTrajectoryMetricValue(
  metricKey: TrajectoryMetricKey,
  value: number
): string {
  if (!Number.isFinite(value)) return '—';
  const meta = getTrajectoryMetricMeta(metricKey);
  if (meta.mode === 'cumulative') {
    return Math.round(value).toLocaleString('es-ES');
  }
  if (metricKey === 'tsPct') {
    return `${value.toFixed(1)}%`;
  }
  return value.toFixed(meta.decimals);
}

export function formatTrajectoryXLabel(
  axisMode: TrajectoryAxisMode,
  x: number
): string {
  return axisMode === 'age' ? `${x} años` : `Temp. ${x}`;
}

export function formatTrajectoryXShort(
  axisMode: TrajectoryAxisMode,
  x: number
): string {
  return axisMode === 'age' ? `${x}a` : `T${x}`;
}

export function buildCareerTrajectoryComparison(
  inputs: TrajectoryPlayerInput[],
  options: {
    axisMode: TrajectoryAxisMode;
    valueMode: TrajectoryValueMode;
    metricKey: TrajectoryMetricKey;
    careerScope: CareerScope;
  }
): TrajectoryComparisonResult {
  const { axisMode, valueMode, careerScope } = options;
  const metricMeta = getTrajectoryMetricMeta(options.metricKey);
  const effectiveMetricKey: TrajectoryMetricKey =
    metricMeta.mode === valueMode
      ? options.metricKey
      : getDefaultMetricForValueMode(valueMode);
  const resolvedMetricMeta = getTrajectoryMetricMeta(effectiveMetricKey);

  const xFrequency = new Map<number, number>();
  const series: PlayerTrajectorySeries[] = [];

  inputs.slice(0, 4).forEach((input, idx) => {
    const bucket =
      careerScope === 'playoffs' ? input.profile.playoffs : input.profile.regular;
    const seasons = consolidateCareerSeasons(bucket?.seasons ?? []);
    const palette = TRAJECTORY_COLOR_PALETTE[idx % TRAJECTORY_COLOR_PALETTE.length];

    let cumPts = 0;
    let cumReb = 0;
    let cumAst = 0;
    let cumFg3m = 0;
    let cumGp = 0;

    const points: TrajectoryPoint[] = [];
    const pointsByX: Record<number, TrajectoryPoint> = {};

    seasons.forEach((line, sIdx) => {
      const seasonIndex = sIdx + 1;
      const ageInfo = computeSeasonAge(line.season, {
        birthDate: input.birthDate,
        birthYear: input.birthYear,
        fallbackSeasonIndex: sIdx,
      });

      cumPts += Math.round(line.pts || 0);
      cumReb += Math.round(line.reb || 0);
      cumAst += Math.round(line.ast || 0);
      cumFg3m += Math.round(line.fg3m || 0);
      cumGp += Math.round(line.gp || 0);
      const cumPra = cumPts + cumReb + cumAst;

      const praPg = round1((line.ptsPg || 0) + (line.rebPg || 0) + (line.astPg || 0));
      const averages: Record<TrajectoryAverageMetricKey, number> = {
        ptsPg: round1(line.ptsPg || 0),
        rebPg: round1(line.rebPg || 0),
        astPg: round1(line.astPg || 0),
        tsPct: round1(line.tsPct || 0),
        praPg,
        gmScPg: round1(line.gmScPg || 0),
      };
      const cumulative: Record<TrajectoryCumulativeMetricKey, number> = {
        pts: cumPts,
        reb: cumReb,
        ast: cumAst,
        pra: cumPra,
        fg3m: cumFg3m,
        gp: cumGp,
      };

      const x = axisMode === 'age' ? ageInfo.age : seasonIndex;
      const value =
        valueMode === 'averages'
          ? averages[effectiveMetricKey as TrajectoryAverageMetricKey]
          : cumulative[effectiveMetricKey as TrajectoryCumulativeMetricKey];

      const point: TrajectoryPoint = {
        x,
        xLabel: formatTrajectoryXLabel(axisMode, x),
        season: line.season,
        seasonIndex,
        age: ageInfo.age,
        ageEstimated: ageInfo.estimated,
        teamAbbr: line.teamAbbr || input.teamAbbr,
        gp: line.gp,
        averages,
        cumulative,
        value,
      };

      // Guard against duplicate age on same player (rare data edge case): keep latest season
      const existingIdx = points.findIndex((p) => p.x === x);
      if (existingIdx >= 0) {
        points[existingIdx] = point;
      } else {
        points.push(point);
      }
      pointsByX[x] = point;
    });

    points.sort((a, b) => a.x - b.x);
    for (const p of points) {
      xFrequency.set(p.x, (xFrequency.get(p.x) ?? 0) + 1);
    }

    let peakPoint: TrajectoryPoint | null = null;
    for (const p of points) {
      if (!peakPoint || p.value > peakPoint.value) {
        peakPoint = p;
      }
    }

    series.push({
      playerId: input.playerId,
      name: input.name,
      shortName: formatShortPlayerName(input.name),
      teamAbbr: input.teamAbbr,
      position: input.position,
      headshotUrl: input.headshotUrl || input.profile.headshotUrl,
      birthYear: input.birthYear,
      colorIndex: idx,
      palette,
      seasonsCount: points.length,
      totalGp: cumGp,
      points,
      pointsByX,
      peakPoint,
      latestPoint: points.length > 0 ? points[points.length - 1] : null,
    });
  });

  const xValues = Array.from(xFrequency.keys()).sort((a, b) => a - b);
  const commonXValues = xValues.filter((x) => (xFrequency.get(x) ?? 0) >= 2);
  const defaultFocusX =
    commonXValues.length > 0
      ? commonXValues[commonXValues.length - 1]
      : xValues.length > 0
      ? xValues[xValues.length - 1]
      : null;

  let rawMin = Number.POSITIVE_INFINITY;
  let rawMax = Number.NEGATIVE_INFINITY;
  for (const s of series) {
    for (const p of s.points) {
      if (p.value < rawMin) rawMin = p.value;
      if (p.value > rawMax) rawMax = p.value;
    }
  }

  let yMin = 0;
  let yMax = 10;
  if (Number.isFinite(rawMin) && Number.isFinite(rawMax)) {
    if (valueMode === 'cumulative') {
      yMin = 0;
      yMax = Math.max(10, rawMax * 1.1);
    } else if (effectiveMetricKey === 'tsPct') {
      yMin = Math.max(30, Math.floor((rawMin - 4) / 5) * 5);
      yMax = Math.min(85, Math.ceil((rawMax + 4) / 5) * 5);
      if (yMax - yMin < 10) yMax = yMin + 10;
    } else {
      yMin = Math.max(0, Math.floor(rawMin * 0.82));
      yMax = Math.max(yMin + 5, rawMax * 1.12);
    }
  }

  let leaderAtFocus: TrajectoryComparisonResult['leaderAtFocus'] = null;
  if (defaultFocusX !== null) {
    for (const s of series) {
      const pt = s.pointsByX[defaultFocusX];
      if (!pt) continue;
      if (!leaderAtFocus || pt.value > leaderAtFocus.value) {
        leaderAtFocus = {
          playerId: s.playerId,
          name: s.name,
          shortName: s.shortName,
          value: pt.value,
          x: pt.x,
          season: pt.season,
        };
      }
    }
  }

  let overallPeak: TrajectoryComparisonResult['overallPeak'] = null;
  for (const s of series) {
    if (!s.peakPoint) continue;
    if (!overallPeak || s.peakPoint.value > overallPeak.value) {
      overallPeak = {
        playerId: s.playerId,
        name: s.name,
        shortName: s.shortName,
        value: s.peakPoint.value,
        x: s.peakPoint.x,
        season: s.peakPoint.season,
      };
    }
  }

  let editorialVerdict = 'Selecciona entre 2 y 4 jugadores para superponer sus curvas históricas.';
  if (leaderAtFocus && overallPeak) {
    const scopeLabel = careerScope === 'playoffs' ? 'Playoffs' : 'Temporada Regular';
    const focusLabel = formatTrajectoryXLabel(axisMode, leaderAtFocus.x);
    const valFocus = formatTrajectoryMetricValue(effectiveMetricKey, leaderAtFocus.value);
    const valPeak = formatTrajectoryMetricValue(effectiveMetricKey, overallPeak.value);
    const peakXLabel = formatTrajectoryXLabel(axisMode, overallPeak.x);
    if (valueMode === 'cumulative') {
      editorialVerdict = `En ${scopeLabel}, ${leaderAtFocus.name} lidera el ritmo acumulado en ${focusLabel} con ${valFocus} ${resolvedMetricMeta.unit} (${leaderAtFocus.season}).`;
    } else {
      editorialVerdict = `En ${scopeLabel}, ${leaderAtFocus.name} manda a los ${focusLabel} (${valFocus} ${resolvedMetricMeta.shortLabel}), mientras el techo absoluto pertenece a ${overallPeak.name} con ${valPeak} en ${peakXLabel} (${overallPeak.season}).`;
    }
  } else if (overallPeak) {
    const valPeak = formatTrajectoryMetricValue(effectiveMetricKey, overallPeak.value);
    editorialVerdict = `${overallPeak.name} marca el techo del grupo con ${valPeak} ${resolvedMetricMeta.shortLabel} en ${overallPeak.season}.`;
  }

  return {
    axisMode,
    valueMode,
    metricKey: effectiveMetricKey,
    metricMeta: resolvedMetricMeta,
    careerScope,
    series,
    xValues,
    commonXValues,
    defaultFocusX,
    yMin,
    yMax,
    leaderAtFocus,
    overallPeak,
    editorialVerdict,
  };
}

const CURATED_PRESET_SPECS: Array<{
  id: string;
  label: string;
  subtitle: string;
  candidateIds: string[];
  recommendedAxis: TrajectoryAxisMode;
  recommendedValueMode: TrajectoryValueMode;
  recommendedMetric: TrajectoryMetricKey;
}> = [
  {
    id: 'mvp-prime',
    label: 'Titán vs Titán (MVP Prime)',
    subtitle: 'Jokić · SGA · Luka · Giannis',
    candidateIds: ['203999', '1628983', '1629029', '203507'],
    recommendedAxis: 'age',
    recommendedValueMode: 'averages',
    recommendedMetric: 'praPg',
  },
  {
    id: 'next-gen',
    label: 'Generación Joven',
    subtitle: 'Wembanyama · Edwards · Banchero · Holmgren',
    candidateIds: ['1641705', '1630162', '1631094', '1631096'],
    recommendedAxis: 'age',
    recommendedValueMode: 'averages',
    recommendedMetric: 'ptsPg',
  },
  {
    id: 'living-legends',
    label: 'Leyendas en Activo',
    subtitle: 'LeBron · Curry · Durant · Kawhi',
    candidateIds: ['2544', '201939', '201142', '202695'],
    recommendedAxis: 'age',
    recommendedValueMode: 'cumulative',
    recommendedMetric: 'pts',
  },
  {
    id: 'elite-bigs',
    label: 'Pívots Dominantes',
    subtitle: 'Jokić · Wembanyama · Embiid · Anthony Davis',
    candidateIds: ['203999', '1641705', '203954', '203076'],
    recommendedAxis: 'seasonIndex',
    recommendedValueMode: 'averages',
    recommendedMetric: 'gmScPg',
  },
  {
    id: 'floor-generals',
    label: 'Directores de Juego',
    subtitle: 'Luka · Haliburton · Trae Young · Brunson',
    candidateIds: ['1629029', '1630169', '1629027', '1628973'],
    recommendedAxis: 'age',
    recommendedValueMode: 'averages',
    recommendedMetric: 'astPg',
  },
];

export function buildTrajectoryPresets(
  players: PlayerSummary[]
): TrajectoryPreset[] {
  const byId = new Map(players.map((p) => [p.id, p]));
  const presets: TrajectoryPreset[] = [];

  for (const spec of CURATED_PRESET_SPECS) {
    const matched = spec.candidateIds.filter((id) => byId.has(id));
    if (matched.length >= 2) {
      presets.push({
        id: spec.id,
        label: spec.label,
        subtitle: matched
          .map((id) => formatShortPlayerName(byId.get(id)!.name))
          .join(' · '),
        playerIds: matched.slice(0, 4),
        recommendedAxis: spec.recommendedAxis,
        recommendedValueMode: spec.recommendedValueMode,
        recommendedMetric: spec.recommendedMetric,
      });
    }
  }

  // Fallback dynamic preset if running with a small synthetic roster
  if (presets.length === 0 && players.length >= 2) {
    const top4 = [...players]
      .sort((a, b) => (b.ptsAvg ?? 0) - (a.ptsAvg ?? 0))
      .slice(0, Math.min(4, players.length));
    presets.push({
      id: 'top-scorers-fallback',
      label: 'Top Anotadores',
      subtitle: top4.map((p) => formatShortPlayerName(p.name)).join(' · '),
      playerIds: top4.map((p) => p.id),
      recommendedAxis: 'age',
      recommendedValueMode: 'averages',
      recommendedMetric: 'ptsPg',
    });
  }

  return presets;
}
