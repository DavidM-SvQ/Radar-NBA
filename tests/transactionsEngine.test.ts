import { describe, expect, it } from 'vitest';
import type {
  LeagueContractsPayload,
  NbaTransactionItem,
  TeamCapSheet,
} from '../src/types/nba';
import {
  buildTransactionsCatalogContext,
  buildTransactionsFromFeeds,
  classifyTransactionCategory,
  computeTransactionsSummary,
  deduplicateTransactionsList,
  DEFAULT_TRANSACTIONS_CBA_THRESHOLDS,
  extractContractTerms,
  isNonPlayerStaffTransaction,
  mergeTransactionsArchive,
  parseWikipediaSeasonTrades,
  resolveTeamAbbr,
  splitEspnTransactionDescription,
  type RawEspnTransactionRow,
  type RawNbaMovementRow,
} from '../src/utils/transactionsEngine';

function buildMockContractsPayload(): LeagueContractsPayload {
  const makeTeam = (
    teamAbbr: string,
    teamName: string,
    conference: 'East' | 'West',
    activePayroll: number,
    players: Array<{
      playerId: string;
      name: string;
      position: string;
      salary2026_27: number;
    }>
  ): TeamCapSheet => ({
    teamAbbr,
    teamId: teamAbbr,
    teamName,
    conference,
    division: 'Test',
    wins: 45,
    losses: 37,
    activePayroll,
    capPct: Number(((activePayroll / DEFAULT_TRANSACTIONS_CBA_THRESHOLDS.salaryCap) * 100).toFixed(1)),
    capSpace: Math.max(0, DEFAULT_TRANSACTIONS_CBA_THRESHOLDS.salaryCap - activePayroll),
    overCapBy: Math.max(0, activePayroll - DEFAULT_TRANSACTIONS_CBA_THRESHOLDS.salaryCap),
    distanceToFloor: activePayroll - DEFAULT_TRANSACTIONS_CBA_THRESHOLDS.salaryFloor,
    distanceToTax: activePayroll - DEFAULT_TRANSACTIONS_CBA_THRESHOLDS.luxuryTax,
    distanceToFirstApron: activePayroll - DEFAULT_TRANSACTIONS_CBA_THRESHOLDS.firstApron,
    distanceToSecondApron: activePayroll - DEFAULT_TRANSACTIONS_CBA_THRESHOLDS.secondApron,
    cbaTier: 'over_cap',
    rosterCount: players.length,
    standardContractsCount: players.length,
    twoWayCount: 0,
    officialContractsCount: players.length,
    estimatedContractsCount: 0,
    expiringCount: 0,
    restrictedTradeCount: 0,
    topContractPlayerId: players[0]?.playerId || null,
    topContractPlayerName: players[0]?.name || null,
    topContractSalary: players[0]?.salary2026_27 || 0,
    futurePayroll: {
      '2026-27': activePayroll,
      '2027-28': activePayroll,
      '2028-29': activePayroll,
      '2029-30': activePayroll,
    },
    availableExceptions: [],
    players: players.map(
      (p) =>
        ({
          id: p.playerId,
          playerId: p.playerId,
          espnId: p.playerId,
          name: p.name,
          nameNorm: p.name.toLowerCase(),
          teamAbbr,
          teamId: teamAbbr,
          position: p.position,
          salary: p.salary2026_27,
          capPct: Number(
            ((p.salary2026_27 / DEFAULT_TRANSACTIONS_CBA_THRESHOLDS.salaryCap) * 100).toFixed(1)
          ),
          isTwoWay: false,
          optionType: 'GTD',
          yearsRemaining: 2,
          contractSeasons: [],
        }) as unknown as TeamCapSheet['players'][number]
    ),
  });

  return {
    generatedAt: '2026-10-15T12:00:00Z',
    source: 'disk_cache',
    thresholds: DEFAULT_TRANSACTIONS_CBA_THRESHOLDS,
    summary: {
      totalTeams: 3,
      totalPlayers: 5,
      officialContractsCount: 5,
      estimatedContractsCount: 0,
      twoWayCount: 0,
      avgTeamPayroll: 188_333_333,
      highestPayrollTeamAbbr: 'BOS',
      lowestPayrollTeamAbbr: 'UTA',
      tierCounts: {
        under_floor: 0,
        under_cap: 1,
        over_cap: 1,
        luxury_tax: 0,
        first_apron: 1,
        second_apron: 0,
      },
    },
    teams: [
      makeTeam('LAL', 'Los Angeles Lakers', 'West', 198_000_000, [
        { playerId: '101', name: 'Marcus Smart', position: 'PG', salary2026_27: 22_000_000 },
        { playerId: '102', name: 'Rui Hachimura', position: 'PF', salary2026_27: 18_000_000 },
      ]),
      makeTeam('BOS', 'Boston Celtics', 'East', 212_000_000, [
        { playerId: '201', name: 'Derrick White', position: 'SG', salary2026_27: 28_000_000 },
        { playerId: '202', name: 'Payton Pritchard', position: 'PG', salary2026_27: 8_000_000 },
      ]),
      makeTeam('UTA', 'Utah Jazz', 'West', 155_000_000, [
        { playerId: '301', name: 'Collin Sexton', position: 'SG', salary2026_27: 19_000_000 },
      ]),
    ],
  };
}

