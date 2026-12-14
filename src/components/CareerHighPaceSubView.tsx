import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Flame,
  RefreshCw,
  Search,
  Star,
  Target,
  TrendingUp,
  UserCheck,
} from 'lucide-react';
import {
  CAREER_PACE_AVG_METRICS,
  CAREER_PACE_GAME_METRICS,
  formatCareerPaceValue,
  type CareerHighPaceConfig,
  type CareerHighPaceResponse,
  type CareerPaceAvgItem,
  type CareerPaceAvgMetricKey,
  type CareerPacePlayerEntry,
  type CareerPaceSingleGameItem,
  type CareerPaceSingleGameMetricKey,
} from '../utils/careerHighPaceConfig';
import {
  fetchCareerHighPaceCached,
  getCachedCareerHighPace,
} from '../utils/careerHighPaceClient';
import { formatShortDate, normalizeSearchText } from '../utils/analytics';
import { STICKY_THEAD_CLASS, sortRows, useTableSort } from '../utils/tableSort';
import { SortableTh } from './MetricUiHelpers';
import { PlayerAvatar, TeamLogo } from './NbaVisuals';
import { ExportImageButton } from './ExportImageButton';
import { buildTableSnapshotBlob } from '../utils/exportImageCard';
import type { InjuriesRotationPayload } from '../types/nba';
import { buildInjuriesLookupIndex, findPlayerInjury } from '../utils/injuriesClient';
import { InjuryStatusBadge } from './InjuryStatusBadge';

type PaceRecordType = 'averages' | 'single_game';
type PaceStatusFilter = 'all' | 'beating' | 'near';

interface CareerHighPaceSubViewProps {
  careerPaceConfig?: CareerHighPaceConfig;
  watchlistIds?: Set<string>;
  onlyWatchlist?: boolean;
  onToggleOnlyWatchlist?: () => void;
  injuriesData?: InjuriesRotationPayload | null;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
}

const AVG_SPEC_MAP = new Map(CAREER_PACE_AVG_METRICS.map((m) => [m.key, m]));
const GAME_SPEC_MAP = new Map(CAREER_PACE_GAME_METRICS.map((m) => [m.key, m]));

function isBeatingStatus(status: 'beating' | 'tied' | 'near'): boolean {
  return status === 'beating' || status === 'tied';
}

function formatStatusLabel(status: 'beating' | 'tied' | 'near', isGame = false): string {
  if (status === 'beating') return isGame ? 'Nuevo récord' : 'Superando';
  if (status === 'tied') return 'Igualando';
  return 'A las puertas';
}

interface AvgTableRow {
  id: string;
  entry: CareerPacePlayerEntry;
  focusItem: CareerPaceAvgItem;
  matchingItems: CareerPaceAvgItem[];
  beatingCount: number;
  nearCount: number;
  sortName: string;
  sortSeasons: number;
  sortGp: number;
  sortCurrent: number;
  sortPrev: number;
  sortDelta: number;
  sortDeltaPct: number;
  sortMatchCount: number;
  sortPeakDelta: number;
}

interface GameTableRow {
  id: string;
  entry: CareerPacePlayerEntry;
  item: CareerPaceSingleGameItem;
  sortName: string;
  sortSeasons: number;
  sortCurrent: number;
  sortPrev: number;
  sortDelta: number;
  sortDate: string;
  sortStatusRank: number;
}

