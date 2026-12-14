import type { ReactNode } from 'react';
import type { FantasyAbsenceTier, FantasyInjurySeverity, FantasyManualLeagueState } from '../../types/nba';
import { formatShortDate, normalizeSearchText } from '../../utils/analytics';
import { computeOfficialGameFptsBreakdown, formatFptsExact } from '../../utils/fantasyScoring';
import { PlayerAvatar } from '../NbaVisuals';
import { SortableTh } from '../MetricUiHelpers';
import { STICKY_THEAD_CLASS, sortRows, useTableSort } from '../../utils/tableSort';
import type {
  EnrichedFantasyItem,
  InjuryRotationCardData,
  StreamingRoleBreakoutMeta,
} from './fantasyAssistantHelpers';

interface FantasyInjuriesAuditTabProps {
  activeSeasonLabel: string;
  leagueState: FantasyManualLeagueState;
  injuryTierFilter: 'all' | 'punctual_b2b' | 'long_term';
  setInjuryTierFilter: (tier: 'all' | 'punctual_b2b' | 'long_term') => void;
  injuryRotationCards: InjuryRotationCardData[];
  roleBreakoutByPlayerId: Map<string, StreamingRoleBreakoutMeta>;
  enrichedCatalog: EnrichedFantasyItem[];
  auditSearch: string;
  setAuditSearch: (q: string) => void;
  auditedPlayerItem: EnrichedFantasyItem | null;
  setAuditPlayerId: (id: string) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  renderSeverityText: (
    severity: FantasyInjurySeverity,
    statusLabelEs?: string,
    absenceTier?: FantasyAbsenceTier,
    absenceLabelEs?: string
  ) => ReactNode;
  renderAvailabilityLabel: (playerId: string) => ReactNode;
}

