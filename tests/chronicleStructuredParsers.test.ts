import { describe, expect, it } from "vitest";
import {
  parseStructuredFocusResponse,
  parseStructuredPanoramaResponse,
  sanitizeChronologicalTurningPointContradictionsEs,
  sanitizeEditorialSpanishGrammar,
  sanitizeSpelledOutBasketballNumbersEs,
} from "../src/server/scouting/scoutingTextAndSanitizers.ts";
import { createScoutingPlayByPlay } from "../src/server/scouting/scoutingPlayByPlay.ts";

describe("Structured JSON chronicle parsers with legacy fallback", () => {
  const sampleGames = [
    {
      eventId: "401810001",
      away: { name: "LA Clippers", abbr: "LAC", score: 118 },
      home: { name: "Indiana Pacers", abbr: "IND", score: 120 },
    },
    {
      eventId: "401810002",
      away: { name: "Boston Celtics", abbr: "BOS", score: 114 },
      home: { name: "Miami Heat", abbr: "MIA", score: 102 },
    },
  ];

  it("parses structured Panorama JSON, restores exact matchup order by eventId, flattens newlines, and ensures canonical header", () => {
    const raw = JSON.stringify({
      games: [
        {
          eventId: "401810002",
          text: "Boston impuso su **volumen exterior** (19/42 T3) desde el segundo cuarto.\nJayson Tatum sumó 31 puntos y 8 rebotes para sentenciar en Miami.",
        },
        {
          eventId: "401810001",
          text: "**LA Clippers 118-120 Indiana Pacers.** Pascal Siakam anotó el **Game Winner decisivo** a 2.1 segundos del final para culminar un parcial de 40-21 en el último cuarto.",
        },
      ],
    });

    const parsed = parseStructuredPanoramaResponse(raw, sampleGames);
    expect(parsed.usedJson).toBe(true);
    expect(parsed.matchedCount).toBe(2);

    const paragraphs = parsed.body.split("\n\n");
    expect(paragraphs).toHaveLength(2);
    // Game 1 (401810001) comes first and keeps its existing header without duplication
    expect(paragraphs[0]).toMatch(/^\*\*LA Clippers 118-120 Indiana Pacers\.\*\*/);
    expect(paragraphs[0]).not.toMatch(/Indiana Pacers\.\*\* \*\*LA Clippers/);
    // Game 2 (401810002) comes second, gets canonical header auto-prepended, and has internal newline flattened
    expect(paragraphs[1]).toMatch(/^\*\*Boston Celtics 114-102 Miami Heat\.\*\* Boston impuso/);
    expect(paragraphs[1]).not.toContain("\n");
  });

  it("handles markdown-fenced JSON cleanly for Panorama", () => {
    const raw = [
      "```json",
      JSON.stringify({
        games: [
          {
            eventId: "401810001",
            text: "**LA Clippers 118-120 Indiana Pacers.** Un cierre frenético decidió el triunfo local con 26 puntos de Pascal Siakam.",
          },
        ],
      }),
      "```",
    ].join("\n");

    const parsed = parseStructuredPanoramaResponse(raw, sampleGames);
    expect(parsed.usedJson).toBe(true);
    expect(parsed.matchedCount).toBe(1);
    expect(parsed.body).toContain("Pascal Siakam");
  });

  it("falls back transparently to legacy ===PANORAMA=== text if JSON is absent", () => {
    const legacy = [
      "===PANORAMA===",
      "**LA Clippers 118-120 Indiana Pacers.** Indiana remontó con un 40-21 final gracias a Pascal Siakam.",
      "",
      "**Boston Celtics 114-102 Miami Heat.** Boston castigó desde el perímetro con 19 triples.",
    ].join("\n");

    const parsed = parseStructuredPanoramaResponse(legacy, sampleGames);
    expect(parsed.usedJson).toBe(false);
    expect(parsed.matchedCount).toBe(2);
    expect(parsed.body).not.toContain("===PANORAMA===");
    expect(parsed.body).toContain("Indiana remontó");
    expect(parsed.body).toContain("Boston castigó");
  });

  it("parses structured Focus JSON paragraphs array into 3 clean paragraphs", () => {
    const raw = JSON.stringify({
      paragraphs: [
        "Primer párrafo de guion táctico y parciales por cuarto con cifras exactas de eficiencia y ritmo.",
        "Segundo párrafo sobre los Four Factors, puntos en pintura (56-40) y control de pérdidas (8 frente a 15).",
        "Tercer párrafo con el duelo de estrellas y el desenlace clutch en los últimos cinco minutos de partido.",
      ],
    });

    const parsed = parseStructuredFocusResponse(raw);
    expect(parsed.usedJson).toBe(true);
    expect(parsed.body.split("\n\n")).toHaveLength(3);
  });

  it("falls back transparently to legacy ===FOCO=== text for Focus expansion", () => {
    const legacy = [
      "===FOCO===",
      "Primer párrafo de contexto del encuentro y parciales iniciales del choque.",
      "",
      "Segundo párrafo con el desglose colectivo y la batalla del rebote ofensivo.",
      "",
      "Tercer párrafo con los protagonistas individuales y el cierre decisivo.",
    ].join("\n");

    const parsed = parseStructuredFocusResponse(legacy);
    expect(parsed.usedJson).toBe(false);
    expect(parsed.body).not.toContain("===FOCO===");
    expect(parsed.body.split("\n\n")).toHaveLength(3);
  });
});

