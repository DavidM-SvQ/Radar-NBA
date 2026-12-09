import { Fragment, useEffect, useState } from 'react';
import type {
  GameBoxScorePlayerLine,
  GameOfficialReportData,
  GameReportTeamSide,
  PlayerSeasonHighEntry,
} from '../../types/nba';
import { hexToRgba } from '../../utils/teamLogos';
import { STICKY_THEAD_CLASS, sortRows } from '../../utils/tableSort';
import { MetricInfoTooltip, SortableTh } from '../MetricUiHelpers';
import { PlayerAvatar, TeamLogo } from '../NbaVisuals';
import {
  formatAbsenceDetailNote,
  getAbsenceStatusMeta,
  resolveBoxscorePlayerSortValue,
  type HoveredSeasonHighTooltip,
  type MatchupColors,
} from './scoutingHelpers';
import { StickyTableScrollContainer } from '../StickyTableScrollContainer';
import { useHoverPreview } from '../../context/HoverPreviewContext';

export interface ScoutingBoxscoreTabProps {
  eventId: string;
  report: GameOfficialReportData;
  matchupColors: MatchupColors;
  onClose: () => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
}

export default function ScoutingBoxscoreTab({
  eventId,
  report,
  matchupColors,
  onClose,
  onInspectEntity,
}: ScoutingBoxscoreTabProps) {
  const { showPreview, hidePreview } = useHoverPreview();
  const [boxTeamFilter, setBoxTeamFilter] = useState<'both' | 'away' | 'home'>('both');
  const [boxscoreColsMode, setBoxscoreColsMode] = useState<'basic' | 'all'>(() => {
    try {
      const saved = localStorage.getItem('radar_nba_boxscore_mode');
      return (saved as 'basic' | 'all') || 'basic';
    } catch {
      return 'basic';
    }
  });
  const [hoveredSeasonHigh, setHoveredSeasonHigh] =
    useState<HoveredSeasonHighTooltip | null>(null);
  const [boxSorts, setBoxSorts] = useState<
    Record<'away' | 'home', { key: string | null; asc: boolean }>
  >({
    away: { key: null, asc: false },
    home: { key: null, asc: false },
  });

  const handleSetBoxscoreColsMode = (mode: 'basic' | 'all') => {
    setBoxscoreColsMode(mode);
    try {
      localStorage.setItem('radar_nba_boxscore_mode', mode);
    } catch {
      // ignore
    }
  };

  const toggleBoxSort = (sideKey: 'away' | 'home', colKey: string) => {
    setBoxSorts((prev) => {
      const curr = prev[sideKey];
      if (curr.key === colKey) {
        return { ...prev, [sideKey]: { key: colKey, asc: !curr.asc } };
      }
      return {
        ...prev,
        [sideKey]: {
          key: colKey,
          asc: colKey === 'name' || colKey === 'tov' || colKey === 'pf',
        },
      };
    });
  };

  useEffect(() => {
    setBoxTeamFilter('both');
    setBoxSorts({
      away: { key: null, asc: false },
      home: { key: null, asc: false },
    });
    setHoveredSeasonHigh(null);
  }, [eventId]);

  const renderTeamBoxscoreTable = (side: GameReportTeamSide, roleLabel: string) => {
    const isAwaySide = report ? side.abbr === report.away.abbr : roleLabel === 'Visitante';
    const sideKey: 'away' | 'home' = isAwaySide ? 'away' : 'home';
    const sideSort = boxSorts[sideKey];
    const sideColor = isAwaySide
      ? matchupColors.awayColor
      : matchupColors.homeColor;
    const leaderCellBg = hexToRgba(sideColor, 0.24);
    const leaderCellBorder = hexToRgba(sideColor, 0.48);

    const allSidePlayers = [...side.starters, ...side.bench];
    const sortedSidePlayers = sideSort.key
      ? sortRows(
          allSidePlayers,
          (pl) => resolveBoxscorePlayerSortValue(pl, sideSort.key!),
          sideSort.asc
        )
      : null;

    // Precompute team-leading maximum value in EVERY column (including TO and PF per user choice)
    const computeMaxForCol = (
      getter: (pl: GameBoxScorePlayerLine) => number,
      opts?: {
        eligible?: (pl: GameBoxScorePlayerLine) => boolean;
        allowZeroOrNegative?: boolean;
      }
    ): number | null => {
      const pool = opts?.eligible
        ? allSidePlayers.filter(opts.eligible)
        : allSidePlayers;
      if (pool.length === 0) return null;
      let maxVal = -Infinity;
      for (const pl of pool) {
        const v = getter(pl);
        if (v > maxVal) maxVal = v;
      }
      if (!Number.isFinite(maxVal)) return null;
      if (!opts?.allowZeroOrNegative && maxVal <= 0) return null;
      return maxVal;
    };

    const teamMaxMap: Record<string, number | null> = {
      min: computeMaxForCol((x) => x.minutes),
      pts: computeMaxForCol((x) => x.points),
      fgm: computeMaxForCol((x) => x.fgm),
      fga: computeMaxForCol((x) => x.fga),
      fgPct: computeMaxForCol((x) => x.fgPct, { eligible: (x) => x.fga > 0 }),
      fg3m: computeMaxForCol((x) => x.fg3m),
      fg3a: computeMaxForCol((x) => x.fg3a),
      fg3Pct: computeMaxForCol((x) => x.fg3Pct, { eligible: (x) => x.fg3a > 0 }),
      ftm: computeMaxForCol((x) => x.ftm),
      fta: computeMaxForCol((x) => x.fta),
      ftPct: computeMaxForCol((x) => x.ftPct, { eligible: (x) => x.fta > 0 }),
      oreb: computeMaxForCol((x) => x.oreb),
      dreb: computeMaxForCol((x) => x.dreb),
      reb: computeMaxForCol((x) => x.rebounds),
      ast: computeMaxForCol((x) => x.assists),
      stl: computeMaxForCol((x) => x.steals),
      blk: computeMaxForCol((x) => x.blocks),
      tov: computeMaxForCol((x) => x.turnovers),
      pf: computeMaxForCol((x) => x.fouls),
      plusMinus: computeMaxForCol((x) => x.plusMinus, {
        allowZeroOrNegative: true,
      }),
      gameScore: computeMaxForCol((x) => x.gameScore, {
        allowZeroOrNegative: true,
      }),
      tsPct: computeMaxForCol((x) => x.tsPct, {
        eligible: (x) => x.fga + x.fta > 0,
      }),
      usgEst: computeMaxForCol((x) => x.usgEst || 0),
    };

    const formatPrevBestText = (
      colKey: string,
      prevBest: number | null
    ): string | null => {
      if (prevBest === null || !Number.isFinite(prevBest)) return null;
      if (colKey === 'min') {
        const mins = Math.floor(prevBest);
        const secs = Math.min(59, Math.round((prevBest - mins) * 60));
        return `${mins}:${String(secs).padStart(2, '0')} min`;
      }
      if (
        colKey === 'fgPct' ||
        colKey === 'fg3Pct' ||
        colKey === 'ftPct'
      ) {
        return `${prevBest.toFixed(0)}%`;
      }
      if (colKey === 'tsPct' || colKey === 'usgEst') {
        return `${prevBest.toFixed(1)}%`;
      }
      if (colKey === 'gameScore') {
        return prevBest.toFixed(1);
      }
      if (colKey === 'plusMinus') {
        const rounded = Math.round(prevBest);
        return rounded > 0 ? `+${rounded}` : `${rounded}`;
      }
      return `${Math.round(prevBest)}`;
    };

    const openSeasonHighPopover = (
      el: HTMLElement,
      pl: GameBoxScorePlayerLine,
      colKey: string,
      colLabel: string,
      displayVal: string,
      sh: PlayerSeasonHighEntry
    ) => {
      const rect = el.getBoundingClientRect();
      const clampedCenter = Math.max(
        136,
        Math.min(window.innerWidth - 136, rect.left + rect.width / 2)
      );
      const showBelow = rect.top < 110;
      setHoveredSeasonHigh({
        left: clampedCenter,
        top: showBelow ? rect.bottom + 8 : rect.top - 8,
        showBelow,
        playerName: pl.name,
        teamAbbr: side.abbr,
        colLabel,
        displayValue: displayVal,
        mode: sh.mode,
        prevBestText: formatPrevBestText(colKey, sh.prevBest),
        gamesPlayed: sh.gamesPlayed,
        seasonLabel: report?.seasonLabel || 'Temporada',
      });
    };

    const renderBoxscoreStatCell = (params: {
      pl: GameBoxScorePlayerLine;
      colKey: string;
      colLabel: string;
      rawVal: number;
      displayVal: string;
      defaultTextClass: string;
      eligibleForMax?: boolean;
      eps?: number;
    }) => {
      const {
        pl,
        colKey,
        colLabel,
        rawVal,
        displayVal,
        defaultTextClass,
        eligibleForMax = true,
        eps = 0.04,
      } = params;

      const colMax = teamMaxMap[colKey];
      const isTeamLeader =
        eligibleForMax &&
        colMax !== null &&
        Math.abs(rawVal - colMax) <= eps;

      const sh = pl.seasonHighs?.[colKey];
      const isSeasonHigh = Boolean(sh);

      const textColorClass = isSeasonHigh
        ? 'text-[#FDE047] font-extrabold drop-shadow-[0_1px_1px_rgba(0,0,0,0.85)]'
        : isTeamLeader
        ? colKey === 'plusMinus' && rawVal < 0
          ? 'text-rose-200 font-bold'
          : 'text-white font-bold'
        : defaultTextClass;

      const prevStr = sh ? formatPrevBestText(colKey, sh.prevBest) : null;
      const nativeTitle = sh
        ? sh.mode === 'sole'
          ? `Tope de temporada (${report?.seasonLabel || ''}) de ${pl.name}: ${displayVal} en ${colLabel}${
              prevStr ? ` · Supera su anterior mejor marca (${prevStr})` : ''
            } en ${sh.gamesPlayed} PJ`
          : `Tope de temporada igualado (${report?.seasonLabel || ''}) de ${pl.name}: ${displayVal} en ${colLabel} (${sh.gamesPlayed} PJ)`
        : isTeamLeader
        ? `Líder de ${side.abbr} en ${colLabel}: ${displayVal}`
        : undefined;

      return (
        <td
          title={nativeTitle}
          onMouseEnter={
            sh
              ? (e) =>
                  openSeasonHighPopover(
                    e.currentTarget,
                    pl,
                    colKey,
                    colLabel,
                    displayVal,
                    sh
                  )
              : undefined
          }
          onMouseLeave={sh ? () => setHoveredSeasonHigh(null) : undefined}
          style={
            isTeamLeader
              ? {
                  backgroundColor: leaderCellBg,
                  boxShadow: `inset 0 0 0 1px ${leaderCellBorder}`,
                }
              : undefined
          }
          className={`py-1 px-1.5 text-center font-mono tabular-nums text-xs whitespace-nowrap transition-colors ${textColorClass}`}
        >
          {displayVal}
        </td>
      );
    };

    const renderPlayerRow = (p: GameBoxScorePlayerLine) => (
      <tr
        key={p.playerId}
        onClick={() => {
          setHoveredSeasonHigh(null);
          onClose();
          onInspectEntity('player', p.playerId);
        }}
        className="hover:bg-[#182338] cursor-pointer transition-colors"
      >
        <td
          className="py-2 pl-3 pr-2 whitespace-nowrap sticky-col-first"
          onMouseEnter={(e) =>
            showPreview(
              {
                type: 'player',
                id: p.playerId,
                name: p.name,
                abbr: side.abbr,
              },
              e.currentTarget
            )
          }
          onMouseLeave={hidePreview}
        >
          <div className="flex items-center gap-2">
            <PlayerAvatar
              playerId={p.playerId}
              name={p.name}
              teamAbbr={side.abbr}
              size="xs"
            />
            <span className="font-mono tabular-nums text-[11px] text-slate-400 w-6 shrink-0">
              #{p.jersey}
            </span>
            <span className="font-medium text-slate-100 text-xs sm:text-sm">
              {p.name}
            </span>
            <span className="text-[11px] text-slate-500 font-mono">
              {p.position}
            </span>
            {p.isSpanish && (
              <span className="text-[10px] font-semibold text-amber-300">
                ESP
              </span>
            )}
          </div>
        </td>
        {/* Fixed 21 columns in exact order: MIN PTOS FGM FGA FG% 3PM 3PA 3P% FTM FTA FT% OREB DREB REB AST STL BLK TO PF +/- GmSc */}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'min',
          colLabel: 'Minutos (MIN)',
          rawVal: p.minutes,
          displayVal: p.minutesFormatted,
          defaultTextClass: 'text-slate-300',
          eps: 0.08,
        })}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'pts',
          colLabel: 'Puntos (PTOS)',
          rawVal: p.points,
          displayVal: `${p.points}`,
          defaultTextClass: 'font-bold text-slate-100',
        })}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'fgm',
          colLabel: 'Tiros de campo anotados (FGM)',
          rawVal: p.fgm,
          displayVal: `${p.fgm}`,
          defaultTextClass: 'text-slate-300',
        })}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'fga',
          colLabel: 'Tiros de campo intentados (FGA)',
          rawVal: p.fga,
          displayVal: `${p.fga}`,
          defaultTextClass: 'text-slate-300',
        })}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'fgPct',
          colLabel: '% Tiros de campo (FG%)',
          rawVal: p.fgPct,
          displayVal: `${p.fgPct.toFixed(0)}%`,
          defaultTextClass: 'text-slate-300',
          eligibleForMax: p.fga > 0,
          eps: 0.12,
        })}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'fg3m',
          colLabel: 'Triples anotados (3PM)',
          rawVal: p.fg3m,
          displayVal: `${p.fg3m}`,
          defaultTextClass: 'text-slate-300',
        })}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'fg3a',
          colLabel: 'Triples intentados (3PA)',
          rawVal: p.fg3a,
          displayVal: `${p.fg3a}`,
          defaultTextClass: 'text-slate-300',
        })}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'fg3Pct',
          colLabel: '% Triples (3P%)',
          rawVal: p.fg3Pct,
          displayVal: `${p.fg3Pct.toFixed(0)}%`,
          defaultTextClass: 'text-slate-300',
          eligibleForMax: p.fg3a > 0,
          eps: 0.12,
        })}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'ftm',
          colLabel: 'Tiros libres anotados (FTM)',
          rawVal: p.ftm,
          displayVal: `${p.ftm}`,
          defaultTextClass: 'text-slate-300',
        })}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'fta',
          colLabel: 'Tiros libres intentados (FTA)',
          rawVal: p.fta,
          displayVal: `${p.fta}`,
          defaultTextClass: 'text-slate-300',
        })}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'ftPct',
          colLabel: '% Tiros libres (FT%)',
          rawVal: p.ftPct,
          displayVal: `${p.ftPct.toFixed(0)}%`,
          defaultTextClass: 'text-slate-300',
          eligibleForMax: p.fta > 0,
          eps: 0.12,
        })}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'oreb',
          colLabel: 'Rebotes ofensivos (OREB)',
          rawVal: p.oreb,
          displayVal: `${p.oreb}`,
          defaultTextClass: 'text-slate-300',
        })}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'dreb',
          colLabel: 'Rebotes defensivos (DREB)',
          rawVal: p.dreb,
          displayVal: `${p.dreb}`,
          defaultTextClass: 'text-slate-300',
        })}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'reb',
          colLabel: 'Rebotes totales (REB)',
          rawVal: p.rebounds,
          displayVal: `${p.rebounds}`,
          defaultTextClass: 'font-semibold text-slate-100',
        })}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'ast',
          colLabel: 'Asistencias (AST)',
          rawVal: p.assists,
          displayVal: `${p.assists}`,
          defaultTextClass: 'text-slate-200',
        })}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'stl',
          colLabel: 'Robos (STL)',
          rawVal: p.steals,
          displayVal: `${p.steals}`,
          defaultTextClass: 'text-slate-300',
        })}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'blk',
          colLabel: 'Tapones (BLK)',
          rawVal: p.blocks,
          displayVal: `${p.blocks}`,
          defaultTextClass: 'text-slate-300',
        })}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'tov',
          colLabel: 'Pérdidas (TO)',
          rawVal: p.turnovers,
          displayVal: `${p.turnovers}`,
          defaultTextClass: 'text-slate-400',
        })}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'pf',
          colLabel: 'Faltas personales (PF)',
          rawVal: p.fouls,
          displayVal: `${p.fouls}`,
          defaultTextClass: 'text-slate-400',
        })}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'plusMinus',
          colLabel: 'Más/Menos (+/-)',
          rawVal: p.plusMinus,
          displayVal: p.plusMinus > 0 ? `+${p.plusMinus}` : `${p.plusMinus}`,
          defaultTextClass:
            p.plusMinus > 0
              ? 'font-semibold text-emerald-400'
              : p.plusMinus < 0
              ? 'font-semibold text-rose-400'
              : 'font-semibold text-slate-400',
        })}
        {renderBoxscoreStatCell({
          pl: p,
          colKey: 'gameScore',
          colLabel: 'Valoración Hollinger (GmSc)',
          rawVal: p.gameScore,
          displayVal: p.gameScore.toFixed(1),
          defaultTextClass: 'font-semibold text-slate-200',
          eps: 0.08,
        })}
        {boxscoreColsMode === 'all' && (
          <>
            {renderBoxscoreStatCell({
              pl: p,
              colKey: 'tsPct',
              colLabel: 'Acierto real (TS%)',
              rawVal: p.tsPct,
              displayVal: `${p.tsPct.toFixed(1)}%`,
              defaultTextClass: 'text-slate-300',
              eligibleForMax: p.fga + p.fta > 0,
              eps: 0.12,
            })}
            {renderBoxscoreStatCell({
              pl: p,
              colKey: 'usgEst',
              colLabel: 'Uso ofensivo (USG%)',
              rawVal: p.usgEst || 0,
              displayVal: `${(p.usgEst || 0).toFixed(1)}%`,
              defaultTextClass: 'text-slate-300',
              eps: 0.12,
            })}
          </>
        )}
      </tr>
    );

    const t = side.totals;
    const colCount = boxscoreColsMode === 'all' ? 24 : 22;

    return (
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1E293B] bg-[#0F172A]/80 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-sm shrink-0 ring-1 ring-white/20"
              style={{ backgroundColor: sideColor }}
            />
            <TeamLogo
              abbr={side.abbr}
              teamId={side.teamId}
              size="sm"
              framed
            />
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span
                className={`font-mono text-xs font-bold ${
                  side.isWinner ? 'text-orange-400' : 'text-slate-400'
                }`}
              >
                {side.abbr}
              </span>
              <h4 className="text-sm font-semibold text-slate-100">
                {side.name} ({side.score} PTS)
              </h4>
              <span className="text-xs text-slate-400">
                · {roleLabel} · Récord {side.recordAfter}
              </span>
            </div>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            OffRtg {t.offRtg.toFixed(1)} · {t.efgPct.toFixed(1)}% eFG · Banquillo{' '}
            {t.benchPoints} PTS
          </span>
        </div>

        <StickyTableScrollContainer
          className="max-h-[520px] overflow-y-auto"
          onScroll={() => {
            if (hoveredSeasonHigh) setHoveredSeasonHigh(null);
          }}
        >
          <table className="w-full text-left border-collapse">
            <thead className={STICKY_THEAD_CLASS}>
              <tr className="border-b border-[#1E293B] text-[11px] text-slate-400">
                <SortableTh
                  label="Jugador"
                  align="left"
                  compact
                  active={sideSort.key === 'name'}
                  asc={sideSort.asc}
                  onSort={() => toggleBoxSort(sideKey, 'name')}
                  className="py-1.5 pl-3 pr-2 sticky-col-first"
                />
                {(
                  [
                    { key: 'min', label: 'MIN' },
                    { key: 'pts', label: 'PTOS' },
                    { key: 'fgm', label: 'FGM' },
                    { key: 'fga', label: 'FGA' },
                    { key: 'fgPct', label: 'FG%' },
                    { key: 'fg3m', label: '3PM' },
                    { key: 'fg3a', label: '3PA' },
                    { key: 'fg3Pct', label: '3P%' },
                    { key: 'ftm', label: 'FTM' },
                    { key: 'fta', label: 'FTA' },
                    { key: 'ftPct', label: 'FT%' },
                    { key: 'oreb', label: 'OREB' },
                    { key: 'dreb', label: 'DREB' },
                    { key: 'reb', label: 'REB' },
                    { key: 'ast', label: 'AST' },
                    { key: 'stl', label: 'STL' },
                    { key: 'blk', label: 'BLK' },
                    { key: 'tov', label: 'TO' },
                    { key: 'pf', label: 'PF' },
                    { key: 'plusMinus', label: '+/-' },
                    { key: 'gameScore', label: 'GmSc', helpKey: 'gmSc' },
                    ...(boxscoreColsMode === 'all'
                      ? [
                          { key: 'tsPct', label: 'TS%' },
                          { key: 'usgEst', label: 'USG%' },
                        ]
                      : []),
                  ] as Array<{ key: string; label: string; helpKey?: string }>
                ).map((col) => (
                  <SortableTh
                    key={col.key}
                    label={col.label}
                    helpKey={col.helpKey}
                    align="center"
                    compact
                    active={sideSort.key === col.key}
                    asc={sideSort.asc}
                    onSort={() => toggleBoxSort(sideKey, col.key)}
                    className="py-1.5 px-1.5 align-middle"
                  />
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B]/80">
              {sortedSidePlayers ? (
                sortedSidePlayers.map(renderPlayerRow)
              ) : (
                <>
                  {side.starters.map(renderPlayerRow)}

                  {side.bench.length > 0 && (
                    <>
                      <tr className="bg-[#0B1120]/70 border-y border-[#1E293B]">
                        <td
                          colSpan={colCount}
                          className="py-1.5 px-3 text-[11px] font-semibold text-slate-400 sticky left-0 bg-[#0B1120]/90 z-10"
                        >
                          Segunda Unidad / Banquillo ({side.bench.length} jugadores ·{' '}
                          {t.benchPoints} PTS)
                        </td>
                      </tr>
                      {side.bench.map(renderPlayerRow)}
                    </>
                  )}
                </>
              )}

              {/* Team Totals Row */}
              <tr className="bg-[#0F172A] border-t border-[#1E293B] font-mono tabular-nums text-xs font-semibold text-slate-100">
                <td className="py-2.5 pl-3 pr-2 font-sans sticky-col-first">Totales {side.abbr}</td>
                <td className="py-2.5 px-2 text-right text-slate-400">240:00</td>
                <td className="py-2.5 px-2 text-right text-orange-400 font-bold">{t.points}</td>
                <td className="py-2.5 px-2 text-right">{t.fgm}</td>
                <td className="py-2.5 px-2 text-right">{t.fga}</td>
                <td className="py-2.5 px-2 text-right">{t.fgPct.toFixed(0)}%</td>
                <td className="py-2.5 px-2 text-right">{t.fg3m}</td>
                <td className="py-2.5 px-2 text-right">{t.fg3a}</td>
                <td className="py-2.5 px-2 text-right">{t.fg3Pct.toFixed(0)}%</td>
                <td className="py-2.5 px-2 text-right">{t.ftm}</td>
                <td className="py-2.5 px-2 text-right">{t.fta}</td>
                <td className="py-2.5 px-2 text-right">{t.ftPct.toFixed(0)}%</td>
                <td className="py-2.5 px-2 text-right">{t.oreb}</td>
                <td className="py-2.5 px-2 text-right">{t.dreb}</td>
                <td className="py-2.5 px-2 text-right font-bold text-orange-300">{t.reb}</td>
                <td className="py-2.5 px-2 text-right">{t.ast}</td>
                <td className="py-2.5 px-2 text-right">{t.stl}</td>
                <td className="py-2.5 px-2 text-right">{t.blk}</td>
                <td className="py-2.5 px-2 text-right">{t.tov}</td>
                <td className="py-2.5 px-2 text-right">{t.fouls}</td>
                <td className="py-2.5 px-2 text-right text-slate-400">—</td>
                <td className="py-2.5 px-2 text-right text-slate-300">{t.tsPct.toFixed(1)}%</td>
                {boxscoreColsMode === 'all' && (
                  <>
                    <td className="py-2.5 px-2 text-right text-slate-300">{t.tsPct.toFixed(1)}%</td>
                    <td className="py-2.5 px-2 text-right text-slate-300">100.0%</td>
                  </>
                )}
              </tr>
            </tbody>
          </table>
        </StickyTableScrollContainer>

        {/* Inactive / Rotation Absences / DNP Footer split cleanly between In-Game Incidents, Medical Absences, and Technical Decisions */}
        {side.absencesAndDnp.length > 0 && (() => {
          const inGameIncidents = side.absencesAndDnp.filter(
            (item) =>
              item.statusType === 'foul_out' ||
              item.statusType === 'in_game_setback'
          );
          const medicalAbsences = side.absencesAndDnp.filter(
            (item) =>
              item.statusType !== 'coach_decision' &&
              item.statusType !== 'gleague' &&
              item.statusType !== 'foul_out' &&
              item.statusType !== 'in_game_setback'
          );
          const techDnp = side.absencesAndDnp.filter(
            (item) =>
              item.statusType === 'coach_decision' || item.statusType === 'gleague'
          );
          return (
            <div className="px-4 py-3 border-t border-[#1E293B] bg-[#0B1120]/45 text-xs text-slate-400 space-y-1.5">
              {inGameIncidents.length > 0 && (
                <div>
                  <span className="font-semibold text-orange-400">
                    Incidencias en pista ({side.abbr}):{' '}
                  </span>
                  <span className="text-slate-300">
                    {inGameIncidents
                      .map((item) => {
                        const meta = getAbsenceStatusMeta(item);
                        const cleanN = formatAbsenceDetailNote(item);
                        return `#${item.jersey} ${item.name} — ${meta.label}${cleanN ? ` (${cleanN})` : ''}`;
                      })
                      .join(' · ')}
                  </span>
                </div>
              )}
              {medicalAbsences.length > 0 && (
                <div>
                  <span className="font-semibold text-rose-300">
                    Bajas médicas ({side.abbr}):{' '}
                  </span>
                  <span className="text-slate-300">
                    {medicalAbsences
                      .map((item) => {
                        const meta = getAbsenceStatusMeta(item);
                        const cleanN = formatAbsenceDetailNote(item);
                        return `#${item.jersey} ${item.name} — ${meta.label}${cleanN ? ` (${cleanN})` : ''}`;
                      })
                      .join(' · ')}
                  </span>
                </div>
              )}
              {techDnp.length > 0 && (
                <div>
                  <span className="font-semibold text-slate-300">
                    Sin minutos por decisión técnica ({side.abbr}):{' '}
                  </span>
                  <span className="text-slate-400">
                    {techDnp
                      .map((item) => {
                        const meta = getAbsenceStatusMeta(item);
                        const cleanN = formatAbsenceDetailNote(item);
                        return `#${item.jersey} ${item.name} — ${meta.label}${cleanN ? ` (${cleanN})` : ''}`;
                      })
                      .join(' · ')}
                  </span>
                </div>
              )}
            </div>
          );
        })()}
      </div>
    );
  };

  return (
    <>
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-[#131C2E] border border-[#1E293B] rounded-xl p-3">
                    <div className="space-y-1">
                      <p className="text-xs text-slate-200 font-medium">
                        Planilla oficial con 21 columnas fijas y columna de jugador adherida (sticky)
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-400">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            aria-hidden="true"
                            className="w-3 h-3 rounded-xs border"
                            style={{
                              backgroundColor: hexToRgba(matchupColors.awayColor, 0.28),
                              borderColor: hexToRgba(matchupColors.awayColor, 0.55),
                            }}
                          />
                          <span
                            aria-hidden="true"
                            className="w-3 h-3 rounded-xs border"
                            style={{
                              backgroundColor: hexToRgba(matchupColors.homeColor, 0.28),
                              borderColor: hexToRgba(matchupColors.homeColor, 0.55),
                            }}
                          />
                          <span>Celda sombreada = Líder del equipo en la columna</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="font-mono tabular-nums font-extrabold text-[#FDE047]">
                            28
                          </span>
                          <span>
                            Cifra dorada = Mejor marca de la temporada del jugador (pasa el cursor para detalle)
                          </span>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                      {/* Boxscore Cols Toggle */}
                      <div className="flex items-center gap-1 bg-[#0B1120] p-1 rounded-lg border border-[#1E293B]">
                        <button
                          type="button"
                          onClick={() => handleSetBoxscoreColsMode('basic')}
                          className={`min-h-[30px] px-2.5 py-0.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                            boxscoreColsMode === 'basic'
                              ? 'bg-orange-500 text-slate-950'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          Básicas (21)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSetBoxscoreColsMode('all')}
                          className={`min-h-[30px] px-2.5 py-0.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                            boxscoreColsMode === 'all'
                              ? 'bg-orange-500 text-slate-950'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          Todas (+ TS% · USG%)
                        </button>
                      </div>

                      {/* Team Filter */}
                      <div className="flex items-center gap-1 bg-[#0B1120] p-1 rounded-lg border border-[#1E293B]">
                        {(
                          [
                            { id: 'both', label: 'Ambos' },
                            { id: 'away', label: report.away.abbr },
                            { id: 'home', label: report.home.abbr },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setBoxTeamFilter(opt.id)}
                            className={`min-h-[30px] px-2.5 py-0.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                              boxTeamFilter === opt.id
                                ? 'bg-orange-500 text-slate-950 font-semibold'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {(boxTeamFilter === 'both' || boxTeamFilter === 'away') &&
                    renderTeamBoxscoreTable(report.away, 'Visitante')}
                  {(boxTeamFilter === 'both' || boxTeamFilter === 'home') &&
                    renderTeamBoxscoreTable(report.home, 'Local')}
                </div>

        {/* Unclipped Floating Popover for Player Season Highs in Acta Oficial */}
        {hoveredSeasonHigh && (
          <div
            role="tooltip"
            style={{
              left: `${hoveredSeasonHigh.left}px`,
              top: `${hoveredSeasonHigh.top}px`,
            }}
            className={`pointer-events-none fixed z-[80] w-64 -translate-x-1/2 ${
              hoveredSeasonHigh.showBelow ? 'translate-y-0' : '-translate-y-full'
            } rounded-lg border border-amber-400/40 bg-[#0B1120]/95 px-3 py-2 text-left shadow-xl backdrop-blur-md`}
          >
            <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-[#FDE047]">
              <span>
                {hoveredSeasonHigh.mode === 'sole'
                  ? 'Récord de temporada'
                  : 'Tope igualado'}
              </span>
              <span className="font-mono text-slate-400">
                {hoveredSeasonHigh.seasonLabel}
              </span>
            </div>
            <p className="mt-0.5 text-xs font-semibold text-slate-100">
              {hoveredSeasonHigh.playerName}{' '}
              <span className="font-mono text-[11px] text-slate-400">
                ({hoveredSeasonHigh.teamAbbr})
              </span>
            </p>
            <p className="mt-1 text-[11px] text-slate-200 leading-snug">
              <span className="font-mono tabular-nums font-bold text-[#FDE047]">
                {hoveredSeasonHigh.displayValue}
              </span>{' '}
              en <span className="text-slate-300">{hoveredSeasonHigh.colLabel}</span>
            </p>
            <p className="mt-0.5 text-[10.5px] text-slate-400 leading-snug">
              {hoveredSeasonHigh.mode === 'sole'
                ? hoveredSeasonHigh.prevBestText
                  ? `Supera su anterior tope (${hoveredSeasonHigh.prevBestText}) en ${hoveredSeasonHigh.gamesPlayed} PJ disputados.`
                  : `Mejor registro personal en ${hoveredSeasonHigh.gamesPlayed} PJ disputados.`
                : `Iguala su mejor marca personal de la campaña (${hoveredSeasonHigh.gamesPlayed} PJ).`}
            </p>
          </div>
        )}
    </>
  );
}
