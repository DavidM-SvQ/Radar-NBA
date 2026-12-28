import { describe, expect, it } from 'vitest';
import {
  computeSlateTacticalCollective,
  hydrateChalkboardLeaderBenchmarks,
} from '../src/server/scouting/scoutingTacticalCollective';

function buildFixtureData() {
  const gd = {
    selectedDate: '2026-12-25',
    seasonLabel: '2026-27',
    matchups: [
      {
        eventId: '0022600401',
        pace: 100,
        away: { abbr: 'PHI', shortName: 'Sixers', name: 'Philadelphia 76ers', score: 118, isWinner: true },
        home: { abbr: 'NYK', shortName: 'Knicks', name: 'New York Knicks', score: 110, isWinner: false },
      },
      {
        eventId: '0022600402',
        pace: 96,
        away: { abbr: 'BOS', shortName: 'Celtics', name: 'Boston Celtics', score: 105, isWinner: false },
        home: { abbr: 'OKC', shortName: 'Thunder', name: 'Oklahoma City Thunder', score: 115, isWinner: true },
      },
    ],
  };

  const full = {
    teams: [
      {
        abbreviation: 'PHI',
        avgPointsFor: 114,
        advanced: { ptsPaint: 50.0, ptsFastBreak: 14.0, ptsOffTov: 16.0, pts2ndChance: 12.0 },
      },
      {
        abbreviation: 'NYK',
        avgPointsFor: 112,
        advanced: { ptsPaint: 48.0, ptsFastBreak: 12.0, ptsOffTov: 15.0, pts2ndChance: 14.0 },
      },
      {
        abbreviation: 'BOS',
        avgPointsFor: 116,
        advanced: { ptsPaint: 44.0, ptsFastBreak: 16.0, ptsOffTov: 17.0, pts2ndChance: 11.0 },
      },
      {
        abbreviation: 'OKC',
        avgPointsFor: 118,
        advanced: { ptsPaint: 52.0, ptsFastBreak: 18.0, ptsOffTov: 20.0, pts2ndChance: 13.0 },
      },
    ],
    allPlayers: [
      // 2026-27 starters & bench for PHI on 2026-12-25 + one prior 2026-27 game + stale 2025-26 game that must be excluded
      {
        id: 'p1',
        teamAbbr: 'PHI',
        games: [
          { eventId: '0022600401', date: '2026-12-25', seasonLabel: '2026-27', teamAbbr: 'PHI', isStarter: true, minutes: 34, points: 70 },
          { eventId: '0022600301', date: '2026-12-20', seasonLabel: '2026-27', teamAbbr: 'PHI', isStarter: true, minutes: 34, points: 80 },
          { eventId: '0022500001', date: '2025-12-20', seasonLabel: '2025-26', teamAbbr: 'PHI', isStarter: true, minutes: 30, points: 90 },
        ],
      },
      {
        id: 'p2',
        teamAbbr: 'PHI',
        games: [
          { eventId: '0022600401', date: '2026-12-25', seasonLabel: '2026-27', teamAbbr: 'PHI', isStarter: false, minutes: 22, points: 48 },
          { eventId: '0022600301', date: '2026-12-20', seasonLabel: '2026-27', teamAbbr: 'PHI', isStarter: false, minutes: 20, points: 32 },
          // Huge 2025-26 bench outlier that must NOT skew 2026-27 average
          { eventId: '0022500001', date: '2025-12-20', seasonLabel: '2025-26', teamAbbr: 'PHI', isStarter: false, minutes: 24, points: 99 },
        ],
      },
      {
        id: 'p3',
        teamAbbr: 'NYK',
        games: [
          { eventId: '0022600401', date: '2026-12-25', seasonLabel: '2026-27', teamAbbr: 'NYK', isStarter: true, minutes: 36, points: 80 },
        ],
      },
      {
        id: 'p4',
        teamAbbr: 'NYK',
        games: [
          { eventId: '0022600401', date: '2026-12-25', seasonLabel: '2026-27', teamAbbr: 'NYK', isStarter: false, minutes: 20, points: 30 },
        ],
      },
      {
        id: 'p5',
        teamAbbr: 'BOS',
        games: [
          { eventId: '0022600402', date: '2026-12-25', seasonLabel: '2026-27', teamAbbr: 'BOS', isStarter: true, minutes: 35, points: 85 },
        ],
      },
      {
        id: 'p6',
        teamAbbr: 'BOS',
        games: [
          { eventId: '0022600402', date: '2026-12-25', seasonLabel: '2026-27', teamAbbr: 'BOS', isStarter: false, minutes: 18, points: 20 },
        ],
      },
      {
        id: 'p7',
        teamAbbr: 'OKC',
        games: [
          { eventId: '0022600402', date: '2026-12-25', seasonLabel: '2026-27', teamAbbr: 'OKC', isStarter: true, minutes: 34, points: 80 },
        ],
      },
      {
        id: 'p8',
        teamAbbr: 'OKC',
        games: [
          { eventId: '0022600402', date: '2026-12-25', seasonLabel: '2026-27', teamAbbr: 'OKC', isStarter: false, minutes: 22, points: 35 },
        ],
      },
    ],
  };

  const breakdownByEventId = new Map<string, any>([
    [
      '0022600401',
      {
        away: { abbr: 'PHI', paintPts: 64, paintMade: 32, paintAtt: 48, fastBreakPts: 18, ptsOffTov: 12, secondChancePts: 10, benchPts: 48 },
        home: { abbr: 'NYK', paintPts: 48, paintMade: 24, paintAtt: 42, fastBreakPts: 14, ptsOffTov: 16, secondChancePts: 20, benchPts: 30 },
      },
    ],
    [
      '0022600402',
      {
        away: { abbr: 'BOS', paintPts: 40, paintMade: 20, paintAtt: 38, fastBreakPts: 12, ptsOffTov: 14, secondChancePts: 12, benchPts: 20 },
        home: { abbr: 'OKC', paintPts: 56, paintMade: 28, paintAtt: 46, fastBreakPts: 24, ptsOffTov: 26, secondChancePts: 14, benchPts: 35 },
      },
    ],
  ]);

  return { gd, full, breakdownByEventId };
}

