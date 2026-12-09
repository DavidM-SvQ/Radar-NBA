import type {
  AdminSecurityConfig,
  AdminSecurityConfigValues,
  AutoStreaksConfig,
  AutoStreaksConfigValues,
  ExperienceMetricsConfig,
  ExperienceMetricsConfigValues,
  ExplosionCategoryId,
  GameDayAlertsPayload,
  GameDayAlertsReadStatePayload,
  GameDayArchiveActionMode,
  GameDayArchiveActionResult,
  GameDayArchiveConfig,
  GameDayArchiveConfigValues,
  GameDayArchiveHealthReport,
  GameDayArchiveOverviewPayload,
  GamedayThresholdsConfig,
  GamedayThresholdsConfigValues,
  GamedayThresholdsNumericKey,
  InspectorDefaultKpisConfig,
  MilestoneNbaAvgCalibrationMeta,
  MilestoneNbaAvgCalibrationPayload,
  MilestoneNotificationCountsPreview,
  MilestoneNotificationsConfig,
  MilestoneNotificationsConfigValues,
  MilestoneNotificationsPayload,
  WebFeatureFlags,
} from '../types/nba';
import {
  DEFAULT_AUTO_STREAKS_CONFIG,
  DEFAULT_AUTO_STREAKS_CONFIG_VALUES,
  normalizeAutoStreaksConfig,
} from './autoStreaksConfig';
import {
  DEFAULT_EXPERIENCE_METRICS_CONFIG,
  DEFAULT_SIMPLE_METRIC_IDS,
  normalizeExperienceMetricsConfig,
} from './experienceMetricsCatalog';
import {
  DEFAULT_PLAYER_NBA_KPI_KEYS,
  DEFAULT_TEAM_NBA_KPI_KEYS,
} from './nbaInspectorAllKpis';
import {
  DEFAULT_GROUPING_PRIORITY_ORDER,
  sanitizeGroupingPriorityOrder,
} from './alertGrouping';
import {
  DEFAULT_SIDEBAR_MENU_CONFIG,
  DEFAULT_SIDEBAR_MENU_CONFIG_VALUES,
  normalizeSidebarMenuConfig,
  readLocalSidebarMenuConfig,
  writeLocalSidebarMenuConfig,
  type SidebarMenuConfig,
  type SidebarMenuConfigValues,
} from './sidebarMenuConfig';
import {
  DEFAULT_DAILY_SUMMARY_CONFIG,
  DEFAULT_DAILY_SUMMARY_CONFIG_VALUES,
  normalizeDailySummaryConfig,
  readLocalDailySummaryConfig,
  writeLocalDailySummaryConfig,
  type DailySummaryConfig,
  type DailySummaryConfigValues,
} from './dailySummaryConfig';
import {
  DEFAULT_FORM_INDEX_CONFIG,
  DEFAULT_FORM_INDEX_CONFIG_VALUES,
  normalizeFormIndexConfig,
  readLocalFormIndexConfig,
  writeLocalFormIndexConfig,
  type FormIndexConfig,
  type FormIndexConfigValues,
} from './formIndexConfig';
import {
  DEFAULT_GAMEDAY_LAYOUT_CONFIG,
  DEFAULT_GAMEDAY_LAYOUT_CONFIG_VALUES,
  normalizeGamedayLayoutConfig,
  readLocalGamedayLayoutConfig,
  writeLocalGamedayLayoutConfig,
  type GamedayLayoutConfig,
  type GamedayLayoutConfigValues,
} from './gamedayLayoutConfig';
import {
  DEFAULT_CAREER_HIGH_PACE_CONFIG,
  DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES,
  normalizeCareerHighPaceConfig,
  readLocalCareerHighPaceConfig,
  writeLocalCareerHighPaceConfig,
  type CareerHighPaceConfig,
  type CareerHighPaceConfigValues,
  type CareerHighPaceResponse,
} from './careerHighPaceConfig';
import {
  DEFAULT_GAMES_CONFIG,
  DEFAULT_GAMES_CONFIG_VALUES,
  normalizeGamesConfig,
  readLocalGamesConfig,
  writeLocalGamesConfig,
  type GamesConfig,
  type GamesConfigValues,
} from './gamesConfig';
import { invalidateCareerHighPaceClientCache } from './careerHighPaceClient';
import {
  invalidateSwrCache,
  seedSwrCache,
  swrFetchJson,
} from './swrHttpClient';

const PUBLIC_CONFIG_FRESH_TTL_MS = 2 * 60 * 1000;
const PUBLIC_CONFIG_STALE_TTL_MS = 10 * 60 * 1000;
const PUBLIC_ALERTS_FRESH_TTL_MS = 90 * 1000;
const PUBLIC_ALERTS_STALE_TTL_MS = 5 * 60 * 1000;

const SWR_PUBLIC_KEYS = {
  webFeatureFlags: 'nba:public:web-feature-flags',
  inspectorKpiDefaults: 'nba:public:inspector-kpi-defaults',
  milestoneNotifications: 'nba:public:notifications',
  gamedayAlertsPrefix: 'nba:public:gameday-alerts:',
  autoStreaksConfig: 'nba:public:streaks-config',
  experienceMetricsConfig: 'nba:public:experience-metrics-config',
  sidebarMenuConfig: 'nba:public:sidebar-menu-config',
  dailySummaryConfig: 'nba:public:daily-summary-config',
  formIndexConfig: 'nba:public:form-index-config',
  gamedayLayoutConfig: 'nba:public:gameday-layout',
  careerHighPaceConfig: 'nba:public:career-pace-config',
  gamesConfig: 'nba:public:games-config',
} as const;

const LEGACY_TOKEN_V2_STORAGE_KEY = 'radarnba_admin_token_v2';
const LEGACY_TOKEN_V1_STORAGE_KEY = 'radarnba_admin_token_v1';
const LEGACY_UNLOCKED_STORAGE_KEY = 'radarnba_private_unlocked';
const ADMIN_SECURITY_BACKUP_KEY = 'radarnba_admin_security_config_v1';
const ADMIN_CSRF_HEADER_NAME = 'X-RadarNBA-CSRF';
const ADMIN_CSRF_HEADER_VALUE = '1';

export type RateLimitBackendKind = 'upstash-redis' | 'memory';

export const CLIENT_DEFAULT_SECURITY_VALUES: AdminSecurityConfigValues = {
  nbaApiLimit: 120,
  nbaApiWindowMinutes: 1,
  nbaRefreshLimit: 15,
  nbaRefreshWindowMinutes: 5,
  adminBruteForceMaxAttempts: 5,
  adminBruteForceWindowMinutes: 15,
  adminFloodLimit: 40,
  adminFloodWindowMinutes: 15,
  adminSessionTtlHours: 12,
};

export const CLIENT_SECURITY_BOUNDS: Record<
  keyof AdminSecurityConfigValues,
  { min: number; max: number }
> = {
  nbaApiLimit: { min: 20, max: 2000 },
  nbaApiWindowMinutes: { min: 1, max: 60 },
  nbaRefreshLimit: { min: 2, max: 200 },
  nbaRefreshWindowMinutes: { min: 1, max: 60 },
  adminBruteForceMaxAttempts: { min: 2, max: 25 },
  adminBruteForceWindowMinutes: { min: 1, max: 180 },
  adminFloodLimit: { min: 10, max: 500 },
  adminFloodWindowMinutes: { min: 1, max: 180 },
  adminSessionTtlHours: { min: 1, max: 168 },
};

export interface AdminLoginResult {
  ok: boolean;
  error?: string;
  lockedOut?: boolean;
  notConfigured?: boolean;
  needsSetup?: boolean;
  retryAfterSeconds?: number;
  expiresAt?: number;
}

export interface CircuitMetricsClient {
  provider: string;
  state: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
  consecutiveFailures: number;
  failureThreshold: number;
  totalFailures: number;
  totalSuccesses: number;
  totalShortCircuits: number;
  trippedCount: number;
  lastFailureTime: string | null;
  lastFailureReason: string | null;
  lastSuccessTime: string | null;
  cooldownMs: number;
  openRemainingMs: number;
}

export interface AdminPasscodeSourceInfo {
  source: 'rotated' | 'env' | 'claimed' | 'unconfigured';
  storage: 'upstash-redis' | 'disk' | 'env' | 'memory';
  updatedAt: number;
}

export interface AdminSecurityConfigResponse {
  ok: boolean;
  config?: AdminSecurityConfig;
  defaults?: AdminSecurityConfigValues;
  rateLimitBackend?: RateLimitBackendKind;
  circuits?: Record<string, CircuitMetricsClient>;
  passcodeInfo?: AdminPasscodeSourceInfo;
  error?: string;
  unauthorized?: boolean;
}

/**
 * Purges any legacy session tokens previously stored in Web Storage.
 * Active admin sessions live exclusively in an HttpOnly; Secure; SameSite=Strict cookie
 * inaccessible to JavaScript (XSS-proof).
 */
export function purgeLegacyAdminBrowserStorage(): void {
  if (typeof window === 'undefined') return;
  const legacyKeys = [
    LEGACY_TOKEN_V2_STORAGE_KEY,
    LEGACY_TOKEN_V1_STORAGE_KEY,
    LEGACY_UNLOCKED_STORAGE_KEY,
    'radarnba_admin_session_token_v3',
  ];
  for (const key of legacyKeys) {
    try {
      sessionStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }
}

let memoryAdminToken: string | null = null;

export function setAdminSessionToken(token: string | null): void {
  memoryAdminToken = token;
}

export function getAdminSessionToken(): string | null {
  return memoryAdminToken;
}

export function buildAdminAuthHeaders(
  extraHeaders?: Record<string, string>
): Record<string, string> {
  const token = getAdminSessionToken();
  const headers: Record<string, string> = {
    [ADMIN_CSRF_HEADER_NAME]: ADMIN_CSRF_HEADER_VALUE,
    ...(extraHeaders || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

function readLocalSecurityBackup(): AdminSecurityConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(ADMIN_SECURITY_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AdminSecurityConfig>;
    if (!parsed || typeof parsed !== 'object') return null;
    for (const key of Object.keys(
      CLIENT_SECURITY_BOUNDS
    ) as Array<keyof AdminSecurityConfigValues>) {
      const val = Number(parsed[key]);
      const b = CLIENT_SECURITY_BOUNDS[key];
      if (!Number.isInteger(val) || val < b.min || val > b.max) {
        return null;
      }
    }
    return {
      nbaApiLimit: Number(parsed.nbaApiLimit),
      nbaApiWindowMinutes: Number(parsed.nbaApiWindowMinutes),
      nbaRefreshLimit: Number(parsed.nbaRefreshLimit),
      nbaRefreshWindowMinutes: Number(parsed.nbaRefreshWindowMinutes),
      adminBruteForceMaxAttempts: Number(parsed.adminBruteForceMaxAttempts),
      adminBruteForceWindowMinutes: Number(parsed.adminBruteForceWindowMinutes),
      adminFloodLimit: Number(parsed.adminFloodLimit),
      adminFloodWindowMinutes: Number(parsed.adminFloodWindowMinutes),
      adminSessionTtlHours: Number(parsed.adminSessionTtlHours),
      updatedAt:
        typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)
          ? parsed.updatedAt
          : 0,
    };
  } catch {
    return null;
  }
}

function writeLocalSecurityBackup(cfg: AdminSecurityConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ADMIN_SECURITY_BACKUP_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

export async function loginAdminWithPasscode(
  passcode: string
): Promise<AdminLoginResult> {
  purgeLegacyAdminBrowserStorage();
  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ passcode }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      expiresAt?: number;
      error?: string;
      code?: string;
      needsSetup?: boolean;
      retryAfterSeconds?: number;
      token?: string;
    };

    if (res.status === 409 && (data.needsSetup || data.code === 'ADMIN_SETUP_REQUIRED')) {
      return {
        ok: false,
        needsSetup: true,
        error:
          data.error ||
          'Todavía no hay una clave inicial configurada. Configúrala ahora para activar la zona privada.',
      };
    }

    if (res.status === 503 || data.code === 'ADMIN_ENV_NOT_CONFIGURED') {
      return {
        ok: false,
        notConfigured: true,
        error:
          data.error ||
          'Acceso administrativo deshabilitado por seguridad: faltan las variables de entorno obligatorias en el servidor.',
      };
    }

    if (res.status === 429) {
      return {
        ok: false,
        lockedOut: true,
        retryAfterSeconds:
          typeof data.retryAfterSeconds === 'number'
            ? data.retryAfterSeconds
            : 900,
        error:
          data.error ||
          'Demasiados intentos fallidos. Acceso bloqueado temporalmente por seguridad.',
      };
    }

    if (!res.ok || !data.ok) {
      setAdminSessionToken(null);
      return {
        ok: false,
        error: data.error || 'Clave incorrecta. Inténtalo de nuevo.',
      };
    }

    if (data.token) {
      setAdminSessionToken(data.token);
    }

    return {
      ok: true,
      expiresAt: data.expiresAt,
    };
  } catch {
    return {
      ok: false,
      error: 'No se pudo conectar con el servidor para verificar la clave.',
    };
  }
}

export async function setupInitialAdminPasscode(
  passcode: string
): Promise<AdminLoginResult> {
  purgeLegacyAdminBrowserStorage();
  try {
    const res = await fetch('/api/admin/setup', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ passcode }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      expiresAt?: number;
      error?: string;
      code?: string;
      token?: string;
    };

    if (!res.ok || !data.ok) {
      setAdminSessionToken(null);
      return {
        ok: false,
        error: data.error || 'No se pudo configurar la clave inicial de administración.',
      };
    }

    if (data.token) {
      setAdminSessionToken(data.token);
    }

    return {
      ok: true,
      expiresAt: data.expiresAt,
    };
  } catch {
    return {
      ok: false,
      error: 'No se pudo conectar con el servidor para guardar la clave inicial.',
    };
  }
}

export async function fetchAdminSessionStatus(): Promise<{
  authenticated: boolean;
  needsSetup: boolean;
}> {
  purgeLegacyAdminBrowserStorage();
  try {
    const res = await fetch('/api/admin/session', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    const data = (await res.json().catch(() => ({}))) as {
      authenticated?: boolean;
      needsSetup?: boolean;
    };
    return {
      authenticated: Boolean(res.ok && data.authenticated),
      needsSetup: Boolean(data.needsSetup),
    };
  } catch {
    return { authenticated: false, needsSetup: false };
  }
}

export async function verifyStoredAdminSession(): Promise<boolean> {
  const status = await fetchAdminSessionStatus();
  return status.authenticated;
}

export async function logoutAdminSession(): Promise<void> {
  setAdminSessionToken(null);
  purgeLegacyAdminBrowserStorage();
  try {
    await fetch('/api/admin/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders(),
    });
  } catch {
    // Ignore network errors on logout
  }
}

export async function fetchAdminSecurityConfig(): Promise<AdminSecurityConfigResponse> {
  try {
    const res = await fetch('/api/admin/security-config', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });

    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true, error: 'Sesión expirada o no disponible.' };
    }

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      config?: AdminSecurityConfig;
      defaults?: AdminSecurityConfigValues;
      rateLimitBackend?: RateLimitBackendKind;
      circuits?: Record<string, CircuitMetricsClient>;
      passcodeInfo?: AdminPasscodeSourceInfo;
      error?: string;
    };

    if (!res.ok || !data.config) {
      return {
        ok: false,
        error: data.error || 'No se pudo leer la configuración de seguridad.',
      };
    }

    // Reconcile if non-Redis cold-start booted at updatedAt=0 while browser backup holds saved settings
    const localBackup = readLocalSecurityBackup();
    if (
      data.config.updatedAt === 0 &&
      localBackup &&
      localBackup.updatedAt > 0
    ) {
      const { updatedAt: _u, ...valuesOnly } = localBackup;
      const synced = await updateAdminSecurityConfig(valuesOnly);
      if (synced.ok && synced.config) {
        return { ...synced, passcodeInfo: data.passcodeInfo };
      }
    }

    writeLocalSecurityBackup(data.config);
    return {
      ok: true,
      config: data.config,
      defaults: data.defaults || CLIENT_DEFAULT_SECURITY_VALUES,
      rateLimitBackend: data.rateLimitBackend || 'memory',
      circuits: data.circuits,
      passcodeInfo: data.passcodeInfo,
    };
  } catch {
    return {
      ok: false,
      error: 'Error de conexión al consultar los límites del servidor.',
    };
  }
}

