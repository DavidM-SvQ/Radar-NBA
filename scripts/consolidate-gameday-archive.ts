import "dotenv/config";
import {
  computeDaysBetweenIsoDates,
  consolidateOrSealGameDayDate,
  loadArchiveConfig,
  loadArchiveIndex,
  recordArchiveRunLog,
  type GameDayArchiveDeps,
} from "../src/server/gamedayArchiveService.ts";
import {
  getAvailableGameDayDates,
  getGameDayAlertsPayload,
  getGameDayPayload,
  scoutingEngine,
} from "../src/server/nbaDataService.ts";
import { getEasternTodayIso } from "../src/utils/staticSchedule.ts";

function parseCliArgs(argv: string[]) {
  let specificDate = "";
  let sealOnly = false;
  let forceChronicles = false;
  let forceRun = false;
  let maxDays = 5;

  for (const arg of argv) {
    if (arg.startsWith("--date=")) {
      specificDate = arg.slice("--date=".length).trim().slice(0, 10);
    } else if (arg === "--seal-only") {
      sealOnly = true;
    } else if (arg === "--force-chronicles") {
      forceChronicles = true;
    } else if (arg === "--force") {
      forceRun = true;
    } else if (arg.startsWith("--max-days=")) {
      const n = Number(arg.slice("--max-days=".length));
      if (Number.isFinite(n) && n >= 1 && n <= 30) {
        maxDays = Math.floor(n);
      }
    }
  }
  return { specificDate, sealOnly, forceChronicles, forceRun, maxDays };
}

