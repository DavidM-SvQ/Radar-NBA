import type { ActiveSection } from '../types/nba';

export type PublicSidebarSectionId = Exclude<ActiveSection, 'fantasy_espn'>;

export interface SidebarSectionCatalogItem {
  id: PublicSidebarSectionId;
  defaultLabel: string;
  descriptionEs: string;
  defaultGroupId: string;
}

export interface SidebarSubmenuCatalogItem {
  id: string;
  defaultLabel: string;
  descriptionEs?: string;
}

export interface SidebarSubmenuConfig {
  order: string[];
  labels: Record<string, string>;
  hiddenIds: string[];
}

export interface SidebarMenuGroupConfig {
  id: string;
  label: string;
  itemIds: PublicSidebarSectionId[];
}

export interface SidebarMenuConfigValues {
  groups: SidebarMenuGroupConfig[];
  hiddenIds: PublicSidebarSectionId[];
  sectionLabels?: Partial<Record<PublicSidebarSectionId, string>>;
  submenus?: Partial<Record<PublicSidebarSectionId, SidebarSubmenuConfig>>;
}

export interface SidebarMenuConfig extends SidebarMenuConfigValues {
  sectionLabels: Partial<Record<PublicSidebarSectionId, string>>;
  submenus: Partial<Record<PublicSidebarSectionId, SidebarSubmenuConfig>>;
  updatedAt: number;
}

export const SIDEBAR_SECTION_CATALOG: SidebarSectionCatalogItem[] = [
  {
    id: 'home',
    defaultLabel: 'Resumen del Día',
    descriptionEs: 'Portada principal con el pulso diario de la liga',
    defaultGroupId: 'today',
  },
  {
    id: 'news',
    defaultLabel: 'Central de Noticias',
    descriptionEs: 'Actualidad NBA en español, mercado, rumores, lesiones, hitos y previas',
    defaultGroupId: 'today',
  },
  {
    id: 'gameday',
    defaultLabel: 'Analizador de Jornadas',
    descriptionEs: 'Resultados, crónicas, boxscores y actuaciones destacadas',
    defaultGroupId: 'today',
  },
  {
    id: 'standings',
    defaultLabel: 'Clasificación y Playoffs',
    descriptionEs: 'Clasificación Este/Oeste, Este vs Oeste, Divisiones 6×6, Simulador Playoffs, SOS/Fatiga y Rey y Patata',
    defaultGroupId: 'today',
  },
  {
    id: 'injuries',
    defaultLabel: 'Parte de Lesiones',
    descriptionEs: 'Enfermería oficial e impacto en rotaciones',
    defaultGroupId: 'today',
  },
  {
    id: 'anomalies',
    defaultLabel: 'Radar de Anomalías',
    descriptionEs: 'Detección estadística de irrupciones y caídas',
    defaultGroupId: 'radar',
  },
  {
    id: 'streaks',
    defaultLabel: 'Rachas y Consistencia',
    descriptionEs: 'Rachas activas dinámicas y regularidad en pista',
    defaultGroupId: 'radar',
  },
  {
    id: 'milestones',
    defaultLabel: 'Hitos de Temporada',
    descriptionEs: 'Top 10 Temporada (34 métricas), topes de curso y récords de carrera',
    defaultGroupId: 'radar',
  },
  {
    id: 'heroic',
    defaultLabel: 'Buzzer Beaters',
    descriptionEs: 'Canastas ganadoras sobre la bocina y clutch',
    defaultGroupId: 'radar',
  },
  {
    id: 'players',
    defaultLabel: 'Jugadores NBA',
    descriptionEs: 'Directorio completo con filtros avanzados y fichas',
    defaultGroupId: 'scouting',
  },
  {
    id: 'teams',
    defaultLabel: 'Equipos NBA',
    descriptionEs: 'Clasificación, ratings y perfiles de las 30 franquicias',
    defaultGroupId: 'scouting',
  },
  {
    id: 'contracts',
    defaultLabel: 'Contratos y Trade Machine',
    descriptionEs: 'Centro de fichajes, Cap Sheets, Trade Exceptions, Trade Machine y guía CBA',
    defaultGroupId: 'scouting',
  },
  {
    id: 'draft',
    defaultLabel: 'Draft NBA',
    descriptionEs: 'Archivo histórico del Draft (2001–2026) y buscador de camadas',
    defaultGroupId: 'scouting',
  },
  {
    id: 'duel',
    defaultLabel: 'Duelo Directo 1v1',
    descriptionEs: 'Cara a cara entre jugadores o franquicias con radar',
    defaultGroupId: 'scouting',
  },
  {
    id: 'comparator',
    defaultLabel: 'Comparador de Tramos',
    descriptionEs: 'Evolución por fechas o temporadas históricas',
    defaultGroupId: 'scouting',
  },
  {
    id: 'lineups',
    defaultLabel: 'Alineaciones',
    descriptionEs: 'Alineaciones reales (5/3/2), Quintetos Ideales, Laboratorio On/Off y Quintetos What-If',
    defaultGroupId: 'scouting',
  },
  {
    id: 'awards',
    defaultLabel: 'Premios de Temporada',
    descriptionEs: 'Carrera MVP, DPOY, ROY, 6MOY, MIP y Quintetos',
    defaultGroupId: 'lab',
  },
  {
    id: 'scatter',
    defaultLabel: 'Explorador Analítico',
    descriptionEs: 'Dispersión 2D, Campana de Gauss, Matriz 16×16 y 10 Métricas Pro',
    defaultGroupId: 'lab',
  },
  {
    id: 'glossary',
    defaultLabel: 'Glosario y Guía',
    descriptionEs: 'Diccionario didáctico de métricas y uso de la web',
    defaultGroupId: 'lab',
  },
];

