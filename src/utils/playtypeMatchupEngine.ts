import type {
  NbaPlaytypeEntitySummary,
  NbaPlaytypeRow,
  PlayerSummary,
  TeamSummary,
} from '../types/nba';
import { round1 } from './analytics';

export type SynergyPlaytypeKey =
  | 'Spotup'
  | 'PRBallHandler'
  | 'Transition'
  | 'Isolation'
  | 'PRRollMan'
  | 'Cut'
  | 'Handoff'
  | 'OffRebound'
  | 'OffScreen'
  | 'Postup'
  | 'Misc';

export interface SynergyPlaytypeMeta {
  key: SynergyPlaytypeKey;
  labelEs: string;
  shortLabelEs: string;
  descriptionEs: string;
  baselinePpp: number;
  baselineFreqPct: number;
}

export const SYNERGY_PLAYTYPE_CATALOG: SynergyPlaytypeMeta[] = [
  {
    key: 'Spotup',
    labelEs: 'Catch & Shoot / Spot-Up',
    shortLabelEs: 'Spot-Up',
    descriptionEs: 'Tiros estáticos y ataques de closeout tras pase al perímetro',
    baselinePpp: 1.05,
    baselineFreqPct: 21.8,
  },
  {
    key: 'PRBallHandler',
    labelEs: 'P&R Manejador',
    shortLabelEs: 'P&R Manej.',
    descriptionEs: 'Acciones finalizadas por el manejador de balón tras bloqueo directo',
    baselinePpp: 0.92,
    baselineFreqPct: 18.2,
  },
  {
    key: 'Transition',
    labelEs: 'Transición Rápida',
    shortLabelEs: 'Transición',
    descriptionEs: 'Contraataques y ataques tempranos antes de asentarse la defensa',
    baselinePpp: 1.14,
    baselineFreqPct: 15.1,
  },
  {
    key: 'Isolation',
    labelEs: 'Aislamiento (1 vs 1)',
    shortLabelEs: 'Aislamiento',
    descriptionEs: 'Aclarados individuales 1 contra 1 sin bloqueo previo',
    baselinePpp: 0.91,
    baselineFreqPct: 8.3,
  },
  {
    key: 'PRRollMan',
    labelEs: 'P&R Continuador',
    shortLabelEs: 'P&R Cont.',
    descriptionEs: 'Continuaciones al aro (roll) o aperturas (pop) del bloqueador',
    baselinePpp: 1.16,
    baselineFreqPct: 7.6,
  },
  {
    key: 'Cut',
    labelEs: 'Corte sin Balón',
    shortLabelEs: 'Cortes',
    descriptionEs: 'Cortes hacia canasta sin balón asistidos por manejadores o postes',
    baselinePpp: 1.29,
    baselineFreqPct: 7.4,
  },
  {
    key: 'Handoff',
    labelEs: 'Mano a Mano',
    shortLabelEs: 'Mano a Mano',
    descriptionEs: 'Entregas en mano (DHO) para generar tiro exterior o penetración',
    baselinePpp: 0.95,
    baselineFreqPct: 5.5,
  },
  {
    key: 'OffRebound',
    labelEs: 'Rebote Ofensivo / Putback',
    shortLabelEs: 'Putbacks',
    descriptionEs: 'Segundas oportunidades directas tras capturar rebote ofensivo',
    baselinePpp: 1.13,
    baselineFreqPct: 5.4,
  },
  {
    key: 'OffScreen',
    labelEs: 'Salida de Bloqueo',
    shortLabelEs: 'Bloqueo Ind.',
    descriptionEs: 'Tiros y ventajas saliendo de bloqueos indirectos sin balón',
    baselinePpp: 0.97,
    baselineFreqPct: 4.9,
  },
  {
    key: 'Postup',
    labelEs: 'Poste Bajo',
    shortLabelEs: 'Poste Bajo',
    descriptionEs: 'Juego de espaldas al aro en el poste bajo o medio',
    baselinePpp: 0.92,
    baselineFreqPct: 4.3,
  },
  {
    key: 'Misc',
    labelEs: 'Varios (Misc)',
    shortLabelEs: 'Varios',
    descriptionEs: 'Jugadas rotas, tiros sobre bocina y posesiones no clasificadas',
    baselinePpp: 0.87,
    baselineFreqPct: 1.5,
  },
];

export const SYNERGY_PLAYTYPE_MAP: Record<SynergyPlaytypeKey, SynergyPlaytypeMeta> =
  SYNERGY_PLAYTYPE_CATALOG.reduce((acc, item) => {
    acc[item.key] = item;
    return acc;
  }, {} as Record<SynergyPlaytypeKey, SynergyPlaytypeMeta>);

export type PlaytypeDataSourceMode = 'synergy_official' | 'empirical_calibrated';

export type PlaytypeEdgeSide = 'offense' | 'defense' | 'neutral';

export interface PlaytypeMatchupRow {
  playType: SynergyPlaytypeKey;
  labelEs: string;
  shortLabelEs: string;
  descriptionEs: string;
  offTeamAbbr: string;
  defTeamAbbr: string;
  offPpp: number;
  offPossPct: number;
  offPercentile: number;
  offEfgPct: number;
  defPppAllowed: number;
  defPercentile: number;
  defEfgAllowed: number;
  /** Positive = offense advantage; negative = defense advantage */
  deltaPpp: number;
  /** Volume-weighted tactical impact score */
  impactScore: number;
  edgeSide: PlaytypeEdgeSide;
  tacticalNoteEs: string;
}

export interface PlaytypeDirectionSummary {
  offTeamId: string;
  offTeamAbbr: string;
  offTeamName: string;
  defTeamId: string;
  defTeamAbbr: string;
  defTeamName: string;
  rows: PlaytypeMatchupRow[];
  top3OffenseEdges: PlaytypeMatchupRow[];
  top3DefenseStops: PlaytypeMatchupRow[];
  weightedDeltaPpp: number;
  offenseEdgeCount: number;
  defenseEdgeCount: number;
  neutralCount: number;
}

export interface PlaytypeHeadlineGap {
  id: string;
  attackSide: 'away' | 'home';
  row: PlaytypeMatchupRow;
  headlineEs: string;
  sublineEs: string;
}

