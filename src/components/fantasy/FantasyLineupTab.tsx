import type { ReactNode } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Info,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type {
  FantasyAbsenceTier,
  FantasyInjurySeverity,
  FantasyManualLeagueState,
  FantasyWeekWindow,
  PlayerSummary,
  TeamSummary,
} from '../../types/nba';
import { formatFptsExact } from '../../utils/fantasyScoring';
import { STICKY_THEAD_CLASS } from '../../utils/tableSort';
import type { UnifiedTableFiltersState } from '../../utils/entityFilters';
import { PlayerAvatar } from '../NbaVisuals';
import { SortableTh } from '../MetricUiHelpers';
import { UnifiedEntityFilterBar } from '../UnifiedEntityFilterBar';
import {
  renderScheduleInfoIcon,
  type FantasyTab,
  type ManagerModalTab,
  type MyRosterEnrichedItem,
  type RosterSortKey,
  type StreamingRadarAlert,
  type WaiverQuickSortMode,
  type WeeklyLineupCoverageData,
} from './fantasyAssistantHelpers';

interface FantasyLineupTabProps {
  leagueState: FantasyManualLeagueState;
  activeWeek: FantasyWeekWindow | null;
  effectiveWeeks: FantasyWeekWindow[];
  selectedWeekId: string;
  setSelectedWeekId: (id: string) => void;
  effectivePlayers: PlayerSummary[];
  teams: TeamSummary[];
  myRosterEnriched: MyRosterEnrichedItem[];
  myStarters: MyRosterEnrichedItem[];
  myBench: MyRosterEnrichedItem[];
  displayedStarters: MyRosterEnrichedItem[];
  displayedBench: MyRosterEnrichedItem[];
  optimalStarterIds: Set<string>;
  weeklyLineupCoverage: WeeklyLineupCoverageData;
  streamingRadarAlerts: StreamingRadarAlert[];
  rosterUnifiedFilters: UnifiedTableFiltersState;
  setRosterUnifiedFilters: (next: UnifiedTableFiltersState) => void;
  rosterUnifiedActive: boolean;
  rosterSortKey: RosterSortKey;
  rosterSortAsc: boolean;
  onRosterSort: (key: RosterSortKey) => void;
  onAutoOptimizeStarters: () => void;
  onTogglePlayerSlot: (playerId: string) => void;
  onOpenManagerModal: (tab: ManagerModalTab) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onInspectPlayerLogs: (playerId: string | null) => void;
  onJumpToStreamingWaivers: (
    onlyBreakouts: boolean,
    sortMode: WaiverQuickSortMode,
    tab: FantasyTab
  ) => void;
  onSelectFantasyTab: (tab: FantasyTab) => void;
  renderSeverityText: (
    severity: FantasyInjurySeverity,
    statusLabelEs?: string,
    absenceTier?: FantasyAbsenceTier,
    absenceLabelEs?: string
  ) => ReactNode;
}

