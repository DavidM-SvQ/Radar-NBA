import { useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  GitBranch,
  HelpCircle,
  X,
} from 'lucide-react';
import type {
  TradePlayoffsScenario,
  TradePlayoffsTeamImpact,
} from '../../utils/tradePlayoffsBridgeEngine';
import {
  buildTableSnapshotBlob,
  type SnapshotCellTone,
  type TableSnapshotRow,
} from '../../utils/exportImageCard';
import { ExportImageButton } from '../ExportImageButton';
import { TeamLogo } from '../NbaVisuals';

interface TradePlayoffsImpactBannerProps {
  scenario: TradePlayoffsScenario;
  viewMode: 'trade' | 'actual';
  onChangeViewMode: (mode: 'trade' | 'actual') => void;
  onReturnToTradeMachine?: () => void;
  onClearScenario?: () => void;
  onInspectTeam: (teamId: string) => void;
}

function formatSignedNumber(val: number, decimals = 1, suffix = ''): string {
  const fixed = Math.abs(val).toFixed(decimals);
  if (Math.abs(val) < 0.05) return `0.${'0'.repeat(decimals)}${suffix}`;
  return `${val > 0 ? '+' : '-'}${fixed}${suffix}`;
}

function formatSignedDeltaPp(val: number): string {
  if (Math.abs(val) < 0.05) return '0.0 pp';
  return `${val > 0 ? '+' : ''}${val.toFixed(1)} pp`;
}

function deltaToneClass(val: number, invert = false): string {
  const effective = invert ? -val : val;
  if (effective >= 0.3) return 'text-emerald-400';
  if (effective <= -0.3) return 'text-rose-400';
  return 'text-slate-400';
}

function deltaSnapshotTone(val: number, invert = false): SnapshotCellTone {
  const effective = invert ? -val : val;
  if (effective >= 0.3) return 'positive';
  if (effective <= -0.3) return 'negative';
  return 'muted';
}

