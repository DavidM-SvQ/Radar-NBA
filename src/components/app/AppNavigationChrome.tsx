import type { ComponentType, Dispatch, SetStateAction } from "react";
import {
  Activity,
  CalendarDays,
  Compass,
  Gamepad2,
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
import { TeamLogo } from "../NbaVisuals";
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
  mobileMenuOpen: boolean;
  gamesEnabled: boolean;
  watchlistCount: number;
  setMobileMenuOpen: Dispatch<SetStateAction<boolean>>;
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
    mobileMenuOpen,
    gamesEnabled,
    watchlistCount,
    setMobileMenuOpen,
    handleToggleV3Sidebar,
    handleChangeExperienceMode,
    handleNavigateSection,
    handleOpenGamedayDate,
  } = props;
  const { density, setDensity } = useVisualDensity();
  const { colorMode, setColorMode } = useColorMode();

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
                <span className="font-display text-base font-bold tracking-tight text-slate-100 whitespace-nowrap">
                  Radar<span className="text-amber-400">NBA</span>
                </span>
                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/25 text-[9px] font-mono font-bold uppercase tracking-wider shrink-0">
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
              v3SidebarCollapsed ? 'px-2 py-3 space-y-3' : 'px-3 py-3 space-y-4'
            }`}
          >
            {v3NavGroups.map((group, gIdx) => (
              <div
                key={group.id}
                className={
                  v3SidebarCollapsed && gIdx > 0
                    ? 'pt-2.5 border-t border-slate-400/10 space-y-1'
                    : 'space-y-1'
                }
              >
                {!v3SidebarCollapsed && (
                  <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.11em] text-slate-500">
                    {group.label}
                  </p>
                )}

                {group.items.map((item) => {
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
            ))}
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
          <div className="h-14 px-5 flex items-center border-b border-[#1E293B]">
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

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-72 max-w-[85vw] bg-[#0F172A] border-r border-[#1E293B] h-[100dvh] max-h-[100dvh] flex flex-col pb-safe">
            <div className="h-14 px-4 flex items-center justify-between border-b border-[#1E293B] shrink-0">
              <span className="font-display text-base font-bold text-slate-100 whitespace-nowrap">
                {isV2 || isV3 ? (
                  <>
                    Radar<span className="text-amber-400">NBA</span>
                  </>
                ) : (
                  'RadarNBA'
                )}
              </span>
              <button
                type="button"
                aria-label="Cerrar menú"
                onClick={() => setMobileMenuOpen(false)}
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-lg text-slate-400 hover:text-white active:bg-[#131C2E]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-3 py-3 border-b border-[#1E293B] shrink-0">
              <p className="px-1 mb-1.5 text-[11px] font-medium text-slate-400">
                Nivel de detalle
              </p>
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
                <button
                  type="button"
                  onClick={() => handleChangeExperienceMode('simple')}
                  className={`min-h-[38px] px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    experienceMode === 'simple'
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Modo Sencillo
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeExperienceMode('advanced')}
                  className={`min-h-[38px] px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    experienceMode === 'advanced'
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Modo Avanzado
                </button>
              </div>
              <p className="px-1 mt-2.5 mb-1.5 text-[11px] font-medium text-slate-400">
                Densidad visual
              </p>
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
                <button
                  type="button"
                  onClick={() => setDensity('editorial')}
                  aria-pressed={density === 'editorial'}
                  className={`min-h-[36px] px-2 inline-flex items-center justify-center gap-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    density === 'editorial'
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40 font-semibold'
                      : 'text-slate-300 hover:text-white border border-transparent'
                  }`}
                >
                  <Rows3 className="w-3.5 h-3.5 shrink-0" />
                  <span>Editorial</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDensity('compact')}
                  aria-pressed={density === 'compact'}
                  className={`min-h-[36px] px-2 inline-flex items-center justify-center gap-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    density === 'compact'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40 font-semibold'
                      : 'text-slate-300 hover:text-white border border-transparent'
                  }`}
                >
                  <Rows4 className="w-3.5 h-3.5 shrink-0" />
                  <span>Compacta Pro</span>
                </button>
              </div>
              <p className="px-1 mt-2.5 mb-1.5 text-[11px] font-medium text-slate-400">
                Modo de color
              </p>
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
                <button
                  type="button"
                  onClick={() => setColorMode('dark')}
                  aria-pressed={colorMode === 'dark'}
                  className={`min-h-[36px] px-2 inline-flex items-center justify-center gap-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    colorMode === 'dark'
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40 font-semibold'
                      : 'text-slate-300 hover:text-white border border-transparent'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5 shrink-0" />
                  <span>Oscuro</span>
                </button>
                <button
                  type="button"
                  onClick={() => setColorMode('light')}
                  aria-pressed={colorMode === 'light'}
                  className={`min-h-[36px] px-2 inline-flex items-center justify-center gap-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    colorMode === 'light'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40 font-semibold'
                      : 'text-slate-300 hover:text-white border border-transparent'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5 shrink-0" />
                  <span>Claro</span>
                </button>
              </div>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              <div className="mb-2.5 pb-2.5 border-b border-[#1E293B] space-y-1.5">
                <button
                  type="button"
                  onMouseEnter={() => preloadSectionChunk('my_nba')}
                  onFocus={() => preloadSectionChunk('my_nba')}
                  onClick={() => handleNavigateSection('my_nba')}
                  className={`w-full min-h-[44px] flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    activeSection === 'my_nba'
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'bg-[#131C2E] border border-amber-500/25 text-amber-300 hover:bg-[#182338]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Star
                      className={`w-4 h-4 shrink-0 ${
                        activeSection === 'my_nba' ? 'fill-slate-950 text-slate-950' : 'fill-amber-400/25 text-amber-400'
                      }`}
                    />
                    <span className="truncate">Mi NBA</span>
                  </span>
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      activeSection === 'my_nba' ? 'text-slate-950/80' : 'text-amber-300/90'
                    }`}
                  >
                    {watchlistCount}
                  </span>
                </button>
                {gamesEnabled && (
                  <button
                    type="button"
                    onMouseEnter={() => preloadSectionChunk('games')}
                    onFocus={() => preloadSectionChunk('games')}
                    onClick={() => handleNavigateSection('games')}
                    className={`w-full min-h-[44px] flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      activeSection === 'games'
                        ? 'bg-orange-500 text-slate-950 font-semibold'
                        : 'bg-[#131C2E] border border-orange-500/25 text-orange-300 hover:bg-[#182338]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Gamepad2 className="w-4 h-4 shrink-0" />
                      <span className="truncate">Juegos NBA</span>
                    </span>
                    <span
                      className={`font-mono text-[10px] uppercase tracking-wider ${
                        activeSection === 'games' ? 'text-slate-950/80' : 'text-orange-400/90'
                      }`}
                    >
                      3 retos
                    </span>
                  </button>
                )}
              </div>
              {isV3 ? (
                <div className="space-y-3.5">
                  {v3NavGroups.map((group) => (
                    <div key={group.id} className="space-y-1">
                      <p className="px-2.5 text-[10px] font-semibold uppercase tracking-[0.11em] text-slate-500">
                        {group.label}
                      </p>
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
                            className={`w-full min-h-[42px] flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                              active
                                ? 'bg-amber-500/15 border border-amber-400/35 text-amber-300 font-semibold'
                                : 'text-slate-300 hover:bg-[#131C2E] active:bg-[#182338]'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 truncate">
                              <Icon className="w-4 h-4 shrink-0" />
                              <span className="truncate">{item.label}</span>
                            </span>
                            {typeof item.count === 'number' && !loading && (
                              <span
                                className={`font-mono tabular-nums text-xs ${
                                  active ? 'text-amber-200' : 'text-slate-400'
                                }`}
                              >
                                {item.count}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              ) : (
                orderedVisibleNavItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => preloadSectionChunk(item.id)}
                      onFocus={() => preloadSectionChunk(item.id)}
                      onClick={() => handleNavigateSection(item.id)}
                      className={`w-full min-h-[44px] flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                        active
                          ? 'bg-orange-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:bg-[#131C2E] active:bg-[#182338]'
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
                })
              )}
            </nav>

            {/* Mobile Scoreboard Summary inside Drawer */}
            <div className="p-3.5 border-t border-[#1E293B] space-y-2 shrink-0 bg-[#0B1120]/40">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-medium text-slate-300">
                  Marcadores recientes
                  {recentCompletedScoreboard.date ? (
                    <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                      · {recentCompletedScoreboard.date.slice(5).split('-').reverse().join('/')}
                    </span>
                  ) : null}
                </span>
                <span className="font-mono tabular-nums">
                  {recentCompletedScoreboard.games.length} PJ
                </span>
              </div>
              {recentCompletedScoreboard.games.length === 0 ? (
                <p className="text-xs text-slate-500">Sin partidos finalizados recientes.</p>
              ) : (
                <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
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

            {/* Discreet Admin Footer Button (Mobile Drawer) */}
            <div className="px-3.5 py-1.5 border-t border-[#1E293B] bg-[#0B1120]/90 flex items-center justify-between text-xs text-slate-500 shrink-0">
              <span>RadarNBA</span>
              <button
                type="button"
                onClick={() => handleNavigateSection('fantasy_espn')}
                className="min-h-[40px] px-2.5 -mr-1.5 inline-flex items-center gap-1.5 text-slate-400 hover:text-orange-400 active:text-orange-300 font-mono transition-colors"
                title="Zona Admin / Privada"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Admin</span>
              </button>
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
    setMobileMenuOpen,
    setCommandPaletteOpen,
    handleChangeExperienceMode,
    handleNavigateSection,
    handleManualRefresh,
  } = props;
  const { isCompact, toggleDensity } = useVisualDensity();
  const { isLight, toggleColorMode } = useColorMode();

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
              <span className="text-slate-600 hidden sm:inline">/</span>
              <h1 className="font-display font-semibold text-slate-100 truncate text-sm sm:text-base">
                {activeNavMeta.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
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
              className="inline-flex items-center justify-between gap-2 min-w-[38px] min-h-[36px] sm:min-w-0 px-2.5 lg:px-3 py-1.5 text-xs font-medium rounded-lg border bg-[#131C2E] hover:bg-[#182338] border-[#1E293B] hover:border-[#283548] text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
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

            {/* Games Platform Header Icon Button */}
            {gamesEnabled && (
              <button
                type="button"
                onMouseEnter={() => preloadSectionChunk('games')}
                onFocus={() => preloadSectionChunk('games')}
                onClick={() => handleNavigateSection('games')}
                aria-label="Abrir Juegos NBA"
                aria-current={activeSection === 'games' ? 'page' : undefined}
                title="Plataforma de Juegos NBA: ¿Quién es el Jugador?, Rejilla 3×3 y Quiniela"
                className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors shrink-0 ${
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

            {/* Quick Mobile Detail Level Switcher */}
            <div
              aria-label="Nivel de detalle"
              title="Nivel de detalle"
              className="flex md:hidden items-center p-0.5 bg-[#131C2E] border border-[#1E293B] rounded-lg"
            >
              <button
                type="button"
                onClick={() => handleChangeExperienceMode('simple')}
                className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  experienceMode === 'simple'
                    ? 'bg-orange-500 text-slate-950 font-semibold'
                    : 'text-slate-300'
                }`}
              >
                Sencillo
              </button>
              <button
                type="button"
                onClick={() => handleChangeExperienceMode('advanced')}
                className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  experienceMode === 'advanced'
                    ? 'bg-orange-500 text-slate-950 font-semibold'
                    : 'text-slate-300'
                }`}
              >
                Avanzado
              </button>
            </div>

            {/* Quick Visual Density Switcher (Editorial vs Compacta Pro) */}
            <button
              type="button"
              onClick={toggleDensity}
              aria-pressed={isCompact}
              aria-label={
                isCompact
                  ? 'Densidad Compacta Pro activa. Pulsar para cambiar a Editorial.'
                  : 'Densidad Editorial activa. Pulsar para cambiar a Compacta Pro.'
              }
              title={
                isCompact
                  ? 'Densidad: Compacta Pro (más filas visibles por pantalla). Pulsa para volver a Editorial.'
                  : 'Densidad: Editorial (lectura aireada). Pulsa para activar Compacta Pro.'
              }
              className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors shrink-0 ${
                isCompact
                  ? 'bg-amber-500/15 border-amber-400/45 text-amber-300 hover:bg-amber-500/20'
                  : 'bg-[#131C2E] hover:bg-[#182338] border-[#1E293B] text-slate-300 hover:text-white'
              }`}
            >
              {isCompact ? (
                <Rows4 className="w-4 h-4 text-amber-400 shrink-0" />
              ) : (
                <Rows3 className="w-4 h-4 text-sky-400 shrink-0" />
              )}
            </button>

            {/* Quick Color Mode Switcher (Dark ↔ Editorial Paper Light) */}
            <button
              type="button"
              onClick={toggleColorMode}
              aria-pressed={isLight}
              aria-label={
                isLight
                  ? 'Modo Claro Editorial Paper activo. Pulsar para cambiar a Modo Oscuro.'
                  : 'Modo Oscuro activo. Pulsar para cambiar a Modo Claro Editorial Paper.'
              }
              title={
                isLight
                  ? 'Tema: Modo Claro (Editorial Paper). Pulsa para volver a Modo Oscuro.'
                  : 'Tema: Modo Oscuro. Pulsa para activar Modo Claro (Editorial Paper).'
              }
              className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors shrink-0 ${
                isLight
                  ? 'bg-sky-500/10 border-sky-500/35 text-sky-700 hover:bg-sky-500/15'
                  : 'bg-[#131C2E] hover:bg-[#182338] border-[#1E293B] hover:border-amber-400/45 text-slate-300 hover:text-white'
              }`}
            >
              {isLight ? (
                <Moon className="w-4 h-4 text-sky-600 shrink-0" />
              ) : (
                <Sun className="w-4 h-4 text-amber-400 shrink-0" />
              )}
            </button>

            {/* Mi NBA Personalizada (Favorites Star Icon Button) */}
            <button
              type="button"
              onMouseEnter={() => preloadSectionChunk('my_nba')}
              onFocus={() => preloadSectionChunk('my_nba')}
              onClick={() => handleNavigateSection('my_nba')}
              aria-label={`Abrir Mi NBA (${watchlistCount} favoritos)`}
              aria-current={activeSection === 'my_nba' ? 'page' : undefined}
              title={`Mi NBA · Tus equipos y jugadores favoritos (${watchlistCount})`}
              className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors shrink-0 ${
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
                  className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-all shrink-0 ${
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
  setMobileMenuOpen: Dispatch<SetStateAction<boolean>>;
  handleNavigateSection: (section: ActiveSection, opts?: { replace?: boolean }) => void;
}

export function AppMobileBottomBar(props: AppMobileBottomBarProps) {
  const { activeSection, mobileMenuOpen, setMobileMenuOpen, handleNavigateSection } = props;

  return (
    // Thumb-Friendly Mobile Bottom Tab Bar (56px height; total sticky <= 13% mobile viewport)
      <nav
        aria-label="Navegación principal móvil"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#0F172A]/95 backdrop-blur-md border-t border-[#1E293B] pb-safe"
      >
        <div className="grid grid-cols-5 items-center h-14 px-1">
          {(
            [
              { id: 'home', label: 'Inicio', icon: Compass },
              { id: 'gameday', label: 'Jornadas', icon: CalendarDays },
              { id: 'anomalies', label: 'Anomalías', icon: Activity },
              { id: 'players', label: 'Jugadores', icon: Users },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeSection === tab.id && !mobileMenuOpen;
            return (
              <button
                key={tab.id}
                type="button"
                onMouseEnter={() => preloadSectionChunk(tab.id)}
                onFocus={() => preloadSectionChunk(tab.id)}
                onClick={() => handleNavigateSection(tab.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'text-orange-400 font-semibold'
                    : 'text-slate-400 hover:text-slate-200 active:text-white'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="text-[10px] tracking-tight leading-none">
                  {tab.label}
                </span>
              </button>
            );
          })}

          {(() => {
            const isSecondaryActive =
              mobileMenuOpen ||
              activeSection === 'standings' ||
              activeSection === 'injuries' ||
              activeSection === 'streaks' ||
              activeSection === 'duel' ||
              activeSection === 'comparator' ||
              activeSection === 'awards' ||
              activeSection === 'milestones' ||
              activeSection === 'heroic' ||
              activeSection === 'teams' ||
              activeSection === 'lineups' ||
              activeSection === 'scatter' ||
              activeSection === 'fantasy_espn' ||
              activeSection === 'games' ||
              activeSection === 'my_nba' ||
              activeSection === 'glossary';
            return (
              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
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
            );
          })()}
        </div>
      </nav>
  );
}
