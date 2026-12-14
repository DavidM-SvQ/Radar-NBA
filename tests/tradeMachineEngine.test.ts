import { describe, expect, it } from 'vitest';
import type { CbaSeasonThresholds, PlayerContractRecord, TeamCapSheet } from '../src/types/nba';
import {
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
});
