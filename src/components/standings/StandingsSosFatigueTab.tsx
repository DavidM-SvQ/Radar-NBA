import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  RotateCcw,
  Search,
  Star,
  X,
} from 'lucide-react';
import type { TeamSummary } from '../../types/nba';
import {
  SOS_QUADRANT_META,
  buildScheduleSosFatigueReport,
  type FatigueWindowDays,
  type SosHorizonKey,
  type TeamScheduleSosProfile,
} from '../../utils/scheduleSosFatigueEngine';
import {
  buildTableSnapshotBlob,
  type SnapshotCellTone,
  type TableSnapshotRow,
} from '../../utils/exportImageCard';
import { ExportImageButton } from '../ExportImageButton';
import { TeamLogo } from '../NbaVisuals';
import { StickyTableScrollContainer } from '../StickyTableScrollContainer';
import { FatigueHeatmapMatrix } from './FatigueHeatmapMatrix';
import { SosQuadrantRadarChart } from './SosQuadrantRadarChart';

type SosSortKey =
  | 'futureSos'
  | 'pastSos'
  | 'deltaSos'
  | 'oppWinPct'
  | 'oppNetRtg'
  | 'awaySharePct'
  | 'gamesCount'
  | 'fatigueScore'
  | 'b2bCount';

interface StandingsSosFatigueTabProps {
  teams: TeamSummary[];
  seasonLabel: string;
  watchlistIds: Set<string>;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectTeam: (teamId: string) => void;
  initialFocusTeamAbbr?: string | null;
}

const HORIZON_OPTIONS: Array<{ id: SosHorizonKey; label: string; shortLabel: string }> = [
  { id: 'rest', label: 'Resto de temporada', shortLabel: 'Resto temp.' },
  { id: '30d', label: 'Próximos 30 días', shortLabel: 'Próx. 30d' },
  { id: '14d', label: 'Próximos 14 días', shortLabel: 'Próx. 14d' },
];

function getFutureMetrics(team: TeamScheduleSosProfile, horizon: SosHorizonKey) {
  if (horizon === '14d') return team.futureSos14d;
  if (horizon === '30d') return team.futureSos30d;
  return team.futureSosRest;
}

function getDeltaForHorizon(team: TeamScheduleSosProfile, horizon: SosHorizonKey): number {
  if (horizon === '14d') return team.deltaSos14d;
  if (horizon === '30d') return team.deltaSos30d;
  return team.deltaSosRest;
}

function getSosScoreToneClass(score: number): string {
  if (score >= 56) return 'text-rose-700 dark:text-rose-400';
  if (score >= 52) return 'text-amber-700 dark:text-amber-300';
  if (score <= 44) return 'text-emerald-700 dark:text-emerald-400';
  if (score <= 48) return 'text-sky-700 dark:text-sky-300';
  return 'text-slate-900 dark:text-slate-100';
}

function getSosBarColor(score: number): string {
  if (score >= 56) return '#DC2626';
  if (score >= 52) return '#D97706';
  if (score <= 44) return '#16A34A';
  if (score <= 48) return '#0284C7';
  return '#64748B';
}

