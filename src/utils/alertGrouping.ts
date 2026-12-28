import type {
  GameDayAlertGroupingPolicy,
  MilestoneGroupedSubItem,
  MilestoneNotificationCategory,
} from '../types/nba';

/**
 * Orden de prioridad por defecto para consolidar hitos de un mismo jugador y partido.
 * El disparador que aparezca más arriba en esta lista actúa como fila principal
 * y absorbe por debajo al resto de disparadores del mismo jugador y encuentro.
 */
export const DEFAULT_GROUPING_PRIORITY_ORDER: string[] = [
  'careerHighEnabled',
  'seasonHighPtsEnabled',
  'tripleDoubleEnabled',
  'twentyTwentyEnabled',
  'scoringMilestoneEnabled',
  'gameScoreMilestoneEnabled',
  'threePointExplosionEnabled',
  'defenseMilestoneEnabled',
  'assistExplosionEnabled',
  'reboundExplosionEnabled',
  'orebExplosionEnabled',
  'efficiencySniperEnabled',
  'cleanPlaymakerEnabled',
  'plusMinusMilestoneEnabled',
  'doubleDoubleEnabled',
];

export const GROUPABLE_STAT_TRIGGER_KEYS = new Set<string>(
  DEFAULT_GROUPING_PRIORITY_ORDER
);

export function mapAlertIdToTriggerKey(notifId: string | null | undefined): string | null {
  const id = String(notifId || '');
  if (!id) return null;
  if (id.startsWith('pts:')) return 'scoringMilestoneEnabled';
  if (id.startsWith('shpts:')) return 'seasonHighPtsEnabled';
  if (id.startsWith('ch:')) return 'careerHighEnabled';
  if (id.startsWith('3pm:')) return 'threePointExplosionEnabled';
  if (id.startsWith('ast:')) return 'assistExplosionEnabled';
  if (id.startsWith('reb:')) return 'reboundExplosionEnabled';
  if (id.startsWith('oreb:')) return 'orebExplosionEnabled';
  if (id.startsWith('td:')) return 'tripleDoubleEnabled';
  if (id.startsWith('2020:')) return 'twentyTwentyEnabled';
  if (id.startsWith('dd:')) return 'doubleDoubleEnabled';
  if (id.startsWith('eff:')) return 'efficiencySniperEnabled';
  if (id.startsWith('clean:')) return 'cleanPlaymakerEnabled';
  if (id.startsWith('def:')) return 'defenseMilestoneEnabled';
  if (id.startsWith('gmsc:')) return 'gameScoreMilestoneEnabled';
  if (id.startsWith('pm:')) return 'plusMinusMilestoneEnabled';
  if (id.startsWith('tblow:')) return 'teamBlowoutEnabled';
  if (id.startsWith('heroic:bb:')) return 'heroicBuzzerEnabled';
  if (id.startsWith('heroic:ot:')) return 'heroicOtTieEnabled';
  if (id.startsWith('heroic:gw:')) return 'heroicGameWinnerEnabled';
  if (id.startsWith('heroic:dist:')) return 'heroicLongRangeEnabled';
  if (id.startsWith('cumpts:')) return 'cumPointsEnabled';
  if (id.startsWith('cum3p:')) return 'cum3pmEnabled';
  if (id.startsWith('cumreb:')) return 'cumRebEnabled';
  if (id.startsWith('cumoreb:')) return 'cumOrebEnabled';
  if (id.startsWith('cumast:')) return 'cumAstEnabled';
  if (id.startsWith('cumstl:')) return 'cumStlEnabled';
  if (id.startsWith('cumblk:')) return 'cumBlkEnabled';
  if (id.startsWith('twins:')) return 'teamSeasonWinsMilestoneEnabled';
  if (id.startsWith('imm')) return 'imminentMilestonesEnabled';
  if (id.startsWith('stk:') || id.startsWith('stkbrk:')) return 'streakMilestoneEnabled';
  if (
    id.startsWith('tstreak:') ||
    id.startsWith('tstreakbrk:') ||
    id.startsWith('tlossstreak:') ||
    id.startsWith('tstatstk:')
  ) {
    return 'teamWinStreakEnabled';
  }
  return null;
}

export function sanitizeGroupingPriorityOrder(raw: unknown): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const k = String(item || '').trim();
      if (!k || !GROUPABLE_STAT_TRIGGER_KEYS.has(k) || seen.has(k)) continue;
      seen.add(k);
      out.push(k);
    }
  }
  for (const defKey of DEFAULT_GROUPING_PRIORITY_ORDER) {
    if (!seen.has(defKey)) {
      seen.add(defKey);
      out.push(defKey);
    }
  }
  return out;
}

export interface GroupableAlertLike {
  id: string;
  category: MilestoneNotificationCategory;
  severity: 'epic' | 'high' | 'info';
  title: string;
  detail: string;
  badgeText: string;
  entityType: 'player' | 'team';
  entityId: string;
  eventId?: string;
  isImminent?: boolean;
  triggerKey?: string | null;
  mergedCount?: number;
  mergedItems?: MilestoneGroupedSubItem[];
  _priority?: number;
}

export const DEFAULT_GAMEDAY_GROUPING_POLICY: GameDayAlertGroupingPolicy = {
  dedupePlayerGame: true,
  noGroupTriggerKeys: [
    'heroicBuzzerEnabled',
    'heroicOtTieEnabled',
    'heroicGameWinnerEnabled',
    'heroicLongRangeEnabled',
  ],
  priorityTriggerKeys: [],
  groupingPriorityOrder: [...DEFAULT_GROUPING_PRIORITY_ORDER],
};

