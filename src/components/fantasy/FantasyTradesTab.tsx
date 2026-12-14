import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { Plus, Search, X } from 'lucide-react';
import type { FantasyManualLeagueState, FantasyWeekWindow } from '../../types/nba';
import { normalizeSearchText } from '../../utils/analytics';
import { formatFptsExact } from '../../utils/fantasyScoring';
import { countRemainingGamesForTeam, getEasternTodayIso } from '../../utils/staticSchedule';
import { buildComparisonSnapshotBlob } from '../../utils/exportImageCard';
import { STICKY_THEAD_CLASS, sortRows, useTableSort } from '../../utils/tableSort';
import { PlayerAvatar } from '../NbaVisuals';
import { ExportImageButton } from '../ExportImageButton';
import { SortableTh } from '../MetricUiHelpers';
import type { EnrichedFantasyItem, TradeEvaluationData } from './fantasyAssistantHelpers';

interface FantasyTradesTabProps {
  leagueState: FantasyManualLeagueState;
  activeWeek: FantasyWeekWindow | null;
  enrichedCatalog: EnrichedFantasyItem[];
  rivalOwnerByPlayerId: Map<string, { teamKey: string; teamName: string }>;
  tradeEvaluation: TradeEvaluationData;
  includeWaiverStreamSlotInTrade: boolean;
  setIncludeWaiverStreamSlotInTrade: (val: boolean) => void;
  setTradeSendIds: Dispatch<SetStateAction<string[]>>;
  setTradeReceiveIds: Dispatch<SetStateAction<string[]>>;
  onApplyTradeToLeague: () => void;
}

