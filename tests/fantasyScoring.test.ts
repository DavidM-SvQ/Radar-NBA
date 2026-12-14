import { describe, expect, it } from 'vitest';
import type { FantasyExcludedGame, PlayerGameLog, PlayerSummary } from '../src/types/nba';
import {
  OFFICIAL_LEAGUE_RULES,
  computeOfficialGameFpts,
  computeOfficialGameFptsBreakdown,
  computePlayerOfficialFantasyStats,
  formatFptsExact,
  isFantasyGameExcluded,
} from '../src/utils/fantasyScoring';
import { getActiveNbaSeasonLabel } from '../src/utils/staticSchedule';

function makeGame(overrides: Partial<PlayerGameLog> = {}): PlayerGameLog {
  const activeSeason = getActiveNbaSeasonLabel();
  return {
    eventId: '0022600001',
    date: '2026-12-10',
    opponentAbbr: 'BOS',
    opponentName: 'Boston Celtics',
    isHome: true,
    result: 'W',
    minutes: 34,
    points: 25,
    rebounds: 8,
    oreb: 2,
    dreb: 6,
    assists: 6,
    steals: 2,
    blocks: 1,
    stocks: 3,
    turnovers: 3,
    fouls: 2,
    plusMinus: 7,
    fgm: 9,
    fga: 17,
    fg3m: 3,
    fg3a: 7,
    ftm: 4,
    fta: 5,
    tsPct: 65.1,
    efgPct: 61.8,
    usgEst: 28.4,
    gameScore: 22.5,
    restDays: 1,
    isBackToBack: false,
    seasonLabel: activeSeason,
    ...overrides,
  } as unknown as PlayerGameLog;
}

function makePlayer(games: PlayerGameLog[]): PlayerSummary {
  return {
    id: '203999',
    name: 'Test Star',
    shortName: 'T. Star',
    teamId: '1610612743',
    teamAbbr: 'DEN',
    teamName: 'Denver Nuggets',
    position: 'C',
    gamesPlayed: games.length,
    games,
  } as PlayerSummary;
}

describe('fantasyScoring engine', () => {
  it('calculates exact official FPTS breakdown including quarter-point DREB and 3PMI bonus', () => {
    const game = makeGame({
      fgm: 10,
      fga: 18, // 8 misses -> -8
      ftm: 5,
      fta: 6, // 1 miss -> -1
      fg3m: 3,
      fg3a: 7, // 4 misses -> +2
      oreb: 2, // +3
      dreb: 7, // +5.25
      assists: 8, // +12
      steals: 2, // +5
      blocks: 1, // +2.5
      turnovers: 3, // -6
    });

    const b = computeOfficialGameFptsBreakdown(game, 0);
    // 20 - 8 + 5 - 1 + 3 + 2 + 3 + 5.25 + 12 + 5 + 2.5 - 6 = 42.75
    expect(b.fgmi).toBe(8);
    expect(b.ftmi).toBe(1);
    expect(b.fg3mi).toBe(4);
    expect(b.drebPts).toBe(5.25);
    expect(b.totalFpts).toBe(42.75);
    expect(computeOfficialGameFpts(game)).toBe(42.75);

    const withEjection = computeOfficialGameFpts(game, 1);
    expect(withEjection).toBe(42.75 + OFFICIAL_LEAGUE_RULES.weights.ej);
  });

  it('clamps invalid negative or inconsistent attempt counts safely', () => {
    const weird = makeGame({
      fgm: 5,
      fga: 3, // fewer FGA than FGM should clamp fgmi to 0
      ftm: 2,
      fta: 0,
      fg3m: 1,
      fg3a: 0,
      oreb: -2,
      dreb: 0,
      assists: 0,
      steals: 0,
      blocks: 0,
      turnovers: 0,
    });
    const b = computeOfficialGameFptsBreakdown(weird);
    expect(b.fgmi).toBe(0);
    expect(b.ftmi).toBe(0);
    expect(b.fg3mi).toBe(0);
    expect(b.oreb).toBe(0);
    expect(b.totalFpts).toBe(13); // 5*2 + 2*1 + 1*1
  });

  it('formats quarter-point FPTS totals cleanly', () => {
    expect(formatFptsExact(147)).toBe('147');
    expect(formatFptsExact(37.5)).toBe('37.5');
    expect(formatFptsExact(140.75)).toBe('140.75');
    expect(formatFptsExact(21.2500001)).toBe('21.25');
  });

  it('excludes NBA Cup Final games from season FPTS totals and applies corrections + ejections', () => {
    const activeSeason = getActiveNbaSeasonLabel();
    const regularGame = makeGame({ eventId: '0022601001', date: '2026-12-10', seasonLabel: activeSeason });
    const cupFinalGame = makeGame({
      eventId: '0062600001',
      date: '2026-12-15',
      fgm: 15,
      fga: 20,
      seasonLabel: activeSeason,
    });
    const priorSeasonGame = makeGame({
      eventId: '0022500999',
      date: '2026-03-10',
      seasonLabel: '2025-26',
    });

    const excludedGames: Record<string, FantasyExcludedGame> = {
      '0062600001': {
        eventId: '0062600001',
        date: '2026-12-15',
        reason: 'Final NBA Cup (no computa)',
      },
    };

    expect(isFantasyGameExcluded('0062600001', excludedGames)).toBe(true);
    expect(isFantasyGameExcluded('0022601001', excludedGames)).toBe(false);

    const player = makePlayer([cupFinalGame, regularGame, priorSeasonGame]);
    const baseSingle = computeOfficialGameFpts(regularGame);

    const stats = computePlayerOfficialFantasyStats(
      player,
      1, // 1 season ejection (-5)
      { '203999:0022601001': { fptsDelta: 1.5, reason: 'Stat correction' } },
      excludedGames
    );

    expect(stats.currentSeasonGamesPlayed).toBe(2);
    expect(stats.gamesPlayed).toBe(1);
    expect(stats.seasonTotalFpts).toBe(Math.round((baseSingle + 1.5 - 5) * 100) / 100);
  });
});