export function FantasyLineupTab({
  leagueState,
  activeWeek,
  effectiveWeeks,
  selectedWeekId,
  setSelectedWeekId,
  effectivePlayers,
  teams,
  myRosterEnriched,
  myStarters,
  myBench,
  displayedStarters,
  displayedBench,
  optimalStarterIds,
  weeklyLineupCoverage,
  streamingRadarAlerts,
  rosterUnifiedFilters,
  setRosterUnifiedFilters,
  rosterUnifiedActive,
  rosterSortKey,
  rosterSortAsc,
  onRosterSort,
  onAutoOptimizeStarters,
  onTogglePlayerSlot,
  onOpenManagerModal,
  onInspectEntity,
  onInspectPlayerLogs,
  onJumpToStreamingWaivers,
  onSelectFantasyTab,
  renderSeverityText,
}: FantasyLineupTabProps) {
  return (
    <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden min-w-0 max-w-full">
      {myRosterEnriched.length === 0 ? (
        <div className="py-12 px-6 text-center max-w-xl mx-auto space-y-4">
          <h3 className="text-base font-bold text-slate-100">
            Configura los 12 jugadores de tu equipo y las plantillas rivales
          </h3>
          <p className="text-xs sm:text-sm text-slate-400">
            Añade tus 12 contratos mediante el buscador o pegando tu lista de nombres, y registra las plantillas de tus rivales. Todo queda guardado permanentemente en disco y navegador sin borrarse al reiniciar.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onOpenManagerModal('my_team')}
              className="px-4 py-2 text-xs font-semibold bg-orange-500 hover:bg-orange-400 text-slate-950 rounded-lg transition-colors"
            >
              Configurar mi plantilla (12 contratos)
            </button>
            <button
              type="button"
              onClick={() => onOpenManagerModal('rivals_manager')}
              className="px-4 py-2 text-xs font-medium bg-[#0B1120] border border-[#1E293B] hover:border-slate-600 text-slate-300 hover:text-white rounded-lg transition-colors"
            >
              Registrar equipos rivales
            </button>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-[#1E293B]">
          {/* Action Toolbar */}
          <div className="px-4 py-3.5 bg-[#0F172A]/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
            <div className="space-y-0.5 min-w-0">
              <h3 className="text-sm font-semibold text-slate-100">
                {leagueState.myTeamName} · Cierre Semanal ({activeWeek?.label}:{' '}
                {activeWeek?.rangeLabel})
              </h3>
              <p className="text-xs text-slate-400">
                Los 10 titulares quedan bloqueados el lunes sin cambios entre semana; cualquier ausencia suma 0.0 FPTS en ese partido.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => {
                  const ajayOrFirst =
                    myStarters.find((s) => s.player.name.includes('Ajay'))?.player.id ||
                    myStarters[0]?.player.id ||
                    effectivePlayers[0]?.id ||
                    null;
                  onInspectPlayerLogs(ajayOrFirst);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-amber-500/25 hover:bg-amber-500/35 border-2 border-amber-500/60 text-amber-200 rounded-lg transition-all shadow-sm max-w-full text-left"
                title="Abre el panel de corrección manual de puntos por partido (± FPTS), explicación y desglose oficial"
              >
                <Edit3 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>✏️ Auditar / Corregir Puntos de Partido (±)</span>
              </button>
              <button
                type="button"
                onClick={onAutoOptimizeStarters}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-lg transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Auto-Optimizar 10 Titulares</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenManagerModal('my_team')}
                className="px-3 py-1.5 text-xs font-medium bg-[#0B1120] border border-[#1E293B] hover:border-slate-600 text-slate-300 hover:text-white rounded-lg transition-colors"
              >
                Editar plantilla
              </button>
            </div>
          </div>

          {/* Inline Week Selector directly inside Mi Equipo */}
          {effectiveWeeks.length > 0 &&
            (() => {
              const activeIdx = effectiveWeeks.findIndex(
                (w) => w.id === (activeWeek?.id || selectedWeekId)
              );
              const canPrev = activeIdx > 0;
              const canNext = activeIdx >= 0 && activeIdx < effectiveWeeks.length - 1;
              return (
                <div className="px-4 py-2.5 bg-[#0B1120]/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <Calendar className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 shrink-0">
                      Semana activa:
                    </span>
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={!canPrev}
                        onClick={() =>
                          canPrev && setSelectedWeekId(effectiveWeeks[activeIdx - 1].id)
                        }
                        aria-label="Semana anterior"
                        className="p-1 rounded-md bg-[#131C2E] border border-[#1E293B] text-slate-300 hover:text-white hover:border-orange-500/50 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={!canNext}
                        onClick={() =>
                          canNext && setSelectedWeekId(effectiveWeeks[activeIdx + 1].id)
                        }
                        aria-label="Semana siguiente"
                        className="p-1 rounded-md bg-[#131C2E] border border-[#1E293B] text-slate-300 hover:text-white hover:border-orange-500/50 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
                    {effectiveWeeks.map((wk) => {
                      const isSelected = wk.id === (activeWeek?.id || selectedWeekId);
                      return (
                        <button
                          key={wk.id}
                          type="button"
                          onClick={() => setSelectedWeekId(wk.id)}
                          className={`shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] border transition-colors text-left leading-tight ${
                            isSelected
                              ? 'bg-orange-500/15 border-orange-500/60 text-orange-200 font-semibold'
                              : 'bg-[#131C2E]/80 border-[#1E293B] text-slate-400 hover:text-slate-200 hover:border-slate-600'
                          }`}
                        >
                          <span className="block whitespace-nowrap">
                            {wk.label}
                            {wk.isLocked ? ' · Bloq.' : ''}
                          </span>
                          <span
                            className={`block text-[10px] font-mono whitespace-nowrap ${
                              isSelected ? 'text-orange-300/90' : 'text-slate-500'
                            }`}
                          >
                            {wk.rangeLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          {activeWeek?.hasPendingCupGames && (
            <div className="px-4 py-2 bg-amber-500/10 border-t border-amber-500/20 flex items-center gap-2 text-[11px] text-amber-200">
              <Info className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>
                Semana con eliminatorias de <strong>NBA Cup</strong>: los equipos en cuartos ya suman su partido garantizado (+1 PJ de semifinal o repesca regular) y la tabla se actualiza automáticamente al definirse los cruces.
              </span>
            </div>
          )}

          {/* Daily Coverage & Gap Strip + Streaming Radar Shortcut */}
          {weeklyLineupCoverage.days.length > 0 && (
            <div className="px-4 py-3 bg-[#0B1120]/45 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-x-2 text-slate-300">
                  <span className="font-semibold text-slate-100">
                    Cobertura diaria de tus 10 titulares
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-400">
                    Días con huecos o riesgo médico:{' '}
                    <strong className="text-amber-300 font-mono">
                      {weeklyLineupCoverage.gapDaysSummaryLabel}
                    </strong>
                  </span>
                </div>

                {streamingRadarAlerts.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onJumpToStreamingWaivers(true, 'streamingRole', 'waivers')
                    }
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-400 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0"
                  >
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>
                      Ver {streamingRadarAlerts.length} alertas Streaming Min/Uso libres →
                    </span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5">
                {weeklyLineupCoverage.days.map((d) => (
                  <div
                    key={d.dateIso}
                    className={`px-2.5 py-2 rounded-md border text-xs font-mono tabular-nums ${
                      d.isGapDay
                        ? 'bg-[#131C2E] border-amber-500/35'
                        : 'bg-[#0F172A]/70 border-[#1E293B]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-slate-200">
                        {d.dayShortLabel}
                      </span>
                      <span
                        className={
                          d.isGapDay ? 'text-amber-300 font-semibold' : 'text-emerald-400'
                        }
                      >
                        {d.playableStartersEst.toFixed(1)}/{d.scheduledStartersCount} PJ
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] font-sans text-slate-400 truncate">
                      {d.atRiskOrOutCount > 0
                        ? `${d.atRiskOrOutCount} baja/riesgo`
                        : d.isGapDay
                        ? 'Hueco alineación'
                        : 'Carga sólida'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Unified 6-Field Table Filter Block */}
          <div className="p-3 sm:p-4 bg-[#0B1120]/30">
            <UnifiedEntityFilterBar
              filters={rosterUnifiedFilters}
              onChange={setRosterUnifiedFilters}
              players={effectivePlayers}
              teams={teams}
              entityScope="player"
              shownCount={displayedStarters.length + displayedBench.length}
              totalCount={myRosterEnriched.length}
              unitLabel="jugadores en plantilla"
            />
          </div>

          {/* Roster Table (Starters + Bench Split) */}
          <div className="w-full overflow-auto max-h-[82vh] rounded-b-lg border-t border-[#1E293B] pb-8">
            <table className="w-full text-left border-collapse table-auto text-xs">
              <thead className={STICKY_THEAD_CLASS}>
                <tr className="border-b border-[#1E293B] text-[11px] text-slate-400">
                  <SortableTh
                    label="Puesto"
                    align="left"
                    active={rosterSortKey === 'slot'}
                    asc={rosterSortAsc}
                    onSort={() => onRosterSort('slot')}
                    className="py-2 pl-3 pr-1 w-12"
                  />
                  <SortableTh
                    label="Jugador"
                    align="left"
                    active={rosterSortKey === 'name'}
                    asc={rosterSortAsc}
                    onSort={() => onRosterSort('name')}
                    className="py-2 px-1.5 min-w-[130px]"
                  />
                  <SortableTh
                    label="Salud / Parte"
                    align="left"
                    active={rosterSortKey === 'severity'}
                    asc={rosterSortAsc}
                    onSort={() => onRosterSort('severity')}
                    className="py-2 px-1.5"
                  />
                  <SortableTh
                    label="Calendario"
                    align="left"
                    active={rosterSortKey === 'gamesCount'}
                    asc={rosterSortAsc}
                    onSort={() => onRosterSort('gamesCount')}
                    className="py-2 px-1.5"
                  />
                  <SortableTh
                    label="Total"
                    align="right"
                    active={rosterSortKey === 'seasonTotalFpts'}
                    asc={rosterSortAsc}
                    onSort={() => onRosterSort('seasonTotalFpts')}
                    className="py-2 px-1.5"
                  />
                  <SortableTh
                    label="Media"
                    align="right"
                    active={rosterSortKey === 'seasonAvgFpts'}
                    asc={rosterSortAsc}
                    onSort={() => onRosterSort('seasonAvgFpts')}
                    className="py-2 px-1.5"
                  />
                  <SortableTh
                    label="Últ. 5"
                    align="right"
                    active={rosterSortKey === 'last5AvgFpts'}
                    asc={rosterSortAsc}
                    onSort={() => onRosterSort('last5AvgFpts')}
                    className="py-2 px-1.5"
                  />
                  <SortableTh
                    label="Fórmula"
                    align="right"
                    active={rosterSortKey === 'rawFormulaFpts'}
                    asc={rosterSortAsc}
                    onSort={() => onRosterSort('rawFormulaFpts')}
                    className="py-2 px-1.5"
                  />
                  <SortableTh
                    label="Proy."
                    align="right"
                    active={rosterSortKey === 'lockAdjustedFpts'}
                    asc={rosterSortAsc}
                    onSort={() => onRosterSort('lockAdjustedFpts')}
                    className="py-2 px-1.5"
                  />
                  <SortableTh
                    label="Slot"
                    align="right"
                    active={rosterSortKey === 'action'}
                    asc={rosterSortAsc}
                    onSort={() => onRosterSort('action')}
                    className="py-2 pl-1 pr-3 w-16"
                  />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]/80 text-xs">
                {/* 10 Active Starters */}
                <tr className="bg-[#0B1120]/50">
                  <td
                    colSpan={10}
                    className="py-1.5 px-3 text-[11px] font-semibold text-emerald-400"
                  >
                    Titulares Activos que Puntúan ({displayedStarters.length}
                    {rosterUnifiedActive ? ` de ${myStarters.length}` : ''}/10)
                  </td>
                </tr>
                {displayedStarters.map((item, idx) => {
                  const shouldBench = !optimalStarterIds.has(item.player.id);
                  const hasCorrection = Boolean(
                    leagueState.gameCorrections &&
                      Object.keys(leagueState.gameCorrections).some((k) =>
                        k.startsWith(`${item.player.id}:`)
                      )
                  );
                  return (
                    <tr
                      key={item.player.id}
                      className="hover:bg-[#182338] transition-colors"
                    >
                      <td className="py-2 pl-3 pr-1 font-mono tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-emerald-400">
                          TIT #{idx + 1}
                        </span>
                        {shouldBench && (
                          <span className="block text-[10px] text-amber-300 font-sans">
                            Mejor sentar
                          </span>
                        )}
                      </td>
                      <td className="py-1 px-1.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <PlayerAvatar
                            playerId={item.player.id}
                            name={item.player.name}
                            teamAbbr={item.player.teamAbbr}
                            size="xs"
                          />
                          <div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onInspectEntity('player', item.player.id)}
                                className="font-semibold text-slate-100 hover:text-orange-400 transition-colors"
                              >
                                {item.player.name}
                              </button>
                              <button
                                type="button"
                                onClick={() => onInspectPlayerLogs(item.player.id)}
                                className="p-1 text-amber-400 hover:text-amber-200 hover:bg-amber-500/20 rounded transition-colors"
                                title={`Auditar / Corregir puntos (${item.stats.currentSeasonGamesPlayed} PJ)`}
                                aria-label={`Auditar o corregir puntos de ${item.player.name}`}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              <span>
                                {item.player.teamAbbr} · {item.player.position}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-1 px-1.5 max-w-[130px] xl:max-w-[160px]">
                        <div>
                          {renderSeverityText(
                            item.severity,
                            item.injury?.statusLabelEs,
                            item.weekly.absenceTier,
                            item.weekly.absenceLabelEs
                          )}
                        </div>
                        {(item.weekly.riskWarningEs || item.injury?.detailEs) && (
                          <div
                            className="text-[10px] text-slate-400 truncate"
                            title={item.weekly.riskWarningEs || item.injury?.detailEs}
                          >
                            {item.injury?.detailEs || item.weekly.riskWarningEs}
                          </div>
                        )}
                      </td>
                      <td className="py-1 px-1.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                          <span className="font-mono tabular-nums font-semibold text-slate-200 text-xs shrink-0">
                            {item.teamSched.gamesCount} PJ
                            {item.teamSched.b2bCount > 0
                              ? ` (${item.teamSched.b2bCount}B)`
                              : ''}
                          </span>
                          {renderScheduleInfoIcon(item.teamSched)}
                        </div>
                      </td>
                      <td className="py-2 px-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onInspectPlayerLogs(item.player.id)}
                          className="group inline-flex items-center justify-end gap-1 hover:text-amber-300 transition-colors"
                          title="Ver auditoría y corregir puntos de este jugador"
                        >
                          <span className="font-semibold text-slate-100 group-hover:text-amber-300">
                            {formatFptsExact(item.stats.seasonTotalFpts)}
                          </span>
                          <span
                            className={`text-xs ml-0.5 ${
                              hasCorrection
                                ? 'text-amber-400 font-bold'
                                : 'opacity-0 group-hover:opacity-100 text-amber-400/80'
                            }`}
                            title={
                              hasCorrection
                                ? 'Incluye corrección manual en auditoría oficial'
                                : 'Corregir puntos'
                            }
                          >
                            ✏️
                          </span>
                        </button>
                      </td>
                      <td className="py-2 px-1.5 text-right font-mono tabular-nums text-slate-200">
                        {item.stats.seasonAvgFpts.toFixed(1)}
                      </td>
                      <td
                        className={`py-2 px-1.5 text-right font-mono tabular-nums font-medium ${
                          item.stats.formDeltaLast5 >= 0
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {item.stats.last5AvgFpts.toFixed(1)}
                      </td>
                      <td className="py-2 px-1.5 text-right font-mono tabular-nums text-slate-300">
                        {item.weekly.rawFormulaFpts.toFixed(1)}
                      </td>
                      <td className="py-2 px-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="font-bold text-orange-400 block">
                          {item.weekly.lockAdjustedFpts.toFixed(1)}
                        </span>
                        {item.weekly.playableGamesEst !== item.teamSched.gamesCount && (
                          <span className="text-[10px] text-slate-400 block">
                            {item.weekly.playableGamesEst}/{item.teamSched.gamesCount} PJ
                            est.
                          </span>
                        )}
                      </td>
                      <td className="py-2 pl-1 pr-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onTogglePlayerSlot(item.player.id)}
                          className="px-2 py-0.5 rounded text-[10px] bg-[#0B1120] border border-[#1E293B] hover:border-slate-500 text-slate-300 hover:text-white transition-colors"
                        >
                          Banquillo
                        </button>
                      </td>
                    </tr>
                  );
                })}

                {/* Bench Reserves Header */}
                <tr className="sticky top-[37px] z-10 bg-[#0F172A] border-t-2 border-b border-[#1E293B]">
                  <td colSpan={10} className="py-2 px-3 text-[11px] font-bold text-slate-300">
                    Reservas en Banquillo — No Puntúan ({displayedBench.length}
                    {rosterUnifiedActive ? ` de ${myBench.length}` : ''} activos / 3 plazas de reserva)
                  </td>
                </tr>
                {displayedBench.map((item, idx) => {
                  const shouldStart = optimalStarterIds.has(item.player.id);
                  const hasCorrection = Boolean(
                    leagueState.gameCorrections &&
                      Object.keys(leagueState.gameCorrections).some((k) =>
                        k.startsWith(`${item.player.id}:`)
                      )
                  );
                  return (
                    <tr
                      key={item.player.id}
                      className="bg-[#0B1120]/25 hover:bg-[#182338] transition-colors"
                    >
                      <td className="py-2 pl-3 pr-1 font-mono tabular-nums whitespace-nowrap">
                        <span className="text-slate-400">RES #{idx + 1}</span>
                        {shouldStart && (
                          <span className="block text-[10px] text-emerald-400 font-sans font-semibold">
                            Subir
                          </span>
                        )}
                      </td>
                      <td className="py-1 px-1.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <PlayerAvatar
                            playerId={item.player.id}
                            name={item.player.name}
                            teamAbbr={item.player.teamAbbr}
                            size="xs"
                          />
                          <div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onInspectEntity('player', item.player.id)}
                                className="font-semibold text-slate-200 hover:text-orange-400 transition-colors"
                              >
                                {item.player.name}
                              </button>
                              <button
                                type="button"
                                onClick={() => onInspectPlayerLogs(item.player.id)}
                                className="p-1 text-amber-400 hover:text-amber-200 hover:bg-amber-500/20 rounded transition-colors"
                                title={`Auditar / Corregir puntos (${item.stats.currentSeasonGamesPlayed} PJ)`}
                                aria-label={`Auditar o corregir puntos de ${item.player.name}`}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <div className="text-[10px] text-slate-500 font-mono">
                              <span>
                                {item.player.teamAbbr} · {item.player.position}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-1 px-1.5 max-w-[130px] xl:max-w-[160px]">
                        <div>
                          {renderSeverityText(
                            item.severity,
                            item.injury?.statusLabelEs,
                            item.weekly.absenceTier,
                            item.weekly.absenceLabelEs
                          )}
                        </div>
                        {(item.weekly.riskWarningEs || item.injury?.detailEs) && (
                          <div
                            className="text-[10px] text-slate-400 truncate"
                            title={item.weekly.riskWarningEs || item.injury?.detailEs}
                          >
                            {item.injury?.detailEs || item.weekly.riskWarningEs}
                          </div>
                        )}
                      </td>
                      <td className="py-1 px-1.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                          <span className="font-mono tabular-nums text-slate-300 font-semibold text-xs shrink-0">
                            {item.teamSched.gamesCount} PJ
                            {item.teamSched.b2bCount > 0
                              ? ` (${item.teamSched.b2bCount}B)`
                              : ''}
                          </span>
                          {renderScheduleInfoIcon(item.teamSched)}
                        </div>
                      </td>
                      <td className="py-2 px-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onInspectPlayerLogs(item.player.id)}
                          className="group inline-flex items-center justify-end gap-1 hover:text-amber-300 transition-colors"
                          title="Ver auditoría y corregir puntos de este jugador"
                        >
                          <span className="font-semibold text-slate-200 group-hover:text-amber-300">
                            {formatFptsExact(item.stats.seasonTotalFpts)}
                          </span>
                          <span
                            className={`text-xs ml-0.5 ${
                              hasCorrection
                                ? 'text-amber-400 font-bold'
                                : 'opacity-0 group-hover:opacity-100 text-amber-400/80'
                            }`}
                            title={
                              hasCorrection
                                ? 'Incluye corrección manual en auditoría oficial'
                                : 'Corregir puntos'
                            }
                          >
                            ✏️
                          </span>
                        </button>
                      </td>
                      <td className="py-2 px-1.5 text-right font-mono tabular-nums text-slate-300">
                        {item.stats.seasonAvgFpts.toFixed(1)}
                      </td>
                      <td className="py-2 px-1.5 text-right font-mono tabular-nums text-slate-300">
                        {item.stats.last5AvgFpts.toFixed(1)}
                      </td>
                      <td className="py-2 px-1.5 text-right font-mono tabular-nums text-slate-400">
                        {item.weekly.rawFormulaFpts.toFixed(1)}
                      </td>
                      <td className="py-2 px-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-slate-300 block">
                          {item.weekly.lockAdjustedFpts.toFixed(1)}
                        </span>
                        {item.weekly.playableGamesEst !== item.teamSched.gamesCount && (
                          <span className="text-[10px] text-slate-500 block">
                            {item.weekly.playableGamesEst}/{item.teamSched.gamesCount} PJ
                            est.
                          </span>
                        )}
                      </td>
                      <td className="py-2 pl-1 pr-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onTogglePlayerSlot(item.player.id)}
                          className="px-2 py-0.5 rounded text-[10px] bg-orange-500 hover:bg-orange-400 text-slate-950 font-semibold transition-colors"
                        >
                          Titular
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {Array.from({ length: Math.max(0, 3 - myBench.length) }).map(
                  (_, emptyIdx) => {
                    const slotNum = myBench.length + emptyIdx + 1;
                    return (
                      <tr
                        key={`empty-bench-${slotNum}`}
                        className="bg-[#0B1120]/10 border-t border-dashed border-[#1E293B]/70 text-slate-500 hover:bg-[#0B1120]/30 transition-colors"
                      >
                        <td className="py-2.5 pl-3 pr-1 font-mono text-[11px] whitespace-nowrap">
                          <span className="text-slate-500 font-semibold">
                            RES #{slotNum}
                          </span>
                        </td>
                        <td
                          colSpan={8}
                          className="py-2.5 px-2 text-xs italic text-slate-400 font-sans"
                        >
                          Plaza de Banquillo Libre ({slotNum}ª ficha reserva) — Puedes incorporar un jugador disponible desde Agentes Libres.
                        </td>
                        <td className="py-2.5 pr-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onSelectFantasyTab('waivers')}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-500/10 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/40 rounded-lg transition-colors whitespace-nowrap"
                          >
                            + Fichar Agente Libre
                          </button>
                        </td>
                      </tr>
                    );
                  }
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
