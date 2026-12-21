import { describe, expect, it } from 'vitest';
import type {
  DraftHistoryPayload,
  LeagueContractsPayload,
  PlayerSummary,
} from '../src/types/nba';
import {
  buildBlindShotShareText,
  buildContractDraftShareText,
  buildHigherLowerShareText,
  evaluateHigherLowerChoice,
  generateContractDraftQuiz,
  generateHigherLowerRound,
  pickBlindShotTarget,
} from '../src/utils/gamesExpansionEngine';
import {
  buildDailyHubWordleShareText,
  computeGlobalHubSummary,
  createEmptyGamesStorageState,
  evaluateLocalGameBadges,
} from '../src/utils/gamesStorage';
import { buildMysteryPlayerProfile } from '../src/utils/mysteryPlayerEngine';

function makeMockPlayers(): PlayerSummary[] {
  const specs = [
    { id: '1', name: 'Shai Gilgeous-Alexander', teamAbbr: 'OKC', pos: 'PG', pts: 31.4, reb: 5.5, ast: 6.4, fg3m: 1.8, ts: 63.8, stl: 2.1, blk: 0.9, min: 34.8 },
    { id: '2', name: 'Nikola Jokic', teamAbbr: 'DEN', pos: 'C', pts: 29.2, reb: 12.6, ast: 10.1, fg3m: 1.9, ts: 65.4, stl: 1.4, blk: 0.8, min: 36.1 },
    { id: '3', name: 'Jayson Tatum', teamAbbr: 'BOS', pos: 'SF', pts: 27.5, reb: 8.6, ast: 5.5, fg3m: 3.4, ts: 60.1, stl: 1.1, blk: 0.6, min: 36.4 },
    { id: '4', name: 'Giannis Antetokounmpo', teamAbbr: 'MIL', pos: 'PF', pts: 30.8, reb: 11.9, ast: 6.2, fg3m: 0.3, ts: 62.5, stl: 1.0, blk: 1.3, min: 35.2 },
    { id: '5', name: 'Victor Wembanyama', teamAbbr: 'SAS', pos: 'C', pts: 25.1, reb: 11.1, ast: 3.8, fg3m: 2.8, ts: 59.4, stl: 1.2, blk: 3.8, min: 33.4 },
    { id: '6', name: 'Stephen Curry', teamAbbr: 'GSW', pos: 'PG', pts: 24.4, reb: 4.5, ast: 6.1, fg3m: 4.6, ts: 61.9, stl: 1.0, blk: 0.3, min: 32.1 },
    { id: '7', name: 'Anthony Edwards', teamAbbr: 'MIN', pos: 'SG', pts: 27.9, reb: 5.8, ast: 4.7, fg3m: 3.9, ts: 59.7, stl: 1.3, blk: 0.6, min: 35.9 },
    { id: '8', name: 'Luka Doncic', teamAbbr: 'LAL', pos: 'PG', pts: 28.9, reb: 8.4, ast: 8.7, fg3m: 3.5, ts: 59.8, stl: 1.5, blk: 0.5, min: 36.8 },
    { id: '9', name: 'Jalen Brunson', teamAbbr: 'NYK', pos: 'PG', pts: 26.2, reb: 3.1, ast: 7.4, fg3m: 2.5, ts: 60.4, stl: 0.9, blk: 0.2, min: 35.1 },
    { id: '10', name: 'Donovan Mitchell', teamAbbr: 'CLE', pos: 'SG', pts: 24.8, reb: 4.4, ast: 5.0, fg3m: 3.3, ts: 58.6, stl: 1.5, blk: 0.4, min: 32.7 },
    { id: '11', name: 'Austin Reaves', teamAbbr: 'LAL', pos: 'SG', pts: 18.6, reb: 4.3, ast: 5.8, fg3m: 2.4, ts: 60.8, stl: 1.0, blk: 0.3, min: 34.0 },
    { id: '12', name: 'Derrick White', teamAbbr: 'BOS', pos: 'SG', pts: 16.5, reb: 4.2, ast: 4.6, fg3m: 3.4, ts: 61.2, stl: 1.0, blk: 1.2, min: 33.2 },
  ];

  return specs.map(
    (s) =>
      ({
        id: s.id,
        name: s.name,
        teamAbbr: s.teamAbbr,
        teamName: s.teamAbbr,
        position: s.pos,
        gamesPlayed: 45,
        ptsAvg: s.pts,
        rebAvg: s.reb,
        astAvg: s.ast,
        stlAvg: s.stl,
        blkAvg: s.blk,
        fg3mAvg: s.fg3m,
        tsPct: s.ts,
        minutesAvg: s.min,
        usgPct: 26,
        games: [],
      }) as unknown as PlayerSummary
  );
}

