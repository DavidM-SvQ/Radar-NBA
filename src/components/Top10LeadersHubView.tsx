import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Crown,
  LayoutGrid,
  ListOrdered,
  Loader2,
  Search,
  Shield,
  Star,
  Users,
  X,
} from 'lucide-react';
import type {
  ExperienceMode,
  InjuriesRotationPayload,
  NbaClutchEntry,
  NbaDefenseHustleEntry,
  NbaPlaytypeEntitySummary,
  PlayerSummary,
  TeamSummary,
} from '../types/nba';
import {
  TOP10_CATEGORIES,
  TOP10_GROUP_META,
  TOP10_TIME_RANGE_META,
  buildIdealLineupsForTimeRange,
  buildTop10CategoryLeaderboard,
  resolveAdaptiveMinGames,
  resolveDateBoundsForRange,
  resolveLatestDatasetDate,
  type IdealLineupMember,
  type Top10AdvancedBundle,
  type Top10CategoryDef,
  type Top10CategoryGroup,
  type Top10ConferenceFilter,
  type Top10PositionFilter,
  type Top10TimeRange,
} from '../utils/top10LeadersEngine';
import { formatShortDate } from '../utils/analytics';
import { PlayerAvatar, getTeamBrandColors } from './NbaVisuals';
import { ExportImageButton } from './ExportImageButton';
import {
  buildTableSnapshotBlob,
  sanitizeExportFilename,
  type TableSnapshotRow,
} from '../utils/exportImageCard';
import { buildInjuriesLookupIndex, findPlayerInjury } from '../utils/injuriesClient';
import { InjuryStatusBadge } from './InjuryStatusBadge';
import { StickyTableScrollContainer } from './StickyTableScrollContainer';
import { useHoverPreview } from '../context/HoverPreviewContext';
import {
  PlayerQuickActions,
  type PlayerQuickTradePayload,
} from './PlayerQuickActions';

interface Top10LeadersHubViewProps {
  players: PlayerSummary[];
  teams: TeamSummary[];
  seasonToken: string;
  experienceMode: ExperienceMode;
  watchlistIds: Set<string>;
  onlyWatchlist: boolean;
  onToggleOnlyWatchlist: () => void;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  injuriesData?: InjuriesRotationPayload | null;
  allPlayersLoaded?: boolean;
  loadingAllPlayers?: boolean;
  totalLeaguePlayersAvailable?: number;
  onLoadAllPlayers?: () => void;
  embeddedMode?: 'top10' | 'quintetos';
  onOpenInDuel?: (playerId: string) => void;
  onOpenTradeMachine?: (payload: PlayerQuickTradePayload) => void;
}

type HubPrimaryTab = 'top10' | 'quintetos';
type Top10LayoutMode = 'table' | 'mosaic';

const MIN_GAMES_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'auto', label: 'Mín. PJ: Auto' },
  { value: '1', label: '≥ 1 PJ' },
  { value: '3', label: '≥ 3 PJ' },
  { value: '5', label: '≥ 5 PJ' },
  { value: '10', label: '≥ 10 PJ' },
  { value: '15', label: '≥ 15 PJ' },
  { value: '20', label: '≥ 20 PJ' },
];

