import { describe, expect, it } from 'vitest';
import type {
  InjuriesRotationPayload,
  LeagueTransactionsPayload,
  MilestoneNotificationItem,
  PlayerSummary,
  ScoreboardGame,
  TeamSummary,
} from '../src/types/nba';
import {
  buildInjuryTrackerSnapshot,
  buildNewsCatalogContext,
  buildNewsFromInjuries,
  buildNewsFromMilestones,
  buildNewsFromNextDayPreviews,
  buildNewsFromTransactions,
  classifyExternalNewsCategory,
  classifyMilestoneRecordType,
  computeNewsSummary,
  computePlayerHeadlineAverages,
  deduplicateAndRankNews,
  extractEntitiesFromText,
  inferNewsRecordType,
  isGameRecapNewsItem,
  isItemUntranslatedEnglish,
  isPromotionalBettingSpam,
  looksLikeEnglishHeadlineOrText,
  mergeNewsArchive,
  parseEspnNewsArticles,
  parseExternalRssNews,
  parseRssFeedXml,
  stripHtmlTags,
  synthesizeDeterministicSpanishFromEnglish,
} from '../src/utils/newsEngine';
import { normalizeNewsHubConfig } from '../src/utils/newsHubConfig';

const mockTeams: TeamSummary[] = [
  {
    id: '1610612738',
    name: 'Boston Celtics',
    shortName: 'Celtics',
    abbreviation: 'BOS',
    conference: 'Este',
    wins: 42,
    losses: 14,
    winPct: 0.75,
    streakCode: 'W4',
    homeRecord: '24-4',
    roadRecord: '18-10',
    lastTenRecord: '8-2',
    avgPointsFor: 121.4,
    avgPointsAgainst: 110.2,
    differential: 11.2,
  } as TeamSummary,
  {
    id: '1610612747',
    name: 'Los Angeles Lakers',
    shortName: 'Lakers',
    abbreviation: 'LAL',
    conference: 'Oeste',
    wins: 36,
    losses: 20,
    winPct: 0.643,
    streakCode: 'W2',
    homeRecord: '21-7',
    roadRecord: '15-13',
    lastTenRecord: '7-3',
    avgPointsFor: 117.8,
    avgPointsAgainst: 113.5,
    differential: 4.3,
  } as TeamSummary,
];

const mockPlayers: PlayerSummary[] = [
  {
    id: '1628369',
    name: 'Jayson Tatum',
    teamId: '1610612738',
    teamAbbr: 'BOS',
    teamName: 'Boston Celtics',
    position: 'F',
    ptsAvg: 27.6,
    minutesAvg: 36.2,
    rebAvg: 8.5,
    astAvg: 5.4,
  } as PlayerSummary,
  {
    id: '2544',
    name: 'LeBron James',
    teamId: '1610612747',
    teamAbbr: 'LAL',
    teamName: 'Los Angeles Lakers',
    position: 'F',
    ptsAvg: 24.8,
    minutesAvg: 34.5,
    rebAvg: 7.4,
    astAvg: 8.1,
  } as PlayerSummary,
];

