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

export interface ContractDraftDailyRecord {
  dateIso: string;
  seedKey: string;
  answers: Array<{ questionId: string; selectedIdx: number; correct: boolean }>;
  status: 'in_progress' | 'finished';
  score: number;
  total: number;
  updatedAt: number;
}

export interface ContractDraftStats {
  played: number;
  totalCorrect: number;
  totalQuestions: number;
  perfectRuns: number;
  currentStreak: number;
  maxStreak: number;
  lastCompletedDate: string | null;
}

export interface BlindShotDailyRecord {
  dateIso: string;
  targetPlayerId: string;
  guesses: string[];
  status: GamePlayStatus;
  updatedAt: number;
}

export interface BlindShotStats {
  played: number;
  won: number;
  currentStreak: number;
  maxStreak: number;
  lastCompletedDate: string | null;
}

export interface HigherLowerStats {
  gamesPlayed: number;
  bestStreak: number;
  totalCorrect: number;
  lastPlayedDate: string | null;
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
  contractDraftDailyByDate: Record<string, ContractDraftDailyRecord>;
  contractDraftStats: ContractDraftStats;
  blindShotDailyByDate: Record<string, BlindShotDailyRecord>;
  blindShotStats: BlindShotStats;
  higherLowerStats: HigherLowerStats;
}

