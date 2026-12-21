import type {
  InjuriesRotationPayload,
  InjuryPlayerReportItem,
  PlayerSummary,
  RotationBeneficiaryItem,
  ScoreboardGame,
  StreakEntry,
  TeamGameLog,
  TeamInjuryRotationImpact,
  TeamSummary,
} from '../types/nba';
import {
  STATIC_SCHEDULE_2027,
  getEasternTodayIso,
  type StaticScheduledGame,
} from './staticSchedule';
import {
  buildMatchupScheduleRestContext,
  buildScheduleSosFatigueReport,
  type MatchupScheduleRestContext,
} from './scheduleSosFatigueEngine';
import { NBA_TEAMS_MAP } from './teamLogos';

export interface TeamEfficiencyMetrics {
  gamesSample: number;
  offRtg: number;
  defRtg: number;
  netRtg: number;
  pace: number;
  efgPct: number;
  tovPct: number;
  orebPct: number;
  ftRate: number;
  ptsFor: number;
  ptsAgainst: number;
}

export interface MatchupTeamSidePreview {
  teamId: string;
  abbr: string;
  name: string;
  shortName: string;
  conference: string;
  wins: number;
  losses: number;
  winPct: number;
  playoffSeed: number;
  record: string;
  homeRoadLabel: string;
  homeRoadRecord: string;
  streakCode: string;
  lastGameDate: string | null;
  restDays: number | null;
  isBackToBack: boolean;
  restLabel: string;
  l10Wins: number;
  l10Losses: number;
  l10Record: string;
  l10Sequence: Array<'W' | 'L'>;
  seasonMetrics: TeamEfficiencyMetrics;
  l10Metrics: TeamEfficiencyMetrics;
  injuries: InjuryPlayerReportItem[];
  beneficiaries: RotationBeneficiaryItem[];
  outCount: number;
  doubtfulCount: number;
  questionableCount: number;
  vacatedMinutes: number;
  vacatedPoints: number;
  injuryImpactPts: number;
}

export interface ThermometerFactorItem {
  id: 'efficiency_form' | 'home_court' | 'rest_b2b' | 'injuries';
  label: string;
  homeDeltaPts: number;
  summary: string;
}

export interface FavoriteThermometer {
  favoriteAbbr: string;
  underdogAbbr: string;
  favoriteIsHome: boolean;
  homeWinProb: number;
  awayWinProb: number;
  projectedHomeScore: number;
  projectedAwayScore: number;
  projectedTotal: number;
  projectedMarginHome: number;
  expectedPace: number;
  closenessLabel: 'Muy igualado' | 'Ligera ventaja' | 'Favorito claro' | 'Favorito sólido';
  factors: ThermometerFactorItem[];
}

export interface FourFactorComparisonRow {
  key: 'efgPct' | 'tovPct' | 'orebPct' | 'ftRate' | 'offRtg' | 'defRtg' | 'netRtg' | 'pace';
  group: 'four_factors' | 'efficiency';
  label: string;
  shortLabel: string;
  higherIsBetter: boolean;
  unit: '%' | '' | 'pos';
  decimals: number;
  awayVal: number;
  homeVal: number;
  edgeTeam: 'away' | 'home' | 'even';
  deltaDisplay: string;
}

export interface TacticalKeyDriver {
  id: string;
  category: string;
  headline: string;
  detail: string;
  favoredAbbr: string | null;
}

export interface H2HMeetingSummary {
  eventId: string;
  date: string;
  awayAbbr: string;
  homeAbbr: string;
  awayScore: number;
  homeScore: number;
  winnerAbbr: string;
  margin: number;
  topPerformer: {
    playerId: string;
    name: string;
    teamAbbr: string;
    line: string;
  } | null;
}

export interface MatchupStreakAtStake {
  id: string;
  entityType: 'player' | 'team';
  entityId: string;
  entityName: string;
  teamAbbr: string;
  streakLength: number;
  label: string;
  avgValueDisplay: string;
}

export interface MatchupTacticalPreview {
  gameId: string;
  dateIso: string;
  dateTimeUtc: string;
  tipoffEs: string;
  venue: string | null;
  statusText: string;
  isLive: boolean;
  away: MatchupTeamSidePreview;
  home: MatchupTeamSidePreview;
  thermometer: FavoriteThermometer;
  fourFactorsSeason: FourFactorComparisonRow[];
  fourFactorsL10: FourFactorComparisonRow[];
  tacticalKeys: TacticalKeyDriver[];
  h2hMeetings: H2HMeetingSummary[];
  h2hSeriesSummary: {
    awayWins: number;
    homeWins: number;
    label: string;
  };
  streaksAtStake: MatchupStreakAtStake[];
  scheduleRestContext: MatchupScheduleRestContext;
  appealScore: number;
}

export interface NextDaySlatePreview {
  dateIso: string;
  weekdayShort: string;
  dayMonthShort: string;
  fullLabel: string;
  isTodayEt: boolean;
  games: MatchupTacticalPreview[];
}

const WEEKDAYS_SHORT_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const WEEKDAYS_LONG_ES = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
];
const MONTHS_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

function round1(n: number): number {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function diffDaysBetweenIso(olderIso: string, newerIso: string): number {
  const [y1, m1, d1] = olderIso.split('-').map(Number);
  const [y2, m2, d2] = newerIso.split('-').map(Number);
  const t1 = Date.UTC(y1, (m1 || 1) - 1, d1 || 1, 12, 0, 0);
  const t2 = Date.UTC(y2, (m2 || 1) - 1, d2 || 1, 12, 0, 0);
  return Math.round((t2 - t1) / 86400000);
}

function formatDateMetaEs(dateIso: string): {
  weekdayShort: string;
  dayMonthShort: string;
  fullLabel: string;
} {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0));
  const wdIdx = dt.getUTCDay();
  const monthIdx = (m || 1) - 1;
  const dayStr = String(d || 1).padStart(2, '0');
  const monthShort = MONTHS_SHORT_ES[monthIdx] || 'ene';
  return {
    weekdayShort: WEEKDAYS_SHORT_ES[wdIdx] || 'Día',
    dayMonthShort: `${dayStr} ${monthShort}`,
    fullLabel: `${WEEKDAYS_LONG_ES[wdIdx] || 'Día'} ${dayStr} ${monthShort} ${y || 2026}`,
  };
}

