import type { ActiveSection } from '../types/nba';
import {
  DEFAULT_STAT_FILTER,
  FILTERABLE_METRIC_CATEGORIES,
  type UnifiedTableFiltersState,
} from './entityFilters';

export const RECENT_SECTIONS_STORAGE_KEY = 'radarnba_recent_sections_v1';
export const HOME_LAYOUT_MODE_STORAGE_KEY = 'radarnba_home_layout_override_v2';
export const HOME_LAYOUT_CHANGE_EVENT = 'radarnba:home-layout-change';
export const SIDEBAR_COLLAPSED_GROUPS_KEY = 'radarnba_sidebar_collapsed_groups_v1';

export type HomeLayoutMode = 'stacked' | 'tabs';
export type HomeBlockTabId = 'pulse' | 'streaks' | 'extremes' | 'teams' | 'injuries';

export const MAX_RECENT_SECTIONS = 5;

const EXCLUDED_FROM_RECENTS = new Set<ActiveSection>(['fantasy_espn']);

export function recordRecentSection(
  section: ActiveSection,
  previous: ActiveSection[],
  maxItems = MAX_RECENT_SECTIONS
): ActiveSection[] {
  if (EXCLUDED_FROM_RECENTS.has(section)) {
    return previous;
  }
  const next = [section, ...previous.filter((id) => id !== section && !EXCLUDED_FROM_RECENTS.has(id))];
  return next.slice(0, Math.max(1, maxItems));
}

export function filterAvailableRecentSections(
  recent: ActiveSection[],
  availableIds: Set<ActiveSection>,
  excludeSection?: ActiveSection,
  limit = 4
): ActiveSection[] {
  return recent
    .filter(
      (id) =>
        availableIds.has(id) &&
        !EXCLUDED_FROM_RECENTS.has(id) &&
        (!excludeSection || id !== excludeSection)
    )
    .slice(0, limit);
}

export function readRecentSections(): ActiveSection[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SECTIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is ActiveSection => typeof item === 'string' && item.length > 0)
      .slice(0, MAX_RECENT_SECTIONS);
  } catch {
    return [];
  }
}

export function persistRecentSections(list: ActiveSection[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      RECENT_SECTIONS_STORAGE_KEY,
      JSON.stringify(list.slice(0, MAX_RECENT_SECTIONS))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function readUserHomeLayoutOverride(): HomeLayoutMode | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(HOME_LAYOUT_MODE_STORAGE_KEY);
    if (raw === 'stacked' || raw === 'tabs') return raw;
    return null;
  } catch {
    return null;
  }
}

export function persistUserHomeLayoutOverride(mode: HomeLayoutMode | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (mode === null) {
      window.localStorage.removeItem(HOME_LAYOUT_MODE_STORAGE_KEY);
    } else {
      window.localStorage.setItem(HOME_LAYOUT_MODE_STORAGE_KEY, mode);
    }
    window.dispatchEvent(
      new CustomEvent(HOME_LAYOUT_CHANGE_EVENT, { detail: mode })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function resolveEffectiveHomeLayout(
  adminDefault: HomeLayoutMode,
  allowUserSwitch: boolean,
  userOverride: HomeLayoutMode | null
): HomeLayoutMode {
  if (!allowUserSwitch) return adminDefault;
  return userOverride ?? adminDefault;
}

export function readCollapsedSidebarGroups(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SIDEBAR_COLLAPSED_GROUPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string');
  } catch {
    return [];
  }
}

export function persistCollapsedSidebarGroups(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SIDEBAR_COLLAPSED_GROUPS_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}

export interface ActiveUnifiedFilterChip {
  key: string;
  label: string;
  clear: (prev: UnifiedTableFiltersState) => UnifiedTableFiltersState;
}

const METRIC_LABEL_BY_ID = new Map<string, string>(
  FILTERABLE_METRIC_CATEGORIES.flatMap((cat) =>
    cat.metrics.map((m) => [m.id, m.label] as const)
  )
);

function shortMetricChipLabel(metricId: string): string {
  const full = METRIC_LABEL_BY_ID.get(metricId) || metricId;
  return full.length > 22 ? `${full.slice(0, 21).trimEnd()}…` : full;
}

export function buildActiveUnifiedFilterChips(
  filters: UnifiedTableFiltersState,
  scope: 'player' | 'team' | 'lineup' | 'mixed' = 'player'
): ActiveUnifiedFilterChip[] {
  const chips: ActiveUnifiedFilterChip[] = [];

  if (filters.conference !== 'all') {
    chips.push({
      key: 'conference',
      label: `Conf: ${filters.conference}`,
      clear: (prev) => ({ ...prev, conference: 'all' }),
    });
  }

  if (filters.division !== 'all') {
    chips.push({
      key: 'division',
      label: `Div: ${filters.division}`,
      clear: (prev) => ({ ...prev, division: 'all' }),
    });
  }

  if (filters.team !== 'all') {
    chips.push({
      key: 'team',
      label: `Eq: ${filters.team}`,
      clear: (prev) => ({ ...prev, team: 'all' }),
    });
  }

  if (scope !== 'team' && scope !== 'lineup') {
    if (filters.position !== 'all') {
      chips.push({
        key: 'position',
        label: `Pos: ${filters.position}`,
        clear: (prev) => ({ ...prev, position: 'all' }),
      });
    }
    if (filters.country !== 'all') {
      chips.push({
        key: 'country',
        label: `País: ${filters.country}`,
        clear: (prev) => ({ ...prev, country: 'all' }),
      });
    }
    if (filters.birthYear !== 'all') {
      chips.push({
        key: 'birthYear',
        label: `Nac: ${filters.birthYear}`,
        clear: (prev) => ({ ...prev, birthYear: 'all' }),
      });
    }
  }

  if (filters.minGp !== '' && filters.minGp !== 'all' && Number(filters.minGp) > 0) {
    chips.push({
      key: 'minGp',
      label: `PJ ≥ ${filters.minGp}`,
      clear: (prev) => ({ ...prev, minGp: '' }),
    });
  }

  if (
    scope !== 'team' &&
    filters.minMinutes !== '' &&
    filters.minMinutes !== 'all' &&
    Number(filters.minMinutes) > 0
  ) {
    chips.push({
      key: 'minMinutes',
      label: `MIN ≥ ${filters.minMinutes}`,
      clear: (prev) => ({ ...prev, minMinutes: '' }),
    });
  }

  if (
    filters.statFilter1 &&
    filters.statFilter1.metric !== 'all' &&
    filters.statFilter1.value !== '' &&
    !Number.isNaN(Number(filters.statFilter1.value))
  ) {
    const op = filters.statFilter1.operator === 'lte' ? '≤' : '≥';
    chips.push({
      key: 'statFilter1',
      label: `${shortMetricChipLabel(filters.statFilter1.metric)} ${op} ${filters.statFilter1.value}`,
      clear: (prev) => ({ ...prev, statFilter1: { ...DEFAULT_STAT_FILTER } }),
    });
  }

  if (
    filters.statFilter2 &&
    filters.statFilter2.metric !== 'all' &&
    filters.statFilter2.value !== '' &&
    !Number.isNaN(Number(filters.statFilter2.value))
  ) {
    const op = filters.statFilter2.operator === 'lte' ? '≤' : '≥';
    chips.push({
      key: 'statFilter2',
      label: `${shortMetricChipLabel(filters.statFilter2.metric)} ${op} ${filters.statFilter2.value}`,
      clear: (prev) => ({ ...prev, statFilter2: { ...DEFAULT_STAT_FILTER } }),
    });
  }

  return chips;
}
