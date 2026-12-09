import type {
  DraftHistoryPayload,
  LeagueContractsPayload,
  PlayerSummary,
} from '../types/nba';
import {
  buildMysteryPlayerProfile,
  fnv1a32,
  mulberry32,
  type MysteryPlayerFactProfile,
} from './mysteryPlayerEngine';
import { NBA_DIVISIONS_LIST, NBA_TEAMS_MAP } from './teamLogos';

export type GridCriterionGroup = 'team' | 'geo' | 'stat' | 'salary' | 'draft' | 'profile';

export interface GridCriterion {
  id: string;
  group: GridCriterionGroup;
  label: string;
  shortLabel: string;
  hint: string;
  teamAbbr?: string;
  exclusivityTag?: string;
  matches: (p: MysteryPlayerFactProfile) => boolean;
}

export interface GeneratedNbaGrid {
  seedKey: string;
  dateIso: string | null;
  isPractice: boolean;
  rows: [GridCriterion, GridCriterion, GridCriterion];
  cols: [GridCriterion, GridCriterion, GridCriterion];
  /** Candidate player IDs per cell key "r-c" */
  candidatesByCell: Record<string, string[]>;
  /** Guaranteed valid distinct 9-player example solution */
  sampleSolution: Record<string, string>;
}

export interface GridGuessValidationResult {
  valid: boolean;
  reason?: string;
  rarityPct?: number;
  candidateCount?: number;
}

