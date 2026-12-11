import type {
  InjuriesRotationPayload,
  InjuryStatusCode,
  PlayerGameLog,
  PlayerSummary,
  TeamSummary,
} from '../types/nba';
import { mean, round1, stdDev } from './numberFormatters';
import { evaluateVsLeague, type LeagueBenchmarks } from './humanize';
import {
  buildInjuriesLookupIndex,
  findPlayerInjury,
  getInjuryStatusVisualMeta,
  type InjuriesLookupIndex,
} from './injuriesClient';

import {
  DEFAULT_FORM_INDEX_CONFIG,
  normalizeFormIndexConfig,
  type FormIndexConfig,
} from './formIndexConfig';

export type PlayerFormTierId =
  | 'hot'
  | 'strong'
  | 'rising'
  | 'steady'
  | 'slump';

export interface PlayerFormIndexRow {
  playerId: string;
  playerName: string;
  teamAbbr: string;
  position: string;
  headshotUrl?: string;
  xGamesRequested: number;
  sampleGames: number;
  windowMinutes: number;
  seasonMinutes: number;
  formScore: number; // 0 - 100
  levelScore: number; // 0 - 100
  surgeScore: number; // 0 - 100
  consistencyScore: number; // 0 - 100
  tierId: PlayerFormTierId;
  tierLabel: string;
  direction: 'positive' | 'negative';
  windowPts: number;
  windowReb: number;
  windowAst: number;
  windowTsPct: number;
  seasonTsPct: number;
  windowGmSc: number;
  seasonGmSc: number;
  gmScDelta: number;
  ptsDelta: number;
  compositeZVsNba: number;
  nbaPct: number;
  positiveGamesCount: number;
  sparkValues: number[];
  statLineSummary: string;
  isUnavailable: boolean;
  unavailableReason: string | null;
  missedTeamGames: number;
  daysSinceLastGame: number;
  lastGameDate: string;
  injuryStatusCode?: InjuryStatusCode;
  injuryTag?: string;
}

export interface PlayerFormContextOptions {
  teams?: TeamSummary[];
  injuriesData?: InjuriesRotationPayload | null;
  includeUnavailable?: boolean;
  formConfig?: FormIndexConfig;
}

export function getFormDirectionThreshold(cfg: FormIndexConfig): number {
  return Math.min(
    cfg.risingMin,
    Math.max(cfg.steadyMin + 1, Math.round((cfg.steadyMin + cfg.risingMin) / 2 + 2))
  );
}

interface AvailabilityContext {
  latestLeagueDateMs: number | null;
  teamDatesById: Map<string, number[]>;
  teamDatesByAbbr: Map<string, number[]>;
  injuriesIndex: InjuriesLookupIndex | null;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function parseDateDayMs(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const isoMatch = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (Number.isFinite(y) && Number.isFinite(m) && Number.isFinite(d)) {
      return Date.UTC(y, m - 1, d);
    }
  }
  const parsed = Date.parse(String(dateStr));
  if (!Number.isFinite(parsed)) return null;
  const dt = new Date(parsed);
  return Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
}

function buildAvailabilityContext(
  players: PlayerSummary[],
  teams?: TeamSummary[],
  injuriesData?: InjuriesRotationPayload | null
): AvailabilityContext {
  const teamDatesById = new Map<string, number[]>();
  const teamDatesByAbbr = new Map<string, number[]>();
  let latestLeagueDateMs: number | null = null;

  for (const tm of teams || []) {
    const datesMs: number[] = [];
    for (const g of tm.games || []) {
      const ms = parseDateDayMs(g.date);
      if (ms !== null) {
        datesMs.push(ms);
        if (latestLeagueDateMs === null || ms > latestLeagueDateMs) {
          latestLeagueDateMs = ms;
        }
      }
    }
    datesMs.sort((a, b) => b - a);
    if (tm.id) teamDatesById.set(tm.id, datesMs);
    if (tm.abbreviation) teamDatesByAbbr.set(tm.abbreviation.toUpperCase(), datesMs);
  }

  for (const p of players) {
    const ms = parseDateDayMs(p.games?.[0]?.date);
    if (ms !== null && (latestLeagueDateMs === null || ms > latestLeagueDateMs)) {
      latestLeagueDateMs = ms;
    }
  }

  // Only apply live injury report if the active dataset belongs to the current live season (~45 days window)
  const isCurrentLiveSeason =
    latestLeagueDateMs !== null &&
    Date.now() - latestLeagueDateMs < 45 * 86_400_000;

  const injuriesIndex =
    injuriesData && isCurrentLiveSeason
      ? buildInjuriesLookupIndex(injuriesData)
      : null;

  return {
    latestLeagueDateMs,
    teamDatesById,
    teamDatesByAbbr,
    injuriesIndex,
  };
}