const SEVERITY_RANK: Record<'epic' | 'high' | 'info', number> = {
  epic: 3,
  high: 2,
  info: 1,
};

const EXEMPT_CATEGORIES = new Set<MilestoneNotificationCategory>([
  'heroic',
  'streak',
  'cumulative',
  'imminent',
]);

export function consolidatePlayerGameAlerts<T extends GroupableAlertLike>(
  alerts: T[],
  policy?: Partial<GameDayAlertGroupingPolicy> | null,
  options?: { appendExtraBadgesToDetail?: boolean }
): { alerts: T[]; collapsedCount: number } {
  if (!Array.isArray(alerts) || alerts.length === 0) {
    return { alerts: [], collapsedCount: 0 };
  }

  const dedupeEnabled = policy?.dedupePlayerGame !== false;
  if (!dedupeEnabled) {
    return {
      alerts: alerts.map((a) => ({ ...a })),
      collapsedCount: 0,
    };
  }

  const noGroupSet = new Set(
    Array.isArray(policy?.noGroupTriggerKeys)
      ? policy.noGroupTriggerKeys.map((k) => String(k || '').trim()).filter(Boolean)
      : DEFAULT_GAMEDAY_GROUPING_POLICY.noGroupTriggerKeys
  );

  const orderedTriggers = sanitizeGroupingPriorityOrder(policy?.groupingPriorityOrder);
  const rankByTrigger = new Map<string, number>();
  orderedTriggers.forEach((key, idx) => {
    rankByTrigger.set(key, idx);
  });

  type Entry = {
    item: T;
    idx: number;
    triggerKey: string | null;
    orderRank: number;
  };

  const groups = new Map<string, Entry[]>();
  const slots: Array<{ kind: 'single'; item: T } | { kind: 'group'; groupKey: string }> = [];

  for (let idx = 0; idx < alerts.length; idx += 1) {
    const item = alerts[idx];
    const resolvedTriggerKey = item.triggerKey || mapAlertIdToTriggerKey(item.id);
    const canConsolidate =
      item.entityType === 'player' &&
      Boolean(item.eventId) &&
      !item.isImminent &&
      !EXEMPT_CATEGORIES.has(item.category) &&
      !(resolvedTriggerKey && noGroupSet.has(resolvedTriggerKey));

    if (!canConsolidate) {
      slots.push({ kind: 'single', item: { ...item } });
      continue;
    }

    const groupKey = `${item.entityId}:${item.eventId}`;
    let list = groups.get(groupKey);
    if (!list) {
      list = [];
      groups.set(groupKey, list);
      slots.push({ kind: 'group', groupKey });
    }
    const orderRank =
      resolvedTriggerKey && rankByTrigger.has(resolvedTriggerKey)
        ? (rankByTrigger.get(resolvedTriggerKey) as number)
        : 999;

    list.push({
      item,
      idx,
      triggerKey: resolvedTriggerKey,
      orderRank,
    });
  }

  let collapsedCount = 0;
  const appendToDetail = Boolean(options?.appendExtraBadgesToDetail);
  const resolvedGroups = new Map<string, T>();

  for (const [groupKey, entries] of groups.entries()) {
    if (entries.length === 1) {
      resolvedGroups.set(groupKey, { ...entries[0].item });
      continue;
    }

    const sorted = [...entries].sort((a, b) => {
      if (a.orderRank !== b.orderRank) return a.orderRank - b.orderRank;
      const sevDiff =
        (SEVERITY_RANK[b.item.severity] || 0) - (SEVERITY_RANK[a.item.severity] || 0);
      if (sevDiff !== 0) return sevDiff;
      const prioDiff = Number(b.item._priority || 0) - Number(a.item._priority || 0);
      if (prioDiff !== 0) return prioDiff;
      return a.idx - b.idx;
    });

    const primaryEntry = sorted[0];
    const absorbedEntries = sorted.slice(1);
    collapsedCount += absorbedEntries.length;

    const mergedItems: MilestoneGroupedSubItem[] = absorbedEntries.map((entry) => ({
      id: entry.item.id,
      category: entry.item.category,
      severity: entry.item.severity,
      title: entry.item.title,
      detail: entry.item.detail,
      badgeText: entry.item.badgeText,
      triggerKey: entry.triggerKey,
    }));

    let nextDetail = primaryEntry.item.detail;
    if (appendToDetail) {
      const extraBadges: string[] = [];
      for (const sub of absorbedEntries) {
        if (
          sub.item.badgeText &&
          sub.item.badgeText !== primaryEntry.item.badgeText &&
          !extraBadges.includes(sub.item.badgeText) &&
          extraBadges.length < 3
        ) {
          extraBadges.push(sub.item.badgeText);
        }
      }
      if (extraBadges.length > 0) {
        nextDetail = `${nextDetail} · También: ${extraBadges.join(' · ')}`;
      }
    }

    resolvedGroups.set(groupKey, {
      ...primaryEntry.item,
      detail: nextDetail,
      mergedCount: 1 + absorbedEntries.length,
      mergedItems,
    });
  }

  const out: T[] = [];
  for (const slot of slots) {
    if (slot.kind === 'single') {
      out.push(slot.item);
    } else {
      const winner = resolvedGroups.get(slot.groupKey);
      if (winner) out.push(winner);
    }
  }

  return { alerts: out, collapsedCount };
}
