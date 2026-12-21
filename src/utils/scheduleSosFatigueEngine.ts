import type { TeamGameLog, TeamSummary } from '../types/nba';
import {
  STATIC_SCHEDULE_2027,
  addDaysIso,
  formatDayShortEs,
  getEasternTodayIso,
  type StaticScheduledGame,
} from './staticSchedule';
import { NBA_TEAMS_MAP } from './teamLogos';

export type SosHorizonKey = 'rest' | '30d' | '14d';
export type FatigueWindowDays = 7 | 14 | 30;
export type SosQuadrantId =
  | 'sustained_grind'
  | 'wall_ahead'
  | 'relief_ahead'
  | 'favorable_run';
export type FatigueTierId = 'critical' | 'high' | 'moderate' | 'favorable';
export type GameDifficultyTier = 'hard' | 'medium' | 'easy';

export interface TeamSosWindowMetrics {
  gamesCount: number;
  hybridSos: number;
  rank: number | null;
  oppWinPct: number;
  oppNetRtg: number;
  homeGames: number;
  awayGames: number;
  awaySharePct: number;
  vsOver500Count: number;
  vsTop10Count: number;
}

export interface TeamScheduledDayGame {
  gameId: string;
  dateIso: string;
  dateShortEs: string;
  opponentAbbr: string;
  opponentName: string;
  opponentWinPct: number;
  opponentNetRtg: number;
  isHome: boolean;
  isPlayed: boolean;
  result: 'W' | 'L' | null;
  gameDifficulty: number;
  difficultyTier: GameDifficultyTier;
  restDaysBefore: number | null;
  isB2B: boolean;
  isRoadB2B: boolean;
  is3In4: boolean;
  is4In6: boolean;
  roadTripIndex: number | null;
  roadTripLength: number | null;
}

export interface FatigueCalendarDayCell {
  dateIso: string;
  dateShortEs: string;
  game: TeamScheduledDayGame | null;
}

export interface RoadTripSummary {
  length: number;
  startDateIso: string;
  endDateIso: string;
  opponents: string[];
  isActiveNow: boolean;
  currentStep: number | null;
}

export interface TeamFatigueWindowMetrics {
  windowDays: FatigueWindowDays;
  gamesCount: number;
  homeGames: number;
  awayGames: number;
  b2bCount: number;
  roadB2bCount: number;
  threeInFourCount: number;
  fourInSixCount: number;
  longestRoadTrip: number;
  activeOrUpcomingRoadTrip: RoadTripSummary | null;
  fatigueScore: number;
  fatigueRank: number | null;
  fatigueTier: FatigueTierId;
  fatigueTierLabel: string;
  alerts: string[];
  days: FatigueCalendarDayCell[];
}

export interface TeamScheduleSosProfile {
  teamId: string;
  abbr: string;
  name: string;
  shortName: string;
  conference: 'Este' | 'Oeste';
  wins: number;
  losses: number;
  winPct: number;
  netRtg: number;
  record: string;
  pastSos: TeamSosWindowMetrics;
  futureSos14d: TeamSosWindowMetrics;
  futureSos30d: TeamSosWindowMetrics;
  futureSosRest: TeamSosWindowMetrics;
  deltaSosRest: number;
  deltaSos30d: number;
  deltaSos14d: number;
  quadrantByHorizon: Record<SosHorizonKey, SosQuadrantId>;
  fatigueByWindow: Record<FatigueWindowDays, TeamFatigueWindowMetrics>;
  nextGames: TeamScheduledDayGame[];
  timelineGames: TeamScheduledDayGame[];
}

export interface ScheduleSosFatigueReport {
  seasonLabel: string;
  referenceDateIso: string;
  hasFutureSchedule: boolean;
  leagueAverages: {
    pastSos: number;
    futureSosRest: number;
    futureSos30d: number;
    futureSos14d: number;
    oppWinPctRest: number;
    oppNetRtgRest: number;
  };
  calendarDatesByWindow: Record<
    FatigueWindowDays,
    Array<{ dateIso: string; dateShortEs: string }>
  >;
  teams: TeamScheduleSosProfile[];
  teamsByAbbr: Record<string, TeamScheduleSosProfile>;
}

export interface MatchupTeamScheduleRestSide {
  abbr: string;
  restDays: number | null;
  restLabel: string;
  gamesLast7d: number;
  isB2B: boolean;
  isRoadB2B: boolean;
  is3In4: boolean;
  is4In6: boolean;
  roadTripIndex: number | null;
  roadTripLength: number | null;
  sos14d: number;
  sos14dRank: number | null;
  sos14dGames: number;
  fatigueScore14d: number;
  fatigueTier14d: FatigueTierId;
  fatigueTierLabel14d: string;
  alerts: string[];
}

export interface MatchupScheduleRestContext {
  dateIso: string;
  away: MatchupTeamScheduleRestSide;
  home: MatchupTeamScheduleRestSide;
  restAdvantageAbbr: string | null;
  restAdvantageSide: 'away' | 'home' | 'even';
  restAdvantageDays: number;
  restAdvantageLabel: string;
  summaryLine: string;
}

