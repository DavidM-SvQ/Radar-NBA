import { describe, expect, it } from 'vitest';
import {
  buildZeroCostAnalyticsPayload,
  ZERO_COST_METRIC_CATALOG,
  ZERO_COST_METRIC_MAP,
  type ZeroCostEngineInput,
} from '../src/utils/zeroCostMetricsEngine';

function buildSampleInput(): ZeroCostEngineInput {
  return {
    seasonLabel: '2026-27',
    teams: [
      {
        id: '1610612738',
        name: 'Boston Celtics',
        abbreviation: 'BOS',
        conference: 'East',
        wins: 48,
        losses: 14,
        avgPointsFor: 120.0,
        avgPointsAgainst: 108.0,
        netRtg: 11.4,
        astPg: 28.5,
        games: [
          { eventId: 'g1', date: '2026-11-01', pointsFor: 122, pointsAgainst: 106, won: true },
          { eventId: 'g2', date: '2026-11-02', pointsFor: 114, pointsAgainst: 118, won: false }, // B2B #1
          { eventId: 'g3', date: '2026-11-05', pointsFor: 125, pointsAgainst: 104, won: true },
          { eventId: 'g4', date: '2026-11-07', pointsFor: 119, pointsAgainst: 108, won: true },
          { eventId: 'g5', date: '2026-11-08', pointsFor: 108, pointsAgainst: 115, won: false }, // B2B #2
        ],
      },
      {
        id: '1610612747',
        name: 'Los Angeles Lakers',
        abbreviation: 'LAL',
        conference: 'West',
        wins: 36,
        losses: 26,
        avgPointsFor: 112.0,
        avgPointsAgainst: 114.0,
        netRtg: -1.8,
        astPg: 25.0,
        games: [
          { eventId: 'g10', date: '2026-11-01', pointsFor: 110, pointsAgainst: 112, won: false },
          { eventId: 'g11', date: '2026-11-02', pointsFor: 115, pointsAgainst: 111, won: true }, // B2B
          { eventId: 'g12', date: '2026-11-04', pointsFor: 111, pointsAgainst: 117, won: false },
        ],
      },
    ],
    players: [
      {
        id: 'p_star',
        name: 'Jayson Tatum',
        teamId: '1610612738',
        teamAbbr: 'BOS',
        teamName: 'Boston Celtics',
        conference: 'East',
        position: 'F',
        experienceYears: 9,
        gamesPlayed: 58,
        averages: {
          minutes: 36,
          points: 28.5,
          rebounds: 8.6,
          assists: 6.0,
          tsPct: 61.2,
          usgEst: 31.5,
          gameScore: 22.8,
        },
        games: [
          { eventId: 'g1', date: '2026-11-01', minutes: 36, points: 32, fgm: 11, fga: 20, fta: 6, tsPct: 66.0 },
          { eventId: 'g2', date: '2026-11-02', minutes: 35, points: 22, fgm: 8, fga: 19, fta: 4, tsPct: 53.0 }, // B2B #1
          { eventId: 'g3', date: '2026-11-05', minutes: 37, points: 30, fgm: 10, fga: 18, fta: 7, tsPct: 68.0 },
          { eventId: 'g5', date: '2026-11-08', minutes: 34, points: 20, fgm: 7, fga: 19, fta: 4, tsPct: 48.0 }, // B2B #2
        ],
      },
      {
        id: 'p_rookie',
        name: 'Derrick White',
        teamId: '1610612738',
        teamAbbr: 'BOS',
        teamName: 'Boston Celtics',
        conference: 'East',
        position: 'G',
        experienceYears: 1,
        gamesPlayed: 56,
        averages: {
          minutes: 32,
          points: 16.5,
          rebounds: 4.5,
          assists: 5.2,
          tsPct: 60.5,
          usgEst: 19.0,
          gameScore: 14.5,
        },
        games: [
          { eventId: 'g1', date: '2026-11-01', minutes: 32, points: 18, fgm: 6, fga: 12, fta: 2, tsPct: 65.0 },
          { eventId: 'g2', date: '2026-11-02', minutes: 33, points: 20, fgm: 7, fga: 12, fta: 3, tsPct: 70.0 }, // B2B
          { eventId: 'g3', date: '2026-11-05', minutes: 31, points: 15, fgm: 5, fga: 11, fta: 2, tsPct: 59.0 },
        ],
      },
      {
        id: 'p_empty',
        name: 'Bench Guy',
        teamId: '1610612747',
        teamAbbr: 'LAL',
        teamName: 'Los Angeles Lakers',
        conference: 'West',
        position: 'C',
        gamesPlayed: 0,
        games: [],
      },
    ],
    advancedCore: {
      shotZones: {
        team: [
          {
            entityId: '1610612738',
            entityName: 'Boston Celtics',
            teamId: '1610612738',
            teamAbbr: 'BOS',
            restrictedArea: { fgm: 1400, fga: 2000, fgPct: 70.0 },
            paintNonRa: { fgm: 350, fga: 800, fgPct: 43.75 },
            midRange: { fgm: 200, fga: 500, fgPct: 40.0 },
            leftCorner3: { fgm: 220, fga: 500, fgPct: 44.0 },
            rightCorner3: { fgm: 210, fga: 500, fgPct: 42.0 },
            aboveBreak3: { fgm: 700, fga: 1800, fgPct: 38.89 },
          },
          {
            entityId: '1610612747',
            entityName: 'Los Angeles Lakers',
            teamId: '1610612747',
            teamAbbr: 'LAL',
            restrictedArea: { fgm: 1200, fga: 2000, fgPct: 60.0 },
            paintNonRa: { fgm: 320, fga: 800, fgPct: 40.0 },
            midRange: { fgm: 200, fga: 500, fgPct: 40.0 },
            leftCorner3: { fgm: 160, fga: 500, fgPct: 32.0 },
            rightCorner3: { fgm: 170, fga: 500, fgPct: 34.0 },
            aboveBreak3: { fgm: 600, fga: 1800, fgPct: 33.33 },
          },
        ],
        player: [
          {
            entityId: 'p_star',
            entityName: 'Jayson Tatum',
            teamId: '1610612738',
            teamAbbr: 'BOS',
            restrictedArea: { fgm: 210, fga: 300, fgPct: 70.0 },
            paintNonRa: { fgm: 50, fga: 100, fgPct: 50.0 },
            midRange: { fgm: 90, fga: 180, fgPct: 50.0 },
            leftCorner3: { fgm: 45, fga: 100, fgPct: 45.0 },
            rightCorner3: { fgm: 40, fga: 100, fgPct: 40.0 },
            aboveBreak3: { fgm: 150, fga: 380, fgPct: 39.47 },
          },
        ],
      },
      tracking: {
        team: [
          {
            entityId: '1610612738',
            teamId: '1610612738',
            teamAbbr: 'BOS',
            potentialAst: 50.0,
            secondaryAst: 4.5,
            astPtsCreated: 72.0,
            distMiles: 18.4,
            avgSpeed: 4.32,
          },
        ],
        player: [
          {
            entityId: 'p_star',
            entityName: 'Jayson Tatum',
            teamId: '1610612738',
            teamAbbr: 'BOS',
            min: 36,
            timeOfPoss: 6.8,
            avgDribPerTouch: 4.6,
            avgSecPerTouch: 4.9,
            catchShootEfgPct: 56.0,
            ptsPerTouch: 0.36,
            potentialAst: 11.5,
            secondaryAst: 1.4,
            astPtsCreated: 15.6,
            distMiles: 2.55,
            avgSpeed: 4.25,
          },
          {
            entityId: 'p_rookie',
            entityName: 'Derrick White',
            teamId: '1610612738',
            teamAbbr: 'BOS',
            min: 32,
            timeOfPoss: 2.4,
            avgDribPerTouch: 1.8,
            avgSecPerTouch: 2.1,
            catchShootEfgPct: 64.5,
            ptsPerTouch: 0.48,
            potentialAst: 9.0,
            secondaryAst: 1.2,
            astPtsCreated: 13.0,
            distMiles: 2.65,
            avgSpeed: 4.55,
          },
        ],
      },
      scoring: {
        player: [
          { entityId: 'p_star', pctAstFgm: 32.0, pctUastFgm: 68.0 },
          { entityId: 'p_rookie', pctAstFgm: 78.0, pctUastFgm: 22.0 },
        ],
      },
      defenseHustle: {
        team: [
          {
            entityId: '1610612738',
            teamId: '1610612738',
            teamAbbr: 'BOS',
            dFga: 88.0,
            pctPlusMinus: -2.1,
            deflections: 15.2,
            chargesDrawn: 0.7,
            looseBalls: 5.5,
            boxOuts: 12.0,
            boxOutTeamRebs: 9.6,
            screenAstPts: 21.0,
            oppFg3Pct: 33.8,
          },
          {
            entityId: '1610612747',
            teamId: '1610612747',
            teamAbbr: 'LAL',
            dFga: 89.0,
            pctPlusMinus: 1.4,
            deflections: 12.0,
            chargesDrawn: 0.3,
            looseBalls: 4.2,
            boxOuts: 9.0,
            boxOutTeamRebs: 6.3,
            screenAstPts: 15.0,
            oppFg3Pct: 38.2,
          },
        ],
        player: [
          {
            entityId: 'p_star',
            entityName: 'Jayson Tatum',
            min: 36,
            dFga: 12.25,
            pctPlusMinus: -3.0,
            deflections: 2.4,
            chargesDrawn: 0.2,
            looseBalls: 1.1,
            boxOuts: 2.0,
            boxOutTeamRebs: 1.5,
            screenAstPts: 2.2,
          },
          {
            entityId: 'p_rookie',
            entityName: 'Derrick White',
            min: 32,
            dFga: 10.0,
            pctPlusMinus: -2.0,
            deflections: 3.1,
            chargesDrawn: 0.4,
            looseBalls: 1.3,
            boxOuts: 1.5,
            boxOutTeamRebs: 1.2,
            screenAstPts: 4.8,
          },
        ],
      },
      violations: {
        team: [
          { entityId: '1610612738', teamId: '1610612738', teamAbbr: 'BOS', gp: 62, pf: 17.2, pfd: 20.4, totalViolations: 124 },
        ],
        player: [
          {
            entityId: 'p_star',
            gp: 58,
            min: 36,
            pf: 2.1,
            pfd: 5.7,
            totalViolations: 29,
            travel: 10,
            offFoul: 12,
            defThreeSec: 4,
            defGoaltending: 3,
          },
        ],
      },
      clutch: {
        team: [
          { entityId: '1610612738', teamId: '1610612738', teamAbbr: 'BOS', gp: 25, wPct: 72.0 },
          { entityId: '1610612747', teamId: '1610612747', teamAbbr: 'LAL', gp: 30, wPct: 70.0 },
        ],
      },
      onOffByTeam: {
        '1610612738': [
          {
            playerId: 'p_star',
            playerName: 'Jayson Tatum',
            gp: 58,
            minOn: 2088,
            offRtgOn: 122.0,
            defRtgOn: 108.0,
            netRtgOn: 14.0,
            paceOn: 101.2,
            efgOn: 57.0,
            tsOn: 61.0,
            minOff: 880,
            offRtgOff: 113.0,
            defRtgOff: 111.0,
            netRtgOff: 2.0,
            paceOff: 98.4,
            efgOff: 53.0,
            tsOff: 57.0,
            netDiff: 12.0,
            offDiff: 9.0,
            defDiff: -3.0,
          },
        ],
      },
    },
    careerHistory: {
      players: {
        p_star: {
          regular: {
            totals: { gp: 580 },
            averages: { pts: 23.5, reb: 7.3, ast: 3.8, tov: 2.5, tsPct: 58.2 },
          },
          playoffs: {
            totals: { gp: 115 },
            averages: { pts: 25.8, reb: 8.2, ast: 4.9, tov: 2.4, tsPct: 59.8 },
          },
        },
      },
    },
    contracts: {
      seasonLabel: '2026-27',
      generatedAt: '2026-12-15T00:00:00Z',
      source: 'test',
      capThresholds: {
        salaryCap: 154_647_000,
        luxuryTax: 187_895_000,
        firstApron: 195_945_000,
        secondApron: 207_824_000,
        salaryFloor: 139_182_300,
      },
      teams: [
        {
          teamAbbr: 'BOS',
          teamName: 'Boston Celtics',
          activePayroll: 212_000_000,
          deadMoney: 0,
          totalPayroll: 212_000_000,
          players: [
            {
              id: 'c1',
              playerId: 'p_star',
              name: 'Jayson Tatum',
              salary: 54_100_000,
              isTwoWay: false,
            } as any,
            {
              id: 'c2',
              playerId: 'p_rookie',
              name: 'Derrick White',
              salary: 6_200_000,
              isTwoWay: false,
            } as any,
            {
              id: 'c3',
              playerId: 'p_inj',
              name: 'Kristaps Porzingis',
              salary: 30_700_000,
              isTwoWay: false,
            } as any,
          ],
        } as any,
      ],
    } as any,
    injuries: {
      generatedAt: '2026-12-15T00:00:00Z',
      source: 'disk_cache',
      entries: [],
      teams: [
        {
          teamId: '1610612738',
          teamAbbr: 'BOS',
          teamName: 'Boston Celtics',
          conference: 'East',
          injuries: [
            {
              id: 'inj1',
              playerId: 'p_inj',
              name: 'Kristaps Porzingis',
              teamAbbr: 'BOS',
              statusCode: 'out',
              statusRaw: 'Out',
              absenceProbability: 1,
            },
          ],
          beneficiaries: [],
        },
      ],
      topBeneficiaries: [],
    } as any,
  };
}

