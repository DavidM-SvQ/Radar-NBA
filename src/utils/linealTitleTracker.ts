import type {
  GameDayLinealTitlesPayload,
  LinealTitleDaysLeader,
  LinealTitleDualHolderEntry,
  LinealTitleKind,
  LinealTitleNextGame,
  LinealTitleReignGame,
  LinealTitleReignRecord,
  LinealTitleReignSummary,
  LinealTitleSlateGame,
  LinealTitleTrackRecords,
  LinealTitleTrackState,
  LinealTitleTransfer,
} from '../types/nba';
import { STATIC_SCHEDULE_2027, type StaticScheduledGame } from './staticSchedule';
import { NBA_TEAMS_MAP } from './teamLogos';

export interface LinealTitleGameInput {
  eventId: string;
  date: string;
  seasonLabel?: string;
  opponentAbbr: string;
  isHome: boolean;
  result: 'W' | 'L';
  pointsFor: number;
  pointsAgainst: number;
}

export interface LinealTitleTeamInput {
  id?: string;
  abbr?: string;
  abbreviation?: string;
  name?: string;
  wins?: number;
  losses?: number;
  games: LinealTitleGameInput[];
}

export interface ComputeSeasonLinealTitlesParams {
  teams2027: Iterable<LinealTitleTeamInput>;
  selectedDate?: string;
  teams2026?: Iterable<LinealTitleTeamInput>;
  initialKingAbbr?: string;
  initialKingReason?: string;
  initialPotatoAbbr?: string;
  initialPotatoPrevRecord?: string;
  scheduleGames?: StaticScheduledGame[];
  seasonLabel?: string;
}

interface CanonicalRegularGame {
  eventId: string;
  date: string;
  awayAbbr: string;
  homeAbbr: string;
  awayScore: number;
  homeScore: number;
  winnerAbbr: string;
  loserAbbr: string;
}

const DEFAULT_KING_ABBR = 'NYK';
const DEFAULT_KING_REASON = 'Campeón NBA 2025-26';
const DEFAULT_POTATO_ABBR = 'WAS';
const DEFAULT_POTATO_PREV_RECORD = '17-65';

function normalizeAbbr(raw: string | undefined): string {
  const clean = String(raw || '').trim().toUpperCase();
  if (clean === 'GS') return 'GSW';
  if (clean === 'SA') return 'SAS';
  if (clean === 'NY') return 'NYK';
  if (clean === 'NO' || clean === 'NOH' || clean === 'NOK') return 'NOP';
  if (clean === 'UTAH') return 'UTA';
  if (clean === 'WSH') return 'WAS';
  if (clean === 'BRK' || clean === 'NJN') return 'BKN';
  if (clean === 'PHO') return 'PHX';
  if (clean === 'CHO' || clean === 'CHH') return 'CHA';
  return clean;
}

function isPlaceholderAbbr(abbr: string): boolean {
  return !abbr || abbr === 'TBD' || abbr === 'COPA';
}

export function diffCalendarDaysIso(startIso: string, endIso: string): number {
  const [y1, m1, d1] = startIso.slice(0, 10).split('-').map(Number);
  const [y2, m2, d2] = endIso.slice(0, 10).split('-').map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return 0;
  const ms1 = Date.UTC(y1, m1 - 1, d1);
  const ms2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((ms2 - ms1) / 86_400_000);
}

function resolveTeamInfo(
  abbr: string,
  teamLookup: Map<string, { id: string; abbr: string; name: string }>
): { id: string; abbr: string; name: string } {
  const norm = normalizeAbbr(abbr);
  const fromInput = teamLookup.get(norm);
  if (fromInput) return fromInput;
  const meta = NBA_TEAMS_MAP[norm];
  if (meta) {
    return {
      id: meta.id,
      abbr: meta.abbr,
      name: meta.name,
    };
  }
  return {
    id: norm,
    abbr: norm,
    name: norm,
  };
}

