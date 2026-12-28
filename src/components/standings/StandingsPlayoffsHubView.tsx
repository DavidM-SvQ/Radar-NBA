import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CalendarRange,
  Crown,
  GitBranch,
  Globe2,
  ListOrdered,
  RotateCcw,
} from 'lucide-react';
import type { ExperienceMode, PlayerSummary, TeamSummary } from '../../types/nba';
import {
  STANDINGS_SPLIT_OPTIONS,
  buildStandingsReport,
  type StandingsSplitFilter,
  type StandingsWindowFilter,
  type StandingsWindowMode,
} from '../../utils/standingsPlayoffsEngine';
import type { TradePlayoffsScenario } from '../../utils/tradePlayoffsBridgeEngine';
import { EastWestDivisionsTab } from './EastWestDivisionsTab';
import { PlayoffsBracketSimulatorTab } from './PlayoffsBracketSimulatorTab';
import { StandingsConferenceTab } from './StandingsConferenceTab';
import { useResolvedSubmenus } from '../../context/SidebarMenuConfigContext';

const StandingsSosFatigueTab = lazy(() =>
  import('./StandingsSosFatigueTab').then((m) => ({
    default: m.StandingsSosFatigueTab,
  }))
);

const StandingsLinealTitlesTab = lazy(() =>
  import('./StandingsLinealTitlesTab').then((m) => ({
    default: m.StandingsLinealTitlesTab,
  }))
);

export type StandingsSubTab =
  | 'standings'
  | 'interconf'
  | 'playoffs'
  | 'sos_fatigue'
  | 'lineal_titles';

const LAST_N_PRESETS = [5, 10, 15, 20] as const;

interface StandingsPlayoffsHubViewProps {
  teams: TeamSummary[];
  players?: PlayerSummary[];
  seasonLabel: string;
  experienceMode: ExperienceMode;
  watchlistIds: Set<string>;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectEntity: (type: 'player' | 'team', id: string) => void;
  initialTab?: StandingsSubTab;
  initialStandingsNav?: {
    tab: StandingsSubTab;
    focusTeamAbbr?: string | null;
    nonce: number;
  } | null;
  tradeScenario?: TradePlayoffsScenario | null;
  onReturnToTradeMachine?: () => void;
  onClearTradeScenario?: () => void;
}

