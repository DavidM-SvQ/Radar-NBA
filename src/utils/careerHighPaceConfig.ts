export type CareerPaceAvgMetricKey =
  | 'pts'
  | 'reb'
  | 'ast'
  | 'fg3m'
  | 'stl'
  | 'blk'
  | 'tsPct'
  | 'min'
  | 'pra'
  | 'gmSc'
  | 'fgPct'
  | 'fg3Pct'
  | 'ftPct';

export type CareerPaceSingleGameMetricKey =
  | 'pts'
  | 'reb'
  | 'ast'
  | 'fg3m'
  | 'stl'
  | 'blk'
  | 'pra'
  | 'gameScore';

export type CareerPaceStatus = 'beating' | 'tied' | 'near';

export interface CareerPaceSingleGameMargins {
  pts: number;
  reb: number;
  ast: number;
  fg3m: number;
  stl: number;
  blk: number;
  pra: number;
  gameScore: number;
}

export interface CareerHighPaceConfigValues {
  /** Margen porcentual relativo (%) para considerar "A las puertas" en promedios de volumen */
  nearAvgVolumePct: number;
  /** Margen absoluto en puntos porcentuales para "A las puertas" en porcentajes (TS%, TC%, 3P%, TL%) */
  nearAvgPctPoints: number;
  /** Distancia máxima en unidades para considerar "A las puertas" en topes de 1 partido */
  nearSingleGameMargins: CareerPaceSingleGameMargins;
  /** Partidos mínimos jugados en la temporada actual (2026-27) */
  minCurrentSeasonGp: number;
  /** Partidos mínimos para que una temporada previa cualifique como récord previo */
  minPriorSeasonGp: number;
  /** Temporadas NBA mínimas disputadas (incluyendo 2026-27) para entrar en el conteo de veteranos */
  minSeasonsPlayed: number;
  /** Si un empate exacto con el récord previo se clasifica como Superando/Igualando o A las puertas */
  treatTieAsBeating: boolean;
}

export interface CareerHighPaceConfig extends CareerHighPaceConfigValues {
  updatedAt: number;
}

export interface CareerPaceAvgItem {
  metricKey: CareerPaceAvgMetricKey;
  label: string;
  shortLabel: string;
  isPercentage: boolean;
  status: CareerPaceStatus;
  currentValue: number;
  prevBestValue: number;
  prevBestSeason: string;
  prevBestGp: number;
  delta: number;
  deltaPct: number;
  /** Distancia positiva que falta para igualar/batir el récord (0 si ya lo iguala o supera) */
  gapToRecord: number;
}

export interface CareerPaceSingleGameItem {
  metricKey: CareerPaceSingleGameMetricKey;
  label: string;
  shortLabel: string;
  status: CareerPaceStatus;
  seasonBestValue: number;
  prevCareerHigh: number;
  prevSeason: string;
  prevDate: string;
  prevOpponentAbbr: string;
  delta: number;
  gapToRecord: number;
  gameDate: string;
  opponentAbbr: string;
  result: 'W' | 'L' | '';
  daysAgo: number | null;
}

export interface CareerPacePlayerEntry {
  playerId: string;
  name: string;
  teamAbbr: string;
  position: string;
  headshotUrl: string;
  rookieSeason: string;
  seasonsPlayed: number;
  priorSeasonsCount: number;
  isRookie: boolean;
  currentGp: number;
  currentMinPg: number;
  currentPtsPg: number;
  currentRebPg: number;
  currentAstPg: number;
  currentGmScPg: number;
  peakSeasonLabel: string | null;
  peakGmScPg: number | null;
  peakPtsPg: number | null;
  isSeasonPeakPace: boolean;
  avgItems: CareerPaceAvgItem[];
  singleGameItems: CareerPaceSingleGameItem[];
  beatingAvgCount: number;
  nearAvgCount: number;
  beatingGameCount: number;
  nearGameCount: number;
  headlineAvgMetric: CareerPaceAvgMetricKey | null;
  headlineGameMetric: CareerPaceSingleGameMetricKey | null;
}

