import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutGrid,
  Loader2,
  Scale,
  Shield,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import type {
  ExperienceMode,
  PlayerSummary,
  TeamSummary,
  WindowSize,
  ZeroCostMetricId,
  ZeroCostScope,
} from '../types/nba';
import { round1 } from '../utils/analytics';
import { NBA_TEAMS_MAP } from '../utils/teamLogos';
import { preloadAllTeamLogoDataUris } from '../utils/exportImageCard';
import { fetchSharedHeroicShots } from '../utils/heroicShotsClient';
import type { LeagueBenchmarks } from '../utils/humanize';
import {
  getGroupedScatterMetrics,
  getScatterMetricsForScope,
  resolveTeamScatterMetricValue,
} from '../utils/scatterMetricsCatalog';
import {
  TEAM_PRESETS,
  type CorrelationPackId,
} from '../utils/scatterPresets';
import { useExperienceMetrics } from '../context/ExperienceMetricsContext';
import { useResolvedSubmenus } from '../context/SidebarMenuConfigContext';
import {
  ADV_SNAPSHOT_FETCH_VERSION,
  attachTeamSnapshotData,
  getTeamScatterLogoUrl,
  SCATTER_ADVANCED_CATEGORIES,
  ScatterTabSuspenseFallback,
  TEAM_TO_DIV,
  type AdvSnapshotCacheMap,
  type EnrichedTeamMetricData,
  type HeroicSnapshotCacheMap,
  type ScatterTabId,
} from './scatter/scatterHelpers';
import {
  fetchZeroCostAnalyticsClient,
  peekCachedZeroCostAnalytics,
  type IndexedZeroCostAnalytics,
} from '../utils/zeroCostClient';
import { ScatterTeamsTab } from './scatter/ScatterTeamsTab';

import type { MythNavigationTarget } from './scatter/MythsRealityTab';

// Re-export para compatibilidad 100% con importadores existentes
export { TEAM_PRESETS };

// Pestañas pesadas con carga diferida (Fase 26E — code-splitting bajo demanda)
const ScatterPlayersTab = lazy(() => import('./scatter/ScatterPlayersTab'));
const ScatterCorrelationTab = lazy(
  () => import('./scatter/ScatterCorrelationTab')
);
const ZeroCostMetricsTab = lazy(() => import('./scatter/ZeroCostMetricsTab'));
const MythsRealityTab = lazy(() => import('./scatter/MythsRealityTab'));

interface ScatterAnalyticsViewProps {
  players: PlayerSummary[];
  teams: TeamSummary[];
  currentSeasonPlayers?: PlayerSummary[];
  currentSeasonTeams?: TeamSummary[];
  seasonToken?: string;
  benchmarks: LeagueBenchmarks;
  experienceMode: ExperienceMode;
  watchlistIds: Set<string>;
  onToggleWatchlist: (key: string) => void;
  onInspectEntity: (type: 'player' | 'team', id: string) => void;
  windowSize: WindowSize;
  initialZeroCostNav?: {
    scope: ZeroCostScope;
    metricId: ZeroCostMetricId;
    nonce: number;
  } | null;
  initialMythNav?: MythNavigationTarget | null;
}

