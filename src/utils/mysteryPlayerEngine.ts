import type {
  DraftHistoryPayload,
  LeagueContractsPayload,
  PlayerCareerProfile,
  PlayerSummary,
} from '../types/nba';
import {
  computePlayerSeason27Averages,
  type GamesConfigValues,
  type MysteryOpeningClueMode,
} from './gamesConfig';
import { resolvePlayerContractDraftProfile } from './playerContractDraftResolver';
import {
  getTeamConference,
  getTeamDivision,
  NBA_TEAMS_MAP,
  type NbaConferenceEs,
  type NbaDivisionEs,
} from './teamLogos';

export type GuessCellStatus = 'exact' | 'close' | 'miss';
export type GuessDirection = 'higher' | 'lower' | 'none';

export interface MysteryPlayerFactProfile {
  player: PlayerSummary;
  id: string;
  name: string;
  teamAbbr: string;
  teamName: string;
  conference: NbaConferenceEs;
  division: NbaDivisionEs;
  positionRaw: string;
  positionBucket: 'G' | 'G-F' | 'F' | 'F-C' | 'C';
  positionRoles: Array<'G' | 'F' | 'C'>;
  age: number | null;
  height: string;
  heightCm: number | null;
  country: string;
  salaryM: number | null;
  salaryDisplay: string;
  draftYear: number | null;
  draftRound: number | null;
  draftPick: number | null;
  isUndrafted: boolean;
  draftLabelShort: string;
  draftLabelFull: string;
  draftedByAbbr: string | null;
  gp: number;
  mpg: number;
  ppg: number;
  rpg: number;
  apg: number;
  spg: number;
  bpg: number;
  fg3mPg: number;
  fgPct: number;
  fg3Pct: number;
  ftPct: number;
  tsPct: number;
  season27MaxPts: number;
}

export interface MysteryGuessCellEvaluation {
  label: string;
  value: string;
  subvalue?: string;
  status: GuessCellStatus;
  direction: GuessDirection;
}

export interface MysteryGuessRow {
  guessProfile: MysteryPlayerFactProfile;
  isExactPlayer: boolean;
  cells: {
    team: MysteryGuessCellEvaluation;
    conference: MysteryGuessCellEvaluation;
    position: MysteryGuessCellEvaluation;
    age: MysteryGuessCellEvaluation;
    salary: MysteryGuessCellEvaluation;
    draft: MysteryGuessCellEvaluation;
    ppg: MysteryGuessCellEvaluation;
  };
}

export function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function parsePositionRoles(rawPos?: string | null): {
  bucket: 'G' | 'G-F' | 'F' | 'F-C' | 'C';
  roles: Array<'G' | 'F' | 'C'>;
} {
  const up = String(rawPos || '').toUpperCase().trim();
  const hasG = up.includes('G') || up.includes('PG') || up.includes('SG');
  const hasF = up.includes('F') || up.includes('SF') || up.includes('PF');
  const hasC = up.includes('C');

  if (hasG && hasF) return { bucket: 'G-F', roles: ['G', 'F'] };
  if (hasF && hasC) return { bucket: 'F-C', roles: ['F', 'C'] };
  if (hasC) return { bucket: 'C', roles: ['C'] };
  if (hasF) return { bucket: 'F', roles: ['F'] };
  return { bucket: 'G', roles: ['G'] };
}

export function formatSalaryM(salaryM: number | null): string {
  if (salaryM === null || !Number.isFinite(salaryM) || salaryM <= 0) return 'N/D';
  if (salaryM < 1) return `${Math.round(salaryM * 1000)}K$`;
  return `${salaryM.toFixed(1)}M$`;
}

export function getPlayerInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?.?.';
  if (parts.length === 1) return `${parts[0][0]?.toUpperCase() || '?'}.`;
  return `${parts[0][0]?.toUpperCase() || '?'}. ${parts[parts.length - 1][0]?.toUpperCase() || '?'}.`;
}

