import type {
  GameOfficialReportData,
  GameShotMapPayload,
  GameShotPoint,
} from '../types/nba';
import { SHOT_ZONE_META } from './shotZonesMapEngine';

export interface TimelinePoint {
  index: number;
  elapsedSec: number;
  totalGameSec: number;
  period: number;
  periodLabel: string;
  clock: string;
  awayScore: number;
  homeScore: number;
  marginHome: number; // positive = home leads, negative = away leads
  homeWinProb: number; // 0..100
  awayWinProb: number; // 0..100
  eventTeamAbbr?: string;
  eventPlayerId?: string;
  eventPlayerName?: string;
  eventText?: string;
  pointsScored?: number;
  isThree?: boolean;
  isClutch?: boolean;
  isLeadChange?: boolean;
  wpDeltaHome?: number;
}

export interface TimelineScoringRun {
  id: string;
  teamAbbr: string;
  opponentAbbr: string;
  isHomeTeam: boolean;
  teamPoints: number;
  opponentPoints: number;
  netSwing: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  startPeriodLabel: string;
  endPeriodLabel: string;
  startClock: string;
  endClock: string;
  scoreBefore: string;
  scoreAfter: string;
  fgm: number;
  fga: number;
  fg3m: number;
  topScorerName: string | null;
  topScorerId: string | null;
  topScorerPts: number;
  wpSwingPct: number;
  shots: GameShotPoint[];
}

export interface TimelineTurningPoint {
  index: number;
  elapsedSec: number;
  periodLabel: string;
  clock: string;
  teamAbbr: string;
  playerId: string;
  playerName: string;
  description: string;
  scoreLabel: string;
  wpSwingPct: number;
  homeWinProbAfter: number;
}

export interface GameTimelineAnalysis {
  awayAbbr: string;
  homeAbbr: string;
  totalPeriods: number;
  totalGameSec: number;
  hasShotData: boolean;
  points: TimelinePoint[];
  runs: TimelineScoringRun[];
  turningPoints: TimelineTurningPoint[];
  maxHomeLead: number;
  maxAwayLead: number;
  leadChanges: number;
  timesTied: number;
  emotionIndex: number; // 0..100
  emotionLabel: string;
  quarterBoundaries: Array<{
    period: number;
    label: string;
    startSec: number;
    endSec: number;
    awayQuarterPts: number;
    homeQuarterPts: number;
  }>;
}

const REG_PERIOD_SEC = 12 * 60;
const OT_PERIOD_SEC = 5 * 60;

export function formatPeriodShortLabel(period: number): string {
  if (period <= 4) return `${period}Q`;
  return period === 5 ? 'PR' : `PR${period - 4}`;
}

export function getPeriodDurationSec(period: number): number {
  return period <= 4 ? REG_PERIOD_SEC : OT_PERIOD_SEC;
}

export function getPeriodStartSec(period: number): number {
  if (period <= 1) return 0;
  if (period <= 4) return (period - 1) * REG_PERIOD_SEC;
  return 4 * REG_PERIOD_SEC + (period - 5) * OT_PERIOD_SEC;
}

/**
 * Parse NBA/ESPN game clock strings ("11:42", "PT08M15.00S", "45.2", "0:03.4")
 * into remaining seconds in the period.
 */
