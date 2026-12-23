import { describe, expect, it } from 'vitest';
import type { PlayerSummary } from '../src/types/nba';
import {
  formatCountryWithFlag,
  isInternationalCountry,
  resolveCountryMeta,
} from '../src/utils/countryFlags';
import {
  buildGridConfigSignature,
  DEFAULT_GAMES_CONFIG_VALUES,
  DEFAULT_GRID_CATEGORIES,
  gridConfigNeedsHistoryIndex,
  normalizeGamesConfig,
  type GridHistoryIndexPayload,
} from '../src/utils/gamesConfig';
import {
  buildGridCriteriaCatalog,
  generateNbaGrid,
  validateGridCellGuess,
} from '../src/utils/nbaGridEngine';
import { NBA_TEAMS_MAP } from '../src/utils/teamLogos';

function makeMockLeaguePlayers(count = 72): {
  players: PlayerSummary[];
  historyIndex: GridHistoryIndexPayload;
} {
  const teamAbbrs = Object.keys(NBA_TEAMS_MAP).slice(0, 12);
  const countries = ['USA', 'USA', 'USA', 'France', 'Canada', 'Spain', 'Serbia', 'Australia'];
  const positions = ['G', 'G-F', 'F', 'F-C', 'C'];
  const heights = [`6' 1"`, `6' 4"`, `6' 7"`, `6' 10"`, `7' 0"`];

  const players: PlayerSummary[] = [];
  const historyPlayers: GridHistoryIndexPayload['players'] = {};

  for (let i = 0; i < count; i++) {
    const teamAbbr = teamAbbrs[i % teamAbbrs.length];
    const meta = NBA_TEAMS_MAP[teamAbbr];
    const id = `p-${i + 1}`;
    const ppg = 10 + (i % 18); // 10..27
    const rpg = 3 + (i % 9); // 3..11
    const apg = 2 + (i % 7); // 2..8
    const spg = 0.6 + ((i % 12) * 0.12);
    const bpg = 0.3 + ((i % 10) * 0.14);
    const fg3m = i % 3 === 0 ? 2.4 : i % 2 === 0 ? 1.6 : 0.6;
    const fgPct = 44 + (i % 14); // 44..57
    const fg3Pct = 33 + (i % 11); // 33..43
    const ftPct = 74 + (i % 16); // 74..89
    const tsPct = 54 + (i % 12); // 54..65
    const mpg = 22 + (i % 14);

    const games = Array.from({ length: 12 }, (_, gIdx) => ({
      gameId: `g-${id}-${gIdx}`,
      date: `2026-11-${String(10 + gIdx).padStart(2, '0')}`,
      seasonLabel: '2026-27',
      opponent: teamAbbrs[(i + 1) % teamAbbrs.length],
      isHome: gIdx % 2 === 0,
      result: (gIdx % 2 === 0 ? 'W' : 'L') as 'W' | 'L',
      minutes: mpg,
      points: ppg,
      rebounds: rpg,
      assists: apg,
      steals: spg,
      blocks: bpg,
      turnovers: 2,
      fgm: Math.round(ppg * 0.36),
      fga: Math.round((ppg * 0.36) / (fgPct / 100)),
      fg3m: Math.round(fg3m),
      fg3a: Math.max(1, Math.round(fg3m / (fg3Pct / 100))),
      ftm: 3,
      fta: Math.max(3, Math.round(3 / (ftPct / 100))),
      plusMinus: 2,
    }));

    players.push({
      id,
      name: `Jugador Prueba ${i + 1}`,
      teamId: String(meta.nbaId),
      teamAbbr,
      teamName: meta.name,
      position: positions[i % positions.length],
      height: heights[i % heights.length],
      country: countries[i % countries.length],
      birthYear: 1994 + (i % 11),
      gamesPlayed: 12,
      minutesAvg: mpg,
      ptsAvg: ppg,
      rebAvg: rpg,
      astAvg: apg,
      stlAvg: spg,
      blkAvg: bpg,
      fgPct,
      fg3Pct,
      ftPct,
      tsPct,
      games,
    } as unknown as PlayerSummary);

    historyPlayers[id] = {
      prev2526: {
        gp: 62,
        mpg: Math.max(18, mpg - 1),
        ppg: Math.max(8, ppg - 1),
        rpg: Math.max(2, rpg - 0.5),
        apg: Math.max(1, apg - 0.5),
        spg: Number(spg.toFixed(1)),
        bpg: Number(bpg.toFixed(1)),
        fg3mPg: fg3m,
        fgPct,
        fg3Pct,
        ftPct,
        tsPct,
      },
      career: {
        gp: 220 + (i % 6) * 80,
        seasonsCount: 4 + (i % 6),
        mpg,
        ppg: Math.max(9, ppg - 1.5),
        rpg,
        apg,
        spg: Number(spg.toFixed(1)),
        bpg: Number(bpg.toFixed(1)),
        fg3mPg: fg3m,
        fgPct,
        fg3Pct,
        ftPct,
        tsPct,
        totalPts: 3500 + (i % 5) * 2500,
        totalReb: 1200 + i * 30,
        totalAst: 900 + i * 25,
        total3pm: 300 + i * 12,
      },
    };
  }

  return {
    players,
    historyIndex: {
      generatedAt: '2026-12-17T00:00:00.000Z',
      playerCount: players.length,
      players: historyPlayers,
    },
  };
}

