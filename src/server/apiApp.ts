import "dotenv/config";
import express from "express";
import helmet from "helmet";
import zlib from "zlib";
import { DEFAULT_AUTO_STREAKS_CONFIG_VALUES, DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES, DEFAULT_DAILY_SUMMARY_CONFIG_VALUES, DEFAULT_EXPERIENCE_METRICS_CONFIG_VALUES, DEFAULT_FORM_INDEX_CONFIG_VALUES, DEFAULT_GAMEDAY_LAYOUT_CONFIG_VALUES, DEFAULT_GAMEDAY_THRESHOLDS, DEFAULT_GAMES_CONFIG_VALUES, DEFAULT_INSPECTOR_KPI_CONFIG, DEFAULT_MILESTONE_NOTIFICATIONS_CONFIG, DEFAULT_NEWS_HUB_CONFIG_VALUES, DEFAULT_SIDEBAR_MENU_CONFIG_VALUES, DEFAULT_WEB_FEATURE_FLAGS, getAutoStreaksConfig, getAvailableGameDayDates, getBootstrapPayload, getBootstrapWireBuffers, getCareerHighPaceConfig, getCareerHighPacePayload, getCareerLeadersPayload, getContractsPayload, getDailySummaryConfig, getDraftHistoryPayload, getExperienceMetricsConfig, getFantasyEspnSyncPayload, getFormIndexConfig, getFutureDraftPicksPayload, getGameDayAlertsPayload, getGameDayPayload, getGamedayLayoutConfig, getGamedayThresholdsConfig, getGamedayThresholdsSeasonCounts, getGamesConfig, getGridHistoryIndexPayload, getInjuriesReportPayload, getInspectorKpiDefaultsConfig, getMilestoneNotificationsConfig, getMilestoneNotificationsNbaAvgThresholds, getMilestoneNotificationsPayload, getMilestoneNotificationsSeasonCounts, getMilestonesPayload, getNewsHubConfig, getPlayerCareerHistoryPayload, getPlayerInspectorDossier, getSeasonAwardsPayload, getScoreboardDeltaPayload, getSidebarMenuConfig, getSinglePlayerSummary, getTeamCareerHistoryPayload, getTeamRoster, getWebFeatureFlags, getZeroCostAnalyticsPayload, loadAdminMenuOrderConfig, loadCareerHighPaceConfig, loadGamedayLayoutConfig, loadGamesConfig, loadMilestoneNotificationsConfig, loadNewsHubConfig, loadReadAlertsState, resetAdminMenuOrderConfigDefaultsAsync, resetAutoStreaksConfigDefaults, resetCareerHighPaceConfigDefaults, resetCareerHighPaceConfigDefaultsAsync, resetDailySummaryConfigDefaults, resetExperienceMetricsConfigDefaults, resetFormIndexConfigDefaults, resetGamedayLayoutConfigDefaultsAsync, resetGamedayThresholdsConfigDefaults, resetGamesConfigDefaultsAsync, resetInspectorKpiDefaultsConfig, resetMilestoneNotificationsConfigDefaultsAsync, resetNewsHubConfigDefaultsAsync, resetSidebarMenuConfigDefaults, resolveMilestoneNotificationsConfigWithNbaAvg, scoutingEngine, searchLeaguePlayers, updateAdminMenuOrderConfigAsync, updateAutoStreaksConfig, updateCareerHighPaceConfig, updateCareerHighPaceConfigAsync, updateDailySummaryConfig, updateExperienceMetricsConfig, updateFormIndexConfig, updateGamedayLayoutConfigAsync, updateGamedayThresholdsConfig, updateGamesConfigAsync, updateInspectorKpiDefaultsConfig, updateMilestoneNotificationsConfigAsync, updateNewsHubConfigAsync, updateReadAlertsState, updateSidebarMenuConfig, updateWebFeatureFlags } from "./nbaDataService.ts";
import { getLeagueShotZonesAdvanced, getLeagueClutchAdvanced, getLeagueDefenseHustleAdvanced, getLeagueTrackingAdvanced, getLeaguePlaytypesAdvanced, getLeagueScoringSplitsAdvanced, getLeagueFourFactorsAdvanced, getLeagueViolationsAdvanced, getLeagueLineups, getLeagueHeroicShots, getTeamAdvancedDossier, getPlayerAdvancedDossier } from "./nbaAdvancedStatsService.ts";
import { getDataIntegrityStatus, getSnapshotMemoryStats, readNbaSnapshotMetadataFromDisk } from "./nbaSnapshotStore.ts";
import { clearHttpCompressionCache, getHttpCompressionCacheStats, nbaHttpCompressionAndCacheMiddleware, sendPreserializedJsonBuffers } from "./httpCompressionCache.ts";
import { getFantasyStorageBackendInfo, readManualFantasyState, writeManualFantasyState } from "./fantasyEspnService.ts";
import { DEFAULT_ADMIN_SECURITY_VALUES, adminBruteForceLimiter, adminEndpointFloodLimiter, adminHeavyActionLimiter, buildAdminSessionCookieHeader, buildClearAdminSessionCookieHeader, changeAdminPasscode, claimInitialAdminPasscode, extractAdminTokenFromRequest, getAdminAuthReadiness, getAdminAuthReadinessAsync, getAdminPasscodeSourceInfo, getAdminSecurityConfig, getRateLimitBackendInfo, getTrustedExpectedHosts, issueAdminSessionToken, nbaApiRateLimiter, nbaHeavyRefreshLimiter, recordAdminLoginFailure, requireAdminAuth, requireAdminCsrfProtection, resetAdminBruteForceForRequest, resetAdminSecurityConfigToDefaults, resetAllRateLimitCounters, resolveClientRateLimitKey, saveAdminSecurityConfig, verifyAdminPasscodeConstantTime, verifyAdminSessionToken } from "./securityMiddleware.ts";
import { getAdminAuditLog, recordAdminAuditEvent } from "./adminAuditLogService.ts";
import { DEFAULT_EDITORIAL_CONFIG_VALUES, buildEditorialDirectivesPromptBlock, getEditorialStorageInfo, loadEditorialConfig, resetEditorialConfigToDefaults, saveEditorialConfig } from "./editorialConfigService.ts";
import { buildArchiveOverviewPayload, consolidateOrSealGameDayDate, DEFAULT_ARCHIVE_CONFIG_VALUES, getArchiveStorageInfo, loadArchiveConfig, readArchivedDailyChronicle, readArchivedDailyShotMap, readArchivedGameBoxscore, readArchivedGameDay, readArchivedGameDayAlerts, readArchivedGameNarrative, readArchivedGameShotMap, recordArchiveRunLog, resetArchiveConfigToDefaults, saveArchiveConfig, saveOpportunisticDailyChronicle, saveOpportunisticDailyShotMap, saveOpportunisticGameNarrative, saveOpportunisticGameShotMap, verifyArchiveHealth } from "./gamedayArchiveService.ts";
import { ADMIN_SECURITY_BOUNDS, adminAuditLogQuerySchema, adminChangePasscodeBodySchema, adminLoginBodySchema, adminMenuOrderBodySchema, adminSecurityConfigBodySchema, adminSetupBodySchema, archiveConfigBodySchema, archiveConsolidateBodySchema, autoStreaksConfigBodySchema, awardsQuerySchema, bootstrapQuerySchema, careerHighPaceConfigBodySchema, dailySummaryConfigBodySchema, editorialConfigBodySchema, emptyQuerySchema, experienceMetricsConfigBodySchema, formIndexConfigBodySchema, gameEventParamsSchema, gamesConfigBodySchema, gamedayAlertsReadStateBodySchema, gamedayLayoutConfigBodySchema, gamedayQuerySchema, gamedayThresholdsBodySchema, getValidated, historyLeadersQuerySchema, inspectorKpiDefaultsBodySchema, manualFantasyStateBodySchema, milestoneNotificationsBodySchema, milestoneNotificationsNbaAvgBodySchema, newsHubConfigBodySchema, newsSummarizeBodySchema, playerParamsSchema, playerSummaryQuerySchema, purgeChronicleCacheBodySchema, refreshOnlyQuerySchema, searchQuerySchema, sidebarMenuConfigBodySchema, teamParamsSchema, validateRequest, advancedLeagueQuerySchema, advancedLineupsQuerySchema, advancedEntityQuerySchema, advancedHeroicShotsQuerySchema, webFeatureFlagsBodySchema } from "./validationSchemas.ts";
import { getAllCircuitMetrics, resetCircuit } from "./circuitBreaker.ts";
import { expressTelemetryMiddleware, getTelemetrySummary } from "./telemetryLogger.ts";
import { getEasternTodayIso } from "../utils/staticSchedule.ts";
import { sanitizeGroupingPriorityOrder } from "../utils/alertGrouping.ts";
import { NBA_TEAMS_MAP } from "../utils/teamLogos.ts";
import { getSpecialEventDynamicAnchors, getSpecialEventDynamicAnchorsSync } from "./nba/specialEventScheduleDetector.ts";
import { getLeagueTransactionsPayload } from "./transactionsService.ts";
import { getLeagueNewsPayload, summarizeNewsItemOnDemand } from "./newsService.ts";
import { buildLeagueTradeExceptionsPayload } from "./contractsService.ts";
const isProduction = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
const isVercelDeployment = Boolean(process.env.VERCEL);
const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
// Exact SHA-256 digest of the synchronous theme pre-paint <script> in index.html (verified by scripts/verify-radarnba-integrity.ts)
const THEME_BOOT_SCRIPT_CSP_HASH = "'sha256-p0lmcPtjXuSSkLSbVxtAof4NkxGYcatdORIB9gXQKT0='";
app.use(helmet({ contentSecurityPolicy: { useDefaults: true, directives: { defaultSrc: ["'self'"], scriptSrc: isProduction ? ["'self'", THEME_BOOT_SCRIPT_CSP_HASH] : ["'self'", "'unsafe-inline'", "'unsafe-eval'"], workerSrc: ["'self'"], manifestSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"], fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"], imgSrc: ["'self'", "data:", "blob:", "https://cdn.nba.com", "https://ak-static.cms.nba.com", "https://a.espncdn.com", "https://s.espncdn.com"], connectSrc: isProduction ? ["'self'"] : ["'self'", "ws:", "wss:"], objectSrc: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"], frameAncestors: isVercelDeployment ? ["'self'"] : ["'self'", "https://aistudio.google.com", "https://*.google.com", "https://*.googleusercontent.com", "https://*.run.app"], upgradeInsecureRequests: isProduction ? [] : null } }, frameguard: isVercelDeployment ? { action: "sameorigin" } : false, crossOriginEmbedderPolicy: false, crossOriginOpenerPolicy: isVercelDeployment ? { policy: "same-origin" } : false, crossOriginResourcePolicy: { policy: "cross-origin" }, dnsPrefetchControl: { allow: true }, referrerPolicy: { policy: "same-origin" }, strictTransportSecurity: { maxAge: 31536e3, includeSubDomains: true, preload: false } }));
app.use((req, _res, next) => {
  const reqAny = req as express.Request & { _body?: boolean };
  const desc = Object.getOwnPropertyDescriptor(req, "body");
  if (desc && "value" in desc && desc.value !== void 0 && typeof desc.value === "object" && desc.value !== null && !reqAny._body) {
    reqAny._body = true;
  }
  next();
});
app.use(express.json({ limit: "512kb" }));
app.use(expressTelemetryMiddleware);
app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err instanceof SyntaxError && "body" in err) {
    res.status(400).json({ error: "Cuerpo JSON mal formado.", code: "INVALID_JSON_BODY" });
    return;
  }
  next(err);
});
const TEAM_LOGO_BUFFER_CACHE = new Map<string, { buffer: Buffer; contentType: string }>();

function applyTrustedCorsOriginHeader(req: express.Request, res: express.Response) {
  const rawOrigin = Array.isArray(req.headers.origin) ? req.headers.origin[0] : req.headers.origin;
  if (typeof rawOrigin !== "string" || !rawOrigin.trim()) return;
  try {
    const parsedOrigin = new URL(rawOrigin.trim());
    const trustedHosts = getTrustedExpectedHosts(req);
    if (trustedHosts.has(parsedOrigin.host.toLowerCase())) {
      res.setHeader("Access-Control-Allow-Origin", parsedOrigin.origin);
      res.setHeader("Vary", "Origin");
    }
  } catch {
    // Ignore malformed Origin header
  }
}

app.use("/api/nba", nbaApiRateLimiter, nbaHeavyRefreshLimiter, nbaHttpCompressionAndCacheMiddleware);

app.get("/api/nba/team-logo/:abbr", async (req, res) => {
  const rawAbbr = String(req.params.abbr || "").toUpperCase().trim();
  const meta = NBA_TEAMS_MAP[rawAbbr];
  if (!meta) {
    res.status(404).send("Franquicia no encontrada");
    return;
  }

  const cached = TEAM_LOGO_BUFFER_CACHE.get(rawAbbr);
  if (cached) {
    res.setHeader("Content-Type", cached.contentType);
    res.setHeader("Cache-Control", "public, max-age=604800, immutable");
    applyTrustedCorsOriginHeader(req, res);
    res.send(cached.buffer);
    return;
  }

  try {
    const slug = meta.espnSlug || rawAbbr.toLowerCase();
    const espnUrl = `https://a.espncdn.com/i/teamlogos/nba/500/${slug}.png`;
    const response = await fetch(espnUrl, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) {
      res.status(502).send("Error al obtener logo de CDN");
      return;
    }
    const arrayBuf = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    const contentType = response.headers.get("content-type") || "image/png";
    TEAM_LOGO_BUFFER_CACHE.set(rawAbbr, { buffer, contentType });

    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "public, max-age=604800, immutable");
    applyTrustedCorsOriginHeader(req, res);
    res.send(buffer);
  } catch {
    res.status(502).send("Error interno en proxy de logo");
  }
});

