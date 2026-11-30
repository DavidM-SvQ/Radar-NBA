import { NBA_SCHEDULE_2027_TUPLES } from '../data/nbaSchedule2027';
import type { FantasyTeamGameSlot, FantasyWeekWindow } from '../types/nba';
import { NBA_TEAMS_MAP } from './teamLogos';

export interface StaticScheduledGame {
  gameId: string;
  dateIso: string;
  dateTimeUtc: string;
  awayAbbr: string;
  homeAbbr: string;
  gameLabel?: string;
  isCupPending?: boolean;
}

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

const WEEKDAYS_SHORT_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export const STATIC_SCHEDULE_2027: StaticScheduledGame[] =
  NBA_SCHEDULE_2027_TUPLES.map(
    ([gameId, dateIso, dateTimeUtc, awayAbbr, homeAbbr]) => ({
      gameId,
      dateIso,
      dateTimeUtc,
      awayAbbr,
      homeAbbr,
    })
  );

export function getEasternTodayIso(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '11';
  const d = parts.find((p) => p.type === 'day')?.value || '02';
  return `${y}-${m}-${d}`;
}

export function getActiveNbaSeasonLabel(dateIso = getEasternTodayIso()): string {
  const y = Number(dateIso.slice(0, 4));
  const m = Number(dateIso.slice(5, 7));
  const startYear = m >= 9 ? y : y - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

export function addDaysIso(dateIso: string, deltaDays: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getMondayOfWeekIso(dateIso: string): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const dow = dt.getUTCDay();
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  return addDaysIso(dateIso, diffToMon);
}

export function formatDayShortEs(dateIso: string): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const wd = WEEKDAYS_SHORT_ES[dt.getUTCDay()] || '';
  return `${wd} ${d}`;
}

export function formatRangeLabelEs(startIso: string, endIso: string): string {
  const [, m1, d1] = startIso.split('-').map(Number);
  const [, m2, d2] = endIso.split('-').map(Number);
  const mo1 = MONTHS_SHORT_ES[(m1 || 1) - 1] || '';
  const mo2 = MONTHS_SHORT_ES[(m2 || 1) - 1] || '';
  return `Lun ${d1} ${mo1} – Dom ${d2} ${mo2}`;
}

function isPlaceholderTeamAbbr(abbr: string | undefined): boolean {
  const clean = String(abbr || '').trim().toUpperCase();
  return !clean || clean === 'TBD' || clean === 'COPA';
}

function isDynamicCupPostGroupGameId(gameId: string | undefined): boolean {
  const m = String(gameId || '').trim().match(/^002\d{2}0(\d{4})$/);
  return m ? Number(m[1]) > 1200 : false;
}

