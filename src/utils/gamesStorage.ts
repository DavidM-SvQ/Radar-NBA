import { getEasternTodayIso } from './staticSchedule';

export const GAMES_STORAGE_KEY = 'radarnba_games_hub_v1';

export type GamePlayStatus = 'in_progress' | 'won' | 'lost';

export interface MysteryDailyRecord {
  dateIso: string;
  targetPlayerId: string;
  difficultyKey: string;
  openingClueMode: 'stats' | 'shot_chart';
  guesses: string[]; // playerIds in order
  status: GamePlayStatus;
  updatedAt: number;
}

export interface MysteryStats {
  played: number;
  won: number;
  currentStreak: number;
  maxStreak: number;
  distribution: [number, number, number, number, number, number];
  lastCompletedDate: string | null;
}

export interface GridCellAnswer {
  playerId: string;
  playerName: string;
  teamAbbr: string;
  rarityPct: number;
}

export interface GridDailyRecord {
  dateIso: string;
  seedKey: string;
  cells: Record<string, GridCellAnswer>; // key: "r-c"
  guessesUsed: number;
  status: 'in_progress' | 'finished';
  updatedAt: number;
}

export interface GridStats {
  played: number;
  perfectGrids: number;
  totalCellsSolved: number;
  currentStreak: number;
  maxStreak: number;
  bestRarityScore: number | null;
  lastCompletedDate: string | null;
}

export interface QuinielaGameSnapshot {
  gameId: string;
  awayAbbr: string;
  homeAbbr: string;
  isKeyGame: boolean;
  tipoffEs: string;
  favoriteAbbr: string;
  homeWinProb: number;
}

export interface QuinielaSlipRecord {
  dateIso: string;
  picks: Record<string, string>; // gameId -> teamAbbr
  keyGameId: string | null;
  keyGameBonus: number;
  games: QuinielaGameSnapshot[];
  savedAt: number;
  settled: boolean;
  settledAt?: number;
  correctCount?: number;
  totalGames?: number;
  pointsEarned?: number;
  keyGameHit?: boolean;
  resultsByGameId?: Record<
    string,
    { winnerAbbr: string; awayScore: number; homeScore: number; hit: boolean }
  >;
}

export interface QuinielaStats {
  slipsSettled: number;
  totalPicks: number;
  correctPicks: number;
  totalPoints: number;
  keyGamesHit: number;
  currentStreak: number;
  maxStreak: number;
  lastSettledDate: string | null;
}

export interface GamesStorageState {
  version: 1;
  soundEnabled: boolean;
  mysteryDailyByDate: Record<string, MysteryDailyRecord>;
  mysteryStats: MysteryStats;
  gridDailyByDate: Record<string, GridDailyRecord>;
  gridStats: GridStats;
  quinielaByDate: Record<string, QuinielaSlipRecord>;
  quinielaStats: QuinielaStats;
}

export function createEmptyGamesStorageState(): GamesStorageState {
  return {
    version: 1,
    soundEnabled: false,
    mysteryDailyByDate: {},
    mysteryStats: {
      played: 0,
      won: 0,
      currentStreak: 0,
      maxStreak: 0,
      distribution: [0, 0, 0, 0, 0, 0],
      lastCompletedDate: null,
    },
    gridDailyByDate: {},
    gridStats: {
      played: 0,
      perfectGrids: 0,
      totalCellsSolved: 0,
      currentStreak: 0,
      maxStreak: 0,
      bestRarityScore: null,
      lastCompletedDate: null,
    },
    quinielaByDate: {},
    quinielaStats: {
      slipsSettled: 0,
      totalPicks: 0,
      correctPicks: 0,
      totalPoints: 0,
      keyGamesHit: 0,
      currentStreak: 0,
      maxStreak: 0,
      lastSettledDate: null,
    },
  };
}

function safeInt(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : fallback;
}

function sanitizeDistribution(raw: unknown): [number, number, number, number, number, number] {
  if (!Array.isArray(raw) || raw.length !== 6) return [0, 0, 0, 0, 0, 0];
  return [
    safeInt(raw[0]),
    safeInt(raw[1]),
    safeInt(raw[2]),
    safeInt(raw[3]),
    safeInt(raw[4]),
    safeInt(raw[5]),
  ];
}

function pruneDateRecordMap<T>(map: Record<string, T>, maxEntries = 45): Record<string, T> {
  const keys = Object.keys(map).sort();
  if (keys.length <= maxEntries) return map;
  const keep = keys.slice(keys.length - maxEntries);
  const out: Record<string, T> = {};
  for (const k of keep) {
    out[k] = map[k];
  }
  return out;
}

