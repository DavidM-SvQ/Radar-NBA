import "dotenv/config";
import fs from "node:fs";
import {
  isLatestDateOverdueForArchive,
  recordArchiveRunLog,
  verifyArchiveHealth,
} from "../src/server/gamedayArchiveService.ts";
import { getAvailableGameDayDates } from "../src/server/nbaDataService.ts";

function parseArgs(argv: string[]) {
  let requireLatest = false;
  let recordRun = false;
  let stepOutcome = "";
  let syncOutcome = "";
  let freshnessOutcome = "";
  let pushOutcome = "";

  for (const arg of argv) {
    if (arg === "--require-latest") {
      requireLatest = true;
    } else if (arg === "--record-run") {
      recordRun = true;
    } else if (arg.startsWith("--fail-if-step-failed=")) {
      stepOutcome = arg.slice("--fail-if-step-failed=".length).trim().toLowerCase();
    } else if (arg.startsWith("--sync-outcome=")) {
      syncOutcome = arg.slice("--sync-outcome=".length).trim().toLowerCase();
    } else if (arg.startsWith("--freshness-outcome=")) {
      freshnessOutcome = arg.slice("--freshness-outcome=".length).trim().toLowerCase();
    } else if (arg.startsWith("--push-outcome=")) {
      pushOutcome = arg.slice("--push-outcome=".length).trim().toLowerCase();
    }
  }
  return { requireLatest, recordRun, stepOutcome, syncOutcome, freshnessOutcome, pushOutcome };
}

function appendGitHubSummary(markdown: string): void {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (!summaryPath) return;
  try {
    fs.appendFileSync(summaryPath, `${markdown}\n`, "utf8");
  } catch {
    // Ignore summary write errors outside CI
  }
}

async function sendOptionalResendAlert(subject: string, lines: string[]): Promise<void> {
  const apiKey = String(process.env.RESEND_API_KEY || "").trim();
  const toEmail = String(process.env.ALERT_EMAIL_TO || "").trim();
  const fromEmail =
    String(process.env.ALERT_EMAIL_FROM || "").trim() ||
    "RadarNBA Monitor <onboarding@resend.dev>";
  if (!apiKey || !toEmail) return;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        subject,
        text: lines.join("\n"),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      console.log("[RadarNBA Archive Guard] Reporte enviado por correo vía Resend.");
    } else {
      console.warn(
        `[RadarNBA Archive Guard] Aviso: Resend devolvió HTTP ${res.status} (GitHub Actions enviará igualmente la notificación de fallo).`
      );
    }
  } catch (err: any) {
    console.warn(
      `[RadarNBA Archive Guard] No se pudo enviar alerta vía Resend: ${err?.message || err}`
    );
  }
}

