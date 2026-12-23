import { useEffect, useMemo, useState } from 'react';
import { Ban, Edit3, Plus, RotateCcw, Search, X } from 'lucide-react';
import type { FantasyManualLeagueState } from '../../types/nba';
import { normalizeSearchText } from '../../utils/analytics';
import {
  computeOfficialGameFptsBreakdown,
  formatFptsExact,
  getFantasyGameExclusion,
} from '../../utils/fantasyScoring';
import { STICKY_THEAD_CLASS, sortRows, useTableSort } from '../../utils/tableSort';
import { PlayerAvatar } from '../NbaVisuals';
import { SortableTh } from '../MetricUiHelpers';
import type { EnrichedFantasyItem } from './fantasyAssistantHelpers';

interface FantasyBreakdownAuditModalProps {
  item: EnrichedFantasyItem;
  activeSeasonLabel: string;
  leagueState: FantasyManualLeagueState;
  enrichedCatalog?: EnrichedFantasyItem[];
  onSelectPlayer?: (playerId: string) => void;
  onClose: () => void;
  onSaveGameCorrection: (
    playerId: string,
    eventId: string,
    date: string,
    delta: number,
    reason: string
  ) => void;
  onToggleExcludeGame?: (
    game: { eventId: string; date: string; awayAbbr?: string; homeAbbr?: string },
    exclude: boolean,
    reason?: string
  ) => void;
}