function resolveAdminAuditActionLabel(method: string, subPath: string): string {
  const clean = subPath.replace(/\/+$/, "") || "/";
  if (clean === "/login") return "admin_login";
  if (clean === "/logout") return "admin_logout";
  if (clean === "/setup") return "admin_setup";
  if (clean === "/change-passcode") return "admin_passcode_changed";
  if (clean === "/archive/consolidate") return "admin_archive_consolidate";
  if (clean === "/chronicles/purge-cache") return "admin_chronicles_purge_cache";
  if (clean === "/security-config/reset-counters") return "admin_rate_limit_counters_reset";
  if (clean === "/circuit-breaker/reset") return "admin_circuit_breaker_reset";
  if (clean.endsWith("/reset-defaults")) return `admin_reset_${clean.replace(/^\//, "").replace(/\/reset-defaults$/, "").replace(/[^a-z0-9]+/gi, "_")}`;
  return `admin_${method.toLowerCase()}_${clean.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "_")}`;
}

app.use("/api/admin", (req, res, next) => {
  const method = String(req.method || "GET").toUpperCase();
  const isMutation = method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
  const isConfigMutation =
    isMutation &&
    req.path !== "/login" &&
    req.path !== "/logout" &&
    req.path !== "/setup" &&
    !req.path.includes("preview");
  const isAuditableMutation = isMutation && !req.path.includes("preview");

  if (isConfigMutation || isAuditableMutation) {
    res.on("finish", () => {
      if (isConfigMutation && res.statusCode >= 200 && res.statusCode < 400) {
        clearHttpCompressionCache("/api/nba/");
      }
      if (isAuditableMutation) {
        void recordAdminAuditEvent({
          action: resolveAdminAuditActionLabel(method, req.path),
          method,
          path: `/api/admin${req.path}`,
          status: res.statusCode,
          ip: resolveClientRateLimitKey(req),
        }).catch(() => {});
      }
    });
  }
  return adminEndpointFloodLimiter(req, res, next);
});
app.get("/admin", adminEndpointFloodLimiter, (_req, _res, next) => {
  next();
});
app.get("/api/health", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const snapMeta = readNbaSnapshotMetadataFromDisk();
  const dataIntegrity = getDataIntegrityStatus();
  res.json({
    status: dataIntegrity.status,
    name: "RadarNBA",
    runtime: dataIntegrity.runtime,
    snapshotLoaded: snapMeta.snapshotLoaded,
    modularSnapshots: snapMeta.modularSnapshots,
    heroicMicroSnapshot: snapMeta.heroicMicroSnapshot,
    snapshotGeneratedAt: dataIntegrity.snapshotGeneratedAt,
    dataIntegrity,
    httpCache: getHttpCompressionCacheStats(),
    snapshotMemory: getSnapshotMemoryStats(),
    timestamp: (new Date()).toISOString(),
  });
});
app.post("/api/admin/setup", requireAdminCsrfProtection, adminBruteForceLimiter, validateRequest({ query: emptyQuerySchema, body: adminSetupBodySchema }), async (req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store");
    const { body } = getValidated(req);
    const result = await claimInitialAdminPasscode(body.passcode);
    if (!result.ok) {
      res.status(result.status || 400).json({
        ok: false,
        code: result.code,
        error: result.error
      });
      return;
    }
    await resetAdminBruteForceForRequest(req);
    const { token, expiresAt } = issueAdminSessionToken();
    const maxAgeSec = Math.max(60, Math.floor((expiresAt - Date.now()) / 1e3));
    res.setHeader("Set-Cookie", buildAdminSessionCookieHeader(token, maxAgeSec, req));
    res.json({ ok: true, token, expiresAt });
  } catch (err) {
    console.error("Error in /api/admin/setup:", err);
    res.status(500).json({ ok: false, error: "Error al configurar la clave inicial." });
  }
});
app.post("/api/admin/login", requireAdminCsrfProtection, adminBruteForceLimiter, validateRequest({ query: emptyQuerySchema, body: adminLoginBodySchema }), async (req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store");
    const readiness = await getAdminAuthReadinessAsync();
    if (!readiness.configured) {
      if (readiness.needsSetup) {
        res.status(409).json({
          ok: false,
          needsSetup: true,
          code: "ADMIN_SETUP_REQUIRED",
          error: readiness.reason || "Configura primero tu clave inicial de administraci\xF3n."
        });
        return;
      }
      res.status(503).json({
        ok: false,
        code: readiness.code || "ADMIN_ENV_NOT_CONFIGURED",
        error: readiness.reason || "Acceso administrativo deshabilitado por seguridad: variables de entorno no configuradas."
      });
      return;
    }
    const { body } = getValidated(req);
    const isValid = await verifyAdminPasscodeConstantTime(body.passcode);
    if (!isValid) {
      await recordAdminLoginFailure(req);
      await new Promise((resolve) => setTimeout(resolve, 250));
      res.status(401).json({ ok: false, error: "Clave incorrecta. Int\xE9ntalo de nuevo." });
      return;
    }
    await resetAdminBruteForceForRequest(req);
    const { token, expiresAt } = issueAdminSessionToken();
    const maxAgeSec = Math.max(60, Math.floor((expiresAt - Date.now()) / 1e3));
    res.setHeader("Set-Cookie", buildAdminSessionCookieHeader(token, maxAgeSec, req));
    res.json({ ok: true, token, expiresAt });
  } catch (err) {
    console.error("Error in /api/admin/login:", err);
    res.status(500).json({ ok: false, error: "Error al verificar credenciales." });
  }
});
app.get("/api/admin/session", validateRequest({ query: emptyQuerySchema }), async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const readiness = await getAdminAuthReadinessAsync();
  if (!readiness.configured) {
    if (readiness.needsSetup) {
      res.status(200).json({ authenticated: false, needsSetup: true, code: "ADMIN_SETUP_REQUIRED" });
      return;
    }
    res.status(503).json({ authenticated: false, needsSetup: false, code: readiness.code || "ADMIN_ENV_NOT_CONFIGURED" });
    return;
  }
  const token = extractAdminTokenFromRequest(req);
  const check = verifyAdminSessionToken(token);
  if (!check.valid) {
    res.status(401).json({ authenticated: false, needsSetup: false });
    return;
  }
  res.json({ authenticated: true, needsSetup: false, expiresAt: check.expiresAt });
});
app.post("/api/admin/logout", requireAdminCsrfProtection, validateRequest({ query: emptyQuerySchema }), (req, res) => {
  res.setHeader("Set-Cookie", buildClearAdminSessionCookieHeader(req));
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true });
});
app.post("/api/admin/change-passcode", requireAdminCsrfProtection, requireAdminAuth, adminBruteForceLimiter, validateRequest({ query: emptyQuerySchema, body: adminChangePasscodeBodySchema }), async (req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store");
    const { body } = getValidated(req);
    const result = await changeAdminPasscode(body.currentPasscode, body.newPasscode);
    if (!result.ok) {
      if (result.code === "INVALID_CURRENT_PASSCODE") {
        await recordAdminLoginFailure(req);
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      res.status(result.status || 400).json({
        ok: false,
        code: result.code,
        error: result.error
      });
      return;
    }
    await resetAdminBruteForceForRequest(req);
    const { token, expiresAt } = issueAdminSessionToken();
    const maxAgeSec = Math.max(60, Math.floor((expiresAt - Date.now()) / 1e3));
    res.setHeader("Set-Cookie", buildAdminSessionCookieHeader(token, maxAgeSec, req));
    res.json({
      ok: true,
      token,
      expiresAt,
      passcodeInfo: getAdminPasscodeSourceInfo()
    });
  } catch (err) {
    console.error("Error in POST /api/admin/change-passcode:", err);
    res.status(500).json({ ok: false, error: "No se pudo actualizar la contrase\xF1a de administraci\xF3n." });
  }
});
app.get("/api/admin/security-config", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const config = await getAdminSecurityConfig();
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config, defaults: DEFAULT_ADMIN_SECURITY_VALUES, bounds: ADMIN_SECURITY_BOUNDS, circuits: getAllCircuitMetrics(), passcodeInfo: getAdminPasscodeSourceInfo(), ...getRateLimitBackendInfo() });
  } catch (err) {
    console.error("Error in GET /api/admin/security-config:", err);
    res.status(500).json({ ok: false, error: "No se pudo leer la configuraci\xF3n de seguridad." });
  }
});
app.put("/api/admin/security-config", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: adminSecurityConfigBodySchema }), async (req, res) => {
  try {
    const { body } = getValidated(req);
    const saved = await saveAdminSecurityConfig(body);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: saved, defaults: DEFAULT_ADMIN_SECURITY_VALUES, circuits: getAllCircuitMetrics(), ...getRateLimitBackendInfo() });
  } catch (err) {
    console.error("Error in PUT /api/admin/security-config:", err);
    res.status(500).json({ ok: false, error: "No se pudo guardar la configuración de seguridad." });
  }
});
app.post("/api/admin/security-config/reset-defaults", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const restored = await resetAdminSecurityConfigToDefaults();
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: restored, defaults: DEFAULT_ADMIN_SECURITY_VALUES, circuits: getAllCircuitMetrics(), ...getRateLimitBackendInfo() });
  } catch (err) {
    console.error("Error in POST /api/admin/security-config/reset-defaults:", err);
    res.status(500).json({ ok: false, error: "No se pudieron restaurar los valores base." });
  }
});
app.post("/api/admin/security-config/reset-counters", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    await resetAllRateLimitCounters();
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, clearedAt: Date.now(), circuits: getAllCircuitMetrics(), ...getRateLimitBackendInfo() });
  } catch (err) {
    console.error("Error in POST /api/admin/security-config/reset-counters:", err);
    res.status(500).json({ ok: false, error: "No se pudieron reiniciar los contadores IP." });
  }
});
app.get("/api/admin/circuit-breaker", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, circuits: getAllCircuitMetrics() });
});
app.post("/api/admin/circuit-breaker/reset", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  resetCircuit();
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, clearedAt: Date.now(), circuits: getAllCircuitMetrics() });
});
app.get("/api/admin/telemetry", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, telemetry: getTelemetrySummary(getAllCircuitMetrics()) });
});
app.get("/api/admin/audit-log", requireAdminAuth, validateRequest({ query: adminAuditLogQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    const audit = await getAdminAuditLog(query.limit);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, ...audit });
  } catch (err) {
    console.error("Error in GET /api/admin/audit-log:", err);
    res.status(500).json({ ok: false, error: "No se pudo consultar el registro de auditoría administrativa." });
  }
});
app.get("/api/admin/gameday-thresholds", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, config: getGamedayThresholdsConfig(), defaults: DEFAULT_GAMEDAY_THRESHOLDS });
});
app.put("/api/admin/gameday-thresholds", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: gamedayThresholdsBodySchema }), async (req, res) => {
  try {
    const { body } = getValidated(req);
    const updated = updateGamedayThresholdsConfig(body);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: updated, defaults: DEFAULT_GAMEDAY_THRESHOLDS });
  } catch (err) {
    console.error("Error in PUT /api/admin/gameday-thresholds:", err);
    res.status(500).json({ ok: false, error: "No se pudieron guardar los criterios de jornada." });
  }
});
app.post("/api/admin/gameday-thresholds/preview-counts", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: gamedayThresholdsBodySchema }), async (req, res) => {
  try {
    const { body } = getValidated(req);
    const preview = await getGamedayThresholdsSeasonCounts(body);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, ...preview });
  } catch (err) {
    console.error("Error in POST /api/admin/gameday-thresholds/preview-counts:", err);
    res.status(500).json({ ok: false, error: "No se pudo calcular la simulación de criterios." });
  }
});
app.post("/api/admin/gameday-thresholds/reset-defaults", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const restored = resetGamedayThresholdsConfigDefaults();
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: restored, defaults: DEFAULT_GAMEDAY_THRESHOLDS });
  } catch (err) {
    console.error("Error in POST /api/admin/gameday-thresholds/reset-defaults:", err);
    res.status(500).json({ ok: false, error: "No se pudieron restablecer los criterios recomendados." });
  }
});
app.get("/api/nba/gameday/layout", validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const config = await loadGamedayLayoutConfig(false);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config });
  } catch {
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: getGamedayLayoutConfig() });
  }
});
app.get("/api/admin/gameday-layout", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const config = await loadGamedayLayoutConfig(true);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config, defaults: DEFAULT_GAMEDAY_LAYOUT_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in GET /api/admin/gameday-layout:", err);
    res.status(500).json({ ok: false, error: "No se pudo leer la disposición del Analizador de Jornada." });
  }
});
app.put("/api/admin/gameday-layout", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: gamedayLayoutConfigBodySchema }), async (req, res) => {
  try {
    const { body } = getValidated(req);
    const updated = await updateGamedayLayoutConfigAsync(body);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: updated, defaults: DEFAULT_GAMEDAY_LAYOUT_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in PUT /api/admin/gameday-layout:", err);
    res.status(500).json({ ok: false, error: "No se pudo guardar el orden de bloques del Analizador de Jornada." });
  }
});
app.post("/api/admin/gameday-layout/reset-defaults", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const restored = await resetGamedayLayoutConfigDefaultsAsync();
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: restored, defaults: DEFAULT_GAMEDAY_LAYOUT_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in POST /api/admin/gameday-layout/reset-defaults:", err);
    res.status(500).json({ ok: false, error: "No se pudo restablecer el orden por defecto del Analizador." });
  }
});
app.get("/api/admin/web-feature-flags", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  const dynamicAnchors = await getSpecialEventDynamicAnchors(false).catch(() =>
    getSpecialEventDynamicAnchorsSync()
  );
  res.setHeader("Cache-Control", "no-store");
  res.json({
    ok: true,
    flags: { ...getWebFeatureFlags(), specialEventDynamicAnchors: dynamicAnchors },
    defaults: DEFAULT_WEB_FEATURE_FLAGS,
  });
});
app.put("/api/admin/web-feature-flags", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: webFeatureFlagsBodySchema }), async (req, res) => {
  try {
    const { body } = getValidated(req);
    const updated = updateWebFeatureFlags(body);
    clearHttpCompressionCache();
    const dynamicAnchors = await getSpecialEventDynamicAnchors(false).catch(() =>
      getSpecialEventDynamicAnchorsSync()
    );
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      flags: { ...updated, specialEventDynamicAnchors: dynamicAnchors },
      defaults: DEFAULT_WEB_FEATURE_FLAGS,
    });
  } catch (err) {
    console.error("Error in PUT /api/admin/web-feature-flags:", err);
    res.status(500).json({ ok: false, error: "No se pudo guardar la configuración de insignias." });
  }
});
app.get("/api/nba/web-feature-flags", validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  const dynamicAnchors = await getSpecialEventDynamicAnchors(false).catch(() =>
    getSpecialEventDynamicAnchorsSync()
  );
  res.setHeader("Cache-Control", "no-store");
  res.json({
    ok: true,
    flags: { ...getWebFeatureFlags(), specialEventDynamicAnchors: dynamicAnchors },
  });
});
app.get("/api/nba/public-config-bundle", validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const [careerHighPaceConfig, gamedayLayoutConfig, gamesConfig, dynamicAnchors, resolvedNewsHubConfig] = await Promise.all([
      loadCareerHighPaceConfig(false).catch(() => getCareerHighPaceConfig()),
      loadGamedayLayoutConfig(false).catch(() => getGamedayLayoutConfig()),
      loadGamesConfig(false).catch(() => getGamesConfig()),
      getSpecialEventDynamicAnchors(false).catch(() => getSpecialEventDynamicAnchorsSync()),
      loadNewsHubConfig().catch(() => getNewsHubConfig()),
    ]);
    const newsHubConfig = resolvedNewsHubConfig;
    res.setHeader(
      "Cache-Control",
      "public, max-age=60, s-maxage=300, stale-while-revalidate=600"
    );
    res.json({
      ok: true,
      webFeatureFlags: {
        ...getWebFeatureFlags(),
        specialEventDynamicAnchors: dynamicAnchors,
      },
      inspectorKpiDefaults: getInspectorKpiDefaultsConfig(),
      autoStreaksConfig: getAutoStreaksConfig(),
      experienceMetricsConfig: getExperienceMetricsConfig(),
      sidebarMenuConfig: getSidebarMenuConfig(),
      dailySummaryConfig: getDailySummaryConfig(),
      newsHubConfig,
      formIndexConfig: getFormIndexConfig(),
      careerHighPaceConfig,
      gamedayLayoutConfig,
      gamesConfig,
    });
  } catch (err) {
    console.error("Error in GET /api/nba/public-config-bundle:", err);
    res.status(500).json({
      ok: false,
      error: "No se pudo cargar el paquete de configuración pública.",
    });
  }
});
app.get("/api/admin/inspector-kpi-defaults", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, config: getInspectorKpiDefaultsConfig(), defaults: DEFAULT_INSPECTOR_KPI_CONFIG });
});
app.put("/api/admin/inspector-kpi-defaults", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: inspectorKpiDefaultsBodySchema }), (req, res) => {
  try {
    const { body } = getValidated(req);
    const updated = updateInspectorKpiDefaultsConfig(body);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: updated, defaults: DEFAULT_INSPECTOR_KPI_CONFIG });
  } catch (err) {
    console.error("Error in PUT /api/admin/inspector-kpi-defaults:", err);
    res.status(500).json({ ok: false, error: "No se pudo guardar la configuración de KPIs por defecto." });
  }
});
app.post("/api/admin/inspector-kpi-defaults/reset-defaults", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  try {
    const restored = resetInspectorKpiDefaultsConfig();
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: restored, defaults: DEFAULT_INSPECTOR_KPI_CONFIG });
  } catch (err) {
    console.error("Error in POST /api/admin/inspector-kpi-defaults/reset-defaults:", err);
    res.status(500).json({ ok: false, error: "No se pudieron restablecer los KPIs por defecto." });
  }
});
app.get("/api/nba/streaks-config", validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, config: getAutoStreaksConfig() });
});
app.get("/api/admin/streaks-config", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, config: getAutoStreaksConfig(), defaults: DEFAULT_AUTO_STREAKS_CONFIG_VALUES });
});
app.put("/api/admin/streaks-config", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: autoStreaksConfigBodySchema }), (req, res) => {
  try {
    const { body } = getValidated(req);
    const updated = updateAutoStreaksConfig(body);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: updated, defaults: DEFAULT_AUTO_STREAKS_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in PUT /api/admin/streaks-config:", err);
    res.status(500).json({ ok: false, error: "No se pudo guardar la configuración de rachas automáticas." });
  }
});
app.post("/api/admin/streaks-config/reset-defaults", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  try {
    const restored = resetAutoStreaksConfigDefaults();
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: restored, defaults: DEFAULT_AUTO_STREAKS_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in POST /api/admin/streaks-config/reset-defaults:", err);
    res.status(500).json({ ok: false, error: "No se pudieron restablecer las rachas por defecto." });
  }
});
app.get("/api/nba/experience-metrics-config", validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, config: getExperienceMetricsConfig() });
});
app.get("/api/admin/experience-metrics-config", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, config: getExperienceMetricsConfig(), defaults: DEFAULT_EXPERIENCE_METRICS_CONFIG_VALUES });
});
app.put("/api/admin/experience-metrics-config", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: experienceMetricsConfigBodySchema }), (req, res) => {
  try {
    const { body } = getValidated(req);
    const updated = updateExperienceMetricsConfig(body);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: updated, defaults: DEFAULT_EXPERIENCE_METRICS_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in PUT /api/admin/experience-metrics-config:", err);
    res.status(500).json({ ok: false, error: "No se pudo guardar la distribución de estadísticas Sencillo/Avanzado." });
  }
});
app.post("/api/admin/experience-metrics-config/reset-defaults", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  try {
    const restored = resetExperienceMetricsConfigDefaults();
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: restored, defaults: DEFAULT_EXPERIENCE_METRICS_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in POST /api/admin/experience-metrics-config/reset-defaults:", err);
    res.status(500).json({ ok: false, error: "No se pudo restablecer la distribución por defecto." });
  }
});
app.get("/api/nba/sidebar-menu-config", validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, config: getSidebarMenuConfig() });
});
app.get("/api/admin/sidebar-menu-config", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, config: getSidebarMenuConfig(), defaults: DEFAULT_SIDEBAR_MENU_CONFIG_VALUES });
});
app.put("/api/admin/sidebar-menu-config", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: sidebarMenuConfigBodySchema }), (req, res) => {
  try {
    const { body } = getValidated(req);
    const updated = updateSidebarMenuConfig(body);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: updated, defaults: DEFAULT_SIDEBAR_MENU_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in PUT /api/admin/sidebar-menu-config:", err);
    res.status(500).json({ ok: false, error: "No se pudo guardar la organización del menú lateral." });
  }
});
app.post("/api/admin/sidebar-menu-config/reset-defaults", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  try {
    const restored = resetSidebarMenuConfigDefaults();
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: restored, defaults: DEFAULT_SIDEBAR_MENU_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in POST /api/admin/sidebar-menu-config/reset-defaults:", err);
    res.status(500).json({ ok: false, error: "No se pudo restablecer el menú lateral por defecto." });
  }
});
app.get("/api/admin/menu-order", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const config = await loadAdminMenuOrderConfig();
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config });
  } catch (err) {
    console.error("Error in GET /api/admin/menu-order:", err);
    res.status(500).json({ ok: false, error: "No se pudo cargar el orden del menú admin." });
  }
});
app.put("/api/admin/menu-order", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: adminMenuOrderBodySchema }), async (req, res) => {
  try {
    const { body } = getValidated(req);
    const updated = await updateAdminMenuOrderConfigAsync(body);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: updated });
  } catch (err) {
    console.error("Error in PUT /api/admin/menu-order:", err);
    res.status(500).json({ ok: false, error: "No se pudo guardar el orden del menú admin." });
  }
});
app.post("/api/admin/menu-order/reset-defaults", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const restored = await resetAdminMenuOrderConfigDefaultsAsync();
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: restored });
  } catch (err) {
    console.error("Error in POST /api/admin/menu-order/reset-defaults:", err);
    res.status(500).json({ ok: false, error: "No se pudo restablecer el orden del menú admin." });
  }
});
app.get("/api/nba/daily-summary-config", validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, config: getDailySummaryConfig() });
});
app.get("/api/admin/daily-summary-config", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, config: getDailySummaryConfig(), defaults: DEFAULT_DAILY_SUMMARY_CONFIG_VALUES });
});
app.put("/api/admin/daily-summary-config", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: dailySummaryConfigBodySchema }), (req, res) => {
  try {
    const { body } = getValidated(req);
    const updated = updateDailySummaryConfig(body);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: updated, defaults: DEFAULT_DAILY_SUMMARY_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in PUT /api/admin/daily-summary-config:", err);
    res.status(500).json({ ok: false, error: "No se pudo guardar la configuración de Resumen del Día." });
  }
});
app.post("/api/admin/daily-summary-config/reset-defaults", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  try {
    const restored = resetDailySummaryConfigDefaults();
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: restored, defaults: DEFAULT_DAILY_SUMMARY_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in POST /api/admin/daily-summary-config/reset-defaults:", err);
    res.status(500).json({ ok: false, error: "No se pudo restablecer la configuración de Resumen del Día." });
  }
});
app.get("/api/nba/news-hub-config", validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const config = await loadNewsHubConfig();
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config });
  } catch {
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: getNewsHubConfig() });
  }
});
app.get("/api/admin/news-hub-config", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const config = await loadNewsHubConfig();
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config, defaults: DEFAULT_NEWS_HUB_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in GET /api/admin/news-hub-config:", err);
    res.status(500).json({ ok: false, error: "No se pudo cargar la configuración de Central de Noticias." });
  }
});
app.put("/api/admin/news-hub-config", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: newsHubConfigBodySchema }), async (req, res) => {
  try {
    const { body } = getValidated(req);
    const updated = await updateNewsHubConfigAsync(body);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: updated, defaults: DEFAULT_NEWS_HUB_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in PUT /api/admin/news-hub-config:", err);
    res.status(500).json({ ok: false, error: "No se pudo guardar la configuración de Central de Noticias." });
  }
});
app.post("/api/admin/news-hub-config/reset-defaults", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const restored = await resetNewsHubConfigDefaultsAsync();
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: restored, defaults: DEFAULT_NEWS_HUB_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in POST /api/admin/news-hub-config/reset-defaults:", err);
    res.status(500).json({ ok: false, error: "No se pudo restablecer la configuración de Central de Noticias." });
  }
});
app.get("/api/nba/form-index-config", validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, config: getFormIndexConfig() });
});
app.get("/api/admin/form-index-config", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, config: getFormIndexConfig(), defaults: DEFAULT_FORM_INDEX_CONFIG_VALUES });
});
app.put("/api/admin/form-index-config", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: formIndexConfigBodySchema }), (req, res) => {
  try {
    const { body } = getValidated(req);
    const updated = updateFormIndexConfig(body);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: updated, defaults: DEFAULT_FORM_INDEX_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in PUT /api/admin/form-index-config:", err);
    res.status(500).json({ ok: false, error: "No se pudo guardar la configuración de Estados de Forma." });
  }
});
app.post("/api/admin/form-index-config/reset-defaults", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  try {
    const restored = resetFormIndexConfigDefaults();
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: restored, defaults: DEFAULT_FORM_INDEX_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in POST /api/admin/form-index-config/reset-defaults:", err);
    res.status(500).json({ ok: false, error: "No se pudo restablecer la configuración de Estados de Forma." });
  }
});
app.get("/api/nba/career-pace-config", validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const config = await loadCareerHighPaceConfig(false);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config });
  } catch (err) {
    console.error("Error in GET /api/nba/career-pace-config:", err);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: getCareerHighPaceConfig() });
  }
});
app.get("/api/admin/career-pace-config", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const config = await loadCareerHighPaceConfig(true);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config, defaults: DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in GET /api/admin/career-pace-config:", err);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: getCareerHighPaceConfig(), defaults: DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES });
  }
});
app.put("/api/admin/career-pace-config", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: careerHighPaceConfigBodySchema }), async (req, res) => {
  try {
    const { body } = getValidated(req);
    const updated = await updateCareerHighPaceConfigAsync(body);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: updated, defaults: DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in PUT /api/admin/career-pace-config:", err);
    res.status(500).json({ ok: false, error: "No se pudo guardar la configuración de Radar Career High." });
  }
});
app.post("/api/admin/career-pace-config/reset-defaults", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const restored = await resetCareerHighPaceConfigDefaultsAsync();
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: restored, defaults: DEFAULT_CAREER_HIGH_PACE_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in POST /api/admin/career-pace-config/reset-defaults:", err);
    res.status(500).json({ ok: false, error: "No se pudo restablecer la configuración de Radar Career High." });
  }
});
app.post("/api/admin/career-pace-config/preview", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: careerHighPaceConfigBodySchema }), async (req, res) => {
  try {
    const { body } = getValidated(req);
    const preview = await getCareerHighPacePayload(body);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      summary: preview.summary,
      totalEvaluatedPlayers: preview.totalEvaluatedPlayers,
      veteranEvaluatedPlayers: preview.veteranEvaluatedPlayers,
      rookieEvaluatedPlayers: preview.rookieEvaluatedPlayers,
    });
  } catch (err) {
    console.error("Error in POST /api/admin/career-pace-config/preview:", err);
    res.status(500).json({ ok: false, error: "No se pudo calcular la vista previa del Radar Career High." });
  }
});
app.get("/api/nba/games-config", validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const config = await loadGamesConfig(false);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config });
  } catch (err) {
    console.error("Error in GET /api/nba/games-config:", err);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: getGamesConfig() });
  }
});
app.get("/api/nba/games/grid-history-index", validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const payload = await getGridHistoryIndexPayload();
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json({ ok: true, ...payload });
  } catch (err) {
    console.error("Error in GET /api/nba/games/grid-history-index:", err);
    res.status(500).json({ ok: false, error: "No se pudo cargar el índice histórico de la Rejilla." });
  }
});
app.get("/api/admin/games-config", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const config = await loadGamesConfig(true);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config, defaults: DEFAULT_GAMES_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in GET /api/admin/games-config:", err);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: getGamesConfig(), defaults: DEFAULT_GAMES_CONFIG_VALUES });
  }
});
app.put("/api/admin/games-config", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: gamesConfigBodySchema }), async (req, res) => {
  try {
    const { body } = getValidated(req);
    const updated = await updateGamesConfigAsync(body);
    clearHttpCompressionCache();
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: updated, defaults: DEFAULT_GAMES_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in PUT /api/admin/games-config:", err);
    res.status(500).json({ ok: false, error: "No se pudo guardar la configuración de Juegos y Retos." });
  }
});
app.post("/api/admin/games-config/reset-defaults", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const restored = await resetGamesConfigDefaultsAsync();
    clearHttpCompressionCache();
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: restored, defaults: DEFAULT_GAMES_CONFIG_VALUES });
  } catch (err) {
    console.error("Error in POST /api/admin/games-config/reset-defaults:", err);
    res.status(500).json({ ok: false, error: "No se pudo restablecer la configuración de Juegos y Retos." });
  }
});
app.get("/api/admin/milestone-notifications", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const loaded = await loadMilestoneNotificationsConfig(true);
    const resolved = await resolveMilestoneNotificationsConfigWithNbaAvg(loaded);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      config: resolved.config,
      nbaAvgMeta: resolved.nbaAvgMeta,
      defaults: DEFAULT_MILESTONE_NOTIFICATIONS_CONFIG,
    });
  } catch (err) {
    console.error("Error in GET /api/admin/milestone-notifications:", err);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, config: getMilestoneNotificationsConfig(), defaults: DEFAULT_MILESTONE_NOTIFICATIONS_CONFIG });
  }
});
app.put("/api/admin/milestone-notifications", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: milestoneNotificationsBodySchema }), async (req, res) => {
  try {
    const { body } = getValidated(req);
    const updated = await updateMilestoneNotificationsConfigAsync(body);
    const resolved = await resolveMilestoneNotificationsConfigWithNbaAvg(updated);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      config: resolved.config,
      nbaAvgMeta: resolved.nbaAvgMeta,
      defaults: DEFAULT_MILESTONE_NOTIFICATIONS_CONFIG,
    });
  } catch (err) {
    console.error("Error in PUT /api/admin/milestone-notifications:", err);
    res.status(500).json({ ok: false, error: "No se pudo guardar la configuración de alertas de jornada." });
  }
});
app.post("/api/admin/milestone-notifications/reset-defaults", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const restored = await resetMilestoneNotificationsConfigDefaultsAsync();
    const resolved = await resolveMilestoneNotificationsConfigWithNbaAvg(restored);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      config: resolved.config,
      nbaAvgMeta: resolved.nbaAvgMeta,
      defaults: DEFAULT_MILESTONE_NOTIFICATIONS_CONFIG,
    });
  } catch (err) {
    console.error("Error in POST /api/admin/milestone-notifications/reset-defaults:", err);
    res.status(500).json({ ok: false, error: "No se pudieron restablecer las alertas de jornada por defecto." });
  }
});
app.post("/api/admin/milestone-notifications/preview-counts", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: milestoneNotificationsBodySchema }), async (req, res) => {
  try {
    const { body } = getValidated(req);
    const preview = await getMilestoneNotificationsSeasonCounts(body);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, ...preview });
  } catch (err) {
    console.error("Error in POST /api/admin/milestone-notifications/preview-counts:", err);
    res.status(500).json({ ok: false, error: "No se pudo calcular la simulación de conteos." });
  }
});
app.post("/api/admin/milestone-notifications/calibrate-nba-avg", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: milestoneNotificationsNbaAvgBodySchema }), async (req, res) => {
  try {
    const { body } = getValidated(req);
    const calibration = await getMilestoneNotificationsNbaAvgThresholds(body.minGamesPct);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, ...calibration });
  } catch (err) {
    console.error("Error in POST /api/admin/milestone-notifications/calibrate-nba-avg:", err);
    res.status(500).json({ ok: false, error: "No se pudieron calibrar las horquillas con la media NBA." });
  }
});
app.get("/api/admin/editorial-config", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const config = await loadEditorialConfig(true);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      config,
      defaults: DEFAULT_EDITORIAL_CONFIG_VALUES,
      storage: getEditorialStorageInfo(),
      previewBlock: {
        game: buildEditorialDirectivesPromptBlock(config, "game"),
        daily: buildEditorialDirectivesPromptBlock(config, "daily"),
      },
    });
  } catch (err) {
    console.error("Error in GET /api/admin/editorial-config:", err);
    res.status(500).json({ ok: false, error: "No se pudo cargar la configuración editorial." });
  }
});
app.put("/api/admin/editorial-config", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: editorialConfigBodySchema }), async (req, res) => {
  try {
    const { body } = getValidated(req);
    const { invalidateCacheOnSave, ...values } = body;
    let updated = await saveEditorialConfig(values, { invalidateCache: false });
    let cachePurgeResult = null;
    if (invalidateCacheOnSave) {
      cachePurgeResult = await scoutingEngine.purgeNarrativeCache({ scope: "all" });
      updated = await loadEditorialConfig(true);
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      config: updated,
      defaults: DEFAULT_EDITORIAL_CONFIG_VALUES,
      storage: getEditorialStorageInfo(),
      cachePurgeResult,
      previewBlock: {
        game: buildEditorialDirectivesPromptBlock(updated, "game"),
        daily: buildEditorialDirectivesPromptBlock(updated, "daily"),
      },
    });
  } catch (err) {
    console.error("Error in PUT /api/admin/editorial-config:", err);
    res.status(500).json({ ok: false, error: "No se pudo guardar la configuración editorial." });
  }
});
app.post("/api/admin/editorial-config/reset-defaults", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const restored = await resetEditorialConfigToDefaults({ invalidateCache: false });
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      config: restored,
      defaults: DEFAULT_EDITORIAL_CONFIG_VALUES,
      storage: getEditorialStorageInfo(),
      previewBlock: {
        game: buildEditorialDirectivesPromptBlock(restored, "game"),
        daily: buildEditorialDirectivesPromptBlock(restored, "daily"),
      },
    });
  } catch (err) {
    console.error("Error in POST /api/admin/editorial-config/reset-defaults:", err);
    res.status(500).json({ ok: false, error: "No se pudo restablecer el perfil editorial por defecto." });
  }
});
app.get("/api/admin/archive/overview", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const { availableDates, latestCompletedDate, incompleteLiveDates } = await getAvailableGameDayDates(false);
    const overview = await buildArchiveOverviewPayload(availableDates, {
      latestCompletedDateOverride: latestCompletedDate,
      inProgressDates: incompleteLiveDates,
    });
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, ...overview });
  } catch (err) {
    console.error("Error in GET /api/admin/archive/overview:", err);
    res.status(500).json({ ok: false, error: "No se pudo cargar el inventario del archivo histórico." });
  }
});
app.get("/api/admin/archive/health", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const { availableDates, latestCompletedDate, incompleteLiveDates } = await getAvailableGameDayDates(false);
    const health = await verifyArchiveHealth(availableDates, {
      checkRedisLive: true,
      verifyDiskGzip: true,
      latestCompletedDateOverride: latestCompletedDate,
      inProgressDates: incompleteLiveDates,
    });
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, health });
  } catch (err) {
    console.error("Error in GET /api/admin/archive/health:", err);
    res.status(500).json({ ok: false, error: "No se pudo comprobar la salud del archivo histórico." });
  }
});
app.put("/api/admin/archive/config", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema, body: archiveConfigBodySchema }), async (req, res) => {
  try {
    const { body } = getValidated(req);
    const config = await saveArchiveConfig(body);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      config,
      defaults: DEFAULT_ARCHIVE_CONFIG_VALUES,
      storage: getArchiveStorageInfo(),
    });
  } catch (err) {
    console.error("Error in PUT /api/admin/archive/config:", err);
    res.status(500).json({ ok: false, error: "No se pudo guardar la configuración de consolidación histórica." });
  }
});
app.post("/api/admin/archive/config/reset-defaults", requireAdminCsrfProtection, requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const config = await resetArchiveConfigToDefaults();
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      config,
      defaults: DEFAULT_ARCHIVE_CONFIG_VALUES,
      storage: getArchiveStorageInfo(),
    });
  } catch (err) {
    console.error("Error in POST /api/admin/archive/config/reset-defaults:", err);
    res.status(500).json({ ok: false, error: "No se pudo restablecer la configuración del archivo histórico." });
  }
});
app.post("/api/admin/archive/consolidate", requireAdminCsrfProtection, requireAdminAuth, adminHeavyActionLimiter, validateRequest({ query: emptyQuerySchema, body: archiveConsolidateBodySchema }), async (req, res) => {
  const startedAt = Date.now();
  const { body } = getValidated(req);
  try {
    const result = await consolidateOrSealGameDayDate(
      body.date,
      {
        getGameDayPayload,
        getGameDayAlertsPayload,
        buildGameOfficialReportData: (eventId, force) => scoutingEngine.buildGameOfficialReportData(eventId, force),
        buildGameNarrativePayload: (eventId, force, opts) => scoutingEngine.buildGameNarrativePayload(eventId, force, opts),
        buildGameDayChroniclePayload: (targetDate, force) => scoutingEngine.buildGameDayChroniclePayload(targetDate, force),
      },
      {
        mode: body.mode,
        includeDailyChronicle: body.includeDailyChronicle,
        includeGameChronicles: body.includeGameChronicles,
        forceRegenerateChronicles: body.forceRegenerateChronicles,
        preserveChroniclesOnSeal: body.preserveChroniclesOnSeal,
        skipExternalRefresh: body.skipExternalRefresh,
        interGameDelayMs: body.includeGameChronicles === false ? 0 : 350,
      }
    );
    const isStatsOnlyRun =
      body.includeDailyChronicle === false && body.includeGameChronicles === false;
    void recordArchiveRunLog({
      source: "admin_manual",
      status: result.errors.length > 0 ? "warning" : "ok",
      summary: `Admin (${body.mode}${isStatsOnlyRun ? " · solo stats" : ""}) ${result.date}: ${result.boxscoresSaved}/${result.gamesCount} actas, ${result.gameChroniclesGenerated + result.gameChroniclesPreserved}/${result.gamesCount} crónicas.`,
      datesProcessed: [result.date],
      errors: result.errors,
      durationMs: result.durationMs,
    }).catch(() => {});
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "No se pudo consolidar o sellar la jornada solicitada.";
    void recordArchiveRunLog({
      source: "admin_manual",
      status: "error",
      summary: `Error en Admin (${body.mode}) para ${body.date}: ${msg}`,
      datesProcessed: [body.date],
      errors: [msg],
      durationMs: Date.now() - startedAt,
    }).catch(() => {});
    console.error("Error in POST /api/admin/archive/consolidate:", err);
    res.status(500).json({ ok: false, error: "No se pudo consolidar o sellar la jornada solicitada." });
  }
});
app.post("/api/admin/chronicles/purge-cache", requireAdminCsrfProtection, requireAdminAuth, adminHeavyActionLimiter, validateRequest({ query: emptyQuerySchema, body: purgeChronicleCacheBodySchema }), async (req, res) => {
  try {
    const { body } = getValidated(req);
    if (body.scope === "date" && !body.date) {
      res.status(400).json({ ok: false, error: "Debes indicar una fecha (AAAA-MM-DD) para purgar una jornada concreta." });
      return;
    }
    if (body.scope === "game" && !body.eventId) {
      res.status(400).json({ ok: false, error: "Debes indicar el ID de partido (eventId) para purgar una crónica concreta." });
      return;
    }
    const result = await scoutingEngine.purgeNarrativeCache(body);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error("Error in POST /api/admin/chronicles/purge-cache:", err);
    res.status(500).json({ ok: false, error: "No se pudo purgar la caché de crónicas." });
  }
});
app.get("/api/nba/notifications", validateRequest({ query: refreshOnlyQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    res.setHeader("Cache-Control", "no-store");
    const payload = await getMilestoneNotificationsPayload(Boolean(query.refresh));
    res.json(payload);
  } catch (err) {
    console.error("Error in GET /api/nba/notifications:", err);
    res.status(500).json({ error: "No se pudieron cargar las alertas de hitos." });
  }
});
app.get("/api/nba/inspector-kpi-defaults", validateRequest({ query: emptyQuerySchema }), (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, config: getInspectorKpiDefaultsConfig() });
});
app.get("/api/nba/bootstrap", validateRequest({ query: bootstrapQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    const { seasonMode: season, refresh, wire } = query;
    const isClosedHistorical = season === "2026" || season === "2025" || season === "2024";
    const cacheControl = refresh
      ? "no-store"
      : isClosedHistorical
      ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
      : "public, max-age=60, s-maxage=180, stale-while-revalidate=900";
    if (wire === "legacy") {
      res.setHeader("Cache-Control", cacheControl);
      const legacyPayload = await getBootstrapPayload(season, refresh);
      res.json(legacyPayload);
      return;
    }
    const buffers = await getBootstrapWireBuffers(season, refresh);
    sendPreserializedJsonBuffers(req, res, buffers, cacheControl);
  } catch (err) {
    console.error("Error in /api/nba/bootstrap:", err);
    res.status(500).json({ error: "Error al cargar datos NBA." });
  }
});
app.get("/api/nba/search", validateRequest({ query: searchQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    res.setHeader("Cache-Control", "public, max-age=300, s-maxage=1800, stale-while-revalidate=86400");
    const results = await searchLeaguePlayers(query.q);
    res.json({ results });
  } catch (err) {
    console.error("Error in /api/nba/search:", err);
    res.status(500).json({ error: "Error en búsqueda NBA." });
  }
});
app.get("/api/nba/player/:playerId", validateRequest({ params: playerParamsSchema, query: playerSummaryQuerySchema }), async (req, res) => {
  try {
    const { params, query } = getValidated(req);
    const isClosedHistorical = query.seasonMode === "2026" || query.seasonMode === "2025" || query.seasonMode === "2024";
    res.setHeader(
      "Cache-Control",
      isClosedHistorical
        ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
        : "public, max-age=120, s-maxage=600, stale-while-revalidate=3600"
    );
    const player = await getSinglePlayerSummary(params.playerId, query.seasonMode);
    if (!player) {
      res.status(404).json({ error: "Jugador no encontrado." });
      return;
    }
    res.json({ player });
  } catch (err) {
    console.error("Error in /api/nba/player/:playerId:", err);
    res.status(500).json({ error: "Error al consultar jugador." });
  }
});
app.get("/api/nba/player/:playerId/inspector", validateRequest({ params: playerParamsSchema, query: emptyQuerySchema }), async (req, res) => {
  try {
    const { params } = getValidated(req);
    res.setHeader("Cache-Control", "public, max-age=120, s-maxage=600, stale-while-revalidate=3600");
    const dossier = await getPlayerInspectorDossier(params.playerId);
    if (!dossier) {
      res.status(404).json({ error: "Jugador no encontrado." });
      return;
    }
    res.json(dossier);
  } catch (err) {
    console.error("Error in /api/nba/player/:playerId/inspector:", err);
    res.status(500).json({ error: "Error al cargar ficha completa del jugador." });
  }
});
app.get("/api/nba/team/:teamId/roster", validateRequest({ params: teamParamsSchema, query: emptyQuerySchema }), async (req, res) => {
  try {
    const { params } = getValidated(req);
    res.setHeader("Cache-Control", "public, max-age=300, s-maxage=1800, stale-while-revalidate=86400");
    const roster = await getTeamRoster(params.teamId);
    res.json({ roster });
  } catch (err) {
    console.error("Error in /api/nba/team/:teamId/roster:", err);
    res.status(500).json({ error: "Error al cargar plantilla." });
  }
});
app.get("/api/nba/milestones", validateRequest({ query: refreshOnlyQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    res.setHeader("Cache-Control", query.refresh ? "no-store" : "public, max-age=300, s-maxage=1800, stale-while-revalidate=86400");
    const payload = await getMilestonesPayload(Boolean(query.refresh));
    res.json(payload);
  } catch (err) {
    console.error("Error in /api/nba/milestones:", err);
    res.status(500).json({ error: "Error al calcular hitos." });
  }
});
app.get("/api/nba/awards", validateRequest({ query: awardsQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    const isClosedHistorical = query.season === "2026" || query.season === "2025" || query.season === "2024";
    res.setHeader(
      "Cache-Control",
      query.refresh
        ? "no-store"
        : isClosedHistorical
        ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
        : "public, max-age=300, s-maxage=1800, stale-while-revalidate=86400"
    );
    const payload = await getSeasonAwardsPayload(query.season, Boolean(query.refresh));
    res.json(payload);
  } catch (err) {
    console.error("Error in /api/nba/awards:", err);
    res.status(500).json({ error: "Error al calcular carreras a los premios NBA." });
  }
});
app.get("/api/nba/gameday", validateRequest({ query: gamedayQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    const forceRefresh = Boolean(query.refresh);
    const { availableDates, liveOrScheduledToday, latestCompletedDate } = await getAvailableGameDayDates(forceRefresh);
    const targetDate = (query.date || latestCompletedDate || "").slice(0, 10);
    if (!forceRefresh && targetDate) {
      const archived = await readArchivedGameDay(targetDate);
      if (archived?.gameday) {
        res.setHeader(
          "Cache-Control",
          archived.archiveMeta.status === "sealed"
            ? "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400"
            : "no-store"
        );
        res.json({
          ...archived.gameday,
          availableDates,
          liveOrScheduledToday,
          archiveMeta: archived.archiveMeta,
        });
        return;
      }
    }
    res.setHeader("Cache-Control", "no-store");
    const payload = await getGameDayPayload(query.date, forceRefresh);
    res.json(payload);
  } catch (err) {
    console.error("Error in /api/nba/gameday:", err);
    res.status(500).json({ error: "Error al analizar la jornada NBA." });
  }
});
app.get("/api/nba/gameday/alerts", validateRequest({ query: gamedayQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    const forceRefresh = Boolean(query.refresh);
    const { latestCompletedDate } = await getAvailableGameDayDates(false);
    const targetDate = (query.date || latestCompletedDate || "").slice(0, 10);
    if (!forceRefresh && targetDate) {
      const archived = await readArchivedGameDayAlerts(targetDate);
      if (archived?.alerts) {
        const liveCfg = await loadMilestoneNotificationsConfig(false);
        res.setHeader("Cache-Control", "no-store");
        res.json({
          ...archived.alerts,
          isLatestDate: Boolean(latestCompletedDate && targetDate === latestCompletedDate),
          groupingPolicy: {
            dedupePlayerGame: Boolean(liveCfg?.dedupePlayerGame ?? true),
            noGroupTriggerKeys: Array.isArray(liveCfg?.noGroupTriggerKeys) ? [...liveCfg.noGroupTriggerKeys] : [],
            priorityTriggerKeys: Array.isArray(liveCfg?.priorityTriggerKeys) ? [...liveCfg.priorityTriggerKeys] : [],
            groupingPriorityOrder: sanitizeGroupingPriorityOrder(liveCfg?.groupingPriorityOrder),
          },
          archiveMeta: archived.archiveMeta,
        });
        return;
      }
    }
    res.setHeader("Cache-Control", "no-store");
    const payload = await getGameDayAlertsPayload(query.date, forceRefresh);
    res.json(payload);
  } catch (err) {
    console.error("Error in GET /api/nba/gameday/alerts:", err);
    res.status(500).json({ error: "No se pudieron cargar las alertas e hitos de la jornada." });
  }
});
app.get("/api/nba/gameday/alerts-state", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store");
    const state = await loadReadAlertsState(true);
    res.json({ ok: true, ...state });
  } catch (err) {
    console.error("Error in GET /api/nba/gameday/alerts-state:", err);
    res.status(500).json({ ok: false, error: "No se pudo consultar el estado de alertas revisadas." });
  }
});
app.put("/api/nba/gameday/alerts-state", requireAdminAuth, requireAdminCsrfProtection, validateRequest({ query: emptyQuerySchema, body: gamedayAlertsReadStateBodySchema }), async (req, res) => {
  try {
    const { body } = getValidated(req);
    res.setHeader("Cache-Control", "no-store");
    const state = await updateReadAlertsState(body);
    res.json({ ok: true, ...state });
  } catch (err) {
    console.error("Error in PUT /api/nba/gameday/alerts-state:", err);
    res.status(500).json({ ok: false, error: "No se pudo guardar el estado de alertas revisadas." });
  }
});
app.get("/api/nba/gameday/chronicle", validateRequest({ query: gamedayQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    const forceRefresh = Boolean(query.refresh);
    let cleanReqDate = (query.date || "").slice(0, 10);
    if (!forceRefresh && !cleanReqDate) {
      const { latestCompletedDate } = await getAvailableGameDayDates(false);
      cleanReqDate = (latestCompletedDate || "").slice(0, 10);
    }
    if (!forceRefresh && cleanReqDate) {
      const archived = await readArchivedDailyChronicle(cleanReqDate);
      if (archived?.chronicle && archived.chronicle.engineMode === "gemini_search") {
        res.setHeader(
          "Cache-Control",
          archived.archiveMeta.status === "sealed"
            ? "public, max-age=3600, s-maxage=604800, immutable"
            : "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
        );
        res.json({
          ...archived.chronicle,
          archiveMeta: archived.archiveMeta,
        });
        return;
      }
    }
    const payload = await scoutingEngine.buildGameDayChroniclePayload(query.date, forceRefresh);
    const todayIso = getEasternTodayIso();
    const targetDate = query.date || payload?.date;
    const isPastDate = Boolean(targetDate && targetDate < todayIso);
    const isAi = payload?.engineMode === "gemini_search";
    const isUpcomingOrWaiting = payload?.engineMode === "upcoming_not_played";
    if (isAi && targetDate) {
      void saveOpportunisticDailyChronicle(targetDate, payload).catch(() => {});
    }
    res.setHeader(
      "Cache-Control",
      query.refresh || isUpcomingOrWaiting
        ? "no-store"
        : !isAi
        ? "public, max-age=15, s-maxage=30, must-revalidate"
        : isPastDate
        ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
        : "public, max-age=60, s-maxage=300, stale-while-revalidate=1800"
    );
    res.json(payload);
  } catch (err) {
    console.error("Error in /api/nba/gameday/chronicle:", err);
    res.status(500).json({ error: "Error al generar crónica de la jornada." });
  }
});
app.get("/api/nba/gameday/shotmap", validateRequest({ query: gamedayQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    const forceRefresh = Boolean(query.refresh);
    let targetDate = (query.date || "").slice(0, 10);
    if (!targetDate) {
      const { latestCompletedDate } = await getAvailableGameDayDates(false);
      targetDate = (latestCompletedDate || "").slice(0, 10);
    }
    if (!forceRefresh && targetDate) {
      const archived = await readArchivedDailyShotMap(targetDate);
      if (archived?.dailyShotMap && archived.dailyShotMap.totalShots > 0) {
        res.setHeader(
          "Cache-Control",
          archived.archiveMeta.status === "sealed"
            ? "public, max-age=3600, s-maxage=604800, immutable"
            : "public, max-age=1800, s-maxage=86400, stale-while-revalidate=604800"
        );
        res.json({
          ...archived.dailyShotMap,
          archiveMeta: archived.archiveMeta,
        });
        return;
      }
    }
    const payload = await scoutingEngine.buildGameDayShotMapPayload(targetDate || undefined, forceRefresh);
    const todayIso = getEasternTodayIso();
    const resolvedDate = String(payload?.date || targetDate || "").slice(0, 10);
    const isPastDate = Boolean(resolvedDate && resolvedDate < todayIso);
    if (resolvedDate && payload.totalShots > 0 && payload.gamesWithShotMap > 0) {
      // Persist opportunistically in archive (never touches sealed dailyChronicle/gameday/alerts)
      await saveOpportunisticDailyShotMap(resolvedDate, payload).catch(() => {});
    }
    res.setHeader(
      "Cache-Control",
      forceRefresh
        ? "no-store"
        : isPastDate && payload.totalShots > 0
        ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
        : "public, max-age=60, s-maxage=300, stale-while-revalidate=1800"
    );
    res.json(payload);
  } catch (err) {
    console.error("Error in GET /api/nba/gameday/shotmap:", err);
    res.status(500).json({ error: "Error al calcular el mapa de disparos de la jornada." });
  }
});
app.get("/api/nba/gameday/shotmap", validateRequest({ query: gamedayQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    const forceRefresh = Boolean(query.refresh);
    let targetDate = (query.date || "").slice(0, 10);
    if (!targetDate) {
      const { latestCompletedDate } = await getAvailableGameDayDates(false);
      targetDate = (latestCompletedDate || "").slice(0, 10);
    }
    if (!forceRefresh && targetDate) {
      const archived = await readArchivedDailyShotMap(targetDate);
      if (archived?.dailyShotMap && archived.dailyShotMap.totalShots > 0) {
        res.setHeader(
          "Cache-Control",
          archived.archiveMeta.status === "sealed"
            ? "public, max-age=3600, s-maxage=604800, immutable"
            : "public, max-age=1800, s-maxage=86400, stale-while-revalidate=604800"
        );
        res.json({
          ...archived.dailyShotMap,
          archiveMeta: archived.archiveMeta,
        });
        return;
      }
    }
    const payload = await scoutingEngine.buildGameDayShotMapPayload(targetDate || undefined, forceRefresh);
    const todayIso = getEasternTodayIso();
    const resolvedDate = String(payload?.date || targetDate || "").slice(0, 10);
    const isPastDate = Boolean(resolvedDate && resolvedDate < todayIso);
    if (resolvedDate && payload.totalShots > 0 && payload.gamesWithShotMap > 0) {
      // Persist opportunistically in archive (never touches sealed dailyChronicle/gameday/alerts)
      await saveOpportunisticDailyShotMap(resolvedDate, payload).catch(() => {});
    }
    res.setHeader(
      "Cache-Control",
      forceRefresh
        ? "no-store"
        : isPastDate && payload.totalShots > 0
        ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
        : "public, max-age=60, s-maxage=300, stale-while-revalidate=1800"
    );
    res.json(payload);
  } catch (err) {
    console.error("Error in GET /api/nba/gameday/shotmap:", err);
    res.status(500).json({ error: "Error al calcular el mapa de disparos de la jornada." });
  }
});
app.get("/api/nba/scoreboard", validateRequest({ query: gamedayQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    const clientEtag = req.headers["if-none-match"];
    const delta = await getScoreboardDeltaPayload(query.date, Boolean(query.refresh), clientEtag);
    if (delta.unmodified) {
      res.setHeader("ETag", delta.hash);
      res.setHeader("Cache-Control", "public, max-age=5, s-maxage=10, stale-while-revalidate=30");
      res.status(304).end();
      return;
    }
    res.setHeader("ETag", delta.hash);
    const deltaBuffers = (delta as any).buffers;
    if (deltaBuffers) {
      sendPreserializedJsonBuffers(req, res, deltaBuffers, "public, max-age=5, s-maxage=10, stale-while-revalidate=30");
    } else {
      res.json(delta);
    }
  } catch (err) {
    console.error("Error in /api/nba/scoreboard:", err);
    res.status(500).json({ error: "Error al obtener marcador delta." });
  }
});
app.get("/api/nba/game/:eventId/boxscore", validateRequest({ params: gameEventParamsSchema, query: refreshOnlyQuerySchema }), async (req, res) => {
  try {
    const { params, query } = getValidated(req);
    const forceRefresh = Boolean(query.refresh);
    if (!forceRefresh) {
      const archived = await readArchivedGameBoxscore(params.eventId);
      if (archived?.boxscore && archived.boxscore.pbpHighlights?.closingLineupVersion === 2) {
        res.setHeader(
          "Cache-Control",
          archived.archiveMeta.status === "sealed"
            ? "public, max-age=3600, s-maxage=604800, immutable"
            : "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
        );
        res.json({
          ...archived.boxscore,
          archiveMeta: archived.archiveMeta,
        });
        return;
      }
    }
    const report = await scoutingEngine.buildGameOfficialReportData(params.eventId, forceRefresh);
    const isFinal = report?.status === "final" || report?.gameStatus === 3 || Boolean(report?.isFinal);
    res.setHeader(
      "Cache-Control",
      query.refresh
        ? "no-store"
        : isFinal
        ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
        : "public, max-age=15, s-maxage=30, stale-while-revalidate=120"
    );
    res.json(report);
  } catch (err) {
    console.error("Error in /api/nba/game/:eventId/boxscore:", err);
    res.status(500).json({ error: "Error al cargar acta oficial del partido." });
  }
});
app.get("/api/nba/game/:eventId/shotmap", validateRequest({ params: gameEventParamsSchema, query: refreshOnlyQuerySchema }), async (req, res) => {
  try {
    const { params, query } = getValidated(req);
    const forceRefresh = Boolean(query.refresh);
    if (!forceRefresh) {
      const archived = await readArchivedGameShotMap(params.eventId);
      if (archived?.shotMap && archived.shotMap.totalShots > 0) {
        res.setHeader(
          "Cache-Control",
          archived.archiveMeta.status === "sealed"
            ? "public, max-age=3600, s-maxage=604800, immutable"
            : "public, max-age=1800, s-maxage=86400, stale-while-revalidate=604800"
        );
        res.json({
          ...archived.shotMap,
          archiveMeta: archived.archiveMeta,
        });
        return;
      }
    }
    const payload = await scoutingEngine.buildGameShotMapPayload(params.eventId, forceRefresh);
    const todayIso = getEasternTodayIso();
    const isPastGame = Boolean(payload?.gameDate && payload.gameDate < todayIso);
    if (payload.totalShots > 0 && payload.gameDate && isPastGame) {
      void saveOpportunisticGameShotMap(params.eventId, payload, payload.gameDate).catch(() => {});
    }
    res.setHeader(
      "Cache-Control",
      forceRefresh
        ? "no-store"
        : isPastGame && payload.totalShots > 0
        ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
        : "public, max-age=30, s-maxage=120, stale-while-revalidate=600"
    );
    res.json(payload);
  } catch (err) {
    console.error("Error in GET /api/nba/game/:eventId/shotmap:", err);
    res.status(500).json({ error: "Error al cargar el mapa de disparos del partido." });
  }
});
app.get("/api/nba/game/:eventId/shotmap", validateRequest({ params: gameEventParamsSchema, query: refreshOnlyQuerySchema }), async (req, res) => {
  try {
    const { params, query } = getValidated(req);
    const forceRefresh = Boolean(query.refresh);
    if (!forceRefresh) {
      const archived = await readArchivedGameShotMap(params.eventId);
      if (archived?.shotMap && archived.shotMap.totalShots > 0) {
        res.setHeader(
          "Cache-Control",
          archived.archiveMeta.status === "sealed"
            ? "public, max-age=3600, s-maxage=604800, immutable"
            : "public, max-age=1800, s-maxage=86400, stale-while-revalidate=604800"
        );
        res.json({
          ...archived.shotMap,
          archiveMeta: archived.archiveMeta,
        });
        return;
      }
    }
    const payload = await scoutingEngine.buildGameShotMapPayload(params.eventId, forceRefresh);
    const todayIso = getEasternTodayIso();
    const isPastGame = Boolean(payload?.gameDate && payload.gameDate < todayIso);
    if (payload.totalShots > 0 && payload.gameDate && isPastGame) {
      void saveOpportunisticGameShotMap(params.eventId, payload, payload.gameDate).catch(() => {});
    }
    res.setHeader(
      "Cache-Control",
      forceRefresh
        ? "no-store"
        : isPastGame && payload.totalShots > 0
        ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
        : "public, max-age=30, s-maxage=120, stale-while-revalidate=600"
    );
    res.json(payload);
  } catch (err) {
    console.error("Error in GET /api/nba/game/:eventId/shotmap:", err);
    res.status(500).json({ error: "Error al cargar el mapa de disparos del partido." });
  }
});
app.get("/api/nba/game/:eventId/narrative", validateRequest({ params: gameEventParamsSchema, query: refreshOnlyQuerySchema }), async (req, res) => {
  try {
    const { params, query } = getValidated(req);
    const forceRefresh = Boolean(query.refresh);
    if (!forceRefresh) {
      const archived = await readArchivedGameNarrative(params.eventId);
      if (archived?.narrative && archived.narrative.engineMode === "gemini_search") {
        let finalNarrative = archived.narrative;
        if (
          finalNarrative.tacticalProfile &&
          finalNarrative.tacticalProfile.closingLineupVersion !== 2
        ) {
          try {
            const freshBox = await scoutingEngine.buildGameOfficialReportData(params.eventId, false);
            const pbpAway = Array.isArray(freshBox?.pbpHighlights?.closingLineupAway)
              ? freshBox.pbpHighlights.closingLineupAway
              : [];
            const pbpHome = Array.isArray(freshBox?.pbpHighlights?.closingLineupHome)
              ? freshBox.pbpHighlights.closingLineupHome
              : [];
            finalNarrative = {
              ...finalNarrative,
              tacticalProfile: {
                ...finalNarrative.tacticalProfile,
                closingLineupAway:
                  pbpAway.length >= 3
                    ? pbpAway.slice(0, 5)
                    : finalNarrative.tacticalProfile.closingLineupAway,
                closingLineupHome:
                  pbpHome.length >= 3
                    ? pbpHome.slice(0, 5)
                    : finalNarrative.tacticalProfile.closingLineupHome,
                closingLineupVersion: 2,
              },
            };
            void saveOpportunisticGameNarrative(
              params.eventId,
              finalNarrative,
              freshBox?.date || undefined
            ).catch(() => {});
          } catch {
            // Keep archived tacticalProfile if live boxscore lookup temporarily fails
          }
        }
        res.setHeader(
          "Cache-Control",
          archived.archiveMeta.status === "sealed"
            ? "public, max-age=3600, s-maxage=604800, immutable"
            : "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
        );
        res.json({
          ...finalNarrative,
          archiveMeta: archived.archiveMeta,
        });
        return;
      }
    }
    const archivedBox = !forceRefresh
      ? await readArchivedGameBoxscore(params.eventId)
      : null;
    const preloadedBoxscore =
      archivedBox?.boxscore && archivedBox.boxscore.pbpHighlights?.closingLineupVersion === 2
        ? archivedBox.boxscore
        : undefined;
    const narrative = await scoutingEngine.buildGameNarrativePayload(
      params.eventId,
      forceRefresh,
      { preloadedReport: preloadedBoxscore }
    );
    const isFinal = narrative?.isFinal || Boolean(narrative?.report?.isFinal) || Boolean(preloadedBoxscore?.isFinal);
    const isAi = narrative?.engineMode === "gemini_search";
    if (isAi) {
      void saveOpportunisticGameNarrative(
        params.eventId,
        narrative,
        preloadedBoxscore?.date || undefined
      ).catch(() => {});
    }
    res.setHeader(
      "Cache-Control",
      query.refresh
        ? "no-store"
        : !isAi
        ? "public, max-age=15, s-maxage=30, must-revalidate"
        : isFinal
        ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
        : "public, max-age=60, s-maxage=300, stale-while-revalidate=1800"
    );
    res.json(narrative);
  } catch (err) {
    const cleanErr = String(err instanceof Error ? err.message : err || "").replace(/[\{\}\"\:]/g, " ").slice(0, 100);
    console.info(`[RadarNBA API] Respuesta determinista para crónica -> ${cleanErr}`);
    try {
      const { params } = getValidated(req);
      const archivedFallbackBox = await readArchivedGameBoxscore(params.eventId).catch(() => null);
      const report =
        archivedFallbackBox?.boxscore ||
        (await scoutingEngine.buildGameOfficialReportData(params.eventId, false));
      const fallback = scoutingEngine.buildDeterministicGameNarrative(report);
      res.setHeader("Cache-Control", "public, max-age=15, s-maxage=30, must-revalidate");
      res.json(fallback);
    } catch (innerErr) {
      const cleanInner = String(innerErr instanceof Error ? innerErr.message : innerErr || "").replace(/[\{\}\"\:]/g, " ").slice(0, 100);
      console.warn(`[RadarNBA API] Fallback de crónica secundario -> ${cleanInner}`);
      res.status(500).json({ error: "Error al redactar crónica del partido." });
    }
  }
});
app.get(["/api/nba/fantasy/context", "/api/nba/fantasy/espn"], validateRequest({ query: refreshOnlyQuerySchema }), async (req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store");
    const { query } = getValidated(req);
    const payload = await getFantasyEspnSyncPayload(Boolean(query.refresh));
    res.json(payload);
  } catch (err) {
    console.error("Error in /api/nba/fantasy/context:", err);
    res.status(500).json({ error: "Error al cargar calendario y partes NBA para Fantasy." });
  }
});
app.get("/api/nba/fantasy/manual-state", requireAdminAuth, validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store");
    const state = await readManualFantasyState();
    const backendInfo = getFantasyStorageBackendInfo();
    res.json({ state, ...backendInfo });
  } catch (err) {
    console.error("Error reading manual fantasy state:", err);
    res.status(500).json({ error: "Error al leer estado guardado de la liga Fantasy." });
  }
});
app.put("/api/nba/fantasy/manual-state", requireAdminAuth, requireAdminCsrfProtection, validateRequest({ query: emptyQuerySchema, body: manualFantasyStateBodySchema }), async (req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store");
    const { body } = getValidated(req);
    const saved = await writeManualFantasyState(body);
    if (!saved) {
      res.status(400).json({ error: "Formato de datos de liga Fantasy no v\xE1lido." });
      return;
    }
    const backendInfo = getFantasyStorageBackendInfo();
    res.json({ ok: true, state: saved, ...backendInfo });
  } catch (err) {
    console.error("Error saving manual fantasy state:", err);
    res.status(500).json({ error: "Error al guardar permanentemente la liga Fantasy." });
  }
});