async function main() {
  const startedAt = Date.now();
  const args = parseArgs(process.argv.slice(2));
  const { availableDates, latestCompletedDate, incompleteLiveDates } =
    await getAvailableGameDayDates(false);

  console.log(
    `[RadarNBA Archive Guard] Comprobando integridad del archivo histórico permanente (fechas NBA=${availableDates.length}${
      incompleteLiveDates.length > 0
        ? ` · en juego/pendiente de cierre: ${incompleteLiveDates.join(", ")}`
        : ""
    })...`
  );

  const report = await verifyArchiveHealth(availableDates, {
    checkRedisLive: true,
    verifyDiskGzip: true,
    latestCompletedDateOverride: latestCompletedDate,
    inProgressDates: incompleteLiveDates,
  });

  const fatalFailures: string[] = [];

  if (args.syncOutcome === "failure") {
    fatalFailures.push(
      "[SYNC_STEP_FAILED] El paso previo de sincronización de snapshots (sync:nba) finalizó con error en GitHub Actions."
    );
  }
  if (args.freshnessOutcome === "failure") {
    fatalFailures.push(
      "[FRESHNESS_STEP_FAILED] La validación de frescura e integridad de snapshots (verify-nba-snapshot-freshness) falló en GitHub Actions."
    );
  }
  if (args.stepOutcome === "failure") {
    fatalFailures.push(
      "[ARCHIVE_STEP_FAILED] El paso previo de consolidación automática (archive:gameday) finalizó con error."
    );
  }
  if (args.pushOutcome === "failure") {
    fatalFailures.push(
      "[GIT_PUSH_FAILED] No se pudieron publicar los snapshots/archivos actualizados en la rama principal de GitHub."
    );
  }

  for (const issue of report.issues) {
    if (issue.severity === "error") {
      fatalFailures.push(`[${issue.code}] ${issue.message}`);
    }
  }

  const isPostSyncRun =
    args.stepOutcome !== "" ||
    args.syncOutcome !== "" ||
    args.freshnessOutcome !== "" ||
    args.pushOutcome !== "";
  const latestDateOverdue = report.latestCompletedDate
    ? isLatestDateOverdueForArchive(report.latestCompletedDate, report.todayIso)
    : false;

  if (
    args.requireLatest &&
    report.archiveEnabled &&
    report.latestCompletedDate &&
    !report.latestDateArchived &&
    (isPostSyncRun || latestDateOverdue)
  ) {
    const alreadyLogged = fatalFailures.some((f) => f.includes("LATEST_DATE_NOT_ARCHIVED"));
    if (!alreadyLogged) {
      fatalFailures.push(
        `[LATEST_DATE_NOT_ARCHIVED] La última jornada NBA (${report.latestCompletedDate}) no se encuentra archivada en disco ni en Redis.`
      );
    }
  }

  const summaryLines = [
    `### RadarNBA · Verificación de Archivo Histórico Permanente (${report.todayIso})`,
    "",
    `- **Estado general**: ${fatalFailures.length > 0 ? "ERROR" : report.status === "warning" ? "AVISOS" : "SALUDABLE"}`,
    `- **Última jornada NBA**: \`${report.latestCompletedDate || "N/A"}\` (${report.latestDateArchived ? `Archivada · ${report.latestDateStatus}` : "Sin archivar"})`,
    `- **Disco GitHub (\`.json.gz\`)**: ${report.diskIntegrity.ok ? `OK (${report.diskIntegrity.filesChecked} archivos verificados)` : `DAÑADO (${report.diskIntegrity.corruptedFiles.join(", ")})`}`,
    `- **Upstash Redis**: ${
      !report.redisHealth.configured
        ? "No configurado en secretos"
        : report.redisHealth.reachable
        ? `Conectado (${report.redisHealth.latencyMs ?? 0}ms · ${report.redisHealth.host || "host?"} · ${report.redisHealth.redisDatesCount ?? "?"} jornadas) · Índice ${report.redisHealth.indexSynced ? "sincronizado" : "pendiente"}`
        : `SIN CONEXIÓN (${report.redisHealth.error || "error"})`
    }`,
    `- **Gemini API Key**: ${report.geminiKeyConfigured ? "Configurada" : "Ausente"}`,
    `- **Jornadas vencidas sin sellar**: ${report.overdueSealDates.length}`,
  ];

  if (fatalFailures.length > 0) {
    summaryLines.push("", "#### Incidencias críticas detectadas");
    for (const f of fatalFailures) {
      summaryLines.push(`- ${f}`);
    }
  } else if (report.issues.length > 0) {
    summaryLines.push("", "#### Avisos informativos");
    for (const i of report.issues) {
      summaryLines.push(`- [${i.code}] ${i.message}`);
    }
  }

  appendGitHubSummary(summaryLines.join("\n"));

  console.log(
    `[RadarNBA Archive Guard] Última jornada=${report.latestCompletedDate || "N/A"} (${report.latestDateArchived ? report.latestDateStatus : "pendiente"}) · Disco=${report.diskIntegrity.ok ? "OK" : "ERROR"} (${report.diskIntegrity.filesChecked} archivos) · Redis=${report.redisHealth.configured ? (report.redisHealth.reachable ? `OK ${report.redisHealth.latencyMs}ms (${report.redisHealth.host || "?"}, ${report.redisHealth.redisDatesCount ?? "?"}j)` : "ERROR") : "no-config"} · Vencidas=${report.overdueSealDates.length}`
  );

  if (args.recordRun || fatalFailures.length > 0) {
    await recordArchiveRunLog({
      source: isPostSyncRun ? "github_actions" : "verify_cron",
      status:
        fatalFailures.length > 0
          ? "error"
          : report.status === "warning"
          ? "warning"
          : "ok",
      summary:
        fatalFailures.length > 0
          ? isPostSyncRun
            ? `Cierre diario CI con errores (${fatalFailures.length} incidencia(s)).`
            : `Comprobación periódica fallida (${fatalFailures.length} error(es)).`
          : `Comprobación periódica OK: disco (${report.diskIntegrity.filesChecked} archivos) y cobertura verificados.`,
      datesProcessed: report.latestCompletedDate ? [report.latestCompletedDate] : [],
      errors: fatalFailures,
      durationMs: Date.now() - startedAt,
      markVerified: true,
    });
  }

  if (fatalFailures.length > 0) {
    console.error("[CRÍTICO - RadarNBA Archive Guard] Verificación FALLIDA:");
    for (const err of fatalFailures) {
      console.error(`  - ${err}`);
    }
    await sendOptionalResendAlert(
      `[RadarNBA] Alerta: Fallo en el archivo histórico NBA (${report.todayIso})`,
      [
        "Se han detectado incidencias en la comprobación automática del Archivo Histórico de RadarNBA:",
        "",
        ...fatalFailures.map((f) => `- ${f}`),
        "",
        "Revisa la pestaña Archivo Histórico en Zona Privada Admin o el log del workflow en GitHub Actions.",
      ]
    );
    process.exit(1);
  }

  console.log(
    "[RadarNBA Archive Guard] ✅ Archivo histórico permanente verificado correctamente."
  );
  process.exit(0);
}

main().catch(async (err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error("[CRÍTICO - RadarNBA Archive Guard] Error inesperado:", err);
  try {
    await recordArchiveRunLog({
      source: "verify_cron",
      status: "error",
      summary: `Error inesperado en verificador periódico: ${message}`,
      errors: [message],
    });
  } catch {
    // Ignore secondary failure
  }
  process.exit(1);
});
