import { describe, expect, it } from 'vitest';
import type {
  CbaSeasonThresholds,
  FutureDraftPickItem,
  PlayerContractRecord,
  PlayerSummary,
  TeamCapSheet,
  TeamFutureDraftInventory,
  TeamSummary,
} from '../src/types/nba';
import {
  buildTradePlayoffsScenario,
} from '../src/utils/tradePlayoffsBridgeEngine';
import {
  PROJECTED_CBA_GROWTH_RATE,
  buildFranchiseWarRoomProjection,
  buildProjectedCbaThresholds,
  buildWarRoomOptionPreset,
  makeOptionOverrideKey,
  makePlayerWarRoomKey,
} from '../src/utils/multiYearWarRoomEngine';
import type { MultiTeamTradeEvaluation } from '../src/utils/tradeMachineEngine';

const BASE_THRESHOLDS: CbaSeasonThresholds = {
  seasonLabel: '2026-27',
  salaryFloor: 148_465_000,
  salaryCap: 164_961_000,
  luxuryTax: 200_428_000,
  firstApron: 209_015_000,
  secondApron: 221_686_000,
  nonTaxpayerMle: 15_044_000,
  roomMle: 9_366_000,
  taxpayerMle: 6_064_000,
  biAnnualException: 5_477_000,
  rookieMinimum: 1_272_870,
  veteranMinimum: 2_296_274,
  twoWaySalary: 636_435,
};

function makeContract(
  id: string,
  name: string,
  teamAbbr: string,
  salaries: Array<{ season: '2026-27' | '2027-28' | '2028-29' | '2029-30'; salary: number; option: 'GTD' | 'PO' | 'TO' | 'NG' }>
): PlayerContractRecord {
  const s26 = salaries.find((s) => s.season === '2026-27')?.salary ?? 0;
  return {
    id,
    playerId: id,
    espnId: id,
    name,
    nameNorm: name.toLowerCase(),
    teamId: `t_${teamAbbr}`,
    teamAbbr,
    teamName: `${teamAbbr} Team`,
    conference: 'West',
    position: 'SF',
    age: 27,
    experienceYears: 6,
    salary: s26,
    capPct: s26 / BASE_THRESHOLDS.salaryCap,
    incomingTradeValue: s26,
    outgoingTradeValue: s26,
    yearsRemaining: salaries.length,
    yearlySalaries: salaries.map((s) => ({
      season: s.season,
      salary: s.salary,
      option: s.option,
      isProjected: s.season !== '2026-27',
    })),
    optionType: 'GTD',
    isTwoWay: false,
    countsAgainstCap: true,
    tradeKickerPct: 0,
    tradeRestriction: false,
    poisonPill: false,
    baseYearCompensation: false,
    minimumSalaryException: false,
    dataQuality: 'official',
    gamesPlayed: 50,
    minutesPg: 32,
    pointsPg: 20,
    reboundsPg: 6,
    assistsPg: 5,
    stealsPg: 1.2,
    blocksPg: 0.7,
    tsPct: 60,
    gameScoreAvg: 16,
    valueScore: 70,
    valuePerMillion: 1.5,
    efficiencyTier: 'fair',
    efficiencyLabelEs: 'Acorde',
  } as unknown as PlayerContractRecord;
}

