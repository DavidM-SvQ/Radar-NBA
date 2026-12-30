import { z } from "zod";
import type { NextFunction, Request, Response } from "express";

function stripControlChars(raw: string): string {
  return raw.replace(/[\x00-\x1F\x7F]+/g, " ").trim();
}
const FORBIDDEN_PROTOTYPE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const safeEntityIdSchema = z.string({ error: "Identificador requerido." }).trim().min(1, "El identificador no puede estar vac\xEDo.").max(48, "Identificador demasiado largo (m\xE1x. 48 caracteres).").regex(/^[a-zA-Z0-9:_-]+$/, 'Formato de identificador no v\xE1lido (solo letras, n\xFAmeros, ":", "_" o "-").').refine((val) => !val.includes("..") && !FORBIDDEN_PROTOTYPE_KEYS.has(val.toLowerCase()), "Identificador reservado o secuencia no permitida.");
const seasonModeSchema = z.enum(["continuous", "2027", "2026", "2025", "2024"], { error: "Modo de temporada no v\xE1lido (permitidos: continuous, 2027, 2026, 2025, 2024)." });
const booleanQueryFlagSchema = z.enum(["0", "1", "true", "false"], { error: "Par\xE1metro booleano no v\xE1lido (usa 0 o 1)." }).optional().transform((val) => val === "1" || val === "true");
const isoDateSchema = z.string({ error: "Fecha no v\xE1lida." }).trim().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha debe tener formato estricto YYYY-MM-DD.").refine((val) => {
  const [yStr, mStr, dStr] = val.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isInteger(y) || y < 2020 || y > 2035) return false;
  if (!Number.isInteger(m) || m < 1 || m > 12) return false;
  if (!Number.isInteger(d) || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
}, "Fecha fuera de rango o inexistente en el calendario.");
const emptyQuerySchema = z.strictObject({});
const adminAuditLogQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});
const refreshOnlyQuerySchema = z.strictObject({ refresh: booleanQueryFlagSchema });
const awardsQuerySchema = z.strictObject({ season: z.enum(["2027", "2026"], { error: "Temporada de premios no v\xE1lida (permitidos: 2027, 2026)." }).optional().default("2027"), refresh: booleanQueryFlagSchema });
const bootstrapQuerySchema = z.strictObject({ seasonMode: seasonModeSchema.optional(), season: seasonModeSchema.optional(), refresh: booleanQueryFlagSchema, wire: z.enum(["compact", "v2", "legacy"], { error: "Formato wire no v\xE1lido (permitidos: compact, v2, legacy)." }).optional(), full: booleanQueryFlagSchema }).transform((q) => ({ seasonMode: q.seasonMode ?? q.season ?? "continuous", refresh: Boolean(q.refresh), wire: q.wire ?? "compact" }));
const searchQuerySchema = z.strictObject({ q: z.string({ error: "Par\xE1metro de b\xFAsqueda no v\xE1lido." }).max(80, "La b\xFAsqueda no puede superar 80 caracteres.").transform(stripControlChars).refine((s) => !/[<>${}\\]/.test(s), "La b\xFAsqueda contiene caracteres especiales no permitidos.").optional().default("") });
const playerParamsSchema = z.strictObject({ playerId: safeEntityIdSchema });
const playerSummaryQuerySchema = z.strictObject({ seasonMode: seasonModeSchema.optional(), season: seasonModeSchema.optional(), name: z.string().max(80).transform(stripControlChars).optional(), teamAbbr: z.string().max(12).transform(stripControlChars).refine((v) => v === "" || /^[a-zA-Z0-9_-]{1,12}$/.test(v), "Abreviatura de equipo no v\xE1lida.").optional(), position: z.string().max(16).transform(stripControlChars).refine((v) => v === "" || /^[a-zA-Z0-9/_ -]{1,16}$/.test(v), "Posici\xF3n no v\xE1lida.").optional() }).transform((q) => ({ seasonMode: q.seasonMode ?? q.season ?? "continuous", name: q.name, teamAbbr: q.teamAbbr, position: q.position }));
const teamParamsSchema = z.strictObject({ teamId: safeEntityIdSchema });
const gamedayQuerySchema = z.strictObject({ date: z.preprocess((val) => val === "" ? void 0 : val, isoDateSchema.optional()), refresh: booleanQueryFlagSchema });
const gameEventParamsSchema = z.strictObject({ eventId: safeEntityIdSchema });
const adminLoginBodySchema = z.strictObject({ passcode: z.string({ error: "Debes introducir una clave de acceso v\xE1lida." }).trim().min(1, "La clave de acceso no puede estar vac\xEDa.").max(128, "La clave supera la longitud m\xE1xima permitida.") });
const adminSetupBodySchema = z.strictObject({ passcode: z.string({ error: "Debes introducir una clave de acceso v\xE1lida." }).trim().min(8, "La clave inicial debe tener al menos 8 caracteres.").max(128, "La clave supera la longitud m\xE1xima permitida.") });
const adminChangePasscodeBodySchema = z.strictObject({
  currentPasscode: z.string({ error: "Debes introducir tu contrase\xF1a actual." }).trim().min(1, "Introduce tu contrase\xF1a actual.").max(128, "La contrase\xF1a supera la longitud m\xE1xima permitida."),
  newPasscode: z.string({ error: "Debes introducir una nueva contrase\xF1a v\xE1lida." }).trim().min(8, "La nueva contrase\xF1a debe tener al menos 8 caracteres.").max(128, "La nueva contrase\xF1a no puede superar 128 caracteres.")
});
const ADMIN_SECURITY_BOUNDS = { nbaApiLimit: { min: 20, max: 2e3 }, nbaApiWindowMinutes: { min: 1, max: 60 }, nbaRefreshLimit: { min: 2, max: 200 }, nbaRefreshWindowMinutes: { min: 1, max: 60 }, adminBruteForceMaxAttempts: { min: 2, max: 25 }, adminBruteForceWindowMinutes: { min: 1, max: 180 }, adminFloodLimit: { min: 10, max: 500 }, adminFloodWindowMinutes: { min: 1, max: 180 }, adminSessionTtlHours: { min: 1, max: 168 } };
const adminSecurityConfigBodySchema = z.strictObject({ nbaApiLimit: z.coerce.number({ error: "El l\xEDmite de peticiones API debe ser num\xE9rico." }).int("Debe ser un n\xFAmero entero.").min(ADMIN_SECURITY_BOUNDS.nbaApiLimit.min, "M\xEDnimo 20 peticiones.").max(ADMIN_SECURITY_BOUNDS.nbaApiLimit.max, "M\xE1ximo 2000 peticiones."), nbaApiWindowMinutes: z.coerce.number({ error: "La ventana de tiempo API debe ser num\xE9rica." }).int("Debe ser un n\xFAmero entero.").min(ADMIN_SECURITY_BOUNDS.nbaApiWindowMinutes.min, "M\xEDnimo 1 minuto.").max(ADMIN_SECURITY_BOUNDS.nbaApiWindowMinutes.max, "M\xE1ximo 60 minutos."), nbaRefreshLimit: z.coerce.number({ error: "El l\xEDmite de recargas forzadas debe ser num\xE9rico." }).int("Debe ser un n\xFAmero entero.").min(ADMIN_SECURITY_BOUNDS.nbaRefreshLimit.min, "M\xEDnimo 2 recargas.").max(ADMIN_SECURITY_BOUNDS.nbaRefreshLimit.max, "M\xE1ximo 200 recargas."), nbaRefreshWindowMinutes: z.coerce.number({ error: "La ventana de recargas forzadas debe ser num\xE9rica." }).int("Debe ser un n\xFAmero entero.").min(ADMIN_SECURITY_BOUNDS.nbaRefreshWindowMinutes.min, "M\xEDnimo 1 minuto.").max(ADMIN_SECURITY_BOUNDS.nbaRefreshWindowMinutes.max, "M\xE1ximo 60 minutos."), adminBruteForceMaxAttempts: z.coerce.number({ error: "El m\xE1ximo de intentos fallidos debe ser num\xE9rico." }).int("Debe ser un n\xFAmero entero.").min(ADMIN_SECURITY_BOUNDS.adminBruteForceMaxAttempts.min, "M\xEDnimo 2 intentos.").max(ADMIN_SECURITY_BOUNDS.adminBruteForceMaxAttempts.max, "M\xE1ximo 25 intentos."), adminBruteForceWindowMinutes: z.coerce.number({ error: "El tiempo de bloqueo login debe ser num\xE9rico." }).int("Debe ser un n\xFAmero entero.").min(ADMIN_SECURITY_BOUNDS.adminBruteForceWindowMinutes.min, "M\xEDnimo 1 minuto.").max(ADMIN_SECURITY_BOUNDS.adminBruteForceWindowMinutes.max, "M\xE1ximo 180 minutos."), adminFloodLimit: z.coerce.number({ error: "El l\xEDmite de tr\xE1fico admin debe ser num\xE9rico." }).int("Debe ser un n\xFAmero entero.").min(ADMIN_SECURITY_BOUNDS.adminFloodLimit.min, "M\xEDnimo 10 solicitudes.").max(ADMIN_SECURITY_BOUNDS.adminFloodLimit.max, "M\xE1ximo 500 solicitudes."), adminFloodWindowMinutes: z.coerce.number({ error: "La ventana de tr\xE1fico admin debe ser num\xE9rica." }).int("Debe ser un n\xFAmero entero.").min(ADMIN_SECURITY_BOUNDS.adminFloodWindowMinutes.min, "M\xEDnimo 1 minuto.").max(ADMIN_SECURITY_BOUNDS.adminFloodWindowMinutes.max, "M\xE1ximo 180 minutos."), adminSessionTtlHours: z.coerce.number({ error: "La duraci\xF3n de sesi\xF3n debe ser num\xE9rica." }).int("Debe ser un n\xFAmero entero.").min(ADMIN_SECURITY_BOUNDS.adminSessionTtlHours.min, "M\xEDnimo 1 hora.").max(ADMIN_SECURITY_BOUNDS.adminSessionTtlHours.max, "M\xE1ximo 168 horas (7 d\xEDas).") });
const explosionCategoryIdSchema = z.enum(
  ["career_high", "scoring", "shooting", "threes", "rebounds", "assists", "stocks"],
  { error: "Categoría de explosión no válida." }
);
const gamedayThresholdsBodySchema = z.strictObject({
  explosionShootingTsDiff: z.coerce.number().min(2).max(40),
  explosion3pMinMade: z.coerce.number().int().min(1).max(15),
  explosion3pDelta: z.coerce.number().min(0.5).max(10),
  explosionRebMinTotal: z.coerce.number().int().min(3).max(25),
  explosionRebDelta: z.coerce.number().min(1).max(15),
  explosionAstMinTotal: z.coerce.number().int().min(3).max(25),
  explosionAstDelta: z.coerce.number().min(1).max(15),
  explosionStocksMinTotal: z.coerce.number().int().min(2).max(12),
  explosionStocksDelta: z.coerce.number().min(1).max(10),
  explosionMinutesDelta: z.coerce.number().min(1).max(20).optional(),
  explosionScoringPtsDelta: z.coerce.number().min(2).max(25),
  explosionZScoreThreshold: z.coerce.number().min(0.8).max(3.5),
  explosionCategoryOrder: z.array(explosionCategoryIdSchema).min(1).max(7).optional(),

  starterMinMinutesAvg: z.coerce.number().min(10).max(40),
  starterMinPointsAvg: z.coerce.number().min(4).max(30),
  slumpScoringDropPts: z.coerce.number().min(2).max(25),
  slumpShootingMaxTsPct: z.coerce.number().min(25).max(60),
  slumpShootingTsDrop: z.coerce.number().min(4).max(30),
  slumpFoulsTroubleCount: z.coerce.number().int().min(3).max(6),
  slumpFoulsMinutesCut: z.coerce.number().min(2).max(20),
  slumpTurnoversCount: z.coerce.number().int().min(2).max(12),
  slumpTurnoversDelta: z.coerce.number().min(0.5).max(8),
  slump3pSpecialistAvg: z.coerce.number().min(0.8).max(6),
  slump3pDropDelta: z.coerce.number().min(0.5).max(6),
  slumpAstFacilitatorAvg: z.coerce.number().min(2).max(15),
  slumpAstDropDelta: z.coerce.number().min(1).max(10),
  slumpRebInteriorAvg: z.coerce.number().min(4).max(18),
  slumpRebDropDelta: z.coerce.number().min(1).max(12),
  slumpMinutesCutDelta: z.coerce.number().min(2).max(25),
});
const specialEventOverrideEntrySchema = z.strictObject({
  enabled: z.boolean().optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inicial no válida (YYYY-MM-DD).").nullable().optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha final no válida (YYYY-MM-DD).").nullable().optional(),
});
const specialEventIdEnumValues = [
  "opening_night",
  "global_games",
  "nba_cup",
  "christmas_day",
  "mlk_day",
  "rivals_week",
  "pioneers_classic",
  "trade_deadline",
  "presidents_day",
  "all_star",
  "play_in",
  "playoffs",
  "draft_lottery",
  "conf_finals",
  "nba_finals",
  "nba_draft",
] as const;
const webFeatureFlagsBodySchema = z.strictObject({
  showHeroicBadges: z.boolean({ error: "El estado de insignias debe ser booleano." }).optional(),
  themeStyle: z.enum(["v3_broadcast", "v2_editorial", "classic"], { error: "Estilo visual no válido (permitidos: v3_broadcast, v2_editorial, classic)." }).optional(),
  defaultVisualDensity: z.enum(["editorial", "compact"], { error: "Densidad visual no válida (permitidos: editorial, compact)." }).optional(),
  defaultColorMode: z.enum(["dark", "light"], { error: "Modo de color no válido (permitidos: dark, light)." }).optional(),
  specialEventMode: z.enum(["auto", "off", ...specialEventIdEnumValues], { error: "Modo de evento especial no válido." }).optional(),
  specialEventPixelArt: z.boolean({ error: "El indicador de pixel art debe ser booleano." }).optional(),
  specialEventOverrides: z.record(z.enum(specialEventIdEnumValues), specialEventOverrideEntrySchema).optional(),
  defaultSeasonMode: z.enum(["2027", "2026", "2025", "2024"], { error: "Temporada por defecto no válida." }).optional(),
  defaultPlayerMatchWindow: z.coerce.number().int().min(3).max(82).optional(),
  minZScore: z.coerce.number().min(0.5).max(3.0).optional(),
  minPctDelta: z.coerce.number().int().min(5).max(50).optional(),
  minMinutes: z.coerce.number().int().min(5).max(35).optional(),
}).refine(
  (data) =>
    data.showHeroicBadges !== undefined ||
    data.themeStyle !== undefined ||
    data.defaultVisualDensity !== undefined ||
    data.defaultColorMode !== undefined ||
    data.specialEventMode !== undefined ||
    data.specialEventPixelArt !== undefined ||
    data.specialEventOverrides !== undefined ||
    data.defaultSeasonMode !== undefined ||
    data.defaultPlayerMatchWindow !== undefined ||
    data.minZScore !== undefined ||
    data.minPctDelta !== undefined ||
    data.minMinutes !== undefined,
  { message: "Debes especificar al menos un ajuste de configuración web." }
);
const experienceMetricsConfigBodySchema = z.strictObject({
  simpleMetricIds: z
    .array(z.string().trim().min(1).max(64))
    .min(1, "Debe haber al menos una estadística activa en Modo Sencillo.")
    .max(150, "Demasiadas métricas en Modo Sencillo."),
});
const adminMenuSectionEnumValues = [
  "fantasy",
  "daily_summary",
  "news_hub",
  "thresholds",
  "notifications",
  "editorial",
  "form_index",
  "career_pace",
  "streaks",
  "experience_metrics",
  "web_config",
  "special_events",
  "sidebar_menu",
  "games",
  "archive",
  "data_sources",
  "security",
] as const;
const adminMenuOrderBodySchema = z.strictObject({
  order: z
    .array(z.enum(adminMenuSectionEnumValues, { error: "Sección del menú admin no válida." }))
    .min(1, "El orden del menú admin no puede estar vacío.")
    .max(32, "Demasiadas secciones en el orden del menú admin."),
});
const sidebarSubmenuEntrySchema = z.strictObject({
  order: z.array(z.string().trim().min(1).max(32)).max(16),
  labels: z.record(z.string().trim().min(1).max(32), z.string().trim().max(48)).optional(),
  hiddenIds: z.array(z.string().trim().min(1).max(32)).max(16).optional(),
});
const sidebarMenuConfigBodySchema = z.strictObject({
  groups: z
    .array(
      z.strictObject({
        id: z.string().trim().min(1).max(32),
        label: z.string().trim().min(1, "El nombre del bloque es obligatorio.").max(48),
        itemIds: z.array(z.string().trim().min(1).max(32)).max(32),
      })
    )
    .min(1, "Debe existir al menos un bloque en el menú lateral.")
    .max(8, "Máximo 8 bloques permitidos en el menú lateral."),
  hiddenIds: z.array(z.string().trim().min(1).max(32)).max(32).optional(),
  sectionLabels: z.record(z.string().trim().min(1).max(32), z.string().trim().max(48)).optional(),
  submenus: z.record(z.string().trim().min(1).max(32), sidebarSubmenuEntrySchema).optional(),
});
const dailySummaryConfigBodySchema = z.strictObject({
  defaultHomeLayout: z.enum(["stacked", "tabs"]).optional(),
  allowUserHomeLayoutSwitch: z.boolean().optional(),
  defaultDeviationsMode: z.enum(["form", "vs_self", "vs_nba"]),
  defaultEntityScope: z.enum(["all", "player", "team"]),
  defaultWindowSize: z.coerce
    .number()
    .int()
    .min(1, "La ventana por defecto debe ser de al menos 1 partido.")
    .max(82, "La ventana por defecto no puede superar 82 partidos."),
  defaultDirection: z.enum(["balanced", "positive", "negative"]),
  deviationsLimit: z.coerce.number().int().min(4).max(30),
  streaksLimit: z.coerce.number().int().min(4).max(30),
  teamsPerColumn: z.coerce.number().int().min(2).max(15),
  injuriesPerColumn: z.coerce.number().int().min(2).max(15),
  showNewsBlock: z.boolean().optional(),
  newsLimit: z.coerce.number().int().min(3).max(8).optional(),
  newsWindowHours: z.coerce.number().int().min(24).max(168).optional(),
  kpiOrder: z
    .array(
      z.enum([
        "top_form_player",
        "top_positive_shift",
        "top_negative_shift",
        "top_streak",
        "top_form_team",
        "radar_balance",
        "season_mvp",
        "top_vs_nba",
      ])
    )
    .max(8)
    .refine((arr) => new Set(arr).size === arr.length, {
      message: "El orden de los KPIs no puede contener elementos duplicados.",
    })
    .optional(),
});
const newsCategoryEnumValues = [
  "breaking_news",
  "trade_market",
  "rumor",
  "injury",
  "milestone",
  "preview",
  "coaching_league",
] as const;
const newsRecordTypeEnumValues = [
  "heroic",
  "career_high",
  "triple_double",
  "scoring_explosion",
  "cumulative",
  "twenty_twenty",
  "season_high",
  "double_double",
  "defense",
  "streak",
  "team_milestone",
  "imminent",
] as const;
const newsHubConfigBodySchema = z.strictObject({
  defaultWindow: z.enum(["24h", "72h", "7d", "30d"]),
  defaultImpact: z.enum(["all", "breaking", "featured"]),
  defaultTeam: z
    .string()
    .trim()
    .transform((s) => s.toUpperCase())
    .refine((s) => s === "ALL" || /^[A-Z]{2,4}$/.test(s), {
      message: "Equipo por defecto no válido.",
    }),
  tabOrder: z
    .array(z.enum(newsCategoryEnumValues))
    .min(1)
    .max(7)
    .refine((arr) => new Set(arr).size === arr.length, {
      message: "El orden de pestañas no puede tener duplicados.",
    }),
  allTabCategories: z
    .array(z.enum(newsCategoryEnumValues))
    .min(1, "Debe haber al menos una categoría incluida en Todas.")
    .max(7),
  allowedRecordTypes: z.array(z.enum(newsRecordTypeEnumValues)).max(12),
});
const newsSummarizeBodySchema = z.strictObject({
  id: z.string().trim().min(1).max(128),
  headlineEs: z.string().trim().min(1).max(320),
  summaryEs: z.string().trim().max(1500),
  rawHeadlineEn: z.string().trim().max(360).optional(),
  rawDescriptionEn: z.string().trim().max(1500).optional(),
  sourceName: z.string().trim().min(1).max(80),
  sourceUrl: z.string().trim().max(600).optional(),
  category: z.enum(newsCategoryEnumValues),
  teamAbbrs: z.array(z.string().trim().max(6)).max(10).optional(),
  bulletsEs: z.array(z.string().trim().max(320)).max(6).optional(),
  translationSource: z.enum(["gemini_ai", "native_es", "deterministic_es"]).optional(),
});
const formIndexConfigBodySchema = z.strictObject({
  levelWeightPct: z.coerce.number().int().min(10).max(80),
  surgeWeightPct: z.coerce.number().int().min(10).max(80),
  consistencyWeightPct: z.coerce.number().int().min(5).max(60),
  hotMin: z.coerce.number().int().min(65).max(98),
  strongMin: z.coerce.number().int().min(50).max(90),
  risingMin: z.coerce.number().int().min(35).max(80),
  steadyMin: z.coerce.number().int().min(15).max(65),
  hotLabel: z.string().trim().min(1, "La etiqueta de nivel máximo es obligatoria.").max(32),
  strongLabel: z.string().trim().min(1, "La etiqueta de nivel alto es obligatoria.").max(32),
  risingLabel: z.string().trim().min(1, "La etiqueta al alza es obligatoria.").max(32),
  steadyLabel: z.string().trim().min(1, "La etiqueta estable es obligatoria.").max(32),
  slumpLabel: z.string().trim().min(1, "La etiqueta de bache es obligatoria.").max(32),
  unavailableLabel: z.string().trim().min(1, "La etiqueta de baja/inactivo es obligatoria.").max(32),
  maxMissedTeamGames: z.coerce.number().int().min(1).max(15),
  maxDaysInactive: z.coerce.number().int().min(3).max(45),
  minMinutesFloor: z.coerce.number().int().min(5).max(32),
}).refine(
  (data) => data.levelWeightPct + data.surgeWeightPct + data.consistencyWeightPct === 100,
  { message: "Los 3 pesos del Índice de Estado de Forma deben sumar exactamente 100%." }
).refine(
  (data) => data.hotMin > data.strongMin && data.strongMin > data.risingMin && data.risingMin > data.steadyMin,
  { message: "Los baremos deben estar en orden estrictamente descendente (En llamas > Muy en forma > Al alza > Estable)." }
);
const milestoneNotificationsNbaAvgBodySchema = z.strictObject({
  minGamesPct: z.coerce.number().int().min(10).max(90).default(60),
});
const milestoneNotificationsBodySchema = z.strictObject({
  enabled: z.boolean(),
  lookbackDays: z.coerce.number().int().min(1).max(14),
  maxNotifications: z.coerce.number().int().min(5).max(100),
  minSeverity: z.enum(["all", "high", "epic"]).optional(),
  dedupePlayerGame: z.boolean().optional(),

  scoringMilestoneEnabled: z.boolean(),
  scoringThreshold: z.coerce.number().int().min(20).max(80),
  seasonHighPtsEnabled: z.boolean(),
  seasonHighMinGamesPct: z.coerce.number().int().min(5).max(90).optional(),
  seasonHighMinGames: z.coerce.number().int().min(2).max(30).optional(),
  seasonHighMinPts: z.coerce.number().int().min(15).max(65),
  seasonHighMinReb: z.coerce.number().int().min(8).max(30).optional(),
  seasonHighMinAst: z.coerce.number().int().min(6).max(25).optional(),
  seasonHighMin3pm: z.coerce.number().int().min(4).max(16).optional(),
  seasonHighMinStlBlk: z.coerce.number().int().min(3).max(10).optional(),
  careerHighEnabled: z.boolean().optional(),
  careerHighMinGames: z.coerce.number().int().min(5).max(150).optional(),
  careerHighMinPts: z.coerce.number().int().min(15).max(65).optional(),
  careerHighMinReb: z.coerce.number().int().min(8).max(30).optional(),
  careerHighMinAst: z.coerce.number().int().min(6).max(25).optional(),
  careerHighMin3pm: z.coerce.number().int().min(4).max(16).optional(),
  careerHighMinStlBlk: z.coerce.number().int().min(3).max(10).optional(),
  threePointExplosionEnabled: z.boolean(),
  threePointThreshold: z.coerce.number().int().min(4).max(16),
  assistExplosionEnabled: z.boolean(),
  assistExplosionThreshold: z.coerce.number().int().min(8).max(25),
  reboundExplosionEnabled: z.boolean(),
  reboundExplosionThreshold: z.coerce.number().int().min(10).max(30),
  orebExplosionEnabled: z.boolean(),
  orebExplosionThreshold: z.coerce.number().int().min(4).max(15),
  tripleDoubleEnabled: z.boolean(),
  tripleDoubleMinStat: z.coerce.number().int().min(8).max(15),
  twentyTwentyEnabled: z.boolean(),
  twentyTwentyPtsMin: z.coerce.number().int().min(15).max(40),
  twentyTwentySecMin: z.coerce.number().int().min(10).max(25),
  doubleDoubleEnabled: z.boolean(),
  doubleDoubleMinPts: z.coerce.number().int().min(10).max(35),
  efficiencySniperEnabled: z.boolean(),
  efficiencyMinPts: z.coerce.number().int().min(15).max(45),
  efficiencyMinFgPct: z.coerce.number().int().min(60).max(95),
  cleanPlaymakerEnabled: z.boolean(),
  cleanPlaymakerMinAst: z.coerce.number().int().min(5).max(18),
  cleanPlaymakerMinPts: z.coerce.number().int().min(10).max(35),

  defenseMilestoneEnabled: z.boolean(),
  defenseMinBlk: z.coerce.number().int().min(3).max(12),
  defenseMinStl: z.coerce.number().int().min(3).max(12),
  defenseComboMinEach: z.coerce.number().int().min(2).max(6),
  gameScoreMilestoneEnabled: z.boolean(),
  gameScoreThreshold: z.coerce.number().int().min(25).max(60),
  plusMinusMilestoneEnabled: z.boolean(),
  plusMinusThreshold: z.coerce.number().int().min(15).max(45),
  teamBlowoutEnabled: z.boolean(),
  teamMarginThreshold: z.coerce.number().int().min(15).max(50),
  teamPointsThreshold: z.coerce.number().int().min(120).max(165),

  heroicBuzzerEnabled: z.boolean(),
  heroicOtTieEnabled: z.boolean(),
  heroicGameWinnerEnabled: z.boolean(),
  heroicGameWinnerMaxSec: z.coerce.number().int().min(1).max(24),
  heroicLongRangeEnabled: z.boolean(),
  heroicLongRangeMinFt: z.coerce.number().int().min(20).max(75),

  cumPointsEnabled: z.boolean(),
  seasonPointsStep: z.coerce.number().int().min(200).max(1000),
  cum3pmEnabled: z.boolean(),
  season3pmStep: z.coerce.number().int().min(25).max(200),
  cumRebEnabled: z.boolean(),
  seasonRebStep: z.coerce.number().int().min(100).max(500),
  cumOrebEnabled: z.boolean(),
  seasonOrebStep: z.coerce.number().int().min(25).max(200),
  cumAstEnabled: z.boolean(),
  seasonAstStep: z.coerce.number().int().min(100).max(500),
  cumStlEnabled: z.boolean(),
  seasonStlStep: z.coerce.number().int().min(15).max(100),
  cumBlkEnabled: z.boolean(),
  seasonBlkStep: z.coerce.number().int().min(15).max(100),
  teamSeasonWinsMilestoneEnabled: z.boolean(),
  teamSeasonWinsStep: z.coerce.number().int().min(5).max(25),

  imminentMilestonesEnabled: z.boolean(),
  imminentOnlyTeamsPlayedThatNight: z.boolean().optional(),
  imminentPtsWithin: z.coerce.number().int().min(5).max(60),
  imminentOtherWithin: z.coerce.number().int().min(1).max(15),
  streakMilestoneEnabled: z.boolean(),
  streakBrokenEnabled: z.boolean().optional(),
  streakAllowBothActiveAndBroken: z.boolean().optional(),
  streakCrossSeasonEnabled: z.boolean().optional(),
  streakMinGames: z.coerce.number().int().min(0).max(25),
  streakPtsThreshold: z.coerce.number().int().min(0).max(100).optional(),
  teamWinStreakEnabled: z.boolean(),
  teamWinStreakMin: z.coerce.number().int().min(0).max(25),
  noGroupTriggerKeys: z.array(z.string().trim().min(1).max(60)).max(40).optional(),
  priorityTriggerKeys: z.array(z.string().trim().min(1).max(60)).max(40).optional(),
  groupingPriorityOrder: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  nbaAvgAutoEnabled: z.boolean().optional(),
  nbaAvgMinGamesPct: z.coerce.number().int().min(10).max(90).optional(),
  nbaAvgManualOverrideKeys: z.array(z.string().trim().min(1).max(60)).max(50).optional(),
});
const kpiKeyStringSchema = z.string().trim().min(1, "La clave del KPI no puede estar vacía.").max(60, "Clave de KPI demasiado larga.").regex(/^[a-zA-Z0-9_]+$/, "Clave de KPI con formato no válido.");
const inspectorKpiDefaultsBodySchema = z.strictObject({
  playerDefaultKpiKeys: z.array(kpiKeyStringSchema).min(1, "Debe haber al menos 1 KPI para jugador.").max(80, "Máximo 80 KPIs por defecto."),
  teamDefaultKpiKeys: z.array(kpiKeyStringSchema).min(1, "Debe haber al menos 1 KPI para equipo.").max(80, "Máximo 80 KPIs por defecto."),
});
const autoStreakRuleSchema = z.strictObject({
  id: z.string().trim().min(1, "ID de regla requerido.").max(64, "ID de regla demasiado largo.").regex(/^[a-zA-Z0-9_-]+$/, "Formato de ID de regla no válido.").refine((v) => !FORBIDDEN_PROTOTYPE_KEYS.has(v.toLowerCase()), "ID de regla reservado."),
  entityType: z.enum(["player", "team"], { error: "Tipo de entidad no válido (player o team)." }),
  metricId: z.string().trim().min(1, "Métrica requerida.").max(48, "Métrica demasiado larga.").regex(/^[a-zA-Z0-9_]+$/, "Formato de métrica no válido."),
  category: z.enum(["milestones", "scoring", "rebounding", "playmaking", "defense", "shooting", "combos", "efficiency", "slumps", "team"]),
  metricLabel: z.string().trim().min(1).max(48).transform(stripControlChars),
  label: z.string().trim().min(1, "La etiqueta de la regla es obligatoria.").max(96, "La etiqueta no puede superar 96 caracteres.").transform(stripControlChars),
  operator: z.enum(["gte", "gt", "lte", "lt"], { error: "Operador no válido." }),
  threshold: z.coerce.number({ error: "El umbral debe ser numérico." }).finite("El umbral debe ser un número finito.").min(-100).max(500),
  minGamesOverride: z.union([z.null(), z.coerce.number().int().min(2).max(25)]).optional(),
  minMinutes: z.union([z.null(), z.coerce.number().min(0).max(48)]).optional(),
  minAttempts: z.union([z.null(), z.coerce.number().int().min(0).max(40)]).optional(),
  groupSingle: z.union([z.null(), z.string().trim().max(32).regex(/^[a-zA-Z0-9_-]*$/)]).optional(),
  breakoutAxis: z.union([z.null(), z.enum(["exterior", "minutes_usage", "efficiency"])]).optional(),
  unit: z.string().max(16).transform(stripControlChars).optional(),
  isPositive: z.boolean(),
  enabled: z.boolean(),
  isCustom: z.boolean().optional(),
});
const autoStreaksConfigBodySchema = z.strictObject({
  minStreakGames: z.coerce.number({ error: "Los partidos seguidos deben ser numéricos." }).int("Debe ser un número entero.").min(2, "Mínimo 2 partidos seguidos.").max(25, "Máximo 25 partidos seguidos."),
  rules: z.array(autoStreakRuleSchema).min(1, "Debe haber al menos 1 regla configurada.").max(200, "Máximo 200 reglas simultáneas."),
});
const editorialConfigBodySchema = z.strictObject({
  gameChronicleVersion: z.enum(["v1_classic", "v2_tactical"]).optional().default("v2_tactical"),
  dailyChronicleVersion: z.enum(["v1_classic", "v2_tactical"]).optional().default("v2_tactical"),
  lengthProfile: z.enum(["concise", "standard", "deep"]),
  tacticalFocus: z.enum(["balanced", "tactical_chalkboard", "narrative_storytelling", "advanced_metrics"]),
  customStyleDirectives: z.string().max(900, "Las directrices personalizadas no pueden superar 900 caracteres.").transform(stripControlChars),
  extraForbiddenCliches: z.array(
    z.string().trim().min(1, "La expresión prohibida no puede estar vacía.").max(60, "Máximo 60 caracteres por expresión.").transform(stripControlChars)
  ).max(30, "Máximo 30 expresiones prohibidas adicionales."),
  applyToGameChronicles: z.boolean(),
  applyToDailyChronicles: z.boolean(),
  invalidateCacheOnSave: z.boolean().optional().default(false),
});
const purgeChronicleCacheBodySchema = z.strictObject({
  scope: z.enum(["all", "date", "game"]),
  date: isoDateSchema.optional(),
  eventId: z.string().trim().regex(/^[0-9]{6,14}$/, "ID de partido no válido.").optional(),
});
const safeRivalKeySchema = z.string().trim().min(1).max(40).regex(/^[a-zA-Z0-9_-]+$/, "Clave de equipo rival no válida.").refine((k) => !FORBIDDEN_PROTOTYPE_KEYS.has(k.toLowerCase()), "Clave reservada.");
const safeGameCorrectionKeySchema = z.string().trim().min(1).max(80).regex(/^[a-zA-Z0-9_:-]+$/, "Clave de corrección no válida.").refine((k) => !FORBIDDEN_PROTOTYPE_KEYS.has(k.toLowerCase()), "Clave reservada.");
const gameCorrectionItemSchema = z.object({
  fptsDelta: z.number().finite(),
  reason: z.string().max(200).optional().default(""),
  updatedAt: z.number().finite().nonnegative().optional(),
});
const excludedGameItemSchema = z.object({
  eventId: safeEntityIdSchema,
  date: z.string().trim().max(20).optional().default(""),
  awayAbbr: z.string().trim().max(10).optional(),
  homeAbbr: z.string().trim().max(10).optional(),
  reason: z.string().max(140).transform(stripControlChars).optional().default("Partido excluido del Fantasy"),
  excludedAt: z.number().finite().nonnegative().optional(),
});
const manualFantasyStateBodySchema = z.object({
  updatedAt: z.number().finite().nonnegative().optional(),
  myTeamName: z.string().max(80, "El nombre del equipo no puede superar 80 caracteres.").transform(stripControlChars).optional(),
  roster: z.array(z.object({ playerId: safeEntityIdSchema, slot: z.enum(["starter", "bench", "ir"]) })).max(25, "La plantilla no puede superar 25 jugadores."),
  takenRivalIds: z.array(safeEntityIdSchema).max(600, "Demasiados jugadores rivales marcados."),
  rivalRosters: z.record(safeRivalKeySchema, z.array(safeEntityIdSchema).max(30)),
  rivalTeamNames: z.record(safeRivalKeySchema, z.string().max(80).transform(stripControlChars)),
  gameCorrections: z.record(safeGameCorrectionKeySchema, gameCorrectionItemSchema).optional(),
  excludedGames: z.record(safeEntityIdSchema, excludedGameItemSchema).refine((rec) => Object.keys(rec).length <= 80, "Máximo 80 partidos excluidos.").optional(),
}).passthrough();
function getValidated(req: Request & { __validated?: { params: any; query: any; body: any } }) {
  const bag = req.__validated;
  if (bag) {
    return bag;
  }
  return { params: req.params ?? {}, query: req.query ?? {}, body: req.body };
}
function validateRequest(schemas: { params?: z.ZodTypeAny; query?: z.ZodTypeAny; body?: z.ZodTypeAny }) {
  return (req: Request & { __validated?: { params: any; query: any; body: any } }, res: Response, next: NextFunction) => {
    const issues: Array<{ field: string; message: string }> = [];
    let parsedParams: any = req.params;
    let parsedQuery: any = req.query;
    let parsedBody: any = req.body;
    if (schemas.params) {
      const r = schemas.params.safeParse(req.params ?? {});
      if (!r.success) {
        for (const iss of r.error.issues) {
          const subPath = iss.path.map(String).join(".");
          issues.push({ field: subPath ? `params.${subPath}` : "params", message: iss.message });
        }
      } else {
        parsedParams = r.data;
      }
    }
    if (schemas.query) {
      const rawQueryObj = req.query && typeof req.query === "object" ? req.query : {};
      const cleanedQuery: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(rawQueryObj)) {
        if (k === "__api_path" || k === "path" || k.startsWith("__vercel") || k.startsWith("nxtP")) {
          continue;
        }
        cleanedQuery[k] = v;
      }
      const r = schemas.query.safeParse(cleanedQuery);
      if (!r.success) {
        for (const iss of r.error.issues) {
          const subPath = iss.path.map(String).join(".");
          issues.push({ field: subPath ? `query.${subPath}` : "query", message: iss.message });
        }
      } else {
        parsedQuery = r.data;
      }
    }
    if (schemas.body) {
      const r = schemas.body.safeParse(req.body ?? {});
      if (!r.success) {
        for (const iss of r.error.issues) {
          const subPath = iss.path.map(String).join(".");
          issues.push({ field: subPath ? `body.${subPath}` : "body", message: iss.message });
        }
      } else {
        parsedBody = r.data;
      }
    }
    if (issues.length > 0) {
      res.status(400).json({ error: issues[0]?.message || "Par\xE1metros de entrada no v\xE1lidos.", code: "VALIDATION_ERROR", issues });
      return;
    }
    req.__validated = { params: parsedParams, query: parsedQuery, body: parsedBody };
    next();
  };
}
const advancedCategorySchema = z.enum(["zones", "clutch", "defense_hustle", "tracking", "playtypes", "scoring", "four_factors", "violations"]).optional().default("zones");
const advancedLeagueQuerySchema = z.strictObject({
  season: seasonModeSchema.optional(),
  category: advancedCategorySchema,
  refresh: booleanQueryFlagSchema,
  v: z.string().max(32).optional(),
});
const advancedLineupsQuerySchema = z.strictObject({
  season: seasonModeSchema.optional(),
  group: z.enum(["2", "3", "5"]).optional().default("5").transform(Number),
  teamId: z.string().optional().default("0"),
  refresh: booleanQueryFlagSchema,
  v: z.string().max(32).optional(),
});
const advancedEntityQuerySchema = z.strictObject({
  season: seasonModeSchema.optional(),
  teamId: z.string().optional(),
  refresh: booleanQueryFlagSchema,
  v: z.string().max(32).optional(),
});
const advancedHeroicShotsQuerySchema = z.strictObject({
  season: z.enum(["all", "continuous", "2027", "2026", "2025", "2024"]).optional(),
  refresh: booleanQueryFlagSchema,
  v: z.string().max(32).optional(),
});
const historyLeadersQuerySchema = z.strictObject({
  scope: z.enum(["regular", "playoffs"], { error: "Ámbito histórico no válido (permitidos: regular, playoffs)." }).optional().default("regular"),
});
const alertIdItemSchema = z.string().trim().min(1).max(120).regex(/^[^\u0000-\u001F\u007F]+$/);
const gamedayAlertsReadStateBodySchema = z.strictObject({
  add: z.array(alertIdItemSchema).max(600).optional(),
  remove: z.array(alertIdItemSchema).max(600).optional(),
}).refine(
  (data) =>
    (Array.isArray(data.add) && data.add.length > 0) ||
    (Array.isArray(data.remove) && data.remove.length > 0),
  { message: "Debes indicar al menos un identificador de alerta para actualizar su estado." }
);
const gamedaySectionIdSchema = z.enum(
  [
    "kpi_pulse",
    "chronicle",
    "ideal_five",
    "alerts_table",
    "matchups",
    "performance_table",
    "king_and_potato",
    "next_day_previews",
  ],
  { error: "Bloque del Analizador de Jornada no válido." }
);
const gamedayLayoutConfigBodySchema = z.strictObject({
  sectionOrder: z
    .array(gamedaySectionIdSchema)
    .length(8, "Deben incluirse exactamente los 8 bloques del Analizador.")
    .refine((arr) => new Set(arr).size === arr.length, {
      message: "El orden de los bloques no puede contener duplicados.",
    }),
  hiddenSections: z
    .array(gamedaySectionIdSchema)
    .max(7, "Debe permanecer visible al menos un bloque del Analizador.")
    .refine((arr) => new Set(arr).size === arr.length, {
      message: "La lista de bloques ocultos no puede contener duplicados.",
    }),
});
const careerHighPaceConfigBodySchema = z.strictObject({
  nearAvgVolumePct: z.coerce
    .number({ error: "El margen porcentual debe ser numérico." })
    .finite()
    .min(1, "El margen mínimo es 1%.")
    .max(20, "El margen máximo es 20%."),
  nearAvgPctPoints: z.coerce
    .number({ error: "El margen en puntos porcentuales debe ser numérico." })
    .finite()
    .min(0.2, "El margen mínimo en porcentajes es 0.2.")
    .max(5.0, "El margen máximo en porcentajes es 5.0."),
  nearSingleGameMargins: z.strictObject({
    pts: z.coerce.number().int().min(1).max(10),
    reb: z.coerce.number().int().min(1).max(6),
    ast: z.coerce.number().int().min(1).max(6),
    fg3m: z.coerce.number().int().min(1).max(4),
    stl: z.coerce.number().int().min(1).max(3),
    blk: z.coerce.number().int().min(1).max(3),
    pra: z.coerce.number().int().min(1).max(12),
    gameScore: z.coerce.number().finite().min(0.5).max(8),
  }),
  minCurrentSeasonGp: z.coerce.number().int().min(1).max(30),
  minPriorSeasonGp: z.coerce.number().int().min(1).max(40),
  minSeasonsPlayed: z.coerce.number().int().min(2).max(10).default(2),
  treatTieAsBeating: z.boolean(),
});
const archiveConfigBodySchema = z.strictObject({
  enabled: z.boolean(),
  sealAfterDays: z.coerce
    .number({ error: "Los días hasta el sellado definitivo deben ser un número entero." })
    .int("Los días hasta el sellado definitivo deben ser un número entero.")
    .min(1, "El mínimo es 1 día.")
    .max(14, "El máximo es 14 días."),
  autoGenerateDailyChronicle: z.boolean(),
  autoGenerateGameChronicles: z.boolean(),
  preserveChroniclesOnSeal: z.boolean(),
});
const archiveConsolidateBodySchema = z.strictObject({
  date: isoDateSchema,
  mode: z.enum(
    ["consolidate", "seal", "refresh_stats", "regenerate_chronicles"],
    { error: "Modo de archivo no válido." }
  ),
  includeDailyChronicle: z.boolean().optional(),
  includeGameChronicles: z.boolean().optional(),
  forceRegenerateChronicles: z.boolean().optional(),
  preserveChroniclesOnSeal: z.boolean().optional(),
  skipExternalRefresh: z.boolean().optional(),
});