export function FantasyTradesTab({
  leagueState,
  activeWeek,
  enrichedCatalog,
  rivalOwnerByPlayerId,
  tradeEvaluation,
  includeWaiverStreamSlotInTrade,
  setIncludeWaiverStreamSlotInTrade,
  setTradeSendIds,
  setTradeReceiveIds,
  onApplyTradeToLeague,
}: FantasyTradesTabProps) {
  const [tradePickerSide, setTradePickerSide] = useState<'send' | 'receive' | null>(null);
  const [tradeSearchQuery, setTradeSearchQuery] = useState('');

  const {
    sortKey: tradeTableSortKey,
    sortAsc: tradeTableSortAsc,
    toggleSort: toggleTradeTableSort,
  } = useTableSort<'label' | 'send' | 'receive' | 'diff'>(null, false, ['label']);

  const filteredTradePickerPlayers = useMemo(() => {
    const q = normalizeSearchText(tradeSearchQuery);
    const source =
      tradePickerSide === 'send' && leagueState.roster.length > 0 && !q
        ? enrichedCatalog.filter((x) =>
            leagueState.roster.some((c) => c.playerId === x.player.id)
          )
        : enrichedCatalog;
    return source
      .filter((x) =>
        !q
          ? true
          : normalizeSearchText(
              `${x.player.name} ${x.player.teamAbbr} ${x.player.position}`
            ).includes(q)
      )
      .sort((a, b) => b.stats.seasonAvgFpts - a.stats.seasonAvgFpts)
      .slice(0, 28);
  }, [tradeSearchQuery, tradePickerSide, enrichedCatalog, leagueState.roster]);

  return (
    <>
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 sm:p-5 space-y-5 min-w-0 max-w-full">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[#1E293B] min-w-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-100 flex flex-wrap items-center gap-2">
              <span>⚡ Simulador de Traspasos Proyectivo (Net Impact)</span>
              <span className="text-xs px-2 py-0.5 rounded bg-orange-500/20 text-orange-300 font-mono font-normal">
                Proyecciones ROS &amp; Densidad
              </span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Impacto neto calculado con proyecciones Rest-of-Season (ROS), densidad de partidos restantes según el calendario oficial y simulación de hueco streaming o corte obligatorio (Tope 12 contratos).
            </p>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={includeWaiverStreamSlotInTrade}
              onChange={(e) => setIncludeWaiverStreamSlotInTrade(e.target.checked)}
              className="accent-orange-500 rounded"
            />
            <span>Valorar hueco libre ganado en traspasos 2x1</span>
          </label>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Side A: Players Sent */}
          <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-orange-400">
                Jugadores que Entregas
              </h4>
              <button
                type="button"
                onClick={() => {
                  setTradePickerSide('send');
                  setTradeSearchQuery('');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 font-semibold text-xs transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Añadir jugador</span>
              </button>
            </div>

            {tradeEvaluation.sendItems.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Añade uno o varios jugadores que saldrían de {leagueState.myTeamName}.
              </p>
            ) : (
              <div className="space-y-2">
                {tradeEvaluation.sendItems.map((item) => {
                  const rosGames = countRemainingGamesForTeam(
                    item.player.teamAbbr,
                    getEasternTodayIso()
                  );
                  const rosFpts = item.stats.weightedFptsPerGame * rosGames;
                  return (
                    <div
                      key={item.player.id}
                      className="flex items-center justify-between px-3 py-2 bg-[#131C2E] border border-[#1E293B] rounded-lg text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <PlayerAvatar
                          playerId={item.player.id}
                          name={item.player.name}
                          teamAbbr={item.player.teamAbbr}
                          size="xs"
                        />
                        <div>
                          <span className="font-semibold text-slate-100">
                            {item.player.name}
                          </span>
                          <span className="block text-[11px] text-slate-400 font-mono">
                            {item.player.teamAbbr} · {item.stats.seasonAvgFpts.toFixed(1)} FPTS/PJ · {rosGames} PJ ROS (~{rosFpts.toFixed(0)} FPTS)
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setTradeSendIds((prev) =>
                            prev.filter((id) => id !== item.player.id)
                          )
                        }
                        className="text-slate-400 hover:text-rose-400"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {tradeEvaluation.forcedDropItem && (
              <div className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-center justify-between">
                <span>
                  Corte obligatorio por tope de 12:{' '}
                  <strong>{tradeEvaluation.forcedDropItem.player.name}</strong>
                </span>
                <span className="font-mono tabular-nums">
                  -{tradeEvaluation.forcedDropItem.stats.weightedFptsPerGame.toFixed(1)} FPTS/PJ
                </span>
              </div>
            )}
          </div>

          {/* Side B: Players Received */}
          <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-emerald-400">
                Jugadores que Recibes
              </h4>
              <button
                type="button"
                onClick={() => {
                  setTradePickerSide('receive');
                  setTradeSearchQuery('');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Añadir jugador</span>
              </button>
            </div>

            {tradeEvaluation.receiveItems.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Añade los jugadores que recibirías en la operación.
              </p>
            ) : (
              <div className="space-y-2">
                {tradeEvaluation.receiveItems.map((item) => {
                  const rivalOwner = rivalOwnerByPlayerId.get(item.player.id);
                  const rosGames = countRemainingGamesForTeam(
                    item.player.teamAbbr,
                    getEasternTodayIso()
                  );
                  const rosFpts = item.stats.weightedFptsPerGame * rosGames;
                  return (
                    <div
                      key={item.player.id}
                      className="flex items-center justify-between px-3 py-2 bg-[#131C2E] border border-[#1E293B] rounded-lg text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <PlayerAvatar
                          playerId={item.player.id}
                          name={item.player.name}
                          teamAbbr={item.player.teamAbbr}
                          size="xs"
                        />
                        <div>
                          <span className="font-semibold text-slate-100">
                            {item.player.name}
                          </span>
                          <span className="block text-[11px] text-slate-400 font-mono">
                            {item.player.teamAbbr} · {item.stats.seasonAvgFpts.toFixed(1)} FPTS/PJ · {rosGames} PJ ROS (~{rosFpts.toFixed(0)} FPTS)
                            {rivalOwner ? ` · En ${rivalOwner.teamName}` : ''}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setTradeReceiveIds((prev) =>
                            prev.filter((id) => id !== item.player.id)
                          )
                        }
                        className="text-slate-400 hover:text-rose-400"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {tradeEvaluation.addedStreamItem && (
              <div className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-center justify-between">
                <span>
                  Hueco libre ganado (Mejor Agente Libre:{' '}
                  <strong>{tradeEvaluation.addedStreamItem.player.name}</strong>)
                </span>
                <span className="font-mono tabular-nums">
                  +{tradeEvaluation.addedStreamItem.stats.weightedFptsPerGame.toFixed(1)} FPTS/PJ
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Detailed Rule-by-Rule Trade Comparison */}
        {(tradeEvaluation.sendItems.length > 0 ||
          tradeEvaluation.receiveItems.length > 0) && (
          <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-xs sm:text-sm font-bold">
                <span className="font-sans text-xs font-semibold text-slate-200">
                  Veredicto Neto Oficial:
                </span>
                <span
                  className={
                    tradeEvaluation.netPerGame >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }
                >
                  Por partido: {tradeEvaluation.netPerGame >= 0 ? '+' : ''}
                  {tradeEvaluation.netPerGame.toFixed(1)} FPTS/PJ
                </span>
                <span
                  className={
                    tradeEvaluation.netWeek >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }
                >
                  {activeWeek?.label || 'Semana'}:{' '}
                  {tradeEvaluation.netWeek >= 0 ? '+' : ''}
                  {tradeEvaluation.netWeek.toFixed(1)} FPTS
                </span>
                <span
                  className={
                    tradeEvaluation.netRosTotalFpts >= 0
                      ? 'text-cyan-300 bg-cyan-950/60 border border-cyan-500/40 px-2 py-0.5 rounded text-xs'
                      : 'text-amber-300 bg-amber-950/60 border border-amber-500/40 px-2 py-0.5 rounded text-xs'
                  }
                >
                  Impacto ROS: {tradeEvaluation.netRosTotalFpts >= 0 ? '+' : ''}
                  {tradeEvaluation.netRosTotalFpts.toFixed(1)} FPTS Resto Temporada ({tradeEvaluation.receiveSum.rosRemainingGames} PJ vs {tradeEvaluation.sendSum.rosRemainingGames} PJ rest.)
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <ExportImageButton
                  label="Exportar tarjeta traspaso"
                  title="Descargar tarjeta comparativa del traspaso Fantasy en imagen PNG"
                  onBuildImage={() => {
                    const rawBlocks = [
                      {
                        label: 'Aciertos de tiro (+2 FGM · +1 3PM · +1 FTM)',
                        a: tradeEvaluation.sendSum.makePts,
                        b: tradeEvaluation.receiveSum.makePts,
                      },
                      {
                        label: 'Castigo por fallos (-1 FGMI · +0.5 3PMI · -1 FTMI)',
                        a: tradeEvaluation.sendSum.missPenaltyPts,
                        b: tradeEvaluation.receiveSum.missPenaltyPts,
                      },
                      {
                        label: 'Rebotes (+1.5 OREB · +0.75 DREB)',
                        a: tradeEvaluation.sendSum.rebPts,
                        b: tradeEvaluation.receiveSum.rebPts,
                      },
                      {
                        label: 'Creación y Defensa (+1.5 AST · +2.5 STL · +2.5 BLK)',
                        a: tradeEvaluation.sendSum.playDefPts,
                        b: tradeEvaluation.receiveSum.playDefPts,
                      },
                      {
                        label: 'Penalizaciones (-2.0 TO · -5.0 EJ)',
                        a: tradeEvaluation.sendSum.negPts,
                        b: tradeEvaluation.receiveSum.negPts,
                      },
                    ];

                    return buildComparisonSnapshotBlob({
                      filename: `radarnba-traspaso-fantasy-${
                        tradeEvaluation.sendItems[0]?.player.name || 'envia'
                      }-vs-${
                        tradeEvaluation.receiveItems[0]?.player.name || 'recibe'
                      }`,
                      categoryTag: 'Fantasy · Analizador Oficial de Traspasos',
                      title: `Evaluación de Traspaso · ${leagueState.myTeamName}`,
                      subtitle: `Reglamento oficial FPTS (Tope 12 contratos · ${
                        activeWeek?.label || 'Semana activa'
                      })`,
                      verdictLabel: 'Veredicto Neto Oficial:',
                      verdictPrimary: `Por partido: ${
                        tradeEvaluation.netPerGame >= 0 ? '+' : ''
                      }${tradeEvaluation.netPerGame.toFixed(1)} FPTS/PJ`,
                      verdictPrimaryTone:
                        tradeEvaluation.netPerGame >= 0 ? 'positive' : 'negative',
                      verdictSecondary: `${activeWeek?.label || 'Semana'}: ${
                        tradeEvaluation.netWeek >= 0 ? '+' : ''
                      }${tradeEvaluation.netWeek.toFixed(1)} FPTS`,
                      verdictSecondaryTone:
                        tradeEvaluation.netWeek >= 0 ? 'positive' : 'negative',
                      sideA: {
                        headerLabel: 'Jugadores que Entregas',
                        accentTone: 'orange',
                        headlineTitle: `${tradeEvaluation.sendItems.length} jugador${
                          tradeEvaluation.sendItems.length === 1 ? '' : 'es'
                        } saliente${
                          tradeEvaluation.sendItems.length === 1 ? '' : 's'
                        }`,
                        headlineValue: `${tradeEvaluation.sendSum.weightedFpts.toFixed(
                          1
                        )} FPTS/PJ`,
                        headlineSubtext: `Volumen ${
                          activeWeek?.label || 'semanal'
                        }: ${tradeEvaluation.sendSum.weekFpts.toFixed(1)} FPTS (${
                          tradeEvaluation.sendSum.weekGames
                        } PJ)`,
                        items: tradeEvaluation.sendItems.map((it) => ({
                          name: it.player.name,
                          teamAbbr: it.player.teamAbbr,
                          detail: `${it.player.position} · ${formatFptsExact(
                            it.stats.seasonTotalFpts
                          )} tot · ${it.teamSched.gamesCount} PJ sem.`,
                          badgeText: `${it.stats.seasonAvgFpts.toFixed(1)} / PJ`,
                          badgeTone: 'accent',
                        })),
                        calloutText: tradeEvaluation.forcedDropItem
                          ? `Corte obligatorio (tope 12): ${tradeEvaluation.forcedDropItem.player.name} (-${tradeEvaluation.forcedDropItem.stats.weightedFptsPerGame.toFixed(1)} FPTS/PJ)`
                          : undefined,
                        calloutTone: 'negative',
                      },
                      sideB: {
                        headerLabel: 'Jugadores que Recibes',
                        accentTone: 'emerald',
                        headlineTitle: `${tradeEvaluation.receiveItems.length} jugador${
                          tradeEvaluation.receiveItems.length === 1 ? '' : 'es'
                        } entrante${
                          tradeEvaluation.receiveItems.length === 1 ? '' : 's'
                        }`,
                        headlineValue: `${tradeEvaluation.receiveSum.weightedFpts.toFixed(
                          1
                        )} FPTS/PJ`,
                        headlineSubtext: `Volumen ${
                          activeWeek?.label || 'semanal'
                        }: ${tradeEvaluation.receiveSum.weekFpts.toFixed(1)} FPTS (${
                          tradeEvaluation.receiveSum.weekGames
                        } PJ)`,
                        items: tradeEvaluation.receiveItems.map((it) => ({
                          name: it.player.name,
                          teamAbbr: it.player.teamAbbr,
                          detail: `${it.player.position} · ${formatFptsExact(
                            it.stats.seasonTotalFpts
                          )} tot · ${it.teamSched.gamesCount} PJ sem.`,
                          badgeText: `${it.stats.seasonAvgFpts.toFixed(1)} / PJ`,
                          badgeTone: 'positive',
                        })),
                        calloutText: tradeEvaluation.addedStreamItem
                          ? `Hueco streaming 2x1: +${tradeEvaluation.addedStreamItem.player.name} (+${tradeEvaluation.addedStreamItem.stats.weightedFptsPerGame.toFixed(1)} FPTS/PJ)`
                          : undefined,
                        calloutTone: 'positive',
                      },
                      breakdownTitle: 'Bloque del Reglamento Oficial FPTS',
                      colALabel: 'Entregas / PJ',
                      colBLabel: 'Recibes / PJ',
                      colDeltaLabel: 'Diferencia',
                      rows: rawBlocks.map((b) => {
                        const diff = b.b - b.a;
                        const absSum = Math.abs(b.a) + Math.abs(b.b);
                        const shareA =
                          absSum > 0.01
                            ? Math.round((Math.abs(b.a) / absSum) * 100)
                            : 50;
                        return {
                          label: b.label,
                          valAText: b.a.toFixed(2),
                          valBText: b.b.toFixed(2),
                          deltaText: `${diff >= 0 ? '+' : ''}${diff.toFixed(2)}`,
                          deltaTone:
                            Math.abs(diff) < 0.02
                              ? 'muted'
                              : diff > 0
                              ? 'positive'
                              : 'negative',
                          winner:
                            Math.abs(diff) < 0.02 ? 'tie' : diff > 0 ? 'B' : 'A',
                          shareA,
                        };
                      }),
                    });
                  }}
                />

                {tradeEvaluation.sendItems.length > 0 &&
                  tradeEvaluation.receiveItems.length > 0 && (
                    <button
                      type="button"
                      onClick={onApplyTradeToLeague}
                      className="px-3.5 py-1.5 text-xs font-semibold bg-orange-500 hover:bg-orange-400 text-slate-950 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Aplicar traspaso en plantillas guardadas
                    </button>
                  )}
              </div>
            </div>

            <div className="overflow-auto max-h-[52vh]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className={STICKY_THEAD_CLASS}>
                  <tr className="border-b border-[#1E293B] text-[11px] text-slate-400">
                    <SortableTh
                      label="Bloque del Reglamento Oficial"
                      align="left"
                      active={tradeTableSortKey === 'label'}
                      asc={tradeTableSortAsc}
                      onSort={() => toggleTradeTableSort('label')}
                      className="py-2 px-4"
                    />
                    <SortableTh
                      label="Entregas / PJ"
                      align="right"
                      active={tradeTableSortKey === 'send'}
                      asc={tradeTableSortAsc}
                      onSort={() => toggleTradeTableSort('send')}
                      className="py-2 px-3"
                    />
                    <SortableTh
                      label="Recibes / PJ"
                      align="right"
                      active={tradeTableSortKey === 'receive'}
                      asc={tradeTableSortAsc}
                      onSort={() => toggleTradeTableSort('receive')}
                      className="py-2 px-3"
                    />
                    <SortableTh
                      label="Diferencia"
                      align="right"
                      active={tradeTableSortKey === 'diff'}
                      asc={tradeTableSortAsc}
                      onSort={() => toggleTradeTableSort('diff')}
                      className="py-2 px-4"
                    />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]/60 font-mono tabular-nums">
                  {(() => {
                    const rawTradeRows = [
                      {
                        label:
                          'Simulación Proyectiva ROS (FPTS totales Resto Temporada por volumen de calendario)',
                        a: tradeEvaluation.sendSum.rosTotalFpts,
                        b: tradeEvaluation.receiveSum.rosTotalFpts,
                      },
                      {
                        label: 'Aciertos de tiro (+2 FGM · +1 3PM · +1 FTM)',
                        a: tradeEvaluation.sendSum.makePts,
                        b: tradeEvaluation.receiveSum.makePts,
                      },
                      {
                        label: 'Castigo por fallos (-1 FGMI · +0.5 3PMI · -1 FTMI)',
                        a: tradeEvaluation.sendSum.missPenaltyPts,
                        b: tradeEvaluation.receiveSum.missPenaltyPts,
                      },
                      {
                        label: 'Rebotes (+1.5 OREB · +0.75 DREB)',
                        a: tradeEvaluation.sendSum.rebPts,
                        b: tradeEvaluation.receiveSum.rebPts,
                      },
                      {
                        label: 'Creación y Defensa (+1.5 AST · +2.5 STL · +2.5 BLK)',
                        a: tradeEvaluation.sendSum.playDefPts,
                        b: tradeEvaluation.receiveSum.playDefPts,
                      },
                      {
                        label: 'Penalizaciones (-2.0 TO · -5.0 EJ)',
                        a: tradeEvaluation.sendSum.negPts,
                        b: tradeEvaluation.receiveSum.negPts,
                      },
                    ];
                    const tradeRows = tradeTableSortKey
                      ? sortRows(
                          rawTradeRows,
                          (r) => {
                            switch (tradeTableSortKey) {
                              case 'label':
                                return r.label;
                              case 'send':
                                return r.a;
                              case 'receive':
                                return r.b;
                              case 'diff':
                                return r.b - r.a;
                              default:
                                return r.label;
                            }
                          },
                          tradeTableSortAsc
                        )
                      : rawTradeRows;
                    return tradeRows;
                  })().map((row) => {
                    const diff = row.b - row.a;
                    return (
                      <tr
                        key={row.label}
                        className="hover:bg-[#182338]/60 transition-colors"
                      >
                        <td className="py-2 px-4 font-sans text-slate-300">
                          {row.label}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-300">
                          {row.a.toFixed(2)}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-100 font-semibold">
                          {row.b.toFixed(2)}
                        </td>
                        <td
                          className={`py-2 px-4 text-right font-semibold ${
                            diff >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {diff >= 0 ? '+' : ''}
                          {diff.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* MODAL: TRADE PLAYER PICKER */}
      {tradePickerSide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
            onClick={() => setTradePickerSide(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-lg bg-[#0F172A] border border-[#1E293B] rounded-xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-100">
                {tradePickerSide === 'send'
                  ? 'Elegir jugador que entregas'
                  : 'Elegir jugador que recibes'}
              </h3>
              <button
                type="button"
                onClick={() => setTradePickerSide(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                autoFocus
                value={tradeSearchQuery}
                onChange={(e) => setTradeSearchQuery(e.target.value)}
                placeholder="Buscar jugador NBA..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-[#0B1120] border border-[#1E293B] rounded-lg text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
              />
            </div>

            <div className="max-h-72 overflow-y-auto space-y-1 pr-1">
              {filteredTradePickerPlayers.map((item) => {
                const rOwner = rivalOwnerByPlayerId.get(item.player.id);
                const isMine = leagueState.roster.some(
                  (c) => c.playerId === item.player.id
                );
                return (
                  <button
                    key={item.player.id}
                    type="button"
                    onClick={() => {
                      if (tradePickerSide === 'send') {
                        setTradeSendIds((prev) =>
                          prev.includes(item.player.id) ? prev : [...prev, item.player.id]
                        );
                      } else {
                        setTradeReceiveIds((prev) =>
                          prev.includes(item.player.id) ? prev : [...prev, item.player.id]
                        );
                      }
                      setTradePickerSide(null);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#131C2E] hover:bg-[#182338] text-xs text-left transition-colors"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <PlayerAvatar
                        playerId={item.player.id}
                        name={item.player.name}
                        teamAbbr={item.player.teamAbbr}
                        size="xs"
                      />
                      <span className="truncate">
                        <span className="font-semibold text-slate-100">
                          {item.player.name} ({item.player.teamAbbr})
                        </span>
                        <span className="block text-[11px] text-slate-400">
                          {isMine
                            ? leagueState.myTeamName
                            : rOwner
                            ? `En ${rOwner.teamName}`
                            : 'Agente Libre'}
                        </span>
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-orange-400 font-semibold shrink-0 ml-2">
                      {item.stats.seasonAvgFpts.toFixed(1)} FPTS ·{' '}
                      {item.teamSched.gamesCount} PJ
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