async function main() {
  const startedAt = Date.now();
  const runSource =
    process.env.GITHUB_ACTIONS === "true" ? "github_actions" : "admin_manual";
  const args = parseCliArgs(process.argv.slice(2));
  const config = await loadArchiveConfig(true);
  const index = await loadArchiveIndex(true);
  const todayIso = getEasternTodayIso();

  console.log(
    `[RadarNBA Archive] Inicio (${todayIso}) · enabled=${config.enabled} · sealAfterDays=${config.sealAfterDays} · preserveChroniclesOnSeal=${config.preserveChroniclesOnSeal}`
  );

  if (!config.enabled && !args.forceRun && !args.specificDate) {
    console.log(
      "[RadarNBA Archive] Consolidación automática desactivada en Zona Admin. Saliendo sin cambios."
    );
    return;
  }

  const deps: GameDayArchiveDeps = {
    getGameDayPayload,
    getGameDayAlertsPayload,
    buildGameOfficialReportData: (eventId, force) =>
      scoutingEngine.buildGameOfficialReportData(eventId, force),
    buildGameNarrativePayload: (eventId, force) =>
      scoutingEngine.buildGameNarrativePayload(eventId, force),
    buildGameDayChroniclePayload: (targetDate, force) =>
      scoutingEngine.buildGameDayChroniclePayload(targetDate, force),
  };

  const { availableDates, latestCompletedDate } = await getAvailableGameDayDates(false);
  if (availableDates.length === 0) {
    console.log("[RadarNBA Archive] No hay fechas NBA disponibles en el snapshot.");
    return;
  }

  const processedDates: string[] = [];
  const collectedErrors: string[] = [];

  // Case A: Explicit single date requested via CLI/workflow_dispatch
  if (args.specificDate) {
    const elapsed = computeDaysBetweenIsoDates(args.specificDate, todayIso);
    const mode =
      args.sealOnly || elapsed >= config.sealAfterDays ? "seal" : "consolidate";
    console.log(
      `[RadarNBA Archive] Procesando fecha explícita ${args.specificDate} (mode=${mode}, elapsed=${elapsed}d)...`
    );
    const res = await consolidateOrSealGameDayDate(args.specificDate, deps, {
      mode,
      forceRegenerateChronicles: args.forceChronicles,
      preserveChroniclesOnSeal: args.forceChronicles
        ? false
        : config.preserveChroniclesOnSeal,
      interGameDelayMs: 650,
    });
    processedDates.push(res.date);
    if (res.errors.length > 0) {
      collectedErrors.push(...res.errors.map((e) => `${res.date}: ${e}`));
    }
    console.log(
      `[RadarNBA Archive] ✅ ${res.date} -> status=${res.status}, partidos=${res.gamesCount}, actas=${res.boxscoresSaved}, crónicasNuevas=${res.gameChroniclesGenerated}, preservadas=${res.gameChroniclesPreserved}, global=${res.dailyChronicleGenerated ? "nueva" : res.dailyChroniclePreserved ? "preservada" : "pendiente"} (${(res.durationMs / 1000).toFixed(1)}s)`
    );
    if (res.errors.length > 0) {
      console.warn("[RadarNBA Archive] Avisos parciales:", res.errors);
    }
    await recordArchiveRunLog({
      source: runSource,
      status: collectedErrors.length > 0 ? "warning" : "ok",
      summary: `Fecha manual ${res.date} (${res.status}): ${res.boxscoresSaved}/${res.gamesCount} actas, ${res.gameChroniclesGenerated + res.gameChroniclesPreserved}/${res.gamesCount} crónicas.`,
      datesProcessed: processedDates,
      errors: collectedErrors,
      durationMs: Date.now() - startedAt,
    });
    return;
  }

  let processedCount = 0;

  // Case B: Stage 1 — End-of-day consolidation of latest completed NBA date (and any recent incomplete consolidated date within window)
  if (!args.sealOnly && latestCompletedDate) {
    const recentCandidates = availableDates
      .filter((d) => {
        const elapsed = computeDaysBetweenIsoDates(d.date, todayIso);
        if (elapsed < 0) return false;
        if (d.date === latestCompletedDate) return true;
        const existing = index.dates[d.date];
        if (!existing) return false;
        if (existing.status === "sealed") return false;
        const missingDaily =
          config.autoGenerateDailyChronicle &&
          existing.dailyChronicleEngineMode !== "gemini_search";
        const missingGames =
          config.autoGenerateGameChronicles &&
          existing.archivedGameChroniclesCount < existing.gamesCount;
        return elapsed <= config.sealAfterDays + 2 && (missingDaily || missingGames);
      })
      .slice(0, args.maxDays);

    for (const candidate of recentCandidates) {
      const existing = index.dates[candidate.date];
      const alreadyFullyConsolidated =
        existing &&
        existing.hasGameDay &&
        existing.hasAlerts &&
        existing.archivedBoxscoresCount >= candidate.gamesCount &&
        (!config.autoGenerateDailyChronicle ||
          existing.dailyChronicleEngineMode === "gemini_search") &&
        (!config.autoGenerateGameChronicles ||
          existing.archivedGameChroniclesCount >= candidate.gamesCount);

      if (alreadyFullyConsolidated && !args.forceChronicles) {
        console.log(
          `[RadarNBA Archive] Fecha ${candidate.date} ya consolidada al 100% (esperando sellado a los ${config.sealAfterDays}d).`
        );
        continue;
      }

      console.log(
        `[RadarNBA Archive] Fase 1 (Cierre del día) -> Consolidando ${candidate.date} (${candidate.gamesCount} PJ)...`
      );
      const res = await consolidateOrSealGameDayDate(candidate.date, deps, {
        mode: "consolidate",
        includeDailyChronicle: config.autoGenerateDailyChronicle,
        includeGameChronicles: config.autoGenerateGameChronicles,
        forceRegenerateChronicles: args.forceChronicles,
        interGameDelayMs: 650,
      });
      processedCount += 1;
      processedDates.push(res.date);
      if (res.errors.length > 0) {
        collectedErrors.push(...res.errors.map((e) => `${res.date}: ${e}`));
      }
      console.log(
        `[RadarNBA Archive] ✅ Consolidada ${res.date}: ${res.boxscoresSaved}/${res.gamesCount} actas, ${res.gameChroniclesGenerated + res.gameChroniclesPreserved}/${res.gamesCount} crónicas de partido, crónica global=${res.entry.hasDailyChronicle ? "sí" : "no"} (${(res.durationMs / 1000).toFixed(1)}s)`
      );
      if (res.errors.length > 0) {
        console.warn(`[RadarNBA Archive] Avisos en ${res.date}:`, res.errors);
      }
      if (processedCount >= args.maxDays) break;
    }
  }

  // Case C: Stage 2 — Re-extract official results & boxscores and SEAL mature consolidated dates (>= X days)
  const freshIndex = await loadArchiveIndex(true);
  const matureDates = Object.values(freshIndex.dates)
    .filter((entry) => {
      if (entry.status === "sealed") return false;
      const elapsed = computeDaysBetweenIsoDates(entry.date, todayIso);
      return elapsed >= config.sealAfterDays;
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  if (matureDates.length > 0) {
    console.log(
      `[RadarNBA Archive] Fase 2 (Sellado oficial ≥ ${config.sealAfterDays} días) -> ${matureDates.length} jornada(s) madura(s) detectadas.`
    );
  }

  for (const entry of matureDates) {
    console.log(
      `[RadarNBA Archive] Sellando definitivamente ${entry.date} (re-extracción de resultados y actas oficiales, crónicas preservadas=${config.preserveChroniclesOnSeal})...`
    );
    const res = await consolidateOrSealGameDayDate(entry.date, deps, {
      mode: "seal",
      preserveChroniclesOnSeal: config.preserveChroniclesOnSeal,
      interGameDelayMs: 400,
    });
    processedCount += 1;
    processedDates.push(res.date);
    if (res.errors.length > 0) {
      collectedErrors.push(...res.errors.map((e) => `${res.date}: ${e}`));
    }
    console.log(
      `[RadarNBA Archive] 🔒 Sellada ${res.date} (rev ${res.entry.statsRevision}): ${res.boxscoresSaved}/${res.gamesCount} actas oficiales actualizadas, ${res.gameChroniclesPreserved} crónicas preservadas (${(res.durationMs / 1000).toFixed(1)}s)`
    );
    if (res.errors.length > 0) {
      console.warn(`[RadarNBA Archive] Avisos al sellar ${res.date}:`, res.errors);
    }
  }

  await recordArchiveRunLog({
    source: runSource,
    status: collectedErrors.length > 0 ? "warning" : "ok",
    summary:
      processedCount === 0
        ? `Revisión diaria sin jornadas pendientes (última: ${latestCompletedDate || "N/A"}).`
        : `${processedCount} jornada(s) procesada(s): ${Array.from(new Set(processedDates)).join(", ")}.`,
    datesProcessed: Array.from(new Set(processedDates)),
    errors: collectedErrors,
    durationMs: Date.now() - startedAt,
  });

  console.log(
    `[RadarNBA Archive] Finalizado. Jornadas procesadas en esta ejecución: ${processedCount}.`
  );
}

main().catch(async (err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error("[RadarNBA Archive] Error fatal:", err);
  try {
    await recordArchiveRunLog({
      source:
        process.env.GITHUB_ACTIONS === "true" ? "github_actions" : "admin_manual",
      status: "error",
      summary: `Error fatal en consolidación automática: ${message}`,
      errors: [message],
    });
  } catch {
    // Ignore secondary logging error
  }
  process.exitCode = 1;
});

