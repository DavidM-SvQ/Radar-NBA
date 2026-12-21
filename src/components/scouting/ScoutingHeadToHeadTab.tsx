import { Fragment, useEffect, useMemo, useState } from 'react';
import type {
  GameOfficialReportData,
  PlayerSummary,
  TeamSummary,
} from '../../types/nba';
import {
  STICKY_THEAD_CLASS,
  sortRows,
  useTableSort,
} from '../../utils/tableSort';
import { MetricInfoTooltip, SortableTh } from '../MetricUiHelpers';
import { PlayerAvatar, TeamLogo } from '../NbaVisuals';
import { PlaytypeMatchupPanel } from '../PlaytypeMatchupPanel';
import {
  computeLeaderBarSplit,
  MatchupPulseBar,
  type MatchupColors,
  type TeamStatsSortCol,
} from './scoutingHelpers';

export interface ScoutingHeadToHeadTabProps {
  eventId: string;
  report: GameOfficialReportData;
  matchupColors: MatchupColors;
  onClose: () => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  teams?: TeamSummary[];
  players?: PlayerSummary[];
}

export default function ScoutingHeadToHeadTab({
  eventId,
  report,
  matchupColors,
  onClose,
  onInspectEntity,
  teams = [],
  players = [],
}: ScoutingHeadToHeadTabProps) {
  const [leaderFilter, setLeaderFilter] = useState<
    'all' | 'away' | 'home' | 'elite'
  >('all');
  const [statsViewStyle, setStatsViewStyle] = useState<
    'table_bars' | 'table_clean' | 'bars_tv'
  >(() => {
    try {
      const saved = localStorage.getItem('radar_nba_stats_view_mode');
      return (saved as 'table_bars' | 'table_clean' | 'bars_tv') || 'table_bars';
    } catch {
      return 'table_bars';
    }
  });

  const handleSetStatsViewStyle = (
    mode: 'table_bars' | 'table_clean' | 'bars_tv'
  ) => {
    setStatsViewStyle(mode);
    try {
      localStorage.setItem('radar_nba_stats_view_mode', mode);
    } catch {
      // ignore
    }
  };

  const [teamStatsSorts, setTeamStatsSorts] = useState<
    Record<string, { key: TeamStatsSortCol | null; asc: boolean }>
  >({});

  const toggleTeamSectionSort = (sectionId: string, col: TeamStatsSortCol) => {
    setTeamStatsSorts((prev) => {
      const curr = prev[sectionId];
      if (curr?.key === col) {
        return { ...prev, [sectionId]: { key: col, asc: !curr.asc } };
      }
      return {
        ...prev,
        [sectionId]: { key: col, asc: col === 'label' },
      };
    });
  };

  const {
    sortKey: leaderSortKey,
    sortAsc: leaderSortAsc,
    toggleSort: toggleLeaderSort,
    setSortKey: setLeaderSortKey,
  } = useTableSort<'category' | 'away' | 'diff' | 'home'>(null, false, [
    'category',
  ]);

  useEffect(() => {
    setLeaderFilter('all');
    setTeamStatsSorts({});
    setLeaderSortKey(null);
  }, [eventId, setLeaderSortKey]);

  // Group 23 Team Stats into 3 Sections
  const scoringShootingRows = useMemo(
    () => (report ? report.teamComparisonRows.filter((r) => r.section === 'scoring_shooting' || r.key === 'pts' || r.key === 'fg' || r.key === 'fg3' || r.key === 'ft') : []),
    [report]
  );
  const efficiencyTacticsRows = useMemo(
    () => (report ? report.teamComparisonRows.filter((r) => r.section === 'efficiency_tactics' || ['efg', 'ts', 'offRtg', 'defRtg', 'paint', 'secondChance', 'fastbreak', 'ptsOffTov', 'bench', 'threeRatio'].includes(r.key)) : []),
    [report]
  );
  const rebDefenseRows = useMemo(
    () => (report ? report.teamComparisonRows.filter((r) => r.section === 'reb_playmaking_defense' || ['reb', 'oreb', 'ast', 'stl', 'blk', 'tov', 'tovPct', 'astTov', 'pf'].includes(r.key)) : []),
    [report]
  );

  // Individual Leaders Summary (Category Scoreboard + Multi-Category Leaders + Elite Outliers)
  const leaderSummary = useMemo(() => {
    if (!report) {
      return {
        awayWins: 0,
        homeWins: 0,
        ties: 0,
        eliteRowsCount: 0,
        awayEliteCount: 0,
        homeEliteCount: 0,
        topAwayCollector: null as {
          playerId: string;
          jersey: string;
          shortName: string;
          name: string;
          count: number;
          categories: string[];
        } | null,
        topHomeCollector: null as {
          playerId: string;
          jersey: string;
          shortName: string;
          name: string;
          count: number;
          categories: string[];
        } | null,
      };
    }

    let awayWins = 0;
    let homeWins = 0;
    let ties = 0;
    let eliteRowsCount = 0;
    let awayEliteCount = 0;
    let homeEliteCount = 0;

    const awayTally = new Map<
      string,
      {
        playerId: string;
        jersey: string;
        shortName: string;
        name: string;
        count: number;
        categories: string[];
      }
    >();
    const homeTally = new Map<
      string,
      {
        playerId: string;
        jersey: string;
        shortName: string;
        name: string;
        count: number;
        categories: string[];
      }
    >();

    for (const row of report.leaderComparisonRows) {
      if (row.betterSide === 'away') awayWins++;
      else if (row.betterSide === 'home') homeWins++;
      else ties++;

      if (row.awayIsElite) awayEliteCount++;
      if (row.homeIsElite) homeEliteCount++;
      if (row.awayIsElite || row.homeIsElite) eliteRowsCount++;

      // Count positive category leaderships per player (excluding max turnovers 'tov')
      if (row.categoryKey !== 'tov') {
        if (row.awayPlayerId) {
          const prevA = awayTally.get(row.awayPlayerId);
          if (prevA) {
            prevA.count++;
            prevA.categories.push(row.categoryLabel);
          } else {
            awayTally.set(row.awayPlayerId, {
              playerId: row.awayPlayerId,
              jersey: row.awayJersey || '0',
              shortName:
                row.awayShortName ||
                row.awayFormatted.replace(/^#\d+\s*/, '').replace(/\s*\(.*\)$/, ''),
              name: row.awayPlayerName || row.awayShortName || 'Jugador',
              count: 1,
              categories: [row.categoryLabel],
            });
          }
        }
        if (row.homePlayerId) {
          const prevH = homeTally.get(row.homePlayerId);
          if (prevH) {
            prevH.count++;
            prevH.categories.push(row.categoryLabel);
          } else {
            homeTally.set(row.homePlayerId, {
              playerId: row.homePlayerId,
              jersey: row.homeJersey || '0',
              shortName:
                row.homeShortName ||
                row.homeFormatted.replace(/^#\d+\s*/, '').replace(/\s*\(.*\)$/, ''),
              name: row.homePlayerName || row.homeShortName || 'Jugador',
              count: 1,
              categories: [row.categoryLabel],
            });
          }
        }
      }
    }

    const topAwayCollector =
      [...awayTally.values()].sort((a, b) => b.count - a.count)[0] || null;
    const topHomeCollector =
      [...homeTally.values()].sort((a, b) => b.count - a.count)[0] || null;

    return {
      awayWins,
      homeWins,
      ties,
      eliteRowsCount,
      awayEliteCount,
      homeEliteCount,
      topAwayCollector,
      topHomeCollector,
    };
  }, [report]);

  const filteredLeaderRows = useMemo(() => {
    if (!report) return [];
    const base = report.leaderComparisonRows
      .map((row, index) => ({ row, ordinal: index + 1 }))
      .filter(({ row }) => {
        if (leaderFilter === 'away') return row.betterSide === 'away';
        if (leaderFilter === 'home') return row.betterSide === 'home';
        if (leaderFilter === 'elite')
          return Boolean(row.awayIsElite || row.homeIsElite);
        return true;
      });
    if (!leaderSortKey) return base;
    return sortRows(
      base,
      ({ row }) => {
        switch (leaderSortKey) {
          case 'category':
            return row.categoryLabel;
          case 'away':
            return row.awayValue;
          case 'home':
            return row.homeValue;
          case 'diff':
            return Math.abs(row.awayValue - row.homeValue);
          default:
            return row.categoryLabel;
        }
      },
      leaderSortAsc
    );
  }, [report, leaderFilter, leaderSortKey, leaderSortAsc]);

  const renderTeamStatsSection = (
    sectionId: string,
    title: string,
    rows: typeof report extends null ? never : GameOfficialReportData['teamComparisonRows']
  ) => {
    if (!report || rows.length === 0) return null;

    const secSort = teamStatsSorts[sectionId] || { key: null, asc: false };
    const sortedSecRows = secSort.key
      ? sortRows(
          rows,
          (r) => {
            switch (secSort.key) {
              case 'label':
                return r.label;
              case 'away':
                return r.awayNumeric;
              case 'home':
                return r.homeNumeric;
              case 'diff':
                return Math.abs(r.awayNumeric - r.homeNumeric);
              case 'pulse':
                return computeLeaderBarSplit(
                  r.awayNumeric,
                  r.homeNumeric,
                  r.lowerIsBetter
                ).awayPct;
              default:
                return r.label;
            }
          },
          secSort.asc
        )
      : rows;

    if (statsViewStyle === 'bars_tv') {
      return (
        <section className="space-y-3">
          <h4 className="text-xs font-bold text-orange-400 tracking-wider uppercase border-b border-[#1E293B] pb-1.5">
            {title}
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {rows.map((row) => {
              const split = computeLeaderBarSplit(
                row.awayNumeric,
                row.homeNumeric,
                row.lowerIsBetter
              );

              return (
                <div
                  key={row.key}
                  className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-200">
                    <span
                      className={`inline-flex items-center gap-1.5 ${
                        row.betterSide === 'away' ? 'text-emerald-400 font-bold' : 'text-slate-300'
                      }`}
                    >
                      <TeamLogo abbr={report.away.abbr} teamId={report.away.teamId} size="xs" />
                      <span>
                        {report.away.abbr} {row.awayDisplay}
                      </span>
                    </span>
                    <span className="text-slate-400 font-medium text-center truncate px-2">
                      {row.label}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 ${
                        row.betterSide === 'home' ? 'text-emerald-400 font-bold' : 'text-slate-300'
                      }`}
                    >
                      <span>
                        {row.homeDisplay} {report.home.abbr}
                      </span>
                      <TeamLogo abbr={report.home.abbr} teamId={report.home.teamId} size="xs" />
                    </span>
                  </div>

                  <MatchupPulseBar
                    awayPct={split.awayPct}
                    homePct={split.homePct}
                    awayColor={matchupColors.awayColor}
                    homeColor={matchupColors.homeColor}
                    betterSide={row.betterSide}
                    size="sm"
                    title={`${report.away.abbr} ${row.awayDisplay} (${split.awayPct}%) vs ${report.home.abbr} ${row.homeDisplay} (${split.homePct}%) · Línea central: 50%`}
                  />

                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                    <span className="text-slate-500">Eje central: 50%</span>
                    <span className="text-orange-300">{row.diffDisplay}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      );
    }

    return (
      <section className="space-y-1.5">
        <h4 className="text-xs font-bold text-orange-400 tracking-wider uppercase border-b border-[#1E293B] pb-1">
          {title}
        </h4>
        <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg overflow-hidden">
          {/* Compact Mobile Stack (<sm) */}
          <div className="sm:hidden divide-y divide-[#1E293B]/80">
            {rows.map((row) => {
              const split = computeLeaderBarSplit(
                row.awayNumeric,
                row.homeNumeric,
                row.lowerIsBetter
              );
              return (
                <div key={row.key} className="px-3 py-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 font-medium text-slate-200 min-w-0 truncate">
                      <span className="truncate">{row.label}</span>
                      {row.helpKey && (
                        <MetricInfoTooltip
                          helpKey={row.helpKey}
                          align="left"
                          iconClassName="w-3 h-3 shrink-0"
                        />
                      )}
                    </span>
                    <span className="font-mono tabular-nums text-[10px] text-orange-300 shrink-0">
                      {row.diffDisplay}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                    <span
                      className={
                        row.betterSide === 'away'
                          ? 'font-bold text-emerald-400'
                          : 'text-slate-300'
                      }
                    >
                      {report.away.abbr}: {row.awayDisplay}
                    </span>
                    {statsViewStyle === 'table_bars' && (
                      <div className="flex-1 max-w-[96px]">
                        <MatchupPulseBar
                          awayPct={split.awayPct}
                          homePct={split.homePct}
                          awayColor={matchupColors.awayColor}
                          homeColor={matchupColors.homeColor}
                          betterSide={row.betterSide}
                          size="xs"
                          title={`${report.away.abbr} ${split.awayPct}% vs ${report.home.abbr} ${split.homePct}% · Mitad: 50%`}
                        />
                      </div>
                    )}
                    <span
                      className={
                        row.betterSide === 'home'
                          ? 'font-bold text-emerald-400'
                          : 'text-slate-300'
                      }
                    >
                      {row.homeDisplay} :{report.home.abbr}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Full-Width Fixed Table (sm+) with Sticky Sortable Headers */}
          <div className="hidden sm:block overflow-auto max-h-[52vh]">
            <table className="w-full table-fixed text-left border-collapse text-xs">
              <colgroup>
                <col
                  className={
                    statsViewStyle === 'table_bars' ? 'w-[33%]' : 'w-[42%]'
                  }
                />
                <col
                  className={
                    statsViewStyle === 'table_bars' ? 'w-[18%]' : 'w-[21%]'
                  }
                />
                <col
                  className={
                    statsViewStyle === 'table_bars' ? 'w-[18%]' : 'w-[21%]'
                  }
                />
                <col
                  className={
                    statsViewStyle === 'table_bars' ? 'w-[14%]' : 'w-[16%]'
                  }
                />
                {statsViewStyle === 'table_bars' && <col className="w-[17%]" />}
              </colgroup>
              <thead className={STICKY_THEAD_CLASS}>
                <tr className="border-b border-[#1E293B] text-[11px] text-slate-400">
                  <SortableTh
                    label="Categoría"
                    align="left"
                    compact
                    active={secSort.key === 'label'}
                    asc={secSort.asc}
                    onSort={() => toggleTeamSectionSort(sectionId, 'label')}
                    className="py-1.5 pl-3 pr-2"
                  />
                  <SortableTh
                    label={
                      <span className="inline-flex items-center justify-end gap-1.5">
                        <span
                          aria-hidden="true"
                          className="w-2 h-2 rounded-xs shrink-0 ring-1 ring-white/20"
                          style={{ backgroundColor: matchupColors.awayColor }}
                        />
                        <TeamLogo
                          abbr={report.away.abbr}
                          teamId={report.away.teamId}
                          size="xs"
                        />
                        <span>{report.away.abbr}</span>
                        <span className="hidden lg:inline text-[10px] font-normal text-slate-400">
                          (Visitante)
                        </span>
                      </span>
                    }
                    align="right"
                    compact
                    active={secSort.key === 'away'}
                    asc={secSort.asc}
                    onSort={() => toggleTeamSectionSort(sectionId, 'away')}
                    className="py-1.5 px-2"
                  />
                  <SortableTh
                    label={
                      <span className="inline-flex items-center justify-end gap-1.5">
                        <span
                          aria-hidden="true"
                          className="w-2 h-2 rounded-xs shrink-0 ring-1 ring-white/20"
                          style={{ backgroundColor: matchupColors.homeColor }}
                        />
                        <TeamLogo
                          abbr={report.home.abbr}
                          teamId={report.home.teamId}
                          size="xs"
                        />
                        <span>{report.home.abbr}</span>
                        <span className="hidden lg:inline text-[10px] font-normal text-slate-400">
                          (Local)
                        </span>
                      </span>
                    }
                    align="right"
                    compact
                    active={secSort.key === 'home'}
                    asc={secSort.asc}
                    onSort={() => toggleTeamSectionSort(sectionId, 'home')}
                    className="py-1.5 px-2"
                  />
                  <SortableTh
                    label="Ventaja (Δ)"
                    align="right"
                    compact
                    active={secSort.key === 'diff'}
                    asc={secSort.asc}
                    onSort={() => toggleTeamSectionSort(sectionId, 'diff')}
                    className="py-1.5 px-2"
                  />
                  {statsViewStyle === 'table_bars' && (
                    <SortableTh
                      label={
                        <span className="inline-flex items-center justify-center gap-1.5">
                          <span
                            aria-hidden="true"
                            className="w-2 h-2 rounded-xs shrink-0"
                            style={{ backgroundColor: matchupColors.awayColor }}
                          />
                          <span>Pulso · 50%</span>
                          <span
                            aria-hidden="true"
                            className="w-2 h-2 rounded-xs shrink-0"
                            style={{ backgroundColor: matchupColors.homeColor }}
                          />
                        </span>
                      }
                      align="center"
                      compact
                      active={secSort.key === 'pulse'}
                      asc={secSort.asc}
                      onSort={() => toggleTeamSectionSort(sectionId, 'pulse')}
                      className="py-1.5 pl-2 pr-3"
                    />
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]/80">
                {sortedSecRows.map((row) => {
                const split = computeLeaderBarSplit(
                  row.awayNumeric,
                  row.homeNumeric,
                  row.lowerIsBetter
                );

                return (
                  <tr
                    key={row.key}
                    className="hover:bg-[#182338]/60 transition-colors"
                  >
                    <td className="py-1.5 pl-3 pr-2 text-slate-200 leading-tight">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="truncate" title={row.label}>
                          {row.label}
                        </span>
                        {row.helpKey && (
                          <MetricInfoTooltip
                            helpKey={row.helpKey}
                            align="left"
                            iconClassName="w-3 h-3 shrink-0"
                          />
                        )}
                      </div>
                    </td>
                    <td
                      className={`py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap ${
                        row.betterSide === 'away'
                          ? 'font-bold text-emerald-400'
                          : 'text-slate-300'
                      }`}
                    >
                      {row.awayDisplay}
                    </td>
                    <td
                      className={`py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap ${
                        row.betterSide === 'home'
                          ? 'font-bold text-emerald-400'
                          : 'text-slate-300'
                      }`}
                    >
                      {row.homeDisplay}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums text-[11px] text-orange-300 whitespace-nowrap truncate">
                      {row.diffDisplay}
                    </td>
                    {statsViewStyle === 'table_bars' && (
                      <td className="py-1.5 pl-2 pr-3 align-middle">
                        <MatchupPulseBar
                          awayPct={split.awayPct}
                          homePct={split.homePct}
                          awayColor={matchupColors.awayColor}
                          homeColor={matchupColors.homeColor}
                          betterSide={row.betterSide}
                          size="xs"
                          title={`${report.away.abbr} ${row.awayDisplay} (${split.awayPct}%) vs ${report.home.abbr} ${row.homeDisplay} (${split.homePct}%) · Línea central: 50%`}
                        />
                      </td>
                    )}
                  </tr>
                );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    );
  };

  return (
                <div className="space-y-6">
                  {/* Style Mode Switcher Header + Team Color Pulse Legend */}
                  <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-slate-100">
                        04. Estadísticas del Partido (23 métricas colectivas)
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400">
                        <span>Pulso por colores oficiales y línea central de equilibrio (50%)</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-200">
                          <span
                            aria-hidden="true"
                            className="w-2.5 h-2.5 rounded-xs ring-1 ring-white/20"
                            style={{ backgroundColor: matchupColors.awayColor }}
                          />
                          <span>{report.away.abbr}</span>
                          <span className="text-slate-500">| 50% |</span>
                          <span
                            aria-hidden="true"
                            className="w-2.5 h-2.5 rounded-xs ring-1 ring-white/20"
                            style={{ backgroundColor: matchupColors.homeColor }}
                          />
                          <span>{report.home.abbr}</span>
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 bg-[#0B1120] p-1 rounded-lg border border-[#1E293B]">
                      <button
                        type="button"
                        onClick={() => handleSetStatsViewStyle('table_bars')}
                        className={`min-h-[32px] px-3 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                          statsViewStyle === 'table_bars'
                            ? 'bg-orange-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Tabla + Barras
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetStatsViewStyle('table_clean')}
                        className={`min-h-[32px] px-3 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                          statsViewStyle === 'table_clean'
                            ? 'bg-orange-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Tabla limpia
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetStatsViewStyle('bars_tv')}
                        className={`min-h-[32px] px-3 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                          statsViewStyle === 'bars_tv'
                            ? 'bg-orange-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Barras TV
                      </button>
                    </div>
                  </div>

                  {/* 3 Grouped Sections (Concentrated spacing) */}
                  <div className="space-y-4">
                    {renderTeamStatsSection('scoring', '01. Anotación y Tiro', scoringShootingRows)}
                    {renderTeamStatsSection('efficiency', '02. Eficiencia y Pizarra Táctica', efficiencyTacticsRows)}
                    {renderTeamStatsSection('rebDef', '03. Rebote, Creación, Defensa y Disciplina', rebDefenseRows)}
                  </div>

                  {/* Punto 5: CARA A CARA LÍDERES INDIVIDUALES (17 CATEGORÍAS ORDENADAS + DUELO VISUAL) */}
                  <section className="space-y-3.5 pt-4 border-t border-[#1E293B]">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h3 className="text-sm sm:text-base font-bold text-slate-100">
                            05. Cara a Cara: Líderes Individuales (17 categorías)
                          </h3>
                          <MetricInfoTooltip
                            helpKey="matchAdvantageDelta"
                            align="left"
                            iconClassName="w-3.5 h-3.5"
                          />
                        </div>
                        <p className="text-xs text-slate-400">
                          Duelo directo entre el mejor registro individual de cada plantilla categoría a categoría
                        </p>
                      </div>

                      {/* Interactive Filter Controls */}
                      <div className="flex flex-wrap items-center gap-1 bg-[#131C2E] p-1 rounded-lg border border-[#1E293B]">
                        {(
                          [
                            {
                              id: 'all',
                              label: `Todas (${report.leaderComparisonRows.length})`,
                            },
                            {
                              id: 'away',
                              label: `Domina ${report.away.abbr} (${leaderSummary.awayWins})`,
                            },
                            {
                              id: 'home',
                              label: `Domina ${report.home.abbr} (${leaderSummary.homeWins})`,
                            },
                            ...(leaderSummary.eliteRowsCount > 0
                              ? [
                                  {
                                    id: 'elite' as const,
                                    label: `★ Élite (${leaderSummary.eliteRowsCount})`,
                                  },
                                ]
                              : []),
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setLeaderFilter(f.id)}
                            className={`min-h-[30px] px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                              leaderFilter === f.id
                                ? 'bg-orange-500 text-slate-950 font-semibold'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Tactical Value-Add Strip: Category Scoreboard + Multi-Category Leaders + Elite Count */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
                      {/* Card 1: Category Duel Scoreboard */}
                      <div className="lg:col-span-5 bg-[#131C2E] border border-[#1E293B] rounded-lg p-2.5 sm:p-3 flex flex-col justify-between gap-2">
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span className="font-semibold text-slate-200 uppercase tracking-wide">
                            Pulso de Categorías Ganadas
                          </span>
                          {leaderSummary.ties > 0 && (
                            <span className="font-mono tabular-nums">
                              {leaderSummary.ties}{' '}
                              {leaderSummary.ties === 1 ? 'empate' : 'empates'}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <div className="inline-flex items-center gap-2">
                            <TeamLogo
                              abbr={report.away.abbr}
                              teamId={report.away.teamId}
                              size="sm"
                            />
                            <span className="font-mono text-xs font-semibold text-slate-300">
                              {report.away.abbr}
                            </span>
                            <span
                              className={`font-mono tabular-nums text-base sm:text-lg font-bold ${
                                leaderSummary.awayWins > leaderSummary.homeWins
                                  ? 'text-emerald-400'
                                  : 'text-slate-200'
                              }`}
                            >
                              {leaderSummary.awayWins}
                            </span>
                          </div>

                          <div className="flex-1">
                            {(() => {
                              const split = computeLeaderBarSplit(
                                leaderSummary.awayWins,
                                leaderSummary.homeWins
                              );
                              const catBetter: 'away' | 'home' | 'tie' =
                                leaderSummary.awayWins > leaderSummary.homeWins
                                  ? 'away'
                                  : leaderSummary.homeWins > leaderSummary.awayWins
                                  ? 'home'
                                  : 'tie';
                              return (
                                <MatchupPulseBar
                                  awayPct={split.awayPct}
                                  homePct={split.homePct}
                                  awayColor={matchupColors.awayColor}
                                  homeColor={matchupColors.homeColor}
                                  betterSide={catBetter}
                                  size="sm"
                                  title={`${report.away.abbr} ${leaderSummary.awayWins} cat. (${split.awayPct}%) vs ${report.home.abbr} ${leaderSummary.homeWins} cat. (${split.homePct}%) · Línea central: 50%`}
                                />
                              );
                            })()}
                          </div>

                          <div className="inline-flex items-center gap-2">
                            <span
                              className={`font-mono tabular-nums text-base sm:text-lg font-bold ${
                                leaderSummary.homeWins > leaderSummary.awayWins
                                  ? 'text-emerald-400'
                                  : 'text-slate-200'
                              }`}
                            >
                              {leaderSummary.homeWins}
                            </span>
                            <span className="font-mono text-xs font-semibold text-slate-300">
                              {report.home.abbr}
                            </span>
                            <TeamLogo
                              abbr={report.home.abbr}
                              teamId={report.home.teamId}
                              size="sm"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Card 2: Multi-Category Monopolizers ("Acaparadores de Categorías") */}
                      <div className="lg:col-span-7 bg-[#131C2E] border border-[#1E293B] rounded-lg p-2.5 sm:p-3 flex flex-col justify-between gap-2">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                          <span className="font-semibold text-slate-200 uppercase tracking-wide">
                            Acaparadores de Liderazgos por Plantilla
                          </span>
                          <span className="font-mono tabular-nums text-amber-300">
                            ★ Élite: {leaderSummary.awayEliteCount}{' '}
                            {report.away.abbr} · {leaderSummary.homeEliteCount}{' '}
                            {report.home.abbr}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {[
                            {
                              abbr: report.away.abbr,
                              collector: leaderSummary.topAwayCollector,
                            },
                            {
                              abbr: report.home.abbr,
                              collector: leaderSummary.topHomeCollector,
                            },
                          ].map(({ abbr, collector }) =>
                            collector ? (
                              <button
                                key={`col-${abbr}-${collector.playerId}`}
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onInspectEntity('player', collector.playerId);
                                }}
                                className="px-2.5 py-1.5 rounded border border-[#1E293B] bg-[#0B1120]/70 hover:border-orange-500/40 flex items-center justify-between gap-2 text-left transition-colors"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <PlayerAvatar
                                    playerId={collector.playerId}
                                    name={collector.name}
                                    teamAbbr={abbr}
                                    size="xs"
                                  />
                                  <div className="min-w-0">
                                    <p className="text-xs font-semibold text-slate-100 leading-snug">
                                      <span className="font-mono text-orange-300 mr-1">
                                        #{collector.jersey}
                                      </span>
                                      {collector.name || collector.shortName}
                                    </p>
                                    <p className="text-[10px] text-slate-400 truncate">
                                      {abbr} · {collector.categories.slice(0, 3).join(', ')}
                                    </p>
                                  </div>
                                </div>
                                <span className="font-mono tabular-nums text-xs font-bold text-orange-400 shrink-0">
                                  Líder en {collector.count} cat.
                                </span>
                              </button>
                            ) : null
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Full-Width Zero-Horizontal-Scroll 4-Column Duel Table (Stacked Stat + Average, Concentrated Height) */}
                    <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg overflow-hidden">
                      {/* Compact Mobile View (<md) */}
                      <div className="md:hidden divide-y divide-[#1E293B]">
                        {filteredLeaderRows.map(({ row, ordinal }, idx) => {
                          const prevGroup =
                            idx > 0
                              ? filteredLeaderRows[idx - 1].row.groupLabel
                              : null;
                          const showGroupDivider =
                            leaderFilter === 'all' &&
                            Boolean(row.groupLabel) &&
                            row.groupLabel !== prevGroup;

                          const awayWon = row.betterSide === 'away';
                          const homeWon = row.betterSide === 'home';
                          const split = computeLeaderBarSplit(
                            row.awayValue,
                            row.homeValue,
                            row.lowerIsBetter
                          );

                          const awayFullName =
                            row.awayPlayerName ||
                            row.awayShortName ||
                            row.awayFormatted
                              .replace(/^#\d+\s*/, '')
                              .replace(/\s*\(.*\)$/, '');
                          const homeFullName =
                            row.homePlayerName ||
                            row.homeShortName ||
                            row.homeFormatted
                              .replace(/^#\d+\s*/, '')
                              .replace(/\s*\(.*\)$/, '');
                          const awayStatText =
                            row.awayStatDisplay ||
                            (row.awayFormatted.match(/\(([^)]+)\)/)?.[1] ??
                              `${row.awayValue}`);
                          const homeStatText =
                            row.homeStatDisplay ||
                            (row.homeFormatted.match(/\(([^)]+)\)/)?.[1] ??
                              `${row.homeValue}`);

                          return (
                            <Fragment key={`mob-${row.categoryKey}`}>
                              {showGroupDivider && (
                                <div className="bg-[#0B1120]/85 px-3 py-1.5 text-[10px] font-bold tracking-wider uppercase text-orange-400">
                                  {row.groupLabel}
                                </div>
                              )}
                              <div className="px-3 py-2.5 space-y-2">
                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                  <span className="inline-flex items-center gap-1.5 min-w-0">
                                    <span className="font-mono tabular-nums text-[10px] text-slate-500 shrink-0">
                                      {String(ordinal).padStart(2, '0')}
                                    </span>
                                    <span className="font-semibold text-slate-100 leading-snug">
                                      {row.categoryLabel}
                                    </span>
                                    {row.helpKey && (
                                      <MetricInfoTooltip
                                        helpKey={row.helpKey}
                                        align="left"
                                        iconClassName="w-3 h-3 shrink-0"
                                      />
                                    )}
                                  </span>
                                  <span
                                    className={`font-mono tabular-nums text-[10px] shrink-0 ${
                                      row.betterSide === 'tie'
                                        ? 'text-slate-400'
                                        : 'font-semibold text-orange-300'
                                    }`}
                                  >
                                    {row.diffDisplay || 'Igualado'}
                                  </span>
                                </div>

                                <div className="flex flex-col gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onClose();
                                      onInspectEntity('player', row.awayPlayerId);
                                    }}
                                    className={`w-full min-h-[44px] px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2.5 text-left transition-colors ${
                                      awayWon
                                        ? 'border-orange-500/35 bg-orange-500/[0.08]'
                                        : 'border-[#1E293B] bg-[#0B1120]/55'
                                    }`}
                                  >
                                    <span className="inline-flex items-center gap-2 min-w-0 flex-1">
                                      <PlayerAvatar
                                        playerId={row.awayPlayerId}
                                        name={awayFullName}
                                        teamAbbr={report.away.abbr}
                                        size="xs"
                                      />
                                      <span className="min-w-0 flex-1">
                                        <span className="flex items-baseline gap-1.5 flex-wrap">
                                          <span className="font-mono text-[10px] font-semibold text-slate-400 shrink-0">
                                            {report.away.abbr}
                                          </span>
                                          <span
                                            className={`text-xs leading-snug break-words ${
                                              awayWon
                                                ? 'font-bold text-slate-100'
                                                : 'font-medium text-slate-200'
                                            }`}
                                          >
                                            {awayFullName}
                                          </span>
                                        </span>
                                      </span>
                                    </span>
                                    <span className="flex flex-col items-end leading-none shrink-0">
                                      <span
                                        className={`font-mono tabular-nums text-xs ${
                                          awayWon
                                            ? 'font-bold text-emerald-400'
                                            : 'font-medium text-slate-200'
                                        }`}
                                      >
                                        {row.awayIsElite ? '★ ' : ''}
                                        {awayStatText}
                                      </span>
                                      {row.awayDeltaDisplay && (
                                        <span
                                          className={`mt-1 font-mono tabular-nums text-[10px] ${
                                            row.awayDeltaTone === 'positive'
                                              ? 'text-emerald-400/90'
                                              : row.awayDeltaTone === 'negative'
                                              ? 'text-rose-400/90'
                                              : 'text-slate-400'
                                          }`}
                                        >
                                          {row.awayDeltaDisplay}
                                        </span>
                                      )}
                                    </span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      onClose();
                                      onInspectEntity('player', row.homePlayerId);
                                    }}
                                    className={`w-full min-h-[44px] px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2.5 text-left transition-colors ${
                                      homeWon
                                        ? 'border-orange-500/35 bg-orange-500/[0.08]'
                                        : 'border-[#1E293B] bg-[#0B1120]/55'
                                    }`}
                                  >
                                    <span className="inline-flex items-center gap-2 min-w-0 flex-1">
                                      <PlayerAvatar
                                        playerId={row.homePlayerId}
                                        name={homeFullName}
                                        teamAbbr={report.home.abbr}
                                        size="xs"
                                      />
                                      <span className="min-w-0 flex-1">
                                        <span className="flex items-baseline gap-1.5 flex-wrap">
                                          <span className="font-mono text-[10px] font-semibold text-slate-400 shrink-0">
                                            {report.home.abbr}
                                          </span>
                                          <span
                                            className={`text-xs leading-snug break-words ${
                                              homeWon
                                                ? 'font-bold text-slate-100'
                                                : 'font-medium text-slate-200'
                                            }`}
                                          >
                                            {homeFullName}
                                          </span>
                                        </span>
                                      </span>
                                    </span>
                                    <span className="flex flex-col items-end leading-none shrink-0">
                                      <span
                                        className={`font-mono tabular-nums text-xs ${
                                          homeWon
                                            ? 'font-bold text-emerald-400'
                                            : 'font-medium text-slate-200'
                                        }`}
                                      >
                                        {row.homeIsElite ? '★ ' : ''}
                                        {homeStatText}
                                      </span>
                                      {row.homeDeltaDisplay && (
                                        <span
                                          className={`mt-1 font-mono tabular-nums text-[10px] ${
                                            row.homeDeltaTone === 'positive'
                                              ? 'text-emerald-400/90'
                                              : row.homeDeltaTone === 'negative'
                                              ? 'text-rose-400/90'
                                              : 'text-slate-400'
                                          }`}
                                        >
                                          {row.homeDeltaDisplay}
                                        </span>
                                      )}
                                    </span>
                                  </button>
                                </div>

                                {statsViewStyle !== 'table_clean' && (
                                  <MatchupPulseBar
                                    awayPct={split.awayPct}
                                    homePct={split.homePct}
                                    awayColor={matchupColors.awayColor}
                                    homeColor={matchupColors.homeColor}
                                    betterSide={row.betterSide}
                                    size="xs"
                                    title={`${report.away.abbr} ${awayStatText} (${split.awayPct}%) vs ${report.home.abbr} ${homeStatText} (${split.homePct}%) · Línea central: 50%`}
                                  />
                                )}
                              </div>
                            </Fragment>
                          );
                        })}
                      </div>

                      {/* Desktop & Tablet Full-Width Table (md+) */}
                      <div className="hidden md:block overflow-auto max-h-[62vh]">
                        <table className="w-full table-fixed text-left border-collapse text-xs">
                          <colgroup>
                            <col className="w-[22%]" />
                            <col className="w-[32.5%]" />
                            <col className="w-[13%]" />
                            <col className="w-[32.5%]" />
                          </colgroup>
                          <thead className={STICKY_THEAD_CLASS}>
                            <tr className="border-b border-[#1E293B] text-[11px] text-slate-400">
                              <SortableTh
                                label="Categoría"
                                align="left"
                                compact
                                active={leaderSortKey === 'category'}
                                asc={leaderSortAsc}
                                onSort={() => toggleLeaderSort('category')}
                                className="py-1.5 pl-3 pr-2"
                              />
                              <SortableTh
                                label={
                                  <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                                    <TeamLogo
                                      abbr={report.away.abbr}
                                      teamId={report.away.teamId}
                                      size="xs"
                                    />
                                    <span className="truncate">
                                      Líder {report.away.abbr}
                                    </span>
                                    <span className="hidden xl:inline text-[10px] font-normal text-slate-400">
                                      (Visitante)
                                    </span>
                                  </span>
                                }
                                align="left"
                                compact
                                active={leaderSortKey === 'away'}
                                asc={leaderSortAsc}
                                onSort={() => toggleLeaderSort('away')}
                                className="py-1.5 px-2.5"
                              />
                              <SortableTh
                                label="Ventaja (Δ)"
                                helpKey="comparisonPulse"
                                align="center"
                                compact
                                active={leaderSortKey === 'diff'}
                                asc={leaderSortAsc}
                                onSort={() => toggleLeaderSort('diff')}
                                className="py-1.5 px-2"
                              />
                              <SortableTh
                                label={
                                  <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                                    <TeamLogo
                                      abbr={report.home.abbr}
                                      teamId={report.home.teamId}
                                      size="xs"
                                    />
                                    <span className="truncate">
                                      Líder {report.home.abbr}
                                    </span>
                                    <span className="hidden xl:inline text-[10px] font-normal text-slate-400">
                                      (Local)
                                    </span>
                                  </span>
                                }
                                align="left"
                                compact
                                active={leaderSortKey === 'home'}
                                asc={leaderSortAsc}
                                onSort={() => toggleLeaderSort('home')}
                                className="py-1.5 pl-2.5 pr-3"
                              />
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#1E293B]">
                            {filteredLeaderRows.map(({ row, ordinal }, idx) => {
                              const prevGroup =
                                idx > 0
                                  ? filteredLeaderRows[idx - 1].row.groupLabel
                                  : null;
                              const showGroupDivider =
                                leaderSortKey === null &&
                                leaderFilter === 'all' &&
                                Boolean(row.groupLabel) &&
                                row.groupLabel !== prevGroup;

                            const awayWon = row.betterSide === 'away';
                            const homeWon = row.betterSide === 'home';
                            const split = computeLeaderBarSplit(
                              row.awayValue,
                              row.homeValue,
                              row.lowerIsBetter
                            );

                            const awayNameDisplay =
                              row.awayPlayerName ||
                              row.awayShortName ||
                              row.awayFormatted
                                .replace(/^#\d+\s*/, '')
                                .replace(/\s*\(.*\)$/, '');
                            const homeNameDisplay =
                              row.homePlayerName ||
                              row.homeShortName ||
                              row.homeFormatted
                                .replace(/^#\d+\s*/, '')
                                .replace(/\s*\(.*\)$/, '');
                            const awayStatText =
                              row.awayStatDisplay ||
                              (row.awayFormatted.match(/\(([^)]+)\)/)?.[1] ??
                                `${row.awayValue}`);
                            const homeStatText =
                              row.homeStatDisplay ||
                              (row.homeFormatted.match(/\(([^)]+)\)/)?.[1] ??
                                `${row.homeValue}`);

                            return (
                              <Fragment key={row.categoryKey}>
                                {showGroupDivider && (
                                  <tr className="bg-[#0B1120]/85 border-y border-[#1E293B]">
                                    <td
                                      colSpan={4}
                                      className="py-1 px-3 text-[10px] font-bold tracking-wider uppercase text-orange-400"
                                    >
                                      {row.groupLabel}
                                    </td>
                                  </tr>
                                )}

                                <tr className="hover:bg-[#182338]/55 transition-colors">
                                  {/* Col 1: Ordinal + Category Label */}
                                  <td className="py-1 pl-3 pr-2 text-slate-200">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="font-mono tabular-nums text-[10px] text-slate-500 w-3.5 shrink-0">
                                        {String(ordinal).padStart(2, '0')}
                                      </span>
                                      <span
                                        className="font-medium text-slate-100 truncate"
                                        title={row.categoryLabel}
                                      >
                                        {row.categoryLabel}
                                      </span>
                                      {row.helpKey && (
                                        <MetricInfoTooltip
                                          helpKey={row.helpKey}
                                          align="left"
                                          iconClassName="w-3 h-3 shrink-0"
                                        />
                                      )}
                                    </div>
                                  </td>

                                  {/* Col 2: Away Individual Leader (Stacked Stat + Personal Average Delta) */}
                                  <td
                                    className={`py-1 px-2.5 transition-colors ${
                                      awayWon ? 'bg-orange-500/[0.07]' : ''
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2 min-w-0">
                                      <div className="flex items-center gap-1 min-w-0">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            onClose();
                                            onInspectEntity(
                                              'player',
                                              row.awayPlayerId
                                            );
                                          }}
                                          title={row.awayPlayerName || awayNameDisplay}
                                          className="inline-flex items-center gap-1.5 min-w-0 text-left hover:text-orange-300 transition-colors"
                                        >
                                          <PlayerAvatar
                                            playerId={row.awayPlayerId}
                                            name={
                                              row.awayPlayerName || awayNameDisplay
                                            }
                                            teamAbbr={report.away.abbr}
                                            size="xs"
                                          />
                                          <span className="font-mono tabular-nums text-[10px] text-slate-400 shrink-0">
                                            #{row.awayJersey || '0'}
                                          </span>
                                          <span
                                            className={`truncate ${
                                              awayWon
                                                ? 'font-bold text-slate-100'
                                                : 'font-medium text-slate-300'
                                            }`}
                                          >
                                            {awayNameDisplay}
                                          </span>
                                        </button>
                                      </div>

                                      <div className="flex flex-col items-end justify-center leading-none shrink-0">
                                        <div className="inline-flex items-center gap-1 leading-none">
                                          {row.awayIsElite && (
                                            <span
                                              title="Marca de nivel Élite NBA en este partido"
                                              className="text-[10px] font-semibold text-amber-300"
                                            >
                                              ★<span className="hidden xl:inline ml-0.5">Élite</span>
                                            </span>
                                          )}
                                          <span
                                            className={`font-mono tabular-nums text-xs leading-none ${
                                              awayWon
                                                ? 'font-bold text-emerald-400'
                                                : 'font-medium text-slate-200'
                                            }`}
                                          >
                                            {awayStatText}
                                          </span>
                                        </div>
                                        {row.awayDeltaDisplay && (
                                          <span
                                            title={
                                              row.awayAvg !== undefined
                                                ? `Media personal en temporada: ${row.awayAvg.toFixed(1)}`
                                                : undefined
                                            }
                                            className={`mt-0.5 font-mono tabular-nums text-[10px] leading-none ${
                                              row.awayDeltaTone === 'positive'
                                                ? 'text-emerald-400/90 font-medium'
                                                : row.awayDeltaTone === 'negative'
                                                ? 'text-rose-400/90'
                                                : 'text-slate-400'
                                            }`}
                                          >
                                            {row.awayDeltaDisplay}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </td>

                                  {/* Col 3: Compact Visual Duel Bar + Advantage Delta */}
                                  <td className="py-1 px-2 text-center align-middle">
                                    <div className="flex flex-col items-center justify-center gap-1 w-full">
                                      {statsViewStyle !== 'table_clean' && (
                                        <MatchupPulseBar
                                          awayPct={split.awayPct}
                                          homePct={split.homePct}
                                          awayColor={matchupColors.awayColor}
                                          homeColor={matchupColors.homeColor}
                                          betterSide={row.betterSide}
                                          size="xs"
                                          className="max-w-[84px]"
                                          title={`${report.away.abbr} ${awayStatText} (${split.awayPct}%) vs ${report.home.abbr} ${homeStatText} (${split.homePct}%) · Línea central: 50%`}
                                        />
                                      )}
                                      <span
                                        className={`font-mono tabular-nums text-[10px] leading-tight truncate max-w-full ${
                                          row.betterSide === 'tie'
                                            ? 'text-slate-400'
                                            : 'font-semibold text-orange-300'
                                        }`}
                                        title={row.diffDisplay || 'Igualado'}
                                      >
                                        {row.diffDisplay || 'Igualado'}
                                      </span>
                                    </div>
                                  </td>

                                  {/* Col 4: Home Individual Leader (Stacked Stat + Personal Average Delta) */}
                                  <td
                                    className={`py-1 pl-2.5 pr-3 transition-colors ${
                                      homeWon ? 'bg-orange-500/[0.07]' : ''
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2 min-w-0">
                                      <div className="flex items-center gap-1 min-w-0">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            onClose();
                                            onInspectEntity(
                                              'player',
                                              row.homePlayerId
                                            );
                                          }}
                                          title={row.homePlayerName || homeNameDisplay}
                                          className="inline-flex items-center gap-1.5 min-w-0 text-left hover:text-orange-300 transition-colors"
                                        >
                                          <PlayerAvatar
                                            playerId={row.homePlayerId}
                                            name={
                                              row.homePlayerName || homeNameDisplay
                                            }
                                            teamAbbr={report.home.abbr}
                                            size="xs"
                                          />
                                          <span className="font-mono tabular-nums text-[10px] text-slate-400 shrink-0">
                                            #{row.homeJersey || '0'}
                                          </span>
                                          <span
                                            className={`truncate ${
                                              homeWon
                                                ? 'font-bold text-slate-100'
                                                : 'font-medium text-slate-300'
                                            }`}
                                          >
                                            {homeNameDisplay}
                                          </span>
                                        </button>
                                      </div>

                                      <div className="flex flex-col items-end justify-center leading-none shrink-0">
                                        <div className="inline-flex items-center gap-1 leading-none">
                                          {row.homeIsElite && (
                                            <span
                                              title="Marca de nivel Élite NBA en este partido"
                                              className="text-[10px] font-semibold text-amber-300"
                                            >
                                              ★<span className="hidden xl:inline ml-0.5">Élite</span>
                                            </span>
                                          )}
                                          <span
                                            className={`font-mono tabular-nums text-xs leading-none ${
                                              homeWon
                                                ? 'font-bold text-emerald-400'
                                                : 'font-medium text-slate-200'
                                            }`}
                                          >
                                            {homeStatText}
                                          </span>
                                        </div>
                                        {row.homeDeltaDisplay && (
                                          <span
                                            title={
                                              row.homeAvg !== undefined
                                                ? `Media personal en temporada: ${row.homeAvg.toFixed(1)}`
                                                : undefined
                                            }
                                            className={`mt-0.5 font-mono tabular-nums text-[10px] leading-none ${
                                              row.homeDeltaTone === 'positive'
                                                ? 'text-emerald-400/90 font-medium'
                                                : row.homeDeltaTone === 'negative'
                                                ? 'text-rose-400/90'
                                                : 'text-slate-400'
                                            }`}
                                          >
                                            {row.homeDeltaDisplay}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              </Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                      </div>
                    </div>
                  </section>

                  {/* Contexto táctico de temporada: Cruce de Playtypes (11 acciones Synergy) */}
                  {(() => {
                    const awayAbbr = String(report.awayTeam?.abbreviation || '').toUpperCase();
                    const homeAbbr = String(report.homeTeam?.abbreviation || '').toUpperCase();
                    const awayTeamObj = teams.find(
                      (t) => String(t.abbreviation || '').toUpperCase() === awayAbbr
                    );
                    const homeTeamObj = teams.find(
                      (t) => String(t.abbreviation || '').toUpperCase() === homeAbbr
                    );
                    if (!awayTeamObj || !homeTeamObj) return null;
                    return (
                      <PlaytypeMatchupPanel
                        awayTeam={awayTeamObj}
                        homeTeam={homeTeamObj}
                        allTeams={teams}
                        allPlayers={players}
                        title="Cruce de Playtypes de Temporada (11 acciones Synergy)"
                        collapsible
                        defaultOpen={false}
                        onInspectTeam={(teamId) => {
                          onClose();
                          onInspectEntity('team', teamId);
                        }}
                      />
                    );
                  })()}
                </div>
  );
}