export const SECTION_SUBMENUS_CATALOG: Partial<
  Record<PublicSidebarSectionId, SidebarSubmenuCatalogItem[]>
> = {
  contracts: [
    {
      id: 'transactions',
      defaultLabel: 'Centro de Fichajes',
      descriptionEs: 'Traspasos multibanda, renovaciones, fichajes y cortes oficiales',
    },
    {
      id: 'sheets',
      defaultLabel: 'Nóminas y Cap Sheets',
      descriptionEs: 'Masa salarial, Cap Space, Luxury Tax y contratos plurianuales',
    },
    {
      id: 'tpe',
      defaultLabel: 'Trade Exceptions',
      descriptionEs: 'Inventario oficial de TPEs activas, caducidades y origen',
    },
    {
      id: 'trademachine',
      defaultLabel: 'Trade Machine',
      descriptionEs: 'Simulador de traspasos de 2 a 4 equipos con reglas CBA 2023',
    },
    {
      id: 'guide',
      defaultLabel: 'Guía CBA y Aprons',
      descriptionEs: 'Escalones salariales, reglas de emparejamiento y glosario CBA',
    },
  ],
  standings: [
    {
      id: 'standings',
      defaultLabel: 'Clasificación',
      descriptionEs: 'Tablas Este/Oeste, Play-In y balances en vivo',
    },
    {
      id: 'interconf',
      defaultLabel: 'Este vs Oeste y Divisiones',
      descriptionEs: 'Enfrentamientos interconferencia y las 6 divisiones NBA',
    },
    {
      id: 'playoffs',
      defaultLabel: 'Simulador Play-In y Playoffs',
      descriptionEs: 'Cuadro proyectado y simulación de series Bo7',
    },
    {
      id: 'sos_fatigue',
      defaultLabel: 'SOS y Fatiga',
      descriptionEs: 'Dificultad híbrida del calendario (pasado/futuro), Radar 4 cuadrantes y Matriz de fatiga 7d/14d/30d',
    },
    {
      id: 'lineal_titles',
      defaultLabel: 'Rey y Patata',
      descriptionEs: 'Evolución visual de temporada, récords, Club Doble Título e historial de Rey de la Pista y Patata Caliente',
    },
  ],
  injuries: [
    {
      id: 'teams',
      defaultLabel: 'Impacto por Equipo',
      descriptionEs: 'Carga vacante de minutos, puntos y uso por franquicia',
    },
    {
      id: 'beneficiaries',
      defaultLabel: 'Oportunidades en Rotación',
      descriptionEs: 'Jugadores beneficiados en minutos y volumen ofensivo',
    },
    {
      id: 'report',
      defaultLabel: 'Parte Médico Completo',
      descriptionEs: 'Listado oficial completo con diagnósticos y retornos',
    },
  ],
  streaks: [
    {
      id: 'streaks',
      defaultLabel: 'Rachas Activas',
      descriptionEs: 'Rachas automáticas y constructor personalizado',
    },
    {
      id: 'consistency',
      defaultLabel: 'Consistencia',
      descriptionEs: 'Regularidad, suelo estadístico y fiabilidad partido a partido',
    },
    {
      id: 'history',
      defaultLabel: 'Evolución Histórica',
      descriptionEs: 'Gráfico evolutivo de rachas y tendencias en temporada',
    },
  ],
  milestones: [
    {
      id: 'top10',
      defaultLabel: 'Top 10 Temporada',
      descriptionEs: 'Líderes NBA en 34 métricas por ventana temporal',
    },
    {
      id: 'season_2027',
      defaultLabel: 'Hitos y Topes 26–27',
      descriptionEs: 'Mejores actuaciones de 1 partido y barreras acumuladas',
    },
    {
      id: 'career_pace',
      defaultLabel: 'En Ritmo de Récord',
      descriptionEs: 'Jugadores superando o a las puertas de su Career High',
    },
    {
      id: 'career_history',
      defaultLabel: 'Líderes Históricos',
      descriptionEs: 'Totales acumulados, promedios y topes históricos de carrera',
    },
  ],
  heroic: [
    {
      id: 'archive',
      defaultLabel: 'Archivo de Tiros',
      descriptionEs: 'Catálogo oficial de Buzzer Beaters y Game Winners',
    },
    {
      id: 'players',
      defaultLabel: 'Ranking Jugadores',
      descriptionEs: 'Líderes individuales en tiros ganadores decisivos',
    },
    {
      id: 'teams',
      defaultLabel: 'Ranking Franquicias',
      descriptionEs: 'Balance de canastas ganadoras a favor y en contra',
    },
    {
      id: 'history',
      defaultLabel: 'Histórico NBA',
      descriptionEs: 'Archivo histórico y grandes momentos sobre la bocina',
    },
  ],
  teams: [
    {
      id: 'stats',
      defaultLabel: 'Clasificación y Métricas',
      descriptionEs: 'Ratings, Four Factors y métricas colectivas en 10 capas',
    },
    {
      id: 'leaders',
      defaultLabel: 'Líderes de Plantilla',
      descriptionEs: 'Los 7 referentes de cada franquicia en la temporada',
    },
  ],
  draft: [
    {
      id: 'class',
      defaultLabel: 'Archivo por Camada',
      descriptionEs: 'Elecciones oficiales año a año (2001–2026)',
    },
    {
      id: 'redraft',
      defaultLabel: 'Re-Draft y Acierto',
      descriptionEs: 'Reordenación determinista por rendimiento real',
    },
    {
      id: 'steals',
      defaultLabel: 'Robos y Decepciones',
      descriptionEs: 'Mayores hallazgos y decepciones respecto a su pick',
    },
    {
      id: 'compare',
      defaultLabel: 'Camadas y Franquicias',
      descriptionEs: 'Ranking de promociones y ojo clínico de las 30 franquicias',
    },
    {
      id: 'explorer',
      defaultLabel: 'Buscador Global',
      descriptionEs: 'Búsqueda transversal en todas las ediciones del Draft',
    },
    {
      id: 'future',
      defaultLabel: 'Rondas Futuras 27–33',
      descriptionEs: 'Capital de Draft 2027–2033, protecciones y Regla Stepien',
    },
  ],
  lineups: [
    {
      id: 'real',
      defaultLabel: 'Alineaciones Reales',
      descriptionEs: 'Quintetos (5), tríos (3) y dúos (2) oficiales NBA.com',
    },
    {
      id: 'quintetos',
      defaultLabel: 'Quintetos Ideales',
      descriptionEs: '1er y 2º Quinteto Ideal por semana, quincena, mes o temporada',
    },
    {
      id: 'lab',
      defaultLabel: 'Laboratorio On/Off',
      descriptionEs: 'Constructor de quintetos, comparador A vs B y matriz de sinergia',
    },
    {
      id: 'whatif',
      defaultLabel: 'Quintetos What-If',
      descriptionEs: 'Constructor táctico inter-franquicias (5 jugadores), alerta Σ USG%, duelo A vs B y cruce salarial CBA 2026–27',
    },
  ],
  scatter: [
    {
      id: 'teams',
      defaultLabel: 'Equipos',
      descriptionEs: 'Dispersión 2D y Campana de Gauss de las 30 franquicias',
    },
    {
      id: 'players',
      defaultLabel: 'Jugadores',
      descriptionEs: 'Dispersión 2D y percentiles de toda la liga',
    },
    {
      id: 'correlation',
      defaultLabel: 'Matriz de Correlación',
      descriptionEs: 'Mapa de correlación 16×16 entre métricas avanzadas',
    },
    {
      id: 'zero_cost',
      defaultLabel: 'Métricas Pro',
      descriptionEs: 'Central de 10 métricas avanzadas de coste cero sobre datos locales',
    },
    {
      id: 'myths',
      defaultLabel: 'Mitos vs Realidad',
      descriptionEs: 'Verificador automático de narrativas NBA con radar global y expediente por equipo/jugador',
    },
  ],
};

