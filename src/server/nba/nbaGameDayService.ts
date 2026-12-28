// @ts-nocheck
import { NBA_TEAMS_MAP } from "../../utils/teamLogos.ts";
import { detectHeroicClinchersForMatchups } from "../nbaAdvancedStatsService.ts";
import { translateHeroicShotActionCompactEs } from "../../utils/heroicPlayEs.ts";
import { getPlayerPriorCareerBaseline } from "../nbaCareerHistoryService.ts";
import { quantizeDynamicThreshold } from "../../utils/autoStreaksConfig.ts";
import { computeSeasonLinealTitles } from "../../utils/linealTitleTracker.ts";
import {
  getAutoStreaksConfig,
  getGamedayThresholdsConfig,
  loadMilestoneNotificationsConfig,
  normalizeExplosionCategoryOrder,
  normalizeThresholdsConfig,
} from "./nbaConfigStore.ts";
import {
  compileUnifiedPlayerStreakRules,
  diffDaysIso,
  evaluateBestDynamicPlayerStreak,
  evaluateBrokenCareerHighs,
  getPlayerBiosMap,
  getUnifiedTeamWinLossStreakConfig,
  isHeroicClincherWithinAdminWindow,
  meanNums,
  round1,
  staticScheduleByGameId,
  stdDevNums,
} from "./nbaCoreUtils.ts";
import {
  buildSingleSeasonDataset,
  fetchLiveScoreboardGames,
  getFullLeagueMemory,
} from "./nbaDatasetAndBootstrap.ts";
import { getCompletedSpecialExhibitionGames2027 } from "../nbaSnapshotStore.ts";

