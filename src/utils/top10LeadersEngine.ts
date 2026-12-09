import type {
  NbaClutchEntry,
  NbaDefenseHustleEntry,
  NbaPlaytypeEntitySummary,
  PlayerGameLog,
  PlayerSummary,
  TeamSummary,
} from '../types/nba';
import { normalizeSearchText, round1 } from './analytics';

export type Top10TimeRange = 'season' | 'last_30d' | 'last_15d' | 'last_7d';
export type Top10ConferenceFilter = 'all' | 'east' | 'west';
export type Top10PositionFilter = 'all' | 'G' | 'F' | 'C';
export type Top10CategoryGroup =
  | 'traditional'
  | 'shooting'
  | 'advanced'
  | 'clutch_hustle'
  | 'playtypes';

export interface Top10AdvancedBundle {
  clutchByPlayerId: Map<string, NbaClutchEntry>;
  hustleByPlayerId: Map<string, NbaDefenseHustleEntry>;
  playtypesByPlayerId: Map<string, NbaPlaytypeEntitySummary>;
}

export interface Top10CategoryDef {
  id: string;
  label: string;
  shortLabel: string;
  group: Top10CategoryGroup;
  unit: string;
  decimals: number;
  higherIsBetter: boolean;
  supportsTimeRange: boolean;
  isSimpleFriendly: boolean;
  qualifierHint: string;
  description: string;
  secondaryHeader: string;
}

export interface Top10RankedPlayer {
  rank: number;
  playerId: string;
  playerName: string;
  teamAbbr: string;
  teamId: string;
  conference: 'Este' | 'Oeste';
  position: string;
  gp: number;
  minAvg: number;
  value: number;
  valueDisplay: string;
  secondaryDisplay: string;
  ptsAvg: number;
  rebAvg: number;
  astAvg: number;
  tsPct: number;
  gmScAvg: number;
  recordDisplay: string;
  gapToFirst: number;
  pctOfFirst: number;
}

export interface Top10CategoryResult {
  category: Top10CategoryDef;
  leaders: Top10RankedPlayer[];
  eligibleCount: number;
  minGamesApplied: number;
  dateFrom: string | null;
  dateTo: string | null;
  verdictLine: string;
}

export type IdealLineupSlotRole =
  | 'Base'
  | 'Escolta'
  | 'Alero'
  | 'Ala-Pívot'
  | 'Pívot';

export interface IdealLineupMember {
  slotIndex: number;
  slotRole: IdealLineupSlotRole;
  positionGroup: 'G' | 'F' | 'C';
  playerId: string;
  playerName: string;
  teamAbbr: string;
  teamId: string;
  conference: 'Este' | 'Oeste';
  position: string;
  gp: number;
  wins: number;
  losses: number;
  winPct: number;
  minAvg: number;
  ptsAvg: number;
  rebAvg: number;
  astAvg: number;
  stlAvg: number;
  blkAvg: number;
  fg3mAvg: number;
  tsPct: number;
  gmScAvg: number;
  plusMinusAvg: number;
  impactScore: number;
  highlightTag: string;
}

export interface IdealLineupsResult {
  timeRange: Top10TimeRange;
  rangeLabel: string;
  dateFrom: string | null;
  dateTo: string | null;
  minGamesApplied: number;
  eligiblePlayersCount: number;
  firstTeam: IdealLineupMember[];
  secondTeam: IdealLineupMember[];
  mvp: IdealLineupMember | null;
  topDefender: IdealLineupMember | null;
  topSixthMan: IdealLineupMember | null;
  verdictLine: string;
}

export interface Top10FilterParams {
  timeRange: Top10TimeRange;
  conference: Top10ConferenceFilter;
  position: Top10PositionFilter;
  minGamesOverride: number | null;
  onlyWatchlist: boolean;
  watchlistIds: Set<string>;
  searchQuery?: string;
}

export const TOP10_TIME_RANGE_META: Array<{
  id: Top10TimeRange;
  label: string;
  shortLabel: string;
  days: number | null;
  quintetoTitle: string;
}> = [
  {
    id: 'season',
    label: 'Temporada completa',
    shortLabel: 'Temporada',
    days: null,
    quintetoTitle: 'Quintetos de la Temporada',
  },
  {
    id: 'last_30d',
    label: 'Último mes (30d)',
    shortLabel: 'Últ. 30 días',
    days: 30,
    quintetoTitle: 'Quintetos del Mes (Últimos 30 días)',
  },
  {
    id: 'last_15d',
    label: 'Últimos 15 días',
    shortLabel: 'Últ. 15 días',
    days: 15,
    quintetoTitle: 'Quintetos de la Quincena (Últimos 15 días)',
  },
  {
    id: 'last_7d',
    label: 'Última semana (7d)',
    shortLabel: 'Últ. 7 días',
    days: 7,
    quintetoTitle: 'Quintetos de la Semana (Últimos 7 días)',
  },
];

export const TOP10_GROUP_META: Array<{
  id: Top10CategoryGroup;
  label: string;
  shortLabel: string;
  requiresAdvancedFetch: boolean;
}> = [
  {
    id: 'traditional',
    label: 'Tradicionales',
    shortLabel: 'Tradicionales',
    requiresAdvancedFetch: false,
  },
  {
    id: 'shooting',
    label: 'Eficiencia y Tiro',
    shortLabel: 'Tiro y Efic.',
    requiresAdvancedFetch: false,
  },
  {
    id: 'advanced',
    label: 'Avanzadas e Impacto',
    shortLabel: 'Avanzadas',
    requiresAdvancedFetch: false,
  },
  {
    id: 'clutch_hustle',
    label: 'Clutch y Hustle',
    shortLabel: 'Clutch/Hustle',
    requiresAdvancedFetch: true,
  },
  {
    id: 'playtypes',
    label: 'Playtypes Synergy',
    shortLabel: 'Playtypes',
    requiresAdvancedFetch: true,
  },
];

