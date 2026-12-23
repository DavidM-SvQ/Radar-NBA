import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  MilestoneNotificationItem,
  PlayerSummary,
  ScoreboardGame,
  TeamSummary,
} from '../types/nba';
import {
  BROWSER_NOTIFS_NAVIGATE_EVENT,
  BROWSER_NOTIFS_PREFS_EVENT,
  appendNotificationHistory,
  clearNotificationHistoryStorage,
  detectIOSNonStandalone,
  dispatchNativeBrowserNotification,
  evaluateBrowserNotificationCandidates,
  getBrowserNotificationPermission,
  isBrowserNotificationSupported,
  isWithinQuietHours,
  persistBrowserNotificationsPrefs,
  persistHistorySeenAt,
  persistSentNotificationsLedger,
  readBrowserNotificationsPrefs,
  readHistorySeenAt,
  readNotificationHistory,
  readSentNotificationsLedger,
  type BrowserNotificationHistoryEntry,
  type BrowserNotificationPermissionState,
  type BrowserNotificationTarget,
  type BrowserNotificationsPrefs,
} from '../utils/browserNotificationsEngine';
import { loadGamesStorageState } from '../utils/gamesStorage';
import { fetchPublicMilestoneNotifications } from '../utils/publicConfigClient';
import { loadScoutingRules } from '../utils/scoutingRulesEngine';

export interface UseBrowserNotificationsParams {
  players: PlayerSummary[];
  teams: TeamSummary[];
  scoreboard: ScoreboardGame[];
  watchlistIds: Set<string>;
  gamesEnabled: boolean;
  onNavigateTarget: (target: BrowserNotificationTarget) => void;
}

export interface BrowserNotificationsCheckResult {
  sentCount: number;
  reason: 'sent' | 'disabled' | 'no_permission' | 'quiet_hours' | 'up_to_date';
}