export const ALL_PUBLIC_SIDEBAR_SECTION_IDS: PublicSidebarSectionId[] =
  SIDEBAR_SECTION_CATALOG.map((item) => item.id);

const VALID_SECTION_ID_SET = new Set<string>(ALL_PUBLIC_SIDEBAR_SECTION_IDS);
const SECTION_DEFAULT_LABEL_BY_ID = new Map<PublicSidebarSectionId, string>(
  SIDEBAR_SECTION_CATALOG.map((item) => [item.id, item.defaultLabel])
);

export const DEFAULT_SIDEBAR_MENU_GROUPS: SidebarMenuGroupConfig[] = [
  {
    id: 'today',
    label: 'Hoy en la NBA',
    itemIds: ['home', 'news', 'gameday', 'standings', 'injuries'],
  },
  {
    id: 'radar',
    label: 'Radar y Tendencias',
    itemIds: ['anomalies', 'streaks', 'milestones', 'heroic'],
  },
  {
    id: 'scouting',
    label: 'Scouting y Comparativa',
    itemIds: ['players', 'teams', 'contracts', 'draft', 'duel', 'comparator', 'lineups'],
  },
  {
    id: 'lab',
    label: 'Premios y Laboratorio',
    itemIds: ['awards', 'scatter', 'glossary'],
  },
];