function formatTipoffMadrid(utcIso: string | undefined, fallback?: string): string {
  if (fallback && /\d{1,2}:\d{2}/.test(fallback)) {
    return fallback.includes('h') ? fallback : `${fallback} (ESP)`;
  }
  if (!utcIso) return 'Por confirmar';
  const ms = Date.parse(utcIso);
  if (Number.isNaN(ms)) return 'Por confirmar';
  try {
    const hhmm = new Intl.DateTimeFormat('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Europe/Madrid',
    }).format(new Date(ms));
    return `${hhmm}h (ESP)`;
  } catch {
    return 'Por confirmar';
  }
}

function getSeason2027Games(team: TeamSummary | undefined): TeamGameLog[] {
  if (!team || !Array.isArray(team.games)) return [];
  const filtered = team.games.filter(
    (g) => !g.seasonLabel || g.seasonLabel === '2026-27'
  );
  return [...filtered].sort((a, b) => b.date.localeCompare(a.date));
}

function computeEfficiencyFromGames(
  games: TeamGameLog[],
  fallbackTeam?: TeamSummary
): TeamEfficiencyMetrics {
  const n = games.length;
  if (n === 0) {
    const offRtg = fallbackTeam?.offRtg ?? 113.5;
    const defRtg = fallbackTeam?.defRtg ?? 113.5;
    return {
      gamesSample: 0,
      offRtg: round1(offRtg),
      defRtg: round1(defRtg),
      netRtg: round1(fallbackTeam?.netRtg ?? offRtg - defRtg),
      pace: round1(fallbackTeam?.pace ?? 99.5),
      efgPct: round1(fallbackTeam?.efgPct ?? 54.0),
      tovPct: round1(fallbackTeam?.tovPct ?? 13.5),
      orebPct: round1(fallbackTeam?.orebPct ?? 25.0),
      ftRate: round1((fallbackTeam?.ftRate ?? 0.24) * 100),
      ptsFor: round1(fallbackTeam?.avgPointsFor ?? 113.0),
      ptsAgainst: round1(fallbackTeam?.avgPointsAgainst ?? 113.0),
    };
  }

  let sumFgm = 0;
  let sumFga = 0;
  let sumFg3m = 0;
  let sumFta = 0;
  let sumTov = 0;
  let sumPtsFor = 0;
  let sumPtsAgainst = 0;
  let sumPoss = 0;
  let sumPace = 0;
  let sumOrebPct = 0;
  let orebCount = 0;
  let sumOff = 0;
  let sumDef = 0;
  let rtgCount = 0;

  for (const g of games) {
    sumFgm += Number(g.fgm) || 0;
    sumFga += Number(g.fga) || 0;
    sumFg3m += Number(g.fg3m) || 0;
    sumFta += Number(g.fta) || 0;
    sumTov += Number(g.tov) || 0;
    sumPtsFor += Number(g.pointsFor) || 0;
    sumPtsAgainst += Number(g.pointsAgainst) || 0;
    const p = Number(g.poss) || 0;
    if (p > 0) sumPoss += p;
    const pc = Number(g.pace) || 0;
    if (pc > 0) sumPace += pc;
    if (typeof g.orebPct === 'number' && Number.isFinite(g.orebPct) && g.orebPct > 0) {
      sumOrebPct += g.orebPct;
      orebCount++;
    }
    if (
      typeof g.offRtg === 'number' &&
      Number.isFinite(g.offRtg) &&
      g.offRtg > 0 &&
      typeof g.defRtg === 'number' &&
      Number.isFinite(g.defRtg) &&
      g.defRtg > 0
    ) {
      sumOff += g.offRtg;
      sumDef += g.defRtg;
      rtgCount++;
    }
  }

  const offRtg =
    sumPoss > 0
      ? round1((sumPtsFor / sumPoss) * 100)
      : rtgCount > 0
      ? round1(sumOff / rtgCount)
      : round1(fallbackTeam?.offRtg ?? 113.5);
  const defRtg =
    sumPoss > 0
      ? round1((sumPtsAgainst / sumPoss) * 100)
      : rtgCount > 0
      ? round1(sumDef / rtgCount)
      : round1(fallbackTeam?.defRtg ?? 113.5);
  const netRtg = round1(offRtg - defRtg);
  const pace =
    sumPace > 0 ? round1(sumPace / n) : round1(fallbackTeam?.pace ?? 99.5);
  const efgPct =
    sumFga > 0
      ? round1(((sumFgm + 0.5 * sumFg3m) / sumFga) * 100)
      : round1(fallbackTeam?.efgPct ?? 54.0);
  const tovDenom = sumFga + 0.44 * sumFta + sumTov;
  const tovPct =
    tovDenom > 0
      ? round1((sumTov / tovDenom) * 100)
      : round1(fallbackTeam?.tovPct ?? 13.5);
  const orebPct =
    orebCount > 0
      ? round1(sumOrebPct / orebCount)
      : round1(fallbackTeam?.orebPct ?? 25.0);
  // Express FTr as FTA per 100 FGA (e.g. 24.5%) so it aligns intuitively with eFG%, TOV%, OREB%
  const ftRate =
    sumFga > 0
      ? round1((sumFta / sumFga) * 100)
      : round1((fallbackTeam?.ftRate ?? 0.24) * 100);

  return {
    gamesSample: n,
    offRtg,
    defRtg,
    netRtg,
    pace,
    efgPct,
    tovPct,
    orebPct,
    ftRate,
    ptsFor: round1(sumPtsFor / n),
    ptsAgainst: round1(sumPtsAgainst / n),
  };
}

function parseWinLossSplitPct(record: string | undefined): number | null {
  if (!record) return null;
  const m = record.match(/^(\d+)-(\d+)$/);
  if (!m) return null;
  const w = Number(m[1]) || 0;
  const l = Number(m[2]) || 0;
  if (w + l < 4) return null;
  return w / (w + l);
}