interface InternalTimelineEntry {
  gameId: string;
  dateIso: string;
  opponentAbbr: string;
  isHome: boolean;
  isPlayed: boolean;
  result: 'W' | 'L' | null;
}

const HYBRID_WEIGHTS = {
  winPct: 0.45,
  netRtg: 0.40,
  venue: 0.15,
} as const;

export const SOS_QUADRANT_META: Record<
  SosQuadrantId,
  {
    label: string;
    shortLabel: string;
    description: string;
    tone: 'negative' | 'warning' | 'positive' | 'sky';
  }
> = {
  sustained_grind: {
    label: 'Cuesta continua',
    shortLabel: 'Cuesta continua',
    description: 'Calendario ya jugado duro y lo que queda sigue por encima de la media NBA.',
    tone: 'negative',
  },
  wall_ahead: {
    label: 'Llega el muro',
    shortLabel: 'Llega el muro',
    description: 'Tramo previo más amable, pero el calendario entrante se endurece con claridad.',
    tone: 'warning',
  },
  relief_ahead: {
    label: 'Alivio inminente',
    shortLabel: 'Alivio inminente',
    description: 'Ya superó un tramo exigente y ahora afronta un calendario más favorable.',
    tone: 'positive',
  },
  favorable_run: {
    label: 'Travesía favorable',
    shortLabel: 'Travesía favorable',
    description: 'Tanto lo disputado como lo pendiente se sitúan por debajo de la exigencia media.',
    tone: 'sky',
  },
};

