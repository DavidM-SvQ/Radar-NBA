import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Info,
  Layers,
  Loader2,
} from 'lucide-react';
import type { PlayerSummary, TeamSummary } from '../types/nba';
import {
  buildPlaytypeMatchupAnalysis,
  type PlaytypeMatchupRow,
} from '../utils/playtypeMatchupEngine';
import {
  fetchSharedPlaytypesBundle,
  peekCachedPlaytypesBundle,
  type PlaytypesBundlePayload,
} from '../utils/playtypesClient';
import {
  buildTableSnapshotBlob,
  type SnapshotCellTone,
  type TableSnapshotColumn,
  type TableSnapshotRow,
} from '../utils/exportImageCard';
import { ExportImageButton } from './ExportImageButton';
import { TeamLogo } from './NbaVisuals';
import { getPlaytypeGlossaryByKey } from '../utils/playtypeGlossary';
import { PlaytypeTermTooltip } from './PlaytypeTermTooltip';

interface PlaytypeMatchupPanelProps {
  awayTeam: TeamSummary;
  homeTeam: TeamSummary;
  allTeams: TeamSummary[];
  allPlayers: PlayerSummary[];
  seasonToken?: string;
  /** Optional custom heading override */
  title?: string;
  /** Allow collapsing in compact contexts such as Scouting Head-to-Head */
  collapsible?: boolean;
  defaultOpen?: boolean;
  onInspectTeam?: (teamId: string) => void;
}

type DirectionTab = 'away_off' | 'home_off';
type RowFilterMode = 'all' | 'edges' | 'high_volume';
type SortColumn = 'impact' | 'label' | 'freq' | 'offPpp' | 'defPpp' | 'delta';

function fmtDeltaPpp(n: number): string {
  if (Math.abs(n) < 0.005) return '0.00';
  return `${n > 0 ? '+' : '−'}${Math.abs(n).toFixed(2)}`;
}

function edgeToneLabel(row: PlaytypeMatchupRow): {
  label: string;
  textClass: string;
  barClass: string;
  exportTone: SnapshotCellTone;
} {
  if (row.edgeSide === 'offense') {
    return {
      label: `Ventaja ${row.offTeamAbbr}`,
      textClass: 'text-emerald-400',
      barClass: 'bg-emerald-500',
      exportTone: 'positive',
    };
  }
  if (row.edgeSide === 'defense') {
    return {
      label: `Muro ${row.defTeamAbbr}`,
      textClass: 'text-rose-400',
      barClass: 'bg-rose-500',
      exportTone: 'negative',
    };
  }
  return {
    label: 'Equilibrado',
    textClass: 'text-slate-400',
    barClass: 'bg-slate-500',
    exportTone: 'neutral',
  };
}

