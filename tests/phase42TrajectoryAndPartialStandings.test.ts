import { describe, expect, it } from 'vitest';
import type {
  CareerSeasonLine,
  PlayerCareerBucket,
  PlayerCareerProfile,
  PlayerSummary,
  TeamGameLog,
  TeamSummary,
} from '../src/types/nba';
import {
  buildCareerTrajectoryComparison,
  buildTrajectoryPresets,
  computeSeasonAge,
  consolidateCareerSeasons,
} from '../src/utils/careerTrajectoryEngine';
import {
  buildStandingsReport,
  getAllStarCutoffDate,
} from '../src/utils/standingsPlayoffsEngine';

function makeSeasonLine(
  season: string,
  teamAbbr: string,
  gp: number,
  ptsPg: number,
  rebPg: number,
  astPg: number,
  tsPct: number,
  gmScPg: number,
  fg3mPerGame = 2
): CareerSeasonLine {
  const pts = Math.round(gp * ptsPg);
  const reb = Math.round(gp * rebPg);
  const ast = Math.round(gp * astPg);
  const fg3m = Math.round(gp * fg3mPerGame);
  const fga = Math.max(1, Math.round(pts / 1.15));
  const fgm = Math.round(fga * 0.49);
  const fta = Math.round(gp * 5);
  const ftm = Math.round(fta * 0.82);
  return {
    season,
    teamAbbr,
    gp,
    wins: Math.round(gp * 0.6),
    losses: gp - Math.round(gp * 0.6),
    min: gp * 34,
    pts,
    reb,
    oreb: Math.round(reb * 0.2),
    dreb: reb - Math.round(reb * 0.2),
    ast,
    stl: Math.round(gp * 1.2),
    blk: Math.round(gp * 0.8),
    tov: Math.round(gp * 2.8),
    pf: Math.round(gp * 2.2),
    fgm,
    fga,
    fg3m,
    fg3a: Math.round(fg3m * 2.6),
    ftm,
    fta,
    plusMinus: Math.round(gp * 4),
    dd2: Math.round(gp * 0.4),
    td3: Math.round(gp * 0.1),
    minPg: 34,
    ptsPg,
    rebPg,
    astPg,
    stlPg: 1.2,
    blkPg: 0.8,
    tovPg: 2.8,
    fgPct: 49,
    fg3Pct: 38,
    ftPct: 82,
    tsPct,
    efgPct: 56,
    gmScPg,
  };
}

function makeBucket(seasons: CareerSeasonLine[]): PlayerCareerBucket {
  const gp = seasons.reduce((s, x) => s + x.gp, 0);
  const pts = seasons.reduce((s, x) => s + x.pts, 0);
  const reb = seasons.reduce((s, x) => s + x.reb, 0);
  const ast = seasons.reduce((s, x) => s + x.ast, 0);
  return {
    seasons,
    totals: {
      seasonsCount: seasons.length,
      gp,
      wins: seasons.reduce((s, x) => s + x.wins, 0),
      losses: seasons.reduce((s, x) => s + x.losses, 0),
      min: seasons.reduce((s, x) => s + x.min, 0),
      pts,
      reb,
      oreb: seasons.reduce((s, x) => s + x.oreb, 0),
      dreb: seasons.reduce((s, x) => s + x.dreb, 0),
      ast,
      stl: 0,
      blk: 0,
      tov: 0,
      fgm: 0,
      fga: 0,
      fg3m: seasons.reduce((s, x) => s + x.fg3m, 0),
      fg3a: 0,
      ftm: 0,
      fta: 0,
      dd2: 0,
      td3: 0,
    },
    averages: {
      minPg: 34,
      ptsPg: gp > 0 ? pts / gp : 0,
      rebPg: gp > 0 ? reb / gp : 0,
      astPg: gp > 0 ? ast / gp : 0,
      stlPg: 1,
      blkPg: 1,
      tovPg: 2.5,
      fgPct: 49,
      fg3Pct: 38,
      ftPct: 82,
      tsPct: 61,
      efgPct: 56,
      gmScPg: 22,
      winPct: 0.6,
    },
    peakSeason: seasons[seasons.length - 1] ?? null,
    careerHighs: {
      pts: null,
      reb: null,
      ast: null,
      fg3m: null,
      stl: null,
      blk: null,
      min: null,
      fgm: null,
      ftm: null,
      pra: null,
      gameScore: null,
    },
  };
}

