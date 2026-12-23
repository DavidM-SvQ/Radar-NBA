import { describe, expect, it } from 'vitest';
import {
  buildGameTimelineAnalysis,
  computeHomeWinProbability,
  parseClockToRemainingSec,
} from '../src/utils/gameTimelineEngine';
import type { GameOfficialReportData, GameShotMapPayload } from '../src/types/nba';

function makeMockReport(): GameOfficialReportData {
  return {
    eventId: '0022600123',
    date: '2026-12-20',
    gameDate: '2026-12-20',
    seasonLabel: '2026-27',
    pasoBTitle: 'BOS 114 - 110 LAL',
    arenaName: 'Crypto.com Arena',
    arenaCity: 'Los Angeles',
    attendance: 18997,
    attendanceFormatted: '18.997 espectadores',
    durationMinutes: 142,
    officials: ['Scott Foster'],
    isOvertime: false,
    overtimeCount: 0,
    decisivePeriodLabel: '4Q',
    leadChanges: 11,
    timesTied: 8,
    largestLeadAway: 12,
    largestLeadHome: 9,
    periods: [
      { period: 1, label: '1Q', isOvertime: false, awayScore: 28, homeScore: 30 },
      { period: 2, label: '2Q', isOvertime: false, awayScore: 24, homeScore: 28 },
      { period: 3, label: '3Q', isOvertime: false, awayScore: 34, homeScore: 22 },
      { period: 4, label: '4Q', isOvertime: false, awayScore: 28, homeScore: 30 },
    ],
    away: {
      teamId: '1610612738',
      abbr: 'BOS',
      name: 'Boston Celtics',
      shortName: 'Celtics',
      score: 114,
      isWinner: true,
      recordAfter: '22-6',
      totals: { offRtg: 118.2, efgPct: 56.1 },
      players: [],
    },
    home: {
      teamId: '1610612747',
      abbr: 'LAL',
      name: 'Los Angeles Lakers',
      shortName: 'Lakers',
      score: 110,
      isWinner: false,
      recordAfter: '18-10',
      totals: { offRtg: 114.0, efgPct: 52.8 },
      players: [],
    },
  } as unknown as GameOfficialReportData;
}

describe('gameTimelineEngine', () => {
  it('parses NBA ISO and MM:SS clock formats accurately', () => {
    expect(parseClockToRemainingSec('PT11M30.00S', 1)).toBe(690);
    expect(parseClockToRemainingSec('04:15', 4)).toBe(255);
    expect(parseClockToRemainingSec('0:08.5', 4)).toBeCloseTo(8.5, 1);
  });

  it('computes calibrated Stern NBA win probability bounds and end-of-game certainty', () => {
    expect(computeHomeWinProbability(0, 0, 2880)).toBeGreaterThan(50);
    expect(computeHomeWinProbability(15, 2700, 2880)).toBeGreaterThan(95);
    expect(computeHomeWinProbability(-12, 2700, 2880)).toBeLessThan(5);
    expect(computeHomeWinProbability(4, 2880, 2880)).toBe(100);
    expect(computeHomeWinProbability(-4, 2880, 2880)).toBe(0);
  });

  it('reconstructs calibrated score progression, scoring runs, and high emotion index from shot data', () => {
    const report = makeMockReport();
    const shotMap = {
      eventId: '0022600123',
      shots: [
        // 3Q BOS 14-0 burst
        { xFt: 0, yFt: 25, zoneId: 'aboveBreak3', made: true, ptsValue: 3, teamAbbr: 'BOS', playerId: '1628369', playerName: 'Jayson Tatum', period: 3, clock: '10:30', distanceFt: 26, shotTypeEs: 'Triple' },
        { xFt: 2, yFt: 4, zoneId: 'restrictedArea', made: true, ptsValue: 2, teamAbbr: 'BOS', playerId: '1627759', playerName: 'Jaylen Brown', period: 3, clock: '09:40', distanceFt: 2, shotTypeEs: 'Bandeja' },
        { xFt: -22, yFt: 5, zoneId: 'leftCorner3', made: true, ptsValue: 3, teamAbbr: 'BOS', playerId: '1628369', playerName: 'Jayson Tatum', period: 3, clock: '08:50', distanceFt: 23, shotTypeEs: 'Triple' },
        { xFt: 22, yFt: 5, zoneId: 'rightCorner3', made: true, ptsValue: 3, teamAbbr: 'BOS', playerId: '1628401', playerName: 'Derrick White', period: 3, clock: '07:55', distanceFt: 23, shotTypeEs: 'Triple' },
        { xFt: 0, yFt: 25, zoneId: 'aboveBreak3', made: true, ptsValue: 3, teamAbbr: 'BOS', playerId: '1628369', playerName: 'Jayson Tatum', period: 3, clock: '07:10', distanceFt: 25, shotTypeEs: 'Triple' },
        // Late 4Q clutch shot
        { xFt: 0, yFt: 26, zoneId: 'aboveBreak3', made: true, ptsValue: 3, teamAbbr: 'BOS', playerId: '1628369', playerName: 'Jayson Tatum', period: 4, clock: '00:28', distanceFt: 26, shotTypeEs: 'Triple', isClutch: true },
      ],
    } as unknown as GameShotMapPayload;

    const analysis = buildGameTimelineAnalysis(report, shotMap);
    expect(analysis.hasShotData).toBe(true);
    expect(analysis.points[0].awayScore).toBe(0);
    expect(analysis.points[0].homeScore).toBe(0);
    const last = analysis.points[analysis.points.length - 1];
    expect(last.awayScore).toBe(114);
    expect(last.homeScore).toBe(110);
    expect(analysis.runs.length).toBeGreaterThanOrEqual(1);
    expect(analysis.runs.some((r) => r.teamAbbr === 'BOS' && r.netSwing >= 8)).toBe(true);
    expect(analysis.emotionIndex).toBeGreaterThanOrEqual(55);
  });

  it('gracefully falls back to quarter linescores when shotMap is null', () => {
    const report = makeMockReport();
    const analysis = buildGameTimelineAnalysis(report, null);
    expect(analysis.hasShotData).toBe(false);
    expect(analysis.points.length).toBeGreaterThanOrEqual(5);
    const last = analysis.points[analysis.points.length - 1];
    expect(last.awayScore).toBe(114);
    expect(last.homeScore).toBe(110);
  });
});