export function resolveWorstPrevSeasonTeam(
  teams2026?: Iterable<LinealTitleTeamInput>
): { abbr: string; record: string } {
  if (!teams2026) {
    return { abbr: DEFAULT_POTATO_ABBR, record: DEFAULT_POTATO_PREV_RECORD };
  }
  const candidates: Array<{
    abbr: string;
    wins: number;
    losses: number;
    winPct: number;
    diff: number;
  }> = [];

  for (const team of teams2026) {
    const abbr = normalizeAbbr(team.abbr || team.abbreviation);
    if (!abbr) continue;
    let wins = typeof team.wins === 'number' ? team.wins : 0;
    let losses = typeof team.losses === 'number' ? team.losses : 0;
    let diff = 0;

    if (Array.isArray(team.games) && team.games.length > 0) {
      let gw = 0;
      let gl = 0;
      for (const g of team.games) {
        if (g.result === 'W') gw += 1;
        else if (g.result === 'L') gl += 1;
        diff += (Number(g.pointsFor) || 0) - (Number(g.pointsAgainst) || 0);
      }
      if (gw + gl > 0) {
        wins = gw;
        losses = gl;
      }
    }

    const gp = wins + losses;
    if (gp < 40) continue;
    candidates.push({
      abbr,
      wins,
      losses,
      winPct: wins / gp,
      diff,
    });
  }

  if (candidates.length === 0) {
    return { abbr: DEFAULT_POTATO_ABBR, record: DEFAULT_POTATO_PREV_RECORD };
  }

  candidates.sort(
    (a, b) =>
      a.winPct - b.winPct ||
      a.wins - b.wins ||
      b.losses - a.losses ||
      a.diff - b.diff ||
      a.abbr.localeCompare(b.abbr)
  );

  const worst = candidates[0];
  return {
    abbr: worst.abbr,
    record: `${worst.wins}-${worst.losses}`,
  };
}

function extractCanonicalRegularGames(
  teams2027: Iterable<LinealTitleTeamInput>,
  seasonLabel: string
): {
  games: CanonicalRegularGame[];
  teamLookup: Map<string, { id: string; abbr: string; name: string }>;
} {
  const byEventId = new Map<string, CanonicalRegularGame>();
  const teamLookup = new Map<string, { id: string; abbr: string; name: string }>();

  for (const team of teams2027) {
    const abbr = normalizeAbbr(team.abbr || team.abbreviation);
    if (!abbr) continue;
    const meta = NBA_TEAMS_MAP[abbr];
    teamLookup.set(abbr, {
      id: String(team.id || meta?.id || abbr),
      abbr,
      name: String(team.name || meta?.name || abbr),
    });

    for (const g of team.games || []) {
      if (!g?.eventId || !g?.date) continue;
      if (g.seasonLabel && g.seasonLabel !== seasonLabel) continue;
      const date = String(g.date).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const oppAbbr = normalizeAbbr(g.opponentAbbr);
      if (!oppAbbr || oppAbbr === abbr) continue;

      const existing = byEventId.get(g.eventId);
      if (existing && !g.isHome) continue;

      const ptsFor = Number(g.pointsFor) || 0;
      const ptsAgainst = Number(g.pointsAgainst) || 0;
      const homeAbbr = g.isHome ? abbr : oppAbbr;
      const awayAbbr = g.isHome ? oppAbbr : abbr;
      const homeScore = g.isHome ? ptsFor : ptsAgainst;
      const awayScore = g.isHome ? ptsAgainst : ptsFor;

      let winnerAbbr: string;
      let loserAbbr: string;
      if (homeScore !== awayScore) {
        winnerAbbr = homeScore > awayScore ? homeAbbr : awayAbbr;
        loserAbbr = homeScore > awayScore ? awayAbbr : homeAbbr;
      } else {
        winnerAbbr = g.result === 'W' ? abbr : oppAbbr;
        loserAbbr = g.result === 'W' ? oppAbbr : abbr;
      }

      byEventId.set(g.eventId, {
        eventId: String(g.eventId),
        date,
        awayAbbr,
        homeAbbr,
        awayScore,
        homeScore,
        winnerAbbr,
        loserAbbr,
      });
    }
  }

  const games = [...byEventId.values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.eventId.localeCompare(b.eventId)
  );

  return { games, teamLookup };
}