function makeCareerProfile(
  playerId: string,
  name: string,
  teamAbbr: string,
  regular: CareerSeasonLine[],
  playoffs: CareerSeasonLine[] = []
): PlayerCareerProfile {
  return {
    playerId,
    name,
    currentTeamAbbr: teamAbbr,
    position: 'F',
    rookieSeason: regular[0]?.season ?? '2020-21',
    latestSeason: regular[regular.length - 1]?.season ?? '2026-27',
    seasonsPlayed: regular.length,
    generatedAt: '2026-12-19T00:00:00Z',
    regular: makeBucket(regular),
    playoffs: makeBucket(playoffs),
  };
}

function makeTeamGame(
  eventId: string,
  date: string,
  opponentAbbr: string,
  isHome: boolean,
  pointsFor: number,
  pointsAgainst: number
): TeamGameLog {
  const win = pointsFor > pointsAgainst;
  return {
    eventId,
    date,
    seasonLabel: '2026-27',
    opponentAbbr,
    opponentName: opponentAbbr,
    isHome,
    result: win ? 'W' : 'L',
    pointsFor,
    pointsAgainst,
    differential: pointsFor - pointsAgainst,
    restDays: 1,
    isBackToBack: false,
    fgm: 42,
    fga: 88,
    fg3m: 13,
    fg3a: 35,
    ftm: 18,
    fta: 22,
    oreb: 10,
    dreb: 34,
    reb: 44,
    ast: 26,
    stl: 7,
    blk: 5,
    tov: 12,
    poss: 100,
    offRtg: pointsFor,
    defRtg: pointsAgainst,
    netRtg: pointsFor - pointsAgainst,
    pace: 100,
    efgPct: 55,
    tsPct: 59,
    orebPct: 24,
    tovPct: 12,
  };
}

function makeTeam(
  id: string,
  abbr: string,
  name: string,
  conference: 'East' | 'West',
  games: TeamGameLog[]
): TeamSummary {
  const wins = games.filter((g) => g.result === 'W').length;
  const losses = games.length - wins;
  return {
    id,
    name,
    shortName: name,
    abbreviation: abbr,
    conference,
    wins,
    losses,
    winPct: games.length > 0 ? wins / games.length : 0,
    streakCode: 'W1',
    homeRecord: '0-0',
    roadRecord: '0-0',
    lastTenRecord: '0-0',
    avgPointsFor: 112,
    avgPointsAgainst: 110,
    differential: 2,
    games,
  };
}

