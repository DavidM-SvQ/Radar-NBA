import { useMemo, useState, type FocusEvent, type MouseEvent } from 'react';
import { RotateCcw } from 'lucide-react';
import { useHoverPreview } from '../../context/HoverPreviewContext';
import type {
  DivisionRankingRow,
  StandingsReport,
  TeamStandingRow,
} from '../../utils/standingsPlayoffsEngine';
import { NBA_DIVISIONS_LIST, type NbaDivisionEs } from '../../utils/teamLogos';
import type { SocialCardExportConfig, SocialExportFormat } from '../../utils/exportSocialCard';
import { TeamLogo } from '../NbaVisuals';
import { StickyTableScrollContainer } from '../StickyTableScrollContainer';
import { SocialExportToolbar } from './SocialExportToolbar';
import { SortableTh, type SortDirection } from './SortableTh';
import { StandingsGlossaryLegend } from './StandingsGlossaryLegend';

interface EastWestDivisionsTabProps {
  report: StandingsReport;
  onInspectTeam: (teamId: string) => void;
}

type SubFocus = 'interconf' | 'divisions';

type InterSortKey =
  | 'team'
  | 'conference'
  | 'division'
  | 'interConf'
  | 'interPct'
  | 'interDiff'
  | 'conf'
  | 'overall';

type DivisionSortKey =
  | 'division'
  | 'conference'
  | 'overall'
  | 'winPct'
  | 'interDiv'
  | 'interDivPct'
  | 'interConf'
  | 'avgDiff'
  | 'postseason'
  | 'leader';

const INTER_DEFAULT_DIR: Record<InterSortKey, SortDirection> = {
  team: 'asc',
  conference: 'asc',
  division: 'asc',
  interConf: 'desc',
  interPct: 'desc',
  interDiff: 'desc',
  conf: 'desc',
  overall: 'desc',
};

const DIV_DEFAULT_DIR: Record<DivisionSortKey, SortDirection> = {
  division: 'asc',
  conference: 'asc',
  overall: 'desc',
  winPct: 'desc',
  interDiv: 'desc',
  interDivPct: 'desc',
  interConf: 'desc',
  avgDiff: 'desc',
  postseason: 'desc',
  leader: 'asc',
};

function pctStr(pct: number): string {
  return `${(pct * 100).toFixed(1)}%`;
}

function signedStr(n: number): string {
  return `${n > 0 ? '+' : ''}${n.toFixed(1)}`;
}

const DIV_SHORT: Record<NbaDivisionEs, string> = {
  Atlántico: 'Atl.',
  Central: 'Cen.',
  Sureste: 'Sur.',
  Noroeste: 'Nor.',
  Pacífico: 'Pac.',
  Suroeste: 'Suro.',
};