export interface AdminChangePasscodeResult {
  ok: boolean;
  unauthorized?: boolean;
  lockedOut?: boolean;
  retryAfterSeconds?: number;
  passcodeInfo?: AdminPasscodeSourceInfo;
  error?: string;
}

export async function changeAdminPasscodeClient(
  currentPasscode: string,
  newPasscode: string
): Promise<AdminChangePasscodeResult> {
  try {
    const res = await fetch('/api/admin/change-passcode', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ currentPasscode, newPasscode }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      token?: string;
      code?: string;
      error?: string;
      retryAfterSeconds?: number;
      passcodeInfo?: AdminPasscodeSourceInfo;
    };

    if (res.status === 429) {
      return {
        ok: false,
        lockedOut: true,
        retryAfterSeconds: data.retryAfterSeconds,
        error:
          data.error ||
          'Demasiados intentos fallidos. Espera unos minutos antes de volver a intentarlo.',
      };
    }

    if (res.status === 401 && data.code === 'ADMIN_AUTH_REQUIRED') {
      return {
        ok: false,
        unauthorized: true,
        error: data.error || 'Sesión expirada. Inicia sesión de nuevo.',
      };
    }

    if (res.status === 403 || res.status === 503) {
      return {
        ok: false,
        unauthorized: res.status === 503,
        error: data.error || 'No se pudo verificar la autorización de la solicitud.',
      };
    }

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: data.error || 'No se pudo cambiar la contraseña de zona Admin.',
      };
    }

    if (data.token) {
      setAdminSessionToken(data.token);
    }

    return {
      ok: true,
      passcodeInfo: data.passcodeInfo,
    };
  } catch {
    return {
      ok: false,
      error: 'Error de conexión al intentar actualizar la contraseña en el servidor.',
    };
  }
}

export async function resetAdminCircuitBreakers(): Promise<boolean> {
  try {
    const res = await fetch('/api/admin/circuit-breaker/reset', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders(),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function updateAdminSecurityConfig(
  values: AdminSecurityConfigValues
): Promise<AdminSecurityConfigResponse> {
  try {
    const res = await fetch('/api/admin/security-config', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(values),
    });

    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true, error: 'Sesión expirada o no disponible.' };
    }

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      config?: AdminSecurityConfig;
      defaults?: AdminSecurityConfigValues;
      rateLimitBackend?: RateLimitBackendKind;
      error?: string;
    };

    if (!res.ok || !data.config) {
      return {
        ok: false,
        error: data.error || 'Parámetros fuera de rango permitido.',
      };
    }

    writeLocalSecurityBackup(data.config);
    return {
      ok: true,
      config: data.config,
      defaults: data.defaults || CLIENT_DEFAULT_SECURITY_VALUES,
      rateLimitBackend: data.rateLimitBackend || 'memory',
    };
  } catch {
    return {
      ok: false,
      error: 'Error de conexión al guardar la configuración.',
    };
  }
}

export async function resetAdminSecurityConfigDefaults(): Promise<AdminSecurityConfigResponse> {
  try {
    const res = await fetch('/api/admin/security-config/reset-defaults', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders(),
    });

    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true, error: 'Sesión expirada o no disponible.' };
    }

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      config?: AdminSecurityConfig;
      defaults?: AdminSecurityConfigValues;
      rateLimitBackend?: RateLimitBackendKind;
      error?: string;
    };

    if (!res.ok || !data.config) {
      return {
        ok: false,
        error: data.error || 'No se pudieron restaurar los valores base.',
      };
    }

    writeLocalSecurityBackup(data.config);
    return {
      ok: true,
      config: data.config,
      defaults: data.defaults || CLIENT_DEFAULT_SECURITY_VALUES,
      rateLimitBackend: data.rateLimitBackend || 'memory',
    };
  } catch {
    return {
      ok: false,
      error: 'Error de conexión al restaurar valores base.',
    };
  }
}

export async function resetAdminRateLimitCounters(): Promise<{
  ok: boolean;
  error?: string;
  unauthorized?: boolean;
}> {
  try {
    const res = await fetch('/api/admin/security-config/reset-counters', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders(),
    });

    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true, error: 'Sesión expirada o no disponible.' };
    }

    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      return {
        ok: false,
        error: data.error || 'No se pudieron limpiar los contadores IP.',
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Error de conexión al limpiar contadores IP.',
    };
  }
}

export interface TelemetrySummaryClient {
  uptimeSeconds: number;
  totalRequests: number;
  requestsLastMinute: number;
  statusDistribution: {
    s2xx: number;
    s3xx: number;
    s4xx: number;
    s5xx: number;
  };
  latency: {
    avgMs: number;
    p50Ms: number;
    p90Ms: number;
    p95Ms: number;
  };
  errorRatePct: number;
  activeAlerts: Array<{
    id: string;
    triggeredAt: string;
    type: string;
    severity: 'medium' | 'high' | 'critical';
    title: string;
    description: string;
    metrics: Record<string, any>;
  }>;
  recentLogs: Array<{
    id: string;
    timestamp: string;
    level: string;
    event: string;
    method?: string;
    path?: string;
    statusCode?: number;
    durationMs?: number;
    ipHash?: string;
    meta?: Record<string, any>;
  }>;
}

export async function fetchAdminTelemetry(): Promise<{
  ok: boolean;
  telemetry?: TelemetrySummaryClient;
  error?: string;
  unauthorized?: boolean;
}> {
  try {
    const res = await fetch('/api/admin/telemetry', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      telemetry?: TelemetrySummaryClient;
      error?: string;
    };
    if (!res.ok || !data.telemetry) {
      return {
        ok: false,
        error: data.error || 'No se pudieron consultar los datos de telemetría.',
      };
    }
    return { ok: true, telemetry: data.telemetry };
  } catch {
    return { ok: false, error: 'Error de red al consultar la telemetría.' };
  }
}

const GAMEDAY_THRESHOLDS_BACKUP_KEY = 'radarnba_gameday_thresholds_v1';

export const DEFAULT_EXPLOSION_CATEGORY_ORDER: ExplosionCategoryId[] = [
  'career_high',
  'scoring',
  'shooting',
  'threes',
  'rebounds',
  'assists',
  'stocks',
];

export const EXPLOSION_CATEGORY_META: Record<
  ExplosionCategoryId,
  { label: string; shortLabel: string; description: string }
> = {
  career_high: {
    label: 'Récord personal de carrera (Career High)',
    shortLabel: 'Career High',
    description:
      'Máximo histórico NBA verificado (≥15 PJ de carrera) en puntos (≥20), rebotes (≥12), asistencias (≥9), triples (≥5), robos (≥4) o tapones (≥4).',
  },
  scoring: {
    label: 'Exhibición anotadora (PTS)',
    shortLabel: 'Anotación',
    description:
      'Salto acusado de anotación por encima de su promedio previo con impacto estadístico (Z-Score).',
  },
  shooting: {
    label: 'Explosión de puntería (TS%)',
    shortLabel: 'Puntería (TS%)',
    description:
      'Noche de eficacia extraordinaria en True Shooting (≥6 TCI y ≥12 PTS), sin penalizar si jugó más minutos.',
  },
  threes: {
    label: 'Explosión desde el triple (3PM)',
    shortLabel: 'Triples (3PM)',
    description:
      'Volumen de triples anotados muy superior a su media habitual.',
  },
  rebounds: {
    label: 'Dominio en el rebote (REB)',
    shortLabel: 'Rebotes',
    description:
      'Producción excepcional en el cristal por encima de su estándar habitual.',
  },
  assists: {
    label: 'Recital en la dirección (AST)',
    shortLabel: 'Asistencias',
    description:
      'Generación sobresaliente de juego y pases de canasta frente a su media.',
  },
  stocks: {
    label: 'Muralla defensiva (Robos + Tapones)',
    shortLabel: 'Stocks (ROB+TAP)',
    description:
      'Impacto defensivo determinante combinando robos y tapones.',
  },
};

export function normalizeExplosionCategoryOrder(
  raw?: unknown
): ExplosionCategoryId[] {
  const validSet = new Set<string>(DEFAULT_EXPLOSION_CATEGORY_ORDER);
  const out: ExplosionCategoryId[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (
        typeof item === 'string' &&
        validSet.has(item) &&
        !out.includes(item as ExplosionCategoryId)
      ) {
        out.push(item as ExplosionCategoryId);
      }
    }
  }
  for (const fallback of DEFAULT_EXPLOSION_CATEGORY_ORDER) {
    if (!out.includes(fallback)) out.push(fallback);
  }
  return out;
}

export const DEFAULT_GAMEDAY_THRESHOLDS_VALUES: GamedayThresholdsConfigValues = {
  // 03A. Noches de Explosión
  explosionShootingTsDiff: 10.0,
  explosion3pMinMade: 4,
  explosion3pDelta: 3.0,
  explosionRebMinTotal: 10,
  explosionRebDelta: 4.0,
  explosionAstMinTotal: 8,
  explosionAstDelta: 4.0,
  explosionStocksMinTotal: 5,
  explosionStocksDelta: 2.5,
  explosionScoringPtsDelta: 8.0,
  explosionZScoreThreshold: 1.8,
  explosionCategoryOrder: [...DEFAULT_EXPLOSION_CATEGORY_ORDER],

  // 03B. Batacazos de Titulares
  starterMinMinutesAvg: 24.0,
  starterMinPointsAvg: 14.0,
  slumpScoringDropPts: 7.5,
  slumpShootingMaxTsPct: 42.0,
  slumpShootingTsDrop: 12.0,
  slumpFoulsTroubleCount: 5,
  slumpFoulsMinutesCut: 6.0,
  slumpTurnoversCount: 5,
  slumpTurnoversDelta: 2.5,
  slump3pSpecialistAvg: 2.0,
  slump3pDropDelta: 2.0,
  slumpAstFacilitatorAvg: 6.0,
  slumpAstDropDelta: 3.5,
  slumpRebInteriorAvg: 8.5,
  slumpRebDropDelta: 4.5,
  slumpMinutesCutDelta: 8.0,
};

export const GAMEDAY_THRESHOLDS_BOUNDS: Record<
  GamedayThresholdsNumericKey,
  { min: number; max: number; step: number; label: string; group: '03A' | '03B'; unit: string; description: string }
> = {
  // 03A Explosiones
  explosionShootingTsDiff: {
    min: 4.0,
    max: 25.0,
    step: 0.5,
    label: 'Salto Mínimo en Puntería (TS%)',
    group: '03A',
    unit: 'pp',
    description: 'Puntos porcentuales de mejora en True Shooting respecto a la media de la temporada 2026-27.',
  },
  explosion3pMinMade: {
    min: 2,
    max: 10,
    step: 1,
    label: 'Mínimo Triples Convertidos',
    group: '03A',
    unit: '3PM',
    description: 'Cantidad mínima de triples anotados en el partido para calificar explosión exterior.',
  },
  explosion3pDelta: {
    min: 1.0,
    max: 6.0,
    step: 0.5,
    label: 'Salto sobre Media de Triples',
    group: '03A',
    unit: '3PM',
    description: 'Diferencia mínima de triples anotados sobre el promedio de temporada.',
  },
  explosionRebMinTotal: {
    min: 6,
    max: 18,
    step: 1,
    label: 'Mínimo Rebotes Capturados',
    group: '03A',
    unit: 'REB',
    description: 'Suelo de rebotes totales en la noche para la etiqueta de Dominio en el Rebote.',
  },
  explosionRebDelta: {
    min: 2.0,
    max: 8.0,
    step: 0.5,
    label: 'Salto sobre Media de Rebotes',
    group: '03A',
    unit: 'REB',
    description: 'Incremento neto de rebotes frente al estándar del jugador en la temporada.',
  },
  explosionAstMinTotal: {
    min: 5,
    max: 16,
    step: 1,
    label: 'Mínimo Asistencias Repartidas',
    group: '03A',
    unit: 'AST',
    description: 'Suelo de pases de canasta para activar la etiqueta Recital en la Dirección.',
  },
  explosionAstDelta: {
    min: 2.0,
    max: 8.0,
    step: 0.5,
    label: 'Salto sobre Media de Asistencias',
    group: '03A',
    unit: 'AST',
    description: 'Diferencia positiva de asistencias sobre el promedio del jugador.',
  },
  explosionStocksMinTotal: {
    min: 3,
    max: 8,
    step: 1,
    label: 'Mínimo Stocks Totales (Robos+Tapones)',
    group: '03A',
    unit: 'Stocks',
    description: 'Suelo de robos + tapones en el partido para Muralla Defensiva en Stocks.',
  },
  explosionStocksDelta: {
    min: 1.5,
    max: 5.0,
    step: 0.5,
    label: 'Salto sobre Media de Stocks',
    group: '03A',
    unit: 'Stocks',
    description: 'Superávit de stocks en la noche respecto a su media habitual.',
  },
  explosionScoringPtsDelta: {
    min: 4.0,
    max: 16.0,
    step: 0.5,
    label: 'Salto Anotador (Exhibición Anotadora)',
    group: '03A',
    unit: 'PTS',
    description: 'Puntos por encima de su media habitual para activar la categoría Exhibición Anotadora.',
  },
  explosionZScoreThreshold: {
    min: 1.2,
    max: 2.6,
    step: 0.1,
    label: 'Umbral Estadístico Z-Score (σ)',
    group: '03A',
    unit: 'σ',
    description: 'Desviaciones estándar respecto a la distribución habitual del jugador.',
  },

  // 03B Batacazos
  starterMinMinutesAvg: {
    min: 18.0,
    max: 32.0,
    step: 0.5,
    label: 'Filtro: Minutos Medios de Titular',
    group: '03B',
    unit: 'MIN',
    description: 'Minutaje promedio requerido para ser considerado titular consolidado.',
  },
  starterMinPointsAvg: {
    min: 8.0,
    max: 22.0,
    step: 0.5,
    label: 'Filtro: Puntos Medios de Referente',
    group: '03B',
    unit: 'PTS',
    description: 'Promedio anotador habitual exigido para evaluar batacazos ofensivos.',
  },
  slumpScoringDropPts: {
    min: 4.0,
    max: 14.0,
    step: 0.5,
    label: 'Caída de Puntos para Frenado Defensivo',
    group: '03B',
    unit: 'PTS',
    description: 'Déficit de anotación frente a su promedio habitual para marcar batacazo por puntos.',
  },
  slumpShootingMaxTsPct: {
    min: 35.0,
    max: 50.0,
    step: 0.5,
    label: 'Techo de TS% para Atasco en el Tiro',
    group: '03B',
    unit: '% TS',
    description: 'Porcentaje True Shooting máximo en la noche para diagnosticar atasco de efectividad.',
  },
  slumpShootingTsDrop: {
    min: 6.0,
    max: 20.0,
    step: 0.5,
    label: 'Caída Porcentual de TS% vs Media',
    group: '03B',
    unit: 'pp',
    description: 'Desplome mínimo en puntos porcentuales respecto a su TS% habitual.',
  },
  slumpFoulsTroubleCount: {
    min: 4,
    max: 6,
    step: 1,
    label: 'Faltas para Lastrado por Faltas',
    group: '03B',
    unit: 'Faltas',
    description: 'Infracciones personales acumuladas que limitan el minutaje del titular.',
  },
  slumpFoulsMinutesCut: {
    min: 3.0,
    max: 10.0,
    step: 0.5,
    label: 'Corte de Minutos por 4 Faltas',
    group: '03B',
    unit: 'MIN',
    description: 'Minutos perdidos frente a su media si comete 4 faltas tempranas.',
  },
  slumpTurnoversCount: {
    min: 3,
    max: 8,
    step: 1,
    label: 'Pérdidas para Sangría de Balón',
    group: '03B',
    unit: 'TOV',
    description: 'Cantidad mínima de pérdidas cometidas en la noche.',
  },
  slumpTurnoversDelta: {
    min: 1.0,
    max: 5.0,
    step: 0.5,
    label: 'Salto sobre Media de Pérdidas',
    group: '03B',
    unit: 'TOV',
    description: 'Pérdidas cometidas por encima de su estándar habitual.',
  },
  slump3pSpecialistAvg: {
    min: 1.2,
    max: 3.5,
    step: 0.1,
    label: 'Triples Medios de Especialista',
    group: '03B',
    unit: '3PM',
    description: 'Promedio de triples exigido para considerar al jugador triplista habitual.',
  },
  slump3pDropDelta: {
    min: 1.0,
    max: 4.0,
    step: 0.5,
    label: 'Caída de Triples Anotados',
    group: '03B',
    unit: '3PM',
    description: 'Déficit de triples en la noche (con $\\le 1$ anotado en $\\ge 5$ intentos).',
  },
  slumpAstFacilitatorAvg: {
    min: 4.0,
    max: 9.0,
    step: 0.5,
    label: 'Asistencias Medias de Generador',
    group: '03B',
    unit: 'AST',
    description: 'Promedio habitual exigido para evaluar Apagón en la Dirección.',
  },
  slumpAstDropDelta: {
    min: 2.0,
    max: 6.0,
    step: 0.5,
    label: 'Caída de Asistencias Repartidas',
    group: '03B',
    unit: 'AST',
    description: 'Déficit de pases de canasta frente a su promedio habitual.',
  },
  slumpRebInteriorAvg: {
    min: 6.0,
    max: 12.0,
    step: 0.5,
    label: 'Rebotes Medios de Interior / Pívot',
    group: '03B',
    unit: 'REB',
    description: 'Promedio de rebotes exigido para evaluar Superado en el Cristal.',
  },
  slumpRebDropDelta: {
    min: 2.5,
    max: 7.0,
    step: 0.5,
    label: 'Caída de Rebotes Capturados',
    group: '03B',
    unit: 'REB',
    description: 'Déficit de rebotes en la noche frente a su estándar habitual.',
  },
  slumpMinutesCutDelta: {
    min: 4.0,
    max: 14.0,
    step: 0.5,
    label: 'Recorte de Minutos en Rotación',
    group: '03B',
    unit: 'MIN',
    description: 'Minutos perdidos en pista por decisión técnica o descarte táctico.',
  },
};

