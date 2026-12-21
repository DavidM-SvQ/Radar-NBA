import { useMemo, useState, type FocusEvent, type MouseEvent } from 'react';
import { RotateCcw, Star } from 'lucide-react';
import { useHoverPreview } from '../../context/HoverPreviewContext';
import type { ExperienceMode } from '../../types/nba';
import type {
  StandingsReport,
  TeamStandingRow,
  WinLossSplit,
} from '../../utils/standingsPlayoffsEngine';
import {
  buildTableSnapshotBlob,
  type TableSnapshotColumn,
} from '../../utils/exportImageCard';
import type { SocialCardExportConfig, SocialExportFormat } from '../../utils/exportSocialCard';
import { ExportImageButton } from '../ExportImageButton';
import { TeamLogo } from '../NbaVisuals';
import { StickyTableScrollContainer } from '../StickyTableScrollContainer';
import { SocialExportToolbar } from './SocialExportToolbar';
import { SortableTh, type SortDirection } from './SortableTh';
import { StandingsGlossaryLegend } from './StandingsGlossaryLegend';

interface StandingsConferenceTabProps {
  report: StandingsReport;
  experienceMode: ExperienceMode;
  watchlistIds: Set<string>;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectTeam: (teamId: string) => void;
}

type ConferenceScope = 'both' | 'Este' | 'Oeste' | 'league';

type StandingsSortKey =
  | 'team'
  | 'rankDelta'
  | 'wins'
  | 'losses'
  | 'winPct'
  | 'gb'
  | 'home'
  | 'road'
  | 'conf'
  | 'div'
  | 'vsOver500'
  | 'l10'
  | 'l5'
  | 'streak'
  | 'diff'
  | 'netRtg'
  | 'netRtgDelta';

const DEFAULT_SORT_DIR: Record<StandingsSortKey, SortDirection> = {
  team: 'asc',
  rankDelta: 'desc',
  wins: 'desc',
  losses: 'asc',
  winPct: 'desc',
  gb: 'asc',
  home: 'desc',
  road: 'desc',
  conf: 'desc',
  div: 'desc',
  vsOver500: 'desc',
  l10: 'desc',
  l5: 'desc',
  streak: 'desc',
  diff: 'desc',
  netRtg: 'desc',
  netRtgDelta: 'desc',
};

function formatWinPct(pct: number): string {
  if (!Number.isFinite(pct)) return '.000';
  if (pct >= 0.9995) return '1.000';
  return pct.toFixed(3).replace(/^0/, '');
}

function formatDiff(val: number): string {
  return `${val > 0 ? '+' : ''}${val.toFixed(1)}`;
}

function compareSplitAsc(a: WinLossSplit, b: WinLossSplit): number {
  const aGp = a.wins + a.losses;
  const bGp = b.wins + b.losses;
  const aPct = aGp > 0 ? a.pct : -1;
  const bPct = bGp > 0 ? b.pct : -1;
  if (Math.abs(aPct - bPct) > 0.0001) return aPct - bPct;
  if (a.wins !== b.wins) return a.wins - b.wins;
  return aGp - bGp;
}

function l5NumericScore(seq: Array<'W' | 'L'>): number {
  if (seq.length === 0) return -1;
  let score = 0;
  seq.forEach((res, idx) => {
    if (res === 'W') score += 100 + idx;
  });
  return score;
}