export const TOP10_CATEGORIES: Top10CategoryDef[] = [
  // 1. Tradicionales (10)
  {
    id: 'pts',
    label: 'Puntos por partido',
    shortLabel: 'PTS',
    group: 'traditional',
    unit: 'PTS',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: true,
    qualifierHint: 'Mín. PJ del tramo',
    description: 'Máximos anotadores por partido en el tramo seleccionado.',
    secondaryHeader: 'TS% · TCI',
  },
  {
    id: 'reb',
    label: 'Rebotes por partido',
    shortLabel: 'REB',
    group: 'traditional',
    unit: 'REB',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: true,
    qualifierHint: 'Mín. PJ del tramo',
    description: 'Líderes en rebotes totales capturados por encuentro.',
    secondaryHeader: 'OREB · DREB',
  },
  {
    id: 'ast',
    label: 'Asistencias por partido',
    shortLabel: 'AST',
    group: 'traditional',
    unit: 'AST',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: true,
    qualifierHint: 'Mín. PJ del tramo',
    description: 'Principales generadores de juego y pases de canasta.',
    secondaryHeader: 'AST/PER',
  },
  {
    id: 'stl',
    label: 'Robos por partido',
    shortLabel: 'STL',
    group: 'traditional',
    unit: 'ROB',
    decimals: 2,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: true,
    qualifierHint: 'Mín. PJ del tramo',
    description: 'Especialistas en recuperación y presión sobre líneas de pase.',
    secondaryHeader: 'Stocks/p',
  },
  {
    id: 'blk',
    label: 'Tapones por partido',
    shortLabel: 'BLK',
    group: 'traditional',
    unit: 'TAP',
    decimals: 2,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: true,
    qualifierHint: 'Mín. PJ del tramo',
    description: 'Protectores de aro más intimidantes de la liga.',
    secondaryHeader: 'Stocks/p',
  },
  {
    id: 'stocks',
    label: 'Stocks (Robos + Tapones)',
    shortLabel: 'STK',
    group: 'traditional',
    unit: 'STK',
    decimals: 2,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: true,
    qualifierHint: 'Mín. PJ del tramo',
    description: 'Suma combinada de robos y tapones por partido.',
    secondaryHeader: 'ROB · TAP',
  },
  {
    id: 'fg3m',
    label: 'Triples anotados por partido',
    shortLabel: '3PM',
    group: 'traditional',
    unit: '3PM',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: true,
    qualifierHint: 'Mín. PJ del tramo',
    description: 'Mayor volumen de triples convertidos por encuentro.',
    secondaryHeader: '3P% · 3PA',
  },
  {
    id: 'oreb',
    label: 'Rebotes ofensivos por partido',
    shortLabel: 'OREB',
    group: 'traditional',
    unit: 'OREB',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: true,
    qualifierHint: 'Mín. PJ del tramo',
    description: 'Generadores de segundas oportunidades en el cristal rival.',
    secondaryHeader: 'REB tot.',
  },
  {
    id: 'pra',
    label: 'Combinado PTS + REB + AST',
    shortLabel: 'PRA',
    group: 'traditional',
    unit: 'PRA',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: true,
    qualifierHint: 'Mín. PJ del tramo',
    description: 'Volumen estadístico integral sumando puntos, rebotes y asistencias.',
    secondaryHeader: 'P / R / A',
  },
  {
    id: 'min',
    label: 'Minutos por partido',
    shortLabel: 'MIN',
    group: 'traditional',
    unit: 'MIN',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: true,
    qualifierHint: 'Mín. PJ del tramo',
    description: 'Jugadores con mayor carga de minutos en pista.',
    secondaryHeader: 'PTS · GmSc',
  },

  // 2. Eficiencia y Tiro (8)
  {
    id: 'fgPct',
    label: 'Acierto en tiros de campo (FG%)',
    shortLabel: 'FG%',
    group: 'shooting',
    unit: '%',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: true,
    qualifierHint: '≥4.0 TCI/p',
    description: 'Mayor porcentaje de tiros de campo con volumen cualificado.',
    secondaryHeader: 'TCM / TCI',
  },
  {
    id: 'fg3Pct',
    label: 'Acierto en triples (3P%)',
    shortLabel: '3P%',
    group: 'shooting',
    unit: '%',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: true,
    qualifierHint: '≥2.5 3PA/p',
    description: 'Francotiradores más certeros desde más allá del arco.',
    secondaryHeader: '3PM / 3PA',
  },
  {
    id: 'ftPct',
    label: 'Acierto en tiros libres (FT%)',
    shortLabel: 'FT%',
    group: 'shooting',
    unit: '%',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: true,
    qualifierHint: '≥2.0 TLI/p',
    description: 'Máxima fiabilidad desde la línea de personal.',
    secondaryHeader: 'TLM / TLI',
  },
  {
    id: 'tsPct',
    label: 'True Shooting % (TS%)',
    shortLabel: 'TS%',
    group: 'shooting',
    unit: '%',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: false,
    qualifierHint: '≥8.0 TCI/p',
    description: 'Eficiencia real de tiro ponderando canastas de 2, triples y libres.',
    secondaryHeader: 'PTS · eFG%',
  },
  {
    id: 'efgPct',
    label: 'Tiro de campo efectivo (eFG%)',
    shortLabel: 'eFG%',
    group: 'shooting',
    unit: '%',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: false,
    qualifierHint: '≥6.0 TCI/p',
    description: 'Acierto en tiros de campo ajustado al valor extra del triple.',
    secondaryHeader: 'FG% · 3PM',
  },
  {
    id: 'astTo',
    label: 'Ratio Asistencias / Pérdidas',
    shortLabel: 'AST/PER',
    group: 'shooting',
    unit: 'x',
    decimals: 2,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: false,
    qualifierHint: '≥3.0 AST/p',
    description: 'Dirección de juego más limpia y segura con balón.',
    secondaryHeader: 'AST · PER',
  },
  {
    id: 'ptsPer36',
    label: 'Puntos por 36 minutos (PTS/36)',
    shortLabel: 'PTS/36',
    group: 'shooting',
    unit: 'P/36',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: false,
    qualifierHint: '≥15 MIN/p',
    description: 'Ritmo anotador normalizado a 36 minutos en pista.',
    secondaryHeader: 'PTS · MIN',
  },
  {
    id: 'doubleDoubles',
    label: 'Dobles-Dobles en el tramo',
    shortLabel: 'DD2',
    group: 'shooting',
    unit: 'DD2',
    decimals: 0,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: true,
    qualifierHint: 'Mín. PJ del tramo',
    description: 'Partidos con doble dígito en al menos dos categorías principales.',
    secondaryHeader: 'TD3 · PTS',
  },

  // 3. Avanzadas e Impacto (6)
  {
    id: 'gmSc',
    label: 'Game Score medio (GmSc)',
    shortLabel: 'GmSc',
    group: 'advanced',
    unit: 'GmSc',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: false,
    qualifierHint: 'Mín. PJ del tramo',
    description: 'Valoración integral de impacto estadístico por partido.',
    secondaryHeader: 'PTS · TS%',
  },
  {
    id: 'plusMinus',
    label: 'Más / Menos por partido (+/-)',
    shortLabel: '+/-',
    group: 'advanced',
    unit: '+/-',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: true,
    qualifierHint: '≥16 MIN/p',
    description: 'Diferencial medio en el marcador con el jugador en pista.',
    secondaryHeader: 'Balance',
  },
  {
    id: 'usg',
    label: 'Uso ofensivo estimado (USG%)',
    shortLabel: 'USG%',
    group: 'advanced',
    unit: '%',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: true,
    isSimpleFriendly: false,
    qualifierHint: '≥18 MIN/p',
    description: 'Porcentaje de jugadas de equipo finalizadas por el jugador.',
    secondaryHeader: 'PTS · TS%',
  },
  {
    id: 'netRtg',
    label: 'Net Rating oficial (NetRtg)',
    shortLabel: 'NetRtg',
    group: 'advanced',
    unit: 'NetRtg',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: false,
    isSimpleFriendly: false,
    qualifierHint: '≥18 MIN/p · NBA.com',
    description: 'Diferencial por 100 posesiones en cancha (capa oficial de temporada).',
    secondaryHeader: 'Off / Def',
  },
  {
    id: 'offRtg',
    label: 'Rating Ofensivo oficial (OffRtg)',
    shortLabel: 'OffRtg',
    group: 'advanced',
    unit: 'OffRtg',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: false,
    isSimpleFriendly: false,
    qualifierHint: '≥18 MIN/p · NBA.com',
    description: 'Puntos anotados por el equipo por 100 posesiones con el jugador en pista.',
    secondaryHeader: 'NetRtg · PIE',
  },
  {
    id: 'pie',
    label: 'Impacto Total PIE (%)',
    shortLabel: 'PIE%',
    group: 'advanced',
    unit: '%',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: false,
    isSimpleFriendly: false,
    qualifierHint: '≥18 MIN/p · NBA.com',
    description: 'Porcentaje del total de eventos estadísticos del partido generados por el jugador.',
    secondaryHeader: 'NetRtg · GmSc',
  },

  // 4. Clutch y Hustle (6)
  {
    id: 'clPts',
    label: 'Puntos en Clutch (últ. 5 min ±5)',
    shortLabel: 'PTS Clutch',
    group: 'clutch_hustle',
    unit: 'PTS',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: false,
    isSimpleFriendly: false,
    qualifierHint: '≥5 PJ Clutch · NBA.com',
    description: 'Anotación media en finales igualados (últimos 5 min, diferencia ≤5 pts).',
    secondaryHeader: 'FG% · PJ Cl.',
  },
  {
    id: 'clNetRtg',
    label: 'Net Rating en Clutch',
    shortLabel: 'NetRtg Cl.',
    group: 'clutch_hustle',
    unit: 'NetRtg',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: false,
    isSimpleFriendly: false,
    qualifierHint: '≥6 PJ Clutch · NBA.com',
    description: 'Impacto neto por 100 posesiones en momentos decisivos.',
    secondaryHeader: 'PTS · W-L Cl.',
  },
  {
    id: 'clFgPct',
    label: 'Acierto FG% en Clutch',
    shortLabel: 'FG% Clutch',
    group: 'clutch_hustle',
    unit: '%',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: false,
    isSimpleFriendly: false,
    qualifierHint: '≥5 PJ y ≥1.5 TCI Cl.',
    description: 'Mayor acierto en tiros de campo bajo máxima presión de marcador.',
    secondaryHeader: 'PTS · TCI Cl.',
  },
  {
    id: 'deflections',
    label: 'Desvíos de balón (Deflections)',
    shortLabel: 'Deflections',
    group: 'clutch_hustle',
    unit: 'DESV',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: false,
    isSimpleFriendly: false,
    qualifierHint: '≥15 MIN/p · NBA.com',
    description: 'Manos activas y balones tocados en defensa por encuentro.',
    secondaryHeader: 'ROB · Cont.',
  },
  {
    id: 'contestedShots',
    label: 'Tiros punteados (Contested)',
    shortLabel: 'Contested',
    group: 'clutch_hustle',
    unit: 'PUNT',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: false,
    isSimpleFriendly: false,
    qualifierHint: '≥15 MIN/p · NBA.com',
    description: 'Volumen de lanzamientos rivales punteados por partido.',
    secondaryHeader: '2P / 3P Punt.',
  },
  {
    id: 'screenAssists',
    label: 'Asistencias de bloqueo (Screen AST)',
    shortLabel: 'Screen AST',
    group: 'clutch_hustle',
    unit: 'SCR',
    decimals: 1,
    higherIsBetter: true,
    supportsTimeRange: false,
    isSimpleFriendly: false,
    qualifierHint: '≥15 MIN/p · NBA.com',
    description: 'Bloqueos directos que desembocan en canasta del compañero.',
    secondaryHeader: 'Box Outs',
  },

  // 5. Playtypes Synergy (4)
  {
    id: 'ptIsoPpp',
    label: 'Aislamientos 1v1 (ISO PPP)',
    shortLabel: 'ISO PPP',
    group: 'playtypes',
    unit: 'PPP',
    decimals: 2,
    higherIsBetter: true,
    supportsTimeRange: false,
    isSimpleFriendly: false,
    qualifierHint: '≥1.5 pos/p · Synergy',
    description: 'Puntos por posesión en jugadas de aislamiento uno contra uno.',
    secondaryHeader: 'Pos/p · %Frec',
  },
  {
    id: 'ptPrbhPpp',
    label: 'Pick & Roll Manejador (PPP)',
    shortLabel: 'P&R Man. PPP',
    group: 'playtypes',
    unit: 'PPP',
    decimals: 2,
    higherIsBetter: true,
    supportsTimeRange: false,
    isSimpleFriendly: false,
    qualifierHint: '≥3.0 pos/p · Synergy',
    description: 'Eficiencia por posesión dirigiendo bloqueos directos con balón.',
    secondaryHeader: 'Pos/p · %Frec',
  },
  {
    id: 'ptSpotupPpp',
    label: 'Tiros Estáticos (Spot-Up PPP)',
    shortLabel: 'Spot-Up PPP',
    group: 'playtypes',
    unit: 'PPP',
    decimals: 2,
    higherIsBetter: true,
    supportsTimeRange: false,
    isSimpleFriendly: false,
    qualifierHint: '≥2.0 pos/p · Synergy',
    description: 'Puntos por posesión en tiros tras recepción estática o ataque de closeout.',
    secondaryHeader: 'Pos/p · eFG%',
  },
  {
    id: 'ptTransPpp',
    label: 'Transición / Contraataque (PPP)',
    shortLabel: 'Transic. PPP',
    group: 'playtypes',
    unit: 'PPP',
    decimals: 2,
    higherIsBetter: true,
    supportsTimeRange: false,
    isSimpleFriendly: false,
    qualifierHint: '≥2.0 pos/p · Synergy',
    description: 'Rentabilidad ofensiva corriendo la pista en transición rápida.',
    secondaryHeader: 'Pos/p · eFG%',
  },
];

