import type { PlayerSummary } from '../types/nba';

export type GamesDifficultyPreset =
  | 'stars'
  | 'rotation'
  | 'deep_rotation'
  | 'all_league'
  | 'custom';

export type MysteryOpeningClueMode = 'alternate' | 'stats' | 'shot_chart';

export type GridSeasonSource = '2026-27' | '2025-26' | 'career';

export type GridDifficultyPreset = 'easy' | 'medium' | 'hard' | 'custom';

export interface GridCategoriesConfig {
  basicStats: boolean;
  advancedStats: boolean;
  team: boolean;
  conferenceDiv: boolean;
  nationality: boolean;
  salary: boolean;
  draft: boolean;
  profile: boolean;
}

export interface GridHistoryStatSnapshot {
  gp: number;
  mpg: number;
  ppg: number;
  rpg: number;
  apg: number;
  spg: number;
  bpg: number;
  fg3mPg: number;
  fgPct: number;
  fg3Pct: number;
  ftPct: number;
  tsPct: number;
  seasonsCount?: number;
  totalPts?: number;
  totalReb?: number;
  totalAst?: number;
  total3pm?: number;
}

export interface GridPlayerHistoryBio {
  name: string;
  teamAbbr: string;
  position?: string;
  height?: string;
  country?: string;
  birthYear?: number;
  draftYear?: number;
  experienceYears?: number;
}

export interface GridPlayerHistoryEntry {
  prev2526?: GridHistoryStatSnapshot;
  career?: GridHistoryStatSnapshot;
  teams2526?: string[];
  careerTeams?: string[];
  bio?: GridPlayerHistoryBio;
}

export interface GridHistoryIndexPayload {
  generatedAt: string;
  playerCount: number;
  players: Record<string, GridPlayerHistoryEntry>;
}

export interface GamesConfigValues {
  enabled: boolean;
  mysteryEnabled: boolean;
  gridEnabled: boolean;
  quinielaEnabled: boolean;
  difficultyPreset: GamesDifficultyPreset;
  minMinutesPerGame: number;
  minGamesPlayed: number;
  mysteryOpeningClueMode: MysteryOpeningClueMode;
  practiceModeEnabled: boolean;
  quinielaKeyGameBonus: number;
  gridSeasons: GridSeasonSource[];
  gridDifficultyPreset: GridDifficultyPreset;
  gridMinCandidatesPerCell: number;
  gridCategories: GridCategoriesConfig;
}

export interface GamesConfig extends GamesConfigValues {
  updatedAt: number;
}

export interface GamesDifficultyPresetMeta {
  id: Exclude<GamesDifficultyPreset, 'custom'>;
  label: string;
  shortLabel: string;
  description: string;
  minMinutesPerGame: number;
  minGamesPlayed: number;
  minPointsPerGame?: number;
}

export const GAMES_DIFFICULTY_PRESETS: Record<
  Exclude<GamesDifficultyPreset, 'custom'>,
  GamesDifficultyPresetMeta
> = {
  stars: {
    id: 'stars',
    label: 'Fácil · Estrellas y Titulares',
    shortLabel: 'Estrellas',
    description: 'Referentes de franquicia y titulares consolidados (≥26 MIN/P y ≥12 PJ).',
    minMinutesPerGame: 26,
    minGamesPlayed: 12,
  },
  rotation: {
    id: 'rotation',
    label: 'Estándar · Rotación Habitual',
    shortLabel: 'Rotación (18+ MIN)',
    description: 'Titulares y principales jugadores de rotación NBA (≥18 MIN/P y ≥10 PJ).',
    minMinutesPerGame: 18,
    minGamesPlayed: 10,
  },
  deep_rotation: {
    id: 'deep_rotation',
    label: 'Difícil · Rotación Profunda',
    shortLabel: 'Profunda (12+ MIN)',
    description: 'Incluye especialistas de banquillo y secundarios habituales (≥12 MIN/P y ≥6 PJ).',
    minMinutesPerGame: 12,
    minGamesPlayed: 6,
  },
  all_league: {
    id: 'all_league',
    label: 'Experto · Toda la Liga',
    shortLabel: 'Toda la NBA',
    description: 'Cualquier jugador activo con minutos oficiales en 2026-27 (≥4 MIN/P y ≥2 PJ).',
    minMinutesPerGame: 4,
    minGamesPlayed: 2,
  },
};