export function FantasyBreakdownAuditModal({
  item,
  activeSeasonLabel,
  leagueState,
  enrichedCatalog = [],
  onSelectPlayer,
  onClose,
  onSaveGameCorrection,
  onToggleExcludeGame,
}: FantasyBreakdownAuditModalProps) {
  const [editingLogKey, setEditingLogKey] = useState<string | null>(null);
  const [editingLogDelta, setEditingLogDelta] = useState<string>('');
  const [editingLogFinalOverride, setEditingLogFinalOverride] = useState<string | null>(null);
  const [editingLogReason, setEditingLogReason] = useState<string>('');
  const [playerSwitchQuery, setPlayerSwitchQuery] = useState<string>('');

  useEffect(() => {
    setEditingLogKey(null);
    setEditingLogDelta('');
    setEditingLogFinalOverride(null);
    setEditingLogReason('');
  }, [item.player.id]);

  const switchCandidates = useMemo(() => {
    const q = normalizeSearchText(playerSwitchQuery);
    if (!q || enrichedCatalog.length === 0) return [];
    return enrichedCatalog
      .filter((entry) =>
        normalizeSearchText(
          `${entry.player.name} ${entry.player.teamAbbr} ${entry.player.position}`
        ).includes(q)
      )
      .sort((a, b) => b.stats.seasonTotalFpts - a.stats.seasonTotalFpts)
      .slice(0, 8);
  }, [playerSwitchQuery, enrichedCatalog]);

  const {
    sortKey: modalLogSortKey,
    sortAsc: modalLogSortAsc,
    toggleSort: toggleModalLogSort,
  } = useTableSort<
    | 'date'
    | 'opp'
    | 'min'
    | 'pts'
    | 'fgm'
    | 'fg3m'
    | 'ftm'
    | 'reb'
    | 'ast'
    | 'stl'
    | 'blk'
    | 'tov'
    | 'fpts'
  >('date', false, ['opp', 'tov']);

  const g2027 = (item.player.games || []).filter((g) => g.seasonLabel === activeSeasonLabel);

  const handleSaveAndReset = (
    playerId: string,
    eventId: string,
    date: string,
    delta: number,
    reason: string
  ) => {
    onSaveGameCorrection(playerId, eventId, date, delta, reason);
    setEditingLogKey(null);
    setEditingLogDelta('');
    setEditingLogFinalOverride(null);
    setEditingLogReason('');
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-4xl bg-[#0F172A] border border-[#1E293B] rounded-xl p-5 space-y-4 shadow-2xl max-h-[90vh] flex flex-col">
        {/* Quick Player Switcher (Audit Any NBA Player) */}
        {onSelectPlayer && enrichedCatalog.length > 0 && (
          <div className="relative">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={playerSwitchQuery}
                onChange={(e) => setPlayerSwitchQuery(e.target.value)}
                placeholder="Cambiar jugador a auditar (nombre o equipo NBA)..."
                className="w-full pl-8 pr-8 py-2 text-xs bg-[#0B1120] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 focus:border-orange-500"
              />
              {playerSwitchQuery && (
                <button
                  type="button"
                  onClick={() => setPlayerSwitchQuery('')}
                  aria-label="Limpiar búsqueda de jugador"
                  className="absolute right-2.5 text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {switchCandidates.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-[#0B1120] border border-[#1E293B] rounded-lg shadow-xl divide-y divide-[#1E293B] max-h-56 overflow-y-auto">
                {switchCandidates.map((cand) => (
                  <button
                    key={cand.player.id}
                    type="button"
                    onClick={() => {
                      onSelectPlayer(cand.player.id);
                      setPlayerSwitchQuery('');
                    }}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-[#182338] transition-colors ${
                      cand.player.id === item.player.id
                        ? 'bg-[#131C2E] text-orange-300'
                        : 'text-slate-200'
                    }`}
                  >
                    <span className="truncate font-medium">
                      {cand.player.name}{' '}
                      <span className="text-slate-400 font-mono">
                        ({cand.player.teamAbbr} · {cand.player.position})
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-emerald-400 shrink-0">
                      {formatFptsExact(cand.stats.seasonTotalFpts)} FPTS ({cand.stats.seasonAvgFpts.toFixed(1)}/PJ)
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Header */}
        {(() => {
          const excludedCount = g2027.reduce(
            (acc, g) => acc + (getFantasyGameExclusion(g.eventId, leagueState.excludedGames) ? 1 : 0),
            0
          );
          const totalDeltas = g2027.reduce((acc, g) => {
            if (getFantasyGameExclusion(g.eventId, leagueState.excludedGames)) return acc;
            const corr =
              leagueState.gameCorrections?.[`${item.player.id}:${g.eventId}`] ||
              leagueState.gameCorrections?.[`${item.player.id}:${g.date}`];
            return acc + (corr?.fptsDelta || 0);
          }, 0);
          const rawTotalNba = item.stats.seasonTotalFpts - totalDeltas;

          return (
            <div className="flex items-center justify-between pb-3 border-b border-[#1E293B]">
              <div className="flex items-center gap-3">
                <PlayerAvatar
                  playerId={item.player.id}
                  name={item.player.name}
                  teamAbbr={item.player.teamAbbr}
                  size="md"
                />
                <div>
                  <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                    <span>{item.player.name}</span>
                    <span className="text-xs px-2 py-0.5 bg-[#182338] text-orange-400 font-mono rounded">
                      {item.player.teamAbbr} · {item.player.position}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400 font-mono mt-0.5 flex flex-wrap items-center gap-x-2">
                    <span>
                      {item.stats.gamesPlayed} PJ puntuables en {activeSeasonLabel}
                      {excludedCount > 0 && (
                        <span className="text-rose-400 ml-1">
                          ({excludedCount} excl. · 0 pts)
                        </span>
                      )}
                    </span>
                    <span>·</span>
                    <span>
                      Base NBA.com:{' '}
                      <strong className="text-slate-200">
                        {formatFptsExact(rawTotalNba)} FPTS
                      </strong>
                    </span>
                    {Math.abs(totalDeltas) > 0.001 && (
                      <>
                        <span>·</span>
                        <span className="text-amber-400">
                          Ajuste Fantasy:{' '}
                          <strong>
                            {totalDeltas >= 0 ? '+' : ''}
                            {totalDeltas.toFixed(2)} FPTS
                          </strong>
                        </span>
                      </>
                    )}
                    <span>·</span>
                    <span>
                      Total Oficial Fantasy:{' '}
                      <strong className="text-emerald-400">
                        {formatFptsExact(item.stats.seasonTotalFpts)} FPTS
                      </strong>
                    </span>
                    <span>·</span>
                    <span>
                      Media Oficial:{' '}
                      <strong className="text-orange-400">
                        {item.stats.seasonAvgFpts.toFixed(1)} FPTS/PJ
                      </strong>
                    </span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-[#1E293B] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          );
        })()}

        {/* TOP PROMINENT PANEL: MANUAL FPTS CORRECTION & REASON */}
        {g2027.length > 0 &&
          (() => {
            const activeFormGameKey =
              editingLogKey ||
              g2027.find((g) => {
                const corr =
                  leagueState.gameCorrections?.[`${item.player.id}:${g.eventId}`] ||
                  leagueState.gameCorrections?.[`${item.player.id}:${g.date}`];
                return Boolean(corr && Math.abs(corr.fptsDelta) > 0.001);
              })?.eventId ||
              g2027[0]?.eventId ||
              g2027[0]?.date ||
              '';

            const targetGame =
              g2027.find((g) => (g.eventId || g.date) === activeFormGameKey) || g2027[0];

            const existingCorr = targetGame
              ? leagueState.gameCorrections?.[`${item.player.id}:${targetGame.eventId}`] ||
                leagueState.gameCorrections?.[`${item.player.id}:${targetGame.date}`]
              : null;

            const formDeltaValue =
              editingLogKey === (targetGame?.eventId || targetGame?.date)
                ? editingLogDelta
                : existingCorr
                ? String(existingCorr.fptsDelta)
                : editingLogDelta;

            const formReasonValue =
              editingLogKey === (targetGame?.eventId || targetGame?.date)
                ? editingLogReason
                : existingCorr?.reason || editingLogReason;

            return (
              <div className="bg-[#111C33] border-2 border-amber-500/50 rounded-xl p-3.5 space-y-3 shadow-lg shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="p-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300">
                      <Edit3 className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-amber-200 uppercase tracking-wider flex items-center gap-2">
                        <span>Panel de Corrección Manual de Puntos Fantasy (±)</span>
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-normal">
                          Personalizable por partido
                        </span>
                      </h4>
                      <p className="text-[11px] text-slate-300">
                        ¿Detectas una discrepancia estadística? (ej: 6 stocks de Ajay Mitchell vs Denver en ESPN vs 5 en NBA.com). Ajusta los puntos y escribe la justificación.
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] text-emerald-400 bg-emerald-950/40 border border-emerald-500/30 px-2 py-0.5 rounded font-mono">
                    Base NBA.com intacta · Corrección Fantasy aplicada
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-0.5">
                  {/* Game selector */}
                  <div className="md:col-span-4 space-y-1">
                    <label className="text-[10px] font-semibold text-slate-300 block">
                      1. Partido a corregir:
                    </label>
                    <select
                      value={activeFormGameKey}
                      onChange={(e) => {
                        const newKey = e.target.value;
                        setEditingLogKey(newKey);
                        setEditingLogFinalOverride(null);
                        const found = g2027.find((g) => (g.eventId || g.date) === newKey);
                        const corr = found
                          ? leagueState.gameCorrections?.[`${item.player.id}:${found.eventId}`] ||
                            leagueState.gameCorrections?.[`${item.player.id}:${found.date}`]
                          : null;
                        setEditingLogDelta(corr ? String(corr.fptsDelta) : '');
                        setEditingLogReason(corr?.reason || '');
                      }}
                      className="w-full px-2.5 py-1.5 bg-[#0B1120] border border-amber-500/40 rounded-lg text-slate-100 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-amber-500"
                    >
                      {g2027.map((g) => {
                        const corr =
                          leagueState.gameCorrections?.[`${item.player.id}:${g.eventId}`] ||
                          leagueState.gameCorrections?.[`${item.player.id}:${g.date}`];
                        const hasC = corr && Math.abs(corr.fptsDelta) > 0.001;
                        const key = g.eventId || g.date;
                        return (
                          <option key={key} value={key}>
                            {g.date} {g.isHome ? 'vs' : '@'}
                            {g.opponentAbbr} ({g.points}p, {g.steals}rob, {g.blocks}tap)
                            {hasC
                              ? ` · [Ajuste: ${corr.fptsDelta >= 0 ? '+' : ''}${corr.fptsDelta.toFixed(2)} FPTS]`
                              : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {/* Delta points + Direct Final Total */}
                  {(() => {
                    const baseBreakdown = targetGame
                      ? computeOfficialGameFptsBreakdown(targetGame, 0)
                      : null;
                    const baseTotal = baseBreakdown?.totalFpts ?? 0;
                    const parsedDelta = parseFloat(formDeltaValue);
                    const activeDeltaNum = Number.isFinite(parsedDelta) ? parsedDelta : 0;
                    const computedFinal =
                      Math.round((baseTotal + activeDeltaNum) * 100) / 100;
                    const finalInputValue =
                      editingLogFinalOverride !== null
                        ? editingLogFinalOverride
                        : String(computedFinal);

                    return (
                      <div className="md:col-span-3 space-y-1">
                        <div className="grid grid-cols-2 gap-1.5">
                          <div>
                            <label className="text-[10px] font-semibold text-slate-300 block truncate">
                              2a. Ajuste (± FPTS):
                            </label>
                            <input
                              type="number"
                              step="0.25"
                              placeholder="+2.5 / -1.0"
                              value={formDeltaValue}
                              onChange={(e) => {
                                setEditingLogKey(
                                  targetGame?.eventId || targetGame?.date || null
                                );
                                setEditingLogFinalOverride(null);
                                setEditingLogDelta(e.target.value);
                              }}
                              className="w-full px-2 py-1.5 bg-[#0B1120] border border-amber-500/40 rounded-lg text-amber-200 font-mono font-bold text-xs focus:outline-none focus:ring-1 focus:ring-amber-500"
                            />
                          </div>
                          <div>
                            <label
                              className="text-[10px] font-semibold text-slate-300 block truncate"
                              title={`Base NBA.com: ${baseTotal.toFixed(2)} FPTS`}
                            >
                              2b. Total final ({baseTotal.toFixed(1)}):
                            </label>
                            <input
                              type="number"
                              step="0.25"
                              value={finalInputValue}
                              onChange={(e) => {
                                const raw = e.target.value;
                                setEditingLogKey(
                                  targetGame?.eventId || targetGame?.date || null
                                );
                                setEditingLogFinalOverride(raw);
                                const targetNum = parseFloat(raw);
                                if (Number.isFinite(targetNum)) {
                                  const calcDelta =
                                    Math.round((targetNum - baseTotal) * 100) / 100;
                                  setEditingLogDelta(String(calcDelta));
                                }
                              }}
                              className="w-full px-2 py-1.5 bg-[#0B1120] border border-emerald-500/40 rounded-lg text-emerald-300 font-mono font-bold text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                            />
                          </div>
                        </div>
                        <div className="flex gap-1 mt-1">
                          {['+0.5', '+1.0', '+2.0', '+2.5', '-1.0'].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => {
                                setEditingLogKey(
                                  targetGame?.eventId || targetGame?.date || null
                                );
                                setEditingLogFinalOverride(null);
                                setEditingLogDelta(preset);
                              }}
                              className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#182338] hover:bg-amber-500/20 text-slate-300 hover:text-amber-300 transition-colors"
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Reason & Buttons */}
                  <div className="md:col-span-5 space-y-1">
                    <label className="text-[10px] font-semibold text-slate-300 block">
                      3. Explicación / Motivo justificado:
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: 6 stocks en ESPN/BBRef vs 5 en NBA.com (+2.5 FPTS)"
                      value={formReasonValue}
                      onChange={(e) => {
                        setEditingLogKey(targetGame?.eventId || targetGame?.date || null);
                        setEditingLogReason(e.target.value);
                      }}
                      className="w-full px-2.5 py-1.5 bg-[#0B1120] border border-amber-500/40 rounded-lg text-slate-100 text-xs focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                    <div className="flex items-center justify-end gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (!targetGame) return;
                          const numDelta = parseFloat(formDeltaValue) || 0;
                          handleSaveAndReset(
                            item.player.id,
                            targetGame.eventId,
                            targetGame.date,
                            numDelta,
                            formReasonValue
                          );
                        }}
                        className="px-3 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs transition-colors shadow-sm inline-flex items-center gap-1"
                      >
                        <span>💾 Guardar Corrección</span>
                      </button>
                      {existingCorr && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!targetGame) return;
                            handleSaveAndReset(
                              item.player.id,
                              targetGame.eventId,
                              targetGame.date,
                              0,
                              ''
                            );
                          }}
                          className="px-2 py-1 text-rose-400 hover:text-rose-300 hover:bg-rose-950/30 rounded-lg text-xs transition-colors"
                          title="Eliminar esta corrección"
                        >
                          Quitar
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

        {/* Game Log Table */}
        <div className="overflow-auto flex-1 pr-1 space-y-2">
          {g2027.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              No hay partidos oficiales registrados para {item.player.name} en la temporada{' '}
              {activeSeasonLabel}.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead className={STICKY_THEAD_CLASS}>
                <tr className="border-b border-[#1E293B] text-[11px] text-slate-400">
                  <SortableTh
                    label="Fecha"
                    align="left"
                    compact
                    active={modalLogSortKey === 'date'}
                    asc={modalLogSortAsc}
                    onSort={() => toggleModalLogSort('date')}
                    className="py-2.5 pl-3 pr-1"
                  />
                  <SortableTh
                    label="Rival"
                    align="left"
                    compact
                    active={modalLogSortKey === 'opp'}
                    asc={modalLogSortAsc}
                    onSort={() => toggleModalLogSort('opp')}
                    className="py-2.5 px-1.5"
                  />
                  <SortableTh
                    label="Min"
                    align="left"
                    compact
                    active={modalLogSortKey === 'min'}
                    asc={modalLogSortAsc}
                    onSort={() => toggleModalLogSort('min')}
                    className="py-2.5 px-1"
                  />
                  <SortableTh
                    label="PTS"
                    align="left"
                    compact
                    active={modalLogSortKey === 'pts'}
                    asc={modalLogSortAsc}
                    onSort={() => toggleModalLogSort('pts')}
                    className="py-2.5 px-1"
                  />
                  <SortableTh
                    label="TC"
                    align="left"
                    compact
                    active={modalLogSortKey === 'fgm'}
                    asc={modalLogSortAsc}
                    onSort={() => toggleModalLogSort('fgm')}
                    className="py-2.5 px-1"
                  />
                  <SortableTh
                    label="3P"
                    align="left"
                    compact
                    active={modalLogSortKey === 'fg3m'}
                    asc={modalLogSortAsc}
                    onSort={() => toggleModalLogSort('fg3m')}
                    className="py-2.5 px-1"
                  />
                  <SortableTh
                    label="TL"
                    align="left"
                    compact
                    active={modalLogSortKey === 'ftm'}
                    asc={modalLogSortAsc}
                    onSort={() => toggleModalLogSort('ftm')}
                    className="py-2.5 px-1"
                  />
                  <SortableTh
                    label="REB"
                    align="left"
                    compact
                    active={modalLogSortKey === 'reb'}
                    asc={modalLogSortAsc}
                    onSort={() => toggleModalLogSort('reb')}
                    className="py-2.5 px-1"
                  />
                  <SortableTh
                    label="AST"
                    align="left"
                    compact
                    active={modalLogSortKey === 'ast'}
                    asc={modalLogSortAsc}
                    onSort={() => toggleModalLogSort('ast')}
                    className="py-2.5 px-1"
                  />
                  <SortableTh
                    label="ROB"
                    align="left"
                    compact
                    active={modalLogSortKey === 'stl'}
                    asc={modalLogSortAsc}
                    onSort={() => toggleModalLogSort('stl')}
                    className="py-2.5 px-1"
                  />
                  <SortableTh
                    label="TAP"
                    align="left"
                    compact
                    active={modalLogSortKey === 'blk'}
                    asc={modalLogSortAsc}
                    onSort={() => toggleModalLogSort('blk')}
                    className="py-2.5 px-1"
                  />
                  <SortableTh
                    label="PER"
                    align="left"
                    compact
                    active={modalLogSortKey === 'tov'}
                    asc={modalLogSortAsc}
                    onSort={() => toggleModalLogSort('tov')}
                    className="py-2.5 px-1"
                  />
                  <SortableTh
                    label="NBA.com"
                    align="right"
                    compact
                    active={modalLogSortKey === 'fpts'}
                    asc={modalLogSortAsc}
                    onSort={() => toggleModalLogSort('fpts')}
                    className="py-2.5 px-1.5"
                  />
                  <th className="py-2.5 px-2 text-left font-medium text-slate-400 min-w-[140px]">
                    Ajuste Fantasy (±)
                  </th>
                  <th className="py-2.5 pl-1.5 pr-3 text-right font-medium text-slate-400">
                    Total Fantasy
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]/70 font-mono text-[11px]">
                {(() => {
                  const baseModalRows = g2027.map((g) => {
                    const corr =
                      leagueState.gameCorrections?.[`${item.player.id}:${g.eventId}`] ||
                      leagueState.gameCorrections?.[`${item.player.id}:${g.date}`];
                    const exclusion = getFantasyGameExclusion(
                      g.eventId,
                      leagueState.excludedGames
                    );
                    return {
                      g,
                      breakdown: computeOfficialGameFptsBreakdown(g, 0),
                      corr,
                      exclusion,
                    };
                  });
                  if (!modalLogSortKey) return baseModalRows;
                  return sortRows(
                    baseModalRows,
                    ({ g, breakdown, corr, exclusion }) => {
                      switch (modalLogSortKey) {
                        case 'date':
                          return g.date;
                        case 'opp':
                          return g.opponentAbbr;
                        case 'min':
                          return g.minutes;
                        case 'pts':
                          return g.points;
                        case 'fgm':
                          return g.fgm * 100 + g.fga;
                        case 'fg3m':
                          return g.fg3m * 100 + g.fg3a;
                        case 'ftm':
                          return g.ftm * 100 + g.fta;
                        case 'reb':
                          return g.rebounds * 100 + g.oreb;
                        case 'ast':
                          return g.assists;
                        case 'stl':
                          return g.steals;
                        case 'blk':
                          return g.blocks;
                        case 'tov':
                          return g.turnovers;
                        case 'fpts':
                          return exclusion ? 0 : breakdown.totalFpts + (corr?.fptsDelta || 0);
                        default:
                          return g.date;
                      }
                    },
                    modalLogSortAsc
                  );
                })().map(({ g, breakdown, corr, exclusion }) => {
                  const rowKey = g.eventId || g.date;
                  const isEditingThisRow = editingLogKey === rowKey;
                  const delta = corr?.fptsDelta || 0;
                  const finalGameFpts = exclusion ? 0 : breakdown.totalFpts + delta;
                  const gameMatchPayload = {
                    eventId: g.eventId,
                    date: g.date,
                    awayAbbr: g.isHome ? g.opponentAbbr : item.player.teamAbbr,
                    homeAbbr: g.isHome ? item.player.teamAbbr : g.opponentAbbr,
                  };

                  return (
                    <tr
                      key={`${g.eventId}-${g.date}`}
                      className={`hover:bg-[#182338] transition-colors ${
                        exclusion
                          ? 'bg-rose-500/5'
                          : Math.abs(delta) > 0.001
                          ? 'bg-amber-500/5'
                          : ''
                      }`}
                    >
                      <td className="py-2.5 pl-3 pr-1 whitespace-nowrap text-slate-300 font-sans font-medium">
                        {g.date}
                      </td>
                      <td className="py-2.5 px-1.5 whitespace-nowrap">
                        <span
                          className={
                            g.isHome ? 'text-emerald-400 font-semibold' : 'text-slate-300'
                          }
                        >
                          {g.isHome ? 'vs' : '@'}
                          {g.opponentAbbr}
                        </span>
                      </td>
                      <td className="py-2.5 px-1 text-slate-300">{g.minutes}m</td>
                      <td className="py-2.5 px-1 font-bold text-slate-100">{g.points}</td>
                      <td className="py-2.5 px-1 text-slate-400">
                        {g.fgm}/{g.fga}
                      </td>
                      <td className="py-2.5 px-1 text-slate-400">
                        {g.fg3m}/{g.fg3a}
                      </td>
                      <td className="py-2.5 px-1 text-slate-400">
                        {g.ftm}/{g.fta}
                      </td>
                      <td className="py-2.5 px-1 text-slate-300">
                        {g.rebounds} ({g.oreb}/{g.dreb})
                      </td>
                      <td className="py-2.5 px-1 text-slate-300">{g.assists}</td>
                      <td className="py-2.5 px-1 text-emerald-400 font-semibold">
                        {g.steals}
                      </td>
                      <td className="py-2.5 px-1 text-emerald-400 font-semibold">
                        {g.blocks}
                      </td>
                      <td className="py-2.5 px-1 text-rose-400">{g.turnovers}</td>
                      <td className="py-2.5 px-1.5 text-right font-medium tabular-nums text-slate-300">
                        {formatFptsExact(breakdown.totalFpts)}
                      </td>

                      {/* Manual Correction / Exclusion Column */}
                      <td className="py-2 px-2 font-sans">
                        {exclusion ? (
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 font-mono font-bold text-rose-300 text-[11px] px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 whitespace-nowrap">
                                <Ban className="w-3 h-3 shrink-0" />
                                Excluido · 0 pts
                              </span>
                              {onToggleExcludeGame && g.eventId && (
                                <button
                                  type="button"
                                  onClick={() => onToggleExcludeGame(gameMatchPayload, false)}
                                  className="inline-flex items-center gap-1 text-[10px] text-slate-200 hover:text-white font-semibold px-1.5 py-0.5 rounded bg-[#182338] hover:bg-emerald-500/20 border border-[#334155] hover:border-emerald-500/40 transition-colors whitespace-nowrap"
                                  title="Volver a sumar este partido en el Fantasy"
                                >
                                  <RotateCcw className="w-2.5 h-2.5" />
                                  <span>Restaurar</span>
                                </button>
                              )}
                            </div>
                            <p
                              className="text-[10px] text-rose-200/85 font-sans max-w-[220px] leading-tight"
                              title={exclusion.reason}
                            >
                              {exclusion.reason}
                            </p>
                          </div>
                        ) : isEditingThisRow ? (
                          <div className="space-y-1 bg-[#131C2E] p-1.5 rounded border border-orange-500/40">
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                step="0.25"
                                placeholder="± FPTS (ej: 2.5)"
                                value={editingLogDelta}
                                onChange={(e) => setEditingLogDelta(e.target.value)}
                                className="w-20 px-1.5 py-0.5 bg-[#0B1120] border border-[#1E293B] rounded text-slate-100 font-mono text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                                autoFocus
                              />
                              <span className="text-[10px] text-slate-400 font-mono">
                                FPTS
                              </span>
                            </div>
                            <input
                              type="text"
                              placeholder="Motivo (ej: 6 stocks en ESPN)"
                              value={editingLogReason}
                              onChange={(e) => setEditingLogReason(e.target.value)}
                              className="w-full px-1.5 py-0.5 bg-[#0B1120] border border-[#1E293B] rounded text-slate-100 text-[10px] focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                            />
                            <div className="flex items-center gap-1.5 pt-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const numDelta = parseFloat(editingLogDelta) || 0;
                                  handleSaveAndReset(
                                    item.player.id,
                                    g.eventId,
                                    g.date,
                                    numDelta,
                                    editingLogReason
                                  );
                                }}
                                className="px-2 py-0.5 bg-orange-500 hover:bg-orange-400 text-slate-950 font-semibold rounded text-[10px]"
                              >
                                Guardar
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingLogKey(null)}
                                className="px-2 py-0.5 bg-[#182338] hover:bg-slate-700 text-slate-300 rounded text-[10px]"
                              >
                                Cancelar
                              </button>
                              {corr && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleSaveAndReset(
                                      item.player.id,
                                      g.eventId,
                                      g.date,
                                      0,
                                      ''
                                    );
                                  }}
                                  className="px-1.5 py-0.5 text-rose-400 hover:text-rose-300 text-[10px]"
                                  title="Eliminar corrección manual"
                                >
                                  Quitar
                                </button>
                              )}
                            </div>
                          </div>
                        ) : corr && Math.abs(corr.fptsDelta) > 0.001 ? (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-amber-300 text-xs px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/35">
                                {corr.fptsDelta >= 0 ? '+' : ''}
                                {corr.fptsDelta.toFixed(2)} FPTS
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingLogKey(rowKey);
                                  setEditingLogDelta(String(corr.fptsDelta));
                                  setEditingLogReason(corr.reason || '');
                                }}
                                className="inline-flex items-center gap-1 text-[10px] text-amber-300 hover:text-amber-100 font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 transition-colors"
                                title="Editar corrección"
                              >
                                <Edit3 className="w-2.5 h-2.5" />
                                <span>Modificar</span>
                              </button>
                            </div>
                            {corr.reason && (
                              <p
                                className="text-[10px] text-amber-200/90 font-sans italic max-w-[210px] leading-tight"
                                title={corr.reason}
                              >
                                💬 {corr.reason}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingLogKey(rowKey);
                                setEditingLogDelta('');
                                setEditingLogReason('');
                              }}
                              className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300 hover:text-amber-100 bg-amber-500/15 hover:bg-amber-500/25 px-2 py-1 rounded border border-amber-500/35 transition-all shadow-sm whitespace-nowrap"
                            >
                              <Plus className="w-3 h-3 text-amber-400" />
                              <span>Corregir partido</span>
                            </button>
                            {onToggleExcludeGame && g.eventId && (
                              <button
                                type="button"
                                onClick={() =>
                                  onToggleExcludeGame(
                                    gameMatchPayload,
                                    true,
                                    'Partido excluido (0 pts Fantasy)'
                                  )
                                }
                                className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-300 hover:text-rose-100 bg-rose-500/10 hover:bg-rose-500/20 px-2 py-1 rounded border border-rose-500/30 transition-colors whitespace-nowrap"
                                title="Marcar este partido exacto como excluido del Fantasy (0 pts para todos los jugadores)"
                              >
                                <Ban className="w-3 h-3" />
                                <span>0 pts</span>
                              </button>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Total Final Fantasy Column */}
                      <td className="py-2.5 pl-1.5 pr-3 text-right font-bold tabular-nums text-xs whitespace-nowrap">
                        {exclusion ? (
                          <div className="inline-flex flex-col items-end leading-tight">
                            <span className="text-rose-300">0 FPTS</span>
                            <span className="text-[10px] font-normal text-slate-500 line-through">
                              {formatFptsExact(breakdown.totalFpts)} NBA
                            </span>
                          </div>
                        ) : (
                          <span
                            className={
                              Math.abs(delta) > 0.001 ? 'text-amber-300' : 'text-orange-400'
                            }
                          >
                            {formatFptsExact(finalGameFpts)} FPTS
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Explanatory Footer */}
        <div className="pt-3 border-t border-[#1E293B] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-400 font-sans">
          <p>
            Regla oficial ESPN: FGM +2, FGMI -1, FTM +1, FTMI -1, 3PM +1, 3PMI +0.5, OREB +1.5, DREB +0.75, AST +1.5, STL +2.5, BLK +2.5, TO -2.0. Las correcciones manuales se guardan como overlay oficial sin desvirtuar los datos brutos de NBA.com.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-[#182338] hover:bg-slate-700 text-slate-200 font-semibold rounded-lg shrink-0 transition-colors"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