export const GAMEDAY_THRESHOLDS_NUMERIC_KEYS = Object.keys(
  GAMEDAY_THRESHOLDS_BOUNDS
) as GamedayThresholdsNumericKey[];

function normalizeThresholdsConfig(
  raw: Partial<GamedayThresholdsConfig> | null | undefined
): GamedayThresholdsConfig {
  return {
    ...DEFAULT_GAMEDAY_THRESHOLDS_VALUES,
    ...(raw || {}),
    explosionCategoryOrder: normalizeExplosionCategoryOrder(
      raw?.explosionCategoryOrder
    ),
    updatedAt: typeof raw?.updatedAt === 'number' ? raw.updatedAt : 0,
  };
}

export interface AdminGamedayThresholdsResponse {
  ok: boolean;
  config?: GamedayThresholdsConfig;
  defaults?: GamedayThresholdsConfigValues;
  error?: string;
  unauthorized?: boolean;
}

function readLocalThresholdsBackup(): GamedayThresholdsConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(GAMEDAY_THRESHOLDS_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.explosionShootingTsDiff === 'number') {
      return normalizeThresholdsConfig(parsed);
    }
  } catch {
    // Ignore parse error
  }
  return null;
}

function writeLocalThresholdsBackup(cfg: GamedayThresholdsConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(GAMEDAY_THRESHOLDS_BACKUP_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage error
  }
}

export async function fetchAdminGamedayThresholds(): Promise<AdminGamedayThresholdsResponse> {
  try {
    const res = await fetch('/api/admin/gameday-thresholds', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.config) {
      const normalized = normalizeThresholdsConfig(data.config);
      writeLocalThresholdsBackup(normalized);
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults
          ? {
              ...DEFAULT_GAMEDAY_THRESHOLDS_VALUES,
              ...data.defaults,
              explosionCategoryOrder: normalizeExplosionCategoryOrder(
                data.defaults.explosionCategoryOrder
              ),
            }
          : DEFAULT_GAMEDAY_THRESHOLDS_VALUES,
      };
    }
  } catch {
    // Network fallback
  }

  const local = readLocalThresholdsBackup();
  if (local) {
    return {
      ok: true,
      config: local,
      defaults: DEFAULT_GAMEDAY_THRESHOLDS_VALUES,
    };
  }

  return {
    ok: true,
    config: { ...DEFAULT_GAMEDAY_THRESHOLDS_VALUES, updatedAt: 0 },
    defaults: DEFAULT_GAMEDAY_THRESHOLDS_VALUES,
  };
}

export async function updateAdminGamedayThresholds(
  values: GamedayThresholdsConfigValues
): Promise<AdminGamedayThresholdsResponse> {
  const payload: GamedayThresholdsConfigValues = {
    ...values,
    explosionCategoryOrder: normalizeExplosionCategoryOrder(
      values.explosionCategoryOrder
    ),
  };
  try {
    const res = await fetch('/api/admin/gameday-thresholds', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.config) {
      const normalized = normalizeThresholdsConfig(data.config);
      writeLocalThresholdsBackup(normalized);
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults
          ? {
              ...DEFAULT_GAMEDAY_THRESHOLDS_VALUES,
              ...data.defaults,
              explosionCategoryOrder: normalizeExplosionCategoryOrder(
                data.defaults.explosionCategoryOrder
              ),
            }
          : DEFAULT_GAMEDAY_THRESHOLDS_VALUES,
      };
    }
    return {
      ok: false,
      error: data.error || 'No se pudieron guardar los criterios de jornada.',
    };
  } catch {
    const fallbackConfig: GamedayThresholdsConfig = {
      ...payload,
      updatedAt: Date.now(),
    };
    writeLocalThresholdsBackup(fallbackConfig);
    return {
      ok: true,
      config: fallbackConfig,
      defaults: DEFAULT_GAMEDAY_THRESHOLDS_VALUES,
    };
  }
}

export async function resetAdminGamedayThresholdsDefaults(): Promise<AdminGamedayThresholdsResponse> {
  try {
    const res = await fetch('/api/admin/gameday-thresholds/reset-defaults', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.config) {
      const normalized = normalizeThresholdsConfig(data.config);
      writeLocalThresholdsBackup(normalized);
      return {
        ok: true,
        config: normalized,
        defaults: DEFAULT_GAMEDAY_THRESHOLDS_VALUES,
      };
    }
  } catch {
    // Network fallback
  }

  const resetConfig: GamedayThresholdsConfig = {
    ...DEFAULT_GAMEDAY_THRESHOLDS_VALUES,
    updatedAt: Date.now(),
  };
  writeLocalThresholdsBackup(resetConfig);
  return {
    ok: true,
    config: resetConfig,
    defaults: DEFAULT_GAMEDAY_THRESHOLDS_VALUES,
  };
}

export interface GamedayThresholdCountsPreview {
  counts03A: Record<string, number>;
  counts03B: Record<string, number>;
  total03A: number;
  total03B: number;
  totalCombined: number;
}

export async function previewAdminGamedayThresholdsCounts(
  values: GamedayThresholdsConfigValues,
  signal?: AbortSignal
): Promise<{ ok: boolean; preview?: GamedayThresholdCountsPreview; error?: string; unauthorized?: boolean }> {
  try {
    const res = await fetch('/api/admin/gameday-thresholds/preview-counts', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(values),
      signal,
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.counts03A) {
      return {
        ok: true,
        preview: {
          counts03A: data.counts03A,
          counts03B: data.counts03B,
          total03A: Number(data.total03A || 0),
          total03B: Number(data.total03B || 0),
          totalCombined: Number(data.totalCombined || 0),
        },
      };
    }
    return { ok: false, error: data?.error || 'No se pudo calcular la simulación de criterios.' };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false };
    }
    return { ok: false, error: 'Error al consultar la simulación.' };
  }
}

const WEB_FEATURE_FLAGS_BACKUP_KEY = 'radarnba_web_feature_flags_v2';

export const DEFAULT_WEB_FEATURE_FLAGS: WebFeatureFlags = {
  showHeroicBadges: false,
  themeStyle: 'v3_broadcast',
  defaultVisualDensity: 'editorial',
  defaultSeasonMode: '2027',
  defaultPlayerMatchWindow: 18,
  minZScore: 1.5,
  minPctDelta: 15,
  minMinutes: 18,
  updatedAt: 0,
};

function normalizeWebFeatureFlags(raw: unknown): WebFeatureFlags | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.showHeroicBadges !== 'boolean' &&
    obj.themeStyle !== 'v2_editorial' &&
    obj.themeStyle !== 'classic' &&
    obj.themeStyle !== 'v3_broadcast' &&
    obj.defaultVisualDensity !== 'editorial' &&
    obj.defaultVisualDensity !== 'compact' &&
    obj.defaultSeasonMode === undefined
  ) {
    return null;
  }
  const numOr = (v: unknown, min: number, max: number, fb: number, dec = 0) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fb;
    const c = Math.max(min, Math.min(max, n));
    return dec > 0 ? Math.round(c * 10 ** dec) / 10 ** dec : Math.round(c);
  };
  return {
    showHeroicBadges:
      typeof obj.showHeroicBadges === 'boolean'
        ? obj.showHeroicBadges
        : DEFAULT_WEB_FEATURE_FLAGS.showHeroicBadges,
    themeStyle:
      obj.themeStyle === 'classic' ||
      obj.themeStyle === 'v2_editorial' ||
      obj.themeStyle === 'v3_broadcast'
        ? obj.themeStyle
        : DEFAULT_WEB_FEATURE_FLAGS.themeStyle,
    defaultVisualDensity:
      obj.defaultVisualDensity === 'compact' ||
      obj.defaultVisualDensity === 'editorial'
        ? obj.defaultVisualDensity
        : DEFAULT_WEB_FEATURE_FLAGS.defaultVisualDensity,
    defaultSeasonMode:
      obj.defaultSeasonMode === '2027' ||
      obj.defaultSeasonMode === '2026' ||
      obj.defaultSeasonMode === '2025' ||
      obj.defaultSeasonMode === '2024'
        ? obj.defaultSeasonMode
        : DEFAULT_WEB_FEATURE_FLAGS.defaultSeasonMode,
    defaultPlayerMatchWindow: numOr(
      obj.defaultPlayerMatchWindow,
      3,
      82,
      DEFAULT_WEB_FEATURE_FLAGS.defaultPlayerMatchWindow ?? 18,
      0
    ),
    minZScore: numOr(
      obj.minZScore,
      0.5,
      3.0,
      DEFAULT_WEB_FEATURE_FLAGS.minZScore ?? 1.5,
      1
    ),
    minPctDelta: numOr(
      obj.minPctDelta,
      5,
      50,
      DEFAULT_WEB_FEATURE_FLAGS.minPctDelta ?? 15,
      0
    ),
    minMinutes: numOr(
      obj.minMinutes,
      5,
      35,
      DEFAULT_WEB_FEATURE_FLAGS.minMinutes ?? 18,
      0
    ),
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : 0,
  };
}

function readLocalWebFeatureFlags(): WebFeatureFlags | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(WEB_FEATURE_FLAGS_BACKUP_KEY);
    if (!raw) return null;
    return normalizeWebFeatureFlags(JSON.parse(raw));
  } catch {
    // Ignore parse error
  }
  return null;
}

function writeLocalWebFeatureFlags(flags: WebFeatureFlags): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(WEB_FEATURE_FLAGS_BACKUP_KEY, JSON.stringify(flags));
  } catch {
    // Ignore storage error
  }
}

export async function fetchPublicWebFeatureFlags(): Promise<WebFeatureFlags> {
  try {
    return await swrFetchJson<WebFeatureFlags>({
      key: SWR_PUBLIC_KEYS.webFeatureFlags,
      url: '/api/nba/web-feature-flags',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as { flags?: unknown };
        const normalized = normalizeWebFeatureFlags(data?.flags);
        if (!normalized) throw new Error('Invalid web feature flags');
        return normalized;
      },
      onUpdate: (normalized) => {
        writeLocalWebFeatureFlags(normalized);
      },
    });
  } catch {
    // Network fallback
  }
  return readLocalWebFeatureFlags() ?? { ...DEFAULT_WEB_FEATURE_FLAGS };
}

export interface AdminWebFeatureFlagsResponse {
  ok: boolean;
  unauthorized?: boolean;
  flags?: WebFeatureFlags;
  error?: string;
}

export async function fetchAdminWebFeatureFlags(): Promise<AdminWebFeatureFlagsResponse> {
  try {
    const res = await fetch('/api/admin/web-feature-flags', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    const normalized = res.ok ? normalizeWebFeatureFlags(data?.flags) : null;
    if (normalized) {
      writeLocalWebFeatureFlags(normalized);
      return { ok: true, flags: normalized };
    }
  } catch {
    // Network fallback
  }
  return {
    ok: true,
    flags: readLocalWebFeatureFlags() ?? { ...DEFAULT_WEB_FEATURE_FLAGS },
  };
}

export async function updateAdminWebFeatureFlags(values: {
  showHeroicBadges?: boolean;
  themeStyle?: 'v3_broadcast' | 'v2_editorial' | 'classic';
  defaultVisualDensity?: 'editorial' | 'compact';
  defaultSeasonMode?: '2027' | '2026' | '2025' | '2024';
  defaultPlayerMatchWindow?: number;
  minZScore?: number;
  minPctDelta?: number;
  minMinutes?: number;
}): Promise<AdminWebFeatureFlagsResponse> {
  try {
    const res = await fetch('/api/admin/web-feature-flags', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(values),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    const normalized = res.ok ? normalizeWebFeatureFlags(data?.flags) : null;
    if (normalized) {
      writeLocalWebFeatureFlags(normalized);
      seedSwrCache(
        SWR_PUBLIC_KEYS.webFeatureFlags,
        normalized,
        PUBLIC_CONFIG_FRESH_TTL_MS,
        PUBLIC_CONFIG_STALE_TTL_MS
      );
      return { ok: true, flags: normalized };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudo actualizar la configuración web.',
    };
  } catch {
    const prev = readLocalWebFeatureFlags() ?? { ...DEFAULT_WEB_FEATURE_FLAGS };
    const fallbackFlags = normalizeWebFeatureFlags({
      ...prev,
      ...values,
      updatedAt: Date.now(),
    }) ?? { ...DEFAULT_WEB_FEATURE_FLAGS, updatedAt: Date.now() };
    writeLocalWebFeatureFlags(fallbackFlags);
    return { ok: true, flags: fallbackFlags };
  }
}

const INSPECTOR_KPI_DEFAULTS_BACKUP_KEY = 'radarnba_inspector_kpi_defaults_v1';

export const CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG: InspectorDefaultKpisConfig = {
  playerDefaultKpiKeys: [...DEFAULT_PLAYER_NBA_KPI_KEYS],
  teamDefaultKpiKeys: [...DEFAULT_TEAM_NBA_KPI_KEYS],
  updatedAt: 0,
};

function sanitizeClientKpiKeys(raw: unknown, fallback: string[]): string[] {
  if (!Array.isArray(raw)) return [...fallback];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of raw) {
    const k = String(item || '').trim();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    clean.push(k);
    if (clean.length >= 80) break;
  }
  return clean.length > 0 ? clean : [...fallback];
}

function normalizeClientKpiConfig(raw: unknown): InspectorDefaultKpisConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<InspectorDefaultKpisConfig>;
  return {
    playerDefaultKpiKeys: sanitizeClientKpiKeys(
      obj.playerDefaultKpiKeys,
      CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.playerDefaultKpiKeys
    ),
    teamDefaultKpiKeys: sanitizeClientKpiKeys(
      obj.teamDefaultKpiKeys,
      CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.teamDefaultKpiKeys
    ),
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : 0,
  };
}

