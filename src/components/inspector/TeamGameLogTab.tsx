import { useEffect, useState } from 'react';
import { Check, Columns3, RotateCcw } from 'lucide-react';
import type { TeamSummary, WindowSize } from '../../types/nba';
import { formatShortDate } from '../../utils/analytics';
import {
  DEFAULT_TEAM_LOG_COLUMNS,
  MAX_TEAM_LOG_COLUMNS,
  TEAM_GAME_LOG_COLUMNS,
  TEAM_LOG_COLUMNS_MAP,
} from '../../utils/playerInspectorAnalytics';
import { STICKY_THEAD_CLASS, sortRows, useTableSort } from '../../utils/tableSort';
import { SortableTh } from '../MetricUiHelpers';
import { TeamLogo } from '../NbaVisuals';
import {
  loadSavedTeamLogColumns,
  STORAGE_TEAM_LOG_COLS_KEY,
} from './inspectorHelpers';
import { StickyTableScrollContainer } from '../StickyTableScrollContainer';
import { useHoverPreview } from '../../context/HoverPreviewContext';

export interface TeamGameLogTabProps {
  team: TeamSummary;
  windowSize: WindowSize;
}

export default function TeamGameLogTab({
  team,
  windowSize,
}: TeamGameLogTabProps) {
  const { showPreview, hidePreview } = useHoverPreview();
  const [selectedTeamLogCols, setSelectedTeamLogCols] = useState<string[]>(
    loadSavedTeamLogColumns
  );
  const [showTeamColSelector, setShowTeamColSelector] = useState(false);
  const [showAllTeamLogRows, setShowAllTeamLogRows] = useState(false);

  const {
    sortKey: tLogSortKey,
    sortAsc: tLogSortAsc,
    toggleSort: toggleTLogSort,
  } = useTableSort<string>('date', false, [
    'matchup',
    'defRtg',
    'pointsAgainst',
    'tov',
    'tovPct',
  ]);

  useEffect(() => {
    setShowAllTeamLogRows(false);
  }, [team.id]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_TEAM_LOG_COLS_KEY,
        JSON.stringify(selectedTeamLogCols)
      );
    } catch {
      // ignore storage errors
    }
  }, [selectedTeamLogCols]);

  const activeTeamColumnDefs = selectedTeamLogCols
    .map((k) => TEAM_LOG_COLUMNS_MAP[k])
    .filter(Boolean);

  const baseTeamGames = team.games;
  const recentTeamEventIdSet = new Set(
    baseTeamGames.slice(0, windowSize).map((g) => g.eventId)
  );
  const sortedTeamLogGames = tLogSortKey
    ? sortRows(
        baseTeamGames,
        (g) => {
          if (tLogSortKey === 'date') return g.date;
          if (tLogSortKey === 'matchup') return `${g.opponentAbbr} ${g.result}`;
          const colDef = TEAM_LOG_COLUMNS_MAP[tLogSortKey];
          return colDef ? colDef.sortValue(g) : g.date;
        },
        tLogSortAsc
      )
    : baseTeamGames;

  const visibleTeamLogGames = showAllTeamLogRows
    ? sortedTeamLogGames
    : sortedTeamLogGames.slice(0, 35);

  const handleToggleTeamLogColumn = (colKey: string) => {
    setSelectedTeamLogCols((prev) => {
      if (prev.includes(colKey)) {
        if (prev.length <= 1) return prev;
        return prev.filter((k) => k !== colKey);
      }
      if (prev.length >= MAX_TEAM_LOG_COLUMNS) return prev;
      const nextSet = new Set([...prev, colKey]);
      return TEAM_GAME_LOG_COLUMNS.filter((c) => nextSet.has(c.key)).map((c) => c.key);
    });
  };

  return (
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-100">
                        Historial completo de partidos
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        {baseTeamGames.length} PJ · Elige hasta{' '}
                        {MAX_TEAM_LOG_COLUMNS} columnas estadísticas simultáneas
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowTeamColSelector((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        showTeamColSelector
                          ? 'bg-orange-500 text-slate-950 border-orange-500 font-semibold'
                          : 'bg-[#131C2E] border-[#1E293B] text-slate-200 hover:text-white'
                      }`}
                    >
                      <Columns3 className="w-3.5 h-3.5" />
                      <span>
                        Columnas ({selectedTeamLogCols.length}/{MAX_TEAM_LOG_COLUMNS})
                      </span>
                    </button>
                  </div>

                  {showTeamColSelector && (
                    <div className="bg-[#131C2E] border border-[#283548] rounded-lg p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-slate-200 font-medium">
                          Activa o cambia estadísticas ({selectedTeamLogCols.length} de{' '}
                          {MAX_TEAM_LOG_COLUMNS} columnas activas):
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedTeamLogCols([...DEFAULT_TEAM_LOG_COLUMNS])
                            }
                            className="px-2 py-1 text-[11px] bg-[#0B1120] hover:bg-[#1E293B] border border-[#1E293B] rounded text-slate-300 transition-colors whitespace-nowrap"
                          >
                            Equilibrado (10)
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedTeamLogCols([
                                'score',
                                'differential',
                                'reb',
                                'oreb',
                                'ast',
                                'stl',
                                'blk',
                                'tov',
                                'fg_split',
                                'fg3_split',
                              ])
                            }
                            className="px-2 py-1 text-[11px] bg-[#0B1120] hover:bg-[#1E293B] border border-[#1E293B] rounded text-slate-300 transition-colors whitespace-nowrap"
                          >
                            Caja Básica (10)
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedTeamLogCols([
                                'pointsFor',
                                'pointsAgainst',
                                'offRtg',
                                'defRtg',
                                'netRtg',
                                'pace',
                                'efgPct',
                                'tsPct',
                                'orebPct',
                                'tovPct',
                              ])
                            }
                            className="px-2 py-1 text-[11px] bg-[#0B1120] hover:bg-[#1E293B] border border-[#1E293B] rounded text-slate-300 transition-colors whitespace-nowrap"
                          >
                            4F y Eficiencia (10)
                          </button>
                        </div>
                      </div>

                      {selectedTeamLogCols.length >= MAX_TEAM_LOG_COLUMNS && (
                        <p className="text-[11px] text-amber-300">
                          Has alcanzado el máximo de {MAX_TEAM_LOG_COLUMNS}{' '}
                          columnas para conservar una lectura cómoda. Desmarca una
                          columna activa si deseas añadir otra distinta.
                        </p>
                      )}

                      {(
                        [
                          { family: 'basic' as const, title: 'Estadísticas básicas y ritmo' },
                          { family: 'shooting' as const, title: 'Series y porcentajes de tiro' },
                          { family: 'ratios' as const, title: '4 Factores, Ratings y eficiencia colectiva' },
                        ] as const
                      ).map((grp) => (
                        <div key={grp.family} className="space-y-1.5">
                          <p className="text-[11px] font-medium text-slate-400">
                            {grp.title}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {TEAM_GAME_LOG_COLUMNS.filter(
                              (c) => c.family === grp.family
                            ).map((col) => {
                              const active = selectedTeamLogCols.includes(col.key);
                              const blocked =
                                !active &&
                                selectedTeamLogCols.length >= MAX_TEAM_LOG_COLUMNS;
                              return (
                                <button
                                  key={col.key}
                                  type="button"
                                  disabled={blocked}
                                  onClick={() => handleToggleTeamLogColumn(col.key)}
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
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className={STICKY_THEAD_CLASS}>
                        <tr className="border-b border-[#1E293B] text-slate-400">
                          <SortableTh
                            label="Fecha"
                            align="left"
                            compact
                            active={tLogSortKey === 'date'}
                            asc={tLogSortAsc}
                            onSort={() => toggleTLogSort('date')}
                            className="py-2.5 pl-3 pr-2"
                          />
                          <SortableTh
                            label="Partido"
                            align="left"
                            compact
                            active={tLogSortKey === 'matchup'}
                            asc={tLogSortAsc}
                            onSort={() => toggleTLogSort('matchup')}
                            className="py-2.5 px-2 sticky-col-first"
                          />
                          {activeTeamColumnDefs.map((col, idx) => (
                            <SortableTh
                              key={col.key}
                              label={col.label}
                              helpKey={col.helpKey}
                              align="right"
                              compact
                              active={tLogSortKey === col.key}
                              asc={tLogSortAsc}
                              onSort={() => toggleTLogSort(col.key)}
                              className={`py-2.5 ${
                                idx === activeTeamColumnDefs.length - 1
                                  ? 'pl-2 pr-3'
                                  : 'px-2'
                              }`}
                            />
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E293B] font-mono tabular-nums">
                        {baseTeamGames.length > 0 && (
                          <tr className="bg-[#0B1120]/85 text-slate-200 font-semibold">
                            <td
                              colSpan={2}
                              className="py-2 pl-3 pr-2 font-sans text-xs text-orange-300 whitespace-nowrap"
                            >
                              Media muestra ({baseTeamGames.length} PJ)
                            </td>
                            {activeTeamColumnDefs.map((col, idx) => (
                              <td
                                key={col.key}
                                className={`py-2 text-right whitespace-nowrap ${
                                  idx === activeTeamColumnDefs.length - 1
                                    ? 'pl-2 pr-3'
                                    : 'px-2'
                                }`}
                              >
                                {col.renderAverage(baseTeamGames)}
                              </td>
                            ))}
                          </tr>
                        )}

                        {visibleTeamLogGames.map((g) => (
                          <tr
                            key={g.eventId}
                            className={
                              recentTeamEventIdSet.has(g.eventId)
                                ? 'bg-orange-500/[0.04] hover:bg-[#182338]/70'
                                : 'hover:bg-[#182338]/70'
                            }
                          >
                            <td className="py-2 pl-3 pr-2 text-slate-300 whitespace-nowrap">
                              {formatShortDate(g.date)}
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
                                <span className="text-slate-400">
                                  {g.isHome ? 'vs' : '@'}
                                </span>
                                <TeamLogo abbr={g.opponentAbbr} size="xs" />
                                <span>{g.opponentAbbr}</span>
                                {g.isBackToBack && (
                                  <span className="text-amber-400 text-[11px]">· B2B</span>
                                )}
                              </span>
                            </td>
                            {activeTeamColumnDefs.map((col, cIdx) => {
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
                                    cIdx === activeTeamColumnDefs.length - 1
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
                  </StickyTableScrollContainer>

                  {baseTeamGames.length > 35 && (
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={() => setShowAllTeamLogRows((prev) => !prev)}
                        className="px-4 py-1.5 text-xs font-medium bg-[#131C2E] hover:bg-[#182338] border border-[#1E293B] rounded-lg text-slate-200 transition-colors"
                      >
                        {showAllTeamLogRows
                          ? 'Contraer a los 35 partidos más recientes'
                          : `Mostrar los ${baseTeamGames.length} partidos completos de la franquicia`}
                      </button>
                    </div>
                  )}
                </section>
  );
}
