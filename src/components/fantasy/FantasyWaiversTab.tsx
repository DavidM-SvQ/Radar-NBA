import { useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  Eye,
  HeartPulse,
  Info,
  Search,
} from 'lucide-react';
import type {
  FantasyManualLeagueState,
  FantasyWeekWindow,
  InjuriesRotationPayload,
  PlayerSummary,
  TeamSummary,
} from '../../types/nba';
import { OFFICIAL_LEAGUE_RULES, formatFptsExact } from '../../utils/fantasyScoring';
import { buildTableSnapshotBlob } from '../../utils/exportImageCard';
import { STICKY_THEAD_CLASS } from '../../utils/tableSort';
import type { UnifiedTableFiltersState } from '../../utils/entityFilters';
import { PlayerAvatar } from '../NbaVisuals';
import { ExportImageButton } from '../ExportImageButton';
import { SortableTh } from '../MetricUiHelpers';
import { UnifiedEntityFilterBar } from '../UnifiedEntityFilterBar';
import {
  WAIVER_QUICK_FILTERS,
  computePlayerRecentWindowStats,
  type EnrichedFantasyItem,
  type ManagerModalTab,
  type MyRosterEnrichedItem,
  type StreamingRadarAlert,
  type WaiverPoolEntry,
  type WaiverQuickSortMode,
  type WaiverSortKey,
  type WeeklyLineupCoverageData,
} from './fantasyAssistantHelpers';

interface FantasyWaiversTabProps {
  activeSeasonLabel: string;
  latestActiveSeasonDateIso: string;
  leagueState: FantasyManualLeagueState;
  activeWeek: FantasyWeekWindow | null;
  targetWaiverWeekWindow: FantasyWeekWindow | null;
  effectivePlayers: PlayerSummary[];
  teams: TeamSummary[];
  enrichedCatalog: EnrichedFantasyItem[];
  enrichedById: Map<string, EnrichedFantasyItem>;
  myRosterEnriched: MyRosterEnrichedItem[];
  totalRivalPlayersCount: number;
  effectiveDropMember: MyRosterEnrichedItem | null;
  setSelectedDropPlayerId: (id: string) => void;
  injuryWaiverOpportunities: InjuriesRotationPayload['topBeneficiaries'];
  weeklyLineupCoverage: WeeklyLineupCoverageData;
  streamingRadarAlerts: StreamingRadarAlert[];
  availableWaiverPool: WaiverPoolEntry[];
  waiverMinGames: number;
  setWaiverMinGames: (n: number) => void;
  waiverOnlyRoleBreakouts: boolean;
  setWaiverOnlyRoleBreakouts: (val: boolean | ((prev: boolean) => boolean)) => void;
  waiverSortBy: WaiverQuickSortMode;
  setWaiverSortBy: (mode: WaiverQuickSortMode) => void;
  waiverTableSortKey: WaiverSortKey;
  waiverTableSortAsc: boolean;
  setWaiverTableSortKey: (k: WaiverSortKey) => void;
  setWaiverTableSortAsc: (asc: boolean) => void;
  onWaiverTableSort: (key: WaiverSortKey) => void;
  waiverQuery: string;
  setWaiverQuery: (q: string) => void;
  waiverUnifiedFilters: UnifiedTableFiltersState;
  setWaiverUnifiedFilters: (next: UnifiedTableFiltersState) => void;
  rivalSlotKeys: string[];
  getRivalDisplayName: (teamKey: string) => string;
  onExecuteWaiverSwap: (addPlayerId: string, dropPlayerId?: string) => void;
  onAssignPlayerToRival: (playerId: string, targetRivalKey: string) => void;
  onOpenManagerModal: (tab: ManagerModalTab) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onInspectPlayerLogs: (playerId: string) => void;
  onOpenRadarMinutesUsage?: () => void;
}

