import { describe, expect, it } from 'vitest';
import {
  formatChronicleDynamicSections,
  formatFocusChapterTitle,
  formatPanoramaParagraph,
  formatSecondFocusTitle,
  selectChronicleFocusMatchups,
  type ChronicleMatchupRef,
} from '../src/utils/chronicleHeadingsFormatter';
import {
  assessFocusChapterDepth,
  computeSeasonFourFactorsBenchmarks,
  computeSlateTacticalRadar,
  extractDirectQuotesFromRecap,
  formatOfficialPositionEs,
  hydrateTacticalRadarBenchmarks,
  isValidDirectQuoteEs,
  parseDynamicChapters,
  parseNightQuotes,
  parseTacticalKeys,
  sanitizeCrossTeamTeammateConflationEs,
  sanitizeEditorialSpanishGrammar,
  sanitizeFalseDoubleTripleDoubleClaims,
  sanitizeImperialCourtDistancesEs,
  sanitizeInconsistentParentheticalMarginScores,
  sanitizeNarrativePayloadCourtDistances,
  sanitizeOutdatedNbaArenaNamesEs,
  sanitizePlayerPositionClaimsEs,
  sanitizeUnjustifiedHyperboleEs,
  sanitizeUnverifiedDefendingChampionClaims,
} from '../src/server/scouting/scoutingTextAndSanitizers';
import {
  compileUnifiedPlayerStreakRules,
  compileUnifiedTeamExtraStreakRules,
  evaluateBestDynamicPlayerStreak,
} from '../src/server/nba/nbaCoreUtils';
import { DEFAULT_AUTO_STREAKS_CONFIG } from '../src/utils/autoStreaksConfig';
import { computeStreakEntryPrestigeScore } from '../src/utils/dailySummaryAnalytics';
import {
  computeStreakTabSortScore,
  mapAlertCategoryToGroup,
} from '../src/components/gameday/gamedayHelpers';
import {
  matchesFantasySearchQuery,
  mergeFantasyRosterDirectory,
} from '../src/components/fantasy/fantasyAssistantHelpers';
import {
  buildRichDeterministicPizarrasSection,
  computeSlateTacticalCollective,
} from '../src/server/scouting/scoutingTacticalCollective';
import {
  buildDefendingChampionDossierLine,
  getDefendingChampionForSeason,
} from '../src/server/scouting/scoutingConstants';
import {
  analyzeGamePlayByPlayHeroicShots,
  mapEspnSummaryPlaysToNbaActions,
} from '../src/server/nbaAdvancedStatsService';
import { createScoutingPlayByPlay } from '../src/server/scouting/scoutingPlayByPlay';

const SAMPLE_MATCHUPS: ChronicleMatchupRef[] = [
  {
    eventId: 'g1',
    away: { abbr: 'LAL', name: 'Los Angeles Lakers', shortName: 'Lakers', score: 112, isWinner: true },
    home: { abbr: 'BOS', name: 'Boston Celtics', shortName: 'Celtics', score: 108, isWinner: false },
  },
  {
    eventId: 'g2',
    away: { abbr: 'DEN', name: 'Denver Nuggets', shortName: 'Nuggets', score: 121, isWinner: true },
    home: { abbr: 'MIA', name: 'Miami Heat', shortName: 'Heat', score: 109, isWinner: false },
  },
  {
    eventId: 'g3',
    away: { abbr: 'NYK', name: 'New York Knicks', shortName: 'Knicks', score: 104, isWinner: false },
    home: { abbr: 'PHI', name: 'Philadelphia 76ers', shortName: '76ers', score: 115, isWinner: true },
  },
  {
    eventId: 'g4',
    away: { abbr: 'GSW', name: 'Golden State Warriors', shortName: 'Warriors', score: 118, isWinner: true },
    home: { abbr: 'DAL', name: 'Dallas Mavericks', shortName: 'Mavericks', score: 114, isWinner: false },
  },
];

describe('chronicleHeadingsFormatter', () => {
  it('prepends matchup and scoreline to Segundo Foco title when missing', () => {
    const title = formatSecondFocusTitle(
      'El cerrojo de Denver y el control del rebote',
      'Los Denver Nuggets doblegaron a Miami Heat por 121-109 dominando la pintura.',
      SAMPLE_MATCHUPS,
      new Set(['g1'])
    );
    expect(title).toBe(
      'Denver Nuggets 121-109 Miami Heat — El cerrojo de Denver y el control del rebote'
    );
  });

  it('normalizes separator on Segundo Foco title when it already includes the Away-first scoreline', () => {
    const existing = 'Denver Nuggets 121-109 Miami Heat: lección en la zona';
    const title = formatSecondFocusTitle(
      existing,
      'Los Nuggets vencieron 121-109 a Miami Heat.',
      SAMPLE_MATCHUPS,
      new Set(['g1'])
    );
    expect(title).toBe('Denver Nuggets 121-109 Miami Heat — lección en la zona');
  });

  it('auto-corrects reversed Home-first or Winner-first titles into NBA Away-first full-name format', () => {
    const reversedHomeFirst = formatFocusChapterTitle(
      'Boston Celtics 108-112 Los Angeles Lakers — Los Lakers resisten en el Garden',
      'Los Angeles Lakers vencieron 112-108 a Boston Celtics.',
      SAMPLE_MATCHUPS
    );
    expect(reversedHomeFirst).toBe(
      'Los Angeles Lakers 112-108 Boston Celtics — Los Lakers resisten en el Garden'
    );

    const reversedWinnerFirst = formatFocusChapterTitle(
      'Philadelphia 76ers 115-104 New York Knicks — Dominio en el cierre',
      'Los Sixers doblegaron 115-104 a los Knicks.',
      SAMPLE_MATCHUPS
    );
    expect(reversedWinnerFirst).toBe(
      'New York Knicks 104-115 Philadelphia 76ers — Dominio en el cierre'
    );

    const abbreviatedReversed = formatFocusChapterTitle(
      'PHI 115-104 NYK: control defensivo',
      'Filadelfia superó a Nueva York en casa.',
      SAMPLE_MATCHUPS
    );
    expect(abbreviatedReversed).toBe(
      'New York Knicks 104-115 Philadelphia 76ers — control defensivo'
    );
  });

  it('normalizes reversed bold Home-first leads inside Panorama paragraphs', () => {
    const reversedPan =
      '**Philadelphia 76ers 115-104 New York Knicks.** Los locales controlaron el rebote ofensivo.';
    expect(formatPanoramaParagraph(reversedPan, SAMPLE_MATCHUPS)).toBe(
      '**New York Knicks 104-115 Philadelphia 76ers.** Los locales controlaron el rebote ofensivo.'
    );
  });

  it('prepends bold matchup+scoreline lead to Panorama paragraphs missing a header', () => {
    const para =
      'En Filadelfia, los Sixers superaron 115-104 a los Knicks con 18 triples anotados y dominio en las pérdidas.';
    const formatted = formatPanoramaParagraph(para, SAMPLE_MATCHUPS);
    expect(formatted).toBe(
      `**New York Knicks 104-115 Philadelphia 76ers.** ${para}`
    );
  });

  it('normalizes legacy :: and plain-text leads in Panorama without duplicating headers', () => {
    const alreadyBold =
      '**Golden State Warriors 118-114 Dallas Mavericks.** Stephen Curry lideró el parcial final.';
    expect(formatPanoramaParagraph(alreadyBold, SAMPLE_MATCHUPS)).toBe(alreadyBold);

    const legacySep =
      'Golden State Warriors 118-114 Dallas Mavericks :: Stephen Curry lideró el parcial final.';
    expect(formatPanoramaParagraph(legacySep, SAMPLE_MATCHUPS)).toBe(alreadyBold);

    const plainLead =
      'Golden State Warriors 118-114 Dallas Mavericks: Stephen Curry lideró el parcial final.';
    expect(formatPanoramaParagraph(plainLead, SAMPLE_MATCHUPS)).toBe(alreadyBold);
  });

  it('normalizes all dynamic sections together including archived Panorama scoreline titles', () => {
    const sections = formatChronicleDynamicSections(
      [
        {
          kicker: 'Foco Principal',
          title: 'Los Lakers resisten en el Garden',
          body: 'Los Angeles Lakers vencieron 112-108 a Boston Celtics en un final apretado.',
        },
        {
          kicker: 'Segundo Foco',
          title: 'Dominio interior de los Nuggets',
          body: 'Denver Nuggets superó 121-109 a Miami Heat con un gran tercer cuarto.',
        },
        {
          kicker: 'Panorama de la Cartelera',
          title: 'New York Knicks 104-115 Philadelphia 76ers',
          body: [
            'Filadelfia cerró el duelo con 52% en tiros de campo ante los Knicks.',
            'En Dallas, Golden State Warriors venció 118-114 a los Mavericks gracias a su acierto exterior.',
          ].join('\n\n'),
        },
      ],
      SAMPLE_MATCHUPS
    );

    expect(sections[0].title).toBe(
      'Los Angeles Lakers 112-108 Boston Celtics — Los Lakers resisten en el Garden'
    );
    expect(sections[1].title).toBe(
      'Denver Nuggets 121-109 Miami Heat — Dominio interior de los Nuggets'
    );
    expect(sections[2].title).toBe('Resumen del resto de la cartelera');
    const panParas = sections[2].body.split('\n\n');
    expect(panParas).toHaveLength(2);
    expect(panParas[0].startsWith('**New York Knicks 104-115 Philadelphia 76ers.**')).toBe(true);
    expect(
      panParas[1].startsWith('**Golden State Warriors 118-114 Dallas Mavericks.**')
    ).toBe(true);
  });
});