export function buildGridCriteriaCatalog(
  profiles: MysteryPlayerFactProfile[],
  hasContracts: boolean,
  hasDraft: boolean
): GridCriterion[] {
  const criteria: GridCriterion[] = [];

  // 1. Teams (only franchises with enough players in the pool)
  for (const abbr of Object.keys(NBA_TEAMS_MAP)) {
    const meta = NBA_TEAMS_MAP[abbr];
    const count = profiles.filter((p) => p.teamAbbr === abbr).length;
    if (count >= 4) {
      criteria.push({
        id: `team:${abbr}`,
        group: 'team',
        label: meta.name,
        shortLabel: abbr,
        hint: `Juega en ${meta.name} en 2026-27`,
        teamAbbr: abbr,
        exclusivityTag: 'team',
        matches: (p) => p.teamAbbr === abbr,
      });
    }
  }

  // 2. Conferences & Divisions
  criteria.push(
    {
      id: 'geo:conf:Este',
      group: 'geo',
      label: 'Conferencia Este',
      shortLabel: 'Conf. Este',
      hint: 'Franquicia de la Conferencia Este',
      exclusivityTag: 'conf',
      matches: (p) => p.conference === 'Este',
    },
    {
      id: 'geo:conf:Oeste',
      group: 'geo',
      label: 'Conferencia Oeste',
      shortLabel: 'Conf. Oeste',
      hint: 'Franquicia de la Conferencia Oeste',
      exclusivityTag: 'conf',
      matches: (p) => p.conference === 'Oeste',
    }
  );

  for (const div of NBA_DIVISIONS_LIST) {
    criteria.push({
      id: `geo:div:${div}`,
      group: 'geo',
      label: `Div. ${div}`,
      shortLabel: `Div. ${div}`,
      hint: `Juega en la División ${div}`,
      exclusivityTag: 'div',
      matches: (p) => p.division === div,
    });
  }

  // 3. 2026-27 Season Stats
  const statCriteria: GridCriterion[] = [
    {
      id: 'stat:ppg20',
      group: 'stat',
      label: '≥ 20 PTS/P',
      shortLabel: '≥20 PTS',
      hint: 'Promedia 20.0 o más puntos por partido en 2026-27',
      exclusivityTag: 'ppg',
      matches: (p) => p.ppg >= 20,
    },
    {
      id: 'stat:ppg15',
      group: 'stat',
      label: '≥ 15 PTS/P',
      shortLabel: '≥15 PTS',
      hint: 'Promedia 15.0 o más puntos por partido en 2026-27',
      exclusivityTag: 'ppg',
      matches: (p) => p.ppg >= 15,
    },
    {
      id: 'stat:rpg7',
      group: 'stat',
      label: '≥ 7 REB/P',
      shortLabel: '≥7 REB',
      hint: 'Promedia 7.0 o más rebotes por partido en 2026-27',
      exclusivityTag: 'rpg',
      matches: (p) => p.rpg >= 7,
    },
    {
      id: 'stat:apg5',
      group: 'stat',
      label: '≥ 5 AST/P',
      shortLabel: '≥5 AST',
      hint: 'Promedia 5.0 o más asistencias por partido en 2026-27',
      exclusivityTag: 'apg',
      matches: (p) => p.apg >= 5,
    },
    {
      id: 'stat:fg3m2',
      group: 'stat',
      label: '≥ 2.0 3PM/P',
      shortLabel: '≥2.0 3PM',
      hint: 'Anota al menos 2.0 triples por partido en 2026-27',
      exclusivityTag: '3p',
      matches: (p) => p.fg3mPg >= 2.0,
    },
    {
      id: 'stat:fg3pct38',
      group: 'stat',
      label: '≥ 38% en Triples',
      shortLabel: '≥38% T3',
      hint: 'Tira con 38.0% o más en triples en 2026-27 (mín. 1.0 3PM/P)',
      exclusivityTag: '3p',
      matches: (p) => p.fg3Pct >= 38 && p.fg3mPg >= 1.0,
    },
    {
      id: 'stat:ts60',
      group: 'stat',
      label: '≥ 60% TS%',
      shortLabel: '≥60% TS',
      hint: 'Eficiencia real True Shooting de 60.0% o superior en 2026-27',
      exclusivityTag: 'eff',
      matches: (p) => p.tsPct >= 60,
    },
    {
      id: 'stat:fg50',
      group: 'stat',
      label: '≥ 50% en TC',
      shortLabel: '≥50% TC',
      hint: 'Acierto en tiros de campo de 50.0% o superior en 2026-27',
      exclusivityTag: 'eff',
      matches: (p) => p.fgPct >= 50,
    },
    {
      id: 'stat:stocks2',
      group: 'stat',
      label: '≥ 1.8 ROB+TAP',
      shortLabel: '≥1.8 Stocks',
      hint: 'Suma al menos 1.8 robos + tapones por partido en 2026-27',
      exclusivityTag: 'def',
      matches: (p) => p.spg + p.bpg >= 1.8,
    },
    {
      id: 'stat:blk1',
      group: 'stat',
      label: '≥ 1.0 TAP/P',
      shortLabel: '≥1.0 TAP',
      hint: 'Promedia al menos 1.0 tapón por partido en 2026-27',
      exclusivityTag: 'def',
      matches: (p) => p.bpg >= 1.0,
    },
    {
      id: 'stat:max30',
      group: 'stat',
      label: 'Partido ≥ 30 PTS',
      shortLabel: 'Máx ≥30P',
      hint: 'Ha anotado 30 o más puntos en un partido esta temporada 2026-27',
      exclusivityTag: 'peak',
      matches: (p) => p.season27MaxPts >= 30,
    },
  ];
  criteria.push(...statCriteria);

  // 4. Salary 2026-27 (when contracts loaded)
  if (hasContracts) {
    criteria.push(
      {
        id: 'salary:30m',
        group: 'salary',
        label: 'Salario ≥ 30M$',
        shortLabel: '≥30M$',
        hint: 'Contrato 2026-27 de 30 millones o más',
        exclusivityTag: 'salary',
        matches: (p) => p.salaryM !== null && p.salaryM >= 30,
      },
      {
        id: 'salary:20m',
        group: 'salary',
        label: 'Salario ≥ 20M$',
        shortLabel: '≥20M$',
        hint: 'Contrato 2026-27 de 20 millones o más',
        exclusivityTag: 'salary',
        matches: (p) => p.salaryM !== null && p.salaryM >= 20,
      },
      {
        id: 'salary:under12m',
        group: 'salary',
        label: 'Salario ≤ 12M$',
        shortLabel: '≤12M$',
        hint: 'Contrato 2026-27 de 12 millones o menos',
        exclusivityTag: 'salary',
        matches: (p) => p.salaryM !== null && p.salaryM > 0 && p.salaryM <= 12,
      }
    );
  }

  // 5. Draft Criteria (when draft history loaded)
  if (hasDraft) {
    criteria.push(
      {
        id: 'draft:top10',
        group: 'draft',
        label: 'Top 10 del Draft',
        shortLabel: 'Top 10 Draft',
        hint: 'Elegido entre los picks #1 y #10 del Draft NBA',
        exclusivityTag: 'draft_pick',
        matches: (p) => p.draftPick !== null && p.draftPick <= 10,
      },
      {
        id: 'draft:lotto',
        group: 'draft',
        label: 'Lotería (Top 14)',
        shortLabel: 'Top 14 Draft',
        hint: 'Elegido en lotería del Draft (picks #1 a #14)',
        exclusivityTag: 'draft_pick',
        matches: (p) => p.draftPick !== null && p.draftPick <= 14,
      },
      {
        id: 'draft:r2_undrafted',
        group: 'draft',
        label: '2ª Ronda / Undrafted',
        shortLabel: '2ªR / Undrafted',
        hint: 'Elegido en 2ª ronda (pick > 30) o no elegido (Undrafted)',
        exclusivityTag: 'draft_pick',
        matches: (p) => p.isUndrafted || (p.draftRound !== null && p.draftRound >= 2),
      },
      {
        id: 'draft:post2021',
        group: 'draft',
        label: 'Draft 2021+',
        shortLabel: 'Draft 21+',
        hint: 'Seleccionado en el Draft de 2021 o posterior',
        exclusivityTag: 'draft_year',
        matches: (p) => p.draftYear !== null && p.draftYear >= 2021,
      }
    );
  }

  // 6. Profile Criteria (age / position)
  criteria.push(
    {
      id: 'profile:age_u24',
      group: 'profile',
      label: 'Edad ≤ 24 años',
      shortLabel: '≤24 años',
      hint: 'Jugador joven de 24 años o menos en 2026',
      exclusivityTag: 'age',
      matches: (p) => p.age !== null && p.age <= 24,
    },
    {
      id: 'profile:age_30p',
      group: 'profile',
      label: 'Veterano ≥ 30 años',
      shortLabel: '≥30 años',
      hint: 'Jugador veterano de 30 años o más en 2026',
      exclusivityTag: 'age',
      matches: (p) => p.age !== null && p.age >= 30,
    },
    {
      id: 'profile:guard',
      group: 'profile',
      label: 'Exterior (Base/Escolta)',
      shortLabel: 'Guard (G)',
      hint: 'Posición exterior (G o G-F)',
      exclusivityTag: 'pos',
      matches: (p) => p.positionRoles.includes('G'),
    },
    {
      id: 'profile:big',
      group: 'profile',
      label: 'Interior (Pívot/AP)',
      shortLabel: 'Interior (C)',
      hint: 'Posición interior (C o F-C)',
      exclusivityTag: 'pos',
      matches: (p) => p.positionRoles.includes('C'),
    }
  );

  // Filter out any criteria that have fewer than 6 matching players in this dataset
  return criteria.filter((c) => profiles.filter(c.matches).length >= 6);
}

