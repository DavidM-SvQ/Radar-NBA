import { Suspense, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import {
  AlertTriangle,
  Archive,
  Bell,
  Crown,
  Database,
  FileText,
  Flame,
  Gamepad2,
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
  GameDayArchiveHealthReport,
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
import type { CareerHighPaceConfig } from "../../utils/careerHighPaceConfig";
import type { GamedayLayoutConfig } from "../../utils/gamedayLayoutConfig";
import type { GamesConfig } from "../../utils/gamesConfig";
import type { FantasyUrlTab } from "../../utils/urlRouting";
import {
  fetchAdminArchiveHealth,
  fetchAdminSessionStatus,
  loginAdminWithPasscode,
  setupInitialAdminPasscode,
} from "../../utils/adminAuthClient";
import {
  AdminArchivePanel,
  AdminCareerPacePanel,
  AdminDailySummaryPanel,
  AdminDataSourcesPanel,
  AdminEditorialConfigPanel,
  AdminExperienceMetricsPanel,
  AdminFormIndexPanel,
  AdminGamedayThresholdsPanel,
  AdminGamesConfigPanel,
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
  careerPaceConfig: CareerHighPaceConfig;
  onCareerPaceConfigSaved: (saved: CareerHighPaceConfig) => void;
  gamedayLayoutConfig: GamedayLayoutConfig;
  onGamedayLayoutConfigSaved: (saved: GamedayLayoutConfig) => void;
  gamesConfig: GamesConfig;
  onGamesConfigSaved: (saved: GamesConfig) => void;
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
    careerPaceConfig,
    onCareerPaceConfigSaved,
    gamedayLayoutConfig,
    onGamedayLayoutConfigSaved,
    gamesConfig,
    onGamesConfigSaved,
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
  const [confirmPasscodeAttempt, setConfirmPasscodeAttempt] = useState("");
  const [passcodeErrorMsg, setPasscodeErrorMsg] = useState<string | null>(null);
  const [passcodeLockedOut, setPasscodeLockedOut] = useState(false);
  const [verifyingPasscode, setVerifyingPasscode] = useState(false);
  const [needsInitialSetup, setNeedsInitialSetup] = useState(false);
  const [archiveHealth, setArchiveHealth] = useState<GameDayArchiveHealthReport | null>(null);
  const [archiveBannerDismissed, setArchiveBannerDismissed] = useState(false);

  const refreshArchiveHealthBanner = () => {
    void fetchAdminArchiveHealth().then((res) => {
      if (res.ok && res.health) {
        setArchiveHealth(res.health);
      }
    });
  };

  useEffect(() => {
    if (!isPrivateUnlocked) {
      setArchiveHealth(null);
      setArchiveBannerDismissed(false);
      return;
    }
    let active = true;
    void fetchAdminArchiveHealth().then((res) => {
      if (!active) return;
      if (res.ok && res.health) {
        setArchiveHealth(res.health);
      }
    });
    return () => {
      active = false;
    };
  }, [isPrivateUnlocked]);

  useEffect(() => {
    if (isPrivateUnlocked || checkingAdminSession) return;
    let active = true;
    void fetchAdminSessionStatus().then((status) => {
      if (!active) return;
      if (status.authenticated) {
        setIsPrivateUnlocked(true);
      } else {
        setNeedsInitialSetup(status.needsSetup);
      }
    });
    return () => {
      active = false;
    };
  }, [isPrivateUnlocked, checkingAdminSession, setIsPrivateUnlocked]);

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
                    <h3 className="text-lg font-bold text-slate-100">
                      {needsInitialSetup
                        ? "Primer Acceso · Configurar Clave Admin"
                        : "Zona Privada · Administración"}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {needsInitialSetup
                        ? "Define tu clave privada inicial (mín. 8 caracteres) para proteger y desbloquear el panel en este entorno."
                        : "Introduce la clave de acceso para desbloquear tu panel privado."}
                    </p>
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const cleanPass = passcodeAttempt.trim();
                      if (verifyingPasscode || !cleanPass) return;

                      if (needsInitialSetup) {
                        if (cleanPass.length < 8) {
                          setPasscodeErrorMsg("La clave inicial debe tener al menos 8 caracteres.");
                          return;
                        }
                        if (cleanPass !== confirmPasscodeAttempt.trim()) {
                          setPasscodeErrorMsg("Las dos claves no coinciden.");
                          return;
                        }
                        setVerifyingPasscode(true);
                        setPasscodeErrorMsg(null);
                        void (async () => {
                          const result = await setupInitialAdminPasscode(cleanPass);
                          setVerifyingPasscode(false);
                          if (result.ok) {
                            setPasscodeAttempt("");
                            setConfirmPasscodeAttempt("");
                            setPasscodeLockedOut(false);
                            setPasscodeErrorMsg(null);
                            setNeedsInitialSetup(false);
                            setIsPrivateUnlocked(true);
                          } else {
                            setPasscodeErrorMsg(
                              result.error || "No se pudo guardar la clave inicial."
                            );
                          }
                        })();
                        return;
                      }

                      setVerifyingPasscode(true);
                      setPasscodeErrorMsg(null);
                      void (async () => {
                        const result = await loginAdminWithPasscode(cleanPass);
                        setVerifyingPasscode(false);
                        if (result.ok) {
                          setPasscodeAttempt("");
                          setPasscodeLockedOut(false);
                          setPasscodeErrorMsg(null);
                          setIsPrivateUnlocked(true);
                        } else if (result.needsSetup) {
                          setNeedsInitialSetup(true);
                          setPasscodeErrorMsg(null);
                        } else {
                          setPasscodeLockedOut(
                            Boolean(result.lockedOut || result.notConfigured)
                          );
                          setPasscodeErrorMsg(
                            result.error || "Clave incorrecta. Inténtalo de nuevo."
                          );
                        }
                      })();
                    }}
                    className="space-y-4"
                  >
                    <div className="space-y-3">
                      <input
                        type="password"
                        placeholder={
                          needsInitialSetup
                            ? "Nueva clave privada (mín. 8 caracteres)"
                            : "Clave de acceso"
                        }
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
                      {needsInitialSetup && (
                        <input
                          type="password"
                          placeholder="Confirmar clave privada"
                          disabled={verifyingPasscode}
                          value={confirmPasscodeAttempt}
                          onChange={(e) => {
                            setConfirmPasscodeAttempt(e.target.value);
                            if (passcodeErrorMsg) {
                              setPasscodeErrorMsg(null);
                            }
                          }}
                          className="w-full px-3.5 py-2 bg-[#0B1120] border border-[#1E293B] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-orange-500 disabled:opacity-60"
                        />
                      )}
                      {passcodeErrorMsg && (
                        <p
                          className={`mt-2 text-xs leading-relaxed ${
                            passcodeLockedOut
                              ? "p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 font-medium"
                              : "text-rose-400"
                          }`}
                        >
                          {passcodeErrorMsg}
                        </p>
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={
                        verifyingPasscode ||
                        !passcodeAttempt.trim() ||
                        (needsInitialSetup && !confirmPasscodeAttempt.trim())
                      }
                      className="w-full py-2.5 bg-orange-500 hover:bg-orange-400 disabled:opacity-60 font-semibold text-slate-950 text-xs rounded-lg transition-colors inline-flex items-center justify-center gap-2"
                    >
                      {verifyingPasscode && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                      <span>
                        {verifyingPasscode
                          ? needsInitialSetup
                            ? "Guardando clave y desbloqueando..."
                            : "Verificando acceso..."
                          : needsInitialSetup
                          ? "Guardar Clave y Entrar"
                          : "Desbloquear Zona Privada"}
                      </span>
                    </button>
                    {needsInitialSetup && (
                      <p className="text-[11px] text-slate-400 text-center leading-relaxed">
                        Solo activo una vez en vista previa local cuando falta{" "}
                        <span className="font-mono text-slate-300">ADMIN_PASSCODE</span>. En producción queda bloqueado automáticamente y solo acepta tu clave en{" "}
                        <span className="font-mono text-slate-300">Settings → Secrets</span>.
                      </p>
                    )}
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
                          onClick={() => setAdminZoneSection('career_pace')}
                          className={`px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                            adminZoneSection === 'career_pace'
                              ? 'bg-orange-500 text-slate-950 shadow-sm'
                              : 'text-slate-300 hover:text-white hover:bg-[#1E293B]'
                          }`}
                        >
                          <Crown className="w-3.5 h-3.5 shrink-0" />
                          <span>Radar Career High</span>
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
                          onClick={() => setAdminZoneSection('archive')}
                          className={`px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                            adminZoneSection === 'archive'
                              ? 'bg-orange-500 text-slate-950 shadow-sm'
                              : 'text-slate-300 hover:text-white hover:bg-[#1E293B]'
                          }`}
                        >
                          <Archive className="w-3.5 h-3.5 shrink-0" />
                          <span>Archivo Histórico</span>
                          {archiveHealth && archiveHealth.issues.length > 0 && (
                            <span
                              className={`font-mono tabular-nums text-[10px] font-bold ${
                                adminZoneSection === 'archive'
                                  ? 'text-slate-950'
                                  : archiveHealth.status === 'error'
                                  ? 'text-rose-400'
                                  : 'text-amber-400'
                              }`}
                            >
                              ({archiveHealth.issues.length})
                            </span>
                          )}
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
                          onClick={() => setAdminZoneSection('games')}
                          className={`px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                            adminZoneSection === 'games'
                              ? 'bg-orange-500 text-slate-950 shadow-sm'
                              : 'text-slate-300 hover:text-white hover:bg-[#1E293B]'
                          }`}
                        >
                          <Gamepad2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Juegos y Retos</span>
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

                  {/* Global Admin Notification Banner for Archive Health Issues */}
                  {archiveHealth &&
                    !archiveBannerDismissed &&
                    (archiveHealth.status === 'error' ||
                      (archiveHealth.status === 'warning' && adminZoneSection !== 'archive')) && (
                      <div
                        className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                          archiveHealth.status === 'error'
                            ? 'bg-rose-500/10 border-rose-500/35 text-rose-200'
                            : 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <AlertTriangle
                            className={`w-4 h-4 shrink-0 mt-0.5 ${
                              archiveHealth.status === 'error'
                                ? 'text-rose-400'
                                : 'text-amber-400'
                            }`}
                          />
                          <div className="space-y-0.5 min-w-0">
                            <div className="font-semibold">
                              {archiveHealth.status === 'error'
                                ? `Alerta de Archivo Histórico (${archiveHealth.issues.filter((i) => i.severity === 'error').length} error${archiveHealth.issues.filter((i) => i.severity === 'error').length === 1 ? '' : 'es'})`
                                : `Aviso de Archivo Histórico (${archiveHealth.issues.length} ${archiveHealth.issues.length === 1 ? 'aviso' : 'avisos'})`}
                            </div>
                            <div className="space-y-0.5">
                              {(archiveHealth.status === 'error'
                                ? archiveHealth.issues.filter((i) => i.severity === 'error')
                                : archiveHealth.issues
                              )
                                .slice(0, 3)
                                .map((issue) => (
                                  <p
                                    key={`${issue.code}-${issue.message}`}
                                    className="text-[11px] opacity-90 leading-relaxed"
                                  >
                                    {issue.message}
                                  </p>
                                ))}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {adminZoneSection !== 'archive' && (
                            <button
                              type="button"
                              onClick={() => setAdminZoneSection('archive')}
                              className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 font-semibold text-xs transition-colors whitespace-nowrap"
                            >
                              Revisar Archivo Histórico
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setArchiveBannerDismissed(true)}
                            className="px-2 py-1 text-[11px] font-medium opacity-75 hover:opacity-100"
                          >
                            Ocultar
                          </button>
                        </div>
                      </div>
                    )}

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
                    ) : adminZoneSection === 'career_pace' ? (
                      <AdminCareerPacePanel
                        currentConfig={careerPaceConfig}
                        onConfigSaved={onCareerPaceConfigSaved}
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
                    ) : adminZoneSection === 'archive' ? (
                      <AdminArchivePanel
                        onLockSession={handleLockAdminSession}
                        onArchiveMutated={() => {
                          setGamedayRefreshCounter((c) => c + 1);
                          refreshArchiveHealthBanner();
                        }}
                      />
                    ) : adminZoneSection === 'data_sources' ? (
                      <AdminDataSourcesPanel />
                    ) : adminZoneSection === 'games' ? (
                      <AdminGamesConfigPanel
                        players={players}
                        currentConfig={gamesConfig}
                        onConfigSaved={onGamesConfigSaved}
                        onLockSession={handleLockAdminSession}
                      />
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