function shiftIsoDateDays(iso: string, deltaDays: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const dt = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return iso;
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function StandingsPlayoffsHubView({
  teams,
  players = [],
  seasonLabel,
  experienceMode,
  watchlistIds,
  onToggleWatchlist,
  onInspectEntity,
  initialTab,
  initialStandingsNav = null,
  tradeScenario = null,
  onReturnToTradeMachine,
  onClearTradeScenario,
}: StandingsPlayoffsHubViewProps) {
  const baseSubmenuTabs = useMemo(
    () => [
      { id: 'standings' as const, label: 'Clasificación Este / Oeste', icon: ListOrdered },
      { id: 'interconf' as const, label: 'Este vs Oeste y Divisiones', icon: Globe2 },
      { id: 'playoffs' as const, label: 'Play-In y Simulador Playoffs', icon: GitBranch },
      { id: 'sos_fatigue' as const, label: 'SOS y Fatiga', icon: CalendarDays },
      { id: 'lineal_titles' as const, label: 'Rey y Patata', icon: Crown },
    ],
    []
  );
  const resolvedSubmenus = useResolvedSubmenus('standings', baseSubmenuTabs);
  const [activeTab, setActiveTab] = useState<StandingsSubTab>(
    initialStandingsNav?.tab ?? initialTab ?? resolvedSubmenus.defaultTabId
  );
  const [focusSosTeamAbbr, setFocusSosTeamAbbr] = useState<string | null>(
    initialStandingsNav?.focusTeamAbbr ?? null
  );
  const [windowMode, setWindowMode] = useState<StandingsWindowMode>('season');
  const [lastN, setLastN] = useState<number>(10);
  const [lastNInput, setLastNInput] = useState<string>('10');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [splitFilter, setSplitFilter] = useState<StandingsSplitFilter>('all');

  useEffect(() => {
    if (initialStandingsNav) {
      setActiveTab(initialStandingsNav.tab);
      setFocusSosTeamAbbr(initialStandingsNav.focusTeamAbbr ?? null);
    }
  }, [initialStandingsNav]);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    if (!resolvedSubmenus.visibleItems.some((tab) => tab.id === activeTab)) {
      setActiveTab(resolvedSubmenus.defaultTabId);
    }
  }, [resolvedSubmenus, activeTab]);

  // Always compute full-season baseline (used by Playoffs simulator & as Δ Pos reference)
  const baseReport = useMemo(
    () => buildStandingsReport(teams, seasonLabel, { mode: 'season' }),
    [teams, seasonLabel]
  );

  const seasonMinDate = baseReport.windowMeta.minDate || '';
  const seasonMaxDate = baseReport.windowMeta.maxDate || '';
  const maxTeamGames = Math.max(1, baseReport.windowMeta.maxTeamGames || 82);

  const availableMonths = baseReport.windowMeta.availableMonths;

  // Keep date bounds & partial selections valid whenever season changes
  useEffect(() => {
    setWindowMode('season');
    setSplitFilter('all');
    setSelectedMonth('');
    if (seasonMinDate && seasonMaxDate) {
      const recentStart = shiftIsoDateDays(seasonMaxDate, -29);
      setDateFrom(recentStart > seasonMinDate ? recentStart : seasonMinDate);
      setDateTo(seasonMaxDate);
    } else {
      setDateFrom('');
      setDateTo('');
    }
  }, [seasonLabel, seasonMinDate, seasonMaxDate]);

  const activeFilter: StandingsWindowFilter = useMemo(() => {
    const base: StandingsWindowFilter =
      windowMode === 'lastN'
        ? { mode: 'lastN', lastN }
        : windowMode === 'dateRange'
        ? {
            mode: 'dateRange',
            dateFrom: dateFrom || seasonMinDate,
            dateTo: dateTo || seasonMaxDate,
          }
        : windowMode === 'month'
        ? {
            mode: 'month',
            month: selectedMonth || availableMonths[availableMonths.length - 1]?.key,
          }
        : windowMode === 'preAllStar'
        ? { mode: 'preAllStar' }
        : windowMode === 'postAllStar'
        ? { mode: 'postAllStar' }
        : { mode: 'season' };
    return { ...base, split: splitFilter };
  }, [
    windowMode,
    lastN,
    dateFrom,
    dateTo,
    seasonMinDate,
    seasonMaxDate,
    selectedMonth,
    availableMonths,
    splitFilter,
  ]);

  const activeReport = useMemo(() => {
    if (
      activeFilter.mode === 'season' &&
      (!activeFilter.split || activeFilter.split === 'all')
    ) {
      return baseReport;
    }
    return buildStandingsReport(teams, seasonLabel, activeFilter, baseReport);
  }, [teams, seasonLabel, activeFilter, baseReport]);

  const supportsPartial = activeTab === 'standings' || activeTab === 'interconf';
  const kpiReport = supportsPartial ? activeReport : baseReport;
  const isDateOrderInverted =
    windowMode === 'dateRange' && Boolean(dateFrom && dateTo && dateFrom > dateTo);
  const isEmptyPartialWindow =
    supportsPartial &&
    activeReport.windowMeta.isPartial &&
    activeReport.windowMeta.totalUniqueGames === 0;

  const eastLeader = kpiReport.east[0];
  const westLeader = kpiReport.west[0];
  const topDiv = kpiReport.divisions.rankings[0];

  const handleSelectLastN = (n: number) => {
    const clamped = Math.max(1, Math.min(maxTeamGames, Math.round(n)));
    setLastN(clamped);
    setLastNInput(String(clamped));
    setWindowMode('lastN');
  };

  const handleCustomLastNChange = (rawValue: string) => {
    setLastNInput(rawValue);
    const parsed = Number.parseInt(rawValue, 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      const clamped = Math.min(maxTeamGames, parsed);
      setLastN(clamped);
      setWindowMode('lastN');
    }
  };

  const handleCustomLastNBlur = () => {
    const parsed = Number.parseInt(lastNInput, 10);
    const safe = Number.isFinite(parsed) && parsed >= 1 ? Math.min(maxTeamGames, parsed) : lastN;
    setLastN(safe);
    setLastNInput(String(safe));
  };

  const handleOpenDateRange = () => {
    if (!dateFrom && seasonMinDate) {
      const recentStart = seasonMaxDate ? shiftIsoDateDays(seasonMaxDate, -29) : seasonMinDate;
      setDateFrom(recentStart > seasonMinDate ? recentStart : seasonMinDate);
    }
    if (!dateTo && seasonMaxDate) {
      setDateTo(seasonMaxDate);
    }
    setWindowMode('dateRange');
  };

  const handleSelectMonth = (monthKey: string) => {
    setSelectedMonth(monthKey);
    setWindowMode('month');
  };

  const handleResetWindow = () => {
    setWindowMode('season');
    setSplitFilter('all');
    setSelectedMonth('');
  };

  return (
    <div className="space-y-5">
      {/* Top Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] text-slate-400">
            Líder Conferencia Este
            {kpiReport.windowMeta.isPartial && (
              <span className="text-slate-500"> · {kpiReport.windowMeta.shortLabel}</span>
            )}
          </div>
          <div className="font-mono tabular-nums text-base sm:text-lg font-bold text-sky-300 mt-0.5 truncate">
            {eastLeader && eastLeader.gp > 0
              ? `${eastLeader.abbr} · ${eastLeader.wins}-${eastLeader.losses}`
              : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
            {eastLeader && eastLeader.gp > 0
              ? `Dif. ${eastLeader.diffAvg > 0 ? '+' : ''}${eastLeader.diffAvg.toFixed(1)} · vs >.500 ${eastLeader.vsOver500.label}`
              : 'Sin partidos en este tramo'}
          </div>
        </div>

        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] text-slate-400">
            Líder Conferencia Oeste
            {kpiReport.windowMeta.isPartial && (
              <span className="text-slate-500"> · {kpiReport.windowMeta.shortLabel}</span>
            )}
          </div>
          <div className="font-mono tabular-nums text-base sm:text-lg font-bold text-orange-300 mt-0.5 truncate">
            {westLeader && westLeader.gp > 0
              ? `${westLeader.abbr} · ${westLeader.wins}-${westLeader.losses}`
              : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
            {westLeader && westLeader.gp > 0
              ? `Dif. ${westLeader.diffAvg > 0 ? '+' : ''}${westLeader.diffAvg.toFixed(1)} · vs >.500 ${westLeader.vsOver500.label}`
              : 'Sin partidos en este tramo'}
          </div>
        </div>

        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] text-slate-400">
            Este vs Oeste ({kpiReport.interconference.totalGames} PJ)
          </div>
          <div className="font-mono tabular-nums text-base sm:text-lg font-bold text-slate-100 mt-0.5">
            <span className="text-sky-300">{kpiReport.interconference.eastWins}</span>
            <span className="text-slate-600 mx-1.5">-</span>
            <span className="text-orange-300">{kpiReport.interconference.westWins}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {kpiReport.interconference.totalGames === 0
              ? 'Sin duelos interconferencia'
              : kpiReport.interconference.eastWins >= kpiReport.interconference.westWins
              ? `Este lidera (${(kpiReport.interconference.eastWinPct * 100).toFixed(1)}%)`
              : `Oeste lidera (${(kpiReport.interconference.westWinPct * 100).toFixed(1)}%)`}
          </div>
        </div>

        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] text-slate-400">División más fuerte</div>
          <div className="font-display text-base sm:text-lg font-bold text-emerald-300 mt-0.5 truncate">
            {topDiv && topDiv.wins + topDiv.losses > 0 ? topDiv.division : '—'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            {topDiv && topDiv.wins + topDiv.losses > 0
              ? `${topDiv.wins}-${topDiv.losses} (${(topDiv.winPct * 100).toFixed(1)}%)`
              : 'Sin partidos en este tramo'}
          </div>
        </div>
      </div>

      {/* Main 3-Tab Navigation */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0D1526] border border-[#1E293B]">
        {resolvedSubmenus.visibleItems.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[38px] px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                active
                  ? 'bg-orange-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Partial Standings Window & Splits Bar (applies to Clasificación & Este vs Oeste / Divisiones) */}
      {supportsPartial && (
        <section
          aria-label="Selector de clasificación parcial y splits"
          className="bg-[#131C2E] border border-[#1E293B] rounded-xl px-3.5 py-3 space-y-2.5"
        >
          {/* Row 1: Time Window Presets (Season, Last N, Pre/Post All-Star, Custom Date Range) */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Base Season + Last-N Presets */}
              <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0B1120] border border-[#1E293B]">
                <button
                  type="button"
                  onClick={() => {
                    setWindowMode('season');
                    setSelectedMonth('');
                  }}
                  className={`min-h-[32px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    windowMode === 'season'
                      ? 'bg-orange-500 text-slate-950'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  Temporada completa
                </button>
                {LAST_N_PRESETS.map((n) => {
                  const isActive = windowMode === 'lastN' && lastN === n;
                  return (
                    <button
                      key={n}
                      type="button"
                      onClick={() => handleSelectLastN(n)}
                      className={`min-h-[32px] px-2.5 py-1 rounded-md text-xs font-mono tabular-nums font-semibold transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-orange-500 text-slate-950'
                          : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                      }`}
                    >
                      Últ. {n}
                    </button>
                  );
                })}
              </div>

              {/* Pre / Post All-Star Cutoffs */}
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0B1120] border border-[#1E293B]">
                <button
                  type="button"
                  onClick={() => setWindowMode('preAllStar')}
                  title={`Partidos disputados hasta el parón del All-Star (${baseReport.windowMeta.allStarCutoffDate})`}
                  className={`min-h-[32px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    windowMode === 'preAllStar'
                      ? 'bg-orange-500 text-slate-950'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  Pre All-Star
                </button>
                <button
                  type="button"
                  onClick={() => setWindowMode('postAllStar')}
                  title={`Partidos disputados tras el parón del All-Star (desde ${baseReport.windowMeta.allStarCutoffDate})`}
                  className={`min-h-[32px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    windowMode === 'postAllStar'
                      ? 'bg-orange-500 text-slate-950'
                      : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  Post All-Star
                </button>
              </div>

              {/* Free Last-X Numeric Input */}
              <div
                className={`inline-flex items-center gap-1.5 px-2.5 min-h-[40px] rounded-lg bg-[#0B1120] border text-xs transition-colors ${
                  windowMode === 'lastN' && !LAST_N_PRESETS.includes(lastN as 5 | 10 | 15 | 20)
                    ? 'border-orange-500/70 text-orange-300'
                    : 'border-[#1E293B] text-slate-300'
                }`}
              >
                <label htmlFor="standings-last-x" className="text-[11px] text-slate-400 whitespace-nowrap">
                  Últimos
                </label>
                <input
                  id="standings-last-x"
                  type="number"
                  min={1}
                  max={maxTeamGames}
                  value={lastNInput}
                  onFocus={() => {
                    if (windowMode !== 'lastN') setWindowMode('lastN');
                  }}
                  onChange={(e) => handleCustomLastNChange(e.target.value)}
                  onBlur={handleCustomLastNBlur}
                  aria-label="Número exacto de últimos partidos"
                  className="w-12 bg-[#131C2E] border border-[#24324A] rounded px-1.5 py-0.5 text-center font-mono tabular-nums text-xs font-semibold text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-400"
                />
                <span className="text-[11px] text-slate-400 whitespace-nowrap">PJ</span>
              </div>

              {/* Custom Date Range Toggle */}
              <button
                type="button"
                onClick={handleOpenDateRange}
                disabled={!seasonMinDate || !seasonMaxDate}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap disabled:opacity-40 ${
                  windowMode === 'dateRange'
                    ? 'bg-orange-500 text-slate-950 border-orange-500'
                    : 'bg-[#0B1120] text-slate-300 border-[#1E293B] hover:text-white hover:bg-[#182338]'
                }`}
              >
                <CalendarRange className="w-3.5 h-3.5 shrink-0" />
                <span>Fechas</span>
              </button>
            </div>

            {/* Quiet Unboxed Active Window Metadata + Reset */}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-400">
              <span className="font-semibold text-slate-200">
                {activeReport.windowMeta.label}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {activeReport.windowMeta.totalUniqueGames} partidos
              </span>
              {activeReport.windowMeta.isPartial && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-400">Δ Pos y Δ NetRtg vs general</span>
                  <button
                    type="button"
                    onClick={handleResetWindow}
                    className="inline-flex items-center gap-1 text-orange-300 hover:text-orange-200 font-semibold transition-colors whitespace-nowrap ml-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Restablecer</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Row 2: Calendar Months + Composable Situational Splits */}
          <div className="pt-2.5 border-t border-[#1E293B] flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            {/* Dynamic Calendar Months */}
            {availableMonths.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[11px] text-slate-400 mr-1 whitespace-nowrap">
                  Mes:
                </span>
                {availableMonths.map((m) => {
                  const active =
                    windowMode === 'month' && activeReport.windowMeta.month === m.key;
                  return (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => handleSelectMonth(m.key)}
                      title={`${m.fullLabel} (${m.gameCount} partidos)`}
                      className={`min-h-[28px] px-2.5 py-0.5 rounded-md text-xs font-mono font-semibold border transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-orange-500 text-slate-950 border-orange-500'
                          : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:text-white hover:bg-[#182338]'
                      }`}
                    >
                      {m.shortLabel}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Situational Splits (composable with any time window) */}
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[11px] text-slate-400 mr-1 whitespace-nowrap">
                Split:
              </span>
              {STANDINGS_SPLIT_OPTIONS.map((opt) => {
                const active = splitFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSplitFilter(opt.id)}
                    title={opt.description}
                    className={`min-h-[28px] px-2.5 py-0.5 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap ${
                      active
                        ? opt.id === 'all'
                          ? 'bg-[#182338] text-slate-100 border-[#334155]'
                          : 'bg-sky-500/20 text-sky-300 border-sky-400/55'
                        : 'bg-[#0B1120] border-[#1E293B] text-slate-400 hover:text-slate-100 hover:bg-[#182338]'
                    }`}
                  >
                    {opt.id === 'clutch' ? 'Clutch ≤5' : opt.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Date Range Picker Row */}
          {windowMode === 'dateRange' && (
            <div className="pt-2.5 border-t border-[#1E293B] flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label htmlFor="standings-date-from" className="text-[11px] text-slate-400 whitespace-nowrap">
                  Desde
                </label>
                <input
                  id="standings-date-from"
                  type="date"
                  min={seasonMinDate}
                  max={seasonMaxDate}
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="min-h-[34px] bg-[#0B1120] border border-[#24324A] rounded-lg px-2.5 py-1 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-400"
                />
              </div>

              <div className="flex items-center gap-2">
                <label htmlFor="standings-date-to" className="text-[11px] text-slate-400 whitespace-nowrap">
                  Hasta
                </label>
                <input
                  id="standings-date-to"
                  type="date"
                  min={seasonMinDate}
                  max={seasonMaxDate}
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="min-h-[34px] bg-[#0B1120] border border-[#24324A] rounded-lg px-2.5 py-1 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-400"
                />
              </div>

              {seasonMinDate && seasonMaxDate && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom(seasonMinDate);
                    setDateTo(seasonMaxDate);
                  }}
                  className="text-[11px] text-slate-400 hover:text-slate-200 underline underline-offset-2 whitespace-nowrap"
                >
                  Todo el rango ({seasonMinDate} a {seasonMaxDate})
                </button>
              )}

              {isDateOrderInverted && (
                <div className="flex items-center gap-2 text-[11px] text-amber-300">
                  <span>La fecha inicial es posterior a la final (aplicado en orden cronológico).</span>
                  <button
                    type="button"
                    onClick={() => {
                      const prevFrom = dateFrom;
                      setDateFrom(dateTo);
                      setDateTo(prevFrom);
                    }}
                    className="font-semibold underline underline-offset-2 hover:text-amber-200 whitespace-nowrap"
                  >
                    Invertir fechas
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Active Sub-Tab Body */}
      {isEmptyPartialWindow ? (
        <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-8 text-center space-y-3">
          <h3 className="font-display text-base font-bold text-slate-100">
            Sin partidos disputados en {activeReport.windowMeta.label}
          </h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            No se registraron encuentros oficiales dentro del intervalo seleccionado. Amplía las fechas o vuelve a la temporada completa para consultar la clasificación.
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={handleResetWindow}
              className="min-h-[38px] px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              Volver a temporada completa
            </button>
          </div>
        </section>
      ) : activeTab === 'standings' ? (
        <StandingsConferenceTab
          report={activeReport}
          experienceMode={experienceMode}
          watchlistIds={watchlistIds}
          onToggleWatchlist={onToggleWatchlist}
          onInspectTeam={(id) => onInspectEntity('team', id)}
        />
      ) : activeTab === 'interconf' ? (
        <EastWestDivisionsTab
          report={activeReport}
          onInspectTeam={(id) => onInspectEntity('team', id)}
        />
      ) : activeTab === 'playoffs' ? (
        <PlayoffsBracketSimulatorTab
          report={baseReport}
          onInspectTeam={(id) => onInspectEntity('team', id)}
          tradeScenario={tradeScenario}
          onReturnToTradeMachine={onReturnToTradeMachine}
          onClearTradeScenario={onClearTradeScenario}
        />
      ) : activeTab === 'lineal_titles' ? (
        <Suspense
          fallback={
            <div className="bg-white dark:bg-[#131C2E] border border-[#D5E0EC] dark:border-[#1E293B] rounded-xl p-8 text-center text-xs text-slate-600 dark:text-slate-400">
              Cargando evolución de Rey de la Pista y Patata Caliente…
            </div>
          }
        >
          <StandingsLinealTitlesTab
            teams={teams}
            players={players}
            experienceMode={experienceMode}
            onInspectTeam={(id) => onInspectEntity('team', id)}
            onInspectEntity={onInspectEntity}
          />
        </Suspense>
      ) : (
        <Suspense
          fallback={
            <div className="bg-white dark:bg-[#131C2E] border border-[#D5E0EC] dark:border-[#1E293B] rounded-xl p-8 text-center text-xs text-slate-600 dark:text-slate-400">
              Cargando Evaluador SOS Híbrido y Matriz de Fatiga…
            </div>
          }
        >
          <StandingsSosFatigueTab
            teams={teams}
            seasonLabel={seasonLabel}
            watchlistIds={watchlistIds}
            onToggleWatchlist={onToggleWatchlist}
            onInspectTeam={(id) => onInspectEntity('team', id)}
            initialFocusTeamAbbr={focusSosTeamAbbr}
          />
        </Suspense>
      )}
    </div>
  );
}
