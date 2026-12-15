import { createContext, useContext, useMemo, type ReactNode } from 'react';
import {
  DEFAULT_SIDEBAR_MENU_CONFIG,
  getSectionDisplayLabel,
  isSectionHiddenInMenu,
  resolveSectionSubmenus,
  type PublicSidebarSectionId,
  type SidebarMenuConfig,
  type SubmenuTabDef,
} from '../utils/sidebarMenuConfig';

const SidebarMenuConfigContext = createContext<SidebarMenuConfig>(
  DEFAULT_SIDEBAR_MENU_CONFIG
);

export function SidebarMenuConfigProvider({
  config,
  children,
}: {
  config: SidebarMenuConfig;
  children: ReactNode;
}) {
  return (
    <SidebarMenuConfigContext.Provider value={config}>
      {children}
    </SidebarMenuConfigContext.Provider>
  );
}

export function useSidebarMenuConfig(): SidebarMenuConfig {
  return useContext(SidebarMenuConfigContext);
}

export function useSectionTitle(
  sectionId: PublicSidebarSectionId,
  fallback?: string
): string {
  const config = useSidebarMenuConfig();
  return getSectionDisplayLabel(config, sectionId, fallback);
}

export function useIsSectionHidden(sectionId: PublicSidebarSectionId): boolean {
  const config = useSidebarMenuConfig();
  return isSectionHiddenInMenu(config, sectionId);
}

export function useResolvedSubmenus<TItem extends SubmenuTabDef<string>>(
  sectionId: PublicSidebarSectionId,
  items: readonly TItem[]
) {
  const config = useSidebarMenuConfig();
  return useMemo(
    () => resolveSectionSubmenus(config, sectionId, items),
    [config, sectionId, items]
  );
}
