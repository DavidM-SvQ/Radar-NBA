import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  Clock,
  ExternalLink,
  HeartPulse,
  ListOrdered,
  Newspaper,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import type {
  ActiveSection,
  NbaNewsItem,
  PlayerSummary,
  TeamSummary,
} from '../../types/nba';
import {
  formatNewsDayHeadingEs,
  formatNewsRelativeTimeEs,
  getNewsCategoryMeta,
  peekCachedNewsSummary,
  shouldAutoSummarizeNewsItem,
  summarizeNewsItemClient,
} from '../../utils/newsClient';
import {
  computePlayerHeadlineAverages,
  normalizeTextKey,
} from '../../utils/newsEngine';
import { PlayerAvatar, TeamLogo } from '../NbaVisuals';

interface NewsReadingDrawerProps {
  item: NbaNewsItem | null;
  players: PlayerSummary[];
  teams: TeamSummary[];
  onClose: () => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onNavigateSection: (section: ActiveSection) => void;
  onOpenTransactionsHub?: () => void;
  onOpenGamedayDate?: (dateIso: string) => void;
  onItemSummarized?: (id: string, patch: Partial<NbaNewsItem>) => void;
}

interface DrawerSummaryState {
  itemId: string;
  loading: boolean;
  headlineEs?: string;
  detailedSummaryEs?: string;
  whyItMattersEs?: string;
  bulletsEs?: string[];
  listTitleEs?: string;
  listItemsEs?: string[];
  isAi?: boolean;
}