export function FantasyInjuriesAuditTab({
  activeSeasonLabel,
  leagueState,
  injuryTierFilter,
  setInjuryTierFilter,
  injuryRotationCards,
  roleBreakoutByPlayerId,
  enrichedCatalog,
  auditSearch,
  setAuditSearch,
  auditedPlayerItem,
  setAuditPlayerId,
  onInspectEntity,
  renderSeverityText,
  renderAvailabilityLabel,
}: FantasyInjuriesAuditTabProps) {
  const {
    sortKey: auditSortKey,
    sortAsc: auditSortAsc,
    toggleSort: toggleAuditSort,
  } = useTableSort<
    | 'date'
    | 'fgm'
    | 'fgmi'
    | 'fg3m'
    | 'fg3mi'
    | 'ftm'
    | 'ftmi'
    | 'oreb'
    | 'dreb'
    | 'ast'
    | 'stocks'
    | 'tov'
    | 'totalFpts'
  >('date', false, ['fgmi', 'ftmi', 'tov']);

  return (
    <div className="space-y-5">
      {/* Panel A: Active Medical Alerts + Same-Team Rotation Streamers */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 sm:p-5 space-y-4 min-w-0 max-w-full">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-100">
              Clasificación Inteligente de Bajas &amp; Relevos de Rotación (Riesgo Cierre Lunes)
            </h3>
            <p className="text-xs text-slate-400">
              Distingue bajas puntuales (DTD / Cuestionable y descansos en Back-to-Back) frente a lesionados de larga duración (Out / IR · 0.0 PJ) y señala los relevos sanos con subida de rol.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-0.5 bg-[#0B1120] border border-[#1E293B] rounded-lg text-xs max-w-full min-w-0">
            {(
              [
                { id: 'all', label: 'Todas las alertas' },
                { id: 'punctual_b2b', label: 'Puntuales y B2B' },
                { id: 'long_term', label: 'Larga duración (Out/IR)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setInjuryTierFilter(opt.id)}
                className={`px-2.5 sm:px-3 py-1.5 rounded-md font-medium transition-colors ${
                  injuryTierFilter === opt.id
                    ? 'bg-orange-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {injuryRotationCards.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">
            No se registran partes médicos ni alertas de descanso en este filtro.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {injuryRotationCards.map(({ injItem, isOnMyRoster, beneficiaries }) => (
              <div
                key={injItem.player.id}
                className={`bg-[#0B1120] border rounded-lg p-3.5 space-y-2.5 ${
                  isOnMyRoster ? 'border-rose-500/50' : 'border-[#1E293B]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PlayerAvatar
                      playerId={injItem.player.id}
                      name={injItem.player.name}
                      teamAbbr={injItem.player.teamAbbr}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspectEntity('player', injItem.player.id)}
                          className="font-semibold text-sm text-slate-100 hover:text-orange-400 truncate"
                        >
                          {injItem.player.name}
                        </button>
                        {isOnMyRoster && (
                          <span className="text-[11px] font-semibold text-orange-400 whitespace-nowrap">
                            · {leagueState.myTeamName}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-400 font-mono tabular-nums">
                        {injItem.player.teamAbbr} · {injItem.player.position} ·{' '}
                        {injItem.stats.seasonAvgFpts.toFixed(1)} FPTS/PJ
                      </div>
                    </div>
                  </div>

                  <div className="text-right text-xs shrink-0">
                    {renderSeverityText(
                      injItem.severity,
                      injItem.injury?.statusLabelEs,
                      injItem.weekly.absenceTier,
                      injItem.weekly.absenceLabelEs
                    )}
                    <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                      {injItem.weekly.playableGamesEst}/{injItem.teamSched.gamesCount} PJ est. ·{' '}
                      {injItem.weekly.lockAdjustedFpts.toFixed(1)} FPTS
                    </div>
                  </div>
                </div>

                {(injItem.injury?.detailEs || injItem.weekly.riskWarningEs) && (
                  <p className="text-xs text-slate-300">
                    {injItem.injury?.detailEs
                      ? `Parte médico: ${injItem.injury.detailEs}`
                      : injItem.weekly.riskWarningEs}
                  </p>
                )}

                {beneficiaries.length > 0 && (
                  <div className="pt-2 border-t border-[#1E293B] space-y-1.5">
                    <p className="text-[11px] text-slate-400">
                      Compañeros sanos que suben rotación ({injItem.player.teamAbbr}):
                    </p>
                    {beneficiaries.map((ben) => {
                      const benBreakout = roleBreakoutByPlayerId.get(ben.player.id);
                      return (
                        <div
                          key={ben.player.id}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => onInspectEntity('player', ben.player.id)}
                            className="text-slate-200 hover:text-orange-400 font-medium truncate text-left"
                          >
                            {ben.player.name} ({ben.player.position}) ·{' '}
                            {renderAvailabilityLabel(ben.player.id)}
                            {benBreakout && (
                              <span className="text-emerald-400 font-mono ml-1">
                                · ▲ +{benBreakout.minDelta.toFixed(1)} MIN
                              </span>
                            )}
                          </button>
                          <span className="font-mono tabular-nums text-slate-300 shrink-0">
                            {ben.stats.last5AvgFpts.toFixed(1)} FPTS (5P) ·{' '}
                            {ben.teamSched.gamesCount} PJ
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Panel B: Verifiable Game-by-Game Official Scoring Breakdown */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
        <div className="p-4 border-b border-[#1E293B] bg-[#0F172A]/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              Auditoría Exacta de Puntuación por Partido (Temporada {activeSeasonLabel})
            </h3>
            <p className="text-xs text-slate-400">
              Fórmula activa: +2 FGM · -1 FGMI · +1 FTM · -1 FTMI · +1 3PM · +0.5 3PMI · +1.5 OREB · +0.75 DREB · +1.5 AST · +2.5 STL · +2.5 BLK · -2 TO · -5 EJ
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Filtrar jugador a auditar..."
              className="px-3 py-1.5 text-xs bg-[#0B1120] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500 w-44"
            />
            <select
              value={auditedPlayerItem?.player.id || ''}
              onChange={(e) => setAuditPlayerId(e.target.value)}
              className="px-3 py-1.5 text-xs bg-[#0B1120] border border-[#1E293B] rounded-lg text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500 max-w-[250px]"
            >
              {enrichedCatalog
                .filter((x) =>
                  !auditSearch.trim()
                    ? true
                    : normalizeSearchText(`${x.player.name} ${x.player.teamAbbr}`).includes(
                        normalizeSearchText(auditSearch)
                      )
                )
                .slice(0, 80)
                .map((x) => (
                  <option key={x.player.id} value={x.player.id}>
                    {x.player.name} ({x.player.teamAbbr}) ·{' '}
                    {formatFptsExact(x.stats.seasonTotalFpts)} tot ·{' '}
                    {x.stats.seasonAvgFpts.toFixed(1)} med
                  </option>
                ))}
            </select>
          </div>
        </div>

        {auditedPlayerItem && (
          <>
            <div className="px-4 py-2.5 bg-[#0B1120]/80 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-x-2 text-slate-300">
                <span className="font-semibold text-slate-100">
                  {auditedPlayerItem.player.name} ({auditedPlayerItem.player.teamAbbr})
                </span>
                <span aria-hidden="true">·</span>
                <span>{renderAvailabilityLabel(auditedPlayerItem.player.id)}</span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 font-mono tabular-nums">
                <span className="text-slate-300">
                  PJ {activeSeasonLabel}:{' '}
                  <strong className="text-slate-100">
                    {auditedPlayerItem.stats.currentSeasonGamesPlayed}
                  </strong>
                </span>
                <span className="text-slate-300">
                  Total Acumulado:{' '}
                  <strong className="text-emerald-400">
                    {formatFptsExact(auditedPlayerItem.stats.seasonTotalFpts)} FPTS
                  </strong>
                </span>
                <span className="text-slate-300">
                  Media Oficial:{' '}
                  <strong className="text-orange-400">
                    {auditedPlayerItem.stats.seasonAvgFpts.toFixed(1)} FPTS/PJ
                  </strong>
                </span>
              </div>
            </div>

            <div className="overflow-auto max-h-[62vh]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className={STICKY_THEAD_CLASS}>
                  <tr className="border-b border-[#1E293B] text-[11px] text-slate-400">
                    <SortableTh
                      label="Fecha / Rival"
                      align="left"
                      compact
                      active={auditSortKey === 'date'}
                      asc={auditSortAsc}
                      onSort={() => toggleAuditSort('date')}
                      className="py-2.5 pl-4 pr-2"
                    />
                    <SortableTh
                      label="FGM (+2)"
                      align="right"
                      compact
                      active={auditSortKey === 'fgm'}
                      asc={auditSortAsc}
                      onSort={() => toggleAuditSort('fgm')}
                      className="py-2.5 px-2"
                    />
                    <SortableTh
                      label="FGMI (-1)"
                      align="right"
                      compact
                      active={auditSortKey === 'fgmi'}
                      asc={auditSortAsc}
                      onSort={() => toggleAuditSort('fgmi')}
                      className="py-2.5 px-2"
                    />
                    <SortableTh
                      label="3PM (+1)"
                      align="right"
                      compact
                      active={auditSortKey === 'fg3m'}
                      asc={auditSortAsc}
                      onSort={() => toggleAuditSort('fg3m')}
                      className="py-2.5 px-2"
                    />
                    <SortableTh
                      label="3PMI (+0.5)"
                      align="right"
                      compact
                      active={auditSortKey === 'fg3mi'}
                      asc={auditSortAsc}
                      onSort={() => toggleAuditSort('fg3mi')}
                      className="py-2.5 px-2"
                    />
                    <SortableTh
                      label="FTM (+1)"
                      align="right"
                      compact
                      active={auditSortKey === 'ftm'}
                      asc={auditSortAsc}
                      onSort={() => toggleAuditSort('ftm')}
                      className="py-2.5 px-2"
                    />
                    <SortableTh
                      label="FTMI (-1)"
                      align="right"
                      compact
                      active={auditSortKey === 'ftmi'}
                      asc={auditSortAsc}
                      onSort={() => toggleAuditSort('ftmi')}
                      className="py-2.5 px-2"
                    />
                    <SortableTh
                      label="OREB (+1.5)"
                      align="right"
                      compact
                      active={auditSortKey === 'oreb'}
                      asc={auditSortAsc}
                      onSort={() => toggleAuditSort('oreb')}
                      className="py-2.5 px-2"
                    />
                    <SortableTh
                      label="DREB (+0.75)"
                      align="right"
                      compact
                      active={auditSortKey === 'dreb'}
                      asc={auditSortAsc}
                      onSort={() => toggleAuditSort('dreb')}
                      className="py-2.5 px-2"
                    />
                    <SortableTh
                      label="AST (+1.5)"
                      align="right"
                      compact
                      active={auditSortKey === 'ast'}
                      asc={auditSortAsc}
                      onSort={() => toggleAuditSort('ast')}
                      className="py-2.5 px-2"
                    />
                    <SortableTh
                      label="STL/BLK (+2.5)"
                      align="right"
                      compact
                      active={auditSortKey === 'stocks'}
                      asc={auditSortAsc}
                      onSort={() => toggleAuditSort('stocks')}
                      className="py-2.5 px-2"
                    />
                    <SortableTh
                      label="TO (-2)"
                      align="right"
                      compact
                      active={auditSortKey === 'tov'}
                      asc={auditSortAsc}
                      onSort={() => toggleAuditSort('tov')}
                      className="py-2.5 px-2"
                    />
                    <SortableTh
                      label="Total FPTS"
                      align="right"
                      compact
                      active={auditSortKey === 'totalFpts'}
                      asc={auditSortAsc}
                      onSort={() => toggleAuditSort('totalFpts')}
                      className="py-2.5 pl-2 pr-4"
                    />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]/70 font-mono tabular-nums">
                  {(() => {
                    const baseAuditRows = auditedPlayerItem.player.games
                      .filter((g) =>
                        auditedPlayerItem.stats.currentSeasonGamesPlayed > 0
                          ? g.seasonLabel === activeSeasonLabel
                          : true
                      )
                      .slice(0, 15)
                      .map((g) => ({
                        g,
                        b: computeOfficialGameFptsBreakdown(g, 0),
                      }));
                    if (!auditSortKey) return baseAuditRows;
                    return sortRows(
                      baseAuditRows,
                      ({ g, b }) => {
                        switch (auditSortKey) {
                          case 'date':
                            return g.date;
                          case 'fgm':
                            return b.fgm;
                          case 'fgmi':
                            return b.fgmi;
                          case 'fg3m':
                            return b.fg3m;
                          case 'fg3mi':
                            return b.fg3mi;
                          case 'ftm':
                            return b.ftm;
                          case 'ftmi':
                            return b.ftmi;
                          case 'oreb':
                            return b.oreb;
                          case 'dreb':
                            return b.dreb;
                          case 'ast':
                            return b.ast;
                          case 'stocks':
                            return b.stl + b.blk;
                          case 'tov':
                            return b.tov;
                          case 'totalFpts':
                            return b.totalFpts;
                          default:
                            return g.date;
                        }
                      },
                      auditSortAsc
                    );
                  })().map(({ g, b }) => (
                    <tr key={`${g.eventId}-${g.date}`} className="hover:bg-[#182338]">
                      <td className="py-2 pl-4 pr-2 whitespace-nowrap font-sans text-slate-200">
                        <span className="font-mono text-slate-400">
                          {formatShortDate(g.date)}
                        </span>{' '}
                        · {g.isHome ? 'vs' : '@'} {g.opponentAbbr}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-200">
                        {b.fgm} ({b.fgmPts > 0 ? `+${formatFptsExact(b.fgmPts)}` : '0'})
                      </td>
                      <td className="py-2 px-2 text-right text-rose-300">
                        {b.fgmi} ({formatFptsExact(b.fgmiPts)})
                      </td>
                      <td className="py-2 px-2 text-right text-slate-200">
                        {b.fg3m} ({b.fg3mPts > 0 ? `+${formatFptsExact(b.fg3mPts)}` : '0'})
                      </td>
                      <td className="py-2 px-2 text-right text-emerald-300">
                        {b.fg3mi} ({b.fg3miPts > 0 ? `+${formatFptsExact(b.fg3miPts)}` : '0'})
                      </td>
                      <td className="py-2 px-2 text-right text-slate-200">
                        {b.ftm} ({b.ftmPts > 0 ? `+${formatFptsExact(b.ftmPts)}` : '0'})
                      </td>
                      <td className="py-2 px-2 text-right text-rose-300">
                        {b.ftmi} ({formatFptsExact(b.ftmiPts)})
                      </td>
                      <td className="py-2 px-2 text-right text-slate-200">
                        {b.oreb} ({b.orebPts > 0 ? `+${formatFptsExact(b.orebPts)}` : '0'})
                      </td>
                      <td className="py-2 px-2 text-right text-slate-200">
                        {b.dreb} ({b.drebPts > 0 ? `+${formatFptsExact(b.drebPts)}` : '0'})
                      </td>
                      <td className="py-2 px-2 text-right text-slate-200">
                        {b.ast} ({b.astPts > 0 ? `+${formatFptsExact(b.astPts)}` : '0'})
                      </td>
                      <td className="py-2 px-2 text-right text-emerald-300">
                        {b.stl + b.blk} (
                        {b.stlPts + b.blkPts > 0
                          ? `+${formatFptsExact(b.stlPts + b.blkPts)}`
                          : '0'}
                        )
                      </td>
                      <td className="py-2 px-2 text-right text-rose-400">
                        {b.tov} ({formatFptsExact(b.tovPts)})
                      </td>
                      <td className="py-2 pl-2 pr-4 text-right font-bold text-orange-400">
                        {formatFptsExact(b.totalFpts)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