export interface CareerHighPaceResponse {
  season: string;
  generatedAt: string;
  latestGameDate: string | null;
  config: CareerHighPaceConfig;
  totalEvaluatedPlayers: number;
  veteranEvaluatedPlayers: number;
  rookieEvaluatedPlayers: number;
  summary: {
    veteransTotalMatching?: number;
    veteransAvgTotalMatching?: number;
    veteransGameTotalMatching?: number;
    excludedByExperienceCount?: number;
    veteransBeatingAvg: number;
    veteransNearAvgOnly: number;
    veteransBeatingGame: number;
    veteransNearGameOnly: number;
    rookiesCount: number;
    topMultiCategoryPlayer: {
      playerId: string;
      name: string;
      teamAbbr: string;
      count: number;
    } | null;
  };
  players: CareerPacePlayerEntry[];
}

export interface CareerPaceAvgMetricSpec {
  key: CareerPaceAvgMetricKey;
  label: string;
  shortLabel: string;
  decimals: number;
  suffix: string;
  isPercentage: boolean;
  primary: boolean;
  inspectorKpiKey: string;
}

export interface CareerPaceGameMetricSpec {
  key: CareerPaceSingleGameMetricKey;
  label: string;
  shortLabel: string;
  decimals: number;
  step: number;
  minBound: number;
  maxBound: number;
}

export const CAREER_PACE_AVG_METRICS: CareerPaceAvgMetricSpec[] = [
  { key: 'pts', label: 'Puntos / PJ', shortLabel: 'PTS', decimals: 1, suffix: '', isPercentage: false, primary: true, inspectorKpiKey: 'basic_pts' },
  { key: 'reb', label: 'Rebotes / PJ', shortLabel: 'REB', decimals: 1, suffix: '', isPercentage: false, primary: true, inspectorKpiKey: 'basic_reb' },
  { key: 'ast', label: 'Asistencias / PJ', shortLabel: 'AST', decimals: 1, suffix: '', isPercentage: false, primary: true, inspectorKpiKey: 'basic_ast' },
  { key: 'fg3m', label: 'Triples / PJ', shortLabel: '3PM', decimals: 1, suffix: '', isPercentage: false, primary: true, inspectorKpiKey: 'basic_fg3m' },
  { key: 'stl', label: 'Robos / PJ', shortLabel: 'ROB', decimals: 1, suffix: '', isPercentage: false, primary: true, inspectorKpiKey: 'basic_stl' },
  { key: 'blk', label: 'Tapones / PJ', shortLabel: 'TAP', decimals: 1, suffix: '', isPercentage: false, primary: true, inspectorKpiKey: 'basic_blk' },
  { key: 'tsPct', label: 'True Shooting %', shortLabel: 'TS%', decimals: 1, suffix: '%', isPercentage: true, primary: true, inspectorKpiKey: 'adv_tsPct' },
  { key: 'min', label: 'Minutos / PJ', shortLabel: 'MIN', decimals: 1, suffix: '', isPercentage: false, primary: true, inspectorKpiKey: 'basic_min' },
  { key: 'pra', label: 'PTS + REB + AST', shortLabel: 'PRA', decimals: 1, suffix: '', isPercentage: false, primary: true, inspectorKpiKey: 'basic_pra' },
  { key: 'gmSc', label: 'Game Score / PJ', shortLabel: 'GmSc', decimals: 1, suffix: '', isPercentage: false, primary: true, inspectorKpiKey: 'adv_gmSc' },
  { key: 'fgPct', label: 'Tiros de Campo %', shortLabel: 'TC%', decimals: 1, suffix: '%', isPercentage: true, primary: false, inspectorKpiKey: 'basic_fgPct' },
  { key: 'fg3Pct', label: 'Triples %', shortLabel: '3P%', decimals: 1, suffix: '%', isPercentage: true, primary: false, inspectorKpiKey: 'basic_fg3Pct' },
  { key: 'ftPct', label: 'Tiros Libres %', shortLabel: 'TL%', decimals: 1, suffix: '%', isPercentage: true, primary: false, inspectorKpiKey: 'basic_ftPct' },
];

