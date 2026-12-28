import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type {
  CbaSeasonThresholds,
  PlayerSummary,
  RosterPlayerItem,
  SearchPlayerResult,
  TeamCapSheet,
  TeamSummary,
} from '../../types/nba';
import {
  formatSalaryCompact,
  formatSalaryExact,
  formatSalaryShort,
  getCbaTierVisualMeta,
} from '../../utils/contractsClient';
import {
  ROSTER_CONTRACT_SEASONS,
  buildTeamRosterContractMatrix,
  filterAndSortRosterContracts,
  type MergedRosterContractRow,
  type RosterContractFilterMode,
  type RosterContractSeasonKey,
  type RosterContractSortKey,
} from '../../utils/teamRosterContractsEngine';
import {
  buildTeamRosterContractsPng,
  buildTeamRosterContractsSocialConfig,
} from '../../utils/exportTeamRosterContractsCard';
import { CountryFlagImg } from '../CountryFlagImg';
import { ExportImageButton } from '../ExportImageButton';
import { PlayerAvatar } from '../NbaVisuals';
import { SocialExportToolbar } from '../standings/SocialExportToolbar';

export interface TeamRosterContractsTabProps {
  team: TeamSummary;
  roster: RosterPlayerItem[];
  loadingRoster: boolean;
  teamPlayers: PlayerSummary[];
  teamCapSheet: TeamCapSheet | null;
  thresholds: CbaSeasonThresholds | null;
  contractsLoading?: boolean;
  contractsError?: string | null;
  onRetryContracts?: () => void;
  onSelectRosterPlayer: (item: SearchPlayerResult) => Promise<void> | void;
  onOpenTeamCapSheet?: (teamAbbr: string) => void;
  onOpenTeamMultiYearCapSheet?: (teamAbbr: string) => void;
}

const SHORT_SEASON_LABEL: Record<RosterContractSeasonKey, string> = {
  '2026-27': '26-27',
  '2027-28': '27-28',
  '2028-29': '28-29',
  '2029-30': '29-30',
};

const SEASON_SORT_KEY: Record<RosterContractSeasonKey, RosterContractSortKey> = {
  '2026-27': 'salary2627',
  '2027-28': 'salary2728',
  '2028-29': 'salary2829',
  '2029-30': 'salary2930',
};

function renderYearSalaryCell(
  row: MergedRosterContractRow,
  season: RosterContractSeasonKey
) {
  const cell = row.yearly[season];
  if (cell.salary === null) {
    return (
      <span className="font-mono tabular-nums text-slate-600 select-none">—</span>
    );
  }

  const isPO = cell.option === 'PO';
  const isTO = cell.option === 'TO';
  const is2W = cell.option === 'TWO_WAY' || row.isTwoWay;

  const amountTone = isPO
    ? 'text-amber-300 font-semibold'
    : isTO
    ? 'text-sky-300 font-semibold'
    : is2W
    ? 'text-slate-400'
    : season === '2026-27'
    ? 'text-slate-100 font-semibold'
    : 'text-slate-200';

  const tooltip = isPO
    ? `${formatSalaryExact(cell.salary)} · Player Option (${season}): el jugador decide si ejerce este año`
    : isTO
    ? `${formatSalaryExact(cell.salary)} · Team Option (${season}): la franquicia decide si ejerce este año`
    : is2W
    ? `${formatSalaryExact(cell.salary)} · Contrato Two-Way (${season})`
    : `${formatSalaryExact(cell.salary)} · Garantizado (${season})`;

  return (
    <div
      title={tooltip}
      className="inline-flex flex-col items-end leading-tight font-mono tabular-nums"
    >
      <span className={amountTone}>{formatSalaryCompact(cell.salary)}</span>
      {isPO && (
        <span className="text-[10px] font-semibold text-amber-400 tracking-tight">
          PO
        </span>
      )}
      {isTO && (
        <span className="text-[10px] font-semibold text-sky-400 tracking-tight">
          TO
        </span>
      )}
      {!isPO && !isTO && is2W && (
        <span className="text-[10px] font-medium text-slate-500 tracking-tight">
          2W
        </span>
      )}
    </div>
  );
}

