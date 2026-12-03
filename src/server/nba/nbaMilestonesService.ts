// @ts-nocheck
import {
  __name,
  getPlayerBiosMap,
  meanNums,
  round1,
  round2,
} from "./nbaCoreUtils.ts";
import { getFullLeagueMemory } from "./nbaDatasetAndBootstrap.ts";

let cachedMilestones = null;
async function getMilestonesPayload(forceRefresh = false) {
  if (!forceRefresh && cachedMilestones && cachedMilestones.expiresAt > Date.now()) {
    return cachedMilestones.payload;
  }
  const full = await getFullLeagueMemory(forceRefresh);
  const t27 = [...full.s2027.teamsByAbbr.values()];
  const t26 = [...full.s2026.teamsByAbbr.values()];
  const p27 = [...full.s2027.playersById.values()];
  const p26 = [...full.s2026.playersById.values()];
  const avgGp27 = Math.max(1, Math.round(meanNums(t27.map((t) => t.games.length))));
  const buildGlobalSnap = __name((label, teamsList, maxGamesChrono) => {
    const allLogs = [];
    for (const tm of teamsList) {
      const chrono = [...tm.games].reverse();
      const slice = maxGamesChrono ? chrono.slice(0, maxGamesChrono) : chrono;
      allLogs.push(...slice);
    }
    const homeLogs = allLogs.filter((g) => g.isHome);
    const gamesCount = homeLogs.length;
    const avgPtsPaint = round1(meanNums(teamsList.map((t) => t.advanced?.ptsPaint || 0).filter((v) => v > 0)) || 48.4);
    const avgPts2nd = round1(meanNums(teamsList.map((t) => t.advanced?.pts2ndChance || 0).filter((v) => v > 0)) || 14.1);
    const avgPtsFb = round1(meanNums(teamsList.map((t) => t.advanced?.ptsFastBreak || 0).filter((v) => v > 0)) || 15.2);
    return { seasonLabel: label, gamesCount, avgTeamPoints: round1(meanNums(allLogs.map((g) => g.pointsFor))), avgTotalGamePoints: round1(meanNums(homeLogs.map((g) => g.totalPoints))), avgMargin: round1(meanNums(homeLogs.map((g) => Math.abs(g.differential)))), homeWinPct: gamesCount > 0 ? round1(homeLogs.filter((g) => g.result === "W").length / gamesCount * 100) : 54, closeGamesPct: gamesCount > 0 ? round1(homeLogs.filter((g) => Math.abs(g.differential) <= 5).length / gamesCount * 100) : 28, blowoutGamesPct: gamesCount > 0 ? round1(homeLogs.filter((g) => Math.abs(g.differential) >= 15).length / gamesCount * 100) : 31, avgTeam3PM: round1(meanNums(allLogs.map((g) => g.fg3m))), avgTeam3Pct: round1(meanNums(allLogs.map((g) => g.fg3Pct))), avgTeamORB: round1(meanNums(allLogs.map((g) => g.oreb))), avgTeamREB: round1(meanNums(allLogs.map((g) => g.reb))), avgTeamAST: round1(meanNums(allLogs.map((g) => g.ast))), avgPace: round1(meanNums(allLogs.map((g) => g.pace))), avgOffRtg: round1(meanNums(allLogs.map((g) => g.offRtg))), avgEfgPct: round1(meanNums(allLogs.map((g) => g.efgPct))), avgTsPct: round1(meanNums(allLogs.map((g) => g.tsPct))), avgOrebPct: round1(meanNums(allLogs.map((g) => g.orebPct))), avgTovPct: round1(meanNums(allLogs.map((g) => g.tovPct))), avgPtsPaint, avgPts2ndChance: avgPts2nd, avgPtsFastBreak: avgPtsFb };
  }, "buildGlobalSnap");
  const sampleDates26 = [];
  for (const tm of t26) {
    const chrono = [...tm.games].reverse();
    if (chrono.length > 0) {
      const idx = Math.min(chrono.length - 1, avgGp27 - 1);
      sampleDates26.push(chrono[idx].date);
    }
  }
  sampleDates26.sort();
  const openingCutoff26 = sampleDates26[Math.floor(sampleDates26.length / 2)] || "2025-11-05";
  const pickBestPlayerGame = __name((pool, getter, opts) => {
    let best = null;
    let bestTieBreak = -Infinity;
    const dec = opts?.decimals ?? 1;
    const roundFn = dec >= 2 ? round2 : round1;
    for (const p of pool) {
      for (const g of p.games) {
        if (opts?.maxDate && g.date > opts.maxDate) continue;
        if (opts?.qualifies && !opts.qualifies(g)) continue;
        const rawVal = getter(g);
        if (!Number.isFinite(rawVal)) continue;
        const val = dec === 0 ? Math.round(rawVal) : roundFn(rawVal);
        const tie = g.gameScore;
        const isBetter = !best ? true : opts?.lowerIsBetter ? val < best.value || val === best.value && tie > bestTieBreak : val > best.value || val === best.value && tie > bestTieBreak;
        if (isBetter) {
          bestTieBreak = tie;
          const gameTeamAbbr = g.teamAbbr || p.teamAbbr;
          const extra = opts?.extraContext ? opts.extraContext(g) : "";
          best = { entityId: p.id, entityName: p.name, teamAbbr: gameTeamAbbr, value: val, context: `${g.isHome ? "vs" : "@"} ${g.opponentAbbr} (${g.result}${g.scoreDisplay ? ` ${g.scoreDisplay}` : ""})${extra ? ` \xB7 ${extra}` : ""}`, date: g.date };
        }
      }
    }
    return best;
  }, "pickBestPlayerGame");
  const pickBestTeamGame = __name((pool, getter, opts) => {
    let best = null;
    let bestTieBreak = -Infinity;
    const dec = opts?.decimals ?? 1;
    const roundFn = dec >= 2 ? round2 : round1;
    for (const t of pool) {
      for (const g of t.games) {
        if (opts?.maxDate && g.date > opts.maxDate) continue;
        if (opts?.qualifies && !opts.qualifies(g)) continue;
        const rawVal = getter(g);
        if (!Number.isFinite(rawVal)) continue;
        const val = dec === 0 ? Math.round(rawVal) : roundFn(rawVal);
        const tie = g.differential;
        const isBetter = !best ? true : opts?.lowerIsBetter ? val < best.value || val === best.value && tie > bestTieBreak : val > best.value || val === best.value && tie > bestTieBreak;
        if (isBetter) {
          bestTieBreak = tie;
          const extra = opts?.extraContext ? opts.extraContext(g) : "";
          best = { entityId: t.id, entityName: t.name, teamAbbr: t.abbreviation, value: val, context: `${g.isHome ? "vs" : "@"} ${g.opponentAbbr} (${g.pointsFor}-${g.pointsAgainst})${extra ? ` \xB7 ${extra}` : ""}`, date: g.date };
        }
      }
    }
    return best;
  }, "pickBestTeamGame");
  const makePlayerSG = __name((metricId, metricLabel, subGroup, unit, getter, opts) => {
    const decimals = opts?.decimals ?? 0;
    return { metricId, metricLabel, category: "player", subGroup, unit, decimals, lowerIsBetter: opts?.lowerIsBetter, current2027: pickBestPlayerGame(p27, getter, { ...opts, decimals }), prev2026Full: pickBestPlayerGame(p26, getter, { ...opts, decimals }), prev2026Opening: pickBestPlayerGame(p26, getter, { ...opts, decimals, maxDate: openingCutoff26 }) };
  }, "makePlayerSG");
  const makeTeamSG = __name((metricId, metricLabel, subGroup, unit, getter, opts) => {
    const decimals = opts?.decimals ?? 0;
    return { metricId, metricLabel, category: "team", subGroup, unit, decimals, lowerIsBetter: opts?.lowerIsBetter, current2027: pickBestTeamGame(t27, getter, { ...opts, decimals }), prev2026Full: pickBestTeamGame(t26, getter, { ...opts, decimals }), prev2026Opening: pickBestTeamGame(t26, getter, { ...opts, decimals, maxDate: openingCutoff26 }) };
  }, "makeTeamSG");
  const singleGameRecords = [makePlayerSG("sg-player-pts", "M\xE1xima anotaci\xF3n individual en un partido", "scoring", "PTS", (g) => g.points), makePlayerSG("sg-player-fgm", "M\xE1s tiros de campo anotados por un jugador", "scoring", "TCM", (g) => g.fgm, { extraContext: __name((g) => `${g.fgm}/${g.fga} TC`, "extraContext") }), makePlayerSG("sg-player-fga", "M\xE1s tiros de campo intentados por un jugador", "scoring", "TCI", (g) => g.fga, { extraContext: __name((g) => `${g.fgm}/${g.fga} TC`, "extraContext") }), makePlayerSG("sg-player-fg2m", "M\xE1s canastas de 2 puntos anotadas en una noche", "scoring", "T2M", (g) => Math.max(0, g.fgm - g.fg3m), { extraContext: __name((g) => `${Math.max(0, g.fgm - g.fg3m)}/${Math.max(0, g.fga - g.fg3a)} T2`, "extraContext") }), makePlayerSG("sg-player-3pm", "M\xE1s triples anotados por un jugador en un partido", "scoring", "3PM", (g) => g.fg3m, { extraContext: __name((g) => `${g.fg3m}/${g.fg3a} T3`, "extraContext") }), makePlayerSG("sg-player-3pa", "M\xE1s triples intentados por un jugador en una noche", "scoring", "3PA", (g) => g.fg3a, { extraContext: __name((g) => `${g.fg3m}/${g.fg3a} T3`, "extraContext") }), makePlayerSG("sg-player-ftm", "M\xE1s tiros libres anotados por un jugador", "scoring", "TLM", (g) => g.ftm, { extraContext: __name((g) => `${g.ftm}/${g.fta} TL`, "extraContext") }), makePlayerSG("sg-player-fta", "M\xE1s tiros libres intentados por un jugador", "scoring", "TLI", (g) => g.fta, { extraContext: __name((g) => `${g.ftm}/${g.fta} TL`, "extraContext") }), makePlayerSG("sg-player-ft-perfect", "M\xE1s tiros libres encestados sin fallo (100% TL)", "scoring", "TLM", (g) => g.ftm, { qualifies: __name((g) => g.fta >= 8 && g.ftm === g.fta, "qualifies"), extraContext: __name((g) => `${g.ftm}/${g.fta} TL`, "extraContext") }), makePlayerSG("sg-player-fgpct", "Mejor % en tiros de campo en una noche (m\xEDn. 12 TCI)", "scoring", "%", (g) => g.fgPct, { decimals: 1, qualifies: __name((g) => g.fga >= 12, "qualifies"), extraContext: __name((g) => `${g.fgm}/${g.fga} TC`, "extraContext") }), makePlayerSG("sg-player-3ppct", "Mejor % en triples en una noche (m\xEDn. 7 intentos)", "scoring", "%", (g) => g.fg3Pct, { decimals: 1, qualifies: __name((g) => g.fg3a >= 7, "qualifies"), extraContext: __name((g) => `${g.fg3m}/${g.fg3a} T3`, "extraContext") }), makePlayerSG("sg-player-ts", "Mayor eficiencia True Shooting en una noche (m\xEDn. 20 PTS)", "scoring", "%", (g) => g.tsPct, { decimals: 1, qualifies: __name((g) => g.points >= 20 && g.fga >= 8, "qualifies"), extraContext: __name((g) => `${g.points} PTS`, "extraContext") }), makePlayerSG("sg-player-efg", "Mayor tiro efectivo eFG% individual (m\xEDn. 12 TCI)", "scoring", "%", (g) => g.efgPct, { decimals: 1, qualifies: __name((g) => g.fga >= 12, "qualifies"), extraContext: __name((g) => `${g.fgm}/${g.fga} TC`, "extraContext") }), makePlayerSG("sg-player-reb", "M\xE1ximos rebotes totales individuales en una noche", "playmaking_reb", "REB", (g) => g.rebounds, { extraContext: __name((g) => `${g.oreb} OR + ${g.dreb} DR`, "extraContext") }), makePlayerSG("sg-player-oreb", "M\xE1ximos rebotes ofensivos individuales en un partido", "playmaking_reb", "OR", (g) => g.oreb), makePlayerSG("sg-player-dreb", "M\xE1ximos rebotes defensivos individuales en un partido", "playmaking_reb", "DR", (g) => g.dreb), makePlayerSG("sg-player-ast", "M\xE1ximas asistencias repartidas en un partido", "playmaking_reb", "AST", (g) => g.assists, { extraContext: __name((g) => `${g.turnovers} PER`, "extraContext") }), makePlayerSG("sg-player-ast-notov", "M\xE1s asistencias repartidas sin ninguna p\xE9rdida (0 PER)", "playmaking_reb", "AST", (g) => g.assists, { qualifies: __name((g) => g.turnovers === 0 && g.assists >= 6, "qualifies"), extraContext: __name(() => "0 p\xE9rdidas", "extraContext") }), makePlayerSG("sg-player-pra", "Mayor producci\xF3n combinada PRA (PTS+REB+AST)", "playmaking_reb", "PRA", (g) => g.pra, { extraContext: __name((g) => `${g.points}+${g.rebounds}+${g.assists}`, "extraContext") }), makePlayerSG("sg-player-stl", "M\xE1s robos de bal\xF3n individuales en un partido", "defense", "ROB", (g) => g.steals), makePlayerSG("sg-player-blk", "M\xE1s tapones colocados por un jugador en una noche", "defense", "TAP", (g) => g.blocks), makePlayerSG("sg-player-stocks", "M\xE1s acciones defensivas Stocks (Robos + Tapones)", "defense", "STK", (g) => g.stocks, { extraContext: __name((g) => `${g.steals} ROB + ${g.blocks} TAP`, "extraContext") }), makePlayerSG("sg-player-tov", "M\xE1s p\xE9rdidas cometidas por un jugador en una noche", "defense", "PER", (g) => g.turnovers), makePlayerSG("sg-player-gmsc", "Mayor Valoraci\xF3n Hollinger (Game Score) en una noche", "impact", "GmSc", (g) => g.gameScore, { decimals: 1, extraContext: __name((g) => `${g.points}p/${g.rebounds}r/${g.assists}a`, "extraContext") }), makePlayerSG("sg-player-pm", "Mejor impacto M\xE1s/Menos (+/-) individual en pista", "impact", "+/-", (g) => g.plusMinus), makePlayerSG("sg-player-usg", "Mayor Uso Ofensivo (USG%) en una noche (m\xEDn. 20 MIN)", "impact", "%", (g) => g.usgEst, { decimals: 1, qualifies: __name((g) => g.minutes >= 20, "qualifies"), extraContext: __name((g) => `${g.fga} TCI`, "extraContext") }), makePlayerSG("sg-player-min", "M\xE1s minutos disputados por un jugador en un partido", "impact", "MIN", (g) => g.minutes, { decimals: 1 }), makeTeamSG("sg-team-pts", "M\xE1xima anotaci\xF3n colectiva de un equipo", "scoring", "PTS", (g) => g.pointsFor), makeTeamSG("sg-team-total", "Partido con mayor marcador combinado (ambos equipos)", "scoring", "PTS", (g) => g.totalPoints, { qualifies: __name((g) => g.result === "W", "qualifies") }), makeTeamSG("sg-team-fgm", "M\xE1s tiros de campo anotados por un equipo", "scoring", "TCM", (g) => g.fgm, { extraContext: __name((g) => `${g.fgm}/${g.fga} TC`, "extraContext") }), makeTeamSG("sg-team-fgpct", "Mejor % de tiro de campo colectivo en un partido", "scoring", "%", (g) => g.fgPct, { decimals: 1, extraContext: __name((g) => `${g.fgm}/${g.fga} TC`, "extraContext") }), makeTeamSG("sg-team-3pm", "M\xE1s triples anotados por un equipo en una noche", "scoring", "3PM", (g) => g.fg3m, { extraContext: __name((g) => `${g.fg3m}/${g.fg3a} T3`, "extraContext") }), makeTeamSG("sg-team-3pa", "M\xE1s triples intentados por un equipo en una noche", "scoring", "3PA", (g) => g.fg3a, { extraContext: __name((g) => `${g.fg3m}/${g.fg3a} T3`, "extraContext") }), makeTeamSG("sg-team-3ppct", "Mejor % en triples colectivo (m\xEDn. 25 intentos)", "scoring", "%", (g) => g.fg3Pct, { decimals: 1, qualifies: __name((g) => g.fg3a >= 25, "qualifies"), extraContext: __name((g) => `${g.fg3m}/${g.fg3a} T3`, "extraContext") }), makeTeamSG("sg-team-ftm", "M\xE1s tiros libres anotados por un equipo", "scoring", "TLM", (g) => g.ftm, { extraContext: __name((g) => `${g.ftm}/${g.fta} TL`, "extraContext") }), makeTeamSG("sg-team-efg", "Mayor Tiro Efectivo (eFG%) colectivo en una noche", "scoring", "%", (g) => g.efgPct, { decimals: 1 }), makeTeamSG("sg-team-ts", "Mayor True Shooting (TS%) colectivo en una noche", "scoring", "%", (g) => g.tsPct, { decimals: 1 }), makeTeamSG("sg-team-reb", "M\xE1s rebotes totales capturados por un equipo", "playmaking_reb", "REB", (g) => g.reb, { extraContext: __name((g) => `${g.oreb} OR + ${g.dreb} DR`, "extraContext") }), makeTeamSG("sg-team-oreb", "M\xE1s rebotes ofensivos de un equipo en una noche", "playmaking_reb", "OR", (g) => g.oreb), makeTeamSG("sg-team-dreb", "M\xE1s rebotes defensivos de un equipo en una noche", "playmaking_reb", "DR", (g) => g.dreb), makeTeamSG("sg-team-ast", "M\xE1s asistencias colectivas repartidas en un partido", "playmaking_reb", "AST", (g) => g.ast), makeTeamSG("sg-team-stl", "M\xE1s robos de bal\xF3n colectivos en un partido", "defense", "ROB", (g) => g.stl), makeTeamSG("sg-team-blk", "M\xE1s tapones colectivos en un partido", "defense", "TAP", (g) => g.blk), makeTeamSG("sg-team-stocks", "M\xE1s robos + tapones colectivos en una noche", "defense", "STK", (g) => g.stl + g.blk, { extraContext: __name((g) => `${g.stl} ROB + ${g.blk} TAP`, "extraContext") }), makeTeamSG("sg-team-opp-pts-low", "Menor anotaci\xF3n permitida al rival en un partido", "defense", "PTS", (g) => g.pointsAgainst, { lowerIsBetter: true, qualifies: __name((g) => g.pointsAgainst > 50, "qualifies") }), makeTeamSG("sg-team-tov-low", "Menos p\xE9rdidas cometidas por un equipo en un partido", "defense", "PER", (g) => g.tov, { lowerIsBetter: true }), makeTeamSG("sg-team-defrtg", "Mejor Eficiencia Defensiva (DefRtg) en una noche", "defense", "RTG", (g) => g.defRtg, { decimals: 1, lowerIsBetter: true, qualifies: __name((g) => g.defRtg > 60, "qualifies") }), makeTeamSG("sg-team-margin", "Mayor diferencia de puntos lograda en una victoria", "impact", "PTS", (g) => g.differential), makeTeamSG("sg-team-offrtg", "Mejor Eficiencia Ofensiva (OffRtg) en una noche", "impact", "RTG", (g) => g.offRtg, { decimals: 1 }), makeTeamSG("sg-team-netrtg", "Mayor Dominio Neto (NetRtg) en un partido", "impact", "RTG", (g) => g.netRtg, { decimals: 1 }), makeTeamSG("sg-team-pace", "Partido disputado a mayor ritmo de posesiones (Pace)", "impact", "POS", (g) => g.pace, { decimals: 1, qualifies: __name((g) => g.result === "W", "qualifies") })];
  const resolvePlayerSliceTeam = __name((slice, fallbackAbbr) => {
    const primary = slice[0]?.teamAbbr || fallbackAbbr;
    const chrono = [...slice].reverse();
    const seen = [];
    for (const g of chrono) {
      const ab = g.teamAbbr || fallbackAbbr;
      if (ab && !seen.includes(ab)) seen.push(ab);
    }
    return { teamAbbr: primary, stintNote: seen.length > 1 ? `${seen.join("/")} \xB7 ` : "" };
  }, "resolvePlayerSliceTeam");
  const countDoubleDoubles = __name((gs) => gs.reduce((acc, g) => {
    let tens = 0;
    if (g.points >= 10) tens++;
    if (g.rebounds >= 10) tens++;
    if (g.assists >= 10) tens++;
    if (g.steals >= 10) tens++;
    if (g.blocks >= 10) tens++;
    return acc + (tens >= 2 ? 1 : 0);
  }, 0), "countDoubleDoubles");
  const countTripleDoubles = __name((gs) => gs.reduce((acc, g) => {
    return acc + (g.points >= 10 && g.rebounds >= 10 && g.assists >= 10 ? 1 : 0);
  }, 0), "countTripleDoubles");
  const avgGp26 = Math.max(1, Math.round(meanNums(t26.map((t) => t.games.length))));
  const minGp27 = Math.max(2, Math.min(45, Math.floor(avgGp27 * 0.55)));
  const minGp26Full = Math.max(10, Math.min(45, Math.floor(avgGp26 * 0.55)));
  const minGp26Open = Math.max(2, Math.min(45, Math.floor(avgGp27 * 0.55)));
  const pickPlayerSliceLeader = __name((pool, minGames, getter, opts) => {
    const minMin = opts?.minMinutesAvg ?? (opts?.isTotal ? 0 : 16);
    const dec = opts?.decimals ?? 1;
    const roundFn = dec >= 2 ? round2 : dec === 0 ? Math.round : round1;
    let best = null;
    let bestTie = -Infinity;
    for (const p of pool) {
      const slice = opts?.maxDate ? p.games.filter((g) => g.date <= opts.maxDate) : p.games;
      if (slice.length < minGames) continue;
      if (minMin > 0 && meanNums(slice.map((g) => g.minutes)) < minMin) continue;
      const rawVal = getter(slice, p);
      if (rawVal === null || !Number.isFinite(rawVal)) continue;
      const val = roundFn(rawVal);
      if (opts?.isTotal && val <= 0) continue;
      const tie = slice.length;
      const isBetter = !best ? true : opts?.lowerIsBetter ? val < best.value || val === best.value && tie > bestTie : val > best.value || val === best.value && tie > bestTie;
      if (isBetter) {
        bestTie = tie;
        const { teamAbbr, stintNote } = resolvePlayerSliceTeam(slice, p.teamAbbr);
        const extra = opts?.extraSecondary ? opts.extraSecondary(slice, p) : "";
        best = { entityId: p.id, entityName: p.name, teamAbbr, value: val, secondaryLabel: `${stintNote}${slice.length} PJ${extra ? ` \xB7 ${extra}` : ""}` };
      }
    }
    return best;
  }, "pickPlayerSliceLeader");
  const makePlayerSL = __name((metricId, metricLabel, group, unit, decimals, getter, opts) => {
    const isTotal = Boolean(opts?.isCumulativeTotal);
    return { metricId, metricLabel, group, entityType: "player", unit, decimals, isCumulativeTotal: isTotal, lowerIsBetter: opts?.lowerIsBetter, current2027: pickPlayerSliceLeader(p27, isTotal ? 1 : minGp27, getter, { decimals, minMinutesAvg: opts?.minMinutesAvg, lowerIsBetter: opts?.lowerIsBetter, isTotal, extraSecondary: opts?.extraSecondary }), prev2026Full: pickPlayerSliceLeader(p26, isTotal ? 1 : minGp26Full, getter, { decimals, minMinutesAvg: opts?.minMinutesAvg, lowerIsBetter: opts?.lowerIsBetter, isTotal, extraSecondary: opts?.extraSecondary }), prev2026Opening: pickPlayerSliceLeader(p26, isTotal ? 1 : minGp26Open, getter, { maxDate: openingCutoff26, decimals, minMinutesAvg: opts?.minMinutesAvg, lowerIsBetter: opts?.lowerIsBetter, isTotal, extraSecondary: opts?.extraSecondary }) };
  }, "makePlayerSL");
  const makePlayerAdvSL = __name((metricId, metricLabel, group, unit, decimals, advGetter, opts) => {
    const minMin = opts?.minMinutesAvg ?? 18;
    const pickAdv = __name((pool, minGames, maxDate) => {
      let best = null;
      for (const p of pool) {
        if (!p.advanced) continue;
        const slice = maxDate ? p.games.filter((g) => g.date <= maxDate) : p.games;
        if (slice.length < minGames) continue;
        if (meanNums(slice.map((g) => g.minutes)) < minMin) continue;
        const raw = advGetter(p.advanced);
        if (!Number.isFinite(raw) || raw <= 0) continue;
        const val = decimals >= 2 ? round2(raw) : round1(raw);
        const isBetter = !best ? true : opts?.lowerIsBetter ? val < best.value : val > best.value;
        if (isBetter) {
          const { teamAbbr, stintNote } = resolvePlayerSliceTeam(slice, p.teamAbbr);
          best = { entityId: p.id, entityName: p.name, teamAbbr, value: val, secondaryLabel: maxDate ? `${stintNote}${slice.length} PJ (perfil 25-26)` : `${stintNote}${p.advanced.gp || slice.length} PJ` };
        }
      }
      return best;
    }, "pickAdv");
    return { metricId, metricLabel, group, entityType: "player", unit, decimals, lowerIsBetter: opts?.lowerIsBetter, current2027: pickAdv(p27, minGp27), prev2026Full: pickAdv(p26, minGp26Full), prev2026Opening: pickAdv(p26, minGp26Open, openingCutoff26) };
  }, "makePlayerAdvSL");
  const makeTeamSL = __name((metricId, metricLabel, unit, decimals, getter, opts) => {
    const pickTeam = __name((pool, maxDate) => {
      let best = null;
      const roundFn = decimals >= 2 ? round2 : decimals === 0 ? Math.round : round1;
      for (const t of pool) {
        const slice = maxDate ? t.games.filter((g) => g.date <= maxDate) : t.games;
        if (slice.length === 0) continue;
        const raw = getter(slice, t, Boolean(maxDate));
        if (raw === null || !Number.isFinite(raw)) continue;
        const val = roundFn(raw);
        const isBetter = !best ? true : opts?.lowerIsBetter ? val < best.value : val > best.value;
        if (isBetter) {
          const wins = slice.filter((g) => g.result === "W").length;
          const losses = slice.length - wins;
          best = { entityId: t.id, entityName: t.name, teamAbbr: t.abbreviation, value: val, secondaryLabel: `Balance ${wins}-${losses} (${slice.length} PJ)` };
        }
      }
      return best;
    }, "pickTeam");
    return { metricId, metricLabel, group: "team_leaders", entityType: "team", unit, decimals, lowerIsBetter: opts?.lowerIsBetter, current2027: pickTeam(t27), prev2026Full: pickTeam(t26), prev2026Opening: pickTeam(t26, openingCutoff26) };
  }, "makeTeamSL");
  const seasonLeaders = [makePlayerSL("sl-player-pts-avg", "Puntos por partido (PPG)", "shooting_scoring", "PTS", 1, (gs) => meanNums(gs.map((g) => g.points)), { extraSecondary: __name((gs) => `${gs.reduce((s, g) => s + g.points, 0)} PTS tot.`, "extraSecondary") }), makePlayerSL("sl-player-pts-tot", "Puntos totales acumulados", "shooting_scoring", "PTS", 0, (gs) => gs.reduce((s, g) => s + g.points, 0), { isCumulativeTotal: true, extraSecondary: __name((gs) => `${round1(meanNums(gs.map((g) => g.points))).toFixed(1)} PTS/PJ`, "extraSecondary") }), makePlayerSL("sl-player-pts36", "Puntos por cada 36 minutos (PTS/36m)", "shooting_scoring", "PTS", 1, (gs) => {
    const min = gs.reduce((s, g) => s + g.minutes, 0);
    const pts = gs.reduce((s, g) => s + g.points, 0);
    return min >= gs.length * 18 ? pts / min * 36 : null;
  }, { minMinutesAvg: 20 }), makePlayerSL("sl-player-fgm-avg", "Tiros de campo anotados por partido (FGM)", "shooting_scoring", "TCM", 1, (gs) => meanNums(gs.map((g) => g.fgm))), makePlayerSL("sl-player-fgm-tot", "Tiros de campo totales anotados", "shooting_scoring", "TCM", 0, (gs) => gs.reduce((s, g) => s + g.fgm, 0), { isCumulativeTotal: true }), makePlayerSL("sl-player-fga-avg", "Tiros de campo intentados por partido (FGA)", "shooting_scoring", "TCI", 1, (gs) => meanNums(gs.map((g) => g.fga))), makePlayerSL("sl-player-fgpct", "% Acierto en tiros de campo (FG%, m\xEDn. 7 TCI/PJ)", "shooting_scoring", "%", 1, (gs) => {
    const fgm = gs.reduce((s, g) => s + g.fgm, 0);
    const fga = gs.reduce((s, g) => s + g.fga, 0);
    return fga >= gs.length * 7 ? fgm / fga * 100 : null;
  }, { extraSecondary: __name((gs) => `${gs.reduce((s, g) => s + g.fgm, 0)}/${gs.reduce((s, g) => s + g.fga, 0)} TC`, "extraSecondary") }), makePlayerSL("sl-player-fg2m-avg", "Tiros de 2 puntos anotados por partido (2PM)", "shooting_scoring", "T2M", 1, (gs) => meanNums(gs.map((g) => Math.max(0, g.fgm - g.fg3m)))), makePlayerSL("sl-player-fg2pct", "% Acierto en tiros de 2 puntos (2P%, m\xEDn. 5 T2I/PJ)", "shooting_scoring", "%", 1, (gs) => {
    const fg2m = gs.reduce((s, g) => s + Math.max(0, g.fgm - g.fg3m), 0);
    const fg2a = gs.reduce((s, g) => s + Math.max(0, g.fga - g.fg3a), 0);
    return fg2a >= gs.length * 5 ? fg2m / fg2a * 100 : null;
  }, { extraSecondary: __name((gs) => `${gs.reduce((s, g) => s + Math.max(0, g.fgm - g.fg3m), 0)}/${gs.reduce((s, g) => s + Math.max(0, g.fga - g.fg3a), 0)} T2`, "extraSecondary") }), makePlayerSL("sl-player-3pm-avg", "Triples anotados por partido (3PM)", "shooting_scoring", "3PM", 1, (gs) => meanNums(gs.map((g) => g.fg3m)), { extraSecondary: __name((gs) => `${gs.reduce((s, g) => s + g.fg3m, 0)} triples tot.`, "extraSecondary") }), makePlayerSL("sl-player-3pm-tot", "Triples totales acumulados", "shooting_scoring", "3PM", 0, (gs) => gs.reduce((s, g) => s + g.fg3m, 0), { isCumulativeTotal: true }), makePlayerSL("sl-player-3pa-avg", "Triples intentados por partido (3PA)", "shooting_scoring", "3PA", 1, (gs) => meanNums(gs.map((g) => g.fg3a))), makePlayerSL("sl-player-3ppct", "% Acierto en triples (3P%, m\xEDn. 3.5 3PA/PJ)", "shooting_scoring", "%", 1, (gs) => {
    const m = gs.reduce((s, g) => s + g.fg3m, 0);
    const a = gs.reduce((s, g) => s + g.fg3a, 0);
    return a >= gs.length * 3.5 ? m / a * 100 : null;
  }, { extraSecondary: __name((gs) => `${gs.reduce((s, g) => s + g.fg3m, 0)}/${gs.reduce((s, g) => s + g.fg3a, 0)} T3`, "extraSecondary") }), makePlayerSL("sl-player-ftm-avg", "Tiros libres anotados por partido (FTM)", "shooting_scoring", "TLM", 1, (gs) => meanNums(gs.map((g) => g.ftm))), makePlayerSL("sl-player-ftm-tot", "Tiros libres totales anotados", "shooting_scoring", "TLM", 0, (gs) => gs.reduce((s, g) => s + g.ftm, 0), { isCumulativeTotal: true }), makePlayerSL("sl-player-fta-avg", "Tiros libres intentados por partido (FTA)", "shooting_scoring", "TLI", 1, (gs) => meanNums(gs.map((g) => g.fta))), makePlayerSL("sl-player-ftpct", "% Acierto en tiros libres (FT%, m\xEDn. 2.5 TLI/PJ)", "shooting_scoring", "%", 1, (gs) => {
    const m = gs.reduce((s, g) => s + g.ftm, 0);
    const a = gs.reduce((s, g) => s + g.fta, 0);
    return a >= gs.length * 2.5 ? m / a * 100 : null;
  }, { extraSecondary: __name((gs) => `${gs.reduce((s, g) => s + g.ftm, 0)}/${gs.reduce((s, g) => s + g.fta, 0)} TL`, "extraSecondary") }), makePlayerSL("sl-player-efg", "Tiro de Campo Efectivo (eFG%, m\xEDn. 7 TCI/PJ)", "shooting_scoring", "%", 1, (gs) => {
    const fgm = gs.reduce((s, g) => s + g.fgm, 0);
    const fg3m = gs.reduce((s, g) => s + g.fg3m, 0);
    const fga = gs.reduce((s, g) => s + g.fga, 0);
    return fga >= gs.length * 7 ? (fgm + 0.5 * fg3m) / fga * 100 : null;
  }), makePlayerSL("sl-player-ts", "Acierto Real True Shooting (TS%, m\xEDn. 12 PTS/PJ)", "shooting_scoring", "%", 1, (gs) => {
    const pts = gs.reduce((s, g) => s + g.points, 0);
    const fga = gs.reduce((s, g) => s + g.fga, 0);
    const fta = gs.reduce((s, g) => s + g.fta, 0);
    const denom = 2 * (fga + 0.44 * fta);
    return pts >= gs.length * 12 && denom > 0 ? pts / denom * 100 : null;
  }, { extraSecondary: __name((gs) => `${round1(meanNums(gs.map((g) => g.points))).toFixed(1)} PTS/PJ`, "extraSecondary") }), makePlayerSL("sl-player-reb-avg", "Rebotes totales por partido (RPG)", "rebounding", "REB", 1, (gs) => meanNums(gs.map((g) => g.rebounds))), makePlayerSL("sl-player-reb-tot", "Rebotes totales acumulados", "rebounding", "REB", 0, (gs) => gs.reduce((s, g) => s + g.rebounds, 0), { isCumulativeTotal: true }), makePlayerSL("sl-player-orb-avg", "Rebotes ofensivos por partido (ORPG)", "rebounding", "OR", 1, (gs) => meanNums(gs.map((g) => g.oreb))), makePlayerSL("sl-player-orb-tot", "Rebotes ofensivos totales acumulados", "rebounding", "OR", 0, (gs) => gs.reduce((s, g) => s + g.oreb, 0), { isCumulativeTotal: true }), makePlayerSL("sl-player-drb-avg", "Rebotes defensivos por partido (DRPG)", "rebounding", "DR", 1, (gs) => meanNums(gs.map((g) => g.dreb))), makePlayerSL("sl-player-drb-tot", "Rebotes defensivos totales acumulados", "rebounding", "DR", 0, (gs) => gs.reduce((s, g) => s + g.dreb, 0), { isCumulativeTotal: true }), makePlayerSL("sl-player-reb36", "Rebotes totales por cada 36 minutos (REB/36m)", "rebounding", "REB", 1, (gs) => {
    const min = gs.reduce((s, g) => s + g.minutes, 0);
    const reb = gs.reduce((s, g) => s + g.rebounds, 0);
    return min >= gs.length * 16 ? reb / min * 36 : null;
  }), makePlayerAdvSL("sl-player-orebpct", "% Rebote Ofensivo capturado en pista (OREB% NBA.com)", "rebounding", "%", 1, (adv) => adv.orebPct), makePlayerAdvSL("sl-player-rebpct", "% Rebote Total capturado en pista (REB% NBA.com)", "rebounding", "%", 1, (adv) => adv.rebPct), makePlayerSL("sl-player-ast-avg", "Asistencias por partido (APG)", "playmaking_allaround", "AST", 1, (gs) => meanNums(gs.map((g) => g.assists))), makePlayerSL("sl-player-ast-tot", "Asistencias totales acumuladas", "playmaking_allaround", "AST", 0, (gs) => gs.reduce((s, g) => s + g.assists, 0), { isCumulativeTotal: true }), makePlayerSL("sl-player-astto", "Ratio Asistencias / P\xE9rdidas (AST/PER, m\xEDn. 4 AST/PJ)", "playmaking_allaround", "x", 2, (gs) => {
    const ast = gs.reduce((s, g) => s + g.assists, 0);
    const tov = gs.reduce((s, g) => s + g.turnovers, 0);
    if (ast < gs.length * 4) return null;
    return tov > 0 ? ast / tov : ast;
  }, { extraSecondary: __name((gs) => `${round1(meanNums(gs.map((g) => g.assists))).toFixed(1)} AST / ${round1(meanNums(gs.map((g) => g.turnovers))).toFixed(1)} PER`, "extraSecondary") }), makePlayerSL("sl-player-ast36", "Asistencias por cada 36 minutos (AST/36m)", "playmaking_allaround", "AST", 1, (gs) => {
    const min = gs.reduce((s, g) => s + g.minutes, 0);
    const ast = gs.reduce((s, g) => s + g.assists, 0);
    return min >= gs.length * 18 ? ast / min * 36 : null;
  }), makePlayerAdvSL("sl-player-astpct", "% de Asistencias sobre canastas en pista (AST% NBA.com)", "playmaking_allaround", "%", 1, (adv) => adv.astPct), makePlayerSL("sl-player-pra-avg", "Producci\xF3n combinada PRA (PTS+REB+AST) / PJ", "playmaking_allaround", "PRA", 1, (gs) => meanNums(gs.map((g) => g.pra))), makePlayerSL("sl-player-pr-avg", "Combinada Puntos + Rebotes (PTS+REB) / PJ", "playmaking_allaround", "P+R", 1, (gs) => meanNums(gs.map((g) => g.points + g.rebounds))), makePlayerSL("sl-player-pa-avg", "Combinada Puntos + Asistencias (PTS+AST) / PJ", "playmaking_allaround", "P+A", 1, (gs) => meanNums(gs.map((g) => g.points + g.assists))), makePlayerSL("sl-player-ra-avg", "Combinada Rebotes + Asistencias (REB+AST) / PJ", "playmaking_allaround", "R+A", 1, (gs) => meanNums(gs.map((g) => g.rebounds + g.assists))), makePlayerSL("sl-player-dd2", "Dobles-Dobles logrados en temporada (DD2)", "playmaking_allaround", "DD2", 0, (gs) => countDoubleDoubles(gs), { isCumulativeTotal: true }), makePlayerSL("sl-player-td3", "Triples-Dobles logrados en temporada (TD3)", "playmaking_allaround", "TD3", 0, (gs) => countTripleDoubles(gs), { isCumulativeTotal: true }), makePlayerSL("sl-player-gmsc-avg", "Valoraci\xF3n media Hollinger (Game Score / PJ)", "playmaking_allaround", "GmSc", 1, (gs) => meanNums(gs.map((g) => g.gameScore))), makePlayerSL("sl-player-min-avg", "Minutos disputados por partido (MPG)", "playmaking_allaround", "MIN", 1, (gs) => meanNums(gs.map((g) => g.minutes))), makePlayerSL("sl-player-min-tot", "Minutos totales acumulados", "playmaking_allaround", "MIN", 0, (gs) => gs.reduce((s, g) => s + g.minutes, 0), { isCumulativeTotal: true }), makePlayerSL("sl-player-pm-avg", "Impacto M\xE1s/Menos medio por partido (+/-)", "playmaking_allaround", "+/-", 1, (gs) => meanNums(gs.map((g) => g.plusMinus))), makePlayerSL("sl-player-pm-tot", "Impacto M\xE1s/Menos total acumulado (+/-)", "playmaking_allaround", "+/-", 0, (gs) => gs.reduce((s, g) => s + g.plusMinus, 0), { isCumulativeTotal: true }), makePlayerSL("sl-player-stl-avg", "Robos de bal\xF3n por partido (SPG)", "defense_discipline", "ROB", 1, (gs) => meanNums(gs.map((g) => g.steals))), makePlayerSL("sl-player-stl-tot", "Robos totales acumulados", "defense_discipline", "ROB", 0, (gs) => gs.reduce((s, g) => s + g.steals, 0), { isCumulativeTotal: true }), makePlayerSL("sl-player-blk-avg", "Tapones colocados por partido (BPG)", "defense_discipline", "TAP", 1, (gs) => meanNums(gs.map((g) => g.blocks))), makePlayerSL("sl-player-blk-tot", "Tapones totales acumulados", "defense_discipline", "TAP", 0, (gs) => gs.reduce((s, g) => s + g.blocks, 0), { isCumulativeTotal: true }), makePlayerSL("sl-player-stocks-avg", "Stocks (Robos + Tapones) por partido", "defense_discipline", "STK", 1, (gs) => meanNums(gs.map((g) => g.stocks))), makePlayerSL("sl-player-stocks-tot", "Stocks (Robos + Tapones) totales acumulados", "defense_discipline", "STK", 0, (gs) => gs.reduce((s, g) => s + g.stocks, 0), { isCumulativeTotal: true }), makePlayerAdvSL("sl-player-defl", "Desv\xEDos de bal\xF3n por partido (Deflections NBA.com)", "defense_discipline", "DESV", 1, (adv) => adv.deflections), makePlayerAdvSL("sl-player-contest", "Tiros rivales punteados por partido (Contested Shots)", "defense_discipline", "PUNT", 1, (adv) => adv.contestedShots), makePlayerAdvSL("sl-player-loose", "Balones divididos recuperados / PJ (Loose Balls)", "defense_discipline", "REC", 1, (adv) => adv.looseBalls), makePlayerAdvSL("sl-player-boxouts", "Cierres de rebote por partido (Box-Outs NBA.com)", "defense_discipline", "BOX", 1, (adv) => adv.boxOuts), makePlayerSL("sl-player-tov-high", "M\xE1s p\xE9rdidas de bal\xF3n cometidas por partido", "defense_discipline", "PER", 1, (gs) => meanNums(gs.map((g) => g.turnovers))), makePlayerSL("sl-player-pf-low", "Menor media de faltas en titulares (\u226528 MIN/PJ)", "defense_discipline", "FP", 1, (gs) => meanNums(gs.map((g) => g.fouls)), { minMinutesAvg: 28, lowerIsBetter: true }), makePlayerSL("sl-player-usg", "Protagonismo ofensivo (Uso estimado USG%)", "advanced_hustle", "%", 1, (gs) => meanNums(gs.map((g) => g.usgEst)), { minMinutesAvg: 20 }), makePlayerAdvSL("sl-player-pie", "Impacto global en pista (PIE% NBA.com)", "advanced_hustle", "%", 1, (adv) => adv.pie, { minMinutesAvg: 22 }), makePlayerAdvSL("sl-player-netrtg", "Mejor Net Rating individual en pista (\u226524 MIN/PJ)", "advanced_hustle", "RTG", 1, (adv) => adv.netRtg, { minMinutesAvg: 24 }), makePlayerAdvSL("sl-player-offrtg", "Mejor Eficiencia Ofensiva en pista OffRtg (\u226524 MIN/PJ)", "advanced_hustle", "RTG", 1, (adv) => adv.offRtg, { minMinutesAvg: 24 }), makePlayerAdvSL("sl-player-defrtg", "Mejor Eficiencia Defensiva en pista DefRtg (\u226524 MIN/PJ)", "advanced_hustle", "RTG", 1, (adv) => adv.defRtg, { minMinutesAvg: 24, lowerIsBetter: true }), makePlayerAdvSL("sl-player-paint", "Puntos en la Pintura por partido (NBA.com)", "advanced_hustle", "PTS", 1, (adv) => adv.ptsPaint), makePlayerAdvSL("sl-player-fb", "Puntos al Contraataque por partido (Fast Break)", "advanced_hustle", "PTS", 1, (adv) => adv.ptsFastBreak), makePlayerAdvSL("sl-player-2nd", "Puntos de 2\xAA Oportunidad por partido (NBA.com)", "advanced_hustle", "PTS", 1, (adv) => adv.pts2ndChance), makePlayerAdvSL("sl-player-pfd", "Faltas personales provocadas por partido (PFD)", "advanced_hustle", "PFD", 1, (adv) => adv.foulsDrawn), makePlayerAdvSL("sl-player-screen", "Asistencias de bloqueo por partido (Screen Assists)", "advanced_hustle", "PANT", 1, (adv) => adv.screenAssists), makeTeamSL("sl-team-winpct", "Mejor porcentaje de victorias colectivo (%V)", "%", 1, (gs) => gs.filter((g) => g.result === "W").length / gs.length * 100), makeTeamSL("sl-team-pts-avg", "Ataque m\xE1s anotador de la NBA (PTS a favor / PJ)", "PTS", 1, (gs) => meanNums(gs.map((g) => g.pointsFor))), makeTeamSL("sl-team-opp-pts", "Defensa que menos puntos recibe (PTS en contra / PJ)", "PTS", 1, (gs) => meanNums(gs.map((g) => g.pointsAgainst)), { lowerIsBetter: true }), makeTeamSL("sl-team-diff", "Mayor margen medio de puntos (Diferencial +/-)", "PTS", 1, (gs) => meanNums(gs.map((g) => g.differential))), makeTeamSL("sl-team-offrtg", "Mejor Eficiencia Ofensiva colectiva (OffRtg)", "RTG", 1, (gs, t, isOpen) => !isOpen && t.advanced?.offRtg ? t.advanced.offRtg : meanNums(gs.map((g) => g.offRtg))), makeTeamSL("sl-team-defrtg", "Mejor Eficiencia Defensiva colectiva (DefRtg)", "RTG", 1, (gs, t, isOpen) => !isOpen && t.advanced?.defRtg ? t.advanced.defRtg : meanNums(gs.map((g) => g.defRtg)), { lowerIsBetter: true }), makeTeamSL("sl-team-netrtg", "Mejor Dominio Neto por 100 posesiones (NetRtg)", "RTG", 1, (gs, t, isOpen) => !isOpen && t.advanced?.netRtg !== void 0 ? t.advanced.netRtg : meanNums(gs.map((g) => g.netRtg))), makeTeamSL("sl-team-pace", "Franquicia con ritmo m\xE1s alto de juego (Pace)", "POS", 1, (gs, t, isOpen) => !isOpen && t.advanced?.pace ? t.advanced.pace : meanNums(gs.map((g) => g.pace))), makeTeamSL("sl-team-3pm-avg", "M\xE1s triples anotados por partido (Equipo)", "3PM", 1, (gs) => meanNums(gs.map((g) => g.fg3m))), makeTeamSL("sl-team-3ppct", "Mejor % de acierto en triples colectivo", "%", 1, (gs) => {
    const m = gs.reduce((s, g) => s + g.fg3m, 0);
    const a = gs.reduce((s, g) => s + g.fg3a, 0);
    return a > 0 ? m / a * 100 : null;
  }), makeTeamSL("sl-team-fgpct", "Mejor % en tiros de campo colectivo (FG%)", "%", 1, (gs) => {
    const m = gs.reduce((s, g) => s + g.fgm, 0);
    const a = gs.reduce((s, g) => s + g.fga, 0);
    return a > 0 ? m / a * 100 : null;
  }), makeTeamSL("sl-team-ftpct", "Mejor % en tiros libres colectivo (FT%)", "%", 1, (gs) => {
    const m = gs.reduce((s, g) => s + g.ftm, 0);
    const a = gs.reduce((s, g) => s + g.fta, 0);
    return a > 0 ? m / a * 100 : null;
  }), makeTeamSL("sl-team-efg", "Mejor Tiro Efectivo colectivo (eFG%)", "%", 1, (gs, t, isOpen) => !isOpen && t.advanced?.efgPct ? t.advanced.efgPct : meanNums(gs.map((g) => g.efgPct))), makeTeamSL("sl-team-ts", "Mejor True Shooting colectivo (TS%)", "%", 1, (gs, t, isOpen) => !isOpen && t.advanced?.tsPct ? t.advanced.tsPct : meanNums(gs.map((g) => g.tsPct))), makeTeamSL("sl-team-reb-avg", "M\xE1s rebotes totales por partido (Equipo)", "REB", 1, (gs) => meanNums(gs.map((g) => g.reb))), makeTeamSL("sl-team-orb-avg", "M\xE1s rebotes ofensivos por partido (Equipo)", "OR", 1, (gs) => meanNums(gs.map((g) => g.oreb))), makeTeamSL("sl-team-ast-avg", "M\xE1s asistencias colectivas por partido (Equipo)", "AST", 1, (gs) => meanNums(gs.map((g) => g.ast))), makeTeamSL("sl-team-stl-avg", "M\xE1s robos de bal\xF3n por partido (Equipo)", "ROB", 1, (gs) => meanNums(gs.map((g) => g.stl))), makeTeamSL("sl-team-blk-avg", "M\xE1s tapones colocados por partido (Equipo)", "TAP", 1, (gs) => meanNums(gs.map((g) => g.blk))), makeTeamSL("sl-team-tov-low", "Equipo que menos balones pierde por partido", "PER", 1, (gs) => meanNums(gs.map((g) => g.tov)), { lowerIsBetter: true }), makeTeamSL("sl-team-paint", "M\xE1s puntos en la Pintura por partido (Equipo NBA.com)", "PTS", 1, (_gs, t) => t.advanced?.ptsPaint && t.advanced.ptsPaint > 0 ? t.advanced.ptsPaint : null), makeTeamSL("sl-team-fb", "M\xE1s puntos al Contraataque por partido (Equipo NBA.com)", "PTS", 1, (_gs, t) => t.advanced?.ptsFastBreak && t.advanced.ptsFastBreak > 0 ? t.advanced.ptsFastBreak : null)];
  const payload = { generatedAt: (/* @__PURE__ */ new Date()).toISOString(), dataSource: full.s2027.dataSource, totalPlayersScanned: (/* @__PURE__ */ new Set([...p27.map((x) => x.id), ...p26.map((x) => x.id)])).size, openingGamesPerTeam: avgGp27, global2027: buildGlobalSnap("2026-27", t27), global2026Full: buildGlobalSnap("2025-26", t26), global2026Opening: buildGlobalSnap("2025-26 (Mismo tramo)", t26, avgGp27), singleGameRecords, seasonLeaders };
  cachedMilestones = { expiresAt: Date.now() + 10 * 60 * 1e3, payload };
  return payload;
}

export { getMilestonesPayload };