export const CAREER_PACE_GAME_METRICS: CareerPaceGameMetricSpec[] = [
  { key: 'pts', label: 'Puntos en 1P', shortLabel: 'PTS', decimals: 0, step: 1, minBound: 1, maxBound: 10 },
  { key: 'reb', label: 'Rebotes en 1P', shortLabel: 'REB', decimals: 0, step: 1, minBound: 1, maxBound: 6 },
  { key: 'ast', label: 'Asistencias en 1P', shortLabel: 'AST', decimals: 0, step: 1, minBound: 1, maxBound: 6 },
  { key: 'fg3m', label: 'Triples en 1P', shortLabel: '3PM', decimals: 0, step: 1, minBound: 1, maxBound: 4 },
  { key: 'stl', label: 'Robos en 1P', shortLabel: 'ROB', decimals: 0, step: 1, minBound: 1, maxBound: 3 },
  { key: 'blk', label: 'Tapones en 1P', shortLabel: 'TAP', decimals: 0, step: 1, minBound: 1, maxBound: 3 },
  { key: 'pra', label: 'PRA en 1P', shortLabel: 'PRA', decimals: 0, step: 1, minBound: 1, maxBound: 12 },
  { key: 'gameScore', label: 'Game Score en 1P', shortLabel: 'GmSc', decimals: 1, step: 0.5, minBound: 0.5, maxBound: 8 },
];

export const CAREER_HIGH_PACE_CONFIG_BOUNDS = {
  nearAvgVolumePct: { min: 1, max: 20 },
  nearAvgPctPoints: { min: 0.2, max: 5.0 },
  minCurrentSeasonGp: { min: 1, max: 30 },
  minPriorSeasonGp: { min: 1, max: 40 },
  minSeasonsPlayed: { min: 2, max: 10 },
  nearSingleGameMargins: {
    pts: { min: 1, max: 10 },
    reb: { min: 1, max: 6 },
    ast: { min: 1, max: 6 },
    fg3m: { min: 1, max: 4 },
    stl: { min: 1, max: 3 },
    blk: { min: 1, max: 3 },
    pra: { min: 1, max: 12 },
    gameScore: { min: 0.5, max: 8.0 },
  },
} as const;

export const DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES: CareerHighPaceConfigValues = {
  nearAvgVolumePct: 5,
  nearAvgPctPoints: 1.5,
  nearSingleGameMargins: {
    pts: 3,
    reb: 2,
    ast: 2,
    fg3m: 1,
    stl: 1,
    blk: 1,
    pra: 4,
    gameScore: 2.5,
  },
  minCurrentSeasonGp: 5,
  minPriorSeasonGp: 10,
  minSeasonsPlayed: 2,
  treatTieAsBeating: true,
};

export const DEFAULT_CAREER_HIGH_PACE_CONFIG: CareerHighPaceConfig = {
  ...DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES,
  nearSingleGameMargins: { ...DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES.nearSingleGameMargins },
  updatedAt: 0,
};

const CAREER_HIGH_PACE_STORAGE_KEY = 'radarnba_career_high_pace_config_v1';