export function buildDefaultSubmenusMap(): Partial<
  Record<PublicSidebarSectionId, SidebarSubmenuConfig>
> {
  const result: Partial<Record<PublicSidebarSectionId, SidebarSubmenuConfig>> = {};
  for (const [secId, items] of Object.entries(SECTION_SUBMENUS_CATALOG)) {
    if (!items || items.length === 0) continue;
    result[secId as PublicSidebarSectionId] = {
      order: items.map((i) => i.id),
      labels: {},
      hiddenIds: [],
    };
  }
  return result;
}

export const DEFAULT_SIDEBAR_MENU_CONFIG_VALUES: SidebarMenuConfigValues = {
  groups: DEFAULT_SIDEBAR_MENU_GROUPS.map((g) => ({
    id: g.id,
    label: g.label,
    itemIds: [...g.itemIds],
  })),
  hiddenIds: [],
  sectionLabels: {},
  submenus: buildDefaultSubmenusMap(),
};

export const DEFAULT_SIDEBAR_MENU_CONFIG: SidebarMenuConfig = {
  groups: DEFAULT_SIDEBAR_MENU_CONFIG_VALUES.groups,
  hiddenIds: [],
  sectionLabels: {},
  submenus: buildDefaultSubmenusMap(),
  updatedAt: 0,
};

export const SIDEBAR_MENU_STORAGE_KEY = 'radarnba_sidebar_menu_config_v2';

function sanitizeDisplayLabel(raw: unknown, maxLen = 48): string {
  if (typeof raw !== 'string') return '';
  // Strip control characters and collapse runs of spaces
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeGroupId(raw: unknown, fallbackIndex: number): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .slice(0, 32);
  return cleaned || `group_${fallbackIndex + 1}`;
}

