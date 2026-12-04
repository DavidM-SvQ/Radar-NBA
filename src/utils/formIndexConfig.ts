export interface FormIndexConfigValues {
  // Ponderaciones de los 3 pilares (deben sumar 100%)
  levelWeightPct: number;
  surgeWeightPct: number;
  consistencyWeightPct: number;

  // Baremos mínimos (escala 0–100) en orden estrictamente descendente
  hotMin: number;
  strongMin: number;
  risingMin: number;
  steadyMin: number;

  // Etiquetas visibles de los 5 niveles + bajas/inactivos
  hotLabel: string;
  strongLabel: string;
  risingLabel: string;
  steadyLabel: string;
  slumpLabel: string;
  unavailableLabel: string;

  // Reglas del filtro automático de bajas e inactividad
  maxMissedTeamGames: number;
  maxDaysInactive: number;
  minMinutesFloor: number;
}

export interface FormIndexConfig extends FormIndexConfigValues {
  updatedAt: number;
}

export const FORM_INDEX_CONFIG_BOUNDS = {
  levelWeightPct: { min: 10, max: 80 },
  surgeWeightPct: { min: 10, max: 80 },
  consistencyWeightPct: { min: 5, max: 60 },
  hotMin: { min: 65, max: 98 },
  strongMin: { min: 50, max: 90 },
  risingMin: { min: 35, max: 80 },
  steadyMin: { min: 15, max: 65 },
  maxMissedTeamGames: { min: 1, max: 15 },
  maxDaysInactive: { min: 3, max: 45 },
  minMinutesFloor: { min: 5, max: 32 },
} as const;

export const DEFAULT_FORM_INDEX_CONFIG_VALUES: FormIndexConfigValues = {
  levelWeightPct: 45,
  surgeWeightPct: 35,
  consistencyWeightPct: 20,

  hotMin: 80,
  strongMin: 67,
  risingMin: 56,
  steadyMin: 43,

  hotLabel: 'En llamas',
  strongLabel: 'Muy en forma',
  risingLabel: 'Al alza',
  steadyLabel: 'Estable',
  slumpLabel: 'En bache',
  unavailableLabel: 'Inactivo / Baja',

  maxMissedTeamGames: 2,
  maxDaysInactive: 10,
  minMinutesFloor: 15,
};

export const DEFAULT_FORM_INDEX_CONFIG: FormIndexConfig = {
  ...DEFAULT_FORM_INDEX_CONFIG_VALUES,
  updatedAt: 0,
};

