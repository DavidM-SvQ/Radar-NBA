import type { PlayerSummary } from '../types/nba';

export type GamesDifficultyPreset =
  | 'stars'
  | 'rotation'
  | 'deep_rotation'
  | 'all_league'
  | 'custom';

export type MysteryOpeningClueMode = 'alternate' | 'stats' | 'shot_chart';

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

export const GAMES_CONFIG_BOUNDS = {
  minMinutesPerGame: { min: 0, max: 36, step: 1 },
  minGamesPlayed: { min: 1, max: 50, step: 1 },
  quinielaKeyGameBonus: { min: 1, max: 5, step: 1 },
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
};

export const DEFAULT_GAMES_CONFIG: GamesConfig = {
  ...DEFAULT_GAMES_CONFIG_VALUES,
  updatedAt: 0,
};

const GAMES_CONFIG_BACKUP_KEY = 'radarnba_games_config_v1';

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
    updatedAt:
      typeof src.updatedAt === 'number' && Number.isFinite(src.updatedAt)
        ? src.updatedAt
        : 0,
  };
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