describe('Fase 42 — Career Trajectory Overlay Engine', () => {
  it('computes NBA age using the official Feb 1 cutoff and birthYear fallback', () => {
    // Born Jan 4, 2004 -> already 20 on Feb 1, 2024 (2023-24 season)
    expect(computeSeasonAge('2023-24', { birthDate: '2004-01-04' })).toEqual({
      age: 20,
      estimated: false,
    });
    // Born Feb 1, 1999 -> already 25 on Feb 1, 2024
    expect(computeSeasonAge('2023-24', { birthDate: '1999-02-01' })).toEqual({
      age: 25,
      estimated: false,
    });
    // Born Feb 19, 1995 (Jokic) -> still 28 on Feb 1, 2024
    expect(computeSeasonAge('2023-24', { birthDate: '1995-02-19' })).toEqual({
      age: 28,
      estimated: false,
    });
    // Fallback using birthYear only
    expect(computeSeasonAge('2023-24', { birthYear: 1995 })).toEqual({
      age: 28,
      estimated: false,
    });
    // Fallback when missing bio data
    expect(computeSeasonAge('2023-24', { fallbackSeasonIndex: 3 })).toEqual({
      age: 22,
      estimated: true,
    });
  });

  it('consolidates mid-season multi-team stints and sorts seasons chronologically', () => {
    const s2024A = makeSeasonLine('2024-25', 'DAL', 20, 28, 8, 8, 60, 24);
    const s2024B = makeSeasonLine('2024-25', 'LAL', 30, 30, 9, 9, 62, 26);
    const s2023 = makeSeasonLine('2023-24', 'DAL', 70, 33.9, 9.2, 9.8, 61.7, 27.9);

    const merged = consolidateCareerSeasons([s2024B, s2023, s2024A]);
    expect(merged).toHaveLength(2);
    expect(merged[0].season).toBe('2023-24');
    expect(merged[1].season).toBe('2024-25');
    expect(merged[1].gp).toBe(50);
    expect(merged[1].teamAbbr).toBe('LAL/DAL');
    expect(merged[1].ptsPg).toBeCloseTo((20 * 28 + 30 * 30) / 50, 1);
  });

  it('aligns 2-4 players by age or season index for averages, cumulative totals, and playoffs', () => {
    const playerA = makeCareerProfile(
      '1',
      'Luka Doncic',
      'LAL',
      [
        makeSeasonLine('2018-19', 'DAL', 72, 21.2, 7.8, 6.0, 54.5, 16.0),
        makeSeasonLine('2019-20', 'DAL', 61, 28.8, 9.4, 8.8, 58.5, 23.1),
        makeSeasonLine('2020-21', 'DAL', 66, 27.7, 8.0, 8.6, 58.7, 22.0),
      ],
      [makeSeasonLine('2019-20', 'DAL', 6, 31.0, 9.8, 8.7, 59.6, 25.0)]
    );

    const playerB = makeCareerProfile(
      '2',
      'Victor Wembanyama',
      'SAS',
      [
        makeSeasonLine('2023-24', 'SAS', 71, 21.4, 10.6, 3.9, 56.5, 18.2),
        makeSeasonLine('2024-25', 'SAS', 74, 25.5, 11.4, 4.2, 59.2, 22.8),
      ],
      []
    );

    const byAgeAvg = buildCareerTrajectoryComparison(
      [
        {
          playerId: '1',
          name: 'Luka Doncic',
          teamAbbr: 'LAL',
          position: 'G',
          birthYear: 1999,
          profile: playerA,
        },
        {
          playerId: '2',
          name: 'Victor Wembanyama',
          teamAbbr: 'SAS',
          position: 'C',
          birthYear: 2004,
          profile: playerB,
        },
      ],
      {
        axisMode: 'age',
        valueMode: 'averages',
        metricKey: 'praPg',
        careerScope: 'regular',
      }
    );

    // Ages: Luka 19, 20, 21; Wemby 19, 20 -> common ages 19 & 20
    expect(byAgeAvg.commonXValues).toEqual([19, 20]);
    expect(byAgeAvg.defaultFocusX).toBe(20);
    expect(byAgeAvg.leaderAtFocus?.playerId).toBe('1'); // Luka PRA at 20 = 47.0 vs Wemby 41.1
    expect(byAgeAvg.editorialVerdict).toContain('Luka Doncic');

    const bySeasonCum = buildCareerTrajectoryComparison(
      [
        {
          playerId: '1',
          name: 'Luka Doncic',
          teamAbbr: 'LAL',
          position: 'G',
          birthYear: 1999,
          profile: playerA,
        },
        {
          playerId: '2',
          name: 'Victor Wembanyama',
          teamAbbr: 'SAS',
          position: 'C',
          birthYear: 2004,
          profile: playerB,
        },
      ],
      {
        axisMode: 'seasonIndex',
        valueMode: 'cumulative',
        metricKey: 'pts',
        careerScope: 'regular',
      }
    );

    expect(bySeasonCum.xValues).toEqual([1, 2, 3]);
    const wembyPts = bySeasonCum.series[1].points.map((p) => p.value);
    expect(wembyPts[1]).toBeGreaterThan(wembyPts[0]); // strictly cumulative
    expect(bySeasonCum.leaderAtFocus?.playerId).toBe('2'); // Wemby played 145 GP vs Luka 133 GP in first 2 seasons

    const playoffsOnly = buildCareerTrajectoryComparison(
      [
        {
          playerId: '1',
          name: 'Luka Doncic',
          teamAbbr: 'LAL',
          position: 'G',
          birthYear: 1999,
          profile: playerA,
        },
        {
          playerId: '2',
          name: 'Victor Wembanyama',
          teamAbbr: 'SAS',
          position: 'C',
          birthYear: 2004,
          profile: playerB,
        },
      ],
      {
        axisMode: 'age',
        valueMode: 'averages',
        metricKey: 'ptsPg',
        careerScope: 'playoffs',
      }
    );
    expect(playoffsOnly.series[0].points).toHaveLength(1);
    expect(playoffsOnly.series[1].points).toHaveLength(0);
    expect(playoffsOnly.overallPeak?.value).toBe(31.0);
  });

  it('builds curated presets when stars exist and fallback preset on synthetic rosters', () => {
    const makeSummary = (id: string, name: string, ptsAvg: number): PlayerSummary => ({
      id,
      name,
      teamId: '1',
      teamAbbr: 'DEN',
      teamName: 'Denver Nuggets',
      position: 'C',
      ptsAvg,
      games: [],
    });

    const curated = buildTrajectoryPresets([
      makeSummary('203999', 'Nikola Jokic', 29),
      makeSummary('1629029', 'Luka Doncic', 31),
      makeSummary('1641705', 'Victor Wembanyama', 25),
      makeSummary('1630162', 'Anthony Edwards', 27),
    ]);
    expect(curated.some((p) => p.id === 'mvp-prime')).toBe(true);
    expect(curated.some((p) => p.id === 'next-gen')).toBe(true);

    const fallback = buildTrajectoryPresets([
      makeSummary('999001', 'Alpha Star', 28),
      makeSummary('999002', 'Beta Star', 24),
    ]);
    expect(fallback).toHaveLength(1);
    expect(fallback[0].id).toBe('top-scorers-fallback');
  });
});

