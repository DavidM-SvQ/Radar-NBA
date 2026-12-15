// @ts-nocheck
import { STATIC_SCHEDULE_2027, addDaysIso, getEasternTodayIso } from "../../utils/staticSchedule.ts";
import { getLeagueHeroicShots } from "../nbaAdvancedStatsService.ts";
import { getPlayerPriorCareerBaseline } from "../nbaCareerHistoryService.ts";
import { translateHeroicShotActionCompactEs } from "../../utils/heroicPlayEs.ts";
import {
  formatChronicleDynamicSections,
  formatChronicleMatchupLabel,
} from "../../utils/chronicleHeadingsFormatter.ts";
import { buildEditorialDirectivesPromptBlock, loadEditorialConfig } from "../editorialConfigService.ts";
import {
  NBA_LIVE_HEADERS,
  formatMadridDateTimeEs,
  getCurrentNbaSeasonLabel,
  isSeason2026OrLater,
  isSpanishPlayerCheck,
  normalizePlain,
  round1,
  sanitizeJersey,
} from "./scoutingConstants.ts";
import {
  readSharedPersistedNarrative,
  reportInflight,
  reportMemoryCache,
  writeSharedPersistedNarrative,
} from "./scoutingNarrativeCache.ts";
import {
  cleanSectionText,
  computeSlateTacticalRadar,
  parseClavesList,
  parseDelimitedSections,
  parseDynamicChapters,
  parseNightQuotes,
  parseTacticalKeys,
  reconcileVerifiedFoulOutTimings,
  sanitizeEditorialSpanishGrammar,
  sanitizeUnverifiedCoachClaims,
  stripInlineWrapper,
} from "./scoutingTextAndSanitizers.ts";
import { generateWithGeminiCascade, getGeminiClient, isQuotaExhaustedError } from "./geminiCascade.ts";
import {
  buildRichDeterministicPizarrasSection,
  computeSlateTacticalCollective,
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
  }
) {
  const {
    fetchLeagueScheduleGames,
    fetchLivePressContext,
    fetchPlayByPlayHighlights,
    fetchSlateEspnFullRecaps,
    fetchNbaOfficialBlueprintAndMatchups,
    fetchLiveTeamHeadCoaches,
  } = helpers;

  function buildDeterministicDailyChronicle(gd, spanishNightNotes, matchEnrichments = new Map(), tripleDoublesNight = [], dailyHeroicClinchers = [], careerHighsNight = [], chronicleVersion: "v1_classic" | "v2_tactical" = "v1_classic", tacticalCollectiveData: any = null) {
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

    // Capítulo 1: Foco principal en el partido más dramático / exhibición MVP con narrativa táctica limpia
    const focusMatch = (mvp && gd.matchups.find((m) => m.away.abbr === mvp.teamAbbr || m.home.abbr === mvp.teamAbbr)) || sortedByDrama[0];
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
        p1Parts.push(`El punto de inflexión llegó con el ${pbp.keyRun.summary}, tramo que terminó por inclinar el guion del encuentro.`);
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
        title: `${winner.shortName} impone su guion en el ${winner.score}-${loser.score}`,
        body: `${p1Parts.join(" ")}\n\n${p2Parts.join(" ") || (focusMatch.keyTakeawaysSimple || []).join(" ")}`,
      });
    }

    // Capítulo 2: Tendencia colectiva / contraste defensivo y economía de posesiones
    const stmtMatch = stmt ? gd.matchups.find((m) => m.away.abbr === stmt.teamAbbr || m.home.abbr === stmt.teamAbbr) : sortedByDrama[sortedByDrama.length - 1];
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

    // Capítulo 3: Reseña obligatoria del resto de la cartelera (un párrafo independiente de 4-5 líneas por partido)
    const coveredEventIds = new Set([focusMatch?.eventId, stmtMatch?.eventId].filter(Boolean));
    const remainingMatchups = (gd.matchups || []).filter((m) => !coveredEventIds.has(m.eventId));
    if (remainingMatchups.length > 0) {
      const remParagraphs = remainingMatchups.map((m) => {
        const winner = m.away.isWinner ? m.away : m.home;
        const loser = m.away.isWinner ? m.home : m.away;
        const enr = matchEnrichments.get(m.eventId);
        const wLog = enr?.winnerLog;
        const lLog = enr?.loserLog;
        const wTop = winner.topPlayer;
        const lTop = loser.topPlayer;
        const pbp = enr?.pbp;
        const mClinchers = clinchersByEventId.get(m.eventId) || [];

        const s1 = `**${formatChronicleMatchupLabel(m)}.** **${winner.name}** se impuso ${winner.score}-${loser.score} a **${loser.name}** tras marcar la pauta en un encuentro jugado a ${m.pace.toFixed(1)} posesiones.`;
        const sClincher = mClinchers.length > 0 ? formatClincherSentence(mClinchers[0]) : "";
        const s2 = wLog && lLog
          ? `La diferencia en la pizarra respondió a **${wLog.efgPct >= lLog.efgPct + 4 ? "su claridad en la eficacia de tiro" : wLog.tov < lLog.tov ? "una protección mucho más limpia del balón" : "su dominio en las posesiones decisivas"}**, combinando un ${wLog.efgPct.toFixed(1)}% de eFG frente al ${lLog.efgPct.toFixed(1)}% rival con ${wLog.tov} pérdidas por ${lLog.tov} del adversario y un pulso en el rebote de ${wLog.reb}-${lLog.reb}.`
          : `El conjunto vencedor abrió una brecha de ${m.margin} puntos apoyado en **mayor continuidad defensiva y disciplina en la circulación**, dejando sin respuesta los intentos de reacción de **${loser.shortName}**.`;
        const s3 = wTop
          ? `Sobre el parqué, **${wTop.playerName}** marcó el pulso para **${winner.shortName}** con ${wTop.points} puntos, ${wTop.rebounds} rebotes y ${wTop.assists} asistencias (${wTop.fgm}/${wTop.fga} TC)${lTop ? `, neutralizando el empuje de **${lTop.playerName}** (${lTop.points} puntos y ${lTop.assists} asistencias) en el bando contrario` : ""}.`
          : "";
        const s4 = !sClincher && pbp?.keyRun?.summary
          ? `El quiebre definitivo llegó con el ${pbp.keyRun.summary}, tramo que decantó el marcador sin margen para la remontada.`
          : "";
        return [s1, sClincher, s2, s3, s4].filter(Boolean).join(" ");
      });
      dynamicSections.push({
        kicker: "Panorama de la Cartelera",
        title: `Repaso completo al resto de la jornada (${remainingMatchups.length} ${remainingMatchups.length === 1 ? "duelo adicional" : "duelos restantes"})`,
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

    const slateRadarFallback = chronicleVersion === "v2_tactical" ? computeSlateTacticalRadar(gd, matchEnrichments) : null;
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

  function parseTeamBreakdownStats(teamObj) {
    const s = teamObj?.statistics;
    if (!s || typeof s !== "object") return null;
    const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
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
    };
  }

  async function fetchGameOfficialScoringBreakdown(eventId) {
    const cleanId = String(eventId || "").trim();
    if (!/^00\d{8}$/.test(cleanId)) return null;
    const cached = officialScoringBreakdownCache.get(cleanId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    try {
      const resp = await fetch(
        `https://cdn.nba.com/static/json/liveData/boxscore/boxscore_${cleanId}.json`,
        { headers: NBA_LIVE_HEADERS, signal: AbortSignal.timeout(2200) }
      );
      if (!resp.ok) {
        officialScoringBreakdownCache.set(cleanId, { expiresAt: Date.now() + 10 * 60 * 1000, data: null });
        return null;
      }
      const json = await resp.json();
      const g = json?.game;
      if (!g) return null;
      const away = parseTeamBreakdownStats(g.awayTeam);
      const home = parseTeamBreakdownStats(g.homeTeam);
      if (!away || !home) return null;
      const isFinal = Number(g.gameStatus || 0) === 3 || /^final/i.test(String(g.gameStatusText || "").trim());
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
    } catch {
      officialScoringBreakdownCache.set(cleanId, { expiresAt: Date.now() + 2 * 60 * 1000, data: null });
      return null;
    }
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
    const cacheSchemaTag = dailyVersion === "v2_tactical" ? "gameday_chronicle_v27" : "gameday_chronicle_v24";
    const cacheKey = `${cacheSchemaTag}:${dailyVersion}:e${editorialCfg.cacheEpoch}:${gd.selectedDate}`;
    if (!forceRefresh) {
      const persisted = await readSharedPersistedNarrative(cacheKey);
      if (isPersistedChronicleValidForSlate(persisted, gd, readiness)) {
        return persisted;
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
      const [full, biosMap, pressCtx, heroicSnapshotResp, liveCoachesRaw] = await Promise.all([
        deps.getFullLeagueMemory(),
        deps.getPlayerBiosMap(false),
        pressWithTimeout,
        getLeagueHeroicShots("all", false).catch(() => null),
        coachesWithTimeout.catch(() => new Map()),
      ]);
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

      // Fetch Play-by-Play highlights for marquee + all tight games (<=4 pts) of the night (with strict 3.5s budget)
      const marqueeEventIds = new Set();
      const closeSorted = [...gd.matchups].filter((m) => m.margin <= 8).sort((a, b) => a.margin - b.margin);
      for (const cm of closeSorted.filter((m) => m.margin <= 4)) marqueeEventIds.add(cm.eventId);
      for (const cm of closeSorted.slice(0, 2)) marqueeEventIds.add(cm.eventId);
      if (gd.mvpOfTheNight) {
        const mvpMatch = gd.matchups.find((m) => m.away.abbr === gd.mvpOfTheNight.teamAbbr || m.home.abbr === gd.mvpOfTheNight.teamAbbr);
        if (mvpMatch) marqueeEventIds.add(mvpMatch.eventId);
      }
      if (gd.statementTeamWin) {
        const stmtMatch = gd.matchups.find((m) => m.away.abbr === gd.statementTeamWin.teamAbbr || m.home.abbr === gd.statementTeamWin.teamAbbr);
        if (stmtMatch) marqueeEventIds.add(stmtMatch.eventId);
      }
      if (marqueeEventIds.size < 2) {
        for (const m of gd.matchups.slice(0, 2)) marqueeEventIds.add(m.eventId);
      }

      const pbpTargets = [...marqueeEventIds].slice(0, 6).map((eid) => gd.matchups.find((m) => m.eventId === eid)).filter(Boolean);
      const pbpTask = (async () => {
        if (pbpTargets.length === 0) return;
        try {
          const pbpBatch = await Promise.race([
            Promise.all(
              pbpTargets.map(async (m) => {
                const winnerAbbr = m.away.isWinner ? m.away.abbr : m.home.abbr;
                const h = await fetchPlayByPlayHighlights(m.eventId, m.away.abbr, m.home.abbr, winnerAbbr, gd.seasonLabel, forceRefresh, gd.selectedDate);
                return { eventId: m.eventId, h };
              })
            ),
            new Promise((resolve) => setTimeout(() => resolve([]), 3500)),
          ]);
          if (Array.isArray(pbpBatch)) {
            for (const item of pbpBatch) {
              if (item?.eventId && item?.h) {
                const enr = matchEnrichments.get(item.eventId);
                if (enr) enr.pbp = item.h;
              }
            }
          }
        } catch {
          // Non-blocking PBP enrichment
        }
      })();
      const officialBreakdownTask = (async () => {
        try {
          const batch = await Promise.race([
            Promise.all(
              gd.matchups.map(async (m) => ({
                eventId: m.eventId,
                breakdown: await fetchGameOfficialScoringBreakdown(m.eventId),
              }))
            ),
            new Promise((resolve) => setTimeout(() => resolve([]), 3000)),
          ]);
          if (Array.isArray(batch)) {
            for (const item of batch) {
              if (item?.eventId && item?.breakdown) {
                const enr = matchEnrichments.get(item.eventId);
                if (enr) enr.officialBreakdown = item.breakdown;
              }
            }
          }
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
        const dedupKey = `${gid}:${hc.shotType}`;
        if (heroicMapToday.has(dedupKey)) return;
        const pid = String(hc.playerId || "");
        const memPl = pid ? playerByIdDay.get(pid) : null;
        const bio = pid ? biosMap.get(pid) : null;
        const matchedGame = gd.matchups.find((m) => m.eventId === gid);
        const scoreDisplay = hc.scoreDisplay || (matchedGame
          ? `${matchedGame.away.abbr} ${matchedGame.away.score}-${matchedGame.home.score} ${matchedGame.home.abbr}`
          : `${hc.finalScoreTeam}-${hc.finalScoreOpp}`);
        heroicMapToday.set(dedupKey, {
          ...hc,
          eventId: matchedGame?.eventId || gid,
          gameId: gid,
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
        const fallback = buildDeterministicDailyChronicle(gd, spanishNightNotes, matchEnrichments, tripleDoublesNight, dailyHeroicClinchers, careerHighsNight, dailyVersion, tacticalCollectiveData);
        fallback.generationTimeMs = Date.now() - startTime;
        fallback.missingApiKey = !getGeminiClient();
        fallback.fallbackReason = !getGeminiClient() ? "missing_api_key" : "no_matchups";
        return fallback;
      }

      const formatTopRotLine = (playersList) => {
        return [...(playersList || [])]
          .sort((a, b) => (b.gameScore ?? 0) - (a.gameScore ?? 0) || (b.points ?? 0) - (a.points ?? 0))
          .slice(0, 3)
          .map((p) =>
            `${p.playerName} (${p.points}P/${p.rebounds}R/${p.assists}A${p.steals ? `/${p.steals}ROB` : ""}${p.blocks ? `/${p.blocks}TAP` : ""}, ${p.fgm}/${p.fga} TC, ${p.fg3m}/${p.fg3a} T3, ${p.ftm}/${p.fta} TL, ${p.tsPct.toFixed(1)}% TS, ${p.turnovers} PER, ${Math.round(p.minutes)}m, ${p.plusMinus >= 0 ? `+${p.plusMinus}` : p.plusMinus} +/-; media ${p.ptsBaselineAvg.toFixed(1)} PTS)`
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
        return `${abbr} [Pintura ${bd.paintPts}${paintFrac}, Contraataque ${bd.fastBreakPts}, Tras pérdida ${bd.ptsOffTov}, 2ª op. ${bd.secondChancePts}, Banquillo ${bd.benchPts}, Máx. ventaja +${bd.biggestLead}]`;
      };

      const slateBreakdownRecords = [];
      const detailedMatchupBlocks = gd.matchups.map((m) => {
        const enr = matchEnrichments.get(m.eventId);
        const pbpLines = [];
        if (enr?.pbp) {
          if (enr.pbp.keyRun?.summary) pbpLines.push(`Parcial/TM: ${enr.pbp.keyRun.summary}`);
          if (enr.pbp.breakpoint?.summary) {
            pbpLines.push(
              enr.pbp.breakpoint.isEarlyControl
                ? `Control de marcador: ${enr.pbp.breakpoint.summary}`
                : `Quiebre: ${enr.pbp.breakpoint.summary}`
            );
          }
          if (enr.pbp.clutchExecution?.summaryNarrative) pbpLines.push(`Clutch 2min: ${enr.pbp.clutchExecution.summaryNarrative}`);
          if (enr.pbp.playerHotSpurts?.length) pbpLines.push(`Rachas PBP: ${enr.pbp.playerHotSpurts.map((s) => s.summary).join("; ")}`);
          if (enr.pbp.earlyFoulTroubles?.length) pbpLines.push(`Faltas tempranas PBP: ${enr.pbp.earlyFoulTroubles.map((f) => f.summary).join("; ")}`);
          if (enr.pbp.foulOuts?.length) pbpLines.push(`Expulsados 6 faltas PBP: ${enr.pbp.foulOuts.map((f) => f.summary).join("; ")}`);
        }
        let breakdownLine = "";
        if (enr?.officialBreakdown?.away && enr?.officialBreakdown?.home) {
          const ob = enr.officialBreakdown;
          const awayBd = ob.away.abbr === m.away.abbr ? ob.away : ob.home.abbr === m.away.abbr ? ob.home : ob.away;
          const homeBd = ob.home.abbr === m.home.abbr ? ob.home : ob.away.abbr === m.home.abbr ? ob.away : ob.home;
          breakdownLine = `  - Desglose oficial de anotación NBA.com: ${formatTeamBreakdownCompact(m.away.abbr, awayBd)} vs ${formatTeamBreakdownCompact(m.home.abbr, homeBd)} (Cambios de líder: ${ob.leadChanges})`;
          const mLabel = `${m.away.abbr} ${m.away.score}-${m.home.score} ${m.home.abbr}`;
          slateBreakdownRecords.push({ abbr: m.away.abbr, opp: m.home.abbr, mLabel, ...awayBd });
          slateBreakdownRecords.push({ abbr: m.home.abbr, opp: m.away.abbr, mLabel, ...homeBd });
        }
        const gameClinchers = dailyHeroicByEventId.get(m.eventId) || [];
        const gameClincherLine = gameClinchers.length > 0
          ? `  - CANASTA GANADORA DECISIVA DEL PARTIDO (OBLIGATORIO DESTACAR AL HABLAR DE ESTE PARTIDO): ${gameClinchers.map((hc) => `#${hc.jersey} ${hc.playerName} (${hc.teamAbbr}) anotó un ${hc.shotType === "buzzer_beater" ? `Buzzer Beater sobre la bocina (BB · 0.0s, reloj ${hc.clock})` : `Game Winner decisivo (GW · faltando ${hc.clock})`} en el ${hc.periodLabel} con ${hc.actionEs} para cerrar el ${hc.scoreDisplay}`).join(" | ")}`
          : "";
        return [
          `PARTIDO: ${m.away.name} (${m.away.abbr} ${m.away.recordAfter || ""}${m.away.isBackToBack ? ", en back-to-back" : ""}) ${m.away.score} - ${m.home.score} ${m.home.name} (${m.home.abbr} ${m.home.recordAfter || ""}${m.home.isBackToBack ? ", en back-to-back" : ""}) [${m.contextTag} · Margen ${m.margin} · Pace ${m.pace.toFixed(1)}]`,
          gameClincherLine,
          `  - ${formatDetailedTeamLine(m.away, enr?.awayLog, enr?.awayAvgPtsFor || 0)}`,
          `  - ${formatDetailedTeamLine(m.home, enr?.homeLog, enr?.homeAvgPtsFor || 0)}`,
          breakdownLine,
          `  - Líderes ${m.away.abbr}: ${formatTopRotLine(m.away.rotationPlayers)}`,
          `  - Líderes ${m.home.abbr}: ${formatTopRotLine(m.home.rotationPlayers)}`,
          `  - Claves analíticas: ${m.keyTakeawaysAdvanced.map((k) => k.replace(/\*\*/g, "")).join(" / ")}`,
          pbpLines.length > 0 ? `  - Hitos Play-by-Play en pista: ${pbpLines.join(" | ")}` : "",
        ].filter(Boolean).join("\n");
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
      // Deterministic editorial partition so Chapters 1, 2, 3, Radar, Pizarras, Hitos, and Claves never overlap
      const editorialPartition = (() => {
        const list = Array.isArray(gd.matchups) ? gd.matchups : [];
        if (list.length === 0) {
          return { focus1: null, focus2: null, panorama: [], promptBlock: "" };
        }
        const mvpAbbr = gd.mvpOfTheNight?.teamAbbr || "";
        const stmtAbbr = gd.statementTeamWin?.teamAbbr || "";
        const closeOrdered = [...list].sort((a, b) => a.margin - b.margin || b.totalPoints - a.totalPoints);
        const focus1 =
          list.find((m) => dailyHeroicByEventId.has(m.eventId)) ||
          (mvpAbbr ? list.find((m) => m.away.abbr === mvpAbbr || m.home.abbr === mvpAbbr) : null) ||
          closeOrdered[0];
        const remainingAfter1 = list.filter((m) => m.eventId !== focus1?.eventId);
        const focus2 =
          remainingAfter1.length > 0
            ? remainingAfter1.find((m) => dailyHeroicByEventId.has(m.eventId)) ||
              remainingAfter1.find((m) => m.margin <= 6) ||
              (stmtAbbr ? remainingAfter1.find((m) => m.away.abbr === stmtAbbr || m.home.abbr === stmtAbbr) : null) ||
              remainingAfter1[0]
            : null;
        const panorama = list.filter(
          (m) => m.eventId !== focus1?.eventId && m.eventId !== focus2?.eventId
        );
        const fmt = (m) =>
          `${m.away.name} (${m.away.abbr}) ${m.away.score}-${m.home.score} ${m.home.name} (${m.home.abbr})`;
        const lines: string[] = [
          `<mapa_editorial_sin_repeticion>`,
          `REGLA MAESTRA ANTI-REPETICIÓN: Cada historia, partido y estadística pertenece a UN ÚNICO bloque principal. PROHIBIDO reciclar el mismo partido o las mismas 2 cifras en 3 o 4 secciones distintas.`,
        ];
        if (list.length >= 3 && focus1 && focus2) {
          lines.push(`- CAPÍTULO 1 (Foco Principal — SOLO ESTE PARTIDO): ${fmt(focus1)}.`);
          lines.push(`- CAPÍTULO 2 (Segundo Foco — SOLO ESTE PARTIDO, prohibido meter un segundo duelo aquí): ${fmt(focus2)}.`);
          lines.push(
            `- CAPÍTULO 3 (Panorama de la Cartelera — EXACTAMENTE estos ${panorama.length} partidos restantes, 1 párrafo propio por partido citando SIEMPRE ambos equipos con su nombre/apodo oficial y el marcador exacto): ${panorama.map((m, i) => `${i + 1}) ${fmt(m)}`).join(" | ")}.`
          );
          lines.push(
            `- BLOQUE PIZARRAS (ANÁLISIS TRANSVERSAL PROFUNDO EN 3-4 PÁRRAFOS — PROHIBIDO repetir las historias narradas en Capítulos 1-2 y PROHIBIDO duplicar los extremos eFG%/TOV%/OREB%/ROB+TAP de RADAR_TACTICO): redacta por ejes tácticos transversales usando <lectura_tactica_colectiva_profunda> (1. Perfil de tiro/creación 2P%, 3P%, 3PAr, AST%, FTr + Zonas/Playtypes de temporada; 2. Fuentes de anotación NBA.com + Tracking/Hustle de temporada; 3. Brecha titulares vs banquillo y NetRtg; 4. Desviaciones sobre la media de temporada y factor Back-to-Back).`
          );
          lines.push(
            `- BLOQUE RADAR_TACTICO (solo v2): 3 tendencias transversales de Four Factors o extremos de la cartelera (priorizando equipos de los otros partidos y las métricas globales; PROHIBIDO duplicar la crónica de ${focus1.away.abbr}-${focus1.home.abbr} o ${focus2.away.abbr}-${focus2.home.abbr}).`
          );
        } else if (list.length === 2 && focus1 && focus2) {
          lines.push(`- CAPÍTULO 1 (Foco Principal): ${fmt(focus1)}.`);
          lines.push(`- CAPÍTULO 2 (Segundo Foco): ${fmt(focus2)}.`);
          lines.push(`- BLOQUE PIZARRAS: 3-4 párrafos transversales sobre perfil de tiro/creación (2P%, 3P%, 3PAr, AST%, FTr), Zonas/Playtypes/Hustle de temporada, brecha titulares vs banquillo/NetRtg y desviación de temporada/B2B sin repetir Capítulos 1-2 ni extremos de Radar.`);
        } else if (focus1) {
          lines.push(`- CAPÍTULO 1: guion y duelos clave de ${fmt(focus1)}.`);
          lines.push(`- CAPÍTULO 2: ajustes de rotación, banquillo y desglose interior/exterior sin repetir el Capítulo 1.`);
          lines.push(`- BLOQUE PIZARRAS: 3 párrafos transversales sobre geometría de tiro y Playtypes/Zonas de temporada, fuentes de anotación + Hustle/Tracking y brecha titulares/banquillo + NetRtg.`);
        }
        lines.push(
          `- BLOQUE HITOS: reserva EXCLUSIVAMENTE aquí los récords históricos/Career Highs verificados, triples-dobles, rachas prolongadas/rotas, batacazos y picos de minutos frente a su media de temporada (NO gastes espacio en Capítulos 1-3 repitiendo rachas acumuladas ni conteos históricos de carrera).`
        );
        lines.push(
          `- BLOQUE CLAVES (Síntesis Ejecutiva): 4 aprendizajes distintos de scouting (1 tendencia macro de la noche, 1 factor silencioso/banquillo/posesiones, 1 alerta de forma/racha/rol, 1 lección de cierre/clutch). Máximo 1 aparición por partido y CERO repetición de frases o datos ya usados en RADAR_TACTICO.`
        );
        lines.push(`</mapa_editorial_sin_repeticion>`);
        return { focus1, focus2, panorama, promptBlock: lines.join("\n") };
      })();

      const dayDossier = [
        `AVISO CRÍTICO DE MUNDO CERRADO: Jornada oficial NBA del ${gd.selectedDate} (Temporada ${gd.seasonLabel}). Tu memoria interna de entrenamiento está desactualizada varios años respecto a entrenadores actuales, traspasos, contratos y palmarés. NO des NINGÚN dato por supuesto fuera de los hechos explícitos de este dossier.`,
        `FECHA DE LA JORNADA NBA: ${gd.selectedDate} (Temporada ${gd.seasonLabel})`,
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
        ...gd.idealFive.map((p, i) => `${i + 1}. ${p.playerName} (${p.teamAbbr} ${p.isHome ? "vs" : "@"} ${p.opponentAbbr}, ${p.result}): ${p.points} PTS, ${p.rebounds} REB, ${p.assists} AST, ${p.stocks} ROB+TAP, ${p.fgm}/${p.fga} TC, ${p.fg3m}/${p.fg3a} T3, ${p.ftm}/${p.fta} TL, ${p.tsPct.toFixed(1)}% TS, ${p.turnovers} PER, ${Math.round(p.minutes)} MIN, ${p.plusMinus >= 0 ? `+${p.plusMinus}` : p.plusMinus} +/-, GmSc ${p.gameScore.toFixed(1)} (su media es ${p.ptsBaselineAvg.toFixed(1)} PTS)`),
        ``,
        `DESGLOSE EMPÍRICO COMPLETO DE LOS ${gd.matchups.length} PARTIDOS:`,
        ...detailedMatchupBlocks,
        ``,
        `EXPLOSIONES FRENTE A SU MEDIA: ${gd.explosions.length > 0 ? gd.explosions.slice(0, 6).map((e) => `${e.playerName} (${e.teamAbbr} ${e.isHome ? "vs" : "@"} ${e.opponentAbbr}, ${e.result}): ${e.points} PTS (+${e.ptsDelta.toFixed(1)} vs media ${e.ptsAvg.toFixed(1)}), ${e.fgm}/${e.fga} TC, ${e.fg3m}/${e.fg3a} T3, ${e.tsPct.toFixed(1)}% TS, ${e.rebounds} REB, ${e.assists} AST, ${e.stocks} STK en ${Math.round(e.minutes)} MIN [${e.driverTag}]`).join(" | ") : "Ninguna extrema"}`,
        `BATACAZOS DE TITULARES: ${gd.slumps.length > 0 ? gd.slumps.slice(0, 5).map((s) => `${s.playerName} (${s.teamAbbr} vs ${s.opponentAbbr}, ${s.result}): ${s.points} PTS (${s.ptsDelta.toFixed(1)} vs media ${s.ptsAvg.toFixed(1)}), ${s.fgm}/${s.fga} TC, ${s.fg3m}/${s.fg3a} T3, ${s.tsPct.toFixed(1)}% TS, ${s.turnovers} PER en ${Math.round(s.minutes)} MIN [${s.driverTag}]`).join(" | ") : "Ninguno acusado"}`,
        `CAMBIOS DE ROL / PICOS DE MINUTOS: ${gd.roleShifts.length > 0 ? gd.roleShifts.slice(0, 4).map((r) => `${r.playerName} (${r.teamAbbr} vs ${r.opponentAbbr}): ${r.minutes.toFixed(0)} MIN (+${r.minutesDelta.toFixed(1)} vs media ${r.minutesAvg.toFixed(0)}), ${r.usgEst.toFixed(1)}% USG, ${r.points}P/${r.rebounds}R/${r.assists}A con ${r.fga} TCI`).join(" | ") : "Rotaciones estables"}`,
        `RACHAS DESTACADAS: ${gd.streakShifts.length > 0 ? gd.streakShifts.slice(0, 6).map((st) => `${st.playerName} (${st.teamAbbr} vs ${st.opponentAbbr}): ${st.status === "broken" ? `RACHA ROTA tras ${st.streakCount} PJ` : `PROLONGA a ${st.streakCount} PJ`} en ${st.thresholdLabel} (${st.nightValueDisplay} hoy, media racha ${st.avgDuringStreak})`).join(" | ") : "Sin rachas largas alteradas"}`,
        `TRIPLES-DOBLES DE LA NOCHE: ${tripleDoublesNight.length > 0 ? tripleDoublesNight.join(" | ") : "Ninguno"} (Total dobles-dobles en la jornada: ${totalDoubleDoubles}${doubleDoublesNight.length > 0 ? `; destacados: ${doubleDoublesNight.slice(0, 4).join(" | ")}` : ""}).`,
        careerHighsNight.length > 0 ? `RÉCORDS PERSONALES DE CARRERA VERIFICADOS (CAREER HIGHS): ${careerHighsNight.map((s) => s.replace(/\*\*/g, "")).join(" | ")}` : "",
        `JUGADORES ESPAÑOLES EN LA JORNADA: ${spanishNightNotes.length > 0 ? spanishNightNotes.join(" | ") : "Ningún jugador español sumó minutos en pista esta fecha."}`,
      ].filter(Boolean).join("\n");

      const dailyEditorialBlock = buildEditorialDirectivesPromptBlock(editorialCfg, "daily");
      const totalGamesCount = gd.matchups.length;

      const capitulosInstruction = totalGamesCount >= 3
        ? `(Exactamente 3 capítulos separados por una línea con --- respetando estrictamente <mapa_editorial_sin_repeticion> para cubrir el 100% de los ${totalGamesCount} partidos sin duplicar ninguno. Formato obligatorio en cada capítulo: "Título del capítulo :: Párrafo 1\\n\\nPárrafo 2...".\n- CAPÍTULO 1 (Foco Principal — SOLO el partido asignado en el mapa, 2 o 3 párrafos extensos y desarrollados de 5-7 líneas / ~95-125 palabras cada uno): Párrafo 1 narra el guion del partido, choque de estilos y quiebre demostrado con cifras exactas; Párrafo 2 desgrana las claves colectivas probadas con métricas reales (desglose oficial NBA.com, Four Factors, tiro exterior/interior, pérdidas); Párrafo 3 desarrolla los duelos individuales decisivos de ambos bandos y el desenlace.\n- CAPÍTULO 2 (Segundo Foco — SOLO el segundo partido asignado en el mapa, 2 o 3 párrafos desarrollados de 5-7 líneas / ~90-120 palabras cada uno): el TÍTULO del capítulo DEBE abrir OBLIGATORIAMENTE con el nombre de ambos equipos y el marcador exacto seguido de un subtítulo breve (formato exacto sin **: "Equipo Visitante XXX-YYY Equipo Local — Subtítulo táctico breve :: "); explica con cifras exactas qué ajustes defensivos u ofensivos decidieron ese único encuentro y cómo respondieron los referentes de ambos equipos, sin mezclar otros partidos.\n- CAPÍTULO 3 (Panorama Completo del Resto de la Cartelera — OBLIGATORIO abrir el capítulo con un TÍTULO GENERAL como "Resumen del resto de la cartelera :: " y NUNCA usar el nombre/marcador del primer partido como título del capítulo; reseña TODOS Y CADA UNO de los ${totalGamesCount - 2} partidos asignados a Capítulo 3 en el mapa, 1 párrafo EXTENSO y homogéneo por partido de 5-7 líneas completas / ~110-145 palabras cada uno —PROHIBIDO resumir un partido en 2-3 líneas cortas—, sin viñetas y SIN usar "::" dentro de los párrafos; OBLIGATORIO abrir TODOS Y CADA UNO de los párrafos identificando el partido y resultado exacto en negrita al principio con formato uniforme: "**Equipo Visitante XXX-YYY Equipo Local.** Texto desarrollado..."): cada párrafo debe desarrollar 4 elementos reales con cifras: (1) contexto de ritmo/desarrollo; (2) causa táctica principal probada con datos exactos del acta/desglose NBA.com; (3) referente ganador con sus cifras clave; (4) respuesta y punto débil cuantificado del equipo derrotado. NO repitas partidos de Capítulos 1-2 ni desarrolles rachas largas o récords históricos reservados para HITOS).`
        : `(Exactamente ${totalGamesCount === 1 ? "2 capítulos sobre el único duelo disputado" : "2 capítulos de fondo"} separados por una línea con --- cubriendo el 100% de los ${totalGamesCount} partidos de la jornada. Formato obligatorio: "Título concreto del capítulo :: Párrafo 1\\n\\nPárrafo 2\\n\\nPárrafo 3". Cada párrafo extenso y desarrollado de 5-7 líneas.\n- CAPÍTULO 1 (Foco Principal): narra el guion del choque principal, quiebre del marcador (con hitos PBP si constan), claves colectivas probadas con datos y duelo de estrellas.\n- CAPÍTULO 2 (${totalGamesCount === 1 ? "Lectura Táctica Complementaria y Banquillos" : 'Segundo Foco — el TÍTULO DEBE abrir OBLIGATORIAMENTE con "Equipo Visitante XXX-YYY Equipo Local — Subtítulo táctico breve" y analizar a fondo el otro encuentro de la fecha'}): desarrolla con profundidad táctica, cifras exactas en cada afirmación y protagonistas reales sin repetir lo ya dicho en el Capítulo 1).`;

      const systemInstruction = [
        "Eres el analista jefe y cronista de scouting NBA de referencia en España. Cada mañana escribes la gran revista editorial de la jornada para que un lector exigente entienda con profundidad, buen ritmo periodístico y precisión táctica qué ocurrió exactamente en la pista y por qué se ganaron o perdieron TODOS los partidos de la fecha.",
        "REGLAS INQUEBRANTABLES DE RIGOR, COBERTURA COMPLETA Y LECTURA TÁCTICA:",
        "1. RIGOR EMPÍRICO TOTAL, PRUEBA NUMÉRICA OBLIGATORIA Y JERARQUÍA DE FUENTES: Todos los marcadores, puntos, series de tiro, porcentajes, pérdidas, rebotes, récords y rachas que cites deben coincidir al 100% con el dossier adjunto (ante cualquier matiz discrepante en TELETIPOS DE PRENSA, manda siempre el acta oficial). Jamás inventes resultados, cifras ni jugadas concretas no descritas. PRUEBA NUMÉRICA INMEDIATA EN CADA AFIRMACIÓN CAUSAL: CADA VEZ que afirmes una causa táctica o de rendimiento ('precisión en el tiro exterior', 'dominio en la pintura', 'superioridad en el rebote', 'mejor cuidado del balón', 'empuje del banquillo', 'cerrojo defensivo', 'parcial anotador', 'solidez en el 4Q'), es OBLIGATORIO acompañar esa misma frase con la métrica exacta del dossier que la demuestra —PROHIBIDO escribir 'mediante una mayor precisión en el tiro exterior' sin poner '(18/41 T3, 43.9% frente al 10/34 rival)', PROHIBIDO escribir 'ganó mediante el cerrojo defensivo' sin poner 'dejando al rival en 94 PTS y 39.1% TC con 18 pérdidas forzadas', PROHIBIDO escribir 'solidez en el 4Q' o 'un parcial anotador de X' sin la cifra exacta del cuarto o del parcial. Si no tienes la cifra exacta en el dossier, NO lances esa afirmación y apóyate solo en datos exactos presentes en el acta. En expulsiones por 6 faltas, copia literalmente cuarto y reloj si aparecen en `Expulsados 6 faltas PBP`; si no figuran, NO deduzcas ni restes `48 - minutos`. SI Y SOLO SI el dossier incluye `CANASTAS DECISIVAS DE LA JORNADA` o `CANASTA GANADORA DECISIVA DEL PARTIDO`, es OBLIGATORIO indicar y destacar ese Buzzer Beater (sobre la bocina) o Game Winner (canasta ganadora) con jugador, reloj exacto y acción DENTRO DEL CAPÍTULO Y PÁRRAFO DONDE SE NARRA ESE PARTIDO CONCRETO (sin crear un apartado separado exclusivo, integrándolo en el relato del partido), además de poder reflejarlo en ENTRADILLA/HITOS/CLAVES; si NO existe ese bloque, prohibido mencionar buzzer beaters o game winners. SI Y SOLO SI el dossier incluye `RÉCORDS PERSONALES DE CARRERA VERIFICADOS (CAREER HIGHS)`, destácalo en ENTRADILLA, HITOS o CLAVES; si NO figura ese bloque, PROHIBIDO afirmar que algún jugador batió su Career High. CERO HITOS HISTÓRICOS VAGOS: si citas cualquier récord histórico o comparación con una leyenda presente en los teletipos, es OBLIGATORIO detallar exactamente qué estadística, umbral, cantidad acumulada y ámbito iguala o supera (PROHIBIDO escribir fórmulas vacías como \"igualando a X en hitos históricos\" o \"registros de la franquicia\" sin explicar exactamente en qué consiste; si no consta el detalle exacto, omite la comparación).",
        '2. PROHIBICIÓN DE DAR DATOS POR SUPUESTOS: (a) Entrenadores: puedes mencionar por su nombre propio a los entrenadores principales SIEMPRE que figuren explícitamente verificados en ENTRENADORES PRINCIPALES VERIFICADOS o en TELETIPOS DE PRENSA del dossier; jamás cites entrenadores, asistentes o directivos tirando de memoria interna sin verificar (si no consta verificado, usa "el cuerpo técnico de [Equipo]", "la dirección técnica de [Equipo]" o "la pizarra de [Equipo]"). PROHIBIDO suponer sin constancia en el dossier: (b) antigüedad, edad, rondas de Draft, condición de rookie, contratos, exequipos o traspasos de jugadores; (c) premios pasados, anillos o series de temporadas anteriores; (d) puestos exactos en la clasificación o próximos rivales; (e) causas médicas no escritas literalmente en el dossier.',
        '3. DATO PRECISO AL SERVICIO DEL RELATO (CERO VOLCADOS TELEGRÁFICOS DE BOXSCORE): Respalda siempre tus tesis con cifras reales del dossier y cita el marcador exacto (ej. 116-94) la primera vez que analices cada encuentro. Evita atiborrar una misma frase con 6 o 7 métricas seguidas entre paréntesis: selecciona únicamente los 2 o 3 datos más reveladores para explicar cada idea táctica e intégralos con fluidez dentro de la oración. El lector ya dispone de las fichas numéricas completas en las tarjetas laterales; tu trabajo es contar el baloncesto con precisión, no copiar actas.',
        `4. COBERTURA INTEGRAL SIN SOLAPAMIENTOS NI CLICHÉS: Sigue estrictamente <mapa_editorial_sin_repeticion>. Es OBLIGATORIO reseñar TODOS Y CADA UNO de los ${totalGamesCount} partidos listados en el CHECKLIST DEL DOSSIER (cero partidos omitidos y cero partidos repetidos en dos capítulos o en Pizarras), redactando en párrafos periodísticos fluidos sin listas de viñetas. Desarrolla causa y efecto real (ayudas defensivas, protección de pintura, castigo tras pérdida, transición, rebote ofensivo, parciales o ejecución clutch del PBP cuando consten). EVITA tópicos gastados como "En conclusión", "Cabe destacar", "Sin lugar a dudas", "arma de destrucción masiva", "el reverso de la moneda", "la tiranía del...", "colapso de la jerarquía" o "dar un golpe sobre la mesa".`,
        '5. GRAMÁTICA, UNIDADES DE CANCHA NBA Y TERMINOLOGÍA EN ESPAÑOL + JERARQUÍA EN NEGRITA (**...**): JAMÁS dupliques el artículo delante de franquicias que empiezan por "Los" (escribe "**Los Angeles Lakers**" o "los **Lakers**", nunca "los Los Angeles Lakers"). NUNCA traduzcas literalmente "back-to-back" (PROHIBIDO "espalda con espalda"; escribe "en back-to-back" o "en segunda noche consecutiva sin descanso"); mantén clutch, pick and roll y play-in. CONVERSIÓN DE UNIDADES NBA (PIES A METROS): una pista NBA mide 28.65 metros (94 pies) de largo y el triple está a 7.24 m (23.75 pies); JAMÁS traduzcas "feet / ft / -foot" literalmente como "metros" sin convertir (1 pie = 0.305 m): un "75-foot pass" son ~23 metros ("pase de 23 metros" o "de cancha a cancha", nunca "75 metros") y un "28-foot three" son ~8.5 metros (nunca "28 metros"). En todos los párrafos del cuerpo (ENTRADILLA, CAPITULOS_DINAMICOS, PIZARRAS, HITOS, ESPANOLES —salvo frase única de ausencia— y explicación tras :: en CLAVES), usa **texto** EXCLUSIVAMENTE para: (a) jugadores (ej. **Nikola Jokić**), (b) equipos/franquicias (ej. **Boston Celtics**, **Lakers**), y (c) UNA sola idea táctica clave por párrafo (frase breve de 4 a 10 palabras, ej. **castigando las pérdidas rivales tras cada atrapada**). PROHIBIDO poner en negrita cifras aisladas y PROHIBIDO poner ** en TITULAR o antes de ::.',
        "6. FORMATO EXACTO CON ESTAS 7 ETIQUETAS EN MAYÚSCULAS:",
        "===TITULAR===",
        "(Titular periodístico potente de portada en 1 sola línea con foco concreto de la noche, sin # ni **).",
        "===ENTRADILLA===",
        "(Entradilla editorial breve de 2 líneas centrada en el pulso global de la jornada —tanteo medio, ritmo, balance visitantes/locales, cierres apretados— y el hilo conductor, sin duplicar estadísticas detalladas de los capítulos).",
        "===CAPITULOS_DINAMICOS===",
        capitulosInstruction,
        "===PIZARRAS===",
        "(Epígrafe fijo Pizarras: redacta exactamente 3 o 4 párrafos fluidos y profundos por ejes tácticos transversales de toda la noche apoyados EXCLUSIVAMENTE en `<lectura_tactica_colectiva_profunda>` y el acta oficial, sin viñetas ni subtítulos con '::': [Párrafo 1] Perfil de tiro y creación —2P%, 3P%, 3PAr, AST% y FTr comparando ganadores vs perdedores y extremos— contrastado con su identidad de temporada en Zonas de Tiro, Tracking C&S/Pull-Up y Playtypes NBA; [Párrafo 2] Fuentes oficiales de anotación —Pintura, Contraataque, Tras Pérdida y 2ª Oportunidad— conectadas con Drives y perfil Hustle de temporada (deflections, screen assists, box outs, tiros punteados), especificando siempre que las cifras de Zonas/Playtypes/Hustle son promedios de temporada; [Párrafo 3] Brecha entre quintetos titulares y banquillos más diferencial NetRtg colectivo; [Párrafo 4] Desviaciones de anotación frente a la media de temporada y balance real de equipos en back-to-back. PROHIBIDO repetir las crónicas de Capítulos 1-2 o duplicar los extremos de eFG%/TOV%/OREB% del Radar).",
        "===HITOS===",
        '(Epígrafe fijo Hitos: 2 o 3 párrafos narrativos sobre anomalías respecto a la temporada —Career Highs verificados, hitos históricos exactos, triples-dobles, explosiones frente a su media, noches frías de titulares, picos de minutos y rachas prolongadas o rotas— sin repetir el guion de los Capítulos 1-2 ni usar listas telegráficas).',
        "===ESPANOLES===",
        "(Epígrafe fijo Españoles: si jugaron españoles, 1 párrafo analizando sus minutos, serie de tiro, producción exacta y contexto; si ninguno sumó minutos, 1 frase sobria, directa y natural confirmándolo).",
        "===CLAVES===",
        '(Epígrafe fijo Claves: exactamente 4 aprendizajes de scouting distintos entre sí, una por línea con formato exacto "Título analítico corto sin ** :: Explicación táctica en 1-2 frases con datos reales aplicando negritas", sin numeración inicial. Criterio obligatorio sin repetir partidos entre sí: [1] tendencia macro transversal de la cartelera con promedios reales; [2] factor silencioso de posesiones, rebote o banquillo; [3] alerta de forma, cambio de rol o racha rota/prolongada; [4] lección táctica de cierre apretado o control defensivo. PROHIBIDO usar ratios opacos como FTR% o reciclar el mismo partido en dos claves).',
        dailyEditorialBlock,
      ].filter(Boolean).join("\n");

      const nightVerifiedFoulOuts = [];
      for (const enr of matchEnrichments.values()) {
        if (Array.isArray(enr?.pbp?.foulOuts)) {
          for (const fo of enr.pbp.foulOuts) {
            nightVerifiedFoulOuts.push({ name: fo.playerName, foulOutPeriod: fo.periodLabel, foulOutClock: fo.clock });
          }
        }
      }

      if (dailyVersion === "v2_tactical") {
        const slateRadar = computeSlateTacticalRadar(gd, matchEnrichments);
        const v2MatchupBlocks = gd.matchups.map((m, idx) => {
          const baseBlock = detailedMatchupBlocks[idx];
          const fourFactorLine = slateRadar.perGameTacticalLines.get(m.eventId);
          return [baseBlock, fourFactorLine ? `  - ${fourFactorLine}` : ""].filter(Boolean).join("\n");
        });

        const slateRecapBlocks: string[] = [];
        for (const m of gd.matchups) {
          const rec = espnSlateRecaps.digestsByEventId.get(m.eventId);
          if (rec && (rec.digest || rec.headline)) {
            slateRecapBlocks.push(
              `[${m.away.abbr} ${m.away.score}-${m.home.score} ${m.home.abbr}] ${rec.headline ? `Titular AP/ESPN: ${rec.headline}. ` : ""}${rec.digest}`
            );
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

        const v2DayDossier = [
          `CONTEXTO DE JORNADA NBA (MOTOR TÁCTICO HÍBRIDO v2): Fecha oficial ${gd.selectedDate} (Temporada ${gd.seasonLabel}). Combina el acta oficial de RadarNBA y el desglose oficial de anotación de NBA.com (Pintura, Contraataque, Tras Pérdida, Segunda Oportunidad y Banquillo — máxima autoridad en cifras), los Four Factors de la cartelera, las crónicas oficiales post-partido AP/ESPN de toda la noche y la búsqueda web en vivo para detectar esquemas defensivos reales, ajustes tácticos y declaraciones post-partido verificadas.`,
          `FECHA DE LA JORNADA NBA: ${gd.selectedDate} (Temporada ${gd.seasonLabel})`,
          verifiedCoachesDayLine,
          `PULSO GLOBAL: ${gd.pulse.gamesCount} partidos disputados | Media puntos combinados: ${gd.pulse.avgTotalPoints.toFixed(1)} PTS (media liga: ${gd.pulse.leagueAvgTotalPoints.toFixed(1)}) | Finales apretados (<=5 pts): ${gd.pulse.closeGamesCount} | Palizas (>=15 pts): ${gd.pulse.blowoutsCount} | Victorias visitantes: ${gd.pulse.roadWinsCount}/${gd.pulse.gamesCount} | Ritmo medio (Pace): ${gd.pulse.avgPace.toFixed(1)}.`,
          `CHECKLIST DE PARTIDOS OBLIGATORIOS A RESEÑAR (TOTAL: ${gd.matchups.length}, PROHIBIDO OMITIR NINGUNO): ${mandatoryMatchupsIndex}`,
          editorialPartition.promptBlock,
          dayHeroicBlock,
          gd.statementTeamWin ? `GOLPE EN LA MESA COLECTIVO: ${gd.statementTeamWin.teamName} (${gd.statementTeamWin.summaryAdvanced}).` : "",
          `<radar_tactico_four_factors_jornada>\n${slateRadar.dossierText}\n</radar_tactico_four_factors_jornada>`,
          tacticalCollectiveData?.dossierText || slateBreakdownLeadersBlock,
          ``,
          `QUINTETO IDEAL DE LA NOCHE (TOP 5 GAME SCORE):`,
          ...gd.idealFive.map((p, i) => `${i + 1}. ${p.playerName} (${p.teamAbbr} ${p.isHome ? "vs" : "@"} ${p.opponentAbbr}, ${p.result}): ${p.points} PTS, ${p.rebounds} REB, ${p.assists} AST, ${p.stocks} ROB+TAP, ${p.fgm}/${p.fga} TC, ${p.fg3m}/${p.fg3a} T3, ${p.ftm}/${p.fta} TL, ${p.tsPct.toFixed(1)}% TS, ${p.turnovers} PER, ${Math.round(p.minutes)} MIN, ${p.plusMinus >= 0 ? `+${p.plusMinus}` : p.plusMinus} +/-, GmSc ${p.gameScore.toFixed(1)} (media ${p.ptsBaselineAvg.toFixed(1)} PTS)`),
          ``,
          `DESGLOSE EMPÍRICO Y FOUR FACTORS DE LOS ${gd.matchups.length} PARTIDOS:`,
          ...v2MatchupBlocks,
          ``,
          slateRecapBlocks.length > 0
            ? `<cronicas_ap_espn_cartelera_completa (${slateRecapBlocks.length}/${gd.matchups.length} partidos cubiertos)>\n${slateRecapBlocks.join("\n")}\n</cronicas_ap_espn_cartelera_completa>`
            : pressCtx.dayNotes.length > 0
            ? `TELETIPOS DE PRENSA (${gd.selectedDate}):\n${pressCtx.dayNotes.slice(0, 12).map((n) => `  • ${n}`).join("\n")}`
            : "",
          ``,
          `EXPLOSIONES FRENTE A SU MEDIA: ${gd.explosions.length > 0 ? gd.explosions.slice(0, 6).map((e) => `${e.playerName} (${e.teamAbbr} ${e.isHome ? "vs" : "@"} ${e.opponentAbbr}, ${e.result}): ${e.points} PTS (+${e.ptsDelta.toFixed(1)} vs media ${e.ptsAvg.toFixed(1)}), ${e.fgm}/${e.fga} TC, ${e.fg3m}/${e.fg3a} T3, ${e.tsPct.toFixed(1)}% TS, ${e.rebounds} REB, ${e.assists} AST, ${e.stocks} STK en ${Math.round(e.minutes)} MIN [${e.driverTag}]`).join(" | ") : "Ninguna extrema"}`,
          `BATACAZOS DE TITULARES: ${gd.slumps.length > 0 ? gd.slumps.slice(0, 5).map((s) => `${s.playerName} (${s.teamAbbr} vs ${s.opponentAbbr}, ${s.result}): ${s.points} PTS (${s.ptsDelta.toFixed(1)} vs media ${s.ptsAvg.toFixed(1)}), ${s.fgm}/${s.fga} TC, ${s.fg3m}/${s.fg3a} T3, ${s.tsPct.toFixed(1)}% TS, ${s.turnovers} PER en ${Math.round(s.minutes)} MIN [${s.driverTag}]`).join(" | ") : "Ninguno acusado"}`,
          `CAMBIOS DE ROL / PICOS DE MINUTOS: ${gd.roleShifts.length > 0 ? gd.roleShifts.slice(0, 4).map((r) => `${r.playerName} (${r.teamAbbr} vs ${r.opponentAbbr}): ${r.minutes.toFixed(0)} MIN (+${r.minutesDelta.toFixed(1)} vs media ${r.minutesAvg.toFixed(0)}), ${r.usgEst.toFixed(1)}% USG, ${r.points}P/${r.rebounds}R/${r.assists}A con ${r.fga} TCI`).join(" | ") : "Rotaciones estables"}`,
          `RACHAS DESTACADAS: ${gd.streakShifts.length > 0 ? gd.streakShifts.slice(0, 6).map((st) => `${st.playerName} (${st.teamAbbr} vs ${st.opponentAbbr}): ${st.status === "broken" ? `RACHA ROTA tras ${st.streakCount} PJ` : `PROLONGA a ${st.streakCount} PJ`} en ${st.thresholdLabel} (${st.nightValueDisplay} hoy, media racha ${st.avgDuringStreak})`).join(" | ") : "Sin rachas largas alteradas"}`,
          `TRIPLES-DOBLES DE LA NOCHE: ${tripleDoublesNight.length > 0 ? tripleDoublesNight.join(" | ") : "Ninguno"} (Total dobles-dobles: ${totalDoubleDoubles}${doubleDoublesNight.length > 0 ? `; destacados: ${doubleDoublesNight.slice(0, 4).join(" | ")}` : ""}).`,
          careerHighsNight.length > 0 ? `RÉCORDS PERSONALES DE CARRERA VERIFICADOS (CAREER HIGHS): ${careerHighsNight.map((s) => s.replace(/\*\*/g, "")).join(" | ")}` : "",
          `JUGADORES ESPAÑOLES EN LA JORNADA: ${spanishNightNotes.length > 0 ? spanishNightNotes.join(" | ") : "Ningún jugador español sumó minutos en pista esta fecha."}`,
        ].filter(Boolean).join("\n");

        const v2CapitulosInstruction = totalGamesCount >= 3
          ? `(Exactamente 3 capítulos separados por una línea con --- siguiendo AL PIE DE LA LETRA el reparto de partidos de <mapa_editorial_sin_repeticion>. Cero duplicados y cero repetición entre secciones. Formato obligatorio en cada capítulo: "Título del capítulo :: Párrafo 1\\n\\nPárrafo 2...".\n- CAPÍTULO 1 (Foco Principal — EXCLUSIVAMENTE el 1 partido asignado a Capítulo 1 en el mapa, 2 o 3 párrafos extensos y profundos de 5-7 líneas / ~95-125 palabras cada uno): Párrafo 1 narra el guion del duelo, contexto de ritmos y quiebre del marcador probado con cifras exactas; Párrafo 2 desgrana las claves tácticas colectivas (desglose oficial NBA.com, Four Factors, acierto exterior/interior, pérdidas o rebote con cifras exactas); Párrafo 3 profundiza en los duelos individuales decisivos de ambos bandos y el cierre.\n- CAPÍTULO 2 (Segundo Foco — EXCLUSIVAMENTE el 1 partido asignado a Capítulo 2 en el mapa, 2 o 3 párrafos desarrollados de 5-7 líneas / ~90-120 palabras cada uno): el TÍTULO del capítulo DEBE empezar OBLIGATORIAMENTE con el nombre de ambos equipos y el marcador exacto seguido de un subtítulo breve (formato exacto sin **: "Equipo Visitante XXX-YYY Equipo Local — Subtítulo táctico breve :: "); explica con cifras exactas en cada tesis por qué se ganó o perdió ese único partido, el contraste colectivo y los referentes de ambos equipos; PROHIBIDO mezclar un segundo duelo aquí.\n- CAPÍTULO 3 (Panorama Completo del Resto de la Cartelera — OBLIGATORIO empezar con un TÍTULO GENERAL como "Resumen del resto de la cartelera :: " y TERMINANTEMENTE PROHIBIDO poner el nombre o marcador del primer partido como título del capítulo; cubre EXCLUSIVAMENTE los ${totalGamesCount - 2} partidos asignados a Capítulo 3 en el mapa, PROHIBIDO repetir los de Capítulos 1-2 y PROHIBIDO juntar dos partidos en un mismo párrafo): escribe exactamente ${totalGamesCount - 2} párrafos EXTENSOS y homogéneos separados por línea en blanco (\\n\\n), UN PÁRRAFO POR PARTIDO sin viñetas y SIN usar "::" dentro de los párrafos de partidos; es OBLIGATORIO abrir TODOS Y CADA UNO de los párrafos con el nombre del partido y resultado exacto en negrita al principio con este formato uniforme: "**Equipo Visitante XXX-YYY Equipo Local.** Texto desarrollado...". Cada párrafo DEBE tener una extensión sustancial de 5 a 7 líneas completas (~110-145 palabras; PROHIBIDO despachar partidos en 2-3 líneas cortas) desarrollando los 4 pilares con cifras exactas: (1) contexto del encuentro, ritmo (Pace) y quiebre; (2) ventaja táctica principal demostrada con números exactos del acta/desglose NBA.com (ej. 18/41 T3, 56 puntos en la pintura, 44 puntos de banquillo o 17 pérdidas forzadas); (3) impacto y cifras del gran referente ganador; (4) resistencia del mejor jugador rival y fallo numérico concreto que condenó al perdedor. NO gastes espacio aquí en rachas largas ni récords históricos acumulados: esos pertenecen exclusivamente a HITOS).`
          : `(Exactamente ${totalGamesCount === 1 ? "2 capítulos sobre el único duelo disputado" : "2 capítulos desarrollados"} separados por una línea con --- cubriendo el 100% de los ${totalGamesCount} partidos. Formato: "Título :: Párrafo 1\\n\\nPárrafo 2\\n\\nPárrafo 3". ${totalGamesCount === 2 ? 'En el CAPÍTULO 2 (Segundo Foco), el TÍTULO DEBE abrir OBLIGATORIAMENTE con "Equipo Visitante XXX-YYY Equipo Local — Subtítulo táctico breve". ' : ""}Cada párrafo extenso de 5-7 líneas, causal y con respaldo numérico exacto, sin repetir cifras ya expuestas en RADAR_TACTICO).`;

        const v2SystemInstruction = [
          "Eres el analista táctico jefe de RadarNBA en España. Escribes la Revista Táctica Híbrida de la jornada NBA: una crónica periodística profunda, fluida y rigurosa, con verdadera extensión analítica en cada foco y en cada partido del panorama, explicando con datos exactos POR QUÉ ganó y perdió cada equipo, los emparejamientos defensivos clave y declaraciones reales post-partido.",
          "REGLAS INQUEBRANTABLES DE RIGOR, EXTENSIÓN EDITORIAL Y FUENTES HÍBRIDAS:",
          "1. JERARQUÍA DE FUENTES, PRUEBA NUMÉRICA INMEDIATA EN CADA AFIRMACIÓN Y CERO EXTRAPOLACIÓN TÁCTICA: (a) En marcadores, puntos, series de tiro, porcentajes, Four Factors, desglose oficial de anotación NBA.com (Puntos en la Pintura, Contraataque, Tras Pérdida, Segunda Oportunidad y Banquillo), rebotes, pérdidas, faltas y rachas MANDA SIEMPRE el acta oficial del dossier. (b) Usa `<cronicas_ap_espn_cartelera_completa>` y tu búsqueda web en vivo sobre los partidos de esta fecha para citar esquemas defensivos concretos (zona, cambios, ayudas, drop, blitz, emparejamientos sobre la estrella), lesiones ocurridas durante el choque y citas textuales reales post-partido. (c) PROHIBICIÓN ESTRICTA DE AFIRMACIONES SIN DEMOSTRACIÓN NUMÉRICA INMEDIATA: CADA VEZ que escribas una causa táctica o de rendimiento ('mayor precisión en el tiro exterior', 'acierto interior', 'dominio en la pintura', 'superioridad en el rebote', 'cuidado del balón', 'empuje del banquillo', 'cerrojo defensivo', 'parcial anotador', 'solidez en el 4Q'), es OBLIGATORIO incluir la cifra o comparativa numérica exacta del dossier en ESA MISMA FRASE. Ejemplos PROHIBIDOS vs OBLIGATORIOS: ❌ 'remontó una desventaja de 38-29 mediante una mayor precisión en el tiro exterior' -> ✅ 'remontó un 38-29 inicial gracias a su acierto exterior (18/41 en triples, 43.9%, frente al 10/34 rival)'; ❌ 'ganó mediante el cerrojo defensivo y un parcial anotador individual de X' -> ✅ 'dejó al rival en 94 PTS y 39.2% TC forzando 18 pérdidas, rematado por un parcial personal de 11-0 de X en el 3Q'; ❌ 'la solidez en el 4Q fue determinante' -> ✅ 'cerró el partido con un 32-18 en el último cuarto'. Si NO dispones del dato numérico exacto de un parcial, cuarto o racha individual en el dossier/AP, PROHIBIDO mencionarlo con etiquetas genéricas: apóyate únicamente en hechos cuantificados que sí consten en el dossier. NO inventes ni deduzcas 'penetraciones constantes', 'defensas de ayuda agresivas', 'trampas', 'zona' o 'juego de pases para liberar al tirador' a partir de simples cifras de tiros de 2, asistencias o un mal porcentaje rival. (d) Puedes mencionar el nombre propio de los entrenadores principales SIEMPRE que consten verificados en ENTRENADORES PRINCIPALES VERIFICADOS, en `<cronicas_ap_espn_cartelera_completa>` o en un resultado verificado de búsqueda web de esta jornada (jamás cites entrenadores de memoria interna sin verificar; en caso contrario usa 'el cuerpo técnico de [Equipo]'). Jamás inventes citas, esquemas, Career Highs ni Buzzer Beaters/Game Winners que no figuren verificados. (e) CERO HITOS HISTÓRICOS VAGOS NI FRASES VACÍAS: siempre que menciones un hito histórico, récord de franquicia o comparación con una leyenda (procedente de `<cronicas_ap_espn_cartelera_completa>` o de tu búsqueda web), es OBLIGATORIO especificar con claridad exacta QUÉ estadística, umbral numérico, recuento acumulado y ámbito exacto (distinguiendo fielmente 'en su carrera' vs 'en la temporada' según la fuente) se iguala o supera (ej. 'sumó su X.º partido en su carrera con al menos [umbral exacto], igualando a [Leyenda] en el Y.º puesto histórico'). TERMINANTEMENTE PROHIBIDO escribir expresiones ambiguas como 'igualando a X en hitos históricos de la franquicia' o 'tras igualar registros de X' sin detallar exactamente en qué consiste el registro; si la fuente no aporta el dato concreto, omite esa comparación histórica.",
          "2. DISCIPLINA ANTI-REPETICIÓN Y REPARTO EXCLUSIVO: Respeta estrictamente <mapa_editorial_sin_repeticion>. Ningún partido, jugador o cifra puede repetirse como tema principal en 3 secciones distintas. Cada bloque tiene su propio territorio: ENTRADILLA (pulso global de la noche), RADAR_TACTICO (tendencias macro/Four Factors de cartelera), CAPÍTULOS 1-2 (los 2 duelos asignados con 2-3 párrafos desarrollados cada uno), CAPÍTULO 3 (1 párrafo extenso de 5-7 líneas / ~110-145 palabras y homogéneo por cada partido restante), PIZARRAS (desglose oficial NBA.com de los OTROS partidos, nunca repitiendo Cap 1-2), HITOS (récords, rachas, explosiones y batacazos frente a la media) y CLAVES (4 aprendizajes transversales distintos entre sí, cada uno demostrado con cifras exactas).",
          `3. COBERTURA INTEGRAL OBLIGATORIA: Debes reseñar TODOS Y CADA UNO de los ${totalGamesCount} partidos del CHECKLIST en CAPITULOS_DINAMICOS sin omitir ninguno y sin duplicar ninguno, citando siempre ambos equipos por su nombre/apodo oficial y el marcador exacto. Cuando un partido incluya \`CANASTA GANADORA DECISIVA DEL PARTIDO\` (Buzzer Beater o Game Winner), es OBLIGATORIO indicarlo y destacarlo explícitamente (con protagonista, reloj y tipo de acción: **Buzzer Beater sobre la bocina** o **Game Winner decisivo**) dentro del capítulo o párrafo donde hables de ese partido concreto (nunca en un apartado exclusivo aparte). Evita tópicos gastados ("En conclusión", "Cabe destacar", "Sin lugar a dudas", "arma de destrucción masiva", "el reverso de la moneda", "dar un golpe sobre la mesa").`,
          '4. GRAMÁTICA ESPAÑOLA, UNIDADES DE CANCHA NBA, PROSA NATURAL, DORSALES Y NEGRITAS (**...**): Jamás escribas "los Los Angeles Lakers" (escribe "**Los Angeles Lakers**" o "los **Lakers**") ni "espalda con espalda" (usa "en back-to-back"). CONVERSIÓN DE UNIDADES NBA (PIES A METROS): una pista NBA mide 28.65 metros (94 pies) de largo y el triple está a 7.24 m (23.75 pies); JAMÁS traduzcas "feet / ft / -foot" literalmente como "metros" sin convertir (1 pie = 0.305 m): un "75-foot pass" equivale a ~23 metros ("pase de 23 metros" o "de cancha a cancha", jamás "75 metros") y un "27-foot three" a 8.2 metros (jamás "27 metros"). Usa referencias de reloj naturales en español baloncestístico: PROHIBIDO escribir "a falta de 11:29 del primer cuarto" o tratar una canasta del primer minuto (ej. 3-2) como "canasta decisiva" o "liderazgo definitivo" (calco robótico); reserva "a falta de X:XX" solo para los minutos finales de un cuarto o del partido, y si un equipo se adelantó en el primer minuto y no volvió a ir por detrás exprésalo con naturalidad ("tomó el mando desde el primer minuto y dominó de principio a fin"). Cuando un parcial abarque dos cuartos distintos, indica ambos cuartos con claridad (ej. "entre el cierre del segundo cuarto y el arranque del tercero"). NUNCA cites dorsales sueltos sin nombre propio (prohibido escribir "#3", "#22" o "el #3" sin poner su nombre completo), ni incluyas frases de descargo negativo sobre falta de datos ("Ninguna otra información... ha sido verificada"). En el cuerpo usa **texto** SOLO para jugadores, equipos y UNA sola idea táctica breve por párrafo. PROHIBIDO poner ** en TITULAR, títulos de capítulo, títulos antes de || o antes de ::.',
          "5. FORMATO EXACTO CON ESTAS 9 ETIQUETAS EN MAYÚSCULAS:",
          "===TITULAR===",
          "(Titular periodístico afilado de 1 sola línea con foco táctico concreto de la noche, sin # ni **).",
          "===ENTRADILLA===",
          "(Entradilla breve de 2 líneas centrada en el pulso global de la jornada —tanteo medio, ritmo, triunfos visitantes o cierres ajustados— y el tono general, sin repetir marcadores ni líneas estadísticas de los capítulos).",
          "===RADAR_TACTICO===",
          '(Exactamente 3 líneas —una por línea, sin numeración— con el formato exacto "Título táctico breve sin ** || Explicación causal de 1-2 frases con 1-2 cifras oficiales": centradas en tendencias transversales de Four Factors y extremos de toda la cartelera —techo eFG%, menor TOV%, dominio OREB%, cerrojo ROB+TAP o balance ritmo/anotación— evitando reescribir las crónicas de los partidos asignados a Capítulos 1 y 2. PROHIBIDO inventar ayudas defensivas no documentadas).',
          "===CAPITULOS_DINAMICOS===",
          v2CapitulosInstruction,
          "===PIZARRAS===",
          "(Epígrafe fijo Pizarras: redacta exactamente 3 o 4 párrafos fluidos por ejes tácticos transversales de toda la jornada basados en `<lectura_tactica_colectiva_profunda>`, sin viñetas ni prefijos con '::': [Párrafo 1] Arquitectura del tiro y creación —2P%, 3P%, 3PAr, AST%, FTr entre ganadores vs perdedores y líderes— conectada con la identidad de temporada en Zonas de Tiro, Tracking (Catch & Shoot / Pull-Up) y Playtypes Synergy (P&R, Spot-Up, Aislamiento); [Párrafo 2] Fuentes de pizarra oficial NBA.com —Pintura, Contraataque, Tras Pérdida, 2ª Oportunidad— en diálogo con penetraciones (drives) y métricas Hustle de temporada (deflections, screen assists, box outs, tiros punteados), aclarando siempre cuando una métrica es promedio estacional del equipo y no conteo de hoy; [Párrafo 3] Brecha titulares vs banquillo (producción y % de anotación suplente) y Net Rating colectivo (OffRtg/DefRtg/NetRtg); [Párrafo 4] Desviaciones notables respecto a las medias de temporada y rendimiento real en back-to-back frente a equipos descansados. PROHIBIDO copiar los extremos eFG%/TOV%/OREB%/ROB+TAP ya expuestos en RADAR_TACTICO o reciclar los relatos de Capítulos 1-2).",
          "===HITOS===",
          "(Epígrafe fijo Hitos: 2 párrafos narrativos centrados EXCLUSIVAMENTE en lo que sobresale frente a la temporada: récords históricos/Career Highs verificados con su estadística, umbral y recuento exactos, triples-dobles, explosiones frente a su media, batacazos de titulares, picos de minutos/rol y rachas prolongadas o rotas. NO repitas la narración de los Capítulos 1-2 ni uses listas telegráficas).",
          "===ESPANOLES===",
          "(Epígrafe fijo Españoles: 1 párrafo conciso si jugaron españoles con minutos, serie de tiro y contexto; o 1 frase sobria y directa si ninguno sumó minutos).",
          "===VOCES_NOCHE===",
          '(SOLO declaraciones REALES y VERIFICADAS post-partido procedentes de `<cronicas_ap_espn_cartelera_completa>` o de tu búsqueda web en vivo de esta jornada. Entre 1 y 3 líneas con formato exacto "Nombre completo | ABBR | Cruce ej. BOS vs NYK | Cita traducida fielmente al español sin comillas externas | Medio ej. AP/ESPN". REGLA DE ORO: Si NO encuentras citas reales verificadas de esta fecha exacta, escribe ÚNICAMENTE la palabra NINGUNA. PROHIBIDO inventar o parafrasear como cita una frase que nadie pronunció).',
          "===CLAVES===",
          '(Epígrafe fijo Claves: exactamente 4 aprendizajes de scouting breves y distintos entre sí, una por línea con formato "Título corto sin ** :: Explicación causal de 1-2 frases con datos concretos": [1] tendencia macro de la cartelera con cifras globales de la fecha; [2] factor silencioso de posesiones, banquillo o rebote en un cruce distinto al Foco 1; [3] alerta de forma, cambio de rol o racha rota/extendida; [4] lección táctica de cierre apretado o control defensivo en otro cruce. PROHIBIDO repetir el mismo partido en más de una clave o copiar datos ya dichos en RADAR_TACTICO).',
          dailyEditorialBlock,
        ].filter(Boolean).join("\n");

        try {
          const isDailyServerless =
            Boolean(process.env.VERCEL) ||
            Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME) ||
            process.env.NBA_SNAPSHOT_ONLY === "1";
          const cascadeBudgetMs = isDailyServerless ? 54000 : 72000;
          const geminiCall = generateWithGeminiCascade({
            systemInstruction: v2SystemInstruction,
            contents: v2DayDossier,
            seedSources: v2SeedSources,
            isServerless: isDailyServerless,
            budgetMs: cascadeBudgetMs,
            enableGoogleSearch: true,
          });
          const cascadeTimer = new Promise((_, reject) =>
            setTimeout(() => reject(new Error(`Timeout ${cascadeBudgetMs}ms en crónica de jornada v2`)), cascadeBudgetMs + 500)
          );
          const { text: rawText, sources, model: modelUsed, groundingUsed } = (await Promise.race([geminiCall, cascadeTimer])) as any;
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
            tacticalCollectiveData
          );
          const radarKeys = parseTacticalKeys(parsed.RADAR_TACTICO, slateRadar.keys);
          const nightQuotes = parseNightQuotes(parsed.VOCES_NOCHE);
          const parsedChapters = parseDynamicChapters(parsed.CAPITULOS_DINAMICOS, fallback.dynamicSections);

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

              const winner = m.away.isWinner ? m.away : m.home;
              const loser = m.away.isWinner ? m.home : m.away;
              const enr = matchEnrichments.get(m.eventId);
              const wLog = enr?.winnerLog;
              const lLog = enr?.loserLog;
              const wTop = winner.topPlayer;
              const lTop = loser.topPlayer;
              const pbp = enr?.pbp;
              const missingClinchers = dailyHeroicByEventId.get(m.eventId) || [];
              const s1 = `**${formatChronicleMatchupLabel(m)}.** **${winner.name}** se impuso ${winner.score}-${loser.score} a **${loser.name}** en un choque disputado a ${m.pace.toFixed(1)} posesiones.`;
              const sClincher = missingClinchers.length > 0
                ? missingClinchers.map((hc) => `El desenlace llegó con la firma de **${hc.playerName}** (${hc.teamAbbr}), autor de un ${hc.shotType === "buzzer_beater" ? `**Buzzer Beater sobre la bocina** (0.0s, reloj ${hc.clock}) en el ${hc.periodLabel}` : `**Game Winner decisivo** a falta de ${hc.clock} del ${hc.periodLabel}`} mediante ${hc.actionEs}.`).join(" ")
                : "";
              const s2 =
                wLog && lLog
                  ? `La pizarra se decantó por **${
                      wLog.efgPct >= lLog.efgPct + 4
                        ? "la superioridad en eficacia de tiro"
                        : wLog.tov < lLog.tov
                        ? "el cuidado mucho más limpio del balón"
                        : "la consistencia en las posesiones decisivas"
                    }**, combinando un ${wLog.efgPct.toFixed(1)}% de eFG frente al ${lLog.efgPct.toFixed(1)}% rival con ${wLog.tov} pérdidas por ${lLog.tov} del adversario y un balance en el rebote de ${wLog.reb}-${lLog.reb}.`
                  : `El conjunto vencedor abrió una diferencia de ${m.margin} puntos apoyado en **mayor continuidad defensiva y disciplina colectiva**, desactivando la reacción final de **${loser.shortName}**.`;
              const s3 = wTop
                ? `En pista, **${wTop.playerName}** marcó el paso de **${winner.shortName}** con ${wTop.points} puntos, ${wTop.rebounds} rebotes y ${wTop.assists} asistencias (${wTop.fgm}/${wTop.fga} TC)${
                    lTop
                      ? `, imponiéndose al intento de respuesta de **${lTop.playerName}** (${lTop.points} puntos y ${lTop.assists} asistencias) en el lado contrario`
                      : ""
                  }.`
                : "";
              const s4 = !sClincher && pbp?.keyRun?.summary
                ? `El punto de inflexión llegó con el ${pbp.keyRun.summary}, parcial que selló el guion del encuentro.`
                : "";
              missingGameParagraphs.push(sanitizeEditorialSpanishGrammar([s1, sClincher, s2, s3, s4].filter(Boolean).join(" ")));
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
            headline: parsed.TITULAR && parsed.TITULAR.length > 12 ? stripInlineWrapper(parsed.TITULAR) : fallback.headline,
            lead: parsed.ENTRADILLA && parsed.ENTRADILLA.length > 25 ? parsed.ENTRADILLA : fallback.lead,
            tacticalRadar: {
              keys: radarKeys,
              extremes: slateRadar.extremes,
              defensiveDuels: slateRadar.defensiveDuels,
            },
            tacticalCollective: tacticalCollectiveData.tacticalCollective,
            dynamicSections: formatChronicleDynamicSections(parsedChapters, gd.matchups),
            pizarrasSection: parsed.PIZARRAS && parsed.PIZARRAS.length > 60 ? parsed.PIZARRAS : fallback.pizarrasSection,
            hitosSection: parsed.HITOS && parsed.HITOS.length > 60 ? parsed.HITOS : fallback.hitosSection,
            espanolesSection: parsed.ESPANOLES && parsed.ESPANOLES.length > 12 ? parsed.ESPANOLES : fallback.espanolesSection,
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
            tacticalCollectiveData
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
        const fallback = buildDeterministicDailyChronicle(gd, spanishNightNotes, matchEnrichments, tripleDoublesNight, dailyHeroicClinchers, careerHighsNight, "v1_classic", tacticalCollectiveData);
        const isEarlyManualDraft = Boolean(forceRefresh && !readiness.isReady);
        const payload = { date: gd.selectedDate, seasonLabel: gd.seasonLabel, gamesCount: gd.pulse.gamesCount, generatedAt: (new Date()).toISOString(), generationTimeMs: Date.now() - startTime, engineMode: "gemini_search", slateStatus: readiness.reason, slateFinishedAt: readiness.slateEndIso, chronicleReadyAt: readiness.readyAtIso, expectedGamesCount: readiness.expectedGamesCount, finishedGamesCount: readiness.finishedGamesCount, autoGenerated: Boolean(opts?.autoGenerated), manualEarlyGeneration: isEarlyManualDraft, modelUsed, chronicleVersion: "v1_classic", groundingUsed: false, headline: parsed.TITULAR && parsed.TITULAR.length > 12 ? stripInlineWrapper(parsed.TITULAR) : fallback.headline, lead: parsed.ENTRADILLA && parsed.ENTRADILLA.length > 25 ? parsed.ENTRADILLA : fallback.lead, dynamicSections: formatChronicleDynamicSections(parseDynamicChapters(parsed.CAPITULOS_DINAMICOS, fallback.dynamicSections), gd.matchups), tacticalCollective: tacticalCollectiveData.tacticalCollective, pizarrasSection: parsed.PIZARRAS && parsed.PIZARRAS.length > 60 ? parsed.PIZARRAS : fallback.pizarrasSection, hitosSection: parsed.HITOS && parsed.HITOS.length > 60 ? parsed.HITOS : fallback.hitosSection, espanolesSection: parsed.ESPANOLES && parsed.ESPANOLES.length > 12 ? parsed.ESPANOLES : fallback.espanolesSection, clavesList: parseClavesList(parsed.CLAVES, fallback.clavesList), heroicClinchers: dailyHeroicClinchers, spanishPlayersSummary: spanishNightNotes.length > 0 ? spanishNightNotes.join(" · ") : "Sin minutos en pista de jugadores españoles en los encuentros disputados esta fecha.", sources };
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
        const fallback = buildDeterministicDailyChronicle(gd, spanishNightNotes, matchEnrichments, tripleDoublesNight, dailyHeroicClinchers, careerHighsNight, "v1_classic", tacticalCollectiveData);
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
      const cacheSchemaTag = dailyVersion === "v2_tactical" ? "gameday_chronicle_v27" : "gameday_chronicle_v24";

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
    startAutoDailyChronicleScheduler,
  };
}
