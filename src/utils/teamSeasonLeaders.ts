import type {
  NbaOnOffSplitEntry,
  PlayerGameLog,
  PlayerSummary,
  TeamSummary,
} from '../types/nba';
import { formatSigned, mean, round1 } from './analytics';

export type TeamLeaderCategoryKey =
  | 'scorer'
  | 'rebounder'
  | 'assister'
  | 'gmSc'
  | 'tsPct'
  | 'netRtg'
  | 'sixthMan';

export interface TeamSeasonLeaderEntry {
  category: TeamLeaderCategoryKey;
  label: string;
  shortLabel: string;
  player: PlayerSummary;
  value: number;
  valueDisplay: string;
  contextLine: string;
  tone: 'accent' | 'positive' | 'negative' | 'neutral';
  /** Extra fields for sorting/tooltips */
  gp: number;
  minutesAvg: number;
  ptsAvg: number;
  rebAvg: number;
  astAvg: number;
  gmScAvg: number;
  tsPct: number;
  netRtgOn: number | null;
  netDiff: number | null;
  benchGames: number;
  gamesStarted: number;
}

export interface TeamSeasonLeaders {
  teamId: string;
  teamAbbr: string;
  teamGamesPlayed: number;
  rosterSampleCount: number;
  scorer: TeamSeasonLeaderEntry | null;
  rebounder: TeamSeasonLeaderEntry | null;
  assister: TeamSeasonLeaderEntry | null;
  gmSc: TeamSeasonLeaderEntry | null;
  tsPct: TeamSeasonLeaderEntry | null;
  netRtg: TeamSeasonLeaderEntry | null;
  sixthMan: TeamSeasonLeaderEntry | null;
  ordered: TeamSeasonLeaderEntry[];
}

