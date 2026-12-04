// @ts-nocheck
import {
  getActiveAdvancedCoreSnapshot,
  getActiveAdvancedSnapshot,
} from "../nbaAdvancedStatsService.ts";
import { round1 } from "./scoutingConstants.ts";

function avgNums(vals: number[]): number {
  if (!vals.length) return 0;
  let sum = 0;
  for (const v of vals) sum += Number(v || 0);
  return sum / vals.length;
}

function resolveStartersVsBenchForSide(
  allPlayers: any[],
  eventId: string,
  selectedDate: string,
  teamAbbr: string,
  teamScore: number,
  officialBenchPts?: number | null
) {
  const abbrUp = String(teamAbbr || "").toUpperCase();
  const teamLogs: Array<{ isStarter?: boolean; minutes: number; points: number }> = [];
  for (const p of allPlayers || []) {
    const g = (p.games || []).find(
      (x: any) =>
        (x.eventId === eventId || String(x.date || "").slice(0, 10) === selectedDate) &&
        String(x.teamAbbr || p.teamAbbr || "").toUpperCase() === abbrUp
    );
    if (!g) continue;
    teamLogs.push({
      isStarter: typeof g.isStarter === "boolean" ? g.isStarter : undefined,
      minutes: Number(g.minutes || 0),
      points: Number(g.points || 0),
    });
  }

  let starterPts = 0;
  let benchPtsPlayerSum = 0;
  let starterMin = 0;
  let benchMin = 0;

  if (teamLogs.length > 0) {
    const explicitStarters = teamLogs.filter((l) => l.isStarter === true);
    let starterSet: Set<any>;
    if (explicitStarters.length === 5) {
      starterSet = new Set(explicitStarters);
    } else if (explicitStarters.length > 5) {
      starterSet = new Set(
        [...explicitStarters].sort((a, b) => b.minutes - a.minutes).slice(0, 5)
      );
    } else {
      const picked = new Set(explicitStarters);
      const rest = teamLogs
        .filter((l) => !picked.has(l))
        .sort((a, b) => b.minutes - a.minutes)
        .slice(0, Math.max(0, 5 - explicitStarters.length));
      for (const r of rest) picked.add(r);
      starterSet = picked;
    }

    for (const l of teamLogs) {
      if (starterSet.has(l)) {
        starterPts += l.points;
        starterMin += l.minutes;
      } else {
        benchPtsPlayerSum += l.points;
        benchMin += l.minutes;
      }
    }
  }

  const hasOfficialBench =
    typeof officialBenchPts === "number" && Number.isFinite(officialBenchPts) && officialBenchPts >= 0;
  const benchPts = hasOfficialBench ? officialBenchPts : benchPtsPlayerSum;
  const resolvedStarterPts =
    hasOfficialBench && teamScore > 0 ? Math.max(0, teamScore - benchPts) : starterPts;

  return {
    starterPts: Math.round(resolvedStarterPts),
    benchPts: Math.round(benchPts),
    benchSharePct: teamScore > 0 ? round1((benchPts / teamScore) * 100) : 0,
    starterMin: round1(starterMin),
    benchMin: round1(benchMin),
    hasData: teamLogs.length > 0 || hasOfficialBench,
  };
}

function buildAdvancedSeasonDnaLookup() {
  const snap = getActiveAdvancedCoreSnapshot() || getActiveAdvancedSnapshot();
  const zonesMap = new Map<string, any>();
  const playtypesMap = new Map<string, any>();
  const hustleMap = new Map<string, any>();
  const trackingMap = new Map<string, any>();

  for (const item of snap?.shotZones?.team?.items || []) {
    const abbr = String(item?.teamAbbr || "").toUpperCase();
    if (abbr) zonesMap.set(abbr, item);
  }
  for (const item of snap?.playtypes?.team?.items || []) {
    const abbr = String(item?.teamAbbr || "").toUpperCase();
    if (abbr) playtypesMap.set(abbr, item);
  }
  for (const item of snap?.defenseHustle?.team?.items || []) {
    const abbr = String(item?.teamAbbr || "").toUpperCase();
    if (abbr) hustleMap.set(abbr, item);
  }
  for (const item of snap?.tracking?.team?.items || []) {
    const abbr = String(item?.teamAbbr || "").toUpperCase();
    if (abbr) trackingMap.set(abbr, item);
  }

  return {
    hasAny:
      zonesMap.size > 0 || playtypesMap.size > 0 || hustleMap.size > 0 || trackingMap.size > 0,
    zonesMap,
    playtypesMap,
    hustleMap,
    trackingMap,
  };
}