function clampNum(raw: unknown, fallback: number, min: number, max: number, decimals = 1): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  const clamped = Math.min(max, Math.max(min, num));
  const factor = Math.pow(10, decimals);
  return Math.round(clamped * factor) / factor;
}

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function normalizeCareerHighPaceConfig(raw: unknown): CareerHighPaceConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawMargins =
    obj.nearSingleGameMargins && typeof obj.nearSingleGameMargins === 'object'
      ? (obj.nearSingleGameMargins as Record<string, unknown>)
      : {};
  const d = DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES;
  const b = CAREER_HIGH_PACE_CONFIG_BOUNDS;

  const updatedAtRaw = Number(obj.updatedAt);

  return {
    nearAvgVolumePct: clampNum(
      obj.nearAvgVolumePct,
      d.nearAvgVolumePct,
      b.nearAvgVolumePct.min,
      b.nearAvgVolumePct.max,
      1
    ),
    nearAvgPctPoints: clampNum(
      obj.nearAvgPctPoints,
      d.nearAvgPctPoints,
      b.nearAvgPctPoints.min,
      b.nearAvgPctPoints.max,
      1
    ),
    nearSingleGameMargins: {
      pts: clampInt(rawMargins.pts, d.nearSingleGameMargins.pts, b.nearSingleGameMargins.pts.min, b.nearSingleGameMargins.pts.max),
      reb: clampInt(rawMargins.reb, d.nearSingleGameMargins.reb, b.nearSingleGameMargins.reb.min, b.nearSingleGameMargins.reb.max),
      ast: clampInt(rawMargins.ast, d.nearSingleGameMargins.ast, b.nearSingleGameMargins.ast.min, b.nearSingleGameMargins.ast.max),
      fg3m: clampInt(rawMargins.fg3m, d.nearSingleGameMargins.fg3m, b.nearSingleGameMargins.fg3m.min, b.nearSingleGameMargins.fg3m.max),
      stl: clampInt(rawMargins.stl, d.nearSingleGameMargins.stl, b.nearSingleGameMargins.stl.min, b.nearSingleGameMargins.stl.max),
      blk: clampInt(rawMargins.blk, d.nearSingleGameMargins.blk, b.nearSingleGameMargins.blk.min, b.nearSingleGameMargins.blk.max),
      pra: clampInt(rawMargins.pra, d.nearSingleGameMargins.pra, b.nearSingleGameMargins.pra.min, b.nearSingleGameMargins.pra.max),
      gameScore: clampNum(
        rawMargins.gameScore,
        d.nearSingleGameMargins.gameScore,
        b.nearSingleGameMargins.gameScore.min,
        b.nearSingleGameMargins.gameScore.max,
        1
      ),
    },
    minCurrentSeasonGp: clampInt(
      obj.minCurrentSeasonGp,
      d.minCurrentSeasonGp,
      b.minCurrentSeasonGp.min,
      b.minCurrentSeasonGp.max
    ),
    minPriorSeasonGp: clampInt(
      obj.minPriorSeasonGp,
      d.minPriorSeasonGp,
      b.minPriorSeasonGp.min,
      b.minPriorSeasonGp.max
    ),
    minSeasonsPlayed: clampInt(
      obj.minSeasonsPlayed,
      d.minSeasonsPlayed,
      b.minSeasonsPlayed.min,
      b.minSeasonsPlayed.max
    ),
    treatTieAsBeating:
      typeof obj.treatTieAsBeating === 'boolean' ? obj.treatTieAsBeating : d.treatTieAsBeating,
    updatedAt: Number.isFinite(updatedAtRaw) && updatedAtRaw > 0 ? updatedAtRaw : 0,
  };
}

export function readLocalCareerHighPaceConfig(): CareerHighPaceConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CAREER_HIGH_PACE_STORAGE_KEY);
    if (!raw) return null;
    return normalizeCareerHighPaceConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeLocalCareerHighPaceConfig(config: CareerHighPaceConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CAREER_HIGH_PACE_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota/private mode errors
  }
}

export function formatCareerPaceValue(
  value: number,
  decimals: number,
  suffix = ''
): string {
  const fixed = decimals === 0 ? String(Math.round(value)) : value.toFixed(decimals);
  return `${fixed}${suffix}`;
}
