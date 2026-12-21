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

export type StandingsWindowMode =
  | 'season'
  | 'lastN'
  | 'dateRange'
  | 'month'
  | 'preAllStar'
  | 'postAllStar';

export type StandingsSplitFilter =
  | 'all'
  | 'home'
  | 'road'
  | 'vsOver500'
  | 'conference'
  | 'clutch';

export interface StandingsMonthOption {
  key: string; // YYYY-MM
  shortLabel: string; // Oct, Nov, Dic...
  fullLabel: string; // Octubre 2026
  gameCount: number;
}

export interface StandingsWindowFilter {
  mode: StandingsWindowMode;
  lastN?: number;
  dateFrom?: string; // YYYY-MM-DD
  dateTo?: string; // YYYY-MM-DD
  month?: string; // YYYY-MM
  split?: StandingsSplitFilter;
}

export interface StandingsWindowMeta {
  mode: StandingsWindowMode;
  split: StandingsSplitFilter;
  splitLabel: string | null;
  isPartial: boolean;
  label: string;
  shortLabel: string;
  lastN: number | null;
  dateFrom: string | null;
  dateTo: string | null;
  month: string | null;
  allStarCutoffDate: string;
  availableMonths: StandingsMonthOption[];
  minDate: string | null;
  maxDate: string | null;
  maxTeamGames: number;
  totalUniqueGames: number;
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
  baseConfRank: number;
  baseLeagueRank: number;
  confRankDelta: number;
  leagueRankDelta: number;
  zone: PostseasonZone;
  wins: number;
  losses: number;
  gp: number;
  winPct: number;
  gb: number;
  gbLabel: string;
  leagueGb: number;
  leagueGbLabel: string;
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
  baseNetRtg: number;
  netRtgDelta: number;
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
  windowMeta: StandingsWindowMeta;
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

function formatGb(gb: number, isLeader: boolean, leaderHasGames = true): string {
  if (isLeader || !leaderHasGames || !Number.isFinite(gb)) return '—';
  const safe = Math.max(0, Math.round(gb * 2) / 2);
  return safe.toFixed(1);
}

function normalizeIsoDate(raw?: string | null): string {
  const s = String(raw || '').trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

function formatDateEsShort(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

const MONTH_SHORT_ES: Record<number, string> = {
  1: 'Ene',
  2: 'Feb',
  3: 'Mar',
  4: 'Abr',
  5: 'May',
  6: 'Jun',
  7: 'Jul',
  8: 'Ago',
  9: 'Sep',
  10: 'Oct',
  11: 'Nov',
  12: 'Dic',
};

const MONTH_FULL_ES: Record<number, string> = {
  1: 'Enero',
  2: 'Febrero',
  3: 'Marzo',
  4: 'Abril',
  5: 'Mayo',
  6: 'Junio',
  7: 'Julio',
  8: 'Agosto',
  9: 'Septiembre',
  10: 'Octubre',
  11: 'Noviembre',
  12: 'Diciembre',
};

export const STANDINGS_SPLIT_OPTIONS: Array<{
  id: StandingsSplitFilter;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  { id: 'all', label: 'Todos los partidos', shortLabel: 'Todos', description: 'Sin filtro situacional adicional' },
  { id: 'home', label: 'Casa', shortLabel: 'Casa', description: 'Solo partidos como equipo local' },
  { id: 'road', label: 'Fuera', shortLabel: 'Fuera', description: 'Solo partidos como visitante' },
  { id: 'vsOver500', label: 'vs ≥.500', shortLabel: 'vs ≥.500', description: 'Ante rivales con 50% o más de victorias en temporada' },
  { id: 'conference', label: 'Conferencia', shortLabel: 'Conf.', description: 'Solo duelos contra equipos de la misma conferencia' },
  { id: 'clutch', label: 'Clutch (≤5 pts)', shortLabel: 'Clutch', description: 'Partidos cerrados decididos por 5 puntos o menos' },
];

export function getStandingsSplitLabel(split: StandingsSplitFilter): string | null {
  if (split === 'all') return null;
  const found = STANDINGS_SPLIT_OPTIONS.find((o) => o.id === split);
  return found ? found.label : null;
}

const KNOWN_ALL_STAR_CUTOFFS: Record<string, string> = {
  '2023-24': '2024-02-18',
  '2024-25': '2025-02-16',
  '2025-26': '2026-02-15',
  '2026-27': '2027-02-14',
};

export function getAllStarCutoffDate(seasonLabel: string): string {
  const trimmed = String(seasonLabel || '').trim();
  if (KNOWN_ALL_STAR_CUTOFFS[trimmed]) {
    return KNOWN_ALL_STAR_CUTOFFS[trimmed];
  }
  const match = trimmed.match(/^(\d{4})/);
  const endYear = match ? Number.parseInt(match[1], 10) + 1 : 2027;
  // 3rd Sunday of February
  const feb1 = new Date(Date.UTC(endYear, 1, 1));
  const dayOfWeek = feb1.getUTCDay(); // 0 = Sunday
  const firstSunday = dayOfWeek === 0 ? 1 : 8 - dayOfWeek;
  const thirdSunday = firstSunday + 14;
  return `${endYear}-02-${String(thirdSunday).padStart(2, '0')}`;
}

function formatMonthMeta(monthKey: string): { shortLabel: string; fullLabel: string } {
  const match = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!match) return { shortLabel: monthKey, fullLabel: monthKey };
  const year = match[1];
  const mNum = Number.parseInt(match[2], 10);
  return {
    shortLabel: MONTH_SHORT_ES[mNum] ?? monthKey,
    fullLabel: `${MONTH_FULL_ES[mNum] ?? monthKey} ${year}`,
  };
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
  seasonLabel = '2026-27',
  filter?: StandingsWindowFilter,
  baseReport?: StandingsReport
): StandingsReport {
  const effectiveMode: StandingsWindowMode = filter?.mode ?? 'season';
  const effectiveSplit: StandingsSplitFilter = filter?.split ?? 'all';
  const isPartial = effectiveMode !== 'season' || effectiveSplit !== 'all';
  const allStarCutoffDate = getAllStarCutoffDate(seasonLabel);

  // Ensure full-season baseline exists when building any partial window or split (for Δ Pos, Δ NetRtg & vs ≥.500)
  const resolvedBaseReport =
    isPartial && !baseReport
      ? buildStandingsReport(teams, seasonLabel, { mode: 'season', split: 'all' })
      : baseReport;

  const teamMap = new Map<string, TeamSummary>();
  const fullGamesByAbbr = new Map<string, TeamGameLog[]>();
  const preliminaryWinPct = new Map<string, number>();
  const monthUniqueGames = new Map<string, Set<string>>();

  let minDate: string | null = null;
  let maxDate: string | null = null;
  let maxTeamGames = 0;

  for (const t of teams) {
    const abbr = t.abbreviation.toUpperCase();
    teamMap.set(abbr, t);
    const games = parseTeamSeasonGames(t);
    fullGamesByAbbr.set(abbr, games);
    if (games.length > maxTeamGames) maxTeamGames = games.length;

    for (const g of games) {
      const iso = normalizeIsoDate(g.date);
      if (!iso) continue;
      if (!minDate || iso < minDate) minDate = iso;
      if (!maxDate || iso > maxDate) maxDate = iso;
      const monthKey = iso.slice(0, 7);
      const oppAbbr = String(g.opponentAbbr || '').toUpperCase();
      const homeAbbr = g.isHome ? abbr : oppAbbr;
      const awayAbbr = g.isHome ? oppAbbr : abbr;
      const gKey = g.eventId ? `id:${g.eventId}` : `${iso}|${awayAbbr}@${homeAbbr}`;
      let set = monthUniqueGames.get(monthKey);
      if (!set) {
        set = new Set<string>();
        monthUniqueGames.set(monthKey, set);
      }
      set.add(gKey);
    }

    const baseRow = resolvedBaseReport?.byAbbr[abbr];
    if (baseRow) {
      preliminaryWinPct.set(abbr, baseRow.winPct);
    } else {
      const w = games.length > 0 ? games.filter((g) => g.result === 'W').length : t.wins || 0;
      const l = games.length > 0 ? games.length - w : t.losses || 0;
      preliminaryWinPct.set(abbr, w + l > 0 ? w / (w + l) : 0.5);
    }
  }

  const availableMonths: StandingsMonthOption[] = Array.from(monthUniqueGames.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, set]) => {
      const meta = formatMonthMeta(key);
      return {
        key,
        shortLabel: meta.shortLabel,
        fullLabel: meta.fullLabel,
        gameCount: set.size,
      };
    });