export function normalizeSidebarMenuConfig(raw: unknown): SidebarMenuConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawGroups = Array.isArray(src.groups) ? src.groups : [];
  const rawHidden = Array.isArray(src.hiddenIds) ? src.hiddenIds : [];
  const rawSectionLabels =
    src.sectionLabels && typeof src.sectionLabels === 'object'
      ? (src.sectionLabels as Record<string, unknown>)
      : {};
  const rawSubmenus =
    src.submenus && typeof src.submenus === 'object'
      ? (src.submenus as Record<string, unknown>)
      : {};

  const assignedSections = new Set<PublicSidebarSectionId>();
  const usedGroupIds = new Set<string>();
  const normalizedGroups: SidebarMenuGroupConfig[] = [];

  for (let i = 0; i < rawGroups.length && normalizedGroups.length < 8; i++) {
    const g = rawGroups[i] as Record<string, unknown> | null;
    if (!g || typeof g !== 'object') continue;
    let gid = sanitizeGroupId(g.id, i);
    if (usedGroupIds.has(gid)) {
      gid = `${gid}_${i + 1}`;
    }
    usedGroupIds.add(gid);

    const label = sanitizeDisplayLabel(g.label, 48) || `Bloque ${normalizedGroups.length + 1}`;

    const rawItems = Array.isArray(g.itemIds) ? g.itemIds : [];
    const itemIds: PublicSidebarSectionId[] = [];
    for (const candidate of rawItems) {
      if (typeof candidate !== 'string') continue;
      if (!VALID_SECTION_ID_SET.has(candidate)) continue;
      const typedId = candidate as PublicSidebarSectionId;
      if (assignedSections.has(typedId)) continue;
      assignedSections.add(typedId);
      itemIds.push(typedId);
    }

    normalizedGroups.push({ id: gid, label, itemIds });
  }

  // Fallback to default groups if input had none
  if (normalizedGroups.length === 0) {
    for (const defGroup of DEFAULT_SIDEBAR_MENU_GROUPS) {
      normalizedGroups.push({
        id: defGroup.id,
        label: defGroup.label,
        itemIds: [...defGroup.itemIds],
      });
      for (const id of defGroup.itemIds) assignedSections.add(id);
    }
  }

  // Guarantee every valid section exists in some group (forward-compatible with future phases)
  for (const item of SIDEBAR_SECTION_CATALOG) {
    if (assignedSections.has(item.id)) continue;
    const preferredGroup =
      normalizedGroups.find((g) => g.id === item.defaultGroupId) ||
      normalizedGroups[normalizedGroups.length - 1];
    preferredGroup.itemIds.push(item.id);
    assignedSections.add(item.id);
  }

  // Normalize hiddenIds (never allow hiding 'home')
  const hiddenSet = new Set<PublicSidebarSectionId>();
  for (const candidate of rawHidden) {
    if (typeof candidate !== 'string') continue;
    if (candidate === 'home') continue;
    if (!VALID_SECTION_ID_SET.has(candidate)) continue;
    hiddenSet.add(candidate as PublicSidebarSectionId);
  }

  // Normalize sectionLabels (only non-empty overrides distinct from default)
  const normalizedSectionLabels: Partial<Record<PublicSidebarSectionId, string>> = {};
  for (const [secKey, rawVal] of Object.entries(rawSectionLabels)) {
    if (!VALID_SECTION_ID_SET.has(secKey)) continue;
    const typedKey = secKey as PublicSidebarSectionId;
    const cleaned = sanitizeDisplayLabel(rawVal, 48);
    const defLabel = SECTION_DEFAULT_LABEL_BY_ID.get(typedKey);
    if (cleaned && cleaned !== defLabel) {
      normalizedSectionLabels[typedKey] = cleaned;
    }
  }

  // Normalize submenus for every registered section in SECTION_SUBMENUS_CATALOG
  const normalizedSubmenus: Partial<Record<PublicSidebarSectionId, SidebarSubmenuConfig>> = {};
  for (const [secIdKey, catalogItems] of Object.entries(SECTION_SUBMENUS_CATALOG)) {
    if (!catalogItems || catalogItems.length === 0) continue;
    const secId = secIdKey as PublicSidebarSectionId;
    const validTabIds = new Set(catalogItems.map((i) => i.id));
    const defLabelByTab = new Map(catalogItems.map((i) => [i.id, i.defaultLabel]));

    const rawEntry = rawSubmenus[secId];
    const entryObj =
      rawEntry && typeof rawEntry === 'object'
        ? (rawEntry as Record<string, unknown>)
        : {};

    const rawOrder = Array.isArray(entryObj.order) ? entryObj.order : [];
    const seenTabs = new Set<string>();
    const order: string[] = [];
    for (const candidate of rawOrder) {
      if (typeof candidate !== 'string') continue;
      if (!validTabIds.has(candidate) || seenTabs.has(candidate)) continue;
      seenTabs.add(candidate);
      order.push(candidate);
    }
    for (const item of catalogItems) {
      if (!seenTabs.has(item.id)) {
        seenTabs.add(item.id);
        order.push(item.id);
      }
    }

    const rawLabels =
      entryObj.labels && typeof entryObj.labels === 'object'
        ? (entryObj.labels as Record<string, unknown>)
        : {};
    const labels: Record<string, string> = {};
    for (const [tabId, rawLbl] of Object.entries(rawLabels)) {
      if (!validTabIds.has(tabId)) continue;
      const cleaned = sanitizeDisplayLabel(rawLbl, 48);
      if (cleaned && cleaned !== defLabelByTab.get(tabId)) {
        labels[tabId] = cleaned;
      }
    }

    const rawSubHidden = Array.isArray(entryObj.hiddenIds) ? entryObj.hiddenIds : [];
    const subHiddenSet = new Set<string>();
    for (const candidate of rawSubHidden) {
      if (typeof candidate !== 'string') continue;
      if (!validTabIds.has(candidate)) continue;
      subHiddenSet.add(candidate);
    }
    // Always keep at least 1 visible submenu per section
    if (subHiddenSet.size >= order.length && order.length > 0) {
      subHiddenSet.delete(order[0]);
    }

    normalizedSubmenus[secId] = {
      order,
      labels,
      hiddenIds: Array.from(subHiddenSet),
    };
  }

  const updatedAt =
    typeof src.updatedAt === 'number' && Number.isFinite(src.updatedAt)
      ? src.updatedAt
      : 0;

  return {
    groups: normalizedGroups,
    hiddenIds: Array.from(hiddenSet),
    sectionLabels: normalizedSectionLabels,
    submenus: normalizedSubmenus,
    updatedAt,
  };
}

