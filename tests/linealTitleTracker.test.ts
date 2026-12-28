import { describe, expect, it } from 'vitest';
import {
  computeSeasonLinealTitles,
  diffCalendarDaysIso,
  resolveWorstPrevSeasonTeam,
  type LinealTitleTeamInput,
} from '../src/utils/linealTitleTracker';
import {
  DEFAULT_GAMEDAY_SECTION_ORDER,
  normalizeGamedaySectionOrder,
} from '../src/utils/gamedayLayoutConfig';
import { SECTION_SUBMENUS_CATALOG } from '../src/utils/sidebarMenuConfig';
import type { StaticScheduledGame } from '../src/utils/staticSchedule';

function makePairGame(params: {
  eventId: string;
  date: string;
  awayAbbr: string;
  homeAbbr: string;
  awayScore: number;
  homeScore: number;
}) {
  const { eventId, date, awayAbbr, homeAbbr, awayScore, homeScore } = params;
  const homeWon = homeScore > awayScore;
  return {
    away: {
      teamAbbr: awayAbbr,
      log: {
        eventId,
        date,
        seasonLabel: '2026-27',
        opponentAbbr: homeAbbr,
        isHome: false,
        result: (homeWon ? 'L' : 'W') as 'W' | 'L',
        pointsFor: awayScore,
        pointsAgainst: homeScore,
      },
    },
    home: {
      teamAbbr: homeAbbr,
      log: {
        eventId,
        date,
        seasonLabel: '2026-27',
        opponentAbbr: awayAbbr,
        isHome: true,
        result: (homeWon ? 'W' : 'L') as 'W' | 'L',
        pointsFor: homeScore,
        pointsAgainst: awayScore,
      },
    },
  };
}

function buildTeamsFromGames(
  games: Array<ReturnType<typeof makePairGame>>
): LinealTitleTeamInput[] {
  const map = new Map<string, LinealTitleTeamInput>();
  const ensure = (abbr: string) => {
    let t = map.get(abbr);
    if (!t) {
      t = { abbr, games: [] };
      map.set(abbr, t);
    }
    return t;
  };
  for (const pair of games) {
    ensure(pair.away.teamAbbr).games.push(pair.away.log);
    ensure(pair.home.teamAbbr).games.push(pair.home.log);
  }
  return [...map.values()];
}

