import { describe, expect, it } from 'vitest';
import type { LeagueContractsPayload, PlayerSummary } from '../src/types/nba';
import {
  DEFAULT_CBA_2026_27_THRESHOLDS,
  buildRealTeamStartingLineup,
  buildWhatIfContractsIndex,
  buildWhatIfPresetLineup,
  compareWhatIfLineups,
  evaluateWhatIfLineup,
  parseHeightCm,
  type LineupSlotKey,
} from '../src/utils/whatIfLineupEngine';

function makePlayer(
  id: string,
  name: string,
  teamAbbr: string,
  position: string,
  overrides: Partial<PlayerSummary> = {}
): PlayerSummary {
  return {
    id,
    name,
    teamId: `team-${teamAbbr}`,
    teamAbbr,
    teamName: `Team ${teamAbbr}`,
    position,
    height: position === 'C' ? '7-0' : position === 'PF' ? '6-9' : position === 'SF' ? '6-7' : position === 'SG' ? '6-5' : '6-3',
    birthYear: 1998,
    gamesPlayed: 45,
    minutesAvg: 33,
    ptsAvg: 18,
    rebAvg: 5.5,
    astAvg: 4.5,
    stlAvg: 1.1,
    blkAvg: 0.7,
    tovAvg: 2.0,
    fgPct: 48,
    fg3Pct: 37.5,
    ftPct: 83,
    tsPct: 59.5,
    efgPct: 55,
    usgAvg: 21.5,
    gameScoreAvg: 15.5,
    plusMinusAvg: 3.5,
    games: [
      {
        eventId: 'g1',
        date: '2026-12-01',
        seasonLabel: '2026-27',
        opponentAbbr: 'OPP',
        opponentName: 'Opponent',
        isHome: true,
        result: 'W',
        restDays: 1,
        isBackToBack: false,
        isStarter: true,
        minutes: 33,
        points: 18,
        rebounds: 5.5,
        oreb: 1.2,
        dreb: 4.3,
        assists: 4.5,
        steals: 1.1,
        blocks: 0.7,
        stocks: 1.8,
        turnovers: 2.0,
        fouls: 2,
        plusMinus: 3.5,
        fgm: 7,
        fga: 14,
        fgPct: 50,
        fg3m: 2.1,
        fg3a: 5.5,
        fg3Pct: 38.2,
        ftm: 2,
        fta: 2.5,
        ftPct: 80,
        tsPct: 59.5,
        efgPct: 57,
        usgEst: 21.5,
        gameScore: 15.5,
        pra: 28,
      },
    ],
    ...overrides,
  };
}