describe('sanitizeImperialCourtDistancesEs (conversión pies -> metros en pista NBA)', () => {
  it('fixes impossible full-court pass distances mistranslated from feet to meters', () => {
    const raw =
      'capturó un fallo exterior de LeBron James para asistir con un pase de 75 metros a un desmarcado Desmond Bane';
    expect(sanitizeEditorialSpanishGrammar(raw)).toBe(
      'capturó un fallo exterior de LeBron James para asistir con un pase de 23 metros a un desmarcado Desmond Bane'
    );
  });

  it('fixes impossible shot and three-pointer distances mistranslated from feet to meters', () => {
    expect(sanitizeImperialCourtDistancesEs('clavó un triple de 31 metros sobre la bocina')).toBe(
      'clavó un triple de 9.4 metros sobre la bocina'
    );
    expect(sanitizeImperialCourtDistancesEs('conectó un triple de 26 metros para sellar la remontada')).toBe(
      'conectó un triple de 7.9 metros para sellar la remontada'
    );
    expect(sanitizeImperialCourtDistancesEs('anotó un tiro en suspensión de 18 metros desde la esquina')).toBe(
      'anotó un tiro en suspensión de 5.5 metros desde la esquina'
    );
  });

  it('preserves valid metric court distances untouched', () => {
    const validPass = 'lanzó un pase de 22 metros de cancha a cancha para culminar el contraataque';
    expect(sanitizeImperialCourtDistancesEs(validPass)).toBe(validPass);

    const validThree = 'anotó un triple desde 9 metros y otro tiro desde 8.5 metros';
    expect(sanitizeImperialCourtDistancesEs(validThree)).toBe(validThree);

    const validHalfCourt = 'clavó un lanzamiento de 19 metros desde su propia pista sobre la bocina';
    expect(sanitizeImperialCourtDistancesEs(validHalfCourt)).toBe(validHalfCourt);
  });

  it('sanitizes nested narrative payloads served from cache or archive', () => {
    const payload = {
      pressHeadline: 'Triunfo vibrante',
      gameFlowSection: 'asistió con un pase de 75 metros a Desmond Bane',
      dynamicSections: [
        { title: 'Foco', body: 'un triple de 27 metros liquidó el encuentro' },
      ],
    };
    const cleaned = sanitizeNarrativePayloadCourtDistances(payload);
    expect(cleaned.gameFlowSection).toBe('asistió con un pase de 23 metros a Desmond Bane');
    expect(cleaned.dynamicSections[0].body).toBe('un triple de 8.2 metros liquidó el encuentro');
  });
});

describe('sanitizeInconsistentParentheticalMarginScores (coherencia aritmética de parciales)', () => {
  it('strips contradictory Q1 end score after peak deficit in Orlando-Nets example', () => {
    const raw =
      'Orlando levantó un partido que llegó a perder por 11 puntos en el primer cuarto (18-27) gracias a un segundo periodo de 35-29.';
    expect(sanitizeEditorialSpanishGrammar(raw)).toBe(
      'Orlando levantó un partido que llegó a perder por 11 puntos en el primer cuarto gracias a un segundo periodo de 35-29.'
    );
  });

  it('strips contradictory Q1 end score after spelled-out ten-point deficit in Clippers-Heat example', () => {
    const raw =
      'Sobreponiéndose a una desventaja inicial de diez puntos en el primer cuarto (33-30), los locales arrollaron a su rival.';
    expect(sanitizeEditorialSpanishGrammar(raw)).toBe(
      'Sobreponiéndose a una desventaja inicial de diez puntos en el primer cuarto, los locales arrollaron a su rival.'
    );
  });

  it('preserves mathematically consistent parenthetical scores untouched', () => {
    const valid1 = 'Orlando levantó un partido que llegó a perder por 9 puntos en el primer cuarto (18-27).';
    expect(sanitizeInconsistentParentheticalMarginScores(valid1)).toBe(valid1);

    const valid2 = 'Boston tomó una ventaja inicial de doce puntos (34-22) antes del primer tiempo muerto.';
    expect(sanitizeInconsistentParentheticalMarginScores(valid2)).toBe(valid2);
  });
});

describe('selectChronicleFocusMatchups (nivel de los equipos como criterio #1)', () => {
  it('picks contender-vs-contender duels for Foco Principal and Segundo Foco over lottery close games or buzzer beaters', () => {
    const slate = [
      {
        eventId: 'was_bkn',
        margin: 2,
        totalPoints: 207,
        away: { abbr: 'WAS', name: 'Washington Wizards', shortName: 'Wizards', score: 102, isWinner: false, recordAfter: '10-19' },
        home: { abbr: 'BKN', name: 'Brooklyn Nets', shortName: 'Nets', score: 105, isWinner: true, recordAfter: '10-18' },
      },
      {
        eventId: 'sas_nop',
        margin: 13,
        totalPoints: 205,
        away: { abbr: 'SAS', name: 'San Antonio Spurs', shortName: 'Spurs', score: 109, isWinner: true, recordAfter: '24-6' },
        home: { abbr: 'NOP', name: 'New Orleans Pelicans', shortName: 'Pelicans', score: 96, isWinner: false, recordAfter: '8-22' },
      },
      {
        eventId: 'det_bos',
        margin: 3,
        totalPoints: 233,
        away: { abbr: 'DET', name: 'Detroit Pistons', shortName: 'Pistons', score: 115, isWinner: false, recordAfter: '16-12' },
        home: { abbr: 'BOS', name: 'Boston Celtics', shortName: 'Celtics', score: 118, isWinner: true, recordAfter: '21-8' },
      },
      {
        eventId: 'okc_atl',
        margin: 10,
        totalPoints: 230,
        away: { abbr: 'OKC', name: 'Oklahoma City Thunder', shortName: 'Thunder', score: 120, isWinner: true, recordAfter: '15-13' },
        home: { abbr: 'ATL', name: 'Atlanta Hawks', shortName: 'Hawks', score: 110, isWinner: false, recordAfter: '17-11' },
      },
    ];

    const pick = selectChronicleFocusMatchups(slate, {
      heroicEventIds: new Set(['was_bkn']),
      mvpTeamAbbr: 'SAS',
    });

    expect(pick.focus1?.eventId).toBe('det_bos');
    expect(pick.focus2?.eventId).toBe('okc_atl');
    expect(pick.panorama.map((m) => m.eventId)).toEqual(['was_bkn', 'sas_nop']);
  });

  it('uses buzzer beater / close drama as tie-breaker between two comparable high-level matchups', () => {
    const slate = [
      {
        eventId: 'den_okc',
        margin: 14,
        totalPoints: 224,
        away: { abbr: 'DEN', name: 'Denver Nuggets', shortName: 'Nuggets', score: 119, isWinner: true, recordAfter: '20-9' },
        home: { abbr: 'OKC', name: 'Oklahoma City Thunder', shortName: 'Thunder', score: 105, isWinner: false, recordAfter: '19-10' },
      },
      {
        eventId: 'bos_nyk',
        margin: 2,
        totalPoints: 220,
        away: { abbr: 'BOS', name: 'Boston Celtics', shortName: 'Celtics', score: 111, isWinner: true, recordAfter: '20-9' },
        home: { abbr: 'NYK', name: 'New York Knicks', shortName: 'Knicks', score: 109, isWinner: false, recordAfter: '19-10' },
      },
      {
        eventId: 'uta_cha',
        margin: 1,
        totalPoints: 215,
        away: { abbr: 'UTA', name: 'Utah Jazz', shortName: 'Jazz', score: 107, isWinner: false, recordAfter: '7-22' },
        home: { abbr: 'CHA', name: 'Charlotte Hornets', shortName: 'Hornets', score: 108, isWinner: true, recordAfter: '8-21' },
      },
    ];

    const pick = selectChronicleFocusMatchups(slate, {
      heroicEventIds: new Set(['bos_nyk']),
    });

    expect(pick.focus1?.eventId).toBe('bos_nyk');
    expect(pick.focus2?.eventId).toBe('den_okc');
    expect(pick.panorama.map((m) => m.eventId)).toEqual(['uta_cha']);
  });
});