export function useBrowserNotifications({
  players,
  teams,
  scoreboard,
  watchlistIds,
  gamesEnabled,
  onNavigateTarget,
}: UseBrowserNotificationsParams) {
  const supported = useMemo(() => isBrowserNotificationSupported(), []);
  const isIOSNonStandalone = useMemo(() => detectIOSNonStandalone(), []);

  const [permission, setPermission] = useState<BrowserNotificationPermissionState>(() =>
    getBrowserNotificationPermission()
  );
  const [prefs, setPrefs] = useState<BrowserNotificationsPrefs>(() =>
    readBrowserNotificationsPrefs()
  );
  const [history, setHistory] = useState<BrowserNotificationHistoryEntry[]>(() =>
    readNotificationHistory()
  );
  const [seenAt, setSeenAt] = useState<number>(() => readHistorySeenAt());
  const [milestoneItems, setMilestoneItems] = useState<MilestoneNotificationItem[]>([]);

  const checkingRef = useRef(false);

  // Sync prefs across components if updated from anywhere
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPrefsChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<BrowserNotificationsPrefs>).detail;
      if (detail) {
        setPrefs(detail);
      } else {
        setPrefs(readBrowserNotificationsPrefs());
      }
    };
    window.addEventListener(BROWSER_NOTIFS_PREFS_EVENT, onPrefsChanged);
    return () => {
      window.removeEventListener(BROWSER_NOTIFS_PREFS_EVENT, onPrefsChanged);
    };
  }, []);

  // Handle clicking on a native browser notification
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onNavigate = (ev: Event) => {
      const target = (ev as CustomEvent<BrowserNotificationTarget>).detail;
      if (target && target.section) {
        onNavigateTarget(target);
      }
    };
    window.addEventListener(BROWSER_NOTIFS_NAVIGATE_EVENT, onNavigate);
    return () => {
      window.removeEventListener(BROWSER_NOTIFS_NAVIGATE_EVENT, onNavigate);
    };
  }, [onNavigateTarget]);

  // Fetch milestone notifications lazily only when browser notifications & milestone channel are enabled
  useEffect(() => {
    if (!prefs.masterEnabled || !prefs.milestoneAlerts || permission !== 'granted') {
      return;
    }
    let cancelled = false;
    void fetchPublicMilestoneNotifications(false).then((payload) => {
      if (!cancelled && payload?.enabled && Array.isArray(payload.notifications)) {
        setMilestoneItems(payload.notifications);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [prefs.masterEnabled, prefs.milestoneAlerts, permission]);

  const updatePrefs = useCallback(
    (patch: Partial<BrowserNotificationsPrefs>) => {
      setPrefs((prev) => persistBrowserNotificationsPrefs({ ...prev, ...patch }));
    },
    []
  );

  const runCheck = useCallback(
    async (opts?: { forceFetchMilestones?: boolean }): Promise<BrowserNotificationsCheckResult> => {
      if (checkingRef.current) {
        return { sentCount: 0, reason: 'up_to_date' };
      }
      const currentPerm = getBrowserNotificationPermission();
      setPermission(currentPerm);

      if (!prefs.masterEnabled) {
        return { sentCount: 0, reason: 'disabled' };
      }
      if (currentPerm !== 'granted') {
        return { sentCount: 0, reason: 'no_permission' };
      }

      const now = new Date();
      if (
        isWithinQuietHours(
          now.getHours(),
          prefs.quietHoursEnabled,
          prefs.quietHoursStart,
          prefs.quietHoursEnd
        )
      ) {
        return { sentCount: 0, reason: 'quiet_hours' };
      }

      checkingRef.current = true;
      try {
        let milestones = milestoneItems;
        if (prefs.milestoneAlerts && (opts?.forceFetchMilestones || milestones.length === 0)) {
          const payload = await fetchPublicMilestoneNotifications(Boolean(opts?.forceFetchMilestones));
          if (payload?.enabled && Array.isArray(payload.notifications)) {
            milestones = payload.notifications;
            setMilestoneItems(milestones);
          }
        }

        const ledger = readSentNotificationsLedger();
        const gamesState = loadGamesStorageState();
        const scoutingRules = loadScoutingRules();

        const candidates = evaluateBrowserNotificationCandidates({
          prefs,
          sentLedger: ledger,
          now,
          gamesEnabled,
          gamesState,
          scoutingRules,
          players,
          teams,
          watchlistIds,
          milestoneItems: milestones,
          scoreboard,
          maxPerCycle: 2,
        });

        if (candidates.length === 0) {
          return { sentCount: 0, reason: 'up_to_date' };
        }

        let sentCount = 0;
        const nowMs = Date.now();
        const nextLedger = { ...ledger };
        let nextHistory = readNotificationHistory();

        for (const candidate of candidates) {
          const ok = await dispatchNativeBrowserNotification(candidate, {
            silent: prefs.silent,
          });
          if (ok) {
            sentCount += 1;
            nextLedger[candidate.dedupeKey] = nowMs;
            if (candidate.coveredKeys) {
              for (const k of candidate.coveredKeys) {
                nextLedger[k] = nowMs;
              }
            }
            nextHistory = appendNotificationHistory({
              id: `${candidate.dedupeKey}:${nowMs}`,
              channel: candidate.channel,
              title: candidate.title,
              body: candidate.body,
              sentAt: nowMs,
              target: candidate.target,
            });
          }
        }

        if (sentCount > 0) {
          persistSentNotificationsLedger(nextLedger, nowMs);
          setHistory(nextHistory);
          return { sentCount, reason: 'sent' };
        }
        return { sentCount: 0, reason: 'up_to_date' };
      } finally {
        checkingRef.current = false;
      }
    },
    [
      prefs,
      milestoneItems,
      gamesEnabled,
      players,
      teams,
      watchlistIds,
      scoreboard,
    ]
  );

  // Automatic evaluation when data loads + every 15 minutes + on tab focus
  useEffect(() => {
    if (!prefs.masterEnabled || permission !== 'granted') return;
    if (players.length === 0 && teams.length === 0 && scoreboard.length === 0) return;

    const initialTimer = window.setTimeout(() => {
      void runCheck();
    }, 3500);

    const intervalId = window.setInterval(() => {
      void runCheck();
    }, 15 * 60 * 1000);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void runCheck();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [prefs.masterEnabled, permission, players.length, teams.length, scoreboard.length, runCheck]);

  const requestPermissionAndEnable = useCallback(async (): Promise<BrowserNotificationPermissionState> => {
    if (!isBrowserNotificationSupported()) {
      setPermission('unsupported');
      return 'unsupported';
    }
    try {
      const result = await window.Notification.requestPermission();
      const nextPerm: BrowserNotificationPermissionState =
        result === 'granted' || result === 'denied' ? result : 'default';
      setPermission(nextPerm);
      if (nextPerm === 'granted') {
        const nextPrefs = persistBrowserNotificationsPrefs({
          ...prefs,
          masterEnabled: true,
        });
        setPrefs(nextPrefs);

        const nowMs = Date.now();
        const welcomeCandidate = {
          dedupeKey: `welcome:${nowMs}`,
          channel: 'test' as const,
          title: 'Avisos de RadarNBA activados',
          body: 'Recibirás aquí tus recordatorios de Juegos NBA, alertas de Mi NBA, hitos y jornadas.',
          tag: 'radarnba-welcome',
          target: { section: 'home' as const },
        };
        const sent = await dispatchNativeBrowserNotification(welcomeCandidate, {
          silent: nextPrefs.silent,
        });
        if (sent) {
          setHistory(
            appendNotificationHistory({
              id: welcomeCandidate.dedupeKey,
              channel: 'test',
              title: welcomeCandidate.title,
              body: welcomeCandidate.body,
              sentAt: nowMs,
              target: welcomeCandidate.target,
            })
          );
        }
      }
      return nextPerm;
    } catch {
      const current = getBrowserNotificationPermission();
      setPermission(current);
      return current;
    }
  }, [prefs]);

  const sendTestNotification = useCallback(async (): Promise<boolean> => {
    if (getBrowserNotificationPermission() !== 'granted') return false;
    const nowMs = Date.now();
    const candidate = {
      dedupeKey: `test:${nowMs}`,
      channel: 'test' as const,
      title: 'Prueba de aviso · RadarNBA',
      body: 'Las notificaciones de tu navegador están funcionando correctamente. Pulsa para volver a RadarNBA.',
      tag: 'radarnba-test',
      target: { section: 'home' as const },
    };
    const ok = await dispatchNativeBrowserNotification(candidate, {
      silent: prefs.silent,
    });
    if (ok) {
      setHistory(
        appendNotificationHistory({
          id: candidate.dedupeKey,
          channel: 'test',
          title: candidate.title,
          body: candidate.body,
          sentAt: nowMs,
          target: candidate.target,
        })
      );
    }
    return ok;
  }, [prefs.silent]);

  const clearHistory = useCallback(() => {
    clearNotificationHistoryStorage();
    setHistory([]);
  }, []);

  const markHistorySeen = useCallback(() => {
    const nowMs = Date.now();
    persistHistorySeenAt(nowMs);
    setSeenAt(nowMs);
  }, []);

  const unreadHistoryCount = useMemo(
    () => history.filter((item) => item.sentAt > seenAt).length,
    [history, seenAt]
  );

  const isActive = supported && permission === 'granted' && prefs.masterEnabled;

  return {
    supported,
    isIOSNonStandalone,
    permission,
    prefs,
    isActive,
    history,
    unreadHistoryCount,
    updatePrefs,
    requestPermissionAndEnable,
    sendTestNotification,
    checkNow: runCheck,
    clearHistory,
    markHistorySeen,
  };
}
