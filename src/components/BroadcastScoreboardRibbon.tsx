import { useMemo, useRef } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Radio,
  Tv,
} from 'lucide-react';
import type { ScoreboardGame } from '../types/nba';
import { TeamLogo } from './NbaVisuals';

interface BroadcastScoreboardRibbonProps {
  liveGames: ScoreboardGame[];
  recentGames: ScoreboardGame[];
  recentDate: string;
  isOpen: boolean;
  onToggleOpen: () => void;
  onOpenDate: (date?: string) => void;
  onOpenGameday: () => void;
}

function formatShortEsDate(isoDate?: string): string {
  if (!isoDate) return '';
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return clean;
  return `${parts[2]}/${parts[1]}`;
}

export function BroadcastScoreboardRibbon({
  liveGames,
  recentGames,
  recentDate,
  isOpen,
  onToggleOpen,
  onOpenDate,
  onOpenGameday,
}: BroadcastScoreboardRibbonProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const displayDate = useMemo(() => {
    if (liveGames.length > 0 && liveGames[0].date) {
      return liveGames[0].date.slice(0, 10);
    }
    return recentDate ? recentDate.slice(0, 10) : '';
  }, [liveGames, recentDate]);

  const mergedGames = useMemo(() => {
    const byId = new Map<string, ScoreboardGame>();
    const seenMatchups = new Set<string>();
    const addIfUnique = (g: ScoreboardGame) => {
      const mKey = `${g.awayAbbr}@${g.homeAbbr}`;
      if (byId.has(g.id) || seenMatchups.has(mKey)) return;
      byId.set(g.id, g);
      seenMatchups.add(mKey);
    };

    if (liveGames.length > 0) {
      const activeDate = liveGames[0].date ? liveGames[0].date.slice(0, 10) : '';
      for (const g of liveGames) {
        addIfUnique(g);
      }
      // Only include already-completed games from the EXACT same NBA slate date (never yesterday's slate)
      for (const g of recentGames) {
        const gd = g.date ? g.date.slice(0, 10) : '';
        if (!activeDate || !gd || gd === activeDate) {
          addIfUnique(g);
        }
      }
    } else {
      const targetDate = recentDate ? recentDate.slice(0, 10) : '';
      for (const g of recentGames) {
        const gd = g.date ? g.date.slice(0, 10) : '';
        if (!targetDate || !gd || gd === targetDate) {
          addIfUnique(g);
        }
      }
    }

    return Array.from(byId.values()).slice(0, 18);
  }, [liveGames, recentGames, recentDate]);

  const activeLiveCount = useMemo(
    () => mergedGames.filter((g) => g.isLive).length,
    [mergedGames]
  );

  if (mergedGames.length === 0) {
    return null;
  }

  const scrollByAmount = (dir: -1 | 1) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 320, behavior: 'smooth' });
  };

  return (
    <div
      aria-label="Cinta de marcadores NBA"
      className="bg-[#E3ECF6]/95 dark:bg-[#080E1C]/90 backdrop-blur-md border-b border-[#CBD8E8] dark:border-slate-400/10 transition-colors"
    >
      {/* Compact Toggle / Summary Strip */}
      <div className="px-3 sm:px-6 h-9 flex items-center justify-between gap-3 text-[11px]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200 uppercase tracking-wider text-[10.5px] shrink-0">
            <Tv className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
            <span>Marcadores NBA</span>
          </span>
          {displayDate && (
            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
              {formatShortEsDate(displayDate)}
            </span>
          )}
          <span className="text-slate-400 dark:text-slate-600 shrink-0" aria-hidden="true">
            ·
          </span>
          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400 truncate">
            {mergedGames.length} partidos
          </span>
          {activeLiveCount > 0 && (
            <button
              type="button"
              onClick={onOpenGameday}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-emerald-100/90 dark:bg-emerald-500/15 border border-emerald-500/40 dark:border-emerald-400/30 text-emerald-800 dark:text-emerald-300 font-semibold text-[10.5px] hover:bg-emerald-200/80 dark:hover:bg-emerald-500/25 transition-colors shrink-0"
            >
              <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 dark:bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-600 dark:bg-emerald-400" />
              </span>
              <Radio className="w-3 h-3" />
              <span>{activeLiveCount} En directo</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => (displayDate ? onOpenDate(displayDate) : onOpenGameday())}
            className="hidden sm:inline-flex items-center text-[11px] font-semibold text-amber-800 dark:text-amber-400 hover:text-amber-950 dark:hover:text-amber-300 transition-colors whitespace-nowrap"
          >
            Analizar jornada →
          </button>
          <button
            type="button"
            onClick={onToggleOpen}
            aria-expanded={isOpen}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/90 dark:bg-slate-800/70 hover:bg-white dark:hover:bg-slate-700/80 text-slate-800 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white border border-[#C4D3E4] dark:border-slate-400/20 shadow-2xs transition-colors whitespace-nowrap"
          >
            <span>{isOpen ? 'Ocultar cinta' : 'Ver marcadores'}</span>
            {isOpen ? (
              <ChevronUp className="w-3 h-3 text-slate-600 dark:text-slate-400" />
            ) : (
              <ChevronDown className="w-3 h-3 text-slate-600 dark:text-slate-400" />
            )}
          </button>
        </div>
      </div>

      {/* Expandable Horizontal Scoreboard Ticker */}
      {isOpen && (
        <div className="relative border-t border-[#CBD8E8] dark:border-slate-400/10 bg-[#DBE6F4]/85 dark:bg-[#060A13]/75">
          <button
            type="button"
            onClick={() => scrollByAmount(-1)}
            aria-label="Desplazar marcadores a la izquierda"
            className="hidden md:flex items-center justify-center absolute left-1 top-1/2 -translate-y-1/2 z-10 w-7 h-11 rounded-md bg-white/95 dark:bg-[#0D1526]/95 border border-[#C6D4E6] dark:border-slate-400/15 text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:border-sky-500/50 dark:hover:border-sky-400/40 shadow-sm dark:shadow-md transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div
            ref={scrollContainerRef}
            className="flex items-stretch gap-2 px-3 sm:px-6 md:px-10 py-2 overflow-x-auto no-scrollbar scroll-smooth"
          >
            {mergedGames.map((g) => {
              const hasScore = g.isLive || g.isCompleted || g.awayScore > 0 || g.homeScore > 0;
              const awayWon = g.isCompleted && g.awayScore > g.homeScore;
              const homeWon = g.isCompleted && g.homeScore > g.awayScore;

              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => (g.date ? onOpenDate(g.date) : onOpenGameday())}
                  title={`${g.awayAbbr} @ ${g.homeAbbr}${g.date ? ` · ${g.date}` : ''} — Abrir jornada`}
                  className={`group shrink-0 w-[144px] sm:w-[154px] rounded-lg px-2.5 py-1.5 border text-left transition-all flex flex-col justify-between gap-1 ${
                    g.isLive
                      ? 'bg-emerald-50/95 dark:bg-[#0F1B33] border-emerald-500/50 dark:border-emerald-400/35 hover:border-emerald-600 dark:hover:border-emerald-400/65 shadow-xs'
                      : 'bg-white dark:bg-[#0D1526]/90 border-[#CBD8E8] dark:border-slate-400/15 hover:border-amber-500/65 dark:hover:border-amber-400/45 hover:bg-slate-50 dark:hover:bg-[#131F36] shadow-xs'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[10.5px]">
                    <span
                      className={`font-mono font-semibold truncate ${
                        g.isLive
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : g.isCompleted
                          ? 'text-slate-600 dark:text-slate-400'
                          : 'text-sky-700 dark:text-sky-300'
                      }`}
                    >
                      {g.isLive ? (
                        <span className="inline-flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400 animate-pulse" aria-hidden="true" />
                          {g.statusText || 'EN VIVO'}
                        </span>
                      ) : (
                        g.statusText || (g.startTimeEs ? `${g.startTimeEs}h` : 'Final')
                      )}
                    </span>
                    {g.date && (
                      <span className="font-mono tabular-nums text-[10px] text-slate-600 dark:text-slate-400">
                        {formatShortEsDate(g.date)}
                      </span>
                    )}
                  </div>

                  <div className="space-y-0.5 text-xs">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <TeamLogo abbr={g.awayAbbr} size="xs" />
                        <span
                          className={`font-semibold truncate ${
                            awayWon
                              ? 'text-slate-950 dark:text-white'
                              : g.isCompleted
                              ? 'text-slate-500 dark:text-slate-400'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {g.awayAbbr}
                        </span>
                      </span>
                      <span
                        className={`font-mono tabular-nums ${
                          awayWon
                            ? 'font-bold text-amber-800 dark:text-amber-300'
                            : g.isLive
                            ? 'font-semibold text-slate-950 dark:text-white'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {hasScore ? g.awayScore : '—'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <TeamLogo abbr={g.homeAbbr} size="xs" />
                        <span
                          className={`font-semibold truncate ${
                            homeWon
                              ? 'text-slate-950 dark:text-white'
                              : g.isCompleted
                              ? 'text-slate-500 dark:text-slate-400'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {g.homeAbbr}
                        </span>
                      </span>
                      <span
                        className={`font-mono tabular-nums ${
                          homeWon
                            ? 'font-bold text-amber-800 dark:text-amber-300'
                            : g.isLive
                            ? 'font-semibold text-slate-950 dark:text-white'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {hasScore ? g.homeScore : '—'}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => scrollByAmount(1)}
            aria-label="Desplazar marcadores a la derecha"
            className="hidden md:flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 z-10 w-7 h-11 rounded-md bg-white/95 dark:bg-[#0D1526]/95 border border-[#C6D4E6] dark:border-slate-400/15 text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:border-sky-500/50 dark:hover:border-sky-400/40 shadow-sm dark:shadow-md transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
