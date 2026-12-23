import type {
  ActiveSection,
  MilestoneNotificationItem,
  PlayerSummary,
  ScoreboardGame,
  TeamSummary,
} from '../types/nba';
import {
  computeGlobalHubSummary,
  getGamesTodayIso,
  type GamesStorageState,
} from './gamesStorage';
import {
  evaluateScoutingRules,
  type ScoutingRule,
  type ScoutingRuleMatch,
} from './scoutingRulesEngine';

export const BROWSER_NOTIFS_PREFS_KEY = 'radarnba_browser_notifications_prefs_v1';
export const BROWSER_NOTIFS_SENT_KEY = 'radarnba_browser_notifications_sent_v1';
export const BROWSER_NOTIFS_HISTORY_KEY = 'radarnba_browser_notifications_history_v1';
export const BROWSER_NOTIFS_SEEN_AT_KEY = 'radarnba_browser_notifications_seen_at_v1';

export const BROWSER_NOTIFS_PREFS_EVENT = 'radarnba:browser-notifications-prefs';
export const BROWSER_NOTIFS_OPEN_EVENT = 'radarnba:browser-notifications-open';
export const BROWSER_NOTIFS_NAVIGATE_EVENT = 'radarnba:browser-notifications-navigate';

export type BrowserNotificationPermissionState =
  | 'default'
  | 'granted'
  | 'denied'
  | 'unsupported';

export type BrowserNotificationChannel =
  | 'daily_games'
  | 'scouting_rules'
  | 'milestones'
  | 'new_gameday'
  | 'test';

export type BrowserMilestoneSeverityFilter = 'epic' | 'high' | 'all';

export interface BrowserNotificationsPrefs {
  masterEnabled: boolean;
  dailyGamesReminder: boolean;
  /** Hora local (0-23) a partir de la cual se envía el recordatorio de juegos pendientes */
  gamesReminderHour: number;
  scoutingRulesAlerts: boolean;
  milestoneAlerts: boolean;
  milestonesOnlyFavorites: boolean;
  milestonesMinSeverity: BrowserMilestoneSeverityFilter;
  newGamedayReady: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: number; // 0-23
  quietHoursEnd: number; // 0-23
  silent: boolean;
}

export const DEFAULT_BROWSER_NOTIFICATIONS_PREFS: BrowserNotificationsPrefs = {
  masterEnabled: false,
  dailyGamesReminder: true,
  gamesReminderHour: 19,
  scoutingRulesAlerts: true,
  milestoneAlerts: true,
  milestonesOnlyFavorites: false,
  milestonesMinSeverity: 'high',
  newGamedayReady: true,
  quietHoursEnabled: true,
  quietHoursStart: 23,
  quietHoursEnd: 8,
  silent: false,
};

export interface BrowserNotificationTarget {
  section: ActiveSection;
  entityType?: 'player' | 'team';
  entityId?: string;
  dateIso?: string;
}

export interface BrowserNotificationCandidate {
  dedupeKey: string;
  channel: BrowserNotificationChannel;
  title: string;
  body: string;
  tag: string;
  target: BrowserNotificationTarget;
  /** Claves adicionales marcadas como enviadas cuando se agrupan varios avisos */
  coveredKeys?: string[];
}

export interface BrowserNotificationHistoryEntry {
  id: string;
  channel: BrowserNotificationChannel;
  title: string;
  body: string;
  sentAt: number;
  target: BrowserNotificationTarget;
}

export interface EvaluateBrowserNotificationsInput {
  prefs: BrowserNotificationsPrefs;
  sentLedger: Record<string, number>;
  now: Date;
  gamesEnabled: boolean;
  gamesState: GamesStorageState;
  todayGamesIso?: string;
  scoutingRules: ScoutingRule[];
  players: PlayerSummary[];
  teams: TeamSummary[];
  watchlistIds: Set<string>;
  milestoneItems: MilestoneNotificationItem[];
  scoreboard: ScoreboardGame[];
  maxPerCycle?: number;
}

function clampHour(value: unknown, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(23, Math.floor(n)));
}

