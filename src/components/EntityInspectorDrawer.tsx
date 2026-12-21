import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Briefcase,
  Calendar,
  Crown,
  Expand,
  FlaskConical,
  Maximize2,
  PanelRight,
  Sliders,
  Star,
  Swords,
  Target,
  TrendingUp,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type {
  DraftHistoryPayload,
  ExperienceMode,
  InjuriesRotationPayload,
  LeagueContractsPayload,
  NbaPlayerDossierAdvancedResponse,
  NbaTeamDossierAdvancedResponse,
  PlayerCareerProfile,
  PlayerGameLog,
  PlayerInspectorDossier,
  PlayerSummary,
  RosterPlayerItem,
  SearchPlayerResult,
  TeamCareerHistory,
  TeamSummary,
  TradeExceptionRecord,
  WindowSize,
} from '../types/nba';
import type { LeagueBenchmarks } from '../utils/humanize';
import {
  buildInjuriesLookupIndex,
  findPlayerInjury,
} from '../utils/injuriesClient';
import { appLogger } from '../utils/logger';
import { InjuryStatusBadge } from './InjuryStatusBadge';
import { PlayerContractDraftPanel } from './PlayerContractDraftPanel';
import {
  resolveOwnBaselineSelection,
  resolveSampleSelection,
  type InspectorReferenceMode,
  type OwnBaselineMode,
  type PlayerSamplePreset,
} from '../utils/playerInspectorAnalytics';
import { PlayerAvatar, TeamLogo, getTeamBrandColors } from './NbaVisuals';
import { useThemeStyle } from '../context/ThemeStyleContext';
import {
  CareerHistoryPanel,
  computeActivePlayerCareerHighKpis,
  computeActiveTeamCareerHighKpis,
  fetchPlayerCareerProfileCached,
  fetchTeamCareerHistoryCached,
} from './CareerHistoryPanel';
import type {
  CareerHighPaceConfig,
  CareerPacePlayerEntry,
} from '../utils/careerHighPaceConfig';
import {
  fetchCareerHighPaceCached,
  getCachedCareerHighPace,
} from '../utils/careerHighPaceClient';
import {
  buildInstantPlayerAdvancedDossier,
  buildInstantTeamAdvancedDossier,
  computeClientLeagueBenchmarks,
  DEFAULT_PLAYER_NBA_KPI_KEYS,
  DEFAULT_TEAM_NBA_KPI_KEYS,
  NBA_ALL_KPIS_MAP,
  type InspectorStatScale,
} from '../utils/nbaInspectorAllKpis';
import {
  InspectorTabSuspenseFallback,
  loadSavedCustomNbaKpiKeys,
  STORAGE_INSPECTOR_SCALE_KEY,
  STORAGE_PLAYER_ALL_NBA_KPIS_KEY,
  STORAGE_TEAM_ALL_NBA_KPIS_KEY,
} from './inspector/inspectorHelpers';
import { PlayerOverviewTab } from './inspector/PlayerOverviewTab';
import { TeamOverviewTab } from './inspector/TeamOverviewTab';
import { isEditableKeyboardTarget } from '../utils/keyboardShortcuts';

// Re-export para compatibilidad 100% con importadores existentes
export {
  computePercentileAndDelta,
  type MetricPercentileInfo,
} from './inspector/inspectorHelpers';

// Pestañas pesadas con carga diferida (Fase 26C — code-splitting bajo demanda)
const PlayerChartsTab = lazy(() => import('./inspector/PlayerChartsTab'));
const PlayerGameLogTab = lazy(() => import('./inspector/PlayerGameLogTab'));
const PlayerNbaLabTab = lazy(() => import('./inspector/PlayerNbaLabTab'));
const TeamChartsTab = lazy(() => import('./inspector/TeamChartsTab'));
const TeamGameLogTab = lazy(() => import('./inspector/TeamGameLogTab'));
const TeamNbaLabTab = lazy(() => import('./inspector/TeamNbaLabTab'));

const teamAdvDossierCache = new Map<string, NbaTeamDossierAdvancedResponse>();
const playerAdvDossierCache = new Map<string, NbaPlayerDossierAdvancedResponse>();

interface EntityInspectorDrawerProps {
  entityType: 'player' | 'team' | null;
  entityId: string | null;
  players: PlayerSummary[];
  teams: TeamSummary[];
  experienceMode: ExperienceMode;
  benchmarks: LeagueBenchmarks;
  onSwitchToAdvanced: () => void;
  windowSize: WindowSize;
  defaultPlayerMatchWindow?: number;
  watchlistIds: Set<string>;
  onToggleWatchlist: (entityKey: string) => void;
  onClose: () => void;
  onOpenInComparator: (entityType: 'player' | 'team', entityId: string) => void;
  onSelectRosterPlayer: (item: SearchPlayerResult) => Promise<void>;
  showHeroicBadges?: boolean;
  defaultPlayerKpiKeys?: string[];
  defaultTeamKpiKeys?: string[];
  injuriesData?: InjuriesRotationPayload | null;
  contractsData?: LeagueContractsPayload | null;
  draftData?: DraftHistoryPayload | null;
  contractsLoading?: boolean;
  draftLoading?: boolean;
  contractsError?: string | null;
  draftError?: string | null;
  onEnsureContractsLoaded?: () => void;
  onEnsureDraftLoaded?: () => void;
  onOpenTradeMachine?: (payload: {
    teamAbbr: string;
    contractRecordId?: string | null;
    playerId: string;
    playerName: string;
  }) => void;
  onOpenInDuel?: (playerId: string) => void;
  onOpenTeamCapSheet?: (teamAbbr: string) => void;
  onOpenTeamMultiYearCapSheet?: (teamAbbr: string) => void;
  onOpenTeamTradeExceptions?: (teamAbbr: string) => void;
  onUseTpeInTradeMachine?: (tpe: TradeExceptionRecord) => void;
  onOpenDraftClass?: (year: number) => void;
  onOpenLineupLab?: (teamId: string) => void;
  onOpenZeroCostHub?: (
    scope: import('../types/nba').ZeroCostScope,
    metricId: import('../types/nba').ZeroCostMetricId
  ) => void;
  onOpenSosFatigueHub?: (teamAbbr: string) => void;
  onOpenMythsHub?: (
    entityType: 'team' | 'player',
    entityId: string,
    teamAbbr?: string
  ) => void;
  careerPaceConfig?: CareerHighPaceConfig;
  shortcutsBlocked?: boolean;
}