export function parseClockToRemainingSec(clockRaw: string, period: number): number {
  const maxSec = getPeriodDurationSec(period);
  const str = String(clockRaw || '').trim();
  if (!str) return 0;

  const isoMatch = /^PT(?:(\d+)M)?(\d+(?:\.\d+)?)S$/i.exec(str);
  if (isoMatch) {
    const mins = Number(isoMatch[1] || 0);
    const secs = Number(isoMatch[2] || 0);
    return Math.max(0, Math.min(maxSec, mins * 60 + secs));
  }

  const colonMatch = /^(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/.exec(str);
  if (colonMatch) {
    const mins = Number(colonMatch[1] || 0);
    const secs = Number(colonMatch[2] || 0);
    return Math.max(0, Math.min(maxSec, mins * 60 + secs));
  }

  const secOnly = Number(str);
  if (Number.isFinite(secOnly)) {
    return Math.max(0, Math.min(maxSec, secOnly));
  }

  return 0;
}

export function shotToElapsedSec(shot: Pick<GameShotPoint, 'period' | 'clock'>): number {
  const p = Math.max(1, Number(shot.period) || 1);
  const dur = getPeriodDurationSec(p);
  const rem = parseClockToRemainingSec(shot.clock, p);
  return Math.round(getPeriodStartSec(p) + (dur - rem));
}

export function formatDurationCompact(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

/**
 * Standard normal CDF approximation (Abramowitz & Stegun 7.1.26) for
 * Stern's NBA Brownian-motion win probability model.
 */
function normalCdf(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t) *
      Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

/**
 * Compute Home Team Win Probability (0..100) using NBA score differential and
 * remaining time (Stern diffusion model with subtle decaying home-court prior).
 */
export function computeHomeWinProbability(
  marginHome: number,
  elapsedSec: number,
  totalGameSec: number
): number {
  const remainingSec = Math.max(0, totalGameSec - elapsedSec);
  if (remainingSec <= 0) {
    if (marginHome > 0) return 100;
    if (marginHome < 0) return 0;
    return 50;
  }

  const fractionRemaining = Math.max(0.002, remainingSec / (4 * REG_PERIOD_SEC));
  // Classic NBA standard deviation across 48 minutes ≈ 13.5 pts, home-court prior ≈ +2.2 pts
  const sigma = 13.5 * Math.sqrt(fractionRemaining);
  const homePrior = 2.2 * fractionRemaining;
  const z = (marginHome + homePrior) / Math.max(0.35, sigma);
  const prob = normalCdf(z) * 100;
  return Math.round(Math.max(0.5, Math.min(99.5, prob)) * 10) / 10;
}

export function buildGameTimelineAnalysis(
  report: GameOfficialReportData,
  shotMap: GameShotMapPayload | null
): GameTimelineAnalysis {
  const awayAbbr = report.away.abbr.toUpperCase();
  const homeAbbr = report.home.abbr.toUpperCase();
  const periods =
    Array.isArray(report.periods) && report.periods.length > 0
      ? [...report.periods].sort((a, b) => a.period - b.period)
      : [
          {
            period: 1,
            label: '1Q',
            isOvertime: false,
            awayScore: Math.round(report.away.score * 0.25),
            homeScore: Math.round(report.home.score * 0.25),
          },
          {
            period: 2,
            label: '2Q',
            isOvertime: false,
            awayScore: Math.round(report.away.score * 0.25),
            homeScore: Math.round(report.home.score * 0.25),
          },
          {
            period: 3,
            label: '3Q',
            isOvertime: false,
            awayScore: Math.round(report.away.score * 0.25),
            homeScore: Math.round(report.home.score * 0.25),
          },
          {
            period: 4,
            label: '4Q',
            isOvertime: false,
            awayScore:
              report.away.score - Math.round(report.away.score * 0.25) * 3,
            homeScore:
              report.home.score - Math.round(report.home.score * 0.25) * 3,
          },
        ];

  const totalPeriods = Math.max(4, periods[periods.length - 1]?.period || 4);
  const totalGameSec =
    4 * REG_PERIOD_SEC + Math.max(0, totalPeriods - 4) * OT_PERIOD_SEC;

  const quarterBoundaries = periods.map((p) => ({
    period: p.period,
    label: p.label || formatPeriodShortLabel(p.period),
    startSec: getPeriodStartSec(p.period),
    endSec: getPeriodStartSec(p.period) + getPeriodDurationSec(p.period),
    awayQuarterPts: p.awayScore,
    homeQuarterPts: p.homeScore,
  }));

  const rawShots = Array.isArray(shotMap?.shots) ? shotMap.shots : [];
  const hasShotData = rawShots.length > 0;

  // Sort shots chronologically
  const sortedShots = [...rawShots]
    .map((s, originalIdx) => ({
      shot: s,
      elapsedSec: shotToElapsedSec(s),
      originalIdx,
    }))
    .sort((a, b) => a.elapsedSec - b.elapsedSec || a.originalIdx - b.originalIdx);

  const points: TimelinePoint[] = [];

  const pushPoint = (
    p: Omit<
      TimelinePoint,
      'index' | 'totalGameSec' | 'marginHome' | 'homeWinProb' | 'awayWinProb' | 'isLeadChange' | 'wpDeltaHome'
    >
  ) => {
    const marginHome = p.homeScore - p.awayScore;
    const homeWinProb = computeHomeWinProbability(
      marginHome,
      p.elapsedSec,
      totalGameSec
    );
    const awayWinProb = Math.round((100 - homeWinProb) * 10) / 10;
    const prev = points.length > 0 ? points[points.length - 1] : null;
    const wpDeltaHome = prev
      ? Math.round((homeWinProb - prev.homeWinProb) * 10) / 10
      : 0;

    // Detect lead change relative to last non-tied leader
    let isLeadChange = false;
    if (marginHome !== 0 && points.length > 0) {
      for (let i = points.length - 1; i >= 0; i--) {
        if (points[i].marginHome !== 0) {
          if (Math.sign(points[i].marginHome) !== Math.sign(marginHome)) {
            isLeadChange = true;
          }
          break;
        }
      }
    }

    points.push({
      ...p,
      index: points.length,
      totalGameSec,
      marginHome,
      homeWinProb,
      awayWinProb,
      isLeadChange,
      wpDeltaHome,
    });
  };

  // Opening tipoff point
  pushPoint({
    elapsedSec: 0,
    period: 1,
    periodLabel: '1Q',
    clock: '12:00',
    awayScore: 0,
    homeScore: 0,
    eventText: 'Salto inicial',
  });

  let cumulativeAway = 0;
  let cumulativeHome = 0;

  for (const qb of quarterBoundaries) {
    const targetAwayEnd = cumulativeAway + qb.awayQuarterPts;
    const targetHomeEnd = cumulativeHome + qb.homeQuarterPts;

    const quarterMadeShots = sortedShots.filter(
      (item) => item.shot.period === qb.period && item.shot.made
    );

    // Count FG points in this quarter to smoothly distribute non-FG points (free throws)
    const fgAwayPts = quarterMadeShots
      .filter((x) => x.shot.teamAbbr.toUpperCase() === awayAbbr)
      .reduce((acc, x) => acc + (x.shot.ptsValue === 3 ? 3 : 2), 0);
    const fgHomePts = quarterMadeShots
      .filter((x) => x.shot.teamAbbr.toUpperCase() === homeAbbr)
      .reduce((acc, x) => acc + (x.shot.ptsValue === 3 ? 3 : 2), 0);

    const extraAwayPts = Math.max(0, qb.awayQuarterPts - fgAwayPts);
    const extraHomePts = Math.max(0, qb.homeQuarterPts - fgHomePts);

    let runAwayFg = 0;
    let runHomeFg = 0;
    let appliedExtraAway = 0;
    let appliedExtraHome = 0;

    if (quarterMadeShots.length > 0) {
      quarterMadeShots.forEach((item, idx) => {
        const s = item.shot;
        const isHome = s.teamAbbr.toUpperCase() === homeAbbr;
        const pts = s.ptsValue === 3 ? 3 : 2;
        const progress = (idx + 1) / quarterMadeShots.length;

        if (isHome) {
          runHomeFg += pts;
        } else {
          runAwayFg += pts;
        }

        const expectedExtraAway = Math.round(extraAwayPts * progress);
        const expectedExtraHome = Math.round(extraHomePts * progress);
        appliedExtraAway = Math.max(appliedExtraAway, expectedExtraAway);
        appliedExtraHome = Math.max(appliedExtraHome, expectedExtraHome);

        const curAway = Math.min(
          targetAwayEnd,
          cumulativeAway + runAwayFg + appliedExtraAway
        );
        const curHome = Math.min(
          targetHomeEnd,
          cumulativeHome + runHomeFg + appliedExtraHome
        );

        const zoneShort = SHOT_ZONE_META[s.zoneId]?.shortLabelEs || 'Tiro';
        pushPoint({
          elapsedSec: item.elapsedSec,
          period: qb.period,
          periodLabel: qb.label,
          clock: s.clock || '0:00',
          awayScore: curAway,
          homeScore: curHome,
          eventTeamAbbr: s.teamAbbr.toUpperCase(),
          eventPlayerId: s.playerId,
          eventPlayerName: s.playerName,
          eventText: `${s.playerName} (${pts === 3 ? 'Triple' : 'Canasta'} · ${zoneShort})`,
          pointsScored: pts,
          isThree: pts === 3,
          isClutch: Boolean(s.isClutch),
        });
      });
    }

    // Exact end-of-quarter checkpoint matching official NBA boxscore linescores
    cumulativeAway = targetAwayEnd;
    cumulativeHome = targetHomeEnd;
    pushPoint({
      elapsedSec: qb.endSec,
      period: qb.period,
      periodLabel: qb.label,
      clock: '0:00',
      awayScore: cumulativeAway,
      homeScore: cumulativeHome,
      eventText:
        qb.period === totalPeriods
          ? `Final (${awayAbbr} ${cumulativeAway} - ${cumulativeHome} ${homeAbbr})`
          : `Fin del ${qb.label} (${awayAbbr} ${cumulativeAway} - ${cumulativeHome} ${homeAbbr})`,
    });
  }

  // Ensure final point matches official final score exactly
  if (points.length > 0) {
    const last = points[points.length - 1];
    if (last.awayScore !== report.away.score || last.homeScore !== report.home.score) {
      pushPoint({
        elapsedSec: totalGameSec,
        period: totalPeriods,
        periodLabel: formatPeriodShortLabel(totalPeriods),
        clock: '0:00',
        awayScore: report.away.score,
        homeScore: report.home.score,
        eventText: `Final oficial (${awayAbbr} ${report.away.score} - ${report.home.score} ${homeAbbr})`,
      });
    }
  }

  // Compute max leads, lead changes, and ties
  let maxHomeLead = report.largestLeadHome ?? 0;
  let maxAwayLead = report.largestLeadAway ?? 0;
  let computedLeadChanges = 0;
  let computedTies = 0;
  for (let i = 1; i < points.length; i++) {
    const pt = points[i];
    if (pt.marginHome > maxHomeLead) maxHomeLead = pt.marginHome;
    if (-pt.marginHome > maxAwayLead) maxAwayLead = -pt.marginHome;
    if (pt.isLeadChange) computedLeadChanges++;
    if (pt.marginHome === 0 && points[i - 1].marginHome !== 0) computedTies++;
  }
  const leadChanges = report.leadChanges ?? computedLeadChanges;
  const timesTied = report.timesTied ?? computedTies;

  // Detect decisive non-overlapping scoring runs (sliding window over timeline points)
  const candidateRuns: Array<{
    startIdx: number;
    endIdx: number;
    teamAbbr: string;
    isHome: boolean;
    teamPts: number;
    oppPts: number;
    netSwing: number;
    wpSwing: number;
  }> = [];

  for (let i = 0; i < points.length - 1; i++) {
    const pStart = points[i];
    for (let j = i + 2; j < points.length; j++) {
      const pEnd = points[j];
      const dt = pEnd.elapsedSec - pStart.elapsedSec;
      if (dt < 45) continue;
      if (dt > 420) break; // Max 7 minutes per run window

      const awayDelta = pEnd.awayScore - pStart.awayScore;
      const homeDelta = pEnd.homeScore - pStart.homeScore;
      const diff = homeDelta - awayDelta;
      const absDiff = Math.abs(diff);

      if (absDiff >= 8 && Math.max(awayDelta, homeDelta) >= 9) {
        const isHome = diff > 0;
        const teamPts = isHome ? homeDelta : awayDelta;
        const oppPts = isHome ? awayDelta : homeDelta;
        const wpSwing = Math.abs(pEnd.homeWinProb - pStart.homeWinProb);
        candidateRuns.push({
          startIdx: i,
          endIdx: j,
          teamAbbr: isHome ? homeAbbr : awayAbbr,
          isHome,
          teamPts,
          oppPts,
          netSwing: absDiff,
          wpSwing,
        });
      }
    }
  }

  // Greedy selection of top non-overlapping runs prioritizing net swing + WP impact
  candidateRuns.sort(
    (a, b) =>
      b.netSwing * 1.4 + b.wpSwing * 0.25 - (a.netSwing * 1.4 + a.wpSwing * 0.25)
  );

  const selectedRuns: TimelineScoringRun[] = [];
  const usedRanges: Array<[number, number]> = [];

  for (const cand of candidateRuns) {
    const pStart = points[cand.startIdx];
    const pEnd = points[cand.endIdx];
    const overlaps = usedRanges.some(
      ([s, e]) => !(pEnd.elapsedSec <= s || pStart.elapsedSec >= e)
    );
    if (overlaps) continue;
    usedRanges.push([pStart.elapsedSec, pEnd.elapsedSec]);

    const windowShots = sortedShots
      .filter(
        (item) =>
          item.elapsedSec >= pStart.elapsedSec && item.elapsedSec <= pEnd.elapsedSec
      )
      .map((item) => item.shot);

    const teamWindowShots = windowShots.filter(
      (s) => s.teamAbbr.toUpperCase() === cand.teamAbbr
    );
    const fgm = teamWindowShots.filter((s) => s.made).length;
    const fga = teamWindowShots.length;
    const fg3m = teamWindowShots.filter((s) => s.made && s.ptsValue === 3).length;

    const scorerMap = new Map<string, { id: string; name: string; pts: number }>();
    for (const s of teamWindowShots) {
      if (!s.made) continue;
      const key = s.playerId || s.playerName;
      const cur = scorerMap.get(key) || {
        id: s.playerId,
        name: s.playerName,
        pts: 0,
      };
      cur.pts += s.ptsValue === 3 ? 3 : 2;
      scorerMap.set(key, cur);
    }
    let topScorer: { id: string; name: string; pts: number } | null = null;
    for (const val of scorerMap.values()) {
      if (!topScorer || val.pts > topScorer.pts) topScorer = val;
    }

    selectedRuns.push({
      id: `run_${selectedRuns.length + 1}_${pStart.elapsedSec}_${pEnd.elapsedSec}`,
      teamAbbr: cand.teamAbbr,
      opponentAbbr: cand.isHome ? awayAbbr : homeAbbr,
      isHomeTeam: cand.isHome,
      teamPoints: cand.teamPts,
      opponentPoints: cand.oppPts,
      netSwing: cand.netSwing,
      startSec: pStart.elapsedSec,
      endSec: pEnd.elapsedSec,
      durationSec: Math.max(1, pEnd.elapsedSec - pStart.elapsedSec),
      startPeriodLabel: pStart.periodLabel,
      endPeriodLabel: pEnd.periodLabel,
      startClock: pStart.clock,
      endClock: pEnd.clock,
      scoreBefore: `${awayAbbr} ${pStart.awayScore}-${pStart.homeScore} ${homeAbbr}`,
      scoreAfter: `${awayAbbr} ${pEnd.awayScore}-${pEnd.homeScore} ${homeAbbr}`,
      fgm,
      fga,
      fg3m,
      topScorerName: topScorer?.name ?? null,
      topScorerId: topScorer?.id ?? null,
      topScorerPts: topScorer?.pts ?? 0,
      wpSwingPct: Math.round(cand.wpSwing * 10) / 10,
      shots: windowShots,
    });

    if (selectedRuns.length >= 6) break;
  }

  selectedRuns.sort((a, b) => a.startSec - b.startSec);

  // Top Turning Points by single-play Win Probability swing
  const turningPoints: TimelineTurningPoint[] = points
    .filter((pt) => pt.eventPlayerName && Math.abs(pt.wpDeltaHome || 0) >= 3.5)
    .sort((a, b) => Math.abs(b.wpDeltaHome || 0) - Math.abs(a.wpDeltaHome || 0))
    .slice(0, 5)
    .map((pt) => ({
      index: pt.index,
      elapsedSec: pt.elapsedSec,
      periodLabel: pt.periodLabel,
      clock: pt.clock,
      teamAbbr: pt.eventTeamAbbr || '',
      playerId: pt.eventPlayerId || '',
      playerName: pt.eventPlayerName || '',
      description: pt.eventText || '',
      scoreLabel: `${awayAbbr} ${pt.awayScore}-${pt.homeScore} ${homeAbbr}`,
      wpSwingPct: Math.round(Math.abs(pt.wpDeltaHome || 0) * 10) / 10,
      homeWinProbAfter: pt.homeWinProb,
    }));

  // Deterministic Game Emotion Index (0..100)
  const finalMargin = Math.abs(report.home.score - report.away.score);
  const closenessScore = Math.max(0, 36 - finalMargin * 1.8);
  const leadChangeScore = Math.min(24, leadChanges * 1.8 + timesTied * 1.1);
  const overtimeBonus = totalPeriods > 4 ? Math.min(18, (totalPeriods - 4) * 14) : 0;
  let totalWpVolatility = 0;
  for (let i = 1; i < points.length; i++) {
    totalWpVolatility += Math.abs(points[i].wpDeltaHome || 0);
  }
  const volatilityScore = Math.min(22, totalWpVolatility / 22);
  const emotionIndex = Math.round(
    Math.max(12, Math.min(100, closenessScore + leadChangeScore + overtimeBonus + volatilityScore))
  );
  const emotionLabel =
    emotionIndex >= 82
      ? 'Clásico instantáneo'
      : emotionIndex >= 65
      ? 'Alta tensión'
      : emotionIndex >= 45
      ? 'Partido competido'
      : 'Dominio claro';

  return {
    awayAbbr,
    homeAbbr,
    totalPeriods,
    totalGameSec,
    hasShotData,
    points,
    runs: selectedRuns,
    turningPoints,
    maxHomeLead,
    maxAwayLead,
    leadChanges,
    timesTied,
    emotionIndex,
    emotionLabel,
    quarterBoundaries,
  };
}
