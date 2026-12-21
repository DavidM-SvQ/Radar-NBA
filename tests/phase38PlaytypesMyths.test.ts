import { describe, expect, it } from 'vitest';
import type {
  NbaPlaytypeEntitySummary,
  PlayerSummary,
  TeamSummary,
} from '../src/types/nba';
import {
  SYNERGY_PLAYTYPE_CATALOG,
  buildPlaytypeMatchupAnalysis,
  hasDistinctTeamPlaytypes,
} from '../src/utils/playtypeMatchupEngine';
import {
  buildLeagueMythsRealityReport,
  evaluatePlayerMyths,
  evaluateTeamMyths,
} from '../src/utils/mythsRealityEngine';
import { SECTION_SUBMENUS_CATALOG } from '../src/utils/sidebarMenuConfig';

function makeTeam(
  id: string,
  abbr: string,
  name: string,
  opts: {
    wins: number;
    losses: number;
    offRtg: number;
    defRtg: number;
    fg3Rate?: number;
    fg3Pct?: number;
    homeWins?: number;
    awayWins?: number;
  }
): TeamSummary {
  const gp = opts.wins + opts.losses;
  const fg3Rate = opts.fg3Rate ?? 0.4;
  const fg3Pct = opts.fg3Pct ?? 0.365;
  const games = Array.from({ length: gp }, (_, idx) => {
    const isHome = idx % 2 === 0;
    const result: 'W' | 'L' = idx < opts.wins ? 'W' : 'L';
    const fga = 88;
    const fg3a = Math.round(fga * fg3Rate);
    // Alternate cold/hot 3P nights to exercise <33% split
    const gameFg3Pct = idx % 3 === 0 ? 0.28 : fg3Pct;
    const fg3m = Math.round(fg3a * gameFg3Pct);
    const fgm = fg3m + 24;
    const diff = result === 'W' ? (idx % 4 === 0 ? 3 : 10) : idx % 4 === 0 ? -3 : -9;
    return {
      eventId: `${abbr}-${idx}`,
      date: `2026-11-${String((idx % 28) + 1).padStart(2, '0')}`,
      seasonLabel: '2026-27',
      opponentAbbr: idx % 2 === 0 ? 'OKC' : 'WAS',
      opponentName: idx % 2 === 0 ? 'Thunder' : 'Wizards',
      isHome,
      result,
      pointsFor: 112 + (diff > 0 ? diff : 0),
      pointsAgainst: 112 + (diff < 0 ? -diff : 0),
      differential: diff,
      restDays: 1,
      isBackToBack: false,
      fgm,
      fga,
      fg3m,
      fg3a,
      ftm: 18,
      fta: 22,
      oreb: 10,
      dreb: 34,
      reb: 44,
      ast: 26,
      stl: 8,
      blk: 5,
      tov: 12,
      poss: 99,
      offRtg: opts.offRtg,
      defRtg: opts.defRtg,
      netRtg: opts.offRtg - opts.defRtg,
      pace: 99.5,
      efgPct: 55.2,
      tsPct: 58.6,
      orebPct: 24.5,
      tovPct: 12.8,
    };
  });

  return {
    id,
    name,
    shortName: name.split(' ').slice(-1)[0],
    abbreviation: abbr,
    conference: 'East',
    wins: opts.wins,
    losses: opts.losses,
    winPct: opts.wins / Math.max(1, gp),
    streakCode: 'W2',
    homeRecord: `${Math.ceil(opts.wins / 2)}-${Math.floor(opts.losses / 2)}`,
    roadRecord: `${Math.floor(opts.wins / 2)}-${Math.ceil(opts.losses / 2)}`,
    lastTenRecord: '7-3',
    avgPointsFor: opts.offRtg,
    avgPointsAgainst: opts.defRtg,
    differential: opts.offRtg - opts.defRtg,
    offRtg: opts.offRtg,
    defRtg: opts.defRtg,
    netRtg: opts.offRtg - opts.defRtg,
    pace: 99.5,
    efgPct: 55.2,
    tsPct: 58.6,
    orebPct: 24.5,
    tovPct: 12.8,
    fg3Pct: fg3Pct * 100,
    ftRate: 25,
    games,
  };
}