  const clampedLastN =
    effectiveMode === 'lastN'
      ? Math.max(1, Math.min(Math.max(1, maxTeamGames || 82), Math.round(filter?.lastN || 10)))
      : null;

  const normalizedFrom =
    effectiveMode === 'dateRange' ? normalizeIsoDate(filter?.dateFrom) || minDate || '' : '';
  const normalizedTo =
    effectiveMode === 'dateRange' ? normalizeIsoDate(filter?.dateTo) || maxDate || '' : '';
  const effectiveDateFrom =
    normalizedFrom && normalizedTo && normalizedFrom > normalizedTo ? normalizedTo : normalizedFrom;
  const effectiveDateTo =
    normalizedFrom && normalizedTo && normalizedFrom > normalizedTo ? normalizedFrom : normalizedTo;

  const effectiveMonth =
    effectiveMode === 'month'
      ? (filter?.month && /^\d{4}-\d{2}$/.test(filter.month)
          ? filter.month
          : availableMonths[availableMonths.length - 1]?.key || '')
      : null;

  const gamesByAbbr = new Map<string, TeamGameLog[]>();
  for (const [abbr, allGames] of fullGamesByAbbr.entries()) {
    const teamConf =
      getTeamConference(abbr) ||
      (teamMap.get(abbr)?.conference === 'West' ? 'Oeste' : 'Este');

    // Step 1: Time window filter
    let windowed: TeamGameLog[];
    if (effectiveMode === 'lastN' && clampedLastN) {
      windowed = allGames.slice(0, clampedLastN);
    } else if (effectiveMode === 'dateRange') {
      windowed = allGames.filter((g) => {
        const iso = normalizeIsoDate(g.date);
        if (!iso) return false;
        if (effectiveDateFrom && iso < effectiveDateFrom) return false;
        if (effectiveDateTo && iso > effectiveDateTo) return false;
        return true;
      });
    } else if (effectiveMode === 'month' && effectiveMonth) {
      windowed = allGames.filter((g) => normalizeIsoDate(g.date).startsWith(effectiveMonth));
    } else if (effectiveMode === 'preAllStar') {
      windowed = allGames.filter((g) => {
        const iso = normalizeIsoDate(g.date);
        return Boolean(iso) && iso <= allStarCutoffDate;
      });
    } else if (effectiveMode === 'postAllStar') {
      windowed = allGames.filter((g) => {
        const iso = normalizeIsoDate(g.date);
        return Boolean(iso) && iso > allStarCutoffDate;
      });
    } else {
      windowed = allGames;
    }

    // Step 2: Composable situational split filter
    if (effectiveSplit !== 'all') {
      windowed = windowed.filter((g) => {
        if (effectiveSplit === 'home') return Boolean(g.isHome);
        if (effectiveSplit === 'road') return !g.isHome;
        if (effectiveSplit === 'conference') {
          const oppConf = getTeamConference(String(g.opponentAbbr || '').toUpperCase());
          return Boolean(oppConf) && oppConf === teamConf;
        }
        if (effectiveSplit === 'vsOver500') {
          const oppPct = preliminaryWinPct.get(String(g.opponentAbbr || '').toUpperCase());
          return typeof oppPct === 'number' && oppPct >= 0.5;
        }
        if (effectiveSplit === 'clutch') {
          const pf = Number(g.pointsFor || 0);
          const pa = Number(g.pointsAgainst || 0);
          return Math.abs(pf - pa) <= 5;
        }
        return true;
      });
    }

    gamesByAbbr.set(abbr, windowed);
  }