function makeContractsPayload(entries: Array<{ id: string; name: string; teamAbbr: string; salary: number }>): LeagueContractsPayload {
  return {
    generatedAt: '2026-12-16T00:00:00Z',
    source: 'disk_cache',
    thresholds: DEFAULT_CBA_2026_27_THRESHOLDS,
    summary: {
      totalTeams: 1,
      totalPlayers: entries.length,
      officialContractsCount: entries.length,
      estimatedContractsCount: 0,
      twoWayCount: 0,
      avgTeamPayroll: 180_000_000,
      highestPayrollTeamAbbr: 'BOS',
      lowestPayrollTeamAbbr: 'BOS',
      tierCounts: {
        under_floor: 0,
        under_cap: 0,
        over_cap: 0,
        luxury_tax: 1,
        first_apron: 0,
        second_apron: 0,
      },
    },
    teams: [
      {
        teamId: 'team-BOS',
        teamAbbr: 'BOS',
        teamName: 'Boston Celtics',
        conference: 'East',
        division: 'Atlantic',
        wins: 20,
        losses: 6,
        activePayroll: entries.reduce((acc, e) => acc + e.salary, 0),
        capPct: 110,
        capSpace: 0,
        overCapBy: 20_000_000,
        distanceToFloor: 40_000_000,
        distanceToTax: 10_000_000,
        distanceToFirstApron: 20_000_000,
        distanceToSecondApron: 35_000_000,
        cbaTier: 'over_cap',
        rosterCount: entries.length,
        standardContractsCount: entries.length,
        twoWayCount: 0,
        officialContractsCount: entries.length,
        estimatedContractsCount: 0,
        expiringCount: 0,
        restrictedTradeCount: 0,
        topContractPlayerId: entries[0]?.id ?? null,
        topContractPlayerName: entries[0]?.name ?? null,
        topContractSalary: entries[0]?.salary ?? 0,
        futurePayroll: {
          '2026-27': 180_000_000,
          '2027-28': 180_000_000,
          '2028-29': 180_000_000,
          '2029-30': 180_000_000,
        },
        availableExceptions: [],
        players: entries.map((e) => ({
          id: `c-${e.id}`,
          playerId: e.id,
          espnId: e.id,
          name: e.name,
          nameNorm: e.name.toLowerCase(),
          teamId: `team-${e.teamAbbr}`,
          teamAbbr: e.teamAbbr,
          teamName: `Team ${e.teamAbbr}`,
          conference: 'East',
          position: 'G',
          age: 26,
          experienceYears: 5,
          salary: e.salary,
          capPct: (e.salary / DEFAULT_CBA_2026_27_THRESHOLDS.salaryCap) * 100,
          incomingTradeValue: e.salary,
          outgoingTradeValue: e.salary,
          yearsRemaining: 3,
          yearlySalaries: [
            { season: '2026-27', salary: e.salary, option: null, isProjected: false },
          ],
          optionType: 'GTD',
          isTwoWay: false,
          countsAgainstCap: true,
          tradeKickerPct: 0,
          tradeRestriction: false,
          poisonPill: false,
          baseYearCompensation: false,
          minimumSalaryException: false,
          dataQuality: 'official_espn',
          gamesPlayed: 45,
          minutesPg: 33,
          pointsPg: 18,
          reboundsPg: 5,
          assistsPg: 4,
          usgPct: 22,
          tsPct: 59,
          sportingImpactScore: 70,
          valuePerMillion: 2,
          efficiencyTier: 'acorde',
        })),
      },
    ],
  };
}

