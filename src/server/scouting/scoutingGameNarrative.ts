// @ts-nocheck
import { getPlayerPriorCareerBaseline } from "../nbaCareerHistoryService.ts";
import { buildEditorialDirectivesPromptBlock, loadEditorialConfig } from "../editorialConfigService.ts";
import {
  buildDefendingChampionDossierLine,
  formatThousandsEs,
  isSeason2026OrLater,
  normalizePlain,
} from "./scoutingConstants.ts";
import {
  readSharedPersistedNarrative,
  reportInflight,
  reportMemoryCache,
  writeSharedPersistedNarrative,
} from "./scoutingNarrativeCache.ts";
import {
  buildGameRosterJerseyEntries,
  computeGameTacticalProfile,
  normalizeEditorialParagraphBreaks,
  parseClavesList,
  parseDelimitedSections,
  parsePostgameQuotes,
  parseSpotlight,
  parseTacticalKeys,
  reconcileVerifiedFoulOutTimings,
  resolveBareJerseysInNarrative,
  sanitizeEditorialSpanishGrammar,
  sanitizeUnverifiedCoachClaims,
  stripInlineWrapper,
  stripUnverifiedMetaDisclaimers,
} from "./scoutingTextAndSanitizers.ts";
import { generateWithGeminiCascade, getGeminiClient, isQuotaExhaustedError, isTransientOverloadError } from "./geminiCascade.ts";
import { buildTeamPlaytypesAndZonesDossierBlock } from "./scoutingTacticalCollective.ts";

