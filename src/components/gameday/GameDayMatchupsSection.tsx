import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, ChevronDown, FileText, Star, Target, Zap } from 'lucide-react';
import type {
  ExperienceMode,
  GameDayMatchupCard,
  GameDayPayload,
  GameDayPlayerLine,
} from '../../types/nba';
import type { buildInjuriesLookupIndex } from '../../utils/injuriesClient';
import { renderHighlightedInline } from '../editorialTextRenderers';
import { MetricInfoTooltip } from '../MetricUiHelpers';
import { PlayerAvatar, TeamLogo, getTeamBrandColors } from '../NbaVisuals';
import { useThemeStyle } from '../../context/ThemeStyleContext';
import { getOrderedProtagonists } from './gamedayHelpers';

type InjuriesLookupIndex = ReturnType<typeof buildInjuriesLookupIndex>;

interface GameDayMatchupsSectionProps {
  data: GameDayPayload;
  sectionNumber: string;
  hiddenOnMobile: boolean;
  experienceMode: ExperienceMode;
  watchlistIds: Set<string>;
  injuriesIndex: InjuriesLookupIndex;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onOpenReport: (eventId: string) => void;
}

export function GameDayMatchupsSection({
  data,
  sectionNumber,
  hiddenOnMobile,
  experienceMode,
  watchlistIds,
  injuriesIndex,
  onToggleWatchlist,
  onInspectEntity,
  onOpenReport,
}: GameDayMatchupsSectionProps) {
  const { isV2 } = useThemeStyle();
  const [matchupFilter, setMatchupFilter] = useState<'all' | 'close' | 'watchlist'>('all');
  const [expandedEventIds, setExpandedEventIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    setExpandedEventIds(new Set());
  }, [data.selectedDate]);

  const toggleExpandMatchup = useCallback((eventId: string) => {
    setExpandedEventIds((prev) => {
      const next = new Set(prev);
      if (next.has(eventId)) next.delete(eventId);
      else next.add(eventId);
      return next;
    });
  }, []);

  const filteredMatchups = useMemo(() => {
    return data.matchups.filter((m) => {
      if (matchupFilter === 'close') return m.margin <= 5;
      if (matchupFilter === 'watchlist') {
        const teamWatched =
          watchlistIds.has(`team:${m.away.teamId}`) ||
          watchlistIds.has(`team:${m.home.teamId}`);
        if (teamWatched) return true;
        const playerWatched =
          m.away.rotationPlayers.some((p) =>
            watchlistIds.has(`player:${p.playerId}`)
          ) ||
          m.home.rotationPlayers.some((p) =>
            watchlistIds.has(`player:${p.playerId}`)
          );
        return playerWatched;
      }
      return true;
    });
  }, [data.matchups, matchupFilter, watchlistIds]);

  const renderPlayerQuickRow = (p: GameDayPlayerLine) => {
    const watched = watchlistIds.has(`player:${p.playerId}`);
    const posLabel = String(p.position || '').trim();
    return (
      <div
        key={p.playerId}
        onClick={() => onInspectEntity('player', p.playerId)}
        className="px-2.5 py-1.5 hover:bg-[#182338] active:bg-[#182338] cursor-pointer transition-colors text-xs space-y-0.5"
      >
        {/* Línea 1 (Identidad) & Línea 2 (Box score principal con salto si en ancho no cabe) */}
        <div className="flex items-baseline justify-between gap-x-2 gap-y-0.5 flex-wrap">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <button
              type="button"
              aria-label={`Alternar favorito ${p.playerName}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggleWatchlist(`player:${p.playerId}`);
              }}
              className="w-5 h-5 -ml-0.5 flex items-center justify-center rounded text-slate-500 hover:text-orange-400 shrink-0"
            >
              <Star
                className={`w-3 h-3 ${
                  watched ? 'fill-orange-400 text-orange-400' : ''
                }`}
              />
            </button>
            <PlayerAvatar
              playerId={p.playerId}
              name={p.playerName}
              teamAbbr={p.teamAbbr}
              size="xs"
            />
            <div className="flex items-center gap-1 min-w-0 flex-1">
              {posLabel && (
                <span className="font-mono text-[10px] font-semibold text-slate-400 shrink-0">
                  {posLabel}
                </span>
              )}
              <span
                title={p.playerName}
                className="font-semibold text-slate-100 text-xs leading-tight break-words"
              >
                {p.playerName}
              </span>
            </div>
          </div>

          <div className="font-mono tabular-nums text-xs font-bold text-slate-100 whitespace-nowrap pl-6 sm:pl-0 shrink-0 ml-auto">
            {p.points}P · {p.rebounds}R · {p.assists}A
          </div>
        </div>

        {/* Línea 3: El resto de los datos (minutos, tiro e impacto / valoración) */}
        <div className="pl-6 sm:pl-7 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400">
          <div className="truncate min-w-0 text-slate-400">
            <span>{p.minutes.toFixed(0)}m</span>
            <span className="text-slate-600" aria-hidden="true"> · </span>
            <span>{p.fgm}/{p.fga} TC</span>
            {p.fg3m > 0 && (
              <>
                <span className="text-slate-600" aria-hidden="true"> · </span>
                <span>{p.fg3m} T3</span>
              </>
            )}
          </div>

          <div className="shrink-0 text-right whitespace-nowrap">
            {experienceMode === 'advanced' ? (
              <span className="text-orange-300 font-medium">
                GmSc {p.gameScore.toFixed(1)}
              </span>
            ) : (
              <span
                className={
                  p.plusMinus > 0
                    ? 'text-emerald-400 font-medium'
                    : p.plusMinus < 0
                    ? 'text-rose-400 font-medium'
                    : 'text-slate-400 font-medium'
                }
              >
                {p.plusMinus >= 0 ? `+${p.plusMinus}` : p.plusMinus} +/-
              </span>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderMatchupCard = (m: GameDayMatchupCard) => {
    const isExpanded = expandedEventIds.has(m.eventId);
    const takeaways =
      experienceMode === 'simple'
        ? m.keyTakeawaysSimple
        : m.keyTakeawaysAdvanced;
    const contextColorClass =
      m.contextTone === 'amber'
        ? 'text-amber-300'
        : m.contextTone === 'emerald'
        ? 'text-emerald-400'
        : 'text-slate-400';

    const matchHighlightEntities = [
      m.away.name,
      m.home.name,
      m.away.shortName,
      m.home.shortName,
      ...m.away.rotationPlayers.map((p) => p.playerName),
      ...m.home.rotationPlayers.map((p) => p.playerName),
    ].filter((x): x is string => Boolean(x));

    const awayBrand = getTeamBrandColors(m.away.abbr, m.away.teamId);
    const homeBrand = getTeamBrandColors(m.home.abbr, m.home.teamId);

    return (
      <article
        key={m.eventId}
        className={`bg-[#131C2E] border rounded-xl sm:rounded-lg overflow-hidden flex flex-col justify-between transition-colors ${
          m.isExhibition
            ? 'border-amber-500/40 hover:border-amber-400/65'
            : 'border-[#1E293B] hover:border-orange-500/40'
        }`}
      >
        {isV2 && (
          <div
            aria-hidden="true"
            className="h-[3px] w-full shrink-0"
            style={{
              background: `linear-gradient(90deg, ${awayBrand.primary} 0%, ${awayBrand.primary} 45%, ${homeBrand.primary} 55%, ${homeBrand.primary} 100%)`,
            }}
          />
        )}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onOpenReport(m.eventId)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenReport(m.eventId);
            }
          }}
          className="cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75"
        >
          {/* Top Metadata Line (Zero-Pill clean inline typography) */}
          <div className="px-4 py-2.5 border-b border-[#1E293B] bg-[#0F172A]/60 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 min-w-0 truncate">
              {Array.isArray(m.heroicClinchers) && m.heroicClinchers.length > 0 && (() => {
                const leadHc = m.heroicClinchers[0];
                const isBB = leadHc.shotType === 'buzzer_beater';
                return (
                  <>
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap shrink-0 ${
                        isBB
                          ? 'bg-orange-500/15 border-orange-500/40 text-orange-300'
                          : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      }`}
                    >
                      {isBB ? (
                        <Zap className="w-3 h-3 text-orange-400 shrink-0" />
                      ) : (
                        <Target className="w-3 h-3 text-emerald-400 shrink-0" />
                      )}
                      <span>{isBB ? 'Buzzer Beater' : 'Game Winner'}</span>
                    </span>
                    <span className="text-slate-600" aria-hidden="true">
                      ·
                    </span>
                  </>
                );
              })()}
              <span className={`font-semibold whitespace-nowrap ${contextColorClass}`}>
                {m.contextTag}
              </span>
              {m.isExhibition && (
                <>
                  <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[11px] text-amber-200/80 hidden sm:inline whitespace-nowrap">
                    No computa en Temporada Regular
                  </span>
                </>
              )}
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="font-mono tabular-nums text-slate-400 whitespace-nowrap">
                Dif. {m.margin} pts
              </span>
              {experienceMode === 'advanced' && (
                <>
                  <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-slate-400 hidden sm:inline whitespace-nowrap">
                    Pace {m.pace.toFixed(1)}
                  </span>
                </>
              )}
            </div>
            <span className="font-mono tabular-nums text-[11px] text-orange-300/90 whitespace-nowrap shrink-0">
              Total {m.totalPoints} PTS · Ver crónica →
            </span>
          </div>

          {/* Scoreboard Rows (Visitor & Home) */}
          <div className="p-4 space-y-2.5 border-b border-[#1E293B]">
            {[
              { side: m.away, roleLabel: 'Visitante' },
              { side: m.home, roleLabel: 'Local' },
            ].map(({ side, roleLabel }) => {
              const teamWatched = watchlistIds.has(`team:${side.teamId}`);
              return (
                <div
                  key={side.abbr}
                  className="flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={`Alternar seguimiento ${side.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleWatchlist(`team:${side.teamId}`);
                      }}
                      className="min-w-[32px] min-h-[32px] -ml-1.5 flex items-center justify-center rounded text-slate-500 hover:text-orange-400 shrink-0"
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${
                          teamWatched ? 'fill-orange-400 text-orange-400' : ''
                        }`}
                      />
                    </button>
                    <TeamLogo
                      abbr={side.abbr}
                      teamId={side.teamId}
                      size="sm"
                      framed
                    />
                    <div className="text-left min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`font-mono text-xs font-bold whitespace-nowrap ${
                            side.isWinner
                              ? 'text-orange-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {side.abbr}
                        </span>
                        <span
                          className={`text-sm truncate ${
                            side.isWinner
                              ? 'font-semibold text-slate-100'
                              : 'font-normal text-slate-300'
                          }`}
                        >
                          {side.name}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono tabular-nums flex flex-wrap items-center gap-x-1.5">
                        <span>{side.recordAfter}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-sans">{roleLabel}</span>
                        {side.isBackToBack && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-300 font-sans">
                              Sin descanso (B2B)
                            </span>
                          </>
                        )}
                        {(() => {
                          const teamInj = injuriesIndex.byTeamAbbr.get(
                            side.abbr.toUpperCase()
                          );
                          if (!teamInj || teamInj.totalInjured === 0) return null;
                          const tip = teamInj.injuries
                            .slice(0, 5)
                            .map((x) => `${x.name} (${x.shortTag}: ${x.detailEs})`)
                            .join(' | ');
                          const summaryTxt =
                            teamInj.outOrIrCount > 0
                              ? `${teamInj.outOrIrCount} Out/IR`
                              : `${teamInj.totalInjured} en parte`;
                          return (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                title={`Parte médico actual ${side.abbr}: ${tip}`}
                                className="font-sans text-rose-300/90"
                              >
                                Parte: {summaryTxt}
                                {teamInj.vacatedMinutes >= 15
                                  ? ` (-${teamInj.vacatedMinutes.toFixed(0)}m)`
                                  : ''}
                              </span>
                            </>
                          );
                        })()}
                        {experienceMode === 'advanced' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{side.efgPct.toFixed(1)}% eFG</span>
                            <span aria-hidden="true">·</span>
                            <span>{side.fg3m} T3</span>
                            <span aria-hidden="true">·</span>
                            <span>{side.tov} PER</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`font-mono tabular-nums text-xl sm:text-2xl shrink-0 ${
                      side.isWinner
                        ? 'font-bold text-slate-100'
                        : 'font-medium text-slate-400'
                    }`}
                  >
                    {side.score}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Star Matchup Strip */}
          {(m.away.topPlayer || m.home.topPlayer) && (
            <div className="px-4 py-2.5 border-b border-[#1E293B] bg-[#0B1120]/45 grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3 text-xs">
              {[m.away.topPlayer, m.home.topPlayer].map((tp, idx) =>
                tp ? (
                  <button
                    key={tp.playerId}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onInspectEntity('player', tp.playerId);
                    }}
                    className="flex items-center justify-between gap-2 text-left hover:text-orange-300 transition-colors min-w-0"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <PlayerAvatar
                        playerId={tp.playerId}
                        name={tp.playerName}
                        teamAbbr={tp.teamAbbr}
                        size="xs"
                      />
                      <span className="truncate font-medium text-slate-200">
                        <span className="font-mono text-slate-400 mr-1.5">
                          {tp.teamAbbr}
                        </span>
                        {tp.playerName}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-300 whitespace-nowrap shrink-0">
                      {tp.points}P · {tp.rebounds}R · {tp.assists}A
                    </span>
                  </button>
                ) : (
                  <div key={idx} className="text-slate-500">
                    —
                  </div>
                )
              )}
            </div>
          )}

          {/* Heroic Clincher Callout (Buzzer Beater / Game Winner) */}
          {Array.isArray(m.heroicClinchers) && m.heroicClinchers.length > 0 && (
            <div className="px-4 py-2 border-b border-[#1E293B] bg-[#0B1120]/70 space-y-1.5">
              {m.heroicClinchers.map((hc, hcIdx) => {
                const isBB = hc.shotType === 'buzzer_beater';
                return (
                  <div
                    key={hc.id || `${hc.eventId}-${hc.shotType}-${hcIdx}`}
                    className={`flex items-start gap-2 rounded-md border px-2.5 py-1.5 text-xs ${
                      isBB
                        ? 'bg-orange-500/10 border-orange-500/35 text-orange-100'
                        : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-100'
                    }`}
                  >
                    {isBB ? (
                      <Zap className="w-3.5 h-3.5 text-orange-400 shrink-0 mt-0.5" />
                    ) : (
                      <Target className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1 leading-snug">
                      <span
                        className={`font-semibold ${
                          isBB ? 'text-orange-300' : 'text-emerald-300'
                        }`}
                      >
                        {isBB ? 'Buzzer Beater sobre la bocina' : 'Game Winner decisivo'}
                      </span>{' '}
                      <span className="font-mono text-[11px] text-slate-300">
                        ({isBB ? `0.0s · reloj ${hc.clock}` : `${hc.clock}`} · {hc.periodLabel})
                      </span>
                      <span className="text-slate-400"> · </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (hc.playerId) onInspectEntity('player', hc.playerId);
                        }}
                        className="font-semibold text-white hover:text-orange-300 underline-offset-2 hover:underline"
                      >
                        {hc.jersey ? `#${hc.jersey} ` : ''}
                        {hc.playerName}
                      </button>{' '}
                      <span className="font-mono text-[11px] text-slate-400">
                        ({hc.teamAbbr})
                      </span>
                      {hc.actionEs ? (
                        <span className="text-slate-300"> — {hc.actionEs}</span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 2 Automatic Tactical Game Keys */}
          <div className="px-4 py-3 space-y-1.5">
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex items-center justify-between text-[11px] text-slate-400"
            >
              <span className="font-medium text-slate-300">
                Claves del partido
              </span>
              <MetricInfoTooltip
                helpKey="gamedayMatchKeys"
                align="right"
                iconClassName="w-3 h-3"
              />
            </div>
            <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
              {takeaways.map((sentence, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="font-mono text-orange-400 shrink-0 mt-0.5">
                    {idx + 1}.
                  </span>
                  <span>
                    {renderHighlightedInline(sentence, matchHighlightEntities)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Action Bar: Full Scouting Report Modal + Quick Inline Players Drawer */}
        <div className="border-t border-[#1E293B]">
          <div className="grid grid-cols-2 divide-x divide-[#1E293B]">
            <button
              type="button"
              onClick={() => onOpenReport(m.eventId)}
              className="min-h-[44px] px-3 py-2 flex items-center justify-center gap-1.5 text-xs font-semibold text-orange-400 hover:bg-[#182338] active:bg-[#182338] transition-colors whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>Informe y crónica</span>
            </button>

            <button
              type="button"
              onClick={() => toggleExpandMatchup(m.eventId)}
              className="min-h-[44px] px-3 py-2 flex items-center justify-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white hover:bg-[#182338] active:bg-[#182338] transition-colors whitespace-nowrap"
            >
              <span>
                {isExpanded
                  ? 'Ocultar protagonistas'
                  : `Protagonistas (${
                      m.away.rotationPlayers.length +
                      m.home.rotationPlayers.length
                    })`}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform shrink-0 ${
                  isExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>

          {isExpanded && (
            <div className="border-t border-[#1E293B] bg-[#0B1120]/60 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#1E293B]">
              {[m.away, m.home].map((side) => (
                <div key={side.abbr} className="divide-y divide-[#1E293B]/70 min-w-0">
                  <div className="px-2.5 py-1.5 bg-[#0F172A]/80 flex items-center justify-between text-[11px] text-slate-300 gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => onInspectEntity('team', side.teamId)}
                      className="inline-flex items-center gap-1.5 font-semibold hover:text-orange-300 transition-colors min-w-0 truncate"
                    >
                      <TeamLogo abbr={side.abbr} teamId={side.teamId} size="xs" />
                      <span className="truncate">
                        {side.shortName || side.name} ({side.score})
                      </span>
                    </button>
                    <span className="font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                      {experienceMode === 'advanced'
                        ? `OffRtg ${side.offRtg.toFixed(1)}`
                        : `${side.ast} AST · ${side.reb} REB`}
                    </span>
                  </div>
                  {side.rotationPlayers.length === 0 ? (
                    <p className="p-2.5 text-xs text-slate-500">
                      Sin desglose individual registrado en esta fecha.
                    </p>
                  ) : (
                    getOrderedProtagonists(side.rotationPlayers).map(renderPlayerQuickRow)
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </article>
    );
  };

  return (
            <section
              className={`space-y-3 ${hiddenOnMobile ? 'hidden lg:block' : ''}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Activity className="w-4 h-4 text-orange-400 shrink-0" />
                  <h2 className="text-sm font-semibold text-slate-100">
                    {sectionNumber}. Radiografía de los {data.matchups.length} Partidos y Claves del Resultado
                  </h2>
                  <MetricInfoTooltip helpKey="gamedayMatchKeys" align="left" />
                </div>

                {/* Interactive Matchup Filter Buttons */}
                <div className="flex items-center gap-1 p-1 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar">
                  {(
                    [
                      { id: 'all', label: `Todos (${data.matchups.length})` },
                      {
                        id: 'close',
                        label: `Apretados (${data.pulse.closeGamesCount})`,
                      },
                      { id: 'watchlist', label: 'Mis favoritos' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setMatchupFilter(f.id)}
                      className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                        matchupFilter === f.id
                          ? 'bg-orange-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredMatchups.length === 0 ? (
                <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg py-10 px-6 text-center">
                  <p className="text-sm font-medium text-slate-200">
                    No hay partidos en esta fecha que coincidan con el filtro seleccionado.
                  </p>
                  <button
                    type="button"
                    onClick={() => setMatchupFilter('all')}
                    className="mt-3 px-3.5 py-1.5 text-xs font-semibold bg-orange-500 text-slate-950 rounded-lg hover:bg-orange-400 transition-colors"
                  >
                    Mostrar todos los partidos ({data.matchups.length})
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
                  {filteredMatchups.map(renderMatchupCard)}
                </div>
              )}
            </section>
  );
}