export function ScatterAnalyticsView({
  players,
  teams,
  currentSeasonPlayers,
  currentSeasonTeams,
  seasonToken = '2027',
  watchlistIds,
  onToggleWatchlist,
  onInspectEntity,
  initialZeroCostNav,
  initialMythNav,
}: ScatterAnalyticsViewProps) {
  const { isMetricAllowed } = useExperienceMetrics();
  const baseScatterTabs = useMemo(
    () => [
      { id: 'teams' as const, label: 'Equipos NBA (30)', icon: Shield },
      { id: 'players' as const, label: 'Jugadores NBA', icon: Users },
      { id: 'correlation' as const, label: 'Matriz de Correlación', icon: TrendingUp },
      { id: 'zero_cost' as const, label: 'Métricas Pro', icon: Sparkles },
      { id: 'myths' as const, label: 'Mitos vs Realidad', icon: Scale },
    ],
    []
  );
  const resolvedSubmenus = useResolvedSubmenus('scatter', baseScatterTabs);
  const [activeTab, setActiveTab] = useState<ScatterTabId>(() =>
    initialMythNav
      ? 'myths'
      : initialZeroCostNav
      ? 'zero_cost'
      : resolvedSubmenus.defaultTabId
  );

  // Jump directly to Métricas Pro when invoked from Player/Team Inspector Drawer
  useEffect(() => {
    if (initialZeroCostNav && resolvedSubmenus.visibleItems.some((t) => t.id === 'zero_cost')) {
      setActiveTab('zero_cost');
    }
  }, [initialZeroCostNav, resolvedSubmenus.visibleItems]);

  // Jump directly to Mitos vs Realidad when invoked from Inspector or Cmd+K
  useEffect(() => {
    if (initialMythNav && resolvedSubmenus.visibleItems.some((t) => t.id === 'myths')) {
      setActiveTab('myths');
    }
  }, [initialMythNav, resolvedSubmenus.visibleItems]);

  useEffect(() => {
    if (!resolvedSubmenus.visibleItems.some((tab) => tab.id === activeTab)) {
      setActiveTab(resolvedSubmenus.defaultTabId);
    }
  }, [resolvedSubmenus, activeTab]);

  // Zero-Cost Pro Metrics (10 derived indicators) SWR state
  const [zeroCostData, setZeroCostData] = useState<IndexedZeroCostAnalytics | null>(() =>
    peekCachedZeroCostAnalytics()
  );
  const [zeroCostLoading, setZeroCostLoading] = useState<boolean>(() => !peekCachedZeroCostAnalytics());
  const [zeroCostError, setZeroCostError] = useState<string | null>(null);

  const loadZeroCostData = useCallback((forceRefresh = false) => {
    setZeroCostLoading(true);
    setZeroCostError(null);
    return fetchZeroCostAnalyticsClient(forceRefresh)
      .then((indexed) => {
        setZeroCostData(indexed);
      })
      .catch((err) => {
        setZeroCostError(
          err instanceof Error ? err.message : 'Error cargando Métricas Pro'
        );
      })
      .finally(() => {
        setZeroCostLoading(false);
      });
  }, []);

  useEffect(() => {
    let active = true;
    setZeroCostLoading((prev) => (zeroCostData ? false : prev));
    fetchZeroCostAnalyticsClient(false)
      .then((indexed) => {
        if (!active) return;
        setZeroCostData(indexed);
        setZeroCostError(null);
      })
      .catch((err) => {
        if (!active) return;
        setZeroCostError(
          err instanceof Error ? err.message : 'Error cargando Métricas Pro'
        );
      })
      .finally(() => {
        if (active) setZeroCostLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Snapshot advanced data caches (key = `${seasonToken}:${category}`)
  const [teamAdvCache, setTeamAdvCache] = useState<AdvSnapshotCacheMap>({});
  const [playerAdvCache, setPlayerAdvCache] = useState<AdvSnapshotCacheMap>({});
  const [heroicCache, setHeroicCache] = useState<HeroicSnapshotCacheMap>({});
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const inFlightKeysRef = useRef<Set<string>>(new Set());

  // Preload team logo data URIs for instant, crisp chart exports
  useEffect(() => {
    preloadAllTeamLogoDataUris();
  }, []);

  // Lifted Teams axis/mode state (preserved across tab switches & Correlation jump)
  const [teamChartMode, setTeamChartMode] = useState<'scatter' | 'gaussian'>('scatter');
  const [teamPresetId, setTeamPresetId] = useState<string>('contenders');
  const [teamMetricXId, setTeamMetricXId] = useState<string>('offRtg');
  const [teamMetricYId, setTeamMetricYId] = useState<string>('defRtg');
  const [teamMetricSizeId, setTeamMetricSizeId] = useState<string>('winPct');

  // Lifted Players axis/mode/threshold state (shared with CorrelationTab & preserved across switches)
  const [playerChartMode, setPlayerChartMode] = useState<'scatter' | 'gaussian'>('scatter');
  const [playerPresetId, setPlayerPresetId] = useState<string>('usage_efficiency');
  const [playerMetricXId, setPlayerMetricXId] = useState<string>('usgEst');
  const [playerMetricYId, setPlayerMetricYId] = useState<string>('tsPct');
  const [playerMetricSizeId, setPlayerMetricSizeId] = useState<string>('points');

  const { recommendedMinGames, avgTeamGp, maxObservedGames } = useMemo(() => {
    const teamGps = teams
      .map((t) => {
        const wl = (Number(t.wins) || 0) + (Number(t.losses) || 0);
        return wl > 0 ? wl : Array.isArray(t.games) ? t.games.length : 0;
      })
      .filter((n) => n > 0);
    const playerMaxGp = players.reduce((mx, p) => Math.max(mx, p.games.length), 0);
    const avgGp =
      teamGps.length > 0
        ? teamGps.reduce((a, b) => a + b, 0) / teamGps.length
        : playerMaxGp;
    const maxGp = Math.max(
      82,
      teamGps.length > 0 ? Math.max(...teamGps) : 0,
      playerMaxGp
    );
    const rec = avgGp > 0 ? Math.max(1, Math.round(avgGp * 0.6)) : 1;
    return {
      recommendedMinGames: rec,
      avgTeamGp: avgGp,
      maxObservedGames: maxGp,
    };
  }, [teams, players]);

  const [minGames, setMinGames] = useState<number>(() => recommendedMinGames);
  const [hasCustomMinGames, setHasCustomMinGames] = useState(false);

  useEffect(() => {
    if (!hasCustomMinGames) {
      setMinGames(recommendedMinGames);
    }
  }, [recommendedMinGames, hasCustomMinGames]);

  const [minMpg, setMinMpg] = useState(20);

  // Correlation matrix view state (lifted so scope drives snapshot fetch & persists on switch)
  const [corrScope, setCorrScope] = useState<'teams' | 'players'>('teams');
  const [corrPackId, setCorrPackId] = useState<CorrelationPackId>('overview');
  const [corrTargetMetricId, setCorrTargetMetricId] = useState<string>('winPct');

  // Grouped 10-layer catalogs for dropdown <optgroup>, filtered by active ExperienceMode
  const groupedTeamMetrics = useMemo(
    () =>
      getGroupedScatterMetrics('team')
        .map((g) => ({
          ...g,
          metrics: g.metrics.filter((m) => isMetricAllowed(m.id)),
        }))
        .filter((g) => g.metrics.length > 0),
    [isMetricAllowed]
  );
  const groupedPlayerMetrics = useMemo(
    () =>
      getGroupedScatterMetrics('player')
        .map((g) => ({
          ...g,
          metrics: g.metrics.filter((m) => isMetricAllowed(m.id)),
        }))
        .filter((g) => g.metrics.length > 0),
    [isMetricAllowed]
  );
  const teamCatalogMetrics = useMemo(
    () => getScatterMetricsForScope('team').filter((m) => isMetricAllowed(m.id)),
    [isMetricAllowed]
  );
  const playerCatalogMetrics = useMemo(
    () => getScatterMetricsForScope('player').filter((m) => isMetricAllowed(m.id)),
    [isMetricAllowed]
  );

  // Auto-fallback active X/Y/Size/Correlation metrics whenever Modo Sencillo hides an advanced metric
  useEffect(() => {
    if (teamCatalogMetrics.length > 0) {
      if (!isMetricAllowed(teamMetricXId)) {
        const fbX =
          teamCatalogMetrics.find((m) => m.id === 'avgPointsFor')?.id ||
          teamCatalogMetrics[0].id;
        setTeamMetricXId(fbX);
        setTeamPresetId('');
      }
      if (!isMetricAllowed(teamMetricYId)) {
        const fbY =
          teamCatalogMetrics.find((m) => m.id === 'avgPointsAgainst')?.id ||
          teamCatalogMetrics.find((m) => m.id === 'differential')?.id ||
          teamCatalogMetrics[Math.min(1, teamCatalogMetrics.length - 1)].id;
        setTeamMetricYId(fbY);
        setTeamPresetId('');
      }
      if (teamMetricSizeId !== 'none' && !isMetricAllowed(teamMetricSizeId)) {
        setTeamMetricSizeId(isMetricAllowed('winPct') ? 'winPct' : 'none');
      }
    }
    if (playerCatalogMetrics.length > 0) {
      if (!isMetricAllowed(playerMetricXId)) {
        const fbX =
          playerCatalogMetrics.find((m) => m.id === 'points')?.id ||
          playerCatalogMetrics[0].id;
        setPlayerMetricXId(fbX);
        setPlayerPresetId('');
      }
      if (!isMetricAllowed(playerMetricYId)) {
        const fbY =
          playerCatalogMetrics.find((m) => m.id === 'rebounds')?.id ||
          playerCatalogMetrics.find((m) => m.id === 'assists')?.id ||
          playerCatalogMetrics[Math.min(1, playerCatalogMetrics.length - 1)].id;
        setPlayerMetricYId(fbY);
        setPlayerPresetId('');
      }
      if (playerMetricSizeId !== 'none' && !isMetricAllowed(playerMetricSizeId)) {
        setPlayerMetricSizeId(isMetricAllowed('minutes') ? 'minutes' : 'none');
      }
    }
    if (!isMetricAllowed(corrTargetMetricId)) {
      const targetPool =
        corrScope === 'players' ? playerCatalogMetrics : teamCatalogMetrics;
      if (targetPool.length > 0) {
        setCorrTargetMetricId(targetPool[0].id);
      }
    }
  }, [
    isMetricAllowed,
    teamCatalogMetrics,
    playerCatalogMetrics,
    teamMetricXId,
    teamMetricYId,
    teamMetricSizeId,
    playerMetricXId,
    playerMetricYId,
    playerMetricSizeId,
    corrTargetMetricId,
    corrScope,
  ]);

  // Fetch Heroic Shots (BB / GW) for active seasonToken via shared deduplicated client cache
  useEffect(() => {
    if (heroicCache[seasonToken]) return;
    const reqKey = `heroic:${seasonToken}`;
    if (inFlightKeysRef.current.has(reqKey)) return;
    inFlightKeysRef.current.add(reqKey);

    let cancelled = false;
    fetchSharedHeroicShots(seasonToken)
      .then((json) => {
        if (cancelled || !json) return;
        setHeroicCache((prev) => ({
          ...prev,
          [seasonToken]: {
            playerCounts: json.playerCounts || {},
            teamCounts: json.teamCounts || {},
          },
        }));
      })
      .catch(() => {
        // Ignore transient failure
      })
      .finally(() => {
        inFlightKeysRef.current.delete(reqKey);
      });

    return () => {
      cancelled = true;
    };
  }, [seasonToken, heroicCache]);

  // Fetch all 8 NBA.com snapshot categories for the active entity scope (instantaneous from server gzip cache)
  useEffect(() => {
    const scope: 'teams' | 'players' =
      activeTab === 'players' ||
      (activeTab === 'correlation' && corrScope === 'players')
        ? 'players'
        : 'teams';
    const currentCache = scope === 'players' ? playerAdvCache : teamAdvCache;
    const missingCats = SCATTER_ADVANCED_CATEGORIES.filter(
      (cat) => !currentCache[`${seasonToken}:${cat}`]
    );
    if (missingCats.length === 0) return;

    const catsToFetch = missingCats.filter(
      (cat) => !inFlightKeysRef.current.has(`${scope}:${seasonToken}:${cat}`)
    );
    if (catsToFetch.length === 0) return;

    for (const cat of catsToFetch) {
      inFlightKeysRef.current.add(`${scope}:${seasonToken}:${cat}`);
    }

    let cancelled = false;
    setLoadingSnapshot(true);

    Promise.all(
      catsToFetch.map(async (cat) => {
        try {
          const res = await fetch(
            `/api/nba/advanced/${scope}?category=${encodeURIComponent(cat)}&season=${encodeURIComponent(seasonToken)}&v=${ADV_SNAPSHOT_FETCH_VERSION}`
          );
          if (!res.ok) return { cat, map: {} as Record<string, any> };
          const json = await res.json();
          const map: Record<string, any> = {};
          const items = Array.isArray(json?.items) ? json.items : [];
          for (const item of items) {
            const id = String(
              item.entityId ||
                (scope === 'players' ? item.playerId : item.teamId) ||
                ''
            );
            const abbr = String(item.teamAbbr || '').toUpperCase();
            if (id) map[id] = item;
            if (scope === 'teams' && abbr) map[`abbr:${abbr}`] = item;
          }
          return { cat, map };
        } catch {
          return { cat, map: {} as Record<string, any> };
        } finally {
          inFlightKeysRef.current.delete(`${scope}:${seasonToken}:${cat}`);
        }
      })
    )
      .then((results) => {
        if (cancelled) return;
        const setter = scope === 'players' ? setPlayerAdvCache : setTeamAdvCache;
        setter((prev) => {
          const next = { ...prev };
          for (const { cat, map } of results) {
            next[`${seasonToken}:${cat}`] = map;
          }
          return next;
        });
      })
      .finally(() => {
        if (!cancelled) setLoadingSnapshot(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, corrScope, seasonToken, teamAdvCache, playerAdvCache]);

  const leagueTeams2027 = useMemo(() => {
    if (currentSeasonTeams && currentSeasonTeams.length > 0) {
      return currentSeasonTeams;
    }
    return teams;
  }, [currentSeasonTeams, teams]);

  const leaguePlayers2027 = useMemo(() => {
    if (currentSeasonPlayers && currentSeasonPlayers.length > 0) {
      return currentSeasonPlayers;
    }
    const has2027Games = players.some((p) =>
      p.games.some((g) => g.seasonLabel === '2026-27')
    );
    if (has2027Games) {
      return players
        .map((p) => {
          const games2027 = p.games.filter((g) => g.seasonLabel === '2026-27');
          return games2027.length === p.games.length
            ? p
            : { ...p, games: games2027 };
        })
        .filter((p) => p.games.length > 0);
    }
    return players;
  }, [currentSeasonPlayers, players]);

  // Enriched Teams Data with real official CDN logos, franchise colors & 11-layer snapshot metrics
  const enrichedTeams = useMemo<EnrichedTeamMetricData[]>(() => {
    return teams.map((t) => {
      const tSnap = attachTeamSnapshotData(
        t,
        seasonToken,
        teamAdvCache,
        heroicCache,
        zeroCostData
      );
      const division = TEAM_TO_DIV[t.abbreviation] || 'General';
      const conf =
        t.conference === 'East' || t.conference === 'Este' ? 'Este' : 'Oeste';
      const meta = NBA_TEAMS_MAP[t.abbreviation];
      const logoUrl = t.logoUrl || getTeamScatterLogoUrl(t.abbreviation);
      const primaryColor = meta?.primaryColor || '#F97316';
      const secondaryColor = meta?.secondaryColor || '#FFFFFF';

      const stats: Record<string, number | null> = {};
      teamCatalogMetrics.forEach((def) => {
        stats[def.id] = resolveTeamScatterMetricValue(
          tSnap,
          def.id,
          def.decimals
        );
      });

      return {
        id: t.id,
        name: t.name,
        shortName: t.shortName,
        abbreviation: t.abbreviation,
        logoUrl,
        primaryColor,
        secondaryColor,
        conference: conf,
        division,
        wins: t.wins,
        losses: t.losses,
        winPct: round1(t.winPct * 100),
        streakCode: t.streakCode,
        stats,
      };
    });
  }, [teams, teamCatalogMetrics, teamAdvCache, heroicCache, zeroCostData, seasonToken]);

  const handleOpenPairInScatter = useCallback(
    (
      scope: 'teams' | 'players',
      metricXId: string,
      metricYId: string,
      sizeMetricId?: string
    ) => {
      if (scope === 'players') {
        setPlayerMetricXId(metricXId);
        setPlayerMetricYId(metricYId);
        if (sizeMetricId) setPlayerMetricSizeId(sizeMetricId);
        setPlayerPresetId('custom');
        setPlayerChartMode('scatter');
        setActiveTab('players');
      } else {
        setTeamMetricXId(metricXId);
        setTeamMetricYId(metricYId);
        if (sizeMetricId) setTeamMetricSizeId(sizeMetricId);
        setTeamPresetId('custom');
        setTeamChartMode('scatter');
        setActiveTab('teams');
      }
    },
    []
  );

  return (
    <div className="space-y-4">
      {/* 1. Header with View Mode Switcher stacked below title & subtitle */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-3.5">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-10 h-10 bg-orange-500/10 rounded-lg flex items-center justify-center text-orange-400 shrink-0">
            <LayoutGrid className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-100">
                Explorador Analítico Avanzado
              </h2>
              <span className="text-[11px] font-mono font-semibold text-orange-400 pl-2 border-l border-[#283548]">
                10 Capas NBA
              </span>
              {loadingSnapshot && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-300 pl-2 border-l border-[#283548]">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Sincronizando métricas...
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              Matrices multidimensionales con las 10 capas oficiales NBA.com,
              escudos oficiales, métricas Pro y verificador automático de narrativas
            </p>
          </div>
        </div>

        {/* Primary View Segment Tabs */}
        <div className="pt-3 border-t border-[#1E293B]">
          <div className="inline-flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
            {resolvedSubmenus.visibleItems.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[34px] flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${
                    active
                      ? 'bg-orange-500 text-slate-950 font-semibold shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Tab 1: Equipos NBA (Eager default) */}
      {activeTab === 'teams' && (
        <ScatterTeamsTab
          enrichedTeams={enrichedTeams}
          leagueTeams2027={leagueTeams2027}
          teamAdvCache={teamAdvCache}
          heroicCache={heroicCache}
          zeroCostData={zeroCostData}
          seasonToken={seasonToken}
          groupedTeamMetrics={groupedTeamMetrics}
          isMetricAllowed={isMetricAllowed}
          teamChartMode={teamChartMode}
          setTeamChartMode={setTeamChartMode}
          teamPresetId={teamPresetId}
          setTeamPresetId={setTeamPresetId}
          teamMetricXId={teamMetricXId}
          setTeamMetricXId={setTeamMetricXId}
          teamMetricYId={teamMetricYId}
          setTeamMetricYId={setTeamMetricYId}
          teamMetricSizeId={teamMetricSizeId}
          setTeamMetricSizeId={setTeamMetricSizeId}
          onInspectEntity={onInspectEntity}
        />
      )}

      {/* 3. Tab 2: Jugadores NBA (Lazy code-split) */}
      {activeTab === 'players' && (
        <Suspense
          fallback={
            <ScatterTabSuspenseFallback label="Cargando dispersión 2D y campana de Gauss de jugadores NBA..." />
          }
        >
          <ScatterPlayersTab
            players={players}
            teams={teams}
            leagueTeams2027={leagueTeams2027}
            leaguePlayers2027={leaguePlayers2027}
            playerAdvCache={playerAdvCache}
            heroicCache={heroicCache}
            zeroCostData={zeroCostData}
            seasonToken={seasonToken}
            groupedPlayerMetrics={groupedPlayerMetrics}
            isMetricAllowed={isMetricAllowed}
            recommendedMinGames={recommendedMinGames}
            avgTeamGp={avgTeamGp}
            maxObservedGames={maxObservedGames}
            minGames={minGames}
            setMinGames={setMinGames}
            hasCustomMinGames={hasCustomMinGames}
            setHasCustomMinGames={setHasCustomMinGames}
            minMpg={minMpg}
            setMinMpg={setMinMpg}
            playerChartMode={playerChartMode}
            setPlayerChartMode={setPlayerChartMode}
            playerPresetId={playerPresetId}
            setPlayerPresetId={setPlayerPresetId}
            playerMetricXId={playerMetricXId}
            setPlayerMetricXId={setPlayerMetricXId}
            playerMetricYId={playerMetricYId}
            setPlayerMetricYId={setPlayerMetricYId}
            playerMetricSizeId={playerMetricSizeId}
            setPlayerMetricSizeId={setPlayerMetricSizeId}
            onInspectEntity={onInspectEntity}
          />
        </Suspense>
      )}

      {/* 4. Tab 3: Matriz de Correlación 16x16 (Lazy code-split + Web Worker) */}
      {activeTab === 'correlation' && (
        <Suspense
          fallback={
            <ScatterTabSuspenseFallback label="Cargando matriz de correlación multicapa (16×16)..." />
          }
        >
          <ScatterCorrelationTab
            enrichedTeams={enrichedTeams}
            players={players}
            teamCatalogMetrics={teamCatalogMetrics}
            playerCatalogMetrics={playerCatalogMetrics}
            playerAdvCache={playerAdvCache}
            heroicCache={heroicCache}
            zeroCostData={zeroCostData}
            seasonToken={seasonToken}
            minGames={minGames}
            minMpg={minMpg}
            isMetricAllowed={isMetricAllowed}
            corrScope={corrScope}
            setCorrScope={setCorrScope}
            corrPackId={corrPackId}
            setCorrPackId={setCorrPackId}
            corrTargetMetricId={corrTargetMetricId}
            setCorrTargetMetricId={setCorrTargetMetricId}
            onOpenPairInScatter={handleOpenPairInScatter}
          />
        </Suspense>
      )}

      {/* 5. Tab 4: Central de 10 Métricas Pro (Coste Cero — Fase 37A) */}
      {activeTab === 'zero_cost' && (
        <Suspense
          fallback={
            <ScatterTabSuspenseFallback label="Cargando Central de 10 Métricas Pro..." />
          }
        >
          <ZeroCostMetricsTab
            data={zeroCostData}
            loading={zeroCostLoading}
            error={zeroCostError}
            onRetry={() => void loadZeroCostData(true)}
            watchlistIds={watchlistIds}
            onToggleWatchlist={onToggleWatchlist}
            onInspectEntity={onInspectEntity}
            onOpenInScatter={handleOpenPairInScatter}
            initialScope={initialZeroCostNav?.scope}
            initialMetricId={initialZeroCostNav?.metricId}
          />
        </Suspense>
      )}

      {/* 6. Tab 5: Verificador Automático Mitos vs Realidad (Fase 38) */}
      {activeTab === 'myths' && (
        <Suspense
          fallback={
            <ScatterTabSuspenseFallback label="Cargando verificador automático Mitos vs Realidad..." />
          }
        >
          <MythsRealityTab
            teams={teams}
            players={players}
            zeroCostData={zeroCostData}
            seasonToken={seasonToken}
            watchlistIds={watchlistIds}
            onInspectEntity={onInspectEntity}
            initialTarget={initialMythNav}
          />
        </Suspense>
      )}
    </div>
  );
}
