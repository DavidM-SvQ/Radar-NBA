import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SIDEBAR_MENU_CONFIG,
  SECTION_SUBMENUS_CATALOG,
  getSectionDisplayLabel,
  isSectionHiddenInMenu,
  normalizeSidebarMenuConfig,
  resolveSectionSubmenus,
} from '../src/utils/sidebarMenuConfig';
import { sidebarMenuConfigBodySchema } from '../src/server/validationSchemas';

describe('sidebarMenuConfig — apartados, nombres y submenús configurables', () => {
  it('defines the exact requested default order and clean labels for Contratos y Trade Machine', () => {
    const contractsSubmenus = SECTION_SUBMENUS_CATALOG.contracts || [];
    expect(contractsSubmenus.map((item) => item.id)).toEqual([
      'transactions',
      'sheets',
      'tpe',
      'trademachine',
      'guide',
    ]);
    expect(contractsSubmenus.map((item) => item.defaultLabel)).toEqual([
      'Centro de Fichajes',
      'Nóminas y Cap Sheets',
      'Trade Exceptions',
      'Trade Machine',
      'Guía CBA y Aprons',
    ]);
    // Must not contain team count in the Cap Sheets title
    expect(contractsSubmenus[1].defaultLabel).not.toContain('30');
  });

  it('normalizes section hiding, never allows hiding home, and allows hiding news', () => {
    const normalized = normalizeSidebarMenuConfig({
      groups: DEFAULT_SIDEBAR_MENU_CONFIG.groups,
      hiddenIds: ['home', 'news', 'nonexistent_section'],
    });

    expect(normalized.hiddenIds).toEqual(['news']);
    expect(isSectionHiddenInMenu(normalized, 'home')).toBe(false);
    expect(isSectionHiddenInMenu(normalized, 'news')).toBe(true);
    expect(isSectionHiddenInMenu(normalized, 'contracts')).toBe(false);
  });

  it('sanitizes custom section and submenu labels, stripping control chars and capping length at 48', () => {
    const longDirtyTitle = `  Mercado\u0000\u0007   NBA   ${'X'.repeat(80)}  `;
    const normalized = normalizeSidebarMenuConfig({
      groups: DEFAULT_SIDEBAR_MENU_CONFIG.groups,
      hiddenIds: [],
      sectionLabels: {
        contracts: longDirtyTitle,
        news: 'Central de Noticias', // equals default -> omitted
        unknown_sec: 'Ignored',
      },
      submenus: {
        contracts: {
          order: ['tpe', 'trademachine', 'transactions'],
          labels: {
            sheets: '  Cap\u0008   Sheets   Oficiales  ',
            tpe: 'Trade Exceptions', // equals default -> omitted
            bogus_tab: 'Nope',
          },
          hiddenIds: ['guide', 'bogus_tab'],
        },
      },
    });

    const contractsTitle = getSectionDisplayLabel(normalized, 'contracts');
    expect(contractsTitle.length).toBe(48);
    expect(contractsTitle.startsWith('Mercado NBA ')).toBe(true);
    expect(contractsTitle).not.toMatch(/[\u0000-\u001F\u007F]/);

    // Default-matching overrides are omitted
    expect(normalized.sectionLabels.news).toBeUndefined();
    expect(getSectionDisplayLabel(normalized, 'news')).toBe('Central de Noticias');

    // Missing catalog tabs are appended in catalog order for forward-compatibility
    const contractsSub = normalized.submenus.contracts!;
    expect(contractsSub.order).toEqual([
      'tpe',
      'trademachine',
      'transactions',
      'sheets',
      'guide',
    ]);
    expect(contractsSub.labels).toEqual({ sheets: 'Cap Sheets Oficiales' });
    expect(contractsSub.hiddenIds).toEqual(['guide']);
  });

  it('never hides every submenu of a section and keeps the first ordered submenu visible', () => {
    const normalized = normalizeSidebarMenuConfig({
      groups: DEFAULT_SIDEBAR_MENU_CONFIG.groups,
      hiddenIds: [],
      submenus: {
        teams: {
          order: ['leaders', 'stats'],
          labels: {},
          hiddenIds: ['leaders', 'stats'],
        },
      },
    });

    expect(normalized.submenus.teams?.hiddenIds).toEqual(['stats']);
  });

  it('resolveSectionSubmenus reorders, renames, hides tabs, and sets defaultTabId to first visible tab', () => {
    const cfg = normalizeSidebarMenuConfig({
      groups: DEFAULT_SIDEBAR_MENU_CONFIG.groups,
      hiddenIds: [],
      submenus: {
        contracts: {
          order: ['trademachine', 'tpe', 'sheets', 'transactions', 'guide'],
          labels: {
            trademachine: 'Simulador Traspasos',
            tpe: 'Excepciones TPE',
          },
          hiddenIds: ['trademachine'],
        },
      },
    });

    const resolved = resolveSectionSubmenus(cfg, 'contracts', [
      { id: 'transactions', label: 'Centro de Fichajes' },
      { id: 'sheets', label: 'Nóminas y Cap Sheets' },
      { id: 'tpe', label: 'Trade Exceptions' },
      { id: 'trademachine', label: 'Trade Machine' },
      { id: 'guide', label: 'Guía CBA y Aprons' },
    ]);

    expect(resolved.orderedItems.map((i) => i.id)).toEqual([
      'trademachine',
      'tpe',
      'sheets',
      'transactions',
      'guide',
    ]);
    expect(resolved.visibleItems.map((i) => i.id)).toEqual([
      'tpe',
      'sheets',
      'transactions',
      'guide',
    ]);
    expect(resolved.visibleItems[0].label).toBe('Excepciones TPE');
    expect(resolved.defaultTabId).toBe('tpe');
  });

  it('validates extended sidebarMenuConfig payloads with strict Zod schema', () => {
    const valid = sidebarMenuConfigBodySchema.safeParse({
      groups: [
        { id: 'today', label: 'Hoy', itemIds: ['home', 'news'] },
      ],
      hiddenIds: ['news'],
      sectionLabels: {
        contracts: 'Mercado y Salarios',
      },
      submenus: {
        contracts: {
          order: ['transactions', 'sheets', 'tpe', 'trademachine', 'guide'],
          labels: { sheets: 'Nóminas NBA' },
          hiddenIds: ['guide'],
        },
      },
    });
    expect(valid.success).toBe(true);

    const invalidOversizedLabel = sidebarMenuConfigBodySchema.safeParse({
      groups: [{ id: 'today', label: 'Hoy', itemIds: ['home'] }],
      hiddenIds: [],
      sectionLabels: {
        contracts: 'A'.repeat(120),
      },
    });
    expect(invalidOversizedLabel.success).toBe(false);
  });
});
