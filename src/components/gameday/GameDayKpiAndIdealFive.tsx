import { Star, Trophy } from 'lucide-react';
import type { ExperienceMode, GameDayPayload } from '../../types/nba';
import { formatSigned } from '../../utils/analytics';
import { MetricInfoTooltip } from '../MetricUiHelpers';
import { PlayerAvatar, TeamLogo, getTeamBrandColors } from '../NbaVisuals';
import { useThemeStyle } from '../../context/ThemeStyleContext';
import { useExperienceMetrics } from '../../context/ExperienceMetricsContext';

interface GameDayKpiPulseStripProps {
  data: GameDayPayload;
  experienceMode: ExperienceMode;
  hiddenOnMobile: boolean;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
}

export function GameDayKpiPulseStrip({
  data,
  experienceMode,
  hiddenOnMobile,
  onInspectEntity,
}: GameDayKpiPulseStripProps) {
  const ptsDiffVsLeague =
    data.pulse.avgTotalPoints - data.pulse.leagueAvgTotalPoints;

  return (
    <div className={hiddenOnMobile ? 'hidden lg:block' : ''}>
              <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-xl sm:rounded-lg overflow-hidden [&>*:nth-child(odd)]:border-r [&>*:nth-child(odd)]:border-[#1E293B] [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(-n+2)]:border-[#1E293B] lg:[&>*]:border-b-0 lg:[&>*]:border-r lg:[&>*:last-child]:border-r-0">
        {/* KPI 1: Pulso de la Jornada */}
        <div className="p-3.5 sm:p-4 min-w-0 flex flex-col">
          <div className="flex items-start justify-between gap-1.5 text-[11px] sm:text-xs text-slate-400 leading-snug">
            <span>Pulso de la jornada</span>
            <div className="shrink-0">
              <MetricInfoTooltip helpKey="gamedayPulse" />
            </div>
          </div>
          <p className="mt-1.5 text-sm sm:text-base font-semibold font-mono tabular-nums text-slate-100 leading-snug">
            {data.pulse.gamesCount} PJ · {data.pulse.avgTotalPoints.toFixed(1)}{' '}
            <span className="text-[11px] font-sans font-normal text-slate-400">
              PTS
            </span>
          </p>
          <p className="mt-1 text-[11px] sm:text-xs font-mono tabular-nums text-slate-300 leading-snug">
            {data.pulse.closeGamesCount} apretados (≤5)
          </p>
          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400 leading-snug">
            {formatSigned(ptsDiffVsLeague, 1)} vs media NBA
          </p>
        </div>

        {/* KPI 2: MVP de la Noche */}
        <div
          onClick={() =>
            data.mvpOfTheNight &&
            onInspectEntity('player', data.mvpOfTheNight.playerId)
          }
          className={`p-3.5 sm:p-4 min-w-0 flex flex-col transition-colors ${
            data.mvpOfTheNight
              ? 'hover:bg-[#182338] active:bg-[#182338] cursor-pointer'
              : ''
          }`}
        >
          <div className="flex items-start justify-between gap-1.5 text-[11px] sm:text-xs text-slate-400 leading-snug">
            <span>MVP de la noche</span>
            <div className="shrink-0">
              <MetricInfoTooltip helpKey="gamedayMvp" />
            </div>
          </div>
          <div className="mt-1.5 flex items-start gap-2.5 min-w-0">
            {data.mvpOfTheNight && (
              <div className="shrink-0 pt-0.5">
                <PlayerAvatar
                  playerId={data.mvpOfTheNight.playerId}
                  name={data.mvpOfTheNight.playerName}
                  teamAbbr={data.mvpOfTheNight.teamAbbr}
                  showTeamBadge
                  size="sm"
                />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm sm:text-base font-semibold text-slate-100 leading-snug break-words">
                {data.mvpOfTheNight ? data.mvpOfTheNight.playerName : '—'}
              </p>
              {data.mvpOfTheNight ? (
                <>
                  <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-orange-400 leading-snug">
                    {data.mvpOfTheNight.points}P · {data.mvpOfTheNight.rebounds}R ·{' '}
                    {data.mvpOfTheNight.assists}A
                  </p>
                  <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400 leading-snug">
                    GmSc {data.mvpOfTheNight.gameScore.toFixed(1)}
                  </p>
                </>
              ) : (
                <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-slate-400 leading-snug">
                  Sin registros
                </p>
              )}
            </div>
          </div>
        </div>

        {/* KPI 3: Mayor Explosión Individual */}
        <div
          onClick={() =>
            data.topExplosion &&
            onInspectEntity('player', data.topExplosion.playerId)
          }
          className={`p-3.5 sm:p-4 min-w-0 flex flex-col transition-colors ${
            data.topExplosion
              ? 'hover:bg-[#182338] active:bg-[#182338] cursor-pointer'
              : ''
          }`}
        >
          <div className="flex items-start justify-between gap-1.5 text-[11px] sm:text-xs text-slate-400 leading-snug">
            <span>Mayor explosión vs media 2026-27</span>
            <div className="shrink-0">
              <MetricInfoTooltip helpKey="gamedaySingleZ" />
            </div>
          </div>
          <div className="mt-1.5 flex items-start gap-2.5 min-w-0">
            {data.topExplosion && (
              <div className="shrink-0 pt-0.5">
                <PlayerAvatar
                  playerId={data.topExplosion.playerId}
                  name={data.topExplosion.playerName}
                  teamAbbr={data.topExplosion.teamAbbr}
                  showTeamBadge
                  size="sm"
                />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm sm:text-base font-semibold text-slate-100 leading-snug break-words">
                {data.topExplosion ? data.topExplosion.playerName : '—'}
              </p>
              {data.topExplosion ? (
                <>
                  <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-emerald-400 leading-snug">
                    ▲{' '}
                    {data.topExplosion.triggerNightDisplay ||
                      `${data.topExplosion.points} PTS`}{' '}
                    (
                    {data.topExplosion.triggerDeltaDisplay
                      ? data.topExplosion.triggerDeltaDisplay.startsWith('+') ||
                        data.topExplosion.triggerDeltaDisplay.startsWith('-')
                        ? data.topExplosion.triggerDeltaDisplay
                        : (data.topExplosion.triggerDeltaNumeric >= 0 ? '+' : '') +
                          data.topExplosion.triggerDeltaDisplay
                      : formatSigned(data.topExplosion.ptsDelta, 1)}
                    )
                  </p>
                  <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400 leading-snug break-words">
                    {data.topExplosion.triggerCategoryId === 'career_high'
                      ? `vs ${data.topExplosion.triggerBaselineDisplay}`
                      : `vs media 26-27: ${
                          data.topExplosion.triggerBaselineDisplay ||
                          data.topExplosion.ptsAvg.toFixed(1)
                        }`}
                  </p>
                </>
              ) : (
                <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-slate-400 leading-snug">
                  Sin explosiones atípicas
                </p>
              )}
            </div>
          </div>
        </div>

        {/* KPI 4: Golpe en la Mesa Colectivo */}
        <div
          onClick={() =>
            data.statementTeamWin &&
            onInspectEntity('team', data.statementTeamWin.teamId)
          }
          className={`p-3.5 sm:p-4 min-w-0 flex flex-col transition-colors ${
            data.statementTeamWin
              ? 'hover:bg-[#182338] active:bg-[#182338] cursor-pointer'
              : ''
          }`}
        >
          <div className="flex items-start justify-between gap-1.5 text-[11px] sm:text-xs text-slate-400 leading-snug">
            <span>Golpe en la mesa</span>
            <div className="shrink-0">
              <MetricInfoTooltip helpKey="gamedayTeamStatement" />
            </div>
          </div>
          <div className="mt-1.5 flex items-start gap-2.5 min-w-0">
            {data.statementTeamWin && (
              <div className="shrink-0 pt-0.5">
                <TeamLogo
                  abbr={data.statementTeamWin.teamAbbr}
                  teamId={data.statementTeamWin.teamId}
                  size="sm"
                  framed
                />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm sm:text-base font-semibold text-slate-100 leading-snug break-words">
                {data.statementTeamWin ? data.statementTeamWin.teamName : '—'}
              </p>
              {data.statementTeamWin ? (
                <>
                  <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-slate-200 leading-snug">
                    {data.statementTeamWin.isHome ? 'vs' : '@'}{' '}
                    {data.statementTeamWin.opponentAbbr} ·{' '}
                    {data.statementTeamWin.scoreDisplay} (+
                    {data.statementTeamWin.margin})
                  </p>
                  <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400 leading-snug break-words">
                    {experienceMode === 'advanced'
                      ? (data.statementTeamWin.summaryAdvanced || '')
                          .replace(/\s*\([^)]*\)\s*$/, '')
                          .trim() ||
                        `NetRtg +${Number(data.statementTeamWin.netRtg ?? 0).toFixed(1)} · ${Number(data.statementTeamWin.efgPct ?? 0).toFixed(1)}% eFG`
                      : `${Number(data.statementTeamWin.efgPct ?? 0).toFixed(1)}% eFG`}
                  </p>
                </>
              ) : (
                <p className="mt-0.5 text-[11px] sm:text-xs font-mono tabular-nums text-slate-400 leading-snug">
                  —
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface GameDayIdealFiveSectionProps {
  data: GameDayPayload;
  sectionNumber: string;
  hiddenOnMobile: boolean;
  watchlistIds: Set<string>;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
}

export function GameDayIdealFiveSection({
  data,
  sectionNumber,
  hiddenOnMobile,
  watchlistIds,
  onToggleWatchlist,
  onInspectEntity,
}: GameDayIdealFiveSectionProps) {
  const { isV2 } = useThemeStyle();
  const { isMetricAllowed } = useExperienceMetrics();
  const allowGmSc = isMetricAllowed('gameScore');
  const allowTsPct = isMetricAllowed('tsPct');

  if (data.idealFive.length === 0) return null;

  return (
            <section
              className={`space-y-3 ${hiddenOnMobile ? 'hidden lg:block' : ''}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Trophy className="w-4 h-4 text-orange-400 shrink-0" />
                  <h2 className="text-sm font-semibold text-slate-100 truncate">
                    {sectionNumber}. Quinteto Ideal de la Noche (Los 5 Reyes de la Jornada)
                  </h2>
                  <MetricInfoTooltip helpKey="gamedayIdealFive" align="left" />
                </div>
                <span className="text-xs text-slate-400 hidden sm:inline whitespace-nowrap">
                  Ordenados por valoración integral Game Score
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2.5">
                {data.idealFive.map((p, idx) => {
                  const watched = watchlistIds.has(`player:${p.playerId}`);
                  const playerBrand = getTeamBrandColors(p.teamAbbr, null);
                  return (
                    <div
                      key={p.playerId}
                      onClick={() => onInspectEntity('player', p.playerId)}
                      style={
                        isV2
                          ? {
                              borderTopColor: idx === 0 ? '#F59E0B' : `${playerBrand.primary}88`,
                              borderTopWidth: '2px',
                              background:
                                idx === 0
                                  ? 'linear-gradient(180deg, rgba(245, 158, 11, 0.08) 0%, #0F182B 55%)'
                                  : `linear-gradient(180deg, ${playerBrand.primary}14 0%, #0F182B 50%)`,
                            }
                          : undefined
                      }
                      className="min-w-0 bg-[#131C2E] border border-[#1E293B] hover:border-orange-500/40 hover:bg-[#182338] active:bg-[#182338] rounded-lg p-3 cursor-pointer transition-colors flex flex-col justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-start justify-between gap-1.5 min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <PlayerAvatar
                              playerId={p.playerId}
                              name={p.playerName}
                              teamAbbr={p.teamAbbr}
                              showTeamBadge
                              size="sm"
                              accentTone={idx === 0 ? 'orange' : 'default'}
                            />
                            <div className="min-w-0">
                              <p className="font-mono text-[10px] text-orange-400 font-semibold truncate">
                                #{idx + 1} {idx === 0 ? '· MVP Noche' : '· Quinteto'}
                              </p>
                              <p
                                title={p.playerName}
                                className="text-xs font-semibold text-slate-100 truncate"
                              >
                                {p.playerName}
                              </p>
                              <p className="text-[11px] text-slate-400 truncate">
                                {p.teamAbbr} · {p.isHome ? 'vs' : '@'} {p.opponentAbbr} ({p.result})
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label={`Alternar seguimiento ${p.playerName}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleWatchlist(`player:${p.playerId}`);
                            }}
                            className="w-7 h-7 -m-1 flex items-center justify-center rounded-md text-slate-400 hover:text-orange-400 shrink-0"
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${
                                watched ? 'fill-orange-400 text-orange-400' : ''
                              }`}
                            />
                          </button>
                        </div>

                        <div className="mt-2.5 pt-2 border-t border-[#1E293B] font-mono tabular-nums min-w-0">
                          <p className="text-sm font-bold text-slate-100 truncate">
                            {p.points}P · {p.rebounds}R · {p.assists}A
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-300 truncate">
                            {allowGmSc ? `GmSc ${p.gameScore.toFixed(1)} · ` : ''}
                            {allowTsPct
                              ? `${p.tsPct.toFixed(0)}% TS · `
                              : p.fga > 0
                              ? `${Math.round((p.fgm / p.fga) * 100)}% TC · `
                              : ''}
                            {p.plusMinus >= 0 ? `+${p.plusMinus}` : p.plusMinus}
                          </p>
                          <p className="mt-0.5 text-[11px] text-emerald-400 truncate">
                            {p.ptsDelta >= 0
                              ? `▲ +${p.ptsDelta.toFixed(1)} vs media (${p.ptsBaselineAvg.toFixed(
                                  1
                                )})`
                              : `Media: ${p.ptsBaselineAvg.toFixed(1)} PTS`}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-0.5 text-[11px] text-slate-400">
                        <span className="truncate">{p.position} · {p.minutes.toFixed(0)} MIN</span>
                        <span className="text-orange-400/90 font-medium shrink-0">Ficha →</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
  );
}