describe('Radar Táctico (4 Four Factors) y Lectura Táctica Colectiva (Pizarras)', () => {
  const sampleGd = {
    selectedDate: '2026-12-17',
    matchups: [
      {
        eventId: 'e1',
        pace: 99.5,
        away: { abbr: 'LAL', name: 'Los Angeles Lakers', shortName: 'Lakers', score: 118, isWinner: true, fg3m: 15, fg3a: 36, fg3Pct: 41.7, reb: 46, ast: 29, tov: 11, efgPct: 58.2, offRtg: 119.0, defRtg: 110.0 },
        home: { abbr: 'BOS', name: 'Boston Celtics', shortName: 'Celtics', score: 109, isWinner: false, fg3m: 12, fg3a: 40, fg3Pct: 30.0, reb: 41, ast: 23, tov: 16, efgPct: 50.1, offRtg: 110.0, defRtg: 119.0 },
      },
      {
        eventId: 'e2',
        pace: 96.2,
        away: { abbr: 'DEN', name: 'Denver Nuggets', shortName: 'Nuggets', score: 114, isWinner: true, fg3m: 11, fg3a: 28, fg3Pct: 39.3, reb: 48, ast: 31, tov: 10, efgPct: 56.4, offRtg: 118.4, defRtg: 106.1 },
        home: { abbr: 'MIA', name: 'Miami Heat', shortName: 'Heat', score: 102, isWinner: false, fg3m: 10, fg3a: 34, fg3Pct: 29.4, reb: 38, ast: 22, tov: 15, efgPct: 49.0, offRtg: 106.1, defRtg: 118.4 },
      },
    ],
  };

  const sampleEnrichments = new Map<string, any>([
    [
      'e1',
      {
        awayLog: { fgm: 44, fga: 88, fg3m: 15, fg3a: 36, ftm: 15, fta: 19, reb: 46, oreb: 12, ast: 29, stl: 9, blk: 6, tov: 11, efgPct: 58.5, offRtg: 119.0, defRtg: 110.0, netRtg: 9.0 },
        homeLog: { fgm: 39, fga: 89, fg3m: 12, fg3a: 40, ftm: 19, fta: 24, reb: 41, oreb: 9, ast: 23, stl: 6, blk: 4, tov: 16, efgPct: 50.6, offRtg: 110.0, defRtg: 119.0, netRtg: -9.0 },
        officialBreakdown: {
          away: { abbr: 'LAL', paintPts: 54, fastBreakPts: 18, ptsOffTov: 22, secondChancePts: 15, benchPts: 38 },
          home: { abbr: 'BOS', paintPts: 42, fastBreakPts: 10, ptsOffTov: 12, secondChancePts: 11, benchPts: 26 },
        },
      },
    ],
    [
      'e2',
      {
        awayLog: { fgm: 43, fga: 85, fg3m: 11, fg3a: 28, ftm: 17, fta: 22, reb: 48, oreb: 14, ast: 31, stl: 8, blk: 5, tov: 10, efgPct: 57.1, offRtg: 118.4, defRtg: 106.1, netRtg: 12.3 },
        homeLog: { fgm: 36, fga: 84, fg3m: 10, fg3a: 34, ftm: 20, fta: 25, reb: 38, oreb: 8, ast: 22, stl: 5, blk: 3, tov: 15, efgPct: 48.8, offRtg: 106.1, defRtg: 118.4, netRtg: -12.3 },
        officialBreakdown: {
          away: { abbr: 'DEN', paintPts: 60, fastBreakPts: 16, ptsOffTov: 20, secondChancePts: 18, benchPts: 34 },
          home: { abbr: 'MIA', paintPts: 38, fastBreakPts: 9, ptsOffTov: 11, secondChancePts: 9, benchPts: 24 },
        },
      },
    ],
  ]);

  it('computes all 4 Four Factors keys and 4 aligned extremes in computeSlateTacticalRadar', () => {
    const radar = computeSlateTacticalRadar(sampleGd, sampleEnrichments);
    expect(radar.keys).toHaveLength(4);
    expect(radar.extremes).toHaveLength(4);
    expect(radar.extremes.map((e) => e.label)).toEqual([
      'Techo eFG%',
      'Menor TOV%',
      'Dominio OREB%',
      'Máximo FTr',
    ]);
    expect(radar.keys.some((k) => /eFG%/i.test(k.title))).toBe(true);
    expect(radar.keys.some((k) => /TOV%/i.test(k.title))).toBe(true);
    expect(radar.keys.some((k) => /OREB%/i.test(k.title))).toBe(true);
    expect(radar.keys.some((k) => /FTr/i.test(k.title))).toBe(true);
  });

  it('pads missing 4th Four Factor card in parseTacticalKeys when maxItems is 4', () => {
    const radar = computeSlateTacticalRadar(sampleGd, sampleEnrichments);
    const onlyThreeLines = [
      'Eficiencia de tiro (eFG%) || LAL marcó el techo con 58.5% de tiro efectivo.',
      'Cuidado del balón (TOV%) || DEN minimizó pérdidas con 9.6% de TOV%.',
      'Rebote ofensivo (OREB%) || DEN dominó el cristal ofensivo con 31.8% de OREB%.',
    ].join('\n');
    const parsed = parseTacticalKeys(onlyThreeLines, radar.keys, 4);
    expect(parsed).toHaveLength(4);
    expect(parsed[3].title).toMatch(/FTr|tiros libres/i);
  });

  it('builds 3 non-redundant Pizarras paragraphs with all 4 Four Factors in winnersVsLosers', () => {
    const collective = computeSlateTacticalCollective(sampleGd, sampleEnrichments, {
      teams: [],
      allPlayers: [],
    });
    const wvl = collective.tacticalCollective.winnersVsLosers;
    const byKey = new Map(wvl.map((m: any) => [m.key, m]));
    expect(byKey.get('efgPct')?.winnersAvg).toBeGreaterThan(byKey.get('efgPct')?.losersAvg ?? 0);
    expect(byKey.get('tovPct')?.winnersAvg).toBeLessThan(byKey.get('tovPct')?.losersAvg ?? 99);
    expect(byKey.get('orebPct')?.winnersAvg).toBeGreaterThan(byKey.get('orebPct')?.losersAvg ?? 0);
    expect(typeof byKey.get('ftRate')?.winnersAvg).toBe('number');

    const prose = buildRichDeterministicPizarrasSection(sampleGd, collective);
    const paragraphs = prose.split('\n\n').filter(Boolean);
    expect(paragraphs).toHaveLength(3);
    expect(paragraphs[0]).toMatch(/eFG%/);
    expect(paragraphs[0]).toMatch(/TOV%/);
    expect(paragraphs[0]).toMatch(/OREB%/);
    expect(paragraphs[0]).toMatch(/FTr/);
    expect(paragraphs[1]).toMatch(/pintura/i);
    expect(paragraphs[2]).toMatch(/banquillo|segunda unidad/i);
  });

  it('attaches slate average, NBA season average, team season average and signed delta to all 4 Four Factors cards', () => {
    const sampleLeagueTeams = [
      {
        abbreviation: 'LAL',
        games: [
          { eventId: 'e1', date: '2026-12-17', fgm: 44, fga: 88, fg3m: 15, ftm: 15, fta: 19, tov: 11, orebPct: 27.3 },
          { eventId: 'p1', date: '2026-12-15', fgm: 38, fga: 88, fg3m: 10, ftm: 16, fta: 20, tov: 14, orebPct: 23.1 },
        ],
      },
      {
        abbreviation: 'BOS',
        games: [
          { eventId: 'e1', date: '2026-12-17', fgm: 39, fga: 89, fg3m: 12, ftm: 19, fta: 24, tov: 16, orebPct: 20.9 },
          { eventId: 'p2', date: '2026-12-15', fgm: 43, fga: 89, fg3m: 16, ftm: 14, fta: 18, tov: 11, orebPct: 24.5 },
        ],
      },
      {
        abbreviation: 'DEN',
        games: [
          { eventId: 'e2', date: '2026-12-17', fgm: 43, fga: 85, fg3m: 11, ftm: 17, fta: 22, tov: 10, orebPct: 31.8 },
          { eventId: 'p3', date: '2026-12-15', fgm: 41, fga: 85, fg3m: 10, ftm: 18, fta: 22, tov: 13, orebPct: 26.2 },
        ],
      },
      {
        abbreviation: 'MIA',
        games: [
          { eventId: 'e2', date: '2026-12-17', fgm: 36, fga: 84, fg3m: 10, ftm: 20, fta: 25, tov: 15, orebPct: 19.0 },
          { eventId: 'p4', date: '2026-12-15', fgm: 40, fga: 84, fg3m: 12, ftm: 15, fta: 20, tov: 13, orebPct: 22.0 },
        ],
      },
    ];

    const benchmarks = computeSeasonFourFactorsBenchmarks(sampleLeagueTeams);
    expect(benchmarks.nbaSeasonAvg.efgPct).toBeTypeOf('number');
    expect(benchmarks.nbaSeasonAvg.tovPct).toBeTypeOf('number');
    expect(benchmarks.nbaSeasonAvg.orebPct).toBeTypeOf('number');
    expect(benchmarks.nbaSeasonAvg.ftRate).toBeTypeOf('number');
    expect(benchmarks.byTeamAbbr.get('LAL')?.efgPct).toBeTypeOf('number');

    const radar = computeSlateTacticalRadar(sampleGd, sampleEnrichments, sampleLeagueTeams);
    expect(radar.extremes).toHaveLength(4);

    for (const ext of radar.extremes) {
      expect(ext.factorKey).toMatch(/^(efg|tov|oreb|ftr)$/);
      expect(ext.value).toBeTypeOf('number');
      expect(ext.slateAvg).toBeTypeOf('number');
      expect(ext.nbaSeasonAvg).toBeTypeOf('number');
      expect(ext.teamSeasonAvg).toBeTypeOf('number');
      expect(ext.deltaVsTeamSeason).toBeTypeOf('number');
      expect(ext.deltaVsTeamSeason).toBeCloseTo((ext.value as number) - (ext.teamSeasonAvg as number), 1);
    }

    const efgCard = radar.extremes.find((e) => e.factorKey === 'efg')!;
    const tovCard = radar.extremes.find((e) => e.factorKey === 'tov')!;
    const orebCard = radar.extremes.find((e) => e.factorKey === 'oreb')!;
    const ftrCard = radar.extremes.find((e) => e.factorKey === 'ftr')!;

    expect(efgCard.teamAbbr).toBe('LAL');
    expect(efgCard.lowerIsBetter).toBe(false);
    expect((efgCard.deltaVsTeamSeason as number)).toBeGreaterThan(0);

    expect(tovCard.teamAbbr).toBe('DEN');
    expect(tovCard.lowerIsBetter).toBe(true);
    expect((tovCard.deltaVsTeamSeason as number)).toBeLessThan(0);

    expect(orebCard.teamAbbr).toBe('DEN');
    expect(orebCard.lowerIsBetter).toBe(false);
    expect(ftrCard.teamAbbr).toBe('MIA');
    expect(ftrCard.lowerIsBetter).toBe(false);

    // Hydrating a legacy cached chronicle missing the new benchmark fields backfills all 4 cards
    const legacyCached = {
      date: '2026-12-17',
      tacticalRadar: {
        keys: radar.keys,
        extremes: radar.extremes.map(({ label, teamAbbr, valueDisplay, matchupLabel, eventId }) => ({
          label,
          teamAbbr,
          valueDisplay,
          matchupLabel,
          eventId,
        })),
        defensiveDuels: radar.defensiveDuels,
      },
    };
    const hydrated = hydrateTacticalRadarBenchmarks(legacyCached, sampleGd, sampleLeagueTeams);
    expect(hydrated.tacticalRadar.extremes).toHaveLength(4);
    for (const ext of hydrated.tacticalRadar.extremes as any[]) {
      expect(ext.slateAvg).toBeTypeOf('number');
      expect(ext.nbaSeasonAvg).toBeTypeOf('number');
      expect(ext.teamSeasonAvg).toBeTypeOf('number');
      expect(ext.deltaVsTeamSeason).toBeTypeOf('number');
    }
    const hydratedTov = (hydrated.tacticalRadar.extremes as any[]).find((e) => e.factorKey === 'tov');
    expect(hydratedTov?.lowerIsBetter).toBe(true);
    expect(hydratedTov?.deltaVsTeamSeason).toBeLessThan(0);
  });
});

