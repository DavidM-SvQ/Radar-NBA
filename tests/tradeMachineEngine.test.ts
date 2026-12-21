import { describe, expect, it } from 'vitest';
import type {
  CbaSeasonThresholds,
  NbaTransactionItem,
  PlayerContractRecord,
  TeamCapSheet,
} from '../src/types/nba';
import {
  buildHistoricalTradeReplayState,
  classifyPayrollCbaTier,
  estimateLuxuryTaxBill,
  evaluateMultiTeamTrade,
} from '../src/utils/tradeMachineEngine';

const THRESHOLDS = {
  salaryCap: 154_647_000,
  salaryFloor: 139_182_300,
  luxuryTax: 187_895_000,
  firstApron: 195_945_000,
  secondApron: 207_824_000,
  nonTaxpayerMle: 14_104_000,
  taxpayerMle: 5_685_000,
  roomMle: 8_781_000,
  biAnnualException: 5_134_000,
  veteranMinimum: 2_300_000,
} as unknown as CbaSeasonThresholds;

function makeContract(overrides: Partial<PlayerContractRecord>): PlayerContractRecord {
  const salary = overrides.salary ?? 15_000_000;
  return {
    id: overrides.id ?? 'p1',
    name: overrides.name ?? 'Jugador Prueba',
    teamAbbr: overrides.teamAbbr ?? 'BOS',
    position: 'SF',
    age: 26,
    salary,
    outgoingTradeValue: salary,
    incomingTradeValue: salary,
    guaranteedSalary: salary,
    yearsRemaining: 2,
    contractType: 'standard',
    isTwoWay: false,
    isExpiring: false,
    minimumSalaryException: salary <= THRESHOLDS.veteranMinimum,
    tradeKickerPct: 0,
    tradeRestriction: false,
    pointsPg: 14,
    reboundsPg: 5,
    assistsPg: 3,
    minutesPg: 28,
    sportingImpactScore: 55,
    yearlySalaries: [
      { season: '2026-27', salary, option: 'none' },
      { season: '2027-28', salary, option: 'none' },
    ],
    ...overrides,
  } as unknown as PlayerContractRecord;
}

function makeTeamSheet(
  teamAbbr: string,
  activePayroll: number,
  players: PlayerContractRecord[]
): TeamCapSheet {
  return {
    teamAbbr,
    teamName: `${teamAbbr} Club`,
    activePayroll,
    cbaTier: classifyPayrollCbaTier(activePayroll, THRESHOLDS),
    standardContractsCount: 14,
    twoWayContractsCount: 2,
    players,
  } as unknown as TeamCapSheet;
}