describe('Phase 40 — What-If Lineup Builder Engine', () => {
  it('parses imperial and metric heights accurately', () => {
    expect(parseHeightCm('6-8', 'SF')).toBe(203);
    expect(parseHeightCm("7'4\"", 'C')).toBe(224);
    expect(parseHeightCm('2.05 m', 'PF')).toBe(205);
    expect(parseHeightCm(undefined, 'C')).toBe(211);
  });

  it('evaluates a balanced elite 5-man lineup with zero usage penalty and positive NetRtg', () => {
    const lineup: Array<{ slotKey: LineupSlotKey; player: PlayerSummary }> = [
      { slotKey: 'PG', player: makePlayer('1', 'Floor General', 'OKC', 'PG', { ptsAvg: 24, astAvg: 8.5, fg3Pct: 39.5, usgAvg: 26.0, stlAvg: 1.6, gameScoreAvg: 21.5 }) },
      { slotKey: 'SG', player: makePlayer('2', 'Three And D', 'BOS', 'SG', { ptsAvg: 16, astAvg: 3.2, fg3Pct: 41.2, usgAvg: 18.0, stlAvg: 1.5, gameScoreAvg: 14.5 }) },
      { slotKey: 'SF', player: makePlayer('3', 'Two Way Wing', 'BOS', 'SF', { ptsAvg: 25, rebAvg: 7.5, astAvg: 4.8, fg3Pct: 38.4, usgAvg: 25.5, stlAvg: 1.3, gameScoreAvg: 20.5 }) },
      { slotKey: 'PF', player: makePlayer('4', 'Stretch Four', 'MIN', 'PF', { ptsAvg: 14, rebAvg: 7.2, fg3Pct: 38.8, blkAvg: 1.2, usgAvg: 16.5, gameScoreAvg: 13.5 }) },
      { slotKey: 'C', player: makePlayer('5', 'Rim Anchor', 'SAS', 'C', { height: '7-4', ptsAvg: 23, rebAvg: 11.2, blkAvg: 3.4, fg3Pct: 36.2, usgAvg: 24.0, gameScoreAvg: 22.0 }) },
    ];

    const contractsIndex = buildWhatIfContractsIndex(
      makeContractsPayload([
        { id: '1', name: 'Floor General', teamAbbr: 'OKC', salary: 38_000_000 },
        { id: '2', name: 'Three And D', teamAbbr: 'BOS', salary: 28_000_000 },
        { id: '3', name: 'Two Way Wing', teamAbbr: 'BOS', salary: 52_000_000 },
        { id: '4', name: 'Stretch Four', teamAbbr: 'MIN', salary: 20_000_000 },
        { id: '5', name: 'Rim Anchor', teamAbbr: 'SAS', salary: 16_000_000 },
      ])
    );

    const res = evaluateWhatIfLineup(lineup, contractsIndex, 'Super Quinteto Equilibrado');

    expect(res.isComplete).toBe(true);
    expect(res.distinctTeamsCount).toBe(4);
    expect(res.totalUsgPct).toBeCloseTo(110.0, 1);
    expect(res.usageStatus).toBe('balanced');
    expect(res.usagePenaltyOffRtg).toBe(0);
    expect(res.projectedNetRtg).toBeGreaterThan(6);
    expect(res.synergyScore).toBeGreaterThanOrEqual(75);
    expect(res.cba.combinedSalary).toBe(154_000_000);
    expect(res.cba.officialContractsCount).toBe(5);
    expect(res.cba.pctOfCap).toBeCloseTo((154_000_000 / DEFAULT_CBA_2026_27_THRESHOLDS.salaryCap) * 100, 1);
  });

  it('triggers warning (>115%) and critical (>125%) Σ USG% alerts with diminishing-returns OffRtg penalty', () => {
    const contractsIndex = buildWhatIfContractsIndex(null);

    const warnLineup: Array<{ slotKey: LineupSlotKey; player: PlayerSummary }> = [
      { slotKey: 'PG', player: makePlayer('w1', 'Star PG', 'DAL', 'PG', { usgAvg: 29.0, ptsAvg: 27 }) },
      { slotKey: 'SG', player: makePlayer('w2', 'Star SG', 'PHX', 'SG', { usgAvg: 26.0, ptsAvg: 24 }) },
      { slotKey: 'SF', player: makePlayer('w3', 'Wing', 'MIA', 'SF', { usgAvg: 24.0, ptsAvg: 21 }) },
      { slotKey: 'PF', player: makePlayer('w4', 'Forward', 'MIL', 'PF', { usgAvg: 22.0, ptsAvg: 19 }) },
      { slotKey: 'C', player: makePlayer('w5', 'Center', 'DEN', 'C', { usgAvg: 20.0, ptsAvg: 17 }) },
    ];
    const warnEval = evaluateWhatIfLineup(warnLineup, contractsIndex);
    expect(warnEval.totalUsgPct).toBeCloseTo(121.0, 1);
    expect(warnEval.usageStatus).toBe('warning');
    expect(warnEval.usagePenaltyOffRtg).toBeGreaterThan(0);
    expect(warnEval.alerts.some((a) => a.id === 'usage_warning')).toBe(true);

    const ballHogLineup: Array<{ slotKey: LineupSlotKey; player: PlayerSummary }> = [
      { slotKey: 'PG', player: makePlayer('c1', 'Alpha 1', 'DAL', 'PG', { usgAvg: 34.0, ptsAvg: 31 }) },
      { slotKey: 'SG', player: makePlayer('c2', 'Alpha 2', 'MIN', 'SG', { usgAvg: 32.0, ptsAvg: 28 }) },
      { slotKey: 'SF', player: makePlayer('c3', 'Alpha 3', 'LAL', 'SF', { usgAvg: 29.0, ptsAvg: 26 }) },
      { slotKey: 'PF', player: makePlayer('c4', 'Alpha 4', 'MIL', 'PF', { usgAvg: 30.0, ptsAvg: 29 }) },
      { slotKey: 'C', player: makePlayer('c5', 'Alpha 5', 'PHI', 'C', { usgAvg: 28.0, ptsAvg: 25 }) },
    ];
    const critEval = evaluateWhatIfLineup(ballHogLineup, contractsIndex);
    expect(critEval.totalUsgPct).toBeCloseTo(153.0, 1);
    expect(critEval.usageStatus).toBe('critical');
    expect(critEval.usagePenaltyOffRtg).toBeGreaterThan(8);
    expect(critEval.alerts.some((a) => a.id === 'usage_critical')).toBe(true);
  });

  it('flags apron_critico CBA status when 5 max contracts exceed the 1st Apron by themselves', () => {
    const lineup: Array<{ slotKey: LineupSlotKey; player: PlayerSummary }> = [
      { slotKey: 'PG', player: makePlayer('m1', 'Max 1', 'BOS', 'PG') },
      { slotKey: 'SG', player: makePlayer('m2', 'Max 2', 'PHX', 'SG') },
      { slotKey: 'SF', player: makePlayer('m3', 'Max 3', 'DEN', 'SF') },
      { slotKey: 'PF', player: makePlayer('m4', 'Max 4', 'MIL', 'PF') },
      { slotKey: 'C', player: makePlayer('m5', 'Max 5', 'PHI', 'C') },
    ];
    const contractsIndex = buildWhatIfContractsIndex(
      makeContractsPayload([
        { id: 'm1', name: 'Max 1', teamAbbr: 'BOS', salary: 52_000_000 },
        { id: 'm2', name: 'Max 2', teamAbbr: 'PHX', salary: 51_000_000 },
        { id: 'm3', name: 'Max 3', teamAbbr: 'DEN', salary: 50_000_000 },
        { id: 'm4', name: 'Max 4', teamAbbr: 'MIL', salary: 54_000_000 },
        { id: 'm5', name: 'Max 5', teamAbbr: 'PHI', salary: 53_000_000 },
      ])
    );

    const res = evaluateWhatIfLineup(lineup, contractsIndex);
    expect(res.cba.combinedSalary).toBe(260_000_000);
    expect(res.cba.statusTier).toBe('apron_critico');
    expect(res.cba.pctOfCap).toBeGreaterThan(150);
    expect(res.cba.remainingToSecondApron).toBeLessThan(0);
  });

  it('builds real team starting 5 and all 4 tactical presets without duplicate players', () => {
    const roster: PlayerSummary[] = [
      makePlayer('b1', 'Bos PG', 'BOS', 'PG', { minutesAvg: 34, ptsAvg: 22, astAvg: 7.2, fg3Pct: 41, birthYear: 2002 }),
      makePlayer('b2', 'Bos SG', 'BOS', 'SG', { minutesAvg: 33, ptsAvg: 21, fg3Pct: 42, stlAvg: 1.8, birthYear: 2003 }),
      makePlayer('b3', 'Bos SF', 'BOS', 'SF', { minutesAvg: 36, ptsAvg: 28, rebAvg: 8, fg3Pct: 39, birthYear: 1998 }),
      makePlayer('b4', 'Bos PF', 'BOS', 'PF', { minutesAvg: 31, ptsAvg: 16, rebAvg: 7, blkAvg: 1.5, fg3Pct: 38, birthYear: 2002 }),
      makePlayer('b5', 'Bos C', 'BOS', 'C', { minutesAvg: 30, ptsAvg: 19, rebAvg: 10.5, blkAvg: 2.8, fg3Pct: 37, birthYear: 2004 }),
      makePlayer('b6', 'Bos Bench', 'BOS', 'SG', { minutesAvg: 16, ptsAvg: 7, gamesPlayed: 30 }),
      makePlayer('o1', 'Other Star', 'OKC', 'PG', { minutesAvg: 35, ptsAvg: 31, astAvg: 6.8, stlAvg: 2.1, gameScoreAvg: 25, birthYear: 1998 }),
      makePlayer('o2', 'Other Wing', 'SAS', 'SF', { minutesAvg: 34, ptsAvg: 23, fg3Pct: 43, birthYear: 2003 }),
    ];

    const bosStarters = buildRealTeamStartingLineup(roster, 'BOS');
    expect(bosStarters).toHaveLength(5);
    expect(bosStarters.map((s) => s.slotKey)).toEqual(['PG', 'SG', 'SF', 'PF', 'C']);
    expect(bosStarters.some((s) => s.player.id === 'b6')).toBe(false);

    const contractsIndex = buildWhatIfContractsIndex(null);
    for (const presetId of ['all_nba', 'five_out', 'defensive_wall', 'under25'] as const) {
      const preset = buildWhatIfPresetLineup(presetId, roster, contractsIndex);
      expect(preset).toHaveLength(5);
      expect(new Set(preset.map((p) => p.player.id)).size).toBe(5);
    }
  });

  it('compares Lineup A vs Lineup B with consistent deltas, win probabilities summing to 100%, and winner detection', () => {
    const contractsIndex = buildWhatIfContractsIndex(null);

    const strongLineup: Array<{ slotKey: LineupSlotKey; player: PlayerSummary }> = [
      { slotKey: 'PG', player: makePlayer('s1', 'Elite PG', 'OKC', 'PG', { ptsAvg: 28, astAvg: 8.5, fg3Pct: 40, usgAvg: 25, stlAvg: 1.9, gameScoreAvg: 24 }) },
      { slotKey: 'SG', player: makePlayer('s2', 'Elite SG', 'BOS', 'SG', { ptsAvg: 20, astAvg: 4.0, fg3Pct: 42, usgAvg: 19, stlAvg: 1.6, gameScoreAvg: 17 }) },
      { slotKey: 'SF', player: makePlayer('s3', 'Elite SF', 'BOS', 'SF', { ptsAvg: 26, rebAvg: 8, fg3Pct: 39, usgAvg: 24, stlAvg: 1.4, gameScoreAvg: 22 }) },
      { slotKey: 'PF', player: makePlayer('s4', 'Elite PF', 'CLE', 'PF', { ptsAvg: 18, rebAvg: 9, blkAvg: 1.6, fg3Pct: 38, usgAvg: 19, gameScoreAvg: 18 }) },
      { slotKey: 'C', player: makePlayer('s5', 'Elite C', 'SAS', 'C', { height: '7-4', ptsAvg: 24, rebAvg: 11.5, blkAvg: 3.5, fg3Pct: 37, usgAvg: 23, gameScoreAvg: 23 }) },
    ];

    const weakLineup: Array<{ slotKey: LineupSlotKey; player: PlayerSummary }> = [
      { slotKey: 'PG', player: makePlayer('f1', 'Weak PG', 'WAS', 'PG', { ptsAvg: 11, astAvg: 3.2, fg3Pct: 30, tsPct: 50, usgAvg: 22, gameScoreAvg: 7.5 }) },
      { slotKey: 'SG', player: makePlayer('f2', 'Weak SG', 'WAS', 'SG', { ptsAvg: 10, astAvg: 2.0, fg3Pct: 31, tsPct: 51, usgAvg: 20, gameScoreAvg: 7.0 }) },
      { slotKey: 'SF', player: makePlayer('f3', 'Weak SF', 'WAS', 'SF', { ptsAvg: 9, rebAvg: 3.5, fg3Pct: 29, tsPct: 49, usgAvg: 18, gameScoreAvg: 6.5 }) },
      { slotKey: 'PF', player: makePlayer('f4', 'Weak PF', 'WAS', 'PF', { ptsAvg: 10, rebAvg: 4.5, blkAvg: 0.3, fg3Pct: 28, tsPct: 50, usgAvg: 18, gameScoreAvg: 7.0 }) },
      { slotKey: 'C', player: makePlayer('f5', 'Weak C', 'WAS', 'C', { height: '6-9', ptsAvg: 8, rebAvg: 5.5, blkAvg: 0.4, fg3Pct: 20, tsPct: 52, usgAvg: 16, gameScoreAvg: 6.8 }) },
    ];

    const evalA = evaluateWhatIfLineup(strongLineup, contractsIndex, 'Super Quinteto');
    const evalB = evaluateWhatIfLineup(weakLineup, contractsIndex, 'Quinteto Reconstrucción');
    const cmp = compareWhatIfLineups(evalA, evalB);

    expect(cmp.overallWinner).toBe('A');
    expect(cmp.deltaNetRtg).toBeGreaterThan(8);
    expect(cmp.winProbA).toBeGreaterThan(75);
    expect(cmp.winProbA + cmp.winProbB).toBeCloseTo(100, 1);
    expect(cmp.axisComparisons).toHaveLength(5);
    expect(cmp.axesWonA).toBeGreaterThanOrEqual(4);
  });
});