describe("sanitizeSpelledOutBasketballNumbersEs / sanitizeEditorialSpanishGrammar", () => {
  it("converts the exact user-reported chronicle excerpt to numeric digits while keeping quarter ordinals in letters", () => {
    const input =
      "El primer cuarto concluyó con ventaja visitante de veinticuatro a veintitrés antes de que Oklahoma City estableciera un parcial favorable de catorce a tres entre el minuto siete y el cuatro. Al descanso, el marcador reflejaba cincuenta y seis a cincuenta y cuatro para los locales tras una acción de tres puntos de Shai Gilgeous-Alexander";
    const expected =
      "El primer cuarto concluyó con ventaja visitante de 24-23 antes de que Oklahoma City estableciera un parcial favorable de 14-3 entre el minuto 7 y el 4. Al descanso, el marcador reflejaba 56-54 para los locales tras una acción de 3 puntos de Shai Gilgeous-Alexander";

    expect(sanitizeSpelledOutBasketballNumbersEs(input)).toBe(expected);
    expect(sanitizeEditorialSpanishGrammar(input)).toBe(expected);
  });

  it("preserves quarter ordinals, half labels, second unit, indefinite articles, and idiomatic uno a uno", () => {
    const prose =
      "En el primer cuarto, segundo cuarto, tercer cuarto y cuarto cuarto brilló la segunda unidad en la primera mitad y segunda mitad con una defensa uno a uno y una acción decisiva.";
    expect(sanitizeSpelledOutBasketballNumbersEs(prose)).toBe(prose);
  });

  it("converts high scores, runs, ranges, shooting splits, stat quantities, margins, and percentages", () => {
    expect(
      sanitizeSpelledOutBasketballNumbersEs(
        "Triunfo por ciento veinte a ciento dieciocho tras un parcial de ocho a cero del minuto diez al seis."
      )
    ).toBe("Triunfo por 120-118 tras un parcial de 8-0 del minuto 10 al 6.");

    expect(
      sanitizeSpelledOutBasketballNumbersEs(
        "Firmó veintiún puntos, treinta y un rebotes defensivos y siete pérdidas con cinco de ocho en triples y cincuenta por ciento de acierto."
      )
    ).toBe(
      "Firmó 21 puntos, 31 rebotes defensivos y 7 pérdidas con 5 de 8 en triples y 50% de acierto."
    );

    expect(
      sanitizeSpelledOutBasketballNumbersEs(
        "Resistió de dos a tres minutos con una máxima de catorce y diez abajo en los últimos cinco minutos."
      )
    ).toBe("Resistió de 2 a 3 minutos con una máxima de 14 y 10 abajo en los últimos 5 minutos.");
  });
});