export interface GridDifficultyPresetMeta {
  id: Exclude<GridDifficultyPreset, 'custom'>;
  label: string;
  shortLabel: string;
  description: string;
  minCandidatesPerCell: number;
}

export const GRID_DIFFICULTY_PRESETS: Record<
  Exclude<GridDifficultyPreset, 'custom'>,
  GridDifficultyPresetMeta
> = {
  easy: {
    id: 'easy',
    label: 'Fácil (≥5 opciones)',
    shortLabel: 'Fácil · ≥5',
    description: 'Cada casilla del 3×3 exige al menos 5 jugadores válidos distintos.',
    minCandidatesPerCell: 5,
  },
  medium: {
    id: 'medium',
    label: 'Media (≥3 opciones)',
    shortLabel: 'Media · ≥3',
    description: 'Equilibrio entre variedad y reto: mínimo 3 soluciones válidas por casilla.',
    minCandidatesPerCell: 3,
  },
  hard: {
    id: 'hard',
    label: 'Difícil (≥1 opción)',
    shortLabel: 'Difícil · ≥1',
    description: 'Permite cruces muy exigentes donde puede existir solo 1 respuesta válida.',
    minCandidatesPerCell: 1,
  },
};

export const GRID_SEASON_OPTIONS: Array<{
  id: GridSeasonSource;
  label: string;
  shortTag: string;
  description: string;
}> = [
  {
    id: '2026-27',
    label: 'Temporada actual (2026-27)',
    shortTag: '26-27',
    description: 'Promedios y porcentajes de la campaña en curso.',
  },
  {
    id: '2025-26',
    label: 'Temporada anterior (2025-26)',
    shortTag: '25-26',
    description: 'Promedios y porcentajes cerrados de la campaña 2025-26.',
  },
  {
    id: 'career',
    label: 'Medias de carrera',
    shortTag: 'Carrera',
    description: 'Promedios históricos acumulados en temporada regular NBA.',
  },
];

export const GRID_CATEGORY_OPTIONS: Array<{
  key: keyof GridCategoriesConfig;
  group: 'stats' | 'context';
  label: string;
  description: string;
}> = [
  {
    key: 'basicStats',
    group: 'stats',
    label: 'Ratios básicos',
    description: 'PTS, REB, AST, 3PM, ROB, TAP, %TC, %3P y %TL (activo por defecto).',
  },
  {
    key: 'advancedStats',
    group: 'stats',
    label: 'Ratios avanzados y élite',
    description: 'TS%, Stocks (ROB+TAP), anotación ≥30 PTS y eficiencia élite.',
  },
  {
    key: 'team',
    group: 'context',
    label: 'Equipo / Franquicia',
    description: 'Franquicias NBA actuales en 2026-27.',
  },
  {
    key: 'conferenceDiv',
    group: 'context',
    label: 'Conferencia y División',
    description: 'Conferencia Este/Oeste y divisiones oficiales.',
  },
  {
    key: 'nationality',
    group: 'context',
    label: 'Nacionalidad',
    description: 'Jugadores internacionales y países representados con bandera.',
  },
  {
    key: 'salary',
    group: 'context',
    label: 'Salario',
    description: 'Franjas salariales oficiales 2026-27 (contratos altos y económicos).',
  },
  {
    key: 'draft',
    group: 'context',
    label: 'Año y ronda del Draft',
    description: 'Top 5, Lotería, 1ª ronda, 2ª ronda/Undrafted y generaciones.',
  },
  {
    key: 'profile',
    group: 'context',
    label: 'Físico, posición y edad',
    description: 'Estatura (altura exterior/interior), puesto y franjas de edad.',
  },
];

