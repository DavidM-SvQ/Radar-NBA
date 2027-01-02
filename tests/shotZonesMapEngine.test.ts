import { describe, expect, it } from 'vitest';
import {
  buildGameDayShotMapFromGames,
  buildGameShotMapFromShots,
  buildGameShotMapInsights,
  classifyShotZoneFromCoords,
  computeGameDayZoneDominators,
  computeGameZoneDominators,
  filterGameShotMap,
  normalizeEspnPlayShot,
  normalizeNbaPbpShotAction,
  projectHalfCourtFeetToSvg,
} from '../src/utils/shotZonesMapEngine';
import type { GameShotPoint } from '../src/types/nba';

function makeShot(partial: Partial<GameShotPoint>): GameShotPoint {
  return {
    xFt: 0,
    yFt: 1,
    zoneId: 'restrictedArea',
    made: true,
    ptsValue: 2,
    teamAbbr: 'BOS',
    playerId: 'p1',
    playerName: 'J. Tatum',
    period: 1,
    clock: '10:00',
    distanceFt: 1,
    shotTypeEs: 'Bandeja',
    isClutch: false,
    ...partial,
  };
}

describe('shotZonesMapEngine', () => {
  it('classifies all 6 official NBA shot zones from half-court coordinates', () => {
    expect(classifyShotZoneFromCoords(1.5, 2.0, false)).toBe('restrictedArea');
    expect(classifyShotZoneFromCoords(5.0, 9.5, false)).toBe('paintNonRa');
    expect(classifyShotZoneFromCoords(-14.0, 12.0, false)).toBe('midRange');
    expect(classifyShotZoneFromCoords(-23.0, 2.5, true)).toBe('leftCorner3');
    expect(classifyShotZoneFromCoords(23.0, 2.5, true)).toBe('rightCorner3');
    expect(classifyShotZoneFromCoords(12.0, 22.0, true)).toBe('aboveBreak3');
  });

  it('projects hoop (0, 0) to exact SVG center (160, 41.5) and clamps extreme heaves', () => {
    expect(projectHalfCourtFeetToSvg(0, 0)).toEqual({ svgX: 160, svgY: 41.5 });
    const heave = projectHalfCourtFeetToSvg(40, 75);
    expect(heave.svgX).toBeLessThanOrEqual(310);
    expect(heave.svgY).toBeLessThanOrEqual(292);
  });

  it('normalizes NBA CDN Play-by-Play actions (xLegacy/yLegacy, x/y mirror, corner sign, non-FG filter)', () => {
    // Free throw should be ignored
    expect(
      normalizeNbaPbpShotAction(
        { actionType: 'freethrow', shotResult: 'Made', teamTricode: 'BOS' },
        'BOS',
        'LAL'
      )
    ).toBeNull();

    // Left Corner 3 with flipped xLegacy should enforce negative xFt
    const cornerLeft = normalizeNbaPbpShotAction(
      {
        actionType: '3pt',
        shotResult: 'Made',
        area: 'Left Corner 3',
        xLegacy: 230,
        yLegacy: 20,
        teamTricode: 'BOS',
        personId: 1628369,
        playerNameI: 'J. Tatum',
        period: 4,
        clock: 'PT01M12.00S',
        scoreAway: 108,
        scoreHome: 105,
        subType: 'Step Back Jump Shot',
      },
      'BOS',
      'LAL'
    );
    expect(cornerLeft).not.toBeNull();
    expect(cornerLeft?.zoneId).toBe('leftCorner3');
    expect(cornerLeft?.xFt).toBeLessThan(0);
    expect(cornerLeft?.ptsValue).toBe(3);
    expect(cornerLeft?.isClutch).toBe(true);
    expect(cornerLeft?.clock).toBe('1:12');
    expect(cornerLeft?.shotTypeEs).toBe('Triple en step-back');

    // Fallback x/y 0..100 coordinates on right basket
    const mirrored = normalizeNbaPbpShotAction(
      {
        actionType: '2pt',
        shotResult: 'Missed',
        x: 92,
        y: 50,
        side: 'right',
        teamTricode: 'LAL',
        personId: 2544,
        playerNameI: 'L. James',
        period: 2,
        clock: 'PT05M00.00S',
        subType: 'Driving Layup',
      },
      'BOS',
      'LAL'
    );
    expect(mirrored).not.toBeNull();
    expect(mirrored?.zoneId).toBe('restrictedArea');
    expect(mirrored?.made).toBe(false);
    expect(mirrored?.shotTypeEs).toBe('Bandeja en penetración');
  });

  it('normalizes ESPN summary plays fallback and ignores free throws', () => {
    const teamMap = new Map([['13', 'LAL']]);
    expect(
      normalizeEspnPlayShot(
        {
          shootingPlay: true,
          scoringPlay: true,
          type: { text: 'Free Throw - 1 of 2' },
          team: { id: '13' },
        },
        'BOS',
        'LAL',
        teamMap
      )
    ).toBeNull();

    const espnThree = normalizeEspnPlayShot(
      {
        shootingPlay: true,
        scoringPlay: true,
        scoreValue: 3,
        type: { text: 'Jump Shot' },
        text: 'LeBron James makes 26-foot three point jumper',
        team: { id: '13' },
        athlete: { id: '1966', displayName: 'LeBron James' },
        period: { number: 3 },
        clock: { displayValue: '4:15' },
        coordinate: { x: 25, y: 31 },
      },
      'BOS',
      'LAL',
      teamMap
    );
    expect(espnThree).not.toBeNull();
    expect(espnThree?.zoneId).toBe('aboveBreak3');
    expect(espnThree?.made).toBe(true);
    expect(espnThree?.ptsValue).toBe(3);
    expect(espnThree?.distanceFt).toBe(26);
  });

  it('computes game dominators cleanly in Absolute vs Relative mode with minimum FGA rules', () => {
    const shots: GameShotPoint[] = [
      // Tatum: 5/8 in RA (10 pts, 62.5%) — absolute winner
      ...Array.from({ length: 5 }, () =>
        makeShot({ playerId: 'p1', playerName: 'J. Tatum', teamAbbr: 'BOS', zoneId: 'restrictedArea', made: true })
      ),
      ...Array.from({ length: 3 }, () =>
        makeShot({ playerId: 'p1', playerName: 'J. Tatum', teamAbbr: 'BOS', zoneId: 'restrictedArea', made: false })
      ),
      // Brown: 3/3 in RA (6 pts, 100%) — meets minPlayerFga=3 -> relative winner!
      ...Array.from({ length: 3 }, () =>
        makeShot({ playerId: 'p2', playerName: 'J. Brown', teamAbbr: 'BOS', zoneId: 'restrictedArea', made: true })
      ),
      // Bench player: 1/1 in RA (100%) — below minPlayerFga=3, must NOT beat Brown in relative mode
      makeShot({ playerId: 'p3', playerName: 'P. Pritchard', teamAbbr: 'BOS', zoneId: 'restrictedArea', made: true }),
      // Opponent in aboveBreak3
      makeShot({ playerId: 'p4', playerName: 'L. James', teamAbbr: 'LAL', zoneId: 'aboveBreak3', ptsValue: 3, made: true, period: 4, isClutch: true }),
      makeShot({ playerId: 'p4', playerName: 'L. James', teamAbbr: 'LAL', zoneId: 'aboveBreak3', ptsValue: 3, made: true, period: 4, isClutch: true }),
    ];

    const payload = buildGameShotMapFromShots(
      {
        eventId: '0022600123',
        gameDate: '2026-12-10',
        awayAbbr: 'BOS',
        homeAbbr: 'LAL',
        awayScore: 112,
        homeScore: 105,
        source: 'nba_pbp',
      },
      shots
    );

    const absDom = computeGameZoneDominators(payload, 'absolute');
    const relDom = computeGameZoneDominators(payload, 'relative');

    const raAbs = absDom.find((d) => d.zoneId === 'restrictedArea')!;
    const raRel = relDom.find((d) => d.zoneId === 'restrictedArea')!;

    expect(raAbs.bestOverallPlayer?.playerName).toBe('J. Tatum');
    expect(raAbs.bestOverallPlayer?.pts).toBe(10);
    expect(raRel.bestOverallPlayer?.playerName).toBe('J. Brown');
    expect(raRel.bestOverallPlayer?.fgPct).toBe(100);

    // Quarter & Clutch filter
    const clutchFiltered = filterGameShotMap(payload, { scope: 'all', quarter: 'clutch' });
    expect(clutchFiltered.filteredShots).toHaveLength(2);
    expect(clutchFiltered.bucket.totalPts).toBe(6);

    // Tactical insights
    const insights = buildGameShotMapInsights(payload);
    expect(insights.bullets.length).toBeGreaterThanOrEqual(2);
    expect(insights.verdictLine).toContain('BOS');
  });

  it('aggregates multiple games into GameDayShotMapPayload and ranks night dominators', () => {
    const g1 = buildGameShotMapFromShots(
      {
        eventId: '0022600001',
        gameDate: '2026-12-10',
        awayAbbr: 'BOS',
        homeAbbr: 'LAL',
        awayScore: 110,
        homeScore: 102,
        source: 'nba_pbp',
      },
      [
        ...Array.from({ length: 6 }, () =>
          makeShot({ playerId: 'p1', playerName: 'J. Tatum', teamAbbr: 'BOS', zoneId: 'aboveBreak3', ptsValue: 3, made: true })
        ),
        ...Array.from({ length: 4 }, () =>
          makeShot({ playerId: 'p1', playerName: 'J. Tatum', teamAbbr: 'BOS', zoneId: 'aboveBreak3', ptsValue: 3, made: false })
        ),
      ]
    );

    const g2 = buildGameShotMapFromShots(
      {
        eventId: '0022600002',
        gameDate: '2026-12-10',
        awayAbbr: 'GSW',
        homeAbbr: 'DEN',
        awayScore: 118,
        homeScore: 114,
        source: 'nba_pbp',
      },
      [
        ...Array.from({ length: 5 }, () =>
          makeShot({ playerId: 'p9', playerName: 'S. Curry', teamAbbr: 'GSW', zoneId: 'aboveBreak3', ptsValue: 3, made: true })
        ),
        makeShot({ playerId: 'p9', playerName: 'S. Curry', teamAbbr: 'GSW', zoneId: 'aboveBreak3', ptsValue: 3, made: false }),
      ]
    );

    const dayMap = buildGameDayShotMapFromGames('2026-12-10', 2, [
      { shotMap: g1, awayScore: 110, homeScore: 102 },
      { shotMap: g2, awayScore: 118, homeScore: 114 },
    ]);

    expect(dayMap.gamesWithShotMap).toBe(2);
    expect(dayMap.totalShots).toBe(16);

    const dayAbs = computeGameDayZoneDominators(dayMap, 'absolute');
    const dayRel = computeGameDayZoneDominators(dayMap, 'relative');
    const arcAbs = dayAbs.find((d) => d.zoneId === 'aboveBreak3')!;
    const arcRel = dayRel.find((d) => d.zoneId === 'aboveBreak3')!;

    // Absolute: Tatum (6 makes / 18 pts) > Curry (5 makes / 15 pts)
    expect(arcAbs.bestPlayer?.playerName).toBe('J. Tatum');
    expect(arcAbs.bestTeam?.teamAbbr).toBe('BOS');
    expect(arcAbs.bestTeam?.eventId).toBe('0022600001');

    // Relative: Curry (5/6 = 83.3%, >= minPlayerFga=4) > Tatum (6/10 = 60.0%)
    expect(arcRel.bestPlayer?.playerName).toBe('S. Curry');
    expect(arcRel.bestTeam?.teamAbbr).toBe('GSW');
    expect(arcRel.bestTeam?.eventId).toBe('0022600002');
  });

  it('returns Top 5 players and teams per zone in Absolute (tie-break by fgPct) and Relative (with low-sample backfill)', () => {
    const shotsGame1 = [
      // McCain 5/7 = 71.4% (15 pts) -> #1 Absolute & #1 Relative
      ...Array.from({ length: 5 }, () =>
        makeShot({ playerId: 'p1', playerName: 'J. McCain', teamAbbr: 'OKC', zoneId: 'aboveBreak3', ptsValue: 3, made: true })
      ),
      ...Array.from({ length: 2 }, () =>
        makeShot({ playerId: 'p1', playerName: 'J. McCain', teamAbbr: 'OKC', zoneId: 'aboveBreak3', ptsValue: 3, made: false })
      ),
      // Tatum 5/11 = 45.5% (15 pts) -> tied in pts/fgm with McCain, loses on fgPct (#2 Absolute)
      ...Array.from({ length: 5 }, () =>
        makeShot({ playerId: 'p2', playerName: 'J. Tatum', teamAbbr: 'BOS', zoneId: 'aboveBreak3', ptsValue: 3, made: true })
      ),
      ...Array.from({ length: 6 }, () =>
        makeShot({ playerId: 'p2', playerName: 'J. Tatum', teamAbbr: 'BOS', zoneId: 'aboveBreak3', ptsValue: 3, made: false })
      ),
      // Pritchard 3/5 = 60.0% (9 pts) -> qualifies in relative (>=4 FGA), #2 Relative, #3 Absolute
      ...Array.from({ length: 3 }, () =>
        makeShot({ playerId: 'p3', playerName: 'P. Pritchard', teamAbbr: 'BOS', zoneId: 'aboveBreak3', ptsValue: 3, made: true })
      ),
      ...Array.from({ length: 2 }, () =>
        makeShot({ playerId: 'p3', playerName: 'P. Pritchard', teamAbbr: 'BOS', zoneId: 'aboveBreak3', ptsValue: 3, made: false })
      ),
      // White 2/4 = 50.0% (6 pts) -> qualifies in relative (>=4 FGA)
      ...Array.from({ length: 2 }, () =>
        makeShot({ playerId: 'p4', playerName: 'D. White', teamAbbr: 'BOS', zoneId: 'aboveBreak3', ptsValue: 3, made: true })
      ),
      ...Array.from({ length: 2 }, () =>
        makeShot({ playerId: 'p4', playerName: 'D. White', teamAbbr: 'BOS', zoneId: 'aboveBreak3', ptsValue: 3, made: false })
      ),
      // Hauser 1/1 = 100.0% (3 pts) -> low sample (<4 FGA), #5 backfill in Relative and #5 in Absolute
      makeShot({ playerId: 'p5', playerName: 'S. Hauser', teamAbbr: 'BOS', zoneId: 'aboveBreak3', ptsValue: 3, made: true }),
      // Extra player with 1/2 (3 pts) -> should be excluded as #6
      makeShot({ playerId: 'p6', playerName: 'C. Wallace', teamAbbr: 'OKC', zoneId: 'aboveBreak3', ptsValue: 3, made: true }),
      makeShot({ playerId: 'p6', playerName: 'C. Wallace', teamAbbr: 'OKC', zoneId: 'aboveBreak3', ptsValue: 3, made: false }),
    ];

    const g = buildGameShotMapFromShots(
      {
        eventId: '0022600999',
        gameDate: '2026-12-25',
        awayAbbr: 'OKC',
        homeAbbr: 'BOS',
        awayScore: 112,
        homeScore: 108,
        source: 'nba_pbp',
      },
      shotsGame1
    );

    const dayMap = buildGameDayShotMapFromGames('2026-12-25', 1, [
      { shotMap: g, awayScore: 112, homeScore: 108 },
    ]);

    const absArc = computeGameDayZoneDominators(dayMap, 'absolute').find((d) => d.zoneId === 'aboveBreak3')!;
    expect(absArc.topPlayers).toHaveLength(5);
    expect(absArc.topPlayers.map((p) => p.playerName)).toEqual([
      'J. McCain',
      'J. Tatum',
      'P. Pritchard',
      'D. White',
      'S. Hauser',
    ]);
    expect(absArc.topTeams).toHaveLength(2);
    expect(absArc.topTeams[0].teamAbbr).toBe('BOS'); // 33 pts > OKC 18 pts

    const relArc = computeGameDayZoneDominators(dayMap, 'relative').find((d) => d.zoneId === 'aboveBreak3')!;
    expect(relArc.topPlayers).toHaveLength(5);
    // Qualified (>=4 FGA) ranked first: McCain (71.4%), Pritchard (60%), White (50%), Tatum (45.5%); then 100% low sample Hauser tagged isFallbackSample
    expect(relArc.topPlayers.map((p) => p.playerName)).toEqual([
      'J. McCain',
      'P. Pritchard',
      'D. White',
      'J. Tatum',
      'S. Hauser',
    ]);
    expect(relArc.topPlayers[0].isFallbackSample).toBe(false);
    expect(relArc.topPlayers[4].isFallbackSample).toBe(true);
  });

  it('detects exact top ties and breaks ties by highest total game points (e.g. multiple 1/1 in rightCorner3)', () => {
    const g1 = buildGameShotMapFromShots(
      {
        eventId: '0022600010',
        gameDate: '2026-12-25',
        awayAbbr: 'SAS',
        homeAbbr: 'NYK',
        awayScore: 105,
        homeScore: 102,
        source: 'nba_pbp',
      },
      [
        makeShot({ playerId: 'p1', playerName: 'D. Vassell', teamAbbr: 'SAS', zoneId: 'rightCorner3', ptsValue: 3, made: true }),
        makeShot({ playerId: 'p2', playerName: 'T. Harris', teamAbbr: 'SAS', zoneId: 'rightCorner3', ptsValue: 3, made: true }),
      ]
    );

    const g2 = buildGameShotMapFromShots(
      {
        eventId: '0022600012',
        gameDate: '2026-12-25',
        awayAbbr: 'PHI',
        homeAbbr: 'LAL',
        awayScore: 126,
        homeScore: 104,
        source: 'nba_pbp',
      },
      [
        makeShot({ playerId: 'p3', playerName: 'L. James', teamAbbr: 'PHI', zoneId: 'rightCorner3', ptsValue: 3, made: true }),
        makeShot({ playerId: 'p4', playerName: 'M. Thybulle', teamAbbr: 'LAL', zoneId: 'rightCorner3', ptsValue: 3, made: true }),
        makeShot({ playerId: 'p5', playerName: 'A. Simons', teamAbbr: 'PHI', zoneId: 'rightCorner3', ptsValue: 3, made: true }),
        makeShot({ playerId: 'p6', playerName: 'L. Ball', teamAbbr: 'PHI', zoneId: 'rightCorner3', ptsValue: 3, made: true }),
      ]
    );

    const dayMap = buildGameDayShotMapFromGames('2026-12-25', 2, [
      { shotMap: g1, awayScore: 105, homeScore: 102 },
      { shotMap: g2, awayScore: 126, homeScore: 104 },
    ]);

    // Simulate official boxscore gamePts hydration (including FTs)
    const ptsMap: Record<string, number> = {
      p1: 15, // Vassell
      p2: 7,  // Harris
      p3: 22, // LeBron
      p4: 13, // Thybulle
      p5: 19, // Simons
      p6: 21, // LaMelo
    };
    dayMap.players = dayMap.players.map((p) => ({ ...p, gamePts: ptsMap[p.playerId] }));

    const rcAbs = computeGameDayZoneDominators(dayMap, 'absolute').find((d) => d.zoneId === 'rightCorner3')!;
    expect(rcAbs.playerTieCountAtTop).toBe(6);
    expect(rcAbs.bestPlayer?.playerName).toBe('L. James');
    expect(rcAbs.topPlayers.map((p) => p.playerName)).toEqual([
      'L. James',
      'L. Ball',
      'A. Simons',
      'D. Vassell',
      'M. Thybulle',
    ]);
    expect(rcAbs.topPlayers[0].isTiedAtTop).toBe(true);
    expect(rcAbs.topPlayers[0].gamePts).toBe(22);
  });

  it('extracts the real shooter name from ESPN blocked-shot plays (with or without athleteIdToName) and self-heals archived daily shot maps', () => {
    const teamMap = new Map([['10', 'HOU']]);
    const blockedPlay = {
      shootingPlay: true,
      scoringPlay: false,
      scoreValue: 2,
      type: { text: 'Driving Floating Jump Shot' },
      text: "Morez Johnson Jr. blocks Alperen Sengun 's 3-foot driving floating jump shot",
      team: { id: '10' },
      participants: [{ athlete: { id: '4871144' } }, { athlete: { id: '5199999' } }],
      period: { number: 1 },
      clock: { displayValue: '11:20' },
      coordinate: { x: 25, y: 8 },
    };

    // Without boxscore map: must parse shooter "Alperen Sengun", never the full play-by-play string
    const ptNoMap = normalizeEspnPlayShot(blockedPlay, 'HOU', 'DET', teamMap, 0);
    expect(ptNoMap).not.toBeNull();
    expect(ptNoMap?.playerName).toBe('Alperen Sengun');
    expect(ptNoMap?.playerId).toBe('4871144');
    expect(ptNoMap?.made).toBe(false);

    // With boxscore map: resolves exact official ESPN displayName
    const athleteMap = new Map([['4871144', 'Alperen Sengun']]);
    const ptWithMap = normalizeEspnPlayShot(blockedPlay, 'HOU', 'DET', teamMap, 0, athleteMap);
    expect(ptWithMap?.playerName).toBe('Alperen Sengun');

    // Apostrophe names and no-space possessives
    expect(
      normalizeEspnPlayShot(
        {
          ...blockedPlay,
          participants: [],
          text: "Rudy Gobert blocks De'Aaron Fox 's 4-foot layup",
        },
        'HOU',
        'DET',
        teamMap,
        1
      )?.playerName
    ).toBe("De'Aaron Fox");
    expect(
      normalizeEspnPlayShot(
        {
          ...blockedPlay,
          participants: [],
          text: "Jaxson Hayes blocks Dylan Cardwell's layup",
        },
        'HOU',
        'DET',
        teamMap,
        2
      )?.playerName
    ).toBe('Dylan Cardwell');

    // Self-healing an already-archived GameDayShotMapPayload with a corrupted #1 playerName
    const legacyCorruptedGame = buildGameShotMapFromShots(
      {
        eventId: '0022600501',
        gameDate: '2026-12-31',
        awayAbbr: 'HOU',
        homeAbbr: 'DET',
        awayScore: 112,
        homeScore: 108,
        source: 'espn_pbp',
      },
      [
        makeShot({ playerId: '4871144', playerName: 'Alperen Sengun', teamAbbr: 'HOU', zoneId: 'restrictedArea', made: true }),
        makeShot({ playerId: '4871144', playerName: 'Alperen Sengun', teamAbbr: 'HOU', zoneId: 'restrictedArea', made: true }),
        makeShot({ playerId: '4871144', playerName: 'Alperen Sengun', teamAbbr: 'HOU', zoneId: 'restrictedArea', made: false }),
      ]
    );
    const archivedDayMap = buildGameDayShotMapFromGames('2026-12-31', 1, [
      { shotMap: legacyCorruptedGame, awayScore: 112, homeScore: 108 },
    ]);
    // Simulate legacy corrupted archived entry where first blocked shot poisoned playerName
    archivedDayMap.players[0].playerName =
      "Morez Johnson Jr. blocks Alperen Sengun 's 3-foot driving floating jump shot";

    const healedDom = computeGameDayZoneDominators(archivedDayMap, 'absolute');
    const raRow = healedDom.find((d) => d.zoneId === 'restrictedArea')!;
    expect(raRow.bestPlayer?.playerName).toBe('Alperen Sengun');
    expect(raRow.topPlayers[0].playerName).toBe('Alperen Sengun');
  });
});