describe('transactionsEngine — Fase 33', () => {
  it('resolves NBA team IDs, ESPN short aliases, slugs, and full text names', () => {
    expect(resolveTeamAbbr({ nbaTeamId: 1610612747 })).toBe('LAL');
    expect(resolveTeamAbbr({ abbr: 'NO' })).toBe('NOP');
    expect(resolveTeamAbbr({ abbr: 'UTAH' })).toBe('UTA');
    expect(resolveTeamAbbr({ abbr: 'GS' })).toBe('GSW');
    expect(resolveTeamAbbr({ abbr: 'WSH' })).toBe('WAS');
    expect(resolveTeamAbbr({ slug: 'trail-blazers' })).toBe('POR');
    expect(resolveTeamAbbr({ text: 'Traded to the San Antonio Spurs for cash.' })).toBe('SAS');
    expect(resolveTeamAbbr({ text: 'Unknown franchise text' })).toBeNull();
  });

  it('splits compound ESPN descriptions while protecting initials and suffixes', () => {
    const raw =
      'Signed G P.J. Tucker Jr. to a two-way contract. Waived F J.R. Smith. Exercised the fourth-year team option on G C.J. McCollum.';
    const parts = splitEspnTransactionDescription(raw);
    expect(parts).toHaveLength(3);
    expect(parts[0]).toContain('P.J. Tucker Jr.');
    expect(parts[1]).toContain('J.R. Smith');
    expect(parts[2]).toContain('C.J. McCollum');
  });

  it('classifies transaction categories and extracts contract terms accurately', () => {
    expect(
      classifyTransactionCategory('Signed F Paolo Banchero to a 5-year, $239M rookie-scale contract extension.')
    ).toBe('extension');
    const extTerms = extractContractTerms(
      'Signed F Paolo Banchero to a 5-year, $239M rookie-scale contract extension with a player option.',
      'extension'
    );
    expect(extTerms?.years).toBe(5);
    expect(extTerms?.totalValueUsd).toBe(239_000_000);
    expect(extTerms?.avgAnnualUsd).toBe(47_800_000);
    expect(extTerms?.optionType).toBe('PO');
    expect(extTerms?.contractSubtypeEs).toBe('Extensión rookie');

    expect(classifyTransactionCategory('Signed G Yuki Kawamura to a two-way contract.')).toBe('two_way');
    expect(classifyTransactionCategory('Agreed to a contract buyout with G Ben Simmons.')).toBe('waiver');
    expect(classifyTransactionCategory('Exercised the fourth-year team option on C Walker Kessler.')).toBe('option');
    expect(classifyTransactionCategory('Converted F Trendon Watford to a standard NBA contract.', 'ContractConverted')).toBe('conversion');
    expect(classifyTransactionCategory('Signed C Mo Bamba to a 10-day contract.', 'Signing')).toBe('signing');
  });

  it('groups multi-team NBA GroupSort trades, enriches with ESPN picks/cash, and estimates CBA Pre->Post without double counting', () => {
    const catalog = buildTransactionsCatalogContext({
      contractsData: buildMockContractsPayload(),
    });

    // 3-team trade: LAL receives Derrick White ($28M) + 2028 1st-round pick (via ESPN);
    // BOS receives Marcus Smart ($22M) + cash (via ESPN);
    // UTA receives Payton Pritchard ($8M) + Rui Hachimura ($18M) — wait: let's keep a clean 3-team cycle:
    // LAL gets Derrick White (from BOS, $28M) & sends Rui Hachimura ($18M) to UTA
    // BOS gets Collin Sexton (from UTA, $19M) & sends Derrick White ($28M) to LAL
    // UTA gets Rui Hachimura (from LAL, $18M) & sends Collin Sexton ($19M) to BOS
    const nbaRows: RawNbaMovementRow[] = [
      {
        Transaction_Type: 'Trade',
        TRANSACTION_DATE: '2026-07-08T00:00:00',
        TRANSACTION_DESCRIPTION: 'Lakers acquired Derrick White from Celtics in 3-team trade.',
        TEAM_ID: 1610612747, // LAL
        Additional_Sort: 1610612738, // BOS
        PLAYER_ID: 201,
        GroupSort: 'Trade 20260708',
      },
      {
        Transaction_Type: 'Trade',
        TRANSACTION_DATE: '2026-07-08T00:00:00',
        TRANSACTION_DESCRIPTION: 'Celtics acquired Collin Sexton from Jazz in 3-team trade.',
        TEAM_ID: 1610612738, // BOS
        Additional_Sort: 1610612762, // UTA
        PLAYER_ID: 301,
        GroupSort: 'Trade 20260708',
      },
      {
        Transaction_Type: 'Trade',
        TRANSACTION_DATE: '2026-07-08T00:00:00',
        TRANSACTION_DESCRIPTION: 'Jazz acquired Rui Hachimura from Lakers in 3-team trade.',
        TEAM_ID: 1610612762, // UTA
        Additional_Sort: 1610612747, // LAL
        PLAYER_ID: 102,
        GroupSort: 'Trade 20260708',
      },
    ];

    const espnRows: RawEspnTransactionRow[] = [
      {
        date: '2026-07-08T16:00:00Z',
        team: { abbreviation: 'LAL', displayName: 'Los Angeles Lakers' },
        description:
          'Acquired G Derrick White and a protected 2028 first-round draft pick from the Boston Celtics in exchange for F Rui Hachimura and cash considerations.',
      },
    ];

    const items = buildTransactionsFromFeeds({
      nbaRows,
      espnRows,
      catalog,
      minDateIso: '2026-06-20',
      seasonLabel: '2026-27',
    });

    expect(items).toHaveLength(1);
    const trade = items[0];
    expect(trade.category).toBe('trade');
    expect(trade.source).toBe('merged');
    expect(trade.tradeBreakdown).not.toBeNull();
    expect(trade.tradeBreakdown?.teamCount).toBe(3);
    expect(trade.tradeBreakdown?.totalPlayersMoved).toBe(3);
    expect(trade.tradeBreakdown?.totalSalaryMoved).toBe(28_000_000 + 19_000_000 + 18_000_000);
    expect(trade.tradeBreakdown?.totalPicksAssets).toBeGreaterThanOrEqual(1);
    expect(trade.tradeBreakdown?.hasCash).toBe(true);

    const lalSide = trade.tradeBreakdown?.sides.find((s) => s.teamAbbr === 'LAL');
    const bosSide = trade.tradeBreakdown?.sides.find((s) => s.teamAbbr === 'BOS');
    expect(lalSide).toBeDefined();
    expect(bosSide).toBeDefined();

    // LAL pre payroll is $198M (over_cap), net delta +$10M -> post $208M (luxury_tax)
    expect(lalSide?.incomingSalary2026_27).toBe(28_000_000);
    expect(lalSide?.outgoingSalary2026_27).toBe(18_000_000);
    expect(lalSide?.netSalaryDelta).toBe(10_000_000);
    expect(lalSide?.preCbaTier).toBe('over_cap');
    expect(lalSide?.postCbaTier).toBe('luxury_tax');
    expect(lalSide?.tierChanged).toBe(true);

    // BOS sends $28M and receives $19M -> net -$9M, generating ~$9M TPE and dropping from first_apron ($212M) to luxury_tax ($203M)
    expect(bosSide?.netSalaryDelta).toBe(-9_000_000);
    expect(bosSide?.tpeCreatedEstimated).toBe(9_000_000);
    expect(bosSide?.preCbaTier).toBe('first_apron');
    expect(bosSide?.postCbaTier).toBe('luxury_tax');
    expect(bosSide?.tierChanged).toBe(true);
    expect(bosSide?.postCapStatusSummaryEs).toContain('En Impuesto');
    expect(trade.teamCapSnapshots?.length).toBe(3);
  });

  it('enriches generic NBA draft consideration using futurePicks inventory trails and populates post-move cap margins & fallback salaries', () => {
    const catalog = buildTransactionsCatalogContext({
      contractsData: buildMockContractsPayload(),
    });

    const nbaRows: RawNbaMovementRow[] = [
      {
        Transaction_Type: 'Trade',
        TRANSACTION_DATE: '2026-09-14T00:00:00',
        TRANSACTION_DESCRIPTION: 'Lakers received draft consideration from Jazz.',
        TEAM_ID: 1610612747, // LAL
        Additional_Sort: 1610612762, // UTA
        PLAYER_ID: 0,
        GroupSort: 'Trade 20260914',
      },
      {
        Transaction_Type: 'Trade',
        TRANSACTION_DATE: '2026-09-14T00:00:00',
        TRANSACTION_DESCRIPTION: 'Jazz received Rui Hachimura from Lakers.',
        TEAM_ID: 1610612762, // UTA
        Additional_Sort: 1610612747, // LAL
        PLAYER_ID: 102,
        GroupSort: 'Trade 20260914',
      },
      {
        Transaction_Type: 'Signing',
        TRANSACTION_DATE: '2026-09-15T00:00:00',
        TRANSACTION_DESCRIPTION: 'Utah Jazz signed guard John Rookie to a Two-Way Contract.',
        TEAM_ID: 1610612762, // UTA
        PLAYER_ID: 999999,
      },
    ];

    const futurePicksTeams = [
      {
        teamAbbr: 'LAL',
        teamName: 'Los Angeles Lakers',
        picks: [
          {
            id: 'LAL-2029-R1',
            teamAbbr: 'LAL',
            year: 2029,
            round: 1,
            category: 'acquired',
            shortTradeLabel: '2029 1ªR vía UTA',
            detailsEn: 'UTA 2029 1st round pick to LAL protected for selections 1-4 [LAL-UTA, 9/14/2026]',
            tradeTrailEs: 'Traspaso LAL–UTA (14 sep 2026)',
          },
        ],
      },
    ] as unknown as Parameters<typeof buildTransactionsFromFeeds>[0]['futurePicksTeams'];

    const items = buildTransactionsFromFeeds({
      nbaRows,
      espnRows: [],
      catalog,
      futurePicksTeams,
      minDateIso: '2026-06-20',
    });

    const trade = items.find((i) => i.category === 'trade');
    const twoWay = items.find((i) => i.category === 'two_way');

    expect(trade?.picksEnrichedOrigin).toBe('future_picks');
    const lalRecPick = trade?.tradeBreakdown?.sides
      .find((s) => s.teamAbbr === 'LAL')
      ?.received.find((a) => a.kind === 'pick');
    expect(lalRecPick?.pickYear).toBe(2029);
    expect(lalRecPick?.pickRound).toBe(1);
    expect(lalRecPick?.label).toContain('2029 1ª Ronda');

    // Non-trade move gets both Two-Way CBA fallback salary and UTA post-move Cap Space summary
    expect(twoWay?.players[0]?.salary2026_27).toBe(DEFAULT_TRANSACTIONS_CBA_THRESHOLDS.twoWaySalary);
    expect(twoWay?.players[0]?.salarySource).toBe('cba_estimate');
    expect(twoWay?.teamCapSnapshots?.[0]?.teamAbbr).toBe('UTA');
    expect(twoWay?.teamCapSnapshots?.[0]?.capStatusSummaryEs).toContain('Margen salarial');
  });

  it('deduplicates NBA + ESPN moves and upgrades generic NBA signing into ESPN extension', () => {
    const catalog = buildTransactionsCatalogContext({
      contractsData: buildMockContractsPayload(),
    });

    const nbaRows: RawNbaMovementRow[] = [
      {
        Transaction_Type: 'Signing',
        TRANSACTION_DATE: '2026-07-06T00:00:00',
        TRANSACTION_DESCRIPTION: 'Celtics signed Derrick White.',
        TEAM_ID: 1610612738,
        PLAYER_ID: 201,
      },
    ];

    const espnRows: RawEspnTransactionRow[] = [
      {
        date: '2026-07-06T18:00:00Z',
        team: { abbreviation: 'BOS', displayName: 'Boston Celtics' },
        description: 'Signed G Derrick White to a 4-year, $126M veteran contract extension.',
      },
    ];

    const items = buildTransactionsFromFeeds({
      nbaRows,
      espnRows,
      catalog,
      minDateIso: '2026-06-20',
    });

    expect(items).toHaveLength(1);
    expect(items[0].category).toBe('extension');
    expect(items[0].source).toBe('merged');
    expect(items[0].contractTerms?.years).toBe(4);
    expect(items[0].contractTerms?.totalValueUsd).toBe(126_000_000);
    expect(items[0].headlineEs).toContain('renueva a Derrick White');
  });

  it('preserves cached Gemini editorial summaries when merging fresh archive items and computes accurate summary metrics', () => {
    const archivedItem: NbaTransactionItem = {
      id: 'nba-trade:trade-20260708',
      date: '2026-07-08',
      season: '2026-27',
      category: 'trade',
      categoryLabelEs: 'Traspaso',
      headlineEs: 'Titular IA verificado por Gemini',
      summaryEs: 'Resumen editorial táctico en español generado por Gemini y cacheado.',
      summaryOrigin: 'gemini',
      rawDescriptions: ['Lakers acquired Derrick White'],
      source: 'merged',
      sourceLabel: 'NBA.com + ESPN',
      primaryTeamAbbr: 'LAL',
      teamsInvolved: ['BOS', 'LAL'],
      conferences: ['East', 'West'],
      players: [],
      contractTerms: null,
      tradeBreakdown: null,
      importanceScore: 92,
    };

    const freshSameItem: NbaTransactionItem = {
      ...archivedItem,
      headlineEs: 'Titular determinista de respaldo',
      summaryEs: 'Resumen determinista temporal.',
      summaryOrigin: 'deterministic',
    };

    const freshSigning: NbaTransactionItem = {
      id: 'espn:2026-07-12:uta:signing:collin-sexton',
      date: '2026-07-12',
      season: '2026-27',
      category: 'signing',
      categoryLabelEs: 'Fichaje',
      headlineEs: 'Utah Jazz ficha a Collin Sexton',
      summaryEs: 'Utah Jazz incorpora a Collin Sexton.',
      summaryOrigin: 'deterministic',
      rawDescriptions: ['Signed G Collin Sexton.'],
      source: 'espn',
      sourceLabel: 'ESPN NBA',
      primaryTeamAbbr: 'UTA',
      teamsInvolved: ['UTA'],
      conferences: ['West'],
      players: [],
      contractTerms: null,
      tradeBreakdown: null,
      importanceScore: 50,
    };

    const merged = mergeTransactionsArchive([archivedItem], [freshSameItem, freshSigning]);
    expect(merged).toHaveLength(2);
    expect(merged[0].id).toBe(freshSigning.id); // Sorted descending by date
    expect(merged[1].summaryOrigin).toBe('gemini');
    expect(merged[1].headlineEs).toBe('Titular IA verificado por Gemini');

    const summary = computeTransactionsSummary(merged, '2026-07-14');
    expect(summary.totalTransactions).toBe(2);
    expect(summary.tradesCount).toBe(1);
    expect(summary.signingsCount).toBe(1);
    expect(summary.last7DaysCount).toBe(2);
    expect(summary.last30DaysCount).toBe(2);
    expect(summary.teamsActiveCount).toBe(3);
    expect(summary.latestDate).toBe('2026-07-12');
    expect(summary.earliestDate).toBe('2026-07-08');
  });

  it('prefers official salaries over estimated minimums, reconciles half-updated trade payrolls, and parses Wikipedia 2026-27 trade picks', () => {
    const baseContracts = buildMockContractsPayload();
    // Simulate half-updated contracts snapshot where BKN appears alphabetically before NOP
    // and holds BOTH outgoing official players AND incoming estimated-minimum duplicates
    const halfUpdatedTeams: TeamCapSheet[] = [
      {
        ...baseContracts.teams[0],
        teamAbbr: 'BKN',
        teamId: 'BKN',
        teamName: 'Brooklyn Nets',
        conference: 'East',
        activePayroll: 164_648_906,
        players: [
          {
            id: '401',
            playerId: '401',
            name: 'Michael Porter Jr.',
            nameNorm: 'michael porter',
            teamAbbr: 'BKN',
            salary: 40_806_150,
            capPct: 24.7,
            yearsRemaining: 2,
            optionType: 'GTD',
            dataQuality: 'official_espn',
          },
          {
            id: '402',
            playerId: '402',
            name: 'Terance Mann',
            nameNorm: 'terance mann',
            teamAbbr: 'BKN',
            salary: 15_500_000,
            capPct: 9.4,
            yearsRemaining: 2,
            optionType: 'GTD',
            dataQuality: 'official_espn',
          },
          {
            id: '501',
            playerId: '501',
            name: 'Trey Murphy III',
            nameNorm: 'trey murphy',
            teamAbbr: 'BKN',
            salary: 2_296_274,
            capPct: 1.4,
            yearsRemaining: 1,
            optionType: 'GTD',
            dataQuality: 'estimated_minimum',
          },
          {
            id: '502',
            playerId: '502',
            name: 'Jordan Poole',
            nameNorm: 'jordan poole',
            teamAbbr: 'BKN',
            salary: 2_296_274,
            capPct: 1.4,
            yearsRemaining: 1,
            optionType: 'GTD',
            dataQuality: 'estimated_minimum',
          },
        ] as unknown as TeamCapSheet['players'],
      },
      {
        ...baseContracts.teams[0],
        teamAbbr: 'NOP',
        teamId: 'NOP',
        teamName: 'New Orleans Pelicans',
        conference: 'West',
        activePayroll: 202_821_606,
        players: [
          {
            id: '501',
            playerId: '501',
            name: 'Trey Murphy III',
            nameNorm: 'trey murphy',
            teamAbbr: 'NOP',
            salary: 27_000_000,
            capPct: 16.4,
            yearsRemaining: 4,
            optionType: 'GTD',
            dataQuality: 'official_espn',
          },
          {
            id: '502',
            playerId: '502',
            name: 'Jordan Poole',
            nameNorm: 'jordan poole',
            teamAbbr: 'NOP',
            salary: 34_044_642,
            capPct: 20.6,
            yearsRemaining: 2,
            optionType: 'GTD',
            dataQuality: 'official_espn',
          },
          {
            id: '401',
            playerId: '401',
            name: 'Michael Porter Jr.',
            nameNorm: 'michael porter',
            teamAbbr: 'NOP',
            salary: 2_296_274,
            capPct: 1.4,
            yearsRemaining: 1,
            optionType: 'GTD',
            dataQuality: 'estimated_minimum',
          },
          {
            id: '402',
            playerId: '402',
            name: 'Terance Mann',
            nameNorm: 'terance mann',
            teamAbbr: 'NOP',
            salary: 2_296_274,
            capPct: 1.4,
            yearsRemaining: 1,
            optionType: 'GTD',
            dataQuality: 'estimated_minimum',
          },
        ] as unknown as TeamCapSheet['players'],
      },
    ];

    const catalog = buildTransactionsCatalogContext({
      contractsData: { ...baseContracts, teams: halfUpdatedTeams },
    });

    const sampleWiki = `
==Trades==
{| class="wikitable"
! colspan="4" |December
|-
| December 11
|align="left" valign="top" |To [[Brooklyn Nets]]<hr/>
*[[Trey Murphy III]]
*[[Jordan Poole]]
|align="left" valign="top" |To [[New Orleans Pelicans]]<hr/>
*[[Terance Mann]]
*[[Michael Porter Jr.]]
*2027 NYK protected first-round pick<ref group=lower-alpha>New Orleans will receive the pick if falls No. 17–30.</ref>
*2029 first-round pick<ref group=lower-alpha>The least favorable of the picks originally belonging to Houston, Dallas, and Phoenix.</ref>
*2027 LAL second-round pick
*2028 BKN second-round pick
|}
===Free agents===
`;
    const wikiTrades = parseWikipediaSeasonTrades(sampleWiki, 2026);
    expect(wikiTrades).toHaveLength(1);
    expect(wikiTrades[0].dateIso).toBe('2026-12-11');
    const nopWikiPicks = wikiTrades[0].picksByReceiver.get('NOP') || [];
    expect(nopWikiPicks).toHaveLength(4);
    expect(nopWikiPicks[0].label).toBe('1ª Ronda 2027 (vía NYK) · Prot. Top-16');
    expect(nopWikiPicks[1].label).toBe('1ª Ronda 2029 · Menos fav. DAL/HOU/PHX');
    expect(nopWikiPicks[2].label).toBe('2ª Ronda 2027 (vía LAL)');
    expect(nopWikiPicks[3].label).toBe('2ª Ronda 2028 (vía BKN)');

    const nbaRows: RawNbaMovementRow[] = [
      {
        Transaction_Type: 'Trade',
        TRANSACTION_DATE: '2026-12-11T00:00:00',
        TRANSACTION_DESCRIPTION: 'Nets received Trey Murphy III from Pelicans.',
        TEAM_ID: 1610612751, // BKN
        Additional_Sort: 1610612740, // NOP
        PLAYER_ID: 501,
        GroupSort: 'Trade 2026020',
      },
      {
        Transaction_Type: 'Trade',
        TRANSACTION_DATE: '2026-12-11T00:00:00',
        TRANSACTION_DESCRIPTION: 'Nets received Jordan Poole from Pelicans.',
        TEAM_ID: 1610612751,
        Additional_Sort: 1610612740,
        PLAYER_ID: 502,
        GroupSort: 'Trade 2026020',
      },
      {
        Transaction_Type: 'Trade',
        TRANSACTION_DATE: '2026-12-11T00:00:00',
        TRANSACTION_DESCRIPTION: 'Pelicans received Michael Porter Jr. from Nets.',
        TEAM_ID: 1610612740,
        Additional_Sort: 1610612751,
        PLAYER_ID: 401,
        GroupSort: 'Trade 2026020',
      },
      {
        Transaction_Type: 'Trade',
        TRANSACTION_DATE: '2026-12-11T00:00:00',
        TRANSACTION_DESCRIPTION: 'Pelicans received Terance Mann from Nets.',
        TEAM_ID: 1610612740,
        Additional_Sort: 1610612751,
        PLAYER_ID: 402,
        GroupSort: 'Trade 2026020',
      },
      {
        Transaction_Type: 'Trade',
        TRANSACTION_DATE: '2026-12-11T00:00:00',
        TRANSACTION_DESCRIPTION: 'Pelicans received draft consideration from Nets.',
        TEAM_ID: 1610612740,
        Additional_Sort: 1610612751,
        PLAYER_ID: 0,
        GroupSort: 'Trade 2026020',
      },
      {
        Transaction_Type: 'Trade',
        TRANSACTION_DATE: '2026-12-11T00:00:00',
        TRANSACTION_DESCRIPTION: 'Pelicans received Rob Dillingham from Nets.',
        TEAM_ID: 1610612740,
        Additional_Sort: 1610612751,
        PLAYER_ID: 999888,
        PLAYER_SLUG: 'rob-dillingham',
        GroupSort: 'Trade 2026020',
      },
    ];

    const items = buildTransactionsFromFeeds({
      nbaRows,
      espnRows: [],
      catalog,
      wikiTrades,
      minDateIso: '2026-06-20',
    });

    expect(items).toHaveLength(1);
    const trade = items[0];
    expect(trade.picksEnrichedOrigin).toBe('wikipedia');

    const bknSide = trade.tradeBreakdown?.sides.find((s) => s.teamAbbr === 'BKN')!;
    const nopSide = trade.tradeBreakdown?.sides.find((s) => s.teamAbbr === 'NOP')!;

    // Official salaries win over BKN's estimated minimums
    const murphy = bknSide.received.find((a) => a.label === 'Trey Murphy III')?.player;
    const poole = bknSide.received.find((a) => a.label === 'Jordan Poole')?.player;
    expect(murphy?.salary2026_27).toBe(27_000_000);
    expect(murphy?.salarySource).toBe('official');
    expect(poole?.salary2026_27).toBe(34_044_642);
    expect(poole?.salarySource).toBe('official');

    // Missing contract player inside trade side still receives CBA fallback salary
    const dillingham = nopSide.received.find((a) => a.label === 'Rob Dillingham')?.player;
    expect(dillingham?.salary2026_27).toBe(DEFAULT_TRANSACTIONS_CBA_THRESHOLDS.veteranMinimum);
    expect(dillingham?.salarySource).toBe('cba_estimate');

    // Exact 4 picks replace generic "Consideración de Draft"
    const nopPicks = nopSide.received.filter((a) => a.kind === 'pick');
    expect(nopPicks).toHaveLength(4);
    expect(nopPicks.some((p) => p.label === 'Consideración de Draft')).toBe(false);

    // Reconciled half-updated payroll removes the two $2.3M est. incoming duplicates and adds back outgoing Rob Dillingham ($2.3M est. not on BKN sheet)
    expect(bknSide.prePayrollEstimated).toBe(164_648_906 - 2 * 2_296_274 + 2_296_274);
    expect(nopSide.prePayrollEstimated).toBe(202_821_606 - 2 * 2_296_274);
    expect(nopSide.postPayrollEstimated).toBeLessThan(200_428_000); // Below luxury tax after shedding net salary
  });

  it('deduplicates shifted-date trades, playerId mismatches, 2-day cross-source signings, multi-player ESPN rows, and filters coaching/staff moves', () => {
    const catalog = buildTransactionsCatalogContext({
      contractsData: buildMockContractsPayload(),
    });

    // 1. Coaching moves & stray "Gs." abbreviations
    expect(isNonPlayerStaffTransaction('Fired head coach Doug Christie.')).toBe(true);
    expect(isNonPlayerStaffTransaction('Hired Micah Nori as head coach.')).toBe(true);
    expect(isNonPlayerStaffTransaction('Signed G John Ukomadu to a two-way contract.')).toBe(false);

    const splitWithPluralPos = splitEspnTransactionDescription(
      'Waived Gs. Jarkel Joiner and Latrell Wrightsell.'
    );
    expect(splitWithPluralPos).toHaveLength(1);
    expect(splitWithPluralPos[0]).toContain('Jarkel Joiner');
    expect(splitWithPluralPos[0]).toContain('Latrell Wrightsell');

    // 2. Cross-source single-player mismatch (NBA has playerId, ESPN has playerId: null),
    //    2-day drift (Nov 30 vs Dec 2), multi-player ESPN lump row vs individual NBA rows,
    //    AND distinct waiver + signing of same player 2 days apart (must stay separate!)
    const nbaRows: RawNbaMovementRow[] = [
      {
        Transaction_Type: 'Signing',
        TRANSACTION_DATE: '2026-12-09T00:00:00',
        TRANSACTION_DESCRIPTION: 'Celtics signed guard John Ukomadu to a Two-Way contract.',
        TEAM_ID: 1610612738,
        PLAYER_ID: 1642578,
      },
      {
        Transaction_Type: 'Signing',
        TRANSACTION_DATE: '2026-11-30T00:00:00',
        TRANSACTION_DESCRIPTION: 'Lakers signed guard Cam Thomas.',
        TEAM_ID: 1610612747,
        PLAYER_ID: 1630560,
      },
      {
        Transaction_Type: 'Waiver',
        TRANSACTION_DATE: '2026-11-28T00:00:00',
        TRANSACTION_DESCRIPTION: 'Lakers waived guard Cam Thomas.',
        TEAM_ID: 1610612747,
        PLAYER_ID: 1630560,
      },
      {
        Transaction_Type: 'Signing',
        TRANSACTION_DATE: '2026-10-15T00:00:00',
        TRANSACTION_DESCRIPTION: 'Jazz signed guard Otega Oweh to a Two-Way contract.',
        TEAM_ID: 1610612762,
        PLAYER_ID: 1649001,
      },
      {
        Transaction_Type: 'Signing',
        TRANSACTION_DATE: '2026-10-15T00:00:00',
        TRANSACTION_DESCRIPTION: 'Jazz signed guard Josh Dix to a Two-Way contract.',
        TEAM_ID: 1610612762,
        PLAYER_ID: 1649002,
      },
    ];

    const espnRows: RawEspnTransactionRow[] = [
      {
        date: '2026-12-09T20:00:00Z',
        team: { abbreviation: 'BOS', displayName: 'Boston Celtics' },
        description: 'Signed G John Ukomadu to a two-way contract.',
      },
      {
        date: '2026-12-02T17:00:00Z',
        team: { abbreviation: 'LAL', displayName: 'Los Angeles Lakers' },
        description: 'Signed G Cam Thomas to a 1-year, $3.3M contract.',
      },
      {
        date: '2026-10-16T15:00:00Z',
        team: { abbreviation: 'UTA', displayName: 'Utah Jazz' },
        description: 'Signed Gs Otega Oweh and Josh Dix to two-way contracts.',
      },
      {
        date: '2026-12-05T15:00:00Z',
        team: { abbreviation: 'SAC', displayName: 'Sacramento Kings' },
        description: 'Fired head coach Doug Christie.',
      },
    ];

    const built = buildTransactionsFromFeeds({
      nbaRows,
      espnRows,
      catalog,
      minDateIso: '2026-06-20',
    });

    // John Ukomadu -> 1 merged row with playerId 1642578
    const ukomadu = built.filter((t) => t.players.some((p) => p.name.includes('John Ukomadu')));
    expect(ukomadu).toHaveLength(1);
    expect(ukomadu[0].source).toBe('merged');
    expect(ukomadu[0].players[0].playerId).toBe('1642578');

    // Cam Thomas -> 1 signing (merged with 2-day drift + contractTerms) AND 1 separate waiver
    const camMoves = built.filter((t) => t.players.some((p) => p.name.includes('Cam Thomas')));
    expect(camMoves).toHaveLength(2);
    const camSigning = camMoves.find((t) => t.category === 'signing');
    const camWaiver = camMoves.find((t) => t.category === 'waiver');
    expect(camSigning?.source).toBe('merged');
    expect(camSigning?.contractTerms?.totalValueUsd).toBe(3_300_000);
    expect(camWaiver).toBeDefined();

    // Otega Oweh & Josh Dix -> 2 individual NBA rows, NO duplicate multi-player ESPN row
    const jazzTwoWays = built.filter((t) => t.primaryTeamAbbr === 'UTA');
    expect(jazzTwoWays).toHaveLength(2);

    // Coaching move completely filtered out
    expect(built.some((t) => t.rawDescriptions.some((d) => d.includes('Doug Christie')))).toBe(false);

    // 3. Archive merge & deduplicateTransactionsList collapses shifted-date same tradeGroupId
    //    and cleans legacy broken rows without touching valid mock items
    const oldDateTrade: NbaTransactionItem = {
      id: 'trade:2026-12-16:trade-2026021',
      date: '2026-12-16',
      season: '2026-27',
      category: 'trade',
      categoryLabelEs: 'Traspaso',
      headlineEs: 'Nuggets y Clippers cierran un traspaso (Gemini)',
      summaryEs: 'Resumen editorial verificado de Gemini para el traspaso DEN-LAC.',
      summaryOrigin: 'gemini',
      rawDescriptions: ['Nuggets acquired Nicolas Batum from Clippers.'],
      source: 'nba_official',
      sourceLabel: 'NBA.com Oficial',
      primaryTeamAbbr: 'DEN',
      teamsInvolved: ['DEN', 'LAC'],
      conferences: ['West'],
      players: [
        {
          name: 'Nicolas Batum',
          playerId: '201587',
          salary2026_27: 5_000_000,
          salarySource: 'official',
          currentTeamAbbr: 'DEN',
        },
      ],
      contractTerms: null,
      tradeBreakdown: {
        tradeGroupId: 'trade-2026021',
        teamCount: 2,
        totalPlayersMoved: 1,
        totalPicksAssets: 1,
        totalSalaryMoved: 5_000_000,
        hasCash: false,
        hasTpe: false,
        sides: [],
      },
      importanceScore: 78,
    };

    const shiftedDateTrade: NbaTransactionItem = {
      ...oldDateTrade,
      id: 'trade:2026-12-17:trade-2026021',
      date: '2026-12-17',
      headlineEs: 'Nuggets y Clippers acuerdan un traspaso',
      summaryEs: 'Resumen determinista.',
      summaryOrigin: 'deterministic',
    };

    const brokenLegacyRow: NbaTransactionItem = {
      id: 'espn:2026-12-05:sac:signing:legacy-coach',
      date: '2026-12-05',
      season: '2026-27',
      category: 'signing',
      categoryLabelEs: 'Fichaje',
      headlineEs: 'Sacramento Kings ficha a ',
      summaryEs: 'Sacramento Kings ejecuta un movimiento: Fired head coach Doug Christie.',
      summaryOrigin: 'deterministic',
      rawDescriptions: ['Fired head coach Doug Christie.'],
      source: 'espn',
      sourceLabel: 'ESPN NBA',
      primaryTeamAbbr: 'SAC',
      teamsInvolved: ['SAC'],
      conferences: ['West'],
      players: [],
      contractTerms: null,
      tradeBreakdown: null,
      importanceScore: 30,
    };

    const cleanedArchive = mergeTransactionsArchive([oldDateTrade, brokenLegacyRow], [shiftedDateTrade]);
    expect(cleanedArchive).toHaveLength(1);
    expect(cleanedArchive[0].date).toBe('2026-12-17');
    expect(cleanedArchive[0].summaryOrigin).toBe('gemini');
    expect(cleanedArchive[0].headlineEs).toBe('Nuggets y Clippers cierran un traspaso (Gemini)');

    // Also verify deduplicateTransactionsList directly collapses same-source consecutive-day signing duplicates
    const dupDay1: NbaTransactionItem = {
      id: 'nba:2026-07-02:tor:signing:1642918',
      date: '2026-07-02',
      season: '2026-27',
      category: 'signing',
      categoryLabelEs: 'Fichaje',
      headlineEs: 'Toronto Raptors ficha a Alijah Martin',
      summaryEs: 'Toronto Raptors firma a Alijah Martin.',
      summaryOrigin: 'deterministic',
      rawDescriptions: ['Raptors signed Alijah Martin.'],
      source: 'nba_official',
      sourceLabel: 'NBA.com Oficial',
      primaryTeamAbbr: 'TOR',
      teamsInvolved: ['TOR'],
      conferences: ['East'],
      players: [
        {
          name: 'Alijah Martin',
          playerId: '1642918',
          salary2026_27: 2_000_000,
          salarySource: 'cba_estimate',
          currentTeamAbbr: 'TOR',
        },
      ],
      contractTerms: null,
      tradeBreakdown: null,
      importanceScore: 42,
    };
    const dupDay2: NbaTransactionItem = {
      ...dupDay1,
      id: 'nba:2026-07-03:tor:signing:1642918',
      date: '2026-07-03',
    };
    const dedupedConsecutive = deduplicateTransactionsList([dupDay1, dupDay2]);
    expect(dedupedConsecutive).toHaveLength(1);
  });
});