function populateWeekTeamSchedules(
  allTeamAbbrs: string[],
  weekGames: StaticScheduledGame[],
  allCleanGames: StaticScheduledGame[],
  pendingTbdGames: StaticScheduledGame[],
  startIso: string,
  endIso: string
): {
  teamSchedules: FantasyWeekWindow['teamSchedules'];
  hasPendingCupGames: boolean;
  pendingCupGamesCount: number;
} {
  const teamSchedules: FantasyWeekWindow['teamSchedules'] = {};
  for (const abbr of allTeamAbbrs) {
    teamSchedules[abbr] = {
      gamesCount: 0,
      b2bCount: 0,
      games: [],
    };
  }

  for (const g of weekGames) {
    for (const side of ['away', 'home'] as const) {
      const teamAbbr = side === 'away' ? g.awayAbbr : g.homeAbbr;
      const oppAbbr = side === 'away' ? g.homeAbbr : g.awayAbbr;
      const bucket = teamSchedules[teamAbbr];
      if (!bucket) continue;

      const prevSlot = bucket.games[bucket.games.length - 1];
      const isBackToBack = prevSlot
        ? addDaysIso(prevSlot.dateIso, 1) === g.dateIso
        : false;

      const slot: FantasyTeamGameSlot = {
        gameId: g.gameId,
        dateIso: g.dateIso,
        dayShortEs: formatDayShortEs(g.dateIso),
        opponentAbbr: oppAbbr,
        isHome: side === 'home',
        isBackToBack,
        ...(g.gameLabel ? { cupLabel: g.gameLabel } : {}),
      };
      bucket.games.push(slot);
      bucket.gamesCount = bucket.games.length;
      if (isBackToBack) bucket.b2bCount += 1;
    }
  }

  // Detect unassigned TBD regular-season Cup games inside [startIso .. endIso]
  const pendingInWeek = pendingTbdGames.filter(
    (g) => g.dateIso >= startIso && g.dateIso <= endIso
  );
  const pendingSemifinals = pendingInWeek.filter((g) =>
    /semifinal/i.test(g.gameLabel || '')
  );

  let injectedCupSlotsCount = 0;

  if (pendingSemifinals.length > 0) {
    // Any team playing in an Emirates NBA Cup Quarterfinal in the preceding 10 days is
    // guaranteed +1 official Regular Season game in this Semifinal week (either the Semifinal
    // itself if they win, or the QF-losers regular-season replacement game later in the week).
    const qfLookbackStart = addDaysIso(startIso, -10);
    const qfLookbackEnd = addDaysIso(startIso, -1);
    const qfTeams = new Set<string>();
    for (const g of allCleanGames) {
      if (
        g.dateIso >= qfLookbackStart &&
        g.dateIso <= qfLookbackEnd &&
        /quarterfinal|cuartos/i.test(g.gameLabel || '')
      ) {
        if (!isPlaceholderTeamAbbr(g.awayAbbr)) qfTeams.add(g.awayAbbr);
        if (!isPlaceholderTeamAbbr(g.homeAbbr)) qfTeams.add(g.homeAbbr);
      }
    }

    const semiDateIso = pendingSemifinals
      .map((g) => g.dateIso)
      .sort()[0];

    for (const qfTeam of qfTeams) {
      const bucket = teamSchedules[qfTeam];
      if (!bucket) continue;

      const alreadyHasResolvedCupRound = bucket.games.some(
        (slot) =>
          /semifinal/i.test(String(slot.cupLabel || '')) ||
          (slot.dateIso >= semiDateIso && isDynamicCupPostGroupGameId(slot.gameId))
      );

      if (!alreadyHasResolvedCupRound) {
        bucket.games.push({
          gameId: `cup_pending_${qfTeam}_${semiDateIso}`,
          dateIso: semiDateIso,
          dayShortEs: formatDayShortEs(semiDateIso),
          opponentAbbr: 'COPA',
          isHome: false,
          isBackToBack: false,
          isPendingCup: true,
          cupLabel: 'Copa NBA (Semifinal o repesca por definir)',
        });
        bucket.games.sort((a, b) => a.dateIso.localeCompare(b.dateIso));
        bucket.gamesCount = bucket.games.length;
        injectedCupSlotsCount += 1;
      }
    }
  }

  return {
    teamSchedules,
    hasPendingCupGames: pendingInWeek.length > 0 || injectedCupSlotsCount > 0,
    pendingCupGamesCount: Math.max(pendingInWeek.length, injectedCupSlotsCount),
  };
}