export const DEFAULT_GRID_CATEGORIES: GridCategoriesConfig = {
  basicStats: true,
  advancedStats: false,
  team: true,
  conferenceDiv: true,
  nationality: false,
  salary: false,
  draft: false,
  profile: false,
};

export const GAMES_CONFIG_BOUNDS = {
  minMinutesPerGame: { min: 0, max: 36, step: 1 },
  minGamesPlayed: { min: 1, max: 50, step: 1 },
  quinielaKeyGameBonus: { min: 1, max: 5, step: 1 },
  gridMinCandidatesPerCell: { min: 1, max: 12, step: 1 },
} as const;

export const DEFAULT_GAMES_CONFIG_VALUES: GamesConfigValues = {
  enabled: true,
  mysteryEnabled: true,
  gridEnabled: true,
  quinielaEnabled: true,
  difficultyPreset: 'rotation',
  minMinutesPerGame: 18,
  minGamesPlayed: 10,
  mysteryOpeningClueMode: 'alternate',
  practiceModeEnabled: true,
  quinielaKeyGameBonus: 2,
  gridSeasons: ['2026-27'],
  gridDifficultyPreset: 'medium',
  gridMinCandidatesPerCell: 3,
  gridCategories: { ...DEFAULT_GRID_CATEGORIES },
};

export const DEFAULT_GAMES_CONFIG: GamesConfig = {
  ...DEFAULT_GAMES_CONFIG_VALUES,
  updatedAt: 0,
};

const GAMES_CONFIG_BACKUP_KEY = 'radarnba_games_config_v1';

const GRID_SEASON_ORDER: GridSeasonSource[] = ['2026-27', '2025-26', 'career'];

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function normalizePreset(raw: unknown): GamesDifficultyPreset {
  if (
    raw === 'stars' ||
    raw === 'rotation' ||
    raw === 'deep_rotation' ||
    raw === 'all_league' ||
    raw === 'custom'
  ) {
    return raw;
  }
  return DEFAULT_GAMES_CONFIG_VALUES.difficultyPreset;
}

function normalizeOpeningClueMode(raw: unknown): MysteryOpeningClueMode {
  if (raw === 'alternate' || raw === 'stats' || raw === 'shot_chart') {
    return raw;
  }
  return DEFAULT_GAMES_CONFIG_VALUES.mysteryOpeningClueMode;
}

function normalizeGridSeasons(raw: unknown): GridSeasonSource[] {
  if (!Array.isArray(raw)) return [...DEFAULT_GAMES_CONFIG_VALUES.gridSeasons];
  const validSet = new Set<GridSeasonSource>();
  for (const item of raw) {
    if (item === '2026-27' || item === '2025-26' || item === 'career') {
      validSet.add(item);
    }
  }
  const ordered = GRID_SEASON_ORDER.filter((s) => validSet.has(s));
  return ordered.length > 0 ? ordered : ['2026-27'];
}

function normalizeGridDifficultyPreset(raw: unknown): GridDifficultyPreset {
  if (raw === 'easy' || raw === 'medium' || raw === 'hard' || raw === 'custom') {
    return raw;
  }
  return DEFAULT_GAMES_CONFIG_VALUES.gridDifficultyPreset;
}

function normalizeGridCategories(raw: unknown): GridCategoriesConfig {
  const src = raw && typeof raw === 'object' ? (raw as Partial<GridCategoriesConfig>) : {};
  const d = DEFAULT_GRID_CATEGORIES;
  const out: GridCategoriesConfig = {
    basicStats: typeof src.basicStats === 'boolean' ? src.basicStats : d.basicStats,
    advancedStats: typeof src.advancedStats === 'boolean' ? src.advancedStats : d.advancedStats,
    team: typeof src.team === 'boolean' ? src.team : d.team,
    conferenceDiv: typeof src.conferenceDiv === 'boolean' ? src.conferenceDiv : d.conferenceDiv,
    nationality: typeof src.nationality === 'boolean' ? src.nationality : d.nationality,
    salary: typeof src.salary === 'boolean' ? src.salary : d.salary,
    draft: typeof src.draft === 'boolean' ? src.draft : d.draft,
    profile: typeof src.profile === 'boolean' ? src.profile : d.profile,
  };
  const anyEnabled = Object.values(out).some(Boolean);
  if (!anyEnabled) {
    out.basicStats = true;
    out.team = true;
  }
  return out;
}