export function createScoutingGameNarrative(
  deps: any,
  helpers: {
    buildGameOfficialReportData: (eventId: string, forceRefresh?: boolean) => Promise<any>;
    fetchLivePressContext: (dateIso: string, forceRefresh?: boolean) => Promise<any>;
    fetchEspnFullGameRecap: (hintId: string, gameDate: string, awayAbbr: string, homeAbbr: string, forceRefresh?: boolean) => Promise<any>;
    fetchNbaOfficialBlueprintAndMatchups: (gameId: string, seasonLabel: string, dateIso: string, awayAbbr: string, homeAbbr: string, forceRefresh?: boolean) => Promise<any>;
    fetchLiveTeamHeadCoaches?: (teamAbbrs: string[], gameDateIso?: string, forceRefresh?: boolean) => Promise<Map<string, string>>;
  }
) {
  const {
    buildGameOfficialReportData,
    fetchLivePressContext,
    fetchEspnFullGameRecap,
    fetchNbaOfficialBlueprintAndMatchups,
    fetchLiveTeamHeadCoaches,
  } = helpers;

  function buildDeterministicGameNarrative(report, chronicleVersion: "v1_classic" | "v2_tactical" = "v1_classic") {
    const winner = report.away.isWinner ? report.away : report.home;
    const loser = report.away.isWinner ? report.home : report.away;
    const margin = Math.abs(winner.score - loser.score);
    const wt = winner.totals;
    const lt = loser.totals;
    const wStar = winner.podium[0];
    const wSecond = winner.podium[1];
    const lStar = loser.podium[0];
    const clincher = Array.isArray(report.heroicClinchers) && report.heroicClinchers.length > 0 ? report.heroicClinchers[0] : null;
    const clincherIsBB = clincher?.shotType === "buzzer_beater";
    const clincherPhrase = clincher
      ? (clincherIsBB ? "con un Buzzer Beater sobre la bocina" : "con un Game Winner decisivo")
      : "";
    const clincherTiming = clincher
      ? (clincherIsBB ? `sobre la bocina del ${clincher.periodLabel} (0.0s)` : `a falta de ${clincher.clock} del ${clincher.periodLabel}`)
      : "";
    const pressHeadline = clincher
      ? `${winner.shortName} vence a ${loser.shortName} (${report.away.score}-${report.home.score}) ${clincherPhrase} de #${clincher.jersey} ${clincher.playerName}`
      : wStar ? `${winner.shortName} impone su ley ante ${loser.shortName} (${report.away.score}-${report.home.score}) al ritmo de #${wStar.jersey} ${wStar.name}` : `${winner.name} resuelve el pulso ante ${loser.name} (${report.away.score}-${report.home.score}) en ${report.arenaName}`;
    const pressLead = clincher
      ? `**${winner.name}** (${winner.recordAfter}) selló una victoria inolvidable ${report.away.isWinner ? "a domicilio" : "en su pista"} gracias a **#${clincher.jersey} ${clincher.playerName}**, autor del ${clincherIsBB ? "Buzzer Beater (BB)" : "Game Winner (GW)"} mediante un ${clincher.actionEs} ${clincherTiming} ante **${loser.name}** (${loser.recordAfter}).`
      : `**${winner.name}** (${winner.recordAfter}) sell\xF3 el triunfo ${report.away.isWinner ? "a domicilio" : "en su pista"} apoyado en un ${wt.efgPct.toFixed(1)}% de tiro efectivo y **el golpe t\xE1ctico asestado en ${report.decisivePeriodLabel}**, dejando sin premio la resistencia de **${loser.name}** (${loser.recordAfter}).`;
    const paceSignStr = report.paceDiffVsLeague >= 0 ? `+${report.paceDiffVsLeague.toFixed(1)}` : report.paceDiffVsLeague.toFixed(1);
    const periods = Array.isArray(report.periods) ? report.periods : [];
    let openingPacePara = "";
    if (periods.length >= 4) {
      const halfAway = (periods[0]?.awayScore || 0) + (periods[1]?.awayScore || 0);
      const halfHome = (periods[0]?.homeScore || 0) + (periods[1]?.homeScore || 0);
      openingPacePara = `El duelo arrancó con parciales iniciales de ${periods[0].label} (${periods[0].awayScore}-${periods[0].homeScore}) y ${periods[1].label} (${periods[1].awayScore}-${periods[1].homeScore}) para llegar al descanso con ${report.away.shortName} ${halfAway}-${halfHome} ${report.home.shortName}. Desde el salto inicial el ritmo se situó en ${wt.pace.toFixed(1)} posesiones (${paceSignStr} respecto a las ${report.leagueAvgPace.toFixed(1)} de media NBA esta temporada)${report.leadChanges !== null ? `, en una primera mitad marcada por ${report.leadChanges} cambios de mando y ${report.timesTied ?? 0} empates globales` : ""}.`;
    } else {
      openingPacePara = `El encuentro entre **${report.away.shortName}** y **${report.home.shortName}** se disputó a un ritmo de ${wt.pace.toFixed(1)} posesiones (${paceSignStr} respecto a las ${report.leagueAvgPace.toFixed(1)} de promedio NBA), **imponiendo el control del tempo competitivo** desde los primeros intercambios.`;
    }

    const isTightGameFallback =
      margin <= 6 || Boolean(report.pbpHighlights?.clutchExecution?.isClutchGame) || Boolean(report.isOvertime);
    let turningPointPara = isTightGameFallback
      ? `El duelo se mantuvo abierto hasta ${report.decisivePeriodLabel}, donde **${winner.shortName}** **encontró el acierto decisivo en las posesiones calientes** para decantar el equilibrio frente a **${loser.shortName}**.`
      : wt.biggestLead !== null && wt.biggestRun !== null
      ? `El punto de ruptura del guion llegó en ${report.decisivePeriodLabel}, tramo donde **${winner.shortName}** estiró su máxima renta hasta los +${wt.biggestLead} puntos tras encadenar un parcial de ${wt.biggestRun}-0 que **desarmó el balance defensivo rival**.`
      : `El equilibrio terminó de inclinarse en ${report.decisivePeriodLabel}, donde **${winner.shortName}** **encontró el punto de ruptura definitivo** para tomar el mando frente a **${loser.shortName}**.`;
    if (report.pbpHighlights?.breakpoint?.summary && !report.pbpHighlights.breakpoint.isTightClutchAfter) {
      turningPointPara += ` ${report.pbpHighlights.breakpoint.summary}.`;
    }
    if (report.pbpHighlights?.keyRun?.summary) {
      const nonDecisiveFallbackRun =
        report.pbpHighlights.keyRun.isDecisiveRun === false ||
        report.pbpHighlights.keyRun.wasErasedOrTightLater === true ||
        isTightGameFallback;
      turningPointPara += nonDecisiveFallbackRun
        ? ` Aunque hubo un ${report.pbpHighlights.keyRun.summary}, el pulso se mantuvo vivo hasta el cierre.`
        : ` El flujo anotador quedó marcado por el ${report.pbpHighlights.keyRun.summary}.`;
    }

    const q4Period = periods.length >= 4 ? periods[3] : null;
    const otPeriods = periods.slice(4);
    const closingPeriodsLabel = otPeriods.length > 0
      ? `${q4Period ? `${q4Period.label} (${q4Period.awayScore}-${q4Period.homeScore})` : "el último cuarto"} y ${otPeriods.map((p) => `${p.label} (${p.awayScore}-${p.homeScore})`).join(", ")}`
      : q4Period
      ? `el último cuarto (${q4Period.awayScore}-${q4Period.homeScore})`
      : "el tramo decisivo";
    const closingExecutionPara = `En ${closingPeriodsLabel}, **la gestión quirúrgica del tempo ofensivo** (${wt.offRtg.toFixed(1)} de eficiencia ofensiva frente a ${lt.offRtg.toFixed(1)}) permitió a **${winner.shortName}** sostener el pulso hasta el definitivo ${report.away.score}-${report.home.score} ante **${loser.shortName}** (${margin} puntos de margen final).`;

    let dynamicSpotlight = null;
    if (report.isOvertime) {
      const otHeroTail = clincher
        ? ` El broche final llegó con **#${clincher.jersey} ${clincher.playerName}** anotando un ${clincher.actionEs} ${clincherTiming} como ${clincherIsBB ? "Buzzer Beater sobre la bocina" : "Game Winner ganador"}.`
        : "";
      dynamicSpotlight = { title: clincher ? `Prórroga resuelta ${clincherIsBB ? "sobre la bocina" : "con Game Winner"}` : "Tiempo extra bajo máxima presión", body: `El choque exigió ${report.overtimeCount > 1 ? `${report.overtimeCount} prórrogas` : "cinco minutos suplementarios"} tras agotarse el tiempo reglamentario en máxima igualdad, poniendo a prueba las piernas de los titulares y **premiando la ejecución en media pista** de **${winner.shortName}** frente a **${loser.shortName}**.${otHeroTail}` };
    } else if (clincher) {
      dynamicSpotlight = {
        title: clincherIsBB ? "Buzzer Beater sobre la bocina" : "Game Winner en los últimos segundos",
        body: `Con el marcador al límite, **${winner.shortName}** confió la posesión definitiva a **#${clincher.jersey} ${clincher.playerName}**, quien conectó un ${clincher.actionEs} ${clincherTiming} para **sentenciar el duelo con el tiro ganador** (${report.away.score}-${report.home.score}) ante **${loser.shortName}**.`,
      };
    } else if (report.pbpHighlights?.clutchExecution?.isClutchGame && margin <= 5) {
      dynamicSpotlight = {
        title: "Duelo táctico en el clutch (últimos 5 minutos)",
        body: `Con el electrónico comprimido en cinco puntos o menos durante el tramo final, **la lucidez en la toma de decisiones al límite** dictó sentencia entre **${winner.shortName}** y **${loser.shortName}**. ${report.pbpHighlights.clutchExecution.summaryNarrative}.`,
      };
    } else if (Math.abs(wt.benchPoints - lt.benchPoints) >= 16) {
      const benchWinner = wt.benchPoints > lt.benchPoints ? winner.shortName : loser.shortName;
      dynamicSpotlight = { title: `Desequilibrio en los tramos de segunda unidad`, body: `La brecha de banquillos (${wt.benchPoints}-${lt.benchPoints} en puntos de suplentes) **alteró los minutos de descanso titular**, dando aire constante a la rotación de **${benchWinner}**.` };
    }

    let clutchClosingPara = "";
    if (clincher) {
      clutchClosingPara = `La última palabra en el clutch perteneció a **#${clincher.jersey} ${clincher.playerName}**, firmando ese ${clincherIsBB ? "Buzzer Beater (BB)" : "Game Winner (GW)"} (${clincher.actionEs}) ${clincherTiming} que dejó sin margen de réplica a **${loser.shortName}**.`;
    } else if (report.pbpHighlights?.clutchExecution?.isClutchGame && report.pbpHighlights.clutchExecution.summaryNarrative) {
      clutchClosingPara = `Ya en las posesiones calientes del clutch (últimos 5 minutos con margen ≤5 puntos), **${winner.shortName}** impuso su temple sin ceder el mando: ${report.pbpHighlights.clutchExecution.summaryNarrative}.`;
    } else if (report.pbpHighlights?.clutchPlays && report.pbpHighlights.clutchPlays.length > 0) {
      const clutchSummary = report.pbpHighlights.clutchPlays.slice(0, 3).map((c) => `[${c.periodLabel} ${c.clock}] ${c.description}`).join("; ");
      clutchClosingPara = `En los compases calientes del cierre, las acciones determinantes del Play-by-Play terminaron de inclinar la balanza: ${clutchSummary}.`;
    } else if (report.isOvertime || margin <= 8) {
      clutchClosingPara = `En las últimas posesiones, **la seguridad en el cuidado del balón** y el control del rebote defensivo evitaron cualquier intento de remontada de **${loser.shortName}**.`;
    }
    const gameFlowParagraphs = [openingPacePara, turningPointPara, closingExecutionPara, clutchClosingPara].filter(Boolean);

    const playtypesDna = buildTeamPlaytypesAndZonesDossierBlock(
      report.away.abbr,
      report.away.name,
      report.home.abbr,
      report.home.name
    );
    const playtypesContrastTail =
      playtypesDna.awaySummary || playtypesDna.homeSummary
        ? ` Contrastando ese mapa de anotación con la identidad de la temporada, ${[
            playtypesDna.awaySummary,
            playtypesDna.homeSummary,
          ]
            .filter(Boolean)
            .join("; ")}.`
        : "";
    const paintAndThreeBattle = wt.ptsPaint !== null && lt.ptsPaint !== null ? `En la pizarra de espacios, **${winner.name}** **dominó la selección de tiro interior y exterior** con un ${wt.efgPct.toFixed(1)}% en tiro efectivo (${wt.fg3m}/${wt.fg3a} en triples) y ${wt.ptsPaint} puntos en la pintura frente a los ${lt.ptsPaint} de **${loser.shortName}**${wt.ptsSecondChance !== null && lt.ptsSecondChance !== null ? `, sumando además ${wt.ptsSecondChance}-${lt.ptsSecondChance} en segundas oportunidades` : ""}, mientras que en el rebote el pulso cerró ${wt.reb}-${lt.reb} (${wt.oreb} capturas ofensivas del ganador por ${lt.oreb} del rival).${playtypesContrastTail}` : `En el pulso de los Cuatro Factores, **${winner.name}** **marcó diferencias desde la eficiencia real de tiro** con un ${wt.efgPct.toFixed(1)}% de acierto efectivo (${wt.fg3m}/${wt.fg3a} desde el perímetro) frente al ${lt.efgPct.toFixed(1)}% de **${loser.name}**, acompañando el acierto con un balance reboteador de ${wt.reb}-${lt.reb}.${playtypesContrastTail}`;
    const isNonTechnicalAbsence = (a) => a.statusType !== "coach_decision" && a.statusType !== "gleague" && a.statusType !== "foul_out";
    const awayMedAbs = report.away.absencesAndDnp.filter(isNonTechnicalAbsence);
    const homeMedAbs = report.home.absencesAndDnp.filter(isNonTechnicalAbsence);
    const awayFoulOuts = report.away.absencesAndDnp.filter((a) => a.statusType === "foul_out");
    const homeFoulOuts = report.home.absencesAndDnp.filter((a) => a.statusType === "foul_out");
    const formatFoulOutPlayer = (a) => {
      const minStr = a.minutesPlayed !== undefined && a.minutesPlayed !== null ? ` (${a.minutesPlayed}')` : "";
      const timingStr = a.foulOutPeriod && a.foulOutClock ? ` en el ${a.foulOutPeriod} faltando ${a.foulOutClock}` : "";
      return `**#${a.jersey} ${a.name}**${minStr} fue expulsado por seis faltas${timingStr}`;
    };
    const joinListEs = (items) => items.length <= 1 ? items[0] || "" : `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`;
    const foulOutClauses = [];
    if (awayFoulOuts.length > 0) {
      foulOutClauses.push(`en el bando visitante (${report.away.abbr}), ${joinListEs(awayFoulOuts.map(formatFoulOutPlayer))}`);
    }
    if (homeFoulOuts.length > 0) {
      foulOutClauses.push(`por los locales (${report.home.abbr}), ${joinListEs(homeFoulOuts.map(formatFoulOutPlayer))}`);
    }
    const foulOutsProse = foulOutClauses.length > 0 ? ` En el apartado disciplinario, ${foulOutClauses.join("; ")}.` : "";
    const benchAndAbsences = `La rotación de segunda unidad aportó ${wt.benchPoints} puntos en **${winner.shortName}** por ${lt.benchPoints} del banquillo de **${loser.shortName}**${wt.ptsFastBreak !== null && lt.ptsFastBreak !== null ? `, **castigando cada pérdida a campo abierto** con un parcial de ${wt.ptsFastBreak}-${lt.ptsFastBreak} al contraataque y ${wt.ptsOffTov ?? 0} tantos tras las ${lt.tov} pérdidas rivales` : `, **penalizando los errores en el manejo** tras las ${lt.tov} pérdidas de **${loser.shortName}**`}.${foulOutsProse}${awayMedAbs.length > 0 || homeMedAbs.length > 0 ? ` Las rotaciones estuvieron condicionadas por el parte oficial de bajas: ${[...awayMedAbs.map((a) => `**${a.name}** (${report.away.abbr} · ${a.statusLabel || "Baja"}: ${a.note})`), ...homeMedAbs.map((a) => `**${a.name}** (${report.home.abbr} · ${a.statusLabel || "Baja"}: ${a.note})`)].slice(0, 4).join("; ")}.` : ""}`;
    const xFactorSection = wStar && lStar ? `El tim\xF3n ofensivo perteneci\xF3 a **#${wStar.jersey} ${wStar.name}** (${wStar.points} puntos, ${wStar.rebounds} rebotes, ${wStar.assists} asistencias, GmSc ${wStar.gameScore.toFixed(1)}), **generando ventajas constantes sobre la primera ayuda** de **${loser.shortName}**.

Como Factor X emergi\xF3 ${wSecond ? `**#${wSecond.jersey} ${wSecond.name}** (${wSecond.points} puntos, ${wSecond.rebounds} rebotes y ${wSecond.assists} asistencias, ${wSecond.plusMinus >= 0 ? `+${wSecond.plusMinus}` : wSecond.plusMinus} en pista)` : `el bloque exterior de **${winner.shortName}**`}, **dando continuidad ofensiva a cada tramo sin bal\xF3n**, mientras que en **${loser.name}** la producci\xF3n de **#${lStar.jersey} ${lStar.name}** (${lStar.points} puntos, ${lStar.rebounds} rebotes, ${lStar.assists} asistencias) sostuvo la pelea hasta el desenlace.` : `**El reparto coral en ataque est\xE1tico** de **${winner.name}** inclin\xF3 la balanza en las posesiones calientes del \xFAltimo cuarto ante **${loser.name}**.`;
    const ddProse = report.milestonesList.length > 0 ? `La hoja estad\xEDstica dej\xF3 actuaciones de dobles figuras m\xFAltiples con ${report.milestonesList.map((m) => m.type === "TD" ? `el triple-doble de **${m.detail.replace(/\s*\(.*$/, "")}** (${m.detail.match(/\((.*)\)/)?.[1] || m.detail})` : `el doble-doble de **${m.detail.replace(/\s*\(.*$/, "")}** (${m.detail.match(/\((.*)\)/)?.[1] || m.detail})`).join(", ")}. ` : "";
    const chList = Array.isArray(report._verifiedCareerHighs) ? report._verifiedCareerHighs : [];
    const chProse = chList.length > 0 ? `Adem\xE1s, la noche dej\xF3 un r\xE9cord personal de carrera hist\xF3rico: ${chList.slice(0, 3).map((ch) => `**${ch.playerName}** (${ch.teamAbbr}) estableci\xF3 un nuevo Career High con ${ch.summary}`).join("; ")}. ` : "";
    const verdictSection = `${ddProse}${chProse}En la lectura global de scouting, **${winner.name}** (${winner.recordAfter}) **refuerza su solidez competitiva en media pista** firmando ${wt.offRtg.toFixed(1)} puntos por cada 100 posesiones, mientras que **${loser.name}** (${loser.recordAfter}) deber\xE1 corregir el cierre del rebote y el cuidado del bal\xF3n (${lt.tov} p\xE9rdidas) para su siguiente cita.`;

    const basePayload: any = {
      eventId: report.eventId,
      generatedAt: (new Date()).toISOString(),
      engineMode: "empirical_fallback",
      chronicleVersion,
      groundingUsed: false,
      pressHeadline: sanitizeEditorialSpanishGrammar(pressHeadline),
      pressLead: sanitizeEditorialSpanishGrammar(pressLead),
      gameFlowSection: sanitizeEditorialSpanishGrammar(gameFlowParagraphs.join("\n\n")),
      chalkboardSection: sanitizeEditorialSpanishGrammar(`${paintAndThreeBattle}\n\n${benchAndAbsences}`),
      dynamicSpotlight: dynamicSpotlight ? { title: sanitizeEditorialSpanishGrammar(dynamicSpotlight.title), body: sanitizeEditorialSpanishGrammar(dynamicSpotlight.body) } : null,
      xFactorSection: sanitizeEditorialSpanishGrammar(xFactorSection),
      spanishSection: sanitizeEditorialSpanishGrammar(report.spanishPlayersReport.summaryLine),
      verdictSection: sanitizeEditorialSpanishGrammar(verdictSection),
      sources: [],
    };

    if (chronicleVersion === "v2_tactical") {
      const tacticalProfile = computeGameTacticalProfile(report);
      const wMetrics = report.away.isWinner ? tacticalProfile.away : tacticalProfile.home;
      const lMetrics = report.away.isWinner ? tacticalProfile.home : tacticalProfile.away;
      basePayload.tacticalProfile = tacticalProfile;
      basePayload.tacticalKeys = [
        {
          title: sanitizeEditorialSpanishGrammar(tacticalProfile.decisiveFactorLabel),
          summary: sanitizeEditorialSpanishGrammar(
            `${tacticalProfile.decisiveFactorSummary}, marcando la principal brecha de los Four Factors en el duelo.`
          ),
        },
        {
          title: sanitizeEditorialSpanishGrammar("Perfil de tiro y generación"),
          summary: sanitizeEditorialSpanishGrammar(
            `**${winner.shortName}** asistió el ${wMetrics.astPct.toFixed(1)}% de sus canastas con un ${wMetrics.threePointRatePct.toFixed(1)}% de volumen exterior${wMetrics.ptsPaint !== null && lMetrics.ptsPaint !== null ? ` y un pulso de ${wMetrics.ptsPaint}-${lMetrics.ptsPaint} en la pintura` : ""}.`
          ),
        },
        {
          title: sanitizeEditorialSpanishGrammar(`Control del tramo clave (${report.decisivePeriodLabel})`),
          summary: sanitizeEditorialSpanishGrammar(
            `**${winner.shortName}** protegió mejor el balón (${wMetrics.tovPct.toFixed(1)}% TOV% por ${lMetrics.tovPct.toFixed(1)}% rival) y convirtió las pérdidas rivales en ${wt.ptsOffTov ?? 0} puntos para cerrar el triunfo.`
          ),
        },
      ];
      basePayload.defensiveMatchupsSection = undefined;
      basePayload.postgameQuotes = [];
    }

    return basePayload;
  }
  async function buildGameNarrativePayload(
    eventId,
    forceRefresh = false,
    opts: { preloadedReport?: any; batchMode?: boolean } = {}
  ) {
    const editorialCfg = await loadEditorialConfig(forceRefresh);
    const gameVersion: "v1_classic" | "v2_tactical" =
      editorialCfg.gameChronicleVersion === "v1_classic" ? "v1_classic" : "v2_tactical";
    const cacheSchemaTag = gameVersion === "v2_tactical" ? "game_narrative_v26" : "game_narrative_v21";
    const cacheKey = `${cacheSchemaTag}:${gameVersion}:e${editorialCfg.cacheEpoch}:${eventId}`;
    if (!forceRefresh) {
      const persisted = await readSharedPersistedNarrative(cacheKey);
      if (persisted) {
        if (!(persisted.engineMode === 'empirical_fallback' && getGeminiClient())) {
          return persisted;
        }
      }
    }
    const existing = reportInflight.get(cacheKey);
    if (existing) {
      return existing;
    }
    const startTime = Date.now();
    const isBatchMode = Boolean(opts?.batchMode);
    const promise = (async () => {
      const isServerless =
        Boolean(process.env.VERCEL) ||
        Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME) ||
        process.env.NBA_SNAPSHOT_ONLY === "1";
      const report =
        opts?.preloadedReport && opts.preloadedReport.eventId
          ? opts.preloadedReport
          : await buildGameOfficialReportData(eventId, forceRefresh);
      if (report.seasonLabel === "2026-27") {
        try {
          const fullMem = await deps.getFullLeagueMemory();
          const memPlayersById = new Map((fullMem?.allPlayers || []).map((pl) => [String(pl.id), pl]));
          const verifiedCh = [];
          const allBoxPlayers = [
            ...(report.away.starters || []).map((p) => ({ ...p, teamAbbr: report.away.abbr })),
            ...(report.away.bench || []).map((p) => ({ ...p, teamAbbr: report.away.abbr })),
            ...(report.home.starters || []).map((p) => ({ ...p, teamAbbr: report.home.abbr })),
            ...(report.home.bench || []).map((p) => ({ ...p, teamAbbr: report.home.abbr })),
          ];
          for (const bp of allBoxPlayers) {
            const pid = String(bp.id || "");
            const memPl = memPlayersById.get(pid);
            if (!memPl || !Array.isArray(memPl.games)) continue;
            const chrono = [...memPl.games]
              .filter((x) => !x.seasonLabel || x.seasonLabel === "2026-27")
              .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
            const idx = chrono.findIndex((x) => String(x.eventId) === String(report.eventId) || String(x.date || "").slice(0, 10) === String(report.date || "").slice(0, 10));
            if (idx < 0) continue;
            const base = getPlayerPriorCareerBaseline(pid, chrono, idx);
            if (!base.hasHistoricalSnapshot || base.priorCareerGp < 15) continue;
            const hits = [];
            if ((bp.points || 0) >= 25 && bp.points > base.priorHighs.pts) hits.push(`${bp.points} puntos (anterior tope: ${base.priorHighs.pts})`);
            if ((bp.rebounds || 0) >= 14 && bp.rebounds > base.priorHighs.reb) hits.push(`${bp.rebounds} rebotes (anterior tope: ${base.priorHighs.reb})`);
            if ((bp.assists || 0) >= 10 && bp.assists > base.priorHighs.ast) hits.push(`${bp.assists} asistencias (anterior tope: ${base.priorHighs.ast})`);
            if ((bp.fg3m || 0) >= 6 && bp.fg3m > base.priorHighs.fg3m) hits.push(`${bp.fg3m} triples (anterior tope: ${base.priorHighs.fg3m})`);
            if ((bp.steals || 0) >= 5 && bp.steals > base.priorHighs.stl) hits.push(`${bp.steals} robos (anterior tope: ${base.priorHighs.stl})`);
            if ((bp.blocks || 0) >= 5 && bp.blocks > base.priorHighs.blk) hits.push(`${bp.blocks} tapones (anterior tope: ${base.priorHighs.blk})`);
            if (hits.length > 0) {
              verifiedCh.push({ playerName: bp.name, teamAbbr: bp.teamAbbr, summary: hits.join(" y ") });
            }
          }
          report._verifiedCareerHighs = verifiedCh;
        } catch {
          report._verifiedCareerHighs = [];
        }
      }
      if (!getGeminiClient()) {
        const fallback = buildDeterministicGameNarrative(report, gameVersion);
        fallback.generationTimeMs = Date.now() - startTime;
        fallback.missingApiKey = true;
        return fallback;
      }
      let pressCtx = { byMatchup: new Map(), globalNotes: [] };
      let liveCoaches = new Map();
      try {
        const pressTimeoutMs = 3500;
        const [pressSettled, coachesSettled] = await Promise.allSettled([
          Promise.race([
            fetchLivePressContext(report.date, forceRefresh),
            new Promise((resolve) =>
              setTimeout(() => resolve({ byMatchup: new Map(), globalNotes: [] }), pressTimeoutMs)
            ),
          ]),
          fetchLiveTeamHeadCoaches
            ? Promise.race([
                fetchLiveTeamHeadCoaches([report.away.abbr, report.home.abbr], report.date, forceRefresh),
                new Promise((resolve) => setTimeout(() => resolve(new Map()), 2600)),
              ])
            : Promise.resolve(new Map()),
        ]);
        pressCtx = pressSettled.status === "fulfilled" ? (pressSettled.value as any) : { byMatchup: new Map(), globalNotes: [] };
        liveCoaches = coachesSettled.status === "fulfilled" && coachesSettled.value instanceof Map ? coachesSettled.value : new Map();
      } catch {
        pressCtx = { byMatchup: new Map(), globalNotes: [] };
        liveCoaches = new Map();
      }
      const matchPress = pressCtx.byMatchup.get(`${report.away.abbr}@${report.home.abbr}`);
      let espnRecap: any = null;
      let officialTracking: any = null;
      if (gameVersion === "v2_tactical") {
        const [espnSettled, trackingSettled] = await Promise.allSettled([
          Promise.race([
            fetchEspnFullGameRecap(matchPress?.espnEventId, report.date, report.away.abbr, report.home.abbr, forceRefresh),
            new Promise((resolve) => setTimeout(() => resolve(null), 3600)),
          ]),
          fetchNbaOfficialBlueprintAndMatchups(
            report.eventId,
            report.seasonLabel,
            report.date,
            report.away.abbr,
            report.home.abbr,
            forceRefresh
          ),
        ]);
        espnRecap = espnSettled.status === "fulfilled" ? espnSettled.value : null;
        officialTracking = trackingSettled.status === "fulfilled" ? trackingSettled.value : null;
      }
      const seedSources = [
        { uri: `https://www.nba.com/game/${report.away.abbr.toLowerCase()}-vs-${report.home.abbr.toLowerCase()}-${report.eventId}/box-score`, title: `NBA.com Acta Oficial \u2014 ${report.away.abbr} vs ${report.home.abbr}` },
        { uri: `https://www.nba.com/game/${report.away.abbr.toLowerCase()}-vs-${report.home.abbr.toLowerCase()}-${report.eventId}/play-by-play`, title: `NBA.com Play-by-Play \u2014 ${report.away.abbr} vs ${report.home.abbr}` },
        ...(officialTracking?.blueprintUrl ? [{ uri: officialTracking.blueprintUrl, title: `NBA.com Blueprint \u2014 ${report.away.abbr} vs ${report.home.abbr}` }] : []),
        ...(espnRecap?.url ? [{ uri: espnRecap.url, title: espnRecap.title }] : []),
        ...matchPress?.sources || [],
      ];
      const formatPlayerDossier = (p) => `#${p.jersey} ${p.name} (pos: ${p.position || "s/d"}, ${p.isStarter ? "Titular" : "Suplente"}): ${p.points} PTS, ${p.rebounds} REB (${p.oreb} OR), ${p.assists} AST, ${p.steals} ROB, ${p.blocks} TAP, ${p.turnovers} PER, ${p.fgm}/${p.fga} TC, ${p.fg3m}/${p.fg3a} T3, ${p.ftm}/${p.fta} TL, ${p.minutesFormatted} MIN, +/- ${p.plusMinus >= 0 ? `+${p.plusMinus}` : p.plusMinus}, GmSc ${p.gameScore.toFixed(1)}${p.tripleDouble ? " [TRIPLE-DOBLE]" : p.doubleDouble ? " [DOBLE-DOBLE]" : ""}`;
      const isMeaningfulBenchPlayer = (p) =>
        Boolean(p.isStarter) ||
        Boolean(p.isSpanish) ||
        (Number(p.minutes || 0) >= 3) ||
        (Number(p.points || 0) > 0) ||
        (Number(p.rebounds || 0) + Number(p.assists || 0) + Number(p.steals || 0) + Number(p.blocks || 0) > 0);
      const awayDossierPlayers = [...report.away.starters, ...report.away.bench.filter(isMeaningfulBenchPlayer)];
      const homeDossierPlayers = [...report.home.starters, ...report.home.bench.filter(isMeaningfulBenchPlayer)];
      const verifiedGamePlayers = [...report.away.starters.map((p) => p.name), ...report.away.bench.map((p) => p.name), ...report.away.absencesAndDnp.map((p) => p.name), ...report.home.starters.map((p) => p.name), ...report.home.bench.map((p) => p.name), ...report.home.absencesAndDnp.map((p) => p.name)];
      const isRelevantTechnicalDnp = (a) => (a.statusType === "coach_decision" || a.statusType === "gleague") && ((a.minAvg ?? 0) >= 12 || (a.ptsAvg ?? 0) >= 5 || a.isSpanish);
      const formatRelevantDnp = (a) => `#${a.jersey} ${a.name} [${a.statusLabel || "Decisión técnica"}${a.minAvg !== undefined ? ` · media ${a.ptsAvg?.toFixed(1) ?? "0.0"} PTS y ${a.minAvg.toFixed(1)} MIN` : ""}]`;
      const awayRelevantTechDnp = report.away.absencesAndDnp.filter(isRelevantTechnicalDnp);
      const homeRelevantTechDnp = report.home.absencesAndDnp.filter(isRelevantTechnicalDnp);
      const heroicDossierLine = Array.isArray(report.heroicClinchers) && report.heroicClinchers.length > 0
        ? `CANASTA DECISIVA VERIFICADA (BUZZER BEATER / GAME WINNER): ${report.heroicClinchers.map((hc) => `#${hc.jersey} ${hc.playerName} (${hc.teamAbbr}) anotó un ${hc.tagLabel} mediante ${hc.actionEs} ${hc.shotType === "buzzer_beater" ? `sobre la bocina del ${hc.periodLabel} (0.0s)` : `faltando ${hc.clock} del ${hc.periodLabel}`} para sellar la victoria (${report.away.score}-${report.home.score}).`).join(" | ")}`
        : "";
      const careerHighDossierLine = Array.isArray(report._verifiedCareerHighs) && report._verifiedCareerHighs.length > 0
        ? `RÉCORD PERSONAL DE CARRERA VERIFICADO (CAREER HIGH): ${report._verifiedCareerHighs.map((ch) => `${ch.playerName} (${ch.teamAbbr}) fijó nuevo Career High con ${ch.summary}`).join(" | ")}`
        : "";
      const verifiedGameCoaches = Array.from(liveCoaches.values());
      const coachEntries = [
        liveCoaches.get(report.away.abbr) ? `${report.away.name} (${report.away.abbr}): ${liveCoaches.get(report.away.abbr)}` : "",
        liveCoaches.get(report.home.abbr) ? `${report.home.name} (${report.home.abbr}): ${liveCoaches.get(report.home.abbr)}` : "",
      ].filter(Boolean);
      const verifiedCoachesDossierLine = coachEntries.length > 0
        ? `ENTRENADORES PRINCIPALES VERIFICADOS (ESPN EN VIVO): ${coachEntries.join(" | ")}`
        : "";
      const defendingChampionGameLine = buildDefendingChampionDossierLine(report.seasonLabel, report.date);
      const gameChampionCtx = {
        seasonLabel: report.seasonLabel,
        dateIso: report.date,
        teamAbbrsInMatch: [report.away.abbr, report.home.abbr],
      };
      const dossierBody = [`AVISO CR\xCDTICO DE MUNDO CERRADO: Fecha real del encuentro ${report.date} (Temporada ${report.seasonLabel}). Tu memoria interna de entrenamiento est\xE1 desactualizada varios a\xF1os respecto a entrenadores actuales, traspasos, contratos y palmar\xE9s. NO des NING\xDAN dato por supuesto fuera de los hechos expl\xEDcitos de este dossier.`, `PARTIDO OFICIAL NBA (${report.date} \xB7 Temporada ${report.seasonLabel}):`, `T\xCDTULO: ${report.pasoBTitle}`, defendingChampionGameLine, verifiedCoachesDossierLine, `PARCIALES POR CUARTOS: ${report.periods.length > 0 ? report.periods.map((p) => `${p.label} (${report.away.abbr} ${p.awayScore} - ${p.homeScore} ${report.home.abbr})`).join(" | ") : "Sin desglose parcial"} \xB7 Tramo decisivo: ${report.decisivePeriodLabel}`, `FLUJO DE MARCADOR: Cambios de l\xEDder=${report.leadChanges ?? "No consta"}, Empates=${report.timesTied ?? "No consta"}, M\xE1xima ventaja ${report.away.abbr}=+${report.away.totals.biggestLead ?? 0} (mejor parcial ${report.away.totals.biggestRun ?? 0}-0), M\xE1xima ventaja ${report.home.abbr}=+${report.home.totals.biggestLead ?? 0} (mejor parcial ${report.home.totals.biggestRun ?? 0}-0).`, `RITMO DEL ENCUENTRO (PACE VS MEDIA NBA): ${report.away.totals.pace.toFixed(1)} posesiones/48m (${report.paceDiffVsLeague >= 0 ? `+${report.paceDiffVsLeague.toFixed(1)}` : report.paceDiffVsLeague.toFixed(1)} frente al promedio oficial NBA ${report.seasonLabel} de ${report.leagueAvgPace.toFixed(1)} posesiones).`, heroicDossierLine, careerHighDossierLine, matchPress && matchPress.notes.length > 0 ? `TELETIPO DE PRENSA DE ESTE PARTIDO (${report.date}): ${matchPress.notes.join(" | ")}` : "", report.pbpHighlights?.formattedDossierBlock ? `HITOS PLAY-BY-PLAY (DATOS INDEXADOS EN VIVO EN PISTA):\n${report.pbpHighlights.formattedDossierBlock}` : "", ``, `ESTAD\xCDSTICAS COLECTIVAS:`, `- [VISITANTE — ${report.away.name} (${report.away.abbr}, r\xE9cord ${report.away.recordAfter}${report.away.isBackToBack ? ", en back-to-back" : ""})]: ${report.away.score} PTS | ${report.away.totals.fgm}/${report.away.totals.fga} TC (${report.away.totals.fgPct}%) | ${report.away.totals.fg3m}/${report.away.totals.fg3a} T3 (${report.away.totals.fg3Pct}%) | ${report.away.totals.ftm}/${report.away.totals.fta} TL | ${report.away.totals.reb} REB (${report.away.totals.oreb} OR) | ${report.away.totals.ast} AST | ${report.away.totals.stl} ROB | ${report.away.totals.blk} TAP | ${report.away.totals.tov} PER | OffRtg ${report.away.totals.offRtg} | eFG% ${report.away.totals.efgPct}% | Pintura: ${report.away.totals.ptsPaint ?? "s/d"} | Contraataque: ${report.away.totals.ptsFastBreak ?? "s/d"} | Tras p\xE9rdida: ${report.away.totals.ptsOffTov ?? "s/d"} | 2\xAA jugada: ${report.away.totals.ptsSecondChance ?? "s/d"} | Banquillo: ${report.away.totals.benchPoints} PTS.`, `- [LOCAL — ${report.home.name} (${report.home.abbr}, r\xE9cord ${report.home.recordAfter}${report.home.isBackToBack ? ", en back-to-back" : ""})]: ${report.home.score} PTS | ${report.home.totals.fgm}/${report.home.totals.fga} TC (${report.home.totals.fgPct}%) | ${report.home.totals.fg3m}/${report.home.totals.fg3a} T3 (${report.home.totals.fg3Pct}%) | ${report.home.totals.ftm}/${report.home.totals.fta} TL | ${report.home.totals.reb} REB (${report.home.totals.oreb} OR) | ${report.home.totals.ast} AST | ${report.home.totals.stl} ROB | ${report.home.totals.blk} TAP | ${report.home.totals.tov} PER | OffRtg ${report.home.totals.offRtg} | eFG% ${report.home.totals.efgPct}% | Pintura: ${report.home.totals.ptsPaint ?? "s/d"} | Contraataque: ${report.home.totals.ptsFastBreak ?? "s/d"} | Tras p\xE9rdida: ${report.home.totals.ptsOffTov ?? "s/d"} | 2\xAA jugada: ${report.home.totals.ptsSecondChance ?? "s/d"} | Banquillo: ${report.home.totals.benchPoints} PTS.`, ``, `[VISITANTE — PLANTILLA ${report.away.name} (${report.away.abbr}) EN PISTA]:`, ...awayDossierPlayers.map(formatPlayerDossier), `EXPULSADOS POR 6 FALTAS ${report.away.abbr}: ${report.away.absencesAndDnp.filter((a) => a.statusType === "foul_out").length > 0 ? report.away.absencesAndDnp.filter((a) => a.statusType === "foul_out").map((a) => `#${a.jersey} ${a.name} (${a.minutesPlayed ?? "?"}') — expulsado por seis faltas${a.foulOutPeriod && a.foulOutClock ? ` en el ${a.foulOutPeriod} faltando ${a.foulOutClock}` : ""}`).join("; ") : "Ninguno"}`, `BAJAS M\xC9DICAS / LESIONADOS E INCIDENCIAS EN PISTA ${report.away.abbr}: ${report.away.absencesAndDnp.filter((a) => a.statusType !== "coach_decision" && a.statusType !== "gleague" && a.statusType !== "foul_out").length > 0 ? report.away.absencesAndDnp.filter((a) => a.statusType !== "coach_decision" && a.statusType !== "gleague" && a.statusType !== "foul_out").map((a) => `#${a.jersey} ${a.name} [${a.statusLabel || "Lesionado"} \u2014 ${a.note}]`).join("; ") : "Ninguna baja m\xE9dica ni incidencia registrada"}`, awayRelevantTechDnp.length > 0 ? `ROTACI\xD3N HABITUAL SIN MINUTOS POR DECISI\xD3N T\xC9CNICA ${report.away.abbr}: ${awayRelevantTechDnp.map(formatRelevantDnp).join("; ")}` : "", ``, `[LOCAL — PLANTILLA ${report.home.name} (${report.home.abbr}) EN PISTA]:`, ...homeDossierPlayers.map(formatPlayerDossier), `EXPULSADOS POR 6 FALTAS ${report.home.abbr}: ${report.home.absencesAndDnp.filter((a) => a.statusType === "foul_out").length > 0 ? report.home.absencesAndDnp.filter((a) => a.statusType === "foul_out").map((a) => `#${a.jersey} ${a.name} (${a.minutesPlayed ?? "?"}') — expulsado por seis faltas${a.foulOutPeriod && a.foulOutClock ? ` en el ${a.foulOutPeriod} faltando ${a.foulOutClock}` : ""}`).join("; ") : "Ninguno"}`, `BAJAS M\xC9DICAS / LESIONADOS E INCIDENCIAS EN PISTA ${report.home.abbr}: ${report.home.absencesAndDnp.filter((a) => a.statusType !== "coach_decision" && a.statusType !== "gleague" && a.statusType !== "foul_out").length > 0 ? report.home.absencesAndDnp.filter((a) => a.statusType !== "coach_decision" && a.statusType !== "gleague" && a.statusType !== "foul_out").map((a) => `#${a.jersey} ${a.name} [${a.statusLabel || "Lesionado"} \u2014 ${a.note}]`).join("; ") : "Ninguna baja m\xE9dica ni incidencia registrada"}`, homeRelevantTechDnp.length > 0 ? `ROTACI\xD3N HABITUAL SIN MINUTOS POR DECISI\xD3N T\xC9CNICA ${report.home.abbr}: ${homeRelevantTechDnp.map(formatRelevantDnp).join("; ")}` : "", ``, `DETECTOR OFICIAL DE JUGADORES ESPA\xD1OLES: ${report.spanishPlayersReport.summaryLine}`, `DOBLES-DOBLES Y TRIPLES-DOBLES VERIFICADOS: ${report.milestonesList.length > 0 ? report.milestonesList.map((m) => `${m.type}: ${m.detail}`).join(" | ") : "Ninguno en este encuentro"}`, `PODIO CALCULADO: ${report.away.abbr} (${report.away.podium.map((p) => `${"\u2B50".repeat(p.stars)} #${p.jersey} ${p.name}`).join(" | ")}) // ${report.home.abbr} (${report.home.podium.map((p) => `${"\u2B50".repeat(p.stars)} #${p.jersey} ${p.name}`).join(" | ")})`].filter(Boolean).join("\n");
      const dossier = `<dossier_partido_nba>\n${dossierBody}\n</dossier_partido_nba>`;
      const playtypesDna = buildTeamPlaytypesAndZonesDossierBlock(
        report.away.abbr,
        report.away.name,
        report.home.abbr,
        report.home.name
      );
      const v1Dossier = [dossier, playtypesDna.dossierBlock].filter(Boolean).join("\n\n");
      const gameEditorialBlock = buildEditorialDirectivesPromptBlock(editorialCfg, "game");

      // =========================================================================
      // BRANCH A: v1_classic — 100% INTACT ORIGINAL 8-SECTION CLOSED-WORLD ENGINE
      // =========================================================================
      if (gameVersion === "v1_classic") {
        const systemInstruction = [
          "Eres un periodista sénior de prensa deportiva española y scout táctico profesional de la NBA (estilo The Athletic, Gigantes del Basket y NBAManiacs) para RadarNBA.",
          "Tu misión es redactar la crónica de scouting definitiva de este encuentro basándote EXCLUSIVAMENTE en los datos verificados dentro de <dossier_partido_nba> (estadísticas oficiales, pabellón, flujo de marcador, Play-by-Play de NBA.com, teletipo del choque, detector de españoles y podio calculado) y, si está presente, <adn_playtypes_y_zonas_temporada> (Playtypes Synergy y zonas de tiro de temporada).",
          "1. REGLAS INQUEBRANTABLES DE RIGOR Y MUNDO CERRADO",
          '- Fidelidad empírica absoluta y jerarquía de fuentes: Usa EXCLUSIVAMENTE las cifras exactas, el pabellón oficial indicado en TÍTULO, los dorsales (#) y los hechos explícitos de <dossier_partido_nba>. Si cualquier dato de TELETIPO DE PRENSA discrepa con el acta numérica o con HITOS PLAY-BY-PLAY, manda SIEMPRE el acta oficial. Jamás inventes puntos, rebotes, parciales, jugadas concretas segundo a segundo (ej. "triple desde la esquina a falta de 2 segundos") ni dorsales que no figuren en PLANTILLA [ABBR] EN PISTA.',
          '- Cortafuegos contra memoria preentrenada y datos externos: Tu memoria interna está desactualizada respecto a la temporada actual. (a) Entrenadores: puedes mencionar por su nombre propio a los entrenadores principales SIEMPRE que figuren explícitamente verificados en ENTRENADORES PRINCIPALES VERIFICADOS o en TELETIPO DE PRENSA de este partido; jamás cites entrenadores, asistentes o directivos tirando de memoria interna sin verificar (si no consta verificado en el dossier, usa "el cuerpo técnico de [Equipo]", "la dirección técnica de [Equipo]" o "la pizarra de [Equipo]"). Tienes prohibido inventar o suponer: (b) antigüedad, edad, rondas de Draft, condición de rookie, contratos, exequipos o traspasos de jugadores; (c) premios pasados, anillos o series de temporadas anteriores fuera de `VIGENTE CAMPEÓN OFICIAL DE LA NBA`: puedes llamar "vigentes campeones", "vigente campeón", "actuales campeones" o "campeones defensores" ÚNICAMENTE al equipo verificado en `VIGENTE CAMPEÓN OFICIAL DE LA NBA` del dossier, y JAMÁS a otro equipo ni al ganador de la Copa NBA / Emirates NBA Cup en partidos de liga regular; (d) puestos exactos en la tabla clasificatoria (ej. "3º del Este") o próximos rivales del calendario; (e) diagnósticos médicos o plazos de recuperación más allá de lo escrito literalmente en BAJAS MÉDICAS / LESIONADOS E INCIDENCIAS EN PISTA o en el teletipo sobre lo ocurrido hoy en cancha; (f) posiciones erróneas de jugadores: respeta SIEMPRE la posición oficial entre paréntesis en PLANTILLA EN PISTA (ej. `F` = alero/ala-pívot, `G` = base/escolta, `C` = pívot; JAMÁS llames "pívot" a un `F`/`G`/`G-F` ni "base"/"escolta" a un `C`/`F-C`).',
          '- Pulcritud estricta en bajas, expulsiones por faltas y rotación: Distingue escrupulosamente entre bajas médicas/incidencias (BAJAS MÉDICAS / LESIONADOS E INCIDENCIAS EN PISTA), expulsados por 6 faltas (EXPULSADOS POR 6 FALTAS) y rotación habitual sin minutos (ROTACIÓN HABITUAL SIN MINUTOS POR DECISIÓN TÉCNICA). Jamás llames "lesionado" a un expulsado por faltas ni a un descarte por decisión técnica. PROHIBIDO mencionar bajas o percances en pista de forma anónima ("sin sus dos máximos anotadores", "baja de última hora", "sus dos aleros titulares lesionados") sin escribir el NOMBRE Y APELLIDO verificados de cada jugador; si no consta el nombre verificado, omite esa mención. Si no existe bloque de rotación habitual sin minutos, ignora a los descartes de fondo de banquillo o G-League. En expulsiones por 6 faltas: si EXPULSADOS POR 6 FALTAS incluye cuarto y reloj exactos (ej. "en el OT2 faltando 0:16"), cópialos LITERALMENTE con formato "**#24 Nombre** (42\') fue expulsado por seis faltas en el OT2 faltando 0:16"; si NO incluye cuarto/reloj, cita solo los minutos jugados sin restar 48 menos minutos ni inventar relojes.',
          '- Coherencia aritmética estricta en parciales y en dobles-dobles/triples-dobles: JAMÁS pegues entre paréntesis el marcador al cierre de un cuarto inmediatamente después de citar una desventaja o ventaja máxima cuya resta NO coincida exactamente con ese marcador (ej. PROHIBIDO escribir "llegó a perder por 11 puntos en el primer cuarto (18-27)" porque 27−18=9, o "una desventaja inicial de diez puntos en el primer cuarto (33-30)" porque 33−30=3 y además confunde quién iba delante). Si mencionas ambos datos, sepáralos con claridad ("llegó a verse 11 puntos abajo en el primer cuarto antes de cerrarlo 18-27"; "tras levantar una desventaja de 10 puntos en el arranque, cerró el primer cuarto a solo tres, 30-33") y asegúrate siempre de que el orden del marcador coincida con el sujeto de la frase o lleve siglas. Asimismo, un **doble-doble** exige AL MENOS 2 categorías estadísticas con ≥ 10 (puntos, rebotes, asistencias, robos o tapones) y un **triple-doble** exige AL MENOS 3 categorías con ≥ 10: JAMÁS llames doble-doble a una línea como "28 puntos y 9 rebotes".',
          "2. EXPLOTACIÓN PROFUNDA DEL PLAY-BY-PLAY (PBP), BUZZER BEATERS Y CAREER HIGHS",
          "- Anatomía completa del partido (GUION_Y_QUIEBRE): No te limites al marcador por cuartos. Utiliza FLUJO DE MARCADOR y HITOS PLAY-BY-PLAY para reconstruir cómo mutó el choque: alternancias en el liderato, máximas ventajas, parciales decisivos que forzaron tiempos muertos técnicos, rachas anotadoras y problemas tempranos de faltas que alteraron las rotaciones.",
          "- Gestión del clutch: Si HITOS PLAY-BY-PLAY incluye el bloque clutch (últimos 5 minutos con margen ≤5 pts), es OBLIGATORIO narrar con precisión táctica quién asumió los tiros decisivos, la secuencia de cierre y qué pérdidas o rebotes inclinaron el desenlace en GUION_Y_QUIEBRE o FOCO_ESPECIAL, sin inventar emparejamientos defensivos no recogidos en el acta.",
          "- Canasta ganadora (BB / GW): Menciona Buzzer Beaters o Game Winners (jugador, dorsal #, acción de tiro y reloj exacto) en TITULAR_PRENSA, ENTRADILLA y GUION_Y_QUIEBRE/FOCO_ESPECIAL ÚNICAMENTE si <dossier_partido_nba> incluye CANASTA DECISIVA VERIFICADA (BUZZER BEATER / GAME WINNER). Si no existe ese bloque, NO hables de buzzer beaters ni de game winners.",
          "- Career Highs verificados: Menciona un récord personal de carrera (Career High) en ENTRADILLA y VEREDICTO_E_HITOS (o FOCO_ESPECIAL) ÚNICAMENTE si <dossier_partido_nba> incluye RÉCORD PERSONAL DE CARRERA VERIFICADO (CAREER HIGH). Si no figura ese bloque, PROHIBIDO afirmar que algún jugador batió su máximo de carrera.",
          '- Cero hitos históricos vagos ni frases vacías: Cada vez que menciones un récord, marca de franquicia o comparación histórica con una leyenda (ej. igualar o superar a un jugador histórico), es OBLIGATORIO explicitar con total claridad EN QUÉ estadística, umbral exacto, número acumulado y ámbito exacto (distinguiendo fielmente "en su carrera" vs "en la temporada" según la fuente) se produce el hito (ej. "sumó su X.º partido de temporada regular en su carrera con al menos [umbral exacto], igualando a [Leyenda] en el Y.º puesto histórico"). TERMINANTEMENTE PROHIBIDO escribir frases genéricas o sin contexto como "igualando a X en hitos históricos", "alcanzando registros de la franquicia" o "emulando a X" sin concretar el registro exacto; si la fuente verificada no detalla el dato exacto, omite la comparación histórica.',
          "3. ESTILO PERIODÍSTICO SOBRIO, TONO ANALÍTICO Y JERARQUÍA EN NEGRITA (**...**)",
          '- Redacción analítica, fría y sin hipérboles gratuitas: Escribe en español de España sobrio, sereno y preciso, con léxico táctico auténtico (espaciado, pintura, bloqueo directo, ajuste tras descanso, transición defensiva, segunda unidad, rebote ofensivo, clutch). PROHIBIDO abusar de calificativos exagerados como "memorable", "épico", "histórico", "imperial", "monumental", "colosal", "antológico", "apoteósico", "descomunal", "titánico", "mágico" o "heroico" en partidos ordinarios de temporada regular; reserva "histórico" SOLO para récords verificados y cuantificados y "épico"/"memorable" SOLO para Buzzer Beaters, dobles prórrogas, remontadas ≥20 pts o actuaciones ≥45 pts. El dato sirve al relato: selecciona las 2 o 3 cifras más reveladoras por argumento e intégralas con fluidez. Prohibido usar "En conclusión", "Cabe destacar", "Sin lugar a dudas", "Sin duda", "dar un golpe sobre la mesa", "arma de destrucción masiva", listas con viñetas, tablas Markdown o metatexto. Distribuye los datos armónicamente para NO repetir la misma cifra o secuencia exacta en dos secciones distintas.',
          '- Gramática, reloj de partido, unidades de cancha NBA y anglicismos técnicos: Jamás dupliques el artículo delante de franquicias que empiezan por "Los" (escribe siempre **Los Angeles Lakers** o los **Lakers**, nunca "los Los Angeles Lakers"). Nunca traduzcas literalmente anglicismos técnicos: escribe siempre "back-to-back" (jamás "espalda con espalda" ni variantes), "clutch", "pick and roll", "box score" o "play-in". CONVERSIÓN DE UNIDADES NBA (PIES A METROS): una pista NBA mide 28.65 metros (94 pies) de largo y la línea de triple está a 7.24 m (23.75 pies); JAMÁS traduzcas "feet / ft / -foot" literalmente como "metros" sin convertir (1 pie = 0.305 m): un "75-foot pass" equivale a unos 23 metros ("un pase de 23 metros" o "de cancha a cancha", jamás "75 metros") y un "27-foot three" equivale a 8.2 metros (jamás "27 metros"). Usa referencias de reloj naturales en español: reserva "a falta de X:XX" solo para los minutos finales de un cuarto o del partido (jamás "a falta de 11:29 del 1Q") y evita calcos robóticos como "otorgó un liderazgo definitivo" tras una canasta del primer minuto.',
          '- Jerarquía estricta de negritas (**...**) y prohibición de dorsales sueltos: En todos los párrafos del cuerpo (ENTRADILLA, GUION_Y_QUIEBRE, PIZARRA_Y_ROTACION, cuerpo de FOCO_ESPECIAL, FACTOR_X_Y_LIDERES, ESPANOLES —excepto si es una sola frase confirmando ausencia de españoles— y VEREDICTO_E_HITOS), utiliza negrita Markdown (**texto**) EXCLUSIVAMENTE para: (a) nombres de jugadores con su dorsal cuando lo cites (ej. **#15 Nikola Jokić**), (b) nombres o apodos oficiales de equipos/franquicias (ej. **Boston Celtics**, **Knicks**), y (c) UNA sola idea táctica clave por párrafo (frase breve de 4 a 10 palabras que sintetice la clave causal, ej. **colapsando la pintura tras cada bloqueo directo**). PROHIBIDO dejar un dorsal suelto sin su nombre completo (NUNCA escribas "#3", "#22", "el #3" o "los titulares #3 y #22" sin poner el nombre de cada jugador). PROHIBIDO poner negritas en cifras o estadísticas sueltas (como "49 puntos", "12 rebotes" o "58.4%"), marcadores, TITULAR_PRENSA ni antes de || en FOCO_ESPECIAL.',
          '- Cero frases negativas de descargo: NUNCA escribas frases aclarando qué datos no constan o no han sido verificados (ej. "Ninguna otra información sobre... ha sido verificada", "No consta información verificada sobre..."). Redacta únicamente hechos confirmados.',
          "4. ESTRUCTURA EXACTA DE SALIDA (8 ETIQUETAS EN MAYÚSCULAS)",
          "===TITULAR_PRENSA===",
          "(Titular periodístico sobrio, analítico y directo de 1 línea sobre el ángulo táctico o protagonista del partido, sin hipérboles ni # ni **).",
          "===ENTRADILLA===",
          "(2 líneas sintetizando la tesis táctica del encuentro y el protagonista principal, aplicando la regla de negritas).",
          "===GUION_Y_QUIEBRE===",
          "(3 o 4 párrafos fluidos separados por una línea en blanco con progresión cronológica clara: [1] arranque del partido en Q1-Q2, tono competitivo inicial y comparación del ritmo (RITMO DEL ENCUENTRO) frente a la media NBA; [2] paso por vestuarios, cambios de líder, parciales de FLUJO DE MARCADOR y el hito de HITOS PLAY-BY-PLAY que rompió el equilibrio o forzó tiempos muertos; [3] desarrollo del último cuarto (y prórroga si la hubo), problemas de faltas relevantes y resolución táctica del tramo decisivo; [4, cuando el duelo tuvo clutch apretado, prórroga o respuesta final] detalle de las posesiones finales de cierre y cómo se selló el marcador).",
          "===PIZARRA_Y_ROTACION===",
          "(1 o 2 párrafos de scouting colectivo profundo según la riqueza del encuentro —sin paja si fue un choque unilateral—: cruza la eficiencia ofensiva (OffRtg y eFG%) y el origen real de la anotación de hoy (puntos en la pintura frente al volumen y acierto en el triple, castigo tras pérdida, contraataque y segundas oportunidades) con las tendencias de temporada de <adn_playtypes_y_zonas_temporada> (Playtypes ofensivos/defensivos Synergy y zonas de tiro —aclarando siempre qué dato es tendencia de temporada y qué ocurrió hoy en el acta—), integrando el desgaste por back-to-back si aplica, el diferencial de las segundas unidades y el impacto real de las bajas médicas, descartes técnicos o expulsiones con su cuarto/reloj, seleccionando siempre las cifras clave con prosa limpia).",
          "===FOCO_ESPECIAL===",
          '(Si el partido tuvo un ángulo singular —prórroga, remontada de gran calibre, exhibición histórica, Career High destacado, cortocircuito en el clutch, clínica defensiva o incidencia física en pista recogida en el teletipo—, escribe en una línea el título corto sin ** seguido de || y 1 párrafo analítico con la regla de negritas: ej. "Supervivencia en la prórroga || Texto...". Si fue un guion convencional sin ángulo extra, escribe únicamente: NINGUNO).',
          "===FACTOR_X_Y_LIDERES===",
          "(1 o 2 párrafos apoyados en PODIO CALCULADO (GmSc) y las estadísticas individuales: contrasta el duelo entre los referentes de ambos equipos y destaca quién emergió como Factor X inesperado desde el quinteto o el banquillo para inclinar la balanza, citando siempre dorsales # y 2-3 cifras clave por protagonista sin repetir lo ya contado en el guion).",
          "===ESPANOLES===",
          "(Si DETECTOR OFICIAL DE JUGADORES ESPAÑOLES confirma participación o presencia en convocatoria: 1 párrafo analizando sus minutos, serie de tiro, impacto en pista o situación exacta; si NO los hay: UNA SOLA FRASE breve, limpia y directa confirmándolo).",
          "===VEREDICTO_E_HITOS===",
          "(1 o 2 párrafos integrando con naturalidad los registros de DOBLES-DOBLES Y TRIPLES-DOBLES VERIFICADOS y Career Highs verificados —si constan— y cerrando con el veredicto estrictamente táctico del scout sobre qué certezas o señales de alarma deja este partido para ambos equipos).",
          "CHECKLIST FINAL INTERNO (verificación mental antes de emitir; PROHIBIDO imprimir este checklist ni ningún texto adicional tras VEREDICTO_E_HITOS): ¿Cero nombres de entrenadores/directivos no verificados en el dossier o teletipo, cero datos biográficos/clasificación, cero Career Highs o Buzzer Beaters sin bloque verificado y cero \"Los Los Angeles\" o \"espalda con espalda\"? ¿Cero cifras sueltas en negrita y cero repetición de los mismos datos entre secciones? ¿Dorsales # incluidos junto a los nombres de jugadores en negrita?",
          gameEditorialBlock,
        ].filter(Boolean).join("\n");
        try {
          const cascadeBudgetMs = isServerless ? 48000 : 65000;
          const geminiCall = generateWithGeminiCascade({
            systemInstruction,
            contents: v1Dossier,
            seedSources,
            isServerless,
            budgetMs: cascadeBudgetMs,
            enableGoogleSearch: false,
            temperature: 0.5,
          });
          const cascadeTimer = new Promise((_, reject) =>
            setTimeout(() => reject(new Error(`Timeout ${cascadeBudgetMs}ms en cascada IA`)), cascadeBudgetMs + 500)
          );
          const { text: rawText, sources, model: modelUsed } = (await Promise.race([geminiCall, cascadeTimer])) as any;
          const verifiedFoulOuts = [...report.away.absencesAndDnp, ...report.home.absencesAndDnp].filter((a) => a.statusType === "foul_out");
          const verifiedPressText = Array.isArray(matchPress?.notes) ? matchPress.notes.join(" ") : "";
          const safeRawText = reconcileVerifiedFoulOutTimings(sanitizeUnverifiedCoachClaims(rawText, verifiedGamePlayers, verifiedGameCoaches, verifiedPressText), verifiedFoulOuts)
            .replace(/\n+(?:CHECKLIST FINAL[^\n]*[\s\S]*)$/i, "")
            .trim();
          const { entries: rosterEntries, teamAliases } = buildGameRosterJerseyEntries(report);
          const cleanField = (txt: string) =>
            resolveBareJerseysInNarrative(
              sanitizeEditorialSpanishGrammar(stripUnverifiedMetaDisclaimers(txt), gameChampionCtx),
              rosterEntries,
              teamAliases
            );
          const parsed = parseDelimitedSections(safeRawText, ["TITULAR_PRENSA", "ENTRADILLA", "GUION_Y_QUIEBRE", "PIZARRA_Y_ROTACION", "FOCO_ESPECIAL", "FACTOR_X_Y_LIDERES", "ESPANOLES", "VEREDICTO_E_HITOS"]);
          const fallback = buildDeterministicGameNarrative(report, "v1_classic");
          const rawSpotlight = parseSpotlight(parsed.FOCO_ESPECIAL, fallback.dynamicSpotlight);
          const payload = {
            eventId: report.eventId,
            date: report.date,
            generatedAt: (new Date()).toISOString(),
            engineMode: "gemini_search",
            chronicleVersion: "v1_classic" as const,
            groundingUsed: false,
            modelUsed,
            generationTimeMs: Date.now() - startTime,
            pressHeadline: parsed.TITULAR_PRENSA && parsed.TITULAR_PRENSA.length > 12 ? cleanField(stripInlineWrapper(parsed.TITULAR_PRENSA)) : fallback.pressHeadline,
            pressLead: parsed.ENTRADILLA && parsed.ENTRADILLA.length > 25 ? cleanField(parsed.ENTRADILLA) : fallback.pressLead,
            gameFlowSection: parsed.GUION_Y_QUIEBRE && parsed.GUION_Y_QUIEBRE.length > 60 ? normalizeEditorialParagraphBreaks(cleanField(parsed.GUION_Y_QUIEBRE)) : fallback.gameFlowSection,
            chalkboardSection: parsed.PIZARRA_Y_ROTACION && parsed.PIZARRA_Y_ROTACION.length > 60 ? normalizeEditorialParagraphBreaks(cleanField(parsed.PIZARRA_Y_ROTACION)) : fallback.chalkboardSection,
            dynamicSpotlight: rawSpotlight ? { title: cleanField(rawSpotlight.title), body: cleanField(rawSpotlight.body) } : null,
            xFactorSection: parsed.FACTOR_X_Y_LIDERES && parsed.FACTOR_X_Y_LIDERES.length > 50 ? normalizeEditorialParagraphBreaks(cleanField(parsed.FACTOR_X_Y_LIDERES)) : fallback.xFactorSection,
            spanishSection: parsed.ESPANOLES && parsed.ESPANOLES.length > 12 ? cleanField(parsed.ESPANOLES) : fallback.spanishSection,
            verdictSection: parsed.VEREDICTO_E_HITOS && parsed.VEREDICTO_E_HITOS.length > 45 ? normalizeEditorialParagraphBreaks(cleanField(parsed.VEREDICTO_E_HITOS)) : fallback.verdictSection,
            sources,
          };
          const persistTtlMs = report.seasonLabel === "2026-27" ? 7 * 24 * 60 * 60 * 1e3 : 30 * 24 * 60 * 60 * 1e3;
          await writeSharedPersistedNarrative(cacheKey, payload, persistTtlMs);
          return payload;
        } catch (err) {
          const rawErrStr = String(err instanceof Error ? err.message : err || "timeout/offline");
          const cleanReason = rawErrStr.replace(/[\{\}\"\:]/g, " ").replace(/\s+/g, " ").slice(0, 160);
          const isQuota = isQuotaExhaustedError(err) || cleanReason.includes("cuota_agotada_429");
          const isOverload = isTransientOverloadError(err) || cleanReason.includes("alta_demanda_503");
          console.info(
            `[RadarNBA] Motor determinista v1 activo para ${eventId} (${
              isQuota ? "cuota_429" : isOverload ? "alta_demanda_503" : "respaldo"
            }: ${cleanReason})`
          );
          const fallback = buildDeterministicGameNarrative(report, "v1_classic");
          fallback.generationTimeMs = Date.now() - startTime;
          fallback.missingApiKey = false;
          fallback.quotaExhausted = isQuota;
          fallback.overload503 = isOverload;
          fallback.fallbackReason = isQuota
            ? `quota_exhausted_429 (${cleanReason})`
            : isOverload
            ? `overload_503 (${cleanReason})`
            : cleanReason;
          reportMemoryCache.set(cacheKey, {
            expiresAt: Date.now() + (isQuota ? 5 * 60 * 1e3 : isOverload ? 30 * 1e3 : 2 * 60 * 1e3),
            data: fallback,
          });
          return fallback;
        }
      }

      // =========================================================================
      // BRANCH B: v2_tactical — HYBRID TACTICAL ENGINE (ONLY FOR INDIVIDUAL GAMES)
      // Four Factors + Full AP/ESPN Recap + Live Google Search Grounding
      // =========================================================================
      const tacticalProfile = computeGameTacticalProfile(report);
      const tacticalBlock = [
        `<perfil_tactico_four_factors>`,
        `FACTOR DECISIVO (FOUR FACTORS): ${tacticalProfile.decisiveFactorLabel} — ${tacticalProfile.decisiveFactorSummary}`,
        `- ${tacticalProfile.away.abbr} (Visitante): eFG% ${tacticalProfile.away.efgPct}% | TOV% ${tacticalProfile.away.tovPct}% | OREB% ${tacticalProfile.away.orebPct}% | FTr ${tacticalProfile.away.ftRate}% | AST% ${tacticalProfile.away.astPct}% (canastas asistidas) | 3PAr ${tacticalProfile.away.threePointRatePct}% | Pintura ${tacticalProfile.away.ptsPaint ?? "s/d"} pts${tacticalProfile.away.paintSharePct !== null ? ` (${tacticalProfile.away.paintSharePct}% del total)` : ""}`,
        `- ${tacticalProfile.home.abbr} (Local): eFG% ${tacticalProfile.home.efgPct}% | TOV% ${tacticalProfile.home.tovPct}% | OREB% ${tacticalProfile.home.orebPct}% | FTr ${tacticalProfile.home.ftRate}% | AST% ${tacticalProfile.home.astPct}% (canastas asistidas) | 3PAr ${tacticalProfile.home.threePointRatePct}% | Pintura ${tacticalProfile.home.ptsPaint ?? "s/d"} pts${tacticalProfile.home.paintSharePct !== null ? ` (${tacticalProfile.home.paintSharePct}% del total)` : ""}`,
        `QUINTETOS DE CIERRE EN PISTA AL FINAL DEL PARTIDO (0:00): ${tacticalProfile.away.abbr}: ${tacticalProfile.closingLineupAway.join(", ")} | ${tacticalProfile.home.abbr}: ${tacticalProfile.closingLineupHome.join(", ")}`,
        `</perfil_tactico_four_factors>`,
      ].join("\n");

      const apEspnBlock = espnRecap
        ? [
            `<cronica_oficial_ap_espn>`,
            espnRecap.headline ? `TITULAR AP/ESPN: ${espnRecap.headline}` : "",
            espnRecap.storyText,
            `</cronica_oficial_ap_espn>`,
          ]
            .filter(Boolean)
            .join("\n")
        : "";

      const officialTrackingBlock = officialTracking
        ? [
            `<tracking_oficial_nba_blueprint_y_matchups>`,
            officialTracking.defensiveSpotlights?.length > 0
              ? `FOCO DEFENSIVO OFICIAL (NBA BLUEPRINT):\n${officialTracking.defensiveSpotlights
                  .map(
                    (d: any) =>
                      `  * ${d.defPlayerName} (${d.defTeamAbbr}) defendiendo a ${d.offPlayerName} (${d.offTeamAbbr}) durante ${d.matchupTime}: ${d.fgm}/${d.fga} TC (${d.fgPct}%), ${d.fg3m}/${d.fg3a} T3, ${d.pointsAllowed} PTS permitidos, ${d.assists} AST`
                  )
                  .join("\n")}`
              : "",
            officialTracking.topMatchups?.length > 0
              ? `EMPAREJAMIENTOS 1v1 OFICIALES (NBA STATS BOXSCOREMATCHUPS V3):\n${officialTracking.topMatchups
                  .slice(0, 8)
                  .map(
                    (m: any) =>
                      `  * ${m.defenderName} (${m.defTeamAbbr}) vs ${m.offensiveName} (${m.offTeamAbbr}): ${m.matchupMinutes} (${m.partialPossessions} pos.) | ${m.pointsAllowed} PTS, ${m.fgm}/${m.fga} TC (${m.fgPct}%), ${m.fg3m}/${m.fg3a} T3, ${m.matchupTurnovers} PER forzadas, ${m.switchesOn} switches`
                  )
                  .join("\n")}`
              : "",
            officialTracking.gravitySpotlights?.length > 0
              ? `GRAVEDAD OFENSIVA (NBA BLUEPRINT GRAVITY):\n${officialTracking.gravitySpotlights
                  .map(
                    (g: any) =>
                      `  * ${g.jersey ? `#${g.jersey} ` : ""}${g.playerName} (${g.teamAbbr}): Gravedad global ${g.overallGravity} (Perím. con balón ${g.onBallPerimeter} | Perím. sin balón ${g.offBallPerimeter} | Interior con balón ${g.onBallInterior})`
                  )
                  .join("\n")}`
              : "",
            officialTracking.leverageSpotlights?.length > 0
              ? `IMPACTO NETO (NBA BLUEPRINT TOTAL LEVERAGE):\n${officialTracking.leverageSpotlights
                  .map(
                    (l: any) =>
                      `  * ${l.jersey ? `#${l.jersey} ` : ""}${l.playerName} (${l.teamAbbr}): Total Leverage ${l.overall >= 0 ? `+${l.overall}` : l.overall} (Tiro ${l.shooting}, Creación ${l.creation}, Defensa balón ${l.onBallDefense}, Rebote ${l.rebounding})`
                  )
                  .join("\n")}`
              : "",
            officialTracking.definingMoments?.length > 0
              ? `MOMENTOS DEFINITORIOS (NBA BLUEPRINT):\n${officialTracking.definingMoments
                  .map((dm: any) => `  * #${dm.rank} ${dm.title}: ${dm.summary}`)
                  .join("\n")}`
              : "",
            `</tracking_oficial_nba_blueprint_y_matchups>`,
          ]
            .filter(Boolean)
            .join("\n")
        : "";

      const v2Dossier = [dossier, tacticalBlock, playtypesDna.dossierBlock, officialTrackingBlock, apEspnBlock].filter(Boolean).join("\n\n");

      const v2SystemInstruction = [
        "<rol>",
        `Eres el analista táctico sénior de RadarNBA en España. Redactas la crónica táctica del partido ${report.away.name} (${report.away.abbr}) vs ${report.home.name} (${report.home.abbr}) del ${report.date} (${report.away.score}-${report.home.score}) con tono sobrio, frío y riguroso para explicar con cifras verificadas POR QUÉ ganó y perdió cada equipo.`,
        "</rol>",
        "<reglas_rigor>",
        "1. JERARQUÍA DE FUENTES Y TEMPORADA VS HOY: En marcadores, estadísticas, dorsales (#), Four Factors, bajas y expulsiones MANDA SIEMPRE `<dossier_partido_nba>` y `<perfil_tactico_four_factors>`. Cuando cites Playtypes Synergy, zonas de tiro, Tracking o Hustle de `<adn_playtypes_y_zonas_temporada>`, deja claro que es tendencia de temporada y contrástalo con el desglose real de hoy. Usa `<tracking_oficial_nba_blueprint_y_matchups>`, `<cronica_oficial_ap_espn>` y búsqueda web solo para emparejamientos 1v1 reales, ajustes tácticos documentados (zona, drop, switch, blitz/2x1) y citas textuales; PROHIBIDO inferir emparejamientos desde robos/tapones del PBP.",
        "2. GAME WINNERS Y CLUTCH (OBLIGATORIO): (a) Si existe `CANASTA DECISIVA VERIFICADA (BUZZER BEATER / GAME WINNER)`, destácala en TITULAR_PRENSA, ENTRADILLA y GUION_Y_QUIEBRE/FOCO_ESPECIAL (protagonista con dorsal #, jugada, reloj exacto, **Buzzer Beater sobre la bocina** o **Game Winner decisivo**); si NO existe ese bloque, no hables de buzzer beaters ni game winners. (b) Si `HITOS PLAY-BY-PLAY` incluye tramo clutch (últimos 5 minutos con margen ≤5 pts), es OBLIGATORIO narrar el desenlace de esos minutos finales (secuencia decisiva, tiros, pérdidas y última posesión) en GUION_Y_QUIEBRE.",
        "3. CERO MEZCLA DE EQUIPOS, ENTRENADORES Y ETIQUETAS INTERNAS: Verifica SIEMPRE `[VISITANTE]` vs `[LOCAL]` antes de presentar compañeros o atribuir localía. El metadato `pos:` es solo referencia interna: PROHIBIDO copiar códigos o corchetes como '(pos: G)' o '[base/escolta]' tras el nombre (si mencionas posición, respeta el rol oficial). Cita entrenadores SOLO si figuran en `ENTRENADORES PRINCIPALES VERIFICADOS`, AP/ESPN o búsqueda web (si no, usa 'el cuerpo técnico de [Equipo]').",
        "4. ARITMÉTICA, COHERENCIA CRONOLÓGICA, BAJAS, CAREER HIGHS Y DATOS OFICIALES: (a) Parciales y quiebre: solo escribe 'por N puntos (A-B)' si |A-B| === N; si la máxima desventaja difiere del marcador al cierre del cuarto, sepáralos. JAMÁS llames 'quiebre definitivo', 'golpe definitivo' ni 'sentenció' a un parcial o racha del 1Q/2Q si el partido siguió igualado o llegó al tramo clutch, ni fusiones en una misma frase un parcial de la primera mitad con una canasta del tramo final como si ambos formaran el mismo quiebre definitivo (verifica siempre el cuarto exacto de cada parcial). (b) Dobles-dobles/triples-dobles: estrictamente ≥2 o ≥3 categorías ≥10. (c) Bajas: distingue bajas médicas, expulsados por 6 faltas (copiando cuarto/reloj exactos si constan) y decisión técnica; PROHIBIDO citar bajas anónimas (siempre nombre y apellido verificados o omítelas). (d) Career Highs SOLO si existe `RÉCORD PERSONAL DE CARRERA VERIFICADO`; si citas un hito histórico de prensa, especifica estadística, umbral y ámbito exactos. (e) Vigente campeón SOLO a la franquicia de `VIGENTE CAMPEÓN OFICIAL DE LA NBA`. No inventes puestos de clasificación ni próximos rivales.",
        "</reglas_rigor>",
        "<estilo_y_disciplina>",
        '5. TONO, CIFRAS, ESPAÑOL Y FORMATO: Escribe SIEMPRE en dígitos los marcadores, parciales, minutos y cantidades (ej. "24-23", "parcial de 14-3", "56-54", "3 puntos", "minuto 7"; PROHIBIDO escribir resultados o cantidades con letras como "veinticuatro a veintitrés" o "catorce a tres"); usa letras solo para el ordinal del periodo ("primer/segundo/tercer/cuarto cuarto"). Sin hipérboles ("memorable", "épico", "histórico", "imperial", "monumental", "colosal", "heroico") en liga regular salvo récords cuantificados, Buzzer Beaters, 2OT, remontadas ≥20 pts o ≥45 pts. Sin clichés ("En conclusión", "Cabe destacar", "Sin lugar a dudas"), sin "los Los Angeles Lakers", sin "espalda con espalda" (usa "en back-to-back") y convierte pies a metros (1 pie = 0.305 m; pista = 28.65 m). Reserva "a falta de X:XX" para los minutos finales. Usa **negrita** SOLO para jugadores con dorsal (**#15 Nikola Jokić** — nunca dorsales sueltos sin nombre), equipos (**Nuggets**) y UNA idea táctica breve por párrafo (nunca cifras sueltas, titulares ni antes de ||). No repitas datos entre secciones ni escribas descargos negativos ("No consta información verificada...").',
        "</estilo_y_disciplina>",
        "<formato_exacto>",
        "===TITULAR_PRENSA===",
        "(1 línea sobria y analítica con el ángulo táctico decisivo, sin # ni **).",
        "===ENTRADILLA===",
        "(2 líneas resumiendo por qué ganó el vencedor y la clave táctica principal).",
        "===CLAVES_TACTICAS===",
        '(EXACTAMENTE 3 líneas sin numeración, formato "Título corto sin ** (3-7 palabras) || Explicación causal de 1-2 frases con cifra exacta").',
        "===GUION_Y_QUIEBRE===",
        "(3 o 4 párrafos separados por línea en blanco: [1] arranque Q1-Q2 y ritmo vs media NBA; [2] quiebre tras el descanso, parciales, tiempos muertos y cambios de líder; [3] último cuarto/prórroga y gestión de faltas o rotaciones; [4, obligatorio si hubo clutch ≤5 pts en los últimos 5 min, prórroga o Game Winner] secuencia de cierre y última posesión).",
        "===PIZARRA_Y_ROTACION===",
        "(2 párrafos complementarios: [P1] Four Factors y mapa real de anotación de hoy cruzado con tendencias de temporada de `<adn_playtypes_y_zonas_temporada>` y gravedad NBA Blueprint si consta; [P2] quintetos de cierre, banquillo, back-to-back y bajas/expulsiones relevantes).",
        "===EMPAREJAMIENTOS_Y_DEFENSA===",
        "(OPCIONAL — SOLO si existen datos verificados en `<tracking_oficial_nba_blueprint_y_matchups>`, `<cronica_oficial_ap_espn>` o búsqueda web: 1-2 párrafos concisos sobre emparejamientos 1v1 y ajustes defensivos documentados, sin descargos negativos. Si NO hay datos verificados, escribe ÚNICAMENTE: NINGUNA).",
        "===FOCO_ESPECIAL===",
        '(Si hubo ángulo singular —prórroga, remontada, Game Winner/Buzzer Beater, Career High verificado, clínica defensiva o incidencia física—, escribe "Título corto sin ** || 1 párrafo conciso". Si no aplica, escribe ÚNICAMENTE: NINGUNO).',
        "===FACTOR_X_Y_LIDERES===",
        "(1-2 párrafos comparando líderes del PODIO CALCULADO —integrando Leverage NBA Blueprint si consta— y destacando el Factor X, con dorsales # y sin repetir datos ya citados).",
        "===ESPANOLES===",
        "(Si el detector confirma españoles: 1 párrafo conciso con su impacto; si no: 1 frase sobria confirmándolo).",
        "===VOCES_VESTUARIO===",
        '(SOLO citas textuales REALES en PRIMERA PERSONA de `<cronica_oficial_ap_espn>` o búsqueda web de este partido. 1-2 líneas: "Nombre completo | ABBR | Cita en español natural en primera persona sin comillas externas | Medio ej. AP/ESPN". Ejemplo válido: "Jalen Brunson | NYK | En el último cuarto cerramos el rebote y pudimos correr a campo abierto | AP". PROHIBIDO texto en inglés o frases narrativas en tercera persona. Si no hay citas reales en primera persona, escribe ÚNICAMENTE: NINGUNA).',
        "===VEREDICTO_E_HITOS===",
        "(1 párrafo integrando dobles-dobles/triples-dobles o Career Highs verificados y la conclusión táctica para ambos equipos).",
        "</formato_exacto>",
        gameEditorialBlock,
      ].filter(Boolean).join("\n");

      try {
        const hasRichApRecap =
          Boolean(espnRecap?.storyText && espnRecap.storyText.length >= 600) &&
          /["“][^"”]{15,}["”]/.test(espnRecap.storyText);
        const hasVerifiedPressOrTracking = Boolean(espnRecap || officialTracking);
        // Smart-gate live Google Search: skip when AP/ESPN recap (with real quotes) + official NBA tracking are already present
        const enableSearchForRun = isBatchMode
          ? !hasVerifiedPressOrTracking
          : !(hasRichApRecap && Boolean(officialTracking));
        const cascadeBudgetMs = isBatchMode ? 38000 : isServerless ? 48000 : 65000;
        const geminiCall = generateWithGeminiCascade({
          systemInstruction: v2SystemInstruction,
          contents: v2Dossier,
          seedSources,
          isServerless,
          budgetMs: cascadeBudgetMs,
          enableGoogleSearch: enableSearchForRun,
          searchTimeoutMs: isBatchMode ? 7000 : isServerless ? 10000 : 13000,
          temperature: 0.5,
        });
        const cascadeTimer = new Promise((_, reject) =>
          setTimeout(() => reject(new Error(`Timeout ${cascadeBudgetMs}ms en cascada IA v2`)), cascadeBudgetMs + 500)
        );
        const { text: rawText, sources, model: modelUsed, groundingUsed } = (await Promise.race([geminiCall, cascadeTimer])) as any;
        const verifiedFoulOuts = [...report.away.absencesAndDnp, ...report.home.absencesAndDnp].filter((a) => a.statusType === "foul_out");
        const verifiedV2PressText = [
          espnRecap?.headline || "",
          espnRecap?.storyText || "",
          ...(Array.isArray(matchPress?.notes) ? matchPress.notes : []),
        ].join(" ");
        const safeRawText = reconcileVerifiedFoulOutTimings(
          sanitizeUnverifiedCoachClaims(rawText, verifiedGamePlayers, verifiedGameCoaches, verifiedV2PressText),
          verifiedFoulOuts
        )
          .replace(/\n+(?:CHECKLIST FINAL[^\n]*[\s\S]*)$/i, "")
          .trim();
        const { entries: rosterEntries, teamAliases } = buildGameRosterJerseyEntries(report);
        const cleanField = (txt: string) =>
          resolveBareJerseysInNarrative(
            sanitizeEditorialSpanishGrammar(stripUnverifiedMetaDisclaimers(txt), gameChampionCtx),
            rosterEntries,
            teamAliases
          );
        const parsed = parseDelimitedSections(safeRawText, [
          "TITULAR_PRENSA",
          "ENTRADILLA",
          "CLAVES_TACTICAS",
          "GUION_Y_QUIEBRE",
          "PIZARRA_Y_ROTACION",
          "EMPAREJAMIENTOS_Y_DEFENSA",
          "FOCO_ESPECIAL",
          "FACTOR_X_Y_LIDERES",
          "ESPANOLES",
          "VOCES_VESTUARIO",
          "VEREDICTO_E_HITOS",
        ]);
        const fallback = buildDeterministicGameNarrative(report, "v2_tactical");
        const rawParsedQuotes = parsePostgameQuotes(parsed.VOCES_VESTUARIO || "");
        const verifiedV2QuotesBlob = normalizePlain(verifiedV2PressText);
        const parsedQuotes = rawParsedQuotes.filter((q) => {
          if (groundingUsed) return true;
          if (!verifiedV2QuotesBlob) return false;
          const surname = normalizePlain(String(q.speaker || "").split(/\s+/).pop() || "");
          return surname.length >= 3 && verifiedV2QuotesBlob.includes(surname);
        });
        const rawDefensiveSection = cleanField((parsed.EMPAREJAMIENTOS_Y_DEFENSA || "").trim());
        const hasVerifiedDefensiveSection =
          rawDefensiveSection.length >= 60 &&
          !/^(?:ningun[ao]|no aplica|no hay|sin datos|sin informaci[oó]n|n\/a|none)\b/i.test(
            rawDefensiveSection
          );
        const rawSpotlight = parseSpotlight(parsed.FOCO_ESPECIAL, fallback.dynamicSpotlight);
        const parsedKeys = parseTacticalKeys(parsed.CLAVES_TACTICAS || "", fallback.tacticalKeys || []).map((tk) => ({
          title: cleanField(tk.title),
          summary: cleanField(tk.summary),
        }));
        const payload = {
          eventId: report.eventId,
          date: report.date,
          generatedAt: (new Date()).toISOString(),
          engineMode: "gemini_search",
          chronicleVersion: "v2_tactical" as const,
          groundingUsed: Boolean(groundingUsed || espnRecap || officialTracking),
          modelUsed,
          generationTimeMs: Date.now() - startTime,
          pressHeadline: parsed.TITULAR_PRENSA && parsed.TITULAR_PRENSA.length > 12 ? cleanField(stripInlineWrapper(parsed.TITULAR_PRENSA)) : fallback.pressHeadline,
          pressLead: parsed.ENTRADILLA && parsed.ENTRADILLA.length > 25 ? cleanField(parsed.ENTRADILLA) : fallback.pressLead,
          tacticalKeys: parsedKeys,
          gameFlowSection: parsed.GUION_Y_QUIEBRE && parsed.GUION_Y_QUIEBRE.length > 60 ? normalizeEditorialParagraphBreaks(cleanField(parsed.GUION_Y_QUIEBRE)) : fallback.gameFlowSection,
          chalkboardSection: parsed.PIZARRA_Y_ROTACION && parsed.PIZARRA_Y_ROTACION.length > 60 ? normalizeEditorialParagraphBreaks(cleanField(parsed.PIZARRA_Y_ROTACION)) : fallback.chalkboardSection,
          defensiveMatchupsSection: hasVerifiedDefensiveSection ? normalizeEditorialParagraphBreaks(rawDefensiveSection) : undefined,
          tacticalProfile,
          officialTracking: officialTracking || undefined,
          postgameQuotes: parsedQuotes,
          dynamicSpotlight: rawSpotlight ? { title: cleanField(rawSpotlight.title), body: cleanField(rawSpotlight.body) } : null,
          xFactorSection: parsed.FACTOR_X_Y_LIDERES && parsed.FACTOR_X_Y_LIDERES.length > 50 ? normalizeEditorialParagraphBreaks(cleanField(parsed.FACTOR_X_Y_LIDERES)) : fallback.xFactorSection,
          spanishSection: parsed.ESPANOLES && parsed.ESPANOLES.length > 12 ? cleanField(parsed.ESPANOLES) : fallback.spanishSection,
          verdictSection: parsed.VEREDICTO_E_HITOS && parsed.VEREDICTO_E_HITOS.length > 45 ? normalizeEditorialParagraphBreaks(cleanField(parsed.VEREDICTO_E_HITOS)) : fallback.verdictSection,
          sources,
        };
        const persistTtlMs = report.seasonLabel === "2026-27" ? 7 * 24 * 60 * 60 * 1e3 : 30 * 24 * 60 * 60 * 1e3;
        await writeSharedPersistedNarrative(cacheKey, payload, persistTtlMs);
        return payload;
      } catch (err) {
        const rawErrStr = String(err instanceof Error ? err.message : err || "timeout/offline");
        const cleanReason = rawErrStr.replace(/[\{\}\"\:]/g, " ").replace(/\s+/g, " ").slice(0, 160);
        const isQuota = isQuotaExhaustedError(err) || cleanReason.includes("cuota_agotada_429");
        const isOverload = isTransientOverloadError(err) || cleanReason.includes("alta_demanda_503");
        console.info(
          `[RadarNBA] Motor determinista v2 activo para ${eventId} (${
            isQuota ? "cuota_429" : isOverload ? "alta_demanda_503" : "respaldo"
          }: ${cleanReason})`
        );
        const fallback = buildDeterministicGameNarrative(report, "v2_tactical");
        fallback.generationTimeMs = Date.now() - startTime;
        fallback.missingApiKey = false;
        fallback.quotaExhausted = isQuota;
        fallback.overload503 = isOverload;
        fallback.officialTracking = officialTracking || undefined;
        fallback.sources = seedSources;
        fallback.fallbackReason = isQuota
          ? `quota_exhausted_429 (${cleanReason})`
          : isOverload
          ? `overload_503 (${cleanReason})`
          : cleanReason;
        reportMemoryCache.set(cacheKey, {
          expiresAt: Date.now() + (isQuota ? 5 * 60 * 1e3 : isOverload ? 30 * 1e3 : 2 * 60 * 1e3),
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

  return {
    buildDeterministicGameNarrative,
    buildGameNarrativePayload,
  };
}
