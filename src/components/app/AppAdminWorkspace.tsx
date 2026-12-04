import { Suspense, useState, type Dispatch, type SetStateAction } from "react";
import {
  Bell,
  Database,
  FileText,
  Flame,
  Gauge,
  LayoutDashboard,
  LayoutGrid,
  LayoutList,
  Lock,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Trophy,
} from "lucide-react";
import type {
  AutoStreaksConfig,
  ExperienceMetricsConfig,
  InjuriesRotationPayload,
  InspectorDefaultKpisConfig,
  PlayerSummary,
  SeasonMode,
  TeamSummary,
  ThresholdSettings,
  TrendBreakoutAlert,
  TrendBreakoutAxis,
} from "../../types/nba";
import type { SidebarMenuConfig } from "../../utils/sidebarMenuConfig";
import type { DailySummaryConfig } from "../../utils/dailySummaryConfig";
import type { FormIndexConfig } from "../../utils/formIndexConfig";
import type { GamedayLayoutConfig } from "../../utils/gamedayLayoutConfig";
import type { FantasyUrlTab } from "../../utils/urlRouting";
import { loginAdminWithPasscode } from "../../utils/adminAuthClient";
import {
  AdminDailySummaryPanel,
  AdminDataSourcesPanel,
  AdminEditorialConfigPanel,
  AdminExperienceMetricsPanel,
  AdminFormIndexPanel,
  AdminGamedayThresholdsPanel,
  AdminMilestoneNotificationsPanel,
  AdminSecurityConfigPanel,
  AdminSidebarMenuPanel,
  AdminStreaksConfigPanel,
  FantasyEspnAssistantView,
  SectionViewSkeleton,
  type AdminZoneSection,
} from "./appLazyViews";

export interface AppAdminWorkspaceProps {
  checkingAdminSession: boolean;
  isPrivateUnlocked: boolean;
  setIsPrivateUnlocked: Dispatch<SetStateAction<boolean>>;
  adminZoneSection: AdminZoneSection;
  setAdminZoneSection: Dispatch<SetStateAction<AdminZoneSection>>;
  players: PlayerSummary[];
  teams: TeamSummary[];
  trendBreakouts: TrendBreakoutAlert[];
  seasonReferenceSlices: {
    players2027?: PlayerSummary[];
    players2026?: PlayerSummary[];
    teams2027?: TeamSummary[];
    teams2026?: TeamSummary[];
  };
  autoStreaksConfig: AutoStreaksConfig;
  setAutoStreaksConfig: Dispatch<SetStateAction<AutoStreaksConfig>>;
  experienceMetricsConfig: ExperienceMetricsConfig;
  setExperienceMetricsConfig: Dispatch<SetStateAction<ExperienceMetricsConfig>>;
  sidebarMenuConfig: SidebarMenuConfig;
  setSidebarMenuConfig: Dispatch<SetStateAction<SidebarMenuConfig>>;
  dailySummaryConfig: DailySummaryConfig;
  onDailySummaryConfigSaved: (saved: DailySummaryConfig) => void;
  formIndexConfig: FormIndexConfig;
  onFormIndexConfigSaved: (saved: FormIndexConfig) => void;
  gamedayLayoutConfig: GamedayLayoutConfig;
  onGamedayLayoutConfigSaved: (saved: GamedayLayoutConfig) => void;
  fantasyTab: FantasyUrlTab | undefined;
  handleFantasyTabChange: (tab: FantasyUrlTab) => void;
  injuriesData: InjuriesRotationPayload | null;
  seasonMode: SeasonMode;
  setSeasonMode: Dispatch<SetStateAction<SeasonMode>>;
  settings: ThresholdSettings;
  setSettings: Dispatch<SetStateAction<ThresholdSettings>>;
  showHeroicBadges: boolean;
  setShowHeroicBadges: Dispatch<SetStateAction<boolean>>;
  inspectorDefaultKpis: InspectorDefaultKpisConfig;
  setInspectorDefaultKpis: Dispatch<SetStateAction<InspectorDefaultKpisConfig>>;
  setGamedayRefreshCounter: Dispatch<SetStateAction<number>>;
  handleOpenBreakoutAxis: (axis: TrendBreakoutAxis) => void;
  handleInspectEntity: (type: "player" | "team", id: string) => void;
  handleLockAdminSession: () => void;
}