describe('zeroCostMetricsEngine (Fase 37A — 10 Métricas de Coste Cero)', () => {
  it('exposes exactly 10 catalog entries indexed cleanly in ZERO_COST_METRIC_MAP', () => {
    expect(ZERO_COST_METRIC_CATALOG).toHaveLength(10);
    expect(ZERO_COST_METRIC_MAP.size).toBe(10);
    expect(ZERO_COST_METRIC_MAP.get('smoe')?.scopes).toEqual(['player', 'team']);
    expect(ZERO_COST_METRIC_MAP.get('luck_regression')?.scopes).toEqual(['team']);
    expect(ZERO_COST_METRIC_MAP.get('playoff_riser')?.scopes).toEqual(['player']);
  });

  it('computes all 10 metrics deterministically across players and teams', () => {
    const payload = buildZeroCostAnalyticsPayload(buildSampleInput());

    expect(payload.version).toBe(1);
    expect(payload.players).toHaveLength(3);
    expect(payload.teams).toHaveLength(2);

    const star = payload.players.find((p) => p.playerId === 'p_star')!;
    const rookie = payload.players.find((p) => p.playerId === 'p_rookie')!;
    const bos = payload.teams.find((t) => t.teamAbbr === 'BOS')!;
    const lal = payload.teams.find((t) => t.teamAbbr === 'LAL')!;

    // 01. SMOE & xEFG%
    expect(star.expectedEfgPct).not.toBeNull();
    expect(star.smoeEfg).not.toBeNull();
    expect(star.smoeEfg!).toBeGreaterThan(0); // Tatum shoots above 2-team avg in all zones
    expect(bos.smoeEfg!).toBeGreaterThan(lal.smoeEfg!);

    // 02. Heliocentrism vs Off-Ball
    expect(star.heliocentrismIndex!).toBeGreaterThan(rookie.heliocentrismIndex!);
    expect(rookie.offBallIndex!).toBeGreaterThan(star.offBallIndex!);

    // 03. Ghost Assists & Total Creation
    expect(star.ghostAstPg).toBeCloseTo(5.5, 1); // 11.5 potentialAst - 6.0 ast
    expect(star.totalCreationPtsPg!).toBeGreaterThan(18);
    expect(bos.ghostAstPg).not.toBeNull();

    // 04. Motor & B2B Fatigue
    expect(star.milesPer36).toBeCloseTo(2.55, 2);
    expect(star.b2bGames).toBe(2);
    expect(star.restedGames).toBe(2);
    expect(star.b2bPtsDelta!).toBeLessThan(0); // 21 vs 31
    expect(bos.b2bGames).toBe(2);
    expect(bos.b2bWinPct).toBe(0);
    expect(bos.restedWinPct).toBe(100);
    expect(bos.b2bWinPctDelta).toBe(-100);

    // 05. Defense DFG Impact & Box-Out
    expect(star.dfgImpactScore).toBeCloseTo(10.5, 1); // -(-3.0) * sqrt(12.25=3.5) = 10.5
    expect(star.hustleDisruption36!).toBeGreaterThan(3);
    expect(bos.boxOutTeamRebPct).toBeCloseTo(80.0, 1);

    // 06. Foul Magnet & Violations
    expect(star.foulMagnet36).toBeCloseTo(3.6, 1); // (5.7 - 2.1) / 36 * 36
    expect(bos.foulMagnetPg).toBeCloseTo(3.2, 1);

    // 07. Playoff Riser vs Dropper
    expect(star.playoffGames).toBe(115);
    expect(star.poPtsDelta).toBeCloseTo(2.3, 1);
    expect(star.poTsDelta).toBeCloseTo(1.6, 1);
    expect(star.playoffRiserScore!).toBeGreaterThan(2);
    expect(star.playoffTier).toBe('Playoff Riser');

    // 08. Contract Surplus & Injured Payroll
    expect(star.salaryM).toBeCloseTo(54.1, 1);
    expect(star.contractSurplusM).not.toBeNull();
    expect(rookie.isRookieScale).toBe(true);
    expect(bos.injuredPayrollM).toBeCloseTo(30.7, 1);
    expect(bos.outOrDoubtfulCount).toBe(1);
    expect(bos.topInjuredPlayerName).toBe('Kristaps Porzingis');

    // 09. Luck & Pythagorean Regression (exponent 13.91)
    // LAL: 112 vs 114 -> Pyth win% < 0.50 -> ~27.2 wins vs 36 real wins -> luckWinsDelta > +5
    expect(lal.pythagoreanWins).toBeLessThan(31);
    expect(lal.luckWinsDelta).toBeGreaterThan(5);
    expect(lal.luckVerdict).toBe('Sobrevalorado · Riesgo de regresión');

    // 10. Pace Push & Star Dependency
    expect(star.pacePush).toBeCloseTo(2.8, 1); // 101.2 - 98.4
    expect(star.onOffNetDiff).toBeCloseTo(12.0, 1);
    expect(bos.pillarPlayerId).toBe('p_star');
    expect(bos.pillarOnOffNetDiff).toBeCloseTo(12.0, 1);
    expect(bos.starDependencyIndex).not.toBeNull();
  });

  it('handles empty players and missing advanced layers without NaN or crashes', () => {
    const payload = buildZeroCostAnalyticsPayload({
      seasonLabel: '2026-27',
      teams: [
        {
          id: 't1',
          name: 'Empty Team',
          abbreviation: 'EMP',
          conference: 'East',
          wins: 0,
          losses: 0,
          avgPointsFor: 0,
          avgPointsAgainst: 0,
          netRtg: 0,
          games: [],
        },
      ],
      players: [
        {
          id: 'p0',
          name: 'Zero Minutes',
          teamId: 't1',
          teamAbbr: 'EMP',
          gamesPlayed: 0,
          games: [],
        },
      ],
      advancedCore: null,
      careerHistory: null,
      contracts: null,
      injuries: null,
    });

    expect(payload.players).toHaveLength(1);
    expect(payload.teams).toHaveLength(1);
    const p = payload.players[0];
    const t = payload.teams[0];
    expect(p.smoeEfg).toBeNull();
    expect(p.heliocentrismIndex).toBeNull();
    expect(p.foulMagnet36).toBeNull();
    expect(p.contractSurplusM).toBeNull();
    expect(t.injuredPayrollM).toBe(0);
    expect(Number.isNaN(t.pythagoreanWins)).toBe(false);
    expect(Number.isNaN(t.luckWinsDelta)).toBe(false);
  });

  it('computes Playoff Riser from real seasons[] careerHistory schema and guards zero optical tracking to null', () => {
    const input = buildSampleInput();
    // Replace legacy careerHistory with real nba-career-history.json.gz seasons[] format
    input.careerHistory = {
      players: {
        '999999': {
          playerId: '999999',
          name: 'Jayson Tatum', // matched via name fallback too
          regular: {
            seasons: [
              { gp: 80, pts: 1840, reb: 560, ast: 320, tov: 200, fga: 1400, fta: 400 },
              { gp: 70, pts: 1750, reb: 560, ast: 350, tov: 175, fga: 1300, fta: 380 },
            ],
          },
          playoffs: {
            seasons: [
              { gp: 20, pts: 560, reb: 180, ast: 110, tov: 48, fga: 390, fta: 140 },
              { gp: 15, pts: 420, reb: 135, ast: 85, tov: 36, fga: 295, fta: 105 },
            ],
          },
        },
      },
    };
    // Simulate missing optical tracking sub-endpoints (all zeros like NBA.com SpeedDistance/Possessions)
    input.advancedCore!.tracking!.player = [
      {
        entityId: 'p_star',
        entityName: 'Jayson Tatum',
        teamId: '1610612738',
        teamAbbr: 'BOS',
        min: 36,
        drives: 14.2,
        pullUpFga: 7.5,
        timeOfPoss: 0,
        avgDribPerTouch: 0,
        avgSecPerTouch: 0,
        catchShootFga: 0,
        catchShootEfgPct: 0,
        ptsPerTouch: 0,
        potentialAst: 11.5,
        secondaryAst: 1.4,
        astPtsCreated: 15.6,
        distMiles: 0,
        avgSpeed: 0,
      },
    ];

    const payload = buildZeroCostAnalyticsPayload(input);
    const star = payload.players.find((p) => p.playerId === 'p_star')!;

    expect(star.playoffGames).toBe(35);
    expect(star.regularGamesCareer).toBe(150);
    expect(star.poPtsDelta).toBeGreaterThan(3);
    expect(star.playoffRiserScore).toBeGreaterThan(2);
    expect(star.playoffTier).toBe('Playoff Riser');

    // Optical tracking zeros must become null (never 0.00)
    expect(star.milesPer36).toBeNull();
    expect(star.avgSpeed).toBeNull();
    expect(star.timeOfPossPg).toBeNull();
    expect(star.avgDribPerTouch).toBeNull();
    expect(star.catchShootEfgPct).toBeNull();
    // Heliocentrism still computes using real drives/pullUp/pctUast/usg
    expect(star.heliocentrismIndex).not.toBeNull();
  });

  it('detects constant-placeholder team buckets and aggregates real player shotZones/defense/violations', () => {
    const teams = Array.from({ length: 12 }, (_, idx) => {
      const abbr = `T${String(idx + 1).padStart(2, '0')}`;
      return {
        id: String(100 + idx),
        name: `Team ${idx + 1}`,
        abbreviation: abbr,
        conference: idx < 6 ? 'East' : 'West',
        wins: 30 + idx,
        losses: 30 - idx,
        avgPointsFor: 112 + idx * 0.5,
        avgPointsAgainst: 112 - idx * 0.4,
        netRtg: idx - 5,
        astPg: 25 + idx * 0.2,
        games: [
          { date: '2026-11-01', pointsFor: 105, pointsAgainst: 102, won: true },
          { date: '2026-11-03', pointsFor: 101, pointsAgainst: 104, won: false },
          { date: '2026-11-05', pointsFor: 110, pointsAgainst: 108, won: idx % 2 === 0 },
        ],
      };
    });

    // All 12 team buckets have identical placeholder values
    const placeholderShotZones = teams.map((t) => ({
      entityId: t.id,
      teamAbbr: t.abbreviation,
      restrictedArea: { fgm: 1000, fga: 1500, fgPct: 65.9 },
      paintNonRa: { fgm: 400, fga: 900, fgPct: 44.4 },
      midRange: { fgm: 300, fga: 700, fgPct: 42.9 },
      leftCorner3: { fgm: 150, fga: 380, fgPct: 39.5 },
      rightCorner3: { fgm: 150, fga: 380, fgPct: 39.5 },
      aboveBreak3: { fgm: 600, fga: 1650, fgPct: 36.4 },
    }));

    // Real differentiated player shotZones
    const realPlayerShotZones = teams.map((t, idx) => ({
      entityId: `p_${idx}`,
      entityName: `Player ${idx}`,
      teamAbbr: t.abbreviation,
      restrictedArea: { fgm: 100 + idx * 8, fga: 200, fgPct: 50 + idx * 4 },
      paintNonRa: { fgm: 40, fga: 100, fgPct: 40 },
      midRange: { fgm: 30, fga: 80, fgPct: 37.5 },
      leftCorner3: { fgm: 20 + idx, fga: 60, fgPct: ((20 + idx) / 60) * 100 },
      rightCorner3: { fgm: 20, fga: 60, fgPct: 33.3 },
      aboveBreak3: { fgm: 60 + idx * 2, fga: 200, fgPct: 30 + idx },
    }));

    const payload = buildZeroCostAnalyticsPayload({
      seasonLabel: '2026-27',
      teams,
      players: teams.map((t, idx) => ({
        id: `p_${idx}`,
        name: `Player ${idx}`,
        teamId: t.id,
        teamAbbr: t.abbreviation,
        gamesPlayed: 50,
        averages: { minutes: 30, points: 18, assists: 5, tsPct: 58, usgEst: 22, gameScore: 14 },
        games: [],
      })),
      advancedCore: {
        shotZones: { team: placeholderShotZones, player: realPlayerShotZones },
        clutch: {
          team: teams.map((t) => ({ entityId: t.id, teamAbbr: t.abbreviation, gp: 25, wPct: 54.2 })),
        },
      },
    });

    const smoeValues = new Set(payload.teams.map((t) => t.smoeEfg));
    expect(smoeValues.size).toBeGreaterThan(5);
    const t01 = payload.teams.find((t) => t.teamAbbr === 'T01')!;
    const t12 = payload.teams.find((t) => t.teamAbbr === 'T12')!;
    expect(t12.smoeEfg!).toBeGreaterThan(t01.smoeEfg!);
    // Clutch falls back to real close games (margin <= 5) instead of constant 54.2%
    expect(t01.clutchWinPct).toBeCloseTo(66.7, 1);
    expect(t12.clutchWinPct).toBeCloseTo(33.3, 1);
  });
});