export function TeamRosterContractsTab({
  team,
  roster,
  loadingRoster,
  teamPlayers,
  teamCapSheet,
  thresholds,
  contractsLoading = false,
  contractsError = null,
  onRetryContracts,
  onSelectRosterPlayer,
  onOpenTeamCapSheet,
  onOpenTeamMultiYearCapSheet,
}: TeamRosterContractsTabProps) {
  const [filterMode, setFilterMode] = useState<RosterContractFilterMode>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortKey, setSortKey] = useState<RosterContractSortKey>('salary2627');
  const [sortAsc, setSortAsc] = useState<boolean>(false);
  const [loadingPlayerId, setLoadingPlayerId] = useState<string | null>(null);

  const matrix = useMemo(
    () =>
      buildTeamRosterContractMatrix({
        roster,
        teamCapSheet,
        teamPlayers,
      }),
    [roster, teamCapSheet, teamPlayers]
  );

  const visibleRows = useMemo(
    () =>
      filterAndSortRosterContracts(matrix.rows, {
        filterMode,
        searchQuery,
        sortKey,
        sortAsc,
      }),
    [matrix.rows, filterMode, searchQuery, sortKey, sortAsc]
  );

  const tierMeta = teamCapSheet ? getCbaTierVisualMeta(teamCapSheet.cbaTier) : null;

  const filterLabel =
    filterMode === 'options'
      ? 'Contratos con PO / TO'
      : filterMode === 'expiring'
      ? 'Expirings 2026-27'
      : filterMode === 'two_way'
      ? 'Contratos Two-Way'
      : 'Plantilla completa';

  const handleSort = (nextKey: RosterContractSortKey) => {
    if (sortKey === nextKey) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(nextKey);
      setSortAsc(nextKey === 'name' || nextKey === 'country');
    }
  };

  const renderSortIcon = (key: RosterContractSortKey) => {
    if (sortKey !== key) return null;
    return sortAsc ? (
      <ArrowUp className="w-3 h-3 text-orange-400 inline ml-0.5 shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-orange-400 inline ml-0.5 shrink-0" />
    );
  };

  const handleOpenPlayer = async (row: MergedRosterContractRow) => {
    if (!row.playerId) return;
    setLoadingPlayerId(row.rowKey);
    try {
      await onSelectRosterPlayer({
        id: row.playerId,
        name: row.name,
        teamAbbr: team.abbreviation,
        teamName: team.name,
        position: row.position || '—',
      });
    } finally {
      setLoadingPlayerId(null);
    }
  };

  const isInitialLoading = loadingRoster && contractsLoading && matrix.rows.length === 0;
  const totalFourYearPayroll = ROSTER_CONTRACT_SEASONS.reduce(
    (acc, s) => acc + matrix.summary.totalsBySeason[s],
    0
  );

  return (
    <section className="space-y-4">
      {/* Header + Export / Share Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-100">
            Plantilla y contratos plurianuales · {team.name}
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            Salarios 2026-27 a 2029-30, duración, opciones PO / TO, nacionalidad y mano dominante.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <ExportImageButton
            disabled={visibleRows.length === 0}
            onBuildImage={() =>
              buildTeamRosterContractsPng({
                team,
                teamCapSheet,
                thresholds,
                visibleRows,
                summary: matrix.summary,
                filterLabel,
              })
            }
            label="Compartir"
            title="Descargar o copiar imagen PNG de la plantilla y salarios plurianuales"
          />
          <SocialExportToolbar
            disabled={visibleRows.length === 0}
            onBuildConfig={(format) =>
              buildTeamRosterContractsSocialConfig({
                team,
                teamCapSheet,
                visibleRows,
                summary: matrix.summary,
                format,
              })
            }
          />
        </div>
      </div>

      {/* Executive Cap / Aprons / Options / Expirings Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
        {/* Metric 1: Active Payroll */}
        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] text-slate-400">Masa salarial 2026-27</div>
          <div className="mt-0.5 font-mono tabular-nums text-base sm:text-lg font-bold text-slate-100">
            {teamCapSheet
              ? formatSalaryCompact(teamCapSheet.activePayroll)
              : contractsLoading
              ? 'Cargando...'
              : '—'}
          </div>
          <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400 truncate">
            {teamCapSheet
              ? `${teamCapSheet.capPct.toFixed(0)}% del Cap · ${matrix.summary.standardCount} est. · ${matrix.summary.twoWayCount} 2W`
              : `${matrix.summary.totalPlayers} jugadores en plantilla`}
          </div>
        </div>

        {/* Metric 2: CBA Status & Apron Distance */}
        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] text-slate-400">Situación Cap / Aprons</div>
          <div
            className={`mt-0.5 text-base sm:text-lg font-bold truncate ${
              tierMeta ? tierMeta.textClass : 'text-slate-300'
            }`}
          >
            {tierMeta ? tierMeta.shortLabel : contractsLoading ? 'Cargando...' : 'Sin dato'}
          </div>
          <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400 truncate">
            {teamCapSheet ? (
              teamCapSheet.capSpace > 0 ? (
                <span className="text-emerald-400">
                  Cap Space +{formatSalaryCompact(teamCapSheet.capSpace)}
                </span>
              ) : teamCapSheet.distanceToSecondApron < 0 ? (
                <span className="text-rose-400">
                  +{formatSalaryCompact(Math.abs(teamCapSheet.distanceToSecondApron))} sobre 2º Apron
                </span>
              ) : teamCapSheet.distanceToFirstApron < 0 ? (
                <span className="text-orange-300">
                  +{formatSalaryCompact(Math.abs(teamCapSheet.distanceToFirstApron))} sobre 1er Apron
                </span>
              ) : teamCapSheet.distanceToTax < 0 ? (
                <span className="text-amber-300">
                  +{formatSalaryCompact(Math.abs(teamCapSheet.distanceToTax))} sobre Tax
                </span>
              ) : (
                <span>
                  Margen Tax {formatSalaryCompact(teamCapSheet.distanceToTax)}
                </span>
              )
            ) : (
              'Umbrales CBA 2026-27'
            )}
          </div>
        </div>

        {/* Metric 3: Player Options & Team Options */}
        <button
          type="button"
          onClick={() =>
            setFilterMode((prev) => (prev === 'options' ? 'all' : 'options'))
          }
          className="p-3.5 sm:p-4 text-left hover:bg-[#182338]/70 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-orange-500"
          title="Filtrar jugadores con Player Option o Team Option"
        >
          <div className="text-[11px] text-slate-400">Opciones PO / TO</div>
          <div className="mt-0.5 font-mono tabular-nums text-base sm:text-lg font-bold flex items-baseline gap-2">
            <span className="text-amber-300">{matrix.summary.poPlayersCount} PO</span>
            <span className="text-slate-600 text-xs">·</span>
            <span className="text-sky-300">{matrix.summary.toPlayersCount} TO</span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400 truncate">
            {matrix.summary.optionsPlayersCount}{' '}
            {matrix.summary.optionsPlayersCount === 1
              ? 'jugador con opción futura'
              : 'jugadores con opción futura'}
          </div>
        </button>

        {/* Metric 4: Expirings & Two-Way */}
        <button
          type="button"
          onClick={() =>
            setFilterMode((prev) => (prev === 'expiring' ? 'all' : 'expiring'))
          }
          className="p-3.5 sm:p-4 text-left hover:bg-[#182338]/70 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-orange-500"
          title="Filtrar contratos que terminan en verano de 2027 (Expirings)"
        >
          <div className="text-[11px] text-slate-400">Expirings y Two-Way</div>
          <div className="mt-0.5 font-mono tabular-nums text-base sm:text-lg font-bold flex items-baseline gap-2">
            <span
              className={
                matrix.summary.expiringCount > 0 ? 'text-rose-300' : 'text-slate-200'
              }
            >
              {matrix.summary.expiringCount} EXP
            </span>
            <span className="text-slate-600 text-xs">·</span>
            <span className="text-slate-300">{matrix.summary.twoWayCount} 2W</span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400 truncate">
            Libres en verano 2027 · Contratos 2W
          </div>
        </button>
      </div>

      {/* Non-blocking contracts error banner */}
      {contractsError && !teamCapSheet && (
        <div className="px-3.5 py-2.5 rounded-lg bg-[#131C2E] border border-rose-500/40 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-rose-300 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">
              No se pudieron cargar los salarios CBA ({contractsError}). Se muestra el roster deportivo.
            </span>
          </div>
          {onRetryContracts && (
            <button
              type="button"
              onClick={onRetryContracts}
              className="px-2.5 py-1 rounded-md bg-[#0B1120] border border-[#283548] text-slate-200 hover:text-orange-300 font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Reintentar</span>
            </button>
          )}
        </div>
      )}

      {/* Filter Bar + Search + Quick Cap Sheet Jump */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label="Filtrar plantilla por situación contractual"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0D1526] border border-[#1E293B]"
        >
          {(
            [
              { id: 'all', label: `Todos (${matrix.summary.totalPlayers})` },
              {
                id: 'options',
                label: `PO / TO (${matrix.summary.optionsPlayersCount})`,
              },
              {
                id: 'expiring',
                label: `Expirings (${matrix.summary.expiringCount})`,
              },
              {
                id: 'two_way',
                label: `Two-Way (${matrix.summary.twoWayCount})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filterMode === tab.id}
              onClick={() => setFilterMode(tab.id)}
              className={`min-h-[30px] px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                filterMode === tab.id
                  ? 'bg-orange-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-none sm:w-48">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar jugador, país, mano..."
              aria-label="Buscar jugador por nombre, país o mano dominante"
              className="w-full min-h-[34px] pl-8 pr-7 py-1 text-xs rounded-lg bg-[#0B1120] border border-[#1E293B] text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {(onOpenTeamMultiYearCapSheet || onOpenTeamCapSheet) && (
            <button
              type="button"
              onClick={() =>
                (onOpenTeamMultiYearCapSheet || onOpenTeamCapSheet)?.(
                  team.abbreviation
                )
              }
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#131C2E] border border-[#1E293B] hover:border-orange-500/50 text-xs font-medium text-slate-200 hover:text-orange-300 inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Cap Sheet</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Multi-Year Contracts Matrix Table */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden">
        {isInitialLoading ? (
          <div className="p-4 space-y-2.5 animate-pulse">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="h-10 rounded-md bg-[#0B1120] border border-[#1E293B]/60"
              />
            ))}
          </div>
        ) : matrix.rows.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            No se pudo cargar la plantilla de {team.name}.
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="p-6 text-center space-y-2.5">
            <p className="text-xs text-slate-300">
              No hay jugadores que coincidan con el filtro seleccionado.
            </p>
            <button
              type="button"
              onClick={() => {
                setFilterMode('all');
                setSearchQuery('');
              }}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-[#0B1120] border border-[#283548] text-xs font-medium text-orange-300 hover:border-orange-500/50 transition-colors"
            >
              Mostrar toda la plantilla
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#0F172A] border-b border-[#1E293B] text-[11px] text-slate-400">
                <tr>
                  <th className="py-2.5 pl-3.5 pr-3 font-medium sticky left-0 z-10 bg-[#0F172A] min-w-[200px]">
                    <button
                      type="button"
                      onClick={() => handleSort('name')}
                      className={`hover:text-slate-100 transition-colors whitespace-nowrap ${
                        sortKey === 'name' ? 'text-orange-400 font-semibold' : ''
                      }`}
                    >
                      Jugador {renderSortIcon('name')}
                    </button>
                  </th>
                  <th className="py-2.5 px-2.5 font-medium whitespace-nowrap min-w-[132px]">
                    <button
                      type="button"
                      onClick={() => handleSort('country')}
                      className={`hover:text-slate-100 transition-colors whitespace-nowrap ${
                        sortKey === 'country' ? 'text-orange-400 font-semibold' : ''
                      }`}
                    >
                      Nac. / Mano {renderSortIcon('country')}
                    </button>
                  </th>
                  <th className="py-2.5 px-2.5 font-medium whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort('yearsRemaining')}
                      className={`hover:text-slate-100 transition-colors whitespace-nowrap ${
                        sortKey === 'yearsRemaining'
                          ? 'text-orange-400 font-semibold'
                          : ''
                      }`}
                    >
                      Duración / Opción {renderSortIcon('yearsRemaining')}
                    </button>
                  </th>
                  {ROSTER_CONTRACT_SEASONS.map((season) => {
                    const sKey = SEASON_SORT_KEY[season];
                    return (
                      <th
                        key={season}
                        className="py-2.5 px-2.5 font-medium text-right whitespace-nowrap"
                      >
                        <button
                          type="button"
                          onClick={() => handleSort(sKey)}
                          className={`hover:text-slate-100 transition-colors whitespace-nowrap font-mono ${
                            sortKey === sKey
                              ? 'text-orange-400 font-semibold'
                              : season === '2026-27'
                              ? 'text-slate-200'
                              : ''
                          }`}
                        >
                          {SHORT_SEASON_LABEL[season]} {renderSortIcon(sKey)}
                        </button>
                      </th>
                    );
                  })}
                  <th className="py-2.5 px-2.5 font-medium text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort('totalRemainingValue')}
                      className={`hover:text-slate-100 transition-colors whitespace-nowrap ${
                        sortKey === 'totalRemainingValue'
                          ? 'text-orange-400 font-semibold'
                          : ''
                      }`}
                    >
                      Total {renderSortIcon('totalRemainingValue')}
                    </button>
                  </th>
                  <th className="py-2.5 pl-2 pr-3.5 font-medium text-right whitespace-nowrap">
                    Ficha
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#1E293B]">
                {visibleRows.map((row) => {
                  const canInspect = Boolean(row.playerId);
                  const isRowLoading = loadingPlayerId === row.rowKey;

                  return (
                    <tr
                      key={row.rowKey}
                      className="group hover:bg-[#182338]/75 transition-colors"
                    >
                      {/* Sticky Player Cell */}
                      <td className="py-2.5 pl-3.5 pr-3 sticky left-0 z-10 bg-[#131C2E] group-hover:bg-[#182338] transition-colors">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <PlayerAvatar
                            playerId={row.playerId || row.contractId || row.name}
                            name={row.name}
                            teamAbbr={team.abbreviation}
                            size="sm"
                          />
                          <div className="min-w-0">
                            {canInspect ? (
                              <button
                                type="button"
                                onClick={() => void handleOpenPlayer(row)}
                                className="text-left text-[13px] font-medium text-slate-100 hover:text-orange-300 transition-colors truncate block max-w-[165px]"
                              >
                                {row.name}
                              </button>
                            ) : (
                              <div className="text-[13px] font-medium text-slate-100 truncate max-w-[165px]">
                                {row.name}
                              </div>
                            )}
                            <div className="text-[11px] text-slate-400 truncate flex items-center gap-1">
                              <span className="font-mono tabular-nums">
                                {row.jersey ? `#${row.jersey}` : row.position || '—'}
                              </span>
                              {row.jersey && row.position && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{row.position}</span>
                                </>
                              )}
                              {row.height && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{row.height}</span>
                                </>
                              )}
                              {row.age !== null && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">{row.age}a</span>
                                </>
                              )}
                              {row.capPct !== null && row.capPct > 0 && !row.isTwoWay && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums text-slate-500">
                                    {row.capPct.toFixed(1)}% Cap
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Nationality (Flag Image) + Dominant Hand Cell */}
                      <td className="py-2.5 px-2.5 whitespace-nowrap">
                        <div className="leading-tight">
                          <div
                            className="flex items-center gap-1.5 text-slate-200"
                            title={`Nacionalidad: ${row.countryLabelEs}`}
                          >
                            <CountryFlagImg country={row.country} size="sm" />
                            <span className="truncate max-w-[102px] font-medium">
                              {row.countryShortLabelEs}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[10px] font-mono tabular-nums">
                            {row.shootingHand === 'L' ? (
                              <span
                                title="Mano dominante: Zurdo (tira con la izquierda)"
                                className="text-cyan-300 font-semibold"
                              >
                                Izq. · Zurdo
                              </span>
                            ) : (
                              <span
                                title="Mano dominante: Diestro (tira con la derecha)"
                                className="text-slate-400"
                              >
                                Der. · Diestro
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Duration + Option Summary Cell */}
                      <td className="py-2.5 px-2.5 whitespace-nowrap">
                        {!row.hasContractData ? (
                          <span className="text-[11px] text-slate-500">
                            {contractsLoading ? 'Cargando...' : 'Sin dato salarial'}
                          </span>
                        ) : row.isTwoWay ? (
                          <div className="leading-tight">
                            <div className="font-medium text-slate-300">Two-Way</div>
                            <div className="text-[10px] text-slate-500">No computa Cap</div>
                          </div>
                        ) : (
                          <div className="leading-tight">
                            <div className="font-mono tabular-nums text-slate-200 font-medium">
                              {row.yearsRemaining === 1
                                ? '1 año'
                                : `${row.yearsRemaining} años`}
                              {row.isExpiring && (
                                <span
                                  title="Contrato Expiring: agente libre al finalizar 2026-27"
                                  className="ml-1.5 text-[10px] font-semibold text-rose-400"
                                >
                                  EXP
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 text-[10px] font-mono tabular-nums flex items-center gap-1.5">
                              {row.optionTags.length > 0 ? (
                                row.optionTags.map((tag) => (
                                  <span
                                    key={`${tag.season}-${tag.code}`}
                                    title={
                                      tag.code === 'PO'
                                        ? `Player Option en ${tag.season}`
                                        : `Team Option en ${tag.season}`
                                    }
                                    className={
                                      tag.code === 'PO'
                                        ? 'text-amber-300 font-semibold'
                                        : 'text-sky-300 font-semibold'
                                    }
                                  >
                                    {tag.code} {tag.shortSeason}
                                  </span>
                                ))
                              ) : (
                                <span className="text-slate-500">
                                  {row.isExpiring ? 'Libre 2027' : 'Garantizado'}
                                </span>
                              )}
                              {row.tradeRestriction && (
                                <span
                                  title="Restricción temporal de traspaso CBA"
                                  className="text-rose-400/90"
                                >
                                  · Rest.
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </td>

                      {/* 4 Multi-Year Season Salary Cells */}
                      {ROSTER_CONTRACT_SEASONS.map((season) => (
                        <td
                          key={season}
                          className="py-2.5 px-2.5 text-right whitespace-nowrap align-middle"
                        >
                          {renderYearSalaryCell(row, season)}
                        </td>
                      ))}

                      {/* Total Remaining Value */}
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {row.totalRemainingValue !== null ? (
                          <span
                            title={formatSalaryExact(row.totalRemainingValue)}
                            className="font-semibold text-slate-200"
                          >
                            {formatSalaryShort(row.totalRemainingValue)}
                          </span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>

                      {/* Action: Inspect Player */}
                      <td className="py-2.5 pl-2 pr-3.5 text-right whitespace-nowrap">
                        {canInspect ? (
                          <button
                            type="button"
                            disabled={isRowLoading}
                            onClick={() => void handleOpenPlayer(row)}
                            className="min-h-[30px] px-2.5 py-1 text-[11px] font-medium bg-[#0B1120] hover:bg-orange-500 hover:text-slate-950 border border-[#283548] rounded-md text-slate-200 transition-colors whitespace-nowrap disabled:opacity-50"
                          >
                            {isRowLoading ? 'Cargando...' : 'Analizar'}
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-600">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>

              {/* Totals Footer Row */}
              {teamCapSheet && (
                <tfoot className="bg-[#0F172A] border-t border-[#283548] text-xs font-mono tabular-nums">
                  <tr>
                    <td className="py-2.5 pl-3.5 pr-3 font-sans font-semibold text-slate-200 sticky left-0 z-10 bg-[#0F172A]">
                      Total comprometido ({team.abbreviation})
                    </td>
                    <td className="py-2.5 px-2.5 text-[11px] font-sans text-slate-400 whitespace-nowrap">
                      {matrix.summary.internationalCount} int. · {matrix.summary.leftHandedCount}{' '}
                      {matrix.summary.leftHandedCount === 1 ? 'zurdo' : 'zurdos'}
                    </td>
                    <td className="py-2.5 px-2.5 text-[11px] font-sans text-slate-400 whitespace-nowrap">
                      {thresholds
                        ? `Cap ${formatSalaryCompact(thresholds.salaryCap)}`
                        : `${matrix.summary.standardCount} est.`}
                    </td>
                    {ROSTER_CONTRACT_SEASONS.map((season) => (
                      <td
                        key={season}
                        className="py-2.5 px-2.5 text-right font-bold text-orange-300 whitespace-nowrap"
                      >
                        {formatSalaryCompact(matrix.summary.totalsBySeason[season])}
                      </td>
                    ))}
                    <td className="py-2.5 px-2.5 text-right font-bold text-slate-100 whitespace-nowrap">
                      {formatSalaryCompact(totalFourYearPayroll)}
                    </td>
                    <td className="py-2.5 pl-2 pr-3.5" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
      </div>

      {/* Quiet Legend & Thresholds Reference */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 px-0.5">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span>
            <strong className="font-mono text-amber-300">PO</strong> Player Option (decide jugador)
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-mono text-sky-300">TO</strong> Team Option (decide equipo)
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-mono text-rose-400">EXP</strong> Expiring 2026-27
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-mono text-slate-300">2W</strong> Two-Way
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-mono text-cyan-300">Izq.</strong> Zurdo /{' '}
            <strong className="font-mono text-slate-300">Der.</strong> Diestro
          </span>
        </div>

        {thresholds && (
          <div className="font-mono tabular-nums text-slate-500">
            Cap {formatSalaryCompact(thresholds.salaryCap)} · Tax{' '}
            {formatSalaryCompact(thresholds.luxuryTax)} · 1ºA{' '}
            {formatSalaryCompact(thresholds.firstApron)} · 2ºA{' '}
            {formatSalaryCompact(thresholds.secondApron)}
          </div>
        )}
      </div>
    </section>
  );
}