export const FATIGUE_TIER_LABELS: Record<FatigueTierId, string> = {
  critical: 'Crítica',
  high: 'Alta',
  moderate: 'Moderada',
  favorable: 'Favorable',
};

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function round1(n: number): number {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function round3(n: number): number {
  return Math.round((Number(n) || 0) * 1000) / 1000;
}

function diffCalendarDays(earlierIso: string, laterIso: string): number {
  const [y1, m1, d1] = earlierIso.split('-').map(Number);
  const [y2, m2, d2] = laterIso.split('-').map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return 99;
  const t1 = Date.UTC(y1, m1 - 1, d1, 12, 0, 0);
  const t2 = Date.UTC(y2, m2 - 1, d2, 12, 0, 0);
  return Math.round((t2 - t1) / 86_400_000);
}

const EAST_CONFERENCE_ABBRS = new Set([
  'ATL', 'BKN', 'BOS', 'CHA', 'CHI', 'CLE', 'DET', 'IND',
  'MIA', 'MIL', 'NYK', 'ORL', 'PHI', 'TOR', 'WAS',
]);

function normalizeConference(raw: string | undefined, abbr: string): 'Este' | 'Oeste' {
  const clean = String(raw || '').trim().toLowerCase();
  if (clean === 'este' || clean === 'east') return 'Este';
  if (clean === 'oeste' || clean === 'west') return 'Oeste';
  return EAST_CONFERENCE_ABBRS.has(abbr.toUpperCase()) ? 'Este' : 'Oeste';
}

function resolveTeamNetRtg(team: TeamSummary | undefined): number {
  if (!team) return 0;
  if (typeof team.netRtg === 'number' && Number.isFinite(team.netRtg)) {
    return team.netRtg;
  }
  if (
    typeof team.advanced?.netRtg === 'number' &&
    Number.isFinite(team.advanced.netRtg)
  ) {
    return team.advanced.netRtg;
  }
  if (typeof team.differential === 'number' && Number.isFinite(team.differential)) {
    return team.differential;
  }
  return 0;
}

function resolveTeamWinPct(team: TeamSummary | undefined): number {
  if (!team) return 0.5;
  if (typeof team.winPct === 'number' && Number.isFinite(team.winPct)) {
    return clamp(team.winPct, 0, 1);
  }
  const gp = (team.wins || 0) + (team.losses || 0);
  return gp > 0 ? clamp((team.wins || 0) / gp, 0, 1) : 0.5;
}

function isSeason2027(seasonLabel: string): boolean {
  const clean = String(seasonLabel || '').trim();
  if (!clean) return true;
  return clean.includes('2026-27') || clean.includes('2026–27') || clean === '2027';
}

/**
 * Computes hybrid single-game difficulty on a 0–100 scale:
 * - 45% Opponent Win% (0.150..0.850 -> 0..100, .500 = 50)
 * - 40% Opponent NetRtg (-14..+14 -> 0..100, 0.0 = 50)
 * - 15% Home/Away venue factor (Away = 100 -> +7.5 vs neutral, Home = 0 -> -7.5 vs neutral)
 */
export function computeHybridGameDifficulty(
  opponentWinPct: number,
  opponentNetRtg: number,
  isHome: boolean
): { score: number; tier: GameDifficultyTier } {
  const winScore = clamp(((opponentWinPct - 0.15) / 0.70) * 100, 0, 100);
  const netScore = clamp(((opponentNetRtg + 14) / 28) * 100, 0, 100);
  const venueScore = isHome ? 0 : 100;
  const raw =
    winScore * HYBRID_WEIGHTS.winPct +
    netScore * HYBRID_WEIGHTS.netRtg +
    venueScore * HYBRID_WEIGHTS.venue;
  const score = round1(clamp(raw, 0, 100));
  const tier: GameDifficultyTier =
    score >= 62 ? 'hard' : score <= 38 ? 'easy' : 'medium';
  return { score, tier };
}

function computeRestLabel(restDays: number | null): string {
  if (restDays === null) return 'Inicio';
  if (restDays <= 0) return 'B2B (0d)';
  if (restDays === 1) return '1d descanso';
  if (restDays === 2) return '2d descanso';
  return `${restDays}d descanso`;
}

function classifyFatigueTier(score: number): FatigueTierId {
  if (score >= 70) return 'critical';
  if (score >= 50) return 'high';
  if (score >= 30) return 'moderate';
  return 'favorable';
}

function summarizeSosWindow(
  games: TeamScheduledDayGame[],
  top10AbbrSet: Set<string>
): TeamSosWindowMetrics {
  if (games.length === 0) {
    return {
      gamesCount: 0,
      hybridSos: 0,
      rank: null,
      oppWinPct: 0,
      oppNetRtg: 0,
      homeGames: 0,
      awayGames: 0,
      awaySharePct: 0,
      vsOver500Count: 0,
      vsTop10Count: 0,
    };
  }

  let sosSum = 0;
  let wpSum = 0;
  let netSum = 0;
  let homeGames = 0;
  let awayGames = 0;
  let vsOver500Count = 0;
  let vsTop10Count = 0;

  for (const g of games) {
    sosSum += g.gameDifficulty;
    wpSum += g.opponentWinPct;
    netSum += g.opponentNetRtg;
    if (g.isHome) homeGames += 1;
    else awayGames += 1;
    if (g.opponentWinPct >= 0.5) vsOver500Count += 1;
    if (top10AbbrSet.has(g.opponentAbbr)) vsTop10Count += 1;
  }

  const n = games.length;
  return {
    gamesCount: n,
    hybridSos: round1(sosSum / n),
    rank: null,
    oppWinPct: round3(wpSum / n),
    oppNetRtg: round1(netSum / n),
    homeGames,
    awayGames,
    awaySharePct: round1((awayGames / n) * 100),
    vsOver500Count,
    vsTop10Count,
  };
}

function assignSosRanks(
  profiles: TeamScheduleSosProfile[],
  getter: (p: TeamScheduleSosProfile) => TeamSosWindowMetrics
): void {
  const eligible = profiles
    .filter((p) => getter(p).gamesCount > 0)
    .sort((a, b) => {
      const ma = getter(a);
      const mb = getter(b);
      return (
        mb.hybridSos - ma.hybridSos ||
        mb.oppWinPct - ma.oppWinPct ||
        mb.oppNetRtg - ma.oppNetRtg ||
        mb.awaySharePct - ma.awaySharePct ||
        a.abbr.localeCompare(b.abbr)
      );
    });

  eligible.forEach((p, idx) => {
    getter(p).rank = idx + 1;
  });
}

function assignFatigueRanks(
  profiles: TeamScheduleSosProfile[],
  windowDays: FatigueWindowDays
): void {
  const eligible = profiles
    .filter((p) => p.fatigueByWindow[windowDays].gamesCount > 0)
    .sort((a, b) => {
      const fa = a.fatigueByWindow[windowDays];
      const fb = b.fatigueByWindow[windowDays];
      return (
        fb.fatigueScore - fa.fatigueScore ||
        fb.b2bCount - fa.b2bCount ||
        fb.gamesCount - fa.gamesCount ||
        fb.awayGames - fa.awayGames ||
        a.abbr.localeCompare(b.abbr)
      );
    });

  eligible.forEach((p, idx) => {
    p.fatigueByWindow[windowDays].fatigueRank = idx + 1;
  });
}

function computeQuadrant(
  pastSos: number,
  futureSos: number,
  avgPast: number,
  avgFuture: number
): SosQuadrantId {
  const hardPast = pastSos >= avgPast;
  const hardFuture = futureSos >= avgFuture;
  if (hardPast && hardFuture) return 'sustained_grind';
  if (!hardPast && hardFuture) return 'wall_ahead';
  if (hardPast && !hardFuture) return 'relief_ahead';
  return 'favorable_run';
}

function computeTeamFatigueWindow(
  timeline: TeamScheduledDayGame[],
  referenceDateIso: string,
  windowDays: FatigueWindowDays
): TeamFatigueWindowMetrics {
  const endIso = addDaysIso(referenceDateIso, windowDays - 1);
  const gameByDate = new Map<string, TeamScheduledDayGame>();
  for (const g of timeline) {
    if (g.dateIso >= referenceDateIso && g.dateIso <= endIso) {
      if (!gameByDate.has(g.dateIso)) {
        gameByDate.set(g.dateIso, g);
      }
    }
  }

  const days: FatigueCalendarDayCell[] = [];
  const windowGames: TeamScheduledDayGame[] = [];
  for (let i = 0; i < windowDays; i++) {
    const dIso = addDaysIso(referenceDateIso, i);
    const game = gameByDate.get(dIso) ?? null;
    days.push({
      dateIso: dIso,
      dateShortEs: formatDayShortEs(dIso),
      game,
    });
    if (game) windowGames.push(game);
  }

  const gamesCount = windowGames.length;
  let homeGames = 0;
  let awayGames = 0;
  let b2bCount = 0;
  let roadB2bCount = 0;
  let threeInFourCount = 0;
  let fourInSixCount = 0;
  let longestRoadTrip = 0;

  for (const g of windowGames) {
    if (g.isHome) homeGames += 1;
    else awayGames += 1;
    if (g.isB2B) b2bCount += 1;
    if (g.isRoadB2B) roadB2bCount += 1;
    if (g.is3In4) threeInFourCount += 1;
    if (g.is4In6) fourInSixCount += 1;
    if (g.roadTripLength && g.roadTripLength > longestRoadTrip) {
      longestRoadTrip = g.roadTripLength;
    }
  }

  // Detect active or upcoming road trip (>= 3 consecutive away games) overlapping the window
  let activeOrUpcomingRoadTrip: RoadTripSummary | null = null;
  let runStartIdx = -1;
  for (let i = 0; i <= timeline.length; i++) {
    const g = timeline[i];
    const isAway = Boolean(g && !g.isHome);
    if (isAway && runStartIdx === -1) {
      runStartIdx = i;
    } else if (!isAway && runStartIdx !== -1) {
      const run = timeline.slice(runStartIdx, i);
      if (run.length >= 3) {
        const overlapsWindow = run.some(
          (rg) => rg.dateIso >= referenceDateIso && rg.dateIso <= endIso
        );
        if (overlapsWindow) {
          const isActiveNow =
            run[0].dateIso <= referenceDateIso &&
            run[run.length - 1].dateIso >= referenceDateIso;
          const nextIdx = run.findIndex((rg) => rg.dateIso >= referenceDateIso);
          const candidate: RoadTripSummary = {
            length: run.length,
            startDateIso: run[0].dateIso,
            endDateIso: run[run.length - 1].dateIso,
            opponents: run.map((rg) => rg.opponentAbbr),
            isActiveNow,
            currentStep: nextIdx >= 0 ? nextIdx + 1 : null,
          };
          if (
            !activeOrUpcomingRoadTrip ||
            (candidate.isActiveNow && !activeOrUpcomingRoadTrip.isActiveNow) ||
            candidate.length > activeOrUpcomingRoadTrip.length
          ) {
            activeOrUpcomingRoadTrip = candidate;
          }
          if (run.length > longestRoadTrip) {
            longestRoadTrip = run.length;
          }
        }
      }
      runStartIdx = -1;
    }
  }

  let fatigueScore = 0;
  if (gamesCount > 0) {
    const gamesPer7d = gamesCount * (7 / windowDays);
    const densityPts = clamp(((gamesPer7d - 2.0) / 2.5) * 42, 0, 42);
    const scaleTo14 = 14 / windowDays;
    const b2bPts = clamp((b2bCount + 0.35 * roadB2bCount) * scaleTo14 * 9.5, 0, 26);
    const compressionPts = clamp(
      (threeInFourCount * 4.5 + fourInSixCount * 6.5) * scaleTo14,
      0,
      18
    );
    const awayShare = awayGames / gamesCount;
    const roadPts = clamp(
      awayShare * 10 + (longestRoadTrip >= 3 ? Math.min(4, longestRoadTrip - 1) : 0),
      0,
      14
    );
    fatigueScore = round1(clamp(densityPts + b2bPts + compressionPts + roadPts, 0, 100));
  }

  const fatigueTier = classifyFatigueTier(fatigueScore);
  const alerts: string[] = [];
  if (b2bCount > 0) {
    alerts.push(b2bCount === 1 ? '1 B2B' : `${b2bCount} B2B`);
  }
  if (threeInFourCount > 0) {
    alerts.push(threeInFourCount === 1 ? '3-en-4' : `${threeInFourCount}× 3-en-4`);
  }
  if (fourInSixCount > 0) {
    alerts.push(fourInSixCount === 1 ? '4-en-6' : `${fourInSixCount}× 4-en-6`);
  }
  if (activeOrUpcomingRoadTrip) {
    alerts.push(`Gira ×${activeOrUpcomingRoadTrip.length}`);
  }

  return {
    windowDays,
    gamesCount,
    homeGames,
    awayGames,
    b2bCount,
    roadB2bCount,
    threeInFourCount,
    fourInSixCount,
    longestRoadTrip,
    activeOrUpcomingRoadTrip,
    fatigueScore,
    fatigueRank: null,
    fatigueTier,
    fatigueTierLabel: FATIGUE_TIER_LABELS[fatigueTier],
    alerts,
    days,
  };
}

/**
 * Builds the complete deterministic Schedule Strength (Hybrid SOS) & Fatigue Matrix
 * report for all 30 NBA franchises.
 */
export function buildScheduleSosFatigueReport(
  teams: TeamSummary[],
  options?: {
    seasonLabel?: string;
    referenceDateIso?: string;
    scheduleGames?: StaticScheduledGame[];
  }
): ScheduleSosFatigueReport {
  const seasonLabel = options?.seasonLabel || '2026-27';
  const referenceDateIso = options?.referenceDateIso || getEasternTodayIso();
  const useFutureSchedule = options?.scheduleGames
    ? true
    : isSeason2027(seasonLabel);
  const schedulePool: StaticScheduledGame[] = useFutureSchedule
    ? options?.scheduleGames ?? STATIC_SCHEDULE_2027
    : [];

  const teamByAbbr = new Map<string, TeamSummary>();
  for (const t of teams) {
    teamByAbbr.set(t.abbreviation.toUpperCase(), t);
  }

  // Identify Top 10 teams by NetRtg (tiebreak Win%) for "vs Top 10" context
  const top10AbbrSet = new Set(
    [...teams]
      .sort(
        (a, b) =>
          resolveTeamNetRtg(b) - resolveTeamNetRtg(a) ||
          resolveTeamWinPct(b) - resolveTeamWinPct(a)
      )
      .slice(0, 10)
      .map((t) => t.abbreviation.toUpperCase())
  );

  // Build upcoming schedule index per team
  const futureScheduleByTeam = new Map<string, StaticScheduledGame[]>();
  for (const sg of schedulePool) {
    if (sg.isCupPending) continue;
    const away = String(sg.awayAbbr || '').trim().toUpperCase();
    const home = String(sg.homeAbbr || '').trim().toUpperCase();
    if (!NBA_TEAMS_MAP[away] || !NBA_TEAMS_MAP[home]) continue;
    if (!sg.dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(sg.dateIso)) continue;
    // Ignore preseason / non-regular-season placeholder IDs if standard NBA IDs are present
    if (/^001\d+$/.test(sg.gameId)) continue;

    if (!futureScheduleByTeam.has(away)) futureScheduleByTeam.set(away, []);
    if (!futureScheduleByTeam.has(home)) futureScheduleByTeam.set(home, []);
    futureScheduleByTeam.get(away)!.push(sg);
    futureScheduleByTeam.get(home)!.push(sg);
  }

  const end14dIso = addDaysIso(referenceDateIso, 13);
  const end30dIso = addDaysIso(referenceDateIso, 29);

  let anyFutureGames = false;

  const profiles: TeamScheduleSosProfile[] = teams.map((team) => {
    const abbr = team.abbreviation.toUpperCase();
    const seenGameIds = new Set<string>();
    const seenDateOpp = new Set<string>();
    const rawEntries: InternalTimelineEntry[] = [];

    // 1. Add played games from team.games
    const sortedPlayed: TeamGameLog[] = [...(team.games || [])]
      .filter((g) => g && g.date && g.opponentAbbr)
      .sort((a, b) => a.date.localeCompare(b.date));

    for (const g of sortedPlayed) {
      const dateIso = String(g.date).slice(0, 10);
      const oppAbbr = String(g.opponentAbbr).toUpperCase();
      const gid = String(g.eventId || `${dateIso}-${abbr}-${oppAbbr}`);
      const pairKey = `${dateIso}|${oppAbbr}`;
      if (seenGameIds.has(gid) || seenDateOpp.has(pairKey)) continue;
      seenGameIds.add(gid);
      seenDateOpp.add(pairKey);
      rawEntries.push({
        gameId: gid,
        dateIso,
        opponentAbbr: oppAbbr,
        isHome: Boolean(g.isHome),
        isPlayed: true,
        result: g.result === 'W' || g.result === 'L' ? g.result : null,
      });
    }

    // 2. Merge remaining scheduled games from referenceDateIso onward
    const teamSched = futureScheduleByTeam.get(abbr) || [];
    for (const sg of teamSched) {
      if (sg.dateIso < referenceDateIso) continue;
      const isHome = sg.homeAbbr.toUpperCase() === abbr;
      const oppAbbr = isHome ? sg.awayAbbr.toUpperCase() : sg.homeAbbr.toUpperCase();
      const gid = String(sg.gameId || `${sg.dateIso}-${sg.awayAbbr}-${sg.homeAbbr}`);
      const pairKey = `${sg.dateIso}|${oppAbbr}`;
      if (seenGameIds.has(gid) || seenDateOpp.has(pairKey)) continue;
      seenGameIds.add(gid);
      seenDateOpp.add(pairKey);
      anyFutureGames = true;
      rawEntries.push({
        gameId: gid,
        dateIso: sg.dateIso,
        opponentAbbr: oppAbbr,
        isHome,
        isPlayed: false,
        result: null,
      });
    }

    // Sort full timeline chronologically
    rawEntries.sort(
      (a, b) => a.dateIso.localeCompare(b.dateIso) || a.gameId.localeCompare(b.gameId)
    );

    // Precompute consecutive away streaks (road trips >= 3)
    const roadTripMeta = new Array<{ index: number; length: number } | null>(
      rawEntries.length
    ).fill(null);
    let tripStart = -1;
    for (let i = 0; i <= rawEntries.length; i++) {
      const away = i < rawEntries.length && !rawEntries[i].isHome;
      if (away && tripStart === -1) {
        tripStart = i;
      } else if (!away && tripStart !== -1) {
        const len = i - tripStart;
        if (len >= 3) {
          for (let j = tripStart; j < i; j++) {
            roadTripMeta[j] = { index: j - tripStart + 1, length: len };
          }
        }
        tripStart = -1;
      }
    }

    // Enrich timeline with difficulty, rest days, B2B, 3-in-4, 4-in-6, road trips
    const timelineGames: TeamScheduledDayGame[] = rawEntries.map((entry, idx) => {
      const oppTeam = teamByAbbr.get(entry.opponentAbbr);
      const oppWinPct = resolveTeamWinPct(oppTeam);
      const oppNetRtg = resolveTeamNetRtg(oppTeam);
      const oppName =
        oppTeam?.name || NBA_TEAMS_MAP[entry.opponentAbbr]?.name || entry.opponentAbbr;
      const { score: gameDifficulty, tier: difficultyTier } =
        computeHybridGameDifficulty(oppWinPct, oppNetRtg, entry.isHome);

      let restDaysBefore: number | null = null;
      if (idx > 0) {
        const delta = diffCalendarDays(rawEntries[idx - 1].dateIso, entry.dateIso);
        restDaysBefore = Math.max(0, delta - 1);
      }

      const isB2B = restDaysBefore === 0;
      const isRoadB2B = isB2B && !entry.isHome;

      // Count games in [dateIso - 3d, dateIso] (4 calendar nights) and [dateIso - 5d, dateIso] (6 calendar nights)
      let gamesIn4 = 1;
      let gamesIn6 = 1;
      for (let k = idx - 1; k >= 0; k--) {
        const d = diffCalendarDays(rawEntries[k].dateIso, entry.dateIso);
        if (d <= 3) gamesIn4 += 1;
        if (d <= 5) gamesIn6 += 1;
        else break;
      }

      const rt = roadTripMeta[idx];
      return {
        gameId: entry.gameId,
        dateIso: entry.dateIso,
        dateShortEs: formatDayShortEs(entry.dateIso),
        opponentAbbr: entry.opponentAbbr,
        opponentName: oppName,
        opponentWinPct: round3(oppWinPct),
        opponentNetRtg: round1(oppNetRtg),
        isHome: entry.isHome,
        isPlayed: entry.isPlayed,
        result: entry.result,
        gameDifficulty,
        difficultyTier,
        restDaysBefore,
        isB2B,
        isRoadB2B,
        is3In4: gamesIn4 >= 3,
        is4In6: gamesIn6 >= 4,
        roadTripIndex: rt ? rt.index : null,
        roadTripLength: rt ? rt.length : null,
      };
    });

    const pastGames = timelineGames.filter((g) => g.isPlayed);
    const futureGamesRest = timelineGames.filter((g) => !g.isPlayed);
    const futureGames14d = futureGamesRest.filter(
      (g) => g.dateIso >= referenceDateIso && g.dateIso <= end14dIso
    );
    const futureGames30d = futureGamesRest.filter(
      (g) => g.dateIso >= referenceDateIso && g.dateIso <= end30dIso
    );

    const pastSos = summarizeSosWindow(pastGames, top10AbbrSet);
    const futureSos14d = summarizeSosWindow(futureGames14d, top10AbbrSet);
    const futureSos30d = summarizeSosWindow(futureGames30d, top10AbbrSet);
    const futureSosRest = summarizeSosWindow(futureGamesRest, top10AbbrSet);

    const deltaSosRest =
      pastSos.gamesCount > 0 && futureSosRest.gamesCount > 0
        ? round1(futureSosRest.hybridSos - pastSos.hybridSos)
        : 0;
    const deltaSos30d =
      pastSos.gamesCount > 0 && futureSos30d.gamesCount > 0
        ? round1(futureSos30d.hybridSos - pastSos.hybridSos)
        : 0;
    const deltaSos14d =
      pastSos.gamesCount > 0 && futureSos14d.gamesCount > 0
        ? round1(futureSos14d.hybridSos - pastSos.hybridSos)
        : 0;

    const fatigueByWindow: Record<FatigueWindowDays, TeamFatigueWindowMetrics> = {
      7: computeTeamFatigueWindow(timelineGames, referenceDateIso, 7),
      14: computeTeamFatigueWindow(timelineGames, referenceDateIso, 14),
      30: computeTeamFatigueWindow(timelineGames, referenceDateIso, 30),
    };

    return {
      teamId: team.id,
      abbr,
      name: team.name,
      shortName: team.shortName || team.name.split(' ').slice(-1)[0] || abbr,
      conference: normalizeConference(team.conference, abbr),
      wins: team.wins,
      losses: team.losses,
      winPct: round3(resolveTeamWinPct(team)),
      netRtg: round1(resolveTeamNetRtg(team)),
      record: `${team.wins}-${team.losses}`,
      pastSos,
      futureSos14d,
      futureSos30d,
      futureSosRest,
      deltaSosRest,
      deltaSos30d,
      deltaSos14d,
      quadrantByHorizon: {
        rest: 'favorable_run',
        '30d': 'favorable_run',
        '14d': 'favorable_run',
      },
      fatigueByWindow,
      nextGames: futureGamesRest.slice(0, 6),
      timelineGames,
    };
  });

  // Assign ranks across all 30 franchises
  assignSosRanks(profiles, (p) => p.pastSos);
  assignSosRanks(profiles, (p) => p.futureSosRest);
  assignSosRanks(profiles, (p) => p.futureSos30d);
  assignSosRanks(profiles, (p) => p.futureSos14d);
  assignFatigueRanks(profiles, 7);
  assignFatigueRanks(profiles, 14);
  assignFatigueRanks(profiles, 30);

  const avgOf = (vals: number[], fallback = 50): number => {
    if (vals.length === 0) return fallback;
    return round1(vals.reduce((acc, v) => acc + v, 0) / vals.length);
  };

  const avgPastSos = avgOf(
    profiles.filter((p) => p.pastSos.gamesCount > 0).map((p) => p.pastSos.hybridSos)
  );
  const avgFutureRest = avgOf(
    profiles
      .filter((p) => p.futureSosRest.gamesCount > 0)
      .map((p) => p.futureSosRest.hybridSos)
  );
  const avgFuture30d = avgOf(
    profiles
      .filter((p) => p.futureSos30d.gamesCount > 0)
      .map((p) => p.futureSos30d.hybridSos)
  );
  const avgFuture14d = avgOf(
    profiles
      .filter((p) => p.futureSos14d.gamesCount > 0)
      .map((p) => p.futureSos14d.hybridSos)
  );

  const restEligible = profiles.filter((p) => p.futureSosRest.gamesCount > 0);
  const oppWinPctRest =
    restEligible.length > 0
      ? round3(
          restEligible.reduce((s, p) => s + p.futureSosRest.oppWinPct, 0) /
            restEligible.length
        )
      : 0.5;
  const oppNetRtgRest =
    restEligible.length > 0
      ? round1(
          restEligible.reduce((s, p) => s + p.futureSosRest.oppNetRtg, 0) /
            restEligible.length
        )
      : 0;

  // Assign quadrants per horizon
  for (const p of profiles) {
    p.quadrantByHorizon = {
      rest: computeQuadrant(
        p.pastSos.hybridSos,
        p.futureSosRest.gamesCount > 0 ? p.futureSosRest.hybridSos : avgFutureRest,
        avgPastSos,
        avgFutureRest
      ),
      '30d': computeQuadrant(
        p.pastSos.hybridSos,
        p.futureSos30d.gamesCount > 0 ? p.futureSos30d.hybridSos : avgFuture30d,
        avgPastSos,
        avgFuture30d
      ),
      '14d': computeQuadrant(
        p.pastSos.hybridSos,
        p.futureSos14d.gamesCount > 0 ? p.futureSos14d.hybridSos : avgFuture14d,
        avgPastSos,
        avgFuture14d
      ),
    };
  }

  // Default order: hardest remaining schedule first (or past SOS if season completed)
  profiles.sort((a, b) => {
    if (anyFutureGames) {
      return (
        (a.futureSosRest.rank ?? 99) - (b.futureSosRest.rank ?? 99) ||
        a.abbr.localeCompare(b.abbr)
      );
    }
    return (a.pastSos.rank ?? 99) - (b.pastSos.rank ?? 99) || a.abbr.localeCompare(b.abbr);
  });

  const teamsByAbbr: Record<string, TeamScheduleSosProfile> = {};
  for (const p of profiles) {
    teamsByAbbr[p.abbr] = p;
  }

  const buildDateCols = (windowDays: FatigueWindowDays) =>
    Array.from({ length: windowDays }, (_, idx) => {
      const dateIso = addDaysIso(referenceDateIso, idx);
      return { dateIso, dateShortEs: formatDayShortEs(dateIso) };
    });

  return {
    seasonLabel,
    referenceDateIso,
    hasFutureSchedule: anyFutureGames,
    leagueAverages: {
      pastSos: avgPastSos,
      futureSosRest: avgFutureRest,
      futureSos30d: avgFuture30d,
      futureSos14d: avgFuture14d,
      oppWinPctRest,
      oppNetRtgRest,
    },
    calendarDatesByWindow: {
      7: buildDateCols(7),
      14: buildDateCols(14),
      30: buildDateCols(30),
    },
    teams: profiles,
    teamsByAbbr,
  };
}

function buildSideMatchupRestContext(
  abbr: string,
  gameDateIso: string,
  isHome: boolean,
  report: ScheduleSosFatigueReport
): MatchupTeamScheduleRestSide {
  const cleanAbbr = abbr.toUpperCase();
  const profile = report.teamsByAbbr[cleanAbbr];
  if (!profile) {
    return {
      abbr: cleanAbbr,
      restDays: null,
      restLabel: 'Sin datos',
      gamesLast7d: 0,
      isB2B: false,
      isRoadB2B: false,
      is3In4: false,
      is4In6: false,
      roadTripIndex: null,
      roadTripLength: null,
      sos14d: 50,
      sos14dRank: null,
      sos14dGames: 0,
      fatigueScore14d: 0,
      fatigueTier14d: 'favorable',
      fatigueTierLabel14d: FATIGUE_TIER_LABELS.favorable,
      alerts: [],
    };
  }

  const timeline = profile.timelineGames;
  const matched = timeline.find((g) => g.dateIso === gameDateIso);

  let restDays: number | null = matched?.restDaysBefore ?? null;
  let isB2B = matched?.isB2B ?? false;
  let isRoadB2B = matched?.isRoadB2B ?? false;
  let is3In4 = matched?.is3In4 ?? false;
  let is4In6 = matched?.is4In6 ?? false;
  const roadTripIndex = matched?.roadTripIndex ?? null;
  const roadTripLength = matched?.roadTripLength ?? null;

  // Fallback calculation if gameDateIso was added dynamically (e.g. Cup Final) and not in timeline
  if (!matched) {
    const priorGames = timeline.filter((g) => g.dateIso < gameDateIso);
    if (priorGames.length > 0) {
      const lastDate = priorGames[priorGames.length - 1].dateIso;
      restDays = Math.max(0, diffCalendarDays(lastDate, gameDateIso) - 1);
      isB2B = restDays === 0;
      isRoadB2B = isB2B && !isHome;
      const in4 =
        priorGames.filter((g) => diffCalendarDays(g.dateIso, gameDateIso) <= 3).length + 1;
      const in6 =
        priorGames.filter((g) => diffCalendarDays(g.dateIso, gameDateIso) <= 5).length + 1;
      is3In4 = in4 >= 3;
      is4In6 = in6 >= 4;
    }
  }

  const start7dIso = addDaysIso(gameDateIso, -6);
  const gamesLast7d =
    timeline.filter(
      (g) => g.dateIso >= start7dIso && g.dateIso <= gameDateIso && g.dateIso !== gameDateIso
    ).length + 1;

  const alerts: string[] = [];
  if (isRoadB2B) alerts.push('B2B fuera');
  else if (isB2B) alerts.push('B2B');
  if (is3In4) alerts.push('3-en-4');
  if (is4In6) alerts.push('4-en-6');
  if (roadTripIndex !== null && roadTripLength !== null) {
    alerts.push(`Gira #${roadTripIndex}/${roadTripLength}`);
  }

  const fat14 = profile.fatigueByWindow[14];
  return {
    abbr: cleanAbbr,
    restDays,
    restLabel: computeRestLabel(restDays),
    gamesLast7d,
    isB2B,
    isRoadB2B,
    is3In4,
    is4In6,
    roadTripIndex,
    roadTripLength,
    sos14d: profile.futureSos14d.hybridSos,
    sos14dRank: profile.futureSos14d.rank,
    sos14dGames: profile.futureSos14d.gamesCount,
    fatigueScore14d: fat14.fatigueScore,
    fatigueTier14d: fat14.fatigueTier,
    fatigueTierLabel14d: fat14.fatigueTierLabel,
    alerts,
  };
}

/**
 * Computes net rest advantage, physical fatigue alerts (B2B / 3-in-4 / 4-in-6 / road trip)
 * and 14-day SOS context for a specific upcoming matchup.
 */
export function buildMatchupScheduleRestContext(
  awayAbbr: string,
  homeAbbr: string,
  gameDateIso: string,
  report: ScheduleSosFatigueReport
): MatchupScheduleRestContext {
  const away = buildSideMatchupRestContext(awayAbbr, gameDateIso, false, report);
  const home = buildSideMatchupRestContext(homeAbbr, gameDateIso, true, report);

  const awayRest = away.restDays ?? 2;
  const homeRest = home.restDays ?? 2;
  const diff = homeRest - awayRest;

  let restAdvantageAbbr: string | null = null;
  let restAdvantageSide: 'away' | 'home' | 'even' = 'even';
  let restAdvantageDays = 0;
  let restAdvantageLabel = `Descanso igualado (${away.restLabel} vs ${home.restLabel})`;

  if (diff > 0) {
    restAdvantageAbbr = home.abbr;
    restAdvantageSide = 'home';
    restAdvantageDays = diff;
    restAdvantageLabel = `Ventaja ${home.abbr} (+${diff}d descanso)`;
  } else if (diff < 0) {
    restAdvantageAbbr = away.abbr;
    restAdvantageSide = 'away';
    restAdvantageDays = Math.abs(diff);
    restAdvantageLabel = `Ventaja ${away.abbr} (+${Math.abs(diff)}d descanso)`;
  }

  const summaryParts: string[] = [restAdvantageLabel];
  if (away.alerts.length > 0) {
    summaryParts.push(`${away.abbr}: ${away.alerts.join(' · ')}`);
  }
  if (home.alerts.length > 0) {
    summaryParts.push(`${home.abbr}: ${home.alerts.join(' · ')}`);
  }
  if (away.sos14dRank && home.sos14dRank) {
    summaryParts.push(
      `SOS 14d: ${away.abbr} #${away.sos14dRank} vs ${home.abbr} #${home.sos14dRank}`
    );
  }

  return {
    dateIso: gameDateIso,
    away,
    home,
    restAdvantageAbbr,
    restAdvantageSide,
    restAdvantageDays,
    restAdvantageLabel,
    summaryLine: summaryParts.join(' · '),
  };
}