describe('sanitizeUnverifiedDefendingChampionClaims (verificación contextual del vigente campeón NBA)', () => {
  it('resolves the true defending NBA champion per season and distinguishes NBA Cup winners', () => {
    const champ2627 = getDefendingChampionForSeason('2026-27');
    expect(champ2627?.nbaChampionAbbr).toBe('NYK');
    expect(champ2627?.nbaChampionName).toBe('New York Knicks');
    expect(champ2627?.cupChampionAbbr).toBe('BOS');

    expect(getDefendingChampionForSeason(undefined, '2026-12-23')?.nbaChampionAbbr).toBe('NYK');
    expect(getDefendingChampionForSeason('2025-26')?.nbaChampionAbbr).toBe('OKC');
    expect(getDefendingChampionForSeason('2024-25')?.nbaChampionAbbr).toBe('BOS');

    const dossierLine = buildDefendingChampionDossierLine('2026-27');
    expect(dossierLine).toContain('New York Knicks (NYK,');
    expect(dossierLine).toContain('Boston Celtics');
    expect(dossierLine).toContain('Copa NBA');
  });

  it('neutralizes "los vigentes campeones" when misattributed to Boston Celtics in 2026-27', () => {
    const raw =
      'El pulso disputado en el TD Garden ofreció un desarrollo táctico de máxima exigencia defensiva, donde los vigentes campeones supieron rehacerse de un flojo arranque ofensivo.';
    const cleaned = sanitizeEditorialSpanishGrammar(raw, {
      seasonLabel: '2026-27',
      teamAbbrsInMatch: ['POR', 'BOS'],
    });
    expect(cleaned).not.toMatch(/vigentes campeones/i);
    expect(cleaned).toBe(
      'El pulso disputado en el TD Garden ofreció un desarrollo táctico de máxima exigencia defensiva, donde los jugadores supieron rehacerse de un flojo arranque ofensivo.'
    );
  });

  it('preserves defending-champion epithets when referring to the true champion (NYK in 2026-27, OKC in 2025-26)', () => {
    const knicks2627 =
      'En el Madison Square Garden, los vigentes campeones impusieron su defensa y el actual campeón cerró la noche con un parcial de 18-4.';
    expect(
      sanitizeEditorialSpanishGrammar(knicks2627, {
        seasonLabel: '2026-27',
        teamAbbrsInMatch: ['UTA', 'NYK'],
      })
    ).toBe(knicks2627);

    const knicksApposition =
      'Los New York Knicks, vigentes campeones, controlaron el ritmo frente a Boston.';
    expect(
      sanitizeUnverifiedDefendingChampionClaims(knicksApposition, {
        seasonLabel: '2026-27',
        teamAbbrsInMatch: ['BOS', 'NYK'],
      })
    ).toBe(knicksApposition);

    const thunder2526 =
      'Los Oklahoma City Thunder, vigentes campeones, dominaron el duelo ante Denver.';
    expect(
      sanitizeUnverifiedDefendingChampionClaims(thunder2526, {
        seasonLabel: '2025-26',
        teamAbbrsInMatch: ['DEN', 'OKC'],
      })
    ).toBe(thunder2526);
  });

  it('strips false apposition even in a head-to-head game that includes the true champion', () => {
    expect(
      sanitizeUnverifiedDefendingChampionClaims(
        'Los Boston Celtics, vigentes campeones, dominaron el rebote ante los Knicks.',
        { seasonLabel: '2026-27', teamAbbrsInMatch: ['BOS', 'NYK'] }
      )
    ).toBe('Los Boston Celtics dominaron el rebote ante los Knicks.');

    expect(
      sanitizeUnverifiedDefendingChampionClaims(
        'El vigente campeón de la NBA sufrió en el primer cuarto ante Portland.',
        { seasonLabel: '2026-27', teamAbbrsInMatch: ['POR', 'BOS'] }
      )
    ).toBe('El equipo sufrió en el primer cuarto ante Portland.');

    expect(
      sanitizeUnverifiedDefendingChampionClaims(
        'Portland apretó al actual campeón hasta el tiempo extra.',
        { seasonLabel: '2026-27', teamAbbrsInMatch: ['POR', 'BOS'] }
      )
    ).toBe('Portland apretó al equipo hasta el tiempo extra.');
  });

  it('sanitizes cached daily chronicles per game/paragraph: neutralizes Celtics, preserves Knicks, and preserves explicit Copa NBA mentions', () => {
    const cached = {
      date: '2026-12-23',
      seasonLabel: '2026-27',
      dynamicSections: [
        {
          kicker: 'Foco Principal',
          title: 'Portland Trail Blazers 104-107 Boston Celtics — Resiliencia verde',
          body: 'En el TD Garden, los vigentes campeones levantaron un mal arranque.',
        },
        {
          kicker: 'Segundo Foco',
          title: 'Utah Jazz 98-114 New York Knicks — Autoridad en el Garden',
          body: 'Los vigentes campeones controlaron el rebote y cerraron el choque sin sobresaltos.',
        },
        {
          kicker: 'Panorama de la Cartelera',
          title: 'Resumen del resto de la cartelera',
          body: [
            '**Portland Trail Blazers 104-107 Boston Celtics.** En el TD Garden, los vigentes campeones remontaron en la prórroga.',
            '**Utah Jazz 98-114 New York Knicks.** Los vigentes campeones impusieron su físico desde el salto inicial.',
          ].join('\n\n'),
        },
      ],
    };
    const cleaned = sanitizeNarrativePayloadCourtDistances(cached);
    expect(cleaned.dynamicSections[0].body).not.toMatch(/vigentes campeones/i);
    expect(cleaned.dynamicSections[1].body).toContain('Los vigentes campeones');
    const panParas = cleaned.dynamicSections[2].body.split('\n\n');
    expect(panParas[0]).not.toMatch(/vigentes campeones/i);
    expect(panParas[1]).toContain('Los vigentes campeones');

    const explicitCup =
      'Boston llegó a la cita como vigentes campeones de la Copa NBA tras conquistar Las Vegas.';
    expect(
      sanitizeUnverifiedDefendingChampionClaims(explicitCup, {
        seasonLabel: '2026-27',
        teamAbbrsInMatch: ['POR', 'BOS'],
      })
    ).toBe(explicitCup);
  });
});

describe('sanitizeFalseDoubleTripleDoubleClaims (verificación aritmética de dobles-dobles y triples-dobles)', () => {
  it('corrects the reported Giannis 28 pts / 9 reb false double-double and strips its hype adjective', () => {
    const raw =
      'Los Miami Heat, pese al imperial doble-doble de Giannis Antetokounmpo (28 puntos y 9 rebotes), cerraron el triunfo en casa.';
    expect(sanitizeEditorialSpanishGrammar(raw)).toBe(
      'Los Miami Heat, pese al registro de Giannis Antetokounmpo (28 puntos y 9 rebotes), cerraron el triunfo en casa.'
    );
  });

  it('ignores shooting splits like 10/18 TC when counting double-digit categories', () => {
    const raw =
      'Giannis firmó un doble-doble (28 puntos, 9 rebotes y 10/18 en tiros de campo) en 36 minutos.';
    expect(sanitizeFalseDoubleTripleDoubleClaims(raw)).toBe(
      'Giannis firmó un registro (28 puntos, 9 rebotes y 10/18 en tiros de campo) en 36 minutos.'
    );
  });

  it('preserves genuine double-doubles and legitimate near-miss phrasings untouched', () => {
    const validDD =
      'Giannis Antetokounmpo sumó un doble-doble (28 puntos y 12 rebotes) ante Miami.';
    expect(sanitizeFalseDoubleTripleDoubleClaims(validDD)).toBe(validDD);

    const nearMiss =
      'Giannis Antetokounmpo rozó el doble-doble (28 puntos y 9 rebotes) en la derrota.';
    expect(sanitizeFalseDoubleTripleDoubleClaims(nearMiss)).toBe(nearMiss);

    const oneAway =
      'Se quedó a un rebote del doble-doble (28 puntos y 9 rebotes).';
    expect(sanitizeFalseDoubleTripleDoubleClaims(oneAway)).toBe(oneAway);
  });

  it('downgrades false triple-doubles to doble-doble when 2 categories are >=10 or registro when <2', () => {
    expect(
      sanitizeFalseDoubleTripleDoubleClaims(
        'Nikola Jokić completó un triple-doble (26 puntos, 12 rebotes y 9 asistencias).'
      )
    ).toBe('Nikola Jokić completó un doble-doble (26 puntos, 12 rebotes y 9 asistencias).');

    expect(
      sanitizeFalseDoubleTripleDoubleClaims(
        'Luka Dončić firmó un triple-doble (24 puntos, 9 rebotes y 8 asistencias).'
      )
    ).toBe('Luka Dončić firmó un registro (24 puntos, 9 rebotes y 8 asistencias).');
  });

  it('replaces nonsensical single-category "doble-doble en robos" while preserving valid two-category forms', () => {
    expect(
      sanitizeFalseDoubleTripleDoubleClaims(
        "apenas encontraron resistencia en los 16 puntos y 11 rebotes de Kel'el Ware y el doble-doble en robos de Kasparas Jakučionis."
      )
    ).toBe(
      "apenas encontraron resistencia en los 16 puntos y 11 rebotes de Kel'el Ware y el registro en robos de Kasparas Jakučionis."
    );

    const validTwoCat = 'Domantas Sabonis firmó un doble-doble en puntos y rebotes ante Utah.';
    expect(sanitizeFalseDoubleTripleDoubleClaims(validTwoCat)).toBe(validTwoCat);
  });
});

