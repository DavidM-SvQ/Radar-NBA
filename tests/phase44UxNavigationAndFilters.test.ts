import { describe, expect, it } from 'vitest';
import type { ActiveSection } from '../src/types/nba';
import {
  DEFAULT_UNIFIED_FILTERS,
  type UnifiedTableFiltersState,
} from '../src/utils/entityFilters';
import {
  buildActiveUnifiedFilterChips,
  filterAvailableRecentSections,
  recordRecentSection,
  resolveEffectiveHomeLayout,
} from '../src/utils/navigationUxPrefs';
import { normalizeDailySummaryConfig } from '../src/utils/dailySummaryConfig';

describe('Fase 44 — Navegación simplificada, vistas recientes y chips de filtro', () => {
  it('recordRecentSection deduplica, mantiene el orden más reciente y excluye zona Admin', () => {
    let list: ActiveSection[] = [];
    list = recordRecentSection('home', list);
    list = recordRecentSection('gameday', list);
    list = recordRecentSection('contracts', list);
    list = recordRecentSection('fantasy_espn', list);
    list = recordRecentSection('gameday', list);

    expect(list).toEqual(['gameday', 'contracts', 'home']);
  });

  it('recordRecentSection respeta el límite máximo configurado', () => {
    const sections: ActiveSection[] = [
      'home',
      'gameday',
      'players',
      'contracts',
      'duel',
      'standings',
      'teams',
    ];
    let list: ActiveSection[] = [];
    for (const s of sections) {
      list = recordRecentSection(s, list, 4);
    }
    expect(list).toHaveLength(4);
    expect(list).toEqual(['teams', 'standings', 'duel', 'contracts']);
  });

  it('filterAvailableRecentSections filtra secciones ocultas y excluye la vista activa', () => {
    const recent: ActiveSection[] = ['contracts', 'duel', 'players', 'news', 'home'];
    const available = new Set<ActiveSection>(['contracts', 'players', 'home']);
    const visible = filterAvailableRecentSections(recent, available, 'contracts', 3);

    expect(visible).toEqual(['players', 'home']);
  });

  it('buildActiveUnifiedFilterChips genera chips limpiables de forma inmutable por cada filtro activo', () => {
    const filters: UnifiedTableFiltersState = {
      ...DEFAULT_UNIFIED_FILTERS,
      conference: 'Oeste',
      team: 'DEN',
      position: 'C',
      minGp: 20,
      minMinutes: 28,
      statFilter1: { metric: 'tsPct', operator: 'gte', value: 60 },
      statFilter2: { metric: 'ptsAvg', operator: 'lte', value: 30 },
    };

    const chips = buildActiveUnifiedFilterChips(filters, 'player');
    expect(chips.map((c) => c.key)).toEqual([
      'conference',
      'team',
      'position',
      'minGp',
      'minMinutes',
      'statFilter1',
      'statFilter2',
    ]);

    const teamChip = chips.find((c) => c.key === 'team')!;
    const afterClearTeam = teamChip.clear(filters);
    expect(afterClearTeam.team).toBe('all');
    expect(afterClearTeam.conference).toBe('Oeste');
    expect(filters.team).toBe('DEN');

    const stat1Chip = chips.find((c) => c.key === 'statFilter1')!;
    const afterClearStat1 = stat1Chip.clear(filters);
    expect(afterClearStat1.statFilter1.metric).toBe('all');
    expect(afterClearStat1.statFilter2.metric).toBe('ptsAvg');
  });

  it('buildActiveUnifiedFilterChips omite filtros exclusivos de jugador en scope team', () => {
    const filters: UnifiedTableFiltersState = {
      ...DEFAULT_UNIFIED_FILTERS,
      conference: 'Este',
      position: 'G',
      minMinutes: 25,
      minGp: 15,
    };

    const chips = buildActiveUnifiedFilterChips(filters, 'team');
    expect(chips.map((c) => c.key)).toEqual(['conference', 'minGp']);
  });

  it('normalizeDailySummaryConfig usa Vista completa como portada preferente y permite cambiarla en Admin', () => {
    const defaults = normalizeDailySummaryConfig({});
    expect(defaults.defaultHomeLayout).toBe('stacked');
    expect(defaults.allowUserHomeLayoutSwitch).toBe(true);

    const custom = normalizeDailySummaryConfig({
      defaultHomeLayout: 'tabs',
      allowUserHomeLayoutSwitch: false,
    });
    expect(custom.defaultHomeLayout).toBe('tabs');
    expect(custom.allowUserHomeLayoutSwitch).toBe(false);
  });

  it('resolveEffectiveHomeLayout respeta la preferencia de usuario solo cuando Admin lo permite', () => {
    expect(resolveEffectiveHomeLayout('stacked', true, null)).toBe('stacked');
    expect(resolveEffectiveHomeLayout('stacked', true, 'tabs')).toBe('tabs');
    expect(resolveEffectiveHomeLayout('tabs', true, 'stacked')).toBe('stacked');
    expect(resolveEffectiveHomeLayout('stacked', false, 'tabs')).toBe('stacked');
    expect(resolveEffectiveHomeLayout('tabs', false, 'stacked')).toBe('tabs');
  });
});