function evaluatePlayerAvailability(
  player: PlayerSummary,
  ctx: AvailabilityContext,
  cfg: FormIndexConfig
): {
  isUnavailable: boolean;
  unavailableReason: string | null;
  missedTeamGames: number;
  daysSinceLastGame: number;
  lastGameDate: string;
  injuryStatusCode?: InjuryStatusCode;
  injuryTag?: string;
} {
  const lastGameDate = player.games?.[0]?.date || '';
  const playerLastMs = parseDateDayMs(lastGameDate);
  const teamDates =
    ctx.teamDatesById.get(player.teamId) ||
    ctx.teamDatesByAbbr.get(String(player.teamAbbr || '').toUpperCase()) ||
    [];

  let missedTeamGames = 0;
  if (playerLastMs !== null && teamDates.length > 0) {
    for (const tmMs of teamDates) {
      if (tmMs > playerLastMs) {
        missedTeamGames++;
      } else {
        break;
      }
    }
  }

  const refDateMs = teamDates[0] ?? ctx.latestLeagueDateMs;
  const daysSinceLastGame =
    playerLastMs !== null && refDateMs !== null
      ? Math.max(0, Math.round((refDateMs - playerLastMs) / 86_400_000))
      : 0;

  const injury = ctx.injuriesIndex
    ? findPlayerInjury(ctx.injuriesIndex, player.id, player.name)
    : null;
  const injVisual = injury ? getInjuryStatusVisualMeta(injury.statusCode) : null;

  const sidelinedByReport = Boolean(
    injury &&
      (injury.statusCode === 'out' ||
        injury.statusCode === 'ir' ||
        injury.statusCode === 'suspended' ||
        (injury.statusCode === 'doubtful' && missedTeamGames >= 1))
  );

  const sidelinedByInactivity =
    missedTeamGames >= cfg.maxMissedTeamGames ||
    daysSinceLastGame >= cfg.maxDaysInactive;
  const isUnavailable = sidelinedByReport || sidelinedByInactivity;

  let unavailableReason: string | null = null;
  if (isUnavailable) {
    if (sidelinedByReport && injVisual) {
      if (missedTeamGames > 0) {
        unavailableReason = `${injVisual.shortLabel} · ${missedTeamGames} PJ sin jugar`;
      } else if (injury?.detailEs) {
        unavailableReason = `${injVisual.shortLabel} · ${injury.detailEs}`;
      } else {
        unavailableReason = injVisual.fullLabel;
      }
    } else if (missedTeamGames >= cfg.maxMissedTeamGames) {
      unavailableReason = `Inactivo · ${missedTeamGames} PJ sin jugar`;
    } else if (daysSinceLastGame >= cfg.maxDaysInactive) {
      unavailableReason = `Inactivo · ${daysSinceLastGame} días sin jugar`;
    }
  }

  return {
    isUnavailable,
    unavailableReason,
    missedTeamGames,
    daysSinceLastGame,
    lastGameDate,
    injuryStatusCode: injury?.statusCode,
    injuryTag: injVisual?.shortLabel,
  };
}

function computeWeightedTsPct(games: PlayerGameLog[]): number {
  if (games.length === 0) return 0;
  let pts = 0;
  let fga = 0;
  let fta = 0;
  for (const g of games) {
    pts += Number(g.points) || 0;
    fga += Number(g.fga) || 0;
    fta += Number(g.fta) || 0;
  }
  const denom = 2 * (fga + 0.44 * fta);
  if (denom > 0) return round1((pts / denom) * 100);
  return round1(mean(games.map((g) => Number(g.tsPct) || 0)));
}

/** Smoothly maps a Z-score into a 0-100 scale centered at 50 */
function zToScore100(z: number, spread = 1.85): number {
  const scaled = 50 + 46 * Math.tanh(z / spread);
  return clamp(scaled, 4, 99);
}