describe("Chronological turning-point coherence (early runs in tight games)", () => {
  it("repairs the exact OKC-Miami sentence that fused a 1Q run with a closing-stretch triple as 'el quiebre definitivo'", () => {
    const input =
      "El quiebre definitivo llegó tras una racha local de 14-3 en el primer cuarto y un triple clave de Jared McCain que rompió el equilibrio en los compases finales.";
    const expected =
      "Aunque hubo una racha local de 14-3 en el primer cuarto, el quiebre definitivo llegó con un triple clave de Jared McCain que rompió el equilibrio en los compases finales.";

    expect(sanitizeChronologicalTurningPointContradictionsEs(input)).toBe(expected);
    expect(sanitizeEditorialSpanishGrammar(input)).toBe(expected);
  });

  it("downgrades standalone 'quiebre definitivo en el primer cuarto' when the paragraph describes a tight clutch finish, while sparing true blowouts", () => {
    const tightPara =
      "El quiebre definitivo se produjo en el primer cuarto con un 14-3 local. Sin embargo, el choque acumuló 9 cambios de líder hasta el tramo final.";
    expect(sanitizeChronologicalTurningPointContradictionsEs(tightPara)).toBe(
      "El primer estirón se produjo en el primer cuarto con un 14-3 local. Sin embargo, el choque acumuló 9 cambios de líder hasta el tramo final."
    );

    const blowoutPara =
      "El quiebre definitivo llegó en el tercer cuarto con un parcial de 22-4 que elevó la renta a +28.";
    expect(sanitizeChronologicalTurningPointContradictionsEs(blowoutPara)).toBe(blowoutPara);
  });

  it("marks an early 14-3 Q1 run as non-decisive in PBP highlights when the game later returns to a clutch finish", async () => {
    const pbpHelpers = createScoutingPlayByPlay(
      {
        cachedFetchJson: async () => ({
          game: {
            actions: [
              // 1Q: OKC 14-3 run from 3-0 to 6-14
              { period: 1, clock: "PT08M00.00S", teamTricode: "MIA", actionType: "3pt", shotResult: "Made", scoreAway: 3, scoreHome: 0, playerNameI: "T. Herro", description: "Herro 3PT" },
              { period: 1, clock: "PT07M10.00S", teamTricode: "OKC", actionType: "3pt", shotResult: "Made", scoreAway: 3, scoreHome: 3, playerNameI: "S. Gilgeous-Alexander", description: "SGA 3PT" },
              { period: 1, clock: "PT06M20.00S", teamTricode: "OKC", actionType: "3pt", shotResult: "Made", scoreAway: 3, scoreHome: 6, playerNameI: "J. Williams", description: "Williams 3PT" },
              { period: 1, clock: "PT05M40.00S", teamTricode: "OKC", actionType: "3pt", shotResult: "Made", scoreAway: 3, scoreHome: 9, playerNameI: "C. Holmgren", description: "Holmgren 3PT" },
              { period: 1, clock: "PT05M00.00S", teamTricode: "MIA", actionType: "3pt", shotResult: "Made", scoreAway: 6, scoreHome: 9, playerNameI: "B. Adebayo", description: "Adebayo 3PT" },
              { period: 1, clock: "PT04M30.00S", teamTricode: "OKC", actionType: "3pt", shotResult: "Made", scoreAway: 6, scoreHome: 12, playerNameI: "L. Dort", description: "Dort 3PT" },
              { period: 1, clock: "PT04M05.00S", teamTricode: "OKC", actionType: "2pt", shotResult: "Made", scoreAway: 6, scoreHome: 14, playerNameI: "S. Gilgeous-Alexander", description: "SGA 2PT" },
              // Miami answers steadily so Q4 is tied and decided in the clutch
              { period: 2, clock: "PT08M00.00S", teamTricode: "MIA", actionType: "3pt", shotResult: "Made", scoreAway: 9, scoreHome: 14, playerNameI: "T. Herro", description: "Herro 3PT" },
              { period: 2, clock: "PT06M00.00S", teamTricode: "MIA", actionType: "3pt", shotResult: "Made", scoreAway: 12, scoreHome: 14, playerNameI: "B. Adebayo", description: "Adebayo 3PT" },
              { period: 3, clock: "PT07M00.00S", teamTricode: "OKC", actionType: "2pt", shotResult: "Made", scoreAway: 12, scoreHome: 16, playerNameI: "S. Gilgeous-Alexander", description: "SGA 2PT" },
              { period: 3, clock: "PT04M00.00S", teamTricode: "MIA", actionType: "2pt", shotResult: "Made", scoreAway: 14, scoreHome: 16, playerNameI: "T. Herro", description: "Herro 2PT" },
              { period: 4, clock: "PT02M10.00S", teamTricode: "MIA", actionType: "2pt", shotResult: "Made", scoreAway: 16, scoreHome: 16, playerNameI: "T. Herro", description: "Herro 2PT" },
              { period: 4, clock: "PT00M38.00S", teamTricode: "OKC", actionType: "3pt", shotResult: "Made", scoreAway: 16, scoreHome: 19, playerNameI: "J. McCain", description: "McCain 3PT" },
            ],
          },
        }),
      },
      async () => ""
    );

    const pbp = await pbpHelpers.fetchPlayByPlayHighlights(
      "0022600999",
      "MIA",
      "OKC",
      "OKC",
      "2026-27",
      false,
      "2026-12-31"
    );

    expect(pbp.keyRun).not.toBeNull();
    expect(pbp.keyRun?.isEarlyRun).toBe(true);
    expect(pbp.keyRun?.wasErasedOrTightLater).toBe(true);
    expect(pbp.keyRun?.isDecisiveRun).toBe(false);
    expect(pbp.formattedDossierBlock).toContain("NO FUE QUIEBRE DEFINITIVO");
    expect(pbp.breakpoint?.playerScoreName).toBe("J. McCain");
    expect(pbp.breakpoint?.periodLabel).toBe("4Q");
  });
});