describe('sanitizeUnjustifiedHyperboleEs (tono analítico sobrio y contención de hipérboles)', () => {
  it('tones down gratuitous superlatives in routine regular-season games while keeping Spanish agreement', () => {
    const routine =
      'En una noche histórica, Boston selló un triunfo épico con una actuación memorable y un cierre monumental de su banquillo.';
    expect(sanitizeUnjustifiedHyperboleEs(routine)).toBe(
      'En una noche destacada, Boston selló un triunfo intenso con una actuación notable y un cierre notable de su banquillo.'
    );
  });

  it('preserves factual historical terms and genuinely extraordinary milestones', () => {
    const factualHist =
      'LeBron James subió al tercer puesto histórico y batió el récord histórico de la franquicia.';
    expect(sanitizeUnjustifiedHyperboleEs(factualHist)).toBe(factualHist);

    const buzzerBeater =
      'Un cierre épico resuelto con un Buzzer Beater sobre la bocina dejó una noche memorable en Denver.';
    expect(sanitizeUnjustifiedHyperboleEs(buzzerBeater)).toBe(buzzerBeater);

    const fiftyBurger =
      'Con 52 puntos en la pista, firmó una exhibición histórica y una actuación memorable.';
    expect(sanitizeUnjustifiedHyperboleEs(fiftyBurger)).toBe(fiftyBurger);
  });

  it('sanitizes cached payloads for both false double-doubles and unjustified hyperbole', () => {
    const cached = {
      date: '2026-12-23',
      seasonLabel: '2026-27',
      dynamicSections: [
        {
          kicker: 'Panorama de la Cartelera',
          title: 'Resumen del resto de la cartelera',
          body: '**Milwaukee Bucks 102-109 Miami Heat.** Los Miami Heat, pese al imperial doble-doble de Giannis Antetokounmpo (28 puntos y 9 rebotes), firmaron una victoria épica y memorable.',
        },
      ],
    };
    const cleaned = sanitizeNarrativePayloadCourtDistances(cached);
    expect(cleaned.dynamicSections[0].body).not.toMatch(/doble-doble/i);
    expect(cleaned.dynamicSections[0].body).not.toMatch(/imperial|épica|memorable/i);
    expect(cleaned.dynamicSections[0].body).toContain('pese al registro de Giannis Antetokounmpo (28 puntos y 9 rebotes)');
  });
});

describe('Voces de la Noche (filtrado de resúmenes en inglés/tercera persona y extracción de citas reales)', () => {
  it('rejects English AP/ESPN wire recap leads and Spanish 3rd-person box-score narrations', () => {
    const rawBadBlock = [
      'Jayson Tatum | BOS | POR vs BOS | Jayson scored 26 points, including five in overtime, and the Celtics rallied in the second half to extend their win streak to 10 games | AP/ESPN',
      'Victor Wembanyama | SAS | SAS vs BKN | Wembanyama had 25 points and 16 rebounds after a dismal start, and the San Antonio Spurs opened their holiday stay in New York by beating the Brooklyn Nets 94-90 | AP/ESPN',
      'Cedric Coward | MEM | TOR vs MEM | Cedric Coward scored 24 points, Cam Spencer added 21 points and 11 assists as the Grizzlies dominated Toronto from start to finish for a 141-104 victory | AP/ESPN',
      'Victor Wembanyama | SAS | SAS vs BKN | Wembanyama anotó 25 puntos y 16 rebotes para vencer a Brooklyn 94-90 | AP/ESPN',
    ].join('\n');
    expect(parseNightQuotes(rawBadBlock)).toEqual([]);
  });

  it('preserves genuine first-person Spanish postgame quotes and extracts attributed quotes from ESPN recaps', () => {
    const rawGoodBlock = [
      'Julius Randle | BKN | BKN vs DET | Pude atrapar el balón, girarme hacia la pintura y encontrar el espacio necesario para lanzar con confianza antes de que sonara la bocina | AP/ESPN',
      'Cooper Flagg | DAL | DAL vs MIL | Sabíamos que debíamos dar un paso al frente tras el descanso y conseguimos mover el balón con fluidez para romper el partido | AP/ESPN',
    ].join('\n');
    const parsed = parseNightQuotes(rawGoodBlock);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].speaker).toBe('Julius Randle');
    expect(isValidDirectQuoteEs(parsed[1].quoteEs, parsed[1].speaker)).toBe(true);

    const espnStory =
      'Jayson Tatum scored 26 points and the Celtics rallied in overtime. "We stayed composed when shots stopped falling and trusted our defense down the stretch," Tatum said after the win. Boston improved to 22-8 on the season.';
    const extracted = extractDirectQuotesFromRecap(espnStory, 3);
    expect(extracted).toHaveLength(1);
    expect(extracted[0]).toContain('We stayed composed');
  });

  it('strips bogus English wire-recap nightQuotes from cached chronicles on read', () => {
    const cached = {
      date: '2026-12-23',
      nightQuotes: [
        {
          speaker: 'Jayson Tatum',
          teamAbbr: 'BOS',
          matchup: 'POR vs BOS',
          quoteEs: 'Jayson scored 26 points, including five in overtime, and the Celtics rallied in the second half to extend their win streak to 10 games',
          sourceTitle: 'AP/ESPN',
        },
        {
          speaker: 'Julius Randle',
          teamAbbr: 'BKN',
          matchup: 'BKN vs DET',
          quoteEs: 'Jugamos con mucha intensidad defensiva durante todo el encuentro y encontramos opciones claras en transición',
          sourceTitle: 'AP/ESPN',
        },
      ],
    };
    const cleaned = sanitizeNarrativePayloadCourtDistances(cached);
    expect(cleaned.nightQuotes).toHaveLength(1);
    expect(cleaned.nightQuotes[0].speaker).toBe('Julius Randle');
  });

  it('rejects Spanish third-person AP sentences with añadió + indirect coach reporting and short scare-quotes', () => {
    const badSpanishProse =
      'Quentin Grimes añadió 23 puntos en la impresionante recuperación de los Lakers tras sus únicas derrotas consecutivas de la temporada —incluyendo el revés navideño ante LeBron James y los 76ers que el técnico JJ Redick calificó como una actuación verdaderamente deplorable';
    expect(isValidDirectQuoteEs(badSpanishProse, 'JJ Redick')).toBe(false);
    expect(
      parseNightQuotes(`JJ Redick | LAL | MEM vs LAL | ${badSpanishProse} | AP/ESPN`)
    ).toEqual([]);

    const espnStoryWithScareQuote =
      'Quentin Grimes added 23 points as the Lakers rebounded impressively from their only back-to-back losses of the season — including a Christmas defeat that coach JJ Redick described as “a really deplorable performance” against LeBron James and the 76ers.';
    expect(extractDirectQuotesFromRecap(espnStoryWithScareQuote, 3)).toEqual([]);
  });
});