export function normalizeGamesConfig(raw?: Partial<GamesConfig> | null): GamesConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_GAMES_CONFIG_VALUES;
  const preset = normalizePreset(src.difficultyPreset);

  let minMinutesPerGame = clampInt(
    src.minMinutesPerGame,
    GAMES_CONFIG_BOUNDS.minMinutesPerGame.min,
    GAMES_CONFIG_BOUNDS.minMinutesPerGame.max,
    d.minMinutesPerGame
  );
  let minGamesPlayed = clampInt(
    src.minGamesPlayed,
    GAMES_CONFIG_BOUNDS.minGamesPlayed.min,
    GAMES_CONFIG_BOUNDS.minGamesPlayed.max,
    d.minGamesPlayed
  );

  // If a non-custom preset is explicitly chosen without custom bounds, keep preset aligned
  if (preset !== 'custom') {
    const presetMeta = GAMES_DIFFICULTY_PRESETS[preset];
    if (src.minMinutesPerGame === undefined) {
      minMinutesPerGame = presetMeta.minMinutesPerGame;
    }
    if (src.minGamesPlayed === undefined) {
      minGamesPlayed = presetMeta.minGamesPlayed;
    }
  }

  let gridDifficultyPreset = normalizeGridDifficultyPreset(src.gridDifficultyPreset);
  let gridMinCandidatesPerCell = clampInt(
    src.gridMinCandidatesPerCell,
    GAMES_CONFIG_BOUNDS.gridMinCandidatesPerCell.min,
    GAMES_CONFIG_BOUNDS.gridMinCandidatesPerCell.max,
    gridDifficultyPreset !== 'custom'
      ? GRID_DIFFICULTY_PRESETS[gridDifficultyPreset].minCandidatesPerCell
      : d.gridMinCandidatesPerCell
  );

  if (gridDifficultyPreset !== 'custom') {
    const expected = GRID_DIFFICULTY_PRESETS[gridDifficultyPreset].minCandidatesPerCell;
    if (src.gridMinCandidatesPerCell === undefined) {
      gridMinCandidatesPerCell = expected;
    } else if (gridMinCandidatesPerCell !== expected) {
      gridDifficultyPreset = 'custom';
    }
  }

  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : d.enabled,
    mysteryEnabled:
      typeof src.mysteryEnabled === 'boolean' ? src.mysteryEnabled : d.mysteryEnabled,
    gridEnabled: typeof src.gridEnabled === 'boolean' ? src.gridEnabled : d.gridEnabled,
    quinielaEnabled:
      typeof src.quinielaEnabled === 'boolean' ? src.quinielaEnabled : d.quinielaEnabled,
    difficultyPreset: preset,
    minMinutesPerGame,
    minGamesPlayed,
    mysteryOpeningClueMode: normalizeOpeningClueMode(src.mysteryOpeningClueMode),
    practiceModeEnabled:
      typeof src.practiceModeEnabled === 'boolean'
        ? src.practiceModeEnabled
        : d.practiceModeEnabled,
    quinielaKeyGameBonus: clampInt(
      src.quinielaKeyGameBonus,
      GAMES_CONFIG_BOUNDS.quinielaKeyGameBonus.min,
      GAMES_CONFIG_BOUNDS.quinielaKeyGameBonus.max,
      d.quinielaKeyGameBonus
    ),
    gridSeasons: normalizeGridSeasons(src.gridSeasons),
    gridDifficultyPreset,
    gridMinCandidatesPerCell,
    gridCategories: normalizeGridCategories(src.gridCategories),
    updatedAt:
      typeof src.updatedAt === 'number' && Number.isFinite(src.updatedAt)
        ? src.updatedAt
        : 0,
  };
}