export function computeSlateTacticalCollective(
  gd: any,
  matchEnrichments: Map<string, any>,
  full: any
) {
  const teamByAbbr = new Map<string, any>();
  for (const tm of full?.teams || []) {
    if (tm?.abbreviation) teamByAbbr.set(String(tm.abbreviation).toUpperCase(), tm);
  }
  const allPlayers = Array.isArray(full?.allPlayers) ? full.allPlayers : [];
  const advDna = buildAdvancedSeasonDnaLookup();

  const teamNightRows: any[] = [];

  for (const m of gd?.matchups || []) {
    const enr = matchEnrichments.get(m.eventId);
    const ob = enr?.officialBreakdown;
    const matchLabel = `${m.away.abbr} ${m.away.score}-${m.home.score} ${m.home.abbr}`;

    const buildTeamRow = (side: any, opp: any, sideLog: any, oppLog: any, isAway: boolean) => {
      const abbr = String(side.abbr || "").toUpperCase();
      const teamObj = teamByAbbr.get(abbr);
      const oppObj = teamByAbbr.get(String(opp.abbr || "").toUpperCase());

      let bd: any = null;
      if (ob?.away && ob?.home) {
        if (String(ob.away.abbr || "").toUpperCase() === abbr) bd = ob.away;
        else if (String(ob.home.abbr || "").toUpperCase() === abbr) bd = ob.home;
        else bd = isAway ? ob.away : ob.home;
      }

      const fga = Number(sideLog?.fga || 0);
      const fgm = Number(sideLog?.fgm || 0);
      const fg3a = Number(sideLog?.fg3a ?? side.fg3a ?? 0);
      const fg3m = Number(sideLog?.fg3m ?? side.fg3m ?? 0);
      const ftm = Number(sideLog?.ftm ?? side.ftm ?? 0);
      const fta = Number(sideLog?.fta ?? side.fta ?? 0);
      const ast = Number(sideLog?.ast ?? side.ast ?? 0);

      const fg2m = Math.max(0, fgm - fg3m);
      const fg2a = Math.max(0, fga - fg3a);
      const fg2Pct = fg2a > 0 ? round1((fg2m / fg2a) * 100) : 0;
      const fg3Pct = fg3a > 0 ? round1((fg3m / fg3a) * 100) : round1(Number(side.fg3Pct || 0));
      const fgPct = fga > 0 ? round1((fgm / fga) * 100) : 0;
      const threePointRate = fga > 0 ? round1((fg3a / fga) * 100) : 0;
      const ftRate = fga > 0 ? round1((ftm / fga) * 100) : 0;
      const astPct = fgm > 0 ? round1((ast / fgm) * 100) : 0;

      const offRtg = round1(Number(sideLog?.offRtg ?? side.offRtg ?? 0));
      const defRtg = round1(Number(sideLog?.defRtg ?? side.defRtg ?? 0));
      const netRtg = round1(Number(sideLog?.netRtg ?? side.netRtg ?? offRtg - defRtg));

      const rotSplit = resolveStartersVsBenchForSide(
        allPlayers,
        m.eventId,
        gd.selectedDate,
        abbr,
        Number(side.score || 0),
        bd ? Number(bd.benchPts) : null
      );

      const seasonAvgPtsFor = round1(Number(teamObj?.avgPointsFor || 0));
      const seasonAvgPtsAgainst = round1(Number(teamObj?.avgPointsAgainst || 0));
      const oppSeasonAvgPtsFor = round1(Number(oppObj?.avgPointsFor || 0));
      const ptsDeltaVsSeason =
        seasonAvgPtsFor > 0 ? round1(Number(side.score || 0) - seasonAvgPtsFor) : 0;
      const oppPtsDeltaVsSeason =
        oppSeasonAvgPtsFor > 0 ? round1(Number(opp.score || 0) - oppSeasonAvgPtsFor) : 0;

      return {
        eventId: String(m.eventId),
        matchupLabel: matchLabel,
        abbr,
        name: String(side.name || side.shortName || abbr),
        shortName: String(side.shortName || abbr),
        oppAbbr: String(opp.abbr || "").toUpperCase(),
        score: Number(side.score || 0),
        oppScore: Number(opp.score || 0),
        isWinner: Boolean(side.isWinner),
        isBackToBack: Boolean(side.isBackToBack || sideLog?.isBackToBack),
        oppIsBackToBack: Boolean(opp.isBackToBack || oppLog?.isBackToBack),
        pace: round1(Number(m.pace || sideLog?.pace || 0)),
        fgPct,
        fg2Pct,
        fg3Pct,
        threePointRate,
        ftRate,
        astPct,
        offRtg,
        defRtg,
        netRtg,
        efgPct: round1(Number(sideLog?.efgPct ?? side.efgPct ?? 0)),
        hasBreakdown: Boolean(bd),
        paintPts: bd ? Number(bd.paintPts || 0) : null,
        paintMade: bd ? Number(bd.paintMade || 0) : 0,
        paintAtt: bd ? Number(bd.paintAtt || 0) : 0,
        fastBreakPts: bd ? Number(bd.fastBreakPts || 0) : null,
        ptsOffTov: bd ? Number(bd.ptsOffTov || 0) : null,
        secondChancePts: bd ? Number(bd.secondChancePts || 0) : null,
        starterPts: rotSplit.starterPts,
        benchPts: rotSplit.benchPts,
        benchSharePct: rotSplit.benchSharePct,
        starterMinusBenchGap: rotSplit.starterPts - rotSplit.benchPts,
        hasRotData: rotSplit.hasData,
        seasonAvgPtsFor,
        seasonAvgPtsAgainst,
        ptsDeltaVsSeason,
        oppPtsDeltaVsSeason,
        zoneProfile: advDna.zonesMap.get(abbr) || null,
        playtypeProfile: advDna.playtypesMap.get(abbr) || null,
        hustleProfile: advDna.hustleMap.get(abbr) || null,
        trackingProfile: advDna.trackingMap.get(abbr) || null,
      };
    };

    teamNightRows.push(buildTeamRow(m.away, m.home, enr?.awayLog, enr?.homeLog, true));
    teamNightRows.push(buildTeamRow(m.home, m.away, enr?.homeLog, enr?.awayLog, false));
  }

  const winRows = teamNightRows.filter((r) => r.isWinner);
  const loseRows = teamNightRows.filter((r) => !r.isWinner);

  const winnersVsLosers: any[] = [];
  const pushPairMetric = (
    key: string,
    label: string,
    getter: (r: any) => number | null,
    unit: "%" | "pts" | "rtg",
    higherIsBetter = true
  ) => {
    const wVals = winRows.map(getter).filter((v): v is number => v !== null && Number.isFinite(v));
    const lVals = loseRows.map(getter).filter((v): v is number => v !== null && Number.isFinite(v));
    if (wVals.length === 0 || lVals.length === 0) return;
    const winnersAvg = round1(avgNums(wVals));
    const losersAvg = round1(avgNums(lVals));
    winnersVsLosers.push({
      key,
      label,
      winnersAvg,
      losersAvg,
      delta: round1(winnersAvg - losersAvg),
      unit,
      higherIsBetter,
    });
  };

  pushPairMetric("fg2Pct", "Acierto 2P%", (r) => (r.fg2Pct > 0 ? r.fg2Pct : null), "%", true);
  pushPairMetric("fg3Pct", "Acierto 3P%", (r) => (r.fg3Pct > 0 ? r.fg3Pct : null), "%", true);
  pushPairMetric("threePointRate", "Volumen 3PAr", (r) => (r.threePointRate > 0 ? r.threePointRate : null), "%", true);
  pushPairMetric("astPct", "Creación AST%", (r) => (r.astPct > 0 ? r.astPct : null), "%", true);
  pushPairMetric("ftRate", "Ratio T. Libre FTr", (r) => (r.ftRate >= 0 ? r.ftRate : null), "%", true);
  pushPairMetric("netRtg", "Net Rating", (r) => r.netRtg, "rtg", true);
  pushPairMetric("paintPts", "Pintura", (r) => r.paintPts, "pts", true);
  pushPairMetric("fastBreakPts", "Contraataque", (r) => r.fastBreakPts, "pts", true);
  pushPairMetric("ptsOffTov", "Tras Pérdida", (r) => r.ptsOffTov, "pts", true);
  pushPairMetric("secondChancePts", "2ª Oportunidad", (r) => r.secondChancePts, "pts", true);
  pushPairMetric("benchPts", "Banquillo", (r) => (r.hasRotData ? r.benchPts : null), "pts", true);
  pushPairMetric("starterPts", "Titulares", (r) => (r.hasRotData ? r.starterPts : null), "pts", true);

  const b2bRows = teamNightRows.filter((r) => r.isBackToBack);
  const restedRows = teamNightRows.filter((r) => !r.isBackToBack);
  const b2bSplit =
    b2bRows.length > 0 && restedRows.length > 0
      ? {
          b2bGamesCount: b2bRows.length,
          b2bWins: b2bRows.filter((r) => r.isWinner).length,
          b2bLosses: b2bRows.filter((r) => !r.isWinner).length,
          b2bNetRtg: round1(avgNums(b2bRows.map((r) => r.netRtg))),
          restedNetRtg: round1(avgNums(restedRows.map((r) => r.netRtg))),
          b2bFgPct: round1(avgNums(b2bRows.map((r) => r.fgPct))),
          restedFgPct: round1(avgNums(restedRows.map((r) => r.fgPct))),
          b2bPtsDeltaVsSeason: round1(
            avgNums(b2bRows.filter((r) => r.seasonAvgPtsFor > 0).map((r) => r.ptsDeltaVsSeason))
          ),
        }
      : null;

  const rotWin = winRows.filter((r) => r.hasRotData);
  const rotLose = loseRows.filter((r) => r.hasRotData);
  const startersVsBenchSummary =
    rotWin.length > 0 && rotLose.length > 0
      ? {
          winnersStarterPtsAvg: round1(avgNums(rotWin.map((r) => r.starterPts))),
          winnersBenchPtsAvg: round1(avgNums(rotWin.map((r) => r.benchPts))),
          losersStarterPtsAvg: round1(avgNums(rotLose.map((r) => r.starterPts))),
          losersBenchPtsAvg: round1(avgNums(rotLose.map((r) => r.benchPts))),
        }
      : null;

  const chalkboardLeaders: any[] = [];
  const rowsWithBreakdown = teamNightRows.filter((r) => r.hasBreakdown);
  if (rowsWithBreakdown.length > 0) {
    const pickTop = (
      key: "paint" | "fastBreak" | "ptsOffTov" | "secondChance" | "bench",
      label: string,
      field: string,
      detailFn: (r: any) => string
    ) => {
      const top = [...rowsWithBreakdown].sort(
        (a, b) => Number(b[field] || 0) - Number(a[field] || 0) || b.score - a.score
      )[0];
      if (!top) return;
      const val = Number(top[field] || 0);
      const sharePct = top.score > 0 ? round1((val / top.score) * 100) : undefined;
      chalkboardLeaders.push({
        key,
        label,
        teamAbbr: top.abbr,
        teamName: top.shortName,
        value: val,
        sharePct,
        detailText: detailFn(top),
        matchupLabel: top.matchupLabel,
        eventId: top.eventId,
      });
    };

    pickTop("paint", "Puntos en la Pintura", "paintPts", (r) =>
      r.paintAtt > 0
        ? `${r.paintMade}/${r.paintAtt} en pintura (${r.score > 0 ? Math.round((r.paintPts / r.score) * 100) : 0}% de sus pts)`
        : `${r.score > 0 ? Math.round((r.paintPts / r.score) * 100) : 0}% del total del equipo`
    );
    pickTop("fastBreak", "Contraataque", "fastBreakPts", (r) =>
      `Pace ${r.pace.toFixed(1)} · ${r.isWinner ? "Victoria" : "Derrota"}`
    );
    pickTop("ptsOffTov", "Tras Pérdida", "ptsOffTov", (r) =>
      `${r.score > 0 ? Math.round((r.ptsOffTov / r.score) * 100) : 0}% de su anotación`
    );
    pickTop("secondChance", "2ª Oportunidad", "secondChancePts", (r) =>
      `${r.score > 0 ? Math.round((r.secondChancePts / r.score) * 100) : 0}% de su anotación`
    );
    pickTop("bench", "Banquillo", "benchPts", (r) =>
      `${r.benchSharePct.toFixed(0)}% del marcador (${r.starterPts} titulares)`
    );
  } else {
    const rotRows = teamNightRows.filter((r) => r.hasRotData && r.benchPts > 0);
    if (rotRows.length > 0) {
      const topBench = [...rotRows].sort((a, b) => b.benchPts - a.benchPts || b.score - a.score)[0];
      chalkboardLeaders.push({
        key: "bench",
        label: "Banquillo",
        teamAbbr: topBench.abbr,
        teamName: topBench.shortName,
        value: topBench.benchPts,
        sharePct: topBench.benchSharePct,
        detailText: `${topBench.benchSharePct.toFixed(0)}% del marcador (${topBench.starterPts} titulares)`,
        matchupLabel: topBench.matchupLabel,
        eventId: topBench.eventId,
      });
    }
  }

  // Build concise, grounded tactical dossier lines for Gemini & deterministic fallback
  const dossierLines: string[] = [
    `<lectura_tactica_colectiva_profunda>`,
    `OBJETIVO DEL BLOQUE 04 (PIZARRAS): Análisis transversal profundo en 3 o 4 párrafos temáticos sin repetir las crónicas de Capítulos 1-2 ni duplicar los extremos de Radar Táctico (Techo eFG%, Menor TOV%, Dominio OREB%, Cerrojo ROB+TAP).`,
  ];

  if (winnersVsLosers.length > 0) {
    dossierLines.push(
      `COMPARATIVA GANADORES VS PERDEDORES DE LA JORNADA (${winRows.length}V vs ${loseRows.length}D): ${winnersVsLosers
        .map(
          (m) =>
            `${m.label}: ${m.winnersAvg.toFixed(1)}${m.unit === "%" ? "%" : ""} vs ${m.losersAvg.toFixed(1)}${m.unit === "%" ? "%" : ""} (${m.delta >= 0 ? "+" : ""}${m.delta.toFixed(1)})`
        )
        .join(" | ")}`
    );
  }

  if (chalkboardLeaders.length > 0) {
    dossierLines.push(
      `LÍDERES DE PIZARRA OFICIAL: ${chalkboardLeaders
        .map((c) => `${c.label}: ${c.teamAbbr} ${c.value} PTS (${c.detailText}, ${c.matchupLabel})`)
        .join(" | ")}`
    );
  }

  const top3Par = [...teamNightRows].sort((a, b) => b.threePointRate - a.threePointRate)[0];
  const top2Pt = [...teamNightRows].sort((a, b) => b.fg2Pct - a.fg2Pct)[0];
  const topAstPct = [...teamNightRows].sort((a, b) => b.astPct - a.astPct)[0];
  const topFtr = [...teamNightRows].sort((a, b) => b.ftRate - a.ftRate)[0];
  const topNet = [...teamNightRows].sort((a, b) => b.netRtg - a.netRtg)[0];
  const topBenchTeam = [...teamNightRows].sort((a, b) => b.benchPts - a.benchPts)[0];
  const lowestBenchTeam = [...teamNightRows].filter((r) => r.hasRotData).sort((a, b) => a.benchPts - b.benchPts)[0];

  dossierLines.push(
    `EXTREMOS DE PERFIL DE TIRO, CREACIÓN Y ROTACIÓN DE HOY: ` +
      [
        top2Pt ? `Máximo 2P%: ${top2Pt.abbr} (${top2Pt.fg2Pct.toFixed(1)}%, ${top2Pt.matchupLabel})` : "",
        top3Par ? `Mayor 3PAr: ${top3Par.abbr} (${top3Par.threePointRate.toFixed(1)}% de sus TC desde el triple, ${top3Par.fg3Pct.toFixed(1)}% T3)` : "",
        topAstPct ? `Mayor AST%: ${topAstPct.abbr} (${topAstPct.astPct.toFixed(1)}% canastas asistidas)` : "",
        topFtr ? `Mayor FTr: ${topFtr.abbr} (${topFtr.ftRate.toFixed(1)}%)` : "",
        topNet ? `Techo NetRtg: ${topNet.abbr} (${topNet.netRtg >= 0 ? "+" : ""}${topNet.netRtg.toFixed(1)} | OffRtg ${topNet.offRtg.toFixed(1)} / DefRtg ${topNet.defRtg.toFixed(1)})` : "",
        topBenchTeam ? `Techo Banquillo: ${topBenchTeam.abbr} (${topBenchTeam.benchPts} PTS, ${topBenchTeam.benchSharePct.toFixed(0)}% del equipo vs ${topBenchTeam.starterPts} titulares)` : "",
        lowestBenchTeam ? `Menor Banquillo: ${lowestBenchTeam.abbr} (${lowestBenchTeam.benchPts} PTS, ${lowestBenchTeam.starterPts} titulares)` : "",
      ]
        .filter(Boolean)
        .join(" | ")
  );

  const seasonWithDelta = teamNightRows.filter((r) => r.seasonAvgPtsFor > 0);
  if (seasonWithDelta.length > 0) {
    const overAvg = [...seasonWithDelta].sort((a, b) => b.ptsDeltaVsSeason - a.ptsDeltaVsSeason).slice(0, 2);
    const underAvg = [...seasonWithDelta].sort((a, b) => a.ptsDeltaVsSeason - b.ptsDeltaVsSeason).slice(0, 2);
    dossierLines.push(
      `DESVIACIONES VS MEDIA DE TEMPORADA: Sobre su media -> ${overAvg
        .map((r) => `${r.abbr} ${r.score} PTS (+${r.ptsDeltaVsSeason.toFixed(1)} vs ${r.seasonAvgPtsFor.toFixed(1)}, ${r.isWinner ? "W" : "L"})`)
        .join("; ")} | Bajo su media -> ${underAvg
        .map((r) => `${r.abbr} ${r.score} PTS (${r.ptsDeltaVsSeason.toFixed(1)} vs ${r.seasonAvgPtsFor.toFixed(1)}, ${r.isWinner ? "W" : "L"})`)
        .join("; ")}`
    );
  }

  if (b2bSplit) {
    const b2bList = b2bRows.map((r) => `${r.abbr} (${r.isWinner ? "W" : "L"} ${r.score}-${r.oppScore}, NetRtg ${r.netRtg >= 0 ? "+" : ""}${r.netRtg.toFixed(1)}, ${r.ptsDeltaVsSeason >= 0 ? "+" : ""}${r.ptsDeltaVsSeason.toFixed(1)} vs media)`).join("; ");
    dossierLines.push(
      `FACTOR BACK-TO-BACK EN LA JORNADA: ${b2bSplit.b2bGamesCount} equipos sin descanso (${b2bSplit.b2bWins}V-${b2bSplit.b2bLosses}D) | NetRtg B2B ${b2bSplit.b2bNetRtg >= 0 ? "+" : ""}${b2bSplit.b2bNetRtg.toFixed(1)} vs Descansados ${b2bSplit.restedNetRtg >= 0 ? "+" : ""}${b2bSplit.restedNetRtg.toFixed(1)} | TC% B2B ${b2bSplit.b2bFgPct.toFixed(1)}% vs ${b2bSplit.restedFgPct.toFixed(1)}% | Detalle: ${b2bList}`
    );
  } else {
    dossierLines.push(`FACTOR BACK-TO-BACK: Ningún equipo de la cartelera jugó en segunda noche consecutiva sin descanso.`);
  }

  if (advDna.hasAny) {
    // Select up to 8 standout teams across today's axes (to keep prompt tight and focused on relevant teams)
    const featuredAbbrs = new Set<string>();
    for (const c of chalkboardLeaders) featuredAbbrs.add(c.teamAbbr);
    for (const r of [top2Pt, top3Par, topAstPct, topNet, topBenchTeam]) {
      if (r?.abbr) featuredAbbrs.add(r.abbr);
    }
    for (const r of winRows.slice(0, 4)) featuredAbbrs.add(r.abbr);

    const dnaLines: string[] = [];
    for (const abbr of Array.from(featuredAbbrs).slice(0, 8)) {
      const r = teamNightRows.find((x) => x.abbr === abbr);
      if (!r) continue;
      const z = r.zoneProfile;
      const pt = r.playtypeProfile;
      const hu = r.hustleProfile;
      const tr = r.trackingProfile;
      const parts: string[] = [];
      if (z) {
        parts.push(
          `Zonas: Aro ${z.rimFgPct?.toFixed?.(1) ?? z.rimFgPct}% (${z.totalRimFga} FGA/p), Corner3 ${z.corner3?.fgPct?.toFixed?.(1) ?? 0}%, Mid ${z.midRange?.fgPct?.toFixed?.(1) ?? 0}%`
        );
      }
      if (pt?.offensive?.length) {
        const topOffPt = [...pt.offensive]
          .filter((x: any) => x.playType !== "Misc")
          .sort((a: any, b: any) => b.possPct - a.possPct)
          .slice(0, 2);
        if (topOffPt.length) {
          parts.push(
            `Playtypes Of.: ${topOffPt
              .map((x: any) => `${x.playTypeLabelEs || x.playType} (${x.possPct.toFixed(1)}% pos, ${x.ppp.toFixed(2)} PPP)`)
              .join(" / ")}`
          );
        }
      }
      if (tr) {
        parts.push(
          `Tracking: ${tr.drives} drives/p (${tr.drivePts} PTS), C&S ${tr.catchShootFg3Pct}% 3P, PullUp ${tr.pullUpEfgPct}% eFG, ${tr.potentialAst} ast.pot`
        );
      }
      if (hu) {
        parts.push(
          `Hustle: ${hu.deflections} deflections/p, ${hu.screenAssists} screen ast (${hu.screenAstPts} PTS), ${hu.boxOuts} box outs, ${hu.contestedShots} tiros punteados`
        );
      }
      if (parts.length > 0) {
        dnaLines.push(`  · ${abbr}: ${parts.join(" | ")}`);
      }
    }
    if (dnaLines.length > 0) {
      dossierLines.push(
        `IDENTIDAD AVANZADA DE TEMPORADA (NBA Advanced Stats — promedios de temporada, NO confundir con conteos de hoy; úsalos como contexto estilístico de cada franquicia):`,
        ...dnaLines
      );
    }
  }

  dossierLines.push(`</lectura_tactica_colectiva_profunda>`);

  return {
    tacticalCollective: {
      winnersVsLosers,
      b2bSplit,
      chalkboardLeaders,
      startersVsBenchSummary,
    },
    teamNightRows,
    b2bRows,
    dossierText: dossierLines.join("\n"),
  };
}

