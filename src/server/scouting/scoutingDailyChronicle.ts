// @ts-nocheck
import { STATIC_SCHEDULE_2027, addDaysIso, getEasternTodayIso } from "../../utils/staticSchedule.ts";
import { getLeagueHeroicShots } from "../nbaAdvancedStatsService.ts";
import { getPlayerPriorCareerBaseline } from "../nbaCareerHistoryService.ts";
import { translateHeroicShotActionCompactEs } from "../../utils/heroicPlayEs.ts";
import {
  formatChronicleDynamicSections,
  formatChronicleMatchupLabel,
  selectChronicleFocusMatchups,
} from "../../utils/chronicleHeadingsFormatter.ts";
import { buildEditorialDirectivesPromptBlock, loadEditorialConfig } from "../editorialConfigService.ts";
import {
  NBA_LIVE_HEADERS,
  NBA_TEAM_ARENAS,
  buildDefendingChampionDossierLine,
  formatMadridDateTimeEs,
  getCurrentNbaSeasonLabel,
  isSeason2026OrLater,
  isSpanishPlayerCheck,
  normalizePlain,
  parseIsoMinutes,
  round1,
  sanitizeJersey,
} from "./scoutingConstants.ts";
import { classifyAbsenceOrDnp, translateMedicalDetailEs } from "./scoutingMedicalEs.ts";
import {
  readSharedPersistedNarrative,
  reportInflight,
  reportMemoryCache,
  writeSharedPersistedNarrative,
} from "./scoutingNarrativeCache.ts";
import {
  assessFocusChapterDepth,
  cleanSectionText,
  computeSlateTacticalRadar,
  formatOfficialPositionEs,
  hydrateTacticalRadarBenchmarks,
  parseClavesList,
  parseDelimitedSections,
  parseDynamicChapters,
  parseNightQuotes,
  parseStructuredFocusResponse,
  parseStructuredPanoramaResponse,
  parseTacticalKeys,
  reconcileVerifiedFoulOutTimings,
  sanitizeEditorialSpanishGrammar,
  sanitizeUnverifiedCoachClaims,
  stripInlineWrapper,
} from "./scoutingTextAndSanitizers.ts";
import { generateWithGeminiCascade, getGeminiClient, isQuotaExhaustedError, isTransientOverloadError } from "./geminiCascade.ts";
import {
  buildRichDeterministicPizarrasSection,
  computeSlateTacticalCollective,
  hydrateChalkboardLeaderBenchmarks,
  parseEspnSummaryScoringBreakdown,
} from "./scoutingTacticalCollective.ts";