export function buildGridConfigSignature(config: GamesConfigValues): string {
  const n = normalizeGamesConfig(config);
  const seasonCode = n.gridSeasons
    .map((s) => (s === '2026-27' ? '27' : s === '2025-26' ? '26' : 'cr'))
    .join('+');
  const c = n.gridCategories;
  const catMask =
    (c.basicStats ? 'b' : '') +
    (c.advancedStats ? 'a' : '') +
    (c.team ? 't' : '') +
    (c.conferenceDiv ? 'g' : '') +
    (c.nationality ? 'n' : '') +
    (c.salary ? 's' : '') +
    (c.draft ? 'd' : '') +
    (c.profile ? 'p' : '');
  return `s:${seasonCode}|m:${n.gridMinCandidatesPerCell}|c:${catMask || 'bt'}`;
}

export function getGridDifficultyLabel(config: GamesConfigValues): string {
  const n = normalizeGamesConfig(config);
  if (n.gridDifficultyPreset !== 'custom') {
    return GRID_DIFFICULTY_PRESETS[n.gridDifficultyPreset].label;
  }
  return `Personalizada (≥${n.gridMinCandidatesPerCell} opciones/casilla)`;
}

export function gridConfigNeedsHistoryIndex(config: GamesConfigValues): boolean {
  const n = normalizeGamesConfig(config);
  return n.gridSeasons.includes('2025-26') || n.gridSeasons.includes('career');
}

export function readLocalGamesConfig(): GamesConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(GAMES_CONFIG_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return normalizeGamesConfig(parsed as Partial<GamesConfig>);
  } catch {
    return null;
  }
}

