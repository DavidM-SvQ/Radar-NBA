import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Activity,
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Flame,
  HeartPulse,
  Layers,
  LayoutGrid,
  Shield,
  Star,
  Swords,
  TrendingDown,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import {
  WINDOW_SIZE_PRESETS,
  type ActiveSection,
  type AnomalySignal,
  type ExperienceMode,
  type InjuriesRotationPayload,
  type LeagueNewsPayload,
  type NbaNewsItem,
  type PlayerSummary,
  type SeasonAwardsPayload,
  type StreakEntry,
  type TeamSummary,
  type TrendBreakoutAlert,
  type TrendBreakoutAxis,
  type WindowSize,
} from '../types/nba';
import { formatSigned, mean, round1 } from '../utils/numberFormatters';
import {
  describeZScoreHuman,
  evaluateVsLeague,
  isAnomalyPositive,
  plainMetricName,
  resolveSignalBenchmark,
  type LeagueBenchmarks,
  type ResolvedStatBenchmark,
} from '../utils/humanize';
import {
  ABSOLUTE_METRIC_OPTIONS,
  VS_NBA_METRIC_OPTIONS,
  classifyStreakCategory,
  computeAbsoluteWindowExtremes,
  computeStreakEntryPrestigeScore,
  computeVsNbaPerformances,
  selectBalancedRows,
  type AbsoluteMetricKey,
  type DeviationsReferenceMode,
  type HomeDirectionFilter,
  type StreakCategoryFilterId,
  type VsNbaMetricKey,
} from '../utils/dailySummaryAnalytics';
import {
  DEFAULT_DAILY_SUMMARY_CONFIG,
  normalizeHomeKpiOrder,
  type DailySummaryConfig,
  type DailySummaryEntityScope,
  type HomeKpiId,
} from '../utils/dailySummaryConfig';
import {
  MetricInfoTooltip,
  NbaComparisonBar,
  SortableTh,
} from './MetricUiHelpers';
import {
  useIsSectionHidden,
  useSidebarMenuConfig,
} from '../context/SidebarMenuConfigContext';
import {
  getSectionDisplayLabel,
  isSectionHiddenInMenu,
  type PublicSidebarSectionId,
} from '../utils/sidebarMenuConfig';
import {
  HOME_LAYOUT_CHANGE_EVENT,
  persistUserHomeLayoutOverride,
  readUserHomeLayoutOverride,
  resolveEffectiveHomeLayout,
  type HomeBlockTabId,
  type HomeLayoutMode,
} from '../utils/navigationUxPrefs';
import {
  STICKY_THEAD_CLASS,
  sortRows,
  useTableSort,
} from '../utils/tableSort';
import { EntityBadge, MiniSparkline, PlayerAvatar, TeamLogo } from './NbaVisuals';
import { ExportImageButton } from './ExportImageButton';
import { UnifiedEntityFilterBar } from './UnifiedEntityFilterBar';
import {
  DEFAULT_UNIFIED_FILTERS,
  buildEntityLookupContext,
  hasActiveUnifiedFilters,
  matchesEntityUnifiedFilters,
  matchesPlayerUnifiedFilters,
  matchesTeamUnifiedFilters,
  type UnifiedTableFiltersState,
} from '../utils/entityFilters';
import { useExperienceMetrics } from '../context/ExperienceMetricsContext';
import { HomeStreaksSection } from './home/HomeStreaksSection';
import { HomeAbsoluteExtremesSection } from './home/HomeAbsoluteExtremesSection';
import {
  HomeVsSelfTabPanel,
  type BreakoutAxisSummaryItem,
} from './home/HomeVsSelfTabPanel';
import { HomeVsNbaTabPanel } from './home/HomeVsNbaTabPanel';
import { PlayerFormIndexTable } from './home/PlayerFormIndexTable';
import { computePlayerFormIndex } from '../utils/formIndex';
import {
  DEFAULT_FORM_INDEX_CONFIG,
  normalizeFormIndexConfig,
  type FormIndexConfig,
} from '../utils/formIndexConfig';
import { StickyTableScrollContainer } from './StickyTableScrollContainer';
import { useHoverPreview } from '../context/HoverPreviewContext';
import type { PlayerQuickTradePayload } from './PlayerQuickActions';
import { HomeNewsDigestBlock } from './news/HomeNewsDigestBlock';
import {
  DEFAULT_NEWS_HUB_CONFIG,
  type NewsHubConfig,
} from '../utils/newsHubConfig';

interface GuidedHomeViewProps {
  players: PlayerSummary[];
  teams: TeamSummary[];
  anomalies: AnomalySignal[];
  trendBreakouts: TrendBreakoutAlert[];
  streaks: StreakEntry[];
  benchmarks: LeagueBenchmarks;
  windowSize: WindowSize;
  minMinutes?: number;
  onChangeWindowSize: (w: WindowSize) => void;
  onOpenBreakoutAxis: (axis: 'all' | TrendBreakoutAxis) => void;
  experienceMode: ExperienceMode;
  watchlistIds: Set<string>;
  onlyWatchlist: boolean;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onNavigateSection: (section: ActiveSection) => void;
  injuriesData?: InjuriesRotationPayload | null;
  newsData?: LeagueNewsPayload | null;
  newsLoading?: boolean;
  onSelectNewsItem?: (item: NbaNewsItem) => void;
  dailySummaryConfig?: DailySummaryConfig;
  newsHubConfig?: NewsHubConfig;
  formIndexConfig?: FormIndexConfig;
  seasonAwardsData?: SeasonAwardsPayload | null;
  onOpenMvpAwards?: () => void;
  onOpenInDuel?: (playerId: string) => void;
  onOpenTradeMachine?: (payload: PlayerQuickTradePayload) => void;
}

interface FeaturedTeamRow {
  team: TeamSummary;
  recWins: number;
  recGames: number;
  recDiff: number;
  recNet: number;
  aspectLabel: string;
  helpKey: string;
  benchInfo: ResolvedStatBenchmark;
}