function makeMockLeagueTeams(): TeamSummary[] {
  const eastAbbrs = ['BOS', 'CLE', 'NYK', 'MIL', 'ORL', 'IND', 'MIA', 'PHI', 'ATL', 'CHI', 'DET', 'TOR', 'BKN', 'CHA', 'WAS'];
  const westAbbrs = ['OKC', 'DEN', 'MIN', 'LAL', 'DAL', 'PHX', 'GSW', 'HOU', 'MEM', 'SAC', 'LAC', 'SAS', 'POR', 'UTA', 'NOP'];

  const build = (abbr: string, conf: 'East' | 'West', rankIdx: number): TeamSummary => {
    const wins = Math.max(15, 56 - rankIdx * 3);
    const losses = 70 - wins;
    const netRtg = Math.round((9.5 - rankIdx * 1.4) * 10) / 10;
    const offRtg = Math.round((116 + netRtg / 2) * 10) / 10;
    const defRtg = Math.round((116 - netRtg / 2) * 10) / 10;
    const games = Array.from({ length: 20 }, (_, gIdx) => ({
      gameId: `${abbr}_g_${gIdx}`,
      date: `2027-02-${String((gIdx % 25) + 1).padStart(2, '0')}`,
      seasonLabel: '2026-27',
      isHome: gIdx % 2 === 0,
      opponentId: `t_OPP`,
      opponentAbbr: gIdx % 2 === 0 ? 'BOS' : 'OKC',
      opponentName: 'Opponent',
      result: (gIdx < Math.round((wins / 70) * 20) ? 'W' : 'L') as 'W' | 'L',
      ptsFor: Math.round(offRtg),
      ptsAgainst: Math.round(defRtg),
      diff: Math.round(netRtg),
      fgm: 41,
      fga: 88,
      fg3m: 13,
      fg3a: 36,
      ftm: 17,
      fta: 22,
      reb: 44,
      oreb: 10,
      ast: 26,
      stl: 7,
      blk: 5,
      tov: 13,
    }));

    return {
      id: `t_${abbr}`,
      abbreviation: abbr,
      name: `${abbr} Franchise`,
      conference: conf,
      division: conf === 'East' ? 'Atlantic' : 'Pacific',
      wins,
      losses,
      winPct: wins / 70,
      ptsAvg: offRtg,
      ptsAllowedAvg: defRtg,
      diffAvg: netRtg,
      offRtg,
      defRtg,
      netRtg,
      pace: 99,
      efgPct: 54.5,
      tovPct: 13.0,
      orebPct: 26.0,
      ftRate: 0.25,
      streakCode: 'W2',
      games,
    } as unknown as TeamSummary;
  };

  return [
    ...eastAbbrs.map((a, idx) => build(a, 'East', idx)),
    ...westAbbrs.map((a, idx) => build(a, 'West', idx)),
  ];
}

function makeMockPlayer(
  id: string,
  name: string,
  teamAbbr: string,
  stats: { mpg: number; pts: number; ast: number; reb: number; stl: number; blk: number; tsPct: number; tov: number; gmSc: number; pm: number }
): PlayerSummary {
  return {
    id,
    name,
    teamId: `t_${teamAbbr}`,
    teamAbbr,
    teamName: `${teamAbbr} Franchise`,
    position: 'SF',
    gamesPlayed: 55,
    minutesAvg: stats.mpg,
    ptsAvg: stats.pts,
    astAvg: stats.ast,
    rebAvg: stats.reb,
    stlAvg: stats.stl,
    blkAvg: stats.blk,
    tovAvg: stats.tov,
    tsPct: stats.tsPct,
    gameScoreAvg: stats.gmSc,
    plusMinusAvg: stats.pm,
    games: [],
  } as unknown as PlayerSummary;
}