export function Top10LeadersHubView({
  players,
  teams,
  seasonToken,
  experienceMode,
  watchlistIds,
  onlyWatchlist,
  onToggleOnlyWatchlist,
  onToggleWatchlist,
  onInspectEntity,
  injuriesData,
  allPlayersLoaded = true,
  loadingAllPlayers = false,
  totalLeaguePlayersAvailable = 0,
  onLoadAllPlayers,
  embeddedMode,
  onOpenInDuel,
  onOpenTradeMachine,
}: Top10LeadersHubViewProps) {
  const { showPreview, hidePreview } = useHoverPreview();
  const [primaryTab, setPrimaryTab] = useState<HubPrimaryTab>(embeddedMode ?? 'top10');
  const effectiveTab: HubPrimaryTab = embeddedMode ?? primaryTab;
  const [layoutMode, setLayoutMode] = useState<Top10LayoutMode>('table');
  const [timeRange, setTimeRange] = useState<Top10TimeRange>('season');
  const [conference, setConference] = useState<Top10ConferenceFilter>('all');
  const [position, setPosition] = useState<Top10PositionFilter>('all');
  const [minGamesRaw, setMinGamesRaw] = useState<string>('auto');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeGroup, setActiveGroup] = useState<Top10CategoryGroup>('traditional');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('pts');

  // Lazy-loaded official NBA.com layers (Clutch, Defense/Hustle, Playtypes)
  const [clutchCache, setClutchCache] = useState<Record<string, Map<string, NbaClutchEntry>>>({});
  const [hustleCache, setHustleCache] = useState<Record<string, Map<string, NbaDefenseHustleEntry>>>({});
  const [playtypesCache, setPlaytypesCache] = useState<Record<string, Map<string, NbaPlaytypeEntitySummary>>>({});
  const [loadingAdvancedGroup, setLoadingAdvancedGroup] = useState<string | null>(null);
  const [advancedError, setAdvancedError] = useState<string | null>(null);

  const normalizedSeasonToken = useMemo(() => {
    const first = String(seasonToken || '2027').split(/[,+]/)[0]?.trim();
    return first && /^\d{4}$/.test(first) ? first : '2027';
  }, [seasonToken]);

  // Fetch official NBA.com Clutch / Hustle / Playtypes layers on demand when those groups are opened
  useEffect(() => {
    if (effectiveTab !== 'top10') return;
    if (activeGroup !== 'clutch_hustle' && activeGroup !== 'playtypes') {
      setAdvancedError(null);
      return;
    }

    let cancelled = false;

    const loadLayer = async (
      cat: 'clutch' | 'defense_hustle' | 'playtypes'
    ): Promise<Array<Record<string, unknown>>> => {
      const res = await fetch(
        `/api/nba/advanced/players?category=${encodeURIComponent(cat)}&season=${encodeURIComponent(
          normalizedSeasonToken
        )}`
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      return Array.isArray(json?.items) ? json.items : [];
    };

    const run = async () => {
      if (activeGroup === 'clutch_hustle') {
        const needClutch = !clutchCache[normalizedSeasonToken];
        const needHustle = !hustleCache[normalizedSeasonToken];
        if (!needClutch && !needHustle) return;

        setLoadingAdvancedGroup('clutch_hustle');
        setAdvancedError(null);
        try {
          const [clItems, hsItems] = await Promise.all([
            needClutch ? loadLayer('clutch') : Promise.resolve(null),
            needHustle ? loadLayer('defense_hustle') : Promise.resolve(null),
          ]);
          if (cancelled) return;
          if (clItems) {
            const map = new Map<string, NbaClutchEntry>();
            for (const item of clItems) {
              const id = String(item.entityId || item.playerId || '');
              if (id) map.set(id, item as unknown as NbaClutchEntry);
            }
            setClutchCache((prev) => ({ ...prev, [normalizedSeasonToken]: map }));
          }
          if (hsItems) {
            const map = new Map<string, NbaDefenseHustleEntry>();
            for (const item of hsItems) {
              const id = String(item.entityId || item.playerId || '');
              if (id) map.set(id, item as unknown as NbaDefenseHustleEntry);
            }
            setHustleCache((prev) => ({ ...prev, [normalizedSeasonToken]: map }));
          }
        } catch {
          if (!cancelled) {
            setAdvancedError(
              'No se pudieron cargar las capas oficiales de Clutch/Hustle en este momento.'
            );
          }
        } finally {
          if (!cancelled) setLoadingAdvancedGroup(null);
        }
      } else if (activeGroup === 'playtypes') {
        if (playtypesCache[normalizedSeasonToken]) return;
        setLoadingAdvancedGroup('playtypes');
        setAdvancedError(null);
        try {
          const ptItems = await loadLayer('playtypes');
          if (cancelled) return;
          const map = new Map<string, NbaPlaytypeEntitySummary>();
          for (const item of ptItems) {
            const id = String(item.entityId || item.playerId || '');
            if (id) map.set(id, item as unknown as NbaPlaytypeEntitySummary);
          }
          setPlaytypesCache((prev) => ({ ...prev, [normalizedSeasonToken]: map }));
        } catch {
          if (!cancelled) {
            setAdvancedError(
              'No se pudo cargar la capa oficial de Playtypes Synergy en este momento.'
            );
          }
        } finally {
          if (!cancelled) setLoadingAdvancedGroup(null);
        }
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [
    effectiveTab,
    activeGroup,
    normalizedSeasonToken,
    clutchCache,
    hustleCache,
    playtypesCache,
  ]);

  const advancedBundle = useMemo<Top10AdvancedBundle>(
    () => ({
      clutchByPlayerId: clutchCache[normalizedSeasonToken] || new Map(),
      hustleByPlayerId: hustleCache[normalizedSeasonToken] || new Map(),
      playtypesByPlayerId: playtypesCache[normalizedSeasonToken] || new Map(),
    }),
    [clutchCache, hustleCache, playtypesCache, normalizedSeasonToken]
  );

  const injuriesIndex = useMemo(
    () => buildInjuriesLookupIndex(injuriesData),
    [injuriesData]
  );

  const visibleGroups = useMemo(() => {
    if (experienceMode === 'simple') {
      return TOP10_GROUP_META.filter(
        (g) => g.id === 'traditional' || g.id === 'shooting' || g.id === 'advanced'
      );
    }
    return TOP10_GROUP_META;
  }, [experienceMode]);

  useEffect(() => {
    if (!visibleGroups.some((g) => g.id === activeGroup)) {
      setActiveGroup('traditional');
    }
  }, [visibleGroups, activeGroup]);

  const groupCategories = useMemo(() => {
    return TOP10_CATEGORIES.filter((c) => c.group === activeGroup);
  }, [activeGroup]);

  const activeCategory: Top10CategoryDef = useMemo(() => {
    const found = groupCategories.find((c) => c.id === selectedCategoryId);
    return found || groupCategories[0] || TOP10_CATEGORIES[0];
  }, [groupCategories, selectedCategoryId]);

  useEffect(() => {
    if (!groupCategories.some((c) => c.id === selectedCategoryId) && groupCategories[0]) {
      setSelectedCategoryId(groupCategories[0].id);
    }
  }, [groupCategories, selectedCategoryId]);

  const minGamesOverride = useMemo(() => {
    if (minGamesRaw === 'auto') return null;
    const n = Number(minGamesRaw);
    return Number.isFinite(n) && n >= 1 ? n : null;
  }, [minGamesRaw]);

  const latestDate = useMemo(
    () => resolveLatestDatasetDate(teams, players),
    [teams, players]
  );

  const activeDateBounds = useMemo(
    () => resolveDateBoundsForRange(timeRange, latestDate),
    [timeRange, latestDate]
  );

  const maxGamesHint = useMemo(() => {
    let maxG = 1;
    for (const p of players) {
      let c = 0;
      for (const g of p.games || []) {
        const d = String(g.date || '').slice(0, 10);
        if (activeDateBounds.dateFrom && d < activeDateBounds.dateFrom) continue;
        if (activeDateBounds.dateTo && d > activeDateBounds.dateTo) continue;
        if (Number(g.minutes || 0) > 0) c += 1;
      }
      if (c > maxG) maxG = c;
    }
    return maxG;
  }, [players, activeDateBounds]);

  const autoMinGamesDisplay = useMemo(
    () => resolveAdaptiveMinGames(timeRange, maxGamesHint, null),
    [timeRange, maxGamesHint]
  );

  const filterParams = useMemo(
    () => ({
      timeRange,
      conference,
      position,
      minGamesOverride,
      onlyWatchlist,
      watchlistIds,
      searchQuery,
    }),
    [
      timeRange,
      conference,
      position,
      minGamesOverride,
      onlyWatchlist,
      watchlistIds,
      searchQuery,
    ]
  );

  const activeLeaderboard = useMemo(() => {
    if (effectiveTab !== 'top10') {
      return {
        category: activeCategory,
        leaders: [],
        eligibleCount: 0,
        minGamesApplied: autoMinGamesDisplay,
        dateFrom: activeDateBounds.dateFrom,
        dateTo: activeDateBounds.dateTo,
        verdictLine: '',
      };
    }
    return buildTop10CategoryLeaderboard(
      activeCategory,
      players,
      teams,
      filterParams,
      advancedBundle,
      10
    );
  }, [
    effectiveTab,
    activeCategory,
    players,
    teams,
    filterParams,
    advancedBundle,
    autoMinGamesDisplay,
    activeDateBounds,
  ]);

  const mosaicBoards = useMemo(() => {
    if (effectiveTab !== 'top10' || layoutMode !== 'mosaic') return [];
    return groupCategories.map((cat) =>
      buildTop10CategoryLeaderboard(cat, players, teams, filterParams, advancedBundle, 5)
    );
  }, [
    effectiveTab,
    layoutMode,
    groupCategories,
    players,
    teams,
    filterParams,
    advancedBundle,
  ]);

  const activeRangeMeta =
    TOP10_TIME_RANGE_META.find((r) => r.id === timeRange) || TOP10_TIME_RANGE_META[0];

  const idealLineups = useMemo(() => {
    if (effectiveTab !== 'quintetos') {
      return {
        timeRange,
        rangeLabel: activeRangeMeta.label,
        dateFrom: activeDateBounds.dateFrom,
        dateTo: activeDateBounds.dateTo,
        minGamesApplied: autoMinGamesDisplay,
        eligiblePlayersCount: 0,
        firstTeam: [],
        secondTeam: [],
        mvp: null,
        topDefender: null,
        topSixthMan: null,
        verdictLine: '',
      };
    }
    return buildIdealLineupsForTimeRange(
      players,
      teams,
      timeRange,
      conference,
      minGamesOverride
    );
  }, [
    effectiveTab,
    players,
    teams,
    timeRange,
    conference,
    minGamesOverride,
    activeRangeMeta.label,
    activeDateBounds,
    autoMinGamesDisplay,
  ]);

  const dateSpanLabel = useMemo(() => {
    if (!activeDateBounds.dateTo) return 'Sin fechas';
    if (!activeDateBounds.dateFrom) {
      return `Hasta ${formatShortDate(activeDateBounds.dateTo)}`;
    }
    return `${formatShortDate(activeDateBounds.dateFrom)} – ${formatShortDate(
      activeDateBounds.dateTo
    )}`;
  }, [activeDateBounds]);

  const conferenceLabel =
    conference === 'east'
      ? 'Conferencia Este'
      : conference === 'west'
      ? 'Conferencia Oeste'
      : 'Toda la NBA';

  const positionLabel =
    position === 'G'
      ? 'Bases / Escoltas'
      : position === 'F'
      ? 'Aleros / Ala-Pívots'
      : position === 'C'
      ? 'Pívots'
      : 'Todas las posiciones';

  const handleExportActivePng = useCallback(async () => {
    if (effectiveTab === 'quintetos') {
      const combinedRows: TableSnapshotRow[] = [
        ...idealLineups.firstTeam.map((m) => ({
          rank: `1º · ${m.slotRole.slice(0, 3).toUpperCase()}`,
          teamAbbr: m.teamAbbr,
          entityName: m.playerName,
          entitySubtext: `${m.teamAbbr} · ${m.slotRole} · ${m.highlightTag}`,
          cells: {
            pts: { text: m.ptsAvg.toFixed(1), tone: 'accent' as const },
            reb_ast: {
              text: `${m.rebAvg.toFixed(1)} / ${m.astAvg.toFixed(1)}`,
              tone: 'neutral' as const,
            },
            ts: { text: `${m.tsPct.toFixed(1)}%`, tone: 'positive' as const },
            gmsc: { text: m.gmScAvg.toFixed(1), tone: 'accent' as const },
            rec: {
              text: `${m.wins}-${m.losses}`,
              subtext: `${m.plusMinusAvg >= 0 ? '+' : ''}${m.plusMinusAvg.toFixed(1)} +/-`,
              tone: m.wins >= m.losses ? ('positive' as const) : ('muted' as const),
            },
          },
        })),
        ...idealLineups.secondTeam.map((m) => ({
          rank: `2º · ${m.slotRole.slice(0, 3).toUpperCase()}`,
          teamAbbr: m.teamAbbr,
          entityName: m.playerName,
          entitySubtext: `${m.teamAbbr} · ${m.slotRole} · 2º Quinteto`,
          cells: {
            pts: { text: m.ptsAvg.toFixed(1), tone: 'neutral' as const },
            reb_ast: {
              text: `${m.rebAvg.toFixed(1)} / ${m.astAvg.toFixed(1)}`,
              tone: 'neutral' as const,
            },
            ts: { text: `${m.tsPct.toFixed(1)}%`, tone: 'neutral' as const },
            gmsc: { text: m.gmScAvg.toFixed(1), tone: 'sky' as const },
            rec: {
              text: `${m.wins}-${m.losses}`,
              subtext: `${m.plusMinusAvg >= 0 ? '+' : ''}${m.plusMinusAvg.toFixed(1)} +/-`,
              tone: m.wins >= m.losses ? ('positive' as const) : ('muted' as const),
            },
          },
        })),
      ];

      return buildTableSnapshotBlob({
        filename: sanitizeExportFilename(
          `radarnba-quintetos-${timeRange}-${conference}`
        ),
        categoryTag: `Quintetos Ideales · ${activeRangeMeta.shortLabel}`,
        title: `${activeRangeMeta.quintetoTitle}`,
        subtitle: `${conferenceLabel} · ${dateSpanLabel} · Mín. ${idealLineups.minGamesApplied} PJ`,
        entityColumnLabel: 'Jugador y Rol',
        entityColumnWeight: 2.3,
        showRank: true,
        kpis: [
          {
            label: 'MVP del Tramo',
            value: idealLineups.mvp ? idealLineups.mvp.playerName : '—',
            sublabel: idealLineups.mvp
              ? `${idealLineups.mvp.ptsAvg.toFixed(1)}P · ${idealLineups.mvp.gmScAvg.toFixed(1)} GmSc`
              : '',
            tone: 'accent',
          },
          {
            label: 'Mejor Defensor',
            value: idealLineups.topDefender
              ? idealLineups.topDefender.playerName
              : '—',
            sublabel: idealLineups.topDefender?.highlightTag || '',
            tone: 'sky',
          },
          {
            label: '6º Hombre',
            value: idealLineups.topSixthMan
              ? idealLineups.topSixthMan.playerName
              : '—',
            sublabel: idealLineups.topSixthMan
              ? `${idealLineups.topSixthMan.ptsAvg.toFixed(1)} PTS · ${idealLineups.topSixthMan.highlightTag}`
              : '',
            tone: 'positive',
          },
        ],
        columns: [
          { key: 'pts', label: 'PTS', align: 'right', widthWeight: 0.75 },
          { key: 'reb_ast', label: 'REB / AST', align: 'right', widthWeight: 1.0 },
          { key: 'ts', label: 'TS%', align: 'right', widthWeight: 0.8 },
          { key: 'gmsc', label: 'GmSc', align: 'right', widthWeight: 0.8 },
          { key: 'rec', label: 'W-L / +/-', align: 'right', widthWeight: 1.0 },
        ],
        rows: combinedRows,
        editorialVerdict: idealLineups.verdictLine,
        editorialVerdictTone: 'accent',
      });
    }

    if (layoutMode === 'mosaic') {
      const overviewRows: TableSnapshotRow[] = mosaicBoards
        .filter((b) => b.leaders.length > 0)
        .map((b, idx) => {
          const top1 = b.leaders[0];
          const top2 = b.leaders[1];
          const top3 = b.leaders[2];
          return {
            rank: idx + 1,
            teamAbbr: top1.teamAbbr,
            entityName: `${b.category.shortLabel} · ${top1.playerName}`,
            entitySubtext: `${b.category.label} · ${top1.teamAbbr} (${top1.gp} PJ)`,
            cells: {
              first: {
                text: top1.valueDisplay,
                subtext: top1.secondaryDisplay,
                tone: 'accent' as const,
              },
              second: {
                text: top2 ? `${top2.playerName} (${top2.valueDisplay})` : '—',
                subtext: top2 ? top2.teamAbbr : '',
                tone: 'neutral' as const,
              },
              third: {
                text: top3 ? `${top3.playerName} (${top3.valueDisplay})` : '—',
                subtext: top3 ? top3.teamAbbr : '',
                tone: 'muted' as const,
              },
            },
          };
        });

      const grpLabel =
        TOP10_GROUP_META.find((g) => g.id === activeGroup)?.label || 'Líderes';

      return buildTableSnapshotBlob({
        filename: sanitizeExportFilename(
          `radarnba-lideres-${activeGroup}-${timeRange}`
        ),
        categoryTag: `Resumen Líderes · ${grpLabel}`,
        title: `Podios NBA — ${grpLabel}`,
        subtitle: `${activeRangeMeta.label} · ${conferenceLabel} · ${positionLabel} · ${dateSpanLabel}`,
        entityColumnLabel: 'Categoría y Líder #1',
        entityColumnWeight: 2.2,
        showRank: true,
        columns: [
          { key: 'first', label: 'Marca #1', align: 'right', widthWeight: 1.0 },
          { key: 'second', label: '#2', align: 'left', widthWeight: 1.35 },
          { key: 'third', label: '#3', align: 'left', widthWeight: 1.35 },
        ],
        rows: overviewRows,
        editorialVerdict: `Radiografía instantánea de los líderes #1 a #3 en ${grpLabel} (${activeRangeMeta.shortLabel}, ${conferenceLabel}).`,
        editorialVerdictTone: 'accent',
      });
    }

    // Single Top 10 Category Table PNG
    const top10Rows: TableSnapshotRow[] = activeLeaderboard.leaders.map((row) => ({
      rank: row.rank,
      teamAbbr: row.teamAbbr,
      entityName: row.playerName,
      entitySubtext: `${row.teamAbbr} · ${row.position} · ${row.conference}`,
      cells: {
        metric: {
          text: row.valueDisplay,
          subtext: row.rank === 1 ? 'Líder' : `${row.gapToFirst > 0 ? '+' : ''}${row.gapToFirst}`,
          tone: row.rank === 1 ? ('accent' as const) : ('neutral' as const),
        },
        secondary: { text: row.secondaryDisplay, tone: 'sky' as const },
        slash: {
          text: `${row.ptsAvg.toFixed(1)} / ${row.rebAvg.toFixed(1)} / ${row.astAvg.toFixed(1)}`,
          tone: 'neutral' as const,
        },
        sample: {
          text: `${row.gp} PJ`,
          subtext: `${row.minAvg.toFixed(1)} min`,
          tone: 'muted' as const,
        },
        record: { text: row.recordDisplay, tone: 'neutral' as const },
      },
    }));

    const effRangeLabel = activeCategory.supportsTimeRange
      ? activeRangeMeta.label
      : 'Temporada oficial NBA.com';

    return buildTableSnapshotBlob({
      filename: sanitizeExportFilename(
        `radarnba-top10-${activeCategory.id}-${timeRange}`
      ),
      categoryTag: `Top 10 NBA · ${activeCategory.shortLabel}`,
      title: `Top 10 NBA — ${activeCategory.label}`,
      subtitle: `${effRangeLabel} · ${conferenceLabel} · ${positionLabel} · Mín. ${activeLeaderboard.minGamesApplied} PJ (${activeCategory.qualifierHint})`,
      entityColumnLabel: 'Jugador',
      entityColumnWeight: 2.1,
      showRank: true,
      columns: [
        {
          key: 'metric',
          label: activeCategory.shortLabel,
          align: 'right',
          widthWeight: 0.95,
        },
        {
          key: 'secondary',
          label: activeCategory.secondaryHeader,
          align: 'right',
          widthWeight: 1.25,
        },
        {
          key: 'slash',
          label: 'PTS / REB / AST',
          align: 'right',
          widthWeight: 1.15,
        },
        { key: 'sample', label: 'Muestra', align: 'right', widthWeight: 0.8 },
        { key: 'record', label: 'W-L', align: 'right', widthWeight: 0.65 },
      ],
      rows: top10Rows,
      editorialVerdict: activeLeaderboard.verdictLine,
      editorialVerdictTone: 'accent',
    });
  }, [
    effectiveTab,
    layoutMode,
    idealLineups,
    timeRange,
    conference,
    activeRangeMeta,
    conferenceLabel,
    dateSpanLabel,
    mosaicBoards,
    activeGroup,
    positionLabel,
    activeLeaderboard,
    activeCategory,
  ]);

  const hasActiveNonDefaultFilters =
    conference !== 'all' ||
    position !== 'all' ||
    minGamesRaw !== 'auto' ||
    onlyWatchlist ||
    searchQuery.trim().length > 0;

  const resetFilters = () => {
    setConference('all');
    setPosition('all');
    setMinGamesRaw('auto');
    if (onlyWatchlist) onToggleOnlyWatchlist();
    setSearchQuery('');
  };

  const renderQuintetoCard = (
    member: IdealLineupMember,
    tier: 'first' | 'second'
  ) => {
    const brand = getTeamBrandColors(member.teamAbbr, member.teamId);
    const isWatched = watchlistIds.has(`player:${member.playerId}`);
    const injury = findPlayerInjury(injuriesIndex, member.playerId, member.playerName);
    const isMvpCard =
      tier === 'first' && idealLineups.mvp?.playerId === member.playerId;

    return (
      <article
        key={`${tier}-${member.playerId}`}
        onClick={() => onInspectEntity('player', member.playerId)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onInspectEntity('player', member.playerId);
          }
        }}
        className={`relative bg-[#131C2E] border rounded-lg overflow-hidden cursor-pointer transition-colors hover:border-orange-500/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400/60 flex flex-col justify-between ${
          isMvpCard ? 'border-orange-500/50' : 'border-[#1E293B]'
        }`}
      >
        {/* Subtle 2px franchise color top accent */}
        <div
          className="h-[2px] w-full"
          style={{
            background: `linear-gradient(90deg, ${brand.primary}, ${brand.secondary})`,
          }}
        />

        <div className="p-3.5 space-y-3 flex-1 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 mb-2">
              <span className="font-mono tabular-nums font-semibold text-slate-300 truncate">
                0{member.slotIndex} · {member.slotRole}
              </span>
              <button
                type="button"
                aria-label={`Alternar seguimiento ${member.playerName}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleWatchlist(`player:${member.playerId}`);
                }}
                className="w-7 h-7 -m-1.5 flex items-center justify-center rounded-md text-slate-500 hover:text-orange-400 shrink-0"
              >
                <Star
                  className={`w-3.5 h-3.5 ${
                    isWatched ? 'fill-orange-400 text-orange-400' : ''
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center gap-2.5 min-w-0">
              <PlayerAvatar
                playerId={member.playerId}
                name={member.playerName}
                teamAbbr={member.teamAbbr}
                showTeamBadge
                size="md"
                accentTone={isMvpCard ? 'orange' : 'default'}
              />
              <div className="min-w-0">
                <p
                  title={member.playerName}
                  className="text-sm font-semibold text-slate-100 truncate"
                >
                  {member.playerName}
                </p>
                <p className="text-[11px] text-slate-400 truncate">
                  {member.teamAbbr} · {member.position} · {member.conference}
                </p>
                <p
                  className={`text-[11px] font-medium truncate mt-0.5 ${
                    isMvpCard ? 'text-orange-400' : 'text-sky-300/90'
                  }`}
                >
                  {member.highlightTag}
                </p>
              </div>
            </div>

            {injury && (
              <div className="mt-2">
                <InjuryStatusBadge injury={injury} compact />
              </div>
            )}
          </div>

          <div className="pt-2.5 border-t border-[#1E293B] space-y-1.5 font-mono tabular-nums">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-bold text-slate-100">
                {member.ptsAvg.toFixed(1)}P · {member.rebAvg.toFixed(1)}R ·{' '}
                {member.astAvg.toFixed(1)}A
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
              <span>{member.tsPct.toFixed(1)}% TS</span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-orange-300 font-semibold">
                {member.gmScAvg.toFixed(1)} GmSc
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span
                className={
                  member.plusMinusAvg >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }
              >
                {member.plusMinusAvg >= 0 ? '+' : ''}
                {member.plusMinusAvg.toFixed(1)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 pt-1">
              <span>
                {member.gp} PJ · {member.wins}-{member.losses} ({member.winPct.toFixed(0)}%)
              </span>
              <span className="font-sans text-orange-400/90 font-medium">
                Ficha →
              </span>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Optional Mode Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            {embeddedMode === 'quintetos' ? (
              <Crown className="w-5 h-5 text-orange-400 shrink-0" />
            ) : (
              <ListOrdered className="w-5 h-5 text-orange-400 shrink-0" />
            )}
            <h1 className="text-xl sm:text-2xl font-bold text-slate-100 tracking-tight text-balance">
              {embeddedMode === 'top10'
                ? 'Top 10 Temporada — Líderes NBA'
                : embeddedMode === 'quintetos'
                ? 'Quintetos Ideales por Tramo'
                : 'Central de Top 10 y Quintetos Ideales'}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
            <span>
              {embeddedMode === 'quintetos'
                ? '1er y 2º Quinteto (2G · 2F · 1C) + MVP, Defensor y 6º Hombre'
                : `${TOP10_CATEGORIES.length} categorías estadísticas`}
            </span>
            <span aria-hidden="true">·</span>
            <span>{activeRangeMeta.label}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{dateSpanLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{conferenceLabel}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!embeddedMode && (
            <div className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg">
              <button
                type="button"
                onClick={() => setPrimaryTab('top10')}
                className={`min-h-[34px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  effectiveTab === 'top10'
                    ? 'bg-orange-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <ListOrdered className="w-3.5 h-3.5 shrink-0" />
                <span>Top 10 Estadísticas</span>
              </button>
              <button
                type="button"
                onClick={() => setPrimaryTab('quintetos')}
                className={`min-h-[34px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  effectiveTab === 'quintetos'
                    ? 'bg-orange-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Crown className="w-3.5 h-3.5 shrink-0" />
                <span>Quintetos por Tramo</span>
              </button>
            </div>
          )}

          <ExportImageButton
            onBuildImage={handleExportActivePng}
            label="Exportar PNG"
            disabled={
              effectiveTab === 'quintetos'
                ? idealLineups.firstTeam.length === 0
                : layoutMode === 'table'
                ? activeLeaderboard.leaders.length === 0
                : mosaicBoards.every((b) => b.leaders.length === 0)
            }
          />
        </div>
      </div>

      {/* Global Filter Bar */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Temporal Window Segmented Control */}
          <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar">
            {TOP10_TIME_RANGE_META.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setTimeRange(r.id)}
                className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  timeRange === r.id
                    ? 'bg-orange-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {r.shortLabel}
              </button>
            ))}
          </div>

          {/* Conference + Position + Min Games */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
              {(
                [
                  { id: 'all', label: 'NBA' },
                  { id: 'east', label: 'Este' },
                  { id: 'west', label: 'Oeste' },
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setConference(c.id)}
                  className={`min-h-[30px] px-2.5 py-0.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    conference === c.id
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            {effectiveTab === 'top10' && (
              <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
                {(
                  [
                    { id: 'all', label: 'Todas pos.' },
                    { id: 'G', label: 'G' },
                    { id: 'F', label: 'F' },
                    { id: 'C', label: 'C' },
                  ] as const
                ).map((pos) => (
                  <button
                    key={pos.id}
                    type="button"
                    onClick={() => setPosition(pos.id)}
                    className={`min-h-[30px] px-2 py-0.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      position === pos.id
                        ? 'bg-orange-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
            )}

            <select
              aria-label="Mínimo de partidos disputados"
              value={minGamesRaw}
              onChange={(e) => setMinGamesRaw(e.target.value)}
              className="min-h-[36px] px-2.5 py-1 bg-[#0B1120] border border-[#1E293B] rounded-lg text-xs text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500/60"
            >
              {MIN_GAMES_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.value === 'auto'
                    ? `Mín. PJ: Auto (≥${autoMinGamesDisplay})`
                    : opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Second Utility Row (Top 10 search/watchlist/view toggle + full census prompt) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1E293B]/80">
          <div className="flex flex-wrap items-center gap-2">
            {effectiveTab === 'top10' && (
              <>
                <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setLayoutMode('table')}
                    className={`min-h-[30px] px-2.5 py-0.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                      layoutMode === 'table'
                        ? 'bg-[#1E293B] text-white font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <ListOrdered className="w-3.5 h-3.5 shrink-0" />
                    <span>Tabla Top 10</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayoutMode('mosaic')}
                    className={`min-h-[30px] px-2.5 py-0.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                      layoutMode === 'mosaic'
                        ? 'bg-[#1E293B] text-white font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                    <span>Mosaico Rápido</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onToggleOnlyWatchlist}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    onlyWatchlist
                      ? 'bg-orange-500/15 border-orange-500/40 text-orange-300'
                      : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:text-white'
                  }`}
                >
                  <Star
                    className={`w-3.5 h-3.5 shrink-0 ${
                      onlyWatchlist ? 'fill-orange-400 text-orange-400' : ''
                    }`}
                  />
                  <span>Favoritos</span>
                </button>
              </>
            )}

            {!allPlayersLoaded && onLoadAllPlayers && (
              <button
                type="button"
                disabled={loadingAllPlayers}
                onClick={onLoadAllPlayers}
                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/15 text-xs font-medium text-sky-300 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {loadingAllPlayers ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Users className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {loadingAllPlayers
                    ? 'Cargando censo NBA...'
                    : `Cargar censo completo (${totalLeaguePlayersAvailable || '500+'} jug.)`}
                </span>
              </button>
            )}

            {hasActiveNonDefaultFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="min-h-[32px] px-2 py-1 text-xs font-medium text-slate-400 hover:text-orange-300 inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
              >
                <X className="w-3.5 h-3.5 shrink-0" />
                <span>Limpiar filtros</span>
              </button>
            )}
          </div>

          {effectiveTab === 'top10' && (
            <div className="relative flex-1 min-w-[200px] sm:max-w-[260px]">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrar jugador o equipo..."
                className="w-full min-h-[34px] pl-8 pr-3 py-1 bg-[#0B1120] border border-[#1E293B] rounded-lg text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500/60"
              />
            </div>
          )}
        </div>
      </div>

      {/* PRIMARY TAB 1: TOP 10 ESTADÍSTICAS */}
      {effectiveTab === 'top10' && (
        <div className="space-y-4">
          {/* Category Group Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {visibleGroups.map((grp) => {
              const count = TOP10_CATEGORIES.filter((c) => c.group === grp.id).length;
              const isActive = activeGroup === grp.id;
              return (
                <button
                  key={grp.id}
                  type="button"
                  onClick={() => setActiveGroup(grp.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-[#131C2E] border-orange-500/50 text-orange-300 font-semibold'
                      : 'bg-[#0B1120] border-[#1E293B] text-slate-400 hover:text-slate-200 hover:border-[#283548]'
                  }`}
                >
                  <span>{grp.label}</span>
                  <span className="font-mono tabular-nums text-[11px] opacity-75">
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>

          {advancedError && (
            <div className="bg-rose-500/10 border border-rose-500/30 rounded-lg px-3.5 py-2.5 text-xs text-rose-300">
              {advancedError}
            </div>
          )}

          {/* Sub-mode A: Focused Top 10 Table */}
          {layoutMode === 'table' && (
            <div className="space-y-4">
              {/* Category Selector Buttons inside Active Group */}
              <div className="flex flex-wrap items-center gap-1.5">
                {groupCategories.map((cat) => {
                  const selected = activeCategory.id === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategoryId(cat.id)}
                      className={`min-h-[34px] px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        selected
                          ? 'bg-orange-500 border-orange-500 text-slate-950 font-semibold'
                          : 'bg-[#131C2E] border-[#1E293B] text-slate-300 hover:text-white hover:border-[#283548]'
                      }`}
                    >
                      {cat.shortLabel}
                    </button>
                  );
                })}
              </div>

              {/* Single-Elevation Leaderboard Panel */}
              <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
                {/* Category Header & #1 Leader Strip */}
                <div className="p-4 border-b border-[#1E293B] flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-base font-bold text-slate-100">
                        Top 10 · {activeCategory.label}
                      </h2>
                      {loadingAdvancedGroup === activeGroup && (
                        <Loader2 className="w-4 h-4 text-orange-400 animate-spin shrink-0" />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                      <span>{activeCategory.description}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-slate-300">
                        {activeCategory.qualifierHint}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {activeLeaderboard.eligibleCount} elegibles (≥
                        {activeLeaderboard.minGamesApplied} PJ)
                      </span>
                    </div>
                    {!activeCategory.supportsTimeRange && timeRange !== 'season' && (
                      <p className="text-[11px] text-amber-300/90 pt-0.5">
                        Nota: esta métrica oficial de NBA.com corresponde siempre a la temporada completa (sin desglose diario).
                      </p>
                    )}
                  </div>

                  {activeLeaderboard.leaders[0] && (
                    <button
                      type="button"
                      onClick={() =>
                        onInspectEntity(
                          'player',
                          activeLeaderboard.leaders[0].playerId
                        )
                      }
                      onMouseEnter={(e) =>
                        showPreview(
                          {
                            type: 'player',
                            id: activeLeaderboard.leaders[0].playerId,
                            name: activeLeaderboard.leaders[0].playerName,
                            abbr: activeLeaderboard.leaders[0].teamAbbr,
                          },
                          e.currentTarget
                        )
                      }
                      onMouseLeave={hidePreview}
                      className="flex items-center gap-3 px-3 py-2 bg-[#0B1120] border border-[#1E293B] hover:border-orange-500/40 rounded-lg text-left transition-colors shrink-0"
                    >
                      <PlayerAvatar
                        playerId={activeLeaderboard.leaders[0].playerId}
                        name={activeLeaderboard.leaders[0].playerName}
                        teamAbbr={activeLeaderboard.leaders[0].teamAbbr}
                        showTeamBadge
                        size="md"
                        accentTone="orange"
                      />
                      <div className="min-w-0">
                        <p className="text-[11px] text-orange-400 font-medium">
                          #1 Líder NBA
                        </p>
                        <p className="text-sm font-semibold text-slate-100 truncate max-w-[170px]">
                          {activeLeaderboard.leaders[0].playerName}
                        </p>
                        <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                          {activeLeaderboard.leaders[0].teamAbbr} ·{' '}
                          {activeLeaderboard.leaders[0].secondaryDisplay}
                        </p>
                      </div>
                      <div className="pl-2 border-l border-[#1E293B] text-right font-mono tabular-nums">
                        <p className="text-lg font-bold text-orange-400 leading-none">
                          {activeLeaderboard.leaders[0].valueDisplay}
                        </p>
                        <p className="text-[10px] text-slate-500 mt-1">
                          {activeCategory.shortLabel}
                        </p>
                      </div>
                    </button>
                  )}
                </div>

                {/* Loading Skeleton for Official NBA.com Layers */}
                {loadingAdvancedGroup === activeGroup &&
                activeLeaderboard.leaders.length === 0 ? (
                  <div className="divide-y divide-[#1E293B]">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div
                        key={i}
                        className="h-12 px-4 flex items-center justify-between gap-4 animate-pulse"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-5 h-4 bg-[#1E293B] rounded" />
                          <div className="w-8 h-8 rounded-full bg-[#1E293B]" />
                          <div className="w-40 h-4 bg-[#1E293B] rounded" />
                        </div>
                        <div className="w-24 h-4 bg-[#1E293B] rounded" />
                      </div>
                    ))}
                  </div>
                ) : activeLeaderboard.leaders.length === 0 ? (
                  <div className="p-8 text-center space-y-2.5">
                    <p className="text-sm font-medium text-slate-200">
                      No hay jugadores cualificados para {activeCategory.label} con estos filtros.
                    </p>
                    <p className="text-xs text-slate-400">
                      Prueba a reducir el mínimo de partidos o restablecer los filtros de conferencia/posición.
                    </p>
                    {hasActiveNonDefaultFilters && (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="px-3.5 py-1.5 text-xs font-semibold bg-orange-500 text-slate-950 rounded-lg hover:bg-orange-400 transition-colors"
                      >
                        Restablecer filtros
                      </button>
                    )}
                  </div>
                ) : (
                  <StickyTableScrollContainer>
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#1E293B] bg-[#0B1120]/70 text-[11px] text-slate-400 font-medium">
                          <th className="py-2.5 pl-4 pr-2 w-10">#</th>
                          <th className="py-2.5 px-2 sticky-col-first">Jugador</th>
                          <th className="py-2.5 px-3 text-right w-40">
                            {activeCategory.shortLabel}
                          </th>
                          <th className="py-2.5 px-3 text-right hidden sm:table-cell">
                            {activeCategory.secondaryHeader}
                          </th>
                          <th className="py-2.5 px-3 text-right hidden md:table-cell">
                            PTS / REB / AST
                          </th>
                          <th className="py-2.5 px-3 text-right hidden lg:table-cell">
                            PJ · MIN
                          </th>
                          <th className="py-2.5 px-3 text-right hidden lg:table-cell">
                            W-L
                          </th>
                          <th className="py-2.5 pl-2 pr-4 w-10 text-right">
                            <span className="sr-only">Favorito</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E293B]/80">
                        {activeLeaderboard.leaders.map((row) => {
                          const watched = watchlistIds.has(`player:${row.playerId}`);
                          const injury = findPlayerInjury(
                            injuriesIndex,
                            row.playerId,
                            row.playerName
                          );
                          return (
                            <tr
                              key={row.playerId}
                              onClick={() => onInspectEntity('player', row.playerId)}
                              className="hover:bg-[#182338]/70 transition-colors cursor-pointer group"
                            >
                              <td className="py-2.5 pl-4 pr-2 font-mono tabular-nums text-xs">
                                <span
                                  className={
                                    row.rank === 1
                                      ? 'font-bold text-orange-400'
                                      : row.rank <= 3
                                      ? 'font-semibold text-slate-200'
                                      : 'text-slate-500'
                                  }
                                >
                                  {row.rank}
                                </span>
                              </td>
                              <td
                                className="py-2.5 px-2 sticky-col-first"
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
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <PlayerAvatar
                                    playerId={row.playerId}
                                    name={row.playerName}
                                    teamAbbr={row.teamAbbr}
                                    showTeamBadge
                                    size="sm"
                                    accentTone={row.rank === 1 ? 'orange' : 'default'}
                                  />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="text-xs sm:text-sm font-semibold text-slate-100 group-hover:text-orange-300 transition-colors truncate">
                                        {row.playerName}
                                      </span>
                                      {injury && (
                                        <InjuryStatusBadge injury={injury} compact />
                                      )}
                                      <PlayerQuickActions
                                        variant="table"
                                        playerId={row.playerId}
                                        playerName={row.playerName}
                                        teamAbbr={row.teamAbbr}
                                        onOpenInDuel={onOpenInDuel}
                                        onOpenTradeMachine={onOpenTradeMachine}
                                      />
                                    </div>
                                    <p className="text-[11px] text-slate-400 truncate">
                                      {row.teamAbbr} · {row.position} · {row.conference}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                <div className="flex flex-col items-end gap-1">
                                  <div className="flex items-baseline gap-1.5">
                                    <span
                                      className={`text-sm font-bold ${
                                        row.rank === 1
                                          ? 'text-orange-400'
                                          : 'text-slate-100'
                                      }`}
                                    >
                                      {row.valueDisplay}
                                    </span>
                                    {row.rank > 1 && row.gapToFirst !== 0 && (
                                      <span className="text-[10px] text-slate-500">
                                        {row.gapToFirst > 0
                                          ? `+${row.gapToFirst}`
                                          : row.gapToFirst}
                                      </span>
                                    )}
                                  </div>
                                  <div className="w-24 h-1 bg-[#0B1120] rounded-full overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${
                                        row.rank === 1
                                          ? 'bg-orange-400'
                                          : 'bg-sky-400/75'
                                      }`}
                                      style={{ width: `${row.pctOfFirst.toFixed(0)}%` }}
                                    />
                                  </div>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-300 hidden sm:table-cell whitespace-nowrap">
                                {row.secondaryDisplay}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-300 hidden md:table-cell whitespace-nowrap">
                                {row.ptsAvg.toFixed(1)} / {row.rebAvg.toFixed(1)} /{' '}
                                {row.astAvg.toFixed(1)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-400 hidden lg:table-cell whitespace-nowrap">
                                {row.gp} PJ · {row.minAvg.toFixed(1)}m
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-400 hidden lg:table-cell whitespace-nowrap">
                                {row.recordDisplay}
                              </td>
                              <td className="py-2.5 pl-2 pr-4 text-right">
                                <button
                                  type="button"
                                  aria-label={`Alternar favorito ${row.playerName}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleWatchlist(`player:${row.playerId}`);
                                  }}
                                  className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-orange-400 transition-colors"
                                >
                                  <Star
                                    className={`w-3.5 h-3.5 ${
                                      watched ? 'fill-orange-400 text-orange-400' : ''
                                    }`}
                                  />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </StickyTableScrollContainer>
                )}

                {/* Quiet Verdict Strip */}
                <div className="px-4 py-2.5 border-t border-[#1E293B] bg-[#0B1120]/50 text-xs text-slate-400">
                  {activeLeaderboard.verdictLine}
                </div>
              </div>
            </div>
          )}

          {/* Sub-mode B: Quick-Scan Mosaic (Top 5 per Category in Active Group) */}
          {layoutMode === 'mosaic' && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {mosaicBoards.map((board) => (
                <article
                  key={board.category.id}
                  className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="px-4 py-3 border-b border-[#1E293B] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-100 truncate">
                          {board.category.label}
                        </h3>
                        <p className="text-[11px] text-slate-400 truncate">
                          {board.category.qualifierHint} · ≥{board.minGamesApplied} PJ
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCategoryId(board.category.id);
                          setLayoutMode('table');
                        }}
                        className="text-xs font-medium text-orange-400 hover:text-orange-300 whitespace-nowrap shrink-0"
                      >
                        Top 10 →
                      </button>
                    </div>

                    {board.leaders.length === 0 ? (
                      <div className="p-5 text-center text-xs text-slate-500">
                        {loadingAdvancedGroup === activeGroup
                          ? 'Cargando datos oficiales...'
                          : 'Sin jugadores cualificados.'}
                      </div>
                    ) : (
                      <div className="divide-y divide-[#1E293B]/70">
                        {board.leaders.map((row) => (
                          <button
                            key={row.playerId}
                            type="button"
                            onClick={() => onInspectEntity('player', row.playerId)}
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
                            className="w-full px-4 py-2 flex items-center justify-between gap-2.5 hover:bg-[#182338]/70 transition-colors text-left"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`w-4 text-xs font-mono tabular-nums shrink-0 ${
                                  row.rank === 1
                                    ? 'font-bold text-orange-400'
                                    : 'text-slate-500'
                                }`}
                              >
                                {row.rank}
                              </span>
                              <PlayerAvatar
                                playerId={row.playerId}
                                name={row.playerName}
                                teamAbbr={row.teamAbbr}
                                size="xs"
                                accentTone={row.rank === 1 ? 'orange' : 'default'}
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-medium text-slate-100 truncate">
                                  {row.playerName}
                                </p>
                                <p className="text-[10px] text-slate-400 truncate">
                                  {row.teamAbbr} · {row.gp} PJ
                                </p>
                              </div>
                            </div>
                            <span
                              className={`text-xs font-mono tabular-nums font-bold shrink-0 ${
                                row.rank === 1 ? 'text-orange-400' : 'text-slate-200'
                              }`}
                            >
                              {row.valueDisplay}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PRIMARY TAB 2: QUINTETOS IDEALES POR TRAMO */}
      {effectiveTab === 'quintetos' && (
        <div className="space-y-5">
          {/* Top Honors Strip: MVP · Mejor Defensor · 6º Hombre del Tramo */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {[
              {
                key: 'mvp',
                label: `MVP · ${activeRangeMeta.shortLabel}`,
                icon: Crown,
                iconClass: 'text-orange-400',
                member: idealLineups.mvp,
                statLine: (m: IdealLineupMember) =>
                  `${m.ptsAvg.toFixed(1)}P · ${m.rebAvg.toFixed(1)}R · ${m.astAvg.toFixed(1)}A · ${m.gmScAvg.toFixed(1)} GmSc`,
                subLine: (m: IdealLineupMember) =>
                  `${m.tsPct.toFixed(1)}% TS · ${m.wins}-${m.losses} (${m.gp} PJ)`,
              },
              {
                key: 'def',
                label: `Mejor Defensor · ${activeRangeMeta.shortLabel}`,
                icon: Shield,
                iconClass: 'text-sky-400',
                member: idealLineups.topDefender,
                statLine: (m: IdealLineupMember) =>
                  `${m.stlAvg.toFixed(1)} ROB · ${m.blkAvg.toFixed(1)} TAP (${(
                    m.stlAvg + m.blkAvg
                  ).toFixed(1)} STK/p)`,
                subLine: (m: IdealLineupMember) =>
                  `${m.rebAvg.toFixed(1)} REB · ${m.plusMinusAvg >= 0 ? '+' : ''}${m.plusMinusAvg.toFixed(1)} +/- · ${m.gp} PJ`,
              },
              {
                key: 'sixth',
                label: `Mejor 6º Hombre · ${activeRangeMeta.shortLabel}`,
                icon: Award,
                iconClass: 'text-emerald-400',
                member: idealLineups.topSixthMan,
                statLine: (m: IdealLineupMember) =>
                  `${m.ptsAvg.toFixed(1)}P · ${m.rebAvg.toFixed(1)}R · ${m.astAvg.toFixed(1)}A`,
                subLine: (m: IdealLineupMember) =>
                  `${m.highlightTag} · ${m.tsPct.toFixed(1)}% TS · ${m.gmScAvg.toFixed(1)} GmSc`,
              },
            ].map((card) => {
              const Icon = card.icon;
              const m = card.member;
              return (
                <div
                  key={card.key}
                  onClick={() => m && onInspectEntity('player', m.playerId)}
                  role={m ? 'button' : undefined}
                  tabIndex={m ? 0 : undefined}
                  onKeyDown={(e) => {
                    if (m && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      onInspectEntity('player', m.playerId);
                    }
                  }}
                  className={`bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-2.5 transition-colors ${
                    m
                      ? 'cursor-pointer hover:border-orange-500/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400/60'
                      : 'opacity-70'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${card.iconClass}`} />
                    <span className="truncate">{card.label}</span>
                  </div>
                  {m ? (
                    <div className="flex items-center gap-3 min-w-0">
                      <PlayerAvatar
                        playerId={m.playerId}
                        name={m.playerName}
                        teamAbbr={m.teamAbbr}
                        showTeamBadge
                        size="md"
                        accentTone={card.key === 'mvp' ? 'orange' : 'default'}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-100 truncate">
                          {m.playerName}
                        </p>
                        <p className="text-xs font-mono tabular-nums text-slate-200 truncate">
                          {card.statLine(m)}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-400 truncate">
                          {m.teamAbbr} · {card.subLine(m)}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Sin muestra suficiente en este tramo.
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* 1er Quinteto Ideal */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="space-y-0.5">
                <h2 className="text-base font-bold text-slate-100">
                  01. Primer Quinteto Ideal — {activeRangeMeta.shortLabel}
                </h2>
                <p className="text-xs text-slate-400">
                  2 Bases/Escoltas · 2 Aleros/Ala-Pívots · 1 Pívot · {conferenceLabel} · Mín.{' '}
                  {idealLineups.minGamesApplied} PJ (≥18 MIN/p)
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {idealLineups.eligiblePlayersCount} jugadores evaluados
              </span>
            </div>

            {idealLineups.firstTeam.length === 0 ? (
              <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-8 text-center text-sm text-slate-400">
                No hay suficientes jugadores con mínimo de partidos en este tramo.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {idealLineups.firstTeam.map((m) => renderQuintetoCard(m, 'first'))}
              </div>
            )}
          </section>

          {/* 2º Quinteto Ideal */}
          {idealLineups.secondTeam.length > 0 && (
            <section className="space-y-3">
              <div className="space-y-0.5">
                <h2 className="text-base font-bold text-slate-100">
                  02. Segundo Quinteto Ideal — {activeRangeMeta.shortLabel}
                </h2>
                <p className="text-xs text-slate-400">
                  Siguientes 5 mejores impactos por posición del tramo seleccionado
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {idealLineups.secondTeam.map((m) => renderQuintetoCard(m, 'second'))}
              </div>
            </section>
          )}

          {/* Deterministic Verdict & Formula Note */}
          <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg px-4 py-3 space-y-1">
            <p className="text-xs font-medium text-slate-200">
              {idealLineups.verdictLine}
            </p>
            <p className="text-[11px] text-slate-400">
              Criterio determinista: combina Game Score medio, True Shooting ajustado por volumen, impacto +/- en pista, balance de victorias del equipo en los partidos jugados por el jugador y contribución defensiva (robos + tapones), respetando una estructura táctica equilibrada (2G · 2F · 1C).
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
