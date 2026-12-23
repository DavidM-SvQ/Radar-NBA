import { describe, expect, it } from 'vitest';
import type {
  MilestoneNotificationItem,
  PlayerSummary,
  ScoreboardGame,
} from '../src/types/nba';
import {
  DEFAULT_BROWSER_NOTIFICATIONS_PREFS,
  evaluateBrowserNotificationCandidates,
  isWithinQuietHours,
  normalizeBrowserNotificationsPrefs,
} from '../src/utils/browserNotificationsEngine';
import { createEmptyGamesStorageState } from '../src/utils/gamesStorage';
import type { ScoutingRule } from '../src/utils/scoutingRulesEngine';

function makeMockPlayer(id: string, name: string, teamAbbr: string, ptsSeries: number[]): PlayerSummary {
  return {
    id,
    name,
    teamId: teamAbbr,
    teamAbbr,
    teamName: teamAbbr,
    position: 'G',
    jersey: '1',
    gamesPlayed: ptsSeries.length,
    ptsAvg: ptsSeries.reduce((a, b) => a + b, 0) / Math.max(1, ptsSeries.length),
    rebAvg: 5,
    astAvg: 6,
    stlAvg: 1,
    blkAvg: 0.5,
    tovAvg: 2,
    minAvg: 34,
    fgPct: 48,
    fg3Pct: 38,
    ftPct: 85,
    tsPct: 60,
    efgPct: 55,
    fg3mAvg: 3,
    gmScAvg: 20,
    plusMinusAvg: 4,
    games: ptsSeries.map((pts, idx) => ({
      eventId: `ev-${id}-${idx}`,
      date: `2026-12-${String(10 + idx).padStart(2, '0')}`,
      opponentAbbr: 'BOS',
      isHome: idx % 2 === 0,
      result: 'W',
      minutes: 34,
      points: pts,
      rebounds: 5,
      assists: 6,
      steals: 1,
      blocks: 0,
      turnovers: 2,
      fgm: 10,
      fga: 20,
      fg3m: 3,
      fg3a: 8,
      ftm: 4,
      fta: 5,
      plusMinus: 6,
      gameScore: 22,
    })),
  } as unknown as PlayerSummary;
}

