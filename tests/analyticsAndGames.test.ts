import { describe, expect, it } from 'vitest';
import type { PlayerGameLog, PlayerSummary, ScoreboardGame, TeamSummary } from '../src/types/nba';
import {
  computePlayerTakeaways,
  formatSigned,
  mean,
  normalizeSearchText,
  round1,
  stdDev,
} from '../src/utils/analytics';
import { createEmptyGamesStorageState } from '../src/utils/gamesStorage';
import { settlePendingQuinielaSlips } from '../src/utils/quinielaEngine';
import {
  SPECIAL_EVENTS_CATALOG,
  detectAutoSpecialEvent,
  resolveActiveSpecialEvent,
} from '../src/utils/specialEventsTheme';

describe('analytics core helpers', () => {
  it('computes mean, stdDev, rounding, signed formatting, and accent-stripped search text', () => {
    expect(mean([10, 20, 30])).toBe(20);
    expect(mean([])).toBe(0);
    expect(round1(stdDev([10, 20, 30]))).toBe(8.2);
    expect(formatSigned(3.45)).toBe('+3.5');
    expect(formatSigned(-2.14)).toBe('-2.1');
    expect(normalizeSearchText('Nikola Jokić — Dončić')).toBe('nikola jokic — doncic');
  });

  it('produces contextual takeaways for role expansion and home/away splits', () => {
    const games = Array.from({ length: 10 }, (_, idx) => {
      const recent = idx < 3;
      const isHome = idx % 2 === 0;
      return {
        eventId: `g-${idx}`,
        date: `2026-12-${String(10 - idx).padStart(2, '0')}`,
        opponentAbbr: 'MIA',
        opponentName: 'Miami Heat',
        isHome,
        result: 'W',
        minutes: recent ? 38 : 26,
        points: isHome ? 28 : 19,
        rebounds: 7,
        oreb: 1,
        dreb: 6,
        assists: 5,
        steals: 1,
        blocks: 1,
        stocks: 2,
        turnovers: 2,
        fouls: 2,
        plusMinus: 6,
        fgm: 9,
        fga: recent ? 20 : 13,
        fg3m: 3,
        fg3a: 7,
        ftm: 3,
        fta: 4,
        tsPct: 61,
        efgPct: 56,
        usgEst: recent ? 32 : 21,
        gameScore: 19,
        restDays: 1,
        isBackToBack: false,
        seasonLabel: '2026-27',
      };
    }) as unknown as PlayerGameLog[];

    const player = {
      id: 'p-takeaway',
      name: 'Breakout Wing',
      games,
    } as PlayerSummary;

    const takeaways = computePlayerTakeaways(player, 3);
    expect(takeaways.some((t) => t.includes('Cambio estructural de rol (expansión)'))).toBe(true);
    expect(takeaways.some((t) => t.includes('Factor cancha marcado'))).toBe(true);
  });
});

describe('specialEventsTheme calendar detection', () => {
  it('detects official NBA special event windows in Eastern Time', () => {
    expect(detectAutoSpecialEvent('2026-12-09')).toBeNull();
    expect(detectAutoSpecialEvent('2026-12-10')).toBe('nba_cup');
    expect(detectAutoSpecialEvent('2026-12-11')).toBe('nba_cup');
    expect(detectAutoSpecialEvent('2026-12-12')).toBe('nba_cup');
    expect(detectAutoSpecialEvent('2026-12-13')).toBeNull();

    expect(detectAutoSpecialEvent('2027-04-20')).toBe('playoffs');
    expect(detectAutoSpecialEvent('2027-05-24')).toBe('conf_finals');
    expect(detectAutoSpecialEvent('2027-06-12')).toBe('nba_finals');
    expect(detectAutoSpecialEvent('2027-07-04')).toBeNull();
  });

  it('respects manual overrides and off mode, and keeps public banners free of Fantasy copy', () => {
    expect(resolveActiveSpecialEvent('off', '2026-12-11')).toBeNull();
    expect(resolveActiveSpecialEvent('nba_finals', '2026-11-10')).toBe('nba_finals');
    expect(resolveActiveSpecialEvent('auto', '2026-12-11')).toBe('nba_cup');

    for (const meta of Object.values(SPECIAL_EVENTS_CATALOG)) {
      const combined = `${meta.shortLabel} ${meta.title} ${meta.subtitle}`.toLowerCase();
      expect(combined).not.toContain('fantasy');
    }
  });
});

describe('quinielaEngine idempotent settlement', () => {
  it('settles finished slips with key-game bonus and stays idempotent on repeat runs', () => {
    const state = createEmptyGamesStorageState();
    state.quinielaByDate['2026-12-10'] = {
      dateIso: '2026-12-10',
      picks: {
        '0022600501': 'BOS', // key game -> hit (+3 pts: 1 + 2 bonus)
        '0022600502': 'LAL', // miss (+0 pts)
      },
      keyGameId: '0022600501',
      keyGameBonus: 2,
      games: [
        {
          gameId: '0022600501',
          awayAbbr: 'NYK',
          homeAbbr: 'BOS',
          isKeyGame: true,
          tipoffEs: '01:30',
          favoriteAbbr: 'BOS',
          homeWinProb: 62,
        },
        {
          gameId: '0022600502',
          awayAbbr: 'LAL',
          homeAbbr: 'DEN',
          isKeyGame: false,
          tipoffEs: '03:00',
          favoriteAbbr: 'DEN',
          homeWinProb: 58,
        },
      ],
      savedAt: 1700000000000,
      settled: false,
    };

    const scoreboard: ScoreboardGame[] = [
      {
        id: '0022600501',
        date: '2026-12-10',
        awayAbbr: 'NYK',
        homeAbbr: 'BOS',
        awayScore: 102,
        homeScore: 114,
        isCompleted: true,
      } as ScoreboardGame,
      {
        id: '0022600502',
        date: '2026-12-10',
        awayAbbr: 'LAL',
        homeAbbr: 'DEN',
        awayScore: 109,
        homeScore: 118,
        isCompleted: true,
      } as ScoreboardGame,
    ];

    const teams: TeamSummary[] = [];
    const firstPass = settlePendingQuinielaSlips(state, teams, scoreboard);
    expect(firstPass.settledNow).toBe(1);

    const settledSlip = firstPass.nextState.quinielaByDate['2026-12-10'];
    expect(settledSlip.settled).toBe(true);
    expect(settledSlip.correctCount).toBe(1);
    expect(settledSlip.pointsEarned).toBe(3);
    expect(settledSlip.keyGameHit).toBe(true);
    expect(firstPass.nextState.quinielaStats.slipsSettled).toBe(1);
    expect(firstPass.nextState.quinielaStats.totalPoints).toBe(3);

    // Running settlement again must be a pure no-op
    const secondPass = settlePendingQuinielaSlips(firstPass.nextState, teams, scoreboard);
    expect(secondPass.settledNow).toBe(0);
    expect(secondPass.nextState.quinielaStats.totalPoints).toBe(3);
  });
});
