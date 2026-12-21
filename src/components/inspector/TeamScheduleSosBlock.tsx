import { useMemo } from 'react';
import { ArrowRight, CalendarDays } from 'lucide-react';
import type { TeamSummary } from '../../types/nba';
import {
  SOS_QUADRANT_META,
  buildScheduleSosFatigueReport,
} from '../../utils/scheduleSosFatigueEngine';
import { TeamLogo } from '../NbaVisuals';

interface TeamScheduleSosBlockProps {
  team: TeamSummary;
  teams: TeamSummary[];
  onOpenSosFatigueHub?: (teamAbbr: string) => void;
}

export function TeamScheduleSosBlock({
  team,
  teams,
  onOpenSosFatigueHub,
}: TeamScheduleSosBlockProps) {
  const profile = useMemo(() => {
    if (!teams || teams.length === 0) return null;
    const report = buildScheduleSosFatigueReport(teams);
    return report.teamsByAbbr[team.abbreviation.toUpperCase()] ?? null;
  }, [teams, team.abbreviation]);

  if (!profile) return null;

  const fat14 = profile.fatigueByWindow[14];
  const sos14 = profile.futureSos14d;
  const sosRest = profile.futureSosRest;
  const quadrant = SOS_QUADRANT_META[profile.quadrantByHorizon.rest];

  return (
    <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 sm:p-5 space-y-3.5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] pb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <CalendarDays className="w-4 h-4 text-orange-400 shrink-0" />
            <h3 className="text-sm font-bold text-slate-100">
              Calendario, SOS Híbrido y Fatiga (Próximos 14 días)
            </h3>
            <span className="text-[11px] text-slate-400">
              · {quadrant.label}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Modelo híbrido (%V + NetRtg + Casa/Fuera) ·{' '}
            {fat14.alerts.length > 0 ? (
              <span className="text-amber-300 font-medium">
                Alertas 14d: {fat14.alerts.join(' · ')}
              </span>
            ) : (
              <span className="text-emerald-300">
                Sin alertas críticas (B2B / 3-en-4 / 4-en-6 / gira) en 14d
              </span>
            )}
          </p>
        </div>

        {onOpenSosFatigueHub && (
          <button
            type="button"
            onClick={() => onOpenSosFatigueHub(team.abbreviation)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#0B1120] border border-[#334155] text-slate-200 hover:border-orange-500/60 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0"
          >
            <span>Abrir en SOS y Fatiga</span>
            <ArrowRight className="w-3 h-3 text-orange-400" />
          </button>
        )}
      </div>

      {/* 4 Compact Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#0B1120] border border-[#1E293B] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
        <div className="p-3">
          <div className="text-[11px] text-slate-400">SOS Pasado</div>
          <div className="font-mono tabular-nums text-sm font-bold text-slate-100 mt-0.5">
            {profile.pastSos.gamesCount > 0
              ? `${profile.pastSos.hybridSos.toFixed(1)} (#${profile.pastSos.rank})`
              : '—'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            Rivales {(profile.pastSos.oppWinPct * 100).toFixed(1)}% · Net{' '}
            {profile.pastSos.oppNetRtg >= 0 ? '+' : ''}
            {profile.pastSos.oppNetRtg.toFixed(1)}
          </div>
        </div>

        <div className="p-3">
          <div className="text-[11px] text-slate-400">SOS Resto Temp.</div>
          <div className="font-mono tabular-nums text-sm font-bold text-slate-100 mt-0.5">
            {sosRest.gamesCount > 0
              ? `${sosRest.hybridSos.toFixed(1)} (#${sosRest.rank})`
              : '0 PJ'}
          </div>
          <div
            className={`text-[11px] font-mono tabular-nums mt-0.5 ${
              profile.deltaSosRest > 1
                ? 'text-rose-400'
                : profile.deltaSosRest < -1
                ? 'text-emerald-400'
                : 'text-slate-500'
            }`}
          >
            {sosRest.gamesCount > 0
              ? `Δ ${profile.deltaSosRest > 0 ? '+' : ''}${profile.deltaSosRest.toFixed(1)} · ${sosRest.gamesCount} PJ`
              : 'Temporada cerrada'}
          </div>
        </div>

        <div className="p-3">
          <div className="text-[11px] text-slate-400">SOS Próx. 14d</div>
          <div className="font-mono tabular-nums text-sm font-bold text-slate-100 mt-0.5">
            {sos14.gamesCount > 0
              ? `${sos14.hybridSos.toFixed(1)} (#${sos14.rank})`
              : '0 PJ'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            {sos14.gamesCount > 0
              ? `${sos14.gamesCount} PJ (${sos14.homeGames}C / ${sos14.awayGames}F)`
              : 'Sin partidos en 14d'}
          </div>
        </div>

        <div className="p-3">
          <div className="text-[11px] text-slate-400">Fatiga Próx. 14d</div>
          <div
            className={`font-mono tabular-nums text-sm font-bold mt-0.5 ${
              fat14.fatigueTier === 'critical'
                ? 'text-rose-400'
                : fat14.fatigueTier === 'high'
                ? 'text-amber-300'
                : fat14.fatigueTier === 'favorable'
                ? 'text-emerald-400'
                : 'text-sky-300'
            }`}
          >
            {fat14.fatigueScore.toFixed(0)}/100 · {fat14.fatigueTierLabel}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            {fat14.b2bCount} B2B · {fat14.threeInFourCount}× 3-en-4 ·{' '}
            {fat14.fourInSixCount}× 4-en-6
          </div>
        </div>
      </div>

      {/* Upcoming 6-Game Strip */}
      {profile.nextGames.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-400">
            Próximos {profile.nextGames.length} encuentros (sede, descanso y dificultad)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {profile.nextGames.map((g) => (
              <div
                key={g.gameId}
                className="px-2.5 py-2 rounded-md bg-[#0B1120] border border-[#1E293B] text-[11px] font-mono tabular-nums space-y-1"
              >
                <div className="flex items-center justify-between text-slate-400">
                  <span>{g.dateShortEs}</span>
                  <span
                    className={
                      g.isB2B
                        ? 'text-rose-400 font-bold'
                        : g.is3In4
                        ? 'text-amber-300 font-semibold'
                        : 'text-slate-400'
                    }
                  >
                    {g.isB2B
                      ? 'B2B'
                      : g.restDaysBefore !== null
                      ? `${g.restDaysBefore}d`
                      : '—'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <TeamLogo abbr={g.opponentAbbr} size="xs" />
                  <span className="font-bold text-slate-100">
                    {g.isHome ? 'vs' : '@'} {g.opponentAbbr}
                  </span>
                </div>
                <div className="text-[10.5px] text-slate-500">
                  SOS {g.gameDifficulty.toFixed(0)}
                  {g.roadTripLength ? ` · G#${g.roadTripIndex}/${g.roadTripLength}` : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
