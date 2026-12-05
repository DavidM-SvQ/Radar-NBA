import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Briefcase,
  Calendar,
  Check,
  ChevronDown,
  Columns3,
  Crown,
  Expand,
  Maximize2,
  Minus,
  PanelRight,
  Plus,
  RotateCcw,
  Sliders,
  Star,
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
  PlayerInspectorBenchmarkItem,
  PlayerInspectorDossier,
  PlayerSummary,
  RosterPlayerItem,
  SearchPlayerResult,
  TeamCareerHistory,
  TeamSummary,
  WindowSize,
} from '../types/nba';
import {
  computePlayerTakeaways,
  computeTeamTakeaways,
  formatShortDate,
  formatSigned,
  mean,
  round1,
} from '../utils/analytics';
import {
  computePlainPlayerTakeaways,
  computePlainTeamTakeaways,
  type LeagueBenchmarks,
} from '../utils/humanize';
import {
  buildInjuriesLookupIndex,
  findPlayerInjury,
  getImpactTierMeta,
} from '../utils/injuriesClient';
import { InjuryStatusBadge } from './InjuryStatusBadge';
import { TeamSeasonLeadersPanel } from './TeamSeasonLeadersPanel';
import {
  PlayerContractDraftPanel,
  PlayerContractDraftSummaryStrip,
} from './PlayerContractDraftPanel';
import {
  buildExtendedPlayerBenchmarks,
  DEFAULT_PLAYER_LOG_COLUMNS,
  DEFAULT_TEAM_LOG_COLUMNS,
  evaluateReferenceComparison,
  formatMetricNumber,
  MAX_PLAYER_LOG_COLUMNS,
  MAX_TEAM_LOG_COLUMNS,
  PLAYER_GAME_LOG_COLUMNS,
  PLAYER_LOG_COLUMNS_MAP,
  PLAYER_METRICS_MAP,
  resolveOwnBaselineSelection,
  resolveSampleSelection,
  TEAM_GAME_LOG_COLUMNS,
  TEAM_LOG_COLUMNS_MAP,
  type InspectorReferenceMode,
  type OwnBaselineMode,
  type PlayerSamplePreset,
} from '../utils/playerInspectorAnalytics';
import {
  STICKY_THEAD_CLASS,
  sortRows,
  useTableSort,
  type SortPrimitive,
} from '../utils/tableSort';
import {
  MetricInfoTooltip,
  SortableTh,
} from './MetricUiHelpers';
import { PlayerAvatar, TeamLogo, getTeamBrandColors } from './NbaVisuals';
import { useThemeStyle } from '../context/ThemeStyleContext';
import { useExperienceMetrics } from '../context/ExperienceMetricsContext';
import {
  ClutchAndDefensePanel,
  FourFactorsFullPanel,
  HeroicShotsPanel,
  OnOffSplitsPanel,
  PlaytypesPanel,
  ScoringSplitsPanel,
  ShotZonesCourtPanel,
  TeamLineupsPanel,
  ViolationsPanel,
} from './NbaAdvancedModules';
import { InspectorAllNbaKpisPanel } from './InspectorAllNbaKpisPanel';
import {
  CareerHistoryPanel,
  computeActivePlayerCareerHighKpis,
  computeActiveTeamCareerHighKpis,
  fetchPlayerCareerProfileCached,
  fetchTeamCareerHistoryCached,
} from './CareerHistoryPanel';
import { NbaAggregateDistributionChart } from './InspectorAllLayerChartHelpers';
import {
  computeClientLeagueBenchmarks,
  buildInstantPlayerAdvancedDossier,
  buildInstantTeamAdvancedDossier,
  DEFAULT_PLAYER_NBA_KPI_KEYS,
  DEFAULT_TEAM_NBA_KPI_KEYS,
  getKpiMeta,
  NBA_ALL_KPIS_CATALOG,
  NBA_ALL_KPIS_MAP,
  NBA_KPI_LAYERS,
  resolveKpiGameSeries,
  type InspectorKpiContext,
  type InspectorNbaKpiDef,
  type InspectorStatScale,
  type NbaKpiLayerId,
} from '../utils/nbaInspectorAllKpis';

const teamAdvDossierCache = new Map<string, NbaTeamDossierAdvancedResponse>();
const playerAdvDossierCache = new Map<string, NbaPlayerDossierAdvancedResponse>();

function resolvePlayerLogGameSortValue(
  g: PlayerGameLog,
  key: string
): SortPrimitive {
  switch (key) {
    case 'date':
      return g.date;
    case 'opponent':
      return `${g.opponentAbbr} ${g.result}`;
    case 'fg_split':
      return g.fgm * 100 + g.fga;
    case 'fg2_split':
      return (
        Math.max(0, g.fgm - g.fg3m) * 100 + Math.max(0, g.fga - g.fg3a)
      );
    case 'fg3_split':
      return g.fg3m * 100 + g.fg3a;
    case 'ft_split':
      return g.ftm * 100 + g.fta;
    case 'nbaFantasyPts':
      return (
        g.points +
        1.2 * g.rebounds +
        1.5 * g.assists +
        3 * g.steals +
        3 * g.blocks -
        g.turnovers
      );
    case 'dd2':
      return [g.points, g.rebounds, g.assists, g.steals, g.blocks].filter(
        (x) => x >= 10
      ).length >= 2
        ? 1
        : 0;
    case 'td3':
      return [g.points, g.rebounds, g.assists, g.steals, g.blocks].filter(
        (x) => x >= 10
      ).length >= 3
        ? 1
        : 0;
    case 'isStarter':
      return g.isStarter === true ? 2 : g.isStarter === false ? 1 : 0;
    case 'restDays':
      return g.restDays !== null && g.restDays !== undefined ? g.restDays : -1;
    case 'tovPer36':
      return g.minutes > 0 ? (g.turnovers / g.minutes) * 36 : 0;
    case 'pfPer36':
      return g.minutes > 0 ? (g.fouls / g.minutes) * 36 : 0;
    case 'pctFga2pt':
      return g.fga > 0 ? ((g.fga - g.fg3a) / g.fga) * 100 : 0;
    case 'pctFga3pt':
      return g.fga > 0 ? (g.fg3a / g.fga) * 100 : 0;
    case 'pctPts2pt':
      return g.points > 0
        ? ((Math.max(0, g.fgm - g.fg3m) * 2) / g.points) * 100
        : 0;
    case 'pctPts3pt':
      return g.points > 0 ? ((g.fg3m * 3) / g.points) * 100 : 0;
    case 'pctPtsFt':
      return g.points > 0 ? (g.ftm / g.points) * 100 : 0;
    default: {
      const mDef = PLAYER_METRICS_MAP[key];
      if (mDef) return mDef.gameValue(g);
      const colDef = PLAYER_LOG_COLUMNS_MAP[key];
      if (colDef?.numericForTone) return colDef.numericForTone(g);
      if (colDef) {
        const rendered = colDef.renderCell(g);
        const match = rendered.replace(',', '.').match(/[+-]?\d+(?:\.\d+)?/);
        return match ? Number(match[0]) : rendered;
      }
      return g.date;
    }
  }
}

const STORAGE_LOG_COLS_KEY = 'radarnba_inspector_log_cols_v1';
const STORAGE_TEAM_LOG_COLS_KEY = 'radarnba_inspector_team_log_cols_v2';
const STORAGE_INSPECTOR_SCALE_KEY = 'radarnba_inspector_stat_scale_v1';
const STORAGE_PLAYER_ALL_NBA_KPIS_KEY = 'radarnba_inspector_player_nba_kpis_v3';
const STORAGE_TEAM_ALL_NBA_KPIS_KEY = 'radarnba_inspector_team_nba_kpis_v3';

function loadSavedTeamLogColumns(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_TEAM_LOG_COLS_KEY);
    if (!raw) return [...DEFAULT_TEAM_LOG_COLUMNS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_TEAM_LOG_COLUMNS];
    const valid = parsed
      .map(String)
      .filter((k) => Boolean(TEAM_LOG_COLUMNS_MAP[k]))
      .slice(0, MAX_TEAM_LOG_COLUMNS);
    return valid.length > 0 ? valid : [...DEFAULT_TEAM_LOG_COLUMNS];
  } catch {
    return [...DEFAULT_TEAM_LOG_COLUMNS];
  }
}

function loadSavedLogColumns(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_LOG_COLS_KEY);
    if (!raw) return [...DEFAULT_PLAYER_LOG_COLUMNS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_PLAYER_LOG_COLUMNS];
    const valid = parsed
      .map(String)
      .filter((k) => Boolean(PLAYER_LOG_COLUMNS_MAP[k]))
      .slice(0, MAX_PLAYER_LOG_COLUMNS);
    return valid.length > 0 ? valid : [...DEFAULT_PLAYER_LOG_COLUMNS];
  } catch {
    return [...DEFAULT_PLAYER_LOG_COLUMNS];
  }
}

function loadSavedCustomNbaKpiKeys(
  storageKey: string,
  scope: 'player' | 'team'
): string[] | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const valid = parsed
      .map(String)
      .filter((k) => {
        const def = NBA_ALL_KPIS_MAP[k];
        return Boolean(def && (def.scope === 'both' || def.scope === scope));
      });
    return valid.length > 0 ? valid : null;
  } catch {
    return null;
  }
}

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
  onOpenTeamCapSheet?: (teamAbbr: string) => void;
  onOpenDraftClass?: (year: number) => void;
}

interface ReferenceSelectorBarProps {
  mode: InspectorReferenceMode;
  onChangeMode: (mode: InspectorReferenceMode) => void;
  ownMode: OwnBaselineMode;
  onChangeOwnMode: (mode: OwnBaselineMode) => void;
  ownCustomK: number;
  maxGames: number;
  onChangeOwnCustomK: (k: number) => void;
  ownShortLabel: string;
  ownLabelOverride?: string;
  excludeLatestInCustomK?: boolean;
  onChangeExcludeLatestInCustomK?: (val: boolean) => void;
}

