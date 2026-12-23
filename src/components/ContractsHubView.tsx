import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  BookOpen,
  Briefcase,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  DollarSign,
  GitBranch,
  HelpCircle,
  Layers,
  Lock,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Scale,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Ticket,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  ActiveSection,
  CbaSeasonThresholds,
  CbaTeamTier,
  FutureDraftPicksPayload,
  LeagueContractsPayload,
  LeagueTransactionsPayload,
  NbaTransactionItem,
  PlayerSummary,
  TeamSummary,
  TradeExceptionRecord,
} from '../types/nba';
import {
  formatSalaryCompact,
  formatSalaryExact,
  formatSalaryShort,
  formatSignedSalaryShort,
  getCbaTierVisualMeta,
  getEfficiencyTierMeta,
} from '../utils/contractsClient';
import {
  TPE_CBA_ALLOWANCE,
  computeTpeLifeRemainingPct,
  flattenLeagueTradeExceptions,
  formatTpeDateEs,
  summarizeLeagueTradeExceptions,
} from '../utils/tradeExceptionsEngine';
import {
  fetchLeagueTransactionsClient,
  formatTransactionDateEs,
  peekCachedTransactionsClient,
} from '../utils/transactionsClient';
import {
  buildDidacticTradePresets,
  buildHistoricalTradeReplayState,
  estimateLuxuryTaxBill,
  evaluateMultiTeamTrade,
  type DidacticTradePreset,
} from '../utils/tradeMachineEngine';
import {
  buildTradePlayoffsScenario,
  type TradePlayoffsScenario,
} from '../utils/tradePlayoffsBridgeEngine';
import { ExportImageButton } from './ExportImageButton';
import { SocialExportToolbar } from './standings/SocialExportToolbar';
import type {
  SocialCardExportConfig,
  SocialExportFormat,
} from '../utils/exportSocialCard';
import {
  buildTableSnapshotBlob,
  buildTradeMachineSnapshotBlob,
  type TableSnapshotCell,
  type TradeMachineSnapshotAsset,
} from '../utils/exportImageCard';
import { CapSheetMultiYearWarRoomPanel } from './contracts/CapSheetMultiYearWarRoomPanel';
import { TeamLogo, PlayerAvatar } from './NbaVisuals';
import { StickyTableScrollContainer } from './StickyTableScrollContainer';
import { useHoverPreview } from '../context/HoverPreviewContext';
import {
  useResolvedSubmenus,
  useSectionTitle,
} from '../context/SidebarMenuConfigContext';
import {
  buildVisibleContractsPrimaryBlocks,
  getContractsPrimaryBlock,
  isPayrollCbaSubTab,
  resolveContractsBlockTargetTab,
  type ContractsPrimaryBlockId,
  type PayrollCbaSubTabId,
} from '../utils/contractsNavigation';

import { normalizeSearchText } from '../utils/analytics';

export interface PreselectContractTarget {
  mode: 'sheets' | 'tpe' | 'trademachine' | 'transactions';
  teamAbbr: string;
  contractRecordId?: string | null;
  playerId?: string | null;
  playerName?: string | null;
  tpeId?: string | null;
  capSheetSubMode?: 'current' | 'multiyear';
  preserveDraft?: boolean;
}

interface ContractsHubViewProps {
  contractsData: LeagueContractsPayload | null;
  futurePicksData?: FutureDraftPicksPayload | null;
  players?: PlayerSummary[];
  teams?: TeamSummary[];
  watchlistIds?: Set<string>;
  loading: boolean;
  errorMsg: string | null;
  preselectTradeTeamAbbr?: string | null;
  onClearPreselectTradeTeam?: () => void;
  preselectContractTarget?: PreselectContractTarget | null;
  onClearPreselectContractTarget?: () => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onNavigateSection: (section: ActiveSection) => void;
  onSimulateTradeInPlayoffs?: (scenario: TradePlayoffsScenario) => void;
  onRefresh: () => void;
}

type ContractsTab = 'sheets' | 'tpe' | 'transactions' | 'guide' | 'trademachine';
type TeamSortMode = 'payroll_desc' | 'payroll_asc' | 'apron_margin' | 'alpha';
type RosterTableView = 'current' | 'multiyear';
type CapSheetSubMode = 'current' | 'multiyear';

const EMPTY_WATCHLIST_SET = new Set<string>();
const EMPTY_PLAYERS_LIST: PlayerSummary[] = [];
const EMPTY_TEAMS_LIST: TeamSummary[] = [];
const TRADE_MACHINE_DRAFT_STORAGE_KEY = 'radarnba_tm_draft_v1';

interface PersistedTradeMachineDraft {
  teamCount: 2 | 3 | 4;
  strictMode: boolean;
  teams: [string, string, string, string];
  outgoingPlayerIds: Record<number, string[]>;
  playerDestinations: Record<string, number>;
  outgoingPickIds: Record<number, string[]>;
  pickDestinations: Record<string, number>;
  tpeAssignmentsByTeam: Record<number, Record<string, string>>;
}

function loadTradeMachineDraft(): PersistedTradeMachineDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(TRADE_MACHINE_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedTradeMachineDraft>;
    if (!parsed || !Array.isArray(parsed.teams) || parsed.teams.length !== 4) return null;
    const cnt = parsed.teamCount === 3 || parsed.teamCount === 4 ? parsed.teamCount : 2;
    return {
      teamCount: cnt,
      strictMode: typeof parsed.strictMode === 'boolean' ? parsed.strictMode : true,
      teams: [
        String(parsed.teams[0] || 'LAL'),
        String(parsed.teams[1] || 'BOS'),
        String(parsed.teams[2] || 'GSW'),
        String(parsed.teams[3] || 'MIA'),
      ],
      outgoingPlayerIds: parsed.outgoingPlayerIds || { 0: [], 1: [], 2: [], 3: [] },
      playerDestinations: parsed.playerDestinations || {},
      outgoingPickIds: parsed.outgoingPickIds || { 0: [], 1: [], 2: [], 3: [] },
      pickDestinations: parsed.pickDestinations || {},
      tpeAssignmentsByTeam: parsed.tpeAssignmentsByTeam || { 0: {}, 1: {}, 2: {}, 3: {} },
    };
  } catch {
    return null;
  }
}

const DEFAULT_THRESHOLDS: CbaSeasonThresholds = {
  seasonLabel: '2026-27',
  salaryFloor: 148_465_000,
  salaryCap: 164_961_000,
  luxuryTax: 200_428_000,
  firstApron: 209_015_000,
  secondApron: 221_686_000,
  nonTaxpayerMle: 15_044_000,
  roomMle: 9_366_000,
  taxpayerMle: 6_064_000,
  biAnnualException: 5_477_000,
  rookieMinimum: 1_272_870,
  veteranMinimum: 2_296_274,
  twoWaySalary: 636_435,
};

const CBA_TIER_ORDER: CbaTeamTier[] = [
  'second_apron',
  'first_apron',
  'luxury_tax',
  'over_cap',
  'under_cap',
  'under_floor',
];

const CbaGuideTab = lazy(() => import('./contracts/CbaGuideTab'));
const TransactionsCenterTab = lazy(() => import('./contracts/TransactionsCenterTab'));
const TradeExceptionsTab = lazy(() => import('./contracts/TradeExceptionsTab'));

