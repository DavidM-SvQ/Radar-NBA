import { useMemo, useState, type ComponentType } from 'react';
import {
  Archive,
  ArrowLeftRight,
  Bell,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  Database,
  FileText,
  Flame,
  Gamepad2,
  Gauge,
  GripVertical,
  LayoutDashboard,
  LayoutGrid,
  LayoutList,
  Lock,
  Newspaper,
  Palette,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import type { GameDayArchiveHealthReport } from '../../types/nba';
import {
  ADMIN_MENU_GROUPS,
  ADMIN_MENU_ITEM_BY_ID,
  DEFAULT_ADMIN_MENU_ORDER,
  isDefaultAdminMenuOrder,
  moveAdminMenuItemByOffset,
  reorderAdminMenuList,
  type AdminZoneSection,
} from '../../utils/adminMenuConfig';

interface AdminTopNavBarProps {
  activeSection: AdminZoneSection;
  onSelectSection: (section: AdminZoneSection) => void;
  menuOrder: AdminZoneSection[];
  savingOrder: boolean;
  orderFeedback: { kind: 'success' | 'error'; text: string } | null;
  onDismissOrderFeedback: () => void;
  onSaveOrder: (nextOrder: AdminZoneSection[]) => Promise<boolean>;
  onResetOrder: () => Promise<boolean>;
  onLockSession: () => void;
  streakMinGames: number;
  simpleMetricsCount: number;
  sidebarGroupsCount: number;
  archiveHealth: GameDayArchiveHealthReport | null;
}

const SECTION_ICONS: Record<
  AdminZoneSection,
  ComponentType<{ className?: string }>
> = {
  fantasy: Trophy,
  daily_summary: LayoutDashboard,
  news_hub: Newspaper,
  thresholds: Sparkles,
  notifications: Bell,
  editorial: FileText,
  form_index: Gauge,
  career_pace: Crown,
  streaks: Flame,
  experience_metrics: LayoutGrid,
  web_config: Palette,
  special_events: CalendarDays,
  sidebar_menu: LayoutList,
  games: Gamepad2,
  archive: Archive,
  data_sources: Database,
  security: ShieldCheck,
};

export function AdminTopNavBar({
  activeSection,
  onSelectSection,
  menuOrder,
  savingOrder,
  orderFeedback,
  onDismissOrderFeedback,
  onSaveOrder,
  onResetOrder,
  onLockSession,
  streakMinGames,
  simpleMetricsCount,
  sidebarGroupsCount,
  archiveHealth,
}: AdminTopNavBarProps) {
  const [isReordering, setIsReordering] = useState(false);
  const [draftOrder, setDraftOrder] = useState<AdminZoneSection[]>(menuOrder);
  const [draggedId, setDraggedId] = useState<AdminZoneSection | null>(null);
  const [dragOverId, setDragOverId] = useState<AdminZoneSection | null>(null);

  const usingDefaultSimilarityOrder = useMemo(
    () => isDefaultAdminMenuOrder(menuOrder),
    [menuOrder]
  );

  const isDraftDirty = useMemo(() => {
    if (draftOrder.length !== menuOrder.length) return true;
    return draftOrder.some((id, idx) => id !== menuOrder[idx]);
  }, [draftOrder, menuOrder]);

  const activeMeta = ADMIN_MENU_ITEM_BY_ID[activeSection];

  const handleEnterReorder = () => {
    setDraftOrder([...menuOrder]);
    setDraggedId(null);
    setDragOverId(null);
    onDismissOrderFeedback();
    setIsReordering(true);
  };

  const handleCancelReorder = () => {
    setDraftOrder([...menuOrder]);
    setDraggedId(null);
    setDragOverId(null);
    setIsReordering(false);
  };

  const handleCommitReorder = async () => {
    const ok = await onSaveOrder(draftOrder);
    if (ok) {
      setIsReordering(false);
      setDraggedId(null);
      setDragOverId(null);
    }
  };

  const handleRestoreSimilarity = async () => {
    if (isReordering) {
      setDraftOrder([...DEFAULT_ADMIN_MENU_ORDER]);
      return;
    }
    await onResetOrder();
  };

  const renderSectionSuffix = (id: AdminZoneSection, isActive: boolean) => {
    if (id === 'streaks') {
      return (
        <span
          className={`font-mono tabular-nums text-[10px] ${
            isActive ? 'text-slate-900/80' : 'text-slate-400'
          }`}
        >
          ({streakMinGames}+)
        </span>
      );
    }
    if (id === 'experience_metrics') {
      return (
        <span
          className={`font-mono tabular-nums text-[10px] ${
            isActive ? 'text-slate-900/80' : 'text-slate-400'
          }`}
        >
          ({simpleMetricsCount})
        </span>
      );
    }
    if (id === 'sidebar_menu') {
      return (
        <span
          className={`font-mono tabular-nums text-[10px] ${
            isActive ? 'text-slate-900/80' : 'text-slate-400'
          }`}
        >
          ({sidebarGroupsCount})
        </span>
      );
    }
    if (id === 'archive' && archiveHealth && archiveHealth.issues.length > 0) {
      return (
        <span
          className={`font-mono tabular-nums text-[10px] font-bold ${
            isActive
              ? 'text-slate-950'
              : archiveHealth.status === 'error'
              ? 'text-rose-400'
              : 'text-amber-400'
          }`}
        >
          ({archiveHealth.issues.length})
        </span>
      );
    }
    return null;
  };

  const renderNavButton = (id: AdminZoneSection) => {
    const meta = ADMIN_MENU_ITEM_BY_ID[id];
    const Icon = SECTION_ICONS[id];
    const isActive = activeSection === id;

    return (
      <button
        key={id}
        type="button"
        title={meta.description}
        onClick={() => onSelectSection(id)}
        className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
          isActive
            ? 'bg-orange-500 text-slate-950 shadow-sm'
            : 'text-slate-300 hover:text-white hover:bg-[#182338]'
        }`}
      >
        <Icon className="w-3.5 h-3.5 shrink-0" />
        <span>{meta.label}</span>
        {renderSectionSuffix(id, isActive)}
      </button>
    );
  };

  return (
    <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-3.5 space-y-3 shadow-lg min-w-0 max-w-full">
      {/* Top Row: Context Title + Reorder & Lock Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#1E293B] pb-2.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
          <span className="text-xs font-bold text-orange-400 whitespace-nowrap shrink-0">
            Zona Privada Admin
          </span>
          <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
            ·
          </span>
          <span className="text-xs text-slate-300 font-medium truncate">
            {activeMeta?.label}
          </span>
          {activeMeta?.description && (
            <>
              <span className="text-slate-600 hidden md:inline" aria-hidden="true">
                —
              </span>
              <span className="text-[11px] text-slate-400 hidden md:inline truncate">
                {activeMeta.description}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isReordering && !usingDefaultSimilarityOrder && (
            <span className="text-[11px] text-slate-400 hidden sm:inline whitespace-nowrap">
              Orden personalizado
            </span>
          )}

          {!isReordering ? (
            <button
              type="button"
              onClick={handleEnterReorder}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#0B1120] hover:bg-[#182338] border border-[#1E293B] hover:border-orange-500/40 text-slate-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-orange-400 shrink-0" />
              <span>Ordenar menú</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCancelReorder}
              disabled={savingOrder}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#0B1120] hover:bg-[#182338] border border-[#1E293B] text-slate-300 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <X className="w-3.5 h-3.5" />
              <span>Salir de orden</span>
            </button>
          )}

          <button
            type="button"
            onClick={onLockSession}
            className="min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 bg-[#0B1120] hover:bg-rose-500/10 border border-[#1E293B] hover:border-rose-500/40 text-rose-400 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Bloquear sesión</span>
          </button>
        </div>
      </div>

      {/* Save/Reset Feedback */}
      {orderFeedback && (
        <div
          role="status"
          className={`rounded-lg px-3 py-2 text-xs border flex items-center justify-between gap-2 ${
            orderFeedback.kind === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{orderFeedback.text}</span>
          </div>
          <button
            type="button"
            onClick={onDismissOrderFeedback}
            className="text-slate-400 hover:text-slate-200 p-0.5 shrink-0"
            aria-label="Cerrar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Reorder Mode vs Standard Navigation Mode */}
      {isReordering ? (
        <div className="space-y-3">
          <div className="bg-[#0B1120] border border-orange-500/30 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs font-semibold text-orange-300">
                Personalizar orden del menú superior
              </p>
              <p className="text-[11px] text-slate-400">
                Arrastra cualquier pestaña a su nueva posición o muévela con las flechas ← / →. Al guardar se sincroniza en tu cuenta Admin.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={savingOrder || isDefaultAdminMenuOrder(draftOrder)}
                onClick={() => void handleRestoreSimilarity()}
                className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#131C2E] hover:bg-[#182338] border border-[#1E293B] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap disabled:opacity-45"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Orden por similitud</span>
              </button>

              <button
                type="button"
                disabled={savingOrder}
                onClick={handleCancelReorder}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#131C2E] hover:bg-[#182338] border border-[#1E293B] text-xs font-medium text-slate-300 transition-colors whitespace-nowrap disabled:opacity-45"
              >
                Cancelar
              </button>

              <button
                type="button"
                disabled={savingOrder || !isDraftDirty}
                onClick={() => void handleCommitReorder()}
                className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 font-semibold text-xs transition-colors whitespace-nowrap disabled:opacity-45"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingOrder ? 'Guardando...' : 'Guardar orden'}</span>
              </button>
            </div>
          </div>

          {/* Draggable / Arrow-Sortable Grid */}
          <div className="flex flex-wrap items-center gap-1.5 bg-[#0B1120] border border-[#1E293B] p-2 rounded-lg">
            {draftOrder.map((id, idx) => {
              const meta = ADMIN_MENU_ITEM_BY_ID[id];
              const Icon = SECTION_ICONS[id];
              const isDragging = draggedId === id;
              const isDropTarget = dragOverId === id && draggedId !== id;

              return (
                <div
                  key={id}
                  draggable
                  onDragStart={(e) => {
                    setDraggedId(id);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', id);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverId !== id) setDragOverId(id);
                  }}
                  onDragLeave={() => {
                    if (dragOverId === id) setDragOverId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const source =
                      draggedId ||
                      (e.dataTransfer.getData('text/plain') as AdminZoneSection);
                    if (source && source !== id) {
                      setDraftOrder((prev) =>
                        reorderAdminMenuList(prev, source, id)
                      );
                    }
                    setDraggedId(null);
                    setDragOverId(null);
                  }}
                  onDragEnd={() => {
                    setDraggedId(null);
                    setDragOverId(null);
                  }}
                  className={`inline-flex items-center gap-1 pl-1.5 pr-1 py-1 rounded-md border text-xs select-none cursor-grab active:cursor-grabbing transition-all ${
                    isDragging
                      ? 'opacity-45 bg-[#182338] border-orange-500/60'
                      : isDropTarget
                      ? 'bg-orange-500/15 border-orange-400 ring-1 ring-orange-400/50 text-white'
                      : 'bg-[#131C2E] border-[#1E293B] hover:border-slate-500 text-slate-200'
                  }`}
                >
                  <GripVertical className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className="font-mono tabular-nums text-[10px] text-orange-400 font-semibold w-4">
                    {idx + 1}
                  </span>
                  <Icon className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                  <span className="font-medium whitespace-nowrap pr-1">
                    {meta.label}
                  </span>
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() =>
                      setDraftOrder((prev) =>
                        moveAdminMenuItemByOffset(prev, id, -1)
                      )
                    }
                    aria-label={`Mover ${meta.label} a la izquierda`}
                    className="p-0.5 rounded hover:bg-[#0B1120] text-slate-400 hover:text-white disabled:opacity-25"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === draftOrder.length - 1}
                    onClick={() =>
                      setDraftOrder((prev) =>
                        moveAdminMenuItemByOffset(prev, id, 1)
                      )
                    }
                    aria-label={`Mover ${meta.label} a la derecha`}
                    className="p-0.5 rounded hover:bg-[#0B1120] text-slate-400 hover:text-white disabled:opacity-25"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : usingDefaultSimilarityOrder ? (
        /* Similarity-Grouped Navigation View */
        <div className="flex flex-wrap items-stretch gap-2">
          {ADMIN_MENU_GROUPS.map((group) => {
            const groupItems = menuOrder.filter(
              (id) => ADMIN_MENU_ITEM_BY_ID[id]?.groupId === group.id
            );
            if (groupItems.length === 0) return null;
            return (
              <div
                key={group.id}
                className="bg-[#0B1120] border border-[#1E293B] rounded-lg px-2 py-1.5 flex flex-col gap-1 min-w-0"
              >
                <span className="text-[10px] font-medium text-slate-400 px-1.5 whitespace-nowrap">
                  {group.label}
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {groupItems.map((id) => renderNavButton(id))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* User's Custom Sequence View */
        <div className="flex flex-wrap items-center gap-1 bg-[#0B1120] border border-[#1E293B] p-1.5 rounded-lg">
          {menuOrder.map((id) => renderNavButton(id))}
        </div>
      )}
    </div>
  );
}
