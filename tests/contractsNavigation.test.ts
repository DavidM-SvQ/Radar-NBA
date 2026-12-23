import { describe, expect, it } from 'vitest';
import {
  buildVisibleContractsPrimaryBlocks,
  getContractsPrimaryBlock,
  isPayrollCbaSubTab,
  resolveContractsBlockTargetTab,
  type ResolvedContractsSubmenuItem,
} from '../src/utils/contractsNavigation';

const FULL_SUBMENUS: ResolvedContractsSubmenuItem[] = [
  { id: 'transactions', label: 'Centro de Fichajes' },
  { id: 'sheets', label: 'Nóminas y Cap Sheets' },
  { id: 'tpe', label: 'Trade Exceptions' },
  { id: 'trademachine', label: 'Trade Machine' },
  { id: 'guide', label: 'Guía CBA y Aprons' },
];

describe('contractsNavigation 3-block grouping', () => {
  it('maps each legacy submenu tab to its primary block', () => {
    expect(getContractsPrimaryBlock('transactions')).toBe('transactions');
    expect(getContractsPrimaryBlock('sheets')).toBe('payroll_cba');
    expect(getContractsPrimaryBlock('tpe')).toBe('payroll_cba');
    expect(getContractsPrimaryBlock('guide')).toBe('payroll_cba');
    expect(getContractsPrimaryBlock('trademachine')).toBe('trademachine');

    expect(isPayrollCbaSubTab('sheets')).toBe(true);
    expect(isPayrollCbaSubTab('tpe')).toBe(true);
    expect(isPayrollCbaSubTab('guide')).toBe(true);
    expect(isPayrollCbaSubTab('transactions')).toBe(false);
    expect(isPayrollCbaSubTab('trademachine')).toBe(false);
  });

  it('reduces the 5 default submenus into 3 clear primary blocks with grouped sub-navigation', () => {
    const blocks = buildVisibleContractsPrimaryBlocks(FULL_SUBMENUS);
    expect(blocks.map((b) => b.id)).toEqual([
      'transactions',
      'payroll_cba',
      'trademachine',
    ]);
    expect(blocks[0].label).toBe('Centro de Fichajes');
    expect(blocks[0].subTabs).toHaveLength(1);

    expect(blocks[1].label).toBe('Nóminas y CBA');
    expect(blocks[1].tabIds).toEqual(['sheets', 'tpe', 'guide']);
    expect(blocks[1].defaultSubTabId).toBe('sheets');

    expect(blocks[2].label).toBe('Trade Machine');
    expect(blocks[2].subTabs).toHaveLength(1);
  });

  it('preserves Admin-configured hiding, renaming, and custom ordering', () => {
    const adminSubset: ResolvedContractsSubmenuItem[] = [
      { id: 'trademachine', label: 'Simulador CBA' },
      { id: 'tpe', label: 'Excepciones TPE' },
      { id: 'guide', label: 'Reglas CBA' },
    ];
    const blocks = buildVisibleContractsPrimaryBlocks(adminSubset);

    expect(blocks.map((b) => b.id)).toEqual(['trademachine', 'payroll_cba']);
    expect(blocks[0].label).toBe('Simulador CBA');
    expect(blocks[1].label).toBe('Nóminas y CBA');
    expect(blocks[1].tabIds).toEqual(['tpe', 'guide']);
    expect(blocks[1].defaultSubTabId).toBe('tpe');
  });

  it('uses the single sub-tab label when Admin hides the other 2 Payroll/CBA sub-tabs', () => {
    const onlySheets: ResolvedContractsSubmenuItem[] = [
      { id: 'transactions', label: 'Mercado' },
      { id: 'sheets', label: 'Solo Nóminas' },
    ];
    const blocks = buildVisibleContractsPrimaryBlocks(onlySheets);
    expect(blocks).toHaveLength(2);
    expect(blocks[1].id).toBe('payroll_cba');
    expect(blocks[1].label).toBe('Solo Nóminas');
    expect(blocks[1].subTabs).toHaveLength(1);
  });

  it('restores last-used Payroll & CBA sub-tab when returning to that block if still visible', () => {
    const blocks = buildVisibleContractsPrimaryBlocks(FULL_SUBMENUS);
    const payrollBlock = blocks.find((b) => b.id === 'payroll_cba')!;

    expect(resolveContractsBlockTargetTab(payrollBlock, 'tpe')).toBe('tpe');
    expect(resolveContractsBlockTargetTab(payrollBlock, 'guide')).toBe('guide');

    const withoutTpe = buildVisibleContractsPrimaryBlocks(
      FULL_SUBMENUS.filter((s) => s.id !== 'tpe')
    ).find((b) => b.id === 'payroll_cba')!;

    expect(resolveContractsBlockTargetTab(withoutTpe, 'tpe')).toBe('sheets');
  });
});