function readLocalInspectorKpiDefaults(): InspectorDefaultKpisConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(INSPECTOR_KPI_DEFAULTS_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && (Array.isArray(parsed.playerDefaultKpiKeys) || Array.isArray(parsed.teamDefaultKpiKeys))) {
      return normalizeClientKpiConfig(parsed);
    }
  } catch {
    // Ignore storage error
  }
  return null;
}

function writeLocalInspectorKpiDefaults(cfg: InspectorDefaultKpisConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(INSPECTOR_KPI_DEFAULTS_BACKUP_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage error
  }
}

export async function fetchPublicInspectorKpiDefaults(): Promise<InspectorDefaultKpisConfig> {
  try {
    return await swrFetchJson<InspectorDefaultKpisConfig>({
      key: SWR_PUBLIC_KEYS.inspectorKpiDefaults,
      url: '/api/nba/inspector-kpi-defaults',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as { config?: unknown };
        if (!data?.config) throw new Error('Invalid inspector KPI defaults');
        return normalizeClientKpiConfig(data.config);
      },
      onUpdate: (normalized) => {
        writeLocalInspectorKpiDefaults(normalized);
      },
    });
  } catch {
    // Network fallback
  }
  return readLocalInspectorKpiDefaults() ?? {
    playerDefaultKpiKeys: [...CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.playerDefaultKpiKeys],
    teamDefaultKpiKeys: [...CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.teamDefaultKpiKeys],
    updatedAt: 0,
  };
}

export interface AdminInspectorKpiDefaultsResponse {
  ok: boolean;
  unauthorized?: boolean;
  config?: InspectorDefaultKpisConfig;
  defaults?: { playerDefaultKpiKeys: string[]; teamDefaultKpiKeys: string[] };
  error?: string;
}

export async function fetchAdminInspectorKpiDefaults(): Promise<AdminInspectorKpiDefaultsResponse> {
  try {
    const res = await fetch('/api/admin/inspector-kpi-defaults', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeClientKpiConfig(data.config);
      writeLocalInspectorKpiDefaults(normalized);
      return { ok: true, config: normalized, defaults: data.defaults };
    }
  } catch {
    // Network fallback
  }
  return {
    ok: true,
    config: readLocalInspectorKpiDefaults() ?? {
      playerDefaultKpiKeys: [...CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.playerDefaultKpiKeys],
      teamDefaultKpiKeys: [...CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.teamDefaultKpiKeys],
      updatedAt: 0,
    },
    defaults: {
      playerDefaultKpiKeys: [...CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.playerDefaultKpiKeys],
      teamDefaultKpiKeys: [...CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.teamDefaultKpiKeys],
    },
  };
}

export async function updateAdminInspectorKpiDefaults(values: {
  playerDefaultKpiKeys: string[];
  teamDefaultKpiKeys: string[];
}): Promise<AdminInspectorKpiDefaultsResponse> {
  try {
    const res = await fetch('/api/admin/inspector-kpi-defaults', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(values),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeClientKpiConfig(data.config);
      writeLocalInspectorKpiDefaults(normalized);
      seedSwrCache(
        SWR_PUBLIC_KEYS.inspectorKpiDefaults,
        normalized,
        PUBLIC_CONFIG_FRESH_TTL_MS,
        PUBLIC_CONFIG_STALE_TTL_MS
      );
      return { ok: true, config: normalized, defaults: data.defaults };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudieron guardar los KPIs por defecto.',
    };
  } catch {
    const fallbackCfg: InspectorDefaultKpisConfig = {
      playerDefaultKpiKeys: sanitizeClientKpiKeys(
        values.playerDefaultKpiKeys,
        CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.playerDefaultKpiKeys
      ),
      teamDefaultKpiKeys: sanitizeClientKpiKeys(
        values.teamDefaultKpiKeys,
        CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.teamDefaultKpiKeys
      ),
      updatedAt: Date.now(),
    };
    writeLocalInspectorKpiDefaults(fallbackCfg);
    return { ok: true, config: fallbackCfg };
  }
}

export async function resetAdminInspectorKpiDefaults(): Promise<AdminInspectorKpiDefaultsResponse> {
  try {
    const res = await fetch('/api/admin/inspector-kpi-defaults/reset-defaults', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeClientKpiConfig(data.config);
      writeLocalInspectorKpiDefaults(normalized);
      seedSwrCache(
        SWR_PUBLIC_KEYS.inspectorKpiDefaults,
        normalized,
        PUBLIC_CONFIG_FRESH_TTL_MS,
        PUBLIC_CONFIG_STALE_TTL_MS
      );
      return { ok: true, config: normalized, defaults: data.defaults };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudieron restablecer los KPIs por defecto.',
    };
  } catch {
    const fallbackCfg: InspectorDefaultKpisConfig = {
      playerDefaultKpiKeys: [...CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.playerDefaultKpiKeys],
      teamDefaultKpiKeys: [...CLIENT_DEFAULT_INSPECTOR_KPI_CONFIG.teamDefaultKpiKeys],
      updatedAt: Date.now(),
    };
    writeLocalInspectorKpiDefaults(fallbackCfg);
    return { ok: true, config: fallbackCfg };
  }
}

const MILESTONE_NOTIFICATIONS_BACKUP_KEY = 'radarnba_milestone_notifications_cfg_v2';

export const DEFAULT_MILESTONE_NOTIFICATIONS_VALUES: MilestoneNotificationsConfigValues = {
  enabled: true,
  lookbackDays: 1,
  maxNotifications: 50,
  minSeverity: 'all',
  dedupePlayerGame: true,

  scoringMilestoneEnabled: true,
  scoringThreshold: 35,
  seasonHighPtsEnabled: true,
  seasonHighMinPts: 35,
  seasonHighMinGamesPct: 35,
  seasonHighMinReb: 16,
  seasonHighMinAst: 13,
  seasonHighMin3pm: 7,
  seasonHighMinStlBlk: 5,
  careerHighEnabled: true,
  careerHighMinGames: 30,
  careerHighMinPts: 32,
  careerHighMinReb: 15,
  careerHighMinAst: 12,
  careerHighMin3pm: 7,
  careerHighMinStlBlk: 5,
  threePointExplosionEnabled: true,
  threePointThreshold: 7,
  assistExplosionEnabled: true,
  assistExplosionThreshold: 12,
  reboundExplosionEnabled: true,
  reboundExplosionThreshold: 16,
  orebExplosionEnabled: true,
  orebExplosionThreshold: 7,
  tripleDoubleEnabled: true,
  tripleDoubleMinStat: 10,
  twentyTwentyEnabled: true,
  twentyTwentyPtsMin: 20,
  twentyTwentySecMin: 15,
  doubleDoubleEnabled: false,
  doubleDoubleMinPts: 15,
  efficiencySniperEnabled: true,
  efficiencyMinPts: 25,
  efficiencyMinFgPct: 75,
  cleanPlaymakerEnabled: true,
  cleanPlaymakerMinAst: 8,
  cleanPlaymakerMinPts: 15,

  defenseMilestoneEnabled: true,
  defenseMinBlk: 5,
  defenseMinStl: 5,
  defenseComboMinEach: 3,
  gameScoreMilestoneEnabled: true,
  gameScoreThreshold: 32,
  plusMinusMilestoneEnabled: false,
  plusMinusThreshold: 25,
  teamBlowoutEnabled: true,
  teamMarginThreshold: 20,
  teamPointsThreshold: 130,

  heroicBuzzerEnabled: true,
  heroicOtTieEnabled: true,
  heroicGameWinnerEnabled: true,
  heroicGameWinnerMaxSec: 10,
  heroicLongRangeEnabled: true,
  heroicLongRangeMinFt: 38,

  cumPointsEnabled: true,
  seasonPointsStep: 500,
  cum3pmEnabled: true,
  season3pmStep: 100,
  cumRebEnabled: true,
  seasonRebStep: 200,
  cumOrebEnabled: true,
  seasonOrebStep: 75,
  cumAstEnabled: true,
  seasonAstStep: 150,
  cumStlEnabled: true,
  seasonStlStep: 40,
  cumBlkEnabled: true,
  seasonBlkStep: 40,
  teamSeasonWinsMilestoneEnabled: true,
  teamSeasonWinsStep: 15,

  imminentMilestonesEnabled: true,
  imminentOnlyTeamsPlayedThatNight: true,
  imminentPtsWithin: 15,
  imminentOtherWithin: 3,
  streakMilestoneEnabled: true,
  streakBrokenEnabled: true,
  streakMinGames: 8,
  teamWinStreakEnabled: true,
  teamWinStreakMin: 5,
  noGroupTriggerKeys: [
    'heroicBuzzerEnabled',
    'heroicOtTieEnabled',
    'heroicGameWinnerEnabled',
    'heroicLongRangeEnabled',
  ],
  priorityTriggerKeys: [
    'scoringMilestoneEnabled',
    'seasonHighPtsEnabled',
    'careerHighEnabled',
    'threePointExplosionEnabled',
    'assistExplosionEnabled',
    'reboundExplosionEnabled',
    'orebExplosionEnabled',
    'tripleDoubleEnabled',
    'twentyTwentyEnabled',
    'doubleDoubleEnabled',
    'efficiencySniperEnabled',
    'cleanPlaymakerEnabled',
    'defenseMilestoneEnabled',
    'gameScoreMilestoneEnabled',
    'plusMinusMilestoneEnabled',
    'teamBlowoutEnabled',
    'heroicBuzzerEnabled',
    'heroicOtTieEnabled',
    'heroicGameWinnerEnabled',
    'heroicLongRangeEnabled',
  ],
  groupingPriorityOrder: [...DEFAULT_GROUPING_PRIORITY_ORDER],
  nbaAvgAutoEnabled: true,
  nbaAvgMinGamesPct: 60,
  nbaAvgManualOverrideKeys: [],
};

export const MILESTONE_NOTIFICATIONS_BOUNDS = {
  lookbackDays: { min: 1, max: 14, step: 1, unit: 'días' },
  maxNotifications: { min: 5, max: 100, step: 5, unit: 'alertas' },

  scoringThreshold: { min: 20, max: 80, step: 5, unit: 'PTS' },
  seasonHighMinPts: { min: 15, max: 65, step: 1, unit: 'PTS' },
  seasonHighMinGamesPct: { min: 5, max: 90, step: 5, unit: '% PJ' },
  seasonHighMinReb: { min: 8, max: 30, step: 1, unit: 'REB' },
  seasonHighMinAst: { min: 6, max: 25, step: 1, unit: 'AST' },
  seasonHighMin3pm: { min: 4, max: 16, step: 1, unit: '3PM' },
  seasonHighMinStlBlk: { min: 3, max: 10, step: 1, unit: 'R/T' },
  careerHighMinGames: { min: 5, max: 150, step: 5, unit: 'PJ' },
  careerHighMinPts: { min: 15, max: 65, step: 1, unit: 'PTS' },
  careerHighMinReb: { min: 8, max: 30, step: 1, unit: 'REB' },
  careerHighMinAst: { min: 6, max: 25, step: 1, unit: 'AST' },
  careerHighMin3pm: { min: 4, max: 16, step: 1, unit: '3PM' },
  careerHighMinStlBlk: { min: 3, max: 10, step: 1, unit: 'R/T' },
  threePointThreshold: { min: 4, max: 16, step: 1, unit: '3PM' },
  assistExplosionThreshold: { min: 8, max: 25, step: 1, unit: 'AST' },
  reboundExplosionThreshold: { min: 10, max: 30, step: 1, unit: 'REB' },
  orebExplosionThreshold: { min: 4, max: 15, step: 1, unit: 'OREB' },
  tripleDoubleMinStat: { min: 8, max: 15, step: 1, unit: 'mín.' },
  twentyTwentyPtsMin: { min: 15, max: 40, step: 5, unit: 'PTS' },
  twentyTwentySecMin: { min: 10, max: 25, step: 1, unit: 'R/A' },
  doubleDoubleMinPts: { min: 10, max: 35, step: 5, unit: 'PTS' },
  efficiencyMinPts: { min: 15, max: 45, step: 5, unit: 'PTS' },
  efficiencyMinFgPct: { min: 60, max: 95, step: 5, unit: '% TC' },
  cleanPlaymakerMinAst: { min: 5, max: 18, step: 1, unit: 'AST' },
  cleanPlaymakerMinPts: { min: 10, max: 35, step: 5, unit: 'PTS' },

  defenseMinBlk: { min: 3, max: 12, step: 1, unit: 'TAP' },
  defenseMinStl: { min: 3, max: 12, step: 1, unit: 'ROB' },
  defenseComboMinEach: { min: 2, max: 6, step: 1, unit: 'R+T' },
  gameScoreThreshold: { min: 25, max: 60, step: 1, unit: 'GmSc' },
  plusMinusThreshold: { min: 15, max: 45, step: 5, unit: '+/-' },
  teamMarginThreshold: { min: 15, max: 50, step: 5, unit: 'DIF' },
  teamPointsThreshold: { min: 120, max: 165, step: 5, unit: 'PTS' },

  heroicGameWinnerMaxSec: { min: 1, max: 24, step: 1, unit: 'seg.' },
  heroicLongRangeMinFt: { min: 20, max: 75, step: 1, unit: 'ft' },

  seasonPointsStep: { min: 200, max: 1000, step: 50, unit: 'PTS' },
  season3pmStep: { min: 25, max: 200, step: 25, unit: '3PM' },
  seasonRebStep: { min: 100, max: 500, step: 50, unit: 'REB' },
  seasonOrebStep: { min: 25, max: 200, step: 25, unit: 'OREB' },
  seasonAstStep: { min: 100, max: 500, step: 25, unit: 'AST' },
  seasonStlStep: { min: 15, max: 100, step: 5, unit: 'STL' },
  seasonBlkStep: { min: 15, max: 100, step: 5, unit: 'BLK' },
  teamSeasonWinsStep: { min: 5, max: 25, step: 5, unit: 'V' },

  imminentPtsWithin: { min: 5, max: 60, step: 5, unit: 'PTS' },
  imminentOtherWithin: { min: 1, max: 15, step: 1, unit: 'ud.' },
  streakMinGames: { min: 0, max: 25, step: 1, unit: 'PJ' },
  teamWinStreakMin: { min: 0, max: 25, step: 1, unit: 'PJ' },
} as const;

