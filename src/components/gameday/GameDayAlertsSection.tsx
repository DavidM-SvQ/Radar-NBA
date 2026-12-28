import { Fragment, useMemo, useState } from 'react';
import { Bell, ChevronDown, ChevronRight, Flame, Search, Star } from 'lucide-react';
import type {
  GameDayAlertsPayload,
  GameDayMatchupCard,
  GameDayPayload,
  MilestoneNotificationItem,
} from '../../types/nba';
import { ButtonWithHoverTooltip, SortableTh } from '../MetricUiHelpers';
import { STICKY_THEAD_CLASS, sortRows, useTableSort } from '../../utils/tableSort';
import {
  consolidatePlayerGameAlerts,
  DEFAULT_GAMEDAY_GROUPING_POLICY,
} from '../../utils/alertGrouping';
import { PlayerAvatar, TeamLogo } from '../NbaVisuals';
import { StickyTableScrollContainer } from '../StickyTableScrollContainer';
import { useHoverPreview } from '../../context/HoverPreviewContext';
import {
  computeStreakTabSortScore,
  formatAlertCategoryLabelEs,
  getAlertSeverityRank,
  isBrokenStreakAlert,
  mapAlertCategoryToGroup,
  type AlertsCategoryFilter,
  type CalendarChipDate,
} from './gamedayHelpers';

interface GameDayAlertsSectionProps {
  data: GameDayPayload;
  alertsData: GameDayAlertsPayload | null;
  dateAlerts: MilestoneNotificationItem[];
  loadingAlerts: boolean;
  sectionNumber: string;
  hiddenOnMobile: boolean;
  activeDateFormatted: CalendarChipDate;
  watchlistIds: Set<string>;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onOpenReport: (eventId: string) => void;
}

