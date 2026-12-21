import { useMemo, useState } from 'react';
import { CalendarDays, Plane, X } from 'lucide-react';
import type {
  FatigueWindowDays,
  ScheduleSosFatigueReport,
  TeamScheduledDayGame,
  TeamScheduleSosProfile,
} from '../../utils/scheduleSosFatigueEngine';
import {
  buildTableSnapshotBlob,
  type SnapshotCellTone,
  type TableSnapshotRow,
} from '../../utils/exportImageCard';
import { ExportImageButton } from '../ExportImageButton';
import { TeamLogo } from '../NbaVisuals';
import { StickyTableScrollContainer } from '../StickyTableScrollContainer';

interface FatigueHeatmapMatrixProps {
  report: ScheduleSosFatigueReport;
  teams: TeamScheduleSosProfile[];
  windowDays: FatigueWindowDays;
  onChangeWindowDays: (next: FatigueWindowDays) => void;
  selectedTeamAbbr: string | null;
  onSelectTeam: (abbr: string | null) => void;
  onInspectTeam: (teamId: string) => void;
}

const WINDOW_OPTIONS: Array<{ value: FatigueWindowDays; label: string }> = [
  { value: 7, label: '7 días' },
  { value: 14, label: '14 días' },
  { value: 30, label: '30 días' },
];

function getCellVisualClasses(game: TeamScheduledDayGame): {
  bgClass: string;
  restTag: string;
} {
  if (game.isB2B || game.is4In6) {
    return {
      bgClass:
        'bg-rose-500/15 dark:bg-rose-500/20 border-rose-500/40 text-rose-900 dark:text-rose-200 hover:bg-rose-500/25',
      restTag: game.isB2B ? 'B2B' : '4en6',
    };
  }
  if (game.is3In4 || (game.roadTripLength !== null && !game.isHome)) {
    return {
      bgClass:
        'bg-amber-500/15 dark:bg-amber-500/20 border-amber-500/40 text-amber-900 dark:text-amber-200 hover:bg-amber-500/25',
      restTag: game.is3In4 ? '3en4' : `G#${game.roadTripIndex}`,
    };
  }
  if (game.restDaysBefore !== null && game.restDaysBefore >= 2 && game.isHome) {
    return {
      bgClass:
        'bg-emerald-500/14 dark:bg-emerald-500/18 border-emerald-500/35 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-500/24',
      restTag: `${game.restDaysBefore}d`,
    };
  }
  if (game.difficultyTier === 'hard') {
    return {
      bgClass:
        'bg-orange-500/12 dark:bg-orange-500/15 border-orange-500/35 text-orange-900 dark:text-orange-200 hover:bg-orange-500/22',
      restTag: game.restDaysBefore !== null ? `${game.restDaysBefore}d` : '—',
    };
  }
  return {
    bgClass:
      'bg-slate-100 dark:bg-[#182338] border-[#CBD5E1] dark:border-[#283548] text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-[#1E2D47]',
    restTag: game.restDaysBefore !== null ? `${game.restDaysBefore}d` : '—',
  };
}

function getTierTextClass(tier: TeamScheduleSosProfile['fatigueByWindow'][14]['fatigueTier']) {
  if (tier === 'critical') return 'text-rose-700 dark:text-rose-400';
  if (tier === 'high') return 'text-amber-700 dark:text-amber-300';
  if (tier === 'moderate') return 'text-sky-700 dark:text-sky-300';
  return 'text-emerald-700 dark:text-emerald-400';
}