function makePlayer(
  id: string,
  name: string,
  teamAbbr: string,
  opts: {
    pts: number;
    tsPct: number;
    efgPct: number;
    ftaPerGame: number;
    fgaPerGame: number;
    plusMinus: number;
  }
): PlayerSummary {
  const games = Array.from({ length: 16 }, (_, idx) => ({
    eventId: `g-${id}-${idx}`,
    date: `2026-11-${String((idx % 28) + 1).padStart(2, '0')}`,
    seasonLabel: '2026-27',
    teamAbbr,
    opponentAbbr: 'BOS',
    opponentName: 'Celtics',
    isHome: idx % 2 === 0,
    result: opts.plusMinus >= 0 ? ('W' as const) : ('L' as const),
    restDays: 1,
    isBackToBack: false,
    minutes: 34,
    points: opts.pts,
    rebounds: 6,
    oreb: 1,
    dreb: 5,
    assists: 6,
    steals: 1.4,
    blocks: 0.6,
    stocks: 2,
    turnovers: 2.5,
    fouls: 2.1,
    plusMinus: opts.plusMinus,
    fgm: Math.round(opts.fgaPerGame * 0.48),
    fga: opts.fgaPerGame,
    fgPct: 48,
    fg3m: 3,
    fg3a: 7,
    fg3Pct: 42.9,
    ftm: Math.round(opts.ftaPerGame * 0.86),
    fta: opts.ftaPerGame,
    ftPct: 86,
    tsPct: opts.tsPct,
    efgPct: opts.efgPct,
    usgEst: 29,
    pra: opts.pts + 12,
    usagePct: 29,
    gameScore: 20,
  }));

  return {
    id,
    name,
    teamId: '1',
    teamAbbr,
    teamName: teamAbbr,
    position: 'G',
    gamesPlayed: 16,
    minutesAvg: 34,
    ptsAvg: opts.pts,
    rebAvg: 6,
    astAvg: 6,
    stlAvg: 1.4,
    blkAvg: 0.6,
    tovAvg: 2.5,
    fgPct: 48,
    fg3Pct: 42.9,
    ftPct: 86,
    tsPct: opts.tsPct,
    efgPct: opts.efgPct,
    usgAvg: 29,
    gameScoreAvg: 20,
    plusMinusAvg: opts.plusMinus,
    games,
  };
}