export function buildRichDeterministicPizarrasSection(gd: any, computed: any): string {
  const rows = computed?.teamNightRows || [];
  if (rows.length === 0) {
    return `El análisis táctico colectivo registró un ritmo medio de ${Number(gd?.pulse?.avgPace || 0).toFixed(1)} posesiones por 48 minutos.`;
  }

  const tc = computed.tacticalCollective;
  const findMetric = (k: string) =>
    (tc?.winnersVsLosers || []).find((m: any) => m.key === k);

  const m2p = findMetric("fg2Pct");
  const m3p = findMetric("fg3Pct");
  const m3par = findMetric("threePointRate");
  const mast = findMetric("astPct");
  const mftr = findMetric("ftRate");
  const mNet = findMetric("netRtg");

  const top3Par = [...rows].sort((a, b) => b.threePointRate - a.threePointRate)[0];
  const top2Pt = [...rows].sort((a, b) => b.fg2Pct - a.fg2Pct)[0];
  const topAst = [...rows].sort((a, b) => b.astPct - a.astPct)[0];

  // Paragraph 1: Shooting Profile, Creation, Shot Zones & Playtypes
  const p1Parts: string[] = [];
  if (m2p && m3p && mast) {
    p1Parts.push(
      `En la arquitectura del tiro y la creación colectiva, la brecha entre ganadores y perdedores quedó fijada tanto en el acierto interior de dos puntos (${m2p.winnersAvg.toFixed(1)}% frente al ${m2p.losersAvg.toFixed(1)}%) como desde el perímetro (${m3p.winnersAvg.toFixed(1)}% por ${m3p.losersAvg.toFixed(1)}%), acompañada por una **mayor fluidez de balón (${mast.winnersAvg.toFixed(1)}% de canastas asistidas frente al ${mast.losersAvg.toFixed(1)}% rival)**.`
    );
  }
  if (top3Par || top2Pt) {
    const extParts: string[] = [];
    if (top3Par) {
      const topPt = top3Par.playtypeProfile?.offensive
        ?.filter((x: any) => x.playType !== "Misc")
        .sort((a: any, b: any) => b.possPct - a.possPct)[0];
      const tr = top3Par.trackingProfile;
      extParts.push(
        `**${top3Par.name}** llevó el volumen exterior al ${top3Par.threePointRate.toFixed(1)}% de sus lanzamientos (${top3Par.fg3Pct.toFixed(1)}% T3)${
          topPt || tr
            ? `, coherente con una identidad de temporada que apoya ${
                topPt ? `el ${topPt.possPct.toFixed(1)}% de sus posesiones en ${topPt.playTypeLabelEs || topPt.playType} (${topPt.ppp.toFixed(2)} PPP)` : ""
              }${tr ? `${topPt ? " y " : ""}alcanza el ${tr.catchShootFg3Pct}% en Catch & Shoot exterior` : ""}`
            : ""
        }`
      );
    }
    if (top2Pt && (!top3Par || top2Pt.abbr !== top3Par.abbr)) {
      const z = top2Pt.zoneProfile;
      extParts.push(
        `**${top2Pt.name}** marcó la cima dentro del arco con un ${top2Pt.fg2Pct.toFixed(1)}% en tiros de dos${
          z ? ` (respaldado por un ${z.rimFgPct}% de temporada en el aro restringido)` : ""
        }`
      );
    }
    if (extParts.length > 0) {
      p1Parts.push(
        `${extParts.join(", mientras ")}${
          mftr ? `, con un ratio de tiros libres (FTr) medio de ${mftr.winnersAvg.toFixed(1)}% para los vencedores` : ""
        }${topAst ? ` y **${topAst.shortName}** elevando su circulación hasta el ${topAst.astPct.toFixed(1)}% de canastas asistidas` : ""}.`
      );
    }
  }

  // Paragraph 2: Chalkboard Scoring Sources & Hustle / Tracking Identity
  const leaders = tc?.chalkboardLeaders || [];
  const paintLeader = leaders.find((l: any) => l.key === "paint");
  const fbLeader = leaders.find((l: any) => l.key === "fastBreak");
  const tovLeader = leaders.find((l: any) => l.key === "ptsOffTov");
  const secLeader = leaders.find((l: any) => l.key === "secondChance");
  const mPaint = findMetric("paintPts");
  const mFb = findMetric("fastBreakPts");

  const p2Parts: string[] = [];
  if (paintLeader || fbLeader || tovLeader) {
    const chParts: string[] = [];
    if (paintLeader) {
      const rPaint = rows.find((r) => r.abbr === paintLeader.teamAbbr && r.eventId === paintLeader.eventId);
      const trDrives = rPaint?.trackingProfile?.drives;
      chParts.push(
        `**${paintLeader.teamName}** dominó la zona pintada con ${paintLeader.value} puntos${
          trDrives ? ` (en línea con sus ${trDrives} penetraciones por encuentro en la temporada)` : ""
        }`
      );
    }
    if (fbLeader) {
      chParts.push(`**${fbLeader.teamName}** lideró la carrera a campo abierto con ${fbLeader.value} tantos al contraataque`);
    }
    if (tovLeader) {
      const rTov = rows.find((r) => r.abbr === tovLeader.teamAbbr && r.eventId === tovLeader.eventId);
      const defl = rTov?.hustleProfile?.deflections;
      chParts.push(
        `**${tovLeader.teamName}** castigó cada error ajeno sumando ${tovLeader.value} puntos tras pérdida${
          defl ? ` (fiel a sus ${defl} desvíos de balón por partido)` : ""
        }`
      );
    }
    p2Parts.push(
      `En el origen real de la anotación según el desglose oficial de la liga, ${chParts.join(", y ")}.`
    );
  }
  if (mPaint || mFb || secLeader) {
    const secRow = secLeader ? rows.find((r) => r.abbr === secLeader.teamAbbr && r.eventId === secLeader.eventId) : null;
    const hustleNote = secRow?.hustleProfile
      ? ` —sustentado en el trabajo sin balón de ${secRow.hustleProfile.boxOuts} bloqueos de rebote y ${secRow.hustleProfile.screenAssists} asistencias de pantalla de promedio anual`
      : "";
    p2Parts.push(
      `En términos globales, **los vencedores marcaron diferencias físicas tanto en la pintura como en la transición**${
        mPaint && mFb
          ? ` (${mPaint.winnersAvg.toFixed(1)} frente a ${mPaint.losersAvg.toFixed(1)} puntos interiores y ${mFb.winnersAvg.toFixed(1)} vs ${mFb.losersAvg.toFixed(1)} al contraataque)`
          : ""
      }${secLeader ? `, con **${secLeader.teamName}** encabezando las segundas oportunidades con ${secLeader.value} puntos${hustleNote}` : ""}.`
    );
  }

  // Paragraph 3: Starters vs Bench Gap & Collective Net Rating
  const sb = tc?.startersVsBenchSummary;
  const benchLeader = leaders.find((l: any) => l.key === "bench");
  const topNetRow = [...rows].sort((a, b) => b.netRtg - a.netRtg)[0];
  const p3Parts: string[] = [];
  if (sb) {
    p3Parts.push(
      `La gestión de rotaciones y el pulso entre quintetos titulares y segundas unidades dejaron una diferencia nítida: los suplentes de los equipos ganadores promediaron ${sb.winnersBenchPtsAvg.toFixed(1)} puntos (junto a ${sb.winnersStarterPtsAvg.toFixed(1)} de sus titulares), por encima de los ${sb.losersBenchPtsAvg.toFixed(1)} tantos de los banquillos derrotados (${sb.losersStarterPtsAvg.toFixed(1)} en titulares).`
    );
  }
  if (benchLeader || topNetRow) {
    p3Parts.push(
      `${benchLeader ? `**${benchLeader.teamName}** marcó la cota de profundidad con ${benchLeader.value} puntos de su segunda unidad (${benchLeader.sharePct ? `${benchLeader.sharePct.toFixed(0)}% de su marcador` : benchLeader.detailText}), ` : ""}${
        topNetRow
          ? `mientras **${topNetRow.name}** firmó el **mejor diferencial neto de la jornada con ${topNetRow.netRtg >= 0 ? "+" : ""}${topNetRow.netRtg.toFixed(1)} puntos por cada cien posesiones** (${topNetRow.offRtg.toFixed(1)} OffRtg y ${topNetRow.defRtg.toFixed(1)} DefRtg)${
              mNet ? ` dentro de un diferencial medio de +${mNet.winnersAvg.toFixed(1)} NetRtg para los ganadores` : ""
            }.`
          : ""
      }`
    );
  }

  // Paragraph 4: Season Baseline Deviations & Back-to-Back Context
  const seasonWithDelta = rows.filter((r) => r.seasonAvgPtsFor > 0);
  const topOver = [...seasonWithDelta].sort((a, b) => b.ptsDeltaVsSeason - a.ptsDeltaVsSeason)[0];
  const topUnder = [...seasonWithDelta].sort((a, b) => a.ptsDeltaVsSeason - b.ptsDeltaVsSeason)[0];
  const b2b = tc?.b2bSplit;
  const p4Parts: string[] = [];

  if (topOver || topUnder) {
    p4Parts.push(
      `Frente a sus promedios de la temporada, ${
        topOver
          ? `**${topOver.name}** protagonizó el mayor salto ofensivo de la fecha al anotar ${topOver.score} puntos (${topOver.ptsDeltaVsSeason >= 0 ? "+" : ""}${topOver.ptsDeltaVsSeason.toFixed(1)} sobre su media anual de ${topOver.seasonAvgPtsFor.toFixed(1)})`
          : ""
      }${
        topOver && topUnder
          ? `, en contraste con **${topUnder.name}**, que se quedó en ${topUnder.score} tantos (${topUnder.ptsDeltaVsSeason.toFixed(1)} por debajo de su promedio de ${topUnder.seasonAvgPtsFor.toFixed(1)})`
          : ""
      }.`
    );
  }
  if (b2b) {
    p4Parts.push(
      `En el capítulo físico del calendario, los ${b2b.b2bGamesCount} conjuntos que jugaron en back-to-back cerraron con un balance de ${b2b.b2bWins}-${b2b.b2bLosses} y **un diferencial neto de ${b2b.b2bNetRtg >= 0 ? "+" : ""}${b2b.b2bNetRtg.toFixed(1)} NetRtg frente al ${b2b.restedNetRtg >= 0 ? "+" : ""}${b2b.restedNetRtg.toFixed(1)} de los equipos descansados** (${b2b.b2bFgPct.toFixed(1)}% TC por ${b2b.restedFgPct.toFixed(1)}%, y ${b2b.b2bPtsDeltaVsSeason >= 0 ? "+" : ""}${b2b.b2bPtsDeltaVsSeason.toFixed(1)} puntos respecto a su media de temporada).`
    );
  } else {
    p4Parts.push(
      `Sin equipos sometidos a partidos consecutivos en back-to-back en esta fecha, la fatiga acumulada no alteró el pulso de un calendario que mantuvo su ritmo medio en ${Number(gd?.pulse?.avgPace || 0).toFixed(1)} posesiones.`
    );
  }

  return [
    p1Parts.filter(Boolean).join(" "),
    p2Parts.filter(Boolean).join(" "),
    p3Parts.filter(Boolean).join(" "),
    p4Parts.filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join("\n\n");
}