function buildIndividualMatchupKeys(params) {
  const { awaySide, homeSide, winner, loser, winnerLog, loserLog, winnerTeam, loserTeam, winnerPlayers, loserPlayers, roleShifts, streakShifts, usedFamilyCounts } = params;
  const margin = Math.abs(awaySide.score - homeSide.score);
  const totalPoints = awaySide.score + homeSide.score;
  const isRoadWin = awaySide.isWinner;
  const pace = homeSide.pace;
  const w2m = Math.max(0, winnerLog.fgm - winnerLog.fg3m);
  const w2a = Math.max(1, winnerLog.fga - winnerLog.fg3a);
  const w2Pct = w2m / w2a * 100;
  const l2m = Math.max(0, loserLog.fgm - loserLog.fg3m);
  const l2a = Math.max(1, loserLog.fga - loserLog.fg3a);
  const l2Pct = l2m / l2a * 100;
  const w2Diff = w2m - l2m;
  const pts2Diff = w2Diff * 2;
  const fg3mDiff = winnerLog.fg3m - loserLog.fg3m;
  const pts3Diff = fg3mDiff * 3;
  const w3Par = winnerLog.fg3a / Math.max(1, winnerLog.fga) * 100;
  const l3Par = loserLog.fg3a / Math.max(1, loserLog.fga) * 100;
  const ftmDiff = winnerLog.ftm - loserLog.ftm;
  const loserMissedFt = Math.max(0, loserLog.fta - loserLog.ftm);
  const winnerFtr = winnerLog.fta / Math.max(1, winnerLog.fga) * 100;
  const loserFtr = loserLog.fta / Math.max(1, loserLog.fga) * 100;
  const fgaDiff = winnerLog.fga - loserLog.fga;
  const orebDiff = winnerLog.oreb - loserLog.oreb;
  const rebDiff = winnerLog.reb - loserLog.reb;
  const tovDiff = loserLog.tov - winnerLog.tov;
  const astDiff = winnerLog.ast - loserLog.ast;
  const wAstPctOfFgm = winnerLog.ast / Math.max(1, winnerLog.fgm) * 100;
  const wAstTo = winnerLog.ast / Math.max(1, winnerLog.tov);
  const wStocks = winnerLog.stl + winnerLog.blk;
  const loserPtsVsSeason = loserTeam.avgPointsFor > 0 ? loser.score - loserTeam.avgPointsFor : 0;
  const wTop = winnerPlayers[0] || null;
  const lTop = loserPlayers[0] || null;
  const wDoubleDigits = winnerPlayers.filter((p) => p.points >= 10).length;
  const lDoubleDigits = loserPlayers.filter((p) => p.points >= 10).length;
  const candidates = [];
  if (winnerLog.efgPct + 0.8 < loserLog.efgPct) {
    const efgGap = loserLog.efgPct - winnerLog.efgPct;
    const extraShotsReason = fgaDiff >= 5 && ftmDiff >= 5 ? `lanzando ${fgaDiff} tiros de campo m\xE1s (${winnerLog.oreb} rebotes ofensivos y solo ${winnerLog.tov} p\xE9rdidas) y sumando +${ftmDiff} puntos en tiros libres` : fgaDiff >= 4 ? `fabricando ${fgaDiff} tiros a canasta m\xE1s (${winnerLog.fga} vs ${loserLog.fga} TC) gracias a ${winnerLog.oreb} rebotes ofensivos y ${tovDiff > 0 ? `${tovDiff} p\xE9rdidas menos` : `su empuje interior`}` : ftmDiff >= 4 ? `compens\xE1ndolo desde la l\xEDnea de personal con +${ftmDiff} tiros libres anotados (${winnerLog.ftm}/${winnerLog.fta} frente a ${loserLog.ftm}/${loserLog.fta})` : `exprimiendo m\xE1s posesiones \xFAtiles (${winnerLog.oreb} rebotes ofensivos y ${winnerLog.ftm} tiros libres convertidos)`;
    candidates.push({ family: "paradox_won_shooting_worse", axis: "paradox", score: 19 + efgGap * 1.55 + Math.max(0, fgaDiff) * 0.35 + Math.max(0, ftmDiff) * 0.3, simple: `**Triunfo pese a peor punter\xEDa:** Aunque ${winner.shortName} tir\xF3 peor que ${loser.shortName} (${winnerLog.efgPct.toFixed(1)}% vs ${loserLog.efgPct.toFixed(1)}% efectivo), volte\xF3 el duelo ${extraShotsReason}.`, advanced: `**Paradoja de volumen sobre acierto:** ${winner.abbr} sobrevivi\xF3 a un d\xE9ficit de -${efgGap.toFixed(1)} pp en eFG% (${winnerLog.efgPct.toFixed(1)}% vs ${loserLog.efgPct.toFixed(1)}%) imponiendo volumen (${winnerLog.fga} vs ${loserLog.fga} FGA \xB7 ${winnerLog.orebPct.toFixed(1)}% OREB \xB7 ${winnerLog.tovPct.toFixed(1)}% TOV \xB7 +${Math.max(0, ftmDiff)} FTM).` });
  }
  const winnerMissedFt = Math.max(0, winnerLog.fta - winnerLog.ftm);
  if (margin <= 7 && loserMissedFt >= 6 && loserLog.ftPct <= 73.5 && loserMissedFt >= margin && loserMissedFt - winnerMissedFt >= 4 && winnerLog.ftPct - loserLog.ftPct >= 8) {
    candidates.push({ family: "clutch_ft_bleeding", axis: "free_throws", score: 16.4 + (loserMissedFt - margin) * 1.1 + Math.max(0, 75 - loserLog.ftPct) * 0.22, simple: `**Sangr\xEDa en los tiros libres:** En un cierre por solo ${margin} puntos, ${loser.shortName} perdon\xF3 ${loserMissedFt} tiros libres (${loserLog.ftm}/${loserLog.fta}, ${loserLog.ftPct.toFixed(0)}%) frente al ${winnerLog.ftm}/${winnerLog.fta} (${winnerLog.ftPct.toFixed(0)}%) de ${winner.shortName}.`, advanced: `**Peaje cr\xEDtico en el 4,60m:** Con margen final de ${margin} pts, el ${loserLog.ftPct.toFixed(1)}% FT de ${loser.abbr} (${loserMissedFt} libres errados) hundi\xF3 su cierre frente al ${winnerLog.ftPct.toFixed(1)}% FT (${winnerLog.ftm}/${winnerLog.fta}) de ${winner.abbr}.` });
  }
  if (ftmDiff >= 11 || margin <= 6 && ftmDiff >= 7 && winnerLog.fta >= 22) {
    candidates.push({ family: "free_throw_disparity", axis: "free_throws", score: 9.2 + Math.min(4.5, Math.max(0, ftmDiff - 8) * 0.45) + (margin <= 6 ? 1.8 : 0), simple: `**Castigo constante hacia la personal:** ${winner.shortName} sac\xF3 +${ftmDiff} puntos de ventaja en tiros libres (${winnerLog.ftm}/${winnerLog.fta} al ${winnerLog.ftPct.toFixed(0)}% frente al ${loserLog.ftm}/${loserLog.fta} de ${loser.shortName}) atacando la pintura con agresividad.`, advanced: `**Agresividad hacia la l\xEDnea (+${ftmDiff} pts en libres):** ${winner.abbr} convirti\xF3 ${winnerLog.ftm}/${winnerLog.fta} en tiros libres (${winnerLog.ftPct.toFixed(0)}%) frente al ${loserLog.ftm}/${loserLog.fta} (${loserLog.ftPct.toFixed(0)}%) de ${loser.abbr}, forzando faltas en penetraci\xF3n y juego interior.` });
  }
  if (fg3mDiff >= 5 || winnerLog.fg3m >= 17 && winnerLog.fg3Pct >= 39.5 && fg3mDiff >= 3) {
    candidates.push({ family: "three_point_avalanche", axis: "perimeter", score: 10.2 + fg3mDiff * 1.05 + (winnerLog.fg3Pct >= 42.5 ? 2.2 : 0) + (winnerLog.fg3m >= 19 ? 1.8 : 0), simple: `**Bombardeo desde el per\xEDmetro:** ${winner.shortName} abri\xF3 brecha desde el arco con ${winnerLog.fg3m}/${winnerLog.fg3a} en triples (${winnerLog.fg3Pct.toFixed(1)}%), firmando +${pts3Diff} puntos exteriores m\xE1s que ${loser.shortName} (${loserLog.fg3m}/${loserLog.fg3a}).`, advanced: `**Matem\xE1tica perimetral (+${pts3Diff} pts):** ${winner.abbr} castig\xF3 con ${winnerLog.fg3m} T3 al ${winnerLog.fg3Pct.toFixed(1)}% (${w3Par.toFixed(0)}% 3PAr) frente al ${loserLog.fg3m}/${loserLog.fg3a} (${loserLog.fg3Pct.toFixed(1)}%) de ${loser.abbr}.` });
  }
  if (loserLog.fg3a >= 28 && loserLog.fg3Pct <= 26.5 && fg3mDiff >= 2) {
    const missed3 = loserLog.fg3a - loserLog.fg3m;
    candidates.push({ family: "rival_perimeter_collapse", axis: "perimeter", score: 11.8 + (27.5 - loserLog.fg3Pct) * 0.8 + missed3 * 0.14, simple: `**Apag\xF3n exterior de ${loser.shortName}:** El aro se cerr\xF3 desde lejos para ${loser.shortName}, estancado en un gris ${loserLog.fg3m}/${loserLog.fg3a} en triples (${loserLog.fg3Pct.toFixed(1)}%, ${missed3} fallos exteriores).`, advanced: `**Colapso de varianza en el triple:** Pese a volcar el ${l3Par.toFixed(0)}% de sus tiros al per\xEDmetro, ${loser.abbr} naufrag\xF3 con ${loserLog.fg3Pct.toFixed(1)}% 3P (${loserLog.fg3m}/${loserLog.fg3a}), lastrando su ataque a ${loserLog.offRtg.toFixed(1)} OffRtg.` });
  }
  if (w2Diff >= 7 && w2Pct >= 54 || fg3mDiff <= -3 && w2Diff >= 5) {
    candidates.push({ family: "interior_2pt_siege", axis: "interior", score: 10.4 + w2Diff * 0.85 + (fg3mDiff <= -3 ? 3.8 : 0) + Math.max(0, w2Pct - 56) * 0.25, simple: fg3mDiff <= -3 ? `**Martillo interior pese a ceder el triple:** Aunque encaj\xF3 ${Math.abs(fg3mDiff)} triples m\xE1s, ${winner.shortName} gobern\xF3 la pintura con un ${w2m}/${w2a} en tiros de dos (${w2Pct.toFixed(1)}%, +${pts2Diff} puntos dentro del arco).` : `**Asedio constante en la pintura:** ${winner.shortName} impuso su ley cerca del aro firmando un ${w2m}/${w2a} en tiros de dos (${w2Pct.toFixed(1)}%), por el ${l2m}/${l2a} (${l2Pct.toFixed(1)}%) de ${loser.shortName}.`, advanced: `**Dominio interior 2PT (+${pts2Diff} pts):** ${winner.abbr} convirti\xF3 el ${w2Pct.toFixed(1)}% en tiros de 2 (${w2m}/${w2a} vs ${l2m}/${l2a}, ${l2Pct.toFixed(1)}% de ${loser.abbr})${fg3mDiff <= -3 ? `, neutralizando un d\xE9ficit de ${Math.abs(pts3Diff)} pts en el triple` : ""}.` });
  }
  if (tovDiff >= 5 || winnerLog.stl >= 11 && loserLog.tov >= 15 && tovDiff >= 2 || winnerLog.tov <= 7 && tovDiff >= 3) {
    const activeHands = winnerLog.stl >= 10 && loserLog.tov >= 15;
    candidates.push({ family: activeHands ? "defensive_steals_press" : "surgical_ball_security", axis: "ball_security", score: 10.4 + Math.max(0, tovDiff) * 1.1 + (winnerLog.stl >= 11 ? 2.4 : 0) + (winnerLog.tov <= 7 ? 2 : 0), simple: activeHands ? `**Asfixia en l\xEDneas de pase:** Las manos activas de ${winner.shortName} (${winnerLog.stl} robos) provocaron ${loserLog.tov} p\xE9rdidas de ${loser.shortName} (${winnerLog.tov <= 12 ? `por solo ${winnerLog.tov} propias` : `+${tovDiff} en el balance de p\xE9rdidas`}) para castigar a campo abierto.` : winnerLog.tov <= 10 ? `**Cuidado quir\xFArgico del bal\xF3n:** ${winner.shortName} apenas concedi\xF3 ${winnerLog.tov} p\xE9rdidas en toda la noche mientras exprim\xEDa los ${loserLog.tov} balones perdidos de ${loser.shortName}.` : `**Batalla ganada en las p\xE9rdidas:** ${winner.shortName} protegi\xF3 mucho mejor sus posesiones (${winnerLog.tov} p\xE9rdidas frente a las ${loserLog.tov} de ${loser.shortName}) para inclinar el volumen ofensivo.`, advanced: `**Econom\xEDa de posesiones (TOV%):** ${winner.abbr} cerr\xF3 en ${winnerLog.tovPct.toFixed(1)}% TOV (${winnerLog.tov} p\xE9rdidas, AST/TOV ${wAstTo.toFixed(2)}) frente al ${loserLog.tovPct.toFixed(1)}% TOV (${loserLog.tov} p\xE9rdidas, ${winnerLog.stl} STL rivales) de ${loser.abbr}.` });
  }
  if (orebDiff >= 6 || winnerLog.oreb >= 15 && orebDiff >= 3 || rebDiff >= 12) {
    candidates.push({ family: "second_chance_glass", axis: "glass", score: 10 + Math.max(0, orebDiff) * 0.9 + Math.max(0, rebDiff - 6) * 0.45 + (winnerLog.oreb >= 16 ? 1.8 : 0), simple: winnerLog.oreb >= 14 && orebDiff >= 3 ? `**Segundas vidas en el cristal:** ${winner.shortName} carg\xF3 el aro rival con ${winnerLog.oreb} rebotes ofensivos (${winnerLog.reb}-${loserLog.reb} en el total) para desgastar cada defensa de ${loser.shortName}.` : `**Monopolio bajo los tableros:** ${winner.shortName} impuso su f\xEDsico dominando el rebote por ${winnerLog.reb} a ${loserLog.reb} (+${rebDiff} capturas, con ${winnerLog.oreb} rechaces en ataque).`, advanced: `**Control del rebote ofensivo:** ${winner.abbr} captur\xF3 el ${winnerLog.orebPct.toFixed(1)}% OREB (${winnerLog.oreb} vs ${loserLog.oreb} OREB \xB7 +${rebDiff} REB totales), inclinando el volumen de tiro (${winnerLog.fga} vs ${loserLog.fga} FGA).` });
  }
  if (astDiff >= 7 || winnerLog.ast >= 31 && wAstPctOfFgm >= 68) {
    candidates.push({ family: "ball_movement_clinic", axis: "playmaking", score: 9.8 + Math.max(0, astDiff) * 0.72 + (winnerLog.ast >= 33 ? 2.4 : 0) + (wAstPctOfFgm >= 72 ? 1.6 : 0), simple: `**Cl\xEDnica de pase extra:** El bal\xF3n vol\xF3 en el ataque de ${winner.shortName}, repartiendo ${winnerLog.ast} asistencias sobre ${winnerLog.fgm} canastas en juego (por ${loserLog.ast} asistencias de ${loser.shortName}).`, advanced: `**Creaci\xF3n colectiva (${wAstPctOfFgm.toFixed(0)}% AST/FGM):** ${winner.abbr} asisti\xF3 ${winnerLog.ast} de sus ${winnerLog.fgm} tiros anotados (${astDiff >= 0 ? `+${astDiff}` : astDiff} AST vs ${loser.abbr}) sosteniendo un ratio AST/TOV de ${wAstTo.toFixed(2)}.` });
  }
  if (loserPtsVsSeason <= -10.5 || winnerLog.defRtg <= 103.5 || winnerLog.blk >= 8) {
    const rimWall = winnerLog.blk >= 8;
    const defLeadLabel = winnerLog.defRtg <= 101.5 ? "Contenci\xF3n \xE9lite" : "Freno defensivo";
    candidates.push({ family: rimWall ? "rim_protection_wall" : "defensive_stranglehold", axis: "defense", score: 10.2 + Math.max(0, -loserPtsVsSeason - 7) * 0.6 + Math.max(0, 106 - winnerLog.defRtg) * 0.55 + (rimWall ? 3.2 : 0), simple: rimWall ? `**Muro protector del aro:** ${winner.shortName} intimid\xF3 cada penetraci\xF3n con ${winnerLog.blk} tapones (${wStocks} robos+tapones), frenando a ${loser.shortName} en ${loser.score} puntos (${loserLog.fgPct.toFixed(1)}% TC).` : `**Cerrojo defensivo:** ${winner.shortName} dej\xF3 a ${loser.shortName} en ${loser.score} puntos${loserPtsVsSeason <= -8 ? ` (${Math.abs(Math.round(loserPtsVsSeason))} menos de sus ${loserTeam.avgPointsFor.toFixed(1)} habituales)` : ""} y un ${loserLog.fgPct.toFixed(1)}% en tiros de campo.`, advanced: `**${defLeadLabel} (${winnerLog.defRtg.toFixed(1)} DefRtg):** ${winner.abbr} sum\xF3 ${wStocks} stocks (${winnerLog.stl} STL / ${winnerLog.blk} BLK)${loserPtsVsSeason <= -6 ? ` y sec\xF3 a ${loser.abbr} ${Math.abs(loserPtsVsSeason).toFixed(1)} pts bajo su media (${loserTeam.avgPointsFor.toFixed(1)})` : ` dejando en ${loserLog.efgPct.toFixed(1)}% eFG a ${loser.abbr}`}.` });
  }
  const xFactorCandidates = winnerPlayers.filter((p) => p.ptsBaselineAvg > 0 && p.ptsBaselineAvg <= 16.8 && (p.points >= 18 && p.ptsDelta >= 9.5 || p.ptsBaselineAvg <= 13.5 && p.points >= 16 && p.fg3m >= 4 || p.ptsBaselineAvg <= 14 && p.points >= 14 && p.plusMinus >= 18)).sort((a, b) => b.ptsDelta + b.plusMinus * 0.25 - (a.ptsDelta + a.plusMinus * 0.25));
  if (xFactorCandidates.length > 0) {
    const xf = xFactorCandidates[0];
    candidates.push({ family: "unexpected_x_factor", axis: "x_factor", score: 12.4 + Math.max(0, xf.ptsDelta - 8) * 0.68 + (xf.plusMinus >= 14 ? 1.8 : 0), simple: `**Factor X inesperado:** ${xf.playerName} rompi\xF3 el guion para ${winner.shortName} aportando ${xf.points} puntos (+${xf.ptsDelta.toFixed(1)} sobre su media de ${xf.ptsBaselineAvg.toFixed(1)})${xf.fg3m >= 4 ? ` con ${xf.fg3m}/${xf.fg3a} en triples` : xf.plusMinus >= 12 ? ` y +${xf.plusMinus} en pista` : ""}.`, advanced: `**Disrupci\xF3n de secundario:** ${xf.playerName} elev\xF3 el techo de ${winner.abbr} con ${xf.points} PTS (+${xf.ptsDelta.toFixed(1)} vs media) al ${xf.tsPct.toFixed(1)}% TS (${xf.plusMinus >= 0 ? `+${xf.plusMinus}` : xf.plusMinus} +/- en ${xf.minutes.toFixed(0)}m).` });
  } else {
    const matchRoleSpike = roleShifts.find((r) => r.teamAbbr === winner.abbr && r.points >= 15 && (r.minutesDelta >= 8 || r.usgDelta >= 8));
    if (matchRoleSpike) {
      candidates.push({ family: "role_spike_step_up", axis: "x_factor", score: 10.8 + Math.max(0, matchRoleSpike.minutesDelta - 6) * 0.35 + Math.max(0, matchRoleSpike.usgDelta - 6) * 0.3, simple: `**Paso al frente en la rotaci\xF3n:** Asumiendo galones extra (${matchRoleSpike.minutes.toFixed(0)} minutos, +${matchRoleSpike.minutesDelta.toFixed(1)} sobre su media), ${matchRoleSpike.playerName} respondi\xF3 con ${matchRoleSpike.points} puntos y ${matchRoleSpike.rebounds} rebotes para ${winner.shortName}.`, advanced: `**Expansi\xF3n de rol productiva:** ${matchRoleSpike.playerName} absorbi\xF3 ${matchRoleSpike.minutes.toFixed(0)} MIN (+${matchRoleSpike.minutesDelta.toFixed(1)}) y ${matchRoleSpike.usgEst.toFixed(1)}% USG (${matchRoleSpike.usgDelta >= 0 ? "+" : ""}${matchRoleSpike.usgDelta.toFixed(1)} pp) firmando ${matchRoleSpike.gameScore.toFixed(1)} GmSc.` });
    }
  }
  const lockedRivalStars = loserPlayers.filter((p) => p.ptsBaselineAvg >= 19.5 && p.minutes >= 20 && p.ptsDelta <= -8.5 && p.tsPct <= 47.5).sort((a, b) => a.ptsDelta - b.ptsDelta);
  if (lockedRivalStars.length > 0) {
    const ls = lockedRivalStars[0];
    candidates.push({ family: "rival_star_lockdown", axis: "rival_star", score: 12.2 + Math.abs(ls.ptsDelta) * 0.52 + Math.max(0, 48 - ls.tsPct) * 0.18, simple: `**Estrella rival maniatada:** La defensa de ${winner.shortName} sec\xF3 a ${ls.playerName}, limitado a ${ls.points} puntos (${ls.fgm}/${ls.fga} en tiros, ${Math.abs(ls.ptsDelta).toFixed(1)} por debajo de su media de ${ls.ptsBaselineAvg.toFixed(1)}).`, advanced: `**Anulaci\xF3n del generador primario:** ${ls.playerName} cay\xF3 a ${ls.points} PTS (${ls.ptsDelta.toFixed(1)} vs media) con un ${ls.tsPct.toFixed(1)}% TS (${ls.fgm}/${ls.fga} TC) en ${ls.minutes.toFixed(0)}m ante las ayudas de ${winner.abbr}.` });
  } else if (lTop && lTop.points >= 35 && lDoubleDigits <= 3) {
    candidates.push({ family: "lonely_rival_star", axis: "rival_star", score: 11.2 + (lTop.points - 33) * 0.48, simple: `**Estrella sin escolta en ${loser.shortName}:** Los ${lTop.points} puntos de ${lTop.playerName} (${lTop.fgm}/${lTop.fga} en tiros) quedaron hu\xE9rfanos de apoyo coral (solo ${Math.max(0, lDoubleDigits - 1)} compa\xF1eros m\xE1s llegaron a 10 puntos).`, advanced: `**Hiperdependencia rival:** Pese a los ${lTop.points} PTS (${lTop.gameScore.toFixed(1)} GmSc) de ${lTop.playerName} (${(lTop.points / Math.max(1, loser.score) * 100).toFixed(0)}% del total de ${loser.abbr}), su rotaci\xF3n secundaria naufrag\xF3.` });
  }
  const tdPlayer = winnerPlayers.find((p) => {
    const cats = (p.points >= 10 ? 1 : 0) + (p.rebounds >= 10 ? 1 : 0) + (p.assists >= 10 ? 1 : 0) + (p.steals >= 10 ? 1 : 0) + (p.blocks >= 10 ? 1 : 0);
    return cats >= 3;
  });
  if (tdPlayer) {
    candidates.push({ family: "triple_double_command", axis: "star_outlier", score: 13.8 + Math.max(0, tdPlayer.gameScore - 25) * 0.5, simple: `**Triple-doble total de ${tdPlayer.playerName}:** Gobern\xF3 cada faceta del juego con ${tdPlayer.points} puntos, ${tdPlayer.rebounds} rebotes y ${tdPlayer.assists} asistencias (${tdPlayer.plusMinus >= 0 ? `+${tdPlayer.plusMinus}` : tdPlayer.plusMinus} en pista) para conducir a ${winner.shortName}.`, advanced: `**Motor integral (${tdPlayer.gameScore.toFixed(1)} GmSc):** Triple-doble de ${tdPlayer.playerName} (${tdPlayer.points}P/${tdPlayer.rebounds}R/${tdPlayer.assists}A) al ${tdPlayer.tsPct.toFixed(1)}% TS con ${tdPlayer.usgEst.toFixed(1)}% USG (${tdPlayer.plusMinus >= 0 ? `+${tdPlayer.plusMinus}` : tdPlayer.plusMinus} +/-).` });
  } else if (wTop && (wTop.points >= 38 || wTop.ptsDelta >= 12.5 || wTop.gameScore >= 32)) {
    candidates.push({ family: "supernova_star_eruption", axis: "star_outlier", score: 12.2 + Math.max(0, wTop.gameScore - 28) * 0.62, simple: `**Exhibici\xF3n imparable de ${wTop.playerName}:** Desat\xF3 ${wTop.points} puntos (${wTop.ptsDelta >= 8 ? `+${wTop.ptsDelta.toFixed(1)} sobre su media habitual, ` : ""}${wTop.fgm}/${wTop.fga} en tiros) sin que la defensa de ${loser.shortName} encontrara ant\xEDdoto.`, advanced: `**Techo individual MVP (${wTop.gameScore.toFixed(1)} GmSc):** ${wTop.playerName} produjo ${wTop.points} PTS (${wTop.ptsDelta >= 0 ? `+${wTop.ptsDelta.toFixed(1)}` : wTop.ptsDelta.toFixed(1)} vs media) al ${wTop.tsPct.toFixed(1)}% TS con ${wTop.usgEst.toFixed(1)}% USG.` });
  } else if (winnerPlayers.length >= 2 && winnerPlayers[0].points >= 26 && winnerPlayers[1].points >= 24 && winnerPlayers[0].points + winnerPlayers[1].points >= Math.max(55, winner.score * 0.48)) {
    const p1 = winnerPlayers[0];
    const p2 = winnerPlayers[1];
    const duoPts = p1.points + p2.points;
    candidates.push({ family: "star_duo_punch", axis: "star_outlier", score: 11 + (duoPts - 54) * 0.4, simple: `**Doble martillo ofensivo:** ${p1.playerName} (${p1.points} PTS) y ${p2.playerName} (${p2.points} PTS) se combinaron para ${duoPts} puntos, desbordando las ayudas de ${loser.shortName}.`, advanced: `**Doble gravedad ofensiva:** ${p1.playerName} (${p1.tsPct.toFixed(0)}% TS) y ${p2.playerName} (${p2.tsPct.toFixed(0)}% TS) generaron el ${(duoPts / Math.max(1, winner.score) * 100).toFixed(0)}% del marcador de ${winner.abbr} (${duoPts} PTS conjuntos).` });
  }
  const brokenRivalStreak = streakShifts.find((s) => s.status === "broken" && s.teamAbbr === loser.abbr && s.streakCount >= 6);
  const extendedWinnerStreak = streakShifts.find((s) => s.status === "extended" && s.teamAbbr === winner.abbr && s.streakCount >= 8);
  if (brokenRivalStreak) {
    candidates.push({ family: "snapped_rival_streak", axis: "rival_star", score: 11.4 + (brokenRivalStreak.streakCount - 5) * 0.55, simple: `**Racha cortada de ra\xEDz:** ${winner.shortName} fren\xF3 la racha de ${brokenRivalStreak.streakCount} partidos seguidos en ${brokenRivalStreak.thresholdLabel} de ${brokenRivalStreak.playerName}, dej\xE1ndolo esta noche en ${brokenRivalStreak.nightValueDisplay}.`, advanced: `**Ruptura de tendencia estad\xEDstica:** ${brokenRivalStreak.playerName} vio cortada su serie activa de ${brokenRivalStreak.streakCount} encuentros en ${brokenRivalStreak.thresholdLabel} (qued\xE1ndose en ${brokenRivalStreak.nightValueDisplay} frente a ${brokenRivalStreak.avgDuringStreak} de media en la racha).` });
  } else if (extendedWinnerStreak) {
    candidates.push({ family: "extended_winner_streak", axis: "star_outlier", score: 10.6 + (extendedWinnerStreak.streakCount - 7) * 0.45, simple: `**Racha en estado de gracia:** ${extendedWinnerStreak.playerName} prolong\xF3 a ${extendedWinnerStreak.streakCount} noches consecutivas su racha de ${extendedWinnerStreak.thresholdLabel} (${extendedWinnerStreak.nightValueDisplay} hoy) impulsando a ${winner.shortName}.`, advanced: `**Continuidad de racha \xE9lite:** ${extendedWinnerStreak.playerName} encaden\xF3 su ${extendedWinnerStreak.streakCount}\xBA partido consecutivo en ${extendedWinnerStreak.thresholdLabel} (${extendedWinnerStreak.nightValueDisplay}, promedio de ${extendedWinnerStreak.avgDuringStreak} en la serie).` });
  }
  if (wDoubleDigits >= 6 && (wDoubleDigits - lDoubleDigits >= 2 || !wTop || wTop.points <= 25)) {
    candidates.push({ family: "coral_collective_depth", axis: "depth", score: 10.6 + (wDoubleDigits - 5) * 1.45 + Math.max(0, wDoubleDigits - lDoubleDigits) * 0.65, simple: `**Victoria coral de toda la plantilla:** Hasta ${wDoubleDigits} jugadores de ${winner.shortName} sumaron dobles d\xEDgitos en anotaci\xF3n (por ${lDoubleDigits} en ${loser.shortName}), castigando cada rotaci\xF3n rival.`, advanced: `**Profundidad y reparto ofensivo:** ${wDoubleDigits} efectivos con \u226510 PTS sostuvieron los ${winnerLog.offRtg.toFixed(1)} OffRtg de ${winner.abbr} sin monopolio de uso (techo individual de ${wTop ? wTop.usgEst.toFixed(1) : "24.0"}% USG).` });
  } else {
    const benchRunPlayer = winnerPlayers.slice(2).filter((p) => p.plusMinus >= 17 && p.minutes >= 15 && margin <= 16).sort((a, b) => b.plusMinus - a.plusMinus)[0];
    if (benchRunPlayer) {
      candidates.push({ family: "rotation_plus_minus_run", axis: "depth", score: 10.3 + (benchRunPlayer.plusMinus - 15) * 0.38, simple: `**Parcial demoledor de rotaci\xF3n:** Los minutos en cancha de ${benchRunPlayer.playerName} arrojaron un +${benchRunPlayer.plusMinus} en el marcador (${benchRunPlayer.points}P \xB7 ${benchRunPlayer.rebounds}R \xB7 ${benchRunPlayer.assists}A en ${benchRunPlayer.minutes.toFixed(0)}m) para romper la igualdad.`, advanced: `**Impacto neto de rotaci\xF3n (+/-):** ${benchRunPlayer.playerName} inclin\xF3 los tramos puente con +${benchRunPlayer.plusMinus} en ${benchRunPlayer.minutes.toFixed(0)} MIN (${benchRunPlayer.gameScore.toFixed(1)} GmSc) en un choque de ${margin} pts de margen.` });
    }
  }
  if (winner.isBackToBack && !loser.isBackToBack) {
    candidates.push({ family: "b2b_resilience_win", axis: "context_pace", score: 10.6 + (isRoadWin ? 2 : 0) + (margin >= 9 ? 1 : 0), simple: `**Pulso f\xEDsico sin descanso:** Pese a jugar en segunda noche consecutiva (Back-to-Back)${isRoadWin ? " y a domicilio" : ""}, ${winner.shortName} sostuvo piernas y concentraci\xF3n ante un ${loser.shortName} descansado.`, advanced: `**Resiliencia en Back-to-Back (0 d\xEDas reposo):** Desafiando el peaje de calendario${isRoadWin ? " como visitante" : ""}, ${winner.abbr} firm\xF3 +${winner.netRtg.toFixed(1)} NetRtg (${winner.offRtg.toFixed(1)} OffRtg) a ${pace.toFixed(1)} Pace.` });
  } else if (loser.isBackToBack && !winner.isBackToBack && (loserLog.efgPct <= 49.5 || margin >= 10)) {
    candidates.push({ family: "rival_b2b_fatigue", axis: "context_pace", score: 10 + (margin >= 12 ? 1.4 : 0), simple: `**Factura f\xEDsica del calendario:** ${winner.shortName} impuso piernas frescas ante un ${loser.shortName} sin descanso (Back-to-Back) que acus\xF3 el desgaste en el tiro (${loserLog.fgPct.toFixed(1)}% TC).`, advanced: `**Asimetr\xEDa de descanso (rival en B2B):** La fatiga acumulada de ${loser.abbr} (0 d\xEDas de reposo) hundi\xF3 su tiro a ${loserLog.efgPct.toFixed(1)}% eFG y su balance a ${loserLog.netRtg.toFixed(1)} NetRtg.` });
  } else if (pace >= 105 || pace <= 93.5) {
    const isTrackMeet = pace >= 105;
    candidates.push({ family: isTrackMeet ? "fast_pace_track_meet" : "slow_pace_grind", axis: "context_pace", score: 9.5 + Math.abs(pace - 99.5) * 0.38, simple: isTrackMeet ? `**V\xE9rtigo a campo abierto:** El partido vol\xF3 a ${pace.toFixed(0)} posesiones (${totalPoints} puntos totales), un intercambio fren\xE9tico donde ${winner.shortName} ejecut\xF3 mejor en transici\xF3n.` : `**Guerra de trincheras a media pista:** Encuentro espeso de pocas posesiones (ritmo de ${pace.toFixed(0)}) donde ${winner.shortName} supo fabricar mejores tiros en est\xE1tico.`, advanced: isTrackMeet ? `**Imposici\xF3n de Pace alto (${pace.toFixed(1)}):** A ritmo de v\xE9rtigo, ${winner.abbr} maximiz\xF3 el intercambio con ${winnerLog.offRtg.toFixed(1)} OffRtg (${winnerLog.tsPct.toFixed(1)}% TS).` : `**Control de tempo bajo (${pace.toFixed(1)} Pace):** En batalla de media pista, ${winner.abbr} marc\xF3 diferencias desde el orden t\xE1ctico (+${winner.netRtg.toFixed(1)} NetRtg \xB7 ${winner.defRtg.toFixed(1)} DefRtg).` });
  }
  if (winnerLog.efgPct > loserLog.efgPct && (winnerLog.tsPct - loserLog.tsPct >= 8 || winnerLog.efgPct >= 60.5)) {
    const tsGap = winnerLog.tsPct - loserLog.tsPct;
    candidates.push({ family: "true_shooting_clinic", axis: "efficiency", score: 9.6 + Math.max(0, tsGap - 4) * 0.45 + Math.max(0, winnerLog.efgPct - 59) * 0.4, simple: `**Cl\xEDnica de punter\xEDa:** ${winner.shortName} roz\xF3 la excelencia en selecci\xF3n de tiro con un ${winnerLog.fgPct.toFixed(1)}% en tiros de campo (${winnerLog.efgPct.toFixed(1)}% efectivo) frente al ${loserLog.fgPct.toFixed(1)}% de ${loser.shortName}.`, advanced: `**Brecha de eficiencia real (+${tsGap.toFixed(1)} pp TS):** ${winner.abbr} escal\xF3 hasta ${winnerLog.tsPct.toFixed(1)}% TS (${winnerLog.efgPct.toFixed(1)}% eFG \xB7 ${winnerLog.offRtg.toFixed(1)} OffRtg) ante el ${loserLog.tsPct.toFixed(1)}% TS de ${loser.abbr}.` });
  }
  const ranked = [...candidates].sort((a, b) => {
    const effA = a.score - (usedFamilyCounts.get(a.family) ?? 0) * 2.25;
    const effB = b.score - (usedFamilyCounts.get(b.family) ?? 0) * 2.25;
    return effB - effA || b.score - a.score;
  });
  const picked = [];
  const usedAxes = new Set();
  for (const cand of ranked) {
    if (picked.length >= 2) break;
    if (usedAxes.has(cand.axis)) continue;
    picked.push(cand);
    usedAxes.add(cand.axis);
    if (cand.family === "paradox_won_shooting_worse") {
      if (fgaDiff >= 4) usedAxes.add("glass");
      if (ftmDiff >= 4) usedAxes.add("free_throws");
      if (fgaDiff >= 5 && tovDiff >= 4) usedAxes.add("ball_security");
    }
  }
  if (picked.length < 2) {
    const microLevers = [];
    if (margin <= 6 && !usedAxes.has("efficiency")) {
      const clutchEdgeSimple = tovDiff >= 2 && !usedAxes.has("ball_security") ? `cometiendo ${tovDiff} p\xE9rdidas menos (${winnerLog.tov} vs ${loserLog.tov})` : ftmDiff >= 3 && !usedAxes.has("free_throws") ? `sumando +${ftmDiff} puntos desde el tiro libre (${winnerLog.ftm}/${winnerLog.fta})` : pts2Diff >= 6 && !usedAxes.has("interior") ? `anotando +${pts2Diff} puntos en canastas de dos (${w2m}/${w2a})` : pts3Diff >= 6 && !usedAxes.has("perimeter") ? `convirtiendo ${fg3mDiff} triples m\xE1s (${winnerLog.fg3m}/${winnerLog.fg3a})` : `templando mejor el pulso en las posesiones finales (${winnerLog.ast} asistencias y ${winnerLog.tov} p\xE9rdidas)`;
      microLevers.push({ family: "clutch_micro_execution", axis: "efficiency", score: 8.5, simple: `**Sangre fr\xEDa en el alambre:** En un desenlace decidido por ${margin} puntos (${awaySide.score}-${homeSide.score}), ${winner.shortName} inclin\xF3 la balanza ${clutchEdgeSimple}.`, advanced: `**Ejecuci\xF3n en final apretado (+${margin}):** En pulso de 1\u20132 posesiones, ${winner.abbr} sostuvo +${winner.netRtg.toFixed(1)} NetRtg (${winner.offRtg.toFixed(1)} vs ${loser.offRtg.toFixed(1)} OffRtg) minimizando errores clave.` });
    }
    const zoneOptions = [{ val: pts2Diff, cand: { family: "micro_2pt_edge", axis: "interior", score: 8, simple: `**Ventaja dentro del arco:** ${winner.shortName} encontr\xF3 mejores penetraciones y tiros cortos con ${w2m}/${w2a} de dos (${w2Pct.toFixed(1)}%), sacando +${pts2Diff} puntos interiores a ${loser.shortName}.`, advanced: `**Renta en finalizaci\xF3n 2PT:** +${pts2Diff} pts en canastas de 2 para ${winner.abbr} (${w2m}/${w2a}, ${w2Pct.toFixed(1)}% vs ${l2m}/${l2a}, ${l2Pct.toFixed(1)}% de ${loser.abbr}).` } }, { val: pts3Diff, cand: { family: "micro_3pt_edge", axis: "perimeter", score: 8, simple: `**Mejor tino exterior:** Los ${winnerLog.fg3m} triples de ${winner.shortName} (${winnerLog.fg3Pct.toFixed(1)}%) frente a los ${loserLog.fg3m} de ${loser.shortName} aportaron un colch\xF3n de +${pts3Diff} puntos.`, advanced: `**Diferencial en el arco:** ${winner.abbr} sum\xF3 +${pts3Diff} pts desde el triple (${winnerLog.fg3m}/${winnerLog.fg3a} al ${winnerLog.fg3Pct.toFixed(1)}% vs ${loserLog.fg3m}/${loserLog.fg3a} de ${loser.abbr}).` } }, { val: ftmDiff * 1.15, cand: { family: "micro_ft_edge", axis: "free_throws", score: 8, simple: `**Renta desde el tiro libre:** ${winner.shortName} supo forzar personales (${winnerLog.ftm}/${winnerLog.fta} en libres por ${loserLog.ftm}/${loserLog.fta} de ${loser.shortName}) para amarrar +${ftmDiff} puntos.`, advanced: `**Renta en tiros libres (+${ftmDiff} pts):** ${winner.abbr} convirti\xF3 ${winnerLog.ftm}/${winnerLog.fta} TL (${winnerLog.ftPct.toFixed(0)}%) frente al ${loserLog.ftm}/${loserLog.fta} (${loserLog.ftPct.toFixed(0)}%) de ${loser.abbr}.` } }, { val: tovDiff * 2.2, cand: { family: "micro_tov_edge", axis: "ball_security", score: 8, simple: `**Pulso ganado en las p\xE9rdidas:** Cuidar mejor la posesi\xF3n (${winnerLog.tov} p\xE9rdidas de ${winner.shortName} frente a ${loserLog.tov} de ${loser.shortName}, con ${winnerLog.stl} robos) evit\xF3 rachas rivales.`, advanced: `**Control de p\xE9rdidas:** ${winner.abbr} oper\xF3 al ${winnerLog.tovPct.toFixed(1)}% TOV (${winnerLog.tov} p\xE9rdidas) frente al ${loserLog.tovPct.toFixed(1)}% TOV (${loserLog.tov} p\xE9rdidas) de ${loser.abbr}.` } }, { val: astDiff * 1.5, cand: { family: "micro_ast_edge", axis: "playmaking", score: 8, simple: `**Fluidez en media pista:** Con ${winnerLog.ast} asistencias (frente a ${loserLog.ast} de ${loser.shortName}), ${winner.shortName} gener\xF3 tiros m\xE1s c\xF3modos en los cuartos finales.`, advanced: `**Fluidez ofensiva:** ${winner.abbr} reparti\xF3 ${winnerLog.ast} AST (${wAstPctOfFgm.toFixed(0)}% de sus FGM asistidos) por ${loserLog.ast} AST de ${loser.abbr}.` } }];
    zoneOptions.sort((a, b) => b.val - a.val);
    for (const z of zoneOptions) {
      if (z.val > 0) microLevers.push(z.cand);
    }
    const bestPmPlayer = [...winnerPlayers].filter((p) => p.minutes >= 18).sort((a, b) => b.plusMinus - a.plusMinus || b.gameScore - a.gameScore)[0];
    if (bestPmPlayer && bestPmPlayer.plusMinus >= 4) {
      microLevers.push({ family: "on_court_lineup_swing", axis: "depth", score: 7.8, simple: `**Quinteto dominante en pista:** Con ${bestPmPlayer.playerName} sobre el parqu\xE9, ${winner.shortName} firm\xF3 un parcial de +${bestPmPlayer.plusMinus} en ${bestPmPlayer.minutes.toFixed(0)} minutos (${bestPmPlayer.points}P \xB7 ${bestPmPlayer.rebounds}R \xB7 ${bestPmPlayer.assists}A).`, advanced: `**Diferencial en pista (+/-):** Los minutos con ${bestPmPlayer.playerName} arrojaron +${bestPmPlayer.plusMinus} en ${bestPmPlayer.minutes.toFixed(0)}m (${bestPmPlayer.gameScore.toFixed(1)} GmSc \xB7 ${bestPmPlayer.tsPct.toFixed(0)}% TS).` });
    }
    microLevers.push({ family: "two_way_balance_fallback", axis: "defense", score: 7, simple: `**Solidez en ambos aros:** ${winner.shortName} combin\xF3 equilibrio anotador (${winner.score} puntos, ${winnerLog.fgm}/${winnerLog.fga} en tiros) y control atr\xE1s para cerrar el ${awaySide.score}-${homeSide.score}.`, advanced: `**Balance neto por posesi\xF3n:** ${winner.abbr} se impuso con +${winner.netRtg.toFixed(1)} NetRtg (${winner.offRtg.toFixed(1)} OffRtg vs ${winner.defRtg.toFixed(1)} DefRtg) a ${pace.toFixed(1)} posesiones.` });
    for (const fb of microLevers) {
      if (picked.length >= 2) break;
      if (usedAxes.has(fb.axis)) continue;
      picked.push(fb);
      usedAxes.add(fb.axis);
    }
  }
  for (const p of picked) {
    usedFamilyCounts.set(p.family, (usedFamilyCounts.get(p.family) ?? 0) + 1);
  }
  return { simple: picked.map((p) => p.simple), advanced: picked.map((p) => p.advanced) };
}
function isPostponedOrCancelledStatus(statusText?: string): boolean {
  return /\b(ppd|postponed|cancel|canceled|cancelled|suspend|suspended)\b/i.test(
    String(statusText || "")
  );
}
async function getAvailableGameDayDates(forceRefresh = false) {
  const [full, biosMap] = await Promise.all([
    getFullLeagueMemory(forceRefresh),
    getPlayerBiosMap(false),
  ]);
  const specialGames = await getCompletedSpecialExhibitionGames2027(biosMap, { forceRefresh });
  const dateEventMap = new Map();
  for (const t of full.teams) {
    for (const g of t.games) {
      const d = g.date.slice(0, 10);
      if (!d) continue;
      let entry = dateEventMap.get(d);
      if (!entry) {
        entry = { seasonLabel: g.seasonLabel, eventIds: new Set(), regularIds: new Set(), exhibitionIds: new Set(), specialEventLabel: "" };
        dateEventMap.set(d, entry);
      }
      entry.eventIds.add(g.eventId);
      entry.regularIds.add(g.eventId);
    }
  }
  for (const sg of specialGames) {
    const d = String(sg?.date || "").slice(0, 10);
    if (!d || !sg?.eventId) continue;
    let entry = dateEventMap.get(d);
    if (!entry) {
      entry = { seasonLabel: sg.seasonLabel || "2026-27", eventIds: new Set(), regularIds: new Set(), exhibitionIds: new Set(), specialEventLabel: "" };
      dateEventMap.set(d, entry);
    }
    entry.eventIds.add(sg.eventId);
    entry.exhibitionIds.add(sg.eventId);
    if (sg.competitionLabel && !entry.specialEventLabel) {
      entry.specialEventLabel = sg.competitionLabel;
    }
  }
  const availableDates = [...dateEventMap.entries()]
    .map(([date, info]) => ({
      date,
      seasonLabel: info.seasonLabel,
      gamesCount: info.eventIds.size,
      ...(info.exhibitionIds.size > 0 && info.regularIds.size === 0 ? { isExhibition: true } : {}),
      ...(info.specialEventLabel ? { specialEventLabel: info.specialEventLabel } : {}),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
  const liveOrScheduledToday = await fetchLiveScoreboardGames(void 0, forceRefresh);
  const incompleteLiveDates = new Set<string>();
  for (const lg of liveOrScheduledToday || []) {
    const lgDate = String(lg?.date || "").slice(0, 10);
    if (lgDate && !lg.isCompleted && !isPostponedOrCancelledStatus(lg?.statusText)) {
      incompleteLiveDates.add(lgDate);
    }
  }
  const latestCompletedOpt = availableDates.find((d) => !incompleteLiveDates.has(d.date)) || availableDates[0];
  return {
    availableDates,
    liveOrScheduledToday,
    incompleteLiveDates: [...incompleteLiveDates],
    latestCompletedDate: latestCompletedOpt?.date || null,
  };
}
async function getGameDayPayload(requestedDate, forceRefresh = false) {
  const [full, biosMap] = await Promise.all([
    getFullLeagueMemory(forceRefresh),
    getPlayerBiosMap(false),
  ]);
  const specialGames = await getCompletedSpecialExhibitionGames2027(biosMap, { forceRefresh });
  const specialGamesByEventId = new Map();
  const dateEventMap = new Map();
  for (const t of full.teams) {
    for (const g of t.games) {
      const d = g.date.slice(0, 10);
      if (!d) continue;
      let entry = dateEventMap.get(d);
      if (!entry) {
        entry = { seasonLabel: g.seasonLabel, eventIds: new Set(), regularIds: new Set(), exhibitionIds: new Set(), specialEventLabel: "" };
        dateEventMap.set(d, entry);
      }
      entry.eventIds.add(g.eventId);
      entry.regularIds.add(g.eventId);
    }
  }
  for (const sg of specialGames) {
    const d = String(sg?.date || "").slice(0, 10);
    if (!d || !sg?.eventId) continue;
    specialGamesByEventId.set(sg.eventId, sg);
    let entry = dateEventMap.get(d);
    if (!entry) {
      entry = { seasonLabel: sg.seasonLabel || "2026-27", eventIds: new Set(), regularIds: new Set(), exhibitionIds: new Set(), specialEventLabel: "" };
      dateEventMap.set(d, entry);
    }
    entry.eventIds.add(sg.eventId);
    entry.exhibitionIds.add(sg.eventId);
    if (sg.competitionLabel && !entry.specialEventLabel) {
      entry.specialEventLabel = sg.competitionLabel;
    }
  }
  const availableDates = [...dateEventMap.entries()]
    .map(([date, info]) => ({
      date,
      seasonLabel: info.seasonLabel,
      gamesCount: info.eventIds.size,
      ...(info.exhibitionIds.size > 0 && info.regularIds.size === 0 ? { isExhibition: true } : {}),
      ...(info.specialEventLabel ? { specialEventLabel: info.specialEventLabel } : {}),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
  const liveOrScheduledToday = await fetchLiveScoreboardGames(void 0, forceRefresh);
  const incompleteLiveDates = new Set<string>();
  for (const lg of liveOrScheduledToday || []) {
    const lgDate = String(lg?.date || "").slice(0, 10);
    if (lgDate && !lg.isCompleted && !isPostponedOrCancelledStatus(lg?.statusText)) {
      incompleteLiveDates.add(lgDate);
    }
  }
  const latestCompletedOpt = availableDates.find((d) => !incompleteLiveDates.has(d.date)) || availableDates[0];
  const cleanReq = (requestedDate || "").slice(0, 10);
  const selectedOpt = (cleanReq ? availableDates.find((d) => d.date === cleanReq) : null) || latestCompletedOpt;
  const selectedDate = selectedOpt?.date || (new Date()).toISOString().slice(0, 10);
  const seasonLabel = selectedOpt?.seasonLabel || "2026-27";
  const eventIdsSet = dateEventMap.get(selectedDate)?.eventIds || new Set();
  const seasonTotals = [];
  for (const t of full.teams) {
    for (const g of t.games) {
      if (g.seasonLabel === seasonLabel && g.isHome) {
        seasonTotals.push(g.totalPoints);
      }
    }
  }
  const leagueAvgTotalPoints = seasonTotals.length > 0 ? round1(meanNums(seasonTotals)) : 228.4;
  const nightLinesByEventSide = new Map();
  const allNightLines = [];
  const explosions = [];
  const slumps = [];
  const roleShifts = [];
  const streakShifts = [];
  const activeStreaksCfg = getAutoStreaksConfig();
  const activeNotifCfg = await loadMilestoneNotificationsConfig(forceRefresh);
  const compiledGamedayStreakRules = compileUnifiedPlayerStreakRules(activeStreaksCfg, 0);
  const specialGamesForDate = specialGames.filter((sg) => String(sg?.date || "").slice(0, 10) === selectedDate);
  const playersByIdMap = new Map();
  for (const plMem of full.allPlayers) {
    playersByIdMap.set(plMem.id, plMem);
  }
  const nightEvaluations = [];
  for (const p of full.allPlayers) {
    const nightIdx = p.games.findIndex((g2) => eventIdsSet.has(g2.eventId) || g2.date.slice(0, 10) === selectedDate);
    if (nightIdx === -1) continue;
    nightEvaluations.push({ p, g: p.games[nightIdx], nightIdx, isExhibitionGame: false });
  }
  for (const sg of specialGamesForDate) {
    for (const pl of sg.playerLogs || []) {
      const existingP = playersByIdMap.get(String(pl.playerId));
      const pRef = existingP || {
        id: String(pl.playerId),
        name: String(pl.playerName || pl.playerId),
        teamAbbr: String(pl.teamAbbr || ""),
        position: String(pl.position || "G-F"),
        games: [],
      };
      nightEvaluations.push({ p: pRef, g: pl, nightIdx: -1, isExhibitionGame: true });
    }
  }
  for (const evalItem of nightEvaluations) {
    const { p, g, nightIdx, isExhibitionGame } = evalItem;
    const nightTeamAbbr = g.teamAbbr || p.teamAbbr;
    const priorGames = isExhibitionGame
      ? (p.games || []).slice(0, 25)
      : p.games.filter((_, idx) => idx !== nightIdx).slice(0, 25);
    let baselinePool = [...priorGames];

    // Prior Supplementation: If active season sample is small (< 15 games),
    // supplement baseline with previous season games to avoid small-sample volatility.
    // For rookies/debutants with NO prior NBA history (like Kon Knueppel), fill missing slots
    // with standard NBA rotation expectations so an explosive debut registers as an outlier!
    if (baselinePool.length < 15) {
      const pPrev = full.s2026?.playersById?.get(p.id) || full.s2025?.playersById?.get(p.id);
      if (pPrev && Array.isArray(pPrev.games) && pPrev.games.length > 0) {
        const needed = 15 - baselinePool.length;
        baselinePool = [...baselinePool, ...pPrev.games.slice(0, needed)];
      } else {
        const needed = 15 - baselinePool.length;
        const posUp = (p.position || "").toUpperCase();
        const isGuard = posUp.includes("G");
        const isCenter = posUp.includes("C");
        const defaultPts = isGuard ? 10.5 : isCenter ? 9.2 : 10.0;
        const defaultReb = isCenter ? 6.5 : isGuard ? 2.8 : 4.2;
        const defaultAst = isGuard ? 3.8 : 1.8;
        const default3pm = isGuard ? 1.4 : isCenter ? 0.3 : 1.0;

        for (let k = 0; k < needed; k++) {
          baselinePool.push({
            points: defaultPts,
            rebounds: defaultReb,
            assists: defaultAst,
            fg3m: default3pm,
            minutes: 18.0,
            gameScore: 7.5,
            tsPct: 54.0,
            usgEst: 18.5,
            fga: 8.5,
            fgm: 4.0,
            stocks: 1.2,
          });
        }
      }
    }
    if (baselinePool.length === 0) baselinePool = p.games;
    const ptsAvg = round1(meanNums(baselinePool.map((x) => x.points)));
    const ptsSd = Math.max(2.6, stdDevNums(baselinePool.map((x) => x.points)));
    const gmScAvg = round1(meanNums(baselinePool.map((x) => x.gameScore)));
    const minAvg = round1(meanNums(baselinePool.map((x) => x.minutes)));
    const tsAvg = round1(meanNums(baselinePool.map((x) => x.tsPct)));
    const usgAvg = round1(meanNums(baselinePool.map((x) => x.usgEst)));
    const fgaAvg = round1(meanNums(baselinePool.map((x) => x.fga)));
    const ptsDelta = round1(g.points - ptsAvg);
    const staticSched = isExhibitionGame ? null : staticScheduleByGameId.get(g.eventId);
    const resolvedIsHome = staticSched
      ? (nightTeamAbbr === staticSched.homeAbbr || p.teamAbbr === staticSched.homeAbbr)
      : Boolean(g.isHome);
    const line = { playerId: p.id, playerName: p.name, teamAbbr: nightTeamAbbr, position: p.position, opponentAbbr: g.opponentAbbr, isHome: resolvedIsHome, result: g.result, isStarter: typeof g.isStarter === "boolean" ? g.isStarter : void 0, minutes: g.minutes, points: g.points, rebounds: g.rebounds, oreb: g.oreb, assists: g.assists, steals: g.steals, blocks: g.blocks, stocks: g.stocks, turnovers: g.turnovers, fgm: g.fgm, fga: g.fga, fg3m: g.fg3m, fg3a: g.fg3a, ftm: g.ftm, fta: g.fta, plusMinus: g.plusMinus, tsPct: g.tsPct, efgPct: g.efgPct, usgEst: g.usgEst, gameScore: g.gameScore, ptsBaselineAvg: ptsAvg, ptsDelta, gmScBaselineAvg: gmScAvg };
    allNightLines.push(line);
    const sideKey = `${g.eventId}:${resolvedIsHome ? "home" : "away"}`;
    const bucket = nightLinesByEventSide.get(sideKey) || [];
    bucket.push(line);
    nightLinesByEventSide.set(sideKey, bucket);
    if (baselinePool.length >= 3) {
      const zPts = round1((g.points - ptsAvg) / ptsSd);
      const rebAvg = round1(meanNums(baselinePool.map((x) => x.rebounds)));
      const rebSd = Math.max(1.8, stdDevNums(baselinePool.map((x) => x.rebounds)));
      const zReb = round1((g.rebounds - rebAvg) / rebSd);
      const astAvg = round1(meanNums(baselinePool.map((x) => x.assists)));
      const astSd = Math.max(1.8, stdDevNums(baselinePool.map((x) => x.assists)));
      const zAst = round1((g.assists - astAvg) / astSd);
      const fg3mAvg = round1(meanNums(baselinePool.map((x) => x.fg3m)));
      const fg3mSd = Math.max(1.0, stdDevNums(baselinePool.map((x) => x.fg3m)));
      const z3PM = round1((g.fg3m - fg3mAvg) / fg3mSd);
      const gmScSd = Math.max(2.5, stdDevNums(baselinePool.map((x) => x.gameScore)));
      const zGmSc = round1((g.gameScore - gmScAvg) / gmScSd);
      const tovAvg = round1(meanNums(baselinePool.map((x) => x.turnovers || 0)));
      const foulsAvg = round1(meanNums(baselinePool.map((x) => x.fouls || 0)));
      const nightStocks = Number(g.stocks ?? ((g.steals || 0) + (g.blocks || 0))) || 0;
      const stocksAvg = round1(meanNums(baselinePool.map((x) => Number(x.stocks ?? ((x.steals || 0) + (x.blocks || 0))) || 0)));
      const stocksSd = Math.max(1.0, stdDevNums(baselinePool.map((x) => Number(x.stocks ?? ((x.steals || 0) + (x.blocks || 0))) || 0)));
      const zStocks = round1((nightStocks - stocksAvg) / stocksSd);

      const maxZ = Math.max(zPts, zGmSc, zReb, zAst, z3PM, zStocks);
      const minDiff = round1(g.minutes - minAvg);
      const tsDiff = round1(g.tsPct - tsAvg);

      const cfg = getGamedayThresholdsConfig();
      const categoryOrder = normalizeExplosionCategoryOrder(cfg.explosionCategoryOrder);
      const orderRank = new Map(categoryOrder.map((id, idx) => [id, idx]));

      const isPtsExplosion = zPts >= (cfg.explosionZScoreThreshold - 0.45) && ptsDelta >= (cfg.explosionScoringPtsDelta - 1.5);
      const isGmScExplosion = zGmSc >= (cfg.explosionZScoreThreshold - 0.4) && (g.gameScore - gmScAvg) >= 6.0;
      const isShootingExplosion = tsDiff >= cfg.explosionShootingTsDiff && g.fga >= 6 && g.points >= 12;
      const isRebExplosion = zReb >= cfg.explosionZScoreThreshold && (g.rebounds - rebAvg) >= cfg.explosionRebDelta && g.rebounds >= cfg.explosionRebMinTotal;
      const isAstExplosion = zAst >= cfg.explosionZScoreThreshold && (g.assists - astAvg) >= cfg.explosionAstDelta && g.assists >= cfg.explosionAstMinTotal;
      const is3pExplosion = z3PM >= cfg.explosionZScoreThreshold && (g.fg3m - fg3mAvg) >= cfg.explosion3pDelta && g.fg3m >= cfg.explosion3pMinMade;
      const isStocksExplosion = (nightStocks >= cfg.explosionStocksMinTotal && (nightStocks - stocksAvg) >= cfg.explosionStocksDelta) || (nightStocks >= (cfg.explosionStocksMinTotal + 1) && zStocks >= 1.6);

      // Evaluar Récord Personal de Carrera (Career High histórico unificado con los baremos de Notificaciones)
      // Nota: partidos especiales de exhibición (006..., como Final NBA Cup) no computan como récord oficial de Temporada Regular
      let brokenCareerHighs = [];
      if (!isExhibitionGame && seasonLabel === "2026-27") {
        const chrono27 = p.games
          .filter((x) => !x.seasonLabel || x.seasonLabel === "2026-27")
          .slice()
          .reverse();
        const gIdx27 = chrono27.findIndex((x) => x.eventId === g.eventId);
        if (gIdx27 >= 0) {
          const chBase = getPlayerPriorCareerBaseline(p.id, chrono27, gIdx27);
          brokenCareerHighs = evaluateBrokenCareerHighs(g, chBase, activeNotifCfg);
        }
      }
      const isCareerHighExplosion = brokenCareerHighs.length > 0;

      // Evaluar todas las categorías de explosión de forma independiente (sin "Expansión de minutos y rol", ya cubierta en 04A)
      const triggeredMetrics = [];

      if (isCareerHighExplosion) {
        const mainCh = brokenCareerHighs[0];
        const chDiff = mainCh.val - mainCh.prev;
        const chSummary = brokenCareerHighs
          .map((b) => `${b.val} ${b.label} (antes: ${b.prev})`)
          .join(" · ");
        triggeredMetrics.push({
          id: "career_high",
          tag: "Récord personal de carrera",
          shortLabel: "Career High",
          metricKey: mainCh.metricKey,
          metricLabel: `Récord de Carrera (${mainCh.label})`,
          nightDisplay: `${mainCh.val} ${mainCh.label}`,
          baselineDisplay: `récord previo ${mainCh.prev}`,
          deltaDisplay: `+${chDiff} ${mainCh.label}`,
          deltaNumeric: chDiff,
          detailSimple: `Firmó un nuevo récord personal de carrera: ${chSummary}.`,
        });
      }

      if (isPtsExplosion) {
        triggeredMetrics.push({
          id: "scoring",
          tag: "Exhibición anotadora",
          shortLabel: "Anotación",
          metricKey: "points",
          metricLabel: "Puntos",
          nightDisplay: `${g.points} PTS`,
          baselineDisplay: `${ptsAvg.toFixed(1)} PTS`,
          deltaDisplay: `+${ptsDelta.toFixed(1)}`,
          deltaNumeric: ptsDelta,
          detailSimple: `Anotó ${g.points} PTS (+${ptsDelta.toFixed(1)} vs media de ${ptsAvg.toFixed(1)} en 2026-27) con ${g.fgm}/${g.fga} TC.`,
        });
      }

      if (isShootingExplosion) {
        triggeredMetrics.push({
          id: "shooting",
          tag: "Explosión de puntería",
          shortLabel: "Puntería (TS%)",
          metricKey: "tsPct",
          metricLabel: "Puntería (TS%)",
          nightDisplay: `${g.tsPct.toFixed(1)}% TS`,
          baselineDisplay: `${tsAvg.toFixed(1)}%`,
          deltaDisplay: `+${tsDiff.toFixed(1)} pp`,
          deltaNumeric: tsDiff,
          detailSimple: `Anotó ${g.points} PTS con una puntería sobresaliente del ${g.tsPct.toFixed(1)}% TS (+${tsDiff.toFixed(1)} pp respecto a su media de ${tsAvg.toFixed(1)}% en 2026-27, con ${g.fgm}/${g.fga} TC).`,
        });
      }

      if (is3pExplosion) {
        const diff3p = round1(g.fg3m - fg3mAvg);
        triggeredMetrics.push({
          id: "threes",
          tag: "Explosión desde el triple",
          shortLabel: "Triples",
          metricKey: "fg3m",
          metricLabel: "Triples (3PM)",
          nightDisplay: `${g.fg3m} Triples (${g.fg3m}/${g.fg3a})`,
          baselineDisplay: `${fg3mAvg.toFixed(1)} 3PM`,
          deltaDisplay: `+${diff3p.toFixed(1)}`,
          deltaNumeric: diff3p,
          detailSimple: `Anotó ${g.fg3m} triples (${g.fg3m}/${g.fg3a}) sumando ${g.points} PTS (+${diff3p.toFixed(1)} triples respecto a su media de ${fg3mAvg.toFixed(1)} en 2026-27).`,
        });
      }

      if (isRebExplosion) {
        const diffReb = round1(g.rebounds - rebAvg);
        triggeredMetrics.push({
          id: "rebounds",
          tag: "Dominio en el rebote",
          shortLabel: "Rebotes",
          metricKey: "rebounds",
          metricLabel: "Rebotes",
          nightDisplay: `${g.rebounds} REB`,
          baselineDisplay: `${rebAvg.toFixed(1)} REB`,
          deltaDisplay: `+${diffReb.toFixed(1)}`,
          deltaNumeric: diffReb,
          detailSimple: `Capturó ${g.rebounds} REB (+${diffReb.toFixed(1)} respecto a su media de ${rebAvg.toFixed(1)} en 2026-27) y sumó ${g.points} PTS.`,
        });
      }

      if (isAstExplosion) {
        const diffAst = round1(g.assists - astAvg);
        triggeredMetrics.push({
          id: "assists",
          tag: "Recital en la dirección",
          shortLabel: "Asistencias",
          metricKey: "assists",
          metricLabel: "Asistencias",
          nightDisplay: `${g.assists} AST`,
          baselineDisplay: `${astAvg.toFixed(1)} AST`,
          deltaDisplay: `+${diffAst.toFixed(1)}`,
          deltaNumeric: diffAst,
          detailSimple: `Repartió ${g.assists} AST (+${diffAst.toFixed(1)} respecto a su media de ${astAvg.toFixed(1)} en 2026-27) y anotó ${g.points} PTS.`,
        });
      }

      if (isStocksExplosion) {
        const diffStocks = round1(nightStocks - stocksAvg);
        triggeredMetrics.push({
          id: "stocks",
          tag: "Muralla defensiva (Stocks)",
          shortLabel: "Stocks",
          metricKey: "stocks",
          metricLabel: "Robos + Tapones (Stocks)",
          nightDisplay: `${nightStocks} STOCKS (${g.steals || 0} ROB / ${g.blocks || 0} TAP)`,
          baselineDisplay: `${stocksAvg.toFixed(1)} Stocks`,
          deltaDisplay: `+${diffStocks.toFixed(1)}`,
          deltaNumeric: diffStocks,
          detailSimple: `Despliegue defensivo de impacto con ${nightStocks} stocks (${g.steals || 0} robos y ${g.blocks || 0} tapones, +${diffStocks.toFixed(1)} vs media de ${stocksAvg.toFixed(1)} en 2026-27), aportando además ${g.points} PTS.`,
        });
      }

      const qualifiesExplosion =
        isCareerHighExplosion ||
        isPtsExplosion ||
        isGmScExplosion ||
        isRebExplosion ||
        isAstExplosion ||
        is3pExplosion ||
        isStocksExplosion;

      if (qualifiesExplosion) {
        // Ordenar las categorías activadas según la jerarquía inteligente configurada en Admin
        triggeredMetrics.sort(
          (a, b) => (orderRank.get(a.id) ?? 99) - (orderRank.get(b.id) ?? 99)
        );

        let driverTag = "Despliegue estadístico sobresaliente";
        let triggerCategoryId = "overall";
        let triggerMetricKey = "points";
        let triggerMetricLabel = "Puntos";
        let triggerNightDisplay = `${g.points} PTS`;
        let triggerBaselineDisplay = `${ptsAvg.toFixed(1)} PTS`;
        let triggerDeltaDisplay = `+${ptsDelta.toFixed(1)}`;
        let triggerDeltaNumeric = ptsDelta;
        let driverDetailSimple = `Anotó ${g.points} PTS (+${ptsDelta.toFixed(1)} vs media de ${ptsAvg.toFixed(1)} en 2026-27) con ${g.fgm}/${g.fga} TC.`;

        if (triggeredMetrics.length > 0) {
          const primary = triggeredMetrics[0];
          driverTag = primary.tag;
          triggerCategoryId = primary.id;
          triggerMetricKey = primary.metricKey;
          triggerMetricLabel = primary.metricLabel;
          triggerNightDisplay = primary.nightDisplay;
          triggerBaselineDisplay = primary.baselineDisplay;
          triggerDeltaDisplay = primary.deltaDisplay;
          triggerDeltaNumeric = primary.deltaNumeric;
          driverDetailSimple = primary.detailSimple;
        } else if (priorGames.length === 0) {
          driverTag = "Reaparición / Debut de temporada";
          triggerCategoryId = "debut";
          driverDetailSimple = `Debutó en la temporada sumando ${g.points} PTS (+${ptsDelta.toFixed(1)} vs su media anterior de ${ptsAvg.toFixed(1)} en 2026-27) en ${g.minutes.toFixed(0)} MIN.`;
        }

        const secondaryHighlights = triggeredMetrics.slice(1);

        explosions.push({
          playerId: p.id,
          playerName: p.name,
          teamAbbr: nightTeamAbbr,
          position: p.position,
          opponentAbbr: g.opponentAbbr,
          isHome: g.isHome,
          result: g.result,
          scoreDisplay: g.scoreDisplay,
          kind: "explosion",
          minutes: g.minutes,
          minutesAvg: minAvg,
          minutesDelta: round1(g.minutes - minAvg),
          points: g.points,
          ptsAvg,
          ptsDelta,
          rebounds: g.rebounds,
          rebAvg,
          assists: g.assists,
          astAvg,
          stocks: nightStocks,
          turnovers: g.turnovers,
          fgm: g.fgm,
          fga: g.fga,
          fgaAvg,
          fg3m: g.fg3m,
          fg3a: g.fg3a,
          fg3mAvg,
          tsPct: g.tsPct,
          tsAvg,
          usgEst: g.usgEst,
          usgAvg,
          usgDelta: round1(g.usgEst - usgAvg),
          plusMinus: g.plusMinus,
          gameScore: g.gameScore,
          gmScAvg,
          singleNightZ: maxZ,
          driverTag,
          triggerCategoryId,
          triggerMetricKey,
          triggerMetricLabel,
          triggerNightDisplay,
          triggerBaselineDisplay,
          triggerDeltaDisplay,
          triggerDeltaNumeric,
          triggerIsPositive: true,
          triggerSeasonScope: "2026-27",
          triggeredMetrics,
          secondaryHighlights,
          careerHighBroken: brokenCareerHighs.length > 0 ? brokenCareerHighs : undefined,
          driverDetailSimple,
          driverDetailAdvanced: `Z +${maxZ.toFixed(1)}σ · TS% ${g.tsPct.toFixed(1)}% (base 2026-27: ${tsAvg.toFixed(1)}%) · USG ${g.usgEst.toFixed(1)}% · GmSc ${g.gameScore.toFixed(1)}.`
        });
      }
      const isEstablishedStarter = minAvg >= cfg.starterMinMinutesAvg && (ptsAvg >= cfg.starterMinPointsAvg || rebAvg >= 8.0 || astAvg >= 5.5) && g.minutes >= 16;
      if (isEstablishedStarter) {
        const isFoulTrouble = (g.fouls >= cfg.slumpFoulsTroubleCount || (g.fouls >= 4 && minDiff <= -cfg.slumpFoulsMinutesCut)) && (ptsDelta <= -5 || g.gameScore <= 8);
        const isTurnoverDisaster = g.turnovers >= cfg.slumpTurnoversCount && (g.turnovers - tovAvg) >= cfg.slumpTurnoversDelta && (ptsDelta <= -4 || g.gameScore <= 8);
        const is3pDisaster = fg3mAvg >= cfg.slump3pSpecialistAvg && g.fg3a >= 5 && g.fg3m <= 1 && (g.fg3m - fg3mAvg) <= -cfg.slump3pDropDelta && ptsDelta <= -4;
        const isShootingSlump = (g.tsPct < cfg.slumpShootingMaxTsPct || tsDiff <= -cfg.slumpShootingTsDrop) && ptsDelta <= -5;
        const isAstBlackout = astAvg >= cfg.slumpAstFacilitatorAvg && (g.assists - astAvg) <= -cfg.slumpAstDropDelta && g.assists <= 3 && ptsDelta <= -4;
        const isRebBlackout = rebAvg >= cfg.slumpRebInteriorAvg && (g.rebounds - rebAvg) <= -cfg.slumpRebDropDelta && g.rebounds <= 4 && ptsDelta <= -4;
        const isMinutesCut = minDiff <= -cfg.slumpMinutesCutDelta && ptsDelta <= -6;
        const isScoringDrop = ptsDelta <= -cfg.slumpScoringDropPts;

        if (isFoulTrouble || isTurnoverDisaster || is3pDisaster || isShootingSlump || isAstBlackout || isRebBlackout || isMinutesCut || isScoringDrop) {
          let driverTag = "Frenado por la defensa";
          let triggerMetricKey = "points";
          let triggerMetricLabel = "Puntos";
          let triggerNightDisplay = `${g.points} PTS`;
          let triggerBaselineDisplay = `${ptsAvg.toFixed(1)} PTS`;
          let triggerDeltaDisplay = `${ptsDelta.toFixed(1)}`;
          let triggerDeltaNumeric = ptsDelta;
          let driverDetailSimple = `Se quedó en ${g.points} PTS (${ptsDelta.toFixed(1)} respecto a su media de ${ptsAvg.toFixed(1)} en 2026-27) con ${g.fgm}/${g.fga} en tiros.`;

          if (isFoulTrouble) {
            driverTag = "Lastrado por faltas";
            triggerMetricKey = "fouls";
            triggerMetricLabel = "Faltas / Minutos";
            triggerNightDisplay = `${g.fouls} Faltas (${g.minutes.toFixed(0)}m)`;
            triggerBaselineDisplay = `${foulsAvg.toFixed(1)} Faltas (${minAvg.toFixed(0)}m)`;
            const diffFouls = round1(g.fouls - foulsAvg);
            triggerDeltaDisplay = `+${diffFouls.toFixed(1)} faltas (${minDiff.toFixed(0)}m)`;
            triggerDeltaNumeric = diffFouls;
            driverDetailSimple = `Problemas de faltas (${g.fouls} personales) limitaron su minutaje a ${g.minutes.toFixed(0)} MIN (${minDiff.toFixed(0)}m vs media de ${minAvg.toFixed(0)}m), quedándose en ${g.points} PTS.`;
          } else if (isTurnoverDisaster) {
            driverTag = "Sangría de pérdidas";
            triggerMetricKey = "turnovers";
            triggerMetricLabel = "Pérdidas de Balón";
            triggerNightDisplay = `${g.turnovers} Pérdidas`;
            triggerBaselineDisplay = `${tovAvg.toFixed(1)} TOV`;
            const diffTov = round1(g.turnovers - tovAvg);
            triggerDeltaDisplay = `+${diffTov.toFixed(1)} TOV`;
            triggerDeltaNumeric = diffTov;
            driverDetailSimple = `Cometió ${g.turnovers} pérdidas (+${diffTov.toFixed(1)} vs media de ${tovAvg.toFixed(1)} en 2026-27), lastrando el ritmo de su equipo y quedándose en ${g.points} PTS.`;
          } else if (is3pDisaster) {
            driverTag = "Pólvora mojada desde el triple";
            triggerMetricKey = "fg3m";
            triggerMetricLabel = "Triples (3PM)";
            triggerNightDisplay = `${g.fg3m}/${g.fg3a} Triples`;
            triggerBaselineDisplay = `${fg3mAvg.toFixed(1)} 3PM`;
            const diff3p = round1(g.fg3m - fg3mAvg);
            triggerDeltaDisplay = `${diff3p.toFixed(1)} 3PM`;
            triggerDeltaNumeric = diff3p;
            driverDetailSimple = `Noche aciaga desde el perímetro con solo ${g.fg3m}/${g.fg3a} en triples (${diff3p.toFixed(1)} vs media de ${fg3mAvg.toFixed(1)} en 2026-27), sumando solo ${g.points} PTS.`;
          } else if (isShootingSlump) {
            driverTag = "Atasco en el tiro";
            triggerMetricKey = "tsPct";
            triggerMetricLabel = "Puntería (TS%)";
            triggerNightDisplay = `${g.tsPct.toFixed(1)}% TS`;
            triggerBaselineDisplay = `${tsAvg.toFixed(1)}%`;
            triggerDeltaDisplay = `${tsDiff.toFixed(1)} pp`;
            triggerDeltaNumeric = tsDiff;
            driverDetailSimple = `Se quedó en ${g.points} PTS (${ptsDelta.toFixed(1)} vs media de ${ptsAvg.toFixed(1)} en 2026-27) con solo ${g.tsPct.toFixed(1)}% TS (${tsDiff.toFixed(1)} pp vs media habitual de ${tsAvg.toFixed(1)}%, ${g.fgm}/${g.fga} TC).`;
          } else if (isAstBlackout) {
            driverTag = "Apagón en la dirección";
            triggerMetricKey = "assists";
            triggerMetricLabel = "Asistencias";
            triggerNightDisplay = `${g.assists} AST`;
            triggerBaselineDisplay = `${astAvg.toFixed(1)} AST`;
            const diffAst = round1(g.assists - astAvg);
            triggerDeltaDisplay = `${diffAst.toFixed(1)} AST`;
            triggerDeltaNumeric = diffAst;
            driverDetailSimple = `Repartió solo ${g.assists} asistencias (${diffAst.toFixed(1)} vs su media de ${astAvg.toFixed(1)} en 2026-27) y sumó ${g.points} PTS.`;
          } else if (isRebBlackout) {
            driverTag = "Superado en el cristal";
            triggerMetricKey = "rebounds";
            triggerMetricLabel = "Rebotes";
            triggerNightDisplay = `${g.rebounds} REB`;
            triggerBaselineDisplay = `${rebAvg.toFixed(1)} REB`;
            const diffReb = round1(g.rebounds - rebAvg);
            triggerDeltaDisplay = `${diffReb.toFixed(1)} REB`;
            triggerDeltaNumeric = diffReb;
            driverDetailSimple = `Capturó solo ${g.rebounds} rebotes (${diffReb.toFixed(1)} vs su media de ${rebAvg.toFixed(1)} en 2026-27) y sumó ${g.points} PTS.`;
          } else if (isMinutesCut) {
            driverTag = "Minutos recortados en rotación";
            triggerMetricKey = "minutes";
            triggerMetricLabel = "Minutos en Pista";
            triggerNightDisplay = `${g.minutes.toFixed(0)} MIN`;
            triggerBaselineDisplay = `${minAvg.toFixed(0)} MIN`;
            triggerDeltaDisplay = `${minDiff.toFixed(0)} MIN`;
            triggerDeltaNumeric = minDiff;
            driverDetailSimple = `Su presencia cayó a ${g.minutes.toFixed(0)} minutos (${minDiff.toFixed(0)}m vs media de ${minAvg.toFixed(0)}m), anotando solo ${g.points} PTS.`;
          }

          slumps.push({
            playerId: p.id,
            playerName: p.name,
            teamAbbr: nightTeamAbbr,
            position: p.position,
            opponentAbbr: g.opponentAbbr,
            isHome: g.isHome,
            result: g.result,
            scoreDisplay: g.scoreDisplay,
            kind: "slump",
            minutes: g.minutes,
            minutesAvg: minAvg,
            minutesDelta: minDiff,
            points: g.points,
            ptsAvg,
            ptsDelta,
            rebounds: g.rebounds,
            assists: g.assists,
            stocks: g.stocks,
            turnovers: g.turnovers,
            fgm: g.fgm,
            fga: g.fga,
            fgaAvg,
            fg3m: g.fg3m,
            fg3a: g.fg3a,
            tsPct: g.tsPct,
            tsAvg,
            usgEst: g.usgEst,
            usgAvg,
            usgDelta: round1(g.usgEst - usgAvg),
            plusMinus: g.plusMinus,
            gameScore: g.gameScore,
            gmScAvg,
            singleNightZ: zPts,
            driverTag,
            triggerMetricKey,
            triggerMetricLabel,
            triggerNightDisplay,
            triggerBaselineDisplay,
            triggerDeltaDisplay,
            triggerDeltaNumeric,
            triggerIsPositive: false,
            triggerSeasonScope: "2026-27",
            driverDetailSimple,
            driverDetailAdvanced: `Z ${zPts.toFixed(1)}σ · TS% ${g.tsPct.toFixed(1)}% vs ${tsAvg.toFixed(1)}% en 2026-27 · USG ${g.usgEst.toFixed(1)}%.`
          });
        }
      }
      const minDelta = round1(g.minutes - minAvg);
      const usgDelta = round1(g.usgEst - usgAvg);
      if (minDelta >= 7.5 && g.minutes >= 24 || usgDelta >= 7.5 && g.minutes >= 20) {
        const shiftType = minDelta >= 6.5 && usgDelta >= 6 ? "dual_breakout" : minDelta >= 7.5 ? "minutes_spike" : "usage_spike";
        roleShifts.push({ playerId: p.id, playerName: p.name, teamAbbr: nightTeamAbbr, position: p.position, opponentAbbr: g.opponentAbbr, isHome: g.isHome, result: g.result, minutes: g.minutes, minutesAvg: minAvg, minutesDelta: minDelta, usgEst: g.usgEst, usgAvg, usgDelta, points: g.points, rebounds: g.rebounds, assists: g.assists, fga: g.fga, fgaAvg, plusMinus: g.plusMinus, gameScore: g.gameScore, shiftType, headlineSimple: `Salto a ${g.minutes.toFixed(0)} minutos (+${minDelta.toFixed(1)} vs media) con ${g.points} PTS y ${g.fga} tiros.`, headlineAdvanced: `${g.minutes.toFixed(0)} MIN (+${minDelta.toFixed(1)}) \xB7 ${g.usgEst.toFixed(1)}% USG (${usgDelta >= 0 ? "+" : ""}${usgDelta.toFixed(1)} pp) \xB7 ${g.fga} FGA (base ${fgaAvg.toFixed(1)}).` });
      }
    }
    if (isExhibitionGame || nightIdx < 0) continue;
    const gamesFromNightDesc = p.games.slice(nightIdx);
    const olderChrono = p.games.slice(nightIdx + 1);
    let bestPlayerShift: any = null;
    let bestPlayerPriority = 999;
    let bestPlayerScore = -1;
    for (const sr of compiledGamedayStreakRules) {
      const hitTonight = sr.check(g);
      let candidateShift: any = null;
      let candidateScore = -1;
      if (hitTonight) {
        const dyn = evaluateBestDynamicPlayerStreak(gamesFromNightDesc, sr);
        if (dyn) {
          const tonightVal = sr.val(g);
          const tonightDisplay = sr.isBinary
            ? `${tonightVal >= 1 ? "Sí" : "No"}`
            : `${Number.isInteger(tonightVal) ? tonightVal : round1(tonightVal)} ${sr.unit}`;
          candidateScore = dyn.importanceScore;
          candidateShift = {
            id: `${p.id}-${sr.rule.id}-ext`,
            playerId: p.id,
            playerName: p.name,
            teamAbbr: nightTeamAbbr,
            position: p.position,
            opponentAbbr: g.opponentAbbr,
            isHome: g.isHome,
            status: "extended",
            thresholdLabel: sr.formatCompactLabel(dyn.exactThreshold),
            streakCount: dyn.run,
            nightValueDisplay: tonightDisplay,
            avgDuringStreak: round1(meanNums(dyn.vals)),
            unit: sr.unit,
            _importanceScore: dyn.importanceScore,
          };
        }
      } else {
        const dynBroken = evaluateBestDynamicPlayerStreak(olderChrono, sr);
        if (dynBroken) {
          const tonightVal = sr.val(g);
          const tonightDisplay = sr.isBinary
            ? "No"
            : `${Number.isInteger(tonightVal) ? tonightVal : round1(tonightVal)} ${sr.unit}`;
          candidateScore = dynBroken.importanceScore;
          candidateShift = {
            id: `${p.id}-${sr.rule.id}-brk`,
            playerId: p.id,
            playerName: p.name,
            teamAbbr: nightTeamAbbr,
            position: p.position,
            opponentAbbr: g.opponentAbbr,
            isHome: g.isHome,
            status: "broken",
            thresholdLabel: sr.formatCompactLabel(dynBroken.exactThreshold),
            streakCount: dynBroken.run,
            nightValueDisplay: tonightDisplay,
            avgDuringStreak: round1(meanNums(dynBroken.vals)),
            unit: sr.unit,
            _importanceScore: dynBroken.importanceScore,
          };
        }
      }
      if (candidateShift) {
        if (
          !bestPlayerShift ||
          candidateScore > bestPlayerScore + 1e-6 ||
          (Math.abs(candidateScore - bestPlayerScore) <= 1e-6 &&
            (candidateShift.streakCount > bestPlayerShift.streakCount ||
              (candidateShift.streakCount === bestPlayerShift.streakCount && sr.priority < bestPlayerPriority)))
        ) {
          bestPlayerShift = candidateShift;
          bestPlayerPriority = sr.priority;
          bestPlayerScore = candidateScore;
        }
      }
    }
    if (bestPlayerShift) {
      streakShifts.push(bestPlayerShift);
    }
  }
  explosions.sort((a, b) => {
    const scoreOf = (x) =>
      (x.ptsDelta || 0) +
      (x.triggerCategoryId === "career_high" ? 2.5 : 0) +
      Math.max(0, ((x.singleNightZ || 0) - 2.0) * 2.0);
    return scoreOf(b) - scoreOf(a);
  });
  slumps.sort((a, b) => a.ptsDelta - b.ptsDelta);
  roleShifts.sort((a, b) => b.minutesDelta + b.usgDelta * 0.6 - (a.minutesDelta + a.usgDelta * 0.6));
  streakShifts.sort((a, b) => (b._importanceScore ?? b.streakCount) - (a._importanceScore ?? a.streakCount));
  for (const st of streakShifts) {
    delete st._importanceScore;
  }
  const rawMatchups = [];
  const recordUpTo = (tm) => {
    const sl = tm.games.filter((x) => x.seasonLabel === seasonLabel && x.date.slice(0, 10) <= selectedDate);
    const w = sl.filter((x) => x.result === "W").length;
    return `${w}-${sl.length - w}`;
  };
  for (const eventId of eventIdsSet) {
    let homeTeam;
    let homeLog;
    let awayTeam;
    let awayLog;
    const specGame = specialGamesByEventId.get(eventId);
    if (specGame) {
      homeTeam = full.teams.find((tm) => tm.abbreviation === specGame.homeAbbr);
      awayTeam = full.teams.find((tm) => tm.abbreviation === specGame.awayAbbr);
      if (homeTeam && awayTeam) {
        homeLog = { ...specGame.homeLog, isHome: true };
        awayLog = { ...specGame.awayLog, isHome: false };
      }
    } else {
      const staticSched = staticScheduleByGameId.get(eventId);
      for (const tm of full.teams) {
        const gl = tm.games.find((x) => x.eventId === eventId);
        if (!gl) continue;
        const isHomeTeam = staticSched
          ? tm.abbreviation === staticSched.homeAbbr
          : gl.isHome;
        if (isHomeTeam) {
          homeTeam = tm;
          homeLog = { ...gl, isHome: true };
        } else {
          awayTeam = tm;
          awayLog = { ...gl, isHome: false };
        }
      }
    }
    if (!homeTeam || !homeLog || !awayTeam || !awayLog) continue;
    const positionSortRank = (rawPos) => {
      const pUp = String(rawPos || "").trim().toUpperCase();
      if (pUp === "PG") return 1;
      if (pUp === "G") return 2;
      if (pUp === "SG") return 3;
      if (pUp === "G-F") return 4;
      if (pUp === "F-G") return 5;
      if (pUp === "SF") return 6;
      if (pUp === "F") return 7;
      if (pUp === "PF") return 8;
      if (pUp === "F-C") return 9;
      if (pUp === "C-F") return 10;
      if (pUp === "C") return 11;
      return 12;
    };
    const selectStartersAndSixthMan = (rotPlayers) => {
      if (!rotPlayers || rotPlayers.length === 0) return [];
      const explicitStarters = rotPlayers.filter((x) => x.isStarter === true);
      let startersPool = [];
      if (explicitStarters.length === 5) {
        startersPool = [...explicitStarters];
      } else if (explicitStarters.length > 5) {
        startersPool = [...explicitStarters]
          .sort((a, b) => b.minutes - a.minutes || b.gameScore - a.gameScore)
          .slice(0, 5);
      } else {
        const pickedIds = new Set(explicitStarters.map((x) => x.playerId));
        const fillFromMinutes = rotPlayers
          .filter((x) => !pickedIds.has(x.playerId))
          .sort((a, b) => b.minutes - a.minutes || b.gameScore - a.gameScore)
          .slice(0, Math.max(0, 5 - explicitStarters.length));
        startersPool = [...explicitStarters, ...fillFromMinutes];
      }
      const starterIds = new Set(startersPool.map((x) => x.playerId));
      const orderedStarters = startersPool
        .sort((a, b) => {
          const ra = positionSortRank(a.position);
          const rb = positionSortRank(b.position);
          if (ra !== rb) return ra - rb;
          if (ra <= 5) {
            return b.assists - a.assists || b.gameScore - a.gameScore || b.points - a.points;
          }
          if (ra <= 10) {
            return a.rebounds - b.rebounds || b.gameScore - a.gameScore || b.points - a.points;
          }
          return b.gameScore - a.gameScore || b.points - a.points;
        })
        .map((x) => ({ ...x, isStarter: true, isSixthMan: false }));
      const benchCandidates = rotPlayers
        .filter((x) => !starterIds.has(x.playerId))
        .sort((a, b) => b.gameScore - a.gameScore || b.points - a.points || b.minutes - a.minutes);
      const bestSixthMan = benchCandidates[0]
        ? { ...benchCandidates[0], isStarter: false, isSixthMan: true }
        : null;
      return bestSixthMan ? [...orderedStarters, bestSixthMan] : orderedStarters;
    };
    const buildMatchSide = (tm, lg, role) => {
      const rot = [...nightLinesByEventSide.get(`${eventId}:${role}`) || []].sort((a, b) => b.gameScore - a.gameScore || b.points - a.points);
      const featuredSix = selectStartersAndSixthMan(rot);
      return { allRot: rot, side: { teamId: tm.id, abbr: tm.abbreviation, name: tm.name, shortName: tm.shortName, recordAfter: recordUpTo(tm), score: lg.pointsFor, isWinner: lg.result === "W", fg3m: lg.fg3m, fg3a: lg.fg3a, fg3Pct: lg.fg3Pct, efgPct: lg.efgPct, tsPct: lg.tsPct, reb: lg.reb, oreb: lg.oreb, orebPct: lg.orebPct, ast: lg.ast, tov: lg.tov, tovPct: lg.tovPct, ftm: lg.ftm, fta: lg.fta, offRtg: lg.offRtg, defRtg: lg.defRtg, netRtg: lg.netRtg, pace: lg.pace, isBackToBack: lg.isBackToBack, topPlayer: rot[0] || null, rotationPlayers: featuredSix } };
    };
    const awayBuilt = buildMatchSide(awayTeam, awayLog, "away");
    const homeBuilt = buildMatchSide(homeTeam, homeLog, "home");
    const awaySide = awayBuilt.side;
    const homeSide = homeBuilt.side;
    rawMatchups.push({
      eventId,
      awayTeam,
      awayLog,
      awaySide,
      awayAllPlayers: awayBuilt.allRot,
      homeTeam,
      homeLog,
      homeSide,
      homeAllPlayers: homeBuilt.allRot,
      margin: Math.abs(awaySide.score - homeSide.score),
      totalPoints: awaySide.score + homeSide.score,
      isExhibition: Boolean(specGame),
      competitionType: specGame?.competitionType,
      competitionLabel: specGame?.competitionLabel,
    });
  }
  rawMatchups.sort((a, b) => a.margin - b.margin || b.totalPoints - a.totalPoints);
  const usedFamilyCounts = new Map();
  const matchups = rawMatchups.map((rm) => {
    const { eventId, awayTeam, awayLog, awaySide, awayAllPlayers, homeTeam, homeLog, homeSide, homeAllPlayers, margin, totalPoints, isExhibition, competitionType, competitionLabel } = rm;
    const winner = awaySide.isWinner ? awaySide : homeSide;
    const loser = awaySide.isWinner ? homeSide : awaySide;
    const winnerLog = awaySide.isWinner ? awayLog : homeLog;
    const loserLog = awaySide.isWinner ? homeLog : awayLog;
    const winnerTeam = awaySide.isWinner ? awayTeam : homeTeam;
    const loserTeam = awaySide.isWinner ? homeTeam : awayTeam;
    const winnerPlayers = awaySide.isWinner ? awayAllPlayers : homeAllPlayers;
    const loserPlayers = awaySide.isWinner ? homeAllPlayers : awayAllPlayers;
    let contextTag = "Duelo de temporada regular";
    let contextTone = "slate";
    if (isExhibition) {
      contextTag = competitionLabel || "Final Emirates NBA Cup";
      contextTone = "amber";
    } else if (margin <= 3) {
      contextTag = "Final de infarto (Clutch)";
      contextTone = "amber";
    } else if (margin <= 6) {
      contextTag = "Desenlace apretado";
      contextTone = "amber";
    } else if (awaySide.isWinner && margin >= 14) {
      contextTag = "Golpe visitante";
      contextTone = "emerald";
    } else if (margin >= 18) {
      contextTag = "Dominio contundente";
      contextTone = "emerald";
    } else if (awaySide.isWinner && winner.isBackToBack && !loser.isBackToBack) {
      contextTag = "Asalto visitante en B2B";
      contextTone = "emerald";
    } else if (awaySide.isWinner && margin >= 9) {
      contextTag = "Triunfo a domicilio";
      contextTone = "slate";
    } else if (totalPoints >= 246) {
      contextTag = "Duelo de alto voltaje";
      contextTone = "slate";
    } else if (totalPoints <= 204) {
      contextTag = "Batalla defensiva";
      contextTone = "slate";
    }
    const keys = buildIndividualMatchupKeys({ awaySide, homeSide, winner, loser, winnerLog, loserLog, winnerTeam, loserTeam, winnerPlayers, loserPlayers, roleShifts, streakShifts, usedFamilyCounts });
    return {
      eventId,
      date: selectedDate,
      seasonLabel,
      contextTag,
      contextTone,
      margin,
      totalPoints,
      pace: homeLog.pace,
      away: awaySide,
      home: homeSide,
      keyTakeawaysSimple: keys.simple,
      keyTakeawaysAdvanced: keys.advanced,
      heroicClinchers: [],
      ...(isExhibition ? { isExhibition: true, competitionType, competitionLabel } : {}),
    };
  });
  try {
    const closeMatchups = matchups.filter((m) => m.margin <= 5 && /^(002|006)\d{7}$/.test(String(m.eventId || "")));
    if (closeMatchups.length > 0) {
      const playerLookupById = new Map();
      for (const pl of full.allPlayers || []) {
        playerLookupById.set(String(pl.id), pl);
      }
      const clinchersMap = await Promise.race([
        detectHeroicClinchersForMatchups(
          closeMatchups.map((m) => ({
            gameId: m.eventId,
            date: selectedDate,
            seasonLabel,
            homeAbbr: m.home.abbr,
            awayAbbr: m.away.abbr,
            homeId: m.home.teamId,
            awayId: m.away.teamId,
          }))
        ),
        new Promise((resolve) => setTimeout(() => resolve(new Map()), 2500)),
      ]);
      if (clinchersMap instanceof Map) {
        for (const m of matchups) {
          const rawList = (clinchersMap.get(m.eventId) || []).filter((hc) =>
            isHeroicClincherWithinAdminWindow(hc, activeNotifCfg)
          );
          if (rawList.length === 0) continue;
          m.heroicClinchers = rawList.map((hc) => {
            const memPl = hc.playerId ? playerLookupById.get(String(hc.playerId)) : null;
            return {
              id: hc.id,
              eventId: m.eventId,
              gameId: String(hc.gameId || m.eventId),
              shotType: hc.shotType === "buzzer_beater" ? "buzzer_beater" : "game_winner",
              playerId: String(hc.playerId || ""),
              playerName: memPl?.name || hc.playerName || "Jugador",
              jersey: memPl?.jersey ? String(memPl.jersey) : "",
              teamId: String(hc.teamId || ""),
              teamAbbr: String(hc.teamAbbr || ""),
              opponentAbbr: String(hc.opponentAbbr || ""),
              isHome: Boolean(hc.isHome),
              period: Number(hc.period) || 4,
              periodLabel: String(hc.periodLabel || "4Q"),
              clock: String(hc.clock || "0.0s"),
              clockSeconds: Number(hc.clockSeconds ?? 0),
              description: String(hc.description || ""),
              actionEs: translateHeroicShotActionCompactEs(String(hc.description || "")),
              points: Number(hc.points) || 2,
              scoreDisplay: `${m.away.abbr} ${m.away.score}-${m.home.score} ${m.home.abbr}`,
              shotDistance: hc.shotDistance ?? null,
            };
          });
        }
      }
    }
  } catch {
    // Non-blocking heroic clincher enrichment for close matchups
  }
  const sortedByGmSc = [...allNightLines].sort((a, b) => b.gameScore - a.gameScore || b.points - a.points);
  const idealFive = sortedByGmSc.slice(0, 5);
  const mvpOfTheNight = idealFive[0] || null;
  let statementTeamWin = null;
  if (matchups.length > 0) {
    const bestWinMatch = [...matchups].sort((a, b) => {
      const wA = a.away.isWinner ? a.away : a.home;
      const wB = b.away.isWinner ? b.away : b.home;
      const scoreA = wA.netRtg + (a.away.isWinner ? 3.5 : 0);
      const scoreB = wB.netRtg + (b.away.isWinner ? 3.5 : 0);
      return scoreB - scoreA;
    })[0];
    const wSide = bestWinMatch.away.isWinner ? bestWinMatch.away : bestWinMatch.home;
    const lSide = bestWinMatch.away.isWinner ? bestWinMatch.home : bestWinMatch.away;
    statementTeamWin = { teamId: wSide.teamId, teamAbbr: wSide.abbr, teamName: wSide.name, opponentAbbr: lSide.abbr, isHome: !bestWinMatch.away.isWinner, scoreDisplay: `${bestWinMatch.away.score}-${bestWinMatch.home.score}`, margin: bestWinMatch.margin, netRtg: wSide.netRtg, efgPct: wSide.efgPct, summarySimple: `+${bestWinMatch.margin} pts (${bestWinMatch.away.score}-${bestWinMatch.home.score}) ante ${lSide.shortName} con ${wSide.efgPct.toFixed(1)}% eFG`, summaryAdvanced: `NetRtg +${wSide.netRtg.toFixed(1)} \xB7 OffRtg ${wSide.offRtg.toFixed(1)} \xB7 ${wSide.efgPct.toFixed(1)}% eFG (${bestWinMatch.away.score}-${bestWinMatch.home.score} vs ${lSide.abbr})` };
  }
  const gamesCount = matchups.length;
  const avgTotalPoints = gamesCount > 0 ? round1(meanNums(matchups.map((m) => m.totalPoints))) : leagueAvgTotalPoints;
  const avgPace = gamesCount > 0 ? round1(meanNums(matchups.map((m) => m.pace))) : 99.6;
  const isExhibitionSlate = matchups.length > 0 && matchups.every((m) => Boolean(m.isExhibition));
  const specialEventLabel = specialGamesForDate[0]?.competitionLabel || undefined;
  const linealTitles =
    seasonLabel === "2026-27"
      ? computeSeasonLinealTitles({
          teams2027: full.s2027?.teamsByAbbr?.values() || [],
          teams2026: full.s2026?.teamsByAbbr?.values() || [],
          selectedDate,
          seasonLabel: "2026-27",
        })
      : null;
  return {
    generatedAt: (new Date()).toISOString(),
    dataSource: full.s2027.dataSource,
    selectedDate,
    seasonLabel,
    availableDates,
    ...(isExhibitionSlate ? { isExhibitionSlate: true } : {}),
    ...(specialEventLabel ? { specialEventLabel } : {}),
    pulse: {
      gamesCount,
      avgTotalPoints,
      leagueAvgTotalPoints,
      closeGamesCount: matchups.filter((m) => m.margin <= 5).length,
      blowoutsCount: matchups.filter((m) => m.margin >= 15).length,
      roadWinsCount: matchups.filter((m) => m.away.isWinner).length,
      avgPace,
    },
    mvpOfTheNight,
    topExplosion: explosions[0] || null,
    statementTeamWin,
    idealFive,
    matchups,
    explosions: explosions.slice(0, 12),
    slumps: slumps.slice(0, 12),
    roleShifts: roleShifts.slice(0, 12),
    streakShifts: streakShifts.slice(0, 16),
    liveOrScheduledToday,
    linealTitles,
  };
}

async function getGamedayThresholdsSeasonCounts(rawConfig) {
  const cfg = normalizeThresholdsConfig(rawConfig || getGamedayThresholdsConfig());
  const s27 = await buildSingleSeasonDataset("2026-27", false);
  const players = [...(s27?.playersById?.values() || [])];

  const counts03A = {
    career_high: 0,
    scoring: 0,
    shooting: 0,
    threes: 0,
    rebounds: 0,
    assists: 0,
    stocks: 0,
  };
  const counts03B = {
    foul_trouble: 0,
    turnovers: 0,
    threes_disaster: 0,
    shooting_slump: 0,
    ast_blackout: 0,
    reb_blackout: 0,
    minutes_cut: 0,
    scoring_drop: 0,
  };
  let total03A = 0;
  let total03B = 0;

  for (const p of players) {
    const games = p.games || [];
    if (games.length === 0) continue;
    const priorPool = [...games].slice(0, 25);
    const ptsAvg = round1(meanNums(priorPool.map(x => x.points)));
    const ptsSd = Math.max(2.6, stdDevNums(priorPool.map(x => x.points)));
    const minAvg = round1(meanNums(priorPool.map(x => x.minutes)));
    const tsAvg = round1(meanNums(priorPool.map(x => x.tsPct)));
    const rebAvg = round1(meanNums(priorPool.map(x => x.rebounds)));
    const rebSd = Math.max(1.8, stdDevNums(priorPool.map(x => x.rebounds)));
    const astAvg = round1(meanNums(priorPool.map(x => x.assists)));
    const astSd = Math.max(1.8, stdDevNums(priorPool.map(x => x.assists)));
    const fg3mAvg = round1(meanNums(priorPool.map(x => x.fg3m)));
    const fg3mSd = Math.max(1.0, stdDevNums(priorPool.map(x => x.fg3m)));
    const stocksAvg = round1(meanNums(priorPool.map(x => Number(x.stocks ?? ((x.steals || 0) + (x.blocks || 0))) || 0)));
    const stocksSd = Math.max(1.0, stdDevNums(priorPool.map(x => Number(x.stocks ?? ((x.steals || 0) + (x.blocks || 0))) || 0)));
    const tovAvg = round1(meanNums(priorPool.map(x => x.turnovers || 0)));
    const foulsAvg = round1(meanNums(priorPool.map(x => x.fouls || 0)));

    for (const g of games) {
      const ptsDelta = g.points - ptsAvg;
      const zPts = (g.points - ptsAvg) / ptsSd;
      const tsDiff = g.tsPct - tsAvg;
      const zReb = (g.rebounds - rebAvg) / rebSd;
      const zAst = (g.assists - astAvg) / astSd;
      const z3PM = (g.fg3m - fg3mAvg) / fg3mSd;
      const nightStocks = Number(g.stocks ?? ((g.steals || 0) + (g.blocks || 0))) || 0;
      const zStocks = (nightStocks - stocksAvg) / stocksSd;
      const minDiff = g.minutes - minAvg;

      const isPts = zPts >= (cfg.explosionZScoreThreshold - 0.45) && ptsDelta >= (cfg.explosionScoringPtsDelta - 1.5);
      const isShooting = tsDiff >= cfg.explosionShootingTsDiff && g.fga >= 6 && g.points >= 12;
      const is3p = z3PM >= cfg.explosionZScoreThreshold && (g.fg3m - fg3mAvg) >= cfg.explosion3pDelta && g.fg3m >= cfg.explosion3pMinMade;
      const isReb = zReb >= cfg.explosionZScoreThreshold && (g.rebounds - rebAvg) >= cfg.explosionRebDelta && g.rebounds >= cfg.explosionRebMinTotal;
      const isAst = zAst >= cfg.explosionZScoreThreshold && (g.assists - astAvg) >= cfg.explosionAstDelta && g.assists >= cfg.explosionAstMinTotal;
      const isStocks = (nightStocks >= cfg.explosionStocksMinTotal && (nightStocks - stocksAvg) >= cfg.explosionStocksDelta) || (nightStocks >= (cfg.explosionStocksMinTotal + 1) && zStocks >= 1.6);

      if (isPts) { counts03A.scoring++; total03A++; }
      if (isShooting) { counts03A.shooting++; total03A++; }
      if (is3p) { counts03A.threes++; total03A++; }
      if (isReb) { counts03A.rebounds++; total03A++; }
      if (isAst) { counts03A.assists++; total03A++; }
      if (isStocks) { counts03A.stocks++; total03A++; }

      const isStarter = minAvg >= cfg.starterMinMinutesAvg && (ptsAvg >= cfg.starterMinPointsAvg || rebAvg >= 8.0 || astAvg >= 5.5) && g.minutes >= 16;
      if (isStarter) {
        const isFoul = (g.fouls >= cfg.slumpFoulsTroubleCount || (g.fouls >= 4 && minDiff <= -cfg.slumpFoulsMinutesCut)) && (ptsDelta <= -5 || g.gameScore <= 8);
        const isTov = g.turnovers >= cfg.slumpTurnoversCount && (g.turnovers - tovAvg) >= cfg.slumpTurnoversDelta && (ptsDelta <= -4 || g.gameScore <= 8);
        const is3pD = fg3mAvg >= cfg.slump3pSpecialistAvg && g.fg3a >= 5 && g.fg3m <= 1 && (g.fg3m - fg3mAvg) <= -cfg.slump3pDropDelta && ptsDelta <= -4;
        const isShotS = (g.tsPct < cfg.slumpShootingMaxTsPct || tsDiff <= -cfg.slumpShootingTsDrop) && ptsDelta <= -5;
        const isAstB = astAvg >= cfg.slumpAstFacilitatorAvg && (g.assists - astAvg) <= -cfg.slumpAstDropDelta && g.assists <= 3 && ptsDelta <= -4;
        const isRebB = rebAvg >= cfg.slumpRebInteriorAvg && (g.rebounds - rebAvg) <= -cfg.slumpRebDropDelta && g.rebounds <= 4 && ptsDelta <= -4;
        const isMinC = minDiff <= -cfg.slumpMinutesCutDelta && ptsDelta <= -6;
        const isScorD = ptsDelta <= -cfg.slumpScoringDropPts;

        if (isFoul) { counts03B.foul_trouble++; total03B++; }
        if (isTov) { counts03B.turnovers++; total03B++; }
        if (is3pD) { counts03B.threes_disaster++; total03B++; }
        if (isShotS) { counts03B.shooting_slump++; total03B++; }
        if (isAstB) { counts03B.ast_blackout++; total03B++; }
        if (isRebB) { counts03B.reb_blackout++; total03B++; }
        if (isMinC) { counts03B.minutes_cut++; total03B++; }
        if (isScorD) { counts03B.scoring_drop++; total03B++; }
      }
    }
  }

  return {
    counts03A,
    counts03B,
    total03A,
    total03B,
    totalCombined: total03A + total03B,
  };
}

async function getLinealTitlesForDate(
  selectedDate,
  seasonLabel = "2026-27",
  forceRefresh = false
) {
  if (seasonLabel !== "2026-27") return null;
  const full = await getFullLeagueMemory(forceRefresh);
  return computeSeasonLinealTitles({
    teams2027: full.s2027?.teamsByAbbr?.values() || [],
    teams2026: full.s2026?.teamsByAbbr?.values() || [],
    selectedDate,
    seasonLabel: "2026-27",
  });
}

export {
  buildIndividualMatchupKeys,
  getAvailableGameDayDates,
  getGameDayPayload,
  getGamedayThresholdsSeasonCounts,
  getLinealTitlesForDate,
};
