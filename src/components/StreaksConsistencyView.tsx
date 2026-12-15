import { Suspense, lazy, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useTableVirtualizer } from '../hooks/useTableVirtualizer';
import {
  ChevronDown,
  LineChart,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Star,
  Users,
} from 'lucide-react';
import {
  WINDOW_SIZE_PRESETS,
  type ConsistencyEntry,
  type ExperienceMode,
  type PlayerGameLog,
  type PlayerSummary,
  type StreakEntry,
  type TeamSummary,
  type TrendBreakoutAlert,
  type TrendBreakoutAxis,
  type WindowSize,
} from '../types/nba';
import {
  formatShortDate,
  formatSigned,
  mean,
  normalizeSearchText,
} from '../utils/analytics';
import {
  evalThresholdOp,
  formatMetricNumber,
  getOperatorSymbol,
  isRulePositive,
  resolveAutoStreakPreload,
  STREAK_METRIC_GROUPS,
  STREAK_METRIC_OPTIONS,
} from '../utils/streakMetricsCatalog';
import type {
  StreakChartPreloadMetricRule,
  StreakChartPreloadRequest,
  ThresholdOperator,
} from '../utils/streakMetricsCatalog';
import {
  STICKY_THEAD_CLASS,
  compareSortValues,
  type SortPrimitive,
} from '../utils/tableSort';
import { MetricInfoTooltip, SortableTh } from './MetricUiHelpers';
import { EntityBadge, PlayerAvatar } from './NbaVisuals';
import { ExportImageButton } from './ExportImageButton';
import { buildTableSnapshotBlob } from '../utils/exportImageCard';
import { UnifiedEntityFilterBar } from './UnifiedEntityFilterBar';
import { StickyTableScrollContainer } from './StickyTableScrollContainer';
import { useHoverPreview } from '../context/HoverPreviewContext';
import {
  DEFAULT_UNIFIED_FILTERS,
  buildEntityLookupContext,
  hasActiveUnifiedFilters,
  matchesEntityUnifiedFilters,
  matchesPlayerUnifiedFilters,
  type UnifiedTableFiltersState,
} from '../utils/entityFilters';
import { useExperienceMetrics } from '../context/ExperienceMetricsContext';
import { useResolvedSubmenus } from '../context/SidebarMenuConfigContext';

const PlayerStreakHistoryChart = lazy(() =>
  import('./PlayerStreakHistoryChart').then((m) => ({
    default: m.PlayerStreakHistoryChart,
  }))
);

interface StreaksConsistencyViewProps {
  players: PlayerSummary[];
  teams?: TeamSummary[];
  players2027?: PlayerSummary[];
  players2026?: PlayerSummary[];
  streaks: StreakEntry[];
  consistencyRows: ConsistencyEntry[];
  trendBreakouts: TrendBreakoutAlert[];
  windowSize: WindowSize;
  onChangeWindowSize: (w: WindowSize) => void;
  experienceMode: ExperienceMode;
  watchlistIds: Set<string>;
  onlyWatchlist: boolean;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  minStreakGames: number;
  allPlayersLoaded?: boolean;
  loadingAllPlayers?: boolean;
  totalLeaguePlayersAvailable?: number;
  onLoadAllPlayers?: () => void;
}

type SubTab = 'streaks' | 'consistency' | 'history';
type StreakEvalMode = 'custom' | 'auto';
type StreakSpanMode = 'active' | 'best';
type CustomStreakSort =
  | 'watched'
  | 'playerName'
  | 'recentSeries'
  | 'count'
  | 'streakAvg'
  | 'windowAvg'
  | 'currentSeasonAvg'
  | 'prevSeasonAvg'
  | 'lastGameVal';
type AutoStreakSort =
  | 'watched'
  | 'entityName'
  | 'thresholdLabel'
  | 'count'
  | 'windowAvgDuringStreak'
  | 'windowDeltaVsSeason'
  | 'currentSeasonAvg'
  | 'prevSeasonAvg'
  | 'lastGameDate';
type ConsistencySort =
  | 'watched'
  | 'entityName'
  | 'profileLabel'
  | 'consistencyScore'
  | 'ptsAvg'
  | 'ptsWindowDelta'
  | 'ptsStdDev'
  | 'floorCeiling'
  | 'hitRate20Pts';



const QUICK_RATIO_CHIPS = [
  'points',
  'rebounds',
  'dreb',
  'assists',
  'fg3m',
  'turnovers',
  'astTo',
  'pra',
  'tsPct',
  'fg3Pct',
  'stocks',
  'gameScore',
];

const BREAKOUT_STREAK_PRESETS: Array<{
  id: string;
  label: string;
  metricId: string;
  operator: ThresholdOperator;
  threshold: number;
  isPositive: boolean;
}> = [
  {
    id: 'ext_3pm',
    label: '▲ Triples (≥3 3PM)',
    metricId: 'fg3m',
    operator: 'gte',
    threshold: 3,
    isPositive: true,
  },
  {
    id: 'ext_hot',
    label: '▲ Puntería 3P (≥42%)',
    metricId: 'fg3Pct',
    operator: 'gte',
    threshold: 42,
    isPositive: true,
  },
  {
    id: 'ext_cold',
    label: '▼ Sequía 3P (≤25%)',
    metricId: 'fg3Pct',
    operator: 'lte',
    threshold: 25,
    isPositive: false,
  },
  {
    id: 'role_min',
    label: '▲ Minutos (≥34 MIN)',
    metricId: 'minutes',
    operator: 'gte',
    threshold: 34,
    isPositive: true,
  },
  {
    id: 'role_usg',
    label: '▲ Uso (≥28% USG)',
    metricId: 'usgEst',
    operator: 'gte',
    threshold: 28,
    isPositive: true,
  },
  {
    id: 'eff_hot',
    label: '▲ Eficiencia (TS% >62%)',
    metricId: 'tsPct',
    operator: 'gt',
    threshold: 62,
    isPositive: true,
  },
  {
    id: 'eff_cold',
    label: '▼ Bache Tiro (TS% ≤46%)',
    metricId: 'tsPct',
    operator: 'lte',
    threshold: 46,
    isPositive: false,
  },
];



const AUTO_METRIC_HELP_KEY_MAP = new Map(
  STREAK_METRIC_OPTIONS.map((m) => [m.id, m.helpKey])
);

function resolveAutoStreakHelpKey(st: StreakEntry): string {
  if (st.ruleMetricId) {
    const direct = AUTO_METRIC_HELP_KEY_MAP.get(st.ruleMetricId);
    if (direct) return direct;
  }
  const lbl = `${st.metricLabel} ${st.thresholdLabel}`.toLowerCase();
  if (lbl.includes('pérdidas') || lbl.includes('to')) return 'toRatio';
  if (lbl.includes('faltas')) return 'consecutiveStreak';
  if (lbl.includes('plus/minus') || lbl.includes('±')) return 'consecutiveStreak';
  if (lbl.includes('tiro de campo') || lbl.includes('tc')) return 'tsPct';
  if (lbl.includes('pts+reb')) return 'prCombo';
  if (lbl.includes('pts+ast')) return 'paCombo';
  if (lbl.includes('pra')) return 'pra';
  if (lbl.includes('3p') || lbl.includes('triples')) return 'fg3Pct';
  if (lbl.includes('usg') || lbl.includes('uso')) return 'usgPct';
  if (lbl.includes('min')) return 'minBase';
  if (lbl.includes('ts')) return 'tsPct';
  if (lbl.includes('gmsc') || lbl.includes('game score')) return 'gmSc';
  if (lbl.includes('net rating')) return 'netRtg';
  if (lbl.includes('puntos') || lbl.includes('pts')) return 'ptsBase';
  if (lbl.includes('rebotes') || lbl.includes('reb')) return 'rebBase';
  if (lbl.includes('asistencias') || lbl.includes('ast')) return 'astBase';
  if (lbl.includes('victorias') || lbl.includes('derrotas')) return 'streakCurrent';
  return 'consecutiveStreak';
}

function humanThresholdLabel(st: StreakEntry, mode: ExperienceMode): string {
  if (mode === 'advanced') return st.thresholdLabel;
  if (st.thresholdLabel.includes('≤10 PTS') || st.thresholdLabel.includes('≤12 PTS')) {
    return 'Desplome anotador en rotación';
  }
  if (st.thresholdLabel.includes('0 Triples anotados')) {
    return 'Sequía total de triples (0 3PM)';
  }
  if (st.thresholdLabel.includes('Sequía <25%') || st.thresholdLabel.includes('Sequía en triples')) {
    return 'Mala puntería exterior (<25% 3P)';
  }
  if (st.thresholdLabel.includes('Menos de 46% TS') || st.thresholdLabel.includes('Desafinado total')) {
    return 'Mala puntería seguida (<46% TS)';
  }
  if (st.thresholdLabel.includes('Bache en TL')) {
    return 'Fallos graves desde la personal (<50% TL)';
  }
  if (st.thresholdLabel.includes('4+ Pérdidas') || st.thresholdLabel.includes('Sangría grave')) {
    return 'Sangría grave de pérdidas (4+ TO)';
  }
  if (st.thresholdLabel.includes('3+ Pérdidas') || st.thresholdLabel.includes('Sangría de pérdidas')) {
    return 'Sangría de pérdidas continuada (3+ TO)';
  }
  if (st.thresholdLabel.includes('Castigo arbitral')) {
    return 'Problemas de faltas reincidentes';
  }
  if (st.thresholdLabel.includes('Hundimiento')) {
    return 'Impacto muy negativo en pista (diferencial bajo)';
  }
  if (st.thresholdLabel.includes('Bache en TC')) {
    return 'Bache en tiro de campo (<38% TC)';
  }
  return st.thresholdLabel;
}

const CURRENT_SEASON_COLUMN_HELP = {
  title: 'Temporada actual (2026-27)',
  simpleDesc:
    'Promedio habitual del jugador o equipo únicamente en los partidos disputados durante la campaña actual 2026-27.',
  calculation:
    'Media en partidos 2026-27 (ponderada por volumen real de tiros en 3P% y TS%)',
  benchmarkText:
    'Permite comprobar si la racha supera su nivel real de este curso sin mezclar el año anterior.',
};

const PREV_SEASON_COLUMN_HELP = {
  title: 'Temporada pasada (2025-26)',
  simpleDesc:
    'Promedio registrado a lo largo de la campaña anterior completa 2025-26.',
  calculation:
    'Media en partidos 2025-26 (muestra — en rookies o jugadores sin partidos en 2025-26)',
  benchmarkText:
    'Referencia estructural de largo plazo para distinguir saltos reales frente a su nivel del curso pasado.',
};

interface CustomEvaluatedRow {
  playerId: string;
  playerName: string;
  teamAbbr: string;
  position: string;
  gamesPlayed: number;
  count: number;
  streakAvg: number;
  windowAvg: number;
  seasonAvg: number;
  currentSeasonAvg: number | null;
  prevSeasonAvg: number | null;
  recentSequence: number[];
  lastGameVal: number;
  lastGameDate: string;
  lastOpponent: string;
  lastIsHome: boolean;
}

