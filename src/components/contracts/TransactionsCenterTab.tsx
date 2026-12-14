import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Calendar,
  DollarSign,
  Layers,
  RefreshCw,
  RotateCcw,
  Search,
  Star,
} from 'lucide-react';
import type {
  LeagueTransactionsPayload,
  NbaTransactionItem,
  TransactionCategory,
} from '../../types/nba';
import {
  formatTransactionDateEs,
  getTransactionCategoryMeta,
} from '../../utils/transactionsClient';
import {
  formatSalaryCompact,
  formatSalaryShort,
  getCbaTierVisualMeta,
} from '../../utils/contractsClient';
import { normalizeSearchText } from '../../utils/analytics';
import { NBA_TEAMS_MAP } from '../../utils/teamLogos';
import { PlayerAvatar, TeamLogo } from '../NbaVisuals';
import { useHoverPreview } from '../../context/HoverPreviewContext';
import { TradeBreakdownCard } from './TradeBreakdownCard';

type CategoryFilter =
  | 'all'
  | 'trade'
  | 'extension'
  | 'signing'
  | 'waiver'
  | 'two_way'
  | 'option';

type WindowFilter = '7d' | '30d' | 'season';

export interface TransactionsCenterTabProps {
  data: LeagueTransactionsPayload | null;
  loading: boolean;
  errorMsg: string | null;
  watchlistIds: Set<string>;
  onRefresh: () => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onOpenCapSheet: (teamAbbr: string) => void;
  onOpenInTradeMachine: (transaction: NbaTransactionItem) => void;
  onOpenFuturePicks: () => void;
}

const ALL_TEAMS_SORTED = Object.values(NBA_TEAMS_MAP).sort((a, b) =>
  a.name.localeCompare(b.name, 'es')
);

const CATEGORY_FILTER_OPTIONS: Array<{ id: CategoryFilter; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'trade', label: 'Traspasos' },
  { id: 'extension', label: 'Renovaciones' },
  { id: 'signing', label: 'Fichajes' },
  { id: 'waiver', label: 'Cortes / Buyouts' },
  { id: 'two_way', label: 'Two-Way' },
  { id: 'option', label: 'Opciones' },
];

const WINDOW_FILTER_OPTIONS: Array<{ id: WindowFilter; label: string }> = [
  { id: '7d', label: '7 días' },
  { id: '30d', label: '30 días' },
  { id: 'season', label: 'Temporada 26–27' },
];

function matchesWatchlist(
  tx: NbaTransactionItem,
  watchlistIds: Set<string>
): boolean {
  if (watchlistIds.size === 0) return false;
  for (const abbr of tx.teamsInvolved) {
    const meta = NBA_TEAMS_MAP[abbr];
    if (
      watchlistIds.has(`team:${abbr}`) ||
      (meta && watchlistIds.has(`team:${meta.id}`))
    ) {
      return true;
    }
  }
  for (const p of tx.players) {
    if (p.playerId && watchlistIds.has(`player:${p.playerId}`)) {
      return true;
    }
  }
  return false;
}

function matchesCategoryFilter(
  category: TransactionCategory,
  filter: CategoryFilter
): boolean {
  if (filter === 'all') return true;
  if (filter === 'signing') {
    return category === 'signing' || category === 'conversion';
  }
  return category === filter;
}

