import { describe, expect, it } from 'vitest';
import type {
  CbaSeasonThresholds,
  LeagueContractsPayload,
  NbaTransactionItem,
  PlayerContractRecord,
  TeamCapSheet,
  TradeExceptionRecord,
} from '../src/types/nba';
import {
  buildNewsCatalogContext,
  buildNewsFromExpiringTradeExceptions,
} from '../src/utils/newsEngine';
import {
  classifyTradeExceptionEligibility,
  classifyTradeExceptionUrgency,
  computeTpeLifeRemainingPct,
  getExpiringTradeExceptionAlerts,
  normalizeTeamTradeExceptions,
  subtractOneYearIso,
  summarizeLeagueTradeExceptions,
  TPE_CBA_ALLOWANCE,
} from '../src/utils/tradeExceptionsEngine';
import {
  classifyPayrollCbaTier,
  evaluateMultiTeamTrade,
} from '../src/utils/tradeMachineEngine';

const THRESHOLDS = {
  salaryCap: 164_960_000,
  salaryFloor: 148_464_000,
  luxuryTax: 200_430_000,
  firstApron: 209_020_000,
  secondApron: 221_690_000,
  nonTaxpayerMle: 15_000_000,
  taxpayerMle: 6_050_000,
  roomMle: 9_350_000,
  biAnnualException: 5_460_000,
  veteranMinimum: 2_450_000,
} as unknown as CbaSeasonThresholds;