describe('Fase 38 — Playtypes Matchup Engine & Mitos vs Realidad', () => {
  const bos = makeTeam('1610612738', 'BOS', 'Boston Celtics', {
    wins: 20,
    losses: 6,
    offRtg: 121.4,
    defRtg: 109.2,
    fg3Rate: 0.51,
    fg3Pct: 0.39,
  });
  const okc = makeTeam('1610612760', 'OKC', 'Oklahoma City Thunder', {
    wins: 21,
    losses: 5,
    offRtg: 118.6,
    defRtg: 106.4,
    fg3Rate: 0.39,
    fg3Pct: 0.37,
  });
  const was = makeTeam('1610612764', 'WAS', 'Washington Wizards', {
    wins: 6,
    losses: 20,
    offRtg: 108.1,
    defRtg: 120.5,
    fg3Rate: 0.35,
    fg3Pct: 0.33,
  });
  const allTeams = [bos, okc, was];

  const starPlayer = makePlayer('p1', 'Jayson Tatum', 'BOS', {
    pts: 27.5,
    tsPct: 62.0,
    efgPct: 57.5,
    ftaPerGame: 6.2,
    fgaPerGame: 19.5,
    plusMinus: 6.4,
  });
  const foulPlayer = makePlayer('p2', 'Volume Scorer', 'WAS', {
    pts: 24.0,
    tsPct: 55.2,
    efgPct: 47.0,
    ftaPerGame: 10.5,
    fgaPerGame: 18.0,
    plusMinus: -5.8,
  });
  const allPlayers = [starPlayer, foulPlayer];

  it('detects uniform fallback playtypes and uses empirical calibrated mode cleanly', () => {
    const uniformRow = {
      playType: 'Spotup',
      playTypeLabelEs: 'Catch & Shoot / Spot-Up',
      typeGrouping: 'offensive' as const,
      percentile: 68,
      gp: 50,
      possPct: 22.4,
      ppp: 1.08,
      fgPct: 42,
      efgPct: 54,
      ftPossPct: 6,
      tovPossPct: 8,
      sfPossPct: 5,
      scorePossPct: 46,
      poss: 22,
      pts: 24,
    };
    const uniformTeams: NbaPlaytypeEntitySummary[] = [bos, okc, was].map((t) => ({
      entityId: t.id,
      entityName: t.name,
      teamId: t.id,
      teamAbbr: t.abbreviation,
      gp: 50,
      totalPossOff: 100,
      topPlayTypeOff: uniformRow,
      topPlayTypeDef: { ...uniformRow, typeGrouping: 'defensive' },
      offensive: [uniformRow],
      defensive: [{ ...uniformRow, typeGrouping: 'defensive' }],
    }));

    expect(hasDistinctTeamPlaytypes(uniformTeams)).toBe(false);

    const analysis = buildPlaytypeMatchupAnalysis(
      bos,
      was,
      allTeams,
      allPlayers,
      uniformTeams,
      null
    );
    expect(analysis.sourceMode).toBe('empirical_calibrated');
    expect(analysis.awayOffVsHomeDef.rows).toHaveLength(SYNERGY_PLAYTYPE_CATALOG.length);
    expect(analysis.homeOffVsAwayDef.rows).toHaveLength(SYNERGY_PLAYTYPE_CATALOG.length);
    expect(analysis.top3HeadlineGaps).toHaveLength(3);
    // Elite BOS offense vs weak WAS defense must show positive offensive edge for BOS
    expect(analysis.awayOffVsHomeDef.weightedDeltaPpp).toBeGreaterThan(0);
    expect(analysis.editorialVerdict.length).toBeGreaterThan(20);
  });

  it('evaluates all 6 team myths and detects shooting/impact profiles deterministically', () => {
    const bosMyths = evaluateTeamMyths(bos, allTeams, allPlayers, null);
    expect(bosMyths).toHaveLength(6);
    const threePtMyth = bosMyths.find((m) => m.checkerId === 'team_three_point_dependent');
    expect(threePtMyth).toBeDefined();
    expect(threePtMyth?.evidenceMetrics.length).toBeGreaterThanOrEqual(3);
    expect(['confirmed', 'busted', 'nuanced']).toContain(threePtMyth?.verdict);
  });

  it('evaluates player myths and builds a ranked league global radar', () => {
    const foulMyths = evaluatePlayerMyths(foulPlayer, allTeams, null);
    const ftMyth = foulMyths.find((m) => m.checkerId === 'player_foul_merchant');
    expect(ftMyth?.verdict).toBe('confirmed');

    const impactMyth = foulMyths.find((m) => m.checkerId === 'player_empty_stats');
    expect(impactMyth?.verdict).toBe('confirmed');

    const starMyths = evaluatePlayerMyths(starPlayer, allTeams, null);
    const starImpact = starMyths.find((m) => m.checkerId === 'player_empty_stats');
    expect(starImpact?.verdict).toBe('busted');

    const leagueReport = buildLeagueMythsRealityReport(allTeams, allPlayers, null);
    expect(leagueReport.summaryCounts.teamsEvaluated).toBe(3);
    expect(leagueReport.summaryCounts.playersEvaluated).toBe(2);
    expect(leagueReport.topLeagueRadar.length).toBeGreaterThan(0);
  });

  it('registers myths submenu in sidebarMenuConfig under scatter', () => {
    const scatterSubmenus = SECTION_SUBMENUS_CATALOG.scatter || [];
    expect(scatterSubmenus.some((s) => s.id === 'myths')).toBe(true);
  });
});