describe('Fase 45 — Notificaciones en Navegador (Web Notifications API)', () => {
  it('normalizeBrowserNotificationsPrefs aplica valores por defecto y acota horas inválidas', () => {
    const defaults = normalizeBrowserNotificationsPrefs(undefined);
    expect(defaults).toEqual(DEFAULT_BROWSER_NOTIFICATIONS_PREFS);
    expect(defaults.masterEnabled).toBe(false);

    const sanitized = normalizeBrowserNotificationsPrefs({
      masterEnabled: true,
      gamesReminderHour: 99,
      quietHoursStart: -5,
      milestonesMinSeverity: 'invalid' as unknown as 'high',
    });
    expect(sanitized.masterEnabled).toBe(true);
    expect(sanitized.gamesReminderHour).toBe(23);
    expect(sanitized.quietHoursStart).toBe(0);
    expect(sanitized.milestonesMinSeverity).toBe('high');
  });

  it('isWithinQuietHours maneja franjas nocturnas (23→08) y diurnas (14→17)', () => {
    expect(isWithinQuietHours(23, true, 23, 8)).toBe(true);
    expect(isWithinQuietHours(3, true, 23, 8)).toBe(true);
    expect(isWithinQuietHours(8, true, 23, 8)).toBe(false);
    expect(isWithinQuietHours(19, true, 23, 8)).toBe(false);

    expect(isWithinQuietHours(15, true, 14, 17)).toBe(true);
    expect(isWithinQuietHours(17, true, 14, 17)).toBe(false);
    expect(isWithinQuietHours(3, false, 23, 8)).toBe(false);
  });

  it('evaluateBrowserNotificationCandidates respeta horario silencioso y masterEnabled', () => {
    const gamesState = createEmptyGamesStorageState();
    const quietDate = new Date(2026, 11, 21, 2, 30); // 02:30 local

    const blockedByQuiet = evaluateBrowserNotificationCandidates({
      prefs: { ...DEFAULT_BROWSER_NOTIFICATIONS_PREFS, masterEnabled: true },
      sentLedger: {},
      now: quietDate,
      gamesEnabled: true,
      gamesState,
      todayGamesIso: '2026-12-21',
      scoutingRules: [],
      players: [],
      teams: [],
      watchlistIds: new Set(),
      milestoneItems: [],
      scoreboard: [],
    });
    expect(blockedByQuiet).toEqual([]);

    const disabledMaster = evaluateBrowserNotificationCandidates({
      prefs: { ...DEFAULT_BROWSER_NOTIFICATIONS_PREFS, masterEnabled: false },
      sentLedger: {},
      now: new Date(2026, 11, 21, 20, 0),
      gamesEnabled: true,
      gamesState,
      todayGamesIso: '2026-12-21',
      scoutingRules: [],
      players: [],
      teams: [],
      watchlistIds: new Set(),
      milestoneItems: [],
      scoreboard: [],
    });
    expect(disabledMaster).toEqual([]);
  });

  it('genera recordatorio diario de Juegos NBA a partir de la hora elegida y deduplica por fecha', () => {
    const gamesState = createEmptyGamesStorageState();
    const basePrefs = {
      ...DEFAULT_BROWSER_NOTIFICATIONS_PREFS,
      masterEnabled: true,
      gamesReminderHour: 19,
      scoutingRulesAlerts: false,
      milestoneAlerts: false,
      newGamedayReady: false,
    };

    // Before reminder hour -> no notification
    const early = evaluateBrowserNotificationCandidates({
      prefs: basePrefs,
      sentLedger: {},
      now: new Date(2026, 11, 21, 17, 0),
      gamesEnabled: true,
      gamesState,
      todayGamesIso: '2026-12-21',
      scoutingRules: [],
      players: [],
      teams: [],
      watchlistIds: new Set(),
      milestoneItems: [],
      scoreboard: [],
    });
    expect(early).toHaveLength(0);

    // At 20:00 -> fires daily games reminder
    const evening = evaluateBrowserNotificationCandidates({
      prefs: basePrefs,
      sentLedger: {},
      now: new Date(2026, 11, 21, 20, 0),
      gamesEnabled: true,
      gamesState,
      todayGamesIso: '2026-12-21',
      scoutingRules: [],
      players: [],
      teams: [],
      watchlistIds: new Set(),
      milestoneItems: [],
      scoreboard: [],
    });
    expect(evening).toHaveLength(1);
    expect(evening[0].channel).toBe('daily_games');
    expect(evening[0].target.section).toBe('games');

    // Already sent today -> deduplicated
    const alreadySent = evaluateBrowserNotificationCandidates({
      prefs: basePrefs,
      sentLedger: { 'daily_games:2026-12-21': Date.now() },
      now: new Date(2026, 11, 21, 21, 0),
      gamesEnabled: true,
      gamesState,
      todayGamesIso: '2026-12-21',
      scoutingRules: [],
      players: [],
      teams: [],
      watchlistIds: new Set(),
      milestoneItems: [],
      scoreboard: [],
    });
    expect(alreadySent).toHaveLength(0);
  });

  it('agrupa alertas de Reglas de Scouting y filtra hitos por severidad y favoritos de Mi NBA', () => {
    const p1 = makeMockPlayer('101', 'Luka Doncic', 'LAL', [32, 35, 38]);
    const p2 = makeMockPlayer('202', 'Shai Gilgeous-Alexander', 'OKC', [31, 33, 36]);

    const rule: ScoutingRule = {
      id: 'rule-pts-30',
      name: '30+ PTS en racha (3 PJ)',
      enabled: true,
      entityType: 'player',
      scope: 'all',
      conditionType: 'streak',
      metric: 'points',
      comparator: 'gte',
      threshold: 30,
      windowSize: 5,
      streakLength: 3,
      createdAt: 1,
    };

    const milestones: MilestoneNotificationItem[] = [
      {
        id: 'ms-epic-fav',
        category: 'scoring',
        severity: 'epic',
        title: '50 puntos en victoria clave',
        detail: '50 PTS · 10 AST',
        badgeText: '50+ PTS',
        date: '2026-12-20',
        entityType: 'player',
        entityId: '101',
        entityName: 'Luka Doncic',
        teamAbbr: 'LAL',
      },
      {
        id: 'ms-info-other',
        category: 'scoring',
        severity: 'info',
        title: 'Buena actuación',
        detail: '20 PTS',
        badgeText: '20 PTS',
        date: '2026-12-20',
        entityType: 'player',
        entityId: '999',
        entityName: 'Otro Jugador',
        teamAbbr: 'MIA',
      },
    ];

    const scoreboard: ScoreboardGame[] = [
      {
        id: 'g1',
        date: '2026-12-20',
        awayAbbr: 'LAL',
        homeAbbr: 'BOS',
        awayScore: 118,
        homeScore: 112,
        isCompleted: true,
      } as ScoreboardGame,
    ];

    const results = evaluateBrowserNotificationCandidates({
      prefs: {
        ...DEFAULT_BROWSER_NOTIFICATIONS_PREFS,
        masterEnabled: true,
        dailyGamesReminder: false,
        scoutingRulesAlerts: true,
        milestoneAlerts: true,
        milestonesOnlyFavorites: true,
        milestonesMinSeverity: 'epic',
        newGamedayReady: true,
      },
      sentLedger: {},
      now: new Date(2026, 11, 21, 12, 0),
      gamesEnabled: true,
      gamesState: createEmptyGamesStorageState(),
      scoutingRules: [rule],
      players: [p1, p2],
      teams: [],
      watchlistIds: new Set(['player:101']),
      milestoneItems: milestones,
      scoreboard,
      maxPerCycle: 3,
    });

    expect(results).toHaveLength(3);
    // 1. Grouped scouting rules alert covering both players
    expect(results[0].channel).toBe('scouting_rules');
    expect(results[0].coveredKeys).toHaveLength(2);
    // 2. Only the epic favorite milestone passes filter
    expect(results[1].channel).toBe('milestones');
    expect(results[1].dedupeKey).toBe('milestone:ms-epic-fav');
    // 3. New consolidated gameday
    expect(results[2].channel).toBe('new_gameday');
    expect(results[2].target.dateIso).toBe('2026-12-20');
  });
});
