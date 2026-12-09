/**
 * Fachada modular del catálogo de KPIs 80+, benchmarks de liga y series partido a partido.
 * Fase 26B: dividido por dominios en `src/utils/inspectorKpis/` manteniendo 100% de compatibilidad.
 */

export {
  NBA_KPI_LAYERS,
  type InspectorKpiContext,
  type InspectorNbaKpiDef,
  type InspectorStatScale,
  type NbaKpiLayerId,
  type NbaKpiLayerMeta,
} from './inspectorKpis/kpiTypesAndHelpers';

export {
  buildInstantPlayerAdvancedDossier,
  buildInstantTeamAdvancedDossier,
  computeClientLeagueBenchmarks,
  getEntityScaleGp,
  getKpiMeta,
  getKpiNumericValue,
  parseKpiNumericValue,
  type KpiComparisonMeta,
} from './inspectorKpis/kpiBenchmarksAndDossier';

export {
  resolveKpiGameSeries,
  type ResolvedKpiGameSeries,
} from './inspectorKpis/kpiGameSeriesResolver';

import type { InspectorNbaKpiDef } from './inspectorKpis/kpiTypesAndHelpers';
import { BASIC_AND_ADVANCED_KPIS_CATALOG } from './inspectorKpis/catalogBasicAndAdvanced';
import { SCORING_ZONES_TRACKING_KPIS_CATALOG } from './inspectorKpis/catalogScoringZonesTracking';
import { DEFENSE_CLUTCH_PLAYTYPES_KPIS_CATALOG } from './inspectorKpis/catalogDefenseClutchPlaytypes';

export const NBA_ALL_KPIS_CATALOG: InspectorNbaKpiDef[] = [
  ...BASIC_AND_ADVANCED_KPIS_CATALOG,
  ...SCORING_ZONES_TRACKING_KPIS_CATALOG,
  ...DEFENSE_CLUTCH_PLAYTYPES_KPIS_CATALOG,
];

export const NBA_ALL_KPIS_MAP: Record<string, InspectorNbaKpiDef> = Object.fromEntries(
  NBA_ALL_KPIS_CATALOG.map((k) => [k.key, k])
);

export const DEFAULT_PLAYER_NBA_KPI_KEYS: string[] = [
  'basic_min',
  'basic_pts',
  'basic_reb',
  'basic_ast',
  'basic_stl',
  'basic_blk',
  'basic_stocks',
  'basic_fgPct',
  'basic_fg3Pct',
  'basic_ftPct',
  'basic_plusMinus',
  'basic_pra',
  'adv_tsPct',
  'adv_efgPct',
  'adv_usgPct',
  'adv_netRtg',
  'adv_pie',
  'adv_astTo',
  'tr_drives',
  'cl_pts',
];

export const DEFAULT_TEAM_NBA_KPI_KEYS: string[] = [
  'basic_winPct',
  'adv_offRtg',
  'adv_defRtg',
  'adv_netRtg',
  'adv_pace',
  'basic_pts',
  'basic_opp_pts',
  'basic_diff',
  'adv_efgPct',
  'adv_tsPct',
  'basic_fgPct',
  'basic_fg3Pct',
  'basic_fg3m',
  'basic_reb',
  'basic_ast',
  'adv_astTo',
  'adv_orebPct',
  'adv_tovPct',
  'hu_ptsPaint',
  'cl_netRtg',
];