function estimateInjuryImpactPoints(
  injuryReport: TeamInjuryRotationImpact | undefined
): {
  injuries: InjuryPlayerReportItem[];
  beneficiaries: RotationBeneficiaryItem[];
  outCount: number;
  doubtfulCount: number;
  questionableCount: number;
  vacatedMinutes: number;
  vacatedPoints: number;
  impactPts: number;
} {
  if (!injuryReport) {
    return {
      injuries: [],
      beneficiaries: [],
      outCount: 0,
      doubtfulCount: 0,
      questionableCount: 0,
      vacatedMinutes: 0,
      vacatedPoints: 0,
      impactPts: 0,
    };
  }

  // Sort injuries by severity & impactWeight descending, keep actionable statuses
  const sortedInjuries = [...(injuryReport.injuries || [])]
    .filter((item) => item.statusCode !== 'probable')
    .sort((a, b) => {
      const rank = (code: string) =>
        code === 'out' || code === 'ir' || code === 'suspended'
          ? 3
          : code === 'doubtful'
          ? 2
          : 1;
      return (
        rank(b.statusCode) - rank(a.statusCode) ||
        (b.pointsPg || 0) - (a.pointsPg || 0) ||
        (b.minutesPg || 0) - (a.minutesPg || 0)
      );
    });

  // Weight each absence by probability of sitting & production above replacement level
  let weightedPtsLoss = 0;
  for (const item of sortedInjuries) {
    const prob =
      item.statusCode === 'out' ||
      item.statusCode === 'ir' ||
      item.statusCode === 'suspended'
        ? 1.0
        : item.statusCode === 'doubtful'
        ? 0.72
        : 0.35;
    const min = Number(item.minutesPg) || 0;
    const pts = Number(item.pointsPg) || 0;
    const ast = Number(item.assistsPg) || 0;
    // Only significant rotation players (>= 14 min/g or >= 8 ppg) materially shift team spread
    if (min < 12 && pts < 7) continue;
    const starLift = pts >= 22 ? 1.35 : pts >= 15 ? 1.1 : 0.85;
    const rawValue = (pts * 0.14 + ast * 0.16 + Math.max(0, min - 14) * 0.05) * starLift;
    weightedPtsLoss += rawValue * prob;
  }

  const impactPts = round1(clamp(weightedPtsLoss, 0, 5.2));
  const beneficiaries = [...(injuryReport.beneficiaries || [])]
    .sort(
      (a, b) =>
        (b.projectedMinDelta || 0) +
        (b.projectedPtsDelta || 0) -
        ((a.projectedMinDelta || 0) + (a.projectedPtsDelta || 0))
    )
    .slice(0, 4);

  return {
    injuries: sortedInjuries.slice(0, 6),
    beneficiaries,
    outCount: injuryReport.outOrIrCount || 0,
    doubtfulCount: injuryReport.doubtfulCount || 0,
    questionableCount: injuryReport.questionableOrDtdCount || 0,
    vacatedMinutes: round1(injuryReport.vacatedMinutes || 0),
    vacatedPoints: round1(injuryReport.vacatedPoints || 0),
    impactPts,
  };
}

function buildComparisonRows(
  away: TeamEfficiencyMetrics,
  home: TeamEfficiencyMetrics
): FourFactorComparisonRow[] {
  const defs: Array<{
    key: FourFactorComparisonRow['key'];
    group: FourFactorComparisonRow['group'];
    label: string;
    shortLabel: string;
    higherIsBetter: boolean;
    unit: '%' | '' | 'pos';
    decimals: number;
    evenThreshold: number;
  }> = [
    {
      key: 'efgPct',
      group: 'four_factors',
      label: 'Tiro efectivo (eFG%)',
      shortLabel: 'eFG%',
      higherIsBetter: true,
      unit: '%',
      decimals: 1,
      evenThreshold: 0.4,
    },
    {
      key: 'tovPct',
      group: 'four_factors',
      label: 'Pérdidas (TOV%)',
      shortLabel: 'TOV%',
      higherIsBetter: false,
      unit: '%',
      decimals: 1,
      evenThreshold: 0.4,
    },
    {
      key: 'orebPct',
      group: 'four_factors',
      label: 'Rebote ofensivo (OREB%)',
      shortLabel: 'OREB%',
      higherIsBetter: true,
      unit: '%',
      decimals: 1,
      evenThreshold: 0.6,
    },
    {
      key: 'ftRate',
      group: 'four_factors',
      label: 'Tasa tiros libres (FTr)',
      shortLabel: 'FTr',
      higherIsBetter: true,
      unit: '%',
      decimals: 1,
      evenThreshold: 0.8,
    },
    {
      key: 'offRtg',
      group: 'efficiency',
      label: 'Rating Ofensivo (OffRtg)',
      shortLabel: 'OffRtg',
      higherIsBetter: true,
      unit: '',
      decimals: 1,
      evenThreshold: 0.8,
    },
    {
      key: 'defRtg',
      group: 'efficiency',
      label: 'Rating Defensivo (DefRtg)',
      shortLabel: 'DefRtg',
      higherIsBetter: false,
      unit: '',
      decimals: 1,
      evenThreshold: 0.8,
    },
    {
      key: 'netRtg',
      group: 'efficiency',
      label: 'Rating Neto (NetRtg)',
      shortLabel: 'NetRtg',
      higherIsBetter: true,
      unit: '',
      decimals: 1,
      evenThreshold: 0.8,
    },
    {
      key: 'pace',
      group: 'efficiency',
      label: 'Ritmo (Pace)',
      shortLabel: 'Pace',
      higherIsBetter: true,
      unit: 'pos',
      decimals: 1,
      evenThreshold: 0.8,
    },
  ];

  return defs.map((d) => {
    const awayVal = round1(away[d.key]);
    const homeVal = round1(home[d.key]);
    const diff = round1(homeVal - awayVal);
    const absDiff = Math.abs(diff);

    let edgeTeam: 'away' | 'home' | 'even' = 'even';
    if (d.key !== 'pace' && absDiff >= d.evenThreshold) {
      if (d.higherIsBetter) {
        edgeTeam = homeVal > awayVal ? 'home' : 'away';
      } else {
        edgeTeam = homeVal < awayVal ? 'home' : 'away';
      }
    }

    const suffix = d.unit === '%' ? '%' : d.unit === 'pos' ? ' pos' : '';
    const deltaDisplay =
      absDiff < 0.1
        ? 'Igualado'
        : `${absDiff.toFixed(d.decimals)}${suffix}`;

    return {
      key: d.key,
      group: d.group,
      label: d.label,
      shortLabel: d.shortLabel,
      higherIsBetter: d.higherIsBetter,
      unit: d.unit,
      decimals: d.decimals,
      awayVal,
      homeVal,
      edgeTeam,
      deltaDisplay,
    };
  });
}