export function GuidedHomeView({
  players,
  teams,
  anomalies,
  trendBreakouts,
  streaks,
  benchmarks,
  windowSize,
  minMinutes = 22,
  onChangeWindowSize,
  onOpenBreakoutAxis,
  experienceMode,
  watchlistIds,
  onlyWatchlist,
  onToggleWatchlist,
  onInspectEntity,
  onNavigateSection,
  injuriesData = null,
  newsData = null,
  newsLoading = false,
  onSelectNewsItem,
  dailySummaryConfig = DEFAULT_DAILY_SUMMARY_CONFIG,
  newsHubConfig = DEFAULT_NEWS_HUB_CONFIG,
  formIndexConfig = DEFAULT_FORM_INDEX_CONFIG,
  seasonAwardsData = null,
  onOpenMvpAwards,
  onOpenInDuel,
  onOpenTradeMachine,
}: GuidedHomeViewProps) {
  const { showPreview, hidePreview } = useHoverPreview();
  const sidebarMenuConfig = useSidebarMenuConfig();
  const isNewsHidden = useIsSectionHidden('news');
  const [userLayoutOverride, setUserLayoutOverride] =
    useState<HomeLayoutMode | null>(() => readUserHomeLayoutOverride());
  const [activeHomeTab, setActiveHomeTab] = useState<HomeBlockTabId>('pulse');
  const [showAllMobileKpis, setShowAllMobileKpis] = useState(false);

  const adminDefaultLayout: HomeLayoutMode =
    dailySummaryConfig.defaultHomeLayout === 'tabs' ? 'tabs' : 'stacked';
  const allowUserHomeLayoutSwitch =
    dailySummaryConfig.allowUserHomeLayoutSwitch !== false;
  const homeLayoutMode = resolveEffectiveHomeLayout(
    adminDefaultLayout,
    allowUserHomeLayoutSwitch,
    userLayoutOverride
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onLayoutChange = (ev: Event) => {
      const detail = (ev as CustomEvent<HomeLayoutMode | null>).detail;
      if (detail === 'stacked' || detail === 'tabs' || detail === null) {
        setUserLayoutOverride(detail);
      } else {
        setUserLayoutOverride(readUserHomeLayoutOverride());
      }
    };
    window.addEventListener(HOME_LAYOUT_CHANGE_EVENT, onLayoutChange);
    return () => {
      window.removeEventListener(HOME_LAYOUT_CHANGE_EVENT, onLayoutChange);
    };
  }, []);

  const handleSelectHomeLayoutMode = (mode: HomeLayoutMode) => {
    setUserLayoutOverride(mode);
    persistUserHomeLayoutOverride(mode);
  };

  const quickShortcuts = useMemo(() => {
    const candidates: Array<{
      id: PublicSidebarSectionId;
      fallbackLabel: string;
      subtitle: string;
      icon: typeof CalendarDays;
      accentCls: string;
    }> = [
      {
        id: 'gameday',
        fallbackLabel: 'Jornadas',
        subtitle: 'Partidos y crónicas',
        icon: CalendarDays,
        accentCls: 'text-orange-400 bg-orange-500/12',
      },
      {
        id: 'players',
        fallbackLabel: 'Jugadores',
        subtitle: 'Scouting y filtros',
        icon: Users,
        accentCls: 'text-sky-400 bg-sky-500/12',
      },
      {
        id: 'contracts',
        fallbackLabel: 'Contratos',
        subtitle: 'Cap y Trade Machine',
        icon: ArrowLeftRight,
        accentCls: 'text-emerald-400 bg-emerald-500/12',
      },
      {
        id: 'duel',
        fallbackLabel: 'Duelo 1v1',
        subtitle: 'Cara a cara',
        icon: Swords,
        accentCls: 'text-amber-400 bg-amber-500/12',
      },
      {
        id: 'standings',
        fallbackLabel: 'Clasificación',
        subtitle: 'Playoffs y SOS',
        icon: Trophy,
        accentCls: 'text-violet-400 bg-violet-500/12',
      },
      {
        id: 'my_nba',
        fallbackLabel: 'Mi NBA',
        subtitle:
          watchlistIds.size > 0
            ? `${watchlistIds.size} favoritos`
            : 'Favoritos y reglas',
        icon: Star,
        accentCls: 'text-amber-300 bg-amber-500/12',
      },
    ];
    return candidates
      .filter((item) => !isSectionHiddenInMenu(sidebarMenuConfig, item.id))
      .map((item) => ({
        ...item,
        label: getSectionDisplayLabel(sidebarMenuConfig, item.id, item.fallbackLabel),
      }));
  }, [sidebarMenuConfig, watchlistIds.size]);

  const resolvedFormConfig = useMemo(
    () => normalizeFormIndexConfig(formIndexConfig),
    [formIndexConfig]
  );

  // Block 01 state: Deviations (Estado de Forma | Vs su Media Habitual | Vs Media NBA), initialized from Zona Admin config
  const [deviationsMode, setDeviationsMode] = useState<DeviationsReferenceMode>(
    dailySummaryConfig.defaultDeviationsMode
  );
  const [customWindowInput, setCustomWindowInput] = useState<string>(
    String(windowSize)
  );
  const [includeUnavailableForm, setIncludeUnavailableForm] = useState(false);
  const [deviationsDirection, setDeviationsDirection] =
    useState<HomeDirectionFilter>(dailySummaryConfig.defaultDirection);
  const [breakoutAxisFilter, setBreakoutAxisFilter] = useState<
    'all' | TrendBreakoutAxis
  >('all');
  const [vsSelfEntityScope, setVsSelfEntityScope] =
    useState<DailySummaryEntityScope>(dailySummaryConfig.defaultEntityScope);
  const [vsNbaMetric, setVsNbaMetric] = useState<VsNbaMetricKey>('composite');

  useEffect(() => {
    setCustomWindowInput(String(windowSize));
  }, [windowSize]);

  const commitCustomWindow = (raw: string) => {
    const parsed = Number(raw);
    if (!raw.trim() || !Number.isFinite(parsed)) {
      setCustomWindowInput(String(windowSize));
      return;
    }
    const clamped = Math.max(1, Math.min(82, Math.round(parsed)));
    setCustomWindowInput(String(clamped));
    if (clamped !== windowSize) onChangeWindowSize(clamped);
  };

  // Sync Block 01 defaults whenever Zona Admin saves updated settings
  useEffect(() => {
    setDeviationsMode(dailySummaryConfig.defaultDeviationsMode);
    setDeviationsDirection(dailySummaryConfig.defaultDirection);
    setVsSelfEntityScope(dailySummaryConfig.defaultEntityScope);
  }, [
    dailySummaryConfig.updatedAt,
    dailySummaryConfig.defaultDeviationsMode,
    dailySummaryConfig.defaultDirection,
    dailySummaryConfig.defaultEntityScope,
  ]);

  // Block 02 state: Consecutive Active Streaks
  const [streakCategory, setStreakCategory] =
    useState<StreakCategoryFilterId>('all');
  const [streaksDirection, setStreaksDirection] =
    useState<HomeDirectionFilter>('balanced');

  // Block 03 state: Absolute Recent Extremes (Expanded Advanced Metrics)
  const [absoluteMetric, setAbsoluteMetric] = useState<AbsoluteMetricKey>('pts');
  const [extremesDirection, setExtremesDirection] =
    useState<HomeDirectionFilter>('balanced');

  // Shared Unified Filters
  const [unifiedFilters, setUnifiedFilters] = useState<UnifiedTableFiltersState>(
    DEFAULT_UNIFIED_FILTERS
  );

  // Block 04 independent sorting for Dominant & Slump columns
  const {
    sortKey: domSortKey,
    sortAsc: domSortAsc,
    toggleSort: toggleDomSort,
  } = useTableSort<'name' | 'recDiff' | 'vsNba'>(null, false, ['name']);

  const {
    sortKey: slumpSortKey,
    sortAsc: slumpSortAsc,
    toggleSort: toggleSlumpSort,
  } = useTableSort<'name' | 'recDiff' | 'vsNba'>(null, false, ['name']);

  const entityLookup = useMemo(
    () => buildEntityLookupContext(players, teams),
    [players, teams]
  );
  const playersById = useMemo(
    () => new Map(players.map((p) => [p.id, p])),
    [players]
  );
  const teamsById = useMemo(
    () => new Map(teams.map((t) => [t.id, t])),
    [teams]
  );
  const unifiedActive = hasActiveUnifiedFilters(unifiedFilters, 'mixed');

  const { isMetricAllowed } = useExperienceMetrics();

  // Allowed metric selectors honoring Simple / Advanced mode
  const allowedAbsoluteMetrics = useMemo(() => {
    const filtered = ABSOLUTE_METRIC_OPTIONS.filter(
      (m) =>
        experienceMode === 'advanced' ||
        (!m.isAdvanced && isMetricAllowed(m.experienceMetricKey))
    );
    return filtered.length > 0 ? filtered : ABSOLUTE_METRIC_OPTIONS.slice(0, 7);
  }, [experienceMode, isMetricAllowed]);

  const allowedVsNbaMetrics = useMemo(() => {
    const filtered = VS_NBA_METRIC_OPTIONS.filter(
      (m) =>
        m.key === 'composite' ||
        experienceMode === 'advanced' ||
        (!m.isAdvanced && isMetricAllowed(m.experienceMetricKey))
    );
    return filtered.length > 0 ? filtered : VS_NBA_METRIC_OPTIONS.slice(0, 7);
  }, [experienceMode, isMetricAllowed]);

  const effectiveAbsoluteMetric: AbsoluteMetricKey = useMemo(() => {
    return allowedAbsoluteMetrics.some((m) => m.key === absoluteMetric)
      ? absoluteMetric
      : allowedAbsoluteMetrics[0].key;
  }, [allowedAbsoluteMetrics, absoluteMetric]);

  const effectiveVsNbaMetric: VsNbaMetricKey = useMemo(() => {
    return allowedVsNbaMetrics.some((m) => m.key === vsNbaMetric)
      ? vsNbaMetric
      : 'composite';
  }, [allowedVsNbaMetrics, vsNbaMetric]);

  // Scoped base pools (ExperienceMode + Watchlist + Unified Filters)
  const scopedPlayers = useMemo(() => {
    return players.filter((p) => {
      if (onlyWatchlist && !watchlistIds.has(`player:${p.id}`)) return false;
      if (
        unifiedActive &&
        !matchesPlayerUnifiedFilters(p, unifiedFilters, entityLookup)
      ) {
        return false;
      }
      return true;
    });
  }, [
    players,
    onlyWatchlist,
    watchlistIds,
    unifiedActive,
    unifiedFilters,
    entityLookup,
  ]);

  const scopedAnomalies = useMemo(() => {
    const modeFiltered = anomalies.filter((s) => isMetricAllowed(s.metricKey));
    if (!onlyWatchlist) return modeFiltered;
    return modeFiltered.filter((s) =>
      watchlistIds.has(`${s.entityType}:${s.entityId}`)
    );
  }, [anomalies, isMetricAllowed, onlyWatchlist, watchlistIds]);

  const scopedStreaks = useMemo(() => {
    const modeFiltered = streaks.filter((s) =>
      isMetricAllowed(s.ruleMetricId ?? s.id)
    );
    if (!onlyWatchlist) return modeFiltered;
    return modeFiltered.filter((s) =>
      watchlistIds.has(`${s.entityType}:${s.entityId}`)
    );
  }, [streaks, isMetricAllowed, onlyWatchlist, watchlistIds]);

  const scopedBreakouts = useMemo(() => {
    const modeFiltered = trendBreakouts.filter((b) =>
      isMetricAllowed(b.metricKey)
    );
    if (!onlyWatchlist) return modeFiltered;
    return modeFiltered.filter((b) =>
      watchlistIds.has(`player:${b.playerId}`)
    );
  }, [trendBreakouts, isMetricAllowed, onlyWatchlist, watchlistIds]);

  // ── BLOCK 01 DATA: Top 15 Desviaciones (Vs Media Propia | Vs Media NBA) ──
  const breakoutAxesSummary: BreakoutAxisSummaryItem[] = useMemo(() => {
    const filteredBreakouts = unifiedActive
      ? scopedBreakouts.filter((b) =>
          matchesEntityUnifiedFilters(
            {
              entityType: 'player',
              entityId: b.playerId,
              teamAbbr: b.teamAbbr,
              position: b.position,
            },
            unifiedFilters,
            entityLookup
          )
        )
      : scopedBreakouts;

    const axesMeta: Array<{
      id: TrendBreakoutAxis;
      label: string;
      subtitle: string;
      helpKey: string;
      visible: boolean;
    }> = [
      {
        id: 'exterior',
        label: 'Tiro Exterior',
        subtitle: 'Puntería de tres (3P%), triples anotados y volumen exterior',
        helpKey: 'breakoutExterior',
        visible: isMetricAllowed('fg3m') || isMetricAllowed('fg3Pct'),
      },
      {
        id: 'minutes_usage',
        label: experienceMode === 'simple' ? 'Minutos y Rol' : 'Minutos y Uso',
        subtitle:
          experienceMode === 'simple'
            ? 'Expansión o recorte de minutos y volumen de tiros'
            : 'Expansión o recorte de rol (MIN, USG% y tiros)',
        helpKey: 'breakoutMinutesUsage',
        visible:
          isMetricAllowed('minutes') ||
          isMetricAllowed('usgEst') ||
          isMetricAllowed('fga'),
      },
      {
        id: 'efficiency',
        label: 'Eficiencia Real',
        subtitle: 'Conversión ponderada de tiro (TS%, eFG% y Game Score)',
        helpKey: 'breakoutEfficiency',
        visible:
          experienceMode === 'advanced' ||
          isMetricAllowed('tsPct') ||
          isMetricAllowed('efgPct') ||
          isMetricAllowed('gameScore'),
      },
    ];

    return axesMeta
      .filter((meta) => meta.visible)
      .map((meta) => {
        const items = filteredBreakouts.filter((b) => b.axis === meta.id);
        const posCount = items.filter((b) => b.direction === 'positive').length;
        const negCount = items.filter((b) => b.direction === 'negative').length;
        return {
          id: meta.id,
          label: meta.label,
          subtitle: meta.subtitle,
          helpKey: meta.helpKey,
          totalCount: items.length,
          posCount,
          negCount,
          topAlert: items[0] || null,
        };
      });
  }, [
    scopedBreakouts,
    unifiedActive,
    unifiedFilters,
    entityLookup,
    experienceMode,
    isMetricAllowed,
  ]);

  const { vsSelfRows, vsSelfTotalCount } = useMemo(() => {
    const filtered = scopedAnomalies.filter((s) => {
      if (vsSelfEntityScope === 'player' && s.entityType !== 'player') {
        return false;
      }
      if (vsSelfEntityScope === 'team' && s.entityType !== 'team') {
        return false;
      }
      if (
        vsSelfEntityScope !== 'team' &&
        breakoutAxisFilter !== 'all' &&
        s.breakoutAxis !== breakoutAxisFilter
      ) {
        return false;
      }
      if (
        unifiedActive &&
        !matchesEntityUnifiedFilters(s, unifiedFilters, entityLookup)
      ) {
        return false;
      }
      return true;
    });

    const seenPos = new Set<string>();
    const seenNeg = new Set<string>();
    const posDedup: AnomalySignal[] = [];
    const negDedup: AnomalySignal[] = [];

    for (const sig of filtered) {
      const eKey = `${sig.entityType}:${sig.entityId}`;
      if (isAnomalyPositive(sig)) {
        if (!seenPos.has(eKey)) {
          seenPos.add(eKey);
          posDedup.push(sig);
        }
      } else {
        if (!seenNeg.has(eKey)) {
          seenNeg.add(eKey);
          negDedup.push(sig);
        }
      }
    }

    const selected = selectBalancedRows(
      posDedup,
      negDedup,
      deviationsDirection,
      dailySummaryConfig.deviationsLimit,
      (s) => `${s.entityType}:${s.entityId}:${isAnomalyPositive(s) ? 'p' : 'n'}`
    );

    return {
      vsSelfRows: selected.sort(
        (a, b) => Math.abs(b.zScore) - Math.abs(a.zScore)
      ),
      vsSelfTotalCount: posDedup.length + negDedup.length,
    };
  }, [
    scopedAnomalies,
    vsSelfEntityScope,
    breakoutAxisFilter,
    unifiedActive,
    unifiedFilters,
    entityLookup,
    deviationsDirection,
    dailySummaryConfig.deviationsLimit,
  ]);

  const vsNbaData = useMemo(
    () =>
      computeVsNbaPerformances(
        scopedPlayers,
        effectiveVsNbaMetric,
        windowSize,
        minMinutes,
        benchmarks,
        players
      ),
    [
      scopedPlayers,
      effectiveVsNbaMetric,
      windowSize,
      minMinutes,
      benchmarks,
      players,
    ]
  );

  const vsNbaRows = useMemo(() => {
    return selectBalancedRows(
      vsNbaData.positiveRows,
      vsNbaData.negativeRows,
      deviationsDirection,
      dailySummaryConfig.deviationsLimit,
      (r) => r.playerId
    );
  }, [vsNbaData, deviationsDirection, dailySummaryConfig.deviationsLimit]);

  const formData = useMemo(
    () =>
      computePlayerFormIndex(
        scopedPlayers,
        windowSize,
        minMinutes,
        benchmarks,
        {
          teams,
          injuriesData,
          includeUnavailable: includeUnavailableForm,
          formConfig: resolvedFormConfig,
        }
      ),
    [
      scopedPlayers,
      windowSize,
      minMinutes,
      benchmarks,
      teams,
      injuriesData,
      includeUnavailableForm,
      resolvedFormConfig,
    ]
  );

  const formRows = useMemo(() => {
    return selectBalancedRows(
      formData.positiveRows,
      formData.negativeRows,
      deviationsDirection,
      dailySummaryConfig.deviationsLimit,
      (r) => r.playerId
    );
  }, [formData, deviationsDirection, dailySummaryConfig.deviationsLimit]);

  const topFormHeadline = useMemo(() => {
    return computePlayerFormIndex(scopedPlayers, windowSize, minMinutes, benchmarks, {
      teams,
      injuriesData,
      includeUnavailable: false,
      formConfig: resolvedFormConfig,
    }).topPlayer;
  }, [
    scopedPlayers,
    windowSize,
    minMinutes,
    benchmarks,
    teams,
    injuriesData,
    resolvedFormConfig,
  ]);

  // ── BLOCK 02 DATA: Rachas Consecutivas Activas ──
  const playerStreaksPool = useMemo(() => {
    return scopedStreaks.filter((s) => {
      if (s.entityType !== 'player') return false;
      if (
        unifiedActive &&
        !matchesEntityUnifiedFilters(s, unifiedFilters, entityLookup)
      ) {
        return false;
      }
      return true;
    });
  }, [scopedStreaks, unifiedActive, unifiedFilters, entityLookup]);

  const activeStreakRows = useMemo(() => {
    const byCat = (
      streakCategory === 'all'
        ? playerStreaksPool
        : playerStreaksPool.filter(
            (st) => classifyStreakCategory(st) === streakCategory
          )
    )
      .slice()
      .sort((a, b) => {
        const scoreDiff =
          computeStreakEntryPrestigeScore(b) -
          computeStreakEntryPrestigeScore(a);
        if (Math.abs(scoreDiff) > 1e-6) return scoreDiff;
        return b.count - a.count;
      });

    const seenPos = new Set<string>();
    const seenNeg = new Set<string>();
    const posDedup: StreakEntry[] = [];
    const negDedup: StreakEntry[] = [];

    for (const st of byCat) {
      if (st.isPositive) {
        if (!seenPos.has(st.entityId)) {
          seenPos.add(st.entityId);
          posDedup.push(st);
        }
      } else {
        if (!seenNeg.has(st.entityId)) {
          seenNeg.add(st.entityId);
          negDedup.push(st);
        }
      }
    }

    return selectBalancedRows(
      posDedup,
      negDedup,
      streaksDirection,
      dailySummaryConfig.streaksLimit,
      (st) => `${st.entityId}:${st.isPositive ? 'p' : 'n'}`
    );
  }, [
    playerStreaksPool,
    streakCategory,
    streaksDirection,
    dailySummaryConfig.streaksLimit,
  ]);

  // ── BLOCK 03 DATA: Extremos Absolutos Recientes ──
  const absoluteExtremes = useMemo(
    () =>
      computeAbsoluteWindowExtremes(
        scopedPlayers,
        effectiveAbsoluteMetric,
        windowSize,
        minMinutes,
        benchmarks,
        players
      ),
    [
      scopedPlayers,
      effectiveAbsoluteMetric,
      windowSize,
      minMinutes,
      benchmarks,
      players,
    ]
  );

  // ── TOP EXECUTIVE PULSE KPIs (8 KPIs in 2 rows) ──
  const radarPulse = useMemo(() => {
    const activeAnoms = unifiedActive
      ? scopedAnomalies.filter((s) =>
          matchesEntityUnifiedFilters(s, unifiedFilters, entityLookup)
        )
      : scopedAnomalies;
    const activeStreaks = unifiedActive
      ? scopedStreaks.filter((s) =>
          matchesEntityUnifiedFilters(s, unifiedFilters, entityLookup)
        )
      : scopedStreaks;

    const playerAnoms = activeAnoms.filter((s) => s.entityType === 'player');
    const posSignals = playerAnoms.filter((s) => isAnomalyPositive(s));
    const negSignals = playerAnoms.filter((s) => !isAnomalyPositive(s));
    const allPosCount = activeAnoms.filter((s) =>
      isAnomalyPositive(s)
    ).length;
    const allNegCount = activeAnoms.filter(
      (s) => !isAnomalyPositive(s)
    ).length;

    const playerStreaks = activeStreaks.filter(
      (s) => s.entityType === 'player'
    );
    const posStreaks = playerStreaks.filter((s) => s.isPositive);
    const negStreaks = playerStreaks.filter((s) => !s.isPositive);

    return {
      posCount: allPosCount,
      negCount: allNegCount,
      topPositive: posSignals[0] || null,
      topNegative: negSignals[0] || null,
      posStreakCount: posStreaks.length,
      negStreakCount: negStreaks.length,
      topStreak: playerStreaks[0] || null,
    };
  }, [
    scopedAnomalies,
    scopedStreaks,
    unifiedActive,
    unifiedFilters,
    entityLookup,
  ]);

  const topFormTeam = useMemo(() => {
    const candidates = teams
      .filter((t) => {
        if (onlyWatchlist && !watchlistIds.has(`team:${t.id}`)) return false;
        if (unifiedActive && !matchesTeamUnifiedFilters(t, unifiedFilters)) {
          return false;
        }
        return t.games.length > 0;
      })
      .map((t) => {
        const slice = t.games.slice(0, Math.min(windowSize, t.games.length));
        const recGames = slice.length;
        const recWins = slice.filter((g) => g.result === 'W').length;
        const recLosses = Math.max(0, recGames - recWins);
        const recWinPct = recGames > 0 ? recWins / recGames : 0;
        const recNet = round1(mean(slice.map((g) => g.netRtg)));
        const recDiff = round1(mean(slice.map((g) => g.differential)));
        return {
          team: t,
          recWins,
          recLosses,
          recGames,
          recWinPct,
          recNet,
          recDiff,
        };
      });

    candidates.sort(
      (a, b) =>
        b.recWinPct - a.recWinPct ||
        b.recWins - a.recWins ||
        b.recNet - a.recNet ||
        b.recDiff - a.recDiff ||
        b.team.winPct - a.team.winPct
    );
    return candidates[0] || null;
  }, [teams, windowSize, onlyWatchlist, watchlistIds, unifiedActive, unifiedFilters]);

  const topVsNbaComposite = useMemo(
    () =>
      computeVsNbaPerformances(
        scopedPlayers,
        'composite',
        windowSize,
        minMinutes,
        benchmarks,
        players
      ).topOverallPositive,
    [scopedPlayers, windowSize, minMinutes, benchmarks, players]
  );

  const seasonMvpHeadline = useMemo(() => {
    const officialList = seasonAwardsData?.categories?.mvp || [];
    if (officialList.length > 0) {
      const minProj = seasonAwardsData?.defaultMinProjectedGames || 65;
      const eligible = officialList.filter(
        (c) => c.projectedGames82 >= minProj
      );
      let pool = eligible.length > 0 ? eligible : officialList;
      if (onlyWatchlist) {
        pool = pool.filter((c) => watchlistIds.has(`player:${c.playerId}`));
      }
      if (unifiedActive) {
        pool = pool.filter((c) =>
          matchesEntityUnifiedFilters(
            {
              entityType: 'player',
              entityId: c.playerId,
              teamAbbr: c.teamAbbr,
              position: c.position,
            },
            unifiedFilters,
            entityLookup
          )
        );
      }
      const leader = pool[0] || null;
      if (!leader) return null;
      return {
        playerId: leader.playerId,
        playerName: leader.playerName,
        teamAbbr: leader.teamAbbr,
        headshotUrl: playersById.get(leader.playerId)?.headshotUrl,
        ptsAvg: leader.ptsAvg,
        rebAvg: leader.rebAvg,
        astAvg: leader.astAvg,
        teamWins: leader.teamWins,
        teamLosses: leader.teamLosses,
        awardScore: leader.awardScore,
        isOfficial: true,
      };
    }

    // Immediate client fallback while /api/nba/awards finishes loading
    const maxTeamGp = Math.max(
      1,
      ...teams.map((t) => (t.wins || 0) + (t.losses || 0))
    );
    const minGpCutoff = Math.max(1, Math.floor(maxTeamGp * 0.5));
    const withGames = scopedPlayers.filter((p) => p.games.length > 0);
    const qualified = withGames.filter((p) => {
      const gp = p.gamesPlayed ?? p.games.length;
      const mpg = p.minutesAvg ?? mean(p.games.map((g) => g.minutes));
      return gp >= minGpCutoff && mpg >= 18;
    });
    const fallbackPool = qualified.length > 0 ? qualified : withGames;
    if (fallbackPool.length === 0) return null;

    let best: {
      player: PlayerSummary;
      score: number;
      ptsAvg: number;
      rebAvg: number;
      astAvg: number;
      wins: number;
      losses: number;
    } | null = null;

    for (const p of fallbackPool) {
      const team =
        teamsById.get(p.teamId) ||
        teams.find((t) => t.abbreviation === p.teamAbbr);
      const gmSc =
        p.gameScoreAvg ?? mean(p.games.map((g) => g.gameScore));
      const winPct = team?.winPct ?? 0.5;
      const score = gmSc * 2.4 + winPct * 25;
      if (!best || score > best.score) {
        best = {
          player: p,
          score,
          ptsAvg: p.ptsAvg ?? mean(p.games.map((g) => g.points)),
          rebAvg: p.rebAvg ?? mean(p.games.map((g) => g.rebounds)),
          astAvg: p.astAvg ?? mean(p.games.map((g) => g.assists)),
          wins: team?.wins ?? 0,
          losses: team?.losses ?? 0,
        };
      }
    }

    if (!best) return null;
    return {
      playerId: best.player.id,
      playerName: best.player.name,
      teamAbbr: best.player.teamAbbr,
      headshotUrl: best.player.headshotUrl,
      ptsAvg: round1(best.ptsAvg),
      rebAvg: round1(best.rebAvg),
      astAvg: round1(best.astAvg),
      teamWins: best.wins,
      teamLosses: best.losses,
      awardScore: round1(best.score),
      isOfficial: false,
    };
  }, [
    seasonAwardsData,
    onlyWatchlist,
    watchlistIds,
    unifiedActive,
    unifiedFilters,
    entityLookup,
    playersById,
    teams,
    teamsById,
    scopedPlayers,
  ]);

  // ── BLOCK 04 DATA: Equipos Destacados (2 Columns: Dominantes & En Bache) ──
  const { dominantTeams, slumpTeams } = useMemo(() => {
    const posSignalsByTeam = new Map<string, AnomalySignal>();
    const negSignalsByTeam = new Map<string, AnomalySignal>();
    for (const sig of scopedAnomalies) {
      if (sig.entityType !== 'team') continue;
      if (isAnomalyPositive(sig)) {
        if (!posSignalsByTeam.has(sig.entityId)) {
          posSignalsByTeam.set(sig.entityId, sig);
        }
      } else {
        if (!negSignalsByTeam.has(sig.entityId)) {
          negSignalsByTeam.set(sig.entityId, sig);
        }
      }
    }

    const mapped: FeaturedTeamRow[] = teams
      .filter((t) => {
        if (onlyWatchlist && !watchlistIds.has(`team:${t.id}`)) return false;
        if (unifiedActive && !matchesTeamUnifiedFilters(t, unifiedFilters)) {
          return false;
        }
        return t.games.length > 0;
      })
      .map((t) => {
        const slice = t.games.slice(0, Math.min(windowSize, t.games.length));
        const recWins = slice.filter((g) => g.result === 'W').length;
        const recDiff = round1(mean(slice.map((g) => g.differential)));
        const recNet = round1(mean(slice.map((g) => g.netRtg)));
        const isPosTeam = recNet >= 0;
        const matchingSig =
          (isPosTeam
            ? posSignalsByTeam.get(t.id)
            : negSignalsByTeam.get(t.id)) || null;

        let aspectLabel: string;
        let helpKey: string;
        let benchInfo: ResolvedStatBenchmark;

        if (matchingSig) {
          aspectLabel =
            experienceMode === 'simple'
              ? plainMetricName(matchingSig.metricKey, matchingSig.metricLabel)
              : matchingSig.categoryLabel;
          helpKey = matchingSig.metricKey;
          benchInfo = resolveSignalBenchmark(matchingSig, benchmarks);
        } else if (experienceMode === 'advanced') {
          aspectLabel =
            recNet >= 0
              ? 'Dominio Neto reciente (NetRtg)'
              : 'Bache Neto reciente (NetRtg)';
          helpKey = 'netRtg';
          benchInfo = resolveSignalBenchmark(
            { entityType: 'team', metricKey: 'netRtg', windowAvg: recNet },
            benchmarks
          );
        } else {
          aspectLabel =
            recDiff >= 0
              ? 'Margen de puntos reciente'
              : 'Desventaja de puntos reciente';
          helpKey = 'differential';
          benchInfo = resolveSignalBenchmark(
            {
              entityType: 'team',
              metricKey: 'differential',
              windowAvg: recDiff,
            },
            benchmarks
          );
        }

        return {
          team: t,
          recWins,
          recGames: slice.length,
          recDiff,
          recNet,
          aspectLabel,
          helpKey,
          benchInfo,
        };
      });

    const sortedDesc = [...mapped].sort(
      (a, b) => b.recNet - a.recNet || b.recDiff - a.recDiff
    );
    const sortedAsc = [...mapped].sort(
      (a, b) => a.recNet - b.recNet || a.recDiff - b.recDiff
    );

    const teamsCount = dailySummaryConfig.teamsPerColumn;
    const dominant = sortedDesc.slice(0, teamsCount);
    const domIds = new Set(dominant.map((d) => d.team.id));
    const slump = sortedAsc
      .filter((s) => !domIds.has(s.team.id))
      .slice(0, teamsCount);

    return {
      dominantTeams: dominant,
      slumpTeams: slump.length > 0 ? slump : sortedAsc.slice(0, teamsCount),
    };
  }, [
    teams,
    scopedAnomalies,
    windowSize,
    onlyWatchlist,
    watchlistIds,
    experienceMode,
    benchmarks,
    unifiedActive,
    unifiedFilters,
    dailySummaryConfig.teamsPerColumn,
  ]);

  const handleResetFilters = () => {
    setUnifiedFilters(DEFAULT_UNIFIED_FILTERS);
    setDeviationsDirection(dailySummaryConfig.defaultDirection);
    setStreaksDirection('balanced');
    setExtremesDirection('balanced');
    setStreakCategory('all');
    setBreakoutAxisFilter('all');
    setIncludeUnavailableForm(false);
  };

  // Context-aware PNG Export for Block 01
  const handleBuildBlock01Image = async () => {
    const { buildTableSnapshotBlob } = await import('../utils/exportImageCard');
    const dateSlug = new Date().toISOString().slice(0, 10);

    if (deviationsMode === 'form') {
      return buildTableSnapshotBlob({
        filename: `radarnba-estado-forma-${windowSize}pj-${dateSlug}.png`,
        categoryTag: 'RESUMEN DEL DÍA · ESTADO DE FORMA RECIENTE',
        title: `Índice de Estado de Forma (Últimos ${windowSize} PJ)`,
        subtitle:
          `${resolvedFormConfig.levelWeightPct}% Nivel NBA · ${resolvedFormConfig.surgeWeightPct}% Salto vs Media Propia · ${resolvedFormConfig.consistencyWeightPct}% Regularidad`,
        entityColumnLabel: 'JUGADOR',
        entityColumnWeight: 2.2,
        kpis: [
          {
            label: 'VENTANA ANALIZADA',
            value: `Últ. ${windowSize} PJ`,
            sublabel: `Corte ≥${Math.max(resolvedFormConfig.minMinutesFloor, minMinutes - 4)} MIN`,
            tone: 'accent',
          },
          {
            label: '#1 MÁS EN FORMA',
            value: formData.topPlayer ? formData.topPlayer.playerName : '—',
            sublabel: formData.topPlayer
              ? `${formData.topPlayer.formScore.toFixed(1)}/100 · ${formData.topPlayer.tierLabel}`
              : undefined,
            tone: 'positive',
          },
        ],
        columns: [
          { key: 'form', label: 'ÍNDICE FORMA', align: 'right', widthWeight: 1.1 },
          { key: 'level', label: 'NIVEL NBA', align: 'right', widthWeight: 1.0 },
          { key: 'surge', label: 'SALTO PROPIO', align: 'right', widthWeight: 1.15 },
          { key: 'cons', label: 'REGULARIDAD', align: 'left', widthWeight: 1.2 },
        ],
        rows: formRows.map((r, idx) => ({
          rank: idx + 1,
          teamAbbr: r.teamAbbr,
          entityName: r.playerName,
          entitySubtext: r.isUnavailable && r.unavailableReason
            ? `${r.unavailableReason} · ${r.statLineSummary}`
            : r.statLineSummary,
          cells: {
            form: {
              text: `${r.formScore.toFixed(1)}/100`,
              subtext: r.isUnavailable ? resolvedFormConfig.unavailableLabel : r.tierLabel,
              tone: r.isUnavailable
                ? 'negative'
                : r.formScore >= resolvedFormConfig.risingMin
                ? 'positive'
                : r.formScore < resolvedFormConfig.steadyMin
                ? 'negative'
                : 'accent',
            },
            level: {
              text: `${r.levelScore.toFixed(0)}/100`,
              subtext: `P${r.nbaPct}`,
            },
            surge: {
              text: `${r.surgeScore.toFixed(0)}/100`,
              subtext: `${formatSigned(r.gmScDelta, 1)} GmSc`,
              tone: r.gmScDelta >= 0 ? 'positive' : 'negative',
            },
            cons: {
              text: `${r.consistencyScore.toFixed(0)}/100`,
              subtext: `${r.positiveGamesCount}/${r.sampleGames} en nivel`,
            },
          },
        })),
        footerNote: `RadarNBA · Resumen del Día · Estado de Forma (Últimos ${windowSize} PJ)`,
      });
    }

    if (deviationsMode === 'vs_nba') {
      const meta =
        allowedVsNbaMetrics.find((m) => m.key === effectiveVsNbaMetric) ||
        VS_NBA_METRIC_OPTIONS[0];
      const isComp = meta.key === 'composite';
      return buildTableSnapshotBlob({
        filename: `radarnba-top15-vs-media-nba-${dateSlug}.png`,
        categoryTag: 'RESUMEN DEL DÍA · TOP 15 VS MEDIA NBA',
        title: `${meta.label} frente a la Media NBA (Últ. ${windowSize} PJ)`,
        subtitle:
          'Top 15 desviaciones positivas y negativas frente al estándar de la liga',
        entityColumnLabel: 'JUGADOR',
        entityColumnWeight: 2.2,
        kpis: [
          {
            label: 'VENTANA ACTIVA',
            value: `Últ. ${windowSize} PJ`,
            sublabel: `Corte ≥${Math.max(18, minMinutes - 2)} MIN`,
            tone: 'accent',
          },
          {
            label: 'SELECCIÓN',
            value: `${vsNbaRows.length} casos`,
            sublabel:
              deviationsDirection === 'balanced'
                ? 'Equilibrio + / −'
                : deviationsDirection === 'positive'
                ? 'Solo Positivas'
                : 'Solo Negativas',
            tone: 'positive',
          },
        ],
        columns: [
          {
            key: 'val',
            label: `ÚLT. ${windowSize} PJ`,
            align: 'right',
            widthWeight: 1.0,
          },
          {
            key: 'dist',
            label: 'VS MEDIA NBA',
            align: 'right',
            widthWeight: 1.15,
          },
          {
            key: 'pct',
            label: 'NIVEL LIGA',
            align: 'right',
            widthWeight: 1.05,
          },
          {
            key: 'ctx',
            label: 'CONTEXTO PROPIO',
            align: 'left',
            widthWeight: 1.35,
          },
        ],
        rows: vsNbaRows.map((r, idx) => ({
          rank: idx + 1,
          teamAbbr: r.teamAbbr,
          entityName: r.playerName,
          entitySubtext: r.statLineSummary,
          cells: {
            val: {
              text: isComp
                ? `${formatSigned(r.windowAvg, 2)}σ`
                : meta.signed
                ? formatSigned(r.windowAvg, meta.decimals)
                : `${r.windowAvg.toFixed(meta.decimals)}${
                    meta.unit === '%' ? '%' : ''
                  }`,
              tone: r.direction === 'positive' ? 'positive' : 'negative',
            },
            dist: {
              text: isComp
                ? `${formatSigned(r.zVsNba, 2)}σ`
                : `${formatSigned(r.absDiffVsNba, 1)} (NBA ${r.nbaMean.toFixed(
                    1
                  )})`,
              tone: r.direction === 'positive' ? 'positive' : 'negative',
            },
            pct: { text: `P${r.nbaPct} · ${r.tierLabel}`, tone: 'accent' },
            ctx: {
              text: r.stabilityLabel,
              tone:
                r.stabilityTone === 'surge'
                  ? 'positive'
                  : r.stabilityTone === 'slump'
                  ? 'negative'
                  : undefined,
            },
          },
        })),
        footerNote:
          'RadarNBA · Resumen del Día · Top 15 Desviaciones frente a la Media NBA',
      });
    }

    return buildTableSnapshotBlob({
      filename: `radarnba-top15-vs-media-propia-${dateSlug}.png`,
      categoryTag: 'RESUMEN DEL DÍA · TOP 15 VS MEDIA HABITUAL',
      title: `Top 15 Desviaciones frente a su Media (Últ. ${windowSize} PJ)`,
      subtitle:
        'Mayores irrupciones y bajones estadísticos respecto a la media habitual de temporada',
      entityColumnLabel: 'JUGADOR / EQUIPO',
      entityColumnWeight: 2.25,
      kpis: [
        {
          label: 'CASOS MOSTRADOS',
          value: `${vsSelfRows.length}`,
          sublabel: `De ${vsSelfTotalCount} señales`,
          tone: 'accent',
        },
        {
          label: 'EQUILIBRIO (+ / −)',
          value: `${vsSelfRows.filter((s) => isAnomalyPositive(s)).length} ▲ · ${
            vsSelfRows.filter((s) => !isAnomalyPositive(s)).length
          } ▼`,
          tone: 'positive',
        },
      ],
      columns: [
        { key: 'metric', label: 'ESTADÍSTICA', align: 'left', widthWeight: 1.5 },
        { key: 'base', label: 'HABITUAL', align: 'right', widthWeight: 0.95 },
        {
          key: 'win',
          label: `ÚLT. ${windowSize} PJ`,
          align: 'right',
          widthWeight: 1.0,
        },
        {
          key: 'delta',
          label: 'DIFERENCIA',
          align: 'right',
          widthWeight: 1.1,
        },
        { key: 'z', label: 'IMPACTO', align: 'right', widthWeight: 1.0 },
      ],
      rows: vsSelfRows.map((sig, idx) => {
        const pos = isAnomalyPositive(sig);
        return {
          rank: idx + 1,
          teamAbbr: sig.teamAbbr,
          entityName: sig.entityName,
          entitySubtext: sig.subtitle,
          cells: {
            metric: {
              text: plainMetricName(sig.metricKey, sig.metricLabel),
              tone: pos ? 'positive' : 'negative',
            },
            base: { text: `${sig.baselineAvg.toFixed(1)}${sig.unit || ''}` },
            win: {
              text: `${sig.windowAvg.toFixed(1)}${sig.unit || ''}`,
              tone: pos ? 'positive' : 'negative',
            },
            delta: {
              text: `${formatSigned(sig.pctDelta, 0)}%`,
              subtext: `${formatSigned(sig.absDelta, 1)}${sig.unit || ''}`,
              tone: pos ? 'positive' : 'negative',
            },
            z: {
              text: `${formatSigned(sig.zScore, 2)}σ`,
              subtext: describeZScoreHuman(sig.zScore, pos).label,
              tone: 'accent',
            },
          },
        };
      }),
      footerNote:
        'RadarNBA · Resumen del Día · Top 15 Desviaciones frente a la media habitual',
    });
  };

  const block01ExportDisabled =
    (deviationsMode === 'vs_self' && vsSelfRows.length === 0) ||
    (deviationsMode === 'vs_nba' && vsNbaRows.length === 0) ||
    (deviationsMode === 'form' && formRows.length === 0);

  // Reusable renderer for Block 04's two team columns (Dominantes | En Bache)
  const renderTeamColumn = (
    title: string,
    tone: 'positive' | 'negative',
    rows: FeaturedTeamRow[],
    sortKey: 'name' | 'recDiff' | 'vsNba' | null,
    sortAsc: boolean,
    onToggleSort: (k: 'name' | 'recDiff' | 'vsNba') => void
  ) => {
    const displayed = !sortKey
      ? rows
      : sortRows(
          rows,
          (item) => {
            switch (sortKey) {
              case 'name':
                return item.team.name;
              case 'recDiff':
                return item.recDiff;
              case 'vsNba':
                return evaluateVsLeague(
                  item.benchInfo.value,
                  item.benchInfo.benchmark
                ).pct;
            }
          },
          sortAsc
        );

    const isPositive = tone === 'positive';

    return (
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden flex flex-col">
        <div className="px-3.5 py-2.5 border-b border-[#1E293B] flex items-center justify-between gap-2 bg-[#0F172A]/60">
          <div
            className={`flex items-center gap-1.5 text-xs font-semibold truncate ${
              isPositive ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {isPositive ? (
              <TrendingUp className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <TrendingDown className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{title}</span>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
            Top {displayed.length} · Últ. {windowSize} PJ
          </span>
        </div>

        {displayed.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            No hay equipos disponibles con el filtro actual.
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="sm:hidden divide-y divide-[#1E293B]">
              {displayed.map(
                ({
                  team,
                  recWins,
                  recGames,
                  recDiff,
                  recNet,
                  aspectLabel,
                  benchInfo,
                }) => (
                  <div
                    key={team.id}
                    onClick={() => onInspectEntity('team', team.id)}
                    className="p-3 space-y-2 active:bg-[#182338] cursor-pointer transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <TeamLogo
                          abbr={team.abbreviation}
                          teamId={team.id}
                          logoUrl={team.logoUrl}
                          size="xs"
                          framed
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-100 truncate">
                            {team.name}{' '}
                            <span className="font-normal text-slate-400">
                              ({team.wins}-{team.losses})
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {aspectLabel}
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div
                          className={`text-xs font-semibold ${
                            recDiff >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {recWins}-{recGames - recWins} ({formatSigned(recDiff)})
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {experienceMode === 'advanced'
                            ? `NetRtg ${formatSigned(recNet)}`
                            : `Racha ${team.streakCode}`}
                        </div>
                      </div>
                    </div>
                    <NbaComparisonBar
                      value={benchInfo.value}
                      benchmark={benchInfo.benchmark}
                      compact
                      showValueLabel={benchInfo.showValueLabel}
                    />
                  </div>
                )
              )}
            </div>

            {/* Desktop Compact Table */}
            <StickyTableScrollContainer className="hidden sm:block flex-1">
              <table className="w-full text-left border-collapse">
                <thead className={STICKY_THEAD_CLASS}>
                  <tr className="text-xs text-slate-400">
                    <SortableTh
                      label="Franquicia"
                      active={sortKey === 'name'}
                      asc={sortAsc}
                      onSort={() => onToggleSort('name')}
                      align="left"
                      className="py-2 pl-3.5 pr-2 sticky-col-first"
                    />
                    <SortableTh
                      label={`Últ. ${windowSize} PJ`}
                      helpKey="differential"
                      active={sortKey === 'recDiff'}
                      asc={sortAsc}
                      onSort={() => onToggleSort('recDiff')}
                      align="right"
                      className="py-2 px-2.5"
                    />
                    <SortableTh
                      label="Vs Media NBA"
                      helpKey="vsLeagueBar"
                      active={sortKey === 'vsNba'}
                      asc={sortAsc}
                      onSort={() => onToggleSort('vsNba')}
                      align="left"
                      className="py-2 pl-2.5 pr-3.5 min-w-[175px]"
                    />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B] text-xs">
                  {displayed.map(
                    ({
                      team,
                      recWins,
                      recGames,
                      recDiff,
                      recNet,
                      aspectLabel,
                      benchInfo,
                    }) => (
                      <tr
                        key={team.id}
                        onClick={() => onInspectEntity('team', team.id)}
                        className="hover:bg-[#182338] cursor-pointer transition-colors"
                      >
                        <td
                          className="py-2.5 pl-3.5 pr-2 sticky-col-first"
                          onMouseEnter={(e) =>
                            showPreview(
                              {
                                type: 'team',
                                id: team.id,
                                name: team.name,
                                abbr: team.abbreviation,
                              },
                              e.currentTarget
                            )
                          }
                          onMouseLeave={hidePreview}
                        >
                          <div className="flex items-center gap-2">
                            <TeamLogo
                              abbr={team.abbreviation}
                              teamId={team.id}
                              logoUrl={team.logoUrl}
                              size="xs"
                              framed
                            />
                            <div className="min-w-0">
                              <div className="font-medium text-slate-100 whitespace-nowrap">
                                {team.name}{' '}
                                <span className="font-normal text-slate-400">
                                  ({team.wins}-{team.losses})
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-400 truncate max-w-[205px]">
                                {aspectLabel}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2">
                            {team.games.length >= 2 && (
                              <MiniSparkline
                                values={team.games
                                  .slice(0, Math.min(8, team.games.length))
                                  .reverse()
                                  .map((g) => g.differential)}
                                width={42}
                                height={14}
                                signedZero
                                positiveIsGood
                              />
                            )}
                            <div>
                              <div
                                className={`font-semibold ${
                                  recDiff >= 0
                                    ? 'text-emerald-400'
                                    : 'text-rose-400'
                                }`}
                              >
                                {recWins}-{recGames - recWins} (
                                {formatSigned(recDiff)})
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {experienceMode === 'advanced'
                                  ? `Net ${formatSigned(recNet)}`
                                  : `Racha ${team.streakCode}`}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 pl-2.5 pr-3.5">
                          <NbaComparisonBar
                            value={benchInfo.value}
                            benchmark={benchInfo.benchmark}
                            compact
                            showValueLabel={benchInfo.showValueLabel}
                          />
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </StickyTableScrollContainer>
          </>
        )}
      </div>
    );
  };

  const orderedKpiIds = useMemo(
    () => normalizeHomeKpiOrder(dailySummaryConfig.kpiOrder),
    [dailySummaryConfig.kpiOrder]
  );

  const kpiCardsById: Record<HomeKpiId, ReactNode> = {
    top_form_player: (
      <div
        key="top_form_player"
        onClick={() =>
          topFormHeadline
            ? onInspectEntity('player', topFormHeadline.playerId)
            : setDeviationsMode('form')
        }
        className="p-3.5 sm:p-4 hover:bg-[#182338] active:bg-[#182338] cursor-pointer transition-colors"
      >
        <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-400">
          <span className="truncate">Más en forma ({windowSize}P)</span>
          <MetricInfoTooltip helpKey="formIndex" />
        </div>
        <div className="mt-1.5 flex items-center gap-2.5 min-w-0">
          {topFormHeadline && (
            <PlayerAvatar
              playerId={topFormHeadline.playerId}
              name={topFormHeadline.playerName}
              headshotUrl={topFormHeadline.headshotUrl}
              teamAbbr={topFormHeadline.teamAbbr}
              showTeamBadge
              size="sm"
            />
          )}
          <div className="min-w-0">
            <p className="text-sm sm:text-base font-semibold text-slate-100 truncate leading-tight">
              {topFormHeadline ? topFormHeadline.playerName : '—'}
            </p>
            <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-emerald-400 truncate">
              {topFormHeadline
                ? `${topFormHeadline.formScore.toFixed(1)}/100 · ${
                    topFormHeadline.tierLabel
                  } · ${formatSigned(topFormHeadline.gmScDelta, 1)} GmSc`
                : 'Sin muestra suficiente'}
            </p>
          </div>
        </div>
      </div>
    ),

    top_positive_shift: (
      <div
        key="top_positive_shift"
        onClick={() =>
          radarPulse.topPositive
            ? onInspectEntity(
                radarPulse.topPositive.entityType,
                radarPulse.topPositive.entityId
              )
            : setDeviationsMode('vs_self')
        }
        className="p-3.5 sm:p-4 hover:bg-[#182338] active:bg-[#182338] cursor-pointer transition-colors"
      >
        <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-400">
          <span className="truncate">Mayor giro (+) vs su media</span>
          <MetricInfoTooltip helpKey="zScore" />
        </div>
        <div className="mt-1.5 flex items-center gap-2.5 min-w-0">
          {radarPulse.topPositive && (
            <EntityBadge
              entityType={radarPulse.topPositive.entityType}
              entityId={radarPulse.topPositive.entityId}
              name={radarPulse.topPositive.entityName}
              teamAbbr={radarPulse.topPositive.teamAbbr}
              headshotUrl={
                playersById.get(radarPulse.topPositive.entityId)?.headshotUrl
              }
              showTeamBadge
              size="sm"
            />
          )}
          <div className="min-w-0">
            <p className="text-sm sm:text-base font-semibold text-slate-100 truncate leading-tight">
              {radarPulse.topPositive
                ? radarPulse.topPositive.entityName
                : '—'}
            </p>
            <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-emerald-400 truncate">
              {radarPulse.topPositive
                ? `▲ ${formatSigned(radarPulse.topPositive.pctDelta, 0, '%')} ${
                    radarPulse.topPositive.metricLabel
                  } · ${formatSigned(radarPulse.topPositive.zScore, 1)}σ`
                : 'Sin repunte destacado'}
            </p>
          </div>
        </div>
      </div>
    ),

    top_negative_shift: (
      <div
        key="top_negative_shift"
        onClick={() =>
          radarPulse.topNegative
            ? onInspectEntity(
                radarPulse.topNegative.entityType,
                radarPulse.topNegative.entityId
              )
            : setDeviationsMode('vs_self')
        }
        className="p-3.5 sm:p-4 hover:bg-[#182338] active:bg-[#182338] cursor-pointer transition-colors"
      >
        <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-400">
          <span className="truncate">Mayor giro (-) vs su media</span>
          <MetricInfoTooltip helpKey="zScore" />
        </div>
        <div className="mt-1.5 flex items-center gap-2.5 min-w-0">
          {radarPulse.topNegative && (
            <EntityBadge
              entityType={radarPulse.topNegative.entityType}
              entityId={radarPulse.topNegative.entityId}
              name={radarPulse.topNegative.entityName}
              teamAbbr={radarPulse.topNegative.teamAbbr}
              headshotUrl={
                playersById.get(radarPulse.topNegative.entityId)?.headshotUrl
              }
              showTeamBadge
              size="sm"
            />
          )}
          <div className="min-w-0">
            <p className="text-sm sm:text-base font-semibold text-slate-100 truncate leading-tight">
              {radarPulse.topNegative
                ? radarPulse.topNegative.entityName
                : '—'}
            </p>
            <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-rose-400 truncate">
              {radarPulse.topNegative
                ? `▼ ${formatSigned(radarPulse.topNegative.pctDelta, 0, '%')} ${
                    radarPulse.topNegative.metricLabel
                  } · ${formatSigned(radarPulse.topNegative.zScore, 1)}σ`
                : 'Sin bache destacado'}
            </p>
          </div>
        </div>
      </div>
    ),

    top_streak: (
      <div
        key="top_streak"
        onClick={() =>
          radarPulse.topStreak &&
          onInspectEntity(
            radarPulse.topStreak.entityType,
            radarPulse.topStreak.entityId
          )
        }
        className={`p-3.5 sm:p-4 transition-colors ${
          radarPulse.topStreak
            ? 'hover:bg-[#182338] active:bg-[#182338] cursor-pointer'
            : ''
        }`}
      >
        <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-400">
          <span className="truncate">Mayor racha</span>
          <MetricInfoTooltip helpKey="consecutiveStreak" />
        </div>
        <div className="mt-1.5 flex items-center gap-2.5 min-w-0">
          {radarPulse.topStreak && (
            <EntityBadge
              entityType={radarPulse.topStreak.entityType}
              entityId={radarPulse.topStreak.entityId}
              name={radarPulse.topStreak.entityName}
              teamAbbr={radarPulse.topStreak.teamAbbr}
              headshotUrl={
                playersById.get(radarPulse.topStreak.entityId)?.headshotUrl
              }
              showTeamBadge
              size="sm"
            />
          )}
          <div className="min-w-0">
            <p className="text-sm sm:text-base font-semibold text-slate-100 truncate leading-tight">
              {radarPulse.topStreak ? radarPulse.topStreak.entityName : '—'}
            </p>
            <p
              className={`mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums truncate ${
                radarPulse.topStreak && !radarPulse.topStreak.isPositive
                  ? 'text-rose-400'
                  : 'text-orange-400'
              }`}
            >
              {radarPulse.topStreak
                ? `${radarPulse.topStreak.count} PJ · ${radarPulse.topStreak.thresholdLabel}`
                : 'Sin rachas activas'}
            </p>
          </div>
        </div>
      </div>
    ),

    top_form_team: (
      <div
        key="top_form_team"
        onClick={() =>
          topFormTeam && onInspectEntity('team', topFormTeam.team.id)
        }
        className={`p-3.5 sm:p-4 transition-colors ${
          topFormTeam
            ? 'hover:bg-[#182338] active:bg-[#182338] cursor-pointer'
            : ''
        }`}
      >
        <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-400">
          <span className="truncate">Equipo más en forma ({windowSize}P)</span>
          <MetricInfoTooltip helpKey="teamForm" />
        </div>
        <div className="mt-1.5 flex items-center gap-2.5 min-w-0">
          {topFormTeam && (
            <TeamLogo
              abbr={topFormTeam.team.abbreviation}
              teamId={topFormTeam.team.id}
              logoUrl={topFormTeam.team.logoUrl}
              size="sm"
              framed
              title={topFormTeam.team.name}
            />
          )}
          <div className="min-w-0">
            <p className="text-sm sm:text-base font-semibold text-slate-100 truncate leading-tight">
              {topFormTeam ? topFormTeam.team.name : '—'}
            </p>
            <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-emerald-400 truncate">
              {topFormTeam
                ? `${topFormTeam.recWins}-${topFormTeam.recLosses} (${Math.round(
                    topFormTeam.recWinPct * 100
                  )}%) · ${formatSigned(topFormTeam.recNet, 1)} NetRtg`
                : 'Sin datos de tramo'}
            </p>
          </div>
        </div>
      </div>
    ),

    radar_balance: (
      <div
        key="radar_balance"
        onClick={() => onNavigateSection('anomalies')}
        className="p-3.5 sm:p-4 hover:bg-[#182338] active:bg-[#182338] cursor-pointer transition-colors"
      >
        <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-400">
          <span className="truncate">Balance anomalía y rachas</span>
          <MetricInfoTooltip helpKey="pctDelta" />
        </div>
        <p className="mt-1.5 text-sm sm:text-base font-semibold font-mono tabular-nums text-slate-100 truncate leading-tight">
          <span className="text-emerald-400">▲ {radarPulse.posCount}</span>
          <span className="mx-1.5 text-slate-600">/</span>
          <span className="text-rose-400">▼ {radarPulse.negCount}</span>
        </p>
        <p className="mt-0.5 text-[11px] sm:text-xs text-slate-400 font-mono tabular-nums truncate">
          Rachas jugadores: {radarPulse.posStreakCount}▲ ·{' '}
          {radarPulse.negStreakCount}▼
        </p>
      </div>
    ),

    season_mvp: (
      <div
        key="season_mvp"
        onClick={() =>
          onOpenMvpAwards ? onOpenMvpAwards() : onNavigateSection('awards')
        }
        className="p-3.5 sm:p-4 hover:bg-[#182338] active:bg-[#182338] cursor-pointer transition-colors"
      >
        <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-400">
          <span className="truncate">MVP de la temporada</span>
          <MetricInfoTooltip helpKey="seasonMvp" />
        </div>
        <div className="mt-1.5 flex items-center gap-2.5 min-w-0">
          {seasonMvpHeadline && (
            <div
              onClick={(e) => {
                e.stopPropagation();
                onInspectEntity('player', seasonMvpHeadline.playerId);
              }}
              className="shrink-0"
              title={`Abrir ficha de ${seasonMvpHeadline.playerName}`}
            >
              <PlayerAvatar
                playerId={seasonMvpHeadline.playerId}
                name={seasonMvpHeadline.playerName}
                headshotUrl={seasonMvpHeadline.headshotUrl}
                teamAbbr={seasonMvpHeadline.teamAbbr}
                showTeamBadge
                size="sm"
              />
            </div>
          )}
          <div className="min-w-0">
            <p
              onClick={(e) => {
                if (!seasonMvpHeadline) return;
                e.stopPropagation();
                onInspectEntity('player', seasonMvpHeadline.playerId);
              }}
              className="text-sm sm:text-base font-semibold text-slate-100 truncate leading-tight hover:text-orange-300 transition-colors"
            >
              {seasonMvpHeadline ? seasonMvpHeadline.playerName : '—'}
            </p>
            <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-amber-300 truncate">
              {seasonMvpHeadline
                ? `${seasonMvpHeadline.ptsAvg.toFixed(1)}/${seasonMvpHeadline.rebAvg.toFixed(
                    1
                  )}/${seasonMvpHeadline.astAvg.toFixed(1)} · ${
                    seasonMvpHeadline.teamWins
                  }-${seasonMvpHeadline.teamLosses}${
                    seasonMvpHeadline.isOfficial
                      ? ` · ${seasonMvpHeadline.awardScore.toFixed(0)} MVP`
                      : ''
                  }`
                : 'Sin candidatos en filtro'}
            </p>
          </div>
        </div>
      </div>
    ),

    top_vs_nba: (
      <div
        key="top_vs_nba"
        onClick={() =>
          topVsNbaComposite
            ? onInspectEntity('player', topVsNbaComposite.playerId)
            : setDeviationsMode('vs_nba')
        }
        className="p-3.5 sm:p-4 hover:bg-[#182338] active:bg-[#182338] cursor-pointer transition-colors"
      >
        <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-400">
          <span className="truncate">Mayor impacto vs Media NBA</span>
          <MetricInfoTooltip helpKey="vsNbaComposite" />
        </div>
        <div className="mt-1.5 flex items-center gap-2.5 min-w-0">
          {topVsNbaComposite && (
            <PlayerAvatar
              playerId={topVsNbaComposite.playerId}
              name={topVsNbaComposite.playerName}
              headshotUrl={topVsNbaComposite.headshotUrl}
              teamAbbr={topVsNbaComposite.teamAbbr}
              showTeamBadge
              size="sm"
            />
          )}
          <div className="min-w-0">
            <p className="text-sm sm:text-base font-semibold text-slate-100 truncate leading-tight">
              {topVsNbaComposite ? topVsNbaComposite.playerName : '—'}
            </p>
            <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-sky-400 truncate">
              {topVsNbaComposite
                ? `${formatSigned(topVsNbaComposite.zVsNba, 2)}σ NBA · ${topVsNbaComposite.statLineSummary}`
                : 'Sin muestra suficiente'}
            </p>
          </div>
        </div>
      </div>
    ),
  };

  const showPulseBlock = homeLayoutMode === 'stacked' || activeHomeTab === 'pulse';
  const showStreaksBlock = homeLayoutMode === 'stacked' || activeHomeTab === 'streaks';
  const showExtremesBlock = homeLayoutMode === 'stacked' || activeHomeTab === 'extremes';
  const showTeamsBlock = homeLayoutMode === 'stacked' || activeHomeTab === 'teams';
  const showInjuriesBlock = homeLayoutMode === 'stacked' || activeHomeTab === 'injuries';

  const homeTabs: Array<{
    id: HomeBlockTabId;
    label: string;
    icon: typeof Activity;
    badge?: number;
  }> = [
    { id: 'pulse', label: 'Pulso y Forma', icon: Activity },
    {
      id: 'streaks',
      label: 'Rachas',
      icon: Flame,
      badge: playerStreaksPool.length > 0 ? playerStreaksPool.length : undefined,
    },
    { id: 'extremes', label: 'Extremos', icon: BarChart3 },
    { id: 'teams', label: 'Equipos', icon: Shield },
    {
      id: 'injuries',
      label: 'Lesiones',
      icon: HeartPulse,
      badge:
        injuriesData && injuriesData.summary.outOrIrCount > 0
          ? injuriesData.summary.outOrIrCount
          : undefined,
    },
  ];

  const isModularTabs = homeLayoutMode === 'tabs';
  const shouldFoldMobileKpis = isModularTabs && !showAllMobileKpis;

  return (
    <div className="space-y-6 sm:space-y-7">
      {/* TOP PULSE STRIP + UNIFIED FILTER BAR */}
      <div className="space-y-3">
        <div>
          <div
            className={`grid grid-cols-2 lg:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden [&>*]:border-[#1E293B] [&>*:nth-child(odd)]:border-r ${
              shouldFoldMobileKpis
                ? '[&>*:nth-child(-n+2)]:border-b'
                : '[&>*:nth-child(-n+6)]:border-b'
            } lg:[&>*]:border-r lg:[&>*:nth-child(4n)]:border-r-0 lg:[&>*:nth-child(-n+4)]:border-b lg:[&>*:nth-child(n+5)]:border-b-0`}
          >
            {orderedKpiIds.map((kpiId, idx) => (
              <div
                key={kpiId}
                className={
                  shouldFoldMobileKpis && idx >= 4 ? 'hidden lg:block' : 'block'
                }
              >
                {kpiCardsById[kpiId]}
              </div>
            ))}
          </div>
          {isModularTabs && orderedKpiIds.length > 4 && (
            <button
              type="button"
              onClick={() => setShowAllMobileKpis((prev) => !prev)}
              className="lg:hidden mt-1.5 w-full py-1.5 px-3 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#131C2E]/80 hover:bg-[#182338] border border-[#1E293B] text-[11px] font-medium text-slate-300 transition-colors"
            >
              {showAllMobileKpis ? (
                <>
                  <span>Ocultar indicadores extra</span>
                  <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                </>
              ) : (
                <>
                  <span>Ver {orderedKpiIds.length - 4} indicadores más</span>
                  <ChevronDown className="w-3.5 h-3.5 text-orange-400" />
                </>
              )}
            </button>
          )}
        </div>

        {/* MORNING & SCOUTING QUICK SHORTCUTS (only in modular tabs layout) */}
        {isModularTabs && quickShortcuts.length > 0 && (
          <div
            aria-label="Accesos directos matutinos y de scouting"
            className="flex sm:grid sm:grid-cols-3 lg:grid-cols-6 gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0"
          >
            {quickShortcuts.map((sc) => {
              const Icon = sc.icon;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => onNavigateSection(sc.id)}
                  className="min-w-[144px] sm:min-w-0 flex items-center gap-2.5 px-3 py-2 rounded-lg bg-[#131C2E] hover:bg-[#182338] active:bg-[#182338] border border-[#1E293B] hover:border-orange-500/35 text-left transition-colors shrink-0 sm:shrink group"
                >
                  <span
                    className={`w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 ${sc.accentCls}`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-slate-100 group-hover:text-orange-300 transition-colors truncate">
                      {sc.label}
                    </span>
                    <span className="block text-[10.5px] text-slate-400 truncate">
                      {sc.subtitle}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-start gap-2">
          <UnifiedEntityFilterBar
            filters={unifiedFilters}
            onChange={setUnifiedFilters}
            players={players}
            teams={teams}
            entityScope="mixed"
            className="flex-1 min-w-0"
          />

          {allowUserHomeLayoutSwitch && (
            <div
              role="group"
              aria-label="Formato de portada"
              className="inline-flex items-center self-end sm:self-auto p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg shrink-0"
            >
              <button
                type="button"
                onClick={() => handleSelectHomeLayoutMode('stacked')}
                aria-pressed={homeLayoutMode === 'stacked'}
                title="Vista completa (clásica): todos los bloques visibles"
                className={`min-h-[30px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                  homeLayoutMode === 'stacked'
                    ? 'bg-orange-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>Completa</span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectHomeLayoutMode('tabs')}
                aria-pressed={homeLayoutMode === 'tabs'}
                title="Portada modular organizada por pestañas"
                className={`min-h-[30px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                  homeLayoutMode === 'tabs'
                    ? 'bg-orange-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span>Pestañas</span>
              </button>
            </div>
          )}
        </div>

        {/* MODULAR BLOCK TABS (only shown when modular tabs mode is active) */}
        {isModularTabs && (
          <div
            role="tablist"
            aria-label="Bloques del Resumen del Día"
            className="flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar"
          >
            {homeTabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeHomeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveHomeTab(tab.id)}
                  className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-orange-500 text-slate-950 font-semibold shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                  {typeof tab.badge === 'number' && (
                    <span
                      className={`px-1.5 py-0.2 rounded font-mono text-[10px] tabular-nums ${
                        active
                          ? 'bg-slate-950/20 text-slate-950 font-bold'
                          : 'bg-[#0B1120] text-slate-400'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* BLOCK 00: Actualidad y Noticias NBA (Top editorial zone inside Pulso y Forma / Stacked) */}
      {showPulseBlock && dailySummaryConfig.showNewsBlock !== false && !isNewsHidden && (
        <HomeNewsDigestBlock
          newsData={newsData}
          newsLoading={newsLoading}
          teams={teams}
          watchlistIds={watchlistIds}
          onlyWatchlist={onlyWatchlist}
          activeTeamFilterAbbr={
            unifiedFilters.team && unifiedFilters.team !== 'all'
              ? unifiedFilters.team
              : null
          }
          limit={dailySummaryConfig.newsLimit ?? 5}
          windowHours={dailySummaryConfig.newsWindowHours ?? 72}
          newsHubConfig={newsHubConfig}
          onSelectNewsItem={onSelectNewsItem}
          onOpenNewsHub={() => onNavigateSection('news')}
        />
      )}

      {/* BLOCK 01: Top N Desviaciones Positivas y Negativas (Vs su Media Habitual | Vs Media NBA) */}
      {showPulseBlock && (
      <section className="space-y-3">
        <div className="space-y-2.5">
          {/* Row 1: Title + Info Tooltip cleanly on a single line */}
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono tabular-nums text-xs font-semibold text-orange-400 shrink-0">
              01.
            </span>
            <Activity className="w-4 h-4 text-orange-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-semibold text-slate-100 truncate">
              Top {dailySummaryConfig.deviationsLimit} Desviaciones Positivas y Negativas
            </h2>
            <span className="shrink-0">
              <MetricInfoTooltip
                helpKey={
                  deviationsMode === 'vs_self'
                    ? 'zScore'
                    : deviationsMode === 'vs_nba'
                    ? 'vsNbaComposite'
                    : 'formIndex'
                }
                align="left"
              />
            </span>
          </div>

          {/* Row 2: Selectors cleanly placed BELOW the title */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label="Referencia de comparación"
                className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={deviationsMode === 'form'}
                  onClick={() => setDeviationsMode('form')}
                  className={`min-h-[30px] inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    deviationsMode === 'form'
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  <Flame className="w-3.5 h-3.5 shrink-0" />
                  <span>Estado de Forma</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={deviationsMode === 'vs_self'}
                  onClick={() => setDeviationsMode('vs_self')}
                  className={`min-h-[30px] inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    deviationsMode === 'vs_self'
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  <Activity className="w-3.5 h-3.5 shrink-0" />
                  <span>Vs su Media Habitual</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={deviationsMode === 'vs_nba'}
                  onClick={() => setDeviationsMode('vs_nba')}
                  className={`min-h-[30px] inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    deviationsMode === 'vs_nba'
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                  <span>Vs Media NBA</span>
                </button>
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
                <span className="px-1.5 text-[11px] text-slate-400 hidden sm:inline whitespace-nowrap shrink-0">
                  Ventana:
                </span>
                {WINDOW_SIZE_PRESETS.map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => onChangeWindowSize(w)}
                    className={`min-h-[30px] px-2.5 py-1 text-xs font-mono tabular-nums rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      windowSize === w
                        ? 'bg-[#1E293B] text-orange-300 font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {w} PJ
                  </button>
                ))}
                <label className="inline-flex items-center gap-1 pl-1.5 pr-1 text-[11px] text-slate-400 whitespace-nowrap shrink-0 border-l border-[#1E293B]">
                  <span className="hidden md:inline">Pers.:</span>
                  <input
                    type="number"
                    min={1}
                    max={82}
                    value={customWindowInput}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setCustomWindowInput(raw);
                      if (raw.trim() === '') return;
                      const parsed = Number(raw);
                      if (!Number.isFinite(parsed)) return;
                      const clamped = Math.max(1, Math.min(82, Math.round(parsed)));
                      if (clamped !== windowSize) onChangeWindowSize(clamped);
                    }}
                    onBlur={() => commitCustomWindow(customWindowInput)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        commitCustomWindow(customWindowInput);
                        e.currentTarget.blur();
                      }
                    }}
                    aria-label="Ventana personalizada en partidos"
                    className="w-11 py-0.5 px-1 text-center text-xs font-mono tabular-nums bg-[#0B1120] border border-[#1E293B] rounded text-orange-300 font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                  />
                  <span className="font-mono">PJ</span>
                </label>
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg">
                <button
                  type="button"
                  onClick={() => setDeviationsDirection('balanced')}
                  className={`min-h-[30px] px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    deviationsDirection === 'balanced'
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  + y −
                </button>
                <button
                  type="button"
                  onClick={() => setDeviationsDirection('positive')}
                  className={`min-h-[30px] px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    deviationsDirection === 'positive'
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  ▲ Positivas
                </button>
                <button
                  type="button"
                  onClick={() => setDeviationsDirection('negative')}
                  className={`min-h-[30px] px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    deviationsDirection === 'negative'
                      ? 'bg-rose-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  ▼ Negativas
                </button>
              </div>
            </div>

            <ExportImageButton
              disabled={block01ExportDisabled}
              onBuildImage={handleBuildBlock01Image}
            />
          </div>
        </div>

        {deviationsMode === 'vs_self' ? (
          <HomeVsSelfTabPanel
            breakoutAxesSummary={breakoutAxesSummary}
            activeBreakoutAxis={breakoutAxisFilter}
            onChangeBreakoutAxis={setBreakoutAxisFilter}
            onOpenBreakoutAxisInRadar={onOpenBreakoutAxis}
            entityScope={vsSelfEntityScope}
            onChangeEntityScope={setVsSelfEntityScope}
            protagonistRows={vsSelfRows}
            totalScopedAnomalies={vsSelfTotalCount}
            windowSize={windowSize}
            experienceMode={experienceMode}
            playersById={playersById}
            teamsById={teamsById}
            benchmarks={benchmarks}
            watchlistIds={watchlistIds}
            onToggleWatchlist={onToggleWatchlist}
            onInspectEntity={onInspectEntity}
            onNavigateSection={onNavigateSection}
            onResetFilters={handleResetFilters}
          />
        ) : deviationsMode === 'vs_nba' ? (
          <HomeVsNbaTabPanel
            rows={vsNbaRows}
            vsNbaMetric={effectiveVsNbaMetric}
            onChangeVsNbaMetric={setVsNbaMetric}
            allowedMetrics={allowedVsNbaMetrics}
            windowSize={windowSize}
            minMinutes={minMinutes}
            experienceMode={experienceMode}
            watchlistIds={watchlistIds}
            onToggleWatchlist={onToggleWatchlist}
            onInspectEntity={onInspectEntity}
            onNavigateSection={onNavigateSection}
            onResetFilters={handleResetFilters}
          />
        ) : (
          <PlayerFormIndexTable
            rows={formRows}
            windowSize={windowSize}
            minMinutes={minMinutes}
            formConfig={resolvedFormConfig}
            experienceMode={experienceMode}
            watchlistIds={watchlistIds}
            onToggleWatchlist={onToggleWatchlist}
            onInspectEntity={onInspectEntity}
            onOpenInDuel={onOpenInDuel}
            onOpenTradeMachine={onOpenTradeMachine}
            onNavigateSection={onNavigateSection}
            onResetFilters={handleResetFilters}
            includeUnavailable={includeUnavailableForm}
            onToggleIncludeUnavailable={setIncludeUnavailableForm}
            excludedUnavailableCount={formData.excludedUnavailableCount}
          />
        )}
      </section>
      )}

      {/* BLOCK 02: Rachas Consecutivas Activas */}
      {showStreaksBlock && (
      <HomeStreaksSection
        streaksRows={activeStreakRows}
        totalScopedStreaks={playerStreaksPool.length}
        posStreakCount={radarPulse.posStreakCount}
        negStreakCount={radarPulse.negStreakCount}
        streakCategory={streakCategory}
        onChangeStreakCategory={setStreakCategory}
        directionFilter={streaksDirection}
        onChangeDirectionFilter={setStreaksDirection}
        playersById={playersById}
        benchmarks={benchmarks}
        watchlistIds={watchlistIds}
        onToggleWatchlist={onToggleWatchlist}
        onInspectEntity={onInspectEntity}
        onNavigateSection={onNavigateSection}
        onResetFilters={handleResetFilters}
      />
      )}

      {/* BLOCK 03: Extremos Absolutos Recientes (con indicadores avanzados ampliados) */}
      {showExtremesBlock && (
      <HomeAbsoluteExtremesSection
        absoluteMetric={effectiveAbsoluteMetric}
        onChangeAbsoluteMetric={setAbsoluteMetric}
        allowedAbsoluteMetrics={allowedAbsoluteMetrics}
        topLeaders={absoluteExtremes.topLeaders}
        bottomFloors={absoluteExtremes.bottomFloors}
        directionFilter={extremesDirection}
        onChangeDirectionFilter={setExtremesDirection}
        windowSize={windowSize}
        minMinutes={minMinutes}
        watchlistIds={watchlistIds}
        onToggleWatchlist={onToggleWatchlist}
        onInspectEntity={onInspectEntity}
      />
      )}

      {/* BLOCK 04: Equipos Destacados en dos columnas (Dominantes | En Bache) */}
      {showTeamsBlock && (
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono tabular-nums text-xs font-semibold text-orange-400 shrink-0">
              04.
            </span>
            <Shield className="w-4 h-4 text-orange-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-semibold text-slate-100 truncate">
              Equipos Destacados (Últimos {windowSize} PJ)
            </h2>
            <MetricInfoTooltip
              helpKey={experienceMode === 'advanced' ? 'netRtg' : 'differential'}
              align="left"
            />
          </div>

          <button
            type="button"
            onClick={() => onNavigateSection('teams')}
            className="inline-flex items-center gap-1 text-xs font-medium text-orange-400 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0"
          >
            <span>Ver 30 equipos</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-stretch">
          {renderTeamColumn(
            '▲ Equipos Dominantes',
            'positive',
            dominantTeams,
            domSortKey,
            domSortAsc,
            toggleDomSort
          )}
          {renderTeamColumn(
            '▼ Equipos en Bache',
            'negative',
            slumpTeams,
            slumpSortKey,
            slumpSortAsc,
            toggleSlumpSort
          )}
        </div>
      </section>
      )}

      {/* BLOCK 05: Parte de Lesiones e Impacto en Rotaciones */}
      {showInjuriesBlock && (
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono tabular-nums text-xs font-semibold text-orange-400 shrink-0">
              05.
            </span>
            <HeartPulse className="w-4 h-4 text-rose-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-semibold text-slate-100 truncate">
              Parte de Lesiones e Impacto en Rotaciones
            </h2>
            {injuriesData && injuriesData.summary.totalReported > 0 && (
              <span className="hidden sm:inline text-xs text-slate-400 font-mono tabular-nums whitespace-nowrap">
                · {injuriesData.summary.outOrIrCount} Out/IR ·{' '}
                {injuriesData.summary.doubtfulCount +
                  injuriesData.summary.questionableOrDtdCount}{' '}
                dudas · {injuriesData.summary.totalVacatedMinutes.toFixed(0)}m
                vacantes
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigateSection('injuries')}
            className="inline-flex items-center gap-1 text-xs font-medium text-orange-400 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0"
          >
            <span>Ver parte completo</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
          {injuriesData && injuriesData.summary.totalReported > 0 ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
              {/* Left: Teams most affected */}
              <div className="min-w-0">
                <div className="px-3.5 py-2.5 border-b border-[#1E293B] flex items-center justify-between gap-2 bg-[#0F172A]/60">
                  <span className="text-xs font-semibold text-slate-200 truncate">
                    Equipos más condicionados (minutos y puntos vacantes)
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
                    Top{' '}
                    {Math.min(
                      dailySummaryConfig.injuriesPerColumn,
                      injuriesData.teams.length
                    )}{' '}
                    equipos
                  </span>
                </div>
                <div className="divide-y divide-[#1E293B]/80">
                  {injuriesData.teams
                    .slice(0, dailySummaryConfig.injuriesPerColumn)
                    .map((t) => (
                    <button
                      key={t.teamAbbr}
                      type="button"
                      onClick={() => onInspectEntity('team', t.teamId)}
                      className="w-full px-3.5 py-2.5 hover:bg-[#182338] active:bg-[#182338] transition-colors flex items-center justify-between gap-3 text-left"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <TeamLogo
                          abbr={t.teamAbbr}
                          teamId={t.teamId}
                          logoUrl={t.logoUrl}
                          size="sm"
                          framed
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-100 truncate">
                            {t.teamName}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {t.injuries
                              .slice(0, 3)
                              .map((i) => `${i.name} (${i.shortTag})`)
                              .join(' · ')}
                            {t.injuries.length > 3
                              ? ` +${t.injuries.length - 3}`
                              : ''}
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums text-xs shrink-0 whitespace-nowrap">
                        <div className="text-rose-400 font-semibold">
                          -{t.vacatedMinutes.toFixed(0)} MIN
                        </div>
                        <div className="text-[11px] text-slate-400">
                          -{t.vacatedPoints.toFixed(0)} PTS
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Right: Projected Rotation Beneficiaries */}
              <div className="min-w-0">
                <div className="px-3.5 py-2.5 border-b border-[#1E293B] flex items-center justify-between gap-2 bg-[#0F172A]/60">
                  <span className="text-xs font-semibold text-slate-200 truncate">
                    Beneficiarios proyectados en rotación (+MIN / +PTS)
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
                    Top{' '}
                    {Math.min(
                      dailySummaryConfig.injuriesPerColumn,
                      injuriesData.topBeneficiaries.length
                    )}{' '}
                    jugadores
                  </span>
                </div>
                <div className="divide-y divide-[#1E293B]/80">
                  {injuriesData.topBeneficiaries
                    .slice(0, dailySummaryConfig.injuriesPerColumn)
                    .map((b) => (
                    <button
                      key={`${b.teamAbbr}:${b.playerId}`}
                      type="button"
                      onClick={() => onInspectEntity('player', b.playerId)}
                      className="w-full px-3.5 py-2.5 hover:bg-[#182338] active:bg-[#182338] transition-colors flex items-center justify-between gap-3 text-left"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <PlayerAvatar
                          playerId={b.playerId}
                          name={b.name}
                          headshotUrl={b.headshotUrl}
                          teamAbbr={b.teamAbbr}
                          showTeamBadge
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-100 truncate">
                            {b.name}{' '}
                            <span className="text-xs font-normal text-slate-400">
                              · {b.teamAbbr}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {b.roleShiftLabel}
                            {b.triggeredBy[0]
                              ? ` · por ${b.triggeredBy[0].name}`
                              : ''}
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums text-xs shrink-0 whitespace-nowrap">
                        <div className="text-emerald-400 font-semibold">
                          +{b.projectedMinDelta.toFixed(1)} MIN
                        </div>
                        <div className="text-[11px] text-sky-300 font-medium">
                          +{b.projectedPtsDelta.toFixed(1)} PTS
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="py-8 px-6 text-center space-y-2">
              <p className="text-xs text-slate-400">
                Sin bajas relevantes registradas en este momento.
              </p>
              <button
                type="button"
                onClick={() => onNavigateSection('injuries')}
                className="text-xs font-semibold text-orange-400 hover:text-orange-300 transition-colors"
              >
                Consultar enfermería oficial
              </button>
            </div>
          )}
        </div>
      </section>
      )}
    </div>
  );
}