function sanitizeClientMilestoneNotificationsConfig(
  raw: unknown
): MilestoneNotificationsConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<MilestoneNotificationsConfig>;
  const clampInt = (v: unknown, def: number, min: number, max: number) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return def;
    return Math.min(max, Math.max(min, Math.round(n)));
  };
  const b = (v: unknown, def: boolean) => (typeof v === 'boolean' ? v : def);
  const sev = (
    v: unknown,
    def: MilestoneNotificationsConfigValues['minSeverity']
  ): MilestoneNotificationsConfigValues['minSeverity'] =>
    v === 'all' || v === 'high' || v === 'epic' ? v : def;
  const d = DEFAULT_MILESTONE_NOTIFICATIONS_VALUES;
  return {
    enabled: b(obj.enabled, d.enabled),
    lookbackDays: clampInt(obj.lookbackDays, d.lookbackDays, 1, 14),
    maxNotifications: clampInt(obj.maxNotifications, d.maxNotifications, 5, 100),
    minSeverity: sev(obj.minSeverity, d.minSeverity),
    dedupePlayerGame: b(obj.dedupePlayerGame, d.dedupePlayerGame),

    scoringMilestoneEnabled: b(obj.scoringMilestoneEnabled, d.scoringMilestoneEnabled),
    scoringThreshold: clampInt(obj.scoringThreshold, d.scoringThreshold, 20, 80),
    seasonHighPtsEnabled: b(obj.seasonHighPtsEnabled, d.seasonHighPtsEnabled),
    seasonHighMinPts: clampInt(obj.seasonHighMinPts, d.seasonHighMinPts, 15, 65),
    seasonHighMinGamesPct: clampInt(
      obj.seasonHighMinGamesPct ??
        (typeof obj.seasonHighMinGames === 'number'
          ? Math.round(((obj.seasonHighMinGames / 23) * 100) / 5) * 5
          : undefined),
      d.seasonHighMinGamesPct,
      5,
      90
    ),
    seasonHighMinReb: clampInt(obj.seasonHighMinReb, d.seasonHighMinReb, 8, 30),
    seasonHighMinAst: clampInt(obj.seasonHighMinAst, d.seasonHighMinAst, 6, 25),
    seasonHighMin3pm: clampInt(obj.seasonHighMin3pm, d.seasonHighMin3pm, 4, 16),
    seasonHighMinStlBlk: clampInt(obj.seasonHighMinStlBlk, d.seasonHighMinStlBlk, 3, 10),
    careerHighEnabled: b(obj.careerHighEnabled, d.careerHighEnabled),
    careerHighMinGames: clampInt(obj.careerHighMinGames, d.careerHighMinGames, 5, 150),
    careerHighMinPts: clampInt(obj.careerHighMinPts, d.careerHighMinPts, 15, 65),
    careerHighMinReb: clampInt(obj.careerHighMinReb, d.careerHighMinReb, 8, 30),
    careerHighMinAst: clampInt(obj.careerHighMinAst, d.careerHighMinAst, 6, 25),
    careerHighMin3pm: clampInt(obj.careerHighMin3pm, d.careerHighMin3pm, 4, 16),
    careerHighMinStlBlk: clampInt(obj.careerHighMinStlBlk, d.careerHighMinStlBlk, 3, 10),
    threePointExplosionEnabled: b(obj.threePointExplosionEnabled, d.threePointExplosionEnabled),
    threePointThreshold: clampInt(obj.threePointThreshold, d.threePointThreshold, 4, 16),
    assistExplosionEnabled: b(obj.assistExplosionEnabled, d.assistExplosionEnabled),
    assistExplosionThreshold: clampInt(obj.assistExplosionThreshold, d.assistExplosionThreshold, 8, 25),
    reboundExplosionEnabled: b(obj.reboundExplosionEnabled, d.reboundExplosionEnabled),
    reboundExplosionThreshold: clampInt(obj.reboundExplosionThreshold, d.reboundExplosionThreshold, 10, 30),
    orebExplosionEnabled: b(obj.orebExplosionEnabled, d.orebExplosionEnabled),
    orebExplosionThreshold: clampInt(obj.orebExplosionThreshold, d.orebExplosionThreshold, 4, 15),
    tripleDoubleEnabled: b(obj.tripleDoubleEnabled, d.tripleDoubleEnabled),
    tripleDoubleMinStat: clampInt(obj.tripleDoubleMinStat, d.tripleDoubleMinStat, 8, 15),
    twentyTwentyEnabled: b(obj.twentyTwentyEnabled, d.twentyTwentyEnabled),
    twentyTwentyPtsMin: clampInt(obj.twentyTwentyPtsMin, d.twentyTwentyPtsMin, 15, 40),
    twentyTwentySecMin: clampInt(obj.twentyTwentySecMin, d.twentyTwentySecMin, 10, 25),
    doubleDoubleEnabled: b(obj.doubleDoubleEnabled, d.doubleDoubleEnabled),
    doubleDoubleMinPts: clampInt(obj.doubleDoubleMinPts, d.doubleDoubleMinPts, 10, 35),
    efficiencySniperEnabled: b(obj.efficiencySniperEnabled, d.efficiencySniperEnabled),
    efficiencyMinPts: clampInt(obj.efficiencyMinPts, d.efficiencyMinPts, 15, 45),
    efficiencyMinFgPct: clampInt(obj.efficiencyMinFgPct, d.efficiencyMinFgPct, 60, 95),
    cleanPlaymakerEnabled: b(obj.cleanPlaymakerEnabled, d.cleanPlaymakerEnabled),
    cleanPlaymakerMinAst: clampInt(obj.cleanPlaymakerMinAst, d.cleanPlaymakerMinAst, 5, 18),
    cleanPlaymakerMinPts: clampInt(obj.cleanPlaymakerMinPts, d.cleanPlaymakerMinPts, 10, 35),

    defenseMilestoneEnabled: b(obj.defenseMilestoneEnabled, d.defenseMilestoneEnabled),
    defenseMinBlk: clampInt(obj.defenseMinBlk, d.defenseMinBlk, 3, 12),
    defenseMinStl: clampInt(obj.defenseMinStl, d.defenseMinStl, 3, 12),
    defenseComboMinEach: clampInt(obj.defenseComboMinEach, d.defenseComboMinEach, 2, 6),
    gameScoreMilestoneEnabled: b(obj.gameScoreMilestoneEnabled, d.gameScoreMilestoneEnabled),
    gameScoreThreshold: clampInt(obj.gameScoreThreshold, d.gameScoreThreshold, 25, 60),
    plusMinusMilestoneEnabled: b(obj.plusMinusMilestoneEnabled, d.plusMinusMilestoneEnabled),
    plusMinusThreshold: clampInt(obj.plusMinusThreshold, d.plusMinusThreshold, 15, 45),
    teamBlowoutEnabled: b(obj.teamBlowoutEnabled, d.teamBlowoutEnabled),
    teamMarginThreshold: clampInt(obj.teamMarginThreshold, d.teamMarginThreshold, 15, 50),
    teamPointsThreshold: clampInt(obj.teamPointsThreshold, d.teamPointsThreshold, 120, 165),

    heroicBuzzerEnabled: b(obj.heroicBuzzerEnabled, d.heroicBuzzerEnabled),
    heroicOtTieEnabled: b(obj.heroicOtTieEnabled, d.heroicOtTieEnabled),
    heroicGameWinnerEnabled: b(obj.heroicGameWinnerEnabled, d.heroicGameWinnerEnabled),
    heroicGameWinnerMaxSec: clampInt(obj.heroicGameWinnerMaxSec, d.heroicGameWinnerMaxSec, 1, 24),
    heroicLongRangeEnabled: b(obj.heroicLongRangeEnabled, d.heroicLongRangeEnabled),
    heroicLongRangeMinFt: clampInt(obj.heroicLongRangeMinFt, d.heroicLongRangeMinFt, 20, 75),

    cumPointsEnabled: b(obj.cumPointsEnabled, d.cumPointsEnabled),
    seasonPointsStep: clampInt(obj.seasonPointsStep, d.seasonPointsStep, 200, 1000),
    cum3pmEnabled: b(obj.cum3pmEnabled, d.cum3pmEnabled),
    season3pmStep: clampInt(obj.season3pmStep, d.season3pmStep, 25, 200),
    cumRebEnabled: b(obj.cumRebEnabled, d.cumRebEnabled),
    seasonRebStep: clampInt(obj.seasonRebStep, d.seasonRebStep, 100, 500),
    cumOrebEnabled: b(obj.cumOrebEnabled, d.cumOrebEnabled),
    seasonOrebStep: clampInt(obj.seasonOrebStep, d.seasonOrebStep, 25, 200),
    cumAstEnabled: b(obj.cumAstEnabled, d.cumAstEnabled),
    seasonAstStep: clampInt(obj.seasonAstStep, d.seasonAstStep, 100, 500),
    cumStlEnabled: b(obj.cumStlEnabled, d.cumStlEnabled),
    seasonStlStep: clampInt(obj.seasonStlStep, d.seasonStlStep, 15, 100),
    cumBlkEnabled: b(obj.cumBlkEnabled, d.cumBlkEnabled),
    seasonBlkStep: clampInt(obj.seasonBlkStep, d.seasonBlkStep, 15, 100),
    teamSeasonWinsMilestoneEnabled: b(obj.teamSeasonWinsMilestoneEnabled, d.teamSeasonWinsMilestoneEnabled),
    teamSeasonWinsStep: clampInt(obj.teamSeasonWinsStep, d.teamSeasonWinsStep, 5, 25),

    imminentMilestonesEnabled: b(obj.imminentMilestonesEnabled, d.imminentMilestonesEnabled),
    imminentOnlyTeamsPlayedThatNight: b(obj.imminentOnlyTeamsPlayedThatNight, d.imminentOnlyTeamsPlayedThatNight),
    imminentPtsWithin: clampInt(obj.imminentPtsWithin, d.imminentPtsWithin, 5, 60),
    imminentOtherWithin: clampInt(obj.imminentOtherWithin, d.imminentOtherWithin, 1, 15),
    streakMilestoneEnabled: b(obj.streakMilestoneEnabled, d.streakMilestoneEnabled),
    streakBrokenEnabled: b(obj.streakBrokenEnabled, d.streakBrokenEnabled),
    streakMinGames: clampInt(obj.streakMinGames, d.streakMinGames, 0, 25),
    teamWinStreakEnabled: b(obj.teamWinStreakEnabled, d.teamWinStreakEnabled),
    teamWinStreakMin: clampInt(obj.teamWinStreakMin, d.teamWinStreakMin, 0, 25),
    noGroupTriggerKeys: Array.isArray(obj.noGroupTriggerKeys)
      ? Array.from(new Set(obj.noGroupTriggerKeys.map((k) => String(k || '').trim()).filter(Boolean)))
      : [...d.noGroupTriggerKeys],
    priorityTriggerKeys: Array.isArray(obj.priorityTriggerKeys)
      ? Array.from(new Set(obj.priorityTriggerKeys.map((k) => String(k || '').trim()).filter(Boolean)))
      : [...d.priorityTriggerKeys],
    groupingPriorityOrder: sanitizeGroupingPriorityOrder(obj.groupingPriorityOrder),
    nbaAvgAutoEnabled: b(obj.nbaAvgAutoEnabled, d.nbaAvgAutoEnabled),
    nbaAvgMinGamesPct: clampInt(obj.nbaAvgMinGamesPct, d.nbaAvgMinGamesPct, 10, 90),
    nbaAvgManualOverrideKeys: Array.isArray(obj.nbaAvgManualOverrideKeys)
      ? Array.from(new Set(obj.nbaAvgManualOverrideKeys.map((k) => String(k || '').trim()).filter(Boolean)))
      : [...d.nbaAvgManualOverrideKeys],
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : 0,
  };
}

function readLocalMilestoneNotificationsBackup(): MilestoneNotificationsConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(MILESTONE_NOTIFICATIONS_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return sanitizeClientMilestoneNotificationsConfig(parsed);
    }
  } catch {
    // Ignore parse error
  }
  return null;
}

function writeLocalMilestoneNotificationsBackup(cfg: MilestoneNotificationsConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(MILESTONE_NOTIFICATIONS_BACKUP_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage error
  }
}

export async function fetchPublicMilestoneNotifications(
  forceRefresh = false
): Promise<MilestoneNotificationsPayload | null> {
  try {
    const url = forceRefresh ? '/api/nba/notifications?refresh=1' : '/api/nba/notifications';
    return await swrFetchJson<MilestoneNotificationsPayload>({
      key: SWR_PUBLIC_KEYS.milestoneNotifications,
      url,
      freshTtlMs: PUBLIC_ALERTS_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_ALERTS_STALE_TTL_MS,
      forceRefresh,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as Partial<MilestoneNotificationsPayload> | null;
        if (data && typeof data.enabled === 'boolean' && Array.isArray(data.notifications)) {
          return data as MilestoneNotificationsPayload;
        }
        throw new Error('Invalid milestone notifications payload');
      },
    });
  } catch {
    // Non-blocking fallback
  }
  return null;
}

export async function fetchGameDayAlerts(
  date?: string,
  forceRefresh = false
): Promise<GameDayAlertsPayload | null> {
  try {
    const params = new URLSearchParams();
    if (date) params.set('date', date);
    if (forceRefresh) params.set('refresh', '1');
    const qs = params.toString();
    const cacheKey = `${SWR_PUBLIC_KEYS.gamedayAlertsPrefix}${date || 'latest'}`;
    return await swrFetchJson<GameDayAlertsPayload>({
      key: cacheKey,
      url: `/api/nba/gameday/alerts${qs ? `?${qs}` : ''}`,
      freshTtlMs: PUBLIC_ALERTS_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_ALERTS_STALE_TTL_MS,
      forceRefresh,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as Partial<GameDayAlertsPayload> | null;
        if (data && typeof data.enabled === 'boolean' && Array.isArray(data.alerts)) {
          return data as GameDayAlertsPayload;
        }
        throw new Error('Invalid gameday alerts payload');
      },
    });
  } catch {
    // Non-blocking fallback
  }
  return null;
}