export function StreaksConsistencyView({
  players,
  teams = [],
  players2027,
  players2026,
  streaks,
  consistencyRows,
  trendBreakouts,
  windowSize,
  onChangeWindowSize,
  experienceMode,
  watchlistIds,
  onlyWatchlist,
  onToggleWatchlist,
  onInspectEntity,
  minStreakGames,
  allPlayersLoaded = false,
  loadingAllPlayers = false,
  totalLeaguePlayersAvailable = 0,
  onLoadAllPlayers,
}: StreaksConsistencyViewProps) {
  const { isMetricAllowed } = useExperienceMetrics();
  const { showPreview, hidePreview } = useHoverPreview();

  const allowedMetricOptions = useMemo(() => {
    const filtered = STREAK_METRIC_OPTIONS.filter((m) => isMetricAllowed(m.id));
    return filtered.length > 0 ? filtered : [STREAK_METRIC_OPTIONS[0]];
  }, [isMetricAllowed]);

  const allowedStreaks = useMemo(
    () => streaks.filter((s) => isMetricAllowed(s.ruleMetricId ?? s.id)),
    [streaks, isMetricAllowed]
  );

  const allowedBreakoutPresets = useMemo(
    () => BREAKOUT_STREAK_PRESETS.filter((p) => isMetricAllowed(p.metricId)),
    [isMetricAllowed]
  );

  const allowedQuickChips = useMemo(
    () => QUICK_RATIO_CHIPS.filter((id) => isMetricAllowed(id)),
    [isMetricAllowed]
  );

  const baseStreakTabs = useMemo(
    () => [
      { id: 'streaks' as const, label: 'Rachas seguidas' },
      {
        id: 'consistency' as const,
        label:
          experienceMode === 'simple'
            ? 'Más regulares'
            : 'Índice consistencia',
      },
      { id: 'history' as const, label: 'Historial de rachas' },
    ],
    [experienceMode]
  );
  const resolvedSubmenus = useResolvedSubmenus('streaks', baseStreakTabs);
  const [subTab, setSubTab] = useState<SubTab>(
    () => resolvedSubmenus.defaultTabId
  );

  useEffect(() => {
    if (!resolvedSubmenus.visibleItems.some((tab) => tab.id === subTab)) {
      setSubTab(resolvedSubmenus.defaultTabId);
    }
  }, [resolvedSubmenus, subTab]);
  const [streakEvalMode, setStreakEvalMode] =
    useState<StreakEvalMode>('auto');
  const [streakSpanMode, setStreakSpanMode] = useState<StreakSpanMode>('active');
  const [useSecondaryCondition, setUseSecondaryCondition] = useState<boolean>(false);
  const [secondaryMetricId, setSecondaryMetricId] = useState<string>('rebounds');
  const [secondaryOperator, setSecondaryOperator] = useState<ThresholdOperator>('gte');
  const [secondaryThresholdValue, setSecondaryThresholdValue] = useState<number>(8);

  const [selectedMetricId, setSelectedMetricId] = useState<string>(() =>
    experienceMode === 'simple' ? 'points' : 'tsPct'
  );
  const [operator, setOperator] = useState<ThresholdOperator>(() =>
    experienceMode === 'simple' ? 'gte' : 'gt'
  );
  const [thresholdValue, setThresholdValue] = useState<number>(() =>
    experienceMode === 'simple' ? 20 : 60
  );
  const [minConsecutive, setMinConsecutive] = useState<number>(() =>
    Math.max(1, Math.min(15, minStreakGames))
  );
  const [customSort, setCustomSort] = useState<CustomStreakSort>('count');
  const [customAsc, setCustomAsc] = useState<boolean>(false);
  const [autoSort, setAutoSort] = useState<AutoStreakSort>('count');
  const [autoAsc, setAutoAsc] = useState<boolean>(false);

  const [streakFilter, setStreakFilter] = useState<'all' | 'player' | 'team'>(
    'all'
  );
  const [autoAxisFilter, setAutoAxisFilter] = useState<
    'all' | TrendBreakoutAxis | 'counting'
  >('all');
  const [autoSignFilter, setAutoSignFilter] = useState<
    'all' | 'positive' | 'negative'
  >('all');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [unifiedFilters, setUnifiedFilters] = useState<UnifiedTableFiltersState>(
    DEFAULT_UNIFIED_FILTERS
  );
  const [consSort, setConsSort] = useState<ConsistencySort>('consistencyScore');
  const [consAsc, setConsAsc] = useState(false);
  const [customScrollTop, setCustomScrollTop] = useState<number>(0);
  const [mobileCustomScrollTop, setMobileCustomScrollTop] = useState<number>(0);
  const [mobileSlidersOpen, setMobileSlidersOpen] = useState<boolean>(false);
  const [historyPlayerId, setHistoryPlayerId] = useState<string | null>(null);
  const [showInlineHistoryChart, setShowInlineHistoryChart] =
    useState<boolean>(false);
  const [chartPreloadRequest, setChartPreloadRequest] =
    useState<StreakChartPreloadRequest | null>(null);
  const chartSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!allowedMetricOptions.some((m) => m.id === selectedMetricId)) {
      const fallback = allowedMetricOptions[0];
      setSelectedMetricId(fallback.id);
      setThresholdValue(fallback.defaultThreshold);
      if (fallback.defaultOperator) setOperator(fallback.defaultOperator);
    }
    if (!allowedMetricOptions.some((m) => m.id === secondaryMetricId)) {
      const fallback2 = allowedMetricOptions[1] ?? allowedMetricOptions[0];
      setSecondaryMetricId(fallback2.id);
      setSecondaryThresholdValue(fallback2.defaultThreshold);
      if (fallback2.defaultOperator) setSecondaryOperator(fallback2.defaultOperator);
    }
  }, [allowedMetricOptions, selectedMetricId, secondaryMetricId]);

  const hasEfficiencyAutoStreaks = useMemo(
    () => allowedStreaks.some((s) => s.breakoutAxis === 'efficiency'),
    [allowedStreaks]
  );

  useEffect(() => {
    if (autoAxisFilter === 'efficiency' && !hasEfficiencyAutoStreaks) {
      setAutoAxisFilter('all');
    }
  }, [autoAxisFilter, hasEfficiencyAutoStreaks]);

  const activeMetric = useMemo(
    () =>
      allowedMetricOptions.find((m) => m.id === selectedMetricId) ||
      allowedMetricOptions[0],
    [allowedMetricOptions, selectedMetricId]
  );

  const secondaryMetric = useMemo(
    () =>
      allowedMetricOptions.find((m) => m.id === secondaryMetricId) ||
      allowedMetricOptions[0],
    [allowedMetricOptions, secondaryMetricId]
  );

  const openPlayerChartWithRules = (
    playerId: string,
    metrics: StreakChartPreloadMetricRule[]
  ) => {
    setHistoryPlayerId(playerId);
    setChartPreloadRequest({
      nonce: Date.now() + Math.random(),
      playerId,
      metrics,
    });
    setShowInlineHistoryChart(true);
    requestAnimationFrame(() => {
      chartSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    });
  };

  const buildCustomRowPreloadRules = (): StreakChartPreloadMetricRule[] => {
    const rules: StreakChartPreloadMetricRule[] = [
      {
        metricId: activeMetric.id,
        operator,
        threshold: thresholdValue,
        isPositive: isRulePositive(activeMetric, operator),
      },
    ];
    if (useSecondaryCondition && secondaryMetric.id !== activeMetric.id) {
      rules.push({
        metricId: secondaryMetric.id,
        operator: secondaryOperator,
        threshold: secondaryThresholdValue,
        isPositive: isRulePositive(secondaryMetric, secondaryOperator),
      });
    }
    return rules;
  };

  const handleSelectMetric = (metricId: string) => {
    const found = STREAK_METRIC_OPTIONS.find((m) => m.id === metricId);
    setSelectedMetricId(metricId);
    if (found) {
      setThresholdValue(found.defaultThreshold);
      if (found.defaultOperator) {
        setOperator(found.defaultOperator);
      }
    }
  };

  const handleSelectSecondaryMetric = (metricId: string) => {
    const found = STREAK_METRIC_OPTIONS.find((m) => m.id === metricId);
    setSecondaryMetricId(metricId);
    if (found) {
      setSecondaryThresholdValue(found.defaultThreshold);
      if (found.defaultOperator) {
        setSecondaryOperator(found.defaultOperator);
      }
    }
  };

  const checkGamePasses = (g: PlayerGameLog): boolean => {
    const pQualifies = activeMetric.qualifies ? activeMetric.qualifies(g) : true;
    if (!pQualifies) return false;
    const pVal = activeMetric.getValue(g);
    const pPasses = evalThresholdOp(pVal, operator, thresholdValue);
    if (!pPasses) return false;

    if (useSecondaryCondition) {
      const sQualifies = secondaryMetric.qualifies ? secondaryMetric.qualifies(g) : true;
      if (!sQualifies) return false;
      const sVal = secondaryMetric.getValue(g);
      const sPasses = evalThresholdOp(
        sVal,
        secondaryOperator,
        secondaryThresholdValue
      );
      if (!sPasses) return false;
    }

    return true;
  };

  const players2027ById = useMemo(() => {
    const map = new Map<string, PlayerGameLog[]>();
    if (players2027) {
      for (const p of players2027) map.set(p.id, p.games);
    }
    return map;
  }, [players2027]);

  const players2026ById = useMemo(() => {
    const map = new Map<string, PlayerGameLog[]>();
    if (players2026) {
      for (const p of players2026) map.set(p.id, p.games);
    }
    return map;
  }, [players2026]);

  const entityLookup = useMemo(
    () => buildEntityLookupContext(players, teams),
    [players, teams]
  );
  const unifiedActive = hasActiveUnifiedFilters(unifiedFilters, 'mixed');

  // Real-time evaluation of consecutive games with active vs best historical span and parlay support
  const customEvaluatedRows = useMemo<CustomEvaluatedRow[]>(() => {
    if (streakEvalMode !== 'custom') return [];
    const q = normalizeSearchText(deferredQuery);
    const out: CustomEvaluatedRow[] = [];

    for (const player of players) {
      if (player.games.length === 0) continue;
      const p27CheckGames =
        players2027ById.get(player.id) ??
        player.games.filter((g) => g.seasonLabel === '2026-27');
      if (p27CheckGames.length === 0) continue;

      const wKey = `player:${player.id}`;
      if (onlyWatchlist && !watchlistIds.has(wKey)) continue;
      if (
        unifiedActive &&
        !matchesPlayerUnifiedFilters(player, unifiedFilters, entityLookup)
      ) {
        continue;
      }
      if (q) {
        const hay = normalizeSearchText(
          `${player.name} ${player.teamAbbr} ${player.teamName} ${player.position}`
        );
        if (!hay.includes(q)) continue;
      }

      let count = 0;
      const streakVals: number[] = [];

      if (streakSpanMode === 'active') {
        for (const g of player.games) {
          if (checkGamePasses(g)) {
            count += 1;
            streakVals.push(activeMetric.getValue(g));
          } else {
            break;
          }
        }
      } else {
        let bestSub: number[] = [];
        let currentSub: number[] = [];
        for (const g of player.games) {
          if (checkGamePasses(g)) {
            currentSub.push(activeMetric.getValue(g));
          } else {
            if (currentSub.length > bestSub.length) {
              bestSub = [...currentSub];
            }
            currentSub = [];
          }
        }
        if (currentSub.length > bestSub.length) {
          bestSub = [...currentSub];
        }
        count = bestSub.length;
        streakVals.push(...bestSub);
      }

      if (count < minConsecutive) continue;

      const evalQualifiedMean = (arr: PlayerGameLog[]): number | null => {
        if (arr.length === 0) return null;
        const qual = activeMetric.qualifies ? arr.filter(activeMetric.qualifies) : arr;
        const target = qual.length > 0 ? qual : arr;
        return target.length > 0 ? mean(target.map((g) => activeMetric.getValue(g))) : null;
      };

      const p27Games =
        players2027ById.get(player.id) ??
        player.games.filter((g) => g.seasonLabel === '2026-27');
      const p26Games =
        players2026ById.get(player.id) ??
        player.games.filter((g) => g.seasonLabel === '2025-26');

      const currentSeasonAvg = evalQualifiedMean(p27Games);
      const prevSeasonAvg = evalQualifiedMean(p26Games);
      const fallbackSeasonAvg = evalQualifiedMean(player.games) ?? 0;
      const refSeasonAvg = currentSeasonAvg ?? prevSeasonAvg ?? fallbackSeasonAvg;

      const winSliceRaw = player.games.slice(
        0,
        Math.min(windowSize, player.games.length)
      );
      const winAvgVal = evalQualifiedMean(winSliceRaw) ?? 0;

      const latest = player.games[0];
      out.push({
        playerId: player.id,
        playerName: player.name,
        teamAbbr: latest.teamAbbr || player.teamAbbr,
        position: player.position || '—',
        gamesPlayed: player.games.length,
        count,
        streakAvg: mean(streakVals),
        windowAvg: winAvgVal,
        seasonAvg: refSeasonAvg,
        currentSeasonAvg,
        prevSeasonAvg,
        recentSequence: streakVals.slice(0, 6),
        lastGameVal: streakVals[0] ?? activeMetric.getValue(latest),
        lastGameDate: latest.date,
        lastOpponent: latest.opponentAbbr,
        lastIsHome: latest.isHome,
      });
    }

    out.sort((a, b) => {
      const resolveCustomVal = (r: (typeof out)[number]): SortPrimitive => {
        switch (customSort) {
          case 'watched':
            return watchlistIds.has(`player:${r.playerId}`) ? 1 : 0;
          case 'playerName':
            return r.playerName;
          case 'recentSeries':
            return r.recentSequence[0] ?? r.streakAvg;
          case 'lastGameVal':
            return r.lastGameVal;
          case 'count':
          case 'streakAvg':
          case 'windowAvg':
          case 'currentSeasonAvg':
          case 'prevSeasonAvg':
            return r[customSort];
          default:
            return r.count;
        }
      };
      const cmp = compareSortValues(
        resolveCustomVal(a),
        resolveCustomVal(b),
        customAsc
      );
      if (cmp !== 0) return cmp;
      if (b.count !== a.count) return b.count - a.count;
      return b.streakAvg - a.streakAvg;
    });

    return out;
  }, [
    streakEvalMode,
    players,
    players2027ById,
    players2026ById,
    onlyWatchlist,
    watchlistIds,
    deferredQuery,
    activeMetric,
    secondaryMetric,
    operator,
    thresholdValue,
    secondaryOperator,
    secondaryThresholdValue,
    useSecondaryCondition,
    streakSpanMode,
    minConsecutive,
    windowSize,
    customSort,
    customAsc,
    unifiedActive,
    unifiedFilters,
    entityLookup,
  ]);

  const breakoutsByPlayerId = useMemo(() => {
    const map = new Map<string, TrendBreakoutAlert>();
    for (const b of trendBreakouts) {
      if (!map.has(b.playerId)) {
        map.set(b.playerId, b);
      }
    }
    return map;
  }, [trendBreakouts]);

  const CUSTOM_ROW_HEIGHT = 58;
  const VISIBLE_CONTAINER_HEIGHT = 600;
  const customStartIndex = Math.max(0, Math.floor(customScrollTop / CUSTOM_ROW_HEIGHT) - 5);
  const customVisibleCount = Math.ceil(VISIBLE_CONTAINER_HEIGHT / CUSTOM_ROW_HEIGHT) + 10;
  const customEndIndex = Math.min(customEvaluatedRows.length, customStartIndex + customVisibleCount);
  const customTopSpacerHeight = customStartIndex * CUSTOM_ROW_HEIGHT;
  const customBottomSpacerHeight = Math.max(0, (customEvaluatedRows.length - customEndIndex) * CUSTOM_ROW_HEIGHT);
  const customVisibleRows = useMemo(
    () => customEvaluatedRows.slice(customStartIndex, customEndIndex),
    [customEvaluatedRows, customStartIndex, customEndIndex]
  );

  const MOBILE_CUSTOM_HEIGHT = 122;
  const MOBILE_VISIBLE_HEIGHT = 540;
  const mobileCustomStart = Math.max(
    0,
    Math.floor(mobileCustomScrollTop / MOBILE_CUSTOM_HEIGHT) - 4
  );
  const mobileCustomCount =
    Math.ceil(MOBILE_VISIBLE_HEIGHT / MOBILE_CUSTOM_HEIGHT) + 8;
  const mobileCustomEnd = Math.min(
    customEvaluatedRows.length,
    mobileCustomStart + mobileCustomCount
  );
  const mobileCustomTopSpacer = mobileCustomStart * MOBILE_CUSTOM_HEIGHT;
  const mobileCustomBottomSpacer = Math.max(
    0,
    (customEvaluatedRows.length - mobileCustomEnd) * MOBILE_CUSTOM_HEIGHT
  );
  const mobileCustomVisibleRows = useMemo(
    () => customEvaluatedRows.slice(mobileCustomStart, mobileCustomEnd),
    [customEvaluatedRows, mobileCustomStart, mobileCustomEnd]
  );

  const filteredStreaks = useMemo(() => {
    const q = normalizeSearchText(deferredQuery);
    return allowedStreaks
      .filter((s) => {
        const wKey = `${s.entityType}:${s.entityId}`;
        if (onlyWatchlist && !watchlistIds.has(wKey)) return false;
        if (streakFilter !== 'all' && s.entityType !== streakFilter) return false;
        if (autoSignFilter === 'positive' && !s.isPositive) return false;
        if (autoSignFilter === 'negative' && s.isPositive) return false;
        if (autoAxisFilter !== 'all') {
          if (autoAxisFilter === 'counting') {
            if (s.breakoutAxis) return false;
          } else if (s.breakoutAxis !== autoAxisFilter) {
            return false;
          }
        }
        if (
          unifiedActive &&
          !matchesEntityUnifiedFilters(s, unifiedFilters, entityLookup)
        ) {
          return false;
        }
        if (q) {
          const hay = normalizeSearchText(
            `${s.entityName} ${s.teamAbbr} ${s.thresholdLabel} ${s.metricLabel}`
          );
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const resolveAutoVal = (st: StreakEntry): SortPrimitive => {
          switch (autoSort) {
            case 'watched':
              return watchlistIds.has(`${st.entityType}:${st.entityId}`) ? 1 : 0;
            case 'entityName':
              return st.entityName;
            case 'thresholdLabel':
              return `${st.metricLabel} ${st.thresholdLabel}`;
            case 'lastGameDate':
              return st.lastGameDate || '';
            case 'windowDeltaVsSeason':
              return st.windowDeltaVsSeason ?? 0;
            case 'currentSeasonAvg':
              return st.currentSeasonAvg !== undefined
                ? st.currentSeasonAvg
                : st.seasonBaseline;
            case 'prevSeasonAvg':
              return st.prevSeasonAvg !== undefined ? st.prevSeasonAvg : null;
            case 'count':
            case 'windowAvgDuringStreak':
              return st[autoSort];
            default:
              return st.count;
          }
        };

        const cmp = compareSortValues(
          resolveAutoVal(a),
          resolveAutoVal(b),
          autoAsc
        );
        if (cmp !== 0) return cmp;
        if (b.count !== a.count) return b.count - a.count;
        return b.windowAvgDuringStreak - a.windowAvgDuringStreak;
      });
  }, [
    allowedStreaks,
    watchlistIds,
    onlyWatchlist,
    streakFilter,
    autoSignFilter,
    autoAxisFilter,
    deferredQuery,
    autoSort,
    autoAsc,
    unifiedActive,
    unifiedFilters,
    entityLookup,
  ]);

  const filteredConsistency = useMemo(() => {
    if (subTab !== 'consistency') return [];
    const q = normalizeSearchText(deferredQuery);
    return consistencyRows
      .filter((r) => {
        const wKey = `player:${r.entityId}`;
        if (onlyWatchlist && !watchlistIds.has(wKey)) return false;
        if (
          unifiedActive &&
          !matchesPlayerUnifiedFilters(
            { id: r.entityId, teamAbbr: r.teamAbbr },
            unifiedFilters,
            entityLookup
          )
        ) {
          return false;
        }
        if (q) {
          const brk = breakoutsByPlayerId.get(r.entityId);
          const hay = normalizeSearchText(
            `${r.entityName} ${r.teamAbbr} ${r.profileLabel} ${brk?.badgeLabel || ''} ${brk?.axisLabel || ''}`
          );
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const resolveConsVal = (r: ConsistencyEntry): SortPrimitive => {
          switch (consSort) {
            case 'watched':
              return watchlistIds.has(`player:${r.entityId}`) ? 1 : 0;
            case 'entityName':
              return r.entityName;
            case 'profileLabel':
              return r.profileLabel;
            case 'ptsWindowDelta':
              return r.ptsWindowDelta ?? 0;
            case 'floorCeiling':
              return r.ptsCeiling;
            case 'consistencyScore':
            case 'ptsAvg':
            case 'ptsStdDev':
            case 'hitRate20Pts':
              return r[consSort];
            default:
              return r.consistencyScore;
          }
        };
        const cmp = compareSortValues(
          resolveConsVal(a),
          resolveConsVal(b),
          consAsc
        );
        return cmp !== 0 ? cmp : b.consistencyScore - a.consistencyScore;
      });
  }, [
    subTab,
    consistencyRows,
    watchlistIds,
    onlyWatchlist,
    breakoutsByPlayerId,
    deferredQuery,
    consSort,
    consAsc,
    unifiedActive,
    unifiedFilters,
    entityLookup,
  ]);

  // Fase 10B-2: Virtualización 60 FPS para tablas desktop de Rachas Automáticas y Consistencia
  const autoStreaksScrollRef = useRef<HTMLDivElement | null>(null);
  const autoStreaksTbodyRef = useRef<HTMLTableSectionElement | null>(null);
  const autoStreaksVirtual = useTableVirtualizer({
    itemCount: filteredStreaks.length,
    estimateRowHeight: 58,
    overscan: 10,
    threshold: 45,
    enabled: subTab === 'streaks' && streakEvalMode === 'auto',
    scrollContainerRef: autoStreaksScrollRef,
    tbodyRef: autoStreaksTbodyRef,
    resetKey: `${streakFilter}|${autoSignFilter}|${autoAxisFilter}|${autoSort}|${autoAsc}|${deferredQuery}|${filteredStreaks.length}|${windowSize}`,
  });
  const autoVisibleStreaks = useMemo(
    () =>
      filteredStreaks.slice(
        autoStreaksVirtual.startIndex,
        autoStreaksVirtual.endIndex
      ),
    [filteredStreaks, autoStreaksVirtual.startIndex, autoStreaksVirtual.endIndex]
  );

  const consistencyScrollRef = useRef<HTMLDivElement | null>(null);
  const consistencyTbodyRef = useRef<HTMLTableSectionElement | null>(null);
  const consistencyColCount = experienceMode === 'advanced' ? 9 : 8;
  const consistencyVirtual = useTableVirtualizer({
    itemCount: filteredConsistency.length,
    estimateRowHeight: 58,
    overscan: 10,
    threshold: 45,
    enabled: subTab === 'consistency',
    scrollContainerRef: consistencyScrollRef,
    tbodyRef: consistencyTbodyRef,
    resetKey: `${consSort}|${consAsc}|${deferredQuery}|${filteredConsistency.length}|${windowSize}|${experienceMode}`,
  });
  const consistencyVisibleRows = useMemo(
    () =>
      filteredConsistency.slice(
        consistencyVirtual.startIndex,
        consistencyVirtual.endIndex
      ),
    [filteredConsistency, consistencyVirtual.startIndex, consistencyVirtual.endIndex]
  );

  const topCustomRow = customEvaluatedRows[0];
  const topStreak = streaks[0];
  const mostConsistent = consistencyRows[0];

  const handleBuildStreakSnapshot = async () => {
    const dateSlug = new Date().toISOString().slice(0, 10);
    if (subTab === 'consistency') {
      const topRows = filteredConsistency.slice(0, 20);
      const filename = `radarnba-consistencia-${dateSlug}.png`;
      return buildTableSnapshotBlob({
        filename,
        categoryTag: 'RACHAS Y CONSISTENCIA · REGULARIDAD',
        title: 'Ranking de Consistencia y Suelo Anotador NBA',
        subtitle: `${filteredConsistency.length} jugadores evaluados · Ventana Últ. ${windowSize} PJ`,
        entityColumnLabel: 'JUGADOR',
        entityColumnWeight: 2.3,
        kpis: [
          {
            label: 'JUGADORES FILTRADOS',
            value: `${filteredConsistency.length}`,
            sublabel: query.trim() ? `Filtro: "${query.trim()}"` : 'Rotación activa',
          },
          {
            label: 'MÁS REGULAR',
            value: mostConsistent ? mostConsistent.entityName : '—',
            sublabel: mostConsistent
              ? `${mostConsistent.consistencyScore}/100 · ${mostConsistent.teamAbbr}`
              : undefined,
            tone: 'positive',
          },
          {
            label: 'VENTANA RECIENTE',
            value: `Últ. ${windowSize} PJ`,
            sublabel: 'Comparativa frente a media',
            tone: 'accent',
          },
        ],
        columns: [
          { key: 'score', label: 'FIABILIDAD', align: 'right', widthWeight: 1.05 },
          { key: 'profile', label: 'PERFIL', align: 'left', widthWeight: 1.45 },
          { key: 'ptsAvg', label: 'MEDIA PTS', align: 'right', widthWeight: 0.95 },
          { key: 'ptsWin', label: `ÚLT. ${windowSize} PJ`, align: 'right', widthWeight: 1.05 },
          { key: 'range', label: 'SUELO – TECHO', align: 'right', widthWeight: 1.2 },
          { key: 'hit20', label: '20+ PTS', align: 'right', widthWeight: 0.9 },
        ],
        rows: topRows.map((r, idx) => ({
          rank: idx + 1,
          teamAbbr: r.teamAbbr,
          entityName: r.entityName,
          entitySubtext: `${r.position} · ${r.gamesPlayed} PJ · ${r.minutesAvg.toFixed(1)} MIN`,
          cells: {
            score: {
              text: `${r.consistencyScore}/100`,
              tone:
                r.consistencyScore >= 75
                  ? 'positive'
                  : r.consistencyScore >= 55
                  ? 'accent'
                  : 'warning',
            },
            profile: { text: r.profileLabel, subtext: `±${r.ptsStdDev.toFixed(1)} PTS` },
            ptsAvg: { text: r.ptsAvg.toFixed(1) },
            ptsWin: {
              text: (r.ptsWindowAvg ?? r.ptsAvg).toFixed(1),
              subtext:
                r.ptsWindowDelta !== undefined
                  ? `${formatSigned(r.ptsWindowDelta, 1)} vs temp`
                  : undefined,
              tone:
                (r.ptsWindowDelta ?? 0) >= 1.5
                  ? 'positive'
                  : (r.ptsWindowDelta ?? 0) <= -1.5
                  ? 'negative'
                  : 'neutral',
            },
            range: { text: `${r.ptsFloor} – ${r.ptsCeiling}` },
            hit20: { text: `${Math.round(r.hitRate20Pts)}%` },
          },
        })),
        footerNote: `Mostrando top ${topRows.length} de ${filteredConsistency.length} jugadores ordenados según tabla activa`,
      });
    }

    if (streakEvalMode === 'custom') {
      const topRows = customEvaluatedRows.slice(0, 20);
      const opSym = getOperatorSymbol(operator);
      const condLabel = `${activeMetric.shortLabel} ${opSym} ${formatMetricNumber(
        thresholdValue,
        activeMetric.decimals,
        activeMetric.unit
      )}`;
      const secondaryLabel = useSecondaryCondition
        ? ` + ${secondaryMetric.shortLabel} ${getOperatorSymbol(
            secondaryOperator
          )} ${formatMetricNumber(
            secondaryThresholdValue,
            secondaryMetric.decimals,
            secondaryMetric.unit
          )}`
        : '';
      const filename = `radarnba-rachas-${activeMetric.id}-${dateSlug}.png`;
      return buildTableSnapshotBlob({
        filename,
        categoryTag: 'BUSCADOR DE RACHAS A MEDIDA',
        title: `Rachas Activas: ${condLabel}${secondaryLabel}`,
        subtitle: `Mínimo ${minConsecutive} PJ seguidos · ${
          streakSpanMode === 'best'
            ? 'Mejor racha del tramo'
            : 'Racha activa vigente'
        }`,
        entityColumnLabel: 'JUGADOR',
        entityColumnWeight: 2.25,
        kpis: [
          {
            label: 'RACHAS ACTIVAS',
            value: `${customEvaluatedRows.length}`,
            sublabel: `≥ ${minConsecutive} PJ consecutivos`,
            tone: 'accent',
          },
          {
            label: 'LÍDER ACTUAL',
            value: topCustomRow ? topCustomRow.playerName : '—',
            sublabel: topCustomRow
              ? `${topCustomRow.count} PJ seguidos (${topCustomRow.teamAbbr})`
              : undefined,
            tone: 'positive',
          },
          {
            label: 'CONDICIÓN EVALUADA',
            value: condLabel,
            sublabel: secondaryLabel ? secondaryLabel.slice(3) : activeMetric.group,
          },
        ],
        columns: [
          { key: 'count', label: 'RACHA', align: 'right', widthWeight: 0.9 },
          { key: 'streakAvg', label: 'MEDIA RACHA', align: 'right', widthWeight: 1.1 },
          { key: 'winAvg', label: `ÚLT. ${windowSize} PJ`, align: 'right', widthWeight: 1.05 },
          { key: 'currAvg', label: 'TEMP. 26-27', align: 'right', widthWeight: 1.05 },
          { key: 'prevAvg', label: 'TEMP. 25-26', align: 'right', widthWeight: 1.05 },
          { key: 'last', label: 'ÚLTIMO PJ', align: 'right', widthWeight: 1.15 },
        ],
        rows: topRows.map((r, idx) => ({
          rank: idx + 1,
          teamAbbr: r.teamAbbr,
          entityName: r.playerName,
          entitySubtext: `${r.position} · ${r.gamesPlayed} PJ`,
          cells: {
            count: { text: `${r.count} PJ`, tone: 'accent' },
            streakAvg: {
              text: formatMetricNumber(
                r.streakAvg,
                activeMetric.decimals,
                activeMetric.unit
              ),
              tone: isRulePositive(activeMetric, operator) ? 'positive' : 'negative',
            },
            winAvg: {
              text: formatMetricNumber(
                r.windowAvg,
                activeMetric.decimals,
                activeMetric.unit
              ),
            },
            currAvg: {
              text:
                r.currentSeasonAvg !== null
                  ? formatMetricNumber(
                      r.currentSeasonAvg,
                      activeMetric.decimals,
                      activeMetric.unit
                    )
                  : '—',
            },
            prevAvg: {
              text:
                r.prevSeasonAvg !== null
                  ? formatMetricNumber(
                      r.prevSeasonAvg,
                      activeMetric.decimals,
                      activeMetric.unit
                    )
                  : '—',
              tone: 'muted',
            },
            last: {
              text: formatMetricNumber(
                r.lastGameVal,
                activeMetric.decimals,
                activeMetric.unit
              ),
              subtext: `${r.lastIsHome ? 'vs' : '@'} ${r.lastOpponent} (${formatShortDate(
                r.lastGameDate
              )})`,
            },
          },
        })),
        footerNote: `Mostrando top ${topRows.length} de ${customEvaluatedRows.length} rachas activas`,
      });
    }

    const topRows = filteredStreaks.slice(0, 20);
    const filename = `radarnba-rachas-activas-${dateSlug}.png`;
    return buildTableSnapshotBlob({
      filename,
      categoryTag: 'RACHAS Y CONSISTENCIA · RACHAS ACTIVAS',
      title: `Rachas Estadísticas Activas NBA (≥ ${minStreakGames} PJ)`,
      subtitle: `${filteredStreaks.length} rachas detectadas · Ventana de referencia Últ. ${windowSize} PJ`,
      entityColumnLabel: 'JUGADOR / EQUIPO',
      entityColumnWeight: 2.2,
      kpis: [
        {
          label: 'RACHAS VISIBLES',
          value: `${filteredStreaks.length}`,
          sublabel: `Umbral ≥ ${minStreakGames} PJ`,
          tone: 'accent',
        },
        {
          label: 'MAYOR RACHA',
          value: filteredStreaks[0] ? `${filteredStreaks[0].count} PJ` : '—',
          sublabel: filteredStreaks[0]
            ? `${filteredStreaks[0].entityName} (${filteredStreaks[0].thresholdLabel})`
            : undefined,
          tone: 'positive',
        },
        {
          label: 'FILTRO DE SIGNO',
          value:
            autoSignFilter === 'positive'
              ? 'En racha (+)'
              : autoSignFilter === 'negative'
              ? 'Bache (-)'
              : 'Positivas + Baches',
        },
      ],
      columns: [
        { key: 'cond', label: 'CONDICIÓN / HITO', align: 'left', widthWeight: 1.75 },
        { key: 'count', label: 'RACHA', align: 'right', widthWeight: 0.85 },
        { key: 'inStreak', label: 'EN RACHA', align: 'right', widthWeight: 1.05 },
        { key: 'season', label: 'MEDIA 26-27', align: 'right', widthWeight: 1.05 },
        { key: 'delta', label: 'DESV. TEMP.', align: 'right', widthWeight: 1.05 },
      ],
      rows: topRows.map((s, idx) => {
        const currAvg =
          s.currentSeasonAvg !== undefined && s.currentSeasonAvg !== null
            ? s.currentSeasonAvg
            : s.seasonBaseline;
        const delta = s.windowAvgDuringStreak - currAvg;
        return {
          rank: idx + 1,
          teamAbbr: s.teamAbbr,
          entityName: s.entityName,
          entitySubtext: s.subtitle,
          cells: {
            cond: {
              text: s.thresholdLabel,
              subtext: s.metricLabel,
              tone: s.isPositive ? 'positive' : 'negative',
            },
            count: { text: `${s.count} PJ`, tone: 'accent' },
            inStreak: {
              text: `${s.windowAvgDuringStreak.toFixed(1)}${s.unit}`,
              tone: s.isPositive ? 'positive' : 'negative',
            },
            season: { text: `${currAvg.toFixed(1)}${s.unit}` },
            delta: {
              text: `${formatSigned(delta, 1)}${s.unit}`,
              tone: s.isPositive ? 'positive' : 'negative',
            },
          },
        };
      }),
      footerNote: `Mostrando top ${topRows.length} de ${filteredStreaks.length} rachas activas`,
    });
  };
  const mostVolatile =
    consistencyRows.length > 0
      ? consistencyRows[consistencyRows.length - 1]
      : undefined;

  const toggleCustomSort = (field: CustomStreakSort) => {
    setCustomScrollTop(0);
    if (customSort === field) {
      setCustomAsc((prev) => !prev);
    } else {
      setCustomSort(field);
      setCustomAsc(field === 'playerName');
    }
  };

  const toggleAutoSort = (field: AutoStreakSort) => {
    if (autoSort === field) {
      setAutoAsc((prev) => !prev);
    } else {
      setAutoSort(field);
      setAutoAsc(field === 'entityName' || field === 'thresholdLabel');
    }
  };

  const toggleConsSort = (field: ConsistencySort) => {
    if (consSort === field) {
      setConsAsc((prev) => !prev);
    } else {
      setConsSort(field);
      setConsAsc(
        field === 'ptsStdDev' ||
          field === 'entityName' ||
          field === 'profileLabel'
      );
    }
  };

  const operatorSymbol = getOperatorSymbol(operator);
  const secondaryOperatorSymbol = getOperatorSymbol(secondaryOperator);
  const formattedThreshold = formatMetricNumber(
    thresholdValue,
    activeMetric.step < 1 ? (activeMetric.step < 0.1 ? 2 : 1) : 0,
    activeMetric.unit
  );
  const isUpperDirection = operator === 'gt' || operator === 'gte';
  const conditionToneClass = activeMetric.lowerIsBetter
    ? isUpperDirection
      ? 'text-rose-400'
      : 'text-emerald-400'
    : isUpperDirection
    ? 'text-emerald-400'
    : 'text-amber-400';
  const activeGroupMeta =
    STREAK_METRIC_GROUPS.find((g) => g.id === activeMetric.group) ||
    STREAK_METRIC_GROUPS[0];

  return (
    <div className="space-y-5">
      {/* Row 1: Homogeneous 4-Column Summary Strip with (i) tooltips */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg overflow-hidden [&>*:nth-child(odd)]:border-r [&>*:nth-child(odd)]:border-[#1E293B] [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(-n+2)]:border-[#1E293B] lg:[&>*]:border-b-0 lg:[&>*]:border-r lg:[&>*:last-child]:border-r-0">
        <div className="p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-1 text-xs text-slate-400">
            <span className="truncate">
              {subTab === 'streaks' && streakEvalMode === 'custom'
                ? `${activeMetric.shortLabel} ${operatorSymbol} ${formattedThreshold}`
                : 'Rachas activas hoy'}
            </span>
            <MetricInfoTooltip
              helpKey={
                subTab === 'streaks' && streakEvalMode === 'custom'
                  ? activeMetric.helpKey
                  : 'consecutiveStreak'
              }
            />
          </div>
          <p className="mt-1 text-xl sm:text-2xl font-semibold font-mono tabular-nums text-slate-100">
            {subTab === 'streaks' && streakEvalMode === 'custom'
              ? customEvaluatedRows.length
              : streaks.length}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-400 truncate">
            {subTab === 'streaks' && streakEvalMode === 'custom'
              ? `Mínimo ${minConsecutive} ${
                  minConsecutive === 1 ? 'PJ seguido' : 'PJ seguidos'
                }`
              : `Al menos ${minStreakGames} PJ seguidos`}
          </p>
        </div>

        <div className="p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-1 text-xs text-slate-400">
            <span className="truncate">Líder de racha</span>
            <MetricInfoTooltip helpKey="consecutiveStreak" align="right" />
          </div>
          {subTab === 'streaks' && streakEvalMode === 'custom' ? (
            <div className="mt-1.5 flex items-center gap-2.5 min-w-0">
              {topCustomRow && (
                <PlayerAvatar
                  playerId={topCustomRow.playerId}
                  name={topCustomRow.playerName}
                  teamAbbr={topCustomRow.teamAbbr}
                  showTeamBadge
                  size="sm"
                />
              )}
              <div className="min-w-0">
                <p className="text-base sm:text-lg font-semibold text-slate-100 truncate leading-tight">
                  {topCustomRow ? topCustomRow.playerName : 'Sin coincidencias'}
                </p>
                <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-emerald-400 truncate">
                  {topCustomRow
                    ? `${topCustomRow.count} PJ · Media ${formatMetricNumber(
                        topCustomRow.streakAvg,
                        activeMetric.decimals,
                        activeMetric.unit
                      )}`
                    : 'Baja el umbral o PJ'}
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-1.5 flex items-center gap-2.5 min-w-0">
              {topStreak && (
                <EntityBadge
                  entityType={topStreak.entityType}
                  entityId={topStreak.entityId}
                  name={topStreak.entityName}
                  teamAbbr={topStreak.teamAbbr}
                  showTeamBadge={topStreak.entityType === 'player'}
                  size="sm"
                />
              )}
              <div className="min-w-0">
                <p className="text-base sm:text-lg font-semibold text-slate-100 truncate leading-tight">
                  {topStreak ? topStreak.entityName : '—'}
                </p>
                <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-emerald-400 truncate">
                  {topStreak
                    ? `${topStreak.count} PJ · ${humanThresholdLabel(
                        topStreak,
                        experienceMode
                      )}`
                    : '—'}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-1 text-xs text-slate-400">
            <span className="truncate">Más fiable (Reloj suizo)</span>
            <MetricInfoTooltip helpKey="consistencyScore" />
          </div>
          <div className="mt-1.5 flex items-center gap-2.5 min-w-0">
            {mostConsistent && (
              <PlayerAvatar
                playerId={mostConsistent.entityId}
                name={mostConsistent.entityName}
                teamAbbr={mostConsistent.teamAbbr}
                showTeamBadge
                size="sm"
              />
            )}
            <div className="min-w-0">
              <p className="text-base sm:text-lg font-semibold text-slate-100 truncate leading-tight">
                {mostConsistent ? mostConsistent.entityName : '—'}
              </p>
              <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-orange-400 truncate">
                {mostConsistent
                  ? `Nota ${mostConsistent.consistencyScore}/100 · ${mostConsistent.ptsFloor}-${mostConsistent.ptsCeiling} PTS`
                  : '—'}
              </p>
            </div>
          </div>
        </div>

        <div className="p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-1 text-xs text-slate-400">
            <span className="truncate">Más impredecible</span>
            <MetricInfoTooltip helpKey="floorCeiling" align="right" />
          </div>
          <div className="mt-1.5 flex items-center gap-2.5 min-w-0">
            {mostVolatile && (
              <PlayerAvatar
                playerId={mostVolatile.entityId}
                name={mostVolatile.entityName}
                teamAbbr={mostVolatile.teamAbbr}
                showTeamBadge
                size="sm"
              />
            )}
            <div className="min-w-0">
              <p className="text-base sm:text-lg font-semibold text-slate-100 truncate leading-tight">
                {mostVolatile ? mostVolatile.entityName : '—'}
              </p>
              <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-amber-400 truncate">
                {mostVolatile
                  ? `Nota ${mostVolatile.consistencyScore}/100 · ${mostVolatile.ptsFloor}-${mostVolatile.ptsCeiling} PTS`
                  : '—'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Homogeneous Controls & Search */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 max-w-full">
          <div className="flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
            {resolvedSubmenus.visibleItems.map((tab) => {
              const active = subTab === tab.id;
              const streakCount =
                streakEvalMode === 'custom'
                  ? customEvaluatedRows.length
                  : streaks.length;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  {tab.id === 'history' && <LineChart className="w-3.5 h-3.5" />}
                  <span>
                    {tab.id === 'streaks'
                      ? `${tab.label} (${streakCount})`
                      : tab.id === 'consistency'
                      ? `${tab.label} (${consistencyRows.length})`
                      : tab.label}
                  </span>
                </button>
              );
            })}
          </div>

          {subTab !== 'history' && (
            <div className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg shrink-0 overflow-x-auto no-scrollbar max-w-full">
              <span className="px-1.5 text-[11px] text-slate-400 hidden sm:inline whitespace-nowrap">
                Ventana:
              </span>
              {WINDOW_SIZE_PRESETS.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => onChangeWindowSize(w)}
                  className={`px-2 py-1 text-xs font-mono rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    windowSize === w
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  {w} PJ
                </button>
              ))}
            </div>
          )}

          {subTab !== 'history' && (
            <button
              type="button"
              onClick={() => setShowInlineHistoryChart((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                showInlineHistoryChart
                  ? 'bg-[#182338] border-orange-500/40 text-orange-300'
                  : 'bg-[#131C2E] border-[#1E293B] text-slate-300 hover:text-white'
              }`}
            >
              <LineChart className="w-3.5 h-3.5 text-orange-400" />
              <span>
                {showInlineHistoryChart
                  ? 'Ocultar gráfico de rachas'
                  : 'Mostrar gráfico de rachas'}
              </span>
            </button>
          )}

          {subTab === 'streaks' && (
            <div className="flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
              <button
                type="button"
                onClick={() => setStreakEvalMode('auto')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  streakEvalMode === 'auto'
                    ? 'bg-[#1E293B] text-orange-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Tabla rachas activas ({allowedStreaks.length})
              </button>
              <button
                type="button"
                onClick={() => setStreakEvalMode('custom')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  streakEvalMode === 'custom'
                    ? 'bg-[#1E293B] text-orange-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-orange-400" />
                <span>Buscador a medida ({allowedMetricOptions.length} métricas)</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 w-full xl:w-auto shrink-0">
          <div className="relative flex-1 xl:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar jugador o franquicia..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#131C2E] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500 transition-colors"
            />
          </div>
          {subTab !== 'history' && (
            <ExportImageButton
              onBuildImage={handleBuildStreakSnapshot}
              disabled={
                subTab === 'consistency'
                  ? filteredConsistency.length === 0
                  : streakEvalMode === 'custom'
                  ? customEvaluatedRows.length === 0
                  : filteredStreaks.length === 0
              }
            />
          )}
        </div>
      </div>

      {/* Multi-Streak Axis & Sign Filters Bar */}
      {subTab === 'streaks' && streakEvalMode === 'auto' && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
            {(
              [
                { id: 'all', label: 'Todos los ejes' },
                { id: 'exterior', label: 'Tiro Exterior' },
                {
                  id: 'minutes_usage',
                  label: experienceMode === 'simple' ? 'Minutos' : 'Minutos y Uso',
                },
                ...(hasEfficiencyAutoStreaks
                  ? [{ id: 'efficiency' as const, label: 'Eficiencia' }]
                  : []),
                { id: 'counting', label: 'Puntos / Reb / Ast' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAutoAxisFilter(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  autoAxisFilter === opt.id
                    ? 'bg-orange-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg">
              {(
                [
                  { id: 'all', label: 'Todas' },
                  { id: 'positive', label: '▲ Positivas' },
                  { id: 'negative', label: '▼ Negativas' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAutoSignFilter(opt.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    autoSignFilter === opt.id
                      ? opt.id === 'positive'
                        ? 'bg-emerald-500 text-slate-950 font-semibold'
                        : opt.id === 'negative'
                        ? 'bg-rose-500 text-slate-950 font-semibold'
                        : 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg">
              {(
                [
                  { id: 'all', label: 'Jug. + Eq.' },
                  { id: 'player', label: 'Jugadores' },
                  { id: 'team', label: 'Equipos' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStreakFilter(opt.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    streakFilter === opt.id
                      ? 'bg-[#1E293B] text-white font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Custom Streak Evaluator Panel (Ratios + Quantity Slider + Consecutive Games Slider) */}
      {subTab === 'streaks' && streakEvalMode === 'custom' && (
        <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
          {/* Mobile Collapsible Header (< md) */}
          <button
            type="button"
            onClick={() => setMobileSlidersOpen((prev) => !prev)}
            className="md:hidden w-full px-3.5 py-2.5 flex items-center justify-between gap-2 bg-[#0F172A]/60 border-b border-[#1E293B] text-left"
          >
            <div className="flex items-center gap-2 min-w-0">
              <SlidersHorizontal className="w-3.5 h-3.5 text-orange-400 shrink-0" />
              <span className="text-xs font-semibold text-slate-100 truncate">
                Condición: {activeMetric.shortLabel} {operatorSymbol} {formattedThreshold} · ≥{minConsecutive} PJ
                {useSecondaryCondition ? ' (+Parlay)' : ''}
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-orange-400 shrink-0">
              <span>{mobileSlidersOpen ? 'Plegar' : 'Editar'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${
                  mobileSlidersOpen ? 'rotate-180' : ''
                }`}
              />
            </span>
          </button>

          <div
            className={`${
              mobileSlidersOpen ? 'block' : 'hidden'
            } md:block p-3.5 sm:p-4 space-y-4`}
          >
            {/* Span Mode & Parlay Toggle Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 pb-3 border-b border-[#1E293B]">
              <div className="flex flex-wrap items-center gap-2 max-w-full">
                <span className="text-xs font-medium text-slate-300 hidden sm:inline">
                  Modo de evaluación temporal:
                </span>
                <div className="flex items-center p-0.5 bg-[#0B1120] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
                  <button
                    type="button"
                    onClick={() => setStreakSpanMode('active')}
                    className={`px-2.5 sm:px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      streakSpanMode === 'active'
                        ? 'bg-orange-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Racha activa
                  </button>
                  <button
                    type="button"
                    onClick={() => setStreakSpanMode('best')}
                    className={`px-2.5 sm:px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      streakSpanMode === 'best'
                        ? 'bg-orange-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Mejor racha histórica
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setUseSecondaryCondition((prev) => !prev)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    useSecondaryCondition
                      ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                      : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:border-slate-600'
                  }`}
                >
                  {useSecondaryCondition ? '✓ Parlay Activo (2ª Condición)' : '+ Añadir 2ª Condición (Parlay)'}
                </button>
              </div>
            </div>

            {/* Secondary Condition Panel if Parlay is Enabled */}
            {useSecondaryCondition && (
              <div className="p-3 bg-[#0B1120] border border-orange-500/40 rounded-lg space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs text-orange-300 font-semibold">
                  <span className="truncate">Parlay Estadístico: 2ª condición simultánea (Y)</span>
                  <button
                    type="button"
                    onClick={() => setUseSecondaryCondition(false)}
                    className="text-xs text-slate-400 hover:text-white whitespace-nowrap shrink-0"
                  >
                    Quitar
                  </button>
                </div>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
                <div className="lg:col-span-5">
                  <select
                    value={secondaryMetricId}
                    onChange={(e) => handleSelectSecondaryMetric(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-[#131C2E] border border-[#1E293B] rounded-lg text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                  >
                    {STREAK_METRIC_GROUPS.map((grp) => {
                      const opts = allowedMetricOptions.filter((m) => m.group === grp.id);
                      if (opts.length === 0) return null;
                      return (
                        <optgroup key={grp.id} label={grp.label}>
                          {opts.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </select>
                </div>
                <div className="lg:col-span-7 flex items-center gap-2.5 sm:gap-3">
                  <div className="inline-flex items-center p-0.5 bg-[#131C2E] border border-[#1E293B] rounded-md shrink-0">
                    {(
                      [
                        { id: 'gt', label: '>' },
                        { id: 'gte', label: '≥' },
                        { id: 'lte', label: '≤' },
                        { id: 'lt', label: '<' },
                      ] as const
                    ).map((opBtn) => (
                      <button
                        key={opBtn.id}
                        type="button"
                        onClick={() => setSecondaryOperator(opBtn.id)}
                        className={`px-2 py-0.5 text-[11px] font-mono rounded transition-colors ${
                          secondaryOperator === opBtn.id
                            ? 'bg-orange-500 text-slate-950 font-semibold'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {opBtn.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="range"
                    min={secondaryMetric.min}
                    max={secondaryMetric.max}
                    step={secondaryMetric.step}
                    value={secondaryThresholdValue}
                    onChange={(e) => setSecondaryThresholdValue(Number(e.target.value))}
                    className="w-full accent-orange-500 cursor-pointer"
                  />
                  <span className="font-mono tabular-nums text-xs font-semibold text-orange-400 shrink-0 w-24 text-right">
                    {secondaryOperatorSymbol}{' '}
                    {formatMetricNumber(
                      secondaryThresholdValue,
                      secondaryMetric.step < 1
                        ? secondaryMetric.step < 0.1
                          ? 2
                          : 1
                        : 0,
                      secondaryMetric.unit
                    )}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* 1-Click Trend-Rupture Presets (Exterior, Minutes/Usage, Efficiency) */}
          <div className="flex flex-wrap items-center gap-1.5 pb-3 border-b border-[#1E293B]">
            <span className="text-xs font-medium text-slate-300 shrink-0 mr-1">
              Rupturas en 1 clic:
            </span>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap max-w-full">
              {allowedBreakoutPresets.map((preset) => {
                const isActive =
                  selectedMetricId === preset.metricId &&
                  operator === preset.operator &&
                  thresholdValue === preset.threshold;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setSelectedMetricId(preset.metricId);
                      setOperator(preset.operator);
                      setThresholdValue(preset.threshold);
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? preset.isPositive
                          ? 'bg-emerald-500 text-slate-950 border-emerald-500 font-semibold'
                          : 'bg-rose-500 text-slate-950 border-rose-500 font-semibold'
                        : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:text-white hover:border-slate-600'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 pb-3 border-b border-[#1E293B]">
            <div className="flex items-center gap-2 max-w-full overflow-hidden">
              <span className="text-xs font-medium text-slate-300 hidden sm:inline shrink-0">
                Accesos directos:
              </span>
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar sm:flex-wrap">
                {allowedQuickChips.map((chipId) => {
                  const opt = allowedMetricOptions.find(
                    (m) => m.id === chipId
                  );
                  if (!opt) return null;
                  const active = selectedMetricId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectMetric(opt.id)}
                      className={`px-2.5 py-1 text-xs font-mono rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-orange-500 text-slate-950 font-semibold'
                          : 'bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-white hover:border-slate-600'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {!allPlayersLoaded && onLoadAllPlayers && (
              <div className="inline-flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onLoadAllPlayers}
                  disabled={loadingAllPlayers}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#0B1120] border border-[#1E293B] text-orange-300 hover:border-orange-500/60 hover:bg-[#182338] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {loadingAllPlayers ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-orange-400" />
                  ) : (
                    <Users className="w-3.5 h-3.5 text-orange-400" />
                  )}
                  <span>
                    {loadingAllPlayers
                      ? 'Cargando censo...'
                      : totalLeaguePlayersAvailable && totalLeaguePlayersAvailable > players.length
                      ? `Ampliar censo (+${
                          totalLeaguePlayersAvailable - players.length
                        } → ${totalLeaguePlayersAvailable} NBA)`
                      : `Evaluar toda la NBA (${
                          totalLeaguePlayersAvailable && totalLeaguePlayersAvailable > 0
                            ? totalLeaguePlayersAvailable
                            : '580+'
                        } jugadores)`}
                  </span>
                </button>
                <MetricInfoTooltip helpKey="loadFullLeagueCensus" align="right" />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-end">
            {/* Control 1: Ratio / Stat Selector + (i) tooltip */}
            <div className="lg:col-span-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span>
                    Ratio o estadística a evaluar ({allowedMetricOptions.length})
                  </span>
                  <MetricInfoTooltip
                    helpKey={activeMetric.helpKey}
                    align="left"
                  />
                </span>
                <span className="text-[11px] font-mono text-orange-400">
                  {activeGroupMeta.shortType}
                </span>
              </div>
              <select
                value={selectedMetricId}
                onChange={(e) => handleSelectMetric(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#0B1120] border border-[#1E293B] rounded-lg text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500 transition-colors"
              >
                {STREAK_METRIC_GROUPS.map((grp) => {
                  const opts = allowedMetricOptions.filter((m) => m.group === grp.id);
                  if (opts.length === 0) return null;
                  return (
                    <optgroup key={grp.id} label={grp.label}>
                      {opts.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
            </div>

            {/* Control 2: Quantity Slider (X) + Operator (>, >=, <=, <) */}
            <div className="lg:col-span-5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="inline-flex items-center gap-2">
                  <span className="text-slate-300 font-medium inline-flex items-center gap-1">
                    <span>Cantidad</span>
                    <MetricInfoTooltip
                      helpKey={activeMetric.helpKey}
                      align="left"
                    />
                  </span>
                  <div className="inline-flex items-center p-0.5 bg-[#0B1120] border border-[#1E293B] rounded-md">
                    {(
                      [
                        { id: 'gt', label: '>', title: 'Más de (>)' },
                        { id: 'gte', label: '≥', title: 'Al menos (≥)' },
                        { id: 'lte', label: '≤', title: 'Como mucho (≤)' },
                        { id: 'lt', label: '<', title: 'Menos de (<)' },
                      ] as const
                    ).map((opBtn) => (
                      <button
                        key={opBtn.id}
                        type="button"
                        title={opBtn.title}
                        onClick={() => setOperator(opBtn.id)}
                        className={`px-2 py-0.5 text-[11px] font-mono rounded transition-colors whitespace-nowrap ${
                          operator === opBtn.id
                            ? 'bg-orange-500 text-slate-950 font-semibold'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {opBtn.label}
                      </button>
                    ))}
                  </div>
                </div>

                <span className="font-mono tabular-nums text-sm font-semibold text-orange-400">
                  {operatorSymbol} {formattedThreshold}
                </span>
              </div>

              <input
                type="range"
                min={activeMetric.min}
                max={activeMetric.max}
                step={activeMetric.step}
                value={thresholdValue}
                onChange={(e) => setThresholdValue(Number(e.target.value))}
                className="w-full accent-orange-500 cursor-pointer"
              />

              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                <span>
                  {formatMetricNumber(
                    activeMetric.min,
                    activeMetric.step < 1 ? 1 : 0,
                    activeMetric.unit
                  )}
                </span>
                {activeMetric.qualificationNote && (
                  <span className="font-sans text-slate-400 truncate px-2">
                    {activeMetric.qualificationNote}
                  </span>
                )}
                <span>
                  {formatMetricNumber(
                    activeMetric.max,
                    activeMetric.step < 1 ? 1 : 0,
                    activeMetric.unit
                  )}
                </span>
              </div>
            </div>

            {/* Control 3: Minimum Consecutive Games Slider */}
            <div className="lg:col-span-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-300 font-medium inline-flex items-center gap-1">
                  <span>Partidos consecutivos</span>
                  <MetricInfoTooltip helpKey="consecutiveStreak" />
                </span>
                <span className="font-mono tabular-nums text-sm font-semibold text-emerald-400">
                  ≥ {minConsecutive} PJ seguidos
                </span>
              </div>

              <input
                type="range"
                min={1}
                max={15}
                step={1}
                value={minConsecutive}
                onChange={(e) => setMinConsecutive(Number(e.target.value))}
                className="w-full accent-orange-500 cursor-pointer"
              />

              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                <span>1 PJ</span>
                <span className="font-sans text-slate-400">
                  Desde su último partido
                </span>
                <span>15 PJ</span>
              </div>
            </div>
          </div>
          </div>
        </div>
      )}

      {subTab !== 'history' && (
        <UnifiedEntityFilterBar
          filters={unifiedFilters}
          onChange={setUnifiedFilters}
          players={players}
          teams={teams}
          entityScope={subTab === 'consistency' ? 'player' : 'mixed'}
          shownCount={
            subTab === 'consistency'
              ? filteredConsistency.length
              : streakEvalMode === 'custom'
              ? customEvaluatedRows.length
              : filteredStreaks.length
          }
          totalCount={
            subTab === 'consistency'
              ? consistencyRows.length
              : streakEvalMode === 'custom'
              ? players.length
              : streaks.length
          }
          unitLabel={
            subTab === 'consistency'
              ? 'jugadores'
              : streakEvalMode === 'custom'
              ? 'rachas a medida'
              : 'rachas'
          }
        />
      )}

      {/* Historial de Rachas (2-Season Progression Line Chart — lazy-loaded on demand) */}
      {(subTab === 'history' || showInlineHistoryChart) && (
        <div ref={chartSectionRef}>
          <Suspense
            fallback={
              <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-6 flex items-center justify-center gap-2.5 text-xs font-medium text-slate-300">
                <RefreshCw className="w-4 h-4 text-orange-400 animate-spin shrink-0" />
                <span>Cargando gráfico interactivo de historial de rachas...</span>
              </div>
            }
          >
            <PlayerStreakHistoryChart
              players={players}
              players2027={players2027}
              players2026={players2026}
              selectedPlayerId={
                historyPlayerId ||
                (streakEvalMode === 'auto'
                  ? filteredStreaks.find((s) => s.entityType === 'player')?.entityId
                  : topCustomRow?.playerId) ||
                topCustomRow?.playerId ||
                players[0]?.id ||
                null
              }
              onSelectPlayerId={(pid) => setHistoryPlayerId(pid)}
              onInspectPlayer={(pid) => onInspectEntity('player', pid)}
              preloadRequest={chartPreloadRequest}
              onCloseInline={
                subTab !== 'history'
                  ? () => setShowInlineHistoryChart(false)
                  : undefined
              }
            />
          </Suspense>
        </div>
      )}

      {/* Row 3: Homogeneous Data Grid */}
      {subTab !== 'history' && (
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
        {subTab === 'streaks' ? (
          streakEvalMode === 'custom' ? (
            customEvaluatedRows.length === 0 ? (
              <div className="py-14 px-6 text-center space-y-2">
                <p className="text-sm font-medium text-slate-200">
                  Ningún jugador cargado encadena ahora mismo {minConsecutive} o
                  más partidos seguidos haciendo {operatorSymbol}{' '}
                  {formattedThreshold} en {activeMetric.shortLabel}.
                </p>
                <p className="text-xs text-slate-400">
                  Desliza hacia la izquierda la cantidad ({formattedThreshold})
                  o el mínimo de partidos ({minConsecutive} PJ) para abrir el
                  radar.
                </p>
              </div>
            ) : (
              <>
                {/* Mobile Virtualized Streak Cards (< md) */}
                <div className="md:hidden">
                  <div className="px-3.5 py-2 bg-[#0F172A]/70 border-b border-[#1E293B] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                      Ordenar ({customEvaluatedRows.length}):
                    </span>
                    {(
                      [
                        { id: 'count', label: 'PJ seguidos' },
                        { id: 'streakAvg', label: 'Media racha' },
                        { id: 'currentSeasonAvg', label: 'Temp. actual' },
                        { id: 'prevSeasonAvg', label: 'Temp. pasada' },
                      ] as const
                    ).map((opt) => {
                      const active = customSort === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => toggleCustomSort(opt.id)}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-[#1E293B] text-orange-400 font-semibold'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {opt.label}
                          {active ? (customAsc ? ' ↑' : ' ↓') : ''}
                        </button>
                      );
                    })}
                  </div>

                  <div
                    className="max-h-[540px] overflow-y-auto divide-y divide-[#1E293B]"
                    onScroll={(e) =>
                      setMobileCustomScrollTop(e.currentTarget.scrollTop)
                    }
                  >
                    {mobileCustomTopSpacer > 0 && (
                      <div
                        style={{ height: `${mobileCustomTopSpacer}px` }}
                        aria-hidden="true"
                      />
                    )}
                    {mobileCustomVisibleRows.map((row) => {
                      const wKey = `player:${row.playerId}`;
                      const watched = watchlistIds.has(wKey);
                      return (
                        <div
                          key={row.playerId}
                          onClick={() => onInspectEntity('player', row.playerId)}
                          style={{ height: `${MOBILE_CUSTOM_HEIGHT}px` }}
                          className="px-3.5 py-2.5 hover:bg-[#182338] active:bg-[#182338] cursor-pointer transition-colors flex flex-col justify-between overflow-hidden"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <button
                                type="button"
                                aria-label="Alternar seguimiento"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleWatchlist(wKey);
                                }}
                                className="p-2 -m-1.5 rounded text-slate-400 hover:text-orange-400 shrink-0 touch-manipulation"
                              >
                                <Star
                                  className={`w-4 h-4 ${
                                    watched
                                      ? 'fill-orange-400 text-orange-400'
                                      : ''
                                  }`}
                                />
                              </button>
                              <PlayerAvatar
                                playerId={row.playerId}
                                name={row.playerName}
                                teamAbbr={row.teamAbbr}
                                showTeamBadge
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="font-semibold text-sm text-slate-100 truncate">
                                  {row.playerName}
                                </div>
                                <div className="text-xs text-slate-400 truncate">
                                  {row.teamAbbr} · {row.position} · Últ:{' '}
                                  {formatMetricNumber(
                                    row.lastGameVal,
                                    activeMetric.gameDecimals,
                                    activeMetric.unit === '%' ? '%' : ''
                                  )}{' '}
                                  {row.lastIsHome ? 'vs' : '@'} {row.lastOpponent}
                                </div>
                              </div>
                            </div>

                            <div className="text-right font-mono tabular-nums shrink-0">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <span className="text-sm font-bold text-orange-400">
                                  {row.count} PJ seguidos
                                </span>
                                <button
                                  type="button"
                                  title="Ver gráfico de historial de rachas"
                                  aria-label="Ver gráfico de historial de rachas"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openPlayerChartWithRules(
                                      row.playerId,
                                      buildCustomRowPreloadRules()
                                    );
                                  }}
                                  className="p-1 rounded-md bg-[#0B1120] border border-[#1E293B] hover:border-orange-500/60 text-orange-400 hover:text-orange-300 transition-colors"
                                >
                                  <LineChart className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <div className="text-[11px] text-emerald-400">
                                Media{' '}
                                {formatMetricNumber(
                                  row.streakAvg,
                                  activeMetric.decimals,
                                  activeMetric.unit === '%' ? '%' : ''
                                )}{' '}
                                <span className="text-slate-400">
                                  · Act{' '}
                                  {row.currentSeasonAvg !== null
                                    ? formatMetricNumber(
                                        row.currentSeasonAvg,
                                        activeMetric.decimals,
                                        activeMetric.unit === '%' ? '%' : ''
                                      )
                                    : '—'}{' '}
                                  · Pas{' '}
                                  {row.prevSeasonAvg !== null
                                    ? formatMetricNumber(
                                        row.prevSeasonAvg,
                                        activeMetric.decimals,
                                        activeMetric.unit === '%' ? '%' : ''
                                      )
                                    : '—'}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="bg-[#0B1120]/70 border border-[#1E293B]/80 rounded-lg px-2.5 py-1.5 text-[11px] font-mono tabular-nums text-slate-300 truncate">
                            <span className="text-slate-400 font-sans">
                              Serie:{' '}
                            </span>
                            {row.recentSequence
                              .map((v) =>
                                formatMetricNumber(
                                  v,
                                  activeMetric.gameDecimals,
                                  activeMetric.unit === '%' ? '%' : '',
                                  activeMetric.unit === '%'
                                )
                              )
                              .join(' · ')}
                            {row.count > row.recentSequence.length ? ' …' : ''}
                          </div>
                        </div>
                      );
                    })}
                    {mobileCustomBottomSpacer > 0 && (
                      <div
                        style={{ height: `${mobileCustomBottomSpacer}px` }}
                        aria-hidden="true"
                      />
                    )}
                  </div>
                </div>

                {/* Desktop Virtualized Table (md+) */}
                <StickyTableScrollContainer
                  className="hidden md:block overflow-y-auto max-h-[600px]"
                  onScroll={(e) => setCustomScrollTop(e.currentTarget.scrollTop)}
                >
                  <table className="w-full text-left border-collapse">
                  <thead className={STICKY_THEAD_CLASS}>
                    <tr className="border-b border-[#1E293B] text-xs text-slate-400">
                      <SortableTh
                        label="Seg."
                        align="left"
                        compact
                        active={customSort === 'watched'}
                        asc={customAsc}
                        onSort={() => toggleCustomSort('watched')}
                        className="py-3 pl-4 pr-2 w-10"
                      />
                      <SortableTh
                        label="Jugador"
                        align="left"
                        active={customSort === 'playerName'}
                        asc={customAsc}
                        onSort={() => toggleCustomSort('playerName')}
                        className="py-3 px-3 sticky-col-first"
                      />
                      <SortableTh
                        label={`Serie reciente (${activeMetric.shortLabel} ${operatorSymbol} ${formattedThreshold})`}
                        helpKey={activeMetric.helpKey}
                        align="left"
                        active={customSort === 'recentSeries'}
                        asc={customAsc}
                        onSort={() => toggleCustomSort('recentSeries')}
                        className="py-3 px-3"
                      />
                      <SortableTh
                        label="Partidos seguidos"
                        helpKey="consecutiveStreak"
                        align="right"
                        active={customSort === 'count'}
                        asc={customAsc}
                        onSort={() => toggleCustomSort('count')}
                        className="py-3 px-3"
                      />
                      <SortableTh
                        label="Media en racha"
                        helpKey="windowAvg"
                        align="right"
                        active={customSort === 'streakAvg'}
                        asc={customAsc}
                        onSort={() => toggleCustomSort('streakAvg')}
                        className="py-3 px-3"
                      />
                      <SortableTh
                        label={`Últ. ${windowSize} PJ`}
                        helpKey="windowAvg"
                        align="right"
                        active={customSort === 'windowAvg'}
                        asc={customAsc}
                        onSort={() => toggleCustomSort('windowAvg')}
                        className="py-3 px-3"
                      />
                      <SortableTh
                        label="Temporada actual"
                        customHelp={CURRENT_SEASON_COLUMN_HELP}
                        align="right"
                        active={customSort === 'currentSeasonAvg'}
                        asc={customAsc}
                        onSort={() => toggleCustomSort('currentSeasonAvg')}
                        className="py-3 px-3"
                      />
                      <SortableTh
                        label="Temporada pasada"
                        customHelp={PREV_SEASON_COLUMN_HELP}
                        align="right"
                        active={customSort === 'prevSeasonAvg'}
                        asc={customAsc}
                        onSort={() => toggleCustomSort('prevSeasonAvg')}
                        className="py-3 px-3"
                      />
                      <SortableTh
                        label="Último partido"
                        helpKey="lastGamePerf"
                        align="right"
                        active={customSort === 'lastGameVal'}
                        asc={customAsc}
                        onSort={() => toggleCustomSort('lastGameVal')}
                        className="py-3 pl-3 pr-4"
                      />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E293B] text-sm">
                    {customTopSpacerHeight > 0 && (
                      <tr style={{ height: `${customTopSpacerHeight}px` }}>
                        <td colSpan={9} className="p-0 border-0" />
                      </tr>
                    )}
                    {customVisibleRows.map((row) => {
                      const wKey = `player:${row.playerId}`;
                      const watched = watchlistIds.has(wKey);
                      const winDelta = row.windowAvg - row.seasonAvg;
                      const winGood = activeMetric.lowerIsBetter
                        ? winDelta <= 0
                        : winDelta >= 0;
                      return (
                        <tr
                          key={row.playerId}
                          onClick={() => onInspectEntity('player', row.playerId)}
                          className="hover:bg-[#182338] cursor-pointer transition-colors"
                          style={{ height: `${CUSTOM_ROW_HEIGHT}px` }}
                        >
                          <td
                            className="py-2.5 pl-4 pr-2"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleWatchlist(wKey);
                            }}
                          >
                            <button
                              type="button"
                              aria-label="Alternar seguimiento"
                              className="p-1 rounded text-slate-400 hover:text-orange-400"
                            >
                              <Star
                                className={`w-4 h-4 ${
                                  watched ? 'fill-orange-400 text-orange-400' : ''
                                }`}
                              />
                            </button>
                          </td>
                          <td
                            className="py-2 px-3 sticky-col-first"
                            onMouseEnter={(e) =>
                              showPreview(
                                {
                                  type: 'player',
                                  id: row.playerId,
                                  name: row.playerName,
                                  abbr: row.teamAbbr,
                                },
                                e.currentTarget
                              )
                            }
                            onMouseLeave={hidePreview}
                          >
                            <div className="flex items-center gap-2.5">
                              <PlayerAvatar
                                playerId={row.playerId}
                                name={row.playerName}
                                teamAbbr={row.teamAbbr}
                                showTeamBadge
                                size="sm"
                              />
                              <div>
                                <div className="font-medium text-slate-100 whitespace-nowrap leading-tight">
                                  {row.playerName}
                                </div>
                                <div className="text-xs text-slate-400 whitespace-nowrap leading-tight mt-0.5">
                                  {row.teamAbbr} · {row.position} · {row.gamesPlayed}{' '}
                                  PJ
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div
                              className={`inline-flex items-center gap-1.5 ${conditionToneClass} font-medium whitespace-nowrap`}
                            >
                              <span>
                                {isUpperDirection ? '▲' : '▼'}{' '}
                                {activeMetric.shortLabel} {operatorSymbol}{' '}
                                {formattedThreshold}
                              </span>
                              <MetricInfoTooltip
                                helpKey={activeMetric.helpKey}
                                align="left"
                                iconClassName="w-3 h-3"
                              />
                            </div>
                            <div className="text-xs font-mono tabular-nums text-slate-400 truncate max-w-xs">
                              Últimos:{' '}
                              {row.recentSequence
                                .map((v) =>
                                  formatMetricNumber(
                                    v,
                                    activeMetric.gameDecimals,
                                    activeMetric.unit === '%' ? '%' : '',
                                    activeMetric.unit === '%'
                                  )
                                )
                                .join(' · ')}
                              {row.count > row.recentSequence.length ? ' …' : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-orange-400 whitespace-nowrap">
                            {row.count} PJ
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-100 whitespace-nowrap">
                            {formatMetricNumber(
                              row.streakAvg,
                              activeMetric.decimals,
                              activeMetric.unit === '%' ? '%' : ''
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            <span className="text-slate-200 font-medium">
                              {formatMetricNumber(
                                row.windowAvg,
                                activeMetric.decimals,
                                activeMetric.unit === '%' ? '%' : ''
                              )}
                            </span>
                            <span
                              className={`ml-1.5 text-[11px] ${
                                Math.abs(winDelta) < 0.05
                                  ? 'text-slate-500'
                                  : winGood
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              ({formatSigned(winDelta, activeMetric.decimals)})
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                            {row.currentSeasonAvg !== null ? (
                              formatMetricNumber(
                                row.currentSeasonAvg,
                                activeMetric.decimals,
                                activeMetric.unit === '%' ? '%' : ''
                              )
                            ) : (
                              <span className="text-slate-600">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                            {row.prevSeasonAvg !== null ? (
                              formatMetricNumber(
                                row.prevSeasonAvg,
                                activeMetric.decimals,
                                activeMetric.unit === '%' ? '%' : ''
                              )
                            ) : (
                              <span className="text-slate-600">—</span>
                            )}
                          </td>
                          <td className="py-2.5 pl-3 pr-4 text-right font-mono tabular-nums text-xs text-slate-300 whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-2">
                              <div>
                                <span>
                                  {formatMetricNumber(
                                    row.lastGameVal,
                                    activeMetric.gameDecimals,
                                    activeMetric.unit === '%' ? '%' : ''
                                  )}
                                </span>
                                <span className="text-slate-500">
                                  {' · '}
                                  {row.lastIsHome ? 'vs' : '@'} {row.lastOpponent} (
                                  {formatShortDate(row.lastGameDate)})
                                </span>
                              </div>
                              <button
                                type="button"
                                title="Ver gráfico de historial de rachas"
                                aria-label="Ver gráfico de historial de rachas"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openPlayerChartWithRules(
                                    row.playerId,
                                    buildCustomRowPreloadRules()
                                  );
                                }}
                                className="p-1.5 rounded-md bg-[#0B1120] border border-[#1E293B] hover:border-orange-500/60 text-orange-400 hover:text-orange-300 transition-colors"
                              >
                                <LineChart className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {customBottomSpacerHeight > 0 && (
                      <tr style={{ height: `${customBottomSpacerHeight}px` }}>
                        <td colSpan={9} className="p-0 border-0" />
                      </tr>
                    )}
                  </tbody>
                </table>
                </StickyTableScrollContainer>
              </>
            )
          ) : filteredStreaks.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <p className="text-sm font-medium text-slate-200">
                No se encontraron rachas activas de {minStreakGames} o más
                partidos seguidos con la combinación de filtros actual.
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Baja el corte de &ldquo;Partidos seguidos en racha&rdquo; en los filtros superiores o usa el &ldquo;Buscador a medida ({allowedMetricOptions.length} métricas)&rdquo;.
              </p>
            </div>
          ) : (
            <>
              {/* Mobile Auto-Streaks Sort + Cards (< md) */}
              <div className="md:hidden">
                <div className="px-3.5 py-2 bg-[#0F172A]/70 border-b border-[#1E293B] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                    Ordenar ({filteredStreaks.length}):
                  </span>
                  {(
                    [
                      { id: 'count', label: 'PJ seguidos' },
                      { id: 'windowAvgDuringStreak', label: 'Media racha' },
                      { id: 'windowDeltaVsSeason', label: `Desv. Últ. ${windowSize} PJ` },
                      { id: 'currentSeasonAvg', label: 'Temp. actual' },
                      { id: 'prevSeasonAvg', label: 'Temp. pasada' },
                    ] as const
                  ).map((opt) => {
                    const active = autoSort === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleAutoSort(opt.id)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-[#1E293B] text-orange-400 font-semibold'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                        {active ? (autoAsc ? ' ↑' : ' ↓') : ''}
                      </button>
                    );
                  })}
                </div>

                <div className="divide-y divide-[#1E293B]">
                  {filteredStreaks.map((st) => {
                    const wKey = `${st.entityType}:${st.entityId}`;
                    const watched = watchlistIds.has(wKey);
                    const rowHelpKey = resolveAutoStreakHelpKey(st);
                    const unitSuf = st.unit === '%' ? '%' : '';
                    const curAvg =
                      st.currentSeasonAvg !== undefined
                        ? st.currentSeasonAvg
                        : st.seasonBaseline;
                    const prvAvg =
                      st.prevSeasonAvg !== undefined ? st.prevSeasonAvg : null;
                    return (
                      <div
                        key={st.id}
                        onClick={() => onInspectEntity(st.entityType, st.entityId)}
                        className="p-3.5 hover:bg-[#182338] active:bg-[#182338] cursor-pointer transition-colors space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <button
                              type="button"
                              aria-label="Alternar seguimiento"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleWatchlist(wKey);
                              }}
                              className="p-2 -m-1.5 rounded text-slate-400 hover:text-orange-400 shrink-0 touch-manipulation"
                            >
                              <Star
                                className={`w-4 h-4 ${
                                  watched ? 'fill-orange-400 text-orange-400' : ''
                                }`}
                              />
                            </button>
                            <EntityBadge
                              entityType={st.entityType}
                              entityId={st.entityId}
                              name={st.entityName}
                              teamAbbr={st.teamAbbr}
                              showTeamBadge={st.entityType === 'player'}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-sm text-slate-100 truncate">
                                {st.entityName}
                              </div>
                              <div className="text-xs text-slate-400 truncate">
                                {st.subtitle} · Últ. {formatShortDate(st.lastGameDate)}
                              </div>
                            </div>
                          </div>

                          <div className="text-right font-mono tabular-nums shrink-0">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <span className="text-sm font-bold text-orange-400">
                                {st.count} PJ seguidos
                              </span>
                              {st.entityType === 'player' && (
                                <button
                                  type="button"
                                  title="Ver gráfico de historial de rachas"
                                  aria-label="Ver gráfico de historial de rachas"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openPlayerChartWithRules(st.entityId, [
                                      resolveAutoStreakPreload(st),
                                    ]);
                                  }}
                                  className="p-1 rounded-md bg-[#0B1120] border border-[#1E293B] hover:border-orange-500/60 text-orange-400 hover:text-orange-300 transition-colors"
                                >
                                  <LineChart className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-200">
                              Media {st.windowAvgDuringStreak.toFixed(1)}
                              {unitSuf}
                            </div>
                            <div className="text-[10.5px] text-slate-400">
                              Act {curAvg !== null ? `${curAvg.toFixed(1)}${unitSuf}` : '—'} · Pas{' '}
                              {prvAvg !== null ? `${prvAvg.toFixed(1)}${unitSuf}` : '—'}
                            </div>
                          </div>
                        </div>

                        <div className="inline-flex items-center gap-1.5 text-xs">
                          <span
                            className={`font-medium ${
                              st.isPositive ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {st.isPositive ? '▲ ' : '▼ '}
                            {humanThresholdLabel(st, experienceMode)}
                          </span>
                          <MetricInfoTooltip
                            helpKey={rowHelpKey}
                            align="left"
                            iconClassName="w-3 h-3"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Desktop Auto-Streaks Table (md+) */}
              <StickyTableScrollContainer
                ref={autoStreaksScrollRef}
                className="hidden md:block overflow-y-auto max-h-[68vh]"
              >
                <table className="w-full text-left border-collapse">
                <thead className={STICKY_THEAD_CLASS}>
                  <tr className="border-b border-[#1E293B] text-xs text-slate-400">
                    <SortableTh
                      label="Seg."
                      align="left"
                      compact
                      active={autoSort === 'watched'}
                      asc={autoAsc}
                      onSort={() => toggleAutoSort('watched')}
                      className="py-3 pl-4 pr-2 w-10"
                    />
                    <SortableTh
                      label="Protagonista"
                      align="left"
                      active={autoSort === 'entityName'}
                      asc={autoAsc}
                      onSort={() => toggleAutoSort('entityName')}
                      className="py-3 px-3 sticky-col-first"
                    />
                    <SortableTh
                      label="Qué lleva haciendo seguido"
                      helpKey="consecutiveStreak"
                      align="left"
                      active={autoSort === 'thresholdLabel'}
                      asc={autoAsc}
                      onSort={() => toggleAutoSort('thresholdLabel')}
                      className="py-3 px-3"
                    />
                    <SortableTh
                      label="Partidos seguidos"
                      helpKey="consecutiveStreak"
                      align="right"
                      active={autoSort === 'count'}
                      asc={autoAsc}
                      onSort={() => toggleAutoSort('count')}
                      className="py-3 px-3"
                    />
                    <SortableTh
                      label="Media en racha"
                      helpKey="windowAvg"
                      align="right"
                      active={autoSort === 'windowAvgDuringStreak'}
                      asc={autoAsc}
                      onSort={() => toggleAutoSort('windowAvgDuringStreak')}
                      className="py-3 px-3"
                    />
                    <SortableTh
                      label={`Últ. ${windowSize} PJ vs Base`}
                      helpKey="windowAvg"
                      align="right"
                      active={autoSort === 'windowDeltaVsSeason'}
                      asc={autoAsc}
                      onSort={() => toggleAutoSort('windowDeltaVsSeason')}
                      className="py-3 px-3"
                    />
                    <SortableTh
                      label="Temporada actual"
                      customHelp={CURRENT_SEASON_COLUMN_HELP}
                      align="right"
                      active={autoSort === 'currentSeasonAvg'}
                      asc={autoAsc}
                      onSort={() => toggleAutoSort('currentSeasonAvg')}
                      className="py-3 px-3"
                    />
                    <SortableTh
                      label="Temporada pasada"
                      customHelp={PREV_SEASON_COLUMN_HELP}
                      align="right"
                      active={autoSort === 'prevSeasonAvg'}
                      asc={autoAsc}
                      onSort={() => toggleAutoSort('prevSeasonAvg')}
                      className="py-3 px-3"
                    />
                    <SortableTh
                      label="Último partido"
                      helpKey="lastGamePerf"
                      align="right"
                      active={autoSort === 'lastGameDate'}
                      asc={autoAsc}
                      onSort={() => toggleAutoSort('lastGameDate')}
                      className="py-3 pl-3 pr-4"
                    />
                  </tr>
                </thead>
                <tbody ref={autoStreaksTbodyRef} className="divide-y divide-[#1E293B] text-sm">
                  {autoStreaksVirtual.topSpacerPx > 0 && (
                    <tr aria-hidden="true" className="border-0 pointer-events-none">
                      <td
                        colSpan={9}
                        className="p-0 border-0"
                        style={{ height: `${autoStreaksVirtual.topSpacerPx}px` }}
                      />
                    </tr>
                  )}
                  {autoVisibleStreaks.map((st) => {
                    const wKey = `${st.entityType}:${st.entityId}`;
                    const watched = watchlistIds.has(wKey);
                    const rowHelpKey = resolveAutoStreakHelpKey(st);
                    const unitSuf = st.unit === '%' ? '%' : '';
                    const winDelta = st.windowDeltaVsSeason ?? 0;
                    return (
                      <tr
                        key={st.id}
                        data-virtual-row="true"
                        onClick={() =>
                          onInspectEntity(st.entityType, st.entityId)
                        }
                        className="hover:bg-[#182338] cursor-pointer transition-colors"
                      >
                        <td
                          className="py-2.5 pl-4 pr-2"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleWatchlist(wKey);
                          }}
                        >
                          <button
                            type="button"
                            aria-label="Alternar seguimiento"
                            className="p-1 rounded text-slate-400 hover:text-orange-400"
                          >
                            <Star
                              className={`w-4 h-4 ${
                                watched ? 'fill-orange-400 text-orange-400' : ''
                              }`}
                            />
                          </button>
                        </td>
                        <td
                          className="py-2.5 px-3 sticky-col-first"
                          onMouseEnter={(e) =>
                            showPreview(
                              {
                                type: st.entityType,
                                id: st.entityId,
                                name: st.entityName,
                                abbr: st.teamAbbr,
                              },
                              e.currentTarget
                            )
                          }
                          onMouseLeave={hidePreview}
                        >
                          <div className="flex items-center gap-2.5">
                            <EntityBadge
                              entityType={st.entityType}
                              entityId={st.entityId}
                              name={st.entityName}
                              teamAbbr={st.teamAbbr}
                              showTeamBadge={st.entityType === 'player'}
                              size="sm"
                            />
                            <div>
                              <div className="font-medium text-slate-100 whitespace-nowrap">
                                {st.entityName}
                              </div>
                              <div className="text-xs text-slate-400 whitespace-nowrap">
                                {st.subtitle}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="inline-flex items-center gap-1.5">
                            <span
                              className={`font-medium ${
                                st.isPositive
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              {st.isPositive ? '▲ ' : '▼ '}
                              {humanThresholdLabel(st, experienceMode)}
                            </span>
                            <MetricInfoTooltip
                              helpKey={rowHelpKey}
                              align="left"
                              iconClassName="w-3 h-3"
                            />
                          </div>
                          <div className="text-xs text-slate-400">
                            {experienceMode === 'simple' &&
                            st.metricLabel === 'Net Rating'
                              ? 'Diferencia de puntos'
                              : st.metricLabel}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-orange-400 whitespace-nowrap">
                          {st.count} PJ
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-100 whitespace-nowrap">
                          {st.windowAvgDuringStreak.toFixed(1)}
                          {unitSuf}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {typeof st.windowAvgRef === 'number' ? (
                            <>
                              <span className="text-slate-200 font-medium">
                                {st.windowAvgRef.toFixed(1)}
                                {unitSuf}
                              </span>
                              <span
                                className={`ml-1.5 text-xs ${
                                  Math.abs(winDelta) < 0.05
                                    ? 'text-slate-500'
                                    : winDelta > 0
                                    ? 'text-emerald-400'
                                    : 'text-rose-400'
                                }`}
                              >
                                ({formatSigned(winDelta, 1)})
                              </span>
                            </>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                          {(st.currentSeasonAvg !== undefined
                            ? st.currentSeasonAvg
                            : st.seasonBaseline) !== null ? (
                            <>
                              {(st.currentSeasonAvg !== undefined
                                ? st.currentSeasonAvg!
                                : st.seasonBaseline
                              ).toFixed(1)}
                              {unitSuf}
                            </>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                          {st.prevSeasonAvg !== undefined &&
                          st.prevSeasonAvg !== null ? (
                            <>
                              {st.prevSeasonAvg.toFixed(1)}
                              {unitSuf}
                            </>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </td>
                        <td className="py-2.5 pl-3 pr-4 text-right font-mono tabular-nums text-xs text-slate-400 whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2">
                            <span>{formatShortDate(st.lastGameDate)}</span>
                            {st.entityType === 'player' && (
                              <button
                                type="button"
                                title="Ver gráfico de historial de rachas"
                                aria-label="Ver gráfico de historial de rachas"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openPlayerChartWithRules(st.entityId, [
                                    resolveAutoStreakPreload(st),
                                  ]);
                                }}
                                className="p-1.5 rounded-md bg-[#0B1120] border border-[#1E293B] hover:border-orange-500/60 text-orange-400 hover:text-orange-300 transition-colors"
                              >
                                <LineChart className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {autoStreaksVirtual.bottomSpacerPx > 0 && (
                    <tr aria-hidden="true" className="border-0 pointer-events-none">
                      <td
                        colSpan={9}
                        className="p-0 border-0"
                        style={{ height: `${autoStreaksVirtual.bottomSpacerPx}px` }}
                      />
                    </tr>
                  )}
                </tbody>
              </table>
              </StickyTableScrollContainer>
            </>
          )
        ) : (
          <>
            {/* Mobile Consistency Sort + Cards (< md) */}
            <div className="md:hidden">
              <div className="px-3.5 py-2 bg-[#0F172A]/70 border-b border-[#1E293B] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                  Ordenar:
                </span>
                {(
                  [
                    { id: 'consistencyScore', label: 'Regularidad' },
                    { id: 'ptsWindowDelta', label: `Desv. Últ. ${windowSize} PJ` },
                    { id: 'ptsAvg', label: 'Puntos media' },
                    { id: 'hitRate20Pts', label: 'Noches cumple' },
                  ] as const
                ).map((opt) => {
                  const active = consSort === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => toggleConsSort(opt.id)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#1E293B] text-orange-400 font-semibold'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                      {active ? (consAsc ? ' ↑' : ' ↓') : ''}
                    </button>
                  );
                })}
              </div>

              <div className="divide-y divide-[#1E293B]">
                {filteredConsistency.map((row) => {
                  const wKey = `player:${row.entityId}`;
                  const watched = watchlistIds.has(wKey);
                  const brk = breakoutsByPlayerId.get(row.entityId);
                  const ptsWinDelta = row.ptsWindowDelta ?? 0;
                  return (
                    <div
                      key={row.entityId}
                      onClick={() => onInspectEntity('player', row.entityId)}
                      className="p-3.5 hover:bg-[#182338] active:bg-[#182338] cursor-pointer transition-colors space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button
                            type="button"
                            aria-label="Alternar seguimiento"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleWatchlist(wKey);
                            }}
                            className="p-2 -m-1.5 rounded text-slate-400 hover:text-orange-400 shrink-0 touch-manipulation"
                          >
                            <Star
                              className={`w-4 h-4 ${
                                watched ? 'fill-orange-400 text-orange-400' : ''
                              }`}
                            />
                          </button>
                          <PlayerAvatar
                            playerId={row.entityId}
                            name={row.entityName}
                            teamAbbr={row.teamAbbr}
                            showTeamBadge
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-slate-100 truncate">
                              {row.entityName}
                            </div>
                            <div className="text-xs text-slate-400 truncate">
                              {row.teamAbbr} · {row.position} · {row.gamesPlayed} PJ ·{' '}
                              {row.minutesAvg} MIN
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <span className="font-mono tabular-nums text-sm font-bold text-orange-400">
                              {row.consistencyScore}/100
                            </span>
                            <button
                              type="button"
                              title="Ver gráfico de historial de rachas"
                              aria-label="Ver gráfico de historial de rachas"
                              onClick={(e) => {
                                e.stopPropagation();
                                openPlayerChartWithRules(row.entityId, [
                                  {
                                    metricId: 'points',
                                    operator: 'gte',
                                    threshold: Math.max(
                                      5,
                                      Math.round(row.ptsAvg * 0.85)
                                    ),
                                    isPositive: true,
                                  },
                                ]);
                              }}
                              className="p-1 rounded-md bg-[#0B1120] border border-[#1E293B] hover:border-orange-500/60 text-orange-400 hover:text-orange-300 transition-colors"
                            >
                              <LineChart className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div
                            className={`text-[11px] font-medium ${
                              row.consistencyScore >= 78
                                ? 'text-emerald-400'
                                : row.consistencyScore >= 60
                                ? 'text-slate-300'
                                : 'text-amber-400'
                            }`}
                          >
                            {row.profileLabel}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 bg-[#0B1120]/70 border border-[#1E293B]/80 rounded-lg px-3 py-2 text-xs">
                        <div>
                          <div className="text-[10px] text-slate-400">Temporada</div>
                          <div className="font-mono tabular-nums font-medium text-slate-100 mt-0.5">
                            {row.ptsAvg.toFixed(1)} PTS
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400">
                            Últ. {windowSize} PJ
                          </div>
                          <div
                            className={`font-mono tabular-nums font-semibold mt-0.5 ${
                              ptsWinDelta > 0.4
                                ? 'text-emerald-400'
                                : ptsWinDelta < -0.4
                                ? 'text-rose-400'
                                : 'text-slate-200'
                            }`}
                          >
                            {(row.ptsWindowAvg ?? row.ptsAvg).toFixed(1)} (
                            {formatSigned(ptsWinDelta, 1)})
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] text-slate-400">Suelo–Techo</div>
                          <div className="font-mono tabular-nums text-slate-200 mt-0.5">
                            {row.ptsFloor.toFixed(0)}–{row.ptsCeiling.toFixed(0)} PTS
                          </div>
                        </div>
                      </div>

                      {brk && (
                        <div
                          className={`text-[11px] font-medium ${
                            brk.direction === 'positive'
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                          }`}
                        >
                          {brk.direction === 'positive' ? '▲ ' : '▼ '}
                          {brk.badgeLabel} ({brk.axisLabel})
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Desktop Consistency Table (md+) */}
            <StickyTableScrollContainer
              ref={consistencyScrollRef}
              className="hidden md:block overflow-y-auto max-h-[68vh]"
            >
              <table className="w-full text-left border-collapse">
              <thead className={STICKY_THEAD_CLASS}>
                <tr className="border-b border-[#1E293B] text-xs text-slate-400">
                  <SortableTh
                    label="Seg."
                    align="left"
                    compact
                    active={consSort === 'watched'}
                    asc={consAsc}
                    onSort={() => toggleConsSort('watched')}
                    className="py-3 pl-4 pr-2 w-10"
                  />
                  <SortableTh
                    label="Jugador"
                    align="left"
                    active={consSort === 'entityName'}
                    asc={consAsc}
                    onSort={() => toggleConsSort('entityName')}
                    className="py-3 px-3 sticky-col-first"
                  />
                  <SortableTh
                    label="Fiabilidad y tendencia"
                    helpKey="consistencyScore"
                    align="left"
                    active={consSort === 'profileLabel'}
                    asc={consAsc}
                    onSort={() => toggleConsSort('profileLabel')}
                    className="py-3 px-3"
                  />
                  <SortableTh
                    label="Nota Regularidad"
                    helpKey="consistencyScore"
                    align="right"
                    active={consSort === 'consistencyScore'}
                    asc={consAsc}
                    onSort={() => toggleConsSort('consistencyScore')}
                    className="py-3 px-3"
                  />
                  <SortableTh
                    label="Puntos Temporada"
                    helpKey="ptsBase"
                    align="right"
                    active={consSort === 'ptsAvg'}
                    asc={consAsc}
                    onSort={() => toggleConsSort('ptsAvg')}
                    className="py-3 px-3"
                  />
                  <SortableTh
                    label={`Últ. ${windowSize} PJ vs Temp.`}
                    helpKey="windowAvg"
                    align="right"
                    active={consSort === 'ptsWindowDelta'}
                    asc={consAsc}
                    onSort={() => toggleConsSort('ptsWindowDelta')}
                    className="py-3 px-3"
                  />
                  {experienceMode === 'advanced' && (
                    <SortableTh
                      label="Desv. ±σ"
                      helpKey="ptsStdDev"
                      align="right"
                      active={consSort === 'ptsStdDev'}
                      asc={consAsc}
                      onSort={() => toggleConsSort('ptsStdDev')}
                      className="py-3 px-3"
                    />
                  )}
                  <SortableTh
                    label={
                      experienceMode === 'simple'
                        ? 'Noche normal (Suelo – Techo)'
                        : 'Suelo – Techo (1σ PTS)'
                    }
                    helpKey="floorCeiling"
                    align="right"
                    active={consSort === 'floorCeiling'}
                    asc={consAsc}
                    onSort={() => toggleConsSort('floorCeiling')}
                    className="py-3 px-3"
                  />
                  <SortableTh
                    label={
                      experienceMode === 'simple'
                        ? 'Noches que cumple'
                        : 'Cumple ≥85% media'
                    }
                    helpKey="hitRate85"
                    align="right"
                    active={consSort === 'hitRate20Pts'}
                    asc={consAsc}
                    onSort={() => toggleConsSort('hitRate20Pts')}
                    className="py-3 pl-3 pr-4"
                  />
                </tr>
              </thead>
              <tbody ref={consistencyTbodyRef} className="divide-y divide-[#1E293B] text-sm">
                {consistencyVirtual.topSpacerPx > 0 && (
                  <tr aria-hidden="true" className="border-0 pointer-events-none">
                    <td
                      colSpan={consistencyColCount}
                      className="p-0 border-0"
                      style={{ height: `${consistencyVirtual.topSpacerPx}px` }}
                    />
                  </tr>
                )}
                {consistencyVisibleRows.map((row) => {
                  const wKey = `player:${row.entityId}`;
                  const watched = watchlistIds.has(wKey);
                  const brk = breakoutsByPlayerId.get(row.entityId);
                  const ptsWinDelta = row.ptsWindowDelta ?? 0;
                  return (
                    <tr
                      key={row.entityId}
                      data-virtual-row="true"
                      onClick={() => onInspectEntity('player', row.entityId)}
                      className="hover:bg-[#182338] cursor-pointer transition-colors"
                    >
                      <td
                        className="py-2.5 pl-4 pr-2"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleWatchlist(wKey);
                        }}
                      >
                        <button
                          type="button"
                          aria-label="Alternar seguimiento"
                          className="p-1 rounded text-slate-400 hover:text-orange-400"
                        >
                          <Star
                            className={`w-4 h-4 ${
                              watched ? 'fill-orange-400 text-orange-400' : ''
                            }`}
                          />
                        </button>
                      </td>
                      <td
                        className="py-2.5 px-3 sticky-col-first"
                        onMouseEnter={(e) =>
                          showPreview(
                            {
                              type: 'player',
                              id: row.entityId,
                              name: row.entityName,
                              abbr: row.teamAbbr,
                            },
                            e.currentTarget
                          )
                        }
                        onMouseLeave={hidePreview}
                      >
                        <div className="flex items-center gap-2.5">
                          <PlayerAvatar
                            playerId={row.entityId}
                            name={row.entityName}
                            teamAbbr={row.teamAbbr}
                            showTeamBadge
                            size="sm"
                          />
                          <div>
                            <div className="font-medium text-slate-100 whitespace-nowrap">
                              {row.entityName}
                            </div>
                            <div className="text-xs text-slate-400 whitespace-nowrap">
                              {row.teamAbbr} · {row.position} · {row.gamesPlayed} PJ ·{' '}
                              {row.minutesAvg} MIN
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div
                          className={`text-xs font-medium whitespace-nowrap ${
                            row.consistencyScore >= 78
                              ? 'text-emerald-400'
                              : row.consistencyScore >= 60
                              ? 'text-slate-200'
                              : 'text-amber-400'
                          }`}
                        >
                          {row.profileLabel}
                        </div>
                        {brk && (
                          <div
                            className={`text-[11px] whitespace-nowrap mt-0.5 ${
                              brk.direction === 'positive'
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                            }`}
                          >
                            {brk.direction === 'positive' ? '▲ ' : '▼ '}
                            {brk.badgeLabel}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-orange-400 whitespace-nowrap">
                        {row.consistencyScore}/100
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-100 whitespace-nowrap">
                        {row.ptsAvg.toFixed(1)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="font-medium text-slate-100">
                          {(row.ptsWindowAvg ?? row.ptsAvg).toFixed(1)}
                        </span>
                        <span
                          className={`ml-1.5 text-xs ${
                            Math.abs(ptsWinDelta) < 0.4
                              ? 'text-slate-400'
                              : ptsWinDelta > 0
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                          }`}
                        >
                          ({ptsWinDelta >= 0.4 ? '▲' : ptsWinDelta <= -0.4 ? '▼' : ''}{' '}
                          {formatSigned(ptsWinDelta, 1)})
                        </span>
                      </td>
                      {experienceMode === 'advanced' && (
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                          ±{row.ptsStdDev.toFixed(1)}
                        </td>
                      )}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                        {row.ptsFloor.toFixed(0)} – {row.ptsCeiling.toFixed(0)}{' '}
                        PTS
                      </td>
                      <td className="py-2.5 pl-3 pr-4 text-right font-mono tabular-nums text-emerald-400 whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <span>{row.hitRate20Pts}% de partidos</span>
                          <button
                            type="button"
                            title="Ver gráfico de historial de rachas"
                            aria-label="Ver gráfico de historial de rachas"
                            onClick={(e) => {
                              e.stopPropagation();
                              openPlayerChartWithRules(row.entityId, [
                                {
                                  metricId: 'points',
                                  operator: 'gte',
                                  threshold: Math.max(
                                    5,
                                    Math.round(row.ptsAvg * 0.85)
                                  ),
                                  isPositive: true,
                                },
                              ]);
                            }}
                            className="p-1.5 rounded-md bg-[#0B1120] border border-[#1E293B] hover:border-orange-500/60 text-orange-400 hover:text-orange-300 transition-colors"
                          >
                            <LineChart className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {consistencyVirtual.bottomSpacerPx > 0 && (
                  <tr aria-hidden="true" className="border-0 pointer-events-none">
                    <td
                      colSpan={consistencyColCount}
                      className="p-0 border-0"
                      style={{ height: `${consistencyVirtual.bottomSpacerPx}px` }}
                    />
                  </tr>
                )}
              </tbody>
            </table>
            </StickyTableScrollContainer>
          </>
        )}
      </div>
      )}
     </div>
   );
 }
