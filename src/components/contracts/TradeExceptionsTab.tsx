import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Clock,
  ExternalLink,
  Filter,
  Info,
  Lock,
  Search,
  ShieldCheck,
  Star,
  Ticket,
  X,
} from 'lucide-react';
import type {
  LeagueContractsPayload,
  TradeExceptionRecord,
} from '../../types/nba';
import {
  formatSalaryCompact,
  formatSalaryShort,
  getCbaTierVisualMeta,
} from '../../utils/contractsClient';
import {
  TPE_ALERT_MAX_DAYS,
  TPE_ALERT_MIN_AMOUNT,
  TPE_CBA_ALLOWANCE,
  computeTpeLifeRemainingPct,
  flattenLeagueTradeExceptions,
  formatTpeDateEs,
  summarizeLeagueTradeExceptions,
} from '../../utils/tradeExceptionsEngine';
import { normalizeSearchText } from '../../utils/analytics';
import { TeamLogo, PlayerAvatar } from '../NbaVisuals';
import { StickyTableScrollContainer } from '../StickyTableScrollContainer';
import { useHoverPreview } from '../../context/HoverPreviewContext';

type TpeSortMode = 'amount_desc' | 'expiry_asc' | 'team_asc';
type TpeEligibilityFilter = 'all' | 'usable' | 'blocked';

interface TradeExceptionsTabProps {
  contractsData: LeagueContractsPayload | null;
  watchlistIds: Set<string>;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onOpenCapSheet: (teamAbbr: string) => void;
  onUseInTradeMachine: (tpe: TradeExceptionRecord) => void;
  onOpenTransactionsCenter: () => void;
}

