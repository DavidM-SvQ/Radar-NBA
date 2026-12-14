import type { NbaNewsCategory } from '../types/nba';

export type NewsWindowOption = '24h' | '72h' | '7d' | '30d';
export type NewsImpactOption = 'all' | 'breaking' | 'featured';

export type NewsRecordTypeId =
  | 'heroic'
  | 'career_high'
  | 'triple_double'
  | 'scoring_explosion'
  | 'cumulative'
  | 'twenty_twenty'
  | 'season_high'
  | 'double_double'
  | 'defense'
  | 'streak'
  | 'team_milestone'
  | 'imminent';

export const DEFAULT_NEWS_TAB_ORDER: NbaNewsCategory[] = [
  'breaking_news',
  'trade_market',
  'rumor',
  'injury',
  'milestone',
  'preview',
  'coaching_league',
];

export const DEFAULT_ALL_TAB_CATEGORIES: NbaNewsCategory[] = [
  ...DEFAULT_NEWS_TAB_ORDER,
];

export const NEWS_RECORD_TYPE_CATALOG: ReadonlyArray<{
  id: NewsRecordTypeId;
  labelEs: string;
  shortDescEs: string;
  defaultEnabled: boolean;
}> = [
  {
    id: 'heroic',
    labelEs: 'Buzzer Beaters y Game Winners',
    shortDescEs: 'Tiros sobre la bocina y canastas ganadoras en los últimos segundos.',
    defaultEnabled: true,
  },
  {
    id: 'career_high',
    labelEs: 'Récords Históricos de Carrera (Career High)',
    shortDescEs: 'Nuevos topes históricos personales de carrera verificados en puntos, rebotes, asistencias o triples.',
    defaultEnabled: true,
  },
  {
    id: 'triple_double',
    labelEs: 'Triples-Dobles',
    shortDescEs: 'Actuaciones oficiales de triple-doble en puntos, rebotes y asistencias.',
    defaultEnabled: true,
  },
  {
    id: 'scoring_explosion',
    labelEs: 'Explosiones Anotadoras (40+/50+ PTS y T3)',
    shortDescEs: 'Noches de anotación masiva y lluvias históricas de triples.',
    defaultEnabled: true,
  },
  {
    id: 'cumulative',
    labelEs: 'Barreras Acumuladas de Temporada (Jugador)',
    shortDescEs: 'Jugadores que superan cifras redondas en la temporada actual (500 PTS, 100 triples, 200 asistencias...).',
    defaultEnabled: false,
  },
  {
    id: 'twenty_twenty',
    labelEs: 'Exhibiciones Combinadas (20-20 / 20-15)',
    shortDescEs: 'Partidos combinados de alto volumen en puntos y rebotes o asistencias.',
    defaultEnabled: false,
  },
  {
    id: 'season_high',
    labelEs: 'Máximos de Temporada',
    shortDescEs: 'Mejores marcas individuales de la campaña actual sin superar el récord de carrera.',
    defaultEnabled: false,
  },
  {
    id: 'double_double',
    labelEs: 'Dobles-Dobles Destacados',
    shortDescEs: 'Dobles-dobles de alto impacto anotador en la jornada.',
    defaultEnabled: false,
  },
  {
    id: 'defense',
    labelEs: 'Muros Defensivos (Tapones y Robos)',
    shortDescEs: 'Noches destacadas en tapones o recuperaciones.',
    defaultEnabled: false,
  },
  {
    id: 'streak',
    labelEs: 'Rachas Activas',
    shortDescEs: 'Rachas consecutivas de anotación, triples o victorias.',
    defaultEnabled: false,
  },
  {
    id: 'team_milestone',
    labelEs: 'Hitos de Equipo',
    shortDescEs: 'Barreras de victorias en la temporada (10V, 20V, 30V...) y palizas colectivas.',
    defaultEnabled: false,
  },
  {
    id: 'imminent',
    labelEs: 'Hitos Inminentes',
    shortDescEs: 'Avisos de jugadores o equipos muy próximos a superar una barrera.',
    defaultEnabled: false,
  },
];

export const ALL_NEWS_RECORD_TYPES: NewsRecordTypeId[] =
  NEWS_RECORD_TYPE_CATALOG.map((item) => item.id);

export const DEFAULT_ALLOWED_RECORD_TYPES: NewsRecordTypeId[] =
  NEWS_RECORD_TYPE_CATALOG.filter((item) => item.defaultEnabled).map((item) => item.id);

export interface NewsHubConfigValues {
  defaultWindow: NewsWindowOption;
  defaultImpact: NewsImpactOption;
  defaultTeam: string;
  hideGameRecaps: boolean;
  tabOrder: NbaNewsCategory[];
  allTabCategories: NbaNewsCategory[];
  allowedRecordTypes: NewsRecordTypeId[];
}

export interface NewsHubConfig extends NewsHubConfigValues {
  updatedAt: number;
}