app.get("/api/nba/advanced/teams", validateRequest({ query: advancedLeagueQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    res.setHeader(
      "Cache-Control",
      query.refresh ? "no-store" : "public, max-age=300, s-maxage=1800, stale-while-revalidate=86400"
    );
    let payload;
    if (query.category === "zones") payload = await getLeagueShotZonesAdvanced(query.season, "team", Boolean(query.refresh));
    else if (query.category === "clutch") payload = await getLeagueClutchAdvanced(query.season, "team", Boolean(query.refresh));
    else if (query.category === "defense_hustle") payload = await getLeagueDefenseHustleAdvanced(query.season, "team", Boolean(query.refresh));
    else if (query.category === "tracking") payload = await getLeagueTrackingAdvanced(query.season, "team", Boolean(query.refresh));
    else if (query.category === "playtypes") payload = await getLeaguePlaytypesAdvanced(query.season, "team", Boolean(query.refresh));
    else if (query.category === "scoring") payload = await getLeagueScoringSplitsAdvanced(query.season, "team", Boolean(query.refresh));
    else if (query.category === "four_factors") payload = await getLeagueFourFactorsAdvanced(query.season, "team", Boolean(query.refresh));
    else if (query.category === "violations") payload = await getLeagueViolationsAdvanced(query.season, "team", Boolean(query.refresh));
    else payload = await getLeagueShotZonesAdvanced(query.season, "team", Boolean(query.refresh));
    res.json(payload);
  } catch (err) {
    console.error("Error in /api/nba/advanced/teams:", err);
    res.status(500).json({ error: "Error al cargar estadísticas avanzadas de equipos." });
  }
});

