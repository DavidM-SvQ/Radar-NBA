import type {
  InjuriesRotationPayload,
  LeagueContractsPayload,
  NbaClutchEntry,
  NbaDefenseHustleEntry,
  NbaOnOffSplitEntry,
  NbaScoringSplitsEntry,
  NbaShotZonesEntry,
  NbaTrackingEntry,
  NbaViolationsEntry,
  ShotZoneId,
  ZeroCostAnalyticsPayload,
  ZeroCostLeagueBenchmarks,
  ZeroCostMetricId,
  ZeroCostPlayerRow,
  ZeroCostScope,
  ZeroCostTeamRow,
} from '../types/nba';
import { getTeamConference, NBA_TEAMS_MAP } from './teamLogos';

export interface ZeroCostMetricCatalogItem {
  id: ZeroCostMetricId;
  index: string;
  titleEs: string;
  shortTitleEs: string;
  subtitleEs: string;
  formulaEs: string;
  sourcesEs: string;
  scopes: ZeroCostScope[];
  defaultSortKey: {
    player?: keyof ZeroCostPlayerRow;
    team?: keyof ZeroCostTeamRow;
  };
  defaultSortDir: 'desc' | 'asc';
  scatterJump: {
    player?: { xId: string; yId: string; sizeId: string };
    team?: { xId: string; yId: string; sizeId: string };
  };
}

export const ZERO_COST_METRIC_CATALOG: ZeroCostMetricCatalogItem[] = [
  {
    id: 'smoe',
    index: '01',
    titleEs: 'Calidad de Tiro (xFG%) y SMOE',
    shortTitleEs: 'xFG% y SMOE',
    subtitleEs: 'Separa quién genera tiros fáciles (xEFG%) de quién anota tiros difíciles por encima de lo esperado (SMOE).',
    formulaEs: 'xFG% = Σ(FGA_zona × %TC_NBA_zona) / FGA_total · SMOE eFG = eFG% real − xEFG% esperado en las 6 zonas oficiales.',
    sourcesEs: 'shotZones (6 zonas oficiales NBA.com)',
    scopes: ['player', 'team'],
    defaultSortKey: { player: 'smoeEfg', team: 'smoeEfg' },
    defaultSortDir: 'desc',
    scatterJump: {
      player: { xId: 'zc_expectedEfgPct', yId: 'zc_smoeEfg', sizeId: 'points' },
      team: { xId: 'zc_expectedEfgPct', yId: 'zc_smoeEfg', sizeId: 'netRtg' },
    },
  },
  {
    id: 'heliocentrism',
    index: '02',
    titleEs: 'Heliocentrismo vs Valor Sin Balón',
    shortTitleEs: 'Heliocentrismo',
    subtitleEs: 'Perfilado 0–100 de creadores que monopolizan posesiones frente a conectores y finalizadores élite sin balón.',
    formulaEs: 'Heliocentrismo (0–100) combina percentiles de tiempo de posesión/36, botes/toque, seg/toque, % canastas sin asistir y USG%. Off-Ball (0–100) combina % asistido, Catch & Shoot eFG%, screenAstPts y pts/toque.',
    sourcesEs: 'tracking · scoring · defenseHustle',
    scopes: ['player'],
    defaultSortKey: { player: 'heliocentrismIndex' },
    defaultSortDir: 'desc',
    scatterJump: {
      player: { xId: 'zc_heliocentrismIndex', yId: 'zc_offBallIndex', sizeId: 'points' },
    },
  },
  {
    id: 'ghost_assists',
    index: '03',
    titleEs: 'Playmaking Real y Asistencias Fantasma',
    shortTitleEs: 'Asist. Fantasma',
    subtitleEs: 'Mide pases de tiro fallados por los compañeros, asistencias secundarias y puntos creados con bloqueos.',
    formulaEs: 'Asist. Fantasma = max(0, Potential AST − AST reales) · Conversión = AST / Potential AST · Creación Total = astPtsCreated + screenAstPts + secondaryAst × 2.2.',
    sourcesEs: 'tracking · defenseHustle · actas 26–27',
    scopes: ['player', 'team'],
    defaultSortKey: { player: 'ghostAstPg', team: 'totalCreationPtsPg' },
    defaultSortDir: 'desc',
    scatterJump: {
      player: { xId: 'zc_ghostAstPg', yId: 'zc_totalCreationPtsPg', sizeId: 'assists' },
      team: { xId: 'zc_ghostAstPg', yId: 'zc_totalCreationPtsPg', sizeId: 'offRtg' },
    },
  },
  {
    id: 'motor_fatigue',
    index: '04',
    titleEs: 'Motor Físico e Impuesto de Fatiga B2B',
    shortTitleEs: 'Motor y Fatiga',
    subtitleEs: 'Relaciona distancia recorrida/36 y velocidad media con la caída o resistencia real en partidos Back-to-Back.',
    formulaEs: 'Millas/36 = (distMiles / min) × 36 · Impuesto B2B compara rendimiento exacto con 0 días de descanso frente a ≥1 día de descanso en los logs 2026–27.',
    sourcesEs: 'tracking · calendario de logs 26–27',
    scopes: ['player', 'team'],
    defaultSortKey: { player: 'milesPer36', team: 'b2bWinPctDelta' },
    defaultSortDir: 'desc',
    scatterJump: {
      player: { xId: 'zc_milesPer36', yId: 'zc_b2bPtsDelta', sizeId: 'minutes' },
      team: { xId: 'zc_distMilesPg', yId: 'zc_b2bWinPctDelta', sizeId: 'winPct' },
    },
  },
  {
    id: 'defense_boxout',
    index: '05',
    titleEs: 'Impacto Defensivo y Valor de Box-Out',
    shortTitleEs: 'Defensa y Box-Out',
    subtitleEs: 'Contención real del % de tiro rival ponderada por volumen, disrupción hustle y bloqueos de rebote para el equipo.',
    formulaEs: 'Impacto DFG = −(DFG% Diff) × √dFGA · Disrupción/36 = (deflections + charges×2.5 + looseBalls) / min × 36 · % Rebote Equipo en Box-Out = boxOutTeamRebs / boxOuts.',
    sourcesEs: 'defenseHustle (contención + hustle NBA.com)',
    scopes: ['player', 'team'],
    defaultSortKey: { player: 'dfgImpactScore', team: 'dfgImpactScore' },
    defaultSortDir: 'desc',
    scatterJump: {
      player: { xId: 'zc_dfgImpactScore', yId: 'zc_hustleDisruption36', sizeId: 'minutes' },
      team: { xId: 'zc_dfgImpactScore', yId: 'zc_boxOutTeamRebsPg', sizeId: 'defRtg' },
    },
  },
  {
    id: 'foul_magnet',
    index: '06',
    titleEs: 'Imán de Faltas y Disciplina Táctica',
    shortTitleEs: 'Imán de Faltas',
    subtitleEs: 'Diferencial neto de faltas provocadas frente a cometidas por 36 minutos y perfil de infracciones evitables.',
    formulaEs: 'Imán/36 = (Faltas Recibidas PFD − Faltas Cometidas PF) / min × 36 · Infracciones/36 = totalViolations / min × 36 (pasos, faltas en ataque, 3s defensivos y tapón ilegal).',
    sourcesEs: 'violations · actas oficiales 26–27',
    scopes: ['player', 'team'],
    defaultSortKey: { player: 'foulMagnet36', team: 'foulMagnetPg' },
    defaultSortDir: 'desc',
    scatterJump: {
      player: { xId: 'zc_foulMagnet36', yId: 'zc_violationsPer36', sizeId: 'points' },
      team: { xId: 'zc_foulMagnetPg', yId: 'zc_violationsPg', sizeId: 'netRtg' },
    },
  },
  {
    id: 'playoff_riser',
    index: '07',
    titleEs: 'Índice Playoff Riser vs Dropper',
    shortTitleEs: 'Playoff Riser',
    subtitleEs: 'Compara el rendimiento histórico en Playoffs frente a Temporada Regular para detectar quién crece bajo presión.',
    formulaEs: 'Playoff Delta = Δ PTS×0.55 + Δ TS%×0.90 + Δ (AST/TOV)×1.6 + Δ REB×0.35 sobre historial oficial NBA (mínimo configurable de partidos de Playoffs).',
    sourcesEs: 'nba-career-history (Regular vs Playoffs)',
    scopes: ['player'],
    defaultSortKey: { player: 'playoffRiserScore' },
    defaultSortDir: 'desc',
    scatterJump: {
      player: { xId: 'zc_poPtsDelta', yId: 'zc_poTsDelta', sizeId: 'points' },
    },
  },
  {
    id: 'contract_surplus',
    index: '08',
    titleEs: 'Excedente Contractual y Nómina Lesionada',
    shortTitleEs: 'Excedente / Bajas $',
    subtitleEs: 'Jugadores: ganga o sobrecoste frente a producción real. Equipos: millones de nómina inmovilizados en la enfermería.',
    formulaEs: 'Jugadores: Excedente ($M) = Valor Mercado Estimado (calibrado por GmSc, minutos y disponibilidad al Cap 26–27) − Salario Real. Equipos: suma salarial de bajas Out/IR/Doubtful (+50% Questionable).',
    sourcesEs: 'nba-contracts-snapshot · nba-injuries-snapshot',
    scopes: ['player', 'team'],
    defaultSortKey: { player: 'contractSurplusM', team: 'injuredPayrollM' },
    defaultSortDir: 'desc',
    scatterJump: {
      player: { xId: 'zc_salaryM', yId: 'zc_contractSurplusM', sizeId: 'gameScore' },
      team: { xId: 'zc_injuredPayrollM', yId: 'netRtg', sizeId: 'winPct' },
    },
  },
  {
    id: 'luck_regression',
    index: '09',
    titleEs: 'Radar de Suerte y Regresión a la Media',
    shortTitleEs: 'Radar de Suerte',
    subtitleEs: 'Cruza victorias reales vs Pitagóricas, acierto rival en el triple y balance en Clutch para detectar candidatos a regresión.',
    formulaEs: 'Victorias Pitagóricas = PJ × (PF^13.91 / (PF^13.91 + PA^13.91)) · Δ Suerte = W − PythW · Δ Triple Rival = Media NBA 3P% − %3P rival permitido.',
    sourcesEs: 'standings 26–27 · clutch · defenseHustle',
    scopes: ['team'],
    defaultSortKey: { team: 'luckWinsDelta' },
    defaultSortDir: 'desc',
    scatterJump: {
      team: { xId: 'zc_pythagoreanWins', yId: 'zc_luckWinsDelta', sizeId: 'netRtg' },
    },
  },
  {
    id: 'pace_dependency',
    index: '10',
    titleEs: 'Pace Push y Dependencia de Estrellas',
    shortTitleEs: 'Pace y Dependencia',
    subtitleEs: 'Jugadores: cuánto aceleran el ritmo al entrar en pista. Equipos: cuánto depende su NetRtg y victorias de su pilar #1.',
    formulaEs: 'Pace Push = paceOn − paceOff (pos/48m) · Dependencia = impacto On-Off NetRtg del pilar #1 ponderado con diferencial real de victorias con vs sin él.',
    sourcesEs: 'onOffByTeam · actas 26–27',
    scopes: ['player', 'team'],
    defaultSortKey: { player: 'pacePush', team: 'starDependencyIndex' },
    defaultSortDir: 'desc',
    scatterJump: {
      player: { xId: 'zc_pacePush', yId: 'zc_onOffNetDiff', sizeId: 'minutes' },
      team: { xId: 'zc_pillarOnOffNetDiff', yId: 'zc_starDependencyIndex', sizeId: 'winPct' },
    },
  },
];

