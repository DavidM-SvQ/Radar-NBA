import {
  getActiveAdvancedCoreSnapshot,
} from "../nbaAdvancedStatsService.ts";
import { normalizeEspnTeamAbbr, round1 } from "./scoutingConstants.ts";

function avgNums(vals: number[]): number {
  if (!vals.length) return 0;
  let sum = 0;
  for (const v of vals) sum += Number(v || 0);
  return sum / vals.length;
}

type ChalkboardStatKey = "paint" | "fastBreak" | "ptsOffTov" | "secondChance" | "bench";

function computeSeasonBenchAvgByTeam(
  allPlayers: any[],
  seasonLabel = "2026-27"
): Map<string, number> {
  const byTeamGame = new Map<
    string,
    { teamAbbr: string; logs: Array<{ isStarter?: boolean; minutes: number; points: number }> }
  >();

  for (const p of allPlayers || []) {
    for (const g of p?.games || []) {
      const gSeason = String(g?.seasonLabel || "2026-27");
      if (gSeason !== seasonLabel) continue;
      const teamAbbr = String(g?.teamAbbr || p?.teamAbbr || "").toUpperCase();
      const gameKeyId = String(g?.eventId || g?.date || "").slice(0, 20);
      if (!teamAbbr || !gameKeyId) continue;
      const key = `${teamAbbr}::${gameKeyId}`;
      let bucket = byTeamGame.get(key);
      if (!bucket) {
        bucket = { teamAbbr, logs: [] };
        byTeamGame.set(key, bucket);
      }
      bucket.logs.push({
        isStarter: typeof g.isStarter === "boolean" ? g.isStarter : undefined,
        minutes: Number(g.minutes || 0),
        points: Number(g.points || 0),
      });
    }
  }

  const teamBenchVals = new Map<string, number[]>();
  for (const { teamAbbr, logs } of byTeamGame.values()) {
    if (logs.length === 0) continue;
    const explicitStarters = logs.filter((l) => l.isStarter === true);
    const hasExplicitBenchFlags = logs.some((l) => l.isStarter === false);
    let starterSet: Set<any>;
    if (explicitStarters.length === 5 || (explicitStarters.length > 0 && explicitStarters.length < 5 && hasExplicitBenchFlags)) {
      starterSet = new Set(explicitStarters);
    } else if (explicitStarters.length > 5) {
      starterSet = new Set(
        [...explicitStarters].sort((a, b) => b.minutes - a.minutes).slice(0, 5)
      );
    } else {
      const picked = new Set(explicitStarters);
      const rest = logs
        .filter((l) => !picked.has(l) && l.isStarter !== false)
        .sort((a, b) => b.minutes - a.minutes)
        .slice(0, Math.max(0, 5 - explicitStarters.length));
      for (const r of rest) picked.add(r);
      starterSet = picked;
    }

    let benchPts = 0;
    for (const l of logs) {
      if (!starterSet.has(l)) benchPts += l.points;
    }
    const arr = teamBenchVals.get(teamAbbr) || [];
    arr.push(benchPts);
    teamBenchVals.set(teamAbbr, arr);
  }

  const result = new Map<string, number>();
  for (const [abbr, vals] of teamBenchVals.entries()) {
    if (vals.length > 0) {
      result.set(abbr, round1(avgNums(vals)));
    }
  }
  return result;
}