describe('Rachas — prioridad baloncestística para Doble-Doble y selección dinámica Pareto', () => {
  it('ranks Karl-Anthony Towns 32-game Double-Double streak decisively above 34-game 8+ REB streak', () => {
    const rules = compileUnifiedPlayerStreakRules(DEFAULT_AUTO_STREAKS_CONFIG, 0);
    const makeGame = (points: number, rebounds: number, assists = 3) => ({
      points,
      rebounds,
      assists,
      steals: 1,
      blocks: 1,
      fg3m: 2,
      fg3a: 5,
      fga: 15,
      fgm: 8,
      fta: 4,
      ftm: 4,
      minutes: 34,
      turnovers: 2,
      stocks: 2,
      pra: points + rebounds + assists,
      ptsReb: points + rebounds,
      ptsAst: points + assists,
      rebAst: rebounds + assists,
      dreb: Math.max(0, rebounds - 2),
      oreb: Math.min(2, rebounds),
    });

    // 32 straight Double-Doubles (each 10+ PTS and 10+ REB), preceded by 22 PTS / 8 REB and 15 PTS / 18 REB
    const katGamesDesc = [
      ...Array.from({ length: 32 }, (_, idx) => makeGame(idx === 10 ? 12 : 21, idx === 5 ? 10 : 13)),
      makeGame(22, 8),
      makeGame(15, 18),
      makeGame(13, 3),
    ];

    const results = rules
      .map((sr: any) => {
        const dyn = evaluateBestDynamicPlayerStreak(katGamesDesc, sr);
        return dyn ? { metricId: sr.rule.metricId, label: sr.formatCompactLabel(dyn.exactThreshold), ...dyn } : null;
      })
      .filter(Boolean)
      .sort((a: any, b: any) => b.importanceScore - a.importanceScore);

    expect(results[0].metricId).toBe('doubleDouble');
    expect(results[0].run).toBe(32);
    expect(results[0].label).toBe('Doble-Doble');

    // Even inside rebounds itself, Pareto dynamic scan upgrades 34 PJ 8+ REB -> 32 PJ 10+ REB
    const rebCand = results.find((r: any) => r.metricId === 'rebounds');
    expect(rebCand).toBeTruthy();
    expect(rebCand.run).toBe(32);
    expect(rebCand.label).toBe('10+ REB');

    // Home Summary prestige score also prefers 32 PJ Doble-Doble over 34 PJ 8+ REB or 6+ DR
    const ddEntry: any = { ruleMetricId: 'doubleDouble', count: 32 };
    const rebEntry: any = { ruleMetricId: 'rebounds', count: 34 };
    const drebEntry: any = { ruleMetricId: 'dreb', count: 34 };
    expect(computeStreakEntryPrestigeScore(ddEntry)).toBeGreaterThan(computeStreakEntryPrestigeScore(rebEntry));
    expect(computeStreakEntryPrestigeScore(ddEntry)).toBeGreaterThan(computeStreakEntryPrestigeScore(drebEntry));
  });

  it('orders team streaks (active and broken like Lakers/Suns Fin 5V) above player streaks in the Rachas tab', () => {
    const celticsWin = {
      id: 'tstreak:2:10',
      category: 'streak' as const,
      entityType: 'team' as const,
      severity: 'epic' as const,
      badgeText: '10V seguidas',
      title: 'Racha activa: Boston Celtics suma 10 victorias seguidas',
      detail: 'Balance de 24-7 tras imponerse 107-104 vs POR.',
    };
    const lakersBroken = {
      id: 'tstreakbrk:13:401800001',
      category: 'streak' as const,
      entityType: 'team' as const,
      severity: 'high' as const,
      badgeText: 'Fin 5V',
      title: 'Se corta la racha de Los Angeles Lakers (5V seguidas)',
      detail: 'Cayó 108-115 @ PHX tras 5 triunfos consecutivos.',
    };
    const wizardsLoss = {
      id: 'tlossstreak:27:6',
      category: 'streak' as const,
      entityType: 'team' as const,
      severity: 'info' as const,
      badgeText: '6D seguidas',
      title: 'Mala racha: Washington Wizards acumula 6 derrotas seguidas',
      detail: 'Balance de 5-24.',
    };
    const katActive = {
      id: 'stk:3136195:dd_rule:32',
      category: 'streak' as const,
      entityType: 'player' as const,
      severity: 'epic' as const,
      badgeText: 'Racha 32 PJ',
      title: 'Racha vigente de Karl-Anthony Towns: 32 partidos seguidos',
      detail: 'Encadena 32 encuentros consecutivos logrando Doble-Doble (NYK).',
    };
    const genericRebActive = {
      id: 'stk:999:reb_rule:14',
      category: 'streak' as const,
      entityType: 'player' as const,
      severity: 'epic' as const,
      badgeText: 'Racha 14 PJ',
      title: 'Racha vigente de Jugador X: 14 partidos seguidos',
      detail: 'Encadena 14 encuentros consecutivos logrando 8+ REB (CLE).',
    };
    const playerBroken = {
      id: 'stkbrk:123:pts_rule:401800002',
      category: 'streak' as const,
      entityType: 'player' as const,
      severity: 'high' as const,
      badgeText: 'Fin 9 PJ',
      title: 'Fin de racha de Jugador Y (9 PJ)',
      detail: 'Se corta su serie de 9 partidos consecutivos con 20+ PTS.',
    };

    const ordered = [playerBroken, genericRebActive, lakersBroken, katActive, wizardsLoss, celticsWin].sort(
      (a, b) => computeStreakTabSortScore(b) - computeStreakTabSortScore(a)
    );

    expect(ordered.map((x) => x.id)).toEqual([
      celticsWin.id,
      lakersBroken.id,
      wizardsLoss.id,
      katActive.id,
      genericRebActive.id,
      playerBroken.id,
    ]);
  });

  it('compiles and detects extra team statistical streaks for expandable team rows', () => {
    const teamRules = compileUnifiedTeamExtraStreakRules(DEFAULT_AUTO_STREAKS_CONFIG, 0);
    expect(teamRules.length).toBeGreaterThan(5);

    const teamGamesDesc = Array.from({ length: 6 }, () => ({
      result: 'W',
      pointsFor: 121,
      pointsAgainst: 102,
      differential: 19,
      offRtg: 120.5,
      defRtg: 103.2,
      netRtg: 17.3,
      fg3m: 16,
      fgm: 44,
      fga: 86,
      fgPct: 51.2,
      fg3a: 38,
      fg3Pct: 42.1,
      ast: 29,
      reb: 47,
      oreb: 12,
      stl: 9,
      blk: 6,
      tov: 10,
    }));

    const hits = teamRules
      .map((sr: any) => {
        const dyn = evaluateBestDynamicPlayerStreak(teamGamesDesc, sr);
        return dyn ? { metricId: sr.rule.metricId, run: dyn.run, label: sr.formatCompactLabel(dyn.exactThreshold) } : null;
      })
      .filter(Boolean);

    expect(hits.some((h: any) => h.metricId === 'team_pts_for' && h.run === 6)).toBe(true);
    expect(hits.some((h: any) => h.metricId === 'team_pts_against' && h.run === 6)).toBe(true);
    expect(hits.some((h: any) => h.metricId === 'team_fg3m' && h.run === 6)).toBe(true);
  });

  it('maps streak alerts separately into streak_team and streak_player tabs', () => {
    expect(mapAlertCategoryToGroup('streak', 'team')).toBe('streak_team');
    expect(mapAlertCategoryToGroup('streak', 'player')).toBe('streak_player');
    expect(mapAlertCategoryToGroup('record', 'player')).toBe('records');
  });
});

describe('Fantasy Agentes Libres — inclusión de jugadores con 0 PJ en plantilla NBA y buscador tolerante', () => {
  it('merges 0-GP active NBA rostered players like Donte DiVincenzo while skipping generic NBA unsigned entries', () => {
    const basePlayers: any[] = [
      { id: '1628983', name: 'Shai Gilgeous-Alexander', teamAbbr: 'OKC', teamName: 'Oklahoma City Thunder', position: 'G', games: [{ date: '2026-12-23' }] },
    ];
    const rosterDirectory: any[] = [
      { id: '1628983', name: 'Shai Gilgeous-Alexander', teamAbbr: 'OKC', teamName: 'Oklahoma City Thunder', position: 'G', games: [] },
      { id: '1628978', name: 'Donte DiVincenzo', teamAbbr: 'MIN', teamName: 'Minnesota Timberwolves', position: 'G', games: [] },
      { id: '9999999', name: 'Unsigned Free Agent', teamAbbr: 'NBA', teamName: 'NBA', position: 'F', games: [] },
    ];

    const merged = mergeFantasyRosterDirectory(basePlayers, rosterDirectory);
    expect(merged).toHaveLength(2);
    expect(merged[0].games).toHaveLength(1);
    expect(merged[1].name).toBe('Donte DiVincenzo');
    expect(merged[1].teamAbbr).toBe('MIN');
  });

  it('matches both exact spelling and 1-letter surname typo (DiVicenzo -> Donte DiVincenzo)', () => {
    const hay = 'donte divincenzo min minnesota timberwolves g';
    expect(matchesFantasySearchQuery(hay, 'divincenzo')).toBe(true);
    expect(matchesFantasySearchQuery(hay, 'divicenzo')).toBe(true);
    expect(matchesFantasySearchQuery(hay, 'donte divicenzo')).toBe(true);
    expect(matchesFantasySearchQuery(hay, 'antetokounmpo')).toBe(false);
  });
});

