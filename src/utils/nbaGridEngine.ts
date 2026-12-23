import type {
  DraftHistoryPayload,
  LeagueContractsPayload,
  PlayerSummary,
} from '../types/nba';
import {
  DEFAULT_GAMES_CONFIG_VALUES,
  normalizeGamesConfig,
  type GamesConfigValues,
  type GridHistoryIndexPayload,
  type GridHistoryStatSnapshot,
  type GridSeasonSource,
} from './gamesConfig';
import { resolveCountryMeta } from './countryFlags';
import {
  buildMysteryPlayerProfile,
  fnv1a32,
  mulberry32,
  type MysteryPlayerFactProfile,
} from './mysteryPlayerEngine';
import { NBA_DIVISIONS_LIST, NBA_TEAMS_MAP } from './teamLogos';

export type GridCriterionGroup =
  | 'team'
  | 'geo'
  | 'stat'
  | 'nationality'
  | 'salary'
  | 'draft'
  | 'profile';

export type GridSeasonTag = '26-27' | '25-26' | 'Carrera';

export interface GridPlayerProfile extends MysteryPlayerFactProfile {
  current2627: GridHistoryStatSnapshot;
  prev2526: GridHistoryStatSnapshot | null;
  career: GridHistoryStatSnapshot | null;
  teams2526: string[];
  careerTeams: string[];
  effectivePpg: number;
  isHistoricalOnly: boolean;
  countryCode: string;
  countryFlag: string;
  countryLabelEs: string;
  isInternational: boolean;
}

export interface GridCriterion {
  id: string;
  group: GridCriterionGroup;
  label: string;
  shortLabel: string;
  hint: string;
  teamAbbr?: string;
  seasonTag?: GridSeasonTag;
  seasonSource?: GridSeasonSource;
  statTier?: 'basic' | 'advanced';
  flag?: string;
  exclusivityTag?: string;
  matches: (p: GridPlayerProfile) => boolean;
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
  /** Configured target minimum options per cell */
  targetMinCandidates: number;
  /** Effective minimum options per cell achieved on this board */
  effectiveMinCandidates: number;
  /** True if generator had to gracefully relax the minimum to build a valid 9-player grid */
  relaxedMinCandidates: boolean;
  /** Seasons enabled when generating this grid */
  enabledSeasons: GridSeasonSource[];
}

export interface GridGuessValidationResult {
  valid: boolean;
  reason?: string;
  rarityPct?: number;
  candidateCount?: number;
  candidateRank?: number;
}

const SEASON_META: Record<
  GridSeasonSource,
  { tag: GridSeasonTag; suffixText: string; minGp: number }
> = {
  '2026-27': { tag: '26-27', suffixText: 'en 2026-27', minGp: 5 },
  '2025-26': { tag: '25-26', suffixText: 'en 2025-26', minGp: 15 },
  career: { tag: 'Carrera', suffixText: 'en su carrera NBA', minGp: 40 },
};

function getSeasonSnapshot(
  p: GridPlayerProfile,
  source: GridSeasonSource
): GridHistoryStatSnapshot | null {
  if (source === '2026-27') return p.current2627;
  if (source === '2025-26') return p.prev2526;
  return p.career;
}

function buildGridPlayerProfile(
  player: PlayerSummary,
  contractsData: LeagueContractsPayload | null,
  draftData: DraftHistoryPayload | null,
  historyIndex?: GridHistoryIndexPayload | null,
  isHistoricalOnly = false
): GridPlayerProfile {
  const base = buildMysteryPlayerProfile(player, contractsData, draftData);
  const hist = historyIndex?.players?.[base.id];
  const countryMeta = resolveCountryMeta(base.country);

  const current2627: GridHistoryStatSnapshot = {
    gp: base.gp,
    mpg: base.mpg,
    ppg: base.ppg,
    rpg: base.rpg,
    apg: base.apg,
    spg: base.spg,
    bpg: base.bpg,
    fg3mPg: base.fg3mPg,
    fgPct: base.fgPct,
    fg3Pct: base.fg3Pct,
    ftPct: base.ftPct,
    tsPct: base.tsPct,
  };

  const teams2526 = Array.isArray(hist?.teams2526)
    ? hist.teams2526.map((t) => String(t).toUpperCase())
    : [];
  const careerTeams = Array.isArray(hist?.careerTeams)
    ? hist.careerTeams.map((t) => String(t).toUpperCase())
    : [];
  const effectivePpg =
    base.gp > 0
      ? base.ppg
      : hist?.prev2526?.ppg ?? hist?.career?.ppg ?? base.ppg;

  return {
    ...base,
    current2627,
    prev2526: hist?.prev2526 ?? null,
    career: hist?.career ?? null,
    teams2526,
    careerTeams,
    effectivePpg,
    isHistoricalOnly,
    countryCode: countryMeta.code,
    countryFlag: countryMeta.flag,
    countryLabelEs: countryMeta.labelEs,
    isInternational: countryMeta.isInternational,
  };
}