describe('Fase 42 — Expanded Partial Standings, Splits & Deltas', () => {
  // Construct 4 balanced teams (2 East: BOS, NYK; 2 West: OKC, LAL) with known games across Oct, Nov, Post-ASB
  const bosGames: TeamGameLog[] = [
    // Oct: BOS beats NYK by 2 (clutch, home, conf, pre-ASB)
    makeTeamGame('g1', '2026-10-25', 'NYK', true, 112, 110),
    // Nov: BOS loses at OKC by 14 (non-clutch, road, interconf, pre-ASB)
    makeTeamGame('g2', '2026-11-12', 'OKC', false, 100, 114),
    // Mar (post-ASB): BOS beats LAL by 20 (non-clutch, home, interconf, post-ASB)
    makeTeamGame('g3', '2027-03-04', 'LAL', true, 125, 105),
  ];

  const nykGames: TeamGameLog[] = [
    makeTeamGame('g1', '2026-10-25', 'BOS', false, 110, 112),
    // Nov: NYK beats LAL by 3 (clutch, home, interconf, pre-ASB)
    makeTeamGame('g4', '2026-11-18', 'LAL', true, 108, 105),
    // Mar (post-ASB): NYK loses at OKC by 4 (clutch, road, interconf, post-ASB)
    makeTeamGame('g5', '2027-03-08', 'OKC', false, 106, 110),
  ];

  const okcGames: TeamGameLog[] = [
    makeTeamGame('g2', '2026-11-12', 'BOS', true, 114, 100),
    makeTeamGame('g5', '2027-03-08', 'NYK', true, 110, 106),
  ];

  const lalGames: TeamGameLog[] = [
    makeTeamGame('g3', '2027-03-04', 'BOS', false, 105, 125),
    makeTeamGame('g4', '2026-11-18', 'NYK', false, 105, 108),
  ];

  const teams: TeamSummary[] = [
    makeTeam('1', 'BOS', 'Boston Celtics', 'East', bosGames),
    makeTeam('2', 'NYK', 'New York Knicks', 'East', nykGames),
    makeTeam('3', 'OKC', 'Oklahoma City Thunder', 'West', okcGames),
    makeTeam('4', 'LAL', 'Los Angeles Lakers', 'West', lalGames),
  ];

  it('resolves All-Star break cutoff dates accurately', () => {
    expect(getAllStarCutoffDate('2026-27')).toBe('2027-02-14');
    expect(getAllStarCutoffDate('2025-26')).toBe('2026-02-15');
    // 2028-29 -> Feb 2029: Feb 1 is Thursday, 1st Sun = 4, 3rd Sun = 18
    expect(getAllStarCutoffDate('2028-29')).toBe('2029-02-18');
  });

  it('detects dynamic calendar months and filters by month accurately', () => {
    const base = buildStandingsReport(teams, '2026-27');
    expect(base.windowMeta.availableMonths.map((m) => m.key)).toEqual([
      '2026-10',
      '2026-11',
      '2027-03',
    ]);
    expect(base.windowMeta.availableMonths[0].shortLabel).toBe('Oct');

    const nov = buildStandingsReport(
      teams,
      '2026-27',
      { mode: 'month', month: '2026-11' },
      base
    );
    expect(nov.windowMeta.isPartial).toBe(true);
    expect(nov.windowMeta.totalUniqueGames).toBe(2); // g2 + g4
    expect(nov.byAbbr['NYK'].wins).toBe(1);
    expect(nov.byAbbr['BOS'].losses).toBe(1);
    // NYK rises from #2 East in base to #1 East in November -> confRankDelta = +1
    expect(nov.byAbbr['NYK'].confRank).toBe(1);
    expect(nov.byAbbr['NYK'].confRankDelta).toBe(1);
  });

  it('splits Pre All-Star and Post All-Star windows and computes Δ NetRtg', () => {
    const base = buildStandingsReport(teams, '2026-27');
    const pre = buildStandingsReport(teams, '2026-27', { mode: 'preAllStar' }, base);
    const post = buildStandingsReport(teams, '2026-27', { mode: 'postAllStar' }, base);

    expect(pre.windowMeta.totalUniqueGames).toBe(3); // g1, g2, g4
    expect(post.windowMeta.totalUniqueGames).toBe(2); // g3, g5

    // BOS in base: (+2, -14, +20) / 3 = +2.7 NetRtg; Post-ASB: +20.0 -> Δ NetRtg = +17.3
    expect(post.byAbbr['BOS'].netRtg).toBe(20);
    expect(post.byAbbr['BOS'].baseNetRtg).toBe(base.byAbbr['BOS'].netRtg);
    expect(post.byAbbr['BOS'].netRtgDelta).toBeCloseTo(
      20 - base.byAbbr['BOS'].netRtg,
      1
    );
  });

  it('applies composable situational splits (Home, Road, Conference, vs >=.500, Clutch <=5)', () => {
    const base = buildStandingsReport(teams, '2026-27');

    // Clutch (<=5 pts): g1 (BOS +2 over NYK), g4 (NYK +3 over LAL), g5 (OKC +4 over NYK)
    const clutch = buildStandingsReport(
      teams,
      '2026-27',
      { mode: 'season', split: 'clutch' },
      base
    );
    expect(clutch.windowMeta.isPartial).toBe(true);
    expect(clutch.windowMeta.totalUniqueGames).toBe(3);
    expect(clutch.byAbbr['BOS'].gp).toBe(1);
    expect(clutch.byAbbr['NYK'].gp).toBe(3); // g1, g4, g5
    expect(clutch.byAbbr['OKC'].wins).toBe(1); // g5

    // Composed: Pre All-Star + Clutch -> g1 and g4 only
    const preClutch = buildStandingsReport(
      teams,
      '2026-27',
      { mode: 'preAllStar', split: 'clutch' },
      base
    );
    expect(preClutch.windowMeta.totalUniqueGames).toBe(2);
    expect(preClutch.byAbbr['OKC'].gp).toBe(0);
    expect(preClutch.byAbbr['OKC'].netRtgDelta).toBe(0);

    // Home split
    const home = buildStandingsReport(
      teams,
      '2026-27',
      { mode: 'season', split: 'home' },
      base
    );
    expect(home.byAbbr['BOS'].wins).toBe(2);
    expect(home.byAbbr['BOS'].losses).toBe(0);
    expect(home.byAbbr['LAL'].gp).toBe(0);

    // Conference split: only g1 (BOS vs NYK)
    const conf = buildStandingsReport(
      teams,
      '2026-27',
      { mode: 'season', split: 'conference' },
      base
    );
    expect(conf.windowMeta.totalUniqueGames).toBe(1);
    expect(conf.byAbbr['BOS'].wins).toBe(1);
    expect(conf.byAbbr['OKC'].gp).toBe(0);

    // vs >=.500 (evaluated against base season winPct: BOS .667, OKC 1.000; NYK .333, LAL .000)
    const vs500 = buildStandingsReport(
      teams,
      '2026-27',
      { mode: 'season', split: 'vsOver500' },
      base
    );
    // NYK played BOS (.667) and OKC (1.000) -> 2 games vs >=.500 (0-2)
    expect(vs500.byAbbr['NYK'].gp).toBe(2);
    expect(vs500.byAbbr['NYK'].losses).toBe(2);
    // BOS played OKC (1.000) -> 1 game vs >=.500 (0-1)
    expect(vs500.byAbbr['BOS'].gp).toBe(1);
    expect(vs500.byAbbr['BOS'].losses).toBe(1);
    // OKC played BOS (.667) -> 1 game vs >=.500 (1-0)
    expect(vs500.byAbbr['OKC'].gp).toBe(1);
    expect(vs500.byAbbr['OKC'].wins).toBe(1);
  });
});
