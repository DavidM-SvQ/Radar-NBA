import { useEffect, useMemo, useRef, useState, type ComponentType, type Dispatch, type SetStateAction } from "react";
import {
  Activity,
  Bell,
  BellRing,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Compass,
  Gamepad2,
  Layers,
  LayoutGrid,
  Lock,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Rows3,
  Rows4,
  Search,
  Shield,
  SlidersHorizontal,
  Star,
  Sun,
  Users,
  X,
} from "lucide-react";
import { useColorMode } from "../../context/ColorModeContext";
import { useVisualDensity } from "../../context/VisualDensityContext";
import type {
  ActiveSection,
  ExperienceMode,
  ScoreboardGame,
} from "../../types/nba";
import {
  HOME_LAYOUT_CHANGE_EVENT,
  filterAvailableRecentSections,
  persistCollapsedSidebarGroups,
  persistUserHomeLayoutOverride,
  readCollapsedSidebarGroups,
  readUserHomeLayoutOverride,
  resolveEffectiveHomeLayout,
  type HomeLayoutMode,
} from "../../utils/navigationUxPrefs";
import { TeamLogo } from "../NbaVisuals";
import { PWAInstallButton } from "../pwa/PWAInstallButton";
import { SpecialEventBrandEmblem } from "../SpecialEventPixelArt";
import { UserHeaderButton } from "../auth/UserHeaderButton";
import {
  GlobalCommandPalette,
  preloadSectionChunk,
} from "./appLazyViews";

export interface NavItemMeta {
  id: ActiveSection;
  label: string;
  icon: ComponentType<{ className?: string }>;
  count?: number;
}

export interface V3NavGroup {
  id: string;
  label: string;
  items: NavItemMeta[];
}

export interface RecentCompletedScoreboard {
  date: string;
  games: ScoreboardGame[];
}

export interface AppSidebarAndMobileDrawerProps {
  isV2: boolean;
  isV3: boolean;
  loading: boolean;
  activeSection: ActiveSection;
  experienceMode: ExperienceMode;
  v3SidebarCollapsed: boolean;
  v3NavGroups: V3NavGroup[];
  orderedVisibleNavItems: NavItemMeta[];
  recentCompletedScoreboard: RecentCompletedScoreboard;
  recentSections?: ActiveSection[];
  mobileMenuOpen: boolean;
  gamesEnabled: boolean;
  watchlistCount: number;
  setMobileMenuOpen: Dispatch<SetStateAction<boolean>>;
  setCommandPaletteOpen?: Dispatch<SetStateAction<boolean>>;
  handleToggleV3Sidebar: () => void;
  handleChangeExperienceMode: (mode: ExperienceMode) => void;
  handleNavigateSection: (section: ActiveSection, opts?: { replace?: boolean }) => void;
  handleOpenGamedayDate: (dateIso: string) => void;
}