export function EntityInspectorDrawer({
  entityType,
  entityId,
  players,
  teams,
  experienceMode,
  benchmarks,
  windowSize,
  defaultPlayerMatchWindow = 18,
  watchlistIds,
  onToggleWatchlist,
  onClose,
  onOpenInComparator,
  onSelectRosterPlayer,
  showHeroicBadges = false,
  defaultPlayerKpiKeys = DEFAULT_PLAYER_NBA_KPI_KEYS,
  defaultTeamKpiKeys = DEFAULT_TEAM_NBA_KPI_KEYS,
  injuriesData = null,
  contractsData = null,
  draftData = null,
  contractsLoading = false,
  draftLoading = false,
  contractsError = null,
  draftError = null,
  onEnsureContractsLoaded,
  onEnsureDraftLoaded,
  onOpenTradeMachine,
  onOpenInDuel,
  onOpenTeamCapSheet,
  onOpenTeamMultiYearCapSheet,
  onOpenTeamTradeExceptions,
  onUseTpeInTradeMachine,
  onOpenDraftClass,
  onOpenLineupLab,
  onOpenZeroCostHub,
  onOpenSosFatigueHub,
  onOpenMythsHub,
  careerPaceConfig,
  shortcutsBlocked = false,
}: EntityInspectorDrawerProps) {
  const { isV2, isV3 } = useThemeStyle();
  const [displayMode, setDisplayMode] =
    useState<'wide' | 'fullscreen' | 'sidebar'>('wide');

  const [activeInspectorTab, setActiveInspectorTab] = useState<
    'overview' | 'charts' | 'gamelog' | 'career' | 'contract_draft' | 'roster' | 'nba_lab'
  >('overview');

  useEffect(() => {
    setActiveInspectorTab('overview');
  }, [entityType, entityId]);

  useEffect(() => {
    if (!entityId) return;
    if (entityType === 'player' || entityType === 'team') {
      if (!contractsData) onEnsureContractsLoaded?.();
    }
    if (entityType === 'player' && !draftData) {
      onEnsureDraftLoaded?.();
    }
  }, [
    entityType,
    entityId,
    contractsData,
    draftData,
    onEnsureContractsLoaded,
    onEnsureDraftLoaded,
  ]);

  useEffect(() => {
    if (experienceMode === 'simple' && activeInspectorTab === 'nba_lab') {
      setActiveInspectorTab('overview');
    }
  }, [experienceMode, activeInspectorTab]);

  // Player sample & KPI reference state (shared between Overview, Charts and GameLog)
  const [samplePreset, setSamplePreset] =
    useState<PlayerSamplePreset>('season_2027');
  const [sliderCount, setSliderCount] = useState<number>(defaultPlayerMatchWindow);

  useEffect(() => {
    if (typeof defaultPlayerMatchWindow === 'number' && defaultPlayerMatchWindow > 0) {
      setSliderCount(defaultPlayerMatchWindow);
    }
  }, [defaultPlayerMatchWindow, entityId]);

  const [kpiRefMode, setKpiRefMode] = useState<InspectorReferenceMode>('nba');
  const [ownBaselineMode, setOwnBaselineMode] =
    useState<OwnBaselineMode>('both_seasons');
  const [ownCustomK, setOwnCustomK] = useState<number>(25);

  const [dossier, setDossier] = useState<PlayerInspectorDossier | null>(null);
  const [loadingDossier, setLoadingDossier] = useState(false);

  // Team roster state
  const [roster, setRoster] = useState<RosterPlayerItem[]>([]);
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [loadingPlayerId, setLoadingPlayerId] = useState<string | null>(null);

  const [statScale, setStatScale] = useState<InspectorStatScale>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_INSPECTOR_SCALE_KEY);
      return raw === 'totals' ? 'totals' : 'per_game';
    } catch {
      return 'per_game';
    }
  });

  const effectivePlayerDefaults = useMemo(() => {
    const valid = (defaultPlayerKpiKeys || []).filter((k) => {
      const def = NBA_ALL_KPIS_MAP[k];
      return Boolean(def && (def.scope === 'both' || def.scope === 'player'));
    });
    return valid.length > 0 ? valid : DEFAULT_PLAYER_NBA_KPI_KEYS;
  }, [defaultPlayerKpiKeys]);

  const effectiveTeamDefaults = useMemo(() => {
    const valid = (defaultTeamKpiKeys || []).filter((k) => {
      const def = NBA_ALL_KPIS_MAP[k];
      return Boolean(def && (def.scope === 'both' || def.scope === 'team'));
    });
    return valid.length > 0 ? valid : DEFAULT_TEAM_NBA_KPI_KEYS;
  }, [defaultTeamKpiKeys]);

  const [playerCustomKpiKeys, setPlayerCustomKpiKeys] = useState<string[] | null>(() =>
    loadSavedCustomNbaKpiKeys(STORAGE_PLAYER_ALL_NBA_KPIS_KEY, 'player')
  );
  const [teamCustomKpiKeys, setTeamCustomKpiKeys] = useState<string[] | null>(() =>
    loadSavedCustomNbaKpiKeys(STORAGE_TEAM_ALL_NBA_KPIS_KEY, 'team')
  );
  const playerNbaKpiKeys = playerCustomKpiKeys ?? effectivePlayerDefaults;
  const teamNbaKpiKeys = teamCustomKpiKeys ?? effectiveTeamDefaults;

  const handleChangePlayerNbaKpiKeys = (next: string[]) => {
    const isExactDefault =
      next.length === effectivePlayerDefaults.length &&
      next.every((k, i) => k === effectivePlayerDefaults[i]);
    if (isExactDefault) {
      setPlayerCustomKpiKeys(null);
      try {
        localStorage.removeItem(STORAGE_PLAYER_ALL_NBA_KPIS_KEY);
      } catch {
        // ignore
      }
    } else {
      setPlayerCustomKpiKeys(next);
      try {
        localStorage.setItem(STORAGE_PLAYER_ALL_NBA_KPIS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    }
  };

  const handleChangeTeamNbaKpiKeys = (next: string[]) => {
    const isExactDefault =
      next.length === effectiveTeamDefaults.length &&
      next.every((k, i) => k === effectiveTeamDefaults[i]);
    if (isExactDefault) {
      setTeamCustomKpiKeys(null);
      try {
        localStorage.removeItem(STORAGE_TEAM_ALL_NBA_KPIS_KEY);
      } catch {
        // ignore
      }
    } else {
      setTeamCustomKpiKeys(next);
      try {
        localStorage.setItem(STORAGE_TEAM_ALL_NBA_KPIS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    }
  };

  const [playerAllKpisOpen, setPlayerAllKpisOpen] = useState(false);
  const [teamAllKpisOpen, setTeamAllKpisOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_INSPECTOR_SCALE_KEY, statScale);
    } catch {
      // ignore
    }
  }, [statScale]);

  const basePlayer = useMemo(
    () =>
      entityType === 'player'
        ? players.find((p) => p.id === entityId)
        : undefined,
    [entityType, entityId, players]
  );

  const team = useMemo(
    () =>
      entityType === 'team' && entityId
        ? teams.find(
            (t) =>
              t.id === entityId ||
              t.abbreviation.toUpperCase() === entityId.toUpperCase()
          )
        : undefined,
    [entityType, entityId, teams]
  );

  // Fetch multi-season dossier on player open
  useEffect(() => {
    setRoster([]);

    if (entityType !== 'player' || !entityId) {
      setDossier(null);
      setLoadingDossier(false);
      return;
    }

    let active = true;
    setLoadingDossier(true);
    fetch(`/api/nba/player/${entityId}/inspector`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PlayerInspectorDossier | null) => {
        if (active && data && data.player) {
          setDossier(data);
        }
      })
      .catch(() => {
        // Fallback smoothly to basePlayer in client memory
      })
      .finally(() => {
        if (active) setLoadingDossier(false);
      });

    return () => {
      active = false;
    };
  }, [entityType, entityId]);

  // Cached career history for active 2026-27 Career High / Franchise Record badges
  const [playerCareerProfile, setPlayerCareerProfile] =
    useState<PlayerCareerProfile | null>(null);
  const [teamCareerHistory, setTeamCareerHistory] =
    useState<TeamCareerHistory | null>(null);

  useEffect(() => {
    let active = true;
    if (entityType === 'player' && entityId) {
      setTeamCareerHistory(null);
      fetchPlayerCareerProfileCached(entityId).then((prof) => {
        if (active) setPlayerCareerProfile(prof);
      });
    } else if (entityType === 'team') {
      const lookupTeamKey = team?.abbreviation || entityId;
      setPlayerCareerProfile(null);
      if (lookupTeamKey) {
        fetchTeamCareerHistoryCached(lookupTeamKey).then((hist) => {
          if (active) setTeamCareerHistory(hist);
        });
      } else {
        setTeamCareerHistory(null);
      }
    } else {
      setPlayerCareerProfile(null);
      setTeamCareerHistory(null);
    }
    return () => {
      active = false;
    };
  }, [entityType, entityId, team?.abbreviation]);

  const [playerCareerPaceEntry, setPlayerCareerPaceEntry] =
    useState<CareerPacePlayerEntry | null>(null);

  useEffect(() => {
    if (entityType !== 'player' || !entityId) {
      setPlayerCareerPaceEntry(null);
      return;
    }
    let active = true;
    const cached = getCachedCareerHighPace();
    const expectedRevision = careerPaceConfig?.updatedAt ?? 0;
    const needsFresh =
      !cached || (expectedRevision > 0 && cached.config.updatedAt !== expectedRevision);
    if (cached && !needsFresh) {
      setPlayerCareerPaceEntry(
        cached.players.find((p) => p.playerId === entityId) ?? null
      );
      return () => {
        active = false;
      };
    }
    fetchCareerHighPaceCached(needsFresh && Boolean(cached))
      .then((payload) => {
        if (!active) return;
        setPlayerCareerPaceEntry(
          payload.players.find((p) => p.playerId === entityId) ?? null
        );
      })
      .catch(() => {
        // Silently degrade if radar endpoint is unavailable
      });
    return () => {
      active = false;
    };
  }, [entityType, entityId, careerPaceConfig?.updatedAt]);

  const playerCareerHighKpis = useMemo(
    () => computeActivePlayerCareerHighKpis(playerCareerProfile, careerPaceConfig),
    [playerCareerProfile, careerPaceConfig]
  );

  const teamCareerHighKpis = useMemo(
    () => computeActiveTeamCareerHighKpis(teamCareerHistory),
    [teamCareerHistory]
  );

  const activeCareerHighSummary = useMemo(
    () =>
      Object.values(
        entityType === 'player' ? playerCareerHighKpis : teamCareerHighKpis
      ),
    [entityType, playerCareerHighKpis, teamCareerHighKpis]
  );

  const activeCareerHighBeating = useMemo(
    () => activeCareerHighSummary.filter((b) => b.status !== 'near'),
    [activeCareerHighSummary]
  );

  const activeCareerHighNear = useMemo(
    () => activeCareerHighSummary.filter((b) => b.status === 'near'),
    [activeCareerHighSummary]
  );

  const veteranSingleGameItems = useMemo(() => {
    if (
      entityType !== 'player' ||
      !playerCareerPaceEntry ||
      playerCareerPaceEntry.isRookie
    ) {
      return [];
    }
    return playerCareerPaceEntry.singleGameItems;
  }, [entityType, playerCareerPaceEntry]);

  const veteranSingleGameBeating = useMemo(
    () => veteranSingleGameItems.filter((item) => item.status !== 'near'),
    [veteranSingleGameItems]
  );

  const veteranSingleGameNear = useMemo(
    () => veteranSingleGameItems.filter((item) => item.status === 'near'),
    [veteranSingleGameItems]
  );

  useEffect(() => {
    if (entityType !== 'team' || !team || activeInspectorTab !== 'roster') return;
    let active = true;
    setLoadingRoster(true);
    fetch(`/api/nba/team/${team.id}/roster`)
      .then((r) => r.json())
      .then((json) => {
        if (active) setRoster(json.roster || []);
      })
      .catch(() => {
        if (active) setRoster([]);
      })
      .finally(() => {
        if (active) setLoadingRoster(false);
      });
    return () => {
      active = false;
    };
  }, [entityType, team, activeInspectorTab]);

  const player: PlayerSummary | undefined = useMemo(() => {
    if (entityType !== 'player' || !entityId) return undefined;
    if (dossier && dossier.player.id === entityId) {
      return dossier.player;
    }
    return basePlayer;
  }, [entityType, entityId, dossier, basePlayer]);

  const injuriesIndex = useMemo(
    () => buildInjuriesLookupIndex(injuriesData),
    [injuriesData]
  );

  const playerInjury = useMemo(() => {
    if (!player) return null;
    return findPlayerInjury(injuriesIndex, player.id, player.name);
  }, [injuriesIndex, player]);

  const playerTeamInjuryImpact = useMemo(() => {
    if (!player) return null;
    return injuriesIndex.byTeamAbbr.get(player.teamAbbr.toUpperCase()) || null;
  }, [injuriesIndex, player]);

  const playerBeneficiaryOpportunity = useMemo(() => {
    if (!player || playerInjury || !playerTeamInjuryImpact) return null;
    return (
      playerTeamInjuryImpact.beneficiaries.find((b) => b.playerId === player.id) ||
      null
    );
  }, [player, playerInjury, playerTeamInjuryImpact]);

  const teamInjuryImpact = useMemo(() => {
    if (!team) return null;
    return injuriesIndex.byTeamAbbr.get(team.abbreviation.toUpperCase()) || null;
  }, [injuriesIndex, team]);

  // Advanced NBA.com Dossier state
  const [teamAdvancedDossier, setTeamAdvancedDossier] =
    useState<NbaTeamDossierAdvancedResponse | null>(null);
  const [playerAdvancedDossier, setPlayerAdvancedDossier] =
    useState<NbaPlayerDossierAdvancedResponse | null>(null);
  const [loadingAdvanced, setLoadingAdvanced] = useState<boolean>(false);

  useEffect(() => {
    setPlayerAllKpisOpen(false);
    setTeamAllKpisOpen(false);

    if (!entityType || !entityId) {
      setTeamAdvancedDossier(null);
      setPlayerAdvancedDossier(null);
      setLoadingAdvanced(false);
      return;
    }

    let cancelled = false;

    if (entityType === 'team' && team) {
      const cached = teamAdvDossierCache.get(team.id);
      const instant = cached || buildInstantTeamAdvancedDossier(team, players, teams);
      setTeamAdvancedDossier(instant);
      setPlayerAdvancedDossier(null);
      if (cached) {
        setLoadingAdvanced(false);
        return;
      }
      setLoadingAdvanced(true);
      void (async () => {
        try {
          const res = await fetch(`/api/nba/advanced/team/${team.id}?season=2027`);
          if (res.ok && !cancelled) {
            const data: NbaTeamDossierAdvancedResponse = await res.json();
            teamAdvDossierCache.set(team.id, data);
            setTeamAdvancedDossier(data);
          }
        } catch (err) {
          appLogger.error('EntityInspector', 'Error fetching advanced team dossier', err);
        } finally {
          if (!cancelled) setLoadingAdvanced(false);
        }
      })();
    } else if (entityType === 'player') {
      const p = player || basePlayer;
      const targetId = p?.id || entityId;
      const cached = playerAdvDossierCache.get(targetId);
      const instant = cached || buildInstantPlayerAdvancedDossier(p, players, teams);
      setPlayerAdvancedDossier(instant);
      setTeamAdvancedDossier(null);
      if (cached) {
        setLoadingAdvanced(false);
        return;
      }
      setLoadingAdvanced(true);
      void (async () => {
        try {
          const targetTeamId = p?.teamId || '';
          const teamParam = targetTeamId ? `&teamId=${targetTeamId}` : '';
          const res = await fetch(
            `/api/nba/advanced/player/${targetId}?season=2027${teamParam}`
          );
          if (res.ok && !cancelled) {
            const data: NbaPlayerDossierAdvancedResponse = await res.json();
            playerAdvDossierCache.set(targetId, data);
            setPlayerAdvancedDossier(data);
          }
        } catch (err) {
          appLogger.error('EntityInspector', 'Error fetching advanced player dossier', err);
        } finally {
          if (!cancelled) setLoadingAdvanced(false);
        }
      })();
    }

    return () => {
      cancelled = true;
    };
  }, [entityType, entityId, team?.id, player?.id, basePlayer?.id]);

  const isOpen = Boolean(entityType && entityId && (player || team));

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // Shared player sample selection (used by Overview, Charts and GameLog)
  const allPlayerGames: PlayerGameLog[] = player ? player.games : [];
  const totalAvailableGames = allPlayerGames.length;
  const count2027 = allPlayerGames.filter((g) => g.seasonLabel === '2026-27').length;
  const count2026 = allPlayerGames.filter((g) => g.seasonLabel === '2025-26').length;

  const latestLeagueDate2027 =
    (dossier?.player.id === entityId ? dossier.latestLeagueDate2027 : '') ||
    allPlayerGames.find((g) => g.seasonLabel === '2026-27')?.date ||
    new Date().toISOString().slice(0, 10);

  const effectiveSliderCount = Math.max(
    1,
    Math.min(Math.max(1, totalAvailableGames), sliderCount)
  );

  const sampleSelection = player
    ? resolveSampleSelection(
        allPlayerGames,
        samplePreset,
        effectiveSliderCount,
        latestLeagueDate2027
      )
    : {
        games: [] as PlayerGameLog[],
        titleShort: '',
        subtitle: '',
        benchmarkScope: 'continuous' as const,
        cutoffDateIso: latestLeagueDate2027,
      };

  const sampleGames = sampleSelection.games;

  const ownBaselineSelection = player
    ? resolveOwnBaselineSelection(
        allPlayerGames,
        sampleGames,
        ownBaselineMode,
        ownCustomK,
        latestLeagueDate2027
      )
    : { games: [] as PlayerGameLog[], label: '', shortLabel: '' };

  const handleSelectSamplePreset = (nextPreset: PlayerSamplePreset) => {
    setSamplePreset(nextPreset);
    if (nextPreset === 'same_date_compare') {
      setOwnBaselineMode('same_date_2026');
      setKpiRefMode('own');
    }
  };

  // Compute league benchmarks only when a tab that uses them (Charts / NBA Lab) is active
  const chartLeagueBenchmarks = useMemo(() => {
    if (activeInspectorTab !== 'charts' && activeInspectorTab !== 'nba_lab') {
      return {};
    }
    return computeClientLeagueBenchmarks(
      player ? 'player' : 'team',
      players,
      teams,
      player
        ? playerAdvancedDossier?.leagueBenchmarks
        : teamAdvancedDossier?.leagueBenchmarks
    );
  }, [
    activeInspectorTab,
    player,
    players,
    teams,
    playerAdvancedDossier?.leagueBenchmarks,
    teamAdvancedDossier?.leagueBenchmarks,
  ]);

  // Atajos de teclado de la Ficha Inspectora (1-7, [/], S, D, T, Esc)
  useEffect(() => {
    if (!entityType || !entityId || (!player && !team)) return;
    const visibleTabs: Array<
      'overview' | 'charts' | 'gamelog' | 'career' | 'contract_draft' | 'roster' | 'nba_lab'
    > = [
      'overview',
      'charts',
      'gamelog',
      'career',
      ...(player ? (['contract_draft'] as const) : []),
      'roster',
      ...(experienceMode === 'advanced' ? (['nba_lab'] as const) : []),
    ];

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || shortcutsBlocked) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableKeyboardTarget(e.target)) return;

      if (e.key >= '1' && e.key <= '7') {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < visibleTabs.length) {
          e.preventDefault();
          setActiveInspectorTab(visibleTabs[idx]);
        }
        return;
      }

      if (e.key === '[' || e.key === ']') {
        e.preventDefault();
        const curIdx = visibleTabs.indexOf(activeInspectorTab);
        const safeIdx = curIdx >= 0 ? curIdx : 0;
        const nextIdx =
          e.key === ']'
            ? (safeIdx + 1) % visibleTabs.length
            : (safeIdx - 1 + visibleTabs.length) % visibleTabs.length;
        setActiveInspectorTab(visibleTabs[nextIdx]);
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === 's') {
        e.preventDefault();
        onToggleWatchlist(`${entityType}:${entityId}`);
      } else if (lower === 'd' && player && onOpenInDuel) {
        e.preventDefault();
        onOpenInDuel(player.id);
      } else if (lower === 't' && onOpenTradeMachine) {
        e.preventDefault();
        if (player) {
          onOpenTradeMachine({
            teamAbbr: player.teamAbbr,
            playerId: player.id,
            playerName: player.name,
          });
        } else if (team) {
          onOpenTradeMachine({
            teamAbbr: team.abbreviation,
            playerId: '',
            playerName: '',
          });
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    entityType,
    entityId,
    player,
    team,
    experienceMode,
    activeInspectorTab,
    shortcutsBlocked,
    onClose,
    onToggleWatchlist,
    onOpenInDuel,
    onOpenTradeMachine,
  ]);

  if (!entityType || !entityId || (!player && !team)) {
    return null;
  }

  const wKey = `${entityType}:${entityId}`;
  const isWatched = watchlistIds.has(wKey);

  const wrapperClasses =
    displayMode === 'sidebar'
      ? 'fixed inset-0 z-50 flex items-end sm:items-stretch justify-end bg-black/75 backdrop-blur-[3px] p-0 animate-in fade-in duration-200'
      : 'fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-[3px] p-0 sm:p-3 md:p-5 animate-in fade-in duration-200';

  const containerClasses =
    displayMode === 'fullscreen'
      ? 'relative z-10 w-full h-[95dvh] sm:h-[96vh] sm:max-w-[98vw] bg-[#0F172A] border border-[#1E293B] rounded-t-3xl sm:rounded-2xl overflow-y-auto overscroll-contain flex flex-col shadow-2xl pb-safe transition-all duration-200'
      : displayMode === 'sidebar'
      ? 'relative z-10 w-full sm:max-w-2xl bg-[#0F172A] border-t sm:border-t-0 sm:border-l border-[#1E293B] rounded-t-3xl sm:rounded-none h-[92dvh] sm:h-full overflow-y-auto overscroll-contain flex flex-col shadow-2xl pb-safe transition-all duration-200'
      : 'relative z-10 w-full sm:max-w-5xl md:max-w-6xl xl:max-w-7xl h-[94dvh] sm:h-[90vh] bg-[#0F172A] border border-[#1E293B] rounded-t-3xl sm:rounded-2xl overflow-y-auto overscroll-contain flex flex-col shadow-2xl pb-safe transition-all duration-200';

  return (
    <div className={wrapperClasses}>
      <div className="fixed inset-0 z-0" onClick={onClose} aria-hidden="true" />
      <aside className={containerClasses}>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar inspector"
          title="Cerrar ventana"
          className="fixed top-2.5 sm:top-5 right-2.5 sm:right-8 z-[70] min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] p-2 flex items-center justify-center rounded-xl bg-slate-900/60 sm:bg-transparent backdrop-blur-md sm:backdrop-blur-none border border-slate-700/50 sm:border-transparent text-slate-400 hover:text-white hover:bg-slate-800/80 active:scale-95 transition-all shadow-lg sm:shadow-none"
        >
          <X className="w-5 h-5 sm:w-5 sm:h-5" />
        </button>
        {/* Sticky Header */}
        <div
          style={
            isV3
              ? (() => {
                  const brand = getTeamBrandColors(
                    player ? player.teamAbbr : team?.abbreviation,
                    player ? null : team?.id
                  );
                  return {
                    borderTop: `3px solid ${brand.primary}`,
                    backgroundImage: `radial-gradient(ellipse 68% 125% at 8% 0%, ${brand.primary}2B, transparent 68%), radial-gradient(ellipse 46% 95% at 92% 0%, ${brand.secondary}18, transparent 65%)`,
                  };
                })()
              : isV2
              ? (() => {
                  const brand = getTeamBrandColors(
                    player ? player.teamAbbr : team?.abbreviation,
                    player ? null : team?.id
                  );
                  return {
                    borderTop: `3px solid ${brand.primary}`,
                    backgroundImage: `radial-gradient(ellipse 65% 120% at 10% 0%, ${brand.primary}1F, transparent 70%)`,
                  };
                })()
              : undefined
          }
          className="sticky top-0 z-20 bg-[#0F172A]/95 backdrop-blur-md border-b border-[#1E293B] px-4 sm:px-6 pt-2.5 sm:pt-4 pb-3.5 sm:pb-4 space-y-2.5 sm:space-y-0"
        >
          <div className="w-10 h-1 bg-slate-700 rounded-full mx-auto mb-2 sm:hidden" />

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {player ? (
                <PlayerAvatar
                  playerId={player.id}
                  name={player.name}
                  headshotUrl={player.headshotUrl}
                  teamAbbr={player.teamAbbr}
                  showTeamBadge
                  size="lg"
                />
              ) : (
                <TeamLogo
                  abbr={team?.abbreviation}
                  teamId={team?.id}
                  logoUrl={team?.logoUrl}
                  size="lg"
                  framed
                />
              )}
              <div className="min-w-0">
                {(() => {
                  const hdrShots = showHeroicBadges
                    ? player
                      ? playerAdvancedDossier?.heroicShots || []
                      : teamAdvancedDossier?.heroicShots || []
                    : [];
                  const hdrBb = hdrShots.filter((s) => s.shotType === 'buzzer_beater').length;
                  const hdrGw = hdrShots.filter(
                    (s) => s.shotType === 'buzzer_beater' || s.shotType === 'game_winner'
                  ).length;
                  return (
                    <h2 className="text-base sm:text-lg font-bold text-slate-100 truncate flex items-center gap-2">
                      <span className="truncate">{player ? player.name : team?.name}</span>
                      {showHeroicBadges && hdrBb > 0 && (
                        <span
                          title={`${hdrBb} Buzzer Beater(s) oficiales (0.0s)`}
                          className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-orange-500/15 text-orange-300 border border-orange-500/30 shrink-0"
                        >
                          ⚡ {hdrBb} BB
                        </span>
                      )}
                      {showHeroicBadges && hdrGw > 0 && (
                        <span
                          title={`${hdrGw} Game Winner(s) oficiales (≤10s)`}
                          className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0"
                        >
                          🎯 {hdrGw} GW
                        </span>
                      )}
                      {(activeCareerHighSummary.length > 0 ||
                        veteranSingleGameItems.length > 0) && (() => {
                        const hasBeatingAvg = activeCareerHighBeating.length > 0;
                        const hasNearAvg = activeCareerHighNear.length > 0;
                        const hasBeatingGame = veteranSingleGameBeating.length > 0;
                        const isBeating = hasBeatingAvg || hasBeatingGame;

                        const chipLabels = hasBeatingAvg
                          ? activeCareerHighBeating.map((b) => b.shortLabel)
                          : hasBeatingGame
                          ? veteranSingleGameBeating.map((g) => g.shortLabel)
                          : hasNearAvg
                          ? activeCareerHighNear.map((b) => b.shortLabel)
                          : veteranSingleGameNear.map((g) => g.shortLabel);

                        const prefix = hasBeatingAvg
                          ? entityType === 'player'
                            ? 'Récord 26-27'
                            : 'RH 26-27'
                          : hasBeatingGame
                          ? 'Tope 1P 26-27'
                          : hasNearAvg
                          ? 'A las puertas CH'
                          : 'Cerca tope 1P';

                        const tooltipParts: string[] = [];
                        if (activeCareerHighBeating.length > 0) {
                          tooltipParts.push(
                            `Superando promedio: ${activeCareerHighBeating
                              .map(
                                (b) =>
                                  `${b.shortLabel} (${b.currentFormatted} vs ant. ${b.prevBestFormatted})`
                              )
                              .join(' · ')}`
                          );
                        }
                        if (activeCareerHighNear.length > 0) {
                          tooltipParts.push(
                            `A las puertas (prom.): ${activeCareerHighNear
                              .map(
                                (b) =>
                                  `${b.shortLabel} (${b.currentFormatted} vs CH ${b.prevBestFormatted})`
                              )
                              .join(' · ')}`
                          );
                        }
                        if (veteranSingleGameItems.length > 0) {
                          tooltipParts.push(
                            `Topes 1P 26-27: ${veteranSingleGameItems
                              .map(
                                (g) =>
                                  `${g.shortLabel} (${g.seasonBestValue} vs ant. ${g.prevCareerHigh})`
                              )
                              .join(' · ')}`
                          );
                        }

                        return (
                          <button
                            type="button"
                            onClick={() => setActiveInspectorTab('career')}
                            title={`${tooltipParts.join(' | ')}. Pulsa para ver Trayectoria & Highs.`}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border transition-colors shrink-0 ${
                              isBeating
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/25'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/35 hover:bg-amber-500/25'
                            }`}
                          >
                            <Crown
                              className={`w-3 h-3 shrink-0 ${
                                isBeating ? 'text-emerald-400' : 'text-amber-400'
                              }`}
                            />
                            <span>
                              {prefix}: {chipLabels.slice(0, 3).join('·')}
                              {chipLabels.length > 3 ? ` +${chipLabels.length - 3}` : ''}
                            </span>
                          </button>
                        );
                      })()}
                    </h2>
                  );
                })()}
                <p className="text-xs text-slate-400 truncate">
                  {player
                    ? `${player.teamName} · ${
                        player.jersey ? `#${player.jersey} · ` : ''
                      }${player.position}${
                        player.height ? ` · ${player.height}` : ''
                      }${player.country ? ` · ${player.country}` : ''} · ${
                        allPlayerGames.length
                      } PJ disponibles${loadingDossier ? ' · sincronizando…' : ''}`
                    : `Conf. ${team?.conference} · Balance ${team?.wins}-${team?.losses} · Racha ${team?.streakCode}`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Selector de formato de ventana: Popup Ámplio / Completa / Panel Lateral */}
              <div className="hidden sm:flex items-center bg-[#131C2E] border border-[#1E293B] rounded-lg p-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setDisplayMode('wide')}
                  title="Modal centrado amplio"
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 ${
                    displayMode === 'wide'
                      ? 'bg-orange-500 text-slate-950 font-bold shadow-sm'
                      : 'text-slate-400 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  <Expand className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Modal</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDisplayMode('fullscreen')}
                  title="Pantalla completa"
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 ${
                    displayMode === 'fullscreen'
                      ? 'bg-orange-500 text-slate-950 font-bold shadow-sm'
                      : 'text-slate-400 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Completa</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDisplayMode('sidebar')}
                  title="Panel lateral"
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 ${
                    displayMode === 'sidebar'
                      ? 'bg-orange-500 text-slate-950 font-bold shadow-sm'
                      : 'text-slate-400 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  <PanelRight className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Lateral</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => onToggleWatchlist(wKey)}
                title="Añadir o quitar de favoritos (tecla S)"
                className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  isWatched
                    ? 'bg-orange-500/15 border-orange-500/40 text-orange-300'
                    : 'bg-[#131C2E] border-[#1E293B] text-slate-300 hover:text-white'
                }`}
              >
                <Star
                  className={`w-3.5 h-3.5 ${
                    isWatched ? 'fill-orange-400 text-orange-400' : ''
                  }`}
                />
                <span>{isWatched ? 'En seguimiento' : 'Seguir'}</span>
              </button>

              {entityType === 'player' && player && onOpenInDuel && (
                <button
                  type="button"
                  onClick={() => onOpenInDuel(player.id)}
                  title="Enviar a Duelo 1v1 (tecla D)"
                  className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-[#131C2E] border border-orange-500/40 text-orange-300 rounded-lg hover:bg-orange-500/15 transition-colors whitespace-nowrap shrink-0"
                >
                  <Swords className="w-3.5 h-3.5" />
                  <span>Duelo 1v1</span>
                </button>
              )}

              {onOpenTradeMachine && (player || team) && (
                <button
                  type="button"
                  onClick={() => {
                    if (player) {
                      onOpenTradeMachine({
                        teamAbbr: player.teamAbbr,
                        playerId: player.id,
                        playerName: player.name,
                      });
                    } else if (team) {
                      onOpenTradeMachine({
                        teamAbbr: team.abbreviation,
                        playerId: '',
                        playerName: '',
                      });
                    }
                  }}
                  title="Abrir en Trade Machine (tecla T)"
                  className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-[#131C2E] border border-sky-500/40 text-sky-300 rounded-lg hover:bg-sky-500/15 transition-colors whitespace-nowrap shrink-0"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Trade Machine</span>
                  <span className="xl:hidden">Trade</span>
                </button>
              )}

              {entityType === 'team' && onOpenLineupLab && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenLineupLab(entityId);
                  }}
                  className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-[#131C2E] border border-orange-500/40 text-orange-300 rounded-lg hover:bg-orange-500/15 transition-colors whitespace-nowrap shrink-0"
                  title="Abrir Laboratorio de Quintetos y Sinergias On/Off con esta franquicia"
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  <span>Laboratorio On/Off</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onOpenInComparator(entityType, entityId);
                  onClose();
                }}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-orange-500 text-slate-950 rounded-lg hover:bg-orange-400 transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Comparar tramos</span>
                <span className="xl:hidden">Tramos</span>
              </button>

            </div>
          </div>


          {/* Mobile Action Row (< sm) */}
          <div className="grid grid-cols-2 gap-1.5 sm:hidden pt-1">
            <button
              type="button"
              onClick={() => onToggleWatchlist(wKey)}
              className={`min-h-[38px] inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                isWatched
                  ? 'bg-orange-500/15 border-orange-500/40 text-orange-300'
                  : 'bg-[#131C2E] border-[#1E293B] text-slate-200'
              }`}
            >
              <Star
                className={`w-3.5 h-3.5 shrink-0 ${
                  isWatched ? 'fill-orange-400 text-orange-400' : ''
                }`}
              />
              <span>{isWatched ? 'Favorito' : 'Seguir'}</span>
            </button>

            {entityType === 'player' && player && onOpenInDuel && (
              <button
                type="button"
                onClick={() => onOpenInDuel(player.id)}
                className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-semibold bg-[#131C2E] border border-orange-500/40 text-orange-300 rounded-lg active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <Swords className="w-3.5 h-3.5 shrink-0" />
                <span>Duelo 1v1</span>
              </button>
            )}

            {onOpenTradeMachine && (player || team) && (
              <button
                type="button"
                onClick={() => {
                  if (player) {
                    onOpenTradeMachine({
                      teamAbbr: player.teamAbbr,
                      playerId: player.id,
                      playerName: player.name,
                    });
                  } else if (team) {
                    onOpenTradeMachine({
                      teamAbbr: team.abbreviation,
                      playerId: '',
                      playerName: '',
                    });
                  }
                }}
                className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-semibold bg-[#131C2E] border border-sky-500/40 text-sky-300 rounded-lg active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                <span>Trade</span>
              </button>
            )}

            {entityType === 'team' && onOpenLineupLab && (
              <button
                type="button"
                onClick={() => {
                  onOpenLineupLab(entityId);
                }}
                className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-semibold bg-[#131C2E] border border-orange-500/40 text-orange-300 rounded-lg active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                <span>Lab On/Off</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onOpenInComparator(entityType, entityId);
                onClose();
              }}
              className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-semibold bg-orange-500 text-slate-950 rounded-lg active:scale-[0.98] transition-all whitespace-nowrap"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
              <span>Tramos</span>
            </button>
          </div>

          {/* TOP TAB NAVIGATION BAR */}
          <div className="flex items-center gap-1 bg-[#0B1120] px-4 sm:px-6 pt-1 overflow-x-auto no-scrollbar border-t border-[#1E293B]">
            <button
              type="button"
              onClick={() => setActiveInspectorTab('overview')}
              className={`px-3.5 py-2 text-xs font-medium border-b-2 transition-all flex items-center gap-2 whitespace-nowrap shrink-0 ${
                activeInspectorTab === 'overview'
                  ? 'border-orange-500 text-orange-400 font-bold'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Resumen & KPIs</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveInspectorTab('charts')}
              className={`px-3.5 py-2 text-xs font-medium border-b-2 transition-all flex items-center gap-2 whitespace-nowrap shrink-0 ${
                activeInspectorTab === 'charts'
                  ? 'border-orange-500 text-orange-400 font-bold'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Gráficos & Evolución</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveInspectorTab('gamelog')}
              className={`px-3.5 py-2 text-xs font-medium border-b-2 transition-all flex items-center gap-2 whitespace-nowrap shrink-0 ${
                activeInspectorTab === 'gamelog'
                  ? 'border-orange-500 text-orange-400 font-bold'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>
                Historial Partidos ({player ? sampleGames.length : team?.games.length || 0})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveInspectorTab('career')}
              className={`px-3.5 py-2 text-xs font-medium border-b-2 transition-all flex items-center gap-2 whitespace-nowrap shrink-0 ${
                activeInspectorTab === 'career'
                  ? 'border-orange-500 text-orange-400 font-bold'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" />
              <span>{player ? 'Trayectoria & Highs' : 'Historia Franquicia'}</span>
            </button>

            {player && (
              <button
                type="button"
                onClick={() => setActiveInspectorTab('contract_draft')}
                className={`px-3.5 py-2 text-xs font-medium border-b-2 transition-all flex items-center gap-2 whitespace-nowrap shrink-0 ${
                  activeInspectorTab === 'contract_draft'
                    ? 'border-orange-500 text-orange-400 font-bold'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Briefcase className="w-3.5 h-3.5" />
                <span>Contrato y Draft</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveInspectorTab('roster')}
              className={`px-3.5 py-2 text-xs font-medium border-b-2 transition-all flex items-center gap-2 whitespace-nowrap shrink-0 ${
                activeInspectorTab === 'roster'
                  ? 'border-orange-500 text-orange-400 font-bold'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{player ? 'Perfil & Bio' : 'Plantilla / Roster'}</span>
            </button>

            {experienceMode === 'advanced' && (
              <button
                type="button"
                onClick={() => setActiveInspectorTab('nba_lab')}
                className={`px-3.5 py-2 text-xs font-medium border-b-2 transition-all flex items-center gap-2 whitespace-nowrap shrink-0 ${
                  activeInspectorTab === 'nba_lab'
                    ? 'border-orange-500 text-orange-400 font-bold'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Target className="w-3.5 h-3.5" />
                <span>NBA.com Pro & Zonas</span>
              </button>
            )}
          </div>

        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 space-y-6">
          {/* ================================================================ */}
          {/* PLAYER INSPECTOR VIEW                                            */}
          {/* ================================================================ */}
          {player && (
            <>
              {activeInspectorTab === 'overview' && (
                <PlayerOverviewTab
                  player={player}
                  players={players}
                  teams={teams}
                  experienceMode={experienceMode}
                  benchmarks={benchmarks}
                  windowSize={windowSize}
                  statScale={statScale}
                  setStatScale={setStatScale}
                  playerAdvancedDossier={playerAdvancedDossier}
                  loadingAdvanced={loadingAdvanced}
                  playerNbaKpiKeys={playerNbaKpiKeys}
                  handleChangePlayerNbaKpiKeys={handleChangePlayerNbaKpiKeys}
                  effectivePlayerDefaults={effectivePlayerDefaults}
                  playerAllKpisOpen={playerAllKpisOpen}
                  setPlayerAllKpisOpen={setPlayerAllKpisOpen}
                  playerInjury={playerInjury}
                  playerTeamInjuryImpact={playerTeamInjuryImpact}
                  playerBeneficiaryOpportunity={playerBeneficiaryOpportunity}
                  onSelectRosterPlayer={onSelectRosterPlayer}
                  activeCareerHighSummary={activeCareerHighSummary}
                  activeCareerHighBeating={activeCareerHighBeating}
                  activeCareerHighNear={activeCareerHighNear}
                  veteranSingleGameItems={veteranSingleGameItems}
                  veteranSingleGameBeating={veteranSingleGameBeating}
                  veteranSingleGameNear={veteranSingleGameNear}
                  playerCareerHighKpis={playerCareerHighKpis}
                  contractsData={contractsData}
                  draftData={draftData}
                  contractsLoading={contractsLoading}
                  draftLoading={draftLoading}
                  allPlayerGames={allPlayerGames}
                  sampleGames={sampleGames}
                  samplePreset={samplePreset}
                  setSamplePreset={setSamplePreset}
                  handleSelectSamplePreset={handleSelectSamplePreset}
                  effectiveSliderCount={effectiveSliderCount}
                  setSliderCount={setSliderCount}
                  totalAvailableGames={totalAvailableGames}
                  count2026={count2026}
                  count2027={count2027}
                  sampleSelection={sampleSelection}
                  kpiRefMode={kpiRefMode}
                  setKpiRefMode={setKpiRefMode}
                  ownBaselineMode={ownBaselineMode}
                  setOwnBaselineMode={setOwnBaselineMode}
                  ownCustomK={ownCustomK}
                  setOwnCustomK={setOwnCustomK}
                  ownBaselineSelection={ownBaselineSelection}
                  setActiveInspectorTab={setActiveInspectorTab}
                  onOpenZeroCostHub={onOpenZeroCostHub}
                  onOpenMythsHub={onOpenMythsHub}
                />
              )}

              {activeInspectorTab === 'charts' && (
                <Suspense
                  fallback={
                    <InspectorTabSuspenseFallback label="Cargando gráficos y evolución en 10 capas..." />
                  }
                >
                  <PlayerChartsTab
                    player={player}
                    statScale={statScale}
                    playerAdvancedDossier={playerAdvancedDossier}
                    chartLeagueBenchmarks={chartLeagueBenchmarks}
                    allPlayerGames={allPlayerGames}
                    sampleGames={sampleGames}
                    samplePreset={samplePreset}
                    setSamplePreset={setSamplePreset}
                    handleSelectSamplePreset={handleSelectSamplePreset}
                    effectiveSliderCount={effectiveSliderCount}
                    setSliderCount={setSliderCount}
                    totalAvailableGames={totalAvailableGames}
                    count2026={count2026}
                    count2027={count2027}
                    latestLeagueDate2027={latestLeagueDate2027}
                    sampleSelection={sampleSelection}
                  />
                </Suspense>
              )}

              {activeInspectorTab === 'career' && (
                <CareerHistoryPanel
                  entityType="player"
                  entityId={player.id}
                  entityName={player.name}
                  teamAbbr={player.teamAbbr}
                />
              )}

              {activeInspectorTab === 'contract_draft' && (
                <PlayerContractDraftPanel
                  player={player}
                  contractsData={contractsData}
                  draftData={draftData}
                  loadingContracts={contractsLoading}
                  loadingDraft={draftLoading}
                  contractsError={contractsError}
                  draftError={draftError}
                  onRetryContracts={onEnsureContractsLoaded}
                  onRetryDraft={onEnsureDraftLoaded}
                  onSelectPeerPlayer={onSelectRosterPlayer}
                  onOpenTradeMachine={onOpenTradeMachine}
                  onOpenTeamCapSheet={onOpenTeamCapSheet}
                  onOpenDraftClass={onOpenDraftClass}
                />
              )}

              {activeInspectorTab === 'gamelog' && (
                <Suspense
                  fallback={
                    <InspectorTabSuspenseFallback label="Cargando registro partido a partido..." />
                  }
                >
                  <PlayerGameLogTab
                    playerId={player.id}
                    playerTeamAbbr={player.teamAbbr}
                    sampleGames={sampleGames}
                    samplePreset={samplePreset}
                    sampleTitleShort={sampleSelection.titleShort}
                    windowSize={windowSize}
                  />
                </Suspense>
              )}

              {/* TAB 4: PERFIL & TRAYECTORIA (Jugador) */}
              {activeInspectorTab === 'roster' && (
                <section className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Bio Card */}
                    <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 sm:p-5 space-y-4 shadow-sm">
                      <h3 className="text-sm font-bold text-slate-100 border-b border-[#1E293B] pb-2 flex items-center gap-2">
                        <Users className="w-4 h-4 text-orange-400" />
                        <span>Información Biográfica</span>
                      </h3>
                      <div className="grid grid-cols-2 gap-y-4 gap-x-2 text-xs">
                        <div><p className="text-slate-500 font-medium mb-1">Nombre completo</p><p className="text-slate-100 font-bold text-sm">{player.name}</p></div>
                        <div><p className="text-slate-500 font-medium mb-1">Equipo actual</p><p className="text-slate-100 font-bold text-sm flex items-center gap-1.5"><TeamLogo abbr={player.teamAbbr} size="xs" /> {player.teamName}</p></div>
                        <div><p className="text-slate-500 font-medium mb-1">Posición</p><p className="text-slate-100 font-bold text-sm">{player.position}</p></div>
                        <div><p className="text-slate-500 font-medium mb-1">Dorsal</p><p className="text-slate-100 font-bold text-sm">#{player.jersey || '—'}</p></div>
                        <div><p className="text-slate-500 font-medium mb-1">Altura</p><p className="text-slate-100 font-bold text-sm">{player.height || '—'}</p></div>
                        <div><p className="text-slate-500 font-medium mb-1">País</p><p className="text-slate-100 font-bold text-sm">{player.country || '—'}</p></div>
                      </div>
                    </div>

                    {/* Quick Stats Card */}
                    <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 sm:p-5 space-y-4 shadow-sm">
                      <h3 className="text-sm font-bold text-slate-100 border-b border-[#1E293B] pb-2 flex items-center gap-2">
                        <TrendingUp className="w-4 h-4 text-orange-400" />
                        <span>Resumen Temporada 26/27</span>
                      </h3>
                      <div className="grid grid-cols-3 gap-3">
                         <div className="text-center p-2 rounded-lg bg-[#0B1120] border border-[#1E293B]">
                           <span className="block text-[10px] text-slate-500 font-bold uppercase mb-1">Partidos</span>
                           <span className="text-lg font-bold text-orange-400 font-mono tabular-nums">{count2027}</span>
                         </div>
                         <div className="text-center p-2 rounded-lg bg-[#0B1120] border border-[#1E293B]">
                           <span className="block text-[10px] text-slate-500 font-bold uppercase mb-1">Minutos</span>
                           <span className="text-lg font-bold text-slate-100 font-mono tabular-nums">{(player.minutesAvg || 0).toFixed(1)}</span>
                         </div>
                         <div className="text-center p-2 rounded-lg bg-[#0B1120] border border-[#1E293B]">
                           <span className="block text-[10px] text-slate-500 font-bold uppercase mb-1">Puntos</span>
                           <span className="text-lg font-bold text-slate-100 font-mono tabular-nums">{(player.ptsAvg || 0).toFixed(1)}</span>
                         </div>
                      </div>
                    </div>
                  </div>

                  {/* Watchlist Status */}
                  <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 sm:p-5 space-y-4 shadow-sm">
                    <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                      <Star className={`w-4 h-4 ${isWatched ? 'text-orange-400 fill-orange-400' : 'text-slate-400'}`} />
                      <span>Estado en Seguimiento</span>
                    </h3>
                    <div className="flex items-center justify-between gap-4 p-4 bg-[#0B1120] rounded-lg border border-[#1E293B]">
                       <div className="flex items-center gap-3">
                         <div className={`p-2 rounded-full ${isWatched ? 'bg-orange-500/20 text-orange-400' : 'bg-slate-800 text-slate-500'}`}>
                           <Star className={`w-5 h-5 ${isWatched ? 'fill-orange-400' : ''}`} />
                         </div>
                         <div>
                           <p className="text-sm font-bold text-slate-100">{isWatched ? 'Jugador en Favoritos' : 'No estás siguiendo a este jugador'}</p>
                           <p className="text-xs text-slate-400">{isWatched ? 'Este jugador aparecerá destacado en tus paneles personalizados.' : 'Síguelo para recibir alertas de consistencia y rachas.'}</p>
                         </div>
                       </div>
                       <button
                         type="button"
                         onClick={() => onToggleWatchlist(wKey)}
                         className={`px-4 py-2 text-xs font-bold rounded-lg transition-all border ${isWatched ? 'bg-orange-500 text-slate-950 border-orange-400' : 'bg-transparent border-slate-700 text-slate-300 hover:text-white hover:border-slate-500'}`}
                       >
                         {isWatched ? 'Dejar de seguir' : 'Seguir ahora'}
                       </button>
                    </div>
                  </div>
                </section>
              )}

              {activeInspectorTab === 'nba_lab' && (
                <Suspense
                  fallback={
                    <InspectorTabSuspenseFallback label="Cargando Mapa de Tiro, Playtypes y métricas avanzadas NBA.com..." />
                  }
                >
                  <PlayerNbaLabTab
                    player={player}
                    playerAdvancedDossier={playerAdvancedDossier}
                    loadingAdvanced={loadingAdvanced}
                    chartLeagueBenchmarks={chartLeagueBenchmarks}
                    showHeroicBadges={showHeroicBadges}
                  />
                </Suspense>
              )}
            </>
          )}

          {/* ================================================================ */}
          {/* TEAM INSPECTOR VIEW                                              */}
          {/* ================================================================ */}
          {team && (
            <>
              {activeInspectorTab === 'overview' && (
                <TeamOverviewTab
                  team={team}
                  players={players}
                  teams={teams}
                  statScale={statScale}
                  setStatScale={setStatScale}
                  teamAdvancedDossier={teamAdvancedDossier}
                  loadingAdvanced={loadingAdvanced}
                  teamNbaKpiKeys={teamNbaKpiKeys}
                  handleChangeTeamNbaKpiKeys={handleChangeTeamNbaKpiKeys}
                  effectiveTeamDefaults={effectiveTeamDefaults}
                  teamAllKpisOpen={teamAllKpisOpen}
                  setTeamAllKpisOpen={setTeamAllKpisOpen}
                  teamInjuryImpact={teamInjuryImpact}
                  teamCareerHighKpis={teamCareerHighKpis}
                  onSelectRosterPlayer={onSelectRosterPlayer}
                  setActiveInspectorTab={setActiveInspectorTab}
                  teamCapSheet={
                    contractsData?.teams.find(
                      (s) => s.teamAbbr.toUpperCase() === team.abbreviation.toUpperCase()
                    ) ?? null
                  }
                  contractsThresholds={contractsData?.thresholds ?? null}
                  onOpenTeamCapSheet={onOpenTeamCapSheet}
                  onOpenTeamMultiYearCapSheet={onOpenTeamMultiYearCapSheet}
                  onOpenTeamTradeExceptions={onOpenTeamTradeExceptions}
                  onUseTpeInTradeMachine={onUseTpeInTradeMachine}
                  onOpenZeroCostHub={onOpenZeroCostHub}
                  onOpenSosFatigueHub={onOpenSosFatigueHub}
                  onOpenMythsHub={onOpenMythsHub}
                />
              )}

              {activeInspectorTab === 'charts' && (
                <Suspense
                  fallback={
                    <InspectorTabSuspenseFallback label="Cargando gráficos colectivos en 10 capas..." />
                  }
                >
                  <TeamChartsTab
                    team={team}
                    experienceMode={experienceMode}
                    benchmarks={benchmarks}
                    windowSize={windowSize}
                    statScale={statScale}
                    teamAdvancedDossier={teamAdvancedDossier}
                    chartLeagueBenchmarks={chartLeagueBenchmarks}
                  />
                </Suspense>
              )}

              {activeInspectorTab === 'career' && (
                <CareerHistoryPanel
                  entityType="team"
                  entityId={team.id}
                  entityName={team.name}
                  teamAbbr={team.abbreviation}
                />
              )}

              {activeInspectorTab === 'gamelog' && (
                <Suspense
                  fallback={
                    <InspectorTabSuspenseFallback label="Cargando historial de partidos de franquicia..." />
                  }
                >
                  <TeamGameLogTab team={team} windowSize={windowSize} />
                </Suspense>
              )}

              {/* TAB 4: PLANTILLA (Equipo) */}
              {activeInspectorTab === 'roster' && (
                <section className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Plantilla oficial NBA.com de {team.name}
                  </h3>
                  <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
                    {loadingRoster ? (
                      <div className="p-6 text-center text-xs text-slate-400">
                        Cargando plantilla...
                      </div>
                    ) : roster.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-400">
                        No se pudo cargar la plantilla.
                      </div>
                    ) : (
                      <div className="divide-y divide-[#1E293B]">
                        {roster.map((rp) => (
                          <div
                            key={rp.id}
                            className="px-3.5 sm:px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#182338] transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <PlayerAvatar
                                playerId={rp.id}
                                name={rp.name}
                                teamAbbr={team.abbreviation}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-slate-100 truncate">
                                  {rp.name}
                                </div>
                                <div className="text-xs text-slate-400 truncate">
                                  #{rp.jersey} · {rp.position}
                                  {rp.height ? ` · ${rp.height}` : ''}
                                  {rp.country ? ` · ${rp.country}` : ''}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={loadingPlayerId === rp.id}
                              onClick={async () => {
                                setLoadingPlayerId(rp.id);
                                try {
                                  await onSelectRosterPlayer({
                                    id: rp.id,
                                    name: rp.name,
                                    teamAbbr: team.abbreviation,
                                    position: rp.position,
                                  });
                                } finally {
                                  setLoadingPlayerId(null);
                                }
                              }}
                              className="min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-medium bg-[#0B1120] hover:bg-orange-500 hover:text-slate-950 border border-[#283548] rounded-lg sm:rounded-md text-slate-200 transition-colors whitespace-nowrap shrink-0"
                            >
                              {loadingPlayerId === rp.id
                                ? 'Cargando...'
                                : 'Analizar'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              )}

              {activeInspectorTab === 'nba_lab' && (
                <Suspense
                  fallback={
                    <InspectorTabSuspenseFallback label="Cargando Mapa de Tiro, Playtypes, On/Off y Quintetos NBA.com..." />
                  }
                >
                  <TeamNbaLabTab
                    team={team}
                    teamAdvancedDossier={teamAdvancedDossier}
                    loadingAdvanced={loadingAdvanced}
                    chartLeagueBenchmarks={chartLeagueBenchmarks}
                    showHeroicBadges={showHeroicBadges}
                    onOpenLineupLab={onOpenLineupLab}
                    onSelectRosterPlayer={onSelectRosterPlayer}
                  />
                </Suspense>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