describe('Fase 39 — Puente Trade Machine -> Playoffs Bo7 y Sala de Guerra 2026-2030', () => {
  it('reestima OffRtg/DefRtg/NetRtg y devuelve simulación Monte Carlo Bo7 100% determinista', () => {
    const teams = makeMockLeagueTeams();
    const starContract = makeContract('p_star', 'Estrella Alpha', 'WAS', [
      { season: '2026-27', salary: 42_000_000, option: 'GTD' },
    ]);
    const roleContract = makeContract('p_role', 'Suplente Beta', 'LAL', [
      { season: '2026-27', salary: 38_000_000, option: 'GTD' },
    ]);

    const players: PlayerSummary[] = [
      makeMockPlayer('p_star', 'Estrella Alpha', 'WAS', {
        mpg: 36.5,
        pts: 29.4,
        ast: 7.8,
        reb: 8.2,
        stl: 1.7,
        blk: 1.1,
        tsPct: 63.2,
        tov: 2.6,
        gmSc: 25.1,
        pm: 6.4,
      }),
      makeMockPlayer('p_role', 'Suplente Beta', 'LAL', {
        mpg: 18.0,
        pts: 7.2,
        ast: 1.4,
        reb: 2.8,
        stl: 0.5,
        blk: 0.2,
        tsPct: 52.1,
        tov: 1.8,
        gmSc: 5.0,
        pm: -3.2,
      }),
    ];

    const evaluation = {
      isOverallValid: true,
      strictMode: true,
      hasAnyPlayers: true,
      totalPlayersMoved: 2,
      totalPicksMoved: 1,
      totalSalaryMoved: 80_000_000,
      totalViolations: 0,
      editorialVerdictEs: 'Traspaso válido CBA.',
      teamResults: [
        {
          teamAbbr: 'LAL',
          teamName: 'LAL Franchise',
          outgoingPlayers: [roleContract],
          incomingItems: [{ player: starContract, fromTeamIdx: 1, fromTeamAbbr: 'WAS' }],
          totalOutgoingSalary: 38_000_000,
          totalIncomingSalary: 42_000_000,
        },
        {
          teamAbbr: 'WAS',
          teamName: 'WAS Franchise',
          outgoingPlayers: [starContract],
          incomingItems: [{ player: roleContract, fromTeamIdx: 0, fromTeamAbbr: 'LAL' }],
          totalOutgoingSalary: 42_000_000,
          totalIncomingSalary: 38_000_000,
        },
      ],
    } as unknown as MultiTeamTradeEvaluation;

    const runA = buildTradePlayoffsScenario({
      evaluation,
      teams,
      players,
      seasonLabel: '2026-27',
      iterations: 600,
    });
    const runB = buildTradePlayoffsScenario({
      evaluation,
      teams,
      players,
      seasonLabel: '2026-27',
      iterations: 600,
    });

    const lalA = runA.teams.find((t) => t.teamAbbr === 'LAL')!;
    const wasA = runA.teams.find((t) => t.teamAbbr === 'WAS')!;
    const lalB = runB.teams.find((t) => t.teamAbbr === 'LAL')!;

    expect(lalA.deltaNetRtg).toBeGreaterThan(1.5);
    expect(wasA.deltaNetRtg).toBeLessThan(-1.5);
    expect(lalA.postChampionPct).toBeGreaterThanOrEqual(lalA.preChampionPct);
    expect(runA.adjustedReport.east.length).toBe(15);
    expect(runA.adjustedReport.west.length).toBe(15);
    expect(runA.editorialVerdictEs.length).toBeGreaterThan(20);

    // Determinism check (seeded Mulberry32 PRNG)
    expect(lalA.postPlayoffsPct).toBe(lalB.postPlayoffsPct);
    expect(lalA.postConfFinalsPct).toBe(lalB.postConfFinalsPct);
    expect(lalA.postChampionPct).toBe(lalB.postChampionPct);
  });

  it('proyecta umbrales CBA 2026-2030 al +7% anual y recalcula Cap Space al rechazar PO/TO en vivo', () => {
    const projected = buildProjectedCbaThresholds(BASE_THRESHOLDS);
    expect(projected['2026-27'].salaryCap).toBe(BASE_THRESHOLDS.salaryCap);
    expect(projected['2026-27'].isProjected).toBe(false);
    expect(projected['2027-28'].isProjected).toBe(true);
    expect(projected['2027-28'].salaryCap).toBeCloseTo(
      BASE_THRESHOLDS.salaryCap * (1 + PROJECTED_CBA_GROWTH_RATE),
      -5
    );

    const star = makeContract('p1', 'Jugador Franquicia', 'BOS', [
      { season: '2026-27', salary: 52_000_000, option: 'GTD' },
      { season: '2027-28', salary: 56_000_000, option: 'GTD' },
      { season: '2028-29', salary: 60_000_000, option: 'PO' },
    ]);
    const starterPo = makeContract('p2', 'Escolta PO', 'BOS', [
      { season: '2026-27', salary: 36_000_000, option: 'GTD' },
      { season: '2027-28', salary: 38_000_000, option: 'PO' },
    ]);
    const bigTo = makeContract('p3', 'Pívot TO', 'BOS', [
      { season: '2026-27', salary: 28_000_000, option: 'GTD' },
      { season: '2027-28', salary: 30_000_000, option: 'TO' },
    ]);
    const vetGtd = makeContract('p4', 'Veterano GTD', 'BOS', [
      { season: '2026-27', salary: 72_000_000, option: 'GTD' },
      { season: '2027-28', salary: 70_000_000, option: 'GTD' },
    ]);

    const teamSheet = {
      teamId: 't_BOS',
      teamAbbr: 'BOS',
      teamName: 'Boston Celtics',
      conference: 'East',
      division: 'Atlantic',
      activePayroll: 188_000_000,
      players: [star, starterPo, bigTo, vetGtd],
    } as unknown as TeamCapSheet;

    const picks: FutureDraftPickItem[] = [
      {
        id: 'bos_2027_1',
        teamAbbr: 'BOS',
        year: 2027,
        round: 1,
        category: 'own',
        isControlled: true,
        isSwap: false,
        isProtected: false,
        protectionLabelEs: null,
        fromText: 'BOS',
        toText: '',
        summaryEs: '1ª Ronda 2027 propia',
        detailsEn: 'Own',
        stepienLocked: false,
        tradable: true,
        shortTradeLabel: '2027 1ª',
      },
      {
        id: 'bos_2029_1',
        teamAbbr: 'BOS',
        year: 2029,
        round: 1,
        category: 'incoming',
        isControlled: true,
        isSwap: true,
        isProtected: true,
        protectionLabelEs: 'Top-4',
        fromText: 'MEM',
        toText: '',
        summaryEs: '1ª Ronda 2029 vía MEM',
        detailsEn: 'Via MEM',
        stepienLocked: false,
        tradable: true,
        shortTradeLabel: '2029 1ª MEM',
      },
      {
        id: 'bos_2028_2',
        teamAbbr: 'BOS',
        year: 2028,
        round: 2,
        category: 'own',
        isControlled: true,
        isSwap: false,
        isProtected: false,
        protectionLabelEs: null,
        fromText: 'BOS',
        toText: '',
        summaryEs: '2ª Ronda 2028 propia',
        detailsEn: 'Own',
        stepienLocked: false,
        tradable: true,
        shortTradeLabel: '2028 2ª',
      },
    ];

    const draftInventory = {
      teamAbbr: 'BOS',
      teamName: 'Boston Celtics',
      controlledFirsts: 2,
      tradableFirsts: 1,
      stepienLockedFirsts: 1,
      controlledSeconds: 1,
      incomingFirsts: 1,
      incomingSeconds: 0,
      picks,
    } as unknown as TeamFutureDraftInventory;

    const baseProjection = buildFranchiseWarRoomProjection({
      teamSheet,
      baseThresholds: BASE_THRESHOLDS,
      futurePicksInventory: draftInventory,
    });

    expect(baseProjection.totalInteractiveOptions).toBe(3); // 2027-28 PO, 2027-28 TO, 2028-29 PO
    expect(baseProjection.seasons[1].activePayroll).toBe(194_000_000);
    expect(baseProjection.seasons[1].capSpace).toBe(0);
    expect(baseProjection.draftCapital.firstRoundTotal).toBe(2);
    expect(baseProjection.draftCapital.secondRoundTotal).toBe(1);
    expect(baseProjection.draftCapital.stepienWarningYears).toContain(2028);

    // Decline Team Option on bigTo (saves $30M in 2027-28 -> creates Cap Space!)
    const declineToPreset = buildWarRoomOptionPreset(teamSheet, 'decline_to');
    expect(Object.keys(declineToPreset)).toEqual([
      makeOptionOverrideKey(makePlayerWarRoomKey(bigTo), '2027-28'),
    ]);

    const afterDeclineTo = buildFranchiseWarRoomProjection({
      teamSheet,
      baseThresholds: BASE_THRESHOLDS,
      futurePicksInventory: draftInventory,
      optionOverrides: declineToPreset,
    });

    expect(afterDeclineTo.seasons[1].activePayroll).toBe(164_000_000);
    expect(afterDeclineTo.seasons[1].declinedOptionSavings).toBe(30_000_000);
    expect(afterDeclineTo.seasons[1].capSpace).toBeGreaterThan(10_000_000);
    expect(afterDeclineTo.activeDeclinedCount).toBe(1);

    // Decline all PO & TO options
    const declineAll = buildWarRoomOptionPreset(teamSheet, 'decline_all_options');
    const afterDeclineAll = buildFranchiseWarRoomProjection({
      teamSheet,
      baseThresholds: BASE_THRESHOLDS,
      futurePicksInventory: draftInventory,
      optionOverrides: declineAll,
    });
    expect(afterDeclineAll.activeDeclinedCount).toBe(3);
    expect(afterDeclineAll.totalDeclinedSavings).toBe(128_000_000);
    expect(afterDeclineAll.seasons[1].activePayroll).toBe(126_000_000);
  });
});