function makeMockContractsAndDraft(): {
  contractsData: LeagueContractsPayload;
  draftData: DraftHistoryPayload;
} {
  const salaries: Record<string, number> = {
    '1': 38_300_000,
    '2': 55_200_000,
    '3': 54_100_000,
    '4': 54_100_000,
    '5': 13_400_000,
    '6': 59_600_000,
    '7': 45_500_000,
    '8': 46_000_000,
    '9': 34_900_000,
    '10': 46_400_000,
    '11': 13_900_000,
    '12': 28_100_000,
  };

  const contractsData = {
    teams: [
      {
        teamAbbr: 'NBA',
        players: Object.entries(salaries).map(([id, salary]) => ({
          playerId: id,
          name: `Player ${id}`,
          salary2027: salary,
          salaryBySeason: { '2026-27': salary },
        })),
      },
    ],
  } as unknown as LeagueContractsPayload;

  const draftData = {
    classes: [
      {
        year: 2018,
        picks: [
          { overallPick: 3, round: 1, playerId: '8', playerName: 'Luka Doncic', teamAbbr: 'ATL' },
          { overallPick: 11, round: 1, playerId: '1', playerName: 'Shai Gilgeous-Alexander', teamAbbr: 'CHA' },
          { overallPick: 33, round: 2, playerId: '9', playerName: 'Jalen Brunson', teamAbbr: 'DAL' },
        ],
      },
      {
        year: 2014,
        picks: [
          { overallPick: 41, round: 2, playerId: '2', playerName: 'Nikola Jokic', teamAbbr: 'DEN' },
        ],
      },
      {
        year: 2017,
        picks: [
          { overallPick: 3, round: 1, playerId: '3', playerName: 'Jayson Tatum', teamAbbr: 'BOS' },
          { overallPick: 13, round: 1, playerId: '10', playerName: 'Donovan Mitchell', teamAbbr: 'DEN' },
          { overallPick: 29, round: 1, playerId: '12', playerName: 'Derrick White', teamAbbr: 'SAS' },
        ],
      },
      {
        year: 2023,
        picks: [
          { overallPick: 1, round: 1, playerId: '5', playerName: 'Victor Wembanyama', teamAbbr: 'SAS' },
        ],
      },
      {
        year: 2020,
        picks: [
          { overallPick: 1, round: 1, playerId: '7', playerName: 'Anthony Edwards', teamAbbr: 'MIN' },
        ],
      },
      {
        year: 2009,
        picks: [
          { overallPick: 7, round: 1, playerId: '6', playerName: 'Stephen Curry', teamAbbr: 'GSW' },
        ],
      },
    ],
  } as unknown as DraftHistoryPayload;

  return { contractsData, draftData };
}

