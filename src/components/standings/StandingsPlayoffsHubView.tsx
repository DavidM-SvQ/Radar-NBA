import { useEffect, useMemo, useState } from 'react';
import { GitBranch, Globe2, ListOrdered } from 'lucide-react';
import type { ExperienceMode, TeamSummary } from '../../types/nba';
import { buildStandingsReport } from '../../utils/standingsPlayoffsEngine';
import { EastWestDivisionsTab } from './EastWestDivisionsTab';
import { PlayoffsBracketSimulatorTab } from './PlayoffsBracketSimulatorTab';
import { StandingsConferenceTab } from './StandingsConferenceTab';

export type StandingsSubTab = 'standings' | 'interconf' | 'playoffs';

interface StandingsPlayoffsHubViewProps {
  teams: TeamSummary[];
  seasonLabel: string;
  experienceMode: ExperienceMode;
  watchlistIds: Set<string>;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectEntity: (type: 'player' | 'team', id: string) => void;
  initialTab?: StandingsSubTab;
}

export function StandingsPlayoffsHubView({
  teams,
  seasonLabel,
  experienceMode,
  watchlistIds,
  onToggleWatchlist,
  onInspectEntity,
  initialTab = 'standings',
}: StandingsPlayoffsHubViewProps) {
  const [activeTab, setActiveTab] = useState<StandingsSubTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const report = useMemo(
    () => buildStandingsReport(teams, seasonLabel),
    [teams, seasonLabel]
  );

  const eastLeader = report.east[0];
  const westLeader = report.west[0];
  const topDiv = report.divisions.rankings[0];

  return (
    <div className="space-y-6">
      {/* Top Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] text-slate-400">Líder Conferencia Este</div>
          <div className="font-mono tabular-nums text-base sm:text-lg font-bold text-sky-300 mt-0.5 truncate">
            {eastLeader ? `${eastLeader.abbr} · ${eastLeader.wins}-${eastLeader.losses}` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
            {eastLeader ? `L10 ${eastLeader.l10.label} · vs >.500 ${eastLeader.vsOver500.label}` : ''}
          </div>
        </div>

        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] text-slate-400">Líder Conferencia Oeste</div>
          <div className="font-mono tabular-nums text-base sm:text-lg font-bold text-orange-300 mt-0.5 truncate">
            {westLeader ? `${westLeader.abbr} · ${westLeader.wins}-${westLeader.losses}` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
            {westLeader ? `L10 ${westLeader.l10.label} · vs >.500 ${westLeader.vsOver500.label}` : ''}
          </div>
        </div>

        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] text-slate-400">Este vs Oeste ({report.interconference.totalGames} PJ)</div>
          <div className="font-mono tabular-nums text-base sm:text-lg font-bold text-slate-100 mt-0.5">
            <span className="text-sky-300">{report.interconference.eastWins}</span>
            <span className="text-slate-600 mx-1.5">-</span>
            <span className="text-orange-300">{report.interconference.westWins}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {report.interconference.eastWins >= report.interconference.westWins
              ? `Este lidera (${(report.interconference.eastWinPct * 100).toFixed(1)}%)`
              : `Oeste lidera (${(report.interconference.westWinPct * 100).toFixed(1)}%)`}
          </div>
        </div>

        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] text-slate-400">División más fuerte</div>
          <div className="font-display text-base sm:text-lg font-bold text-emerald-300 mt-0.5 truncate">
            {topDiv ? topDiv.division : '—'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            {topDiv ? `${topDiv.wins}-${topDiv.losses} (${(topDiv.winPct * 100).toFixed(1)}%)` : ''}
          </div>
        </div>
      </div>

      {/* Main 3-Tab Navigation */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0D1526] border border-[#1E293B]">
        {(
          [
            { id: 'standings', label: 'Clasificación Este / Oeste', icon: ListOrdered },
            { id: 'interconf', label: 'Este vs Oeste y Divisiones', icon: Globe2 },
            { id: 'playoffs', label: 'Play-In y Simulador Playoffs', icon: GitBranch },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[38px] px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                active
                  ? 'bg-orange-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-[#182338]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Sub-Tab Body */}
      {activeTab === 'standings' ? (
        <StandingsConferenceTab
          report={report}
          experienceMode={experienceMode}
          watchlistIds={watchlistIds}
          onToggleWatchlist={onToggleWatchlist}
          onInspectTeam={(id) => onInspectEntity('team', id)}
        />
      ) : activeTab === 'interconf' ? (
        <EastWestDivisionsTab
          report={report}
          onInspectTeam={(id) => onInspectEntity('team', id)}
        />
      ) : (
        <PlayoffsBracketSimulatorTab
          report={report}
          onInspectTeam={(id) => onInspectEntity('team', id)}
        />
      )}
    </div>
  );
}