  // Head-to-head map: h2h[A][B] = { wins, losses, marginSum } from A's perspective
  const h2hMap: Record<string, Record<string, { wins: number; losses: number; marginSum: number }>> =
    {};

  // Deduplicated unique completed games for East vs West, Division vs Division, and window game count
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

      // Deduplicate league-wide unique games (works for full season, date ranges, and last-N windows)
      if (oppAbbr && oppConf && oppDiv) {
        const homeAbbr = g.isHome ? abbr : oppAbbr;
        const awayAbbr = g.isHome ? oppAbbr : abbr;
        const homeConf = g.isHome ? conf : oppConf;
        const awayConf = g.isHome ? oppConf : conf;
        const homeDiv = g.isHome ? div : oppDiv;
        const awayDiv = g.isHome ? oppDiv : div;
        const homeWon = g.isHome ? isWin : !isWin;
        const homeMargin = g.isHome ? margin : -margin;

        const gKey = g.eventId
          ? `id:${g.eventId}`
          : `${String(g.date || '').slice(0, 10)}|${awayAbbr}@${homeAbbr}`;
        if (!seenGameKeys.has(gKey)) {
          seenGameKeys.add(gKey);

          // Interconference East vs West
          if (homeConf !== awayConf) {
            const eastIsHome = homeConf === 'Este';
            const eastWon = eastIsHome ? homeWon : !homeWon;
            const eastMargin = eastIsHome ? homeMargin : -homeMargin;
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
          if (homeDiv === awayDiv) {
            // Intra-division: record once as total internal games
            divAccum[homeDiv][homeDiv].wins += 1;
            divAccum[homeDiv][homeDiv].marginSum += Math.abs(homeMargin);
          } else {
            if (homeWon) {
              divAccum[homeDiv][awayDiv].wins += 1;
              divAccum[awayDiv][homeDiv].losses += 1;
            } else {
              divAccum[homeDiv][awayDiv].losses += 1;
              divAccum[awayDiv][homeDiv].wins += 1;
            }
            divAccum[homeDiv][awayDiv].marginSum += homeMargin;
            divAccum[awayDiv][homeDiv].marginSum -= homeMargin;
          }
        }
      }
    }