describe('sanitizePlayerPositionClaimsEs (verificación de posiciones oficiales NBA en crónicas)', () => {
  const samplePositions = new Map<string, string>([
    ['cooper flagg', 'F'],
    ['devin booker', 'G'],
    ['nikola jokic', 'C'],
    ['santi aldama', 'F-C'],
    ['jayson tatum', 'F-G'],
  ]);

  it('formats official NBA position codes in clear Spanish labels for LLM dossiers', () => {
    expect(formatOfficialPositionEs('F')).toBe('alero/ala-pívot (F)');
    expect(formatOfficialPositionEs('G')).toBe('base/escolta (G)');
    expect(formatOfficialPositionEs('C')).toBe('pívot (C)');
    expect(formatOfficialPositionEs('F-C')).toBe('ala-pívot/pívot (F-C)');
  });

  it('corrects "El pívot **Cooper Flagg**" and pre/post-modified or appositional forms to alero', () => {
    expect(
      sanitizePlayerPositionClaimsEs(
        'El pívot **Cooper Flagg** rubricó una actuación destacada al liderar a los **Dallas Mavericks** con 41 puntos.',
        samplePositions
      )
    ).toBe(
      'El alero **Cooper Flagg** rubricó una actuación destacada al liderar a los **Dallas Mavericks** con 41 puntos.'
    );

    expect(
      sanitizePlayerPositionClaimsEs(
        'El joven pívot estadounidense **#32 Cooper Flagg** comandó la remontada.',
        samplePositions
      )
    ).toBe('El joven alero estadounidense **#32 Cooper Flagg** comandó la remontada.');

    expect(
      sanitizePlayerPositionClaimsEs(
        'El pívot de los **Dallas Mavericks**, **Cooper Flagg**, sumó 15 asistencias.',
        samplePositions
      )
    ).toBe('El alero de los **Dallas Mavericks**, **Cooper Flagg**, sumó 15 asistencias.');

    expect(
      sanitizePlayerPositionClaimsEs(
        '**Cooper Flagg**, pívot de **Dallas**, cerró el choque desde el tiro libre.',
        samplePositions
      )
    ).toBe('**Cooper Flagg**, alero de **Dallas**, cerró el choque desde el tiro libre.');
  });

  it('corrects guards labeled as pívot and centers labeled as base while preserving valid roles', () => {
    expect(
      sanitizePlayerPositionClaimsEs('El pívot **Devin Booker** anotó 32 puntos.', samplePositions)
    ).toBe('El exterior **Devin Booker** anotó 32 puntos.');

    expect(
      sanitizePlayerPositionClaimsEs('El base **Nikola Jokić** repartió 12 asistencias.', samplePositions)
    ).toBe('El pívot **Nikola Jokić** repartió 12 asistencias.');

    // Valid compatible roles stay untouched
    const validCases = [
      'El alero **Cooper Flagg** lideró a Dallas.',
      'El ala-pívot **Cooper Flagg** cerró el rebote.',
      'El pívot **Nikola Jokić** dominó la pintura.',
      'El ala-pívot **Santi Aldama** sumó 18 puntos.',
      'El alero **Jayson Tatum** anotó cinco triples.',
    ];
    for (const sentence of validCases) {
      expect(sanitizePlayerPositionClaimsEs(sentence, samplePositions)).toBe(sentence);
    }
  });

  it('automatically fixes mislabeled player positions in cached/archived chronicle payloads using official NBA bios on disk', () => {
    const cachedChronicle = {
      date: '2026-12-26',
      dynamicSections: [
        {
          kicker: 'Foco Principal',
          title: 'Phoenix Suns 109-117 Dallas Mavericks — Remontada local',
          body: 'El pívot **Cooper Flagg** rubricó una actuación destacada al liderar a los **Dallas Mavericks** con 41 puntos, 7 rebotes y 15 asistencias.',
        },
      ],
    };
    const cleaned = sanitizeNarrativePayloadCourtDistances(cachedChronicle);
    expect(cleaned.dynamicSections[0].body).toContain('El alero **Cooper Flagg**');
    expect(cleaned.dynamicSections[0].body).not.toContain('El pívot **Cooper Flagg**');
  });

  it('strips leaked internal dossier position tags like [base/escolta (G)] cleanly on generation and cached reads', () => {
    const leaked =
      'En el plano individual, **Luka Dončić** [base/escolta (G)] regresó a la alineación de **Los Angeles Lakers** con una actuación de 40 puntos, 3 rebotes y 10 asistencias, secundado por **Quentin Grimes [base/escolta (G)]** y **Victor Wembanyama** **[pívot (C)]** (pos: pívot (C)).';
    expect(sanitizePlayerPositionClaimsEs(leaked, samplePositions)).toBe(
      'En el plano individual, **Luka Dončić** regresó a la alineación de **Los Angeles Lakers** con una actuación de 40 puntos, 3 rebotes y 10 asistencias, secundado por **Quentin Grimes** y **Victor Wembanyama**.'
    );

    const cachedWithBrackets = {
      date: '2026-12-29',
      dynamicSections: [
        {
          kicker: 'Foco Principal',
          title: 'Sacramento Kings 101-125 Los Angeles Lakers — Dominio angelino',
          body: 'En el plano individual, Luka Dončić [base/escolta (G)] regresó a la alineación de Los Angeles Lakers con 40 puntos, 3 rebotes y 10 asistencias, secundado por Quentin Grimes [base/escolta (G)].',
        },
      ],
    };
    const cleaned = sanitizeNarrativePayloadCourtDistances(cachedWithBrackets);
    expect(cleaned.dynamicSections[0].body).toBe(
      'En el plano individual, Luka Dončić regresó a la alineación de Los Angeles Lakers con 40 puntos, 3 rebotes y 10 asistencias, secundado por Quentin Grimes.'
    );

    expect(
      sanitizePlayerPositionClaimsEs(
        'Pascal Siakam (equipo: IND) sumó 26 puntos y Baba Miller (equipo: LAC; pos: alero/ala-pívot (F)) aportó 19.',
        samplePositions
      )
    ).toBe('Pascal Siakam sumó 26 puntos y Baba Miller aportó 19.');
  });

  it('separates opposing players mistakenly grouped as teammates in support clauses and heals cached chronicles', () => {
    const sampleTeams = new Map<string, string>([
      ['pascal siakam', 'IND'],
      ['andrew nembhard', 'IND'],
      ['keaton wagler', 'LAC'],
      ['baba miller', 'LAC'],
    ]);

    const conflated =
      'Pascal Siakam dirigió la anotación local con 26 puntos, bien respaldado por los 21 tantos de Keaton Wagler y los 19 aportados por Baba Miller.';

    // Standalone sentence (no home/away header): separates rival team cleanly
    expect(sanitizeCrossTeamTeammateConflationEs(conflated, sampleTeams)).toBe(
      'Pascal Siakam dirigió la anotación local con 26 puntos; en el bando rival (LA Clippers), destacaron los 21 tantos de Keaton Wagler y los 19 aportados por Baba Miller.'
    );

    // When Indiana is home (LA Clippers @ Indiana Pacers): keeps "local" for Siakam and marks Clippers as visitante
    expect(
      sanitizeCrossTeamTeammateConflationEs(
        `**LA Clippers 112-108 Indiana Pacers.** ${conflated}`,
        sampleTeams
      )
    ).toBe(
      '**LA Clippers 112-108 Indiana Pacers.** Pascal Siakam dirigió la anotación local con 26 puntos; en el bando visitante (LA Clippers), destacaron los 21 tantos de Keaton Wagler y los 19 aportados por Baba Miller.'
    );

    // When Indiana is away (Indiana Pacers @ LA Clippers): fixes "local" -> "visitante" and marks Clippers as local
    expect(
      sanitizeCrossTeamTeammateConflationEs(
        `**Indiana Pacers 108-112 LA Clippers.** ${conflated}`,
        sampleTeams
      )
    ).toBe(
      '**Indiana Pacers 108-112 LA Clippers.** Pascal Siakam dirigió la anotación visitante con 26 puntos; en el bando local (LA Clippers), destacaron los 21 tantos de Keaton Wagler y los 19 aportados por Baba Miller.'
    );

    // Same-team teammates remain untouched
    const validTeammates =
      'Pascal Siakam dirigió la anotación local con 26 puntos, bien respaldado por los 18 tantos de Andrew Nembhard.';
    expect(sanitizeCrossTeamTeammateConflationEs(validTeammates, sampleTeams)).toBe(validTeammates);

    // Cached/archived chronicle self-heals automatically using official NBA bios on disk
    const cachedChronicle = {
      date: '2026-12-29',
      dynamicSections: [
        {
          kicker: 'Panorama de la Cartelera',
          title: 'Resumen del resto de la cartelera',
          body: `**Indiana Pacers 108-112 LA Clippers.** ${conflated}`,
        },
      ],
    };
    const healed = sanitizeNarrativePayloadCourtDistances(cachedChronicle);
    expect(healed.dynamicSections[0].body).toBe(
      '**Indiana Pacers 108-112 LA Clippers.** Pascal Siakam dirigió la anotación visitante con 26 puntos; en el bando local (LA Clippers), destacaron los 21 tantos de Keaton Wagler y los 19 aportados por Baba Miller.'
    );
  });
});

describe('assessFocusChapterDepth, parseDynamicChapters y sanitizeOutdatedNbaArenaNamesEs', () => {
  it('flags stunted 1-paragraph Segundo Foco blurbs as underdeveloped and passes full 3-paragraph chapters', () => {
    const stuntedSpurs = {
      title: 'Atlanta Hawks 96-132 San Antonio Spurs — San Antonio arrasa desde el perímetro',
      body: "Los San Antonio Spurs firmaron una exhibición coral para arrollar a los Atlanta Hawks por 132-96 en el Frost Bank Center, ratificando el mejor balance de la liga con 28 victorias y 6 derrotas. Los locales compitieron sin Victor Wembanyama, ausente por un esguince de tobillo izquierdo, además de las bajas de De'Aaron Fox y Keldon Johnson. Pese a estas ausencias, el despliegue ofensivo propició un Net Rating de +37.7 y un OffRtg de 138.2 puntos por cada cien posesiones.",
    };
    const stuntedCheck = assessFocusChapterDepth(stuntedSpurs);
    expect(stuntedCheck.paragraphCount).toBe(1);
    expect(stuntedCheck.isUnderdeveloped).toBe(true);

    const developedChapter = {
      title: 'Atlanta Hawks 96-132 San Antonio Spurs — Dominio coral desde el perímetro',
      body: [
        'Los **San Antonio Spurs** impusieron su ritmo desde el salto inicial en el Frost Bank Center con un primer cuarto de 36-21 que desarmó el planteamiento defensivo visitante. La circulación rápida de balón castigó cada rotación tardía de los **Atlanta Hawks**, que no lograron frenar la sangría exterior ni ajustar sus ayudas en el lado débil durante toda la primera mitad del partido disputado en Texas.',
        'Desde el punto de vista colectivo, el conjunto local cerró el duelo con un 59.8% de tiro efectivo (eFG%), 19 triples convertidos en 41 intentos y 58 puntos procedentes de su segunda unidad frente a los 26 del banquillo rival. Además, controló el rebote defensivo con solvencia y limitó sus pérdidas a solo 9 posesiones desperdiciadas, traduciendo ese orden en un OffRtg de 138.2 y un Net Rating final de +37.7.',
        'Incluso con las ausencias verificadas de **Victor Wembanyama**, **De\'Aaron Fox** y **Keldon Johnson**, el grupo encontró respuestas constantes en **Devin Vassell** y **Stephon Castle** para administrar una renta superior a los treinta puntos en la segunda mitad, dejando sin margen de reacción a una defensa de Atlanta que cedió en ambos lados de la pista.',
      ].join('\n\n'),
    };
    const developedCheck = assessFocusChapterDepth(developedChapter);
    expect(developedCheck.paragraphCount).toBe(3);
    expect(developedCheck.wordCount).toBeGreaterThanOrEqual(185);
    expect(developedCheck.isUnderdeveloped).toBe(false);
  });

  it('normalizes single-newline separated focus paragraphs into double-newline paragraphs inside parseDynamicChapters', () => {
    const rawChapters = [
      [
        'Los Angeles Lakers 112-108 Boston Celtics — Pulso táctico en el Garden :: Primer párrafo extenso sobre el guion del partido, el intercambio de golpes en la primera mitad y el quiebre en el tercer cuarto con cifras reales de ambos equipos.',
        'Segundo párrafo extenso detallando los Four Factors oficiales, el control del rebote ofensivo, la producción en la pintura y el impacto decisivo de la segunda unidad visitante.',
        'Tercer párrafo extenso analizando el duelo individual entre los referentes de ambos conjuntos y la ejecución final en las últimas posesiones del encuentro.',
      ].join('\n'),
      '---',
      [
        'Atlanta Hawks 96-132 San Antonio Spurs — Exhibición exterior en el AT&T Center :: Primer párrafo extenso sobre el arranque arrollador de San Antonio en el primer periodo con un parcial contundente.',
        'Segundo párrafo extenso explicando los 58 puntos de banquillo, el 59.8% eFG y la superioridad en el tiro exterior durante todo el choque.',
        'Tercer párrafo extenso detallando cómo el equipo respondió sin sus lesionados y cerró el partido con autoridad en la segunda mitad.',
      ].join('\n'),
    ].join('\n');

    const parsed = parseDynamicChapters(rawChapters, []);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].body.split('\n\n')).toHaveLength(3);
    expect(parsed[1].body.split('\n\n')).toHaveLength(3);
    expect(parsed[1].title).toContain('Frost Bank Center');
    expect(parsed[1].title).not.toContain('AT&T Center');
  });

  it('updates outdated NBA arena names like AT&T Center and Staples Center while sparing historical pre-2023 mentions', () => {
    expect(
      sanitizeOutdatedNbaArenaNamesEs('Los San Antonio Spurs arrollaron 132-96 en el AT&T Center.')
    ).toBe('Los San Antonio Spurs arrollaron 132-96 en el Frost Bank Center.');

    expect(
      sanitizeEditorialSpanishGrammar('Victoria sólida de los Lakers en el Staples Center ante Memphis.')
    ).toBe('Victoria sólida de los Lakers en el Crypto.com Arena ante Memphis.');

    const historical = 'Recordó las Finales de 2010 disputadas en el Staples Center ante Boston.';
    expect(sanitizeOutdatedNbaArenaNamesEs(historical)).toBe(historical);
  });
});