function buildSyntheticPlayerFromHistory(
  playerId: string,
  entry: GridHistoryIndexPayload['players'][string]
): PlayerSummary | null {
  const bio = entry?.bio;
  if (!bio?.name || !bio?.teamAbbr) return null;
  const abbr = String(bio.teamAbbr).toUpperCase();
  const teamMeta = NBA_TEAMS_MAP[abbr];
  if (!teamMeta) return null;

  return {
    id: String(playerId),
    name: bio.name,
    teamId: String(teamMeta.nbaId),
    teamAbbr: abbr,
    teamName: teamMeta.name,
    position: bio.position || 'G',
    jersey: '',
    height: bio.height || '',
    country: bio.country || '',
    birthYear: bio.birthYear,
    experienceYears: bio.experienceYears,
    gamesPlayed: 0,
    minutesAvg: 0,
    ptsAvg: 0,
    rebAvg: 0,
    astAvg: 0,
    stlAvg: 0,
    blkAvg: 0,
    tovAvg: 0,
    fgPct: 0,
    fg3Pct: 0,
    ftPct: 0,
    tsPct: 0,
    efgPct: 0,
    fg3mAvg: 0,
    gmScAvg: 0,
    plusMinusAvg: 0,
    games: [],
  } as unknown as PlayerSummary;
}