describe('chalkboardLeaders benchmarks & hydration', () => {
  it('computes teamSeasonAvg, deltaVsTeamSeason, slateAvg, and nbaSeasonAvg for all 5 Pizarra categories', () => {
    const { gd, full, breakdownByEventId } = buildFixtureData();
    const enrichments = new Map<string, any>();
    for (const [eid, bd] of breakdownByEventId.entries()) {
      enrichments.set(eid, { officialBreakdown: bd });
    }

    const res = computeSlateTacticalCollective(gd, enrichments, full);
    const leaders = res.tacticalCollective.chalkboardLeaders;

    const paint = leaders.find((l: any) => l.key === 'paint')!;
    expect(paint.teamAbbr).toBe('PHI');
    expect(paint.value).toBe(64);
    expect(paint.teamSeasonAvg).toBe(50.0);
    expect(paint.deltaVsTeamSeason).toBe(14.0);
    expect(paint.slateAvg).toBe(52.0); // (64+48+40+56)/4
    expect(paint.nbaSeasonAvg).toBe(48.5); // (50+48+44+52)/4

    const bench = leaders.find((l: any) => l.key === 'bench')!;
    expect(bench.teamAbbr).toBe('PHI');
    expect(bench.value).toBe(48);
    // PHI bench 2026-27 games: 48 and 32 -> avg 40.0 (2025-26 99pts excluded!)
    expect(bench.teamSeasonAvg).toBe(40.0);
    expect(bench.deltaVsTeamSeason).toBe(8.0);
    expect(bench.slateAvg).toBe(33.3); // (48+30+20+35)/4 = 33.25 -> 33.3
    expect(bench.nbaSeasonAvg).toBe(31.3); // (40+30+20+35)/4 = 31.25 -> 31.3
  });

  it('hydrates legacy cached chronicles missing chalkboardLeaders benchmarks without altering prose', () => {
    const { gd, full, breakdownByEventId } = buildFixtureData();
    const cachedPayload = {
      date: '2026-12-25',
      seasonLabel: '2026-27',
      headline: 'Titular cacheado intacto',
      tacticalCollective: {
        winnersVsLosers: [],
        chalkboardLeaders: [
          {
            key: 'ptsOffTov' as const,
            label: 'Tras Pérdida',
            teamAbbr: 'OKC',
            teamName: 'Thunder',
            value: 26,
            detailText: '23% de su anotación',
            matchupLabel: 'BOS 105-115 OKC',
            eventId: '0022600402',
          },
          {
            key: 'bench' as const,
            label: 'Banquillo',
            teamAbbr: 'PHI',
            teamName: 'Sixers',
            value: 48,
            detailText: '41% del marcador (70 titulares)',
            matchupLabel: 'PHI 118-110 NYK',
            eventId: '0022600401',
          },
        ],
      },
    };

    const hydrated = hydrateChalkboardLeaderBenchmarks(
      cachedPayload,
      gd,
      full,
      breakdownByEventId
    );

    expect(hydrated.headline).toBe('Titular cacheado intacto');
    const tov = hydrated.tacticalCollective.chalkboardLeaders[0] as any;
    expect(tov.teamSeasonAvg).toBe(20.0);
    expect(tov.deltaVsTeamSeason).toBe(6.0);
    expect(tov.slateAvg).toBe(17.0); // (12+16+14+26)/4
    expect(tov.nbaSeasonAvg).toBe(17.0); // (16+15+17+20)/4

    const bench = hydrated.tacticalCollective.chalkboardLeaders[1] as any;
    expect(bench.teamSeasonAvg).toBe(40.0);
    expect(bench.deltaVsTeamSeason).toBe(8.0);
    expect(bench.slateAvg).toBe(33.3);
    expect(bench.nbaSeasonAvg).toBe(31.3);
  });
});