export function normalizeBrowserNotificationsPrefs(
  raw: Partial<BrowserNotificationsPrefs> | null | undefined
): BrowserNotificationsPrefs {
  const src = raw && typeof raw === 'object' ? raw : {};
  const sev = src.milestonesMinSeverity;
  const milestonesMinSeverity: BrowserMilestoneSeverityFilter =
    sev === 'epic' || sev === 'high' || sev === 'all'
      ? sev
      : DEFAULT_BROWSER_NOTIFICATIONS_PREFS.milestonesMinSeverity;

  return {
    masterEnabled:
      typeof src.masterEnabled === 'boolean'
        ? src.masterEnabled
        : DEFAULT_BROWSER_NOTIFICATIONS_PREFS.masterEnabled,
    dailyGamesReminder:
      typeof src.dailyGamesReminder === 'boolean'
        ? src.dailyGamesReminder
        : DEFAULT_BROWSER_NOTIFICATIONS_PREFS.dailyGamesReminder,
    gamesReminderHour: clampHour(
      src.gamesReminderHour,
      DEFAULT_BROWSER_NOTIFICATIONS_PREFS.gamesReminderHour
    ),
    scoutingRulesAlerts:
      typeof src.scoutingRulesAlerts === 'boolean'
        ? src.scoutingRulesAlerts
        : DEFAULT_BROWSER_NOTIFICATIONS_PREFS.scoutingRulesAlerts,
    milestoneAlerts:
      typeof src.milestoneAlerts === 'boolean'
        ? src.milestoneAlerts
        : DEFAULT_BROWSER_NOTIFICATIONS_PREFS.milestoneAlerts,
    milestonesOnlyFavorites:
      typeof src.milestonesOnlyFavorites === 'boolean'
        ? src.milestonesOnlyFavorites
        : DEFAULT_BROWSER_NOTIFICATIONS_PREFS.milestonesOnlyFavorites,
    milestonesMinSeverity,
    newGamedayReady:
      typeof src.newGamedayReady === 'boolean'
        ? src.newGamedayReady
        : DEFAULT_BROWSER_NOTIFICATIONS_PREFS.newGamedayReady,
    quietHoursEnabled:
      typeof src.quietHoursEnabled === 'boolean'
        ? src.quietHoursEnabled
        : DEFAULT_BROWSER_NOTIFICATIONS_PREFS.quietHoursEnabled,
    quietHoursStart: clampHour(
      src.quietHoursStart,
      DEFAULT_BROWSER_NOTIFICATIONS_PREFS.quietHoursStart
    ),
    quietHoursEnd: clampHour(
      src.quietHoursEnd,
      DEFAULT_BROWSER_NOTIFICATIONS_PREFS.quietHoursEnd
    ),
    silent:
      typeof src.silent === 'boolean'
        ? src.silent
        : DEFAULT_BROWSER_NOTIFICATIONS_PREFS.silent,
  };
}

export function readBrowserNotificationsPrefs(): BrowserNotificationsPrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_BROWSER_NOTIFICATIONS_PREFS };
  try {
    const raw = window.localStorage.getItem(BROWSER_NOTIFS_PREFS_KEY);
    if (!raw) return { ...DEFAULT_BROWSER_NOTIFICATIONS_PREFS };
    return normalizeBrowserNotificationsPrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_BROWSER_NOTIFICATIONS_PREFS };
  }
}

export function persistBrowserNotificationsPrefs(
  prefs: BrowserNotificationsPrefs
): BrowserNotificationsPrefs {
  const normalized = normalizeBrowserNotificationsPrefs(prefs);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BROWSER_NOTIFS_PREFS_KEY, JSON.stringify(normalized));
      window.dispatchEvent(
        new CustomEvent(BROWSER_NOTIFS_PREFS_EVENT, { detail: normalized })
      );
    } catch {
      // Ignore storage quota errors
    }
  }
  return normalized;
}

