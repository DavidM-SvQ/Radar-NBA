import { useEffect, useState } from 'react';
import { Check, Columns3, RotateCcw } from 'lucide-react';
import type { PlayerGameLog, WindowSize } from '../../types/nba';
import { formatShortDate } from '../../utils/analytics';
import {
  DEFAULT_PLAYER_LOG_COLUMNS,
  MAX_PLAYER_LOG_COLUMNS,
  PLAYER_GAME_LOG_COLUMNS,
  PLAYER_LOG_COLUMNS_MAP,
  type PlayerSamplePreset,
} from '../../utils/playerInspectorAnalytics';
import { STICKY_THEAD_CLASS, sortRows, useTableSort } from '../../utils/tableSort';
import { SortableTh } from '../MetricUiHelpers';
import { TeamLogo } from '../NbaVisuals';
import {
  loadSavedLogColumns,
  resolvePlayerLogGameSortValue,
  STORAGE_LOG_COLS_KEY,
} from './inspectorHelpers';
import { StickyTableScrollContainer } from '../StickyTableScrollContainer';
import { useHoverPreview } from '../../context/HoverPreviewContext';

export interface PlayerGameLogTabProps {
  playerId: string;
  playerTeamAbbr: string;
  sampleGames: PlayerGameLog[];
  samplePreset: PlayerSamplePreset;
  sampleTitleShort: string;
  windowSize: WindowSize;
}

