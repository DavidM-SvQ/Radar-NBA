export type AdminZoneSection =
  | "fantasy"
  | "daily_summary"
  | "news_hub"
  | "thresholds"
  | "notifications"
  | "editorial"
  | "form_index"
  | "career_pace"
  | "streaks"
  | "experience_metrics"
  | "web_config"
  | "special_events"
  | "sidebar_menu"
  | "games"
  | "archive"
  | "data_sources"
  | "security";

export type AdminMenuGroupId =
  | "private"
  | "gameday_editorial"
  | "analytics_cards"
  | "web_content"
  | "system_security";

export interface AdminMenuGroupMeta {
  id: AdminMenuGroupId;
  label: string;
  description: string;
}

export interface AdminMenuItemMeta {
  id: AdminZoneSection;
  label: string;
  description: string;
  groupId: AdminMenuGroupId;
}

export interface AdminMenuOrderConfig {
  order: AdminZoneSection[];
  updatedAt: number;
}

export const ADMIN_MENU_GROUPS: readonly AdminMenuGroupMeta[] = [
  {
    id: "private",
    label: "Privado",
    description: "Herramientas personales de seguimiento Fantasy",
  },
  {
    id: "gameday_editorial",
    label: "Jornada y Editorial",
    description: "Portada diaria, analizador de jornada, alertas y crónicas IA",
  },
  {
    id: "analytics_cards",
    label: "Analítica y Fichas",
    description: "Motores estadísticos, rachas, métricas y KPIs de fichas",
  },
  {
    id: "web_content",
    label: "Web y Contenido",
    description: "Diseño visual, eventos NBA, menú lateral y juegos diarios",
  },
  {
    id: "system_security",
    label: "Datos y Seguridad",
    description: "Archivo histórico, fuentes de datos, contraseña y API",
  },
] as const;

export const ADMIN_MENU_CATALOG: readonly AdminMenuItemMeta[] = [
  // 1. Privado
  {
    id: "fantasy",
    label: "Zona Fantasy",
    description: "Asistente privado de liga, alineaciones, waivers y traspasos",
    groupId: "private",
  },
  // 2. Jornada y Editorial
  {
    id: "daily_summary",
    label: "Resumen del Día",
    description: "Bloques visibles, prioridades y portada diaria",
    groupId: "gameday_editorial",
  },
  {
    id: "news_hub",
    label: "Central de Noticias",
    description: "Filtros por defecto, orden de pestañas, qué entra en Todas y selección de Récords",
    groupId: "gameday_editorial",
  },
  {
    id: "thresholds",
    label: "Analizador de Jornada",
    description: "Orden de módulos y umbrales de la vista de jornada",
    groupId: "gameday_editorial",
  },
  {
    id: "notifications",
    label: "Alertas de Jornada",
    description: "Hitos, umbrales y avisos destacados de cada jornada",
    groupId: "gameday_editorial",
  },
  {
    id: "editorial",
    label: "Crónicas IA",
    description: "Tono, estilo, longitud y prompts de crónicas automáticas",
    groupId: "gameday_editorial",
  },
  // 3. Analítica y Fichas
  {
    id: "form_index",
    label: "Estados de Forma",
    description: "Fórmula, ventanas y pesos del índice de forma reciente",
    groupId: "analytics_cards",
  },
  {
    id: "career_pace",
    label: "Radar Career High",
    description: "Umbrales de proyección y alertas de máximos de carrera",
    groupId: "analytics_cards",
  },
  {
    id: "streaks",
    label: "Rachas Automáticas",
    description: "Reglas y partidos mínimos del detector de rachas",
    groupId: "analytics_cards",
  },
  {
    id: "experience_metrics",
    label: "Métricas y Fichas",
    description: "Modo Sencillo/Avanzado, KPIs por defecto de fichas y sensibilidad Z-Score",
    groupId: "analytics_cards",
  },
  // 4. Web y Contenido
  {
    id: "web_config",
    label: "Diseño y Web",
    description: "Tema visual, densidad, color, temporada por defecto e insignias BB/GW",
    groupId: "web_content",
  },
  {
    id: "special_events",
    label: "Eventos NBA",
    description: "Catálogo de 16 eventos NBA, fechas editables y banners Pixel Art",
    groupId: "web_content",
  },
  {
    id: "sidebar_menu",
    label: "Menú Lateral",
    description: "Grupos, orden y visibilidad de las secciones del menú público",
    groupId: "web_content",
  },
  {
    id: "games",
    label: "Juegos y Retos",
    description: "Catálogo y configuración de juegos diarios de la web",
    groupId: "web_content",
  },
  // 5. Datos y Seguridad
  {
    id: "archive",
    label: "Archivo Histórico",
    description: "Consolidación diaria, salud Redis/GitHub y copias de jornadas",
    groupId: "system_security",
  },
  {
    id: "data_sources",
    label: "Fuentes de Datos",
    description: "Catálogo de proveedores NBA/CDN/ESPN y verificación de integridad",
    groupId: "system_security",
  },
  {
    id: "security",
    label: "Seguridad y API",
    description: "Contraseña Admin, límites de tráfico, circuit breakers y telemetría",
    groupId: "system_security",
  },
] as const;

