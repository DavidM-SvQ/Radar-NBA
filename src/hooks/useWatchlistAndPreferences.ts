import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AwardSeasonScope,
  ExperienceMode,
  PlayerSummary,
  SeasonMode,
  TeamSummary,
  ThresholdSettings,
} from '../types/nba';
import {
  clearRecentHistoryStorage,
  loadRecentHistory,
  pushRecentHistoryEntry,
  saveRecentHistory,
  type RecentHistoryEntry,
  type RecentHistoryInput,
} from '../utils/recentHistory';
import {
  STORAGE_EXP_MODE_KEY,
  STORAGE_SEASON_KEY,
  STORAGE_THRESHOLDS_KEY,
  STORAGE_WATCHLIST_KEY,
  loadSavedExperienceMode,
  loadSavedSeasonMode,
  loadSavedThresholds,
  loadSavedWatchlist,
} from '../components/app/appLazyViews';

const STORAGE_V3_SIDEBAR_KEY = 'radarnba_v3_sidebar_collapsed';
const STORAGE_V3_SCOREBOARD_KEY = 'radarnba_v3_scoreboard_open';

export function useWatchlistAndPreferences() {
  const [experienceMode, setExperienceMode] = useState<ExperienceMode>(
    loadSavedExperienceMode
  );
  const [v3SidebarCollapsed, setV3SidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_V3_SIDEBAR_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [v3ScoreboardOpen, setV3ScoreboardOpen] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_V3_SCOREBOARD_KEY);
      return stored === null ? true : stored === '1';
    } catch {
      return true;
    }
  });

  const handleToggleV3Sidebar = useCallback(() => {
    setV3SidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_V3_SIDEBAR_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const handleToggleV3Scoreboard = useCallback(() => {
    setV3ScoreboardOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_V3_SCOREBOARD_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const [seasonMode, setSeasonMode] = useState<SeasonMode>(loadSavedSeasonMode);
  const [settings, setSettings] = useState<ThresholdSettings>(loadSavedThresholds);
  const [watchlistIds, setWatchlistIds] = useState<Set<string>>(loadSavedWatchlist);
  const [onlyWatchlist, setOnlyWatchlist] = useState(false);

  const selectedSeasonTokens = useMemo(() => {
    const parts = String(seasonMode || '2027')
      .split(/[,+]/)
      .map((s) => s.trim())
      .filter(Boolean);
    return parts.length > 0 ? parts : ['2027'];
  }, [seasonMode]);

  const homeAwardsScope: AwardSeasonScope =
    selectedSeasonTokens[0] === '2026' ? '2026' : '2027';

  const handleToggleSeasonMode = useCallback(
    (seasonId: string) => {
      const current = String(seasonMode || '2027')
        .split(/[,+]/)
        .map((s) => s.trim())
        .filter(Boolean);

      let next: string[];
      if (current.includes(seasonId)) {
        if (current.length === 1) return; // Keep at least one season active
        next = current.filter((s) => s !== seasonId);
      } else {
        const set = new Set([...current, seasonId]);
        next = ['2027', '2026', '2025', '2024'].filter((s) => set.has(s));
      }
      setSeasonMode(next.join(','));
    },
    [seasonMode]
  );

  const handleToggleWatchlist = useCallback((entityKey: string) => {
    setWatchlistIds((prev) => {
      const next = new Set(prev);
      if (next.has(entityKey)) next.delete(entityKey);
      else next.add(entityKey);
      return next;
    });
  }, []);

  const [recentHistory, setRecentHistory] = useState<RecentHistoryEntry[]>(() =>
    loadRecentHistory()
  );

  const recordRecentEntry = useCallback((entry: RecentHistoryInput) => {
    setRecentHistory((prev) => {
      const next = pushRecentHistoryEntry(prev, entry);
      saveRecentHistory(next);
      return next;
    });
  }, []);

  const handleClearRecentHistory = useCallback(() => {
    clearRecentHistoryStorage();
    setRecentHistory([]);
  }, []);

  const handleRecordRecentGame = useCallback(
    (
      entry: Omit<
        Extract<RecentHistoryEntry, { kind: 'game' }>,
        'key' | 'visitedAt'
      >
    ) => {
      recordRecentEntry(entry);
    },
    [recordRecentEntry]
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_THRESHOLDS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_WATCHLIST_KEY,
        JSON.stringify(Array.from(watchlistIds))
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [watchlistIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SEASON_KEY, seasonMode);
    } catch {
      // Ignore storage quota errors
    }
  }, [seasonMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_EXP_MODE_KEY, experienceMode);
    } catch {
      // Ignore storage quota errors
    }
  }, [experienceMode]);

  return {
    experienceMode,
    setExperienceMode,
    v3SidebarCollapsed,
    v3ScoreboardOpen,
    handleToggleV3Sidebar,
    handleToggleV3Scoreboard,
    seasonMode,
    setSeasonMode,
    selectedSeasonTokens,
    homeAwardsScope,
    handleToggleSeasonMode,
    settings,
    setSettings,
    watchlistIds,
    setWatchlistIds,
    onlyWatchlist,
    setOnlyWatchlist,
    handleToggleWatchlist,
    recentHistory,
    recordRecentEntry,
    handleClearRecentHistory,
    handleRecordRecentGame,
  };
}

export function useTrackInspectedRecentHistory(
  inspected: { type: 'player' | 'team' | null; id: string | null },
  players: PlayerSummary[],
  teams: TeamSummary[],
  recordRecentEntry: (entry: RecentHistoryInput) => void
) {
  const lastRecordedInspectRef = useRef<string | null>(null);

  useEffect(() => {
    if (!inspected.type || !inspected.id) {
      lastRecordedInspectRef.current = null;
      return;
    }
    const inspectKey = `${inspected.type}:${inspected.id}`;
    if (lastRecordedInspectRef.current === inspectKey) return;

    if (inspected.type === 'player') {
      const p = players.find((item) => item.id === inspected.id);
      if (!p) return;
      lastRecordedInspectRef.current = inspectKey;
      recordRecentEntry({
        kind: 'player',
        id: p.id,
        name: p.name,
        teamAbbr: p.teamAbbr,
        subtitle: p.position || undefined,
      });
    } else if (inspected.type === 'team') {
      const t = teams.find(
        (item) =>
          item.id === inspected.id ||
          item.abbreviation.toUpperCase() === inspected.id!.toUpperCase()
      );
      if (!t) return;
      lastRecordedInspectRef.current = inspectKey;
      recordRecentEntry({
        kind: 'team',
        id: t.id,
        abbr: t.abbreviation,
        name: t.name,
        subtitle: `${t.wins}-${t.losses}`,
      });
    }
  }, [inspected.type, inspected.id, players, teams, recordRecentEntry]);
}