export function buildWeeklyWindowsFromSchedule(
  scheduleGames: StaticScheduledGame[],
  referenceTodayIso = getEasternTodayIso()
): FantasyWeekWindow[] {
  const [y, m, d] = referenceTodayIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const dow = dt.getUTCDay(); // 0=Dom, 1=Lun, ...

  const nowMs = Date.now();
  const isLiveToday = referenceTodayIso === getEasternTodayIso();

  // Deduplicate strictly by gameId (and separate confirmed matchups vs TBD regular-season Cup placeholders)
  const dedupMap = new Map<string, StaticScheduledGame>();
  const pendingTbdMap = new Map<string, StaticScheduledGame>();
  for (const g of scheduleGames) {
    const key = g.gameId || `${g.dateIso}:${g.awayAbbr}:${g.homeAbbr}`;
    if (g.isCupPending || isPlaceholderTeamAbbr(g.awayAbbr) || isPlaceholderTeamAbbr(g.homeAbbr)) {
      pendingTbdMap.set(key, g);
    } else {
      dedupMap.set(key, g);
    }
  }
  const cleanScheduleGames = [...dedupMap.values()].sort((a, b) =>
    `${a.dateIso}T${a.dateTimeUtc || ''}`.localeCompare(`${b.dateIso}T${b.dateTimeUtc || ''}`)
  );
  const pendingTbdGames = [...pendingTbdMap.values()].sort((a, b) =>
    `${a.dateIso}T${a.dateTimeUtc || ''}`.localeCompare(`${b.dateIso}T${b.dateTimeUtc || ''}`)
  );

  // Fantasy Pivot Logic (Monday Lock Deadline):
  // - Monday before first tip-off: Actionable week is the one starting today.
  // - Monday after first tip-off & Tuesday-Sunday: Actionable week pivots to NEXT Monday's week.
  const calendarMonday = getMondayOfWeekIso(referenceTodayIso);
  let pivotMonday = calendarMonday;
  if (dow !== 1) {
    pivotMonday = addDaysIso(pivotMonday, 7);
  } else if (isLiveToday) {
    const mondayFirstGame = cleanScheduleGames
      .filter(
        (g) =>
          g.dateIso === pivotMonday && g.dateTimeUtc && g.dateTimeUtc.includes('T')
      )
      .sort((a, b) => a.dateTimeUtc.localeCompare(b.dateTimeUtc))[0];
    if (mondayFirstGame) {
      const firstTipMs = Date.parse(mondayFirstGame.dateTimeUtc);
      if (Number.isFinite(firstTipMs) && nowMs >= firstTipMs) {
        pivotMonday = addDaysIso(pivotMonday, 7);
      }
    }
  }

  const pivotedToNextMonday = pivotMonday > calendarMonday;
  const currentMonday = pivotMonday;
  const specs: Array<{
    id: FantasyWeekWindow['id'];
    offsetWeeks: number;
    label: string;
  }> = [
    {
      id: 'prev',
      offsetWeeks: -1,
      label: pivotedToNextMonday ? 'Semana en Curso' : 'Semana Anterior',
    },
    {
      id: 'current',
      offsetWeeks: 0,
      label: pivotedToNextMonday ? 'Próximo Cierre' : 'Semana Actual',
    },
    { id: 'next', offsetWeeks: 1, label: 'Semana +1' },
    { id: 'next2', offsetWeeks: 2, label: 'Semana +2' },
    { id: 'next3', offsetWeeks: 3, label: 'Semana +3' },
    { id: 'next4', offsetWeeks: 4, label: 'Semana +4' },
  ];

  const allTeamAbbrs = Object.keys(NBA_TEAMS_MAP);

  return specs.map((spec) => {
    const startIso = addDaysIso(currentMonday, spec.offsetWeeks * 7);
    const endIso = addDaysIso(startIso, 6);

    const weekGames = cleanScheduleGames.filter(
      (g) => g.dateIso >= startIso && g.dateIso <= endIso
    );

    const mondayGames = weekGames
      .filter(
        (g) =>
          g.dateIso === startIso && g.dateTimeUtc && g.dateTimeUtc.includes('T')
      )
      .sort((a, b) => a.dateTimeUtc.localeCompare(b.dateTimeUtc));

    let lockDeadlineLabel = `Madrugada del ${formatDayShortEs(
      startIso
    )} (Cierre semanal estricto)`;
    let isLocked = referenceTodayIso > startIso;

    if (mondayGames.length > 0) {
      const firstTip = new Date(mondayGames[0].dateTimeUtc);
      if (!Number.isNaN(firstTip.getTime())) {
        isLocked = nowMs >= firstTip.getTime();
        const madridFmt = new Intl.DateTimeFormat('es-ES', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
          timeZone: 'Europe/Madrid',
        })
          .format(firstTip)
          .replace(/\./g, '');
        const etFmt = new Intl.DateTimeFormat('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
          timeZone: 'America/New_York',
        }).format(firstTip);
        lockDeadlineLabel = `${
          madridFmt.charAt(0).toUpperCase() + madridFmt.slice(1)
        }h ESP (${etFmt} ET)`;
      }
    }

    const { teamSchedules, hasPendingCupGames, pendingCupGamesCount } =
      populateWeekTeamSchedules(
        allTeamAbbrs,
        weekGames,
        cleanScheduleGames,
        pendingTbdGames,
        startIso,
        endIso
      );

    return {
      id: spec.id,
      label: spec.label,
      rangeLabel: formatRangeLabelEs(startIso, endIso),
      startIso,
      endIso,
      lockDeadlineLabel,
      isLocked,
      hasPendingCupGames,
      pendingCupGamesCount,
      teamSchedules,
    };
  });
}

export function buildStaticFantasyWeeks(
  referenceTodayIso?: string
): FantasyWeekWindow[] {
  return buildWeeklyWindowsFromSchedule(STATIC_SCHEDULE_2027, referenceTodayIso);
}