app.get("/api/nba/advanced/players", validateRequest({ query: advancedLeagueQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    res.setHeader(
      "Cache-Control",
      query.refresh ? "no-store" : "public, max-age=300, s-maxage=1800, stale-while-revalidate=86400"
    );
    let payload;
    if (query.category === "zones") payload = await getLeagueShotZonesAdvanced(query.season, "player", Boolean(query.refresh));
    else if (query.category === "clutch") payload = await getLeagueClutchAdvanced(query.season, "player", Boolean(query.refresh));
    else if (query.category === "defense_hustle") payload = await getLeagueDefenseHustleAdvanced(query.season, "player", Boolean(query.refresh));
    else if (query.category === "tracking") payload = await getLeagueTrackingAdvanced(query.season, "player", Boolean(query.refresh));
    else if (query.category === "playtypes") payload = await getLeaguePlaytypesAdvanced(query.season, "player", Boolean(query.refresh));
    else if (query.category === "scoring") payload = await getLeagueScoringSplitsAdvanced(query.season, "player", Boolean(query.refresh));
    else if (query.category === "four_factors") payload = await getLeagueFourFactorsAdvanced(query.season, "player", Boolean(query.refresh));
    else if (query.category === "violations") payload = await getLeagueViolationsAdvanced(query.season, "player", Boolean(query.refresh));
    else payload = await getLeagueShotZonesAdvanced(query.season, "player", Boolean(query.refresh));
    res.json(payload);
  } catch (err) {
    console.error("Error in /api/nba/advanced/players:", err);
    res.status(500).json({ error: "Error al cargar estadísticas avanzadas de jugadores." });
  }
});