export function AppAdminWorkspace(props: AppAdminWorkspaceProps) {
  const {
    checkingAdminSession,
    isPrivateUnlocked,
    setIsPrivateUnlocked,
    adminZoneSection,
    setAdminZoneSection,
    players,
    teams,
    trendBreakouts,
    seasonReferenceSlices,
    autoStreaksConfig,
    setAutoStreaksConfig,
    experienceMetricsConfig,
    setExperienceMetricsConfig,
    sidebarMenuConfig,
    setSidebarMenuConfig,
    dailySummaryConfig,
    onDailySummaryConfigSaved,
    formIndexConfig,
    onFormIndexConfigSaved,
    gamedayLayoutConfig,
    onGamedayLayoutConfigSaved,
    fantasyTab,
    handleFantasyTabChange,
    injuriesData,
    seasonMode,
    setSeasonMode,
    settings,
    setSettings,
    showHeroicBadges,
    setShowHeroicBadges,
    inspectorDefaultKpis,
    setInspectorDefaultKpis,
    setGamedayRefreshCounter,
    handleOpenBreakoutAxis,
    handleInspectEntity,
    handleLockAdminSession,
  } = props;

  const [passcodeAttempt, setPasscodeAttempt] = useState("");
  const [passcodeErrorMsg, setPasscodeErrorMsg] = useState<string | null>(null);
  const [passcodeLockedOut, setPasscodeLockedOut] = useState(false);
  const [verifyingPasscode, setVerifyingPasscode] = useState(false);

  return (
    <>
      {              checkingAdminSession ? (
                <div className="max-w-md mx-auto mt-12 bg-[#131C2E] border border-[#1E293B] rounded-xl p-6 shadow-2xl flex items-center justify-center gap-2.5 text-xs font-medium text-slate-300">
                  <RefreshCw className="w-4 h-4 text-orange-400 animate-spin shrink-0" />
                  <span>Verificando sesión privada...</span>
                </div>
              ) : !isPrivateUnlocked ? (
                <div className="max-w-md mx-auto mt-12 bg-[#131C2E] border border-[#1E293B] rounded-xl p-6 shadow-2xl space-y-5">
                  <div className="space-y-1 text-center">
                    <div className="w-12 h-12 bg-orange-500/10 border border-orange-500/30 rounded-full flex items-center justify-center mx-auto text-orange-400 mb-2">
                      <Shield className="w-6 h-6" />
                    </div>
                    <h3 className="text-lg font-bold text-slate-100">Zona Privada · Administración</h3>
                    <p className="text-xs text-slate-400">
                      Introduce la clave de acceso para desbloquear tu panel privado.
                    </p>
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (verifyingPasscode || !passcodeAttempt.trim()) return;
                      setVerifyingPasscode(true);
                      setPasscodeErrorMsg(null);
                      void (async () => {
                        const result = await loginAdminWithPasscode(passcodeAttempt.trim());
                        setVerifyingPasscode(false);
                        if (result.ok) {
                          setPasscodeAttempt('');
                          setPasscodeLockedOut(false);
                          setPasscodeErrorMsg(null);
                          setIsPrivateUnlocked(true);
                        } else {
                          setPasscodeLockedOut(
                            Boolean(result.lockedOut || result.notConfigured)
                          );
                          setPasscodeErrorMsg(
                            result.error || 'Clave incorrecta. Inténtalo de nuevo.'
                          );
                        }
                      })();
                    }}
                    className="space-y-4"
                  >
                    <div>
                      <input
                        type="password"
                        placeholder="Clave de acceso"
                        disabled={verifyingPasscode}
                        value={passcodeAttempt}
                        onChange={(e) => {
                          setPasscodeAttempt(e.target.value);
                          if (passcodeErrorMsg && !passcodeLockedOut) {
                            setPasscodeErrorMsg(null);
                          }
                        }}
                        className="w-full px-3.5 py-2 bg-[#0B1120] border border-[#1E293B] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-orange-500 disabled:opacity-60"
                        autoFocus
                      />
                      {passcodeErrorMsg && (
                        <p
                          className={`mt-2 text-xs leading-relaxed ${
                            passcodeLockedOut
                              ? 'p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 font-medium'
                              : 'text-rose-400'
                          }`}
                        >
                          {passcodeErrorMsg}
                        </p>
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={verifyingPasscode || !passcodeAttempt.trim()}
                      className="w-full py-2.5 bg-orange-500 hover:bg-orange-400 disabled:opacity-60 font-semibold text-slate-950 text-xs rounded-lg transition-colors inline-flex items-center justify-center gap-2"
                    >
                      {verifyingPasscode && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                      <span>
                        {verifyingPasscode ? 'Verificando acceso...' : 'Desbloquear Zona Privada'}
                      </span>
                    </button>
                  </form>
                </div>
              ) : (
                <div className="space-y-6 min-w-0 max-w-full">
                  {/* Admin Top-Level Section Switcher */}
                  <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-lg min-w-0 max-w-full">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0 max-w-full">
                      <span className="text-xs font-semibold uppercase tracking-wider text-orange-400 px-1 sm:px-2 shrink-0">
                        Zona Privada Admin:
                      </span>
                      <div className="flex flex-wrap items-center gap-1 bg-[#0B1120] border border-[#1E293B] p-1 rounded-lg w-full sm:w-auto max-w-full min-w-0">
                        <button
                          type="button"
                          onClick={() => setAdminZoneSection('fantasy')}
                          className={`px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                            adminZoneSection === 'fantasy'
                              ? 'bg-orange-500 text-slate-950 shadow-sm'
                              : 'text-slate-300 hover:text-white hover:bg-[#1E293B]'
                          }`}
                        >
                          <Trophy className="w-3.5 h-3.5 shrink-0" />
                          <span>Zona Fantasy y Asistente</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setAdminZoneSection('daily_summary')}
                          className={`px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                            adminZoneSection === 'daily_summary'
                              ? 'bg-orange-500 text-slate-950 shadow-sm'
                              : 'text-slate-300 hover:text-white hover:bg-[#1E293B]'
                          }`}
                        >
                          <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                          <span>Resumen del Día</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setAdminZoneSection('form_index')}
                          className={`px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                            adminZoneSection === 'form_index'
                              ? 'bg-orange-500 text-slate-950 shadow-sm'
                              : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                          }`}
                        >
                          <Gauge className="w-3.5 h-3.5 shrink-0" />
                          <span>Estados de Forma</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setAdminZoneSection('thresholds')}
                          className={`px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                            adminZoneSection === 'thresholds'
                              ? 'bg-orange-500 text-slate-950 shadow-sm'
                              : 'text-slate-300 hover:text-white hover:bg-[#1E293B]'
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span>Analizador de Jornada</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setAdminZoneSection('streaks')}
                          className={`px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                            adminZoneSection === 'streaks'
                              ? 'bg-orange-500 text-slate-950 shadow-sm'
                              : 'text-slate-300 hover:text-white hover:bg-[#1E293B]'
                          }`}
                        >
                          <Flame className="w-3.5 h-3.5 shrink-0" />
                          <span>Rachas Automáticas ({autoStreaksConfig.minStreakGames}+ PJ)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setAdminZoneSection('experience_metrics')}
                          className={`px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                            adminZoneSection === 'experience_metrics'
                              ? 'bg-orange-500 text-slate-950 shadow-sm'
                              : 'text-slate-300 hover:text-white hover:bg-[#1E293B]'
                          }`}
                        >
                          <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Modo Sencillo / Avanzado ({experienceMetricsConfig.simpleMetricIds.length})
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setAdminZoneSection('sidebar_menu')}
                          className={`px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                            adminZoneSection === 'sidebar_menu'
                              ? 'bg-orange-500 text-slate-950 shadow-sm'
                              : 'text-slate-300 hover:text-white hover:bg-[#1E293B]'
                          }`}
                        >
                          <LayoutList className="w-3.5 h-3.5 shrink-0" />
                          <span>Menú Lateral ({sidebarMenuConfig.groups.length})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setAdminZoneSection('notifications')}
                          className={`px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                            adminZoneSection === 'notifications'
                              ? 'bg-orange-500 text-slate-950 shadow-sm'
                              : 'text-slate-300 hover:text-white hover:bg-[#1E293B]'
                          }`}
                        >
                          <Bell className="w-3.5 h-3.5 shrink-0" />
                          <span>Alertas de Jornada</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setAdminZoneSection('editorial')}
                          className={`px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                            adminZoneSection === 'editorial'
                              ? 'bg-orange-500 text-slate-950 shadow-sm'
                              : 'text-slate-300 hover:text-white hover:bg-[#1E293B]'
                          }`}
                        >
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          <span>Crónicas & Estilo IA</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setAdminZoneSection('data_sources')}
                          className={`px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                            adminZoneSection === 'data_sources'
                              ? 'bg-orange-500 text-slate-950 shadow-sm'
                              : 'text-slate-300 hover:text-white hover:bg-[#1E293B]'
                          }`}
                        >
                          <Database className="w-3.5 h-3.5 shrink-0" />
                          <span>Fuentes de Datos</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setAdminZoneSection('web_config')}
                          className={`px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                            adminZoneSection === 'web_config'
                              ? 'bg-orange-500 text-slate-950 shadow-sm'
                              : 'text-slate-300 hover:text-white hover:bg-[#1E293B]'
                          }`}
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                          <span>Configuración de la Web</span>
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleLockAdminSession}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-[#0B1120] hover:bg-rose-500/10 border border-[#1E293B] hover:border-rose-500/40 text-rose-400 text-xs font-medium rounded-lg transition-colors self-start lg:self-auto shrink-0"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Bloquear sesión</span>
                    </button>
                  </div>

                  {/* Active Section Content */}
                  <Suspense fallback={<SectionViewSkeleton />}>
                    {adminZoneSection === 'fantasy' ? (
                      <FantasyEspnAssistantView
                        players={players}
                        teams={teams}
                        trendBreakouts={trendBreakouts}
                        onOpenRadarMinutesUsage={() =>
                          handleOpenBreakoutAxis('minutes_usage')
                        }
                        onInspectEntity={handleInspectEntity}
                        initialTab={fantasyTab}
                        onTabChange={handleFantasyTabChange}
                        injuriesData={injuriesData}
                      />
                    ) : adminZoneSection === 'daily_summary' ? (
                      <AdminDailySummaryPanel
                        currentConfig={dailySummaryConfig}
                        onConfigSaved={onDailySummaryConfigSaved}
                        onLockSession={handleLockAdminSession}
                      />
                    ) : adminZoneSection === 'form_index' ? (
                      <AdminFormIndexPanel
                        currentConfig={formIndexConfig}
                        onConfigSaved={onFormIndexConfigSaved}
                        onLockSession={handleLockAdminSession}
                      />
                    ) : adminZoneSection === 'thresholds' ? (
                      <AdminGamedayThresholdsPanel
                        onLockSession={handleLockAdminSession}
                        onOpenNotificationsConfig={() => setAdminZoneSection('notifications')}
                        layoutConfig={gamedayLayoutConfig}
                        onLayoutConfigSaved={onGamedayLayoutConfigSaved}
                      />
                    ) : adminZoneSection === 'streaks' ? (
                      <AdminStreaksConfigPanel
                        players={players}
                        teams={teams}
                        seasonReferenceSlices={seasonReferenceSlices}
                        currentConfig={autoStreaksConfig}
                        onConfigSaved={(saved) => {
                          setAutoStreaksConfig(saved);
                          setGamedayRefreshCounter((c) => c + 1);
                        }}
                        onLockSession={handleLockAdminSession}
                      />
                    ) : adminZoneSection === 'experience_metrics' ? (
                      <AdminExperienceMetricsPanel
                        currentConfig={experienceMetricsConfig}
                        onConfigSaved={(saved) => setExperienceMetricsConfig(saved)}
                        onLockSession={handleLockAdminSession}
                      />
                    ) : adminZoneSection === 'sidebar_menu' ? (
                      <AdminSidebarMenuPanel
                        currentConfig={sidebarMenuConfig}
                        onConfigSaved={(saved) => setSidebarMenuConfig(saved)}
                        onLockSession={handleLockAdminSession}
                      />
                    ) : adminZoneSection === 'notifications' ? (
                      <AdminMilestoneNotificationsPanel
                        autoStreaksConfig={autoStreaksConfig}
                        onOpenStreaksConfig={() => setAdminZoneSection('streaks')}
                        onLockSession={handleLockAdminSession}
                        onConfigSaved={() => {
                          setGamedayRefreshCounter((c) => c + 1);
                        }}
                      />
                    ) : adminZoneSection === 'editorial' ? (
                      <AdminEditorialConfigPanel
                        onLockSession={handleLockAdminSession}
                      />
                    ) : adminZoneSection === 'data_sources' ? (
                      <AdminDataSourcesPanel />
                    ) : (
                      <AdminSecurityConfigPanel
                        onLockSession={handleLockAdminSession}
                        seasonMode={seasonMode}
                        onSeasonModeChange={setSeasonMode}
                        settings={settings}
                        onSettingsChange={setSettings}
                        showHeroicBadges={showHeroicBadges}
                        onHeroicBadgesChange={setShowHeroicBadges}
                        inspectorDefaultKpis={inspectorDefaultKpis}
                        onInspectorDefaultKpisChange={setInspectorDefaultKpis}
                      />
                    )}
                  </Suspense>
                </div>
              )}
    </>
  );
}
