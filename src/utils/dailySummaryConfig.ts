import type { WindowSize } from '../types/nba';
import type {
  DeviationsReferenceMode,
  HomeDirectionFilter,
} from './dailySummaryAnalytics';

export type DailySummaryEntityScope = 'all' | 'player' | 'team';
export type HomeLayoutPreference = 'stacked' | 'tabs';

export type HomeKpiId =
  | 'top_form_player'
  | 'top_positive_shift'
  | 'top_negative_shift'
  | 'top_streak'
  | 'top_form_team'
  | 'radar_balance'
  | 'season_mvp'
  | 'top_vs_nba';

export const DEFAULT_HOME_KPI_ORDER: HomeKpiId[] = [
  'top_form_player',
  'top_positive_shift',
  'top_negative_shift',
  'top_streak',
  'top_form_team',
  'radar_balance',
  'season_mvp',
  'top_vs_nba',
];

export const HOME_KPI_CATALOG: ReadonlyArray<{
  id: HomeKpiId;
  label: string;
  shortDesc: string;
}> = [
  {
    id: 'top_form_player',
    label: 'Más en forma',
    shortDesc: 'Jugador nº 1 en el Índice de Estado de Forma (0–100) en la ventana activa.',
  },
  {
    id: 'top_positive_shift',
    label: 'Mayor giro (+) vs su media',
    shortDesc: 'Mayor salto estadístico positivo respecto a su promedio habitual.',
  },
  {
    id: 'top_negative_shift',
    label: 'Mayor giro (-) vs su media',
    shortDesc: 'Mayor caída o bache estadístico respecto a su promedio habitual.',
  },
  {
    id: 'top_streak',
    label: 'Mayor racha',
    shortDesc: 'Racha consecutiva activa más larga entre los jugadores de la liga.',
  },
  {
    id: 'top_form_team',
    label: 'Equipo más en forma',
    shortDesc: 'Franquicia con mejor balance V-D (y mejor Net Rating en empate) en la ventana.',
  },
  {
    id: 'radar_balance',
    label: 'Balance anomalía y rachas',
    shortDesc: 'Pulso global de señales positivas frente a negativas y rachas activas.',
  },
  {
    id: 'season_mvp',
    label: 'MVP de la temporada',
    shortDesc: 'Líder actual de la carrera oficial por el premio MVP de temporada.',
  },
  {
    id: 'top_vs_nba',
    label: 'Mayor impacto global vs Media NBA',
    shortDesc: 'Jugador con mayor Z-Score compuesto frente a la Media NBA en la ventana.',
  },
];

const HOME_KPI_SET = new Set<HomeKpiId>(DEFAULT_HOME_KPI_ORDER);

export function normalizeHomeKpiOrder(raw: unknown): HomeKpiId[] {
  const out: HomeKpiId[] = [];
  const seen = new Set<HomeKpiId>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && HOME_KPI_SET.has(item as HomeKpiId)) {
        const id = item as HomeKpiId;
        if (!seen.has(id)) {
          seen.add(id);
          out.push(id);
        }
      }
    }
  }
  for (const fallbackId of DEFAULT_HOME_KPI_ORDER) {
    if (!seen.has(fallbackId)) {
      seen.add(fallbackId);
      out.push(fallbackId);
    }
  }
  return out;
}

export interface DailySummaryConfigValues {
  defaultHomeLayout: HomeLayoutPreference;
  allowUserHomeLayoutSwitch: boolean;
  defaultDeviationsMode: DeviationsReferenceMode;
  defaultEntityScope: DailySummaryEntityScope;
  defaultWindowSize: WindowSize;
  defaultDirection: HomeDirectionFilter;
  deviationsLimit: number;
  streaksLimit: number;
  teamsPerColumn: number;
  injuriesPerColumn: number;
  showNewsBlock: boolean;
  newsLimit: number;
  newsWindowHours: number;
  kpiOrder: HomeKpiId[];
}

export interface DailySummaryConfig extends DailySummaryConfigValues {
  updatedAt: number;
}

export const DAILY_SUMMARY_CONFIG_BOUNDS = {
  deviationsLimit: { min: 4, max: 30 },
  streaksLimit: { min: 4, max: 30 },
  teamsPerColumn: { min: 2, max: 15 },
  injuriesPerColumn: { min: 2, max: 15 },
  newsLimit: { min: 3, max: 8 },
  newsWindowHours: { min: 24, max: 168 },
} as const;

export const DEFAULT_DAILY_SUMMARY_CONFIG_VALUES: DailySummaryConfigValues = {
  defaultHomeLayout: 'stacked',
  allowUserHomeLayoutSwitch: true,
  defaultDeviationsMode: 'form',
  defaultEntityScope: 'all',
  defaultWindowSize: 5,
  defaultDirection: 'balanced',
  deviationsLimit: 10,
  streaksLimit: 10,
  teamsPerColumn: 5,
  injuriesPerColumn: 5,
  showNewsBlock: true,
  newsLimit: 5,
  newsWindowHours: 72,
  kpiOrder: [...DEFAULT_HOME_KPI_ORDER],
};