function buildStatCriteriaForSeason(
  source: GridSeasonSource,
  includeBasic: boolean,
  includeAdvanced: boolean
): GridCriterion[] {
  const { tag, suffixText, minGp } = SEASON_META[source];
  const out: GridCriterion[] = [];

  if (includeBasic) {
    out.push(
      {
        id: `stat:${source}:ppg20`,
        group: 'stat',
        statTier: 'basic',
        seasonTag: tag,
        seasonSource: source,
        label: `≥ 20 PTS/P (${tag})`,
        shortLabel: '≥20 PTS',
        hint: `Promedia 20.0 o más puntos por partido ${suffixText}`,
        exclusivityTag: 'ppg',
        matches: (p) => {
          const s = getSeasonSnapshot(p, source);
          return Boolean(s && s.gp >= minGp && s.ppg >= 20);
        },
      },
      {
        id: `stat:${source}:ppg15`,
        group: 'stat',
        statTier: 'basic',
        seasonTag: tag,
        seasonSource: source,
        label: `≥ 15 PTS/P (${tag})`,
        shortLabel: '≥15 PTS',
        hint: `Promedia 15.0 o más puntos por partido ${suffixText}`,
        exclusivityTag: 'ppg',
        matches: (p) => {
          const s = getSeasonSnapshot(p, source);
          return Boolean(s && s.gp >= minGp && s.ppg >= 15);
        },
      },
      {
        id: `stat:${source}:ppg10`,
        group: 'stat',
        statTier: 'basic',
        seasonTag: tag,
        seasonSource: source,
        label: `≥ 10 PTS/P (${tag})`,
        shortLabel: '≥10 PTS',
        hint: `Promedia 10.0 o más puntos por partido ${suffixText}`,
        exclusivityTag: 'ppg',
        matches: (p) => {
          const s = getSeasonSnapshot(p, source);
          return Boolean(s && s.gp >= minGp && s.ppg >= 10);
        },
      },
      {
        id: `stat:${source}:rpg8`,
        group: 'stat',
        statTier: 'basic',
        seasonTag: tag,
        seasonSource: source,
        label: `≥ 8 REB/P (${tag})`,
        shortLabel: '≥8 REB',
        hint: `Promedia 8.0 o más rebotes por partido ${suffixText}`,
        exclusivityTag: 'reb',
        matches: (p) => {
          const s = getSeasonSnapshot(p, source);
          return Boolean(s && s.gp >= minGp && s.rpg >= 8);
        },
      },
      {
        id: `stat:${source}:rpg6`,
        group: 'stat',
        statTier: 'basic',
        seasonTag: tag,
        seasonSource: source,
        label: `≥ 6 REB/P (${tag})`,
        shortLabel: '≥6 REB',
        hint: `Promedia 6.0 o más rebotes por partido ${suffixText}`,
        exclusivityTag: 'reb',
        matches: (p) => {
          const s = getSeasonSnapshot(p, source);
          return Boolean(s && s.gp >= minGp && s.rpg >= 6);
        },
      },
      {
        id: `stat:${source}:apg5`,
        group: 'stat',
        statTier: 'basic',
        seasonTag: tag,
        seasonSource: source,
        label: `≥ 5 AST/P (${tag})`,
        shortLabel: '≥5 AST',
        hint: `Promedia 5.0 o más asistencias por partido ${suffixText}`,
        exclusivityTag: 'ast',
        matches: (p) => {
          const s = getSeasonSnapshot(p, source);
          return Boolean(s && s.gp >= minGp && s.apg >= 5);
        },
      },
      {
        id: `stat:${source}:apg4`,
        group: 'stat',
        statTier: 'basic',
        seasonTag: tag,
        seasonSource: source,
        label: `≥ 4 AST/P (${tag})`,
        shortLabel: '≥4 AST',
        hint: `Promedia 4.0 o más asistencias por partido ${suffixText}`,
        exclusivityTag: 'ast',
        matches: (p) => {
          const s = getSeasonSnapshot(p, source);
          return Boolean(s && s.gp >= minGp && s.apg >= 4);
        },
      },
      {
        id: `stat:${source}:3pm2`,
        group: 'stat',
        statTier: 'basic',
        seasonTag: tag,
        seasonSource: source,
        label: `≥ 2.0 3PM/P (${tag})`,
        shortLabel: '≥2.0 3PM',
        hint: `Anota 2.0 o más triples por partido ${suffixText}`,
        exclusivityTag: '3pm',
        matches: (p) => {
          const s = getSeasonSnapshot(p, source);
          return Boolean(s && s.gp >= minGp && s.fg3mPg >= 2.0);
        },
      },
      {
        id: `stat:${source}:3pm1_5`,
        group: 'stat',
        statTier: 'basic',
        seasonTag: tag,
        seasonSource: source,
        label: `≥ 1.5 3PM/P (${tag})`,
        shortLabel: '≥1.5 3PM',
        hint: `Anota 1.5 o más triples por partido ${suffixText}`,
        exclusivityTag: '3pm',
        matches: (p) => {
          const s = getSeasonSnapshot(p, source);
          return Boolean(s && s.gp >= minGp && s.fg3mPg >= 1.5);
        },
      },
      {
        id: `stat:${source}:stl1_2`,
        group: 'stat',
        statTier: 'basic',
        seasonTag: tag,
        seasonSource: source,
        label: `≥ 1.2 ROB/P (${tag})`,
        shortLabel: '≥1.2 ROB',
        hint: `Promedia 1.2 o más robos por partido ${suffixText}`,
        exclusivityTag: 'stl',
        matches: (p) => {
          const s = getSeasonSnapshot(p, source);
          return Boolean(s && s.gp >= minGp && s.spg >= 1.2);
        },
      },
      {
        id: `stat:${source}:blk1`,
        group: 'stat',
        statTier: 'basic',
        seasonTag: tag,
        seasonSource: source,
        label: `≥ 1.0 TAP/P (${tag})`,
        shortLabel: '≥1.0 TAP',
        hint: `Promedia 1.0 o más tapones por partido ${suffixText}`,
        exclusivityTag: 'blk',
        matches: (p) => {
          const s = getSeasonSnapshot(p, source);
          return Boolean(s && s.gp >= minGp && s.bpg >= 1.0);
        },
      },
      {
        id: `stat:${source}:fg50`,
        group: 'stat',
        statTier: 'basic',
        seasonTag: tag,
        seasonSource: source,
        label: `≥ 50% TC (${tag})`,
        shortLabel: '≥50% TC',
        hint: `50.0% o más en tiros de campo (mín. 8 PTS/P) ${suffixText}`,
        exclusivityTag: 'fgpct',
        matches: (p) => {
          const s = getSeasonSnapshot(p, source);
          return Boolean(s && s.gp >= minGp && s.ppg >= 8 && s.fgPct >= 50);
        },
      },
      {
        id: `stat:${source}:3p38`,
        group: 'stat',
        statTier: 'basic',
        seasonTag: tag,
        seasonSource: source,
        label: `≥ 38% 3P (${tag})`,
        shortLabel: '≥38% 3P',
        hint: `38.0% o más en triples con al menos 1.0 triple/partido ${suffixText}`,
        exclusivityTag: 'fg3pct',
        matches: (p) => {
          const s = getSeasonSnapshot(p, source);
          return Boolean(s && s.gp >= minGp && s.fg3mPg >= 1.0 && s.fg3Pct >= 38);
        },
      },
      {
        id: `stat:${source}:ft82`,
        group: 'stat',
        statTier: 'basic',
        seasonTag: tag,
        seasonSource: source,
        label: `≥ 82% TL (${tag})`,
        shortLabel: '≥82% TL',
        hint: `82.0% o más en tiros libres (mín. 8 PTS/P) ${suffixText}`,
        exclusivityTag: 'ftpct',
        matches: (p) => {
          const s = getSeasonSnapshot(p, source);
          return Boolean(s && s.gp >= minGp && s.ppg >= 8 && s.ftPct >= 82);
        },
      }
    );

    if (source === 'career') {
      out.push(
        {
          id: 'stat:career:gp500',
          group: 'stat',
          statTier: 'basic',
          seasonTag: 'Carrera',
          seasonSource: 'career',
          label: '≥ 500 PJ (Carrera)',
          shortLabel: '≥500 PJ',
          hint: 'Ha disputado 500 o más partidos en temporada regular NBA',
          exclusivityTag: 'career_gp',
          matches: (p) => Boolean(p.career && p.career.gp >= 500),
        },
        {
          id: 'stat:career:pts10k',
          group: 'stat',
          statTier: 'basic',
          seasonTag: 'Carrera',
          seasonSource: 'career',
          label: '≥ 10.000 PTS (Carrera)',
          shortLabel: '≥10k PTS',
          hint: 'Suma 10.000 o más puntos acumulados en temporada regular NBA',
          exclusivityTag: 'career_pts',
          matches: (p) => Boolean(p.career && (p.career.totalPts ?? 0) >= 10000),
        }
      );
    }
  }

  if (includeAdvanced) {
    out.push(
      {
        id: `stat:${source}:ts60`,
        group: 'stat',
        statTier: 'advanced',
        seasonTag: tag,
        seasonSource: source,
        label: `TS% ≥ 60% (${tag})`,
        shortLabel: 'TS% ≥60%',
        hint: `Eficiencia real True Shooting ≥ 60.0% (mín. 10 PTS/P) ${suffixText}`,
        exclusivityTag: 'ts',
        matches: (p) => {
          const s = getSeasonSnapshot(p, source);
          return Boolean(s && s.gp >= minGp && s.ppg >= 10 && s.tsPct >= 60);
        },
      },
      {
        id: `stat:${source}:stocks2`,
        group: 'stat',
        statTier: 'advanced',
        seasonTag: tag,
        seasonSource: source,
        label: `≥ 2.0 Stocks (${tag})`,
        shortLabel: '≥2.0 Stocks',
        hint: `Suma 2.0 o más entre robos y tapones por partido ${suffixText}`,
        exclusivityTag: 'stocks',
        matches: (p) => {
          const s = getSeasonSnapshot(p, source);
          return Boolean(s && s.gp >= minGp && s.spg + s.bpg >= 2.0);
        },
      },
      {
        id: `stat:${source}:ppg25`,
        group: 'stat',
        statTier: 'advanced',
        seasonTag: tag,
        seasonSource: source,
        label: `≥ 25 PTS/P (${tag})`,
        shortLabel: '≥25 PTS',
        hint: `Anotador élite con 25.0+ puntos por partido ${suffixText}`,
        exclusivityTag: 'ppg',
        matches: (p) => {
          const s = getSeasonSnapshot(p, source);
          return Boolean(s && s.gp >= minGp && s.ppg >= 25);
        },
      },
      {
        id: `stat:${source}:combo_15_5`,
        group: 'stat',
        statTier: 'advanced',
        seasonTag: tag,
        seasonSource: source,
        label: `≥15 PTS y ≥5 AST (${tag})`,
        shortLabel: '15P + 5A',
        hint: `Combina ≥ 15.0 PTS y ≥ 5.0 AST por partido ${suffixText}`,
        exclusivityTag: 'combo_playmaker',
        matches: (p) => {
          const s = getSeasonSnapshot(p, source);
          return Boolean(s && s.gp >= minGp && s.ppg >= 15 && s.apg >= 5);
        },
      },
      {
        id: `stat:${source}:combo_10_8`,
        group: 'stat',
        statTier: 'advanced',
        seasonTag: tag,
        seasonSource: source,
        label: `≥10 PTS y ≥8 REB (${tag})`,
        shortLabel: '10P + 8R',
        hint: `Combina ≥ 10.0 PTS y ≥ 8.0 REB por partido ${suffixText}`,
        exclusivityTag: 'combo_interior',
        matches: (p) => {
          const s = getSeasonSnapshot(p, source);
          return Boolean(s && s.gp >= minGp && s.ppg >= 10 && s.rpg >= 8);
        },
      },
      {
        id: `stat:${source}:mpg30`,
        group: 'stat',
        statTier: 'advanced',
        seasonTag: tag,
        seasonSource: source,
        label: `≥ 30 MIN/P (${tag})`,
        shortLabel: '≥30 MIN',
        hint: `Carga de titular con 30.0 o más minutos por partido ${suffixText}`,
        exclusivityTag: 'mpg',
        matches: (p) => {
          const s = getSeasonSnapshot(p, source);
          return Boolean(s && s.gp >= minGp && s.mpg >= 30);
        },
      }
    );
  }

  return out;
}