describe('Country flags helper (Mystery Player Clue #4 & Grid nationality)', () => {
  it('maps NBA countries to official flags and localized Spanish labels', () => {
    expect(formatCountryWithFlag('Spain')).toBe('🇪🇸 España');
    expect(formatCountryWithFlag('France')).toBe('🇫🇷 Francia');
    expect(formatCountryWithFlag('Serbia')).toBe('🇷🇸 Serbia');
    expect(formatCountryWithFlag('USA')).toBe('🇺🇸 Estados Unidos');
    expect(isInternationalCountry('USA')).toBe(false);
    expect(isInternationalCountry('Slovenia')).toBe(true);
    expect(resolveCountryMeta('').labelEs).toBe('Sin dato');
  });
});

describe('GamesConfig Grid defaults, normalization, and signature', () => {
  it('defaults to 2026-27 only, basic stats only, and medium (>=3) difficulty', () => {
    const cfg = normalizeGamesConfig(null);
    expect(cfg.gridSeasons).toEqual(['2026-27']);
    expect(cfg.gridDifficultyPreset).toBe('medium');
    expect(cfg.gridMinCandidatesPerCell).toBe(3);
    expect(cfg.gridCategories).toEqual(DEFAULT_GRID_CATEGORIES);
    expect(cfg.gridCategories.basicStats).toBe(true);
    expect(cfg.gridCategories.advancedStats).toBe(false);
    expect(cfg.gridCategories.nationality).toBe(false);
    expect(gridConfigNeedsHistoryIndex(cfg)).toBe(false);
  });

  it('guards against empty seasons or all-disabled categories and tracks custom min candidates', () => {
    const cfg = normalizeGamesConfig({
      gridSeasons: [],
      gridDifficultyPreset: 'medium',
      gridMinCandidatesPerCell: 4,
      gridCategories: {
        basicStats: false,
        advancedStats: false,
        team: false,
        conferenceDiv: false,
        nationality: false,
        salary: false,
        draft: false,
        profile: false,
      },
    });
    expect(cfg.gridSeasons).toEqual(['2026-27']);
    expect(cfg.gridDifficultyPreset).toBe('custom');
    expect(cfg.gridMinCandidatesPerCell).toBe(4);
    expect(cfg.gridCategories.basicStats).toBe(true);
    expect(cfg.gridCategories.team).toBe(true);
  });

  it('detects when history index is required and changes config signature when Grid settings change', () => {
    const baseSig = buildGridConfigSignature(DEFAULT_GAMES_CONFIG_VALUES);
    const multiSeasonCfg = normalizeGamesConfig({
      gridSeasons: ['2026-27', '2025-26', 'career'],
    });
    expect(gridConfigNeedsHistoryIndex(multiSeasonCfg)).toBe(true);
    expect(buildGridConfigSignature(multiSeasonCfg)).not.toBe(baseSig);
  });
});