export function readSentNotificationsLedger(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(BROWSER_NOTIFS_SENT_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function persistSentNotificationsLedger(
  ledger: Record<string, number>,
  nowMs = Date.now()
): void {
  if (typeof window === 'undefined') return;
  try {
    const cutoff = nowMs - 14 * 24 * 60 * 60 * 1000;
    const entries = Object.entries(ledger)
      .filter(([, ts]) => Number.isFinite(ts) && ts >= cutoff)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 220);
    const pruned: Record<string, number> = {};
    for (const [k, ts] of entries) {
      pruned[k] = ts;
    }
    window.localStorage.setItem(BROWSER_NOTIFS_SENT_KEY, JSON.stringify(pruned));
  } catch {
    // Ignore storage quota errors
  }
}

export function readNotificationHistory(): BrowserNotificationHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(BROWSER_NOTIFS_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is BrowserNotificationHistoryEntry =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof item.id === 'string' &&
              typeof item.title === 'string' &&
              typeof item.body === 'string' &&
              typeof item.sentAt === 'number'
          )
      )
      .slice(0, 25);
  } catch {
    return [];
  }
}

export function appendNotificationHistory(
  entry: BrowserNotificationHistoryEntry
): BrowserNotificationHistoryEntry[] {
  const prev = readNotificationHistory();
  const next = [entry, ...prev.filter((item) => item.id !== entry.id)].slice(0, 25);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BROWSER_NOTIFS_HISTORY_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function clearNotificationHistoryStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(BROWSER_NOTIFS_HISTORY_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function readHistorySeenAt(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(BROWSER_NOTIFS_SEEN_AT_KEY);
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function persistHistorySeenAt(ts = Date.now()): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BROWSER_NOTIFS_SEEN_AT_KEY, String(ts));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Comprueba si una hora local (0-23) cae dentro del horario silencioso configurado.
 * Soporta rangos nocturnos que cruzan medianoche (ej. 23 -> 8) y rangos diurnos (ej. 14 -> 17).
 */
export function isWithinQuietHours(
  localHour: number,
  enabled: boolean,
  startHour: number,
  endHour: number
): boolean {
  if (!enabled) return false;
  const h = ((Math.floor(localHour) % 24) + 24) % 24;
  const start = clampHour(startHour, 23);
  const end = clampHour(endHour, 8);
  if (start === end) return false;
  if (start < end) {
    return h >= start && h < end;
  }
  // Overnight wrap (e.g. 23..8)
  return h >= start || h < end;
}

export function isBrowserNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getBrowserNotificationPermission(): BrowserNotificationPermissionState {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  const perm = window.Notification.permission;
  if (perm === 'granted' || perm === 'denied' || perm === 'default') return perm;
  return 'default';
}

export function detectIOSNonStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua);
  if (!isIOS) return false;
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return !isStandalone;
}

export function openBrowserNotificationsModal(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(BROWSER_NOTIFS_OPEN_EVENT));
}

function getLatestCompletedScoreboardSummary(
  scoreboard: ScoreboardGame[]
): { dateIso: string; count: number; headline: string } | null {
  const completed = scoreboard.filter((g) => g.isCompleted && g.date);
  if (completed.length === 0) return null;
  let latestDate = '';
  for (const g of completed) {
    if (g.date && g.date > latestDate) latestDate = g.date;
  }
  if (!latestDate) return null;
  const gamesOfDate = completed.filter((g) => g.date === latestDate);
  const top = gamesOfDate[0];
  const sample = top
    ? `${top.awayAbbr} ${top.awayScore}-${top.homeScore} ${top.homeAbbr}`
    : '';
  const headline =
    gamesOfDate.length === 1
      ? `${sample} · Ya disponible en Jornadas.`
      : `${gamesOfDate.length} partidos cerrados (incl. ${sample}). Revisa las crónicas y boxscores.`;
  return { dateIso: latestDate, count: gamesOfDate.length, headline };
}

function matchesMilestoneSeverity(
  severity: MilestoneNotificationItem['severity'],
  minSeverity: BrowserMilestoneSeverityFilter
): boolean {
  if (minSeverity === 'all') return true;
  if (minSeverity === 'high') return severity === 'epic' || severity === 'high';
  return severity === 'epic';
}

function isEntityInWatchlist(
  item: Pick<MilestoneNotificationItem, 'entityType' | 'entityId' | 'teamAbbr'>,
  watchlistIds: Set<string>
): boolean {
  if (watchlistIds.size === 0) return false;
  if (item.entityType === 'player') {
    return (
      watchlistIds.has(`player:${item.entityId}`) ||
      watchlistIds.has(`team:${item.teamAbbr.toUpperCase()}`)
    );
  }
  return (
    watchlistIds.has(`team:${item.entityId.toUpperCase()}`) ||
    watchlistIds.has(`team:${item.teamAbbr.toUpperCase()}`)
  );
}

