import { useMemo, useState } from 'react';
import { Star } from 'lucide-react';
import type { TeamSummary } from '../types/nba';
import type {
  TeamLeaderCategoryKey,
  TeamSeasonLeaderEntry,
  TeamSeasonLeaders,
} from '../utils/teamSeasonLeaders';
import { formatSigned } from '../utils/analytics';
import { compareSortValues, STICKY_THEAD_CLASS } from '../utils/tableSort';
import {
  buildTableSnapshotBlob,
  type TableSnapshotCell,
} from '../utils/exportImageCard';
import { SortableTh } from './MetricUiHelpers';
import { PlayerAvatar, TeamLogo } from './NbaVisuals';
import { StickyTableScrollContainer } from './StickyTableScrollContainer';
import { useHoverPreview } from '../context/HoverPreviewContext';

export type TeamLeadersSortKey =
  | 'watched'
  | 'name'
  | 'winPct'
  | TeamLeaderCategoryKey;

interface TeamsSeasonLeadersTableProps {
  teams: TeamSummary[];
  leadersByTeamId: Map<string, TeamSeasonLeaders>;
  watchlistIds: Set<string>;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
}

interface LeaderColumnMeta {
  key: TeamLeaderCategoryKey;
  label: string;
  mobileLabel: string;
  helpKey?: string;
  formatPrimary: (entry: TeamSeasonLeaderEntry) => string;
  formatSub: (entry: TeamSeasonLeaderEntry) => string;
  toneClass: (entry: TeamSeasonLeaderEntry) => string;
}

const LEADER_COLUMNS: LeaderColumnMeta[] = [
  {
    key: 'scorer',
    label: 'Anotador (PTS)',
    mobileLabel: 'Máx. anotador',
    helpKey: 'points',
    formatPrimary: (e) => `${e.ptsAvg.toFixed(1)}`,
    formatSub: (e) => `${e.tsPct.toFixed(1)}% TS`,
    toneClass: () => 'text-orange-400',
  },
  {
    key: 'rebounder',
    label: 'Reboteador (REB)',
    mobileLabel: 'Máx. reboteador',
    helpKey: 'rebounds',
    formatPrimary: (e) => `${e.rebAvg.toFixed(1)}`,
    formatSub: (e) => `${e.gp} PJ`,
    toneClass: () => 'text-slate-100',
  },
  {
    key: 'assister',
    label: 'Asistente (AST)',
    mobileLabel: 'Máx. asistente',
    helpKey: 'assists',
    formatPrimary: (e) => `${e.astAvg.toFixed(1)}`,
    formatSub: (e) => `${e.gp} PJ`,
    toneClass: () => 'text-slate-100',
  },
  {
    key: 'gmSc',
    label: 'Valoración (GmSc)',
    mobileLabel: 'Líder GmSc',
    helpKey: 'gameScore',
    formatPrimary: (e) => `${e.gmScAvg.toFixed(1)}`,
    formatSub: (e) => `${e.ptsAvg.toFixed(0)}/${e.rebAvg.toFixed(0)}/${e.astAvg.toFixed(0)}`,
    toneClass: () => 'text-orange-300',
  },
  {
    key: 'tsPct',
    label: 'Eficiencia (TS%)',
    mobileLabel: 'Mayor TS%',
    helpKey: 'tsPct',
    formatPrimary: (e) => `${e.tsPct.toFixed(1)}%`,
    formatSub: (e) => `${e.ptsAvg.toFixed(1)} PTS`,
    toneClass: (e) => (e.tsPct >= 60 ? 'text-emerald-400' : 'text-slate-100'),
  },
  {
    key: 'netRtg',
    label: 'NetRtg On',
    mobileLabel: 'NetRtg On-Court',
    helpKey: 'netRtg',
    formatPrimary: (e) =>
      e.netRtgOn !== null ? formatSigned(e.netRtgOn, 1) : '—',
    formatSub: (e) => `${e.minutesAvg.toFixed(1)}m`,
    toneClass: (e) =>
      e.netRtgOn !== null
        ? e.netRtgOn >= 0
          ? 'text-emerald-400'
          : 'text-rose-400'
        : 'text-slate-400',
  },
  {
    key: 'sixthMan',
    label: '6º Hombre',
    mobileLabel: 'Mejor 6º hombre',
    formatPrimary: (e) => `${e.ptsAvg.toFixed(1)} P`,
    formatSub: (e) => `${e.gmScAvg.toFixed(1)} GmSc · ${e.benchGames}/${e.gp} sup.`,
    toneClass: () => 'text-sky-300',
  },
];