app.get("/api/nba/advanced/lineups", validateRequest({ query: advancedLineupsQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    res.setHeader(
      "Cache-Control",
      query.refresh ? "no-store" : "public, max-age=300, s-maxage=1800, stale-while-revalidate=86400"
    );
    const payload = await getLeagueLineups(query.season, query.group as any, query.teamId, Boolean(query.refresh));
    res.json(payload);
  } catch (err) {
    console.error("Error in /api/nba/advanced/lineups:", err);
    res.status(500).json({ error: "Error al cargar quintetos y alineaciones." });
  }
});

app.get("/api/nba/advanced/team/:teamId", validateRequest({ params: teamParamsSchema, query: advancedEntityQuerySchema }), async (req, res) => {
  try {
    const { params, query } = getValidated(req);
    res.setHeader(
      "Cache-Control",
      query.refresh ? "no-store" : "public, max-age=300, s-maxage=1800, stale-while-revalidate=86400"
    );
    const dossier = await getTeamAdvancedDossier(params.teamId, query.season, Boolean(query.refresh));
    res.json(dossier);
  } catch (err) {
    console.error("Error in /api/nba/advanced/team/:teamId:", err);
    res.status(500).json({ error: "Error al cargar dossier avanzado de equipo." });
  }
});

app.get("/api/nba/advanced/player/:playerId", validateRequest({ params: playerParamsSchema, query: advancedEntityQuerySchema }), async (req, res) => {
  try {
    const { params, query } = getValidated(req);
    res.setHeader(
      "Cache-Control",
      query.refresh ? "no-store" : "public, max-age=300, s-maxage=1800, stale-while-revalidate=86400"
    );
    const dossier = await getPlayerAdvancedDossier(params.playerId, query.teamId, query.season, Boolean(query.refresh));
    res.json(dossier);
  } catch (err) {
    console.error("Error in /api/nba/advanced/player/:playerId:", err);
    res.status(500).json({ error: "Error al cargar dossier avanzado de jugador." });
  }
});