interface PlayerWindowAggregate {
  player: PlayerSummary;
  conference: 'Este' | 'Oeste';
  gp: number;
  wins: number;
  losses: number;
  minAvg: number;
  ptsAvg: number;
  rebAvg: number;
  orebAvg: number;
  drebAvg: number;
  astAvg: number;
  stlAvg: number;
  blkAvg: number;
  stocksAvg: number;
  tovAvg: number;
  fgmAvg: number;
  fgaAvg: number;
  fg3mAvg: number;
  fg3aAvg: number;
  ftmAvg: number;
  ftaAvg: number;
  fgPct: number;
  fg3Pct: number;
  ftPct: number;
  tsPct: number;
  efgPct: number;
  astTo: number;
  ptsPer36: number;
  praAvg: number;
  gmScAvg: number;
  plusMinusAvg: number;
  usgAvg: number;
  doubleDoubles: number;
  tripleDoubles: number;
  starterGames: number;
  benchGames: number;
  hasStarterData: boolean;
}

function normalizeConference(raw?: string): 'Este' | 'Oeste' {
  const s = String(raw || '').toLowerCase();
  if (s.includes('east') || s.includes('este')) return 'Este';
  return 'Oeste';
}

export function shiftIsoDateDays(isoDate: string, deltaDays: number): string {
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return clean;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays));
  return d.toISOString().slice(0, 10);
}

export function resolveLatestDatasetDate(
  teams: TeamSummary[],
  players: PlayerSummary[]
): string | null {
  let latest = '';
  for (const t of teams) {
    for (const g of t.games || []) {
      const d = String(g.date || '').slice(0, 10);
      if (d > latest) latest = d;
    }
  }
  if (!latest) {
    for (const p of players) {
      for (const g of p.games || []) {
        const d = String(g.date || '').slice(0, 10);
        if (d > latest) latest = d;
      }
    }
  }
  return latest || null;
}

export function resolveDateBoundsForRange(
  timeRange: Top10TimeRange,
  latestDate: string | null
): { dateFrom: string | null; dateTo: string | null } {
  if (!latestDate) return { dateFrom: null, dateTo: null };
  if (timeRange === 'season') return { dateFrom: null, dateTo: latestDate };
  const days =
    timeRange === 'last_7d' ? 6 : timeRange === 'last_15d' ? 14 : 29;
  return {
    dateFrom: shiftIsoDateDays(latestDate, -days),
    dateTo: latestDate,
  };
}

export function matchesPositionBucket(
  rawPosition: string,
  bucket: Top10PositionFilter
): boolean {
  if (bucket === 'all') return true;
  const pos = String(rawPosition || '')
    .toUpperCase()
    .trim();
  if (!pos) return false;
  if (bucket === 'G') {
    return pos.includes('G') || pos.includes('PG') || pos.includes('SG');
  }
  if (bucket === 'F') {
    return pos.includes('F') || pos.includes('SF') || pos.includes('PF');
  }
  return pos.includes('C');
}

