import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { ArrowRight, Clock, Newspaper } from 'lucide-react';
import type { LeagueNewsPayload, NbaNewsItem, TeamSummary } from '../../types/nba';
import {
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
} from '../../utils/newsHubConfig';
import { TeamLogo } from '../NbaVisuals';

interface HomeNewsDigestBlockProps {
  newsData?: LeagueNewsPayload | null;
  newsLoading?: boolean;
  teams: TeamSummary[];
  watchlistIds: Set<string>;
  onlyWatchlist: boolean;
  activeTeamFilterAbbr?: string | null;
  limit: number;
  windowHours: number;
  newsHubConfig?: NewsHubConfig;
  onSelectNewsItem?: (item: NbaNewsItem) => void;
  onOpenNewsHub: () => void;
}

export const HomeNewsDigestBlock: React.FC<HomeNewsDigestBlockProps> = ({
  newsData,
  newsLoading,
  teams,
  watchlistIds,
  onlyWatchlist,
  activeTeamFilterAbbr,
  limit,
  windowHours,
  newsHubConfig = DEFAULT_NEWS_HUB_CONFIG,
  onSelectNewsItem,
  onOpenNewsHub,
}) => {
  const resolvedNewsConfig = useMemo(
    () => normalizeNewsHubConfig(newsHubConfig),
    [newsHubConfig]
  );
  const hoverTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current);
      }
    };
  }, []);

  const schedulePrefetch = useCallback((item: NbaNewsItem) => {
    void import('./NewsReadingDrawer');
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
    }
    hoverTimerRef.current = window.setTimeout(() => {
      prefetchNewsSummaryClient(item);
    }, 180);
  }, []);

  const cancelPrefetch = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  }, []);

  const teamIdByAbbr = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of teams) {
      map.set(t.abbreviation.toUpperCase(), t.id);
    }
    return map;
  }, [teams]);

  const { visibleItems, usedLeagueFallback } = useMemo(() => {
    const allowedRecordSet = new Set(resolvedNewsConfig.allowedRecordTypes);
    const allowedCatSet = new Set(resolvedNewsConfig.allTabCategories);

    const all = (newsData?.items || []).filter((it) => {
      if (!allowedCatSet.has(it.category)) return false;
      if (resolvedNewsConfig.hideGameRecaps && isGameRecapNewsItem(it)) return false;
      if (it.category === 'milestone') {
        return allowedRecordSet.has(inferNewsRecordType(it));
      }
      return true;
    });
    if (all.length === 0) {
      return { visibleItems: [] as NbaNewsItem[], usedLeagueFallback: false };
    }

    const nowMs = Date.now();
    const maxAgeMs = Math.max(24, windowHours) * 60 * 60 * 1000;
    const withinWindow = all.filter((it) => {
      const ms = Date.parse(it.publishedAt) || 0;
      return nowMs - ms <= maxAgeMs;
    });
    const basePool = withinWindow.length >= 3 ? withinWindow : all;

    let filtered = basePool;
    let appliedNarrowFilter = false;

    if (activeTeamFilterAbbr && activeTeamFilterAbbr !== 'ALL') {
      appliedNarrowFilter = true;
      filtered = filtered.filter((it) =>
        it.teamAbbrs.includes(activeTeamFilterAbbr.toUpperCase())
      );
    }

    if (onlyWatchlist && watchlistIds.size > 0) {
      appliedNarrowFilter = true;
      filtered = filtered.filter((it) => {
        for (const ent of it.entities) {
          if (watchlistIds.has(`${ent.type}:${ent.id}`)) return true;
        }
        for (const abbr of it.teamAbbrs) {
          const tid = teamIdByAbbr.get(abbr.toUpperCase());
          if (tid && watchlistIds.has(`team:${tid}`)) return true;
        }
        return false;
      });
    }

    const targetPool = filtered.length > 0 ? filtered : basePool;
    const usedFallback = appliedNarrowFilter && filtered.length === 0;

    // Pick editorially balanced top headlines for Portada
    const ranked = pickEditorialShowcase(
      targetPool,
      Math.max(3, Math.min(8, limit))
    );

    return { visibleItems: ranked, usedLeagueFallback: usedFallback };
  }, [
    newsData,
    resolvedNewsConfig,
    windowHours,
    activeTeamFilterAbbr,
    onlyWatchlist,
    watchlistIds,
    teamIdByAbbr,
    limit,
  ]);

  if (!newsLoading && visibleItems.length === 0) {
    return null;
  }

  const lead = visibleItems[0];
  const rest = visibleItems.slice(1);

  return (
    <section
      aria-label="Actualidad y Noticias NBA"
      className="rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#11192B] overflow-hidden"
    >
      {/* Header Bar */}
      <div className="px-4 sm:px-5 py-3 border-b border-slate-200/80 dark:border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-xs font-semibold text-orange-600 dark:text-amber-400">
            00.
          </span>
          <Newspaper className="w-4 h-4 text-orange-500 dark:text-amber-400 shrink-0" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
            Actualidad y Noticias NBA
          </h2>
          {usedLeagueFallback && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">
              · Mostrando portada general de la liga
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenNewsHub}
          className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 dark:text-amber-400 hover:text-orange-500 dark:hover:text-amber-300 transition-colors whitespace-nowrap shrink-0"
        >
          <span>Abrir Central de Noticias</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Loading Skeleton */}
      {newsLoading && visibleItems.length === 0 ? (
        <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 animate-pulse">
          <div className="lg:col-span-5 space-y-2.5">
            <div className="h-3 w-32 bg-slate-200 dark:bg-slate-800 rounded" />
            <div className="h-6 w-full bg-slate-200 dark:bg-slate-800 rounded" />
            <div className="h-4 w-5/6 bg-slate-200 dark:bg-slate-800 rounded" />
          </div>
          <div className="lg:col-span-7 space-y-2.5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-10 w-full bg-slate-200 dark:bg-slate-800 rounded" />
            ))}
          </div>
        </div>
      ) : lead ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-[#1E293B]">
          {/* Lead Highlight */}
          <article
            onClick={() => onSelectNewsItem?.(lead)}
            onMouseEnter={() => schedulePrefetch(lead)}
            onMouseLeave={cancelPrefetch}
            onFocus={() => schedulePrefetch(lead)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectNewsItem?.(lead);
              }
            }}
            className="lg:col-span-5 p-4 sm:p-5 cursor-pointer group hover:bg-slate-50/80 dark:hover:bg-[#152036] transition-colors flex flex-col justify-between gap-3"
          >
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]">
                {lead.impactTier === 'breaking' && (
                  <>
                    <span className="font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                      Última hora
                    </span>
                    <span className="text-slate-400 dark:text-slate-600">·</span>
                  </>
                )}
                <span
                  className={`font-semibold uppercase tracking-[0.07em] ${
                    getNewsCategoryMeta(lead.category).textClass
                  }`}
                >
                  {getNewsCategoryMeta(lead.category).shortLabelEs}
                </span>
                <span className="text-slate-400 dark:text-slate-600">·</span>
                <span className="text-slate-500 dark:text-slate-400">{lead.sourceName}</span>
                <span className="text-slate-400 dark:text-slate-600">·</span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {formatNewsRelativeTimeEs(lead.publishedAt)}
                </span>
              </div>

              <h3 className="w-full font-display text-lg font-bold leading-snug text-slate-950 dark:text-slate-50 group-hover:text-orange-600 dark:group-hover:text-amber-400 transition-colors">
                {lead.headlineEs}
              </h3>

              <p className="w-full text-xs leading-relaxed text-slate-600 dark:text-slate-300 line-clamp-3">
                {lead.summaryEs}
              </p>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5 min-w-0">
                {lead.teamAbbrs.slice(0, 3).map((ab) => (
                  <TeamLogo key={ab} abbr={ab} size="xs" />
                ))}
                {lead.entities[0] && (
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
                    {lead.entities[0].name}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-semibold text-orange-600 dark:text-amber-400 whitespace-nowrap">
                Leer resumen →
              </span>
            </div>
          </article>

          {/* Compact Chronological Headlines */}
          <div className="lg:col-span-7 divide-y divide-slate-200/80 dark:divide-[#1E293B]">
            {rest.map((item) => {
              const cat = getNewsCategoryMeta(item.category);
              return (
                <article
                  key={item.id}
                  onClick={() => onSelectNewsItem?.(item)}
                  onMouseEnter={() => schedulePrefetch(item)}
                  onMouseLeave={cancelPrefetch}
                  onFocus={() => schedulePrefetch(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectNewsItem?.(item);
                    }
                  }}
                  className="px-4 sm:px-5 py-3 cursor-pointer group hover:bg-slate-50/80 dark:hover:bg-[#152036] transition-colors flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]">
                      <span className={`font-semibold uppercase tracking-[0.07em] ${cat.textClass}`}>
                        {cat.shortLabelEs}
                      </span>
                      <span className="text-slate-400 dark:text-slate-600">·</span>
                      <span className="text-slate-500 dark:text-slate-400">{item.sourceName}</span>
                      <span className="text-slate-400 dark:text-slate-600">·</span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatNewsRelativeTimeEs(item.publishedAt)}
                      </span>
                    </div>

                    <h4 className="w-full text-[13.5px] font-semibold leading-snug text-slate-900 dark:text-slate-100 group-hover:text-orange-600 dark:group-hover:text-amber-400 transition-colors">
                      {item.headlineEs}
                    </h4>
                  </div>

                  {item.teamAbbrs[0] && (
                    <div className="pt-0.5 shrink-0">
                      <TeamLogo abbr={item.teamAbbrs[0]} size="xs" />
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
};

export default HomeNewsDigestBlock;
