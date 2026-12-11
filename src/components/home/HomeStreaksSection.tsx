import { ArrowRight, Flame, Star } from 'lucide-react';
import type {
  ActiveSection,
  PlayerSummary,
  StreakEntry,
} from '../../types/nba';
import { formatSigned } from '../../utils/numberFormatters';
import {
  evaluateVsLeague,
  resolveStreakBenchmark,
  type LeagueBenchmarks,
} from '../../utils/humanize';
import {
  STREAK_CATEGORY_FILTERS,
  getStreakSparklineValues,
  type HomeDirectionFilter,
  type StreakCategoryFilterId,
} from '../../utils/dailySummaryAnalytics';
import {
  STICKY_THEAD_CLASS,
  sortRows,
  useTableSort,
} from '../../utils/tableSort';
import {
  MetricInfoTooltip,
  NbaComparisonBar,
  SortableTh,
} from '../MetricUiHelpers';
import { EntityBadge, MiniSparkline } from '../NbaVisuals';
import { ExportImageButton } from '../ExportImageButton';
import { StickyTableScrollContainer } from '../StickyTableScrollContainer';
import { useHoverPreview } from '../../context/HoverPreviewContext';

interface HomeStreaksSectionProps {
  streaksRows: StreakEntry[];
  totalScopedStreaks: number;
  posStreakCount: number;
  negStreakCount: number;
  streakCategory: StreakCategoryFilterId;
  onChangeStreakCategory: (cat: StreakCategoryFilterId) => void;
  directionFilter: HomeDirectionFilter;
  onChangeDirectionFilter: (dir: HomeDirectionFilter) => void;
  playersById: Map<string, PlayerSummary>;
  benchmarks: LeagueBenchmarks;
  watchlistIds: Set<string>;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onNavigateSection: (section: ActiveSection) => void;
  onResetFilters: () => void;
}

