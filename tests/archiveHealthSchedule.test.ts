import { describe, expect, it } from "vitest";
import {
  isLatestDateOverdueForArchive,
  shouldSuppressStaleVerifyRunError,
  type GameDayArchiveRunLogEntry,
} from "../src/server/gamedayArchiveService.ts";

describe("Archive health daily CI schedule grace window", () => {
  it("does not mark yesterday's NBA slate as overdue before 10:15 UTC (11:15 CET)", () => {
    const at0856Utc = new Date("2026-12-14T08:56:00.000Z");
    const at1014Utc = new Date("2026-12-14T10:14:00.000Z");

    expect(isLatestDateOverdueForArchive("2026-12-13", "2026-12-14", at0856Utc)).toBe(false);
    expect(isLatestDateOverdueForArchive("2026-12-13", "2026-12-14", at1014Utc)).toBe(false);
  });

  it("marks yesterday's NBA slate as overdue at and after 10:15 UTC (including 10:30 & 20:15 UTC verify crons)", () => {
    const at1015Utc = new Date("2026-12-14T10:15:00.000Z");
    const at1030Utc = new Date("2026-12-14T10:30:00.000Z");
    const at2015Utc = new Date("2026-12-14T20:15:00.000Z");

    expect(isLatestDateOverdueForArchive("2026-12-13", "2026-12-14", at1015Utc)).toBe(true);
    expect(isLatestDateOverdueForArchive("2026-12-13", "2026-12-14", at1030Utc)).toBe(true);
    expect(isLatestDateOverdueForArchive("2026-12-13", "2026-12-14", at2015Utc)).toBe(true);
  });

  it("always marks a slate >= 2 days old as overdue even before 10:45 UTC", () => {
    const at0850Utc = new Date("2026-12-13T08:50:00.000Z");
    expect(isLatestDateOverdueForArchive("2026-12-11", "2026-12-13", at0850Utc)).toBe(true);
  });

  it("never marks same-day slates as overdue", () => {
    const at2300Utc = new Date("2026-12-13T23:00:00.000Z");
    expect(isLatestDateOverdueForArchive("2026-12-13", "2026-12-13", at2300Utc)).toBe(false);
  });
});

describe("Stale/pre-window verify_cron error suppression", () => {
  const prematureVerifyRun: GameDayArchiveRunLogEntry = {
    id: "verify_cron-1",
    timestamp: "2026-12-13T08:25:00.000Z",
    source: "verify_cron",
    status: "error",
    summary: "Comprobación periódica fallida (1 error(es)).",
    datesProcessed: ["2026-12-12"],
    errors: [
      "[LATEST_DATE_NOT_ARCHIVED] La última jornada NBA (2026-12-12, 8 PJ) aún no está consolidada en el archivo permanente.",
    ],
    durationMs: 1200,
  };

  it("suppresses a pre-window LATEST_DATE_NOT_ARCHIVED verify_cron error while awaiting 10:00 UTC CI", () => {
    expect(shouldSuppressStaleVerifyRunError(prematureVerifyRun, false, false)).toBe(true);
  });

  it("suppresses an old LATEST_DATE_NOT_ARCHIVED verify_cron error once the date is archived", () => {
    expect(shouldSuppressStaleVerifyRunError(prematureVerifyRun, true, true)).toBe(true);
  });

  it("keeps escalating LATEST_DATE_NOT_ARCHIVED once the date is genuinely overdue and still unarchived", () => {
    expect(shouldSuppressStaleVerifyRunError(prematureVerifyRun, false, true)).toBe(false);
  });

  it("never suppresses real infrastructure or github_actions errors", () => {
    const redisErrorRun: GameDayArchiveRunLogEntry = {
      ...prematureVerifyRun,
      errors: ["[REDIS_UNREACHABLE] Connection timeout"],
    };
    const ciCrashRun: GameDayArchiveRunLogEntry = {
      ...prematureVerifyRun,
      source: "github_actions",
    };

    expect(shouldSuppressStaleVerifyRunError(redisErrorRun, false, false)).toBe(false);
    expect(shouldSuppressStaleVerifyRunError(ciCrashRun, false, false)).toBe(false);
  });
});
