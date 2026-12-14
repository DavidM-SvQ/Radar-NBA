import { describe, expect, it } from 'vitest';
import type { TeamGameLog, TeamSummary } from '../src/types/nba';
import {
  buildStandingsReport,
  computeBestOf7SeriesOdds,
  computePlayInOdds,
} from '../src/utils/standingsPlayoffsEngine';

function makeTeamGame(overrides: Partial<TeamGameLog>): TeamGameLog {
  return {
    eventId: overrides.eventId ?? 'g1',
    date: overrides.date ?? '2026-12-01',
    opponentAbbr: overrides.opponentAbbr ?? 'NYK',
    isHome: overrides.isHome ?? true,
    result: overrides.result ?? 'W',
    pointsFor: overrides.pointsFor ?? 118,
    pointsAgainst: overrides.pointsAgainst ?? 104,
    fga: 88,
    fgm: 44,
    fg3a: 36,
    fg3m: 14,
    fta: 20,
    ftm: 16,
    oreb: 10,
    dreb: 34,
    rebounds: 44,
    assists: 27,
    steals: 8,
    blocks: 5,
    tov: 12,
    poss: 98,
    offRtg: 120.4,
    defRtg: 106.1,
    netRtg: 14.3,
    pace: 98,
    seasonLabel: '2026-27',
    ...overrides,
  } as TeamGameLog;
}

function makeTeam(abbr: string, name: string, games: TeamGameLog[]): TeamSummary {
  const wins = games.filter((g) => g.result === 'W').length;
  const losses = games.length - wins;
  return {
    id: abbr,
    abbreviation: abbr,
    name,
    wins,
    losses,
    games,
  } as TeamSummary;
}

describe('standingsPlayoffsEngine', () => {
  const bosGames = [
    makeTeamGame({ eventId: 'e1', date: '2026-12-05', opponentAbbr: 'LAL', isHome: true, result: 'W', pointsFor: 122, pointsAgainst: 105 }),
    makeTeamGame({ eventId: 'e2', date: '2026-12-03', opponentAbbr: 'NYK', isHome: true, result: 'W', pointsFor: 118, pointsAgainst: 102 }),
    makeTeamGame({ eventId: 'e3', date: '2026-12-01', opponentAbbr: 'NYK', isHome: false, result: 'W', pointsFor: 115, pointsAgainst: 108 }),
  ];
  const nykGames = [
    makeTeamGame({ eventId: 'e4', date: '2026-12-05', opponentAbbr: 'SAS', isHome: false, result: 'W', pointsFor: 110, pointsAgainst: 104 }),
    makeTeamGame({ eventId: 'e2', date: '2026-12-03', opponentAbbr: 'BOS', isHome: false, result: 'L', pointsFor: 102, pointsAgainst: 118 }),
    makeTeamGame({ eventId: 'e3', date: '2026-12-01', opponentAbbr: 'BOS', isHome: true, result: 'L', pointsFor: 108, pointsAgainst: 115 }),
  ];
  const lalGames = [
    makeTeamGame({ eventId: 'e1', date: '2026-12-05', opponentAbbr: 'BOS', isHome: false, result: 'L', pointsFor: 105, pointsAgainst: 122 }),
    makeTeamGame({ eventId: 'e5', date: '2026-12-02', opponentAbbr: 'SAS', isHome: true, result: 'W', pointsFor: 114, pointsAgainst: 109 }),
  ];
  const sasGames = [
    makeTeamGame({ eventId: 'e4', date: '2026-12-05', opponentAbbr: 'NYK', isHome: true, result: 'L', pointsFor: 104, pointsAgainst: 110 }),
    makeTeamGame({ eventId: 'e5', date: '2026-12-02', opponentAbbr: 'LAL', isHome: false, result: 'L', pointsFor: 109, pointsAgainst: 114 }),
  ];

  const teams = [
    makeTeam('BOS', 'Boston Celtics', bosGames),
    makeTeam('NYK', 'New York Knicks', nykGames),
    makeTeam('LAL', 'Los Angeles Lakers', lalGames),
    makeTeam('SAS', 'San Antonio Spurs', sasGames),
  ];

  it('builds conference standings, GB, streaks, H2H, and interconference splits accurately', () => {
    const report = buildStandingsReport(teams, '2026-27');

    expect(report.east.map((r) => r.abbr)).toEqual(['BOS', 'NYK']);
    expect(report.west.map((r) => r.abbr)).toEqual(['LAL', 'SAS']);

    const bos = report.byAbbr.BOS;
    const nyk = report.byAbbr.NYK;
    expect(bos.wins).toBe(3);
    expect(bos.losses).toBe(0);
    expect(bos.gbLabel).toBe('—');
    expect(bos.streakCode).toBe('V3');
    expect(nyk.gb).toBe(2);
    expect(nyk.gbLabel).toBe('2.0');

    expect(report.h2hMap.BOS.NYK.wins).toBe(2);
    expect(report.h2hMap.BOS.NYK.losses).toBe(0);

    // Interconference: BOS beat LAL, NYK beat SAS -> East 2-0 vs West
    expect(report.interconference.eastWins).toBe(2);
    expect(report.interconference.westWins).toBe(0);
    expect(report.interconference.eastWinPct).toBe(1);
  });

  it('supports Last-N partial window filtering cleanly', () => {
    const full = buildStandingsReport(teams, '2026-27');
    const last1 = buildStandingsReport(teams, '2026-27', { mode: 'lastN', lastN: 1 }, full);

    expect(last1.windowMeta.isPartial).toBe(true);
    expect(last1.windowMeta.lastN).toBe(1);
    expect(last1.byAbbr.NYK.wins).toBe(1);
    expect(last1.byAbbr.NYK.losses).toBe(0);
    expect(last1.byAbbr.BOS.gp).toBe(1);
  });

  it('computes calibrated Play-In and Best-of-7 series probabilities summing to 100%', () => {
    const report = buildStandingsReport(teams, '2026-27');
    const bos = report.byAbbr.BOS;
    const sas = report.byAbbr.SAS;

    const playIn = computePlayInOdds(bos, sas, report.h2hMap);
    expect(playIn.homeWinProb + playIn.awayWinProb).toBe(100);
    expect(playIn.projectedWinnerAbbr).toBe('BOS');
    expect(playIn.homeWinProb).toBeGreaterThan(60);

    const bo7 = computeBestOf7SeriesOdds(bos, sas, report.h2hMap);
    expect(bo7.highWinProb + bo7.lowWinProb).toBe(100);
    expect(bo7.highWinProb).toBeGreaterThan(playIn.homeWinProb); // Longer series amplifies stronger favorite
    expect(bo7.projectedWinnerAbbr).toBe('BOS');
    expect(['4-0', '4-1', '4-2', '4-3']).toContain(bo7.projectedSeriesScore);
  });
});
