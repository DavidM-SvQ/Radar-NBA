import { useMemo, useState, type FocusEvent, type MouseEvent } from 'react';
import { Star } from 'lucide-react';
import { useHoverPreview } from '../../context/HoverPreviewContext';
import type { ExperienceMode } from '../../types/nba';
import type {
  StandingsReport,
  TeamStandingRow,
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

interface StandingsConferenceTabProps {
  report: StandingsReport;
  experienceMode: ExperienceMode;
  watchlistIds: Set<string>;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectTeam: (teamId: string) => void;
}

type ConferenceScope = 'both' | 'Este' | 'Oeste' | 'league';

function formatWinPct(pct: number): string {
  if (!Number.isFinite(pct)) return '.000';
  if (pct >= 0.9995) return '1.000';
  return pct.toFixed(3).replace(/^0/, '');
}

function formatDiff(val: number): string {
  return `${val > 0 ? '+' : ''}${val.toFixed(1)}`;
}

export function StandingsConferenceTab({
  report,
  experienceMode,
  watchlistIds,
  onToggleWatchlist,
  onInspectTeam,
}: StandingsConferenceTabProps) {
  const [scope, setScope] = useState<ConferenceScope>('both');
  const { showPreview, hidePreview } = useHoverPreview();
  const getTeamHoverProps = (teamId: string) => ({
    onMouseEnter: (e: MouseEvent<HTMLElement>) =>
      showPreview({ type: 'team', id: teamId, name: teamId }, e.currentTarget),
    onMouseLeave: () => hidePreview(),
    onFocus: (e: FocusEvent<HTMLElement>) =>
      showPreview({ type: 'team', id: teamId, name: teamId }, e.currentTarget),
    onBlur: () => hidePreview(),
  });

  const buildStandardExport = async (title: string, rows: TeamStandingRow[]) => {
    const columns: TableSnapshotColumn[] = [
      { key: 'record', label: 'V-D', align: 'right' },
      { key: 'pct', label: '%V', align: 'right' },
      { key: 'gb', label: 'GB', align: 'right' },
      { key: 'home', label: 'Casa', align: 'right' },
      { key: 'road', label: 'Fuera', align: 'right' },
      { key: 'over500', label: 'vs >.500', align: 'right' },
      { key: 'l10', label: 'L10', align: 'right' },
      { key: 'streak', label: 'Racha', align: 'right' },
      { key: 'diff', label: 'Dif.', align: 'right' },
    ];
    const leader = rows[0];
    return buildTableSnapshotBlob({
      filename: `radarnba-clasificacion-${scope.toLowerCase()}-${report.seasonLabel}.png`,
      categoryTag: `CLASIFICACIÓN NBA · ${report.seasonLabel}`,
      title,
      subtitle: 'Playoffs directos (1º–6º) · Torneo Play-In (7º–10º) · Desempates oficiales',
      columns,
      showRank: true,
      rows: rows.map((r, i) => ({
        rank: i + 1,
        teamAbbr: r.abbr,
        entityName: r.name,
        entitySubtext: `${r.division} · ${r.zone === 'playoffs' ? 'Playoffs' : r.zone === 'playin' ? 'Play-In' : 'Lotería'}`,
        cells: {
          record: { text: `${r.wins}-${r.losses}`, tone: 'neutral' },
          pct: { text: formatWinPct(r.winPct), tone: r.winPct >= 0.5 ? 'positive' : 'muted' },
          gb: { text: r.gbLabel, tone: 'muted' },
          home: { text: r.home.label, tone: 'neutral' },
          road: { text: r.road.label, tone: 'neutral' },
          over500: {
            text: r.vsOver500.label,
            tone: r.vsOver500.pct >= 0.5 ? 'positive' : 'negative',
          },
          l10: { text: r.l10.label, tone: r.l10.wins >= 6 ? 'positive' : r.l10.wins <= 4 ? 'negative' : 'neutral' },
          streak: { text: r.streakCode, tone: r.streakSigned >= 2 ? 'positive' : r.streakSigned <= -2 ? 'negative' : 'muted' },
          diff: { text: formatDiff(r.diffAvg), tone: r.diffAvg > 0 ? 'positive' : 'negative' },
        },
      })),
      editorialVerdict: leader
        ? `${leader.name} (${leader.wins}-${leader.losses}, ${formatDiff(leader.diffAvg)} dif.) lidera la tabla con ${leader.vsOver500.label} ante rivales >.500.`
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

    return {
      format,
      filename: `radarnba-clasificacion-${scope.toLowerCase()}-${format.replace(':', 'x')}.png`,
      kicker: `CLASIFICACIÓN NBA EN VIVO · ${report.seasonLabel}`,
      title:
        scope === 'Este'
          ? 'Conferencia Este (1º–12º)'
          : scope === 'Oeste'
          ? 'Conferencia Oeste (1º–12º)'
          : scope === 'league'
          ? 'Top Liga NBA (Global)'
          : 'Líderes Este y Oeste · Zona Playoffs',
      subtitle: 'Balance V-D · Distancia GB · Últimos 10 partidos y diferencial neto',
      highlightLeft: east1
        ? {
            label: 'Líder Conferencia Este',
            value: `${east1.abbr} ${east1.wins}-${east1.losses}`,
            sub: `L10 ${east1.l10.label} · Dif. ${formatDiff(east1.diffAvg)}`,
            color: '#38BDF8',
          }
        : undefined,
      highlightRight: west1
        ? {
            label: 'Líder Conferencia Oeste',
            value: `${west1.abbr} ${west1.wins}-${west1.losses}`,
            sub: `L10 ${west1.l10.label} · Dif. ${formatDiff(west1.diffAvg)}`,
            color: '#FB923C',
          }
        : undefined,
      rows: activeRows.map((r) => ({
        rank: `#${scope === 'league' ? r.leagueRank : r.confRank}`,
        teamAbbr: r.abbr,
        label: r.name,
        sublabel: `${r.conference} · Casa ${r.home.label} · Fuera ${r.road.label} · vs >.500: ${r.vsOver500.label}`,
        primaryValue: `${r.wins}-${r.losses}`,
        secondaryValue: `GB ${r.gbLabel} · L10 ${r.l10.label}`,
        accent: r.zone === 'playoffs' ? 'emerald' : r.zone === 'playin' ? 'amber' : 'neutral',
      })),
      editorialVerdict:
        east1 && west1
          ? `${east1.abbr} (${east1.wins}-${east1.losses}) y ${west1.abbr} (${west1.wins}-${west1.losses}) marcan el paso en la carrera hacia los Playoffs ${report.seasonLabel}.`
          : undefined,
    };
  };

  const tablesToRender = useMemo(() => {
    if (scope === 'Este') return [{ title: 'Conferencia Este', rows: report.east, showCutLines: true }];
    if (scope === 'Oeste') return [{ title: 'Conferencia Oeste', rows: report.west, showCutLines: true }];
    if (scope === 'league') return [{ title: 'Clasificación Global NBA (1º–30º)', rows: report.league, showCutLines: false }];
    return [
      { title: 'Conferencia Este', rows: report.east, showCutLines: true },
      { title: 'Conferencia Oeste', rows: report.west, showCutLines: true },
    ];
  }, [scope, report]);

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
                scope === 'both' ? report.league : tablesToRender[0].rows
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
            <div className="px-4 py-3 border-b border-[#1E293B] flex items-center justify-between gap-2">
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-100">
                {title}
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                {rows.length} equipos · Temporada {report.seasonLabel}
              </span>
            </div>

            <StickyTableScrollContainer>
              <table className="w-full text-xs border-collapse min-w-[820px]">
                <thead>
                  <tr className="bg-[#0B1120] border-b border-[#1E293B] text-[11px] text-slate-400">
                    <th className="sticky-col-first text-left py-2.5 pl-3 pr-3 font-semibold w-[220px]">
                      Pos · Equipo
                    </th>
                    <th className="text-right py-2.5 px-2 font-semibold">V</th>
                    <th className="text-right py-2.5 px-2 font-semibold">D</th>
                    <th className="text-right py-2.5 px-2 font-semibold">%V</th>
                    <th className="text-right py-2.5 px-2 font-semibold" title="Partidos de distancia respecto al líder">
                      GB
                    </th>
                    <th className="text-right py-2.5 px-2 font-semibold">Casa</th>
                    <th className="text-right py-2.5 px-2 font-semibold">Fuera</th>
                    <th className="text-right py-2.5 px-2 font-semibold">Conf.</th>
                    <th className="text-right py-2.5 px-2 font-semibold">Div.</th>
                    <th
                      className="text-right py-2.5 px-2 font-semibold"
                      title="Balance ante rivales con más del 50% de victorias"
                    >
                      vs &gt;.500
                    </th>
                    <th className="text-right py-2.5 px-2 font-semibold">L10</th>
                    <th className="text-center py-2.5 px-2 font-semibold">Últ. 5</th>
                    <th className="text-right py-2.5 px-2 font-semibold">Racha</th>
                    <th className="text-right py-2.5 px-2 font-semibold">Dif.</th>
                    {experienceMode === 'advanced' && (
                      <th className="text-right py-2.5 pl-2 pr-3 font-semibold">NetRtg</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]/65">
                  {rows.map((r, idx) => {
                    const isFav = watchlistIds.has(`team:${r.teamId}`);
                    const rankNum = showCutLines ? r.confRank : r.leagueRank;
                    const isPlayoffCut = showCutLines && idx === 5;
                    const isPlayInCut = showCutLines && idx === 9;
                    const rankTone =
                      !showCutLines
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
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={`font-mono tabular-nums text-[11px] font-bold w-5 text-right shrink-0 ${rankTone}`}>
                              {rankNum}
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
                        <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-slate-100">
                          {r.wins}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-300">
                          {r.losses}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-slate-200">
                          {formatWinPct(r.winPct)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-400">
                          {showCutLines ? r.gbLabel : '—'}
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
                              : r.l10.wins <= 3
                              ? 'text-rose-300'
                              : 'text-slate-300'
                          }`}
                        >
                          {r.l10.label}
                        </td>
                        <td className="py-2 px-2">
                          <div className="inline-flex items-center justify-center gap-0.5 w-full">
                            {r.l5Sequence.map((res, i) => (
                              <span
                                key={i}
                                className={`w-4 h-4 rounded-[3px] font-mono text-[9px] font-bold inline-flex items-center justify-center ${
                                  res === 'W'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-rose-500/20 text-rose-300'
                                }`}
                              >
                                {res === 'W' ? 'V' : 'D'}
                              </span>
                            ))}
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
                            r.diffAvg > 0
                              ? 'text-emerald-300'
                              : r.diffAvg < 0
                              ? 'text-rose-300'
                              : 'text-slate-400'
                          }`}
                        >
                          {formatDiff(r.diffAvg)}
                        </td>
                        {experienceMode === 'advanced' && (
                          <td
                            className={`py-2 pl-2 pr-3 text-right font-mono tabular-nums font-semibold ${
                              r.netRtg > 0
                                ? 'text-sky-300'
                                : r.netRtg < 0
                                ? 'text-rose-300'
                                : 'text-slate-400'
                            }`}
                          >
                            {formatDiff(r.netRtg)}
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
    </div>
  );
}