export function TradePlayoffsImpactBanner({
  scenario,
  viewMode,
  onChangeViewMode,
  onReturnToTradeMachine,
  onClearScenario,
  onInspectTeam,
}: TradePlayoffsImpactBannerProps) {
  const [showMethodology, setShowMethodology] = useState(false);

  const handleExportImpactPng = async (): Promise<{ blob: Blob; filename: string }> => {
    const abbrsSlug = scenario.teams.map((t) => t.teamAbbr).join('-');
    const filename = `radarnba_impacto_playoffs_${abbrsSlug.toLowerCase()}.png`;

    const biggestWinner = [...scenario.teams].sort(
      (a, b) => b.deltaChampionPct - a.deltaChampionPct || b.deltaNetRtg - a.deltaNetRtg
    )[0];

    const rows: TableSnapshotRow[] = scenario.teams.map((t: TradePlayoffsTeamImpact) => ({
      teamAbbr: t.teamAbbr,
      entityName: `${t.teamAbbr} · ${t.teamName}`,
      entitySubtext: `Recibe: ${
        t.incomingNames.length > 0 ? t.incomingNames.slice(0, 2).join(', ') : 'Rondas'
      } · Envía: ${
        t.outgoingNames.length > 0 ? t.outgoingNames.slice(0, 2).join(', ') : 'Rondas'
      }`,
      cells: {
        seed: {
          text: `#${t.preSeed} → #${t.postSeed}`,
          subtext:
            t.postSeed < t.preSeed
              ? `Sube ${t.preSeed - t.postSeed}`
              : t.postSeed > t.preSeed
              ? `Baja ${t.postSeed - t.preSeed}`
              : 'Estable',
          tone:
            t.postSeed < t.preSeed
              ? 'positive'
              : t.postSeed > t.preSeed
              ? 'negative'
              : 'neutral',
        },
        netRtg: {
          text: `${t.postNetRtg >= 0 ? '+' : ''}${t.postNetRtg.toFixed(1)}`,
          subtext: `${formatSignedNumber(t.deltaNetRtg, 1)} vs Pre`,
          tone: deltaSnapshotTone(t.deltaNetRtg),
        },
        playoffs: {
          text: `${t.postPlayoffsPct.toFixed(1)}%`,
          subtext: formatSignedDeltaPp(t.deltaPlayoffsPct),
          tone: deltaSnapshotTone(t.deltaPlayoffsPct),
        },
        confFinals: {
          text: `${t.postConfFinalsPct.toFixed(1)}%`,
          subtext: formatSignedDeltaPp(t.deltaConfFinalsPct),
          tone: deltaSnapshotTone(t.deltaConfFinalsPct),
        },
        champion: {
          text: `${t.postChampionPct.toFixed(1)}%`,
          subtext: formatSignedDeltaPp(t.deltaChampionPct),
          tone: deltaSnapshotTone(t.deltaChampionPct),
        },
      },
    }));

    return buildTableSnapshotBlob({
      filename,
      categoryTag: 'PUENTE TRADE MACHINE → PLAYOFFS Bo7',
      title: `Impacto en Playoffs · ${scenario.labelEs}`,
      subtitle: `${scenario.adjustedReport.seasonLabel} · ${
        scenario.strictMode ? 'CBA Estricto' : 'Modo Sandbox'
      } · 1.500 simulaciones Monte Carlo Bo7`,
      entityColumnLabel: 'Franquicia implicada',
      entityColumnWeight: 2.3,
      showRank: false,
      kpis: [
        {
          label: 'Jugadores movidos',
          value: String(scenario.totalPlayersMoved),
          sublabel:
            scenario.totalPicksMoved > 0
              ? `+ ${scenario.totalPicksMoved} rondas Draft`
              : 'Sin rondas Draft',
          tone: 'accent',
        },
        {
          label: 'Mayor impulso',
          value: biggestWinner ? biggestWinner.teamAbbr : '—',
          sublabel: biggestWinner
            ? `NetRtg ${formatSignedNumber(biggestWinner.deltaNetRtg, 1)} · Anillo ${formatSignedDeltaPp(biggestWinner.deltaChampionPct)}`
            : '',
          tone: biggestWinner && biggestWinner.deltaNetRtg > 0 ? 'positive' : 'neutral',
        },
        {
          label: 'Validación CBA',
          value: scenario.isCbaValid ? 'Válido CBA' : 'Sandbox',
          sublabel: scenario.strictMode ? 'Reglas CBA 2026–27' : 'Modo libre',
          tone: scenario.isCbaValid ? 'positive' : 'sky',
        },
      ],
      columns: [
        { key: 'seed', label: 'Seed', align: 'right', widthWeight: 0.9 },
        { key: 'netRtg', label: 'NetRtg', align: 'right', widthWeight: 1.0 },
        { key: 'playoffs', label: 'Playoffs', align: 'right', widthWeight: 1.0 },
        { key: 'confFinals', label: 'Fin. Conf.', align: 'right', widthWeight: 1.05 },
        { key: 'champion', label: 'Campeón', align: 'right', widthWeight: 1.05 },
      ],
      rows,
      editorialVerdict: scenario.editorialVerdictEs,
      editorialVerdictLabel: 'VEREDICTO PLAYOFFS · RADARNBA',
      editorialVerdictTone: 'accent',
      footerNote:
        'Reestimación en memoria de OffRtg / DefRtg / NetRtg según producción real 2026–27 y simulación determinista Bo7.',
    });
  };

  const gridColsClass =
    scenario.teams.length >= 4
      ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'
      : scenario.teams.length === 3
      ? 'grid-cols-1 lg:grid-cols-3'
      : 'grid-cols-1 md:grid-cols-2';

  return (
    <section
      aria-label="Impacto del traspaso en Playoffs"
      className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4"
    >
      {/* Header Row */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-3.5 border-b border-[#1E293B]">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <GitBranch className="w-4 h-4 text-orange-400 shrink-0" />
            <h3 className="font-display text-base font-bold text-slate-100 truncate">
              Simulación de Traspaso Activa · {scenario.labelEs}
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-400">
            <span className="font-semibold text-orange-300">
              {viewMode === 'trade'
                ? 'Mostrando cuadro proyectado post-traspaso'
                : 'Mostrando clasificación real (Pre-traspaso)'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {scenario.totalPlayersMoved} jugador{scenario.totalPlayersMoved === 1 ? '' : 'es'}
              {scenario.totalPicksMoved > 0
                ? ` · ${scenario.totalPicksMoved} ronda${scenario.totalPicksMoved === 1 ? '' : 's'}`
                : ''}
            </span>
            <span aria-hidden="true">·</span>
            <span>{scenario.strictMode ? 'CBA 2026–27' : 'Modo Sandbox'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">1.500 sims Bo7</span>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Scenario vs Reality Segmented Toggle */}
          <div
            className="inline-flex items-center gap-1 p-0.5 bg-[#0B1120] border border-[#1E293B] rounded-lg"
            role="group"
            aria-label="Alternar cuadro post-traspaso o realidad actual"
          >
            <button
              type="button"
              onClick={() => onChangeViewMode('trade')}
              aria-pressed={viewMode === 'trade'}
              className={`h-7 px-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'trade'
                  ? 'bg-orange-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Escenario Traspaso
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('actual')}
              aria-pressed={viewMode === 'actual'}
              className={`h-7 px-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'actual'
                  ? 'bg-orange-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Realidad Actual
            </button>
          </div>

          {onReturnToTradeMachine && (
            <button
              type="button"
              onClick={onReturnToTradeMachine}
              className="h-8 px-3 rounded-lg bg-[#0B1120] hover:bg-[#182338] border border-[#1E293B] text-slate-200 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span>Volver a Trade Machine</span>
            </button>
          )}

          <ExportImageButton
            onBuildImage={handleExportImpactPng}
            label="Exportar PNG"
            copyLabel="Copiar"
            showCopyLabel={false}
            compactOnMobile
            title="Exportar comparativa Pre vs Post traspaso en PNG (Claro/Oscuro)"
          />

          {onClearScenario && (
            <button
              type="button"
              onClick={onClearScenario}
              title="Desactivar simulación de traspaso y volver al cuadro estándar"
              aria-label="Desactivar simulación de traspaso"
              className="h-8 w-8 rounded-lg bg-[#0B1120] hover:bg-rose-950/30 border border-[#1E293B] hover:border-rose-500/40 text-slate-400 hover:text-rose-300 inline-flex items-center justify-center transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Editorial Verdict Strip */}
      <p className="text-xs text-slate-200 leading-relaxed bg-[#0B1120] border border-[#1E293B] rounded-lg px-3.5 py-2.5">
        {scenario.editorialVerdictEs}
      </p>

      {/* Pre vs Post Impact Cards */}
      <div className={`grid ${gridColsClass} gap-3`}>
        {scenario.teams.map((impact) => {
          const seedChanged = impact.postSeed !== impact.preSeed;
          const seedImproved = impact.postSeed < impact.preSeed;

          return (
            <div
              key={impact.teamAbbr}
              className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3.5 space-y-3"
            >
              {/* Franchise Header */}
              <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#1E293B]">
                <button
                  type="button"
                  onClick={() => onInspectTeam(impact.teamId)}
                  className="flex items-center gap-2.5 min-w-0 text-left group"
                >
                  <TeamLogo abbr={impact.teamAbbr} size="sm" />
                  <div className="min-w-0">
                    <div className="font-display text-sm font-bold text-slate-100 group-hover:text-orange-300 transition-colors truncate">
                      {impact.teamName}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-400">
                      Conf. {impact.conference} · Seed{' '}
                      <span
                        className={
                          seedChanged
                            ? seedImproved
                              ? 'text-emerald-400 font-semibold'
                              : 'text-rose-400 font-semibold'
                            : 'text-slate-200 font-semibold'
                        }
                      >
                        #{impact.preSeed} → #{impact.postSeed}
                      </span>
                    </div>
                  </div>
                </button>

                <div className="text-right font-mono tabular-nums shrink-0">
                  <div
                    className={`text-sm font-bold ${deltaToneClass(impact.deltaNetRtg)}`}
                  >
                    {formatSignedNumber(impact.deltaNetRtg, 1)} Net
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {formatSignedNumber(impact.projectedWinsDelta, 1, ' V')} proy.
                  </div>
                </div>
              </div>

              {/* Players Moved Summary */}
              <div className="space-y-1 text-[11px]">
                <div className="flex items-baseline gap-1.5 text-slate-300 truncate">
                  <span className="font-mono font-bold text-emerald-400 shrink-0">+</span>
                  <span className="truncate">
                    {impact.incomingNames.length > 0
                      ? impact.incomingNames.join(', ')
                      : 'Solo rondas / espacio salarial'}
                  </span>
                </div>
                <div className="flex items-baseline gap-1.5 text-slate-400 truncate">
                  <span className="font-mono font-bold text-rose-400 shrink-0">−</span>
                  <span className="truncate">
                    {impact.outgoingNames.length > 0
                      ? impact.outgoingNames.join(', ')
                      : 'Solo rondas / excepción'}
                  </span>
                </div>
              </div>

              {/* Probability Matrix: Playoffs / Conf Finals / Champion */}
              <div className="grid grid-cols-3 divide-x divide-[#1E293B] bg-[#131C2E] border border-[#1E293B] rounded-lg">
                {[
                  {
                    label: 'Playoffs',
                    pre: impact.prePlayoffsPct,
                    post: impact.postPlayoffsPct,
                    delta: impact.deltaPlayoffsPct,
                  },
                  {
                    label: 'Fin. Conf.',
                    pre: impact.preConfFinalsPct,
                    post: impact.postConfFinalsPct,
                    delta: impact.deltaConfFinalsPct,
                  },
                  {
                    label: 'Campeón',
                    pre: impact.preChampionPct,
                    post: impact.postChampionPct,
                    delta: impact.deltaChampionPct,
                  },
                ].map((metric) => (
                  <div key={metric.label} className="px-2 py-2 text-center font-mono tabular-nums">
                    <div className="font-sans text-[10px] text-slate-400">{metric.label}</div>
                    <div className="text-sm font-bold text-slate-100 mt-0.5">
                      {metric.post.toFixed(1)}%
                    </div>
                    <div
                      className={`text-[10px] font-semibold ${deltaToneClass(metric.delta)}`}
                    >
                      {formatSignedDeltaPp(metric.delta)}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Pre {metric.pre.toFixed(1)}%
                    </div>
                  </div>
                ))}
              </div>

              {/* OffRtg / DefRtg Shift Footer */}
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400 pt-0.5">
                <span>
                  Off {impact.preOffRtg.toFixed(1)} →{' '}
                  <strong className={deltaToneClass(impact.deltaOffRtg)}>
                    {impact.postOffRtg.toFixed(1)}
                  </strong>
                </span>
                <span>
                  Def {impact.preDefRtg.toFixed(1)} →{' '}
                  <strong className={deltaToneClass(impact.deltaDefRtg, true)}>
                    {impact.postDefRtg.toFixed(1)}
                  </strong>
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Collapsible Methodology Footer */}
      <div className="pt-1">
        <button
          type="button"
          onClick={() => setShowMethodology((prev) => !prev)}
          className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 hover:text-slate-200 transition-colors"
        >
          <HelpCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Cómo se estima el impacto en Playoffs (sin modificar datos reales)</span>
          {showMethodology ? (
            <ChevronUp className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
          )}
        </button>

        {showMethodology && (
          <p className="mt-2 text-[11px] text-slate-400 leading-relaxed bg-[#0B1120] border border-[#1E293B] rounded-lg px-3.5 py-2.5">
            {scenario.methodologyNoteEs}
          </p>
        )}
      </div>
    </section>
  );
}
