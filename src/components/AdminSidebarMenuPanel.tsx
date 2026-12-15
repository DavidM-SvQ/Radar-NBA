import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  FolderPlus,
  GripVertical,
  Layers,
  LayoutList,
  Lock,
  Pencil,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_SIDEBAR_MENU_CONFIG_VALUES,
  SECTION_SUBMENUS_CATALOG,
  SIDEBAR_SECTION_CATALOG,
  buildDefaultSubmenusMap,
  getSectionDisplayLabel,
  normalizeSidebarMenuConfig,
  type PublicSidebarSectionId,
  type SidebarMenuConfig,
  type SidebarMenuGroupConfig,
  type SidebarSubmenuConfig,
} from '../utils/sidebarMenuConfig';
import {
  fetchAdminSidebarMenuConfig,
  resetAdminSidebarMenuConfigDefaults,
  updateAdminSidebarMenuConfig,
} from '../utils/adminAuthClient';

interface AdminSidebarMenuPanelProps {
  currentConfig: SidebarMenuConfig;
  onConfigSaved: (saved: SidebarMenuConfig) => void;
  onLockSession: () => void;
}

const SECTION_META_BY_ID = new Map(
  SIDEBAR_SECTION_CATALOG.map((item) => [item.id, item])
);

function cloneGroups(groups: SidebarMenuGroupConfig[]): SidebarMenuGroupConfig[] {
  return groups.map((g) => ({
    id: g.id,
    label: g.label,
    itemIds: [...g.itemIds],
  }));
}

function cloneSubmenus(
  submenus: Partial<Record<PublicSidebarSectionId, SidebarSubmenuConfig>> | undefined
): Partial<Record<PublicSidebarSectionId, SidebarSubmenuConfig>> {
  const base = buildDefaultSubmenusMap();
  if (!submenus) return base;
  const out: Partial<Record<PublicSidebarSectionId, SidebarSubmenuConfig>> = { ...base };
  for (const [secId, entry] of Object.entries(submenus)) {
    if (!entry) continue;
    out[secId as PublicSidebarSectionId] = {
      order: [...entry.order],
      labels: { ...(entry.labels || {}) },
      hiddenIds: [...(entry.hiddenIds || [])],
    };
  }
  return out;
}

function serializeDraftForCompare(params: {
  groups: SidebarMenuGroupConfig[];
  hiddenIds: PublicSidebarSectionId[];
  sectionLabels: Partial<Record<PublicSidebarSectionId, string>>;
  submenus: Partial<Record<PublicSidebarSectionId, SidebarSubmenuConfig>>;
}): string {
  const normalized = normalizeSidebarMenuConfig({
    groups: params.groups,
    hiddenIds: params.hiddenIds,
    sectionLabels: params.sectionLabels,
    submenus: params.submenus,
    updatedAt: 0,
  });
  return JSON.stringify({
    groups: normalized.groups,
    hiddenIds: [...normalized.hiddenIds].sort(),
    sectionLabels: Object.fromEntries(
      Object.entries(normalized.sectionLabels).sort(([a], [b]) => a.localeCompare(b))
    ),
    submenus: Object.fromEntries(
      Object.entries(normalized.submenus)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([secId, cfg]) => [
          secId,
          cfg
            ? {
                order: cfg.order,
                labels: Object.fromEntries(
                  Object.entries(cfg.labels).sort(([a], [b]) => a.localeCompare(b))
                ),
                hiddenIds: [...cfg.hiddenIds].sort(),
              }
            : null,
        ])
    ),
  });
}