export async function fetchGameDayAlertsReadState(): Promise<GameDayAlertsReadStatePayload | null> {
  try {
    const res = await fetch('/api/nba/gameday/alerts-state', {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (data && Array.isArray(data.readIds)) {
      return {
        ok: true,
        readIds: data.readIds.filter((x: unknown): x is string => typeof x === 'string'),
        updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : 0,
      };
    }
  } catch {
    // Non-blocking fallback
  }
  return null;
}

export async function updateGameDayAlertsReadState(
  add?: string[],
  remove?: string[]
): Promise<GameDayAlertsReadStatePayload | null> {
  const cleanAdd = Array.isArray(add) ? add.filter((x) => typeof x === 'string' && x.trim().length > 0).slice(0, 600) : undefined;
  const cleanRemove = Array.isArray(remove) ? remove.filter((x) => typeof x === 'string' && x.trim().length > 0).slice(0, 600) : undefined;
  if ((!cleanAdd || cleanAdd.length === 0) && (!cleanRemove || cleanRemove.length === 0)) {
    return null;
  }
  try {
    const res = await fetch('/api/nba/gameday/alerts-state', {
      method: 'PUT',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(cleanAdd && cleanAdd.length > 0 ? { add: cleanAdd } : {}),
        ...(cleanRemove && cleanRemove.length > 0 ? { remove: cleanRemove } : {}),
      }),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (data && Array.isArray(data.readIds)) {
      return {
        ok: true,
        readIds: data.readIds.filter((x: unknown): x is string => typeof x === 'string'),
        updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : 0,
      };
    }
  } catch {
    // Non-blocking fallback
  }
  return null;
}

export interface AdminMilestoneNotificationsResponse {
  ok: boolean;
  unauthorized?: boolean;
  config?: MilestoneNotificationsConfig;
  nbaAvgMeta?: MilestoneNbaAvgCalibrationMeta;
  defaults?: MilestoneNotificationsConfigValues;
  error?: string;
}

export async function fetchAdminMilestoneNotificationsConfig(): Promise<AdminMilestoneNotificationsResponse> {
  try {
    const res = await fetch('/api/admin/milestone-notifications', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = sanitizeClientMilestoneNotificationsConfig(data.config);
      writeLocalMilestoneNotificationsBackup(normalized);
      return {
        ok: true,
        config: normalized,
        nbaAvgMeta: data.nbaAvgMeta || undefined,
        defaults: data.defaults || DEFAULT_MILESTONE_NOTIFICATIONS_VALUES,
      };
    }
  } catch {
    // Network fallback
  }
  return {
    ok: true,
    config: readLocalMilestoneNotificationsBackup() ?? {
      ...DEFAULT_MILESTONE_NOTIFICATIONS_VALUES,
      updatedAt: 0,
    },
    defaults: DEFAULT_MILESTONE_NOTIFICATIONS_VALUES,
  };
}

export async function updateAdminMilestoneNotificationsConfig(
  values: MilestoneNotificationsConfigValues
): Promise<AdminMilestoneNotificationsResponse> {
  try {
    const res = await fetch('/api/admin/milestone-notifications', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(values),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = sanitizeClientMilestoneNotificationsConfig(data.config);
      writeLocalMilestoneNotificationsBackup(normalized);
      invalidateSwrCache(SWR_PUBLIC_KEYS.milestoneNotifications);
      invalidateSwrCache(SWR_PUBLIC_KEYS.gamedayAlertsPrefix, true);
      return {
        ok: true,
        config: normalized,
        nbaAvgMeta: data.nbaAvgMeta || undefined,
        defaults: data.defaults || DEFAULT_MILESTONE_NOTIFICATIONS_VALUES,
      };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudo guardar la configuración de notificaciones.',
    };
  } catch {
    const fallbackCfg: MilestoneNotificationsConfig = {
      ...sanitizeClientMilestoneNotificationsConfig(values),
      updatedAt: Date.now(),
    };
    writeLocalMilestoneNotificationsBackup(fallbackCfg);
    return {
      ok: true,
      config: fallbackCfg,
      defaults: DEFAULT_MILESTONE_NOTIFICATIONS_VALUES,
    };
  }
}

export async function resetAdminMilestoneNotificationsDefaults(): Promise<AdminMilestoneNotificationsResponse> {
  try {
    const res = await fetch('/api/admin/milestone-notifications/reset-defaults', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = sanitizeClientMilestoneNotificationsConfig(data.config);
      writeLocalMilestoneNotificationsBackup(normalized);
      invalidateSwrCache(SWR_PUBLIC_KEYS.milestoneNotifications);
      invalidateSwrCache(SWR_PUBLIC_KEYS.gamedayAlertsPrefix, true);
      return {
        ok: true,
        config: normalized,
        nbaAvgMeta: data.nbaAvgMeta || undefined,
        defaults: data.defaults || DEFAULT_MILESTONE_NOTIFICATIONS_VALUES,
      };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudieron restablecer las notificaciones por defecto.',
    };
  } catch {
    const fallbackCfg: MilestoneNotificationsConfig = {
      ...DEFAULT_MILESTONE_NOTIFICATIONS_VALUES,
      updatedAt: Date.now(),
    };
    writeLocalMilestoneNotificationsBackup(fallbackCfg);
    return {
      ok: true,
      config: fallbackCfg,
      defaults: DEFAULT_MILESTONE_NOTIFICATIONS_VALUES,
    };
  }
}

export interface AdminMilestoneNotificationsPreviewResponse {
  ok: boolean;
  unauthorized?: boolean;
  preview?: MilestoneNotificationCountsPreview;
  error?: string;
}

export async function previewAdminMilestoneNotificationsCounts(
  values: MilestoneNotificationsConfigValues,
  signal?: AbortSignal
): Promise<AdminMilestoneNotificationsPreviewResponse> {
  try {
    const res = await fetch('/api/admin/milestone-notifications/preview-counts', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(values),
      signal,
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.seasonCounts && data?.recentCounts) {
      return {
        ok: true,
        preview: {
          seasonCounts: data.seasonCounts,
          recentCounts: data.recentCounts,
          seasonRawCounts: data.seasonRawCounts || undefined,
          recentRawCounts: data.recentRawCounts || undefined,
          bellCounts: data.bellCounts || undefined,
          absorbedCounts: data.absorbedCounts || undefined,
          totalDates: Number(data.totalDates || 0),
          totalEnabledRecentAlerts: Number(data.totalEnabledRecentAlerts || 0),
          estimatedFinalAlerts:
            typeof data.estimatedFinalAlerts === 'number'
              ? data.estimatedFinalAlerts
              : undefined,
          cappedBellTotal:
            typeof data.cappedBellTotal === 'number'
              ? data.cappedBellTotal
              : undefined,
          nbaBenchmarks: data.nbaBenchmarks || undefined,
          nbaAvgMeta: data.nbaAvgMeta || undefined,
        },
      };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudo calcular la simulación de conteos.',
    };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false };
    }
    return { ok: false, error: 'Error al consultar la simulación.' };
  }
}

export interface AdminMilestoneNbaAvgCalibrationResponse {
  ok: boolean;
  unauthorized?: boolean;
  calibration?: MilestoneNbaAvgCalibrationPayload;
  error?: string;
}

export async function calibrateAdminMilestoneThresholdsNbaAvg(
  minGamesPct: number,
  signal?: AbortSignal
): Promise<AdminMilestoneNbaAvgCalibrationResponse> {
  try {
    const res = await fetch('/api/admin/milestone-notifications/calibrate-nba-avg', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ minGamesPct }),
      signal,
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.thresholds && data?.meta) {
      return {
        ok: true,
        calibration: {
          thresholds: data.thresholds,
          meta: data.meta,
        },
      };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudieron calibrar las horquillas con la media NBA.',
    };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false };
    }
    return { ok: false, error: 'Error al calibrar las horquillas con la media NBA.' };
  }
}

export type GameChronicleVersion = 'v1_classic' | 'v2_tactical';
export type DailyChronicleVersion = 'v1_classic' | 'v2_tactical';
export type EditorialLengthProfile = 'concise' | 'standard' | 'deep';
export type EditorialTacticalFocus =
  | 'balanced'
  | 'tactical_chalkboard'
  | 'narrative_storytelling'
  | 'advanced_metrics';

export interface EditorialConfigValues {
  gameChronicleVersion: GameChronicleVersion;
  dailyChronicleVersion: DailyChronicleVersion;
  lengthProfile: EditorialLengthProfile;
  tacticalFocus: EditorialTacticalFocus;
  customStyleDirectives: string;
  extraForbiddenCliches: string[];
  applyToGameChronicles: boolean;
  applyToDailyChronicles: boolean;
}

export interface EditorialConfigStored extends EditorialConfigValues {
  cacheEpoch: number;
  updatedAt: number;
}

export interface EditorialStorageInfo {
  storageMode: 'upstash-redis' | 'local-disk';
  cloudConfigured: boolean;
}

export interface AdminEditorialConfigResponse {
  ok: boolean;
  unauthorized?: boolean;
  config?: EditorialConfigStored;
  defaults?: EditorialConfigValues;
  storage?: EditorialStorageInfo;
  previewBlock?: {
    game: string;
    daily: string;
  };
  cachePurgeResult?: {
    clearedScope: 'all' | 'date' | 'game';
    cacheEpoch: number;
    clearedLocalKeys: number;
    clearedAt: number;
  } | null;
  error?: string;
}

export interface AdminPurgeChronicleCacheResponse {
  ok: boolean;
  unauthorized?: boolean;
  clearedScope?: 'all' | 'date' | 'game';
  target?: string | null;
  cacheEpoch?: number;
  clearedLocalKeys?: number;
  clearedAt?: number;
  error?: string;
}

export const DEFAULT_EDITORIAL_CONFIG_VALUES: EditorialConfigValues = {
  gameChronicleVersion: 'v2_tactical',
  dailyChronicleVersion: 'v2_tactical',
  lengthProfile: 'standard',
  tacticalFocus: 'balanced',
  customStyleDirectives: '',
  extraForbiddenCliches: [],
  applyToGameChronicles: true,
  applyToDailyChronicles: true,
};

export async function fetchAdminEditorialConfig(): Promise<AdminEditorialConfigResponse> {
  try {
    const res = await fetch('/api/admin/editorial-config', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      return {
        ok: true,
        config: data.config as EditorialConfigStored,
        defaults: (data.defaults as EditorialConfigValues) || DEFAULT_EDITORIAL_CONFIG_VALUES,
        storage: data.storage as EditorialStorageInfo | undefined,
        previewBlock: data.previewBlock as { game: string; daily: string } | undefined,
      };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudo cargar la configuración editorial.',
    };
  } catch {
    return {
      ok: false,
      error: 'Error de red al cargar la configuración editorial.',
    };
  }
}

export async function updateAdminEditorialConfig(
  values: EditorialConfigValues & { invalidateCacheOnSave?: boolean }
): Promise<AdminEditorialConfigResponse> {
  try {
    const res = await fetch('/api/admin/editorial-config', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(values),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      return {
        ok: true,
        config: data.config as EditorialConfigStored,
        defaults: (data.defaults as EditorialConfigValues) || DEFAULT_EDITORIAL_CONFIG_VALUES,
        storage: data.storage as EditorialStorageInfo | undefined,
        cachePurgeResult: data.cachePurgeResult ?? null,
        previewBlock: data.previewBlock as { game: string; daily: string } | undefined,
      };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudo guardar la configuración editorial.',
    };
  } catch {
    return {
      ok: false,
      error: 'Error de red al guardar la configuración editorial.',
    };
  }
}

export async function resetAdminEditorialConfigDefaults(): Promise<AdminEditorialConfigResponse> {
  try {
    const res = await fetch('/api/admin/editorial-config/reset-defaults', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      return {
        ok: true,
        config: data.config as EditorialConfigStored,
        defaults: (data.defaults as EditorialConfigValues) || DEFAULT_EDITORIAL_CONFIG_VALUES,
        storage: data.storage as EditorialStorageInfo | undefined,
        previewBlock: data.previewBlock as { game: string; daily: string } | undefined,
      };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudo restablecer la configuración editorial.',
    };
  } catch {
    return {
      ok: false,
      error: 'Error de red al restablecer la configuración editorial.',
    };
  }
}

export async function purgeAdminChronicleCache(payload: {
  scope: 'all' | 'date' | 'game';
  date?: string;
  eventId?: string;
}): Promise<AdminPurgeChronicleCacheResponse> {
  try {
    const res = await fetch('/api/admin/chronicles/purge-cache', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      return {
        ok: true,
        clearedScope: data.clearedScope,
        target: data.target ?? null,
        cacheEpoch: typeof data.cacheEpoch === 'number' ? data.cacheEpoch : undefined,
        clearedLocalKeys: typeof data.clearedLocalKeys === 'number' ? data.clearedLocalKeys : 0,
        clearedAt: typeof data.clearedAt === 'number' ? data.clearedAt : Date.now(),
      };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudo purgar la caché de crónicas.',
    };
  } catch {
    return {
      ok: false,
      error: 'Error de red al purgar la caché de crónicas.',
    };
  }
}

const AUTO_STREAKS_CONFIG_BACKUP_KEY = 'radarnba_auto_streaks_config_v2';

export function readLocalAutoStreaksConfig(): AutoStreaksConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(AUTO_STREAKS_CONFIG_BACKUP_KEY);
    if (!raw) return null;
    return normalizeAutoStreaksConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeLocalAutoStreaksConfig(cfg: AutoStreaksConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(AUTO_STREAKS_CONFIG_BACKUP_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

export interface AdminAutoStreaksConfigResponse {
  ok: boolean;
  unauthorized?: boolean;
  config?: AutoStreaksConfig;
  defaults?: AutoStreaksConfigValues;
  error?: string;
}

export async function fetchPublicAutoStreaksConfig(): Promise<AutoStreaksConfig> {
  try {
    return await swrFetchJson<AutoStreaksConfig>({
      key: SWR_PUBLIC_KEYS.autoStreaksConfig,
      url: '/api/nba/streaks-config',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as { config?: unknown };
        if (!data?.config) throw new Error('Invalid auto streaks config');
        return normalizeAutoStreaksConfig(data.config);
      },
      onUpdate: (normalized) => {
        writeLocalAutoStreaksConfig(normalized);
      },
    });
  } catch {
    // Network fallback
  }
  return readLocalAutoStreaksConfig() ?? normalizeAutoStreaksConfig(DEFAULT_AUTO_STREAKS_CONFIG);
}

export async function fetchAdminAutoStreaksConfig(): Promise<AdminAutoStreaksConfigResponse> {
  try {
    const res = await fetch('/api/admin/streaks-config', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeAutoStreaksConfig(data.config);
      writeLocalAutoStreaksConfig(normalized);
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_AUTO_STREAKS_CONFIG_VALUES,
      };
    }
  } catch {
    // Network fallback
  }
  return {
    ok: true,
    config: readLocalAutoStreaksConfig() ?? normalizeAutoStreaksConfig(DEFAULT_AUTO_STREAKS_CONFIG),
    defaults: DEFAULT_AUTO_STREAKS_CONFIG_VALUES,
  };
}

export async function updateAdminAutoStreaksConfig(
  values: AutoStreaksConfigValues
): Promise<AdminAutoStreaksConfigResponse> {
  try {
    const res = await fetch('/api/admin/streaks-config', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(values),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeAutoStreaksConfig(data.config);
      writeLocalAutoStreaksConfig(normalized);
      seedSwrCache(
        SWR_PUBLIC_KEYS.autoStreaksConfig,
        normalized,
        PUBLIC_CONFIG_FRESH_TTL_MS,
        PUBLIC_CONFIG_STALE_TTL_MS
      );
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_AUTO_STREAKS_CONFIG_VALUES,
      };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudo guardar la configuración de rachas automáticas.',
    };
  } catch {
    const fallback = normalizeAutoStreaksConfig({
      ...values,
      updatedAt: Date.now(),
    });
    writeLocalAutoStreaksConfig(fallback);
    return {
      ok: true,
      config: fallback,
      defaults: DEFAULT_AUTO_STREAKS_CONFIG_VALUES,
    };
  }
}

export async function resetAdminAutoStreaksConfigDefaults(): Promise<AdminAutoStreaksConfigResponse> {
  try {
    const res = await fetch('/api/admin/streaks-config/reset-defaults', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeAutoStreaksConfig(data.config);
      writeLocalAutoStreaksConfig(normalized);
      seedSwrCache(
        SWR_PUBLIC_KEYS.autoStreaksConfig,
        normalized,
        PUBLIC_CONFIG_FRESH_TTL_MS,
        PUBLIC_CONFIG_STALE_TTL_MS
      );
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_AUTO_STREAKS_CONFIG_VALUES,
      };
    }
  } catch {
    // Network fallback
  }
  const reset = normalizeAutoStreaksConfig({
    ...DEFAULT_AUTO_STREAKS_CONFIG_VALUES,
    updatedAt: Date.now(),
  });
  writeLocalAutoStreaksConfig(reset);
  return {
    ok: true,
    config: reset,
    defaults: DEFAULT_AUTO_STREAKS_CONFIG_VALUES,
  };
}

// ── Experience Metrics Config (Modo Sencillo vs Modo Avanzado) ──

const EXPERIENCE_METRICS_BACKUP_KEY = 'radarnba_experience_metrics_config_v1';

