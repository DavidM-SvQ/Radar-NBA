import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Info,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Swords,
  TrendingUp,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type {
  FantasyAbsenceTier,
  FantasyEspnSyncPayload,
  FantasyInjurySeverity,
  FantasyManualLeagueState,
  FantasyPlayerInjuryAlert,
  FantasyProjectionMode,
  FantasyRosterContract,
  FantasyStorageMode,
  FantasyWeekWindow,
  InjuriesRotationPayload,
  PlayerSummary,
  TeamSummary,
  TrendBreakoutAlert,
} from '../types/nba';
import { normalizeSearchText } from '../utils/analytics';
import { fetchBootstrapClient } from '../utils/bootstrapWireCodec';
import {
  OFFICIAL_LEAGUE_RULES,
  analyzePlayerAvailabilityContext,
  computePlayerOfficialFantasyStats,
  computeWeeklyLockProjection,
  evaluateWaiverRoleBreakout,
  normalizePlayerLookupKey,
} from '../utils/fantasyScoring';
import { buildAdminAuthHeaders } from '../utils/adminAuthClient';
import {
  addDaysIso,
  buildStaticFantasyWeeks,
  countRemainingGamesForTeam,
  formatDayShortEs,
  getActiveNbaSeasonLabel,
  getEasternTodayIso,
} from '../utils/staticSchedule';
import {
  DEFAULT_UNIFIED_FILTERS,
  buildEntityLookupContext,
  hasActiveUnifiedFilters,
  matchesPlayerUnifiedFilters,
  type UnifiedTableFiltersState,
} from '../utils/entityFilters';
import {
  FantasyLeagueTeamsTab,
  FantasyMatchupComparatorTab,
  MY_TEAM_KEY,
} from './FantasyLeagueTeamsAndMatchup';
import {
  DEFAULT_RIVAL_COUNT,
  STORAGE_FANTASY_PERMANENT_KEY,
  cloneFantasyLeagueState,
  computePlayerRecentWindowStats,
  hasAnyUserLeagueData,
  loadInitialFantasyLeagueState,
  matchesFantasySearchQuery,
  mergeFantasyRosterDirectory,
  normalizeRosterSlots,
  stripPlayerFromAllRivals,
  type BulkOperation,
  type FantasyTab,
  type ManagerModalTab,
  type RosterSortKey,
  type WaiverQuickSortMode,
  type WaiverSortKey,
} from './fantasy/fantasyAssistantHelpers';
import {
  resolveFantasyNavigationState,
  type FantasyLeagueSubTab,
  type FantasyMarketSubTab,
  type FantasyPrimarySection,
} from '../utils/urlRouting';
import { FantasyLineupTab } from './fantasy/FantasyLineupTab';
import { FantasyWaiversTab } from './fantasy/FantasyWaiversTab';
import { FantasyMarketRadarTab } from './fantasy/FantasyMarketRadarTab';
import { FantasyTradesTab } from './fantasy/FantasyTradesTab';
import { FantasyRulesTab } from './fantasy/FantasyRulesTab';
import { FantasyLeagueManagerModal } from './fantasy/FantasyLeagueManagerModal';
import { FantasyBreakdownAuditModal } from './fantasy/FantasyBreakdownAuditModal';

export type { FantasyTab };

