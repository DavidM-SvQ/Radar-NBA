import type { TeamGameLog, TeamSummary } from '../types/nba';
import {
  NBA_DIVISIONS_BY_CONFERENCE,
  NBA_DIVISIONS_LIST,
  NBA_TEAMS_MAP,
  getTeamConference,
  getTeamDivision,
  type NbaConferenceEs,
  type NbaDivisionEs,
} from './teamLogos';

export type PostseasonZone = 'playoffs' | 'playin' | 'lottery';

export interface WinLossSplit {
  wins: number;
  losses: number;
  pct: number;
  label: string;
}

export interface TeamStandingRow {
  teamId: string;
  abbr: string;
  name: string;
  city: string;
  conference: NbaConferenceEs;
  division: NbaDivisionEs;
  confRank: number;
  leagueRank: number;
  divRank: number;
  zone: PostseasonZone;
  wins: number;
  losses: number;
  gp: number;
  winPct: number;
  gb: number;
  gbLabel: string;
  divGb: number;
  divGbLabel: string;
  home: WinLossSplit;
  road: WinLossSplit;
  conf: WinLossSplit;
  interConf: WinLossSplit;
  div: WinLossSplit;
  vsOver500: WinLossSplit;
  l10: WinLossSplit;
  l5Sequence: Array<'W' | 'L'>;
  streakCode: string;
  streakSigned: number;
  ptsForAvg: number;
  ptsAgainstAvg: number;
  diffAvg: number;
  offRtg: number;
  defRtg: number;
  netRtg: number;
  l10NetRtg: number;
  interConfDiffAvg: number;
  team: TeamSummary;
}

export interface InterconferenceSummary {
  totalGames: number;
  eastWins: number;
  westWins: number;
  eastWinPct: number;
  westWinPct: number;
  eastHomeWins: number;
  eastHomeLosses: number;
  westHomeWins: number;
  westHomeLosses: number;
  avgMarginEast: number; // positive = East outscores West
  topEastVsWest: TeamStandingRow[];
  topWestVsEast: TeamStandingRow[];
  allTeamsRanked: TeamStandingRow[];
}

export interface DivisionCrossCell {
  wins: number;
  losses: number;
  games: number;
  winPct: number;
  avgMargin: number;
}

export interface DivisionRankingRow {
  division: NbaDivisionEs;
  conference: NbaConferenceEs;
  rank: number;
  wins: number;
  losses: number;
  winPct: number;
  interDivWins: number;
  interDivLosses: number;
  interDivWinPct: number;
  interConfWins: number;
  interConfLosses: number;
  interConfWinPct: number;
  avgDiff: number;
  playoffTeamsCount: number;
  playinTeamsCount: number;
  leader: TeamStandingRow | null;
  teams: TeamStandingRow[];
}

export interface DivisionsMatrixReport {
  rankings: DivisionRankingRow[];
  matrix: Record<NbaDivisionEs, Record<NbaDivisionEs, DivisionCrossCell>>;
}

export interface StandingsReport {
  seasonLabel: string;
  east: TeamStandingRow[];
  west: TeamStandingRow[];
  league: TeamStandingRow[];
  byAbbr: Record<string, TeamStandingRow>;
  h2hMap: Record<string, Record<string, { wins: number; losses: number; marginSum: number }>>;
  interconference: InterconferenceSummary;
  divisions: DivisionsMatrixReport;
}

export interface SeriesMatchupOdds {
  highSeed: TeamStandingRow;
  lowSeed: TeamStandingRow;
  highWinProb: number; // 0..100 integer
  lowWinProb: number; // 0..100 integer
  h2hHighWins: number;
  h2hLowWins: number;
  h2hLabel: string;
  projectedWinnerAbbr: string;
  projectedSeriesScore: '4-0' | '4-1' | '4-2' | '4-3';
}