export function buildGridCriteriaCatalog(
  profiles: GridPlayerProfile[],
  hasContracts: boolean,
  hasDraft: boolean,
  gamesConfig?: GamesConfigValues
): GridCriterion[] {
  const cfg = normalizeGamesConfig(gamesConfig ?? DEFAULT_GAMES_CONFIG_VALUES);
  const cats = cfg.gridCategories;
  const criteria: GridCriterion[] = [];

  // 1. Teams
  if (cats.team) {
    const include2526 = cfg.gridSeasons.includes('2025-26');
    const includeCareer = cfg.gridSeasons.includes('career');
    for (const abbr of Object.keys(NBA_TEAMS_MAP)) {
      const meta = NBA_TEAMS_MAP[abbr];
      const matchesTeam = (p: GridPlayerProfile): boolean => {
        if (p.teamAbbr === abbr) return true;
        if (include2526 && p.teams2526.includes(abbr)) return true;
        if (includeCareer && p.careerTeams.includes(abbr)) return true;
        return false;
      };
      const count = profiles.filter(matchesTeam).length;
      if (count >= 4) {
        criteria.push({
          id: `team:${abbr}`,
          group: 'team',
          label: meta.name,
          shortLabel: abbr,
          hint: includeCareer
            ? `Ha jugado en ${meta.name} (26-27, 25-26 o carrera NBA)`
            : include2526
            ? `Jugó en ${meta.name} en 2025-26 o 2026-27`
            : `Juega en ${meta.name} en 2026-27`,
          teamAbbr: abbr,
          exclusivityTag: 'team',
          matches: matchesTeam,
        });
      }
    }
  }

  // 2. Conferences & Divisions
  if (cats.conferenceDiv) {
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
  }

  // 3. Stats across enabled seasons (basicStats ON by default, advancedStats OFF by default)
  if (cats.basicStats || cats.advancedStats) {
    for (const seasonSource of cfg.gridSeasons) {
      criteria.push(
        ...buildStatCriteriaForSeason(seasonSource, cats.basicStats, cats.advancedStats)
      );
    }
  }

  // 4. Nationality (international + countries with enough active players)
  if (cats.nationality) {
    criteria.push(
      {
        id: 'nat:international',
        group: 'nationality',
        label: 'Internacional (No EE.UU.)',
        shortLabel: 'Internacional',
        flag: '🌍',
        hint: 'Jugador con nacionalidad distinta a Estados Unidos',
        exclusivityTag: 'nat',
        matches: (p) => p.isInternational,
      },
      {
        id: 'nat:US',
        group: 'nationality',
        label: '🇺🇸 Estados Unidos',
        shortLabel: 'EE.UU.',
        flag: '🇺🇸',
        hint: 'Jugador nacido o con nacionalidad de Estados Unidos',
        exclusivityTag: 'nat',
        matches: (p) => p.countryCode === 'US',
      }
    );

    const countryCounts = new Map<
      string,
      { count: number; flag: string; labelEs: string }
    >();
    for (const p of profiles) {
      if (p.countryCode === 'US' || p.countryCode === 'UNKNOWN') continue;
      const prev = countryCounts.get(p.countryCode);
      if (prev) {
        prev.count += 1;
      } else {
        countryCounts.set(p.countryCode, {
          count: 1,
          flag: p.countryFlag,
          labelEs: p.countryLabelEs,
        });
      }
    }
    for (const [code, info] of countryCounts.entries()) {
      if (info.count >= 6) {
        criteria.push({
          id: `nat:${code}`,
          group: 'nationality',
          label: `${info.flag} ${info.labelEs}`,
          shortLabel: info.labelEs,
          flag: info.flag,
          hint: `Jugador de nacionalidad ${info.labelEs}`,
          exclusivityTag: 'nat',
          matches: (p) => p.countryCode === code,
        });
      }
    }
  }

  // 5. Salary Criteria
  if (cats.salary && hasContracts) {
    criteria.push(
      {
        id: 'sal:35m',
        group: 'salary',
        label: 'Salario ≥ $35M',
        shortLabel: '≥$35M',
        hint: 'Contrato anual 2026-27 igual o superior a 35 millones USD',
        exclusivityTag: 'salary',
        matches: (p) => p.salaryM !== null && p.salaryM >= 35,
      },
      {
        id: 'sal:25m',
        group: 'salary',
        label: 'Salario ≥ $25M',
        shortLabel: '≥$25M',
        hint: 'Contrato anual 2026-27 igual o superior a 25 millones USD',
        exclusivityTag: 'salary',
        matches: (p) => p.salaryM !== null && p.salaryM >= 25,
      },
      {
        id: 'sal:15m',
        group: 'salary',
        label: 'Salario ≥ $15M',
        shortLabel: '≥$15M',
        hint: 'Contrato anual 2026-27 igual o superior a 15 millones USD',
        exclusivityTag: 'salary',
        matches: (p) => p.salaryM !== null && p.salaryM >= 15,
      },
      {
        id: 'sal:under10m',
        group: 'salary',
        label: 'Salario < $10M',
        shortLabel: '<$10M',
        hint: 'Contrato anual 2026-27 por debajo de 10 millones USD',
        exclusivityTag: 'salary',
        matches: (p) => p.salaryM !== null && p.salaryM > 0 && p.salaryM < 10,
      }
    );
  }

  // 6. Draft Criteria (year & round)
  if (cats.draft && hasDraft) {
    criteria.push(
      {
        id: 'draft:top5',
        group: 'draft',
        label: 'Top 5 del Draft',
        shortLabel: 'Top 5 Draft',
        hint: 'Elegido entre los picks #1 y #5 del Draft NBA',
        exclusivityTag: 'draft_pick',
        matches: (p) => p.draftPick !== null && p.draftPick <= 5,
      },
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
        id: 'draft:r1',
        group: 'draft',
        label: '1ª Ronda del Draft',
        shortLabel: '1ª Ronda',
        hint: 'Elegido en primera ronda del Draft (picks #1 a #30)',
        exclusivityTag: 'draft_pick',
        matches: (p) => p.draftRound === 1,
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
      },
      {
        id: 'draft:pre2019',
        group: 'draft',
        label: 'Draft ≤ 2018',
        shortLabel: 'Draft ≤18',
        hint: 'Seleccionado en el Draft de 2018 o anterior',
        exclusivityTag: 'draft_year',
        matches: (p) => p.draftYear !== null && p.draftYear <= 2018,
      }
    );
  }

  // 7. Profile Criteria (age / position / height)
  if (cats.profile) {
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
        id: 'profile:forward',
        group: 'profile',
        label: 'Alero / Ala-Pívot',
        shortLabel: 'Forward (F)',
        hint: 'Posición de alero o ala-pívot (F, G-F o F-C)',
        exclusivityTag: 'pos',
        matches: (p) => p.positionRoles.includes('F'),
      },
      {
        id: 'profile:big',
        group: 'profile',
        label: 'Interior (Pívot/AP)',
        shortLabel: 'Interior (C)',
        hint: 'Posición interior (C o F-C)',
        exclusivityTag: 'pos',
        matches: (p) => p.positionRoles.includes('C'),
      },
      {
        id: 'profile:tall',
        group: 'profile',
        label: 'Altura ≥ 2,08 m (6\'10"+)',
        shortLabel: '≥2,08 m',
        hint: 'Jugador con estatura oficial de 2,08 m (6\'10") o superior',
        exclusivityTag: 'height',
        matches: (p) => p.heightCm !== null && p.heightCm >= 208,
      },
      {
        id: 'profile:short',
        group: 'profile',
        label: 'Altura ≤ 1,91 m (6\'3"-)',
        shortLabel: '≤1,91 m',
        hint: 'Jugador con estatura oficial de 1,91 m (6\'3") o inferior',
        exclusivityTag: 'height',
        matches: (p) => p.heightCm !== null && p.heightCm <= 191,
      }
    );
  }

  // Filter out criteria with fewer than 5 matching players in this dataset
  return criteria.filter((c) => profiles.filter(c.matches).length >= 5);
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

  const checkAxis = (axis: GridCriterion[]) => {
    const tags = axis
      .map((a) => a.exclusivityTag)
      .filter((t): t is string => Boolean(t && t !== 'team' && t !== 'nat'));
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
  historyIndex?: GridHistoryIndexPayload | null;
  gamesConfig?: GamesConfigValues;
  seedKey: string;
  dateIso: string | null;
  isPractice: boolean;
}): {
  grid: GeneratedNbaGrid | null;
  profilesById: Map<string, GridPlayerProfile>;
} {
  const {
    allPlayers,
    contractsData,
    draftData,
    historyIndex,
    gamesConfig,
    seedKey,
    dateIso,
    isPractice,
  } = params;
  const cfg = normalizeGamesConfig(gamesConfig ?? DEFAULT_GAMES_CONFIG_VALUES);
  const targetMinCandidates = cfg.gridMinCandidatesPerCell;

  const validPlayers = allPlayers.filter((p) => p && p.id && p.name && p.teamAbbr);
  const profiles: GridPlayerProfile[] = validPlayers.map((p) =>
    buildGridPlayerProfile(p, contractsData, draftData, historyIndex, false)
  );
  const profilesById = new Map<string, GridPlayerProfile>(
    profiles.map((p) => [p.id, p])
  );

  // Merge players present in the 25-26 / career history index who haven't logged a 2026-27 game yet (e.g. injured players like DiVincenzo)
  const needsHistoricalPool =
    cfg.gridSeasons.includes('2025-26') || cfg.gridSeasons.includes('career');
  if (needsHistoricalPool && historyIndex?.players) {
    for (const [pid, entry] of Object.entries(historyIndex.players)) {
      if (profilesById.has(pid)) continue;
      const hasRelevantSeason =
        (cfg.gridSeasons.includes('2025-26') && Boolean(entry?.prev2526 && entry.prev2526.gp > 0)) ||
        (cfg.gridSeasons.includes('career') && Boolean(entry?.career && entry.career.gp > 0));
      if (!hasRelevantSeason) continue;
      const stub = buildSyntheticPlayerFromHistory(pid, entry);
      if (!stub) continue;
      const histProfile = buildGridPlayerProfile(
        stub,
        contractsData,
        draftData,
        historyIndex,
        true
      );
      profiles.push(histProfile);
      profilesById.set(histProfile.id, histProfile);
    }
  }

  if (profiles.length < 25) {
    return { grid: null, profilesById };
  }

  const hasContracts = Boolean(contractsData && contractsData.teams.length > 0);
  const hasDraft = Boolean(draftData && draftData.classes.length > 0);
  let catalog = buildGridCriteriaCatalog(profiles, hasContracts, hasDraft, cfg);

  // Safety fallback if the user enabled only categories missing external data (e.g. only salary before load)
  if (catalog.length < 6) {
    catalog = buildGridCriteriaCatalog(profiles, hasContracts, hasDraft, {
      ...cfg,
      gridCategories: { ...cfg.gridCategories, basicStats: true, team: true, conferenceDiv: true },
    });
  }

  const teamOnly = catalog.filter((c) => c.group === 'team');
  const geoOnly = catalog.filter((c) => c.group === 'geo');
  const teamOrGeo = catalog.filter((c) => c.group === 'team' || c.group === 'geo');
  const statCriteria = catalog.filter((c) => c.group === 'stat');
  const contextNonGeo = catalog.filter(
    (c) =>
      c.group === 'nationality' ||
      c.group === 'salary' ||
      c.group === 'draft' ||
      c.group === 'profile'
  );
  const nonGeoCriteria = catalog.filter((c) => c.group !== 'team' && c.group !== 'geo');

  const rand = mulberry32(fnv1a32(`radarnba:grid:v2:${seedKey}`));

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
          .sort((a, b) => b.effectivePpg - a.effectivePpg)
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
      targetMinCandidates,
      effectiveMinCandidates: minPerCell,
      relaxedMinCandidates: minPerCell < targetMinCandidates,
      enabledSeasons: [...cfg.gridSeasons],
    };
  };

  const tryGenerateAtMin = (minPerCell: number, attempts: number): GeneratedNbaGrid | null => {
    for (let attempt = 0; attempt < attempts; attempt++) {
      let rowPick: GridCriterion[] | null = null;
      let colPick: GridCriterion[] | null = null;

      // Prefer Team/Geo on rows when enabled, and Stats + Context on columns
      if (teamOrGeo.length >= 3 && nonGeoCriteria.length >= 3) {
        if (attempt < attempts * 0.55 && teamOnly.length >= 2 && geoOnly.length >= 1) {
          const t2 = pickRandomDistinct(teamOnly, 2, rand);
          const g1 = pickRandomDistinct(geoOnly, 1, rand);
          if (t2 && g1) rowPick = [t2[0], t2[1], g1[0]];
        } else if (attempt < attempts * 0.8 && geoOnly.length >= 2 && teamOnly.length >= 1) {
          const g2 = pickRandomDistinct(geoOnly, 2, rand);
          const t1 = pickRandomDistinct(teamOnly, 1, rand);
          if (g2 && t1) rowPick = [t1[0], g2[0], g2[1]];
        } else {
          rowPick = pickRandomDistinct(teamOrGeo, 3, rand);
        }

        if (statCriteria.length >= 2 && contextNonGeo.length >= 1) {
          const s2 = pickRandomDistinct(statCriteria, 2, rand);
          const m1 = pickRandomDistinct(contextNonGeo, 1, rand);
          if (s2 && m1) colPick = [s2[0], m1[0], s2[1]];
        } else if (statCriteria.length >= 1 && contextNonGeo.length >= 2) {
          const s1 = pickRandomDistinct(statCriteria, 1, rand);
          const m2 = pickRandomDistinct(contextNonGeo, 2, rand);
          if (s1 && m2) colPick = [s1[0], m2[0], m2[1]];
        } else {
          colPick = pickRandomDistinct(nonGeoCriteria, 3, rand);
        }
      } else {
        // Flexible cross-category board (e.g. Admin disabled team & conference/division)
        const six = pickRandomDistinct(catalog, 6, rand);
        if (six) {
          rowPick = six.slice(0, 3);
          colPick = six.slice(3, 6);
        }
      }

      if (!rowPick || !colPick) continue;
      const built = evaluateCandidateGrid(
        rowPick as [GridCriterion, GridCriterion, GridCriterion],
        colPick as [GridCriterion, GridCriterion, GridCriterion],
        minPerCell
      );
      if (built) return built;
    }
    return null;
  };

  // Pass 1: strictly honor Admin's configured minimum candidates per cell
  const strictGrid = tryGenerateAtMin(targetMinCandidates, 320);
  if (strictGrid) {
    return { grid: strictGrid, profilesById };
  }

  // Pass 2: if high threshold with narrow team rows failed, try Geo-heavy rows at the SAME strict min
  if (geoOnly.length >= 3 && nonGeoCriteria.length >= 3) {
    for (let attempt = 0; attempt < 120; attempt++) {
      const rPick = pickRandomDistinct(geoOnly, 3, rand);
      const cPick = pickRandomDistinct(nonGeoCriteria, 3, rand);
      if (!rPick || !cPick) continue;
      const built = evaluateCandidateGrid(
        rPick as [GridCriterion, GridCriterion, GridCriterion],
        cPick as [GridCriterion, GridCriterion, GridCriterion],
        targetMinCandidates
      );
      if (built) return { grid: built, profilesById };
    }
  }

  // Pass 3: graceful degradation down from targetMinCandidates - 1 to 1 so a board is always playable
  for (let relaxedMin = targetMinCandidates - 1; relaxedMin >= 1; relaxedMin--) {
    const built = tryGenerateAtMin(relaxedMin, 140);
    if (built) return { grid: built, profilesById };
  }

  return { grid: null, profilesById };
}