export function createScoutingDailyChronicle(
  deps: any,
  helpers: {
    fetchLeagueScheduleGames: (forceRefresh?: boolean) => Promise<any[]>;
    fetchLivePressContext: (dateIso: string, forceRefresh?: boolean) => Promise<any>;
    fetchPlayByPlayHighlights: (...args: any[]) => Promise<any>;
    fetchSlateEspnFullRecaps: (gd: any, pressCtx: any, forceRefresh?: boolean) => Promise<any>;
    fetchNbaOfficialBlueprintAndMatchups: (gameId: string, seasonLabel: string, dateIso: string, awayAbbr: string, homeAbbr: string, forceRefresh?: boolean) => Promise<any>;
    fetchLiveTeamHeadCoaches?: (teamAbbrs: string[], gameDateIso?: string, forceRefresh?: boolean) => Promise<Map<string, string>>;
    fetchEspnInjuriesByName?: (forceRefresh?: boolean) => Promise<Map<string, { status?: string; detail?: string }>>;
  }
) {
  const {
    fetchLeagueScheduleGames,
    fetchLivePressContext,
    fetchPlayByPlayHighlights,
    fetchSlateEspnFullRecaps,
    fetchNbaOfficialBlueprintAndMatchups,
    fetchLiveTeamHeadCoaches,
    fetchEspnInjuriesByName,
  } = helpers;

  function buildDeterministicDailyChronicle(gd, spanishNightNotes, matchEnrichments = new Map(), tripleDoublesNight = [], dailyHeroicClinchers = [], careerHighsNight = [], chronicleVersion: "v1_classic" | "v2_tactical" = "v1_classic", tacticalCollectiveData: any = null, leagueTeams: any[] = []) {
    const mvp = gd.mvpOfTheNight;
    const stmt = gd.statementTeamWin;
    const topExp = gd.topExplosion;
    const ptsDiff = gd.pulse.avgTotalPoints - gd.pulse.leagueAvgTotalPoints;
    const brokenList = gd.streakShifts.filter((s) => s.status === "broken");
    const extendedList = gd.streakShifts.filter((s) => s.status === "extended");

    const formatGameScoreline = (m) => {
      const winner = m.away.isWinner ? m.away : m.home;
      const loser = m.away.isWinner ? m.home : m.away;
      return `**${winner.name}** ${winner.score}-${loser.score} ante **${loser.name}**`;
    };

    const sortedByDrama = [...(gd.matchups || [])].sort((a, b) => a.margin - b.margin || b.totalPoints - a.totalPoints);
    const headlineGame = sortedByDrama[0];
    const hWin = headlineGame ? (headlineGame.away.isWinner ? headlineGame.away : headlineGame.home) : null;
    const hLose = headlineGame ? (headlineGame.away.isWinner ? headlineGame.home : headlineGame.away) : null;
    const leadClincher = dailyHeroicClinchers.length > 0 ? dailyHeroicClinchers[0] : null;
    const headline = leadClincher
      ? `${leadClincher.playerName} firma un ${leadClincher.shotType === "buzzer_beater" ? "Buzzer Beater sobre la bocina" : "Game Winner decisivo"} en una jornada de ${gd.pulse.gamesCount} partidos`
      : mvp
      ? `${mvp.playerName} lidera con ${mvp.points} puntos una jornada de ${gd.pulse.gamesCount} partidos (${gd.pulse.avgTotalPoints.toFixed(1)} pts de media)`
      : stmt
      ? `${stmt.teamName} marca el techo colectivo (${stmt.scoreDisplay}) en una jornada de ${gd.pulse.gamesCount} encuentros`
      : headlineGame && hWin && hLose
      ? `${hWin.shortName} resuelve el pulso de la noche (${hWin.score}-${hLose.score}) en ${gd.pulse.gamesCount} duelos`
      : `Radiografía táctica y scouting completo de los ${gd.pulse.gamesCount} partidos de la jornada NBA`;

    const roadLabel = gd.pulse.roadWinsCount === 1 ? "victoria visitante" : "victorias visitantes";
    const closeLabel = gd.pulse.closeGamesCount === 1 ? "final apretado" : "finales apretados";
    const blowLabel = gd.pulse.blowoutsCount === 1 ? "triunfo" : "triunfos";
    const clincherLeadTail = dailyHeroicClinchers.length > 0
      ? ` El clímax de la fecha llevó la firma de ${dailyHeroicClinchers.slice(0, 2).map((hc) => `**${hc.playerName}** (${hc.teamAbbr}), autor de un ${hc.shotType === "buzzer_beater" ? "Buzzer Beater sobre la bocina (BB)" : `Game Winner faltando ${hc.clock} (GW)`} ante **${hc.opponentAbbr}**`).join(" y ")}.`
      : "";
    const lead = `La cartelera del ${gd.selectedDate} reunió ${gd.pulse.gamesCount} partidos con un promedio de ${gd.pulse.avgTotalPoints.toFixed(1)} puntos combinados (${ptsDiff >= 0 ? `+${ptsDiff.toFixed(1)}` : ptsDiff.toFixed(1)} frente a los ${gd.pulse.leagueAvgTotalPoints.toFixed(1)} de media NBA) y un ritmo de ${gd.pulse.avgPace.toFixed(1)} posesiones. **${gd.pulse.roadWinsCount} ${roadLabel}, ${gd.pulse.closeGamesCount} ${closeLabel} (≤5 pts) y ${gd.pulse.blowoutsCount} ${blowLabel} por ≥15 tantos** retrataron una noche de marcados contrastes entre exhibiciones individuales y cerrojos defensivos.${clincherLeadTail}`;

    const dynamicSections = [];

    const clinchersByEventId = new Map();
    for (const hc of dailyHeroicClinchers || []) {
      const eid = String(hc?.eventId || hc?.gameId || "");
      if (!eid) continue;
      const list = clinchersByEventId.get(eid) || [];
      list.push(hc);
      clinchersByEventId.set(eid, list);
    }
    const formatClincherSentence = (hc) => {
      if (!hc) return "";
      const tagText = hc.shotType === "buzzer_beater"
        ? `un **Buzzer Beater sobre la bocina** (0.0s, reloj ${hc.clock}) en el ${hc.periodLabel}`
        : `un **Game Winner decisivo** a falta de ${hc.clock} del ${hc.periodLabel}`;
      return `El desenlace llevó la firma de **${hc.playerName}** (${hc.teamAbbr}), quien anotó ${tagText} mediante ${hc.actionEs} para sellar el ${hc.scoreDisplay}.`;
    };

    // Capítulo 1 y 2: Foco principal y Segundo foco ordenados con el nivel de los equipos como criterio #1
    const fallbackHeroicIds = new Set(Array.from(clinchersByEventId.keys()));
    const fallbackOtIds = new Set(
      (gd.matchups || [])
        .filter((m) => {
          const ob = matchEnrichments.get(m.eventId)?.officialBreakdown;
          const pCount = Math.max(ob?.away?.periods?.length || 0, ob?.home?.periods?.length || 0);
          return pCount > 4;
        })
        .map((m) => m.eventId)
    );
    const fallbackFocusPick = selectChronicleFocusMatchups(gd.matchups || [], {
      heroicEventIds: fallbackHeroicIds,
      overtimeEventIds: fallbackOtIds,
      mvpTeamAbbr: mvp?.teamAbbr || "",
      statementTeamAbbr: stmt?.teamAbbr || "",
    });
    const focusMatch = fallbackFocusPick.focus1 || sortedByDrama[0];
    if (focusMatch) {
      const enr = matchEnrichments.get(focusMatch.eventId);
      const winner = focusMatch.away.isWinner ? focusMatch.away : focusMatch.home;
      const loser = focusMatch.away.isWinner ? focusMatch.home : focusMatch.away;
      const wLog = enr?.winnerLog;
      const lLog = enr?.loserLog;
      const wTop = winner.topPlayer;
      const lTop = loser.topPlayer;
      const pbp = enr?.pbp;
      const focusClinchers = clinchersByEventId.get(focusMatch.eventId) || [];

      const p1Parts = [
        `El foco principal de la noche se detuvo en el duelo entre **${winner.name}** y **${loser.name}**, cerrado por ${winner.score}-${loser.score} a favor de **${winner.shortName}** tras imponer un ritmo de ${focusMatch.pace.toFixed(1)} posesiones.`
      ];
      if (focusClinchers.length > 0) {
        p1Parts.push(formatClincherSentence(focusClinchers[0]));
      }
      if (wLog && lLog) {
        p1Parts.push(
          `La diferencia estuvo en la claridad con la que **${winner.shortName}** seleccionó sus lanzamientos hasta firmar un ${wLog.efgPct.toFixed(1)}% de acierto efectivo, frente al ${lLog.efgPct.toFixed(1)}% de su rival. A esa ventaja en eficacia se sumó **una gestión mucho más limpia del balón (${wLog.tov} pérdidas por ${lLog.tov} del oponente)** y un pulso en el rebote favorable por ${wLog.reb} a ${lLog.reb} que multiplicó las segundas opciones.`
        );
      }
      if (pbp?.keyRun?.summary) {
        const isEarlyOrTightRun =
          pbp.keyRun.isDecisiveRun === false ||
          pbp.keyRun.wasErasedOrTightLater === true ||
          (typeof pbp.keyRun.endPeriod === "number" && pbp.keyRun.endPeriod <= 2) ||
          focusMatch.margin <= 6 ||
          Boolean(pbp?.clutchExecution?.isClutchGame);
        if (isEarlyOrTightRun) {
          p1Parts.push(
            `Aunque durante el choque se registró un ${pbp.keyRun.summary}, el encuentro se mantuvo abierto y exigió sostener el pulso hasta el tramo final.`
          );
        } else {
          p1Parts.push(
            `El punto de inflexión llegó con el ${pbp.keyRun.summary}, tramo que terminó por inclinar el guion del encuentro.`
          );
        }
      }

      const p2Parts = [];
      if (wTop) {
        p2Parts.push(
          `Sobre la pista, **${wTop.playerName}** marcó el pulso para **${winner.shortName}** con ${wTop.points} puntos y ${wTop.assists} asistencias, acertando ${wTop.fgm} de sus ${wTop.fga} tiros de campo y elevando su producción claramente por encima de su media habitual (${wTop.ptsBaselineAvg.toFixed(1)} tantos).`
        );
      }
      if (lTop) {
        p2Parts.push(
          `En el bando de **${loser.shortName}**, **${lTop.playerName}** sostuvo las opciones visitantes con ${lTop.points} puntos y ${lTop.rebounds} rebotes${pbp?.clutchExecution?.summaryNarrative ? `, pero ${pbp.clutchExecution.summaryNarrative.charAt(0).toLowerCase()}${pbp.clutchExecution.summaryNarrative.slice(1)}.` : ", insuficiente ante **la mayor solidez colectiva y control de posesiones del vencedor**."}`
        );
      }

      dynamicSections.push({
        kicker: "Foco Principal",
        title: `${formatChronicleMatchupLabel(focusMatch)} — ${winner.shortName} impone su guion`,
        body: `${p1Parts.join(" ")}\n\n${p2Parts.join(" ") || (focusMatch.keyTakeawaysSimple || []).join(" ")}`,
      });
    }

    // Capítulo 2: Segundo Foco (siguiente duelo de mayor entidad competitiva de la jornada)
    const stmtMatch = fallbackFocusPick.focus2 || sortedByDrama.find((m) => m.eventId !== focusMatch?.eventId) || null;
    if (stmtMatch) {
      const enr = matchEnrichments.get(stmtMatch.eventId);
      const winner = stmtMatch.away.isWinner ? stmtMatch.away : stmtMatch.home;
      const loser = stmtMatch.away.isWinner ? stmtMatch.home : stmtMatch.away;
      const wLog = enr?.winnerLog;
      const lLog = enr?.loserLog;
      const lSeasonAvg = enr?.loserAvgPtsFor || 0;
      const lVsAvg = lSeasonAvg > 0 ? loser.score - lSeasonAvg : 0;
      const stmtClinchers = clinchersByEventId.get(stmtMatch.eventId) || [];

      const c2p1Base = wLog && lLog
        ? `Más allá de los marcadores ajustados, la exhibición de solidez atrás llevó la firma de **${winner.name}**, que doblegó a **${loser.name}** por ${winner.score}-${loser.score}. La defensa de **${winner.shortName}** dejó a su adversario en ${loser.score} puntos${lSeasonAvg > 0 ? ` (${lVsAvg < 0 ? `${Math.abs(lVsAvg).toFixed(1)} por debajo` : `${lVsAvg.toFixed(1)} por encima`} de su promedio de ${lSeasonAvg.toFixed(1)})` : ""}, **ahogando sus líneas de tiro hasta un discreto ${lLog.fgPct.toFixed(1)}% de campo** gracias a un despliegue de ${wLog.stl + wLog.blk} acciones defensivas entre robos y tapones.`
        : `En el plano colectivo, **${winner.name}** abrió brecha frente a **${loser.name}** (${winner.score}-${loser.score}) apoyado en un diferencial neto de +${winner.netRtg.toFixed(1)} y **una notable disciplina en ambos tableros**.`;
      const c2p1 = stmtClinchers.length > 0 ? `${c2p1Base} ${formatClincherSentence(stmtClinchers[0])}` : c2p1Base;

      const closeMatches = gd.matchups.filter((m) => m.margin <= 6);
      const avgWinTov = round1(gd.matchups.reduce((acc, m) => acc + (m.away.isWinner ? m.away.tov : m.home.tov), 0) / Math.max(1, gd.matchups.length)).toFixed(1);
      const avgLoseTov = round1(gd.matchups.reduce((acc, m) => acc + (m.away.isWinner ? m.home.tov : m.away.tov), 0) / Math.max(1, gd.matchups.length)).toFixed(1);
      const c2p2 = closeMatches.length > 0
        ? `Esa misma exigencia se trasladó a los ${closeMatches.length} encuentros resueltos por seis o menos puntos (${closeMatches.slice(0, 3).map(formatGameScoreline).join(", ")}). En el cómputo global de la noche, los conjuntos ganadores promediaron ${avgWinTov} pérdidas frente a las ${avgLoseTov} de sus rivales, **confirmando que proteger cada posesión pesó tanto como el acierto exterior**.`
        : `En el balance general de la cartelera, los ${gd.pulse.blowoutsCount} triunfos resueltos por quince o más puntos mostraron hasta qué punto la consistencia defensiva y la fluidez en el pase separaron a los vencedores cuando el ritmo medio rondó las ${gd.pulse.avgPace.toFixed(1)} posesiones.`;

      dynamicSections.push({
        kicker: "Segundo Foco",
        title: `${formatChronicleMatchupLabel(stmtMatch)} — El cerrojo de ${winner.shortName} y el valor de cuidar el balón`,
        body: `${c2p1}\n\n${c2p2}`,
      });
    }

    // Capítulo 3: Reseña obligatoria del resto de la cartelera (mini-crónica cálida y detallada de 4-5 frases por partido)
    const coveredEventIds = new Set([focusMatch?.eventId, stmtMatch?.eventId].filter(Boolean));
    const remainingMatchups = (gd.matchups || []).filter((m) => !coveredEventIds.has(m.eventId));
    if (remainingMatchups.length > 0) {
      const remParagraphs = remainingMatchups.map((m, idx) =>
        buildRichFallbackPanoramaParagraph(
          m,
          matchEnrichments.get(m.eventId),
          clinchersByEventId.get(m.eventId) || [],
          idx
        )
      );
      dynamicSections.push({
        kicker: "Panorama de la Cartelera",
        title: "Resumen del resto de la cartelera",
        body: remParagraphs.join("\n\n"),
      });
    }

    const pizarrasSection = tacticalCollectiveData
      ? buildRichDeterministicPizarrasSection(gd, tacticalCollectiveData)
      : (() => {
          const pizarrasSortedByEff = [...(gd.matchups || [])]
            .map((m) => {
              const winner = m.away.isWinner ? m.away : m.home;
              const loser = m.away.isWinner ? m.home : m.away;
              return { m, winner, loser, enr: matchEnrichments.get(m.eventId) };
            })
            .sort((a, b) => b.winner.efgPct - a.winner.efgPct);

          const pizarra1 = pizarrasSortedByEff[0];
          const pizarra2 = pizarrasSortedByEff[1];
          const pizarrasParagraphs = [];
          if (pizarra1) {
            const { winner, loser, enr } = pizarra1;
            const wLog = enr?.winnerLog;
            const lLog = enr?.loserLog;
            if (wLog && lLog) {
              pizarrasParagraphs.push(
                `Desde la pizarra colectiva, la propuesta ofensiva más afilada perteneció a **${winner.name}** en su victoria por ${winner.score}-${loser.score} ante **${loser.name}**. Con una circulación que generó ${wLog.ast} asistencias sobre ${wLog.fgm} canastas, el ataque de **${winner.shortName}** escaló hasta ${wLog.offRtg.toFixed(1)} puntos por cada cien posesiones y castigó desde el perímetro con ${wLog.fg3m} triples anotados, obligando a la defensa rival a conceder espacios interiores.`
              );
            } else {
              pizarrasParagraphs.push(
                `En el plano táctico, **${winner.name}** marcó la pauta ante **${loser.name}** (${winner.score}-${loser.score}) al combinar un ${winner.efgPct.toFixed(1)}% de tiro efectivo con ${winner.ast} asistencias, **desarmando las ayudas rivales mediante una circulación constante**.`
              );
            }
          }
          if (pizarra2) {
            const { winner, loser, enr } = pizarra2;
            const wLog = enr?.winnerLog;
            const lLog = enr?.loserLog;
            if (wLog && lLog) {
              pizarrasParagraphs.push(
                `En paralelo, **${winner.name}** edificó su triunfo frente a **${loser.name}** (${winner.score}-${loser.score}) desde el equilibrio entre el rebote ofensivo (${wLog.oreb} capturas) y la actividad defensiva. Al provocar ${lLog.tov} pérdidas y dejar al oponente en un ${lLog.offRtg.toFixed(1)} de rating ofensivo, **${winner.shortName}** demostró que controlar el ritmo (${gd.pulse.avgPace.toFixed(1)} posesiones de media en la jornada) sigue siendo la vía más fiable para gobernar el marcador.`
              );
            }
          }
          return (
            pizarrasParagraphs.join("\n\n") ||
            `El análisis colectivo registró un ritmo medio de ${gd.pulse.avgPace.toFixed(1)} posesiones por 48 minutos.`
          );
        })();

    const hitosParagraphs = [];
    if (mvp) {
      const mvpNarrative = `La actuación individual más influyente de la noche llevó el nombre de **${mvp.playerName}**, clave para **${mvp.teamAbbr}** ante **${mvp.opponentAbbr}** (${mvp.result}) con ${mvp.points} puntos y ${mvp.assists} asistencias. Lejos de depender del volumen, firmó un sobresaliente ${mvp.fgm}/${mvp.fga} en tiros de campo que disparó su aportación muy por encima de su media de ${mvp.ptsBaselineAvg.toFixed(1)} tantos.`;
      const tdSnippet = tripleDoublesNight.length > 0
        ? ` La jornada también dejó huella en la estadística global gracias al pulso completo de los triples-dobles firmados en la cartelera (${tripleDoublesNight.slice(0, 2).map((line) => line.split(":")[0]).join(" y ")}).`
        : "";
      hitosParagraphs.push(`${mvpNarrative}${tdSnippet}`);
    } else if (tripleDoublesNight.length > 0) {
      hitosParagraphs.push(
        `El protagonismo individual quedó marcado por la polivalencia de quienes gobernaron todos los apartados del juego, con mención especial para ${tripleDoublesNight.slice(0, 2).map((line) => `**${line.split(" (")[0]}**`).join(" y ")}, capaces de producir triples-dobles de alto impacto colectivo.`
      );
    }

    const secondaryStoryParts = [];
    if (topExp && (!mvp || topExp.playerId !== mvp.playerId)) {
      secondaryStoryParts.push(
        `Entre los estallidos anotadores destacó **${topExp.playerName}** (${topExp.teamAbbr}), quien alcanzó los ${topExp.points} puntos frente a **${topExp.opponentAbbr}** —${topExp.ptsDelta.toFixed(1)} tantos por encima de su promedio habitual— apoyado en ${topExp.fg3m} triples convertidos.`
      );
    }
    if (gd.slumps.length > 0) {
      const sl = gd.slumps[0];
      secondaryStoryParts.push(
        `En la cara opuesta, **${sl.playerName}** vivió una noche espesa con **${sl.teamAbbr}**, limitado a ${sl.points} puntos tras acertar apenas ${sl.fgm} de ${sl.fga} intentos en ataque.`
      );
    }
    if (secondaryStoryParts.length > 0) {
      hitosParagraphs.push(secondaryStoryParts.join(" "));
    }

    const streakAndRoleParts = [];
    if (gd.roleShifts.length > 0) {
      const r0 = gd.roleShifts[0];
      streakAndRoleParts.push(
        `Desde el banquillo o en rotaciones ampliadas, **${r0.playerName}** aprovechó sus ${r0.minutes.toFixed(0)} minutos con **${r0.teamAbbr}** para aportar ${r0.points} puntos y ${r0.rebounds} rebotes.`
      );
    }
    if (extendedList.length > 0) {
      const ex = extendedList[0];
      streakAndRoleParts.push(
        `En el capítulo de regularidad, **${ex.playerName}** alargó hasta ${ex.streakCount} partidos consecutivos su serie en ${ex.thresholdLabel}.`
      );
    }
    if (brokenList.length > 0) {
      const br = brokenList[0];
      streakAndRoleParts.push(
        `Por el contrario, se detuvo la racha de ${br.streakCount} encuentros seguidos de **${br.playerName}** en ${br.thresholdLabel}.`
      );
    }
    if (streakAndRoleParts.length > 0) {
      hitosParagraphs.push(streakAndRoleParts.join(" "));
    }
    if (dailyHeroicClinchers.length > 0) {
      hitosParagraphs.push(
        `En el capítulo de desenlaces límite, ${dailyHeroicClinchers.map((hc) => `**${hc.playerName}** (${hc.teamAbbr}) decidió el choque frente a **${hc.opponentAbbr}** (${hc.scoreDisplay}) con un ${hc.shotType === "buzzer_beater" ? "Buzzer Beater sobre la bocina (BB · 0.0s)" : `Game Winner (GW) a falta de ${hc.clock} del ${hc.periodLabel}`} mediante ${hc.actionEs}`).join("; ")}.`
      );
    }
    if (careerHighsNight.length > 0) {
      hitosParagraphs.push(
        `La jornada también inscribió nuevos máximos personales de carrera (Career Highs verificados): ${careerHighsNight.slice(0, 4).join("; ")}.`
      );
    }

    const hitosSection = hitosParagraphs.filter(Boolean).join("\n\n");

    const espanolesSection =
      spanishNightNotes.length > 0
        ? `Acta de jugadores españoles: ${spanishNightNotes.join("; ")}.`
        : "Ningún jugador español sumó minutos en pista durante los encuentros disputados en esta fecha del calendario NBA.";

    const clavesList = (gd.matchups || []).slice(0, 4).map((m, idx) => {
      const winner = m.away.isWinner ? m.away : m.home;
      const loser = m.away.isWinner ? m.home : m.away;
      const enr = matchEnrichments.get(m.eventId);
      const wLog = enr?.winnerLog;
      const lLog = enr?.loserLog;
      const topP = winner.topPlayer;
      const rawKey = (m.keyTakeawaysAdvanced && m.keyTakeawaysAdvanced[0]) || (m.keyTakeawaysSimple && m.keyTakeawaysSimple[0]) || "";
      const cleanKey = rawKey.replace(/\*\*/g, "").trim();
      const titles = [
        `${winner.abbr} ${winner.score}-${loser.score} ${loser.abbr}: ${topP ? topP.playerName : winner.shortName}`,
        `Pizarra de ${winner.shortName} ante ${loser.shortName}`,
        `Pulso estadístico en ${m.away.abbr} @ ${m.home.abbr}`,
        `Factor decisivo de ${winner.shortName} (+${m.margin} pts)`,
      ];
      let detail = cleanKey;
      if (wLog && lLog) {
        detail = `**${winner.name}** venció ${winner.score}-${loser.score} a **${loser.name}** con ${wLog.efgPct.toFixed(1)}% eFG (${wLog.fgm}/${wLog.fga} TC, ${wLog.fg3m}/${wLog.fg3a} T3), ${wLog.tov} pérdidas frente a ${lLog.tov} del rival y ${wLog.reb}-${lLog.reb} en rebotes${topP ? `, guiado por **${topP.playerName}** (${topP.points} PTS, ${topP.rebounds} REB, ${topP.assists} AST, ${topP.tsPct.toFixed(1)}% TS)` : ""}.`;
      } else if (topP) {
        detail = `**${winner.name}** superó a **${loser.name}** (${winner.score}-${loser.score}) con **${topP.playerName}** firmando ${topP.points} PTS, ${topP.rebounds} REB y ${topP.assists} AST (${topP.fgm}/${topP.fga} TC).`;
      }
      return {
        title: titles[idx] || `${winner.abbr} ${winner.score}-${loser.score} ${loser.abbr}`,
        detail,
      };
    });

    const slateRadarFallback = chronicleVersion === "v2_tactical" ? computeSlateTacticalRadar(gd, matchEnrichments, leagueTeams) : null;
    return {
      date: gd.selectedDate,
      seasonLabel: gd.seasonLabel,
      gamesCount: gd.pulse.gamesCount,
      generatedAt: new Date().toISOString(),
      engineMode: "empirical_fallback",
      chronicleVersion,
      groundingUsed: false,
      missingApiKey: !getGeminiClient(),
      headline: sanitizeEditorialSpanishGrammar(headline),
      lead: sanitizeEditorialSpanishGrammar(lead),
      dynamicSections: dynamicSections.map((s) => ({
        ...s,
        title: sanitizeEditorialSpanishGrammar(s.title),
        body: sanitizeEditorialSpanishGrammar(s.body),
      })),
      pizarrasSection: sanitizeEditorialSpanishGrammar(pizarrasSection),
      hitosSection: sanitizeEditorialSpanishGrammar(hitosSection || lead),
      espanolesSection: sanitizeEditorialSpanishGrammar(espanolesSection),
      clavesList: clavesList.map((c) => ({
        title: sanitizeEditorialSpanishGrammar(c.title),
        detail: sanitizeEditorialSpanishGrammar(c.detail),
      })),
      heroicClinchers: dailyHeroicClinchers,
      spanishPlayersSummary: sanitizeEditorialSpanishGrammar(
        spanishNightNotes.length > 0
          ? spanishNightNotes.join(" · ")
          : "Sin participación en pista de jugadores españoles registrada en los partidos de esta fecha."
      ),
      ...(slateRadarFallback
        ? {
            tacticalRadar: {
              keys: slateRadarFallback.keys.map((k) => ({
                title: sanitizeEditorialSpanishGrammar(k.title),
                summary: sanitizeEditorialSpanishGrammar(k.summary),
              })),
              extremes: slateRadarFallback.extremes,
              defensiveDuels: slateRadarFallback.defensiveDuels,
            },
            nightQuotes: [],
          }
        : {}),
      ...(tacticalCollectiveData?.tacticalCollective
        ? { tacticalCollective: tacticalCollectiveData.tacticalCollective }
        : {}),
      sources: [],
    };
  }
  const CHRONICLE_POST_SLATE_DELAY_MS = 60 * 60 * 1000;
  const DEFAULT_NBA_GAME_DURATION_MS = 155 * 60 * 1000;
  const POSTPONED_GAME_SAFETY_WINDOW_MS = 6 * 60 * 60 * 1000;
  const slateGameTimingCache = new Map();
  const officialScoringBreakdownCache = new Map();

  function formatPeriodLabelEs(periodNum: number): string {
    if (periodNum <= 4) return `${periodNum}Q`;
    return periodNum === 5 ? "PR" : `${periodNum - 4}PR`;
  }

  function formatQuarterFlowLine(awayAbbr: string, awayBd: any, homeAbbr: string, homeBd: any, leadChanges: number, timesTied: number): string {
    const awayPeriods = Array.isArray(awayBd?.periods) ? awayBd.periods : [];
    const homePeriods = Array.isArray(homeBd?.periods) ? homeBd.periods : [];
    const periodNums = Array.from(
      new Set([...awayPeriods.map((p: any) => p.period), ...homePeriods.map((p: any) => p.period)])
    )
      .filter((n) => Number.isFinite(n) && n > 0)
      .sort((a, b) => a - b);
    const parts: string[] = [];
    if (periodNums.length >= 4) {
      const awayMap = new Map(awayPeriods.map((p: any) => [p.period, p.score]));
      const homeMap = new Map(homePeriods.map((p: any) => [p.period, p.score]));
      const qStr = periodNums
        .map((pNum) => `${formatPeriodLabelEs(pNum)} (${awayAbbr} ${awayMap.get(pNum) ?? 0}-${homeMap.get(pNum) ?? 0} ${homeAbbr})`)
        .join(", ");
      parts.push(`Parciales al cierre de cada cuarto (siempre ${awayAbbr}-${homeAbbr}, NO confundir con desventajas máximas intracuarto): ${qStr}`);
    }
    if ((awayBd?.biggestRun || 0) > 0 || (homeBd?.biggestRun || 0) > 0) {
      parts.push(`Mayor racha: ${awayAbbr} ${awayBd?.biggestRun || 0}-0 vs ${homeAbbr} ${homeBd?.biggestRun || 0}-0`);
    }
    if (leadChanges > 0 || timesTied > 0) {
      parts.push(`Empates: ${timesTied} · Cambios de líder: ${leadChanges}`);
    }
    return parts.join(" | ");
  }

  function buildRichFallbackPanoramaParagraph(m: any, enr: any, mClinchers: any[] = [], variantIdx = 0): string {
    const winner = m.away.isWinner ? m.away : m.home;
    const loser = m.away.isWinner ? m.home : m.away;
    const wLog = enr?.winnerLog;
    const lLog = enr?.loserLog;
    const pbp = enr?.pbp;
    const ob = enr?.officialBreakdown;
    const wRot = [...(winner.rotationPlayers || [])].sort((a, b) => (b.gameScore ?? 0) - (a.gameScore ?? 0) || (b.points ?? 0) - (a.points ?? 0));
    const lRot = [...(loser.rotationPlayers || [])].sort((a, b) => (b.gameScore ?? 0) - (a.gameScore ?? 0) || (b.points ?? 0) - (a.points ?? 0));
    const wTop = winner.topPlayer || wRot[0];
    const wSecond = wRot.find((p) => p?.playerName && p.playerName !== wTop?.playerName);
    const lTop = loser.topPlayer || lRot[0];

    const wBd = ob
      ? ob.away?.abbr === winner.abbr
        ? ob.away
        : ob.home?.abbr === winner.abbr
        ? ob.home
        : m.away.isWinner
        ? ob.away
        : ob.home
      : null;
    const lBd = ob
      ? ob.away?.abbr === loser.abbr
        ? ob.away
        : ob.home?.abbr === loser.abbr
        ? ob.home
        : m.away.isWinner
        ? ob.home
        : ob.away
      : null;

    let bestQuarterClause = "";
    if (wBd?.periods?.length >= 4 && lBd?.periods?.length >= 4) {
      let bestQ = null;
      let bestDiff = -999;
      for (const wp of wBd.periods) {
        const lp = lBd.periods.find((x: any) => x.period === wp.period);
        if (!lp) continue;
        const diff = wp.score - lp.score;
        if (diff > bestDiff) {
          bestDiff = diff;
          bestQ = { period: wp.period, wScore: wp.score, lScore: lp.score, diff };
        }
      }
      if (bestQ && bestQ.diff >= 6) {
        const qName =
          bestQ.period === 1
            ? "primer cuarto"
            : bestQ.period === 2
            ? "segundo cuarto"
            : bestQ.period === 3
            ? "tercer cuarto"
            : bestQ.period === 4
            ? "último cuarto"
            : "tiempo extra";
        bestQuarterClause = `El partido cambió de temperatura en el ${qName}, donde **${winner.shortName}** firmó un parcial de ${bestQ.wScore}-${bestQ.lScore} para inclinar el guion`;
      }
    }

    const header = `**${formatChronicleMatchupLabel(m)}.**`;
    let s1 = "";
    if (m.margin <= 5) {
      s1 = `${header} En un pulso tenso hasta las últimas posesiones (${ob?.leadChanges ? `${ob.leadChanges} cambios de líder` : `ritmo de ${m.pace.toFixed(1)} posesiones`}), **${winner.name}** encontró la sangre fría necesaria para llevarse el triunfo por ${winner.score}-${loser.score} frente a **${loser.name}**.`;
    } else if (m.margin >= 18) {
      s1 = `${header} **${winner.name}** no dio respiro a **${loser.name}** y gobernó el marcador con autoridad${wBd?.biggestLead >= 18 ? ` hasta abrir una máxima renta de +${wBd.biggestLead} puntos` : ""} para cerrar un contundente ${winner.score}-${loser.score}.`;
    } else if (variantIdx % 2 === 1) {
      s1 = `${header} A ritmo de ${m.pace.toFixed(1)} posesiones, **${winner.name}** terminó imponiendo su plan sobre **${loser.name}** (${winner.score}-${loser.score}) en un choque marcado por los tirones de inercia.`;
    } else {
      s1 = `${header} **${winner.name}** sacó adelante un triunfo trabajado por ${winner.score}-${loser.score} ante **${loser.name}**, sosteniendo el pulso en los tramos donde el encuentro amenazaba con romperse.`;
    }

    const sClincher =
      mClinchers.length > 0
        ? `El golpe definitivo llevó la firma de **${mClinchers[0].playerName}** (${mClinchers[0].teamAbbr}), autor de un ${
            mClinchers[0].shotType === "buzzer_beater"
              ? `**Buzzer Beater sobre la bocina** (0.0s, reloj ${mClinchers[0].clock}) en el ${mClinchers[0].periodLabel}`
              : `**Game Winner decisivo** a falta de ${mClinchers[0].clock} del ${mClinchers[0].periodLabel}`
          } mediante ${mClinchers[0].actionEs}.`
        : "";

    const isEarlyOrTightPanoramaRun =
      pbp?.keyRun?.isDecisiveRun === false ||
      pbp?.keyRun?.wasErasedOrTightLater === true ||
      (typeof pbp?.keyRun?.endPeriod === "number" && pbp.keyRun.endPeriod <= 2) ||
      m.margin <= 6 ||
      Boolean(pbp?.clutchExecution?.isClutchGame);
    const sFlow = !sClincher
      ? pbp?.clutchExecution?.isClutchGame && pbp?.clutchExecution?.summaryNarrative
        ? `${pbp.clutchExecution.summaryNarrative}.`
        : pbp?.keyRun?.summary
        ? isEarlyOrTightPanoramaRun
          ? `${bestQuarterClause ? `${bestQuarterClause}; pese al ${pbp.keyRun.summary}, el pulso se mantuvo abierto hasta el cierre` : `Pese al ${pbp.keyRun.summary}, el rival mantuvo el duelo abierto hasta las posesiones finales`}.`
          : `${bestQuarterClause ? `${bestQuarterClause}, impulsado además por el ${pbp.keyRun.summary}` : `El punto de inflexión llegó con el ${pbp.keyRun.summary}, estirón que terminó de torcer el brazo rival`}.`
        : bestQuarterClause
        ? `${bestQuarterClause}${wBd?.biggestRun >= 9 && m.margin > 6 ? ` con una racha máxima de ${wBd.biggestRun}-0` : ""}.`
        : ""
      : "";

    let sTactic = "";
    const rebClause = wLog && lLog
      ? wLog.reb >= lLog.reb + 4
        ? `sumado a su superioridad en el rebote (${wLog.reb}-${lLog.reb})`
        : wLog.reb < lLog.reb
        ? `incluso cediendo el pulso del rebote (${wLog.reb}-${lLog.reb})`
        : `con igualdad en el rebote (${wLog.reb}-${lLog.reb})`
      : "";
    if (wBd && lBd && wLog && lLog) {
      if (wBd.paintPts >= lBd.paintPts + 12) {
        sTactic = `La ventaja se construyó desde **el castigo constante en la pintura (${wBd.paintPts}-${lBd.paintPts})**, acompañado de un ${wLog.efgPct.toFixed(1)}% de eFG y ${wLog.ast} asistencias que mantuvieron fluida la circulación.`;
      } else if (wBd.benchPts >= lBd.benchPts + 14) {
        sTactic = `El factor diferencial brotó desde **el aporte de la segunda unidad (${wBd.benchPts} puntos de banquillo frente a ${lBd.benchPts})**, respaldado por un ${wLog.efgPct.toFixed(1)}% de acierto efectivo.`;
      } else if (wLog.fg3m >= lLog.fg3m + 5) {
        sTactic = `Desde el perímetro llegó la fractura con **el acierto exterior de ${wLog.fg3m}/${wLog.fg3a} en triples** (frente a los ${lLog.fg3m}/${lLog.fg3a} rivales) que abrió el campo y elevó el eFG vencedor hasta el ${wLog.efgPct.toFixed(1)}%.`;
      } else {
        sTactic = `La balanza se inclinó por **${
          wLog.tov + 3 <= lLog.tov
            ? `el rigor en el cuidado del balón (${wLog.tov} pérdidas frente a ${lLog.tov} del rival y ${wBd.ptsOffTov} puntos tras pérdida)`
            : `la superioridad en eficacia de tiro (${wLog.efgPct.toFixed(1)}% eFG frente al ${lLog.efgPct.toFixed(1)}% rival)`
        }**, ${rebClause}.`;
      }
    } else if (wLog && lLog) {
      sTactic = `En pista pesó **${
        wLog.efgPct >= lLog.efgPct + 4
          ? `la claridad en la selección de tiro (${wLog.efgPct.toFixed(1)}% eFG por ${lLog.efgPct.toFixed(1)}% rival)`
          : `el mejor control de cada posesión (${wLog.tov} pérdidas por ${lLog.tov} del adversario)`
      }**, ${rebClause}.`;
    }

    const sPlayers = wTop
      ? `Sobre el parqué, **${wTop.playerName}** marcó el paso de **${winner.shortName}** con ${wTop.points} puntos, ${wTop.rebounds} rebotes y ${wTop.assists} asistencias (${wTop.fgm}/${wTop.fga} TC)${
          wSecond
            ? `, muy bien escoltado por **${wSecond.playerName}** (${wSecond.points} tantos y ${wSecond.rebounds} rechaces)`
            : ""
        }.`
      : "";

    const rawClutchNarrative = pbp?.clutchExecution?.summaryNarrative
      ? sClincher
        ? String(pbp.clutchExecution.summaryNarrative).replace(/\.\s*Desenlace:.*$/i, "").trim()
        : String(pbp.clutchExecution.summaryNarrative).trim()
      : "";
    const loserClosingClause = rawClutchNarrative
      ? `, aunque ${rawClutchNarrative.charAt(0).toLowerCase()}${rawClutchNarrative.slice(1)}.`
      : lLog
      ? lLog.efgPct < 48.0
        ? `, insuficiente ante una noche espesa en el tiro (${lLog.efgPct.toFixed(1)}% eFG) y ${lLog.tov} pérdidas que impidieron culminar la reacción.`
        : lLog.efgPct >= 52.0
        ? `, insuficiente pese al buen acierto colectivo (${lLog.efgPct.toFixed(1)}% eFG) ante las ${lLog.tov} pérdidas y el desenlace final.`
        : `, insuficiente con un ${lLog.efgPct.toFixed(1)}% eFG y ${lLog.tov} pérdidas en la recta final.`
      : ", sin encontrar suficiente respaldo colectivo para revertir el marcador.";

    const sLoser = lTop
      ? `En el bando de **${loser.shortName}**, **${lTop.playerName}** sostuvo la pelea con ${lTop.points} puntos${lTop.rebounds >= 6 ? `, ${lTop.rebounds} rebotes` : ""}${lTop.assists >= 4 ? ` y ${lTop.assists} asistencias` : ""}${loserClosingClause}`
      : "";

    return sanitizeEditorialSpanishGrammar([s1, sClincher, sFlow, sTactic, sPlayers, sLoser].filter(Boolean).join(" "));
  }

  function parseTeamBreakdownStats(teamObj) {
    const s = teamObj?.statistics;
    if (!s || typeof s !== "object") return null;
    const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const periods = Array.isArray(teamObj?.periods)
      ? teamObj.periods
          .map((p) => ({
            period: num(p?.period),
            score: num(p?.score),
          }))
          .filter((p) => p.period > 0)
          .sort((a, b) => a.period - b.period)
      : [];
    const cdnPlayers = Array.isArray(teamObj?.players)
      ? teamObj.players.map((cp) => {
          const minParsed = parseIsoMinutes(cp?.statistics?.minutes);
          return {
            personId: String(cp?.personId || ""),
            name: String(cp?.name || "").trim(),
            position: String(cp?.position || "").trim(),
            starter: String(cp?.starter || "") === "1",
            played: String(cp?.played || "") === "1",
            status: String(cp?.status || "ACTIVE").toUpperCase(),
            minutesDecimal: minParsed.decimal,
            minutesFormatted: minParsed.formatted,
            fouls: num(cp?.statistics?.foulsPersonal),
            notPlayingReason: String(cp?.notPlayingReason || "").trim(),
            notPlayingDescription: String(cp?.notPlayingDescription || "").trim(),
          };
        })
      : [];
    return {
      abbr: String(teamObj?.teamTricode || "").toUpperCase(),
      paintPts: num(s.pointsInThePaint),
      paintMade: num(s.pointsInThePaintMade),
      paintAtt: num(s.pointsInThePaintAttempted),
      fastBreakPts: num(s.pointsFastBreak),
      ptsOffTov: num(s.pointsFromTurnovers),
      secondChancePts: num(s.pointsSecondChance),
      benchPts: num(s.benchPoints),
      biggestLead: num(s.biggestLead),
      biggestRun: num(s.biggestScoringRun),
      leadChanges: num(s.leadChanges),
      timesTied: num(s.timesTied),
      periods,
      cdnPlayers,
    };
  }

  function buildTeamVerifiedAbsencesSummary(
    teamAbbr: string,
    teamBd: any,
    rotationPlayers: any[],
    full: any,
    playerByIdDay: Map<string, any>,
    espnInjuriesMap: Map<string, { status?: string; detail?: string }>,
    seasonLabel: string
  ): string {
    const items: Array<{ priorityRank: number; ptsAvg: number; label: string }> = [];
    const seenNames = new Set<string>();
    const playedIds = new Set<string>();
    const listedIds = new Set<string>();

    const getSeasonAverages = (pid: string, name: string) => {
      let plMem = pid ? playerByIdDay.get(pid) : null;
      if (!plMem && name && Array.isArray(full?.allPlayers)) {
        const norm = normalizePlain(name);
        plMem = full.allPlayers.find((p) => p.teamAbbr === teamAbbr && normalizePlain(p.name) === norm) || null;
      }
      const logs = plMem ? (plMem.games || []).filter((g) => (!seasonLabel || g.seasonLabel === seasonLabel) && (g.minutes || 0) > 0) : [];
      if (logs.length < 2) return { avgMin: undefined as number | undefined, avgPts: undefined as number | undefined };
      const avgMin = logs.reduce((s, g) => s + (g.minutes || 0), 0) / logs.length;
      const avgPts = logs.reduce((s, g) => s + (g.points || 0), 0) / logs.length;
      return { avgMin: round1(avgMin), avgPts: round1(avgPts) };
    };

    const cdnPlayers = Array.isArray(teamBd?.cdnPlayers) ? teamBd.cdnPlayers : [];
    for (const cp of cdnPlayers) {
      if (!cp?.name) continue;
      if (cp.personId) listedIds.add(cp.personId);
      const normName = normalizePlain(cp.name);
      const espnInj = espnInjuriesMap.get(normName);
      const { avgMin, avgPts } = getSeasonAverages(cp.personId, cp.name);

      if (!cp.played || cp.status !== "ACTIVE" || cp.minutesDecimal <= 0) {
        const isActiveOnBench = cp.status === "ACTIVE";
        const classified = classifyAbsenceOrDnp(isActiveOnBench, cp.notPlayingReason, cp.notPlayingDescription, espnInj);
        if (classified.statusType === "coach_decision" || classified.statusType === "gleague") continue;
        // Skip end-of-bench injuries with tiny/no NBA rotation impact unless top 4
        if (seenNames.has(normName)) continue;
        seenNames.add(normName);
        const avgTail = avgPts !== undefined && avgMin !== undefined && avgMin >= 10
          ? ` · media ${avgPts.toFixed(1)} PTS/${avgMin.toFixed(0)}m`
          : "";
        items.push({
          priorityRank: classified.priorityRank,
          ptsAvg: avgPts ?? 0,
          label: `${cp.name} (${classified.statusLabel}: ${classified.note}${avgTail})`,
        });
      } else {
        if (cp.personId) playedIds.add(cp.personId);
        // Detect premature in-game exit / injury (starters or >=16m rotation players playing <= 11.5m & <= 42% of avg)
        const isPrematureExit =
          cp.fouls < 6 &&
          avgMin !== undefined &&
          avgMin >= 15.5 &&
          cp.minutesDecimal > 0 &&
          cp.minutesDecimal <= Math.min(11.5, avgMin * 0.42);
        if (isPrematureExit && !seenNames.has(normName)) {
          seenNames.add(normName);
          const cleanInj = espnInj ? translateMedicalDetailEs(espnInj.detail) : "";
          const roleTag = cp.starter ? "titular, " : "";
          const detailTag = cleanInj ? ` — ${cleanInj}` : "";
          const avgTail = avgPts !== undefined ? ` · media ${avgPts.toFixed(1)} PTS` : "";
          items.push({
            priorityRank: 2,
            ptsAvg: avgPts ?? 0,
            label: `${cp.name} (${roleTag}percance en pista / salida prematura tras solo ${cp.minutesFormatted} min${detailTag}${avgTail})`,
          });
        }
      }
    }

    for (const rp of rotationPlayers || []) {
      const pid = String(rp?.playerId || "");
      if (pid) playedIds.add(pid);
    }

    // Also detect injured regular rotation players (>=14.5 MIN) from full league memory who weren't in CDN boxscore
    if (Array.isArray(full?.allPlayers)) {
      for (const p of full.allPlayers) {
        if (p.teamAbbr !== teamAbbr) continue;
        if (playedIds.has(p.id) || listedIds.has(p.id)) continue;
        const normName = normalizePlain(p.name);
        if (seenNames.has(normName)) continue;
        const sLogs = (p.games || []).filter((g) => (!seasonLabel || g.seasonLabel === seasonLabel) && (g.minutes || 0) > 0);
        if (sLogs.length < 2) continue;
        const avgMin = sLogs.reduce((s, g) => s + (g.minutes || 0), 0) / sLogs.length;
        const avgPts = sLogs.reduce((s, g) => s + (g.points || 0), 0) / sLogs.length;
        if (avgMin < 14.5) continue;
        const espnInj = espnInjuriesMap.get(normName);
        if (!espnInj) continue;
        seenNames.add(normName);
        const cleanInj = translateMedicalDetailEs(espnInj.detail);
        items.push({
          priorityRank: 3,
          ptsAvg: round1(avgPts),
          label: `${p.name} (Lesionado: ${cleanInj || "baja médica confirmada"} · media ${avgPts.toFixed(1)} PTS/${avgMin.toFixed(0)}m)`,
        });
      }
    }

    items.sort((a, b) => a.priorityRank - b.priorityRank || b.ptsAvg - a.ptsAvg);
    // Keep up to 4 most relevant (always all in-game setbacks + top scorers out)
    const top = items.filter((it, idx) => it.priorityRank <= 2 || it.ptsAvg >= 6.5 || idx < 2).slice(0, 4);
    return top.length > 0 ? `${teamAbbr}: ${top.map((it) => it.label).join("; ")}` : "";
  }

  async function fetchGameOfficialScoringBreakdown(
    eventId: string,
    espnCtx?: { espnEventId?: string; awayAbbr?: string; homeAbbr?: string }
  ) {
    const cleanId = String(eventId || "").trim();
    if (!/^00\d{8}$/.test(cleanId)) return null;
    const cached = officialScoringBreakdownCache.get(cleanId);
    if (cached && cached.expiresAt > Date.now()) {
      if (cached.data || !espnCtx?.espnEventId) {
        return cached.data;
      }
    }

    // 1. Try NBA live CDN boxscore first (includes paintMade/paintAtt & full breakdown)
    try {
      const resp = await fetch(
        `https://cdn.nba.com/static/json/liveData/boxscore/boxscore_${cleanId}.json`,
        { headers: NBA_LIVE_HEADERS, signal: AbortSignal.timeout(2600) }
      );
      if (resp.ok) {
        const json = await resp.json();
        const g = json?.game;
        if (g) {
          const away = parseTeamBreakdownStats(g.awayTeam);
          const home = parseTeamBreakdownStats(g.homeTeam);
          if (away && home) {
            const isFinal =
              Number(g.gameStatus || 0) === 3 ||
              /^final/i.test(String(g.gameStatusText || "").trim());
            const data = {
              eventId: cleanId,
              away,
              home,
              leadChanges: Math.max(away.leadChanges, home.leadChanges),
              timesTied: Math.max(away.timesTied, home.timesTied),
            };
            officialScoringBreakdownCache.set(cleanId, {
              expiresAt: Date.now() + (isFinal ? 30 * 24 * 60 * 60 * 1000 : 2 * 60 * 1000),
              data,
            });
            return data;
          }
        }
      }
    } catch {
      // Fall through to ESPN summary fallback
    }

    // 2. Resilient fallback via ESPN summary (works on Vercel/Cloud Run even when cdn.nba.com returns 403)
    const espnId = String(espnCtx?.espnEventId || "").trim();
    if (/^\d{6,14}$/.test(espnId)) {
      try {
        const summary = await deps.cachedFetchJson(
          `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${espnId}`,
          20 * 60 * 1000,
          {},
          4200,
          false
        );
        const espnData = parseEspnSummaryScoringBreakdown(
          summary,
          cleanId,
          espnCtx?.awayAbbr,
          espnCtx?.homeAbbr
        );
        if (espnData) {
          officialScoringBreakdownCache.set(cleanId, {
            expiresAt: Date.now() + 24 * 60 * 60 * 1000,
            data: espnData,
          });
          return espnData;
        }
      } catch {
        // Ignore ESPN fallback failure
      }
    }

    officialScoringBreakdownCache.set(cleanId, {
      expiresAt: Date.now() + 2 * 60 * 1000,
      data: null,
    });
    return null;
  }

  async function fetchGameEndTimingFromNbaCdn(gameId, scheduledTipUtcIso) {
    const cleanId = String(gameId || "").trim();
    const fallbackTipMs = Date.parse(String(scheduledTipUtcIso || ""));
    const safeTipMs = Number.isFinite(fallbackTipMs) ? fallbackTipMs : Date.now();
    const cached = slateGameTimingCache.get(cleanId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    const fallback = {
      gameId: cleanId,
      gameStatus: 0,
      isFinal: false,
      tipMs: safeTipMs,
      endedAtMs: null,
      estimatedEndMs: safeTipMs + DEFAULT_NBA_GAME_DURATION_MS,
      source: "schedule_estimate",
    };
    if (!cleanId) return fallback;
    try {
      const resp = await fetch(
        `https://cdn.nba.com/static/json/liveData/boxscore/boxscore_${cleanId}.json`,
        { headers: NBA_LIVE_HEADERS, signal: AbortSignal.timeout(2200) }
      );
      if (!resp.ok) {
        slateGameTimingCache.set(cleanId, { expiresAt: Date.now() + 90 * 1000, data: fallback });
        return fallback;
      }
      const json = await resp.json();
      const g = json?.game || {};
      const status = Number(g.gameStatus || 0);
      const parsedTip = Date.parse(String(g.gameTimeUTC || scheduledTipUtcIso || ""));
      const tipMs = Number.isFinite(parsedTip) ? parsedTip : safeTipMs;
      const durationMin = Number(g.duration || 0);
      const validDurationMin = durationMin >= 95 && durationMin <= 300 ? durationMin : 0;
      const isFinal = status === 3 || /^final/i.test(String(g.gameStatusText || "").trim());
      // NBA games tip ~10 min after listed UTC time and duration covers tip-to-buzzer
      const endedAtMs = isFinal
        ? tipMs + (validDurationMin > 0 ? (validDurationMin + 10) * 60 * 1000 : DEFAULT_NBA_GAME_DURATION_MS)
        : null;
      const result = {
        gameId: cleanId,
        gameStatus: isFinal ? 3 : status,
        isFinal,
        tipMs,
        endedAtMs,
        estimatedEndMs: endedAtMs || tipMs + DEFAULT_NBA_GAME_DURATION_MS,
        hasOfficialDuration: validDurationMin > 0,
        source: "nba_boxscore",
      };
      slateGameTimingCache.set(cleanId, {
        expiresAt: Date.now() + (isFinal ? 7 * 24 * 60 * 60 * 1000 : 2 * 60 * 1000),
        data: result,
      });
      return result;
    } catch {
      slateGameTimingCache.set(cleanId, { expiresAt: Date.now() + 60 * 1000, data: fallback });
      return fallback;
    }
  }
  async function evaluateSlateChronicleReadiness(gd, nowMs = Date.now(), explicitRequestedDate = "") {
    const cleanReq = String(explicitRequestedDate || "").slice(0, 10);
    const hasExplicitDate = /^\d{4}-\d{2}-\d{2}$/.test(cleanReq);
    const todayEt = getEasternTodayIso();
    const twoDaysAgoEt = addDaysIso(todayEt, -2);

    const liveSchedule = await fetchLeagueScheduleGames().catch(() => STATIC_SCHEDULE_2027);
    const activeSchedule = (liveSchedule.length > 0 ? liveSchedule : STATIC_SCHEDULE_2027).filter((s) => !s.isCupPending);

    // If caller explicitly requested an upcoming/unplayed slate date not yet in availableDates
    if (hasExplicitDate && cleanReq !== gd.selectedDate) {
      const reqScheduled = activeSchedule.filter((s) => s.dateIso === cleanReq).sort(
        (a, b) => Date.parse(a.dateTimeUtc) - Date.parse(b.dateTimeUtc)
      );
      if (reqScheduled.length > 0 && cleanReq >= addDaysIso(todayEt, -1)) {
        const lastTipMs = Date.parse(reqScheduled[reqScheduled.length - 1].dateTimeUtc);
        const estimatedSlateEndMs = Number.isFinite(lastTipMs)
          ? lastTipMs + DEFAULT_NBA_GAME_DURATION_MS
          : nowMs + DEFAULT_NBA_GAME_DURATION_MS;
        const readyAtMs = estimatedSlateEndMs + CHRONICLE_POST_SLATE_DELAY_MS;
        return {
          isReady: false,
          reason: "upcoming",
          targetDate: cleanReq,
          expectedGamesCount: reqScheduled.length,
          finishedGamesCount: 0,
          slateEndIso: new Date(estimatedSlateEndMs).toISOString(),
          readyAtIso: new Date(readyAtMs).toISOString(),
          minutesRemaining: Math.max(1, Math.ceil((readyAtMs - nowMs) / 60000)),
          isHistorical: false,
        };
      }
    }

    const selectedDate = gd.selectedDate;
    const matchupsWithScore = Array.isArray(gd.matchups)
      ? gd.matchups.filter((m) => Number(m?.away?.score || 0) > 0 || Number(m?.home?.score || 0) > 0)
      : [];

    // Historical slates (prior seasons or >= 2 Eastern days old): always ready without extra network calls
    const activeSeasonLabel = getCurrentNbaSeasonLabel(todayEt);
    if ((gd.seasonLabel && gd.seasonLabel !== activeSeasonLabel) || selectedDate <= twoDaysAgoEt) {
      return {
        isReady: matchupsWithScore.length > 0,
        reason: matchupsWithScore.length > 0 ? "ready" : "upcoming",
        targetDate: selectedDate,
        expectedGamesCount: matchupsWithScore.length,
        finishedGamesCount: matchupsWithScore.length,
        slateEndIso: undefined,
        readyAtIso: undefined,
        minutesRemaining: 0,
        isHistorical: true,
      };
    }

    const scheduledGames = activeSchedule.filter((s) => s.dateIso === selectedDate).sort(
      (a, b) => Date.parse(a.dateTimeUtc) - Date.parse(b.dateTimeUtc)
    );
    const liveGamesForDate = Array.isArray(gd.liveOrScheduledToday)
      ? gd.liveOrScheduledToday.filter((g) => String(g?.date || "").slice(0, 10) === selectedDate)
      : [];
    const expectedGamesCount = Math.max(scheduledGames.length, liveGamesForDate.length, matchupsWithScore.length);
    const finishedFromLive = liveGamesForDate.filter(
      (g) => Boolean(g.isCompleted) || g.gameStatus === 3 || g.status === 3
    ).length;
    const finishedGamesCount = Math.max(matchupsWithScore.length, finishedFromLive);
    const hasLiveOrScheduledInScoreboard = liveGamesForDate.some(
      (g) =>
        !g.isCompleted &&
        g.gameStatus !== 3 &&
        g.status !== 3 &&
        (Boolean(g.isLive) || g.gameStatus === 1 || g.gameStatus === 2 || g.status === 1 || g.status === 2)
    );

    if (scheduledGames.length > 0) {
      const firstTipMs = Date.parse(scheduledGames[0].dateTimeUtc);
      const lastTipMs = Date.parse(scheduledGames[scheduledGames.length - 1].dateTimeUtc);
      const fallbackSlateEndMs = lastTipMs + DEFAULT_NBA_GAME_DURATION_MS;

      // Case 1: Slate hasn't even tipped off yet (zero CDN calls needed)
      if (matchupsWithScore.length === 0 && !liveGamesForDate.some((g) => g.isLive || g.isCompleted) && Number.isFinite(firstTipMs) && nowMs < firstTipMs) {
        const readyAtMs = fallbackSlateEndMs + CHRONICLE_POST_SLATE_DELAY_MS;
        return {
          isReady: false,
          reason: "upcoming",
          targetDate: selectedDate,
          expectedGamesCount,
          finishedGamesCount: 0,
          slateEndIso: new Date(fallbackSlateEndMs).toISOString(),
          readyAtIso: new Date(readyAtMs).toISOString(),
          minutesRemaining: Math.max(1, Math.ceil((readyAtMs - nowMs) / 60000)),
          isHistorical: false,
        };
      }

      // Check the last 2 scheduled games (handles OT finishing after the latest tip-off) + up to 1 unrecorded game
      const recordedIds = new Set(matchupsWithScore.map((m) => String(m.eventId || "")));
      const gamesToProbe = [];
      const seenProbe = new Set();
      for (const s of scheduledGames.slice(-2)) {
        if (!seenProbe.has(s.gameId)) {
          seenProbe.add(s.gameId);
          gamesToProbe.push(s);
        }
      }
      for (const s of scheduledGames) {
        if (gamesToProbe.length >= 3) break;
        if (!recordedIds.has(s.gameId) && !seenProbe.has(s.gameId)) {
          seenProbe.add(s.gameId);
          gamesToProbe.push(s);
        }
      }

      const probeResults = await Promise.all(
        gamesToProbe.map((s) => fetchGameEndTimingFromNbaCdn(s.gameId, s.dateTimeUtc))
      );
      const anyProbedNotFinal = probeResults.some((r) => r.gameStatus === 1 || r.gameStatus === 2);
      const allProbedFinal = probeResults.length > 0 && probeResults.every((r) => r.isFinal);
      const withinPostponedSafetyWindow = Number.isFinite(lastTipMs) && nowMs < lastTipMs + POSTPONED_GAME_SAFETY_WINDOW_MS;
      const missingScheduledBoxscores = matchupsWithScore.length < scheduledGames.length && withinPostponedSafetyWindow;

      const latestEstimatedEndMs = Math.max(
        fallbackSlateEndMs,
        ...probeResults.map((r) => r.estimatedEndMs || 0)
      );

      // Case 2: Slate still in progress or awaiting remaining final boxscores
      if (
        matchupsWithScore.length === 0 ||
        hasLiveOrScheduledInScoreboard ||
        anyProbedNotFinal ||
        missingScheduledBoxscores ||
        (!allProbedFinal && Number.isFinite(lastTipMs) && nowMs < lastTipMs + 90 * 60 * 1000)
      ) {
        const readyAtMs = latestEstimatedEndMs + CHRONICLE_POST_SLATE_DELAY_MS;
        return {
          isReady: false,
          reason: matchupsWithScore.length === 0 && !liveGamesForDate.some((g) => g.isLive) ? "upcoming" : "in_progress",
          targetDate: selectedDate,
          expectedGamesCount,
          finishedGamesCount,
          slateEndIso: new Date(latestEstimatedEndMs).toISOString(),
          readyAtIso: new Date(readyAtMs).toISOString(),
          minutesRemaining: Math.max(1, Math.ceil((readyAtMs - nowMs) / 60000)),
          isHistorical: false,
        };
      }

      // Case 3: All scheduled games finished — compute exact slate end timestamp & enforce +1 hour consolidation window
      const officialEnds = probeResults
        .filter((r) => r.isFinal && Number.isFinite(r.endedAtMs))
        .map((r) => r.endedAtMs);
      let slateEndMs = officialEnds.length > 0 ? Math.max(...officialEnds) : fallbackSlateEndMs;
      // If all games are already confirmed Final, never claim the slate finished in the future
      if (slateEndMs > nowMs) {
        slateEndMs = nowMs;
      }
      const readyAtMs = slateEndMs + CHRONICLE_POST_SLATE_DELAY_MS;

      if (nowMs < readyAtMs) {
        return {
          isReady: false,
          reason: "cooldown_1h",
          targetDate: selectedDate,
          expectedGamesCount,
          finishedGamesCount: matchupsWithScore.length,
          slateEndIso: new Date(slateEndMs).toISOString(),
          readyAtIso: new Date(readyAtMs).toISOString(),
          minutesRemaining: Math.max(1, Math.ceil((readyAtMs - nowMs) / 60000)),
          isHistorical: false,
        };
      }

      return {
        isReady: true,
        reason: "ready",
        targetDate: selectedDate,
        expectedGamesCount,
        finishedGamesCount: matchupsWithScore.length,
        slateEndIso: new Date(slateEndMs).toISOString(),
        readyAtIso: new Date(readyAtMs).toISOString(),
        minutesRemaining: 0,
        isHistorical: false,
      };
    }

    // Fallback for dates outside regular-season static schedule (Play-In / Playoffs / Cup Final)
    if (hasLiveOrScheduledInScoreboard) {
      const readyAtMs = nowMs + CHRONICLE_POST_SLATE_DELAY_MS;
      return {
        isReady: false,
        reason: matchupsWithScore.length > 0 || liveGamesForDate.some((g) => g.isLive) ? "in_progress" : "upcoming",
        targetDate: selectedDate,
        expectedGamesCount,
        finishedGamesCount,
        slateEndIso: undefined,
        readyAtIso: new Date(readyAtMs).toISOString(),
        minutesRemaining: 60,
        isHistorical: false,
      };
    }

    return {
      isReady: matchupsWithScore.length > 0,
      reason: matchupsWithScore.length > 0 ? "ready" : "upcoming",
      targetDate: selectedDate,
      expectedGamesCount,
      finishedGamesCount: matchupsWithScore.length,
      slateEndIso: undefined,
      readyAtIso: undefined,
      minutesRemaining: 0,
      isHistorical: false,
    };
  }

  function buildWaitingChroniclePayload(gd, readiness) {
    const targetDate = readiness.targetDate || gd.selectedDate;
    const totalGames = readiness.expectedGamesCount || gd.pulse?.gamesCount || 0;
    const doneGames = readiness.finishedGamesCount || 0;
    const readyLabelEs = readiness.readyAtIso ? formatMadridDateTimeEs(readiness.readyAtIso) : "";
    const endLabelEs = readiness.slateEndIso ? formatMadridDateTimeEs(readiness.slateEndIso) : "";

    let headline = `Jornada NBA del ${targetDate} · Partidos programados`;
    let lead = `Los ${totalGames} encuentros correspondientes a la jornada del ${targetDate} aún no se han disputado. La crónica editorial se autogenerará automáticamente 1 hora después de finalizar el último partido${readyLabelEs ? ` (estimado: ${readyLabelEs})` : ""}.`;
    let statusDetail = `Hay ${totalGames} partidos programados para la fecha ${targetDate} pendientes de disputa.`;

    if (readiness.reason === "in_progress") {
      headline = `Jornada NBA del ${targetDate} · Cartelera en disputa (${doneGames}/${totalGames} finalizados)`;
      lead = `La jornada del ${targetDate} sigue en curso (${doneGames} de ${totalGames} encuentros completados). Para garantizar rigor editorial completo y no redactar crónicas incompletas, la crónica de la jornada se autogenerará 1 hora después de concluir el último partido${readyLabelEs ? ` (previsto: ${readyLabelEs})` : ""}.`;
      statusDetail = `${doneGames} de ${totalGames} encuentros cerrados; esperando el final del resto de la cartelera.`;
    } else if (readiness.reason === "cooldown_1h") {
      headline = `Jornada NBA del ${targetDate} · Consolidando actas oficiales (+1 h)`;
      lead = `Todos los encuentros de la jornada (${doneGames}/${totalGames}) han finalizado${endLabelEs ? ` (cierre estimado: ${endLabelEs})` : ""}. La crónica táctica se autogenerará automáticamente el ${readyLabelEs || "próximo bloque horario"} (1 hora tras el último partido) para incorporar actas definitivas, crónicas AP/ESPN, declaraciones post-partido y tracking oficial NBA Blueprint.`;
      statusDetail = `Ventana oficial de consolidación post-partido activa (~${readiness.minutesRemaining || 1} min restantes hasta la auto-generación).`;
    }

    return {
      date: targetDate,
      seasonLabel: gd.seasonLabel,
      gamesCount: totalGames,
      generatedAt: new Date().toISOString(),
      engineMode: "upcoming_not_played",
      slateStatus: readiness.reason,
      slateFinishedAt: readiness.slateEndIso,
      chronicleReadyAt: readiness.readyAtIso,
      expectedGamesCount: totalGames,
      finishedGamesCount: doneGames,
      missingApiKey: !getGeminiClient(),
      headline: sanitizeEditorialSpanishGrammar(headline),
      lead: sanitizeEditorialSpanishGrammar(lead),
      dynamicSections: [],
      pizarrasSection: sanitizeEditorialSpanishGrammar("Los análisis tácticos, comparativas de pizarras y métricas Four Factors de la jornada se redactarán automáticamente 1 hora después de finalizar el último partido."),
      hitosSection: sanitizeEditorialSpanishGrammar("Las actuaciones estelares, triples-dobles y récords de la noche se contrastarán con las medias de la temporada una vez cerrada por completo la cartelera."),
      espanolesSection: sanitizeEditorialSpanishGrammar("La participación de los jugadores españoles se consolidará automáticamente tras el cierre oficial de todos los partidos de la fecha."),
      clavesList: [
        { title: sanitizeEditorialSpanishGrammar("Estado de la cartelera ::"), detail: sanitizeEditorialSpanishGrammar(statusDetail) },
        { title: sanitizeEditorialSpanishGrammar("Ventana de auto-generación (+1h) ::"), detail: sanitizeEditorialSpanishGrammar(readyLabelEs ? `Programada automáticamente para el ${readyLabelEs} (hora peninsular española), una hora después del final del último encuentro.` : "La crónica se autogenerará 1 hora después del final del último partido de la jornada.") },
        { title: sanitizeEditorialSpanishGrammar("Cobertura íntegra ::"), detail: sanitizeEditorialSpanishGrammar("Al esperar el cierre total más 1 hora se consolidan boxscores finales, crónicas AP/ESPN, voces de vestuario y tracking avanzado sin versiones parciales.") },
        { title: sanitizeEditorialSpanishGrammar("Seguimiento en vivo ::"), detail: sanitizeEditorialSpanishGrammar("Puedes consultar los marcadores y abrir el informe individual de cualquier partido ya finalizado desde el tablero de la jornada.") }
      ],
      spanishPlayersSummary: sanitizeEditorialSpanishGrammar("La participación de los jugadores españoles se actualizará al consolidarse el cierre oficial de la jornada."),
      sources: [],
    };
  }

  function isPersistedChronicleValidForSlate(persisted, gd, readiness, nowMs = Date.now()) {
    if (!persisted || typeof persisted !== "object") return false;
    if (persisted.engineMode !== "gemini_search" && getGeminiClient()) return false;
    const persistedGames = Number(persisted.gamesCount || 0);
    const currentGames = Array.isArray(gd.matchups) ? gd.matchups.length : 0;
    if (currentGames > 0 && persistedGames < currentGames) return false;
    const genMs = persisted.generatedAt ? Date.parse(String(persisted.generatedAt)) : NaN;
    const slateEndMs = readiness.slateEndIso ? Date.parse(readiness.slateEndIso) : NaN;
    if (Number.isFinite(genMs) && Number.isFinite(slateEndMs) && genMs < slateEndMs) {
      return false;
    }
    const readyAtMs = readiness.readyAtIso ? Date.parse(readiness.readyAtIso) : NaN;
    if (Number.isFinite(genMs) && Number.isFinite(readyAtMs) && genMs < readyAtMs) {
      // Once the +1h window has opened, any earlier manual draft must be superseded by the definitive post-1h chronicle
      if (nowMs >= readyAtMs || !persisted.manualEarlyGeneration) {
        return false;
      }
    }
    return true;
  }

  async function hydrateChroniclePayloadBenchmarks(payload, requestedDate?: string) {
    if (!payload || typeof payload !== "object") return payload;
    const extremes: any[] = payload?.tacticalRadar?.extremes || [];
    const leaders: any[] = payload?.tacticalCollective?.chalkboardLeaders || [];
    const needsRadar = extremes.some(
      (e: any) =>
        typeof e?.slateAvg !== "number" ||
        typeof e?.nbaSeasonAvg !== "number" ||
        typeof e?.teamSeasonAvg !== "number"
    );
    const missingOfficialLeaders = (
      ["paint", "fastBreak", "ptsOffTov", "secondChance"] as const
    ).some((key) => !leaders.some((l: any) => l?.key === key));
    const needsChalkboard =
      missingOfficialLeaders ||
      leaders.some(
        (l: any) =>
          typeof l?.teamSeasonAvg !== "number" ||
          typeof l?.nbaSeasonAvg !== "number" ||
          typeof l?.slateAvg !== "number"
      );
    if (!needsRadar && !needsChalkboard) return payload;

    const targetDate = String(requestedDate || payload?.date || "").slice(0, 10);
    const needsBreakdowns =
      missingOfficialLeaders ||
      leaders.some((l: any) => l?.key !== "bench" && typeof l?.slateAvg !== "number");
    const [gd, fullMem, pressCtx] = await Promise.all([
      deps.getGameDayPayload(targetDate || undefined, false).catch(() => null),
      deps.getFullLeagueMemory().catch(() => null),
      needsBreakdowns && targetDate
        ? fetchLivePressContext(targetDate, false).catch(() => ({
            byMatchup: new Map(),
            dayNotes: [],
            daySources: [],
          }))
        : Promise.resolve(null),
    ]);
    if (!gd && !fullMem) return payload;

    const radarHydrated = hydrateTacticalRadarBenchmarks(payload, gd, fullMem?.teams);
    let breakdownByEventId: Map<string, any> | null = null;
    if (needsBreakdowns && Array.isArray(gd?.matchups) && gd.matchups.length > 0) {
      breakdownByEventId = new Map<string, any>();
      await Promise.race([
        Promise.allSettled(
          gd.matchups.map(async (m) => {
            const espnEventId =
              pressCtx?.byMatchup?.get(`${m.away.abbr}@${m.home.abbr}`)?.espnEventId || "";
            const bd = await fetchGameOfficialScoringBreakdown(m.eventId, {
              espnEventId,
              awayAbbr: m.away.abbr,
              homeAbbr: m.home.abbr,
            }).catch(() => null);
            if (bd) breakdownByEventId!.set(String(m.eventId), bd);
          })
        ),
        new Promise((resolve) => setTimeout(() => resolve(null), 5500)),
      ]);
    }
    return hydrateChalkboardLeaderBenchmarks(radarHydrated, gd, fullMem, breakdownByEventId);
  }

  async function buildGameDayChroniclePayload(requestedDate, forceRefresh = false, opts: { autoGenerated?: boolean } = {}) {
    const gd = await deps.getGameDayPayload(requestedDate, forceRefresh);
    const readiness = await evaluateSlateChronicleReadiness(gd, Date.now(), requestedDate);

    // Strictly gate premature generation:
    // - Never generate when upcoming or still in progress (even on refresh)
    // - During the 1-hour post-slate consolidation window, wait unless explicitly forced
    if (!readiness.isReady) {
      const allowManualEarlyDraft = Boolean(forceRefresh && readiness.reason === "cooldown_1h");
      if (!allowManualEarlyDraft) {
        return buildWaitingChroniclePayload(gd, readiness);
      }
    }

    const editorialCfg = await loadEditorialConfig(forceRefresh);
    const dailyVersion: "v1_classic" | "v2_tactical" =
      editorialCfg.dailyChronicleVersion === "v1_classic" ? "v1_classic" : "v2_tactical";
    const cacheSchemaTag = dailyVersion === "v2_tactical" ? "gameday_chronicle_v34" : "gameday_chronicle_v24";
    const cacheKey = `${cacheSchemaTag}:${dailyVersion}:e${editorialCfg.cacheEpoch}:${gd.selectedDate}`;
    if (!forceRefresh) {
      const persisted = await readSharedPersistedNarrative(cacheKey);
      if (isPersistedChronicleValidForSlate(persisted, gd, readiness)) {
        return hydrateChroniclePayloadBenchmarks(persisted, gd.selectedDate);
      }
    }
    const existing = reportInflight.get(cacheKey);
    if (existing) {
      return existing;
    }
    const promise = (async () => {
      const startTime = Date.now();
      const pressWithTimeout = Promise.race([
        fetchLivePressContext(gd.selectedDate, forceRefresh),
        new Promise((resolve) =>
          setTimeout(() => resolve({ byMatchup: new Map(), dayNotes: [], daySources: [] }), 3000)
        ),
      ]);
      const dayTeamAbbrs = Array.from(new Set(gd.matchups.flatMap((m) => [m.away.abbr, m.home.abbr]).filter(Boolean)));
      const coachesWithTimeout = fetchLiveTeamHeadCoaches
        ? Promise.race([
            fetchLiveTeamHeadCoaches(dayTeamAbbrs, gd.selectedDate, forceRefresh),
            new Promise((resolve) => setTimeout(() => resolve(new Map()), 2800)),
          ])
        : Promise.resolve(new Map());
      const injuriesWithTimeout = fetchEspnInjuriesByName
        ? Promise.race([
            fetchEspnInjuriesByName(forceRefresh),
            new Promise((resolve) => setTimeout(() => resolve(new Map()), 2800)),
          ])
        : Promise.resolve(new Map());
      const [full, biosMap, pressCtx, heroicSnapshotResp, liveCoachesRaw, espnInjuriesRaw] = await Promise.all([
        deps.getFullLeagueMemory(),
        deps.getPlayerBiosMap(false),
        pressWithTimeout,
        getLeagueHeroicShots("all", false).catch(() => null),
        coachesWithTimeout.catch(() => new Map()),
        injuriesWithTimeout.catch(() => new Map()),
      ]);
      const espnInjuriesMap = espnInjuriesRaw instanceof Map ? espnInjuriesRaw : new Map();
      const liveCoaches = liveCoachesRaw instanceof Map ? liveCoachesRaw : new Map();
      const verifiedNightCoaches = Array.from(liveCoaches.values());
      const verifiedCoachesDayLine = liveCoaches.size > 0
        ? `ENTRENADORES PRINCIPALES VERIFICADOS (ESPN EN VIVO): ${Array.from(liveCoaches.entries()).map(([abbr, name]) => `${abbr}: ${name}`).join(" | ")}`
        : "";
      const spanishNightNotes = [];
      const tripleDoublesNight = [];
      const doubleDoublesNight = [];
      const careerHighsNight = [];
      const verifiedNightPlayerNames = [];
      const eventIdsToday = new Set(gd.matchups.map((m) => m.eventId));
      let totalDoubleDoubles = 0;

      const teamByAbbr = new Map();
      for (const tm of full.teams) {
        teamByAbbr.set(tm.abbreviation, tm);
      }

      const playerByIdDay = new Map();
      for (const p of full.allPlayers) {
        playerByIdDay.set(p.id, p);
        const g = p.games.find((x) => eventIdsToday.has(x.eventId) || x.date.slice(0, 10) === gd.selectedDate);
        if (!g) continue;
        verifiedNightPlayerNames.push(p.name);
        const bio = biosMap.get(p.id);
        const isSp = isSpanishPlayerCheck(p.name, p.country || bio?.country);
        if (isSp) {
          spanishNightNotes.push(`#${sanitizeJersey(p.jersey, bio?.jersey)} ${p.name} (${p.teamAbbr} ${g.isHome ? "vs" : "@"} ${g.opponentAbbr}, ${g.result}): ${g.points} PTS, ${g.rebounds} REB, ${g.assists} AST, ${g.fgm}/${g.fga} TC (${g.fg3m}/${g.fg3a} T3) en ${Math.round(g.minutes)} MIN`);
        }
        const tens = [g.points, g.rebounds, g.assists, g.steals, g.blocks].filter((v) => v >= 10).length;
        const isOfficialTd = g.points >= 10 && g.rebounds >= 10 && g.assists >= 10;
        if (isOfficialTd) {
          tripleDoublesNight.push(`${p.name} (${p.teamAbbr} ${g.isHome ? "vs" : "@"} ${g.opponentAbbr}, ${g.result}): ${g.points} PTS, ${g.rebounds} REB, ${g.assists} AST (${g.fgm}/${g.fga} TC, ${g.fg3m}/${g.fg3a} T3, ${g.tsPct.toFixed(1)}% TS, ${Math.round(g.minutes)} MIN, ${g.plusMinus >= 0 ? `+${g.plusMinus}` : g.plusMinus} +/-)`);
        } else if (tens >= 2) {
          totalDoubleDoubles++;
          if (doubleDoublesNight.length < 8) {
            doubleDoublesNight.push(`${p.name} (${p.teamAbbr} vs ${g.opponentAbbr}): ${g.points} PTS, ${g.rebounds} REB, ${g.assists} AST (${g.fgm}/${g.fga} TC)`);
          }
        }
        // Verified Career High detection for the selected 2026-27 date
        if (gd.seasonLabel === "2026-27") {
          const chrono27 = [...(p.games || [])]
            .filter((x) => !x.seasonLabel || x.seasonLabel === "2026-27")
            .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
          const gIdx = chrono27.findIndex((x) => x.eventId === g.eventId || String(x.date || "").slice(0, 10) === gd.selectedDate);
          if (gIdx >= 0) {
            const base = getPlayerPriorCareerBaseline(p.id, chrono27, gIdx);
            if (base.hasHistoricalSnapshot && base.priorCareerGp >= 15) {
              const chHits = [];
              if ((g.points || 0) >= 25 && g.points > base.priorHighs.pts) chHits.push(`${g.points} PTS (antes: ${base.priorHighs.pts})`);
              if ((g.rebounds || 0) >= 14 && g.rebounds > base.priorHighs.reb) chHits.push(`${g.rebounds} REB (antes: ${base.priorHighs.reb})`);
              if ((g.assists || 0) >= 10 && g.assists > base.priorHighs.ast) chHits.push(`${g.assists} AST (antes: ${base.priorHighs.ast})`);
              if ((g.fg3m || 0) >= 6 && g.fg3m > base.priorHighs.fg3m) chHits.push(`${g.fg3m} T3 (antes: ${base.priorHighs.fg3m})`);
              if ((g.steals || 0) >= 5 && g.steals > base.priorHighs.stl) chHits.push(`${g.steals} ROB (antes: ${base.priorHighs.stl})`);
              if ((g.blocks || 0) >= 5 && g.blocks > base.priorHighs.blk) chHits.push(`${g.blocks} TAP (antes: ${base.priorHighs.blk})`);
              if (chHits.length > 0) {
                careerHighsNight.push(`**${p.name}** (${p.teamAbbr} ${g.isHome ? "vs" : "@"} ${g.opponentAbbr}): ${chHits.join(" y ")}`);
              }
            }
          }
        }
      }

      // Build rich per-matchup boxscore & season baseline enrichments
      const matchEnrichments = new Map();
      for (const m of gd.matchups) {
        const awayTeamObj = teamByAbbr.get(m.away.abbr);
        const homeTeamObj = teamByAbbr.get(m.home.abbr);
        const awayLog = awayTeamObj?.games?.find((x) => x.eventId === m.eventId) || null;
        const homeLog = homeTeamObj?.games?.find((x) => x.eventId === m.eventId) || null;
        const winnerIsAway = m.away.isWinner;
        matchEnrichments.set(m.eventId, {
          awayLog,
          homeLog,
          winnerLog: winnerIsAway ? awayLog : homeLog,
          loserLog: winnerIsAway ? homeLog : awayLog,
          awayAvgPtsFor: awayTeamObj?.avgPointsFor || 0,
          homeAvgPtsFor: homeTeamObj?.avgPointsFor || 0,
          winnerAvgPtsFor: winnerIsAway ? (awayTeamObj?.avgPointsFor || 0) : (homeTeamObj?.avgPointsFor || 0),
          loserAvgPtsFor: winnerIsAway ? (homeTeamObj?.avgPointsFor || 0) : (awayTeamObj?.avgPointsFor || 0),
          pbp: null,
        });
      }

      // Fetch Play-by-Play highlights for the ENTIRE slate (marquee + tight games prioritized first),
      // assigning each result immediately on resolution so 1 slow game NEVER discards the rest!
      const prioritizedPbpIds = new Set<string>();
      const closeSorted = [...gd.matchups].filter((m) => m.margin <= 8).sort((a, b) => a.margin - b.margin);
      for (const cm of closeSorted.filter((m) => m.margin <= 4)) prioritizedPbpIds.add(cm.eventId);
      for (const cm of closeSorted) prioritizedPbpIds.add(cm.eventId);
      if (gd.mvpOfTheNight) {
        const mvpMatch = gd.matchups.find((m) => m.away.abbr === gd.mvpOfTheNight.teamAbbr || m.home.abbr === gd.mvpOfTheNight.teamAbbr);
        if (mvpMatch) prioritizedPbpIds.add(mvpMatch.eventId);
      }
      if (gd.statementTeamWin) {
        const stmtMatch = gd.matchups.find((m) => m.away.abbr === gd.statementTeamWin.teamAbbr || m.home.abbr === gd.statementTeamWin.teamAbbr);
        if (stmtMatch) prioritizedPbpIds.add(stmtMatch.eventId);
      }
      for (const m of gd.matchups) prioritizedPbpIds.add(m.eventId);

      const pbpTargets = [...prioritizedPbpIds]
        .slice(0, 16)
        .map((eid) => gd.matchups.find((m) => m.eventId === eid))
        .filter(Boolean);
      const pbpTask = (async () => {
        if (pbpTargets.length === 0) return;
        try {
          let pbpCursor = 0;
          let pbpExpired = false;
          const pbpConcurrency = Math.min(8, pbpTargets.length);
          const pbpWorker = async () => {
            while (!pbpExpired) {
              const idx = pbpCursor++;
              if (idx >= pbpTargets.length) break;
              const m = pbpTargets[idx];
              const winnerAbbr = m.away.isWinner ? m.away.abbr : m.home.abbr;
              const knownEspnId =
                pressCtx?.byMatchup?.get(`${m.away.abbr}@${m.home.abbr}`)?.espnEventId || "";
              const h = await fetchPlayByPlayHighlights(
                m.eventId,
                m.away.abbr,
                m.home.abbr,
                winnerAbbr,
                gd.seasonLabel,
                forceRefresh,
                gd.selectedDate,
                null,
                knownEspnId
              ).catch(() => null);
              if (h) {
                const enr = matchEnrichments.get(m.eventId);
                if (enr) enr.pbp = h;
              }
            }
          };
          await Promise.race([
            Promise.all(Array.from({ length: pbpConcurrency }, () => pbpWorker())),
            new Promise((resolve) =>
              setTimeout(() => {
                pbpExpired = true;
                resolve(null);
              }, 5200)
            ),
          ]);
        } catch {
          // Non-blocking PBP enrichment
        }
      })();
      const officialBreakdownTask = (async () => {
        try {
          await Promise.race([
            Promise.allSettled(
              gd.matchups.map(async (m) => {
                const espnEventId =
                  pressCtx?.byMatchup?.get(`${m.away.abbr}@${m.home.abbr}`)?.espnEventId || "";
                const breakdown = await fetchGameOfficialScoringBreakdown(m.eventId, {
                  espnEventId,
                  awayAbbr: m.away.abbr,
                  homeAbbr: m.home.abbr,
                }).catch(() => null);
                if (breakdown) {
                  const enr = matchEnrichments.get(m.eventId);
                  if (enr) enr.officialBreakdown = breakdown;
                }
              })
            ),
            new Promise((resolve) => setTimeout(() => resolve(null), 6500)),
          ]);
        } catch {
          // Non-blocking official boxscore scoring breakdown enrichment
        }
      })();
      const espnSlateTask =
        dailyVersion === "v2_tactical"
          ? fetchSlateEspnFullRecaps(gd, pressCtx, forceRefresh).catch(() => ({
              digestsByEventId: new Map(),
              sources: [],
              fetchedCount: 0,
            }))
          : Promise.resolve({
              digestsByEventId: new Map(),
              sources: [],
              fetchedCount: 0,
            });
      const [, espnSlateRecaps] = await Promise.all([pbpTask, espnSlateTask, officialBreakdownTask]);
      const tacticalCollectiveData = computeSlateTacticalCollective(gd, matchEnrichments, full);

      // Collect verified Buzzer Beaters & Game Winners for this gameday (snapshot + matchup enrichment + live PBP)
      const dailyGwMaxSec = Number(deps.getMilestoneNotificationsConfig?.()?.heroicGameWinnerMaxSec ?? 10);
      const heroicMapToday = new Map();
      const registerHeroicClincher = (hc) => {
        if (!hc || (hc.shotType !== "buzzer_beater" && hc.shotType !== "game_winner")) return;
        if (hc.shotType === "game_winner") {
          const cs = Number(hc.clockSeconds);
          const clean = String(hc.clock || "").trim().replace(/s$/i, "");
          const m = clean.match(/^(\d+):(\d+(?:\.\d+)?)$/);
          const sec = Number.isFinite(cs) ? cs : (m ? Number(m[1]) * 60 + Number(m[2]) : Number(clean));
          if (Number.isFinite(sec) && sec > dailyGwMaxSec) return;
        }
        const gid = String(hc.gameId || hc.eventId || "");
        const matchedGame =
          gd.matchups.find((m) => m.eventId === gid) ||
          gd.matchups.find(
            (m) =>
              hc.awayAbbr &&
              hc.homeAbbr &&
              ((m.away.abbr === hc.awayAbbr && m.home.abbr === hc.homeAbbr) ||
                (m.away.abbr === hc.homeAbbr && m.home.abbr === hc.awayAbbr))
          ) ||
          gd.matchups.find(
            (m) =>
              hc.teamAbbr &&
              hc.opponentAbbr &&
              ((m.away.abbr === hc.teamAbbr && m.home.abbr === hc.opponentAbbr) ||
                (m.home.abbr === hc.teamAbbr && m.away.abbr === hc.opponentAbbr))
          );
        const canonicalEventId = matchedGame?.eventId || gid;
        const dedupKey = `${canonicalEventId}:${hc.shotType}`;
        if (heroicMapToday.has(dedupKey)) return;
        let pid = String(hc.playerId || "");
        let memPl = pid ? playerByIdDay.get(pid) : null;
        let bio = pid ? biosMap.get(pid) : null;
        if (!memPl && !bio && hc.playerName) {
          const normHc = normalizePlain(hc.playerName);
          const matchedPlayer = (full.allPlayers || []).find((p) => normalizePlain(p.name) === normHc);
          if (matchedPlayer) {
            pid = String(matchedPlayer.id);
            memPl = playerByIdDay.get(pid) || matchedPlayer;
            bio = biosMap.get(pid) || null;
          }
        }
        const scoreDisplay = hc.scoreDisplay || (matchedGame
          ? `${matchedGame.away.abbr} ${matchedGame.away.score}-${matchedGame.home.score} ${matchedGame.home.abbr}`
          : `${hc.finalScoreTeam}-${hc.finalScoreOpp}`);
        heroicMapToday.set(dedupKey, {
          ...hc,
          playerId: pid || hc.playerId || "",
          eventId: canonicalEventId,
          gameId: canonicalEventId,
          playerName: memPl?.name || bio?.name || hc.playerName || "Jugador",
          jersey: sanitizeJersey(memPl?.jersey, bio?.jersey),
          scoreDisplay,
          actionEs: hc.actionEs || translateHeroicShotActionCompactEs(String(hc.description || "")),
        });
      };
      for (const m of gd.matchups) {
        for (const s of (Array.isArray(m?.heroicClinchers) ? m.heroicClinchers : [])) {
          registerHeroicClincher(s);
        }
      }
      for (const s of (Array.isArray(heroicSnapshotResp?.items) ? heroicSnapshotResp.items : [])) {
        if (eventIdsToday.has(String(s?.gameId || "")) || String(s?.date || "").slice(0, 10) === gd.selectedDate) {
          registerHeroicClincher(s);
        }
      }
      for (const enr of matchEnrichments.values()) {
        for (const s of (Array.isArray(enr?.pbp?.heroicClinchers) ? enr.pbp.heroicClinchers : [])) {
          registerHeroicClincher(s);
        }
      }
      const dailyHeroicClinchers = Array.from(heroicMapToday.values());
      const dailyHeroicByEventId = new Map();
      for (const hc of dailyHeroicClinchers) {
        const eid = String(hc.eventId || hc.gameId || "");
        if (!eid) continue;
        const arr = dailyHeroicByEventId.get(eid) || [];
        arr.push(hc);
        dailyHeroicByEventId.set(eid, arr);
      }

      if (!getGeminiClient() || gd.matchups.length === 0) {
        const fallback = buildDeterministicDailyChronicle(gd, spanishNightNotes, matchEnrichments, tripleDoublesNight, dailyHeroicClinchers, careerHighsNight, dailyVersion, tacticalCollectiveData, full?.teams || []);
        fallback.generationTimeMs = Date.now() - startTime;
        fallback.missingApiKey = !getGeminiClient();
        fallback.fallbackReason = !getGeminiClient() ? "missing_api_key" : "no_matchups";
        return fallback;
      }

      const playerPosByPlainName = new Map<string, string>();
      for (const p of full.allPlayers || []) {
        const bio = biosMap.get(p.id);
        const rawPos = String(bio?.position || p.position || "").trim();
        if (rawPos && p.name) {
          playerPosByPlainName.set(normalizePlain(p.name), rawPos);
        }
      }
      const getPlayerPosMeta = (playerId?: string, playerName?: string) => {
        const pid = playerId ? String(playerId) : "";
        const rawPos =
          (pid ? biosMap.get(pid)?.position || playerByIdDay.get(pid)?.position : "") ||
          (playerName ? playerPosByPlainName.get(normalizePlain(playerName)) : "") ||
          "";
        const label = formatOfficialPositionEs(rawPos);
        return label ? `pos: ${label}; ` : "";
      };

      const formatTopRotLine = (playersList, maxPlayers = 4) => {
        return [...(playersList || [])]
          .sort((a, b) => (b.gameScore ?? 0) - (a.gameScore ?? 0) || (b.points ?? 0) - (a.points ?? 0))
          .slice(0, maxPlayers)
          .map((p) =>
            `${p.playerName} (${getPlayerPosMeta(p.playerId, p.playerName)}${p.points}P/${p.rebounds}R/${p.assists}A${p.steals ? `/${p.steals}ROB` : ""}${p.blocks ? `/${p.blocks}TAP` : ""}, ${p.fgm}/${p.fga} TC, ${p.fg3m}/${p.fg3a} T3, ${p.ftm}/${p.fta} TL, ${p.tsPct.toFixed(1)}% TS, ${p.turnovers} PER, ${Math.round(p.minutes)}m, ${p.plusMinus >= 0 ? `+${p.plusMinus}` : p.plusMinus} +/-; media ${p.ptsBaselineAvg.toFixed(1)} PTS)`
          )
          .join(" | ");
      };

      const formatDetailedTeamLine = (side, log, seasonAvgPts) => {
        if (!log) {
          return `${side.abbr}: ${side.score} PTS (${side.fg3m}/${side.fg3a} T3, ${side.efgPct.toFixed(1)}% eFG, ${side.reb} REB, ${side.ast} AST, ${side.tov} PER, OffRtg ${side.offRtg.toFixed(1)}, DefRtg ${side.defRtg.toFixed(1)})`;
        }
        const fg2m = Math.max(0, log.fgm - log.fg3m);
        const fg2a = Math.max(0, log.fga - log.fg3a);
        const fg2Pct = fg2a > 0 ? ((fg2m / fg2a) * 100).toFixed(1) : "0.0";
        const fgPct = log.fga > 0 ? ((log.fgm / log.fga) * 100).toFixed(1) : "0.0";
        const vsMedia = seasonAvgPts > 0 ? ` [vs media equipo ${seasonAvgPts.toFixed(1)}: ${(side.score - seasonAvgPts) >= 0 ? "+" : ""}${(side.score - seasonAvgPts).toFixed(1)}]` : "";
        return `${side.abbr}: ${side.score} PTS${vsMedia} | ${log.fgm}/${log.fga} TC (${fgPct}%) | ${fg2m}/${fg2a} T2 (${fg2Pct}%) | ${log.fg3m}/${log.fg3a} T3 (${side.fg3Pct.toFixed(1)}%) | ${log.ftm}/${log.fta} TL | ${log.reb} REB (${log.oreb} OR) | ${log.ast} AST | ${log.stl} ROB | ${log.blk} TAP | ${log.tov} PER | eFG ${log.efgPct.toFixed(1)}% | TS ${log.tsPct.toFixed(1)}% | OffRtg ${log.offRtg.toFixed(1)} / DefRtg ${log.defRtg.toFixed(1)} / NetRtg ${log.netRtg >= 0 ? "+" : ""}${log.netRtg.toFixed(1)}`;
      };

      const formatTeamBreakdownCompact = (abbr, bd) => {
        if (!bd) return "";
        const paintFrac = bd.paintAtt > 0 ? ` (${bd.paintMade}/${bd.paintAtt})` : "";
        return `${abbr} [Pintura ${bd.paintPts}${paintFrac}, Contraataque ${bd.fastBreakPts}, Tras pérdida ${bd.ptsOffTov}, 2ª op. ${bd.secondChancePts}, Banquillo ${bd.benchPts}, Máx. ventaja en el partido +${bd.biggestLead}]`;
      };

      const slateBreakdownRecords = [];
      const detailedMatchupBlockByEventId = new Map<string, string>();
      const panoramaMatchupBlockByEventId = new Map<string, string>();
      const detailedMatchupBlocks = gd.matchups.map((m) => {
        const enr = matchEnrichments.get(m.eventId);
        const pbpLines = [];
        if (enr?.pbp) {
          if (enr.pbp.keyRun?.summary) {
            const nonDecisiveRun =
              enr.pbp.keyRun.isDecisiveRun === false ||
              enr.pbp.keyRun.wasErasedOrTightLater === true ||
              (typeof enr.pbp.keyRun.endPeriod === "number" && enr.pbp.keyRun.endPeriod <= 2) ||
              m.margin <= 6 ||
              Boolean(enr.pbp.clutchExecution?.isClutchGame);
            pbpLines.push(
              nonDecisiveRun
                ? `Parcial temprano/pasajero (NO fue quiebre definitivo; el rival volvió a igualar/apretar el partido): ${enr.pbp.keyRun.summary}`
                : `Parcial decisivo/TM: ${enr.pbp.keyRun.summary}`
            );
          }
          if (enr.pbp.breakpoint?.summary) {
            pbpLines.push(
              enr.pbp.breakpoint.isTightClutchAfter
                ? `Ventaja temprana sin romper el partido (NO fue quiebre definitivo; duelo apretado hasta el clutch): ${enr.pbp.breakpoint.summary}`
                : enr.pbp.breakpoint.isEarlyControl
                ? `Control de marcador: ${enr.pbp.breakpoint.summary}`
                : `Quiebre definitivo: ${enr.pbp.breakpoint.summary}`
            );
          }
          if (enr.pbp.clutchExecution?.summaryNarrative) {
            pbpLines.push(`DESENLACE CLUTCH (últimos 5 min ≤5 pts — OBLIGATORIO NARRAR EL CIERRE): ${enr.pbp.clutchExecution.summaryNarrative}`);
          }
          if (enr.pbp.playerHotSpurts?.length) pbpLines.push(`Rachas PBP: ${enr.pbp.playerHotSpurts.map((s) => s.summary).join("; ")}`);
          if (enr.pbp.earlyFoulTroubles?.length) pbpLines.push(`Faltas tempranas PBP: ${enr.pbp.earlyFoulTroubles.map((f) => f.summary).join("; ")}`);
          if (enr.pbp.foulOuts?.length) pbpLines.push(`Expulsados 6 faltas PBP: ${enr.pbp.foulOuts.map((f) => f.summary).join("; ")}`);
        }
        let breakdownLine = "";
        let quartersLine = "";
        let awayBd: any = null;
        let homeBd: any = null;
        if (enr?.officialBreakdown?.away && enr?.officialBreakdown?.home) {
          const ob = enr.officialBreakdown;
          awayBd = ob.away.abbr === m.away.abbr ? ob.away : ob.home.abbr === m.away.abbr ? ob.home : ob.away;
          homeBd = ob.home.abbr === m.home.abbr ? ob.home : ob.away.abbr === m.home.abbr ? ob.away : ob.home;
          breakdownLine = `  - Desglose oficial de anotación NBA.com: ${formatTeamBreakdownCompact(m.away.abbr, awayBd)} vs ${formatTeamBreakdownCompact(m.home.abbr, homeBd)} (Cambios de líder: ${ob.leadChanges})`;
          const qText = formatQuarterFlowLine(m.away.abbr, awayBd, m.home.abbr, homeBd, ob.leadChanges, ob.timesTied);
          if (qText) {
            quartersLine = `  - Flujo del marcador por cuartos: ${qText}`;
          }
          const mLabel = `${m.away.abbr} ${m.away.score}-${m.home.score} ${m.home.abbr}`;
          slateBreakdownRecords.push({ abbr: m.away.abbr, opp: m.home.abbr, mLabel, ...awayBd });
          slateBreakdownRecords.push({ abbr: m.home.abbr, opp: m.away.abbr, mLabel, ...homeBd });
        }
        const awayAbsSummary = buildTeamVerifiedAbsencesSummary(
          m.away.abbr,
          awayBd,
          m.away.rotationPlayers,
          full,
          playerByIdDay,
          espnInjuriesMap,
          gd.seasonLabel
        );
        const homeAbsSummary = buildTeamVerifiedAbsencesSummary(
          m.home.abbr,
          homeBd,
          m.home.rotationPlayers,
          full,
          playerByIdDay,
          espnInjuriesMap,
          gd.seasonLabel
        );
        const awayAbsLine = awayAbsSummary
          ? `    · Bajas médicas/percances ${m.away.abbr}: ${awayAbsSummary.replace(new RegExp(`^${m.away.abbr}:\\s*`), "")}`
          : "";
        const homeAbsLine = homeAbsSummary
          ? `    · Bajas médicas/percances ${m.home.abbr}: ${homeAbsSummary.replace(new RegExp(`^${m.home.abbr}:\\s*`), "")}`
          : "";
        const gameClinchers = dailyHeroicByEventId.get(m.eventId) || [];
        const gameClincherLine = gameClinchers.length > 0
          ? `  - CANASTA GANADORA DECISIVA DEL PARTIDO (OBLIGATORIO DESTACAR AL HABLAR DE ESTE PARTIDO): ${gameClinchers.map((hc) => `#${hc.jersey} ${hc.playerName} (${hc.teamAbbr}) anotó un ${hc.shotType === "buzzer_beater" ? `Buzzer Beater sobre la bocina (BB · 0.0s, reloj ${hc.clock})` : `Game Winner decisivo (GW · faltando ${hc.clock})`} en el ${hc.periodLabel} con ${hc.actionEs} para cerrar el ${hc.scoreDisplay}`).join(" | ")}`
          : "";
        const homeArenaInfo = NBA_TEAM_ARENAS[String(m.home.abbr || "").toUpperCase()];
        const arenaTag = homeArenaInfo?.arenaName ? ` · Pabellón oficial: ${homeArenaInfo.arenaName} (${homeArenaInfo.arenaCity})` : "";
        const headerLine = `PARTIDO: ${m.away.name} (${m.away.abbr} ${m.away.recordAfter || ""}${m.away.isBackToBack ? ", en back-to-back" : ""}) ${m.away.score} - ${m.home.score} ${m.home.name} (${m.home.abbr} ${m.home.recordAfter || ""}${m.home.isBackToBack ? ", en back-to-back" : ""}) [${m.contextTag} · Margen ${m.margin} · Pace ${m.pace.toFixed(1)}${arenaTag}]`;
        const awayActaLine = `    · Acta: ${formatDetailedTeamLine(m.away, enr?.awayLog, enr?.awayAvgPtsFor || 0)}`;
        const homeActaLine = `    · Acta: ${formatDetailedTeamLine(m.home, enr?.homeLog, enr?.homeAvgPtsFor || 0)}`;
        const pbpBlockLine = pbpLines.length > 0 ? `  - Hitos Play-by-Play en pista: ${pbpLines.join(" | ")}` : "";

        const block = [
          headerLine,
          gameClincherLine,
          `  [VISITANTE — ${m.away.name} (${m.away.abbr})]`,
          awayActaLine,
          `    · Jugadores ${m.away.abbr}: ${formatTopRotLine(m.away.rotationPlayers, 4)}`,
          awayAbsLine,
          `  [LOCAL — ${m.home.name} (${m.home.abbr})]`,
          homeActaLine,
          `    · Jugadores ${m.home.abbr}: ${formatTopRotLine(m.home.rotationPlayers, 4)}`,
          homeAbsLine,
          quartersLine,
          breakdownLine,
          pbpBlockLine,
        ].filter(Boolean).join("\n");
        detailedMatchupBlockByEventId.set(m.eventId, block);

        const compactPanoramaBlock = [
          headerLine,
          gameClincherLine,
          `  [VISITANTE — ${m.away.name} (${m.away.abbr})]`,
          awayActaLine,
          `    · Jugadores ${m.away.abbr}: ${formatTopRotLine(m.away.rotationPlayers, 3)}`,
          awayAbsLine,
          `  [LOCAL — ${m.home.name} (${m.home.abbr})]`,
          homeActaLine,
          `    · Jugadores ${m.home.abbr}: ${formatTopRotLine(m.home.rotationPlayers, 3)}`,
          homeAbsLine,
          quartersLine,
          breakdownLine,
          pbpBlockLine,
        ].filter(Boolean).join("\n");
        panoramaMatchupBlockByEventId.set(m.eventId, compactPanoramaBlock);

        return block;
      });

      const slateBreakdownLeadersBlock = (() => {
        if (slateBreakdownRecords.length === 0) return "";
        const topBy = (key) => [...slateBreakdownRecords].sort((a, b) => (b[key] || 0) - (a[key] || 0))[0];
        const topPaint = topBy("paintPts");
        const topFb = topBy("fastBreakPts");
        const topTov = topBy("ptsOffTov");
        const topSec = topBy("secondChancePts");
        const topBench = topBy("benchPts");
        return [
          `<desglose_oficial_anotacion_nba_jornada>`,
          `Máximo en Puntos en la Pintura: ${topPaint.abbr} con ${topPaint.paintPts} PTS (${topPaint.paintMade}/${topPaint.paintAtt} en pintura, ${topPaint.mLabel})`,
          `Máximo en Contraataque (Fast Break): ${topFb.abbr} con ${topFb.fastBreakPts} PTS (${topFb.mLabel})`,
          `Máximo en Puntos tras Pérdida: ${topTov.abbr} con ${topTov.ptsOffTov} PTS (${topTov.mLabel})`,
          `Máximo en Segunda Oportunidad: ${topSec.abbr} con ${topSec.secondChancePts} PTS (${topSec.mLabel})`,
          `Máximo en Puntos de Banquillo: ${topBench.abbr} con ${topBench.benchPts} PTS (${topBench.mLabel})`,
          `</desglose_oficial_anotacion_nba_jornada>`,
        ].join("\n");
      })();

      const dayHeroicBlock = dailyHeroicClinchers.length > 0
        ? `CANASTAS DECISIVAS DE LA JORNADA (BUZZER BEATERS / GAME WINNERS VERIFICADOS): ${dailyHeroicClinchers.map((hc) => `#${hc.jersey} ${hc.playerName} (${hc.teamAbbr}, ${hc.scoreDisplay}) firmó un ${hc.shotType === "buzzer_beater" ? "Buzzer Beater sobre la bocina (BB · 0.0s)" : `Game Winner decisivo (GW · faltando ${hc.clock})`} en el ${hc.periodLabel} con ${hc.actionEs}`).join(" | ")}`
        : "";
      const daySeedSources = [{ uri: `https://www.nba.com/games?date=${gd.selectedDate}`, title: `NBA.com — Resultados y Actas Oficiales (${gd.selectedDate})` }, ...pressCtx.daySources].slice(0, 6);
      const mandatoryMatchupsIndex = gd.matchups
        .map((m, idx) => `${idx + 1}. ${m.away.abbr} ${m.away.score}-${m.home.score} ${m.home.abbr}`)
        .join(" | ");
      // Deterministic editorial partition prioritizing team quality (standings / win% of both teams)
      // as Criterion #1 for BOTH Foco Principal and Segundo Foco, with bounded drama/heroic/MVP tie-breakers.
      const editorialPartition = (() => {
        const list = Array.isArray(gd.matchups) ? gd.matchups : [];
        if (list.length === 0) {
          return { focus1: null, focus2: null, panorama: [], promptBlock: "" };
        }
        const teamWinPctByAbbr = new Map<string, number>();
        for (const tm of full.teams || []) {
          const gp = (tm.wins || 0) + (tm.losses || 0);
          if (gp > 0) {
            teamWinPctByAbbr.set(String(tm.abbreviation || "").toUpperCase(), (tm.wins + 1.5) / (gp + 3));
          }
        }
        const overtimeEventIds = new Set<string>();
        for (const m of list) {
          const ob = matchEnrichments.get(m.eventId)?.officialBreakdown;
          const pCount = Math.max(ob?.away?.periods?.length || 0, ob?.home?.periods?.length || 0);
          if (pCount > 4) overtimeEventIds.add(m.eventId);
        }
        const { focus1, focus2, panorama } = selectChronicleFocusMatchups(list, {
          heroicEventIds: new Set(Array.from(dailyHeroicByEventId.keys())),
          overtimeEventIds,
          mvpTeamAbbr: gd.mvpOfTheNight?.teamAbbr || "",
          statementTeamAbbr: gd.statementTeamWin?.teamAbbr || "",
          teamWinPctByAbbr,
        });
        const fmt = (m) =>
          `${m.away.name} (${m.away.abbr}) ${m.away.score}-${m.home.score} ${m.home.name} (${m.home.abbr})`;
        const lines: string[] = [
          `<mapa_editorial_sin_repeticion>`,
          `REPARTO EXCLUSIVO (cero partidos duplicados ni cifras recicladas entre secciones):`,
        ];
        if (list.length >= 3 && focus1 && focus2) {
          lines.push(`- CAPÍTULO 1 (Foco Principal — SOLO este partido): ${fmt(focus1)}.`);
          lines.push(`- CAPÍTULO 2 (Segundo Foco — SOLO este partido): ${fmt(focus2)}.`);
          lines.push(
            `- CAPÍTULO 3 (Panorama de la Cartelera — EXACTAMENTE estos ${panorama.length} partidos restantes): ${panorama.map((m, i) => `${i + 1}) ${fmt(m)}`).join(" | ")}.`
          );
        } else if (list.length === 2 && focus1 && focus2) {
          lines.push(`- CAPÍTULO 1 (Foco Principal): ${fmt(focus1)}.`);
          lines.push(`- CAPÍTULO 2 (Segundo Foco): ${fmt(focus2)}.`);
        } else if (focus1) {
          lines.push(`- CAPÍTULO 1: guion y duelos clave de ${fmt(focus1)}.`);
          lines.push(`- CAPÍTULO 2: ajustes de rotación, banquillo y desglose interior/exterior sin repetir el Capítulo 1.`);
        }
        lines.push(
          `- PIZARRAS: lectura colectiva transversal (sin repetir Cap 1-2 ni listar los 5 líderes laterales). HITOS: anomalías/rachas/Career Highs. CLAVES: 4 aprendizajes distintos (máx. 1 aparición por partido).`
        );
        lines.push(`</mapa_editorial_sin_repeticion>`);
        return { focus1, focus2, panorama, promptBlock: lines.join("\n") };
      })();

      const defendingChampionDayLine = buildDefendingChampionDossierLine(gd.seasonLabel, gd.selectedDate);
      const dayDossier = [
        `AVISO CRÍTICO DE MUNDO CERRADO: Jornada oficial NBA del ${gd.selectedDate} (Temporada ${gd.seasonLabel}). Tu memoria interna de entrenamiento está desactualizada varios años respecto a entrenadores actuales, traspasos, contratos y palmarés. NO des NINGÚN dato por supuesto fuera de los hechos explícitos de este dossier.`,
        `FECHA DE LA JORNADA NBA: ${gd.selectedDate} (Temporada ${gd.seasonLabel})`,
        defendingChampionDayLine,
        verifiedCoachesDayLine,
        `PULSO GLOBAL: ${gd.pulse.gamesCount} partidos disputados | Media puntos combinados: ${gd.pulse.avgTotalPoints.toFixed(1)} PTS (media liga: ${gd.pulse.leagueAvgTotalPoints.toFixed(1)}) | Finales apretados (<=5 pts): ${gd.pulse.closeGamesCount} | Palizas (>=15 pts): ${gd.pulse.blowoutsCount} | Victorias visitantes: ${gd.pulse.roadWinsCount}/${gd.pulse.gamesCount} | Ritmo medio (Pace): ${gd.pulse.avgPace.toFixed(1)}.`,
        `CHECKLIST DE PARTIDOS OBLIGATORIOS A RESEÑAR (TOTAL: ${gd.matchups.length}, PROHIBIDO OMITIR NINGUNO): ${mandatoryMatchupsIndex}`,
        editorialPartition.promptBlock,
        dayHeroicBlock,
        gd.statementTeamWin ? `GOLPE EN LA MESA COLECTIVO: ${gd.statementTeamWin.teamName} (${gd.statementTeamWin.summaryAdvanced}).` : "",
        tacticalCollectiveData?.dossierText || "",
        pressCtx.dayNotes.length > 0 ? `TELETIPOS DE PRENSA DE LOS PARTIDOS DE ESTA FECHA (${gd.selectedDate}):\n${pressCtx.dayNotes.slice(0, 12).map((n) => `  • ${n}`).join("\n")}` : "",
        ``,
        `QUINTETO IDEAL DE LA NOCHE (TOP 5 GAME SCORE):`,
        ...gd.idealFive.map((p, i) => `${i + 1}. ${p.playerName} (${getPlayerPosMeta(p.playerId, p.playerName)}${p.teamAbbr} ${p.isHome ? "vs" : "@"} ${p.opponentAbbr}, ${p.result}): ${p.points} PTS, ${p.rebounds} REB, ${p.assists} AST, ${p.stocks} ROB+TAP, ${p.fgm}/${p.fga} TC, ${p.fg3m}/${p.fg3a} T3, ${p.ftm}/${p.fta} TL, ${p.tsPct.toFixed(1)}% TS, ${p.turnovers} PER, ${Math.round(p.minutes)} MIN, ${p.plusMinus >= 0 ? `+${p.plusMinus}` : p.plusMinus} +/-, GmSc ${p.gameScore.toFixed(1)} (su media es ${p.ptsBaselineAvg.toFixed(1)} PTS)`),
        ``,
        `DESGLOSE EMPÍRICO COMPLETO DE LOS ${gd.matchups.length} PARTIDOS:`,
        ...detailedMatchupBlocks,
        ``,
        `EXPLOSIONES FRENTE A SU MEDIA: ${gd.explosions.length > 0 ? gd.explosions.slice(0, 6).map((e) => `${e.playerName} (${getPlayerPosMeta(e.playerId, e.playerName)}${e.teamAbbr} ${e.isHome ? "vs" : "@"} ${e.opponentAbbr}, ${e.result}): ${e.points} PTS (+${e.ptsDelta.toFixed(1)} vs media ${e.ptsAvg.toFixed(1)}), ${e.fgm}/${e.fga} TC, ${e.fg3m}/${e.fg3a} T3, ${e.tsPct.toFixed(1)}% TS, ${e.rebounds} REB, ${e.assists} AST, ${e.stocks} STK en ${Math.round(e.minutes)} MIN [${e.driverTag}]`).join(" | ") : "Ninguna extrema"}`,
        `BATACAZOS DE TITULARES: ${gd.slumps.length > 0 ? gd.slumps.slice(0, 5).map((s) => `${s.playerName} (${getPlayerPosMeta(s.playerId, s.playerName)}${s.teamAbbr} vs ${s.opponentAbbr}, ${s.result}): ${s.points} PTS (${s.ptsDelta.toFixed(1)} vs media ${s.ptsAvg.toFixed(1)}), ${s.fgm}/${s.fga} TC, ${s.fg3m}/${s.fg3a} T3, ${s.tsPct.toFixed(1)}% TS, ${s.turnovers} PER en ${Math.round(s.minutes)} MIN [${s.driverTag}]`).join(" | ") : "Ninguno acusado"}`,
        `CAMBIOS DE ROL / PICOS DE MINUTOS: ${gd.roleShifts.length > 0 ? gd.roleShifts.slice(0, 4).map((r) => `${r.playerName} (${r.teamAbbr} vs ${r.opponentAbbr}): ${r.minutes.toFixed(0)} MIN (+${r.minutesDelta.toFixed(1)} vs media ${r.minutesAvg.toFixed(0)}), ${r.usgEst.toFixed(1)}% USG, ${r.points}P/${r.rebounds}R/${r.assists}A con ${r.fga} TCI`).join(" | ") : "Rotaciones estables"}`,
        `RACHAS DESTACADAS: ${gd.streakShifts.length > 0 ? gd.streakShifts.slice(0, 6).map((st) => `${st.playerName} (${st.teamAbbr} vs ${st.opponentAbbr}): ${st.status === "broken" ? `RACHA ROTA tras ${st.streakCount} PJ` : `PROLONGA a ${st.streakCount} PJ`} en ${st.thresholdLabel} (${st.nightValueDisplay} hoy, media racha ${st.avgDuringStreak})`).join(" | ") : "Sin rachas largas alteradas"}`,
        `TRIPLES-DOBLES DE LA NOCHE: ${tripleDoublesNight.length > 0 ? tripleDoublesNight.join(" | ") : "Ninguno"} (Total dobles-dobles en la jornada: ${totalDoubleDoubles}${doubleDoublesNight.length > 0 ? `; destacados: ${doubleDoublesNight.slice(0, 4).join(" | ")}` : ""}).`,
        careerHighsNight.length > 0 ? `RÉCORDS PERSONALES DE CARRERA VERIFICADOS (CAREER HIGHS): ${careerHighsNight.map((s) => s.replace(/\*\*/g, "")).join(" | ")}` : "",
        `JUGADORES ESPAÑOLES EN LA JORNADA: ${spanishNightNotes.length > 0 ? spanishNightNotes.join(" | ") : "Ningún jugador español sumó minutos en pista esta fecha."}`,
      ].filter(Boolean).join("\n");

      const dailyEditorialBlock = buildEditorialDirectivesPromptBlock(editorialCfg, "daily");
      const totalGamesCount = gd.matchups.length;

      const capitulosInstruction = totalGamesCount >= 3
        ? `(Exactamente 3 capítulos separados por --- siguiendo <mapa_editorial_sin_repeticion>, cubriendo el 100% de los ${totalGamesCount} partidos sin duplicar ninguno. Formato por capítulo: "Título sin ** :: Párrafo 1\\n\\nPárrafo 2\\n\\nPárrafo 3".\n- CAPÍTULO 1 (Foco Principal) y CAPÍTULO 2 (Segundo Foco): cada uno cubre EXCLUSIVAMENTE su partido asignado con OBLIGATORIAMENTE 3 párrafos extensos (~85-115 palabras cada uno; PROHIBIDO resumir un foco en 1 párrafo). Título obligatorio Visitante-primero, Local-segundo sin ** ("Nombre Visitante XXX-YYY Nombre Local — Subtítulo táctico breve"): [P1] guion, parciales por cuarto y quiebre con cifras; [P2] claves colectivas (desglose NBA.com, Four Factors, tiro/pérdidas/rebote/banquillo); [P3] duelos individuales de ambos bandos, bajas verificadas y desenlace clutch/game winner si existe.\n- CAPÍTULO 3 (Panorama): empieza con "Resumen del resto de la cartelera :: " y redacta 1 mini-crónica de 4-5 frases (~115-150 palabras) por cada uno de los ${totalGamesCount - 2} partidos restantes, separadas por \\n\\n, abriendo cada una con "**Nombre Visitante XXX-YYY Nombre Local.** " y variando el arranque entre partidos.)`
        : `(Exactamente 2 capítulos separados por --- cubriendo los ${totalGamesCount} partidos. Formato: "Título sin ** :: Párrafo 1\\n\\nPárrafo 2\\n\\nPárrafo 3" con OBLIGATORIAMENTE 3 párrafos extensos (~85-115 palabras/párrafo) por capítulo; título Visitante-primero, Local-segundo sin ** en los focos de partido: [P1] guion y quiebre; [P2] claves colectivas; [P3] duelos individuales y desenlace.)`;

      const systemInstruction = [
        "<rol>",
        "Eres el analista jefe de RadarNBA en España. Escribes la crónica analítica de la jornada NBA con tono sobrio, frío y riguroso para explicar con cifras verificadas por qué ganó y perdió cada equipo.",
        "</rol>",
        "<reglas_rigor>",
        "1. MUNDO CERRADO Y PRUEBA NUMÉRICA INMEDIATA: Usa EXCLUSIVAMENTE datos del dossier (ante cualquier matiz de prensa, manda el acta oficial). Toda afirmación causal ('acierto exterior', 'pintura', 'banquillo', 'cerrojo defensivo', 'parcial') DEBE llevar su cifra exacta en esa misma frase. No inventes entrenadores (solo los verificados), Career Highs, ni hitos históricos vagos.",
        "2. GAME WINNERS Y CLUTCH (OBLIGATORIO): (a) Si un partido incluye `CANASTA GANADORA DECISIVA DEL PARTIDO`, destácala explícitamente (protagonista, reloj, **Buzzer Beater sobre la bocina** o **Game Winner decisivo**). (b) Si incluye `DESENLACE CLUTCH (últimos 5 min ≤5 pts)`, es OBLIGATORIO narrar el desenlace de esos minutos finales en su capítulo o mini-crónica.",
        "3. CERO MEZCLA DE EQUIPOS Y ETIQUETAS INTERNAS: Verifica SIEMPRE `[VISITANTE]` vs `[LOCAL]` antes de escribir 'respaldado/secundado/escoltado por': jamás presentes rivales como compañeros ni confundas local/visitante. Los datos `equipo:` y `pos:` son uso interno: PROHIBIDO copiar códigos como '[base/escolta (G)]', '(pos: G)' o '(equipo: IND)'. Si mencionas una demarcación, respeta el rol oficial.",
        "4. ARITMÉTICA, COHERENCIA CRONOLÓGICA, BAJAS Y DATOS OFICIALES: (a) Parciales y quiebre: solo escribe 'por N puntos (A-B)' si |A-B| === N; JAMÁS llames 'quiebre definitivo', 'golpe definitivo' ni 'sentenció' a un parcial o racha del 1Q/2Q si el partido siguió igualado o llegó al clutch, ni fusiones en la misma frase un parcial de la primera mitad con una canasta del tramo final como si ambos fueran el quiebre definitivo (verifica siempre el cuarto exacto del parcial). (b) Dobles-dobles/triples-dobles: estrictamente ≥2 o ≥3 categorías ≥10. (c) Bajas: SIEMPRE con nombre y apellido verificados y equipo exacto (o omítelas). (d) Vigente campeón: solo la franquicia de `VIGENTE CAMPEÓN OFICIAL DE LA NBA`. (e) Usa el `Pabellón oficial` del dossier y convierte pies a metros (1 pie = 0.305 m).",
        "</reglas_rigor>",
        "<estilo_y_disciplina>",
        `5. COBERTURA, CIFRAS Y TONO: Sigue \`<mapa_editorial_sin_repeticion>\` y cubre los ${totalGamesCount} partidos sin omitir ni duplicar ninguno. Escribe SIEMPRE en dígitos los marcadores, parciales, minutos y cantidades ("24-23", "parcial de 14-3", "3 puntos", "minuto 7"; PROHIBIDO en letras como "veinticuatro a veintitrés" o "catorce a tres"); usa letras solo para el ordinal del periodo ("primer/segundo/tercer/cuarto cuarto"). Evita hipérboles gratuitas ("épico", "memorable", "histórico", "imperial", "colosal", "heroico") salvo récords verificados, Buzzer Beaters, 2OT, remontadas ≥20 pts o ≥45 pts. Evita clichés, "los Los Angeles Lakers", "espalda con espalda" (usa "en back-to-back") y dorsales sueltos. Usa **negrita** SOLO para jugadores, equipos y una idea táctica breve por párrafo (nunca en titulares ni antes de ::).`,
        "</estilo_y_disciplina>",
        "<formato_exacto>",
        "===TITULAR===",
        "(1 línea sobria y analítica con foco táctico concreto, sin # ni **).",
        "===ENTRADILLA===",
        "(2 líneas sobre el pulso global de la jornada sin duplicar marcadores de los capítulos).",
        "===CAPITULOS_DINAMICOS===",
        capitulosInstruction,
        "===PIZARRAS===",
        "(EXACTAMENTE 3 párrafos fluidos sin viñetas ni '::' basados en `<lectura_tactica_colectiva_profunda>`, sin listar mecánicamente los 5 líderes laterales ni repetir Cap 1-2: [P1] Four Factors y creación AST%; [P2] Playtypes/Zonas de temporada vs mapa real de anotación de hoy; [P3] titulares vs banquillo, desviaciones vs media y back-to-back).",
        "===HITOS===",
        "(2 párrafos narrativos sobre Career Highs verificados, triples-dobles, explosiones/batacazos frente a la media, picos de minutos y rachas, sin repetir Cap 1-2).",
        "===ESPANOLES===",
        "(1 párrafo conciso con minutos, tiro y contexto si jugaron españoles, o 1 frase sobria si no sumó ninguno).",
        "===CLAVES===",
        '(EXACTAMENTE 4 líneas distintas, formato "Título corto sin ** :: Explicación causal de 1-2 frases con datos": [1] tendencia macro; [2] factor silencioso; [3] alerta de forma/rol/racha; [4] lección de cierre clutch o defensa, sin repetir partidos).',
        "</formato_exacto>",
        dailyEditorialBlock,
      ].filter(Boolean).join("\n");

      const expandFocusChapterIfShort = async (
        chapter: { kicker: string; title: string; body: string },
        matchup: any,
        ctx: {
          isServerless: boolean;
          seedSources: Array<{ uri: string; title: string }>;
          fourFactorLine?: string;
          recapDigest?: string;
          recapHeadline?: string;
          pressNotes?: string[];
          dayChampionCtx: { seasonLabel?: string; dateIso?: string };
        }
      ): Promise<{ kicker: string; title: string; body: string }> => {
        if (!chapter || !matchup) return chapter;
        const depth = assessFocusChapterDepth(chapter);
        if (!depth.isUnderdeveloped) return chapter;
        const baseBlock = detailedMatchupBlockByEventId.get(matchup.eventId) || "";
        if (!baseBlock) return chapter;

        const matchAbbrs = new Set([matchup.away.abbr, matchup.home.abbr]);
        const matchCoaches = Array.from(liveCoaches.entries())
          .filter(([abbr]) => matchAbbrs.has(abbr))
          .map(([abbr, name]) => `${abbr}: ${name}`)
          .join(" | ");
        const recapLine =
          ctx.recapDigest || ctx.recapHeadline
            ? `CRÓNICA AP/ESPN DEL PARTIDO: ${ctx.recapHeadline ? `${ctx.recapHeadline}. ` : ""}${ctx.recapDigest || ""}`
            : Array.isArray(ctx.pressNotes) && ctx.pressNotes.length > 0
            ? `TELETIPO DE PRENSA DEL PARTIDO: ${ctx.pressNotes.slice(0, 3).join(" | ")}`
            : "";

        const focusDossier = [
          `FECHA DE LA JORNADA NBA: ${gd.selectedDate} (Temporada ${gd.seasonLabel}).`,
          defendingChampionDayLine,
          matchCoaches ? `ENTRENADORES PRINCIPALES VERIFICADOS: ${matchCoaches}` : "",
          `CAPÍTULO A DESARROLLAR: ${chapter.kicker} — ${matchup.away.name} ${matchup.away.score}-${matchup.home.score} ${matchup.home.name}`,
          baseBlock,
          ctx.fourFactorLine ? `  - ${ctx.fourFactorLine}` : "",
          recapLine,
        ]
          .filter(Boolean)
          .join("\n\n");

        const focusSys = [
          "Eres el analista táctico jefe de RadarNBA en España. Redacta UN capítulo de foco en profundidad sobre el partido adjunto con tono sobrio, analítico y riguroso.",
          "ESTRUCTURA OBLIGATORIA: EXACTAMENTE 3 párrafos en el array `paragraphs` (~85-115 palabras cada uno; PROHIBIDO condensar en 1-2 párrafos):",
          "- paragraphs[0]: guion cronológico, ritmo, flujo por cuartos y quiebre del marcador con cifras exactas.",
          "- paragraphs[1]: claves tácticas colectivas probadas con cifras exactas (Four Factors, pintura vs triple, pérdidas, rebote, banquillo).",
          "- paragraphs[2]: duelos individuales de ambos bandos (sin mezclar rivales como compañeros; verifica `[VISITANTE]` vs `[LOCAL]`), bajas verificadas con nombre y apellido, y desenlace (OBLIGATORIO narrar Game Winner/Buzzer Beater y tramo clutch ≤5 pts en los últimos 5 minutos si figuran en el dossier).",
          "RIGOR: Usa EXCLUSIVAMENTE datos, pabellón oficial y entrenadores verificados del dossier. Escribe SIEMPRE en dígitos los marcadores, parciales, minutos y cantidades (ej. '24-23', 'parcial de 14-3', '3 puntos', 'minuto 7'; PROHIBIDO escribir números en letras, salvo el ordinal del cuarto: primer/segundo/tercer/cuarto cuarto). COHERENCIA CRONOLÓGICA: JAMÁS llames 'quiebre definitivo' ni 'golpe definitivo' a una racha del 1Q/2Q si el partido siguió igualado o llegó al tramo final, ni fusiones un parcial temprano con una canasta clutch en la misma frase como un único quiebre (respeta el cuarto exacto de cada parcial). El metadato `pos:` es uso interno (PROHIBIDO copiar corchetes o códigos tras el nombre). Sin hipérboles gratuitas ni viñetas. Usa **negrita** solo para jugadores, equipos y una idea táctica breve por párrafo.",
          'FORMATO DE SALIDA: Devuelve ÚNICAMENTE un JSON válido con la forma { "paragraphs": ["Párrafo 1...", "Párrafo 2...", "Párrafo 3..."] }.',
          dailyEditorialBlock,
        ]
          .filter(Boolean)
          .join("\n");

        const focusJsonSchema = {
          type: "object",
          properties: {
            paragraphs: {
              type: "array",
              items: { type: "string" },
            },
          },
          required: ["paragraphs"],
        };

        try {
          const focusBudgetMs = ctx.isServerless ? 15000 : 21000;
          const call = generateWithGeminiCascade({
            systemInstruction: focusSys,
            contents: focusDossier,
            seedSources: ctx.seedSources,
            isServerless: ctx.isServerless,
            budgetMs: focusBudgetMs,
            enableGoogleSearch: false,
            temperature: 0.5,
            responseMimeType: "application/json",
            responseJsonSchema: focusJsonSchema,
          });
          const timer = new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error(`Timeout ${focusBudgetMs}ms en expansión de ${chapter.kicker}`)), focusBudgetMs + 400)
          );
          const resp = (await Promise.race([call, timer])) as any;
          const rawOut = String(resp?.text || "").trim();
          if (!rawOut || rawOut.length < 240) return chapter;
          const { body: bodyRaw } = parseStructuredFocusResponse(rawOut);
          if (!bodyRaw || bodyRaw.length < 180) return chapter;
          const verifiedSrcText = [ctx.recapDigest || "", ctx.recapHeadline || "", ...(ctx.pressNotes || [])].join(" ");
          const cleanedBody = sanitizeEditorialSpanishGrammar(
            reconcileVerifiedFoulOutTimings(
              sanitizeUnverifiedCoachClaims(bodyRaw, verifiedNightPlayerNames, verifiedNightCoaches, verifiedSrcText),
              nightVerifiedFoulOuts
            ),
            { ...ctx.dayChampionCtx, sectionContext: `${chapter.title} ${bodyRaw}` }
          ).trim();
          const newDepth = assessFocusChapterDepth({ title: chapter.title, body: cleanedBody });
          const improved =
            (newDepth.paragraphCount >= 3 && newDepth.wordCount >= 180) ||
            (newDepth.paragraphCount > depth.paragraphCount && newDepth.wordCount >= depth.wordCount + 45);
          if (improved) {
            console.info(
              `[RadarNBA] ${chapter.kicker} expandido automáticamente (${depth.paragraphCount}p/${depth.wordCount}w -> ${newDepth.paragraphCount}p/${newDepth.wordCount}w)`
            );
            return { ...chapter, body: cleanedBody };
          }
          return chapter;
        } catch (expErr) {
          console.info(
            `[RadarNBA] Expansión automática de ${chapter.kicker} omitida (${expErr instanceof Error ? expErr.message.slice(0, 100) : "error"})`
          );
          return chapter;
        }
      };

      const nightVerifiedFoulOuts = [];
      for (const enr of matchEnrichments.values()) {
        if (Array.isArray(enr?.pbp?.foulOuts)) {
          for (const fo of enr.pbp.foulOuts) {
            nightVerifiedFoulOuts.push({ name: fo.playerName, foulOutPeriod: fo.periodLabel, foulOutClock: fo.clock });
          }
        }
      }

      if (dailyVersion === "v2_tactical") {
        const slateRadar = computeSlateTacticalRadar(gd, matchEnrichments, full?.teams || []);
        const useDedicatedPanorama = editorialPartition.panorama.length >= 3;
        const callAFullEventIds = new Set<string>([
          ...(editorialPartition.focus1 ? [editorialPartition.focus1.eventId] : []),
          ...(editorialPartition.focus2 ? [editorialPartition.focus2.eventId] : []),
          ...Array.from(dailyHeroicByEventId.keys()),
        ]);

        const v2MatchupBlocks = gd.matchups.map((m, idx) => {
          const fourFactorLine = slateRadar.perGameTacticalLines.get(m.eventId);
          if (!useDedicatedPanorama || callAFullEventIds.has(m.eventId)) {
            const baseBlock = detailedMatchupBlocks[idx];
            return [baseBlock, fourFactorLine ? `  - ${fourFactorLine}` : ""].filter(Boolean).join("\n");
          }
          // Compact 1-line summary for Panorama games in Call A (Call B receives the full block + full AP recap)
          const enr = matchEnrichments.get(m.eventId);
          const aTop = m.away.topPlayer;
          const hTop = m.home.topPlayer;
          const aStr = aTop ? `${aTop.playerName} (${m.away.abbr}) ${aTop.points}P/${aTop.rebounds}R/${aTop.assists}A` : m.away.abbr;
          const hStr = hTop ? `${hTop.playerName} (${m.home.abbr}) ${hTop.points}P/${hTop.rebounds}R/${hTop.assists}A` : m.home.abbr;
          const clutchTag = enr?.pbp?.clutchExecution?.isClutchGame ? " · CLUTCH ≤5 pts últimos 5m" : "";
          return `RESUMEN PANORAMA (redactado en bloque aparte): ${m.away.abbr} ${m.away.score}-${m.home.score} ${m.home.abbr} [${m.contextTag} · Margen ${m.margin} · Pace ${m.pace.toFixed(1)}${clutchTag}] | Líderes: ${aStr} vs ${hStr}${fourFactorLine ? ` | ${fourFactorLine}` : ""}`;
        });

        const slateRecapBlocks: string[] = [];
        const callARecapBlocks: string[] = [];
        const slateDirectQuoteBlocks: string[] = [];
        for (const m of gd.matchups) {
          const rec = espnSlateRecaps.digestsByEventId.get(m.eventId);
          if (rec && (rec.digest || rec.headline)) {
            const recapEntry = `[${m.away.abbr} ${m.away.score}-${m.home.score} ${m.home.abbr}] ${rec.headline ? `Titular AP/ESPN: ${rec.headline}. ` : ""}${rec.digest}`;
            slateRecapBlocks.push(recapEntry);
            if (!useDedicatedPanorama || callAFullEventIds.has(m.eventId)) {
              callARecapBlocks.push(recapEntry);
            }
            if (Array.isArray(rec.directQuotes) && rec.directQuotes.length > 0) {
              for (const dq of rec.directQuotes) {
                slateDirectQuoteBlocks.push(`[${m.away.abbr} vs ${m.home.abbr}] ${dq}`);
              }
            }
          }
        }

        const dedupSourcesMap = new Map<string, { uri: string; title: string }>();
        for (const s of [
          { uri: `https://www.nba.com/games?date=${gd.selectedDate}`, title: `NBA.com — Resultados y Actas Oficiales (${gd.selectedDate})` },
          ...espnSlateRecaps.sources,
          ...pressCtx.daySources,
        ]) {
          if (s?.uri && !dedupSourcesMap.has(s.uri)) {
            dedupSourcesMap.set(s.uri, s);
          }
        }
        const v2SeedSources = Array.from(dedupSourcesMap.values()).slice(0, 8);

        const v2PartitionBlock = useDedicatedPanorama
          ? editorialPartition.promptBlock.replace(
              /- CAPÍTULO 3 \(Panorama de la Cartelera[^\n]*\n?/,
              `- CAPÍTULO 3 (Panorama — SE REDACTA APARTE; NO lo escribas en CAPITULOS_DINAMICOS).\n`
            )
          : editorialPartition.promptBlock;

        const v2DayDossier = [
          `JORNADA NBA ${gd.selectedDate} (Temporada ${gd.seasonLabel}) — Acta oficial RadarNBA + desglose NBA.com + Four Factors + AP/ESPN.`,
          defendingChampionDayLine,
          verifiedCoachesDayLine,
          `PULSO GLOBAL: ${gd.pulse.gamesCount} partidos | Media puntos combinados: ${gd.pulse.avgTotalPoints.toFixed(1)} PTS (media liga: ${gd.pulse.leagueAvgTotalPoints.toFixed(1)}) | Finales apretados (<=5 pts): ${gd.pulse.closeGamesCount} | Palizas (>=15 pts): ${gd.pulse.blowoutsCount} | Victorias visitantes: ${gd.pulse.roadWinsCount}/${gd.pulse.gamesCount} | Pace medio: ${gd.pulse.avgPace.toFixed(1)}.`,
          useDedicatedPanorama
            ? `PARTIDOS DE LA JORNADA (${gd.matchups.length}; en CAPITULOS_DINAMICOS redacta SOLO Capítulos 1 y 2): ${mandatoryMatchupsIndex}`
            : `CHECKLIST OBLIGATORIO (${gd.matchups.length} partidos, CERO OMISIÓN): ${mandatoryMatchupsIndex}`,
          v2PartitionBlock,
          dayHeroicBlock,
          gd.statementTeamWin ? `GOLPE EN LA MESA COLECTIVO: ${gd.statementTeamWin.teamName} (${gd.statementTeamWin.summaryAdvanced}).` : "",
          `<radar_tactico_four_factors_jornada>\n${slateRadar.dossierText}\n</radar_tactico_four_factors_jornada>`,
          tacticalCollectiveData?.dossierText || slateBreakdownLeadersBlock,
          ``,
          `QUINTETO IDEAL DE LA NOCHE (TOP 5 GAME SCORE):`,
          ...gd.idealFive.map((p, i) => `${i + 1}. ${p.playerName} (${getPlayerPosMeta(p.playerId, p.playerName)}${p.teamAbbr} ${p.isHome ? "vs" : "@"} ${p.opponentAbbr}, ${p.result}): ${p.points} PTS, ${p.rebounds} REB, ${p.assists} AST, ${p.stocks} ROB+TAP, ${p.fgm}/${p.fga} TC, ${p.fg3m}/${p.fg3a} T3, ${p.ftm}/${p.fta} TL, ${p.tsPct.toFixed(1)}% TS, ${p.turnovers} PER, ${Math.round(p.minutes)} MIN, ${p.plusMinus >= 0 ? `+${p.plusMinus}` : p.plusMinus} +/-, GmSc ${p.gameScore.toFixed(1)} (media ${p.ptsBaselineAvg.toFixed(1)} PTS)`),
          ``,
          useDedicatedPanorama
            ? `DESGLOSE COMPLETO DE FOCOS Y CLUTCH/CLINCHERS (+ RESUMEN BREVE DEL RESTO):`
            : `DESGLOSE EMPÍRICO Y FOUR FACTORS DE LOS ${gd.matchups.length} PARTIDOS:`,
          ...v2MatchupBlocks,
          ``,
          callARecapBlocks.length > 0
            ? `<cronicas_ap_espn_cartelera_completa (${callARecapBlocks.length}/${gd.matchups.length} partidos prioritarios)>\n${callARecapBlocks.join("\n")}\n</cronicas_ap_espn_cartelera_completa>`
            : pressCtx.dayNotes.length > 0
            ? `TELETIPOS DE PRENSA (${gd.selectedDate}):\n${pressCtx.dayNotes.slice(0, 8).map((n) => `  • ${n}`).join("\n")}`
            : "",
          slateDirectQuoteBlocks.length > 0
            ? `<citas_directas_verificadas_postpartido>\n${slateDirectQuoteBlocks.slice(0, 12).join("\n")}\n</citas_directas_verificadas_postpartido>`
            : `<citas_directas_verificadas_postpartido>NINGUNA extraída en AP/ESPN; escribe NINGUNA salvo cita textual real en primera persona verificada en web.</citas_directas_verificadas_postpartido>`,
          ``,
          `EXPLOSIONES FRENTE A SU MEDIA: ${gd.explosions.length > 0 ? gd.explosions.slice(0, 6).map((e) => `${e.playerName} (${getPlayerPosMeta(e.playerId, e.playerName)}${e.teamAbbr} ${e.isHome ? "vs" : "@"} ${e.opponentAbbr}, ${e.result}): ${e.points} PTS (+${e.ptsDelta.toFixed(1)} vs media ${e.ptsAvg.toFixed(1)}), ${e.fgm}/${e.fga} TC, ${e.fg3m}/${e.fg3a} T3, ${e.tsPct.toFixed(1)}% TS, ${e.rebounds} REB, ${e.assists} AST, ${e.stocks} STK en ${Math.round(e.minutes)} MIN [${e.driverTag}]`).join(" | ") : "Ninguna extrema"}`,
          `BATACAZOS DE TITULARES: ${gd.slumps.length > 0 ? gd.slumps.slice(0, 5).map((s) => `${s.playerName} (${getPlayerPosMeta(s.playerId, s.playerName)}${s.teamAbbr} vs ${s.opponentAbbr}, ${s.result}): ${s.points} PTS (${s.ptsDelta.toFixed(1)} vs media ${s.ptsAvg.toFixed(1)}), ${s.fgm}/${s.fga} TC, ${s.fg3m}/${s.fg3a} T3, ${s.tsPct.toFixed(1)}% TS, ${s.turnovers} PER en ${Math.round(s.minutes)} MIN [${s.driverTag}]`).join(" | ") : "Ninguno acusado"}`,
          `CAMBIOS DE ROL / PICOS DE MINUTOS: ${gd.roleShifts.length > 0 ? gd.roleShifts.slice(0, 4).map((r) => `${r.playerName} (${r.teamAbbr} vs ${r.opponentAbbr}): ${r.minutes.toFixed(0)} MIN (+${r.minutesDelta.toFixed(1)} vs media ${r.minutesAvg.toFixed(0)}), ${r.usgEst.toFixed(1)}% USG, ${r.points}P/${r.rebounds}R/${r.assists}A con ${r.fga} TCI`).join(" | ") : "Rotaciones estables"}`,
          `RACHAS DESTACADAS: ${gd.streakShifts.length > 0 ? gd.streakShifts.slice(0, 6).map((st) => `${st.playerName} (${st.teamAbbr} vs ${st.opponentAbbr}): ${st.status === "broken" ? `RACHA ROTA tras ${st.streakCount} PJ` : `PROLONGA a ${st.streakCount} PJ`} en ${st.thresholdLabel} (${st.nightValueDisplay} hoy, media racha ${st.avgDuringStreak})`).join(" | ") : "Sin rachas largas alteradas"}`,
          `TRIPLES-DOBLES DE LA NOCHE: ${tripleDoublesNight.length > 0 ? tripleDoublesNight.join(" | ") : "Ninguno"} (Total dobles-dobles: ${totalDoubleDoubles}${doubleDoublesNight.length > 0 ? `; destacados: ${doubleDoublesNight.slice(0, 4).join(" | ")}` : ""}).`,
          careerHighsNight.length > 0 ? `RÉCORDS PERSONALES DE CARRERA VERIFICADOS (CAREER HIGHS): ${careerHighsNight.map((s) => s.replace(/\*\*/g, "")).join(" | ")}` : "",
          `JUGADORES ESPAÑOLES EN LA JORNADA: ${spanishNightNotes.length > 0 ? spanishNightNotes.join(" | ") : "Ningún jugador español sumó minutos en pista esta fecha."}`,
        ].filter(Boolean).join("\n");

        const v2CapitulosInstruction = useDedicatedPanorama
          ? `(EXACTAMENTE 2 capítulos separados por --- siguiendo Capítulos 1 y 2 de <mapa_editorial_sin_repeticion>; el Capítulo 3 se redacta aparte. Formato por capítulo: "Nombre Visitante XXX-YYY Nombre Local — Subtítulo táctico breve :: Párrafo 1\\n\\nPárrafo 2\\n\\nPárrafo 3", sin ** en el título y SIEMPRE Visitante-primero, Local-segundo. Cada capítulo lleva OBLIGATORIAMENTE 3 párrafos extensos de ~85-115 palabras cada uno [≥240 palabras/capítulo]: [P1] guion, ritmo, parciales por cuarto y quiebre con cifras exactas; [P2] claves colectivas probadas (desglose NBA.com, Four Factors, tiro/pintura, pérdidas, rebote o banquillo); [P3] duelos individuales de ambos bandos, bajas verificadas y desenlace clutch/game winner si aplica.)`
          : totalGamesCount >= 3
          ? `(EXACTAMENTE 3 capítulos separados por --- siguiendo <mapa_editorial_sin_repeticion>, cero duplicados. Formato: "Título sin ** :: Párrafo 1\\n\\nPárrafo 2\\n\\nPárrafo 3".\n- CAPÍTULOS 1 y 2 (Focos): título Visitante-primero, Local-segundo sin ** ("Nombre Visitante XXX-YYY Nombre Local — Subtítulo táctico breve") y OBLIGATORIAMENTE 3 párrafos extensos (~85-115 palabras/párrafo, ≥240 palabras/capítulo): [P1] guion, parciales y quiebre; [P2] claves colectivas con cifras; [P3] duelos individuales, bajas verificadas y desenlace clutch/game winner.\n- CAPÍTULO 3 (Panorama): empieza con "Resumen del resto de la cartelera :: " y redacta ${totalGamesCount - 2} mini-crónicas de 4-5 frases (~120-155 palabras cada una) separadas por \\n\\n, abriendo cada una con "**Nombre Visitante XXX-YYY Nombre Local.** ".)`
          : `(EXACTAMENTE 2 capítulos separados por --- cubriendo los ${totalGamesCount} partidos. Formato: "Título sin ** :: Párrafo 1\\n\\nPárrafo 2\\n\\nPárrafo 3", OBLIGATORIO 3 párrafos extensos (~85-115 palabras/párrafo) por capítulo y título Visitante-primero, Local-segundo en cada foco de partido: [P1] guion y quiebre; [P2] claves colectivas; [P3] duelos individuales y desenlace.)`;

        const v2SystemInstruction = [
          "<rol>",
          "Eres el analista táctico jefe de RadarNBA en España. Redactas la crónica diaria de la jornada NBA con tono sobrio, analítico, preciso y sin grandilocuencia: explica con cifras verificadas POR QUÉ ganó y perdió cada equipo, los tramos clave y el desenlace de cada partido.",
          "</rol>",
          "<reglas_rigor>",
          "1. FUENTES Y PRUEBA NUMÉRICA INMEDIATA: En marcadores, estadísticas, Four Factors, desglose oficial NBA.com, parciales y bajas MANDA SIEMPRE el acta del dossier. Usa `<cronicas_ap_espn_cartelera_completa>` y búsqueda web en vivo solo para esquemas defensivos reales, lesiones en pista y declaraciones textuales. Toda afirmación causal ('acierto exterior', 'dominio en pintura', 'banquillo', 'cerrojo defensivo', 'parcial') DEBE llevar su cifra exacta en esa misma frase. No inventes esquemas tácticos, entrenadores (solo los verificados en el dossier/AP), Career Highs ni hitos históricos vagos (si citas un récord, indica estadística, umbral y ámbito exactos).",
          "2. GAME WINNERS Y DESENLACES CLUTCH (OBLIGATORIO): (a) Si un partido incluye `CANASTA GANADORA DECISIVA DEL PARTIDO`, destácala SIEMPRE explícitamente (protagonista, reloj, tipo de tiro: **Buzzer Beater sobre la bocina** o **Game Winner decisivo**). (b) Si un partido incluye `DESENLACE CLUTCH (últimos 5 min ≤5 pts)`, es OBLIGATORIO narrar el desenlace de esos minutos finales (canastas decisivas, acierto o pérdidas en el clutch, última posesión y tiempos muertos) en su capítulo o mini-crónica.",
          "3. CERO MEZCLA DE EQUIPOS Y ETIQUETAS INTERNAS: Verifica SIEMPRE `[VISITANTE]` vs `[LOCAL]` antes de escribir 'respaldado/secundado/escoltado por': jamás presentes a jugadores rivales como compañeros ni atribuyas 'local' al visitante o viceversa. El metadato `pos:` es solo referencia interna: PROHIBIDO copiar códigos o corchetes como '[base/escolta (G)]' o '(pos: G)' tras el nombre. No hace falta mencionar la posición; si lo haces, respeta el rol oficial (nunca 'pívot' a un G/F ni 'base' a un C).",
          "4. ARITMÉTICA, COHERENCIA CRONOLÓGICA, BAJAS Y DATOS OFICIALES: (a) Parciales y quiebre: solo escribe 'por N puntos (A-B)' si |A-B| === N; si la máxima desventaja difiere del marcador al final del cuarto, sepáralos. JAMÁS llames 'quiebre definitivo', 'golpe definitivo' ni 'sentenció' a un parcial o racha del 1Q/2Q cuando el partido siguió igualado o se resolvió en el tramo final/clutch, ni fusiones en la misma frase una racha de la primera mitad con una canasta de los últimos minutos como si ambos formaran el mismo quiebre definitivo (verifica siempre el cuarto exacto del parcial). (b) Dobles-dobles/triples-dobles: exigen estrictamente ≥2 o ≥3 categorías ≥10 (nunca llames doble-doble a 28 pts y 9 reb, ni 'doble-doble en robos'). (c) Bajas: PROHIBIDO citar bajas anónimas; nombra siempre con nombre y apellido a los jugadores verificados en `[VISITANTE]`/`[LOCAL]` o AP/ESPN, o omítelo. (d) Vigente campeón: reserva 'vigente(s) campeón(es)' SOLO a la franquicia en `VIGENTE CAMPEÓN OFICIAL DE LA NBA`. (e) Usa siempre el `Pabellón oficial` del dossier y convierte pies a metros (1 pie = 0.305 m; pista = 28.65 m).",
          "</reglas_rigor>",
          "<estilo_y_disciplina>",
          `5. NO REPETICIÓN, CIFRAS Y TONO: Sigue \`<mapa_editorial_sin_repeticion>\` sin duplicar partidos ni reciclar cifras entre secciones (tampoco copies en PIZARRAS las 4 fichas del Radar ni listes los 5 líderes del panel lateral). Escribe SIEMPRE en dígitos todos los marcadores, parciales, minutos, ventajas y cantidades (ej. "24-23", "parcial de 14-3", "56-54", "3 puntos", "minuto 7"; PROHIBIDO escribir resultados o cantidades con letras como "veinticuatro a veintitrés" o "catorce a tres"); reserva las letras únicamente para el ordinal del periodo ("primer cuarto", "segundo cuarto", "tercer cuarto", "cuarto cuarto"). Evita hipérboles ("memorable", "épico", "histórico", "imperial", "monumental", "colosal", "heroico") en liga regular salvo récords verificados, Buzzer Beaters, 2OT, remontadas ≥20 pts o ≥45 pts. Evita clichés ("Cabe destacar", "Sin lugar a dudas", "En conclusión", "el reverso de la moneda"), "los Los Angeles Lakers", "espalda con espalda" (usa "en back-to-back") y dorsales sueltos sin nombre. Usa **negrita** SOLO para jugadores, equipos y una idea táctica breve por párrafo (nunca en titulares ni títulos).`,
          "</estilo_y_disciplina>",
          "<formato_exacto>",
          "===TITULAR===",
          "(1 línea sobria y analítica con foco táctico concreto, sin # ni **).",
          "===ENTRADILLA===",
          "(2 líneas sobre el pulso global de la jornada —ritmo, tanteo, triunfos visitantes o cierres ajustados— sin repetir marcadores de los capítulos).",
          "===RADAR_TACTICO===",
          '(EXACTAMENTE 4 líneas en este orden exacto, sin numeración, formato "Título táctico breve sin ** || Explicación causal de 1-2 frases con cifras ganadores vs perdedores y líder": [1] eFG%; [2] TOV%; [3] OREB%; [4] FTr).',
          "===CAPITULOS_DINAMICOS===",
          v2CapitulosInstruction,
          "===PIZARRAS===",
          "(EXACTAMENTE 3 párrafos fluidos sin viñetas ni '::' basados en `<lectura_tactica_colectiva_profunda>`: [P1] lectura integrada de los 4 Four Factors y creación colectiva AST%; [P2] choque de estilos/Playtypes de temporada cruzado con el mapa real de anotación de hoy, distinguiendo identidad de temporada vs ejecución de hoy; [P3] profundidad de rotaciones titulares/banquillo, mayores desviaciones vs media e impacto del back-to-back).",
          "===HITOS===",
          "(2 párrafos narrativos sobre récords/Career Highs verificados, triples-dobles, explosiones/batacazos frente a la media, cambios de rol y rachas prolongadas o rotas, sin repetir Cap 1-2).",
          "===ESPANOLES===",
          "(1 párrafo conciso con minutos, tiro y contexto si jugaron españoles, o 1 frase sobria si no sumó ninguno).",
          "===VOCES_NOCHE===",
          '(SOLO citas textuales REALES en PRIMERA PERSONA de `<citas_directas_verificadas_postpartido>` o comillas verificadas en web de esta fecha. 1-3 líneas en formato: "Nombre completo | ABBR | Cruce ej. POR vs BOS | Cita en español natural en primera persona, sin comillas externas | Medio". Ejemplo válido: "Jalen Brunson | NYK | NYK vs BOS | Sabíamos que si protegíamos el rebote defensivo en el último cuarto tendríamos la última palabra | AP". PROHIBIDO texto en inglés o frases narrativas de periodista en tercera persona. Si no hay citas reales en primera persona, escribe ÚNICAMENTE: NINGUNA).',
          "===CLAVES===",
          '(EXACTAMENTE 4 líneas distintas, formato "Título corto sin ** :: Explicación causal de 1-2 frases con cifras": [1] tendencia macro; [2] factor silencioso distinto al Foco 1; [3] alerta de forma/rol/racha; [4] lección de cierre clutch o defensa en otro cruce).',
          "</formato_exacto>",
          dailyEditorialBlock,
        ].filter(Boolean).join("\n");

        // Build dedicated parallel Panorama call when there are 3+ Panorama games so LLM output budget
        // is NEVER compressed into cold 1-sentence summaries.
        const buildDedicatedPanoramaRequest = () => {
          const panGames = editorialPartition.panorama;
          const panAbbrs = new Set(panGames.flatMap((m) => [m.away.abbr, m.home.abbr]));
          const panCoaches = Array.from(liveCoaches.entries())
            .filter(([abbr]) => panAbbrs.has(abbr))
            .map(([abbr, name]) => `${abbr}: ${name}`)
            .join(" | ");
          const panBlocks = panGames.map((m, i) => {
            const base = panoramaMatchupBlockByEventId.get(m.eventId) || detailedMatchupBlockByEventId.get(m.eventId) || "";
            const ffLine = slateRadar.perGameTacticalLines.get(m.eventId);
            const rec = espnSlateRecaps.digestsByEventId.get(m.eventId);
            const pressNotes = pressCtx?.byMatchup?.get(`${m.away.abbr}@${m.home.abbr}`)?.notes || [];
            const recapLine = rec && (rec.digest || rec.headline)
              ? `  - Crónica AP/ESPN del partido: ${rec.headline ? `${rec.headline}. ` : ""}${rec.digest}`
              : pressNotes.length > 0
              ? `  - Teletipo de prensa: ${pressNotes.slice(0, 2).join(" | ")}`
              : "";
            return [
              `### PARTIDO ${i + 1} DE ${panGames.length} [eventId: ${m.eventId}]: ${m.away.name} ${m.away.score}-${m.home.score} ${m.home.name}`,
              base,
              ffLine ? `  - ${ffLine}` : "",
              recapLine,
            ]
              .filter(Boolean)
              .join("\n");
          });

          const panoramaDossier = [
            `FECHA DE LA JORNADA NBA: ${gd.selectedDate} (Temporada ${gd.seasonLabel}).`,
            defendingChampionDayLine,
            panCoaches ? `ENTRENADORES PRINCIPALES VERIFICADOS (ESPN EN VIVO): ${panCoaches}` : "",
            `PARTIDOS ASIGNADOS EN EXCLUSIVA AL PANORAMA DE LA CARTELERA (TOTAL: ${panGames.length}, RESEÑAR TODOS EN ESTE MISMO ORDEN SIN OMITIR NINGUNO):`,
            panGames
              .map((m, idx) => `${idx + 1}. [eventId: ${m.eventId}] ${m.away.name} ${m.away.score}-${m.home.score} ${m.home.name}`)
              .join("\n"),
            ``,
            ...panBlocks,
          ]
            .filter(Boolean)
            .join("\n\n");

          const panoramaSystemInstruction = [
            "<rol>",
            `Eres el analista sénior de RadarNBA en España. Redacta exclusivamente 'Panorama de la Cartelera': EXACTAMENTE ${panGames.length} mini-crónicas independientes (una por partido, en el orden exacto del dossier) con tono sobrio, analítico y sin hipérboles.`,
            "</rol>",
            "<estructura_y_ritmo>",
            "1. EXTENSIÓN Y VARIEDAD: Cada partido ocupa 1 único párrafo desarrollado de 4-5 frases (115-155 palabras; PROHIBIDO resúmenes telegráficos de 1-2 frases). Varía el arranque entre partidos consecutivos (evita repetir la fórmula mecánica '[Jugador] anotó X puntos para liderar...').",
            "2. CONTENIDO POR MINI-CRÓNICA: Integra con naturalidad: (a) guion y parciales por cuarto / quiebre del partido; (b) razón táctica colectiva probada con cifras exactas en la misma frase (pintura, triple, banquillo, pérdidas, rebote); (c) líder ganador y escudero del MISMO equipo; (d) quién sostuvo al perdedor y qué factor real le condenó (no llames 'noche espesa en el tiro' a un eFG ≥52%).",
            "3. GAME WINNERS Y DESENLACES CLUTCH (OBLIGATORIO): (a) Si un partido incluye `CANASTA GANADORA DECISIVA DEL PARTIDO`, destácala SIEMPRE explícitamente (protagonista, reloj, tipo de tiro: **Buzzer Beater sobre la bocina** o **Game Winner decisivo**). (b) Si un partido incluye `DESENLACE CLUTCH (últimos 5 min ≤5 pts)`, es OBLIGATORIO narrar el desenlace de esos minutos finales (jugadas decisivas, acierto o pérdidas clutch, última posesión/tiempo muerto).",
            '4. REFERENCIA DE ESTILO (solo patrón, usa los datos reales del dossier): "**Equipo A 112-109 Equipo B.** Un parcial de 31-20 en el tercer cuarto cambió el pulso de un choque igualado (9 cambios de líder), sostenido por el **dominio visitante en la pintura** (58-42) y solo 8 pérdidas. En el clutch (últimos 5 minutos), **Jugador X** (29 puntos, 7 asistencias) convirtió la bandeja decisiva a 4.2 segundos del final tras un pase de **Jugador Y** (19 puntos). Por el bando local, **Jugador Z** sostuvo la réplica con 26 tantos, pero el 29.4% en triples (10/34) impidió culminar la reacción."',
            "</estructura_y_ritmo>",
            "<reglas_rigor>",
            "5. MUNDO CERRADO Y CERO MEZCLA DE EQUIPOS: Usa EXCLUSIVAMENTE datos del dossier y AP/ESPN. Comprueba SIEMPRE `[VISITANTE]` vs `[LOCAL]` antes de escribir 'respaldado/secundado/escoltado por': jamás presentes jugadores rivales como compañeros ni confundas equipo local/visitante. El metadato `pos:` es solo referencia interna: PROHIBIDO copiar códigos o corchetes como '[base/escolta (G)]' o '(pos: G)' tras el nombre. Respeta siempre la posición oficial si la nombras.",
            "6. ARITMÉTICA, COHERENCIA CRONOLÓGICA, CIFRAS, BAJAS Y ESPAÑOL: (a) Escribe SIEMPRE en dígitos los marcadores, parciales, minutos y cantidades ('24-23', 'parcial de 14-3', '3 puntos', 'minuto 7'; PROHIBIDO escribir resultados o cantidades en letras, usando letras solo para primer/segundo/tercer/cuarto cuarto). (b) Parciales y quiebre: solo escribe 'por N puntos (A-B)' si |A-B| === N; JAMÁS llames 'quiebre definitivo' ni 'golpe definitivo' a una racha del 1Q/2Q si el partido siguió igualado o se resolvió al final, ni mezcles en la misma frase un parcial de la primera mitad con una canasta del cierre como si ambos fueran el quiebre definitivo (respeta el cuarto exacto de cada parcial). (c) Dobles-dobles/triples-dobles: estrictamente ≥2 o ≥3 categorías ≥10. (d) Bajas: SIEMPRE con nombre y apellido verificados y equipo exacto (o omítelas). (e) Vigente campeón: solo la franquicia de `VIGENTE CAMPEÓN OFICIAL DE LA NBA`. (f) Convierte pies a metros (1 pie = 0.305 m), usa 'en back-to-back', nunca 'los Los Angeles Lakers', sin hipérboles gratuitas ni clichés.",
            `7. FORMATO DE SALIDA JSON: Devuelve ÚNICAMENTE un objeto JSON válido con la clave "games" conteniendo EXACTAMENTE ${panGames.length} elementos en el mismo orden del dossier: { "games": [{ "eventId": "<eventId exacto>", "text": "**Equipo Visitante XXX-YYY Equipo Local.** ..." }] }. Cada "text" es un único párrafo sin saltos de línea, sin viñetas ni '::', y usa **negrita** solo para ese encabezado, jugadores, equipos y UNA idea táctica breve.`,
            "</reglas_rigor>",
            dailyEditorialBlock,
          ]
            .filter(Boolean)
            .join("\n");

          const panoramaJsonSchema = {
            type: "object",
            properties: {
              games: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    eventId: { type: "string" },
                    text: { type: "string" },
                  },
                  required: ["eventId", "text"],
                },
              },
            },
            required: ["games"],
          };

          return { panoramaDossier, panoramaSystemInstruction, panoramaJsonSchema, panGames };
        };

        try {
          const isDailyServerless =
            Boolean(process.env.VERCEL) ||
            Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME) ||
            process.env.NBA_SNAPSHOT_ONLY === "1";
          const cascadeBudgetMs = isDailyServerless ? 52000 : 72000;
          const hasRichApCoverage =
            espnSlateRecaps.fetchedCount >= Math.ceil(gd.matchups.length * 0.75) &&
            slateDirectQuoteBlocks.length >= 2;
          const geminiCall = generateWithGeminiCascade({
            systemInstruction: v2SystemInstruction,
            contents: v2DayDossier,
            seedSources: v2SeedSources,
            isServerless: isDailyServerless,
            budgetMs: cascadeBudgetMs,
            enableGoogleSearch: !hasRichApCoverage,
            searchTimeoutMs: isDailyServerless ? 11000 : 14000,
            temperature: 0.5,
          });
          const cascadeTimer = new Promise((_, reject) =>
            setTimeout(() => reject(new Error(`Timeout ${cascadeBudgetMs}ms en crónica de jornada v2`)), cascadeBudgetMs + 500)
          );

          const panoramaPromise: Promise<string | null> = useDedicatedPanorama
            ? (async () => {
                try {
                  const { panoramaDossier, panoramaSystemInstruction, panoramaJsonSchema, panGames } = buildDedicatedPanoramaRequest();
                  const panBudgetMs = isDailyServerless ? 44000 : 58000;
                  const panCall = generateWithGeminiCascade({
                    systemInstruction: panoramaSystemInstruction,
                    contents: panoramaDossier,
                    seedSources: v2SeedSources,
                    isServerless: isDailyServerless,
                    budgetMs: panBudgetMs,
                    enableGoogleSearch: false,
                    temperature: 0.5,
                    responseMimeType: "application/json",
                    responseJsonSchema: panoramaJsonSchema,
                  });
                  const panTimer = new Promise<never>((_, reject) =>
                    setTimeout(() => reject(new Error(`Timeout ${panBudgetMs}ms en Panorama dedicado`)), panBudgetMs + 500)
                  );
                  const panResp = (await Promise.race([panCall, panTimer])) as any;
                  const panRaw = String(panResp?.text || "").trim();
                  if (!panRaw || panRaw.length < 180) return null;
                  const { body: bodyRaw, usedJson, matchedCount } = parseStructuredPanoramaResponse(panRaw, panGames);
                  if (usedJson) {
                    console.info(`[RadarNBA] Panorama estructurado JSON parseado (${matchedCount}/${panGames.length} partidos)`);
                  }
                  return bodyRaw.length >= 180 ? bodyRaw : null;
                } catch (panErr) {
                  console.info(
                    `[RadarNBA] Panorama dedicado omitido (${panErr instanceof Error ? panErr.message.slice(0, 120) : "error"}); usando respaldo enriquecido`
                  );
                  return null;
                }
              })()
            : Promise.resolve(null);

          const [mainResp, dedicatedPanoramaRaw] = await Promise.all([
            Promise.race([geminiCall, cascadeTimer]) as Promise<any>,
            panoramaPromise,
          ]);
          const { text: rawText, sources, model: modelUsed, groundingUsed } = mainResp;
          const safeRawText = reconcileVerifiedFoulOutTimings(rawText, nightVerifiedFoulOuts);
          const parsed = parseDelimitedSections(safeRawText, [
            "TITULAR",
            "ENTRADILLA",
            "RADAR_TACTICO",
            "CAPITULOS_DINAMICOS",
            "PIZARRAS",
            "HITOS",
            "ESPANOLES",
            "VOCES_NOCHE",
            "CLAVES",
          ]);
          const fallback = buildDeterministicDailyChronicle(
            gd,
            spanishNightNotes,
            matchEnrichments,
            tripleDoublesNight,
            dailyHeroicClinchers,
            careerHighsNight,
            "v2_tactical",
            tacticalCollectiveData,
            full?.teams || []
          );
          const dayChampionCtx = { seasonLabel: gd.seasonLabel, dateIso: gd.selectedDate };
          const radarKeys = parseTacticalKeys(parsed.RADAR_TACTICO, slateRadar.keys, 4);
          const rawNightQuotes = parseNightQuotes(parsed.VOCES_NOCHE);
          const verifiedQuotesBlob = normalizePlain(slateDirectQuoteBlocks.join(" "));
          const nightQuotes = rawNightQuotes.filter((q) => {
            if (groundingUsed) return true;
            if (!verifiedQuotesBlob) return false;
            const surname = normalizePlain(String(q.speaker || "").split(/\s+/).pop() || "");
            return surname.length >= 3 && verifiedQuotesBlob.includes(surname);
          });
          let parsedChapters = parseDynamicChapters(parsed.CAPITULOS_DINAMICOS, fallback.dynamicSections, dayChampionCtx);

          // Automatic depth guard for Foco Principal (idx 0) & Segundo Foco (idx 1):
          // If Gemini compressed either focus chapter into < 3 paragraphs or < 185 words, expand it in parallel
          // before assembling Panorama or persisting to cache/archive.
          const focusExpansions: Array<Promise<void>> = [];
          const focusTargets: Array<{ idx: number; matchup: any }> = [
            { idx: 0, matchup: editorialPartition.focus1 },
            ...(totalGamesCount >= 2 && editorialPartition.focus2 ? [{ idx: 1, matchup: editorialPartition.focus2 }] : []),
          ];
          for (const target of focusTargets) {
            const ch = parsedChapters[target.idx];
            if (!ch || !target.matchup) continue;
            if (/panorama/i.test(String(ch.kicker || ""))) continue;
            if (!assessFocusChapterDepth(ch).isUnderdeveloped) continue;
            const rec = espnSlateRecaps.digestsByEventId.get(target.matchup.eventId);
            const pNotes = pressCtx?.byMatchup?.get(`${target.matchup.away.abbr}@${target.matchup.home.abbr}`)?.notes || [];
            focusExpansions.push(
              expandFocusChapterIfShort(ch, target.matchup, {
                isServerless: isDailyServerless,
                seedSources: v2SeedSources,
                fourFactorLine: slateRadar.perGameTacticalLines.get(target.matchup.eventId),
                recapDigest: rec?.digest,
                recapHeadline: rec?.headline,
                pressNotes: pNotes,
                dayChampionCtx,
              }).then((updated) => {
                parsedChapters[target.idx] = updated;
              })
            );
          }
          if (focusExpansions.length > 0) {
            await Promise.all(focusExpansions);
          }

          if (useDedicatedPanorama) {
            // Keep Focus 1 & Focus 2 from Call A, and attach the dedicated warm & detailed Panorama as Chapter 3
            const focusChapters = parsedChapters.slice(0, 2);
            if (dedicatedPanoramaRaw) {
              const verifiedPanSourcesText = [
                ...slateRecapBlocks,
                ...(Array.isArray(pressCtx?.dayNotes) ? pressCtx.dayNotes : []),
              ].join(" ");
              const cleanedPanParas = sanitizeEditorialSpanishGrammar(
                reconcileVerifiedFoulOutTimings(
                  sanitizeUnverifiedCoachClaims(
                    dedicatedPanoramaRaw,
                    verifiedNightPlayerNames,
                    verifiedNightCoaches,
                    verifiedPanSourcesText
                  ),
                  nightVerifiedFoulOuts
                ),
                dayChampionCtx
              )
                .replace(/([^\n])\n([^\n])/g, "$1\n\n$2")
                .split(/\n{2,}/)
                .map((p) => p.trim())
                .filter(Boolean);
              // Drop any stray chapter-title header line (e.g. "Resumen del resto de la cartelera") before Game 1
              if (
                cleanedPanParas.length > 1 &&
                cleanedPanParas[0].length < 95 &&
                !/\b\d{2,3}\s*[-–—]\s*\d{2,3}\b/.test(cleanedPanParas[0])
              ) {
                cleanedPanParas.shift();
              }
              const safePanoramaBody = cleanedPanParas.join("\n\n").trim();
              parsedChapters = [
                ...focusChapters,
                {
                  kicker: "Panorama de la Cartelera",
                  title: "Resumen del resto de la cartelera",
                  body: safePanoramaBody,
                },
              ];
            } else if (parsedChapters.length < 3) {
              // Dedicated call failed and Call A only generated 2 chapters -> completeness safeguard below fills all Panorama games
              parsedChapters = focusChapters;
            }
          }

          // Completeness & anti-duplication safeguard for 3+ game slates:
          // Recognizes full names, nicknames, unambiguous city names ("Golden State", "Utah", "Toronto"...),
          // uppercase abbreviations, scorelines, and top rotation players so covered games are NEVER appended twice.
          if (totalGamesCount >= 3 && parsedChapters.length >= 2) {
            const EXTRA_TEAM_ALIASES: Record<string, string[]> = {
              ATL: ["atlanta", "hawks"],
              BOS: ["boston", "celtics"],
              BKN: ["brooklyn", "nets"],
              CHA: ["charlotte", "hornets"],
              CHI: ["chicago", "bulls"],
              CLE: ["cleveland", "cavaliers", "cavs"],
              DAL: ["dallas", "mavericks", "mavs"],
              DEN: ["denver", "nuggets"],
              DET: ["detroit", "pistons"],
              GSW: ["golden state", "warriors"],
              HOU: ["houston", "rockets"],
              IND: ["indiana", "pacers"],
              LAC: ["clippers", "la clippers"],
              LAL: ["lakers"],
              MEM: ["memphis", "grizzlies"],
              MIA: ["miami", "heat"],
              MIL: ["milwaukee", "bucks"],
              MIN: ["minnesota", "timberwolves", "wolves"],
              NOP: ["new orleans", "nueva orleans", "pelicans"],
              NYK: ["new york", "nueva york", "knicks"],
              OKC: ["oklahoma city", "oklahoma", "thunder"],
              ORL: ["orlando", "magic"],
              PHI: ["philadelphia", "filadelfia", "76ers", "sixers"],
              PHX: ["phoenix", "suns"],
              POR: ["portland", "trail blazers", "blazers"],
              SAC: ["sacramento", "kings"],
              SAS: ["san antonio", "spurs"],
              TOR: ["toronto", "raptors"],
              UTA: ["utah", "jazz"],
              WAS: ["washington", "wizards"],
            };

            const escapeRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const buildSideMatchers = (side: any) => {
              const aliases = new Set<string>();
              const abbr = String(side?.abbr || "").toUpperCase();
              const fullNorm = normalizePlain(side?.name || "");
              const shortNorm = normalizePlain(side?.shortName || "");
              if (fullNorm.length >= 3) aliases.add(fullNorm);
              if (shortNorm.length >= 3) aliases.add(shortNorm);
              if (fullNorm && shortNorm && fullNorm.endsWith(shortNorm)) {
                const cityPart = fullNorm.slice(0, fullNorm.length - shortNorm.length).trim();
                if (cityPart.length >= 4 && cityPart !== "los angeles") {
                  aliases.add(cityPart);
                }
              }
              for (const extra of EXTRA_TEAM_ALIASES[abbr] || []) {
                aliases.add(normalizePlain(extra));
              }
              const playerFullNames = new Set<string>();
              const candidates = [
                side?.topPlayer,
                ...(Array.isArray(side?.rotationPlayers) ? side.rotationPlayers.slice(0, 3) : []),
              ].filter(Boolean);
              for (const pl of candidates) {
                const pNorm = normalizePlain(pl?.playerName || pl?.name || "");
                if (pNorm.length >= 5) playerFullNames.add(pNorm);
              }
              return { abbr, aliases: Array.from(aliases).filter(Boolean), playerFullNames: Array.from(playerFullNames) };
            };

            const isSideMentioned = (
              matchers: { abbr: string; aliases: string[]; playerFullNames: string[] },
              rawText: string,
              normText: string
            ) => {
              if (matchers.abbr && new RegExp(`\\b${escapeRx(matchers.abbr)}\\b`).test(rawText)) {
                return true;
              }
              for (const alias of matchers.aliases) {
                if (new RegExp(`\\b${escapeRx(alias)}\\b`, "i").test(normText)) {
                  return true;
                }
              }
              for (const pName of matchers.playerFullNames) {
                if (normText.includes(pName)) {
                  return true;
                }
              }
              return false;
            };

            const isMatchupCoveredInText = (m: any, rawText: string) => {
              const normText = normalizePlain(rawText);
              const winner = m.away.isWinner ? m.away : m.home;
              const loser = m.away.isWinner ? m.home : m.away;
              const scoreRxA = new RegExp(`\\b${winner.score}\\s*[-–—]\\s*${loser.score}\\b`);
              const scoreRxB = new RegExp(`\\b${m.away.score}\\s*[-–—]\\s*${m.home.score}\\b`);
              const awayMatchers = buildSideMatchers(m.away);
              const homeMatchers = buildSideMatchers(m.home);
              const hasAway = isSideMentioned(awayMatchers, rawText, normText);
              const hasHome = isSideMentioned(homeMatchers, rawText, normText);
              if (hasAway && hasHome) return true;
              if ((scoreRxA.test(rawText) || scoreRxB.test(rawText)) && (hasAway || hasHome)) return true;
              return false;
            };

            // 1. Deduplicate any paragraph inside the Panorama chapter that ONLY repeats matchups already covered earlier
            const panoramaIdx = parsedChapters.length >= 3 ? 2 : parsedChapters.length === 2 ? 1 : -1;
            if (panoramaIdx >= 1) {
              const priorText = parsedChapters
                .slice(0, panoramaIdx)
                .map((c) => `${c.title}\n${c.body}`)
                .join("\n\n");
              const alreadyCoveredIds = new Set<string>();
              for (const m of gd.matchups) {
                if (isMatchupCoveredInText(m, priorText)) {
                  alreadyCoveredIds.add(String(m.eventId));
                }
              }
              const rawPanParas = parsedChapters[panoramaIdx].body
                .replace(/([^\n])\n([^\n])/g, "$1\n\n$2")
                .split(/\n{2,}/)
                .map((p) => p.trim())
                .filter(Boolean);
              const keptPanParas: string[] = [];
              for (const para of rawPanParas) {
                const matchedInPara = gd.matchups.filter((m) => isMatchupCoveredInText(m, para));
                if (matchedInPara.length > 0 && matchedInPara.every((m) => alreadyCoveredIds.has(String(m.eventId)))) {
                  continue;
                }
                for (const m of matchedInPara) {
                  alreadyCoveredIds.add(String(m.eventId));
                }
                keptPanParas.push(para);
              }
              if (keptPanParas.length > 0) {
                parsedChapters[panoramaIdx] = {
                  ...parsedChapters[panoramaIdx],
                  body: keptPanParas.join("\n\n"),
                };
              }
            }

            // 2. Append ONLY genuinely omitted matchups (checking per chapter first, then full combined text)
            const chapterTexts = parsedChapters.map((c) => `${c.title}\n${c.body}`);
            const combinedChaptersRaw = chapterTexts.join("\n\n");
            const missingGameParagraphs: string[] = [];
            for (const m of gd.matchups) {
              const coveredInAnyChapter = chapterTexts.some((txt) => isMatchupCoveredInText(m, txt));
              const coveredCombined = coveredInAnyChapter || isMatchupCoveredInText(m, combinedChaptersRaw);
              if (coveredCombined) continue;
              missingGameParagraphs.push(
                buildRichFallbackPanoramaParagraph(
                  m,
                  matchEnrichments.get(m.eventId),
                  dailyHeroicByEventId.get(m.eventId) || [],
                  missingGameParagraphs.length
                )
              );
            }

            const lastIdx = parsedChapters.length - 1;
            const lastParaCount = parsedChapters[lastIdx].body
              .split(/\n{2,}/)
              .map((p) => p.trim())
              .filter(Boolean).length;
            if (parsedChapters.length >= 3) {
              // Ensure each line-separated game inside Chapter 3 renders as a separate paragraph
              const normalizedCh3 = parsedChapters[2].body.replace(/([^\n])\n([^\n])/g, "$1\n\n$2").trim();
              parsedChapters[2] = {
                ...parsedChapters[2],
                body:
                  missingGameParagraphs.length > 0
                    ? `${normalizedCh3}\n\n${missingGameParagraphs.join("\n\n")}`
                    : normalizedCh3,
              };
            } else if (parsedChapters.length === 2 && lastParaCount >= 4) {
              // Gemini placed the full slate recap in Chapter 2; label it cleanly as Panorama and append any missing game
              const normalizedCh2 = parsedChapters[1].body.replace(/([^\n])\n([^\n])/g, "$1\n\n$2").trim();
              parsedChapters[1] = {
                ...parsedChapters[1],
                kicker: "Panorama de la Cartelera",
                title:
                  parsedChapters[1].title === "Segundo foco táctico"
                    ? "Resumen del resto de la cartelera"
                    : parsedChapters[1].title,
                body:
                  missingGameParagraphs.length > 0
                    ? `${normalizedCh2}\n\n${missingGameParagraphs.join("\n\n")}`
                    : normalizedCh2,
              };
            } else if (missingGameParagraphs.length > 0) {
              parsedChapters.push({
                kicker: "Panorama de la Cartelera",
                title: "Resumen del resto de la cartelera",
                body: missingGameParagraphs.join("\n\n"),
              });
            }
          }

          const isEarlyManualDraft = Boolean(forceRefresh && !readiness.isReady);
          const payload = {
            date: gd.selectedDate,
            seasonLabel: gd.seasonLabel,
            gamesCount: gd.pulse.gamesCount,
            generatedAt: (new Date()).toISOString(),
            generationTimeMs: Date.now() - startTime,
            engineMode: "gemini_search",
            slateStatus: readiness.reason,
            slateFinishedAt: readiness.slateEndIso,
            chronicleReadyAt: readiness.readyAtIso,
            expectedGamesCount: readiness.expectedGamesCount,
            finishedGamesCount: readiness.finishedGamesCount,
            autoGenerated: Boolean(opts?.autoGenerated),
            manualEarlyGeneration: isEarlyManualDraft,
            modelUsed,
            chronicleVersion: "v2_tactical",
            groundingUsed: Boolean(groundingUsed),
            headline:
              parsed.TITULAR && parsed.TITULAR.length > 12
                ? sanitizeEditorialSpanishGrammar(stripInlineWrapper(parsed.TITULAR), dayChampionCtx)
                : fallback.headline,
            lead:
              parsed.ENTRADILLA && parsed.ENTRADILLA.length > 25
                ? sanitizeEditorialSpanishGrammar(parsed.ENTRADILLA, dayChampionCtx)
                : fallback.lead,
            tacticalRadar: {
              keys: radarKeys,
              extremes: slateRadar.extremes,
              defensiveDuels: slateRadar.defensiveDuels,
            },
            tacticalCollective: tacticalCollectiveData.tacticalCollective,
            dynamicSections: formatChronicleDynamicSections(parsedChapters, gd.matchups),
            pizarrasSection:
              parsed.PIZARRAS && parsed.PIZARRAS.length > 60
                ? sanitizeEditorialSpanishGrammar(parsed.PIZARRAS, dayChampionCtx)
                : fallback.pizarrasSection,
            hitosSection:
              parsed.HITOS && parsed.HITOS.length > 60
                ? sanitizeEditorialSpanishGrammar(parsed.HITOS, dayChampionCtx)
                : fallback.hitosSection,
            espanolesSection:
              parsed.ESPANOLES && parsed.ESPANOLES.length > 12
                ? sanitizeEditorialSpanishGrammar(parsed.ESPANOLES, dayChampionCtx)
                : fallback.espanolesSection,
            nightQuotes,
            clavesList: parseClavesList(parsed.CLAVES, fallback.clavesList),
            heroicClinchers: dailyHeroicClinchers,
            spanishPlayersSummary:
              spanishNightNotes.length > 0
                ? spanishNightNotes.join(" · ")
                : "Sin minutos en pista de jugadores españoles en los encuentros disputados esta fecha.",
            sources: Array.isArray(sources) ? sources.slice(0, 8) : v2SeedSources,
          };
          const readyAtMs = readiness.readyAtIso ? Date.parse(readiness.readyAtIso) : NaN;
          const persistTtlMs =
            isEarlyManualDraft && Number.isFinite(readyAtMs)
              ? Math.max(60 * 1000, readyAtMs - Date.now())
              : 7 * 24 * 60 * 60 * 1e3;
          await writeSharedPersistedNarrative(cacheKey, payload, persistTtlMs);
          return payload;
        } catch (err) {
          const rawErrStr = String(err instanceof Error ? err.message : err || "timeout/offline");
          const cleanReason = rawErrStr.replace(/[\{\}\"\:]/g, " ").replace(/\s+/g, " ").slice(0, 160);
          const isQuota = isQuotaExhaustedError(err) || cleanReason.includes("cuota_agotada_429");
          const isOverload = isTransientOverloadError(err) || cleanReason.includes("alta_demanda_503");
          console.info(
            `[RadarNBA] Activado motor determinista de jornada v2 para ${gd.selectedDate} (${
              isQuota ? "cuota_diaria_429_agotada" : isOverload ? "alta_demanda_503" : cleanReason
            })`
          );
          const fallback = buildDeterministicDailyChronicle(
            gd,
            spanishNightNotes,
            matchEnrichments,
            tripleDoublesNight,
            dailyHeroicClinchers,
            careerHighsNight,
            "v2_tactical",
            tacticalCollectiveData,
            full?.teams || []
          );
          fallback.generationTimeMs = Date.now() - startTime;
          fallback.missingApiKey = !getGeminiClient();
          fallback.quotaExhausted = isQuota;
          fallback.overload503 = isOverload;
          fallback.fallbackReason = isQuota
            ? `quota_exhausted_429 (${cleanReason})`
            : isOverload
            ? `overload_503 (${cleanReason})`
            : cleanReason;
          reportMemoryCache.set(cacheKey, {
            expiresAt: Date.now() + (isQuota ? 2 * 60 * 1e3 : 20 * 1e3),
            data: fallback,
          });
          return fallback;
        }
      }

      // v1_classic (100% untouched classic daily chronicle engine)
      try {
        const isDailyServerless =
          Boolean(process.env.VERCEL) ||
          Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME) ||
          process.env.NBA_SNAPSHOT_ONLY === "1";
        const cascadeBudgetMs = isDailyServerless ? 48000 : 64000;
        const geminiCall = generateWithGeminiCascade({
          systemInstruction,
          contents: dayDossier,
          seedSources: daySeedSources,
          isServerless: isDailyServerless,
          budgetMs: cascadeBudgetMs,
        });
        const cascadeTimer = new Promise((_, reject) =>
          setTimeout(() => reject(new Error(`Timeout ${cascadeBudgetMs}ms en crónica de jornada`)), cascadeBudgetMs + 500)
        );
        const { text: rawText, sources, model: modelUsed } = (await Promise.race([geminiCall, cascadeTimer])) as any;
        const verifiedDayPressText = Array.isArray(pressCtx?.dayNotes) ? pressCtx.dayNotes.join(" ") : "";
        const safeRawText = reconcileVerifiedFoulOutTimings(sanitizeUnverifiedCoachClaims(rawText, verifiedNightPlayerNames, verifiedNightCoaches, verifiedDayPressText), nightVerifiedFoulOuts);
        const parsed = parseDelimitedSections(safeRawText, ["TITULAR", "ENTRADILLA", "CAPITULOS_DINAMICOS", "PIZARRAS", "HITOS", "ESPANOLES", "CLAVES"]);
        const fallback = buildDeterministicDailyChronicle(gd, spanishNightNotes, matchEnrichments, tripleDoublesNight, dailyHeroicClinchers, careerHighsNight, "v1_classic", tacticalCollectiveData, full?.teams || []);
        const isEarlyManualDraft = Boolean(forceRefresh && !readiness.isReady);
        const dayChampionCtx = { seasonLabel: gd.seasonLabel, dateIso: gd.selectedDate };
        const v1Chapters = parseDynamicChapters(parsed.CAPITULOS_DINAMICOS, fallback.dynamicSections, dayChampionCtx);
        const v1FocusTargets: Array<{ idx: number; matchup: any }> = [
          { idx: 0, matchup: editorialPartition.focus1 },
          ...(totalGamesCount >= 2 && editorialPartition.focus2 ? [{ idx: 1, matchup: editorialPartition.focus2 }] : []),
        ];
        const v1Expansions: Array<Promise<void>> = [];
        for (const target of v1FocusTargets) {
          const ch = v1Chapters[target.idx];
          if (!ch || !target.matchup || /panorama/i.test(String(ch.kicker || ""))) continue;
          if (!assessFocusChapterDepth(ch).isUnderdeveloped) continue;
          const pNotes = pressCtx?.byMatchup?.get(`${target.matchup.away.abbr}@${target.matchup.home.abbr}`)?.notes || [];
          v1Expansions.push(
            expandFocusChapterIfShort(ch, target.matchup, {
              isServerless: isDailyServerless,
              seedSources: daySeedSources,
              pressNotes: pNotes,
              dayChampionCtx,
            }).then((updated) => {
              v1Chapters[target.idx] = updated;
            })
          );
        }
        if (v1Expansions.length > 0) {
          await Promise.all(v1Expansions);
        }
        const payload = { date: gd.selectedDate, seasonLabel: gd.seasonLabel, gamesCount: gd.pulse.gamesCount, generatedAt: (new Date()).toISOString(), generationTimeMs: Date.now() - startTime, engineMode: "gemini_search", slateStatus: readiness.reason, slateFinishedAt: readiness.slateEndIso, chronicleReadyAt: readiness.readyAtIso, expectedGamesCount: readiness.expectedGamesCount, finishedGamesCount: readiness.finishedGamesCount, autoGenerated: Boolean(opts?.autoGenerated), manualEarlyGeneration: isEarlyManualDraft, modelUsed, chronicleVersion: "v1_classic", groundingUsed: false, headline: parsed.TITULAR && parsed.TITULAR.length > 12 ? sanitizeEditorialSpanishGrammar(stripInlineWrapper(parsed.TITULAR), dayChampionCtx) : fallback.headline, lead: parsed.ENTRADILLA && parsed.ENTRADILLA.length > 25 ? sanitizeEditorialSpanishGrammar(parsed.ENTRADILLA, dayChampionCtx) : fallback.lead, dynamicSections: formatChronicleDynamicSections(v1Chapters, gd.matchups), tacticalCollective: tacticalCollectiveData.tacticalCollective, pizarrasSection: parsed.PIZARRAS && parsed.PIZARRAS.length > 60 ? sanitizeEditorialSpanishGrammar(parsed.PIZARRAS, dayChampionCtx) : fallback.pizarrasSection, hitosSection: parsed.HITOS && parsed.HITOS.length > 60 ? sanitizeEditorialSpanishGrammar(parsed.HITOS, dayChampionCtx) : fallback.hitosSection, espanolesSection: parsed.ESPANOLES && parsed.ESPANOLES.length > 12 ? sanitizeEditorialSpanishGrammar(parsed.ESPANOLES, dayChampionCtx) : fallback.espanolesSection, clavesList: parseClavesList(parsed.CLAVES, fallback.clavesList), heroicClinchers: dailyHeroicClinchers, spanishPlayersSummary: spanishNightNotes.length > 0 ? spanishNightNotes.join(" · ") : "Sin minutos en pista de jugadores españoles en los encuentros disputados esta fecha.", sources };
        const readyAtMs = readiness.readyAtIso ? Date.parse(readiness.readyAtIso) : NaN;
        const persistTtlMs =
          isEarlyManualDraft && Number.isFinite(readyAtMs)
            ? Math.max(60 * 1000, readyAtMs - Date.now())
            : 7 * 24 * 60 * 60 * 1e3;
        await writeSharedPersistedNarrative(cacheKey, payload, persistTtlMs);
        return payload;
      } catch (err) {
        const rawErrStr = String(err instanceof Error ? err.message : err || "timeout/offline");
        const cleanReason = rawErrStr.replace(/[\{\}\"\:]/g, " ").replace(/\s+/g, " ").slice(0, 160);
        const isQuota = isQuotaExhaustedError(err) || cleanReason.includes("cuota_agotada_429");
        const isOverload = isTransientOverloadError(err) || cleanReason.includes("alta_demanda_503");
        console.info(
          `[RadarNBA] Activado motor determinista de jornada para ${gd.selectedDate} (${
            isQuota ? "cuota_diaria_429_agotada" : isOverload ? "alta_demanda_503" : cleanReason
          })`
        );
        const fallback = buildDeterministicDailyChronicle(gd, spanishNightNotes, matchEnrichments, tripleDoublesNight, dailyHeroicClinchers, careerHighsNight, "v1_classic", tacticalCollectiveData, full?.teams || []);
        fallback.generationTimeMs = Date.now() - startTime;
        fallback.missingApiKey = !getGeminiClient();
        fallback.quotaExhausted = isQuota;
        fallback.overload503 = isOverload;
        fallback.fallbackReason = isQuota
          ? `quota_exhausted_429 (${cleanReason})`
          : isOverload
          ? `overload_503 (${cleanReason})`
          : cleanReason;
        reportMemoryCache.set(cacheKey, {
          expiresAt: Date.now() + (isQuota ? 2 * 60 * 1e3 : 20 * 1e3),
          data: fallback,
        });
        return fallback;
      }
    })();
    reportInflight.set(cacheKey, promise);
    try {
      return await promise;
    } finally {
      reportInflight.delete(cacheKey);
    }
  }
  let autoChronicleSchedulerStarted = false;
  let autoChronicleTimer: ReturnType<typeof setTimeout> | null = null;
  let autoChronicleRunning = false;

  async function runAutoDailyChronicleCheck(): Promise<number> {
    const DEFAULT_POLL_MS = 15 * 60 * 1000;
    if (autoChronicleRunning || !getGeminiClient()) return DEFAULT_POLL_MS;
    autoChronicleRunning = true;
    let nextDelayMs = DEFAULT_POLL_MS;
    try {
      const nowMs = Date.now();
      const todayEt = getEasternTodayIso();
      const candidateDates = [todayEt, addDaysIso(todayEt, -1)];
      const editorialCfg = await loadEditorialConfig(false);
      const dailyVersion: "v1_classic" | "v2_tactical" =
        editorialCfg.dailyChronicleVersion === "v1_classic" ? "v1_classic" : "v2_tactical";
      const cacheSchemaTag = dailyVersion === "v2_tactical" ? "gameday_chronicle_v28" : "gameday_chronicle_v24";

      const pollSchedule = (await fetchLeagueScheduleGames().catch(() => STATIC_SCHEDULE_2027)).filter((s) => !s.isCupPending);
      for (const dateIso of candidateDates) {
        const scheduledForDate = pollSchedule.filter((s) => s.dateIso === dateIso).sort(
          (a, b) => Date.parse(a.dateTimeUtc) - Date.parse(b.dateTimeUtc)
        );
        if (scheduledForDate.length === 0) continue;

        let gd = await deps.getGameDayPayload(dateIso, false);
        const lastTipMs = Date.parse(scheduledForDate[scheduledForDate.length - 1].dateTimeUtc);
        const likelyEnded = Number.isFinite(lastTipMs) && nowMs >= lastTipMs + DEFAULT_NBA_GAME_DURATION_MS;

        // If the slate likely finished but memory snapshot is still missing games for dateIso, sync fresh boxscores once
        if (
          likelyEnded &&
          (gd.selectedDate !== dateIso || (Array.isArray(gd.matchups) ? gd.matchups.length : 0) < scheduledForDate.length)
        ) {
          gd = await deps.getGameDayPayload(dateIso, true);
        }

        const readiness = await evaluateSlateChronicleReadiness(gd, Date.now(), dateIso);
        if (!readiness.isReady) {
          if (readiness.readyAtIso) {
            const readyAtMs = Date.parse(readiness.readyAtIso);
            if (Number.isFinite(readyAtMs) && readyAtMs > Date.now()) {
              const targetWait = readyAtMs - Date.now() + 30 * 1000;
              nextDelayMs = Math.min(nextDelayMs, Math.max(60 * 1000, targetWait));
            }
          }
          continue;
        }

        const cacheKey = `${cacheSchemaTag}:${dailyVersion}:e${editorialCfg.cacheEpoch}:${gd.selectedDate}`;
        const persisted = await readSharedPersistedNarrative(cacheKey);
        if (isPersistedChronicleValidForSlate(persisted, gd, readiness)) {
          continue;
        }

        console.info(
          `[RadarNBA AutoChronicle] Autogenerando crónica de la jornada ${gd.selectedDate} (ventana +1h post-partido activa desde ${readiness.readyAtIso || "cierre oficial"})`
        );
        await buildGameDayChroniclePayload(gd.selectedDate, false, { autoGenerated: true });
        // Generate at most 1 slate per tick to keep Gemini quota smooth
        break;
      }
    } catch (err) {
      console.warn(
        "[RadarNBA AutoChronicle] Error en comprobación periódica:",
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      autoChronicleRunning = false;
    }
    return nextDelayMs;
  }

  function startAutoDailyChronicleScheduler() {
    if (autoChronicleSchedulerStarted || process.env.VERCEL) return;
    autoChronicleSchedulerStarted = true;
    const scheduleNext = (delayMs: number) => {
      if (autoChronicleTimer) clearTimeout(autoChronicleTimer);
      autoChronicleTimer = setTimeout(async () => {
        const nextDelay = await runAutoDailyChronicleCheck();
        scheduleNext(nextDelay);
      }, delayMs);
      if (typeof autoChronicleTimer.unref === "function") {
        autoChronicleTimer.unref();
      }
    };
    scheduleNext(20 * 1000);
  }

  return {
    buildDeterministicDailyChronicle,
    evaluateSlateChronicleReadiness,
    buildGameDayChroniclePayload,
    hydrateChroniclePayloadBenchmarks,
    startAutoDailyChronicleScheduler,
  };
}