export function HomeStreaksSection({
  streaksRows,
  totalScopedStreaks,
  posStreakCount,
  negStreakCount,
  streakCategory,
  onChangeStreakCategory,
  directionFilter,
  onChangeDirectionFilter,
  playersById,
  benchmarks,
  watchlistIds,
  onToggleWatchlist,
  onInspectEntity,
  onNavigateSection,
  onResetFilters,
}: HomeStreaksSectionProps) {
  const { showPreview, hidePreview } = useHoverPreview();
  const {
    sortKey: strSortKey,
    sortAsc: strSortAsc,
    toggleSort: toggleStrSort,
  } = useTableSort<'watched' | 'name' | 'count' | 'avg' | 'vsNba'>(
    'count',
    false,
    ['name']
  );

  const sortedStreaks = sortRows(
    streaksRows,
    (st) => {
      switch (strSortKey) {
        case 'watched':
          return watchlistIds.has(`${st.entityType}:${st.entityId}`);
        case 'name':
          return st.entityName;
        case 'avg':
          return st.windowAvgDuringStreak;
        case 'vsNba': {
          const b = resolveStreakBenchmark(st, benchmarks);
          return evaluateVsLeague(b.value, b.benchmark).pct;
        }
        case 'count':
        default:
          return st.count;
      }
    },
    strSortAsc
  );

  const handleBuildStreaksImage = async () => {
    const { buildTableSnapshotBlob } = await import('../../utils/exportImageCard');
    const dateSlug = new Date().toISOString().slice(0, 10);
    const activeCatLabel =
      STREAK_CATEGORY_FILTERS.find((c) => c.id === streakCategory)?.label ||
      'Todas';
    return buildTableSnapshotBlob({
      filename: `radarnba-rachas-consecutivas-${dateSlug}.png`,
      categoryTag: `RESUMEN DEL DÍA · RACHAS (${activeCatLabel.toUpperCase()})`,
      title: `Rachas Consecutivas Activas (${sortedStreaks.length} destacadas)`,
      subtitle:
        'Desempeños absolutos sostenidos partido tras partido (positivas y bajones)',
      entityColumnLabel: 'JUGADOR',
      entityColumnWeight: 2.2,
      kpis: [
        {
          label: 'RACHAS ACTIVAS',
          value: `${totalScopedStreaks}`,
          sublabel: `${posStreakCount} ▲ · ${negStreakCount} ▼`,
          tone: 'accent',
        },
        {
          label: 'ENFOQUE',
          value:
            directionFilter === 'balanced'
              ? 'Equilibrio + / −'
              : directionFilter === 'positive'
              ? 'Solo Positivas'
              : 'Solo Bajones',
          tone: 'positive',
        },
      ],
      columns: [
        { key: 'rule', label: 'UMBRAL CONSECUTIVO', align: 'left', widthWeight: 1.8 },
        { key: 'count', label: 'RACHA', align: 'right', widthWeight: 0.7 },
        { key: 'avg', label: 'MEDIA RACHA', align: 'right', widthWeight: 0.95 },
        { key: 'base', label: 'MEDIA TEMP.', align: 'right', widthWeight: 0.95 },
        { key: 'nba', label: 'VS MEDIA NBA', align: 'right', widthWeight: 1.0 },
      ],
      rows: sortedStreaks.map((st, idx) => {
        const b = resolveStreakBenchmark(st, benchmarks);
        const ev = evaluateVsLeague(b.value, b.benchmark);
        return {
          rank: idx + 1,
          teamAbbr: st.teamAbbr,
          entityName: st.entityName,
          entitySubtext: st.subtitle,
          cells: {
            rule: {
              text: `${st.isPositive ? '▲' : '▼'} ${st.thresholdLabel}`,
              tone: st.isPositive ? 'positive' : 'negative',
            },
            count: { text: `${st.count} PJ`, tone: 'accent' },
            avg: {
              text: st.windowAvgDuringStreak.toFixed(1),
              tone: st.isPositive ? 'positive' : 'negative',
            },
            base: { text: st.seasonBaseline.toFixed(1) },
            nba: { text: `P${ev.pct} · ${ev.tierLabel}` },
          },
        };
      }),
      footerNote: 'RadarNBA · Resumen del Día · Rachas consecutivas activas',
    });
  };

  return (
    <section className="space-y-3">
      {/* Section 02 Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono tabular-nums text-xs font-semibold text-orange-400 shrink-0">
            02.
          </span>
          <Flame className="w-4 h-4 text-orange-400 shrink-0" />
          <h2 className="text-sm sm:text-base font-semibold text-slate-100 truncate">
            Rachas Consecutivas Activas
          </h2>
          <MetricInfoTooltip helpKey="consecutiveStreak" align="left" />
          <span className="hidden sm:inline text-xs text-slate-400 font-mono tabular-nums whitespace-nowrap">
            · {sortedStreaks.length} mostradas de {totalScopedStreaks} activas
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg">
            <button
              type="button"
              onClick={() => onChangeDirectionFilter('balanced')}
              className={`min-h-[28px] px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                directionFilter === 'balanced'
                  ? 'bg-orange-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              + y −
            </button>
            <button
              type="button"
              onClick={() => onChangeDirectionFilter('positive')}
              className={`min-h-[28px] px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                directionFilter === 'positive'
                  ? 'bg-emerald-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              ▲ Positivas
            </button>
            <button
              type="button"
              onClick={() => onChangeDirectionFilter('negative')}
              className={`min-h-[28px] px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                directionFilter === 'negative'
                  ? 'bg-rose-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              ▼ Negativas
            </button>
          </div>

          <ExportImageButton
            disabled={sortedStreaks.length === 0}
            onBuildImage={handleBuildStreaksImage}
          />

          <button
            type="button"
            onClick={() => onNavigateSection('streaks')}
            className="inline-flex items-center gap-1 text-xs font-medium text-orange-400 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0"
          >
            <span>Todas ({totalScopedStreaks})</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Category Filter Bar */}
      <div className="flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar">
        {STREAK_CATEGORY_FILTERS.map((cat) => {
          const active = streakCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onChangeStreakCategory(cat.id)}
              className={`min-h-[30px] px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-orange-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Streaks Container */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
        {sortedStreaks.length === 0 ? (
          <div className="py-8 px-6 text-center space-y-2">
            <p className="text-sm font-medium text-slate-200">
              Sin rachas activas de jugadores para esta categoría y filtro.
            </p>
            <button
              type="button"
              onClick={onResetFilters}
              className="px-3 py-1.5 text-xs font-semibold text-orange-400 hover:text-orange-300 transition-colors"
            >
              Restablecer filtros
            </button>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#1E293B]">
              {sortedStreaks.map((st) => {
                const wKey = `${st.entityType}:${st.entityId}`;
                const watched = watchlistIds.has(wKey);
                const stBench = resolveStreakBenchmark(st, benchmarks);
                const sparkValues = getStreakSparklineValues(st, playersById);

                return (
                  <div
                    key={st.id}
                    onClick={() => onInspectEntity(st.entityType, st.entityId)}
                    className="p-3.5 space-y-2.5 active:bg-[#182338] cursor-pointer transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <EntityBadge
                          entityType={st.entityType}
                          entityId={st.entityId}
                          name={st.entityName}
                          teamAbbr={st.teamAbbr}
                          showTeamBadge={st.entityType === 'player'}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-100 truncate">
                            {st.entityName}
                          </div>
                          <div className="text-xs text-slate-400 truncate">
                            {st.subtitle}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label="Alternar seguimiento"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleWatchlist(wKey);
                        }}
                        className="min-w-[40px] min-h-[40px] -m-1.5 flex items-center justify-center text-slate-400 active:text-orange-400 shrink-0"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            watched ? 'fill-orange-400 text-orange-400' : ''
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#1E293B]/70">
                      <div className="min-w-0">
                        <div
                          className={`text-xs font-semibold truncate ${
                            st.isPositive ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {st.isPositive ? '▲' : '▼'} {st.thresholdLabel}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-400">
                          Media racha {st.windowAvgDuringStreak.toFixed(1)} · Base{' '}
                          {st.seasonBaseline.toFixed(1)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        {sparkValues && (
                          <MiniSparkline
                            values={sparkValues}
                            referenceValue={st.seasonBaseline}
                            width={48}
                            height={16}
                            positiveIsGood={st.isPositive}
                          />
                        )}
                        <span className="font-mono tabular-nums text-sm font-bold text-orange-400">
                          {st.count} PJ
                        </span>
                      </div>
                    </div>

                    <NbaComparisonBar
                      value={stBench.value}
                      benchmark={stBench.benchmark}
                      showValueLabel={stBench.showValueLabel}
                    />
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <StickyTableScrollContainer className="hidden md:block">
              <table className="w-full text-left border-collapse">
                <thead className={STICKY_THEAD_CLASS}>
                  <tr className="text-xs text-slate-400">
                    <SortableTh
                      label="Seg."
                      active={strSortKey === 'watched'}
                      asc={strSortAsc}
                      onSort={() => toggleStrSort('watched')}
                      align="left"
                      className="py-2.5 pl-4 pr-2 w-12"
                      compact
                    />
                    <SortableTh
                      label="Jugador"
                      active={strSortKey === 'name'}
                      asc={strSortAsc}
                      onSort={() => toggleStrSort('name')}
                      align="left"
                      className="py-2.5 px-3 sticky-col-first"
                    />
                    <th className="py-2.5 px-3 text-left font-medium text-xs text-slate-400 whitespace-nowrap">
                      Umbral consecutivo mantenido
                    </th>
                    <SortableTh
                      label="Duración"
                      helpKey="consecutiveStreak"
                      active={strSortKey === 'count'}
                      asc={strSortAsc}
                      onSort={() => toggleStrSort('count')}
                      align="right"
                      className="py-2.5 px-3"
                    />
                    <SortableTh
                      label="En racha vs Base"
                      helpKey="windowAvg"
                      active={strSortKey === 'avg'}
                      asc={strSortAsc}
                      onSort={() => toggleStrSort('avg')}
                      align="right"
                      className="py-2.5 px-3"
                    />
                    <SortableTh
                      label="Nivel en racha vs Media NBA"
                      helpKey="vsLeagueBar"
                      active={strSortKey === 'vsNba'}
                      asc={strSortAsc}
                      onSort={() => toggleStrSort('vsNba')}
                      align="left"
                      className="py-2.5 pl-3 pr-4 min-w-[215px]"
                    />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B] text-sm">
                  {sortedStreaks.map((st) => {
                    const wKey = `${st.entityType}:${st.entityId}`;
                    const watched = watchlistIds.has(wKey);
                    const stBench = resolveStreakBenchmark(st, benchmarks);
                    const sparkValues = getStreakSparklineValues(st, playersById);
                    const diffBase = st.windowAvgDuringStreak - st.seasonBaseline;

                    return (
                      <tr
                        key={st.id}
                        onClick={() => onInspectEntity(st.entityType, st.entityId)}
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
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div
                            className={`text-xs font-semibold ${
                              st.isPositive ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {st.isPositive ? '▲' : '▼'} {st.thresholdLabel}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {st.metricLabel}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-orange-400">
                            {st.count} PJ
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2.5">
                            {sparkValues && (
                              <MiniSparkline
                                values={sparkValues}
                                referenceValue={st.seasonBaseline}
                                width={52}
                                height={16}
                                positiveIsGood={st.isPositive}
                                title={`Secuencia reciente frente a media temporada (${st.seasonBaseline.toFixed(1)})`}
                              />
                            )}
                            <div>
                              <div className="font-semibold text-slate-100">
                                {st.windowAvgDuringStreak.toFixed(1)}{' '}
                                <span className="text-xs font-normal text-slate-400">
                                  (base {st.seasonBaseline.toFixed(1)})
                                </span>
                              </div>
                              <div
                                className={`text-[11px] font-medium ${
                                  st.isPositive ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                {formatSigned(diffBase, 1)} vs temp.
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 pl-3 pr-4">
                          <NbaComparisonBar
                            value={stBench.value}
                            benchmark={stBench.benchmark}
                            compact
                            showValueLabel={stBench.showValueLabel}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </StickyTableScrollContainer>
          </>
        )}
      </div>
    </section>
  );
}