function buildH2HMeetings(
  homeTeam: TeamSummary | undefined,
  awayAbbr: string,
  homeAbbr: string,
  players: PlayerSummary[]
): {
  meetings: H2HMeetingSummary[];
  seriesSummary: { awayWins: number; homeWins: number; label: string };
} {
  const homeGames = getSeason2027Games(homeTeam).filter(
    (g) => g.opponentAbbr === awayAbbr
  );

  if (homeGames.length === 0) {
    return {
      meetings: [],
      seriesSummary: {
        awayWins: 0,
        homeWins: 0,
        label: 'Primer cruce del curso 2026–27',
      },
    };
  }

  // Index player logs by eventId for quick top-performer lookup
  const playersByEvent = new Map<
    string,
    Array<{ playerId: string; name: string; teamAbbr: string; pts: number; reb: number; ast: number; gmSc: number }>
  >();
  const targetEventIds = new Set(homeGames.map((g) => g.eventId));
  for (const p of players) {
    if (p.teamAbbr !== homeAbbr && p.teamAbbr !== awayAbbr) continue;
    for (const g of p.games) {
      if (!targetEventIds.has(g.eventId)) continue;
      const list = playersByEvent.get(g.eventId) || [];
      list.push({
        playerId: p.id,
        name: p.name,
        teamAbbr: g.teamAbbr || p.teamAbbr,
        pts: g.points,
        reb: g.rebounds,
        ast: g.assists,
        gmSc: g.gameScore,
      });
      playersByEvent.set(g.eventId, list);
    }
  }

  let awayWins = 0;
  let homeWins = 0;

  const meetings: H2HMeetingSummary[] = homeGames.map((g) => {
    const meetingHomeAbbr = g.isHome ? homeAbbr : awayAbbr;
    const meetingAwayAbbr = g.isHome ? awayAbbr : homeAbbr;
    const meetingHomeScore = g.isHome ? g.pointsFor : g.pointsAgainst;
    const meetingAwayScore = g.isHome ? g.pointsAgainst : g.pointsFor;
    const winnerAbbr =
      g.result === 'W' ? homeAbbr : awayAbbr;

    if (winnerAbbr === homeAbbr) homeWins++;
    else awayWins++;

    const candidates = playersByEvent.get(g.eventId) || [];
    candidates.sort((a, b) => b.gmSc - a.gmSc || b.pts - a.pts);
    const best = candidates[0] || null;

    return {
      eventId: g.eventId,
      date: g.date,
      awayAbbr: meetingAwayAbbr,
      homeAbbr: meetingHomeAbbr,
      awayScore: meetingAwayScore,
      homeScore: meetingHomeScore,
      winnerAbbr,
      margin: Math.abs(meetingHomeScore - meetingAwayScore),
      topPerformer: best
        ? {
            playerId: best.playerId,
            name: best.name,
            teamAbbr: best.teamAbbr,
            line: `${best.pts}P · ${best.reb}R · ${best.ast}A`,
          }
        : null,
    };
  });

  const label =
    awayWins === homeWins
      ? `Serie empatada ${awayWins}–${homeWins}`
      : homeWins > awayWins
      ? `${homeAbbr} lidera ${homeWins}–${awayWins}`
      : `${awayAbbr} lidera ${awayWins}–${homeWins}`;

  return {
    meetings,
    seriesSummary: {
      awayWins,
      homeWins,
      label,
    },
  };
}