export interface PlayInGameOdds {
  home: TeamStandingRow;
  away: TeamStandingRow;
  homeWinProb: number;
  awayWinProb: number;
  h2hHomeWins: number;
  h2hAwayWins: number;
  projectedWinnerAbbr: string;
}

function makeSplit(wins: number, losses: number): WinLossSplit {
  const gp = wins + losses;
  return {
    wins,
    losses,
    pct: gp > 0 ? wins / gp : 0,
    label: `${wins}-${losses}`,
  };
}

function formatGb(gb: number): string {
  if (!Number.isFinite(gb) || gb <= 0.01) return '—';
  return Number.isInteger(gb) ? String(gb) : gb.toFixed(1);
}

function parseTeamSeasonGames(team: TeamSummary): TeamGameLog[] {
  const raw = team.games || [];
  if (raw.length === 0) return [];
  const dedup = new Map<string, TeamGameLog>();
  for (const g of raw) {
    const key = g.eventId || `${g.date || ''}|${g.opponentAbbr || ''}|${g.isHome ? 'H' : 'A'}`;
    if (!dedup.has(key)) dedup.set(key, g);
  }
  const unique = Array.from(dedup.values());
  unique.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  return unique;
}

function computeGamesNetRtg(games: TeamGameLog[]): {
  offRtg: number;
  defRtg: number;
  netRtg: number;
} {
  if (games.length === 0) return { offRtg: 112, defRtg: 112, netRtg: 0 };
  let ptsFor = 0;
  let ptsAgainst = 0;
  let poss = 0;
  for (const g of games) {
    ptsFor += Number(g.pointsFor || 0);
    ptsAgainst += Number(g.pointsAgainst || 0);
    const estPoss =
      typeof g.poss === 'number' && g.poss > 40
        ? g.poss
        : Number(g.fga || 86) - Number(g.oreb || 10) + Number(g.tov || 13) + 0.44 * Number(g.fta || 22);
    poss += Math.max(70, estPoss);
  }
  const offRtg = poss > 0 ? (ptsFor / poss) * 100 : 112;
  const defRtg = poss > 0 ? (ptsAgainst / poss) * 100 : 112;
  return {
    offRtg: Math.round(offRtg * 10) / 10,
    defRtg: Math.round(defRtg * 10) / 10,
    netRtg: Math.round((offRtg - defRtg) * 10) / 10,
  };
}

function computeStreak(gamesNewestFirst: TeamGameLog[]): { code: string; signed: number } {
  if (gamesNewestFirst.length === 0) return { code: '—', signed: 0 };
  const first = gamesNewestFirst[0].result;
  let count = 0;
  for (const g of gamesNewestFirst) {
    if (g.result === first) count += 1;
    else break;
  }
  return {
    code: `${first === 'W' ? 'V' : 'D'}${count}`,
    signed: first === 'W' ? count : -count,
  };
}

