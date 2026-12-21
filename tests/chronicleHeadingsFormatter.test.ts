import { describe, expect, it } from 'vitest';
import {
  formatChronicleDynamicSections,
  formatPanoramaParagraph,
  formatSecondFocusTitle,
  type ChronicleMatchupRef,
} from '../src/utils/chronicleHeadingsFormatter';
import {
  sanitizeEditorialSpanishGrammar,
  sanitizeImperialCourtDistancesEs,
  sanitizeInconsistentParentheticalMarginScores,
  sanitizeNarrativePayloadCourtDistances,
} from '../src/server/scouting/scoutingTextAndSanitizers';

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

  it('preserves Segundo Foco title unchanged when it already includes the scoreline', () => {
    const existing = 'Denver Nuggets 121-109 Miami Heat: lección en la zona';
    const title = formatSecondFocusTitle(
      existing,
      'Los Nuggets vencieron 121-109 a Miami Heat.',
      SAMPLE_MATCHUPS,
      new Set(['g1'])
    );
    expect(title).toBe(existing);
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

    expect(sections[0].title).toBe('Los Lakers resisten en el Garden');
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