export function buildMysteryPlayerProfile(
  player: PlayerSummary,
  contractsData: LeagueContractsPayload | null,
  draftData: DraftHistoryPayload | null
): MysteryPlayerFactProfile {
  const avg = computePlayerSeason27Averages(player);
  const teamAbbr = (player.teamAbbr || '').toUpperCase();
  const teamName = NBA_TEAMS_MAP[teamAbbr]?.name || player.teamName || teamAbbr;
  const conference = (getTeamConference(teamAbbr) || 'Oeste') as NbaConferenceEs;
  const division = (getTeamDivision(teamAbbr) || 'Pacífico') as NbaDivisionEs;
  const pos = parsePositionRoles(player.position);

  const resolved = resolvePlayerContractDraftProfile(player, contractsData, draftData);
  const rawSalaryUsd = resolved.contract?.record?.salary ?? null;
  const salaryM =
    typeof rawSalaryUsd === 'number' && Number.isFinite(rawSalaryUsd) && rawSalaryUsd > 0
      ? Math.round((rawSalaryUsd / 1_000_000) * 10) / 10
      : null;

  let draftYear: number | null =
    typeof player.draftYear === 'number' && player.draftYear >= 1995 && player.draftYear <= 2026
      ? player.draftYear
      : null;
  let draftRound: number | null = null;
  let draftPick: number | null = null;
  let draftedByAbbr: string | null = null;
  let isUndrafted = false;

  if (resolved.draft?.pick) {
    draftYear = resolved.draft.pick.year;
    draftRound = resolved.draft.pick.round;
    draftPick = resolved.draft.pick.overall;
    draftedByAbbr = resolved.draft.pick.draftedByTeamAbbr || null;
    isUndrafted = false;
  } else if (draftData && resolved.isUndrafted) {
    isUndrafted = true;
  }

  let draftLabelShort = 'N/D';
  let draftLabelFull = 'Sin datos de Draft registrados';
  if (draftYear && draftPick) {
    draftLabelShort = `${draftYear} #${draftPick}`;
    draftLabelFull = `Draft ${draftYear} · ${draftRound === 1 ? '1ª Ronda' : '2ª Ronda'} · Pick #${draftPick}${draftedByAbbr ? ` (${draftedByAbbr})` : ''}`;
  } else if (isUndrafted) {
    draftLabelShort = 'Undrafted';
    draftLabelFull = 'No elegido en el Draft (Undrafted)';
  } else if (draftYear) {
    draftLabelShort = `${draftYear}`;
    draftLabelFull = `Generación ${draftYear}`;
  }

  const age =
    typeof player.birthYear === 'number' && player.birthYear >= 1975 && player.birthYear <= 2008
      ? 2026 - player.birthYear
      : null;

  let season27MaxPts = 0;
  for (const g of player.games || []) {
    if (Number(g.points || 0) > season27MaxPts) {
      season27MaxPts = Number(g.points || 0);
    }
  }

  let heightCm: number | null = null;
  if (typeof player.height === 'string' && player.height.trim()) {
    const hRaw = player.height.trim();
    const imperial = hRaw.match(/^(\d+)\s*['’-]\s*(\d+)/);
    if (imperial) {
      const feet = Number(imperial[1]);
      const inches = Number(imperial[2]);
      if (Number.isFinite(feet) && Number.isFinite(inches)) {
        heightCm = Math.round((feet * 12 + inches) * 2.54);
      }
    } else {
      const metric = hRaw.match(/(\d+(?:[.,]\d+)?)\s*m/i);
      if (metric) {
        const meters = Number(metric[1].replace(',', '.'));
        if (Number.isFinite(meters) && meters > 1.4 && meters < 2.6) {
          heightCm = Math.round(meters * 100);
        }
      }
    }
  }

  return {
    player,
    id: player.id,
    name: player.name,
    teamAbbr,
    teamName,
    conference,
    division,
    positionRaw: player.position || pos.bucket,
    positionBucket: pos.bucket,
    positionRoles: pos.roles,
    age,
    height: player.height || 'N/D',
    heightCm,
    country: player.country || 'N/D',
    salaryM,
    salaryDisplay: formatSalaryM(salaryM),
    draftYear,
    draftRound,
    draftPick,
    isUndrafted,
    draftLabelShort,
    draftLabelFull,
    draftedByAbbr,
    ...avg,
    season27MaxPts,
  };
}

export function resolveMysteryOpeningClueMode(
  dateIso: string,
  configMode: MysteryOpeningClueMode,
  practiceOverride?: 'stats' | 'shot_chart' | null
): 'stats' | 'shot_chart' {
  if (practiceOverride === 'stats' || practiceOverride === 'shot_chart') {
    return practiceOverride;
  }
  if (configMode === 'stats') return 'stats';
  if (configMode === 'shot_chart') return 'shot_chart';
  // Deterministic daily alternation based on UTC day number
  const ts = Date.parse(`${dateIso}T00:00:00Z`);
  const dayNum = Number.isNaN(ts) ? fnv1a32(dateIso) : Math.floor(ts / 86400000);
  return dayNum % 2 === 0 ? 'stats' : 'shot_chart';
}

export function getMysteryDifficultyKey(config: GamesConfigValues): string {
  return `${config.difficultyPreset}:${config.minMinutesPerGame}:${config.minGamesPlayed}`;
}

export function pickDailyMysteryPlayer(
  pool: PlayerSummary[],
  dateIso: string,
  difficultyKey: string
): PlayerSummary | null {
  if (pool.length === 0) return null;
  const sorted = [...pool].sort((a, b) => a.id.localeCompare(b.id));
  const seed = fnv1a32(`radarnba:mystery:v1:${dateIso}:${difficultyKey}`);
  return sorted[seed % sorted.length] || sorted[0];
}

export function pickPracticeMysteryPlayer(
  pool: PlayerSummary[],
  excludeIds: Set<string>
): PlayerSummary | null {
  if (pool.length === 0) return null;
  const fresh = pool.filter((p) => !excludeIds.has(p.id));
  const candidates = fresh.length > 0 ? fresh : pool;
  const idx = Math.floor(Math.random() * candidates.length);
  return candidates[idx] || candidates[0];
}

export function evaluateMysteryGuess(
  guess: MysteryPlayerFactProfile,
  target: MysteryPlayerFactProfile
): MysteryGuessRow {
  const isExactPlayer = guess.id === target.id;

  // 1. Team (exact = same team; close = same division)
  const teamStatus: GuessCellStatus =
    guess.teamAbbr === target.teamAbbr
      ? 'exact'
      : guess.division === target.division
      ? 'close'
      : 'miss';

  // 2. Conference (exact = same conf)
  const confStatus: GuessCellStatus =
    guess.conference === target.conference ? 'exact' : 'miss';

  // 3. Position (exact = same bucket; close = shares a role)
  const sharedRole = guess.positionRoles.some((r) => target.positionRoles.includes(r));
  const posStatus: GuessCellStatus =
    guess.positionBucket === target.positionBucket
      ? 'exact'
      : sharedRole
      ? 'close'
      : 'miss';

  // 4. Age (exact = same; close = ±2)
  let ageStatus: GuessCellStatus = 'miss';
  let ageDir: GuessDirection = 'none';
  if (guess.age !== null && target.age !== null) {
    const diff = target.age - guess.age;
    if (diff === 0) ageStatus = 'exact';
    else if (Math.abs(diff) <= 2) ageStatus = 'close';
    ageDir = diff > 0 ? 'higher' : diff < 0 ? 'lower' : 'none';
  }

  // 5. Salary (exact = ±1.5M; close = ±6M)
  let salaryStatus: GuessCellStatus = 'miss';
  let salaryDir: GuessDirection = 'none';
  if (guess.salaryM !== null && target.salaryM !== null) {
    const diff = target.salaryM - guess.salaryM;
    if (Math.abs(diff) <= 1.5) salaryStatus = 'exact';
    else if (Math.abs(diff) <= 6.0) salaryStatus = 'close';
    salaryDir = diff > 0.5 ? 'higher' : diff < -0.5 ? 'lower' : 'none';
  }

  // 6. Draft (exact = same year & pick OR both undrafted; close = same round or ±8 picks or ±2 years)
  let draftStatus: GuessCellStatus = 'miss';
  let draftDir: GuessDirection = 'none';
  if (guess.isUndrafted && target.isUndrafted) {
    draftStatus = 'exact';
  } else if (guess.draftPick !== null && target.draftPick !== null) {
    const pickDiff = target.draftPick - guess.draftPick;
    if (guess.draftYear === target.draftYear && guess.draftPick === target.draftPick) {
      draftStatus = 'exact';
    } else if (
      Math.abs(pickDiff) <= 8 ||
      (guess.draftYear && target.draftYear && Math.abs(guess.draftYear - target.draftYear) <= 1)
    ) {
      draftStatus = 'close';
    }
    if (guess.draftYear && target.draftYear && guess.draftYear !== target.draftYear) {
      draftDir = target.draftYear > guess.draftYear ? 'higher' : 'lower';
    }
  } else if (guess.draftYear !== null && target.draftYear !== null) {
    const yDiff = target.draftYear - guess.draftYear;
    if (yDiff === 0) draftStatus = 'exact';
    else if (Math.abs(yDiff) <= 2) draftStatus = 'close';
    draftDir = yDiff > 0 ? 'higher' : yDiff < 0 ? 'lower' : 'none';
  }

  // 7. PPG (exact = ±1.0; close = ±3.5)
  const ppgDiff = target.ppg - guess.ppg;
  const ppgStatus: GuessCellStatus =
    Math.abs(ppgDiff) <= 1.0 ? 'exact' : Math.abs(ppgDiff) <= 3.5 ? 'close' : 'miss';
  const ppgDir: GuessDirection =
    ppgDiff > 0.4 ? 'higher' : ppgDiff < -0.4 ? 'lower' : 'none';

  return {
    guessProfile: guess,
    isExactPlayer,
    cells: {
      team: {
        label: 'Equipo',
        value: guess.teamAbbr,
        subvalue: teamStatus === 'close' ? `Div. ${guess.division}` : undefined,
        status: teamStatus,
        direction: 'none',
      },
      conference: {
        label: 'Conf.',
        value: guess.conference,
        status: confStatus,
        direction: 'none',
      },
      position: {
        label: 'Pos.',
        value: guess.positionBucket,
        status: posStatus,
        direction: 'none',
      },
      age: {
        label: 'Edad',
        value: guess.age !== null ? `${guess.age}` : 'N/D',
        status: ageStatus,
        direction: ageDir,
      },
      salary: {
        label: 'Salario',
        value: guess.salaryDisplay,
        status: salaryStatus,
        direction: salaryDir,
      },
      draft: {
        label: 'Draft',
        value: guess.draftLabelShort,
        status: draftStatus,
        direction: draftDir,
      },
      ppg: {
        label: 'PTS/P',
        value: guess.ppg.toFixed(1),
        status: ppgStatus,
        direction: ppgDir,
      },
    },
  };
}

export function extractCareerTrajectoryPoints(
  careerProfile: PlayerCareerProfile | null,
  fallbackProfile: MysteryPlayerFactProfile
): {
  points: Array<{ season: string; ppg: number }>;
  careerHighPts: number;
  seasonsCount: number;
} {
  const seasons = careerProfile?.regular?.seasons || [];
  if (seasons.length > 0) {
    const sorted = [...seasons]
      .filter((s) => s.gp > 0)
      .sort((a, b) => a.season.localeCompare(b.season));
    const recent = sorted.slice(-6).map((s) => ({
      season: s.season.slice(2),
      ppg: Math.round(s.ptsPg * 10) / 10,
    }));
    const ch = Math.max(
      careerProfile?.regular?.careerHighs?.pts?.value || 0,
      fallbackProfile.season27MaxPts
    );
    return {
      points: recent,
      careerHighPts: ch,
      seasonsCount: careerProfile?.seasonsPlayed || sorted.length,
    };
  }
  return {
    points: [{ season: '26-27', ppg: fallbackProfile.ppg }],
    careerHighPts: fallbackProfile.season27MaxPts,
    seasonsCount: fallbackProfile.player.experienceYears || 1,
  };
}

export function buildMysteryShareText(params: {
  dateIso: string;
  isPractice: boolean;
  won: boolean;
  rows: MysteryGuessRow[];
  openingClueMode: 'stats' | 'shot_chart';
}): string {
  const { dateIso, isPractice, won, rows, openingClueMode } = params;
  const header = isPractice
    ? `RadarNBA · ¿Quién es el Jugador? (Práctica)`
    : `RadarNBA · ¿Quién es el Jugador? (${dateIso})`;
  const score = won ? `${rows.length}/6` : `X/6`;
  const clueTag =
    openingClueMode === 'shot_chart' ? 'Pista: Mapa de tiro' : 'Pista: Línea 26-27';

  const toEmoji = (s: GuessCellStatus) =>
    s === 'exact' ? '🟩' : s === 'close' ? '🟨' : '⬛';

  const gridLines = rows.map((r) =>
    [
      toEmoji(r.cells.team.status),
      toEmoji(r.cells.conference.status),
      toEmoji(r.cells.position.status),
      toEmoji(r.cells.age.status),
      toEmoji(r.cells.salary.status),
      toEmoji(r.cells.draft.status),
      toEmoji(r.cells.ppg.status),
    ].join('')
  );

  return [header, `${score} · ${clueTag}`, '', ...gridLines].join('\n');
}