function getPlayerPositionEligibility(rawPosition: string): {
  primary: 'G' | 'F' | 'C';
  canPlayG: boolean;
  canPlayF: boolean;
  canPlayC: boolean;
} {
  const pos = String(rawPosition || '')
    .toUpperCase()
    .trim();
  const canPlayG = pos.includes('G') || pos.includes('PG') || pos.includes('SG');
  const canPlayF = pos.includes('F') || pos.includes('SF') || pos.includes('PF');
  const canPlayC = pos.includes('C');
  let primary: 'G' | 'F' | 'C' = 'F';
  if (pos.startsWith('C') || (canPlayC && !canPlayF && !canPlayG)) {
    primary = 'C';
  } else if (pos.startsWith('G') || pos.startsWith('PG') || pos.startsWith('SG')) {
    primary = 'G';
  } else if (pos.startsWith('F') || pos.startsWith('SF') || pos.startsWith('PF')) {
    primary = 'F';
  } else if (canPlayG) {
    primary = 'G';
  } else if (canPlayC) {
    primary = 'C';
  }
  return { primary, canPlayG, canPlayF, canPlayC };
}

function buildTeamConferenceMap(teams: TeamSummary[]): Map<string, 'Este' | 'Oeste'> {
  const map = new Map<string, 'Este' | 'Oeste'>();
  for (const t of teams) {
    if (t.abbreviation) {
      map.set(t.abbreviation.toUpperCase(), normalizeConference(t.conference));
    }
  }
  return map;
}

function aggregatePlayerInWindow(
  player: PlayerSummary,
  dateFrom: string | null,
  dateTo: string | null,
  conference: 'Este' | 'Oeste'
): PlayerWindowAggregate | null {
  const games: PlayerGameLog[] = (player.games || []).filter((g) => {
    const d = String(g.date || '').slice(0, 10);
    if (!d) return false;
    if (dateFrom && d < dateFrom) return false;
    if (dateTo && d > dateTo) return false;
    return Number(g.minutes || 0) > 0;
  });

  if (games.length === 0) return null;

  const gp = games.length;
  let wins = 0;
  let minSum = 0;
  let ptsSum = 0;
  let rebSum = 0;
  let orebSum = 0;
  let drebSum = 0;
  let astSum = 0;
  let stlSum = 0;
  let blkSum = 0;
  let tovSum = 0;
  let fgmSum = 0;
  let fgaSum = 0;
  let fg3mSum = 0;
  let fg3aSum = 0;
  let ftmSum = 0;
  let ftaSum = 0;
  let gmScSum = 0;
  let pmSum = 0;
  let usgSum = 0;
  let dd2 = 0;
  let td3 = 0;
  let starterGames = 0;
  let benchGames = 0;
  let hasStarterData = false;

  for (const g of games) {
    if (g.result === 'W') wins += 1;
    const pts = Number(g.points || 0);
    const reb = Number(g.rebounds || 0);
    const oreb = Number(g.oreb || 0);
    const dreb = Number(g.dreb || Math.max(0, reb - oreb));
    const ast = Number(g.assists || 0);
    const stl = Number(g.steals || 0);
    const blk = Number(g.blocks || 0);

    minSum += Number(g.minutes || 0);
    ptsSum += pts;
    rebSum += reb;
    orebSum += oreb;
    drebSum += dreb;
    astSum += ast;
    stlSum += stl;
    blkSum += blk;
    tovSum += Number(g.turnovers || 0);
    fgmSum += Number(g.fgm || 0);
    fgaSum += Number(g.fga || 0);
    fg3mSum += Number(g.fg3m || 0);
    fg3aSum += Number(g.fg3a || 0);
    ftmSum += Number(g.ftm || 0);
    ftaSum += Number(g.fta || 0);
    gmScSum += Number(g.gameScore || 0);
    pmSum += Number(g.plusMinus || 0);
    usgSum += Number(g.usgEst || 0);

    const doubleDigitCats = [pts, reb, ast, stl, blk].filter((v) => v >= 10).length;
    if (doubleDigitCats >= 2) dd2 += 1;
    if ([pts, reb, ast].filter((v) => v >= 10).length === 3) td3 += 1;

    if (typeof g.isStarter === 'boolean') {
      hasStarterData = true;
      if (g.isStarter) starterGames += 1;
      else benchGames += 1;
    }
  }

  const fgPct = fgaSum > 0 ? (fgmSum / fgaSum) * 100 : 0;
  const fg3Pct = fg3aSum > 0 ? (fg3mSum / fg3aSum) * 100 : 0;
  const ftPct = ftaSum > 0 ? (ftmSum / ftaSum) * 100 : 0;
  const tsa = 2 * (fgaSum + 0.44 * ftaSum);
  const tsPct = tsa > 0 ? (ptsSum / tsa) * 100 : 0;
  const efgPct = fgaSum > 0 ? ((fgmSum + 0.5 * fg3mSum) / fgaSum) * 100 : 0;
  const astTo = tovSum > 0 ? astSum / tovSum : astSum;
  const minAvg = minSum / gp;
  const ptsAvg = ptsSum / gp;
  const ptsPer36 = minSum > 0 ? (ptsSum / minSum) * 36 : 0;

  return {
    player,
    conference,
    gp,
    wins,
    losses: gp - wins,
    minAvg,
    ptsAvg,
    rebAvg: rebSum / gp,
    orebAvg: orebSum / gp,
    drebAvg: drebSum / gp,
    astAvg: astSum / gp,
    stlAvg: stlSum / gp,
    blkAvg: blkSum / gp,
    stocksAvg: (stlSum + blkSum) / gp,
    tovAvg: tovSum / gp,
    fgmAvg: fgmSum / gp,
    fgaAvg: fgaSum / gp,
    fg3mAvg: fg3mSum / gp,
    fg3aAvg: fg3aSum / gp,
    ftmAvg: ftmSum / gp,
    ftaAvg: ftaSum / gp,
    fgPct,
    fg3Pct,
    ftPct,
    tsPct,
    efgPct,
    astTo,
    ptsPer36,
    praAvg: (ptsSum + rebSum + astSum) / gp,
    gmScAvg: gmScSum / gp,
    plusMinusAvg: pmSum / gp,
    usgAvg: usgSum / gp,
    doubleDoubles: dd2,
    tripleDoubles: td3,
    starterGames,
    benchGames,
    hasStarterData,
  };
}

export function resolveAdaptiveMinGames(
  timeRange: Top10TimeRange,
  maxPlayerGamesInWindow: number,
  override: number | null
): number {
  if (override !== null && Number.isFinite(override) && override >= 1) {
    return Math.min(Math.max(1, Math.round(override)), Math.max(1, maxPlayerGamesInWindow));
  }
  if (maxPlayerGamesInWindow <= 1) return 1;
  if (timeRange === 'last_7d') return Math.min(2, maxPlayerGamesInWindow);
  if (timeRange === 'last_15d') {
    return Math.max(2, Math.min(4, Math.floor(maxPlayerGamesInWindow * 0.55)));
  }
  if (timeRange === 'last_30d') {
    return Math.max(4, Math.min(8, Math.floor(maxPlayerGamesInWindow * 0.55)));
  }
  return Math.max(3, Math.min(18, Math.round(maxPlayerGamesInWindow * 0.55)));
}

