export type RecentHistoryEntry =
  | {
      kind: 'player';
      key: string;
      id: string;
      name: string;
      teamAbbr: string;
      subtitle?: string;
      visitedAt: number;
    }
  | {
      kind: 'team';
      key: string;
      id: string;
      abbr: string;
      name: string;
      subtitle?: string;
      visitedAt: number;
    }
  | {
      kind: 'game';
      key: string;
      eventId: string;
      date: string;
      awayAbbr: string;
      homeAbbr: string;
      awayScore: number | null;
      homeScore: number | null;
      label: string;
      visitedAt: number;
    };

export type RecentHistoryInput =
  | Omit<Extract<RecentHistoryEntry, { kind: 'player' }>, 'key' | 'visitedAt'>
  | Omit<Extract<RecentHistoryEntry, { kind: 'team' }>, 'key' | 'visitedAt'>
  | Omit<Extract<RecentHistoryEntry, { kind: 'game' }>, 'key' | 'visitedAt'>;

const STORAGE_RECENT_HISTORY_KEY = 'radarnba_recent_history_v1';
export const MAX_RECENT_HISTORY_ITEMS = 8;

function sanitizeEntry(raw: unknown): RecentHistoryEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const visitedAt =
    typeof r.visitedAt === 'number' && Number.isFinite(r.visitedAt)
      ? r.visitedAt
      : Date.now();

  if (r.kind === 'player') {
    const id = typeof r.id === 'string' ? r.id.trim() : '';
    const name = typeof r.name === 'string' ? r.name.trim() : '';
    if (!id || !name) return null;
    return {
      kind: 'player',
      key: `player:${id}`,
      id,
      name,
      teamAbbr: typeof r.teamAbbr === 'string' ? r.teamAbbr.trim() : '',
      subtitle: typeof r.subtitle === 'string' ? r.subtitle.trim() : undefined,
      visitedAt,
    };
  }

  if (r.kind === 'team') {
    const id = typeof r.id === 'string' ? r.id.trim() : '';
    const abbr = typeof r.abbr === 'string' ? r.abbr.trim() : '';
    const name = typeof r.name === 'string' ? r.name.trim() : '';
    if (!id || !name) return null;
    return {
      kind: 'team',
      key: `team:${id}`,
      id,
      abbr,
      name,
      subtitle: typeof r.subtitle === 'string' ? r.subtitle.trim() : undefined,
      visitedAt,
    };
  }

  if (r.kind === 'game') {
    const eventId = typeof r.eventId === 'string' ? r.eventId.trim() : '';
    const date = typeof r.date === 'string' ? r.date.trim() : '';
    const awayAbbr = typeof r.awayAbbr === 'string' ? r.awayAbbr.trim() : '';
    const homeAbbr = typeof r.homeAbbr === 'string' ? r.homeAbbr.trim() : '';
    if (!eventId || (!awayAbbr && !homeAbbr)) return null;
    const awayScore =
      typeof r.awayScore === 'number' && Number.isFinite(r.awayScore)
        ? r.awayScore
        : null;
    const homeScore =
      typeof r.homeScore === 'number' && Number.isFinite(r.homeScore)
        ? r.homeScore
        : null;
    const label =
      typeof r.label === 'string' && r.label.trim()
        ? r.label.trim()
        : awayScore !== null && homeScore !== null
        ? `${awayAbbr} ${awayScore} - ${homeScore} ${homeAbbr}`
        : `${awayAbbr} @ ${homeAbbr}`;
    return {
      kind: 'game',
      key: `game:${eventId}`,
      eventId,
      date,
      awayAbbr,
      homeAbbr,
      awayScore,
      homeScore,
      label,
      visitedAt,
    };
  }

  return null;
}

export function loadRecentHistory(): RecentHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_RECENT_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const list: RecentHistoryEntry[] = [];
    for (const item of parsed) {
      const clean = sanitizeEntry(item);
      if (!clean || seen.has(clean.key)) continue;
      seen.add(clean.key);
      list.push(clean);
      if (list.length >= MAX_RECENT_HISTORY_ITEMS) break;
    }
    return list;
  } catch {
    return [];
  }
}

export function saveRecentHistory(entries: RecentHistoryEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_RECENT_HISTORY_KEY,
      JSON.stringify(entries.slice(0, MAX_RECENT_HISTORY_ITEMS))
    );
  } catch {
    // Ignore private-mode / quota localStorage errors
  }
}

export function pushRecentHistoryEntry(
  current: RecentHistoryEntry[],
  input: RecentHistoryInput
): RecentHistoryEntry[] {
  const now = Date.now();
  let nextEntry: RecentHistoryEntry;
  if (input.kind === 'player') {
    nextEntry = {
      ...input,
      key: `player:${input.id}`,
      visitedAt: now,
    };
  } else if (input.kind === 'team') {
    nextEntry = {
      ...input,
      key: `team:${input.id}`,
      visitedAt: now,
    };
  } else {
    nextEntry = {
      ...input,
      key: `game:${input.eventId}`,
      visitedAt: now,
    };
  }

  const deduped = [
    nextEntry,
    ...current.filter((item) => item.key !== nextEntry.key),
  ].slice(0, MAX_RECENT_HISTORY_ITEMS);

  saveRecentHistory(deduped);
  return deduped;
}

export function clearRecentHistoryStorage(): RecentHistoryEntry[] {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORAGE_RECENT_HISTORY_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  return [];
}