function readLocalExperienceMetricsConfig(): ExperienceMetricsConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(EXPERIENCE_METRICS_BACKUP_KEY);
    if (!raw) return null;
    return normalizeExperienceMetricsConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeLocalExperienceMetricsConfig(cfg: ExperienceMetricsConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(EXPERIENCE_METRICS_BACKUP_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage error
  }
}

export interface AdminExperienceMetricsConfigResponse {
  ok: boolean;
  unauthorized?: boolean;
  config?: ExperienceMetricsConfig;
  defaults?: ExperienceMetricsConfigValues;
  error?: string;
}

export async function fetchPublicExperienceMetricsConfig(): Promise<ExperienceMetricsConfig> {
  try {
    return await swrFetchJson<ExperienceMetricsConfig>({
      key: SWR_PUBLIC_KEYS.experienceMetricsConfig,
      url: '/api/nba/experience-metrics-config',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as { config?: unknown };
        if (!data?.config) throw new Error('Invalid experience metrics config');
        return normalizeExperienceMetricsConfig(data.config);
      },
      onUpdate: (normalized) => {
        writeLocalExperienceMetricsConfig(normalized);
      },
    });
  } catch {
    // Network fallback
  }
  return (
    readLocalExperienceMetricsConfig() ??
    normalizeExperienceMetricsConfig(DEFAULT_EXPERIENCE_METRICS_CONFIG)
  );
}

export async function fetchAdminExperienceMetricsConfig(): Promise<AdminExperienceMetricsConfigResponse> {
  try {
    const res = await fetch('/api/admin/experience-metrics-config', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeExperienceMetricsConfig(data.config);
      writeLocalExperienceMetricsConfig(normalized);
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || { simpleMetricIds: [...DEFAULT_SIMPLE_METRIC_IDS] },
      };
    }
  } catch {
    // Network fallback
  }
  return {
    ok: true,
    config:
      readLocalExperienceMetricsConfig() ??
      normalizeExperienceMetricsConfig(DEFAULT_EXPERIENCE_METRICS_CONFIG),
    defaults: { simpleMetricIds: [...DEFAULT_SIMPLE_METRIC_IDS] },
  };
}

export async function updateAdminExperienceMetricsConfig(
  values: ExperienceMetricsConfigValues
): Promise<AdminExperienceMetricsConfigResponse> {
  try {
    const res = await fetch('/api/admin/experience-metrics-config', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(values),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeExperienceMetricsConfig(data.config);
      writeLocalExperienceMetricsConfig(normalized);
      seedSwrCache(
        SWR_PUBLIC_KEYS.experienceMetricsConfig,
        normalized,
        PUBLIC_CONFIG_FRESH_TTL_MS,
        PUBLIC_CONFIG_STALE_TTL_MS
      );
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || { simpleMetricIds: [...DEFAULT_SIMPLE_METRIC_IDS] },
      };
    }
    return {
      ok: false,
      error:
        data?.error ||
        'No se pudo guardar la configuración de estadísticas Sencillo/Avanzado.',
    };
  } catch {
    const fallback = normalizeExperienceMetricsConfig({
      ...values,
      updatedAt: Date.now(),
    });
    writeLocalExperienceMetricsConfig(fallback);
    return {
      ok: true,
      config: fallback,
      defaults: { simpleMetricIds: [...DEFAULT_SIMPLE_METRIC_IDS] },
    };
  }
}

export async function resetAdminExperienceMetricsConfigDefaults(): Promise<AdminExperienceMetricsConfigResponse> {
  try {
    const res = await fetch('/api/admin/experience-metrics-config/reset-defaults', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeExperienceMetricsConfig(data.config);
      writeLocalExperienceMetricsConfig(normalized);
      seedSwrCache(
        SWR_PUBLIC_KEYS.experienceMetricsConfig,
        normalized,
        PUBLIC_CONFIG_FRESH_TTL_MS,
        PUBLIC_CONFIG_STALE_TTL_MS
      );
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || { simpleMetricIds: [...DEFAULT_SIMPLE_METRIC_IDS] },
      };
    }
  } catch {
    // Network fallback
  }
  const reset = normalizeExperienceMetricsConfig({
    simpleMetricIds: [...DEFAULT_SIMPLE_METRIC_IDS],
    updatedAt: Date.now(),
  });
  writeLocalExperienceMetricsConfig(reset);
  return {
    ok: true,
    config: reset,
    defaults: { simpleMetricIds: [...DEFAULT_SIMPLE_METRIC_IDS] },
  };
}

export interface AdminSidebarMenuConfigResponse {
  ok: boolean;
  unauthorized?: boolean;
  config?: SidebarMenuConfig;
  defaults?: SidebarMenuConfigValues;
  error?: string;
}

export async function fetchPublicSidebarMenuConfig(): Promise<SidebarMenuConfig> {
  try {
    return await swrFetchJson<SidebarMenuConfig>({
      key: SWR_PUBLIC_KEYS.sidebarMenuConfig,
      url: '/api/nba/sidebar-menu-config',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as { config?: unknown };
        if (!data?.config) throw new Error('Invalid sidebar menu config');
        return normalizeSidebarMenuConfig(data.config);
      },
      onUpdate: (normalized) => {
        writeLocalSidebarMenuConfig(normalized);
      },
    });
  } catch {
    // Network fallback
  }
  return (
    readLocalSidebarMenuConfig() ??
    normalizeSidebarMenuConfig(DEFAULT_SIDEBAR_MENU_CONFIG)
  );
}

export async function fetchAdminSidebarMenuConfig(): Promise<AdminSidebarMenuConfigResponse> {
  try {
    const res = await fetch('/api/admin/sidebar-menu-config', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeSidebarMenuConfig(data.config);
      writeLocalSidebarMenuConfig(normalized);
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_SIDEBAR_MENU_CONFIG_VALUES,
      };
    }
  } catch {
    // Network fallback
  }
  return {
    ok: true,
    config:
      readLocalSidebarMenuConfig() ??
      normalizeSidebarMenuConfig(DEFAULT_SIDEBAR_MENU_CONFIG),
    defaults: DEFAULT_SIDEBAR_MENU_CONFIG_VALUES,
  };
}

export async function updateAdminSidebarMenuConfig(
  values: SidebarMenuConfigValues
): Promise<AdminSidebarMenuConfigResponse> {
  try {
    const res = await fetch('/api/admin/sidebar-menu-config', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(values),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeSidebarMenuConfig(data.config);
      writeLocalSidebarMenuConfig(normalized);
      seedSwrCache(
        SWR_PUBLIC_KEYS.sidebarMenuConfig,
        normalized,
        PUBLIC_CONFIG_FRESH_TTL_MS,
        PUBLIC_CONFIG_STALE_TTL_MS
      );
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_SIDEBAR_MENU_CONFIG_VALUES,
      };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudo guardar la organización del menú lateral.',
    };
  } catch {
    const fallback = normalizeSidebarMenuConfig({
      ...values,
      updatedAt: Date.now(),
    });
    writeLocalSidebarMenuConfig(fallback);
    return {
      ok: true,
      config: fallback,
      defaults: DEFAULT_SIDEBAR_MENU_CONFIG_VALUES,
    };
  }
}

export async function resetAdminSidebarMenuConfigDefaults(): Promise<AdminSidebarMenuConfigResponse> {
  try {
    const res = await fetch('/api/admin/sidebar-menu-config/reset-defaults', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeSidebarMenuConfig(data.config);
      writeLocalSidebarMenuConfig(normalized);
      seedSwrCache(
        SWR_PUBLIC_KEYS.sidebarMenuConfig,
        normalized,
        PUBLIC_CONFIG_FRESH_TTL_MS,
        PUBLIC_CONFIG_STALE_TTL_MS
      );
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_SIDEBAR_MENU_CONFIG_VALUES,
      };
    }
  } catch {
    // Network fallback
  }
  const reset = normalizeSidebarMenuConfig({
    ...DEFAULT_SIDEBAR_MENU_CONFIG_VALUES,
    updatedAt: Date.now(),
  });
  writeLocalSidebarMenuConfig(reset);
  return {
    ok: true,
    config: reset,
    defaults: DEFAULT_SIDEBAR_MENU_CONFIG_VALUES,
  };
}

// ── Daily Summary Config (Resumen del Día) ──

export interface AdminDailySummaryConfigResponse {
  ok: boolean;
  unauthorized?: boolean;
  config?: DailySummaryConfig;
  defaults?: DailySummaryConfigValues;
  error?: string;
}

export async function fetchPublicDailySummaryConfig(): Promise<DailySummaryConfig> {
  try {
    return await swrFetchJson<DailySummaryConfig>({
      key: SWR_PUBLIC_KEYS.dailySummaryConfig,
      url: '/api/nba/daily-summary-config',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as { config?: unknown };
        if (!data?.config) throw new Error('Invalid daily summary config');
        return normalizeDailySummaryConfig(data.config);
      },
      onUpdate: (normalized) => {
        writeLocalDailySummaryConfig(normalized);
      },
    });
  } catch {
    // Network fallback
  }
  return (
    readLocalDailySummaryConfig() ??
    normalizeDailySummaryConfig(DEFAULT_DAILY_SUMMARY_CONFIG)
  );
}

export async function fetchAdminDailySummaryConfig(): Promise<AdminDailySummaryConfigResponse> {
  try {
    const res = await fetch('/api/admin/daily-summary-config', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeDailySummaryConfig(data.config);
      writeLocalDailySummaryConfig(normalized);
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_DAILY_SUMMARY_CONFIG_VALUES,
      };
    }
  } catch {
    // Network fallback
  }
  return {
    ok: true,
    config:
      readLocalDailySummaryConfig() ??
      normalizeDailySummaryConfig(DEFAULT_DAILY_SUMMARY_CONFIG),
    defaults: DEFAULT_DAILY_SUMMARY_CONFIG_VALUES,
  };
}

export async function updateAdminDailySummaryConfig(
  values: DailySummaryConfigValues
): Promise<AdminDailySummaryConfigResponse> {
  try {
    const res = await fetch('/api/admin/daily-summary-config', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(values),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeDailySummaryConfig(data.config);
      writeLocalDailySummaryConfig(normalized);
      seedSwrCache(
        SWR_PUBLIC_KEYS.dailySummaryConfig,
        normalized,
        PUBLIC_CONFIG_FRESH_TTL_MS,
        PUBLIC_CONFIG_STALE_TTL_MS
      );
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_DAILY_SUMMARY_CONFIG_VALUES,
      };
    }
    return {
      ok: false,
      error:
        data?.error || 'No se pudo guardar la configuración de Resumen del Día.',
    };
  } catch {
    const fallback = normalizeDailySummaryConfig({
      ...values,
      updatedAt: Date.now(),
    });
    writeLocalDailySummaryConfig(fallback);
    return {
      ok: true,
      config: fallback,
      defaults: DEFAULT_DAILY_SUMMARY_CONFIG_VALUES,
    };
  }
}

export async function resetAdminDailySummaryConfigDefaults(): Promise<AdminDailySummaryConfigResponse> {
  try {
    const res = await fetch('/api/admin/daily-summary-config/reset-defaults', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeDailySummaryConfig(data.config);
      writeLocalDailySummaryConfig(normalized);
      seedSwrCache(
        SWR_PUBLIC_KEYS.dailySummaryConfig,
        normalized,
        PUBLIC_CONFIG_FRESH_TTL_MS,
        PUBLIC_CONFIG_STALE_TTL_MS
      );
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_DAILY_SUMMARY_CONFIG_VALUES,
      };
    }
  } catch {
    // Network fallback
  }
  const reset = normalizeDailySummaryConfig({
    ...DEFAULT_DAILY_SUMMARY_CONFIG_VALUES,
    updatedAt: Date.now(),
  });
  writeLocalDailySummaryConfig(reset);
  return {
    ok: true,
    config: reset,
    defaults: DEFAULT_DAILY_SUMMARY_CONFIG_VALUES,
  };
}

// ── Form Index Config (Estados de Forma: Baremos, Pesos y Etiquetas) ──

export interface AdminFormIndexConfigResponse {
  ok: boolean;
  unauthorized?: boolean;
  config?: FormIndexConfig;
  defaults?: FormIndexConfigValues;
  error?: string;
}

export async function fetchPublicFormIndexConfig(): Promise<FormIndexConfig> {
  try {
    return await swrFetchJson<FormIndexConfig>({
      key: SWR_PUBLIC_KEYS.formIndexConfig,
      url: '/api/nba/form-index-config',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as { config?: unknown };
        if (!data?.config) throw new Error('Invalid form index config');
        return normalizeFormIndexConfig(data.config);
      },
      onUpdate: (normalized) => {
        writeLocalFormIndexConfig(normalized);
      },
    });
  } catch {
    // Network fallback
  }
  return (
    readLocalFormIndexConfig() ??
    normalizeFormIndexConfig(DEFAULT_FORM_INDEX_CONFIG)
  );
}

export async function fetchAdminFormIndexConfig(): Promise<AdminFormIndexConfigResponse> {
  try {
    const res = await fetch('/api/admin/form-index-config', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeFormIndexConfig(data.config);
      writeLocalFormIndexConfig(normalized);
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_FORM_INDEX_CONFIG_VALUES,
      };
    }
  } catch {
    // Network fallback
  }
  return {
    ok: true,
    config:
      readLocalFormIndexConfig() ??
      normalizeFormIndexConfig(DEFAULT_FORM_INDEX_CONFIG),
    defaults: DEFAULT_FORM_INDEX_CONFIG_VALUES,
  };
}

export async function updateAdminFormIndexConfig(
  values: FormIndexConfigValues
): Promise<AdminFormIndexConfigResponse> {
  try {
    const res = await fetch('/api/admin/form-index-config', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(values),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeFormIndexConfig(data.config);
      writeLocalFormIndexConfig(normalized);
      seedSwrCache(
        SWR_PUBLIC_KEYS.formIndexConfig,
        normalized,
        PUBLIC_CONFIG_FRESH_TTL_MS,
        PUBLIC_CONFIG_STALE_TTL_MS
      );
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_FORM_INDEX_CONFIG_VALUES,
      };
    }
    return {
      ok: false,
      error:
        data?.error || 'No se pudo guardar la configuración de Estados de Forma.',
    };
  } catch {
    const fallback = normalizeFormIndexConfig({
      ...values,
      updatedAt: Date.now(),
    });
    writeLocalFormIndexConfig(fallback);
    return {
      ok: true,
      config: fallback,
      defaults: DEFAULT_FORM_INDEX_CONFIG_VALUES,
    };
  }
}

export async function resetAdminFormIndexConfigDefaults(): Promise<AdminFormIndexConfigResponse> {
  try {
    const res = await fetch('/api/admin/form-index-config/reset-defaults', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeFormIndexConfig(data.config);
      writeLocalFormIndexConfig(normalized);
      seedSwrCache(
        SWR_PUBLIC_KEYS.formIndexConfig,
        normalized,
        PUBLIC_CONFIG_FRESH_TTL_MS,
        PUBLIC_CONFIG_STALE_TTL_MS
      );
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_FORM_INDEX_CONFIG_VALUES,
      };
    }
  } catch {
    // Network fallback
  }
  const reset = normalizeFormIndexConfig({
    ...DEFAULT_FORM_INDEX_CONFIG_VALUES,
    updatedAt: Date.now(),
  });
  writeLocalFormIndexConfig(reset);
  return {
    ok: true,
    config: reset,
    defaults: DEFAULT_FORM_INDEX_CONFIG_VALUES,
  };
}

// ── Gameday Layout Config (Orden y Visibilidad de Bloques en Analizador de Jornada) ──

