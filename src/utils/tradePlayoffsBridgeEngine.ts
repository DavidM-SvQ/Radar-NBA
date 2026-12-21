import type { PlayerSummary, TeamSummary } from '../types/nba';
import {
  buildStandingsReport,
  computeBestOf7SeriesOdds,
  computePlayInOdds,
  type StandingsReport,
  type TeamStandingRow,
} from './standingsPlayoffsEngine';
import type { MultiTeamTradeEvaluation, TradeTeamEvaluation } from './tradeMachineEngine';

export interface TradePlayoffsTeamImpact {
  teamAbbr: string;
  teamName: string;
  teamId: string;
  conference: 'Este' | 'Oeste';
  outgoingNames: string[];
  incomingNames: string[];
  outgoingSalary: number;
  incomingSalary: number;
  preOffRtg: number;
  postOffRtg: number;
  deltaOffRtg: number;
  preDefRtg: number;
  postDefRtg: number;
  deltaDefRtg: number;
  preNetRtg: number;
  postNetRtg: number;
  deltaNetRtg: number;
  preSeed: number;
  postSeed: number;
  projectedWinsDelta: number;
  prePlayoffsPct: number;
  postPlayoffsPct: number;
  deltaPlayoffsPct: number;
  preConfFinalsPct: number;
  postConfFinalsPct: number;
  deltaConfFinalsPct: number;
  preChampionPct: number;
  postChampionPct: number;
  deltaChampionPct: number;
}

export interface TradePlayoffsScenario {
  id: string;
  createdAt: string;
  labelEs: string;
  strictMode: boolean;
  isCbaValid: boolean;
  totalPlayersMoved: number;
  totalPicksMoved: number;
  teams: TradePlayoffsTeamImpact[];
  adjustedReport: StandingsReport;
  baselineReport: StandingsReport;
  editorialVerdictEs: string;
  methodologyNoteEs: string;
}