describe('tradeMachineEngine CBA rules', () => {
  it('classifies CBA payroll tiers accurately', () => {
    expect(classifyPayrollCbaTier(130_000_000, THRESHOLDS)).toBe('under_floor');
    expect(classifyPayrollCbaTier(145_000_000, THRESHOLDS)).toBe('under_cap');
    expect(classifyPayrollCbaTier(165_000_000, THRESHOLDS)).toBe('over_cap');
    expect(classifyPayrollCbaTier(190_000_000, THRESHOLDS)).toBe('luxury_tax');
    expect(classifyPayrollCbaTier(200_000_000, THRESHOLDS)).toBe('first_apron');
    expect(classifyPayrollCbaTier(215_000_000, THRESHOLDS)).toBe('second_apron');
  });

  it('estimates progressive luxury tax bill cleanly', () => {
    expect(estimateLuxuryTaxBill(180_000_000, THRESHOLDS)).toBe(0);
    // $2M into first bracket (1.5x) = $3,000,000
    expect(estimateLuxuryTaxBill(THRESHOLDS.luxuryTax + 2_000_000, THRESHOLDS)).toBe(3_000_000);
    // $7.7M excess = $5.7M * 1.5 + $2M * 1.75 = $8.55M + $3.5M = $12,050,000
    expect(estimateLuxuryTaxBill(THRESHOLDS.luxuryTax + 7_700_000, THRESHOLDS)).toBe(12_050_000);
  });

  it('allows under-cap team to absorb larger salary using Cap Space', () => {
    const capOut = makeContract({ id: 'a1', teamAbbr: 'UTA', salary: 5_000_000 });
    const bigIn = makeContract({ id: 'b1', teamAbbr: 'LAL', salary: 22_000_000 });

    const teamsList = [
      makeTeamSheet('UTA', 135_000_000, [capOut]), // post = 152M <= 154.6M cap
      makeTeamSheet('LAL', 175_000_000, [bigIn]), // post = 158M (sending 22M, receiving 5M)
    ];

    const result = evaluateMultiTeamTrade({
      teamCount: 2,
      strictMode: true,
      tradeTeams: ['UTA', 'LAL', 'BOS', 'MIA'],
      outgoingPlayerIds: { 0: new Set(['a1']), 1: new Set(['b1']) },
      playerDestinations: {},
      teamsList,
      thresholds: THRESHOLDS,
    });

    expect(result.isOverallValid).toBe(true);
    expect(result.totalViolations).toBe(0);
    expect(result.teamResults[0].appliedRuleEs).toContain('Cap Space');
  });

  it('blocks 2nd Apron anti-aggregation (combining 2 smaller contracts for 1 larger contract)', () => {
    const small1 = makeContract({ id: 's1', name: 'Role A', teamAbbr: 'BOS', salary: 12_000_000 });
    const small2 = makeContract({ id: 's2', name: 'Role B', teamAbbr: 'BOS', salary: 10_000_000 });
    const star = makeContract({ id: 'st1', name: 'Star C', teamAbbr: 'DET', salary: 20_000_000 });

    const teamsList = [
      makeTeamSheet('BOS', 212_000_000, [small1, small2]), // 2nd Apron; sending 22M, taking 20M (<=22M), BUT aggregating!
      makeTeamSheet('DET', 145_000_000, [star]),
    ];

    const result = evaluateMultiTeamTrade({
      teamCount: 2,
      strictMode: true,
      tradeTeams: ['BOS', 'DET', 'LAL', 'MIA'],
      outgoingPlayerIds: { 0: new Set(['s1', 's2']), 1: new Set(['st1']) },
      playerDestinations: {},
      teamsList,
      thresholds: THRESHOLDS,
    });

    expect(result.isOverallValid).toBe(false);
    expect(result.teamResults[0].isCbaValid).toBe(false);
    expect(result.teamResults[0].violationsEs.some((v) => v.includes('agregación'))).toBe(true);
  });

  it('applies Trade Kicker to effective incoming salary and flags 1st Apron violation', () => {
    const outA = makeContract({ id: 'a1', teamAbbr: 'NYK', salary: 20_000_000 });
    const inB = makeContract({
      id: 'b1',
      name: 'Kicker Guy',
      teamAbbr: 'CHI',
      salary: 19_500_000,
      tradeKickerPct: 10, // effective incoming = 21,450,000 > 20M!
    });

    const teamsList = [
      makeTeamSheet('NYK', 199_000_000, [outA]), // 1st Apron strict 100%
      makeTeamSheet('CHI', 160_000_000, [inB]),
    ];

    const result = evaluateMultiTeamTrade({
      teamCount: 2,
      strictMode: true,
      tradeTeams: ['NYK', 'CHI', 'BOS', 'LAL'],
      outgoingPlayerIds: { 0: new Set(['a1']), 1: new Set(['b1']) },
      playerDestinations: {},
      teamsList,
      thresholds: THRESHOLDS,
    });

    expect(result.teamResults[0].totalEffectiveIncomingSalary).toBe(21_450_000);
    expect(result.teamResults[0].isCbaValid).toBe(false);
    expect(result.teamResults[0].warningsEs.some((w) => w.includes('Trade Kicker'))).toBe(true);
  });

  it('replays an already-executed trade in its true original direction with pre-trade rosters, official salaries, and accurate stat deltas', () => {
    // Post-trade live rosters: Hachimura/DJJ/Dunn are already on DEN; Gordon/Nnaji are already on LAC
    const rui = makeContract({
      id: 'p:1629060',
      playerId: '1629060',
      name: 'Rui Hachimura',
      teamAbbr: 'DEN',
      salary: 14_000_000,
      dataQuality: 'official_espn',
      pointsPg: 14.0,
      reboundsPg: 6.2,
      assistsPg: 1.6,
      minutesPg: 29.7,
      sportingImpactScore: 32.6,
    });
    const djj = makeContract({
      id: 'p:1627884',
      playerId: '1627884',
      name: 'Derrick Jones Jr.',
      teamAbbr: 'DEN',
      salary: 10_476_190,
      dataQuality: 'official_espn',
      pointsPg: 10.8,
      reboundsPg: 4.4,
      assistsPg: 1.1,
      minutesPg: 27.8,
      sportingImpactScore: 29.1,
    });
    const dunn = makeContract({
      id: 'p:1627739',
      playerId: '1627739',
      name: 'Kris Dunn',
      teamAbbr: 'DEN',
      salary: 5_684_800,
      dataQuality: 'official_espn',
      pointsPg: 6.1,
      reboundsPg: 3.8,
      assistsPg: 3.7,
      minutesPg: 23.8,
      sportingImpactScore: 22.0,
    });
    const gordon = makeContract({
      id: 'p:203932',
      playerId: '203932',
      name: 'Aaron Gordon',
      teamAbbr: 'LAC',
      salary: 31_978_037,
      dataQuality: 'official_espn',
      pointsPg: 10.0,
      reboundsPg: 4.9,
      assistsPg: 2.4,
      minutesPg: 28.2,
      sportingImpactScore: 26.8,
    });
    const nnaji = makeContract({
      id: 'p:1630192',
      playerId: '1630192',
      name: 'Zeke Nnaji',
      teamAbbr: 'LAC',
      salary: 7_466_667,
      dataQuality: 'official_espn',
      pointsPg: 2.1,
      reboundsPg: 0.4,
      assistsPg: 0.1,
      minutesPg: 3.6,
      sportingImpactScore: 7.2,
    });
    const jokic = makeContract({
      id: 'p:203999',
      playerId: '203999',
      name: 'Nikola Jokic',
      teamAbbr: 'DEN',
      salary: 170_000_000,
      dataQuality: 'official_espn',
    });
    const kawhi = makeContract({
      id: 'p:202695',
      playerId: '202695',
      name: 'Kawhi Leonard',
      teamAbbr: 'LAC',
      salary: 140_000_000,
      dataQuality: 'official_espn',
    });

    const livePostTradeTeams = [
      makeTeamSheet('DEN', 200_160_990, [jokic, rui, djj, dunn]),
      makeTeamSheet('LAC', 179_444_704, [kawhi, gordon, nnaji]),
    ];

    const executedTx = {
      id: 'trade:2026-12-16:trade-2026021',
      date: '2026-12-16',
      season: '2026-27',
      category: 'trade',
      categoryLabelEs: 'Traspaso',
      headlineEs: 'Traspaso de altura entre Denver y Clippers',
      summaryEs: 'Denver envía a Aaron Gordon y Zeke Nnaji a Clippers.',
      summaryOrigin: 'gemini',
      rawDescriptions: [],
      source: 'merged',
      sourceLabel: 'NBA.com + ESPN',
      primaryTeamAbbr: 'DEN',
      teamsInvolved: ['DEN', 'LAC'],
      conferences: ['West'],
      players: [],
      contractTerms: null,
      importanceScore: 95,
      tradeBreakdown: {
        tradeGroupId: 'Trade 2026021',
        teamCount: 2,
        totalPlayersMoved: 5,
        totalPicksAssets: 2,
        totalSalaryMoved: 69_605_694,
        hasCash: false,
        hasTpe: true,
        sides: [
          {
            teamAbbr: 'DEN',
            teamName: 'Denver Nuggets',
            conference: 'West',
            received: [
              { kind: 'player', label: 'Rui Hachimura', player: { name: 'Rui Hachimura', playerId: '1629060', salary2026_27: 14_000_000, salarySource: 'official' }, fromTeamAbbr: 'LAC', toTeamAbbr: 'DEN' },
              { kind: 'player', label: 'Derrick Jones Jr.', player: { name: 'Derrick Jones Jr.', playerId: '1627884', salary2026_27: 10_476_190, salarySource: 'official' }, fromTeamAbbr: 'LAC', toTeamAbbr: 'DEN' },
              { kind: 'player', label: 'Kris Dunn', player: { name: 'Kris Dunn', playerId: '1627739', salary2026_27: 5_684_800, salarySource: 'official' }, fromTeamAbbr: 'LAC', toTeamAbbr: 'DEN' },
            ],
            sent: [
              { kind: 'player', label: 'Aaron Gordon', player: { name: 'Aaron Gordon', playerId: '203932', salary2026_27: 31_978_037, salarySource: 'official' }, fromTeamAbbr: 'DEN', toTeamAbbr: 'LAC' },
              { kind: 'player', label: 'Zeke Nnaji', player: { name: 'Zeke Nnaji', playerId: '1630192', salary2026_27: 7_466_667, salarySource: 'official' }, fromTeamAbbr: 'DEN', toTeamAbbr: 'LAC' },
            ],
            incomingSalary2026_27: 30_160_990,
            outgoingSalary2026_27: 39_444_704,
            netSalaryDelta: -9_283_714,
            prePayrollEstimated: 209_444_704,
            postPayrollEstimated: 200_160_990,
            preCbaTier: 'second_apron',
            postCbaTier: 'first_apron',
            tierChanged: true,
            tpeCreatedEstimated: 9_283_714,
          },
          {
            teamAbbr: 'LAC',
            teamName: 'LA Clippers',
            conference: 'West',
            received: [
              { kind: 'player', label: 'Aaron Gordon', player: { name: 'Aaron Gordon', playerId: '203932', salary2026_27: 31_978_037, salarySource: 'official' }, fromTeamAbbr: 'DEN', toTeamAbbr: 'LAC' },
              { kind: 'player', label: 'Zeke Nnaji', player: { name: 'Zeke Nnaji', playerId: '1630192', salary2026_27: 7_466_667, salarySource: 'official' }, fromTeamAbbr: 'DEN', toTeamAbbr: 'LAC' },
            ],
            sent: [
              { kind: 'player', label: 'Rui Hachimura', player: { name: 'Rui Hachimura', playerId: '1629060', salary2026_27: 14_000_000, salarySource: 'official' }, fromTeamAbbr: 'LAC', toTeamAbbr: 'DEN' },
              { kind: 'player', label: 'Derrick Jones Jr.', player: { name: 'Derrick Jones Jr.', playerId: '1627884', salary2026_27: 10_476_190, salarySource: 'official' }, fromTeamAbbr: 'LAC', toTeamAbbr: 'DEN' },
              { kind: 'player', label: 'Kris Dunn', player: { name: 'Kris Dunn', playerId: '1627739', salary2026_27: 5_684_800, salarySource: 'official' }, fromTeamAbbr: 'LAC', toTeamAbbr: 'DEN' },
            ],
            incomingSalary2026_27: 39_444_704,
            outgoingSalary2026_27: 30_160_990,
            netSalaryDelta: 9_283_714,
            prePayrollEstimated: 170_160_990,
            postPayrollEstimated: 179_444_704,
            preCbaTier: 'over_cap',
            postCbaTier: 'over_cap',
            tierChanged: false,
            tpeCreatedEstimated: null,
          },
        ],
      },
    } as unknown as NbaTransactionItem;

    const replay = buildHistoricalTradeReplayState({
      transaction: executedTx,
      teamsList: livePostTradeTeams,
      thresholds: THRESHOLDS,
    });
    expect(replay).not.toBeNull();
    expect(replay!.isPreTradeSnapshot).toBe(true);

    const evaluation = evaluateMultiTeamTrade({
      teamCount: replay!.teamCount,
      strictMode: true,
      tradeTeams: replay!.teams,
      outgoingPlayerIds: replay!.outgoingPlayerIds,
      playerDestinations: replay!.playerDestinations,
      teamsList: replay!.replayTeamsList,
      thresholds: THRESHOLDS,
    });

    const denRes = evaluation.teamResults.find((r) => r.teamAbbr === 'DEN')!;
    const lacRes = evaluation.teamResults.find((r) => r.teamAbbr === 'LAC')!;

    // True direction: DEN sends Gordon + Nnaji ($39.44M), receives Rui + DJJ + Dunn ($30.16M)
    expect(denRes.outgoingPlayers.map((p) => p.name)).toEqual(
      expect.arrayContaining(['Aaron Gordon', 'Zeke Nnaji'])
    );
    expect(denRes.incomingItems.map((i) => i.player.name)).toEqual(
      expect.arrayContaining(['Rui Hachimura', 'Derrick Jones Jr.', 'Kris Dunn'])
    );
    expect(denRes.totalOutgoingSalary).toBe(39_444_704);
    expect(denRes.totalIncomingSalary).toBe(30_160_990);
    expect(denRes.salaryDelta).toBe(-9_283_714);

    // Accurate sporting deltas: DEN GAINS +18.8 PTS, +9.1 REB, +3.9 AST, +49.7 IMPACTO
    expect(denRes.ptsDelta).toBeCloseTo(18.8, 1);
    expect(denRes.rebDelta).toBeCloseTo(9.1, 1);
    expect(denRes.astDelta).toBeCloseTo(3.9, 1);
    expect(denRes.impactDelta).toBeCloseTo(49.7, 1);

    // LAC is the exact mirror
    expect(lacRes.outgoingPlayers.map((p) => p.name)).toEqual(
      expect.arrayContaining(['Rui Hachimura', 'Derrick Jones Jr.', 'Kris Dunn'])
    );
    expect(lacRes.incomingItems.map((i) => i.player.name)).toEqual(
      expect.arrayContaining(['Aaron Gordon', 'Zeke Nnaji'])
    );
    expect(lacRes.ptsDelta).toBeCloseTo(-18.8, 1);
  });
});