export function GameDayAlertsSection({
  data,
  alertsData,
  dateAlerts,
  loadingAlerts,
  sectionNumber,
  hiddenOnMobile,
  activeDateFormatted,
  watchlistIds,
  onInspectEntity,
  onOpenReport,
}: GameDayAlertsSectionProps) {
  const { showPreview, hidePreview } = useHoverPreview();
  const [alertsCategoryFilter, setAlertsCategoryFilter] =
    useState<AlertsCategoryFilter>('all');
  const [alertsEntityFilter, setAlertsEntityFilter] = useState<
    'all' | 'player' | 'team'
  >('all');
  const [alertsSeverityFilter, setAlertsSeverityFilter] = useState<
    'all' | 'high' | 'epic'
  >('all');
  const [alertsOnlyWatchlist, setAlertsOnlyWatchlist] = useState<boolean>(false);
  const [alertsSearchQuery, setAlertsSearchQuery] = useState<string>('');
  const [viewModeOverride, setViewModeOverride] = useState<'grouped' | 'full' | null>(null);
  const [expandedAlertIds, setExpandedAlertIds] = useState<Set<string>>(() => new Set());
  const toggleExpandedAlert = (id: string) => {
    setExpandedAlertIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const {
    sortKey: alertsSortKey,
    sortAsc: alertsSortAsc,
    toggleSort: toggleAlertsSort,
  } = useTableSort<'entityName' | 'categorySort' | 'metricSort' | 'matchupSort'>(
    'categorySort',
    false,
    ['entityName', 'matchupSort']
  );

  const effectiveViewMode: 'grouped' | 'full' =
    viewModeOverride ??
    (alertsData?.groupingPolicy?.dedupePlayerGame === false ? 'full' : 'grouped');

  const groupedAlertsResult = useMemo(() => {
    const policy = alertsData?.groupingPolicy ?? DEFAULT_GAMEDAY_GROUPING_POLICY;
    return consolidatePlayerGameAlerts(dateAlerts, {
      ...policy,
      dedupePlayerGame: true,
    });
  }, [dateAlerts, alertsData?.groupingPolicy]);

  const displayAlerts = useMemo(
    () => (effectiveViewMode === 'grouped' ? groupedAlertsResult.alerts : dateAlerts),
    [effectiveViewMode, groupedAlertsResult.alerts, dateAlerts]
  );

  const matchupLookup = useMemo(() => {
    const byEvent = new Map<string, GameDayMatchupCard>();
    const byTeam = new Map<string, GameDayMatchupCard>();
    for (const m of data?.matchups || []) {
      if (m.eventId) byEvent.set(m.eventId, m);
      if (m.away?.abbr) byTeam.set(m.away.abbr.toUpperCase(), m);
      if (m.home?.abbr) byTeam.set(m.home.abbr.toUpperCase(), m);
    }
    return { byEvent, byTeam };
  }, [data?.matchups]);

  const alertsCategoryCounts = useMemo(() => {
    const counts = {
      all: displayAlerts.length,
      records: 0,
      game: 0,
      heroic: 0,
      cumulative_imminent: 0,
      streak_team: 0,
      streak_player: 0,
    };
    for (const item of displayAlerts) {
      counts[mapAlertCategoryToGroup(item.category, item.entityType)] += 1;
    }
    return counts;
  }, [displayAlerts]);

  const filteredDateAlerts = useMemo(() => {
    const q = alertsSearchQuery.trim().toLowerCase();
    return displayAlerts.filter((item) => {
      if (
        alertsCategoryFilter !== 'all' &&
        mapAlertCategoryToGroup(item.category, item.entityType) !== alertsCategoryFilter
      ) {
        return false;
      }
      if (alertsEntityFilter !== 'all' && item.entityType !== alertsEntityFilter) {
        return false;
      }
      if (alertsSeverityFilter === 'epic' && item.severity !== 'epic') {
        return false;
      }
      if (
        alertsSeverityFilter === 'high' &&
        item.severity !== 'epic' &&
        item.severity !== 'high'
      ) {
        return false;
      }
      if (
        alertsOnlyWatchlist &&
        !watchlistIds.has(`${item.entityType}:${item.entityId}`)
      ) {
        return false;
      }
      if (q) {
        const mergedHaystack = Array.isArray(item.mergedItems)
          ? item.mergedItems
              .map((sub) => `${sub.title} ${sub.detail} ${sub.badgeText}`)
              .join(' ')
          : '';
        const haystack =
          `${item.title} ${item.detail} ${item.entityName} ${item.teamAbbr} ${item.badgeText} ${mergedHaystack}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    displayAlerts,
    alertsCategoryFilter,
    alertsEntityFilter,
    alertsSeverityFilter,
    alertsOnlyWatchlist,
    alertsSearchQuery,
    watchlistIds,
  ]);

  const enrichedAlertsRows = useMemo(() => {
    return filteredDateAlerts.map((item) => {
      const directMatchup = item.eventId
        ? matchupLookup.byEvent.get(item.eventId)
        : undefined;
      const teamMatchup =
        !item.isImminent && item.teamAbbr
          ? matchupLookup.byTeam.get(item.teamAbbr.toUpperCase())
          : undefined;
      const matchup = directMatchup || teamMatchup;
      const resolvedEventId =
        item.eventId || (!item.isImminent && matchup?.eventId ? matchup.eventId : null);
      const matchupLabel = matchup
        ? `${matchup.away.abbr} @ ${matchup.home.abbr} · ${matchup.away.score}-${matchup.home.score}`
        : item.opponentAbbr && item.teamAbbr
        ? `${item.teamAbbr} vs ${item.opponentAbbr}`
        : item.isImminent
        ? 'Próximo partido'
        : 'Temporada 2026-27';

      return {
        item,
        resolvedEventId,
        matchupLabel,
        severityRank: getAlertSeverityRank(item),
        categoryLabel: formatAlertCategoryLabelEs(item),
      };
    });
  }, [filteredDateAlerts, matchupLookup]);

  const sortedAlertsRows = useMemo(() => {
    return sortRows(
      enrichedAlertsRows,
      (row) => {
        switch (alertsSortKey) {
          case 'entityName':
            return row.item.entityName;
          case 'matchupSort':
            return row.matchupLabel;
          case 'metricSort':
            return `${row.item.title || ''} ${row.item.badgeText || ''}`.trim();
          case 'categorySort':
          default:
            if (
              alertsCategoryFilter === 'streak_team' ||
              alertsCategoryFilter === 'streak_player'
            ) {
              return computeStreakTabSortScore(row.item);
            }
            return (
              row.severityRank * 100 +
              (row.item.category === 'streak' ? 1 : (row.item.mergedCount ?? 1))
            );
        }
      },
      alertsSortAsc
    );
  }, [enrichedAlertsRows, alertsSortKey, alertsSortAsc, alertsCategoryFilter]);

  return (
            <section
              className={`space-y-3 ${hiddenOnMobile ? 'hidden lg:block' : ''}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <Bell className="w-4 h-4 text-orange-400 shrink-0" />
                    <h2 className="text-sm font-semibold text-slate-100 truncate">
                      {sectionNumber}. Hitos, Récords y Alertas (incluye Rachas)
                    </h2>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 font-mono tabular-nums">
                    <span>{activeDateFormatted.fullLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {effectiveViewMode === 'grouped' && groupedAlertsResult.collapsedCount > 0
                        ? `${displayAlerts.length} filas (${dateAlerts.length} hitos totales)`
                        : `${dateAlerts.length} alertas registradas`}
                    </span>
                    {alertsData && !alertsData.isLatestDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-sans text-slate-500">
                          Hitos inminentes visibles solo en la fecha más reciente
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg overflow-hidden">
                {/* Filter Controls Toolbar */}
                <div className="p-3 border-b border-[#1E293B] bg-[#0F172A]/60 space-y-2.5">
                  <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar">
                    {(
                      [
                        {
                          id: 'all',
                          label: `Todas (${alertsCategoryCounts.all})`,
                          helpTitle: 'Todas las alertas de la jornada',
                          helpDescription:
                            'Muestra el listado completo sin filtrar: récords, acciones heroicas, proezas de partido, rachas y barreras acumuladas o inminentes.',
                        },
                        {
                          id: 'records',
                          label: `Récords (${alertsCategoryCounts.records})`,
                          helpTitle: 'Récords personales y de temporada',
                          helpDescription:
                            'Máximos históricos de carrera NBA (Career Highs verificados) y mejores marcas de la temporada 2026-27 en puntos, rebotes, asistencias, triples, robos o tapones.',
                        },
                        {
                          id: 'heroic',
                          label: `Heroicas (${alertsCategoryCounts.heroic})`,
                          helpTitle: 'Acciones Heroicas y Clutch',
                          helpDescription:
                            'Canastas decisivas sobre la bocina (buzzer beaters 0.0s), tiros para forzar prórroga, game winners en los segundos finales y lanzamientos lejanos anotados.',
                        },
                        {
                          id: 'game',
                          label: `Partido (${alertsCategoryCounts.game})`,
                          helpTitle: 'Proezas estadísticas en el partido',
                          helpDescription:
                            'Triples-dobles, dobles-dobles destacados, exhibiciones combinadas (20-15 / 20-20), explosiones anotadoras, lluvias de triples, muros defensivos y exhibiciones colectivas.',
                        },
                        {
                          id: 'streak_team',
                          label: `Rachas equipos (${alertsCategoryCounts.streak_team})`,
                          helpTitle: 'Rachas activas y rotas de equipos',
                          helpDescription:
                            'Rachas de victorias o derrotas consecutivas, rachas de victorias cortadas en la jornada y series colectivas con botón desplegable para ver todas sus rachas activas.',
                        },
                        {
                          id: 'streak_player',
                          label: `Rachas jugador (${alertsCategoryCounts.streak_player})`,
                          helpTitle: 'Rachas activas y rotas de jugadores',
                          helpDescription:
                            'Un registro por jugador destacando su racha más valiosa vigente o cortada, con botón desplegable cuando acumula más rachas activas en paralelo.',
                        },
                        {
                          id: 'cumulative_imminent',
                          label: `Acumulados e Inminentes (${alertsCategoryCounts.cumulative_imminent})`,
                          helpTitle: 'Barreras acumuladas e hitos inminentes',
                          helpDescription:
                            'Cifras redondas de carrera o temporada superadas esa noche (PTS, 3PM, REB, AST, ROB, TAP) y jugadores que quedan a las puertas de un hito en su próximo partido.',
                        },
                      ] as const
                    ).map((tab) => (
                      <ButtonWithHoverTooltip
                        key={tab.id}
                        label={tab.label}
                        helpTitle={tab.helpTitle}
                        helpDescription={tab.helpDescription}
                        onClick={() => {
                          setAlertsCategoryFilter(tab.id);
                          if (tab.id === 'streak_team' && alertsEntityFilter === 'player') {
                            setAlertsEntityFilter('all');
                          } else if (tab.id === 'streak_player' && alertsEntityFilter === 'team') {
                            setAlertsEntityFilter('all');
                          }
                        }}
                        className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                          alertsCategoryFilter === tab.id
                            ? 'bg-orange-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      />
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {alertsCategoryFilter !== 'streak_team' &&
                        alertsCategoryFilter !== 'streak_player' && (
                          <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
                            {(
                              [
                                { id: 'all', label: 'Todos' },
                                { id: 'player', label: 'Jugadores' },
                                { id: 'team', label: 'Equipos' },
                              ] as const
                            ).map((ent) => (
                              <button
                                key={ent.id}
                                type="button"
                                onClick={() => setAlertsEntityFilter(ent.id)}
                                className={`min-h-[28px] px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                                  alertsEntityFilter === ent.id
                                    ? 'bg-orange-500 text-slate-950 font-semibold'
                                    : 'text-slate-300 hover:text-white'
                                }`}
                              >
                                {ent.label}
                              </button>
                            ))}
                          </div>
                        )}

                      <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
                        {(
                          [
                            { id: 'all', label: 'Todas sev.' },
                            { id: 'high', label: 'Destacadas+' },
                            { id: 'epic', label: 'Solo Épicas' },
                          ] as const
                        ).map((sev) => (
                          <button
                            key={sev.id}
                            type="button"
                            onClick={() => setAlertsSeverityFilter(sev.id)}
                            className={`min-h-[28px] px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                              alertsSeverityFilter === sev.id
                                ? 'bg-orange-500 text-slate-950 font-semibold'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            {sev.label}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => setAlertsOnlyWatchlist((v) => !v)}
                        className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                          alertsOnlyWatchlist
                            ? 'bg-orange-500/15 border-orange-500/40 text-orange-300'
                            : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:text-white'
                        }`}
                      >
                        <Star className="w-3 h-3 shrink-0" />
                        <span>Favoritos</span>
                      </button>

                      {dateAlerts.length > 0 && (
                        <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
                          <button
                            type="button"
                            onClick={() => setViewModeOverride('grouped')}
                            title="Agrupa varios hitos de un mismo jugador y partido bajo su hito principal (heroicas y rachas aparte)"
                            className={`min-h-[28px] px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                              effectiveViewMode === 'grouped'
                                ? 'bg-orange-500 text-slate-950 font-semibold'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            {groupedAlertsResult.collapsedCount > 0
                              ? `Agrupada (-${groupedAlertsResult.collapsedCount})`
                              : 'Agrupada'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setViewModeOverride('full')}
                            title="Muestra todos los registros individuales detectados sin consolidar"
                            className={`min-h-[28px] px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                              effectiveViewMode === 'full'
                                ? 'bg-orange-500 text-slate-950 font-semibold'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            Completa ({dateAlerts.length})
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="relative flex-1 min-w-[200px] sm:max-w-[260px]">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={alertsSearchQuery}
                        onChange={(e) => setAlertsSearchQuery(e.target.value)}
                        placeholder="Filtrar jugador, equipo o hito..."
                        className="w-full min-h-[34px] pl-8 pr-3 py-1 bg-[#0B1120] border border-[#1E293B] rounded-lg text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500/60"
                      />
                    </div>
                  </div>
                </div>

                {/* Alerts Table States */}
                {loadingAlerts && !alertsData ? (
                  <div className="divide-y divide-[#1E293B]">
                    {[0, 1, 2, 3].map((i) => (
                      <div key={i} className="p-3.5 flex items-center justify-between gap-3 animate-pulse">
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          <div className="w-9 h-9 rounded-full bg-[#1E293B] shrink-0" />
                          <div className="space-y-1.5 flex-1">
                            <div className="h-3.5 w-56 bg-[#1E293B] rounded" />
                            <div className="h-3 w-72 bg-[#1E293B] rounded" />
                          </div>
                        </div>
                        <div className="h-5 w-28 bg-[#1E293B] rounded shrink-0" />
                      </div>
                    ))}
                  </div>
                ) : alertsData && !alertsData.enabled ? (
                  <div className="p-8 text-center space-y-1.5">
                    <p className="text-sm font-medium text-slate-200">
                      El sistema de alertas e hitos está desactivado en Zona Admin.
                    </p>
                    <p className="text-xs text-slate-400">
                      Actívalo desde la pestaña Alertas de Jornada en Administración para detectar récords, rachas e hitos en cada fecha.
                    </p>
                  </div>
                ) : sortedAlertsRows.length === 0 ? (
                  <div className="p-8 text-center space-y-2.5">
                    <p className="text-sm font-medium text-slate-200">
                      {displayAlerts.length === 0
                        ? 'No se superaron umbrales de alerta configurados en esta fecha.'
                        : 'Ninguna alerta de esta jornada coincide con los filtros activos.'}
                    </p>
                    {displayAlerts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setAlertsCategoryFilter('all');
                          setAlertsEntityFilter('all');
                          setAlertsSeverityFilter('all');
                          setAlertsOnlyWatchlist(false);
                          setAlertsSearchQuery('');
                        }}
                        className="px-3.5 py-1.5 text-xs font-semibold bg-orange-500 text-slate-950 rounded-lg hover:bg-orange-400 transition-colors whitespace-nowrap"
                      >
                        Restablecer filtros ({displayAlerts.length})
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Mobile Compact Rows */}
                    <div className="sm:hidden divide-y divide-[#1E293B] max-h-[620px] overflow-y-auto">
                      {sortedAlertsRows.map(({ item, resolvedEventId, matchupLabel, categoryLabel }) => {
                        const isBrokenStreak = isBrokenStreakAlert(item);
                        const isLossStreak =
                          item.category === 'streak' && String(item.id || '').startsWith('tlossstreak:');
                        const isActivePositiveStreak =
                          item.category === 'streak' && !isBrokenStreak && !isLossStreak;
                        const sevText = item.isImminent
                          ? 'Inminente'
                          : item.severity === 'epic'
                          ? 'Épica'
                          : item.severity === 'high'
                          ? 'Destacada'
                          : 'Aviso';
                        const sevColor = isBrokenStreak || isLossStreak
                          ? 'text-rose-400'
                          : item.isImminent
                          ? 'text-cyan-300'
                          : item.severity === 'epic'
                          ? 'text-amber-300'
                          : item.severity === 'high'
                          ? 'text-orange-400'
                          : 'text-slate-400';
                        const categoryColor =
                          isBrokenStreak || isLossStreak
                            ? 'text-rose-400 font-semibold'
                            : isActivePositiveStreak
                            ? 'text-emerald-400 font-medium'
                            : 'text-slate-400';
                        const badgeColor =
                          isBrokenStreak || isLossStreak
                            ? 'text-rose-300'
                            : isActivePositiveStreak
                            ? 'text-emerald-300'
                            : 'text-slate-200';
                        const mergedList = Array.isArray(item.mergedItems) ? item.mergedItems : [];
                        const hasMerged = mergedList.length > 0;
                        const isExpanded = hasMerged && expandedAlertIds.has(item.id);

                        return (
                          <div
                            key={item.id}
                            onClick={() => {
                              if (resolvedEventId) {
                                onOpenReport(resolvedEventId);
                              } else {
                                onInspectEntity(item.entityType, item.entityId);
                              }
                            }}
                            className={`px-3.5 py-3 cursor-pointer transition-colors space-y-2 ${
                              isBrokenStreak || isLossStreak
                                ? 'bg-rose-950/20 hover:bg-rose-950/30 active:bg-rose-950/30'
                                : 'hover:bg-[#182338] active:bg-[#182338]'
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              {item.entityType === 'player' ? (
                                <PlayerAvatar
                                  playerId={item.entityId}
                                  name={item.entityName}
                                  teamAbbr={item.teamAbbr}
                                  showTeamBadge
                                  size="sm"
                                />
                              ) : (
                                <TeamLogo
                                  abbr={item.teamAbbr}
                                  teamId={item.entityId}
                                  size="sm"
                                  framed
                                />
                              )}
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-xs">
                                  <span className={`font-semibold ${sevColor}`}>{sevText}</span>
                                  <span className="text-slate-600" aria-hidden="true">·</span>
                                  <span className={categoryColor}>{categoryLabel}</span>
                                  <span className="text-slate-600" aria-hidden="true">·</span>
                                  <span className={`font-mono tabular-nums font-semibold ${badgeColor}`}>
                                    {item.badgeText}
                                  </span>
                                </div>
                                <p className="text-sm font-semibold text-slate-100 leading-snug">
                                  {item.title}
                                </p>
                                <p className="text-xs text-slate-300 tabular-nums leading-relaxed">
                                  {item.detail}
                                </p>
                                {hasMerged && (() => {
                                  const isStreakRow = item.category === 'streak';
                                  const allSubBroken =
                                    isStreakRow && mergedList.every((s) => isBrokenStreakAlert(s));
                                  const allSubActive =
                                    isStreakRow && mergedList.every((s) => !isBrokenStreakAlert(s));
                                  const countLabel = isStreakRow
                                    ? allSubActive
                                      ? mergedList.length === 1
                                        ? '+1 racha activa más'
                                        : `+${mergedList.length} rachas activas más`
                                      : allSubBroken
                                      ? mergedList.length === 1
                                        ? '+1 racha cortada más'
                                        : `+${mergedList.length} rachas cortadas más`
                                      : `+${mergedList.length} rachas adicionales`
                                    : mergedList.length === 1
                                    ? '+1 alerta agrupada'
                                    : `+${mergedList.length} alertas agrupadas`;
                                  const toggleActionLabel = isExpanded
                                    ? '· Ocultar'
                                    : isStreakRow
                                    ? '· Ver todas'
                                    : '· Desplegar';
                                  const btnTone = isStreakRow
                                    ? isExpanded
                                      ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-200'
                                      : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300 hover:border-emerald-400/60'
                                    : isExpanded
                                    ? 'bg-orange-500/20 border-orange-500/45 text-orange-200'
                                    : 'bg-[#0B1120] border-[#283548] text-orange-300 hover:border-orange-500/40';
                                  return (
                                    <div className="pt-0.5">
                                      <button
                                        type="button"
                                        aria-expanded={isExpanded}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          toggleExpandedAlert(item.id);
                                        }}
                                        className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-medium transition-colors whitespace-nowrap ${btnTone}`}
                                      >
                                        {isStreakRow && <Flame className="w-3 h-3 shrink-0" />}
                                        {isExpanded ? (
                                          <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                                        ) : (
                                          <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                                        )}
                                        <span className="tabular-nums">{countLabel}</span>
                                        <span className="text-slate-400">{toggleActionLabel}</span>
                                      </button>
                                    </div>
                                  );
                                })()}
                                <div className="pt-0.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                                  <span>{matchupLabel}</span>
                                  <span className="text-orange-400 font-sans font-medium">
                                    {resolvedEventId ? 'Acta →' : 'Ficha →'}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {isExpanded && (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="ml-11 bg-[#0B1120] border border-[#1E293B] rounded-lg divide-y divide-[#1E293B]/70 cursor-default"
                              >
                                {mergedList.map((sub) => {
                                  const subSevText =
                                    sub.severity === 'epic'
                                      ? 'Épica'
                                      : sub.severity === 'high'
                                      ? 'Destacada'
                                      : 'Aviso';
                                  const subSevColor =
                                    sub.severity === 'epic'
                                      ? 'text-amber-300'
                                      : sub.severity === 'high'
                                      ? 'text-orange-400'
                                      : 'text-slate-400';
                                  const subIsBroken = isBrokenStreakAlert(sub);
                                  const subBadgeColor =
                                    sub.category === 'streak'
                                      ? subIsBroken
                                        ? 'text-rose-300'
                                        : 'text-emerald-300'
                                      : 'text-slate-200';
                                  const subCategoryLabel = formatAlertCategoryLabelEs({
                                    ...item,
                                    ...sub,
                                  });

                                  return (
                                    <div key={sub.id} className="px-3 py-2 space-y-0.5">
                                      <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-[11px]">
                                        <span className={`font-semibold ${subSevColor}`}>
                                          {subSevText}
                                        </span>
                                        <span className="text-slate-600" aria-hidden="true">·</span>
                                        <span className="text-slate-400">{subCategoryLabel}</span>
                                        <span className="text-slate-600" aria-hidden="true">·</span>
                                        <span className={`font-mono tabular-nums font-bold ${subBadgeColor}`}>
                                          {sub.badgeText}
                                        </span>
                                      </div>
                                      <p className="text-xs font-semibold text-slate-200 leading-snug">
                                        {sub.title}
                                      </p>
                                      <p className="text-[11px] text-slate-400 tabular-nums leading-relaxed">
                                        {sub.detail}
                                      </p>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop Sortable Table */}
                    <StickyTableScrollContainer className="hidden sm:block max-h-[620px]">
                      <table className="w-full min-w-[760px] table-fixed text-left border-collapse">
                        <colgroup>
                          <col className="w-[26%]" />
                          <col className="w-[19%]" />
                          <col className="w-[35%]" />
                          <col className="w-[20%]" />
                        </colgroup>
                        <thead className={STICKY_THEAD_CLASS}>
                          <tr className="text-xs text-slate-400">
                            <SortableTh
                              label="Entidad"
                              active={alertsSortKey === 'entityName'}
                              asc={alertsSortAsc}
                              onSort={() => toggleAlertsSort('entityName')}
                              align="left"
                              className="py-2.5 pl-4 pr-2 text-xs sticky-col-first"
                            />
                            <SortableTh
                              label="Tipo"
                              active={alertsSortKey === 'categorySort'}
                              asc={alertsSortAsc}
                              onSort={() => toggleAlertsSort('categorySort')}
                              align="left"
                              className="py-2.5 px-2 text-xs"
                            />
                            <SortableTh
                              label="Hito"
                              active={alertsSortKey === 'metricSort'}
                              asc={alertsSortAsc}
                              onSort={() => toggleAlertsSort('metricSort')}
                              align="left"
                              className="py-2.5 px-2 text-xs"
                            />
                            <SortableTh
                              label="Partido"
                              active={alertsSortKey === 'matchupSort'}
                              asc={alertsSortAsc}
                              onSort={() => toggleAlertsSort('matchupSort')}
                              align="right"
                              className="py-2.5 pl-2 pr-4 text-xs text-right"
                            />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1E293B] text-sm">
                          {sortedAlertsRows.map(({ item, resolvedEventId, matchupLabel, categoryLabel }) => {
                            const isBrokenStreak = isBrokenStreakAlert(item);
                            const isLossStreak =
                              item.category === 'streak' && String(item.id || '').startsWith('tlossstreak:');
                            const isActivePositiveStreak =
                              item.category === 'streak' && !isBrokenStreak && !isLossStreak;
                            const sevText = item.isImminent
                              ? 'Inminente'
                              : item.severity === 'epic'
                              ? 'Épica'
                              : item.severity === 'high'
                              ? 'Destacada'
                              : 'Aviso';
                            const sevColor = isBrokenStreak || isLossStreak
                              ? 'text-rose-400'
                              : item.isImminent
                              ? 'text-cyan-300'
                              : item.severity === 'epic'
                              ? 'text-amber-300'
                              : item.severity === 'high'
                              ? 'text-orange-400'
                              : 'text-slate-400';
                            const categoryColor =
                              isBrokenStreak || isLossStreak
                                ? 'text-rose-400 font-semibold'
                                : isActivePositiveStreak
                                ? 'text-emerald-400 font-medium'
                                : 'text-slate-400';
                            const badgeColor =
                              isBrokenStreak || isLossStreak
                                ? 'text-rose-300'
                                : isActivePositiveStreak
                                ? 'text-emerald-300'
                                : 'text-slate-100';
                            const mergedList = Array.isArray(item.mergedItems) ? item.mergedItems : [];
                            const hasMerged = mergedList.length > 0;
                            const isExpanded = hasMerged && expandedAlertIds.has(item.id);

                            return (
                              <Fragment key={item.id}>
                                <tr
                                  onClick={() => {
                                    if (resolvedEventId) {
                                      onOpenReport(resolvedEventId);
                                    } else {
                                      onInspectEntity(item.entityType, item.entityId);
                                    }
                                  }}
                                  className={`cursor-pointer transition-colors ${
                                    isBrokenStreak || isLossStreak
                                      ? 'bg-rose-950/20 hover:bg-rose-950/30'
                                      : 'hover:bg-[#182338]'
                                  }`}
                                >
                                  <td
                                    className="py-2.5 pl-4 pr-2 min-w-0 align-middle sticky-col-first"
                                    onMouseEnter={(e) =>
                                      showPreview(
                                        {
                                          type: item.entityType,
                                          id: item.entityId,
                                          name: item.entityName,
                                          abbr: item.teamAbbr,
                                        },
                                        e.currentTarget
                                      )
                                    }
                                    onMouseLeave={hidePreview}
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      {item.entityType === 'player' ? (
                                        <PlayerAvatar
                                          playerId={item.entityId}
                                          name={item.entityName}
                                          teamAbbr={item.teamAbbr}
                                          showTeamBadge
                                          size="sm"
                                        />
                                      ) : (
                                        <TeamLogo
                                          abbr={item.teamAbbr}
                                          teamId={item.entityId}
                                          size="sm"
                                          framed
                                        />
                                      )}
                                      <div className="min-w-0 flex-1">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onInspectEntity(item.entityType, item.entityId);
                                          }}
                                          onFocus={(e) =>
                                            showPreview(
                                              {
                                                type: item.entityType,
                                                id: item.entityId,
                                                name: item.entityName,
                                                abbr: item.teamAbbr,
                                              },
                                              e.currentTarget
                                            )
                                          }
                                          onBlur={hidePreview}
                                          className="font-semibold text-xs sm:text-sm text-slate-100 hover:text-orange-300 truncate block max-w-full text-left"
                                          title={`Ver ficha de ${item.entityName}`}
                                        >
                                          {item.entityName}
                                        </button>
                                        <div className="text-[11px] font-mono text-slate-400 truncate">
                                          {item.teamAbbr}
                                          {item.entityType === 'team' ? ' · Equipo' : ''}
                                        </div>
                                      </div>
                                    </div>
                                  </td>

                                  <td className="py-2.5 px-2 min-w-0 align-middle">
                                    <div className={`text-xs font-semibold truncate ${sevColor}`}>
                                      {sevText}
                                    </div>
                                    <div className={`text-[11px] truncate ${categoryColor}`}>
                                      {categoryLabel}
                                    </div>
                                  </td>

                                  <td className="py-2.5 px-2 min-w-0 align-middle">
                                    <div className="flex items-baseline gap-1.5 min-w-0">
                                      <span className={`font-mono tabular-nums text-xs font-bold shrink-0 ${badgeColor}`}>
                                        {item.badgeText}
                                      </span>
                                      <span className="text-slate-600 shrink-0" aria-hidden="true">·</span>
                                      <span className="text-xs font-semibold text-slate-200 truncate" title={item.title}>
                                        {item.title}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-slate-400 tabular-nums truncate mt-0.5" title={item.detail}>
                                      {item.detail}
                                    </p>
                                    {hasMerged && (() => {
                                      const isStreakRow = item.category === 'streak';
                                      const allSubBroken =
                                        isStreakRow && mergedList.every((s) => isBrokenStreakAlert(s));
                                      const allSubActive =
                                        isStreakRow && mergedList.every((s) => !isBrokenStreakAlert(s));
                                      const countLabel = isStreakRow
                                        ? allSubActive
                                          ? mergedList.length === 1
                                            ? '+1 racha activa más'
                                            : `+${mergedList.length} rachas activas más`
                                          : allSubBroken
                                          ? mergedList.length === 1
                                            ? '+1 racha cortada más'
                                            : `+${mergedList.length} rachas cortadas más`
                                          : `+${mergedList.length} rachas adicionales`
                                        : mergedList.length === 1
                                        ? '+1 alerta agrupada'
                                        : `+${mergedList.length} alertas agrupadas`;
                                      const toggleActionLabel = isExpanded
                                        ? '· Ocultar'
                                        : isStreakRow
                                        ? '· Ver todas'
                                        : '· Ver detalle';
                                      const btnTone = isStreakRow
                                        ? isExpanded
                                          ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-200'
                                          : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300 hover:border-emerald-400/60 hover:text-emerald-200'
                                        : isExpanded
                                        ? 'bg-orange-500/20 border-orange-500/45 text-orange-200'
                                        : 'bg-[#0B1120] border-[#283548] text-orange-300 hover:border-orange-500/45 hover:text-orange-200';
                                      return (
                                        <div className="mt-1">
                                          <button
                                            type="button"
                                            aria-expanded={isExpanded}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              toggleExpandedAlert(item.id);
                                            }}
                                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-medium transition-colors whitespace-nowrap ${btnTone}`}
                                          >
                                            {isStreakRow && <Flame className="w-3 h-3 shrink-0" />}
                                            {isExpanded ? (
                                              <ChevronDown className="w-3 h-3 shrink-0" />
                                            ) : (
                                              <ChevronRight className="w-3 h-3 shrink-0" />
                                            )}
                                            <span className="tabular-nums">{countLabel}</span>
                                            <span className="text-slate-400">{toggleActionLabel}</span>
                                          </button>
                                        </div>
                                      );
                                    })()}
                                  </td>

                                  <td className="py-2.5 pl-2 pr-4 text-right align-middle">
                                    <div className="font-mono tabular-nums text-xs font-medium text-slate-200 whitespace-nowrap">
                                      {matchupLabel}
                                    </div>
                                    <div className="text-[11px] text-orange-400 font-medium whitespace-nowrap">
                                      {resolvedEventId ? 'Acta →' : 'Ficha →'}
                                    </div>
                                  </td>
                                </tr>

                                {isExpanded && (
                                  <tr className="bg-[#0B1120]/75">
                                    <td colSpan={4} className="py-2.5 pl-14 pr-4">
                                      <div className="border border-[#1E293B] rounded-lg bg-[#0F172A]/80 divide-y divide-[#1E293B]/70">
                                        {mergedList.map((sub) => {
                                          const subSevText =
                                            sub.severity === 'epic'
                                              ? 'Épica'
                                              : sub.severity === 'high'
                                              ? 'Destacada'
                                              : 'Aviso';
                                          const subSevColor =
                                            sub.severity === 'epic'
                                              ? 'text-amber-300'
                                              : sub.severity === 'high'
                                              ? 'text-orange-400'
                                              : 'text-slate-400';
                                          const subIsBroken = isBrokenStreakAlert(sub);
                                          const subBadgeColor =
                                            sub.category === 'streak'
                                              ? subIsBroken
                                                ? 'text-rose-300'
                                                : 'text-emerald-300'
                                              : 'text-slate-100';
                                          const subCategoryLabel = formatAlertCategoryLabelEs({
                                            ...item,
                                            ...sub,
                                          });

                                          return (
                                            <div
                                              key={sub.id}
                                              className="px-3.5 py-2 flex items-start justify-between gap-4"
                                            >
                                              <div className="min-w-0 flex-1 space-y-0.5">
                                                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                                  <span className={`font-mono tabular-nums text-xs font-bold shrink-0 ${subBadgeColor}`}>
                                                    {sub.badgeText}
                                                  </span>
                                                  <span className="text-slate-600" aria-hidden="true">·</span>
                                                  <span className="text-xs font-semibold text-slate-200">
                                                    {sub.title}
                                                  </span>
                                                </div>
                                                <p className="text-[11px] text-slate-400 tabular-nums leading-relaxed">
                                                  {sub.detail}
                                                </p>
                                              </div>
                                              <div className="text-right shrink-0 whitespace-nowrap">
                                                <div className={`text-[11px] font-semibold ${subSevColor}`}>
                                                  {subSevText}
                                                </div>
                                                <div className="text-[10px] text-slate-400">
                                                  {subCategoryLabel}
                                                </div>
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </StickyTableScrollContainer>
                  </>
                )}
              </div>
            </section>
  );
}