function resolveTier(
  score: number,
  cfg: FormIndexConfig
): {
  tierId: PlayerFormTierId;
  tierLabel: string;
} {
  if (score >= cfg.hotMin) return { tierId: 'hot', tierLabel: cfg.hotLabel };
  if (score >= cfg.strongMin) return { tierId: 'strong', tierLabel: cfg.strongLabel };
  if (score >= cfg.risingMin) return { tierId: 'rising', tierLabel: cfg.risingLabel };
  if (score >= cfg.steadyMin) return { tierId: 'steady', tierLabel: cfg.steadyLabel };
  return { tierId: 'slump', tierLabel: cfg.slumpLabel };
}

export function computePlayerFormRow(
  player: PlayerSummary,
  xGames: number,
  benchmarks: LeagueBenchmarks,
  availCtx?: AvailabilityContext,
  formConfig?: FormIndexConfig
): PlayerFormIndexRow | null {
  if (!player.games || player.games.length === 0) return null;

  const cfg = formConfig ? normalizeFormIndexConfig(formConfig) : DEFAULT_FORM_INDEX_CONFIG;
  const clampedX = Math.max(1, Math.min(82, Math.round(xGames)));
  const slice = player.games.slice(0, Math.min(clampedX, player.games.length));
  if (slice.length === 0) return null;

  const availability = availCtx
    ? evaluatePlayerAvailability(player, availCtx, cfg)
    : {
        isUnavailable: false,
        unavailableReason: null,
        missedTeamGames: 0,
        daysSinceLastGame: 0,
        lastGameDate: player.games[0]?.date || '',
        injuryStatusCode: undefined,
        injuryTag: undefined,
      };

  const windowMin = mean(slice.map((g) => Number(g.minutes) || 0));
  const seasonMin = mean(player.games.map((g) => Number(g.minutes) || 0));

  const windowPts = round1(mean(slice.map((g) => Number(g.points) || 0)));
  const seasonPts = mean(player.games.map((g) => Number(g.points) || 0));
  const windowReb = round1(mean(slice.map((g) => Number(g.rebounds) || 0)));
  const windowAst = round1(mean(slice.map((g) => Number(g.assists) || 0)));
  const windowStocks = mean(slice.map((g) => Number(g.stocks) || 0));
  const windowFg3m = mean(slice.map((g) => Number(g.fg3m) || 0));

  const windowPra = mean(slice.map((g) => Number(g.pra) || 0));
  const seasonPra = mean(player.games.map((g) => Number(g.pra) || 0));

  const windowGmSc = round1(mean(slice.map((g) => Number(g.gameScore) || 0)));
  const seasonGmSc = round1(
    mean(player.games.map((g) => Number(g.gameScore) || 0))
  );

  const windowTsPct = computeWeightedTsPct(slice);
  const seasonTsPct = computeWeightedTsPct(player.games);

  // ── 1. Nivel NBA en los últimos X partidos (45%) ──
  const zGmSc = clamp(
    evaluateVsLeague(windowGmSc, benchmarks.player.gmSc).z,
    -3.2,
    4.2
  );
  const zPts = clamp(
    evaluateVsLeague(windowPts, benchmarks.player.pts).z,
    -3.0,
    4.0
  );
  const zReb = clamp(
    evaluateVsLeague(windowReb, benchmarks.player.reb).z,
    -2.8,
    3.6
  );
  const zAst = clamp(
    evaluateVsLeague(windowAst, benchmarks.player.ast).z,
    -2.8,
    3.6
  );
  const zStk = clamp(
    evaluateVsLeague(windowStocks, benchmarks.player.stocks).z,
    -2.5,
    3.5
  );
  const z3m = clamp(
    evaluateVsLeague(windowFg3m, benchmarks.player.fg3m).z,
    -2.5,
    3.5
  );
  const zTs = clamp(
    evaluateVsLeague(windowTsPct, benchmarks.player.tsPct).z,
    -2.8,
    3.2
  );

  const compositeZVsNba = round2(
    zGmSc * 0.34 +
      zPts * 0.2 +
      zAst * 0.13 +
      zReb * 0.11 +
      zTs * 0.1 +
      zStk * 0.07 +
      z3m * 0.05
  );
  const levelScore = round1(zToScore100(compositeZVsNba, 1.55));

  // ── 2. Salto respecto a su propia media de temporada (35%) ──
  const gmScSeries = player.games.map((g) => Number(g.gameScore) || 0);
  const gmScSd = Math.max(stdDev(gmScSeries), 3.6);
  const gmScDelta = round1(windowGmSc - seasonGmSc);
  const ptsDelta = round1(windowPts - seasonPts);
  const praDelta = windowPra - seasonPra;
  const tsDelta = windowTsPct - seasonTsPct;

  const sampleDampening = Math.sqrt(slice.length / Math.max(3, slice.length));
  const rawSelfZ =
    ((gmScDelta / gmScSd) * 0.56 +
      (ptsDelta / Math.max(3.5, benchmarks.player.pts.sd * 0.55)) * 0.22 +
      (praDelta / Math.max(5.0, benchmarks.player.pra.sd * 0.55)) * 0.12 +
      (tsDelta / 7.5) * 0.1) *
    Math.min(1, 0.72 + slice.length * 0.08) *
    sampleDampening;

  const surgeScore = round1(zToScore100(rawSelfZ, 1.35));

  // ── 3. Consistencia en el tramo de X partidos (20%) ──
  const sliceGmSc = slice.map((g) => Number(g.gameScore) || 0);
  const positiveThreshold = Math.max(seasonGmSc * 0.92, 10);
  const positiveGamesCount = sliceGmSc.filter(
    (v) => v >= positiveThreshold
  ).length;
  const hitRate = positiveGamesCount / slice.length;

  let stabilityTerm = 0.5;
  if (slice.length >= 2) {
    const sliceSd = stdDev(sliceGmSc);
    const meanAbs = Math.max(8, Math.abs(windowGmSc));
    const cv = sliceSd / meanAbs;
    stabilityTerm = clamp(1 - cv * 0.95, 0.1, 0.95);
  } else {
    stabilityTerm = clamp((windowGmSc - 5) / 22, 0.15, 0.9);
  }

  // Recent floor quality (avoid counting 1 huge game + 4 duds as high consistency)
  const minSliceGmSc = Math.min(...sliceGmSc);
  const floorScore = clamp((minSliceGmSc + 2) / Math.max(14, seasonGmSc), 0, 1);

  const consistencyScore = round1(
    clamp(
      (hitRate * 0.48 + stabilityTerm * 0.34 + floorScore * 0.18) * 100,
      8,
      98
    )
  );

  // ── Final Weighted Form Index (0 - 100) ──
  const formScore = round1(
    clamp(
      levelScore * (cfg.levelWeightPct / 100) +
        surgeScore * (cfg.surgeWeightPct / 100) +
        consistencyScore * (cfg.consistencyWeightPct / 100),
      5,
      99
    )
  );
  const { tierId, tierLabel } = resolveTier(formScore, cfg);
  const positiveCut = getFormDirectionThreshold(cfg);
  const nbaPct = evaluateVsLeague(windowGmSc, benchmarks.player.gmSc).pct;

  const sparkValues = [...slice]
    .reverse()
    .map((g) => round1(Number(g.gameScore) || 0));

  return {
    playerId: player.id,
    playerName: player.name,
    teamAbbr: player.teamAbbr,
    position: player.position || '',
    headshotUrl: player.headshotUrl,
    xGamesRequested: clampedX,
    sampleGames: slice.length,
    windowMinutes: round1(windowMin),
    seasonMinutes: round1(seasonMin),
    formScore,
    levelScore,
    surgeScore,
    consistencyScore,
    tierId,
    tierLabel,
    direction: formScore >= positiveCut ? 'positive' : 'negative',
    windowPts,
    windowReb,
    windowAst,
    windowTsPct,
    seasonTsPct,
    windowGmSc,
    seasonGmSc,
    gmScDelta,
    ptsDelta,
    compositeZVsNba,
    nbaPct,
    positiveGamesCount,
    sparkValues,
    statLineSummary: `${windowPts.toFixed(1)} PTS · ${windowReb.toFixed(
      1
    )} REB · ${windowAst.toFixed(1)} AST · ${windowTsPct.toFixed(0)}% TS`,
    ...availability,
  };
}