app.get("/api/nba/advanced/heroic-shots", validateRequest({ query: advancedHeroicShotsQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    res.setHeader(
      "Cache-Control",
      query.refresh ? "no-store" : "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400"
    );
    const payload = await getLeagueHeroicShots(query.season, Boolean(query.refresh));
    res.json(payload);
  } catch (err) {
    console.error("Error in /api/nba/advanced/heroic-shots:", err);
    res.status(500).json({ error: "Error al cargar buzzer beaters y game winners." });
  }
});

app.get("/api/nba/history/player/:playerId", validateRequest({ params: playerParamsSchema, query: emptyQuerySchema }), async (req, res) => {
  try {
    const { params } = getValidated(req);
    const profile = await getPlayerCareerHistoryPayload(params.playerId);
    if (!profile) {
      res.status(404).json({ error: "No se encontró historial de carrera para este jugador." });
      return;
    }
    res.setHeader("Cache-Control", "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400");
    res.json(profile);
  } catch (err) {
    console.error("Error in /api/nba/history/player/:playerId:", err);
    res.status(500).json({ error: "Error al cargar trayectoria histórica del jugador." });
  }
});

app.get("/api/nba/history/team/:teamId", validateRequest({ params: teamParamsSchema, query: emptyQuerySchema }), async (req, res) => {
  try {
    const { params } = getValidated(req);
    const history = await getTeamCareerHistoryPayload(params.teamId);
    if (!history) {
      res.status(404).json({ error: "No se encontró historial de franquicia para este equipo." });
      return;
    }
    res.setHeader("Cache-Control", "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400");
    res.json(history);
  } catch (err) {
    console.error("Error in /api/nba/history/team/:teamId:", err);
    res.status(500).json({ error: "Error al cargar historial de franquicia NBA." });
  }
});