    if (!isPartial && games.length === 0) {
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

    const baseRow = resolvedBaseReport?.byAbbr[abbr];
    const baseNetRtg = baseRow ? baseRow.netRtg : seasonRatings.netRtg;
    const netRtgDelta =
      isPartial && gp > 0 && baseRow
        ? Math.round((seasonRatings.netRtg - baseNetRtg) * 10) / 10
        : 0;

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
      baseConfRank: baseRow?.confRank || 0,
      baseLeagueRank: baseRow?.leagueRank || 0,
      confRankDelta: 0,
      leagueRankDelta: 0,
      zone: 'lottery',
      wins,
      losses,
      gp,
      winPct,
      gb: 0,
      gbLabel: '—',
      leagueGb: 0,
      leagueGbLabel: '—',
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
      baseNetRtg,
      netRtgDelta,
      l10NetRtg: l10Ratings.netRtg,
      interConfDiffAvg,
      team: t,
    });
  }

  // Official NBA-inspired tiebreaker comparator
  const compareTeams = (a: TeamStandingRow, b: TeamStandingRow): number => {
    if ((a.gp > 0) !== (b.gp > 0)) return a.gp > 0 ? -1 : 1;
    if (a.gp === 0 && b.gp === 0 && a.baseLeagueRank && b.baseLeagueRank) {
      return a.baseLeagueRank - b.baseLeagueRank;
    }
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
    const leaderHasGames = Boolean(leader && leader.gp > 0);
    list.forEach((row, idx) => {
      row.confRank = idx + 1;
      if (!isPartial || !row.baseConfRank) {
        row.baseConfRank = row.confRank;
        row.confRankDelta = 0;
      } else {
        row.confRankDelta = row.baseConfRank - row.confRank;
      }
      row.zone = idx < 6 ? 'playoffs' : idx < 10 ? 'playin' : 'lottery';
      if (leader && leaderHasGames) {
        const gb = ((leader.wins - row.wins) + (row.losses - leader.losses)) / 2;
        row.gb = idx === 0 ? 0 : Math.max(0, gb);
        row.gbLabel = formatGb(row.gb, idx === 0, leaderHasGames);
      } else {
        row.gb = 0;
        row.gbLabel = '—';
      }
    });
  };

  assignConferenceMeta(east);
  assignConferenceMeta(west);

  const leagueLeader = league[0];
  const leagueLeaderHasGames = Boolean(leagueLeader && leagueLeader.gp > 0);
  league.forEach((row, idx) => {
    row.leagueRank = idx + 1;
    if (!isPartial || !row.baseLeagueRank) {
      row.baseLeagueRank = row.leagueRank;
      row.leagueRankDelta = 0;
    } else {
      row.leagueRankDelta = row.baseLeagueRank - row.leagueRank;
    }
    if (leagueLeader && leagueLeaderHasGames) {
      const lgb = ((leagueLeader.wins - row.wins) + (row.losses - leagueLeader.losses)) / 2;
      row.leagueGb = idx === 0 ? 0 : Math.max(0, lgb);
      row.leagueGbLabel = formatGb(row.leagueGb, idx === 0, leagueLeaderHasGames);
    } else {
      row.leagueGb = 0;
      row.leagueGbLabel = '—';
    }
  });

  // Assign division ranks and division GB
  const divisionRankings: DivisionRankingRow[] = [];
  for (const div of NBA_DIVISIONS_LIST) {
    const conf: NbaConferenceEs = NBA_DIVISIONS_BY_CONFERENCE.Este.includes(div)
      ? 'Este'
      : 'Oeste';
    const divTeams = rawRows.filter((r) => r.division === div).sort(compareTeams);
    const leader = divTeams[0] || null;
    const divLeaderHasGames = Boolean(leader && leader.gp > 0);
    divTeams.forEach((row, idx) => {
      row.divRank = idx + 1;
      if (leader && divLeaderHasGames) {
        const dgb = ((leader.wins - row.wins) + (row.losses - leader.losses)) / 2;
        row.divGb = idx === 0 ? 0 : Math.max(0, dgb);
        row.divGbLabel = formatGb(row.divGb, idx === 0, divLeaderHasGames);
      } else {
        row.divGb = 0;
        row.divGbLabel = '—';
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

  const splitLabel = getStandingsSplitLabel(effectiveSplit);
  const activeMonthMeta = effectiveMonth ? formatMonthMeta(effectiveMonth) : null;

  const baseWindowLabel =
    effectiveMode === 'lastN' && clampedLastN
      ? `Últimos ${clampedLastN} partidos`
      : effectiveMode === 'dateRange'
      ? `${formatDateEsShort(effectiveDateFrom)} – ${formatDateEsShort(effectiveDateTo)}`
      : effectiveMode === 'month' && activeMonthMeta
      ? activeMonthMeta.fullLabel
      : effectiveMode === 'preAllStar'
      ? `Pre All-Star (hasta ${formatDateEsShort(allStarCutoffDate)})`
      : effectiveMode === 'postAllStar'
      ? `Post All-Star (desde ${formatDateEsShort(allStarCutoffDate)})`
      : 'Temporada completa';

  const baseWindowShortLabel =
    effectiveMode === 'lastN' && clampedLastN
      ? `Últ. ${clampedLastN} PJ`
      : effectiveMode === 'dateRange'
      ? `${formatDateEsShort(effectiveDateFrom)} – ${formatDateEsShort(effectiveDateTo)}`
      : effectiveMode === 'month' && activeMonthMeta
      ? activeMonthMeta.shortLabel
      : effectiveMode === 'preAllStar'
      ? 'Pre All-Star'
      : effectiveMode === 'postAllStar'
      ? 'Post All-Star'
      : `Temporada ${seasonLabel}`;

  const windowLabel = splitLabel
    ? effectiveMode === 'season'
      ? `Temporada · ${splitLabel}`
      : `${baseWindowLabel} · ${splitLabel}`
    : baseWindowLabel;

  const windowShortLabel = splitLabel
    ? effectiveMode === 'season'
      ? splitLabel
      : `${baseWindowShortLabel} · ${splitLabel}`
    : baseWindowShortLabel;

  return {
    seasonLabel,
    windowMeta: {
      mode: effectiveMode,
      split: effectiveSplit,
      splitLabel,
      isPartial,
      label: windowLabel,
      shortLabel: windowShortLabel,
      lastN: clampedLastN,
      dateFrom: effectiveMode === 'dateRange' ? effectiveDateFrom || null : null,
      dateTo: effectiveMode === 'dateRange' ? effectiveDateTo || null : null,
      month: effectiveMonth,
      allStarCutoffDate,
      availableMonths,
      minDate,
      maxDate,
      maxTeamGames,
      totalUniqueGames: seenGameKeys.size,
    },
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