function formatDeltaStat(value: number, suffix = ''): string {
  const rounded = Math.round(value * 10) / 10;
  if (Math.abs(rounded) < 0.05) return `0.0${suffix}`;
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}${suffix}`;
}

export function ContractsHubView({
  contractsData,
  futurePicksData = null,
  players = EMPTY_PLAYERS_LIST,
  teams = EMPTY_TEAMS_LIST,
  watchlistIds = EMPTY_WATCHLIST_SET,
  loading,
  errorMsg,
  preselectTradeTeamAbbr = null,
  onClearPreselectTradeTeam,
  preselectContractTarget = null,
  onClearPreselectContractTarget,
  onInspectEntity,
  onNavigateSection,
  onSimulateTradeInPlayoffs,
  onRefresh,
}: ContractsHubViewProps) {
  const { showPreview, hidePreview } = useHoverPreview();
  const sectionTitle = useSectionTitle('contracts', 'Contratos y Trade Machine');
  const baseContractsTabs = useMemo(
    () => [
      { id: 'transactions' as const, label: 'Centro de Fichajes', icon: Briefcase },
      { id: 'sheets' as const, label: 'Nóminas y Cap Sheets', icon: Layers },
      { id: 'tpe' as const, label: 'Trade Exceptions', icon: Ticket },
      { id: 'trademachine' as const, label: 'Trade Machine', icon: ArrowLeftRight },
      { id: 'guide' as const, label: 'Guía CBA y Aprons', icon: HelpCircle },
    ],
    []
  );
  const resolvedSubmenus = useResolvedSubmenus('contracts', baseContractsTabs);
  const [activeTab, setActiveTab] = useState<ContractsTab>(
    () => resolvedSubmenus.defaultTabId
  );
  const [lastPayrollCbaSubTab, setLastPayrollCbaSubTab] =
    useState<PayrollCbaSubTabId>('sheets');

  useEffect(() => {
    if (!resolvedSubmenus.visibleItems.some((tab) => tab.id === activeTab)) {
      setActiveTab(resolvedSubmenus.defaultTabId);
    }
  }, [resolvedSubmenus, activeTab]);

  useEffect(() => {
    if (isPayrollCbaSubTab(activeTab)) {
      setLastPayrollCbaSubTab(activeTab);
    }
  }, [activeTab]);

  const primaryBlocks = useMemo(
    () => buildVisibleContractsPrimaryBlocks(resolvedSubmenus.visibleItems),
    [resolvedSubmenus.visibleItems]
  );

  const activePrimaryBlockId: ContractsPrimaryBlockId =
    getContractsPrimaryBlock(activeTab);

  const activeBlockDef = useMemo(
    () =>
      primaryBlocks.find((b) => b.id === activePrimaryBlockId) ||
      primaryBlocks[0] ||
      null,
    [primaryBlocks, activePrimaryBlockId]
  );

  const submenuIconById = useMemo(() => {
    const map = new Map<ContractsTab, typeof Layers>();
    for (const item of baseContractsTabs) {
      map.set(item.id, item.icon);
    }
    return map;
  }, [baseContractsTabs]);

  // Tab: Centro de Fichajes (lazy loaded on demand)
  const [transactionsData, setTransactionsData] =
    useState<LeagueTransactionsPayload | null>(() => peekCachedTransactionsClient());
  const [transactionsLoading, setTransactionsLoading] = useState<boolean>(false);
  const [transactionsError, setTransactionsError] = useState<string | null>(null);

  const fetchTransactions = useCallback(async (forceRefresh = false) => {
    setTransactionsLoading(true);
    setTransactionsError(null);
    try {
      const payload = await fetchLeagueTransactionsClient(forceRefresh);
      setTransactionsData(payload);
    } catch (err) {
      setTransactionsError(
        err instanceof Error
          ? err.message
          : 'No se pudo cargar el Centro de Fichajes NBA.'
      );
    } finally {
      setTransactionsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab !== 'transactions') return;
    if (transactionsData) return;
    void fetchTransactions(false);
  }, [activeTab, transactionsData, fetchTransactions]);

  // Tab 1 state: Cap Sheets
  const [confFilter, setConfFilter] = useState<'all' | 'East' | 'West'>('all');
  const [tierFilter, setTierFilter] = useState<string>('all');
  const [teamSort, setTeamSort] = useState<TeamSortMode>('payroll_desc');
  const [teamSearch, setTeamSearch] = useState('');
  const [selectedTeamAbbr, setSelectedTeamAbbr] = useState<string>('LAL');
  const [capSheetSubMode, setCapSheetSubMode] = useState<CapSheetSubMode>('current');
  const [rosterTableView, setRosterTableView] = useState<RosterTableView>('current');

  // Tab 3 state: Trade Machine (2 to 4 teams, restored from session draft if returning from Playoffs)
  const [initialTradeDraft] = useState<PersistedTradeMachineDraft | null>(() =>
    loadTradeMachineDraft()
  );
  const [tradeTeamCount, setTradeTeamCount] = useState<2 | 3 | 4>(
    () => initialTradeDraft?.teamCount ?? 2
  );
  const [tradeModeStrict, setTradeModeStrict] = useState<boolean>(
    () => initialTradeDraft?.strictMode ?? true
  );
  const [tradeTeams, setTradeTeams] = useState<[string, string, string, string]>(
    () => initialTradeDraft?.teams ?? ['LAL', 'BOS', 'GSW', 'MIA']
  );
  const [outgoingPlayerIds, setOutgoingPlayerIds] = useState<Record<number, Set<string>>>(() => ({
    0: new Set(initialTradeDraft?.outgoingPlayerIds?.[0] ?? []),
    1: new Set(initialTradeDraft?.outgoingPlayerIds?.[1] ?? []),
    2: new Set(initialTradeDraft?.outgoingPlayerIds?.[2] ?? []),
    3: new Set(initialTradeDraft?.outgoingPlayerIds?.[3] ?? []),
  }));
  const [playerDestinations, setPlayerDestinations] = useState<Record<string, number>>(
    () => initialTradeDraft?.playerDestinations ?? {}
  );
  const [outgoingPickIds, setOutgoingPickIds] = useState<Record<number, Set<string>>>(() => ({
    0: new Set(initialTradeDraft?.outgoingPickIds?.[0] ?? []),
    1: new Set(initialTradeDraft?.outgoingPickIds?.[1] ?? []),
    2: new Set(initialTradeDraft?.outgoingPickIds?.[2] ?? []),
    3: new Set(initialTradeDraft?.outgoingPickIds?.[3] ?? []),
  }));
  const [pickDestinations, setPickDestinations] = useState<Record<string, number>>(
    () => initialTradeDraft?.pickDestinations ?? {}
  );
  const [expandedPicksSlot, setExpandedPicksSlot] = useState<Record<number, boolean>>({
    0: false,
    1: false,
    2: false,
    3: false,
  });
  const [tradeRosterSearch, setTradeRosterSearch] = useState<Record<number, string>>({
    0: '',
    1: '',
    2: '',
    3: '',
  });
  // Manual TPE assignment per receiving team slot: teamIdx -> { [incomingPlayerId]: tpeId }
  const [tpeAssignmentsByTeam, setTpeAssignmentsByTeam] = useState<
    Record<number, Record<string, string>>
  >(() => ({
    0: initialTradeDraft?.tpeAssignmentsByTeam?.[0] ?? {},
    1: initialTradeDraft?.tpeAssignmentsByTeam?.[1] ?? {},
    2: initialTradeDraft?.tpeAssignmentsByTeam?.[2] ?? {},
    3: initialTradeDraft?.tpeAssignmentsByTeam?.[3] ?? {},
  }));
  const [highlightedTpeId, setHighlightedTpeId] = useState<string | null>(null);
  // Active official trade being replayed with pre-trade rosters so executed moves appear in their true direction
  const [historicalReplayTx, setHistoricalReplayTx] = useState<NbaTransactionItem | null>(null);

  // Persist Trade Machine draft in sessionStorage so jumping to Playoffs and back preserves exact picks
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const payload: PersistedTradeMachineDraft = {
        teamCount: tradeTeamCount,
        strictMode: tradeModeStrict,
        teams: tradeTeams,
        outgoingPlayerIds: {
          0: Array.from(outgoingPlayerIds[0] || []),
          1: Array.from(outgoingPlayerIds[1] || []),
          2: Array.from(outgoingPlayerIds[2] || []),
          3: Array.from(outgoingPlayerIds[3] || []),
        },
        playerDestinations,
        outgoingPickIds: {
          0: Array.from(outgoingPickIds[0] || []),
          1: Array.from(outgoingPickIds[1] || []),
          2: Array.from(outgoingPickIds[2] || []),
          3: Array.from(outgoingPickIds[3] || []),
        },
        pickDestinations,
        tpeAssignmentsByTeam,
      };
      window.sessionStorage.setItem(TRADE_MACHINE_DRAFT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    tradeTeamCount,
    tradeModeStrict,
    tradeTeams,
    outgoingPlayerIds,
    playerDestinations,
    outgoingPickIds,
    pickDestinations,
    tpeAssignmentsByTeam,
  ]);

  const th = contractsData?.thresholds || DEFAULT_THRESHOLDS;
  const teamsList = contractsData?.teams || [];
  const summary = contractsData?.summary;
  const futurePicksTeams = futurePicksData?.teams || [];
  const allTradeExceptions = useMemo(
    () => flattenLeagueTradeExceptions(contractsData),
    [contractsData]
  );
  const tpeSummary = useMemo(
    () =>
      contractsData?.tradeExceptionsSummary ||
      summarizeLeagueTradeExceptions(allTradeExceptions),
    [contractsData, allTradeExceptions]
  );
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const selectedTeamSheet = useMemo(() => {
    return (
      teamsList.find((t) => t.teamAbbr === selectedTeamAbbr) ||
      teamsList[0] ||
      null
    );
  }, [teamsList, selectedTeamAbbr]);

  const filteredTeamsForSheets = useMemo(() => {
    const filtered = teamsList.filter((t) => {
      if (confFilter !== 'all' && t.conference !== confFilter) return false;
      if (tierFilter !== 'all' && t.cbaTier !== tierFilter) return false;
      if (teamSearch) {
        const query = teamSearch.toLowerCase();
        const hay = `${t.teamName} ${t.teamAbbr} ${t.division}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    const sorted = [...filtered];
    if (teamSort === 'payroll_desc') {
      sorted.sort((a, b) => b.activePayroll - a.activePayroll);
    } else if (teamSort === 'payroll_asc') {
      sorted.sort((a, b) => a.activePayroll - b.activePayroll);
    } else if (teamSort === 'apron_margin') {
      sorted.sort((a, b) => b.distanceToSecondApron - a.distanceToSecondApron);
    } else {
      sorted.sort((a, b) => a.teamName.localeCompare(b.teamName, 'es'));
    }
    return sorted;
  }, [teamsList, confFilter, tierFilter, teamSearch, teamSort]);

  const teamsByCbaTier = useMemo(() => {
    const map: Record<CbaTeamTier, typeof teamsList> = {
      second_apron: [],
      first_apron: [],
      luxury_tax: [],
      over_cap: [],
      under_cap: [],
      under_floor: [],
    };
    for (const t of teamsList) {
      map[t.cbaTier].push(t);
    }
    for (const tier of CBA_TIER_ORDER) {
      map[tier].sort((a, b) => b.activePayroll - a.activePayroll);
    }
    return map;
  }, [teamsList]);

  const historicalReplayState = useMemo(() => {
    if (!historicalReplayTx || teamsList.length === 0) return null;
    return buildHistoricalTradeReplayState({
      transaction: historicalReplayTx,
      teamsList,
      thresholds: th,
    });
  }, [historicalReplayTx, teamsList, th]);

  const effectiveTradeTeamsList = useMemo(
    () => historicalReplayState?.replayTeamsList || teamsList,
    [historicalReplayState, teamsList]
  );

  const tradeEvaluation = useMemo(
    () =>
      evaluateMultiTeamTrade({
        teamCount: tradeTeamCount,
        strictMode: tradeModeStrict,
        tradeTeams,
        outgoingPlayerIds,
        playerDestinations,
        outgoingPickIds,
        pickDestinations,
        tpeAssignmentsByTeam,
        futurePicksTeams,
        teamsList: effectiveTradeTeamsList,
        thresholds: th,
      }),
    [
      tradeTeamCount,
      tradeModeStrict,
      tradeTeams,
      outgoingPlayerIds,
      playerDestinations,
      outgoingPickIds,
      pickDestinations,
      tpeAssignmentsByTeam,
      futurePicksTeams,
      effectiveTradeTeamsList,
      th,
    ]
  );

  const didacticPresets = useMemo(
    () => buildDidacticTradePresets(teamsList),
    [teamsList]
  );

  const handleClearTrade = () => {
    setHistoricalReplayTx(null);
    setOutgoingPlayerIds({
      0: new Set(),
      1: new Set(),
      2: new Set(),
      3: new Set(),
    });
    setPlayerDestinations({});
    setOutgoingPickIds({
      0: new Set(),
      1: new Set(),
      2: new Set(),
      3: new Set(),
    });
    setPickDestinations({});
    setTpeAssignmentsByTeam({ 0: {}, 1: {}, 2: {}, 3: {} });
    setHighlightedTpeId(null);
  };

  const handleChangeTradeTeam = (slotIdx: number, nextAbbr: string) => {
    setHistoricalReplayTx(null);
    setTradeTeams((prev) => {
      const copy = [...prev] as [string, string, string, string];
      const existingSlot = copy.findIndex((abbr, idx) => idx !== slotIdx && abbr === nextAbbr);
      const previousAbbr = copy[slotIdx];
      copy[slotIdx] = nextAbbr;
      // Prevent duplicate franchises by swapping cleanly if selected elsewhere
      if (existingSlot !== -1) {
        copy[existingSlot] = previousAbbr;
      }
      return copy;
    });
    setOutgoingPlayerIds((prev) => ({
      ...prev,
      [slotIdx]: new Set(),
    }));
    setOutgoingPickIds((prev) => ({
      ...prev,
      [slotIdx]: new Set(),
    }));
    setTpeAssignmentsByTeam((prev) => ({
      ...prev,
      [slotIdx]: {},
    }));
    setHighlightedTpeId(null);
  };

  const handleSwapTwoTeams = () => {
    setTradeTeams((prev) => [prev[1], prev[0], prev[2], prev[3]]);
    setOutgoingPlayerIds((prev) => ({
      ...prev,
      0: new Set(prev[1] || []),
      1: new Set(prev[0] || []),
    }));
    setOutgoingPickIds((prev) => ({
      ...prev,
      0: new Set(prev[1] || []),
      1: new Set(prev[0] || []),
    }));
    setTpeAssignmentsByTeam((prev) => ({
      ...prev,
      0: { ...(prev[1] || {}) },
      1: { ...(prev[0] || {}) },
    }));
  };

  const handlePreloadTeamIntoTradeMachine = (abbr: string, tpeId?: string | null) => {
    setHistoricalReplayTx(null);
    setTradeTeams((prev) => {
      const copy = [...prev] as [string, string, string, string];
      const existingIdx = copy.indexOf(abbr);
      if (existingIdx === 0) return copy;
      if (existingIdx > 0) {
        copy[existingIdx] = copy[0];
        copy[0] = abbr;
      } else {
        copy[0] = abbr;
      }
      return copy;
    });
    handleClearTrade();
    setHighlightedTpeId(tpeId || null);
    setExpandedPicksSlot((prev) => ({ ...prev, 0: true }));
    setActiveTab('trademachine');
  };

  const handleUseTpeInTradeMachine = useCallback(
    (tpe: TradeExceptionRecord) => {
      handlePreloadTeamIntoTradeMachine(tpe.teamAbbr.toUpperCase(), tpe.id);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useEffect(() => {
    if (!preselectTradeTeamAbbr) return;
    handlePreloadTeamIntoTradeMachine(preselectTradeTeamAbbr);
    onClearPreselectTradeTeam?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectTradeTeamAbbr]);

  useEffect(() => {
    if (!preselectContractTarget) return;
    const upperAbbr = preselectContractTarget.teamAbbr.toUpperCase();

    if (preselectContractTarget.mode === 'sheets') {
      if (upperAbbr) setSelectedTeamAbbr(upperAbbr);
      setCapSheetSubMode(preselectContractTarget.capSheetSubMode ?? 'current');
      setActiveTab('sheets');
      onClearPreselectContractTarget?.();
      return;
    }

    if (preselectContractTarget.mode === 'tpe') {
      setActiveTab('tpe');
      onClearPreselectContractTarget?.();
      return;
    }

    if (preselectContractTarget.mode === 'transactions') {
      setActiveTab('transactions');
      onClearPreselectContractTarget?.();
      return;
    }

    if (preselectContractTarget.mode === 'trademachine' && preselectContractTarget.preserveDraft) {
      setActiveTab('trademachine');
      onClearPreselectContractTarget?.();
      return;
    }

    // Trade Machine mode: wait until contractsData is available so we can pre-check the player
    if (!contractsData) return;

    const nextTeams = [...tradeTeams] as [string, string, string, string];
    const existingIdx = nextTeams.indexOf(upperAbbr);
    if (existingIdx > 0) {
      nextTeams[existingIdx] = nextTeams[0];
      nextTeams[0] = upperAbbr;
    } else if (existingIdx === -1) {
      nextTeams[0] = upperAbbr;
    }

    const teamSheet = contractsData.teams.find(
      (t) => t.teamAbbr.toUpperCase() === upperAbbr
    );
    const targetNameNorm = preselectContractTarget.playerName
      ? normalizeSearchText(preselectContractTarget.playerName)
      : '';
    const matchedPlayer = teamSheet?.players.find(
      (p) =>
        (preselectContractTarget.contractRecordId &&
          p.id === preselectContractTarget.contractRecordId) ||
        (preselectContractTarget.playerId &&
          (p.playerId === preselectContractTarget.playerId ||
            p.espnId === preselectContractTarget.playerId)) ||
        (targetNameNorm &&
          (p.nameNorm || normalizeSearchText(p.name)) === targetNameNorm)
    );

    setHistoricalReplayTx(null);
    setTradeTeams(nextTeams);
    setOutgoingPlayerIds({
      0: matchedPlayer ? new Set([matchedPlayer.id]) : new Set(),
      1: new Set(),
      2: new Set(),
      3: new Set(),
    });
    setPlayerDestinations(matchedPlayer ? { [matchedPlayer.id]: 1 } : {});
    setOutgoingPickIds({ 0: new Set(), 1: new Set(), 2: new Set(), 3: new Set() });
    setPickDestinations({});
    setTpeAssignmentsByTeam({ 0: {}, 1: {}, 2: {}, 3: {} });
    setHighlightedTpeId(preselectContractTarget.tpeId || null);
    setTradeRosterSearch({ 0: '', 1: '', 2: '', 3: '' });
    setActiveTab('trademachine');
    onClearPreselectContractTarget?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectContractTarget, contractsData]);

  const handleApplyPreset = (preset: DidacticTradePreset) => {
    setHistoricalReplayTx(null);
    setTradeTeamCount(preset.teamCount);
    setTradeModeStrict(preset.strictMode);
    setTradeTeams(preset.teams);
    setOutgoingPlayerIds({
      0: new Set(preset.outgoingByIdx[0] || []),
      1: new Set(preset.outgoingByIdx[1] || []),
      2: new Set(preset.outgoingByIdx[2] || []),
      3: new Set(preset.outgoingByIdx[3] || []),
    });
    setPlayerDestinations({ ...preset.destinations });
    setOutgoingPickIds({ 0: new Set(), 1: new Set(), 2: new Set(), 3: new Set() });
    setPickDestinations({});
    setTpeAssignmentsByTeam({ 0: {}, 1: {}, 2: {}, 3: {} });
    setHighlightedTpeId(null);
    setTradeRosterSearch({ 0: '', 1: '', 2: '', 3: '' });
  };

  const handleOpenCapSheetFromMarket = useCallback((teamAbbr: string) => {
    setSelectedTeamAbbr(teamAbbr.toUpperCase());
    setActiveTab('sheets');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleOpenFuturePicksFromMarket = useCallback(() => {
    onNavigateSection('draft');
  }, [onNavigateSection]);

  const handleOpenTransactionInTradeMachine = useCallback(
    (tx: NbaTransactionItem) => {
      if (contractsData && tx.category === 'trade' && tx.tradeBreakdown && tx.tradeBreakdown.sides.length >= 2) {
        const replay = buildHistoricalTradeReplayState({
          transaction: tx,
          teamsList: contractsData.teams,
          thresholds: th,
        });
        if (replay) {
          setHistoricalReplayTx(tx);
          setTradeTeamCount(replay.teamCount);
          setTradeTeams(replay.teams);
          setOutgoingPlayerIds(replay.outgoingPlayerIds);
          setPlayerDestinations(replay.playerDestinations);
          setOutgoingPickIds({ 0: new Set(), 1: new Set(), 2: new Set(), 3: new Set() });
          setPickDestinations({});
          setTpeAssignmentsByTeam({ 0: {}, 1: {}, 2: {}, 3: {} });
          setHighlightedTpeId(null);
          setTradeRosterSearch({ 0: '', 1: '', 2: '', 3: '' });
          setActiveTab('trademachine');
          if (typeof window !== 'undefined') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
          return;
        }
      }

      setHistoricalReplayTx(null);
      const fallbackPool = ['LAL', 'BOS', 'GSW', 'MIA'];
      const involved =
        tx.tradeBreakdown && tx.tradeBreakdown.sides.length >= 2
          ? tx.tradeBreakdown.sides.map((s) => s.teamAbbr.toUpperCase()).slice(0, 4)
          : [tx.primaryTeamAbbr.toUpperCase()];

      const filledTeams: string[] = [...involved];
      for (const abbr of fallbackPool) {
        if (filledTeams.length >= 4) break;
        if (!filledTeams.includes(abbr)) filledTeams.push(abbr);
      }

      const nextCount = (Math.min(4, Math.max(2, involved.length)) as 2 | 3 | 4);
      const nextTeams = [
        filledTeams[0] || 'LAL',
        filledTeams[1] || 'BOS',
        filledTeams[2] || 'GSW',
        filledTeams[3] || 'MIA',
      ] as [string, string, string, string];

      const nextOutgoing: Record<number, Set<string>> = {
        0: new Set(),
        1: new Set(),
        2: new Set(),
        3: new Set(),
      };
      const nextDestinations: Record<string, number> = {};

      if (contractsData && tx.players.length > 0) {
        const lead = tx.players[0];
        const sheet = contractsData.teams.find(
          (t) => t.teamAbbr.toUpperCase() === nextTeams[0]
        );
        if (sheet) {
          const targetNorm = normalizeSearchText(lead.name);
          const matched = sheet.players.find(
            (cp) =>
              (lead.playerId &&
                (cp.playerId === lead.playerId || cp.espnId === lead.playerId)) ||
              (targetNorm &&
                (cp.nameNorm || normalizeSearchText(cp.name)) === targetNorm)
          );
          if (matched) {
            nextOutgoing[0].add(matched.id);
            nextDestinations[matched.id] = 1;
          }
        }
      }

      setTradeTeamCount(nextCount);
      setTradeTeams(nextTeams);
      setOutgoingPlayerIds(nextOutgoing);
      setPlayerDestinations(nextDestinations);
      setOutgoingPickIds({ 0: new Set(), 1: new Set(), 2: new Set(), 3: new Set() });
      setPickDestinations({});
      setTpeAssignmentsByTeam({ 0: {}, 1: {}, 2: {}, 3: {} });
      setHighlightedTpeId(null);
      setTradeRosterSearch({ 0: '', 1: '', 2: '', 3: '' });
      setActiveTab('trademachine');
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [contractsData, th]
  );

  const handleExportSnapshot = async () => {
    const dateSlug = new Date().toISOString().slice(0, 10);

    // 1) Trade Machine Dedicated Broadcast PNG Card (with RadarNBA Watermark)
    if (activeTab === 'trademachine') {
      const abbrChain = tradeEvaluation.teamResults.map((r) => r.teamAbbr).join('-');
      const statusLabel = !tradeEvaluation.hasAnyPlayers
        ? 'SIMULADOR LISTO'
        : !tradeModeStrict
        ? 'MODO SANDBOX'
        : tradeEvaluation.isOverallValid
        ? 'VÁLIDO CBA 2026-27'
        : `INVÁLIDO (${tradeEvaluation.totalViolations} INFR.)`;

      const statusTone = !tradeEvaluation.hasAnyPlayers
        ? ('neutral' as const)
        : !tradeModeStrict
        ? ('sky' as const)
        : tradeEvaluation.isOverallValid
        ? ('positive' as const)
        : ('negative' as const);

      return buildTradeMachineSnapshotBlob({
        filename: `radarnba-trade-machine-${abbrChain.toLowerCase()}-${dateSlug}.png`,
        categoryTag: `TRADE MACHINE CBA 2026-27 · ${tradeTeamCount} EQUIPOS`,
        title: `Simulación de Traspaso: ${tradeEvaluation.teamResults.map((r) => r.teamAbbr).join(' ↔ ')}`,
        subtitle: `${tradeModeStrict ? 'Validación Estricta CBA + Regla Stepien' : 'Modo Libre (Sandbox)'} · ${tradeEvaluation.totalPlayersMoved} contrato${tradeEvaluation.totalPlayersMoved === 1 ? '' : 's'}${tradeEvaluation.totalPicksMoved > 0 ? ` · ${tradeEvaluation.totalPicksMoved} ronda${tradeEvaluation.totalPicksMoved === 1 ? '' : 's'} Draft` : ''} · ${formatSalaryCompact(tradeEvaluation.totalSalaryMoved)} movidos`,
        verdictBadgeText: statusLabel,
        verdictBadgeTone: statusTone,
        showWatermark: true,
        kpis: [
          {
            label: 'VEREDICTO CBA',
            value: statusLabel,
            sublabel: tradeModeStrict ? 'Aprons + Emparejamiento + Stepien' : 'Sin restricciones CBA',
            tone: statusTone,
          },
          {
            label: 'ACTIVOS MOVIDOS',
            value:
              tradeEvaluation.totalPicksMoved > 0
                ? `${tradeEvaluation.totalPlayersMoved} jug. · ${tradeEvaluation.totalPicksMoved} picks`
                : `${tradeEvaluation.totalPlayersMoved} jugador${tradeEvaluation.totalPlayersMoved === 1 ? '' : 'es'}`,
            sublabel: `Entre ${tradeTeamCount} franquicias`,
            tone: 'accent',
          },
          {
            label: 'VOLUMEN SALARIAL',
            value: formatSalaryCompact(tradeEvaluation.totalSalaryMoved),
            sublabel: 'Temporada 2026-27',
            tone: 'sky',
          },
        ],
        teams: tradeEvaluation.teamResults.map((res) => {
          const preMeta = getCbaTierVisualMeta(res.preTier);
          const postMeta = getCbaTierVisualMeta(res.postTier);

          const incomingAssets: TradeMachineSnapshotAsset[] = [
            ...res.incomingItems.map((item) => ({
              name: item.player.name,
              meta: item.assignedTpeId ? `${item.fromAbbr} · TPE` : item.fromAbbr,
              valueText: formatSalaryShort(item.effectiveIncomingSalary),
              isPick: false,
            })),
            ...res.incomingPicks.map((ip) => ({
              name: `${ip.pick.year} ${ip.pick.round === 1 ? '1ªR' : '2ªR'} · ${ip.pick.summaryEs}`,
              meta: ip.fromAbbr,
              valueText: 'Draft',
              isPick: true,
            })),
          ];

          const outParts: string[] = [];
          if (res.outgoingPlayers.length > 0) {
            outParts.push(
              `${res.outgoingPlayers.length} jug.`
            );
          }
          if (res.outgoingPicks.length > 0) {
            outParts.push(
              `${res.outgoingPicks.length} pick${res.outgoingPicks.length === 1 ? '' : 's'}`
            );
          }
          const outgoingCountLabel =
            outParts.length > 0 ? outParts.join(' + ') : 'Sin salidas';

          const hasPicksDelta =
            res.outgoingPicks.length > 0 || res.incomingPicks.length > 0;
          const balanceParts: string[] = [];
          if (hasPicksDelta) {
            balanceParts.push(
              `Draft: 1ªR ${res.netFirstRoundDelta > 0 ? `+${res.netFirstRoundDelta}` : res.netFirstRoundDelta} · 2ªR ${res.netSecondRoundDelta > 0 ? `+${res.netSecondRoundDelta}` : res.netSecondRoundDelta}`
            );
          }
          if (res.usedTradeExceptions.length > 0) {
            balanceParts.push(
              `TPE usada: ${formatSalaryShort(res.tpeAbsorbedSalary)} (Hard Cap 1er Apron)`
            );
          }
          const picksBalanceText =
            balanceParts.length > 0 ? balanceParts.join(' · ') : undefined;

          return {
            teamAbbr: res.teamAbbr,
            teamName: res.teamName,
            preTierLabel: preMeta.shortLabel,
            postTierLabel: postMeta.shortLabel,
            tierChanged: res.preTier !== res.postTier,
            postPayrollText: formatSalaryShort(res.postPayroll),
            salaryDeltaText: formatSignedSalaryShort(res.salaryDelta),
            salaryDeltaTone:
              res.salaryDelta < -500_000
                ? 'positive'
                : res.salaryDelta > 500_000
                ? 'warning'
                : 'neutral',
            taxDeltaText:
              res.taxBillDelta === 0 ? '$0' : formatSignedSalaryShort(res.taxBillDelta),
            taxDeltaTone:
              res.taxBillDelta < 0
                ? 'positive'
                : res.taxBillDelta > 0
                ? 'negative'
                : 'muted',
            isValid: res.isCbaValid,
            statusLabel: res.isCbaValid
              ? tradeModeStrict
                ? 'VÁLIDO CBA'
                : 'SANDBOX'
              : 'INVÁLIDO CBA',
            incomingAssets,
            outgoingCountLabel,
            outgoingSalaryText: formatSalaryShort(res.totalOutgoingSalary),
            picksBalanceText,
            ptsDeltaText: formatDeltaStat(res.ptsDelta),
            ptsDeltaTone:
              res.ptsDelta >= 0.5
                ? 'positive'
                : res.ptsDelta <= -0.5
                ? 'negative'
                : 'neutral',
            rebDeltaText: formatDeltaStat(res.rebDelta),
            astDeltaText: formatDeltaStat(res.astDelta),
            impactDeltaText: formatDeltaStat(res.impactDelta),
            impactDeltaTone:
              res.impactDelta >= 0.5
                ? 'positive'
                : res.impactDelta <= -0.5
                ? 'negative'
                : 'neutral',
            primaryViolation: res.violationsEs[0],
          };
        }),
        editorialVerdict: tradeEvaluation.editorialVerdictEs,
        editorialVerdictTone: statusTone,
      });
    }

    // 1B) Trade Exceptions (TPE) Official Inventory PNG Export Card
    if (activeTab === 'tpe') {
      const topTpes = allTradeExceptions.slice(0, 15);
      return buildTableSnapshotBlob({
        filename: `radarnba-trade-exceptions-${dateSlug}.png`,
        categoryTag: 'INVENTARIO OFICIAL DE TRADE EXCEPTIONS (TPE) · CBA 2026-27',
        title: 'Mapa de Trade Exceptions Activas de la NBA (Top 15)',
        subtitle: `${tpeSummary.totalActiveCount} TPEs vigentes en ${tpeSummary.teamsWithExceptionsCount} equipos · Capital total ${formatSalaryCompact(tpeSummary.totalActiveAmount)}`,
        entityColumnLabel: 'FRANQUICIA / ORIGEN',
        entityColumnWeight: 2.3,
        kpis: [
          {
            label: 'TPES ACTIVAS',
            value: `${tpeSummary.totalActiveCount}`,
            sublabel: `${tpeSummary.usableCount} utilizables hoy`,
            tone: 'accent',
          },
          {
            label: 'CAPITAL TOTAL',
            value: formatSalaryCompact(tpeSummary.totalActiveAmount),
            sublabel: `Utilizable: ${formatSalaryCompact(tpeSummary.usableAmount)}`,
            tone: 'positive',
          },
          {
            label: 'MAYOR TPE',
            value: tpeSummary.largestException
              ? formatSalaryShort(tpeSummary.largestException.amount)
              : '—',
            sublabel: tpeSummary.largestException
              ? `${tpeSummary.largestException.teamAbbr} · ${tpeSummary.largestException.originPlayerName || 'Traspaso'}`
              : 'Sin datos',
            tone: 'sky',
          },
          {
            label: 'CADUCAN ≤30D',
            value: `${tpeSummary.expiringSoon30dCount}`,
            sublabel: `${tpeSummary.alertCandidatesCount} de ≥$5M`,
            tone: tpeSummary.expiringSoon30dCount > 0 ? 'warning' : 'neutral',
          },
        ],
        columns: [
          { key: 'amount', label: 'IMPORTE', align: 'right', widthWeight: 0.95 },
          { key: 'expiry', label: 'CADUCIDAD', align: 'right', widthWeight: 1.05 },
          { key: 'cba', label: 'ESTADO CBA', align: 'left', widthWeight: 1.15 },
        ],
        rows: topTpes.map((ex, idx) => ({
          rank: idx + 1,
          teamAbbr: ex.teamAbbr,
          entityName: ex.teamName,
          entitySubtext: ex.originSummaryEs,
          cells: {
            amount: {
              text: formatSalaryShort(ex.amount),
              subtext: `Máx ${formatSalaryShort(ex.amount + TPE_CBA_ALLOWANCE)}`,
              tone: 'accent',
            },
            expiry: {
              text: formatTpeDateEs(ex.expirationDate),
              subtext: ex.daysRemaining === 0 ? 'Caduca hoy' : `${ex.daysRemaining}d`,
              tone:
                ex.urgency === 'expiring_7d'
                  ? 'negative'
                  : ex.urgency === 'expiring_30d'
                  ? 'warning'
                  : 'positive',
            },
            cba: {
              text:
                ex.cbaEligibility === 'usable'
                  ? 'Utilizable'
                  : ex.cbaEligibility === 'blocked_second_apron'
                  ? 'Bloqueada (2º Apron)'
                  : 'Bloqueada (1er Apron)',
              subtext:
                ex.cbaEligibility === 'usable'
                  ? 'Hard Cap 1er Apron'
                  : 'Restricción CBA',
              tone: ex.cbaEligibility === 'usable' ? 'positive' : 'negative',
            },
          },
        })),
        editorialVerdict: `La NBA acumula ${tpeSummary.totalActiveCount} Trade Exceptions oficiales por valor de ${formatSalaryCompact(tpeSummary.totalActiveAmount)}, con ${tpeSummary.usableCount} utilizables bajo el CBA 2023 y ${tpeSummary.expiringSoon30dCount} próximas a caducar en ≤30 días.`,
      });
    }

    // 2) Team Cap Sheet PNG Export Card
    if (activeTab === 'sheets' && selectedTeamSheet) {
      const roster = selectedTeamSheet.players.slice(0, 18);
      const tierMeta = getCbaTierVisualMeta(selectedTeamSheet.cbaTier);
      return buildTableSnapshotBlob({
        filename: `radarnba-nomina-${selectedTeamSheet.teamAbbr.toLowerCase()}-${dateSlug}.png`,
        categoryTag: 'NÓMINAS Y CAP SHEETS NBA 2026-27',
        title: `${selectedTeamSheet.teamName} — Radiografía Salarial CBA`,
        subtitle: `Masa salarial activa: ${formatSalaryExact(selectedTeamSheet.activePayroll)} (${tierMeta.labelEs})`,
        entityColumnLabel: 'JUGADOR',
        entityColumnWeight: 2.2,
        kpis: [
          {
            label: 'MASA SALARIAL',
            value: formatSalaryCompact(selectedTeamSheet.activePayroll),
            sublabel: `${selectedTeamSheet.capPct}% del Salary Cap`,
            tone: 'accent',
          },
          {
            label: 'DISTANCIA 2º APRON',
            value: formatSalaryCompact(selectedTeamSheet.distanceToSecondApron),
            sublabel:
              selectedTeamSheet.distanceToSecondApron >= 0
                ? 'Margen disponible'
                : 'Exceso sobre 2º Apron',
            tone: selectedTeamSheet.distanceToSecondApron >= 0 ? 'positive' : 'negative',
          },
          {
            label: 'CONTRATOS ACTIVOS',
            value: `${selectedTeamSheet.rosterCount} jugadores`,
            sublabel: `${selectedTeamSheet.twoWayCount} two-way`,
            tone: 'neutral',
          },
        ],
        columns: [
          { key: 'sal', label: 'SALARIO 26-27', align: 'right', widthWeight: 1.0 },
          { key: 'cap', label: '% CAP', align: 'right', widthWeight: 0.7 },
          { key: 'rem', label: 'REST.', align: 'right', widthWeight: 0.7 },
          { key: 'eff', label: 'EFICIENCIA', align: 'right', widthWeight: 1.0 },
        ],
        rows: roster.map((p, idx) => {
          const effMeta = getEfficiencyTierMeta(p.efficiencyTier);
          const cells: Record<string, TableSnapshotCell> = {
            sal: { text: formatSalaryShort(p.salary) },
            cap: { text: `${p.capPct}%` },
            rem: { text: `${p.yearsRemaining}a (${p.optionType})` },
            eff: {
              text: effMeta.label,
              tone: p.efficiencyTier === 'ganga' ? 'positive' : 'neutral',
            },
          };
          return {
            rank: idx + 1,
            teamAbbr: selectedTeamSheet.teamAbbr,
            entityName: p.name,
            entitySubtext: `${p.position} · Impacto ${p.sportingImpactScore}`,
            cells,
          };
        }),
        editorialVerdict: `${selectedTeamSheet.teamName} sitúa su masa salarial en ${formatSalaryCompact(selectedTeamSheet.activePayroll)} (${tierMeta.labelEs}) con ${selectedTeamSheet.officialContractsCount} contratos oficiales verificados.`,
      });
    }

    // 2B) Centro de Fichajes PNG Export Card
    if (activeTab === 'transactions' && transactionsData) {
      const topMoves = transactionsData.transactions.slice(0, 15);
      return buildTableSnapshotBlob({
        filename: `radarnba-centro-fichajes-${dateSlug}.png`,
        categoryTag: 'CENTRO DE FICHAJES Y TRASPASOS NBA 2026-27',
        title: 'Últimos Movimientos del Mercado NBA',
        subtitle: `${transactionsData.summary.totalTransactions} movimientos archivados · ${transactionsData.summary.tradesCount} traspasos · ${transactionsData.summary.extensionsCount} renovaciones`,
        entityColumnLabel: 'OPERACIÓN',
        entityColumnWeight: 2.3,
        kpis: [
          {
            label: 'MOVIMIENTOS',
            value: `${transactionsData.summary.totalTransactions}`,
            sublabel: 'Temporada 2026-27',
            tone: 'accent',
          },
          {
            label: 'TRASPASOS',
            value: `${transactionsData.summary.tradesCount}`,
            sublabel: 'Desglose multibanda',
            tone: 'positive',
          },
          {
            label: 'RENOVACIONES',
            value: `${transactionsData.summary.extensionsCount}`,
            sublabel: 'Extensiones y re-firmas',
            tone: 'sky',
          },
        ],
        columns: [
          { key: 'date', label: 'FECHA', align: 'left', widthWeight: 0.85 },
          { key: 'type', label: 'TIPO', align: 'left', widthWeight: 1.0 },
          { key: 'teams', label: 'EQUIPOS', align: 'right', widthWeight: 0.9 },
        ],
        rows: topMoves.map((tx, idx) => {
          const cells: Record<string, TableSnapshotCell> = {
            date: { text: tx.date },
            type: {
              text: tx.categoryLabelEs,
              tone:
                tx.category === 'trade'
                  ? 'accent'
                  : tx.category === 'extension'
                  ? 'positive'
                  : 'neutral',
            },
            teams: { text: tx.teamsInvolved.join(' ↔ ') },
          };
          return {
            rank: idx + 1,
            teamAbbr: tx.primaryTeamAbbr,
            entityName: tx.headlineEs,
            entitySubtext: tx.sourceLabel,
            cells,
          };
        }),
        editorialVerdict: `El mercado NBA 2026-27 acumula ${transactionsData.summary.tradesCount} traspasos oficiales y ${transactionsData.summary.extensionsCount} renovaciones/extensiones verificadas en el archivo diario.`,
      });
    }

    // 3) Guide / League Overview PNG Export Card
    const topTeams = [...teamsList]
      .sort((a, b) => b.activePayroll - a.activePayroll)
      .slice(0, 15);
    return buildTableSnapshotBlob({
      filename: `radarnba-mapa-cba-liga-${dateSlug}.png`,
      categoryTag: 'MAPA SALARIAL Y APRONS CBA 2026-27',
      title: 'Radiografía Financiera de la NBA (Top 15 Nóminas)',
      subtitle: `Salary Cap: ${formatSalaryCompact(th.salaryCap)} · Luxury Tax: ${formatSalaryCompact(th.luxuryTax)} · 1er Apron: ${formatSalaryCompact(th.firstApron)} · 2º Apron: ${formatSalaryCompact(th.secondApron)}`,
      entityColumnLabel: 'FRANQUICIA',
      entityColumnWeight: 2.0,
      kpis: [
        {
          label: 'MEDIA LIGA',
          value: formatSalaryCompact(summary?.avgTeamPayroll || 0),
          sublabel: 'Por franquicia',
          tone: 'accent',
        },
        {
          label: 'MÁS ALTA',
          value: topTeams[0]?.teamAbbr || '—',
          sublabel: formatSalaryCompact(topTeams[0]?.activePayroll || 0),
          tone: 'negative',
        },
        {
          label: 'SOBRE 2º APRON',
          value: `${summary?.tierCounts.second_apron || 0} equipos`,
          sublabel: 'Restricción máxima',
          tone: 'warning',
        },
      ],
      columns: [
        { key: 'payroll', label: 'NÓMINA', align: 'right', widthWeight: 1.0 },
        { key: 'capPct', label: '% CAP', align: 'right', widthWeight: 0.75 },
        { key: 'tier', label: 'SITUACIÓN CBA', align: 'left', widthWeight: 1.4 },
      ],
      rows: topTeams.map((t, idx) => {
        const tierMeta = getCbaTierVisualMeta(t.cbaTier);
        const cells: Record<string, TableSnapshotCell> = {
          payroll: { text: formatSalaryShort(t.activePayroll) },
          capPct: { text: `${t.capPct}%` },
          tier: {
            text: tierMeta.labelEs,
            tone: t.cbaTier === 'second_apron' ? 'negative' : 'neutral',
          },
        };
        return {
          rank: idx + 1,
          teamAbbr: t.teamAbbr,
          entityName: t.teamName,
          entitySubtext: `${t.rosterCount} jugadores · ${t.conference}`,
          cells,
        };
      }),
      editorialVerdict: `La liga suma ${summary?.tierCounts.second_apron || 0} franquicias sobre el 2º Apron, ${summary?.tierCounts.first_apron || 0} en el 1er Apron y ${(summary?.tierCounts.under_cap || 0) + (summary?.tierCounts.under_floor || 0)} bajo el Salary Cap.`,
    });
  };

  if (loading && !contractsData) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="p-4 space-y-2 animate-pulse">
              <div className="h-3 w-28 bg-[#1E293B] rounded" />
              <div className="h-7 w-16 bg-[#1E293B] rounded" />
              <div className="h-3 w-36 bg-[#1E293B] rounded" />
            </div>
          ))}
        </div>
        <div className="h-96 bg-[#131C2E] border border-[#1E293B] rounded-lg p-6 animate-pulse" />
      </div>
    );
  }

  if (errorMsg && !contractsData) {
    return (
      <div className="bg-[#131C2E] border border-rose-500/30 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              No se pudieron cargar los contratos y nóminas NBA
            </h2>
            <p className="text-xs text-slate-400 mt-1">{errorMsg}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="h-9 px-4 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Reintentar
        </button>
      </div>
    );
  }

  const thermometerMax = th.secondApron * 1.15;
  const pctOfBar = (val: number) => Math.min(100, Math.max(0, (val / thermometerMax) * 100));
  const selectedTeamTaxBill = selectedTeamSheet
    ? estimateLuxuryTaxBill(selectedTeamSheet.activePayroll, th)
    : 0;

  const isHeaderRefreshing =
    activeTab === 'transactions' ? loading || transactionsLoading : loading;

  const handleUnifiedRefresh = () => {
    onRefresh();
    if (activeTab === 'transactions') {
      void fetchTransactions(true);
    }
  };

  const renderPrimaryBlockIcon = (blockId: ContractsPrimaryBlockId) => {
    if (blockId === 'transactions') return Briefcase;
    if (blockId === 'trademachine') return ArrowLeftRight;
    return Layers;
  };

  const showLeaguePayrollKpis = activeTab === 'sheets' || activeTab === 'guide';

  return (
    <div className="space-y-4">
      {/* Compact Editorial Header & Unified Actions */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-slate-400 flex-wrap font-mono tabular-nums">
            <DollarSign className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="font-sans">CBA 2023</span>
            <span aria-hidden="true">·</span>
            <span className="font-sans">2026–27</span>
            <span aria-hidden="true">·</span>
            <span>Cap {formatSalaryShort(th.salaryCap)}</span>
            <span aria-hidden="true">·</span>
            <span>Tax {formatSalaryShort(th.luxuryTax)}</span>
            <span aria-hidden="true">·</span>
            <span>1º Apron {formatSalaryShort(th.firstApron)}</span>
            <span aria-hidden="true">·</span>
            <span>2º Apron {formatSalaryShort(th.secondApron)}</span>
          </div>
          <h2 className="font-display text-xl md:text-2xl font-bold text-slate-100 mt-0.5">
            {sectionTitle}
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={handleUnifiedRefresh}
            disabled={isHeaderRefreshing}
            className="h-10 px-3.5 rounded-lg bg-[#131C2E] border border-[#1E293B] hover:border-orange-500/50 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isHeaderRefreshing ? 'animate-spin' : ''}`}
            />
            <span>Actualizar</span>
          </button>
          <ExportImageButton
            onBuildImage={handleExportSnapshot}
            label={activeTab === 'trademachine' ? 'Exportar traspaso' : 'Exportar PNG'}
            copyLabel="Copiar"
            showCopyLabel={activeTab === 'trademachine'}
            disabled={activeTab === 'trademachine' && !tradeEvaluation.hasAnyPlayers}
            title={
              activeTab === 'trademachine' && !tradeEvaluation.hasAnyPlayers
                ? 'Selecciona al menos un jugador o ronda del Draft para exportar el traspaso'
                : 'Descargar tarjeta PNG con marca de agua de RadarNBA'
            }
          />
        </div>
      </div>

      {/* Unified 3-Block Navigation + Clean Segmented Sub-Navigation */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
        <div className="px-3 py-2.5 flex items-center justify-between gap-3 flex-wrap">
          <div
            role="tablist"
            aria-label="Bloques principales de Contratos y Trade Machine"
            className="inline-flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg overflow-x-auto max-w-full"
          >
            {primaryBlocks.map((block) => {
              const active = activePrimaryBlockId === block.id;
              const Icon = renderPrimaryBlockIcon(block.id);
              const badgeCount =
                block.id === 'payroll_cba' && tpeSummary.totalActiveCount > 0
                  ? null
                  : block.id === 'transactions' && transactionsData?.summary.totalTransactions
                  ? transactionsData.summary.totalTransactions
                  : null;
              return (
                <button
                  key={block.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() =>
                    setActiveTab(
                      resolveContractsBlockTargetTab(block, lastPayrollCbaSubTab)
                    )
                  }
                  className={`h-10 px-4 rounded-md text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${
                    active
                      ? 'bg-orange-500 text-slate-950 shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{block.label}</span>
                  {badgeCount !== null && (
                    <span
                      className={`font-mono tabular-nums text-[11px] ${
                        active ? 'text-slate-900/80' : 'text-slate-400'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {activeBlockDef && activeBlockDef.subTabs.length > 1 && (
            <div
              role="tablist"
              aria-label={`Subsecciones de ${activeBlockDef.label}`}
              className="inline-flex items-center gap-1 border-l-0 sm:border-l sm:border-[#1E293B] sm:pl-3 overflow-x-auto max-w-full"
            >
              {activeBlockDef.subTabs.map((subTab) => {
                const subActive = activeTab === subTab.id;
                const SubIcon = submenuIconById.get(subTab.id) || Layers;
                const subCount =
                  subTab.id === 'sheets' && teamsList.length > 0
                    ? teamsList.length
                    : subTab.id === 'tpe' && tpeSummary.totalActiveCount > 0
                    ? tpeSummary.totalActiveCount
                    : null;
                return (
                  <button
                    key={subTab.id}
                    type="button"
                    role="tab"
                    aria-selected={subActive}
                    onClick={() => setActiveTab(subTab.id)}
                    className={`h-9 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${
                      subActive
                        ? 'bg-[#1E293B] text-orange-300 border border-orange-500/35'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-[#0B1120]/70 border border-transparent'
                    }`}
                  >
                    <SubIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>{subTab.label}</span>
                    {subCount !== null && (
                      <span
                        className={`font-mono tabular-nums text-[11px] ${
                          subActive ? 'text-orange-200/90' : 'text-slate-500'
                        }`}
                      >
                        {subCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Contextual, Noise-Free League Payroll KPI Strip (only for Cap Sheets & CBA Guide) */}
      {showLeaguePayrollKpis && (
        <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] text-slate-400">Nómina media</div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-mono tabular-nums text-lg font-bold text-emerald-400">
                {formatSalaryShort(summary?.avgTeamPayroll || 0)}
              </span>
              <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                {summary?.officialContractsCount || 0} oficiales
              </span>
            </div>
          </div>

          <div className="px-3.5 py-2.5">
            <div className="text-[11px] text-slate-400">Sobre 2º Apron</div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-mono tabular-nums text-lg font-bold text-rose-400">
                {summary?.tierCounts.second_apron || 0}
              </span>
              <span className="text-[11px] text-slate-500">Match 100% · sin agregar</span>
            </div>
          </div>

          <div className="px-3.5 py-2.5">
            <div className="text-[11px] text-slate-400">Impuesto de Lujo</div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-mono tabular-nums text-lg font-bold text-amber-300">
                {(summary?.tierCounts.luxury_tax || 0) +
                  (summary?.tierCounts.first_apron || 0) +
                  (summary?.tierCounts.second_apron || 0)}
              </span>
              <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                &gt; {formatSalaryShort(th.luxuryTax)}
              </span>
            </div>
          </div>

          <div className="px-3.5 py-2.5">
            <div className="text-[11px] text-slate-400">Bajo Salary Cap</div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-mono tabular-nums text-lg font-bold text-sky-300">
                {(summary?.tierCounts.under_cap || 0) +
                  (summary?.tierCounts.under_floor || 0)}
              </span>
              <span className="text-[11px] text-slate-500">Con Cap Space</span>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB: INVENTARIO OFICIAL DE TRADE EXCEPTIONS (TPE) — LAZY                  */}
      {/* ========================================================================= */}
      {activeTab === 'tpe' && (
        <Suspense
          fallback={
            <div className="h-72 bg-[#131C2E] border border-[#1E293B] rounded-lg p-6 animate-pulse" />
          }
        >
          <TradeExceptionsTab
            contractsData={contractsData}
            watchlistIds={watchlistIds}
            onInspectEntity={onInspectEntity}
            onOpenCapSheet={handleOpenCapSheetFromMarket}
            onUseInTradeMachine={handleUseTpeInTradeMachine}
            onOpenTransactionsCenter={() => setActiveTab('transactions')}
          />
        </Suspense>
      )}

      {/* ========================================================================= */}
      {/* TAB: CENTRO DE FICHAJES, RENOVACIONES Y DETALLE DE TRASPASOS (LAZY)       */}
      {/* ========================================================================= */}
      {activeTab === 'transactions' && (
        <Suspense
          fallback={
            <div className="h-72 bg-[#131C2E] border border-[#1E293B] rounded-lg p-6 animate-pulse" />
          }
        >
          <TransactionsCenterTab
            data={transactionsData}
            loading={transactionsLoading}
            errorMsg={transactionsError}
            watchlistIds={watchlistIds}
            onRefresh={() => void fetchTransactions(true)}
            onInspectEntity={onInspectEntity}
            onOpenCapSheet={handleOpenCapSheetFromMarket}
            onOpenInTradeMachine={handleOpenTransactionInTradeMachine}
            onOpenFuturePicks={handleOpenFuturePicksFromMarket}
          />
        </Suspense>
      )}

      {/* ========================================================================= */}
      {/* TAB 1: CAP SHEETS & TEAM NOMINAS */}
      {/* ========================================================================= */}
      {activeTab === 'sheets' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: Team Selector List */}
          <div className="lg:col-span-4 bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Shield className="w-4 h-4 text-orange-400" />
                Franquicias NBA ({filteredTeamsForSheets.length})
              </h3>
              <select
                aria-label="Ordenar franquicias"
                value={teamSort}
                onChange={(e) => setTeamSort(e.target.value as TeamSortMode)}
                className="h-7 px-2 rounded-md bg-[#0B1120] border border-[#1E293B] text-[11px] text-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500/60"
              >
                <option value="payroll_desc">Mayor nómina</option>
                <option value="payroll_asc">Menor nómina</option>
                <option value="apron_margin">Margen 2º Apron</option>
                <option value="alpha">A–Z</option>
              </select>
            </div>

            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={teamSearch}
                  onChange={(e) => setTeamSearch(e.target.value)}
                  placeholder="Buscar equipo o división..."
                  className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#0B1120] border border-[#1E293B] text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500/60"
                />
              </div>

              <div className="flex items-center gap-2">
                <select
                  aria-label="Filtrar por conferencia"
                  value={confFilter}
                  onChange={(e) => setConfFilter(e.target.value as 'all' | 'East' | 'West')}
                  className="flex-1 h-8 px-2 rounded-lg bg-[#0B1120] border border-[#1E293B] text-xs text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500/60"
                >
                  <option value="all">Ambas conf.</option>
                  <option value="East">Este</option>
                  <option value="West">Oeste</option>
                </select>

                <select
                  aria-label="Filtrar por situación CBA"
                  value={tierFilter}
                  onChange={(e) => setTierFilter(e.target.value)}
                  className="flex-1 h-8 px-2 rounded-lg bg-[#0B1120] border border-[#1E293B] text-xs text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500/60"
                >
                  <option value="all">Todas situaciones</option>
                  <option value="second_apron">Sobre 2º Apron</option>
                  <option value="first_apron">Sobre 1er Apron</option>
                  <option value="luxury_tax">Impuesto de Lujo</option>
                  <option value="over_cap">Sobre el Cap</option>
                  <option value="under_cap">Bajo el Cap</option>
                  <option value="under_floor">Bajo Suelo</option>
                </select>
              </div>
            </div>

            <div className="overflow-y-auto max-h-[620px] space-y-1 pr-1 divide-y divide-[#1E293B]/40">
              {filteredTeamsForSheets.map((t) => {
                const isSelected = selectedTeamSheet?.teamAbbr === t.teamAbbr;
                const tierMeta = getCbaTierVisualMeta(t.cbaTier);
                return (
                  <button
                    key={t.teamAbbr}
                    type="button"
                    onClick={() => setSelectedTeamAbbr(t.teamAbbr)}
                    className={`w-full py-2.5 px-3 rounded-lg flex items-center justify-between gap-3 text-left transition-colors ${
                      isSelected
                        ? 'bg-orange-500/15 border border-orange-500/40 text-white'
                        : 'hover:bg-[#182338] text-slate-300'
                    }`}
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
                        <div className="text-xs font-bold text-slate-100 truncate">
                          {t.teamName}
                        </div>
                        <div className={`text-[11px] font-medium ${tierMeta.textClass}`}>
                          {tierMeta.shortLabel}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono tabular-nums text-xs font-bold text-slate-200">
                        {formatSalaryShort(t.activePayroll)}
                      </div>
                      <div className="font-mono tabular-nums text-[10px] text-slate-400">
                        {t.capPct}% Cap
                      </div>
                    </div>
                  </button>
                );
              })}
              {filteredTeamsForSheets.length === 0 && (
                <div className="py-8 text-center text-xs text-slate-400">
                  Ninguna franquicia coincide con estos filtros.
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Selected Team Detailed Cap Sheet */}
          <div className="lg:col-span-8 bg-[#131C2E] border border-[#1E293B] rounded-lg p-5 space-y-5">
            {selectedTeamSheet ? (
              <>
                {/* Team Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#1E293B]">
                  <div className="flex items-center gap-3.5">
                    <TeamLogo
                      abbr={selectedTeamSheet.teamAbbr}
                      teamId={selectedTeamSheet.teamId}
                      logoUrl={selectedTeamSheet.logoUrl}
                      size="lg"
                      framed
                    />
                    <div>
                      <h3 className="font-display text-lg font-bold text-slate-100">
                        {selectedTeamSheet.teamName}
                      </h3>
                      <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5 flex-wrap">
                        <span>{selectedTeamSheet.conference} · {selectedTeamSheet.division}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-semibold ${getCbaTierVisualMeta(selectedTeamSheet.cbaTier).textClass}`}>
                          {getCbaTierVisualMeta(selectedTeamSheet.cbaTier).labelEs}
                        </span>
                        {selectedTeamTaxBill > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-amber-300">
                              Impuesto est.: {formatSalaryCompact(selectedTeamTaxBill)}
                            </span>
                          </>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        {getCbaTierVisualMeta(selectedTeamSheet.cbaTier).summaryEs}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handlePreloadTeamIntoTradeMachine(selectedTeamSheet.teamAbbr)}
                      className="h-9 px-3.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      Simular traspaso
                    </button>
                    <button
                      type="button"
                      onClick={() => onInspectEntity('team', selectedTeamSheet.teamId)}
                      className="h-9 px-3 rounded-lg bg-[#0B1120] border border-[#1E293B] hover:border-slate-500 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      Dossier Franquicia
                    </button>
                  </div>
                </div>

                {/* Local Cap Sheet View Switcher: 2026-27 Current vs 2026-2030 Interactive War Room */}
                <div className="flex items-center justify-between gap-2.5 flex-wrap">
                  <div
                    className="inline-flex items-center gap-1 p-0.5 bg-[#0B1120] border border-[#1E293B] rounded-lg self-start"
                    role="group"
                    aria-label="Modo de análisis del Cap Sheet"
                  >
                    <button
                      type="button"
                      onClick={() => setCapSheetSubMode('current')}
                      aria-pressed={capSheetSubMode === 'current'}
                      className={`h-8 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        capSheetSubMode === 'current'
                          ? 'bg-orange-500 text-slate-950 shadow-sm'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Resumen 26–27
                    </button>
                    <button
                      type="button"
                      onClick={() => setCapSheetSubMode('multiyear')}
                      aria-pressed={capSheetSubMode === 'multiyear'}
                      className={`h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                        capSheetSubMode === 'multiyear'
                          ? 'bg-orange-500 text-slate-950 shadow-sm'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>War Room 26–30 y Rondas</span>
                    </button>
                  </div>
                </div>

                {capSheetSubMode === 'multiyear' ? (
                  <CapSheetMultiYearWarRoomPanel
                    teamSheet={selectedTeamSheet}
                    baseThresholds={th}
                    futurePicksInventory={
                      futurePicksTeams.find(
                        (f) => f.teamAbbr.toUpperCase() === selectedTeamSheet.teamAbbr.toUpperCase()
                      ) ?? null
                    }
                    onInspectPlayer={(playerId) => onInspectEntity('player', playerId)}
                    onOpenDraftInventory={() => onNavigateSection('draft')}
                  />
                ) : (
                  <>
                {/* Visual Salary Thermometer Bar with Real Proportional Markers */}
                <div className="space-y-2.5 bg-[#0B1120] border border-[#1E293B] rounded-lg p-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                    <span className="font-semibold text-slate-200">
                      Termómetro Salarial 2026–27 · Masa Activa:{' '}
                      <span className="font-mono tabular-nums text-white">
                        {formatSalaryExact(selectedTeamSheet.activePayroll)}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {selectedTeamSheet.distanceToSecondApron >= 0
                        ? `Margen hasta 2º Apron: ${formatSalaryShort(selectedTeamSheet.distanceToSecondApron)}`
                        : `Exceso sobre 2º Apron: +${formatSalaryShort(Math.abs(selectedTeamSheet.distanceToSecondApron))}`}
                    </span>
                  </div>

                  {/* Multi-tier bar with threshold lines */}
                  <div className="relative h-4 bg-[#1E293B] rounded-full overflow-hidden">
                    <div
                      className={`absolute top-0 left-0 h-full transition-all duration-500 ${
                        selectedTeamSheet.activePayroll >= th.secondApron
                          ? 'bg-rose-500'
                          : selectedTeamSheet.activePayroll >= th.firstApron
                          ? 'bg-orange-500'
                          : selectedTeamSheet.activePayroll >= th.luxuryTax
                          ? 'bg-amber-400'
                          : selectedTeamSheet.activePayroll >= th.salaryCap
                          ? 'bg-sky-400'
                          : 'bg-emerald-400'
                      }`}
                      style={{ width: `${pctOfBar(selectedTeamSheet.activePayroll)}%` }}
                    />
                    {[
                      { val: th.salaryCap, color: 'bg-emerald-200/80', label: 'Salary Cap' },
                      { val: th.luxuryTax, color: 'bg-amber-200/90', label: 'Luxury Tax' },
                      { val: th.firstApron, color: 'bg-orange-300/90', label: '1er Apron' },
                      { val: th.secondApron, color: 'bg-rose-300', label: '2º Apron' },
                    ].map((marker) => (
                      <div
                        key={marker.label}
                        title={`${marker.label}: ${formatSalaryShort(marker.val)}`}
                        className={`absolute top-0 bottom-0 w-0.5 ${marker.color}`}
                        style={{ left: `${pctOfBar(marker.val)}%` }}
                      />
                    ))}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] font-mono tabular-nums pt-0.5">
                    <div>
                      <span className="text-slate-500 block text-[10px]">Suelo (90%)</span>
                      <span className="text-teal-300">{formatSalaryShort(th.salaryFloor)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Salary Cap</span>
                      <span className="text-emerald-400">{formatSalaryShort(th.salaryCap)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Luxury Tax</span>
                      <span className="text-amber-300">{formatSalaryShort(th.luxuryTax)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">1er Apron</span>
                      <span className="text-orange-400">{formatSalaryShort(th.firstApron)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">2º Apron</span>
                      <span className="text-rose-400">{formatSalaryShort(th.secondApron)}</span>
                    </div>
                  </div>
                </div>

                {/* Available Exceptions & Horizon Summary */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3.5 space-y-2">
                    <div className="text-xs font-semibold text-slate-200">
                      Excepciones y Herramientas Disponibles
                    </div>
                    {selectedTeamSheet.availableExceptions.map((ex) => (
                      <div key={ex.code} className="text-xs space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-emerald-400">{ex.labelEs}</span>
                          <span className="font-mono tabular-nums font-bold text-slate-200">
                            {formatSalaryShort(ex.amount)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400">{ex.noteEs}</p>
                      </div>
                    ))}
                  </div>

                  <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-200">
                        Horizontes de Nómina Plurianual
                      </span>
                      <button
                        type="button"
                        onClick={() => setCapSheetSubMode('multiyear')}
                        className="text-[11px] font-semibold text-orange-300 hover:text-orange-200 inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <span>Simular PO/TO y Rondas</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-center text-xs font-mono tabular-nums">
                      {(
                        [
                          ['26-27', selectedTeamSheet.futurePayroll['2026-27']],
                          ['27-28', selectedTeamSheet.futurePayroll['2027-28']],
                          ['28-29', selectedTeamSheet.futurePayroll['2028-29']],
                          ['29-30', selectedTeamSheet.futurePayroll['2029-30']],
                        ] as const
                      ).map(([seasonLbl, val]) => (
                        <div key={seasonLbl} className="p-2 rounded bg-[#131C2E] border border-[#1E293B]/60">
                          <div className="text-[10px] text-slate-400">{seasonLbl}</div>
                          <div className="font-bold text-slate-100 mt-0.5">
                            {formatSalaryShort(val)}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="text-[11px] text-slate-400 pt-1">
                      {selectedTeamSheet.expiringCount} contratos expiran en 2027 · {selectedTeamSheet.standardContractsCount} estándar · {selectedTeamSheet.twoWayCount} two-way
                    </div>
                  </div>
                </div>

                {/* Active Team Trade Exceptions (TPE) Block */}
                {selectedTeamSheet.tradeExceptions &&
                selectedTeamSheet.tradeExceptions.length > 0 ? (
                  <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3.5 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Ticket className="w-4 h-4 text-orange-400 shrink-0" />
                        <h4 className="text-xs font-bold text-slate-100">
                          Trade Exceptions activas (TPE)
                        </h4>
                        <span className="text-[11px] font-mono tabular-nums text-slate-400">
                          · {selectedTeamSheet.tradeExceptions.length} vigente
                          {selectedTeamSheet.tradeExceptions.length === 1 ? '' : 's'}
                          {(selectedTeamSheet.totalTradeExceptionAmount || 0) > 0
                            ? ` · Total ${formatSalaryCompact(selectedTeamSheet.totalTradeExceptionAmount || 0)}`
                            : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('tpe')}
                        className="text-[11px] font-semibold text-orange-300 hover:text-orange-200 inline-flex items-center gap-1 self-start sm:self-auto whitespace-nowrap"
                      >
                        Ver inventario global
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="divide-y divide-[#1E293B]/70 border-t border-[#1E293B]">
                      {selectedTeamSheet.tradeExceptions.map((tpe) => {
                        const lifePct = computeTpeLifeRemainingPct(
                          tpe.createdDate,
                          tpe.expirationDate,
                          todayIso
                        );
                        const isUsable = tpe.cbaEligibility === 'usable';
                        const urgencyColor =
                          tpe.urgency === 'expiring_7d'
                            ? 'text-rose-400'
                            : tpe.urgency === 'expiring_30d'
                            ? 'text-amber-300'
                            : 'text-emerald-400';
                        const barColor =
                          tpe.urgency === 'expiring_7d'
                            ? 'bg-rose-500'
                            : tpe.urgency === 'expiring_30d'
                            ? 'bg-amber-400'
                            : 'bg-emerald-500';
                        return (
                          <div
                            key={tpe.id}
                            className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="min-w-0 space-y-1 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono tabular-nums text-sm font-bold text-slate-100">
                                  {formatSalaryShort(tpe.amount)}
                                </span>
                                <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                                  (máx. {formatSalaryShort(tpe.amount + TPE_CBA_ALLOWANCE)})
                                </span>
                                <span aria-hidden="true" className="text-slate-600">
                                  ·
                                </span>
                                {isUsable ? (
                                  <span className="text-[11px] font-semibold text-emerald-400 inline-flex items-center gap-1">
                                    <ShieldCheck className="w-3 h-3" />
                                    Utilizable (Hard Cap 1er Apron)
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-semibold text-rose-400 inline-flex items-center gap-1">
                                    <Lock className="w-3 h-3" />
                                    {tpe.cbaEligibility === 'blocked_second_apron'
                                      ? 'Bloqueada (2º Apron)'
                                      : 'Bloqueada (1er Apron)'}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-300 truncate">
                                {tpe.originSummaryEs} ·{' '}
                                <span className="text-slate-400 font-mono">
                                  Creada {formatTpeDateEs(tpe.createdDate)}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 max-w-xs">
                                <div className="h-1.5 flex-1 bg-[#1E293B] rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${barColor}`}
                                    style={{ width: `${Math.max(4, lifePct)}%` }}
                                  />
                                </div>
                                <span className={`text-[10px] font-mono tabular-nums font-bold ${urgencyColor}`}>
                                  Cad. {formatTpeDateEs(tpe.expirationDate)} ({tpe.daysRemaining}d)
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleUseTpeInTradeMachine(tpe)}
                              className={`h-7 px-3 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center ${
                                isUsable
                                  ? 'bg-orange-500 hover:bg-orange-400 text-slate-950'
                                  : 'bg-[#131C2E] border border-rose-500/40 text-rose-300 hover:border-rose-400'
                              }`}
                            >
                              <ArrowLeftRight className="w-3 h-3" />
                              Usar en Trade Machine
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 py-2 px-3 rounded-lg bg-[#0B1120]/70 border border-[#1E293B]/80 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Ticket className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>Sin Trade Exceptions activas para {selectedTeamSheet.teamAbbr}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('tpe')}
                      className="text-[11px] font-semibold text-orange-300 hover:text-orange-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      Inventario global
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                )}

                {/* Player Salary Table with Current vs Multi-Year Switch */}
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold text-slate-200">
                        Plantilla y Contratos ({selectedTeamSheet.players.length} jugadores)
                      </h4>
                      <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                        {selectedTeamSheet.officialContractsCount} oficiales · {selectedTeamSheet.estimatedContractsCount} estimados
                      </span>
                    </div>

                    <div
                      className="inline-flex items-center gap-1 p-0.5 bg-[#0B1120] border border-[#1E293B] rounded-lg self-start sm:self-auto"
                      role="group"
                      aria-label="Vista de tabla salarial"
                    >
                      <button
                        type="button"
                        onClick={() => setRosterTableView('current')}
                        aria-pressed={rosterTableView === 'current'}
                        className={`h-7 px-3 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          rosterTableView === 'current'
                            ? 'bg-orange-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Eficiencia 26–27
                      </button>
                      <button
                        type="button"
                        onClick={() => setRosterTableView('multiyear')}
                        aria-pressed={rosterTableView === 'multiyear'}
                        className={`h-7 px-3 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                          rosterTableView === 'multiyear'
                            ? 'bg-orange-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        <Calendar className="w-3 h-3" />
                        Salarios 26–30
                      </button>
                    </div>
                  </div>

                  <StickyTableScrollContainer>
                    {rosterTableView === 'current' ? (
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="text-xs text-slate-400 border-b border-[#1E293B]">
                            <th className="py-2.5 px-3 font-medium sticky-col-first">Jugador</th>
                            <th className="py-2.5 px-2 text-center font-medium">Pos</th>
                            <th className="py-2.5 px-2 text-right font-medium">Salario 26-27</th>
                            <th className="py-2.5 px-2 text-right font-medium">% Cap</th>
                            <th className="py-2.5 px-2 text-center font-medium">Cláusula</th>
                            <th className="py-2.5 px-2 text-center font-medium">Eficiencia</th>
                            <th className="py-2.5 px-3 text-right font-medium">Ficha</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1E293B]/60 text-xs">
                          {selectedTeamSheet.players.map((p) => {
                            const effMeta = getEfficiencyTierMeta(p.efficiencyTier);
                            return (
                              <tr key={p.id} className="hover:bg-[#182338]/60 transition-colors">
                                <td
                                  className="py-2.5 px-3 sticky-col-first"
                                  onMouseEnter={(e) =>
                                    showPreview(
                                      {
                                        type: 'player',
                                        id: p.playerId || undefined,
                                        name: p.name,
                                        abbr: selectedTeamSheet.teamAbbr,
                                      },
                                      e.currentTarget
                                    )
                                  }
                                  onMouseLeave={hidePreview}
                                >
                                  <div className="flex items-center gap-2.5">
                                    <PlayerAvatar
                                      playerId={p.playerId}
                                      name={p.name}
                                      headshotUrl={p.headshotUrl}
                                      teamAbbr={selectedTeamSheet.teamAbbr}
                                      size="sm"
                                    />
                                    <div>
                                      {p.playerId ? (
                                        <button
                                          type="button"
                                          onClick={() => onInspectEntity('player', p.playerId!)}
                                          className="font-semibold text-slate-100 hover:text-orange-300 text-left"
                                        >
                                          {p.name}
                                        </button>
                                      ) : (
                                        <span className="font-semibold text-slate-200">{p.name}</span>
                                      )}
                                      <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                                        {p.gamesPlayed} PJ · {p.pointsPg.toFixed(1)} PTS · {p.minutesPg.toFixed(1)} MIN
                                      </div>
                                    </div>
                                  </div>
                                </td>

                                <td className="py-2.5 px-2 text-center text-slate-300 font-mono">
                                  {p.position}
                                </td>

                                <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-slate-100">
                                  {formatSalaryShort(p.salary)}
                                </td>

                                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">
                                  {p.capPct}%
                                </td>

                                <td className="py-2.5 px-2 text-center">
                                  <div className="text-[11px] font-mono text-slate-300 space-x-1.5">
                                    <span className="font-semibold text-slate-200">
                                      {p.yearsRemaining}a · {p.optionType}
                                    </span>
                                    {p.tradeKickerPct > 0 && (
                                      <span className="text-amber-300" title="Trade Kicker activo">
                                        +{p.tradeKickerPct}% TK
                                      </span>
                                    )}
                                    {p.tradeRestriction && (
                                      <span className="text-rose-300" title="Restricción temporal de traspaso">
                                        NTC/Rest.
                                      </span>
                                    )}
                                    {p.dataQuality !== 'official_espn' && (
                                      <span className="text-slate-500" title="Contrato estimado por convenio">
                                        Est.
                                      </span>
                                    )}
                                  </div>
                                </td>

                                <td className="py-2.5 px-2 text-center">
                                  <span className={`font-medium ${effMeta.textClass}`}>
                                    {effMeta.label}
                                  </span>
                                </td>

                                <td className="py-2.5 px-3 text-right">
                                  {p.playerId && (
                                    <button
                                      type="button"
                                      onClick={() => onInspectEntity('player', p.playerId!)}
                                      className="h-7 px-2.5 rounded bg-[#0B1120] border border-[#1E293B] hover:border-orange-500 text-[11px] font-medium text-slate-200 transition-colors whitespace-nowrap"
                                    >
                                      Inspeccionar
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    ) : (
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="text-xs text-slate-400 border-b border-[#1E293B]">
                            <th className="py-2.5 px-3 font-medium sticky-col-first">Jugador</th>
                            <th className="py-2.5 px-2 text-right font-medium font-mono">2026-27</th>
                            <th className="py-2.5 px-2 text-right font-medium font-mono">2027-28</th>
                            <th className="py-2.5 px-2 text-right font-medium font-mono">2028-29</th>
                            <th className="py-2.5 px-2 text-right font-medium font-mono">2029-30</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1E293B]/60 text-xs">
                          {selectedTeamSheet.players.map((p) => {
                            const seasons = ['2026-27', '2027-28', '2028-29', '2029-30'] as const;
                            return (
                              <tr key={p.id} className="hover:bg-[#182338]/60 transition-colors">
                                <td
                                  className="py-2.5 px-3 sticky-col-first"
                                  onMouseEnter={(e) =>
                                    showPreview(
                                      {
                                        type: 'player',
                                        id: p.playerId || undefined,
                                        name: p.name,
                                        abbr: selectedTeamSheet.teamAbbr,
                                      },
                                      e.currentTarget
                                    )
                                  }
                                  onMouseLeave={hidePreview}
                                >
                                  <div className="flex items-center gap-2">
                                    <PlayerAvatar
                                      playerId={p.playerId}
                                      name={p.name}
                                      headshotUrl={p.headshotUrl}
                                      teamAbbr={selectedTeamSheet.teamAbbr}
                                      size="sm"
                                    />
                                    <div>
                                      {p.playerId ? (
                                        <button
                                          type="button"
                                          onClick={() => onInspectEntity('player', p.playerId!)}
                                          className="font-semibold text-slate-100 hover:text-orange-300 text-left"
                                        >
                                          {p.name}
                                        </button>
                                      ) : (
                                        <span className="font-semibold text-slate-200">{p.name}</span>
                                      )}
                                      <div className="text-[10px] text-slate-400">
                                        {p.position} · {p.yearsRemaining} año{p.yearsRemaining === 1 ? '' : 's'}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                {seasons.map((seasonKey) => {
                                  const slot = p.yearlySalaries?.find((s) => s.season === seasonKey);
                                  const sal = slot?.salary ?? null;
                                  const opt = slot?.option;
                                  const optColor =
                                    opt === 'PO'
                                      ? 'text-sky-300'
                                      : opt === 'TO'
                                      ? 'text-emerald-400'
                                      : opt === 'TWO_WAY'
                                      ? 'text-amber-300'
                                      : 'text-slate-500';
                                  return (
                                    <td
                                      key={seasonKey}
                                      className="py-2.5 px-2 text-right font-mono tabular-nums"
                                    >
                                      {sal !== null && sal > 0 ? (
                                        <div>
                                          <div
                                            className={`font-semibold ${
                                              seasonKey === '2026-27'
                                                ? 'text-slate-100'
                                                : 'text-slate-300'
                                            }`}
                                          >
                                            {formatSalaryShort(sal)}
                                          </div>
                                          {opt && opt !== 'GTD' && (
                                            <div className={`text-[10px] font-semibold ${optColor}`}>
                                              {opt === 'TWO_WAY' ? '2W' : opt}
                                            </div>
                                          )}
                                        </div>
                                      ) : (
                                        <span className="text-slate-600">—</span>
                                      )}
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </StickyTableScrollContainer>
                </div>
                  </>
                )}
              </>
            ) : (
              <div className="p-10 text-center text-xs text-slate-400">
                Selecciona una franquicia para ver su Cap Sheet detallado.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: VISUAL DIDACTIC CBA & APRONS GUIDE */}
      {/* ========================================================================= */}
      {activeTab === 'guide' && (
        <Suspense
          fallback={
            <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-6 text-xs text-slate-400">
              Cargando guía didáctica del CBA 2023...
            </div>
          }
        >
          <CbaGuideTab
            thresholds={th}
            teamsList={teamsList}
            teamsByCbaTier={teamsByCbaTier}
            onOpenTradeMachine={() => setActiveTab('trademachine')}
            onSelectTeamSheet={(teamAbbr) => {
              setSelectedTeamAbbr(teamAbbr);
              setActiveTab('sheets');
            }}
          />
        </Suspense>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: TRADE MACHINE (2 TO 4 TEAMS) */}
      {/* ========================================================================= */}
      {activeTab === 'trademachine' && (
        <div className="space-y-5">
          {/* Controls & Presets Bar */}
          <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-300">Franquicias:</span>
                  <div
                    className="inline-flex items-center gap-1 p-0.5 bg-[#0B1120] border border-[#1E293B] rounded-lg"
                    role="group"
                    aria-label="Número de equipos en el traspaso"
                  >
                    {([2, 3, 4] as const).map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => setTradeTeamCount(cnt)}
                        aria-pressed={tradeTeamCount === cnt}
                        className={`h-7 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                          tradeTeamCount === cnt
                            ? 'bg-orange-500 text-slate-950 shadow-sm'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {cnt} Equipos
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-300">Validación:</span>
                  <div
                    className="inline-flex items-center gap-1 p-0.5 bg-[#0B1120] border border-[#1E293B] rounded-lg"
                    role="group"
                    aria-label="Modo de validación CBA"
                  >
                    <button
                      type="button"
                      onClick={() => setTradeModeStrict(true)}
                      aria-pressed={tradeModeStrict}
                      className={`h-7 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                        tradeModeStrict
                          ? 'bg-orange-500 text-slate-950 shadow-sm'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Estricto CBA
                    </button>
                    <button
                      type="button"
                      onClick={() => setTradeModeStrict(false)}
                      aria-pressed={!tradeModeStrict}
                      className={`h-7 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                        !tradeModeStrict
                          ? 'bg-orange-500 text-slate-950 shadow-sm'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Libre (Sandbox)
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {tradeTeamCount === 2 && (
                  <button
                    type="button"
                    onClick={handleSwapTwoTeams}
                    className="h-8 px-3 rounded-lg bg-[#0B1120] border border-[#1E293B] hover:border-slate-500 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    Intercambiar
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClearTrade}
                  disabled={!tradeEvaluation.hasAnyPlayers}
                  className="h-8 px-3 rounded-lg bg-[#0B1120] border border-[#1E293B] hover:border-rose-500/50 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-40"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Limpiar traspaso
                </button>
              </div>
            </div>

            {/* Didactic Quick Presets */}
            {didacticPresets.length > 0 && (
              <div className="pt-2.5 border-t border-[#1E293B] flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-400 inline-flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  Ejemplos rápidos:
                </span>
                {didacticPresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyPreset(preset)}
                    title={preset.description}
                    className="h-7 px-2.5 rounded-md bg-[#0B1120] border border-[#1E293B] hover:border-orange-500/60 text-[11px] font-medium text-slate-200 transition-colors whitespace-nowrap"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Historical Trade Replay Notice Banner */}
          {historicalReplayTx && historicalReplayState && (
            <div className="rounded-lg border border-sky-500/35 bg-sky-500/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="flex items-center gap-2 text-sky-100 min-w-0">
                <Clock className="w-4 h-4 text-sky-400 shrink-0" />
                <span className="leading-snug">
                  <strong className="text-sky-300">Simulación de traspaso oficial</strong> (
                  {formatTransactionDateEs(historicalReplayTx.date)}):{' '}
                  <span className="text-slate-200">{historicalReplayTx.headlineEs}</span>
                  {historicalReplayState.isPreTradeSnapshot
                    ? ' · Plantillas restauradas a su estado previo al traspaso.'
                    : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={handleClearTrade}
                className="h-7 px-2.5 rounded-md border border-sky-400/40 bg-[#0B1120]/70 hover:bg-sky-500/20 text-sky-200 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                Volver a plantillas actuales
              </button>
            </div>
          )}

          {/* Global Trade Verdict Banner */}
          <div
            className={`rounded-lg border p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
              !tradeEvaluation.hasAnyPlayers
                ? 'bg-[#131C2E] border-[#1E293B]'
                : !tradeModeStrict
                ? 'bg-sky-500/10 border-sky-500/35'
                : tradeEvaluation.isOverallValid
                ? 'bg-emerald-500/10 border-emerald-500/35'
                : 'bg-rose-500/10 border-rose-500/40'
            }`}
          >
            <div className="flex items-start gap-3">
              {!tradeEvaluation.hasAnyPlayers ? (
                <ArrowLeftRight className="w-5 h-5 text-orange-400 shrink-0 mt-0.5" />
              ) : !tradeModeStrict ? (
                <Zap className="w-5 h-5 text-sky-300 shrink-0 mt-0.5" />
              ) : tradeEvaluation.isOverallValid ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`text-sm font-bold ${
                      !tradeEvaluation.hasAnyPlayers
                        ? 'text-slate-100'
                        : !tradeModeStrict
                        ? 'text-sky-300'
                        : tradeEvaluation.isOverallValid
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {!tradeEvaluation.hasAnyPlayers
                      ? 'Simulador listo — Selecciona contratos para construir el traspaso'
                      : !tradeModeStrict
                      ? 'Simulación en Modo Libre (Sandbox)'
                      : tradeEvaluation.isOverallValid
                      ? 'TRASPASO VÁLIDO BAJO EL CBA 2026–27'
                      : `TRASPASO INVÁLIDO — ${tradeEvaluation.totalViolations} infracción${tradeEvaluation.totalViolations > 1 ? 'es' : ''} CBA`}
                  </span>
                  {tradeEvaluation.hasAnyPlayers && (
                    <span className="text-xs font-mono tabular-nums text-slate-300">
                      · {tradeEvaluation.totalPlayersMoved} jugador{tradeEvaluation.totalPlayersMoved === 1 ? '' : 'es'}
                      {tradeEvaluation.totalPicksMoved > 0
                        ? ` · ${tradeEvaluation.totalPicksMoved} ronda${tradeEvaluation.totalPicksMoved === 1 ? '' : 's'} Draft`
                        : ''}
                      {' '}· {formatSalaryCompact(tradeEvaluation.totalSalaryMoved)} movidos
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-300 mt-1">{tradeEvaluation.editorialVerdictEs}</p>
              </div>
            </div>

            {tradeEvaluation.hasAnyPlayers && onSimulateTradeInPlayoffs && teams.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={tradeModeStrict && !tradeEvaluation.isOverallValid}
                  onClick={() => {
                    const scenario = buildTradePlayoffsScenario({
                      evaluation: tradeEvaluation,
                      teams,
                      players,
                      seasonLabel: th.seasonLabel || '2026-27',
                      iterations: 1500,
                    });
                    onSimulateTradeInPlayoffs(scenario);
                  }}
                  title={
                    tradeModeStrict && !tradeEvaluation.isOverallValid
                      ? 'Corrige las infracciones CBA o cambia a Modo Libre (Sandbox) para simular el impacto en Playoffs'
                      : 'Abrir el Simulador de Playoffs Bo7 con el impacto Pre vs Post de este traspaso'
                  }
                  className="h-9 px-3.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <GitBranch className="w-3.5 h-3.5 shrink-0" />
                  <span>Simular Playoffs con este traspaso</span>
                </button>
              </div>
            )}
          </div>

          {/* Teams Grid for Trade Selection */}
          <div
            className={`grid grid-cols-1 ${
              tradeTeamCount === 2
                ? 'md:grid-cols-2'
                : tradeTeamCount === 3
                ? 'md:grid-cols-3'
                : 'md:grid-cols-2 xl:grid-cols-4'
            } gap-4`}
          >
            {Array.from({ length: tradeTeamCount }).map((_, teamIdx) => {
              const currentAbbr = tradeTeams[teamIdx];
              const teamSheet =
                effectiveTradeTeamsList.find((t) => t.teamAbbr === currentAbbr) ||
                effectiveTradeTeamsList[teamIdx];
              const selectedPlayerIdsForTeam = outgoingPlayerIds[teamIdx] || new Set<string>();
              const tierMeta = teamSheet ? getCbaTierVisualMeta(teamSheet.cbaTier) : null;
              const rosterQuery = (tradeRosterSearch[teamIdx] || '').trim().toLowerCase();
              const visibleRoster = (teamSheet?.players || []).filter((p) => {
                if (!rosterQuery) return true;
                return (
                  p.name.toLowerCase().includes(rosterQuery) ||
                  p.position.toLowerCase().includes(rosterQuery)
                );
              });

              const otherActiveTeams = Array.from({ length: tradeTeamCount })
                .map((__, idx) => ({ idx, abbr: tradeTeams[idx] }))
                .filter((item) => item.idx !== teamIdx);

              const selectedOutTotal = (teamSheet?.players || [])
                .filter((p) => selectedPlayerIdsForTeam.has(p.id))
                .reduce((s, p) => s + p.salary, 0);

              const teamPicksInventory = futurePicksTeams.find(
                (t) => t.teamAbbr === currentAbbr
              );
              const controlledPicks = (teamPicksInventory?.picks || []).filter(
                (pk) => pk.isControlled
              );
              const selectedPickIdsForTeam = outgoingPickIds[teamIdx] || new Set<string>();
              const isPicksDrawerOpen = Boolean(expandedPicksSlot[teamIdx]);

              return (
                <div
                  key={teamIdx}
                  className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-3 flex flex-col"
                >
                  {/* Team Header & Selector */}
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#1E293B]">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <TeamLogo
                        abbr={teamSheet?.teamAbbr || currentAbbr}
                        teamId={teamSheet?.teamId || ''}
                        logoUrl={teamSheet?.logoUrl}
                        size="md"
                        framed
                      />
                      <select
                        aria-label={`Seleccionar equipo ${teamIdx + 1}`}
                        value={currentAbbr}
                        onChange={(e) => handleChangeTradeTeam(teamIdx, e.target.value)}
                        className="h-8 px-2 rounded-lg bg-[#0B1120] border border-[#1E293B] text-xs font-bold text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500 min-w-0 flex-1"
                      >
                        {teamsList.map((t) => (
                          <option key={t.teamAbbr} value={t.teamAbbr}>
                            {t.teamAbbr} · {t.teamName}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Team Payroll + Tier Sub-line */}
                  {teamSheet && tierMeta && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] gap-2">
                        <span className={`font-semibold ${tierMeta.textClass}`}>
                          {tierMeta.shortLabel}
                        </span>
                        <span className="font-mono tabular-nums text-slate-300">
                          Nómina: {formatSalaryShort(teamSheet.activePayroll)}
                        </span>
                      </div>
                      {teamSheet.tradeExceptions && teamSheet.tradeExceptions.length > 0 && (
                        <div className="flex items-center justify-between gap-2 text-[10px] px-2 py-1 rounded bg-[#0B1120] border border-[#1E293B]">
                          <span className="inline-flex items-center gap-1 text-slate-300 font-medium">
                            <Ticket className="w-3 h-3 text-orange-400 shrink-0" />
                            <span>
                              {teamSheet.tradeExceptions.length} TPE activa
                              {teamSheet.tradeExceptions.length === 1 ? '' : 's'}
                            </span>
                          </span>
                          <span
                            className={`font-mono tabular-nums font-semibold ${
                              teamSheet.cbaTier === 'first_apron' ||
                              teamSheet.cbaTier === 'second_apron'
                                ? 'text-rose-400'
                                : 'text-emerald-400'
                            }`}
                          >
                            {teamSheet.cbaTier === 'first_apron' ||
                            teamSheet.cbaTier === 'second_apron'
                              ? 'Bloqueadas Apron'
                              : `Máx ${formatSalaryShort(teamSheet.tradeExceptions[0].amount)}`}
                          </span>
                        </div>
                      )}
                      {highlightedTpeId &&
                        teamSheet.tradeExceptions?.some((e) => e.id === highlightedTpeId) && (
                          <div className="text-[10px] px-2 py-1.5 rounded bg-orange-500/10 border border-orange-500/35 text-orange-200 flex items-center gap-1.5">
                            <Clock className="w-3 h-3 text-orange-400 shrink-0" />
                            <span>
                              TPE lista: marca un jugador del equipo rival y asígnala en el desplegable «Recibe» de {teamSheet.teamAbbr}.
                            </span>
                          </div>
                        )}
                    </div>
                  )}

                  {/* Quick Player Search */}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={tradeRosterSearch[teamIdx] || ''}
                      onChange={(e) =>
                        setTradeRosterSearch((prev) => ({
                          ...prev,
                          [teamIdx]: e.target.value,
                        }))
                      }
                      placeholder="Filtrar jugador..."
                      className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-[#0B1120] border border-[#1E293B] text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500/60"
                    />
                  </div>

                  {/* Selectable Outgoing Players */}
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="font-semibold">
                        Salidas ({selectedPlayerIdsForTeam.size})
                      </span>
                      <span className="font-mono tabular-nums text-orange-300 font-semibold">
                        {formatSalaryShort(selectedOutTotal)}
                      </span>
                    </div>
                    <div className="overflow-y-auto max-h-[340px] space-y-1 pr-1">
                      {visibleRoster.map((p) => {
                        const isSelected = selectedPlayerIdsForTeam.has(p.id);
                        const currentDestIdx =
                          playerDestinations[p.id] !== undefined &&
                          playerDestinations[p.id] !== teamIdx &&
                          playerDestinations[p.id] < tradeTeamCount
                            ? playerDestinations[p.id]
                            : (teamIdx + 1) % tradeTeamCount;

                        return (
                          <div
                            key={p.id}
                            className={`p-2 rounded-lg border transition-colors ${
                              isSelected
                                ? 'bg-orange-500/15 border-orange-500/50 text-white'
                                : 'bg-[#0B1120]/50 border-transparent hover:bg-[#182338] text-slate-300'
                            }`}
                          >
                            <div
                              onClick={() => {
                                setOutgoingPlayerIds((prev) => {
                                  const setCopy = new Set(prev[teamIdx] || []);
                                  if (setCopy.has(p.id)) {
                                    setCopy.delete(p.id);
                                  } else {
                                    setCopy.add(p.id);
                                    if (tradeTeamCount > 2) {
                                      const nextIdx = (teamIdx + 1) % tradeTeamCount;
                                      setPlayerDestinations((dPrev) => ({
                                        ...dPrev,
                                        [p.id]: nextIdx,
                                      }));
                                    }
                                  }
                                  return { ...prev, [teamIdx]: setCopy };
                                });
                              }}
                              className="cursor-pointer flex items-center justify-between gap-2"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => {}}
                                  aria-label={`Incluir a ${p.name} en el traspaso`}
                                  className="rounded border-slate-700 text-orange-500 focus:ring-0"
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-medium text-slate-100 truncate">
                                    {p.name}
                                  </div>
                                  <div className="text-[10px] text-slate-400 font-mono tabular-nums">
                                    {p.position} · {p.pointsPg.toFixed(1)} PTS · {p.optionType}
                                    {p.tradeKickerPct > 0 ? ` · +${p.tradeKickerPct}% TK` : ''}
                                  </div>
                                </div>
                              </div>

                              <div className="text-right font-mono tabular-nums text-xs font-bold text-slate-200 shrink-0">
                                {formatSalaryShort(p.salary)}
                              </div>
                            </div>

                            {/* Explicit Destination Picker for 3 & 4 Team Trades */}
                            {isSelected && tradeTeamCount > 2 && (
                              <div className="mt-2 pt-1.5 border-t border-orange-500/25 flex items-center justify-between gap-2">
                                <span className="text-[10px] text-orange-200 font-semibold inline-flex items-center gap-1">
                                  <ArrowRight className="w-3 h-3" />
                                  Destino:
                                </span>
                                <div className="flex items-center gap-1">
                                  {otherActiveTeams.map((dest) => (
                                    <button
                                      key={dest.idx}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setPlayerDestinations((prev) => ({
                                          ...prev,
                                          [p.id]: dest.idx,
                                        }));
                                      }}
                                      className={`h-6 px-2 rounded text-[10px] font-mono font-bold transition-colors ${
                                        currentDestIdx === dest.idx
                                          ? 'bg-orange-500 text-slate-950'
                                          : 'bg-[#0B1120] text-slate-300 border border-[#1E293B] hover:border-orange-500/50'
                                      }`}
                                    >
                                      {dest.abbr}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Future Draft Picks Selector (2027-2033) */}
                  {controlledPicks.length > 0 && (
                    <div className="pt-2.5 border-t border-[#1E293B] space-y-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPicksSlot((prev) => ({
                            ...prev,
                            [teamIdx]: !prev[teamIdx],
                          }))
                        }
                        className="w-full flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-300 hover:text-orange-300 transition-colors"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Briefcase className="w-3.5 h-3.5 text-orange-400" />
                          <span>
                            Rondas Draft 27–33 ({controlledPicks.length})
                          </span>
                          {selectedPickIdsForTeam.size > 0 && (
                            <span className="font-mono text-orange-300">
                              · {selectedPickIdsForTeam.size} sel.
                            </span>
                          )}
                        </span>
                        {isPicksDrawerOpen ? (
                          <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                        )}
                      </button>

                      {isPicksDrawerOpen && (
                        <div className="overflow-y-auto max-h-[210px] space-y-1 pr-1">
                          {controlledPicks.map((pk) => {
                            const isPickSelected = selectedPickIdsForTeam.has(pk.id);
                            const currentPickDestIdx =
                              pickDestinations[pk.id] !== undefined &&
                              pickDestinations[pk.id] !== teamIdx &&
                              pickDestinations[pk.id] < tradeTeamCount
                                ? pickDestinations[pk.id]
                                : (teamIdx + 1) % tradeTeamCount;

                            return (
                              <div
                                key={pk.id}
                                className={`p-2 rounded-lg border transition-colors ${
                                  isPickSelected
                                    ? 'bg-orange-500/15 border-orange-500/50 text-white'
                                    : 'bg-[#0B1120]/60 border-transparent hover:bg-[#182338] text-slate-300'
                                }`}
                              >
                                <div
                                  onClick={() => {
                                    setOutgoingPickIds((prev) => {
                                      const setCopy = new Set(prev[teamIdx] || []);
                                      if (setCopy.has(pk.id)) {
                                        setCopy.delete(pk.id);
                                      } else {
                                        setCopy.add(pk.id);
                                        if (tradeTeamCount > 2) {
                                          const nextIdx = (teamIdx + 1) % tradeTeamCount;
                                          setPickDestinations((dPrev) => ({
                                            ...dPrev,
                                            [pk.id]: nextIdx,
                                          }));
                                        }
                                      }
                                      return { ...prev, [teamIdx]: setCopy };
                                    });
                                  }}
                                  className="cursor-pointer flex items-start justify-between gap-2"
                                >
                                  <div className="flex items-start gap-2 min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={isPickSelected}
                                      onChange={() => {}}
                                      aria-label={`Incluir ronda ${pk.year} R${pk.round} en el traspaso`}
                                      className="rounded border-slate-700 text-orange-500 focus:ring-0 mt-0.5"
                                    />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-mono tabular-nums">
                                        <span className="font-bold text-slate-100">
                                          {pk.year}
                                        </span>
                                        <span
                                          className={`font-bold ${
                                            pk.round === 1 ? 'text-amber-300' : 'text-sky-300'
                                          }`}
                                        >
                                          {pk.round === 1 ? '1ªR' : '2ªR'}
                                        </span>
                                        {pk.stepienLocked && (
                                          <span
                                            title="Bloqueada por Regla Ted Stepien: traspasarla dejaría a la franquicia sin 1ª ronda en dos Drafts consecutivos"
                                            className="inline-flex items-center gap-0.5 text-[10px] text-rose-400 font-sans font-semibold"
                                          >
                                            <Lock className="w-2.5 h-2.5" />
                                            Stepien
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[10px] text-slate-400 truncate">
                                        {pk.summaryEs}
                                      </div>
                                    </div>
                                  </div>
                                  <span className="text-[10px] font-mono text-slate-500 shrink-0">
                                    $0
                                  </span>
                                </div>

                                {isPickSelected && tradeTeamCount > 2 && (
                                  <div className="mt-1.5 pt-1.5 border-t border-orange-500/25 flex items-center justify-between gap-2">
                                    <span className="text-[10px] text-orange-200 font-semibold inline-flex items-center gap-1">
                                      <ArrowRight className="w-3 h-3" />
                                      Destino:
                                    </span>
                                    <div className="flex items-center gap-1">
                                      {otherActiveTeams.map((dest) => (
                                        <button
                                          key={dest.idx}
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setPickDestinations((prev) => ({
                                              ...prev,
                                              [pk.id]: dest.idx,
                                            }));
                                          }}
                                          className={`h-5 px-1.5 rounded text-[10px] font-mono font-bold transition-colors ${
                                            currentPickDestIdx === dest.idx
                                              ? 'bg-orange-500 text-slate-950'
                                              : 'bg-[#0B1120] text-slate-300 border border-[#1E293B] hover:border-orange-500/50'
                                          }`}
                                        >
                                          {dest.abbr}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Detailed Per-Team CBA Verdict & Sporting Impact Panel */}
          <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-400" />
                  Auditoría CBA, Impacto en Aprons y Balance Deportivo por Franquicia
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Valida en tiempo real los tramos de emparejamiento salarial, la prohibición de agregación del 2º Apron, el muro del 1er Apron, Trade Kickers, Impuesto de Lujo y balance de producción en pista.
                </p>
              </div>
              {tradeEvaluation.hasAnyPlayers && (
                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  <SocialExportToolbar
                    onBuildConfig={(format: SocialExportFormat): SocialCardExportConfig => {
                      const abbrChain = tradeEvaluation.teamResults
                        .map((r) => r.teamAbbr)
                        .join('-');
                      const dateSlug = new Date().toISOString().slice(0, 10);
                      const statusLabel = !tradeModeStrict
                        ? 'MODO SANDBOX'
                        : tradeEvaluation.isOverallValid
                        ? 'VÁLIDO CBA 2026-27'
                        : `INVÁLIDO (${tradeEvaluation.totalViolations} INFR.)`;

                      const verdictCopy = !tradeModeStrict
                        ? `Simulación libre entre ${tradeTeamCount} franquicias con ${tradeEvaluation.totalPlayersMoved} contrato(s) y ${formatSalaryCompact(tradeEvaluation.totalSalaryMoved)} movidos.`
                        : tradeEvaluation.isOverallValid
                        ? `Traspaso legal según el CBA 2023 (${tradeEvaluation.totalPlayersMoved} contrato(s), ${tradeEvaluation.totalPicksMoved} ronda(s), ${formatSalaryCompact(tradeEvaluation.totalSalaryMoved)} movidos).`
                        : `Traspaso bloqueado por ${tradeEvaluation.totalViolations} infracción(es) del CBA en emparejamiento salarial, Aprons o regla Stepien.`;

                      return {
                        format,
                        filename: `radarnba-traspaso-${abbrChain.toLowerCase()}-${format.replace(':', 'x')}-${dateSlug}.png`,
                        kicker: `VEREDICTO DE TRASPASO · CBA 2026-27 (${tradeTeamCount} EQUIPOS)`,
                        title: tradeEvaluation.teamResults.map((r) => r.teamAbbr).join(' ↔ '),
                        subtitle: `${tradeModeStrict ? 'Auditoría Estricta CBA + Regla Stepien' : 'Modo Sandbox'} · ${tradeEvaluation.totalPlayersMoved} contrato(s)${tradeEvaluation.totalPicksMoved > 0 ? ` · ${tradeEvaluation.totalPicksMoved} ronda(s)` : ''}`,
                        highlightLeft: {
                          label: 'Veredicto CBA',
                          value: statusLabel,
                          sub: tradeModeStrict ? 'Aprons · Emparejamiento · Stepien' : 'Sin restricciones salariales',
                          color: !tradeModeStrict
                            ? '#38BDF8'
                            : tradeEvaluation.isOverallValid
                            ? '#34D399'
                            : '#FB7185',
                        },
                        highlightRight: {
                          label: 'Volumen salarial movido',
                          value: formatSalaryCompact(tradeEvaluation.totalSalaryMoved),
                          sub: `${tradeEvaluation.totalPlayersMoved} jug. · ${tradeEvaluation.totalPicksMoved} ronda(s) Draft`,
                          color: '#FBBF24',
                        },
                        rows: [],
                        tradeSides: tradeEvaluation.teamResults.map((res) => {
                          const preMeta = getCbaTierVisualMeta(res.preTier);
                          const postMeta = getCbaTierVisualMeta(res.postTier);
                          const incomingLines = [
                            ...res.incomingItems.map(
                              (item) =>
                                `${item.player.name} (${formatSalaryShort(item.effectiveIncomingSalary)}${item.assignedTpeId ? ' · TPE' : ''})`
                            ),
                            ...res.incomingPicks.map(
                              (ip) =>
                                `${ip.pick.year} ${ip.pick.round === 1 ? '1ªR' : '2ªR'} (${ip.fromAbbr})`
                            ),
                          ];
                          const outParts: string[] = [];
                          if (res.outgoingPlayers.length > 0) {
                            outParts.push(`${res.outgoingPlayers.length} jug.`);
                          }
                          if (res.outgoingPicks.length > 0) {
                            outParts.push(`${res.outgoingPicks.length} pick(s)`);
                          }
                          return {
                            teamAbbr: res.teamAbbr,
                            teamName: res.teamName,
                            preTierLabel: preMeta.shortLabel,
                            postTierLabel: postMeta.shortLabel,
                            tierChanged: res.preTier !== res.postTier,
                            salaryDeltaText: formatSignedSalaryShort(res.salaryDelta),
                            salaryDeltaAccent:
                              res.salaryDelta < -500_000
                                ? 'emerald'
                                : res.salaryDelta > 500_000
                                ? 'amber'
                                : 'neutral',
                            statusLabel: res.isCbaValid
                              ? tradeModeStrict
                                ? 'VÁLIDO'
                                : 'SANDBOX'
                              : 'INFRACCIÓN',
                            isValid: res.isCbaValid || !tradeModeStrict,
                            incomingLines,
                            outgoingSummary:
                              outParts.length > 0 ? outParts.join(' + ') : 'Sin salidas',
                          };
                        }),
                        editorialVerdict: verdictCopy,
                        footerLeft: 'Trade Machine CBA 2023 · Temporada 2026-27',
                      };
                    }}
                  />
                  <ExportImageButton
                    onBuildImage={handleExportSnapshot}
                    label="Exportar imagen"
                    copyLabel="Copiar"
                    showCopyLabel
                    compactOnMobile={false}
                    title="Exportar o copiar el resumen visual del traspaso con marca de agua RadarNBA"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {tradeEvaluation.teamResults.map((res) => {
                const preMeta = getCbaTierVisualMeta(res.preTier);
                const postMeta = getCbaTierVisualMeta(res.postTier);
                const tierChanged = res.preTier !== res.postTier;

                return (
                  <div
                    key={res.teamIdx}
                    className={`bg-[#0B1120] border rounded-lg p-4 space-y-3.5 ${
                      !tradeEvaluation.hasAnyPlayers
                        ? 'border-[#1E293B]'
                        : res.isCbaValid
                        ? 'border-emerald-500/30'
                        : 'border-rose-500/45'
                    }`}
                  >
                    {/* Header */}
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#1E293B]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <TeamLogo
                          abbr={res.teamAbbr}
                          teamId={res.teamSheet?.teamId || ''}
                          logoUrl={res.teamSheet?.logoUrl}
                          size="sm"
                          framed
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-100 truncate">
                            {res.teamName}
                          </div>
                          <div className="text-[11px] flex items-center gap-1.5 flex-wrap">
                            <span className={preMeta.textClass}>{preMeta.shortLabel}</span>
                            {tierChanged && (
                              <>
                                <ArrowRight className="w-3 h-3 text-slate-500" />
                                <span className={`font-bold ${postMeta.textClass}`}>
                                  {postMeta.shortLabel}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`text-xs font-bold inline-flex items-center gap-1 ${
                            res.isCbaValid ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {res.isCbaValid ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {res.isCbaValid
                              ? tradeModeStrict
                                ? 'Válido CBA'
                                : 'Sandbox'
                              : 'Inválido CBA'}
                          </span>
                        </div>
                        <div className="font-mono tabular-nums text-[11px] text-slate-400">
                          Post: {formatSalaryShort(res.postPayroll)}
                        </div>
                      </div>
                    </div>

                    {/* Outgoing vs Incoming Lists */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="space-y-1">
                        <div className="text-[11px] font-semibold text-rose-300 flex items-center justify-between">
                          <span>
                            Envía ({res.outgoingPlayers.length}
                            {res.outgoingPicks.length > 0
                              ? ` + ${res.outgoingPicks.length} pick${res.outgoingPicks.length > 1 ? 's' : ''}`
                              : ''}
                            )
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatSalaryShort(res.totalOutgoingSalary)}
                          </span>
                        </div>
                        {res.outgoingPlayers.length > 0 || res.outgoingPicks.length > 0 ? (
                          <ul className="space-y-1 text-[11px] text-slate-300">
                            {res.outgoingPlayers.map((p) => (
                              <li
                                key={p.id}
                                className="flex items-center justify-between gap-2 py-0.5"
                              >
                                <span className="truncate">{p.name}</span>
                                <span className="font-mono tabular-nums text-slate-400 shrink-0">
                                  {formatSalaryShort(p.salary)}
                                </span>
                              </li>
                            ))}
                            {res.outgoingPicks.map((pk) => (
                              <li
                                key={pk.id}
                                className="flex items-center justify-between gap-2 py-0.5 text-amber-200/90"
                              >
                                <span className="truncate">
                                  <span className="font-mono font-bold">
                                    {pk.year} {pk.round === 1 ? '1ªR' : '2ªR'}
                                  </span>{' '}
                                  · {pk.summaryEs}
                                </span>
                                <span className="font-mono tabular-nums text-[10px] text-slate-500 shrink-0">
                                  $0 · Draft
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <div className="text-[11px] text-slate-500">Sin activos salientes</div>
                        )}
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px] font-semibold text-emerald-400 flex items-center justify-between">
                          <span>
                            Recibe ({res.incomingItems.length}
                            {res.incomingPicks.length > 0
                              ? ` + ${res.incomingPicks.length} pick${res.incomingPicks.length > 1 ? 's' : ''}`
                              : ''}
                            )
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatSalaryShort(res.totalEffectiveIncomingSalary)}
                          </span>
                        </div>
                        {res.incomingItems.length > 0 || res.incomingPicks.length > 0 ? (
                          <ul className="space-y-1.5 text-[11px] text-slate-300">
                            {res.incomingItems.map((item) => {
                              const teamTpes = res.teamSheet?.tradeExceptions || [];
                              const currentAssignedTpeId =
                                tpeAssignmentsByTeam[res.teamIdx]?.[item.player.id] || '';
                              const isMinExempt =
                                item.player.minimumSalaryException ||
                                item.player.isTwoWay ||
                                item.effectiveIncomingSalary <= th.veteranMinimum;
                              return (
                                <li
                                  key={item.player.id}
                                  className="space-y-1 py-0.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="truncate">
                                      {item.player.name}{' '}
                                      <span className="text-slate-500 font-mono text-[10px]">
                                        ({item.fromAbbr})
                                      </span>
                                    </span>
                                    <span className="font-mono tabular-nums text-slate-400 shrink-0">
                                      {formatSalaryShort(item.effectiveIncomingSalary)}
                                    </span>
                                  </div>
                                  {teamTpes.length > 0 && !isMinExempt && (
                                    <select
                                      aria-label={`Asignar Trade Exception para ${item.player.name} en ${res.teamAbbr}`}
                                      value={currentAssignedTpeId}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setTpeAssignmentsByTeam((prev) => {
                                          const teamCopy = { ...(prev[res.teamIdx] || {}) };
                                          if (val) {
                                            teamCopy[item.player.id] = val;
                                          } else {
                                            delete teamCopy[item.player.id];
                                          }
                                          return { ...prev, [res.teamIdx]: teamCopy };
                                        });
                                        if (val) setHighlightedTpeId(null);
                                      }}
                                      className={`w-full h-7 px-2 rounded border text-[10px] font-mono focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 ${
                                        currentAssignedTpeId
                                          ? 'bg-orange-500/10 border-orange-500/50 text-orange-200'
                                          : 'bg-[#131C2E] border-[#1E293B] text-slate-300'
                                      }`}
                                    >
                                      <option value="">
                                        Emparejamiento salarial estándar
                                      </option>
                                      {teamTpes.map((tpe) => {
                                        const blocked = tpe.cbaEligibility !== 'usable';
                                        const labelOrigin =
                                          tpe.originPlayerName ||
                                          (tpe.originFromTeamAbbr
                                            ? `vs ${tpe.originFromTeamAbbr}`
                                            : 'Traspaso');
                                        return (
                                          <option key={tpe.id} value={tpe.id}>
                                            TPE {formatSalaryShort(tpe.amount)} · {labelOrigin} · Cad. {formatTpeDateEs(tpe.expirationDate)}
                                            {blocked ? ' [Bloqueada Apron]' : ''}
                                          </option>
                                        );
                                      })}
                                    </select>
                                  )}
                                </li>
                              );
                            })}
                            {res.incomingPicks.map((ip) => (
                              <li
                                key={ip.pick.id}
                                className="flex items-center justify-between gap-2 py-0.5 text-emerald-300/90"
                              >
                                <span className="truncate">
                                  <span className="font-mono font-bold">
                                    {ip.pick.year} {ip.pick.round === 1 ? '1ªR' : '2ªR'}
                                  </span>{' '}
                                  · {ip.pick.summaryEs}{' '}
                                  <span className="text-slate-500 font-mono text-[10px]">
                                    ({ip.fromAbbr})
                                  </span>
                                </span>
                                <span className="font-mono tabular-nums text-[10px] text-slate-500 shrink-0">
                                  $0 · Draft
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <div className="text-[11px] text-slate-500">Sin activos entrantes</div>
                        )}
                      </div>
                    </div>

                    {/* Active TPE Usage Summary inside Team Audit Card */}
                    {res.usedTradeExceptions.length > 0 && (
                      <div className="space-y-1.5 px-2.5 py-2 rounded bg-[#131C2E] border border-orange-500/35 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-orange-300 inline-flex items-center gap-1.5">
                            <Ticket className="w-3.5 h-3.5" />
                            Absorción con Trade Exception (TPE)
                          </span>
                          <span className="font-mono tabular-nums text-[10px] font-bold text-amber-300">
                            HARD CAP 1er APRON ({formatSalaryShort(th.firstApron)})
                          </span>
                        </div>
                        {res.usedTradeExceptions.map((u) => (
                          <div
                            key={u.tpe.id}
                            className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums"
                          >
                            <span className="text-slate-300 truncate">
                              {u.tpe.originPlayerName || u.tpe.originSummaryEs}:{' '}
                              <strong className={u.isValid ? 'text-emerald-400' : 'text-rose-400'}>
                                {formatSalaryShort(u.totalAbsorbedSalary)}
                              </strong>{' '}
                              / {formatSalaryShort(u.maxAllowedByTpe)}
                            </span>
                            <span className="text-slate-400 shrink-0">
                              {u.isValid
                                ? `Restante: ${formatSalaryShort(u.remainingTpeAfterUse)}`
                                : 'Inválida CBA'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Net Draft Capital Delta Summary (only when picks moved for this team) */}
                    {(res.outgoingPicks.length > 0 || res.incomingPicks.length > 0) && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#131C2E] border border-[#1E293B] text-[11px] font-mono tabular-nums">
                        <span className="text-slate-400 font-sans font-semibold">
                          Balance de Rondas Draft:
                        </span>
                        <div className="flex items-center gap-3">
                          <span
                            className={
                              res.netFirstRoundDelta > 0
                                ? 'text-emerald-400 font-bold'
                                : res.netFirstRoundDelta < 0
                                ? 'text-rose-400 font-bold'
                                : 'text-slate-400'
                            }
                          >
                            1ªR: {res.netFirstRoundDelta > 0 ? `+${res.netFirstRoundDelta}` : res.netFirstRoundDelta}
                          </span>
                          <span
                            className={
                              res.netSecondRoundDelta > 0
                                ? 'text-emerald-400 font-bold'
                                : res.netSecondRoundDelta < 0
                                ? 'text-rose-400 font-bold'
                                : 'text-slate-400'
                            }
                          >
                            2ªR: {res.netSecondRoundDelta > 0 ? `+${res.netSecondRoundDelta}` : res.netSecondRoundDelta}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Financial Summary Strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-[#1E293B] text-[11px] font-mono tabular-nums">
                      <div>
                        <span className="text-slate-500 block text-[10px]">Delta 26-27</span>
                        <span
                          className={`font-bold ${
                            res.salaryDelta <= 0 ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {formatSignedSalaryShort(res.salaryDelta)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">Máx. legal CBA</span>
                        <span className="font-bold text-slate-200">
                          {formatSalaryShort(res.maxAllowedIncomingSalary)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">Delta Tax est.</span>
                        <span
                          className={`font-bold ${
                            res.taxBillDelta < 0
                              ? 'text-emerald-400'
                              : res.taxBillDelta > 0
                              ? 'text-rose-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {res.taxBillDelta === 0
                            ? '$0'
                            : formatSignedSalaryShort(res.taxBillDelta)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">Delta 27-28</span>
                        <span className="font-bold text-slate-300">
                          {formatSignedSalaryShort(res.payrollDelta2728)}
                        </span>
                      </div>
                    </div>

                    {/* Full Sporting Impact Strip */}
                    <div className="grid grid-cols-4 gap-2 pt-2 border-t border-[#1E293B] text-center font-mono tabular-nums">
                      {[
                        { label: 'PTS', val: res.ptsDelta },
                        { label: 'REB', val: res.rebDelta },
                        { label: 'AST', val: res.astDelta },
                        { label: 'IMPACTO', val: res.impactDelta },
                      ].map((metric) => (
                        <div key={metric.label} className="py-1.5 px-1 rounded bg-[#131C2E]">
                          <div className="text-[10px] text-slate-400">{metric.label}</div>
                          <div
                            className={`text-xs font-bold mt-0.5 ${
                              metric.val > 0.1
                                ? 'text-emerald-400'
                                : metric.val < -0.1
                                ? 'text-rose-400'
                                : 'text-slate-300'
                            }`}
                          >
                            {formatDeltaStat(metric.val)}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Applied CBA Rule + Violations + Warnings */}
                    <div className="space-y-1.5">
                      <p className="text-[11px] text-slate-300 bg-[#131C2E] px-2.5 py-2 rounded border border-[#1E293B]">
                        {res.appliedRuleEs}
                      </p>

                      {res.violationsEs.map((v, vIdx) => (
                        <div
                          key={vIdx}
                          className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded px-2.5 py-2 flex items-start gap-2"
                        >
                          <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                          <span>{v}</span>
                        </div>
                      ))}

                      {res.warningsEs.map((w, wIdx) => (
                        <div
                          key={wIdx}
                          className="text-[11px] text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded px-2.5 py-2 flex items-start gap-2"
                        >
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                          <span>{w}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