describe('Phase 41 — Games Expansion Engines', () => {
  const players = makeMockPlayers();
  const { contractsData, draftData } = makeMockContractsAndDraft();

  it('generates deterministic 5-question Contract/Draft quizzes with valid options and Wordle share text', () => {
    const q1 = generateContractDraftQuiz({
      players,
      contractsData,
      draftData,
      seedKey: 'daily:2026-12-18',
      count: 5,
    });
    const q2 = generateContractDraftQuiz({
      players,
      contractsData,
      draftData,
      seedKey: 'daily:2026-12-18',
      count: 5,
    });

    expect(q1.length).toBe(5);
    expect(q1.map((q) => q.id)).toEqual(q2.map((q) => q.id));

    for (const q of q1) {
      expect(q.options.length).toBeGreaterThanOrEqual(2);
      expect(q.correctIdx).toBeGreaterThanOrEqual(0);
      expect(q.correctIdx).toBeLessThan(q.options.length);
      expect(q.revealDetail.length).toBeGreaterThan(5);
    }

    const share = buildContractDraftShareText({
      dateIso: '2026-12-18',
      isPractice: false,
      results: [true, true, false, true, true],
    });
    expect(share).toContain('4/5 aciertos');
    expect(share).toContain('🟩🟩🟥🟩🟩');
  });

  it('picks deterministic daily Blind Shot targets and builds spoiler-free Wordle share text', () => {
    const t1 = pickBlindShotTarget({
      pool: players,
      dateIso: '2026-12-18',
      isPractice: false,
    });
    const t2 = pickBlindShotTarget({
      pool: players,
      dateIso: '2026-12-18',
      isPractice: false,
    });

    expect(t1).not.toBeNull();
    expect(t1?.id).toBe(t2?.id);

    const share = buildBlindShotShareText({
      dateIso: '2026-12-18',
      isPractice: false,
      won: true,
      attemptsUsed: 3,
      maxAttempts: 5,
    });
    expect(share).toContain('Acertado en 3/5');
    expect(share).toContain('⬛⬛🟩');
  });

  it('generates valid Higher/Lower rounds with meaningful metric gap and evaluates choices accurately', () => {
    const profiles = players.map((p) =>
      buildMysteryPlayerProfile(p, contractsData, draftData)
    );
    const matchup = generateHigherLowerRound({
      profiles,
      roundIndex: 0,
      seedBase: 'test-seed-41',
    });

    expect(matchup).not.toBeNull();
    if (!matchup) return;

    expect(matchup.leftPlayer.id).not.toBe(matchup.rightPlayer.id);
    expect(Math.abs(matchup.rightValue - matchup.leftValue)).toBeGreaterThanOrEqual(
      matchup.metric.minGap
    );

    const isHigher = matchup.rightValue >= matchup.leftValue;
    expect(evaluateHigherLowerChoice(matchup, 'higher')).toBe(isHigher);
    expect(evaluateHigherLowerChoice(matchup, 'lower')).toBe(!isHigher);

    const share = buildHigherLowerShareText({
      streak: 6,
      bestStreak: 9,
      dateIso: '2026-12-18',
    });
    expect(share).toContain('Racha: 6');
    expect(share).toContain('🟩🟩🟩🟩🟩🟩🟥');
  });

  it('evaluates local badges, hub summary, and combined daily Wordle summary accurately', () => {
    const state = createEmptyGamesStorageState();
    state.mysteryStats.played = 1;
    state.mysteryStats.won = 1;
    state.mysteryStats.distribution[1] = 1;
    state.mysteryDailyByDate['2026-12-18'] = {
      dateIso: '2026-12-18',
      difficultyKey: 'standard',
      openingClueMode: 'stats',
      targetPlayerId: '1',
      guesses: ['2', '1'],
      status: 'won',
      updatedAt: Date.now(),
    };
    state.contractDraftStats.perfectRuns = 1;
    state.contractDraftStats.played = 1;
    state.contractDraftStats.totalCorrect = 5;
    state.contractDraftStats.totalQuestions = 5;
    state.contractDraftDailyByDate['2026-12-18'] = {
      dateIso: '2026-12-18',
      seedKey: 'daily:2026-12-18',
      answers: [
        { questionId: '1', selectedIdx: 0, correct: true },
        { questionId: '2', selectedIdx: 0, correct: true },
        { questionId: '3', selectedIdx: 0, correct: true },
        { questionId: '4', selectedIdx: 0, correct: true },
        { questionId: '5', selectedIdx: 0, correct: true },
      ],
      score: 5,
      total: 5,
      status: 'finished',
      updatedAt: Date.now(),
    };
    state.higherLowerStats.gamesPlayed = 1;
    state.higherLowerStats.bestStreak = 11;
    state.blindShotStats.won = 1;
    state.blindShotStats.played = 1;
    state.blindShotDailyByDate['2026-12-18'] = {
      dateIso: '2026-12-18',
      targetPlayerId: '6',
      guesses: ['6'],
      status: 'won',
      updatedAt: Date.now(),
    };

    const badges = evaluateLocalGameBadges(state);
    expect(badges.length).toBe(10);
    expect(badges.find((b) => b.id === 'mystery_sniper')?.unlocked).toBe(true);
    expect(badges.find((b) => b.id === 'gm_cba')?.unlocked).toBe(true);
    expect(badges.find((b) => b.id === 'blind_shooter')?.unlocked).toBe(true);
    expect(badges.find((b) => b.id === 'hl_on_fire')?.unlocked).toBe(true);
    expect(badges.find((b) => b.id === 'all_rounder')?.unlocked).toBe(true);

    const summary = computeGlobalHubSummary(state, '2026-12-18');
    expect(summary.dailyCompletedCount).toBe(3);
    expect(summary.dailyTotalCount).toBe(5);
    expect(summary.badgesUnlocked).toBeGreaterThanOrEqual(6);

    const dailyShare = buildDailyHubWordleShareText(state, '2026-12-18');
    expect(dailyShare).toContain('RadarNBA · Juegos Diarios (2026-12-18)');
    expect(dailyShare).toContain('5/5');
    expect(dailyShare).toContain('1/5');
  });
});