function buildStreaksAtStake(
  awayAbbr: string,
  homeAbbr: string,
  streaks: StreakEntry[]
): MatchupStreakAtStake[] {
  if (!Array.isArray(streaks) || streaks.length === 0) return [];
  const relevant = streaks.filter(
    (s) => s.teamAbbr === awayAbbr || s.teamAbbr === homeAbbr
  );

  // Deduplicate keeping strongest streak per entity + metric
  const seen = new Set<string>();
  const out: MatchupStreakAtStake[] = [];
  const sorted = [...relevant].sort(
    (a, b) =>
      (b.count || 0) - (a.count || 0) ||
      (b.windowAvgDuringStreak || 0) - (a.windowAvgDuringStreak || 0)
  );

  for (const s of sorted) {
    const key = `${s.entityType}:${s.entityId}:${s.thresholdLabel || s.metricLabel}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: s.id,
      entityType: s.entityType,
      entityId: s.entityId,
      entityName: s.entityName,
      teamAbbr: s.teamAbbr,
      streakLength: s.count,
      label: s.streakLabel || `${s.metricLabel} (${s.thresholdLabel})`,
      avgValueDisplay:
        typeof s.windowAvgDuringStreak === 'number' &&
        Number.isFinite(s.windowAvgDuringStreak)
          ? `${round1(s.windowAvgDuringStreak)} ${s.metricLabel || ''}`.trim()
          : '',
    });
    if (out.length >= 6) break;
  }
  return out;
}

function buildTacticalKeys(
  away: MatchupTeamSidePreview,
  home: MatchupTeamSidePreview,
  thermometer: FavoriteThermometer,
  leagueAvgPace: number
): TacticalKeyDriver[] {
  const keys: TacticalKeyDriver[] = [];

  // 1. Pace / Style Clash
  const paceDiff = Math.abs(home.seasonMetrics.pace - away.seasonMetrics.pace);
  if (thermometer.expectedPace >= leagueAvgPace + 2.2) {
    keys.push({
      id: 'pace_fast',
      category: 'Ritmo proyectado',
      headline: `Duelo a campo abierto (${thermometer.expectedPace.toFixed(1)} pos.)`,
      detail: `Ambos equipos empujan el ritmo por encima de la media NBA (${leagueAvgPace.toFixed(1)}); las transiciones y el volumen de posesiones elevan el techo anotador a ${thermometer.projectedTotal} pts.`,
      favoredAbbr:
        home.seasonMetrics.offRtg >= away.seasonMetrics.offRtg ? home.abbr : away.abbr,
    });
  } else if (thermometer.expectedPace <= leagueAvgPace - 2.2) {
    keys.push({
      id: 'pace_slow',
      category: 'Ritmo proyectado',
      headline: `Batalla a media pista (${thermometer.expectedPace.toFixed(1)} pos.)`,
      detail: `Cruce controlado con pocas posesiones previstas; cada ataque estático y el acierto en los últimos 5 minutos tendrán máximo peso.`,
      favoredAbbr:
        home.seasonMetrics.defRtg <= away.seasonMetrics.defRtg ? home.abbr : away.abbr,
    });
  } else if (paceDiff >= 3.5) {
    const faster = home.seasonMetrics.pace > away.seasonMetrics.pace ? home : away;
    const slower = faster.abbr === home.abbr ? away : home;
    keys.push({
      id: 'pace_clash',
      category: 'Choque de estilos',
      headline: `${faster.abbr} quiere correr (${faster.seasonMetrics.pace.toFixed(1)}) vs control de ${slower.abbr} (${slower.seasonMetrics.pace.toFixed(1)})`,
      detail: `Quien imponga su ritmo en el primer cuarto marcará el guion: ${faster.shortName} busca volumen en transición mientras ${slower.shortName} prefiere ataques pausados.`,
      favoredAbbr: null,
    });
  }

  // 2. Biggest Four Factor Gap (eFG%, TOV%, OREB%, FTr)
  const ffDeltas = [
    {
      id: 'efg',
      label: 'tiro efectivo (eFG%)',
      diff: home.seasonMetrics.efgPct - away.seasonMetrics.efgPct,
      higherIsBetter: true,
      homeVal: `${home.seasonMetrics.efgPct.toFixed(1)}%`,
      awayVal: `${away.seasonMetrics.efgPct.toFixed(1)}%`,
      unit: 'pts %',
    },
    {
      id: 'oreb',
      label: 'rebote ofensivo (OREB%)',
      diff: home.seasonMetrics.orebPct - away.seasonMetrics.orebPct,
      higherIsBetter: true,
      homeVal: `${home.seasonMetrics.orebPct.toFixed(1)}%`,
      awayVal: `${away.seasonMetrics.orebPct.toFixed(1)}%`,
      unit: 'pts %',
    },
    {
      id: 'tov',
      label: 'cuidado del balón (TOV%)',
      diff: away.seasonMetrics.tovPct - home.seasonMetrics.tovPct,
      higherIsBetter: true,
      homeVal: `${home.seasonMetrics.tovPct.toFixed(1)}%`,
      awayVal: `${away.seasonMetrics.tovPct.toFixed(1)}%`,
      unit: 'pts %',
    },
    {
      id: 'ftr',
      label: 'generación de tiros libres (FTr)',
      diff: home.seasonMetrics.ftRate - away.seasonMetrics.ftRate,
      higherIsBetter: true,
      homeVal: `${home.seasonMetrics.ftRate.toFixed(1)}%`,
      awayVal: `${away.seasonMetrics.ftRate.toFixed(1)}%`,
      unit: 'pts %',
    },
  ].sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));

  const topFF = ffDeltas[0];
  if (topFF && Math.abs(topFF.diff) >= 1.5) {
    const winner = topFF.diff > 0 ? home : away;
    const loser = winner.abbr === home.abbr ? away : home;
    keys.push({
      id: `ff_${topFF.id}`,
      category: 'Four Factors',
      headline: `Brecha decisiva en ${topFF.label} a favor de ${winner.abbr}`,
      detail: `${winner.shortName} registra ${winner.abbr === home.abbr ? topFF.homeVal : topFF.awayVal} frente a ${loser.abbr === home.abbr ? topFF.homeVal : topFF.awayVal} de ${loser.shortName} (+${Math.abs(topFF.diff).toFixed(1)} ${topFF.unit}).`,
      favoredAbbr: winner.abbr,
    });
  }

  // 3. Rest / Back-to-Back Edge
  if (away.isBackToBack && !home.isBackToBack) {
    keys.push({
      id: 'rest_home_edge',
      category: 'Descanso y fatiga',
      headline: `${away.abbr} llega en Back-to-Back sin descanso`,
      detail: `${away.shortName} jugó ayer (${away.lastGameDate}) y afronta el desgaste como visitante frente a ${home.shortName} (${home.restLabel.toLowerCase()}).`,
      favoredAbbr: home.abbr,
    });
  } else if (home.isBackToBack && !away.isBackToBack) {
    keys.push({
      id: 'rest_away_edge',
      category: 'Descanso y fatiga',
      headline: `${home.abbr} afronta un Back-to-Back en casa`,
      detail: `El desgaste físico local (${home.lastGameDate}) reduce el factor cancha frente a unos ${away.shortName} más frescos (${away.restLabel.toLowerCase()}).`,
      favoredAbbr: away.abbr,
    });
  }

  // 4. Key Injury Impact & Beneficiary
  const moreHurt =
    home.injuryImpactPts >= away.injuryImpactPts ? home : away;
  const healthier = moreHurt.abbr === home.abbr ? away : home;
  if (moreHurt.injuryImpactPts >= 1.4 && moreHurt.injuries.length > 0) {
    const topOut = moreHurt.injuries[0];
    const topBen = moreHurt.beneficiaries[0];
    keys.push({
      id: 'injury_shift',
      category: 'Enfermería y rotación',
      headline: `Baja sensible en ${moreHurt.abbr}: ${topOut.name} (${topOut.shortTag})`,
      detail: topBen
        ? `${moreHurt.shortName} pierde ${moreHurt.vacatedPoints.toFixed(1)} PTS/PJ en rotación; ${topBen.name} apunta a absorber +${topBen.projectedMinDelta.toFixed(1)} MIN y +${topBen.projectedPtsDelta.toFixed(1)} PTS.`
        : `${moreHurt.shortName} acumula ${moreHurt.vacatedPoints.toFixed(1)} PTS y ${moreHurt.vacatedMinutes.toFixed(0)} MIN vacantes por lesión.`,
      favoredAbbr: healthier.abbr,
    });
  }

  // 5. Recent L10 Form Contrast (if we still have < 4 keys)
  const l10Gap = home.l10Metrics.netRtg - away.l10Metrics.netRtg;
  if (keys.length < 4 && Math.abs(l10Gap) >= 3.2) {
    const hotter = l10Gap > 0 ? home : away;
    const colder = hotter.abbr === home.abbr ? away : home;
    keys.push({
      id: 'form_l10',
      category: 'Inercia L10',
      headline: `${hotter.abbr} llega en mejor momento (${hotter.l10Record} · Net ${hotter.l10Metrics.netRtg >= 0 ? '+' : ''}${hotter.l10Metrics.netRtg.toFixed(1)})`,
      detail: `En los últimos 10 partidos ${hotter.shortName} supera en ${Math.abs(l10Gap).toFixed(1)} puntos por 100 posesiones a ${colder.shortName} (${colder.l10Record}).`,
      favoredAbbr: hotter.abbr,
    });
  }

  // Ensure at least 3 meaningful keys
  if (keys.length < 3) {
    const netDiff = home.seasonMetrics.netRtg - away.seasonMetrics.netRtg;
    const better = netDiff >= 0 ? home : away;
    keys.push({
      id: 'net_baseline',
      category: 'Eficiencia global',
      headline: `${better.abbr} sostiene mejor diferencial neto del curso (${better.seasonMetrics.netRtg >= 0 ? '+' : ''}${better.seasonMetrics.netRtg.toFixed(1)})`,
      detail: `Ajustado al ritmo proyectado (${thermometer.expectedPace.toFixed(1)} pos.) y factor cancha, el modelo proyecta un ${thermometer.projectedAwayScore}–${thermometer.projectedHomeScore}.`,
      favoredAbbr: thermometer.favoriteAbbr,
    });
  }

  return keys.slice(0, 4);
}

function buildSidePreview(
  abbr: string,
  isHome: boolean,
  scheduledDateIso: string,
  teamMap: Map<string, TeamSummary>,
  injuryByTeam: Map<string, TeamInjuryRotationImpact>
): MatchupTeamSidePreview {
  const team = teamMap.get(abbr);
  const meta = NBA_TEAMS_MAP[abbr];
  const games27 = getSeason2027Games(team);
  const l10Games = games27.slice(0, 10);

  const wins =
    games27.length > 0
      ? games27.filter((g) => g.result === 'W').length
      : team?.wins ?? 0;
  const losses =
    games27.length > 0 ? games27.length - wins : team?.losses ?? 0;
  const winPct = wins + losses > 0 ? wins / (wins + losses) : 0.5;

  const l10Wins = l10Games.filter((g) => g.result === 'W').length;
  const l10Losses = l10Games.length - l10Wins;
  const l10Sequence = l10Games.map((g) => g.result);

  const lastGameDate = games27[0]?.date ? games27[0].date.slice(0, 10) : null;
  let restDays: number | null = null;
  if (lastGameDate) {
    const diff = diffDaysBetweenIso(lastGameDate, scheduledDateIso);
    restDays = Math.max(0, diff - 1);
  }
  const isBackToBack = restDays === 0;
  const restLabel =
    restDays === null
      ? 'Descanso normal'
      : restDays === 0
      ? 'Back-to-Back (0 días)'
      : restDays === 1
      ? '1 día de descanso'
      : `${restDays} días de descanso`;

  const homeGames = games27.filter((g) => g.isHome);
  const roadGames = games27.filter((g) => !g.isHome);
  const splitGames = isHome ? homeGames : roadGames;
  const splitW = splitGames.filter((g) => g.result === 'W').length;
  const splitL = splitGames.length - splitW;
  const homeRoadRecord =
    splitGames.length > 0
      ? `${splitW}-${splitL}`
      : isHome
      ? team?.homeRecord || '0-0'
      : team?.roadRecord || '0-0';

  let streakCode = team?.streakCode || '—';
  if (games27.length > 0) {
    const firstRes = games27[0].result;
    let count = 0;
    for (const g of games27) {
      if (g.result === firstRes) count++;
      else break;
    }
    streakCode = `${firstRes}${count}`;
  }

  const seasonMetrics = computeEfficiencyFromGames(games27, team);
  const l10Metrics = computeEfficiencyFromGames(l10Games, team);
  const inj = estimateInjuryImpactPoints(injuryByTeam.get(abbr));

  return {
    teamId: team?.id || meta?.id || abbr,
    abbr,
    name: team?.name || meta?.name || abbr,
    shortName:
      team?.shortName ||
      (abbr === 'POR'
        ? 'Trail Blazers'
        : (meta?.name || abbr).split(' ').slice(-1)[0] || abbr),
    conference: team?.conference || 'NBA',
    wins,
    losses,
    winPct,
    playoffSeed: team?.playoffSeed || 0,
    record: `${wins}-${losses}`,
    homeRoadLabel: isHome ? 'Casa' : 'Fuera',
    homeRoadRecord,
    streakCode,
    lastGameDate,
    restDays,
    isBackToBack,
    restLabel,
    l10Wins,
    l10Losses,
    l10Record: `${l10Wins}-${l10Losses}`,
    l10Sequence,
    seasonMetrics,
    l10Metrics,
    injuries: inj.injuries,
    beneficiaries: inj.beneficiaries,
    outCount: inj.outCount,
    doubtfulCount: inj.doubtfulCount,
    questionableCount: inj.questionableCount,
    vacatedMinutes: inj.vacatedMinutes,
    vacatedPoints: inj.vacatedPoints,
    injuryImpactPts: inj.impactPts,
  };
}

export function buildNextDaySlatePreview(params: {
  teams: TeamSummary[];
  players: PlayerSummary[];
  streaks?: StreakEntry[];
  scoreboard?: ScoreboardGame[];
  injuriesData?: InjuriesRotationPayload | null;
}): NextDaySlatePreview | null {
  const { teams, players, streaks = [], scoreboard = [], injuriesData = null } = params;
  if (!teams || teams.length === 0) return null;

  const teamMap = new Map<string, TeamSummary>();
  const completedEventIds = new Set<string>();
  const paceSamples: number[] = [];

  for (const t of teams) {
    teamMap.set(t.abbreviation.toUpperCase(), t);
    const games27 = getSeason2027Games(t);
    for (const g of games27) {
      if (g.eventId) completedEventIds.add(String(g.eventId));
    }
    if (typeof t.pace === 'number' && Number.isFinite(t.pace) && t.pace > 80) {
      paceSamples.push(t.pace);
    }
  }

  const scoreboardByGameId = new Map<string, ScoreboardGame>();
  const scoreboardByPairDate = new Map<string, ScoreboardGame>();
  for (const sg of scoreboard) {
    if (sg.isCompleted && sg.id) {
      completedEventIds.add(String(sg.id));
    }
    if (sg.id) scoreboardByGameId.set(String(sg.id), sg);
    const d = String(sg.date || '').slice(0, 10);
    if (d && sg.awayAbbr && sg.homeAbbr) {
      scoreboardByPairDate.set(`${d}|${sg.awayAbbr}|${sg.homeAbbr}`, sg);
    }
  }

  const todayEt = getEasternTodayIso();
  const nowMs = Date.now();

  // Merge STATIC_SCHEDULE_2027 with any dynamic upcoming games (e.g. NBA Cup knockout / Final 00626...) from live scoreboard
  const mergedCandidatesById = new Map<string, StaticScheduledGame>();
  for (const sg of STATIC_SCHEDULE_2027) {
    if (!/^00226\d{5}$/.test(sg.gameId)) continue;
    mergedCandidatesById.set(sg.gameId, sg);
  }
  for (const lg of scoreboard || []) {
    const gid = String(lg.id || '').trim();
    const d = String(lg.date || '').slice(0, 10);
    if (!/^(00226|00626)\d{5}$/.test(gid) || !d || lg.isCompleted) continue;
    if (!NBA_TEAMS_MAP[lg.awayAbbr] || !NBA_TEAMS_MAP[lg.homeAbbr]) continue;
    if (!mergedCandidatesById.has(gid)) {
      mergedCandidatesById.set(gid, {
        gameId: gid,
        dateIso: d,
        dateTimeUtc: '',
        awayAbbr: lg.awayAbbr,
        homeAbbr: lg.homeAbbr,
        ...(gid.startsWith('006') ? { gameLabel: 'Final Emirates NBA Cup' } : {}),
      });
    }
  }

  // Discover ONLY the single next NBA game day with upcoming/unplayed games
  const upcomingCandidates = [...mergedCandidatesById.values()].filter((sg) => {
    if (!/^(00226|00626)\d{5}$/.test(sg.gameId)) return false;
    if (sg.dateIso < todayEt) return false;
    if (completedEventIds.has(sg.gameId)) return false;
    const sbMatch =
      scoreboardByGameId.get(sg.gameId) ||
      scoreboardByPairDate.get(`${sg.dateIso}|${sg.awayAbbr}|${sg.homeAbbr}`);
    if (sbMatch?.isCompleted) return false;
    // Skip today's games that started > 3.5h ago even if scoreboard hasn't refreshed yet
    if (sg.dateIso === todayEt && sg.dateTimeUtc) {
      const tipMs = Date.parse(sg.dateTimeUtc);
      if (!Number.isNaN(tipMs) && nowMs - tipMs > 210 * 60 * 1e3) return false;
    }
    return Boolean(NBA_TEAMS_MAP[sg.awayAbbr] && NBA_TEAMS_MAP[sg.homeAbbr]);
  }).sort((a, b) =>
    (a.dateIso + 'T' + (a.dateTimeUtc || '')).localeCompare(
      b.dateIso + 'T' + (b.dateTimeUtc || '')
    )
  );

  if (upcomingCandidates.length === 0) return null;

  const nextDayDateIso = upcomingCandidates[0].dateIso;
  const nextDayRawGames: StaticScheduledGame[] = upcomingCandidates.filter(
    (g) => g.dateIso === nextDayDateIso
  );

  const leagueAvgPace =
    paceSamples.length > 0
      ? round1(paceSamples.reduce((a, b) => a + b, 0) / paceSamples.length)
      : 99.6;

  const injuryByTeam = new Map<string, TeamInjuryRotationImpact>();
  for (const ti of injuriesData?.teams || []) {
    injuryByTeam.set(ti.teamAbbr.toUpperCase(), ti);
  }

  const sosFatigueReport = buildScheduleSosFatigueReport(teams, {
    seasonLabel: '2026-27',
    referenceDateIso: nextDayDateIso,
  });

  const previews: MatchupTacticalPreview[] = nextDayRawGames.map((sg) => {
    const sbMatch =
      scoreboardByGameId.get(sg.gameId) ||
      scoreboardByPairDate.get(`${sg.dateIso}|${sg.awayAbbr}|${sg.homeAbbr}`);

    const away = buildSidePreview(
      sg.awayAbbr,
      false,
      sg.dateIso,
      teamMap,
      injuryByTeam
    );
    const home = buildSidePreview(
      sg.homeAbbr,
      true,
      sg.dateIso,
      teamMap,
      injuryByTeam
    );

    // 1. Expected Pace (blended with league mean & slight B2B drag)
    const rawPace = (home.seasonMetrics.pace + away.seasonMetrics.pace) / 2;
    const b2bPaceDrag =
      (home.isBackToBack ? 0.5 : 0) + (away.isBackToBack ? 0.5 : 0);
    const expectedPace = round1(
      clamp(rawPace * 0.85 + leagueAvgPace * 0.15 - b2bPaceDrag, 91.5, 108.5)
    );

    // 2. Blended NetRtg (62% Season + 38% L10)
    const homeBlendedNet =
      home.seasonMetrics.netRtg * 0.62 + home.l10Metrics.netRtg * 0.38;
    const awayBlendedNet =
      away.seasonMetrics.netRtg * 0.62 + away.l10Metrics.netRtg * 0.38;
    const efficiencyEdgePts = round1(
      (homeBlendedNet - awayBlendedNet) * (expectedPace / 100)
    );

    // 3. Modern NBA Home-Court Advantage (+2.4 base, subtly refined by real home/road splits)
    const homeSplitPct = parseWinLossSplitPct(home.homeRoadRecord);
    const awaySplitPct = parseWinLossSplitPct(away.homeRoadRecord);
    const splitBonus =
      homeSplitPct !== null && awaySplitPct !== null
        ? clamp(((homeSplitPct - home.winPct) - (awaySplitPct - away.winPct)) * 3.0, -0.9, 0.9)
        : 0;
    const homeCourtPts = round1(2.4 + splitBonus);

    // 4. Rest / Back-to-Back adjustment
    let restEdgePts = 0;
    if (away.isBackToBack && !home.isBackToBack) {
      restEdgePts = home.restDays !== null && home.restDays >= 2 ? 2.6 : 2.1;
    } else if (home.isBackToBack && !away.isBackToBack) {
      restEdgePts = away.restDays !== null && away.restDays >= 2 ? -2.6 : -2.1;
    } else if (
      home.restDays !== null &&
      away.restDays !== null &&
      Math.abs(home.restDays - away.restDays) >= 2
    ) {
      restEdgePts = home.restDays > away.restDays ? 0.7 : -0.7;
    }
    restEdgePts = round1(restEdgePts);

    // 5. Injury delta (positive favors home when away is more hurt)
    const injuryEdgePts = round1(
      clamp(away.injuryImpactPts - home.injuryImpactPts, -4.5, 4.5)
    );

    const projectedMarginHome = round1(
      efficiencyEdgePts + homeCourtPts + restEdgePts + injuryEdgePts
    );

    // Logistic Win Probability curve calibrated to NBA spreads (sigma ~ 6.2)
    const rawHomeProb = 1 / (1 + Math.exp(-projectedMarginHome / 6.2));
    const homeWinProb = Math.round(clamp(rawHomeProb * 100, 8, 92));
    const awayWinProb = 100 - homeWinProb;

    // Projected Score anchored to OffRtg/DefRtg + Expected Pace and synced exactly to projectedMarginHome
    const homeBlendedOff =
      home.seasonMetrics.offRtg * 0.65 + home.l10Metrics.offRtg * 0.35;
    const homeBlendedDef =
      home.seasonMetrics.defRtg * 0.65 + home.l10Metrics.defRtg * 0.35;
    const awayBlendedOff =
      away.seasonMetrics.offRtg * 0.65 + away.l10Metrics.offRtg * 0.35;
    const awayBlendedDef =
      away.seasonMetrics.defRtg * 0.65 + away.l10Metrics.defRtg * 0.35;

    const baseExpectedTotal =
      (((homeBlendedOff + awayBlendedDef) / 2 +
        (awayBlendedOff + homeBlendedDef) / 2) *
        expectedPace) /
        100 -
      (home.injuryImpactPts + away.injuryImpactPts) * 0.45;
    const safeTotal = clamp(baseExpectedTotal, 198, 254);

    let projectedHomeScore = Math.round((safeTotal + projectedMarginHome) / 2);
    let projectedAwayScore = Math.round((safeTotal - projectedMarginHome) / 2);
    if (projectedHomeScore === projectedAwayScore) {
      if (projectedMarginHome >= 0) projectedHomeScore += 1;
      else projectedAwayScore += 1;
    }
    const projectedTotal = projectedHomeScore + projectedAwayScore;

    const absProbEdge = Math.abs(homeWinProb - 50);
    const closenessLabel: FavoriteThermometer['closenessLabel'] =
      absProbEdge <= 5
        ? 'Muy igualado'
        : absProbEdge <= 13
        ? 'Ligera ventaja'
        : absProbEdge <= 24
        ? 'Favorito claro'
        : 'Favorito sólido';

    const factors: ThermometerFactorItem[] = [
      {
        id: 'efficiency_form',
        label: 'Eficiencia y forma L10',
        homeDeltaPts: efficiencyEdgePts,
        summary: `${home.abbr} Net ${home.seasonMetrics.netRtg >= 0 ? '+' : ''}${home.seasonMetrics.netRtg.toFixed(1)} (L10 ${home.l10Metrics.netRtg >= 0 ? '+' : ''}${home.l10Metrics.netRtg.toFixed(1)}) vs ${away.abbr} ${away.seasonMetrics.netRtg >= 0 ? '+' : ''}${away.seasonMetrics.netRtg.toFixed(1)}`,
      },
      {
        id: 'home_court',
        label: 'Factor cancha',
        homeDeltaPts: homeCourtPts,
        summary: `${home.abbr} ${home.homeRoadRecord} en casa · ${away.abbr} ${away.homeRoadRecord} fuera`,
      },
      {
        id: 'rest_b2b',
        label: 'Descanso / B2B',
        homeDeltaPts: restEdgePts,
        summary: `${away.abbr}: ${away.restLabel} · ${home.abbr}: ${home.restLabel}`,
      },
      {
        id: 'injuries',
        label: 'Impacto de bajas',
        homeDeltaPts: injuryEdgePts,
        summary:
          home.injuryImpactPts === 0 && away.injuryImpactPts === 0
            ? 'Sin bajas relevantes de rotación confirmadas'
            : `${away.abbr} −${away.vacatedPoints.toFixed(1)} PTS vacantes · ${home.abbr} −${home.vacatedPoints.toFixed(1)} PTS vacantes`,
      },
    ];

    const favoriteIsHome = homeWinProb >= awayWinProb;
    const thermometer: FavoriteThermometer = {
      favoriteAbbr: favoriteIsHome ? home.abbr : away.abbr,
      underdogAbbr: favoriteIsHome ? away.abbr : home.abbr,
      favoriteIsHome,
      homeWinProb,
      awayWinProb,
      projectedHomeScore,
      projectedAwayScore,
      projectedTotal,
      projectedMarginHome,
      expectedPace,
      closenessLabel,
      factors,
    };

    const fourFactorsSeason = buildComparisonRows(
      away.seasonMetrics,
      home.seasonMetrics
    );
    const fourFactorsL10 = buildComparisonRows(away.l10Metrics, home.l10Metrics);
    const tacticalKeys = buildTacticalKeys(away, home, thermometer, leagueAvgPace);
    const h2h = buildH2HMeetings(
      teamMap.get(sg.homeAbbr),
      sg.awayAbbr,
      sg.homeAbbr,
      players
    );
    const streaksAtStake = buildStreaksAtStake(sg.awayAbbr, sg.homeAbbr, streaks);
    const scheduleRestContext = buildMatchupScheduleRestContext(
      sg.awayAbbr,
      sg.homeAbbr,
      sg.dateIso,
      sosFatigueReport
    );

    // Matchup Appeal Score (0–100) for sorting by attractiveness
    const combinedWinQuality = ((home.winPct + away.winPct) / 2) * 55;
    const competitivenessBonus = Math.max(0, 28 - absProbEdge * 0.85);
    const streakBonus = Math.min(12, streaksAtStake.length * 2.5);
    const paceBonus = expectedPace >= 101 ? 5 : 0;
    const appealScore = round1(
      clamp(combinedWinQuality + competitivenessBonus + streakBonus + paceBonus, 0, 100)
    );

    return {
      gameId: sg.gameId,
      dateIso: sg.dateIso,
      dateTimeUtc: sg.dateTimeUtc || '',
      tipoffEs: formatTipoffMadrid(sg.dateTimeUtc, sbMatch?.startTimeEs),
      venue: sbMatch?.venue || null,
      statusText: sbMatch?.isLive
        ? sbMatch.statusText || 'En directo'
        : 'Programado',
      isLive: Boolean(sbMatch?.isLive),
      away,
      home,
      thermometer,
      fourFactorsSeason,
      fourFactorsL10,
      tacticalKeys,
      h2hMeetings: h2h.meetings,
      h2hSeriesSummary: h2h.seriesSummary,
      streaksAtStake,
      scheduleRestContext,
      appealScore,
    };
  });

  const fmt = formatDateMetaEs(nextDayDateIso);
  return {
    dateIso: nextDayDateIso,
    weekdayShort: fmt.weekdayShort,
    dayMonthShort: fmt.dayMonthShort,
    fullLabel: fmt.fullLabel,
    isTodayEt: nextDayDateIso === todayEt,
    games: previews,
  };
}