export function StandingsSosFatigueTab({
  teams,
  seasonLabel,
  watchlistIds,
  onToggleWatchlist,
  onInspectTeam,
  initialFocusTeamAbbr = null,
}: StandingsSosFatigueTabProps) {
  const [sosHorizon, setSosHorizon] = useState<SosHorizonKey>('rest');
  const [fatigueWindow, setFatigueWindow] = useState<FatigueWindowDays>(14);
  const [conferenceFilter, setConferenceFilter] = useState<'ALL' | 'Este' | 'Oeste'>('ALL');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTeamAbbr, setSelectedTeamAbbr] = useState<string | null>(
    initialFocusTeamAbbr ? initialFocusTeamAbbr.toUpperCase() : null
  );
  const [sortKey, setSortKey] = useState<SosSortKey>('futureSos');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [showMethodGuide, setShowMethodGuide] = useState(false);

  useEffect(() => {
    if (initialFocusTeamAbbr) {
      setSelectedTeamAbbr(initialFocusTeamAbbr.toUpperCase());
    }
  }, [initialFocusTeamAbbr]);

  const report = useMemo(
    () => buildScheduleSosFatigueReport(teams, { seasonLabel }),
    [teams, seasonLabel]
  );

  // If season has no future games, default sorting to pastSos cleanly
  useEffect(() => {
    if (!report.hasFutureSchedule && sortKey === 'futureSos') {
      setSortKey('pastSos');
    }
  }, [report.hasFutureSchedule, sortKey]);

  const filteredTeams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return report.teams.filter((t) => {
      if (conferenceFilter !== 'ALL' && t.conference !== conferenceFilter) {
        return false;
      }
      if (favoritesOnly && !watchlistIds.has(`team:${t.teamId}`)) {
        return false;
      }
      if (q) {
        const hay = `${t.abbr} ${t.name} ${t.shortName} ${t.conference}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [report.teams, conferenceFilter, favoritesOnly, watchlistIds, searchQuery]);

  const filteredAbbrSet = useMemo(
    () => new Set(filteredTeams.map((t) => t.abbr)),
    [filteredTeams]
  );

  const sortedRankingTeams = useMemo(() => {
    const dirMul = sortDir === 'desc' ? -1 : 1;
    return [...filteredTeams].sort((a, b) => {
      const fa = getFutureMetrics(a, sosHorizon);
      const fb = getFutureMetrics(b, sosHorizon);
      const fatA = a.fatigueByWindow[fatigueWindow];
      const fatB = b.fatigueByWindow[fatigueWindow];

      let va = 0;
      let vb = 0;
      switch (sortKey) {
        case 'futureSos':
          va = fa.hybridSos;
          vb = fb.hybridSos;
          break;
        case 'pastSos':
          va = a.pastSos.hybridSos;
          vb = b.pastSos.hybridSos;
          break;
        case 'deltaSos':
          va = getDeltaForHorizon(a, sosHorizon);
          vb = getDeltaForHorizon(b, sosHorizon);
          break;
        case 'oppWinPct':
          va = fa.gamesCount > 0 ? fa.oppWinPct : a.pastSos.oppWinPct;
          vb = fb.gamesCount > 0 ? fb.oppWinPct : b.pastSos.oppWinPct;
          break;
        case 'oppNetRtg':
          va = fa.gamesCount > 0 ? fa.oppNetRtg : a.pastSos.oppNetRtg;
          vb = fb.gamesCount > 0 ? fb.oppNetRtg : b.pastSos.oppNetRtg;
          break;
        case 'awaySharePct':
          va = fa.gamesCount > 0 ? fa.awaySharePct : a.pastSos.awaySharePct;
          vb = fb.gamesCount > 0 ? fb.awaySharePct : b.pastSos.awaySharePct;
          break;
        case 'gamesCount':
          va = fa.gamesCount;
          vb = fb.gamesCount;
          break;
        case 'fatigueScore':
          va = fatA.fatigueScore;
          vb = fatB.fatigueScore;
          break;
        case 'b2bCount':
          va = fatA.b2bCount;
          vb = fatB.b2bCount;
          break;
      }
      return (va - vb) * dirMul || a.abbr.localeCompare(b.abbr);
    });
  }, [filteredTeams, sosHorizon, fatigueWindow, sortKey, sortDir]);

  // Executive KPI summaries over all 30 franchises
  const kpis = useMemo(() => {
    const withFuture = report.teams.filter(
      (t) => getFutureMetrics(t, sosHorizon).gamesCount > 0
    );
    const pool = withFuture.length > 0 ? withFuture : report.teams;

    const hardest = [...pool].sort((a, b) => {
      const ma = withFuture.length > 0 ? getFutureMetrics(a, sosHorizon) : a.pastSos;
      const mb = withFuture.length > 0 ? getFutureMetrics(b, sosHorizon) : b.pastSos;
      return mb.hybridSos - ma.hybridSos;
    })[0];

    const easiest = [...pool].sort((a, b) => {
      const ma = withFuture.length > 0 ? getFutureMetrics(a, sosHorizon) : a.pastSos;
      const mb = withFuture.length > 0 ? getFutureMetrics(b, sosHorizon) : b.pastSos;
      return ma.hybridSos - mb.hybridSos;
    })[0];

    const mostFatigued = [...report.teams].sort(
      (a, b) =>
        b.fatigueByWindow[fatigueWindow].fatigueScore -
          a.fatigueByWindow[fatigueWindow].fatigueScore ||
        b.fatigueByWindow[fatigueWindow].b2bCount -
          a.fatigueByWindow[fatigueWindow].b2bCount
    )[0];

    const biggestHardening = [...withFuture].sort(
      (a, b) => getDeltaForHorizon(b, sosHorizon) - getDeltaForHorizon(a, sosHorizon)
    )[0];

    const biggestRelief = [...withFuture].sort(
      (a, b) => getDeltaForHorizon(a, sosHorizon) - getDeltaForHorizon(b, sosHorizon)
    )[0];

    return {
      hasFuture: withFuture.length > 0,
      hardest,
      easiest,
      mostFatigued,
      biggestHardening,
      biggestRelief,
    };
  }, [report.teams, sosHorizon, fatigueWindow]);

  const selectedTeamProfile = selectedTeamAbbr
    ? report.teamsByAbbr[selectedTeamAbbr] ?? null
    : null;

  const activeHorizonMeta =
    HORIZON_OPTIONS.find((h) => h.id === sosHorizon) ?? HORIZON_OPTIONS[0];

  const handleToggleSort = (key: SosSortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const handleResetFilters = () => {
    setConferenceFilter('ALL');
    setFavoritesOnly(false);
    setSearchQuery('');
  };

  const handleExportRankingPng = async () => {
    const rows: TableSnapshotRow[] = sortedRankingTeams.slice(0, 20).map((t, idx) => {
      const fut = getFutureMetrics(t, sosHorizon);
      const delta = getDeltaForHorizon(t, sosHorizon);
      const fat = t.fatigueByWindow[fatigueWindow];
      const futTone: SnapshotCellTone =
        fut.hybridSos >= 56
          ? 'negative'
          : fut.hybridSos >= 52
          ? 'warning'
          : fut.hybridSos <= 44
          ? 'positive'
          : 'neutral';
      const deltaTone: SnapshotCellTone =
        delta > 1 ? 'negative' : delta < -1 ? 'positive' : 'muted';
      const fatTone: SnapshotCellTone =
        fat.fatigueTier === 'critical'
          ? 'negative'
          : fat.fatigueTier === 'high'
          ? 'warning'
          : fat.fatigueTier === 'favorable'
          ? 'positive'
          : 'sky';

      return {
        rank: idx + 1,
        teamAbbr: t.abbr,
        entityName: t.shortName,
        entitySubtext: `${t.record} · ${t.conference}`,
        cells: {
          futureSos: {
            text: fut.gamesCount > 0 ? fut.hybridSos.toFixed(1) : '—',
            subtext: fut.rank ? `#${fut.rank} NBA` : '0 PJ',
            tone: futTone,
          },
          pastSos: {
            text: t.pastSos.gamesCount > 0 ? t.pastSos.hybridSos.toFixed(1) : '—',
            subtext: t.pastSos.rank ? `#${t.pastSos.rank}` : '—',
            tone: 'neutral',
          },
          delta: {
            text: `${delta > 0 ? '+' : ''}${delta.toFixed(1)}`,
            tone: deltaTone,
          },
          rival: {
            text: `${(fut.gamesCount > 0 ? fut.oppWinPct * 100 : t.pastSos.oppWinPct * 100).toFixed(1)}%`,
            subtext: `Net ${(fut.gamesCount > 0 ? fut.oppNetRtg : t.pastSos.oppNetRtg) >= 0 ? '+' : ''}${(fut.gamesCount > 0 ? fut.oppNetRtg : t.pastSos.oppNetRtg).toFixed(1)}`,
            tone: 'neutral',
          },
          split: {
            text: `${fut.homeGames}C / ${fut.awayGames}F`,
            subtext: `${fut.awaySharePct.toFixed(0)}% fuera`,
            tone: fut.awaySharePct >= 58 ? 'warning' : 'muted',
          },
          fatigue: {
            text: `${fat.fatigueScore.toFixed(0)}`,
            subtext: `${fat.b2bCount} B2B · ${fat.gamesCount} PJ`,
            tone: fatTone,
          },
        },
      };
    });

    const topHard = kpis.hardest;
    const topEasy = kpis.easiest;
    const hardVal = topHard
      ? (kpis.hasFuture
          ? getFutureMetrics(topHard, sosHorizon)
          : topHard.pastSos
        ).hybridSos.toFixed(1)
      : '—';
    const easyVal = topEasy
      ? (kpis.hasFuture
          ? getFutureMetrics(topEasy, sosHorizon)
          : topEasy.pastSos
        ).hybridSos.toFixed(1)
      : '—';

    return buildTableSnapshotBlob({
      filename: `radarnba-ranking-sos-${sosHorizon}-${report.referenceDateIso}`,
      categoryTag: `SOS HÍBRIDO · ${activeHorizonMeta.label.toUpperCase()}`,
      title: `Ranking de Dificultad del Calendario (${activeHorizonMeta.label})`,
      subtitle: `Modelo Híbrido: 45% %V rivales + 40% NetRtg + 15% Casa/Fuera · Carga física ${fatigueWindow}d · ${report.seasonLabel}`,
      kpis: [
        {
          label: 'Más exigente',
          value: topHard ? `${topHard.abbr} (${hardVal})` : '—',
          tone: 'negative',
        },
        {
          label: 'Más favorable',
          value: topEasy ? `${topEasy.abbr} (${easyVal})` : '—',
          tone: 'positive',
        },
        {
          label: `Mayor fatiga (${fatigueWindow}d)`,
          value: kpis.mostFatigued
            ? `${kpis.mostFatigued.abbr} (${kpis.mostFatigued.fatigueByWindow[fatigueWindow].fatigueScore.toFixed(0)})`
            : '—',
          tone: 'warning',
        },
        {
          label: 'Mayor giro Δ SOS',
          value: kpis.biggestHardening
            ? `${kpis.biggestHardening.abbr} (+${getDeltaForHorizon(kpis.biggestHardening, sosHorizon).toFixed(1)})`
            : '—',
          tone: 'accent',
        },
      ],
      columns: [
        { key: 'futureSos', label: `SOS ${activeHorizonMeta.shortLabel}`, align: 'right', widthWeight: 1.15 },
        { key: 'pastSos', label: 'SOS Pasado', align: 'right', widthWeight: 0.95 },
        { key: 'delta', label: 'Δ SOS', align: 'right', widthWeight: 0.8 },
        { key: 'rival', label: 'Rivales', align: 'right', widthWeight: 1.1 },
        { key: 'split', label: 'Casa/Fuera', align: 'right', widthWeight: 1.05 },
        { key: 'fatigue', label: `Fatiga ${fatigueWindow}d`, align: 'right', widthWeight: 1.0 },
      ],
      rows,
      editorialVerdict:
        topHard && topEasy
          ? `${topHard.shortName} tiene el calendario más duro (${hardVal}) y ${topEasy.shortName} el más accesible (${easyVal}) en ${activeHorizonMeta.label.toLowerCase()}.`
          : undefined,
      editorialVerdictTone: 'accent',
    });
  };

  const renderSortIcon = (key: SosSortKey) => {
    if (sortKey !== key) return null;
    return sortDir === 'desc' ? (
      <ArrowDown className="w-3 h-3 inline-block ml-0.5 text-orange-500 dark:text-orange-400" />
    ) : (
      <ArrowUp className="w-3 h-3 inline-block ml-0.5 text-orange-500 dark:text-orange-400" />
    );
  };

  const hasActiveFilters =
    conferenceFilter !== 'ALL' || favoritesOnly || searchQuery.trim().length > 0;

  return (
    <div className="space-y-5">
      {/* 1. EXECUTIVE 4-KPI STRIP (Single-Elevation Divided Surface) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-[#131C2E] border border-[#D5E0EC] dark:border-[#1E293B] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#D5E0EC] dark:divide-[#1E293B]">
        <button
          type="button"
          onClick={() =>
            kpis.hardest && setSelectedTeamAbbr(kpis.hardest.abbr)
          }
          className="p-3.5 sm:p-4 text-left hover:bg-[#F8FAFC] dark:hover:bg-[#182338] transition-colors"
        >
          <div className="text-[11px] text-slate-600 dark:text-slate-400">
            Calendario más exigente · {activeHorizonMeta.shortLabel}
          </div>
          <div className="font-mono tabular-nums text-base sm:text-lg font-bold text-rose-700 dark:text-rose-400 mt-0.5 truncate">
            {kpis.hardest
              ? `${kpis.hardest.abbr} · ${(kpis.hasFuture ? getFutureMetrics(kpis.hardest, sosHorizon) : kpis.hardest.pastSos).hybridSos.toFixed(1)}`
              : '—'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {kpis.hardest
              ? (() => {
                  const m = kpis.hasFuture
                    ? getFutureMetrics(kpis.hardest, sosHorizon)
                    : kpis.hardest.pastSos;
                  return `${m.gamesCount} PJ · Rivales ${(m.oppWinPct * 100).toFixed(1)}% · Net ${m.oppNetRtg >= 0 ? '+' : ''}${m.oppNetRtg.toFixed(1)}`;
                })()
              : 'Sin datos'}
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            kpis.easiest && setSelectedTeamAbbr(kpis.easiest.abbr)
          }
          className="p-3.5 sm:p-4 text-left hover:bg-[#F8FAFC] dark:hover:bg-[#182338] transition-colors"
        >
          <div className="text-[11px] text-slate-600 dark:text-slate-400">
            Calendario más favorable · {activeHorizonMeta.shortLabel}
          </div>
          <div className="font-mono tabular-nums text-base sm:text-lg font-bold text-emerald-700 dark:text-emerald-400 mt-0.5 truncate">
            {kpis.easiest
              ? `${kpis.easiest.abbr} · ${(kpis.hasFuture ? getFutureMetrics(kpis.easiest, sosHorizon) : kpis.easiest.pastSos).hybridSos.toFixed(1)}`
              : '—'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {kpis.easiest
              ? (() => {
                  const m = kpis.hasFuture
                    ? getFutureMetrics(kpis.easiest, sosHorizon)
                    : kpis.easiest.pastSos;
                  return `${m.gamesCount} PJ · ${m.homeGames}C / ${m.awayGames}F · Net ${m.oppNetRtg >= 0 ? '+' : ''}${m.oppNetRtg.toFixed(1)}`;
                })()
              : 'Sin datos'}
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            kpis.mostFatigued && setSelectedTeamAbbr(kpis.mostFatigued.abbr)
          }
          className="p-3.5 sm:p-4 text-left hover:bg-[#F8FAFC] dark:hover:bg-[#182338] transition-colors"
        >
          <div className="text-[11px] text-slate-600 dark:text-slate-400">
            Mayor carga física · Próx. {fatigueWindow}d
          </div>
          <div className="font-mono tabular-nums text-base sm:text-lg font-bold text-amber-700 dark:text-amber-300 mt-0.5 truncate">
            {kpis.mostFatigued
              ? `${kpis.mostFatigued.abbr} · ${kpis.mostFatigued.fatigueByWindow[fatigueWindow].fatigueScore.toFixed(0)}/100`
              : '—'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {kpis.mostFatigued
              ? (() => {
                  const f = kpis.mostFatigued.fatigueByWindow[fatigueWindow];
                  return `${f.gamesCount} PJ · ${f.b2bCount} B2B · ${f.threeInFourCount}× 3-en-4`;
                })()
              : 'Sin partidos próximos'}
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            kpis.biggestHardening && setSelectedTeamAbbr(kpis.biggestHardening.abbr)
          }
          className="p-3.5 sm:p-4 text-left hover:bg-[#F8FAFC] dark:hover:bg-[#182338] transition-colors"
        >
          <div className="text-[11px] text-slate-600 dark:text-slate-400">
            Mayor giro de exigencia (Δ SOS)
          </div>
          <div className="font-mono tabular-nums text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
            {kpis.biggestHardening
              ? `${kpis.biggestHardening.abbr} +${getDeltaForHorizon(kpis.biggestHardening, sosHorizon).toFixed(1)}`
              : 'Temporada cerrada'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {kpis.biggestRelief
              ? `Mayor alivio: ${kpis.biggestRelief.abbr} ${getDeltaForHorizon(kpis.biggestRelief, sosHorizon).toFixed(1)}`
              : 'Sin pendientes'}
          </div>
        </button>
      </div>

      {/* 2. UNIFIED CONTROL TOOLBAR */}
      <section className="bg-white dark:bg-[#131C2E] border border-[#D5E0EC] dark:border-[#1E293B] rounded-xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* SOS Horizon Segmented Control */}
            <div
              role="group"
              aria-label="Horizonte SOS Futuro"
              className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#E8EFF7] dark:bg-[#0B1120] border border-[#D5E0EC] dark:border-[#1E293B]"
            >
              {HORIZON_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSosHorizon(opt.id)}
                  className={`min-h-[32px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    sosHorizon === opt.id
                      ? 'bg-orange-500 text-slate-950'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Conference Segmented Control */}
            <div
              role="group"
              aria-label="Filtrar por conferencia"
              className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#E8EFF7] dark:bg-[#0B1120] border border-[#D5E0EC] dark:border-[#1E293B]"
            >
              {(['ALL', 'Este', 'Oeste'] as const).map((conf) => (
                <button
                  key={conf}
                  type="button"
                  onClick={() => setConferenceFilter(conf)}
                  className={`min-h-[32px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    conferenceFilter === conf
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {conf === 'ALL' ? 'NBA (30)' : conf}
                </button>
              ))}
            </div>

            {/* Favorites Toggle */}
            <button
              type="button"
              onClick={() => setFavoritesOnly((prev) => !prev)}
              aria-pressed={favoritesOnly}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                favoritesOnly
                  ? 'bg-amber-500/15 border-amber-500/50 text-amber-800 dark:text-amber-300'
                  : 'bg-[#F8FAFC] dark:bg-[#0B1120] border-[#D5E0EC] dark:border-[#1E293B] text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <Star
                className={`w-3.5 h-3.5 ${
                  favoritesOnly ? 'fill-amber-400 text-amber-500' : ''
                }`}
              />
              <span>Mi NBA</span>
            </button>

            {/* Methodology Toggle */}
            <button
              type="button"
              onClick={() => setShowMethodGuide((prev) => !prev)}
              aria-expanded={showMethodGuide}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#D5E0EC] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <HelpCircle className="w-3.5 h-3.5 text-orange-500 dark:text-orange-400" />
              <span>Cómo se calcula</span>
              {showMethodGuide ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-none sm:w-52">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar franquicia (BOS, LAL…)"
                aria-label="Buscar franquicia"
                className="w-full min-h-[36px] pl-8 pr-3 py-1.5 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#0B1120] border border-[#D5E0EC] dark:border-[#1E293B] text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75"
              />
            </div>

            <ExportImageButton
              onBuildImage={handleExportRankingPng}
              label="Exportar SOS"
              title="Exportar el Ranking SOS Híbrido en PNG (tema dual)"
            />
          </div>
        </div>

        {/* Collapsible Methodology Explainer */}
        {showMethodGuide && (
          <div className="pt-3 border-t border-[#D5E0EC] dark:border-[#1E293B] grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-700 dark:text-slate-300">
            <div className="space-y-1">
              <h4 className="font-semibold text-slate-900 dark:text-white">
                Fórmula del SOS Híbrido (escala 0–100 · media NBA ≈ 50)
              </h4>
              <p className="leading-relaxed">
                Cada partido se evalúa combinando tres factores reales:{' '}
                <strong className="font-mono">45% %V del rival</strong> (calidad de récord),{' '}
                <strong className="font-mono">40% NetRtg del rival</strong> (diferencial real por 100 posesiones) y{' '}
                <strong className="font-mono">15% factor Casa/Fuera</strong> (+7,5 puntos de dificultad como visitante y −7,5 como local).{' '}
                <strong className="font-mono">Δ SOS</strong> mide la diferencia entre el calendario futuro y el ya disputado (+ se endurece, − se suaviza).
              </p>
            </div>
            <div className="space-y-1">
              <h4 className="font-semibold text-slate-900 dark:text-white">
                Índice de Fatiga y Alertas Físicas (7d / 14d / 30d)
              </h4>
              <p className="leading-relaxed">
                Evalúa en una escala <strong className="font-mono">0–100</strong> la densidad real de partidos por semana, el número de{' '}
                <strong>Back-to-Backs</strong> (con penalización extra si son fuera de casa), los bloques comprimidos{' '}
                <strong>3-en-4</strong> (3 partidos en 4 noches) y <strong>4-en-6</strong>, más el desgaste acumulado en{' '}
                <strong>giras de 3 o más partidos seguidos</strong> como visitante.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* 3. FOCUSED TEAM QUICK STRIP (whenever user clicks a team in Radar/Table/Matrix or arrives from Team Inspector) */}
      {selectedTeamProfile && (
        <section className="bg-white dark:bg-[#131C2E] border border-orange-500/50 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <TeamLogo
                abbr={selectedTeamProfile.abbr}
                teamId={selectedTeamProfile.teamId}
                size="md"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                    {selectedTeamProfile.name}
                  </h3>
                  <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                    {selectedTeamProfile.record} · {selectedTeamProfile.conference}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                  <span>
                    SOS Pasado {selectedTeamProfile.pastSos.hybridSos.toFixed(1)}
                    {selectedTeamProfile.pastSos.rank ? ` (#${selectedTeamProfile.pastSos.rank})` : ''}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    SOS {activeHorizonMeta.shortLabel}{' '}
                    {getFutureMetrics(selectedTeamProfile, sosHorizon).gamesCount > 0
                      ? `${getFutureMetrics(selectedTeamProfile, sosHorizon).hybridSos.toFixed(1)} (#${getFutureMetrics(selectedTeamProfile, sosHorizon).rank})`
                      : '0 PJ'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Fatiga {fatigueWindow}d:{' '}
                    {selectedTeamProfile.fatigueByWindow[fatigueWindow].fatigueScore.toFixed(0)}/100 (
                    {selectedTeamProfile.fatigueByWindow[fatigueWindow].fatigueTierLabel})
                  </span>
                  {selectedTeamProfile.fatigueByWindow[fatigueWindow].alerts.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-sans font-semibold text-amber-700 dark:text-amber-300">
                        {selectedTeamProfile.fatigueByWindow[fatigueWindow].alerts.join(' · ')}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onInspectTeam(selectedTeamProfile.teamId)}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <span>Abrir ficha de equipo</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedTeamAbbr(null)}
                aria-label="Quitar foco del equipo seleccionado"
                className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[#D5E0EC] dark:border-[#1E293B] text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {selectedTeamProfile.nextGames.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-2 border-t border-[#D5E0EC] dark:border-[#1E293B]">
              {selectedTeamProfile.nextGames.map((g) => (
                <div
                  key={g.gameId}
                  className="px-2.5 py-2 rounded-lg bg-[#F8FAFC] dark:bg-[#0B1120] border border-[#D5E0EC] dark:border-[#1E293B] text-[11px] font-mono tabular-nums space-y-0.5"
                >
                  <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                    <span>{g.dateShortEs}</span>
                    <span
                      className={
                        g.isB2B
                          ? 'text-rose-600 dark:text-rose-400 font-bold'
                          : g.is3In4
                          ? 'text-amber-700 dark:text-amber-300 font-semibold'
                          : ''
                      }
                    >
                      {g.isB2B
                        ? 'B2B'
                        : g.restDaysBefore !== null
                        ? `${g.restDaysBefore}d`
                        : '—'}
                    </span>
                  </div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    {g.isHome ? 'vs' : '@'} {g.opponentAbbr}
                  </div>
                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                    SOS {g.gameDifficulty.toFixed(0)} · {(g.opponentWinPct * 100).toFixed(0)}%V
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 4. EMPTY FILTER STATE OR MAIN 3 ANALYTICAL BLOCKS */}
      {filteredTeams.length === 0 ? (
        <section className="bg-white dark:bg-[#131C2E] border border-[#D5E0EC] dark:border-[#1E293B] rounded-xl p-8 text-center space-y-3">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            Ninguna franquicia coincide con los filtros actuales
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            {favoritesOnly
              ? 'No tienes equipos guardados en Mi NBA que coincidan con este filtro.'
              : 'Prueba con otra abreviatura o limpia el filtro de conferencia y búsqueda.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="min-h-[38px] px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restablecer filtros</span>
            </button>
          )}
        </section>
      ) : (
        <>
          {/* BLOCK A: 4-QUADRANT SOS RADAR */}
          <SosQuadrantRadarChart
            report={report}
            filteredAbbrSet={filteredAbbrSet}
            horizon={sosHorizon}
            selectedTeamAbbr={selectedTeamAbbr}
            onSelectTeam={setSelectedTeamAbbr}
            onInspectTeam={onInspectTeam}
          />

          {/* BLOCK B: HIGH-DENSITY SOS & FATIGUE LEADERBOARD TABLE */}
          <section className="bg-white dark:bg-[#131C2E] border border-[#D5E0EC] dark:border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                  Ranking SOS Híbrido y Carga de las {filteredTeams.length} Franquicias
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  #1 indica el calendario más exigente. Pulsa en cualquier columna para reordenar o haz clic en un equipo para resaltarlo.
                </p>
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Ref. {report.referenceDateIso} · Media NBA{' '}
                {sosHorizon === '14d'
                  ? report.leagueAverages.futureSos14d.toFixed(1)
                  : sosHorizon === '30d'
                  ? report.leagueAverages.futureSos30d.toFixed(1)
                  : report.leagueAverages.futureSosRest.toFixed(1)}
              </div>
            </div>

            <StickyTableScrollContainer className="rounded-lg border border-[#D5E0EC] dark:border-[#1E293B]">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-[#E8EFF7] dark:bg-[#0F172A] border-b border-[#D5E0EC] dark:border-[#1E293B] text-[11px] text-slate-600 dark:text-slate-400">
                    <th className="sticky-col-first text-left font-semibold px-3 py-2.5 min-w-[205px] bg-[#E8EFF7] dark:bg-[#0F172A] z-20">
                      # · Franquicia
                    </th>
                    <th className="text-right font-semibold px-2.5 py-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggleSort('futureSos')}
                        className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap"
                      >
                        SOS {activeHorizonMeta.shortLabel}
                        {renderSortIcon('futureSos')}
                      </button>
                    </th>
                    <th className="text-right font-semibold px-2.5 py-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggleSort('pastSos')}
                        className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap"
                      >
                        SOS Pasado
                        {renderSortIcon('pastSos')}
                      </button>
                    </th>
                    <th className="text-right font-semibold px-2.5 py-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggleSort('deltaSos')}
                        className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap"
                      >
                        Δ SOS
                        {renderSortIcon('deltaSos')}
                      </button>
                    </th>
                    <th className="text-right font-semibold px-2.5 py-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggleSort('oppWinPct')}
                        className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap"
                      >
                        %V Rival
                        {renderSortIcon('oppWinPct')}
                      </button>
                    </th>
                    <th className="text-right font-semibold px-2.5 py-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggleSort('oppNetRtg')}
                        className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap"
                      >
                        NetRtg Rival
                        {renderSortIcon('oppNetRtg')}
                      </button>
                    </th>
                    <th className="text-right font-semibold px-2.5 py-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggleSort('awaySharePct')}
                        className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap"
                      >
                        Casa / Fuera
                        {renderSortIcon('awaySharePct')}
                      </button>
                    </th>
                    <th className="text-right font-semibold px-2.5 py-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggleSort('gamesCount')}
                        className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap"
                      >
                        PJ / ≥.500
                        {renderSortIcon('gamesCount')}
                      </button>
                    </th>
                    <th className="text-right font-semibold px-2.5 py-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggleSort('fatigueScore')}
                        className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap"
                      >
                        Fatiga {fatigueWindow}d
                        {renderSortIcon('fatigueScore')}
                      </button>
                    </th>
                    <th className="text-left font-semibold px-3 py-2.5 whitespace-nowrap">
                      Cuadrante / Alertas {fatigueWindow}d
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D5E0EC] dark:divide-[#1E293B]">
                  {sortedRankingTeams.map((team, idx) => {
                    const fut = getFutureMetrics(team, sosHorizon);
                    const delta = getDeltaForHorizon(team, sosHorizon);
                    const fat = team.fatigueByWindow[fatigueWindow];
                    const quadrant = SOS_QUADRANT_META[team.quadrantByHorizon[sosHorizon]];
                    const isSelected = selectedTeamAbbr === team.abbr;
                    const isStarred = watchlistIds.has(`team:${team.teamId}`);
                    const displayOppWinPct =
                      fut.gamesCount > 0 ? fut.oppWinPct : team.pastSos.oppWinPct;
                    const displayOppNet =
                      fut.gamesCount > 0 ? fut.oppNetRtg : team.pastSos.oppNetRtg;

                    return (
                      <tr
                        key={team.abbr}
                        className={`transition-colors ${
                          isSelected
                            ? 'bg-orange-500/10 dark:bg-orange-500/10'
                            : 'bg-white dark:bg-[#131C2E] hover:bg-[#F1F5F9] dark:hover:bg-[#182338]'
                        }`}
                      >
                        {/* Sticky First Column */}
                        <td
                          className={`sticky-col-first px-3 py-2.5 z-10 ${
                            isSelected
                              ? 'bg-[#FFF3E6] dark:bg-[#231B1A]'
                              : 'bg-white dark:bg-[#131C2E]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500 w-5 text-right shrink-0">
                                {idx + 1}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedTeamAbbr(isSelected ? null : team.abbr)
                                }
                                className="flex items-center gap-2 min-w-0 text-left group"
                              >
                                <TeamLogo
                                  abbr={team.abbr}
                                  teamId={team.teamId}
                                  size="xs"
                                />
                                <div className="min-w-0">
                                  <div className="font-bold text-slate-900 dark:text-slate-100 group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors truncate">
                                    {team.shortName}
                                  </div>
                                  <div className="font-mono tabular-nums text-[10.5px] text-slate-500 dark:text-slate-400">
                                    {team.record} · {team.conference}
                                  </div>
                                </div>
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => onToggleWatchlist(`team:${team.teamId}`)}
                              aria-label={
                                isStarred
                                  ? `Quitar ${team.name} de Mi NBA`
                                  : `Añadir ${team.name} a Mi NBA`
                              }
                              className="p-1 rounded text-slate-400 hover:text-amber-500 transition-colors shrink-0"
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${
                                  isStarred ? 'fill-amber-400 text-amber-500' : ''
                                }`}
                              />
                            </button>
                          </div>
                        </td>

                        {/* SOS Futuro */}
                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {fut.gamesCount > 0 ? (
                            <div className="inline-flex flex-col items-end">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`font-bold ${getSosScoreToneClass(fut.hybridSos)}`}
                                >
                                  {fut.hybridSos.toFixed(1)}
                                </span>
                                <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                  #{fut.rank}
                                </span>
                              </div>
                              <div className="w-16 h-1.5 rounded-full bg-slate-200 dark:bg-[#0B1120] overflow-hidden mt-1">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${Math.max(8, Math.min(100, fut.hybridSos))}%`,
                                    backgroundColor: getSosBarColor(fut.hybridSos),
                                  }}
                                />
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">0 PJ</span>
                          )}
                        </td>

                        {/* SOS Pasado */}
                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                          {team.pastSos.gamesCount > 0 ? (
                            <>
                              <span className="font-semibold">
                                {team.pastSos.hybridSos.toFixed(1)}
                              </span>
                              <span className="text-[10.5px] text-slate-500 dark:text-slate-400 ml-1">
                                #{team.pastSos.rank}
                              </span>
                            </>
                          ) : (
                            '—'
                          )}
                        </td>

                        {/* Delta SOS */}
                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {fut.gamesCount > 0 && team.pastSos.gamesCount > 0 ? (
                            <span
                              className={`font-semibold ${
                                delta > 1
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : delta < -1
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {delta > 0 ? '+' : ''}
                              {delta.toFixed(1)}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        {/* Opp Win% */}
                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap text-slate-800 dark:text-slate-200">
                          {(displayOppWinPct * 100).toFixed(1)}%
                        </td>

                        {/* Opp NetRtg */}
                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          <span
                            className={
                              displayOppNet >= 1.5
                                ? 'text-rose-700 dark:text-rose-400 font-semibold'
                                : displayOppNet <= -1.5
                                ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                : 'text-slate-700 dark:text-slate-300'
                            }
                          >
                            {displayOppNet >= 0 ? '+' : ''}
                            {displayOppNet.toFixed(1)}
                          </span>
                        </td>

                        {/* Home / Away Split */}
                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="text-slate-800 dark:text-slate-200">
                            {fut.gamesCount > 0
                              ? `${fut.homeGames}C / ${fut.awayGames}F`
                              : `${team.pastSos.homeGames}C / ${team.pastSos.awayGames}F`}
                          </div>
                          <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                            {(fut.gamesCount > 0
                              ? fut.awaySharePct
                              : team.pastSos.awaySharePct
                            ).toFixed(0)}
                            % fuera
                          </div>
                        </td>

                        {/* Games Remaining & vs >= .500 */}
                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="text-slate-800 dark:text-slate-200">
                            {fut.gamesCount} PJ
                          </div>
                          <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                            {fut.vsOver500Count} vs ≥.500
                          </div>
                        </td>

                        {/* Fatigue Score in Active Window */}
                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          <div
                            className={`font-bold ${
                              fat.fatigueTier === 'critical'
                                ? 'text-rose-700 dark:text-rose-400'
                                : fat.fatigueTier === 'high'
                                ? 'text-amber-700 dark:text-amber-300'
                                : fat.fatigueTier === 'favorable'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-sky-700 dark:text-sky-300'
                            }`}
                          >
                            {fat.fatigueScore.toFixed(0)} · {fat.fatigueTierLabel}
                          </div>
                          <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                            {fat.gamesCount} PJ · {fat.b2bCount} B2B
                          </div>
                        </td>

                        {/* Quadrant & Alerts */}
                        <td className="px-3 py-2.5 text-left whitespace-nowrap">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-medium text-slate-800 dark:text-slate-200">
                                {quadrant.shortLabel}
                              </div>
                              <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                {fat.alerts.length > 0
                                  ? fat.alerts.join(' · ')
                                  : 'Sin alertas de carga'}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onInspectTeam(team.teamId)}
                              className="text-[11px] font-semibold text-orange-600 dark:text-orange-400 hover:underline shrink-0"
                            >
                              Ficha →
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </StickyTableScrollContainer>
          </section>

          {/* BLOCK C: ROLLING FATIGUE HEATMAP MATRIX (7d / 14d / 30d) */}
          <FatigueHeatmapMatrix
            report={report}
            teams={filteredTeams}
            windowDays={fatigueWindow}
            onChangeWindowDays={setFatigueWindow}
            selectedTeamAbbr={selectedTeamAbbr}
            onSelectTeam={setSelectedTeamAbbr}
            onInspectTeam={onInspectTeam}
          />
        </>
      )}
    </div>
  );
}