function formatCompactPlayerName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return fullName;
  const firstInitial = parts[0][0] ? `${parts[0][0]}.` : parts[0];
  const rest = parts.slice(1).join(' ');
  return `${firstInitial} ${rest}`;
}

export function buildTeamsLeadersSnapshotBlob(
  teams: TeamSummary[],
  leadersByTeamId: Map<string, TeamSeasonLeaders>,
  filename: string
): Promise<{ blob: Blob; filename: string }> {
  const topRows = teams.slice(0, 15);
  return buildTableSnapshotBlob({
    filename,
    categoryTag: 'LÍDERES DE TEMPORADA POR FRANQUICIA',
    title: 'Mejores Jugadores de la Temporada por Equipo NBA',
    subtitle: `${teams.length} franquicias · Anotador, Reboteador, Asistente, GmSc, TS%, NetRtg On y 6º Hombre`,
    entityColumnLabel: 'FRANQUICIA',
    entityColumnWeight: 2.0,
    kpis: [
      {
        label: 'FRANQUICIAS',
        value: `${teams.length}`,
        sublabel: 'Muestra activa',
      },
      {
        label: 'CATEGORÍAS',
        value: '7',
        sublabel: 'Anotación · Impacto · Banquillo',
        tone: 'accent',
      },
      {
        label: 'FILTRO',
        value: 'Rotación',
        sublabel: 'Mínimo adaptativo PJ/MIN',
        tone: 'positive',
      },
    ],
    columns: [
      { key: 'scorer', label: 'ANOTADOR', align: 'left', widthWeight: 1.4 },
      { key: 'rebounder', label: 'REBOTEADOR', align: 'left', widthWeight: 1.35 },
      { key: 'assister', label: 'ASISTENTE', align: 'left', widthWeight: 1.35 },
      { key: 'gmSc', label: 'GMSC', align: 'left', widthWeight: 1.3 },
      { key: 'tsPct', label: 'TS%', align: 'left', widthWeight: 1.25 },
      { key: 'netRtg', label: 'NET ON', align: 'left', widthWeight: 1.25 },
      { key: 'sixthMan', label: '6º HOMBRE', align: 'left', widthWeight: 1.4 },
    ],
    rows: topRows.map((team, idx) => {
      const leaders = leadersByTeamId.get(team.id);
      const cells: Record<string, TableSnapshotCell | string> = {};
      for (const col of LEADER_COLUMNS) {
        const entry = leaders?.[col.key] ?? null;
        if (!entry) {
          cells[col.key] = { text: '—', tone: 'neutral' };
        } else {
          cells[col.key] = {
            text: `${formatCompactPlayerName(entry.player.name)} · ${col.formatPrimary(entry)}`,
            tone:
              entry.tone === 'positive'
                ? 'positive'
                : entry.tone === 'negative'
                ? 'negative'
                : entry.tone === 'accent'
                ? 'accent'
                : 'neutral',
          };
        }
      }
      return {
        rank: idx + 1,
        teamAbbr: team.abbreviation,
        entityName: team.name,
        entitySubtext: `Conf. ${team.conference} · ${team.wins}-${team.losses}`,
        cells,
      };
    }),
    footerNote: `RadarNBA · Líderes de la temporada actual (${topRows.length} franquicias mostradas)`,
  });
}

