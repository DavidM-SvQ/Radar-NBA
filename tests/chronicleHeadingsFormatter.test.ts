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
  computeSlateTacticalRadar,
  parseTacticalKeys,
  sanitizeEditorialSpanishGrammar,
  sanitizeImperialCourtDistancesEs,
  sanitizeInconsistentParentheticalMarginScores,
  sanitizeNarrativePayloadCourtDistances,
} from '../src/server/scouting/scoutingTextAndSanitizers';
import {
  buildRichDeterministicPizarrasSection,
  computeSlateTacticalCollective,
} from '../src/server/scouting/scoutingTacticalCollective';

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
});