function sortStandingsRows(
  rows: TeamStandingRow[],
  sortKey: StandingsSortKey | null,
  sortDir: SortDirection,
  isConferenceTable: boolean
): TeamStandingRow[] {
  if (!sortKey) return rows;
  const factor = sortDir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    let cmp = 0;
    switch (sortKey) {
      case 'team':
        cmp = a.name.localeCompare(b.name, 'es');
        break;
      case 'rankDelta':
        cmp =
          (isConferenceTable ? a.confRankDelta : a.leagueRankDelta) -
          (isConferenceTable ? b.confRankDelta : b.leagueRankDelta);
        break;
      case 'wins':
        cmp = a.wins - b.wins;
        break;
      case 'losses':
        cmp = a.losses - b.losses;
        break;
      case 'winPct':
        cmp = a.winPct - b.winPct;
        break;
      case 'gb': {
        const aGb = isConferenceTable ? a.gb : a.leagueGb;
        const bGb = isConferenceTable ? b.gb : b.leagueGb;
        cmp = aGb - bGb;
        if (Math.abs(cmp) < 0.001) {
          cmp = (isConferenceTable ? a.confRank : a.leagueRank) - (isConferenceTable ? b.confRank : b.leagueRank);
        }
        break;
      }
      case 'home':
        cmp = compareSplitAsc(a.home, b.home);
        break;
      case 'road':
        cmp = compareSplitAsc(a.road, b.road);
        break;
      case 'conf':
        cmp = compareSplitAsc(a.conf, b.conf);
        break;
      case 'div':
        cmp = compareSplitAsc(a.div, b.div);
        break;
      case 'vsOver500':
        cmp = compareSplitAsc(a.vsOver500, b.vsOver500);
        break;
      case 'l10':
        cmp = compareSplitAsc(a.l10, b.l10);
        break;
      case 'l5':
        cmp = l5NumericScore(a.l5Sequence) - l5NumericScore(b.l5Sequence);
        break;
      case 'streak':
        cmp = a.streakSigned - b.streakSigned;
        break;
      case 'diff':
        cmp = a.diffAvg - b.diffAvg;
        break;
      case 'netRtg':
        cmp = a.netRtg - b.netRtg;
        break;
      case 'netRtgDelta':
        cmp = a.netRtgDelta - b.netRtgDelta;
        break;
    }
    if (Math.abs(cmp) > 0.0001) return cmp * factor;
    return (isConferenceTable ? a.confRank : a.leagueRank) - (isConferenceTable ? b.confRank : b.leagueRank);
  });
}