/**
 * Exact bipartite matching (Kuhn's algorithm) guaranteeing 9 distinct players
 * can solve the 3x3 board simultaneously.
 */
function findDistinctNineSolution(
  candidatesByCell: Record<string, string[]>
): Record<string, string> | null {
  const cellKeys: string[] = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      cellKeys.push(`${r}-${c}`);
    }
  }

  // Sort cells by fewest candidates first for faster convergence
  const orderedCells = [...cellKeys].sort(
    (a, b) => (candidatesByCell[a]?.length || 0) - (candidatesByCell[b]?.length || 0)
  );

  const playerToCell = new Map<string, string>();
  const cellToPlayer = new Map<string, string>();

  function dfs(cellKey: string, visited: Set<string>): boolean {
    const cands = candidatesByCell[cellKey] || [];
    for (const playerId of cands) {
      if (visited.has(playerId)) continue;
      visited.add(playerId);
      const assignedCell = playerToCell.get(playerId);
      if (!assignedCell || dfs(assignedCell, visited)) {
        playerToCell.set(playerId, cellKey);
        cellToPlayer.set(cellKey, playerId);
        return true;
      }
    }
    return false;
  }

  for (const ck of orderedCells) {
    if (!dfs(ck, new Set())) {
      return null;
    }
  }

  const out: Record<string, string> = {};
  for (const ck of cellKeys) {
    const pid = cellToPlayer.get(ck);
    if (!pid) return null;
    out[ck] = pid;
  }
  return out;
}

function areAxesCompatible(rows: GridCriterion[], cols: GridCriterion[]): boolean {
  const all = [...rows, ...cols];
  const ids = new Set(all.map((x) => x.id));
  if (ids.size !== 6) return false;

  // Never cross two franchises directly or two conferences directly
  for (const r of rows) {
    for (const c of cols) {
      if (r.group === 'team' && c.group === 'team') return false;
      if (r.group === 'team' && c.group === 'geo') return false;
      if (r.group === 'geo' && c.group === 'team') return false;
      if (r.group === 'geo' && c.group === 'geo') return false;
      if (r.exclusivityTag && c.exclusivityTag && r.exclusivityTag === c.exclusivityTag) {
        return false;
      }
    }
  }

  // Avoid two identical exclusivity tags on the same axis too (more varied puzzles)
  const checkAxis = (axis: GridCriterion[]) => {
    const tags = axis
      .map((a) => a.exclusivityTag)
      .filter((t): t is string => Boolean(t && t !== 'team'));
    return new Set(tags).size === tags.length;
  };
  return checkAxis(rows) && checkAxis(cols);
}

