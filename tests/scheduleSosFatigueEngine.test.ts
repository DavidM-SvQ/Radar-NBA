import { describe, expect, it } from 'vitest';
import type { TeamSummary } from '../src/types/nba';
import type { StaticScheduledGame } from '../src/utils/staticSchedule';
import {
  buildMatchupScheduleRestContext,
  buildScheduleSosFatigueReport,
  computeHybridGameDifficulty,
} from '../src/utils/scheduleSosFatigueEngine';
import { SECTION_SUBMENUS_CATALOG } from '../src/utils/sidebarMenuConfig';

function makeTeam(
  abbr: string,
  wins: number,
  losses: number,
  netRtg: number,
  games: TeamSummary['games'] = []
): TeamSummary {
  const gp = Math.max(1, wins + losses);
  return {
    id: `team-${abbr}`,
    name: `${abbr} Franchise`,
    shortName: abbr,
    abbreviation: abbr,
    conference: abbr === 'BOS' || abbr === 'WAS' || abbr === 'CLE' ? 'Este' : 'Oeste',
    wins,
    losses,
    winPct: wins / gp,
    streakCode: 'W1',
    homeRecord: '10-5',
    roadRecord: '8-7',
    lastTenRecord: '5-5',
    avgPointsFor: 112,
    avgPointsAgainst: 112 - netRtg,
    differential: netRtg,
    netRtg,
    games,
  };
}

function makePlayedGame(
  eventId: string,
  date: string,
  opponentAbbr: string,
  isHome: boolean,
  result: 'W' | 'L' = 'W'
): TeamSummary['games'][number] {
  return {
    eventId,
    date,
    seasonLabel: '2026-27',
    opponentAbbr,
    opponentName: opponentAbbr,
    isHome,
    result,
    pointsFor: 110,
    pointsAgainst: 105,
    differential: 5,
    restDays: 1,
    isBackToBack: false,
    fgm: 40,
    fga: 85,
    fg3m: 12,
    fg3a: 34,
    ftm: 18,
    fta: 22,
    oreb: 10,
    dreb: 32,
    reb: 42,
    ast: 25,
    stl: 7,
    blk: 5,
    tov: 12,
    poss: 98,
    offRtg: 112,
    defRtg: 107,
    netRtg: 5,
    pace: 98,
    efgPct: 54.1,
    tsPct: 58.2,
    orebPct: 24,
    tovPct: 12,
  };
}

