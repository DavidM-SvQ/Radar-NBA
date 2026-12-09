import type {
  InjuriesRotationPayload,
  PlayerSummary,
  ScoreboardGame,
  TeamSummary,
} from '../types/nba';
import {
  areConsecutiveIsoDates,
  type GamesStorageState,
  type QuinielaGameSnapshot,
  type QuinielaSlipRecord,
} from './gamesStorage';
import {
  buildNextDaySlatePreview,
  type MatchupTacticalPreview,
  type NextDaySlatePreview,
} from './matchupPreviewEngine';

export interface QuinielaSlateModel {
  slate: NextDaySlatePreview;
  keyGameId: string | null;
  games: Array<{
    preview: MatchupTacticalPreview;
    isKeyGame: boolean;
    pointsIfHit: number;
  }>;
}

export function buildQuinielaSlate(params: {
  teams: TeamSummary[];
  players: PlayerSummary[];
  scoreboard?: ScoreboardGame[];
  injuriesData?: InjuriesRotationPayload | null;
  keyGameBonus: number;
}): QuinielaSlateModel | null {
  const { teams, players, scoreboard = [], injuriesData = null, keyGameBonus } = params;
  const slate = buildNextDaySlatePreview({
    teams,
    players,
    scoreboard,
    injuriesData,
  });
  if (!slate || slate.games.length === 0) return null;

  // Pick 1 Partido Clave: highest combination of appealScore and closeness (tightest win prob)
  let keyGameId: string | null = null;
  let bestScore = -1;
  for (const g of slate.games) {
    const closeness = 100 - Math.abs(g.thermometer.homeWinProb - 50) * 2;
    const combined = g.appealScore * 0.65 + closeness * 0.35;
    if (combined > bestScore) {
      bestScore = combined;
      keyGameId = g.gameId;
    }
  }

  const orderedGames = [...slate.games].sort((a, b) => {
    if (a.gameId === keyGameId) return -1;
    if (b.gameId === keyGameId) return 1;
    return (a.dateTimeUtc || '').localeCompare(b.dateTimeUtc || '');
  });

  return {
    slate,
    keyGameId,
    games: orderedGames.map((g) => ({
      preview: g,
      isKeyGame: g.gameId === keyGameId,
      pointsIfHit: g.gameId === keyGameId ? 1 + keyGameBonus : 1,
    })),
  };
}

export function buildQuinielaSnapshots(model: QuinielaSlateModel): QuinielaGameSnapshot[] {
  return model.games.map(({ preview, isKeyGame }) => ({
    gameId: preview.gameId,
    awayAbbr: preview.away.abbr,
    homeAbbr: preview.home.abbr,
    isKeyGame,
    tipoffEs: preview.tipoffEs,
    favoriteAbbr: preview.thermometer.favoriteAbbr,
    homeWinProb: preview.thermometer.homeWinProb,
  }));
}

interface CompletedGameResult {
  gameId: string;
  dateIso: string;
  awayAbbr: string;
  homeAbbr: string;
  awayScore: number;
  homeScore: number;
  winnerAbbr: string;
}

function indexCompletedGames(
  teams: TeamSummary[],
  scoreboard: ScoreboardGame[]
): {
  byGameId: Map<string, CompletedGameResult>;
  byDatePair: Map<string, CompletedGameResult>;
} {
  const byGameId = new Map<string, CompletedGameResult>();
  const byDatePair = new Map<string, CompletedGameResult>();

  const register = (res: CompletedGameResult) => {
    if (res.gameId) byGameId.set(res.gameId, res);
    if (res.dateIso && res.awayAbbr && res.homeAbbr) {
      byDatePair.set(`${res.dateIso}|${res.awayAbbr}|${res.homeAbbr}`, res);
    }
  };

  for (const t of teams) {
    const abbr = t.abbreviation.toUpperCase();
    for (const g of t.games || []) {
      if (!g.isHome) continue;
      const opp = (g.opponentAbbr || '').toUpperCase();
      if (!opp) continue;
      const homeScore = Number(g.pointsFor || 0);
      const awayScore = Number(g.pointsAgainst || 0);
      if (homeScore <= 0 && awayScore <= 0) continue;
      const winnerAbbr = homeScore >= awayScore ? abbr : opp;
      register({
        gameId: String(g.eventId || ''),
        dateIso: String(g.date || '').slice(0, 10),
        awayAbbr: opp,
        homeAbbr: abbr,
        awayScore,
        homeScore,
        winnerAbbr,
      });
    }
  }

  for (const sb of scoreboard || []) {
    if (!sb.isCompleted) continue;
    const awayAbbr = (sb.awayAbbr || '').toUpperCase();
    const homeAbbr = (sb.homeAbbr || '').toUpperCase();
    if (!awayAbbr || !homeAbbr) continue;
    const winnerAbbr = sb.homeScore >= sb.awayScore ? homeAbbr : awayAbbr;
    register({
      gameId: String(sb.id || ''),
      dateIso: String(sb.date || '').slice(0, 10),
      awayAbbr,
      homeAbbr,
      awayScore: sb.awayScore,
      homeScore: sb.homeScore,
      winnerAbbr,
    });
  }

  return { byGameId, byDatePair };
}