export function FantasyWaiversTab({
  activeSeasonLabel,
  latestActiveSeasonDateIso,
  leagueState,
  activeWeek,
  targetWaiverWeekWindow,
  effectivePlayers,
  teams,
  enrichedCatalog,
  enrichedById,
  myRosterEnriched,
  totalRivalPlayersCount,
  effectiveDropMember,
  setSelectedDropPlayerId,
  injuryWaiverOpportunities,
  weeklyLineupCoverage,
  streamingRadarAlerts,
  availableWaiverPool,
  waiverMinGames,
  setWaiverMinGames,
  waiverOnlyRoleBreakouts,
  setWaiverOnlyRoleBreakouts,
  waiverSortBy,
  setWaiverSortBy,
  waiverTableSortKey,
  waiverTableSortAsc,
  setWaiverTableSortKey,
  setWaiverTableSortAsc,
  onWaiverTableSort,
  waiverQuery,
  setWaiverQuery,
  waiverUnifiedFilters,
  setWaiverUnifiedFilters,
  rivalSlotKeys,
  getRivalDisplayName,
  onExecuteWaiverSwap,
  onAssignPlayerToRival,
  onOpenManagerModal,
  onInspectEntity,
  onInspectPlayerLogs,
  onOpenRadarMinutesUsage,
}: FantasyWaiversTabProps) {
  const [activeActionMenuId, setActiveActionMenuId] = useState<string | null>(null);
  const [hoveredBreakdown, setHoveredBreakdown] = useState<{
    playerId: string;
    top: number;
    right: number;
  } | null>(null);

  return (
    <div className="space-y-4">
      {/* Mandatory 12-Contract Add x Drop Simulator Strip */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 min-w-0 max-w-full">
        <div className="space-y-1 min-w-0">
          <h3 className="text-sm font-semibold text-slate-100">
            Mercado Real de Agentes Libres &amp; Simulador Alta × Corte (Tope de 12 contratos)
          </h3>
          <p className="text-xs text-slate-400">
            Excluye automáticamente tus {myRosterEnriched.length} jugadores y los{' '}
            {totalRivalPlayersCount} jugadores registrados en equipos rivales. Si un rival ficha en el mercado, asígnaselo directamente desde la fila.
          </p>
        </div>

        {myRosterEnriched.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto min-w-0">
            <span className="text-xs text-slate-300 font-medium shrink-0">
              Jugador a cortar (Drop):
            </span>
            <select
              value={effectiveDropMember?.player.id || ''}
              onChange={(e) => setSelectedDropPlayerId(e.target.value)}
              className="w-full sm:w-auto max-w-full min-w-0 px-3 py-2 text-xs bg-[#0B1120] border border-[#1E293B] rounded-lg text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
            >
              {myRosterEnriched
                .slice()
                .sort((a, b) => a.weekly.lockAdjustedFpts - b.weekly.lockAdjustedFpts)
                .map((r) => (
                  <option key={r.player.id} value={r.player.id}>
                    {r.player.name} ({r.player.teamAbbr}) · {r.teamSched.gamesCount} PJ ·{' '}
                    {r.weekly.lockAdjustedFpts.toFixed(1)} FPTS sem.
                  </option>
                ))}
            </select>
          </div>
        )}
      </section>

      {/* Phase 12: Injury-Driven Rotation Beneficiaries Free in League */}
      {injuryWaiverOpportunities.length > 0 && (
        <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden divide-y divide-[#1E293B] min-w-0 max-w-full">
          <div className="px-4 py-3 bg-[#0F172A]/70 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-300">
                <HeartPulse className="w-3.5 h-3.5" />
                <span>Beneficiarios de Lesiones Libres en tu Liga</span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Agentes libres que absorben minutos, Usage % y FPTS directos por bajas confirmadas o dudas clave en su franquicia.
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-400">
              {injuryWaiverOpportunities.length} libres detectados
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 divide-y md:divide-y-0 md:gap-px bg-[#1E293B]">
            {injuryWaiverOpportunities.map((ben) => (
              <button
                key={ben.playerId}
                type="button"
                onClick={() => onInspectEntity('player', ben.playerId)}
                className="bg-[#131C2E] hover:bg-[#182338] px-4 py-3 text-left transition-colors flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <PlayerAvatar
                      playerId={ben.playerId}
                      name={ben.name}
                      headshotUrl={ben.headshotUrl}
                      teamAbbr={ben.teamAbbr}
                      showTeamBadge
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-100 truncate">
                        {ben.name}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {ben.teamAbbr} · {ben.position} · Libre
                      </div>
                    </div>
                  </div>
                  <div className="text-right font-mono shrink-0">
                    <div className="text-xs font-bold text-orange-400">
                      +{ben.projectedFptsDelta.toFixed(1)} FPTS
                    </div>
                    <div className="text-[10px] text-emerald-400">
                      +{ben.projectedMinDelta.toFixed(1)}m · +{ben.projectedUsgDelta.toFixed(1)}% USG
                    </div>
                  </div>
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {ben.roleShiftLabel}
                  {ben.triggeredBy.length > 0
                    ? ` · por ${ben.triggeredBy.map((t) => t.name).join(', ')}`
                    : ''}
                  {ben.empiricalGamesWithout > 0
                    ? ` · ${ben.empiricalGamesWithout} PJ reales sin baja`
                    : ''}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Radar Minutes/Usage × League Free Agents × Lineup Gaps Streaming Panel */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden divide-y divide-[#1E293B] min-w-0 max-w-full">
        <div className="px-4 py-3.5 bg-[#0F172A]/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
              <span className="font-semibold text-emerald-400 flex items-center gap-1">
                <span>⚡ Radar de Chollos (Smart Waiver Watcher)</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Días con huecos ({activeWeek?.label || 'Semana'}):{' '}
                <strong className="text-amber-300 font-mono">
                  {weeklyLineupCoverage.gapDaysSummaryLabel}
                </strong>
              </span>
            </div>
            <h3 className="text-sm font-bold text-slate-100">
              Detección Automática de Oportunidades en Agentes Libres
            </h3>
            <p className="text-xs text-slate-400">
              Detección automática en agentes libres de aumentos en USG% y minutos en suplentes tras confirmarse lesiones de titulares o promociones en la rotación.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setWaiverOnlyRoleBreakouts((prev) => !prev)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                waiverOnlyRoleBreakouts
                  ? 'bg-orange-500 border-orange-500 text-slate-950'
                  : 'bg-[#0B1120] border-[#1E293B] hover:border-orange-500/60 text-slate-200'
              }`}
            >
              {waiverOnlyRoleBreakouts
                ? 'Mostrando solo rupturas en tabla'
                : `Filtrar tabla (${streamingRadarAlerts.length})`}
            </button>
            {onOpenRadarMinutesUsage && (
              <button
                type="button"
                onClick={onOpenRadarMinutesUsage}
                className="px-3 py-1.5 text-xs font-medium bg-[#0B1120] border border-[#1E293B] hover:border-slate-600 text-slate-300 hover:text-white rounded-lg transition-colors"
              >
                Abrir Radar Minutos/Uso →
              </button>
            )}
          </div>
        </div>

        {streamingRadarAlerts.length === 0 ? (
          <div className="p-5 text-xs text-slate-400 text-center">
            No se detectan agentes libres disponibles con ruptura positiva de Minutos/Uso en este momento. Revisa la tabla general inferior.
          </div>
        ) : (
          <div className="divide-y divide-[#1E293B]/80">
            {streamingRadarAlerts.slice(0, 6).map(({ item, meta, netWeekGain }) => (
              <div
                key={item.player.id}
                className="px-4 py-3 hover:bg-[#182338] transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <PlayerAvatar
                    playerId={item.player.id}
                    name={item.player.name}
                    teamAbbr={item.player.teamAbbr}
                    size="sm"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <button
                        type="button"
                        onClick={() => onInspectEntity('player', item.player.id)}
                        className="font-semibold text-sm text-slate-100 hover:text-orange-400 transition-colors text-left"
                      >
                        {item.player.name}
                      </button>
                      <span className="font-mono text-slate-400">
                        {item.player.teamAbbr} · {item.player.position}
                      </span>
                      {meta.promotedToStarter && (
                        <>
                          <span className="text-slate-600">·</span>
                          <span className="text-emerald-400 font-semibold">
                            Nuevo titular
                          </span>
                        </>
                      )}
                      {meta.radarVerified && meta.radarZScore !== null && (
                        <>
                          <span className="text-slate-600">·</span>
                          <span className="font-mono text-orange-400">
                            Radar Z {meta.radarZScore >= 0 ? '+' : ''}
                            {meta.radarZScore.toFixed(1)}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 text-[11px] font-mono tabular-nums text-slate-300">
                      <span>
                        MIN {meta.minSeason.toFixed(1)} →{' '}
                        <strong className="text-emerald-400">
                          {meta.minRecent.toFixed(1)}
                        </strong>{' '}
                        ({meta.minDelta >= 0 ? '+' : ''}
                        {meta.minDelta.toFixed(1)})
                      </span>
                      <span className="text-slate-600">·</span>
                      <span>
                        USG {meta.usgSeason.toFixed(1)}% →{' '}
                        <strong className="text-slate-100">
                          {meta.usgRecent.toFixed(1)}%
                        </strong>{' '}
                        ({meta.usgDelta >= 0 ? '+' : ''}
                        {meta.usgDelta.toFixed(1)}%)
                      </span>
                      {meta.teammateOutName && (
                        <>
                          <span className="text-slate-600">·</span>
                          <span className="font-sans text-amber-300">
                            Relevo por baja de {meta.teammateOutName}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4 shrink-0 font-mono tabular-nums">
                  <div className="text-left lg:text-right">
                    <span className="text-slate-200 font-semibold block">
                      {item.weekly.playableGamesEst}/{item.teamSched.gamesCount} PJ est.
                      {meta.gapGamesCount > 0 && (
                        <span className="text-amber-300">
                          {' '}
                          · {meta.gapGamesCount} en huecos (
                          {meta.gapDayShortLabels.join(', ')})
                        </span>
                      )}
                    </span>
                    <span className="text-[11px] text-slate-400 font-sans">
                      {meta.sustainabilityLabel}
                    </span>
                  </div>

                  <div className="text-right min-w-[92px]">
                    <span className="font-bold text-orange-400 block">
                      {item.weekly.lockAdjustedFpts.toFixed(1)} FPTS
                    </span>
                    <span
                      className={`text-[11px] ${
                        netWeekGain >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {netWeekGain >= 0 ? '+' : ''}
                      {netWeekGain.toFixed(1)} vs corte
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onExecuteWaiverSwap(item.player.id, effectiveDropMember?.player.id)
                    }
                    className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 font-sans font-semibold text-xs transition-colors whitespace-nowrap shrink-0"
                  >
                    {myRosterEnriched.length >= OFFICIAL_LEAGUE_RULES.maxContracts
                      ? 'Alta × Corte'
                      : 'Fichar'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Filters + Waiver Table */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden min-w-0 max-w-full">
        {/* Main Section Title */}
        <div className="px-4 pt-3.5 pb-2.5 border-b border-[#1E293B] bg-[#0F172A]/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-100 flex flex-wrap items-center gap-2">
              <span>Agentes Libres Disponibles — Mercado de Fichajes y Streaming</span>
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-orange-500/20 text-orange-400 border border-orange-500/30 font-mono">
                {availableWaiverPool.length} disponibles
              </span>
            </h3>
            <p className="text-xs text-slate-400">
              Consulta y filtra agentes libres alineables. La columna{' '}
              <strong className="text-slate-200 font-semibold">PJ Próx. Sem.</strong> muestra los partidos de la semana a alinear ({targetWaiverWeekWindow?.rangeLabel || 'Lun–Dom'}) antes del cierre del primer partido del lunes.
            </p>
          </div>
        </div>

        <div className="p-4 border-b border-[#1E293B] bg-[#0F172A]/60 flex flex-col xl:flex-row xl:items-center justify-between gap-3 min-w-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {/* Min Weekly Games Filter */}
            <div className="flex flex-wrap items-center p-0.5 bg-[#0B1120] border border-[#1E293B] rounded-lg max-w-full min-w-0">
              {(
                [
                  { val: 0, label: 'Cualquier PJ' },
                  { val: 3, label: '≥3 PJ sem.' },
                  { val: 4, label: '4+ PJ sem.' },
                ] as const
              ).map((gOpt) => (
                <button
                  key={gOpt.val}
                  type="button"
                  onClick={() => setWaiverMinGames(gOpt.val)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    waiverMinGames === gOpt.val
                      ? 'bg-[#1E293B] text-white font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {gOpt.label}
                </button>
              ))}
            </div>

            {/* Role Breakout Quick Toggle */}
            <button
              type="button"
              onClick={() => setWaiverOnlyRoleBreakouts((prev) => !prev)}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors max-w-full ${
                waiverOnlyRoleBreakouts
                  ? 'bg-emerald-500 border-emerald-500 text-slate-950'
                  : 'bg-[#0B1120] border-[#1E293B] text-emerald-400 hover:border-emerald-500/50'
              }`}
            >
              ▲ Rupturas Min/Uso ({streamingRadarAlerts.length})
            </button>

            {/* Sort Mode with Info icons */}
            <div className="flex flex-wrap items-center gap-1 p-0.5 bg-[#0B1120] border border-[#1E293B] rounded-lg max-w-full min-w-0">
              {WAIVER_QUICK_FILTERS.map((sOpt) => {
                const isActive = waiverSortBy === sOpt.id && waiverTableSortKey === 'default';
                return (
                  <div
                    key={sOpt.id}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs transition-colors ${
                      isActive
                        ? 'bg-[#1E293B] text-orange-400 font-semibold shadow-sm'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setWaiverSortBy(sOpt.id);
                        setWaiverTableSortKey('default');
                        setWaiverTableSortAsc(false);
                      }}
                      className="text-left"
                    >
                      {sOpt.label}
                    </button>
                    <span
                      className="text-slate-500 hover:text-orange-400 cursor-help"
                      title={sOpt.info}
                      aria-label={sOpt.info}
                    >
                      <Info className="w-3 h-3" />
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <div className="relative w-full sm:w-60 min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={waiverQuery}
                onChange={(e) => setWaiverQuery(e.target.value)}
                placeholder="Buscar agente libre..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#0B1120] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
              />
            </div>
            <button
              type="button"
              onClick={() => onOpenManagerModal('rivals_manager')}
              className="px-3 py-1.5 text-xs font-medium bg-[#0B1120] border border-[#1E293B] hover:border-orange-500/60 text-slate-200 rounded-lg max-w-full"
            >
              Gestionar Rivales ({totalRivalPlayersCount} ocupados)
            </button>
            <ExportImageButton
              label="Exportar Waivers PNG"
              disabled={availableWaiverPool.length === 0}
              title="Descargar ranking filtrado de Agentes Libres en imagen PNG"
              onBuildImage={() =>
                buildTableSnapshotBlob({
                  filename: `radarnba-fantasy-waivers-${activeWeek?.id || 'semana'}`,
                  categoryTag: 'Fantasy · Mercado de Agentes Libres',
                  title: `Ranking Filtrado de Waivers (${activeWeek?.label || 'Semana activa'})`,
                  subtitle: `Posición: ${
                    waiverUnifiedFilters.position === 'all'
                      ? 'Todas'
                      : waiverUnifiedFilters.position
                  }${waiverMinGames > 0 ? ` · ≥${waiverMinGames} PJ` : ''}${
                    effectiveDropMember
                      ? ` · Corte simulado: ${effectiveDropMember.player.name} (${effectiveDropMember.weekly.lockAdjustedFpts.toFixed(1)} FPTS)`
                      : ''
                  }`,
                  entityColumnLabel: 'Agente Libre',
                  kpis: [
                    {
                      label: 'Disponibles en filtro',
                      value: `${availableWaiverPool.length}`,
                      sublabel: `${totalRivalPlayersCount} ocupados en rivales`,
                    },
                    {
                      label: 'Mejor proyección semanal',
                      value: availableWaiverPool[0]
                        ? `${availableWaiverPool[0].weekly.lockAdjustedFpts.toFixed(1)} FPTS`
                        : '—',
                      sublabel: availableWaiverPool[0]?.player.name,
                      tone: 'accent',
                    },
                    {
                      label: 'Mayor ganancia vs corte',
                      value: availableWaiverPool[0]
                        ? `${availableWaiverPool[0].netWeekGain >= 0 ? '+' : ''}${availableWaiverPool[0].netWeekGain.toFixed(1)}`
                        : '—',
                      sublabel: effectiveDropMember
                        ? `vs ${effectiveDropMember.player.name}`
                        : 'Hueco directo',
                      tone:
                        (availableWaiverPool[0]?.netWeekGain ?? 0) >= 0
                          ? 'positive'
                          : 'negative',
                    },
                  ],
                  columns: [
                    { key: 'sched', label: 'PJ Sem.', align: 'right', widthWeight: 0.85 },
                    { key: 'seasonAvg', label: 'Media FPTS', align: 'right', widthWeight: 0.95 },
                    { key: 'last5', label: 'Últ. 5 PJ', align: 'right', widthWeight: 1.05 },
                    { key: 'weekProj', label: 'Proy. Sem.', align: 'right', widthWeight: 1.0 },
                    { key: 'netGain', label: 'Ganancia vs Corte', align: 'right', widthWeight: 1.15 },
                  ],
                  rows: availableWaiverPool.slice(0, 15).map((it, idx) => ({
                    rank: idx + 1,
                    teamAbbr: it.player.teamAbbr,
                    entityName: it.player.name,
                    entitySubtext: `${it.player.position} · ${it.stats.minutesAvg.toFixed(1)} MIN${
                      it.roleBreakout ? ` · ▲ +${it.roleBreakout.minDelta.toFixed(1)} MIN` : ''
                    }`,
                    cells: {
                      sched: {
                        text: `${it.weekly.playableGamesEst}/${it.teamSched.gamesCount} PJ`,
                        tone: 'neutral',
                      },
                      seasonAvg: {
                        text: it.stats.seasonAvgFpts.toFixed(1),
                        tone: 'neutral',
                      },
                      last5: {
                        text: `${it.stats.last5AvgFpts.toFixed(1)} (${
                          it.stats.formDeltaLast5 >= 0 ? '+' : ''
                        }${it.stats.formDeltaLast5.toFixed(1)})`,
                        tone: it.stats.formDeltaLast5 >= 0 ? 'positive' : 'negative',
                      },
                      weekProj: {
                        text: `${it.weekly.lockAdjustedFpts.toFixed(1)}`,
                        tone: 'accent',
                      },
                      netGain: {
                        text: `${it.netWeekGain >= 0 ? '+' : ''}${it.netWeekGain.toFixed(1)} sem.`,
                        subtext: `${it.netPerGameGain >= 0 ? '+' : ''}${it.netPerGameGain.toFixed(1)} / PJ`,
                        tone: it.netWeekGain >= 0 ? 'positive' : 'negative',
                      },
                    },
                  })),
                })
              }
            />
          </div>
        </div>

        <div className="p-3 sm:p-4 border-b border-[#1E293B] bg-[#0B1120]/40">
          <UnifiedEntityFilterBar
            filters={waiverUnifiedFilters}
            onChange={setWaiverUnifiedFilters}
            players={effectivePlayers}
            teams={teams}
            entityScope="player"
            shownCount={availableWaiverPool.length}
            totalCount={enrichedCatalog.length}
            unitLabel="agentes libres"
          />
        </div>

        <div className="overflow-x-auto max-h-[70vh] rounded-lg border border-[#1E293B]">
          <table className="w-full text-left border-collapse table-auto">
            <thead className={STICKY_THEAD_CLASS}>
              <tr className="border-b border-[#1E293B] text-[11px] text-slate-400">
                <SortableTh
                  label="Agente Libre"
                  align="left"
                  active={waiverTableSortKey === 'name'}
                  asc={waiverTableSortAsc}
                  onSort={() => onWaiverTableSort('name')}
                  className="py-2 pl-3 pr-2 whitespace-nowrap"
                />
                <SortableTh
                  label="Total FPTS"
                  align="right"
                  active={waiverTableSortKey === 'seasonTotalFpts'}
                  asc={waiverTableSortAsc}
                  onSort={() => onWaiverTableSort('seasonTotalFpts')}
                  className="py-2 px-2 whitespace-nowrap"
                />
                <SortableTh
                  label="Media FPTS"
                  align="right"
                  active={waiverTableSortKey === 'seasonAvgFpts'}
                  asc={waiverTableSortAsc}
                  onSort={() => onWaiverTableSort('seasonAvgFpts')}
                  className="py-2 px-2 whitespace-nowrap"
                />
                <SortableTh
                  label={(() => {
                    if (!targetWaiverWeekWindow?.startIso || !targetWaiverWeekWindow?.endIso) {
                      return 'PJ Próx. Sem.';
                    }
                    const [, m1, d1] = targetWaiverWeekWindow.startIso.split('-').map(Number);
                    const [, m2, d2] = targetWaiverWeekWindow.endIso.split('-').map(Number);
                    const mos = [
                      'ene',
                      'feb',
                      'mar',
                      'abr',
                      'may',
                      'jun',
                      'jul',
                      'ago',
                      'sep',
                      'oct',
                      'nov',
                      'dic',
                    ];
                    const mo1 = mos[(m1 || 1) - 1] || '';
                    const mo2 = mos[(m2 || 1) - 1] || '';
                    const shortRange =
                      m1 === m2 ? `${d1}–${d2} ${mo2}` : `${d1} ${mo1}–${d2} ${mo2}`;
                    return `PJ (${shortRange})`;
                  })()}
                  align="center"
                  active={waiverTableSortKey === 'gamesNextWeek'}
                  asc={waiverTableSortAsc}
                  onSort={() => onWaiverTableSort('gamesNextWeek')}
                  className="py-2 px-2 whitespace-nowrap"
                />
                <SortableTh
                  label="Últ. 7D"
                  align="right"
                  active={waiverTableSortKey === 'fpts7d'}
                  asc={waiverTableSortAsc}
                  onSort={() => onWaiverTableSort('fpts7d')}
                  className="py-2 px-2 whitespace-nowrap"
                />
                <SortableTh
                  label="Últ. 15D"
                  align="right"
                  active={waiverTableSortKey === 'fpts15d'}
                  asc={waiverTableSortAsc}
                  onSort={() => onWaiverTableSort('fpts15d')}
                  className="py-2 px-2 whitespace-nowrap"
                />
                <SortableTh
                  label="Últ. 30D"
                  align="right"
                  active={waiverTableSortKey === 'fpts30d'}
                  asc={waiverTableSortAsc}
                  onSort={() => onWaiverTableSort('fpts30d')}
                  className="py-2 px-2 whitespace-nowrap"
                />
                <th className="py-2 px-2 text-center font-medium text-slate-400 whitespace-nowrap">
                  Desglose
                </th>
                <SortableTh
                  label="Acción"
                  align="right"
                  active={waiverTableSortKey === 'netWeekGain'}
                  asc={waiverTableSortAsc}
                  onSort={() => onWaiverTableSort('netWeekGain')}
                  className="py-2 pl-2 pr-3 whitespace-nowrap"
                />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B]/70 text-xs font-sans">
              {availableWaiverPool.slice(0, 50).map((item) => {
                const nextGamesTooltip =
                  item.nextWeekGamesList.length > 0
                    ? item.nextWeekGamesList
                        .map(
                          (g) =>
                            `${g.dayShortEs || ''} ${g.isHome ? 'vs' : '@'}${g.opponentAbbr}`
                        )
                        .join(' · ')
                    : 'Sin partidos programados en la semana seleccionada';

                return (
                  <tr
                    key={item.player.id}
                    className="hover:bg-[#182338] transition-colors"
                  >
                    {/* 1. Player Info */}
                    <td className="py-1.5 pl-3 pr-2 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <PlayerAvatar
                          playerId={item.player.id}
                          name={item.player.name}
                          teamAbbr={item.player.teamAbbr}
                          size="xs"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onInspectEntity('player', item.player.id)}
                              className="font-semibold text-slate-100 hover:text-orange-400 text-left transition-colors truncate block max-w-[120px] xl:max-w-[160px]"
                              title={item.player.name}
                            >
                              {item.player.name}
                            </button>
                            {item.injury && item.injury.severity !== 'healthy' && (
                              <span
                                className={`px-1 rounded-[3px] text-[10.5px] font-bold uppercase tracking-wider shrink-0 ${
                                  item.injury.absenceTier === 'long_term' ||
                                  item.injury.severity === 'ir'
                                    ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                                    : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                                }`}
                                title={`${item.injury.statusLabelEs}: ${item.injury.detailEs}`}
                              >
                                {item.injury.absenceTier === 'long_term' ||
                                item.injury.severity === 'ir'
                                  ? 'INJ'
                                  : 'DTD'}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
                            <span>
                              {item.player.teamAbbr} · {item.player.position}
                            </span>
                            {item.stats.minutesAvg > 0 && (
                              <>
                                <span className="text-slate-600">·</span>
                                <span>{item.stats.minutesAvg.toFixed(1)}m</span>
                              </>
                            )}
                            {item.roleBreakout && (
                              <span
                                className="text-emerald-400 font-semibold ml-0.5"
                                title={`Aumento de rol: +${item.roleBreakout.minDelta.toFixed(1)} MIN · +${item.roleBreakout.usgDelta.toFixed(1)}% USG`}
                              >
                                ▲
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* 2. Total FPTS */}
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      <span className="font-semibold text-slate-100">
                        {formatFptsExact(item.stats.seasonTotalFpts)}
                      </span>
                    </td>

                    {/* 3. Media FPTS */}
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      <span className="font-semibold text-slate-200">
                        {item.stats.seasonAvgFpts.toFixed(1)}
                      </span>
                    </td>

                    {/* 4. Próxima Semana con Tooltip Info */}
                    <td className="py-1.5 px-2 text-center whitespace-nowrap">
                      <div className="inline-flex items-center justify-center gap-1 font-mono tabular-nums text-xs">
                        <span className="font-semibold text-slate-200">
                          {item.nextWeekGamesCount} PJ
                        </span>
                        <div className="relative group/nxtwk inline-flex">
                          <button
                            type="button"
                            className="p-0.5 rounded text-slate-400 hover:text-orange-400 cursor-help"
                            title={nextGamesTooltip}
                            aria-label="Ver calendario próxima semana"
                          >
                            <Info className="w-3 h-3" />
                          </button>
                          <div className="absolute left-1/2 -translate-x-1/2 top-full mt-1.5 hidden group-hover/nxtwk:flex flex-col z-[80] w-56 p-2 rounded-lg bg-[#0F172A] border border-[#1E293B] shadow-2xl text-[11px] pointer-events-none">
                            <span className="font-bold text-orange-400 pb-1 border-b border-[#1E293B] mb-1">
                              {targetWaiverWeekWindow?.label || 'Semana'} (
                              {targetWaiverWeekWindow?.rangeLabel || 'Lun–Dom'}):{' '}
                              {item.nextWeekGamesCount} PJ
                            </span>
                            {item.nextWeekGamesList.length > 0 ? (
                              <div className="space-y-0.5 font-mono text-[10px] text-slate-300">
                                {item.nextWeekGamesList.map((g, idx) => (
                                  <div
                                    key={idx}
                                    className="flex items-center justify-between gap-2"
                                  >
                                    <span className="text-slate-400 shrink-0">
                                      {g.dayShortEs || g.dateIso}
                                    </span>
                                    {g.isPendingCup ? (
                                      <span className="text-amber-300 font-semibold truncate">
                                        Copa (Por def.)
                                      </span>
                                    ) : (
                                      <span
                                        className={
                                          g.isHome
                                            ? 'text-emerald-400 font-semibold'
                                            : 'text-slate-200'
                                        }
                                      >
                                        {g.isHome ? 'vs ' : '@ '}
                                        {g.opponentAbbr}
                                      </span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <span className="text-slate-400 text-[10px]">
                                Sin partidos programados
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* 5. Últimos 7 Días */}
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      <span
                        className="font-semibold text-slate-100"
                        title={`Últimos 7 días: ${formatFptsExact(item.recentStats.stats7d.total)} FPTS en ${item.recentStats.stats7d.count} PJ`}
                      >
                        {item.recentStats.stats7d.count > 0
                          ? formatFptsExact(item.recentStats.stats7d.total)
                          : '—'}
                      </span>
                      <span className="text-[10px] text-slate-400 block">
                        {item.recentStats.stats7d.count > 0
                          ? `${item.recentStats.stats7d.avg.toFixed(1)}/PJ (${item.recentStats.stats7d.count}P)`
                          : '0 PJ'}
                      </span>
                    </td>

                    {/* 6. Últimos 15 Días */}
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      <span
                        className="font-semibold text-slate-100"
                        title={`Últimos 15 días: ${formatFptsExact(item.recentStats.stats15d.total)} FPTS en ${item.recentStats.stats15d.count} PJ`}
                      >
                        {item.recentStats.stats15d.count > 0
                          ? formatFptsExact(item.recentStats.stats15d.total)
                          : '—'}
                      </span>
                      <span className="text-[10px] text-slate-400 block">
                        {item.recentStats.stats15d.count > 0
                          ? `${item.recentStats.stats15d.avg.toFixed(1)}/PJ (${item.recentStats.stats15d.count}P)`
                          : '0 PJ'}
                      </span>
                    </td>

                    {/* 7. Últimos 30 Días */}
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      <span
                        className="font-semibold text-slate-100"
                        title={`Últimos 30 días: ${formatFptsExact(item.recentStats.stats30d.total)} FPTS en ${item.recentStats.stats30d.count} PJ`}
                      >
                        {item.recentStats.stats30d.count > 0
                          ? formatFptsExact(item.recentStats.stats30d.total)
                          : '—'}
                      </span>
                      <span className="text-[10px] text-slate-400 block">
                        {item.recentStats.stats30d.count > 0
                          ? `${item.recentStats.stats30d.avg.toFixed(1)}/PJ (${item.recentStats.stats30d.count}P)`
                          : '0 PJ'}
                      </span>
                    </td>

                    {/* 8. Desglose con Hover y Click */}
                    <td className="py-1.5 px-2 text-center whitespace-nowrap">
                      <button
                        type="button"
                        onMouseEnter={(e) => {
                          const r = e.currentTarget.getBoundingClientRect();
                          setHoveredBreakdown({
                            playerId: item.player.id,
                            top: Math.min(window.innerHeight - 340, Math.max(10, r.top - 20)),
                            right: Math.max(10, window.innerWidth - r.left + 8),
                          });
                        }}
                        onMouseLeave={() => setHoveredBreakdown(null)}
                        onClick={() => onInspectPlayerLogs(item.player.id)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[#182338] hover:bg-[#1E293B] text-slate-300 hover:text-orange-300 border border-[#1E293B] transition-colors"
                        title="Pasa el ratón para ver últimos partidos en orden descendente o haz click para auditar"
                      >
                        <Eye className="w-3 h-3 text-orange-400" />
                        <span>PJ ({item.stats.currentSeasonGamesPlayed})</span>
                      </button>
                    </td>

                    {/* 9. Acciones en Botón Único con Desplegable */}
                    <td className="py-1.5 pl-2 pr-3 text-right whitespace-nowrap">
                      <div className="relative inline-block text-left">
                        <button
                          type="button"
                          onClick={() =>
                            setActiveActionMenuId(
                              activeActionMenuId === item.player.id ? null : item.player.id
                            )
                          }
                          className="px-2 py-1 rounded bg-[#182338] hover:bg-orange-500/20 text-orange-400 hover:text-orange-300 border border-[#1E293B] hover:border-orange-500/50 transition-colors inline-flex items-center gap-1 shrink-0 shadow cursor-pointer"
                          title="Asignar a mi equipo (Fichar/Alta×Corte) o a un rival"
                          aria-label={`Asignar o traspasar ${item.player.name}`}
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" />
                          <ChevronDown className="w-3 h-3 text-slate-400" />
                        </button>

                        {activeActionMenuId === item.player.id && (
                          <div
                            className="fixed inset-0 z-40 cursor-default"
                            onClick={() => setActiveActionMenuId(null)}
                          />
                        )}

                        {activeActionMenuId === item.player.id && (
                          <div className="absolute right-0 top-full mt-1 z-50 w-48 rounded-lg bg-[#0F172A] border border-[#334155] shadow-2xl py-1 text-left text-xs space-y-0.5 animate-in fade-in zoom-in-95 duration-100">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveActionMenuId(null);
                                onExecuteWaiverSwap(
                                  item.player.id,
                                  effectiveDropMember?.player.id
                                );
                              }}
                              className="w-full text-left px-3 py-1.5 font-semibold text-orange-400 hover:bg-[#182338] transition-colors flex items-center gap-1.5"
                            >
                              <span>⚡</span>
                              <span>
                                {myRosterEnriched.length >= OFFICIAL_LEAGUE_RULES.maxContracts
                                  ? `Alta × Corte (${effectiveDropMember?.player.name || 'Seleccionar'})`
                                  : 'Fichar a mi equipo'}
                              </span>
                            </button>
                            <div className="border-t border-[#1E293B] my-1" />
                            <div className="px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                              Asignar a rival...
                            </div>
                            {rivalSlotKeys.map((tKey) => (
                              <button
                                key={tKey}
                                type="button"
                                onClick={() => {
                                  setActiveActionMenuId(null);
                                  onAssignPlayerToRival(item.player.id, tKey);
                                }}
                                className="w-full text-left px-3 py-1 text-slate-300 hover:text-white hover:bg-[#182338] transition-colors flex items-center justify-between"
                              >
                                <span>{getRivalDisplayName(tKey)}</span>
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => {
                                setActiveActionMenuId(null);
                                onAssignPlayerToRival(item.player.id, '__generic__');
                              }}
                              className="w-full text-left px-3 py-1 text-rose-400 hover:bg-[#182338] transition-colors"
                            >
                              Marcar como Ocupado
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Hover Floating Breakdown Popover */}
        {hoveredBreakdown &&
          (() => {
            const item = enrichedById.get(hoveredBreakdown.playerId);
            if (!item) return null;
            const recent = computePlayerRecentWindowStats(
              item.player,
              leagueState.gameCorrections,
              latestActiveSeasonDateIso,
              leagueState.excludedGames
            );
            const gamesDesc = recent.gamesDesc;

            return (
              <div
                style={{
                  position: 'fixed',
                  top: `${hoveredBreakdown.top}px`,
                  right: `${hoveredBreakdown.right}px`,
                }}
                className="z-50 w-80 max-w-sm bg-[#0F172A] border border-[#334155] rounded-xl shadow-2xl p-3 text-xs pointer-events-auto space-y-2 backdrop-blur-md"
                onMouseEnter={() => {}}
                onMouseLeave={() => setHoveredBreakdown(null)}
              >
                <div className="flex items-center justify-between pb-2 border-b border-[#1E293B]">
                  <div className="flex items-center gap-2">
                    <PlayerAvatar
                      playerId={item.player.id}
                      name={item.player.name}
                      teamAbbr={item.player.teamAbbr}
                      size="xs"
                    />
                    <div>
                      <div className="font-bold text-slate-100">{item.player.name}</div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {item.player.teamAbbr} · {item.player.position} ·{' '}
                        {item.stats.seasonAvgFpts.toFixed(1)} FPTS/PJ
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onInspectPlayerLogs(item.player.id);
                      setHoveredBreakdown(null);
                    }}
                    className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 font-semibold border border-amber-500/30"
                    title="Abrir auditoría completa y correcciones"
                  >
                    Auditar ✏️
                  </button>
                </div>

                <div className="flex items-center justify-between text-[10px] text-slate-400 px-0.5 font-semibold">
                  <span>Partidos {activeSeasonLabel} (Descendente)</span>
                  <span className="text-orange-400 font-mono">{gamesDesc.length} PJ</span>
                </div>

                <div className="max-h-56 overflow-y-auto divide-y divide-[#1E293B]/60 pr-1 no-scrollbar">
                  {gamesDesc.length === 0 ? (
                    <div className="py-4 text-center text-slate-500 text-[11px]">
                      Sin partidos {activeSeasonLabel}
                    </div>
                  ) : (
                    gamesDesc.map(({ game, totalFpts, rawFpts, excluded }) => (
                      <div
                        key={game.eventId || game.date}
                        className={`py-1.5 flex items-center justify-between font-mono text-[11px] ${
                          excluded ? 'opacity-80' : ''
                        }`}
                      >
                        <div>
                          <span className="text-slate-200 font-semibold">
                            {game.date?.slice(5) || ''}
                          </span>{' '}
                          <span
                            className={
                              game.isHome ? 'text-emerald-400 font-medium' : 'text-slate-400'
                            }
                          >
                            {game.isHome ? 'vs ' : '@ '}
                            {game.opponentAbbr}
                          </span>
                          <span className="text-slate-500 text-[10px] ml-1">
                            {game.minutes}m
                          </span>
                          {excluded && (
                            <span className="block text-[10.5px] font-sans text-rose-400">
                              Excluido · 0 pts
                            </span>
                          )}
                        </div>
                        <div className="text-right">
                          {excluded ? (
                            <>
                              <span className="text-rose-300 font-bold">0</span>
                              <span className="text-slate-500 text-[10.5px] ml-1 line-through">
                                {formatFptsExact(rawFpts)}
                              </span>
                            </>
                          ) : (
                            <span className="text-amber-300 font-bold">
                              {formatFptsExact(totalFpts)}
                            </span>
                          )}
                          <span className="text-slate-500 text-[10.5px] block">
                            {game.points}p · {game.rebounds}r · {game.assists}a ·{' '}
                            {game.steals + game.blocks}st
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="pt-1.5 border-t border-[#1E293B] text-[10px] text-slate-400 text-center">
                  Pasa el ratón o pulsa <strong className="text-amber-300">Auditar</strong> para ver estadísticas completas.
                </div>
              </div>
            );
          })()}
      </section>
    </div>
  );
}