export function PlaytypeMatchupPanel({
  awayTeam,
  homeTeam,
  allTeams,
  allPlayers,
  seasonToken = '2027',
  title = 'Simulador de Emparejamientos por Playtypes (11 acciones Synergy)',
  collapsible = false,
  defaultOpen = true,
  onInspectTeam,
}: PlaytypeMatchupPanelProps) {
  const [isOpen, setIsOpen] = useState<boolean>(defaultOpen);
  const [bundle, setBundle] = useState<PlaytypesBundlePayload | null>(() =>
    peekCachedPlaytypesBundle(seasonToken)
  );
  const [loading, setLoading] = useState<boolean>(false);
  const [direction, setDirection] = useState<DirectionTab>('away_off');
  const [rowFilter, setRowFilter] = useState<RowFilterMode>('all');
  const [sortCol, setSortCol] = useState<SortColumn>('impact');
  const [sortAsc, setSortAsc] = useState<boolean>(false);
  const [showMethod, setShowMethod] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const cached = peekCachedPlaytypesBundle(seasonToken);
    if (cached) {
      setBundle(cached);
      setLoading(false);
      return;
    }
    setLoading(true);
    fetchSharedPlaytypesBundle(seasonToken)
      .then((res) => {
        if (active) setBundle(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, seasonToken]);

  const analysis = useMemo(
    () =>
      buildPlaytypeMatchupAnalysis(
        awayTeam,
        homeTeam,
        allTeams,
        allPlayers,
        bundle?.teamItems ?? null,
        bundle?.playerItems ?? null
      ),
    [awayTeam, homeTeam, allTeams, allPlayers, bundle]
  );

  const activeDir =
    direction === 'away_off' ? analysis.awayOffVsHomeDef : analysis.homeOffVsAwayDef;

  const toggleSort = useCallback(
    (col: SortColumn) => {
      if (sortCol === col) {
        setSortAsc((prev) => !prev);
      } else {
        setSortCol(col);
        setSortAsc(col === 'label');
      }
    },
    [sortCol]
  );

  const displayedRows = useMemo(() => {
    let rows = [...activeDir.rows];
    if (rowFilter === 'edges') {
      rows = rows.filter((r) => r.edgeSide !== 'neutral');
    } else if (rowFilter === 'high_volume') {
      rows = rows.filter((r) => r.offPossPct >= 8.0);
    }

    rows.sort((a, b) => {
      let diff = 0;
      switch (sortCol) {
        case 'label':
          diff = a.labelEs.localeCompare(b.labelEs, 'es');
          break;
        case 'freq':
          diff = a.offPossPct - b.offPossPct;
          break;
        case 'offPpp':
          diff = a.offPpp - b.offPpp;
          break;
        case 'defPpp':
          diff = a.defPppAllowed - b.defPppAllowed;
          break;
        case 'delta':
          diff = a.deltaPpp - b.deltaPpp;
          break;
        case 'impact':
        default:
          diff = Math.abs(a.impactScore) - Math.abs(b.impactScore);
          break;
      }
      return sortAsc ? diff : -diff;
    });

    return rows;
  }, [activeDir.rows, rowFilter, sortCol, sortAsc]);

  const maxAbsDelta = useMemo(() => {
    const peak = activeDir.rows.reduce(
      (mx, r) => Math.max(mx, Math.abs(r.deltaPpp)),
      0.08
    );
    return Math.max(0.1, peak);
  }, [activeDir.rows]);

  const buildExportPng = useCallback(async () => {
    const columns: TableSnapshotColumn[] = [
      { key: 'freq', label: 'Vol. %', align: 'right', widthWeight: 0.75 },
      {
        key: 'offPpp',
        label: `Atq. ${activeDir.offTeamAbbr}`,
        align: 'right',
        widthWeight: 1.0,
      },
      {
        key: 'defPpp',
        label: `Def. ${activeDir.defTeamAbbr}`,
        align: 'right',
        widthWeight: 1.0,
      },
      { key: 'delta', label: 'Δ PPP', align: 'right', widthWeight: 0.85 },
      { key: 'verdict', label: 'Ventaja', align: 'right', widthWeight: 1.1 },
    ];

    const rows: TableSnapshotRow[] = activeDir.rows.map((r, idx) => {
      const meta = edgeToneLabel(r);
      return {
        rank: idx + 1,
        teamAbbr: r.edgeSide === 'defense' ? r.defTeamAbbr : r.offTeamAbbr,
        entityName: r.labelEs,
        entitySubtext: r.tacticalNoteEs,
        cells: {
          freq: { text: `${r.offPossPct.toFixed(1)}%`, tone: 'neutral' },
          offPpp: {
            text: `${r.offPpp.toFixed(2)}`,
            subtext: `P${Math.round(r.offPercentile)}`,
            tone: r.offPercentile >= 65 ? 'positive' : r.offPercentile <= 35 ? 'negative' : 'neutral',
          },
          defPpp: {
            text: `${r.defPppAllowed.toFixed(2)}`,
            subtext: `P${Math.round(r.defPercentile)} def.`,
            tone: r.defPercentile >= 65 ? 'positive' : r.defPercentile <= 35 ? 'negative' : 'neutral',
          },
          delta: {
            text: fmtDeltaPpp(r.deltaPpp),
            tone: meta.exportTone,
          },
          verdict: {
            text: meta.label,
            tone: meta.exportTone,
          },
        },
      };
    });

    const topGap = analysis.top3HeadlineGaps[0];

    return buildTableSnapshotBlob({
      filename: `playtypes-${analysis.awayAbbr.toLowerCase()}-vs-${analysis.homeAbbr.toLowerCase()}-${activeDir.offTeamAbbr.toLowerCase()}-atq`,
      categoryTag: 'Cruce Táctico por Playtypes · 11 Acciones Synergy',
      title: `Ataque ${activeDir.offTeamName} vs Defensa ${activeDir.defTeamName}`,
      subtitle: `${analysis.sourceLabelEs} · Balance ponderado ${fmtDeltaPpp(activeDir.weightedDeltaPpp)} Δ PPP`,
      entityColumnLabel: 'Acción Synergy',
      entityColumnWeight: 2.25,
      showRank: true,
      kpis: [
        {
          label: `Balance ${activeDir.offTeamAbbr} Atq.`,
          value: `${fmtDeltaPpp(activeDir.weightedDeltaPpp)} PPP`,
          sublabel: `${activeDir.offenseEdgeCount} brechas atq. · ${activeDir.defenseEdgeCount} muros def.`,
          tone:
            activeDir.weightedDeltaPpp >= 0.02
              ? 'positive'
              : activeDir.weightedDeltaPpp <= -0.02
              ? 'negative'
              : 'neutral',
        },
        {
          label: 'Brecha Clave #1',
          value: topGap ? topGap.row.shortLabelEs : '—',
          sublabel: topGap
            ? `${fmtDeltaPpp(topGap.row.deltaPpp)} Δ PPP · ${topGap.row.offTeamAbbr} vs ${topGap.row.defTeamAbbr}`
            : undefined,
          tone: topGap ? edgeToneLabel(topGap.row).exportTone : 'neutral',
        },
        {
          label: 'Favorito Playtypes',
          value: analysis.favoredAbbr || 'Empate',
          sublabel: `Neto ${fmtDeltaPpp(analysis.netMatchupEdgeForHome)} para ${analysis.homeAbbr}`,
          tone: analysis.favoredAbbr ? 'accent' : 'neutral',
        },
      ],
      columns,
      rows,
      editorialVerdict: analysis.editorialVerdict,
      editorialVerdictLabel: 'VEREDICTO PLAYTYPES · RADARNBA',
      editorialVerdictTone: analysis.favoredAbbr ? 'accent' : 'sky',
      footerNote: `Δ PPP = PPP esperado del cruce frente a la media NBA de cada acción · ${analysis.sourceLabelEs}`,
    });
  }, [activeDir, analysis]);

  return (
    <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3.5 sm:px-5 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Layers className="w-4 h-4 text-orange-400 shrink-0" />
            <h3 className="text-sm font-bold text-slate-100">{title}</h3>
            {loading && (
              <Loader2 className="w-3.5 h-3.5 text-orange-400 animate-spin shrink-0" />
            )}
          </div>
          <p className="text-xs text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span>
              {analysis.awayAbbr} vs {analysis.homeAbbr}
            </span>
            <span aria-hidden="true">·</span>
            <span>{analysis.sourceLabelEs}</span>
            {analysis.favoredAbbr && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-orange-300 font-medium">
                  Ventaja global: {analysis.favoredAbbr}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {isOpen && (
            <>
              <button
                type="button"
                onClick={() => setShowMethod((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#0B1120] border border-[#334155] text-slate-300 hover:text-white hover:border-slate-500 transition-colors whitespace-nowrap shrink-0"
              >
                <Info className="w-3.5 h-3.5 text-sky-400" />
                <span>Cómo se calcula</span>
              </button>
              <ExportImageButton
                label="Exportar PNG"
                compactOnMobile
                title="Descargar cruce de Playtypes (11 acciones) en PNG dual con veredicto"
                onBuildImage={buildExportPng}
              />
            </>
          )}

          {collapsible && (
            <button
              type="button"
              onClick={() => setIsOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#0B1120] border border-[#334155] text-slate-200 hover:border-orange-500/60 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0"
            >
              <span>{isOpen ? 'Ocultar Playtypes' : 'Abrir cruce Playtypes'}</span>
              {isOpen ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {isOpen && (
        <div className="p-4 sm:p-5 space-y-4">
          {/* Collapsible Methodology Box */}
          {showMethod && (
            <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3.5 text-xs text-slate-300 space-y-1.5">
              <div className="font-semibold text-slate-100">
                Metodología del Cruce de Playtypes
              </div>
              <p className="leading-relaxed text-slate-400">
                En cada una de las 11 acciones Synergy se cruza el{' '}
                <span className="text-slate-200 font-medium">PPP ofensivo</span> de un
                equipo frente al{' '}
                <span className="text-slate-200 font-medium">PPP permitido</span> por la
                defensa rival respecto a la media NBA de esa acción. Un{' '}
                <span className="text-emerald-400 font-mono font-semibold">Δ PPP positivo</span>{' '}
                indica ventaja para el ataque; un valor{' '}
                <span className="text-rose-400 font-mono font-semibold">negativo</span>{' '}
                indica ventaja de contención defensiva. El{' '}
                <span className="text-slate-200 font-medium">Top 3 Brechas Clave</span>{' '}
                pondera <span className="font-mono">Δ PPP × volumen (FREQ%)</span> para
                priorizar las grietas tácticas que realmente deciden posesiones.
              </p>
              <p className="text-[11px] text-slate-500">{analysis.sourceNoteEs}</p>
            </div>
          )}

          {/* Top 3 Headline Mismatches */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <h4 className="text-xs font-semibold text-slate-300">
                01. Top 3 brechas tácticas del emparejamiento
              </h4>
              <span className="text-[11px] text-slate-500">
                Pulsa una brecha para ver esa posesión en la tabla
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {analysis.top3HeadlineGaps.map((gap, index) => {
                const tone = edgeToneLabel(gap.row);
                const isSelectedDir =
                  (gap.attackSide === 'away' && direction === 'away_off') ||
                  (gap.attackSide === 'home' && direction === 'home_off');
                return (
                  <button
                    key={gap.id}
                    type="button"
                    onClick={() =>
                      setDirection(gap.attackSide === 'away' ? 'away_off' : 'home_off')
                    }
                    className={`text-left bg-[#0B1120] border rounded-lg p-3.5 transition-colors hover:border-orange-500/60 ${
                      isSelectedDir ? 'border-[#334155]' : 'border-[#1E293B]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-400">
                        Brecha #{index + 1} · {gap.row.offPossPct.toFixed(1)}% vol.
                      </span>
                      <span
                        className={`text-xs font-mono tabular-nums font-bold ${tone.textClass}`}
                      >
                        {fmtDeltaPpp(gap.row.deltaPpp)} Δ PPP
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2 min-w-0">
                      <TeamLogo
                        abbr={
                          gap.row.edgeSide === 'defense'
                            ? gap.row.defTeamAbbr
                            : gap.row.offTeamAbbr
                        }
                        teamId={
                          gap.row.edgeSide === 'defense'
                            ? gap.attackSide === 'away'
                              ? analysis.homeTeamId
                              : analysis.awayTeamId
                            : gap.attackSide === 'away'
                            ? analysis.awayTeamId
                            : analysis.homeTeamId
                        }
                        size="xs"
                      />
                      <span className="text-sm font-semibold text-slate-100 truncate">
                        {gap.headlineEs}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] font-mono tabular-nums text-slate-400">
                      {gap.sublineEs}
                    </p>
                    <div className="mt-2 flex items-center justify-between text-[11px]">
                      <span className={`font-semibold ${tone.textClass}`}>
                        {tone.label}
                      </span>
                      <span className="text-slate-500 font-mono tabular-nums">
                        Atq P{Math.round(gap.row.offPercentile)} · Def P
                        {Math.round(gap.row.defPercentile)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Direction Segmented Switch + Filter Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[#1E293B]">
            <div className="inline-flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg max-w-full overflow-x-auto">
              <button
                type="button"
                onClick={() => setDirection('away_off')}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  direction === 'away_off'
                    ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <TeamLogo
                  abbr={analysis.awayAbbr}
                  teamId={analysis.awayTeamId}
                  size="xs"
                />
                <span>
                  Atq. {analysis.awayAbbr} vs Def. {analysis.homeAbbr}
                </span>
                <span
                  className={`font-mono tabular-nums text-[11px] ${
                    analysis.awayOffVsHomeDef.weightedDeltaPpp >= 0.02
                      ? 'text-emerald-400'
                      : analysis.awayOffVsHomeDef.weightedDeltaPpp <= -0.02
                      ? 'text-rose-400'
                      : 'text-slate-400'
                  }`}
                >
                  ({fmtDeltaPpp(analysis.awayOffVsHomeDef.weightedDeltaPpp)})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setDirection('home_off')}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  direction === 'home_off'
                    ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <TeamLogo
                  abbr={analysis.homeAbbr}
                  teamId={analysis.homeTeamId}
                  size="xs"
                />
                <span>
                  Atq. {analysis.homeAbbr} vs Def. {analysis.awayAbbr}
                </span>
                <span
                  className={`font-mono tabular-nums text-[11px] ${
                    analysis.homeOffVsAwayDef.weightedDeltaPpp >= 0.02
                      ? 'text-emerald-400'
                      : analysis.homeOffVsAwayDef.weightedDeltaPpp <= -0.02
                      ? 'text-rose-400'
                      : 'text-slate-400'
                  }`}
                >
                  ({fmtDeltaPpp(analysis.homeOffVsAwayDef.weightedDeltaPpp)})
                </span>
              </button>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
              {(
                [
                  { id: 'all', label: 'Todas (11)' },
                  { id: 'edges', label: 'Brechas claras' },
                  { id: 'high_volume', label: 'Vol. ≥8%' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRowFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    rowFilter === opt.id
                      ? 'bg-[#1E293B] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 11-Action Synergy Table with Divergent Bars */}
          <div className="border border-[#1E293B] rounded-lg overflow-x-auto bg-[#0B1120]">
            <table className="w-full text-xs border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-[#1E293B] bg-[#0F172A] text-[11px] text-slate-400">
                  <th className="py-2.5 px-3 text-left font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort('label')}
                      className="inline-flex items-center gap-1 hover:text-slate-200"
                    >
                      <span>Acción Synergy</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-2.5 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort('freq')}
                      className="inline-flex items-center gap-1 hover:text-slate-200 ml-auto"
                    >
                      <span>Vol. %</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-2.5 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort('offPpp')}
                      className="inline-flex items-center gap-1 hover:text-slate-200 ml-auto"
                    >
                      <span>Atq. {activeDir.offTeamAbbr}</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-2.5 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort('defPpp')}
                      className="inline-flex items-center gap-1 hover:text-slate-200 ml-auto"
                    >
                      <span>Def. {activeDir.defTeamAbbr}</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-center font-semibold min-w-[160px]">
                    <button
                      type="button"
                      onClick={() => toggleSort('delta')}
                      className="inline-flex items-center gap-1 hover:text-slate-200 mx-auto"
                    >
                      <span>Brecha Δ PPP</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort('impact')}
                      className="inline-flex items-center gap-1 hover:text-slate-200 ml-auto"
                    >
                      <span>Lectura</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]/70">
                {displayedRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 px-4 text-center text-slate-400">
                      Ninguna jugada cumple el filtro actual.{' '}
                      <button
                        type="button"
                        onClick={() => setRowFilter('all')}
                        className="text-orange-400 hover:underline font-medium"
                      >
                        Ver las 11 acciones
                      </button>
                    </td>
                  </tr>
                ) : (
                  displayedRows.map((row) => {
                    const tone = edgeToneLabel(row);
                    const pctWidth = Math.min(
                      48,
                      Math.round((Math.abs(row.deltaPpp) / maxAbsDelta) * 48)
                    );
                    const isPositive = row.deltaPpp >= 0;
                    return (
                      <tr
                        key={row.playType}
                        className="hover:bg-[#131C2E]/80 transition-colors"
                      >
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-100">
                            {(() => {
                              const glossaryEntry = getPlaytypeGlossaryByKey(row.playType);
                              return glossaryEntry ? (
                                <PlaytypeTermTooltip entry={glossaryEntry} bold className="font-semibold text-slate-100">
                                  {row.labelEs}
                                </PlaytypeTermTooltip>
                              ) : (
                                row.labelEs
                              );
                            })()}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[230px]">
                            {row.descriptionEs}
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-300">
                          {row.offPossPct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                          <div className="font-semibold text-slate-100">
                            {row.offPpp.toFixed(2)}
                          </div>
                          <div
                            className={`text-[10px] ${
                              row.offPercentile >= 65
                                ? 'text-emerald-400'
                                : row.offPercentile <= 35
                                ? 'text-rose-400'
                                : 'text-slate-500'
                            }`}
                          >
                            P{Math.round(row.offPercentile)}
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                          <div className="font-semibold text-slate-100">
                            {row.defPppAllowed.toFixed(2)}
                          </div>
                          <div
                            className={`text-[10px] ${
                              row.defPercentile >= 65
                                ? 'text-emerald-400'
                                : row.defPercentile <= 35
                                ? 'text-rose-400'
                                : 'text-slate-500'
                            }`}
                          >
                            P{Math.round(row.defPercentile)} def.
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <div className="relative flex-1 h-2 bg-[#1E293B] rounded-full overflow-hidden">
                              <div className="absolute left-1/2 top-0 bottom-0 w-px bg-slate-500/60" />
                              {isPositive ? (
                                <div
                                  className={`absolute top-0 bottom-0 rounded-r-full ${tone.barClass}`}
                                  style={{
                                    left: '50%',
                                    width: `${Math.max(4, pctWidth)}%`,
                                  }}
                                />
                              ) : (
                                <div
                                  className={`absolute top-0 bottom-0 rounded-l-full ${tone.barClass}`}
                                  style={{
                                    right: '50%',
                                    width: `${Math.max(4, pctWidth)}%`,
                                  }}
                                />
                              )}
                            </div>
                            <span
                              className={`font-mono tabular-nums font-bold w-12 text-right shrink-0 ${tone.textClass}`}
                            >
                              {fmtDeltaPpp(row.deltaPpp)}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <span className={`font-semibold whitespace-nowrap ${tone.textClass}`}>
                            {tone.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Editorial Verdict Footer */}
          <div className="pt-2.5 border-t border-[#1E293B] flex flex-wrap items-center justify-between gap-2 text-xs">
            <p className="text-slate-300 leading-snug">
              <span className="font-semibold text-orange-300">Veredicto Playtypes: </span>
              {analysis.editorialVerdict}
            </p>
            {onInspectTeam && (
              <div className="flex items-center gap-3 text-[11px] shrink-0">
                <button
                  type="button"
                  onClick={() => onInspectTeam(analysis.awayTeamId)}
                  className="text-slate-400 hover:text-orange-300 transition-colors"
                >
                  Ficha {analysis.awayAbbr} →
                </button>
                <button
                  type="button"
                  onClick={() => onInspectTeam(analysis.homeTeamId)}
                  className="text-slate-400 hover:text-orange-300 transition-colors"
                >
                  Ficha {analysis.homeAbbr} →
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