export default function PlayerGameLogTab({
  playerId,
  playerTeamAbbr,
  sampleGames,
  samplePreset,
  sampleTitleShort,
  windowSize,
}: PlayerGameLogTabProps) {
  const { showPreview, hidePreview } = useHoverPreview();
  const sampleSelection = { titleShort: sampleTitleShort };
  const [selectedLogCols, setSelectedLogCols] = useState<string[]>(loadSavedLogColumns);
  const [showColSelector, setShowColSelector] = useState(false);
  const [showAllLogRows, setShowAllLogRows] = useState(false);

  const {
    sortKey: pLogSortKey,
    sortAsc: pLogSortAsc,
    toggleSort: togglePLogSort,
  } = useTableSort<string>('date', false, [
    'opponent',
    'turnovers',
    'fouls',
    'tovRatioEst',
    'tovPer36',
    'pfPer36',
  ]);

  useEffect(() => {
    setShowAllLogRows(false);
  }, [playerId, sampleGames.length]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LOG_COLS_KEY, JSON.stringify(selectedLogCols));
    } catch {
      // ignore storage errors
    }
  }, [selectedLogCols]);

  const activeLogColumnDefs = selectedLogCols
    .map((k) => PLAYER_LOG_COLUMNS_MAP[k])
    .filter(Boolean);

  const recentPlayerGameKeySet = new Set(
    sampleGames.slice(0, windowSize).map((g) => `${g.eventId}-${g.date}`)
  );

  const sortedPlayerLogGames = pLogSortKey
    ? sortRows(
        sampleGames,
        (g) => resolvePlayerLogGameSortValue(g, pLogSortKey),
        pLogSortAsc
      )
    : sampleGames;

  const visiblePlayerLogGames = showAllLogRows
    ? sortedPlayerLogGames
    : sortedPlayerLogGames.slice(0, 35);

  const handleToggleLogColumn = (colKey: string) => {
    setSelectedLogCols((prev) => {
      if (prev.includes(colKey)) {
        if (prev.length <= 1) return prev;
        return prev.filter((k) => k !== colKey);
      }
      if (prev.length >= MAX_PLAYER_LOG_COLUMNS) return prev;
      const nextSet = new Set([...prev, colKey]);
      return PLAYER_GAME_LOG_COLUMNS.filter((c) => nextSet.has(c.key)).map((c) => c.key);
    });
  };

  return (
                <section className="space-y-4">

              {/* SECTION 5: Registro partido a partido (8 basic defaults + selector up to max 10 cols) */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">
                      Registro partido a partido
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      {sampleSelection.titleShort} · Elige hasta{' '}
                      {MAX_PLAYER_LOG_COLUMNS} columnas estadísticas simultáneas
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowColSelector((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                      showColSelector
                        ? 'bg-orange-500 text-slate-950 border-orange-500 font-semibold'
                        : 'bg-[#131C2E] border-[#1E293B] text-slate-200 hover:text-white'
                    }`}
                  >
                    <Columns3 className="w-3.5 h-3.5" />
                    <span>
                      Columnas ({selectedLogCols.length}/{MAX_PLAYER_LOG_COLUMNS})
                    </span>
                  </button>
                </div>

                {/* Column Customizer Panel (Max 10 columns) */}
                {showColSelector && (
                  <div className="bg-[#131C2E] border border-[#283548] rounded-lg p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-slate-200 font-medium">
                        Activa o cambia estadísticas ({selectedLogCols.length} de{' '}
                        {MAX_PLAYER_LOG_COLUMNS} columnas activas):
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedLogCols([...DEFAULT_PLAYER_LOG_COLUMNS])
                          }
                          className="px-2 py-1 text-[11px] bg-[#0B1120] hover:bg-[#1E293B] border border-[#1E293B] rounded text-slate-300 transition-colors whitespace-nowrap"
                        >
                          Básicas por defecto (8)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedLogCols([
                              'minutes',
                              'points',
                              'fg_split',
                              'fgPct',
                              'fg2_split',
                              'fg3_split',
                              'fg3Pct',
                              'ft_split',
                              'ftPct',
                              'tsPct',
                            ])
                          }
                          className="px-2 py-1 text-[11px] bg-[#0B1120] hover:bg-[#1E293B] border border-[#1E293B] rounded text-slate-300 transition-colors whitespace-nowrap"
                        >
                          Perfil Tiro (10)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedLogCols([
                              'minutes',
                              'points',
                              'pra',
                              'usgEst',
                              'tsPct',
                              'efgPct',
                              'gameScore',
                              'astTo',
                              'threePar',
                              'plusMinus',
                            ])
                          }
                          className="px-2 py-1 text-[11px] bg-[#0B1120] hover:bg-[#1E293B] border border-[#1E293B] rounded text-slate-300 transition-colors whitespace-nowrap"
                        >
                          Perfil Ratios (10)
                        </button>
                      </div>
                    </div>

                    {selectedLogCols.length >= MAX_PLAYER_LOG_COLUMNS && (
                      <p className="text-[11px] text-amber-300">
                        Has alcanzado el máximo de {MAX_PLAYER_LOG_COLUMNS}{' '}
                        columnas para conservar una lectura cómoda. Desmarca una
                        columna activa si deseas añadir otra distinta.
                      </p>
                    )}

                    {(
                      [
                        { family: 'basic' as const, title: 'Estadísticas básicas' },
                        { family: 'shooting' as const, title: 'Series y porcentajes de tiro' },
                        { family: 'ratios' as const, title: 'Ratios y eficiencia avanzada' },
                      ] as const
                    ).map((grp) => (
                      <div key={grp.family} className="space-y-1.5">
                        <p className="text-[11px] font-medium text-slate-400">
                          {grp.title}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {PLAYER_GAME_LOG_COLUMNS.filter(
                            (c) => c.family === grp.family
                          ).map((col) => {
                            const active = selectedLogCols.includes(col.key);
                            const blocked =
                              !active &&
                              selectedLogCols.length >= MAX_PLAYER_LOG_COLUMNS;
                            return (
                              <button
                                key={col.key}
                                type="button"
                                disabled={blocked}
                                onClick={() => handleToggleLogColumn(col.key)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono rounded border transition-colors whitespace-nowrap shrink-0 ${
                                  active
                                    ? 'bg-orange-500 text-slate-950 border-orange-500 font-semibold'
                                    : blocked
                                    ? 'bg-[#0B1120]/50 border-[#1E293B] text-slate-600 cursor-not-allowed'
                                    : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:text-white hover:border-slate-600'
                                }`}
                              >
                                {active && <Check className="w-3 h-3" />}
                                <span>{col.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <StickyTableScrollContainer className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-y-auto max-h-[56vh]">
                  {sampleGames.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      No hay partidos registrados para este filtro de muestra.
                    </div>
                  ) : (
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className={STICKY_THEAD_CLASS}>
                        <tr className="border-b border-[#1E293B] text-slate-400">
                          <SortableTh
                            label="Fecha"
                            align="left"
                            compact
                            active={pLogSortKey === 'date'}
                            asc={pLogSortAsc}
                            onSort={() => togglePLogSort('date')}
                            className="py-2.5 pl-3 pr-2"
                          />
                          <SortableTh
                            label="Rival"
                            align="left"
                            compact
                            active={pLogSortKey === 'opponent'}
                            asc={pLogSortAsc}
                            onSort={() => togglePLogSort('opponent')}
                            className="py-2.5 px-2 sticky-col-first"
                          />
                          {activeLogColumnDefs.map((col, idx) => (
                            <SortableTh
                              key={col.key}
                              label={col.label}
                              helpKey={col.helpKey}
                              align="right"
                              compact
                              active={pLogSortKey === col.key}
                              asc={pLogSortAsc}
                              onSort={() => togglePLogSort(col.key)}
                              className={`py-2.5 ${
                                idx === activeLogColumnDefs.length - 1
                                  ? 'pl-2 pr-3'
                                  : 'px-2'
                              }`}
                            />
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E293B] font-mono tabular-nums">
                        {/* Sample Average Row */}
                        <tr className="bg-[#0B1120]/85 text-slate-200 font-semibold">
                          <td
                            colSpan={2}
                            className="py-2 pl-3 pr-2 font-sans text-xs text-orange-300 whitespace-nowrap"
                          >
                            Media muestra ({sampleGames.length} PJ)
                          </td>
                          {activeLogColumnDefs.map((col, idx) => (
                            <td
                              key={col.key}
                              className={`py-2 text-right whitespace-nowrap ${
                                idx === activeLogColumnDefs.length - 1
                                  ? 'pl-2 pr-3'
                                  : 'px-2'
                              }`}
                            >
                              {col.renderAverage(sampleGames)}
                            </td>
                          ))}
                        </tr>

                        {visiblePlayerLogGames.map((g) => (
                          <tr
                            key={`${g.eventId}-${g.date}`}
                            className={
                              recentPlayerGameKeySet.has(`${g.eventId}-${g.date}`)
                                ? 'bg-orange-500/[0.04] hover:bg-[#182338]/70'
                                : 'hover:bg-[#182338]/70'
                            }
                          >
                            <td className="py-2 pl-3 pr-2 text-slate-300 whitespace-nowrap">
                              <span>{formatShortDate(g.date)}</span>
                              {samplePreset === 'continuous_both' && (
                                <span className="text-[10px] text-slate-500 ml-1">
                                  {g.seasonLabel === '2026-27' ? '27' : '26'}
                                </span>
                              )}
                            </td>
                            <td
                              className="py-2 px-2 font-sans text-slate-200 whitespace-nowrap sticky-col-first"
                              onMouseEnter={(e) =>
                                showPreview(
                                  {
                                    type: 'team',
                                    id: g.opponentAbbr,
                                    name: g.opponentAbbr,
                                    abbr: g.opponentAbbr,
                                  },
                                  e.currentTarget
                                )
                              }
                              onMouseLeave={hidePreview}
                            >
                              <span className="inline-flex items-center gap-1">
                                <span
                                  className={
                                    g.result === 'W'
                                      ? 'text-emerald-400 font-medium'
                                      : 'text-rose-400 font-medium'
                                  }
                                >
                                  {g.result}
                                </span>
                                <span className="text-slate-500">·</span>
                                {g.teamAbbr && g.teamAbbr !== playerTeamAbbr && (
                                  <span className="text-sky-300 font-mono text-[11px]">
                                    {g.teamAbbr}
                                  </span>
                                )}
                                <span className="text-slate-400">
                                  {g.isHome ? 'vs' : '@'}
                                </span>
                                <TeamLogo abbr={g.opponentAbbr} size="xs" />
                                <span>{g.opponentAbbr}</span>
                                {g.isBackToBack && (
                                  <span className="text-amber-400 text-[11px]">
                                    · B2B
                                  </span>
                                )}
                              </span>
                            </td>
                            {activeLogColumnDefs.map((col, cIdx) => {
                              let toneClass = 'text-slate-300';
                              if (col.highlightTone === 'primary') {
                                toneClass = 'font-semibold text-slate-100';
                              } else if (col.highlightTone === 'orange') {
                                toneClass = 'text-orange-300 font-medium';
                              } else if (col.highlightTone === 'emerald') {
                                toneClass = 'text-emerald-300';
                              } else if (
                                col.highlightTone === 'signed' &&
                                col.numericForTone
                              ) {
                                const nv = col.numericForTone(g);
                                toneClass =
                                  nv > 0
                                    ? 'text-emerald-400 font-medium'
                                    : nv < 0
                                    ? 'text-rose-400 font-medium'
                                    : 'text-slate-400';
                              }

                              return (
                                <td
                                  key={col.key}
                                  className={`py-2 text-right whitespace-nowrap ${
                                    cIdx === activeLogColumnDefs.length - 1
                                      ? 'pl-2 pr-3'
                                      : 'px-2'
                                  } ${toneClass}`}
                                >
                                  {col.renderCell(g)}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </StickyTableScrollContainer>

                {sampleGames.length > 35 && (
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={() => setShowAllLogRows((prev) => !prev)}
                      className="px-4 py-1.5 text-xs font-medium bg-[#131C2E] hover:bg-[#182338] border border-[#1E293B] rounded-lg text-slate-200 transition-colors"
                    >
                      {showAllLogRows
                        ? 'Contraer a los 35 partidos más recientes'
                        : `Mostrar los ${sampleGames.length} partidos completos de la muestra`}
                    </button>
                  </div>
                )}
              </section>
            </section>
  );
}