describe('linealTitleTracker (Rey de la Pista & Patata Caliente)', () => {
  const fixtureGames = [
    // Oct 20: NYK defends vs CLE; WAS loses to DET (WAS retains potato)
    makePairGame({
      eventId: '0022600001',
      date: '2026-10-20',
      awayAbbr: 'CLE',
      homeAbbr: 'NYK',
      awayScore: 102,
      homeScore: 114,
    }),
    makePairGame({
      eventId: '0022600002',
      date: '2026-10-20',
      awayAbbr: 'WAS',
      homeAbbr: 'DET',
      awayScore: 95,
      homeScore: 110,
    }),
    // Oct 23: BOS beats NYK -> BOS becomes Rey de la Pista; WAS loses to ORL -> WAS retains potato
    makePairGame({
      eventId: '0022600010',
      date: '2026-10-23',
      awayAbbr: 'BOS',
      homeAbbr: 'NYK',
      awayScore: 118,
      homeScore: 112,
    }),
    makePairGame({
      eventId: '0022600011',
      date: '2026-10-23',
      awayAbbr: 'ORL',
      homeAbbr: 'WAS',
      awayScore: 109,
      homeScore: 99,
    }),
    // Oct 25: BOS defends vs PHI; WAS beats CHA -> CHA inherits Patata Caliente!
    makePairGame({
      eventId: '0022600020',
      date: '2026-10-25',
      awayAbbr: 'PHI',
      homeAbbr: 'BOS',
      awayScore: 101,
      homeScore: 115,
    }),
    makePairGame({
      eventId: '0022600021',
      date: '2026-10-25',
      awayAbbr: 'WAS',
      homeAbbr: 'CHA',
      awayScore: 111,
      homeScore: 104,
    }),
    // Oct 28: NYK beats BOS -> NYK regains Rey de la Pista (2nd reign); CHA loses to MIL -> CHA retains potato
    makePairGame({
      eventId: '0022600030',
      date: '2026-10-28',
      awayAbbr: 'BOS',
      homeAbbr: 'NYK',
      awayScore: 105,
      homeScore: 108,
    }),
    makePairGame({
      eventId: '0022600031',
      date: '2026-10-28',
      awayAbbr: 'CHA',
      homeAbbr: 'MIL',
      awayScore: 98,
      homeScore: 121,
    }),
  ];

  const teams2027 = buildTeamsFromGames(fixtureGames);

  const scheduleFixture: StaticScheduledGame[] = [
    {
      gameId: '0022600040',
      dateIso: '2026-10-30',
      dateTimeUtc: '2026-10-30T23:30:00Z',
      awayAbbr: 'MIA',
      homeAbbr: 'NYK',
    },
    {
      gameId: '0022600041',
      dateIso: '2026-10-31',
      dateTimeUtc: '2026-10-31T23:00:00Z',
      awayAbbr: 'CHA',
      homeAbbr: 'ATL',
    },
  ];

  it('tracks Rey de la Pista defenses, multi-reign transfers, and gapless calendar days', () => {
    const res = computeSeasonLinealTitles({
      teams2027,
      selectedDate: '2026-10-28',
      scheduleGames: scheduleFixture,
    });
    expect(res).not.toBeNull();
    const king = res!.kingOfTheCourt;

    // Oct 20..Oct 28 inclusive = 9 days
    expect(res!.totalSeasonDays).toBe(9);
    expect(king.currentHolder.abbr).toBe('NYK');
    expect(king.currentHolder.reignDays).toBe(1); // captured on Oct 28
    expect(king.currentHolder.reignGames).toBe(0); // 0 defenses since recapture
    expect(king.totalTransfers).toBe(2);
    expect(king.slateGame?.outcome).toBe('captured');
    expect(king.slateGame?.previousHolderAbbr).toBe('BOS');
    expect(king.transfers[0].fromAbbr).toBe('BOS');
    expect(king.transfers[0].toAbbr).toBe('NYK');
    expect(king.transfers[0].outgoingReignDays).toBe(5); // Oct 23 -> Oct 28
    expect(king.transfers[0].outgoingReignGames).toBe(1); // BOS defended vs PHI
    expect(king.transfers[1].fromAbbr).toBe('NYK');
    expect(king.transfers[1].toAbbr).toBe('BOS');
    expect(king.transfers[1].outgoingReignDays).toBe(3); // Oct 20 -> Oct 23
    expect(king.transfers[1].outgoingReignGames).toBe(1); // NYK defended vs CLE

    // Days leaderboard invariant: BOS = 5d, NYK = 3+1 = 4d -> sum = 9 === totalSeasonDays
    const sumKingDays = king.daysLeaderboard.reduce((s, r) => s + r.totalDays, 0);
    expect(sumKingDays).toBe(res!.totalSeasonDays);
    expect(king.daysLeaderboard[0].abbr).toBe('BOS');
    expect(king.daysLeaderboard[0].totalDays).toBe(5);
    expect(king.daysLeaderboard[1].abbr).toBe('NYK');
    expect(king.daysLeaderboard[1].totalDays).toBe(4);
    expect(king.daysLeaderboard[1].reignsCount).toBe(2);

    // Next scheduled game for NYK strictly after Oct 28
    expect(king.nextGame?.opponentAbbr).toBe('MIA');
    expect(king.nextGame?.date).toBe('2026-10-30');
    expect(king.nextGame?.isHome).toBe(true);
  });

  it('tracks Patata Caliente losses and transfers it to the defeated opponent upon winning', () => {
    const res = computeSeasonLinealTitles({
      teams2027,
      selectedDate: '2026-10-28',
      scheduleGames: scheduleFixture,
    });
    expect(res).not.toBeNull();
    const potato = res!.hotPotato;

    expect(potato.initialSeed.abbr).toBe('WAS');
    expect(potato.currentHolder.abbr).toBe('CHA');
    // CHA inherited on Oct 25 -> Oct 28 inclusive = 4 days, lost 1 game since inheriting (vs MIL)
    expect(potato.currentHolder.reignDays).toBe(4);
    expect(potato.currentHolder.reignGames).toBe(1);
    expect(potato.slateGame?.outcome).toBe('retained');
    expect(potato.totalTransfers).toBe(1);
    expect(potato.transfers[0].fromAbbr).toBe('WAS');
    expect(potato.transfers[0].toAbbr).toBe('CHA');
    expect(potato.transfers[0].outgoingReignDays).toBe(5); // Oct 20 -> Oct 25
    expect(potato.transfers[0].outgoingReignGames).toBe(2); // WAS lost to DET and ORL

    const sumPotatoDays = potato.daysLeaderboard.reduce((s, r) => s + r.totalDays, 0);
    expect(sumPotatoDays).toBe(res!.totalSeasonDays);
    expect(potato.nextGame?.opponentAbbr).toBe('ATL');
    expect(potato.nextGame?.isHome).toBe(false);
  });

  it('supports time-travel queries to earlier dates and returns null prior to season start', () => {
    const preSeason = computeSeasonLinealTitles({
      teams2027,
      selectedDate: '2026-10-15',
      scheduleGames: scheduleFixture,
    });
    expect(preSeason).toBeNull();

    const oct24 = computeSeasonLinealTitles({
      teams2027,
      selectedDate: '2026-10-24',
      scheduleGames: scheduleFixture,
    });
    expect(oct24).not.toBeNull();
    expect(oct24!.kingOfTheCourt.currentHolder.abbr).toBe('BOS');
    expect(oct24!.kingOfTheCourt.currentHolder.reignDays).toBe(2); // Oct 23..Oct 24 inclusive
    expect(oct24!.kingOfTheCourt.slateGame).toBeNull(); // idle on Oct 24
    expect(oct24!.kingOfTheCourt.lastTitleGame?.eventId).toBe('0022600010');

    expect(oct24!.hotPotato.currentHolder.abbr).toBe('WAS');
    expect(oct24!.hotPotato.currentHolder.reignDays).toBe(5); // Oct 20..Oct 24 inclusive
    expect(oct24!.hotPotato.currentHolder.reignGames).toBe(2);
    expect(oct24!.hotPotato.totalTransfers).toBe(0);
  });

  it('derives worst previous season team from 2025-26 records (supports TeamSummary abbreviation)', () => {
    const worst = resolveWorstPrevSeasonTeam([
      { abbreviation: 'IND', wins: 19, losses: 63, games: [] },
      { abbreviation: 'WAS', wins: 17, losses: 65, games: [] },
      { abbreviation: 'NYK', wins: 58, losses: 24, games: [] },
    ]);
    expect(worst).toEqual({ abbr: 'WAS', record: '17-65' });
    expect(diffCalendarDaysIso('2026-10-20', '2026-10-28')).toBe(8);
  });

  it('migrates legacy gameday layout order by inserting king_and_potato right before next_day_previews', () => {
    const legacyOrder = [
      'kpi_pulse',
      'chronicle',
      'ideal_five',
      'alerts_table',
      'matchups',
      'performance_table',
      'next_day_previews',
    ];
    const migrated = normalizeGamedaySectionOrder(legacyOrder);
    expect(migrated).toEqual(DEFAULT_GAMEDAY_SECTION_ORDER);
    const kingIdx = migrated.indexOf('king_and_potato');
    const previewsIdx = migrated.indexOf('next_day_previews');
    expect(kingIdx).toBe(previewsIdx - 1);
  });

  it('builds chronological reigns, season records, and defaults selectedDate to latest game', () => {
    const res = computeSeasonLinealTitles({
      teams2027,
      scheduleGames: scheduleFixture,
    });
    expect(res).not.toBeNull();
    expect(res!.asOfDate).toBe('2026-10-28');

    const king = res!.kingOfTheCourt;
    expect(king.reigns).toHaveLength(3);
    // Reign 1: NYK Oct 20..23 (3d, 1 defense vs CLE, lost to BOS)
    expect(king.reigns[0].abbr).toBe('NYK');
    expect(king.reigns[0].days).toBe(3);
    expect(king.reigns[0].reignGames).toBe(1);
    expect(king.reigns[0].isActive).toBe(false);
    expect(king.reigns[0].games).toHaveLength(1);
    expect(king.reigns[0].lostGame?.opponentAbbr).toBe('BOS');

    // Reign 2: BOS Oct 23..28 (5d, 1 defense vs PHI, lost to NYK)
    expect(king.reigns[1].abbr).toBe('BOS');
    expect(king.reigns[1].days).toBe(5);
    expect(king.reigns[1].reignGames).toBe(1);
    expect(king.reigns[1].lostGame?.opponentAbbr).toBe('NYK');

    // Reign 3 (current): NYK Oct 28..28 (1d, 0 defenses, active)
    expect(king.reigns[2].abbr).toBe('NYK');
    expect(king.reigns[2].days).toBe(1);
    expect(king.reigns[2].isActive).toBe(true);
    expect(king.reigns[2].lostGame).toBeNull();

    // Season records
    expect(king.records.longestReignByDays?.abbr).toBe('BOS');
    expect(king.records.longestReignByDays?.days).toBe(5);
    expect(king.records.mostTotalDays?.abbr).toBe('BOS');
    expect(king.records.mostReigns?.abbr).toBe('NYK');
    expect(king.records.mostReigns?.reignsCount).toBe(2);
    expect(king.records.uniqueTeamsCount).toBe(2);

    // Hot Potato records
    const potato = res!.hotPotato;
    expect(potato.reigns).toHaveLength(2);
    expect(potato.records.longestReignByDays?.abbr).toBe('WAS');
    expect(potato.records.longestReignByGames?.abbr).toBe('WAS');
    expect(potato.records.longestReignByGames?.reignGames).toBe(2);
    expect(potato.records.uniqueTeamsCount).toBe(2);
    expect(res!.dualTitleTeams).toHaveLength(0);
  });

  it('detects Club Doble Título teams that held both Rey de la Pista and Patata Caliente', () => {
    // Extend fixture: Oct 30 WAS beats NYK -> WAS becomes Rey de la Pista after having held Patata Caliente!
    const dualGames = [
      ...fixtureGames,
      makePairGame({
        eventId: '0022600045',
        date: '2026-10-30',
        awayAbbr: 'WAS',
        homeAbbr: 'NYK',
        awayScore: 112,
        homeScore: 109,
      }),
    ];
    const dualTeams = buildTeamsFromGames(dualGames);
    const res = computeSeasonLinealTitles({
      teams2027: dualTeams,
      selectedDate: '2026-10-30',
    });
    expect(res).not.toBeNull();
    expect(res!.dualTitleTeams).toHaveLength(1);
    const wasEntry = res!.dualTitleTeams[0];
    expect(wasEntry.abbr).toBe('WAS');
    expect(wasEntry.kingDays).toBe(1);
    expect(wasEntry.potatoDays).toBe(5);
    expect(wasEntry.netDays).toBe(-4);
    expect(wasEntry.isCurrentKing).toBe(true);
    expect(wasEntry.isCurrentPotato).toBe(false);
    expect(wasEntry.journey).toBe('potato_to_king');
  });

  it('registers lineal_titles submenu inside Standings sidebar catalog', () => {
    const standingsSubs = SECTION_SUBMENUS_CATALOG.standings || [];
    const found = standingsSubs.find((s) => s.id === 'lineal_titles');
    expect(found).toBeDefined();
    expect(found?.defaultLabel).toBe('Rey y Patata');
  });
});