describe('scheduleSosFatigueEngine — Fase 37B SOS Híbrido y Fatiga', () => {
  it('computes symmetric hybrid game difficulty centered at 50.0 with exact venue delta (±7.5)', () => {
    const homeAvg = computeHybridGameDifficulty(0.5, 0, true);
    const awayAvg = computeHybridGameDifficulty(0.5, 0, false);
    expect(homeAvg.score).toBe(42.5);
    expect(awayAvg.score).toBe(57.5);
    expect((homeAvg.score + awayAvg.score) / 2).toBe(50);

    const eliteAway = computeHybridGameDifficulty(0.75, 10, false);
    const lotteryHome = computeHybridGameDifficulty(0.25, -10, true);
    expect(eliteAway.score).toBeGreaterThan(80);
    expect(eliteAway.tier).toBe('hard');
    expect(lotteryHome.score).toBeLessThan(20);
    expect(lotteryHome.tier).toBe('easy');
  });

  it('detects B2B, road B2B, 3-in-4, 4-in-6, road trips (>=3), and computes SOS deltas & quadrants', () => {
    const teams: TeamSummary[] = [
      // BOS: easy past (home vs WAS), brutal future (dense road trip vs OKC/CLE)
      makeTeam('BOS', 20, 6, 9.5, [
        makePlayedGame('g-p1', '2026-12-08', 'WAS', true, 'W'),
        makePlayedGame('g-p2', '2026-12-10', 'WAS', true, 'W'),
      ]),
      // WAS: brutal past (away at OKC/BOS), easy future
      makeTeam('WAS', 5, 21, -11.0, [
        makePlayedGame('g-p1', '2026-12-08', 'BOS', false, 'L'),
        makePlayedGame('g-p3', '2026-12-11', 'OKC', false, 'L'),
      ]),
      // OKC: strong team
      makeTeam('OKC', 22, 4, 11.2, [
        makePlayedGame('g-p3', '2026-12-11', 'WAS', true, 'W'),
      ]),
      // CLE: strong team
      makeTeam('CLE', 19, 7, 7.5, []),
    ];

    const schedule: StaticScheduledGame[] = [
      // BOS dense 4-in-6 road trip starting Dec 15 (Dec 15, 16 [B2B], 18 [3-in-4], 20 [4-in-6])
      { gameId: '0022600501', dateIso: '2026-12-15', dateTimeUtc: '', awayAbbr: 'BOS', homeAbbr: 'OKC' },
      { gameId: '0022600502', dateIso: '2026-12-16', dateTimeUtc: '', awayAbbr: 'BOS', homeAbbr: 'CLE' },
      { gameId: '0022600503', dateIso: '2026-12-18', dateTimeUtc: '', awayAbbr: 'BOS', homeAbbr: 'OKC' },
      { gameId: '0022600504', dateIso: '2026-12-20', dateTimeUtc: '', awayAbbr: 'BOS', homeAbbr: 'CLE' },
      // WAS easy rested home game on Dec 19
      { gameId: '0022600505', dateIso: '2026-12-19', dateTimeUtc: '', awayAbbr: 'CLE', homeAbbr: 'WAS' },
    ];

    const report = buildScheduleSosFatigueReport(teams, {
      seasonLabel: '2026-27',
      referenceDateIso: '2026-12-15',
      scheduleGames: schedule,
    });

    const bos = report.teamsByAbbr.BOS;
    const was = report.teamsByAbbr.WAS;

    expect(report.hasFutureSchedule).toBe(true);
    expect(bos.futureSosRest.rank).toBe(1);
    expect(bos.deltaSosRest).toBeGreaterThan(40);
    expect(bos.quadrantByHorizon.rest).toBe('wall_ahead');
    expect(was.pastSos.hybridSos).toBeGreaterThan(bos.pastSos.hybridSos);

    const bosFat7 = bos.fatigueByWindow[7];
    expect(bosFat7.gamesCount).toBe(4);
    expect(bosFat7.b2bCount).toBe(1);
    expect(bosFat7.roadB2bCount).toBe(1);
    expect(bosFat7.threeInFourCount).toBeGreaterThanOrEqual(1);
    expect(bosFat7.fourInSixCount).toBe(1);
    expect(bosFat7.longestRoadTrip).toBe(4);
    expect(bosFat7.activeOrUpcomingRoadTrip?.length).toBe(4);
    expect(bosFat7.fatigueRank).toBe(1);
    expect(bosFat7.alerts.some((a) => a.includes('B2B'))).toBe(true);
    expect(bosFat7.alerts.some((a) => a.includes('3-en-4'))).toBe(true);
    expect(bosFat7.alerts.some((a) => a.includes('4-en-6'))).toBe(true);
    expect(bosFat7.alerts.some((a) => a.includes('Gira ×4'))).toBe(true);

    // Matchup rest advantage on Dec 16: BOS is on a Road B2B (0d), CLE is rested
    const matchup = buildMatchupScheduleRestContext('BOS', 'CLE', '2026-12-16', report);
    expect(matchup.away.isB2B).toBe(true);
    expect(matchup.away.isRoadB2B).toBe(true);
    expect(matchup.away.roadTripIndex).toBe(2);
    expect(matchup.away.roadTripLength).toBe(4);
    expect(matchup.restAdvantageAbbr).toBe('CLE');
    expect(matchup.restAdvantageDays).toBeGreaterThanOrEqual(1);
  });

  it('handles completed / historical seasons with 0 future games safely without NaN', () => {
    const teams: TeamSummary[] = [
      makeTeam('BOS', 55, 27, 8.2, [makePlayedGame('g1', '2026-04-01', 'WAS', true, 'W')]),
      makeTeam('WAS', 20, 62, -9.4, [makePlayedGame('g1', '2026-04-01', 'BOS', false, 'L')]),
    ];

    const report = buildScheduleSosFatigueReport(teams, {
      seasonLabel: '2025-26',
      referenceDateIso: '2026-05-01',
    });

    expect(report.hasFutureSchedule).toBe(false);
    expect(report.teamsByAbbr.BOS.futureSosRest.gamesCount).toBe(0);
    expect(report.teamsByAbbr.BOS.futureSosRest.rank).toBeNull();
    expect(Number.isNaN(report.teamsByAbbr.BOS.deltaSosRest)).toBe(false);
    expect(report.teamsByAbbr.BOS.fatigueByWindow[14].fatigueScore).toBe(0);
  });

  it('registers sos_fatigue submenu in SECTION_SUBMENUS_CATALOG.standings', () => {
    const standingsSubs = SECTION_SUBMENUS_CATALOG.standings || [];
    expect(standingsSubs.some((s) => s.id === 'sos_fatigue')).toBe(true);
  });
});