export function buildStandingsReport(
  teams: TeamSummary[],
  seasonLabel = '2026-27'
): StandingsReport {
  const teamMap = new Map<string, TeamSummary>();
  const gamesByAbbr = new Map<string, TeamGameLog[]>();
  const preliminaryWinPct = new Map<string, number>();

  for (const t of teams) {
    const abbr = t.abbreviation.toUpperCase();
    teamMap.set(abbr, t);
    const games = parseTeamSeasonGames(t);
    gamesByAbbr.set(abbr, games);
    const w = games.length > 0 ? games.filter((g) => g.result === 'W').length : t.wins || 0;
    const l = games.length > 0 ? games.length - w : t.losses || 0;
    preliminaryWinPct.set(abbr, w + l > 0 ? w / (w + l) : 0.5);
  }

  // Head-to-head map: h2h[A][B] = { wins, losses, marginSum } from A's perspective
  const h2hMap: Record<string, Record<string, { wins: number; losses: number; marginSum: number }>> =
    {};

  // Deduplicated unique completed games for East vs West and Division vs Division matrices
  const seenGameKeys = new Set<string>();
  let eastWins = 0;
  let westWins = 0;
  let eastHomeWins = 0;
  let eastHomeLosses = 0;
  let westHomeWins = 0;
  let westHomeLosses = 0;
  let eastMarginSum = 0;

  const divAccum: Record<
    NbaDivisionEs,
    Record<NbaDivisionEs, { wins: number; losses: number; marginSum: number }>
  > = {} as Record<
    NbaDivisionEs,
    Record<NbaDivisionEs, { wins: number; losses: number; marginSum: number }>
  >;

  for (const d1 of NBA_DIVISIONS_LIST) {
    divAccum[d1] = {} as Record<NbaDivisionEs, { wins: number; losses: number; marginSum: number }>;
    for (const d2 of NBA_DIVISIONS_LIST) {
      divAccum[d1][d2] = { wins: 0, losses: 0, marginSum: 0 };
    }
  }

  const rawRows: TeamStandingRow[] = [];

  for (const t of teams) {
    const abbr = t.abbreviation.toUpperCase();
    const conf = getTeamConference(abbr) || (t.conference === 'West' ? 'Oeste' : 'Este');
    const div = getTeamDivision(abbr) || (conf === 'Este' ? 'Atlántico' : 'Pacífico');
    const meta = NBA_TEAMS_MAP[abbr];
    const games = gamesByAbbr.get(abbr) || [];

    let wins = 0;
    let losses = 0;
    let homeW = 0;
    let homeL = 0;
    let roadW = 0;
    let roadL = 0;
    let confW = 0;
    let confL = 0;
    let interConfW = 0;
    let interConfL = 0;
    let interConfMarginSum = 0;
    let divW = 0;
    let divL = 0;
    let over500W = 0;
    let over500L = 0;
    let ptsForSum = 0;
    let ptsAgainstSum = 0;

    if (!h2hMap[abbr]) h2hMap[abbr] = {};

    for (const g of games) {
      const oppAbbr = String(g.opponentAbbr || '').toUpperCase();
      const oppConf = getTeamConference(oppAbbr);
      const oppDiv = getTeamDivision(oppAbbr);
      const isWin = g.result === 'W';
      const pf = Number(g.pointsFor || 0);
      const pa = Number(g.pointsAgainst || 0);
      const margin = pf - pa;

      ptsForSum += pf;
      ptsAgainstSum += pa;

      if (isWin) wins += 1;
      else losses += 1;

      if (g.isHome) {
        if (isWin) homeW += 1;
        else homeL += 1;
      } else {
        if (isWin) roadW += 1;
        else roadL += 1;
      }

      if (oppConf) {
        if (oppConf === conf) {
          if (isWin) confW += 1;
          else confL += 1;
        } else {
          if (isWin) interConfW += 1;
          else interConfL += 1;
          interConfMarginSum += margin;
        }
      }

      if (oppDiv && oppDiv === div) {
        if (isWin) divW += 1;
        else divL += 1;
      }

      const oppPct = preliminaryWinPct.get(oppAbbr);
      if (typeof oppPct === 'number' && oppPct > 0.5) {
        if (isWin) over500W += 1;
        else over500L += 1;
      }

      if (oppAbbr) {
        if (!h2hMap[abbr][oppAbbr]) {
          h2hMap[abbr][oppAbbr] = { wins: 0, losses: 0, marginSum: 0 };
        }
        if (isWin) h2hMap[abbr][oppAbbr].wins += 1;
        else h2hMap[abbr][oppAbbr].losses += 1;
        h2hMap[abbr][oppAbbr].marginSum += margin;
      }

      // Deduplicate league-wide unique games (count strictly once from home side)
      if (g.isHome && oppAbbr && oppConf && oppDiv) {
        const gKey = g.eventId
          ? `id:${g.eventId}`
          : `${String(g.date || '').slice(0, 10)}|${oppAbbr}@${abbr}`;
        if (!seenGameKeys.has(gKey)) {
          seenGameKeys.add(gKey);
          const homeWon = isWin;

          // Interconference East vs West
          if (conf !== oppConf) {
            const eastIsHome = conf === 'Este';
            const eastWon = eastIsHome ? homeWon : !homeWon;
            const eastMargin = eastIsHome ? margin : -margin;
            eastMarginSum += eastMargin;
            if (eastWon) eastWins += 1;
            else westWins += 1;

            if (eastIsHome) {
              if (eastWon) eastHomeWins += 1;
              else eastHomeLosses += 1;
            } else {
              if (!eastWon) westHomeWins += 1;
              else westHomeLosses += 1;
            }
          }

          // Division vs Division matrix
          if (div === oppDiv) {
            // Intra-division: record once as total internal games
            divAccum[div][div].wins += 1;
            divAccum[div][div].marginSum += Math.abs(margin);
          } else {
            if (homeWon) {
              divAccum[div][oppDiv].wins += 1;
              divAccum[oppDiv][div].losses += 1;
            } else {
              divAccum[div][oppDiv].losses += 1;
              divAccum[oppDiv][div].wins += 1;
            }
            divAccum[div][oppDiv].marginSum += margin;
            divAccum[oppDiv][div].marginSum -= margin;
          }
        }
      }
    }

    if (games.length === 0) {
      wins = t.wins || 0;
      losses = t.losses || 0;
    }

    const gp = wins + losses;
    const winPct = gp > 0 ? wins / gp : 0;
    const l10Games = games.slice(0, 10);
    const l10W = l10Games.filter((g) => g.result === 'W').length;
    const l10L = l10Games.length - l10W;
    const l5Sequence = games.slice(0, 5).map((g) => g.result).reverse();
    const streak = computeStreak(games);
    const seasonRatings = computeGamesNetRtg(games);
    const l10Ratings = computeGamesNetRtg(l10Games);

    const ptsForAvg = gp > 0 ? Math.round((ptsForSum / gp) * 10) / 10 : 0;
    const ptsAgainstAvg = gp > 0 ? Math.round((ptsAgainstSum / gp) * 10) / 10 : 0;
    const diffAvg = Math.round((ptsForAvg - ptsAgainstAvg) * 10) / 10;
    const interConfGp = interConfW + interConfL;
    const interConfDiffAvg =
      interConfGp > 0 ? Math.round((interConfMarginSum / interConfGp) * 10) / 10 : 0;

    rawRows.push({
      teamId: t.id,
      abbr,
      name: meta?.name || t.name,
      city: meta?.city || t.name,
      conference: conf,
      division: div,
      confRank: 0,
      leagueRank: 0,
      divRank: 0,
      zone: 'lottery',
      wins,
      losses,
      gp,
      winPct,
      gb: 0,
      gbLabel: '—',
      divGb: 0,
      divGbLabel: '—',
      home: makeSplit(homeW, homeL),
      road: makeSplit(roadW, roadL),
      conf: makeSplit(confW, confL),
      interConf: makeSplit(interConfW, interConfL),
      div: makeSplit(divW, divL),
      vsOver500: makeSplit(over500W, over500L),
      l10: makeSplit(l10W, l10L),
      l5Sequence,
      streakCode: streak.code,
      streakSigned: streak.signed,
      ptsForAvg,
      ptsAgainstAvg,
      diffAvg,
      offRtg: seasonRatings.offRtg,
      defRtg: seasonRatings.defRtg,
      netRtg: seasonRatings.netRtg,
      l10NetRtg: l10Ratings.netRtg,
      interConfDiffAvg,
      team: t,
    });
  }

  // Official NBA-inspired tiebreaker comparator
  const compareTeams = (a: TeamStandingRow, b: TeamStandingRow): number => {
    if (Math.abs(b.winPct - a.winPct) > 0.0001) return b.winPct - a.winPct;
    // Direct H2H between A and B
    const ab = h2hMap[a.abbr]?.[b.abbr];
    if (ab && ab.wins + ab.losses > 0) {
      const abPct = ab.wins / (ab.wins + ab.losses);
      if (Math.abs(abPct - 0.5) > 0.001) return abPct > 0.5 ? -1 : 1;
    }
    // Same division tiebreaker -> division win%
    if (a.division === b.division && Math.abs(b.div.pct - a.div.pct) > 0.0001) {
      return b.div.pct - a.div.pct;
    }
    // Conference win%
    if (Math.abs(b.conf.pct - a.conf.pct) > 0.0001) return b.conf.pct - a.conf.pct;
    // Point differential
    if (Math.abs(b.diffAvg - a.diffAvg) > 0.01) return b.diffAvg - a.diffAvg;
    return b.wins - a.wins;
  };

  const east = rawRows.filter((r) => r.conference === 'Este').sort(compareTeams);
  const west = rawRows.filter((r) => r.conference === 'Oeste').sort(compareTeams);
  const league = [...rawRows].sort(compareTeams);

  const assignConferenceMeta = (list: TeamStandingRow[]) => {
    const leader = list[0];
    list.forEach((row, idx) => {
      row.confRank = idx + 1;
      row.zone = idx < 6 ? 'playoffs' : idx < 10 ? 'playin' : 'lottery';
      if (leader) {
        const gb = ((leader.wins - row.wins) + (row.losses - leader.losses)) / 2;
        row.gb = Math.max(0, gb);
        row.gbLabel = formatGb(row.gb);
      }
    });
  };

  assignConferenceMeta(east);
  assignConferenceMeta(west);
  league.forEach((row, idx) => {
    row.leagueRank = idx + 1;
  });

  // Assign division ranks and division GB
  const divisionRankings: DivisionRankingRow[] = [];
  for (const div of NBA_DIVISIONS_LIST) {
    const conf: NbaConferenceEs = NBA_DIVISIONS_BY_CONFERENCE.Este.includes(div)
      ? 'Este'
      : 'Oeste';
    const divTeams = rawRows.filter((r) => r.division === div).sort(compareTeams);
    const leader = divTeams[0] || null;
    divTeams.forEach((row, idx) => {
      row.divRank = idx + 1;
      if (leader) {
        const dgb = ((leader.wins - row.wins) + (row.losses - leader.losses)) / 2;
        row.divGb = Math.max(0, dgb);
        row.divGbLabel = formatGb(row.divGb);
      }
    });

    const wins = divTeams.reduce((s, r) => s + r.wins, 0);
    const losses = divTeams.reduce((s, r) => s + r.losses, 0);
    const interConfW = divTeams.reduce((s, r) => s + r.interConf.wins, 0);
    const interConfL = divTeams.reduce((s, r) => s + r.interConf.losses, 0);

    let interDivW = 0;
    let interDivL = 0;
    for (const other of NBA_DIVISIONS_LIST) {
      if (other === div) continue;
      interDivW += divAccum[div][other].wins;
      interDivL += divAccum[div][other].losses;
    }

    const avgDiff =
      divTeams.length > 0
        ? Math.round((divTeams.reduce((s, r) => s + r.diffAvg, 0) / divTeams.length) * 10) / 10
        : 0;

    divisionRankings.push({
      division: div,
      conference: conf,
      rank: 0,
      wins,
      losses,
      winPct: wins + losses > 0 ? wins / (wins + losses) : 0,
      interDivWins: interDivW,
      interDivLosses: interDivL,
      interDivWinPct: interDivW + interDivL > 0 ? interDivW / (interDivW + interDivL) : 0,
      interConfWins: interConfW,
      interConfLosses: interConfL,
      interConfWinPct: interConfW + interConfL > 0 ? interConfW / (interConfW + interConfL) : 0,
      avgDiff,
      playoffTeamsCount: divTeams.filter((r) => r.zone === 'playoffs').length,
      playinTeamsCount: divTeams.filter((r) => r.zone === 'playin').length,
      leader,
      teams: divTeams,
    });
  }

  divisionRankings.sort((a, b) => {
    if (Math.abs(b.winPct - a.winPct) > 0.0001) return b.winPct - a.winPct;
    if (Math.abs(b.interDivWinPct - a.interDivWinPct) > 0.0001) {
      return b.interDivWinPct - a.interDivWinPct;
    }
    return b.avgDiff - a.avgDiff;
  });
  divisionRankings.forEach((d, idx) => {
    d.rank = idx + 1;
  });

  const matrix = {} as Record<NbaDivisionEs, Record<NbaDivisionEs, DivisionCrossCell>>;
  for (const d1 of NBA_DIVISIONS_LIST) {
    matrix[d1] = {} as Record<NbaDivisionEs, DivisionCrossCell>;
    for (const d2 of NBA_DIVISIONS_LIST) {
      const cell = divAccum[d1][d2];
      const games = d1 === d2 ? cell.wins : cell.wins + cell.losses;
      matrix[d1][d2] = {
        wins: cell.wins,
        losses: cell.losses,
        games,
        winPct: d1 === d2 ? 0.5 : games > 0 ? cell.wins / games : 0,
        avgMargin: games > 0 ? Math.round((cell.marginSum / games) * 10) / 10 : 0,
      };
    }
  }

  const totalInterConf = eastWins + westWins;
  const sortInterConf = (a: TeamStandingRow, b: TeamStandingRow) => {
    if (Math.abs(b.interConf.pct - a.interConf.pct) > 0.0001) {
      return b.interConf.pct - a.interConf.pct;
    }
    if (b.interConf.wins !== a.interConf.wins) return b.interConf.wins - a.interConf.wins;
    return b.interConfDiffAvg - a.interConfDiffAvg;
  };

  const allTeamsInterConf = [...rawRows].sort(sortInterConf);

  const byAbbr: Record<string, TeamStandingRow> = {};
  for (const r of rawRows) byAbbr[r.abbr] = r;

  return {
    seasonLabel,
    east,
    west,
    league,
    byAbbr,
    h2hMap,
    interconference: {
      totalGames: totalInterConf,
      eastWins,
      westWins,
      eastWinPct: totalInterConf > 0 ? eastWins / totalInterConf : 0.5,
      westWinPct: totalInterConf > 0 ? westWins / totalInterConf : 0.5,
      eastHomeWins,
      eastHomeLosses,
      westHomeWins,
      westHomeLosses,
      avgMarginEast:
        totalInterConf > 0 ? Math.round((eastMarginSum / totalInterConf) * 10) / 10 : 0,
      topEastVsWest: east.slice().sort(sortInterConf).slice(0, 5),
      topWestVsEast: west.slice().sort(sortInterConf).slice(0, 5),
      allTeamsRanked: allTeamsInterConf,
    },
    divisions: {
      rankings: divisionRankings,
      matrix,
    },
  };
}