export const DEFAULT_ADMIN_MENU_ORDER: readonly AdminZoneSection[] =
  ADMIN_MENU_CATALOG.map((item) => item.id);

export const ADMIN_MENU_ITEM_BY_ID: Record<AdminZoneSection, AdminMenuItemMeta> =
  ADMIN_MENU_CATALOG.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<AdminZoneSection, AdminMenuItemMeta>
  );

const VALID_ADMIN_SECTION_SET = new Set<string>(DEFAULT_ADMIN_MENU_ORDER);

export const DEFAULT_ADMIN_MENU_ORDER_CONFIG: AdminMenuOrderConfig = {
  order: [...DEFAULT_ADMIN_MENU_ORDER],
  updatedAt: 0,
};

export function isValidAdminZoneSection(value: unknown): value is AdminZoneSection {
  return typeof value === "string" && VALID_ADMIN_SECTION_SET.has(value);
}

/**
 * Guarantees every valid AdminZoneSection appears exactly once, preserving
 * user-chosen positions and appending any newly added sections in their
 * canonical similarity order.
 */
export function normalizeAdminMenuOrder(rawOrder: unknown): AdminZoneSection[] {
  const seen = new Set<AdminZoneSection>();
  const normalized: AdminZoneSection[] = [];

  if (Array.isArray(rawOrder)) {
    for (const item of rawOrder) {
      if (isValidAdminZoneSection(item) && !seen.has(item)) {
        seen.add(item);
        normalized.push(item);
      }
    }
  }

  for (const fallbackId of DEFAULT_ADMIN_MENU_ORDER) {
    if (!seen.has(fallbackId)) {
      seen.add(fallbackId);
      normalized.push(fallbackId);
    }
  }

  return normalized;
}

export function normalizeAdminMenuOrderConfig(raw: unknown): AdminMenuOrderConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { order: [...DEFAULT_ADMIN_MENU_ORDER], updatedAt: 0 };
  }
  const obj = raw as Record<string, unknown>;
  return {
    order: normalizeAdminMenuOrder(obj.order),
    updatedAt: typeof obj.updatedAt === "number" && Number.isFinite(obj.updatedAt) ? obj.updatedAt : 0,
  };
}

export function isDefaultAdminMenuOrder(order: readonly AdminZoneSection[]): boolean {
  if (order.length !== DEFAULT_ADMIN_MENU_ORDER.length) return false;
  for (let i = 0; i < DEFAULT_ADMIN_MENU_ORDER.length; i++) {
    if (order[i] !== DEFAULT_ADMIN_MENU_ORDER[i]) return false;
  }
  return true;
}

export function reorderAdminMenuList(
  list: readonly AdminZoneSection[],
  fromId: AdminZoneSection,
  toId: AdminZoneSection
): AdminZoneSection[] {
  if (fromId === toId) return [...list];
  const next = [...list];
  const fromIdx = next.indexOf(fromId);
  const toIdx = next.indexOf(toId);
  if (fromIdx < 0 || toIdx < 0) return next;
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function moveAdminMenuItemByOffset(
  list: readonly AdminZoneSection[],
  id: AdminZoneSection,
  delta: -1 | 1
): AdminZoneSection[] {
  const idx = list.indexOf(id);
  const target = idx + delta;
  if (idx < 0 || target < 0 || target >= list.length) return [...list];
  const next = [...list];
  const [moved] = next.splice(idx, 1);
  next.splice(target, 0, moved);
  return next;
}

const LOCAL_STORAGE_KEY = "radarnba_admin_menu_order_v1";

export function readLocalAdminMenuOrder(): AdminMenuOrderConfig {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return { order: [...DEFAULT_ADMIN_MENU_ORDER], updatedAt: 0 };
    }
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return { order: [...DEFAULT_ADMIN_MENU_ORDER], updatedAt: 0 };
    return normalizeAdminMenuOrderConfig(JSON.parse(raw));
  } catch {
    return { order: [...DEFAULT_ADMIN_MENU_ORDER], updatedAt: 0 };
  }
}

export function writeLocalAdminMenuOrder(config: AdminMenuOrderConfig): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}
