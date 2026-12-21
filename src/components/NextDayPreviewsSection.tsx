import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Flame,
  HeartPulse,
  Scale,
  Search,
} from 'lucide-react';
import type {
  MatchupTacticalPreview,
  NextDaySlatePreview,
} from '../utils/matchupPreviewEngine';
import { TeamLogo, getTeamBrandColors } from './NbaVisuals';

type PreviewSortMode = 'appeal' | 'tipoff' | 'closeness';

interface NextDayPreviewsSectionProps {
  slate: NextDaySlatePreview;
  mode: 'full' | 'strip';
  sectionNumber?: string;
  onOpenPreview: (gameId: string) => void;
  onSwitchToNextDayView?: () => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
}

export function NextDayPreviewsSection({
  slate,
  mode,
  sectionNumber,
  onOpenPreview,
  onSwitchToNextDayView,
  onInspectEntity,
}: NextDayPreviewsSectionProps) {
  const [sortMode, setSortMode] = useState<PreviewSortMode>('appeal');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredSortedGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = slate.games.filter((g) => {
      if (!q) return true;
      const hay = `${g.away.abbr} ${g.away.name} ${g.away.shortName} ${g.home.abbr} ${g.home.name} ${g.home.shortName}`.toLowerCase();
      return hay.includes(q);
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'tipoff') {
        return (a.dateTimeUtc || '').localeCompare(b.dateTimeUtc || '');
      }
      if (sortMode === 'closeness') {
        const diffA = Math.abs(a.thermometer.homeWinProb - 50);
        const diffB = Math.abs(b.thermometer.homeWinProb - 50);
        return diffA - diffB || b.appealScore - a.appealScore;
      }
      return b.appealScore - a.appealScore;
    });
  }, [slate.games, sortMode, searchQuery]);

  // COMPACT INLINE STRIP inside the latest played jornada
  if (mode === 'strip') {
    const stripGames = [...slate.games].sort(
      (a, b) => b.appealScore - a.appealScore
    );

    return (
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <CalendarClock className="w-4 h-4 text-orange-400 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-100 truncate">
                {sectionNumber
                  ? `${sectionNumber}. Próxima jornada - Previas tácticas`
                  : 'Próxima jornada - Previas tácticas'}
              </h2>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
              <span className="font-mono tabular-nums text-slate-300">
                {slate.fullLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {slate.games.length} {slate.games.length === 1 ? 'partido' : 'partidos'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Four Factors, bajas, rachas en juego y Termómetro de Favorito
              </span>
            </div>
          </div>

          {onSwitchToNextDayView && (
            <button
              type="button"
              onClick={onSwitchToNextDayView}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#334155] bg-[#131C2E] text-xs font-semibold text-slate-200 hover:border-orange-500/60 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <span>Ver jornada próxima completa</span>
              <ArrowRight className="w-3.5 h-3.5 text-orange-400" />
            </button>
          )}
        </div>

        <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg p-3.5 sm:p-4">

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
          {stripGames.map((g) => {
            const awayColor = getTeamBrandColors(g.away.abbr).primary;
            const homeColor = getTeamBrandColors(g.home.abbr).primary;
            const totalOut = g.away.outCount + g.home.outCount;
            return (
              <button
                key={g.gameId}
                type="button"
                onClick={() => onOpenPreview(g.gameId)}
                className="text-left p-3 rounded-lg bg-[#0B1120] border border-[#1E293B] hover:border-orange-500/50 hover:bg-[#0F172A] transition-colors space-y-2 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400">
                  <span>{g.tipoffEs}</span>
                  <span>
                    {g.thermometer.projectedAwayScore}–{g.thermometer.projectedHomeScore}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <TeamLogo abbr={g.away.abbr} teamId={g.away.teamId} size="xs" />
                    <span className="text-xs font-bold text-white">{g.away.abbr}</span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400">
                      {g.thermometer.awayWinProb}%
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-600">@</span>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[11px] font-mono tabular-nums text-slate-400">
                      {g.thermometer.homeWinProb}%
                    </span>
                    <span className="text-xs font-bold text-white">{g.home.abbr}</span>
                    <TeamLogo abbr={g.home.abbr} teamId={g.home.teamId} size="xs" />
                  </div>
                </div>

                {/* Mini Thermometer Bar */}
                <div className="h-1.5 rounded-full bg-[#1E293B] overflow-hidden flex">
                  <div
                    className="h-full"
                    style={{
                      width: `${g.thermometer.awayWinProb}%`,
                      backgroundColor: awayColor,
                    }}
                  />
                  <div className="w-[1px] bg-[#0B1120] shrink-0" />
                  <div
                    className="h-full"
                    style={{
                      width: `${g.thermometer.homeWinProb}%`,
                      backgroundColor: homeColor,
                    }}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span className="truncate">
                    Fav. <strong className="text-slate-200">{g.thermometer.favoriteAbbr}</strong> ·{' '}
                    {g.thermometer.closenessLabel}
                  </span>
                  {totalOut > 0 ? (
                    <span className="font-mono text-rose-300 shrink-0">
                      {totalOut} Out
                    </span>
                  ) : g.scheduleRestContext.restAdvantageDays >= 1 ? (
                    <span className="font-mono text-emerald-300 shrink-0">
                      {g.scheduleRestContext.restAdvantageAbbr} +{g.scheduleRestContext.restAdvantageDays}d
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
        </div>
      </section>
    );
  }

  // FULL NEXT-DAY VIEW inside Analizador de Jornadas
  return (
    <section className="space-y-4">
      {/* Toolbar: Sort & Filter */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-slate-400 mr-1">Ordenar por:</span>
          {[
            { id: 'appeal' as const, label: 'Más atractivo' },
            { id: 'tipoff' as const, label: 'Hora de inicio' },
            { id: 'closeness' as const, label: 'Más igualado' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSortMode(opt.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                sortMode === opt.id
                  ? 'bg-orange-500 text-slate-950'
                  : 'bg-[#0B1120] text-slate-300 border border-[#1E293B] hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filtrar franquicia (ej. BOS, LAL)…"
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#0B1120] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
          />
        </div>
      </div>

      {/* Empty Search Result */}
      {filteredSortedGames.length === 0 ? (
        <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-white">
            Sin partidos coincidentes con “{searchQuery}”
          </p>
          <p className="text-xs text-slate-400">
            Prueba con otra abreviatura o limpia el filtro para ver los {slate.games.length} cruces del {slate.fullLabel}.
          </p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="mt-2 px-3 py-1.5 rounded-lg bg-orange-500 text-slate-950 text-xs font-semibold hover:bg-orange-400 transition-colors"
          >
            Mostrar toda la jornada
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredSortedGames.map((g: MatchupTacticalPreview) => {
            const awayBrand = getTeamBrandColors(g.away.abbr);
            const homeBrand = getTeamBrandColors(g.home.abbr);
            const primaryKey = g.tacticalKeys[0];
            const totalAbsences =
              g.away.outCount +
              g.home.outCount +
              g.away.doubtfulCount +
              g.home.doubtfulCount;

            return (
              <article
                key={g.gameId}
                className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden flex flex-col justify-between"
              >
                <div className="p-4 sm:p-5 space-y-4">
                  {/* Top Metadata Line (Zero Pills) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                    <div className="flex items-center gap-2 font-mono tabular-nums">
                      <span className="text-slate-200 font-semibold">{g.tipoffEs}</span>
                      <span aria-hidden="true">·</span>
                      <span>Ritmo {g.thermometer.expectedPace.toFixed(1)} pos.</span>
                      {g.h2hMeetings.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-sky-300">{g.h2hSeriesSummary.label}</span>
                        </>
                      )}
                    </div>
                    <span className="font-mono tabular-nums text-orange-300 font-semibold">
                      {g.thermometer.closenessLabel}
                    </span>
                  </div>

                  {/* Teams & Projected Score Row */}
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                    {/* Away */}
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => onInspectEntity('team', g.away.teamId)}
                        className="shrink-0"
                        aria-label={`Ver ficha de ${g.away.name}`}
                      >
                        <TeamLogo abbr={g.away.abbr} teamId={g.away.teamId} size="md" />
                      </button>
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onInspectEntity('team', g.away.teamId)}
                          className="text-sm font-bold text-white hover:text-orange-300 transition-colors truncate block text-left"
                        >
                          {g.away.shortName}
                        </button>
                        <div className="text-[11px] font-mono tabular-nums text-slate-400">
                          {g.away.record} · L10 {g.away.l10Record}
                        </div>
                        {g.away.isBackToBack && (
                          <div className="text-[11px] font-semibold text-amber-300">
                            Back-to-Back
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Projected Score */}
                    <div className="text-center px-3 py-1.5 rounded-lg bg-[#0B1120] border border-[#1E293B] font-mono tabular-nums">
                      <div className="text-base sm:text-lg font-extrabold text-white">
                        {g.thermometer.projectedAwayScore}–{g.thermometer.projectedHomeScore}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {g.thermometer.favoriteAbbr} +
                        {Math.abs(g.thermometer.projectedMarginHome).toFixed(1)}
                      </div>
                    </div>

                    {/* Home */}
                    <div className="flex items-center justify-end gap-2.5 min-w-0 text-right">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onInspectEntity('team', g.home.teamId)}
                          className="text-sm font-bold text-white hover:text-orange-300 transition-colors truncate block ml-auto"
                        >
                          {g.home.shortName}
                        </button>
                        <div className="text-[11px] font-mono tabular-nums text-slate-400">
                          {g.home.record} · L10 {g.home.l10Record}
                        </div>
                        {g.home.isBackToBack && (
                          <div className="text-[11px] font-semibold text-amber-300">
                            Back-to-Back
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onInspectEntity('team', g.home.teamId)}
                        className="shrink-0"
                        aria-label={`Ver ficha de ${g.home.name}`}
                      >
                        <TeamLogo abbr={g.home.abbr} teamId={g.home.teamId} size="md" />
                      </button>
                    </div>
                  </div>

                  {/* Favorite Thermometer Bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span
                        className={
                          !g.thermometer.favoriteIsHome
                            ? 'font-bold text-white'
                            : 'text-slate-400'
                        }
                      >
                        {g.away.abbr} {g.thermometer.awayWinProb}%
                      </span>
                      <span className="font-sans text-[11px] text-slate-500 inline-flex items-center gap-1">
                        <Scale className="w-3 h-3 text-orange-400" />
                        Termómetro de Favorito
                      </span>
                      <span
                        className={
                          g.thermometer.favoriteIsHome
                            ? 'font-bold text-white'
                            : 'text-slate-400'
                        }
                      >
                        {g.thermometer.homeWinProb}% {g.home.abbr}
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#0B1120] overflow-hidden flex border border-[#1E293B]">
                      <div
                        className="h-full"
                        style={{
                          width: `${g.thermometer.awayWinProb}%`,
                          backgroundColor: awayBrand.primary,
                        }}
                      />
                      <div className="w-[2px] bg-[#0B1120] shrink-0" />
                      <div
                        className="h-full"
                        style={{
                          width: `${g.thermometer.homeWinProb}%`,
                          backgroundColor: homeBrand.primary,
                        }}
                      />
                    </div>
                  </div>

                  {/* Quick Signals Row (Injuries + Streaks + Primary Tactical Key) */}
                  <div className="pt-3 border-t border-[#1E293B] space-y-2 text-xs">
                    {primaryKey && (
                      <p className="text-slate-300 leading-snug">
                        <span className="font-semibold text-orange-300">
                          {primaryKey.category}:
                        </span>{' '}
                        {primaryKey.headline}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 font-mono tabular-nums">
                      <span>
                        NetRtg: {g.away.abbr}{' '}
                        {g.away.seasonMetrics.netRtg >= 0 ? '+' : ''}
                        {g.away.seasonMetrics.netRtg.toFixed(1)} vs {g.home.abbr}{' '}
                        {g.home.seasonMetrics.netRtg >= 0 ? '+' : ''}
                        {g.home.seasonMetrics.netRtg.toFixed(1)}
                      </span>
                      {totalAbsences > 0 && (
                        <span className="inline-flex items-center gap-1 text-rose-300 font-sans">
                          <HeartPulse className="w-3 h-3 shrink-0" />
                          {totalAbsences}{' '}
                          {totalAbsences === 1 ? 'baja/duda' : 'bajas/dudas'}
                        </span>
                      )}
                      {g.streaksAtStake.length > 0 && (
                        <span className="inline-flex items-center gap-1 text-amber-300 font-sans">
                          <Flame className="w-3 h-3 shrink-0" />
                          {g.streaksAtStake.length}{' '}
                          {g.streaksAtStake.length === 1
                            ? 'racha en juego'
                            : 'rachas en juego'}
                        </span>
                      )}
                    </div>

                    {/* Schedule Rest Advantage + 14d SOS + Fatigue Alerts Line */}
                    <div className="pt-2 border-t border-[#1E293B]/70 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-400">
                      <span
                        className={`font-semibold ${
                          g.scheduleRestContext.restAdvantageDays >= 1
                            ? 'text-emerald-300'
                            : 'text-slate-300'
                        }`}
                      >
                        {g.scheduleRestContext.restAdvantageLabel}
                      </span>
                      {g.scheduleRestContext.away.sos14dRank &&
                        g.scheduleRestContext.home.sos14dRank && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              SOS 14d: {g.away.abbr} #{g.scheduleRestContext.away.sos14dRank} vs{' '}
                              {g.home.abbr} #{g.scheduleRestContext.home.sos14dRank}
                            </span>
                          </>
                        )}
                      {g.scheduleRestContext.away.alerts.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-amber-300">
                            {g.away.abbr}: {g.scheduleRestContext.away.alerts.join(' · ')}
                          </span>
                        </>
                      )}
                      {g.scheduleRestContext.home.alerts.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-amber-300">
                            {g.home.abbr}: {g.scheduleRestContext.home.alerts.join(' · ')}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Single Clean Action Bar */}
                <button
                  type="button"
                  onClick={() => onOpenPreview(g.gameId)}
                  className="w-full min-h-[44px] px-4 py-2.5 border-t border-[#1E293B] bg-[#0B1120]/60 hover:bg-[#182338] text-xs font-semibold text-orange-400 hover:text-orange-300 flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>Abrir previa táctica completa</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