export const ZERO_COST_METRIC_MAP = new Map<ZeroCostMetricId, ZeroCostMetricCatalogItem>(
  ZERO_COST_METRIC_CATALOG.map((item) => [item.id, item])
);

const SIX_ZONES: Array<{ key: ShotZoneId; isThree: boolean }> = [
  { key: 'restrictedArea', isThree: false },
  { key: 'paintNonRa', isThree: false },
  { key: 'midRange', isThree: false },
  { key: 'leftCorner3', isThree: true },
  { key: 'rightCorner3', isThree: true },
  { key: 'aboveBreak3', isThree: true },
];

const DEFAULT_LEAGUE_ZONE_FG_PCT: Record<ShotZoneId, number> = {
  restrictedArea: 66.2,
  paintNonRa: 44.5,
  midRange: 42.1,
  leftCorner3: 39.2,
  rightCorner3: 38.9,
  aboveBreak3: 35.8,
};

function r1(v: number): number {
  return Math.round((Number(v) || 0) * 10) / 10;
}

function r2(v: number): number {
  return Math.round((Number(v) || 0) * 100) / 100;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normNameKey(name: string): string {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function diffCalendarDays(prevDateIso: string, nextDateIso: string): number | null {
  const a = Date.parse(`${String(prevDateIso || '').slice(0, 10)}T12:00:00Z`);
  const b = Date.parse(`${String(nextDateIso || '').slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / (24 * 60 * 60 * 1000));
}

function normalizePct100(val: unknown): number | null {
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  if (n > 0 && n <= 1) return n * 100;
  return n;
}

function computePercentileRankMap(
  entries: Array<{ id: string; value: number | null }>,
  lowerIsBetter = false
): Map<string, number> {
  const valid = entries
    .filter((e): e is { id: string; value: number } => e.value !== null && Number.isFinite(e.value))
    .sort((a, b) => (lowerIsBetter ? b.value - a.value : a.value - b.value));
  const out = new Map<string, number>();
  if (valid.length === 0) return out;
  if (valid.length === 1) {
    out.set(valid[0].id, 50);
    return out;
  }
  const denom = valid.length - 1;
  for (let i = 0; i < valid.length; i++) {
    out.set(valid[i].id, r1((i / denom) * 100));
  }
  return out;
}

function extractEntriesArray<T>(layerBucket: any): T[] {
  if (!layerBucket) return [];
  if (Array.isArray(layerBucket)) return layerBucket;
  if (Array.isArray(layerBucket.entries)) return layerBucket.entries;
  if (Array.isArray(layerBucket.items)) return layerBucket.items;
  if (layerBucket.byId && typeof layerBucket.byId === 'object') {
    return Object.values(layerBucket.byId);
  }
  return [];
}

function isConstantPlaceholderList<T>(
  list: T[],
  getter: (item: T) => number | null
): boolean {
  if (list.length < 10) return false;
  const distinctNonZero = new Set<string>();
  for (const item of list) {
    const v = getter(item);
    if (v !== null && Number.isFinite(v) && Math.abs(v) > 1e-6) {
      distinctNonZero.add(v.toFixed(3));
      if (distinctNonZero.size > 1) return false;
    }
  }
  return true;
}

interface CareerBucketAgg {
  gp: number;
  pts: number;
  reb: number;
  ast: number;
  tov: number;
  tsPct: number;
}

function aggregateCareerBucket(bucket: any): CareerBucketAgg | null {
  if (!bucket || typeof bucket !== 'object') return null;

  if (Array.isArray(bucket.seasons) && bucket.seasons.length > 0) {
    let gp = 0;
    let pts = 0;
    let reb = 0;
    let ast = 0;
    let tov = 0;
    let fga = 0;
    let fta = 0;
    let tsWeightedSum = 0;
    let tsWeightGp = 0;
    for (const s of bucket.seasons) {
      const sGp = Number(s?.gp || 0);
      if (!Number.isFinite(sGp) || sGp <= 0) continue;
      gp += sGp;
      pts += Number.isFinite(Number(s.pts)) ? Number(s.pts) : Number(s.ptsPg || 0) * sGp;
      reb += Number.isFinite(Number(s.reb)) ? Number(s.reb) : Number(s.rebPg || 0) * sGp;
      ast += Number.isFinite(Number(s.ast)) ? Number(s.ast) : Number(s.astPg || 0) * sGp;
      tov += Number.isFinite(Number(s.tov)) ? Number(s.tov) : Number(s.tovPg || 0) * sGp;
      const sFga = Number(s.fga || 0);
      const sFta = Number(s.fta || 0);
      if (Number.isFinite(sFga) && sFga > 0) fga += sFga;
      if (Number.isFinite(sFta) && sFta > 0) fta += sFta;
      const sTs = normalizePct100(s.tsPct);
      if (sTs !== null && sTs > 0) {
        tsWeightedSum += sTs * sGp;
        tsWeightGp += sGp;
      }
    }
    if (gp <= 0) return null;
    const tsa = fga + 0.44 * fta;
    const tsPct =
      tsa > 0
        ? (pts / (2 * tsa)) * 100
        : tsWeightGp > 0
        ? tsWeightedSum / tsWeightGp
        : 0;
    return {
      gp,
      pts: pts / gp,
      reb: reb / gp,
      ast: ast / gp,
      tov: tov / gp,
      tsPct,
    };
  }

  const gp = Number(bucket.totals?.gp || 0);
  const avg = bucket.averages;
  if (gp > 0 && avg) {
    return {
      gp,
      pts: Number(avg.pts || 0),
      reb: Number(avg.reb || 0),
      ast: Number(avg.ast || 0),
      tov: Number(avg.tov || 0),
      tsPct: normalizePct100(avg.tsPct) ?? Number(avg.tsPct || 0),
    };
  }

  return null;
}

function buildLookupByEntity<T extends { entityId?: string; teamId?: string; teamAbbr?: string; entityName?: string }>(
  list: T[],
  scope: 'player' | 'team'
): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of list) {
    if (!item) continue;
    const eid = String(item.entityId || (scope === 'team' ? item.teamId : '') || '').trim();
    if (eid) map.set(eid, item);
    if (scope === 'team') {
      const abbr = String(item.teamAbbr || '').trim().toUpperCase();
      if (abbr) map.set(`abbr:${abbr}`, item);
    }
    if (scope === 'player' && item.entityName) {
      map.set(`name:${normNameKey(item.entityName)}`, item);
    }
  }
  return map;
}

function lookupEntity<T>(
  map: Map<string, T>,
  id: string,
  abbr?: string,
  name?: string
): T | undefined {
  if (id && map.has(id)) return map.get(id);
  if (abbr) {
    const k = `abbr:${String(abbr).trim().toUpperCase()}`;
    if (map.has(k)) return map.get(k);
  }
  if (name) {
    const nk = `name:${normNameKey(name)}`;
    if (map.has(nk)) return map.get(nk);
  }
  return undefined;
}

function computeZoneSmoe(
  entry: NbaShotZonesEntry | undefined,
  leagueZoneFgPct: Record<ShotZoneId, number>,
  leagueAvgEfgPct: number
): {
  fgaTotal: number;
  realFgPct: number | null;
  expectedFgPct: number | null;
  smoeFg: number | null;
  realEfgPct: number | null;
  expectedEfgPct: number | null;
  smoeEfg: number | null;
  shotQualityDelta: number | null;
} {
  if (!entry) {
    return {
      fgaTotal: 0,
      realFgPct: null,
      expectedFgPct: null,
      smoeFg: null,
      realEfgPct: null,
      expectedEfgPct: null,
      smoeEfg: null,
      shotQualityDelta: null,
    };
  }
  let fgaSum = 0;
  let fgmSum = 0;
  let efgMakeSum = 0;
  let expFgmSum = 0;
  let expEfgMakeSum = 0;

  for (const z of SIX_ZONES) {
    const zm = entry[z.key];
    if (!zm) continue;
    const fga = Number(zm.fgaTotal ?? zm.fga ?? 0);
    const fgm = Number(zm.fgmTotal ?? zm.fgm ?? 0);
    if (!Number.isFinite(fga) || fga <= 0) continue;
    const safeFgm = Number.isFinite(fgm) ? fgm : (fga * (Number(zm.fgPct) || 0)) / 100;
    const leaguePct = (leagueZoneFgPct[z.key] ?? DEFAULT_LEAGUE_ZONE_FG_PCT[z.key]) / 100;
    const mult = z.isThree ? 1.5 : 1.0;

    fgaSum += fga;
    fgmSum += safeFgm;
    efgMakeSum += safeFgm * mult;
    expFgmSum += fga * leaguePct;
    expEfgMakeSum += fga * leaguePct * mult;
  }

  if (fgaSum <= 0) {
    return {
      fgaTotal: 0,
      realFgPct: null,
      expectedFgPct: null,
      smoeFg: null,
      realEfgPct: null,
      expectedEfgPct: null,
      smoeEfg: null,
      shotQualityDelta: null,
    };
  }

  const realFgPct = (fgmSum / fgaSum) * 100;
  const expectedFgPct = (expFgmSum / fgaSum) * 100;
  const realEfgPct = (efgMakeSum / fgaSum) * 100;
  const expectedEfgPct = (expEfgMakeSum / fgaSum) * 100;

  return {
    fgaTotal: Math.round(fgaSum),
    realFgPct: r1(realFgPct),
    expectedFgPct: r1(expectedFgPct),
    smoeFg: r1(realFgPct - expectedFgPct),
    realEfgPct: r1(realEfgPct),
    expectedEfgPct: r1(expectedEfgPct),
    smoeEfg: r1(realEfgPct - expectedEfgPct),
    shotQualityDelta: r1(expectedEfgPct - leagueAvgEfgPct),
  };
}

export interface ZeroCostEngineInput {
  seasonLabel?: string;
  teams: Array<{
    id: string;
    name: string;
    abbreviation: string;
    conference?: string;
    wins: number;
    losses: number;
    avgPointsFor: number;
    avgPointsAgainst: number;
    netRtg: number;
    astPg?: number;
    games?: Array<{
      eventId?: string;
      gameId?: string;
      date: string;
      pointsFor: number;
      pointsAgainst: number;
      isWin?: boolean;
      won?: boolean;
    }>;
  }>;
  players: Array<{
    id: string;
    name: string;
    teamId: string;
    teamAbbr: string;
    teamName?: string;
    conference?: string;
    position?: string;
    experienceYears?: number | null;
    fromYear?: number | null;
    gamesPlayed?: number;
    averages?: {
      minutes?: number;
      points?: number;
      rebounds?: number;
      assists?: number;
      tsPct?: number;
      usgEst?: number;
      gameScore?: number;
    };
    games?: Array<{
      eventId?: string;
      gameId?: string;
      date: string;
      teamAbbr?: string;
      minutes: number;
      points: number;
      fgm?: number;
      fga?: number;
      fta?: number;
      tsPct?: number;
    }>;
  }>;
  advancedCore?: {
    shotZones?: { player?: any; team?: any };
    clutch?: { player?: any; team?: any };
    defenseHustle?: { player?: any; team?: any };
    tracking?: { player?: any; team?: any };
    scoring?: { player?: any; team?: any };
    violations?: { player?: any; team?: any };
    onOffByTeam?: Record<string, NbaOnOffSplitEntry[]>;
  } | null;
  careerHistory?: {
    players?: Record<
      string,
      {
        playerId?: string;
        name?: string;
        regular?: {
          seasons?: Array<{
            gp?: number;
            pts?: number;
            reb?: number;
            ast?: number;
            tov?: number;
            fga?: number;
            fta?: number;
            ptsPg?: number;
            rebPg?: number;
            astPg?: number;
            tovPg?: number;
            tsPct?: number;
          }>;
          totals?: { gp?: number };
          averages?: {
            pts?: number;
            reb?: number;
            ast?: number;
            tov?: number;
            tsPct?: number;
          };
        };
        playoffs?: {
          seasons?: Array<{
            gp?: number;
            pts?: number;
            reb?: number;
            ast?: number;
            tov?: number;
            fga?: number;
            fta?: number;
            ptsPg?: number;
            rebPg?: number;
            astPg?: number;
            tovPg?: number;
            tsPct?: number;
          }>;
          totals?: { gp?: number };
          averages?: {
            pts?: number;
            reb?: number;
            ast?: number;
            tov?: number;
            tsPct?: number;
          };
        };
      }
    >;
  } | null;
  contracts?: LeagueContractsPayload | null;
  injuries?: InjuriesRotationPayload | null;
}

export function buildZeroCostAnalyticsPayload(
  input: ZeroCostEngineInput
): ZeroCostAnalyticsPayload {
  const seasonLabel = input.seasonLabel || '2026-27';
  const adv = input.advancedCore || {};

  // 1. Extract all advanced layers into fast lookup maps
  const rawTeamZonesList = extractEntriesArray<NbaShotZonesEntry>(adv.shotZones?.team);
  const playerZonesList = extractEntriesArray<NbaShotZonesEntry>(adv.shotZones?.player);
  const rawTeamTrackingList = extractEntriesArray<NbaTrackingEntry>(adv.tracking?.team);
  const playerTrackingList = extractEntriesArray<NbaTrackingEntry>(adv.tracking?.player);
  const playerScoringList = extractEntriesArray<NbaScoringSplitsEntry>(adv.scoring?.player);
  const rawTeamDefHustleList = extractEntriesArray<NbaDefenseHustleEntry>(adv.defenseHustle?.team);
  const playerDefHustleList = extractEntriesArray<NbaDefenseHustleEntry>(adv.defenseHustle?.player);
  const rawTeamViolationsList = extractEntriesArray<NbaViolationsEntry>(adv.violations?.team);
  const playerViolationsList = extractEntriesArray<NbaViolationsEntry>(adv.violations?.player);
  const rawTeamClutchList = extractEntriesArray<NbaClutchEntry>(adv.clutch?.team);

  const teamGpByAbbr = new Map<string, number>();
  for (const t of input.teams) {
    const abbr = String(t.abbreviation || '').toUpperCase();
    teamGpByAbbr.set(abbr, Math.max(1, Number(t.wins || 0) + Number(t.losses || 0)));
  }

  // Detect constant-placeholder team buckets and fall back to aggregating real player buckets by teamAbbr
  const teamZonesIsPlaceholder = isConstantPlaceholderList(rawTeamZonesList, (e) =>
    Number(e.restrictedArea?.fgPct ?? 0)
  );
  const teamTrackingIsPlaceholder = isConstantPlaceholderList(rawTeamTrackingList, (e) =>
    Number(e.potentialAst ?? 0)
  );
  const teamDefHustleIsPlaceholder = isConstantPlaceholderList(rawTeamDefHustleList, (e) =>
    Number(e.deflections ?? 0)
  );
  const teamViolationsIsPlaceholder = isConstantPlaceholderList(rawTeamViolationsList, (e) =>
    Number(e.totalViolations ?? 0)
  );
  const teamClutchIsPlaceholder = isConstantPlaceholderList(rawTeamClutchList, (e) =>
    Number(e.wPct ?? 0)
  );

  // Build real team shot zones from player shot zones if team layer is constant placeholder
  let teamZonesList = rawTeamZonesList;
  if (teamZonesIsPlaceholder && playerZonesList.length > 0) {
    const byTeam = new Map<
      string,
      Record<ShotZoneId, { fgm: number; fga: number }>
    >();
    for (const pz of playerZonesList) {
      const abbr = String(pz.teamAbbr || '').toUpperCase();
      if (!abbr) continue;
      let acc = byTeam.get(abbr);
      if (!acc) {
        acc = {
          restrictedArea: { fgm: 0, fga: 0 },
          paintNonRa: { fgm: 0, fga: 0 },
          midRange: { fgm: 0, fga: 0 },
          leftCorner3: { fgm: 0, fga: 0 },
          rightCorner3: { fgm: 0, fga: 0 },
          aboveBreak3: { fgm: 0, fga: 0 },
        };
        byTeam.set(abbr, acc);
      }
      for (const z of SIX_ZONES) {
        const zm = pz[z.key];
        if (!zm) continue;
        const fga = Number(zm.fgaTotal ?? zm.fga ?? 0);
        const fgm = Number(zm.fgmTotal ?? zm.fgm ?? 0);
        if (Number.isFinite(fga) && fga > 0) {
          acc[z.key].fga += fga;
          acc[z.key].fgm += Number.isFinite(fgm) ? fgm : (fga * (Number(zm.fgPct) || 0)) / 100;
        }
      }
    }
    teamZonesList = Array.from(byTeam.entries()).map(([abbr, acc]) => {
      const entry: any = { entityId: abbr, teamAbbr: abbr };
      for (const z of SIX_ZONES) {
        const tot = acc[z.key];
        entry[z.key] = {
          fgm: tot.fgm,
          fga: tot.fga,
          fgmTotal: tot.fgm,
          fgaTotal: tot.fga,
          fgPct: tot.fga > 0 ? r1((tot.fgm / tot.fga) * 100) : 0,
        };
      }
      return entry as NbaShotZonesEntry;
    });
  }

  // Build real team tracking from player tracking if team layer is constant placeholder
  let teamTrackingList = rawTeamTrackingList;
  if (teamTrackingIsPlaceholder && playerTrackingList.length > 0) {
    const byTeam = new Map<
      string,
      {
        potentialAst: number;
        secondaryAst: number;
        astPtsCreated: number;
        distMiles: number;
        speedWeightedSum: number;
        speedWeight: number;
      }
    >();
    for (const pt of playerTrackingList) {
      const abbr = String(pt.teamAbbr || '').toUpperCase();
      if (!abbr) continue;
      const teamGp = teamGpByAbbr.get(abbr) || 60;
      const pGp = Number(pt.gp || 0);
      if (pGp <= 0) continue;
      const w = Math.min(pGp, teamGp) / teamGp;
      const acc = byTeam.get(abbr) || {
        potentialAst: 0,
        secondaryAst: 0,
        astPtsCreated: 0,
        distMiles: 0,
        speedWeightedSum: 0,
        speedWeight: 0,
      };
      acc.potentialAst += Number(pt.potentialAst || 0) * w;
      acc.secondaryAst += Number(pt.secondaryAst || 0) * w;
      acc.astPtsCreated += Number(pt.astPtsCreated || 0) * w;
      const d = Number(pt.distMiles || 0);
      if (d > 0) acc.distMiles += d * w;
      const sp = Number(pt.avgSpeed || 0);
      const minW = Number(pt.min || 0) * w;
      if (sp > 0 && minW > 0) {
        acc.speedWeightedSum += sp * minW;
        acc.speedWeight += minW;
      }
      byTeam.set(abbr, acc);
    }
    teamTrackingList = Array.from(byTeam.entries()).map(([abbr, acc]) => ({
      entityId: abbr,
      teamAbbr: abbr,
      potentialAst: r1(acc.potentialAst),
      secondaryAst: r1(acc.secondaryAst),
      astPtsCreated: r1(acc.astPtsCreated),
      distMiles: acc.distMiles > 0 ? r2(acc.distMiles) : 0,
      avgSpeed: acc.speedWeight > 0 ? r2(acc.speedWeightedSum / acc.speedWeight) : 0,
    })) as NbaTrackingEntry[];
  }

  // Build real team defense/hustle from player defense/hustle if team layer is constant placeholder
  let teamDefHustleList = rawTeamDefHustleList;
  if (teamDefHustleIsPlaceholder && playerDefHustleList.length > 0) {
    const byTeam = new Map<
      string,
      {
        dFga: number;
        diffWeightedSum: number;
        diffWeight: number;
        deflections: number;
        chargesDrawn: number;
        looseBalls: number;
        boxOuts: number;
        boxOutTeamRebs: number;
        screenAstPts: number;
      }
    >();
    for (const pd of playerDefHustleList) {
      const abbr = String(pd.teamAbbr || '').toUpperCase();
      if (!abbr) continue;
      const teamGp = teamGpByAbbr.get(abbr) || 60;
      const pGp = Number(pd.gp || 0);
      if (pGp <= 0) continue;
      const w = Math.min(pGp, teamGp) / teamGp;
      const acc = byTeam.get(abbr) || {
        dFga: 0,
        diffWeightedSum: 0,
        diffWeight: 0,
        deflections: 0,
        chargesDrawn: 0,
        looseBalls: 0,
        boxOuts: 0,
        boxOutTeamRebs: 0,
        screenAstPts: 0,
      };
      const pDfga = Number(pd.dFga || 0);
      if (pDfga > 0) {
        acc.dFga += pDfga * w;
        if (Number.isFinite(Number(pd.pctPlusMinus))) {
          acc.diffWeightedSum += Number(pd.pctPlusMinus) * pDfga * w;
          acc.diffWeight += pDfga * w;
        }
      }
      acc.deflections += Number(pd.deflections || 0) * w;
      acc.chargesDrawn += Number(pd.chargesDrawn || 0) * w;
      acc.looseBalls += Number(pd.looseBalls || 0) * w;
      acc.boxOuts += Number(pd.boxOuts || 0) * w;
      acc.boxOutTeamRebs += Number(pd.boxOutTeamRebs || 0) * w;
      acc.screenAstPts += Number(pd.screenAstPts || 0) * w;
      byTeam.set(abbr, acc);
    }
    teamDefHustleList = Array.from(byTeam.entries()).map(([abbr, acc]) => ({
      entityId: abbr,
      teamAbbr: abbr,
      dFga: r1(acc.dFga),
      pctPlusMinus: acc.diffWeight > 0 ? r2(acc.diffWeightedSum / acc.diffWeight) : undefined,
      deflections: r1(acc.deflections),
      chargesDrawn: r2(acc.chargesDrawn),
      looseBalls: r1(acc.looseBalls),
      boxOuts: r1(acc.boxOuts),
      boxOutTeamRebs: r1(acc.boxOutTeamRebs),
      screenAstPts: r1(acc.screenAstPts),
    })) as NbaDefenseHustleEntry[];
  }

  // Build real team violations from player violations if team layer is constant placeholder
  let teamViolationsList = rawTeamViolationsList;
  if (teamViolationsIsPlaceholder && playerViolationsList.length > 0) {
    const byTeam = new Map<string, { pf: number; pfd: number; totalViolations: number; gp: number }>();
    for (const pv of playerViolationsList) {
      const abbr = String(pv.teamAbbr || '').toUpperCase();
      if (!abbr) continue;
      const teamGp = teamGpByAbbr.get(abbr) || 60;
      const pGp = Number(pv.gp || 0);
      if (pGp <= 0) continue;
      const w = Math.min(pGp, teamGp) / teamGp;
      const acc = byTeam.get(abbr) || { pf: 0, pfd: 0, totalViolations: 0, gp: teamGp };
      acc.pf += Number(pv.pf || 0) * w;
      acc.pfd += Number(pv.pfd || 0) * w;
      acc.totalViolations += Number(pv.totalViolations || 0);
      byTeam.set(abbr, acc);
    }
    teamViolationsList = Array.from(byTeam.entries()).map(([abbr, acc]) => ({
      entityId: abbr,
      teamAbbr: abbr,
      gp: acc.gp,
      pf: r1(acc.pf),
      pfd: r1(acc.pfd),
      totalViolations: Math.round(acc.totalViolations),
    })) as NbaViolationsEntry[];
  }

  const teamClutchList = teamClutchIsPlaceholder ? [] : rawTeamClutchList;

  const teamZonesMap = buildLookupByEntity(teamZonesList, 'team');
  const playerZonesMap = buildLookupByEntity(playerZonesList, 'player');
  const teamTrackingMap = buildLookupByEntity(teamTrackingList, 'team');
  const playerTrackingMap = buildLookupByEntity(playerTrackingList, 'player');
  const playerScoringMap = buildLookupByEntity(playerScoringList, 'player');
  const teamDefHustleMap = buildLookupByEntity(teamDefHustleList, 'team');
  const playerDefHustleMap = buildLookupByEntity(playerDefHustleList, 'player');
  const teamViolationsMap = buildLookupByEntity(teamViolationsList, 'team');
  const playerViolationsMap = buildLookupByEntity(playerViolationsList, 'player');
  const teamClutchMap = buildLookupByEntity(teamClutchList, 'team');

  // Career history name fallback map for Playoff Riser
  const careerByName = new Map<string, NonNullable<NonNullable<ZeroCostEngineInput['careerHistory']>['players']>[string]>();
  if (input.careerHistory?.players) {
    for (const cEntry of Object.values(input.careerHistory.players)) {
      if (cEntry?.name) {
        careerByName.set(normNameKey(cEntry.name), cEntry);
      }
    }
  }

  // 2. Compute exact NBA league weighted 6-zone FG% benchmarks from real zones
  const zoneTotals: Record<ShotZoneId, { fgm: number; fga: number }> = {
    restrictedArea: { fgm: 0, fga: 0 },
    paintNonRa: { fgm: 0, fga: 0 },
    midRange: { fgm: 0, fga: 0 },
    leftCorner3: { fgm: 0, fga: 0 },
    rightCorner3: { fgm: 0, fga: 0 },
    aboveBreak3: { fgm: 0, fga: 0 },
  };
  const zoneSource =
    teamZonesList.length > 0 && !teamZonesIsPlaceholder
      ? teamZonesList
      : playerZonesList.length > 0
      ? playerZonesList
      : teamZonesList;
  for (const entry of zoneSource) {
    for (const z of SIX_ZONES) {
      const zm = entry[z.key];
      if (!zm) continue;
      const fga = Number(zm.fgaTotal ?? zm.fga ?? 0);
      const fgm = Number(zm.fgmTotal ?? zm.fgm ?? 0);
      if (fga > 0) {
        zoneTotals[z.key].fga += fga;
        zoneTotals[z.key].fgm += Number.isFinite(fgm) ? fgm : (fga * (Number(zm.fgPct) || 0)) / 100;
      }
    }
  }

  let leagueFgaAll = 0;
  let leagueFgmAll = 0;
  let leagueEfgMakeAll = 0;
  const leagueZoneFgPct: Record<ShotZoneId, number> = { ...DEFAULT_LEAGUE_ZONE_FG_PCT };
  for (const z of SIX_ZONES) {
    const tot = zoneTotals[z.key];
    if (tot.fga > 0) {
      leagueZoneFgPct[z.key] = r1((tot.fgm / tot.fga) * 100);
      leagueFgaAll += tot.fga;
      leagueFgmAll += tot.fgm;
      leagueEfgMakeAll += tot.fgm * (z.isThree ? 1.5 : 1.0);
    }
  }
  const leagueAvgFgPct = leagueFgaAll > 0 ? r1((leagueFgmAll / leagueFgaAll) * 100) : 47.0;
  const leagueAvgEfgPct = leagueFgaAll > 0 ? r1((leagueEfgMakeAll / leagueFgaAll) * 100) : 54.4;

  // League average Opponent 3P% for Radar de Suerte
  const validOpp3 = teamDefHustleList
    .map((t) => normalizePct100(t.oppFg3Pct))
    .filter((v): v is number => v !== null && v > 15 && v < 60);
  const leagueAvgOppFg3Pct =
    validOpp3.length > 0
      ? r1(validOpp3.reduce((s, v) => s + v, 0) / validOpp3.length)
      : 36.2;

  // 3. Build On-Off flat lookup map (playerId -> best NbaOnOffSplitEntry) & per-team map
  const onOffByPlayerId = new Map<string, NbaOnOffSplitEntry>();
  const onOffByTeamAbbr = new Map<string, NbaOnOffSplitEntry[]>();
  const rawOnOff = adv.onOffByTeam || {};
  for (const [teamKey, list] of Object.entries(rawOnOff)) {
    if (!Array.isArray(list)) continue;
    const upperKey = String(teamKey).trim().toUpperCase();
    // Resolve teamKey (might be teamId or abbr)
    const foundTeam = input.teams.find(
      (t) => String(t.id) === teamKey || String(t.abbreviation).toUpperCase() === upperKey
    );
    const abbr = foundTeam ? String(foundTeam.abbreviation).toUpperCase() : upperKey;
    onOffByTeamAbbr.set(abbr, list);
    for (const row of list) {
      const pid = String(row?.playerId || '').trim();
      if (!pid) continue;
      const prev = onOffByPlayerId.get(pid);
      if (!prev || Number(row.minOn || 0) > Number(prev.minOn || 0)) {
        onOffByPlayerId.set(pid, row);
      }
    }
  }

  // 4. Build Team Schedule Date Sets (for exact B2B detection on both teams and players!)
  const teamDateB2bMap = new Map<string, Set<string>>();
  const teamGameResultByDate = new Map<string, Map<string, { isWin: boolean; margin: number; eventId?: string }>>();
  for (const t of input.teams) {
    const abbr = String(t.abbreviation || '').toUpperCase();
    const sortedGames = [...(t.games || [])]
      .filter((g) => Boolean(g?.date))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const b2bDates = new Set<string>();
    const byDate = new Map<string, { isWin: boolean; margin: number; eventId?: string }>();
    let prevDate = '';
    for (const g of sortedGames) {
      const dIso = String(g.date).slice(0, 10);
      if (prevDate) {
        const diff = diffCalendarDays(prevDate, dIso);
        if (diff === 1) {
          b2bDates.add(dIso);
        }
      }
      prevDate = dIso;
      const isWin =
        typeof g.isWin === 'boolean'
          ? g.isWin
          : typeof g.won === 'boolean'
          ? g.won
          : Number(g.pointsFor || 0) > Number(g.pointsAgainst || 0);
      byDate.set(dIso, {
        isWin,
        margin: Number(g.pointsFor || 0) - Number(g.pointsAgainst || 0),
        eventId: g.eventId || g.gameId,
      });
    }
    teamDateB2bMap.set(abbr, b2bDates);
    teamGameResultByDate.set(abbr, byDate);
  }

  // 5. Contracts lookup (playerId & normalized name -> salary & flags; teamAbbr -> cap sheet)
  const contractByPlayerId = new Map<string, LeagueContractsPayload['teams'][number]['players'][number]>();
  const contractByName = new Map<string, LeagueContractsPayload['teams'][number]['players'][number]>();
  const capSheetByAbbr = new Map<string, LeagueContractsPayload['teams'][number]>();
  if (input.contracts?.teams) {
    for (const sheet of input.contracts.teams) {
      const abbr = String(sheet.teamAbbr || '').toUpperCase();
      capSheetByAbbr.set(abbr, sheet);
      for (const pc of sheet.players || []) {
        if (pc.playerId) contractByPlayerId.set(String(pc.playerId), pc);
        if (pc.name) contractByName.set(normNameKey(pc.name), pc);
      }
    }
  }

  // 6. Injuries lookup by teamAbbr
  const injuryByTeamAbbr = new Map<string, InjuriesRotationPayload['teams'][number]>();
  if (input.injuries?.teams) {
    for (const ti of input.injuries.teams) {
      injuryByTeamAbbr.set(String(ti.teamAbbr || '').toUpperCase(), ti);
    }
  }

  // 7. Pre-compute contract market calibration curve across all players with contracts & games
  const playerImpactWeights: Array<{ id: string; rawImpact: number; salaryM: number }> = [];
  for (const p of input.players) {
    const gp = Number(p.gamesPlayed ?? p.games?.length ?? 0);
    const mpg = Number(p.averages?.minutes ?? 0);
    const gmSc = Number(p.averages?.gameScore ?? 0);
    const contract =
      contractByPlayerId.get(String(p.id)) || contractByName.get(normNameKey(p.name));
    if (!contract || !Number.isFinite(contract.salary) || contract.salary <= 0) continue;
    const totalMin = gp * mpg;
    // Calibrated impact combines per-game production (GmSc) with durability/volume factor
    const availabilityFactor = clamp(totalMin / 950, 0.2, 1.35);
    const rawImpact = Math.max(0.5, (Math.max(0, gmSc) + 2.5) * availabilityFactor);
    playerImpactWeights.push({
      id: String(p.id),
      rawImpact,
      salaryM: contract.salary / 1_000_000,
    });
  }
  const totalContractSalaryM = playerImpactWeights.reduce((s, x) => s + x.salaryM, 0);
  const totalRawImpact = playerImpactWeights.reduce((s, x) => s + x.rawImpact, 0);
  const dollarsPerImpactUnit =
    totalRawImpact > 0 && totalContractSalaryM > 0
      ? totalContractSalaryM / totalRawImpact
      : 1.45;
  const estMarketValueByPlayerId = new Map<string, number>();
  for (const item of playerImpactWeights) {
    // Non-linear NBA max-player curve (slight super-linear lift for elite stars, capped at ~$62M)
    const linearVal = item.rawImpact * dollarsPerImpactUnit;
    const curved = clamp(Math.pow(linearVal / 12, 1.12) * 12, 1.5, 62.0);
    estMarketValueByPlayerId.set(item.id, r2(curved));
  }

  // 8. Compute League Average Teammate Conversion Pct (AST / Potential AST)
  const convSamples: number[] = [];
  for (const p of input.players) {
    const tr = lookupEntity(playerTrackingMap, p.id, undefined, p.name);
    const astPg = Number(p.averages?.assists ?? 0);
    if (tr && Number(tr.potentialAst || 0) >= 3) {
      convSamples.push(clamp((astPg / tr.potentialAst) * 100, 15, 95));
    }
  }
  const leagueAvgTeammateConvPct =
    convSamples.length > 0
      ? r1(convSamples.reduce((s, v) => s + v, 0) / convSamples.length)
      : 52.0;

  // 9. Build Players Raw Rows (first pass before percentile composites for Heliocentrism / Off-Ball)
  const teamMetaByAbbr = new Map<string, ZeroCostEngineInput['teams'][number]>();
  for (const t of input.teams) {
    teamMetaByAbbr.set(String(t.abbreviation || '').toUpperCase(), t);
  }

  const rawPlayerRows: ZeroCostPlayerRow[] = [];
  const helioInputs: {
    id: string;
    timeOfPoss36: number | null;
    dribPerTouch: number | null;
    secPerTouch: number | null;
    drivesPer36: number | null;
    pullUpFgaPer36: number | null;
    pctUastFgm: number | null;
    usgPct: number | null;
    pctAstFgm: number | null;
    csVolumeEff: number | null;
    screenAstPts: number | null;
    ptsPerTouch: number | null;
  }[] = [];

  for (const p of input.players) {
    const pid = String(p.id);
    const teamAbbr = String(p.teamAbbr || '').toUpperCase();
    const tMeta = teamMetaByAbbr.get(teamAbbr);
    const gp = Number(p.gamesPlayed ?? p.games?.length ?? 0);
    const mpg = r1(Number(p.averages?.minutes ?? 0));
    const totalMin = Math.round(gp * mpg);
    const ptsPg = r1(Number(p.averages?.points ?? 0));
    const astPg = r1(Number(p.averages?.assists ?? 0));
    const tsPct = r1(Number(p.averages?.tsPct ?? 0));
    const usgPct = r1(Number(p.averages?.usgEst ?? 0));
    const gmScPg = r1(Number(p.averages?.gameScore ?? 0));

    const zones = lookupEntity(playerZonesMap, pid, undefined, p.name);
    const tr = lookupEntity(playerTrackingMap, pid, undefined, p.name);
    const sc = lookupEntity(playerScoringMap, pid, undefined, p.name);
    const dh = lookupEntity(playerDefHustleMap, pid, undefined, p.name);
    const vio = lookupEntity(playerViolationsMap, pid, undefined, p.name);
    const onOff = onOffByPlayerId.get(pid);
    const contract = contractByPlayerId.get(pid) || contractByName.get(normNameKey(p.name));
    const career =
      input.careerHistory?.players?.[pid] || careerByName.get(normNameKey(p.name));

    const isTwoWay = Boolean(contract?.isTwoWay);
    const expYears =
      typeof contract?.experienceYears === 'number'
        ? contract.experienceYears
        : typeof p.experienceYears === 'number'
        ? p.experienceYears
        : typeof p.fromYear === 'number' && p.fromYear > 0
        ? Math.max(0, 2026 - p.fromYear)
        : null;
    const isRookieScale =
      isTwoWay || (expYears !== null && expYears <= 3 && (contract?.salary ?? 0) < 16_000_000);

    // 01. SMOE
    const smoe = computeZoneSmoe(zones, leagueZoneFgPct, leagueAvgEfgPct);

    // 02. Heliocentrismo / Off-Ball raw inputs (strict > 0 guards on optical tracking sub-endpoints)
    const trMin = Number(tr?.min || mpg || 0);
    const timeOfPossPg =
      tr && Number.isFinite(Number(tr.timeOfPoss)) && Number(tr.timeOfPoss) > 0
        ? r2(Number(tr.timeOfPoss))
        : null;
    const timeOfPoss36 =
      timeOfPossPg !== null && trMin >= 8 ? r2((timeOfPossPg / trMin) * 36) : null;
    const avgDribPerTouch =
      tr && Number.isFinite(Number(tr.avgDribPerTouch)) && Number(tr.avgDribPerTouch) > 0
        ? r2(Number(tr.avgDribPerTouch))
        : null;
    const avgSecPerTouch =
      tr && Number.isFinite(Number(tr.avgSecPerTouch)) && Number(tr.avgSecPerTouch) > 0
        ? r2(Number(tr.avgSecPerTouch))
        : null;
    const drivesPer36 =
      tr && Number.isFinite(Number(tr.drives)) && Number(tr.drives) > 0 && trMin >= 8
        ? r2((Number(tr.drives) / trMin) * 36)
        : null;
    const pullUpFgaPer36 =
      tr && Number.isFinite(Number(tr.pullUpFga)) && Number(tr.pullUpFga) > 0 && trMin >= 8
        ? r2((Number(tr.pullUpFga) / trMin) * 36)
        : null;
    const pctAstFgm = sc ? normalizePct100(sc.pctAstFgm) : null;
    const pctUastFgm = sc ? normalizePct100(sc.pctUastFgm) : null;
    const csFga = Number(tr?.catchShootFga || 0);
    const rawCsEfg = tr ? normalizePct100(tr.catchShootEfgPct) : null;
    const catchShootEfgPct =
      rawCsEfg !== null && rawCsEfg > 0 && (csFga > 0 || tr?.catchShootFga === undefined)
        ? rawCsEfg
        : null;
    const ptsPerTouch =
      tr && Number.isFinite(Number(tr.ptsPerTouch)) && Number(tr.ptsPerTouch) > 0
        ? r2(Number(tr.ptsPerTouch))
        : null;
    const csVolumeEff =
      catchShootEfgPct !== null && csFga > 0 ? r2(catchShootEfgPct * Math.sqrt(csFga)) : null;

    helioInputs.push({
      id: pid,
      timeOfPoss36,
      dribPerTouch: avgDribPerTouch,
      secPerTouch: avgSecPerTouch,
      drivesPer36,
      pullUpFgaPer36,
      pctUastFgm,
      usgPct: usgPct > 0 ? usgPct : null,
      pctAstFgm,
      csVolumeEff,
      screenAstPts: dh && Number.isFinite(Number(dh.screenAstPts)) ? r1(Number(dh.screenAstPts)) : null,
      ptsPerTouch,
    });

    // 03. Ghost Assists & Real Playmaking
    const potentialAstPg =
      tr && Number.isFinite(Number(tr.potentialAst)) ? r1(Number(tr.potentialAst)) : null;
    const ghostAstPg =
      potentialAstPg !== null ? r1(Math.max(0, potentialAstPg - astPg)) : null;
    const teammateConvPct =
      potentialAstPg !== null && potentialAstPg >= 1.5
        ? r1(clamp((astPg / potentialAstPg) * 100, 0, 100))
        : null;
    const teammateConvDelta =
      teammateConvPct !== null ? r1(teammateConvPct - leagueAvgTeammateConvPct) : null;
    const secondaryAstPg =
      tr && Number.isFinite(Number(tr.secondaryAst)) ? r1(Number(tr.secondaryAst)) : null;
    const astPtsCreatedPg =
      tr && Number.isFinite(Number(tr.astPtsCreated)) ? r1(Number(tr.astPtsCreated)) : null;
    const screenAstPtsPg =
      dh && Number.isFinite(Number(dh.screenAstPts)) ? r1(Number(dh.screenAstPts)) : null;
    const totalCreationPtsPg =
      astPtsCreatedPg !== null || screenAstPtsPg !== null || secondaryAstPg !== null
        ? r1(
            (astPtsCreatedPg ?? 0) +
              (screenAstPtsPg ?? 0) +
              (secondaryAstPg ?? 0) * 2.2
          )
        : null;

    // 04. Motor Físico e Impuesto B2B
    const distMiles =
      tr && Number.isFinite(Number(tr.distMiles)) && Number(tr.distMiles) > 0
        ? Number(tr.distMiles)
        : null;
    const milesPer36 =
      distMiles !== null && trMin >= 8 ? r2((distMiles / trMin) * 36) : null;
    const avgSpeed =
      tr && Number.isFinite(Number(tr.avgSpeed)) && Number(tr.avgSpeed) > 0
        ? r2(Number(tr.avgSpeed))
        : null;
    const avgSpeedOff =
      tr && Number.isFinite(Number(tr.avgSpeedOff)) && Number(tr.avgSpeedOff) > 0
        ? r2(Number(tr.avgSpeedOff))
        : null;
    const avgSpeedDef =
      tr && Number.isFinite(Number(tr.avgSpeedDef)) && Number(tr.avgSpeedDef) > 0
        ? r2(Number(tr.avgSpeedDef))
        : null;

    // Compute B2B vs Rested splits from player game logs + team B2B dates
    const b2bDates = teamDateB2bMap.get(teamAbbr);
    let b2bGames = 0;
    let b2bPtsSum = 0;
    let b2bTsaSum = 0;
    let restedGames = 0;
    let restedPtsSum = 0;
    let restedTsaSum = 0;
    for (const g of p.games || []) {
      if (!g || Number(g.minutes || 0) <= 0) continue;
      const gDate = String(g.date || '').slice(0, 10);
      const gTeam = String(g.teamAbbr || teamAbbr).toUpperCase();
      const gB2bSet = teamDateB2bMap.get(gTeam) || b2bDates;
      const isB2b = Boolean(gB2bSet && gB2bSet.has(gDate));
      const pts = Number(g.points || 0);
      const tsa = Number(g.fga || 0) + 0.44 * Number(g.fta || 0);
      if (isB2b) {
        b2bGames += 1;
        b2bPtsSum += pts;
        b2bTsaSum += tsa;
      } else {
        restedGames += 1;
        restedPtsSum += pts;
        restedTsaSum += tsa;
      }
    }
    const b2bPtsPg = b2bGames >= 2 ? r1(b2bPtsSum / b2bGames) : null;
    const restedPtsPg = restedGames >= 2 ? r1(restedPtsSum / restedGames) : null;
    const b2bPtsDelta =
      b2bPtsPg !== null && restedPtsPg !== null ? r1(b2bPtsPg - restedPtsPg) : null;
    const b2bTs = b2bGames >= 2 && b2bTsaSum > 0 ? (b2bPtsSum / (2 * b2bTsaSum)) * 100 : null;
    const restedTs =
      restedGames >= 2 && restedTsaSum > 0 ? (restedPtsSum / (2 * restedTsaSum)) * 100 : null;
    const b2bTsDelta =
      b2bTs !== null && restedTs !== null ? r1(b2bTs - restedTs) : null;

    // 05. Defense & Box-Out Value
    const dhMin = Number(dh?.min || mpg || 0);
    const dFgaPg = dh && Number.isFinite(Number(dh.dFga)) ? r1(Number(dh.dFga)) : null;
    const pctPlusMinus =
      dh && Number.isFinite(Number(dh.pctPlusMinus)) ? r1(Number(dh.pctPlusMinus)) : null;
    const dfgImpactScore =
      dFgaPg !== null && dFgaPg >= 3 && pctPlusMinus !== null
        ? r1(-pctPlusMinus * Math.sqrt(dFgaPg))
        : null;
    const deflectionsPg =
      dh && Number.isFinite(Number(dh.deflections)) ? r1(Number(dh.deflections)) : null;
    const chargesDrawnPg =
      dh && Number.isFinite(Number(dh.chargesDrawn)) ? r2(Number(dh.chargesDrawn)) : null;
    const looseBallsPg =
      dh && Number.isFinite(Number(dh.looseBalls)) ? Number(dh.looseBalls) : 0;
    const hustleDisruption36 =
      dh && dhMin >= 8
        ? r1(
            (((deflectionsPg ?? 0) + (chargesDrawnPg ?? 0) * 2.5 + looseBallsPg) / dhMin) *
              36
          )
        : null;
    const boxOutsPg =
      dh && Number.isFinite(Number(dh.boxOuts)) ? r1(Number(dh.boxOuts)) : null;
    const boxOutTeamRebsPg =
      dh && Number.isFinite(Number(dh.boxOutTeamRebs)) ? r1(Number(dh.boxOutTeamRebs)) : null;
    const boxOutTeamRebPct =
      boxOutsPg !== null && boxOutsPg >= 0.4 && boxOutTeamRebsPg !== null
        ? r1(clamp((boxOutTeamRebsPg / boxOutsPg) * 100, 0, 100))
        : null;

    // 06. Foul Magnet & Tactical Discipline
    const vioMin = Number(vio?.min || mpg || 0);
    const vioGp = Math.max(1, Number(vio?.gp || gp || 1));
    const pfdPg =
      vio && Number.isFinite(Number(vio.pfd))
        ? r1(Number(vio.pfd))
        : dh && Number.isFinite(Number(dh.pfd))
        ? r1(Number(dh.pfd))
        : null;
    const pfPg =
      vio && Number.isFinite(Number(vio.pf))
        ? r1(Number(vio.pf))
        : dh && Number.isFinite(Number(dh.pf))
        ? r1(Number(dh.pf))
        : null;
    const foulMagnet36 =
      pfdPg !== null && pfPg !== null && vioMin >= 8
        ? r2(((pfdPg - pfPg) / vioMin) * 36)
        : null;
    const totalViol = vio && Number.isFinite(Number(vio.totalViolations)) ? Number(vio.totalViolations) : null;
    const violationsPer36 =
      totalViol !== null && vioMin >= 8
        ? r2(((totalViol / vioGp) / vioMin) * 36)
        : null;
    const avoidableViolationsTotal = vio
      ? Math.round(
          Number(vio.travel || 0) +
            Number(vio.offFoul || 0) +
            Number(vio.defThreeSec || 0) +
            Number(vio.defGoaltending || 0)
        )
      : null;

    // 07. Playoff Riser vs Playoff Dropper (supports real seasons[] and legacy totals/averages)
    const regCareer = aggregateCareerBucket(career?.regular);
    const poCareer = aggregateCareerBucket(career?.playoffs);
    const playoffGames = poCareer?.gp ?? 0;
    const regularGamesCareer = regCareer?.gp ?? 0;
    let poPtsDelta: number | null = null;
    let poTsDelta: number | null = null;
    let poAstTovDelta: number | null = null;
    let poRebDelta: number | null = null;
    let playoffRiserScore: number | null = null;
    let playoffTier: ZeroCostPlayerRow['playoffTier'] = null;
    if (poCareer && regCareer && playoffGames >= 5 && regularGamesCareer >= 15) {
      poPtsDelta = r1(poCareer.pts - regCareer.pts);
      poTsDelta = r1(poCareer.tsPct - regCareer.tsPct);
      const regAstTov = regCareer.ast / Math.max(0.4, regCareer.tov);
      const poAstTov = poCareer.ast / Math.max(0.4, poCareer.tov);
      poAstTovDelta = r2(poAstTov - regAstTov);
      poRebDelta = r1(poCareer.reb - regCareer.reb);
      playoffRiserScore = r1(
        poPtsDelta * 0.55 + poTsDelta * 0.9 + poAstTovDelta * 1.6 + poRebDelta * 0.35
      );
      playoffTier =
        playoffRiserScore >= 1.5
          ? 'Playoff Riser'
          : playoffRiserScore <= -1.5
          ? 'Playoff Dropper'
          : 'Estable';
    }

    // 08. Contract Surplus
    const salaryM =
      contract && Number.isFinite(contract.salary) && contract.salary > 0
        ? r2(contract.salary / 1_000_000)
        : null;
    const estimatedValueM = estMarketValueByPlayerId.get(pid) ?? null;
    const contractSurplusM =
      salaryM !== null && estimatedValueM !== null ? r2(estimatedValueM - salaryM) : null;
    const totalGmSc = gmScPg * gp;
    const costPer100GmScM =
      salaryM !== null && totalGmSc >= 40 ? r2((salaryM / totalGmSc) * 100) : null;

    // 10. Pace Push & On-Off
    const paceOn = onOff && Number.isFinite(Number(onOff.paceOn)) ? r1(Number(onOff.paceOn)) : null;
    const paceOff = onOff && Number.isFinite(Number(onOff.paceOff)) ? r1(Number(onOff.paceOff)) : null;
    const pacePush = paceOn !== null && paceOff !== null ? r1(paceOn - paceOff) : null;
    const onOffNetDiff =
      onOff && Number.isFinite(Number(onOff.netDiff)) ? r1(Number(onOff.netDiff)) : null;
    const onOffMinOn = Math.round(Number(onOff?.minOn || 0));

    const teamInfo = NBA_TEAMS_MAP[teamAbbr];
    const confRaw = String(p.conference || tMeta?.conference || getTeamConference(teamAbbr) || 'West');
    const conference: 'East' | 'West' = /east|este/i.test(confRaw) ? 'East' : 'West';

    rawPlayerRows.push({
      playerId: pid,
      playerName: p.name,
      teamId: String(p.teamId || tMeta?.id || ''),
      teamAbbr,
      teamName: p.teamName || tMeta?.name || teamInfo?.name || teamAbbr,
      conference,
      position: String(p.position || ''),
      gp,
      mpg,
      totalMin,
      ptsPg,
      astPg,
      tsPct,
      usgPct,
      gmScPg,
      isRookieScale,
      isTwoWay,
      shotFgaTotal: smoe.fgaTotal,
      realFgPct: smoe.realFgPct,
      expectedFgPct: smoe.expectedFgPct,
      smoeFg: smoe.smoeFg,
      realEfgPct: smoe.realEfgPct,
      expectedEfgPct: smoe.expectedEfgPct,
      smoeEfg: smoe.smoeEfg,
      shotQualityDelta: smoe.shotQualityDelta,
      timeOfPossPg,
      avgDribPerTouch,
      avgSecPerTouch,
      pctAstFgm: pctAstFgm !== null ? r1(pctAstFgm) : null,
      pctUastFgm: pctUastFgm !== null ? r1(pctUastFgm) : null,
      catchShootEfgPct: catchShootEfgPct !== null ? r1(catchShootEfgPct) : null,
      ptsPerTouch,
      heliocentrismIndex: null,
      offBallIndex: null,
      creatorArchetype: null,
      potentialAstPg,
      ghostAstPg,
      teammateConvPct,
      teammateConvDelta,
      secondaryAstPg,
      astPtsCreatedPg,
      screenAstPtsPg,
      totalCreationPtsPg,
      milesPer36,
      avgSpeed,
      avgSpeedOff,
      avgSpeedDef,
      b2bGames,
      restedGames,
      b2bPtsPg,
      restedPtsPg,
      b2bPtsDelta,
      b2bTsDelta,
      dFgaPg,
      pctPlusMinus,
      dfgImpactScore,
      deflectionsPg,
      chargesDrawnPg,
      hustleDisruption36,
      boxOutsPg,
      boxOutTeamRebsPg,
      boxOutTeamRebPct,
      pfdPg,
      pfPg,
      foulMagnet36,
      violationsPer36,
      avoidableViolationsTotal,
      playoffGames,
      regularGamesCareer,
      poPtsDelta,
      poTsDelta,
      poAstTovDelta,
      poRebDelta,
      playoffRiserScore,
      playoffTier,
      salaryM,
      estimatedValueM,
      contractSurplusM,
      costPer100GmScM,
      paceOn,
      paceOff,
      pacePush,
      onOffNetDiff,
      onOffMinOn,
    });
  }

  // Second pass: Percentile-calibrated Heliocentrism & Off-Ball indices (0–100)
  const pTop36 = computePercentileRankMap(helioInputs.map((x) => ({ id: x.id, value: x.timeOfPoss36 })));
  const pDrib = computePercentileRankMap(helioInputs.map((x) => ({ id: x.id, value: x.dribPerTouch })));
  const pSec = computePercentileRankMap(helioInputs.map((x) => ({ id: x.id, value: x.secPerTouch })));
  const pDrives = computePercentileRankMap(helioInputs.map((x) => ({ id: x.id, value: x.drivesPer36 })));
  const pPullUp = computePercentileRankMap(helioInputs.map((x) => ({ id: x.id, value: x.pullUpFgaPer36 })));
  const pUast = computePercentileRankMap(helioInputs.map((x) => ({ id: x.id, value: x.pctUastFgm })));
  const pUsg = computePercentileRankMap(helioInputs.map((x) => ({ id: x.id, value: x.usgPct })));

  const pAstFgm = computePercentileRankMap(helioInputs.map((x) => ({ id: x.id, value: x.pctAstFgm })));
  const pCsVol = computePercentileRankMap(helioInputs.map((x) => ({ id: x.id, value: x.csVolumeEff })));
  const pScreen = computePercentileRankMap(helioInputs.map((x) => ({ id: x.id, value: x.screenAstPts })));
  const pPpt = computePercentileRankMap(helioInputs.map((x) => ({ id: x.id, value: x.ptsPerTouch })));

  for (const row of rawPlayerRows) {
    const hComps: Array<{ w: number; v: number | undefined }> = [
      { w: 0.24, v: pTop36.get(row.playerId) },
      { w: 0.18, v: pDrib.get(row.playerId) },
      { w: 0.12, v: pSec.get(row.playerId) },
      { w: 0.14, v: pDrives.get(row.playerId) },
      { w: 0.10, v: pPullUp.get(row.playerId) },
      { w: 0.12, v: pUast.get(row.playerId) },
      { w: 0.10, v: pUsg.get(row.playerId) },
    ];
    let hWeight = 0;
    let hSum = 0;
    for (const c of hComps) {
      if (typeof c.v === 'number') {
        hWeight += c.w;
        hSum += c.v * c.w;
      }
    }
    if (hWeight >= 0.32) {
      row.heliocentrismIndex = r1(hSum / hWeight);
    }

    const oComps: Array<{ w: number; v: number | undefined }> = [
      { w: 0.36, v: pAstFgm.get(row.playerId) },
      { w: 0.28, v: pCsVol.get(row.playerId) },
      { w: 0.20, v: pScreen.get(row.playerId) },
      { w: 0.16, v: pPpt.get(row.playerId) },
    ];
    let oWeight = 0;
    let oSum = 0;
    for (const c of oComps) {
      if (typeof c.v === 'number') {
        oWeight += c.w;
        oSum += c.v * c.w;
      }
    }
    if (oWeight >= 0.35) {
      row.offBallIndex = r1(oSum / oWeight);
    }

    if (row.heliocentrismIndex !== null) {
      if (row.heliocentrismIndex >= 76) {
        row.creatorArchetype = 'Heliocéntrico';
      } else if (row.heliocentrismIndex >= 52) {
        row.creatorArchetype = 'Creador Híbrido';
      } else if ((row.offBallIndex ?? 0) >= 62) {
        row.creatorArchetype = 'Conector Off-Ball';
      } else {
        row.creatorArchetype = 'Finalizador';
      }
    }
  }

  // 10. Build Teams Rows
  const playersByTeamAbbr = new Map<string, ZeroCostEngineInput['players']>();
  for (const p of input.players) {
    const abbr = String(p.teamAbbr || '').toUpperCase();
    const arr = playersByTeamAbbr.get(abbr) || [];
    arr.push(p);
    playersByTeamAbbr.set(abbr, arr);
  }

  const teamRows: ZeroCostTeamRow[] = [];
  for (const t of input.teams) {
    const abbr = String(t.abbreviation || '').toUpperCase();
    const gp = Math.max(1, Number(t.wins || 0) + Number(t.losses || 0));
    const winPct = r1((Number(t.wins || 0) / gp) * 100);
    const avgPf = r1(Number(t.avgPointsFor || 0));
    const avgPa = r1(Number(t.avgPointsAgainst || 0));

    const zones = lookupEntity(teamZonesMap, String(t.id), abbr, t.name);
    const tr = lookupEntity(teamTrackingMap, String(t.id), abbr, t.name);
    const dh = lookupEntity(teamDefHustleMap, String(t.id), abbr, t.name);
    const vio = lookupEntity(teamViolationsMap, String(t.id), abbr, t.name);
    const cl = lookupEntity(teamClutchMap, String(t.id), abbr, t.name);
    const capSheet = capSheetByAbbr.get(abbr);
    const injImpact = injuryByTeamAbbr.get(abbr);

    // 01. Team SMOE
    const smoe = computeZoneSmoe(zones, leagueZoneFgPct, leagueAvgEfgPct);

    // 03. Team Playmaking & Ghost Assists
    const astPg = r1(Number(t.astPg ?? 0));
    const potentialAstPg =
      tr && Number.isFinite(Number(tr.potentialAst)) ? r1(Number(tr.potentialAst)) : null;
    const ghostAstPg =
      potentialAstPg !== null && astPg > 0
        ? r1(Math.max(0, potentialAstPg - astPg))
        : null;
    const teammateConvPct =
      potentialAstPg !== null && potentialAstPg > 0 && astPg > 0
        ? r1(clamp((astPg / potentialAstPg) * 100, 0, 100))
        : null;
    const secondaryAstPg =
      tr && Number.isFinite(Number(tr.secondaryAst)) ? r1(Number(tr.secondaryAst)) : null;
    const screenAstPtsPg =
      dh && Number.isFinite(Number(dh.screenAstPts)) ? r1(Number(dh.screenAstPts)) : null;
    const astPtsCreatedPg =
      tr && Number.isFinite(Number(tr.astPtsCreated)) ? Number(tr.astPtsCreated) : 0;
    const totalCreationPtsPg =
      tr || dh
        ? r1(astPtsCreatedPg + (screenAstPtsPg ?? 0) + (secondaryAstPg ?? 0) * 2.2)
        : null;

    // 04. Team Motor & B2B Fatigue
    const distMilesPg =
      tr && Number.isFinite(Number(tr.distMiles)) && Number(tr.distMiles) > 0
        ? r2(Number(tr.distMiles))
        : null;
    const avgSpeed =
      tr && Number.isFinite(Number(tr.avgSpeed)) && Number(tr.avgSpeed) > 0
        ? r2(Number(tr.avgSpeed))
        : null;
    const b2bDates = teamDateB2bMap.get(abbr) || new Set<string>();
    const resultsMap = teamGameResultByDate.get(abbr) || new Map();
    let b2bGames = 0;
    let b2bWins = 0;
    let b2bMarginSum = 0;
    let restedGames = 0;
    let restedWins = 0;
    let restedMarginSum = 0;
    for (const [dIso, res] of resultsMap.entries()) {
      if (b2bDates.has(dIso)) {
        b2bGames += 1;
        if (res.isWin) b2bWins += 1;
        b2bMarginSum += res.margin;
      } else {
        restedGames += 1;
        if (res.isWin) restedWins += 1;
        restedMarginSum += res.margin;
      }
    }
    const b2bWinPct = b2bGames > 0 ? r1((b2bWins / b2bGames) * 100) : null;
    const restedWinPct = restedGames > 0 ? r1((restedWins / restedGames) * 100) : null;
    const b2bWinPctDelta =
      b2bWinPct !== null && restedWinPct !== null ? r1(b2bWinPct - restedWinPct) : null;
    const b2bNetDelta =
      b2bGames > 0 && restedGames > 0
        ? r1(b2bMarginSum / b2bGames - restedMarginSum / restedGames)
        : null;

    // 05. Team Defense & Box-Out
    const defRating =
      dh && Number.isFinite(Number(dh.defRating)) && Number(dh.defRating) > 0
        ? r1(Number(dh.defRating))
        : null;
    const pctPlusMinus =
      dh && Number.isFinite(Number(dh.pctPlusMinus)) ? r1(Number(dh.pctPlusMinus)) : null;
    const dFga = Number(dh?.dFga || 0);
    const dfgImpactScore =
      pctPlusMinus !== null && dFga > 0 ? r1(-pctPlusMinus * Math.sqrt(dFga)) : null;
    const deflectionsPg =
      dh && Number.isFinite(Number(dh.deflections)) ? r1(Number(dh.deflections)) : null;
    const chargesDrawnPg =
      dh && Number.isFinite(Number(dh.chargesDrawn)) ? r2(Number(dh.chargesDrawn)) : null;
    const hustleDisruptionPg =
      dh
        ? r1((deflectionsPg ?? 0) + (chargesDrawnPg ?? 0) * 2.5 + Number(dh.looseBalls || 0))
        : null;
    const boxOutsPg =
      dh && Number.isFinite(Number(dh.boxOuts)) ? r1(Number(dh.boxOuts)) : null;
    const boxOutTeamRebsPg =
      dh && Number.isFinite(Number(dh.boxOutTeamRebs)) ? r1(Number(dh.boxOutTeamRebs)) : null;
    const boxOutTeamRebPct =
      boxOutsPg !== null && boxOutsPg > 0 && boxOutTeamRebsPg !== null
        ? r1(clamp((boxOutTeamRebsPg / boxOutsPg) * 100, 0, 100))
        : null;

    // 06. Team Foul Magnet & Violations
    const vioGp = Math.max(1, Number(vio?.gp || gp));
    const pfdPg =
      vio && Number.isFinite(Number(vio.pfd))
        ? r1(Number(vio.pfd))
        : dh && Number.isFinite(Number(dh.pfd))
        ? r1(Number(dh.pfd))
        : null;
    const pfPg =
      vio && Number.isFinite(Number(vio.pf))
        ? r1(Number(vio.pf))
        : dh && Number.isFinite(Number(dh.pf))
        ? r1(Number(dh.pf))
        : null;
    const foulMagnetPg = pfdPg !== null && pfPg !== null ? r1(pfdPg - pfPg) : null;
    const violationsPg =
      vio && Number.isFinite(Number(vio.totalViolations))
        ? r2(Number(vio.totalViolations) / vioGp)
        : null;

    // 08. Team Injured Payroll Cost
    const activePayrollM =
      capSheet && Number.isFinite(capSheet.activePayroll) && capSheet.activePayroll > 0
        ? r2(capSheet.activePayroll / 1_000_000)
        : null;
    let injuredPayrollRaw = 0;
    let outOrDoubtfulCount = 0;
    let questionableCount = 0;
    let topInjuredPlayerName: string | null = null;
    let topInjuredSalaryRaw = 0;
    if (injImpact?.injuries) {
      for (const inj of injImpact.injuries) {
        const st = String(inj.statusCode || inj.statusRaw || '').toLowerCase();
        const weight =
          st === 'out' || st === 'ir' || st === 'suspended'
            ? 1.0
            : st === 'doubtful'
            ? 0.85
            : st === 'questionable' || st === 'dtd' || st === 'day-to-day'
            ? 0.45
            : Number.isFinite(Number(inj.absenceProbability)) && Number(inj.absenceProbability) >= 0.4
            ? Number(inj.absenceProbability)
            : 0;
        if (weight <= 0) continue;
        if (weight >= 0.85) outOrDoubtfulCount += 1;
        else questionableCount += 1;

        const pc =
          (inj.playerId ? contractByPlayerId.get(String(inj.playerId)) : undefined) ||
          contractByName.get(normNameKey(inj.name));
        const sal = Number(pc?.salary || 0);
        if (sal > 0) {
          injuredPayrollRaw += sal * weight;
          if (sal > topInjuredSalaryRaw) {
            topInjuredSalaryRaw = sal;
            topInjuredPlayerName = inj.name;
          }
        }
      }
    }
    const injuredPayrollM = r2(injuredPayrollRaw / 1_000_000);
    const injuredPayrollPct =
      activePayrollM && activePayrollM > 0 ? r1((injuredPayrollM / activePayrollM) * 100) : 0;
    const healthyPayrollM =
      activePayrollM !== null ? r2(Math.max(0, activePayrollM - injuredPayrollM)) : null;

    // 09. Luck & Regression Radar (Pythagorean exponent 13.91 + Opp 3P% + Clutch)
    const pfPow = Math.pow(Math.max(50, avgPf), 13.91);
    const paPow = Math.pow(Math.max(50, avgPa), 13.91);
    const pythPct = pfPow / (pfPow + paPow);
    const pythagoreanWins = r1(gp * pythPct);
    const luckWinsDelta = r1(Number(t.wins || 0) - pythagoreanWins);
    const oppFg3PctRaw = dh ? normalizePct100(dh.oppFg3Pct) : null;
    const oppFg3Pct = oppFg3PctRaw !== null ? r1(oppFg3PctRaw) : null;
    // Positive opp3PtLuckDelta means opponents are shooting unusually COLD against this team
    const opp3PtLuckDelta =
      oppFg3Pct !== null ? r1(leagueAvgOppFg3Pct - oppFg3Pct) : null;
    let clutchGp = Number(cl?.gp || 0);
    let clutchWinPct =
      cl && clutchGp >= 3
        ? r1((normalizePct100(cl.wPct) ?? (Number(cl.w || 0) / clutchGp) * 100))
        : null;
    if (clutchWinPct === null && resultsMap.size > 0) {
      let closeGp = 0;
      let closeWins = 0;
      for (const res of resultsMap.values()) {
        if (Math.abs(res.margin) <= 5) {
          closeGp += 1;
          if (res.isWin) closeWins += 1;
        }
      }
      clutchGp = closeGp;
      if (closeGp >= 3) {
        clutchWinPct = r1((closeWins / closeGp) * 100);
      }
    }
    const clutchVsOverallDelta =
      clutchWinPct !== null ? r1(clutchWinPct - winPct) : null;
    const luckCompositeScore = r1(
      luckWinsDelta * 1.4 +
        (opp3PtLuckDelta ?? 0) * 0.9 +
        ((clutchVsOverallDelta ?? 0) / 10) * 0.6
    );
    const luckVerdict: ZeroCostTeamRow['luckVerdict'] =
      luckCompositeScore >= 2.2
        ? 'Sobrevalorado · Riesgo de regresión'
        : luckCompositeScore <= -2.2
        ? 'Infravalorado · Potencial rebote'
        : 'Rendimiento sostenible';

    // 10. Star Dependency (from On-Off splits + team game results with/without pillar)
    const teamOnOff = onOffByTeamAbbr.get(abbr) || [];
    const minOnThreshold = Math.max(120, Math.round(gp * 8));
    const eligiblePillars = teamOnOff
      .filter((s) => Number(s.minOn || 0) >= minOnThreshold && Number(s.minOff || 0) >= 60)
      .sort((a, b) => Number(b.netDiff || 0) - Number(a.netDiff || 0));
    const pillar = eligiblePillars[0] || teamOnOff[0] || null;
    let gamesWithPillar = 0;
    let winsWithPillar = 0;
    let gamesWithoutPillar = 0;
    let winsWithoutPillar = 0;
    if (pillar) {
      const teamPlayers = playersByTeamAbbr.get(abbr) || [];
      const pillarPlayer = teamPlayers.find(
        (pl) =>
          String(pl.id) === String(pillar.playerId) ||
          normNameKey(pl.name) === normNameKey(pillar.playerName)
      );
      const playedDates = new Set<string>(
        (pillarPlayer?.games || [])
          .filter((g) => Number(g.minutes || 0) > 0)
          .map((g) => String(g.date || '').slice(0, 10))
      );
      for (const [dIso, res] of resultsMap.entries()) {
        if (playedDates.has(dIso)) {
          gamesWithPillar += 1;
          if (res.isWin) winsWithPillar += 1;
        } else {
          gamesWithoutPillar += 1;
          if (res.isWin) winsWithoutPillar += 1;
        }
      }
    }
    const winPctWithPillar =
      gamesWithPillar >= 3 ? r1((winsWithPillar / gamesWithPillar) * 100) : null;
    const winPctWithoutPillar =
      gamesWithoutPillar >= 2 ? r1((winsWithoutPillar / gamesWithoutPillar) * 100) : null;
    const pillarOnOffNetDiff =
      pillar && Number.isFinite(Number(pillar.netDiff)) ? r1(Number(pillar.netDiff)) : null;
    const pillarPacePush =
      pillar &&
      Number.isFinite(Number(pillar.paceOn)) &&
      Number.isFinite(Number(pillar.paceOff))
        ? r1(Number(pillar.paceOn) - Number(pillar.paceOff))
        : null;
    const winGapBonus =
      winPctWithPillar !== null && winPctWithoutPillar !== null
        ? (winPctWithPillar - winPctWithoutPillar) * 0.15
        : 0;
    const starDependencyIndex =
      pillarOnOffNetDiff !== null ? r1(Math.max(0, pillarOnOffNetDiff) + Math.max(0, winGapBonus)) : null;

    const confRaw = String(t.conference || getTeamConference(abbr) || 'West');
    const conference: 'East' | 'West' = /east|este/i.test(confRaw) ? 'East' : 'West';

    teamRows.push({
      teamId: String(t.id),
      teamAbbr: abbr,
      teamName: t.name,
      conference,
      wins: Number(t.wins || 0),
      losses: Number(t.losses || 0),
      gp,
      winPct,
      avgPointsFor: avgPf,
      avgPointsAgainst: avgPa,
      netRtg: r1(Number(t.netRtg || 0)),
      shotFgaTotal: smoe.fgaTotal,
      realFgPct: smoe.realFgPct,
      expectedFgPct: smoe.expectedFgPct,
      smoeFg: smoe.smoeFg,
      realEfgPct: smoe.realEfgPct,
      expectedEfgPct: smoe.expectedEfgPct,
      smoeEfg: smoe.smoeEfg,
      shotQualityDelta: smoe.shotQualityDelta,
      astPg,
      potentialAstPg,
      ghostAstPg,
      teammateConvPct,
      secondaryAstPg,
      screenAstPtsPg,
      totalCreationPtsPg,
      distMilesPg,
      avgSpeed,
      b2bGames,
      restedGames,
      b2bWinPct,
      restedWinPct,
      b2bWinPctDelta,
      b2bNetDelta,
      defRating,
      pctPlusMinus,
      dfgImpactScore,
      deflectionsPg,
      chargesDrawnPg,
      hustleDisruptionPg,
      boxOutsPg,
      boxOutTeamRebsPg,
      boxOutTeamRebPct,
      pfdPg,
      pfPg,
      foulMagnetPg,
      violationsPg,
      activePayrollM,
      injuredPayrollM,
      injuredPayrollPct,
      outOrDoubtfulCount,
      questionableCount,
      healthyPayrollM,
      topInjuredPlayerName,
      topInjuredSalaryM: topInjuredSalaryRaw > 0 ? r2(topInjuredSalaryRaw / 1_000_000) : null,
      pythagoreanWins,
      luckWinsDelta,
      oppFg3Pct,
      opp3PtLuckDelta,
      clutchGp,
      clutchWinPct,
      clutchVsOverallDelta,
      luckCompositeScore,
      luckVerdict,
      pillarPlayerId: pillar ? String(pillar.playerId) : null,
      pillarPlayerName: pillar ? String(pillar.playerName) : null,
      pillarOnOffNetDiff,
      pillarPacePush,
      gamesWithPillar,
      gamesWithoutPillar,
      winPctWithPillar,
      winPctWithoutPillar,
      starDependencyIndex,
    });
  }

  const avgTeamPayrollM =
    teamRows.filter((x) => x.activePayrollM !== null).length > 0
      ? r1(
          teamRows.reduce((s, x) => s + (x.activePayrollM ?? 0), 0) /
            teamRows.filter((x) => x.activePayrollM !== null).length
        )
      : 175.0;

  const qualifiedPlayersCount = rawPlayerRows.filter((p) => p.gp >= 10 && p.mpg >= 14).length;

  const benchmarks: ZeroCostLeagueBenchmarks = {
    leagueAvgFgPct,
    leagueAvgEfgPct,
    leagueAvgOppFg3Pct,
    leagueAvgTeammateConvPct,
    leagueZoneFgPct,
    avgTeamPayrollM,
    qualifiedPlayersCount,
    totalPlayersCount: rawPlayerRows.length,
    totalTeamsCount: teamRows.length,
  };

  return {
    version: 1,
    seasonLabel,
    generatedAt: new Date().toISOString(),
    benchmarks,
    players: rawPlayerRows,
    teams: teamRows,
  };
}