export interface AdminGamedayLayoutConfigResponse {
  ok: boolean;
  unauthorized?: boolean;
  config?: GamedayLayoutConfig;
  defaults?: GamedayLayoutConfigValues;
  error?: string;
}

export async function fetchPublicGamedayLayoutConfig(): Promise<GamedayLayoutConfig> {
  try {
    return await swrFetchJson<GamedayLayoutConfig>({
      key: SWR_PUBLIC_KEYS.gamedayLayoutConfig,
      url: '/api/nba/gameday/layout',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as { config?: unknown };
        if (!data?.config) throw new Error('Invalid gameday layout config');
        return normalizeGamedayLayoutConfig(data.config);
      },
      onUpdate: (normalized) => {
        writeLocalGamedayLayoutConfig(normalized);
      },
    });
  } catch {
    // Network fallback
  }
  return (
    readLocalGamedayLayoutConfig() ??
    normalizeGamedayLayoutConfig(DEFAULT_GAMEDAY_LAYOUT_CONFIG)
  );
}

export async function fetchAdminGamedayLayoutConfig(): Promise<AdminGamedayLayoutConfigResponse> {
  try {
    const res = await fetch('/api/admin/gameday-layout', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeGamedayLayoutConfig(data.config);
      writeLocalGamedayLayoutConfig(normalized);
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_GAMEDAY_LAYOUT_CONFIG_VALUES,
      };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudo cargar la disposición del Analizador de Jornada.',
    };
  } catch {
    return {
      ok: true,
      config:
        readLocalGamedayLayoutConfig() ??
        normalizeGamedayLayoutConfig(DEFAULT_GAMEDAY_LAYOUT_CONFIG),
      defaults: DEFAULT_GAMEDAY_LAYOUT_CONFIG_VALUES,
    };
  }
}

export async function updateAdminGamedayLayoutConfig(
  values: GamedayLayoutConfigValues
): Promise<AdminGamedayLayoutConfigResponse> {
  try {
    const res = await fetch('/api/admin/gameday-layout', {
      method: 'PUT',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(values),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeGamedayLayoutConfig(data.config);
      writeLocalGamedayLayoutConfig(normalized);
      seedSwrCache(
        SWR_PUBLIC_KEYS.gamedayLayoutConfig,
        normalized,
        PUBLIC_CONFIG_FRESH_TTL_MS,
        PUBLIC_CONFIG_STALE_TTL_MS
      );
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_GAMEDAY_LAYOUT_CONFIG_VALUES,
      };
    }
    return {
      ok: false,
      error:
        data?.error ||
        'No se pudo guardar el orden de bloques del Analizador de Jornada.',
    };
  } catch {
    return {
      ok: false,
      error: 'Error de conexión al guardar la disposición en el servidor.',
    };
  }
}

export async function resetAdminGamedayLayoutConfigDefaults(): Promise<AdminGamedayLayoutConfigResponse> {
  try {
    const res = await fetch('/api/admin/gameday-layout/reset-defaults', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeGamedayLayoutConfig(data.config);
      writeLocalGamedayLayoutConfig(normalized);
      seedSwrCache(
        SWR_PUBLIC_KEYS.gamedayLayoutConfig,
        normalized,
        PUBLIC_CONFIG_FRESH_TTL_MS,
        PUBLIC_CONFIG_STALE_TTL_MS
      );
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_GAMEDAY_LAYOUT_CONFIG_VALUES,
      };
    }
    return {
      ok: false,
      error:
        data?.error ||
        'No se pudo restablecer la disposición por defecto del Analizador.',
    };
  } catch {
    return {
      ok: false,
      error: 'Error de conexión al restablecer la disposición en el servidor.',
    };
  }
}

// ── Career High Pace Config (Fase 28: Radar "En Ritmo de Récord Personal") ──

export interface AdminCareerHighPaceConfigResponse {
  ok: boolean;
  unauthorized?: boolean;
  config?: CareerHighPaceConfig;
  defaults?: CareerHighPaceConfigValues;
  error?: string;
}

export interface AdminCareerHighPacePreviewResponse {
  ok: boolean;
  unauthorized?: boolean;
  summary?: CareerHighPaceResponse['summary'];
  totalEvaluatedPlayers?: number;
  veteranEvaluatedPlayers?: number;
  rookieEvaluatedPlayers?: number;
  error?: string;
}

export async function fetchPublicCareerHighPaceConfig(): Promise<CareerHighPaceConfig> {
  try {
    return await swrFetchJson<CareerHighPaceConfig>({
      key: SWR_PUBLIC_KEYS.careerHighPaceConfig,
      url: '/api/nba/career-pace-config',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as { config?: unknown };
        if (!data?.config) throw new Error('Invalid career pace config');
        return normalizeCareerHighPaceConfig(data.config);
      },
      onUpdate: (normalized) => {
        writeLocalCareerHighPaceConfig(normalized);
      },
    });
  } catch {
    // Network fallback
  }
  return (
    readLocalCareerHighPaceConfig() ??
    normalizeCareerHighPaceConfig(DEFAULT_CAREER_HIGH_PACE_CONFIG)
  );
}

export async function fetchAdminCareerHighPaceConfig(): Promise<AdminCareerHighPaceConfigResponse> {
  try {
    const res = await fetch('/api/admin/career-pace-config', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeCareerHighPaceConfig(data.config);
      writeLocalCareerHighPaceConfig(normalized);
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES,
      };
    }
  } catch {
    // Network fallback
  }
  return {
    ok: true,
    config:
      readLocalCareerHighPaceConfig() ??
      normalizeCareerHighPaceConfig(DEFAULT_CAREER_HIGH_PACE_CONFIG),
    defaults: DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES,
  };
}

export async function updateAdminCareerHighPaceConfig(
  values: CareerHighPaceConfigValues
): Promise<AdminCareerHighPaceConfigResponse> {
  try {
    const res = await fetch('/api/admin/career-pace-config', {
      method: 'PUT',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(values),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeCareerHighPaceConfig(data.config);
      writeLocalCareerHighPaceConfig(normalized);
      seedSwrCache(
        SWR_PUBLIC_KEYS.careerHighPaceConfig,
        normalized,
        PUBLIC_CONFIG_FRESH_TTL_MS,
        PUBLIC_CONFIG_STALE_TTL_MS
      );
      invalidateCareerHighPaceClientCache();
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES,
      };
    }
    return {
      ok: false,
      error:
        data?.error || 'No se pudo guardar la configuración de Radar Career High.',
    };
  } catch {
    return {
      ok: false,
      error: 'Error de conexión al guardar la configuración en el servidor.',
    };
  }
}

export async function resetAdminCareerHighPaceConfigDefaults(): Promise<AdminCareerHighPaceConfigResponse> {
  try {
    const res = await fetch('/api/admin/career-pace-config/reset-defaults', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeCareerHighPaceConfig(data.config);
      writeLocalCareerHighPaceConfig(normalized);
      seedSwrCache(
        SWR_PUBLIC_KEYS.careerHighPaceConfig,
        normalized,
        PUBLIC_CONFIG_FRESH_TTL_MS,
        PUBLIC_CONFIG_STALE_TTL_MS
      );
      invalidateCareerHighPaceClientCache();
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES,
      };
    }
    return {
      ok: false,
      error:
        data?.error || 'No se pudo restablecer la configuración de Radar Career High.',
    };
  } catch {
    return {
      ok: false,
      error: 'Error de conexión al restablecer la configuración en el servidor.',
    };
  }
}

export async function previewAdminCareerHighPaceConfig(
  values: CareerHighPaceConfigValues
): Promise<AdminCareerHighPacePreviewResponse> {
  try {
    const res = await fetch('/api/admin/career-pace-config/preview', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(values),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.summary) {
      return {
        ok: true,
        summary: data.summary,
        totalEvaluatedPlayers: data.totalEvaluatedPlayers,
        veteranEvaluatedPlayers: data.veteranEvaluatedPlayers,
        rookieEvaluatedPlayers: data.rookieEvaluatedPlayers,
      };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudo calcular la vista previa.',
    };
  } catch {
    return {
      ok: false,
      error: 'Error de conexión al calcular la vista previa.',
    };
  }
}

// ============================================================================
// Permanent GameDay Archive & Sealing (Fase 29)
// ============================================================================

export const DEFAULT_ARCHIVE_CONFIG_VALUES: GameDayArchiveConfigValues = {
  enabled: true,
  sealAfterDays: 3,
  autoGenerateDailyChronicle: true,
  autoGenerateGameChronicles: true,
  preserveChroniclesOnSeal: true,
};

export interface AdminArchiveOverviewResponse {
  ok: boolean;
  overview?: GameDayArchiveOverviewPayload;
  error?: string;
  unauthorized?: boolean;
}

export interface AdminArchiveConfigResponse {
  ok: boolean;
  config?: GameDayArchiveConfig;
  defaults?: GameDayArchiveConfigValues;
  error?: string;
  unauthorized?: boolean;
}

export interface AdminArchiveConsolidateResponse {
  ok: boolean;
  result?: GameDayArchiveActionResult;
  error?: string;
  unauthorized?: boolean;
}

export async function fetchAdminArchiveOverview(): Promise<AdminArchiveOverviewResponse> {
  try {
    const res = await fetch('/api/admin/archive/overview', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true, error: 'Sesión expirada o no disponible.' };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config && data?.summary && Array.isArray(data?.dates)) {
      return {
        ok: true,
        overview: {
          config: data.config,
          defaults: data.defaults || DEFAULT_ARCHIVE_CONFIG_VALUES,
          storage: data.storage,
          todayIso: data.todayIso,
          summary: data.summary,
          dates: data.dates,
          health: data.health,
        },
      };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudo cargar el inventario del archivo histórico.',
    };
  } catch {
    return {
      ok: false,
      error: 'Error de conexión al consultar el archivo histórico.',
    };
  }
}

export async function updateAdminArchiveConfig(
  values: GameDayArchiveConfigValues
): Promise<AdminArchiveConfigResponse> {
  try {
    const res = await fetch('/api/admin/archive/config', {
      method: 'PUT',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(values),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true, error: 'Sesión expirada o no disponible.' };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      return {
        ok: true,
        config: data.config,
        defaults: data.defaults || DEFAULT_ARCHIVE_CONFIG_VALUES,
      };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudo guardar la configuración del archivo histórico.',
    };
  } catch {
    return {
      ok: false,
      error: 'Error de conexión al guardar la configuración del archivo.',
    };
  }
}

export async function resetAdminArchiveConfig(): Promise<AdminArchiveConfigResponse> {
  try {
    const res = await fetch('/api/admin/archive/config/reset-defaults', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true, error: 'Sesión expirada o no disponible.' };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      return {
        ok: true,
        config: data.config,
        defaults: data.defaults || DEFAULT_ARCHIVE_CONFIG_VALUES,
      };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudieron restablecer los valores base del archivo.',
    };
  } catch {
    return {
      ok: false,
      error: 'Error de conexión al restablecer la configuración del archivo.',
    };
  }
}

export async function runAdminArchiveDateAction(payload: {
  date: string;
  mode: GameDayArchiveActionMode;
  includeDailyChronicle?: boolean;
  includeGameChronicles?: boolean;
  forceRegenerateChronicles?: boolean;
  preserveChroniclesOnSeal?: boolean;
  skipExternalRefresh?: boolean;
}): Promise<AdminArchiveConsolidateResponse> {
  try {
    const res = await fetch('/api/admin/archive/consolidate', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true, error: 'Sesión expirada o no disponible.' };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.result) {
      return {
        ok: true,
        result: data.result,
      };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudo procesar la jornada solicitada.',
    };
  } catch {
    return {
      ok: false,
      error: 'Error de conexión o tiempo de espera agotado al procesar la jornada.',
    };
  }
}

export interface AdminArchiveHealthResponse {
  ok: boolean;
  health?: GameDayArchiveHealthReport;
  error?: string;
  unauthorized?: boolean;
}

export async function fetchAdminArchiveHealth(): Promise<AdminArchiveHealthResponse> {
  try {
    const res = await fetch('/api/admin/archive/health', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true, error: 'Sesión expirada o no disponible.' };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.health) {
      return {
        ok: true,
        health: data.health,
      };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudo comprobar la salud del archivo histórico.',
    };
  } catch {
    return {
      ok: false,
      error: 'Error de conexión al verificar la salud del archivo histórico.',
    };
  }
}

export interface AdminGamesConfigResponse {
  ok: boolean;
  unauthorized?: boolean;
  config?: GamesConfig;
  defaults?: GamesConfigValues;
  error?: string;
}

export async function fetchPublicGamesConfig(): Promise<GamesConfig> {
  try {
    return await swrFetchJson<GamesConfig>({
      key: SWR_PUBLIC_KEYS.gamesConfig,
      url: '/api/nba/games-config',
      freshTtlMs: PUBLIC_CONFIG_FRESH_TTL_MS,
      staleTtlMs: PUBLIC_CONFIG_STALE_TTL_MS,
      retries: 1,
      fetchInit: { method: 'GET', cache: 'no-store' },
      transform: (raw) => {
        const data = raw as { config?: unknown };
        if (!data?.config) throw new Error('Invalid games config');
        return normalizeGamesConfig(data.config as Partial<GamesConfig>);
      },
      onUpdate: (normalized) => {
        writeLocalGamesConfig(normalized);
      },
    });
  } catch {
    // Network fallback
  }
  return readLocalGamesConfig() ?? normalizeGamesConfig(DEFAULT_GAMES_CONFIG);
}

export async function fetchAdminGamesConfig(): Promise<AdminGamesConfigResponse> {
  try {
    const res = await fetch('/api/admin/games-config', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeGamesConfig(data.config);
      writeLocalGamesConfig(normalized);
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_GAMES_CONFIG_VALUES,
      };
    }
  } catch {
    // Network fallback
  }
  return {
    ok: true,
    config: readLocalGamesConfig() ?? normalizeGamesConfig(DEFAULT_GAMES_CONFIG),
    defaults: DEFAULT_GAMES_CONFIG_VALUES,
  };
}

export async function updateAdminGamesConfig(
  values: GamesConfigValues
): Promise<AdminGamesConfigResponse> {
  try {
    const res = await fetch('/api/admin/games-config', {
      method: 'PUT',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(values),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeGamesConfig(data.config);
      writeLocalGamesConfig(normalized);
      seedSwrCache(
        SWR_PUBLIC_KEYS.gamesConfig,
        normalized,
        PUBLIC_CONFIG_FRESH_TTL_MS,
        PUBLIC_CONFIG_STALE_TTL_MS
      );
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_GAMES_CONFIG_VALUES,
      };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudo guardar la configuración de Juegos y Retos.',
    };
  } catch {
    return {
      ok: false,
      error: 'Error de conexión al guardar la configuración de juegos.',
    };
  }
}

export async function resetAdminGamesConfigDefaults(): Promise<AdminGamesConfigResponse> {
  try {
    const res = await fetch('/api/admin/games-config/reset-defaults', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: buildAdminAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      return { ok: false, unauthorized: true };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.config) {
      const normalized = normalizeGamesConfig(data.config);
      writeLocalGamesConfig(normalized);
      seedSwrCache(
        SWR_PUBLIC_KEYS.gamesConfig,
        normalized,
        PUBLIC_CONFIG_FRESH_TTL_MS,
        PUBLIC_CONFIG_STALE_TTL_MS
      );
      return {
        ok: true,
        config: normalized,
        defaults: data.defaults || DEFAULT_GAMES_CONFIG_VALUES,
      };
    }
    return {
      ok: false,
      error: data?.error || 'No se pudo restablecer la configuración de juegos.',
    };
  } catch {
    return {
      ok: false,
      error: 'Error de conexión al restablecer la configuración de juegos.',
    };
  }
}










