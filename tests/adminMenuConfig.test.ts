import { describe, it, expect } from "vitest";
import {
  ADMIN_MENU_CATALOG,
  ADMIN_MENU_GROUPS,
  ADMIN_MENU_ITEM_BY_ID,
  DEFAULT_ADMIN_MENU_ORDER,
  isDefaultAdminMenuOrder,
  isValidAdminZoneSection,
  moveAdminMenuItemByOffset,
  normalizeAdminMenuOrder,
  normalizeAdminMenuOrderConfig,
  reorderAdminMenuList,
  type AdminZoneSection,
} from "../src/utils/adminMenuConfig";

describe("adminMenuConfig", () => {
  it("defines 17 coherent Admin sections grouped into 5 similarity groups", () => {
    expect(ADMIN_MENU_GROUPS).toHaveLength(5);
    expect(ADMIN_MENU_CATALOG).toHaveLength(17);
    expect(DEFAULT_ADMIN_MENU_ORDER).toHaveLength(17);

    const groupIds = new Set(ADMIN_MENU_GROUPS.map((g) => g.id));
    for (const item of ADMIN_MENU_CATALOG) {
      expect(groupIds.has(item.groupId)).toBe(true);
      expect(ADMIN_MENU_ITEM_BY_ID[item.id]).toEqual(item);
      expect(isValidAdminZoneSection(item.id)).toBe(true);
    }

    // Verify dedicated split sections exist in coherent groups
    expect(ADMIN_MENU_ITEM_BY_ID.web_config.groupId).toBe("web_content");
    expect(ADMIN_MENU_ITEM_BY_ID.special_events.groupId).toBe("web_content");
    expect(ADMIN_MENU_ITEM_BY_ID.experience_metrics.groupId).toBe("analytics_cards");
    expect(ADMIN_MENU_ITEM_BY_ID.security.groupId).toBe("system_security");
    expect(ADMIN_MENU_ITEM_BY_ID.fantasy.groupId).toBe("private");
  });

  it("normalizes order by deduplicating, dropping invalid IDs, and appending missing sections", () => {
    const raw = [
      "security",
      "special_events",
      "security",
      "non_existent_tab",
      123,
      "fantasy",
    ];
    const normalized = normalizeAdminMenuOrder(raw);

    expect(normalized).toHaveLength(DEFAULT_ADMIN_MENU_ORDER.length);
    expect(normalized.slice(0, 3)).toEqual(["security", "special_events", "fantasy"]);
    expect(new Set(normalized).size).toBe(DEFAULT_ADMIN_MENU_ORDER.length);
    // Remaining items should follow canonical similarity order
    const remainder = normalized.slice(3);
    const expectedRemainder = DEFAULT_ADMIN_MENU_ORDER.filter(
      (id) => id !== "security" && id !== "special_events" && id !== "fantasy"
    );
    expect(remainder).toEqual(expectedRemainder);
  });

  it("normalizes invalid or missing config payloads safely", () => {
    expect(normalizeAdminMenuOrderConfig(null)).toEqual({
      order: [...DEFAULT_ADMIN_MENU_ORDER],
      updatedAt: 0,
    });
    expect(normalizeAdminMenuOrderConfig({ order: ["games"], updatedAt: 1700000000 })).toEqual({
      order: normalizeAdminMenuOrder(["games"]),
      updatedAt: 1700000000,
    });
    expect(normalizeAdminMenuOrderConfig({ order: "bad", updatedAt: Number.NaN })).toEqual({
      order: [...DEFAULT_ADMIN_MENU_ORDER],
      updatedAt: 0,
    });
  });

  it("distinguishes default similarity order from custom user order", () => {
    expect(isDefaultAdminMenuOrder([...DEFAULT_ADMIN_MENU_ORDER])).toBe(true);
    const swapped = moveAdminMenuItemByOffset(DEFAULT_ADMIN_MENU_ORDER, "daily_summary", -1);
    expect(isDefaultAdminMenuOrder(swapped)).toBe(false);
    expect(isDefaultAdminMenuOrder(["fantasy"])).toBe(false);
  });

  it("reorders items via drag-and-drop without mutating the source array", () => {
    const source: AdminZoneSection[] = [...DEFAULT_ADMIN_MENU_ORDER];
    const reordered = reorderAdminMenuList(source, "special_events", "fantasy");

    expect(source).toEqual([...DEFAULT_ADMIN_MENU_ORDER]);
    expect(reordered[0]).toBe("special_events");
    expect(reordered[1]).toBe("fantasy");
    expect(reordered).toHaveLength(source.length);

    // Same source and target returns shallow copy in same order
    expect(reorderAdminMenuList(source, "security", "security")).toEqual(source);
  });

  it("moves items by offset (-1 / +1) and clamps at list boundaries", () => {
    const first = DEFAULT_ADMIN_MENU_ORDER[0];
    const last = DEFAULT_ADMIN_MENU_ORDER[DEFAULT_ADMIN_MENU_ORDER.length - 1];

    expect(moveAdminMenuItemByOffset(DEFAULT_ADMIN_MENU_ORDER, first, -1)).toEqual([
      ...DEFAULT_ADMIN_MENU_ORDER,
    ]);
    expect(moveAdminMenuItemByOffset(DEFAULT_ADMIN_MENU_ORDER, last, 1)).toEqual([
      ...DEFAULT_ADMIN_MENU_ORDER,
    ]);

    const movedRight = moveAdminMenuItemByOffset(DEFAULT_ADMIN_MENU_ORDER, first, 1);
    expect(movedRight[0]).toBe(DEFAULT_ADMIN_MENU_ORDER[1]);
    expect(movedRight[1]).toBe(first);

    const movedLeft = moveAdminMenuItemByOffset(DEFAULT_ADMIN_MENU_ORDER, last, -1);
    expect(movedLeft[movedLeft.length - 2]).toBe(last);
    expect(movedLeft[movedLeft.length - 1]).toBe(
      DEFAULT_ADMIN_MENU_ORDER[DEFAULT_ADMIN_MENU_ORDER.length - 2]
    );
  });
});
