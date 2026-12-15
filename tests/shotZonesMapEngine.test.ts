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
});