function buildRecordsAsOfDate(
  gamesUpToDate: CanonicalRegularGame[]
): Map<string, { wins: number; losses: number }> {
  const map = new Map<string, { wins: number; losses: number }>();
  const touch = (abbr: string) => {
    let rec = map.get(abbr);
    if (!rec) {
      rec = { wins: 0, losses: 0 };
      map.set(abbr, rec);
    }
    return rec;
  };

  for (const g of gamesUpToDate) {
    touch(g.winnerAbbr).wins += 1;
    touch(g.loserAbbr).losses += 1;
  }

  return map;
}

function formatRecord(
  abbr: string,
  recordsMap: Map<string, { wins: number; losses: number }>
): string {
  const rec = recordsMap.get(abbr);
  return rec ? `${rec.wins}-${rec.losses}` : '0-0';
}

function findNextScheduledGame(
  holderAbbr: string,
  asOfDate: string,
  scheduleGames: StaticScheduledGame[],
  teamLookup: Map<string, { id: string; abbr: string; name: string }>,
  recordsMap: Map<string, { wins: number; losses: number }>
): LinealTitleNextGame | null {
  const upcoming = scheduleGames
    .filter((sg) => {
      if (!sg?.dateIso || sg.dateIso <= asOfDate) return false;
      const away = normalizeAbbr(sg.awayAbbr);
      const home = normalizeAbbr(sg.homeAbbr);
      if (isPlaceholderAbbr(away) || isPlaceholderAbbr(home)) return false;
      return away === holderAbbr || home === holderAbbr;
    })
    .sort(
      (a, b) =>
        a.dateIso.localeCompare(b.dateIso) ||
        String(a.dateTimeUtc || '').localeCompare(String(b.dateTimeUtc || ''))
    );

  const next = upcoming[0];
  if (!next) return null;

  const away = normalizeAbbr(next.awayAbbr);
  const home = normalizeAbbr(next.homeAbbr);
  const isHome = home === holderAbbr;
  const opponentAbbr = isHome ? away : home;
  const oppInfo = resolveTeamInfo(opponentAbbr, teamLookup);

  return {
    gameId: next.gameId,
    date: next.dateIso,
    opponentAbbr: oppInfo.abbr,
    opponentName: oppInfo.name,
    opponentTeamId: oppInfo.id,
    opponentRecord: formatRecord(oppInfo.abbr, recordsMap),
    isHome,
  };
}

function toReignRecord(r: LinealTitleReignSummary): LinealTitleReignRecord {
  return {
    reignNumber: r.reignNumber,
    teamId: r.teamId,
    abbr: r.abbr,
    name: r.name,
    days: r.days,
    reignGames: r.reignGames,
    startDate: r.startDate,
    endDate: r.endDate,
    isActive: r.isActive,
  };
}