export function TeamsSeasonLeadersTable({
  teams,
  leadersByTeamId,
  watchlistIds,
  onToggleWatchlist,
  onInspectEntity,
}: TeamsSeasonLeadersTableProps) {
  const { showPreview, hidePreview } = useHoverPreview();
  const [sortKey, setSortKey] = useState<TeamLeadersSortKey>('winPct');
  const [sortAsc, setSortAsc] = useState(false);

  const handleSort = (key: TeamLeadersSortKey) => {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(key === 'name');
    }
  };

  const sortedTeams = useMemo(() => {
    return [...teams].sort((a, b) => {
      if (sortKey === 'watched') {
        const wa = watchlistIds.has(`team:${a.id}`);
        const wb = watchlistIds.has(`team:${b.id}`);
        return compareSortValues(wa, wb, sortAsc) || b.winPct - a.winPct;
      }
      if (sortKey === 'name') {
        return compareSortValues(a.name, b.name, sortAsc);
      }
      if (sortKey === 'winPct') {
        return (
          compareSortValues(a.winPct, b.winPct, sortAsc) ||
          (b.netRtg ?? b.differential) - (a.netRtg ?? a.differential)
        );
      }
      const la = leadersByTeamId.get(a.id)?.[sortKey]?.value ?? null;
      const lb = leadersByTeamId.get(b.id)?.[sortKey]?.value ?? null;
      return compareSortValues(la, lb, sortAsc) || b.winPct - a.winPct;
    });
  }, [teams, leadersByTeamId, sortKey, sortAsc, watchlistIds]);

  const mobileSortOptions: Array<{ id: TeamLeadersSortKey; label: string }> = [
    { id: 'winPct', label: 'Balance' },
    { id: 'scorer', label: 'PTS' },
    { id: 'rebounder', label: 'REB' },
    { id: 'assister', label: 'AST' },
    { id: 'gmSc', label: 'GmSc' },
    { id: 'tsPct', label: 'TS%' },
    { id: 'netRtg', label: 'Net On' },
    { id: 'sixthMan', label: '6º Hombre' },
  ];

  if (sortedTeams.length === 0) {
    return (
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg px-4 py-10 text-center text-xs text-slate-400">
        No hay franquicias que coincidan con los filtros activos.
      </div>
    );
  }

  return (
    <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
      {/* Subtle legend strip */}
      <div className="px-4 py-2.5 border-b border-[#1E293B] bg-[#0F172A]/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>
          Líderes del curso actual por franquicia · Haz clic en un equipo o en cualquier jugador para abrir su ficha inspectora
        </span>
        <span className="font-mono tabular-nums text-slate-500">
          6º Hombre: más partidos de suplente que de titular
        </span>
      </div>

      {/* Mobile Cards (< md) */}
      <div className="md:hidden">
        <div className="px-3.5 py-2 bg-[#0F172A]/70 border-b border-[#1E293B] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
            Ordenar:
          </span>
          {mobileSortOptions.map((opt) => {
            const active = sortKey === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSort(opt.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#1E293B] text-orange-400 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
                {active ? (sortAsc ? ' ↑' : ' ↓') : ''}
              </button>
            );
          })}
        </div>

        <div className="divide-y divide-[#1E293B]">
          {sortedTeams.map((team) => {
            const entityKey = `team:${team.id}`;
            const watched = watchlistIds.has(entityKey);
            const leaders = leadersByTeamId.get(team.id);

            return (
              <div key={team.id} className="p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onInspectEntity('team', team.id)}
                    className="flex items-center gap-2.5 min-w-0 text-left group"
                  >
                    <TeamLogo
                      abbr={team.abbreviation}
                      teamId={team.id}
                      size="sm"
                      framed
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-100 group-hover:text-orange-300 truncate">
                        {team.name}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-400">
                        {team.abbreviation} · {team.conference} · {team.wins}-{team.losses}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleWatchlist(entityKey)}
                    aria-label={
                      watched ? 'Quitar de seguimiento' : 'Añadir a seguimiento'
                    }
                    className={`p-1.5 rounded-md transition-colors ${
                      watched
                        ? 'text-amber-400'
                        : 'text-slate-500 hover:text-slate-200'
                    }`}
                  >
                    <Star className={`w-4 h-4 ${watched ? 'fill-amber-400' : ''}`} />
                  </button>
                </div>

                <div className="grid grid-cols-2 border border-[#1E293B] rounded-md overflow-hidden bg-[#0B1120]/70">
                  {LEADER_COLUMNS.map((col, idx) => {
                    const entry = leaders?.[col.key] ?? null;
                    const isLastOdd = idx === LEADER_COLUMNS.length - 1 && LEADER_COLUMNS.length % 2 === 1;
                    return (
                      <button
                        key={col.key}
                        type="button"
                        disabled={!entry}
                        onClick={() => {
                          if (entry) onInspectEntity('player', entry.player.id);
                        }}
                        className={`text-left px-2.5 py-2 transition-colors hover:bg-[#182338] disabled:hover:bg-transparent ${
                          isLastOdd ? 'col-span-2' : ''
                        } ${idx >= 2 ? 'border-t border-[#1E293B]' : ''} ${
                          !isLastOdd && idx % 2 === 1 ? 'border-l border-[#1E293B]' : ''
                        }`}
                      >
                        <div className="flex items-baseline justify-between gap-1.5">
                          <span className="text-[10px] text-slate-400 truncate">
                            {col.mobileLabel}
                          </span>
                          <span
                            className={`text-[11px] font-mono font-bold tabular-nums shrink-0 ${
                              entry ? col.toneClass(entry) : 'text-slate-500'
                            }`}
                          >
                            {entry ? col.formatPrimary(entry) : '—'}
                          </span>
                        </div>
                        {entry ? (
                          <div className="mt-1 flex items-center gap-1.5 min-w-0">
                            <PlayerAvatar
                              playerId={entry.player.id}
                              name={entry.player.name}
                              headshotUrl={entry.player.headshotUrl}
                              teamAbbr={team.abbreviation}
                              size="xs"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium text-slate-100 truncate">
                                {entry.player.name}
                              </p>
                              <p className="text-[10px] font-mono tabular-nums text-slate-500 truncate">
                                {col.formatSub(entry)}
                              </p>
                            </div>
                          </div>
                        ) : (
                          <p className="mt-1 text-[11px] text-slate-500">Sin muestra</p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Desktop Sortable Table (md+) */}
      <StickyTableScrollContainer className="hidden md:block">
        <table className="w-full text-left border-collapse">
          <thead className={STICKY_THEAD_CLASS}>
            <tr className="border-b border-[#1E293B] text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <SortableTh
                label="Seg."
                active={sortKey === 'watched'}
                asc={sortAsc}
                onSort={() => handleSort('watched')}
                align="center"
                className="py-2.5 pl-3 pr-1.5 w-11"
              />
              <SortableTh
                label="Franquicia"
                active={sortKey === 'name' || sortKey === 'winPct'}
                asc={sortAsc}
                onSort={() => handleSort(sortKey === 'winPct' ? 'name' : 'winPct')}
                align="left"
                className="py-2.5 px-2.5 min-w-[185px] sticky-col-first"
                title="Pulsa para alternar orden por balance o nombre"
              />
              {LEADER_COLUMNS.map((col, idx) => (
                <SortableTh
                  key={col.key}
                  label={col.label}
                  helpKey={col.helpKey}
                  active={sortKey === col.key}
                  asc={sortAsc}
                  onSort={() => handleSort(col.key)}
                  align="left"
                  className={
                    idx === LEADER_COLUMNS.length - 1
                      ? 'py-2.5 pl-2.5 pr-4 min-w-[148px]'
                      : 'py-2.5 px-2.5 min-w-[136px]'
                  }
                />
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B]/80 text-xs">
            {sortedTeams.map((team) => {
              const entityKey = `team:${team.id}`;
              const watched = watchlistIds.has(entityKey);
              const leaders = leadersByTeamId.get(team.id);

              return (
                <tr
                  key={team.id}
                  onClick={() => onInspectEntity('team', team.id)}
                  className="hover:bg-[#182338]/75 transition-colors cursor-pointer"
                >
                  <td
                    className="py-2.5 pl-3 pr-1.5 text-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => onToggleWatchlist(entityKey)}
                      aria-label={
                        watched ? 'Quitar de seguimiento' : 'Añadir a seguimiento'
                      }
                      className={`p-1 rounded transition-colors ${
                        watched
                          ? 'text-amber-400'
                          : 'text-slate-600 hover:text-slate-300'
                      }`}
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${watched ? 'fill-amber-400' : ''}`}
                      />
                    </button>
                  </td>

                  <td
                    className="py-2.5 px-2.5 sticky-col-first"
                    onMouseEnter={(e) =>
                      showPreview(
                        {
                          type: 'team',
                          id: team.id,
                          name: team.name,
                          abbr: team.abbreviation,
                        },
                        e.currentTarget
                      )
                    }
                    onMouseLeave={hidePreview}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <TeamLogo
                        abbr={team.abbreviation}
                        teamId={team.id}
                        size="sm"
                        framed
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-100 truncate hover:text-orange-300 transition-colors">
                          {team.name}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-400">
                          {team.abbreviation} · {team.conference} · {team.wins}-{team.losses}
                        </div>
                      </div>
                    </div>
                  </td>

                  {LEADER_COLUMNS.map((col, idx) => {
                    const entry = leaders?.[col.key] ?? null;
                    const cellPad =
                      idx === LEADER_COLUMNS.length - 1
                        ? 'py-2 pl-2.5 pr-4'
                        : 'py-2 px-2.5';

                    if (!entry) {
                      return (
                        <td
                          key={col.key}
                          className={`${cellPad} text-slate-500 font-mono`}
                        >
                          —
                        </td>
                      );
                    }

                    return (
                      <td
                        key={col.key}
                        className={cellPad}
                        onClick={(e) => {
                          e.stopPropagation();
                          onInspectEntity('player', entry.player.id);
                        }}
                      >
                        <button
                          type="button"
                          title={`${entry.player.name} (${entry.label}) · ${entry.contextLine} · Clic para abrir ficha`}
                          onMouseEnter={(e) =>
                            showPreview(
                              {
                                type: 'player',
                                id: entry.player.id,
                                name: entry.player.name,
                              },
                              e.currentTarget
                            )
                          }
                          onMouseLeave={hidePreview}
                          onFocus={(e) =>
                            showPreview(
                              {
                                type: 'player',
                                id: entry.player.id,
                                name: entry.player.name,
                              },
                              e.currentTarget
                            )
                          }
                          onBlur={hidePreview}
                          className="group/leader w-full text-left rounded-md px-1.5 py-1 -mx-1.5 -my-1 hover:bg-[#0B1120]/90 transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-orange-400"
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-medium text-slate-100 group-hover/leader:text-orange-300 transition-colors truncate">
                              {formatCompactPlayerName(entry.player.name)}
                            </span>
                            <span
                              className={`font-mono font-bold tabular-nums whitespace-nowrap shrink-0 ${col.toneClass(
                                entry
                              )}`}
                            >
                              {col.formatPrimary(entry)}
                            </span>
                          </div>
                          <div className="text-[10px] font-mono tabular-nums text-slate-400 truncate mt-0.5">
                            {col.formatSub(entry)}
                          </div>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </StickyTableScrollContainer>
    </div>
  );
}