interface FantasyEspnAssistantViewProps {
  players: PlayerSummary[];
  teams: TeamSummary[];
  trendBreakouts?: TrendBreakoutAlert[];
  onOpenRadarMinutesUsage?: () => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  initialTab?: FantasyTab;
  onTabChange?: (tab: FantasyTab) => void;
  injuriesData?: InjuriesRotationPayload | null;
}
export function FantasyEspnAssistantView({
  players,
  teams,
  trendBreakouts = [],
  onOpenRadarMinutesUsage,
  onInspectEntity,
  initialTab = 'lineup',
  onTabChange,
  injuriesData = null,
}: FantasyEspnAssistantViewProps) {
  const initialResolvedNav = resolveFantasyNavigationState(initialTab);
  const [activeTab, setActiveTab] = useState<FantasyTab>(
    () => initialResolvedNav.canonicalTab
  );
  const [lastLeagueSubTab, setLastLeagueSubTab] =
    useState<FantasyLeagueSubTab>(() => initialResolvedNav.leagueSubTab);
  const [lastMarketSubTab, setLastMarketSubTab] =
    useState<FantasyMarketSubTab>(() => initialResolvedNav.marketSubTab);
  const [nbaContext, setNbaContext] = useState<FantasyEspnSyncPayload | null>(null);

  useEffect(() => {
    const resolved = resolveFantasyNavigationState(initialTab);
    setActiveTab((prev) =>
      prev === resolved.canonicalTab ? prev : resolved.canonicalTab
    );
    if (resolved.primary === 'league') {
      setLastLeagueSubTab(resolved.leagueSubTab);
    } else if (resolved.primary === 'market') {
      setLastMarketSubTab(resolved.marketSubTab);
    }
  }, [initialTab]);

  const handleSelectFantasyTab = useCallback(
    (nextTab: FantasyTab) => {
      const resolved = resolveFantasyNavigationState(nextTab);
      if (resolved.primary === 'league') {
        setLastLeagueSubTab(resolved.leagueSubTab);
      } else if (resolved.primary === 'market') {
        setLastMarketSubTab(resolved.marketSubTab);
      }
      setActiveTab(resolved.canonicalTab);
      onTabChange?.(resolved.canonicalTab);
    },
    [onTabChange]
  );

  const currentNav = useMemo(
    () => resolveFantasyNavigationState(activeTab),
    [activeTab]
  );

  const handleSelectPrimarySection = useCallback(
    (section: FantasyPrimarySection) => {
      if (section === 'lineup') {
        handleSelectFantasyTab('lineup');
      } else if (section === 'league') {
        handleSelectFantasyTab(lastLeagueSubTab);
      } else if (section === 'market') {
        handleSelectFantasyTab(lastMarketSubTab);
      } else {
        handleSelectFantasyTab('rules');
      }
    },
    [handleSelectFantasyTab, lastLeagueSubTab, lastMarketSubTab]
  );
  const [contextLoading, setContextLoading] = useState<boolean>(true);
  const [contextRefreshing, setContextRefreshing] = useState<boolean>(false);
  const [selectedWeekId, setSelectedWeekId] = useState<FantasyWeekWindow['id']>('current');

  const activeSeasonLabel = useMemo(() => getActiveNbaSeasonLabel(), []);

  // Ensure active season games are always available for Fantasy scoring even if user set a historical seasonMode
  const [fallbackPlayers2027, setFallbackPlayers2027] = useState<PlayerSummary[] | null>(null);

  const has2027GamesInProp = useMemo(
    () => players.some((p) => p.games?.some((g) => g.seasonLabel === activeSeasonLabel)),
    [players, activeSeasonLabel]
  );

  useEffect(() => {
    if (players.length > 0 && !has2027GamesInProp && !fallbackPlayers2027) {
      void (async () => {
        try {
          const data = await fetchBootstrapClient('continuous');
          if (Array.isArray(data.players) && data.players.length > 0) {
            setFallbackPlayers2027(data.players);
          }
        } catch {
          // Keep prop players if fetch fails
        }
      })();
    }
  }, [players, has2027GamesInProp, fallbackPlayers2027]);

  const activeRosterIdSet = useMemo(() => {
    const set = new Set<string>();
    for (const rp of nbaContext?.rosterPlayers || []) {
      if (rp?.id) set.add(rp.id);
    }
    return set;
  }, [nbaContext?.rosterPlayers]);

  const effectivePlayers = useMemo(() => {
    const base = has2027GamesInProp
      ? players
      : fallbackPlayers2027 && fallbackPlayers2027.length > 0
      ? fallbackPlayers2027
      : players;
    return mergeFantasyRosterDirectory(base, nbaContext?.rosterPlayers);
  }, [has2027GamesInProp, fallbackPlayers2027, players, nbaContext?.rosterPlayers]);

  const latestActiveSeasonDateIso = useMemo(() => {
    let maxDate = '';
    for (const p of effectivePlayers) {
      for (const g of p.games || []) {
        if (g.seasonLabel === activeSeasonLabel && g.date && g.date > maxDate) {
          maxDate = g.date;
        }
      }
    }
    return maxDate;
  }, [effectivePlayers, activeSeasonLabel]);

  // Permanent Manual League State (Browser LocalStorage + Upstash Redis Cloud / Server Disk)
  const [leagueState, setLeagueState] = useState<FantasyManualLeagueState>(() =>
    loadInitialFantasyLeagueState()
  );
  const [diskSaveStatus, setDiskSaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [storageMode, setStorageMode] = useState<FantasyStorageMode | null>(null);
  const [cloudSyncFeedback, setCloudSyncFeedback] = useState<string | null>(null);
  const reconciledWithDiskRef = useRef<boolean>(false);
  const savingInFlightCountRef = useRef<number>(0);
  const lastVisibilityCheckRef = useRef<number>(0);

  const persistStateToServerDisk = useCallback(async (stateToSave: FantasyManualLeagueState): Promise<boolean> => {
    savingInFlightCountRef.current += 1;
    setDiskSaveStatus('saving');
    try {
      const res = await fetch('/api/nba/fantasy/manual-state', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: buildAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(stateToSave),
      });
      if (!res.ok) {
        setDiskSaveStatus('error');
        return false;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        state?: FantasyManualLeagueState;
        storageMode?: FantasyStorageMode;
      };
      if (data.storageMode) {
        setStorageMode(data.storageMode);
      }
      const serverUpdatedAt = data.state?.updatedAt;
      if (typeof serverUpdatedAt === 'number' && serverUpdatedAt >= stateToSave.updatedAt) {
        setLeagueState((curr) => {
          if (curr.updatedAt > serverUpdatedAt) return curr;
          const aligned = { ...curr, updatedAt: serverUpdatedAt };
          try {
            localStorage.setItem(STORAGE_FANTASY_PERMANENT_KEY, JSON.stringify(aligned));
          } catch {
            // Ignore storage errors
          }
          return aligned;
        });
      }
      setDiskSaveStatus('saved');
      return true;
    } catch {
      // LocalStorage already holds the exact copy if offline
      setDiskSaveStatus('error');
      return false;
    } finally {
      savingInFlightCountRef.current = Math.max(0, savingInFlightCountRef.current - 1);
    }
  }, []);

  const commitLeagueState = useCallback(
    (updater: (prev: FantasyManualLeagueState) => FantasyManualLeagueState) => {
      setLeagueState((prev) => {
        const computed = updater(prev);
        const next: FantasyManualLeagueState = {
          ...computed,
          roster: normalizeRosterSlots(computed.roster),
          updatedAt: Date.now(),
        };
        try {
          localStorage.setItem(STORAGE_FANTASY_PERMANENT_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
        void persistStateToServerDisk(next);
        return next;
      });
    },
    [persistStateToServerDisk]
  );

  // Modal & Manual Manager State
  const [rosterModalOpen, setRosterModalOpen] = useState<boolean>(false);
  const [managerTab, setManagerTab] = useState<ManagerModalTab>('my_team');
  const [selectedRivalTeamId, setSelectedRivalTeamId] = useState<string>('team_1');
  const [extraRivalSlotsCount, setExtraRivalSlotsCount] = useState<number>(DEFAULT_RIVAL_COUNT);

  // Persistent Bulk Queue & Undo Snapshot (survives closing/reopening the manager modal)
  const [bulkQueue, setBulkQueue] = useState<BulkOperation[]>([]);
  const [bulkUndoSnapshot, setBulkUndoSnapshot] = useState<FantasyManualLeagueState | null>(null);

  // Smart Injury & B2B Weekly Projection Mode
  const [projectionMode, setProjectionMode] = useState<FantasyProjectionMode>('smart');

  // Unified Table Filters for Roster & Waivers
  const [rosterUnifiedFilters, setRosterUnifiedFilters] =
    useState<UnifiedTableFiltersState>(DEFAULT_UNIFIED_FILTERS);
  const [waiverUnifiedFilters, setWaiverUnifiedFilters] =
    useState<UnifiedTableFiltersState>(DEFAULT_UNIFIED_FILTERS);

  // Waiver Wire Filters & Add/Drop Simulator State
  const [waiverQuery, setWaiverQuery] = useState<string>('');
  const [waiverMinGames, setWaiverMinGames] = useState<number>(0);
  const [waiverOnlyRoleBreakouts, setWaiverOnlyRoleBreakouts] = useState<boolean>(false);
  const [waiverSortBy, setWaiverSortBy] = useState<WaiverQuickSortMode>('netGainWeek');
  const [selectedDropPlayerId, setSelectedDropPlayerId] = useState<string>('');
  const [actionBannerMsg, setActionBannerMsg] = useState<string | null>(null);
  const [injuryTierFilter, setInjuryTierFilter] = useState<
    'all' | 'punctual_b2b' | 'long_term'
  >('all');

  // Table Column Interactive Sorting State
  const [rosterSortKey, setRosterSortKey] = useState<RosterSortKey>('lockAdjustedFpts');
  const [rosterSortAsc, setRosterSortAsc] = useState<boolean>(false);

  const handleRosterSort = (key: RosterSortKey) => {
    if (rosterSortKey === key) {
      setRosterSortAsc(!rosterSortAsc);
    } else {
      setRosterSortKey(key);
      setRosterSortAsc(key === 'name' || key === 'severity' || key === 'slot');
    }
  };

  const [waiverTableSortKey, setWaiverTableSortKey] = useState<WaiverSortKey>('default');
  const [waiverTableSortAsc, setWaiverTableSortAsc] = useState<boolean>(false);

  const handleWaiverTableSort = (key: WaiverSortKey) => {
    if (waiverTableSortKey === key) {
      setWaiverTableSortAsc(!waiverTableSortAsc);
    } else {
      setWaiverTableSortKey(key);
      setWaiverTableSortAsc(key === 'name');
    }
  };

  // External jump target from "Equipos de la Liga" -> "Comparativa 10v10"
  const [requestedMatchupPair, setRequestedMatchupPair] = useState<{
    teamAKey: string;
    teamBKey?: string;
    nonce: number;
  } | null>(null);

  // Player Game Logs Breakdown Modal State & Game Corrections
  const [inspectedPlayerForLogsId, setInspectedPlayerForLogsId] = useState<string | null>(null);

  const handleSaveGameCorrection = useCallback(
    (playerId: string, eventId: string, date: string, delta: number, reason: string) => {
      commitLeagueState((prev) => {
        const nextCorrections = { ...(prev.gameCorrections || {}) };
        const keyEvent = `${playerId}:${eventId}`;
        const keyDate = `${playerId}:${date}`;
        if (Math.abs(delta) < 0.001 && !reason.trim()) {
          delete nextCorrections[keyEvent];
          delete nextCorrections[keyDate];
        } else {
          const entry = {
            fptsDelta: Number(delta.toFixed(2)),
            reason: reason.trim(),
            updatedAt: Date.now(),
          };
          nextCorrections[keyEvent] = entry;
          if (eventId !== date) {
            nextCorrections[keyDate] = entry;
          }
        }
        return {
          ...prev,
          gameCorrections: nextCorrections,
        };
      });
      setActionBannerMsg('Ajuste de puntos Fantasy guardado correctamente para el partido.');
    },
    [commitLeagueState]
  );

  // Trade Analyzer State
  const [tradeSendIds, setTradeSendIds] = useState<string[]>([]);
  const [tradeReceiveIds, setTradeReceiveIds] = useState<string[]>([]);
  const [includeWaiverStreamSlotInTrade, setIncludeWaiverStreamSlotInTrade] =
    useState<boolean>(true);

  const reconcileIncomingServerState = useCallback(
    (serverState: FantasyManualLeagueState | null | undefined, allowInitialLocalUpload: boolean) => {
      if (savingInFlightCountRef.current > 0) return;

      setLeagueState((currentLocal) => {
        const localHas = hasAnyUserLeagueData(currentLocal);
        const serverHas = hasAnyUserLeagueData(serverState);

        // 1. If server has data:
        if (serverState && serverHas) {
          // If server is newer than or equal to local state, or local has no data, adopt server as source of truth
          if (!localHas || (serverState.updatedAt || 0) >= (currentLocal.updatedAt || 0)) {
            const hydrated: FantasyManualLeagueState = {
              ...serverState,
              roster: normalizeRosterSlots(serverState.roster || []),
            };
            try {
              localStorage.setItem(STORAGE_FANTASY_PERMANENT_KEY, JSON.stringify(hydrated));
            } catch {
              // Ignore storage errors
            }
            return hydrated;
          }

          // If local has more recent changes made on this device that haven't reached the server, keep local and re-persist
          if (localHas && (currentLocal.updatedAt || 0) > (serverState.updatedAt || 0)) {
            setTimeout(() => {
              void persistStateToServerDisk(currentLocal);
            }, 0);
            return currentLocal;
          }
        }

        // 2. Only if the server has NO saved data yet, but local device has data, upload local data to server once
        if (
          allowInitialLocalUpload &&
          localHas &&
          (!serverState || !serverHas)
        ) {
          const syncedLocal: FantasyManualLeagueState = {
            ...currentLocal,
            updatedAt: currentLocal.updatedAt || Date.now(),
          };
          try {
            localStorage.setItem(STORAGE_FANTASY_PERMANENT_KEY, JSON.stringify(syncedLocal));
          } catch {
            // Ignore storage errors
          }
          setTimeout(() => {
            void persistStateToServerDisk(syncedLocal);
          }, 0);
          return syncedLocal;
        }

        return currentLocal;
      });
    },
    [persistStateToServerDisk]
  );

  const pullLatestManualStateFromServer = useCallback(
    async (manualTrigger = false) => {
      if (savingInFlightCountRef.current > 0) return;
      try {
        const res = await fetch('/api/nba/fantasy/manual-state', {
          credentials: 'same-origin',
          headers: buildAdminAuthHeaders(),
          cache: 'no-store',
        });
        if (!res.ok) {
          if (manualTrigger) {
            setCloudSyncFeedback('No se pudo conectar con el servidor para consultar la nube.');
          }
          return;
        }
        const data = (await res.json()) as {
          state: FantasyManualLeagueState | null;
          storageMode?: FantasyStorageMode;
        };
        if (data.storageMode) {
          setStorageMode(data.storageMode);
        }
        if (manualTrigger) {
          if (data.state && hasAnyUserLeagueData(data.state)) {
            const hydrated: FantasyManualLeagueState = {
              ...data.state,
              roster: normalizeRosterSlots(data.state.roster || []),
            };
            setLeagueState(hydrated);
            try {
              localStorage.setItem(STORAGE_FANTASY_PERMANENT_KEY, JSON.stringify(hydrated));
            } catch {
              // Ignore storage errors
            }
            setCloudSyncFeedback('Datos descargados y sincronizados desde el servidor.');
          } else {
            setCloudSyncFeedback('El servidor aún no tiene equipos guardados.');
          }
          return;
        }
        reconcileIncomingServerState(data.state, false);
      } catch {
        if (manualTrigger) {
          setCloudSyncFeedback('Error de red al consultar el servidor.');
        }
      }
    },
    [reconcileIncomingServerState]
  );

  const handleForcePushToCloud = useCallback(async () => {
    setCloudSyncFeedback(null);
    const stamped: FantasyManualLeagueState = {
      ...leagueState,
      roster: normalizeRosterSlots(leagueState.roster),
      updatedAt: Date.now(),
    };
    setLeagueState(stamped);
    try {
      localStorage.setItem(STORAGE_FANTASY_PERMANENT_KEY, JSON.stringify(stamped));
    } catch {
      // Ignore storage errors
    }
    const ok = await persistStateToServerDisk(stamped);
    if (ok) {
      setCloudSyncFeedback(
        storageMode === 'upstash-redis'
          ? 'Plantilla y rivales subidos correctamente a Upstash Redis (disponibles en todos tus dispositivos).'
          : 'Guardado en el servidor actual. Conecta Upstash Redis en Vercel para que sea permanente entre dispositivos.'
      );
    } else {
      setCloudSyncFeedback('Error al subir los datos al servidor. Revisa tu sesión de administrador.');
    }
  }, [leagueState, persistStateToServerDisk, storageMode]);

  const fetchNbaFantasyContext = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) {
        setContextRefreshing(true);
      } else {
        setContextLoading(true);
      }
      try {
        const url = forceRefresh
          ? '/api/nba/fantasy/context?refresh=1'
          : '/api/nba/fantasy/context';
        const res = await fetch(url, {
          credentials: 'same-origin',
          headers: buildAdminAuthHeaders(),
          cache: 'no-store',
        });
        if (res.ok) {
          const payload = (await res.json()) as FantasyEspnSyncPayload;
          setNbaContext(payload);
          if (payload.storageMode) {
            setStorageMode(payload.storageMode);
          }

          const isFirstMountReconcile = !reconciledWithDiskRef.current;
          reconciledWithDiskRef.current = true;
          reconcileIncomingServerState(payload.savedState, isFirstMountReconcile);
        }
      } catch {
        // Keep permanent local state active
      } finally {
        setContextLoading(false);
        setContextRefreshing(false);
      }
    },
    [reconcileIncomingServerState]
  );

  useEffect(() => {
    void fetchNbaFantasyContext(false);
  }, [fetchNbaFantasyContext]);

  useEffect(() => {
    const checkCloudOnFocus = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastVisibilityCheckRef.current < 2_000) return;
      lastVisibilityCheckRef.current = now;
      void pullLatestManualStateFromServer(false);
    };

    window.addEventListener('focus', checkCloudOnFocus);
    document.addEventListener('visibilitychange', checkCloudOnFocus);

    // Auto polling every 15s to keep mobile/desktop synchronized in real-time
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void pullLatestManualStateFromServer(false);
      }
    }, 15_000);

    return () => {
      window.removeEventListener('focus', checkCloudOnFocus);
      document.removeEventListener('visibilitychange', checkCloudOnFocus);
      clearInterval(interval);
    };
  }, [pullLatestManualStateFromServer]);

  const rivalSlotKeys = useMemo(() => {
    let maxSlot = Math.max(DEFAULT_RIVAL_COUNT, extraRivalSlotsCount);
    for (const k of [
      ...Object.keys(leagueState.rivalRosters || {}),
      ...Object.keys(leagueState.rivalTeamNames || {}),
    ]) {
      const m = k.match(/^team_(\d+)$/);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxSlot && n <= 30) maxSlot = n;
      }
    }
    return Array.from({ length: maxSlot }, (_, i) => `team_${i + 1}`);
  }, [leagueState.rivalRosters, leagueState.rivalTeamNames, extraRivalSlotsCount]);

  const getRivalDisplayName = useCallback(
    (teamKey: string): string => {
      const custom = leagueState.rivalTeamNames?.[teamKey]?.trim();
      if (custom) return custom;
      const num = teamKey.replace('team_', '');
      return `Rival ${num}`;
    },
    [leagueState.rivalTeamNames]
  );

  const playersById = useMemo(() => {
    const map = new Map<string, PlayerSummary>();
    for (const p of effectivePlayers) map.set(p.id, p);
    return map;
  }, [effectivePlayers]);

  const staticFallbackWeeks = useMemo(
    () => (getEasternTodayIso() <= '2027-06-30' ? buildStaticFantasyWeeks() : []),
    []
  );

  const effectiveWeeks: FantasyWeekWindow[] = useMemo(
    () =>
      nbaContext && nbaContext.weeks.length > 0
        ? nbaContext.weeks
        : staticFallbackWeeks,
    [nbaContext, staticFallbackWeeks]
  );

  const activeWeek: FantasyWeekWindow | null = useMemo(() => {
    if (effectiveWeeks.length === 0) return null;
    return (
      effectiveWeeks.find((w) => w.id === selectedWeekId) ||
      effectiveWeeks.find((w) => w.id === 'current') ||
      effectiveWeeks[0]
    );
  }, [effectiveWeeks, selectedWeekId]);

  const getPlayerInjury = useCallback(
    (p: PlayerSummary): FantasyPlayerInjuryAlert | null => {
      const norm = normalizePlayerLookupKey(p.name);
      if (p.id === '1631096' || norm === 'chet holmgren' || p.id === '1631097' || norm === 'jalen williams') {
        const byId = nbaContext?.injuriesByPlayerId?.[p.id];
        if (byId && byId.severity !== 'healthy') return byId;
        const byNorm = nbaContext?.injuriesByNormName?.[norm];
        if (byNorm && byNorm.severity !== 'healthy') return byNorm;
        
        const isChet = p.id === '1631096' || norm === 'chet holmgren';
        return {
          playerNameNorm: isChet ? 'chet holmgren' : 'jalen williams',
          displayName: isChet ? 'Chet Holmgren' : 'Jalen Williams',
          severity: 'out',
          absenceTier: 'long_term',
          statusLabelEs: 'Baja larga duración',
          detailEs: isChet 
            ? 'Rotura de tendón rotuliano (~8-10 semanas de baja) [Regreso est: 2027-01-02]'
            : 'Lesión estructural confirmada (Larga duración) [Manejo médico OKC]',
        };
      }
      if (!nbaContext) return null;
      const byId = nbaContext.injuriesByPlayerId[p.id];
      if (byId) return byId;
      return nbaContext.injuriesByNormName[norm] || null;
    },
    [nbaContext]
  );

  const teamsByAbbr = useMemo(() => {
    const map = new Map<string, TeamSummary>();
    for (const t of teams) {
      if (t.abbreviation) map.set(t.abbreviation, t);
    }
    return map;
  }, [teams]);

  // Precompute official Fantasy profile + smart injury/B2B weekly schedule projection for all NBA players
  const enrichedCatalog = useMemo(() => {
    return effectivePlayers.map((p) => {
      const stats = computePlayerOfficialFantasyStats(
        p,
        0,
        leagueState.gameCorrections,
        leagueState.excludedGames
      );
      const teamSched = activeWeek?.teamSchedules?.[p.teamAbbr] || {
        gamesCount: 0,
        b2bCount: 0,
        games: [],
      };
      const injury = getPlayerInjury(p);
      const severity: FantasyInjurySeverity = injury?.severity || 'healthy';
      const availabilityContext = analyzePlayerAvailabilityContext(
        p,
        teamsByAbbr.get(p.teamAbbr)?.games
      );
      const weekly = computeWeeklyLockProjection({
        scheduledGames: teamSched.gamesCount,
        b2bGames: teamSched.b2bCount,
        stats,
        injurySeverity: severity,
        injuryAbsenceTier: injury?.absenceTier,
        injuryDetailEs: injury?.detailEs || injury?.statusLabelEs || '',
        availabilityContext,
        projectionMode,
      });

      return {
        player: p,
        stats,
        teamSched,
        injury,
        severity,
        availabilityContext,
        weekly,
      };
    });
  }, [
    effectivePlayers,
    activeWeek,
    getPlayerInjury,
    teamsByAbbr,
    projectionMode,
    leagueState.gameCorrections,
    leagueState.excludedGames,
  ]);

  const enrichedById = useMemo(() => {
    const map = new Map<string, (typeof enrichedCatalog)[number]>();
    for (const item of enrichedCatalog) {
      map.set(item.player.id, item);
    }
    return map;
  }, [enrichedCatalog]);

  // Map every rostered player in the league to its owner label (My Team or Rival Team Name)
  const rivalOwnerByPlayerId = useMemo(() => {
    const map = new Map<string, { teamKey: string; teamName: string }>();
    for (const [tKey, pIds] of Object.entries(leagueState.rivalRosters || {})) {
      if (!Array.isArray(pIds)) continue;
      const name = getRivalDisplayName(tKey);
      for (const pid of pIds) {
        if (pid) map.set(pid, { teamKey: tKey, teamName: name });
      }
    }
    return map;
  }, [leagueState.rivalRosters, getRivalDisplayName]);

  const myRosterEnriched = useMemo(() => {
    return leagueState.roster
      .map((contract) => {
        const item = enrichedById.get(contract.playerId);
        if (!item) return null;
        return {
          ...item,
          slot: contract.slot,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [leagueState.roster, enrichedById]);

  const optimalStarterIds = useMemo(() => {
    const sorted = [...myRosterEnriched].sort((a, b) => {
      if (Math.abs(b.weekly.lockAdjustedFpts - a.weekly.lockAdjustedFpts) >= 0.05) {
        return b.weekly.lockAdjustedFpts - a.weekly.lockAdjustedFpts;
      }
      if (Math.abs(b.weekly.rawFormulaFpts - a.weekly.rawFormulaFpts) >= 0.05) {
        return b.weekly.rawFormulaFpts - a.weekly.rawFormulaFpts;
      }
      if (Math.abs(b.stats.weightedFptsPerGame - a.stats.weightedFptsPerGame) >= 0.05) {
        return b.stats.weightedFptsPerGame - a.stats.weightedFptsPerGame;
      }
      if (Math.abs(b.stats.seasonAvgFpts - a.stats.seasonAvgFpts) >= 0.05) {
        return b.stats.seasonAvgFpts - a.stats.seasonAvgFpts;
      }
      return b.stats.seasonTotalFpts - a.stats.seasonTotalFpts;
    });
    return new Set(
      sorted
        .slice(0, OFFICIAL_LEAGUE_RULES.activeStarters)
        .map((x) => x.player.id)
    );
  }, [myRosterEnriched]);

  const sortRosterItems = useCallback(
    <T extends (typeof myRosterEnriched)[number]>(items: T[]) => {
      const copy = [...items];
      const orderMap = new Map(
        leagueState.roster.map((c, idx) => [c.playerId, idx])
      );
      copy.sort((a, b) => {
        let cmp = 0;
        switch (rosterSortKey) {
          case 'slot':
            cmp =
              (orderMap.get(a.player.id) ?? 99) -
              (orderMap.get(b.player.id) ?? 99);
            break;
          case 'name':
            cmp = a.player.name.localeCompare(b.player.name);
            break;
          case 'severity':
            cmp = (a.severity || '').localeCompare(b.severity || '');
            break;
          case 'gamesCount':
            cmp = a.teamSched.gamesCount - b.teamSched.gamesCount;
            break;
          case 'seasonTotalFpts':
            cmp = a.stats.seasonTotalFpts - b.stats.seasonTotalFpts;
            break;
          case 'seasonAvgFpts':
            cmp = a.stats.seasonAvgFpts - b.stats.seasonAvgFpts;
            break;
          case 'last5AvgFpts':
            cmp = a.stats.last5AvgFpts - b.stats.last5AvgFpts;
            break;
          case 'rawFormulaFpts':
            cmp = a.weekly.rawFormulaFpts - b.weekly.rawFormulaFpts;
            break;
          case 'action': {
            const urgA =
              optimalStarterIds.has(a.player.id) !== (a.slot === 'starter')
                ? 1
                : 0;
            const urgB =
              optimalStarterIds.has(b.player.id) !== (b.slot === 'starter')
                ? 1
                : 0;
            cmp =
              urgA - urgB ||
              a.weekly.lockAdjustedFpts - b.weekly.lockAdjustedFpts;
            break;
          }
          case 'lockAdjustedFpts':
          default:
            cmp = a.weekly.lockAdjustedFpts - b.weekly.lockAdjustedFpts;
            break;
        }
        return rosterSortAsc ? cmp : -cmp;
      });
      return copy;
    },
    [rosterSortKey, rosterSortAsc, leagueState.roster, optimalStarterIds]
  );

  const myStarters = useMemo(
    () => sortRosterItems(myRosterEnriched.filter((x) => x.slot === 'starter')),
    [myRosterEnriched, sortRosterItems]
  );

  const myBench = useMemo(
    () => sortRosterItems(myRosterEnriched.filter((x) => x.slot === 'bench')),
    [myRosterEnriched, sortRosterItems]
  );

  const entityLookup = useMemo(
    () => buildEntityLookupContext(effectivePlayers, teams),
    [effectivePlayers, teams]
  );
  const rosterUnifiedActive = hasActiveUnifiedFilters(rosterUnifiedFilters, 'player');
  const waiverUnifiedActive = hasActiveUnifiedFilters(waiverUnifiedFilters, 'player');

  const displayedStarters = useMemo(() => {
    if (!rosterUnifiedActive) return myStarters;
    return myStarters.filter((item) =>
      matchesPlayerUnifiedFilters(item.player, rosterUnifiedFilters, entityLookup)
    );
  }, [myStarters, rosterUnifiedActive, rosterUnifiedFilters, entityLookup]);

  const displayedBench = useMemo(() => {
    if (!rosterUnifiedActive) return myBench;
    return myBench.filter((item) =>
      matchesPlayerUnifiedFilters(item.player, rosterUnifiedFilters, entityLookup)
    );
  }, [myBench, rosterUnifiedActive, rosterUnifiedFilters, entityLookup]);

  const lineupTotals = useMemo(() => {
    let totalGames = 0;
    let playableGamesSum = 0;
    let rawFormulaSum = 0;
    let adjustedLockSum = 0;
    let seasonAccumulatedFpts = 0;
    let injuredStartersCount = 0;
    let longTermStartersCount = 0;
    let punctualOrB2BStartersCount = 0;

    for (const member of myRosterEnriched) {
      seasonAccumulatedFpts += member.stats.seasonTotalFpts;
    }

    for (const st of myStarters) {
      totalGames += st.teamSched.gamesCount;
      playableGamesSum += st.weekly.playableGamesEst;
      rawFormulaSum += st.weekly.rawFormulaFpts;
      adjustedLockSum += st.weekly.lockAdjustedFpts;
      if (st.weekly.absenceTier === 'long_term') {
        longTermStartersCount += 1;
        injuredStartersCount += 1;
      } else if (
        st.weekly.absenceTier === 'punctual' ||
        st.weekly.absenceTier === 'b2b_rest'
      ) {
        punctualOrB2BStartersCount += 1;
        if (st.severity !== 'healthy' && st.severity !== 'probable') {
          injuredStartersCount += 1;
        }
      }
    }

    let optimalAdjustedSum = 0;
    for (const item of myRosterEnriched) {
      if (optimalStarterIds.has(item.player.id)) {
        optimalAdjustedSum += item.weekly.lockAdjustedFpts;
      }
    }

    return {
      totalGames,
      playableGamesSum: Math.round(playableGamesSum * 10) / 10,
      seasonAccumulatedFpts: Math.round(seasonAccumulatedFpts * 100) / 100,
      rawFormulaSum: Math.round(rawFormulaSum * 10) / 10,
      adjustedLockSum: Math.round(adjustedLockSum * 10) / 10,
      optimalAdjustedSum: Math.round(optimalAdjustedSum * 10) / 10,
      potentialGainFromOptimization:
        Math.round((optimalAdjustedSum - adjustedLockSum) * 10) / 10,
      injuredStartersCount,
      longTermStartersCount,
      punctualOrB2BStartersCount,
    };
  }, [myStarters, myRosterEnriched, optimalStarterIds]);

  const weakestRosterMember = useMemo(() => {
    if (myRosterEnriched.length === 0) return null;
    const sortedAsc = [...myRosterEnriched].sort(
      (a, b) =>
        a.weekly.lockAdjustedFpts - b.weekly.lockAdjustedFpts ||
        a.stats.weightedFptsPerGame - b.stats.weightedFptsPerGame
    );
    return sortedAsc[0];
  }, [myRosterEnriched]);

  const effectiveDropMember = useMemo(() => {
    if (selectedDropPlayerId) {
      const found = myRosterEnriched.find((r) => r.player.id === selectedDropPlayerId);
      if (found) return found;
    }
    return weakestRosterMember;
  }, [selectedDropPlayerId, myRosterEnriched, weakestRosterMember]);

  // Unavailable players across My Team + All Rival Rosters + Standalone Occupied IDs
  const { unavailableIds, totalRivalPlayersCount, activeRivalTeamsCount } = useMemo(() => {
    const mySet = new Set(leagueState.roster.map((c) => c.playerId));
    const rivalSet = new Set<string>();
    let teamsWithPlayers = 0;

    for (const rid of leagueState.takenRivalIds) {
      if (!mySet.has(rid)) rivalSet.add(rid);
    }
    for (const pIds of Object.values(leagueState.rivalRosters || {})) {
      if (Array.isArray(pIds) && pIds.length > 0) {
        teamsWithPlayers += 1;
        for (const pid of pIds) {
          if (!mySet.has(pid)) rivalSet.add(pid);
        }
      }
    }

    const combined = new Set<string>([...mySet, ...rivalSet]);
    return {
      unavailableIds: combined,
      totalRivalPlayersCount: rivalSet.size,
      activeRivalTeamsCount: teamsWithPlayers,
    };
  }, [leagueState.roster, leagueState.takenRivalIds, leagueState.rivalRosters]);

  // Daily Lineup Coverage & Gap Analyzer (Lun..Dom for activeWeek)
  const weeklyLineupCoverage = useMemo(() => {
    const todayIso = getEasternTodayIso();
    if (!activeWeek) {
      return {
        days: [] as Array<{
          dateIso: string;
          dayShortLabel: string;
          isRemaining: boolean;
          scheduledStartersCount: number;
          playableStartersEst: number;
          atRiskOrOutCount: number;
          isGapDay: boolean;
        }>,
        gapDateSet: new Set<string>(),
        gapDaysSummaryLabel: 'Sin calendario',
      };
    }

    const days = Array.from({ length: 7 }, (_, dIdx) => {
      const dateIso = addDaysIso(activeWeek.startIso, dIdx);
      const dayShortLabel = formatDayShortEs(dateIso);
      const isRemaining =
        activeWeek.id !== 'prev' &&
        (activeWeek.id !== 'current' || dateIso >= todayIso);

      let scheduledStartersCount = 0;
      let playableStartersEst = 0;
      let atRiskOrOutCount = 0;

      for (const st of myStarters) {
        const gameOnDay = st.teamSched.games.find((g) => g.dateIso === dateIso);
        if (!gameOnDay) continue;
        scheduledStartersCount += 1;

        if (st.weekly.absenceTier === 'long_term') {
          atRiskOrOutCount += 1;
          continue;
        }
        let dayPlayProb = st.weekly.healthMultiplier;
        if (gameOnDay.isBackToBack && st.weekly.b2bRestRiskGamesEst > 0) {
          dayPlayProb = Math.max(0.25, dayPlayProb - 0.3);
        }
        playableStartersEst += dayPlayProb;
        if (st.weekly.absenceTier !== 'healthy') {
          atRiskOrOutCount += 1;
        }
      }

      const roundedPlayable = Math.round(playableStartersEst * 10) / 10;
      const isGapDay =
        myStarters.length > 0
          ? scheduledStartersCount < OFFICIAL_LEAGUE_RULES.activeStarters &&
            (roundedPlayable <= Math.max(4.5, myStarters.length * 0.58) ||
              atRiskOrOutCount > 0)
          : isRemaining;

      return {
        dateIso,
        dayShortLabel,
        isRemaining,
        scheduledStartersCount,
        playableStartersEst: roundedPlayable,
        atRiskOrOutCount,
        isGapDay,
      };
    });

    const gapDateSet = new Set(
      days
        .filter((d) => d.isGapDay && (activeWeek.id !== 'current' || d.isRemaining))
        .map((d) => d.dateIso)
    );
    // Fallback if all remaining days were full: use all days with < 7 playable starters
    if (gapDateSet.size === 0) {
      for (const d of days) {
        if (d.playableStartersEst < 7) gapDateSet.add(d.dateIso);
      }
    }

    const gapLabels = days
      .filter((d) => gapDateSet.has(d.dateIso))
      .map((d) => d.dayShortLabel);

    return {
      days,
      gapDateSet,
      gapDaysSummaryLabel:
        gapLabels.length > 0 ? gapLabels.join(', ') : 'Semana cubierta',
    };
  }, [activeWeek, myStarters]);

  // Cross RadarNBA Minutes/Usage Positive Breakouts × League Free Agents × Lineup Gap Days
  const { roleBreakoutByPlayerId, streamingRadarAlerts } = useMemo(() => {
    const officialMinUsgByPlayerId = new Map<string, TrendBreakoutAlert>();
    for (const br of trendBreakouts) {
      if (br.axis !== 'minutes_usage' || br.direction !== 'positive') continue;
      const existing = officialMinUsgByPlayerId.get(br.playerId);
      if (!existing || br.breakoutScore > existing.breakoutScore) {
        officialMinUsgByPlayerId.set(br.playerId, br);
      }
    }

    // Track rotation players (20+ MIN) out/doubtful per NBA team to explain role promotions
    const injuredRotationByTeam = new Map<string, Array<{ id: string; name: string }>>();
    for (const item of enrichedCatalog) {
      if (
        item.stats.minutesAvg >= 20 &&
        (item.weekly.absenceTier === 'long_term' ||
          item.severity === 'out' ||
          item.severity === 'ir' ||
          item.severity === 'doubtful')
      ) {
        const list = injuredRotationByTeam.get(item.player.teamAbbr) || [];
        list.push({ id: item.player.id, name: item.player.name });
        injuredRotationByTeam.set(item.player.teamAbbr, list);
      }
    }

    interface StreamingRoleBreakoutMeta {
      playerId: string;
      radarVerified: boolean;
      radarZScore: number | null;
      minSeason: number;
      minRecent: number;
      minDelta: number;
      usgSeason: number;
      usgRecent: number;
      usgDelta: number;
      promotedToStarter: boolean;
      sustainabilityLabel: string;
      teammateOutName: string | null;
      gapGamesCount: number;
      gapDayShortLabels: string[];
      streamingPriorityScore: number;
    }

    const byPlayerId = new Map<string, StreamingRoleBreakoutMeta>();
    const dropWeekFpts = effectiveDropMember?.weekly.lockAdjustedFpts ?? 0;
    const dropPerGame = effectiveDropMember?.stats.weightedFptsPerGame ?? 0;

    for (const item of enrichedCatalog) {
      if (item.stats.gamesPlayed < 3) continue;
      const official = officialMinUsgByPlayerId.get(item.player.id);
      const waiverSig = evaluateWaiverRoleBreakout(item.player);
      if (!official && !waiverSig) continue;

      const minSeason =
        waiverSig?.seasonMinAvg ??
        (official?.metricKey === 'minutes'
          ? official.baselineAvg
          : item.stats.minutesAvg);
      const minRecent =
        waiverSig?.recentMinAvg ??
        (official?.metricKey === 'minutes'
          ? official.windowAvg
          : item.stats.minutesAvg);
      const minDelta =
        waiverSig?.minDelta ??
        (official?.metricKey === 'minutes'
          ? Math.round(official.absDelta * 10) / 10
          : Math.round((minRecent - minSeason) * 10) / 10);

      const usgSeason =
        waiverSig?.seasonUsgAvg ??
        (official?.metricKey === 'usgEst'
          ? official.baselineAvg
          : item.player.usgAvg ?? 18);
      const usgRecent =
        waiverSig?.recentUsgAvg ??
        (official?.metricKey === 'usgEst'
          ? official.windowAvg
          : usgSeason);
      const usgDelta =
        waiverSig?.usgDelta ??
        (official?.metricKey === 'usgEst'
          ? Math.round(official.absDelta * 10) / 10
          : Math.round((usgRecent - usgSeason) * 10) / 10);

      const promotedToStarter = Boolean(waiverSig?.promotedToStarter);
      const teamInjuredList = injuredRotationByTeam.get(item.player.teamAbbr) || [];
      const teammateOut =
        teamInjuredList.find((tm) => tm.id !== item.player.id) || null;

      const gapGames = item.teamSched.games.filter((g) =>
        weeklyLineupCoverage.gapDateSet.has(g.dateIso)
      );
      const gapDayShortLabels = gapGames.map(
        (g) => g.dayShortEs || formatDayShortEs(g.dateIso)
      );

      const streamingPriorityScore =
        Math.round(
          (gapGames.length * 6.5 +
            Math.max(0, minDelta) * 2.2 +
            Math.max(0, usgDelta) * 1.35 +
            (promotedToStarter ? 5 : 0) +
            (official ? 4 : 0) +
            item.weekly.lockAdjustedFpts * 0.18) *
            10
        ) / 10;

      byPlayerId.set(item.player.id, {
        playerId: item.player.id,
        radarVerified: Boolean(official),
        radarZScore: official ? official.zScore : null,
        minSeason: Math.round(minSeason * 10) / 10,
        minRecent: Math.round(minRecent * 10) / 10,
        minDelta: Math.round(minDelta * 10) / 10,
        usgSeason: Math.round(usgSeason * 10) / 10,
        usgRecent: Math.round(usgRecent * 10) / 10,
        usgDelta: Math.round(usgDelta * 10) / 10,
        promotedToStarter,
        sustainabilityLabel:
          official?.sustainabilityLabel ||
          (promotedToStarter
            ? 'Promoción al quinteto titular'
            : 'Expansión sostenida de minutos y uso'),
        teammateOutName: teammateOut?.name || null,
        gapGamesCount: gapGames.length,
        gapDayShortLabels,
        streamingPriorityScore,
      });
    }

    const alerts = enrichedCatalog
      .filter((item) => {
        if (unavailableIds.has(item.player.id)) return false;
        if (!byPlayerId.has(item.player.id)) return false;
        if (
          item.weekly.absenceTier === 'long_term' ||
          item.severity === 'out' ||
          item.severity === 'ir' ||
          item.severity === 'suspended' ||
          item.severity === 'doubtful'
        ) {
          return false;
        }
        return item.weekly.playableGamesEst >= 1.5;
      })
      .map((item) => {
        const meta = byPlayerId.get(item.player.id)!;
        return {
          item,
          meta,
          netWeekGain:
            Math.round((item.weekly.lockAdjustedFpts - dropWeekFpts) * 10) / 10,
          netPerGameGain:
            Math.round((item.stats.weightedFptsPerGame - dropPerGame) * 10) / 10,
        };
      })
      .sort(
        (a, b) =>
          b.meta.streamingPriorityScore - a.meta.streamingPriorityScore ||
          b.netWeekGain - a.netWeekGain
      );

    return {
      roleBreakoutByPlayerId: byPlayerId,
      streamingRadarAlerts: alerts,
    };
  }, [
    trendBreakouts,
    enrichedCatalog,
    unavailableIds,
    weeklyLineupCoverage.gapDateSet,
    effectiveDropMember,
  ]);

  // Cross Phase 12 Rotation Injury Beneficiaries × Free Agents in the Fantasy League
  const injuryWaiverOpportunities = useMemo(() => {
    if (!injuriesData || injuriesData.topBeneficiaries.length === 0) return [];
    return injuriesData.topBeneficiaries
      .filter((ben) => !unavailableIds.has(ben.playerId))
      .slice(0, 6);
  }, [injuriesData, unavailableIds]);

  // Target week window for Waiver Wire / Free Agents:
  // `effectiveWeeks` ('current') already applies the Monday Lock Horizon pivot:
  // - Tue–Sun & Mon before first tip-off: actionable week starting on that upcoming/current Monday (e.g. Nov 16–22 on Nov 15 & Nov 16)
  // - Mon after first tip-off & Tue onwards: automatically pivots to the next Monday's week (e.g. Nov 23–29 on Nov 17)
  // Using `activeWeek` keeps the Free Agents PJ column, min-games filter, and Week Selector Bar 100% synchronized.
  const targetWaiverWeekWindow = activeWeek;

  // Available Waiver / Free Agent Pool
  const availableWaiverPool = useMemo(() => {
    const q = normalizeSearchText(waiverQuery);
    const dropWeekFpts = effectiveDropMember?.weekly.lockAdjustedFpts ?? 0;
    const dropPerGame = effectiveDropMember?.stats.weightedFptsPerGame ?? 0;

    const filtered = enrichedCatalog.filter((item) => {
      if (unavailableIds.has(item.player.id)) return false;
      if (
        item.stats.gamesPlayed === 0 &&
        activeRosterIdSet.size > 0 &&
        !activeRosterIdSet.has(item.player.id)
      ) {
        return false;
      }
      if (waiverOnlyRoleBreakouts && !roleBreakoutByPlayerId.has(item.player.id)) {
        return false;
      }
      if (waiverMinGames > 0 && item.teamSched.gamesCount < waiverMinGames) {
        return false;
      }
      if (
        waiverUnifiedActive &&
        !matchesPlayerUnifiedFilters(
          item.player,
          waiverUnifiedFilters,
          entityLookup
        )
      ) {
        return false;
      }
      if (q) {
        const hay = normalizeSearchText(
          `${item.player.name} ${item.player.teamAbbr} ${item.player.teamName} ${item.player.position}`
        );
        if (!matchesFantasySearchQuery(hay, q)) return false;
      }
      return true;
    });

    const withDeltas = filtered.map((item) => {
      const recent = computePlayerRecentWindowStats(
        item.player,
        leagueState.gameCorrections,
        latestActiveSeasonDateIso,
        leagueState.excludedGames
      );
      const nextWeekSched = targetWaiverWeekWindow?.teamSchedules?.[item.player.teamAbbr] || null;
      const nextWeekGamesCount = nextWeekSched?.gamesCount ?? 0;
      const nextWeekGamesList = nextWeekSched?.games ?? [];

      return {
        ...item,
        roleBreakout: roleBreakoutByPlayerId.get(item.player.id) || null,
        netWeekGain: Math.round((item.weekly.lockAdjustedFpts - dropWeekFpts) * 10) / 10,
        netPerGameGain: Math.round((item.stats.weightedFptsPerGame - dropPerGame) * 10) / 10,
        recentStats: recent,
        nextWeekSched,
        nextWeekGamesCount,
        nextWeekGamesList,
      };
    });

    withDeltas.sort((a, b) => {
      let cmp = 0;
      if (waiverTableSortKey && waiverTableSortKey !== 'default') {
        switch (waiverTableSortKey) {
          case 'name':
            cmp = a.player.name.localeCompare(b.player.name);
            break;
          case 'seasonTotalFpts':
            cmp = a.stats.seasonTotalFpts - b.stats.seasonTotalFpts;
            break;
          case 'seasonAvgFpts':
            cmp = a.stats.seasonAvgFpts - b.stats.seasonAvgFpts;
            break;
          case 'gamesNextWeek':
            cmp = a.nextWeekGamesCount - b.nextWeekGamesCount;
            break;
          case 'fpts7d':
            cmp = a.recentStats.stats7d.total - b.recentStats.stats7d.total;
            break;
          case 'fpts15d':
            cmp = a.recentStats.stats15d.total - b.recentStats.stats15d.total;
            break;
          case 'fpts30d':
            cmp = a.recentStats.stats30d.total - b.recentStats.stats30d.total;
            break;
          case 'netWeekGain':
            cmp = a.netWeekGain - b.netWeekGain;
            break;
          default:
            cmp = a.netWeekGain - b.netWeekGain;
            break;
        }
        return waiverTableSortAsc ? cmp : -cmp;
      }

      // Quick filter active (default)
      switch (waiverSortBy) {
        case 'streamingRole': {
          const aScore = a.roleBreakout
            ? (a.roleBreakout.streamingPriorityScore ?? (a.roleBreakout.gapGamesCount * 5 + a.roleBreakout.minDelta * 2))
            : -999;
          const bScore = b.roleBreakout
            ? (b.roleBreakout.streamingPriorityScore ?? (b.roleBreakout.gapGamesCount * 5 + b.roleBreakout.minDelta * 2))
            : -999;
          cmp = bScore - aScore || b.netWeekGain - a.netWeekGain || b.stats.seasonAvgFpts - a.stats.seasonAvgFpts;
          return cmp;
        }
        case 'formDelta':
          cmp = b.stats.formDeltaLast5 - a.stats.formDeltaLast5 || b.stats.last5AvgFpts - a.stats.last5AvgFpts;
          return cmp;
        case 'seasonAvg':
          cmp = b.stats.seasonAvgFpts - a.stats.seasonAvgFpts || b.stats.seasonTotalFpts - a.stats.seasonTotalFpts;
          return cmp;
        case 'netGainWeek':
        default:
          cmp = b.netWeekGain - a.netWeekGain || b.weekly.lockAdjustedFpts - a.weekly.lockAdjustedFpts;
          return cmp;
      }
    });

    return withDeltas;
  }, [
    enrichedCatalog,
    unavailableIds,
    activeRosterIdSet,
    waiverOnlyRoleBreakouts,
    roleBreakoutByPlayerId,
    waiverQuery,
    waiverMinGames,
    waiverUnifiedActive,
    waiverUnifiedFilters,
    entityLookup,
    waiverSortBy,
    waiverTableSortKey,
    waiverTableSortAsc,
    effectiveDropMember,
    targetWaiverWeekWindow,
    leagueState.gameCorrections,
    leagueState.excludedGames,
  ]);

  const topReplacementFreeAgent = useMemo(() => {
    const healthyFAs = enrichedCatalog
      .filter(
        (x) =>
          !unavailableIds.has(x.player.id) &&
          x.severity === 'healthy' &&
          x.stats.gamesPlayed >= 2
      )
      .sort((a, b) => b.weekly.lockAdjustedFpts - a.weekly.lockAdjustedFpts);
    return healthyFAs[0] || null;
  }, [enrichedCatalog, unavailableIds]);

  // Trade Analyzer Evaluation (Simulador de Traspasos Proyectivo Net Impact)
  const tradeEvaluation = useMemo(() => {
    const todayIso = getEasternTodayIso();
    const sendItems = tradeSendIds
      .map((id) => enrichedById.get(id))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    const receiveItems = tradeReceiveIds
      .map((id) => enrichedById.get(id))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const sumMetrics = (arr: typeof sendItems) =>
      arr.reduce(
        (acc, x) => {
          const rosRemainingGames = countRemainingGamesForTeam(
            x.player.teamAbbr,
            todayIso
          );
          const rosTotalFpts =
            x.stats.weightedFptsPerGame * rosRemainingGames;
          return {
            seasonFpts: acc.seasonFpts + x.stats.seasonAvgFpts,
            weightedFpts: acc.weightedFpts + x.stats.weightedFptsPerGame,
            weekFpts: acc.weekFpts + x.weekly.lockAdjustedFpts,
            weekGames: acc.weekGames + x.teamSched.gamesCount,
            rosRemainingGames: acc.rosRemainingGames + rosRemainingGames,
            rosTotalFpts: acc.rosTotalFpts + rosTotalFpts,
            makePts: acc.makePts + x.stats.avgShootingMakePts,
            missPenaltyPts:
              acc.missPenaltyPts + x.stats.avgShootingMissPenaltyPts,
            rebPts: acc.rebPts + x.stats.avgReboundPts,
            playDefPts: acc.playDefPts + x.stats.avgPlaymakingDefensePts,
            negPts: acc.negPts + x.stats.avgNegativeDisciplinePts,
          };
        },
        {
          seasonFpts: 0,
          weightedFpts: 0,
          weekFpts: 0,
          weekGames: 0,
          rosRemainingGames: 0,
          rosTotalFpts: 0,
          makePts: 0,
          missPenaltyPts: 0,
          rebPts: 0,
          playDefPts: 0,
          negPts: 0,
        }
      );

    const sendSum = sumMetrics(sendItems);
    const receiveSum = sumMetrics(receiveItems);

    const slotDiff = receiveItems.length - sendItems.length;
    let forcedDropItem: (typeof myRosterEnriched)[number] | null = null;
    let addedStreamItem: (typeof enrichedCatalog)[number] | null = null;

    if (
      slotDiff > 0 &&
      myRosterEnriched.length + slotDiff > OFFICIAL_LEAGUE_RULES.maxContracts
    ) {
      const remainingRoster = myRosterEnriched
        .filter((r) => !tradeSendIds.includes(r.player.id))
        .sort((a, b) => a.weekly.lockAdjustedFpts - b.weekly.lockAdjustedFpts);
      forcedDropItem = remainingRoster[0] || null;
    } else if (slotDiff < 0 && includeWaiverStreamSlotInTrade) {
      addedStreamItem = topReplacementFreeAgent || null;
    }

    const forcedDropRosGames = forcedDropItem
      ? countRemainingGamesForTeam(forcedDropItem.player.teamAbbr, todayIso)
      : 0;
    const forcedDropRosFpts = forcedDropItem
      ? forcedDropItem.stats.weightedFptsPerGame * forcedDropRosGames
      : 0;

    const addedStreamRosGames = addedStreamItem
      ? countRemainingGamesForTeam(addedStreamItem.player.teamAbbr, todayIso)
      : 0;
    const addedStreamRosFpts = addedStreamItem
      ? addedStreamItem.stats.weightedFptsPerGame * addedStreamRosGames
      : 0;

    const effectiveOutPerGame =
      sendSum.weightedFpts + (forcedDropItem?.stats.weightedFptsPerGame || 0);
    const effectiveInPerGame =
      receiveSum.weightedFpts +
      (addedStreamItem?.stats.weightedFptsPerGame || 0);

    const effectiveOutWeek =
      sendSum.weekFpts + (forcedDropItem?.weekly.lockAdjustedFpts || 0);
    const effectiveInWeek =
      receiveSum.weekFpts + (addedStreamItem?.weekly.lockAdjustedFpts || 0);

    const effectiveOutRosFpts = sendSum.rosTotalFpts + forcedDropRosFpts;
    const effectiveInRosFpts = receiveSum.rosTotalFpts + addedStreamRosFpts;

    return {
      sendItems,
      receiveItems,
      sendSum,
      receiveSum,
      forcedDropItem,
      addedStreamItem,
      netPerGame: Math.round((effectiveInPerGame - effectiveOutPerGame) * 10) / 10,
      netWeek: Math.round((effectiveInWeek - effectiveOutWeek) * 10) / 10,
      netRosTotalFpts:
        Math.round((effectiveInRosFpts - effectiveOutRosFpts) * 10) / 10,
    };
  }, [
    tradeSendIds,
    tradeReceiveIds,
    enrichedById,
    myRosterEnriched,
    includeWaiverStreamSlotInTrade,
    topReplacementFreeAgent,
  ]);

  // --- Handlers for Permanent Manual League Management ---

  const handleAutoOptimizeStarters = () => {
    commitLeagueState((prev) => {
      const sortedEnriched = [...myRosterEnriched].sort((a, b) => {
        if (Math.abs(b.weekly.lockAdjustedFpts - a.weekly.lockAdjustedFpts) >= 0.05) {
          return b.weekly.lockAdjustedFpts - a.weekly.lockAdjustedFpts;
        }
        if (Math.abs(b.weekly.rawFormulaFpts - a.weekly.rawFormulaFpts) >= 0.05) {
          return b.weekly.rawFormulaFpts - a.weekly.rawFormulaFpts;
        }
        if (Math.abs(b.stats.weightedFptsPerGame - a.stats.weightedFptsPerGame) >= 0.05) {
          return b.stats.weightedFptsPerGame - a.stats.weightedFptsPerGame;
        }
        if (Math.abs(b.stats.seasonAvgFpts - a.stats.seasonAvgFpts) >= 0.05) {
          return b.stats.seasonAvgFpts - a.stats.seasonAvgFpts;
        }
        return b.stats.seasonTotalFpts - a.stats.seasonTotalFpts;
      });

      const bestStarterIds = new Set(
        sortedEnriched
          .slice(0, OFFICIAL_LEAGUE_RULES.activeStarters)
          .map((x) => x.player.id)
      );

      const rankedStarters: FantasyRosterContract[] = [];
      const rankedBench: FantasyRosterContract[] = [];

      for (const item of sortedEnriched) {
        if (bestStarterIds.has(item.player.id)) {
          rankedStarters.push({ playerId: item.player.id, slot: 'starter' });
        } else {
          const origContract = prev.roster.find((c) => c.playerId === item.player.id);
          const keepIr = origContract?.slot === 'ir' && item.weekly.absenceTier === 'long_term';
          rankedBench.push({ playerId: item.player.id, slot: keepIr ? 'ir' : 'bench' });
        }
      }

      const handledIds = new Set([...rankedStarters, ...rankedBench].map((c) => c.playerId));
      for (const c of prev.roster) {
        if (!handledIds.has(c.playerId)) {
          rankedBench.push({ playerId: c.playerId, slot: 'bench' });
        }
      }

      return {
        ...prev,
        roster: [...rankedStarters, ...rankedBench],
      };
    });
    setActionBannerMsg(
      'Alineación optimizada y guardada: los 10 mejores jugadores ocupan los puestos titulares en riguroso orden de proyección y rendimiento.'
    );
  };

  const handleTogglePlayerSlot = (playerId: string) => {
    commitLeagueState((prev) => {
      const target = prev.roster.find((c) => c.playerId === playerId);
      if (!target) return prev;

      if (target.slot === 'starter') {
        return {
          ...prev,
          roster: prev.roster.map((c) =>
            c.playerId === playerId ? { ...c, slot: 'bench' } : c
          ),
        };
      }

      const currentStarters = prev.roster.filter((c) => c.slot === 'starter');
      if (currentStarters.length < OFFICIAL_LEAGUE_RULES.activeStarters) {
        return {
          ...prev,
          roster: prev.roster.map((c) =>
            c.playerId === playerId ? { ...c, slot: 'starter' } : c
          ),
        };
      }

      const sortedStartersAsc = [...currentStarters].sort((a, b) => {
        const va = enrichedById.get(a.playerId)?.weekly.lockAdjustedFpts ?? 0;
        const vb = enrichedById.get(b.playerId)?.weekly.lockAdjustedFpts ?? 0;
        return va - vb;
      });
      const demoteId = sortedStartersAsc[0]?.playerId;

      return {
        ...prev,
        roster: prev.roster.map((c) => {
          if (c.playerId === playerId) return { ...c, slot: 'starter' };
          if (c.playerId === demoteId) return { ...c, slot: 'bench' };
          return c;
        }),
      };
    });
  };

  const handleAddPlayerToMyRoster = (playerId: string) => {
    commitLeagueState((prev) => {
      if (prev.roster.some((c) => c.playerId === playerId)) return prev;
      if (prev.roster.length >= OFFICIAL_LEAGUE_RULES.maxContracts) return prev;
      const starterCount = prev.roster.filter((c) => c.slot === 'starter').length;
      const nextSlot: 'starter' | 'bench' =
        starterCount < OFFICIAL_LEAGUE_RULES.activeStarters ? 'starter' : 'bench';
      const { nextRivals, nextTaken } = stripPlayerFromAllRivals(
        prev.rivalRosters,
        prev.takenRivalIds,
        playerId
      );
      return {
        ...prev,
        rivalRosters: nextRivals,
        takenRivalIds: nextTaken,
        roster: [...prev.roster, { playerId, slot: nextSlot }],
      };
    });
  };

  const handleRemovePlayerFromMyRoster = (playerId: string) => {
    commitLeagueState((prev) => ({
      ...prev,
      roster: prev.roster.filter((c) => c.playerId !== playerId),
    }));
  };

  const handleAssignPlayerToRival = (playerId: string, targetRivalKey: string) => {
    const pObj = playersById.get(playerId);
    if (!pObj) return;

    if (targetRivalKey === '__generic__') {
      commitLeagueState((prev) => ({
        ...prev,
        roster: prev.roster.filter((c) => c.playerId !== playerId),
        takenRivalIds: Array.from(new Set([...prev.takenRivalIds, playerId])),
      }));
      setActionBannerMsg(`${pObj.name} marcado como ocupado en la liga (excluido de Waivers).`);
      return;
    }

    commitLeagueState((prev) => {
      const { nextRivals, nextTaken } = stripPlayerFromAllRivals(
        prev.rivalRosters,
        prev.takenRivalIds,
        playerId
      );
      const currentTeamList = nextRivals[targetRivalKey] || [];
      nextRivals[targetRivalKey] = Array.from(new Set([...currentTeamList, playerId]));
      return {
        ...prev,
        roster: prev.roster.filter((c) => c.playerId !== playerId),
        rivalRosters: nextRivals,
        takenRivalIds: nextTaken,
      };
    });

    const teamLabel = getRivalDisplayName(targetRivalKey);
    setActionBannerMsg(
      `${pObj.name} asignado a ${teamLabel} y guardado permanentemente.`
    );
  };

  const handleRemovePlayerFromRival = (playerId: string, rivalKey: string) => {
    const pObj = playersById.get(playerId);
    commitLeagueState((prev) => {
      const nextRivals = { ...(prev.rivalRosters || {}) };
      nextRivals[rivalKey] = (nextRivals[rivalKey] || []).filter((id) => id !== playerId);
      return {
        ...prev,
        rivalRosters: nextRivals,
        takenRivalIds: prev.takenRivalIds.filter((id) => id !== playerId),
      };
    });
    if (pObj) {
      setActionBannerMsg(`${pObj.name} liberado al mercado de Agentes Libres.`);
    }
  };

  const handleExecuteWaiverSwap = (addPlayerId: string, dropPlayerId?: string) => {
    const addObj = playersById.get(addPlayerId);
    if (!addObj) return;

    const hadFullRoster = leagueState.roster.length >= OFFICIAL_LEAGUE_RULES.maxContracts;
    const dropName = dropPlayerId
      ? playersById.get(dropPlayerId)?.name
      : effectiveDropMember?.player.name;

    commitLeagueState((prev) => {
      const { nextRivals, nextTaken } = stripPlayerFromAllRivals(
        prev.rivalRosters,
        prev.takenRivalIds,
        addPlayerId
      );

      if (prev.roster.length < OFFICIAL_LEAGUE_RULES.maxContracts && !dropPlayerId) {
        const starterCount = prev.roster.filter((c) => c.slot === 'starter').length;
        return {
          ...prev,
          rivalRosters: nextRivals,
          takenRivalIds: nextTaken,
          roster: [
            ...prev.roster,
            {
              playerId: addPlayerId,
              slot:
                starterCount < OFFICIAL_LEAGUE_RULES.activeStarters ? 'starter' : 'bench',
            },
          ],
        };
      }

      const targetDropId =
        dropPlayerId ||
        effectiveDropMember?.player.id ||
        prev.roster[prev.roster.length - 1]?.playerId;
      const droppedSlot =
        prev.roster.find((c) => c.playerId === targetDropId)?.slot || 'bench';

      const nextRoster = prev.roster
        .filter((c) => c.playerId !== targetDropId)
        .concat({ playerId: addPlayerId, slot: droppedSlot });

      return {
        ...prev,
        rivalRosters: nextRivals,
        takenRivalIds: nextTaken,
        roster: normalizeRosterSlots(nextRoster),
      };
    });

    setActionBannerMsg(
      dropName && hadFullRoster
        ? `Movimiento guardado: Alta de ${addObj.name} × Corte de ${dropName} (plantilla en 12/12 contratos; ${dropName} pasa a Agentes Libres).`
        : `Incorporado ${addObj.name} a ${leagueState.myTeamName}.`
    );
  };

  const handleApplyTradeToLeague = () => {
    if (tradeEvaluation.sendItems.length === 0 || tradeEvaluation.receiveItems.length === 0) {
      return;
    }

    // Identify if the incoming players belong to a specific rival team so we can transfer outgoing players there
    const detectedRivalOwners = new Set<string>();
    for (const rec of tradeEvaluation.receiveItems) {
      const owner = rivalOwnerByPlayerId.get(rec.player.id);
      if (owner) detectedRivalOwners.add(owner.teamKey);
    }
    const singlePartnerRivalKey =
      detectedRivalOwners.size === 1 ? Array.from(detectedRivalOwners)[0] : null;

    commitLeagueState((prev) => {
      const sendSet = new Set(tradeSendIds);
      const forcedDropId = tradeEvaluation.forcedDropItem?.player.id || null;

      let nextRoster = prev.roster.filter(
        (c) => !sendSet.has(c.playerId) && c.playerId !== forcedDropId
      );

      let nextRivals = { ...(prev.rivalRosters || {}) };
      let nextTaken = [...(prev.takenRivalIds || [])];

      // Remove incoming players from any rival roster and add to my roster
      for (const recId of tradeReceiveIds) {
        const cleaned = stripPlayerFromAllRivals(nextRivals, nextTaken, recId);
        nextRivals = cleaned.nextRivals;
        nextTaken = cleaned.nextTaken;
        if (!nextRoster.some((c) => c.playerId === recId)) {
          nextRoster.push({ playerId: recId, slot: 'starter' });
        }
      }

      // Send outgoing players to the trade partner rival team (or generic occupied if partner wasn't registered)
      for (const sentId of tradeSendIds) {
        if (singlePartnerRivalKey) {
          const list = nextRivals[singlePartnerRivalKey] || [];
          nextRivals[singlePartnerRivalKey] = Array.from(new Set([...list, sentId]));
        } else {
          nextTaken = Array.from(new Set([...nextTaken, sentId]));
        }
      }

      return {
        ...prev,
        roster: normalizeRosterSlots(nextRoster),
        rivalRosters: nextRivals,
        takenRivalIds: nextTaken,
      };
    });

    const partnerLabel = singlePartnerRivalKey
      ? getRivalDisplayName(singlePartnerRivalKey)
      : 'equipo rival';
    setActionBannerMsg(
      `Traspaso ejecutado y guardado permanentemente con ${partnerLabel}. Plantillas y mercado de Agentes Libres actualizados.`
    );
    setTradeSendIds([]);
    setTradeReceiveIds([]);
  };

  const excludedGamesCount = useMemo(
    () => Object.keys(leagueState.excludedGames || {}).length,
    [leagueState.excludedGames]
  );

  const handleToggleExcludeGame = useCallback(
    (
      game: { eventId: string; date: string; awayAbbr?: string; homeAbbr?: string },
      exclude: boolean,
      reason?: string
    ) => {
      const safeEventId = String(game.eventId || '').trim();
      if (!safeEventId) return;
      const matchupLabel =
        game.awayAbbr && game.homeAbbr
          ? `${game.awayAbbr} @ ${game.homeAbbr} (${game.date})`
          : `Partido ${safeEventId} (${game.date})`;

      commitLeagueState((prev) => {
        const nextExcluded = { ...(prev.excludedGames || {}) };
        if (exclude) {
          nextExcluded[safeEventId] = {
            eventId: safeEventId,
            date: game.date || getEasternTodayIso(),
            awayAbbr: game.awayAbbr,
            homeAbbr: game.homeAbbr,
            reason: (reason || 'Final NBA Cup (No puntúa en Fantasy)').trim().slice(0, 140),
            excludedAt: Date.now(),
          };
        } else {
          delete nextExcluded[safeEventId];
        }
        return {
          ...prev,
          excludedGames: nextExcluded,
        };
      });

      setActionBannerMsg(
        exclude
          ? `${matchupLabel} marcado como excluido (0 pts en Fantasy) y guardado.`
          : `${matchupLabel} restaurado: vuelve a sumar puntos en el Fantasy.`
      );
    },
    [commitLeagueState]
  );

  const handleUndoLastBulkBatch = () => {
    if (!bulkUndoSnapshot) return;
    const restored = cloneFantasyLeagueState(bulkUndoSnapshot);
    commitLeagueState(() => restored);
    setBulkUndoSnapshot(null);
    setActionBannerMsg('Último lote de cambios masivos deshecho correctamente.');
  };

  // Reference players for Rules live verification (Shai + Jamal Murray + user stars)
  const referenceValidationPlayers = useMemo(() => {
    const targets = ['shai gilgeous alexander', 'jamal murray'];
    const found: Array<(typeof enrichedCatalog)[number]> = [];
    for (const t of targets) {
      const match = enrichedCatalog.find(
        (x) => normalizePlayerLookupKey(x.player.name) === t
      );
      if (match) found.push(match);
    }
    for (const r of myRosterEnriched.slice(0, 2)) {
      if (!found.some((f) => f.player.id === r.player.id)) {
        found.push(r);
      }
    }
    return found;
  }, [enrichedCatalog, myRosterEnriched]);

  // Injured & B2B-Risk Players + Same-Team Rotation Streamers (Tab 4)
  const injuryRotationCards = useMemo(() => {
    const injuredItems = enrichedCatalog
      .filter((x) => {
        const hasAlert =
          x.weekly.absenceTier !== 'healthy' ||
          Boolean(
            x.injury &&
              (x.severity === 'out' ||
                x.severity === 'ir' ||
                x.severity === 'doubtful' ||
                x.severity === 'questionable' ||
                x.severity === 'dtd' ||
                x.severity === 'suspended')
          );
        if (!hasAlert) return false;
        if (injuryTierFilter === 'long_term') {
          return x.weekly.absenceTier === 'long_term';
        }
        if (injuryTierFilter === 'punctual_b2b') {
          return (
            x.weekly.absenceTier === 'punctual' ||
            x.weekly.absenceTier === 'b2b_rest'
          );
        }
        return true;
      })
      .sort((a, b) => {
        const aMine = leagueState.roster.some((c) => c.playerId === a.player.id) ? 1 : 0;
        const bMine = leagueState.roster.some((c) => c.playerId === b.player.id) ? 1 : 0;
        if (aMine !== bMine) return bMine - aMine;
        return b.stats.seasonAvgFpts - a.stats.seasonAvgFpts;
      })
      .slice(0, 16);

    return injuredItems.map((injItem) => {
      const isOnMyRoster = leagueState.roster.some(
        (c) => c.playerId === injItem.player.id
      );
      const beneficiaries = enrichedCatalog
        .filter(
          (cand) =>
            cand.player.teamAbbr === injItem.player.teamAbbr &&
            cand.player.id !== injItem.player.id &&
            cand.weekly.absenceTier === 'healthy' &&
            cand.stats.gamesPlayed >= 2
        )
        .sort((a, b) => {
          const aFree = !unavailableIds.has(a.player.id) ? 1 : 0;
          const bFree = !unavailableIds.has(b.player.id) ? 1 : 0;
          if (aFree !== bFree) return bFree - aFree;
          const aBreak = roleBreakoutByPlayerId.has(a.player.id) ? 1 : 0;
          const bBreak = roleBreakoutByPlayerId.has(b.player.id) ? 1 : 0;
          if (aBreak !== bBreak) return bBreak - aBreak;
          return (
            b.stats.formDeltaLast5 - a.stats.formDeltaLast5 ||
            b.weekly.lockAdjustedFpts - a.weekly.lockAdjustedFpts
          );
        })
        .slice(0, 2);

      return {
        injItem,
        isOnMyRoster,
        beneficiaries,
      };
    });
  }, [
    enrichedCatalog,
    injuryTierFilter,
    leagueState.roster,
    unavailableIds,
    roleBreakoutByPlayerId,
  ]);

  const renderSeverityText = (
    severity: FantasyInjurySeverity,
    labelEs?: string,
    absenceTier?: FantasyAbsenceTier,
    absenceLabelEs?: string
  ) => {
    if (absenceTier === 'long_term' || severity === 'ir' || severity === 'suspended') {
      return (
        <span className="text-rose-400 font-semibold">
          {absenceLabelEs || labelEs || 'Larga duración (0 PJ)'}
        </span>
      );
    }
    if (absenceTier === 'b2b_rest') {
      return (
        <span className="text-sky-300 font-semibold">
          {absenceLabelEs || labelEs || 'Riesgo descanso B2B'}
        </span>
      );
    }
    if (absenceTier === 'punctual' || severity !== 'healthy') {
      return (
        <span
          className={
            severity === 'doubtful' || severity === 'out'
              ? 'text-amber-300 font-semibold'
              : 'text-amber-300 font-medium'
          }
        >
          {absenceLabelEs || labelEs || 'Baja puntual (DTD)'}
        </span>
      );
    }
    return <span className="text-emerald-400 font-medium">Sano</span>;
  };

  const renderAvailabilityLabel = (playerId: string) => {
    if (leagueState.roster.some((c) => c.playerId === playerId)) {
      return <span className="text-orange-400 font-medium">{leagueState.myTeamName}</span>;
    }
    const rivalOwner = rivalOwnerByPlayerId.get(playerId);
    if (rivalOwner) {
      return <span className="text-slate-400">En {rivalOwner.teamName}</span>;
    }
    if (leagueState.takenRivalIds.includes(playerId)) {
      return <span className="text-slate-400">Ocupado (Rival)</span>;
    }
    return <span className="text-emerald-400 font-medium">Libre en Waivers</span>;
  };

  const activeWeekIndex = effectiveWeeks.findIndex(
    (w) => w.id === (activeWeek?.id || selectedWeekId)
  );
  const canPrevWeek = activeWeekIndex > 0;
  const canNextWeek =
    activeWeekIndex >= 0 && activeWeekIndex < effectiveWeeks.length - 1;
  const managerPendingCount = bulkQueue.length + excludedGamesCount;
  const radarOpportunitiesCount =
    streamingRadarAlerts.length + injuryWaiverOpportunities.length;

  return (
    <div className="space-y-4 min-w-0 max-w-full">
      {/* Compact Command Header: Franchise Metadata + Single League Manager Action + Global Week Selector */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-3.5 min-w-0 max-w-full">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 min-w-0">
              <span className="font-semibold text-orange-400">
                {leagueState.myTeamName}
              </span>
              <span aria-hidden="true">·</span>
              <span>Temporada NBA {activeSeasonLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {activeRivalTeamsCount} rivales ({totalRivalPlayersCount} jug.)
              </span>
              <span aria-hidden="true">·</span>
              {diskSaveStatus === 'saving' ? (
                <span className="text-amber-300 font-medium">
                  Sincronizando...
                </span>
              ) : storageMode === 'upstash-redis' ? (
                <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                  <Cloud className="w-3.5 h-3.5 shrink-0" />
                  <span>Nube sincronizada</span>
                </span>
              ) : diskSaveStatus === 'saved' ? (
                <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Guardado</span>
                </span>
              ) : (
                <span className="text-slate-300 font-medium">
                  Copia local activa
                </span>
              )}
            </div>

            <h1 className="text-lg sm:text-xl font-bold text-slate-100 tracking-tight leading-snug">
              Asistente Fantasy NBA
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setManagerTab('my_team');
                setRosterModalOpen(true);
              }}
              className="min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold bg-orange-500 hover:bg-orange-400 text-slate-950 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span>Gestionar Liga</span>
              {managerPendingCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-mono tabular-nums font-bold rounded bg-slate-950 text-orange-400 shrink-0">
                  {managerPendingCount}
                </span>
              )}
            </button>

            <button
              type="button"
              disabled={contextRefreshing || contextLoading}
              onClick={() => void fetchNbaFantasyContext(true)}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#0B1120] border border-[#1E293B] hover:border-slate-600 text-slate-300 hover:text-white rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
              title="Actualizar partes médicos y calendario NBA"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-orange-400 shrink-0 ${
                  contextRefreshing ? 'animate-spin' : ''
                }`}
              />
              <span>Actualizar Partes</span>
            </button>
          </div>
        </div>

        {/* Single Global Week Selector Bar (Monday Lock Horizon) + Injury Projection Mode */}
        {effectiveWeeks.length > 0 && (
          <div className="pt-3 border-t border-[#1E293B] flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 min-w-0">
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-0 w-full lg:w-auto">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 whitespace-nowrap shrink-0">
                <Calendar className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                <span>Semana (Lun–Dom):</span>
              </span>
              <div className="flex items-center gap-1.5 flex-1 sm:flex-initial min-w-0">
                <button
                  type="button"
                  disabled={!canPrevWeek}
                  onClick={() =>
                    canPrevWeek &&
                    setSelectedWeekId(effectiveWeeks[activeWeekIndex - 1].id)
                  }
                  aria-label="Semana anterior"
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-white hover:border-orange-500/50 disabled:opacity-35 disabled:cursor-not-allowed transition-colors shrink-0"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <select
                  value={activeWeek?.id || selectedWeekId}
                  onChange={(e) => setSelectedWeekId(e.target.value)}
                  className="flex-1 sm:w-72 min-h-[36px] px-3 py-1.5 text-xs bg-[#0B1120] border border-[#1E293B] rounded-lg text-slate-100 font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 focus:border-orange-500"
                >
                  {effectiveWeeks.map((wk) => (
                    <option key={wk.id} value={wk.id}>
                      {wk.label} ({wk.rangeLabel}) {wk.isLocked ? '[Bloqueada]' : '[Abierta]'}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!canNextWeek}
                  onClick={() =>
                    canNextWeek &&
                    setSelectedWeekId(effectiveWeeks[activeWeekIndex + 1].id)
                  }
                  aria-label="Semana siguiente"
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-white hover:border-orange-500/50 disabled:opacity-35 disabled:cursor-not-allowed transition-colors shrink-0"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-0.5 bg-[#0B1120] border border-[#1E293B] rounded-lg text-xs w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setProjectionMode('smart')}
                  title="Distingue bajas puntuales (DTD/Duda), descansos en Back-to-Back y bajas de larga duración (Out/IR)"
                  className={`min-h-[32px] px-3 py-1 rounded-md font-medium transition-colors text-center whitespace-nowrap ${
                    projectionMode === 'smart'
                      ? 'bg-[#1E293B] text-orange-400 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Bajas: Inteligente
                </button>
                <button
                  type="button"
                  onClick={() => setProjectionMode('conservative')}
                  title="Aplica recortes más estrictos ante dudas médicas o semanas con Back-to-Back"
                  className={`min-h-[32px] px-3 py-1 rounded-md font-medium transition-colors text-center whitespace-nowrap ${
                    projectionMode === 'conservative'
                      ? 'bg-[#1E293B] text-amber-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Conservador
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Feedback Banner on Roster / Market Actions */}
      {actionBannerMsg && (
        <div className="bg-[#131C2E] border border-emerald-500/40 rounded-lg px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-emerald-300">
          <span className="flex items-center gap-2 min-w-0">
            <Check className="w-4 h-4 shrink-0" />
            <span className="truncate">{actionBannerMsg}</span>
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {bulkUndoSnapshot && (
              <button
                type="button"
                onClick={handleUndoLastBulkBatch}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500/20 border border-amber-500/40 hover:bg-amber-500/30 text-amber-200 font-semibold transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Deshacer último lote</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setActionBannerMsg(null)}
              aria-label="Cerrar aviso"
              className="text-slate-400 hover:text-white shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Compact 3-Column KPI Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 bg-[#131C2E] border border-[#1E293B] rounded-lg divide-y md:divide-y-0 md:divide-x divide-[#1E293B]">
        <div className="px-4 py-3">
          <p className="text-xs text-slate-400">
            Contratos · {leagueState.myTeamName}
          </p>
          <div className="mt-0.5 flex items-baseline justify-between gap-2">
            <p className="text-xl font-bold font-mono tabular-nums text-slate-100">
              {myRosterEnriched.length}/{OFFICIAL_LEAGUE_RULES.maxContracts}
            </p>
            <p className="text-xs text-slate-400 font-mono tabular-nums">
              {myStarters.length}/10 tit. · {myBench.length}/2 res.
            </p>
          </div>
        </div>

        <div className="px-4 py-3">
          <p className="text-xs text-slate-400 flex items-center gap-1.5">
            <span>Fórmula semana ({lineupTotals.totalGames} PJ × Media)</span>
            <span
              className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-orange-500/15 text-orange-400 cursor-help hover:bg-orange-500/25 transition-colors"
              title="Proyección teórica semanal sumando los partidos programados de tus 10 titulares multiplicados por su media de temporada sin descontar bajas."
            >
              <Info className="w-2.5 h-2.5" />
            </span>
          </p>
          <div className="mt-0.5 flex items-baseline justify-between gap-2">
            <p className="text-xl font-bold font-mono tabular-nums text-orange-400">
              {lineupTotals.rawFormulaSum.toFixed(1)} FPTS
            </p>
            <p className="text-xs text-slate-400 font-mono tabular-nums">
              {lineupTotals.totalGames} PJ sin bajas
            </p>
          </div>
        </div>

        <div className="px-4 py-3">
          <p className="text-xs text-slate-400">Proyección ajustada de cierre</p>
          <div className="mt-0.5 flex items-baseline justify-between gap-2">
            <p className="text-xl font-bold font-mono tabular-nums text-cyan-400">
              {lineupTotals.adjustedLockSum.toFixed(1)} FPTS
            </p>
            <p className="text-xs text-slate-400 font-mono tabular-nums truncate">
              {lineupTotals.playableGamesSum.toFixed(1)}/{lineupTotals.totalGames} PJ est.
              {lineupTotals.injuredStartersCount > 0
                ? ` · ${lineupTotals.injuredStartersCount} alerta${
                    lineupTotals.injuredStartersCount === 1 ? '' : 's'
                  }`
                : ' · sin bajas'}
            </p>
          </div>
        </div>
      </div>

      {/* Main 4-Block Navigation */}
      <nav
        aria-label="Secciones principales de Fantasy NBA"
        className="flex items-center gap-1.5 bg-[#131C2E] border border-[#1E293B] p-1.5 rounded-lg w-full overflow-x-auto"
      >
        <button
          type="button"
          onClick={() => handleSelectPrimarySection('lineup')}
          className={`min-h-[40px] flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
            currentNav.primary === 'lineup'
              ? 'bg-orange-500 text-slate-950'
              : 'text-slate-300 hover:text-white hover:bg-[#182338]'
          }`}
        >
          <Zap className="w-3.5 h-3.5 shrink-0" />
          <span>Mi Equipo</span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectPrimarySection('league')}
          className={`min-h-[40px] flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
            currentNav.primary === 'league'
              ? 'bg-orange-500 text-slate-950'
              : 'text-slate-300 hover:text-white hover:bg-[#182338]'
          }`}
        >
          <Swords className="w-3.5 h-3.5 shrink-0" />
          <span>Liga y Duelos</span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectPrimarySection('market')}
          className={`min-h-[40px] flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
            currentNav.primary === 'market'
              ? 'bg-orange-500 text-slate-950'
              : 'text-slate-300 hover:text-white hover:bg-[#182338]'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5 shrink-0" />
          <span>Mercado</span>
          <span
            className={`font-mono tabular-nums text-[11px] ${
              currentNav.primary === 'market'
                ? 'text-slate-900/80'
                : 'text-slate-400'
            }`}
          >
            ({availableWaiverPool.length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectPrimarySection('rules')}
          className={`min-h-[40px] flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
            currentNav.primary === 'rules'
              ? 'bg-orange-500 text-slate-950'
              : 'text-slate-300 hover:text-white hover:bg-[#182338]'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5 shrink-0" />
          <span>Reglas</span>
        </button>
      </nav>

      {/* Sub-Navigation for LIGA Y DUELOS */}
      {currentNav.primary === 'league' && (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => handleSelectFantasyTab('teams')}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                currentNav.leagueSubTab === 'teams'
                  ? 'bg-[#1E293B] text-orange-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>Equipos de la Liga ({activeRivalTeamsCount + 1})</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectFantasyTab('matchup')}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                currentNav.leagueSubTab === 'matchup'
                  ? 'bg-[#1E293B] text-orange-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Swords className="w-3.5 h-3.5 shrink-0" />
              <span>Comparativa 10v10</span>
            </button>
          </div>
        </div>
      )}

      {/* Sub-Navigation for MERCADO */}
      {currentNav.primary === 'market' && (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => handleSelectFantasyTab('waivers')}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                currentNav.marketSubTab === 'waivers'
                  ? 'bg-[#1E293B] text-orange-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5 shrink-0" />
              <span>Agentes Libres ({availableWaiverPool.length})</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectFantasyTab('radar')}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                currentNav.marketSubTab === 'radar'
                  ? 'bg-[#1E293B] text-orange-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>
                Radar de Bajas y Chollos
                {radarOpportunitiesCount > 0 ? ` (${radarOpportunitiesCount})` : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectFantasyTab('trades')}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                currentNav.marketSubTab === 'trades'
                  ? 'bg-[#1E293B] text-orange-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
              <span>Traspasos</span>
            </button>
          </div>
        </div>
      )}

      {/* BLOCK 1: MI EQUIPO */}
      {currentNav.primary === 'lineup' && (
        <FantasyLineupTab
          leagueState={leagueState}
          activeWeek={activeWeek}
          effectivePlayers={effectivePlayers}
          teams={teams}
          myRosterEnriched={myRosterEnriched}
          myStarters={myStarters}
          myBench={myBench}
          displayedStarters={displayedStarters}
          displayedBench={displayedBench}
          optimalStarterIds={optimalStarterIds}
          weeklyLineupCoverage={weeklyLineupCoverage}
          streamingRadarAlerts={streamingRadarAlerts}
          rosterUnifiedFilters={rosterUnifiedFilters}
          setRosterUnifiedFilters={setRosterUnifiedFilters}
          rosterUnifiedActive={rosterUnifiedActive}
          rosterSortKey={rosterSortKey}
          rosterSortAsc={rosterSortAsc}
          onRosterSort={handleRosterSort}
          onAutoOptimizeStarters={handleAutoOptimizeStarters}
          onTogglePlayerSlot={handleTogglePlayerSlot}
          onOpenManagerModal={(tab) => {
            setManagerTab(tab);
            setRosterModalOpen(true);
          }}
          onInspectEntity={onInspectEntity}
          onInspectPlayerLogs={setInspectedPlayerForLogsId}
          onJumpToStreamingWaivers={(onlyBreakouts, sortMode, tab) => {
            setWaiverOnlyRoleBreakouts(onlyBreakouts);
            setWaiverSortBy(sortMode);
            handleSelectFantasyTab(tab);
          }}
          onSelectFantasyTab={handleSelectFantasyTab}
          renderSeverityText={renderSeverityText}
        />
      )}

      {/* BLOCK 2: LIGA Y DUELOS -> EQUIPOS DE LA LIGA */}
      {currentNav.primary === 'league' && currentNav.leagueSubTab === 'teams' && (
        <FantasyLeagueTeamsTab
          leagueState={leagueState}
          rivalSlotKeys={rivalSlotKeys}
          getRivalDisplayName={getRivalDisplayName}
          enrichedById={enrichedById}
          activeWeek={activeWeek}
          onInspectEntity={onInspectEntity}
          onInspectPlayerLogs={(pid) => setInspectedPlayerForLogsId(pid)}
          onOpenTeamManager={(teamKey) => {
            if (teamKey === MY_TEAM_KEY) {
              setManagerTab('my_team');
            } else {
              setManagerTab('rivals_manager');
              setSelectedRivalTeamId(teamKey);
            }
            setRosterModalOpen(true);
          }}
          onCompareTeams={(teamAKey, teamBKey) => {
            setRequestedMatchupPair({
              teamAKey,
              teamBKey,
              nonce: Date.now(),
            });
            handleSelectFantasyTab('matchup');
          }}
        />
      )}

      {/* BLOCK 2: LIGA Y DUELOS -> COMPARATIVA 10v10 */}
      {currentNav.primary === 'league' && currentNav.leagueSubTab === 'matchup' && (
        <FantasyMatchupComparatorTab
          leagueState={leagueState}
          rivalSlotKeys={rivalSlotKeys}
          getRivalDisplayName={getRivalDisplayName}
          enrichedCatalog={enrichedCatalog}
          enrichedById={enrichedById}
          teamsByAbbr={teamsByAbbr}
          effectiveWeeks={effectiveWeeks}
          seasonWeeks={nbaContext?.seasonWeeks}
          projectionMode={projectionMode}
          onChangeProjectionMode={setProjectionMode}
          onInspectEntity={onInspectEntity}
          onInspectPlayerLogs={(pid) => setInspectedPlayerForLogsId(pid)}
          requestedPair={requestedMatchupPair}
        />
      )}

      {/* BLOCK 3: MERCADO -> AGENTES LIBRES */}
      {currentNav.primary === 'market' && currentNav.marketSubTab === 'waivers' && (
        <FantasyWaiversTab
          activeSeasonLabel={activeSeasonLabel}
          latestActiveSeasonDateIso={latestActiveSeasonDateIso}
          leagueState={leagueState}
          activeWeek={activeWeek}
          targetWaiverWeekWindow={targetWaiverWeekWindow}
          effectivePlayers={effectivePlayers}
          teams={teams}
          enrichedCatalog={enrichedCatalog}
          enrichedById={enrichedById}
          myRosterEnriched={myRosterEnriched}
          totalRivalPlayersCount={totalRivalPlayersCount}
          effectiveDropMember={effectiveDropMember}
          setSelectedDropPlayerId={setSelectedDropPlayerId}
          injuryWaiverOpportunities={injuryWaiverOpportunities}
          weeklyLineupCoverage={weeklyLineupCoverage}
          streamingRadarAlerts={streamingRadarAlerts}
          availableWaiverPool={availableWaiverPool}
          waiverMinGames={waiverMinGames}
          setWaiverMinGames={setWaiverMinGames}
          waiverOnlyRoleBreakouts={waiverOnlyRoleBreakouts}
          setWaiverOnlyRoleBreakouts={setWaiverOnlyRoleBreakouts}
          waiverSortBy={waiverSortBy}
          setWaiverSortBy={setWaiverSortBy}
          waiverTableSortKey={waiverTableSortKey}
          waiverTableSortAsc={waiverTableSortAsc}
          setWaiverTableSortKey={setWaiverTableSortKey}
          setWaiverTableSortAsc={setWaiverTableSortAsc}
          onWaiverTableSort={handleWaiverTableSort}
          waiverQuery={waiverQuery}
          setWaiverQuery={setWaiverQuery}
          waiverUnifiedFilters={waiverUnifiedFilters}
          setWaiverUnifiedFilters={setWaiverUnifiedFilters}
          rivalSlotKeys={rivalSlotKeys}
          getRivalDisplayName={getRivalDisplayName}
          onExecuteWaiverSwap={handleExecuteWaiverSwap}
          onAssignPlayerToRival={handleAssignPlayerToRival}
          onOpenManagerModal={(tab) => {
            setManagerTab(tab);
            setRosterModalOpen(true);
          }}
          onInspectEntity={onInspectEntity}
          onInspectPlayerLogs={(pid) => setInspectedPlayerForLogsId(pid)}
          onOpenMarketRadar={() => handleSelectFantasyTab('radar')}
        />
      )}

      {/* BLOCK 3: MERCADO -> RADAR DE BAJAS Y CHOLLOS */}
      {currentNav.primary === 'market' && currentNav.marketSubTab === 'radar' && (
        <FantasyMarketRadarTab
          leagueState={leagueState}
          activeWeek={activeWeek}
          myRosterEnriched={myRosterEnriched}
          effectiveDropMember={effectiveDropMember}
          setSelectedDropPlayerId={setSelectedDropPlayerId}
          weeklyLineupCoverage={weeklyLineupCoverage}
          streamingRadarAlerts={streamingRadarAlerts}
          injuryWaiverOpportunities={injuryWaiverOpportunities}
          injuryTierFilter={injuryTierFilter}
          setInjuryTierFilter={setInjuryTierFilter}
          injuryRotationCards={injuryRotationCards}
          roleBreakoutByPlayerId={roleBreakoutByPlayerId}
          onExecuteWaiverSwap={handleExecuteWaiverSwap}
          onFilterWaiversByBreakouts={() => {
            setWaiverOnlyRoleBreakouts(true);
            setWaiverSortBy('streamingRole');
            handleSelectFantasyTab('waivers');
          }}
          onInspectEntity={onInspectEntity}
          onOpenRadarMinutesUsage={onOpenRadarMinutesUsage}
          renderSeverityText={renderSeverityText}
          renderAvailabilityLabel={renderAvailabilityLabel}
        />
      )}

      {/* BLOCK 3: MERCADO -> TRASPASOS */}
      {currentNav.primary === 'market' && currentNav.marketSubTab === 'trades' && (
        <FantasyTradesTab
          leagueState={leagueState}
          activeWeek={activeWeek}
          enrichedCatalog={enrichedCatalog}
          rivalOwnerByPlayerId={rivalOwnerByPlayerId}
          tradeEvaluation={tradeEvaluation}
          includeWaiverStreamSlotInTrade={includeWaiverStreamSlotInTrade}
          setIncludeWaiverStreamSlotInTrade={setIncludeWaiverStreamSlotInTrade}
          setTradeSendIds={setTradeSendIds}
          setTradeReceiveIds={setTradeReceiveIds}
          onApplyTradeToLeague={handleApplyTradeToLeague}
        />
      )}

      {/* BLOCK 4: REGLAS Y NORMATIVA OFICIAL */}
      {currentNav.primary === 'rules' && (
        <FantasyRulesTab
          activeSeasonLabel={activeSeasonLabel}
          referenceValidationPlayers={referenceValidationPlayers}
          onInspectAuditPlayer={(pid) => setInspectedPlayerForLogsId(pid)}
        />
      )}

      {/* MODAL 1: UNIFIED LEAGUE MANAGER (MI EQUIPO, RIVALES, LOTES, EXCLUIDOS, NUBE/COPIA) */}
      {rosterModalOpen && (
        <FantasyLeagueManagerModal
          managerTab={managerTab}
          setManagerTab={setManagerTab}
          onClose={() => setRosterModalOpen(false)}
          leagueState={leagueState}
          commitLeagueState={commitLeagueState}
          effectivePlayers={effectivePlayers}
          playersById={playersById}
          enrichedCatalog={enrichedCatalog}
          enrichedById={enrichedById}
          myRosterEnriched={myRosterEnriched}
          rivalSlotKeys={rivalSlotKeys}
          activeRivalTeamsCount={activeRivalTeamsCount}
          totalRivalPlayersCount={totalRivalPlayersCount}
          rivalOwnerByPlayerId={rivalOwnerByPlayerId}
          getRivalDisplayName={getRivalDisplayName}
          selectedRivalTeamId={selectedRivalTeamId}
          setSelectedRivalTeamId={setSelectedRivalTeamId}
          setExtraRivalSlotsCount={setExtraRivalSlotsCount}
          bulkQueue={bulkQueue}
          setBulkQueue={setBulkQueue}
          bulkUndoSnapshot={bulkUndoSnapshot}
          setBulkUndoSnapshot={setBulkUndoSnapshot}
          storageMode={storageMode}
          diskSaveStatus={diskSaveStatus}
          cloudSyncFeedback={cloudSyncFeedback}
          setCloudSyncFeedback={setCloudSyncFeedback}
          onForcePushToCloud={handleForcePushToCloud}
          onPullLatestFromServer={pullLatestManualStateFromServer}
          onTogglePlayerSlot={handleTogglePlayerSlot}
          onAddPlayerToMyRoster={handleAddPlayerToMyRoster}
          onRemovePlayerFromMyRoster={handleRemovePlayerFromMyRoster}
          onAssignPlayerToRival={handleAssignPlayerToRival}
          onRemovePlayerFromRival={handleRemovePlayerFromRival}
          onInspectPlayerLogs={(pid) => setInspectedPlayerForLogsId(pid)}
          onActionBanner={(msg) => setActionBannerMsg(msg)}
          teams={teams}
          activeSeasonLabel={activeSeasonLabel}
          onToggleExcludeGame={handleToggleExcludeGame}
        />
      )}

      {/* MODAL 2: UNIFIED PLAYER GAME-BY-GAME FPTS AUDIT BREAKDOWN (WITH PLAYER SWITCHER) */}
      {inspectedPlayerForLogsId && enrichedById.get(inspectedPlayerForLogsId) && (
        <FantasyBreakdownAuditModal
          item={enrichedById.get(inspectedPlayerForLogsId)!}
          activeSeasonLabel={activeSeasonLabel}
          leagueState={leagueState}
          enrichedCatalog={enrichedCatalog}
          onSelectPlayer={setInspectedPlayerForLogsId}
          onClose={() => setInspectedPlayerForLogsId(null)}
          onSaveGameCorrection={handleSaveGameCorrection}
          onToggleExcludeGame={handleToggleExcludeGame}
        />
      )}
    </div>
  );
}