function makeContract(overrides: Partial<PlayerContractRecord>): PlayerContractRecord {
  const salary = overrides.salary ?? 10_000_000;
  return {
    id: overrides.id ?? 'p1',
    name: overrides.name ?? 'Jugador Prueba',
    teamAbbr: overrides.teamAbbr ?? 'ATL',
    position: 'SF',
    age: 25,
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
    pointsPg: 13,
    reboundsPg: 5,
    assistsPg: 3,
    minutesPg: 27,
    sportingImpactScore: 52,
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
  players: PlayerContractRecord[],
  tradeExceptions: TradeExceptionRecord[] = []
): TeamCapSheet {
  return {
    teamAbbr,
    teamName: `${teamAbbr} Club`,
    conference: 'East',
    activePayroll,
    cbaTier: classifyPayrollCbaTier(activePayroll, THRESHOLDS),
    standardContractsCount: 14,
    twoWayContractsCount: 2,
    players,
    tradeExceptions,
    totalTradeExceptionAmount: tradeExceptions.reduce((acc, t) => acc + t.amount, 0),
  } as unknown as TeamCapSheet;
}

function makeTpe(overrides: Partial<TradeExceptionRecord>): TradeExceptionRecord {
  return {
    id: overrides.id ?? 'tpe-1',
    teamAbbr: overrides.teamAbbr ?? 'ATL',
    teamName: overrides.teamName ?? 'Atlanta Hawks',
    conference: overrides.conference ?? 'East',
    amount: overrides.amount ?? 12_000_000,
    expirationDate: overrides.expirationDate ?? '2027-07-06',
    createdDate: overrides.createdDate ?? '2026-07-06',
    daysRemaining: overrides.daysRemaining ?? 180,
    urgency: overrides.urgency ?? 'ok',
    originPlayerId: overrides.originPlayerId ?? '1629027',
    originPlayerName: overrides.originPlayerName ?? 'Dejounte Murray',
    originFromTeamAbbr: overrides.originFromTeamAbbr ?? 'NOP',
    originFromTeamName: overrides.originFromTeamName ?? 'New Orleans Pelicans',
    originSummaryEs:
      overrides.originSummaryEs ?? 'Traspaso de Dejounte Murray con New Orleans Pelicans',
    originTradeId: overrides.originTradeId ?? null,
    cbaTier: overrides.cbaTier ?? 'over_cap',
    cbaEligibility: overrides.cbaEligibility ?? 'usable',
    triggersFirstApronHardCap: true,
    cbaEligibilityNoteEs: 'Utilizable hasta importe + $250K sin agregar salarios.',
    source: 'fanspo_official',
    ...overrides,
  };
}

describe('tradeExceptionsEngine normalization, alerts and summaries', () => {
  it('handles leap-year Feb 29 -> Feb 28 safely when computing createdDate', () => {
    expect(subtractOneYearIso('2028-02-29')).toBe('2027-02-28');
    expect(subtractOneYearIso('2027-07-06')).toBe('2026-07-06');
    expect(computeTpeLifeRemainingPct('2026-01-01', '2027-01-01', '2026-07-02')).toBeGreaterThan(45);
  });

  it('filters out non-trade, inactive and expired exceptions, matches archived trade and recovers missing player name', () => {
    const archivedTrade: NbaTransactionItem = {
      id: 'tx-atl-nop-1',
      date: '2026-07-07',
      category: 'trade',
      teamsInvolved: ['ATL', 'NOP'],
      players: [{ id: '1629027', name: 'Dejounte Murray', teamAbbr: 'NOP' }],
      tradeBreakdown: {
        tradeGroupId: 'grp-1',
        teamCount: 2,
        sides: [
          {
            teamAbbr: 'ATL',
            sent: [{ kind: 'player', label: 'Dejounte Murray' }],
            received: [{ kind: 'pick', label: '2027 1st Round Pick' }],
          },
          {
            teamAbbr: 'NOP',
            sent: [{ kind: 'pick', label: '2027 1st Round Pick' }],
            received: [{ kind: 'player', label: 'Dejounte Murray' }],
          },
        ],
      },
    } as unknown as NbaTransactionItem;

    const normalized = normalizeTeamTradeExceptions({
      rawExceptions: [
        // Valid trade exception with missing playerName (should recover from archive)
        {
          id: 'tpe-valid-1',
          amount: 14_500_000,
          expiration: '2027-07-06T00:00:00Z',
          isActive: true,
          exceptionType: 'trade',
          playerId: '0',
          playerName: null,
          fromTeamAbbr: 'NOP',
        },
        // Non-trade exception (Bi-Annual) must be filtered out
        {
          id: 'bae-ignore',
          amount: 5_100_000,
          expiration: '2027-07-06',
          isActive: true,
          exceptionType: 'bi-annual',
        },
        // Inactive TPE must be filtered out
        {
          id: 'tpe-inactive',
          amount: 9_000_000,
          expiration: '2027-07-06',
          isActive: false,
          exceptionType: 'trade',
        },
        // Expired TPE must be filtered out
        {
          id: 'tpe-expired',
          amount: 8_000_000,
          expiration: '2026-12-01',
          isActive: true,
          exceptionType: 'trade',
        },
        // Unsafe headshot URL must be stripped
        {
          id: 'tpe-headshot-sanitize',
          amount: 6_200_000,
          expiration: '2026-12-20',
          isActive: true,
          exceptionType: 'trade',
          playerId: '1630162',
          playerName: 'Jugador X',
          playerHeadshot: 'https://evil.example/avatar.png',
          fromTeamAbbr: 'BOS',
        },
      ],
      teamAbbr: 'ATL',
      teamName: 'Atlanta Hawks',
      conference: 'East',
      cbaTier: 'over_cap',
      referenceDateIso: '2026-12-15',
      transactionsArchive: [archivedTrade],
    });

    expect(normalized).toHaveLength(2);
    expect(normalized[0].id).toBe('tpe-valid-1');
    expect(normalized[0].originTradeId).toBe('tx-atl-nop-1');
    expect(normalized[0].originPlayerName).toBe('Dejounte Murray');
    expect(normalized[0].originSummaryEs).toContain('Dejounte Murray');
    expect(normalized[0].cbaEligibility).toBe('usable');
    expect(normalized[1].id).toBe('tpe-headshot-sanitize');
    expect(normalized[1].originPlayerHeadshot).toBeUndefined();
    expect(normalized[1].urgency).toBe('expiring_7d');
  });

  it('classifies CBA eligibility and urgency thresholds accurately', () => {
    expect(classifyTradeExceptionEligibility('first_apron').eligibility).toBe('blocked_first_apron');
    expect(classifyTradeExceptionEligibility('second_apron').eligibility).toBe('blocked_second_apron');
    expect(classifyTradeExceptionEligibility('luxury_tax').eligibility).toBe('usable');
    expect(classifyTradeExceptionUrgency(-1)).toBe('expired');
    expect(classifyTradeExceptionUrgency(7)).toBe('expiring_7d');
    expect(classifyTradeExceptionUrgency(30)).toBe('expiring_30d');
    expect(classifyTradeExceptionUrgency(31)).toBe('ok');
  });

  it('summarizes league TPEs and selects only <30d and >=$5M alert candidates', () => {
    const items = [
      makeTpe({ id: 'a1', teamAbbr: 'ATL', amount: 18_000_000, daysRemaining: 5, urgency: 'expiring_7d' }),
      makeTpe({ id: 'a2', teamAbbr: 'BOS', amount: 6_500_000, daysRemaining: 28, urgency: 'expiring_30d', cbaEligibility: 'blocked_second_apron' }),
      // Below $5M threshold -> excluded from alerts
      makeTpe({ id: 'a3', teamAbbr: 'MIA', amount: 4_900_000, daysRemaining: 10, urgency: 'expiring_30d' }),
      // Over 30 days -> excluded from alerts
      makeTpe({ id: 'a4', teamAbbr: 'DAL', amount: 22_000_000, daysRemaining: 45, urgency: 'ok' }),
    ];

    const summary = summarizeLeagueTradeExceptions(items);
    expect(summary.totalActiveCount).toBe(4);
    expect(summary.teamsWithExceptionsCount).toBe(4);
    expect(summary.blockedByApronCount).toBe(1);
    expect(summary.expiringSoon30dCount).toBe(3);
    expect(summary.expiringCritical7dCount).toBe(1);
    expect(summary.alertCandidatesCount).toBe(2);
    expect(summary.largestException?.id).toBe('a4');

    const alerts = getExpiringTradeExceptionAlerts(items);
    expect(alerts.map((a) => a.id)).toEqual(['a1', 'a2']);
  });
});

describe('tradeMachineEngine CBA 2023 TPE validation', () => {
  it('absorbs an incoming contract cleanly using a TPE within amount + $250K and flags Hard Cap at 1st Apron', () => {
    const incomingPlayer = makeContract({
      id: 'in-1',
      name: 'Wing Target',
      teamAbbr: 'CHI',
      salary: 12_200_000, // <= 12,000,000 + 250,000
    });
    const tpe = makeTpe({
      id: 'tpe-atl-12m',
      teamAbbr: 'ATL',
      amount: 12_000_000,
    });

    const teamsList = [
      makeTeamSheet('ATL', 175_000_000, [], [tpe]), // post = 187.2M (< 1st Apron 209.02M)
      makeTeamSheet('CHI', 170_000_000, [incomingPlayer]),
    ];

    const result = evaluateMultiTeamTrade({
      teamCount: 2,
      strictMode: true,
      tradeTeams: ['ATL', 'CHI', 'BOS', 'MIA'],
      outgoingPlayerIds: { 0: new Set(), 1: new Set(['in-1']) },
      playerDestinations: {},
      tpeAssignmentsByTeam: { 0: { 'in-1': 'tpe-atl-12m' } },
      teamsList,
      thresholds: THRESHOLDS,
    });

    expect(result.isOverallValid).toBe(true);
    expect(result.teamResults[0].isCbaValid).toBe(true);
    expect(result.teamResults[0].tpeAbsorbedSalary).toBe(12_200_000);
    expect(result.teamResults[0].hardCappedAtFirstApron).toBe(true);
    expect(result.teamResults[0].usedTradeExceptions).toHaveLength(1);
    expect(result.teamResults[0].appliedRuleEs).toContain('TPE');
    expect(result.teamResults[0].warningsEs.some((w) => w.includes('Hard Cap'))).toBe(true);
  });

  it('rejects TPE absorption when incoming salary exceeds TPE + $250K (cannot combine with outgoing salary)', () => {
    const atlOutgoing = makeContract({ id: 'out-atl', teamAbbr: 'ATL', salary: 5_000_000 });
    const chiIncoming = makeContract({
      id: 'in-big',
      name: 'Expensive Wing',
      teamAbbr: 'CHI',
      salary: 12_000_000 + TPE_CBA_ALLOWANCE + 100_000, // $12.35M > $12.25M TPE cap
    });
    const tpe = makeTpe({ id: 'tpe-atl-12m', teamAbbr: 'ATL', amount: 12_000_000 });

    const teamsList = [
      makeTeamSheet('ATL', 175_000_000, [atlOutgoing], [tpe]),
      makeTeamSheet('CHI', 170_000_000, [chiIncoming]),
    ];

    const result = evaluateMultiTeamTrade({
      teamCount: 2,
      strictMode: true,
      tradeTeams: ['ATL', 'CHI', 'BOS', 'MIA'],
      outgoingPlayerIds: { 0: new Set(['out-atl']), 1: new Set(['in-big']) },
      playerDestinations: {},
      tpeAssignmentsByTeam: { 0: { 'in-big': 'tpe-atl-12m' } },
      teamsList,
      thresholds: THRESHOLDS,
    });

    expect(result.isOverallValid).toBe(false);
    expect(result.teamResults[0].isCbaValid).toBe(false);
    expect(
      result.teamResults[0].violationsEs.some((v) => v.includes('TPE insuficiente'))
    ).toBe(true);
  });

  it('blocks TPE usage for 1st/2nd Apron teams and rejects trades breaching 1st Apron Hard Cap', () => {
    const incomingPlayer = makeContract({
      id: 'in-2',
      name: 'Bench Scorer',
      teamAbbr: 'CHI',
      salary: 10_000_000,
    });
    const bosTpe = makeTpe({
      id: 'tpe-bos-12m',
      teamAbbr: 'BOS',
      amount: 12_000_000,
      cbaTier: 'second_apron',
      cbaEligibility: 'blocked_second_apron',
    });

    // Case A: Team already in 2nd Apron cannot use pre-existing TPE
    const resApron = evaluateMultiTeamTrade({
      teamCount: 2,
      strictMode: true,
      tradeTeams: ['BOS', 'CHI', 'ATL', 'MIA'],
      outgoingPlayerIds: { 0: new Set(), 1: new Set(['in-2']) },
      playerDestinations: {},
      tpeAssignmentsByTeam: { 0: { 'in-2': 'tpe-bos-12m' } },
      teamsList: [
        makeTeamSheet('BOS', 225_000_000, [], [bosTpe]),
        makeTeamSheet('CHI', 170_000_000, [incomingPlayer]),
      ],
      thresholds: THRESHOLDS,
    });
    expect(resApron.isOverallValid).toBe(false);
    expect(
      resApron.teamResults[0].violationsEs.some((v) => v.includes('prohíbe utilizar la TPE'))
    ).toBe(true);

    // Case B: Team below 1st Apron ($203M) absorbs $10M TPE -> post $213M > 1st Apron ($209.02M) -> Hard Cap breach!
    const hardCapTpe = makeTpe({ id: 'tpe-mia-12m', teamAbbr: 'MIA', amount: 12_000_000 });
    const resHardCap = evaluateMultiTeamTrade({
      teamCount: 2,
      strictMode: true,
      tradeTeams: ['MIA', 'CHI', 'ATL', 'BOS'],
      outgoingPlayerIds: { 0: new Set(), 1: new Set(['in-2']) },
      playerDestinations: {},
      tpeAssignmentsByTeam: { 0: { 'in-2': 'tpe-mia-12m' } },
      teamsList: [
        makeTeamSheet('MIA', 203_000_000, [], [hardCapTpe]),
        makeTeamSheet('CHI', 170_000_000, [incomingPlayer]),
      ],
      thresholds: THRESHOLDS,
    });
    expect(resHardCap.isOverallValid).toBe(false);
    expect(resHardCap.teamResults[0].hardCappedAtFirstApron).toBe(true);
    expect(
      resHardCap.teamResults[0].violationsEs.some((v) => v.includes('Hard Cap'))
    ).toBe(true);
  });
});

describe('buildNewsFromExpiringTradeExceptions', () => {
  it('generates deterministic Spanish trade_market news alerts for <30d and >=$5M TPEs', () => {
    const criticalTpe = makeTpe({
      id: 'tpe-crit',
      teamAbbr: 'ATL',
      teamName: 'Atlanta Hawks',
      amount: 16_000_000,
      daysRemaining: 4,
      urgency: 'expiring_7d',
      expirationDate: '2026-12-19',
    });
    const warningTpe = makeTpe({
      id: 'tpe-warn',
      teamAbbr: 'DAL',
      teamName: 'Dallas Mavericks',
      amount: 7_500_000,
      daysRemaining: 22,
      urgency: 'expiring_30d',
      expirationDate: '2027-01-06',
    });
    const ignoredSmallTpe = makeTpe({
      id: 'tpe-small',
      teamAbbr: 'MIA',
      teamName: 'Miami Heat',
      amount: 2_500_000,
      daysRemaining: 5,
      urgency: 'expiring_7d',
    });

    const contractsPayload = {
      generatedAt: '2026-12-15T12:00:00Z',
      source: 'disk_cache',
      thresholds: THRESHOLDS,
      teams: [
        makeTeamSheet('ATL', 175_000_000, [], [criticalTpe]),
        makeTeamSheet('DAL', 180_000_000, [], [warningTpe]),
        makeTeamSheet('MIA', 185_000_000, [], [ignoredSmallTpe]),
      ],
    } as unknown as LeagueContractsPayload;

    const catalog = buildNewsCatalogContext([], []);
    const newsItems = buildNewsFromExpiringTradeExceptions(
      contractsPayload,
      catalog,
      '2026-12-15T12:00:00Z'
    );

    expect(newsItems).toHaveLength(2);
    expect(newsItems[0].category).toBe('trade_market');
    expect(newsItems[0].impactTier).toBe('breaking');
    expect(newsItems[0].headlineEs).toContain('TPE');
    expect(newsItems[1].impactTier).toBe('featured');
    expect(newsItems[1].teamAbbrs).toContain('DAL');
  });
});