export function TradeExceptionsTab({
  contractsData,
  watchlistIds,
  onInspectEntity,
  onOpenCapSheet,
  onUseInTradeMachine,
  onOpenTransactionsCenter,
}: TradeExceptionsTabProps) {
  const { showPreview, hidePreview } = useHoverPreview();

  const [searchQuery, setSearchQuery] = useState('');
  const [confFilter, setConfFilter] = useState<'all' | 'East' | 'West'>('all');
  const [eligibilityFilter, setEligibilityFilter] =
    useState<TpeEligibilityFilter>('all');
  const [minAmountFilter, setMinAmountFilter] = useState<number>(0);
  const [onlyMyNba, setOnlyMyNba] = useState<boolean>(false);
  const [onlyExpiringSoon, setOnlyExpiringSoon] = useState<boolean>(false);
  const [sortMode, setSortMode] = useState<TpeSortMode>('amount_desc');

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const teamMetaByAbbr = useMemo(() => {
    const map = new Map<
      string,
      { teamId: string; logoUrl?: string; teamName: string }
    >();
    for (const t of contractsData?.teams || []) {
      map.set(t.teamAbbr.toUpperCase(), {
        teamId: t.teamId,
        logoUrl: t.logoUrl,
        teamName: t.teamName,
      });
    }
    return map;
  }, [contractsData]);

  const allExceptions = useMemo(
    () => flattenLeagueTradeExceptions(contractsData),
    [contractsData]
  );

  const summary = useMemo(
    () =>
      contractsData?.tradeExceptionsSummary ||
      summarizeLeagueTradeExceptions(allExceptions),
    [contractsData, allExceptions]
  );

  const watchlistTeamKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const id of watchlistIds) {
      keys.add(id.toLowerCase());
    }
    return keys;
  }, [watchlistIds]);

  const hasWatchlist = watchlistIds.size > 0;

  const filteredExceptions = useMemo(() => {
    const qNorm = normalizeSearchText(searchQuery);
    const list = allExceptions.filter((ex) => {
      if (confFilter !== 'all' && ex.conference !== confFilter) return false;
      if (eligibilityFilter === 'usable' && ex.cbaEligibility !== 'usable') {
        return false;
      }
      if (eligibilityFilter === 'blocked' && ex.cbaEligibility === 'usable') {
        return false;
      }
      if (minAmountFilter > 0 && ex.amount < minAmountFilter) return false;
      if (onlyExpiringSoon && ex.daysRemaining > TPE_ALERT_MAX_DAYS) {
        return false;
      }
      if (onlyMyNba && hasWatchlist) {
        const meta = teamMetaByAbbr.get(ex.teamAbbr.toUpperCase());
        const matchTeam =
          watchlistTeamKeys.has(ex.teamAbbr.toLowerCase()) ||
          (meta?.teamId && watchlistTeamKeys.has(meta.teamId.toLowerCase())) ||
          watchlistTeamKeys.has(`team:${ex.teamAbbr.toLowerCase()}`) ||
          (meta?.teamId &&
            watchlistTeamKeys.has(`team:${meta.teamId.toLowerCase()}`));
        const matchPlayer =
          Boolean(ex.originPlayerId) &&
          (watchlistTeamKeys.has(ex.originPlayerId!.toLowerCase()) ||
            watchlistTeamKeys.has(`player:${ex.originPlayerId!.toLowerCase()}`));
        if (!matchTeam && !matchPlayer) return false;
      }
      if (qNorm) {
        const hay = normalizeSearchText(
          `${ex.teamAbbr} ${ex.teamName} ${ex.originPlayerName || ''} ${ex.originFromTeamAbbr || ''} ${ex.originFromTeamName || ''} ${ex.originSummaryEs}`
        );
        if (!hay.includes(qNorm)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortMode === 'amount_desc') {
      sorted.sort((a, b) =>
        b.amount !== a.amount
          ? b.amount - a.amount
          : a.daysRemaining - b.daysRemaining
      );
    } else if (sortMode === 'expiry_asc') {
      sorted.sort((a, b) =>
        a.daysRemaining !== b.daysRemaining
          ? a.daysRemaining - b.daysRemaining
          : b.amount - a.amount
      );
    } else {
      sorted.sort((a, b) =>
        a.teamName !== b.teamName
          ? a.teamName.localeCompare(b.teamName, 'es')
          : b.amount - a.amount
      );
    }
    return sorted;
  }, [
    allExceptions,
    confFilter,
    eligibilityFilter,
    minAmountFilter,
    onlyExpiringSoon,
    onlyMyNba,
    hasWatchlist,
    watchlistTeamKeys,
    teamMetaByAbbr,
    searchQuery,
    sortMode,
  ]);

  const hasActiveFilters =
    Boolean(searchQuery) ||
    confFilter !== 'all' ||
    eligibilityFilter !== 'all' ||
    minAmountFilter > 0 ||
    onlyMyNba ||
    onlyExpiringSoon;

  const resetFilters = () => {
    setSearchQuery('');
    setConfFilter('all');
    setEligibilityFilter('all');
    setMinAmountFilter(0);
    setOnlyMyNba(false);
    setOnlyExpiringSoon(false);
  };

  return (
    <div className="space-y-4">
      {/* 4-Column TPE KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
        <div className="p-4">
          <div className="text-xs text-slate-400">Trade Exceptions activas</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-2xl font-bold text-slate-100">
              {summary.totalActiveCount}
            </span>
            <span className="text-xs text-slate-400">
              en {summary.teamsWithExceptionsCount} equipos
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            {summary.usableCount} utilizables · {summary.blockedByApronCount} bloqueadas Apron
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Capital total en TPEs</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-2xl font-bold text-emerald-400">
              {formatSalaryCompact(summary.totalActiveAmount)}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            Utilizable hoy: {formatSalaryCompact(summary.usableAmount)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Mayor TPE vigente</div>
          {summary.largestException ? (
            <>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono tabular-nums text-2xl font-bold text-orange-400">
                  {formatSalaryShort(summary.largestException.amount)}
                </span>
                <span className="text-xs font-bold text-slate-200 font-mono">
                  {summary.largestException.teamAbbr}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 mt-1 truncate">
                {summary.largestException.originPlayerName
                  ? `${summary.largestException.originPlayerName} · `
                  : ''}
                Caduca {formatTpeDateEs(summary.largestException.expirationDate)}
              </div>
            </>
          ) : (
            <div className="mt-1 text-sm font-mono text-slate-500">—</div>
          )}
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Próximas a caducar (≤30d)</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span
              className={`font-mono tabular-nums text-2xl font-bold ${
                summary.expiringCritical7dCount > 0
                  ? 'text-rose-400'
                  : summary.expiringSoon30dCount > 0
                  ? 'text-amber-300'
                  : 'text-slate-300'
              }`}
            >
              {summary.expiringSoon30dCount}
            </span>
            <span className="text-xs text-slate-400">
              {summary.alertCandidatesCount > 0
                ? `(${summary.alertCandidatesCount} ≥$5M)`
                : 'vigentes'}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {summary.expiringCritical7dCount > 0
              ? `${summary.expiringCritical7dCount} en ventana crítica (≤7 días)`
              : 'Alertas automáticas activas (<30d y ≥$5M)'}
          </div>
        </div>
      </div>

      {/* Filter & Sort Toolbar */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[210px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar equipo, jugador origen o rival..."
              aria-label="Buscar Trade Exceptions"
              className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#0B1120] border border-[#1E293B] text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 focus:border-orange-500/60"
            />
          </div>

          <select
            aria-label="Filtrar por conferencia"
            value={confFilter}
            onChange={(e) =>
              setConfFilter(e.target.value as 'all' | 'East' | 'West')
            }
            className="h-9 px-2.5 rounded-lg bg-[#0B1120] border border-[#1E293B] text-xs text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75"
          >
            <option value="all">Conferencia: Todas</option>
            <option value="East">Conferencia Este</option>
            <option value="West">Conferencia Oeste</option>
          </select>

          <select
            aria-label="Filtrar por disponibilidad CBA"
            value={eligibilityFilter}
            onChange={(e) =>
              setEligibilityFilter(e.target.value as TpeEligibilityFilter)
            }
            className="h-9 px-2.5 rounded-lg bg-[#0B1120] border border-[#1E293B] text-xs text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75"
          >
            <option value="all">CBA: Todas</option>
            <option value="usable">Solo utilizables</option>
            <option value="blocked">Bloqueadas por Apron</option>
          </select>

          <select
            aria-label="Filtrar por importe mínimo"
            value={minAmountFilter}
            onChange={(e) => setMinAmountFilter(Number(e.target.value))}
            className="h-9 px-2.5 rounded-lg bg-[#0B1120] border border-[#1E293B] text-xs text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75"
          >
            <option value={0}>Importe: Todos</option>
            <option value={2_000_000}>≥ $2M</option>
            <option value={5_000_000}>≥ $5M</option>
            <option value={10_000_000}>≥ $10M</option>
          </select>

          <select
            aria-label="Ordenar Trade Exceptions"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as TpeSortMode)}
            className="h-9 px-2.5 rounded-lg bg-[#0B1120] border border-[#1E293B] text-xs text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75"
          >
            <option value="amount_desc">Orden: Mayor importe</option>
            <option value="expiry_asc">Orden: Caducidad más próxima</option>
            <option value="team_asc">Orden: Franquicia A–Z</option>
          </select>

          <button
            type="button"
            onClick={() => setOnlyExpiringSoon((prev) => !prev)}
            aria-pressed={onlyExpiringSoon}
            className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              onlyExpiringSoon
                ? 'bg-amber-500/20 border-amber-400/60 text-amber-300'
                : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:border-slate-500'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            ≤30 días
          </button>

          {hasWatchlist && (
            <button
              type="button"
              onClick={() => setOnlyMyNba((prev) => !prev)}
              aria-pressed={onlyMyNba}
              className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                onlyMyNba
                  ? 'bg-orange-500/20 border-orange-500/60 text-orange-300'
                  : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:border-slate-500'
              }`}
            >
              <Star className="w-3.5 h-3.5" />
              Solo Mi NBA
            </button>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="h-9 px-2.5 rounded-lg bg-[#0B1120] border border-[#1E293B] hover:border-rose-500/50 text-xs text-slate-300 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              Limpiar
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 pt-1 border-t border-[#1E293B]/60">
          <div className="inline-flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-500" />
            <span>
              Mostrando{' '}
              <strong className="text-slate-200 font-mono tabular-nums">
                {filteredExceptions.length}
              </strong>{' '}
              de{' '}
              <strong className="text-slate-200 font-mono tabular-nums">
                {allExceptions.length}
              </strong>{' '}
              Trade Exceptions activas oficiales (excluye MLE, Bi-Annual y Room)
            </span>
          </div>
          <span className="font-mono tabular-nums text-slate-500">
            Margen CBA de absorción: Importe + {formatSalaryCompact(TPE_CBA_ALLOWANCE)}
          </span>
        </div>
      </div>

      {/* Main TPE Table */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
        {filteredExceptions.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Ticket className="w-7 h-7 text-slate-500 mx-auto" />
            <p className="text-sm font-semibold text-slate-200">
              {allExceptions.length === 0
                ? 'Sin Trade Exceptions cargadas en el snapshot actual'
                : 'Ninguna Trade Exception coincide con estos filtros'}
            </p>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              {allExceptions.length === 0
                ? 'Pulsa «Actualizar datos» en la cabecera para sincronizar el inventario oficial de las 30 franquicias.'
                : 'Ajusta el importe mínimo, la disponibilidad CBA o limpia la búsqueda para ver todas las excepciones activas.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-2 h-8 px-3.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5"
              >
                Restablecer filtros
              </button>
            )}
          </div>
        ) : (
          <StickyTableScrollContainer>
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-xs text-slate-400 border-b border-[#1E293B] bg-[#0B1120]/60">
                  <th className="py-3 px-3.5 font-semibold sticky-col-first">
                    Franquicia
                  </th>
                  <th className="py-3 px-3 text-right font-semibold">
                    Importe TPE
                  </th>
                  <th className="py-3 px-3 font-semibold min-w-[175px]">
                    Caducidad y vigencia
                  </th>
                  <th className="py-3 px-3 font-semibold min-w-[230px]">
                    Origen del traspaso
                  </th>
                  <th className="py-3 px-3 font-semibold min-w-[165px]">
                    Estado CBA 2023
                  </th>
                  <th className="py-3 px-3.5 text-right font-semibold">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]/60 text-xs">
                {filteredExceptions.map((ex) => {
                  const meta = teamMetaByAbbr.get(ex.teamAbbr.toUpperCase());
                  const partnerMeta = ex.originFromTeamAbbr
                    ? teamMetaByAbbr.get(ex.originFromTeamAbbr.toUpperCase())
                    : undefined;
                  const tierMeta = getCbaTierVisualMeta(ex.cbaTier);
                  const lifePct = computeTpeLifeRemainingPct(
                    ex.createdDate,
                    ex.expirationDate,
                    todayIso
                  );
                  const isAlertCandidate =
                    ex.amount >= TPE_ALERT_MIN_AMOUNT &&
                    ex.daysRemaining >= 0 &&
                    ex.daysRemaining <= TPE_ALERT_MAX_DAYS;
                  const urgencyTextClass =
                    ex.urgency === 'expiring_7d'
                      ? 'text-rose-400'
                      : ex.urgency === 'expiring_30d'
                      ? 'text-amber-300'
                      : 'text-emerald-400';
                  const urgencyBarClass =
                    ex.urgency === 'expiring_7d'
                      ? 'bg-rose-500'
                      : ex.urgency === 'expiring_30d'
                      ? 'bg-amber-400'
                      : 'bg-emerald-500';
                  const isUsable = ex.cbaEligibility === 'usable';

                  return (
                    <tr
                      key={ex.id}
                      className="hover:bg-[#182338]/60 transition-colors"
                    >
                      {/* Franchise */}
                      <td className="py-3 px-3.5 sticky-col-first">
                        <div className="flex items-center gap-2.5">
                          <TeamLogo
                            abbr={ex.teamAbbr}
                            teamId={meta?.teamId || ''}
                            logoUrl={meta?.logoUrl}
                            size="sm"
                            framed
                          />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onOpenCapSheet(ex.teamAbbr)}
                              className="font-semibold text-slate-100 hover:text-orange-300 text-left truncate block"
                            >
                              {ex.teamName}
                            </button>
                            <div className="text-[11px] flex items-center gap-1.5 text-slate-400">
                              <span className="font-mono font-semibold text-slate-300">
                                {ex.teamAbbr}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className={tierMeta.textClass}>
                                {tierMeta.shortLabel}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Amount */}
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="font-mono tabular-nums text-sm font-bold text-slate-100">
                          {formatSalaryShort(ex.amount)}
                        </div>
                        <div
                          className="font-mono tabular-nums text-[10px] text-slate-400"
                          title="Tope máximo de contrato entrante absorbible con esta TPE (+$250K CBA)"
                        >
                          Máx {formatSalaryShort(ex.amount + TPE_CBA_ALLOWANCE)}
                        </div>
                      </td>

                      {/* Expiration + Life Bar */}
                      <td className="py-3 px-3">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                          <span className="text-slate-200 font-semibold">
                            {formatTpeDateEs(ex.expirationDate)}
                          </span>
                          <span className={`font-bold ${urgencyTextClass}`}>
                            {ex.daysRemaining === 0
                              ? 'Caduca hoy'
                              : `${ex.daysRemaining}d`}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full bg-[#1E293B] rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${urgencyBarClass}`}
                            style={{ width: `${Math.max(4, lifePct)}%` }}
                          />
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                          <span className="font-mono tabular-nums">
                            Creada {formatTpeDateEs(ex.createdDate)}
                          </span>
                          {isAlertCandidate && (
                            <span className="text-amber-300 font-semibold inline-flex items-center gap-0.5">
                              <AlertTriangle className="w-2.5 h-2.5" />
                              Alerta
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Origin */}
                      <td className="py-3 px-3">
                        <div className="flex items-start gap-2.5">
                          {ex.originPlayerName ? (
                            <PlayerAvatar
                              playerId={ex.originPlayerId}
                              name={ex.originPlayerName}
                              headshotUrl={ex.originPlayerHeadshot}
                              teamAbbr={ex.originFromTeamAbbr || ex.teamAbbr}
                              size="sm"
                            />
                          ) : ex.originFromTeamAbbr ? (
                            <TeamLogo
                              abbr={ex.originFromTeamAbbr}
                              teamId={partnerMeta?.teamId || ''}
                              logoUrl={partnerMeta?.logoUrl}
                              size="sm"
                              framed
                            />
                          ) : null}
                          <div className="min-w-0 space-y-0.5">
                            {ex.originPlayerName ? (
                              ex.originPlayerId ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onInspectEntity('player', ex.originPlayerId!)
                                  }
                                  onMouseEnter={(e) =>
                                    showPreview(
                                      {
                                        type: 'player',
                                        id: ex.originPlayerId || undefined,
                                        name: ex.originPlayerName!,
                                        abbr: ex.originFromTeamAbbr || ex.teamAbbr,
                                      },
                                      e.currentTarget
                                    )
                                  }
                                  onMouseLeave={hidePreview}
                                  className="font-semibold text-slate-100 hover:text-orange-300 text-left truncate block"
                                >
                                  {ex.originPlayerName}
                                </button>
                              ) : (
                                <div className="font-semibold text-slate-200 truncate">
                                  {ex.originPlayerName}
                                </div>
                              )
                            ) : (
                              <div className="font-medium text-slate-200 truncate">
                                {ex.originSummaryEs}
                              </div>
                            )}

                            <div className="text-[11px] text-slate-400 flex items-center gap-1.5 flex-wrap">
                              {ex.originFromTeamAbbr ? (
                                <span>
                                  Traspaso con{' '}
                                  <strong className="text-slate-300 font-mono">
                                    {ex.originFromTeamAbbr}
                                  </strong>
                                </span>
                              ) : (
                                <span>Traspaso oficial NBA</span>
                              )}
                              {ex.originTradeId && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <button
                                    type="button"
                                    onClick={onOpenTransactionsCenter}
                                    className="text-orange-300 hover:text-orange-200 inline-flex items-center gap-0.5 font-medium"
                                  >
                                    Ver traspaso
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* CBA Eligibility */}
                      <td className="py-3 px-3">
                        {isUsable ? (
                          <div className="space-y-0.5">
                            <div className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>Utilizable</span>
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Activa Hard Cap 1er Apron
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-0.5" title={ex.cbaEligibilityNoteEs}>
                            <div className="inline-flex items-center gap-1 text-rose-400 font-semibold">
                              <Lock className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {ex.cbaEligibility === 'blocked_second_apron'
                                  ? 'Bloqueada (2º Apron)'
                                  : 'Bloqueada (1er Apron)'}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Prohibida por CBA 2023
                            </div>
                          </div>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenCapSheet(ex.teamAbbr)}
                            className="h-7 px-2.5 rounded-md bg-[#0B1120] border border-[#1E293B] hover:border-slate-500 text-[11px] font-medium text-slate-200 transition-colors"
                          >
                            Cap Sheet
                          </button>
                          <button
                            type="button"
                            onClick={() => onUseInTradeMachine(ex)}
                            title={
                              isUsable
                                ? 'Abrir Trade Machine con esta franquicia y su TPE lista para asignar'
                                : 'Abrir Trade Machine (la regla CBA validará el bloqueo del Apron)'
                            }
                            className={`h-7 px-2.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                              isUsable
                                ? 'bg-orange-500 hover:bg-orange-400 text-slate-950'
                                : 'bg-[#0B1120] border border-rose-500/40 text-rose-300 hover:border-rose-400'
                            }`}
                          >
                            <ArrowLeftRight className="w-3 h-3" />
                            Usar en Trade
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </StickyTableScrollContainer>
        )}
      </div>

      {/* CBA Reference Strip */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5 flex items-start gap-2.5 text-xs text-slate-400">
        <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-slate-200">Reglas CBA 2023 para Trade Exceptions (TPE):</strong>{' '}
          caducan exactamente al año natural del traspaso que las originó · absorben contratos de hasta{' '}
          <span className="font-mono tabular-nums text-slate-200">importe + $250K</span> sin enviar salario a cambio ·{' '}
          <strong className="text-slate-300">no pueden combinarse</strong> con salarios salientes ni con otras TPEs para un mismo contrato ·{' '}
          los equipos sobre el <strong className="text-slate-300">1er o 2º Apron</strong> no pueden usarlas, y emplear una TPE preexistente activa un{' '}
          <strong className="text-amber-300">Hard Cap al 1er Apron</strong> durante toda la temporada.
        </p>
      </div>
    </div>
  );
}

export default TradeExceptionsTab;