function simulateLinealTrack(params: {
  kind: LinealTitleKind;
  titleLabel: string;
  initialAbbr: string;
  initialReason: string;
  seasonStartDate: string;
  asOfDate: string;
  gamesUpToDate: CanonicalRegularGame[];
  teamLookup: Map<string, { id: string; abbr: string; name: string }>;
  recordsMap: Map<string, { wins: number; losses: number }>;
  scheduleGames: StaticScheduledGame[];
}): LinealTitleTrackState {
  const {
    kind,
    titleLabel,
    initialAbbr,
    initialReason,
    seasonStartDate,
    asOfDate,
    gamesUpToDate,
    teamLookup,
    recordsMap,
    scheduleGames,
  } = params;

  const seedAbbr = normalizeAbbr(initialAbbr);
  const seedInfo = resolveTeamInfo(seedAbbr, teamLookup);

  let holderAbbr = seedInfo.abbr;
  let reignStartDate = seasonStartDate;
  let reignGames = 0;
  let reignNumber = 1;
  let acquiredFromAbbr: string | undefined = undefined;
  let currentReignGames: LinealTitleReignGame[] = [];
  let slateGame: LinealTitleSlateGame | null = null;
  const transfers: LinealTitleTransfer[] = [];
  const reigns: LinealTitleReignSummary[] = [];

  const statsByAbbr = new Map<
    string,
    {
      totalDays: number;
      reignsCount: number;
      totalReignGames: number;
      longestReignDays: number;
      longestReignGames: number;
    }
  >();

  const ensureStats = (abbr: string) => {
    let entry = statsByAbbr.get(abbr);
    if (!entry) {
      entry = {
        totalDays: 0,
        reignsCount: 0,
        totalReignGames: 0,
        longestReignDays: 0,
        longestReignGames: 0,
      };
      statsByAbbr.set(abbr, entry);
    }
    return entry;
  };

  ensureStats(holderAbbr).reignsCount = 1;

  for (const g of gamesUpToDate) {
    if (g.awayAbbr !== holderAbbr && g.homeAbbr !== holderAbbr) continue;

    const holderWon = g.winnerAbbr === holderAbbr;
    const holderStays = kind === 'king' ? holderWon : !holderWon;
    const opponentAbbr = g.awayAbbr === holderAbbr ? g.homeAbbr : g.awayAbbr;
    const oppInfo = resolveTeamInfo(opponentAbbr, teamLookup);
    const holderIsHome = g.homeAbbr === holderAbbr;

    if (holderStays) {
      reignGames += 1;
      ensureStats(holderAbbr).totalReignGames += 1;
      const role = kind === 'king' ? 'defense' : 'retained';
      currentReignGames.push({
        eventId: g.eventId,
        date: g.date,
        awayAbbr: g.awayAbbr,
        homeAbbr: g.homeAbbr,
        awayScore: g.awayScore,
        homeScore: g.homeScore,
        holderAbbr,
        opponentAbbr: oppInfo.abbr,
        opponentName: oppInfo.name,
        opponentTeamId: oppInfo.id,
        isHome: holderIsHome,
        role,
      });

      if (g.date === asOfDate) {
        slateGame = {
          eventId: g.eventId,
          date: g.date,
          awayAbbr: g.awayAbbr,
          homeAbbr: g.homeAbbr,
          awayScore: g.awayScore,
          homeScore: g.homeScore,
          outcome: kind === 'king' ? 'defended' : 'retained',
          opponentAbbr: oppInfo.abbr,
          opponentName: oppInfo.name,
          opponentTeamId: oppInfo.id,
        };
      }
    } else {
      const prevInfo = resolveTeamInfo(holderAbbr, teamLookup);
      const nextHolderAbbr = kind === 'king' ? g.winnerAbbr : g.loserAbbr;
      const nextInfo = resolveTeamInfo(nextHolderAbbr, teamLookup);
      const outgoingDays = Math.max(0, diffCalendarDaysIso(reignStartDate, g.date));

      const prevStats = ensureStats(prevInfo.abbr);
      prevStats.totalDays += outgoingDays;
      prevStats.longestReignDays = Math.max(prevStats.longestReignDays, outgoingDays);
      prevStats.longestReignGames = Math.max(prevStats.longestReignGames, reignGames);

      const lostGameEntry: LinealTitleReignGame = {
        eventId: g.eventId,
        date: g.date,
        awayAbbr: g.awayAbbr,
        homeAbbr: g.homeAbbr,
        awayScore: g.awayScore,
        homeScore: g.homeScore,
        holderAbbr: prevInfo.abbr,
        opponentAbbr: nextInfo.abbr,
        opponentName: nextInfo.name,
        opponentTeamId: nextInfo.id,
        isHome: holderIsHome,
        role: kind === 'king' ? 'captured' : 'inherited',
      };

      reigns.push({
        reignNumber,
        teamId: prevInfo.id,
        abbr: prevInfo.abbr,
        name: prevInfo.name,
        startDate: reignStartDate,
        endDate: g.date,
        isActive: false,
        days: outgoingDays,
        reignGames,
        ...(acquiredFromAbbr ? { acquiredFromAbbr } : {}),
        lostToAbbr: nextInfo.abbr,
        games: [...currentReignGames],
        lostGame: lostGameEntry,
      });

      transfers.push({
        transferNumber: transfers.length + 1,
        date: g.date,
        eventId: g.eventId,
        fromAbbr: prevInfo.abbr,
        fromName: prevInfo.name,
        fromTeamId: prevInfo.id,
        toAbbr: nextInfo.abbr,
        toName: nextInfo.name,
        toTeamId: nextInfo.id,
        awayAbbr: g.awayAbbr,
        homeAbbr: g.homeAbbr,
        awayScore: g.awayScore,
        homeScore: g.homeScore,
        outgoingReignDays: outgoingDays,
        outgoingReignGames: reignGames,
      });

      holderAbbr = nextInfo.abbr;
      reignStartDate = g.date;
      reignGames = 0;
      reignNumber += 1;
      acquiredFromAbbr = prevInfo.abbr;
      ensureStats(holderAbbr).reignsCount += 1;

      const nextIsHome = g.homeAbbr === holderAbbr;
      currentReignGames = [
        {
          eventId: g.eventId,
          date: g.date,
          awayAbbr: g.awayAbbr,
          homeAbbr: g.homeAbbr,
          awayScore: g.awayScore,
          homeScore: g.homeScore,
          holderAbbr,
          opponentAbbr: prevInfo.abbr,
          opponentName: prevInfo.name,
          opponentTeamId: prevInfo.id,
          isHome: nextIsHome,
          role: kind === 'king' ? 'captured' : 'inherited',
        },
      ];

      if (g.date === asOfDate) {
        slateGame = {
          eventId: g.eventId,
          date: g.date,
          awayAbbr: g.awayAbbr,
          homeAbbr: g.homeAbbr,
          awayScore: g.awayScore,
          homeScore: g.homeScore,
          outcome: kind === 'king' ? 'captured' : 'passed',
          opponentAbbr: prevInfo.abbr,
          opponentName: prevInfo.name,
          opponentTeamId: prevInfo.id,
          previousHolderAbbr: prevInfo.abbr,
          previousHolderName: prevInfo.name,
          previousHolderTeamId: prevInfo.id,
        };
      }
    }
  }

  // Active reign days (inclusive of asOfDate so sum of leaderboard totalDays === totalSeasonDays)
  const currentReignDays = Math.max(1, diffCalendarDaysIso(reignStartDate, asOfDate) + 1);
  const holderStats = ensureStats(holderAbbr);
  holderStats.totalDays += currentReignDays;
  holderStats.longestReignDays = Math.max(holderStats.longestReignDays, currentReignDays);
  holderStats.longestReignGames = Math.max(holderStats.longestReignGames, reignGames);

  const holderInfo = resolveTeamInfo(holderAbbr, teamLookup);

  reigns.push({
    reignNumber,
    teamId: holderInfo.id,
    abbr: holderInfo.abbr,
    name: holderInfo.name,
    startDate: reignStartDate,
    endDate: asOfDate,
    isActive: true,
    days: currentReignDays,
    reignGames,
    ...(acquiredFromAbbr ? { acquiredFromAbbr } : {}),
    games: [...currentReignGames],
    lostGame: null,
  });

  const daysLeaderboard: LinealTitleDaysLeader[] = [...statsByAbbr.entries()]
    .map(([abbr, st]) => {
      const info = resolveTeamInfo(abbr, teamLookup);
      return {
        teamId: info.id,
        abbr: info.abbr,
        name: info.name,
        totalDays: st.totalDays,
        reignsCount: st.reignsCount,
        totalReignGames: st.totalReignGames,
        longestReignDays: st.longestReignDays,
        longestReignGames: st.longestReignGames,
        isCurrentHolder: info.abbr === holderInfo.abbr,
        record: formatRecord(info.abbr, recordsMap),
      };
    })
    .sort(
      (a, b) =>
        b.totalDays - a.totalDays ||
        b.reignsCount - a.reignsCount ||
        b.totalReignGames - a.totalReignGames ||
        Number(b.isCurrentHolder) - Number(a.isCurrentHolder) ||
        a.abbr.localeCompare(b.abbr)
    );

  const longestByDaysReign =
    [...reigns].sort(
      (a, b) =>
        b.days - a.days ||
        b.reignGames - a.reignGames ||
        a.reignNumber - b.reignNumber
    )[0] || null;

  const longestByGamesReign =
    [...reigns].sort(
      (a, b) =>
        b.reignGames - a.reignGames ||
        b.days - a.days ||
        a.reignNumber - b.reignNumber
    )[0] || null;

  const mostReignsLeader =
    [...daysLeaderboard].sort(
      (a, b) =>
        b.reignsCount - a.reignsCount ||
        b.totalDays - a.totalDays ||
        b.totalReignGames - a.totalReignGames ||
        a.abbr.localeCompare(b.abbr)
    )[0] || null;

  const mostTotalGamesLeader =
    [...daysLeaderboard].sort(
      (a, b) =>
        b.totalReignGames - a.totalReignGames ||
        b.totalDays - a.totalDays ||
        b.reignsCount - a.reignsCount ||
        a.abbr.localeCompare(b.abbr)
    )[0] || null;

  const records: LinealTitleTrackRecords = {
    longestReignByDays: longestByDaysReign ? toReignRecord(longestByDaysReign) : null,
    longestReignByGames: longestByGamesReign ? toReignRecord(longestByGamesReign) : null,
    mostTotalDays: daysLeaderboard[0] || null,
    mostReigns: mostReignsLeader,
    mostTotalGames: mostTotalGamesLeader,
    uniqueTeamsCount: daysLeaderboard.length,
  };

  const nextGame = findNextScheduledGame(
    holderInfo.abbr,
    asOfDate,
    scheduleGames,
    teamLookup,
    recordsMap
  );

  const lastTitleGame =
    currentReignGames.length > 0
      ? currentReignGames[currentReignGames.length - 1]
      : null;

  return {
    kind,
    titleLabel,
    initialSeed: {
      teamId: seedInfo.id,
      abbr: seedInfo.abbr,
      name: seedInfo.name,
      reason: initialReason,
    },
    currentHolder: {
      teamId: holderInfo.id,
      abbr: holderInfo.abbr,
      name: holderInfo.name,
      record: formatRecord(holderInfo.abbr, recordsMap),
      reignStartDate,
      reignDays: currentReignDays,
      reignGames,
      reignNumber,
      totalDaysSeason: holderStats.totalDays,
    },
    slateGame,
    lastTitleGame,
    currentReignGames: [...currentReignGames].reverse(),
    reigns,
    records,
    transfers: [...transfers].reverse(),
    daysLeaderboard,
    nextGame,
    totalTransfers: transfers.length,
  };
}