function formatMetricValue(cat: Top10CategoryDef, val: number): string {
  const num = Number.isFinite(val) ? val : 0;
  const signed =
    cat.id === 'plusMinus' || cat.id === 'netRtg' || cat.id === 'clNetRtg';
  const prefix = signed && num > 0 ? '+' : '';
  const body = cat.decimals === 0 ? String(Math.round(num)) : num.toFixed(cat.decimals);
  if (cat.unit === '%' || cat.unit === 'x') return `${prefix}${body}${cat.unit}`;
  return `${prefix}${body}`;
}

function findPlaytypeRow(
  summary: NbaPlaytypeEntitySummary | undefined,
  matcher: (pt: string) => boolean
) {
  if (!summary?.offensive?.length) return null;
  return (
    summary.offensive.find((row) => matcher(String(row.playType || '').toLowerCase())) ||
    null
  );
}

function extractCategoryMetric(
  cat: Top10CategoryDef,
  agg: PlayerWindowAggregate,
  advanced: Top10AdvancedBundle
): { value: number; secondary: string; qualified: boolean; gpUsed?: number; minUsed?: number } {
  const adv = agg.player.advanced;
  switch (cat.id) {
    case 'pts':
      return {
        value: agg.ptsAvg,
        secondary: `${agg.tsPct.toFixed(1)}% TS · ${agg.fgaAvg.toFixed(1)} TCI`,
        qualified: true,
      };
    case 'reb':
      return {
        value: agg.rebAvg,
        secondary: `${agg.orebAvg.toFixed(1)} OR · ${agg.drebAvg.toFixed(1)} DR`,
        qualified: true,
      };
    case 'ast':
      return {
        value: agg.astAvg,
        secondary: `${agg.astTo.toFixed(2)}x (${agg.tovAvg.toFixed(1)} PER)`,
        qualified: true,
      };
    case 'stl':
      return {
        value: agg.stlAvg,
        secondary: `${agg.stocksAvg.toFixed(2)} STK/p`,
        qualified: true,
      };
    case 'blk':
      return {
        value: agg.blkAvg,
        secondary: `${agg.stocksAvg.toFixed(2)} STK/p`,
        qualified: true,
      };
    case 'stocks':
      return {
        value: agg.stocksAvg,
        secondary: `${agg.stlAvg.toFixed(1)} ROB · ${agg.blkAvg.toFixed(1)} TAP`,
        qualified: true,
      };
    case 'fg3m':
      return {
        value: agg.fg3mAvg,
        secondary: `${agg.fg3Pct.toFixed(1)}% (${agg.fg3aAvg.toFixed(1)} 3PA)`,
        qualified: true,
      };
    case 'oreb':
      return {
        value: agg.orebAvg,
        secondary: `${agg.rebAvg.toFixed(1)} REB tot.`,
        qualified: true,
      };
    case 'pra':
      return {
        value: agg.praAvg,
        secondary: `${agg.ptsAvg.toFixed(1)}/${agg.rebAvg.toFixed(1)}/${agg.astAvg.toFixed(1)}`,
        qualified: true,
      };
    case 'min':
      return {
        value: agg.minAvg,
        secondary: `${agg.ptsAvg.toFixed(1)} PTS · ${agg.gmScAvg.toFixed(1)} GmSc`,
        qualified: true,
      };
    case 'fgPct':
      return {
        value: agg.fgPct,
        secondary: `${agg.fgmAvg.toFixed(1)}/${agg.fgaAvg.toFixed(1)} TC`,
        qualified: agg.fgaAvg >= 4.0,
      };
    case 'fg3Pct':
      return {
        value: agg.fg3Pct,
        secondary: `${agg.fg3mAvg.toFixed(1)}/${agg.fg3aAvg.toFixed(1)} 3P`,
        qualified: agg.fg3aAvg >= 2.5,
      };
    case 'ftPct':
      return {
        value: agg.ftPct,
        secondary: `${agg.ftmAvg.toFixed(1)}/${agg.ftaAvg.toFixed(1)} TL`,
        qualified: agg.ftaAvg >= 2.0,
      };
    case 'tsPct':
      return {
        value: agg.tsPct,
        secondary: `${agg.ptsAvg.toFixed(1)} PTS · ${agg.efgPct.toFixed(1)}% eFG`,
        qualified: agg.fgaAvg >= 8.0,
      };
    case 'efgPct':
      return {
        value: agg.efgPct,
        secondary: `${agg.fgPct.toFixed(1)}% TC · ${agg.fg3mAvg.toFixed(1)} 3PM`,
        qualified: agg.fgaAvg >= 6.0,
      };
    case 'astTo':
      return {
        value: agg.astTo,
        secondary: `${agg.astAvg.toFixed(1)} AST · ${agg.tovAvg.toFixed(1)} PER`,
        qualified: agg.astAvg >= 3.0,
      };
    case 'ptsPer36':
      return {
        value: agg.ptsPer36,
        secondary: `${agg.ptsAvg.toFixed(1)} PTS · ${agg.minAvg.toFixed(1)}m`,
        qualified: agg.minAvg >= 15.0,
      };
    case 'doubleDoubles':
      return {
        value: agg.doubleDoubles,
        secondary:
          agg.tripleDoubles > 0
            ? `${agg.tripleDoubles} TD3 · ${agg.ptsAvg.toFixed(1)} PTS`
            : `${agg.ptsAvg.toFixed(1)}P · ${agg.rebAvg.toFixed(1)}R`,
        qualified: agg.doubleDoubles >= 1,
      };
    case 'gmSc':
      return {
        value: agg.gmScAvg,
        secondary: `${agg.ptsAvg.toFixed(1)} PTS · ${agg.tsPct.toFixed(1)}% TS`,
        qualified: true,
      };
    case 'plusMinus':
      return {
        value: agg.plusMinusAvg,
        secondary: `${agg.wins}-${agg.losses} en tramo`,
        qualified: agg.minAvg >= 16.0,
      };
    case 'usg':
      return {
        value: agg.usgAvg,
        secondary: `${agg.ptsAvg.toFixed(1)} PTS · ${agg.tsPct.toFixed(1)}% TS`,
        qualified: agg.minAvg >= 18.0,
      };
    case 'netRtg': {
      const ok = Boolean(adv && Number.isFinite(adv.netRtg) && agg.minAvg >= 18.0);
      return {
        value: adv?.netRtg ?? 0,
        secondary: adv
          ? `${adv.offRtg.toFixed(1)} Off / ${adv.defRtg.toFixed(1)} Def`
          : '—',
        qualified: ok,
      };
    }
    case 'offRtg': {
      const ok = Boolean(adv && Number.isFinite(adv.offRtg) && adv.offRtg > 0 && agg.minAvg >= 18.0);
      return {
        value: adv?.offRtg ?? 0,
        secondary: adv
          ? `Net ${adv.netRtg >= 0 ? '+' : ''}${adv.netRtg.toFixed(1)} · ${adv.pie.toFixed(1)}% PIE`
          : '—',
        qualified: ok,
      };
    }
    case 'pie': {
      const ok = Boolean(adv && Number.isFinite(adv.pie) && adv.pie > 0 && agg.minAvg >= 18.0);
      return {
        value: adv?.pie ?? 0,
        secondary: adv
          ? `Net ${adv.netRtg >= 0 ? '+' : ''}${adv.netRtg.toFixed(1)} · ${agg.gmScAvg.toFixed(1)} GmSc`
          : '—',
        qualified: ok,
      };
    }
    case 'clPts': {
      const cl = advanced.clutchByPlayerId.get(agg.player.id);
      const ok = Boolean(cl && cl.gp >= 5 && cl.pts > 0);
      return {
        value: cl?.pts ?? 0,
        secondary: cl ? `${cl.fgPct.toFixed(1)}% TC · ${cl.gp} PJ Cl.` : '—',
        qualified: ok,
        gpUsed: cl?.gp,
        minUsed: cl?.min,
      };
    }
    case 'clNetRtg': {
      const cl = advanced.clutchByPlayerId.get(agg.player.id);
      const ok = Boolean(cl && cl.gp >= 6 && cl.min >= 1.5);
      return {
        value: cl?.netRtg ?? 0,
        secondary: cl ? `${cl.pts.toFixed(1)} PTS · ${cl.w}-${cl.l} Cl.` : '—',
        qualified: ok,
        gpUsed: cl?.gp,
        minUsed: cl?.min,
      };
    }
    case 'clFgPct': {
      const cl = advanced.clutchByPlayerId.get(agg.player.id);
      const ok = Boolean(cl && cl.gp >= 5 && cl.fga >= 1.5);
      return {
        value: cl?.fgPct ?? 0,
        secondary: cl ? `${cl.pts.toFixed(1)} PTS · ${cl.fga.toFixed(1)} TCI` : '—',
        qualified: ok,
        gpUsed: cl?.gp,
        minUsed: cl?.min,
      };
    }
    case 'deflections': {
      const hs = advanced.hustleByPlayerId.get(agg.player.id);
      const val = hs?.deflections ?? adv?.deflections ?? 0;
      const ok = val > 0 && agg.minAvg >= 15.0;
      return {
        value: val,
        secondary: `${agg.stlAvg.toFixed(1)} ROB · ${(hs?.contestedShots ?? adv?.contestedShots ?? 0).toFixed(1)} Punt.`,
        qualified: ok,
      };
    }
    case 'contestedShots': {
      const hs = advanced.hustleByPlayerId.get(agg.player.id);
      const val = hs?.contestedShots ?? adv?.contestedShots ?? 0;
      const ok = val > 0 && agg.minAvg >= 15.0;
      const c2 = hs?.contestedShots2pt ?? adv?.contestedShots2pt ?? 0;
      const c3 = hs?.contestedShots3pt ?? adv?.contestedShots3pt ?? 0;
      return {
        value: val,
        secondary: `${c2.toFixed(1)} (2P) / ${c3.toFixed(1)} (3P)`,
        qualified: ok,
      };
    }
    case 'screenAssists': {
      const hs = advanced.hustleByPlayerId.get(agg.player.id);
      const val = hs?.screenAssists ?? adv?.screenAssists ?? 0;
      const ok = val > 0 && agg.minAvg >= 15.0;
      const box = hs?.boxOuts ?? adv?.boxOuts ?? 0;
      return {
        value: val,
        secondary: `${box.toFixed(1)} Box Outs/p`,
        qualified: ok,
      };
    }
    case 'ptIsoPpp': {
      const pt = findPlaytypeRow(advanced.playtypesByPlayerId.get(agg.player.id), (k) =>
        k.includes('isolation') || k === 'iso'
      );
      const ok = Boolean(pt && pt.poss >= 1.5 && pt.ppp > 0);
      return {
        value: pt?.ppp ?? 0,
        secondary: pt ? `${pt.poss.toFixed(1)} pos/p · ${pt.possPct.toFixed(0)}% frec.` : '—',
        qualified: ok,
      };
    }
    case 'ptPrbhPpp': {
      const pt = findPlaytypeRow(advanced.playtypesByPlayerId.get(agg.player.id), (k) =>
        k.includes('ballhandler') || k.includes('prball')
      );
      const ok = Boolean(pt && pt.poss >= 3.0 && pt.ppp > 0);
      return {
        value: pt?.ppp ?? 0,
        secondary: pt ? `${pt.poss.toFixed(1)} pos/p · ${pt.possPct.toFixed(0)}% frec.` : '—',
        qualified: ok,
      };
    }
    case 'ptSpotupPpp': {
      const pt = findPlaytypeRow(advanced.playtypesByPlayerId.get(agg.player.id), (k) =>
        k.includes('spotup')
      );
      const ok = Boolean(pt && pt.poss >= 2.0 && pt.ppp > 0);
      return {
        value: pt?.ppp ?? 0,
        secondary: pt ? `${pt.poss.toFixed(1)} pos/p · ${pt.efgPct.toFixed(1)}% eFG` : '—',
        qualified: ok,
      };
    }
    case 'ptTransPpp': {
      const pt = findPlaytypeRow(advanced.playtypesByPlayerId.get(agg.player.id), (k) =>
        k.includes('transition')
      );
      const ok = Boolean(pt && pt.poss >= 2.0 && pt.ppp > 0);
      return {
        value: pt?.ppp ?? 0,
        secondary: pt ? `${pt.poss.toFixed(1)} pos/p · ${pt.efgPct.toFixed(1)}% eFG` : '—',
        qualified: ok,
      };
    }
    default:
      return { value: 0, secondary: '—', qualified: false };
  }
}