const FORM_INDEX_STORAGE_KEY = 'radarnba_form_index_config_v1';

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function sanitizeLabel(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().slice(0, 32);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function normalizeFormIndexConfig(raw: unknown): FormIndexConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  let levelWeightPct = clampInt(
    obj.levelWeightPct,
    DEFAULT_FORM_INDEX_CONFIG_VALUES.levelWeightPct,
    FORM_INDEX_CONFIG_BOUNDS.levelWeightPct.min,
    FORM_INDEX_CONFIG_BOUNDS.levelWeightPct.max
  );
  let surgeWeightPct = clampInt(
    obj.surgeWeightPct,
    DEFAULT_FORM_INDEX_CONFIG_VALUES.surgeWeightPct,
    FORM_INDEX_CONFIG_BOUNDS.surgeWeightPct.min,
    FORM_INDEX_CONFIG_BOUNDS.surgeWeightPct.max
  );
  let consistencyWeightPct = clampInt(
    obj.consistencyWeightPct,
    DEFAULT_FORM_INDEX_CONFIG_VALUES.consistencyWeightPct,
    FORM_INDEX_CONFIG_BOUNDS.consistencyWeightPct.min,
    FORM_INDEX_CONFIG_BOUNDS.consistencyWeightPct.max
  );

  const weightSum = levelWeightPct + surgeWeightPct + consistencyWeightPct;
  if (weightSum !== 100 && weightSum > 0) {
    levelWeightPct = Math.round((levelWeightPct / weightSum) * 100);
    surgeWeightPct = Math.round((surgeWeightPct / weightSum) * 100);
    consistencyWeightPct = Math.max(5, 100 - levelWeightPct - surgeWeightPct);
  } else if (weightSum <= 0) {
    levelWeightPct = DEFAULT_FORM_INDEX_CONFIG_VALUES.levelWeightPct;
    surgeWeightPct = DEFAULT_FORM_INDEX_CONFIG_VALUES.surgeWeightPct;
    consistencyWeightPct = DEFAULT_FORM_INDEX_CONFIG_VALUES.consistencyWeightPct;
  }

  let hotMin = clampInt(
    obj.hotMin,
    DEFAULT_FORM_INDEX_CONFIG_VALUES.hotMin,
    FORM_INDEX_CONFIG_BOUNDS.hotMin.min,
    FORM_INDEX_CONFIG_BOUNDS.hotMin.max
  );
  let strongMin = clampInt(
    obj.strongMin,
    DEFAULT_FORM_INDEX_CONFIG_VALUES.strongMin,
    FORM_INDEX_CONFIG_BOUNDS.strongMin.min,
    FORM_INDEX_CONFIG_BOUNDS.strongMin.max
  );
  let risingMin = clampInt(
    obj.risingMin,
    DEFAULT_FORM_INDEX_CONFIG_VALUES.risingMin,
    FORM_INDEX_CONFIG_BOUNDS.risingMin.min,
    FORM_INDEX_CONFIG_BOUNDS.risingMin.max
  );
  let steadyMin = clampInt(
    obj.steadyMin,
    DEFAULT_FORM_INDEX_CONFIG_VALUES.steadyMin,
    FORM_INDEX_CONFIG_BOUNDS.steadyMin.min,
    FORM_INDEX_CONFIG_BOUNDS.steadyMin.max
  );

  // Enforce strict descending order with at least 2 points separation
  if (strongMin >= hotMin - 1) strongMin = Math.max(FORM_INDEX_CONFIG_BOUNDS.strongMin.min, hotMin - 2);
  if (risingMin >= strongMin - 1) risingMin = Math.max(FORM_INDEX_CONFIG_BOUNDS.risingMin.min, strongMin - 2);
  if (steadyMin >= risingMin - 1) steadyMin = Math.max(FORM_INDEX_CONFIG_BOUNDS.steadyMin.min, risingMin - 2);
  if (hotMin <= strongMin) hotMin = Math.min(98, strongMin + 2);

  const updatedAtRaw = Number(obj.updatedAt);

  return {
    levelWeightPct,
    surgeWeightPct,
    consistencyWeightPct,
    hotMin,
    strongMin,
    risingMin,
    steadyMin,
    hotLabel: sanitizeLabel(obj.hotLabel, DEFAULT_FORM_INDEX_CONFIG_VALUES.hotLabel),
    strongLabel: sanitizeLabel(obj.strongLabel, DEFAULT_FORM_INDEX_CONFIG_VALUES.strongLabel),
    risingLabel: sanitizeLabel(obj.risingLabel, DEFAULT_FORM_INDEX_CONFIG_VALUES.risingLabel),
    steadyLabel: sanitizeLabel(obj.steadyLabel, DEFAULT_FORM_INDEX_CONFIG_VALUES.steadyLabel),
    slumpLabel: sanitizeLabel(obj.slumpLabel, DEFAULT_FORM_INDEX_CONFIG_VALUES.slumpLabel),
    unavailableLabel: sanitizeLabel(
      obj.unavailableLabel,
      DEFAULT_FORM_INDEX_CONFIG_VALUES.unavailableLabel
    ),
    maxMissedTeamGames: clampInt(
      obj.maxMissedTeamGames,
      DEFAULT_FORM_INDEX_CONFIG_VALUES.maxMissedTeamGames,
      FORM_INDEX_CONFIG_BOUNDS.maxMissedTeamGames.min,
      FORM_INDEX_CONFIG_BOUNDS.maxMissedTeamGames.max
    ),
    maxDaysInactive: clampInt(
      obj.maxDaysInactive,
      DEFAULT_FORM_INDEX_CONFIG_VALUES.maxDaysInactive,
      FORM_INDEX_CONFIG_BOUNDS.maxDaysInactive.min,
      FORM_INDEX_CONFIG_BOUNDS.maxDaysInactive.max
    ),
    minMinutesFloor: clampInt(
      obj.minMinutesFloor,
      DEFAULT_FORM_INDEX_CONFIG_VALUES.minMinutesFloor,
      FORM_INDEX_CONFIG_BOUNDS.minMinutesFloor.min,
      FORM_INDEX_CONFIG_BOUNDS.minMinutesFloor.max
    ),
    updatedAt: Number.isFinite(updatedAtRaw) && updatedAtRaw > 0 ? updatedAtRaw : 0,
  };
}

export function readLocalFormIndexConfig(): FormIndexConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(FORM_INDEX_STORAGE_KEY);
    if (!raw) return null;
    return normalizeFormIndexConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeLocalFormIndexConfig(config: FormIndexConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FORM_INDEX_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota/private mode errors
  }
}