export interface LocalGameBadge {
  id: string;
  title: string;
  description: string;
  icon: string;
  tier: 'bronze' | 'silver' | 'gold' | 'emerald';
  unlocked: boolean;
  progressText: string;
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
    contractDraftDailyByDate: {},
    contractDraftStats: {
      played: 0,
      totalCorrect: 0,
      totalQuestions: 0,
      perfectRuns: 0,
      currentStreak: 0,
      maxStreak: 0,
      lastCompletedDate: null,
    },
    blindShotDailyByDate: {},
    blindShotStats: {
      played: 0,
      won: 0,
      currentStreak: 0,
      maxStreak: 0,
      lastCompletedDate: null,
    },
    higherLowerStats: {
      gamesPlayed: 0,
      bestStreak: 0,
      totalCorrect: 0,
      lastPlayedDate: null,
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
    const cds = parsed.contractDraftStats;
    const bss = parsed.blindShotStats;
    const hls = parsed.higherLowerStats;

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
      contractDraftDailyByDate:
        parsed.contractDraftDailyByDate && typeof parsed.contractDraftDailyByDate === 'object'
          ? parsed.contractDraftDailyByDate
          : {},
      contractDraftStats: {
        played: safeInt(cds?.played),
        totalCorrect: safeInt(cds?.totalCorrect),
        totalQuestions: safeInt(cds?.totalQuestions),
        perfectRuns: safeInt(cds?.perfectRuns),
        currentStreak: safeInt(cds?.currentStreak),
        maxStreak: safeInt(cds?.maxStreak),
        lastCompletedDate:
          typeof cds?.lastCompletedDate === 'string' ? cds.lastCompletedDate : null,
      },
      blindShotDailyByDate:
        parsed.blindShotDailyByDate && typeof parsed.blindShotDailyByDate === 'object'
          ? parsed.blindShotDailyByDate
          : {},
      blindShotStats: {
        played: safeInt(bss?.played),
        won: safeInt(bss?.won),
        currentStreak: safeInt(bss?.currentStreak),
        maxStreak: safeInt(bss?.maxStreak),
        lastCompletedDate:
          typeof bss?.lastCompletedDate === 'string' ? bss.lastCompletedDate : null,
      },
      higherLowerStats: {
        gamesPlayed: safeInt(hls?.gamesPlayed),
        bestStreak: safeInt(hls?.bestStreak),
        totalCorrect: safeInt(hls?.totalCorrect),
        lastPlayedDate: typeof hls?.lastPlayedDate === 'string' ? hls.lastPlayedDate : null,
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
      contractDraftDailyByDate: pruneDateRecordMap(state.contractDraftDailyByDate, 45),
      blindShotDailyByDate: pruneDateRecordMap(state.blindShotDailyByDate, 45),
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

export function evaluateLocalGameBadges(state: GamesStorageState): LocalGameBadge[] {
  const totalGamesPlayed =
    state.mysteryStats.played +
    state.gridStats.played +
    state.quinielaStats.slipsSettled +
    state.contractDraftStats.played +
    state.blindShotStats.played +
    state.higherLowerStats.gamesPlayed;

  const modesTouched =
    (state.mysteryStats.played > 0 ? 1 : 0) +
    (state.gridStats.played > 0 ? 1 : 0) +
    (state.quinielaStats.slipsSettled > 0 || Object.keys(state.quinielaByDate).length > 0 ? 1 : 0) +
    (state.contractDraftStats.played > 0 ? 1 : 0) +
    (state.blindShotStats.played > 0 ? 1 : 0) +
    (state.higherLowerStats.gamesPlayed > 0 ? 1 : 0);

  const fastMysteryWins =
    (state.mysteryStats.distribution[0] || 0) + (state.mysteryStats.distribution[1] || 0);

  const maxDailyStreak = Math.max(
    state.mysteryStats.maxStreak,
    state.gridStats.maxStreak,
    state.quinielaStats.maxStreak,
    state.contractDraftStats.maxStreak,
    state.blindShotStats.maxStreak
  );

  return [
    {
      id: 'first_tipoff',
      title: 'Salto Inicial',
      description: 'Completa tu primera partida en cualquier modo de RadarNBA Juegos.',
      icon: '🏀',
      tier: 'bronze',
      unlocked: totalGamesPlayed >= 1,
      progressText: `${Math.min(1, totalGamesPlayed)}/1`,
    },
    {
      id: 'mystery_sniper',
      title: 'Francotirador Scout',
      description: 'Acierta «¿Quién es el Jugador?» en 2 intentos o menos.',
      icon: '🎯',
      tier: 'gold',
      unlocked: fastMysteryWins >= 1,
      progressText: fastMysteryWins >= 1 ? `${fastMysteryWins} acierto${fastMysteryWins > 1 ? 's' : ''}` : '0/1',
    },
    {
      id: 'grid_perfect',
      title: 'Arquitecto 9/9',
      description: 'Completa una Rejilla NBA 3×3 perfecta (9 de 9 casillas).',
      icon: '🟩',
      tier: 'emerald',
      unlocked: state.gridStats.perfectGrids >= 1,
      progressText: `${state.gridStats.perfectGrids}/1`,
    },
    {
      id: 'grid_rarity_master',
      title: 'Cazador de Joyas',
      description: 'Consigue una Rareza ≤ 160 en una Rejilla 3×3 perfecta.',
      icon: '💎',
      tier: 'gold',
      unlocked:
        state.gridStats.bestRarityScore !== null && state.gridStats.bestRarityScore <= 160,
      progressText:
        state.gridStats.bestRarityScore !== null
          ? `Mejor: ${state.gridStats.bestRarityScore}`
          : 'Meta ≤160',
    },
    {
      id: 'gm_cba',
      title: 'Directivo CBA',
      description: 'Logra un 5/5 perfecto en «Adivina el Contrato / Draft».',
      icon: '💼',
      tier: 'gold',
      unlocked: state.contractDraftStats.perfectRuns >= 1,
      progressText: `${state.contractDraftStats.perfectRuns}/1`,
    },
    {
      id: 'blind_shooter',
      title: 'Ojo Clínico',
      description: 'Adivina el jugador en «Mapa de Tiro a Ciegas».',
      icon: '🗺️',
      tier: 'silver',
      unlocked: state.blindShotStats.won >= 1,
      progressText: `${state.blindShotStats.won}/1`,
    },
    {
      id: 'hl_on_fire',
      title: 'En Llamas (10+)',
      description: 'Encadena una racha de 10 o más aciertos en «Mayor o Menor».',
      icon: '🔥',
      tier: 'gold',
      unlocked: state.higherLowerStats.bestStreak >= 10,
      progressText: `${Math.min(10, state.higherLowerStats.bestStreak)}/10`,
    },
    {
      id: 'quiniela_oracle',
      title: 'Oráculo Clave',
      description: 'Acierta al menos un Partido Clave en la Quiniela NBA.',
      icon: '🔮',
      tier: 'silver',
      unlocked: state.quinielaStats.keyGamesHit >= 1,
      progressText: `${state.quinielaStats.keyGamesHit}/1`,
    },
    {
      id: 'streak_5',
      title: 'Racha 5 Días',
      description: 'Alcanza una racha diaria de 5 días seguidos en cualquier modo.',
      icon: '⚡',
      tier: 'emerald',
      unlocked: maxDailyStreak >= 5,
      progressText: `${Math.min(5, maxDailyStreak)}/5 días`,
    },
    {
      id: 'all_rounder',
      title: 'Todoterreno NBA',
      description: 'Prueba al menos 4 modos distintos del Hub de Juegos.',
      icon: '🏆',
      tier: 'silver',
      unlocked: modesTouched >= 4,
      progressText: `${Math.min(4, modesTouched)}/4 modos`,
    },
  ];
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
  contractDraftDoneToday: boolean;
  blindShotDoneToday: boolean;
  badgesUnlocked: number;
  badgesTotal: number;
} {
  const mysteryRec = state.mysteryDailyByDate[todayIso];
  const gridRec = state.gridDailyByDate[todayIso];
  const cdRec = state.contractDraftDailyByDate[todayIso];
  const bsRec = state.blindShotDailyByDate[todayIso];

  const mysteryDoneToday = Boolean(mysteryRec && mysteryRec.status !== 'in_progress');
  const gridDoneToday = Boolean(gridRec && gridRec.status === 'finished');
  const quinielaPickedToday = Object.values(state.quinielaByDate).some(
    (s) => s.dateIso >= todayIso && Object.keys(s.picks || {}).length > 0
  );
  const contractDraftDoneToday = Boolean(cdRec && cdRec.status === 'finished');
  const blindShotDoneToday = Boolean(bsRec && bsRec.status !== 'in_progress');

  // Points across all 6 modes
  const mysteryPts = state.mysteryStats.won * 10;
  const gridPts = state.gridStats.totalCellsSolved * 2 + state.gridStats.perfectGrids * 5;
  const quinielaPts = state.quinielaStats.totalPoints;
  const contractDraftPts =
    state.contractDraftStats.totalCorrect * 2 + state.contractDraftStats.perfectRuns * 5;
  const blindShotPts = state.blindShotStats.won * 10;
  const higherLowerPts = state.higherLowerStats.totalCorrect;

  const bestActiveStreak = Math.max(
    state.mysteryStats.currentStreak,
    state.gridStats.currentStreak,
    state.quinielaStats.currentStreak,
    state.contractDraftStats.currentStreak,
    state.blindShotStats.currentStreak
  );

  const dailyCompletedCount =
    (mysteryDoneToday ? 1 : 0) +
    (gridDoneToday ? 1 : 0) +
    (quinielaPickedToday ? 1 : 0) +
    (contractDraftDoneToday ? 1 : 0) +
    (blindShotDoneToday ? 1 : 0);

  const badges = evaluateLocalGameBadges(state);
  const badgesUnlocked = badges.filter((b) => b.unlocked).length;

  return {
    totalPoints:
      mysteryPts + gridPts + quinielaPts + contractDraftPts + blindShotPts + higherLowerPts,
    bestActiveStreak,
    dailyCompletedCount,
    dailyTotalCount: 5,
    pendingDailyCount: Math.max(0, 5 - dailyCompletedCount),
    mysteryDoneToday,
    gridDoneToday,
    quinielaPickedToday,
    contractDraftDoneToday,
    blindShotDoneToday,
    badgesUnlocked,
    badgesTotal: badges.length,
  };
}

export function buildDailyHubWordleShareText(
  state: GamesStorageState,
  todayIso: string
): string {
  const summary = computeGlobalHubSummary(state, todayIso);
  const lines: string[] = [
    `RadarNBA · Juegos Diarios (${todayIso})`,
    `Completados: ${summary.dailyCompletedCount}/${summary.dailyTotalCount} · ${summary.totalPoints} pts · ${summary.badgesUnlocked}/${summary.badgesTotal} insignias`,
    '',
  ];

  const m = state.mysteryDailyByDate[todayIso];
  lines.push(
    `❓ Jugador Misterioso: ${
      m && m.status === 'won'
        ? `🟩 ${m.guesses.length}/6`
        : m && m.status === 'lost'
        ? '🟥 X/6'
        : '⬜ Pendiente'
    }`
  );

  const g = state.gridDailyByDate[todayIso];
  if (g && g.status === 'finished') {
    const solved = Object.keys(g.cells || {}).length;
    lines.push(`🧩 Rejilla 3×3: ${solved === 9 ? '🟩' : '🟨'} ${solved}/9`);
  } else {
    lines.push('🧩 Rejilla 3×3: ⬜ Pendiente');
  }

  const cd = state.contractDraftDailyByDate[todayIso];
  if (cd && cd.status === 'finished') {
    const emojis = cd.answers.map((a) => (a.correct ? '🟩' : '🟥')).join('');
    lines.push(`💼 Contrato/Draft: ${emojis} (${cd.score}/${cd.total})`);
  } else {
    lines.push('💼 Contrato/Draft: ⬜ Pendiente');
  }

  const bs = state.blindShotDailyByDate[todayIso];
  lines.push(
    `🎯 Tiro a Ciegas: ${
      bs && bs.status === 'won'
        ? `🟩 ${bs.guesses.length}/5`
        : bs && bs.status === 'lost'
        ? '🟥 X/5'
        : '⬜ Pendiente'
    }`
  );

  if (state.higherLowerStats.bestStreak > 0) {
    lines.push(`🔥 Mayor o Menor · Récord: ${state.higherLowerStats.bestStreak}`);
  }

  return lines.join('\n');
}