function logisticWinProb(pointDiff: number): number {
  // NBA empirical logistic curve: ~12.5 pts ≈ 85% single-game win prob
  const p = 1 / (1 + Math.exp(-pointDiff / 6.8));
  return Math.max(0.06, Math.min(0.94, p));
}

function computeSingleGameProb(
  teamA: TeamStandingRow,
  teamB: TeamStandingRow,
  aIsHome: boolean,
  h2hMap: StandingsReport['h2hMap']
): number {
  const blendA = teamA.netRtg * 0.72 + teamA.l10NetRtg * 0.28;
  const blendB = teamB.netRtg * 0.72 + teamB.l10NetRtg * 0.28;
  const h2h = h2hMap[teamA.abbr]?.[teamB.abbr];
  const h2hAdj =
    h2h && h2h.wins + h2h.losses > 0
      ? Math.max(-1.8, Math.min(1.8, ((h2h.wins - h2h.losses) / (h2h.wins + h2h.losses)) * 1.6))
      : 0;
  const hca = aIsHome ? 2.4 : -2.4;
  return logisticWinProb(blendA - blendB + h2hAdj + hca);
}

/**
 * Exact 1-game Play-In win probability (higher seed hosts).
 */
export function computePlayInOdds(
  home: TeamStandingRow,
  away: TeamStandingRow,
  h2hMap: StandingsReport['h2hMap']
): PlayInGameOdds {
  const pHome = computeSingleGameProb(home, away, true, h2hMap);
  const homeWinProb = Math.round(pHome * 100);
  const awayWinProb = 100 - homeWinProb;
  const h2h = h2hMap[home.abbr]?.[away.abbr];
  return {
    home,
    away,
    homeWinProb,
    awayWinProb,
    h2hHomeWins: h2h?.wins || 0,
    h2hAwayWins: h2h?.losses || 0,
    projectedWinnerAbbr: homeWinProb >= 50 ? home.abbr : away.abbr,
  };
}

