import { describe, expect, it } from 'vitest';
import type {
  PlayerGameLog,
  PlayerSummary,
  TeamGameLog,
  TeamSummary,
} from '../src/types/nba';
import {
  SCOUTING_RULE_PRESETS,
  evaluateScoutingRules,
  formatScoutingRuleFormula,
  getMetricsForEntityAndCondition,
  parseImportedScoutingRulesJson,
  serializeScoutingRulesJson,
  type ScoutingRule,
} from '../src/utils/scoutingRulesEngine';

function makePlayerGame(
  date: string,
  overrides: Partial<PlayerGameLog> = {}
): PlayerGameLog {
  return {
    eventId: `ev_${date}`,
    date,
    seasonLabel: '2026-27',
    opponentAbbr: 'BOS',
    isHome: true,
    result: 'W',
    minutes: 32,
    points: 20,
    rebounds: 6,
    assists: 5,
    steals: 1,
    blocks: 1,
    turnovers: 2,
    fgm: 8,
    fga: 15,
    fg3m: 2,
    fg3a: 5,
    ftm: 2,
    fta: 2,
    gameScore: 18,
    tsPct: 63,
    pra: 31,
    stocks: 2,
    ...overrides,
  } as unknown as PlayerGameLog;
}

function makePlayer(
  id: string,
  name: string,
  teamAbbr: string,
  games: PlayerGameLog[]
): PlayerSummary {
  return {
    id,
    name,
    teamId: teamAbbr,
    teamAbbr,
    teamName: teamAbbr,
    position: 'G',
    gamesPlayed: games.length,
    ptsAvg: 20,
    rebAvg: 6,
    astAvg: 5,
    minutesAvg: 30,
    games,
  } as unknown as PlayerSummary;
}

function makeTeamGame(
  date: string,
  overrides: Partial<TeamGameLog> = {}
): TeamGameLog {
  return {
    eventId: `tev_${date}`,
    date,
    opponentAbbr: 'LAL',
    isHome: true,
    result: 'W',
    pointsFor: 118,
    pointsAgainst: 108,
    offRtg: 118,
    defRtg: 108,
    netRtg: 10,
    poss: 100,
    fga: 88,
    oreb: 10,
    tov: 12,
    fta: 20,
    ...overrides,
  } as unknown as TeamGameLog;
}

function makeTeam(
  id: string,
  abbreviation: string,
  name: string,
  games: TeamGameLog[]
): TeamSummary {
  const wins = games.filter((g) => g.result === 'W').length;
  const losses = games.length - wins;
  return {
    id,
    abbreviation,
    name,
    conference: 'East',
    division: 'Atlantic',
    wins,
    losses,
    games,
  } as unknown as TeamSummary;
}

function makeRule(overrides: Partial<ScoutingRule>): ScoutingRule {
  return {
    id: 'r1',
    name: 'Test rule',
    enabled: true,
    entityType: 'player',
    scope: 'watchlist',
    conditionType: 'streak',
    metric: 'minutes',
    comparator: 'gte',
    threshold: 30,
    windowSize: 5,
    streakLength: 3,
    createdAt: 1700000000000,
    ...overrides,
  };
}