export function FatigueHeatmapMatrix({
  report,
  teams,
  windowDays,
  onChangeWindowDays,
  selectedTeamAbbr,
  onSelectTeam,
  onInspectTeam,
}: FatigueHeatmapMatrixProps) {
  const [focusedCell, setFocusedCell] = useState<{
    teamAbbr: string;
    teamName: string;
    teamId: string;
    game: TeamScheduledDayGame;
  } | null>(null);

  const dateCols = report.calendarDatesByWindow[windowDays];

  const sortedTeams = useMemo(() => {
    return [...teams].sort((a, b) => {
      const fa = a.fatigueByWindow[windowDays];
      const fb = b.fatigueByWindow[windowDays];
      return (
        fb.fatigueScore - fa.fatigueScore ||
        fb.b2bCount - fa.b2bCount ||
        fb.gamesCount - fa.gamesCount ||
        a.abbr.localeCompare(b.abbr)
      );
    });
  }, [teams, windowDays]);

  const notableRoadTrips = useMemo(() => {
    return sortedTeams
      .map((t) => ({
        team: t,
        trip: t.fatigueByWindow[windowDays].activeOrUpcomingRoadTrip,
      }))
      .filter((x): x is { team: TeamScheduleSosProfile; trip: NonNullable<typeof x.trip> } =>
        Boolean(x.trip && x.trip.length >= 3)
      )
      .sort((a, b) => b.trip.length - a.trip.length || a.team.abbr.localeCompare(b.team.abbr))
      .slice(0, 8);
  }, [sortedTeams, windowDays]);

  const handleExportFatigueTable = async () => {
    const rows: TableSnapshotRow[] = sortedTeams.slice(0, 20).map((t, idx) => {
      const f = t.fatigueByWindow[windowDays];
      const tierTone: SnapshotCellTone =
        f.fatigueTier === 'critical'
          ? 'negative'
          : f.fatigueTier === 'high'
          ? 'warning'
          : f.fatigueTier === 'favorable'
          ? 'positive'
          : 'sky';
      return {
        rank: idx + 1,
        teamAbbr: t.abbr,
        entityName: t.shortName,
        entitySubtext: `${t.record} · ${t.conference}`,
        cells: {
          fatigue: {
            text: `${f.fatigueScore.toFixed(0)}`,
            subtext: f.fatigueTierLabel,
            tone: tierTone,
          },
          games: {
            text: `${f.gamesCount} PJ`,
            subtext: `${f.homeGames}C / ${f.awayGames}F`,
            tone: 'neutral',
          },
          b2b: {
            text: `${f.b2bCount}`,
            subtext: f.roadB2bCount > 0 ? `${f.roadB2bCount} fuera` : '—',
            tone: f.b2bCount >= 2 ? 'negative' : f.b2bCount === 1 ? 'warning' : 'muted',
          },
          dense: {
            text: `${f.threeInFourCount} / ${f.fourInSixCount}`,
            subtext: '3-en-4 / 4-en-6',
            tone:
              f.fourInSixCount > 0
                ? 'negative'
                : f.threeInFourCount > 0
                ? 'warning'
                : 'muted',
          },
          trip: {
            text: f.activeOrUpcomingRoadTrip
              ? `Gira ×${f.activeOrUpcomingRoadTrip.length}`
              : '—',
            tone:
              f.activeOrUpcomingRoadTrip && f.activeOrUpcomingRoadTrip.length >= 4
                ? 'warning'
                : 'muted',
          },
        },
      };
    });

    const top = sortedTeams[0];
    const topF = top?.fatigueByWindow[windowDays];

    return buildTableSnapshotBlob({
      filename: `radarnba-matriz-fatiga-${windowDays}d-${report.referenceDateIso}`,
      categoryTag: `MATRIZ DE DENSIDAD Y FATIGA · ${windowDays} DÍAS`,
      title: `Carga Física y Descanso · Próximos ${windowDays} días`,
      subtitle: `Ordenado por Índice de Fatiga (0–100) desde ${report.referenceDateIso} · Temporada ${report.seasonLabel}`,
      kpis: [
        {
          label: 'Ventana activa',
          value: `${windowDays} días`,
          tone: 'accent',
        },
        {
          label: 'Mayor carga física',
          value: top && topF ? `${top.abbr} (${topF.fatigueScore.toFixed(0)})` : '—',
          sublabel: topF ? `${topF.gamesCount} PJ · ${topF.b2bCount} B2B` : undefined,
          tone: 'negative',
        },
        {
          label: 'Total B2B en ventana',
          value: String(
            sortedTeams.reduce((s, t) => s + t.fatigueByWindow[windowDays].b2bCount, 0)
          ),
          tone: 'warning',
        },
        {
          label: 'Giras ≥3 fuera',
          value: String(notableRoadTrips.length),
          tone: 'sky',
        },
      ],
      columns: [
        { key: 'fatigue', label: 'Fatiga', align: 'right', widthWeight: 1.0 },
        { key: 'games', label: 'Partidos', align: 'right', widthWeight: 1.0 },
        { key: 'b2b', label: 'B2B', align: 'right', widthWeight: 0.9 },
        { key: 'dense', label: 'Compresión', align: 'right', widthWeight: 1.15 },
        { key: 'trip', label: 'Gira', align: 'right', widthWeight: 1.0 },
      ],
      rows,
      editorialVerdict:
        top && topF
          ? `${top.shortName} lidera la alerta física en los próximos ${windowDays} días (${topF.gamesCount} PJ, ${topF.b2bCount} B2B, Fatiga ${topF.fatigueScore.toFixed(0)}/100).`
          : undefined,
      editorialVerdictTone: 'warning',
    });
  };

  return (
    <section className="bg-white dark:bg-[#131C2E] border border-[#D5E0EC] dark:border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
      {/* Header + Window Selector + PNG Export */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-orange-500 dark:text-orange-400 shrink-0" />
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              Matriz de Calor · Densidad y Fatiga (Próximos {windowDays} días)
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Calendario día a día desde hoy (ET) ordenado de mayor a menor carga física. Toca cualquier partido para ver rival, dificultad híbrida y alertas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Ventana temporal de fatiga"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#E8EFF7] dark:bg-[#0B1120] border border-[#D5E0EC] dark:border-[#1E293B]"
          >
            {WINDOW_OPTIONS.map((opt) => {
              const active = windowDays === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeWindowDays(opt.value)}
                  className={`min-h-[32px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-orange-500 text-slate-950'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <ExportImageButton
            onBuildImage={handleExportFatigueTable}
            label="Exportar fatiga"
            title={`Exportar tabla resumen de fatiga (${windowDays} días) en PNG`}
          />
        </div>
      </div>

      {/* Explicit Semantic Legend (Non-Hue-Only) */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-600 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-3 rounded-xs bg-rose-500/25 border border-rose-500/50" />
          <span>B2B / 4-en-6 (Alerta crítica)</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-3 rounded-xs bg-amber-500/25 border border-amber-500/50" />
          <span>3-en-4 / Gira fuera (Carga alta)</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-3 rounded-xs bg-orange-500/20 border border-orange-500/45" />
          <span>Rival exigente (SOS ≥62)</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-3 rounded-xs bg-emerald-500/20 border border-emerald-500/45" />
          <span>Casa con ≥2d descanso</span>
        </span>
        <span className="font-mono">vs = Local · @ = Visitante</span>
      </div>

      {/* Focused Game Popover Bar (if user clicked a cell) */}
      {focusedCell && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-lg bg-[#E8EFF7] dark:bg-[#0B1120] border border-orange-500/40 text-xs">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-800 dark:text-slate-200">
            <span className="font-bold text-slate-950 dark:text-white">
              {focusedCell.teamAbbr}{' '}
              {focusedCell.game.isHome ? 'vs' : '@'} {focusedCell.game.opponentAbbr}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{focusedCell.game.dateShortEs}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Dificultad {focusedCell.game.gameDifficulty.toFixed(1)}/100 (Rival{' '}
              {(focusedCell.game.opponentWinPct * 100).toFixed(1)}% · Net{' '}
              {focusedCell.game.opponentNetRtg >= 0 ? '+' : ''}
              {focusedCell.game.opponentNetRtg.toFixed(1)})
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {focusedCell.game.isB2B
                ? 'Back-to-Back (0d descanso)'
                : focusedCell.game.restDaysBefore !== null
                ? `${focusedCell.game.restDaysBefore}d descanso previo`
                : 'Primer partido'}
            </span>
            {focusedCell.game.is3In4 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-amber-700 dark:text-amber-300">
                  3-en-4
                </span>
              </>
            )}
            {focusedCell.game.is4In6 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-rose-700 dark:text-rose-400">
                  4-en-6
                </span>
              </>
            )}
            {focusedCell.game.roadTripLength && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-amber-700 dark:text-amber-300">
                  Gira #{focusedCell.game.roadTripIndex}/{focusedCell.game.roadTripLength}
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onInspectTeam(focusedCell.teamId)}
              className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline whitespace-nowrap"
            >
              Ver ficha de {focusedCell.teamAbbr}
            </button>
            <button
              type="button"
              onClick={() => setFocusedCell(null)}
              aria-label="Cerrar detalle del partido"
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-[#1E293B] text-slate-500 dark:text-slate-400"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Heatmap Matrix Grid */}
      {!report.hasFutureSchedule ? (
        <div className="rounded-lg border border-[#D5E0EC] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] p-6 text-center text-xs text-slate-600 dark:text-slate-400">
          No hay encuentros regulares pendientes en esta temporada. Cambia a la temporada activa 2026–27 para visualizar la matriz futura de fatiga.
        </div>
      ) : (
        <StickyTableScrollContainer className="rounded-lg border border-[#D5E0EC] dark:border-[#1E293B]">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-[#E8EFF7] dark:bg-[#0F172A] border-b border-[#D5E0EC] dark:border-[#1E293B] text-[11px] text-slate-600 dark:text-slate-400">
                <th className="sticky-col-first text-left font-semibold px-3 py-2.5 min-w-[205px] bg-[#E8EFF7] dark:bg-[#0F172A] z-20">
                  Franquicia · Carga {windowDays}d
                </th>
                {dateCols.map((dc) => (
                  <th
                    key={dc.dateIso}
                    className="text-center font-mono tabular-nums font-semibold px-1.5 py-2.5 min-w-[58px] whitespace-nowrap"
                  >
                    {dc.dateShortEs}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D5E0EC] dark:divide-[#1E293B]">
              {sortedTeams.map((team) => {
                const fat = team.fatigueByWindow[windowDays];
                const isSelected = selectedTeamAbbr === team.abbr;
                return (
                  <tr
                    key={team.abbr}
                    className={`transition-colors ${
                      isSelected
                        ? 'bg-orange-500/10 dark:bg-orange-500/10'
                        : 'bg-white dark:bg-[#131C2E] hover:bg-[#F1F5F9] dark:hover:bg-[#182338]'
                    }`}
                  >
                    {/* Sticky Team + Fatigue Summary Column */}
                    <td
                      className={`sticky-col-first px-3 py-2 z-10 ${
                        isSelected
                          ? 'bg-[#FFF3E6] dark:bg-[#231B1A]'
                          : 'bg-white dark:bg-[#131C2E]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onSelectTeam(isSelected ? null : team.abbr)
                          }
                          className="flex items-center gap-2 min-w-0 text-left group"
                        >
                          <TeamLogo abbr={team.abbr} teamId={team.teamId} size="xs" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-slate-900 dark:text-slate-100 group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">
                                {team.abbr}
                              </span>
                              <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                                {fat.gamesCount} PJ
                              </span>
                            </div>
                            <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate max-w-[125px]">
                              {fat.alerts.length > 0
                                ? fat.alerts.join(' · ')
                                : `${fat.homeGames}C / ${fat.awayGames}F`}
                            </div>
                          </div>
                        </button>

                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div
                            className={`text-xs font-bold ${getTierTextClass(fat.fatigueTier)}`}
                          >
                            {fat.fatigueScore.toFixed(0)}
                          </div>
                          <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                            {fat.fatigueTierLabel}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Day Cells */}
                    {fat.days.map((day) => {
                      if (!day.game) {
                        return (
                          <td
                            key={day.dateIso}
                            className="px-1 py-1.5 text-center text-slate-300 dark:text-slate-700 font-mono"
                          >
                            ·
                          </td>
                        );
                      }

                      const vis = getCellVisualClasses(day.game);
                      const isFocused =
                        focusedCell?.teamAbbr === team.abbr &&
                        focusedCell.game.dateIso === day.dateIso;

                      return (
                        <td key={day.dateIso} className="px-1 py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              setFocusedCell({
                                teamAbbr: team.abbr,
                                teamName: team.name,
                                teamId: team.teamId,
                                game: day.game!,
                              })
                            }
                            title={`${team.abbr} ${day.game.isHome ? 'vs' : '@'} ${day.game.opponentAbbr} · ${day.dateShortEs} · SOS ${day.game.gameDifficulty.toFixed(1)}`}
                            className={`w-full min-h-[38px] px-1 py-1 rounded-md border text-[10.5px] leading-tight font-mono tabular-nums transition-colors flex flex-col items-center justify-center ${
                              vis.bgClass
                            } ${isFocused ? 'ring-2 ring-orange-500' : ''}`}
                          >
                            <span className="font-bold whitespace-nowrap">
                              {day.game.isHome ? 'vs' : '@'}
                              {day.game.opponentAbbr}
                            </span>
                            <span className="text-[10px] opacity-85 whitespace-nowrap">
                              {vis.restTag}
                            </span>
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
      )}

      {/* Road Trips Rail (>= 3 consecutive away games in window) */}
      {notableRoadTrips.length > 0 && (
        <div className="pt-3 border-t border-[#D5E0EC] dark:border-[#1E293B] space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <Plane className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>Giras largas fuera de casa en esta ventana (≥3 seguidos)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {notableRoadTrips.map(({ team, trip }) => (
              <button
                key={`${team.abbr}-${trip.startDateIso}`}
                type="button"
                onClick={() => onInspectTeam(team.teamId)}
                className="text-left px-3 py-2 rounded-lg bg-[#F8FAFC] dark:bg-[#0B1120] border border-[#D5E0EC] dark:border-[#1E293B] hover:border-orange-500/50 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <TeamLogo abbr={team.abbr} teamId={team.teamId} size="xs" />
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {team.shortName}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-300 shrink-0">
                    {trip.length} fuera
                  </span>
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1 truncate">
                  {trip.opponents.map((o) => `@${o}`).join(' · ')}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