export const DEFAULT_NEWS_HUB_CONFIG_VALUES: NewsHubConfigValues = {
  defaultWindow: '24h',
  defaultImpact: 'all',
  defaultTeam: 'ALL',
  hideGameRecaps: true,
  tabOrder: [...DEFAULT_NEWS_TAB_ORDER],
  allTabCategories: [...DEFAULT_ALL_TAB_CATEGORIES],
  allowedRecordTypes: [...DEFAULT_ALLOWED_RECORD_TYPES],
};

export const DEFAULT_NEWS_HUB_CONFIG: NewsHubConfig = {
  ...DEFAULT_NEWS_HUB_CONFIG_VALUES,
  updatedAt: 0,
};

const VALID_CATEGORY_SET = new Set<NbaNewsCategory>(DEFAULT_NEWS_TAB_ORDER);
const VALID_RECORD_TYPE_SET = new Set<NewsRecordTypeId>(ALL_NEWS_RECORD_TYPES);

export function normalizeNewsTabOrder(raw: unknown): NbaNewsCategory[] {
  const out: NbaNewsCategory[] = [];
  const seen = new Set<NbaNewsCategory>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && VALID_CATEGORY_SET.has(item as NbaNewsCategory)) {
        const cat = item as NbaNewsCategory;
        if (!seen.has(cat)) {
          seen.add(cat);
          out.push(cat);
        }
      }
    }
  }
  for (const fallback of DEFAULT_NEWS_TAB_ORDER) {
    if (!seen.has(fallback)) {
      seen.add(fallback);
      out.push(fallback);
    }
  }
  return out;
}

export function normalizeAllTabCategories(raw: unknown): NbaNewsCategory[] {
  if (!Array.isArray(raw)) return [...DEFAULT_ALL_TAB_CATEGORIES];
  const out: NbaNewsCategory[] = [];
  const seen = new Set<NbaNewsCategory>();
  for (const item of raw) {
    if (typeof item === 'string' && VALID_CATEGORY_SET.has(item as NbaNewsCategory)) {
      const cat = item as NbaNewsCategory;
      if (!seen.has(cat)) {
        seen.add(cat);
        out.push(cat);
      }
    }
  }
  return out.length > 0 ? out : [...DEFAULT_ALL_TAB_CATEGORIES];
}

export function normalizeAllowedRecordTypes(raw: unknown): NewsRecordTypeId[] {
  if (!Array.isArray(raw)) return [...DEFAULT_ALLOWED_RECORD_TYPES];
  const out: NewsRecordTypeId[] = [];
  const seen = new Set<NewsRecordTypeId>();
  for (const item of raw) {
    if (typeof item === 'string' && VALID_RECORD_TYPE_SET.has(item as NewsRecordTypeId)) {
      const rt = item as NewsRecordTypeId;
      if (!seen.has(rt)) {
        seen.add(rt);
        out.push(rt);
      }
    }
  }
  return out;
}

export function normalizeNewsHubConfig(raw: unknown): NewsHubConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const defaultWindow: NewsWindowOption =
    obj.defaultWindow === '24h' ||
    obj.defaultWindow === '72h' ||
    obj.defaultWindow === '7d' ||
    obj.defaultWindow === '30d'
      ? obj.defaultWindow
      : DEFAULT_NEWS_HUB_CONFIG_VALUES.defaultWindow;

  const defaultImpact: NewsImpactOption =
    obj.defaultImpact === 'all' ||
    obj.defaultImpact === 'breaking' ||
    obj.defaultImpact === 'featured'
      ? obj.defaultImpact
      : DEFAULT_NEWS_HUB_CONFIG_VALUES.defaultImpact;

  const rawTeam = typeof obj.defaultTeam === 'string' ? obj.defaultTeam.trim().toUpperCase() : 'ALL';
  const defaultTeam =
    rawTeam === 'ALL' || /^[A-Z]{2,4}$/.test(rawTeam) ? rawTeam : 'ALL';

  const hideGameRecaps =
    typeof obj.hideGameRecaps === 'boolean'
      ? obj.hideGameRecaps
      : DEFAULT_NEWS_HUB_CONFIG_VALUES.hideGameRecaps;

  const updatedAtRaw = Number(obj.updatedAt);

  return {
    defaultWindow,
    defaultImpact,
    defaultTeam,
    hideGameRecaps,
    tabOrder: normalizeNewsTabOrder(obj.tabOrder),
    allTabCategories: normalizeAllTabCategories(obj.allTabCategories),
    allowedRecordTypes: normalizeAllowedRecordTypes(obj.allowedRecordTypes),
    updatedAt: Number.isFinite(updatedAtRaw) && updatedAtRaw > 0 ? updatedAtRaw : 0,
  };
}

const NEWS_HUB_CONFIG_STORAGE_KEY = 'radarnba_news_hub_config_v1';

export function readLocalNewsHubConfig(): NewsHubConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(NEWS_HUB_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    return normalizeNewsHubConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeLocalNewsHubConfig(config: NewsHubConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NEWS_HUB_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore localStorage quota/private mode errors
  }
}
