import { describe, expect, it } from "vitest";
import {
  SPECIAL_EVENTS_CATALOG,
  SPECIAL_EVENT_IDS,
  detectAutoSpecialEvent,
  getEventActiveDaysCount,
  getEventTimelineStatus,
  isEventActiveOnDate,
  resolveActiveSpecialEvent,
  resolveSpecialEventSchedule,
  sanitizeSpecialEventOverrides,
} from "../src/utils/specialEventsTheme";
import type { SpecialEventDynamicAnchors, SpecialEventOverridesMap } from "../src/types/nba";

describe("NBA Special Events catalog & schedule resolution", () => {
  it("exposes all 16 requested NBA events with complete metadata", () => {
    expect(SPECIAL_EVENT_IDS).toHaveLength(16);
    for (const id of SPECIAL_EVENT_IDS) {
      const meta = SPECIAL_EVENTS_CATALOG[id];
      expect(meta.id).toBe(id);
      expect(meta.title.length).toBeGreaterThan(0);
      expect(meta.visualChangesSummary.length).toBeGreaterThan(0);
      expect(meta.autoRuleDescription.length).toBeGreaterThan(0);
    }
  });

  it("keeps Final NBA Cup active strictly from D-1 through D+1 around the game date", () => {
    // Default 2026-27 NBA Cup Final is 2026-12-11 -> active 2026-12-10..2026-12-12
    expect(detectAutoSpecialEvent("2026-12-09")).toBeNull();
    expect(detectAutoSpecialEvent("2026-12-10")).toBe("nba_cup");
    expect(detectAutoSpecialEvent("2026-12-11")).toBe("nba_cup");
    expect(detectAutoSpecialEvent("2026-12-12")).toBe("nba_cup");
    expect(detectAutoSpecialEvent("2026-12-13")).toBeNull();

    // Dynamic NBA schedule anchor override (e.g. game moved to 2026-12-15)
    const liveAnchors: SpecialEventDynamicAnchors = {
      seasonLabel: "2026-27",
      nbaCupFinalDate: "2026-12-15",
      liveSource: "nba_schedule_live",
    };
    const schedule = resolveSpecialEventSchedule({}, liveAnchors);
    expect(schedule.nba_cup.startDate).toBe("2026-12-14");
    expect(schedule.nba_cup.endDate).toBe("2026-12-16");
    expect(schedule.nba_cup.source).toBe("nba_live");
    expect(detectAutoSpecialEvent("2026-12-11", {}, liveAnchors)).toBeNull();
    expect(detectAutoSpecialEvent("2026-12-14", {}, liveAnchors)).toBe("nba_cup");
    expect(detectAutoSpecialEvent("2026-12-16", {}, liveAnchors)).toBe("nba_cup");
    expect(detectAutoSpecialEvent("2026-12-17", {}, liveAnchors)).toBeNull();
  });

  it("chains Playoffs -> Conference Finals -> NBA Finals (+7d post-season) dynamically", () => {
    const liveAnchors: SpecialEventDynamicAnchors = {
      seasonLabel: "2026-27",
      regularSeasonEndDate: "2027-04-11",
      playInStartDate: "2027-04-13",
      playInEndDate: "2027-04-16",
      confSemisEndDate: "2027-05-14",
      confFinalsEndDate: "2027-05-28",
      nbaFinalsEndDate: "2027-06-15",
      liveSource: "nba_schedule_live",
    };

    const schedule = resolveSpecialEventSchedule({}, liveAnchors);
    // Playoffs: day after RS ends (2027-04-12) through day after Semis end (2027-05-15)
    expect(schedule.playoffs.startDate).toBe("2027-04-12");
    expect(schedule.playoffs.endDate).toBe("2027-05-15");
    // Conf Finals: day after Semis end (2027-05-15) through day after Conf Finals end (2027-05-29)
    expect(schedule.conf_finals.startDate).toBe("2027-05-15");
    expect(schedule.conf_finals.endDate).toBe("2027-05-29");
    // NBA Finals: day after Conf Finals end (2027-05-29) through 7 days after season ends (2027-06-22)
    expect(schedule.nba_finals.startDate).toBe("2027-05-29");
    expect(schedule.nba_finals.endDate).toBe("2027-06-22");

    // Regular season last day is not yet Playoffs
    expect(detectAutoSpecialEvent("2027-04-11", {}, liveAnchors)).toBeNull();
    // Day after RS ends -> Playoffs active
    expect(detectAutoSpecialEvent("2027-04-12", {}, liveAnchors)).toBe("playoffs");
    // Play-In takes priority during its exact tournament days
    expect(detectAutoSpecialEvent("2027-04-13", {}, liveAnchors)).toBe("play_in");
    expect(detectAutoSpecialEvent("2027-04-16", {}, liveAnchors)).toBe("play_in");
    // Back to Playoffs after Play-In ends
    expect(detectAutoSpecialEvent("2027-04-17", {}, liveAnchors)).toBe("playoffs");
    // Day after Semis end -> Conf Finals takes over
    expect(detectAutoSpecialEvent("2027-05-14", {}, liveAnchors)).toBe("playoffs");
    expect(detectAutoSpecialEvent("2027-05-15", {}, liveAnchors)).toBe("conf_finals");
    // Day after Conf Finals end -> NBA Finals takes over
    expect(detectAutoSpecialEvent("2027-05-28", {}, liveAnchors)).toBe("conf_finals");
    expect(detectAutoSpecialEvent("2027-05-29", {}, liveAnchors)).toBe("nba_finals");
    // Still celebrating champion 7 days after season ends (2027-06-22), off on day 8
    expect(detectAutoSpecialEvent("2027-06-22", {}, liveAnchors)).toBe("nba_finals");
    expect(detectAutoSpecialEvent("2027-06-23", {}, liveAnchors)).toBeNull();
  });

  it("activates single-day marquee events only on their exact event day", () => {
    const singleDayChecks: Array<[string, string, string, string]> = [
      ["opening_night", "2026-10-19", "2026-10-20", "2026-10-21"],
      ["christmas_day", "2026-12-24", "2026-12-25", "2026-12-26"],
      ["mlk_day", "2027-01-17", "2027-01-18", "2027-01-19"],
      ["pioneers_classic", "2027-02-02", "2027-02-03", "2027-02-04"],
      ["trade_deadline", "2027-02-10", "2027-02-11", "2027-02-12"],
      ["presidents_day", "2027-02-14", "2027-02-15", "2027-02-16"],
    ];

    for (const [expectedId, before, onDay, after] of singleDayChecks) {
      expect(detectAutoSpecialEvent(before)).not.toBe(expectedId);
      expect(detectAutoSpecialEvent(onDay)).toBe(expectedId);
      expect(detectAutoSpecialEvent(after)).not.toBe(expectedId);
    }

    // Draft Lottery & NBA Draft take single-day priority even when overlapping postseason windows
    expect(detectAutoSpecialEvent("2027-05-16")).toBe("draft_lottery");
    expect(detectAutoSpecialEvent("2027-06-24")).toBe("nba_draft");
  });

  it("handles multi-stop NBA Global Games (CDMX, Paris, Manchester) accurately", () => {
    const schedule = resolveSpecialEventSchedule();
    expect(getEventActiveDaysCount(schedule.global_games)).toBe(3);

    expect(detectAutoSpecialEvent("2026-11-07")).toBe("global_games");
    expect(detectAutoSpecialEvent("2026-11-08")).toBeNull();
    expect(detectAutoSpecialEvent("2027-01-14")).toBe("global_games");
    expect(detectAutoSpecialEvent("2027-01-15")).toBeNull();
    expect(detectAutoSpecialEvent("2027-01-17")).toBe("global_games");
  });

  it("enforces Admin overrides (enabled/disabled & custom date ranges) with highest precedence", () => {
    const overrides: SpecialEventOverridesMap = {
      christmas_day: { startDate: "2026-12-24", endDate: "2026-12-26", enabled: true },
      play_in: { enabled: false },
      nba_cup: { startDate: "2026-12-13", endDate: "2026-12-14", enabled: true },
    };

    const schedule = resolveSpecialEventSchedule(overrides);
    expect(schedule.christmas_day.source).toBe("admin_override");
    expect(getEventActiveDaysCount(schedule.christmas_day)).toBe(3);
    expect(detectAutoSpecialEvent("2026-12-24", overrides)).toBe("christmas_day");
    expect(detectAutoSpecialEvent("2026-12-26", overrides)).toBe("christmas_day");

    // Disabled Play-In falls back to Playoffs during Play-In dates
    expect(getEventTimelineStatus(schedule.play_in, "2027-04-14")).toBe("disabled");
    expect(isEventActiveOnDate(schedule.play_in, "2027-04-14")).toBe(false);
    expect(detectAutoSpecialEvent("2027-04-14", overrides)).toBe("playoffs");

    // Admin custom date overrides live NBA Cup anchor
    const liveAnchors: SpecialEventDynamicAnchors = {
      seasonLabel: "2026-27",
      nbaCupFinalDate: "2026-12-11",
      liveSource: "nba_schedule_live",
    };
    expect(detectAutoSpecialEvent("2026-12-11", overrides, liveAnchors)).toBeNull();
    expect(detectAutoSpecialEvent("2026-12-13", overrides, liveAnchors)).toBe("nba_cup");

    // Manual forced mode & off mode still work cleanly
    expect(resolveActiveSpecialEvent("off", "2026-12-25", overrides)).toBeNull();
    expect(resolveActiveSpecialEvent("all_star", "2026-12-25", overrides)).toBe("all_star");
  });

  it("sanitizes inverted or malformed Admin date overrides safely", () => {
    const clean = sanitizeSpecialEventOverrides({
      rivals_week: { startDate: "2027-01-30", endDate: "2027-01-26", enabled: true },
      christmas_day: { startDate: "invalid-date", endDate: "2026-12-25" },
      unknown_event: { startDate: "2027-01-01", endDate: "2027-01-02" },
    });

    expect(clean.rivals_week).toEqual({
      enabled: true,
      startDate: "2027-01-26",
      endDate: "2027-01-30",
    });
    expect(clean.christmas_day).toEqual({
      startDate: "2026-12-25",
      endDate: "2026-12-25",
    });
    expect((clean as Record<string, unknown>).unknown_event).toBeUndefined();
  });
});
