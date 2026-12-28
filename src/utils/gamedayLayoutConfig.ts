export type GamedaySectionId =
  | 'kpi_pulse'
  | 'chronicle'
  | 'ideal_five'
  | 'alerts_table'
  | 'matchups'
  | 'performance_table'
  | 'king_and_potato'
  | 'next_day_previews';

export const DEFAULT_GAMEDAY_SECTION_ORDER: GamedaySectionId[] = [
  'kpi_pulse',
  'chronicle',
  'ideal_five',
  'alerts_table',
  'matchups',
  'performance_table',
  'king_and_potato',
  'next_day_previews',
];

export const GAMEDAY_SECTION_CATALOG: ReadonlyArray<{
  id: GamedaySectionId;
  label: string;
  shortDesc: string;
  supportsNumbering: boolean;
}> = [
  {
    id: 'kpi_pulse',
    label: 'Resumen KPI de la Jornada',
    shortDesc: 'Tira superior con Pulso de la jornada, MVP, Mayor Explosión y Golpe en la Mesa.',
    supportsNumbering: false,
  },
  {
    id: 'chronicle',
    label: 'Crónica Global y Scouting',
    shortDesc: 'Crónica periodística plegable con Radar Táctico, Pizarras, Hitos, Voces y Claves.',
    supportsNumbering: false,
  },
  {
    id: 'ideal_five',
    label: 'Quinteto Ideal de la Noche',
    shortDesc: 'Top 5 de valoración integral Game Score de la fecha seleccionada.',
    supportsNumbering: true,
  },
  {
    id: 'alerts_table',
    label: 'Hitos, Récords y Alertas (incluye Rachas)',
    shortDesc: 'Tabla unificada de récords, actuaciones destacadas, hitos acumulados/inminentes y rachas.',
    supportsNumbering: true,
  },
  {
    id: 'matchups',
    label: 'Radiografía de los Partidos',
    shortDesc: 'Tarjetas de resultados con factores clave, mejores jugadores y acceso al acta completa.',
    supportsNumbering: true,
  },
  {
    id: 'performance_table',
    label: 'Rendimiento y Rotación vs Media 25 PJ',
    shortDesc: 'Tabla unificada con Explosiones (▲), Batacazos (▼) y Picos de Minutos/Rol.',
    supportsNumbering: true,
  },
  {
    id: 'king_and_potato',
    label: 'Rey de la Pista y Patata Caliente',
    shortDesc: 'Seguimiento lineal del mejor y peor equipo de la temporada, días en posesión, historial y próximo duelo.',
    supportsNumbering: true,
  },
  {
    id: 'next_day_previews',
    label: 'Próxima jornada - Previas tácticas',
    shortDesc: 'Cruces programados del próximo día NBA con Four Factors, bajas y Termómetro de Favorito.',
    supportsNumbering: true,
  },
];

export const GAMEDAY_SECTION_META: Record<
  GamedaySectionId,
  (typeof GAMEDAY_SECTION_CATALOG)[number]
> = GAMEDAY_SECTION_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<GamedaySectionId, (typeof GAMEDAY_SECTION_CATALOG)[number]>
);

const GAMEDAY_SECTION_SET = new Set<GamedaySectionId>(DEFAULT_GAMEDAY_SECTION_ORDER);

export function normalizeGamedaySectionOrder(raw: unknown): GamedaySectionId[] {
  const out: GamedaySectionId[] = [];
  const seen = new Set<GamedaySectionId>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && GAMEDAY_SECTION_SET.has(item as GamedaySectionId)) {
        const id = item as GamedaySectionId;
        if (!seen.has(id)) {
          seen.add(id);
          out.push(id);
        }
      }
    }
  }
  for (const fallbackId of DEFAULT_GAMEDAY_SECTION_ORDER) {
    if (!seen.has(fallbackId)) {
      seen.add(fallbackId);
      if (fallbackId === 'king_and_potato') {
        const previewsIdx = out.indexOf('next_day_previews');
        if (previewsIdx !== -1) {
          out.splice(previewsIdx, 0, fallbackId);
          continue;
        }
      }
      out.push(fallbackId);
    }
  }
  return out;
}

export function normalizeGamedayHiddenSections(
  raw: unknown,
  order: GamedaySectionId[] = DEFAULT_GAMEDAY_SECTION_ORDER
): GamedaySectionId[] {
  const out: GamedaySectionId[] = [];
  const seen = new Set<GamedaySectionId>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && GAMEDAY_SECTION_SET.has(item as GamedaySectionId)) {
        const id = item as GamedaySectionId;
        if (!seen.has(id)) {
          seen.add(id);
          out.push(id);
        }
      }
    }
  }
  // Never allow hiding all sections simultaneously (at least 1 must stay visible)
  if (out.length >= DEFAULT_GAMEDAY_SECTION_ORDER.length) {
    const keepVisible = order[0] || DEFAULT_GAMEDAY_SECTION_ORDER[0];
    return out.filter((id) => id !== keepVisible);
  }
  return out;
}

export interface GamedayLayoutConfigValues {
  sectionOrder: GamedaySectionId[];
  hiddenSections: GamedaySectionId[];
}

export interface GamedayLayoutConfig extends GamedayLayoutConfigValues {
  updatedAt: number;
}

export const DEFAULT_GAMEDAY_LAYOUT_CONFIG_VALUES: GamedayLayoutConfigValues = {
  sectionOrder: [...DEFAULT_GAMEDAY_SECTION_ORDER],
  hiddenSections: [],
};

export const DEFAULT_GAMEDAY_LAYOUT_CONFIG: GamedayLayoutConfig = {
  ...DEFAULT_GAMEDAY_LAYOUT_CONFIG_VALUES,
  updatedAt: 0,
};

const GAMEDAY_LAYOUT_STORAGE_KEY = 'radarnba_gameday_layout_config_v1';

export function normalizeGamedayLayoutConfig(raw: unknown): GamedayLayoutConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const sectionOrder = normalizeGamedaySectionOrder(obj.sectionOrder);
  const hiddenSections = normalizeGamedayHiddenSections(obj.hiddenSections, sectionOrder);
  const updatedAtRaw = Number(obj.updatedAt);

  return {
    sectionOrder,
    hiddenSections,
    updatedAt: Number.isFinite(updatedAtRaw) && updatedAtRaw > 0 ? updatedAtRaw : 0,
  };
}

export function readLocalGamedayLayoutConfig(): GamedayLayoutConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(GAMEDAY_LAYOUT_STORAGE_KEY);
    if (!raw) return null;
    return normalizeGamedayLayoutConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeLocalGamedayLayoutConfig(config: GamedayLayoutConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GAMEDAY_LAYOUT_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore localStorage quota/private mode errors
  }
}