describe('3x3 NBA Grid Engine with multi-season criteria, ratios & minimum options', () => {
  it('uses ONLY basic ratios by default (no advanced TS%/Stocks criteria) and tags stats with 26-27', () => {
    const { players } = makeMockLeaguePlayers(72);
    const { grid } = generateNbaGrid({
      allPlayers: players,
      contractsData: null,
      draftData: null,
      gamesConfig: DEFAULT_GAMES_CONFIG_VALUES,
      seedKey: 'test:default:2026-12-17',
      dateIso: '2026-12-17',
      isPractice: false,
    });
    expect(grid).not.toBeNull();
    if (!grid) return;

    const allCriteria = [...grid.rows, ...grid.cols];
    const statCriteria = allCriteria.filter((c) => c.group === 'stat');
    expect(statCriteria.length).toBeGreaterThan(0);
    for (const sc of statCriteria) {
      expect(sc.statTier).toBe('basic');
      expect(sc.seasonTag).toBe('26-27');
    }
    // Every cell meets the configured medium (>=3) minimum candidates
    for (const cands of Object.values(grid.candidatesByCell)) {
      expect(cands.length).toBeGreaterThanOrEqual(grid.effectiveMinCandidates);
    }
  });

  it('builds explicit 25-26 and Carrera stat criteria plus nationality criteria when enabled in Admin', () => {
    const { players, historyIndex } = makeMockLeaguePlayers(84);
    const customCfg = normalizeGamesConfig({
      gridSeasons: ['2026-27', '2025-26', 'career'],
      gridDifficultyPreset: 'easy',
      gridMinCandidatesPerCell: 5,
      gridCategories: {
        basicStats: true,
        advancedStats: true,
        team: true,
        conferenceDiv: true,
        nationality: true,
        salary: false,
        draft: false,
        profile: true,
      },
    });

    const { grid, profilesById } = generateNbaGrid({
      allPlayers: players,
      contractsData: null,
      draftData: null,
      historyIndex,
      gamesConfig: customCfg,
      seedKey: 'test:multi:2026-12-17',
      dateIso: '2026-12-17',
      isPractice: false,
    });

    expect(grid).not.toBeNull();
    const catalog = buildGridCriteriaCatalog(
      Array.from(profilesById.values()),
      false,
      false,
      customCfg
    );
    expect(catalog.some((c) => c.seasonTag === '25-26')).toBe(true);
    expect(catalog.some((c) => c.seasonTag === 'Carrera')).toBe(true);
    expect(catalog.some((c) => c.statTier === 'advanced')).toBe(true);
    expect(catalog.some((c) => c.group === 'nationality' && c.flag)).toBe(true);

    if (grid) {
      expect(grid.targetMinCandidates).toBe(5);
      for (const cands of Object.values(grid.candidatesByCell)) {
        expect(cands.length).toBeGreaterThanOrEqual(grid.effectiveMinCandidates);
      }

      // Validate a real sample solution player returns rarityPct & candidateRank
      const samplePid = grid.sampleSolution['0-0'];
      const sampleProfile = profilesById.get(samplePid)!;
      const res = validateGridCellGuess({
        grid,
        rowIdx: 0,
        colIdx: 0,
        playerProfile: sampleProfile,
        alreadyUsedPlayerIds: new Set(),
      });
      expect(res.valid).toBe(true);
      expect(res.rarityPct).toBeGreaterThanOrEqual(1);
      expect(res.rarityPct).toBeLessThanOrEqual(72);
      expect(res.candidateRank).toBeGreaterThanOrEqual(1);
      expect(res.candidateCount).toBeGreaterThanOrEqual(1);
    }
  });

  it('incluye jugadores 25-26 sin partidos aún en 26-27 (ej. DiVincenzo) y equipos 25-26 en la Rejilla', () => {
    const { players, historyIndex } = makeMockLeaguePlayers(72);

    // Donte DiVincenzo: NO presente en players (0 PJ en 26-27), sí en historyIndex con MIN y 3.0 3PM en 25-26
    historyIndex.players['1628978'] = {
      prev2526: {
        gp: 82,
        mpg: 30.5,
        ppg: 12.2,
        rpg: 4.1,
        apg: 3.8,
        spg: 1.3,
        bpg: 0.4,
        fg3mPg: 3.0,
        fgPct: 40.6,
        fg3Pct: 37.9,
        ftPct: 74.3,
        tsPct: 56.7,
      },
      career: {
        gp: 420,
        mpg: 25.0,
        ppg: 11.2,
        rpg: 4.3,
        apg: 3.0,
        spg: 1.2,
        bpg: 0.3,
        fg3mPg: 2.3,
        fgPct: 42.5,
        fg3Pct: 37.6,
        ftPct: 76.5,
        tsPct: 56.8,
        seasonsCount: 8,
        totalPts: 4700,
      },
      teams2526: ['MIN'],
      careerTeams: ['MIL', 'SAC', 'GSW', 'NYK', 'MIN'],
      bio: {
        name: 'Donte DiVincenzo',
        teamAbbr: 'MIN',
        position: 'G',
        height: '6-4',
        country: 'USA',
        birthYear: 1997,
        draftYear: 2018,
      },
    };

    // Jugador activo que jugó en MIN en 25-26 pero cambió de equipo en 26-27
    const tradedPlayer = players[0];
    historyIndex.players[tradedPlayer.id] = {
      ...historyIndex.players[tradedPlayer.id],
      teams2526: ['MIN'],
      careerTeams: ['MIN', tradedPlayer.teamAbbr],
    };

    const cfg = normalizeGamesConfig({
      gridSeasons: ['2026-27', '2025-26'],
    });

    const { profilesById } = generateNbaGrid({
      allPlayers: players,
      contractsData: null,
      draftData: null,
      historyIndex,
      gamesConfig: cfg,
      seedKey: 'test:divincenzo:2026-12-21',
      dateIso: '2026-12-21',
      isPractice: false,
    });

    const divProfile = profilesById.get('1628978');
    expect(divProfile).toBeDefined();
    expect(divProfile?.name).toBe('Donte DiVincenzo');
    expect(divProfile?.isHistoricalOnly).toBe(true);
    expect(divProfile?.effectivePpg).toBe(12.2);

    const catalog = buildGridCriteriaCatalog(
      Array.from(profilesById.values()),
      false,
      false,
      cfg
    );
    const minTeam = catalog.find((c) => c.id === 'team:MIN');
    const threePm2526 = catalog.find((c) => c.id === 'stat:2025-26:3pm1_5');
    expect(threePm2526).toBeDefined();
    expect(threePm2526!.matches(divProfile!)).toBe(true);
    if (minTeam) {
      expect(minTeam.matches(divProfile!)).toBe(true);
      expect(minTeam.matches(profilesById.get(tradedPlayer.id)!)).toBe(true);
    }
  });
});