function buildDualTitleTeams(
  king: LinealTitleTrackState,
  potato: LinealTitleTrackState
): LinealTitleDualHolderEntry[] {
  const kingByAbbr = new Map(king.daysLeaderboard.map((row) => [row.abbr, row]));
  const potatoByAbbr = new Map(potato.daysLeaderboard.map((row) => [row.abbr, row]));

  const kingReignsByAbbr = new Map<string, LinealTitleReignSummary[]>();
  for (const r of king.reigns) {
    const list = kingReignsByAbbr.get(r.abbr) || [];
    list.push(r);
    kingReignsByAbbr.set(r.abbr, list);
  }
  const potatoReignsByAbbr = new Map<string, LinealTitleReignSummary[]>();
  for (const r of potato.reigns) {
    const list = potatoReignsByAbbr.get(r.abbr) || [];
    list.push(r);
    potatoReignsByAbbr.set(r.abbr, list);
  }

  const out: LinealTitleDualHolderEntry[] = [];

  for (const [abbr, kRow] of kingByAbbr.entries()) {
    const pRow = potatoByAbbr.get(abbr);
    if (!pRow) continue;

    const kReigns = kingReignsByAbbr.get(abbr) || [];
    const pReigns = potatoReignsByAbbr.get(abbr) || [];
    const firstKingDate = kReigns[0]?.startDate || '';
    const firstPotatoDate = pReigns[0]?.startDate || '';

    // Determine chronological sequence of transitions between King and Potato
    const combinedEvents = [
      ...kReigns.map((r) => ({ kind: 'king' as const, date: r.startDate })),
      ...pReigns.map((r) => ({ kind: 'potato' as const, date: r.startDate })),
    ].sort((a, b) => a.date.localeCompare(b.date));

    let switches = 0;
    for (let i = 1; i < combinedEvents.length; i += 1) {
      if (combinedEvents[i].kind !== combinedEvents[i - 1].kind) {
        switches += 1;
      }
    }

    let journey: 'king_to_potato' | 'potato_to_king' | 'both_directions';
    if (switches >= 2) {
      journey = 'both_directions';
    } else if (firstKingDate <= firstPotatoDate) {
      journey = 'king_to_potato';
    } else {
      journey = 'potato_to_king';
    }

    out.push({
      teamId: kRow.teamId,
      abbr: kRow.abbr,
      name: kRow.name,
      record: kRow.record,
      kingDays: kRow.totalDays,
      kingReigns: kRow.reignsCount,
      kingDefenses: kRow.totalReignGames,
      kingLongestDays: kRow.longestReignDays,
      firstKingDate,
      isCurrentKing: kRow.isCurrentHolder,
      potatoDays: pRow.totalDays,
      potatoReigns: pRow.reignsCount,
      potatoLosses: pRow.totalReignGames,
      potatoLongestDays: pRow.longestReignDays,
      firstPotatoDate,
      isCurrentPotato: pRow.isCurrentHolder,
      netDays: kRow.totalDays - pRow.totalDays,
      journey,
    });
  }

  return out.sort(
    (a, b) =>
      b.kingDays + b.potatoDays - (a.kingDays + a.potatoDays) ||
      b.kingDays - a.kingDays ||
      a.abbr.localeCompare(b.abbr)
  );
}