export function CareerHighPaceSubView({
  careerPaceConfig,
  watchlistIds,
  onlyWatchlist = false,
  onToggleOnlyWatchlist,
  injuriesData = null,
  onInspectEntity,
}: CareerHighPaceSubViewProps) {
  const [payload, setPayload] = useState<CareerHighPaceResponse | null>(() =>
    getCachedCareerHighPace()
  );
  const [loading, setLoading] = useState<boolean>(() => !getCachedCareerHighPace());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [recordType, setRecordType] = useState<PaceRecordType>('averages');
  const [statusFilter, setStatusFilter] = useState<PaceStatusFilter>('all');
  const [selectedAvgMetric, setSelectedAvgMetric] = useState<'all' | CareerPaceAvgMetricKey>('all');
  const [selectedGameMetric, setSelectedGameMetric] = useState<'all' | CareerPaceSingleGameMetricKey>('all');
  const [includeRookies, setIncludeRookies] = useState<boolean>(false);
  const [localOnlyWatchlist, setLocalOnlyWatchlist] = useState<boolean>(onlyWatchlist);
  const [query, setQuery] = useState<string>('');

  const avgSort = useTableSort<
    | 'sortName'
    | 'sortSeasons'
    | 'sortGp'
    | 'sortCurrent'
    | 'sortPrev'
    | 'sortDelta'
    | 'sortDeltaPct'
    | 'sortMatchCount'
    | 'sortPeakDelta'
  >('sortMatchCount', false, ['sortName']);
  const gameSort = useTableSort<
    | 'sortName'
    | 'sortSeasons'
    | 'sortCurrent'
    | 'sortPrev'
    | 'sortDelta'
    | 'sortDate'
    | 'sortStatusRank'
  >('sortDate', false, ['sortName']);

  const configRevision = careerPaceConfig?.updatedAt ?? 0;

  const loadData = useCallback(async (force = false) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchCareerHighPaceCached(force);
      setPayload(data);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo cargar el radar de ritmo de Career High.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const cached = getCachedCareerHighPace();
    const needsFresh =
      !cached || (configRevision > 0 && cached.config.updatedAt !== configRevision);
    if (cached && !needsFresh) {
      setPayload(cached);
      setLoading(false);
      return;
    }
    void loadData(needsFresh && Boolean(cached));
  }, [configRevision, loadData]);

  useEffect(() => {
    setLocalOnlyWatchlist(onlyWatchlist);
  }, [onlyWatchlist]);

  const injuriesIndex = useMemo(
    () => buildInjuriesLookupIndex(injuriesData),
    [injuriesData]
  );

  const normQuery = useMemo(() => normalizeSearchText(query), [query]);

  const effectiveConfig = payload?.config ?? careerPaceConfig;

  const avgRows = useMemo<AvgTableRow[]>(() => {
    if (!payload) return [];
    const out: AvgTableRow[] = [];

    for (const entry of payload.players) {
      if (!includeRookies && entry.isRookie) continue;
      if (localOnlyWatchlist && watchlistIds && !watchlistIds.has(`player:${entry.playerId}`)) {
        continue;
      }
      if (normQuery) {
        const hay = normalizeSearchText(`${entry.name} ${entry.teamAbbr} ${entry.position}`);
        if (!hay.includes(normQuery)) continue;
      }

      const matching = entry.avgItems.filter((item) => {
        if (selectedAvgMetric !== 'all' && item.metricKey !== selectedAvgMetric) return false;
        if (statusFilter === 'beating' && !isBeatingStatus(item.status)) return false;
        if (statusFilter === 'near' && item.status !== 'near') return false;
        return true;
      });

      if (matching.length === 0) continue;

      const sortedItems = [...matching].sort((a, b) => {
        const rankA = a.status === 'beating' ? 0 : a.status === 'tied' ? 1 : 2;
        const rankB = b.status === 'beating' ? 0 : b.status === 'tied' ? 1 : 2;
        if (rankA !== rankB) return rankA - rankB;
        return b.deltaPct - a.deltaPct;
      });

      const focusItem = sortedItems[0];
      const beatingCount = matching.filter((i) => isBeatingStatus(i.status)).length;
      const nearCount = matching.filter((i) => i.status === 'near').length;
      const peakDelta =
        entry.peakGmScPg != null
          ? Math.round((entry.currentGmScPg - entry.peakGmScPg) * 10) / 10
          : -999;

      out.push({
        id: `${entry.playerId}-${focusItem.metricKey}`,
        entry,
        focusItem,
        matchingItems: sortedItems,
        beatingCount,
        nearCount,
        sortName: entry.name,
        sortSeasons: entry.seasonsPlayed,
        sortGp: entry.currentGp,
        sortCurrent: focusItem.currentValue,
        sortPrev: focusItem.prevBestValue,
        sortDelta: focusItem.delta,
        sortDeltaPct: focusItem.deltaPct,
        sortMatchCount: beatingCount * 100 + nearCount * 10 + Math.min(9.9, entry.currentPtsPg / 5),
        sortPeakDelta: peakDelta,
      });
    }

    const activeKey = avgSort.sortKey ?? 'sortMatchCount';
    return sortRows(out, (r) => r[activeKey], avgSort.sortAsc);
  }, [
    payload,
    includeRookies,
    localOnlyWatchlist,
    watchlistIds,
    normQuery,
    selectedAvgMetric,
    statusFilter,
    avgSort.sortKey,
    avgSort.sortAsc,
  ]);

  const gameRows = useMemo<GameTableRow[]>(() => {
    if (!payload) return [];
    const out: GameTableRow[] = [];

    for (const entry of payload.players) {
      if (!includeRookies && entry.isRookie) continue;
      if (localOnlyWatchlist && watchlistIds && !watchlistIds.has(`player:${entry.playerId}`)) {
        continue;
      }
      if (normQuery) {
        const hay = normalizeSearchText(`${entry.name} ${entry.teamAbbr} ${entry.position}`);
        if (!hay.includes(normQuery)) continue;
      }

      for (const item of entry.singleGameItems) {
        if (selectedGameMetric !== 'all' && item.metricKey !== selectedGameMetric) continue;
        if (statusFilter === 'beating' && !isBeatingStatus(item.status)) continue;
        if (statusFilter === 'near' && item.status !== 'near') continue;

        out.push({
          id: `${entry.playerId}-${item.metricKey}`,
          entry,
          item,
          sortName: entry.name,
          sortSeasons: entry.seasonsPlayed,
          sortCurrent: item.seasonBestValue,
          sortPrev: item.prevCareerHigh,
          sortDelta: item.delta,
          sortDate: item.gameDate || '',
          sortStatusRank: item.status === 'beating' ? 3 : item.status === 'tied' ? 2 : 1,
        });
      }
    }

    const activeKey = gameSort.sortKey ?? 'sortDate';
    return sortRows(out, (r) => r[activeKey], gameSort.sortAsc);
  }, [
    payload,
    includeRookies,
    localOnlyWatchlist,
    watchlistIds,
    normQuery,
    selectedGameMetric,
    statusFilter,
    gameSort.sortKey,
    gameSort.sortAsc,
  ]);

  const handleMetricSelectAvg = (key: 'all' | CareerPaceAvgMetricKey) => {
    setSelectedAvgMetric(key);
    avgSort.setSortKey(key === 'all' ? 'sortMatchCount' : 'sortDelta');
    avgSort.setSortAsc(false);
  };

  const handleMetricSelectGame = (key: 'all' | CareerPaceSingleGameMetricKey) => {
    setSelectedGameMetric(key);
    gameSort.setSortKey(key === 'all' ? 'sortDate' : 'sortCurrent');
    gameSort.setSortAsc(false);
  };

  const resetLocalFilters = () => {
    setStatusFilter('all');
    setSelectedAvgMetric('all');
    setSelectedGameMetric('all');
    setQuery('');
    setLocalOnlyWatchlist(false);
  };

  const exportVerdict = useMemo(() => {
    if (!payload) return '';
    if (recordType === 'averages') {
      const top = avgRows[0];
      if (!top) return 'Sin jugadores en el filtro actual de ritmo de récord personal.';
      const spec = AVG_SPEC_MAP.get(top.focusItem.metricKey);
      const valStr = formatCareerPaceValue(
        top.focusItem.currentValue,
        spec?.decimals ?? 1,
        spec?.suffix ?? ''
      );
      return `${avgRows.length} jugadores en ritmo de récord de promedios (${payload.summary.veteransBeatingAvg} veteranos superando su tope histórico). Destaca ${top.entry.name} (${top.entry.teamAbbr}) con ${valStr} ${top.focusItem.shortLabel}.`;
    }
    const topG = gameRows[0];
    if (!topG) return 'Sin topes de 1 partido en el filtro actual.';
    const spec = GAME_SPEC_MAP.get(topG.item.metricKey);
    const valStr = formatCareerPaceValue(topG.item.seasonBestValue, spec?.decimals ?? 0);
    return `${gameRows.length} asaltos a Career High de 1 partido en 2026-27 (${payload.summary.veteransBeatingGame} veteranos con nuevo tope). Último destacado: ${topG.entry.name} (${valStr} ${topG.item.shortLabel}).`;
  }, [payload, recordType, avgRows, gameRows]);

  const handleExportPng = useCallback(async () => {
    if (recordType === 'averages') {
      const topRows = avgRows.slice(0, 25);
      return buildTableSnapshotBlob({
        filename: 'radarnba-en-ritmo-career-high-promedios.png',
        categoryTag: 'RADAR CAREER HIGH · 2026-27',
        title:
          selectedAvgMetric === 'all'
            ? 'En Ritmo de Récord Personal · Promedios'
            : `En Ritmo de Récord · ${AVG_SPEC_MAP.get(selectedAvgMetric)?.label ?? selectedAvgMetric}`,
        subtitle: `${
          statusFilter === 'beating'
            ? 'Superando récord'
            : statusFilter === 'near'
            ? 'A las puertas del récord'
            : 'Superando y a las puertas'
        } · ${includeRookies ? 'Incluye rookies' : 'Solo veteranos NBA'} · 2026-27`,
        editorialVerdict: exportVerdict,
        entityColumnLabel: 'Jugador',
        showRank: true,
        columns: [
          { key: 'temp', label: 'Temp', align: 'right', widthWeight: 0.7 },
          { key: 'gp', label: 'PJ', align: 'right', widthWeight: 0.6 },
          { key: 'metric', label: 'Métrica', align: 'left', widthWeight: 1.1 },
          { key: 'cur', label: '26-27', align: 'right', widthWeight: 0.9 },
          { key: 'prev', label: 'Previo', align: 'right', widthWeight: 1.3 },
          { key: 'delta', label: 'Margen', align: 'right', widthWeight: 0.9 },
          { key: 'status', label: 'Estado', align: 'left', widthWeight: 1.1 },
        ],
        rows: topRows.map((r, idx) => {
          const spec = AVG_SPEC_MAP.get(r.focusItem.metricKey);
          const curStr = formatCareerPaceValue(
            r.focusItem.currentValue,
            spec?.decimals ?? 1,
            spec?.suffix ?? ''
          );
          const prevStr = r.entry.isRookie
            ? 'Rookie'
            : `${formatCareerPaceValue(r.focusItem.prevBestValue, spec?.decimals ?? 1, spec?.suffix ?? '')} (${r.focusItem.prevBestSeason.slice(2)})`;
          const deltaStr = r.entry.isRookie
            ? 'Debut'
            : r.focusItem.delta >= 0
            ? `+${r.focusItem.delta.toFixed(1)}${spec?.suffix ?? ''}`
            : `a ${r.focusItem.gapToRecord.toFixed(1)}${spec?.suffix ?? ''}`;
          return {
            rank: idx + 1,
            teamAbbr: r.entry.teamAbbr,
            entityName: r.entry.name,
            entitySubtext: `${r.entry.teamAbbr} · ${r.entry.position}`,
            cells: {
              temp: r.entry.isRookie ? '1ª' : `${r.entry.seasonsPlayed}ª`,
              gp: String(r.entry.currentGp),
              metric:
                selectedAvgMetric === 'all'
                  ? `${r.focusItem.shortLabel}${r.matchingItems.length > 1 ? ` +${r.matchingItems.length - 1}` : ''}`
                  : r.focusItem.shortLabel,
              cur: curStr,
              prev: prevStr,
              delta: {
                text: deltaStr,
                tone: isBeatingStatus(r.focusItem.status) ? 'positive' : 'warning',
              },
              status: {
                text: formatStatusLabel(r.focusItem.status, false),
                tone: isBeatingStatus(r.focusItem.status) ? 'positive' : 'warning',
              },
            },
          };
        }),
      });
    }

    const topGameRows = gameRows.slice(0, 25);
    return buildTableSnapshotBlob({
      filename: 'radarnba-career-high-1p-2026-27.png',
      categoryTag: 'RADAR CAREER HIGH · 1 PARTIDO',
      title: 'Topes Individuales de 1 Partido en 2026-27',
      subtitle: `${
        statusFilter === 'beating'
          ? 'Nuevos topes batidos'
          : statusFilter === 'near'
          ? 'A las puertas del tope'
          : 'Batidos y a las puertas'
      } · ${includeRookies ? 'Incluye rookies' : 'Solo veteranos NBA'}`,
      editorialVerdict: exportVerdict,
      entityColumnLabel: 'Jugador',
      showRank: true,
      columns: [
        { key: 'cat', label: 'Cat.', align: 'left', widthWeight: 0.7 },
        { key: 'cur', label: '26-27', align: 'right', widthWeight: 0.8 },
        { key: 'prev', label: 'Previo', align: 'right', widthWeight: 1.2 },
        { key: 'delta', label: 'Margen', align: 'right', widthWeight: 0.9 },
        { key: 'status', label: 'Estado', align: 'left', widthWeight: 1.1 },
        { key: 'game', label: 'Partido', align: 'left', widthWeight: 1.5 },
      ],
      rows: topGameRows.map((r, idx) => {
        const spec = GAME_SPEC_MAP.get(r.item.metricKey);
        const curStr = formatCareerPaceValue(r.item.seasonBestValue, spec?.decimals ?? 0);
        const prevStr = r.entry.isRookie
          ? 'Rookie'
          : `${formatCareerPaceValue(r.item.prevCareerHigh, spec?.decimals ?? 0)} (${r.item.prevSeason.slice(2)})`;
        const deltaStr = r.entry.isRookie
          ? 'Debut'
          : r.item.status === 'beating'
          ? `+${spec?.decimals === 0 ? Math.round(r.item.delta) : r.item.delta.toFixed(1)}`
          : r.item.status === 'tied'
          ? '= 0'
          : `a ${spec?.decimals === 0 ? Math.round(r.item.gapToRecord) : r.item.gapToRecord.toFixed(1)}`;
        return {
          rank: idx + 1,
          teamAbbr: r.entry.teamAbbr,
          entityName: r.entry.name,
          entitySubtext: `${r.entry.teamAbbr} · ${r.entry.isRookie ? 'Rookie' : `${r.entry.seasonsPlayed}ª temp.`}`,
          cells: {
            cat: r.item.shortLabel,
            cur: curStr,
            prev: prevStr,
            delta: {
              text: deltaStr,
              tone: isBeatingStatus(r.item.status) ? 'positive' : 'warning',
            },
            status: {
              text: formatStatusLabel(r.item.status, true),
              tone: isBeatingStatus(r.item.status) ? 'positive' : 'warning',
            },
            game: `${formatShortDate(r.item.gameDate)} vs ${r.item.opponentAbbr || '—'} ${r.item.result}`.trim(),
          },
        };
      }),
    });
  }, [recordType, avgRows, gameRows, selectedAvgMetric, statusFilter, includeRookies, exportVerdict]);

  if (loading && !payload) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden divide-y md:divide-y-0 md:divide-x divide-[#1E293B]">
          {[0, 1, 2].map((i) => (
            <div key={i} className="p-4 space-y-2 animate-pulse">
              <div className="h-3 w-28 bg-[#1E293B] rounded" />
              <div className="h-7 w-20 bg-[#1E293B] rounded" />
              <div className="h-3 w-40 bg-[#1E293B] rounded" />
            </div>
          ))}
        </div>
        <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 space-y-2.5 animate-pulse">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="h-10 bg-[#0B1120] rounded-lg border border-[#1E293B]/60" />
          ))}
        </div>
      </div>
    );
  }

  if (errorMsg && !payload) {
    return (
      <div className="bg-[#131C2E] border border-rose-500/30 rounded-xl p-6 text-center space-y-3">
        <AlertTriangle className="w-7 h-7 text-rose-400 mx-auto" />
        <p className="text-sm font-semibold text-slate-100">
          No se pudo cargar el Radar de Career High
        </p>
        <p className="text-xs text-slate-400 max-w-md mx-auto">{errorMsg}</p>
        <button
          type="button"
          onClick={() => void loadData(true)}
          className="px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-semibold transition-colors inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Reintentar</span>
        </button>
      </div>
    );
  }

  const nearAvgSummaryText = effectiveConfig
    ? `Margen Admin: ≤ ${effectiveConfig.nearAvgVolumePct}% volumen · ≤ ${effectiveConfig.nearAvgPctPoints} pts % tiro`
    : 'Margen configurable en Zona Admin';

  const nearGameSummaryText = effectiveConfig
    ? `Margen Admin: ≤ ${effectiveConfig.nearSingleGameMargins.pts} PTS · ≤ ${effectiveConfig.nearSingleGameMargins.reb} REB · ≤ ${effectiveConfig.nearSingleGameMargins.ast} AST · ≤ ${effectiveConfig.nearSingleGameMargins.fg3m} 3PM`
    : 'Margen configurable en Zona Admin';

  const activeCount = recordType === 'averages' ? avgRows.length : gameRows.length;

  return (
    <div className="space-y-4 min-w-0">
      {/* KPI Summary Strip — Single elevation, clean hairline dividers */}
      <div className="grid grid-cols-1 md:grid-cols-3 bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden divide-y md:divide-y-0 md:divide-x divide-[#1E293B]">
        <div className="p-4 flex flex-col justify-between gap-1">
          <span className="text-xs font-medium text-slate-400">
            {recordType === 'averages'
              ? 'Veteranos superando récord de promedio'
              : 'Veteranos con nuevo Career High (1P)'}
          </span>
          <div className="flex items-baseline gap-2.5">
            <span className="text-2xl font-bold font-mono tabular-nums text-emerald-400">
              {recordType === 'averages'
                ? payload?.summary.veteransBeatingAvg ?? 0
                : payload?.summary.veteransBeatingGame ?? 0}
            </span>
            <span className="text-xs text-slate-400 font-mono tabular-nums">
              de {payload?.veteranEvaluatedPlayers ?? 0} evaluados (≥{effectiveConfig?.minSeasonsPlayed ?? 2} temp. · ≥{effectiveConfig?.minCurrentSeasonGp ?? 5} PJ)
            </span>
          </div>
          <span className="text-[11px] text-slate-500">
            Superando o igualando su mejor marca histórica previa
          </span>
        </div>

        <div className="p-4 flex flex-col justify-between gap-1">
          <span className="text-xs font-medium text-slate-400">
            {recordType === 'averages'
              ? 'Veteranos a las puertas del récord'
              : 'Veteranos rozando su tope de 1 partido'}
          </span>
          <div className="flex items-baseline gap-2.5">
            <span className="text-2xl font-bold font-mono tabular-nums text-amber-400">
              {recordType === 'averages'
                ? payload?.summary.veteransNearAvgOnly ?? 0
                : payload?.summary.veteransNearGameOnly ?? 0}
            </span>
            <span className="text-xs text-slate-400">solo en zona de asalto</span>
          </div>
          <span className="text-[11px] text-slate-500 truncate" title={recordType === 'averages' ? nearAvgSummaryText : nearGameSummaryText}>
            {recordType === 'averages' ? nearAvgSummaryText : nearGameSummaryText}
          </span>
        </div>

        <div className="p-4 flex flex-col justify-between gap-1">
          <span className="text-xs font-medium text-slate-400">
            Líder multi-categoría en 2026-27
          </span>
          {payload?.summary.topMultiCategoryPlayer ? (
            <button
              type="button"
              onClick={() =>
                onInspectEntity('player', payload.summary.topMultiCategoryPlayer!.playerId)
              }
              className="text-left group flex items-baseline gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 rounded"
            >
              <span className="text-lg font-bold text-slate-100 group-hover:text-orange-400 transition-colors truncate">
                {payload.summary.topMultiCategoryPlayer.name}
              </span>
              <span className="text-xs font-mono tabular-nums text-emerald-400 shrink-0">
                {payload.summary.topMultiCategoryPlayer.count} récords
              </span>
            </button>
          ) : (
            <span className="text-sm font-semibold text-slate-400">—</span>
          )}
          <span className="text-[11px] text-slate-500">
            {payload?.summary.topMultiCategoryPlayer
              ? `${payload.summary.topMultiCategoryPlayer.teamAbbr} · Clic para abrir Ficha Inspectora`
              : 'Sin líderes múltiples con los criterios actuales'}
          </span>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Mode + Status Segmented Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-lg bg-[#0B1120] border border-[#1E293B] p-1">
              <button
                type="button"
                onClick={() => setRecordType('averages')}
                className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  recordType === 'averages'
                    ? 'bg-orange-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                <span>Promedios de Temporada</span>
              </button>
              <button
                type="button"
                onClick={() => setRecordType('single_game')}
                className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  recordType === 'single_game'
                    ? 'bg-orange-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Flame className="w-3.5 h-3.5 shrink-0" />
                <span>Topes de 1 Partido</span>
              </button>
            </div>

            <div className="inline-flex items-center gap-1 rounded-lg bg-[#0B1120] border border-[#1E293B] p-1">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === 'all'
                    ? 'bg-[#1E293B] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Todos
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('beating')}
                className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === 'beating'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'text-slate-400 hover:text-emerald-300'
                }`}
              >
                Superando récord
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('near')}
                className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === 'near'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'text-slate-400 hover:text-amber-300'
                }`}
              >
                A las puertas
              </button>
            </div>
          </div>

          {/* Search + Toggles + Export */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar jugador o equipo..."
                className="h-9 pl-8 pr-3 w-48 sm:w-56 bg-[#0B1120] border border-[#1E293B] rounded-lg text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
              />
            </div>

            <button
              type="button"
              onClick={() => setIncludeRookies((v) => !v)}
              className={`h-9 px-3 rounded-lg border text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                includeRookies
                  ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                  : 'bg-[#0B1120] border-[#1E293B] text-slate-400 hover:text-slate-200'
              }`}
              title="Por defecto se excluyen los rookies porque su primera temporada siempre marca su primer récord personal."
            >
              <UserCheck className="w-3.5 h-3.5 shrink-0" />
              <span>
                {includeRookies
                  ? `Rookies incluidos (${payload?.summary.rookiesCount ?? 0})`
                  : `Incluir rookies (${payload?.summary.rookiesCount ?? 0})`}
              </span>
            </button>

            {watchlistIds && watchlistIds.size > 0 && (
              <button
                type="button"
                onClick={() => {
                  setLocalOnlyWatchlist((v) => !v);
                  onToggleOnlyWatchlist?.();
                }}
                className={`h-9 px-3 rounded-lg border text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  localOnlyWatchlist
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    : 'bg-[#0B1120] border-[#1E293B] text-slate-400 hover:text-slate-200'
                }`}
              >
                <Star className="w-3.5 h-3.5 shrink-0" />
                <span>Favoritos</span>
              </button>
            )}

            <ExportImageButton
              onBuildImage={handleExportPng}
              disabled={activeCount === 0}
            />
          </div>
        </div>

        {/* Metric Filter Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          <span className="text-[11px] text-slate-500 font-medium mr-1 whitespace-nowrap shrink-0">
            Categoría:
          </span>
          {recordType === 'averages' ? (
            <>
              <button
                type="button"
                onClick={() => handleMetricSelectAvg('all')}
                className={`h-7 px-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  selectedAvgMetric === 'all'
                    ? 'bg-orange-500 text-slate-950'
                    : 'bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-white'
                }`}
              >
                Todas
              </button>
              {CAREER_PACE_AVG_METRICS.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => handleMetricSelectAvg(m.key)}
                  className={`h-7 px-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    selectedAvgMetric === m.key
                      ? 'bg-orange-500 text-slate-950'
                      : 'bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-white'
                  }`}
                >
                  {m.shortLabel}
                </button>
              ))}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleMetricSelectGame('all')}
                className={`h-7 px-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  selectedGameMetric === 'all'
                    ? 'bg-orange-500 text-slate-950'
                    : 'bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-white'
                }`}
              >
                Todas
              </button>
              {CAREER_PACE_GAME_METRICS.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => handleMetricSelectGame(m.key)}
                  className={`h-7 px-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    selectedGameMetric === m.key
                      ? 'bg-orange-500 text-slate-950'
                      : 'bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-white'
                  }`}
                >
                  {m.shortLabel}
                </button>
              ))}
            </>
          )}
        </div>
      </div>

      {/* Main Data Table */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-300">
            <Target className="w-3.5 h-3.5 text-orange-400 shrink-0" />
            <span className="font-semibold text-slate-100">
              {recordType === 'averages'
                ? 'Promedios de Temporada en Ritmo de Career High'
                : 'Topes Individuales de 1 Partido en 2026-27'}
            </span>
            <span className="text-slate-500">·</span>
            <span className="font-mono tabular-nums text-slate-400">
              {activeCount} {recordType === 'averages' ? 'jugadores' : 'actuaciones'}
            </span>
          </div>
          {loading && (
            <span className="text-[11px] text-slate-400 inline-flex items-center gap-1.5">
              <RefreshCw className="w-3 h-3 animate-spin" />
              Actualizando...
            </span>
          )}
        </div>

        {activeCount === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-200">
              Ningún jugador coincide con los filtros actuales
            </p>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Prueba a cambiar el selector entre Superando y A las puertas, limpiar la búsqueda o ajustar el margen en Zona Privada Admin → Radar Career High.
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={resetLocalFilters}
                className="px-3.5 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-semibold transition-colors"
              >
                Restablecer filtros
              </button>
              {!includeRookies && (payload?.summary.rookiesCount ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => setIncludeRookies(true)}
                  className="px-3.5 py-2 rounded-lg bg-[#0B1120] border border-[#1E293B] hover:border-sky-500/40 text-sky-300 text-xs font-semibold transition-colors"
                >
                  Incluir rookies
                </button>
              )}
            </div>
          </div>
        ) : recordType === 'averages' ? (
          <>
            {/* Mobile Card List (< md) */}
            <div className="md:hidden divide-y divide-[#1E293B]/70">
              {avgRows.map((row, idx) => {
                const { entry, focusItem, matchingItems } = row;
                const focusSpec = AVG_SPEC_MAP.get(focusItem.metricKey);
                const injury = findPlayerInjury(injuriesIndex, entry.playerId, entry.name);
                const focusCur = formatCareerPaceValue(
                  focusItem.currentValue,
                  focusSpec?.decimals ?? 1,
                  focusSpec?.suffix ?? ''
                );
                const focusPrev = entry.isRookie
                  ? 'Debut'
                  : formatCareerPaceValue(
                      focusItem.prevBestValue,
                      focusSpec?.decimals ?? 1,
                      focusSpec?.suffix ?? ''
                    );
                const focusBeating = isBeatingStatus(focusItem.status);

                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => onInspectEntity('player', entry.playerId)}
                    className="w-full text-left p-3.5 hover:bg-[#19253B]/70 transition-colors space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 w-5 text-right shrink-0">
                          {idx + 1}
                        </span>
                        <PlayerAvatar
                          playerId={entry.playerId}
                          name={entry.name}
                          teamAbbr={entry.teamAbbr}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-100 truncate">
                              {entry.name}
                            </span>
                            {injury && <InjuryStatusBadge injury={injury} compact />}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                            <TeamLogo abbr={entry.teamAbbr} size="xs" />
                            <span>{entry.teamAbbr}</span>
                            <span aria-hidden="true">·</span>
                            <span>{entry.isRookie ? 'Rookie' : `${entry.seasonsPlayed}ª temp.`}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{entry.currentGp} PJ</span>
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-xs font-bold text-slate-100">
                          {focusItem.shortLabel} {focusCur}
                        </div>
                        <div
                          className={`text-[11px] font-semibold ${
                            focusBeating ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                        >
                          {entry.isRookie
                            ? 'Debut'
                            : focusItem.delta >= 0
                            ? `+${focusItem.delta.toFixed(1)}${focusSpec?.suffix ?? ''}`
                            : `a ${focusItem.gapToRecord.toFixed(1)}${focusSpec?.suffix ?? ''}`}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pl-7 text-[11px]">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {matchingItems.slice(0, 4).map((item) => {
                          const spec = AVG_SPEC_MAP.get(item.metricKey);
                          const beating = isBeatingStatus(item.status);
                          return (
                            <span key={item.metricKey} className="inline-flex items-baseline gap-1">
                              <span className={`font-semibold ${beating ? 'text-emerald-400' : 'text-amber-400'}`}>
                                {item.shortLabel}
                              </span>
                              <span className="font-mono tabular-nums text-slate-300">
                                {formatCareerPaceValue(item.currentValue, spec?.decimals ?? 1, spec?.suffix ?? '')}
                              </span>
                            </span>
                          );
                        })}
                        {matchingItems.length > 4 && (
                          <span className="text-slate-500 font-mono">+{matchingItems.length - 4}</span>
                        )}
                      </div>
                      <span className="text-slate-500 font-mono tabular-nums">
                        {entry.isRookie ? 'Temporada base' : `Prev. ${focusPrev} (${focusItem.prevBestSeason.slice(2)})`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop Table (md+) */}
            <div className="hidden md:block overflow-x-auto max-h-[68vh]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className={STICKY_THEAD_CLASS}>
                <tr className="border-b border-[#1E293B] text-slate-400">
                  <th className="py-2.5 pl-4 pr-2 font-semibold w-8 text-right">#</th>
                  <SortableTh
                    label="Jugador"
                    active={avgSort.sortKey === 'sortName'}
                    asc={avgSort.sortAsc}
                    onSort={() => avgSort.toggleSort('sortName')}
                    align="left"
                    className="py-2.5 px-2"
                  />
                  <SortableTh
                    label="Temp."
                    active={avgSort.sortKey === 'sortSeasons'}
                    asc={avgSort.sortAsc}
                    onSort={() => avgSort.toggleSort('sortSeasons')}
                    align="right"
                    className="py-2.5 px-2"
                  />
                  <SortableTh
                    label="PJ"
                    active={avgSort.sortKey === 'sortGp'}
                    asc={avgSort.sortAsc}
                    onSort={() => avgSort.toggleSort('sortGp')}
                    align="right"
                    className="py-2.5 px-2"
                  />
                  {selectedAvgMetric === 'all' ? (
                    <>
                      <SortableTh
                        label="Estadísticas en ritmo"
                        active={avgSort.sortKey === 'sortMatchCount'}
                        asc={avgSort.sortAsc}
                        onSort={() => avgSort.toggleSort('sortMatchCount')}
                        align="left"
                        className="py-2.5 px-2"
                      />
                      <SortableTh
                        label="Mejor destaque 26-27 vs previo"
                        active={avgSort.sortKey === 'sortDeltaPct'}
                        asc={avgSort.sortAsc}
                        onSort={() => avgSort.toggleSort('sortDeltaPct')}
                        align="right"
                        className="py-2.5 px-2"
                      />
                    </>
                  ) : (
                    <>
                      <SortableTh
                        label="2026-27"
                        active={avgSort.sortKey === 'sortCurrent'}
                        asc={avgSort.sortAsc}
                        onSort={() => avgSort.toggleSort('sortCurrent')}
                        align="right"
                        className="py-2.5 px-2"
                      />
                      <SortableTh
                        label="Récord previo"
                        active={avgSort.sortKey === 'sortPrev'}
                        asc={avgSort.sortAsc}
                        onSort={() => avgSort.toggleSort('sortPrev')}
                        align="right"
                        className="py-2.5 px-2"
                      />
                      <SortableTh
                        label="Margen"
                        active={avgSort.sortKey === 'sortDelta'}
                        asc={avgSort.sortAsc}
                        onSort={() => avgSort.toggleSort('sortDelta')}
                        align="right"
                        className="py-2.5 px-2"
                      />
                      <th className="py-2.5 px-2 font-semibold text-left">Estado</th>
                    </>
                  )}
                  <SortableTh
                    label="Vs Peak (GmSc)"
                    active={avgSort.sortKey === 'sortPeakDelta'}
                    asc={avgSort.sortAsc}
                    onSort={() => avgSort.toggleSort('sortPeakDelta')}
                    align="right"
                    className="py-2.5 pl-2 pr-4"
                  />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]/60">
                {avgRows.map((row, idx) => {
                  const { entry, focusItem, matchingItems } = row;
                  const focusSpec = AVG_SPEC_MAP.get(focusItem.metricKey);
                  const injury = findPlayerInjury(injuriesIndex, entry.playerId, entry.name);
                  const focusCur = formatCareerPaceValue(
                    focusItem.currentValue,
                    focusSpec?.decimals ?? 1,
                    focusSpec?.suffix ?? ''
                  );
                  const focusPrev = entry.isRookie
                    ? 'Debut'
                    : formatCareerPaceValue(
                        focusItem.prevBestValue,
                        focusSpec?.decimals ?? 1,
                        focusSpec?.suffix ?? ''
                      );
                  const focusBeating = isBeatingStatus(focusItem.status);

                  return (
                    <tr
                      key={row.id}
                      onClick={() => onInspectEntity('player', entry.playerId)}
                      className="hover:bg-[#19253B]/70 transition-colors cursor-pointer"
                    >
                      <td className="py-2.5 pl-4 pr-2 text-right font-mono tabular-nums text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-2 min-w-[210px]">
                        <div className="flex items-center gap-2.5">
                          <PlayerAvatar
                            playerId={entry.playerId}
                            name={entry.name}
                            teamAbbr={entry.teamAbbr}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-slate-100 truncate">
                                {entry.name}
                              </span>
                              {injury && <InjuryStatusBadge injury={injury} compact />}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                              <TeamLogo abbr={entry.teamAbbr} size="xs" />
                              <span>{entry.teamAbbr}</span>
                              <span aria-hidden="true">·</span>
                              <span>{entry.position}</span>
                              {entry.isRookie && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-sky-400 font-medium">Rookie</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        {entry.isRookie ? '1ª' : `${entry.seasonsPlayed}ª`}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        {entry.currentGp}
                      </td>

                      {selectedAvgMetric === 'all' ? (
                        <>
                          <td className="py-2.5 px-2 max-w-[360px]">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 leading-relaxed">
                              {matchingItems.slice(0, 5).map((item, i) => {
                                const spec = AVG_SPEC_MAP.get(item.metricKey);
                                const vStr = formatCareerPaceValue(
                                  item.currentValue,
                                  spec?.decimals ?? 1,
                                  spec?.suffix ?? ''
                                );
                                const beating = isBeatingStatus(item.status);
                                return (
                                  <span
                                    key={item.metricKey}
                                    className="inline-flex items-baseline gap-1 whitespace-nowrap"
                                    title={
                                      entry.isRookie
                                        ? `${item.label}: ${vStr} (temporada rookie)`
                                        : `${item.label}: ${vStr} vs récord previo ${formatCareerPaceValue(
                                            item.prevBestValue,
                                            spec?.decimals ?? 1,
                                            spec?.suffix ?? ''
                                          )} (${item.prevBestSeason})`
                                    }
                                  >
                                    {i > 0 && <span className="text-slate-600 mr-1">·</span>}
                                    <span
                                      className={`font-semibold ${
                                        beating ? 'text-emerald-400' : 'text-amber-400'
                                      }`}
                                    >
                                      {item.shortLabel}
                                    </span>
                                    <span className="font-mono tabular-nums text-slate-200">
                                      {vStr}
                                    </span>
                                  </span>
                                );
                              })}
                              {matchingItems.length > 5 && (
                                <span className="text-[11px] text-slate-500 font-mono">
                                  +{matchingItems.length - 5} más
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-right whitespace-nowrap">
                            <div className="font-mono tabular-nums text-slate-100 font-semibold">
                              {focusItem.shortLabel} {focusCur}
                              {!entry.isRookie && (
                                <span
                                  className={`ml-1.5 text-[11px] ${
                                    focusBeating ? 'text-emerald-400' : 'text-amber-400'
                                  }`}
                                >
                                  {focusItem.delta >= 0
                                    ? `+${focusItem.delta.toFixed(1)}${focusSpec?.suffix ?? ''}`
                                    : `${focusItem.delta.toFixed(1)}${focusSpec?.suffix ?? ''}`}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                              {entry.isRookie
                                ? 'Primer año NBA'
                                : `Previo ${focusPrev} · ${focusItem.prevBestSeason}`}
                            </div>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-slate-100 whitespace-nowrap">
                            {focusCur}
                          </td>
                          <td className="py-2.5 px-2 text-right whitespace-nowrap">
                            <div className="font-mono tabular-nums text-slate-200">{focusPrev}</div>
                            {!entry.isRookie && (
                              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                                {focusItem.prevBestSeason} · {focusItem.prevBestGp} PJ
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-right whitespace-nowrap">
                            <div
                              className={`font-mono tabular-nums font-semibold ${
                                focusBeating ? 'text-emerald-400' : 'text-amber-400'
                              }`}
                            >
                              {entry.isRookie
                                ? 'Debut'
                                : focusItem.delta >= 0
                                ? `+${focusItem.delta.toFixed(1)}${focusSpec?.suffix ?? ''}`
                                : `a ${focusItem.gapToRecord.toFixed(1)}${focusSpec?.suffix ?? ''}`}
                            </div>
                            {!entry.isRookie && !focusItem.isPercentage && (
                              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                                {focusItem.deltaPct >= 0 ? `+${focusItem.deltaPct.toFixed(1)}%` : `${focusItem.deltaPct.toFixed(1)}%`}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2 whitespace-nowrap">
                            <span
                              className={`text-xs font-semibold ${
                                focusBeating ? 'text-emerald-400' : 'text-amber-400'
                              }`}
                            >
                              {formatStatusLabel(focusItem.status, false)}
                            </span>
                          </td>
                        </>
                      )}

                      <td className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
                        {entry.isRookie ? (
                          <span className="text-[11px] text-slate-500">Temporada base</span>
                        ) : entry.peakSeasonLabel && entry.peakGmScPg != null ? (
                          <div>
                            <span
                              className={`font-mono tabular-nums font-semibold ${
                                entry.isSeasonPeakPace ? 'text-emerald-400' : 'text-slate-300'
                              }`}
                            >
                              {entry.isSeasonPeakPace ? 'Año Peak' : `${entry.currentGmScPg.toFixed(1)} vs ${entry.peakGmScPg.toFixed(1)}`}
                            </span>
                            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                              Peak {entry.peakSeasonLabel}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        ) : (
          <>
            {/* Mobile Card List — Single Game (< md) */}
            <div className="md:hidden divide-y divide-[#1E293B]/70">
              {gameRows.map((row, idx) => {
                const { entry, item } = row;
                const spec = GAME_SPEC_MAP.get(item.metricKey);
                const injury = findPlayerInjury(injuriesIndex, entry.playerId, entry.name);
                const beating = isBeatingStatus(item.status);
                const curStr = formatCareerPaceValue(item.seasonBestValue, spec?.decimals ?? 0);
                const prevStr = entry.isRookie
                  ? 'Debut'
                  : formatCareerPaceValue(item.prevCareerHigh, spec?.decimals ?? 0);

                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => onInspectEntity('player', entry.playerId)}
                    className="w-full text-left p-3.5 hover:bg-[#19253B]/70 transition-colors space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 w-5 text-right shrink-0">
                          {idx + 1}
                        </span>
                        <PlayerAvatar
                          playerId={entry.playerId}
                          name={entry.name}
                          teamAbbr={entry.teamAbbr}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-100 truncate">
                              {entry.name}
                            </span>
                            {injury && <InjuryStatusBadge injury={injury} compact />}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                            <TeamLogo abbr={entry.teamAbbr} size="xs" />
                            <span>{entry.teamAbbr}</span>
                            <span aria-hidden="true">·</span>
                            <span>{entry.isRookie ? 'Rookie' : `${entry.seasonsPlayed}ª temp.`}</span>
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-xs font-bold text-slate-100">
                          {curStr} {item.shortLabel}
                        </div>
                        <div className={`text-[11px] font-semibold ${beating ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {entry.isRookie
                            ? 'Debut'
                            : item.status === 'beating'
                            ? `+${spec?.decimals === 0 ? Math.round(item.delta) : item.delta.toFixed(1)} nuevo`
                            : item.status === 'tied'
                            ? 'Igualado'
                            : `a ${spec?.decimals === 0 ? Math.round(item.gapToRecord) : item.gapToRecord.toFixed(1)}`}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pl-7 text-[11px] font-mono tabular-nums text-slate-400">
                      <span>
                        {entry.isRookie
                          ? 'Primer curso NBA'
                          : `CH prev. ${prevStr}${item.prevSeason ? ` (${item.prevSeason.slice(2)})` : ''}`}
                      </span>
                      <span>
                        {item.gameDate ? formatShortDate(item.gameDate) : '—'}
                        {item.opponentAbbr ? ` vs ${item.opponentAbbr}` : ''}
                        {item.result && (
                          <span className={`ml-1 font-semibold ${item.result === 'W' ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {item.result}
                          </span>
                        )}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop Table — Single Game (md+) */}
            <div className="hidden md:block overflow-x-auto max-h-[68vh]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className={STICKY_THEAD_CLASS}>
                <tr className="border-b border-[#1E293B] text-slate-400">
                  <th className="py-2.5 pl-4 pr-2 font-semibold w-8 text-right">#</th>
                  <SortableTh
                    label="Jugador"
                    active={gameSort.sortKey === 'sortName'}
                    asc={gameSort.sortAsc}
                    onSort={() => gameSort.toggleSort('sortName')}
                    align="left"
                    className="py-2.5 px-2"
                  />
                  <th className="py-2.5 px-2 font-semibold text-left">Categoría</th>
                  <SortableTh
                    label="Mejor 26-27"
                    active={gameSort.sortKey === 'sortCurrent'}
                    asc={gameSort.sortAsc}
                    onSort={() => gameSort.toggleSort('sortCurrent')}
                    align="right"
                    className="py-2.5 px-2"
                  />
                  <SortableTh
                    label="Career High previo"
                    active={gameSort.sortKey === 'sortPrev'}
                    asc={gameSort.sortAsc}
                    onSort={() => gameSort.toggleSort('sortPrev')}
                    align="right"
                    className="py-2.5 px-2"
                  />
                  <SortableTh
                    label="Margen"
                    active={gameSort.sortKey === 'sortDelta'}
                    asc={gameSort.sortAsc}
                    onSort={() => gameSort.toggleSort('sortDelta')}
                    align="right"
                    className="py-2.5 px-2"
                  />
                  <SortableTh
                    label="Estado"
                    active={gameSort.sortKey === 'sortStatusRank'}
                    asc={gameSort.sortAsc}
                    onSort={() => gameSort.toggleSort('sortStatusRank')}
                    align="left"
                    className="py-2.5 px-2"
                  />
                  <SortableTh
                    label="Partido en 2026-27"
                    active={gameSort.sortKey === 'sortDate'}
                    asc={gameSort.sortAsc}
                    onSort={() => gameSort.toggleSort('sortDate')}
                    align="right"
                    className="py-2.5 pl-2 pr-4"
                  />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]/60">
                {gameRows.map((row, idx) => {
                  const { entry, item } = row;
                  const spec = GAME_SPEC_MAP.get(item.metricKey);
                  const injury = findPlayerInjury(injuriesIndex, entry.playerId, entry.name);
                  const beating = isBeatingStatus(item.status);
                  const curStr = formatCareerPaceValue(item.seasonBestValue, spec?.decimals ?? 0);
                  const prevStr = entry.isRookie
                    ? 'Debut'
                    : formatCareerPaceValue(item.prevCareerHigh, spec?.decimals ?? 0);

                  return (
                    <tr
                      key={row.id}
                      onClick={() => onInspectEntity('player', entry.playerId)}
                      className="hover:bg-[#19253B]/70 transition-colors cursor-pointer"
                    >
                      <td className="py-2.5 pl-4 pr-2 text-right font-mono tabular-nums text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-2 min-w-[210px]">
                        <div className="flex items-center gap-2.5">
                          <PlayerAvatar
                            playerId={entry.playerId}
                            name={entry.name}
                            teamAbbr={entry.teamAbbr}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-slate-100 truncate">
                                {entry.name}
                              </span>
                              {injury && <InjuryStatusBadge injury={injury} compact />}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                              <TeamLogo abbr={entry.teamAbbr} size="xs" />
                              <span>{entry.teamAbbr}</span>
                              <span aria-hidden="true">·</span>
                              <span>{entry.isRookie ? 'Rookie' : `${entry.seasonsPlayed}ª temp.`}</span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 font-semibold text-slate-200 whitespace-nowrap">
                        {item.shortLabel}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-slate-100 whitespace-nowrap">
                        {curStr}
                      </td>
                      <td className="py-2.5 px-2 text-right whitespace-nowrap">
                        <div className="font-mono tabular-nums text-slate-200">{prevStr}</div>
                        {!entry.isRookie && item.prevSeason && (
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {item.prevSeason}
                            {item.prevOpponentAbbr ? ` vs ${item.prevOpponentAbbr}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                        <span className={beating ? 'text-emerald-400' : 'text-amber-400'}>
                          {entry.isRookie
                            ? 'Debut'
                            : item.status === 'beating'
                            ? `+${spec?.decimals === 0 ? Math.round(item.delta) : item.delta.toFixed(1)}`
                            : item.status === 'tied'
                            ? '= 0'
                            : `a ${spec?.decimals === 0 ? Math.round(item.gapToRecord) : item.gapToRecord.toFixed(1)}`}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold ${
                            beating ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                        >
                          {formatStatusLabel(item.status, true)}
                        </span>
                      </td>
                      <td className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
                        <div className="font-mono tabular-nums text-slate-200">
                          {item.gameDate ? formatShortDate(item.gameDate) : '—'}
                          {item.opponentAbbr ? ` vs ${item.opponentAbbr}` : ''}
                          {item.result && (
                            <span
                              className={`ml-1.5 font-semibold ${
                                item.result === 'W' ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {item.result}
                            </span>
                          )}
                        </div>
                        {item.daysAgo != null && (
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {item.daysAgo === 0
                              ? 'Última jornada'
                              : `Hace ${item.daysAgo}d`}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
    </div>
  );
}