export function EastWestDivisionsTab({
  report,
  onInspectTeam,
}: EastWestDivisionsTabProps) {
  const [subFocus, setSubFocus] = useState<SubFocus>('interconf');
  const [confFilter, setConfFilter] = useState<'all' | 'Este' | 'Oeste'>('all');
  const [interSortKey, setInterSortKey] = useState<InterSortKey | null>(null);
  const [interSortDir, setInterSortDir] = useState<SortDirection>('desc');
  const [divSortKey, setDivSortKey] = useState<DivisionSortKey | null>(null);
  const [divSortDir, setDivSortDir] = useState<SortDirection>('desc');
  const { showPreview, hidePreview } = useHoverPreview();
  const getTeamHoverProps = (teamId: string) => ({
    onMouseEnter: (e: MouseEvent<HTMLElement>) =>
      showPreview({ type: 'team', id: teamId, name: teamId }, e.currentTarget),
    onMouseLeave: () => hidePreview(),
    onFocus: (e: FocusEvent<HTMLElement>) =>
      showPreview({ type: 'team', id: teamId, name: teamId }, e.currentTarget),
    onBlur: () => hidePreview(),
  });

  const handleInterSort = (key: InterSortKey) => {
    if (interSortKey === key) {
      setInterSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setInterSortKey(key);
      setInterSortDir(INTER_DEFAULT_DIR[key]);
    }
  };

  const handleDivSort = (key: DivisionSortKey) => {
    if (divSortKey === key) {
      setDivSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setDivSortKey(key);
      setDivSortDir(DIV_DEFAULT_DIR[key]);
    }
  };

  const { interconference, divisions } = report;
  const eastPctInt = Math.round(interconference.eastWinPct * 100);
  const westPctInt = 100 - eastPctInt;

  const filteredInterTeams = useMemo(() => {
    const base: TeamStandingRow[] =
      confFilter === 'all'
        ? interconference.allTeamsRanked
        : interconference.allTeamsRanked.filter((t) => t.conference === confFilter);
    if (!interSortKey) return base;
    const factor = interSortDir === 'asc' ? 1 : -1;
    return [...base].sort((a, b) => {
      let cmp = 0;
      switch (interSortKey) {
        case 'team':
          cmp = a.name.localeCompare(b.name, 'es');
          break;
        case 'conference':
          cmp = a.conference.localeCompare(b.conference, 'es');
          break;
        case 'division':
          cmp = a.division.localeCompare(b.division, 'es');
          break;
        case 'interConf': {
          const aGp = a.interConf.wins + a.interConf.losses;
          const bGp = b.interConf.wins + b.interConf.losses;
          const aP = aGp > 0 ? a.interConf.pct : -1;
          const bP = bGp > 0 ? b.interConf.pct : -1;
          cmp = Math.abs(aP - bP) > 0.0001 ? aP - bP : a.interConf.wins - b.interConf.wins;
          break;
        }
        case 'interPct': {
          const aGp = a.interConf.wins + a.interConf.losses;
          const bGp = b.interConf.wins + b.interConf.losses;
          cmp = (aGp > 0 ? a.interConf.pct : -1) - (bGp > 0 ? b.interConf.pct : -1);
          break;
        }
        case 'interDiff':
          cmp = a.interConfDiffAvg - b.interConfDiffAvg;
          break;
        case 'conf': {
          const aGp = a.conf.wins + a.conf.losses;
          const bGp = b.conf.wins + b.conf.losses;
          const aP = aGp > 0 ? a.conf.pct : -1;
          const bP = bGp > 0 ? b.conf.pct : -1;
          cmp = Math.abs(aP - bP) > 0.0001 ? aP - bP : a.conf.wins - b.conf.wins;
          break;
        }
        case 'overall':
          cmp = Math.abs(a.winPct - b.winPct) > 0.0001 ? a.winPct - b.winPct : a.wins - b.wins;
          break;
      }
      if (Math.abs(cmp) > 0.0001) return cmp * factor;
      return a.leagueRank - b.leagueRank;
    });
  }, [interconference.allTeamsRanked, confFilter, interSortKey, interSortDir]);

  const sortedDivisions = useMemo(() => {
    const base: DivisionRankingRow[] = divisions.rankings;
    if (!divSortKey) return base;
    const factor = divSortDir === 'asc' ? 1 : -1;
    return [...base].sort((a, b) => {
      let cmp = 0;
      switch (divSortKey) {
        case 'division':
          cmp = a.division.localeCompare(b.division, 'es');
          break;
        case 'conference':
          cmp = a.conference.localeCompare(b.conference, 'es');
          break;
        case 'overall':
          cmp = Math.abs(a.winPct - b.winPct) > 0.0001 ? a.winPct - b.winPct : a.wins - b.wins;
          break;
        case 'winPct':
          cmp = a.winPct - b.winPct;
          break;
        case 'interDiv':
          cmp =
            Math.abs(a.interDivWinPct - b.interDivWinPct) > 0.0001
              ? a.interDivWinPct - b.interDivWinPct
              : a.interDivWins - b.interDivWins;
          break;
        case 'interDivPct':
          cmp = a.interDivWinPct - b.interDivWinPct;
          break;
        case 'interConf':
          cmp =
            Math.abs(a.interConfWinPct - b.interConfWinPct) > 0.0001
              ? a.interConfWinPct - b.interConfWinPct
              : a.interConfWins - b.interConfWins;
          break;
        case 'avgDiff':
          cmp = a.avgDiff - b.avgDiff;
          break;
        case 'postseason':
          cmp =
            a.playoffTeamsCount * 10 +
            a.playinTeamsCount -
            (b.playoffTeamsCount * 10 + b.playinTeamsCount);
          break;
        case 'leader':
          cmp = (a.leader?.name || '').localeCompare(b.leader?.name || '', 'es');
          break;
      }
      if (Math.abs(cmp) > 0.0001) return cmp * factor;
      return a.rank - b.rank;
    });
  }, [divisions.rankings, divSortKey, divSortDir]);

  const windowTag = report.windowMeta.isPartial
    ? `${report.seasonLabel} · ${report.windowMeta.label}`
    : report.seasonLabel;

  const buildSocialConfig = (format: SocialExportFormat): SocialCardExportConfig => {
    if (subFocus === 'divisions') {
      const topDiv = divisions.rankings[0];
      const botDiv = divisions.rankings[divisions.rankings.length - 1];
      return {
        format,
        filename: `radarnba-divisiones-${format.replace(':', 'x')}.png`,
        kicker: `BATALLA DE DIVISIONES NBA · ${windowTag.toUpperCase()}`,
        title: 'Ranking de las 6 Divisiones NBA',
        subtitle: 'Balance global, cruces inter-división y diferencial medio por equipo',
        highlightLeft: topDiv
          ? {
              label: '#1 División más fuerte',
              value: topDiv.division,
              sub: `${topDiv.wins}-${topDiv.losses} (${pctStr(topDiv.winPct)}) · Líder ${topDiv.leader?.abbr || ''}`,
              color: '#34D399',
            }
          : undefined,
        highlightRight: botDiv
          ? {
              label: '#6 División más rezagada',
              value: botDiv.division,
              sub: `${botDiv.wins}-${botDiv.losses} (${pctStr(botDiv.winPct)}) · Dif. ${signedStr(botDiv.avgDiff)}`,
              color: '#FB7185',
            }
          : undefined,
        rows: divisions.rankings.map((d) => ({
          rank: `#${d.rank}`,
          teamAbbr: d.leader?.abbr,
          label: `${d.division} (${d.conference})`,
          sublabel: `Inter-div: ${d.interDivWins}-${d.interDivLosses} (${pctStr(d.interDivWinPct)}) · ${d.playoffTeamsCount} Playoffs + ${d.playinTeamsCount} Play-In`,
          primaryValue: `${d.wins}-${d.losses}`,
          secondaryValue: `${pctStr(d.winPct)} · Dif. ${signedStr(d.avgDiff)}`,
          accent: d.rank <= 2 ? 'emerald' : d.rank >= 5 ? 'rose' : 'sky',
        })),
        editorialVerdict: topDiv
          ? `La División ${topDiv.division} (${topDiv.conference}) lidera la NBA con ${pctStr(topDiv.winPct)} global y ${topDiv.interDivWins}-${topDiv.interDivLosses} ante el resto de divisiones.`
          : undefined,
      };
    }

    const leaderConf = interconference.eastWins >= interconference.westWins ? 'Este' : 'Oeste';
    return {
      format,
      filename: `radarnba-este-vs-oeste-${format.replace(':', 'x')}.png`,
      kicker: `DUELO INTERCONFERENCIA · ${windowTag.toUpperCase()}`,
      title: `Este vs Oeste (${interconference.totalGames} partidos)`,
      subtitle: 'Clasificación directa de enfrentamientos entre Conferencia Este y Conferencia Oeste',
      highlightLeft: {
        label: 'Conferencia Este vs Oeste',
        value: `${interconference.eastWins}-${interconference.westWins}`,
        sub: `${pctStr(interconference.eastWinPct)} victorias · Casa ${interconference.eastHomeWins}-${interconference.eastHomeLosses}`,
        color: '#38BDF8',
      },
      highlightRight: {
        label: 'Conferencia Oeste vs Este',
        value: `${interconference.westWins}-${interconference.eastWins}`,
        sub: `${pctStr(interconference.westWinPct)} victorias · Casa ${interconference.westHomeWins}-${interconference.westHomeLosses}`,
        color: '#FB923C',
      },
      rows: interconference.allTeamsRanked.slice(0, 10).map((t, i) => ({
        rank: `#${i + 1}`,
        teamAbbr: t.abbr,
        label: t.name,
        sublabel: `${t.conference} · vs ${t.conference === 'Este' ? 'Oeste' : 'Este'} · Global ${t.wins}-${t.losses}`,
        primaryValue: t.interConf.label,
        secondaryValue: `${pctStr(t.interConf.pct)} · Dif. ${signedStr(t.interConfDiffAvg)}`,
        accent: t.interConf.pct >= 0.6 ? 'emerald' : t.interConf.pct >= 0.5 ? 'sky' : 'amber',
      })),
      editorialVerdict: `El ${leaderConf} domina los cruces directos (${Math.max(interconference.eastWins, interconference.westWins)}-${Math.min(interconference.eastWins, interconference.westWins)}, ${pctStr(Math.max(interconference.eastWinPct, interconference.westWinPct))}).`,
    };
  };

  return (
    <div className="space-y-6">
      {/* Top Sub-View Switch + Social Export */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0D1526] border border-[#1E293B]">
          <button
            type="button"
            onClick={() => setSubFocus('interconf')}
            className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              subFocus === 'interconf'
                ? 'bg-orange-500 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-[#182338]'
            }`}
          >
            Este vs Oeste ({interconference.totalGames} PJ)
          </button>
          <button
            type="button"
            onClick={() => setSubFocus('divisions')}
            className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              subFocus === 'divisions'
                ? 'bg-orange-500 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-[#182338]'
            }`}
          >
            Clasificación y Matriz de Divisiones (6)
          </button>
        </div>

        <SocialExportToolbar onBuildConfig={buildSocialConfig} />
      </div>

      {subFocus === 'interconf' ? (
        <div className="space-y-6">
          {/* Global East vs West Head-to-Head Hero Scoreboard */}
          <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#1E293B]">
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-slate-100">
                  Duelo Directo: Conferencia Este vs Conferencia Oeste
                </h3>
                <p className="text-xs text-slate-400">
                  Balance exacto de todos los partidos disputados entre equipos de distinta conferencia en {windowTag}
                </p>
              </div>
              <span className="font-mono tabular-nums text-xs text-slate-400">
                {interconference.totalGames} partidos interconferencia
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
              {/* East Column */}
              <div className="p-4 rounded-xl bg-[#0B1120] border border-sky-500/25 space-y-1">
                <div className="text-xs font-semibold text-sky-400">Conferencia Este</div>
                <div className="font-mono tabular-nums text-3xl font-bold text-slate-100">
                  {interconference.eastWins}
                  <span className="text-base font-normal text-slate-400 ml-1.5">
                    ({pctStr(interconference.eastWinPct)})
                  </span>
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400">
                  En casa vs Oeste: {interconference.eastHomeWins}-{interconference.eastHomeLosses} · Fuera: {interconference.westHomeLosses}-{interconference.westHomeWins}
                </div>
              </div>

              {/* Center Stacked Balance Visual */}
              <div className="space-y-2.5 px-1">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="text-sky-300 font-bold">ESTE {eastPctInt}%</span>
                  <span className="text-[11px] text-slate-400 font-sans">
                    Margen: {interconference.avgMarginEast >= 0 ? `Este +${interconference.avgMarginEast.toFixed(1)}` : `Oeste +${Math.abs(interconference.avgMarginEast).toFixed(1)}`} pts/P
                  </span>
                  <span className="text-orange-300 font-bold">{westPctInt}% OESTE</span>
                </div>
                <svg
                  viewBox="0 0 100 8"
                  preserveAspectRatio="none"
                  className="w-full h-3.5 rounded-full overflow-hidden bg-[#080E1B] border border-[#1E293B] block"
                  role="img"
                  aria-label={`Balance Este vs Oeste: Este ${eastPctInt}% contra Oeste ${westPctInt}%`}
                >
                  <rect
                    x="0"
                    y="0"
                    width={Math.max(2, eastPctInt - 0.4)}
                    height="8"
                    fill="#38BDF8"
                  />
                  <rect
                    x={Math.min(98, eastPctInt + 0.4)}
                    y="0"
                    width={Math.max(2, westPctInt - 0.4)}
                    height="8"
                    fill="#F97316"
                  />
                  <line
                    x1="50"
                    y1="0"
                    x2="50"
                    y2="8"
                    stroke="#F8FAFC"
                    strokeOpacity="0.6"
                    strokeWidth="0.6"
                  />
                </svg>
                <div className="text-center text-[11px] text-slate-400">
                  {interconference.eastWins === interconference.westWins
                    ? 'Empate técnico en duelos interconferencia'
                    : interconference.eastWins > interconference.westWins
                    ? `El Este saca +${interconference.eastWins - interconference.westWins} victorias de ventaja al Oeste`
                    : `El Oeste saca +${interconference.westWins - interconference.eastWins} victorias de ventaja al Este`}
                </div>
              </div>

              {/* West Column */}
              <div className="p-4 rounded-xl bg-[#0B1120] border border-orange-500/25 space-y-1 md:text-right">
                <div className="text-xs font-semibold text-orange-400">Conferencia Oeste</div>
                <div className="font-mono tabular-nums text-3xl font-bold text-slate-100">
                  {interconference.westWins}
                  <span className="text-base font-normal text-slate-400 ml-1.5">
                    ({pctStr(interconference.westWinPct)})
                  </span>
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400">
                  En casa vs Este: {interconference.westHomeWins}-{interconference.westHomeLosses} · Fuera: {interconference.eastHomeLosses}-{interconference.eastHomeWins}
                </div>
              </div>
            </div>

            {/* Top 5 Dominators from Each Side */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-[#1E293B]">
              {[
                {
                  title: 'Mejores del Este ante el Oeste',
                  accent: 'text-sky-300',
                  list: interconference.topEastVsWest,
                },
                {
                  title: 'Mejores del Oeste ante el Este',
                  accent: 'text-orange-300',
                  list: interconference.topWestVsEast,
                },
              ].map((block) => (
                <div key={block.title} className="space-y-2">
                  <h4 className={`text-xs font-bold ${block.accent}`}>{block.title}</h4>
                  <div className="divide-y divide-[#1E293B]/60 rounded-lg bg-[#0B1120] border border-[#1E293B] overflow-hidden">
                    {block.list.map((t, idx) => (
                      <button
                        key={t.abbr}
                        type="button"
                        onClick={() => onInspectTeam(t.teamId)}
                        {...getTeamHoverProps(t.teamId)}
                        className="w-full px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-[#141E33] transition-colors text-left"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono tabular-nums text-[11px] text-slate-500 w-4">
                            {idx + 1}.
                          </span>
                          <TeamLogo abbr={t.abbr} size="xs" />
                          <span className="font-semibold text-slate-100 truncate">{t.name}</span>
                        </div>
                        <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                          <span className="font-bold text-emerald-300">{t.interConf.label}</span>
                          <span className="text-slate-400 w-12 text-right">
                            {pctStr(t.interConf.pct)}
                          </span>
                          <span
                            className={`w-12 text-right ${
                              t.interConfDiffAvg >= 0 ? 'text-sky-300' : 'text-rose-300'
                            }`}
                          >
                            {signedStr(t.interConfDiffAvg)}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Complete 30-Team Interconference Standings Table */}
          <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1E293B] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-2">
                <h3 className="font-display text-sm sm:text-base font-bold text-slate-100">
                  Clasificación Interconferencia Completa (vs Otra Conferencia)
                </h3>
                {report.windowMeta.isPartial && (
                  <span className="text-[11px] font-medium text-orange-300">
                    {report.windowMeta.label}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {interSortKey && (
                  <button
                    type="button"
                    onClick={() => setInterSortKey(null)}
                    className="inline-flex items-center gap-1 text-[11px] text-orange-300 hover:text-orange-200 font-semibold transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Orden oficial</span>
                  </button>
                )}
                <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#0B1120] border border-[#1E293B]">
                  {(['all', 'Este', 'Oeste'] as const).map((cf) => (
                    <button
                      key={cf}
                      type="button"
                      onClick={() => setConfFilter(cf)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                        confFilter === cf
                          ? 'bg-orange-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {cf === 'all' ? 'Todos (30)' : `Equipos ${cf}`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <StickyTableScrollContainer>
              <table className="w-full text-xs border-collapse min-w-[680px]">
                <thead>
                  <tr className="bg-[#0B1120] border-b border-[#1E293B] text-[11px] text-slate-400">
                    <SortableTh
                      label="# · Equipo"
                      sortKey="team"
                      activeSortKey={interSortKey}
                      sortDir={interSortDir}
                      onSort={handleInterSort}
                      align="left"
                      className="sticky-col-first pl-3 pr-3 w-[220px]"
                      title="Ordenar por nombre del equipo"
                    />
                    <SortableTh
                      label="Conf."
                      sortKey="conference"
                      activeSortKey={interSortKey}
                      sortDir={interSortDir}
                      onSort={handleInterSort}
                      align="left"
                    />
                    <SortableTh
                      label="División"
                      sortKey="division"
                      activeSortKey={interSortKey}
                      sortDir={interSortDir}
                      onSort={handleInterSort}
                      align="left"
                    />
                    <SortableTh
                      label="vs Otra Conf."
                      sortKey="interConf"
                      activeSortKey={interSortKey}
                      sortDir={interSortDir}
                      onSort={handleInterSort}
                    />
                    <SortableTh
                      label="%V Inter."
                      sortKey="interPct"
                      activeSortKey={interSortKey}
                      sortDir={interSortDir}
                      onSort={handleInterSort}
                    />
                    <SortableTh
                      label="Dif. Inter."
                      sortKey="interDiff"
                      activeSortKey={interSortKey}
                      sortDir={interSortDir}
                      onSort={handleInterSort}
                    />
                    <SortableTh
                      label="vs Misma Conf."
                      sortKey="conf"
                      activeSortKey={interSortKey}
                      sortDir={interSortDir}
                      onSort={handleInterSort}
                    />
                    <SortableTh
                      label="Balance Global"
                      sortKey="overall"
                      activeSortKey={interSortKey}
                      sortDir={interSortDir}
                      onSort={handleInterSort}
                      className="pr-3"
                    />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]/60">
                  {filteredInterTeams.map((t, idx) => (
                    <tr key={t.abbr} className="hover:bg-[#182338]/75 transition-colors">
                      <td className="sticky-col-first py-2 pl-3 pr-3">
                        <button
                          type="button"
                          onClick={() => onInspectTeam(t.teamId)}
                          {...getTeamHoverProps(t.teamId)}
                          className="flex items-center gap-2 text-left group min-w-0"
                        >
                          <span className="font-mono tabular-nums text-[11px] text-slate-500 w-5 text-right shrink-0">
                            {idx + 1}
                          </span>
                          <TeamLogo abbr={t.abbr} size="xs" />
                          <span className="font-semibold text-slate-100 group-hover:text-orange-300 truncate">
                            {t.name}
                          </span>
                        </button>
                      </td>
                      <td className="py-2 px-2">
                        <span
                          className={`text-[11px] font-semibold ${
                            t.conference === 'Este' ? 'text-sky-300' : 'text-orange-300'
                          }`}
                        >
                          {t.conference}
                        </span>
                      </td>
                      <td className="py-2 px-2 text-slate-400">{t.division}</td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-slate-100">
                        {t.interConf.label}
                      </td>
                      <td
                        className={`py-2 px-2 text-right font-mono tabular-nums font-semibold ${
                          t.interConf.pct >= 0.55
                            ? 'text-emerald-300'
                            : t.interConf.pct < 0.45
                            ? 'text-rose-300'
                            : 'text-slate-300'
                        }`}
                      >
                        {pctStr(t.interConf.pct)}
                      </td>
                      <td
                        className={`py-2 px-2 text-right font-mono tabular-nums font-semibold ${
                          t.interConfDiffAvg > 0
                            ? 'text-emerald-300'
                            : t.interConfDiffAvg < 0
                            ? 'text-rose-300'
                            : 'text-slate-400'
                        }`}
                      >
                        {signedStr(t.interConfDiffAvg)}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-300">
                        {t.conf.label}
                      </td>
                      <td className="py-2 pl-2 pr-3 text-right font-mono tabular-nums text-slate-400">
                        {t.wins}-{t.losses}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </StickyTableScrollContainer>
          </section>
        </div>
      ) : (
        <div className="space-y-6">
          {/* 1. Ranking of the 6 NBA Divisions */}
          <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-baseline gap-2">
                  <h3 className="font-display text-sm sm:text-base font-bold text-slate-100">
                    Ranking de las 6 Divisiones NBA
                  </h3>
                  {report.windowMeta.isPartial && (
                    <span className="text-[11px] font-medium text-orange-300">
                      {report.windowMeta.label}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400">
                  Ordenadas por porcentaje de victorias global y rendimiento frente a otras divisiones
                </p>
              </div>
              {divSortKey && (
                <button
                  type="button"
                  onClick={() => setDivSortKey(null)}
                  className="inline-flex items-center gap-1 text-[11px] text-orange-300 hover:text-orange-200 font-semibold transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Orden oficial</span>
                </button>
              )}
            </div>

            <StickyTableScrollContainer>
              <table className="w-full text-xs border-collapse min-w-[780px]">
                <thead>
                  <tr className="bg-[#0B1120] border-b border-[#1E293B] text-[11px] text-slate-400">
                    <SortableTh
                      label="# · División"
                      sortKey="division"
                      activeSortKey={divSortKey}
                      sortDir={divSortDir}
                      onSort={handleDivSort}
                      align="left"
                      className="sticky-col-first pl-3 pr-3"
                    />
                    <SortableTh
                      label="Conf."
                      sortKey="conference"
                      activeSortKey={divSortKey}
                      sortDir={divSortDir}
                      onSort={handleDivSort}
                      align="left"
                    />
                    <SortableTh
                      label="Global V-D"
                      sortKey="overall"
                      activeSortKey={divSortKey}
                      sortDir={divSortDir}
                      onSort={handleDivSort}
                    />
                    <SortableTh
                      label="%V Global"
                      sortKey="winPct"
                      activeSortKey={divSortKey}
                      sortDir={divSortDir}
                      onSort={handleDivSort}
                    />
                    <SortableTh
                      label="vs Otras Div."
                      sortKey="interDiv"
                      activeSortKey={divSortKey}
                      sortDir={divSortDir}
                      onSort={handleDivSort}
                      title="Partidos contra las otras 5 divisiones"
                    />
                    <SortableTh
                      label="%V Inter-Div."
                      sortKey="interDivPct"
                      activeSortKey={divSortKey}
                      sortDir={divSortDir}
                      onSort={handleDivSort}
                    />
                    <SortableTh
                      label="vs Otra Conf."
                      sortKey="interConf"
                      activeSortKey={divSortKey}
                      sortDir={divSortDir}
                      onSort={handleDivSort}
                    />
                    <SortableTh
                      label="Dif. Medio"
                      sortKey="avgDiff"
                      activeSortKey={divSortKey}
                      sortDir={divSortDir}
                      onSort={handleDivSort}
                    />
                    <SortableTh
                      label="Playoffs / PI"
                      sortKey="postseason"
                      activeSortKey={divSortKey}
                      sortDir={divSortDir}
                      onSort={handleDivSort}
                    />
                    <SortableTh
                      label="Líder"
                      sortKey="leader"
                      activeSortKey={divSortKey}
                      sortDir={divSortDir}
                      onSort={handleDivSort}
                      align="left"
                      className="pl-3 pr-3"
                    />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]/60">
                  {sortedDivisions.map((d, idx) => (
                    <tr key={d.division} className="hover:bg-[#182338]/75 transition-colors">
                      <td className="sticky-col-first py-2.5 pl-3 pr-3 font-semibold text-slate-100">
                        <span className="font-mono tabular-nums text-amber-300 mr-2">
                          #{divSortKey ? idx + 1 : d.rank}
                        </span>
                        <span>{d.division}</span>
                      </td>
                      <td className="py-2.5 px-2">
                        <span
                          className={`text-[11px] font-semibold ${
                            d.conference === 'Este' ? 'text-sky-300' : 'text-orange-300'
                          }`}
                        >
                          {d.conference}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-slate-100">
                        {d.wins}-{d.losses}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-slate-200">
                        {pctStr(d.winPct)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-200">
                        {d.interDivWins}-{d.interDivLosses}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-mono tabular-nums font-semibold ${
                          d.interDivWinPct >= 0.52
                            ? 'text-emerald-300'
                            : d.interDivWinPct <= 0.48
                            ? 'text-rose-300'
                            : 'text-slate-300'
                        }`}
                      >
                        {pctStr(d.interDivWinPct)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">
                        {d.interConfWins}-{d.interConfLosses}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-mono tabular-nums font-semibold ${
                          d.avgDiff >= 0 ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {signedStr(d.avgDiff)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">
                        <span className="text-emerald-300">{d.playoffTeamsCount}P</span>
                        <span className="text-slate-600 mx-1">/</span>
                        <span className="text-amber-300">{d.playinTeamsCount}PI</span>
                      </td>
                      <td className="py-2.5 pl-3 pr-3">
                        {d.leader && (
                          <button
                            type="button"
                            onClick={() => onInspectTeam(d.leader!.teamId)}
                            {...getTeamHoverProps(d.leader.teamId)}
                            className="inline-flex items-center gap-1.5 text-slate-200 hover:text-orange-300 transition-colors"
                          >
                            <TeamLogo abbr={d.leader.abbr} size="xs" />
                            <span className="font-mono font-bold">{d.leader.abbr}</span>
                            <span className="font-mono tabular-nums text-slate-400">
                              ({d.leader.wins}-{d.leader.losses})
                            </span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </StickyTableScrollContainer>
          </section>

          {/* 2. 6x6 Division vs Division Cross-Matrix */}
          <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1E293B]">
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-100">
                Matriz Cruzada 6×6 · División vs División
              </h3>
              <p className="text-xs text-slate-400">
                Lee por fila: balance de la división de la izquierda frente a cada división rival (en la diagonal, total de duelos internos).
              </p>
            </div>

            <StickyTableScrollContainer>
              <table className="w-full text-xs border-collapse min-w-[660px]">
                <thead>
                  <tr className="bg-[#0B1120] border-b border-[#1E293B] text-[11px] text-slate-400">
                    <th className="sticky-col-first text-left py-2.5 pl-3 pr-3 font-semibold w-[145px]">
                      División (Fila) ↓ vs →
                    </th>
                    {NBA_DIVISIONS_LIST.map((colDiv) => (
                      <th key={colDiv} className="text-center py-2.5 px-2 font-semibold">
                        <span className="hidden sm:inline">{colDiv}</span>
                        <span className="sm:hidden">{DIV_SHORT[colDiv]}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]/60">
                  {NBA_DIVISIONS_LIST.map((rowDiv) => (
                    <tr key={rowDiv}>
                      <td className="sticky-col-first py-2.5 pl-3 pr-3 font-semibold text-slate-100">
                        {rowDiv}
                      </td>
                      {NBA_DIVISIONS_LIST.map((colDiv) => {
                        const cell = divisions.matrix[rowDiv][colDiv];
                        const isDiag = rowDiv === colDiv;
                        if (isDiag) {
                          return (
                            <td
                              key={colDiv}
                              className="py-2.5 px-2 text-center bg-[#080E1B]/80 font-mono tabular-nums text-[11px] text-slate-500"
                              title={`Duelos internos dentro de ${rowDiv}`}
                            >
                              {cell.games} PJ
                            </td>
                          );
                        }
                        const strongWin = cell.winPct >= 0.58;
                        const slightWin = cell.winPct > 0.5 && !strongWin;
                        const strongLoss = cell.winPct <= 0.42;
                        const slightLoss = cell.winPct < 0.5 && !strongLoss;
                        const bgTone = strongWin
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : slightWin
                          ? 'bg-emerald-500/10 text-emerald-300'
                          : strongLoss
                          ? 'bg-rose-500/20 text-rose-200'
                          : slightLoss
                          ? 'bg-rose-500/10 text-rose-300'
                          : 'bg-[#0B1120]/50 text-slate-300';

                        return (
                          <td
                            key={colDiv}
                            className={`py-2 px-2 text-center font-mono tabular-nums border-l border-[#1E293B]/40 ${bgTone}`}
                            title={`${rowDiv} vs ${colDiv}: ${cell.wins}-${cell.losses} (${pctStr(cell.winPct)}, margen ${signedStr(cell.avgMargin)} pts)`}
                          >
                            <div className="font-bold">
                              {cell.wins}-{cell.losses}
                            </div>
                            <div className="text-[10px] opacity-80">
                              {cell.games > 0 ? pctStr(cell.winPct) : '—'}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </StickyTableScrollContainer>
          </section>

          {/* 3. Mini-Standings Grid for the 6 Divisions (3x2) */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {divisions.rankings.map((d) => (
              <div
                key={d.division}
                className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden"
              >
                <div className="px-3.5 py-2.5 bg-[#0B1120] border-b border-[#1E293B] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-amber-300">#{d.rank}</span>
                    <span className="font-display text-sm font-bold text-slate-100">
                      {d.division}
                    </span>
                    <span
                      className={`text-[10px] font-semibold ${
                        d.conference === 'Este' ? 'text-sky-400' : 'text-orange-400'
                      }`}
                    >
                      {d.conference}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-slate-400">
                    {pctStr(d.winPct)}
                  </span>
                </div>
                <div className="divide-y divide-[#1E293B]/60">
                  {d.teams.map((t) => (
                    <button
                      key={t.abbr}
                      type="button"
                      onClick={() => onInspectTeam(t.teamId)}
                      {...getTeamHoverProps(t.teamId)}
                      className="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-xs hover:bg-[#182338]/80 transition-colors text-left"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono tabular-nums text-[11px] text-slate-500 w-3.5">
                          {t.divRank}
                        </span>
                        <TeamLogo abbr={t.abbr} size="xs" />
                        <span className="font-semibold text-slate-100 truncate">{t.name}</span>
                      </div>
                      <div className="flex items-center gap-2.5 font-mono tabular-nums shrink-0">
                        <span className="font-bold text-slate-100">
                          {t.wins}-{t.losses}
                        </span>
                        <span className="text-[11px] text-slate-400 w-8 text-right">
                          {t.divGbLabel}
                        </span>
                        <span className="text-[11px] text-slate-500 w-9 text-right" title="Balance divisional">
                          {t.div.label}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {/* Bottom Glossary Legend */}
          <StandingsGlossaryLegend
            variant="divisions"
            isPartial={report.windowMeta.isPartial}
          />
        </div>
      )}

      {subFocus === 'interconf' && (
        <StandingsGlossaryLegend
          variant="interconf"
          isPartial={report.windowMeta.isPartial}
        />
      )}
    </div>
  );
}