/**
 * Exact Best-of-7 NBA Playoff series probability via dynamic programming (2-2-1-1-1 home pattern).
 */
export function computeBestOf7SeriesOdds(
  highSeed: TeamStandingRow,
  lowSeed: TeamStandingRow,
  h2hMap: StandingsReport['h2hMap']
): SeriesMatchupOdds {
  // NBA 2-2-1-1-1 home court advantage for higher seed
  const homePattern = [true, true, false, false, true, false, true];
  const pHome = computeSingleGameProb(highSeed, lowSeed, true, h2hMap);
  const pAway = computeSingleGameProb(highSeed, lowSeed, false, h2hMap);

  // dp[wH][wL] = probability of reaching state (wH wins for high, wL wins for low)
  const dp: number[][] = Array.from({ length: 5 }, () => Array(5).fill(0));
  dp[0][0] = 1;

  for (let wH = 0; wH <= 3; wH++) {
    for (let wL = 0; wL <= 3; wL++) {
      const prob = dp[wH][wL];
      if (prob === 0) continue;
      const gameIdx = wH + wL;
      const pHighWinsGame = homePattern[gameIdx] ? pHome : pAway;
      dp[wH + 1][wL] += prob * pHighWinsGame;
      dp[wH][wL + 1] += prob * (1 - pHighWinsGame);
    }
  }

  const highTotal = dp[4][0] + dp[4][1] + dp[4][2] + dp[4][3];
  const highWinProb = Math.max(4, Math.min(96, Math.round(highTotal * 100)));
  const lowWinProb = 100 - highWinProb;

  const winnerIsHigh = highWinProb >= 50;
  const scoreProbs: Array<{ score: '4-0' | '4-1' | '4-2' | '4-3'; p: number }> = winnerIsHigh
    ? [
        { score: '4-0', p: dp[4][0] },
        { score: '4-1', p: dp[4][1] },
        { score: '4-2', p: dp[4][2] },
        { score: '4-3', p: dp[4][3] },
      ]
    : [
        { score: '4-0', p: dp[0][4] },
        { score: '4-1', p: dp[1][4] },
        { score: '4-2', p: dp[2][4] },
        { score: '4-3', p: dp[3][4] },
      ];

  scoreProbs.sort((a, b) => b.p - a.p);

  const h2h = h2hMap[highSeed.abbr]?.[lowSeed.abbr];
  const h2hHighWins = h2h?.wins || 0;
  const h2hLowWins = h2h?.losses || 0;

  return {
    highSeed,
    lowSeed,
    highWinProb,
    lowWinProb,
    h2hHighWins,
    h2hLowWins,
    h2hLabel: h2hHighWins + h2hLowWins > 0 ? `H2H ${h2hHighWins}-${h2hLowWins}` : 'Sin H2H',
    projectedWinnerAbbr: winnerIsHigh ? highSeed.abbr : lowSeed.abbr,
    projectedSeriesScore: scoreProbs[0].score,
  };
}