export function getSectionDisplayLabel(
  config: SidebarMenuConfig | null | undefined,
  sectionId: PublicSidebarSectionId,
  fallback?: string
): string {
  const custom = config?.sectionLabels?.[sectionId];
  if (custom && custom.trim()) return custom.trim();
  return fallback || SECTION_DEFAULT_LABEL_BY_ID.get(sectionId) || sectionId;
}

export function isSectionHiddenInMenu(
  config: SidebarMenuConfig | null | undefined,
  sectionId: PublicSidebarSectionId
): boolean {
  if (sectionId === 'home') return false;
  return Boolean(config?.hiddenIds?.includes(sectionId));
}

export interface SubmenuTabDef<TId extends string = string> {
  id: TId;
  label: string;
}

export function resolveSectionSubmenus<TItem extends SubmenuTabDef<string>>(
  config: SidebarMenuConfig | null | undefined,
  sectionId: PublicSidebarSectionId,
  items: readonly TItem[]
): {
  orderedItems: TItem[];
  visibleItems: TItem[];
  defaultTabId: TItem['id'];
} {
  if (items.length === 0) {
    return {
      orderedItems: [],
      visibleItems: [],
      defaultTabId: '' as TItem['id'],
    };
  }

  const subCfg = config?.submenus?.[sectionId];
  const byId = new Map<string, TItem>(items.map((item) => [item.id, item]));
  const catalogItems = SECTION_SUBMENUS_CATALOG[sectionId] || [];
  const catalogDefaultById = new Map(catalogItems.map((c) => [c.id, c.defaultLabel]));

  const orderedIds: string[] = [];
  const seen = new Set<string>();
  const sourceOrder = subCfg?.order?.length ? subCfg.order : catalogItems.map((c) => c.id);

  for (const id of sourceOrder) {
    if (byId.has(id) && !seen.has(id)) {
      seen.add(id);
      orderedIds.push(id);
    }
  }
  for (const item of items) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      orderedIds.push(item.id);
    }
  }

  const orderedItems: TItem[] = orderedIds.map((id) => {
    const base = byId.get(id)!;
    const customLabel = subCfg?.labels?.[id]?.trim();
    const resolvedLabel = customLabel || base.label || catalogDefaultById.get(id) || id;
    return {
      ...base,
      label: resolvedLabel,
    };
  });

  const hiddenSet = new Set<string>(subCfg?.hiddenIds || []);
  const filteredVisible = orderedItems.filter((item) => !hiddenSet.has(item.id));
  const visibleItems = filteredVisible.length > 0 ? filteredVisible : [orderedItems[0]];

  return {
    orderedItems,
    visibleItems,
    defaultTabId: visibleItems[0].id as TItem['id'],
  };
}

export function readLocalSidebarMenuConfig(): SidebarMenuConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw =
      window.localStorage.getItem(SIDEBAR_MENU_STORAGE_KEY) ||
      window.localStorage.getItem('radarnba_sidebar_menu_config_v1');
    if (!raw) return null;
    return normalizeSidebarMenuConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeLocalSidebarMenuConfig(config: SidebarMenuConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SIDEBAR_MENU_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota / private mode
  }
}
