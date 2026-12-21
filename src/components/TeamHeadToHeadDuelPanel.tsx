import { useMemo, useState } from 'react';
import { ArrowLeftRight, Shuffle, Swords } from 'lucide-react';
import type { PlayerSummary, TeamSummary } from '../types/nba';
import { PlaytypeMatchupPanel } from './PlaytypeMatchupPanel';
import { TeamLogo } from './NbaVisuals';

interface TeamHeadToHeadDuelPanelProps {
  teams: TeamSummary[];
  players: PlayerSummary[];
  seasonToken?: string;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
}

function getMetric(t: TeamSummary, key: 'offRtg' | 'defRtg' | 'netRtg' | 'pace' | 'efgPct' | 'tovPct' | 'orebPct' | 'ftRate'): number {
  const direct = t[key];
  if (typeof direct === 'number' && Number.isFinite(direct)) return direct;
  const adv = t.advanced as Record<string, unknown> | undefined;
  if (adv && typeof adv[key] === 'number' && Number.isFinite(adv[key] as number)) {
    return adv[key] as number;
  }
  if (key === 'netRtg') return t.differential || 0;
  if (key === 'offRtg') return t.avgPointsFor || 114;
  if (key === 'defRtg') return t.avgPointsAgainst || 114;
  if (key === 'pace') return 99.5;
  if (key === 'efgPct') return 54.5;
  if (key === 'tovPct') return 13.5;
  if (key === 'orebPct') return 24.5;
  return 24.0;
}

