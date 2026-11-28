import { useMemo, useState } from 'react';
import { Activity, ExternalLink, Shield, Zap } from 'lucide-react';
import type { NbaOfficialTrackingData } from '../types/nba';

interface NbaBlueprintTrackingPanelProps {
  tracking: NbaOfficialTrackingData;
  awayAbbr: string;
  homeAbbr: string;
}

function formatSigned(val: number): string {
  return val >= 0 ? `+${val.toFixed(1)}` : val.toFixed(1);
}

function resolveTopGravityDimension(g: {
  onBallPerimeter: number;
  offBallPerimeter: number;
  onBallInterior: number;
  offBallInterior: number;
}): { label: string; value: number } {
  const dims = [
    { label: 'Perímetro con balón', value: g.onBallPerimeter },
    { label: 'Perímetro sin balón', value: g.offBallPerimeter },
    { label: 'Interior con balón', value: g.onBallInterior },
    { label: 'Interior sin balón', value: g.offBallInterior },
  ];
  dims.sort((a, b) => b.value - a.value);
  return dims[0];
}

function resolveTopLeveragePillars(l: {
  shooting: number;
  creation: number;
  onBallDefense: number;
  rebounding: number;
  turnovers: number;
}): Array<{ label: string; value: number }> {
  const pillars = [
    { label: 'Tiro', value: l.shooting },
    { label: 'Creación', value: l.creation },
    { label: 'Def. balón', value: l.onBallDefense },
    { label: 'Rebote', value: l.rebounding },
    { label: 'Pérdidas', value: l.turnovers },
  ];
  return pillars
    .filter((p) => Math.abs(p.value) >= 0.4)
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
    .slice(0, 2);
}