function pickRandomDistinct<T>(arr: T[], count: number, rand: () => number): T[] | null {
  if (arr.length < count) return null;
  const copy = [...arr];
  const out: T[] = [];
  for (let i = 0; i < count; i++) {
    const idx = Math.floor(rand() * copy.length);
    out.push(copy[idx]);
    copy.splice(idx, 1);
  }
  return out;
}

export function generateNbaGrid(params: {
  allPlayers: PlayerSummary[];
  contractsData: LeagueContractsPayload | null;
  draftData: DraftHistoryPayload | null;
  seedKey: string;
  dateIso: string | null;
  isPractice: boolean;
}): {
  grid: GeneratedNbaGrid | null;
  profilesById: Map<string, MysteryPlayerFactProfile>;
} {
  const { allPlayers, contractsData, draftData, seedKey, dateIso, isPractice } = params;
  const validPlayers = allPlayers.filter((p) => p && p.id && p.name && p.teamAbbr);

  const profiles = validPlayers.map((p) =>
    buildMysteryPlayerProfile(p, contractsData, draftData)
  );
  const profilesById = new Map(profiles.map((p) => [p.id, p]));

  if (profiles.length < 30) {
    return { grid: null, profilesById };
  }

  const hasContracts = Boolean(contractsData && contractsData.teams.length > 0);
  const hasDraft = Boolean(draftData && draftData.classes.length > 0);
  const catalog = buildGridCriteriaCatalog(profiles, hasContracts, hasDraft);

  const teamOrGeo = catalog.filter((c) => c.group === 'team' || c.group === 'geo');
  const teamOnly = catalog.filter((c) => c.group === 'team');
  const geoOnly = catalog.filter((c) => c.group === 'geo');
  const statCriteria = catalog.filter((c) => c.group === 'stat');
  const salaryDraftProfile = catalog.filter(
    (c) => c.group === 'salary' || c.group === 'draft' || c.group === 'profile'
  );
  const nonGeoCriteria = catalog.filter((c) => c.group !== 'team' && c.group !== 'geo');

  const rand = mulberry32(fnv1a32(`radarnba:grid:v1:${seedKey}`));

  const evaluateCandidateGrid = (
    rows: [GridCriterion, GridCriterion, GridCriterion],
    cols: [GridCriterion, GridCriterion, GridCriterion],
    minPerCell: number
  ): GeneratedNbaGrid | null => {
    if (!areAxesCompatible(rows, cols)) return null;
    const candidatesByCell: Record<string, string[]> = {};
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const key = `${r}-${c}`;
        const matches = profiles
          .filter((p) => rows[r].matches(p) && cols[c].matches(p))
          .sort((a, b) => b.ppg - a.ppg)
          .map((p) => p.id);
        if (matches.length < minPerCell) return null;
        candidatesByCell[key] = matches;
      }
    }
    const solution = findDistinctNineSolution(candidatesByCell);
    if (!solution) return null;
    return {
      seedKey,
      dateIso,
      isPractice,
      rows,
      cols,
      candidatesByCell,
      sampleSolution: solution,
    };
  };

  // Pass 1 (Ideal Mixed Grid):
  // Rows: 2 franchises + 1 conference/division (or 3 franchises/geo)
  // Cols: mixed stats + salary/draft/profile
  for (let attempt = 0; attempt < 240; attempt++) {
    let rowPick: GridCriterion[] | null = null;
    if (attempt < 150 && teamOnly.length >= 2 && geoOnly.length >= 1) {
      const t2 = pickRandomDistinct(teamOnly, 2, rand);
      const g1 = pickRandomDistinct(geoOnly, 1, rand);
      if (t2 && g1) rowPick = [t2[0], t2[1], g1[0]];
    } else {
      rowPick = pickRandomDistinct(teamOrGeo, 3, rand);
    }

    let colPick: GridCriterion[] | null = null;
    if (statCriteria.length >= 2 && salaryDraftProfile.length >= 1) {
      const s2 = pickRandomDistinct(statCriteria, 2, rand);
      const m1 = pickRandomDistinct(salaryDraftProfile, 1, rand);
      if (s2 && m1) colPick = [s2[0], m1[0], s2[1]];
    } else {
      colPick = pickRandomDistinct(nonGeoCriteria, 3, rand);
    }

    if (!rowPick || !colPick) continue;
    const minPerCell = attempt < 120 ? 2 : 1;
    const built = evaluateCandidateGrid(
      rowPick as [GridCriterion, GridCriterion, GridCriterion],
      colPick as [GridCriterion, GridCriterion, GridCriterion],
      minPerCell
    );
    if (built) return { grid: built, profilesById };
  }

  // Pass 2 (Safe Fallback using Conferences/Divisions + broad stats)
  const fallbackRows = pickRandomDistinct(geoOnly.length >= 3 ? geoOnly : teamOrGeo, 3, rand);
  const fallbackCols = pickRandomDistinct(nonGeoCriteria, 3, rand);
  if (fallbackRows && fallbackCols) {
    const built = evaluateCandidateGrid(
      fallbackRows as [GridCriterion, GridCriterion, GridCriterion],
      fallbackCols as [GridCriterion, GridCriterion, GridCriterion],
      1
    );
    if (built) return { grid: built, profilesById };
  }

  return { grid: null, profilesById };
}