export function computeSeasonLinealTitles(
  params: ComputeSeasonLinealTitlesParams
): GameDayLinealTitlesPayload | null {
  const {
    teams2027,
    selectedDate,
    teams2026,
    initialKingAbbr = DEFAULT_KING_ABBR,
    initialKingReason = DEFAULT_KING_REASON,
    initialPotatoAbbr,
    initialPotatoPrevRecord,
    scheduleGames = STATIC_SCHEDULE_2027,
    seasonLabel = '2026-27',
  } = params;

  const { games: allGames, teamLookup } = extractCanonicalRegularGames(
    teams2027,
    seasonLabel
  );
  if (allGames.length === 0) return null;

  const seasonStartDate = allGames[0].date;
  const latestGameDate = allGames[allGames.length - 1].date;
  const cleanDate = selectedDate
    ? String(selectedDate).slice(0, 10)
    : latestGameDate;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return null;

  if (cleanDate < seasonStartDate) {
    return null;
  }

  const gamesUpToDate = allGames.filter((g) => g.date <= cleanDate);
  const recordsMap = buildRecordsAsOfDate(gamesUpToDate);

  const resolvedWorst = initialPotatoAbbr
    ? {
        abbr: normalizeAbbr(initialPotatoAbbr),
        record: initialPotatoPrevRecord || DEFAULT_POTATO_PREV_RECORD,
      }
    : resolveWorstPrevSeasonTeam(teams2026);

  const totalSeasonDays = Math.max(1, diffCalendarDaysIso(seasonStartDate, cleanDate) + 1);

  const kingOfTheCourt = simulateLinealTrack({
    kind: 'king',
    titleLabel: 'Rey de la Pista',
    initialAbbr: initialKingAbbr,
    initialReason: initialKingReason,
    seasonStartDate,
    asOfDate: cleanDate,
    gamesUpToDate,
    teamLookup,
    recordsMap,
    scheduleGames,
  });

  const hotPotato = simulateLinealTrack({
    kind: 'potato',
    titleLabel: 'Patata Caliente',
    initialAbbr: resolvedWorst.abbr,
    initialReason: `Peor balance 2025-26 (${resolvedWorst.record})`,
    seasonStartDate,
    asOfDate: cleanDate,
    gamesUpToDate,
    teamLookup,
    recordsMap,
    scheduleGames,
  });

  const dualTitleTeams = buildDualTitleTeams(kingOfTheCourt, hotPotato);

  return {
    seasonLabel,
    seasonStartDate,
    asOfDate: cleanDate,
    totalSeasonDays,
    kingOfTheCourt,
    hotPotato,
    dualTitleTeams,
  };
}