interface PlayerImpactEstimate {
  offImpact: number; // positive = better offense (higher OffRtg)
  defImpact: number; // positive = better defense (lower DefRtg)
  usgEst: number;
  mpg: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function normalizeName(name: string): string {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Deterministic PRNG (Mulberry32) so Pre vs Post Monte Carlo comparisons are 100% reproducible.
 */
function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStringToSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Estimate a player's offensive and defensive impact per 100 team possessions
 * strictly from real 2026-27 box/efficiency data (with salary-tier fallback if injured/0 GP).
 */
function estimatePlayerOnCourtImpact(
  player: PlayerSummary | undefined,
  salary: number
): PlayerImpactEstimate {
  if (!player || (player.gamesPlayed || 0) < 3) {
    // Injured or minimal-sample fallback calibrated gently by contract tier
    const salM = Math.max(0, salary) / 1_000_000;
    const proxyTotal = clamp((salM - 12) * 0.09, -0.6, 2.6);
    return {
      offImpact: round1(proxyTotal * 0.62),
      defImpact: round1(proxyTotal * 0.38),
      usgEst: salM >= 30 ? 27 : salM >= 15 ? 21 : 16,
      mpg: salM >= 30 ? 32 : salM >= 15 ? 26 : 16,
    };
  }

  const mpg = clamp(player.minutesAvg || 0, 0, 42);
  const minuteShare = clamp(mpg / 36, 0.15, 1.08);
  const pts = player.ptsAvg || 0;
  const ast = player.astAvg || 0;
  const reb = player.rebAvg || 0;
  const stl = player.stlAvg || 0;
  const blk = player.blkAvg || 0;
  const tov = player.tovAvg || 0;
  const ts = player.tsPct || 56.5;
  const gmsc = player.gameScoreAvg || 0;
  const usg =
    player.advanced?.usgPct ??
    clamp(12 + (pts * 0.48 + ast * 0.3 + tov * 0.6) / Math.max(0.45, mpg / 36), 12, 38);
  const pm = player.plusMinusAvg || 0;

  // Offensive value above replacement (centered around typical NBA starter ~13.5 PTS, 57.5% TS)
  const scoringEff = ((ts - 57.2) / 100) * (pts * 0.28);
  const creationVal = (ast - 2.6) * 0.24 - Math.max(0, tov - 1.8) * 0.22;
  const volumeVal = (pts - 12.0) * 0.11;
  const gmscOffLift = (gmsc - 10.5) * 0.085;
  const rawOff = (volumeVal + scoringEff + creationVal + gmscOffLift) * minuteShare;

  // Defensive value above replacement (stocks, defensive rebounding, and +/- stabilization)
  const stocksVal = (stl - 0.85) * 0.65 + (blk - 0.45) * 0.58;
  const glassVal = (reb - 4.4) * 0.085;
  const pmStability = clamp(pm * 0.075, -0.9, 1.1);
  const rawDef = (stocksVal + glassVal + pmStability) * minuteShare;

  return {
    offImpact: clamp(rawOff, -2.8, 5.2),
    defImpact: clamp(rawDef, -2.4, 3.6),
    usgEst: usg,
    mpg,
  };
}

function logisticWinPctFromNetRtg(netRtg: number): number {
  // Empirical NBA relationship: NetRtg +10 ≈ .760 win%, 0 ≈ .500, -10 ≈ .240
  const p = 1 / (1 + Math.exp(-netRtg / 8.6));
  return clamp(p, 0.12, 0.88);
}

interface TeamOddsCounters {
  playoffs: number;
  confFinals: number;
  champion: number;
  seedSum: number;
}

function simulateBracketSeasonOdds(
  report: StandingsReport,
  iterations: number,
  seed: number
): Record<string, TeamOddsCounters> {
  const rng = createSeededRng(seed);
  const counters: Record<string, TeamOddsCounters> = {};
  for (const row of report.league) {
    counters[row.abbr] = { playoffs: 0, confFinals: 0, champion: 0, seedSum: 0 };
  }

  // Precompute pairwise Play-In and Bo7 win probabilities once (O(N^2) tiny for 30 teams)
  const playInProbCache = new Map<string, number>();
  const bo7ProbCache = new Map<string, number>();

  const getPlayInHomeProb = (home: TeamStandingRow, away: TeamStandingRow): number => {
    const key = `${home.abbr}|${away.abbr}`;
    const cached = playInProbCache.get(key);
    if (cached !== undefined) return cached;
    const p = computePlayInOdds(home, away, report.h2hMap).homeWinProb / 100;
    playInProbCache.set(key, p);
    return p;
  };

  const getBo7HighProb = (high: TeamStandingRow, low: TeamStandingRow): number => {
    const key = `${high.abbr}|${low.abbr}`;
    const cached = bo7ProbCache.get(key);
    if (cached !== undefined) return cached;
    const p = computeBestOf7SeriesOdds(high, low, report.h2hMap).highWinProb / 100;
    bo7ProbCache.set(key, p);
    return p;
  };

  const pickPlayIn = (home: TeamStandingRow, away: TeamStandingRow): [TeamStandingRow, TeamStandingRow] => {
    const p = getPlayInHomeProb(home, away);
    return rng() < p ? [home, away] : [away, home];
  };

  const pickBo7 = (teamA: TeamStandingRow, teamB: TeamStandingRow): TeamStandingRow => {
    // Higher regular-season wins/netRtg hosts
    const aIsHigh =
      teamA.winPct > teamB.winPct ||
      (teamA.winPct === teamB.winPct && teamA.netRtg >= teamB.netRtg);
    const high = aIsHigh ? teamA : teamB;
    const low = aIsHigh ? teamB : teamA;
    const pHigh = getBo7HighProb(high, low);
    return rng() < pHigh ? high : low;
  };

  const simConference = (confRows: TeamStandingRow[]): TeamStandingRow | null => {
    if (confRows.length < 10) return confRows[0] || null;

    // 1) Project remaining regular season games with binomial-normal approximation
    const projected = confRows.map((row) => {
      const rem = Math.max(0, 82 - row.gp);
      const pWin = logisticWinPctFromNetRtg(row.netRtg * 0.78 + row.l10NetRtg * 0.22);
      // Box-Muller normal sample for remaining wins
      const u1 = Math.max(1e-7, rng());
      const u2 = rng();
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      const meanRem = rem * pWin;
      const sdRem = Math.sqrt(rem * pWin * (1 - pWin));
      const simWins = clamp(row.wins + meanRem + z * sdRem, row.wins, row.wins + rem);
      return { row, simWins };
    });

    projected.sort((a, b) => b.simWins - a.simWins || b.row.netRtg - a.row.netRtg);
    projected.forEach((entry, idx) => {
      counters[entry.row.abbr].seedSum += idx + 1;
    });

    const seeds = projected.map((e) => e.row);
    // Top 6 guaranteed Playoffs
    for (let i = 0; i < 6; i++) {
      counters[seeds[i].abbr].playoffs += 1;
    }

    // Play-In
    const [w78, l78] = pickPlayIn(seeds[6], seeds[7]);
    const [w910] = pickPlayIn(seeds[8], seeds[9]);
    const [w8th] = pickPlayIn(l78, w910);

    const s1 = seeds[0];
    const s2 = seeds[1];
    const s3 = seeds[2];
    const s4 = seeds[3];
    const s5 = seeds[4];
    const s6 = seeds[5];
    const s7 = w78;
    const s8 = w8th;

    counters[s7.abbr].playoffs += 1;
    counters[s8.abbr].playoffs += 1;

    // Round 1
    const r1_18 = pickBo7(s1, s8);
    const r1_45 = pickBo7(s4, s5);
    const r1_36 = pickBo7(s3, s6);
    const r1_27 = pickBo7(s2, s7);

    // Conference Semis -> Conference Finals participants
    const cfA = pickBo7(r1_18, r1_45);
    const cfB = pickBo7(r1_36, r1_27);
    counters[cfA.abbr].confFinals += 1;
    counters[cfB.abbr].confFinals += 1;

    // Conference Finals -> NBA Finals representative
    return pickBo7(cfA, cfB);
  };

  for (let i = 0; i < iterations; i++) {
    const eastChamp = simConference(report.east);
    const westChamp = simConference(report.west);
    if (eastChamp && westChamp) {
      const nbaChamp = pickBo7(eastChamp, westChamp);
      counters[nbaChamp.abbr].champion += 1;
    }
  }

  return counters;
}

/**
 * Rebuilds an in-memory StandingsReport with adjusted OffRtg / DefRtg / NetRtg
 * for traded franchises so the Play-In & Best-of-7 Simulator reflects the trade live.
 */
function buildAdjustedStandingsReport(
  baseline: StandingsReport,
  adjustmentsByAbbr: Map<string, { deltaOffRtg: number; deltaDefRtg: number; deltaNetRtg: number; winsDelta: number }>
): StandingsReport {
  const cloneRow = (row: TeamStandingRow): TeamStandingRow => {
    const adj = adjustmentsByAbbr.get(row.abbr);
    if (!adj) return { ...row };
    const nextOff = round1(row.offRtg + adj.deltaOffRtg);
    const nextDef = round1(row.defRtg + adj.deltaDefRtg);
    const nextNet = round1(nextOff - nextDef);
    const nextL10Net = round1(row.l10NetRtg + adj.deltaNetRtg * 0.85);
    return {
      ...row,
      offRtg: nextOff,
      defRtg: nextDef,
      netRtg: nextNet,
      l10NetRtg: nextL10Net,
      diffAvg: round1(row.diffAvg + adj.deltaNetRtg * 0.92),
    };
  };

  const reRankConference = (rows: TeamStandingRow[]): TeamStandingRow[] => {
    const cloned = rows.map(cloneRow);
    // Keep real W-L record intact for current standings, but break close ties & sort by projected end-of-season wins
    cloned.sort((a, b) => {
      const adjA = adjustmentsByAbbr.get(a.abbr)?.winsDelta ?? 0;
      const adjB = adjustmentsByAbbr.get(b.abbr)?.winsDelta ?? 0;
      const projA = a.wins + Math.max(0, 82 - a.gp) * logisticWinPctFromNetRtg(a.netRtg) + adjA * 0.15;
      const projB = b.wins + Math.max(0, 82 - b.gp) * logisticWinPctFromNetRtg(b.netRtg) + adjB * 0.15;
      return projB - projA || b.netRtg - a.netRtg;
    });
    return cloned.map((r, idx) => {
      const confRank = idx + 1;
      const zone = confRank <= 6 ? 'playoffs' : confRank <= 10 ? 'playin' : 'lottery';
      return {
        ...r,
        confRank,
        confRankDelta: r.baseConfRank - confRank,
        zone,
      };
    });
  };

  const east = reRankConference(baseline.east);
  const west = reRankConference(baseline.west);
  const league = [...east, ...west].sort((a, b) => b.netRtg - a.netRtg || b.winPct - a.winPct);
  const byAbbr: Record<string, TeamStandingRow> = {};
  for (const r of league) byAbbr[r.abbr] = r;

  return {
    ...baseline,
    east,
    west,
    league,
    byAbbr,
  };
}

/**
 * Builds the complete deterministic Trade Machine → Playoffs Bo7 impact scenario.
 */
export function buildTradePlayoffsScenario(params: {
  evaluation: MultiTeamTradeEvaluation;
  teams: TeamSummary[];
  players: PlayerSummary[];
  seasonLabel?: string;
  iterations?: number;
}): TradePlayoffsScenario {
  const {
    evaluation,
    teams,
    players,
    seasonLabel = '2026-27',
    iterations = 1500,
  } = params;

  const baselineReport = buildStandingsReport(teams, seasonLabel, { mode: 'season' });

  // Index players by ID and normalized name for fast matching
  const playerById = new Map<string, PlayerSummary>();
  const playerByNormName = new Map<string, PlayerSummary>();
  for (const p of players) {
    if (p.id) playerById.set(String(p.id), p);
    playerByNormName.set(normalizeName(p.name), p);
  }

  const lookupPlayer = (nbaId?: string | null, name?: string): PlayerSummary | undefined => {
    if (nbaId && playerById.has(String(nbaId))) return playerById.get(String(nbaId));
    if (name) return playerByNormName.get(normalizeName(name));
    return undefined;
  };

  const involvedTeams: TradeTeamEvaluation[] = evaluation.teamResults.filter(
    (tr) => tr.outgoingPlayers.length > 0 || tr.incomingItems.length > 0
  );

  const adjustmentsByAbbr = new Map<
    string,
    { deltaOffRtg: number; deltaDefRtg: number; deltaNetRtg: number; winsDelta: number }
  >();

  for (const tr of involvedTeams) {
    const outImpacts = tr.outgoingPlayers.map((p) =>
      estimatePlayerOnCourtImpact(lookupPlayer(p.playerId, p.name), p.salary)
    );
    const inImpacts = tr.incomingItems.map((it) =>
      estimatePlayerOnCourtImpact(lookupPlayer(it.player.playerId, it.player.name), it.player.salary)
    );

    const outOff = outImpacts.reduce((s, x) => s + x.offImpact, 0);
    const outDef = outImpacts.reduce((s, x) => s + x.defImpact, 0);
    const inOff = inImpacts.reduce((s, x) => s + x.offImpact, 0);
    const inDef = inImpacts.reduce((s, x) => s + x.defImpact, 0);

    // Mild diminishing-returns penalty when adding multiple high-usage ball-handlers
    const highUsgAdded = inImpacts.filter((x) => x.usgEst >= 27).length;
    const usageOverlapTax = highUsgAdded >= 2 ? (highUsgAdded - 1) * 0.45 : 0;

    // Slight rotation-consolidation bonus for getting the best single player in a 2-for-1 or 3-for-1
    const bestInTotal = inImpacts.reduce((m, x) => Math.max(m, x.offImpact + x.defImpact), -99);
    const bestOutTotal = outImpacts.reduce((m, x) => Math.max(m, x.offImpact + x.defImpact), -99);
    const consolidationBonus =
      tr.outgoingPlayers.length > tr.incomingItems.length && bestInTotal > bestOutTotal + 1.0
        ? 0.4
        : 0;

    const deltaOffRtg = round1(clamp(inOff - outOff - usageOverlapTax + consolidationBonus * 0.6, -6.5, 6.5));
    // Remember: lower DefRtg = BETTER defense, so positive defImpact reduces DefRtg
    const deltaDefRtg = round1(clamp(-(inDef - outDef) - consolidationBonus * 0.4, -5.5, 5.5));
    const deltaNetRtg = round1(clamp(deltaOffRtg - deltaDefRtg, -8.5, 8.5));

    const baseRow = baselineReport.byAbbr[tr.teamAbbr];
    const remGames = baseRow ? Math.max(0, 82 - baseRow.gp) : 45;
    const preWinPct = baseRow ? logisticWinPctFromNetRtg(baseRow.netRtg) : 0.5;
    const postWinPct = baseRow ? logisticWinPctFromNetRtg(baseRow.netRtg + deltaNetRtg) : 0.5;
    const winsDelta = round1(remGames * (postWinPct - preWinPct));

    adjustmentsByAbbr.set(tr.teamAbbr, {
      deltaOffRtg,
      deltaDefRtg,
      deltaNetRtg,
      winsDelta,
    });
  }

  const adjustedReport = buildAdjustedStandingsReport(baselineReport, adjustmentsByAbbr);

  // Deterministic seed derived from exact trade signature
  const signature = involvedTeams
    .map(
      (t) =>
        `${t.teamAbbr}:${t.outgoingPlayers.map((p) => p.name).sort().join(',')}=>${t.incomingItems
          .map((i) => i.player.name)
          .sort()
          .join(',')}`
    )
    .sort()
    .join('|');
  const seed = hashStringToSeed(`${seasonLabel}|${signature}`);

  const preCounters = simulateBracketSeasonOdds(baselineReport, iterations, seed);
  const postCounters = simulateBracketSeasonOdds(adjustedReport, iterations, seed);

  const toPct = (count: number) => round1((count / iterations) * 100);

  const teamImpacts: TradePlayoffsTeamImpact[] = involvedTeams.map((tr) => {
    const baseRow = baselineReport.byAbbr[tr.teamAbbr];
    const adjRow = adjustedReport.byAbbr[tr.teamAbbr];
    const adj = adjustmentsByAbbr.get(tr.teamAbbr) || {
      deltaOffRtg: 0,
      deltaDefRtg: 0,
      deltaNetRtg: 0,
      winsDelta: 0,
    };
    const preC = preCounters[tr.teamAbbr] || { playoffs: 0, confFinals: 0, champion: 0, seedSum: 0 };
    const postC = postCounters[tr.teamAbbr] || { playoffs: 0, confFinals: 0, champion: 0, seedSum: 0 };

    const prePlayoffsPct = toPct(preC.playoffs);
    const postPlayoffsPct = toPct(postC.playoffs);
    const preConfFinalsPct = toPct(preC.confFinals);
    const postConfFinalsPct = toPct(postC.confFinals);
    const preChampionPct = toPct(preC.champion);
    const postChampionPct = toPct(postC.champion);

    return {
      teamAbbr: tr.teamAbbr,
      teamName: tr.teamName,
      teamId: baseRow?.teamId || tr.teamSheet?.teamId || tr.teamAbbr,
      conference: baseRow?.conference || 'Oeste',
      outgoingNames: tr.outgoingPlayers.map((p) => p.name),
      incomingNames: tr.incomingItems.map((i) => i.player.name),
      outgoingSalary: tr.totalOutgoingSalary,
      incomingSalary: tr.totalIncomingSalary,
      preOffRtg: baseRow?.offRtg ?? 112,
      postOffRtg: adjRow?.offRtg ?? 112,
      deltaOffRtg: adj.deltaOffRtg,
      preDefRtg: baseRow?.defRtg ?? 112,
      postDefRtg: adjRow?.defRtg ?? 112,
      deltaDefRtg: adj.deltaDefRtg,
      preNetRtg: baseRow?.netRtg ?? 0,
      postNetRtg: adjRow?.netRtg ?? 0,
      deltaNetRtg: adj.deltaNetRtg,
      preSeed: baseRow?.confRank ?? 8,
      postSeed: adjRow?.confRank ?? 8,
      projectedWinsDelta: adj.winsDelta,
      prePlayoffsPct,
      postPlayoffsPct,
      deltaPlayoffsPct: round1(postPlayoffsPct - prePlayoffsPct),
      preConfFinalsPct,
      postConfFinalsPct,
      deltaConfFinalsPct: round1(postConfFinalsPct - preConfFinalsPct),
      preChampionPct,
      postChampionPct,
      deltaChampionPct: round1(postChampionPct - preChampionPct),
    };
  });

  // Sort by biggest championship / net rating gainer first
  const sortedByGain = [...teamImpacts].sort(
    (a, b) =>
      b.deltaChampionPct - a.deltaChampionPct ||
      b.deltaPlayoffsPct - a.deltaPlayoffsPct ||
      b.deltaNetRtg - a.deltaNetRtg
  );
  const topWinner = sortedByGain[0];
  const topLoser = sortedByGain[sortedByGain.length - 1];

  let editorialVerdictEs = 'Traspaso equilibrado sin cambios bruscos en el reparto de probabilidades de anillo.';
  if (topWinner && Math.abs(topWinner.deltaChampionPct) >= 0.5) {
    const signChamp = topWinner.deltaChampionPct >= 0 ? '+' : '';
    const signNet = topWinner.deltaNetRtg >= 0 ? '+' : '';
    editorialVerdictEs = `${topWinner.teamName} sale reforzado del intercambio (${signNet}${topWinner.deltaNetRtg.toFixed(1)} NetRtg, ${signChamp}${topWinner.deltaChampionPct.toFixed(1)} pp en opciones de anillo hasta ${topWinner.postChampionPct.toFixed(1)}%)${
      topLoser && topLoser.teamAbbr !== topWinner.teamAbbr && topLoser.deltaNetRtg < -0.4
        ? `, mientras ${topLoser.teamAbbr} cede ${Math.abs(topLoser.deltaNetRtg).toFixed(1)} pts/100 pos (${topLoser.deltaPlayoffsPct >= 0 ? '+' : ''}${topLoser.deltaPlayoffsPct.toFixed(1)} pp Playoffs).`
        : '.'
    }`;
  } else if (topWinner && Math.abs(topWinner.deltaPlayoffsPct) >= 1.5) {
    const signPo = topWinner.deltaPlayoffsPct >= 0 ? '+' : '';
    const signNet = topWinner.deltaNetRtg >= 0 ? '+' : '';
    editorialVerdictEs = `${topWinner.teamName} da el mayor salto competitivo (${signNet}${topWinner.deltaNetRtg.toFixed(1)} NetRtg y ${signPo}${topWinner.deltaPlayoffsPct.toFixed(1)} pp de acceso a Playoffs hasta ${topWinner.postPlayoffsPct.toFixed(1)}%).`;
  }

  const labelEs = involvedTeams.map((t) => t.teamAbbr).join(' ↔ ');

  return {
    id: `trade-po-${seed}`,
    createdAt: new Date().toISOString(),
    labelEs,
    strictMode: evaluation.strictMode,
    isCbaValid: evaluation.isOverallValid,
    totalPlayersMoved: evaluation.totalPlayersMoved,
    totalPicksMoved: evaluation.totalPicksMoved,
    teams: teamImpacts,
    adjustedReport,
    baselineReport,
    editorialVerdictEs,
    methodologyNoteEs: `Simulación determinista (${iterations.toLocaleString('es-ES')} iteraciones) combinando ajuste de OffRtg/DefRtg a partir de minutos, eficiencia TS%, creación, stocks y GmSc 2026–27 de los jugadores movidos, proyectado sobre los partidos restantes y resuelto con las mismas cuotas Play-In y Bo7 del simulador.`,
  };
}