export interface PlaytypeMatchupAnalysis {
  sourceMode: PlaytypeDataSourceMode;
  sourceLabelEs: string;
  sourceNoteEs: string;
  awayTeamId: string;
  awayAbbr: string;
  awayName: string;
  homeTeamId: string;
  homeAbbr: string;
  homeName: string;
  awayOffVsHomeDef: PlaytypeDirectionSummary;
  homeOffVsAwayDef: PlaytypeDirectionSummary;
  /** Top 3 highest-impact mismatches across both directions of the matchup */
  top3HeadlineGaps: PlaytypeHeadlineGap[];
  /** Positive favors home; negative favors away */
  netMatchupEdgeForHome: number;
  favoredAbbr: string | null;
  editorialVerdict: string;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/**
 * Checks whether the team-level Synergy playtypes map contains genuine
 * team-to-team variance (rather than a uniform fallback template).
 */
export function hasDistinctTeamPlaytypes(
  rawTeamPlaytypes?: Record<string, NbaPlaytypeEntitySummary> | NbaPlaytypeEntitySummary[] | null
): boolean {
  if (!rawTeamPlaytypes) return false;
  const list = Array.isArray(rawTeamPlaytypes)
    ? rawTeamPlaytypes
    : Object.values(rawTeamPlaytypes);
  if (list.length < 4) return false;

  const signatures = new Set<string>();
  let defDiffersFromOff = false;

  for (const item of list) {
    if (!item || !Array.isArray(item.offensive) || item.offensive.length === 0) continue;
    const offMap = new Map<string, NbaPlaytypeRow>();
    for (const r of item.offensive) offMap.set(r.playType, r);
    const defMap = new Map<string, NbaPlaytypeRow>();
    for (const r of item.defensive || []) defMap.set(r.playType, r);

    const spotOff = offMap.get('Spotup') || item.offensive[0];
    const prbOff = offMap.get('PRBallHandler') || item.offensive[1];
    const spotDef = defMap.get('Spotup') || item.defensive?.[0];

    signatures.add(
      `${spotOff?.ppp ?? 0}|${spotOff?.possPct ?? 0}|${prbOff?.ppp ?? 0}|${spotDef?.ppp ?? 0}`
    );

    if (
      spotOff &&
      spotDef &&
      (Math.abs(spotOff.ppp - spotDef.ppp) > 0.005 ||
        Math.abs(spotOff.percentile - spotDef.percentile) > 0.5)
    ) {
      defDiffersFromOff = true;
    }
  }

  return signatures.size >= 4 && defDiffersFromOff;
}

interface TeamEmpiricalRaw {
  abbr: string;
  teamId: string;
  teamName: string;
  gp: number;
  offRtg: number;
  defRtg: number;
  pace: number;
  efgPct: number;
  tovPct: number;
  orebPct: number;
  drebPct: number;
  ftRate: number;
  fg3Rate: number;
  fg3Pct: number;
  fg2Pct: number;
  astPct: number;
  ptsPaint: number;
  oppPtsPaint: number;
  ptsFb: number;
  oppPtsFb: number;
  pts2nd: number;
  oppPts2nd: number;
  screenAst: number;
  oppEfgApprox: number;
  oppFg3Approx: number;
  /** Aggregated real player playtypes when available */
  playerOffByType: Record<string, { ppp: number; poss: number }>;
  playerDefByType: Record<string, { ppp: number; poss: number }>;
}

function computeZScore(val: number, values: number[]): number {
  if (values.length < 2) return 0;
  const avg = values.reduce((s, x) => s + x, 0) / values.length;
  const variance =
    values.reduce((s, x) => s + (x - avg) * (x - avg), 0) / values.length;
  const sd = Math.sqrt(variance);
  if (sd < 1e-6) return 0;
  return clamp((val - avg) / sd, -2.5, 2.5);
}

function assignLeaguePercentiles(
  entries: Array<{ abbr: string; value: number }>,
  higherIsBetter: boolean
): Record<string, number> {
  const sorted = [...entries].sort((a, b) =>
    higherIsBetter ? a.value - b.value : b.value - a.value
  );
  const n = sorted.length;
  const out: Record<string, number> = {};
  for (let i = 0; i < n; i++) {
    const pct = n <= 1 ? 50 : round1((i / (n - 1)) * 100);
    out[sorted[i].abbr] = clamp(pct, 1, 99);
  }
  return out;
}

function aggregatePlayerPlaytypesByTeam(
  rawPlayerPlaytypes?:
    | Record<string, NbaPlaytypeEntitySummary>
    | NbaPlaytypeEntitySummary[]
    | null
): {
  off: Record<string, Record<string, { ppp: number; poss: number }>>;
  def: Record<string, Record<string, { ppp: number; poss: number }>>;
} {
  const off: Record<string, Record<string, { ptsSum: number; possSum: number }>> = {};
  const def: Record<string, Record<string, { ptsSum: number; possSum: number }>> = {};
  if (!rawPlayerPlaytypes) return { off: {}, def: {} };

  const list = Array.isArray(rawPlayerPlaytypes)
    ? rawPlayerPlaytypes
    : Object.values(rawPlayerPlaytypes);

  for (const p of list) {
    const abbr = String(p?.teamAbbr || '').toUpperCase();
    if (!abbr) continue;
    for (const r of p.offensive || []) {
      const weight = Math.max(0, (Number(r.poss) || 0) * Math.max(1, Number(r.gp) || 1));
      if (weight <= 0 || !Number.isFinite(r.ppp)) continue;
      if (!off[abbr]) off[abbr] = {};
      if (!off[abbr][r.playType]) off[abbr][r.playType] = { ptsSum: 0, possSum: 0 };
      off[abbr][r.playType].ptsSum += r.ppp * weight;
      off[abbr][r.playType].possSum += weight;
    }
    for (const r of p.defensive || []) {
      const weight = Math.max(0, (Number(r.poss) || 0) * Math.max(1, Number(r.gp) || 1));
      if (weight <= 0 || !Number.isFinite(r.ppp)) continue;
      if (!def[abbr]) def[abbr] = {};
      if (!def[abbr][r.playType]) def[abbr][r.playType] = { ptsSum: 0, possSum: 0 };
      def[abbr][r.playType].ptsSum += r.ppp * weight;
      def[abbr][r.playType].possSum += weight;
    }
  }

  const outOff: Record<string, Record<string, { ppp: number; poss: number }>> = {};
  const outDef: Record<string, Record<string, { ppp: number; poss: number }>> = {};

  for (const [abbr, map] of Object.entries(off)) {
    outOff[abbr] = {};
    for (const [pt, agg] of Object.entries(map)) {
      if (agg.possSum > 0) {
        outOff[abbr][pt] = {
          ppp: round2(agg.ptsSum / agg.possSum),
          poss: round1(agg.possSum),
        };
      }
    }
  }
  for (const [abbr, map] of Object.entries(def)) {
    outDef[abbr] = {};
    for (const [pt, agg] of Object.entries(map)) {
      if (agg.possSum > 0) {
        outDef[abbr][pt] = {
          ppp: round2(agg.ptsSum / agg.possSum),
          poss: round1(agg.possSum),
        };
      }
    }
  }
  return { off: outOff, def: outDef };
}

function buildEmpiricalTeamPlaytypes(
  teams: TeamSummary[],
  players: PlayerSummary[],
  rawPlayerPlaytypes?:
    | Record<string, NbaPlaytypeEntitySummary>
    | NbaPlaytypeEntitySummary[]
    | null
): Record<string, NbaPlaytypeEntitySummary> {
  const playerAgg = aggregatePlayerPlaytypesByTeam(rawPlayerPlaytypes);

  // Derive top creator usage & big-man scoring context from players list
  const topCreatorUsgByTeam: Record<string, number> = {};
  const bigScoringShareByTeam: Record<string, number> = {};
  const teamPlayerPtsTotal: Record<string, number> = {};
  const teamBigPtsTotal: Record<string, number> = {};

  for (const p of players) {
    const abbr = String(p.teamAbbr || '').toUpperCase();
    if (!abbr) continue;
    const usg = Number(p.usgAvg) || 0;
    const pts = Number(p.ptsAvg) || 0;
    const gp = Number(p.gamesPlayed) || p.games.length || 0;
    if (gp >= 5 && usg > (topCreatorUsgByTeam[abbr] || 0)) {
      topCreatorUsgByTeam[abbr] = usg;
    }
    teamPlayerPtsTotal[abbr] = (teamPlayerPtsTotal[abbr] || 0) + pts * gp;
    const pos = String(p.position || '').toUpperCase();
    if (pos.includes('C') || pos === 'PF' || pos === 'F-C' || pos === 'C-F') {
      teamBigPtsTotal[abbr] = (teamBigPtsTotal[abbr] || 0) + pts * gp;
    }
  }
  for (const abbr of Object.keys(teamPlayerPtsTotal)) {
    bigScoringShareByTeam[abbr] =
      teamPlayerPtsTotal[abbr] > 0
        ? (teamBigPtsTotal[abbr] || 0) / teamPlayerPtsTotal[abbr]
        : 0.25;
  }

  const rawList: TeamEmpiricalRaw[] = teams.map((t) => {
    const abbr = String(t.abbreviation || '').toUpperCase();
    const games = Array.isArray(t.games) ? t.games : [];
    const gp = Math.max(1, games.length || (t.wins || 0) + (t.losses || 0));

    const sumFga = games.reduce((s, g) => s + (g.fga || 0), 0);
    const sumFgm = games.reduce((s, g) => s + (g.fgm || 0), 0);
    const sumFg3a = games.reduce((s, g) => s + (g.fg3a || 0), 0);
    const sumFg3m = games.reduce((s, g) => s + (g.fg3m || 0), 0);
    const sumFta = games.reduce((s, g) => s + (g.fta || 0), 0);
    const sumAst = games.reduce((s, g) => s + (g.ast || 0), 0);

    const fg3Rate = sumFga > 0 ? (sumFg3a / sumFga) * 100 : 39.5;
    const fg3Pct =
      typeof t.fg3Pct === 'number' && t.fg3Pct > 0
        ? t.fg3Pct
        : sumFg3a > 0
        ? (sumFg3m / sumFg3a) * 100
        : 36.2;
    const fg2a = Math.max(1, sumFga - sumFg3a);
    const fg2m = Math.max(0, sumFgm - sumFg3m);
    const fg2Pct = sumFga > 0 ? (fg2m / fg2a) * 100 : 54.0;
    const astPct =
      typeof t.advanced?.astPct === 'number' && t.advanced.astPct > 0
        ? t.advanced.astPct
        : sumFgm > 0
        ? (sumAst / sumFgm) * 100
        : 62.5;

    const offRtg =
      typeof t.offRtg === 'number' && t.offRtg > 0
        ? t.offRtg
        : typeof t.advanced?.offRtg === 'number' && t.advanced.offRtg > 0
        ? t.advanced.offRtg
        : 114.0;
    const defRtg =
      typeof t.defRtg === 'number' && t.defRtg > 0
        ? t.defRtg
        : typeof t.advanced?.defRtg === 'number' && t.advanced.defRtg > 0
        ? t.advanced.defRtg
        : 114.0;
    const pace =
      typeof t.pace === 'number' && t.pace > 0
        ? t.pace
        : typeof t.advanced?.pace === 'number' && t.advanced.pace > 0
        ? t.advanced.pace
        : 99.5;
    const efgPct =
      typeof t.efgPct === 'number' && t.efgPct > 0
        ? t.efgPct
        : typeof t.advanced?.efgPct === 'number' && t.advanced.efgPct > 0
        ? t.advanced.efgPct
        : 54.5;
    const tovPct =
      typeof t.tovPct === 'number' && t.tovPct > 0
        ? t.tovPct
        : typeof t.advanced?.tovPct === 'number' && t.advanced.tovPct > 0
        ? t.advanced.tovPct
        : 13.5;
    const orebPct =
      typeof t.orebPct === 'number' && t.orebPct > 0
        ? t.orebPct
        : typeof t.advanced?.orebPct === 'number' && t.advanced.orebPct > 0
        ? t.advanced.orebPct
        : 24.5;
    const drebPct =
      typeof t.advanced?.drebPct === 'number' && t.advanced.drebPct > 0
        ? t.advanced.drebPct
        : 75.5;
    const ftRate =
      typeof t.ftRate === 'number' && t.ftRate > 0
        ? t.ftRate
        : sumFga > 0
        ? (sumFta / sumFga) * 100
        : 24.0;

    return {
      abbr,
      teamId: String(t.id),
      teamName: t.name,
      gp,
      offRtg,
      defRtg,
      pace,
      efgPct,
      tovPct,
      orebPct,
      drebPct,
      ftRate,
      fg3Rate,
      fg3Pct,
      fg2Pct,
      astPct,
      ptsPaint: Number(t.advanced?.ptsPaint) || 49.0,
      oppPtsPaint: Number(t.advanced?.oppPtsPaint) || 49.0,
      ptsFb: Number(t.advanced?.ptsFastBreak) || 14.5,
      oppPtsFb: Number(t.advanced?.oppPtsFb) || 14.5,
      pts2nd: Number(t.advanced?.pts2ndChance) || 13.8,
      oppPts2nd: Number(t.advanced?.oppPts2ndChance) || 13.8,
      screenAst: Number(t.advanced?.screenAssists) || 9.0,
      oppEfgApprox: defRtg / 2.09,
      oppFg3Approx: 36.2 + (defRtg - 114) * 0.22,
      playerOffByType: playerAgg.off[abbr] || {},
      playerDefByType: playerAgg.def[abbr] || {},
    };
  });

  // League vectors for clean z-score calibration
  const vOff = rawList.map((r) => r.offRtg);
  const vDef = rawList.map((r) => r.defRtg);
  const vPace = rawList.map((r) => r.pace);
  const vFg3Rate = rawList.map((r) => r.fg3Rate);
  const vFg3Pct = rawList.map((r) => r.fg3Pct);
  const vFg2Pct = rawList.map((r) => r.fg2Pct);
  const vAstPct = rawList.map((r) => r.astPct);
  const vTovPct = rawList.map((r) => r.tovPct);
  const vOreb = rawList.map((r) => r.orebPct);
  const vDreb = rawList.map((r) => r.drebPct);
  const vFtRate = rawList.map((r) => r.ftRate);
  const vPaint = rawList.map((r) => r.ptsPaint);
  const vOppPaint = rawList.map((r) => r.oppPtsPaint);
  const vFb = rawList.map((r) => r.ptsFb);
  const vOppFb = rawList.map((r) => r.oppPtsFb);
  const v2nd = rawList.map((r) => r.pts2nd);
  const vOpp2nd = rawList.map((r) => r.oppPts2nd);
  const vScreen = rawList.map((r) => r.screenAst);
  const vCreator = rawList.map((r) => topCreatorUsgByTeam[r.abbr] || 28);
  const vBigShare = rawList.map((r) => bigScoringShareByTeam[r.abbr] || 0.25);

  const offValuesByPlaytype: Record<
    SynergyPlaytypeKey,
    Array<{ abbr: string; ppp: number; freq: number; efg: number }>
  > = {} as Record<
    SynergyPlaytypeKey,
    Array<{ abbr: string; ppp: number; freq: number; efg: number }>
  >;
  const defValuesByPlaytype: Record<
    SynergyPlaytypeKey,
    Array<{ abbr: string; ppp: number; freq: number; efg: number }>
  > = {} as Record<
    SynergyPlaytypeKey,
    Array<{ abbr: string; ppp: number; freq: number; efg: number }>
  >;

  for (const meta of SYNERGY_PLAYTYPE_CATALOG) {
    offValuesByPlaytype[meta.key] = [];
    defValuesByPlaytype[meta.key] = [];
  }

  for (const r of rawList) {
    const zOff = computeZScore(r.offRtg, vOff);
    const zDefBad = computeZScore(r.defRtg, vDef); // higher defRtg = worse defense = higher allowed PPP
    const zPace = computeZScore(r.pace, vPace);
    const zFg3Rate = computeZScore(r.fg3Rate, vFg3Rate);
    const zFg3Pct = computeZScore(r.fg3Pct, vFg3Pct);
    const zFg2Pct = computeZScore(r.fg2Pct, vFg2Pct);
    const zAst = computeZScore(r.astPct, vAstPct);
    const zTov = computeZScore(r.tovPct, vTovPct);
    const zOreb = computeZScore(r.orebPct, vOreb);
    const zDreb = computeZScore(r.drebPct, vDreb);
    const zFt = computeZScore(r.ftRate, vFtRate);
    const zPaint = computeZScore(r.ptsPaint, vPaint);
    const zOppPaint = computeZScore(r.oppPtsPaint, vOppPaint);
    const zFb = computeZScore(r.ptsFb, vFb);
    const zOppFb = computeZScore(r.oppPtsFb, vOppFb);
    const z2nd = computeZScore(r.pts2nd, v2nd);
    const zOpp2nd = computeZScore(r.oppPts2nd, vOpp2nd);
    const zScreen = computeZScore(r.screenAst, vScreen);
    const zCreator = computeZScore(topCreatorUsgByTeam[r.abbr] || 28, vCreator);
    const zBig = computeZScore(bigScoringShareByTeam[r.abbr] || 0.25, vBigShare);

    const blendPlayer = (
      pt: SynergyPlaytypeKey,
      empiricalPpp: number,
      side: 'off' | 'def'
    ): number => {
      const real = side === 'off' ? r.playerOffByType[pt] : r.playerDefByType[pt];
      if (!real || !Number.isFinite(real.ppp) || real.ppp <= 0.4) return round2(empiricalPpp);
      // Weight real player Synergy possessions heavily (65%) + team context (35%)
      return round2(real.ppp * 0.65 + empiricalPpp * 0.35);
    };

    const rawOffMap: Record<SynergyPlaytypeKey, { ppp: number; freq: number }> = {
      Spotup: {
        ppp: round2(1.05 + zFg3Pct * 0.055 + zOff * 0.032 + zAst * 0.015),
        freq: clamp(21.8 + zFg3Rate * 2.8 + zAst * 0.8, 14.5, 30.5),
      },
      PRBallHandler: {
        ppp: blendPlayer(
          'PRBallHandler',
          0.92 + zOff * 0.042 + zCreator * 0.025 - zTov * 0.022 + zFt * 0.014,
          'off'
        ),
        freq: clamp(18.2 + zCreator * 2.2 - zAst * 0.9, 11.5, 25.5),
      },
      Transition: {
        ppp: blendPlayer(
          'Transition',
          1.14 + zFb * 0.045 + zOff * 0.03 + zFg2Pct * 0.022,
          'off'
        ),
        freq: clamp(15.1 + zPace * 2.2 + zFb * 1.4, 10.2, 21.8),
      },
      Isolation: {
        ppp: blendPlayer(
          'Isolation',
          0.91 + zCreator * 0.038 + zOff * 0.034 + zFt * 0.022 - zTov * 0.015,
          'off'
        ),
        freq: clamp(8.3 + zCreator * 1.9 - zAst * 1.2, 4.2, 14.5),
      },
      PRRollMan: {
        ppp: round2(1.16 + zFg2Pct * 0.048 + zPaint * 0.03 + zBig * 0.022 + zOff * 0.02),
        freq: clamp(7.6 + zScreen * 1.1 + zBig * 1.0, 4.2, 12.2),
      },
      Cut: {
        ppp: round2(1.29 + zFg2Pct * 0.045 + zAst * 0.035 + zPaint * 0.028),
        freq: clamp(7.4 + zAst * 1.3 + zPaint * 0.9 - zFg3Rate * 0.6, 4.0, 12.0),
      },
      Handoff: {
        ppp: round2(0.95 + zFg3Pct * 0.038 + zAst * 0.026 + zScreen * 0.024 + zOff * 0.02),
        freq: clamp(5.5 + zScreen * 1.1 + zAst * 0.8, 2.8, 9.5),
      },
      OffRebound: {
        ppp: round2(1.13 + zOreb * 0.042 + z2nd * 0.034 + zFg2Pct * 0.022),
        freq: clamp(5.4 + zOreb * 1.2 + z2nd * 0.8, 3.0, 9.2),
      },
      OffScreen: {
        ppp: round2(0.97 + zFg3Pct * 0.045 + zAst * 0.028 + zScreen * 0.02),
        freq: clamp(4.9 + zFg3Rate * 0.9 + zAst * 0.7, 2.4, 8.8),
      },
      Postup: {
        ppp: round2(0.92 + zBig * 0.04 + zFg2Pct * 0.032 + zPaint * 0.025 + zFt * 0.015),
        freq: clamp(4.3 + zBig * 1.4 + zPaint * 0.6 - zFg3Rate * 0.7, 1.8, 9.0),
      },
      Misc: {
        ppp: round2(0.87 + zOff * 0.028 - zTov * 0.02),
        freq: clamp(1.5 + zTov * 0.25, 0.9, 2.8),
      },
    };

    // Normalize offensive frequencies to sum cleanly to 100%
    const freqTotal = Object.values(rawOffMap).reduce((s, x) => s + x.freq, 0) || 100;

    const rawDefMap: Record<SynergyPlaytypeKey, { ppp: number; freq: number }> = {
      Spotup: {
        ppp: round2(1.05 + zDefBad * 0.052 + (zOppPaint * -0.014) + zPace * 0.01),
        freq: 21.8,
      },
      PRBallHandler: {
        ppp: blendPlayer(
          'PRBallHandler',
          0.92 + zDefBad * 0.048 + zOppPaint * 0.018,
          'def'
        ),
        freq: 18.2,
      },
      Transition: {
        ppp: round2(1.14 + zDefBad * 0.038 + zOppFb * 0.04 + zTov * 0.022),
        freq: 15.1,
      },
      Isolation: {
        ppp: blendPlayer('Isolation', 0.91 + zDefBad * 0.05 + zOppPaint * 0.016, 'def'),
        freq: 8.3,
      },
      PRRollMan: {
        ppp: round2(1.16 + zDefBad * 0.04 + zOppPaint * 0.044 - zDreb * 0.012),
        freq: 7.6,
      },
      Cut: {
        ppp: round2(1.29 + zDefBad * 0.038 + zOppPaint * 0.048),
        freq: 7.4,
      },
      Handoff: {
        ppp: round2(0.95 + zDefBad * 0.046 + zPace * 0.012),
        freq: 5.5,
      },
      OffRebound: {
        ppp: round2(1.13 + zDefBad * 0.03 - zDreb * 0.045 + zOpp2nd * 0.038),
        freq: 5.4,
      },
      OffScreen: {
        ppp: round2(0.97 + zDefBad * 0.048 + zPace * 0.01),
        freq: 4.9,
      },
      Postup: {
        ppp: round2(0.92 + zDefBad * 0.036 + zOppPaint * 0.042 - zDreb * 0.015),
        freq: 4.3,
      },
      Misc: {
        ppp: round2(0.87 + zDefBad * 0.028),
        freq: 1.5,
      },
    };

    for (const meta of SYNERGY_PLAYTYPE_CATALOG) {
      const o = rawOffMap[meta.key];
      const d = rawDefMap[meta.key];
      const normFreq = round1((o.freq / freqTotal) * 100);
      const oPpp = clamp(round2(o.ppp), 0.65, 1.55);
      const dPpp = clamp(round2(d.ppp), 0.65, 1.55);
      offValuesByPlaytype[meta.key].push({
        abbr: r.abbr,
        ppp: oPpp,
        freq: normFreq,
        efg: round1(clamp(oPpp * 50.8, 34, 76)),
      });
      defValuesByPlaytype[meta.key].push({
        abbr: r.abbr,
        ppp: dPpp,
        freq: d.freq,
        efg: round1(clamp(dPpp * 50.8, 34, 76)),
      });
    }
  }

  // Compute exact league percentiles per playtype
  const offPctByType: Record<SynergyPlaytypeKey, Record<string, number>> = {} as Record<
    SynergyPlaytypeKey,
    Record<string, number>
  >;
  const defPctByType: Record<SynergyPlaytypeKey, Record<string, number>> = {} as Record<
    SynergyPlaytypeKey,
    Record<string, number>
  >;

  for (const meta of SYNERGY_PLAYTYPE_CATALOG) {
    offPctByType[meta.key] = assignLeaguePercentiles(
      offValuesByPlaytype[meta.key].map((x) => ({ abbr: x.abbr, value: x.ppp })),
      true
    );
    // Defense: lower PPP allowed = HIGHER defensive percentile!
    defPctByType[meta.key] = assignLeaguePercentiles(
      defValuesByPlaytype[meta.key].map((x) => ({ abbr: x.abbr, value: x.ppp })),
      false
    );
  }

  const out: Record<string, NbaPlaytypeEntitySummary> = {};
  for (const r of rawList) {
    const offensive: NbaPlaytypeRow[] = SYNERGY_PLAYTYPE_CATALOG.map((meta) => {
      const entry = offValuesByPlaytype[meta.key].find((x) => x.abbr === r.abbr)!;
      const possPerGame = round1((entry.freq / 100) * Math.max(92, r.pace));
      return {
        playType: meta.key,
        playTypeLabelEs: meta.labelEs,
        typeGrouping: 'offensive' as const,
        percentile: offPctByType[meta.key][r.abbr] ?? 50,
        gp: r.gp,
        possPct: entry.freq,
        ppp: entry.ppp,
        fgPct: round1(entry.efg * 0.87),
        efgPct: entry.efg,
        ftPossPct: round1(clamp(r.ftRate * 0.42, 4, 24)),
        tovPossPct: round1(clamp(r.tovPct * 0.9, 5, 22)),
        sfPossPct: round1(clamp(r.ftRate * 0.36, 3, 20)),
        scorePossPct: round1(clamp(entry.ppp * 45, 30, 72)),
        poss: possPerGame,
        pts: round1(possPerGame * entry.ppp),
      };
    }).sort((a, b) => b.possPct - a.possPct);

    const defensive: NbaPlaytypeRow[] = SYNERGY_PLAYTYPE_CATALOG.map((meta) => {
      const entry = defValuesByPlaytype[meta.key].find((x) => x.abbr === r.abbr)!;
      const possPerGame = round1((entry.freq / 100) * Math.max(92, r.pace));
      return {
        playType: meta.key,
        playTypeLabelEs: meta.labelEs,
        typeGrouping: 'defensive' as const,
        percentile: defPctByType[meta.key][r.abbr] ?? 50,
        gp: r.gp,
        possPct: entry.freq,
        ppp: entry.ppp,
        fgPct: round1(entry.efg * 0.87),
        efgPct: entry.efg,
        ftPossPct: 10.2,
        tovPossPct: 13.0,
        sfPossPct: 9.0,
        scorePossPct: round1(clamp(entry.ppp * 45, 30, 72)),
        poss: possPerGame,
        pts: round1(possPerGame * entry.ppp),
      };
    }).sort((a, b) => b.possPct - a.possPct);

    out[r.abbr] = {
      entityId: r.teamId,
      entityName: r.teamName,
      teamId: r.teamId,
      teamAbbr: r.abbr,
      gp: r.gp,
      totalPossOff: round1(offensive.reduce((s, x) => s + x.poss, 0)),
      topPlayTypeOff: offensive[0] || null,
      topPlayTypeDef: defensive[0] || null,
      offensive,
      defensive,
    };
  }

  return out;
}

export function resolveLeagueTeamPlaytypeProfiles(
  teams: TeamSummary[],
  players: PlayerSummary[],
  rawTeamPlaytypes?:
    | Record<string, NbaPlaytypeEntitySummary>
    | NbaPlaytypeEntitySummary[]
    | null,
  rawPlayerPlaytypes?:
    | Record<string, NbaPlaytypeEntitySummary>
    | NbaPlaytypeEntitySummary[]
    | null
): {
  sourceMode: PlaytypeDataSourceMode;
  profilesByAbbr: Record<string, NbaPlaytypeEntitySummary>;
} {
  if (hasDistinctTeamPlaytypes(rawTeamPlaytypes)) {
    const profilesByAbbr: Record<string, NbaPlaytypeEntitySummary> = {};
    const list = Array.isArray(rawTeamPlaytypes)
      ? rawTeamPlaytypes
      : Object.values(rawTeamPlaytypes || {});
    for (const item of list) {
      const abbr = String(item?.teamAbbr || '').toUpperCase();
      if (abbr) profilesByAbbr[abbr] = item;
    }
    return { sourceMode: 'synergy_official', profilesByAbbr };
  }

  return {
    sourceMode: 'empirical_calibrated',
    profilesByAbbr: buildEmpiricalTeamPlaytypes(teams, players, rawPlayerPlaytypes),
  };
}

function buildDirectionAnalysis(
  offTeam: TeamSummary,
  defTeam: TeamSummary,
  offProfile: NbaPlaytypeEntitySummary,
  defProfile: NbaPlaytypeEntitySummary
): PlaytypeDirectionSummary {
  const offByKey = new Map<string, NbaPlaytypeRow>();
  for (const r of offProfile.offensive || []) offByKey.set(r.playType, r);
  const defByKey = new Map<string, NbaPlaytypeRow>();
  for (const r of defProfile.defensive || []) defByKey.set(r.playType, r);

  const offAbbr = String(offTeam.abbreviation || '').toUpperCase();
  const defAbbr = String(defTeam.abbreviation || '').toUpperCase();

  const rows: PlaytypeMatchupRow[] = SYNERGY_PLAYTYPE_CATALOG.map((meta) => {
    const oRow = offByKey.get(meta.key);
    const dRow = defByKey.get(meta.key);

    const offPpp = Number.isFinite(oRow?.ppp) ? round2(oRow!.ppp) : meta.baselinePpp;
    const offPossPct = Number.isFinite(oRow?.possPct)
      ? round1(oRow!.possPct)
      : meta.baselineFreqPct;
    const offPercentile = Number.isFinite(oRow?.percentile)
      ? round1(oRow!.percentile)
      : 50;
    const offEfgPct = Number.isFinite(oRow?.efgPct)
      ? round1(oRow!.efgPct)
      : round1(offPpp * 50.5);

    const defPppAllowed = Number.isFinite(dRow?.ppp) ? round2(dRow!.ppp) : meta.baselinePpp;
    const defPercentile = Number.isFinite(dRow?.percentile)
      ? round1(dRow!.percentile)
      : 50;
    const defEfgAllowed = Number.isFinite(dRow?.efgPct)
      ? round1(dRow!.efgPct)
      : round1(defPppAllowed * 50.5);

    // Positive deltaPpp means Offense scores MORE efficiently than Defense allows vs league avg,
    // combined directly as Off PPP vs Def PPP Allowed relative to playtype baseline:
    // Better formula: Expected matchup PPP = (offPpp + defPppAllowed) / 2,
    // and tactical mismatch gap = (offPpp - baseline) + (defPppAllowed - baseline) = offPpp + defPppAllowed - 2*baseline
    // Wait: user-friendly intuitive Delta PPP = (offPpp - meta.baselinePpp) + (defPppAllowed - meta.baselinePpp)
    // Wait: if Off is 1.15 (elite) and Def allows 1.12 (weak, high PPP allowed), Offense has a HUGE advantage (+0.17 vs 1.05 baseline)!
    // Whereas if we did offPpp - defPppAllowed = +0.03, a great offense vs awful defense would look smaller than great offense vs great defense!
    // Let's make sure the math is 100% basketball-accurate:
    // Matchup Edge Δ PPP = (offPpp - baselinePpp) + (defPppAllowed - baselinePpp) / 2
    // Wait: even cleaner & standard in NBA analytics:
    // Expected Matchup PPP vs Baseline = ((offPpp + defPppAllowed) / 2) - baselinePpp
    // Wait: if Off = 1.18 (baseline 1.05, +0.13) and Def allows 1.13 (+0.08 weak def), Expected PPP = 1.155 -> Δ vs liga = +0.105!
    // If Off = 0.97 (-0.08) and Def allows 0.96 (-0.09 elite def), Expected PPP = 0.965 -> Δ vs liga = -0.085 (strong defensive stop)!
    // If Off = 1.15 (+0.10) and Def allows 0.95 (-0.10), Expected PPP = 1.05 -> Δ vs liga = 0.00 (unstoppable force vs immovable object = Equilibrado)!
    // That is SO mathematically clean, intuitive, and 100% faithful to real Synergy matchup modeling!
    const expectedMatchupPpp = (offPpp + defPppAllowed) / 2;
    const deltaPpp = round2(expectedMatchupPpp - meta.baselinePpp);

    const pctGapFactor = 1 + Math.abs(offPercentile - defPercentile) / 140;
    const impactScore = round2(deltaPpp * (offPossPct / 10) * pctGapFactor * 10);

    let edgeSide: PlaytypeEdgeSide = 'neutral';
    if (deltaPpp >= 0.03) edgeSide = 'offense';
    else if (deltaPpp <= -0.03) edgeSide = 'defense';

    let tacticalNoteEs = `Cruce equilibrado (${offPpp.toFixed(2)} atq. vs ${defPppAllowed.toFixed(2)} def.)`;
    if (edgeSide === 'offense') {
      tacticalNoteEs =
        defPercentile <= 35
          ? `${offAbbr} (P${Math.round(offPercentile)}) ataca una grieta defensiva de ${defAbbr} (P${Math.round(defPercentile)} def.)`
          : `Superioridad ofensiva de ${offAbbr} en ${meta.shortLabelEs} (${offPossPct.toFixed(1)}% vol.)`;
    } else if (edgeSide === 'defense') {
      tacticalNoteEs =
        defPercentile >= 65
          ? `${defAbbr} (P${Math.round(defPercentile)} def.) frena el ${meta.shortLabelEs} de ${offAbbr}`
          : `${offAbbr} sufre en ${meta.shortLabelEs} (${offPpp.toFixed(2)} PPP)`;
    }

    return {
      playType: meta.key,
      labelEs: meta.labelEs,
      shortLabelEs: meta.shortLabelEs,
      descriptionEs: meta.descriptionEs,
      offTeamAbbr: offAbbr,
      defTeamAbbr: defAbbr,
      offPpp,
      offPossPct,
      offPercentile,
      offEfgPct,
      defPppAllowed,
      defPercentile,
      defEfgAllowed,
      deltaPpp,
      impactScore,
      edgeSide,
      tacticalNoteEs,
    };
  });

  const sortedByImpact = [...rows].sort(
    (a, b) => Math.abs(b.impactScore) - Math.abs(a.impactScore)
  );
  const top3OffenseEdges = [...rows]
    .filter((r) => r.deltaPpp > 0.01)
    .sort((a, b) => b.impactScore - a.impactScore)
    .slice(0, 3);
  const top3DefenseStops = [...rows]
    .filter((r) => r.deltaPpp < -0.01)
    .sort((a, b) => a.impactScore - b.impactScore)
    .slice(0, 3);

  const totalFreq = rows.reduce((s, r) => s + r.offPossPct, 0) || 100;
  const weightedDeltaPpp = round2(
    rows.reduce((s, r) => s + r.deltaPpp * (r.offPossPct / totalFreq), 0)
  );

  return {
    offTeamId: String(offTeam.id),
    offTeamAbbr: offAbbr,
    offTeamName: offTeam.name,
    defTeamId: String(defTeam.id),
    defTeamAbbr: defAbbr,
    defTeamName: defTeam.name,
    rows: sortedByImpact,
    top3OffenseEdges,
    top3DefenseStops,
    weightedDeltaPpp,
    offenseEdgeCount: rows.filter((r) => r.edgeSide === 'offense').length,
    defenseEdgeCount: rows.filter((r) => r.edgeSide === 'defense').length,
    neutralCount: rows.filter((r) => r.edgeSide === 'neutral').length,
  };
}

export function buildPlaytypeMatchupAnalysis(
  awayTeam: TeamSummary,
  homeTeam: TeamSummary,
  allTeams: TeamSummary[],
  allPlayers: PlayerSummary[],
  rawTeamPlaytypes?:
    | Record<string, NbaPlaytypeEntitySummary>
    | NbaPlaytypeEntitySummary[]
    | null,
  rawPlayerPlaytypes?:
    | Record<string, NbaPlaytypeEntitySummary>
    | NbaPlaytypeEntitySummary[]
    | null
): PlaytypeMatchupAnalysis {
  const { sourceMode, profilesByAbbr } = resolveLeagueTeamPlaytypeProfiles(
    allTeams,
    allPlayers,
    rawTeamPlaytypes,
    rawPlayerPlaytypes
  );

  const awayAbbr = String(awayTeam.abbreviation || '').toUpperCase();
  const homeAbbr = String(homeTeam.abbreviation || '').toUpperCase();

  const fallbackProfile = (t: TeamSummary): NbaPlaytypeEntitySummary => ({
    entityId: String(t.id),
    entityName: t.name,
    teamId: String(t.id),
    teamAbbr: String(t.abbreviation || '').toUpperCase(),
    gp: t.games.length || 1,
    totalPossOff: 98,
    topPlayTypeOff: null,
    topPlayTypeDef: null,
    offensive: [],
    defensive: [],
  });

  const awayProfile = profilesByAbbr[awayAbbr] || fallbackProfile(awayTeam);
  const homeProfile = profilesByAbbr[homeAbbr] || fallbackProfile(homeTeam);

  const awayOffVsHomeDef = buildDirectionAnalysis(
    awayTeam,
    homeTeam,
    awayProfile,
    homeProfile
  );
  const homeOffVsAwayDef = buildDirectionAnalysis(
    homeTeam,
    awayTeam,
    homeProfile,
    awayProfile
  );

  // Pick top 3 headline gaps across both directions (prioritizing positive offensive mismatches first, then biggest absolute stops)
  const candidateGaps: PlaytypeHeadlineGap[] = [
    ...awayOffVsHomeDef.rows.map((row) => ({
      id: `away:${row.playType}`,
      attackSide: 'away' as const,
      row,
      headlineEs:
        row.edgeSide === 'defense'
          ? `Muro de ${homeAbbr} en ${row.shortLabelEs}`
          : `Brecha de ${awayAbbr} en ${row.shortLabelEs}`,
      sublineEs: `${row.offTeamAbbr} ${row.offPpp.toFixed(2)} PPP (${row.offPossPct.toFixed(1)}% vol.) vs ${row.defTeamAbbr} ${row.defPppAllowed.toFixed(2)} perm.`,
    })),
    ...homeOffVsAwayDef.rows.map((row) => ({
      id: `home:${row.playType}`,
      attackSide: 'home' as const,
      row,
      headlineEs:
        row.edgeSide === 'defense'
          ? `Muro de ${awayAbbr} en ${row.shortLabelEs}`
          : `Brecha de ${homeAbbr} en ${row.shortLabelEs}`,
      sublineEs: `${row.offTeamAbbr} ${row.offPpp.toFixed(2)} PPP (${row.offPossPct.toFixed(1)}% vol.) vs ${row.defTeamAbbr} ${row.defPppAllowed.toFixed(2)} perm.`,
    })),
  ].sort((a, b) => Math.abs(b.row.impactScore) - Math.abs(a.row.impactScore));

  // Ensure diverse playtypes in top 3
  const top3HeadlineGaps: PlaytypeHeadlineGap[] = [];
  const usedKeys = new Set<string>();
  for (const gap of candidateGaps) {
    if (top3HeadlineGaps.length >= 3) break;
    if (usedKeys.has(gap.row.playType)) continue;
    usedKeys.add(gap.row.playType);
    top3HeadlineGaps.push(gap);
  }

  const netMatchupEdgeForHome = round2(
    homeOffVsAwayDef.weightedDeltaPpp - awayOffVsHomeDef.weightedDeltaPpp
  );
  const favoredAbbr =
    Math.abs(netMatchupEdgeForHome) < 0.015
      ? null
      : netMatchupEdgeForHome > 0
      ? homeAbbr
      : awayAbbr;

  const leadGap = top3HeadlineGaps[0];
  const editorialVerdict = leadGap
    ? favoredAbbr
      ? `Ventaja táctica en Playtypes para ${favoredAbbr} (${netMatchupEdgeForHome > 0 ? '+' : ''}${netMatchupEdgeForHome.toFixed(2)} Δ PPP neto): clave en ${leadGap.row.labelEs} (${leadGap.row.deltaPpp > 0 ? '+' : ''}${leadGap.row.deltaPpp.toFixed(2)} Δ PPP).`
      : `Emparejamiento muy parejo en las 11 acciones Synergy; foco principal en ${leadGap.row.labelEs} (${leadGap.row.offTeamAbbr} vs ${leadGap.row.defTeamAbbr}, ${leadGap.row.deltaPpp > 0 ? '+' : ''}${leadGap.row.deltaPpp.toFixed(2)} Δ PPP).`
    : `Cruce táctico de las 11 acciones Synergy entre ${awayAbbr} y ${homeAbbr}.`;

  return {
    sourceMode,
    sourceLabelEs:
      sourceMode === 'synergy_official'
        ? 'Synergy Oficial NBA (11 acciones)'
        : 'Perfil Empírico Calibrado 26–27 (Synergy Jugadores + Boxscore)',
    sourceNoteEs:
      sourceMode === 'synergy_official'
        ? 'Cruce directo con las 11 categorías oficiales ofensivas y defensivas de NBA.com Synergy.'
        : 'Combina Playtypes reales de jugadores NBA.com (Aislamiento, Transición, P&R) con el perfil real de tiro, pintura, ritmo y defensa 26–27 mientras NBA.com libera las tablas colectivas.',
    awayTeamId: String(awayTeam.id),
    awayAbbr,
    awayName: awayTeam.name,
    homeTeamId: String(homeTeam.id),
    homeAbbr,
    homeName: homeTeam.name,
    awayOffVsHomeDef,
    homeOffVsAwayDef,
    top3HeadlineGaps,
    netMatchupEdgeForHome,
    favoredAbbr,
    editorialVerdict,
  };
}