function ReferenceSelectorBar({
  mode,
  onChangeMode,
  ownMode,
  onChangeOwnMode,
  ownCustomK,
  maxGames,
  onChangeOwnCustomK,
  ownLabelOverride,
  excludeLatestInCustomK = false,
  onChangeExcludeLatestInCustomK,
}: ReferenceSelectorBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
        <button
          type="button"
          onClick={() => onChangeMode('nba')}
          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            mode === 'nba'
              ? 'bg-orange-500 text-slate-950 font-semibold'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          Media NBA
        </button>
        <button
          type="button"
          onClick={() => onChangeMode('own')}
          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            mode === 'own'
              ? 'bg-orange-500 text-slate-950 font-semibold'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          {ownLabelOverride || 'Datos propios'}
        </button>
      </div>

      {mode === 'own' && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-400 whitespace-nowrap">
            frente a:
          </span>
          <div className="relative">
            <select
              aria-label="Rango de datos propios para comparar"
              value={ownMode}
              onChange={(e) =>
                onChangeOwnMode(e.target.value as OwnBaselineMode)
              }
              className="appearance-none bg-[#0B1120] border border-[#283548] hover:border-slate-600 rounded-lg pl-2.5 pr-7 py-1 text-xs text-slate-200 font-medium focus:outline-none focus:border-orange-500 transition-colors"
            >
              <option value="prev_25_no_last">Base 03A/03B (25 PJ previos s/último)</option>
              <option value="both_seasons">2025/26 + 2026/27 completa</option>
              <option value="season_2027">Temporada 2026/27</option>
              <option value="season_2026">Temporada 2025/26</option>
              <option value="same_date_2026">Misma fecha 2025/26</option>
              <option value="outside_sample">Resto fuera de muestra</option>
              <option value="custom_last_k">Últimos K partidos propios</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
          </div>

          {ownMode === 'custom_last_k' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex items-center gap-1 bg-[#0B1120] border border-[#283548] rounded-lg px-1.5 py-0.5">
                <button
                  type="button"
                  aria-label="Restar un partido al rango propio"
                  onClick={() => onChangeOwnCustomK(Math.max(1, ownCustomK - 1))}
                  className="p-0.5 text-slate-400 hover:text-white transition-colors"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, maxGames)}
                  value={ownCustomK}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    if (!Number.isNaN(n)) {
                      onChangeOwnCustomK(
                        Math.max(1, Math.min(Math.max(1, maxGames), n))
                      );
                    }
                  }}
                  className="w-10 bg-transparent text-center font-mono tabular-nums text-xs text-orange-300 font-semibold focus:outline-none"
                />
                <span className="text-[10px] text-slate-400 font-mono">PJ</span>
                <button
                  type="button"
                  aria-label="Sumar un partido al rango propio"
                  onClick={() =>
                    onChangeOwnCustomK(
                      Math.min(Math.max(1, maxGames), ownCustomK + 1)
                    )
                  }
                  className="p-0.5 text-slate-400 hover:text-white transition-colors"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
              {onChangeExcludeLatestInCustomK && (
                <button
                  type="button"
                  onClick={() => onChangeExcludeLatestInCustomK(!excludeLatestInCustomK)}
                  title="Activa para excluir el último partido disputado (como 03A/03B) y evitar que esa noche altere la media"
                  className={`px-2 py-1 text-[11px] rounded-md border transition-colors whitespace-nowrap ${
                    excludeLatestInCustomK
                      ? 'bg-orange-500/15 border-orange-500/40 text-orange-300 font-semibold'
                      : 'bg-[#0B1120] border-[#283548] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {excludeLatestInCustomK ? 'Sin último PJ ✓' : 'Incl. último PJ'}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export interface MetricPercentileInfo {
  percentile: number;
  label: string;
  deltaVsNba: number;
  nbaMean: number;
  barColorClass: string;
  badgeColorClass: string;
}

export function computePercentileAndDelta(
  val: number,
  allVals: number[],
  nbaMean: number,
  lowerIsBetter = false
): MetricPercentileInfo {
  const validVals = (allVals || []).filter((v) => Number.isFinite(v));
  if (validVals.length === 0 || !Number.isFinite(val)) {
    return {
      percentile: 50,
      label: 'Media',
      deltaVsNba: 0,
      nbaMean,
      barColorClass: 'bg-sky-400',
      badgeColorClass: 'text-slate-300',
    };
  }

  const deltaVsNba = val - nbaMean;
  const sorted = [...validVals].sort((a, b) => a - b);
  const count = sorted.length;
  let lowerCount = 0;
  for (let i = 0; i < count; i++) {
    if (sorted[i] < val) lowerCount++;
  }
  let pct = Math.round((lowerCount / Math.max(1, count)) * 100);
  pct = Math.max(1, Math.min(99, pct));

  if (lowerIsBetter) {
    pct = 100 - pct;
  }

  let label = `P${pct}`;
  let barColorClass = 'bg-sky-400';
  let badgeColorClass = 'text-sky-300';

  if (pct >= 95) {
    label = 'Top 5%';
    barColorClass = 'bg-emerald-400';
    badgeColorClass = 'text-emerald-300';
  } else if (pct >= 80) {
    label = `Top ${100 - pct}%`;
    barColorClass = 'bg-emerald-500';
    badgeColorClass = 'text-emerald-400';
  } else if (pct >= 60) {
    label = `P${pct}`;
    barColorClass = 'bg-sky-400';
    badgeColorClass = 'text-sky-300';
  } else if (pct >= 40) {
    label = `P${pct}`;
    barColorClass = 'bg-amber-400';
    badgeColorClass = 'text-amber-300';
  } else if (pct >= 20) {
    label = `P${pct}`;
    barColorClass = 'bg-orange-400';
    badgeColorClass = 'text-orange-300';
  } else {
    label = `Inf ${pct}%`;
    barColorClass = 'bg-rose-500';
    badgeColorClass = 'text-rose-300';
  }

  return {
    percentile: pct,
    label,
    deltaVsNba,
    nbaMean,
    barColorClass,
    badgeColorClass,
  };
}

interface KpiPercentileCardProps {
  label: string;
  value: string;
  numericVal: number;
  allLeagueVals: number[];
  nbaMean: number;
  helpKey?: string;
  decimals?: number;
  suffix?: string;
  signed?: boolean;
  lowerIsBetter?: boolean;
}

function KpiPercentileCard({
  label,
  value,
  numericVal,
  allLeagueVals,
  nbaMean,
  helpKey,
  decimals = 1,
  suffix = '',
  signed = false,
  lowerIsBetter = false,
}: KpiPercentileCardProps) {
  const info = computePercentileAndDelta(
    numericVal,
    allLeagueVals,
    nbaMean,
    lowerIsBetter
  );

  const deltaFormatted = formatMetricNumber(
    info.deltaVsNba,
    decimals,
    suffix,
    true
  );

  return (
    <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5 flex flex-col justify-between space-y-2.5 transition-all hover:border-[#334155] shadow-sm">
      <div className="flex items-center justify-between gap-1.5 text-xs">
        <span className="font-medium text-slate-300 truncate inline-flex items-center gap-1">
          <span>{label}</span>
          {helpKey && (
            <MetricInfoTooltip helpKey={helpKey} iconClassName="w-3.5 h-3.5" align="left" />
          )}
        </span>
        <span
          className={`text-[10px] font-mono font-semibold shrink-0 whitespace-nowrap ${info.badgeColorClass}`}
        >
          {info.label}
        </span>
      </div>

      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-100">
          {value}
        </span>
        <div className="text-right font-mono text-xs tabular-nums">
          <span
            className={
              Math.abs(info.deltaVsNba) < 0.05
                ? 'text-slate-400'
                : (info.deltaVsNba > 0 && !lowerIsBetter) ||
                  (info.deltaVsNba < 0 && lowerIsBetter)
                ? 'text-emerald-400 font-semibold'
                : 'text-rose-400 font-semibold'
            }
          >
            {deltaFormatted}
          </span>
          <span className="text-[10px] text-slate-400 block">vs Media NBA</span>
        </div>
      </div>

      <div className="w-full space-y-1">
        <div className="relative h-1.5 bg-[#0B1120] rounded-full overflow-hidden border border-[#1E293B]">
          <div
            className={`h-full rounded-full transition-all duration-300 ${info.barColorClass}`}
            style={{ width: `${info.percentile}%` }}
          />
        </div>
        <div className="flex justify-between text-[9.5px] text-slate-400 font-mono">
          <span>P0</span>
          <span>Media NBA: {nbaMean.toFixed(decimals)}{suffix}</span>
          <span>P100</span>
        </div>
      </div>
    </div>
  );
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
  onOpenTeamCapSheet,
  onOpenDraftClass,
}: EntityInspectorDrawerProps) {
  const { isV2, isV3 } = useThemeStyle();
  const { isMetricAllowed } = useExperienceMetrics();
  // Modal layout mode: wide popup (default), fullscreen, or side panel
  const [displayMode, setDisplayMode] =
    useState<'wide' | 'fullscreen' | 'sidebar'>('wide');

  // Top Tab Navigation state
  const [activeInspectorTab, setActiveInspectorTab] = useState<
    'overview' | 'charts' | 'gamelog' | 'career' | 'contract_draft' | 'roster' | 'nba_lab'
  >('overview');

  useEffect(() => {
    setActiveInspectorTab('overview');
  }, [entityType, entityId]);

  useEffect(() => {
    if (entityType !== 'player' || !entityId) return;
    if (!contractsData) onEnsureContractsLoaded?.();
    if (!draftData) onEnsureDraftLoaded?.();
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

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // Player Inspector configurable state
  const [samplePreset, setSamplePreset] =
    useState<PlayerSamplePreset>('season_2027');
  const [sliderCount, setSliderCount] = useState<number>(defaultPlayerMatchWindow);

  useEffect(() => {
    if (typeof defaultPlayerMatchWindow === 'number' && defaultPlayerMatchWindow > 0) {
      setSliderCount(defaultPlayerMatchWindow);
    }
  }, [defaultPlayerMatchWindow, entityId]);

  const [kpiRefMode, setKpiRefMode] = useState<InspectorReferenceMode>('nba');
  const [chartRefMode, setChartRefMode] =
    useState<InspectorReferenceMode>('own');

  const [ownBaselineMode, setOwnBaselineMode] =
    useState<OwnBaselineMode>('both_seasons');
  const [ownCustomK, setOwnCustomK] = useState<number>(25);
  const [chartOwnBaselineMode, setChartOwnBaselineMode] =
    useState<OwnBaselineMode>('prev_25_no_last');
  const [chartOwnCustomK, setChartOwnCustomK] = useState<number>(25);
  const [chartOwnExcludeLatest, setChartOwnExcludeLatest] =
    useState<boolean>(true);

  const [pChartKpiKey, setPChartKpiKey] = useState<string>('basic_pts');
  const [chartLayerId, setChartLayerId] = useState<NbaKpiLayerId>('basic');
  const [chartLayoutMode, setChartLayoutMode] = useState<
    'timeline' | 'parallel'
  >('timeline');
  const [parallelAlign, setParallelAlign] = useState<'opening' | 'recent'>(
    'opening'
  );
  const [hoveredChartIdx, setHoveredChartIdx] = useState<number | null>(null);

  const [selectedLogCols, setSelectedLogCols] =
    useState<string[]>(loadSavedLogColumns);
  const [showColSelector, setShowColSelector] = useState(false);
  const [showAllLogRows, setShowAllLogRows] = useState(false);

  const [dossier, setDossier] = useState<PlayerInspectorDossier | null>(null);
  const [loadingDossier, setLoadingDossier] = useState(false);

  // Team Inspector state
  const [tChartKpiKey, setTChartKpiKey] = useState<string>(
    experienceMode === 'simple' ? 'basic_diff' : 'adv_netRtg'
  );
  const [selectedTeamLogCols, setSelectedTeamLogCols] = useState<string[]>(
    loadSavedTeamLogColumns
  );
  const [showTeamColSelector, setShowTeamColSelector] = useState(false);
  const [showAllTeamLogRows, setShowAllTeamLogRows] = useState(false);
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

  const {
    sortKey: pLogSortKey,
    sortAsc: pLogSortAsc,
    toggleSort: togglePLogSort,
  } = useTableSort<string>('date', false, ['opponent', 'turnovers', 'fouls', 'tovRatioEst', 'tovPer36', 'pfPer36']);

  const {
    sortKey: tLogSortKey,
    sortAsc: tLogSortAsc,
    toggleSort: toggleTLogSort,
  } = useTableSort<string>('date', false, ['matchup', 'defRtg', 'pointsAgainst', 'tov', 'tovPct']);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_LOG_COLS_KEY,
        JSON.stringify(selectedLogCols)
      );
    } catch {
      // ignore storage errors
    }
  }, [selectedLogCols]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_TEAM_LOG_COLS_KEY,
        JSON.stringify(selectedTeamLogCols)
      );
    } catch {
      // ignore storage errors
    }
  }, [selectedTeamLogCols]);

  useEffect(() => {
    setChartLayerId(entityType === 'team' ? (experienceMode === 'simple' ? 'basic' : 'advanced') : 'basic');
  }, [entityType, entityId]);

  useEffect(() => {
    if (experienceMode === 'simple' && tChartKpiKey === 'adv_netRtg') {
      setTChartKpiKey('basic_diff');
    }
  }, [experienceMode, tChartKpiKey]);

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

  // Fetch multi-season dossier on player open so all 2025/26 + 2026/27 presets always have 100% of games
  useEffect(() => {
    setHoveredChartIdx(null);
    setShowAllLogRows(false);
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

  // Cached career history for active 2026-27 Career High / Franchise Record badges in Header & Resumen & KPIs
  const [playerCareerProfile, setPlayerCareerProfile] = useState<PlayerCareerProfile | null>(null);
  const [teamCareerHistory, setTeamCareerHistory] = useState<TeamCareerHistory | null>(null);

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

  const playerCareerHighKpis = useMemo(
    () => computeActivePlayerCareerHighKpis(playerCareerProfile),
    [playerCareerProfile]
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
      playerTeamInjuryImpact.beneficiaries.find(
        (b) => b.playerId === player.id
      ) || null
    );
  }, [player, playerInjury, playerTeamInjuryImpact]);

  const teamInjuryImpact = useMemo(() => {
    if (!team) return null;
    return injuriesIndex.byTeamAbbr.get(team.abbreviation.toUpperCase()) || null;
  }, [injuriesIndex, team]);

  // Advanced NBA.com Dossier state (shot zones, tracking, clutch, defense/hustle, playtypes, on/off, scoring, violations)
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
          console.error('Error fetching advanced team dossier:', err);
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
          console.error('Error fetching advanced player dossier:', err);
        } finally {
          if (!cancelled) setLoadingAdvanced(false);
        }
      })();
    }

    return () => {
      cancelled = true;
    };
  }, [entityType, entityId, team?.id, player?.id, basePlayer?.id]);

  const clientExtendedBenchmarks = useMemo(
    () => buildExtendedPlayerBenchmarks(players),
    [players]
  );

  const leaguePlayerStats = useMemo(() => {
    if (!players || players.length === 0) return {};
    const getCur = (p: any, getter: (g: any) => number) => {
      const s27 = (p.games || []).filter((g: any) => g.seasonLabel === '2026-27');
      if (s27.length === 0) return getter(p);
      const vals = s27.map(getter).filter((v: number) => Number.isFinite(v));
      return vals.length > 0 ? vals.reduce((a: number, b: number) => a + b, 0) / vals.length : getter(p);
    };
    return {
      pts: players.map((p) => getCur(p, (g) => g.points)),
      reb: players.map((p) => getCur(p, (g) => g.rebounds)),
      ast: players.map((p) => getCur(p, (g) => g.assists)),
      stl: players.map((p) => getCur(p, (g) => g.steals)),
      blk: players.map((p) => getCur(p, (g) => g.blocks)),
      fg3m: players.map((p) => getCur(p, (g) => g.fg3m)),
      fgPct: players.map((p) => p.fgPct || 0),
      fg3Pct: players.map((p) => p.fg3Pct || 0),
      usgEst: players.map((p) => p.usgAvg || 0),
      tsPct: players.map((p) => p.tsPct || 0),
      efgPct: players.map((p) => p.efgPct || 0),
      netRtg: players.map((p) => p.advanced?.netRtg || 0),
    };
  }, [players]);

  const leagueTeamStats = useMemo(() => {
    if (!teams || teams.length === 0) return {};
    return {
      efgPct: teams.map((t) => t.efgPct).filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0),
      tovPct: teams.map((t) => t.tovPct).filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0),
      orebPct: teams.map((t) => t.orebPct).filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0),
      ftRate: teams.map((t) => t.ftRate).filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0),
    };
  }, [teams]);

  const isOpen = Boolean(entityType && entityId && (player || team));

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // --- PLAYER ANALYTICS COMPUTATION ---
  const allPlayerGames: PlayerGameLog[] = player ? player.games : [];
  const totalAvailableGames = allPlayerGames.length;
  const count2027 = allPlayerGames.filter(
    (g) => g.seasonLabel === '2026-27'
  ).length;
  const count2026 = allPlayerGames.filter(
    (g) => g.seasonLabel === '2025-26'
  ).length;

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

  const chartOwnBaselineSelection = player
    ? resolveOwnBaselineSelection(
        allPlayerGames,
        sampleGames,
        chartOwnBaselineMode,
        chartOwnCustomK,
        latestLeagueDate2027,
        chartOwnExcludeLatest
      )
    : { games: [] as PlayerGameLog[], label: '', shortLabel: '' };

  const activeScopeBenchmarks: Record<string, PlayerInspectorBenchmarkItem> =
    dossier && dossier.player.id === entityId
      ? dossier.benchmarksByScope[sampleSelection.benchmarkScope] ||
        dossier.benchmarksByScope.continuous
      : clientExtendedBenchmarks;

  const handleSelectSamplePreset = (nextPreset: PlayerSamplePreset) => {
    setSamplePreset(nextPreset);
    setHoveredChartIdx(null);
    setShowAllLogRows(false);
    if (nextPreset === 'same_date_compare') {
      // Automatically pair 2026/27 sample up to today against same calendar date in 2025/26
      setOwnBaselineMode('same_date_2026');
      setChartOwnBaselineMode('same_date_2026');
      setKpiRefMode('own');
      setChartRefMode('own');
    }
  };

  // Determine which annual NBA.com tracking profile to show & its warning context
  const trackingContext = (() => {
    if (!player) return null;
    const adv27 =
      dossier?.player.id === entityId
        ? dossier.advanced2027 ??
          (count2027 > 0 ? player.advanced : undefined)
        : player.advanced;
    const adv26 =
      dossier?.player.id === entityId ? dossier.advanced2026 : undefined;

    if (samplePreset === 'season_2026' && adv26) {
      return {
        activeAdv: adv26,
        ownRefAdv: adv27,
        ownRefShort: '26/27 anual',
        seasonTag: '2025/26',
        shortTag: 'Temp. 25/26',
        benchMap:
          dossier?.player.id === entityId
            ? dossier.benchmarksByScope.s2026
            : activeScopeBenchmarks,
        showPartialWarning: false,
      };
    }

    const chosen = adv27 || adv26 || player.advanced;
    const isCurrent27 = Boolean(adv27 || (!adv26 && player.advanced));
    return {
      activeAdv: chosen,
      ownRefAdv: isCurrent27 ? adv26 : adv27,
      ownRefShort: isCurrent27 ? '25/26 anual' : '26/27 anual',
      seasonTag: isCurrent27 ? '2026/27 (en curso)' : '2025/26',
      shortTag: isCurrent27 ? 'Temp. en curso' : 'Temp. 25/26',
      benchMap:
        dossier?.player.id === entityId
          ? isCurrent27
            ? dossier.benchmarksByScope.s2027
            : dossier.benchmarksByScope.s2026
          : activeScopeBenchmarks,
      showPartialWarning: true,
    };
  })();

  // 10-Layer Chart Kpis & Series Resolution (for both Player and Team)
  const scopedChartCatalog = useMemo<InspectorNbaKpiDef[]>(
    () =>
      NBA_ALL_KPIS_CATALOG.filter(
        (k) =>
          (k.scope === 'both' || k.scope === (player ? 'player' : 'team')) &&
          isMetricAllowed(k.key)
      ),
    [player, isMetricAllowed]
  );

  const chartLayerKpis = useMemo(
    () => scopedChartCatalog.filter((k) => k.layer === chartLayerId),
    [scopedChartCatalog, chartLayerId]
  );

  const activeChartKpiKey = player ? pChartKpiKey : tChartKpiKey;
  const setActiveChartKpiKey = (k: string) => {
    if (player) setPChartKpiKey(k);
    else setTChartKpiKey(k);
  };

  const activeChartKpiDef = useMemo<InspectorNbaKpiDef>(() => {
    const found = NBA_ALL_KPIS_MAP[activeChartKpiKey];
    if (
      found &&
      (found.scope === 'both' || found.scope === (player ? 'player' : 'team')) &&
      isMetricAllowed(found.key)
    ) {
      return found;
    }
    return scopedChartCatalog[0] || NBA_ALL_KPIS_CATALOG[0];
  }, [activeChartKpiKey, player, scopedChartCatalog, isMetricAllowed]);

  useEffect(() => {
    if (
      scopedChartCatalog.length > 0 &&
      !scopedChartCatalog.some((k) => k.layer === chartLayerId)
    ) {
      setChartLayerId(activeChartKpiDef.layer);
    }
  }, [scopedChartCatalog, chartLayerId, activeChartKpiDef.layer]);

  const activeChartKpiMeta = useMemo(
    () => getKpiMeta(activeChartKpiDef, 'per_game'),
    [activeChartKpiDef]
  );

  const activeChartSeries = useMemo(
    () => resolveKpiGameSeries(activeChartKpiDef.key, player ? 'player' : 'team'),
    [activeChartKpiDef.key, player]
  );

  const chartLeagueBenchmarks = useMemo(
    () =>
      computeClientLeagueBenchmarks(
        player ? 'player' : 'team',
        players,
        teams,
        player
          ? playerAdvancedDossier?.leagueBenchmarks
          : teamAdvancedDossier?.leagueBenchmarks
      ),
    [
      player,
      players,
      teams,
      playerAdvancedDossier?.leagueBenchmarks,
      teamAdvancedDossier?.leagueBenchmarks,
    ]
  );

  const chartData = (() => {
    if (player && activeChartSeries?.playerGameValue && activeChartSeries?.playerSliceValue) {
      const chrono = [...sampleGames].reverse();
      const values = chrono.map((g) => activeChartSeries.playerGameValue!(g));

      let base = 0;
      let baseLabel = '';
      if (chartRefMode === 'nba') {
        const nb = chartLeagueBenchmarks[activeChartKpiDef.key];
        base = nb ? nb.mean : 0;
        baseLabel = `Media NBA (${formatMetricNumber(
          base,
          activeChartKpiMeta.decimals,
          activeChartKpiMeta.suffix,
          activeChartKpiMeta.signed
        )})`;
      } else {
        const refGames =
          chartOwnBaselineSelection.games.length > 0
            ? chartOwnBaselineSelection.games
            : allPlayerGames;
        base =
          refGames.length > 0
            ? activeChartSeries.playerSliceValue!(refGames)
            : 0;
        baseLabel = `Su media habitual · ${
          chartOwnBaselineSelection.shortLabel
        } (${formatMetricNumber(
          base,
          activeChartKpiMeta.decimals,
          activeChartKpiMeta.suffix,
          activeChartKpiMeta.signed
        )})`;
      }

      const pointsMeta = chrono.map((g, idx) => ({
        idx,
        dateLabel: formatShortDate(g.date),
        seasonShort: g.seasonLabel === '2026-27' ? '26/27' : '25/26',
        isCurrentSeason: g.seasonLabel === '2026-27',
        matchupLabel: `${g.isHome ? 'vs' : '@'} ${g.opponentAbbr}`,
        result: g.result,
        minutes: g.minutes,
        value: values[idx],
        formattedValue: formatMetricNumber(
          values[idx],
          activeChartKpiMeta.decimals,
          activeChartKpiMeta.suffix,
          activeChartKpiMeta.signed
        ),
        deltaFormatted: formatMetricNumber(
          values[idx] - base,
          activeChartKpiMeta.decimals,
          activeChartKpiMeta.suffix,
          true
        ),
      }));

      return { values, base, baseLabel, pointsMeta };
    }

    if (team && activeChartSeries?.teamGameValue && activeChartSeries?.teamSliceValue) {
      const recentChrono = [...team.games.slice(0, 28)].reverse();
      const values = recentChrono.map((g) => activeChartSeries.teamGameValue!(g));
      const nb = chartLeagueBenchmarks[activeChartKpiDef.key];
      const ownBase = activeChartSeries.teamSliceValue(team.games);
      const base = chartRefMode === 'nba' && nb ? nb.mean : ownBase;
      const baseLabel =
        chartRefMode === 'nba' && nb
          ? `Media NBA (${formatMetricNumber(
              base,
              activeChartKpiMeta.decimals,
              activeChartKpiMeta.suffix,
              activeChartKpiMeta.signed
            )})`
          : `Su media habitual (${formatMetricNumber(
              base,
              activeChartKpiMeta.decimals,
              activeChartKpiMeta.suffix,
              activeChartKpiMeta.signed
            )})`;
      const pointsMeta = recentChrono.map((g, idx) => ({
        idx,
        dateLabel: formatShortDate(g.date),
        seasonShort: g.seasonLabel === '2026-27' ? '26/27' : '25/26',
        isCurrentSeason: g.seasonLabel === '2026-27',
        matchupLabel: `${g.isHome ? 'vs' : '@'} ${g.opponentAbbr}`,
        result: g.result,
        minutes: 48,
        value: values[idx],
        formattedValue: formatMetricNumber(
          values[idx],
          activeChartKpiMeta.decimals,
          activeChartKpiMeta.suffix,
          activeChartKpiMeta.signed
        ),
        deltaFormatted: formatMetricNumber(
          values[idx] - base,
          activeChartKpiMeta.decimals,
          activeChartKpiMeta.suffix,
          true
        ),
      }));
      return {
        values,
        base,
        baseLabel,
        pointsMeta,
      };
    }

    return { values: [], base: 0, baseLabel: '', pointsMeta: [] };
  })();

  const parallelChartData = (() => {
    type ParallelSeriesPoint = {
      slot: number;
      seasonGameNum: number;
      value: number;
      formattedValue: string;
      dateLabel: string;
      matchupLabel: string;
      result: 'W' | 'L';
      minutes: number;
    };

    if (!player || !activeChartSeries?.playerGameValue || !activeChartSeries?.playerSliceValue) {
      return {
        slotCount: 0,
        series27: [] as ParallelSeriesPoint[],
        series26: [] as ParallelSeriesPoint[],
        bySlot27: new Map<number, ParallelSeriesPoint>(),
        bySlot26: new Map<number, ParallelSeriesPoint>(),
        mean27: null as number | null,
        mean26: null as number | null,
      };
    }

    const chrono27 = allPlayerGames
      .filter((g) => g.seasonLabel === '2026-27')
      .slice()
      .reverse();
    const chrono26 = allPlayerGames
      .filter((g) => g.seasonLabel === '2025-26')
      .slice()
      .reverse();

    const maxEither = Math.max(chrono27.length, chrono26.length);
    let targetSlots = 18;
    if (samplePreset === 'continuous_both' || samplePreset === 'season_2026') {
      targetSlots = Math.max(2, maxEither);
    } else if (
      samplePreset === 'season_2027' ||
      samplePreset === 'same_date_compare'
    ) {
      targetSlots = Math.max(
        2,
        chrono27.length > 1 ? chrono27.length : Math.min(18, maxEither)
      );
    } else {
      targetSlots = Math.max(
        2,
        Math.min(maxEither, Math.max(chrono27.length, effectiveSliderCount))
      );
    }

    const sub27 =
      parallelAlign === 'opening'
        ? chrono27.slice(0, targetSlots)
        : chrono27.slice(Math.max(0, chrono27.length - targetSlots));
    const sub26 =
      parallelAlign === 'opening'
        ? chrono26.slice(0, targetSlots)
        : chrono26.slice(Math.max(0, chrono26.length - targetSlots));

    const slotCount = Math.max(sub27.length, sub26.length);

    const buildSeries = (
      subset: PlayerGameLog[],
      fullSeasonLen: number
    ): ParallelSeriesPoint[] => {
      const slotOffset =
        parallelAlign === 'recent' ? Math.max(0, slotCount - subset.length) : 0;
      const gameNumOffset =
        parallelAlign === 'recent'
          ? Math.max(0, fullSeasonLen - subset.length)
          : 0;
      return subset.map((g, idx) => {
        const val = activeChartSeries.playerGameValue!(g);
        return {
          slot: slotOffset + idx,
          seasonGameNum: gameNumOffset + idx + 1,
          value: val,
          formattedValue: formatMetricNumber(
            val,
            activeChartKpiMeta.decimals,
            activeChartKpiMeta.suffix,
            activeChartKpiMeta.signed
          ),
          dateLabel: formatShortDate(g.date),
          matchupLabel: `${g.isHome ? 'vs' : '@'} ${g.opponentAbbr}`,
          result: g.result,
          minutes: g.minutes,
        };
      });
    };

    const series27 = buildSeries(sub27, chrono27.length);
    const series26 = buildSeries(sub26, chrono26.length);

    const bySlot27 = new Map<number, ParallelSeriesPoint>();
    series27.forEach((p) => bySlot27.set(p.slot, p));
    const bySlot26 = new Map<number, ParallelSeriesPoint>();
    series26.forEach((p) => bySlot26.set(p.slot, p));

    const mean27 =
      sub27.length > 0 ? activeChartSeries.playerSliceValue!(sub27) : null;
    const mean26 =
      sub26.length > 0 ? activeChartSeries.playerSliceValue!(sub26) : null;

    return {
      slotCount,
      series27,
      series26,
      bySlot27,
      bySlot26,
      mean27,
      mean26,
    };
  })();

  const sampleMeans = useMemo(() => {
    if (!player || sampleGames.length === 0) return {} as Record<string, number>;
    const totalFga = sampleGames.reduce((s, g) => s + (g.fga || 0), 0);
    const totalFgm = sampleGames.reduce((s, g) => s + (g.fgm || 0), 0);
    const totalFg3a = sampleGames.reduce((s, g) => s + (g.fg3a || 0), 0);
    const totalFg3m = sampleGames.reduce((s, g) => s + (g.fg3m || 0), 0);
    const totalFta = sampleGames.reduce((s, g) => s + (g.fta || 0), 0);
    const totalPts = sampleGames.reduce((s, g) => s + (g.points || 0), 0);

    return {
      points: mean(sampleGames.map((g) => g.points)),
      rebounds: mean(sampleGames.map((g) => g.rebounds)),
      assists: mean(sampleGames.map((g) => g.assists)),
      steals: mean(sampleGames.map((g) => g.steals)),
      blocks: mean(sampleGames.map((g) => g.blocks)),
      fg3m: mean(sampleGames.map((g) => g.fg3m)),
      fgPct: totalFga > 0 ? (totalFgm / totalFga) * 100 : 0,
      fg3Pct: totalFg3a > 0 ? (totalFg3m / totalFg3a) * 100 : 0,
      usgEst: mean(sampleGames.map((g) => g.usgEst)),
      tsPct: totalFga + 0.44 * totalFta > 0 ? (totalPts / (2 * (totalFga + 0.44 * totalFta))) * 100 : 0,
      efgPct: mean(sampleGames.map((g) => g.efgPct)),
    };
  }, [player, sampleGames]);

  const leaguePlayerMeans = useMemo(() => {
    const stats = leaguePlayerStats;
    return {
      pts: mean(stats.pts || []),
      reb: mean(stats.reb || []),
      ast: mean(stats.ast || []),
      stl: mean(stats.stl || []),
      blk: mean(stats.blk || []),
      fg3m: mean(stats.fg3m || []),
      fgPct: mean(stats.fgPct || []),
      fg3Pct: mean(stats.fg3Pct || []),
      usgEst: mean(stats.usgEst || []),
      tsPct: mean((stats.tsPct || []).filter((v): v is number => v !== undefined)),
      efgPct: mean((stats.efgPct || []).filter((v): v is number => v !== undefined)),
      netRtg: mean((stats.netRtg || []).filter((v): v is number => v !== undefined)),
    };
  }, [leaguePlayerStats]);

  const inspectorKpiCtx: InspectorKpiContext = useMemo(
    () => ({
      entityType: player ? 'player' : 'team',
      statScale,
      player,
      team,
      playerDossier: playerAdvancedDossier,
      teamDossier: teamAdvancedDossier,
    }),
    [player, team, statScale, playerAdvancedDossier, teamAdvancedDossier]
  );

  // Dynamic Situational Splits (governed by sampleGames for player)
  const playerContextualSplits = useMemo(() => {
    if (!player) return [];
    const buildSplitCard = (
      title: string,
      subset: PlayerGameLog[],
      showRecord = true
    ) => {
      if (subset.length === 0) {
        return {
          title,
          countLabel: '0 PJ',
          primaryLine: 'Sin partidos en este tramo',
          secondaryLine: '—',
        };
      }
      const wins = subset.filter((g) => g.result === 'W').length;
      const losses = subset.length - wins;
      const pts = PLAYER_METRICS_MAP.points.sliceValue(subset);
      const reb = PLAYER_METRICS_MAP.rebounds.sliceValue(subset);
      const ast = PLAYER_METRICS_MAP.assists.sliceValue(subset);
      const ts = PLAYER_METRICS_MAP.tsPct.sliceValue(subset);
      const pm = PLAYER_METRICS_MAP.plusMinus.sliceValue(subset);

      return {
        title,
        countLabel: showRecord
          ? `${subset.length} PJ · ${wins}-${losses}`
          : `${subset.length} PJ`,
        primaryLine: `${pts.toFixed(1)} PTS · ${reb.toFixed(
          1
        )} REB · ${ast.toFixed(1)} AST`,
        secondaryLine: `${ts.toFixed(1)}% TS · ${formatMetricNumber(
          pm,
          1,
          '',
          true
        )} +/-`,
      };
    };

    return [
      buildSplitCard(
        'En Casa',
        sampleGames.filter((g) => g.isHome),
        true
      ),
      buildSplitCard(
        'Fuera de Casa',
        sampleGames.filter((g) => !g.isHome),
        true
      ),
      buildSplitCard(
        'Con Descanso (≥1d)',
        sampleGames.filter((g) => !g.isBackToBack),
        true
      ),
      buildSplitCard(
        'Back-to-Back (0d)',
        sampleGames.filter((g) => g.isBackToBack),
        true
      ),
      buildSplitCard(
        'En Victorias',
        sampleGames.filter((g) => g.result === 'W'),
        false
      ),
      buildSplitCard(
        'En Derrotas',
        sampleGames.filter((g) => g.result === 'L'),
        false
      ),
    ];
  }, [player, sampleGames]);

  // Takeaways over active sample
  const takeaways = useMemo(() => {
    if (player) {
      const scopedPlayer: PlayerSummary = {
        ...player,
        games: sampleGames.length >= 2 ? sampleGames : allPlayerGames,
      };
      return experienceMode === 'simple'
        ? computePlainPlayerTakeaways(scopedPlayer, windowSize, benchmarks)
        : computePlayerTakeaways(scopedPlayer, windowSize);
    }
    if (team) {
      return experienceMode === 'simple'
        ? computePlainTeamTakeaways(team, windowSize, benchmarks)
        : computeTeamTakeaways(team, windowSize);
    }
    return [];
  }, [player, sampleGames, allPlayerGames, team, experienceMode, windowSize, benchmarks]);

  // --- TEAM INSPECTOR DEAN OLIVER FOUR FACTORS (with real boxscore fallback) ---
  const teamDeanFactors = useMemo(() => {
    if (!team) return { efgPct: 0, tovPct: 0, orebPct: 0, ftRate: 0 };
    const sumFgm = team.games.reduce((s, g) => s + (g.fgm || 0), 0);
    const sumFga = team.games.reduce((s, g) => s + (g.fga || 0), 0);
    const sumFg3m = team.games.reduce((s, g) => s + (g.fg3m || 0), 0);
    const sumFta = team.games.reduce((s, g) => s + (g.fta || 0), 0);
    const sumTov = team.games.reduce((s, g) => s + (g.tov || 0), 0);
    const sumOreb = team.games.reduce((s, g) => s + (g.oreb || 0), 0);

    const efg =
      typeof team.efgPct === 'number' && team.efgPct > 0
        ? team.efgPct
        : typeof team.advanced?.efgPct === 'number' && team.advanced.efgPct > 0
        ? team.advanced.efgPct
        : sumFga > 0
        ? round1(((sumFgm + 0.5 * sumFg3m) / sumFga) * 100)
        : 0;

    const poss = sumFga + 0.44 * sumFta + sumTov;
    const tov =
      typeof team.tovPct === 'number' && team.tovPct > 0
        ? team.tovPct
        : typeof team.advanced?.tovPct === 'number' && team.advanced.tovPct > 0
        ? team.advanced.tovPct
        : poss > 0
        ? round1((sumTov / poss) * 100)
        : 0;

    const oreb =
      typeof team.orebPct === 'number' && team.orebPct > 0
        ? team.orebPct
        : typeof team.advanced?.orebPct === 'number' && team.advanced.orebPct > 0
        ? team.advanced.orebPct
        : team.games.length > 0 && sumFga > 0
        ? round1((sumOreb / (sumOreb + Math.max(1, sumFga * 0.34))) * 100)
        : 0;

    const ftr =
      typeof team.ftRate === 'number' && team.ftRate > 0
        ? team.ftRate
        : sumFga > 0
        ? Math.round((sumFta / sumFga) * 1000) / 1000
        : 0;

    return { efgPct: efg, tovPct: tov, orebPct: oreb, ftRate: ftr };
  }, [team]);

  const teamSplits = useMemo(() => {
    if (!team) return [];
    const home = team.games.filter((g) => g.isHome);
    const away = team.games.filter((g) => !g.isHome);
    const b2b = team.games.filter((g) => g.isBackToBack);
    const rest = team.games.filter((g) => !g.isBackToBack);
    if (experienceMode === 'simple') {
      return [
        {
          label: `En Casa (${team.homeRecord})`,
          value: home.length
            ? `${formatSigned(mean(home.map((g) => g.differential)))} pts margen`
            : '—',
        },
        {
          label: `Fuera (${team.roadRecord})`,
          value: away.length
            ? `${formatSigned(mean(away.map((g) => g.differential)))} pts margen`
            : '—',
        },
        {
          label: `Con descanso (${rest.length} PJ)`,
          value: rest.length
            ? `${formatSigned(mean(rest.map((g) => g.differential)))} pts margen`
            : '—',
        },
        {
          label: `Sin descanso (${b2b.length} PJ)`,
          value: b2b.length
            ? `${formatSigned(mean(b2b.map((g) => g.differential)))} pts margen`
            : '—',
        },
      ];
    }
    return [
      {
        label: `Casa (${team.homeRecord})`,
        value: home.length
          ? `${formatSigned(mean(home.map((g) => g.netRtg)))} NetRtg`
          : '—',
      },
      {
        label: `Fuera (${team.roadRecord})`,
        value: away.length
          ? `${formatSigned(mean(away.map((g) => g.netRtg)))} NetRtg`
          : '—',
      },
      {
        label: `Descansado (${rest.length} PJ)`,
        value: rest.length
          ? `${formatSigned(mean(rest.map((g) => g.netRtg)))} NetRtg`
          : '—',
      },
      {
        label: `Back-to-Back (${b2b.length} PJ)`,
        value: b2b.length
          ? `${formatSigned(mean(b2b.map((g) => g.netRtg)))} NetRtg`
          : '—',
      },
    ];
  }, [team, experienceMode]);

  if (!entityType || !entityId || (!player && !team)) {
    return null;
  }

  const wKey = `${entityType}:${entityId}`;
  const isWatched = watchlistIds.has(wKey);

  // SVG Geometry for Trend Chart (Timeline & Parallel Season Modes)
  const svgW = 620;
  const svgH = 175;
  const padX = 45;
  const padY = 28;
  const vals = chartData.values;
  const minVal = vals.length ? Math.min(...vals, chartData.base) : 0;
  const maxVal = vals.length ? Math.max(...vals, chartData.base) : 10;
  const rawSpan = maxVal - minVal;
  const span = rawSpan > 0 ? rawSpan : Math.max(1, Math.abs(maxVal) * 0.2 || 2);

  const toX = (i: number) =>
    vals.length <= 1
      ? svgW / 2
      : padX + (i / (vals.length - 1)) * (svgW - padX * 2);
  const toY = (v: number) =>
    svgH - padY - ((v - minVal) / span) * (svgH - padY * 2);

  const baseLineY = toY(chartData.base);

  // Split timeline polyline into contiguous same-season segments (no offseason bridge line)
  const seasonSegments: Array<{
    isCurrentSeason: boolean;
    pointsAttr: string;
    count: number;
  }> = [];
  for (let i = 0; i < vals.length; i++) {
    const isCurr = Boolean(chartData.pointsMeta[i]?.isCurrentSeason);
    const coord = `${toX(i)},${toY(vals[i])}`;
    const prevSeg = seasonSegments[seasonSegments.length - 1];
    if (prevSeg && prevSeg.isCurrentSeason === isCurr) {
      prevSeg.pointsAttr += ` ${coord}`;
      prevSeg.count += 1;
    } else {
      seasonSegments.push({
        isCurrentSeason: isCurr,
        pointsAttr: coord,
        count: 1,
      });
    }
  }

  // Compute exact X coordinates where season changes (e.g. 2025-26 -> 2026-27)
  const seasonTransitions: Array<{
    x: number;
    leftLabel: string;
    rightLabel: string;
    leftCurrent: boolean;
    rightCurrent: boolean;
  }> = [];
  for (let i = 1; i < chartData.pointsMeta.length; i++) {
    const prevMeta = chartData.pointsMeta[i - 1];
    const currMeta = chartData.pointsMeta[i];
    if (prevMeta.isCurrentSeason !== currMeta.isCurrentSeason) {
      seasonTransitions.push({
        x: (toX(i - 1) + toX(i)) / 2,
        leftLabel: prevMeta.seasonShort,
        rightLabel: currMeta.seasonShort,
        leftCurrent: prevMeta.isCurrentSeason,
        rightCurrent: currMeta.isCurrentSeason,
      });
    }
  }

  const sampleCount26 = chartData.pointsMeta.filter(
    (p) => !p.isCurrentSeason
  ).length;
  const sampleCount27 = chartData.pointsMeta.filter(
    (p) => p.isCurrentSeason
  ).length;

  const activePointMeta =
    hoveredChartIdx !== null && chartData.pointsMeta[hoveredChartIdx]
      ? chartData.pointsMeta[hoveredChartIdx]
      : chartData.pointsMeta[chartData.pointsMeta.length - 1] || null;

  // Parallel Mode SVG Geometry (2 seasons sharing the same X-axis)
  const parallelAllValues: number[] = [
    ...parallelChartData.series27.map((p) => p.value),
    ...parallelChartData.series26.map((p) => p.value),
    ...(parallelChartData.mean27 !== null ? [parallelChartData.mean27] : []),
    ...(parallelChartData.mean26 !== null ? [parallelChartData.mean26] : []),
  ];
  const pMinVal = parallelAllValues.length ? Math.min(...parallelAllValues) : 0;
  const pMaxVal = parallelAllValues.length
    ? Math.max(...parallelAllValues)
    : 10;
  const pRawSpan = pMaxVal - pMinVal;
  const pSpan =
    pRawSpan > 0 ? pRawSpan : Math.max(1, Math.abs(pMaxVal) * 0.2 || 2);

  const pToX = (slot: number) =>
    parallelChartData.slotCount <= 1
      ? svgW / 2
      : padX +
        (slot / (parallelChartData.slotCount - 1)) * (svgW - padX * 2);
  const pToY = (v: number) =>
    svgH - padY - ((v - pMinVal) / pSpan) * (svgH - padY * 2);

  const parallelPoints27 = parallelChartData.series27
    .map((p) => `${pToX(p.slot)},${pToY(p.value)}`)
    .join(' ');
  const parallelPoints26 = parallelChartData.series26
    .map((p) => `${pToX(p.slot)},${pToY(p.value)}`)
    .join(' ');

  const defaultParallelSlot =
    parallelAlign === 'opening' && parallelChartData.series27.length > 0
      ? parallelChartData.series27[parallelChartData.series27.length - 1].slot
      : Math.max(0, parallelChartData.slotCount - 1);

  const activeParallelSlot =
    hoveredChartIdx !== null &&
    hoveredChartIdx >= 0 &&
    hoveredChartIdx < parallelChartData.slotCount
      ? hoveredChartIdx
      : defaultParallelSlot;

  const activeParallel27 =
    parallelChartData.bySlot27.get(activeParallelSlot) || null;
  const activeParallel26 =
    parallelChartData.bySlot26.get(activeParallelSlot) || null;

  // Game log active columns & rows
  const activeLogColumnDefs = selectedLogCols
    .map((k) => PLAYER_LOG_COLUMNS_MAP[k])
    .filter(Boolean);

  const recentPlayerGameKeySet = new Set(
    sampleGames.slice(0, windowSize).map((g) => `${g.eventId}-${g.date}`)
  );

  const sortedPlayerLogGames = pLogSortKey
    ? sortRows(
        sampleGames,
        (g) => resolvePlayerLogGameSortValue(g, pLogSortKey),
        pLogSortAsc
      )
    : sampleGames;

  const visiblePlayerLogGames = showAllLogRows
    ? sortedPlayerLogGames
    : sortedPlayerLogGames.slice(0, 35);

  const activeTeamColumnDefs = selectedTeamLogCols
    .map((k) => TEAM_LOG_COLUMNS_MAP[k])
    .filter(Boolean);

  const baseTeamGames = team ? team.games : [];
  const recentTeamEventIdSet = new Set(
    baseTeamGames.slice(0, windowSize).map((g) => g.eventId)
  );
  const sortedTeamLogGames = tLogSortKey
    ? sortRows(
        baseTeamGames,
        (g) => {
          if (tLogSortKey === 'date') return g.date;
          if (tLogSortKey === 'matchup') return `${g.opponentAbbr} ${g.result}`;
          const colDef = TEAM_LOG_COLUMNS_MAP[tLogSortKey];
          return colDef ? colDef.sortValue(g) : g.date;
        },
        tLogSortAsc
      )
    : baseTeamGames;

  const visibleTeamLogGames = showAllTeamLogRows
    ? sortedTeamLogGames
    : sortedTeamLogGames.slice(0, 35);

  const handleToggleLogColumn = (colKey: string) => {
    setSelectedLogCols((prev) => {
      if (prev.includes(colKey)) {
        if (prev.length <= 1) return prev;
        return prev.filter((k) => k !== colKey);
      }
      if (prev.length >= MAX_PLAYER_LOG_COLUMNS) return prev;
      // Preserve logical catalog order
      const nextSet = new Set([...prev, colKey]);
      return PLAYER_GAME_LOG_COLUMNS.filter((c) => nextSet.has(c.key)).map(
        (c) => c.key
      );
    });
  };

  const handleToggleTeamLogColumn = (colKey: string) => {
    setSelectedTeamLogCols((prev) => {
      if (prev.includes(colKey)) {
        if (prev.length <= 1) return prev;
        return prev.filter((k) => k !== colKey);
      }
      if (prev.length >= MAX_TEAM_LOG_COLUMNS) return prev;
      const nextSet = new Set([...prev, colKey]);
      return TEAM_GAME_LOG_COLUMNS.filter((c) => nextSet.has(c.key)).map(
        (c) => c.key
      );
    });
  };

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
                      {activeCareerHighSummary.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveInspectorTab('career')}
                          title={`Promediando ${
                            entityType === 'player' ? 'Career High' : 'Récord Histórico'
                          } en 2026-27: ${activeCareerHighSummary
                            .map(
                              (b) =>
                                `${b.shortLabel} (${b.currentFormatted} vs ant. ${b.prevBestFormatted})`
                            )
                            .join(' · ')}. Pulsa para ver Trayectoria & Highs.`}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/35 hover:bg-amber-500/25 transition-colors shrink-0"
                        >
                          <Crown className="w-3 h-3 text-amber-400 shrink-0" />
                          <span>
                            {entityType === 'player' ? 'CH' : 'RH'} 26-27:{' '}
                            {activeCareerHighSummary
                              .slice(0, 3)
                              .map((b) => b.shortLabel)
                              .join('·')}
                            {activeCareerHighSummary.length > 3
                              ? ` +${activeCareerHighSummary.length - 3}`
                              : ''}
                          </span>
                        </button>
                      )}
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
                className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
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

              <button
                type="button"
                onClick={() => {
                  onOpenInComparator(entityType, entityId);
                  onClose();
                }}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-orange-500 text-slate-950 rounded-lg hover:bg-orange-400 transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>Comparar tramos</span>
              </button>

            </div>
          </div>


          {/* Mobile Action Row (< sm) */}
          <div className="grid grid-cols-2 gap-1.5 sm:hidden pt-1">
            <button
              type="button"
              onClick={() => onToggleWatchlist(wKey)}
              className={`min-h-[40px] inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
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

            <button
              type="button"
              onClick={() => {
                onOpenInComparator(entityType, entityId);
                onClose();
              }}
              className="min-h-[40px] inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-semibold bg-orange-500 text-slate-950 rounded-lg active:scale-[0.98] transition-all whitespace-nowrap"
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
              {/* TAB 2: GRÁFICOS & EVOLUCIÓN (Jugador) */}
              {activeInspectorTab === 'charts' && (
                <section className="space-y-4">
                  {/* Sample range slider & presets for charts */}
                  <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-200">
                        Muestra de partidos y rango temporal (Gráficos)
                      </span>
                      <span className="text-xs font-mono text-orange-400 font-medium">
                        {sampleSelection.titleShort}
                      </span>
                    </div>
                    {/* Slider Control for exact game count */}
                    <div className="flex items-center gap-3 pt-0.5">
                      <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">
                        Nº partidos:
                      </span>
                      <button
                        type="button"
                        aria-label="Restar un partido a la muestra"
                        disabled={totalAvailableGames <= 1}
                        onClick={() => {
                          setSamplePreset('slider');
                          setSliderCount(Math.max(1, effectiveSliderCount - 1));
                        }}
                        className="p-1.5 rounded-md bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-white disabled:opacity-40 transition-colors shrink-0"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="range"
                        aria-label="Elegir número de partidos en la muestra"
                        min={1}
                        max={Math.max(1, totalAvailableGames)}
                        value={
                          samplePreset === 'slider'
                            ? effectiveSliderCount
                            : Math.max(1, sampleGames.length || 1)
                        }
                        onChange={(e) => {
                          const next = parseInt(e.target.value, 10);
                          if (!Number.isNaN(next)) {
                            setSamplePreset('slider');
                            setSliderCount(next);
                            setHoveredChartIdx(null);
                          }
                        }}
                        className="w-full h-1.5 bg-[#0B1120] rounded-lg accent-orange-500 cursor-pointer"
                      />
                      <button
                        type="button"
                        aria-label="Sumar un partido a la muestra"
                        disabled={totalAvailableGames <= 1}
                        onClick={() => {
                          setSamplePreset('slider');
                          setSliderCount(
                            Math.min(totalAvailableGames, effectiveSliderCount + 1)
                          );
                        }}
                        className="p-1.5 rounded-md bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-white disabled:opacity-40 transition-colors shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-mono tabular-nums text-xs font-semibold text-slate-100 min-w-[64px] text-right whitespace-nowrap shrink-0">
                        {samplePreset === 'slider'
                          ? `${effectiveSliderCount} / ${totalAvailableGames}`
                          : `${sampleGames.length} PJ`}
                      </span>
                    </div>
                    {/* Predefined Range Presets */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#1E293B]">
                      {(
                        [
                          {
                            id: 'slider',
                            label: `Últimos ${effectiveSliderCount} PJ (Slider)`,
                          },
                          {
                            id: 'season_2026',
                            label: `Temporada 2025/26 (${count2026})`,
                          },
                          {
                            id: 'season_2027',
                            label: `Temporada 2026/27 (${count2027})`,
                          },
                          {
                            id: 'continuous_both',
                            label: 'Temporada 2025/26 completa + 2026/27',
                          },
                          {
                            id: 'same_date_compare',
                            label: 'Misma fecha temporada 2025/26 y 2026/27',
                          },
                        ] as const
                      ).map((preset) => {
                        const active = samplePreset === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => handleSelectSamplePreset(preset.id)}
                            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                              active
                                ? 'bg-orange-500 text-slate-950 border-orange-500 font-semibold'
                                : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:text-white hover:border-slate-600'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
              {/* SECTION 1 (FIRST): Evolución temporal o distribución NBA en 10 Capas */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div>
                    <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                      <span>
                        {!activeChartSeries
                          ? `Distribución NBA y comparativa: ${activeChartKpiDef.label}`
                          : chartLayoutMode === 'timeline'
                          ? `Evolución en ${sampleSelection.titleShort.toLowerCase()}`
                          : `Evolución comparada 26/27 vs 25/26 (${parallelChartData.slotCount} PJ)`}
                      </span>
                      <MetricInfoTooltip
                        helpKey={activeChartKpiDef.helpKey}
                        fallbackTitle={activeChartKpiDef.label}
                        align="left"
                      />
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                      {!activeChartSeries ? (
                        <span>
                          Métrica oficial agregada de temporada NBA.com (con media NBA y desviación estándar)
                        </span>
                      ) : chartLayoutMode === 'timeline' ? (
                        <>
                          {sampleCount26 > 0 && (
                            <span className="inline-flex items-center gap-1.5">
                              <span className="inline-block w-3 h-0.5 bg-sky-400" />
                              <span className="w-2 h-2 rounded-full bg-[#082F49] border border-sky-400 -ml-2.5 mr-0.5" />
                              <span className="text-sky-300 font-medium">
                                2025/26
                              </span>
                              <span className="font-mono tabular-nums text-slate-400">
                                ({sampleCount26} PJ)
                              </span>
                            </span>
                          )}
                          {sampleCount27 > 0 && (
                            <span className="inline-flex items-center gap-1.5">
                              <span className="inline-block w-3 h-0.5 bg-orange-500" />
                              <span className="w-2 h-2 rounded-full bg-orange-500 border border-orange-300 -ml-2.5 mr-0.5" />
                              <span className="text-orange-300 font-medium">
                                2026/27
                              </span>
                              <span className="font-mono tabular-nums text-slate-400">
                                ({sampleCount27} PJ)
                              </span>
                            </span>
                          )}
                          {seasonTransitions.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-slate-400">
                              <span className="inline-block h-3 border-l border-dashed border-slate-400" />
                              <span>Cambio de curso</span>
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="inline-block w-3 h-0.5 bg-orange-500" />
                            <span className="text-orange-300 font-medium">
                              2026/27 ({parallelChartData.series27.length} PJ)
                            </span>
                            {parallelChartData.mean27 !== null && (
                              <span className="font-mono tabular-nums text-slate-400">
                                · Media{' '}
                                {formatMetricNumber(
                                  parallelChartData.mean27,
                                  activeChartKpiMeta.decimals,
                                  activeChartKpiMeta.suffix,
                                  activeChartKpiMeta.signed
                                )}
                              </span>
                            )}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="inline-block w-3 h-0.5 bg-sky-400" />
                            <span className="text-sky-300 font-medium">
                              2025/26 ({parallelChartData.series26.length} PJ)
                            </span>
                            {parallelChartData.mean26 !== null && (
                              <span className="font-mono tabular-nums text-slate-400">
                                · Media{' '}
                                {formatMetricNumber(
                                  parallelChartData.mean26,
                                  activeChartKpiMeta.decimals,
                                  activeChartKpiMeta.suffix,
                                  activeChartKpiMeta.signed
                                )}
                              </span>
                            )}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Chart Disposition Switch when per-game series is available */}
                  {activeChartSeries && (
                    <div className="inline-flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setChartLayoutMode('timeline');
                          setHoveredChartIdx(null);
                        }}
                        className={`px-2.5 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap ${
                          chartLayoutMode === 'timeline'
                            ? 'bg-[#1E293B] text-slate-100 font-semibold'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Secuencia continua
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setChartLayoutMode('parallel');
                          setHoveredChartIdx(null);
                        }}
                        className={`px-2.5 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap ${
                          chartLayoutMode === 'parallel'
                            ? 'bg-orange-500 text-slate-950 font-semibold'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        2 líneas (26/27 vs 25/26)
                      </button>
                    </div>
                  )}
                </div>

                {/* Secondary Reference / Alignment Controls */}
                {activeChartSeries && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {chartLayoutMode === 'timeline' ? (
                      <>
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                          <span>Línea punteada: {chartData.baseLabel}</span>
                          {chartRefMode === 'own' && (
                            <MetricInfoTooltip
                              helpKey="chartOwnBaseline"
                              align="left"
                              iconClassName="w-3.5 h-3.5"
                            />
                          )}
                        </span>
                        <ReferenceSelectorBar
                          mode={chartRefMode}
                          onChangeMode={setChartRefMode}
                          ownMode={chartOwnBaselineMode}
                          onChangeOwnMode={setChartOwnBaselineMode}
                          ownCustomK={chartOwnCustomK}
                          maxGames={totalAvailableGames}
                          onChangeOwnCustomK={setChartOwnCustomK}
                          ownShortLabel={chartOwnBaselineSelection.shortLabel}
                          ownLabelOverride="Su media habitual"
                          excludeLatestInCustomK={chartOwnExcludeLatest}
                          onChangeExcludeLatestInCustomK={setChartOwnExcludeLatest}
                        />
                      </>
                    ) : (
                      <>
                        <span className="text-[11px] text-slate-400">
                          Ambas temporadas comparten el mismo eje horizontal de
                          partidos
                        </span>
                        <div className="inline-flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
                          <button
                            type="button"
                            onClick={() => {
                              setParallelAlign('opening');
                              setHoveredChartIdx(null);
                            }}
                            className={`px-2 py-1 text-[11px] rounded-md transition-colors whitespace-nowrap ${
                              parallelAlign === 'opening'
                                ? 'bg-[#1E293B] text-orange-300 font-semibold'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            Mismo inicio (PJ 1→N)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setParallelAlign('recent');
                              setHoveredChartIdx(null);
                            }}
                            className={`px-2 py-1 text-[11px] rounded-md transition-colors whitespace-nowrap ${
                              parallelAlign === 'recent'
                                ? 'bg-[#1E293B] text-orange-300 font-semibold'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            Últimos PJ de cada curso
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}

                <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5 space-y-3">
                  {!activeChartSeries ? (
                    <NbaAggregateDistributionChart
                      activeKpi={activeChartKpiDef}
                      layerKpis={chartLayerKpis}
                      ctx={inspectorKpiCtx}
                      statScale={statScale}
                      leagueBenchmarks={chartLeagueBenchmarks}
                      onSelectKpiKey={(k) => {
                        setActiveChartKpiKey(k);
                        setHoveredChartIdx(null);
                      }}
                      entityName={player.name}
                    />
                  ) : (
                    <>
                      {/* Live Point / Dual-Season Readout Header */}
                      {chartLayoutMode === 'timeline' ? (
                        activePointMeta &&
                        vals.length > 0 && (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs pb-2 border-b border-[#1E293B]">
                            <div className="flex items-center gap-1.5 text-slate-300">
                              <span
                                className={`font-mono font-semibold ${
                                  activePointMeta.isCurrentSeason
                                    ? 'text-orange-300'
                                    : 'text-sky-300'
                                }`}
                              >
                                {activePointMeta.seasonShort}
                              </span>
                              <span className="text-slate-600">·</span>
                              <span className="font-mono text-slate-400">
                                {activePointMeta.dateLabel}
                              </span>
                              <span className="text-slate-600">·</span>
                              <span
                                className={
                                  activePointMeta.result === 'W'
                                    ? 'text-emerald-400 font-semibold'
                                    : 'text-rose-400 font-semibold'
                                }
                              >
                                {activePointMeta.result}
                              </span>
                              <span>{activePointMeta.matchupLabel}</span>
                              <span className="text-slate-600">·</span>
                              <span className="font-mono text-slate-400">
                                {activePointMeta.minutes} MIN
                              </span>
                            </div>

                            <div className="flex items-center gap-2 font-mono tabular-nums">
                              <span className="font-semibold text-slate-100">
                                {activeChartKpiDef.shortLabel}:{' '}
                                {activePointMeta.formattedValue}
                              </span>
                              <span className="text-slate-400">
                                ({activePointMeta.deltaFormatted} vs línea)
                              </span>
                            </div>
                          </div>
                        )
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs pb-2 border-b border-[#1E293B]">
                          <div className="flex items-center gap-2 font-mono tabular-nums text-slate-300">
                            <span className="font-semibold text-slate-200">
                              Tramo #{activeParallelSlot + 1}
                            </span>
                            <span className="text-slate-600">·</span>
                            <span className="text-orange-300">
                              26/27:{' '}
                              {activeParallel27
                                ? `${activeParallel27.formattedValue} (${activeParallel27.dateLabel} ${activeParallel27.matchupLabel})`
                                : 'Sin disputar'}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
                            <span className="text-sky-300">
                              25/26:{' '}
                              {activeParallel26
                                ? `${activeParallel26.formattedValue} (${activeParallel26.dateLabel} ${activeParallel26.matchupLabel})`
                                : '—'}
                            </span>
                            {activeParallel27 && activeParallel26 && (
                              <>
                                <span className="text-slate-600">·</span>
                                {(() => {
                                  const rawDiff =
                                    activeParallel27.value - activeParallel26.value;
                                  const improved =
                                    rawDiff === 0
                                      ? null
                                      : !activeChartKpiMeta.lowerIsBetter
                                      ? rawDiff > 0
                                      : rawDiff < 0;
                                  return (
                                    <span
                                      className={
                                        improved === null
                                          ? 'text-slate-400'
                                          : improved
                                          ? 'text-emerald-400 font-semibold'
                                          : 'text-rose-400 font-semibold'
                                      }
                                    >
                                      Dif:{' '}
                                      {formatMetricNumber(
                                        rawDiff,
                                        activeChartKpiMeta.decimals,
                                        activeChartKpiMeta.suffix,
                                        true
                                      )}
                                    </span>
                                  );
                                })()}
                              </>
                            )}
                          </div>
                        </div>
                      )}

                      {/* SVG Canvas */}
                      {chartLayoutMode === 'timeline' ? (
                        vals.length > 1 ? (
                          <svg
                            viewBox={`0 0 ${svgW} ${svgH}`}
                            className="w-full h-44 overflow-visible select-none"
                            onMouseLeave={() => setHoveredChartIdx(null)}
                          >
                            {/* Axis Labels */}
                            <text
                              transform={`rotate(-90, 15, ${svgH / 2})`}
                              x={15}
                              y={svgH / 2}
                              textAnchor="middle"
                              className="fill-slate-500 text-[10px] font-bold uppercase tracking-wider"
                            >
                              {activeChartKpiDef.shortLabel}
                            </text>

                            <text
                              x={svgW / 2}
                              y={svgH - 4}
                              textAnchor="middle"
                              className="fill-slate-500 text-[10px] font-semibold"
                            >
                              Secuencia temporal de partidos (Muestra: {sampleSelection.titleShort})
                            </text>

                            {/* Dotted Reference Line */}
                            <line
                              x1={padX}
                              y1={baseLineY}
                              x2={svgW - padX}
                              y2={baseLineY}
                              stroke="#94A3B8"
                              strokeDasharray="4 4"
                              strokeWidth="1.2"
                            />
                            <text
                              x={svgW - padX}
                              y={Math.max(12, baseLineY - 5)}
                              textAnchor="end"
                              className="fill-slate-400 text-[10px] font-mono"
                            >
                              Ref:{' '}
                              {formatMetricNumber(
                                chartData.base,
                                activeChartKpiMeta.decimals,
                                activeChartKpiMeta.suffix,
                                activeChartKpiMeta.signed
                              )}
                            </text>

                            {/* Vertical Season Separator Lines (25/26 | 26/27) */}
                            {seasonTransitions.map((tr, tIdx) => (
                              <g key={`tr-${tIdx}`} className="pointer-events-none">
                                <line
                                  x1={tr.x}
                                  y1={8}
                                  x2={tr.x}
                                  y2={svgH - 8}
                                  stroke="#64748B"
                                  strokeDasharray="3 3"
                                  strokeWidth="1.3"
                                />
                                <text
                                  x={tr.x - 5}
                                  y={13}
                                  textAnchor="end"
                                  fill={tr.leftCurrent ? '#FB923C' : '#38BDF8'}
                                  className="text-[9.5px] font-mono font-semibold"
                                >
                                  {tr.leftLabel}
                                </text>
                                <text
                                  x={tr.x + 5}
                                  y={13}
                                  textAnchor="start"
                                  fill={tr.rightCurrent ? '#FB923C' : '#38BDF8'}
                                  className="text-[9.5px] font-mono font-semibold"
                                >
                                  {tr.rightLabel}
                                </text>
                              </g>
                            ))}

                            {/* Contiguous Same-Season Trend Polylines */}
                            {seasonSegments.map((seg, sIdx) =>
                              seg.count > 1 ? (
                                <polyline
                                  key={`seg-${sIdx}`}
                                  fill="none"
                                  stroke={
                                    seg.isCurrentSeason ? '#F97316' : '#38BDF8'
                                  }
                                  strokeWidth={vals.length > 45 ? '1.6' : '2.2'}
                                  points={seg.pointsAttr}
                                />
                              ) : null
                            )}

                            {/* Season-Colored Data Points */}
                            {vals.map((v, i) => {
                              const meta = chartData.pointsMeta[i];
                              const isCurrSeason = Boolean(meta?.isCurrentSeason);
                              const isHovered = hoveredChartIdx === i;
                              const dense = vals.length > 40;
                              const r = isHovered
                                ? 5.5
                                : isCurrSeason
                                ? dense
                                  ? 3.3
                                  : 4.3
                                : dense
                                ? 2.4
                                : 3.4;

                              const isSeasonBoundary =
                                (i > 0 &&
                                  chartData.pointsMeta[i - 1]?.isCurrentSeason !==
                                    isCurrSeason) ||
                                (i < vals.length - 1 &&
                                  chartData.pointsMeta[i + 1]?.isCurrentSeason !==
                                    isCurrSeason);

                              const showValueTag =
                                isHovered ||
                                (!dense &&
                                  (i === vals.length - 1 ||
                                    i === 0 ||
                                    isSeasonBoundary));

                              return (
                                <g
                                  key={i}
                                  className="cursor-pointer"
                                  onMouseEnter={() => setHoveredChartIdx(i)}
                                  onClick={() => setHoveredChartIdx(i)}
                                >
                                  <circle
                                    cx={toX(i)}
                                    cy={toY(v)}
                                    r={10}
                                    fill="transparent"
                                  />
                                  <circle
                                    cx={toX(i)}
                                    cy={toY(v)}
                                    r={r}
                                    fill={
                                      isHovered
                                        ? isCurrSeason
                                          ? '#FDBA74'
                                          : '#7DD3FC'
                                        : isCurrSeason
                                        ? '#F97316'
                                        : '#082F49'
                                    }
                                    stroke={
                                      isHovered
                                        ? '#FFFFFF'
                                        : isCurrSeason
                                        ? '#FDBA74'
                                        : '#38BDF8'
                                    }
                                    strokeWidth="1.5"
                                  />
                                  {showValueTag && (
                                    <text
                                      x={toX(i)}
                                      y={Math.max(14, toY(v) - 8)}
                                      textAnchor="middle"
                                      className="fill-slate-200 text-[10px] font-mono pointer-events-none"
                                    >
                                      {formatMetricNumber(
                                        v,
                                        activeChartKpiMeta.decimals,
                                        '',
                                        activeChartKpiMeta.signed
                                      )}
                                    </text>
                                  )}
                                </g>
                              );
                            })}
                          </svg>
                        ) : (
                          <p className="text-xs text-slate-400 py-8 text-center">
                            Se necesitan al menos 2 partidos en la muestra para
                            trazar la evolución temporal.
                          </p>
                        )
                      ) : parallelChartData.slotCount > 1 ? (
                        <svg
                          viewBox={`0 0 ${svgW} ${svgH}`}
                          className="w-full h-44 overflow-visible select-none"
                          onMouseLeave={() => setHoveredChartIdx(null)}
                        >
                          {/* Axis Labels */}
                          <text
                            transform={`rotate(-90, 15, ${svgH / 2})`}
                            x={15}
                            y={svgH / 2}
                            textAnchor="middle"
                            className="fill-slate-500 text-[10px] font-bold uppercase tracking-wider"
                          >
                            {activeChartKpiDef.shortLabel}
                          </text>

                          <text
                            x={svgW / 2}
                            y={svgH - 4}
                            textAnchor="middle"
                            className="fill-slate-500 text-[10px] font-semibold"
                          >
                            Comparativa por Tramo de Partidos (26/27 vs 25/26)
                          </text>

                          {/* Dual Season Dashed Mean Lines */}
                          {parallelChartData.mean26 !== null && (
                            <line
                              x1={padX}
                              y1={pToY(parallelChartData.mean26)}
                              x2={svgW - padX}
                              y2={pToY(parallelChartData.mean26)}
                              stroke="#38BDF8"
                              strokeOpacity="0.4"
                              strokeDasharray="4 4"
                              strokeWidth="1.1"
                            />
                          )}
                          {parallelChartData.mean27 !== null && (
                            <line
                              x1={padX}
                              y1={pToY(parallelChartData.mean27)}
                              x2={svgW - padX}
                              y2={pToY(parallelChartData.mean27)}
                              stroke="#F97316"
                              strokeOpacity="0.45"
                              strokeDasharray="4 4"
                              strokeWidth="1.1"
                            />
                          )}

                          {/* Active Slot Vertical Guide */}
                          <line
                            x1={pToX(activeParallelSlot)}
                            y1={10}
                            x2={pToX(activeParallelSlot)}
                            y2={svgH - 16}
                            stroke="#475569"
                            strokeDasharray="2 3"
                            strokeWidth="1"
                          />

                          {/* X-Axis Slot Labels */}
                          <text
                            x={padX}
                            y={svgH - 3}
                            textAnchor="start"
                            className="fill-slate-500 text-[9.5px] font-mono"
                          >
                            PJ 1
                          </text>
                          {parallelChartData.slotCount >= 5 && (
                            <text
                              x={pToX(Math.floor(parallelChartData.slotCount / 2))}
                              y={svgH - 3}
                              textAnchor="middle"
                              className="fill-slate-500 text-[9.5px] font-mono"
                            >
                              PJ {Math.floor(parallelChartData.slotCount / 2) + 1}
                            </text>
                          )}
                          <text
                            x={svgW - padX}
                            y={svgH - 3}
                            textAnchor="end"
                            className="fill-slate-500 text-[9.5px] font-mono"
                          >
                            PJ {parallelChartData.slotCount}
                          </text>

                          {/* 2025/26 Polyline (Sky Blue) */}
                          {parallelChartData.series26.length > 1 && (
                            <polyline
                              fill="none"
                              stroke="#38BDF8"
                              strokeOpacity="0.88"
                              strokeWidth={
                                parallelChartData.slotCount > 45 ? '1.5' : '2'
                              }
                              points={parallelPoints26}
                            />
                          )}

                          {/* 2026/27 Polyline (Amber-Orange, foreground) */}
                          {parallelChartData.series27.length > 1 && (
                            <polyline
                              fill="none"
                              stroke="#F97316"
                              strokeWidth={
                                parallelChartData.slotCount > 45 ? '1.8' : '2.4'
                              }
                              points={parallelPoints27}
                            />
                          )}

                          {/* 2025/26 Points */}
                          {parallelChartData.series26.map((pt) => {
                            const isActive = pt.slot === activeParallelSlot;
                            const dense = parallelChartData.slotCount > 40;
                            return (
                              <circle
                                key={`p26-${pt.slot}`}
                                cx={pToX(pt.slot)}
                                cy={pToY(pt.value)}
                                r={isActive ? 4.8 : dense ? 2.1 : 3.1}
                                fill={isActive ? '#7DD3FC' : '#082F49'}
                                stroke={isActive ? '#FFFFFF' : '#38BDF8'}
                                strokeWidth="1.4"
                              />
                            );
                          })}

                          {/* 2026/27 Points */}
                          {parallelChartData.series27.map((pt) => {
                            const isActive = pt.slot === activeParallelSlot;
                            const dense = parallelChartData.slotCount > 40;
                            const showLabel =
                              isActive ||
                              (!dense &&
                                pt.slot ===
                                  parallelChartData.series27[
                                    parallelChartData.series27.length - 1
                                  ]?.slot);
                            return (
                              <g key={`p27-${pt.slot}`}>
                                <circle
                                  cx={pToX(pt.slot)}
                                  cy={pToY(pt.value)}
                                  r={isActive ? 5.4 : dense ? 3 : 4}
                                  fill={isActive ? '#FDBA74' : '#F97316'}
                                  stroke={isActive ? '#FFFFFF' : '#FDBA74'}
                                  strokeWidth="1.5"
                                />
                                {showLabel && (
                                  <text
                                    x={pToX(pt.slot)}
                                    y={Math.max(13, pToY(pt.value) - 8)}
                                    textAnchor="middle"
                                    className="fill-orange-200 text-[10px] font-mono font-semibold pointer-events-none"
                                  >
                                    {formatMetricNumber(
                                      pt.value,
                                      activeChartKpiMeta.decimals,
                                      '',
                                      activeChartKpiMeta.signed
                                    )}
                                  </text>
                                )}
                              </g>
                            );
                          })}

                          {/* Interactive Hit Columns across all X-Axis Slots */}
                          {Array.from({ length: parallelChartData.slotCount }).map(
                            (_, sIdx) => {
                              const colW =
                                parallelChartData.slotCount <= 1
                                  ? svgW
                                  : (svgW - padX * 2) /
                                    (parallelChartData.slotCount - 1);
                              return (
                                <rect
                                  key={`hit-${sIdx}`}
                                  x={pToX(sIdx) - colW / 2}
                                  y={0}
                                  width={Math.max(12, colW)}
                                  height={svgH}
                                  fill="transparent"
                                  className="cursor-pointer"
                                  onMouseEnter={() => setHoveredChartIdx(sIdx)}
                                  onClick={() => setHoveredChartIdx(sIdx)}
                                />
                              );
                            }
                          )}
                        </svg>
                      ) : (
                        <p className="text-xs text-slate-400 py-8 text-center">
                          Se necesitan al menos 2 partidos para comparar la
                          evolución en paralelo.
                        </p>
                      )}
                    </>
                  )}

                  {/* Bottom Selectors: Organized across ALL 10 NBA.com KPI Layers */}
                  <div className="pt-3 border-t border-[#1E293B] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-300">
                        Estadística o KPI representado (10 Capas NBA.com · {scopedChartCatalog.length} métricas):
                      </span>
                      <span className="text-[10.5px] font-mono text-slate-400">
                        {activeChartSeries ? 'Serie partido a partido' : 'Distribución NBA + Peer Layer'}
                      </span>
                    </div>

                    {/* 10 Layer Tabs */}
                    <div className="flex flex-wrap gap-1.5">
                      {NBA_KPI_LAYERS.map((layer) => {
                        const layerItems = scopedChartCatalog.filter((k) => k.layer === layer.id);
                        if (layerItems.length === 0) return null;
                        const active = chartLayerId === layer.id;
                        return (
                          <button
                            key={layer.id}
                            type="button"
                            onClick={() => {
                              setChartLayerId(layer.id);
                              if (!layerItems.some((k) => k.key === activeChartKpiDef.key)) {
                                const firstSeries = layerItems.find((k) => Boolean(resolveKpiGameSeries(k.key, 'player'))) || layerItems[0];
                                setActiveChartKpiKey(firstSeries.key);
                              }
                              setHoveredChartIdx(null);
                            }}
                            className={`px-2 py-1 text-[11px] rounded-md border transition-colors whitespace-nowrap ${
                              active
                                ? 'bg-orange-500 text-slate-950 border-orange-500 font-semibold'
                                : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:text-white'
                            }`}
                          >
                            {layer.shortLabel}{' '}
                            <span className={active ? 'text-slate-900/80' : 'text-slate-500'}>
                              ({layerItems.length})
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* KPI Chips inside Active Layer */}
                    <div className="max-h-40 overflow-y-auto pr-1 flex flex-wrap gap-1.5">
                      {chartLayerKpis.map((kDef) => {
                        const active = activeChartKpiDef.key === kDef.key;
                        const hasSeries = Boolean(resolveKpiGameSeries(kDef.key, 'player'));
                        return (
                          <button
                            key={kDef.key}
                            type="button"
                            title={`${kDef.label}${hasSeries ? ' · Serie partido a partido' : ' · Comparativa liga NBA'}`}
                            onClick={() => {
                              setActiveChartKpiKey(kDef.key);
                              setHoveredChartIdx(null);
                            }}
                            className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors whitespace-nowrap shrink-0 ${
                              active
                                ? 'bg-orange-500 text-slate-950 border-orange-500 font-semibold'
                                : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:text-white hover:border-slate-600'
                            }`}
                          >
                            {kDef.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </section>
            </section>
          )}

              {/* TAB 1: RESUMEN & KPIS (Jugador) */}
              {activeInspectorTab === 'overview' && (
                <>
                  {/* PARTE MÉDICO / OPORTUNIDAD DE ROTACIÓN (Fase 12) */}
                  {player && playerInjury && (
                    <section className="bg-[#131C2E] border border-rose-500/30 rounded-lg p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-300">
                              Parte Médico Oficial
                            </span>
                            <InjuryStatusBadge injury={playerInjury} />
                          </div>
                          <p className="text-xs text-slate-200 leading-relaxed">
                            {playerInjury.detailEs}
                          </p>
                          <p className="text-[11px] text-slate-400 font-mono">
                            {playerInjury.returnDate
                              ? `Retorno est.: ${playerInjury.returnDate}`
                              : 'Retorno pendiente de reevaluación médica'}
                            {' · '}Impacto vacante est.: {playerInjury.minutesPg.toFixed(1)} MIN ·{' '}
                            {playerInjury.pointsPg.toFixed(1)} PTS · {playerInjury.usgPct.toFixed(1)}% USG
                          </p>
                        </div>
                      </div>

                      {playerTeamInjuryImpact &&
                        playerTeamInjuryImpact.beneficiaries.length > 0 && (
                          <div className="pt-2.5 border-t border-[#1E293B] space-y-2">
                            <div className="text-[11px] font-medium text-slate-400">
                              Quién absorbe sus minutos y Usage % en {player.teamAbbr}:
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                              {playerTeamInjuryImpact.beneficiaries
                                .slice(0, 3)
                                .map((ben) => (
                                  <button
                                    key={ben.playerId}
                                    type="button"
                                    onClick={() =>
                                      void onSelectRosterPlayer({
                                        id: ben.playerId,
                                        name: ben.name,
                                        teamAbbr: ben.teamAbbr,
                                        teamName: player.teamName,
                                        position: ben.position,
                                        headshotUrl: ben.headshotUrl,
                                      })
                                    }
                                    className="text-left bg-[#0B1120] hover:bg-[#182338] border border-[#1E293B] hover:border-emerald-500/40 rounded-md px-3 py-2 transition-colors"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-xs font-semibold text-slate-100 truncate">
                                        {ben.name}
                                      </span>
                                      <span className="text-[11px] font-mono font-semibold text-emerald-400 shrink-0">
                                        +{ben.projectedMinDelta.toFixed(1)}m
                                      </span>
                                    </div>
                                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                                      +{ben.projectedUsgDelta.toFixed(1)}% USG · +
                                      {ben.projectedPtsDelta.toFixed(1)} PTS
                                    </div>
                                  </button>
                                ))}
                            </div>
                          </div>
                        )}
                    </section>
                  )}

                  {player && !playerInjury && playerBeneficiaryOpportunity && (
                    <section className="bg-[#131C2E] border border-emerald-500/30 rounded-lg p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                          Oportunidad en Rotación por Bajas de {player.teamAbbr}
                        </span>
                        <span className="text-xs font-mono font-semibold text-emerald-300">
                          +{playerBeneficiaryOpportunity.projectedMinDelta.toFixed(1)} MIN · +
                          {playerBeneficiaryOpportunity.projectedUsgDelta.toFixed(1)}% USG · +
                          {playerBeneficiaryOpportunity.projectedPtsDelta.toFixed(1)} PTS
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {playerBeneficiaryOpportunity.roleShiftLabel}
                        {playerBeneficiaryOpportunity.triggeredBy.length > 0
                          ? ` (${playerBeneficiaryOpportunity.triggeredBy.map((t) => t.name).join(', ')})`
                          : ''}
                        . Proyección estimada:{' '}
                        <span className="font-mono text-slate-100">
                          {(
                            playerBeneficiaryOpportunity.baseMinutesPg +
                            playerBeneficiaryOpportunity.projectedMinDelta
                          ).toFixed(1)}{' '}
                          MIN
                        </span>{' '}
                        y{' '}
                        <span className="font-mono text-slate-100">
                          {(
                            playerBeneficiaryOpportunity.basePointsPg +
                            playerBeneficiaryOpportunity.projectedPtsDelta
                          ).toFixed(1)}{' '}
                          PTS
                        </span>
                        {playerBeneficiaryOpportunity.empiricalGamesWithout > 0
                          ? ` (muestra real sin lesionado: ${playerBeneficiaryOpportunity.empiricalGamesWithout} PJ)`
                          : ''}
                        .
                      </p>
                    </section>
                  )}

                  {/* BANDA RESUMEN CONTRATO Y DRAFT (Fase 21) */}
                  {player && (
                    <PlayerContractDraftSummaryStrip
                      player={player}
                      contractsData={contractsData}
                      draftData={draftData}
                      loadingContracts={contractsLoading}
                      loadingDraft={draftLoading}
                      onOpenFullTab={() => setActiveInspectorTab('contract_draft')}
                    />
                  )}

                  {/* MASTER FILTER BAR: Configurable Sample Slider + Predefined Ranges */}
              <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-200">
                      Muestra de partidos y rango temporal
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {sampleSelection.subtitle}
                    </p>
                  </div>
                  <div className="font-mono tabular-nums text-xs text-orange-300 font-semibold whitespace-nowrap">
                    {sampleSelection.titleShort}
                  </div>
                </div>

                {/* Slider Control for exact game count */}
                <div className="flex items-center gap-3 pt-0.5">
                  <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">
                    Nº partidos:
                  </span>
                  <button
                    type="button"
                    aria-label="Restar un partido a la muestra"
                    disabled={totalAvailableGames <= 1}
                    onClick={() => {
                      setSamplePreset('slider');
                      setSliderCount(Math.max(1, effectiveSliderCount - 1));
                    }}
                    className="p-1.5 rounded-md bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-white disabled:opacity-40 transition-colors shrink-0"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>

                  <input
                    type="range"
                    aria-label="Elegir número de partidos en la muestra"
                    min={1}
                    max={Math.max(1, totalAvailableGames)}
                    value={
                      samplePreset === 'slider'
                        ? effectiveSliderCount
                        : Math.max(1, sampleGames.length || 1)
                    }
                    onChange={(e) => {
                      const next = parseInt(e.target.value, 10);
                      if (!Number.isNaN(next)) {
                        setSamplePreset('slider');
                        setSliderCount(next);
                        setHoveredChartIdx(null);
                      }
                    }}
                    className="w-full h-1.5 bg-[#0B1120] rounded-lg accent-orange-500 cursor-pointer"
                  />

                  <button
                    type="button"
                    aria-label="Sumar un partido a la muestra"
                    disabled={totalAvailableGames <= 1}
                    onClick={() => {
                      setSamplePreset('slider');
                      setSliderCount(
                        Math.min(totalAvailableGames, effectiveSliderCount + 1)
                      );
                    }}
                    className="p-1.5 rounded-md bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-white disabled:opacity-40 transition-colors shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>

                  <span className="font-mono tabular-nums text-xs font-semibold text-slate-100 min-w-[64px] text-right whitespace-nowrap shrink-0">
                    {samplePreset === 'slider'
                      ? `${effectiveSliderCount} / ${totalAvailableGames}`
                      : `${sampleGames.length} PJ`}
                  </span>
                </div>

                {/* Predefined Range Presets */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#1E293B]">
                  {(
                    [
                      {
                        id: 'slider',
                        label: `Últimos ${effectiveSliderCount} PJ (Slider)`,
                      },
                      {
                        id: 'season_2026',
                        label: `Temporada 2025/26 (${count2026})`,
                      },
                      {
                        id: 'season_2027',
                        label: `Temporada 2026/27 (${count2027})`,
                      },
                      {
                        id: 'continuous_both',
                        label: 'Temporada 2025/26 completa + 2026/27',
                      },
                      {
                        id: 'same_date_compare',
                        label: 'Misma fecha temporada 2025/26 y 2026/27',
                      },
                    ] as const
                  ).map((preset) => {
                    const active = samplePreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectSamplePreset(preset.id)}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-orange-500 text-slate-950 border-orange-500 font-semibold'
                            : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:text-white hover:border-slate-600'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </section>



              {/* UNIFIED PLAYER KPIs BLOCK (10 Capas + Media NBA / Datos propios · Personalizable) */}
              <InspectorAllNbaKpisPanel
                sectionId="inspector-player-all-nba-kpis"
                entityType="player"
                statScale={statScale}
                onChangeStatScale={setStatScale}
                player={player}
                players={players}
                teams={teams}
                playerDossier={playerAdvancedDossier}
                loadingAdvanced={loadingAdvanced}
                activeKeys={playerNbaKpiKeys}
                onChangeActiveKeys={handleChangePlayerNbaKpiKeys}
                defaultKeys={effectivePlayerDefaults}
                externalOpen={playerAllKpisOpen}
                onExternalOpenChange={setPlayerAllKpisOpen}
                sampleGames={sampleGames}
                referenceMode={kpiRefMode}
                ownBaselineGames={ownBaselineSelection.games}
                ownBaselineShortLabel={ownBaselineSelection.shortLabel}
                careerHighKpis={
                  samplePreset === 'season_2027' ? playerCareerHighKpis : undefined
                }
                onOpenCareerTab={() => setActiveInspectorTab('career')}
                title={
                  kpiRefMode === 'nba'
                    ? 'Nivel comparado frente a la Media de la NBA & KPIs Oficiales'
                    : 'Nivel comparado frente a sus Datos propios & KPIs Oficiales'
                }
                subtitle={`Muestra evaluada: ${sampleSelection.titleShort} · Marca blanca central = ${
                  kpiRefMode === 'nba'
                    ? 'promedio rotación NBA'
                    : ownBaselineSelection.shortLabel
                } · Personaliza entre todas las capas NBA.com.`}
                headerExtra={
                  <ReferenceSelectorBar
                    mode={kpiRefMode}
                    onChangeMode={setKpiRefMode}
                    ownMode={ownBaselineMode}
                    onChangeOwnMode={setOwnBaselineMode}
                    ownCustomK={ownCustomK}
                    maxGames={totalAvailableGames}
                    onChangeOwnCustomK={setOwnCustomK}
                    ownShortLabel={ownBaselineSelection.shortLabel}
                  />
                }
              />



              {/* SECTION 4: Desglose por contexto (Governed by active sample filter) */}
              <section className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                    <span>Desglose por contexto</span>
                    <MetricInfoTooltip helpKey="splitContext" align="left" />
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    Calculado sobre {sampleSelection.titleShort}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 bg-[#131C2E] border border-[#1E293B] rounded-lg">
                  {playerContextualSplits.map((sp, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 border-b sm:border-r border-[#1E293B] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-300">
                          {sp.title}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-slate-400">
                          {sp.countLabel}
                        </span>
                      </div>
                      <p className="text-xs font-semibold font-mono tabular-nums text-slate-100">
                        {sp.primaryLine}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-400">
                        {sp.secondaryLine}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              {/* Analytical Takeaways over sample */}
              {takeaways.length > 0 && (
                <section className="space-y-2.5">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Lecturas clave del tramo seleccionado
                  </h3>
                  <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg divide-y divide-[#1E293B]">
                    {takeaways.map((note, idx) => (
                      <div
                        key={idx}
                        className="px-4 py-3 text-xs text-slate-200 leading-relaxed"
                      >
                        {note}
                      </div>
                    ))}
                  </div>
                </section>
              )}
                </>
              )}

              {/* TAB 3B: TRAYECTORIA HISTÓRICA & CAREER HIGHS (Jugador) */}
              {activeInspectorTab === 'career' && player && (
                <CareerHistoryPanel
                  entityType="player"
                  entityId={player.id}
                  entityName={player.name}
                  teamAbbr={player.teamAbbr}
                />
              )}

              {/* TAB 3C: CONTRATO Y DRAFT (Jugador · Fase 21) */}
              {activeInspectorTab === 'contract_draft' && player && (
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

              {/* TAB 3: HISTORIAL DE PARTIDOS (Jugador) */}
              {activeInspectorTab === 'gamelog' && (
                <section className="space-y-4">

              {/* SECTION 5: Registro partido a partido (8 basic defaults + selector up to max 10 cols) */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">
                      Registro partido a partido
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      {sampleSelection.titleShort} · Elige hasta{' '}
                      {MAX_PLAYER_LOG_COLUMNS} columnas estadísticas simultáneas
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowColSelector((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                      showColSelector
                        ? 'bg-orange-500 text-slate-950 border-orange-500 font-semibold'
                        : 'bg-[#131C2E] border-[#1E293B] text-slate-200 hover:text-white'
                    }`}
                  >
                    <Columns3 className="w-3.5 h-3.5" />
                    <span>
                      Columnas ({selectedLogCols.length}/{MAX_PLAYER_LOG_COLUMNS})
                    </span>
                  </button>
                </div>

                {/* Column Customizer Panel (Max 10 columns) */}
                {showColSelector && (
                  <div className="bg-[#131C2E] border border-[#283548] rounded-lg p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-slate-200 font-medium">
                        Activa o cambia estadísticas ({selectedLogCols.length} de{' '}
                        {MAX_PLAYER_LOG_COLUMNS} columnas activas):
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedLogCols([...DEFAULT_PLAYER_LOG_COLUMNS])
                          }
                          className="px-2 py-1 text-[11px] bg-[#0B1120] hover:bg-[#1E293B] border border-[#1E293B] rounded text-slate-300 transition-colors whitespace-nowrap"
                        >
                          Básicas por defecto (8)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedLogCols([
                              'minutes',
                              'points',
                              'fg_split',
                              'fgPct',
                              'fg2_split',
                              'fg3_split',
                              'fg3Pct',
                              'ft_split',
                              'ftPct',
                              'tsPct',
                            ])
                          }
                          className="px-2 py-1 text-[11px] bg-[#0B1120] hover:bg-[#1E293B] border border-[#1E293B] rounded text-slate-300 transition-colors whitespace-nowrap"
                        >
                          Perfil Tiro (10)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedLogCols([
                              'minutes',
                              'points',
                              'pra',
                              'usgEst',
                              'tsPct',
                              'efgPct',
                              'gameScore',
                              'astTo',
                              'threePar',
                              'plusMinus',
                            ])
                          }
                          className="px-2 py-1 text-[11px] bg-[#0B1120] hover:bg-[#1E293B] border border-[#1E293B] rounded text-slate-300 transition-colors whitespace-nowrap"
                        >
                          Perfil Ratios (10)
                        </button>
                      </div>
                    </div>

                    {selectedLogCols.length >= MAX_PLAYER_LOG_COLUMNS && (
                      <p className="text-[11px] text-amber-300">
                        Has alcanzado el máximo de {MAX_PLAYER_LOG_COLUMNS}{' '}
                        columnas para conservar una lectura cómoda. Desmarca una
                        columna activa si deseas añadir otra distinta.
                      </p>
                    )}

                    {(
                      [
                        { family: 'basic' as const, title: 'Estadísticas básicas' },
                        { family: 'shooting' as const, title: 'Series y porcentajes de tiro' },
                        { family: 'ratios' as const, title: 'Ratios y eficiencia avanzada' },
                      ] as const
                    ).map((grp) => (
                      <div key={grp.family} className="space-y-1.5">
                        <p className="text-[11px] font-medium text-slate-400">
                          {grp.title}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {PLAYER_GAME_LOG_COLUMNS.filter(
                            (c) => c.family === grp.family
                          ).map((col) => {
                            const active = selectedLogCols.includes(col.key);
                            const blocked =
                              !active &&
                              selectedLogCols.length >= MAX_PLAYER_LOG_COLUMNS;
                            return (
                              <button
                                key={col.key}
                                type="button"
                                disabled={blocked}
                                onClick={() => handleToggleLogColumn(col.key)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono rounded border transition-colors whitespace-nowrap shrink-0 ${
                                  active
                                    ? 'bg-orange-500 text-slate-950 border-orange-500 font-semibold'
                                    : blocked
                                    ? 'bg-[#0B1120]/50 border-[#1E293B] text-slate-600 cursor-not-allowed'
                                    : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:text-white hover:border-slate-600'
                                }`}
                              >
                                {active && <Check className="w-3 h-3" />}
                                <span>{col.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-auto max-h-[56vh]">
                  {sampleGames.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      No hay partidos registrados para este filtro de muestra.
                    </div>
                  ) : (
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className={STICKY_THEAD_CLASS}>
                        <tr className="border-b border-[#1E293B] text-slate-400">
                          <SortableTh
                            label="Fecha"
                            align="left"
                            compact
                            active={pLogSortKey === 'date'}
                            asc={pLogSortAsc}
                            onSort={() => togglePLogSort('date')}
                            className="py-2.5 pl-3 pr-2"
                          />
                          <SortableTh
                            label="Rival"
                            align="left"
                            compact
                            active={pLogSortKey === 'opponent'}
                            asc={pLogSortAsc}
                            onSort={() => togglePLogSort('opponent')}
                            className="py-2.5 px-2"
                          />
                          {activeLogColumnDefs.map((col, idx) => (
                            <SortableTh
                              key={col.key}
                              label={col.label}
                              helpKey={col.helpKey}
                              align="right"
                              compact
                              active={pLogSortKey === col.key}
                              asc={pLogSortAsc}
                              onSort={() => togglePLogSort(col.key)}
                              className={`py-2.5 ${
                                idx === activeLogColumnDefs.length - 1
                                  ? 'pl-2 pr-3'
                                  : 'px-2'
                              }`}
                            />
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E293B] font-mono tabular-nums">
                        {/* Sample Average Row */}
                        <tr className="bg-[#0B1120]/85 text-slate-200 font-semibold">
                          <td
                            colSpan={2}
                            className="py-2 pl-3 pr-2 font-sans text-xs text-orange-300 whitespace-nowrap"
                          >
                            Media muestra ({sampleGames.length} PJ)
                          </td>
                          {activeLogColumnDefs.map((col, idx) => (
                            <td
                              key={col.key}
                              className={`py-2 text-right whitespace-nowrap ${
                                idx === activeLogColumnDefs.length - 1
                                  ? 'pl-2 pr-3'
                                  : 'px-2'
                              }`}
                            >
                              {col.renderAverage(sampleGames)}
                            </td>
                          ))}
                        </tr>

                        {visiblePlayerLogGames.map((g) => (
                          <tr
                            key={`${g.eventId}-${g.date}`}
                            className={
                              recentPlayerGameKeySet.has(`${g.eventId}-${g.date}`)
                                ? 'bg-orange-500/[0.04] hover:bg-[#182338]/70'
                                : 'hover:bg-[#182338]/70'
                            }
                          >
                            <td className="py-2 pl-3 pr-2 text-slate-300 whitespace-nowrap">
                              <span>{formatShortDate(g.date)}</span>
                              {samplePreset === 'continuous_both' && (
                                <span className="text-[10px] text-slate-500 ml-1">
                                  {g.seasonLabel === '2026-27' ? '27' : '26'}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2 font-sans text-slate-200 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                                <span
                                  className={
                                    g.result === 'W'
                                      ? 'text-emerald-400 font-medium'
                                      : 'text-rose-400 font-medium'
                                  }
                                >
                                  {g.result}
                                </span>
                                <span className="text-slate-500">·</span>
                                {g.teamAbbr && g.teamAbbr !== player.teamAbbr && (
                                  <span className="text-sky-300 font-mono text-[11px]">
                                    {g.teamAbbr}
                                  </span>
                                )}
                                <span className="text-slate-400">
                                  {g.isHome ? 'vs' : '@'}
                                </span>
                                <TeamLogo abbr={g.opponentAbbr} size="xs" />
                                <span>{g.opponentAbbr}</span>
                                {g.isBackToBack && (
                                  <span className="text-amber-400 text-[11px]">
                                    · B2B
                                  </span>
                                )}
                              </span>
                            </td>
                            {activeLogColumnDefs.map((col, cIdx) => {
                              let toneClass = 'text-slate-300';
                              if (col.highlightTone === 'primary') {
                                toneClass = 'font-semibold text-slate-100';
                              } else if (col.highlightTone === 'orange') {
                                toneClass = 'text-orange-300 font-medium';
                              } else if (col.highlightTone === 'emerald') {
                                toneClass = 'text-emerald-300';
                              } else if (
                                col.highlightTone === 'signed' &&
                                col.numericForTone
                              ) {
                                const nv = col.numericForTone(g);
                                toneClass =
                                  nv > 0
                                    ? 'text-emerald-400 font-medium'
                                    : nv < 0
                                    ? 'text-rose-400 font-medium'
                                    : 'text-slate-400';
                              }

                              return (
                                <td
                                  key={col.key}
                                  className={`py-2 text-right whitespace-nowrap ${
                                    cIdx === activeLogColumnDefs.length - 1
                                      ? 'pl-2 pr-3'
                                      : 'px-2'
                                  } ${toneClass}`}
                                >
                                  {col.renderCell(g)}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                {sampleGames.length > 35 && (
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={() => setShowAllLogRows((prev) => !prev)}
                      className="px-4 py-1.5 text-xs font-medium bg-[#131C2E] hover:bg-[#182338] border border-[#1E293B] rounded-lg text-slate-200 transition-colors"
                    >
                      {showAllLogRows
                        ? 'Contraer a los 35 partidos más recientes'
                        : `Mostrar los ${sampleGames.length} partidos completos de la muestra`}
                    </button>
                  </div>
                )}
              </section>
            </section>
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

              {/* TAB 5: NBA.COM PRO & ZONAS (Jugador) */}
              {activeInspectorTab === 'nba_lab' && (
                <section className="space-y-6">
                  {loadingAdvanced && !playerAdvancedDossier ? (
                    <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-8 text-center text-xs text-slate-400">
                      Cargando estadísticas avanzadas oficiales de NBA.com...
                    </div>
                  ) : (
                    <>
                      {playerAdvancedDossier?.shotZones && (
                        <ShotZonesCourtPanel
                          zones={playerAdvancedDossier.shotZones}
                          title={`Mapa de Tiro por Zonas: ${player.name}`}
                          subtitle={`Temporada 2026-27 · ${player.teamName || player.teamAbbr}`}
                        />
                      )}

                      {Boolean(playerAdvancedDossier?.playtypesOff?.length || playerAdvancedDossier?.playtypesDef?.length) && (
                        <PlaytypesPanel
                          playtypes={{
                            entityId: player.id,
                            entityName: player.name,
                            teamId: player.teamId || '',
                            teamAbbr: player.teamAbbr,
                            gp: player.gamesPlayed || 0,
                            totalPossOff: 0,
                            topPlayTypeOff: playerAdvancedDossier?.playtypesOff?.[0] || null,
                            topPlayTypeDef: playerAdvancedDossier?.playtypesDef?.[0] || null,
                            offensive: playerAdvancedDossier?.playtypesOff || [],
                            defensive: playerAdvancedDossier?.playtypesDef || [],
                          }}
                          entityName={player.name}
                          entityType="player"
                        />
                      )}

                      <ClutchAndDefensePanel
                        clutch={playerAdvancedDossier?.clutch}
                        defenseHustle={playerAdvancedDossier?.defenseHustle}
                        tracking={playerAdvancedDossier?.tracking}
                        entityName={player.name}
                        leagueBenchmarks={chartLeagueBenchmarks}
                      />

                      {showHeroicBadges && (
                        <HeroicShotsPanel
                          shots={playerAdvancedDossier?.heroicShots || []}
                          entityName={player.name}
                          entityType="player"
                        />
                      )}

                      {playerAdvancedDossier?.scoring && (
                        <ScoringSplitsPanel
                          scoring={playerAdvancedDossier.scoring}
                          entityName={player.name}
                          leagueBenchmarks={chartLeagueBenchmarks}
                        />
                      )}

                      {playerAdvancedDossier?.fourFactors && (
                        <FourFactorsFullPanel
                          fourFactors={playerAdvancedDossier.fourFactors}
                          entityName={player.name}
                          leagueBenchmarks={chartLeagueBenchmarks}
                        />
                      )}

                      {playerAdvancedDossier?.violations && (
                        <ViolationsPanel
                          violations={playerAdvancedDossier.violations}
                          entityName={player.name}
                          leagueBenchmarks={chartLeagueBenchmarks}
                        />
                      )}

                      {playerAdvancedDossier?.onOffSplit && (
                        <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 sm:p-5 space-y-3">
                          <div className="border-b border-[#1E293B] pb-2.5">
                            <h4 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                              <span>Impacto Individual On / Off Court</span>
                              <MetricInfoTooltip helpKey="onOffSwing" />
                            </h4>
                            <p className="text-xs text-slate-400">
                              Diferencial colectivo con {player.name} en pista (ON) vs banquillo (OFF) comparado con la Media NBA
                            </p>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                            {([
                              {
                                label: 'Minutos ON',
                                value: playerAdvancedDossier.onOffSplit.minOn,
                                display: playerAdvancedDossier.onOffSplit.minOn.toFixed(1),
                                tone: 'text-slate-100',
                                bench: chartLeagueBenchmarks.basic_min,
                                signed: false,
                                lowerIsBetter: false,
                              },
                              {
                                label: 'NetRtg ON',
                                value: playerAdvancedDossier.onOffSplit.netRtgOn,
                                display: formatSigned(playerAdvancedDossier.onOffSplit.netRtgOn),
                                tone: playerAdvancedDossier.onOffSplit.netRtgOn >= 0 ? 'text-emerald-400' : 'text-rose-400',
                                bench: chartLeagueBenchmarks.adv_onOffNetOn || { mean: 0.0, sd: 5.5 },
                                signed: true,
                                lowerIsBetter: false,
                              },
                              {
                                label: 'NetRtg OFF',
                                value: playerAdvancedDossier.onOffSplit.netRtgOff,
                                display: formatSigned(playerAdvancedDossier.onOffSplit.netRtgOff),
                                tone: playerAdvancedDossier.onOffSplit.netRtgOff >= 0 ? 'text-emerald-400' : 'text-rose-400',
                                bench: chartLeagueBenchmarks.adv_onOffNetOff || { mean: 0.0, sd: 5.5 },
                                signed: true,
                                lowerIsBetter: false,
                              },
                              {
                                label: 'Diferencial Net (+/-)',
                                value: playerAdvancedDossier.onOffSplit.netDiff,
                                display: formatSigned(playerAdvancedDossier.onOffSplit.netDiff),
                                tone: playerAdvancedDossier.onOffSplit.netDiff >= 0 ? 'text-emerald-400' : 'text-rose-400',
                                bench: chartLeagueBenchmarks.adv_onOffNetDiff || { mean: 0.0, sd: 6.2 },
                                signed: true,
                                lowerIsBetter: false,
                              },
                            ]).map((card) => {
                              const ev = evaluateReferenceComparison(
                                card.value,
                                card.bench ? card.bench.mean : NaN,
                                card.bench ? card.bench.sd : NaN,
                                'nba',
                                {
                                  decimals: 1,
                                  suffix: '',
                                  signed: card.signed,
                                  lowerIsBetter: card.lowerIsBetter,
                                  hasRefData: Boolean(card.bench),
                                }
                              );
                              return (
                                <div key={card.label} className="p-3 rounded-lg bg-[#0B1120] border border-[#1E293B] space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] text-slate-400 font-sans uppercase font-bold truncate">
                                      {card.label}
                                    </span>
                                    <span className={`text-base font-bold ${card.tone}`}>{card.display}</span>
                                  </div>
                                  <div className="w-full">
                                    <div className="flex items-center justify-between gap-1 text-[10px] font-sans mb-1 whitespace-nowrap">
                                      <span className={`font-medium truncate ${ev.textClass}`}>
                                        {ev.statusLabel}
                                        {ev.hasRef ? ` (${ev.deltaFormatted})` : ''}
                                      </span>
                                      <span className="font-mono text-slate-400 shrink-0">
                                        {ev.hasRef ? `Media NBA: ${ev.refFormatted}` : ev.refFormatted}
                                      </span>
                                    </div>
                                    <div className="relative h-1.5 bg-[#131C2E] border border-[#1E293B] rounded overflow-hidden">
                                      <div
                                        className={`h-full rounded-l ${ev.barClass}`}
                                        style={{ width: `${ev.pct}%` }}
                                      />
                                      <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[2px] bg-slate-100/80" />
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </section>
              )}
            </>
          )}

          {/* ================================================================ */}
          {/* TEAM INSPECTOR VIEW                                              */}
          {/* ================================================================ */}
          {team && (
            <>
              {/* TAB 1: RESUMEN & KPIS (Equipo) */}
              {activeInspectorTab === 'overview' && (
                <>
                  {/* ENFERMERÍA Y REAJUSTE DE ROTACIÓN (Fase 12) */}
                  {teamInjuryImpact && teamInjuryImpact.totalInjured > 0 && (
                    <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 sm:p-5 space-y-3.5 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] pb-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-bold text-slate-100">
                              Enfermería y Reajuste de Rotación
                            </h3>
                            <span
                              className={`text-[11px] font-semibold ${
                                getImpactTierMeta(teamInjuryImpact.impactTier).textClass
                              }`}
                            >
                              · {getImpactTierMeta(teamInjuryImpact.impactTier).label}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400">
                            {teamInjuryImpact.outOrIrCount} bajas confirmadas (Out/IR) y{' '}
                            {teamInjuryImpact.questionableOrDtdCount} en duda · Carga vacante estimada:{' '}
                            <span className="font-mono text-slate-200">
                              -{teamInjuryImpact.vacatedMinutes.toFixed(0)} MIN
                            </span>
                            ,{' '}
                            <span className="font-mono text-slate-200">
                              -{teamInjuryImpact.vacatedPoints.toFixed(1)} PTS
                            </span>
                            ,{' '}
                            <span className="font-mono text-slate-200">
                              -{teamInjuryImpact.vacatedUsage.toFixed(1)}% USG
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Jugadores en parte médico ({teamInjuryImpact.injuries.length})
                          </div>
                          <div className="divide-y divide-[#1E293B] bg-[#0B1120] border border-[#1E293B] rounded-md">
                            {teamInjuryImpact.injuries.slice(0, 6).map((inj) => (
                              <div
                                key={`${inj.id}-${inj.name}`}
                                className="px-3 py-2 flex items-start justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {inj.playerId ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void onSelectRosterPlayer({
                                            id: inj.playerId!,
                                            name: inj.name,
                                            teamAbbr: inj.teamAbbr,
                                            teamName: team.name,
                                            position: inj.position,
                                            headshotUrl: inj.headshotUrl,
                                          })
                                        }
                                        className="font-semibold text-slate-100 hover:text-orange-400 transition-colors text-left"
                                      >
                                        {inj.name}
                                      </button>
                                    ) : (
                                      <span className="font-semibold text-slate-100">
                                        {inj.name}
                                      </span>
                                    )}
                                    <InjuryStatusBadge injury={inj} compact />
                                  </div>
                                  <div className="text-[11px] text-slate-400 truncate mt-0.5">
                                    {inj.detailEs}
                                    {inj.returnDate ? ` · Retorno: ${inj.returnDate}` : ''}
                                  </div>
                                </div>
                                <div className="text-right font-mono text-[11px] text-slate-300 shrink-0">
                                  {inj.minutesPg > 0 ? `${inj.minutesPg.toFixed(1)}m` : '—'}
                                  {inj.pointsPg > 0 ? ` · ${inj.pointsPg.toFixed(1)}p` : ''}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                            Beneficiarios directos en la rotación
                          </div>
                          {teamInjuryImpact.beneficiaries.length === 0 ? (
                            <div className="bg-[#0B1120] border border-[#1E293B] rounded-md p-3 text-xs text-slate-400">
                              Sin reajuste significativo de minutos con el parte actual.
                            </div>
                          ) : (
                            <div className="divide-y divide-[#1E293B] bg-[#0B1120] border border-[#1E293B] rounded-md">
                              {teamInjuryImpact.beneficiaries.slice(0, 4).map((ben) => (
                                <button
                                  key={ben.playerId}
                                  type="button"
                                  onClick={() =>
                                    void onSelectRosterPlayer({
                                      id: ben.playerId,
                                      name: ben.name,
                                      teamAbbr: ben.teamAbbr,
                                      teamName: team.name,
                                      position: ben.position,
                                      headshotUrl: ben.headshotUrl,
                                    })
                                  }
                                  className="w-full text-left px-3 py-2 hover:bg-[#182338] transition-colors flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="min-w-0">
                                    <div className="font-semibold text-slate-100 truncate">
                                      {ben.name}{' '}
                                      <span className="text-[11px] font-normal text-slate-400">
                                        ({ben.position})
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-slate-400 truncate">
                                      {ben.roleShiftLabel}
                                      {ben.triggeredBy.length > 0
                                        ? ` · por ${ben.triggeredBy.map((t) => t.name).join(', ')}`
                                        : ''}
                                    </div>
                                  </div>
                                  <div className="text-right font-mono text-[11px] shrink-0">
                                    <div className="text-emerald-400 font-semibold">
                                      +{ben.projectedMinDelta.toFixed(1)}m · +
                                      {ben.projectedUsgDelta.toFixed(1)}% USG
                                    </div>
                                    <div className="text-orange-300">
                                      +{ben.projectedPtsDelta.toFixed(1)} PTS
                                    </div>
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </section>
                  )}

                  {/* 0.5. TEAM SEASON LEADERS BLOCK */}
                  <TeamSeasonLeadersPanel
                    team={team}
                    players={players}
                    onOffSplits={teamAdvancedDossier?.onOffSplits}
                    onSelectPlayer={(leaderPlayer) =>
                      void onSelectRosterPlayer({
                        id: leaderPlayer.id,
                        name: leaderPlayer.name,
                        teamAbbr: leaderPlayer.teamAbbr || team.abbreviation,
                        teamName: team.name,
                        position: leaderPlayer.position,
                        headshotUrl: leaderPlayer.headshotUrl,
                      })
                    }
                  />

                  {/* 1. DEAN OLIVER 4 FACTORS BLOCK (FIRST) */}
                  <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 sm:p-5 space-y-4 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] pb-3">
                      <div>
                        <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                          <span>Cuatro Factores de Dean Oliver</span>
                          <MetricInfoTooltip helpKey="four_factors" align="left" />
                        </h3>
                        <p className="text-xs text-slate-400">
                          Los 4 pilares estadísticos que determinan el éxito colectivo en la NBA
                        </p>
                      </div>
                      <span className="text-xs font-mono text-orange-400 font-semibold px-2.5 py-1 bg-orange-500/10 border border-orange-500/30 rounded-lg">
                        Modelo Dean Oliver
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <KpiPercentileCard
                        label="1. Eficiencia Tiro (eFG%)"
                        value={`${teamDeanFactors.efgPct.toFixed(1)}%`}
                        numericVal={teamDeanFactors.efgPct}
                        allLeagueVals={leagueTeamStats.efgPct || []}
                        nbaMean={
                          leagueTeamStats.efgPct?.length
                            ? round1(mean(leagueTeamStats.efgPct))
                            : teamDeanFactors.efgPct
                        }
                        helpKey="efgPct"
                        decimals={1}
                        suffix="%"
                      />

                      <KpiPercentileCard
                        label="2. Pérdidas (TOV%)"
                        value={`${teamDeanFactors.tovPct.toFixed(1)}%`}
                        numericVal={teamDeanFactors.tovPct}
                        allLeagueVals={leagueTeamStats.tovPct || []}
                        nbaMean={
                          leagueTeamStats.tovPct?.length
                            ? round1(mean(leagueTeamStats.tovPct))
                            : teamDeanFactors.tovPct
                        }
                        helpKey="tovPct"
                        decimals={1}
                        suffix="%"
                        lowerIsBetter
                      />

                      <KpiPercentileCard
                        label="3. Reb. Ofensivo (OREB%)"
                        value={`${teamDeanFactors.orebPct.toFixed(1)}%`}
                        numericVal={teamDeanFactors.orebPct}
                        allLeagueVals={leagueTeamStats.orebPct || []}
                        nbaMean={
                          leagueTeamStats.orebPct?.length
                            ? round1(mean(leagueTeamStats.orebPct))
                            : teamDeanFactors.orebPct
                        }
                        helpKey="orebPct"
                        decimals={1}
                        suffix="%"
                      />

                      <KpiPercentileCard
                        label="4. Tiros Libres (FT Rate)"
                        value={teamDeanFactors.ftRate.toFixed(2)}
                        numericVal={teamDeanFactors.ftRate}
                        allLeagueVals={leagueTeamStats.ftRate || []}
                        nbaMean={
                          leagueTeamStats.ftRate?.length
                            ? Math.round(mean(leagueTeamStats.ftRate) * 100) / 100
                            : teamDeanFactors.ftRate
                        }
                        helpKey="ftRate"
                        decimals={2}
                      />
                    </div>
                  </section>

                  {/* 2. UNIFIED TEAM KPIs & NBA PERCENTILES BLOCK (10 Capas Personalizable) */}
                  <InspectorAllNbaKpisPanel
                    sectionId="inspector-team-all-nba-kpis"
                    entityType="team"
                    statScale={statScale}
                    onChangeStatScale={setStatScale}
                    team={team}
                    players={players}
                    teams={teams}
                    teamDossier={teamAdvancedDossier}
                    loadingAdvanced={loadingAdvanced}
                    activeKeys={teamNbaKpiKeys}
                    onChangeActiveKeys={handleChangeTeamNbaKpiKeys}
                    defaultKeys={effectiveTeamDefaults}
                    externalOpen={teamAllKpisOpen}
                    onExternalOpenChange={setTeamAllKpisOpen}
                    careerHighKpis={teamCareerHighKpis}
                    onOpenCareerTab={() => setActiveInspectorTab('career')}
                    title="KPIs Colectivos, Percentiles NBA & Oficiales NBA.com (10 Capas · Personalizable)"
                    subtitle="Estadísticas colectivas con percentil frente a las 30 franquicias y media NBA. Personaliza qué KPIs mostrar o explora las 10 capas."
                    headerExtra={
                      <span className="text-xs font-mono text-orange-400 font-semibold px-2.5 py-1 bg-orange-500/10 border border-orange-500/30 rounded-lg whitespace-nowrap">
                        Balance {team.wins}-{team.losses} (Win% {(team.winPct * 100).toFixed(1)}%)
                      </span>
                    }
                  />
                </>
              )}

              {/* TAB 2: GRÁFICOS & EVOLUCIÓN (Equipo - 10 Capas Completas) */}
              {activeInspectorTab === 'charts' && (
                <>
                  <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                          <span>
                            {!activeChartSeries
                              ? `Distribución NBA y comparativa: ${activeChartKpiDef.label}`
                              : `Evolución en sus últimos ${vals.length} partidos`}
                          </span>
                          <MetricInfoTooltip
                            helpKey={activeChartKpiDef.helpKey}
                            fallbackTitle={activeChartKpiDef.label}
                            align="left"
                          />
                        </h3>
                        <p className="text-xs text-slate-400">
                          {!activeChartSeries
                            ? 'Agregado oficial de temporada NBA.com (con media de la liga y desviación estándar)'
                            : `Línea punteada: ${chartData.baseLabel} · 25/26 | 26/27`}
                        </p>
                      </div>

                      {activeChartSeries && (
                        <div className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg">
                          <button
                            type="button"
                            onClick={() => setChartRefMode('own')}
                            className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap ${
                              chartRefMode === 'own'
                                ? 'bg-orange-500 text-slate-950 font-semibold'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            Su media
                          </button>
                          <button
                            type="button"
                            onClick={() => setChartRefMode('nba')}
                            className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap ${
                              chartRefMode === 'nba'
                                ? 'bg-orange-500 text-slate-950 font-semibold'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            Media NBA
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5 space-y-3">
                      {!activeChartSeries ? (
                        <NbaAggregateDistributionChart
                          activeKpi={activeChartKpiDef}
                          layerKpis={chartLayerKpis}
                          ctx={inspectorKpiCtx}
                          statScale={statScale}
                          leagueBenchmarks={chartLeagueBenchmarks}
                          onSelectKpiKey={(k) => {
                            setActiveChartKpiKey(k);
                            setHoveredChartIdx(null);
                          }}
                          entityName={team.name}
                        />
                      ) : vals.length > 1 ? (
                        <>
                          {activePointMeta && (
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs pb-2 border-b border-[#1E293B]">
                              <div className="flex items-center gap-1.5 text-slate-300">
                                <span
                                  className={`font-mono font-semibold ${
                                    activePointMeta.isCurrentSeason
                                      ? 'text-orange-300'
                                      : 'text-sky-300'
                                  }`}
                                >
                                  {activePointMeta.seasonShort}
                                </span>
                                <span className="text-slate-600">·</span>
                                <span className="font-mono text-slate-400">
                                  {activePointMeta.dateLabel}
                                </span>
                                <span className="text-slate-600">·</span>
                                <span
                                  className={
                                    activePointMeta.result === 'W'
                                      ? 'text-emerald-400 font-semibold'
                                      : 'text-rose-400 font-semibold'
                                  }
                                >
                                  {activePointMeta.result}
                                </span>
                                <span>{activePointMeta.matchupLabel}</span>
                              </div>
                              <div className="flex items-center gap-2 font-mono tabular-nums">
                                <span className="font-semibold text-slate-100">
                                  {activeChartKpiDef.shortLabel}:{' '}
                                  {activePointMeta.formattedValue}
                                </span>
                                <span className="text-slate-400">
                                  ({activePointMeta.deltaFormatted} vs línea)
                                </span>
                              </div>
                            </div>
                          )}

                          <svg
                            viewBox={`0 0 ${svgW} ${svgH}`}
                            className="w-full h-44 overflow-visible select-none"
                            onMouseLeave={() => setHoveredChartIdx(null)}
                          >
                            <text
                              transform={`rotate(-90, 15, ${svgH / 2})`}
                              x={15}
                              y={svgH / 2}
                              textAnchor="middle"
                              className="fill-slate-500 text-[10px] font-bold uppercase tracking-wider"
                            >
                              {activeChartKpiDef.shortLabel}
                            </text>

                            <text
                              x={svgW / 2}
                              y={svgH - 4}
                              textAnchor="middle"
                              className="fill-slate-500 text-[10px] font-semibold"
                            >
                              Historial reciente de partidos ({vals.length} PJ)
                            </text>

                            <line
                              x1={padX}
                              y1={baseLineY}
                              x2={svgW - padX}
                              y2={baseLineY}
                              stroke="#94A3B8"
                              strokeDasharray="4 4"
                              strokeWidth="1.2"
                            />
                            <text
                              x={svgW - padX}
                              y={Math.max(12, baseLineY - 5)}
                              textAnchor="end"
                              className="fill-slate-400 text-[10px] font-mono"
                            >
                              Ref:{' '}
                              {formatMetricNumber(
                                chartData.base,
                                activeChartKpiMeta.decimals,
                                activeChartKpiMeta.suffix,
                                activeChartKpiMeta.signed
                              )}
                            </text>

                            {seasonTransitions.map((tr, tIdx) => (
                              <g key={`t-tr-${tIdx}`} className="pointer-events-none">
                                <line
                                  x1={tr.x}
                                  y1={8}
                                  x2={tr.x}
                                  y2={svgH - 8}
                                  stroke="#64748B"
                                  strokeDasharray="3 3"
                                  strokeWidth="1.2"
                                />
                                <text
                                  x={tr.x - 5}
                                  y={13}
                                  textAnchor="end"
                                  fill={tr.leftCurrent ? '#FB923C' : '#38BDF8'}
                                  className="text-[9.5px] font-mono font-semibold"
                                >
                                  {tr.leftLabel}
                                </text>
                                <text
                                  x={tr.x + 5}
                                  y={13}
                                  textAnchor="start"
                                  fill={tr.rightCurrent ? '#FB923C' : '#38BDF8'}
                                  className="text-[9.5px] font-mono font-semibold"
                                >
                                  {tr.rightLabel}
                                </text>
                              </g>
                            ))}

                            {seasonSegments.map((seg, sIdx) =>
                              seg.count > 1 ? (
                                <polyline
                                  key={`t-seg-${sIdx}`}
                                  fill="none"
                                  stroke={seg.isCurrentSeason ? '#F97316' : '#38BDF8'}
                                  strokeWidth="2.1"
                                  points={seg.pointsAttr}
                                />
                              ) : null
                            )}

                            {vals.map((v, i) => {
                              const isCurrSeason = Boolean(
                                chartData.pointsMeta[i]?.isCurrentSeason
                              );
                              const isHovered = hoveredChartIdx === i;
                              return (
                                <g
                                  key={i}
                                  className="cursor-pointer"
                                  onMouseEnter={() => setHoveredChartIdx(i)}
                                  onClick={() => setHoveredChartIdx(i)}
                                >
                                  <circle cx={toX(i)} cy={toY(v)} r={10} fill="transparent" />
                                  <circle
                                    cx={toX(i)}
                                    cy={toY(v)}
                                    r={isHovered ? 5.5 : isCurrSeason ? 4.2 : 3.2}
                                    fill={
                                      isHovered
                                        ? isCurrSeason
                                          ? '#FDBA74'
                                          : '#7DD3FC'
                                        : isCurrSeason
                                        ? '#F97316'
                                        : '#082F49'
                                    }
                                    stroke={
                                      isHovered
                                        ? '#FFFFFF'
                                        : isCurrSeason
                                        ? '#FDBA74'
                                        : '#38BDF8'
                                    }
                                    strokeWidth="1.5"
                                  />
                                  {(isHovered || i === vals.length - 1 || i === 0) && (
                                    <text
                                      x={toX(i)}
                                      y={Math.max(14, toY(v) - 8)}
                                      textAnchor="middle"
                                      className="fill-slate-200 text-[10px] font-mono pointer-events-none"
                                    >
                                      {formatMetricNumber(
                                        v,
                                        activeChartKpiMeta.decimals,
                                        '',
                                        activeChartKpiMeta.signed
                                      )}
                                    </text>
                                  )}
                                </g>
                              );
                            })}
                          </svg>
                        </>
                      ) : (
                        <p className="text-xs text-slate-400 py-8 text-center">
                          Muestra insuficiente para trazar serie temporal.
                        </p>
                      )}

                      {/* 10 Layer Selector Inside Team Charts */}
                      <div className="pt-3 border-t border-[#1E293B] space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-300">
                            Estadística o KPI representado (10 Capas NBA.com · {scopedChartCatalog.length} métricas):
                          </span>
                          <span className="text-[10.5px] font-mono text-slate-400">
                            {activeChartSeries ? 'Serie partido a partido' : 'Distribución NBA + Peer Layer'}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {NBA_KPI_LAYERS.map((layer) => {
                            const layerItems = scopedChartCatalog.filter((k) => k.layer === layer.id);
                            if (layerItems.length === 0) return null;
                            const active = chartLayerId === layer.id;
                            return (
                              <button
                                key={layer.id}
                                type="button"
                                onClick={() => {
                                  setChartLayerId(layer.id);
                                  if (!layerItems.some((k) => k.key === activeChartKpiDef.key)) {
                                    const firstSeries =
                                      layerItems.find((k) => Boolean(resolveKpiGameSeries(k.key, 'team'))) ||
                                      layerItems[0];
                                    setActiveChartKpiKey(firstSeries.key);
                                  }
                                  setHoveredChartIdx(null);
                                }}
                                className={`px-2 py-1 text-[11px] rounded-md border transition-colors whitespace-nowrap ${
                                  active
                                    ? 'bg-orange-500 text-slate-950 border-orange-500 font-semibold'
                                    : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:text-white'
                                }`}
                              >
                                {layer.shortLabel}{' '}
                                <span className={active ? 'text-slate-900/80' : 'text-slate-500'}>
                                  ({layerItems.length})
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        <div className="max-h-40 overflow-y-auto pr-1 flex flex-wrap gap-1.5">
                          {chartLayerKpis.map((kDef) => {
                            const active = activeChartKpiDef.key === kDef.key;
                            return (
                              <button
                                key={kDef.key}
                                type="button"
                                title={kDef.label}
                                onClick={() => {
                                  setActiveChartKpiKey(kDef.key);
                                  setHoveredChartIdx(null);
                                }}
                                className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors whitespace-nowrap shrink-0 ${
                                  active
                                    ? 'bg-orange-500 text-slate-950 border-orange-500 font-semibold'
                                    : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:text-white hover:border-slate-600'
                                }`}
                              >
                                {kDef.shortLabel}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </section>

                  <section className="space-y-2.5">
                    <h3 className="text-sm font-semibold text-slate-100">
                      Datos a tener en cuenta y contexto analítico
                    </h3>
                    <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg divide-y divide-[#1E293B]">
                      {takeaways.map((note, idx) => (
                        <div
                          key={idx}
                          className="px-4 py-3 text-xs text-slate-200 leading-relaxed"
                        >
                          {note}
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="space-y-2.5">
                    <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                      <span>Desglose por contexto (Localía y Descanso)</span>
                      <MetricInfoTooltip helpKey="splitContext" align="left" />
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-[#1E293B]">
                      {teamSplits.map((sp, idx) => (
                        <div key={idx} className="p-3">
                          <div className="flex items-center justify-between gap-1 text-[11px] text-slate-400">
                            <span className="truncate">{sp.label}</span>
                            <MetricInfoTooltip
                              helpKey="splitContext"
                              iconClassName="w-3 h-3"
                            />
                          </div>
                          <p className="mt-1 text-xs font-semibold font-mono tabular-nums text-slate-100">
                            {sp.value}
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>
                </>
              )}

              {/* TAB 3B: HISTORIA HISTÓRICA DE LA FRANQUICIA (Equipo) */}
              {activeInspectorTab === 'career' && team && (
                <CareerHistoryPanel
                  entityType="team"
                  entityId={team.id}
                  entityName={team.name}
                  teamAbbr={team.abbreviation}
                />
              )}

              {/* TAB 3: HISTORIAL DE PARTIDOS (Equipo - Columnas Personalizables Max 10) */}
              {activeInspectorTab === 'gamelog' && (
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-100">
                        Historial completo de partidos
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        {baseTeamGames.length} PJ · Elige hasta{' '}
                        {MAX_TEAM_LOG_COLUMNS} columnas estadísticas simultáneas
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowTeamColSelector((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        showTeamColSelector
                          ? 'bg-orange-500 text-slate-950 border-orange-500 font-semibold'
                          : 'bg-[#131C2E] border-[#1E293B] text-slate-200 hover:text-white'
                      }`}
                    >
                      <Columns3 className="w-3.5 h-3.5" />
                      <span>
                        Columnas ({selectedTeamLogCols.length}/{MAX_TEAM_LOG_COLUMNS})
                      </span>
                    </button>
                  </div>

                  {showTeamColSelector && (
                    <div className="bg-[#131C2E] border border-[#283548] rounded-lg p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-slate-200 font-medium">
                          Activa o cambia estadísticas ({selectedTeamLogCols.length} de{' '}
                          {MAX_TEAM_LOG_COLUMNS} columnas activas):
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedTeamLogCols([...DEFAULT_TEAM_LOG_COLUMNS])
                            }
                            className="px-2 py-1 text-[11px] bg-[#0B1120] hover:bg-[#1E293B] border border-[#1E293B] rounded text-slate-300 transition-colors whitespace-nowrap"
                          >
                            Equilibrado (10)
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedTeamLogCols([
                                'score',
                                'differential',
                                'reb',
                                'oreb',
                                'ast',
                                'stl',
                                'blk',
                                'tov',
                                'fg_split',
                                'fg3_split',
                              ])
                            }
                            className="px-2 py-1 text-[11px] bg-[#0B1120] hover:bg-[#1E293B] border border-[#1E293B] rounded text-slate-300 transition-colors whitespace-nowrap"
                          >
                            Caja Básica (10)
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedTeamLogCols([
                                'pointsFor',
                                'pointsAgainst',
                                'offRtg',
                                'defRtg',
                                'netRtg',
                                'pace',
                                'efgPct',
                                'tsPct',
                                'orebPct',
                                'tovPct',
                              ])
                            }
                            className="px-2 py-1 text-[11px] bg-[#0B1120] hover:bg-[#1E293B] border border-[#1E293B] rounded text-slate-300 transition-colors whitespace-nowrap"
                          >
                            4F y Eficiencia (10)
                          </button>
                        </div>
                      </div>

                      {selectedTeamLogCols.length >= MAX_TEAM_LOG_COLUMNS && (
                        <p className="text-[11px] text-amber-300">
                          Has alcanzado el máximo de {MAX_TEAM_LOG_COLUMNS}{' '}
                          columnas para conservar una lectura cómoda. Desmarca una
                          columna activa si deseas añadir otra distinta.
                        </p>
                      )}

                      {(
                        [
                          { family: 'basic' as const, title: 'Estadísticas básicas y ritmo' },
                          { family: 'shooting' as const, title: 'Series y porcentajes de tiro' },
                          { family: 'ratios' as const, title: '4 Factores, Ratings y eficiencia colectiva' },
                        ] as const
                      ).map((grp) => (
                        <div key={grp.family} className="space-y-1.5">
                          <p className="text-[11px] font-medium text-slate-400">
                            {grp.title}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {TEAM_GAME_LOG_COLUMNS.filter(
                              (c) => c.family === grp.family
                            ).map((col) => {
                              const active = selectedTeamLogCols.includes(col.key);
                              const blocked =
                                !active &&
                                selectedTeamLogCols.length >= MAX_TEAM_LOG_COLUMNS;
                              return (
                                <button
                                  key={col.key}
                                  type="button"
                                  disabled={blocked}
                                  onClick={() => handleToggleTeamLogColumn(col.key)}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono rounded border transition-colors whitespace-nowrap shrink-0 ${
                                    active
                                      ? 'bg-orange-500 text-slate-950 border-orange-500 font-semibold'
                                      : blocked
                                      ? 'bg-[#0B1120]/50 border-[#1E293B] text-slate-600 cursor-not-allowed'
                                      : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:text-white hover:border-slate-600'
                                  }`}
                                >
                                  {active && <Check className="w-3 h-3" />}
                                  <span>{col.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-auto max-h-[56vh]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className={STICKY_THEAD_CLASS}>
                        <tr className="border-b border-[#1E293B] text-slate-400">
                          <SortableTh
                            label="Fecha"
                            align="left"
                            compact
                            active={tLogSortKey === 'date'}
                            asc={tLogSortAsc}
                            onSort={() => toggleTLogSort('date')}
                            className="py-2.5 pl-3 pr-2"
                          />
                          <SortableTh
                            label="Partido"
                            align="left"
                            compact
                            active={tLogSortKey === 'matchup'}
                            asc={tLogSortAsc}
                            onSort={() => toggleTLogSort('matchup')}
                            className="py-2.5 px-2"
                          />
                          {activeTeamColumnDefs.map((col, idx) => (
                            <SortableTh
                              key={col.key}
                              label={col.label}
                              helpKey={col.helpKey}
                              align="right"
                              compact
                              active={tLogSortKey === col.key}
                              asc={tLogSortAsc}
                              onSort={() => toggleTLogSort(col.key)}
                              className={`py-2.5 ${
                                idx === activeTeamColumnDefs.length - 1
                                  ? 'pl-2 pr-3'
                                  : 'px-2'
                              }`}
                            />
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E293B] font-mono tabular-nums">
                        {baseTeamGames.length > 0 && (
                          <tr className="bg-[#0B1120]/85 text-slate-200 font-semibold">
                            <td
                              colSpan={2}
                              className="py-2 pl-3 pr-2 font-sans text-xs text-orange-300 whitespace-nowrap"
                            >
                              Media muestra ({baseTeamGames.length} PJ)
                            </td>
                            {activeTeamColumnDefs.map((col, idx) => (
                              <td
                                key={col.key}
                                className={`py-2 text-right whitespace-nowrap ${
                                  idx === activeTeamColumnDefs.length - 1
                                    ? 'pl-2 pr-3'
                                    : 'px-2'
                                }`}
                              >
                                {col.renderAverage(baseTeamGames)}
                              </td>
                            ))}
                          </tr>
                        )}

                        {visibleTeamLogGames.map((g) => (
                          <tr
                            key={g.eventId}
                            className={
                              recentTeamEventIdSet.has(g.eventId)
                                ? 'bg-orange-500/[0.04] hover:bg-[#182338]/70'
                                : 'hover:bg-[#182338]/70'
                            }
                          >
                            <td className="py-2 pl-3 pr-2 text-slate-300 whitespace-nowrap">
                              {formatShortDate(g.date)}
                            </td>
                            <td className="py-2 px-2 font-sans text-slate-200 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                                <span
                                  className={
                                    g.result === 'W'
                                      ? 'text-emerald-400 font-medium'
                                      : 'text-rose-400 font-medium'
                                  }
                                >
                                  {g.result}
                                </span>
                                <span className="text-slate-500">·</span>
                                <span className="text-slate-400">
                                  {g.isHome ? 'vs' : '@'}
                                </span>
                                <TeamLogo abbr={g.opponentAbbr} size="xs" />
                                <span>{g.opponentAbbr}</span>
                                {g.isBackToBack && (
                                  <span className="text-amber-400 text-[11px]">· B2B</span>
                                )}
                              </span>
                            </td>
                            {activeTeamColumnDefs.map((col, cIdx) => {
                              let toneClass = 'text-slate-300';
                              if (col.highlightTone === 'primary') {
                                toneClass = 'font-semibold text-slate-100';
                              } else if (col.highlightTone === 'orange') {
                                toneClass = 'text-orange-300 font-medium';
                              } else if (col.highlightTone === 'emerald') {
                                toneClass = 'text-emerald-300';
                              } else if (
                                col.highlightTone === 'signed' &&
                                col.numericForTone
                              ) {
                                const nv = col.numericForTone(g);
                                toneClass =
                                  nv > 0
                                    ? 'text-emerald-400 font-medium'
                                    : nv < 0
                                    ? 'text-rose-400 font-medium'
                                    : 'text-slate-400';
                              }
                              return (
                                <td
                                  key={col.key}
                                  className={`py-2 text-right whitespace-nowrap ${
                                    cIdx === activeTeamColumnDefs.length - 1
                                      ? 'pl-2 pr-3'
                                      : 'px-2'
                                  } ${toneClass}`}
                                >
                                  {col.renderCell(g)}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {baseTeamGames.length > 35 && (
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={() => setShowAllTeamLogRows((prev) => !prev)}
                        className="px-4 py-1.5 text-xs font-medium bg-[#131C2E] hover:bg-[#182338] border border-[#1E293B] rounded-lg text-slate-200 transition-colors"
                      >
                        {showAllTeamLogRows
                          ? 'Contraer a los 35 partidos más recientes'
                          : `Mostrar los ${baseTeamGames.length} partidos completos de la franquicia`}
                      </button>
                    </div>
                  )}
                </section>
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

              {/* TAB 5: NBA.COM PRO & ZONAS (Equipo) */}
              {activeInspectorTab === 'nba_lab' && (
                <section className="space-y-6">
                  {loadingAdvanced && !teamAdvancedDossier ? (
                    <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-8 text-center text-xs text-slate-400">
                      Cargando estadísticas avanzadas oficiales de NBA.com...
                    </div>
                  ) : (
                    <>
                      {teamAdvancedDossier?.shotZones && (
                        <ShotZonesCourtPanel
                          zones={teamAdvancedDossier.shotZones}
                          title={`Mapa Colectivo de Tiro por Zonas: ${team.name}`}
                          subtitle={`Temporada 2026-27 · Promedios Oficiales de Franquicia`}
                        />
                      )}

                      {Boolean(teamAdvancedDossier?.playtypesOff?.length || teamAdvancedDossier?.playtypesDef?.length) && (
                        <PlaytypesPanel
                          playtypes={{
                            entityId: team.id,
                            entityName: team.name,
                            teamId: team.id,
                            teamAbbr: team.abbreviation,
                            gp: (team.wins + team.losses) || team.games?.length || 0,
                            totalPossOff: 0,
                            topPlayTypeOff: teamAdvancedDossier?.playtypesOff?.[0] || null,
                            topPlayTypeDef: teamAdvancedDossier?.playtypesDef?.[0] || null,
                            offensive: teamAdvancedDossier?.playtypesOff || [],
                            defensive: teamAdvancedDossier?.playtypesDef || [],
                          }}
                          entityName={team.name}
                          entityType="team"
                        />
                      )}

                      <ClutchAndDefensePanel
                        clutch={teamAdvancedDossier?.clutch}
                        defenseHustle={teamAdvancedDossier?.defenseHustle}
                        tracking={teamAdvancedDossier?.tracking}
                        entityName={team.name}
                        leagueBenchmarks={chartLeagueBenchmarks}
                      />

                      {teamAdvancedDossier?.fourFactors && (
                        <FourFactorsFullPanel
                          fourFactors={teamAdvancedDossier.fourFactors}
                          entityName={team.name}
                          leagueBenchmarks={chartLeagueBenchmarks}
                        />
                      )}

                      {teamAdvancedDossier?.scoring && (
                        <ScoringSplitsPanel
                          scoring={teamAdvancedDossier.scoring}
                          entityName={team.name}
                          leagueBenchmarks={chartLeagueBenchmarks}
                        />
                      )}

                      {teamAdvancedDossier?.violations && (
                        <ViolationsPanel
                          violations={teamAdvancedDossier.violations}
                          entityName={team.name}
                          leagueBenchmarks={chartLeagueBenchmarks}
                        />
                      )}

                      {teamAdvancedDossier?.onOffSplits && teamAdvancedDossier.onOffSplits.length > 0 && (
                        <OnOffSplitsPanel
                          splits={teamAdvancedDossier.onOffSplits}
                          title={`Impacto On / Off Court de la Plantilla (${team.abbreviation})`}
                          leagueBenchmarks={chartLeagueBenchmarks}
                        />
                      )}

                      <TeamLineupsPanel
                        lineups5={teamAdvancedDossier?.lineups5}
                        lineups3={teamAdvancedDossier?.lineups3}
                        lineups2={teamAdvancedDossier?.lineups2}
                        teamAbbr={team.abbreviation}
                        onInspectPlayer={(pId, pName) => {
                          void onSelectRosterPlayer({
                            id: pId,
                            name: pName || pId,
                            teamAbbr: team.abbreviation,
                            position: '',
                          });
                        }}
                      />

                      {showHeroicBadges && (
                        <HeroicShotsPanel
                          shots={teamAdvancedDossier?.heroicShots || []}
                          entityName={team.name}
                          entityType="team"
                          onInspectPlayer={(pId, pName) => {
                            void onSelectRosterPlayer({
                              id: pId,
                              name: pName || pId,
                              teamAbbr: team.abbreviation,
                              position: '',
                            });
                          }}
                        />
                      )}
                    </>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