/**
 * Idempotently settles any unsettled Quiniela slips whose NBA games are finished.
 * Returns updated storage state + count of newly settled slips.
 */
export function settlePendingQuinielaSlips(
  state: GamesStorageState,
  teams: TeamSummary[],
  scoreboard: ScoreboardGame[]
): { nextState: GamesStorageState; settledNow: number } {
  const slips = state.quinielaByDate;
  const pendingDates = Object.keys(slips)
    .filter((d) => !slips[d].settled && Object.keys(slips[d].picks || {}).length > 0)
    .sort();

  if (pendingDates.length === 0) {
    return { nextState: state, settledNow: 0 };
  }

  const { byGameId, byDatePair } = indexCompletedGames(teams, scoreboard);
  let settledNow = 0;
  const nextSlips: Record<string, QuinielaSlipRecord> = { ...slips };
  let stats = { ...state.quinielaStats };

  for (const dateIso of pendingDates) {
    const slip = slips[dateIso];
    const pickedGameIds = Object.keys(slip.picks || {});
    if (pickedGameIds.length === 0) continue;

    const resultsByGameId: NonNullable<QuinielaSlipRecord['resultsByGameId']> = {};
    let resolvedCount = 0;
    let correctCount = 0;
    let pointsEarned = 0;
    let keyGameHit = false;

    for (const gameId of pickedGameIds) {
      const snap = slip.games.find((g) => g.gameId === gameId);
      const found =
        byGameId.get(gameId) ||
        (snap
          ? byDatePair.get(`${dateIso}|${snap.awayAbbr}|${snap.homeAbbr}`)
          : undefined);

      if (!found) continue;
      resolvedCount += 1;
      const pickedAbbr = (slip.picks[gameId] || '').toUpperCase();
      const hit = pickedAbbr === found.winnerAbbr;
      if (hit) {
        correctCount += 1;
        const isKey = gameId === slip.keyGameId || Boolean(snap?.isKeyGame);
        pointsEarned += isKey ? 1 + (slip.keyGameBonus || 2) : 1;
        if (isKey) keyGameHit = true;
      }
      resultsByGameId[gameId] = {
        winnerAbbr: found.winnerAbbr,
        awayScore: found.awayScore,
        homeScore: found.homeScore,
        hit,
      };
    }

    // Settle once all picked games for that date have final results
    if (resolvedCount < pickedGameIds.length) continue;

    nextSlips[dateIso] = {
      ...slip,
      settled: true,
      settledAt: Date.now(),
      correctCount,
      totalGames: pickedGameIds.length,
      pointsEarned,
      keyGameHit,
      resultsByGameId,
    };

    const pct = pickedGameIds.length > 0 ? correctCount / pickedGameIds.length : 0;
    const keepsStreak = pct >= 0.5 || keyGameHit;

    let nextStreak = stats.currentStreak;
    if (keepsStreak) {
      if (!stats.lastSettledDate || areConsecutiveIsoDates(stats.lastSettledDate, dateIso)) {
        nextStreak = stats.currentStreak + 1;
      } else {
        // NBA off-days happen; if gap <= 3 days between slates, keep streak rolling
        const gapDays = Math.round(
          (Date.parse(`${dateIso}T00:00:00Z`) -
            Date.parse(`${stats.lastSettledDate}T00:00:00Z`)) /
            86400000
        );
        nextStreak = gapDays > 0 && gapDays <= 3 ? stats.currentStreak + 1 : 1;
      }
    } else {
      nextStreak = 0;
    }

    stats = {
      slipsSettled: stats.slipsSettled + 1,
      totalPicks: stats.totalPicks + pickedGameIds.length,
      correctPicks: stats.correctPicks + correctCount,
      totalPoints: stats.totalPoints + pointsEarned,
      keyGamesHit: stats.keyGamesHit + (keyGameHit ? 1 : 0),
      currentStreak: nextStreak,
      maxStreak: Math.max(stats.maxStreak, nextStreak),
      lastSettledDate: dateIso,
    };
    settledNow += 1;
  }

  if (settledNow === 0) {
    return { nextState: state, settledNow: 0 };
  }

  return {
    nextState: {
      ...state,
      quinielaByDate: nextSlips,
      quinielaStats: stats,
    },
    settledNow,
  };
}