const gridCategoriesSchema = z.strictObject({
  basicStats: z.boolean(),
  advancedStats: z.boolean(),
  team: z.boolean(),
  conferenceDiv: z.boolean(),
  nationality: z.boolean(),
  salary: z.boolean(),
  draft: z.boolean(),
  profile: z.boolean(),
});

const gamesConfigBodySchema = z.strictObject({
  enabled: z.boolean(),
  mysteryEnabled: z.boolean(),
  gridEnabled: z.boolean(),
  quinielaEnabled: z.boolean(),
  difficultyPreset: z.enum(
    ["stars", "rotation", "deep_rotation", "all_league", "custom"],
    { error: "Nivel de dificultad no válido." }
  ),
  minMinutesPerGame: z.coerce
    .number({ error: "Los minutos mínimos deben ser un número entero." })
    .int("Los minutos mínimos deben ser un número entero.")
    .min(0, "El mínimo de minutos es 0.")
    .max(36, "El máximo de minutos es 36."),
  minGamesPlayed: z.coerce
    .number({ error: "Los partidos mínimos deben ser un número entero." })
    .int("Los partidos mínimos deben ser un número entero.")
    .min(1, "El mínimo de partidos jugados es 1.")
    .max(50, "El máximo de partidos jugados es 50."),
  mysteryOpeningClueMode: z.enum(["alternate", "stats", "shot_chart"], {
    error: "Modo de pista inicial no válido.",
  }),
  practiceModeEnabled: z.boolean(),
  quinielaKeyGameBonus: z.coerce
    .number({ error: "El bono del Partido Clave debe ser un número entero." })
    .int("El bono del Partido Clave debe ser un número entero.")
    .min(1, "El bono mínimo es +1.")
    .max(5, "El bono máximo es +5."),
  gridSeasons: z
    .array(
      z.enum(["2026-27", "2025-26", "career"], {
        error: "Temporada de Rejilla no válida.",
      })
    )
    .min(1, "Debe activar al menos una temporada para la Rejilla.")
    .max(3, "Demasiadas temporadas para la Rejilla.")
    .optional(),
  gridDifficultyPreset: z
    .enum(["easy", "medium", "hard", "custom"], {
      error: "Dificultad de Rejilla no válida.",
    })
    .optional(),
  gridMinCandidatesPerCell: z.coerce
    .number({ error: "El mínimo de opciones por casilla debe ser un número entero." })
    .int("El mínimo de opciones por casilla debe ser un número entero.")
    .min(1, "El mínimo de opciones por casilla es 1.")
    .max(12, "El máximo de opciones por casilla es 12.")
    .optional(),
  gridCategories: gridCategoriesSchema.optional(),
});