export const DEFAULT_DAILY_SUMMARY_CONFIG: DailySummaryConfig = {
  ...DEFAULT_DAILY_SUMMARY_CONFIG_VALUES,
  updatedAt: 0,
};

const DAILY_SUMMARY_STORAGE_KEY = 'radarnba_daily_summary_config_v2';

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function normalizeDailySummaryConfig(raw: unknown): DailySummaryConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const defaultDeviationsMode: DeviationsReferenceMode =
    obj.defaultDeviationsMode === 'vs_self'
      ? 'vs_self'
      : obj.defaultDeviationsMode === 'vs_nba'
      ? 'vs_nba'
      : 'form';

  const defaultEntityScope: DailySummaryEntityScope =
    obj.defaultEntityScope === 'player' || obj.defaultEntityScope === 'team'
      ? obj.defaultEntityScope
      : 'all';

  const defaultWindowSize: WindowSize = clampInt(
    obj.defaultWindowSize,
    DEFAULT_DAILY_SUMMARY_CONFIG_VALUES.defaultWindowSize,
    1,
    82
  );

  const defaultDirection: HomeDirectionFilter =
    obj.defaultDirection === 'positive' || obj.defaultDirection === 'negative'
      ? obj.defaultDirection
      : 'balanced';

  const defaultHomeLayout: HomeLayoutPreference =
    obj.defaultHomeLayout === 'tabs' ? 'tabs' : 'stacked';

  const allowUserHomeLayoutSwitch =
    typeof obj.allowUserHomeLayoutSwitch === 'boolean'
      ? obj.allowUserHomeLayoutSwitch
      : DEFAULT_DAILY_SUMMARY_CONFIG_VALUES.allowUserHomeLayoutSwitch;

  const updatedAtRaw = Number(obj.updatedAt);

  return {
    defaultHomeLayout,
    allowUserHomeLayoutSwitch,
    defaultDeviationsMode,
    defaultEntityScope,
    defaultWindowSize,
    defaultDirection,
    deviationsLimit: clampInt(
      obj.deviationsLimit,
      DEFAULT_DAILY_SUMMARY_CONFIG_VALUES.deviationsLimit,
      DAILY_SUMMARY_CONFIG_BOUNDS.deviationsLimit.min,
      DAILY_SUMMARY_CONFIG_BOUNDS.deviationsLimit.max
    ),
    streaksLimit: clampInt(
      obj.streaksLimit,
      DEFAULT_DAILY_SUMMARY_CONFIG_VALUES.streaksLimit,
      DAILY_SUMMARY_CONFIG_BOUNDS.streaksLimit.min,
      DAILY_SUMMARY_CONFIG_BOUNDS.streaksLimit.max
    ),
    teamsPerColumn: clampInt(
      obj.teamsPerColumn,
      DEFAULT_DAILY_SUMMARY_CONFIG_VALUES.teamsPerColumn,
      DAILY_SUMMARY_CONFIG_BOUNDS.teamsPerColumn.min,
      DAILY_SUMMARY_CONFIG_BOUNDS.teamsPerColumn.max
    ),
    injuriesPerColumn: clampInt(
      obj.injuriesPerColumn,
      DEFAULT_DAILY_SUMMARY_CONFIG_VALUES.injuriesPerColumn,
      DAILY_SUMMARY_CONFIG_BOUNDS.injuriesPerColumn.min,
      DAILY_SUMMARY_CONFIG_BOUNDS.injuriesPerColumn.max
    ),
    showNewsBlock:
      typeof obj.showNewsBlock === 'boolean'
        ? obj.showNewsBlock
        : DEFAULT_DAILY_SUMMARY_CONFIG_VALUES.showNewsBlock,
    newsLimit: clampInt(
      obj.newsLimit,
      DEFAULT_DAILY_SUMMARY_CONFIG_VALUES.newsLimit,
      DAILY_SUMMARY_CONFIG_BOUNDS.newsLimit.min,
      DAILY_SUMMARY_CONFIG_BOUNDS.newsLimit.max
    ),
    newsWindowHours: clampInt(
      obj.newsWindowHours,
      DEFAULT_DAILY_SUMMARY_CONFIG_VALUES.newsWindowHours,
      DAILY_SUMMARY_CONFIG_BOUNDS.newsWindowHours.min,
      DAILY_SUMMARY_CONFIG_BOUNDS.newsWindowHours.max
    ),
    kpiOrder: normalizeHomeKpiOrder(obj.kpiOrder),
    updatedAt: Number.isFinite(updatedAtRaw) && updatedAtRaw > 0 ? updatedAtRaw : 0,
  };
}

export function readLocalDailySummaryConfig(): DailySummaryConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DAILY_SUMMARY_STORAGE_KEY);
    if (!raw) return null;
    return normalizeDailySummaryConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeLocalDailySummaryConfig(config: DailySummaryConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DAILY_SUMMARY_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore localStorage quota/private mode errors
  }
}