export function TeamHeadToHeadDuelPanel({
  teams,
  players,
  seasonToken = '2027',
  onInspectEntity,
}: TeamHeadToHeadDuelPanelProps) {
  const sortedTeams = useMemo(
    () => [...teams].sort((a, b) => (b.winPct || 0) - (a.winPct || 0)),
    [teams]
  );

  const [teamAId, setTeamAId] = useState<string>(() => sortedTeams[0]?.id || '');
  const [teamBId, setTeamBId] = useState<string>(() => sortedTeams[1]?.id || sortedTeams[0]?.id || '');

  const teamA = useMemo(
    () => teams.find((t) => t.id === teamAId) || sortedTeams[0] || null,
    [teams, sortedTeams, teamAId]
  );
  const teamB = useMemo(
    () =>
      teams.find((t) => t.id === teamBId && t.id !== teamA?.id) ||
      sortedTeams.find((t) => t.id !== teamA?.id) ||
      sortedTeams[0] ||
      null,
    [teams, sortedTeams, teamBId, teamA]
  );

  const quickMatchups = useMemo(() => {
    if (sortedTeams.length < 4) return [];
    const east = sortedTeams.filter((t) => t.conference === 'East' || t.conference === 'Este');
    const west = sortedTeams.filter((t) => t.conference === 'West' || t.conference === 'Oeste');
    const pairs: Array<{ label: string; a: TeamSummary; b: TeamSummary }> = [];
    if (east[0] && west[0]) {
      pairs.push({
        label: `Finales Proyectadas: ${east[0].abbreviation} vs ${west[0].abbreviation}`,
        a: east[0],
        b: west[0],
      });
    }
    if (east[0] && east[1]) {
      pairs.push({
        label: `Cumbre Este: ${east[0].abbreviation} vs ${east[1].abbreviation}`,
        a: east[0],
        b: east[1],
      });
    }
    if (west[0] && west[1]) {
      pairs.push({
        label: `Cumbre Oeste: ${west[0].abbreviation} vs ${west[1].abbreviation}`,
        a: west[0],
        b: west[1],
      });
    }
    return pairs;
  }, [sortedTeams]);

  const handleSwap = () => {
    if (!teamA || !teamB) return;
    setTeamAId(teamB.id);
    setTeamBId(teamA.id);
  };

  const handleRandom = () => {
    if (teams.length < 2) return;
    const idxA = Math.floor(Math.random() * teams.length);
    let idxB = Math.floor(Math.random() * (teams.length - 1));
    if (idxB >= idxA) idxB += 1;
    setTeamAId(teams[idxA].id);
    setTeamBId(teams[idxB].id);
  };

  if (!teamA || !teamB) {
    return (
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-6 text-center text-xs text-slate-400">
        No hay suficientes franquicias cargadas para comparar equipos cara a cara.
      </div>
    );
  }

  const comparisonMetrics = [
    {
      label: 'Balance',
      valA: `${teamA.wins}-${teamA.losses}`,
      valB: `${teamB.wins}-${teamB.losses}`,
      winA: (teamA.winPct || 0) > (teamB.winPct || 0),
      winB: (teamB.winPct || 0) > (teamA.winPct || 0),
    },
    {
      label: 'NetRtg',
      valA: `${getMetric(teamA, 'netRtg') >= 0 ? '+' : ''}${getMetric(teamA, 'netRtg').toFixed(1)}`,
      valB: `${getMetric(teamB, 'netRtg') >= 0 ? '+' : ''}${getMetric(teamB, 'netRtg').toFixed(1)}`,
      winA: getMetric(teamA, 'netRtg') > getMetric(teamB, 'netRtg'),
      winB: getMetric(teamB, 'netRtg') > getMetric(teamA, 'netRtg'),
    },
    {
      label: 'OffRtg',
      valA: getMetric(teamA, 'offRtg').toFixed(1),
      valB: getMetric(teamB, 'offRtg').toFixed(1),
      winA: getMetric(teamA, 'offRtg') > getMetric(teamB, 'offRtg'),
      winB: getMetric(teamB, 'offRtg') > getMetric(teamA, 'offRtg'),
    },
    {
      label: 'DefRtg',
      valA: getMetric(teamA, 'defRtg').toFixed(1),
      valB: getMetric(teamB, 'defRtg').toFixed(1),
      winA: getMetric(teamA, 'defRtg') < getMetric(teamB, 'defRtg'),
      winB: getMetric(teamB, 'defRtg') < getMetric(teamA, 'defRtg'),
    },
    {
      label: 'eFG%',
      valA: `${getMetric(teamA, 'efgPct').toFixed(1)}%`,
      valB: `${getMetric(teamB, 'efgPct').toFixed(1)}%`,
      winA: getMetric(teamA, 'efgPct') > getMetric(teamB, 'efgPct'),
      winB: getMetric(teamB, 'efgPct') > getMetric(teamA, 'efgPct'),
    },
    {
      label: 'Ritmo (Pace)',
      valA: getMetric(teamA, 'pace').toFixed(1),
      valB: getMetric(teamB, 'pace').toFixed(1),
      winA: getMetric(teamA, 'pace') > getMetric(teamB, 'pace'),
      winB: getMetric(teamB, 'pace') > getMetric(teamA, 'pace'),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Franchise Picker Deck */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Swords className="w-4 h-4 text-orange-400 shrink-0" />
            <h2 className="text-sm font-bold text-slate-100">
              Duelo Táctico 1v1 de Franquicias NBA
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSwap}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#0B1120] border border-[#334155] text-slate-200 hover:border-orange-500/60 hover:text-orange-300 transition-colors"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Intercambiar</span>
            </button>
            <button
              type="button"
              onClick={handleRandom}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#0B1120] border border-[#334155] text-slate-200 hover:border-orange-500/60 hover:text-orange-300 transition-colors"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Duelo aleatorio</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-center">
          {/* Team A Picker */}
          <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3 flex items-center gap-3">
            <TeamLogo abbr={teamA.abbreviation} teamId={teamA.id} size="md" />
            <div className="flex-1 min-w-0">
              <div className="text-[11px] text-orange-400 font-medium mb-1">
                Franquicia A (Visitante / Lado A)
              </div>
              <select
                value={teamA.id}
                onChange={(e) => setTeamAId(e.target.value)}
                aria-label="Seleccionar Franquicia A"
                className="w-full h-9 px-2.5 rounded-md bg-[#131C2E] border border-[#334155] text-xs font-semibold text-slate-100 focus:outline-none focus:border-orange-500"
              >
                {sortedTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.wins}-{t.losses})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="hidden md:flex items-center justify-center text-xs font-bold text-slate-500 px-1">
            VS
          </div>

          {/* Team B Picker */}
          <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3 flex items-center gap-3">
            <TeamLogo abbr={teamB.abbreviation} teamId={teamB.id} size="md" />
            <div className="flex-1 min-w-0">
              <div className="text-[11px] text-sky-400 font-medium mb-1">
                Franquicia B (Local / Lado B)
              </div>
              <select
                value={teamB.id}
                onChange={(e) => setTeamBId(e.target.value)}
                aria-label="Seleccionar Franquicia B"
                className="w-full h-9 px-2.5 rounded-md bg-[#131C2E] border border-[#334155] text-xs font-semibold text-slate-100 focus:outline-none focus:border-sky-500"
              >
                {sortedTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.wins}-{t.losses})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Quick presets */}
        {quickMatchups.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
            <span className="text-slate-500">Cruces rápidos:</span>
            {quickMatchups.map((pair) => (
              <button
                key={pair.label}
                type="button"
                onClick={() => {
                  setTeamAId(pair.a.id);
                  setTeamBId(pair.b.id);
                }}
                className="px-2.5 py-1 rounded-md bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-orange-300 hover:border-orange-500/50 transition-colors"
              >
                {pair.label}
              </button>
            ))}
          </div>
        )}

        {/* Compact 6-metric comparison strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 bg-[#0B1120] border border-[#1E293B] rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-[#1E293B]">
          {comparisonMetrics.map((m) => (
            <div key={m.label} className="p-2.5 text-center">
              <div className="text-[11px] text-slate-400">{m.label}</div>
              <div className="mt-1 flex items-center justify-center gap-2 font-mono tabular-nums text-xs">
                <span className={m.winA ? 'font-bold text-orange-400' : 'text-slate-300'}>
                  {m.valA}
                </span>
                <span className="text-slate-600">·</span>
                <span className={m.winB ? 'font-bold text-sky-400' : 'text-slate-300'}>
                  {m.valB}
                </span>
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500">
                {teamA.abbreviation} vs {teamB.abbreviation}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Full Playtypes Matchup Simulator */}
      <PlaytypeMatchupPanel
        awayTeam={teamA}
        homeTeam={teamB}
        allTeams={teams}
        allPlayers={players}
        seasonToken={seasonToken}
        onInspectTeam={(teamId) => onInspectEntity('team', teamId)}
      />
    </div>
  );
}