export function countRemainingGamesForTeam(
  teamAbbr: string,
  fromDateIso: string,
  scheduleGames: StaticScheduledGame[] = STATIC_SCHEDULE_2027
): number {
  if (!teamAbbr) return 0;
  const cleanTeam = teamAbbr.trim().toUpperCase();
  const cleanFrom = fromDateIso.slice(0, 10);
  return scheduleGames.filter(
    (g) =>
      !g.isCupPending &&
      g.dateIso >= cleanFrom &&
      (g.awayAbbr === cleanTeam || g.homeAbbr === cleanTeam)
  ).length;
}

export function buildAllSeasonFantasyWeeks(
  referenceWeeks: FantasyWeekWindow[] = [],
  referenceTodayIso = getEasternTodayIso(),
  scheduleGames?: StaticScheduledGame[]
): FantasyWeekWindow[] {
  const sourceGames =
    scheduleGames && scheduleGames.length > 0
      ? scheduleGames
      : STATIC_SCHEDULE_2027;

  const cleanGames: StaticScheduledGame[] = [];
  const pendingTbdGames: StaticScheduledGame[] = [];
  for (const g of sourceGames) {
    if (g.isCupPending || isPlaceholderTeamAbbr(g.awayAbbr) || isPlaceholderTeamAbbr(g.homeAbbr)) {
      pendingTbdGames.push(g);
    } else {
      cleanGames.push(g);
    }
  }
  cleanGames.sort((a, b) =>
    `${a.dateIso}T${a.dateTimeUtc || ''}`.localeCompare(`${b.dateIso}T${b.dateTimeUtc || ''}`)
  );

  // Derive season start/end dynamically from the active schedule (and ref weeks) so future seasons work seamlessly
  const candidateDates: string[] = [];
  if (cleanGames.length > 0) {
    candidateDates.push(cleanGames[0].dateIso, cleanGames[cleanGames.length - 1].dateIso);
  }
  for (const rw of referenceWeeks) {
    if (rw?.startIso) candidateDates.push(rw.startIso);
    if (rw?.endIso) candidateDates.push(rw.endIso);
  }
  candidateDates.sort();

  const seasonStartMonday = candidateDates[0]
    ? getMondayOfWeekIso(candidateDates[0])
    : '2026-10-19';
  const lastScheduledDate =
    candidateDates[candidateDates.length - 1] || '2027-04-11';

  const refByStartIso = new Map<string, FantasyWeekWindow>();
  for (const rw of referenceWeeks) {
    if (rw?.startIso) refByStartIso.set(rw.startIso, rw);
  }

  const allTeamAbbrs = Object.keys(NBA_TEAMS_MAP);
  const weeks: FantasyWeekWindow[] = [];
  let cursorMonday = seasonStartMonday;
  let weekNum = 1;

  while (cursorMonday <= lastScheduledDate && weekNum <= 35) {
    const startIso = cursorMonday;
    const endIso = addDaysIso(startIso, 6);
    const matchedRef = refByStartIso.get(startIso);

    if (matchedRef) {
      weeks.push({
        ...matchedRef,
        weekNumber: weekNum,
        label: `J${weekNum} · ${matchedRef.label}`,
      });
    } else {
      const weekGames = cleanGames.filter(
        (g) => g.dateIso >= startIso && g.dateIso <= endIso
      );
      if (weekGames.length > 0) {
        const { teamSchedules, hasPendingCupGames, pendingCupGamesCount } =
          populateWeekTeamSchedules(
            allTeamAbbrs,
            weekGames,
            cleanGames,
            pendingTbdGames,
            startIso,
            endIso
          );
        weeks.push({
          id: `week_${weekNum}_${startIso}`,
          weekNumber: weekNum,
          label: `Jornada ${weekNum}`,
          rangeLabel: formatRangeLabelEs(startIso, endIso),
          startIso,
          endIso,
          lockDeadlineLabel: `Lun ${formatDayShortEs(startIso)}`,
          isLocked: referenceTodayIso > startIso,
          hasPendingCupGames,
          pendingCupGamesCount,
          teamSchedules,
        });
      }
    }

    cursorMonday = addDaysIso(cursorMonday, 7);
    weekNum += 1;
  }

  return weeks;
}