export function writeLocalGamesConfig(cfg: GamesConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(GAMES_CONFIG_BACKUP_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

export function computePlayerSeason27Averages(player: PlayerSummary): {
  gp: number;
  mpg: number;
  ppg: number;
  rpg: number;
  apg: number;
  spg: number;
  bpg: number;
  fg3mPg: number;
  fgPct: number;
  fg3Pct: number;
  ftPct: number;
  tsPct: number;
} {
  const games = Array.isArray(player.games) ? player.games : [];
  const gp = Math.max(
    typeof player.gamesPlayed === 'number' && Number.isFinite(player.gamesPlayed)
      ? player.gamesPlayed
      : 0,
    games.length
  );

  let minSum = 0;
  let ptsSum = 0;
  let rebSum = 0;
  let astSum = 0;
  let stlSum = 0;
  let blkSum = 0;
  let fgmSum = 0;
  let fgaSum = 0;
  let fg3mSum = 0;
  let fg3aSum = 0;
  let ftmSum = 0;
  let ftaSum = 0;

  for (const g of games) {
    minSum += Number(g.minutes || 0);
    ptsSum += Number(g.points || 0);
    rebSum += Number(g.rebounds || 0);
    astSum += Number(g.assists || 0);
    stlSum += Number(g.steals || 0);
    blkSum += Number(g.blocks || 0);
    fgmSum += Number(g.fgm || 0);
    fgaSum += Number(g.fga || 0);
    fg3mSum += Number(g.fg3m || 0);
    fg3aSum += Number(g.fg3a || 0);
    ftmSum += Number(g.ftm || 0);
    ftaSum += Number(g.fta || 0);
  }

  const n = games.length;
  const mpg =
    typeof player.minutesAvg === 'number' && Number.isFinite(player.minutesAvg) && player.minutesAvg > 0
      ? player.minutesAvg
      : n > 0
      ? minSum / n
      : 0;
  const ppg =
    typeof player.ptsAvg === 'number' && Number.isFinite(player.ptsAvg)
      ? player.ptsAvg
      : n > 0
      ? ptsSum / n
      : 0;
  const rpg =
    typeof player.rebAvg === 'number' && Number.isFinite(player.rebAvg)
      ? player.rebAvg
      : n > 0
      ? rebSum / n
      : 0;
  const apg =
    typeof player.astAvg === 'number' && Number.isFinite(player.astAvg)
      ? player.astAvg
      : n > 0
      ? astSum / n
      : 0;
  const spg =
    typeof player.stlAvg === 'number' && Number.isFinite(player.stlAvg)
      ? player.stlAvg
      : n > 0
      ? stlSum / n
      : 0;
  const bpg =
    typeof player.blkAvg === 'number' && Number.isFinite(player.blkAvg)
      ? player.blkAvg
      : n > 0
      ? blkSum / n
      : 0;
  const fg3mPg = n > 0 ? fg3mSum / n : 0;

  const fgPct =
    typeof player.fgPct === 'number' && Number.isFinite(player.fgPct) && player.fgPct > 0
      ? player.fgPct
      : fgaSum > 0
      ? (fgmSum / fgaSum) * 100
      : 0;
  const fg3Pct =
    typeof player.fg3Pct === 'number' && Number.isFinite(player.fg3Pct) && player.fg3Pct > 0
      ? player.fg3Pct
      : fg3aSum > 0
      ? (fg3mSum / fg3aSum) * 100
      : 0;
  const ftPct =
    typeof player.ftPct === 'number' && Number.isFinite(player.ftPct) && player.ftPct > 0
      ? player.ftPct
      : ftaSum > 0
      ? (ftmSum / ftaSum) * 100
      : 0;

  const tsDenom = 2 * (fgaSum + 0.44 * ftaSum);
  const tsPct =
    typeof player.tsPct === 'number' && Number.isFinite(player.tsPct) && player.tsPct > 0
      ? player.tsPct
      : tsDenom > 0
      ? (ptsSum / tsDenom) * 100
      : 0;

  return {
    gp,
    mpg: Math.round(mpg * 10) / 10,
    ppg: Math.round(ppg * 10) / 10,
    rpg: Math.round(rpg * 10) / 10,
    apg: Math.round(apg * 10) / 10,
    spg: Math.round(spg * 10) / 10,
    bpg: Math.round(bpg * 10) / 10,
    fg3mPg: Math.round(fg3mPg * 10) / 10,
    fgPct: Math.round(fgPct * 10) / 10,
    fg3Pct: Math.round(fg3Pct * 10) / 10,
    ftPct: Math.round(ftPct * 10) / 10,
    tsPct: Math.round(tsPct * 10) / 10,
  };
}

/**
 * Filters the league pool according to the Admin Games configuration.
 * Guarantees a safe minimum pool size by relaxing thresholds gracefully early in a season.
 */
export function filterPlayersByGamesConfig(
  players: PlayerSummary[],
  config: GamesConfigValues
): PlayerSummary[] {
  const normalized = normalizeGamesConfig(config);
  const validPlayers = players.filter(
    (p) => Boolean(p && p.id && p.name && p.teamAbbr && p.teamAbbr.length === 3)
  );

  const strict = validPlayers.filter((p) => {
    const avg = computePlayerSeason27Averages(p);
    return avg.mpg >= normalized.minMinutesPerGame && avg.gp >= normalized.minGamesPlayed;
  });

  if (strict.length >= 24) {
    return strict.sort((a, b) => a.id.localeCompare(b.id));
  }

  // Graceful fallback if dataset is early-season with fewer games played
  const relaxedGp = validPlayers.filter((p) => {
    const avg = computePlayerSeason27Averages(p);
    return avg.mpg >= normalized.minMinutesPerGame && avg.gp >= Math.min(3, normalized.minGamesPlayed);
  });
  if (relaxedGp.length >= 24) {
    return relaxedGp.sort((a, b) => a.id.localeCompare(b.id));
  }

  return validPlayers
    .filter((p) => computePlayerSeason27Averages(p).gp >= 1)
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function getGamesDifficultyLabel(config: GamesConfigValues): string {
  if (config.difficultyPreset !== 'custom') {
    return GAMES_DIFFICULTY_PRESETS[config.difficultyPreset].shortLabel;
  }
  return `Personalizado (≥${config.minMinutesPerGame} MIN · ≥${config.minGamesPlayed} PJ)`;
}
