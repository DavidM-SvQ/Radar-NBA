import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronRight,
  Clock,
  Newspaper,
  RefreshCw,
  RotateCcw,
  Search,
  Star,
} from 'lucide-react';
import type {
  LeagueNewsPayload,
  NbaNewsCategory,
  NbaNewsImpactTier,
  NbaNewsItem,
  TeamSummary,
} from '../../types/nba';
import {
  formatNewsDayHeadingEs,
  formatNewsRelativeTimeEs,
  getNewsCategoryMeta,
  prefetchNewsSummaryClient,
} from '../../utils/newsClient';
import {
  inferNewsRecordType,
  isGameRecapNewsItem,
  pickEditorialShowcase,
} from '../../utils/newsEngine';
import {
  DEFAULT_NEWS_HUB_CONFIG,
  normalizeNewsHubConfig,
  type NewsHubConfig,
  type NewsImpactOption,
  type NewsWindowOption,
} from '../../utils/newsHubConfig';
import { TeamLogo } from '../NbaVisuals';

interface NewsHubViewProps {
  data: LeagueNewsPayload | null;
  loading: boolean;
  error: string | null;
  teams: TeamSummary[];
  watchlistIds: Set<string>;
  newsHubConfig?: NewsHubConfig;
  onRefresh: () => void;
  onSelectNewsItem: (item: NbaNewsItem) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
}

type WindowFilter = NewsWindowOption;
type ImpactFilter = NewsImpactOption;

function itemMatchesWatchlist(
  item: NbaNewsItem,
  watchlistIds: Set<string>,
  teamIdByAbbr: Map<string, string>
): boolean {
  if (watchlistIds.size === 0) return false;
  for (const ent of item.entities) {
    const key = `${ent.type}:${ent.id}`;
    if (watchlistIds.has(key)) return true;
    if (ent.type === 'team' && ent.teamAbbr) {
      const tid = teamIdByAbbr.get(ent.teamAbbr.toUpperCase());
      if (tid && watchlistIds.has(`team:${tid}`)) return true;
    }
  }
  for (const abbr of item.teamAbbrs) {
    const tid = teamIdByAbbr.get(abbr.toUpperCase());
    if (tid && watchlistIds.has(`team:${tid}`)) return true;
  }
  return false;
}

const LeadImageOrCover: React.FC<{ item: NbaNewsItem }> = ({ item }) => {
  const [failed, setFailed] = useState(false);
  const catMeta = getNewsCategoryMeta(item.category);
  const primaryTeam = item.teamAbbrs[0] || item.entities.find((e) => e.teamAbbr)?.teamAbbr;

  if (item.imageUrl && !failed) {
    return (
      <div className="relative w-full h-56 sm:h-64 lg:h-full min-h-[240px] overflow-hidden rounded-lg bg-slate-200 dark:bg-slate-900">
        <img
          src={item.imageUrl}
          alt={item.imageAlt || item.headlineEs}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.02]"
        />
      </div>
    );
  }

  return (
    <div className="relative w-full h-56 sm:h-64 lg:h-full min-h-[240px] rounded-lg border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-slate-100 via-white to-slate-100 dark:from-[#0E182D] dark:via-[#111E36] dark:to-[#0A1222] flex flex-col items-center justify-center p-6 text-center gap-3">
      {primaryTeam ? (
        <div className="flex items-center gap-4">
          <TeamLogo abbr={primaryTeam} size="xl" />
          {item.teamAbbrs[1] && <TeamLogo abbr={item.teamAbbrs[1]} size="xl" />}
        </div>
      ) : (
        <Newspaper className="w-12 h-12 text-orange-500/70" />
      )}
      <div className="space-y-0.5">
        <div className={`text-xs font-bold uppercase tracking-[0.12em] ${catMeta.textClass}`}>
          {catMeta.labelEs}
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400">
          {item.sourceName}
        </div>
      </div>
    </div>
  );
};

const RowThumb: React.FC<{ item: NbaNewsItem }> = ({ item }) => {
  const [failed, setFailed] = useState(false);
  const primaryTeam = item.teamAbbrs[0];

  if (item.imageUrl && !failed) {
    return (
      <img
        src={item.imageUrl}
        alt={item.imageAlt || item.headlineEs}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="hidden sm:block w-24 h-16 rounded-md object-cover object-top shrink-0 border border-slate-200 dark:border-slate-800"
      />
    );
  }
  if (primaryTeam) {
    return (
      <div className="hidden sm:flex w-16 h-16 rounded-md border border-slate-200/80 dark:border-slate-800/80 bg-slate-50 dark:bg-[#0D1526] items-center justify-center shrink-0">
        <TeamLogo abbr={primaryTeam} size="md" />
      </div>
    );
  }
  return null;
};