export function AdminSidebarMenuPanel({
  currentConfig,
  onConfigSaved,
  onLockSession,
}: AdminSidebarMenuPanelProps) {
  const [savedConfig, setSavedConfig] = useState<SidebarMenuConfig>(() =>
    normalizeSidebarMenuConfig(currentConfig)
  );
  const [draftGroups, setDraftGroups] = useState<SidebarMenuGroupConfig[]>(() =>
    cloneGroups(currentConfig.groups)
  );
  const [draftHiddenIds, setDraftHiddenIds] = useState<Set<PublicSidebarSectionId>>(
    () => new Set(currentConfig.hiddenIds)
  );
  const [draftSectionLabels, setDraftSectionLabels] = useState<
    Partial<Record<PublicSidebarSectionId, string>>
  >(() => ({ ...(currentConfig.sectionLabels || {}) }));
  const [draftSubmenus, setDraftSubmenus] = useState<
    Partial<Record<PublicSidebarSectionId, SidebarSubmenuConfig>>
  >(() => cloneSubmenus(currentConfig.submenus));

  const [expandedSubmenuSectionIds, setExpandedSubmenuSectionIds] = useState<
    Set<PublicSidebarSectionId>
  >(() => new Set<PublicSidebarSectionId>(['contracts']));
  const [editingSectionLabelId, setEditingSectionLabelId] =
    useState<PublicSidebarSectionId | null>(null);

  const [loading, setLoading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [resetting, setResetting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [newGroupName, setNewGroupName] = useState('');
  const [draggedItem, setDraggedItem] = useState<{
    sectionId: PublicSidebarSectionId;
    fromGroupId: string;
  } | null>(null);
  const [draggedSubmenu, setDraggedSubmenu] = useState<{
    sectionId: PublicSidebarSectionId;
    tabId: string;
  } | null>(null);
  const [previewMode, setPreviewMode] = useState<'grouped' | 'flat'>('grouped');
  const [previewShowSubmenus, setPreviewShowSubmenus] = useState<boolean>(true);

  const syncStateFromConfig = (normalized: SidebarMenuConfig) => {
    setSavedConfig(normalized);
    setDraftGroups(cloneGroups(normalized.groups));
    setDraftHiddenIds(new Set(normalized.hiddenIds));
    setDraftSectionLabels({ ...(normalized.sectionLabels || {}) });
    setDraftSubmenus(cloneSubmenus(normalized.submenus));
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchAdminSidebarMenuConfig()
      .then((res) => {
        if (!active) return;
        if (res.unauthorized) {
          onLockSession();
          return;
        }
        if (res.ok && res.config) {
          const normalized = normalizeSidebarMenuConfig(res.config);
          syncStateFromConfig(normalized);
          onConfigSaved(normalized);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const isDirty = useMemo(() => {
    const savedKey = serializeDraftForCompare({
      groups: savedConfig.groups,
      hiddenIds: savedConfig.hiddenIds,
      sectionLabels: savedConfig.sectionLabels || {},
      submenus: savedConfig.submenus || {},
    });
    const draftKey = serializeDraftForCompare({
      groups: draftGroups,
      hiddenIds: Array.from(draftHiddenIds),
      sectionLabels: draftSectionLabels,
      submenus: draftSubmenus,
    });
    return savedKey !== draftKey;
  }, [savedConfig, draftGroups, draftHiddenIds, draftSectionLabels, draftSubmenus]);

  const draftPreviewConfig = useMemo<SidebarMenuConfig>(
    () =>
      normalizeSidebarMenuConfig({
        groups: draftGroups,
        hiddenIds: Array.from(draftHiddenIds),
        sectionLabels: draftSectionLabels,
        submenus: draftSubmenus,
        updatedAt: savedConfig.updatedAt,
      }),
    [draftGroups, draftHiddenIds, draftSectionLabels, draftSubmenus, savedConfig.updatedAt]
  );

  const visibleCount = SIDEBAR_SECTION_CATALOG.length - draftHiddenIds.size;
  const sectionsWithSubmenusCount = Object.keys(SECTION_SUBMENUS_CATALOG).length;

  const handleMoveGroup = (groupIdx: number, direction: -1 | 1) => {
    const targetIdx = groupIdx + direction;
    if (targetIdx < 0 || targetIdx >= draftGroups.length) return;
    setDraftGroups((prev) => {
      const next = cloneGroups(prev);
      const [moved] = next.splice(groupIdx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
    setFeedback(null);
  };

  const handleRenameGroup = (groupId: string, label: string) => {
    setDraftGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, label: label.slice(0, 48) } : g))
    );
    setFeedback(null);
  };

  const handleAddGroup = () => {
    const trimmed = newGroupName.trim();
    if (!trimmed || draftGroups.length >= 8) return;
    const slug =
      trimmed
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 24) || `bloque_${draftGroups.length + 1}`;
    const existingIds = new Set(draftGroups.map((g) => g.id));
    let uniqueId = slug;
    let suffix = 2;
    while (existingIds.has(uniqueId)) {
      uniqueId = `${slug}_${suffix++}`;
    }
    setDraftGroups((prev) => [
      ...cloneGroups(prev),
      { id: uniqueId, label: trimmed.slice(0, 48), itemIds: [] },
    ]);
    setNewGroupName('');
    setFeedback(null);
  };

  const handleDeleteGroup = (groupId: string) => {
    if (draftGroups.length <= 1) return;
    setDraftGroups((prev) => {
      const target = prev.find((g) => g.id === groupId);
      const remaining = cloneGroups(prev.filter((g) => g.id !== groupId));
      if (target && target.itemIds.length > 0 && remaining.length > 0) {
        remaining[0].itemIds.push(...target.itemIds);
      }
      return remaining;
    });
    setFeedback(null);
  };

  const handleMoveItemWithinGroup = (
    groupId: string,
    itemIdx: number,
    direction: -1 | 1
  ) => {
    setDraftGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        const targetIdx = itemIdx + direction;
        if (targetIdx < 0 || targetIdx >= g.itemIds.length) return g;
        const nextItems = [...g.itemIds];
        const [moved] = nextItems.splice(itemIdx, 1);
        nextItems.splice(targetIdx, 0, moved);
        return { ...g, itemIds: nextItems };
      })
    );
    setFeedback(null);
  };

  const handleMoveItemToGroup = (
    sectionId: PublicSidebarSectionId,
    fromGroupId: string,
    toGroupId: string,
    insertBeforeId?: PublicSidebarSectionId
  ) => {
    if (fromGroupId === toGroupId && !insertBeforeId) return;
    setDraftGroups((prev) => {
      const next = cloneGroups(prev);
      const sourceGroup = next.find((g) => g.id === fromGroupId);
      const targetGroup = next.find((g) => g.id === toGroupId);
      if (!sourceGroup || !targetGroup) return prev;

      const srcIdx = sourceGroup.itemIds.indexOf(sectionId);
      if (srcIdx === -1) return prev;
      sourceGroup.itemIds.splice(srcIdx, 1);

      if (insertBeforeId) {
        const destIdx = targetGroup.itemIds.indexOf(insertBeforeId);
        if (destIdx >= 0) {
          targetGroup.itemIds.splice(destIdx, 0, sectionId);
        } else {
          targetGroup.itemIds.push(sectionId);
        }
      } else {
        targetGroup.itemIds.push(sectionId);
      }
      return next;
    });
    setFeedback(null);
  };

  const handleToggleVisibility = (sectionId: PublicSidebarSectionId) => {
    if (sectionId === 'home') return;
    setDraftHiddenIds((prev) => {
      const next = new Set(prev);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      return next;
    });
    setFeedback(null);
  };

  const handleRenameSection = (sectionId: PublicSidebarSectionId, value: string) => {
    const sliced = value.slice(0, 48);
    setDraftSectionLabels((prev) => {
      const next = { ...prev };
      if (!sliced.trim()) {
        delete next[sectionId];
      } else {
        next[sectionId] = sliced;
      }
      return next;
    });
    setFeedback(null);
  };

  const handleResetSectionLabel = (sectionId: PublicSidebarSectionId) => {
    setDraftSectionLabels((prev) => {
      const next = { ...prev };
      delete next[sectionId];
      return next;
    });
    setFeedback(null);
  };

  const toggleSubmenuAccordion = (sectionId: PublicSidebarSectionId) => {
    setExpandedSubmenuSectionIds((prev) => {
      const next = new Set(prev);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      return next;
    });
  };

  const handleMoveSubmenu = (
    sectionId: PublicSidebarSectionId,
    tabIdx: number,
    direction: -1 | 1
  ) => {
    setDraftSubmenus((prev) => {
      const current = prev[sectionId];
      if (!current) return prev;
      const targetIdx = tabIdx + direction;
      if (targetIdx < 0 || targetIdx >= current.order.length) return prev;
      const nextOrder = [...current.order];
      const [moved] = nextOrder.splice(tabIdx, 1);
      nextOrder.splice(targetIdx, 0, moved);
      return {
        ...prev,
        [sectionId]: {
          ...current,
          order: nextOrder,
        },
      };
    });
    setFeedback(null);
  };

  const handleDropSubmenuBefore = (
    sectionId: PublicSidebarSectionId,
    draggedTabId: string,
    targetTabId: string
  ) => {
    if (draggedTabId === targetTabId) return;
    setDraftSubmenus((prev) => {
      const current = prev[sectionId];
      if (!current) return prev;
      const nextOrder = current.order.filter((id) => id !== draggedTabId);
      const targetIdx = nextOrder.indexOf(targetTabId);
      if (targetIdx < 0) nextOrder.push(draggedTabId);
      else nextOrder.splice(targetIdx, 0, draggedTabId);
      return {
        ...prev,
        [sectionId]: {
          ...current,
          order: nextOrder,
        },
      };
    });
    setFeedback(null);
  };

  const handleRenameSubmenu = (
    sectionId: PublicSidebarSectionId,
    tabId: string,
    value: string
  ) => {
    const sliced = value.slice(0, 48);
    setDraftSubmenus((prev) => {
      const current = prev[sectionId];
      if (!current) return prev;
      const nextLabels = { ...current.labels };
      if (!sliced.trim()) {
        delete nextLabels[tabId];
      } else {
        nextLabels[tabId] = sliced;
      }
      return {
        ...prev,
        [sectionId]: {
          ...current,
          labels: nextLabels,
        },
      };
    });
    setFeedback(null);
  };

  const handleResetSubmenuLabel = (
    sectionId: PublicSidebarSectionId,
    tabId: string
  ) => {
    setDraftSubmenus((prev) => {
      const current = prev[sectionId];
      if (!current) return prev;
      const nextLabels = { ...current.labels };
      delete nextLabels[tabId];
      return {
        ...prev,
        [sectionId]: {
          ...current,
          labels: nextLabels,
        },
      };
    });
    setFeedback(null);
  };

  const handleToggleSubmenuVisibility = (
    sectionId: PublicSidebarSectionId,
    tabId: string
  ) => {
    setDraftSubmenus((prev) => {
      const current = prev[sectionId];
      if (!current) return prev;
      const hiddenSet = new Set(current.hiddenIds);
      if (hiddenSet.has(tabId)) {
        hiddenSet.delete(tabId);
      } else {
        // Never allow hiding every single submenu tab in a section
        const visibleAfter = current.order.filter(
          (id) => id !== tabId && !hiddenSet.has(id)
        );
        if (visibleAfter.length === 0) return prev;
        hiddenSet.add(tabId);
      }
      return {
        ...prev,
        [sectionId]: {
          ...current,
          hiddenIds: Array.from(hiddenSet),
        },
      };
    });
    setFeedback(null);
  };

  const handleResetSectionSubmenus = (sectionId: PublicSidebarSectionId) => {
    const catalog = SECTION_SUBMENUS_CATALOG[sectionId];
    if (!catalog) return;
    setDraftSubmenus((prev) => ({
      ...prev,
      [sectionId]: {
        order: catalog.map((c) => c.id),
        labels: {},
        hiddenIds: [],
      },
    }));
    setFeedback(null);
  };

  const handleDiscard = () => {
    syncStateFromConfig(savedConfig);
    setEditingSectionLabelId(null);
    setFeedback(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    const cleanedGroups = draftGroups
      .filter((g) => g.label.trim().length > 0)
      .map((g) => ({
        id: g.id,
        label: g.label.trim(),
        itemIds: [...g.itemIds],
      }));

    const normalizedForSubmit = normalizeSidebarMenuConfig({
      groups:
        cleanedGroups.length > 0
          ? cleanedGroups
          : cloneGroups(DEFAULT_SIDEBAR_MENU_CONFIG_VALUES.groups),
      hiddenIds: Array.from(draftHiddenIds).filter((id) => id !== 'home'),
      sectionLabels: draftSectionLabels,
      submenus: draftSubmenus,
      updatedAt: 0,
    });

    const payload = {
      groups: normalizedForSubmit.groups,
      hiddenIds: normalizedForSubmit.hiddenIds,
      sectionLabels: normalizedForSubmit.sectionLabels,
      submenus: normalizedForSubmit.submenus,
    };

    const res = await updateAdminSidebarMenuConfig(payload);
    setSaving(false);
    if (res.unauthorized) {
      onLockSession();
      return;
    }
    if (res.ok && res.config) {
      const normalized = normalizeSidebarMenuConfig(res.config);
      syncStateFromConfig(normalized);
      setEditingSectionLabelId(null);
      onConfigSaved(normalized);
      setFeedback({
        type: 'success',
        message:
          'Menú lateral, nombres personalizados, visibilidad y submenús guardados y aplicados al instante.',
      });
    } else {
      setFeedback({
        type: 'error',
        message: res.error || 'No se pudo guardar la configuración del menú.',
      });
    }
  };

  const handleResetDefaults = async () => {
    setResetting(true);
    setFeedback(null);
    const res = await resetAdminSidebarMenuConfigDefaults();
    setResetting(false);
    if (res.unauthorized) {
      onLockSession();
      return;
    }
    if (res.ok && res.config) {
      const normalized = normalizeSidebarMenuConfig(res.config);
      syncStateFromConfig(normalized);
      setEditingSectionLabelId(null);
      onConfigSaved(normalized);
      setFeedback({
        type: 'success',
        message: 'Menú lateral, títulos y submenús restablecidos a su configuración original.',
      });
    } else {
      setFeedback({
        type: 'error',
        message: res.error || 'No se pudo restablecer el menú lateral.',
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Action Bar */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap text-xs text-slate-400">
            <LayoutList className="w-3.5 h-3.5 text-orange-400 shrink-0" />
            <span>Navegación Global, Títulos y Submenús</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {draftGroups.length} bloques · {visibleCount}/{SIDEBAR_SECTION_CATALOG.length} apartados visibles · {sectionsWithSubmenusCount} con submenús
            </span>
          </div>
          <h3 className="font-display text-lg font-bold text-slate-100">
            Organizador de Menú, Apartados y Submenús
          </h3>
          <p className="text-xs text-slate-400 max-w-2xl">
            Reordena bloques, apartados y las pestañas internas de cada sección, renombra cualquier apartado o subapartado a tu gusto y oculta temporalmente secciones completas (como Central de Noticias) o pestañas concretas.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={resetting || saving}
            className="h-9 px-3 rounded-lg bg-[#0B1120] border border-[#1E293B] hover:border-slate-500 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restablecer original
          </button>

          {isDirty && (
            <button
              type="button"
              onClick={handleDiscard}
              disabled={saving}
              className="h-9 px-3 rounded-lg bg-[#0B1120] border border-[#1E293B] hover:border-rose-500/50 text-xs font-medium text-slate-300 transition-colors whitespace-nowrap"
            >
              Descartar
            </button>
          )}

          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !isDirty}
            className="h-9 px-4 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-45"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-xs flex items-center gap-2.5 ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-300'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Main 2-Column Workspace: Editor (8 cols) + Live Preview (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Groups, Sections & Submenus Editor */}
        <div className="xl:col-span-8 space-y-4">
          {/* Add New Group Bar */}
          <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center gap-2.5">
            <input
              type="text"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddGroup();
                }
              }}
              maxLength={48}
              placeholder="Nombre del nuevo bloque (ej. Mercado y Draft)..."
              className="flex-1 h-9 px-3 rounded-lg bg-[#0B1120] border border-[#1E293B] text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500/60"
            />
            <button
              type="button"
              onClick={handleAddGroup}
              disabled={!newGroupName.trim() || draftGroups.length >= 8}
              className="h-9 px-3.5 rounded-lg bg-[#0B1120] border border-orange-500/40 hover:bg-orange-500 hover:text-slate-950 text-xs font-semibold text-orange-300 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-40"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              Añadir bloque ({draftGroups.length}/8)
            </button>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-36 bg-[#131C2E] border border-[#1E293B] rounded-lg animate-pulse"
                />
              ))}
            </div>
          ) : (
            <div className="space-y-4">
              {draftGroups.map((group, groupIdx) => (
                <div
                  key={group.id}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (!draggedItem) return;
                    if (draggedItem.fromGroupId !== group.id) {
                      handleMoveItemToGroup(
                        draggedItem.sectionId,
                        draggedItem.fromGroupId,
                        group.id
                      );
                    }
                    setDraggedItem(null);
                  }}
                  className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden"
                >
                  {/* Group Header */}
                  <div className="px-4 py-3 bg-[#0B1120] border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                      <span className="font-mono tabular-nums text-[11px] font-bold text-orange-400">
                        {String(groupIdx + 1).padStart(2, '0')}
                      </span>
                      <input
                        type="text"
                        aria-label={`Nombre del bloque ${groupIdx + 1}`}
                        value={group.label}
                        onChange={(e) => handleRenameGroup(group.id, e.target.value)}
                        maxLength={48}
                        className="flex-1 h-8 px-2.5 rounded-md bg-[#131C2E] border border-[#1E293B] text-xs font-bold text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500/70"
                      />
                      <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
                        {group.itemIds.length} apart.
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMoveGroup(groupIdx, -1)}
                        disabled={groupIdx === 0}
                        title="Subir bloque"
                        aria-label="Subir bloque"
                        className="h-8 w-8 rounded-md bg-[#131C2E] border border-[#1E293B] hover:border-orange-500/60 text-slate-300 inline-flex items-center justify-center disabled:opacity-30"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveGroup(groupIdx, 1)}
                        disabled={groupIdx === draftGroups.length - 1}
                        title="Bajar bloque"
                        aria-label="Bajar bloque"
                        className="h-8 w-8 rounded-md bg-[#131C2E] border border-[#1E293B] hover:border-orange-500/60 text-slate-300 inline-flex items-center justify-center disabled:opacity-30"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteGroup(group.id)}
                        disabled={draftGroups.length <= 1}
                        title="Eliminar bloque (sus apartados pasan al bloque 1)"
                        aria-label="Eliminar bloque"
                        className="h-8 w-8 rounded-md bg-[#131C2E] border border-[#1E293B] hover:border-rose-500/60 hover:text-rose-400 text-slate-400 inline-flex items-center justify-center disabled:opacity-30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Group Items */}
                  <div className="divide-y divide-[#1E293B]/60">
                    {group.itemIds.length === 0 ? (
                      <div className="px-4 py-5 text-center text-xs text-slate-500">
                        Bloque vacío — arrastra aquí cualquier apartado o muévelo con el selector de bloque.
                      </div>
                    ) : (
                      group.itemIds.map((sectionId, itemIdx) => {
                        const meta = SECTION_META_BY_ID.get(sectionId);
                        const isHidden = draftHiddenIds.has(sectionId);
                        const isPinnedHome = sectionId === 'home';
                        const defaultLabel = meta?.defaultLabel || sectionId;
                        const customLabel = draftSectionLabels[sectionId];
                        const displayLabel = customLabel?.trim() || defaultLabel;
                        const isRenamed = Boolean(
                          customLabel && customLabel.trim() && customLabel.trim() !== defaultLabel
                        );
                        const isEditingTitle = editingSectionLabelId === sectionId;

                        const submenuCatalog = SECTION_SUBMENUS_CATALOG[sectionId];
                        const hasSubmenus = Boolean(submenuCatalog && submenuCatalog.length > 0);
                        const submenuCfg = draftSubmenus[sectionId];
                        const isSubmenuOpen = expandedSubmenuSectionIds.has(sectionId);
                        const submenuMetaById = new Map(
                          (submenuCatalog || []).map((c) => [c.id, c])
                        );
                        const hiddenSubCount = submenuCfg?.hiddenIds?.length || 0;

                        return (
                          <div key={sectionId} className={isHidden ? 'bg-[#0B1120]/50' : ''}>
                            <div
                              draggable={!isEditingTitle}
                              onDragStart={() =>
                                setDraggedItem({ sectionId, fromGroupId: group.id })
                              }
                              onDragOver={(e) => e.preventDefault()}
                              onDrop={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                if (!draggedItem || draggedItem.sectionId === sectionId) {
                                  setDraggedItem(null);
                                  return;
                                }
                                handleMoveItemToGroup(
                                  draggedItem.sectionId,
                                  draggedItem.fromGroupId,
                                  group.id,
                                  sectionId
                                );
                                setDraggedItem(null);
                              }}
                              onDragEnd={() => setDraggedItem(null)}
                              className={`px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
                                isHidden ? 'opacity-70' : 'hover:bg-[#182338]/60'
                              }`}
                            >
                              <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                                <GripVertical
                                  className="w-4 h-4 text-slate-500 cursor-grab shrink-0 mt-0.5 sm:mt-0"
                                  aria-hidden="true"
                                />
                                <div className="min-w-0 flex-1">
                                  {isEditingTitle ? (
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <input
                                        type="text"
                                        autoFocus
                                        aria-label={`Renombrar apartado ${defaultLabel}`}
                                        value={customLabel ?? defaultLabel}
                                        onChange={(e) =>
                                          handleRenameSection(sectionId, e.target.value)
                                        }
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter' || e.key === 'Escape') {
                                            e.preventDefault();
                                            setEditingSectionLabelId(null);
                                          }
                                        }}
                                        maxLength={48}
                                        className="h-7 px-2.5 rounded-md bg-[#0B1120] border border-orange-500/70 text-xs font-semibold text-slate-100 w-full sm:w-64 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75"
                                      />
                                      {isRenamed && (
                                        <button
                                          type="button"
                                          onClick={() => handleResetSectionLabel(sectionId)}
                                          title={`Restaurar nombre original (${defaultLabel})`}
                                          className="h-7 px-2 rounded-md bg-[#0B1120] border border-[#1E293B] hover:border-slate-500 text-[10.5px] text-slate-300"
                                        >
                                          Original
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => setEditingSectionLabelId(null)}
                                        aria-label="Cerrar edición de nombre"
                                        className="h-7 w-7 rounded-md bg-orange-500 text-slate-950 inline-flex items-center justify-center"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="text-xs font-semibold text-slate-100 truncate">
                                        {displayLabel}
                                      </span>
                                      {isRenamed && (
                                        <span className="text-[10.5px] text-orange-300/90 font-mono">
                                          (antes: {defaultLabel})
                                        </span>
                                      )}
                                      {isPinnedHome && (
                                        <span className="text-[10.5px] font-mono text-amber-300 inline-flex items-center gap-0.5">
                                          <Lock className="w-2.5 h-2.5" />
                                          Portada fija
                                        </span>
                                      )}
                                      {isHidden && (
                                        <span className="text-[10.5px] font-mono text-rose-300">
                                          Oculto en la web
                                        </span>
                                      )}
                                    </div>
                                  )}
                                  <div className="text-[11px] text-slate-400 truncate mt-0.5">
                                    {meta?.descriptionEs}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto flex-wrap">
                                {hasSubmenus && submenuCfg && (
                                  <button
                                    type="button"
                                    onClick={() => toggleSubmenuAccordion(sectionId)}
                                    className={`h-7 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                                      isSubmenuOpen
                                        ? 'bg-orange-500/15 border-orange-500/50 text-orange-300'
                                        : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:border-orange-500/50 hover:text-slate-100'
                                    }`}
                                    title="Organizar, renombrar u ocultar las pestañas internas de este apartado"
                                  >
                                    {isSubmenuOpen ? (
                                      <ChevronDown className="w-3.5 h-3.5" />
                                    ) : (
                                      <ChevronRight className="w-3.5 h-3.5" />
                                    )}
                                    <Layers className="w-3 h-3" />
                                    <span>
                                      Submenús ({submenuCfg.order.length - hiddenSubCount}/{submenuCfg.order.length})
                                    </span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingSectionLabelId(isEditingTitle ? null : sectionId)
                                  }
                                  title="Renombrar apartado"
                                  aria-label={`Renombrar ${displayLabel}`}
                                  className={`h-7 w-7 rounded-md border inline-flex items-center justify-center transition-colors ${
                                    isEditingTitle || isRenamed
                                      ? 'bg-orange-500/15 border-orange-500/45 text-orange-300'
                                      : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:border-orange-500/60'
                                  }`}
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>

                                {/* Move to another group selector */}
                                <select
                                  aria-label={`Mover ${displayLabel} a otro bloque`}
                                  value={group.id}
                                  onChange={(e) =>
                                    handleMoveItemToGroup(sectionId, group.id, e.target.value)
                                  }
                                  className="h-7 px-2 rounded-md bg-[#0B1120] border border-[#1E293B] text-[11px] text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500/60 max-w-[140px]"
                                >
                                  {draftGroups.map((gOpt) => (
                                    <option key={gOpt.id} value={gOpt.id}>
                                      {gOpt.label}
                                    </option>
                                  ))}
                                </select>

                                <button
                                  type="button"
                                  onClick={() =>
                                    handleMoveItemWithinGroup(group.id, itemIdx, -1)
                                  }
                                  disabled={itemIdx === 0}
                                  title="Subir apartado"
                                  aria-label="Subir apartado"
                                  className="h-7 w-7 rounded-md bg-[#0B1120] border border-[#1E293B] hover:border-orange-500/60 text-slate-300 inline-flex items-center justify-center disabled:opacity-30"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleMoveItemWithinGroup(group.id, itemIdx, 1)
                                  }
                                  disabled={itemIdx === group.itemIds.length - 1}
                                  title="Bajar apartado"
                                  aria-label="Bajar apartado"
                                  className="h-7 w-7 rounded-md bg-[#0B1120] border border-[#1E293B] hover:border-orange-500/60 text-slate-300 inline-flex items-center justify-center disabled:opacity-30"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleVisibility(sectionId)}
                                  disabled={isPinnedHome}
                                  title={
                                    isPinnedHome
                                      ? 'La portada no se puede ocultar'
                                      : isHidden
                                      ? 'Mostrar apartado en la web'
                                      : 'Ocultar apartado temporalmente'
                                  }
                                  aria-label={
                                    isHidden
                                      ? 'Mostrar apartado en la web'
                                      : 'Ocultar apartado temporalmente'
                                  }
                                  className={`h-7 w-7 rounded-md border inline-flex items-center justify-center transition-colors disabled:opacity-30 ${
                                    isHidden
                                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-300 hover:border-emerald-500/50'
                                      : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:border-orange-500/60'
                                  }`}
                                >
                                  {isHidden ? (
                                    <EyeOff className="w-3.5 h-3.5" />
                                  ) : (
                                    <Eye className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                            </div>

                            {/* Expandable Submenus Panel */}
                            {hasSubmenus && submenuCfg && isSubmenuOpen && (
                              <div className="mx-4 mb-3 mt-1 rounded-lg bg-[#0B1120] border border-[#1E293B] overflow-hidden">
                                <div className="px-3 py-2 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2 bg-[#070C17]/70">
                                  <div className="text-[11px] text-slate-300 flex items-center gap-1.5">
                                    <Layers className="w-3.5 h-3.5 text-orange-400" />
                                    <span className="font-semibold">
                                      Submenús de {displayLabel}
                                    </span>
                                    <span className="text-slate-500">
                                      · El primero visible abre por defecto
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleResetSectionSubmenus(sectionId)}
                                    className="text-[11px] font-medium text-slate-400 hover:text-orange-300 inline-flex items-center gap-1 transition-colors"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    Restablecer pestañas
                                  </button>
                                </div>

                                <div className="divide-y divide-[#1E293B]/60">
                                  {(() => {
                                    const firstVisibleTabId = submenuCfg.order.find(
                                      (id) => !submenuCfg.hiddenIds.includes(id)
                                    );
                                    const visibleSubCount =
                                      submenuCfg.order.length - submenuCfg.hiddenIds.length;

                                    return submenuCfg.order.map((tabId, tabIdx) => {
                                      const tabMeta = submenuMetaById.get(tabId);
                                      const defTabLabel = tabMeta?.defaultLabel || tabId;
                                      const customTabLabel = submenuCfg.labels[tabId];
                                      const isTabRenamed = Boolean(
                                        customTabLabel &&
                                          customTabLabel.trim() &&
                                          customTabLabel.trim() !== defTabLabel
                                      );
                                      const isTabHidden = submenuCfg.hiddenIds.includes(tabId);
                                      const isFirstVisible = tabId === firstVisibleTabId;
                                      const cannotHideLast = !isTabHidden && visibleSubCount <= 1;

                                      return (
                                        <div
                                          key={tabId}
                                          draggable
                                          onDragStart={(e) => {
                                            e.stopPropagation();
                                            setDraggedSubmenu({ sectionId, tabId });
                                          }}
                                          onDragOver={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                          }}
                                          onDrop={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            if (
                                              draggedSubmenu &&
                                              draggedSubmenu.sectionId === sectionId &&
                                              draggedSubmenu.tabId !== tabId
                                            ) {
                                              handleDropSubmenuBefore(
                                                sectionId,
                                                draggedSubmenu.tabId,
                                                tabId
                                              );
                                            }
                                            setDraggedSubmenu(null);
                                          }}
                                          onDragEnd={() => setDraggedSubmenu(null)}
                                          className={`px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                                            isTabHidden ? 'opacity-55' : 'hover:bg-[#131C2E]/70'
                                          }`}
                                        >
                                          <div className="flex items-center gap-2 min-w-0 flex-1">
                                            <GripVertical className="w-3.5 h-3.5 text-slate-600 cursor-grab shrink-0" />
                                            <span className="font-mono tabular-nums text-[10.5px] text-slate-500 w-4 text-right shrink-0">
                                              {tabIdx + 1}.
                                            </span>
                                            <input
                                              type="text"
                                              aria-label={`Nombre de pestaña ${defTabLabel}`}
                                              value={customTabLabel ?? defTabLabel}
                                              onChange={(e) =>
                                                handleRenameSubmenu(
                                                  sectionId,
                                                  tabId,
                                                  e.target.value
                                                )
                                              }
                                              maxLength={48}
                                              className="h-7 px-2 rounded bg-[#131C2E] border border-[#1E293B] focus:border-orange-500/60 text-xs font-medium text-slate-100 flex-1 min-w-[140px] max-w-[260px] focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75"
                                            />
                                            {isFirstVisible && (
                                              <span className="text-[10.5px] font-mono text-emerald-400 whitespace-nowrap">
                                                Por defecto
                                              </span>
                                            )}
                                            {isTabRenamed && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleResetSubmenuLabel(sectionId, tabId)
                                                }
                                                title={`Restaurar "${defTabLabel}"`}
                                                className="text-[10.5px] text-slate-400 hover:text-orange-300 whitespace-nowrap"
                                              >
                                                ↺ {defTabLabel}
                                              </button>
                                            )}
                                          </div>

                                          <div className="flex items-center gap-1 shrink-0 self-end sm:self-auto">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleMoveSubmenu(sectionId, tabIdx, -1)
                                              }
                                              disabled={tabIdx === 0}
                                              title="Subir pestaña"
                                              aria-label="Subir pestaña"
                                              className="h-6 w-6 rounded bg-[#131C2E] border border-[#1E293B] hover:border-orange-500/60 text-slate-300 inline-flex items-center justify-center disabled:opacity-30"
                                            >
                                              <ArrowUp className="w-3 h-3" />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleMoveSubmenu(sectionId, tabIdx, 1)
                                              }
                                              disabled={tabIdx === submenuCfg.order.length - 1}
                                              title="Bajar pestaña"
                                              aria-label="Bajar pestaña"
                                              className="h-6 w-6 rounded bg-[#131C2E] border border-[#1E293B] hover:border-orange-500/60 text-slate-300 inline-flex items-center justify-center disabled:opacity-30"
                                            >
                                              <ArrowDown className="w-3 h-3" />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleToggleSubmenuVisibility(sectionId, tabId)
                                              }
                                              disabled={cannotHideLast}
                                              title={
                                                cannotHideLast
                                                  ? 'Debe quedar al menos 1 pestaña visible'
                                                  : isTabHidden
                                                  ? 'Mostrar pestaña'
                                                  : 'Ocultar pestaña'
                                              }
                                              aria-label={
                                                isTabHidden ? 'Mostrar pestaña' : 'Ocultar pestaña'
                                              }
                                              className={`h-6 w-6 rounded border inline-flex items-center justify-center transition-colors disabled:opacity-30 ${
                                                isTabHidden
                                                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                                                  : 'bg-[#131C2E] border-[#1E293B] text-slate-300 hover:border-orange-500/60'
                                              }`}
                                            >
                                              {isTabHidden ? (
                                                <EyeOff className="w-3 h-3" />
                                              ) : (
                                                <Eye className="w-3 h-3" />
                                              )}
                                            </button>
                                          </div>
                                        </div>
                                      );
                                    });
                                  })()}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Live Sidebar & Submenus Preview */}
        <div className="xl:col-span-4 bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-3 xl:sticky xl:top-20">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#1E293B]">
            <div>
              <h4 className="text-xs font-bold text-slate-100">Vista previa en vivo</h4>
              <p className="text-[11px] text-slate-400">
                Menú lateral, nombres y orden de pestañas
              </p>
            </div>
            <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#0B1120] border border-[#1E293B] rounded-md">
              <button
                type="button"
                onClick={() => setPreviewMode('grouped')}
                className={`h-6 px-2 rounded text-[10.5px] font-semibold transition-colors ${
                  previewMode === 'grouped'
                    ? 'bg-orange-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Bloques
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('flat')}
                className={`h-6 px-2 rounded text-[10.5px] font-semibold transition-colors ${
                  previewMode === 'flat'
                    ? 'bg-orange-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Lista
              </button>
            </div>
          </div>

          <label className="flex items-center justify-between gap-2 text-[11px] text-slate-300 cursor-pointer">
            <span>Mostrar orden de submenús</span>
            <input
              type="checkbox"
              checked={previewShowSubmenus}
              onChange={(e) => setPreviewShowSubmenus(e.target.checked)}
              className="accent-orange-500"
            />
          </label>

          <div className="bg-[#070C17] border border-[#1E293B] rounded-lg p-3 space-y-3 max-h-[560px] overflow-y-auto">
            {previewMode === 'grouped' ? (
              draftPreviewConfig.groups.map((group) => {
                const visibleItems = group.itemIds.filter(
                  (id) => !draftHiddenIds.has(id)
                );
                if (visibleItems.length === 0) return null;
                return (
                  <div key={group.id} className="space-y-1">
                    <div className="px-2 text-[10.5px] font-semibold text-slate-500 tracking-wide">
                      {group.label}
                    </div>
                    {visibleItems.map((id, idx) => {
                      const label = getSectionDisplayLabel(draftPreviewConfig, id);
                      const subCfg = draftPreviewConfig.submenus[id];
                      const catalog = SECTION_SUBMENUS_CATALOG[id] || [];
                      const defByTab = new Map(catalog.map((c) => [c.id, c.defaultLabel]));
                      const visibleSubs = subCfg
                        ? subCfg.order.filter((tid) => !subCfg.hiddenIds.includes(tid))
                        : [];

                      return (
                        <div key={id} className="space-y-0.5">
                          <div
                            className={`px-2.5 py-1.5 rounded-md text-xs flex items-center justify-between ${
                              id === 'home'
                                ? 'bg-amber-500/15 border border-amber-400/30 text-amber-300 font-semibold'
                                : 'text-slate-200'
                            }`}
                          >
                            <span className="truncate">{label}</span>
                            <span className="font-mono tabular-nums text-[10.5px] text-slate-500">
                              {idx + 1}
                            </span>
                          </div>
                          {previewShowSubmenus && visibleSubs.length > 0 && (
                            <div className="pl-4 pr-2 pb-1 space-y-0.5">
                              {visibleSubs.map((tid, sIdx) => (
                                <div
                                  key={tid}
                                  className="text-[10.5px] text-slate-400 flex items-center gap-1.5 truncate"
                                >
                                  <span className="font-mono text-slate-600">{sIdx + 1}.</span>
                                  <span className={sIdx === 0 ? 'text-orange-300/90 truncate' : 'truncate'}>
                                    {subCfg?.labels[tid] || defByTab.get(tid) || tid}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })
            ) : (
              <div className="space-y-1">
                {draftPreviewConfig.groups
                  .flatMap((g) => g.itemIds)
                  .filter((id) => !draftHiddenIds.has(id))
                  .map((id, idx) => {
                    const label = getSectionDisplayLabel(draftPreviewConfig, id);
                    return (
                      <div
                        key={id}
                        className={`px-2.5 py-1.5 rounded-md text-xs flex items-center justify-between ${
                          id === 'home'
                            ? 'bg-orange-500 text-slate-950 font-semibold'
                            : 'text-slate-300'
                        }`}
                      >
                        <span className="truncate">{label}</span>
                        <span
                          className={`font-mono tabular-nums text-[10.5px] ${
                            id === 'home' ? 'text-slate-950/75' : 'text-slate-500'
                          }`}
                        >
                          {idx + 1}
                        </span>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          <div className="text-[11px] text-slate-400 leading-relaxed space-y-1">
            <p>
              Los apartados ocultos desaparecen del menú lateral y del buscador rápido (`Ctrl+K`). Si ocultas <span className="text-slate-200 font-medium">Central de Noticias</span>, también se ocultará su bloque en la Portada.
            </p>
            <p>
              Al cambiar el orden de los submenús de un apartado, la primera pestaña visible pasará a ser la vista inicial por defecto al abrir esa sección.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