export {
  ADMIN_SECURITY_BOUNDS,
  adminChangePasscodeBodySchema,
  adminLoginBodySchema,
  adminSetupBodySchema,
  adminAuditLogQuerySchema,
  adminSecurityConfigBodySchema,
  awardsQuerySchema,
  booleanQueryFlagSchema,
  bootstrapQuerySchema,
  careerHighPaceConfigBodySchema,
  emptyQuerySchema,
  gameEventParamsSchema,
  gamesConfigBodySchema,
  gamedayAlertsReadStateBodySchema,
  gamedayLayoutConfigBodySchema,
  gamedayQuerySchema,
  gamedayThresholdsBodySchema,
  getValidated,
  historyLeadersQuerySchema,
  isoDateSchema,
  manualFantasyStateBodySchema,
  playerParamsSchema,
  playerSummaryQuerySchema,
  refreshOnlyQuerySchema,
  safeEntityIdSchema,
  searchQuerySchema,
  seasonModeSchema,
  stripControlChars,
  teamParamsSchema,
  validateRequest,
  advancedLeagueQuerySchema,
  advancedLineupsQuerySchema,
  advancedEntityQuerySchema,
  advancedHeroicShotsQuerySchema,
  webFeatureFlagsBodySchema,
  experienceMetricsConfigBodySchema,
  sidebarMenuConfigBodySchema,
  adminMenuOrderBodySchema,
  dailySummaryConfigBodySchema,
  newsHubConfigBodySchema,
  newsSummarizeBodySchema,
  formIndexConfigBodySchema,
  inspectorKpiDefaultsBodySchema,
  autoStreaksConfigBodySchema,
  milestoneNotificationsBodySchema,
  milestoneNotificationsNbaAvgBodySchema,
  editorialConfigBodySchema,
  purgeChronicleCacheBodySchema,
  archiveConfigBodySchema,
  archiveConsolidateBodySchema
};