export function validateGridCellGuess(params: {
  grid: GeneratedNbaGrid;
  rowIdx: number;
  colIdx: number;
  playerProfile: MysteryPlayerFactProfile;
  alreadyUsedPlayerIds: Set<string>;
}): GridGuessValidationResult {
  const { grid, rowIdx, colIdx, playerProfile, alreadyUsedPlayerIds } = params;
  if (alreadyUsedPlayerIds.has(playerProfile.id)) {
    return {
      valid: false,
      reason: `${playerProfile.name} ya ha sido utilizado en otra casilla de esta rejilla.`,
    };
  }

  const rowCrit = grid.rows[rowIdx];
  const colCrit = grid.cols[colIdx];
  const matchesRow = rowCrit.matches(playerProfile);
  const matchesCol = colCrit.matches(playerProfile);

  if (!matchesRow && !matchesCol) {
    return {
      valid: false,
      reason: `${playerProfile.name} (${playerProfile.teamAbbr}) no cumple «${rowCrit.shortLabel}» ni «${colCrit.shortLabel}».`,
    };
  }
  if (!matchesRow) {
    return {
      valid: false,
      reason: `${playerProfile.name} cumple «${colCrit.shortLabel}», pero no «${rowCrit.shortLabel}».`,
    };
  }
  if (!matchesCol) {
    return {
      valid: false,
      reason: `${playerProfile.name} cumple «${rowCrit.shortLabel}», pero no «${colCrit.shortLabel}».`,
    };
  }

  // Compute rarity % based on candidate rank within this cell (top scorer = more common, deeper rotation = rarer)
  const cellKey = `${rowIdx}-${colIdx}`;
  const candidates = grid.candidatesByCell[cellKey] || [playerProfile.id];
  const rankIdx = Math.max(0, candidates.indexOf(playerProfile.id));
  const total = Math.max(1, candidates.length);
  // 1st most famous player ~ 38%..62%, deep rotation pick ~ 2%..15%
  const normalizedRank = total === 1 ? 0 : rankIdx / (total - 1);
  const rarityPct = Math.max(
    1,
    Math.min(72, Math.round(58 - normalizedRank * 52 + (total <= 3 ? 12 : 0)))
  );

  return {
    valid: true,
    rarityPct,
    candidateCount: total,
  };
}

export function computeGridRarityScore(
  cells: Record<string, { rarityPct: number }>
): number {
  let sum = 0;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const ans = cells[`${r}-${c}`];
      sum += ans ? ans.rarityPct : 100;
    }
  }
  return Math.round(sum);
}

export function buildGridShareText(params: {
  dateIso: string | null;
  isPractice: boolean;
  cells: Record<string, { rarityPct: number }>;
}): string {
  const { dateIso, isPractice, cells } = params;
  const solved = Object.keys(cells).length;
  const rarityScore = computeGridRarityScore(cells);
  const title = isPractice
    ? `RadarNBA · Rejilla NBA 3×3 (Práctica)`
    : `RadarNBA · Rejilla NBA 3×3 (${dateIso || ''})`;
  const lines: string[] = [];
  for (let r = 0; r < 3; r++) {
    let line = '';
    for (let c = 0; c < 3; c++) {
      line += cells[`${r}-${c}`] ? '🟩' : '⬛';
    }
    lines.push(line);
  }
  return [title, `${solved}/9 · Rareza ${rarityScore} (menor es mejor)`, '', ...lines].join('\n');
}
