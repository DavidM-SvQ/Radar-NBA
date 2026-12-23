import { useMemo, useState } from 'react';
import {
  Activity,
  Flame,
  RefreshCw,
  TrendingUp,
  Zap,
} from 'lucide-react';
import type { GameOfficialReportData, GameShotMapPayload } from '../../types/nba';
import type { MatchupColors } from './scoutingHelpers';
import {
  buildGameTimelineAnalysis,
  formatDurationCompact,
  type TimelinePoint,
  type TimelineScoringRun,
} from '../../utils/gameTimelineEngine';
import { SHOT_ZONE_META } from '../../utils/shotZonesMapEngine';
import { TeamLogo } from '../NbaVisuals';

interface ScoutingTimelineTabProps {
  report: GameOfficialReportData;
  shotMap: GameShotMapPayload | null;
  loadingShotMap: boolean;
  shotMapError: string | null;
  matchupColors: MatchupColors;
  onRetryShotMap: () => void;
  onClose: () => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
}

type ChartMode = 'margin' | 'winprob';

export default function ScoutingTimelineTab({
  report,
  shotMap,
  loadingShotMap,
  shotMapError,
  matchupColors,
  onRetryShotMap,
  onClose,
  onInspectEntity,
}: ScoutingTimelineTabProps) {
  const [chartMode, setChartMode] = useState<ChartMode>('margin');
  const [selectedPeriod, setSelectedPeriod] = useState<'all' | number>('all');
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const timeline = useMemo(
    () => buildGameTimelineAnalysis(report, shotMap),
    [report, shotMap]
  );

  const selectedRun: TimelineScoringRun | null = useMemo(
    () => timeline.runs.find((r) => r.id === selectedRunId) || null,
    [timeline.runs, selectedRunId]
  );

  const periodRange = useMemo(() => {
    if (selectedPeriod === 'all') {
      return { startSec: 0, endSec: timeline.totalGameSec };
    }
    const found = timeline.quarterBoundaries.find(
      (q) => q.period === selectedPeriod
    );
    if (!found) return { startSec: 0, endSec: timeline.totalGameSec };
    return { startSec: found.startSec, endSec: found.endSec };
  }, [selectedPeriod, timeline]);

  const visiblePoints = useMemo(() => {
    const filtered = timeline.points.filter(
      (p) => p.elapsedSec >= periodRange.startSec && p.elapsedSec <= periodRange.endSec
    );
    return filtered.length >= 2 ? filtered : timeline.points;
  }, [timeline.points, periodRange]);

  // SVG chart coordinate math
  const svgW = 860;
  const svgH = 260;
  const padL = 46;
  const padR = 18;
  const padT = 20;
  const padB = 30;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const spanSec = Math.max(60, periodRange.endSec - periodRange.startSec);
  const maxAbsMargin = useMemo(() => {
    let m = 10;
    for (const pt of visiblePoints) {
      const a = Math.abs(pt.marginHome);
      if (a > m) m = a;
    }
    return Math.ceil(m / 5) * 5;
  }, [visiblePoints]);

  const xOfSec = (sec: number) =>
    padL + ((sec - periodRange.startSec) / spanSec) * plotW;

  const yOfPoint = (pt: TimelinePoint) => {
    if (chartMode === 'winprob') {
      return padT + ((100 - pt.homeWinProb) / 100) * plotH;
    }
    const ratio = (maxAbsMargin - pt.marginHome) / (2 * maxAbsMargin);
    return padT + ratio * plotH;
  };

  const midY = padT + plotH / 2;

  const { linePath, homeAreaPath, awayAreaPath } = useMemo(() => {
    if (visiblePoints.length < 2) {
      return { linePath: '', homeAreaPath: '', awayAreaPath: '' };
    }
    const coords = visiblePoints.map((pt) => ({
      x: xOfSec(pt.elapsedSec),
      y: yOfPoint(pt),
    }));
    const lp = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(' ');
    const firstX = coords[0].x.toFixed(1);
    const lastX = coords[coords.length - 1].x.toFixed(1);
    const closed = `${lp} L${lastX},${midY.toFixed(1)} L${firstX},${midY.toFixed(1)} Z`;
    return {
      linePath: lp,
      homeAreaPath: closed,
      awayAreaPath: closed,
    };
  }, [visiblePoints, chartMode, maxAbsMargin, periodRange, spanSec]);

  const activePoint: TimelinePoint | null = useMemo(() => {
    if (hoveredIdx !== null && visiblePoints[hoveredIdx]) {
      return visiblePoints[hoveredIdx];
    }
    return visiblePoints[visiblePoints.length - 1] || null;
  }, [hoveredIdx, visiblePoints]);

  const handleSvgPointerMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (visiblePoints.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * svgW;
    const targetSec =
      periodRange.startSec + ((relX - padL) / plotW) * spanSec;

    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < visiblePoints.length; i++) {
      const d = Math.abs(visiblePoints[i].elapsedSec - targetSec);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    setHoveredIdx(bestIdx);
  };

  const yTicks =
    chartMode === 'winprob'
      ? [
          { val: 100, label: '100%' },
          { val: 75, label: '75%' },
          { val: 50, label: '50%' },
          { val: 25, label: '25%' },
          { val: 0, label: '0%' },
        ]
      : [
          { val: maxAbsMargin, label: `+${maxAbsMargin}` },
          { val: Math.round(maxAbsMargin / 2), label: `+${Math.round(maxAbsMargin / 2)}` },
          { val: 0, label: '0' },
          { val: -Math.round(maxAbsMargin / 2), label: `-${Math.round(maxAbsMargin / 2)}` },
          { val: -maxAbsMargin, label: `-${maxAbsMargin}` },
        ];

  return (
    <div className="space-y-5">
      {/* Top KPI Strip: Flow, Max Leads, Lead Changes & Emotion Index */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-mono tabular-nums">
        <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5">
          <p className="text-[11px] font-sans text-slate-400">
            Índice de Emoción
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-bold text-orange-400">
              {timeline.emotionIndex}
              <span className="text-xs font-normal text-slate-400">/100</span>
            </span>
            <span className="text-[11px] font-sans font-medium text-slate-300 truncate">
              {timeline.emotionLabel}
            </span>
          </div>
        </div>

        <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5">
          <p className="text-[11px] font-sans text-slate-400">
            Máxima ventaja {timeline.homeAbbr}
          </p>
          <p className="mt-1 text-xl font-bold text-slate-100">
            +{timeline.maxHomeLead}{' '}
            <span className="text-xs font-sans font-normal text-slate-400">
              pts
            </span>
          </p>
        </div>

        <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5">
          <p className="text-[11px] font-sans text-slate-400">
            Máxima ventaja {timeline.awayAbbr}
          </p>
          <p className="mt-1 text-xl font-bold text-slate-100">
            +{timeline.maxAwayLead}{' '}
            <span className="text-xs font-sans font-normal text-slate-400">
              pts
            </span>
          </p>
        </div>

        <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5">
          <p className="text-[11px] font-sans text-slate-400">
            Alternancias / Empates
          </p>
          <p className="mt-1 text-xl font-bold text-slate-100">
            {timeline.leadChanges}{' '}
            <span className="text-slate-500 font-normal">/</span>{' '}
            {timeline.timesTied}
          </p>
        </div>
      </div>

      {/* Main Interactive Momentum & Win Probability Chart */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Activity className="w-4 h-4 text-orange-400 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-100 truncate">
              Línea de Tiempo Interactiva · Film Room
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Metric Mode Segmented Control */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B1120] border border-[#1E293B]">
              <button
                type="button"
                onClick={() => setChartMode('margin')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  chartMode === 'margin'
                    ? 'bg-orange-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Diferencia (±)
              </button>
              <button
                type="button"
                onClick={() => setChartMode('winprob')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  chartMode === 'winprob'
                    ? 'bg-orange-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Prob. Victoria (%)
              </button>
            </div>

            {/* Quarter Filter Buttons */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B1120] border border-[#1E293B]">
              <button
                type="button"
                onClick={() => setSelectedPeriod('all')}
                className={`px-2 py-1 rounded-md text-xs font-mono transition-colors whitespace-nowrap ${
                  selectedPeriod === 'all'
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Todo
              </button>
              {timeline.quarterBoundaries.map((qb) => (
                <button
                  key={qb.period}
                  type="button"
                  onClick={() => setSelectedPeriod(qb.period)}
                  className={`px-2 py-1 rounded-md text-xs font-mono transition-colors whitespace-nowrap ${
                    selectedPeriod === qb.period
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {qb.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loadingShotMap && !shotMap && (
          <div className="px-4 py-2 bg-[#0F172A] border-b border-[#1E293B] text-xs text-sky-300 flex items-center gap-2">
            <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>
              Sincronizando secuencia de tiros Play-by-Play para máxima precisión…
            </span>
          </div>
        )}

        {shotMapError && !shotMap && (
          <div className="px-4 py-2 bg-amber-950/20 border-b border-[#1E293B] text-xs text-amber-200 flex items-center justify-between gap-2">
            <span>
              Mostrando evolución por cuartos (secuencia detallada de tiros no disponible).
            </span>
            <button
              type="button"
              onClick={onRetryShotMap}
              className="text-orange-400 hover:text-orange-300 font-semibold whitespace-nowrap"
            >
              Reintentar
            </button>
          </div>
        )}

        {/* Live Scrubber Readout Strip */}
        {activePoint && (
          <div className="px-4 py-2.5 bg-[#0F172A]/80 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2.5 font-mono tabular-nums">
              <span className="font-semibold text-orange-400">
                {activePoint.periodLabel} · {activePoint.clock}
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-slate-100 font-bold">
                {timeline.awayAbbr} {activePoint.awayScore} - {activePoint.homeScore}{' '}
                {timeline.homeAbbr}
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-slate-300">
                WP {timeline.homeAbbr}:{' '}
                <strong className="text-sky-300">
                  {activePoint.homeWinProb.toFixed(1)}%
                </strong>
              </span>
            </div>
            <p className="text-slate-300 truncate max-w-md">
              {activePoint.eventText || 'Desarrollo del encuentro'}
            </p>
          </div>
        )}

        {/* Interactive SVG Chart */}
        <div className="p-3 sm:p-4">
          <div className="flex items-center justify-between text-[11px] text-slate-400 mb-2 px-1">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span
                className="w-2.5 h-2.5 rounded-sm inline-block"
                style={{ backgroundColor: matchupColors.homeColor }}
              />
              <span>Arriba: {report.home.shortName} ({timeline.homeAbbr})</span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span
                className="w-2.5 h-2.5 rounded-sm inline-block"
                style={{ backgroundColor: matchupColors.awayColor }}
              />
              <span>Abajo: {report.away.shortName} ({timeline.awayAbbr})</span>
            </span>
          </div>

          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            role="img"
            aria-label={`Línea de tiempo de ${timeline.awayAbbr} contra ${timeline.homeAbbr}`}
            className="w-full h-[220px] sm:h-[260px] select-none cursor-crosshair overflow-visible"
            onMouseMove={handleSvgPointerMove}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <defs>
              <clipPath id="timeline-clip-home">
                <rect x={padL} y={padT} width={plotW} height={plotH / 2} />
              </clipPath>
              <clipPath id="timeline-clip-away">
                <rect x={padL} y={midY} width={plotW} height={plotH / 2} />
              </clipPath>
            </defs>

            {/* Horizontal Grid Lines & Y-Axis Labels */}
            {yTicks.map((tk) => {
              const y =
                chartMode === 'winprob'
                  ? padT + ((100 - tk.val) / 100) * plotH
                  : padT + ((maxAbsMargin - tk.val) / (2 * maxAbsMargin)) * plotH;
              const isMid =
                (chartMode === 'winprob' && tk.val === 50) ||
                (chartMode === 'margin' && tk.val === 0);
              return (
                <g key={tk.label}>
                  <line
                    x1={padL}
                    x2={svgW - padR}
                    y1={y}
                    y2={y}
                    stroke={isMid ? 'rgba(148,163,184,0.42)' : 'rgba(148,163,184,0.14)'}
                    strokeDasharray={isMid ? '4 4' : undefined}
                    strokeWidth={isMid ? 1.25 : 1}
                  />
                  <text
                    x={padL - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    className="fill-slate-400 text-[10px] font-mono"
                  >
                    {tk.label}
                  </text>
                </g>
              );
            })}

            {/* Quarter Dividers & X-Axis Labels */}
            {timeline.quarterBoundaries
              .filter(
                (qb) =>
                  qb.endSec >= periodRange.startSec &&
                  qb.startSec <= periodRange.endSec
              )
              .map((qb) => {
                const startX = Math.max(padL, xOfSec(qb.startSec));
                const endX = Math.min(svgW - padR, xOfSec(qb.endSec));
                const centerX = (startX + endX) / 2;
                return (
                  <g key={`qb-${qb.period}`}>
                    {qb.startSec > periodRange.startSec && (
                      <line
                        x1={startX}
                        x2={startX}
                        y1={padT}
                        y2={padT + plotH}
                        stroke="rgba(148,163,184,0.22)"
                        strokeDasharray="3 3"
                      />
                    )}
                    <text
                      x={centerX}
                      y={svgH - 8}
                      textAnchor="middle"
                      className="fill-slate-400 text-[10.5px] font-mono font-semibold"
                    >
                      {qb.label} ({qb.awayQuarterPts}-{qb.homeQuarterPts})
                    </text>
                  </g>
                );
              })}

            {/* Selected Run Shaded Highlight Window */}
            {selectedRun &&
              selectedRun.endSec >= periodRange.startSec &&
              selectedRun.startSec <= periodRange.endSec && (
                <rect
                  x={Math.max(padL, xOfSec(selectedRun.startSec))}
                  y={padT}
                  width={Math.max(
                    4,
                    Math.min(svgW - padR, xOfSec(selectedRun.endSec)) -
                      Math.max(padL, xOfSec(selectedRun.startSec))
                  )}
                  height={plotH}
                  fill={
                    selectedRun.isHomeTeam
                      ? matchupColors.homeColor
                      : matchupColors.awayColor
                  }
                  fillOpacity={0.18}
                  stroke={
                    selectedRun.isHomeTeam
                      ? matchupColors.homeColor
                      : matchupColors.awayColor
                  }
                  strokeOpacity={0.65}
                  strokeWidth={1.25}
                  rx={3}
                />
              )}

            {/* Split Area Fills: Home above midline, Away below midline */}
            {homeAreaPath && (
              <path
                d={homeAreaPath}
                fill={matchupColors.homeColor}
                fillOpacity={0.22}
                clipPath="url(#timeline-clip-home)"
              />
            )}
            {awayAreaPath && (
              <path
                d={awayAreaPath}
                fill={matchupColors.awayColor}
                fillOpacity={0.22}
                clipPath="url(#timeline-clip-away)"
              />
            )}

            {/* Main Curve */}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke="#F8FAFC"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}

            {/* Interactive Hover Crosshair & Active Dot */}
            {activePoint && (
              <g>
                <line
                  x1={xOfSec(activePoint.elapsedSec)}
                  x2={xOfSec(activePoint.elapsedSec)}
                  y1={padT}
                  y2={padT + plotH}
                  stroke="rgba(245,158,11,0.55)"
                  strokeWidth={1}
                  strokeDasharray="2 2"
                />
                <circle
                  cx={xOfSec(activePoint.elapsedSec)}
                  cy={yOfPoint(activePoint)}
                  r={5}
                  fill="#F59E0B"
                  stroke="#0B1120"
                  strokeWidth={2}
                />
              </g>
            )}
          </svg>
        </div>
      </section>

      {/* Decisive Scoring Runs (Clickable Film Room Slices) */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-orange-400 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-100">
              Parciales Decisivos del Partido
            </h3>
          </div>
          <span className="text-xs text-slate-400">
            Pulsa un parcial para resaltar su tramo y revisar los tiros
          </span>
        </div>

        {timeline.runs.length === 0 ? (
          <p className="text-xs text-slate-400 py-3">
            No se detectaron rachas de ≥8 puntos de diferencia neta en ventanas cortas; el encuentro mantuvo un intercambio constante.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {timeline.runs.map((run) => {
              const isSelected = selectedRunId === run.id;
              return (
                <button
                  key={run.id}
                  type="button"
                  onClick={() =>
                    setSelectedRunId((prev) => (prev === run.id ? null : run.id))
                  }
                  className={`p-3 rounded-lg border text-left transition-colors space-y-1.5 ${
                    isSelected
                      ? 'bg-[#182338] border-orange-400/70'
                      : 'bg-[#0B1120] border-[#1E293B] hover:border-slate-500/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-xs text-slate-100">
                      <TeamLogo abbr={run.teamAbbr} size="xs" />
                      <span>
                        Parcial {run.teamPoints}-{run.opponentPoints} {run.teamAbbr}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-xs font-bold text-emerald-400">
                      +{run.netSwing}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-400">
                    {run.startPeriodLabel} {run.startClock} → {run.endPeriodLabel}{' '}
                    {run.endClock} · {formatDurationCompact(run.durationSec)}
                  </div>
                  <div className="text-[11px] text-slate-300 flex flex-wrap items-center justify-between gap-1 pt-0.5">
                    <span className="truncate">
                      {run.topScorerName
                        ? `Líder: ${run.topScorerName} (${run.topScorerPts} pts)`
                        : run.scoreAfter}
                    </span>
                    {run.wpSwingPct >= 2 && (
                      <span className="font-mono tabular-nums text-sky-300 shrink-0">
                        ΔWP {run.wpSwingPct.toFixed(0)}%
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Drill-Down Inspector for Selected Scoring Run */}
        {selectedRun && (
          <div className="mt-3 pt-3.5 border-t border-[#1E293B] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-slate-200">
                <strong className="text-orange-400">
                  Zoom táctico · {selectedRun.teamAbbr} {selectedRun.teamPoints}-
                  {selectedRun.opponentPoints}
                </strong>{' '}
                <span className="text-slate-400 font-mono tabular-nums">
                  ({selectedRun.scoreBefore} → {selectedRun.scoreAfter})
                </span>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-300">
                TC {selectedRun.fgm}/{selectedRun.fga} · 3P {selectedRun.fg3m} · ΔWP{' '}
                {selectedRun.wpSwingPct.toFixed(1)}%
              </div>
            </div>

            {selectedRun.shots.length > 0 ? (
              <div className="max-h-56 overflow-y-auto divide-y divide-[#1E293B] rounded-lg border border-[#1E293B] bg-[#0B1120]">
                {selectedRun.shots.map((shot, idx) => {
                  const zoneLabel =
                    SHOT_ZONE_META[shot.zoneId]?.shortLabelEs || 'Tiro';
                  return (
                    <div
                      key={`${shot.period}-${shot.clock}-${idx}`}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono tabular-nums text-[11px] text-slate-400 w-16 shrink-0">
                          {shot.period <= 4 ? `${shot.period}Q` : 'PR'} {shot.clock}
                        </span>
                        <TeamLogo abbr={shot.teamAbbr} size="xs" />
                        <button
                          type="button"
                          onClick={() => {
                            if (shot.playerId) {
                              onClose();
                              onInspectEntity('player', shot.playerId);
                            }
                          }}
                          className="font-medium text-slate-100 hover:text-orange-300 truncate text-left"
                        >
                          {shot.playerName}
                        </button>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums text-[11px]">
                        <span className="text-slate-400 hidden sm:inline">
                          {zoneLabel}
                          {shot.distanceFt !== null ? ` · ${shot.distanceFt} ft` : ''}
                        </span>
                        <span
                          className={
                            shot.made
                              ? 'text-emerald-400 font-semibold'
                              : 'text-slate-500'
                          }
                        >
                          {shot.made ? `+${shot.ptsValue}` : 'Fallo'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                Parcial reconstruido a partir de marcadores por cuarto.
              </p>
            )}
          </div>
        )}
      </section>

      {/* Turning Points (Biggest Win Probability Swings) */}
      {timeline.turningPoints.length > 0 && (
        <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-amber-400 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-100">
              Jugadas de Mayor Impacto en Probabilidad de Victoria
            </h3>
          </div>
          <div className="divide-y divide-[#1E293B]">
            {timeline.turningPoints.map((tp) => (
              <div
                key={`tp-${tp.index}`}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono tabular-nums text-[11px] text-amber-400 font-semibold w-16 shrink-0">
                    {tp.periodLabel} {tp.clock}
                  </span>
                  {tp.teamAbbr && <TeamLogo abbr={tp.teamAbbr} size="xs" />}
                  <button
                    type="button"
                    onClick={() => {
                      if (tp.playerId) {
                        onClose();
                        onInspectEntity('player', tp.playerId);
                      }
                    }}
                    className="text-slate-200 hover:text-orange-300 truncate text-left"
                  >
                    {tp.description}
                  </button>
                </div>
                <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] shrink-0">
                  <span className="text-slate-400">{tp.scoreLabel}</span>
                  <span className="text-sky-300 font-semibold inline-flex items-center gap-1">
                    <TrendingUp className="w-3 h-3" />+{tp.wpSwingPct.toFixed(1)}% WP
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