function buildPendingGamesLabels(summary: ReturnType<typeof computeGlobalHubSummary>): string[] {
  const pending: string[] = [];
  if (!summary.mysteryDoneToday) pending.push('Jugador Misterioso');
  if (!summary.gridDoneToday) pending.push('Rejilla 3×3');
  if (!summary.quinielaPickedToday) pending.push('Quiniela');
  if (!summary.contractDraftDoneToday) pending.push('Contrato/Draft');
  if (!summary.blindShotDoneToday) pending.push('Tiro a Ciegas');
  return pending;
}

/**
 * Evaluador determinista puro que devuelve los avisos listos para disparar en el navegador
 * respetando preferencias granulares, horario silencioso, deduplicación y tope anti-spam.
 */
export function evaluateBrowserNotificationCandidates(
  input: EvaluateBrowserNotificationsInput
): BrowserNotificationCandidate[] {
  const {
    prefs,
    sentLedger,
    now,
    gamesEnabled,
    gamesState,
    scoutingRules,
    players,
    teams,
    watchlistIds,
    milestoneItems,
    scoreboard,
    maxPerCycle = 2,
  } = input;

  if (!prefs.masterEnabled) return [];

  const localHour = now.getHours();
  if (
    isWithinQuietHours(
      localHour,
      prefs.quietHoursEnabled,
      prefs.quietHoursStart,
      prefs.quietHoursEnd
    )
  ) {
    return [];
  }

  const candidates: BrowserNotificationCandidate[] = [];

  // 1. Recordatorio de Juegos NBA diarios pendientes
  if (gamesEnabled && prefs.dailyGamesReminder && localHour >= prefs.gamesReminderHour) {
    const todayIso = input.todayGamesIso || getGamesTodayIso();
    const dedupeKey = `daily_games:${todayIso}`;
    if (!sentLedger[dedupeKey]) {
      const summary = computeGlobalHubSummary(gamesState, todayIso);
      if (summary.pendingDailyCount > 0) {
        const labels = buildPendingGamesLabels(summary);
        const listPreview = labels.slice(0, 3).join(', ');
        const extra = labels.length > 3 ? ` y ${labels.length - 3} más` : '';
        candidates.push({
          dedupeKey,
          channel: 'daily_games',
          title: `Juegos NBA · ${summary.pendingDailyCount} reto${
            summary.pendingDailyCount === 1 ? '' : 's'
          } pendiente${summary.pendingDailyCount === 1 ? '' : 's'} hoy`,
          body: `Te faltan: ${listPreview}${extra}.${
            summary.bestActiveStreak > 0
              ? ` Mantén tu racha de ${summary.bestActiveStreak} días.`
              : ''
          }`,
          tag: `radarnba-games-${todayIso}`,
          target: { section: 'games' },
        });
      }
    }
  }

  // 2. Reglas de Scouting personalizadas de Mi NBA
  if (prefs.scoutingRulesAlerts && scoutingRules.some((r) => r.enabled)) {
    const matches: ScoutingRuleMatch[] = evaluateScoutingRules({
      rules: scoutingRules,
      players,
      teams,
      watchlistIds,
    });
    const freshMatches = matches.filter((m) => {
      const key = `scouting:${m.ruleId}:${m.entityId}:${m.lastGameDate}`;
      return !sentLedger[key];
    });

    if (freshMatches.length === 1) {
      const m = freshMatches[0];
      const key = `scouting:${m.ruleId}:${m.entityId}:${m.lastGameDate}`;
      candidates.push({
        dedupeKey: key,
        channel: 'scouting_rules',
        title: `Mi NBA · ${m.entityName} (${m.teamAbbr})`,
        body: `${m.ruleName}: ${m.headline}`,
        tag: `radarnba-scouting-${m.ruleId}`,
        target: {
          section: 'my_nba',
          entityType: m.entityType,
          entityId: m.entityId,
        },
      });
    } else if (freshMatches.length > 1) {
      const coveredKeys = freshMatches.map(
        (m) => `scouting:${m.ruleId}:${m.entityId}:${m.lastGameDate}`
      );
      const top = freshMatches[0];
      candidates.push({
        dedupeKey: coveredKeys[0],
        coveredKeys,
        channel: 'scouting_rules',
        title: `Mi NBA · ${freshMatches.length} alertas de tus Reglas de Scouting`,
        body: `${top.entityName} (${top.headline}) y ${
          freshMatches.length - 1
        } coincidencia${freshMatches.length - 1 === 1 ? '' : 's'} más.`,
        tag: 'radarnba-scouting-batch',
        target: { section: 'my_nba' },
      });
    }
  }

  // 3. Hitos NBA destacados (/api/nba/notifications)
  if (prefs.milestoneAlerts && milestoneItems.length > 0) {
    const eligible = milestoneItems.filter((item) => {
      if (!matchesMilestoneSeverity(item.severity, prefs.milestonesMinSeverity)) {
        return false;
      }
      if (prefs.milestonesOnlyFavorites && !isEntityInWatchlist(item, watchlistIds)) {
        return false;
      }
      return !sentLedger[`milestone:${item.id}`];
    });

    if (eligible.length === 1) {
      const item = eligible[0];
      candidates.push({
        dedupeKey: `milestone:${item.id}`,
        channel: 'milestones',
        title: `Hito NBA · ${item.entityName} (${item.teamAbbr})`,
        body: `${item.title}${item.detail ? ` — ${item.detail}` : ''}`,
        tag: `radarnba-milestone-${item.id}`,
        target: {
          section: 'gameday',
          entityType: item.entityType,
          entityId: item.entityId,
          dateIso: item.date,
        },
      });
    } else if (eligible.length > 1) {
      const coveredKeys = eligible.map((item) => `milestone:${item.id}`);
      const first = eligible[0];
      candidates.push({
        dedupeKey: coveredKeys[0],
        coveredKeys,
        channel: 'milestones',
        title: `${eligible.length} hitos NBA destacados`,
        body: `${first.entityName}: ${first.title} y ${eligible.length - 1} más.`,
        tag: 'radarnba-milestones-batch',
        target: { section: 'gameday', dateIso: first.date },
      });
    }
  }

  // 4. Nueva jornada NBA consolidada
  if (prefs.newGamedayReady) {
    const latest = getLatestCompletedScoreboardSummary(scoreboard);
    if (latest) {
      const key = `gameday:${latest.dateIso}`;
      if (!sentLedger[key]) {
        const [y, m, d] = latest.dateIso.split('-');
        const dateLabel = d && m && y ? `${d}/${m}` : latest.dateIso;
        candidates.push({
          dedupeKey: key,
          channel: 'new_gameday',
          title: `Jornada NBA del ${dateLabel} lista`,
          body: latest.headline,
          tag: `radarnba-gameday-${latest.dateIso}`,
          target: { section: 'gameday', dateIso: latest.dateIso },
        });
      }
    }
  }

  return candidates.slice(0, Math.max(1, maxPerCycle));
}

/**
 * Envía una notificación nativa usando el Service Worker PWA cuando está activo
 * (estándar recomendado en móvil/standalone) o `new Notification(...)` como respaldo seguro.
 */
export async function dispatchNativeBrowserNotification(
  candidate: BrowserNotificationCandidate,
  options: { silent?: boolean } = {}
): Promise<boolean> {
  if (!isBrowserNotificationSupported()) return false;
  if (window.Notification.permission !== 'granted') return false;

  const notifOptions: NotificationOptions = {
    body: candidate.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: candidate.tag,
    silent: Boolean(options.silent),
    data: { target: candidate.target },
  };

  // Prefer ServiceWorkerRegistration.showNotification when SW is active
  try {
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(candidate.title, notifOptions);
        return true;
      }
    }
  } catch {
    // Fall back to direct window.Notification constructor
  }

  try {
    const notif = new window.Notification(candidate.title, notifOptions);
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore focus errors in restricted frames
      }
      window.dispatchEvent(
        new CustomEvent(BROWSER_NOTIFS_NAVIGATE_EVENT, {
          detail: candidate.target,
        })
      );
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

export function formatHourLabelEs(hour: number): string {
  const h = clampHour(hour, 0);
  return `${String(h).padStart(2, '0')}:00`;
}