export function buildTop10CategoryLeaderboard(
  category: Top10CategoryDef,
  players: PlayerSummary[],
  teams: TeamSummary[],
  filters: Top10FilterParams,
  advanced: Top10AdvancedBundle,
  limit = 10
): Top10CategoryResult {
  const effectiveRange: Top10TimeRange = category.supportsTimeRange
    ? filters.timeRange
    : 'season';
  const latestDate = resolveLatestDatasetDate(teams, players);
  const { dateFrom, dateTo } = resolveDateBoundsForRange(effectiveRange, latestDate);
  const teamConfMap = buildTeamConferenceMap(teams);

  const rawAggs: PlayerWindowAggregate[] = [];
  let maxGamesInWindow = 1;
  for (const p of players) {
    const conf = teamConfMap.get(String(p.teamAbbr || '').toUpperCase()) ?? 'Oeste';
    const agg = aggregatePlayerInWindow(p, dateFrom, dateTo, conf);
    if (!agg) continue;
    if (agg.gp > maxGamesInWindow) maxGamesInWindow = agg.gp;
    rawAggs.push(agg);
  }

  const minGamesApplied = resolveAdaptiveMinGames(
    effectiveRange,
    maxGamesInWindow,
    filters.minGamesOverride
  );
  const normQuery = normalizeSearchText(filters.searchQuery || '');

  const candidates: Array<{
    agg: PlayerWindowAggregate;
    value: number;
    secondary: string;
    gpUsed: number;
    minUsed: number;
  }> = [];

  for (const agg of rawAggs) {
    if (agg.gp < minGamesApplied) continue;
    if (filters.conference === 'east' && agg.conference !== 'Este') continue;
    if (filters.conference === 'west' && agg.conference !== 'Oeste') continue;
    if (!matchesPositionBucket(agg.player.position, filters.position)) continue;
    if (filters.onlyWatchlist && !filters.watchlistIds.has(`player:${agg.player.id}`)) {
      continue;
    }
    if (normQuery) {
      const hay = normalizeSearchText(
        `${agg.player.name} ${agg.player.teamAbbr} ${agg.player.teamName}`
      );
      if (!hay.includes(normQuery)) continue;
    }

    const extracted = extractCategoryMetric(category, agg, advanced);
    if (!extracted.qualified || !Number.isFinite(extracted.value)) continue;

    candidates.push({
      agg,
      value: extracted.value,
      secondary: extracted.secondary,
      gpUsed: extracted.gpUsed ?? agg.gp,
      minUsed: extracted.minUsed ?? agg.minAvg,
    });
  }

  candidates.sort((a, b) => {
    const diff = category.higherIsBetter ? b.value - a.value : a.value - b.value;
    if (Math.abs(diff) > 1e-6) return diff;
    if (b.agg.gmScAvg !== a.agg.gmScAvg) return b.agg.gmScAvg - a.agg.gmScAvg;
    return b.agg.gp - a.agg.gp;
  });

  const topSlice = candidates.slice(0, limit);
  const topVal = topSlice[0]?.value ?? 0;
  const minVal = topSlice[topSlice.length - 1]?.value ?? 0;
  const span = Math.max(0.0001, Math.abs(topVal - minVal));

  const leaders: Top10RankedPlayer[] = topSlice.map((entry, idx) => {
    const gapToFirst = round1(entry.value - topVal);
    let pctOfFirst = 100;
    if (topSlice.length > 1) {
      if (topVal > 0 && minVal >= 0 && category.higherIsBetter) {
        pctOfFirst = Math.max(18, Math.min(100, (entry.value / topVal) * 100));
      } else {
        const rel = (entry.value - minVal) / span;
        pctOfFirst = Math.max(20, Math.min(100, 20 + rel * 80));
      }
    }
    return {
      rank: idx + 1,
      playerId: entry.agg.player.id,
      playerName: entry.agg.player.name,
      teamAbbr: entry.agg.player.teamAbbr,
      teamId: entry.agg.player.teamId,
      conference: entry.agg.conference,
      position: entry.agg.player.position || '—',
      gp: entry.gpUsed,
      minAvg: entry.minUsed,
      value: entry.value,
      valueDisplay: formatMetricValue(category, entry.value),
      secondaryDisplay: entry.secondary,
      ptsAvg: entry.agg.ptsAvg,
      rebAvg: entry.agg.rebAvg,
      astAvg: entry.agg.astAvg,
      tsPct: entry.agg.tsPct,
      gmScAvg: entry.agg.gmScAvg,
      recordDisplay: `${entry.agg.wins}-${entry.agg.losses}`,
      gapToFirst,
      pctOfFirst,
    };
  });

  const first = leaders[0];
  const second = leaders[1];
  const rangeLabel =
    TOP10_TIME_RANGE_META.find((r) => r.id === effectiveRange)?.shortLabel || 'Temporada';

  const verdictLine = first
    ? second
      ? `${first.playerName} (${first.teamAbbr}) lidera ${category.shortLabel} en ${rangeLabel} con ${first.valueDisplay} (${first.secondaryDisplay}), por delante de ${second.playerName} (${second.valueDisplay}).`
      : `${first.playerName} (${first.teamAbbr}) encabeza ${category.shortLabel} en ${rangeLabel} con ${first.valueDisplay}.`
    : `Sin jugadores cualificados en ${category.label} con los filtros actuales.`;

  return {
    category,
    leaders,
    eligibleCount: candidates.length,
    minGamesApplied,
    dateFrom,
    dateTo,
    verdictLine,
  };
}

