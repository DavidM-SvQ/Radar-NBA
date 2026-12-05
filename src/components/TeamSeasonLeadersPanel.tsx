import { useMemo } from 'react';
import { ChevronRight, Crown } from 'lucide-react';
import type {
  NbaOnOffSplitEntry,
  PlayerSummary,
  TeamSummary,
} from '../types/nba';
import {
  computeTeamSeasonLeaders,
  type TeamSeasonLeaderEntry,
} from '../utils/teamSeasonLeaders';
import { PlayerAvatar } from './NbaVisuals';

interface TeamSeasonLeadersPanelProps {
  team: TeamSummary;
  players: PlayerSummary[];
  onOffSplits?: NbaOnOffSplitEntry[];
  onSelectPlayer: (player: PlayerSummary) => void;
}

function getToneValueClass(tone: TeamSeasonLeaderEntry['tone']): string {
  switch (tone) {
    case 'positive':
      return 'text-emerald-400';
    case 'negative':
      return 'text-rose-400';
    case 'accent':
      return 'text-orange-400';
    default:
      return 'text-slate-100';
  }
}

interface LeaderCellProps {
  title: string;
  entry: TeamSeasonLeaderEntry | null;
  teamAbbr: string;
  onSelectPlayer: (player: PlayerSummary) => void;
  borderClass: string;
}

function LeaderCell({
  title,
  entry,
  teamAbbr,
  onSelectPlayer,
  borderClass,
}: LeaderCellProps) {
  if (!entry) {
    return (
      <div className={`p-3.5 sm:p-4 bg-[#131C2E] ${borderClass}`}>
        <div className="text-[11px] font-medium text-slate-400 truncate">
          {title}
        </div>
        <div className="mt-2 text-xs text-slate-500">Sin muestra mínima</div>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onSelectPlayer(entry.player)}
      title={`Abrir ficha inspectora de ${entry.player.name}`}
      className={`group w-full text-left p-3.5 sm:p-4 bg-[#131C2E] hover:bg-[#182338] transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-orange-400 ${borderClass}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-medium text-slate-400 truncate">
          {title}
        </span>
        <span
          className={`text-sm font-bold font-mono tabular-nums whitespace-nowrap shrink-0 ${getToneValueClass(
            entry.tone
          )}`}
        >
          {entry.valueDisplay}
        </span>
      </div>

      <div className="mt-2.5 flex items-center gap-2.5 min-w-0">
        <PlayerAvatar
          playerId={entry.player.id}
          name={entry.player.name}
          headshotUrl={entry.player.headshotUrl}
          teamAbbr={entry.player.teamAbbr || teamAbbr}
          size="sm"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 min-w-0">
            <span className="text-xs font-semibold text-slate-100 group-hover:text-orange-300 transition-colors truncate">
              {entry.player.name}
            </span>
            {entry.player.position && (
              <span className="text-[11px] text-slate-500 font-mono shrink-0">
                · {entry.player.position}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400 truncate">
            {entry.contextLine}
          </p>
        </div>
        <ChevronRight className="w-3.5 h-3.5 text-slate-600 group-hover:text-orange-400 transition-colors shrink-0" />
      </div>
    </button>
  );
}

export function TeamSeasonLeadersPanel({
  team,
  players,
  onOffSplits,
  onSelectPlayer,
}: TeamSeasonLeadersPanelProps) {
  const leaders = useMemo(
    () => computeTeamSeasonLeaders(team, players, { onOffSplits }),
    [team, players, onOffSplits]
  );

  if (leaders.rosterSampleCount === 0) {
    return null;
  }

  const topRow: Array<{ title: string; entry: TeamSeasonLeaderEntry | null }> = [
    { title: 'Máximo anotador', entry: leaders.scorer },
    { title: 'Máximo reboteador', entry: leaders.rebounder },
    { title: 'Máximo asistente', entry: leaders.assister },
  ];

  const bottomRow: Array<{ title: string; entry: TeamSeasonLeaderEntry | null }> = [
    { title: 'Líder en valoración', entry: leaders.gmSc },
    { title: 'Mayor eficiencia (TS%)', entry: leaders.tsPct },
    { title: 'NetRtg On-Court', entry: leaders.netRtg },
    { title: 'Mejor sexto hombre', entry: leaders.sixthMan },
  ];

  return (
    <section
      aria-label={`Líderes de la temporada de ${team.name}`}
      className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden"
    >
      <div className="px-4 py-3 sm:px-5 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Crown className="w-4 h-4 text-orange-400 shrink-0" />
            <span>Líderes de la Temporada</span>
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            {team.name} · {leaders.teamGamesPlayed} PJ · {leaders.rosterSampleCount} jugadores con acta · Clic para abrir ficha
          </p>
        </div>
        <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
          {onOffSplits && onOffSplits.length > 0
            ? 'Incluye On/Off NBA.com'
            : 'Mínimo de rotación aplicado'}
        </span>
      </div>

      {/* Primary counting leaders: 3 columns, zero orphans */}
      <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#1E293B]">
        {topRow.map((item) => (
          <LeaderCell
            key={item.title}
            title={item.title}
            entry={item.entry}
            teamAbbr={team.abbreviation}
            onSelectPlayer={onSelectPlayer}
            borderClass=""
          />
        ))}
      </div>

      {/* Impact & role leaders: 4 columns on lg, 2x2 on sm, zero orphans */}
      <div className="border-t border-[#1E293B] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        {bottomRow.map((item, idx) => {
          const borderParts: string[] = [];
          if (idx > 0) borderParts.push('border-t border-[#1E293B] sm:border-t-0');
          if (idx >= 2) borderParts.push('sm:border-t sm:border-[#1E293B] lg:border-t-0');
          if (idx % 2 === 1) borderParts.push('sm:border-l sm:border-[#1E293B]');
          if (idx > 0) borderParts.push('lg:border-l lg:border-[#1E293B]');

          return (
            <LeaderCell
              key={item.title}
              title={item.title}
              entry={item.entry}
              teamAbbr={team.abbreviation}
              onSelectPlayer={onSelectPlayer}
              borderClass={borderParts.join(' ')}
            />
          );
        })}
      </div>
    </section>
  );
}