app.get("/api/nba/history/leaders", validateRequest({ query: historyLeadersQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    const payload = await getCareerLeadersPayload(query.scope);
    res.setHeader("Cache-Control", "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400");
    res.json(payload);
  } catch (err) {
    console.error("Error in /api/nba/history/leaders:", err);
    res.status(500).json({ error: "Error al cargar líderes históricos de carrera." });
  }
});

app.get("/api/nba/history/career-pace", validateRequest({ query: emptyQuerySchema }), async (_req, res) => {
  try {
    const payload = await getCareerHighPacePayload();
    res.setHeader("Cache-Control", "no-store");
    res.json(payload);
  } catch (err) {
    console.error("Error in /api/nba/history/career-pace:", err);
    res.status(500).json({ error: "Error al cargar radar de ritmo de Career High." });
  }
});

app.get("/api/nba/analytics/zero-cost", nbaApiRateLimiter, validateRequest({ query: refreshOnlyQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    res.setHeader(
      "Cache-Control",
      query.refresh ? "no-store" : "public, max-age=300, s-maxage=900, stale-while-revalidate=3600"
    );
    const payload = await getZeroCostAnalyticsPayload(Boolean(query.refresh));
    res.json(payload);
  } catch (err) {
    console.error("Error in /api/nba/analytics/zero-cost:", err);
    res.status(500).json({ error: "Error al calcular la central de métricas avanzadas de coste cero." });
  }
});