export function computePlayerFormIndex(
  players: PlayerSummary[],
  xGames: number,
  minMinutes: number,
  benchmarks: LeagueBenchmarks,
  options?: PlayerFormContextOptions
): {
  allRows: PlayerFormIndexRow[];
  positiveRows: PlayerFormIndexRow[];
  negativeRows: PlayerFormIndexRow[];
  topPlayer: PlayerFormIndexRow | null;
  excludedUnavailableCount: number;
} {
  const cfg = options?.formConfig
    ? normalizeFormIndexConfig(options.formConfig)
    : DEFAULT_FORM_INDEX_CONFIG;
  const clampedX = Math.max(1, Math.min(82, Math.round(xGames)));
  const minSample = clampedX === 1 ? 1 : Math.min(2, clampedX);
  const minWinMin = Math.max(cfg.minMinutesFloor, minMinutes - 4);
  const minSeasonMin = Math.max(Math.max(8, cfg.minMinutesFloor - 2), minMinutes - 6);
  const includeUnavailable = Boolean(options?.includeUnavailable);
  const positiveCut = getFormDirectionThreshold(cfg);

  const availCtx = buildAvailabilityContext(
    players,
    options?.teams,
    options?.injuriesData
  );

  const rows: PlayerFormIndexRow[] = [];
  let excludedUnavailableCount = 0;

  for (const p of players) {
    if (!p.games || p.games.length < minSample) continue;
    const slice = p.games.slice(0, Math.min(clampedX, p.games.length));
    const winMin = mean(slice.map((g) => Number(g.minutes) || 0));
    const seasonMin = mean(p.games.map((g) => Number(g.minutes) || 0));
    if (winMin < minWinMin || seasonMin < minSeasonMin) continue;

    const row = computePlayerFormRow(p, clampedX, benchmarks, availCtx, cfg);
    if (!row) continue;

    if (row.isUnavailable) {
      excludedUnavailableCount++;
      if (!includeUnavailable) continue;
    }

    rows.push(row);
  }

  const sortActiveFirst = (
    a: PlayerFormIndexRow,
    b: PlayerFormIndexRow,
    tiebreak: (x: PlayerFormIndexRow, y: PlayerFormIndexRow) => number
  ) => {
    if (a.isUnavailable !== b.isUnavailable) {
      return a.isUnavailable ? 1 : -1;
    }
    return tiebreak(a, b);
  };

  const positiveRows = [...rows]
    .filter((r) => r.formScore >= positiveCut)
    .sort((a, b) =>
      sortActiveFirst(
        a,
        b,
        (x, y) =>
          y.formScore - x.formScore ||
          y.compositeZVsNba - x.compositeZVsNba ||
          y.windowGmSc - x.windowGmSc
      )
    );

  const negativeRows = [...rows]
    .filter((r) => r.formScore < positiveCut)
    .sort((a, b) =>
      sortActiveFirst(
        a,
        b,
        (x, y) =>
          x.formScore - y.formScore ||
          x.surgeScore - y.surgeScore ||
          x.windowGmSc - y.windowGmSc
      )
    );

  const allSorted = [...rows].sort((a, b) =>
    sortActiveFirst(a, b, (x, y) => y.formScore - x.formScore || y.windowGmSc - x.windowGmSc)
  );

  return {
    allRows: allSorted,
    positiveRows,
    negativeRows,
    topPlayer: allSorted.find((r) => !r.isUnavailable) || allSorted[0] || null,
    excludedUnavailableCount,
  };
}

export function buildPlayerFormMap(
  players: PlayerSummary[],
  xGames: number,
  benchmarks: LeagueBenchmarks,
  options?: Pick<PlayerFormContextOptions, 'teams' | 'injuriesData' | 'formConfig'>
): Map<string, PlayerFormIndexRow> {
  const map = new Map<string, PlayerFormIndexRow>();
  const cfg = options?.formConfig
    ? normalizeFormIndexConfig(options.formConfig)
    : DEFAULT_FORM_INDEX_CONFIG;
  const clampedX = Math.max(1, Math.min(82, Math.round(xGames)));
  const availCtx = buildAvailabilityContext(
    players,
    options?.teams,
    options?.injuriesData
  );
  for (const p of players) {
    const row = computePlayerFormRow(p, clampedX, benchmarks, availCtx, cfg);
    if (row) map.set(p.id, row);
  }
  return map;
}