export function StandingsConferenceTab({
  report,
  experienceMode,
  watchlistIds,
  onToggleWatchlist,
  onInspectTeam,
}: StandingsConferenceTabProps) {
  const [scope, setScope] = useState<ConferenceScope>('both');
  const [sortKey, setSortKey] = useState<StandingsSortKey | null>(null);
  const [sortDir, setSortDir] = useState<SortDirection>('desc');
  const { showPreview, hidePreview } = useHoverPreview();

  const getTeamHoverProps = (teamId: string) => ({
    onMouseEnter: (e: MouseEvent<HTMLElement>) =>
      showPreview({ type: 'team', id: teamId, name: teamId }, e.currentTarget),
    onMouseLeave: () => hidePreview(),
    onFocus: (e: FocusEvent<HTMLElement>) =>
      showPreview({ type: 'team', id: teamId, name: teamId }, e.currentTarget),
    onBlur: () => hidePreview(),
  });

  const handleSort = (key: StandingsSortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(DEFAULT_SORT_DIR[key]);
    }
  };

  const resetSort = () => {
    setSortKey(null);
  };

  const windowTag = report.windowMeta.isPartial
    ? `${report.seasonLabel} · ${report.windowMeta.label}`
    : report.seasonLabel;

  const buildStandardExport = async (title: string, rows: TeamStandingRow[], isLeagueExport: boolean) => {
    const partial = report.windowMeta.isPartial;
    const columns: TableSnapshotColumn[] = [
      ...(partial ? [{ key: 'posDelta', label: 'Δ Pos', align: 'right' as const }] : []),
      { key: 'record', label: 'V-D', align: 'right' },
      { key: 'pct', label: '%V', align: 'right' },
      { key: 'gb', label: 'GB', align: 'right' },
      { key: 'home', label: 'Casa', align: 'right' },
      { key: 'road', label: 'Fuera', align: 'right' },
      { key: 'over500', label: 'vs >.500', align: 'right' },
      { key: 'l10', label: 'L10', align: 'right' },
      { key: 'diff', label: 'Dif.', align: 'right' },
      ...(partial
        ? [
            { key: 'netRtg', label: 'NetRtg', align: 'right' as const },
            { key: 'netRtgDelta', label: 'Δ Net', align: 'right' as const },
          ]
        : [{ key: 'streak', label: 'Racha', align: 'right' as const }]),
    ];
    const leader = rows[0];
    return buildTableSnapshotBlob({
      filename: `radarnba-clasificacion-${scope.toLowerCase()}-${report.seasonLabel}.png`,
      categoryTag: `CLASIFICACIÓN NBA · ${windowTag.toUpperCase()}`,
      title,
      subtitle: partial
        ? `Clasificación parcial (${report.windowMeta.label}) · Δ Posición y Δ NetRtg respecto a la tabla general`
        : 'Playoffs directos (1º–6º) · Torneo Play-In (7º–10º) · Desempates oficiales',
      columns,
      showRank: true,
      rows: rows.map((r, i) => {
        const rDelta = isLeagueExport ? r.leagueRankDelta : r.confRankDelta;
        return {
          rank: i + 1,
          teamAbbr: r.abbr,
          entityName: r.name,
          entitySubtext: `${r.division} · ${r.zone === 'playoffs' ? 'Playoffs' : r.zone === 'playin' ? 'Play-In' : 'Lotería'}`,
          cells: {
            posDelta: {
              text: rDelta > 0 ? `+${rDelta}` : rDelta < 0 ? `${rDelta}` : '=',
              tone: rDelta > 0 ? 'positive' : rDelta < 0 ? 'negative' : 'muted',
            },
            record: { text: `${r.wins}-${r.losses}`, tone: 'neutral' },
            pct: { text: formatWinPct(r.winPct), tone: r.winPct >= 0.5 ? 'positive' : 'muted' },
            gb: { text: isLeagueExport ? r.leagueGbLabel : r.gbLabel, tone: 'muted' },
            home: { text: r.home.label, tone: 'neutral' },
            road: { text: r.road.label, tone: 'neutral' },
            over500: {
              text: r.vsOver500.label,
              tone: r.vsOver500.pct >= 0.5 ? 'positive' : 'negative',
            },
            l10: { text: r.l10.label, tone: r.l10.wins >= 6 ? 'positive' : r.l10.wins <= 4 ? 'negative' : 'neutral' },
            streak: { text: r.streakCode, tone: r.streakSigned >= 2 ? 'positive' : r.streakSigned <= -2 ? 'negative' : 'muted' },
            diff: { text: formatDiff(r.diffAvg), tone: r.diffAvg > 0 ? 'positive' : 'negative' },
            netRtg: { text: formatDiff(r.netRtg), tone: r.netRtg > 0 ? 'sky' : 'negative' },
            netRtgDelta: {
              text: r.gp > 0 ? formatDiff(r.netRtgDelta) : '—',
              tone: r.netRtgDelta > 0.2 ? 'positive' : r.netRtgDelta < -0.2 ? 'negative' : 'muted',
            },
          },
        };
      }),
      editorialVerdict: leader
        ? partial
          ? `${leader.name} (${leader.wins}-${leader.losses}, NetRtg ${formatDiff(leader.netRtg)}, Δ ${formatDiff(leader.netRtgDelta)}) lidera en ${report.windowMeta.label.toLowerCase()}.`
          : `${leader.name} (${leader.wins}-${leader.losses}, ${formatDiff(leader.diffAvg)} dif.) lidera la tabla en ${report.windowMeta.label.toLowerCase()} con ${leader.vsOver500.label} ante rivales >.500.`
        : undefined,
    });
  };

  const buildSocialConfig = (format: SocialExportFormat): SocialCardExportConfig => {
    const activeRows =
      scope === 'Este'
        ? report.east
        : scope === 'Oeste'
        ? report.west
        : scope === 'league'
        ? report.league
        : [...report.east.slice(0, 6), ...report.west.slice(0, 6)];
    const east1 = report.east[0];
    const west1 = report.west[0];
    const partial = report.windowMeta.isPartial;

    return {
      format,
      filename: `radarnba-clasificacion-${scope.toLowerCase()}-${format.replace(':', 'x')}.png`,
      kicker: `CLASIFICACIÓN NBA · ${windowTag.toUpperCase()}`,
      title:
        scope === 'Este'
          ? 'Conferencia Este (1º–12º)'
          : scope === 'Oeste'
          ? 'Conferencia Oeste (1º–12º)'
          : scope === 'league'
          ? 'Top Liga NBA (Global)'
          : 'Líderes Este y Oeste · Zona Playoffs',
      subtitle: partial
        ? `Tramo: ${report.windowMeta.label} · Balance V-D, Δ Pos y Δ NetRtg vs general`
        : 'Balance V-D · Distancia GB · Últimos 10 partidos y diferencial neto',
      highlightLeft: east1
        ? {
            label: 'Líder Conferencia Este',
            value: `${east1.abbr} ${east1.wins}-${east1.losses}`,
            sub: partial
              ? `NetRtg ${formatDiff(east1.netRtg)} (Δ ${formatDiff(east1.netRtgDelta)})`
              : `L10 ${east1.l10.label} · Dif. ${formatDiff(east1.diffAvg)}`,
            color: '#38BDF8',
          }
        : undefined,
      highlightRight: west1
        ? {
            label: 'Líder Conferencia Oeste',
            value: `${west1.abbr} ${west1.wins}-${west1.losses}`,
            sub: partial
              ? `NetRtg ${formatDiff(west1.netRtg)} (Δ ${formatDiff(west1.netRtgDelta)})`
              : `L10 ${west1.l10.label} · Dif. ${formatDiff(west1.diffAvg)}`,
            color: '#FB923C',
          }
        : undefined,
      rows: activeRows.map((r) => {
        const rDelta = scope === 'league' ? r.leagueRankDelta : r.confRankDelta;
        const deltaStr =
          rDelta > 0 ? `▲${rDelta}` : rDelta < 0 ? `▼${Math.abs(rDelta)}` : '=';
        return {
          rank: `#${scope === 'league' ? r.leagueRank : r.confRank}`,
          teamAbbr: r.abbr,
          label: r.name,
          sublabel: partial
            ? `${r.conference} · Δ Pos ${deltaStr} · NetRtg ${formatDiff(r.netRtg)} (Δ ${formatDiff(r.netRtgDelta)})`
            : `${r.conference} · Casa ${r.home.label} · Fuera ${r.road.label} · vs >.500: ${r.vsOver500.label}`,
          primaryValue: `${r.wins}-${r.losses}`,
          secondaryValue: partial
            ? `Dif. ${formatDiff(r.diffAvg)} · GB ${scope === 'league' ? r.leagueGbLabel : r.gbLabel}`
            : `GB ${scope === 'league' ? r.leagueGbLabel : r.gbLabel} · L10 ${r.l10.label}`,
          accent: r.zone === 'playoffs' ? 'emerald' : r.zone === 'playin' ? 'amber' : 'neutral',
        };
      }),
      editorialVerdict:
        east1 && west1
          ? `${east1.abbr} (${east1.wins}-${east1.losses}) y ${west1.abbr} (${west1.wins}-${west1.losses}) marcan el paso en ${report.windowMeta.label.toLowerCase()}.`
          : undefined,
    };
  };

  const tablesToRender = useMemo(() => {
    const baseTables =
      scope === 'Este'
        ? [{ title: 'Conferencia Este', rows: report.east, showCutLines: true }]
        : scope === 'Oeste'
        ? [{ title: 'Conferencia Oeste', rows: report.west, showCutLines: true }]
        : scope === 'league'
        ? [{ title: 'Clasificación Global NBA (1º–30º)', rows: report.league, showCutLines: false }]
        : [
            { title: 'Conferencia Este', rows: report.east, showCutLines: true },
            { title: 'Conferencia Oeste', rows: report.west, showCutLines: true },
          ];

    return baseTables.map((t) => ({
      ...t,
      rows: sortStandingsRows(t.rows, sortKey, sortDir, t.showCutLines),
    }));
  }, [scope, report, sortKey, sortDir]);

  const isPartial = report.windowMeta.isPartial;

  return (
    <div className="space-y-5">
      {/* Scope Switcher + Export Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0D1526] border border-[#1E293B]">
          {(
            [
              { id: 'both', label: 'Este y Oeste' },
              { id: 'Este', label: 'Solo Este' },
              { id: 'Oeste', label: 'Solo Oeste' },
              { id: 'league', label: 'Liga Global (30)' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setScope(opt.id)}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                scope === opt.id
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-3 text-[11px] text-slate-400 pr-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 bg-emerald-400 rounded-full" />
              <span>1º–6º Playoffs</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 bg-amber-400 rounded-full" />
              <span>7º–10º Play-In</span>
            </span>
          </div>
          <ExportImageButton
            onBuildImage={() =>
              buildStandardExport(
                tablesToRender[0].title,
                scope === 'both'
                  ? sortStandingsRows(report.league, sortKey, sortDir, false)
                  : tablesToRender[0].rows,
                scope === 'both' || scope === 'league'
              )
            }
            label="Exportar tabla"
          />
          <SocialExportToolbar onBuildConfig={buildSocialConfig} />
        </div>
      </div>

      {/* Standings Tables */}
      <div className="space-y-6">
        {tablesToRender.map(({ title, rows, showCutLines }) => (
          <section
            key={title}
            className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-2">
                <h3 className="font-display text-sm sm:text-base font-bold text-slate-100">
                  {title}
                </h3>
                {isPartial && (
                  <span className="text-[11px] font-medium text-orange-300">
                    {report.windowMeta.label}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 text-[11px]">
                {sortKey && (
                  <button
                    type="button"
                    onClick={resetSort}
                    className="inline-flex items-center gap-1 text-orange-300 hover:text-orange-200 font-semibold transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Orden oficial</span>
                  </button>
                )}
                <span className="font-mono tabular-nums text-slate-400">
                  {rows.length} equipos · {report.windowMeta.shortLabel}
                </span>
              </div>
            </div>

            <StickyTableScrollContainer>
              <table className="w-full text-xs border-collapse min-w-[850px]">
                <thead>
                  <tr className="bg-[#0B1120] border-b border-[#1E293B] text-[11px] text-slate-400">
                    <SortableTh
                      label="Pos · Equipo"
                      sortKey="team"
                      activeSortKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      align="left"
                      className="sticky-col-first pl-3 pr-3 w-[224px]"
                      title="Ordenar alfabéticamente por equipo"
                    />
                    {isPartial && (
                      <SortableTh
                        label="Δ Pos"
                        sortKey="rankDelta"
                        activeSortKey={sortKey}
                        sortDir={sortDir}
                        onSort={handleSort}
                        title="Variación de puesto en este tramo/split frente a la tabla general de temporada"
                      />
                    )}
                    <SortableTh
                      label="V"
                      sortKey="wins"
                      activeSortKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      title="Victorias"
                    />
                    <SortableTh
                      label="D"
                      sortKey="losses"
                      activeSortKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      title="Derrotas"
                    />
                    <SortableTh
                      label="%V"
                      sortKey="winPct"
                      activeSortKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      title="Porcentaje de victorias"
                    />
                    <SortableTh
                      label="GB"
                      sortKey="gb"
                      activeSortKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      title={
                        showCutLines
                          ? 'Partidos de distancia respecto al líder de conferencia'
                          : 'Partidos de distancia respecto al líder global de la NBA'
                      }
                    />
                    <SortableTh
                      label="Casa"
                      sortKey="home"
                      activeSortKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      title="Balance como local"
                    />
                    <SortableTh
                      label="Fuera"
                      sortKey="road"
                      activeSortKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      title="Balance como visitante"
                    />
                    <SortableTh
                      label="Conf."
                      sortKey="conf"
                      activeSortKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      title="Balance ante rivales de la misma conferencia"
                    />
                    <SortableTh
                      label="Div."
                      sortKey="div"
                      activeSortKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      title="Balance ante rivales de la misma división"
                    />
                    <SortableTh
                      label="vs >.500"
                      sortKey="vsOver500"
                      activeSortKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      title="Balance ante rivales con más del 50% de victorias en la temporada"
                    />
                    <SortableTh
                      label="L10"
                      sortKey="l10"
                      activeSortKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      title="Últimos 10 partidos del periodo mostrado"
                    />
                    <SortableTh
                      label="Últ. 5"
                      sortKey="l5"
                      activeSortKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      align="center"
                      title="Últimos 5 partidos (V victoria, D derrota)"
                    />
                    <SortableTh
                      label="Racha"
                      sortKey="streak"
                      activeSortKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      title="Racha actual de victorias o derrotas consecutivas"
                    />
                    <SortableTh
                      label="Dif."
                      sortKey="diff"
                      activeSortKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      className={experienceMode === 'advanced' || isPartial ? '' : 'pr-3'}
                      title="Diferencial medio de puntos por partido"
                    />
                    {(experienceMode === 'advanced' || isPartial) && (
                      <SortableTh
                        label="NetRtg"
                        sortKey="netRtg"
                        activeSortKey={sortKey}
                        sortDir={sortDir}
                        onSort={handleSort}
                        className={isPartial ? '' : 'pr-3'}
                        title="Diferencial neto por 100 posesiones"
                      />
                    )}
                    {isPartial && (
                      <SortableTh
                        label="Δ NetRtg"
                        sortKey="netRtgDelta"
                        activeSortKey={sortKey}
                        sortDir={sortDir}
                        onSort={handleSort}
                        className="pr-3"
                        title="Variación del NetRtg en este tramo/split respecto al NetRtg general de la temporada"
                      />
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]/65">
                  {rows.map((r, idx) => {
                    const isFav = watchlistIds.has(`team:${r.teamId}`);
                    const officialRank = showCutLines ? r.confRank : r.leagueRank;
                    const displayRank = sortKey ? idx + 1 : officialRank;
                    const rankDelta = showCutLines ? r.confRankDelta : r.leagueRankDelta;
                    const baseRank = showCutLines ? r.baseConfRank : r.baseLeagueRank;
                    const gbDisplay = showCutLines ? r.gbLabel : r.leagueGbLabel;

                    const isPlayoffCut = !sortKey && showCutLines && idx === 5;
                    const isPlayInCut = !sortKey && showCutLines && idx === 9;
                    const rankTone =
                      !showCutLines || Boolean(sortKey)
                        ? 'text-slate-300'
                        : r.zone === 'playoffs'
                        ? 'text-emerald-400'
                        : r.zone === 'playin'
                        ? 'text-amber-300'
                        : 'text-slate-500';

                    return (
                      <tr
                        key={r.abbr}
                        className={`hover:bg-[#182338]/75 transition-colors ${
                          isPlayoffCut
                            ? 'border-b-2 border-b-emerald-500/55'
                            : isPlayInCut
                            ? 'border-b-2 border-b-amber-500/55'
                            : ''
                        }`}
                      >
                        <td className="sticky-col-first py-2 pl-3 pr-3">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className={`font-mono tabular-nums text-[11px] font-bold w-5 text-right shrink-0 ${rankTone}`}>
                              {displayRank}
                            </span>
                            <button
                              type="button"
                              onClick={() => onToggleWatchlist(`team:${r.teamId}`)}
                              aria-label={
                                isFav
                                  ? `Quitar ${r.name} de favoritos`
                                  : `Añadir ${r.name} a favoritos`
                              }
                              className="p-0.5 text-slate-500 hover:text-amber-400 transition-colors shrink-0"
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${
                                  isFav ? 'fill-amber-400 text-amber-400' : ''
                                }`}
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => onInspectTeam(r.teamId)}
                              {...getTeamHoverProps(r.teamId)}
                              className="flex items-center gap-2 min-w-0 text-left group"
                            >
                              <TeamLogo abbr={r.abbr} size="xs" />
                              <span className="truncate font-semibold text-slate-100 group-hover:text-orange-300 transition-colors">
                                {r.name}
                              </span>
                            </button>
                          </div>
                        </td>
                        {isPartial && (
                          <td
                            className={`py-2 px-2 text-right font-mono tabular-nums font-semibold ${
                              rankDelta > 0
                                ? 'text-emerald-400'
                                : rankDelta < 0
                                ? 'text-rose-400'
                                : 'text-slate-500'
                            }`}
                            title={`General: #${baseRank} · En este tramo: #${officialRank}`}
                          >
                            {r.gp === 0
                              ? '—'
                              : rankDelta > 0
                              ? `▲${rankDelta}`
                              : rankDelta < 0
                              ? `▼${Math.abs(rankDelta)}`
                              : '='}
                          </td>
                        )}
                        <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-slate-100">
                          {r.wins}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-300">
                          {r.losses}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-slate-200">
                          {formatWinPct(r.winPct)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-300">
                          {gbDisplay}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-300">
                          {r.home.label}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-300">
                          {r.road.label}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-300">
                          {r.conf.label}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-400">
                          {r.div.label}
                        </td>
                        <td
                          className={`py-2 px-2 text-right font-mono tabular-nums font-semibold ${
                            r.vsOver500.pct >= 0.5
                              ? 'text-emerald-300'
                              : r.vsOver500.wins + r.vsOver500.losses > 0
                              ? 'text-rose-300'
                              : 'text-slate-500'
                          }`}
                        >
                          {r.vsOver500.label}
                        </td>
                        <td
                          className={`py-2 px-2 text-right font-mono tabular-nums font-semibold ${
                            r.l10.wins >= 7
                              ? 'text-emerald-300'
                              : r.l10.wins <= 3 && r.l10.wins + r.l10.losses >= 5
                              ? 'text-rose-300'
                              : 'text-slate-300'
                          }`}
                        >
                          {r.l10.label}
                        </td>
                        <td className="py-2 px-2">
                          <div className="inline-flex items-center justify-center gap-0.5 w-full">
                            {r.l5Sequence.length > 0 ? (
                              r.l5Sequence.map((res, i) => (
                                <span
                                  key={i}
                                  className={`w-4 h-4 rounded-[3px] font-mono text-[10.5px] font-bold inline-flex items-center justify-center ${
                                    res === 'W'
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : 'bg-rose-500/20 text-rose-300'
                                  }`}
                                >
                                  {res === 'W' ? 'V' : 'D'}
                                </span>
                              ))
                            ) : (
                              <span className="font-mono text-[11px] text-slate-500">—</span>
                            )}
                          </div>
                        </td>
                        <td
                          className={`py-2 px-2 text-right font-mono tabular-nums font-semibold ${
                            r.streakSigned >= 2
                              ? 'text-emerald-400'
                              : r.streakSigned <= -2
                              ? 'text-rose-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {r.streakCode}
                        </td>
                        <td
                          className={`py-2 px-2 text-right font-mono tabular-nums font-semibold ${
                            experienceMode === 'advanced' || isPartial ? '' : 'pr-3'
                          } ${
                            r.diffAvg > 0
                              ? 'text-emerald-300'
                              : r.diffAvg < 0
                              ? 'text-rose-300'
                              : 'text-slate-400'
                          }`}
                        >
                          {formatDiff(r.diffAvg)}
                        </td>
                        {(experienceMode === 'advanced' || isPartial) && (
                          <td
                            className={`py-2 px-2 ${
                              isPartial ? '' : 'pr-3'
                            } text-right font-mono tabular-nums font-semibold ${
                              r.netRtg > 0
                                ? 'text-sky-300'
                                : r.netRtg < 0
                                ? 'text-rose-300'
                                : 'text-slate-400'
                            }`}
                          >
                            {r.gp > 0 ? formatDiff(r.netRtg) : '—'}
                          </td>
                        )}
                        {isPartial && (
                          <td
                            className={`py-2 pl-2 pr-3 text-right font-mono tabular-nums font-semibold ${
                              r.gp === 0
                                ? 'text-slate-500'
                                : r.netRtgDelta > 0.2
                                ? 'text-emerald-400'
                                : r.netRtgDelta < -0.2
                                ? 'text-rose-400'
                                : 'text-slate-400'
                            }`}
                            title={`NetRtg general: ${formatDiff(r.baseNetRtg)} · Tramo actual: ${formatDiff(r.netRtg)}`}
                          >
                            {r.gp > 0 ? formatDiff(r.netRtgDelta) : '—'}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </StickyTableScrollContainer>
          </section>
        ))}
      </div>

      {/* Bottom Glossary Legend */}
      <StandingsGlossaryLegend
        variant="standings"
        experienceMode={experienceMode}
        isPartial={isPartial}
      />
    </div>
  );
}