export const NewsReadingDrawer: React.FC<NewsReadingDrawerProps> = ({
  item,
  players,
  teams,
  onClose,
  onInspectEntity,
  onNavigateSection,
  onOpenTransactionsHub,
  onOpenGamedayDate,
  onItemSummarized,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [summaryState, setSummaryState] = useState<DrawerSummaryState | null>(null);

  useEffect(() => {
    setImgFailed(false);
  }, [item?.id]);

  useEffect(() => {
    if (!item) {
      setSummaryState(null);
      return;
    }

    if (item.detailedSummaryEs || !shouldAutoSummarizeNewsItem(item)) {
      setSummaryState({
        itemId: item.id,
        loading: false,
        headlineEs: item.headlineEs,
        detailedSummaryEs: item.detailedSummaryEs || item.summaryEs,
        whyItMattersEs: item.whyItMattersEs,
        bulletsEs: item.bulletsEs,
        listTitleEs: item.listTitleEs,
        listItemsEs: item.listItemsEs,
        isAi: item.translationSource === 'gemini_ai',
      });
      return;
    }

    const cached = peekCachedNewsSummary(item.id);
    if (cached && cached.detailedSummaryEs) {
      setSummaryState({
        itemId: item.id,
        loading: false,
        headlineEs: cached.headlineEs || item.headlineEs,
        detailedSummaryEs: cached.detailedSummaryEs,
        whyItMattersEs: cached.whyItMattersEs,
        bulletsEs: cached.bulletsEs,
        listTitleEs: cached.listTitleEs,
        listItemsEs: cached.listItemsEs,
        isAi: cached.source === 'gemini_ai' || cached.source === 'cached_ai',
      });
      onItemSummarized?.(item.id, {
        headlineEs: cached.headlineEs || item.headlineEs,
        detailedSummaryEs: cached.detailedSummaryEs,
        whyItMattersEs: cached.whyItMattersEs,
        bulletsEs: cached.bulletsEs || item.bulletsEs,
        listTitleEs: cached.listTitleEs,
        listItemsEs: cached.listItemsEs,
        translationSource:
          cached.source === 'gemini_ai' || cached.source === 'cached_ai'
            ? 'gemini_ai'
            : item.translationSource,
      });
      return;
    }

    let cancelled = false;
    setSummaryState({ itemId: item.id, loading: true });

    void summarizeNewsItemClient(item)
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.detailedSummaryEs) {
          const isAiSource = res.source === 'gemini_ai' || res.source === 'cached_ai';
          setSummaryState({
            itemId: item.id,
            loading: false,
            headlineEs: res.headlineEs || item.headlineEs,
            detailedSummaryEs: res.detailedSummaryEs,
            whyItMattersEs: res.whyItMattersEs,
            bulletsEs: res.bulletsEs,
            listTitleEs: res.listTitleEs,
            listItemsEs: res.listItemsEs,
            isAi: isAiSource,
          });
          onItemSummarized?.(item.id, {
            headlineEs: res.headlineEs || item.headlineEs,
            detailedSummaryEs: res.detailedSummaryEs,
            whyItMattersEs: res.whyItMattersEs,
            bulletsEs: res.bulletsEs && res.bulletsEs.length > 0 ? res.bulletsEs : item.bulletsEs,
            listTitleEs: res.listTitleEs,
            listItemsEs: res.listItemsEs,
            translationSource: isAiSource ? 'gemini_ai' : item.translationSource,
          });
        } else {
          setSummaryState({ itemId: item.id, loading: false });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSummaryState({ itemId: item.id, loading: false });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [item?.id]);

  useEffect(() => {
    if (!item) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [item, onClose]);

  const { playerLookupById, playerLookupByNormName } = useMemo(() => {
    const byId = new Map<string, PlayerSummary>();
    const byName = new Map<string, PlayerSummary>();
    for (const p of players) {
      byId.set(p.id, p);
      const norm = normalizeTextKey(p.name);
      if (norm && !byName.has(norm)) {
        byName.set(norm, p);
      }
    }
    return { playerLookupById: byId, playerLookupByNormName: byName };
  }, [players]);

  const teamLookup = useMemo(() => {
    const map = new Map<string, TeamSummary>();
    for (const t of teams) {
      map.set(t.abbreviation.toUpperCase(), t);
      map.set(t.id, t);
    }
    return map;
  }, [teams]);

  if (!item) return null;

  const catMeta = getNewsCategoryMeta(item.category);
  const relTime = formatNewsRelativeTimeEs(item.publishedAt);
  const dayLabel = formatNewsDayHeadingEs(item.dateIso);
  const primaryTeamAbbr = item.teamAbbrs[0] || item.entities.find((e) => e.teamAbbr)?.teamAbbr;

  const linkedPlayers = item.entities
    .filter((e) => e.type === 'player')
    .map((e) => {
      const summary =
        playerLookupById.get(e.id) ||
        playerLookupByNormName.get(normalizeTextKey(e.name));
      return {
        ref: e,
        summary,
        averages: computePlayerHeadlineAverages(summary),
      };
    });

  const linkedTeams = item.entities
    .filter((e) => e.type === 'team')
    .map((e) => ({
      ref: e,
      summary:
        (e.teamAbbr ? teamLookup.get(e.teamAbbr.toUpperCase()) : undefined) ||
        teamLookup.get(e.id),
    }));

  const ctx = item.contextCard;

  const activeSummary = summaryState?.itemId === item.id ? summaryState : null;
  const displayHeadline = activeSummary?.headlineEs || item.headlineEs;
  const detailedText = activeSummary?.detailedSummaryEs || item.detailedSummaryEs || '';
  const detailedParagraphs = detailedText
    ? detailedText
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
    : [];
  const displayWhyItMatters = activeSummary?.whyItMattersEs || item.whyItMattersEs;
  const displayBullets =
    (activeSummary?.bulletsEs && activeSummary.bulletsEs.length > 0
      ? activeSummary.bulletsEs
      : item.bulletsEs) || [];
  const displayListItems =
    (activeSummary?.listItemsEs && activeSummary.listItemsEs.length > 0
      ? activeSummary.listItemsEs
      : item.listItemsEs) || [];
  const displayListTitle =
    activeSummary?.listTitleEs || item.listTitleEs || 'Clasificación y datos de la noticia';
  const isSummarizing = Boolean(activeSummary?.loading);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="news-drawer-headline"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl h-full bg-[#FBF9F5] dark:bg-[#0B1120] border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Sticky Header */}
        <div className="shrink-0 px-5 sm:px-6 py-3.5 border-b border-slate-200/90 dark:border-slate-800/90 flex items-center justify-between gap-3 bg-[#FBF9F5]/95 dark:bg-[#0B1120]/95">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs min-w-0">
            <span className={`font-semibold uppercase tracking-[0.08em] ${catMeta.textClass}`}>
              {catMeta.labelEs}
            </span>
            <span className="text-slate-400 dark:text-slate-600">·</span>
            <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
              {item.sourceName}
            </span>
            {relTime && (
              <>
                <span className="text-slate-400 dark:text-slate-600">·</span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {relTime}
                </span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel de lectura"
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Editorial Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-6 space-y-6">
          {/* Date & Tier Kicker */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono tabular-nums">{dayLabel}</span>
              {item.impactTier === 'breaking' && (
                <>
                  <span>·</span>
                  <span className="font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                    Última hora
                  </span>
                </>
              )}
              {(item.translationSource === 'gemini_ai' || activeSummary?.isAi) && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <Sparkles className="w-3 h-3 text-amber-500" />
                    Resumen en español
                  </span>
                </>
              )}
            </div>

            <h2
              id="news-drawer-headline"
              className="w-full font-display text-2xl sm:text-[28px] font-bold leading-[1.2] tracking-tight text-slate-950 dark:text-slate-50"
            >
              {displayHeadline}
            </h2>
          </div>

          {/* Lead Image or Team-Branded Editorial Cover */}
          {item.imageUrl && !imgFailed ? (
            <figure className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
              <img
                src={item.imageUrl}
                alt={item.imageAlt || displayHeadline}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full max-h-64 object-cover object-top"
              />
            </figure>
          ) : primaryTeamAbbr ? (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-gradient-to-r from-slate-100 via-slate-50 to-slate-100 dark:from-[#101A2F] dark:via-[#0D1628] dark:to-[#13203A] px-5 py-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <TeamLogo abbr={primaryTeamAbbr} size="lg" />
                <div className="min-w-0">
                  <div className={`text-[11px] font-semibold uppercase tracking-[0.08em] ${catMeta.textClass}`}>
                    {catMeta.labelEs}
                  </div>
                  <div className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate">
                    {item.teamAbbrs.join(' · ')}
                  </div>
                </div>
              </div>
              {item.teamAbbrs.length >= 2 && (
                <div className="flex items-center gap-2 shrink-0">
                  {item.teamAbbrs.slice(1, 3).map((ab) => (
                    <TeamLogo key={ab} abbr={ab} size="md" />
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {/* Executive Spanish Summary (Auto-generated on open) */}
          <div className="space-y-4 max-w-prose">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[11px] font-bold uppercase tracking-[0.1em] text-orange-600 dark:text-amber-400 inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Resumen editorial en español</span>
              </h3>
              {isSummarizing && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400 animate-pulse">
                  Ampliando resumen...
                </span>
              )}
            </div>

            {detailedParagraphs.length > 0 ? (
              <div className="space-y-3">
                {detailedParagraphs.map((paragraph, idx) => (
                  <p
                    key={idx}
                    className="text-[15px] leading-relaxed text-slate-800 dark:text-slate-200"
                  >
                    {paragraph}
                  </p>
                ))}
              </div>
            ) : (
              <p className="text-[15px] leading-relaxed text-slate-800 dark:text-slate-200">
                {item.summaryEs}
              </p>
            )}

            {isSummarizing && (
              <div className="space-y-2 pt-1 animate-pulse">
                <div className="h-3.5 w-full bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="h-3.5 w-5/6 bg-slate-200 dark:bg-slate-800 rounded" />
              </div>
            )}

            {displayListItems.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10182B] overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-200/80 dark:border-slate-800 flex items-center gap-2 bg-slate-50/80 dark:bg-[#0D1526]">
                  <ListOrdered className="w-3.5 h-3.5 text-orange-500 dark:text-amber-400 shrink-0" />
                  <h4 className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-800 dark:text-slate-200">
                    {displayListTitle}
                  </h4>
                </div>
                <ol className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {displayListItems.map((entry, idx) => (
                    <li
                      key={idx}
                      className="px-4 py-2 text-[13px] leading-snug text-slate-700 dark:text-slate-200 flex items-start gap-2.5"
                    >
                      <span className="font-mono tabular-nums text-[11px] font-bold text-orange-600 dark:text-amber-400 w-5 shrink-0 pt-0.5">
                        {idx + 1}.
                      </span>
                      <span className="min-w-0 flex-1">{entry}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {displayWhyItMatters && (
              <div className="rounded-lg border-l-2 border-orange-500 bg-orange-500/5 dark:bg-amber-500/10 px-4 py-3 space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-orange-600 dark:text-amber-400">
                  Por qué importa en la NBA
                </div>
                <p className="text-[13.5px] leading-relaxed text-slate-700 dark:text-slate-200">
                  {displayWhyItMatters}
                </p>
              </div>
            )}

            {displayBullets.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-200/80 dark:border-slate-800/80">
                <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
                  Claves rápidas
                </div>
                <ul className="space-y-2">
                  {displayBullets.map((bullet, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 text-[13.5px] leading-relaxed text-slate-700 dark:text-slate-300"
                    >
                      <span className="mt-2 w-1.5 h-1.5 rounded-full bg-orange-500 shrink-0" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

          </div>

          {/* LIVE RADARNBA CONTEXTUAL MODULE */}
          {ctx && (
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10182B] p-4 sm:p-5 space-y-4">
              {ctx.kind === 'transaction' && (
                <>
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <ArrowLeftRight className="w-4 h-4 text-emerald-500 shrink-0" />
                      <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-slate-800 dark:text-slate-200">
                        Impacto Salarial y de Plantilla · RadarNBA
                      </h3>
                    </div>
                  </div>

                  {ctx.playerSalaries.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Salarios 2026-27 implicados
                      </p>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {ctx.playerSalaries.map((ps, idx) => (
                          <div
                            key={`${ps.playerName}-${idx}`}
                            className="py-1.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <TeamLogo abbr={ps.teamAbbr} size="xs" />
                              {ps.playerId ? (
                                <button
                                  type="button"
                                  onClick={() => onInspectEntity('player', ps.playerId!)}
                                  className="font-semibold text-slate-900 dark:text-slate-100 hover:text-orange-500 dark:hover:text-amber-400 transition-colors truncate"
                                >
                                  {ps.playerName}
                                </button>
                              ) : (
                                <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {ps.playerName}
                                </span>
                              )}
                            </div>
                            <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300 shrink-0">
                              {ps.salaryLabel}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {ctx.teamImpactLines.length > 0 && (
                    <div className="space-y-2.5 pt-1">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Margen salarial tras el movimiento
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {ctx.teamImpactLines.map((line) => (
                          <div
                            key={line.teamAbbr}
                            className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B1120] border border-slate-200/80 dark:border-slate-800 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <TeamLogo abbr={line.teamAbbr} size="xs" />
                                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                  {line.teamAbbr}
                                </span>
                              </div>
                              {line.deltaSalaryMillions !== 0 && (
                                <span
                                  className={`text-[11px] font-mono tabular-nums font-semibold ${
                                    line.deltaSalaryMillions > 0
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : 'text-emerald-600 dark:text-emerald-400'
                                  }`}
                                >
                                  {line.deltaSalaryMillions > 0 ? '+' : ''}
                                  ${line.deltaSalaryMillions.toFixed(1)}M
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                              {line.capStatusLabel}
                            </p>
                            {line.incomingLabels.length > 0 && (
                              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                  Recibe:
                                </span>{' '}
                                {line.incomingLabels.join(', ')}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        if (onOpenTransactionsHub) {
                          onOpenTransactionsHub();
                        } else {
                          onNavigateSection('contracts');
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-orange-500 hover:bg-orange-400 text-white dark:text-slate-950 transition-colors"
                    >
                      <span>Ver en Centro de Fichajes</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                    {ctx.canSimulateTrade && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onNavigateSection('contracts');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <span>Explorar Contratos y Cap</span>
                      </button>
                    )}
                  </div>
                </>
              )}

              {ctx.kind === 'injury' && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <HeartPulse className="w-4 h-4 text-rose-500 shrink-0" />
                      <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-slate-800 dark:text-slate-200">
                        {ctx.injuryEventType === 'new_injury'
                          ? 'Nueva Baja Detectada · Parte de Lesiones'
                          : ctx.injuryEventType === 'dtd_change'
                          ? 'Cambio en Estado DTD · Parte de Lesiones'
                          : ctx.injuryEventType === 'cleared'
                          ? 'Alta Médica · Parte de Lesiones'
                          : 'Impacto en Rotación · Parte de Lesiones'}
                      </h3>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      {ctx.previousStatus && (
                        <span className="text-slate-500 dark:text-slate-400">
                          Antes: {ctx.previousStatus} →
                        </span>
                      )}
                      <span
                        className={`font-semibold ${
                          ctx.injuryEventType === 'cleared'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {ctx.status}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Jugador</div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {ctx.playerName}
                      </div>
                    </div>
                    {typeof ctx.pointsAvg === 'number' && ctx.pointsAvg > 0 && (
                      <div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Producción</div>
                        <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                          {ctx.pointsAvg.toFixed(1)} PTS · {(ctx.minutesAvg || 0).toFixed(1)} MIN
                        </div>
                      </div>
                    )}
                    {ctx.returnNote && (
                      <div className="col-span-2 sm:col-span-1">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Detalle</div>
                        <div className="text-slate-700 dark:text-slate-300 mt-0.5">
                          {ctx.returnNote}
                        </div>
                      </div>
                    )}
                  </div>

                  {ctx.beneficiaries.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-slate-200/80 dark:border-slate-800/80">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Beneficiados proyectados en {ctx.teamAbbr}
                      </p>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {ctx.beneficiaries.map((b, i) => (
                          <div
                            key={`${b.playerName}-${i}`}
                            className="py-1.5 flex items-center justify-between gap-2 text-xs"
                          >
                            {b.playerId ? (
                              <button
                                type="button"
                                onClick={() => onInspectEntity('player', b.playerId!)}
                                className="font-semibold text-slate-900 dark:text-slate-100 hover:text-orange-500 dark:hover:text-amber-400 transition-colors"
                              >
                                {b.playerName}
                              </button>
                            ) : (
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {b.playerName}
                              </span>
                            )}
                            <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] text-emerald-600 dark:text-emerald-400">
                              {typeof b.minutesDelta === 'number' && b.minutesDelta > 0 && (
                                <span>+{b.minutesDelta.toFixed(1)} MIN</span>
                              )}
                              {typeof b.pointsDelta === 'number' && b.pointsDelta > 0 && (
                                <span>+{b.pointsDelta.toFixed(1)} PTS</span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigateSection('injuries');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-orange-500 hover:bg-orange-400 text-white dark:text-slate-950 transition-colors"
                    >
                      <span>Abrir Parte de Lesiones</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </>
              )}

              {ctx.kind === 'milestone' && (
                <>
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <Trophy className="w-4 h-4 text-sky-500 shrink-0" />
                      <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-slate-800 dark:text-slate-200">
                        Registro Detectado · RadarNBA
                      </h3>
                    </div>
                    {ctx.valueHighlight && (
                      <span className="text-xs font-mono font-semibold text-sky-600 dark:text-sky-400">
                        {ctx.valueHighlight}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1.5 text-xs">
                    {ctx.matchupLabel && (
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        Partido: {ctx.matchupLabel}
                        {ctx.gameDate ? ` · ${ctx.gameDate}` : ''}
                      </div>
                    )}
                    {ctx.statLine && (
                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                        {ctx.statLine}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        if (ctx.gameDate && onOpenGamedayDate) {
                          onOpenGamedayDate(ctx.gameDate);
                        } else {
                          onNavigateSection('gameday');
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-orange-500 hover:bg-orange-400 text-white dark:text-slate-950 transition-colors"
                    >
                      <span>Abrir Acta en Analizador de Jornadas</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigateSection(
                          ctx.subType === 'buzzer_beater' || ctx.subType === 'game_winner'
                            ? 'heroic'
                            : 'milestones'
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <span>
                        {ctx.subType === 'buzzer_beater' || ctx.subType === 'game_winner'
                          ? 'Ver Buzzer Beaters'
                          : 'Ver Récords e Hitos'}
                      </span>
                    </button>
                  </div>
                </>
              )}

              {ctx.kind === 'preview' && (
                <>
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <CalendarDays className="w-4 h-4 text-teal-500 shrink-0" />
                      <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-slate-800 dark:text-slate-200">
                        Termómetro de Previa Táctica
                      </h3>
                    </div>
                    <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                      {ctx.tipoffLabel || ctx.gameDate}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 items-center gap-2 py-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <TeamLogo abbr={ctx.awayTeamAbbr} size="sm" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {ctx.awayTeamAbbr}
                        </div>
                        {ctx.awayRecord && (
                          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {ctx.awayRecord}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="text-center">
                      {ctx.projectedAwayPts && ctx.projectedHomePts ? (
                        <>
                          <div className="text-sm font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                            {ctx.projectedAwayPts} – {ctx.projectedHomePts}
                          </div>
                          <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Proyección
                          </div>
                        </>
                      ) : (
                        <span className="text-xs font-bold text-slate-400">VS</span>
                      )}
                    </div>

                    <div className="flex items-center justify-end gap-2 min-w-0 text-right">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {ctx.homeTeamAbbr}
                        </div>
                        {ctx.homeRecord && (
                          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {ctx.homeRecord}
                          </div>
                        )}
                      </div>
                      <TeamLogo abbr={ctx.homeTeamAbbr} size="sm" />
                    </div>
                  </div>

                  {/* Favorite Probability Bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      <span>
                        Favorito: <strong className="text-teal-600 dark:text-teal-400">{ctx.favoriteTeamAbbr}</strong>
                      </span>
                      <span>{ctx.favoriteProbPct}% prob. estimada</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-teal-500 rounded-full"
                        style={{ width: `${ctx.favoriteProbPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        if (onOpenGamedayDate) {
                          onOpenGamedayDate(ctx.gameDate);
                        } else {
                          onNavigateSection('gameday');
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-orange-500 hover:bg-orange-400 text-white dark:text-slate-950 transition-colors"
                    >
                      <span>Abrir Previa en Jornadas</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </>
              )}
            </section>
          )}

          {/* Linked Entities (Live Season Stats + Click to Inspect) */}
          {(linkedPlayers.length > 0 || linkedTeams.length > 0) && (
            <section className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <h3 className="text-[11px] font-bold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400">
                Protagonistas en RadarNBA
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {linkedPlayers.map(({ ref, summary, averages }) => (
                  <button
                    key={`p-${ref.id}`}
                    type="button"
                    onClick={() => onInspectEntity('player', summary?.id || ref.id)}
                    className="group flex items-center justify-between gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10182B] hover:border-orange-400/60 transition-colors text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PlayerAvatar
                        name={ref.name}
                        headshotUrl={summary?.headshotUrl}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover:text-orange-500 dark:group-hover:text-amber-400 truncate">
                          {ref.name}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                          {summary && averages.gamesPlayed > 0
                            ? `${summary.teamAbbr} · ${averages.ptsAvg.toFixed(1)} PTS · ${averages.rebAvg.toFixed(1)} REB · ${averages.astAvg.toFixed(1)} AST`
                            : summary
                            ? `${summary.teamAbbr}${summary.position ? ` · ${summary.position}` : ''} · Sin partidos 26-27`
                            : ref.teamAbbr || 'Jugador NBA'}
                        </div>
                      </div>
                    </div>
                    <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-orange-500 shrink-0" />
                  </button>
                ))}

                {linkedTeams.map(({ ref, summary }) => {
                  const abbr = summary?.abbreviation || ref.teamAbbr || ref.id;
                  return (
                    <button
                      key={`t-${ref.id}`}
                      type="button"
                      onClick={() => onInspectEntity('team', summary?.id || ref.id)}
                      className="group flex items-center justify-between gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10182B] hover:border-orange-400/60 transition-colors text-left"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <TeamLogo abbr={abbr} size="sm" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover:text-orange-500 dark:group-hover:text-amber-400 truncate">
                            {summary?.name || ref.name}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                            {summary
                              ? `${summary.wins}-${summary.losses} · Dif ${summary.differential >= 0 ? '+' : ''}${summary.differential.toFixed(1)}`
                              : abbr}
                          </div>
                        </div>
                      </div>
                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-orange-500 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Secondary / Corroborating Sources */}
          {item.secondarySources && item.secondarySources.length > 0 && (
            <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
              <Newspaper className="w-3.5 h-3.5 shrink-0" />
              <span>También recogido por:</span>
              {item.secondarySources.map((src, idx) =>
                src.sourceUrl ? (
                  <a
                    key={idx}
                    href={src.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-orange-500 dark:hover:text-amber-400"
                  >
                    {src.sourceName}
                  </a>
                ) : (
                  <span key={idx}>{src.sourceName}</span>
                )
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer with External Source Link */}
        <div className="shrink-0 px-5 sm:px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-[#FBF9F5] dark:bg-[#0B1120] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
          >
            Volver a noticias
          </button>

          {item.sourceUrl ? (
            <a
              href={item.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 hover:bg-orange-600 dark:hover:bg-amber-400 transition-colors"
            >
              <span>Leer artículo original en {item.sourceName}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ) : (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Generado con datos verificados de RadarNBA
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

export default NewsReadingDrawer;