describe('ESPN Play-by-Play Game Winner fallback y Clutch oficial de 5 minutos', () => {
  const MOCK_LAC_IND_ESPN_SUMMARY = {
    boxscore: {
      teams: [
        { team: { id: '12', abbreviation: 'LAC' } },
        { team: { id: '11', abbreviation: 'IND' } },
      ],
      players: [
        {
          team: { id: '12', abbreviation: 'LAC' },
          statistics: [
            {
              athletes: [
                { athlete: { id: '5101', displayName: 'Baba Miller' } },
                { athlete: { id: '5102', displayName: 'Keaton Wagler' } },
              ],
            },
          ],
        },
        {
          team: { id: '11', abbreviation: 'IND' },
          statistics: [
            {
              athletes: [
                { athlete: { id: '3133603', displayName: 'Kelly Oubre Jr.' } },
                { athlete: { id: '3149673', displayName: 'Pascal Siakam' } },
                { athlete: { id: '4278355', displayName: 'Obi Toppin' } },
              ],
            },
          ],
        },
      ],
    },
    plays: [
      {
        period: { number: 4 },
        clock: { displayValue: '4:35' },
        team: { id: '11' },
        scoringPlay: true,
        shootingPlay: true,
        scoreValue: 2,
        awayScore: 112,
        homeScore: 110,
        type: { text: 'Driving Layup Shot' },
        participants: [{ athlete: { id: '3149673' } }],
        text: 'Pascal Siakam makes driving layup',
      },
      {
        period: { number: 4 },
        clock: { displayValue: '3:18' },
        team: { id: '12' },
        scoringPlay: true,
        shootingPlay: true,
        scoreValue: 3,
        awayScore: 115,
        homeScore: 110,
        type: { text: 'Jump Shot' },
        participants: [{ athlete: { id: '5101' } }],
        text: 'Baba Miller makes 25-foot three point jumper',
      },
      {
        period: { number: 4 },
        clock: { displayValue: '1:40' },
        team: { id: '11' },
        scoringPlay: true,
        shootingPlay: true,
        scoreValue: 2,
        awayScore: 115,
        homeScore: 112,
        type: { text: 'Jump Shot' },
        participants: [{ athlete: { id: '4278355' } }],
        text: 'Obi Toppin makes 12-foot jumper',
      },
      {
        period: { number: 4 },
        clock: { displayValue: '0:25' },
        team: { id: '12' },
        scoringPlay: true,
        shootingPlay: true,
        scoreValue: 3,
        awayScore: 118,
        homeScore: 117,
        type: { text: 'Jump Shot' },
        participants: [{ athlete: { id: '5102' } }],
        text: 'Keaton Wagler makes 24-foot three point jumper',
      },
      {
        period: { number: 4 },
        clock: { displayValue: '14.2' },
        team: { id: '11' },
        scoringPlay: false,
        shootingPlay: false,
        awayScore: 118,
        homeScore: 117,
        type: { text: 'Full Timeout' },
        text: 'Indiana Full timeout',
      },
      {
        period: { number: 4 },
        clock: { displayValue: '7.7' },
        team: { id: '11' },
        scoringPlay: true,
        shootingPlay: true,
        scoreValue: 3,
        awayScore: 118,
        homeScore: 120,
        type: { text: 'Jump Shot' },
        participants: [{ athlete: { id: '3133603' } }, { athlete: { id: '4278355' } }],
        text: 'Kelly Oubre Jr. makes 23-foot three point jumper (Obi Toppin assists)',
      },
      {
        period: { number: 4 },
        clock: { displayValue: '1.1' },
        team: { id: '12' },
        scoringPlay: false,
        shootingPlay: true,
        awayScore: 118,
        homeScore: 120,
        type: { text: 'Jump Shot' },
        participants: [{ athlete: { id: '5101' } }],
        text: 'Baba Miller misses 26-foot three point jumper',
      },
      {
        period: { number: 4 },
        clock: { displayValue: '0.0' },
        scoringPlay: false,
        shootingPlay: false,
        awayScore: 118,
        homeScore: 120,
        type: { text: 'End Game' },
        text: 'End of Game',
      },
    ],
  };

  it('maps ESPN summary plays (with team.id only and participants athlete id) and detects Kelly Oubre Jr. 7.7s 3PT Game Winner', () => {
    const actions = mapEspnSummaryPlaysToNbaActions(MOCK_LAC_IND_ESPN_SUMMARY, 'LAC', 'IND');
    expect(actions.length).toBe(MOCK_LAC_IND_ESPN_SUMMARY.plays.length);
    const gwAction = actions.find((a) => a.clock === '7.7');
    expect(gwAction?.teamTricode).toBe('IND');
    expect(gwAction?.isFieldGoal).toBe(1);
    expect(gwAction?.actionType).toBe('3pt');
    expect(gwAction?.playerNameI).toBe('Kelly Oubre Jr.');

    const shots = analyzeGamePlayByPlayHeroicShots(
      { game: { actions } },
      {
        gameId: '0022600450',
        date: '2026-12-29',
        seasonLabel: '2026-27',
        homeAbbr: 'IND',
        awayAbbr: 'LAC',
        homeId: '1610612754',
        awayId: '1610612746',
      }
    );
    const gw = shots.find((s) => s.shotType === 'game_winner');
    expect(gw).toBeDefined();
    expect(gw?.playerName).toBe('Kelly Oubre Jr.');
    expect(gw?.teamAbbr).toBe('IND');
    expect(gw?.clock).toBe('7.7s');
    expect(gw?.periodLabel).toBe('4Q');
    expect(gw?.finalScoreTeam).toBe(120);
    expect(gw?.finalScoreOpp).toBe(118);
  });

  it('detects both Game Winner and official 5-minute NBA clutch execution via ESPN fallback when NBA CDN is blocked', async () => {
    const pbpModule = createScoutingPlayByPlay(
      {
        cachedFetchJson: async (url: string) => {
          if (url.includes('cdn.nba.com')) {
            throw new Error('HTTP 403 Forbidden');
          }
          if (url.includes('site.api.espn.com') && url.includes('summary?event=401910213')) {
            return MOCK_LAC_IND_ESPN_SUMMARY;
          }
          return null;
        },
      },
      async () => '401910213'
    );

    const res = await pbpModule.fetchPlayByPlayHighlights(
      '0022600450',
      'LAC',
      'IND',
      'IND',
      '2026-27',
      false,
      '2026-12-29'
    );

    expect(res.heroicClinchers).toHaveLength(1);
    expect(res.heroicClinchers[0].shotType).toBe('game_winner');
    expect(res.heroicClinchers[0].playerName).toBe('Kelly Oubre Jr.');
    expect(res.heroicClinchers[0].clock).toBe('7.7s');

    expect(res.clutchExecution?.isClutchGame).toBe(true);
    // Includes 4:35 (Pascal Siakam 2PT) + 1:40 (Obi Toppin 2PT) + 7.7s (Kelly Oubre Jr. 3PT) = 7 clutch points in last 5 min for IND
    expect(res.clutchExecution?.winner?.points).toBe(7);
    expect(res.clutchExecution?.winner?.fgm).toBe(3);
    expect(res.clutchExecution?.winner?.fg3m).toBe(1);
    // Includes 3:18 (Baba Miller 3PT) + 0:25 (Keaton Wagler 3PT) + 1.1s miss = 2/3 FG, 6 pts for LAC
    expect(res.clutchExecution?.loser?.points).toBe(6);
    expect(res.clutchExecution?.loser?.fgm).toBe(2);
    expect(res.clutchExecution?.loser?.fga).toBe(3);
    expect(res.clutchExecution?.summaryNarrative).toContain('últimos cinco minutos');
    expect(res.clutchExecution?.summaryNarrative).toContain('Kelly Oubre Jr.');
    expect(res.clutchExecution?.summaryNarrative).toContain('Baba Miller');
    expect(res.formattedDossierBlock).toContain('EJECUCIÓN CLUTCH (ÚLTIMOS 5 MINUTOS, MARGEN ≤5 PTS)');
  });

  it('activates NBA CDN circuit breaker after a 403 and uses knownEspnEventId fast-path on subsequent games', async () => {
    let cdnCalls = 0;
    let resolverCalls = 0;
    const pbpModule = createScoutingPlayByPlay(
      {
        cachedFetchJson: async (url: string) => {
          if (url.includes('cdn.nba.com')) {
            cdnCalls++;
            throw new Error('HTTP 403 Forbidden');
          }
          if (url.includes('site.api.espn.com') && url.includes('summary?event=401910213')) {
            return MOCK_LAC_IND_ESPN_SUMMARY;
          }
          return null;
        },
      },
      async () => {
        resolverCalls++;
        return '401910213';
      }
    );

    // First game trips the CDN circuit breaker and uses knownEspnEventId (0 resolver calls)
    const first = await pbpModule.fetchPlayByPlayHighlights(
      '0022600450',
      'LAC',
      'IND',
      'IND',
      '2026-27',
      false,
      '2026-12-29',
      null,
      '401910213'
    );
    expect(first.heroicClinchers).toHaveLength(1);
    expect(cdnCalls).toBe(1);
    expect(resolverCalls).toBe(0);

    // Second game skips cdn.nba.com immediately via circuit breaker!
    const second = await pbpModule.fetchPlayByPlayHighlights(
      '0022600451',
      'LAC',
      'IND',
      'IND',
      '2026-27',
      false,
      '2026-12-29',
      null,
      '401910213'
    );
    expect(second.heroicClinchers).toHaveLength(1);
    expect(cdnCalls).toBe(1);
    expect(resolverCalls).toBe(0);
  });
});