function computeTramoImpactScore(agg: PlayerWindowAggregate): number {
  const winPct = agg.gp > 0 ? agg.wins / agg.gp : 0.5;
  const tsBonus = agg.fgaAvg >= 7 ? (agg.tsPct - 57.5) * 0.16 : 0;
  const pmBonus = Math.max(-6, Math.min(8, agg.plusMinusAvg * 0.24));
  const teamWinBonus = (winPct - 0.5) * 3.8;
  const defenseBonus = agg.stlAvg * 0.55 + agg.blkAvg * 0.45;
  const minWeight = agg.minAvg < 22 ? (agg.minAvg - 22) * 0.2 : 0;
  return round1(agg.gmScAvg + tsBonus + pmBonus + teamWinBonus + defenseBonus + minWeight);
}

function pickHighlightTag(agg: PlayerWindowAggregate, isMvp: boolean): string {
  if (isMvp) return 'MVP del tramo';
  if (agg.ptsAvg >= 28 && agg.tsPct >= 62) return 'Anotación élite';
  if (agg.astAvg >= 8.5) return 'Motor creativo';
  if (agg.stocksAvg >= 2.6 || agg.blkAvg >= 2.0) return 'Ancla defensiva';
  if (agg.rebAvg >= 11.5) return 'Dominio en tableros';
  if (agg.tsPct >= 66) return 'Eficiencia quirúrgica';
  if (agg.plusMinusAvg >= 9) return 'Impacto total +/-';
  return 'Rendimiento All-NBA';
}

function selectBalancedFive(
  ranked: Array<{ agg: PlayerWindowAggregate; score: number }>,
  usedIds: Set<string>,
  mvpId: string | null
): IdealLineupMember[] {
  const pool = ranked.filter((x) => !usedIds.has(x.agg.player.id));
  const picked: Array<{
    entry: { agg: PlayerWindowAggregate; score: number };
    slotRole: IdealLineupSlotRole;
    positionGroup: 'G' | 'F' | 'C';
  }> = [];

  const takeBest = (
    predicate: (elig: ReturnType<typeof getPlayerPositionEligibility>) => boolean,
    slotRole: IdealLineupSlotRole,
    positionGroup: 'G' | 'F' | 'C'
  ) => {
    const found = pool.find((item) => {
      if (usedIds.has(item.agg.player.id)) return false;
      return predicate(getPlayerPositionEligibility(item.agg.player.position));
    });
    if (found) {
      usedIds.add(found.agg.player.id);
      picked.push({ entry: found, slotRole, positionGroup });
      return true;
    }
    return false;
  };

  // Classic 2 Guards (Base + Escolta), 2 Forwards (Alero + Ala-Pívot), 1 Center (Pívot)
  const slots: Array<{
    role: IdealLineupSlotRole;
    group: 'G' | 'F' | 'C';
    strict: (e: ReturnType<typeof getPlayerPositionEligibility>) => boolean;
    flex: (e: ReturnType<typeof getPlayerPositionEligibility>) => boolean;
  }> = [
    {
      role: 'Base',
      group: 'G',
      strict: (e) => e.primary === 'G',
      flex: (e) => e.canPlayG,
    },
    {
      role: 'Escolta',
      group: 'G',
      strict: (e) => e.primary === 'G',
      flex: (e) => e.canPlayG,
    },
    {
      role: 'Alero',
      group: 'F',
      strict: (e) => e.primary === 'F',
      flex: (e) => e.canPlayF,
    },
    {
      role: 'Ala-Pívot',
      group: 'F',
      strict: (e) => e.primary === 'F',
      flex: (e) => e.canPlayF || e.canPlayC,
    },
    {
      role: 'Pívot',
      group: 'C',
      strict: (e) => e.primary === 'C',
      flex: (e) => e.canPlayC || e.canPlayF,
    },
  ];

  // Fill strict primary positions first so each position gets its top pure star,
  // then flex, then best remaining player if a narrow filter has <5 pure fits
  for (const s of slots) {
    if (!takeBest(s.strict, s.role, s.group)) {
      if (!takeBest(s.flex, s.role, s.group)) {
        takeBest(() => true, s.role, s.group);
      }
    }
  }

  return picked.map(({ entry, slotRole, positionGroup }, idx) => {
    const a = entry.agg;
    const isMvp = mvpId !== null && a.player.id === mvpId;
    return {
      slotIndex: idx + 1,
      slotRole,
      positionGroup,
      playerId: a.player.id,
      playerName: a.player.name,
      teamAbbr: a.player.teamAbbr,
      teamId: a.player.teamId,
      conference: a.conference,
      position: a.player.position || positionGroup,
      gp: a.gp,
      wins: a.wins,
      losses: a.losses,
      winPct: a.gp > 0 ? (a.wins / a.gp) * 100 : 0,
      minAvg: a.minAvg,
      ptsAvg: a.ptsAvg,
      rebAvg: a.rebAvg,
      astAvg: a.astAvg,
      stlAvg: a.stlAvg,
      blkAvg: a.blkAvg,
      fg3mAvg: a.fg3mAvg,
      tsPct: a.tsPct,
      gmScAvg: a.gmScAvg,
      plusMinusAvg: a.plusMinusAvg,
      impactScore: entry.score,
      highlightTag: pickHighlightTag(a, isMvp),
    };
  });
}