export const NewsHubView: React.FC<NewsHubViewProps> = ({
  data,
  loading,
  error,
  teams,
  watchlistIds,
  newsHubConfig = DEFAULT_NEWS_HUB_CONFIG,
  onRefresh,
  onSelectNewsItem,
  onInspectEntity,
}) => {
  const resolvedConfig = useMemo(
    () => normalizeNewsHubConfig(newsHubConfig),
    [newsHubConfig]
  );

  const [selectedCategory, setSelectedCategory] = useState<'all' | NbaNewsCategory>('all');
  const [windowFilter, setWindowFilter] = useState<WindowFilter>(resolvedConfig.defaultWindow);
  const [userPickedWindow, setUserPickedWindow] = useState(false);
  const [impactFilter, setImpactFilter] = useState<ImpactFilter>(resolvedConfig.defaultImpact);
  const [selectedTeam, setSelectedTeam] = useState<string>(resolvedConfig.defaultTeam);
  const [hideGameRecaps, setHideGameRecaps] = useState<boolean>(resolvedConfig.hideGameRecaps);
  const [onlyMyNba, setOnlyMyNba] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const hoverPrefetchTimerRef = useRef<number | null>(null);

  // Preload the reading drawer chunk immediately when entering Central de Noticias
  useEffect(() => {
    void import('./NewsReadingDrawer');
    return () => {
      if (hoverPrefetchTimerRef.current !== null) {
        window.clearTimeout(hoverPrefetchTimerRef.current);
      }
    };
  }, []);

  const scheduleSummaryPrefetch = useCallback((item: NbaNewsItem) => {
    if (hoverPrefetchTimerRef.current !== null) {
      window.clearTimeout(hoverPrefetchTimerRef.current);
    }
    hoverPrefetchTimerRef.current = window.setTimeout(() => {
      prefetchNewsSummaryClient(item);
    }, 180);
  }, []);

  const cancelSummaryPrefetch = useCallback(() => {
    if (hoverPrefetchTimerRef.current !== null) {
      window.clearTimeout(hoverPrefetchTimerRef.current);
      hoverPrefetchTimerRef.current = null;
    }
  }, []);

  // Sync defaults whenever Zona Admin updates the News Hub configuration
  useEffect(() => {
    setWindowFilter(resolvedConfig.defaultWindow);
    setUserPickedWindow(false);
    setImpactFilter(resolvedConfig.defaultImpact);
    setSelectedTeam(resolvedConfig.defaultTeam);
    setHideGameRecaps(resolvedConfig.hideGameRecaps);
  }, [
    resolvedConfig.updatedAt,
    resolvedConfig.defaultWindow,
    resolvedConfig.defaultImpact,
    resolvedConfig.defaultTeam,
    resolvedConfig.hideGameRecaps,
  ]);

  const teamIdByAbbr = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of teams) {
      map.set(t.abbreviation.toUpperCase(), t.id);
    }
    return map;
  }, [teams]);

  const sortedTeams = useMemo(
    () => [...teams].sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [teams]
  );

  const allowedRecordTypeSet = useMemo(
    () => new Set(resolvedConfig.allowedRecordTypes),
    [resolvedConfig.allowedRecordTypes]
  );

  const allTabCategorySet = useMemo(
    () => new Set(resolvedConfig.allTabCategories),
    [resolvedConfig.allTabCategories]
  );

  const items = data?.items || [];

  // Apply Admin selective Récords filter first so archive & tab counters reflect configured editorial scope
  const eligibleItems = useMemo(() => {
    return items.filter((item) => {
      if (item.category !== 'milestone') return true;
      const recType = inferNewsRecordType(item);
      return allowedRecordTypeSet.has(recType);
    });
  }, [items, allowedRecordTypeSet]);

  // If the default window (e.g. 24h) has 0 items on an off-day or archived fallback,
  // automatically widen to the narrowest window that contains news (unless user manually chose one).
  useEffect(() => {
    if (userPickedWindow || eligibleItems.length === 0) return;
    const nowMs = Date.now();
    const order: WindowFilter[] = ['24h', '72h', '7d', '30d'];
    const windowMsMap: Record<WindowFilter, number> = {
      '24h': 24 * 60 * 60 * 1000,
      '72h': 72 * 60 * 60 * 1000,
      '7d': 7 * 24 * 60 * 60 * 1000,
      '30d': 30 * 24 * 60 * 60 * 1000,
    };
    const currentIdx = Math.max(0, order.indexOf(windowFilter));
    const currentHasAny = eligibleItems.some(
      (it) => nowMs - (Date.parse(it.publishedAt) || 0) <= windowMsMap[windowFilter]
    );
    if (currentHasAny) return;
    for (let i = currentIdx + 1; i < order.length; i += 1) {
      const candidate = order[i];
      if (
        eligibleItems.some(
          (it) => nowMs - (Date.parse(it.publishedAt) || 0) <= windowMsMap[candidate]
        )
      ) {
        setWindowFilter(candidate);
        return;
      }
    }
  }, [eligibleItems, windowFilter, userPickedWindow]);

  // Apply all non-category filters (window, relevance, team, Solo Mi NBA, search)
  // before game-recap toggle so we also know how many recaps are hidden.
  const preRecapFilteredItems = useMemo(() => {
    const nowMs = Date.now();
    const maxAgeMs =
      windowFilter === '24h'
        ? 24 * 60 * 60 * 1000
        : windowFilter === '72h'
        ? 72 * 60 * 60 * 1000
        : windowFilter === '7d'
        ? 7 * 24 * 60 * 60 * 1000
        : 30 * 24 * 60 * 60 * 1000;

    const q = searchQuery.trim().toLowerCase();

    return eligibleItems.filter((item) => {
      const pubMs = Date.parse(item.publishedAt) || 0;
      if (nowMs - pubMs > maxAgeMs) return false;
      if (impactFilter === 'breaking' && item.impactTier !== 'breaking') return false;
      if (
        impactFilter === 'featured' &&
        item.impactTier !== 'breaking' &&
        item.impactTier !== 'featured'
      ) {
        return false;
      }
      if (selectedTeam !== 'ALL' && !item.teamAbbrs.includes(selectedTeam)) return false;
      if (onlyMyNba && !itemMatchesWatchlist(item, watchlistIds, teamIdByAbbr)) {
        return false;
      }
      if (q) {
        const hay = `${item.headlineEs} ${item.summaryEs} ${item.sourceName} ${item.teamAbbrs.join(' ')} ${item.entities.map((e) => e.name).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    eligibleItems,
    windowFilter,
    impactFilter,
    selectedTeam,
    onlyMyNba,
    searchQuery,
    watchlistIds,
    teamIdByAbbr,
  ]);

  const hiddenRecapsCount = useMemo(
    () => preRecapFilteredItems.filter((item) => isGameRecapNewsItem(item)).length,
    [preRecapFilteredItems]
  );

  const baseFilteredItems = useMemo(() => {
    if (!hideGameRecaps) return preRecapFilteredItems;
    return preRecapFilteredItems.filter((item) => !isGameRecapNewsItem(item));
  }, [preRecapFilteredItems, hideGameRecaps]);

  // Dynamic category tab counts reflecting the active filters
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: 0 };
    for (const cat of resolvedConfig.tabOrder) counts[cat] = 0;
    for (const it of baseFilteredItems) {
      counts[it.category] = (counts[it.category] || 0) + 1;
      if (allTabCategorySet.has(it.category)) {
        counts.all += 1;
      }
    }
    return counts;
  }, [baseFilteredItems, resolvedConfig.tabOrder, allTabCategorySet]);

  const filteredItems = useMemo(() => {
    if (selectedCategory === 'all') {
      return baseFilteredItems.filter((item) => allTabCategorySet.has(item.category));
    }
    return baseFilteredItems.filter((item) => item.category === selectedCategory);
  }, [baseFilteredItems, selectedCategory, allTabCategorySet]);

  // Dynamic header KPI counters based on active view & filters
  const dynamicStats = useMemo(() => {
    const sourcesSet = new Set<string>();
    let breakingCount = 0;
    for (const it of filteredItems) {
      if (it.sourceName) sourcesSet.add(it.sourceName);
      if (it.impactTier === 'breaking') breakingCount += 1;
    }
    return {
      visibleCount: filteredItems.length,
      breakingCount,
      sourcesCount: sourcesSet.size,
      archiveCount: eligibleItems.length,
    };
  }, [filteredItems, eligibleItems.length]);

  const hasActiveFilters =
    selectedCategory !== 'all' ||
    windowFilter !== resolvedConfig.defaultWindow ||
    impactFilter !== resolvedConfig.defaultImpact ||
    selectedTeam !== resolvedConfig.defaultTeam ||
    hideGameRecaps !== resolvedConfig.hideGameRecaps ||
    onlyMyNba ||
    searchQuery.trim().length > 0;

  const resetFilters = (expandWindowIfEmpty = false) => {
    setSelectedCategory('all');
    if (expandWindowIfEmpty && eligibleItems.length > 0) {
      const nowMs = Date.now();
      const defaultMaxMs =
        resolvedConfig.defaultWindow === '24h'
          ? 24 * 60 * 60 * 1000
          : resolvedConfig.defaultWindow === '72h'
          ? 72 * 60 * 60 * 1000
          : resolvedConfig.defaultWindow === '7d'
          ? 7 * 24 * 60 * 60 * 1000
          : 30 * 24 * 60 * 60 * 1000;
      const defaultHasItems = eligibleItems.some(
        (it) => nowMs - (Date.parse(it.publishedAt) || 0) <= defaultMaxMs
      );
      setWindowFilter(defaultHasItems ? resolvedConfig.defaultWindow : '30d');
      setUserPickedWindow(!defaultHasItems);
    } else {
      setWindowFilter(resolvedConfig.defaultWindow);
      setUserPickedWindow(false);
    }
    setImpactFilter(resolvedConfig.defaultImpact);
    setSelectedTeam(resolvedConfig.defaultTeam);
    setHideGameRecaps(resolvedConfig.hideGameRecaps);
    setOnlyMyNba(false);
    setSearchQuery('');
  };

  // Tier 1: Lead Story, Tier 2: Featured 3, Tier 3: Chronological by day
  const { leadStory, secondaryStories, dayGroups } = useMemo(() => {
    if (filteredItems.length === 0) {
      return {
        leadStory: null as NbaNewsItem | null,
        secondaryStories: [] as NbaNewsItem[],
        dayGroups: [] as Array<{ dateIso: string; items: NbaNewsItem[] }>,
      };
    }

    const showcase = pickEditorialShowcase(filteredItems, 4);
    const lead = showcase[0];
    const secondary = showcase.slice(1, 4);
    const showcaseIds = new Set(showcase.map((s) => s.id));
    const chronological = filteredItems.filter((i) => !showcaseIds.has(i.id));

    const groupsMap = new Map<string, NbaNewsItem[]>();
    for (const item of chronological) {
      const list = groupsMap.get(item.dateIso) || [];
      list.push(item);
      groupsMap.set(item.dateIso, list);
    }

    const groups = Array.from(groupsMap.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([dateIso, groupItems]) => ({ dateIso, items: groupItems }));

    return {
      leadStory: lead,
      secondaryStories: secondary,
      dayGroups: groups,
    };
  }, [filteredItems]);

  return (
    <div className="space-y-6">
      {/* Editorial Header */}
      <header className="pb-4 border-b border-slate-200 dark:border-slate-800/90 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-orange-600 dark:text-amber-400">
            <Newspaper className="w-4 h-4 shrink-0" />
            <span>Edición Diaria · Temporada {data?.season || '2026-27'}</span>
          </div>
          <h1 className="w-full font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-slate-50">
            Central de Noticias NBA
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
            Actualidad internacional en español, mercado de fichajes y traspasos, rumores de despachos, nuevas lesiones y cambios DTD, récords selectos y previas tácticas.
          </p>
        </div>

        {/* Dynamic Unboxed KPI Strip + Refresh */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 shrink-0">
          {data && (
            <div className="flex items-center gap-4 text-xs">
              <div>
                <div className="font-mono tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
                  {dynamicStats.visibleCount}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  En vista ({windowFilter})
                </div>
              </div>
              <div className="h-7 w-px bg-slate-200 dark:bg-slate-800" />
              <div>
                <div className="font-mono tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
                  {dynamicStats.breakingCount}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Última hora
                </div>
              </div>
              <div className="h-7 w-px bg-slate-200 dark:bg-slate-800" />
              <div>
                <div className="font-mono tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
                  {dynamicStats.sourcesCount}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Fuentes activas
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#10182B] text-slate-700 dark:text-slate-200 hover:border-orange-500/60 hover:text-orange-600 dark:hover:text-amber-400 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
        </div>
      </header>

      {/* Category Tabs + Compact Filter Controls */}
      <div className="space-y-3">
        <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-slate-200 dark:border-slate-800/80">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            title="Combina las categorías activadas en Zona Admin para la vista Todas."
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              selectedCategory === 'all'
                ? 'border-orange-500 text-orange-600 dark:text-amber-400'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Todas <span className="font-mono tabular-nums opacity-70 ml-1">{categoryCounts.all}</span>
          </button>
          {resolvedConfig.tabOrder.map((cat) => {
            const meta = getNewsCategoryMeta(cat);
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                title={meta.descriptionEs}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-orange-500 text-orange-600 dark:text-amber-400'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {meta.shortLabelEs}{' '}
                <span className="font-mono tabular-nums opacity-70 ml-1">
                  {categoryCounts[cat] || 0}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Search */}
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar jugador, equipo o tema..."
              aria-label="Buscar noticias NBA"
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-orange-500"
            />
          </div>

          {/* Window */}
          <div className="inline-flex items-center p-0.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526]">
            {(['24h', '72h', '7d', '30d'] as WindowFilter[]).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => {
                  setWindowFilter(w);
                  setUserPickedWindow(true);
                }}
                className={`px-2.5 py-1 text-[11px] font-mono tabular-nums rounded-md transition-colors ${
                  windowFilter === w
                    ? 'bg-orange-500 text-white dark:text-slate-950 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {w}
              </button>
            ))}
          </div>

          {/* Impact */}
          <select
            value={impactFilter}
            onChange={(e) => setImpactFilter(e.target.value as ImpactFilter)}
            aria-label="Filtrar por relevancia"
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] text-slate-700 dark:text-slate-200 focus:outline-none focus:border-orange-500"
          >
            <option value="all">Toda relevancia</option>
            <option value="breaking">Solo Última hora</option>
            <option value="featured">Destacadas y Última hora</option>
          </select>

          {/* Team */}
          <select
            value={selectedTeam}
            onChange={(e) => setSelectedTeam(e.target.value)}
            aria-label="Filtrar por equipo NBA"
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] text-slate-700 dark:text-slate-200 focus:outline-none focus:border-orange-500"
          >
            <option value="ALL">Todos los equipos</option>
            {sortedTeams.map((t) => (
              <option key={t.id} value={t.abbreviation}>
                {t.abbreviation} · {t.name}
              </option>
            ))}
          </select>

          {/* Ocultar reportes de partido externos */}
          <button
            type="button"
            role="checkbox"
            aria-checked={hideGameRecaps}
            onClick={() => setHideGameRecaps((v) => !v)}
            title="Oculta crónicas y reportes de resultado de partido externos (ESPN/CBS), ya cubiertos por el motor propio de Analizador de Jornadas."
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
              hideGameRecaps
                ? 'bg-orange-500/12 border-orange-500/45 text-orange-700 dark:text-amber-300'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] text-slate-600 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-600'
            }`}
          >
            <span
              className={`w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 transition-colors ${
                hideGameRecaps
                  ? 'bg-orange-500 border-orange-500 text-white dark:text-slate-950'
                  : 'border-slate-400 dark:border-slate-600 bg-transparent'
              }`}
            >
              {hideGameRecaps && <Check className="w-2.5 h-2.5 stroke-[3]" />}
            </span>
            <span>Ocultar reportes de partido</span>
            {hideGameRecaps && hiddenRecapsCount > 0 && (
              <span className="font-mono tabular-nums text-[11px] opacity-75">
                ({hiddenRecapsCount})
              </span>
            )}
          </button>

          {/* Solo Mi NBA */}
          {watchlistIds.size > 0 && (
            <button
              type="button"
              onClick={() => setOnlyMyNba((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                onlyMyNba
                  ? 'bg-amber-500/15 border-amber-500/50 text-amber-600 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] text-slate-600 dark:text-slate-300 hover:border-amber-400/50'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${onlyMyNba ? 'fill-current' : ''}`} />
              <span>Solo Mi NBA</span>
            </button>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => resetFilters(false)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-500 hover:text-orange-500 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restablecer</span>
            </button>
          )}
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && items.length === 0 ? (
        <div className="space-y-6 animate-pulse">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526]">
            <div className="lg:col-span-5 h-60 rounded-lg bg-slate-200 dark:bg-slate-800" />
            <div className="lg:col-span-7 space-y-3 py-2">
              <div className="h-3 w-40 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-8 w-full bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-8 w-4/5 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-4 w-full bg-slate-200 dark:bg-slate-800 rounded mt-4" />
              <div className="h-4 w-3/4 bg-slate-200 dark:bg-slate-800 rounded" />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-36 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-4 space-y-2.5"
              >
                <div className="h-3 w-28 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="h-5 w-full bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="h-4 w-5/6 bg-slate-200 dark:bg-slate-800 rounded" />
              </div>
            ))}
          </div>
        </div>
      ) : error && items.length === 0 ? (
        <div className="p-8 rounded-xl border border-rose-500/30 bg-rose-500/5 text-center space-y-3">
          <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">{error}</p>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-orange-500 text-white dark:text-slate-950"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reintentar carga</span>
          </button>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] text-center space-y-3">
          <Newspaper className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              No hay noticias que coincidan con estos filtros
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Prueba ampliando la ventana temporal o restableciendo el filtro de equipo o Mi NBA.
            </p>
          </div>
          <button
            type="button"
            onClick={() => resetFilters(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-orange-500 text-white dark:text-slate-950"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Ver todas las noticias</span>
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {/* TIER 1: LEAD STORY (APERTURA EDITORIAL) */}
          {leadStory && (
            <article
              onClick={() => onSelectNewsItem(leadStory)}
              onMouseEnter={() => scheduleSummaryPrefetch(leadStory)}
              onMouseLeave={cancelSummaryPrefetch}
              onFocus={() => scheduleSummaryPrefetch(leadStory)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectNewsItem(leadStory);
                }
              }}
              className="group cursor-pointer rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1628] hover:border-orange-400/60 transition-colors p-4 sm:p-6"
            >
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-stretch">
                <div className="lg:col-span-5">
                  <LeadImageOrCover item={leadStory} />
                </div>

                <div className="lg:col-span-7 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    {/* Unboxed Metadata Line */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      {leadStory.impactTier === 'breaking' && (
                        <>
                          <span className="font-bold uppercase tracking-[0.08em] text-rose-600 dark:text-rose-400">
                            Última hora
                          </span>
                          <span className="text-slate-400 dark:text-slate-600">·</span>
                        </>
                      )}
                      <span
                        className={`font-semibold uppercase tracking-[0.08em] ${
                          getNewsCategoryMeta(leadStory.category).textClass
                        }`}
                      >
                        {getNewsCategoryMeta(leadStory.category).labelEs}
                      </span>
                      <span className="text-slate-400 dark:text-slate-600">·</span>
                      <span className="font-medium text-slate-600 dark:text-slate-300">
                        {leadStory.sourceName}
                      </span>
                      <span className="text-slate-400 dark:text-slate-600">·</span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatNewsRelativeTimeEs(leadStory.publishedAt)}
                      </span>
                    </div>

                    <h2 className="w-full font-display text-2xl sm:text-3xl font-bold leading-[1.18] tracking-tight text-slate-950 dark:text-slate-50 group-hover:text-orange-600 dark:group-hover:text-amber-400 transition-colors">
                      {leadStory.headlineEs}
                    </h2>

                    <p className="w-full text-sm sm:text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
                      {leadStory.summaryEs}
                    </p>
                  </div>

                  {/* Footer: Entities + Read CTA */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {leadStory.entities.slice(0, 4).map((ent) => (
                        <button
                          key={`${ent.type}-${ent.id}`}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onInspectEntity(ent.type, ent.id);
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-orange-600 dark:hover:text-amber-400 transition-colors"
                        >
                          {ent.teamAbbr && <TeamLogo abbr={ent.teamAbbr} size="xs" />}
                          <span>{ent.name}</span>
                        </button>
                      ))}
                    </div>

                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 dark:text-amber-400">
                      <span>Leer informe y contexto</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </div>
            </article>
          )}

          {/* TIER 2: SECONDARY FEATURED GRID (2–3 STORIES) */}
          {secondaryStories.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
                Destacadas de la jornada
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {secondaryStories.map((story) => {
                  const cat = getNewsCategoryMeta(story.category);
                  return (
                    <article
                      key={story.id}
                      onClick={() => onSelectNewsItem(story)}
                      onMouseEnter={() => scheduleSummaryPrefetch(story)}
                      onMouseLeave={cancelSummaryPrefetch}
                      onFocus={() => scheduleSummaryPrefetch(story)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectNewsItem(story);
                        }
                      }}
                      className="group cursor-pointer rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1628] hover:border-orange-400/60 transition-colors p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]">
                          <span className={`font-semibold uppercase tracking-[0.07em] ${cat.textClass}`}>
                            {cat.shortLabelEs}
                          </span>
                          <span className="text-slate-400 dark:text-slate-600">·</span>
                          <span className="text-slate-500 dark:text-slate-400 truncate">
                            {story.sourceName}
                          </span>
                          <span className="text-slate-400 dark:text-slate-600">·</span>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {formatNewsRelativeTimeEs(story.publishedAt)}
                          </span>
                        </div>

                        <h4 className="w-full font-display text-base font-bold leading-snug text-slate-950 dark:text-slate-50 group-hover:text-orange-600 dark:group-hover:text-amber-400 transition-colors">
                          {story.headlineEs}
                        </h4>

                        <p className="w-full text-xs leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-3">
                          {story.summaryEs}
                        </p>
                      </div>

                      <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {story.teamAbbrs.slice(0, 3).map((ab) => (
                            <TeamLogo key={ab} abbr={ab} size="xs" />
                          ))}
                          {story.entities[0] && (
                            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
                              {story.entities[0].name}
                            </span>
                          )}
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-orange-500 shrink-0" />
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* TIER 3: CHRONOLOGICAL TIMELINE GROUPED BY DAY */}
          {dayGroups.length > 0 && (
            <section className="space-y-6">
              {dayGroups.map((group) => (
                <div key={group.dateIso} className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
                    <h3 className="text-xs font-bold uppercase tracking-[0.1em] text-slate-700 dark:text-slate-300">
                      {formatNewsDayHeadingEs(group.dateIso)}
                    </h3>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {group.items.length} {group.items.length === 1 ? 'noticia' : 'noticias'}
                    </span>
                  </div>

                  <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] overflow-hidden">
                    {group.items.map((item) => {
                      const cat = getNewsCategoryMeta(item.category);
                      return (
                        <article
                          key={item.id}
                          onClick={() => onSelectNewsItem(item)}
                          onMouseEnter={() => scheduleSummaryPrefetch(item)}
                          onMouseLeave={cancelSummaryPrefetch}
                          onFocus={() => scheduleSummaryPrefetch(item)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSelectNewsItem(item);
                            }
                          }}
                          className="group cursor-pointer px-4 sm:px-5 py-4 hover:bg-slate-50 dark:hover:bg-[#121D34] transition-colors flex items-start justify-between gap-4"
                        >
                          <div className="flex-1 min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                              {item.impactTier === 'breaking' && (
                                <>
                                  <span className="font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                                    Última hora
                                  </span>
                                  <span className="text-slate-400 dark:text-slate-600">·</span>
                                </>
                              )}
                              <span className={`font-semibold uppercase tracking-[0.07em] ${cat.textClass}`}>
                                {cat.shortLabelEs}
                              </span>
                              <span className="text-slate-400 dark:text-slate-600">·</span>
                              <span className="text-slate-500 dark:text-slate-400">
                                {item.sourceName}
                              </span>
                              <span className="text-slate-400 dark:text-slate-600">·</span>
                              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {formatNewsRelativeTimeEs(item.publishedAt)}
                              </span>
                            </div>

                            <h4 className="w-full font-display text-[15px] sm:text-base font-bold leading-snug text-slate-950 dark:text-slate-100 group-hover:text-orange-600 dark:group-hover:text-amber-400 transition-colors">
                              {item.headlineEs}
                            </h4>

                            <p className="w-full text-xs leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-2">
                              {item.summaryEs}
                            </p>

                            {item.entities.length > 0 && (
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
                                {item.entities.slice(0, 3).map((ent) => (
                                  <button
                                    key={`${ent.type}-${ent.id}`}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onInspectEntity(ent.type, ent.id);
                                    }}
                                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-orange-600 dark:hover:text-amber-400 transition-colors"
                                  >
                                    {ent.teamAbbr && <TeamLogo abbr={ent.teamAbbr} size="xs" />}
                                    <span>{ent.name}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          <RowThumb item={item} />
                        </article>
                      );
                    })}
                  </div>
                </div>
              ))}
            </section>
          )}
        </div>
      )}
    </div>
  );
};

export default NewsHubView;