export function computeSeasonChalkboardBenchmarks(
  full: any,
  seasonLabel = "2026-27"
): {
  byTeamAbbr: Map<string, Record<ChalkboardStatKey, number | null>>;
  nbaSeasonAvg: Record<ChalkboardStatKey, number | null>;
} {
  const teams = Array.isArray(full?.teams) ? full.teams : [];
  const allPlayers = Array.isArray(full?.allPlayers) ? full.allPlayers : [];
  const benchByTeam = computeSeasonBenchAvgByTeam(allPlayers, seasonLabel);

  const byTeamAbbr = new Map<string, Record<ChalkboardStatKey, number | null>>();
  const acc: Record<ChalkboardStatKey, number[]> = {
    paint: [],
    fastBreak: [],
    ptsOffTov: [],
    secondChance: [],
    bench: [],
  };

  const positiveOrNull = (val: unknown): number | null => {
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? round1(n) : null;
  };

  for (const tm of teams) {
    const abbr = String(tm?.abbreviation || tm?.abbr || "").toUpperCase();
    if (!abbr) continue;
    const adv = tm?.advanced || {};
    const entry: Record<ChalkboardStatKey, number | null> = {
      paint: positiveOrNull(adv.ptsPaint),
      fastBreak: positiveOrNull(adv.ptsFastBreak),
      ptsOffTov: positiveOrNull(adv.ptsOffTov),
      secondChance: positiveOrNull(adv.pts2ndChance),
      bench: benchByTeam.get(abbr) ?? positiveOrNull(adv.benchPts),
    };
    byTeamAbbr.set(abbr, entry);
    for (const k of ["paint", "fastBreak", "ptsOffTov", "secondChance", "bench"] as ChalkboardStatKey[]) {
      if (entry[k] !== null) acc[k].push(entry[k]!);
    }
  }

  for (const [abbr, benchAvg] of benchByTeam.entries()) {
    if (!byTeamAbbr.has(abbr)) {
      byTeamAbbr.set(abbr, {
        paint: null,
        fastBreak: null,
        ptsOffTov: null,
        secondChance: null,
        bench: benchAvg,
      });
      acc.bench.push(benchAvg);
    }
  }

  const nbaSeasonAvg: Record<ChalkboardStatKey, number | null> = {
    paint: acc.paint.length > 0 ? round1(avgNums(acc.paint)) : null,
    fastBreak: acc.fastBreak.length > 0 ? round1(avgNums(acc.fastBreak)) : null,
    ptsOffTov: acc.ptsOffTov.length > 0 ? round1(avgNums(acc.ptsOffTov)) : null,
    secondChance: acc.secondChance.length > 0 ? round1(avgNums(acc.secondChance)) : null,
    bench: acc.bench.length > 0 ? round1(avgNums(acc.bench)) : null,
  };

  return { byTeamAbbr, nbaSeasonAvg };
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
  const snap = getActiveAdvancedCoreSnapshot();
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

function summarizeTeamPlaytypesForDossier(pt: any, maxOff = 3): string {
  if (!pt) return "";
  const parts: string[] = [];
  if (Array.isArray(pt.offensive) && pt.offensive.length > 0) {
    const topOff = [...pt.offensive]
      .filter((x: any) => x?.playType && x.playType !== "Misc" && Number(x.possPct || 0) > 0)
      .sort((a: any, b: any) => Number(b.possPct || 0) - Number(a.possPct || 0))
      .slice(0, maxOff);
    if (topOff.length > 0) {
      parts.push(
        `Playtypes Of. (temporada): ${topOff
          .map(
            (x: any) =>
              `${x.playTypeLabelEs || x.playType} (${Number(x.possPct || 0).toFixed(1)}% pos, ${Number(x.ppp || 0).toFixed(2)} PPP)`
          )
          .join(" / ")}`
      );
    }
  }
  if (Array.isArray(pt.defensive) && pt.defensive.length > 0) {
    const validDef = [...pt.defensive].filter(
      (x: any) => x?.playType && x.playType !== "Misc" && Number(x.possPct || 0) >= 4
    );
    if (validDef.length >= 2) {
      const sortedByPpp = [...validDef].sort((a: any, b: any) => Number(a.ppp || 0) - Number(b.ppp || 0));
      const bestDef = sortedByPpp[0];
      const worstDef = sortedByPpp[sortedByPpp.length - 1];
      const defBits: string[] = [];
      if (bestDef) {
        defBits.push(
          `frena mejor ${bestDef.playTypeLabelEs || bestDef.playType} (${Number(bestDef.ppp || 0).toFixed(2)} PPP permitidos)`
        );
      }
      if (worstDef && worstDef.playType !== bestDef?.playType) {
        defBits.push(
          `sufre más ante ${worstDef.playTypeLabelEs || worstDef.playType} (${Number(worstDef.ppp || 0).toFixed(2)} PPP permitidos)`
        );
      }
      if (defBits.length > 0) {
        parts.push(`Defensa Playtypes (temporada): ${defBits.join("; ")}`);
      }
    }
  }
  return parts.join(" | ");
}

/**
 * Builds a concise, closed-world season DNA block (Synergy Playtypes offensive & defensive,
 * Shot Zones, and Tracking/Hustle) for an individual game matchup so single-game narratives
 * can honestly contrast season tactical identity against tonight's official scoring breakdown.
 */
export function buildTeamPlaytypesAndZonesDossierBlock(
  awayAbbr: string,
  awayName: string,
  homeAbbr: string,
  homeName: string
): { dossierBlock: string; awaySummary: string; homeSummary: string } {
  const advDna = buildAdvancedSeasonDnaLookup();
  if (!advDna.hasAny) {
    return { dossierBlock: "", awaySummary: "", homeSummary: "" };
  }

  const formatSide = (abbrRaw: string, teamName: string, roleLabel: string) => {
    const abbr = String(abbrRaw || "").toUpperCase();
    const z = advDna.zonesMap.get(abbr);
    const pt = advDna.playtypesMap.get(abbr);
    const tr = advDna.trackingMap.get(abbr);
    const hu = advDna.hustleMap.get(abbr);
    const bits: string[] = [];
    const ptStr = summarizeTeamPlaytypesForDossier(pt, 3);
    if (ptStr) bits.push(ptStr);
    if (z) {
      bits.push(
        `Zonas de tiro (temporada): Aro ${z.rimFgPct?.toFixed?.(1) ?? z.rimFgPct}% (${z.totalRimFga} FGA/p), Corner 3 ${z.corner3?.fgPct?.toFixed?.(1) ?? 0}%, Media distancia ${z.midRange?.fgPct?.toFixed?.(1) ?? 0}%`
      );
    }
    if (tr) {
      bits.push(
        `Tracking (temporada): ${tr.drives} drives/p (${tr.drivePts} PTS), C&S ${tr.catchShootFg3Pct}% T3, Pull-Up ${tr.pullUpEfgPct}% eFG`
      );
    }
    if (hu) {
      bits.push(
        `Hustle (temporada): ${hu.deflections} deflections/p, ${hu.screenAssists} screen ast (${hu.screenAstPts} PTS), ${hu.boxOuts} box outs`
      );
    }
    if (bits.length === 0) return "";
    return `- ${roleLabel} ${teamName} (${abbr}): ${bits.join(" | ")}`;
  };

  const awayLine = formatSide(awayAbbr, awayName, "VISITANTE");
  const homeLine = formatSide(homeAbbr, homeName, "LOCAL");
  const lines = [awayLine, homeLine].filter(Boolean);
  if (lines.length === 0) {
    return { dossierBlock: "", awaySummary: "", homeSummary: "" };
  }

  const buildShortProseHint = (abbrRaw: string, teamName: string) => {
    const abbr = String(abbrRaw || "").toUpperCase();
    const pt = advDna.playtypesMap.get(abbr);
    const topOff = Array.isArray(pt?.offensive)
      ? [...pt.offensive]
          .filter((x: any) => x?.playType && x.playType !== "Misc" && Number(x.possPct || 0) > 0)
          .sort((a: any, b: any) => Number(b.possPct || 0) - Number(a.possPct || 0))
          .slice(0, 2)
      : [];
    if (topOff.length === 0) return "";
    return `**${teamName}** suele basar su ataque esta temporada en ${topOff
      .map(
        (x: any) =>
          `${x.playTypeLabelEs || x.playType} (${Number(x.possPct || 0).toFixed(1)}% pos, ${Number(x.ppp || 0).toFixed(2)} PPP)`
      )
      .join(" y ")}`;
  };

  const dossierBlock = [
    `<adn_playtypes_y_zonas_temporada>`,
    `IMPORTANTE (RIGOR ANALÍTICO): Estos registros de Playtypes (Synergy), Zonas de Tiro, Tracking y Hustle son PROMEDIOS DE TEMPORADA de cada equipo, NO conteos aislados de este único partido. Úsalos para contrastar el guion habitual de cada franquicia (p. ej. si un equipo dependiente del Pick & Roll, Spot-Up o Transición logró imponer su identidad o fue frenado) frente al desglose real de anotación del partido (Pintura, Contraataque, Tras Pérdida, 2ª Oportunidad, 3PAr y AST%), dejando siempre claro cuándo hablas de tendencia de temporada y cuándo de cifras de hoy.`,
    ...lines,
    `</adn_playtypes_y_zonas_temporada>`,
  ].join("\n");

  return {
    dossierBlock,
    awaySummary: buildShortProseHint(awayAbbr, awayName),
    homeSummary: buildShortProseHint(homeAbbr, homeName),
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

      const tov = Number(sideLog?.tov ?? side.tov ?? 0);
      const oreb = Number(sideLog?.oreb ?? 0);
      const oppReb = Number(oppLog?.reb ?? opp.reb ?? 0);
      const oppOreb = Number(oppLog?.oreb ?? 0);
      const oppDreb = Math.max(0, oppReb - oppOreb);

      const fg2m = Math.max(0, fgm - fg3m);
      const fg2a = Math.max(0, fga - fg3a);
      const fg2Pct = fg2a > 0 ? round1((fg2m / fg2a) * 100) : 0;
      const fg3Pct = fg3a > 0 ? round1((fg3m / fg3a) * 100) : round1(Number(side.fg3Pct || 0));
      const fgPct = fga > 0 ? round1((fgm / fga) * 100) : 0;
      const threePointRate = fga > 0 ? round1((fg3a / fga) * 100) : 0;
      const ftRate = fga > 0 ? round1((ftm / fga) * 100) : 0;
      const astPct = fgm > 0 ? round1((ast / fgm) * 100) : 0;
      const estPoss = fga > 0 ? fga + 0.44 * fta + tov : Math.max(80, Number(m.pace || 98));
      const tovPct = round1((tov / Math.max(1, estPoss)) * 100);
      const orebPct = oreb + oppDreb > 0 ? round1((oreb / (oreb + oppDreb)) * 100) : 0;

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
        tovPct,
        orebPct,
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

  pushPairMetric("efgPct", "Tiro efectivo eFG%", (r) => (r.efgPct > 0 ? r.efgPct : null), "%", true);
  pushPairMetric("tovPct", "Pérdidas TOV%", (r) => (r.tovPct > 0 ? r.tovPct : null), "%", false);
  pushPairMetric("orebPct", "Rebote ofensivo OREB%", (r) => (r.orebPct > 0 ? r.orebPct : null), "%", true);
  pushPairMetric("ftRate", "Ratio T. Libre FTr", (r) => (r.ftRate >= 0 ? r.ftRate : null), "%", true);
  pushPairMetric("fg2Pct", "Acierto 2P%", (r) => (r.fg2Pct > 0 ? r.fg2Pct : null), "%", true);
  pushPairMetric("fg3Pct", "Acierto 3P%", (r) => (r.fg3Pct > 0 ? r.fg3Pct : null), "%", true);
  pushPairMetric("threePointRate", "Volumen 3PAr", (r) => (r.threePointRate > 0 ? r.threePointRate : null), "%", true);
  pushPairMetric("astPct", "Creación AST%", (r) => (r.astPct > 0 ? r.astPct : null), "%", true);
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

  const seasonBenchmarks = computeSeasonChalkboardBenchmarks(
    full,
    String(gd?.seasonLabel || "2026-27")
  );
  const rowsWithRot = teamNightRows.filter((r) => r.hasRotData);
  const rowsWithBreakdown = teamNightRows.filter((r) => r.hasBreakdown);
  const slateAvgByKey: Record<ChalkboardStatKey, number | undefined> = {
    paint:
      rowsWithBreakdown.length > 0
        ? round1(avgNums(rowsWithBreakdown.map((r) => Number(r.paintPts || 0))))
        : undefined,
    fastBreak:
      rowsWithBreakdown.length > 0
        ? round1(avgNums(rowsWithBreakdown.map((r) => Number(r.fastBreakPts || 0))))
        : undefined,
    ptsOffTov:
      rowsWithBreakdown.length > 0
        ? round1(avgNums(rowsWithBreakdown.map((r) => Number(r.ptsOffTov || 0))))
        : undefined,
    secondChance:
      rowsWithBreakdown.length > 0
        ? round1(avgNums(rowsWithBreakdown.map((r) => Number(r.secondChancePts || 0))))
        : undefined,
    bench:
      rowsWithRot.length > 0
        ? round1(avgNums(rowsWithRot.map((r) => Number(r.benchPts || 0))))
        : undefined,
  };

  const attachLeaderBenchmarks = (key: ChalkboardStatKey, teamAbbr: string, val: number) => {
    const abbr = String(teamAbbr || "").toUpperCase();
    const teamSeasonAvg = seasonBenchmarks.byTeamAbbr.get(abbr)?.[key] ?? null;
    const nbaSeasonAvg = seasonBenchmarks.nbaSeasonAvg[key] ?? null;
    const slateAvg = slateAvgByKey[key];
    return {
      ...(typeof slateAvg === "number" ? { slateAvg } : {}),
      ...(nbaSeasonAvg !== null ? { nbaSeasonAvg } : {}),
      ...(teamSeasonAvg !== null
        ? {
            teamSeasonAvg,
            deltaVsTeamSeason: round1(val - teamSeasonAvg),
          }
        : {}),
    };
  };

  const chalkboardLeaders: any[] = [];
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
        ...attachLeaderBenchmarks(key, top.abbr, val),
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
        ...attachLeaderBenchmarks("bench", topBench.abbr, topBench.benchPts),
      });
    }
  }

  // Build concise, grounded tactical dossier lines for Gemini & deterministic fallback
  const dossierLines: string[] = [
    `<lectura_tactica_colectiva_profunda>`,
    `OBJETIVO DEL BLOQUE 04 (PIZARRAS — EXACTAMENTE 3 PÁRRAFOS EDITORIALES COMPLEMENTARIOS Y NO REDUNDANTES): El lector YA tiene arriba las 4 tarjetas del Radar Táctico (extremos eFG%, TOV%, OREB%, FTr) y a la derecha el panel "Líderes de Pizarra Oficial" (máximos de Pintura, Contraataque, Tras Pérdida, 2ª Oportunidad y Banquillo). PROHIBIDO recitar esos 5 líderes como inventario o repetir los 4 extremos aislados; tu misión es EXPLICAR el PORQUÉ colectivo de la jornada combinando: (1) qué factores de los 4 Four Factors y del perfil de tiro/pase (2P%, 3P%, AST%) separaron de verdad a ganadores de perdedores; (2) el choque de estilos entre los Playtypes Synergy (ofensivos y defensivos de temporada) + Zonas de Tiro y el mapa real de anotación de esta noche; y (3) la brecha de profundidad entre titulares y banquillos, las mayores desviaciones frente a las medias de temporada y el desgaste back-to-back.`,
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
      `REFERENCIA LATERAL (YA VISIBLE EN EL PANEL "LÍDERES DE PIZARRA OFICIAL" — NO REPETIR COMO LISTADO, SOLO INTERPRETAR ESTILOS SI APORTA CONTEXTO): ${chalkboardLeaders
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
    // Select up to 8 standout teams across today's axes (prioritizing distinct styles and winners)
    const featuredAbbrs = new Set<string>();
    for (const r of [top3Par, top2Pt, topAstPct, topNet, topBenchTeam]) {
      if (r?.abbr) featuredAbbrs.add(r.abbr);
    }
    for (const c of chalkboardLeaders) featuredAbbrs.add(c.teamAbbr);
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
      const tonightOriginBits = [
        r.paintPts !== null ? `Pintura ${r.paintPts}` : "",
        r.fastBreakPts !== null ? `Contraat. ${r.fastBreakPts}` : "",
        r.ptsOffTov !== null ? `Tras PER ${r.ptsOffTov}` : "",
        r.secondChancePts !== null ? `2ª Op. ${r.secondChancePts}` : "",
        `3PAr ${r.threePointRate.toFixed(0)}%`,
        `AST% ${r.astPct.toFixed(0)}%`,
      ].filter(Boolean);
      parts.push(`HOY (${r.isWinner ? "W" : "L"} vs ${r.oppAbbr}): ${tonightOriginBits.join(", ")}`);
      const ptStr = summarizeTeamPlaytypesForDossier(pt, 2);
      if (ptStr) parts.push(ptStr);
      if (z) {
        parts.push(
          `Zonas (temp.): Aro ${z.rimFgPct?.toFixed?.(1) ?? z.rimFgPct}% (${z.totalRimFga} FGA/p), Corner3 ${z.corner3?.fgPct?.toFixed?.(1) ?? 0}%, Mid ${z.midRange?.fgPct?.toFixed?.(1) ?? 0}%`
        );
      }
      if (tr) {
        parts.push(
          `Tracking (temp.): ${tr.drives} drives/p, C&S ${tr.catchShootFg3Pct}% T3, PullUp ${tr.pullUpEfgPct}% eFG`
        );
      }
      if (hu) {
        parts.push(
          `Hustle (temp.): ${hu.deflections} deflections/p, ${hu.screenAssists} screen ast, ${hu.boxOuts} box outs`
        );
      }
      if (parts.length > 1) {
        dnaLines.push(`  · ${r.name} (${abbr}): ${parts.join(" | ")}`);
      }
    }
    if (dnaLines.length > 0) {
      dossierLines.push(
        `CRUCE PLAYTYPES SYNERGY + ZONAS DE TEMPORADA VS ANOTACIÓN REAL DE HOY (deja SIEMPRE claro cuándo citas identidad de temporada y cuándo ejecución de hoy):`,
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

  const mEfg = findMetric("efgPct");
  const mTov = findMetric("tovPct");
  const mOreb = findMetric("orebPct");
  const mFtr = findMetric("ftRate");
  const m2p = findMetric("fg2Pct");
  const m3p = findMetric("fg3Pct");
  const mast = findMetric("astPct");
  const mNet = findMetric("netRtg");
  const mPaint = findMetric("paintPts");
  const mFb = findMetric("fastBreakPts");
  const mTovPts = findMetric("ptsOffTov");
  const mSec = findMetric("secondChancePts");

  // Paragraph 1: Collective Four Factors (Winners vs Losers) + Shooting & Passing Architecture
  const p1Parts: string[] = [];
  if (mEfg && mTov && mOreb && mFtr) {
    p1Parts.push(
      `Al cruzar los cuatro factores en toda la cartelera, **la frontera entre ganar y perder se trazó desde la eficacia y el control de posesiones**: los vencedores combinaron ${mEfg.winnersAvg.toFixed(1)}% de eFG% (frente al ${mEfg.losersAvg.toFixed(1)}% rival) y ${mTov.winnersAvg.toFixed(1)}% de pérdidas (TOV%, por ${mTov.losersAvg.toFixed(1)}% de los derrotados), respaldados por un ${mOreb.winnersAvg.toFixed(1)}% en rebote ofensivo (OREB%, ${mOreb.losersAvg.toFixed(1)}% en perdedores) y un ${mFtr.winnersAvg.toFixed(1)}% en ratio de tiros libres (FTr, ${mFtr.losersAvg.toFixed(1)}% rival).`
    );
  }
  if (m2p && m3p && mast) {
    const topAst = [...rows].sort((a, b) => b.astPct - a.astPct)[0];
    p1Parts.push(
      `Esa brecha se sostuvo tanto en la finalización de dos puntos (${m2p.winnersAvg.toFixed(1)}% vs ${m2p.losersAvg.toFixed(1)}%) como desde el arco exterior (${m3p.winnersAvg.toFixed(1)}% vs ${m3p.losersAvg.toFixed(1)}%), con una circulación colectiva que elevó las canastas asistidas al ${mast.winnersAvg.toFixed(1)}% frente al ${mast.losersAvg.toFixed(1)}% de los derrotados${
        topAst ? ` y con **${topAst.name}** llevando su creación al ${topAst.astPct.toFixed(1)}% AST%` : ""
      }.`
    );
  }

  // Paragraph 2: Clash of Playtypes (Synergy Season DNA) & Shot Zones vs Tonight's Scoring Map (non-redundant with sidebar leaders)
  const top3Par = [...rows].sort((a, b) => b.threePointRate - a.threePointRate)[0];
  const top2Pt = [...rows].sort((a, b) => b.fg2Pct - a.fg2Pct)[0];
  const p2Parts: string[] = [];
  if (mPaint || mFb || mTovPts || mSec) {
    const originSummaryBits = [
      mPaint ? `${mPaint.winnersAvg.toFixed(1)} vs ${mPaint.losersAvg.toFixed(1)} en la pintura` : "",
      mFb ? `${mFb.winnersAvg.toFixed(1)} vs ${mFb.losersAvg.toFixed(1)} al contraataque` : "",
      mTovPts ? `${mTovPts.winnersAvg.toFixed(1)} vs ${mTovPts.losersAvg.toFixed(1)} tras pérdida` : "",
      mSec ? `${mSec.winnersAvg.toFixed(1)} vs ${mSec.losersAvg.toFixed(1)} en segunda oportunidad` : "",
    ].filter(Boolean);
    p2Parts.push(
      `En el mapa real de anotación de la noche, **los ganadores impusieron su guion físico y de transición** promediando ${originSummaryBits.join(", ")}.`
    );
  }
  const styleComparisons: string[] = [];
  if (top3Par) {
    const topPt = top3Par.playtypeProfile?.offensive
      ?.filter((x: any) => x.playType !== "Misc")
      .sort((a: any, b: any) => b.possPct - a.possPct)[0];
    const tr = top3Par.trackingProfile;
    styleComparisons.push(
      `**${top3Par.name}** estiró el campo llevando el ${top3Par.threePointRate.toFixed(1)}% de sus tiros al triple (${top3Par.fg3Pct.toFixed(1)}% T3)${
        topPt
          ? `, fiel a una identidad de temporada que destina el ${topPt.possPct.toFixed(1)}% de sus posesiones a ${topPt.playTypeLabelEs || topPt.playType} (${topPt.ppp.toFixed(2)} PPP)${
              tr ? ` con un ${tr.catchShootFg3Pct}% en Catch & Shoot exterior` : ""
            }`
          : ""
      }`
    );
  }
  if (top2Pt && (!top3Par || top2Pt.abbr !== top3Par.abbr)) {
    const topPt2 = top2Pt.playtypeProfile?.offensive
      ?.filter((x: any) => x.playType !== "Misc")
      .sort((a: any, b: any) => b.possPct - a.possPct)[0];
    const z = top2Pt.zoneProfile;
    styleComparisons.push(
      `**${top2Pt.name}** castigó dentro del arco con un ${top2Pt.fg2Pct.toFixed(1)}% en tiros de dos${
        z || topPt2
          ? ` (${[
              z ? `${z.rimFgPct}% de temporada en el aro restringido` : "",
              topPt2 ? `${topPt2.possPct.toFixed(1)}% de posesiones en ${topPt2.playTypeLabelEs || topPt2.playType}` : "",
            ]
              .filter(Boolean)
              .join(" y ")})`
          : ""
      }`
    );
  }
  if (styleComparisons.length > 0) {
    p2Parts.push(`El contraste de pizarras quedó patente cuando ${styleComparisons.join(", mientras que ")}.`);
  }

  // Paragraph 3: Rotations (Starters vs Bench), Season Deviations & Back-to-Back Impact
  const sb = tc?.startersVsBenchSummary;
  const topNetRow = [...rows].sort((a, b) => b.netRtg - a.netRtg)[0];
  const seasonWithDelta = rows.filter((r: any) => r.seasonAvgPtsFor > 0);
  const topOver = [...seasonWithDelta].sort((a, b) => b.ptsDeltaVsSeason - a.ptsDeltaVsSeason)[0];
  const topUnder = [...seasonWithDelta].sort((a, b) => a.ptsDeltaVsSeason - b.ptsDeltaVsSeason)[0];
  const b2b = tc?.b2bSplit;
  const p3Parts: string[] = [];

  if (sb) {
    p3Parts.push(
      `En la gestión de rotaciones, **la segunda unidad inclinó el pulso colectivo** con ${sb.winnersBenchPtsAvg.toFixed(1)} puntos medios de banquillo en los ganadores (${sb.winnersStarterPtsAvg.toFixed(1)} de titulares) frente a los ${sb.losersBenchPtsAvg.toFixed(1)} de los suplentes derrotados (${sb.losersStarterPtsAvg.toFixed(1)} titulares)${
        topNetRow
          ? `, dentro de una noche donde **${topNetRow.name}** firmó el techo de eficiencia neta (${topNetRow.netRtg >= 0 ? "+" : ""}${topNetRow.netRtg.toFixed(1)} NetRtg${
              mNet ? ` frente al +${mNet.winnersAvg.toFixed(1)} medio de los vencedores` : ""
            })`
          : ""
      }.`
    );
  }
  if (topOver && topUnder) {
    p3Parts.push(
      `Respecto a sus registros de la campaña, **${topOver.name}** protagonizó el mayor estirón ofensivo (${topOver.score} PTS, ${topOver.ptsDeltaVsSeason >= 0 ? "+" : ""}${topOver.ptsDeltaVsSeason.toFixed(1)} sobre su media de ${topOver.seasonAvgPtsFor.toFixed(1)}), en contraste con **${topUnder.name}** (${topUnder.score} tantos, ${topUnder.ptsDeltaVsSeason.toFixed(1)} bajo su promedio de ${topUnder.seasonAvgPtsFor.toFixed(1)}).`
    );
  }
  if (b2b) {
    p3Parts.push(
      `En el capítulo físico, los ${b2b.b2bGamesCount} equipos en back-to-back cerraron ${b2b.b2bWins}-${b2b.b2bLosses} con un NetRtg de ${b2b.b2bNetRtg >= 0 ? "+" : ""}${b2b.b2bNetRtg.toFixed(1)} frente al ${b2b.restedNetRtg >= 0 ? "+" : ""}${b2b.restedNetRtg.toFixed(1)} de los conjuntos descansados (${b2b.b2bFgPct.toFixed(1)}% vs ${b2b.restedFgPct.toFixed(1)}% TC).`
    );
  } else {
    p3Parts.push(
      `Sin equipos en back-to-back en esta cartelera, la frescura física sostuvo un ritmo medio de ${Number(gd?.pulse?.avgPace || 0).toFixed(1)} posesiones.`
    );
  }

  return [
    p1Parts.filter(Boolean).join(" "),
    p2Parts.filter(Boolean).join(" "),
    p3Parts.filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function parseEspnSummaryScoringBreakdown(
  summary: any,
  eventId: string,
  awayAbbrHint?: string,
  homeAbbrHint?: string
): any | null {
  const teams = Array.isArray(summary?.boxscore?.teams) ? summary.boxscore.teams : [];
  if (teams.length < 2) return null;

  const parseStatNum = (stats: any[], names: string[]): number => {
    for (const n of names) {
      const item = stats.find(
        (s: any) => String(s?.name || "").toLowerCase() === n.toLowerCase()
      );
      if (item && item.displayValue !== undefined) {
        const val = Number(String(item.displayValue).replace(/[^0-9.-]/g, ""));
        if (Number.isFinite(val)) return val;
      }
    }
    return 0;
  };

  // Compute exact 2nd-chance points per ESPN teamId from play-by-play
  const secondChanceByTeamId = new Map<string, number>();
  const plays = Array.isArray(summary?.plays) ? summary.plays : [];
  let activeOrebTeamId: string | null = null;
  let scoredOnOrebClock: string | null = null;
  let lastPeriod: number | null = null;

  for (const p of plays) {
    const per = Number(p?.period?.number || 0);
    if (per !== lastPeriod) {
      activeOrebTeamId = null;
      scoredOnOrebClock = null;
      lastPeriod = per;
    }
    const tid = p?.team?.id ? String(p.team.id) : null;
    const txt = String(p?.text || "").toLowerCase();
    const typeTxt = String(p?.type?.text || "").toLowerCase();
    const clock = String(p?.clock?.displayValue || "");

    if (typeTxt.includes("offensive rebound") || txt.includes("offensive rebound")) {
      activeOrebTeamId = tid;
      scoredOnOrebClock = null;
      continue;
    }
    if (
      typeTxt.includes("defensive rebound") ||
      txt.includes("defensive rebound") ||
      typeTxt.includes("turnover") ||
      txt.includes("turnover")
    ) {
      activeOrebTeamId = null;
      scoredOnOrebClock = null;
      continue;
    }

    if (p?.scoringPlay && tid && activeOrebTeamId === tid) {
      const isFt = typeTxt.includes("free throw") || txt.includes("free throw");
      if (scoredOnOrebClock !== null && clock !== scoredOnOrebClock) {
        activeOrebTeamId = null;
        scoredOnOrebClock = null;
        continue;
      }
      const pts = Number(p?.scoreValue || 0);
      if (pts > 0) {
        secondChanceByTeamId.set(tid, (secondChanceByTeamId.get(tid) || 0) + pts);
      }
      if (!isFt) {
        scoredOnOrebClock = clock;
      } else if (/\b(?:1 of 1|2 of 2|3 of 3)\b/.test(txt)) {
        activeOrebTeamId = null;
        scoredOnOrebClock = null;
      }
    } else if (
      tid &&
      activeOrebTeamId &&
      tid !== activeOrebTeamId &&
      (p?.scoringPlay || p?.shootingPlay)
    ) {
      activeOrebTeamId = null;
      scoredOnOrebClock = null;
    }
  }

  // Compute bench points per ESPN teamId from boxscore.players
  const benchPtsByTeamId = new Map<string, number>();
  const playerGroups = Array.isArray(summary?.boxscore?.players)
    ? summary.boxscore.players
    : [];
  for (const grp of playerGroups) {
    const tid = grp?.team?.id ? String(grp.team.id) : "";
    if (!tid) continue;
    const statBlock = Array.isArray(grp?.statistics) ? grp.statistics[0] : null;
    const keys: string[] = Array.isArray(statBlock?.keys)
      ? statBlock.keys
      : Array.isArray(statBlock?.names)
        ? statBlock.names
        : [];
    const ptsIdx = keys.findIndex((k) => /^(?:pts|points)$/i.test(String(k || "")));
    const athletes = Array.isArray(statBlock?.athletes) ? statBlock.athletes : [];
    if (ptsIdx >= 0 && athletes.length > 0) {
      let benchSum = 0;
      for (const a of athletes) {
        if (a?.starter || a?.didNotPlay) continue;
        const rawPts = Array.isArray(a?.stats) ? a.stats[ptsIdx] : undefined;
        const ptsVal = Number(rawPts);
        if (Number.isFinite(ptsVal) && ptsVal > 0) benchSum += ptsVal;
      }
      benchPtsByTeamId.set(tid, benchSum);
    }
  }

  // Quarter linescores from header.competitions[0].competitors
  const periodsByTeamId = new Map<string, Array<{ period: number; score: number }>>();
  const headerComps = Array.isArray(summary?.header?.competitions?.[0]?.competitors)
    ? summary.header.competitions[0].competitors
    : [];
  for (const hc of headerComps) {
    const tid = hc?.id ? String(hc.id) : hc?.team?.id ? String(hc.team.id) : "";
    if (!tid || !Array.isArray(hc?.linescores)) continue;
    const periods = hc.linescores
      .map((ls: any, idx: number) => ({
        period: idx + 1,
        score: Number(ls?.displayValue ?? ls?.value ?? 0),
      }))
      .filter((p: any) => Number.isFinite(p.score));
    if (periods.length > 0) periodsByTeamId.set(tid, periods);
  }

  const buildSide = (teamEntry: any, abbrFallback?: string) => {
    const tid = teamEntry?.team?.id ? String(teamEntry.team.id) : "";
    const stats = Array.isArray(teamEntry?.statistics) ? teamEntry.statistics : [];
    const rawAbbr = normalizeEspnTeamAbbr(String(teamEntry?.team?.abbreviation || ""));
    const abbr = String(abbrFallback || rawAbbr || "").toUpperCase();
    const paintPts = parseStatNum(stats, ["pointsInPaint"]);
    const fastBreakPts = parseStatNum(stats, ["fastBreakPoints"]);
    const ptsOffTov = parseStatNum(stats, ["turnoverPoints"]);
    const secondChancePts = tid ? secondChanceByTeamId.get(tid) ?? 0 : 0;
    const benchPts = tid ? benchPtsByTeamId.get(tid) ?? 0 : 0;
    const biggestLead = parseStatNum(stats, ["largestLead"]);
    const leadChanges = parseStatNum(stats, ["leadChanges"]);
    return {
      abbr,
      paintPts,
      paintMade: 0,
      paintAtt: 0,
      fastBreakPts,
      ptsOffTov,
      secondChancePts,
      benchPts,
      biggestLead,
      biggestRun: 0,
      leadChanges,
      timesTied: 0,
      periods: tid ? periodsByTeamId.get(tid) ?? [] : [],
      cdnPlayers: [],
    };
  };

  const awayEntry =
    teams.find((t: any) => String(t?.homeAway || "").toLowerCase() === "away") || teams[0];
  const homeEntry =
    teams.find((t: any) => String(t?.homeAway || "").toLowerCase() === "home") || teams[1];
  if (!awayEntry || !homeEntry) return null;

  const away = buildSide(awayEntry, awayAbbrHint);
  const home = buildSide(homeEntry, homeAbbrHint);
  const hasRealBreakdown =
    away.paintPts + home.paintPts + away.fastBreakPts + home.fastBreakPts + away.ptsOffTov + home.ptsOffTov > 0;
  if (!hasRealBreakdown) return null;

  return {
    eventId: String(eventId || "").trim(),
    away,
    home,
    leadChanges: Math.max(away.leadChanges, home.leadChanges),
    timesTied: 0,
    source: "espn_summary",
  };
}

export function hydrateChalkboardLeaderBenchmarks<T>(
  payload: T,
  gd: any,
  full: any,
  breakdownByEventId?: Map<string, any> | null
): T {
  if (!payload || typeof payload !== "object") return payload;
  const p: any = payload;
  const rawLeaders = Array.isArray(p?.tacticalCollective?.chalkboardLeaders)
    ? p.tacticalCollective.chalkboardLeaders
    : [];
  if (rawLeaders.length === 0 && (!breakdownByEventId || breakdownByEventId.size === 0)) {
    return payload;
  }

  const canonicalOrder: ChalkboardStatKey[] = [
    "paint",
    "fastBreak",
    "ptsOffTov",
    "secondChance",
    "bench",
  ];
  const existingByKey = new Map<string, any>();
  for (const l of rawLeaders) {
    if (l?.key) existingByKey.set(String(l.key), l);
  }
  const hasMissingOfficialLeaders = (
    ["paint", "fastBreak", "ptsOffTov", "secondChance"] as ChalkboardStatKey[]
  ).some((k) => !existingByKey.has(k));

  const needsHydration =
    hasMissingOfficialLeaders ||
    rawLeaders.some(
      (l: any) =>
        typeof l?.teamSeasonAvg !== "number" ||
        typeof l?.nbaSeasonAvg !== "number" ||
        typeof l?.slateAvg !== "number"
    );
  if (!needsHydration) return payload;

  const seasonLabel = String(gd?.seasonLabel || p?.seasonLabel || "2026-27");
  const seasonBenchmarks = computeSeasonChalkboardBenchmarks(full, seasonLabel);
  const allPlayers = Array.isArray(full?.allPlayers) ? full.allPlayers : [];

  const paintVals: number[] = [];
  const fbVals: number[] = [];
  const tovVals: number[] = [];
  const secVals: number[] = [];
  const benchVals: number[] = [];
  const rowsWithBreakdown: any[] = [];

  for (const m of gd?.matchups || []) {
    const ob = breakdownByEventId?.get(String(m?.eventId || ""));
    const matchupLabel = `${m?.away?.abbr || ""} ${m?.away?.score ?? 0}-${m?.home?.score ?? 0} ${m?.home?.abbr || ""}`;
    for (const [side, isAway] of [
      [m?.away, true],
      [m?.home, false],
    ] as const) {
      if (!side?.abbr) continue;
      const abbr = String(side.abbr).toUpperCase();
      const score = Number(side.score || 0);
      const oppScore = Number((isAway ? m?.home?.score : m?.away?.score) || 0);
      let bd: any = null;
      if (ob?.away && ob?.home) {
        if (String(ob.away.abbr || "").toUpperCase() === abbr) bd = ob.away;
        else if (String(ob.home.abbr || "").toUpperCase() === abbr) bd = ob.home;
        else bd = isAway ? ob.away : ob.home;
      }
      const rotSplit = resolveStartersVsBenchForSide(
        allPlayers,
        String(m.eventId || ""),
        String(gd?.selectedDate || p?.date || ""),
        abbr,
        score,
        bd ? Number(bd.benchPts) : null
      );
      if (rotSplit.hasData) {
        benchVals.push(rotSplit.benchPts);
      }
      if (bd) {
        const paintPts = Number(bd.paintPts || 0);
        const fastBreakPts = Number(bd.fastBreakPts || 0);
        const ptsOffTov = Number(bd.ptsOffTov || 0);
        const secondChancePts = Number(bd.secondChancePts || 0);
        paintVals.push(paintPts);
        fbVals.push(fastBreakPts);
        tovVals.push(ptsOffTov);
        secVals.push(secondChancePts);
        const estPace = Number(m?.pace || side?.pace || 98);
        rowsWithBreakdown.push({
          abbr,
          shortName: String(side.shortName || side.name || abbr),
          score,
          isWinner: score > oppScore,
          pace: Number.isFinite(estPace) && estPace > 0 ? estPace : 98,
          paintPts,
          paintMade: Number(bd.paintMade || 0),
          paintAtt: Number(bd.paintAtt || 0),
          fastBreakPts,
          ptsOffTov,
          secondChancePts,
          benchPts: rotSplit.hasData ? rotSplit.benchPts : Number(bd.benchPts || 0),
          starterPts: rotSplit.hasData ? rotSplit.starterPts : Math.max(0, score - Number(bd.benchPts || 0)),
          benchSharePct:
            rotSplit.hasData
              ? rotSplit.benchSharePct
              : score > 0
                ? round1((Number(bd.benchPts || 0) / score) * 100)
                : 0,
          matchupLabel,
          eventId: String(m.eventId || ""),
        });
      }
    }
  }

  const slateAvgByKey: Record<ChalkboardStatKey, number | undefined> = {
    paint: paintVals.length > 0 ? round1(avgNums(paintVals)) : undefined,
    fastBreak: fbVals.length > 0 ? round1(avgNums(fbVals)) : undefined,
    ptsOffTov: tovVals.length > 0 ? round1(avgNums(tovVals)) : undefined,
    secondChance: secVals.length > 0 ? round1(avgNums(secVals)) : undefined,
    bench: benchVals.length > 0 ? round1(avgNums(benchVals)) : undefined,
  };

  // Backfill any missing official breakdown leaders (e.g., cached Vercel chronicle that only had "bench")
  if (hasMissingOfficialLeaders && rowsWithBreakdown.length > 0) {
    const pickMissing = (
      key: ChalkboardStatKey,
      label: string,
      field: string,
      detailFn: (r: any) => string
    ) => {
      if (existingByKey.has(key)) return;
      const top = [...rowsWithBreakdown].sort(
        (a, b) => Number(b[field] || 0) - Number(a[field] || 0) || b.score - a.score
      )[0];
      if (!top) return;
      const val = Number(top[field] || 0);
      if (val <= 0) return;
      const sharePct = top.score > 0 ? round1((val / top.score) * 100) : undefined;
      existingByKey.set(key, {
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

    pickMissing("paint", "Puntos en la Pintura", "paintPts", (r) =>
      r.paintAtt > 0
        ? `${r.paintMade}/${r.paintAtt} en pintura (${r.score > 0 ? Math.round((r.paintPts / r.score) * 100) : 0}% de sus pts)`
        : `${r.score > 0 ? Math.round((r.paintPts / r.score) * 100) : 0}% del total del equipo`
    );
    pickMissing("fastBreak", "Contraataque", "fastBreakPts", (r) =>
      `Pace ${r.pace.toFixed(1)} · ${r.isWinner ? "Victoria" : "Derrota"}`
    );
    pickMissing("ptsOffTov", "Tras Pérdida", "ptsOffTov", (r) =>
      `${r.score > 0 ? Math.round((r.ptsOffTov / r.score) * 100) : 0}% de su anotación`
    );
    pickMissing("secondChance", "2ª Oportunidad", "secondChancePts", (r) =>
      `${r.score > 0 ? Math.round((r.secondChancePts / r.score) * 100) : 0}% de su anotación`
    );
    pickMissing("bench", "Banquillo", "benchPts", (r) =>
      `${r.benchSharePct.toFixed(0)}% del marcador (${r.starterPts} titulares)`
    );
  }

  const orderedLeaders: any[] = [];
  for (const key of canonicalOrder) {
    const found = existingByKey.get(key);
    if (found) orderedLeaders.push(found);
  }
  for (const l of rawLeaders) {
    if (l?.key && !canonicalOrder.includes(l.key)) {
      orderedLeaders.push(l);
    }
  }

  const hydratedLeaders = orderedLeaders.map((leader: any) => {
    const key = leader?.key as ChalkboardStatKey | undefined;
    if (!key || !(key in slateAvgByKey)) return leader;
    const abbr = String(leader?.teamAbbr || "").toUpperCase();
    const val = Number(leader?.value || 0);
    const teamSeasonAvg =
      typeof leader?.teamSeasonAvg === "number"
        ? leader.teamSeasonAvg
        : seasonBenchmarks.byTeamAbbr.get(abbr)?.[key] ?? null;
    const nbaSeasonAvg =
      typeof leader?.nbaSeasonAvg === "number"
        ? leader.nbaSeasonAvg
        : seasonBenchmarks.nbaSeasonAvg[key] ?? null;
    const slateAvg =
      typeof leader?.slateAvg === "number" ? leader.slateAvg : slateAvgByKey[key];

    return {
      ...leader,
      ...(typeof slateAvg === "number" ? { slateAvg } : {}),
      ...(nbaSeasonAvg !== null ? { nbaSeasonAvg } : {}),
      ...(teamSeasonAvg !== null
        ? {
            teamSeasonAvg,
            deltaVsTeamSeason:
              typeof leader?.deltaVsTeamSeason === "number"
                ? leader.deltaVsTeamSeason
                : round1(val - teamSeasonAvg),
          }
        : {}),
    };
  });

  return {
    ...p,
    tacticalCollective: {
      ...(p.tacticalCollective || {}),
      chalkboardLeaders: hydratedLeaders,
    },
  } as T;
}
