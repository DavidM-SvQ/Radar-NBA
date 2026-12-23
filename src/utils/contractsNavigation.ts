export type ContractsTabId =
  | 'transactions'
  | 'sheets'
  | 'tpe'
  | 'trademachine'
  | 'guide';

export type ContractsPrimaryBlockId =
  | 'transactions'
  | 'payroll_cba'
  | 'trademachine';

export type PayrollCbaSubTabId = 'sheets' | 'tpe' | 'guide';

export interface ResolvedContractsSubmenuItem {
  id: ContractsTabId;
  label: string;
}

export interface ContractsPrimaryBlockDefinition {
  id: ContractsPrimaryBlockId;
  label: string;
  tabIds: ContractsTabId[];
  defaultSubTabId: ContractsTabId;
  subTabs: ResolvedContractsSubmenuItem[];
}

export const PAYROLL_CBA_SUBTAB_IDS: readonly PayrollCbaSubTabId[] = [
  'sheets',
  'tpe',
  'guide',
] as const;

export function isPayrollCbaSubTab(
  tab: ContractsTabId
): tab is PayrollCbaSubTabId {
  return tab === 'sheets' || tab === 'tpe' || tab === 'guide';
}

export function getContractsPrimaryBlock(
  tab: ContractsTabId
): ContractsPrimaryBlockId {
  if (tab === 'transactions') return 'transactions';
  if (tab === 'trademachine') return 'trademachine';
  return 'payroll_cba';
}

export function buildVisibleContractsPrimaryBlocks(
  visibleSubmenus: ReadonlyArray<ResolvedContractsSubmenuItem>
): ContractsPrimaryBlockDefinition[] {
  const byId = new Map<ContractsTabId, ResolvedContractsSubmenuItem>();
  for (const item of visibleSubmenus) {
    byId.set(item.id, item);
  }

  const blockOrder: ContractsPrimaryBlockId[] = [];
  for (const item of visibleSubmenus) {
    const blockId = getContractsPrimaryBlock(item.id);
    if (!blockOrder.includes(blockId)) {
      blockOrder.push(blockId);
    }
  }

  const blocks: ContractsPrimaryBlockDefinition[] = [];

  for (const blockId of blockOrder) {
    if (blockId === 'transactions') {
      const txItem = byId.get('transactions');
      if (txItem) {
        blocks.push({
          id: 'transactions',
          label: txItem.label,
          tabIds: ['transactions'],
          defaultSubTabId: 'transactions',
          subTabs: [txItem],
        });
      }
      continue;
    }

    if (blockId === 'trademachine') {
      const tmItem = byId.get('trademachine');
      if (tmItem) {
        blocks.push({
          id: 'trademachine',
          label: tmItem.label,
          tabIds: ['trademachine'],
          defaultSubTabId: 'trademachine',
          subTabs: [tmItem],
        });
      }
      continue;
    }

    const subTabs = visibleSubmenus.filter((item) => isPayrollCbaSubTab(item.id));
    if (subTabs.length > 0) {
      blocks.push({
        id: 'payroll_cba',
        label: subTabs.length === 1 ? subTabs[0].label : 'Nóminas y CBA',
        tabIds: subTabs.map((s) => s.id),
        defaultSubTabId: subTabs[0].id,
        subTabs,
      });
    }
  }

  return blocks;
}

export function resolveContractsBlockTargetTab(
  block: ContractsPrimaryBlockDefinition,
  lastPayrollCbaSubTab: PayrollCbaSubTabId
): ContractsTabId {
  if (
    block.id === 'payroll_cba' &&
    block.tabIds.includes(lastPayrollCbaSubTab)
  ) {
    return lastPayrollCbaSubTab;
  }
  return block.defaultSubTabId;
}