export function AppSidebarAndMobileDrawer(props: AppSidebarAndMobileDrawerProps) {
  const {
    isV2,
    isV3,
    loading,
    activeSection,
    experienceMode,
    v3SidebarCollapsed,
    v3NavGroups,
    orderedVisibleNavItems,
    recentCompletedScoreboard,
    recentSections = [],
    mobileMenuOpen,
    gamesEnabled,
    watchlistCount,
    setMobileMenuOpen,
    setCommandPaletteOpen,
    handleToggleV3Sidebar,
    handleChangeExperienceMode,
    handleNavigateSection,
    handleOpenGamedayDate,
  } = props;
  const { density, setDensity } = useVisualDensity();
  const { colorMode, setColorMode } = useColorMode();
  const [mobileScoreboardExpanded, setMobileScoreboardExpanded] = useState(false);
  const [launcherQuery, setLauncherQuery] = useState('');
  const [collapsedGroupIds, setCollapsedGroupIds] = useState<string[]>(() =>
    readCollapsedSidebarGroups()
  );

  useEffect(() => {
    if (!mobileMenuOpen) {
      setLauncherQuery('');
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen, setMobileMenuOpen]);

  const toggleGroupCollapsed = (groupId: string) => {
    setCollapsedGroupIds((prev) => {
      const next = prev.includes(groupId)
        ? prev.filter((id) => id !== groupId)
        : [...prev, groupId];
      persistCollapsedSidebarGroups(next);
      return next;
    });
  };

  const navItemById = useMemo(() => {
    const map = new Map<ActiveSection, NavItemMeta>();
    for (const item of orderedVisibleNavItems) {
      map.set(item.id, item);
    }
    map.set('my_nba', { id: 'my_nba', label: 'Mi NBA', icon: Star, count: watchlistCount > 0 ? watchlistCount : undefined });
    if (gamesEnabled) {
      map.set('games', { id: 'games', label: 'Juegos NBA', icon: Gamepad2 });
    }
    return map;
  }, [orderedVisibleNavItems, watchlistCount, gamesEnabled]);

  const recentNavItems = useMemo(() => {
    const available = new Set<ActiveSection>(Array.from(navItemById.keys()));
    const ids = filterAvailableRecentSections(recentSections, available, activeSection, 4);
    return ids
      .map((id) => navItemById.get(id))
      .filter((item): item is NavItemMeta => Boolean(item));
  }, [recentSections, navItemById, activeSection]);

  const normalizedLauncherQuery = launcherQuery.trim().toLowerCase();
  const filteredMobileGroups = useMemo(() => {
    if (!normalizedLauncherQuery) return v3NavGroups;
    return v3NavGroups
      .map((group) => ({
        ...group,
        items: group.items.filter(
          (item) =>
            item.label.toLowerCase().includes(normalizedLauncherQuery) ||
            group.label.toLowerCase().includes(normalizedLauncherQuery)
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [v3NavGroups, normalizedLauncherQuery]);

  return (
    <>
      {/* Desktop Sidebar */}
      {isV3 ? (
        <aside
          className={`hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 bg-[#080E1C] border-r border-slate-400/10 z-30 transition-[width] duration-200 ease-out ${
            v3SidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-64'
          }`}
        >
          {/* Brand + Collapse Toggle */}
          <div
            className={`h-14 flex items-center border-b border-slate-400/10 shrink-0 ${
              v3SidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
            }`}
          >
            {!v3SidebarCollapsed ? (
              <div className="flex items-center gap-2 min-w-0">
                <SpecialEventBrandEmblem />
                <span className="font-display text-base font-bold tracking-tight text-slate-100 whitespace-nowrap">
                  Radar<span className="text-amber-400">NBA</span>
                </span>
                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/25 text-[10.5px] font-mono font-bold uppercase tracking-wider shrink-0">
                  3.0
                </span>
              </div>
            ) : null}

            <button
              type="button"
              onClick={handleToggleV3Sidebar}
              aria-label={
                v3SidebarCollapsed
                  ? 'Expandir barra lateral'
                  : 'Contraer barra lateral'
              }
              title={
                v3SidebarCollapsed
                  ? 'Expandir barra lateral'
                  : 'Contraer barra lateral'
              }
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-[#14213A] transition-colors shrink-0"
            >
              {v3SidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4 text-sky-400" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </div>

          {/* Detail Level Switcher */}
          {!v3SidebarCollapsed ? (
            <div className="px-3 py-3 border-b border-slate-400/10 space-y-1.5 shrink-0">
              <div className="px-1 flex items-center justify-between gap-2">
                <p className="text-[11px] font-medium text-slate-400">
                  Nivel de detalle
                </p>
                {activeSection !== 'glossary' && (
                  <button
                    type="button"
                    onClick={() => handleNavigateSection('glossary')}
                    className="text-[11px] text-amber-400 hover:text-amber-300 font-medium transition-colors whitespace-nowrap"
                  >
                    Guía →
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#E2EAF4] dark:bg-[#060A13] border border-[#CBD8E8] dark:border-slate-400/10 rounded-lg">
                <button
                  type="button"
                  onClick={() => handleChangeExperienceMode('simple')}
                  className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    experienceMode === 'simple'
                      ? 'bg-orange-500 text-white dark:text-slate-950 font-semibold'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  Sencillo
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeExperienceMode('advanced')}
                  className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    experienceMode === 'advanced'
                      ? 'bg-orange-500 text-white dark:text-slate-950 font-semibold'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  Avanzado
                </button>
              </div>
            </div>
          ) : (
            <div className="px-2 py-2.5 border-b border-slate-400/10 flex justify-center shrink-0">
              <button
                type="button"
                onClick={() =>
                  handleChangeExperienceMode(
                    experienceMode === 'simple' ? 'advanced' : 'simple'
                  )
                }
                aria-label={`Cambiar nivel de detalle (actual: ${
                  experienceMode === 'simple' ? 'Sencillo' : 'Avanzado'
                })`}
                title={`Nivel actual: ${
                  experienceMode === 'simple' ? 'Sencillo' : 'Avanzado'
                } (pulsa para cambiar)`}
                className="w-11 h-8 rounded-lg bg-[#0D1526] border border-slate-400/15 hover:border-amber-400/50 text-[10px] font-mono font-bold text-amber-300 transition-colors"
              >
                {experienceMode === 'simple' ? 'SENC' : 'AVZ'}
              </button>
            </div>
          )}

          {/* Grouped Navigation */}
          <nav
            aria-label="Navegación principal"
            className={`flex-1 overflow-y-auto ${
              v3SidebarCollapsed ? 'px-2 py-3 space-y-3' : 'px-3 py-3 space-y-3.5'
            }`}
          >
            {v3NavGroups.map((group, gIdx) => {
              const hasActiveItem = group.items.some((i) => i.id === activeSection);
              const isGroupCollapsed =
                !v3SidebarCollapsed &&
                !hasActiveItem &&
                collapsedGroupIds.includes(group.id);
              return (
              <div
                key={group.id}
                className={
                  v3SidebarCollapsed && gIdx > 0
                    ? 'pt-2.5 border-t border-slate-400/10 space-y-1'
                    : 'space-y-1'
                }
              >
                {!v3SidebarCollapsed && (
                  <button
                    type="button"
                    onClick={() => toggleGroupCollapsed(group.id)}
                    aria-expanded={!isGroupCollapsed}
                    className="w-full px-2.5 pb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.11em] text-slate-500 hover:text-slate-300 transition-colors"
                  >
                    <span>{group.label}</span>
                    {isGroupCollapsed ? (
                      <ChevronRight className="w-3 h-3 text-slate-500" />
                    ) : (
                      <ChevronDown className="w-3 h-3 text-slate-500/70" />
                    )}
                  </button>
                )}

                {!isGroupCollapsed && group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={
                        v3SidebarCollapsed
                          ? `${group.label} · ${item.label}${
                              typeof item.count === 'number' && !loading
                                ? ` (${item.count})`
                                : ''
                            }`
                          : undefined
                      }
                      aria-label={item.label}
                      onMouseEnter={() => preloadSectionChunk(item.id)}
                      onFocus={() => preloadSectionChunk(item.id)}
                      onClick={() => handleNavigateSection(item.id)}
                      className={`group relative w-full flex items-center rounded-lg text-[13px] font-medium transition-all whitespace-nowrap ${
                        v3SidebarCollapsed
                          ? 'justify-center px-0 py-2.5'
                          : 'justify-between px-2.5 py-2'
                      } ${
                        active
                          ? 'bg-gradient-to-r from-amber-500/18 via-amber-500/10 to-transparent text-amber-300 font-semibold border border-amber-400/30 shadow-sm'
                          : 'text-slate-300 hover:text-white hover:bg-[#14213A]/85 border border-transparent'
                      }`}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-amber-400"
                        />
                      )}
                      <span
                        className={`flex items-center min-w-0 ${
                          v3SidebarCollapsed ? 'justify-center' : 'gap-2.5'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active
                              ? 'text-amber-400'
                              : 'text-slate-400 group-hover:text-slate-200'
                          }`}
                        />
                        {!v3SidebarCollapsed && (
                          <span className="truncate">{item.label}</span>
                        )}
                      </span>
                      {!v3SidebarCollapsed &&
                        typeof item.count === 'number' &&
                        !loading && (
                          <span
                            className={`font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded ${
                              active
                                ? 'bg-amber-400/15 text-amber-200'
                                : 'text-slate-400'
                            }`}
                          >
                            {item.count}
                          </span>
                        )}
                    </button>
                  );
                })}
              </div>
              );
            })}
          </nav>

          {/* Clean Discreet Admin Footer */}
          <div
            className={`border-t border-slate-400/10 bg-[#060A13]/75 flex items-center text-[11px] text-slate-500 shrink-0 ${
              v3SidebarCollapsed ? 'justify-center py-2.5 px-2' : 'justify-between px-4 py-2.5'
            }`}
          >
            {!v3SidebarCollapsed && (
              <span className="font-medium text-slate-400">Broadcast 3.0</span>
            )}
            <button
              type="button"
              onClick={() => handleNavigateSection('fantasy_espn')}
              aria-label="Abrir Zona Admin / Privada"
              className="inline-flex items-center gap-1 text-slate-400 hover:text-amber-300 font-mono transition-colors"
              title="Zona Admin / Privada"
            >
              <Lock className="w-3.5 h-3.5" />
              {!v3SidebarCollapsed && <span>Admin</span>}
            </button>
          </div>
        </aside>
      ) : (
        <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#0F172A] border-r border-[#1E293B] z-30">
          <div className="h-14 px-5 flex items-center gap-2 border-b border-[#1E293B]">
            <SpecialEventBrandEmblem />
            <span className="font-display text-base font-bold tracking-tight text-slate-100 whitespace-nowrap">
              {isV2 ? (
                <>
                  Radar<span className="text-amber-400">NBA</span>
                </>
              ) : (
                'RadarNBA'
              )}
            </span>
          </div>

          {/* Global Detail Level Switcher in Sidebar */}
          <div className="px-3 py-3 border-b border-[#1E293B] space-y-1.5">
            <div className="px-1 flex items-center justify-between gap-2">
              <p className="text-[11px] font-medium text-slate-400">Nivel de detalle</p>
              {activeSection !== 'glossary' && (
                <button
                  type="button"
                  onClick={() => handleNavigateSection('glossary')}
                  className="text-[11px] text-orange-400 hover:text-orange-300 font-medium transition-colors whitespace-nowrap"
                >
                  Guía →
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
              <button
                type="button"
                onClick={() => handleChangeExperienceMode('simple')}
                className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  experienceMode === 'simple'
                    ? 'bg-orange-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Sencillo
              </button>
              <button
                type="button"
                onClick={() => handleChangeExperienceMode('advanced')}
                className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  experienceMode === 'advanced'
                    ? 'bg-orange-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Avanzado
              </button>
            </div>
          </div>

          <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
            {orderedVisibleNavItems.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => preloadSectionChunk(item.id)}
                  onFocus={() => preloadSectionChunk(item.id)}
                  onClick={() => handleNavigateSection(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-[#131C2E]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && !loading && (
                    <span
                      className={`font-mono tabular-nums text-xs ${
                        active ? 'text-slate-950/80' : 'text-slate-400'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Recent Completed Scoreboard Compact Panel in Sidebar Bottom */}
          <div className="p-4 border-t border-[#1E293B] space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-medium text-slate-300 truncate">
                Marcadores recientes
                {recentCompletedScoreboard.date ? (
                  <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                    · {recentCompletedScoreboard.date.slice(5).split('-').reverse().join('/')}
                  </span>
                ) : null}
              </span>
              <button
                type="button"
                onClick={() =>
                  recentCompletedScoreboard.date
                    ? handleOpenGamedayDate(recentCompletedScoreboard.date)
                    : handleNavigateSection('gameday')
                }
                className="text-orange-400 hover:text-orange-300 font-medium transition-colors whitespace-nowrap shrink-0"
              >
                Analizar →
              </button>
            </div>
            {recentCompletedScoreboard.games.length === 0 ? (
              <p className="text-xs text-slate-500">Sin partidos finalizados recientes.</p>
            ) : (
              <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                {recentCompletedScoreboard.games.slice(0, 6).map((g) => {
                  const awayWon = g.awayScore > g.homeScore;
                  const homeWon = g.homeScore > g.awayScore;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() =>
                        g.date
                          ? handleOpenGamedayDate(g.date)
                          : handleNavigateSection('gameday')
                      }
                      className="w-full flex items-center justify-between text-xs py-1 border-b border-[#1E293B]/60 last:border-b-0 hover:text-orange-300 transition-colors text-left"
                    >
                      <span className="inline-flex items-center gap-1.5 text-slate-300 font-medium whitespace-nowrap">
                        <TeamLogo abbr={g.awayAbbr} size="xs" />
                        <span className={awayWon ? 'text-slate-100 font-semibold' : 'text-slate-400'}>
                          {g.awayAbbr}
                        </span>
                        <span className="text-slate-500">@</span>
                        <TeamLogo abbr={g.homeAbbr} size="xs" />
                        <span className={homeWon ? 'text-slate-100 font-semibold' : 'text-slate-400'}>
                          {g.homeAbbr}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        {g.awayScore}-{g.homeScore}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Discreet Admin Footer Button */}
          <div className="px-4 py-2 border-t border-[#1E293B] bg-[#0B1120]/70 flex items-center justify-between text-[11px] text-slate-500 shrink-0">
            <span>RadarNBA</span>
            <button
              type="button"
              onClick={() => handleNavigateSection('fantasy_espn')}
              className="inline-flex items-center gap-1 text-slate-500 hover:text-orange-400 font-mono transition-colors"
              title="Zona Admin / Privada"
            >
              <Lock className="w-3 h-3" />
              <span>Admin</span>
            </button>
          </div>
        </aside>
      )}

      {/* Mobile Visual Launcher Sheet ("Más vistas") */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Explorar secciones de RadarNBA"
        >
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-h-[88dvh] bg-[#0F172A] border-t border-[#283548] rounded-t-2xl shadow-2xl flex flex-col pb-safe overflow-hidden">
            {/* Drag Handle */}
            <div className="pt-2.5 pb-1 flex justify-center shrink-0">
              <span className="w-10 h-1 rounded-full bg-slate-600/70" aria-hidden="true" />
            </div>

            {/* Launcher Header */}
            <div className="px-4 pb-2.5 flex items-center justify-between gap-2 border-b border-[#1E293B] shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <SpecialEventBrandEmblem />
                <span className="font-display text-sm font-bold text-slate-100 whitespace-nowrap">
                  {isV2 || isV3 ? (
                    <>
                      Radar<span className="text-amber-400">NBA</span>
                    </>
                  ) : (
                    'RadarNBA'
                  )}
                </span>
                <span className="text-[11px] text-slate-400 truncate">
                  · Explorar vistas
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {setCommandPaletteOpen && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void GlobalCommandPalette.preload();
                      setCommandPaletteOpen(true);
                    }}
                    className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg bg-[#131C2E] border border-[#1E293B] text-[11px] font-medium text-slate-200 active:bg-[#182338]"
                  >
                    <Search className="w-3.5 h-3.5 text-orange-400" />
                    <span>Jugador / Eq.</span>
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Cerrar menú"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-9 h-9 -mr-1.5 flex items-center justify-center rounded-lg text-slate-400 hover:text-white active:bg-[#131C2E]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Instant Section Filter Bar */}
            <div className="px-3.5 py-2 border-b border-[#1E293B]/80 bg-[#0B1120]/55 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={launcherQuery}
                  onChange={(e) => setLauncherQuery(e.target.value)}
                  placeholder="Filtrar sección (ej. Trade, Duelo, Playoffs, Draft)…"
                  aria-label="Filtrar secciones del menú"
                  className="w-full h-9 pl-8 pr-8 rounded-lg bg-[#131C2E] border border-[#1E293B] focus:border-orange-500/70 focus:outline-none text-xs text-slate-100 placeholder:text-slate-500"
                />
                {launcherQuery && (
                  <button
                    type="button"
                    onClick={() => setLauncherQuery('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Visual Grid Launcher Body */}
            <nav
              aria-label="Navegación móvil en cuadrícula"
              className="flex-1 min-h-0 px-3.5 py-3 space-y-4 overflow-y-auto overscroll-contain"
            >
              {/* Google Account & Cloud Sync Strip */}
              {!normalizedLauncherQuery && (
                <UserHeaderButton
                  variant="drawer"
                  onAfterClick={() => setMobileMenuOpen(false)}
                />
              )}

              {/* Recientes Strip */}
              {!normalizedLauncherQuery && recentNavItems.length > 0 && (
                <div className="space-y-1.5">
                  <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-slate-400">
                    <Clock className="w-3 h-3 text-amber-400" />
                    <span>Vistas recientes</span>
                  </p>
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {recentNavItems.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={`mob-recent-${item.id}`}
                          type="button"
                          onClick={() => handleNavigateSection(item.id)}
                          className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#131C2E] active:bg-[#182338] border border-amber-500/25 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0"
                        >
                          <Icon className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quick Highlights (Mi NBA + Juegos) */}
              {!normalizedLauncherQuery && (
                <div className={`grid gap-2 ${gamesEnabled ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  <button
                    type="button"
                    onClick={() => handleNavigateSection('my_nba')}
                    className={`min-h-[48px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-left transition-colors ${
                      activeSection === 'my_nba'
                        ? 'bg-amber-500/18 border-amber-400/50 text-amber-300'
                        : 'bg-[#131C2E] border-amber-500/25 text-slate-100 active:bg-[#182338]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-amber-500/15 flex items-center justify-center shrink-0">
                        <Star className="w-4 h-4 text-amber-400 fill-amber-400/25" />
                      </span>
                      <span className="text-xs font-semibold truncate">Mi NBA</span>
                    </span>
                    {watchlistCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 font-mono text-[10.5px] font-semibold shrink-0">
                        {watchlistCount}
                      </span>
                    )}
                  </button>
                  {gamesEnabled && (
                    <button
                      type="button"
                      onClick={() => handleNavigateSection('games')}
                      className={`min-h-[48px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-left transition-colors ${
                        activeSection === 'games'
                          ? 'bg-orange-500/20 border-orange-400/50 text-orange-300'
                          : 'bg-[#131C2E] border-orange-500/25 text-slate-100 active:bg-[#182338]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="w-7 h-7 rounded-lg bg-orange-500/15 flex items-center justify-center shrink-0">
                          <Gamepad2 className="w-4 h-4 text-orange-400" />
                        </span>
                        <span className="text-xs font-semibold truncate">Juegos NBA</span>
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* Grouped 2-Column Visual Tiles */}
              {filteredMobileGroups.length === 0 ? (
                <div className="py-6 text-center space-y-2">
                  <p className="text-xs text-slate-400">
                    No hay secciones que coincidan con «{launcherQuery}».
                  </p>
                  {setCommandPaletteOpen && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        void GlobalCommandPalette.preload();
                        setCommandPaletteOpen(true);
                      }}
                      className="text-xs font-semibold text-orange-400"
                    >
                      Buscar jugadores o equipos en el buscador global →
                    </button>
                  )}
                </div>
              ) : (
                filteredMobileGroups.map((group) => (
                  <div key={group.id} className="space-y-1.5">
                    <p className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-slate-500 px-0.5">
                      {group.label}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = activeSection === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onMouseEnter={() => preloadSectionChunk(item.id)}
                            onFocus={() => preloadSectionChunk(item.id)}
                            onClick={() => handleNavigateSection(item.id)}
                            className={`min-h-[48px] px-2.5 py-2 rounded-xl border flex items-center gap-2 text-left transition-colors ${
                              active
                                ? 'bg-amber-500/15 border-amber-400/45 text-amber-300 font-semibold'
                                : 'bg-[#131C2E] border-[#1E293B] text-slate-200 active:bg-[#182338]'
                            }`}
                          >
                            <span
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                active
                                  ? 'bg-amber-500/20 text-amber-300'
                                  : 'bg-[#0B1120] text-slate-400'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5 shrink-0" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-[12px] leading-tight truncate">
                                {item.label}
                              </span>
                              {typeof item.count === 'number' && !loading && (
                                <span
                                  className={`block font-mono tabular-nums text-[10px] mt-0.5 ${
                                    active ? 'text-amber-200/90' : 'text-slate-400'
                                  }`}
                                >
                                  {item.count}
                                </span>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </nav>

            {/* Collapsible Mobile Scoreboard Summary (Collapsed by default) */}
            <div className="border-t border-[#1E293B] shrink-0 bg-[#0B1120]/50">
              <button
                type="button"
                onClick={() => setMobileScoreboardExpanded((prev) => !prev)}
                aria-expanded={mobileScoreboardExpanded}
                className="w-full px-4 py-2 flex items-center justify-between text-[11.5px] text-slate-300 hover:text-white transition-colors"
              >
                <span className="font-medium truncate">
                  Marcadores recientes
                  {recentCompletedScoreboard.date ? (
                    <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                      · {recentCompletedScoreboard.date.slice(5).split('-').reverse().join('/')}
                    </span>
                  ) : null}
                </span>
                <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 shrink-0">
                  <span className="font-mono tabular-nums">
                    {recentCompletedScoreboard.games.length} PJ
                  </span>
                  {mobileScoreboardExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </span>
              </button>
              {mobileScoreboardExpanded && (
                <div className="px-4 pb-2.5 space-y-1 max-h-36 overflow-y-auto border-t border-[#1E293B]/70 pt-1.5">
                  {recentCompletedScoreboard.games.length === 0 ? (
                    <p className="text-[11px] text-slate-500 py-1">
                      Sin partidos finalizados recientes.
                    </p>
                  ) : (
                    recentCompletedScoreboard.games.slice(0, 6).map((g) => {
                      const awayWon = g.awayScore > g.homeScore;
                      const homeWon = g.homeScore > g.awayScore;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() =>
                            g.date
                              ? handleOpenGamedayDate(g.date)
                              : handleNavigateSection('gameday')
                          }
                          className="w-full flex items-center justify-between text-xs py-1 border-b border-[#1E293B]/60 last:border-b-0 hover:text-orange-300 transition-colors text-left"
                        >
                          <span className="inline-flex items-center gap-1.5 text-slate-300 font-medium whitespace-nowrap">
                            <TeamLogo abbr={g.awayAbbr} size="xs" />
                            <span
                              className={
                                awayWon ? 'text-slate-100 font-semibold' : 'text-slate-400'
                              }
                            >
                              {g.awayAbbr}
                            </span>
                            <span className="text-slate-500">@</span>
                            <TeamLogo abbr={g.homeAbbr} size="xs" />
                            <span
                              className={
                                homeWon ? 'text-slate-100 font-semibold' : 'text-slate-400'
                              }
                            >
                              {g.homeAbbr}
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-slate-300 whitespace-nowrap">
                            {g.awayScore}-{g.homeScore}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Compact Preferences + PWA + Admin Footer */}
            <div className="px-3.5 py-2 border-t border-[#1E293B] bg-[#0B1120]/90 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    handleChangeExperienceMode(
                      experienceMode === 'simple' ? 'advanced' : 'simple'
                    )
                  }
                  className={`h-8 px-2 inline-flex items-center gap-1 rounded-lg border text-[11px] font-medium ${
                    experienceMode === 'advanced'
                      ? 'bg-orange-500/15 border-orange-400/40 text-orange-300'
                      : 'bg-[#131C2E] border-[#1E293B] text-slate-300'
                  }`}
                >
                  {experienceMode === 'advanced' ? (
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  ) : (
                    <BookOpen className="w-3.5 h-3.5" />
                  )}
                  <span>{experienceMode === 'advanced' ? 'Avanzado' : 'Sencillo'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDensity(density === 'compact' ? 'editorial' : 'compact')
                  }
                  aria-label="Cambiar densidad visual"
                  title={`Densidad: ${density === 'compact' ? 'Compacta' : 'Editorial'}`}
                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#131C2E] border border-[#1E293B] text-slate-300"
                >
                  {density === 'compact' ? (
                    <Rows4 className="w-3.5 h-3.5 text-amber-300" />
                  ) : (
                    <Rows3 className="w-3.5 h-3.5 text-sky-300" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setColorMode(colorMode === 'dark' ? 'light' : 'dark')
                  }
                  aria-label="Cambiar tema de color"
                  title={`Tema: ${colorMode === 'light' ? 'Claro' : 'Oscuro'}`}
                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#131C2E] border border-[#1E293B] text-slate-300"
                >
                  {colorMode === 'light' ? (
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                  ) : (
                    <Moon className="w-3.5 h-3.5 text-sky-400" />
                  )}
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <div className="empty:hidden">
                  <PWAInstallButton
                    variant="header"
                    onAction={() => setMobileMenuOpen(false)}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleNavigateSection('fantasy_espn')}
                  className="h-8 px-2 inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-orange-400 font-mono transition-colors"
                  title="Zona Admin / Privada"
                >
                  <Lock className="w-3 h-3" />
                  <span>Admin</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export interface AppTopHeaderProps {
  isV3: boolean;
  loading: boolean;
  refreshing: boolean;
  awardsLoading: boolean;
  milestonesLoading: boolean;
  isRefreshIrrelevantView: boolean;
  refreshCooldownActive: boolean;
  lastManualSyncAt: number | null;
  activeSection: ActiveSection;
  activeNavMeta: NavItemMeta;
  activeGroupLabel: string | null;
  experienceMode: ExperienceMode;
  gamesEnabled: boolean;
  watchlistCount: number;
  defaultHomeLayout?: HomeLayoutMode;
  allowUserHomeLayoutSwitch?: boolean;
  browserNotifsActive?: boolean;
  browserNotifsUnreadCount?: number;
  onOpenBrowserNotifications?: () => void;
  setMobileMenuOpen: Dispatch<SetStateAction<boolean>>;
  setCommandPaletteOpen: Dispatch<SetStateAction<boolean>>;
  handleChangeExperienceMode: (mode: ExperienceMode) => void;
  handleNavigateSection: (section: ActiveSection, opts?: { replace?: boolean }) => void;
  handleManualRefresh: () => void;
}

export function AppTopHeader(props: AppTopHeaderProps) {
  const {
    isV3,
    loading,
    refreshing,
    awardsLoading,
    milestonesLoading,
    isRefreshIrrelevantView,
    refreshCooldownActive,
    lastManualSyncAt,
    activeSection,
    activeNavMeta,
    activeGroupLabel,
    experienceMode,
    gamesEnabled,
    watchlistCount,
    defaultHomeLayout = 'stacked',
    allowUserHomeLayoutSwitch = true,
    browserNotifsActive = false,
    browserNotifsUnreadCount = 0,
    onOpenBrowserNotifications,
    setMobileMenuOpen,
    setCommandPaletteOpen,
    handleChangeExperienceMode,
    handleNavigateSection,
    handleManualRefresh,
  } = props;
  const { density, isCompact, setDensity } = useVisualDensity();
  const { colorMode, isLight, setColorMode } = useColorMode();
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [userHomeLayoutOverride, setUserHomeLayoutOverride] =
    useState<HomeLayoutMode | null>(() => readUserHomeLayoutOverride());
  const prefsRef = useRef<HTMLDivElement | null>(null);

  const effectiveHomeLayout = resolveEffectiveHomeLayout(
    defaultHomeLayout,
    allowUserHomeLayoutSwitch,
    userHomeLayoutOverride
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onLayoutChange = (ev: Event) => {
      const detail = (ev as CustomEvent<HomeLayoutMode | null>).detail;
      if (detail === 'stacked' || detail === 'tabs' || detail === null) {
        setUserHomeLayoutOverride(detail);
      } else {
        setUserHomeLayoutOverride(readUserHomeLayoutOverride());
      }
    };
    window.addEventListener(HOME_LAYOUT_CHANGE_EVENT, onLayoutChange);
    return () => {
      window.removeEventListener(HOME_LAYOUT_CHANGE_EVENT, onLayoutChange);
    };
  }, []);

  useEffect(() => {
    if (!prefsOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (prefsRef.current && !prefsRef.current.contains(e.target as Node)) {
        setPrefsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPrefsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [prefsOpen]);

  return (
    // Strict Single-Row Contextual Top Header (48px on mobile + 56px bottom nav <= 13% viewport cap)
        <header className="sticky top-0 z-20 h-12 lg:h-14 bg-[#0B1120]/95 backdrop-blur-md border-b border-[#1E293B] px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-6">
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menú"
              className="lg:hidden min-w-[44px] min-h-[44px] -ml-1.5 flex items-center justify-center rounded-lg text-slate-300 hover:text-white active:bg-[#131C2E]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                {isV3 ? activeGroupLabel : 'RadarNBA'}
              </span>
              <span className="text-slate-600 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-display font-semibold text-slate-100 truncate text-sm sm:text-base">
                {activeNavMeta.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Global Command Palette Trigger (Ctrl+K / Cmd+K) */}
            <button
              type="button"
              onMouseEnter={() => void GlobalCommandPalette.preload()}
              onFocus={() => void GlobalCommandPalette.preload()}
              onClick={() => {
                void GlobalCommandPalette.preload();
                setCommandPaletteOpen(true);
              }}
              aria-label="Abrir buscador rápido global (Ctrl+K)"
              title="Buscador rápido: jugadores, equipos, vistas y duelos 1v1 (Ctrl+K / ⌘K)"
              className="inline-flex items-center justify-between gap-2 min-w-[40px] min-h-[38px] sm:min-w-0 sm:min-h-[36px] px-2.5 lg:px-3 py-1.5 text-xs font-medium rounded-lg border bg-[#131C2E] hover:bg-[#182338] border-[#1E293B] hover:border-[#283548] text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <span className="inline-flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                <span className="hidden lg:inline text-slate-400">
                  Buscar jugador, equipo, duelo…
                </span>
                <span className="hidden sm:inline lg:hidden text-slate-300">
                  Buscar
                </span>
              </span>
              <kbd className="hidden md:inline-block px-1.5 py-0.5 text-[10px] font-mono text-slate-400 bg-[#0B1120] border border-[#1E293B] rounded">
                Ctrl K
              </kbd>
            </button>

            {/* Games Platform Quick Icon Button (Desktop/Tablet; mobile has quick access in drawer & Vista menu) */}
            {gamesEnabled && (
              <button
                type="button"
                onMouseEnter={() => preloadSectionChunk('games')}
                onFocus={() => preloadSectionChunk('games')}
                onClick={() => handleNavigateSection('games')}
                aria-label="Abrir Juegos NBA"
                aria-current={activeSection === 'games' ? 'page' : undefined}
                title="Plataforma de Juegos NBA: ¿Quién es el Jugador?, Rejilla 3×3 y Quiniela"
                className={`hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors shrink-0 ${
                  activeSection === 'games'
                    ? 'bg-orange-500 border-orange-500 text-slate-950 shadow-sm'
                    : 'bg-[#131C2E] hover:bg-[#182338] border-[#1E293B] hover:border-orange-500/40 text-slate-200 hover:text-white'
                }`}
              >
                <Gamepad2
                  className={`w-4 h-4 shrink-0 ${
                    activeSection === 'games' ? 'text-slate-950' : 'text-orange-400'
                  }`}
                />
              </button>
            )}

            {/* Mi NBA Personalizada (Favorites Star Icon Button — visible sm+; in Vista menu & drawer on xs) */}
            <button
              type="button"
              onMouseEnter={() => preloadSectionChunk('my_nba')}
              onFocus={() => preloadSectionChunk('my_nba')}
              onClick={() => handleNavigateSection('my_nba')}
              aria-label={`Abrir Mi NBA (${watchlistCount} favoritos)`}
              aria-current={activeSection === 'my_nba' ? 'page' : undefined}
              title={`Mi NBA · Tus equipos y jugadores favoritos (${watchlistCount})`}
              className={`hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors shrink-0 ${
                activeSection === 'my_nba'
                  ? 'bg-amber-500 border-amber-400 text-slate-950 shadow-sm'
                  : 'bg-[#131C2E] hover:bg-[#182338] border-[#1E293B] hover:border-amber-400/50 text-slate-300 hover:text-white'
              }`}
            >
              <Star
                className={`w-4 h-4 shrink-0 ${
                  activeSection === 'my_nba'
                    ? 'fill-slate-950 text-slate-950'
                    : watchlistCount > 0
                    ? 'fill-amber-400/25 text-amber-400'
                    : 'text-amber-400'
                }`}
              />
            </button>

            {/* PWA In-App Install Prompt (Desktop/Android/iOS — auto-hides when installed) */}
            <div className="hidden sm:flex items-center shrink-0">
              <PWAInstallButton variant="header" />
            </div>

            {/* Browser Web Notifications Preferences Trigger */}
            {onOpenBrowserNotifications && (
              <button
                type="button"
                onClick={onOpenBrowserNotifications}
                aria-label={
                  browserNotifsActive
                    ? 'Notificaciones del navegador activas (abrir ajustes)'
                    : 'Configurar notificaciones del navegador'
                }
                title={
                  browserNotifsActive
                    ? 'Notificaciones del navegador activas · Juegos, Mi NBA, Hitos y Jornadas'
                    : 'Activar notificaciones del navegador (Juegos diarios, Mi NBA, Hitos)'
                }
                className={`relative inline-flex items-center justify-center min-w-[38px] min-h-[38px] sm:w-9 sm:h-9 sm:min-w-0 sm:min-h-0 rounded-lg border transition-colors shrink-0 ${
                  browserNotifsActive
                    ? 'bg-emerald-500/12 hover:bg-emerald-500/20 border-emerald-500/35 text-emerald-400'
                    : 'bg-[#131C2E] hover:bg-[#182338] border-[#1E293B] hover:border-orange-500/40 text-slate-300 hover:text-white'
                }`}
              >
                {browserNotifsActive ? (
                  <BellRing className="w-4 h-4 shrink-0" />
                ) : (
                  <Bell className="w-4 h-4 shrink-0" />
                )}
                {browserNotifsUnreadCount > 0 ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-orange-400 ring-2 ring-[#0B1120]"
                  />
                ) : browserNotifsActive ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-emerald-400"
                  />
                ) : null}
              </button>
            )}

            {/* Grouped Display Preferences Menu (Tema · Densidad · Nivel de detalle) */}
            <div ref={prefsRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setPrefsOpen((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={prefsOpen}
                aria-label="Preferencias de visualización: tema, densidad y nivel de detalle"
                title={`Vista: ${isLight ? 'Claro' : 'Oscuro'} · ${
                  isCompact ? 'Compacta Pro' : 'Editorial'
                } · ${experienceMode === 'simple' ? 'Sencillo' : 'Avanzado'}`}
                className={`inline-flex items-center justify-center gap-1.5 min-w-[40px] min-h-[38px] sm:min-h-[36px] px-2 sm:px-2.5 rounded-lg border transition-colors ${
                  prefsOpen
                    ? 'bg-sky-500/15 border-sky-400/50 text-sky-300'
                    : 'bg-[#131C2E] hover:bg-[#182338] border-[#1E293B] hover:border-[#283548] text-slate-300 hover:text-white'
                }`}
              >
                {isLight ? (
                  <Sun className="w-4 h-4 text-amber-500 shrink-0" />
                ) : (
                  <Moon className="w-4 h-4 text-sky-400 shrink-0" />
                )}
                <span className="hidden md:inline text-xs font-medium whitespace-nowrap">
                  Vista
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
                    prefsOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {prefsOpen && (
                <div
                  role="menu"
                  aria-label="Opciones de visualización y lectura"
                  className="absolute right-0 mt-1.5 w-64 rounded-xl bg-[#0F172A] border border-[#283548] shadow-xl p-3 space-y-3 z-40"
                >
                  {/* Color Mode */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
                      <span>Tema de color</span>
                      <span className="text-slate-300">
                        {isLight ? 'Editorial Paper' : 'Oscuro'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B1120] border border-[#1E293B]">
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={colorMode === 'dark'}
                        onClick={() => setColorMode('dark')}
                        className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          colorMode === 'dark'
                            ? 'bg-orange-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        <Moon className="w-3.5 h-3.5 shrink-0" />
                        <span>Oscuro</span>
                      </button>
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={colorMode === 'light'}
                        onClick={() => setColorMode('light')}
                        className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          colorMode === 'light'
                            ? 'bg-orange-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        <Sun className="w-3.5 h-3.5 shrink-0" />
                        <span>Claro</span>
                      </button>
                    </div>
                  </div>

                  {/* Visual Density */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
                      <span>Densidad de tablas</span>
                      <span className="text-slate-300">
                        {isCompact ? 'Compacta' : 'Editorial'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B1120] border border-[#1E293B]">
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={density === 'editorial'}
                        onClick={() => setDensity('editorial')}
                        className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          density === 'editorial'
                            ? 'bg-orange-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        <Rows3 className="w-3.5 h-3.5 shrink-0" />
                        <span>Editorial</span>
                      </button>
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={density === 'compact'}
                        onClick={() => setDensity('compact')}
                        className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          density === 'compact'
                            ? 'bg-orange-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        <Rows4 className="w-3.5 h-3.5 shrink-0" />
                        <span>Compacta</span>
                      </button>
                    </div>
                  </div>

                  {/* Detail Level */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
                      <span>Nivel de análisis</span>
                      <span className="text-slate-300">
                        {experienceMode === 'simple' ? 'Sencillo' : 'Avanzado'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B1120] border border-[#1E293B]">
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={experienceMode === 'simple'}
                        onClick={() => handleChangeExperienceMode('simple')}
                        className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          experienceMode === 'simple'
                            ? 'bg-orange-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        <BookOpen className="w-3.5 h-3.5 shrink-0" />
                        <span>Sencillo</span>
                      </button>
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={experienceMode === 'advanced'}
                        onClick={() => handleChangeExperienceMode('advanced')}
                        className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          experienceMode === 'advanced'
                            ? 'bg-orange-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                        <span>Avanzado</span>
                      </button>
                    </div>
                  </div>

                  {/* Home Layout Preference (when allowed by Admin) */}
                  {allowUserHomeLayoutSwitch && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
                        <span>Portada</span>
                        <span className="text-slate-300">
                          {effectiveHomeLayout === 'stacked'
                            ? 'Vista completa'
                            : 'Por pestañas'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B1120] border border-[#1E293B]">
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={effectiveHomeLayout === 'stacked'}
                          onClick={() => {
                            setUserHomeLayoutOverride('stacked');
                            persistUserHomeLayoutOverride('stacked');
                          }}
                          className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            effectiveHomeLayout === 'stacked'
                              ? 'bg-orange-500 text-slate-950 font-semibold'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          <Layers className="w-3.5 h-3.5 shrink-0" />
                          <span>Completa</span>
                        </button>
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={effectiveHomeLayout === 'tabs'}
                          onClick={() => {
                            setUserHomeLayoutOverride('tabs');
                            persistUserHomeLayoutOverride('tabs');
                          }}
                          className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            effectiveHomeLayout === 'tabs'
                              ? 'bg-orange-500 text-slate-950 font-semibold'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                          <span>Pestañas</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Mobile Quick Access Links (Mi NBA & Juegos) */}
                  <div className="sm:hidden pt-2 border-t border-[#1E293B] grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setPrefsOpen(false);
                        handleNavigateSection('my_nba');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-medium rounded-lg bg-[#131C2E] border border-amber-500/35 text-amber-400"
                    >
                      <Star className="w-3.5 h-3.5 shrink-0" />
                      <span>Mi NBA ({watchlistCount})</span>
                    </button>
                    {gamesEnabled && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setPrefsOpen(false);
                          handleNavigateSection('games');
                        }}
                        className="inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-medium rounded-lg bg-[#131C2E] border border-orange-500/35 text-orange-400"
                      >
                        <Gamepad2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Juegos NBA</span>
                      </button>
                    )}
                  </div>

                  {/* Browser Notifications Quick Access */}
                  {onOpenBrowserNotifications && (
                    <div className="pt-2 border-t border-[#1E293B]">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setPrefsOpen(false);
                          onOpenBrowserNotifications();
                        }}
                        className="w-full flex items-center justify-between gap-2 py-2 px-2.5 rounded-lg bg-[#131C2E] hover:bg-[#182338] border border-[#1E293B] text-xs font-medium text-slate-200 transition-colors"
                      >
                        <span className="inline-flex items-center gap-1.5 truncate">
                          {browserNotifsActive ? (
                            <BellRing className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          ) : (
                            <Bell className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                          )}
                          <span>Avisos navegador</span>
                        </span>
                        <span
                          className={`text-[10px] font-mono font-semibold ${
                            browserNotifsActive ? 'text-emerald-400' : 'text-slate-400'
                          }`}
                        >
                          {browserNotifsActive ? 'Activos' : 'Configurar'}
                        </span>
                      </button>
                    </div>
                  )}

                  {/* PWA Install Button inside Vista menu (auto-hides if installed/unsupported) */}
                  <div className="pt-2 border-t border-[#1E293B] empty:hidden">
                    <PWAInstallButton
                      variant="menu"
                      onAction={() => setPrefsOpen(false)}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Google Account & Cloud Sync Trigger */}
            <UserHeaderButton variant="header" />

            {(() => {
              const isBusy =
                loading || refreshing || milestonesLoading || awardsLoading;
              const isShaded = isRefreshIrrelevantView || refreshCooldownActive;
              const lastSyncLabel = lastManualSyncAt
                ? new Date(lastManualSyncAt).toLocaleTimeString('es-ES', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : null;
              const refreshTooltip =
                activeSection === 'glossary'
                  ? 'El glosario es una guía estática; no requiere actualizar datos en vivo.'
                  : isRefreshIrrelevantView
                  ? 'Temporada histórica ya cerrada: no hay nuevos partidos en directo que actualizar.'
                  : refreshCooldownActive
                  ? `Datos recién actualizados${lastSyncLabel ? ` (${lastSyncLabel})` : ''}. Espera unos segundos antes de volver a consultar.`
                  : refreshing
                  ? 'Actualizando datos en vivo...'
                  : `Actualizar datos en vivo${lastSyncLabel ? ` (última: ${lastSyncLabel})` : ''}`;

              return (
                <button
                  type="button"
                  disabled={isBusy || isShaded}
                  onClick={handleManualRefresh}
                  aria-label={refreshTooltip}
                  title={refreshTooltip}
                  className={`inline-flex items-center justify-center min-w-[40px] min-h-[38px] sm:w-9 sm:h-9 sm:min-w-0 sm:min-h-0 rounded-lg border transition-all shrink-0 ${
                    isShaded
                      ? 'bg-[#131C2E] border-[#1E293B] text-slate-500 opacity-55 cursor-not-allowed'
                      : 'bg-orange-500 hover:bg-orange-400 active:scale-[0.98] border-orange-500 text-slate-950 disabled:opacity-55 disabled:cursor-not-allowed'
                  }`}
                >
                  <RefreshCw
                    className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`}
                  />
                </button>
              );
            })()}
          </div>
        </header>
  );
}

export interface AppMobileBottomBarProps {
  activeSection: ActiveSection;
  mobileMenuOpen: boolean;
  watchlistCount?: number;
  setMobileMenuOpen: Dispatch<SetStateAction<boolean>>;
  handleNavigateSection: (section: ActiveSection, opts?: { replace?: boolean }) => void;
}

export function AppMobileBottomBar(props: AppMobileBottomBarProps) {
  const {
    activeSection,
    mobileMenuOpen,
    watchlistCount = 0,
    setMobileMenuOpen,
    handleNavigateSection,
  } = props;

  const primaryTabs = [
    { id: 'home', label: 'Inicio', icon: Compass },
    { id: 'gameday', label: 'Jornadas', icon: CalendarDays },
    { id: 'players', label: 'Jugadores', icon: Users },
    { id: 'my_nba', label: 'Mi NBA', icon: Star },
  ] as const;

  const primaryIds = new Set<string>(primaryTabs.map((t) => t.id));
  const isSecondaryActive = mobileMenuOpen || !primaryIds.has(activeSection);

  return (
    // Thumb-Friendly Mobile Bottom Tab Bar (56px height; total sticky <= 13% mobile viewport)
    <nav
      aria-label="Navegación principal móvil"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#0F172A]/95 backdrop-blur-md border-t border-[#1E293B] pb-safe"
    >
      <div className="grid grid-cols-5 items-center h-14 px-1">
        {primaryTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeSection === tab.id && !mobileMenuOpen;
          const showFavDot = tab.id === 'my_nba' && watchlistCount > 0;
          return (
            <button
              key={tab.id}
              type="button"
              onMouseEnter={() => preloadSectionChunk(tab.id)}
              onFocus={() => preloadSectionChunk(tab.id)}
              onClick={() => handleNavigateSection(tab.id)}
              className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-lg transition-colors whitespace-nowrap ${
                active
                  ? 'text-orange-400 font-semibold'
                  : 'text-slate-400 hover:text-slate-200 active:text-white'
              }`}
            >
              <span className="relative">
                <Icon
                  className={`w-5 h-5 shrink-0 ${
                    tab.id === 'my_nba' && active ? 'fill-orange-400/25' : ''
                  }`}
                />
                {showFavDot && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-amber-400 ring-2 ring-[#0F172A]"
                  />
                )}
              </span>
              <span className="text-[10px] tracking-tight leading-none">
                {tab.label}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-expanded={mobileMenuOpen}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-lg transition-colors whitespace-nowrap ${
            isSecondaryActive
              ? 'text-orange-400 font-semibold'
              : 'text-slate-400 hover:text-slate-200 active:text-white'
          }`}
        >
          <LayoutGrid className="w-5 h-5 shrink-0" />
          <span className="text-[10px] tracking-tight leading-none">
            Más vistas
          </span>
        </button>
      </div>
    </nav>
  );
}