export default function TransactionsCenterTab({
  data,
  loading,
  errorMsg,
  watchlistIds,
  onRefresh,
  onInspectEntity,
  onOpenCapSheet,
  onOpenInTradeMachine,
  onOpenFuturePicks,
}: TransactionsCenterTabProps) {
  const { showPreview, hidePreview } = useHoverPreview();
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [windowFilter, setWindowFilter] = useState<WindowFilter>('season');
  const [confFilter, setConfFilter] = useState<'all' | 'East' | 'West'>('all');
  const [teamFilter, setTeamFilter] = useState<string>('all');
  const [onlyFavorites, setOnlyFavorites] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [visibleLimit, setVisibleLimit] = useState<number>(45);

  const allTransactions = data?.transactions || [];

  const referenceLatestMs = useMemo(() => {
    const latestIso = data?.summary.latestDate || new Date().toISOString().slice(0, 10);
    const parsed = Date.parse(`${latestIso.slice(0, 10)}T00:00:00Z`);
    return Number.isFinite(parsed) ? parsed : Date.now();
  }, [data?.summary.latestDate]);

  const favoritesCountInSeason = useMemo(() => {
    if (watchlistIds.size === 0) return 0;
    return allTransactions.filter((tx) => matchesWatchlist(tx, watchlistIds)).length;
  }, [allTransactions, watchlistIds]);

  const filteredTransactions = useMemo(() => {
    const queryNorm = normalizeSearchText(searchQuery);

    return allTransactions.filter((tx) => {
      if (!matchesCategoryFilter(tx.category, categoryFilter)) return false;

      if (windowFilter !== 'season') {
        const txMs = Date.parse(`${tx.date.slice(0, 10)}T00:00:00Z`);
        if (Number.isFinite(txMs)) {
          const maxDays = windowFilter === '7d' ? 7 : 30;
          const diffDays = (referenceLatestMs - txMs) / 86_400_000;
          if (diffDays > maxDays) return false;
        }
      }

      if (confFilter !== 'all' && !tx.conferences.includes(confFilter)) {
        return false;
      }

      if (teamFilter !== 'all' && !tx.teamsInvolved.includes(teamFilter)) {
        return false;
      }

      if (onlyFavorites && !matchesWatchlist(tx, watchlistIds)) {
        return false;
      }

      if (queryNorm) {
        const teamNames = tx.teamsInvolved
          .map((abbr) => `${abbr} ${NBA_TEAMS_MAP[abbr]?.name || ''}`)
          .join(' ');
        const playerNames = tx.players.map((p) => p.name).join(' ');
        const hay = normalizeSearchText(
          `${tx.headlineEs} ${tx.summaryEs} ${teamNames} ${playerNames} ${tx.categoryLabelEs} ${tx.contractTerms?.contractSubtypeEs || ''}`
        );
        if (!hay.includes(queryNorm)) return false;
      }

      return true;
    });
  }, [
    allTransactions,
    categoryFilter,
    windowFilter,
    confFilter,
    teamFilter,
    onlyFavorites,
    watchlistIds,
    searchQuery,
    referenceLatestMs,
  ]);

  const visibleTransactions = useMemo(
    () => filteredTransactions.slice(0, visibleLimit),
    [filteredTransactions, visibleLimit]
  );

  const groupedByDate = useMemo(() => {
    const groups: Array<{ date: string; items: NbaTransactionItem[] }> = [];
    const byDate = new Map<string, NbaTransactionItem[]>();
    for (const tx of visibleTransactions) {
      const list = byDate.get(tx.date) || [];
      list.push(tx);
      byDate.set(tx.date, list);
    }
    for (const [date, items] of byDate.entries()) {
      groups.push({ date, items });
    }
    return groups;
  }, [visibleTransactions]);

  const filteredStats = useMemo(() => {
    let trades = 0;
    let extensions = 0;
    let signings = 0;
    for (const tx of filteredTransactions) {
      if (tx.category === 'trade') trades += 1;
      else if (tx.category === 'extension') extensions += 1;
      else if (tx.category === 'signing' || tx.category === 'conversion' || tx.category === 'two_way') {
        signings += 1;
      }
    }
    return {
      total: filteredTransactions.length,
      trades,
      extensions,
      signings,
    };
  }, [filteredTransactions]);

  const hasActiveFilters =
    categoryFilter !== 'all' ||
    windowFilter !== 'season' ||
    confFilter !== 'all' ||
    teamFilter !== 'all' ||
    onlyFavorites ||
    searchQuery.trim().length > 0;

  const handleResetFilters = () => {
    setCategoryFilter('all');
    setWindowFilter('season');
    setConfFilter('all');
    setTeamFilter('all');
    setOnlyFavorites(false);
    setSearchQuery('');
    setVisibleLimit(45);
  };

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="p-4 space-y-2 animate-pulse">
              <div className="h-3 w-28 bg-[#1E293B] rounded" />
              <div className="h-7 w-16 bg-[#1E293B] rounded" />
              <div className="h-3 w-36 bg-[#1E293B] rounded" />
            </div>
          ))}
        </div>
        <div className="space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-32 bg-[#131C2E] border border-[#1E293B] rounded-lg p-5 animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (errorMsg && !data) {
    return (
      <div className="bg-[#131C2E] border border-rose-500/30 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              No se pudo cargar el Centro de Fichajes NBA
            </h3>
            <p className="text-xs text-slate-400 mt-1">{errorMsg}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="h-9 px-4 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Reintentar</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Market Pulse KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
        <div className="p-4">
          <div className="text-xs text-slate-400">Movimientos filtrados</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-100 mt-1">
            {filteredStats.total}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            De {data?.summary.totalTransactions || 0} archivados en 2026–27
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Traspasos cerrados</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-orange-400 mt-1">
            {filteredStats.trades}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Con desglose multibanda y enlace a Trade Machine
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Renovaciones y extensiones</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-emerald-400 mt-1">
            {filteredStats.extensions}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {filteredStats.signings} fichajes y acuerdos Two-Way en vista
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Última actualización</div>
          <div className="font-mono tabular-nums text-lg font-bold text-sky-400 mt-1.5">
            {data?.summary.latestDate ? formatTransactionDateEs(data.summary.latestDate) : '—'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1 truncate">
            {data?.source || 'NBA.com + ESPN'}
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-3.5">
        {/* Row 1: Category Segmented Buttons + Window Filter */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Filtrar por tipo de movimiento"
            className="flex items-center gap-1 flex-wrap"
          >
            {CATEGORY_FILTER_OPTIONS.map((opt) => {
              const active = categoryFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setCategoryFilter(opt.id);
                    setVisibleLimit(45);
                  }}
                  className={`h-8 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${
                    active
                      ? 'bg-orange-500 text-slate-950 font-semibold'
                      : 'bg-[#0B1120]/70 text-slate-300 hover:bg-[#1E293B] hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <div
              role="group"
              aria-label="Ventana temporal"
              className="inline-flex items-center bg-[#0B1120]/80 border border-[#1E293B] rounded-md p-0.5"
            >
              {WINDOW_FILTER_OPTIONS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    setWindowFilter(w.id);
                    setVisibleLimit(45);
                  }}
                  className={`h-7 px-2.5 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    windowFilter === w.id
                      ? 'bg-[#1E293B] text-slate-100 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              aria-label="Actualizar movimientos de mercado"
              className="h-8 px-3 rounded-md border border-[#334155] bg-[#0B1120]/60 hover:bg-[#1E293B] text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Actualizar</span>
            </button>
          </div>
        </div>

        {/* Row 2: Search, Team, Conference, Favorites */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 pt-2.5 border-t border-[#1E293B]/80">
          <div className="relative lg:col-span-5">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleLimit(45);
              }}
              placeholder="Buscar jugador, equipo, ronda o tipo (ej. buyout, extension)..."
              aria-label="Buscar movimientos de mercado"
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#0B1120] border border-[#1E293B] text-xs text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
            />
          </div>

          <div className="lg:col-span-3">
            <select
              value={teamFilter}
              onChange={(e) => {
                setTeamFilter(e.target.value);
                setVisibleLimit(45);
              }}
              aria-label="Filtrar por franquicia NBA"
              className="w-full h-9 px-3 rounded-lg bg-[#0B1120] border border-[#1E293B] text-xs text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
            >
              <option value="all">Todas las franquicias (30)</option>
              {ALL_TEAMS_SORTED.map((t) => (
                <option key={t.abbr} value={t.abbr}>
                  {t.name} ({t.abbr})
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 flex items-center bg-[#0B1120] border border-[#1E293B] rounded-lg p-0.5">
            {(['all', 'East', 'West'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setConfFilter(c);
                  setVisibleLimit(45);
                }}
                className={`flex-1 h-8 rounded-md text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  confFilter === c
                    ? 'bg-[#1E293B] text-slate-100 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {c === 'all' ? 'Liga' : c === 'East' ? 'Este' : 'Oeste'}
              </button>
            ))}
          </div>

          <div className="lg:col-span-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setOnlyFavorites((prev) => !prev);
                setVisibleLimit(45);
              }}
              aria-pressed={onlyFavorites}
              className={`flex-1 h-9 px-3 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                onlyFavorites
                  ? 'border-amber-400/50 bg-amber-500/15 text-amber-300 font-semibold'
                  : 'border-[#1E293B] bg-[#0B1120] text-slate-300 hover:bg-[#1E293B]'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${onlyFavorites ? 'fill-amber-400 text-amber-400' : ''}`} />
              <span>Mi NBA ({favoritesCountInSeason})</span>
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                aria-label="Restablecer filtros del mercado"
                title="Restablecer filtros"
                className="h-9 w-9 rounded-lg border border-[#334155] bg-[#0B1120] hover:bg-[#1E293B] text-slate-300 inline-flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Empty State */}
      {groupedByDate.length === 0 ? (
        <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-10 text-center space-y-3">
          <div className="text-sm font-semibold text-slate-200">
            No hay movimientos que coincidan con estos filtros
          </div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {onlyFavorites && watchlistIds.size === 0
              ? 'Todavía no tienes franquicias ni jugadores marcados en Mi NBA. Añade favoritos o desactiva el filtro.'
              : 'Amplía la ventana temporal a toda la temporada 2026–27 o limpia el buscador para ver todo el archivo.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="h-9 px-4 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Ver todos los movimientos</span>
            </button>
          )}
        </div>
      ) : (
        /* Chronological Market Feed Grouped by Date */
        <div className="space-y-6">
          {groupedByDate.map((group, groupIdx) => (
            <section key={group.date} className="space-y-3">
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#1E293B]">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <span className="capitalize">{formatTransactionDateEs(group.date)}</span>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="text-slate-400 font-normal font-mono tabular-nums">
                    {group.items.length} movimiento{group.items.length === 1 ? '' : 's'}
                  </span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  {group.date}
                </span>
              </div>

              <div className="space-y-3">
                {group.items.map((tx, itemIdx) => {
                  if (tx.category === 'trade' && tx.tradeBreakdown) {
                    return (
                      <TradeBreakdownCard
                        key={tx.id}
                        transaction={tx}
                        defaultExpanded={groupIdx < 3 && itemIdx < 3}
                        onInspectEntity={onInspectEntity}
                        onOpenCapSheet={onOpenCapSheet}
                        onOpenInTradeMachine={onOpenInTradeMachine}
                        onOpenFuturePicks={onOpenFuturePicks}
                      />
                    );
                  }

                  const catMeta = getTransactionCategoryMeta(tx.category);
                  const teamMeta = NBA_TEAMS_MAP[tx.primaryTeamAbbr];
                  const leadPlayer = tx.players[0] || null;
                  const teamCapSnap = tx.teamCapSnapshots?.[0] || null;
                  const capTierMeta = teamCapSnap
                    ? getCbaTierVisualMeta(teamCapSnap.cbaTier)
                    : null;

                  return (
                    <article
                      key={tx.id}
                      className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-2.5 transition-colors hover:border-[#334155]"
                    >
                      {/* Top Row: Team Logo + Metadata + Quick Actions */}
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => {
                              if (teamMeta) onInspectEntity('team', teamMeta.id);
                            }}
                            onMouseEnter={(e) => {
                              if (teamMeta) {
                                showPreview(
                                  {
                                    type: 'team',
                                    id: teamMeta.id,
                                    name: teamMeta.name,
                                    abbr: tx.primaryTeamAbbr,
                                  },
                                  e.currentTarget
                                );
                              }
                            }}
                            onMouseLeave={hidePreview}
                            aria-label={`Ver ficha de ${teamMeta?.name || tx.primaryTeamAbbr}`}
                            className="shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                          >
                            <TeamLogo abbr={tx.primaryTeamAbbr} size="sm" />
                          </button>

                          {/* Unboxed metadata line */}
                          <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-slate-400 min-w-0">
                            <span className={`font-semibold ${catMeta.textClass}`}>
                              {tx.categoryLabelEs}
                            </span>
                            {tx.contractTerms?.contractSubtypeEs && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-slate-300">
                                  {tx.contractTerms.contractSubtypeEs}
                                </span>
                              </>
                            )}
                            {tx.contractTerms?.years && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums text-slate-200">
                                  {tx.contractTerms.years} año{tx.contractTerms.years === 1 ? '' : 's'}
                                </span>
                              </>
                            )}
                            {tx.contractTerms?.totalValueUsd && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums text-emerald-400 font-semibold">
                                  {formatSalaryCompact(tx.contractTerms.totalValueUsd)}
                                </span>
                              </>
                            )}
                            {tx.contractTerms?.avgAnnualUsd && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums text-slate-300">
                                  {formatSalaryShort(tx.contractTerms.avgAnnualUsd)}/año
                                </span>
                              </>
                            )}
                            {tx.contractTerms?.optionType && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono text-amber-400">
                                  {tx.contractTerms.optionType}
                                </span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>{tx.sourceLabel}</span>
                          </div>
                        </div>

                        {/* Quick Cross-Actions */}
                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          <button
                            type="button"
                            onClick={() => onOpenCapSheet(tx.primaryTeamAbbr)}
                            className="h-8 px-2.5 rounded-md border border-[#334155] bg-[#0B1120]/60 hover:bg-[#1E293B] text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                          >
                            <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Cap {tx.primaryTeamAbbr}</span>
                          </button>

                          {leadPlayer && (
                            <button
                              type="button"
                              onClick={() => onOpenInTradeMachine(tx)}
                              className="h-8 px-2.5 rounded-md border border-[#334155] bg-[#0B1120]/60 hover:bg-[#1E293B] text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                            >
                              <ArrowLeftRight className="w-3.5 h-3.5 text-orange-400" />
                              <span>Simular Trade</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Full-Width Headline & Summary */}
                      <div className="space-y-1 w-full">
                        <h4 className="text-sm sm:text-[15px] font-bold text-slate-100 leading-snug w-full">
                          {tx.headlineEs}
                        </h4>
                        <p className="text-xs sm:text-[13px] text-slate-300 leading-relaxed w-full">
                          {tx.summaryEs}
                        </p>
                      </div>

                      {/* Linked Players with Verified/Estimated Salaries + Post-Move Team Cap Margin */}
                      <div className="pt-2 border-t border-[#1E293B]/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        {tx.players.length > 0 && (
                          <div className="flex items-center flex-wrap gap-3">
                            {tx.players.map((p, pIdx) => (
                              <div
                                key={`${tx.id}-p-${pIdx}-${p.name}`}
                                className="inline-flex items-center gap-1.5 text-xs"
                              >
                                <PlayerAvatar
                                  name={p.name}
                                  playerId={p.playerId || undefined}
                                  teamAbbr={tx.primaryTeamAbbr}
                                  size="xs"
                                />
                                {p.playerId ? (
                                  <button
                                    type="button"
                                    onClick={() => onInspectEntity('player', p.playerId!)}
                                    onMouseEnter={(e) =>
                                      showPreview(
                                        {
                                          type: 'player',
                                          id: p.playerId!,
                                          name: p.name,
                                          abbr: tx.primaryTeamAbbr,
                                        },
                                        e.currentTarget
                                      )
                                    }
                                    onMouseLeave={hidePreview}
                                    className="font-semibold text-sky-400 hover:text-sky-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded"
                                  >
                                    {p.name}
                                  </button>
                                ) : (
                                  <span className="font-semibold text-slate-200">{p.name}</span>
                                )}
                                {p.salary2026_27 != null && (
                                  <span className="text-[11px] font-mono tabular-nums text-slate-300">
                                    · Salario 26-27:{' '}
                                    <span className="font-semibold text-slate-100">
                                      {p.salarySource === 'cba_estimate' ? '~' : ''}
                                      {formatSalaryShort(p.salary2026_27)}
                                    </span>
                                    {p.salarySource === 'cba_estimate' && (
                                      <span className="text-slate-400"> (est. CBA)</span>
                                    )}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {teamCapSnap && capTierMeta && (
                          <div className="text-[11px] font-mono tabular-nums text-slate-400 flex items-center flex-wrap gap-x-1.5 gap-y-0.5 sm:justify-end">
                            <span className="text-slate-300 font-semibold">
                              {teamCapSnap.teamAbbr} · Nómina {formatSalaryCompact(teamCapSnap.activePayroll)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className={capTierMeta.textClass}>
                              {teamCapSnap.capStatusSummaryEs}
                            </span>
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}

          {/* Load More Pagination */}
          {filteredTransactions.length > visibleLimit && (
            <div className="pt-2 flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + 45)}
                className="h-9 px-5 rounded-lg border border-[#334155] bg-[#131C2E] hover:bg-[#1E293B] text-slate-100 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
              >
                Mostrar más movimientos ({filteredTransactions.length - visibleLimit} restantes)
              </button>
              <button
                type="button"
                onClick={onOpenFuturePicks}
                className="text-xs text-sky-400 hover:text-sky-300 inline-flex items-center gap-1"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Consultar inventario de Rondas Futuras (2027–2033)</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