app.get("/api/nba/injuries", validateRequest({ query: refreshOnlyQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    res.setHeader(
      "Cache-Control",
      query.refresh ? "no-store" : "public, max-age=180, s-maxage=600, stale-while-revalidate=1800"
    );
    const payload = await getInjuriesReportPayload(Boolean(query.refresh));
    res.json(payload);
  } catch (err) {
    console.error("Error in /api/nba/injuries:", err);
    res.status(500).json({ error: "Error al cargar el parte oficial de lesiones y rotaciones." });
  }
});

app.get("/api/nba/contracts", validateRequest({ query: refreshOnlyQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    res.setHeader(
      "Cache-Control",
      query.refresh ? "no-store" : "public, max-age=300, s-maxage=1800, stale-while-revalidate=7200"
    );
    const payload = await getContractsPayload(Boolean(query.refresh));
    res.json(payload);
  } catch (err) {
    console.error("Error in /api/nba/contracts:", err);
    res.status(500).json({ error: "Error al cargar las nóminas y contratos NBA." });
  }
});

app.get("/api/nba/trade-exceptions", nbaApiRateLimiter, validateRequest({ query: refreshOnlyQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    res.setHeader(
      "Cache-Control",
      query.refresh ? "no-store" : "public, max-age=300, s-maxage=1800, stale-while-revalidate=7200"
    );
    const contractsPayload = await getContractsPayload(Boolean(query.refresh));
    res.json(buildLeagueTradeExceptionsPayload(contractsPayload));
  } catch (err) {
    console.error("Error in /api/nba/trade-exceptions:", err);
    res.status(500).json({ error: "Error al cargar el inventario de Trade Exceptions NBA." });
  }
});

app.get("/api/nba/draft/history", nbaApiRateLimiter, validateRequest({ query: refreshOnlyQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    res.setHeader(
      "Cache-Control",
      query.refresh ? "no-store" : "public, max-age=600, s-maxage=3600, stale-while-revalidate=14400"
    );
    const payload = await getDraftHistoryPayload(Boolean(query.refresh));
    res.json(payload);
  } catch (err) {
    console.error("Error in /api/nba/draft/history:", err);
    res.status(500).json({ error: "Error al cargar el archivo histórico del Draft NBA." });
  }
});

app.get("/api/nba/draft/future-picks", nbaApiRateLimiter, validateRequest({ query: refreshOnlyQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    res.setHeader(
      "Cache-Control",
      query.refresh ? "no-store" : "public, max-age=600, s-maxage=3600, stale-while-revalidate=14400"
    );
    const payload = await getFutureDraftPicksPayload(Boolean(query.refresh));
    res.json(payload);
  } catch (err) {
    console.error("Error in /api/nba/draft/future-picks:", err);
    res.status(500).json({ error: "Error al cargar el inventario de rondas futuras del Draft NBA." });
  }
});

app.get("/api/nba/transactions", nbaApiRateLimiter, validateRequest({ query: refreshOnlyQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    res.setHeader(
      "Cache-Control",
      query.refresh ? "no-store" : "public, max-age=300, s-maxage=900, stale-while-revalidate=86400"
    );
    const payload = await getLeagueTransactionsPayload(Boolean(query.refresh));
    res.json(payload);
  } catch (err) {
    console.error("Error in /api/nba/transactions:", err);
    res.status(500).json({ error: "Error al cargar el Centro de Fichajes y Traspasos NBA." });
  }
});

app.get("/api/nba/news", nbaApiRateLimiter, validateRequest({ query: refreshOnlyQuerySchema }), async (req, res) => {
  try {
    const { query } = getValidated(req);
    res.setHeader(
      "Cache-Control",
      query.refresh ? "no-store" : "public, max-age=180, s-maxage=600, stale-while-revalidate=3600"
    );
    const payload = await getLeagueNewsPayload(Boolean(query.refresh));
    res.json(payload);
  } catch (err) {
    console.error("Error in /api/nba/news:", err);
    res.status(500).json({ error: "Error al cargar la Central de Noticias NBA." });
  }
});

app.post("/api/nba/news/summarize", nbaApiRateLimiter, validateRequest({ query: emptyQuerySchema, body: newsSummarizeBodySchema }), async (req, res) => {
  try {
    const { body } = getValidated(req);
    res.setHeader("Cache-Control", "private, max-age=300");
    const result = await summarizeNewsItemOnDemand(body);
    res.json(result);
  } catch (err) {
    console.error("Error in POST /api/nba/news/summarize:", err);
    res.status(500).json({ ok: false, error: "No se pudo generar el resumen en español de la noticia." });
  }
});

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Ruta de API no encontrada.", code: "API_ROUTE_NOT_FOUND" });
});
app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (String(req.url || "").startsWith("/api")) {
    console.error("[RadarNBA API Unhandled Error]:", err);
    res.status(500).json({ error: "Error interno del servidor de estadísticas.", code: "INTERNAL_API_ERROR" });
    return;
  }
  next(err);
});
var apiApp_default = app;
export {
  app,
  scoutingEngine,
  apiApp_default as default
};