export function NbaBlueprintTrackingPanel({
  tracking,
  awayAbbr,
  homeAbbr,
}: NbaBlueprintTrackingPanelProps) {
  const [teamFilter, setTeamFilter] = useState<'ALL' | 'AWAY' | 'HOME'>('ALL');

  const hasBlueprintCards =
    tracking.defensiveSpotlights.length > 0 ||
    tracking.gravitySpotlights.length > 0 ||
    tracking.leverageSpotlights.length > 0;

  const filteredMatchups = useMemo(() => {
    const list = tracking.topMatchups || [];
    if (teamFilter === 'AWAY') {
      return list.filter((m) => m.defTeamAbbr === awayAbbr);
    }
    if (teamFilter === 'HOME') {
      return list.filter((m) => m.defTeamAbbr === homeAbbr);
    }
    return list;
  }, [tracking.topMatchups, teamFilter, awayAbbr, homeAbbr]);

  if (!hasBlueprintCards && (!tracking.topMatchups || tracking.topMatchups.length === 0)) {
    return null;
  }

  return (
    <div className="bg-[#0B1120]/85 border border-[#1E293B] rounded-lg p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] pb-2.5">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Shield className="w-3.5 h-3.5 text-orange-400 shrink-0" />
            <h5 className="text-xs sm:text-[13px] font-semibold text-slate-100">
              NBA Blueprint y Emparejamientos Oficiales
            </h5>
          </div>
          <p className="text-[11px] text-slate-400">
            Tracking oficial NBA.com ({tracking.sourceSeason}) · Foco defensivo, gravedad, impacto neto y duelos 1v1
          </p>
        </div>

        {tracking.blueprintUrl && (
          <a
            href={tracking.blueprintUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-orange-400 hover:text-orange-300 transition-colors"
          >
            <span>Abrir Blueprint</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>

      {hasBlueprintCards && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {tracking.defensiveSpotlights.length > 0 && (
            <div className="rounded-md bg-[#11192B]/80 border border-[#1E293B] p-3 space-y-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
                <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Foco Defensivo (Blueprint)</span>
              </div>
              <div className="divide-y divide-[#1E293B]/70 space-y-2">
                {tracking.defensiveSpotlights.map((d, idx) => (
                  <div key={`${d.defPlayerName}-${idx}`} className="pt-2 first:pt-0 space-y-1">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-100 truncate">
                        {d.defPlayerName}{' '}
                        <span className="font-mono text-[10px] text-slate-400">
                          ({d.defTeamAbbr})
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-[10px] text-slate-400 shrink-0">
                        {d.matchupTime}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">
                      vs <span className="text-slate-200 font-medium">{d.offPlayerName}</span>:{' '}
                      <span className="font-mono tabular-nums text-emerald-300 font-semibold">
                        {d.fgm}/{d.fga} TC
                      </span>{' '}
                      ({d.fgPct.toFixed(0)}%) ·{' '}
                      <span className="font-mono tabular-nums text-slate-200">
                        {d.pointsAllowed} PTS
                      </span>
                      {d.fg3a > 0 ? ` · ${d.fg3m}/${d.fg3a} T3` : ''}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tracking.gravitySpotlights.length > 0 && (
            <div className="rounded-md bg-[#11192B]/80 border border-[#1E293B] p-3 space-y-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
                <Zap className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                <span>Gravedad Ofensiva</span>
              </div>
              <div className="divide-y divide-[#1E293B]/70 space-y-2">
                {tracking.gravitySpotlights.map((g, idx) => {
                  const topDim = resolveTopGravityDimension(g);
                  return (
                    <div key={`${g.playerName}-${idx}`} className="pt-2 first:pt-0 space-y-1">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-100 truncate">
                          {g.jersey ? `#${g.jersey} ` : ''}
                          {g.playerName}{' '}
                          <span className="font-mono text-[10px] text-slate-400">
                            ({g.teamAbbr})
                          </span>
                        </span>
                        <span className="font-mono tabular-nums text-xs font-semibold text-orange-300 shrink-0">
                          {g.overallGravity.toFixed(1)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug">
                        Pico en {topDim.label}:{' '}
                        <span className="font-mono tabular-nums text-slate-200 font-medium">
                          {topDim.value.toFixed(1)}
                        </span>
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tracking.leverageSpotlights.length > 0 && (
            <div className="rounded-md bg-[#11192B]/80 border border-[#1E293B] p-3 space-y-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
                <Activity className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>Impacto Neto (Leverage)</span>
              </div>
              <div className="divide-y divide-[#1E293B]/70 space-y-2">
                {tracking.leverageSpotlights.map((l, idx) => {
                  const pillars = resolveTopLeveragePillars(l);
                  return (
                    <div key={`${l.playerName}-${idx}`} className="pt-2 first:pt-0 space-y-1">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-100 truncate">
                          {l.jersey ? `#${l.jersey} ` : ''}
                          {l.playerName}{' '}
                          <span className="font-mono text-[10px] text-slate-400">
                            ({l.teamAbbr})
                          </span>
                        </span>
                        <span className="font-mono tabular-nums text-xs font-semibold text-sky-300 shrink-0">
                          {formatSigned(l.overall)}
                        </span>
                      </div>
                      {pillars.length > 0 && (
                        <p className="text-[11px] text-slate-400 leading-snug font-mono tabular-nums">
                          {pillars.map((p) => `${p.label} ${formatSigned(p.value)}`).join(' · ')}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {tracking.topMatchups && tracking.topMatchups.length > 0 && (
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-slate-200">
              Principales Emparejamientos 1v1 (NBA Stats Matchups)
            </p>
            <div className="inline-flex items-center rounded-md border border-[#1E293B] bg-[#11192B] p-0.5 text-[11px]">
              {(
                [
                  { id: 'ALL', label: 'Todos' },
                  { id: 'AWAY', label: `Def. ${awayAbbr}` },
                  { id: 'HOME', label: `Def. ${homeAbbr}` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTeamFilter(opt.id)}
                  className={`px-2 py-0.5 rounded transition-colors ${
                    teamFilter === opt.id
                      ? 'bg-orange-500/20 text-orange-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-md border border-[#1E293B]">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="bg-[#11192B] text-slate-400 border-b border-[#1E293B]">
                  <th className="py-2 px-2.5 font-medium">Defensor</th>
                  <th className="py-2 px-2.5 font-medium">Atacante</th>
                  <th className="py-2 px-2 text-right font-medium">Min</th>
                  <th className="py-2 px-2 text-right font-medium">Pos</th>
                  <th className="py-2 px-2 text-right font-medium">PTS</th>
                  <th className="py-2 px-2 text-right font-medium">TC</th>
                  <th className="py-2 px-2 text-right font-medium">T3</th>
                  <th className="py-2 px-2 text-right font-medium">PER</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]/60">
                {filteredMatchups.map((m, idx) => {
                  const lockdown = m.fga >= 3 && m.fgPct <= 35;
                  const cooked = m.fga >= 3 && m.fgPct >= 60;
                  return (
                    <tr
                      key={`${m.defenderName}-${m.offensiveName}-${idx}`}
                      className="hover:bg-[#11192B]/60 transition-colors"
                    >
                      <td className="py-1.5 px-2.5 text-slate-100 font-medium whitespace-nowrap">
                        <span
                          className={`font-mono text-[10px] mr-1.5 ${
                            m.defTeamAbbr === awayAbbr ? 'text-orange-300' : 'text-sky-300'
                          }`}
                        >
                          {m.defTeamAbbr}
                        </span>
                        {m.defenderName}
                      </td>
                      <td className="py-1.5 px-2.5 text-slate-300 whitespace-nowrap">
                        {m.offensiveName}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums text-slate-300">
                        {m.matchupMinutes}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums text-slate-400">
                        {m.partialPossessions.toFixed(1)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums font-semibold text-slate-100">
                        {m.pointsAllowed}
                      </td>
                      <td
                        className={`py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap ${
                          lockdown
                            ? 'text-emerald-300 font-semibold'
                            : cooked
                            ? 'text-rose-300 font-semibold'
                            : 'text-slate-300'
                        }`}
                      >
                        {m.fgm}/{m.fga}
                        {m.fga > 0 ? ` (${m.fgPct.toFixed(0)}%)` : ''}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums text-slate-400">
                        {m.fg3a > 0 ? `${m.fg3m}/${m.fg3a}` : '—'}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums text-slate-300">
                        {m.matchupTurnovers}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
