import { describe, expect, it } from 'vitest';
import type {
  PlayerContractRecord,
  RosterPlayerItem,
  TeamCapSheet,
} from '../src/types/nba';
import { getCountryFlagDataUrl } from '../src/utils/countryFlags';
import { resolvePlayerShootingHand } from '../src/utils/playerShootingHand';
import {
  buildTeamRosterContractMatrix,
  filterAndSortRosterContracts,
} from '../src/utils/teamRosterContractsEngine';

function makeContract(
  overrides: Partial<PlayerContractRecord> & { id: string; name: string; salary: number }
): PlayerContractRecord {
  const { id, name, salary, ...rest } = overrides;
  return {
    id,
    playerId: null,
    espnId: null,
    name,
    nameNorm: name.toLowerCase(),
    teamId: '1610612738',
    teamAbbr: 'BOS',
    teamName: 'Boston Celtics',
    conference: 'East',
    position: 'F',
    age: 26,
    experienceYears: 6,
    salary,
    capPct: 20,
    incomingTradeValue: salary,
    outgoingTradeValue: salary,
    yearsRemaining: 2,
    yearlySalaries: [
      { season: '2026-27', salary, option: 'GTD', isProjected: false },
      { season: '2027-28', salary: Math.round(salary * 1.05), option: 'GTD', isProjected: false },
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
    gamesPlayed: 60,
    minutesPg: 32,
    pointsPg: 20,
    reboundsPg: 6,
    assistsPg: 4,
    usgPct: 25,
    tsPct: 60,
    sportingImpactScore: 80,
    valuePerMillion: 2.5,
    efficiencyTier: 'acorde',
    ...rest,
  };
}

function makeCapSheet(players: PlayerContractRecord[], withFuturePayroll = true): TeamCapSheet {
  return {
    teamId: '1610612738',
    teamAbbr: 'BOS',
    teamName: 'Boston Celtics',
    conference: 'East',
    division: 'Atlantic',
    wins: 55,
    losses: 20,
    activePayroll: 196_000_000,
    capPct: 126.8,
    capSpace: 0,
    overCapBy: 41_000_000,
    distanceToFloor: 56_000_000,
    distanceToTax: -8_000_000,
    distanceToFirstApron: -1_000_000,
    distanceToSecondApron: 11_000_000,
    cbaTier: 'first_apron',
    rosterCount: players.length,
    standardContractsCount: players.filter((p) => !p.isTwoWay).length,
    twoWayCount: players.filter((p) => p.isTwoWay).length,
    officialContractsCount: players.length,
    estimatedContractsCount: 0,
    expiringCount: players.filter((p) => !p.isTwoWay && p.yearsRemaining === 1).length,
    restrictedTradeCount: 0,
    topContractPlayerId: players[0]?.playerId ?? null,
    topContractPlayerName: players[0]?.name ?? null,
    topContractSalary: players[0]?.salary ?? 0,
    futurePayroll: withFuturePayroll
      ? {
          '2026-27': 196_000_000,
          '2027-28': 175_000_000,
          '2028-29': 130_000_000,
          '2029-30': 65_000_000,
        }
      : (undefined as unknown as TeamCapSheet['futurePayroll']),
    availableExceptions: [],
    players,
  };
}

describe('teamRosterContractsEngine', () => {
  const sampleRoster: RosterPlayerItem[] = [
    {
      id: '1628369',
      name: 'Jayson Tatum',
      position: 'F-G',
      jersey: '0',
      height: '6-8',
      country: 'USA',
    },
    {
      id: '204001',
      name: 'Kristaps Porzingis',
      position: 'F-C',
      jersey: '8',
      height: '7-2',
      country: 'Latvia',
    },
    {
      id: '1631120',
      name: 'JD Davison',
      position: 'G',
      jersey: '20',
      height: '6-1',
      country: 'USA',
    },
    {
      id: '999999',
      name: 'Camp Invitee',
      position: 'G',
      jersey: '99',
      height: '6-4',
      country: 'USA',
    },
  ];

  const sampleContracts: PlayerContractRecord[] = [
    makeContract({
      id: 'c-tatum',
      playerId: '1628369',
      name: 'Jayson Tatum',
      salary: 58_456_566,
      yearsRemaining: 4,
      optionType: 'PO',
      yearlySalaries: [
        { season: '2026-27', salary: 58_456_566, option: 'GTD', isProjected: false },
        { season: '2027-28', salary: 62_841_808, option: 'GTD', isProjected: false },
        { season: '2028-29', salary: 67_227_050, option: 'GTD', isProjected: false },
        { season: '2029-30', salary: 71_612_292, option: 'PO', isProjected: false },
      ],
    }),
    // Matched via normalized name (accented name vs plain roster name, no playerId)
    makeContract({
      id: 'c-kp',
      playerId: null,
      name: 'Kristaps Porziņģis',
      nameNorm: 'kristaps porzingis',
      salary: 30_731_707,
      yearsRemaining: 1,
      optionType: 'GTD',
      yearlySalaries: [
        { season: '2026-27', salary: 30_731_707, option: 'GTD', isProjected: false },
      ],
    }),
    // Two-way contract matched by playerId
    makeContract({
      id: 'c-jd',
      playerId: '1631120',
      name: 'JD Davison',
      salary: 636_435,
      yearsRemaining: 1,
      optionType: 'TWO_WAY',
      isTwoWay: true,
      countsAgainstCap: false,
      yearlySalaries: [
        { season: '2026-27', salary: 636_435, option: 'TWO_WAY', isProjected: false },
      ],
    }),
    // Contract-only player not present in NBA.com roster snapshot, with TO in 2027-28
    makeContract({
      id: 'c-rookie',
      playerId: '1642000',
      name: 'Baylor Scheierman',
      salary: 2_800_000,
      yearsRemaining: 3,
      optionType: 'TO',
      yearlySalaries: [
        { season: '2026-27', salary: 2_800_000, option: 'GTD', isProjected: false },
        { season: '2027-28', salary: 3_000_000, option: 'TO', isProjected: false },
        { season: '2028-29', salary: 5_100_000, option: 'TO', isProjected: false },
      ],
    }),
  ];

  it('reconciles roster + contracts by playerId and normalized name, preserving PO/TO/Expiring/Two-Way and unmatched rows', () => {
    const capSheet = makeCapSheet(sampleContracts);
    const matrix = buildTeamRosterContractMatrix({
      roster: sampleRoster,
      teamCapSheet: capSheet,
    });

    // 4 roster rows + 1 contract-only row
    expect(matrix.rows).toHaveLength(5);

    // Default sort: highest 2026-27 salary first, unmatched at bottom
    expect(matrix.rows.map((r) => r.name)).toEqual([
      'Jayson Tatum',
      'Kristaps Porzingis',
      'Baylor Scheierman',
      'JD Davison',
      'Camp Invitee',
    ]);

    const tatum = matrix.rows[0];
    expect(tatum.jersey).toBe('0');
    expect(tatum.height).toBe('6-8');
    expect(tatum.hasPlayerOption).toBe(true);
    expect(tatum.hasTeamOption).toBe(false);
    expect(tatum.optionTags).toEqual([{ season: '2029-30', shortSeason: '29-30', code: 'PO' }]);
    expect(tatum.yearly['2029-30'].option).toBe('PO');
    expect(tatum.totalRemainingValue).toBe(58_456_566 + 62_841_808 + 67_227_050 + 71_612_292);
    expect(tatum.isExpiring).toBe(false);

    const kp = matrix.rows[1];
    expect(kp.hasContractData).toBe(true);
    expect(kp.jersey).toBe('8');
    expect(kp.isExpiring).toBe(true);
    expect(kp.yearly['2027-28'].salary).toBeNull();

    const rookie = matrix.rows[2];
    expect(rookie.rowKey).toBe('contract:c-rookie');
    expect(rookie.hasTeamOption).toBe(true);
    expect(rookie.optionTags).toEqual([
      { season: '2027-28', shortSeason: '27-28', code: 'TO' },
      { season: '2028-29', shortSeason: '28-29', code: 'TO' },
    ]);

    const twoWay = matrix.rows[3];
    expect(twoWay.isTwoWay).toBe(true);
    expect(twoWay.isExpiring).toBe(false);

    const invitee = matrix.rows[4];
    expect(invitee.hasContractData).toBe(false);
    expect(invitee.salary2627).toBeNull();

    expect(kp.countryCode).toBe('LV');
    expect(kp.countryLabelEs).toBe('Letonia');
    expect(kp.isInternational).toBe(true);
    expect(kp.shootingHand).toBe('R');
    expect(rookie.shootingHand).toBe('L');
    expect(rookie.shootingHandLabelEs).toBe('Zurdo');

    expect(matrix.summary).toEqual({
      totalPlayers: 5,
      standardCount: 3,
      twoWayCount: 1,
      expiringCount: 1,
      poPlayersCount: 1,
      toPlayersCount: 1,
      optionsPlayersCount: 2,
      unmatchedRosterCount: 1,
      internationalCount: 1,
      leftHandedCount: 1,
      totalsBySeason: {
        '2026-27': 196_000_000,
        '2027-28': 175_000_000,
        '2028-29': 130_000_000,
        '2029-30': 65_000_000,
      },
    });
  });

  it('falls back to summing non-Two-Way rows when futurePayroll is absent and applies top-level optionType fallback', () => {
    const fallbackContract = makeContract({
      id: 'c-fallback',
      playerId: '101',
      name: 'Fallback Option Player',
      salary: 12_000_000,
      yearsRemaining: 2,
      optionType: 'PO',
      yearlySalaries: [
        { season: '2026-27', salary: 12_000_000, option: 'GTD', isProjected: false },
        { season: '2027-28', salary: 13_000_000, option: 'GTD', isProjected: false },
      ],
    });
    const twoWay = makeContract({
      id: 'c-tw',
      playerId: '102',
      name: 'Two Way Guy',
      salary: 600_000,
      yearsRemaining: 1,
      optionType: 'TWO_WAY',
      isTwoWay: true,
      yearlySalaries: [{ season: '2026-27', salary: 600_000, option: 'TWO_WAY', isProjected: false }],
    });

    const matrix = buildTeamRosterContractMatrix({
      roster: [],
      teamCapSheet: makeCapSheet([fallbackContract, twoWay], false),
    });

    const p = matrix.rows.find((r) => r.contractId === 'c-fallback');
    expect(p?.hasPlayerOption).toBe(true);
    expect(p?.yearly['2027-28'].option).toBe('PO');
    expect(p?.optionTags).toEqual([{ season: '2027-28', shortSeason: '27-28', code: 'PO' }]);
    // Two-way excluded from season payroll totals
    expect(matrix.summary.totalsBySeason['2026-27']).toBe(12_000_000);
    expect(matrix.summary.totalsBySeason['2027-28']).toBe(13_000_000);
  });

  it('filters by options, expiring, two_way, search query, and sorts across salary/duration/name', () => {
    const matrix = buildTeamRosterContractMatrix({
      roster: sampleRoster,
      teamCapSheet: makeCapSheet(sampleContracts),
    });

    const onlyOptions = filterAndSortRosterContracts(matrix.rows, {
      filterMode: 'options',
      searchQuery: '',
      sortKey: 'salary2627',
      sortAsc: false,
    });
    expect(onlyOptions.map((r) => r.name)).toEqual(['Jayson Tatum', 'Baylor Scheierman']);

    const onlyExpiring = filterAndSortRosterContracts(matrix.rows, {
      filterMode: 'expiring',
      searchQuery: '',
      sortKey: 'salary2627',
      sortAsc: false,
    });
    expect(onlyExpiring.map((r) => r.name)).toEqual(['Kristaps Porzingis']);

    const onlyTwoWay = filterAndSortRosterContracts(matrix.rows, {
      filterMode: 'two_way',
      searchQuery: '',
      sortKey: 'salary2627',
      sortAsc: false,
    });
    expect(onlyTwoWay.map((r) => r.name)).toEqual(['JD Davison']);

    const bySearch = filterAndSortRosterContracts(matrix.rows, {
      filterMode: 'all',
      searchQuery: 'porzingis',
      sortKey: 'salary2627',
      sortAsc: false,
    });
    expect(bySearch.map((r) => r.name)).toEqual(['Kristaps Porzingis']);

    const byDurationDesc = filterAndSortRosterContracts(matrix.rows, {
      filterMode: 'all',
      searchQuery: '',
      sortKey: 'yearsRemaining',
      sortAsc: false,
    });
    expect(byDurationDesc.slice(0, 2).map((r) => r.name)).toEqual([
      'Jayson Tatum',
      'Baylor Scheierman',
    ]);

    const byNameAsc = filterAndSortRosterContracts(matrix.rows, {
      filterMode: 'all',
      searchQuery: '',
      sortKey: 'name',
      sortAsc: true,
    });
    expect(byNameAsc.map((r) => r.name)).toEqual([
      'Baylor Scheierman',
      'Camp Invitee',
      'Jayson Tatum',
      'JD Davison',
      'Kristaps Porzingis',
    ]);

    const byCountrySearch = filterAndSortRosterContracts(matrix.rows, {
      filterMode: 'all',
      searchQuery: 'letonia',
      sortKey: 'salary2627',
      sortAsc: false,
    });
    expect(byCountrySearch.map((r) => r.name)).toEqual(['Kristaps Porzingis']);

    const byHandSearch = filterAndSortRosterContracts(matrix.rows, {
      filterMode: 'all',
      searchQuery: 'zurdo',
      sortKey: 'salary2627',
      sortAsc: false,
    });
    expect(byHandSearch.map((r) => r.name)).toEqual(['Baylor Scheierman']);
  });

  it('generates SVG data-URI flag images for NBA countries and resolves dominant shooting hands accurately', () => {
    expect(getCountryFlagDataUrl('Spain')).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    expect(getCountryFlagDataUrl('USA')).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    expect(getCountryFlagDataUrl('Nicaragua')).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    expect(getCountryFlagDataUrl('Uganda')).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    expect(getCountryFlagDataUrl('')).toBeNull();

    expect(resolvePlayerShootingHand({ name: 'Jalen Brunson' })).toMatchObject({
      code: 'L',
      labelEs: 'Zurdo',
      isLeftHanded: true,
    });
    expect(resolvePlayerShootingHand({ name: "De'Aaron Fox" })).toMatchObject({
      code: 'L',
      labelEs: 'Zurdo',
      isLeftHanded: true,
    });
    expect(resolvePlayerShootingHand({ name: 'Jayson Tatum' })).toMatchObject({
      code: 'R',
      labelEs: 'Diestro',
      isLeftHanded: false,
    });
  });
});