export function buildIdealLineupsForTimeRange(
  players: PlayerSummary[],
  teams: TeamSummary[],
  timeRange: Top10TimeRange,
  conference: Top10ConferenceFilter = 'all',
  minGamesOverride: number | null = null
): IdealLineupsResult {
  const latestDate = resolveLatestDatasetDate(teams, players);
  const { dateFrom, dateTo } = resolveDateBoundsForRange(timeRange, latestDate);
  const teamConfMap = buildTeamConferenceMap(teams);

  const rawAggs: PlayerWindowAggregate[] = [];
  let maxGamesInWindow = 1;
  for (const p of players) {
    const conf = teamConfMap.get(String(p.teamAbbr || '').toUpperCase()) ?? 'Oeste';
    const agg = aggregatePlayerInWindow(p, dateFrom, dateTo, conf);
    if (!agg) continue;
    if (agg.gp > maxGamesInWindow) maxGamesInWindow = agg.gp;
    rawAggs.push(agg);
  }

  const minGamesApplied = resolveAdaptiveMinGames(
    timeRange,
    maxGamesInWindow,
    minGamesOverride
  );

  const eligible = rawAggs
    .filter((agg) => {
      if (agg.gp < minGamesApplied) return false;
      if (agg.minAvg < 18) return false;
      if (conference === 'east' && agg.conference !== 'Este') return false;
      if (conference === 'west' && agg.conference !== 'Oeste') return false;
      return true;
    })
    .map((agg) => ({
      agg,
      score: computeTramoImpactScore(agg),
    }))
    .sort((a, b) => b.score - a.score);

  const usedIds = new Set<string>();
  const mvpId = eligible[0]?.agg.player.id ?? null;

  const firstTeam = selectBalancedFive(eligible, usedIds, mvpId);
  const secondTeam = selectBalancedFive(eligible, usedIds, null);

  const mvp =
    firstTeam.find((m) => m.playerId === mvpId) || firstTeam[0] || null;

  // Best Defender of the window (stocks + rebounds + plusMinus)
  const bestDefCand = [...eligible].sort((a, b) => {
    const defA =
      a.agg.stlAvg * 2.6 +
      a.agg.blkAvg * 2.3 +
      a.agg.drebAvg * 0.22 +
      Math.max(-4, Math.min(8, a.agg.plusMinusAvg * 0.25));
    const defB =
      b.agg.stlAvg * 2.6 +
      b.agg.blkAvg * 2.3 +
      b.agg.drebAvg * 0.22 +
      Math.max(-4, Math.min(8, b.agg.plusMinusAvg * 0.25));
    return defB - defA;
  })[0];

  const topDefender: IdealLineupMember | null = bestDefCand
    ? {
        slotIndex: 1,
        slotRole: 'Alero',
        positionGroup: getPlayerPositionEligibility(bestDefCand.agg.player.position).primary,
        playerId: bestDefCand.agg.player.id,
        playerName: bestDefCand.agg.player.name,
        teamAbbr: bestDefCand.agg.player.teamAbbr,
        teamId: bestDefCand.agg.player.teamId,
        conference: bestDefCand.agg.conference,
        position: bestDefCand.agg.player.position || '—',
        gp: bestDefCand.agg.gp,
        wins: bestDefCand.agg.wins,
        losses: bestDefCand.agg.losses,
        winPct:
          bestDefCand.agg.gp > 0
            ? (bestDefCand.agg.wins / bestDefCand.agg.gp) * 100
            : 0,
        minAvg: bestDefCand.agg.minAvg,
        ptsAvg: bestDefCand.agg.ptsAvg,
        rebAvg: bestDefCand.agg.rebAvg,
        astAvg: bestDefCand.agg.astAvg,
        stlAvg: bestDefCand.agg.stlAvg,
        blkAvg: bestDefCand.agg.blkAvg,
        fg3mAvg: bestDefCand.agg.fg3mAvg,
        tsPct: bestDefCand.agg.tsPct,
        gmScAvg: bestDefCand.agg.gmScAvg,
        plusMinusAvg: bestDefCand.agg.plusMinusAvg,
        impactScore: bestDefCand.score,
        highlightTag: `${bestDefCand.agg.stocksAvg.toFixed(1)} STK/p`,
      }
    : null;

  // Best Sixth Man of the window (strictly more bench games than starter games)
  const sixthManCand = eligible.find(
    (x) => x.agg.hasStarterData && x.agg.benchGames > x.agg.starterGames
  );
  const topSixthMan: IdealLineupMember | null = sixthManCand
    ? {
        slotIndex: 1,
        slotRole: 'Escolta',
        positionGroup: getPlayerPositionEligibility(sixthManCand.agg.player.position).primary,
        playerId: sixthManCand.agg.player.id,
        playerName: sixthManCand.agg.player.name,
        teamAbbr: sixthManCand.agg.player.teamAbbr,
        teamId: sixthManCand.agg.player.teamId,
        conference: sixthManCand.agg.conference,
        position: sixthManCand.agg.player.position || '—',
        gp: sixthManCand.agg.gp,
        wins: sixthManCand.agg.wins,
        losses: sixthManCand.agg.losses,
        winPct:
          sixthManCand.agg.gp > 0
            ? (sixthManCand.agg.wins / sixthManCand.agg.gp) * 100
            : 0,
        minAvg: sixthManCand.agg.minAvg,
        ptsAvg: sixthManCand.agg.ptsAvg,
        rebAvg: sixthManCand.agg.rebAvg,
        astAvg: sixthManCand.agg.astAvg,
        stlAvg: sixthManCand.agg.stlAvg,
        blkAvg: sixthManCand.agg.blkAvg,
        fg3mAvg: sixthManCand.agg.fg3mAvg,
        tsPct: sixthManCand.agg.tsPct,
        gmScAvg: sixthManCand.agg.gmScAvg,
        plusMinusAvg: sixthManCand.agg.plusMinusAvg,
        impactScore: sixthManCand.score,
        highlightTag: `${sixthManCand.agg.benchGames}/${sixthManCand.agg.gp} suplente`,
      }
    : null;

  const rangeMeta = TOP10_TIME_RANGE_META.find((r) => r.id === timeRange);
  const rangeLabel = rangeMeta?.label || 'Temporada completa';
  const confSuffix =
    conference === 'east'
      ? ' (Conferencia Este)'
      : conference === 'west'
      ? ' (Conferencia Oeste)'
      : '';

  const verdictLine = mvp
    ? `${mvp.playerName} (${mvp.teamAbbr}) lidera el 1er Quinteto Ideal en ${rangeLabel}${confSuffix} con ${mvp.ptsAvg.toFixed(1)} PTS, ${mvp.rebAvg.toFixed(1)} REB, ${mvp.astAvg.toFixed(1)} AST y ${mvp.gmScAvg.toFixed(1)} GmSc (${mvp.wins}-${mvp.losses}).`
    : `Sin suficientes partidos disputados para generar el Quinteto Ideal en ${rangeLabel}.`;

  return {
    timeRange,
    rangeLabel,
    dateFrom,
    dateTo,
    minGamesApplied,
    eligiblePlayersCount: eligible.length,
    firstTeam,
    secondTeam,
    mvp,
    topDefender,
    topSixthMan,
    verdictLine,
  };
}