describe('Fase 43A — Scouting Rules Engine', () => {
  it('detects player consecutive streaks while ignoring 0-minute DNPs', () => {
    const p1 = makePlayer('p1', 'Jalen Breakout', 'OKC', [
      makePlayerGame('2026-12-18', { minutes: 0, points: 0 }), // DNP ignored
      makePlayerGame('2026-12-16', { minutes: 34 }),
      makePlayerGame('2026-12-14', { minutes: 32 }),
      makePlayerGame('2026-12-12', { minutes: 31 }),
      makePlayerGame('2026-12-10', { minutes: 24 }),
    ]);

    const p2 = makePlayer('p2', 'Cold Bench', 'OKC', [
      makePlayerGame('2026-12-16', { minutes: 33 }),
      makePlayerGame('2026-12-14', { minutes: 25 }),
      makePlayerGame('2026-12-12', { minutes: 34 }),
    ]);

    const rule = makeRule({
      conditionType: 'streak',
      metric: 'minutes',
      threshold: 30,
      streakLength: 3,
      scope: 'watchlist',
    });

    const matches = evaluateScoutingRules({
      rules: [rule],
      players: [p1, p2],
      teams: [],
      watchlistIds: new Set(['player:p1', 'player:p2']),
    });

    expect(matches).toHaveLength(1);
    expect(matches[0].entityId).toBe('p1');
    expect(matches[0].headline).toContain('3 PJ seguidos');
    expect(matches[0].isInWatchlist).toBe(true);
  });

  it('computes volume-weighted TS% window averages and guards against low-FGA noise', () => {
    const hotShooter = makePlayer('p-hot', 'Efficient Star', 'DEN', [
      makePlayerGame('2026-12-18', { points: 28, fga: 15, fta: 6 }),
      makePlayerGame('2026-12-16', { points: 26, fga: 14, fta: 5 }),
      makePlayerGame('2026-12-14', { points: 24, fga: 14, fta: 4 }),
      makePlayerGame('2026-12-12', { points: 25, fga: 15, fta: 4 }),
      makePlayerGame('2026-12-10', { points: 27, fga: 15, fta: 6 }),
    ]);

    const lowVolumeFluke = makePlayer('p-fluke', 'Two Shot Guy', 'DEN', [
      makePlayerGame('2026-12-18', { points: 3, fga: 1, fta: 0 }),
      makePlayerGame('2026-12-16', { points: 3, fga: 1, fta: 0 }),
      makePlayerGame('2026-12-14', { points: 3, fga: 1, fta: 0 }),
      makePlayerGame('2026-12-12', { points: 2, fga: 1, fta: 0 }),
      makePlayerGame('2026-12-10', { points: 2, fga: 1, fta: 0 }),
    ]);

    const rule = makeRule({
      scope: 'all',
      conditionType: 'windowAvg',
      metric: 'tsPct',
      threshold: 65,
      windowSize: 5,
    });

    const matches = evaluateScoutingRules({
      rules: [rule],
      players: [hotShooter, lowVolumeFluke],
      teams: [],
      watchlistIds: new Set(),
    });

    expect(matches).toHaveLength(1);
    expect(matches[0].entityId).toBe('p-hot');
    expect(matches[0].value).toBeGreaterThanOrEqual(65);
  });

  it('evaluates roleDelta (+MIN in L5 vs season) and enforces minimum sample size', () => {
    const surging = makePlayer('p-surge', 'Rising Sixth Man', 'BOS', [
      // Last 5 games: ~35 min
      makePlayerGame('2026-12-18', { minutes: 36 }),
      makePlayerGame('2026-12-16', { minutes: 35 }),
      makePlayerGame('2026-12-14', { minutes: 34 }),
      makePlayerGame('2026-12-12', { minutes: 35 }),
      makePlayerGame('2026-12-10', { minutes: 35 }),
      // Earlier 5 games: ~18 min (season avg ~26.5 -> delta +8.5)
      makePlayerGame('2026-12-08', { minutes: 18 }),
      makePlayerGame('2026-12-06', { minutes: 18 }),
      makePlayerGame('2026-12-04', { minutes: 18 }),
      makePlayerGame('2026-12-02', { minutes: 18 }),
      makePlayerGame('2026-11-30', { minutes: 18 }),
    ]);

    const tinySample = makePlayer('p-tiny', 'Tiny Sample', 'BOS', [
      makePlayerGame('2026-12-18', { minutes: 38 }),
      makePlayerGame('2026-12-16', { minutes: 36 }),
      makePlayerGame('2026-12-14', { minutes: 12 }),
    ]);

    const rule = makeRule({
      scope: 'all',
      conditionType: 'roleDelta',
      metric: 'minutes',
      threshold: 5,
      windowSize: 5,
    });

    const matches = evaluateScoutingRules({
      rules: [rule],
      players: [surging, tinySample],
      teams: [],
      watchlistIds: new Set(),
    });

    expect(matches).toHaveLength(1);
    expect(matches[0].entityId).toBe('p-surge');
    expect(matches[0].deltaValue).toBeCloseTo(8.5, 1);
  });

  it('evaluates team lossStreak, winStreak, and NetRtg windowAvg + specific scope', () => {
    const slumpingTeam = makeTeam('BOS', 'BOS', 'Boston Celtics', [
      makeTeamGame('2026-12-18', { result: 'L', pointsFor: 100, pointsAgainst: 112 }),
      makeTeamGame('2026-12-16', { result: 'L', pointsFor: 98, pointsAgainst: 109 }),
      makeTeamGame('2026-12-14', { result: 'L', pointsFor: 102, pointsAgainst: 110 }),
      makeTeamGame('2026-12-12', { result: 'W', pointsFor: 122, pointsAgainst: 105 }),
    ]);

    const surgingTeam = makeTeam('OKC', 'OKC', 'Oklahoma City Thunder', [
      makeTeamGame('2026-12-18', { result: 'W', pointsFor: 124, pointsAgainst: 104, poss: 100 }),
      makeTeamGame('2026-12-16', { result: 'W', pointsFor: 122, pointsAgainst: 106, poss: 100 }),
      makeTeamGame('2026-12-14', { result: 'W', pointsFor: 120, pointsAgainst: 108, poss: 100 }),
      makeTeamGame('2026-12-12', { result: 'W', pointsFor: 118, pointsAgainst: 104, poss: 100 }),
      makeTeamGame('2026-12-10', { result: 'W', pointsFor: 126, pointsAgainst: 110, poss: 100 }),
    ]);

    const lossRule = makeRule({
      id: 't-loss',
      entityType: 'team',
      scope: 'watchlist',
      conditionType: 'streak',
      metric: 'lossStreak',
      threshold: 2,
      streakLength: 2,
    });

    const netRtgRule = makeRule({
      id: 't-net',
      entityType: 'team',
      scope: 'specific',
      targetEntityId: 'OKC',
      targetEntityLabel: 'Oklahoma City Thunder',
      conditionType: 'windowAvg',
      metric: 'netRtg',
      threshold: 10,
      windowSize: 5,
    });

    const matches = evaluateScoutingRules({
      rules: [lossRule, netRtgRule],
      players: [],
      teams: [slumpingTeam, surgingTeam],
      watchlistIds: new Set(['team:BOS']),
    });

    expect(matches).toHaveLength(2);
    const bosHit = matches.find((m) => m.entityId === 'BOS');
    const okcHit = matches.find((m) => m.entityId === 'OKC');
    expect(bosHit?.value).toBe(3);
    expect(bosHit?.headline).toContain('3 derrotas seguidas');
    expect(okcHit?.value).toBeGreaterThanOrEqual(15);
  });

  it('ignores paused rules and orders watchlist matches ahead of league-wide hits', () => {
    const watched = makePlayer('p-watch', 'Watched Player', 'LAL', [
      makePlayerGame('2026-12-18', { points: 25 }),
      makePlayerGame('2026-12-16', { points: 26 }),
      makePlayerGame('2026-12-14', { points: 25 }),
    ]);
    const unwatched = makePlayer('p-other', 'Other Star', 'MIA', [
      makePlayerGame('2026-12-18', { points: 40 }),
      makePlayerGame('2026-12-16', { points: 42 }),
      makePlayerGame('2026-12-14', { points: 41 }),
    ]);

    const activeRule = makeRule({
      id: 'r-active',
      enabled: true,
      scope: 'all',
      conditionType: 'windowAvg',
      metric: 'points',
      threshold: 20,
      windowSize: 3,
    });
    const pausedRule = makeRule({
      id: 'r-paused',
      enabled: false,
      scope: 'all',
      conditionType: 'windowAvg',
      metric: 'points',
      threshold: 10,
      windowSize: 3,
    });

    const matches = evaluateScoutingRules({
      rules: [activeRule, pausedRule],
      players: [unwatched, watched],
      teams: [],
      watchlistIds: new Set(['player:p-watch']),
    });

    expect(matches).toHaveLength(2);
    expect(matches[0].entityId).toBe('p-watch');
    expect(matches[1].entityId).toBe('p-other');
  });

  it('formats formulas and safely serializes / imports JSON backups', () => {
    const sampleRules: ScoutingRule[] = SCOUTING_RULE_PRESETS.slice(0, 3).map(
      (p, idx) => ({
        ...p.rule,
        id: `test_${idx}`,
        createdAt: 1700000000000 + idx,
      })
    );

    const formula = formatScoutingRuleFormula(sampleRules[0]);
    expect(formula).toContain('Jugadores de Mi NBA');
    expect(formula).toContain('MIN');

    const json = serializeScoutingRulesJson(sampleRules);
    const restored = parseImportedScoutingRulesJson(json);
    expect(restored).toHaveLength(3);
    expect(restored[0].metric).toBe(sampleRules[0].metric);

    expect(() => parseImportedScoutingRulesJson('{"rules": []}')).toThrow();
    expect(() => parseImportedScoutingRulesJson('{"invalid": true}')).toThrow();

    expect(getMetricsForEntityAndCondition('team', 'streak').some((m) => m.key === 'lossStreak')).toBe(true);
    expect(getMetricsForEntityAndCondition('team', 'windowAvg').some((m) => m.key === 'lossStreak')).toBe(false);
  });
});