interface InternalPlayerSeasonProfile {
  player: PlayerSummary;
  gp: number;
  minutesAvg: number;
  totalMinutes: number;
  ptsAvg: number;
  rebAvg: number;
  orebAvg: number;
  drebAvg: number;
  astAvg: number;
  tovAvg: number;
  fgaAvg: number;
  gmScAvg: number;
  plusMinusAvg: number;
  tsPct: number;
  netRtgOn: number | null;
  netDiff: number | null;
  gamesStarted: number;
  benchGames: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getTeamScopedGames(player: PlayerSummary, teamAbbr: string): PlayerGameLog[] {
  const all = Array.isArray(player.games) ? player.games : [];
  if (all.length === 0) return [];
  const upper = teamAbbr.toUpperCase();
  const scoped = all.filter(
    (g) => !g.teamAbbr || g.teamAbbr.toUpperCase() === upper
  );
  return scoped.length > 0 ? scoped : all;
}

/**
 * Reconstructs games started (GS) per player on a franchise by combining explicit
 * `isStarter` game flags, `player.advanced.gamesStarted`, and 5-starter-per-game
 * minutes reconstruction for historical games lacking explicit starter tags.
 */
function inferTeamGamesStartedMap(
  rosterEntries: Array<{ player: PlayerSummary; games: PlayerGameLog[] }>
): Map<string, number> {
  const avgMinsByPlayer = new Map<string, number>();
  const byEvent = new Map<string, Array<{ playerId: string; game: PlayerGameLog }>>();

  for (const { player, games } of rosterEntries) {
    if (games.length === 0) continue;
    avgMinsByPlayer.set(
      player.id,
      mean(games.map((g) => Number(g.minutes || 0)))
    );
    for (const g of games) {
      if (!g.eventId) continue;
      let bucket = byEvent.get(g.eventId);
      if (!bucket) {
        bucket = [];
        byEvent.set(g.eventId, bucket);
      }
      bucket.push({ playerId: player.id, game: g });
    }
  }

  const startedCounts = new Map<string, number>();

  for (const entries of byEvent.values()) {
    const chosenStarterIds = new Set<string>();
    const explicitBench = new Set<string>();

    for (const e of entries) {
      if (e.game.isStarter === true) chosenStarterIds.add(e.playerId);
      else if (e.game.isStarter === false) explicitBench.add(e.playerId);
    }

    if (chosenStarterIds.size < 5) {
      const candidates = entries
        .filter((e) => !chosenStarterIds.has(e.playerId) && !explicitBench.has(e.playerId))
        .sort((a, b) => {
          const baseA = avgMinsByPlayer.get(a.playerId) || a.game.minutes;
          const baseB = avgMinsByPlayer.get(b.playerId) || b.game.minutes;
          const scoreA = baseA * 0.65 + a.game.minutes * 0.35;
          const scoreB = baseB * 0.65 + b.game.minutes * 0.35;
          return scoreB - scoreA;
        });

      for (const cand of candidates) {
        if (chosenStarterIds.size >= 5) break;
        chosenStarterIds.add(cand.playerId);
      }
    }

    for (const pid of chosenStarterIds) {
      startedCounts.set(pid, (startedCounts.get(pid) || 0) + 1);
    }
  }

  const out = new Map<string, number>();
  for (const { player, games } of rosterEntries) {
    const gp = games.length;
    const explicitGs = player.advanced?.gamesStarted;
    const inferredGs = startedCounts.get(player.id) || 0;
    const gs =
      typeof explicitGs === 'number' && Number.isFinite(explicitGs)
        ? clamp(Math.round(explicitGs), 0, gp)
        : clamp(inferredGs, 0, gp);
    out.set(player.id, gs);
  }
  return out;
}

function buildOnOffLookup(
  onOffSplits?: NbaOnOffSplitEntry[]
): Map<string, NbaOnOffSplitEntry> {
  const map = new Map<string, NbaOnOffSplitEntry>();
  if (!Array.isArray(onOffSplits)) return map;
  for (const s of onOffSplits) {
    if (s.playerId) map.set(String(s.playerId), s);
  }
  return map;
}

function pickBest<T>(
  pool: T[],
  score: (item: T) => number
): T | null {
  if (pool.length === 0) return null;
  let best = pool[0];
  let bestVal = score(best);
  for (let i = 1; i < pool.length; i++) {
    const v = score(pool[i]);
    if (v > bestVal) {
      best = pool[i];
      bestVal = v;
    }
  }
  return best;
}

function toLeaderEntry(
  category: TeamLeaderCategoryKey,
  label: string,
  shortLabel: string,
  profile: InternalPlayerSeasonProfile | null,
  value: number,
  valueDisplay: string,
  contextLine: string,
  tone: 'accent' | 'positive' | 'negative' | 'neutral'
): TeamSeasonLeaderEntry | null {
  if (!profile) return null;
  return {
    category,
    label,
    shortLabel,
    player: profile.player,
    value,
    valueDisplay,
    contextLine,
    tone,
    gp: profile.gp,
    minutesAvg: profile.minutesAvg,
    ptsAvg: profile.ptsAvg,
    rebAvg: profile.rebAvg,
    astAvg: profile.astAvg,
    gmScAvg: profile.gmScAvg,
    tsPct: profile.tsPct,
    netRtgOn: profile.netRtgOn,
    netDiff: profile.netDiff,
    benchGames: profile.benchGames,
    gamesStarted: profile.gamesStarted,
  };
}

export function computeTeamSeasonLeaders(
  team: TeamSummary,
  players: PlayerSummary[],
  options?: { onOffSplits?: NbaOnOffSplitEntry[] }
): TeamSeasonLeaders {
  const abbrUpper = (team.abbreviation || '').toUpperCase();
  const teamIdStr = String(team.id || '');
  const onOffMap = buildOnOffLookup(options?.onOffSplits);

  const rosterPlayers = players.filter(
    (p) =>
      (p.teamAbbr && p.teamAbbr.toUpperCase() === abbrUpper) ||
      (p.teamId && String(p.teamId) === teamIdStr)
  );

  const rosterEntries = rosterPlayers
    .map((player) => ({
      player,
      games: getTeamScopedGames(player, abbrUpper),
    }))
    .filter((x) => x.games.length > 0);

  const gsMap = inferTeamGamesStartedMap(rosterEntries);

  const teamGamesPlayed = Math.max(
    1,
    team.games?.length || (team.wins || 0) + (team.losses || 0)
  );

  const profiles: InternalPlayerSeasonProfile[] = rosterEntries.map(
    ({ player, games }) => {
      const gp = games.length;
      const totalMinutes = games.reduce((acc, g) => acc + Number(g.minutes || 0), 0);
      const totalPts = games.reduce((acc, g) => acc + Number(g.points || 0), 0);
      const totalReb = games.reduce((acc, g) => acc + Number(g.rebounds || 0), 0);
      const totalOreb = games.reduce((acc, g) => acc + Number(g.oreb || 0), 0);
      const totalDreb = games.reduce((acc, g) => acc + Number(g.dreb || 0), 0);
      const totalAst = games.reduce((acc, g) => acc + Number(g.assists || 0), 0);
      const totalTov = games.reduce((acc, g) => acc + Number(g.turnovers || 0), 0);
      const totalFga = games.reduce((acc, g) => acc + Number(g.fga || 0), 0);
      const totalFta = games.reduce((acc, g) => acc + Number(g.fta || 0), 0);
      const totalGmSc = games.reduce((acc, g) => acc + Number(g.gameScore || 0), 0);
      const totalPm = games.reduce((acc, g) => acc + Number(g.plusMinus || 0), 0);

      const tsDenom = 2 * (totalFga + 0.44 * totalFta);
      const computedTsPct = tsDenom > 0 ? round1((totalPts / tsDenom) * 100) : 0;
      const tsPct =
        typeof player.advanced?.tsPct === 'number' &&
        Number.isFinite(player.advanced.tsPct) &&
        player.advanced.tsPct > 0
          ? round1(player.advanced.tsPct)
          : computedTsPct;

      const split = onOffMap.get(String(player.id));
      const netRtgOn =
        typeof split?.netRtgOn === 'number' && Number.isFinite(split.netRtgOn)
          ? round1(split.netRtgOn)
          : typeof player.advanced?.netRtg === 'number' &&
            Number.isFinite(player.advanced.netRtg)
          ? round1(player.advanced.netRtg)
          : null;
      const netDiff =
        typeof split?.netDiff === 'number' && Number.isFinite(split.netDiff)
          ? round1(split.netDiff)
          : null;

      const gamesStarted = gsMap.get(player.id) ?? 0;
      const benchGames = Math.max(0, gp - gamesStarted);

      return {
        player,
        gp,
        minutesAvg: round1(totalMinutes / gp),
        totalMinutes: round1(totalMinutes),
        ptsAvg: round1(totalPts / gp),
        rebAvg: round1(totalReb / gp),
        orebAvg: round1(totalOreb / gp),
        drebAvg: round1(totalDreb / gp),
        astAvg: round1(totalAst / gp),
        tovAvg: round1(totalTov / gp),
        fgaAvg: round1(totalFga / gp),
        gmScAvg: round1(totalGmSc / gp),
        plusMinusAvg: round1(totalPm / gp),
        tsPct,
        netRtgOn,
        netDiff,
        gamesStarted,
        benchGames,
      };
    }
  );

  // Adaptive minimum games threshold so low-sample outliers never distort leaders
  const minVolumeGp = Math.min(teamGamesPlayed, Math.max(2, Math.ceil(teamGamesPlayed * 0.25)));
  const minImpactGp = Math.min(teamGamesPlayed, Math.max(2, Math.ceil(teamGamesPlayed * 0.35)));

  const volumePool =
    profiles.filter((p) => p.gp >= minVolumeGp && p.minutesAvg >= 12).length > 0
      ? profiles.filter((p) => p.gp >= minVolumeGp && p.minutesAvg >= 12)
      : profiles;

  const scorerProf = pickBest(volumePool, (p) => p.ptsAvg * 100 + p.minutesAvg * 0.1);
  const rebounderProf = pickBest(volumePool, (p) => p.rebAvg * 100 + p.orebAvg);
  const assisterProf = pickBest(volumePool, (p) => p.astAvg * 100 - p.tovAvg * 0.5);
  const gmScProf = pickBest(volumePool, (p) => p.gmScAvg * 100 + p.ptsAvg * 0.1);

  // Efficiency TS%: require meaningful shooting volume so low-usage dunkers don't skew it
  let tsPool = profiles.filter(
    (p) => p.gp >= minImpactGp && p.minutesAvg >= 16 && p.fgaAvg >= 6.0 && p.tsPct > 0
  );
  if (tsPool.length === 0) {
    tsPool = profiles.filter(
      (p) => p.gp >= minVolumeGp && p.minutesAvg >= 12 && p.fgaAvg >= 4.0 && p.tsPct > 0
    );
  }
  if (tsPool.length === 0) tsPool = volumePool.filter((p) => p.tsPct > 0);
  const tsProf = pickBest(tsPool, (p) => p.tsPct * 100 + p.fgaAvg * 0.2);

  // NetRtg On-Court: require regular rotation minutes
  let netPool = profiles.filter(
    (p) => p.gp >= minImpactGp && p.minutesAvg >= 15 && p.netRtgOn !== null
  );
  if (netPool.length === 0) {
    netPool = profiles.filter(
      (p) => p.gp >= minVolumeGp && p.minutesAvg >= 10 && p.netRtgOn !== null
    );
  }
  if (netPool.length === 0) {
    netPool = profiles.filter((p) => p.netRtgOn !== null);
  }
  const netProf = pickBest(
    netPool,
    (p) => (p.netRtgOn ?? -999) * 100 + p.minutesAvg * 0.15
  );

  // Sixth Man: NBA rule — strictly more games off the bench than starts
  let benchPool = profiles.filter(
    (p) => p.gp >= minImpactGp && p.benchGames > p.gamesStarted && p.minutesAvg >= 12
  );
  if (benchPool.length === 0) {
    benchPool = profiles.filter(
      (p) => p.gp >= minVolumeGp && p.benchGames > p.gamesStarted && p.minutesAvg >= 8
    );
  }
  if (benchPool.length === 0) {
    benchPool = profiles.filter((p) => p.benchGames > p.gamesStarted);
  }
  const sixthManScore = (p: InternalPlayerSeasonProfile) =>
    p.gmScAvg * 1.15 +
    p.ptsAvg * 0.45 +
    (p.tsPct - 55) * 0.12 +
    clamp(p.plusMinusAvg, -6, 10) * 0.25 +
    Math.min(2, p.minutesAvg * 0.05);
  const sixthManProf = pickBest(benchPool, sixthManScore);

  const scorer = scorerProf
    ? toLeaderEntry(
        'scorer',
        'Máximo anotador',
        'Anotador',
        scorerProf,
        scorerProf.ptsAvg,
        `${scorerProf.ptsAvg.toFixed(1)} PTS`,
        `${scorerProf.tsPct.toFixed(1)}% TS · ${scorerProf.minutesAvg.toFixed(1)}m · ${scorerProf.gp} PJ`,
        'accent'
      )
    : null;

  const rebounder = rebounderProf
    ? toLeaderEntry(
        'rebounder',
        'Máximo reboteador',
        'Reboteador',
        rebounderProf,
        rebounderProf.rebAvg,
        `${rebounderProf.rebAvg.toFixed(1)} REB`,
        `${rebounderProf.orebAvg.toFixed(1)} of. · ${rebounderProf.drebAvg.toFixed(1)} def. · ${rebounderProf.gp} PJ`,
        'neutral'
      )
    : null;

  const assister = assisterProf
    ? toLeaderEntry(
        'assister',
        'Máximo asistente',
        'Asistente',
        assisterProf,
        assisterProf.astAvg,
        `${assisterProf.astAvg.toFixed(1)} AST`,
        `${
          assisterProf.tovAvg > 0
            ? `${(assisterProf.astAvg / assisterProf.tovAvg).toFixed(2)} AST/PER`
            : `${assisterProf.tovAvg.toFixed(1)} PER`
        } · ${assisterProf.gp} PJ`,
        'neutral'
      )
    : null;

  const gmSc = gmScProf
    ? toLeaderEntry(
        'gmSc',
        'Líder en valoración',
        'GmSc',
        gmScProf,
        gmScProf.gmScAvg,
        `${gmScProf.gmScAvg.toFixed(1)} GmSc`,
        `${gmScProf.ptsAvg.toFixed(1)}P · ${gmScProf.rebAvg.toFixed(1)}R · ${gmScProf.astAvg.toFixed(1)}A`,
        'accent'
      )
    : null;

  const tsPct = tsProf
    ? toLeaderEntry(
        'tsPct',
        'Mayor eficiencia (TS%)',
        'TS%',
        tsProf,
        tsProf.tsPct,
        `${tsProf.tsPct.toFixed(1)}% TS`,
        `${tsProf.ptsAvg.toFixed(1)} PTS · ${tsProf.fgaAvg.toFixed(1)} TCI/PJ`,
        tsProf.tsPct >= 60 ? 'positive' : 'neutral'
      )
    : null;

  const netRtg = netProf && netProf.netRtgOn !== null
    ? toLeaderEntry(
        'netRtg',
        'NetRtg On-Court',
        'Net On',
        netProf,
        netProf.netRtgOn,
        `${formatSigned(netProf.netRtgOn, 1)} Net`,
        `${netProf.minutesAvg.toFixed(1)}m${
          netProf.netDiff !== null
            ? ` · On/Off ${formatSigned(netProf.netDiff, 1)}`
            : ` · ${netProf.gp} PJ`
        }`,
        netProf.netRtgOn >= 0 ? 'positive' : 'negative'
      )
    : null;

  const sixthMan = sixthManProf
    ? toLeaderEntry(
        'sixthMan',
        'Mejor sexto hombre',
        '6º Hombre',
        sixthManProf,
        sixthManProf.gmScAvg,
        `${sixthManProf.ptsAvg.toFixed(1)} PTS`,
        `${sixthManProf.gmScAvg.toFixed(1)} GmSc · ${sixthManProf.benchGames}/${sixthManProf.gp} sup. · ${sixthManProf.minutesAvg.toFixed(1)}m`,
        'accent'
      )
    : null;

  const ordered = [
    scorer,
    rebounder,
    assister,
    gmSc,
    tsPct,
    netRtg,
    sixthMan,
  ].filter((x): x is TeamSeasonLeaderEntry => x !== null);

  return {
    teamId: team.id,
    teamAbbr: team.abbreviation,
    teamGamesPlayed,
    rosterSampleCount: profiles.length,
    scorer,
    rebounder,
    assister,
    gmSc,
    tsPct,
    netRtg,
    sixthMan,
    ordered,
  };
}

export function computeAllTeamsSeasonLeadersMap(
  teams: TeamSummary[],
  players: PlayerSummary[]
): Map<string, TeamSeasonLeaders> {
  const byTeamId = new Map<string, TeamSeasonLeaders>();
  // Pre-group players by teamAbbr/teamId to keep 30-team computation O(P) instead of O(30*P)
  const playersByAbbr = new Map<string, PlayerSummary[]>();
  for (const p of players) {
    const abbr = (p.teamAbbr || '').toUpperCase();
    if (!abbr) continue;
    let list = playersByAbbr.get(abbr);
    if (!list) {
      list = [];
      playersByAbbr.set(abbr, list);
    }
    list.push(p);
  }

  for (const team of teams) {
    const abbr = (team.abbreviation || '').toUpperCase();
    const roster = playersByAbbr.get(abbr) || [];
    byTeamId.set(team.id, computeTeamSeasonLeaders(team, roster));
  }
  return byTeamId;
}