export function validateGridCellGuess(params: {
  grid: GeneratedNbaGrid;
  rowIdx: number;
  colIdx: number;
  playerProfile: GridPlayerProfile;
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
      reason: `${playerProfile.name} (${playerProfile.teamAbbr}) no cumple «${rowCrit.label}» ni «${colCrit.label}».`,
    };
  }
  if (!matchesRow) {
    return {
      valid: false,
      reason: `${playerProfile.name} cumple «${colCrit.label}», pero no «${rowCrit.label}».`,
    };
  }
  if (!matchesCol) {
    return {
      valid: false,
      reason: `${playerProfile.name} cumple «${rowCrit.label}», pero no «${colCrit.label}».`,
    };
  }

  const cellKey = `${rowIdx}-${colIdx}`;
  const candidates = grid.candidatesByCell[cellKey] || [playerProfile.id];
  const rankIdx = Math.max(0, candidates.indexOf(playerProfile.id));
  const total = Math.max(1, candidates.length);
  const normalizedRank = total === 1 ? 0 : rankIdx / (total - 1);
  const rarityPct = Math.max(
    1,
    Math.min(72, Math.round(58 - normalizedRank * 52 + (total <= 3 ? 12 : 0)))
  );

  return {
    valid: true,
    rarityPct,
    candidateCount: total,
    candidateRank: rankIdx + 1,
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