describe('newsEngine — Central de Noticias NBA (Fase 34)', () => {
  const catalog = buildNewsCatalogContext(mockPlayers, mockTeams);
  const nowIso = new Date().toISOString();

  it('sanitizes HTML/CDATA and safely parses RSS feeds without script injection', () => {
    const sampleXml = `
      <rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
        <channel>
          <item>
            <guid>hr-1001</guid>
            <title><![CDATA[Sources: Celtics interested in trade talks before trade deadline]]></title>
            <description><![CDATA[<p>Boston Celtics are exploring options.<script>alert('xss')</script> <b>Key target</b> for front office.</p>]]></description>
            <link>https://www.hoopsrumors.com/2026/12/celtics-trade-talks.html</link>
            <pubDate>${new Date().toUTCString()}</pubDate>
            <category>Boston Celtics</category>
            <category>Trade Rumors</category>
          </item>
        </channel>
      </rss>
    `;

    const raw = parseRssFeedXml(sampleXml);
    expect(raw).toHaveLength(1);
    expect(raw[0].description).not.toContain('<script>');
    expect(raw[0].description).not.toContain('alert');
    expect(stripHtmlTags('<b>Test &amp; Co.</b>')).toBe('Test & Co.');

    const news = parseExternalRssNews(
      sampleXml,
      'hoops_rumors',
      'Hoops Rumors',
      catalog,
      nowIso
    );
    expect(news).toHaveLength(1);
    expect(news[0].category).toBe('rumor');
    expect(news[0].teamAbbrs).toContain('BOS');
    expect(news[0].headlineEs.length).toBeGreaterThan(10);
    expect(news[0].sourceUrl).toBe('https://www.hoopsrumors.com/2026/12/celtics-trade-talks.html');
  });

  it('parses ESPN NBA news articles, resolves players & teams, and filters betting promo spam', () => {
    const articles = [
      {
        id: 998877,
        headline: 'Jayson Tatum ruled out with ankle sprain for Celtics vs. Lakers',
        description: 'Boston star Jayson Tatum will miss tonight after suffering an ankle sprain.',
        published: nowIso,
        images: [{ url: 'https://a.espncdn.com/photo/tatum.jpg', alt: 'Jayson Tatum' }],
        links: { web: { href: 'https://www.espn.com/nba/story/_/id/998877' } },
        categories: [
          { type: 'team', team: { abbreviation: 'BOS', description: 'Boston Celtics' } },
          { type: 'athlete', athlete: { description: 'Jayson Tatum' } },
        ],
      },
      {
        id: 998878,
        headline: 'DraftKings promo code: Bet $5, get $200 in bonus bets for NBA Sunday',
        description: 'Use this sportsbook promo code to claim bonus bets.',
        published: nowIso,
        links: { web: { href: 'https://www.espn.com/betting/promo' } },
      },
    ];

    expect(isPromotionalBettingSpam('Bet365 bonus code for Celtics vs Lakers')).toBe(true);
    expect(isPromotionalBettingSpam('Celtics win NBA Cup over Spurs')).toBe(false);

    const items = parseEspnNewsArticles(articles, catalog, nowIso);
    expect(items).toHaveLength(1);
    expect(items[0].category).toBe('injury');
    expect(items[0].teamAbbrs).toEqual(expect.arrayContaining(['BOS', 'LAL']));
    expect(items[0].entities.some((e) => e.type === 'player' && e.name === 'Jayson Tatum')).toBe(true);
    expect(items[0].imageUrl).toBe('https://a.espncdn.com/photo/tatum.jpg');
    expect(items[0].summaryEs.toLowerCase()).toContain('jayson tatum');
  });

  it('builds rich contextual news cards from Fase 33 transactions, injuries, milestones, and previews', () => {
    const todayIso = nowIso.slice(0, 10);

    const txPayload: LeagueTransactionsPayload = {
      season: '2026-27',
      generatedAt: nowIso,
      source: 'merged',
      archiveStorage: 'disk',
      aiSummariesCount: 0,
      summary: {
        totalTransactions: 1,
        tradesCount: 1,
        extensionsCount: 0,
        signingsCount: 0,
        twoWayCount: 0,
        waiversCount: 0,
        optionsCount: 0,
        last7DaysCount: 1,
        last30DaysCount: 1,
        teamsActiveCount: 2,
        latestDate: todayIso,
        earliestDate: todayIso,
      },
      transactions: [
        {
          id: 'tx-1',
          date: todayIso,
          season: '2026-27',
          category: 'trade',
          categoryLabelEs: 'Traspaso',
          headlineEs: 'Celtics y Lakers cierran un traspaso de impacto',
          summaryEs: 'Boston y Los Angeles intercambian piezas clave y rondas del Draft.',
          summaryOrigin: 'deterministic',
          rawDescriptions: [],
          source: 'merged',
          sourceLabel: 'NBA + ESPN',
          primaryTeamAbbr: 'BOS',
          teamsInvolved: ['BOS', 'LAL'],
          conferences: ['East', 'West'],
          players: [
            {
              name: 'Jayson Tatum',
              playerId: '1628369',
              salary2026_27: 54_126_450,
              salarySource: 'official',
              currentTeamAbbr: 'BOS',
            },
          ],
          contractTerms: null,
          tradeBreakdown: {
            tradeGroupId: 'grp-1',
            teamCount: 2,
            totalPlayersMoved: 1,
            totalPicksAssets: 1,
            totalSalaryMoved: 54_126_450,
            hasCash: false,
            hasTpe: false,
            sides: [
              {
                teamAbbr: 'BOS',
                teamName: 'Boston Celtics',
                conference: 'East',
                received: [{ kind: 'pick', label: '1ª Ronda 2029 (LAL)' }],
                sent: [{ kind: 'player', label: 'Jayson Tatum' }],
                incomingSalary2026_27: 0,
                outgoingSalary2026_27: 54_126_450,
                netSalaryDelta: -54_126_450,
                prePayrollEstimated: 195_000_000,
                postPayrollEstimated: 140_873_550,
                preCbaTier: 'second_apron',
                postCbaTier: 'under_cap',
                tierChanged: true,
                tpeCreatedEstimated: null,
                postCapSpace: 13_773_450,
                postCapStatusSummaryEs: 'Margen Cap: +$13.8M',
              },
            ],
          },
          importanceScore: 88,
        },
      ],
    };

    const injPayload: InjuriesRotationPayload = {
      generatedAt: nowIso,
      source: 'espn_live',
      summary: {
        totalReported: 1,
        outOrIrCount: 1,
        doubtfulCount: 0,
        questionableOrDtdCount: 0,
        probableCount: 0,
        teamsAffected: 1,
        totalVacatedMinutes: 35,
        mostImpactedTeamAbbr: 'LAL',
      },
      entries: [
        {
          id: 'inj-1',
          playerId: '2544',
          name: 'LeBron James',
          nameNorm: 'lebron james',
          teamId: '1610612747',
          teamAbbr: 'LAL',
          teamName: 'Los Angeles Lakers',
          conference: 'West',
          position: 'F',
          statusCode: 'out',
          statusRaw: 'Out',
          statusLabelEs: 'Baja confirmada',
          shortTag: 'OUT',
          absenceTier: 'punctual',
          absenceProbability: 1,
          detailEs: 'Sobrecarga en el tobillo izquierdo',
          returnDate: '2026-12-18',
          gamesPlayed: 40,
          minutesPg: 34.5,
          pointsPg: 24.8,
          reboundsPg: 7.4,
          assistsPg: 8.1,
          usgPct: 29.5,
          fantasyPtsPg: 49.2,
          isKeyRotation: true,
          isStarter: true,
          impactWeight: 92,
        },
      ],
      teams: [
        {
          teamId: '1610612747',
          teamAbbr: 'LAL',
          teamName: 'Los Angeles Lakers',
          conference: 'West',
          wins: 36,
          losses: 20,
          totalInjured: 1,
          outOrIrCount: 1,
          doubtfulCount: 0,
          questionableOrDtdCount: 0,
          probableCount: 0,
          keyStartersAffected: 1,
          vacatedMinutes: 34.5,
          vacatedPoints: 24.8,
          vacatedRebounds: 7.4,
          vacatedAssists: 8.1,
          vacatedUsage: 29.5,
          vacatedFantasyPts: 49.2,
          impactScore: 85,
          impactTier: 'critico',
          injuries: [],
          beneficiaries: [
            {
              playerId: '1630559',
              name: 'Austin Reaves',
              teamId: '1610612747',
              teamAbbr: 'LAL',
              teamName: 'Los Angeles Lakers',
              position: 'G',
              baseMinutesPg: 32,
              basePointsPg: 18,
              baseReboundsPg: 4,
              baseAssistsPg: 5,
              baseUsgPct: 22,
              baseFantasyPtsPg: 33,
              projectedMinDelta: 4.2,
              projectedUsgDelta: 3.1,
              projectedPtsDelta: 4.5,
              projectedFptsDelta: 7.1,
              roleShiftLabel: 'Mayor balón',
              triggeredBy: [],
              empiricalGamesWithout: 5,
              empiricalMinDelta: 4.0,
              empiricalPtsDelta: 4.1,
              empiricalFptsDelta: 6.5,
            },
          ],
        },
      ],
      topBeneficiaries: [],
    };

    const milestones: MilestoneNotificationItem[] = [
      {
        id: 'ms-1',
        category: 'heroic_buzzer' as MilestoneNotificationItem['category'],
        severity: 'epic',
        title: 'Jayson Tatum decide sobre la bocina en el Garden',
        detail: 'Triple ganador a falta de 0.3s para cerrar 44 PTS y 10 REB.',
        badgeText: 'BUZZER BEATER',
        date: todayIso,
        entityType: 'player',
        entityId: '1628369',
        entityName: 'Jayson Tatum',
        teamAbbr: 'BOS',
        opponentAbbr: 'LAL',
      },
    ];

    const upcomingGames: ScoreboardGame[] = [
      {
        id: 'game-1',
        date: todayIso,
        status: 'scheduled',
        statusText: '02:00 CET',
        isLive: false,
        isCompleted: false,
        homeAbbr: 'BOS',
        homeName: 'Boston Celtics',
        homeScore: 0,
        awayAbbr: 'LAL',
        awayName: 'Los Angeles Lakers',
        awayScore: 0,
      },
    ];

    const txNews = buildNewsFromTransactions(txPayload, catalog);
    const injNews = buildNewsFromInjuries(injPayload, catalog, nowIso);
    const msNews = buildNewsFromMilestones(milestones, catalog, nowIso);
    const prevNews = buildNewsFromNextDayPreviews(upcomingGames, catalog, nowIso);

    expect(txNews).toHaveLength(1);
    expect(txNews[0].contextCard?.kind).toBe('transaction');
    if (txNews[0].contextCard?.kind === 'transaction') {
      expect(txNews[0].contextCard.playerSalaries[0].salaryLabel).toBe('$54.1M');
      expect(txNews[0].contextCard.teamImpactLines[0].capStatusLabel).toContain('Margen Cap');
    }

    expect(injNews).toHaveLength(1);
    expect(injNews[0].contextCard?.kind).toBe('injury');
    if (injNews[0].contextCard?.kind === 'injury') {
      expect(injNews[0].contextCard.beneficiaries[0].playerName).toBe('Austin Reaves');
    }

    expect(msNews).toHaveLength(1);
    expect(msNews[0].contextCard?.kind).toBe('milestone');

    expect(prevNews).toHaveLength(1);
    expect(prevNews[0].contextCard?.kind).toBe('preview');
    if (prevNews[0].contextCard?.kind === 'preview') {
      expect(prevNews[0].contextCard.favoriteTeamAbbr).toBe('BOS');
      expect(prevNews[0].contextCard.favoriteProbPct).toBeGreaterThan(50);
    }

    const summary = computeNewsSummary([...txNews, ...injNews, ...msNews, ...prevNews]);
    expect(summary.totalCount).toBe(4);
    expect(summary.byCategory.trade_market).toBe(1);
    expect(summary.byCategory.injury).toBe(1);
    expect(summary.byCategory.milestone).toBe(1);
    expect(summary.byCategory.preview).toBe(1);
  });

  it('deduplicates same-event items keeping richer RadarNBA context and preserves cached Gemini translations across archive merges', () => {
    const todayIso = nowIso.slice(0, 10);
    const espnDup = parseEspnNewsArticles(
      [
        {
          id: 'e1',
          headline: 'LeBron James ruled out for Lakers',
          description: 'LeBron James will miss tonight with ankle soreness.',
          published: nowIso,
          images: [{ url: 'https://a.espncdn.com/photo/lbj.jpg' }],
          links: { web: { href: 'https://www.espn.com/nba/story/lbj' } },
          categories: [{ type: 'athlete', athlete: { description: 'LeBron James' } }],
        },
      ],
      catalog,
      nowIso
    )[0];

    const nativeInjury = {
      ...espnDup,
      id: 'inj_lbj',
      sourceKind: 'radarnba_injuries' as const,
      sourceName: 'Parte de Lesiones RadarNBA',
      translationSource: 'native_es' as const,
      imageUrl: undefined,
      sourceUrl: undefined,
      contextCard: {
        kind: 'injury' as const,
        teamAbbr: 'LAL',
        teamName: 'Los Angeles Lakers',
        playerName: 'LeBron James',
        status: 'Baja confirmada',
        impactLevel: 'high' as const,
        beneficiaries: [],
      },
    };

    const deduped = deduplicateAndRankNews([espnDup, nativeInjury]);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].contextCard?.kind).toBe('injury');
    // Should borrow image & external link from ESPN duplicate
    expect(deduped[0].imageUrl).toBe('https://a.espncdn.com/photo/lbj.jpg');
    expect(deduped[0].sourceUrl).toBe('https://www.espn.com/nba/story/lbj');
    expect(deduped[0].secondarySources?.[0]?.sourceName).toBe('ESPN NBA');

    // Archive merge preserves cached Gemini Spanish translation
    const archivedWithGemini = {
      ...espnDup,
      headlineEs: 'LeBron James, descartado esta noche con los Lakers por molestias en el tobillo',
      summaryEs: 'Los Lakers no contarán con LeBron James en el encuentro de hoy.',
      translationSource: 'gemini_ai' as const,
      dateIso: todayIso,
    };

    const merged = mergeNewsArchive([archivedWithGemini], [espnDup], 30);
    expect(merged[0].translationSource).toBe('gemini_ai');
    expect(merged[0].headlineEs).toBe(
      'LeBron James, descartado esta noche con los Lakers por molestias en el tobillo'
    );
  });

  it('emits injury alerts ONLY for new injuries and DTD status changes, never for unchanged long-term absences', () => {
    const longTermEntry = {
      id: 'inj-long',
      playerId: '1630162',
      name: 'Anthony Edwards',
      nameNorm: 'anthony edwards',
      teamId: '1610612750',
      teamAbbr: 'MIN',
      teamName: 'Minnesota Timberwolves',
      conference: 'West' as const,
      position: 'G',
      statusCode: 'out' as const,
      statusRaw: 'Out',
      statusLabelEs: 'Baja larga duración',
      shortTag: 'OUT',
      absenceTier: 'long_term' as const,
      absenceProbability: 1,
      detailEs: 'Lesión de larga duración desde hace 2 meses',
      returnDate: null,
      gamesPlayed: 4,
      minutesPg: 35,
      pointsPg: 28,
      reboundsPg: 5,
      assistsPg: 5,
      usgPct: 31,
      fantasyPtsPg: 48,
      isKeyRotation: true,
      isStarter: true,
      impactWeight: 95,
    };

    const dtdEntryInitial = {
      id: 'inj-dtd',
      playerId: '2544',
      name: 'LeBron James',
      nameNorm: 'lebron james',
      teamId: '1610612747',
      teamAbbr: 'LAL',
      teamName: 'Los Angeles Lakers',
      conference: 'West' as const,
      position: 'F',
      statusCode: 'questionable' as const,
      statusRaw: 'Questionable',
      statusLabelEs: 'Cuestionable (DTD)',
      shortTag: 'DTD',
      absenceTier: 'punctual' as const,
      absenceProbability: 0.5,
      detailEs: 'Molestias en tobillo',
      returnDate: null,
      gamesPlayed: 35,
      minutesPg: 34.5,
      pointsPg: 24.8,
      reboundsPg: 7.4,
      assistsPg: 8.1,
      usgPct: 29.5,
      fantasyPtsPg: 49.2,
      isKeyRotation: true,
      isStarter: true,
      impactWeight: 90,
    };

    const initialPayload: InjuriesRotationPayload = {
      generatedAt: nowIso,
      source: 'espn_live',
      summary: {
        totalReported: 2,
        outOrIrCount: 1,
        doubtfulCount: 0,
        questionableOrDtdCount: 1,
        probableCount: 0,
        teamsAffected: 2,
        totalVacatedMinutes: 69.5,
        mostImpactedTeamAbbr: 'MIN',
      },
      entries: [longTermEntry, dtdEntryInitial],
      teams: [],
      topBeneficiaries: [],
    };

    // 1. Initial baseline: long-term Anthony Edwards MUST be excluded, punctual DTD LeBron included
    const baselineNews = buildNewsFromInjuries(initialPayload, catalog, nowIso, null);
    expect(baselineNews.some((n) => n.headlineEs.includes('Anthony Edwards'))).toBe(false);
    expect(baselineNews.some((n) => n.headlineEs.includes('LeBron James'))).toBe(true);

    const tracker = buildInjuryTrackerSnapshot(initialPayload, nowIso);

    // 2. Unchanged refresh: emits 0 injury alerts
    const unchangedNews = buildNewsFromInjuries(initialPayload, catalog, nowIso, tracker);
    expect(unchangedNews).toHaveLength(0);

    // 3. DTD transition (Questionable -> Out) + brand new injury for Jayson Tatum
    const nextPayload: InjuriesRotationPayload = {
      ...initialPayload,
      entries: [
        longTermEntry, // still unchanged -> MUST NOT emit
        {
          ...dtdEntryInitial,
          statusCode: 'out',
          statusRaw: 'Out',
          statusLabelEs: 'Baja confirmada',
          shortTag: 'OUT',
        },
        {
          ...dtdEntryInitial,
          id: 'inj-new-tatum',
          playerId: '1628369',
          name: 'Jayson Tatum',
          nameNorm: 'jayson tatum',
          teamId: '1610612738',
          teamAbbr: 'BOS',
          teamName: 'Boston Celtics',
          statusCode: 'questionable',
          statusLabelEs: 'Cuestionable (DTD)',
          detailEs: 'Golpe en la rodilla derecha',
        },
      ],
    };

    const diffNews = buildNewsFromInjuries(nextPayload, catalog, nowIso, tracker);
    expect(diffNews).toHaveLength(2);
    expect(diffNews.some((n) => n.headlineEs.includes('Anthony Edwards'))).toBe(false);
    const lbjTransition = diffNews.find((n) => n.headlineEs.includes('LeBron James'));
    expect(lbjTransition?.contextCard?.kind).toBe('injury');
    if (lbjTransition?.contextCard?.kind === 'injury') {
      expect(lbjTransition.contextCard.injuryEventType).toBe('dtd_change');
      expect(lbjTransition.contextCard.previousStatus).toBe('Cuestionable (DTD)');
    }
    const tatumNew = diffNews.find((n) => n.headlineEs.includes('Jayson Tatum'));
    expect(tatumNew?.contextCard?.kind).toBe('injury');
    if (tatumNew?.contextCard?.kind === 'injury') {
      expect(tatumNew.contextCard.injuryEventType).toBe('new_injury');
    }
  });

  it('classifies milestone notifications into exact Admin-selectable record types', () => {
    expect(
      classifyMilestoneRecordType({
        id: '1',
        category: 'heroic',
        badgeText: 'BUZZER BEATER',
        title: 'Buzzer beater ganador',
      })
    ).toBe('heroic');
    expect(
      classifyMilestoneRecordType({
        id: 'ch:2026-12-14:1:pts',
        category: 'record',
        badgeText: 'RÉCORD PERSONAL',
        title: 'Career high 52 PTS',
      })
    ).toBe('career_high');
    expect(
      classifyMilestoneRecordType({
        id: 'shpts:2026-12-14:1',
        category: 'record',
        badgeText: 'MÁX. TEMP.',
        title: 'Máximo de temporada con 38 PTS',
      })
    ).toBe('season_high');
    // Team season win barriers tagged upstream as "cumulative" must map to team_milestone
    expect(
      classifyMilestoneRecordType({
        id: 'twins:1610612741:10',
        category: 'cumulative',
        badgeText: '10V temp.',
        title: 'Chicago Bulls alcanza 10 victorias en 2026-27',
      })
    ).toBe('team_milestone');
    // Even if a stale cached news item stored recordType: 'cumulative', inferNewsRecordType reclassifies it
    expect(
      inferNewsRecordType({
        id: 'ms_stale_twins',
        dedupeKey: 'ms:twins',
        publishedAt: nowIso,
        dateIso: nowIso.slice(0, 10),
        category: 'milestone',
        impactTier: 'standard',
        impactScore: 55,
        headlineEs: 'Chicago Bulls alcanza 10 victorias en 2026-27',
        summaryEs: 'Suma 10 triunfos acumulados en la temporada.',
        translationSource: 'native_es',
        sourceKind: 'radarnba_milestones',
        sourceName: 'RadarNBA Récords y Clutch',
        teamAbbrs: ['CHI'],
        entities: [{ type: 'team', id: '1610612741', name: 'Chicago Bulls', teamAbbr: 'CHI' }],
        contextCard: {
          kind: 'milestone',
          subType: 'milestone',
          recordType: 'cumulative',
          valueHighlight: '10V temp.',
        },
      })
    ).toBe('team_milestone');
    // Player cumulative season barriers still classify as cumulative
    expect(
      classifyMilestoneRecordType({
        id: 'cumpts:1628369:500',
        category: 'cumulative',
        badgeText: '500 PTS',
        title: 'Jayson Tatum supera los 500 PTS en 2026-27',
      })
    ).toBe('cumulative');
  });

  it('accurately separates Actualidad, Mercado, Lesiones, and Rumores across Hoops Rumors and ESPN Deportes', () => {
    expect(
      classifyExternalNewsCategory(
        'Nets Notes: Trade, Murphy, Brown, Randle, Young Players',
        'Nets GM Sean Marks discussed the Trey Murphy III and Michael Porter Jr. trade.',
        'hoops_rumors'
      )
    ).toBe('trade_market');
    expect(
      classifyExternalNewsCategory(
        "NBA rumors: What's next for Pelicans after Trey Murphy III-Michael Porter Jr. trade, plus Nets eyeing a star?",
        'Rumors around what Brooklyn could pursue next.',
        'cbs_sports'
      )
    ).toBe('rumor');
    expect(
      classifyExternalNewsCategory(
        "De'Aaron Fox To Miss Multiple Weeks With Hamstring Strain",
        'Guard suffered a right hamstring strain.',
        'hoops_rumors'
      )
    ).toBe('injury');
    expect(
      classifyExternalNewsCategory(
        'Sixers Notes: Losing Streak, Maxey, Embiid, Simons',
        'Philadelphia dropped its third straight game.',
        'hoops_rumors'
      )
    ).toBe('breaking_news');

    const espnEs = parseEspnNewsArticles(
      [
        {
          id: 'es-1',
          headline: 'Boston ganó 115-105 con un show de Tatum',
          description: 'Los Celtics vencieron con 36 puntos y 11 asistencias de Jayson Tatum.',
          published: nowIso,
          links: { web: { href: 'https://espndeportes.espn.com/basquetbol/nota/es-1' } },
        },
      ],
      catalog,
      nowIso,
      'es'
    );
    expect(espnEs).toHaveLength(1);
    expect(espnEs[0].category).toBe('breaking_news');
    expect(espnEs[0].translationSource).toBe('native_es');
    expect(espnEs[0].sourceName).toBe('ESPN Deportes NBA');
    expect(espnEs[0].headlineEs).toBe('Boston ganó 115-105 con un show de Tatum');
    expect(espnEs[0].isGameRecap).toBe(true);
  });

  it('detects external game recaps cleanly without hiding genuine NBA news or team notes, and defaults hideGameRecaps to true', () => {
    expect(normalizeNewsHubConfig({}).hideGameRecaps).toBe(true);
    expect(normalizeNewsHubConfig({ hideGameRecaps: false }).hideGameRecaps).toBe(false);

    // Game recaps (should return true)
    expect(
      isGameRecapNewsItem({
        category: 'breaking_news',
        sourceKind: 'espn_news',
        sourceUrl: 'http://www.espn.com/nba/recap?gameId=401910103',
        headlineEs: 'Porter debuta con 28 puntos y frena la mala racha de los Pelicans ante los Kings',
        summaryEs: 'New Orleans superó 122-110 a Sacramento.',
      })
    ).toBe(true);

    expect(
      isGameRecapNewsItem({
        category: 'breaking_news',
        sourceKind: 'espn_news',
        sourceUrl: 'https://www.espn.es/video/clip/_/id/17638667/chicago-dio-la-sorpresa-ante-houston',
        headlineEs: 'Chicago dio la sorpresa ante Houston',
        summaryEs: 'Los Bulls lograron una gran victoria a domicilio.',
      })
    ).toBe(true);

    expect(
      isGameRecapNewsItem({
        category: 'breaking_news',
        sourceKind: 'espn_news',
        sourceUrl: 'https://www.espn.es/basquetbol/nota/_/id/17639133/victor-wembanyama-levanta-spurs-lona-vence-clippers',
        headlineEs: 'Wemby levanta de la lona a Spurs, que remonta y vence a Clippers',
        summaryEs: 'San Antonio remontó 24 puntos en la prórroga.',
      })
    ).toBe(true);

    // Genuine non-recap news (should return false)
    expect(
      isGameRecapNewsItem({
        category: 'breaking_news',
        sourceKind: 'espn_news',
        sourceUrl: 'https://www.espn.es/video/clip/_/id/17638324/el-primer-hoyo-en-uno-de-lebron-james',
        headlineEs: 'El primer hoyo en uno de LeBron James',
        summaryEs: 'La estrella de los Lakers celebró su primer hoyo en uno jugando al golf.',
      })
    ).toBe(false);

    expect(
      isGameRecapNewsItem({
        category: 'breaking_news',
        sourceKind: 'espn_news',
        sourceUrl: 'https://www.espn.es/basquetbol/nota/_/id/17636530/nba-knicks-entrenador-brown-optimista-a-pesar-problemas',
        headlineEs: 'Entrenador Mike Brown es optimista pese a problemas en aumento de Knicks',
        summaryEs: 'El técnico analizó la dinámica del vestuario tras la última semana.',
      })
    ).toBe(false);

    expect(
      isGameRecapNewsItem({
        category: 'breaking_news',
        sourceKind: 'hoops_rumors',
        sourceUrl: 'https://www.hoopsrumors.com/2026/12/suns-notes-crossroads-murray.html',
        headlineEs: 'Los Suns meditan cambios tras su dura derrota ante Minnesota',
        summaryEs: 'La derrota por 131-119 ante unos mermados Timberwolves deja en evidencia el momento crítico de Phoenix.',
      })
    ).toBe(false);
  });

  it('never leaks raw English headlines in deterministic fallback, detects English items inside ESPN Deportes, and sanitizes stale archived English headlines', () => {
    // 1. English detector catches real English headlines while allowing Spanish headlines with NBA terms
    expect(looksLikeEnglishHeadlineOrText('Sources: Celtics interested in trade talks before deadline')).toBe(true);
    expect(looksLikeEnglishHeadlineOrText('Jayson Tatum ruled out with ankle sprain for Celtics')).toBe(true);
    expect(looksLikeEnglishHeadlineOrText('Western Notes: Lakers, Timberwolves, Trade Deadline')).toBe(true);
    expect(looksLikeEnglishHeadlineOrText('Los Celtics cierran un contrato Two-Way antes del Trade Deadline')).toBe(false);
    expect(looksLikeEnglishHeadlineOrText('Jayson Tatum lidera a los Celtics rumbo al All-Star y los Playoffs')).toBe(false);
    expect(looksLikeEnglishHeadlineOrText('New Orleans Pelicans y New York Knicks negocian un traspaso en el Draft')).toBe(false);

    // 2. Deterministic fallback produces 100% Spanish headline without concatenating raw English text
    const synth = synthesizeDeterministicSpanishFromEnglish(
      'Sources: Celtics exploring trade options before deadline for veteran big man',
      'Boston Celtics are surveying the market ahead of the trade deadline.',
      'rumor',
      'Hoops Rumors',
      [{ type: 'team', id: '1610612738', name: 'Boston Celtics', teamAbbr: 'BOS' }]
    );
    expect(looksLikeEnglishHeadlineOrText(synth.headlineEs)).toBe(false);
    expect(synth.headlineEs).not.toContain('exploring trade options');
    expect(synth.headlineEs).toContain('Boston Celtics');

    // 3. English article accidentally returned by ESPN Deportes (lang='es') is detected and translated
    const leakedEspnEs = parseEspnNewsArticles(
      [
        {
          id: 'es-leak-1',
          headline: 'Sources: LeBron James ruled out for Lakers with ankle soreness',
          description: 'Los Angeles Lakers forward LeBron James will miss tonight with ankle soreness.',
          published: nowIso,
          links: { web: { href: 'https://www.espn.es/basquetbol/nota/_/id/999999' } },
        },
      ],
      catalog,
      nowIso,
      'es'
    );
    expect(leakedEspnEs).toHaveLength(1);
    expect(leakedEspnEs[0].translationSource).toBe('deterministic_es');
    expect(leakedEspnEs[0].rawHeadlineEn).toBe('Sources: LeBron James ruled out for Lakers with ankle soreness');
    expect(looksLikeEnglishHeadlineOrText(leakedEspnEs[0].headlineEs)).toBe(false);
    expect(isItemUntranslatedEnglish(leakedEspnEs[0])).toBe(true);

    // 4. Stale archived item with English headline (even if previously marked gemini_ai) is sanitized on archive merge
    const staleEnglishArchived = {
      ...leakedEspnEs[0],
      id: 'hr_stale_en',
      sourceKind: 'hoops_rumors' as const,
      sourceName: 'Hoops Rumors',
      headlineEs: 'Rumor NBA: Sources: Celtics interested in trade talks before deadline',
      summaryEs: 'Celtics exploring trade talks with multiple teams.',
      rawHeadlineEn: 'Sources: Celtics interested in trade talks before deadline',
      translationSource: 'gemini_ai' as const,
    };

    const sanitizedMerged = mergeNewsArchive([staleEnglishArchived], [], 30);
    expect(sanitizedMerged).toHaveLength(1);
    expect(sanitizedMerged[0].translationSource).toBe('deterministic_es');
    expect(looksLikeEnglishHeadlineOrText(sanitizedMerged[0].headlineEs)).toBe(false);
    expect(sanitizedMerged[0].headlineEs).not.toContain('interested in trade talks');
  });

  it('computes real 2026-27 season averages from player.games, ignores unrelated external star hints, and names all-time triple-double leaderboards accurately', () => {
    const bootstrapShapePlayer = {
      id: '203076',
      name: 'Anthony Davis',
      teamId: '1610612744',
      teamAbbr: 'GSW',
      teamName: 'Golden State Warriors',
      position: 'F-C',
      games: [
        { seasonLabel: '2026-27', points: 28, rebounds: 12, assists: 4, minutes: 35 },
        { seasonLabel: '2026-27', points: 24, rebounds: 10, assists: 2, minutes: 33 },
        { seasonLabel: '2025-26', points: 10, rebounds: 5, assists: 1, minutes: 20 },
      ],
    } as unknown as PlayerSummary;

    const avg = computePlayerHeadlineAverages(bootstrapShapePlayer);
    expect(avg.gamesPlayed).toBe(2);
    expect(avg.ptsAvg).toBe(26);
    expect(avg.rebAvg).toBe(11);
    expect(avg.astAvg).toBe(3);

    const zeroGamesPlayer = {
      id: '999999',
      name: 'Injured Rookie',
      teamId: '1610612744',
      teamAbbr: 'GSW',
      teamName: 'Golden State Warriors',
      position: 'G',
      games: [],
    } as unknown as PlayerSummary;
    expect(computePlayerHeadlineAverages(zeroGamesPlayer).gamesPlayed).toBe(0);

    const curryPlayer = {
      id: '201939',
      name: 'Stephen Curry',
      teamId: '1610612744',
      teamAbbr: 'GSW',
      teamName: 'Golden State Warriors',
      position: 'G',
      games: [{ seasonLabel: '2026-27', points: 27, rebounds: 5, assists: 6, minutes: 34 }],
    } as unknown as PlayerSummary;

    const customCatalog = buildNewsCatalogContext(
      [bootstrapShapePlayer, curryPlayer],
      mockTeams
    );
    // ESPN metadata tags Stephen Curry even though the trade text only mentions Anthony Davis
    const extracted = extractEntitiesFromText(
      'Wizards trade Anthony Davis to Warriors for Draymond Green and picks',
      customCatalog,
      ['GSW', 'WAS'],
      ['Stephen Curry', 'Anthony Davis']
    );
    const playerNames = extracted.entities.filter((e) => e.type === 'player').map((e) => e.name);
    expect(playerNames).toContain('Anthony Davis');
    expect(playerNames).not.toContain('Stephen Curry');

    const jokicTdSynth = synthesizeDeterministicSpanishFromEnglish(
      'NBA all-time triple-double leaders: Where Nikola Jokic ranks in NBA history',
      'Nikola Jokic continues climbing the all-time NBA triple-doubles list.',
      'breaking_news',
      'ESPN NBA',
      [{ type: 'player', id: '203999', name: 'Nikola Jokic', teamAbbr: 'DEN' }]
    );
    expect(jokicTdSynth.headlineEs.toLowerCase()).toContain('triples-dobles');
    expect(jokicTdSynth.headlineEs).toContain('Nikola Jokic');
    expect(jokicTdSynth.headlineEs).not.toContain('Actualidad NBA: última hora');
  });
});