export function loadGamesStorageState(): GamesStorageState {
  const empty = createEmptyGamesStorageState();
  if (typeof window === 'undefined') return empty;
  try {
    const raw = localStorage.getItem(GAMES_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<GamesStorageState>;
    if (!parsed || typeof parsed !== 'object') return empty;

    const ms = parsed.mysteryStats;
    const gs = parsed.gridStats;
    const qs = parsed.quinielaStats;

    return {
      version: 1,
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : false,
      mysteryDailyByDate:
        parsed.mysteryDailyByDate && typeof parsed.mysteryDailyByDate === 'object'
          ? parsed.mysteryDailyByDate
          : {},
      mysteryStats: {
        played: safeInt(ms?.played),
        won: safeInt(ms?.won),
        currentStreak: safeInt(ms?.currentStreak),
        maxStreak: safeInt(ms?.maxStreak),
        distribution: sanitizeDistribution(ms?.distribution),
        lastCompletedDate:
          typeof ms?.lastCompletedDate === 'string' ? ms.lastCompletedDate : null,
      },
      gridDailyByDate:
        parsed.gridDailyByDate && typeof parsed.gridDailyByDate === 'object'
          ? parsed.gridDailyByDate
          : {},
      gridStats: {
        played: safeInt(gs?.played),
        perfectGrids: safeInt(gs?.perfectGrids),
        totalCellsSolved: safeInt(gs?.totalCellsSolved),
        currentStreak: safeInt(gs?.currentStreak),
        maxStreak: safeInt(gs?.maxStreak),
        bestRarityScore:
          typeof gs?.bestRarityScore === 'number' && Number.isFinite(gs.bestRarityScore)
            ? Math.round(gs.bestRarityScore)
            : null,
        lastCompletedDate:
          typeof gs?.lastCompletedDate === 'string' ? gs.lastCompletedDate : null,
      },
      quinielaByDate:
        parsed.quinielaByDate && typeof parsed.quinielaByDate === 'object'
          ? parsed.quinielaByDate
          : {},
      quinielaStats: {
        slipsSettled: safeInt(qs?.slipsSettled),
        totalPicks: safeInt(qs?.totalPicks),
        correctPicks: safeInt(qs?.correctPicks),
        totalPoints: safeInt(qs?.totalPoints),
        keyGamesHit: safeInt(qs?.keyGamesHit),
        currentStreak: safeInt(qs?.currentStreak),
        maxStreak: safeInt(qs?.maxStreak),
        lastSettledDate:
          typeof qs?.lastSettledDate === 'string' ? qs.lastSettledDate : null,
      },
    };
  } catch {
    return empty;
  }
}

export function saveGamesStorageState(state: GamesStorageState): void {
  if (typeof window === 'undefined') return;
  try {
    const pruned: GamesStorageState = {
      ...state,
      mysteryDailyByDate: pruneDateRecordMap(state.mysteryDailyByDate, 45),
      gridDailyByDate: pruneDateRecordMap(state.gridDailyByDate, 45),
      quinielaByDate: pruneDateRecordMap(state.quinielaByDate, 45),
    };
    localStorage.setItem(GAMES_STORAGE_KEY, JSON.stringify(pruned));
  } catch {
    // Ignore storage quota errors
  }
}

export function getGamesTodayIso(): string {
  return getEasternTodayIso();
}

export function areConsecutiveIsoDates(prevIso: string | null, currIso: string): boolean {
  if (!prevIso || prevIso.length !== 10 || currIso.length !== 10) return false;
  const a = Date.parse(`${prevIso}T00:00:00Z`);
  const b = Date.parse(`${currIso}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return false;
  const diffDays = Math.round((b - a) / 86400000);
  return diffDays === 1;
}

export function computeGlobalHubSummary(state: GamesStorageState, todayIso: string): {
  totalPoints: number;
  bestActiveStreak: number;
  dailyCompletedCount: number;
  dailyTotalCount: number;
  pendingDailyCount: number;
  mysteryDoneToday: boolean;
  gridDoneToday: boolean;
  quinielaPickedToday: boolean;
} {
  const mysteryRec = state.mysteryDailyByDate[todayIso];
  const gridRec = state.gridDailyByDate[todayIso];
  const mysteryDoneToday = Boolean(mysteryRec && mysteryRec.status !== 'in_progress');
  const gridDoneToday = Boolean(gridRec && gridRec.status === 'finished');
  const quinielaPickedToday = Object.values(state.quinielaByDate).some(
    (s) => s.dateIso >= todayIso && Object.keys(s.picks || {}).length > 0
  );

  // Points: Mystery wins (10 pts each) + Grid cells solved (2 pts each) + Quiniela points
  const mysteryPts = state.mysteryStats.won * 10;
  const gridPts = state.gridStats.totalCellsSolved * 2 + state.gridStats.perfectGrids * 5;
  const quinielaPts = state.quinielaStats.totalPoints;

  const bestActiveStreak = Math.max(
    state.mysteryStats.currentStreak,
    state.gridStats.currentStreak,
    state.quinielaStats.currentStreak
  );

  const dailyCompletedCount =
    (mysteryDoneToday ? 1 : 0) + (gridDoneToday ? 1 : 0) + (quinielaPickedToday ? 1 : 0);

  return {
    totalPoints: mysteryPts + gridPts + quinielaPts,
    bestActiveStreak,
    dailyCompletedCount,
    dailyTotalCount: 3,
    pendingDailyCount: Math.max(0, 3 - dailyCompletedCount),
    mysteryDoneToday,
    gridDoneToday,
    quinielaPickedToday,
  };
}
