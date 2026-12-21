import { useMemo, useState } from 'react';
import { Crosshair } from 'lucide-react';
import {
  SOS_QUADRANT_META,
  type ScheduleSosFatigueReport,
  type SosHorizonKey,
  type TeamScheduleSosProfile,
} from '../../utils/scheduleSosFatigueEngine';
import { getTeamLogoUrls } from '../../utils/teamLogos';
import { buildSvgChartSnapshotBlob } from '../../utils/exportImageCard';
import { ExportImageButton } from '../ExportImageButton';

interface SosQuadrantRadarChartProps {
  report: ScheduleSosFatigueReport;
  filteredAbbrSet: Set<string>;
  horizon: SosHorizonKey;
  selectedTeamAbbr: string | null;
  onSelectTeam: (abbr: string | null) => void;
  onInspectTeam: (teamId: string) => void;
}

const HORIZON_AXIS_LABELS: Record<SosHorizonKey, string> = {
  rest: 'SOS Resto de temporada (0–100)',
  '30d': 'SOS Próximos 30 días (0–100)',
  '14d': 'SOS Próximos 14 días (0–100)',
};

const HORIZON_SHORT_LABELS: Record<SosHorizonKey, string> = {
  rest: 'Resto de temporada',
  '30d': 'Próximos 30 días',
  '14d': 'Próximos 14 días',
};

function getFutureSosForHorizon(
  team: TeamScheduleSosProfile,
  horizon: SosHorizonKey
) {
  if (horizon === '14d') return team.futureSos14d;
  if (horizon === '30d') return team.futureSos30d;
  return team.futureSosRest;
}

function getDeltaSosForHorizon(
  team: TeamScheduleSosProfile,
  horizon: SosHorizonKey
): number {
  if (horizon === '14d') return team.deltaSos14d;
  if (horizon === '30d') return team.deltaSos30d;
  return team.deltaSosRest;
}

function getLeagueFutureAvgForHorizon(
  report: ScheduleSosFatigueReport,
  horizon: SosHorizonKey
): number {
  if (horizon === '14d') return report.leagueAverages.futureSos14d;
  if (horizon === '30d') return report.leagueAverages.futureSos30d;
  return report.leagueAverages.futureSosRest;
}

export function SosQuadrantRadarChart({
  report,
  filteredAbbrSet,
  horizon,
  selectedTeamAbbr,
  onSelectTeam,
  onInspectTeam,
}: SosQuadrantRadarChartProps) {
  const [hoveredAbbr, setHoveredAbbr] = useState<string | null>(null);

  const avgX = report.leagueAverages.pastSos;
  const avgY = getLeagueFutureAvgForHorizon(report, horizon);

  const chartData = useMemo(() => {
    const W = 920;
    const H = 470;
    const padL = 62;
    const padR = 32;
    const padT = 32;
    const padB = 52;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const rawPoints = report.teams.map((t) => {
      const future = getFutureSosForHorizon(t, horizon);
      const xVal = t.pastSos.gamesCount > 0 ? t.pastSos.hybridSos : avgX;
      const yVal = future.gamesCount > 0 ? future.hybridSos : avgY;
      return {
        team: t,
        future,
        xVal,
        yVal,
        delta: getDeltaSosForHorizon(t, horizon),
        hasFuture: future.gamesCount > 0,
      };
    });

    const xVals = rawPoints.map((p) => p.xVal);
    const yVals = rawPoints.map((p) => p.yVal);

    const rawMinX = Math.min(avgX - 4, ...xVals);
    const rawMaxX = Math.max(avgX + 4, ...xVals);
    const rawMinY = Math.min(avgY - 4, ...yVals);
    const rawMaxY = Math.max(avgY + 4, ...yVals);

    const spanX = Math.max(8, rawMaxX - rawMinX);
    const spanY = Math.max(8, rawMaxY - rawMinY);
    const minX = Math.floor((rawMinX - spanX * 0.12) * 2) / 2;
    const maxX = Math.ceil((rawMaxX + spanX * 0.12) * 2) / 2;
    const minY = Math.floor((rawMinY - spanY * 0.12) * 2) / 2;
    const maxY = Math.ceil((rawMaxY + spanY * 0.12) * 2) / 2;

    const scaleX = (v: number) =>
      padL + ((v - minX) / Math.max(1, maxX - minX)) * plotW;
    const scaleY = (v: number) =>
      padT + plotH - ((v - minY) / Math.max(1, maxY - minY)) * plotH;

    // Subtle deterministic collision separation so team logos remain legible
    const placed = rawPoints.map((p) => ({
      ...p,
      cx: scaleX(p.xVal),
      cy: scaleY(p.yVal),
    }));

    for (let iter = 0; iter < 5; iter++) {
      for (let i = 0; i < placed.length; i++) {
        for (let j = i + 1; j < placed.length; j++) {
          const dx = placed[j].cx - placed[i].cx;
          const dy = placed[j].cy - placed[i].cy;
          const dist = Math.hypot(dx, dy);
          const minDist = 25;
          if (dist < minDist) {
            const angle = dist > 0.01 ? Math.atan2(dy, dx) : (i + j) * 0.9;
            const push = (minDist - dist) * 0.35;
            placed[i].cx = Math.max(padL + 14, Math.min(padL + plotW - 14, placed[i].cx - Math.cos(angle) * push));
            placed[i].cy = Math.max(padT + 14, Math.min(padT + plotH - 14, placed[i].cy - Math.sin(angle) * push));
            placed[j].cx = Math.max(padL + 14, Math.min(padL + plotW - 14, placed[j].cx + Math.cos(angle) * push));
            placed[j].cy = Math.max(padT + 14, Math.min(padT + plotH - 14, placed[j].cy + Math.sin(angle) * push));
          }
        }
      }
    }

    const xTicks = Array.from({ length: 5 }, (_, idx) => {
      const val = minX + ((maxX - minX) * idx) / 4;
      return { val: Math.round(val * 10) / 10, px: scaleX(val) };
    });
    const yTicks = Array.from({ length: 5 }, (_, idx) => {
      const val = minY + ((maxY - minY) * idx) / 4;
      return { val: Math.round(val * 10) / 10, py: scaleY(val) };
    });

    return {
      W,
      H,
      padL,
      padR,
      padT,
      padB,
      plotW,
      plotH,
      avgPx: scaleX(avgX),
      avgPy: scaleY(avgY),
      xTicks,
      yTicks,
      points: placed,
    };
  }, [report.teams, horizon, avgX, avgY]);

  const activePoint = useMemo(() => {
    const targetAbbr = hoveredAbbr || selectedTeamAbbr;
    if (!targetAbbr) return null;
    return chartData.points.find((p) => p.team.abbr === targetAbbr) ?? null;
  }, [chartData.points, hoveredAbbr, selectedTeamAbbr]);

  const quadrantCounts = useMemo(() => {
    const counts = {
      sustained_grind: 0,
      wall_ahead: 0,
      relief_ahead: 0,
      favorable_run: 0,
    };
    for (const t of report.teams) {
      if (!filteredAbbrSet.has(t.abbr)) continue;
      counts[t.quadrantByHorizon[horizon]] += 1;
    }
    return counts;
  }, [report.teams, filteredAbbrSet, horizon]);

  const handleExportRadar = async () => {
    const hardest = [...report.teams]
      .filter((t) => getFutureSosForHorizon(t, horizon).gamesCount > 0)
      .sort(
        (a, b) =>
          getFutureSosForHorizon(b, horizon).hybridSos -
          getFutureSosForHorizon(a, horizon).hybridSos
      )[0];
    const easiest = [...report.teams]
      .filter((t) => getFutureSosForHorizon(t, horizon).gamesCount > 0)
      .sort(
        (a, b) =>
          getFutureSosForHorizon(a, horizon).hybridSos -
          getFutureSosForHorizon(b, horizon).hybridSos
      )[0];

    const verdict =
      hardest && easiest
        ? `${hardest.abbr} afronta el calendario más duro (${getFutureSosForHorizon(hardest, horizon).hybridSos.toFixed(1)}) y ${easiest.abbr} el más favorable (${getFutureSosForHorizon(easiest, horizon).hybridSos.toFixed(1)}) en ${HORIZON_SHORT_LABELS[horizon].toLowerCase()}.`
        : `Comparativa SOS Pasado frente a ${HORIZON_SHORT_LABELS[horizon]} para las 30 franquicias NBA.`;

    return buildSvgChartSnapshotBlob({
      containerId: 'sos-quadrant-radar-container',
      filename: `radarnba-radar-sos-${horizon}-${report.referenceDateIso}`,
      categoryTag: 'CLASIFICACIÓN · SOS HÍBRIDO',
      title: `Radar 4 Cuadrantes · SOS Pasado vs ${HORIZON_SHORT_LABELS[horizon]}`,
      subtitle: `Modelo Híbrido: 45% %V rivales + 40% NetRtg + 15% Casa/Fuera · Temporada ${report.seasonLabel}`,
      kpis: [
        {
          label: 'Media SOS Pasado',
          value: avgX.toFixed(1),
          tone: 'neutral',
        },
        {
          label: `Media ${HORIZON_SHORT_LABELS[horizon]}`,
          value: avgY.toFixed(1),
          tone: 'accent',
        },
        {
          label: 'Más duro',
          value: hardest
            ? `${hardest.abbr} (${getFutureSosForHorizon(hardest, horizon).hybridSos.toFixed(1)})`
            : '—',
          tone: 'negative',
        },
        {
          label: 'Más favorable',
          value: easiest
            ? `${easiest.abbr} (${getFutureSosForHorizon(easiest, horizon).hybridSos.toFixed(1)})`
            : '—',
          tone: 'positive',
        },
      ],
      editorialVerdict: verdict,
      editorialVerdictTone: 'accent',
    });
  };

  return (
    <section className="bg-white dark:bg-[#131C2E] border border-[#D5E0EC] dark:border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Crosshair className="w-4 h-4 text-orange-500 dark:text-orange-400 shrink-0" />
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              Radar de 4 Cuadrantes · SOS Pasado vs {HORIZON_SHORT_LABELS[horizon]}
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Arriba a la izquierda: equipos a los que les llega el muro. Abajo a la derecha: equipos que ya superaron lo peor. Haz clic en cualquier escudo para resaltar su calendario.
          </p>
        </div>

        <ExportImageButton
          onBuildImage={handleExportRadar}
          label="Exportar radar"
          title="Exportar el Radar de 4 Cuadrantes SOS en PNG (tema dual)"
        />
      </div>

      {/* Quadrant Summary Metadata Line (Zero Pills) */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
        <span>
          <strong className="text-amber-700 dark:text-amber-300 font-semibold">
            Llega el muro:
          </strong>{' '}
          <span className="font-mono tabular-nums">{quadrantCounts.wall_ahead}</span>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          <strong className="text-rose-700 dark:text-rose-300 font-semibold">
            Cuesta continua:
          </strong>{' '}
          <span className="font-mono tabular-nums">{quadrantCounts.sustained_grind}</span>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          <strong className="text-emerald-700 dark:text-emerald-300 font-semibold">
            Alivio inminente:
          </strong>{' '}
          <span className="font-mono tabular-nums">{quadrantCounts.relief_ahead}</span>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          <strong className="text-sky-700 dark:text-sky-300 font-semibold">
            Travesía favorable:
          </strong>{' '}
          <span className="font-mono tabular-nums">{quadrantCounts.favorable_run}</span>
        </span>
      </div>

      {/* Interactive SVG Container */}
      <div
        id="sos-quadrant-radar-container"
        className="w-full rounded-lg border border-[#D5E0EC] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] p-2 sm:p-3 overflow-x-auto"
      >
        <svg
          viewBox={`0 0 ${chartData.W} ${chartData.H}`}
          className="w-full min-w-[600px] h-auto select-none"
          role="img"
          aria-label={`Radar de 4 cuadrantes SOS Pasado frente a ${HORIZON_SHORT_LABELS[horizon]}`}
        >
          {/* 4 Quadrant Soft Washes */}
          {/* Top-Left: Wall Ahead (Amber) */}
          <rect
            x={chartData.padL}
            y={chartData.padT}
            width={Math.max(0, chartData.avgPx - chartData.padL)}
            height={Math.max(0, chartData.avgPy - chartData.padT)}
            fill="rgba(217, 119, 6, 0.08)"
          />
          {/* Top-Right: Sustained Grind (Crimson) */}
          <rect
            x={chartData.avgPx}
            y={chartData.padT}
            width={Math.max(0, chartData.padL + chartData.plotW - chartData.avgPx)}
            height={Math.max(0, chartData.avgPy - chartData.padT)}
            fill="rgba(220, 38, 38, 0.08)"
          />
          {/* Bottom-Left: Favorable Run (Sky) */}
          <rect
            x={chartData.padL}
            y={chartData.avgPy}
            width={Math.max(0, chartData.avgPx - chartData.padL)}
            height={Math.max(0, chartData.padT + chartData.plotH - chartData.avgPy)}
            fill="rgba(2, 132, 199, 0.07)"
          />
          {/* Bottom-Right: Relief Ahead (Emerald) */}
          <rect
            x={chartData.avgPx}
            y={chartData.avgPy}
            width={Math.max(0, chartData.padL + chartData.plotW - chartData.avgPx)}
            height={Math.max(0, chartData.padT + chartData.plotH - chartData.avgPy)}
            fill="rgba(22, 163, 74, 0.08)"
          />

          {/* Gridlines */}
          {chartData.xTicks.map((tk) => (
            <g key={`xt-${tk.val}`}>
              <line
                x1={tk.px}
                x2={tk.px}
                y1={chartData.padT}
                y2={chartData.padT + chartData.plotH}
                stroke="currentColor"
                className="text-slate-300/70 dark:text-slate-800"
                strokeWidth={1}
              />
              <text
                x={tk.px}
                y={chartData.padT + chartData.plotH + 18}
                textAnchor="middle"
                fontSize={11}
                fontFamily="JetBrains Mono, monospace"
                fill="currentColor"
                className="text-slate-500 dark:text-slate-400"
              >
                {tk.val.toFixed(1)}
              </text>
            </g>
          ))}

          {chartData.yTicks.map((tk) => (
            <g key={`yt-${tk.val}`}>
              <line
                x1={chartData.padL}
                x2={chartData.padL + chartData.plotW}
                y1={tk.py}
                y2={tk.py}
                stroke="currentColor"
                className="text-slate-300/70 dark:text-slate-800"
                strokeWidth={1}
              />
              <text
                x={chartData.padL - 10}
                y={tk.py + 4}
                textAnchor="end"
                fontSize={11}
                fontFamily="JetBrains Mono, monospace"
                fill="currentColor"
                className="text-slate-500 dark:text-slate-400"
              >
                {tk.val.toFixed(1)}
              </text>
            </g>
          ))}

          {/* Plot Border */}
          <rect
            x={chartData.padL}
            y={chartData.padT}
            width={chartData.plotW}
            height={chartData.plotH}
            fill="none"
            stroke="currentColor"
            className="text-slate-300 dark:text-slate-700"
            strokeWidth={1}
          />

          {/* NBA Average Dashed Crosshairs */}
          <line
            x1={chartData.avgPx}
            x2={chartData.avgPx}
            y1={chartData.padT}
            y2={chartData.padT + chartData.plotH}
            stroke="#F59E0B"
            strokeWidth={1.25}
            strokeDasharray="5 4"
            opacity={0.75}
          />
          <line
            x1={chartData.padL}
            x2={chartData.padL + chartData.plotW}
            y1={chartData.avgPy}
            y2={chartData.avgPy}
            stroke="#F59E0B"
            strokeWidth={1.25}
            strokeDasharray="5 4"
            opacity={0.75}
          />

          {/* Quadrant Corner Labels */}
          <text
            x={chartData.padL + 10}
            y={chartData.padT + 18}
            fontSize={11}
            fontWeight={700}
            fill="#D97706"
          >
            LLEGA EL MURO (Pasado fácil → Futuro duro)
          </text>
          <text
            x={chartData.padL + chartData.plotW - 10}
            y={chartData.padT + 18}
            textAnchor="end"
            fontSize={11}
            fontWeight={700}
            fill="#DC2626"
          >
            CUESTA CONTINUA (Duro → Duro)
          </text>
          <text
            x={chartData.padL + 10}
            y={chartData.padT + chartData.plotH - 10}
            fontSize={11}
            fontWeight={700}
            fill="#0284C7"
          >
            TRAVESÍA FAVORABLE (Fácil → Fácil)
          </text>
          <text
            x={chartData.padL + chartData.plotW - 10}
            y={chartData.padT + chartData.plotH - 10}
            textAnchor="end"
            fontSize={11}
            fontWeight={700}
            fill="#16A34A"
          >
            ALIVIO INMINENTE (Pasado duro → Futuro fácil)
          </text>

          {/* Axis Titles */}
          <text
            x={chartData.padL + chartData.plotW / 2}
            y={chartData.H - 10}
            textAnchor="middle"
            fontSize={12}
            fontWeight={600}
            fill="currentColor"
            className="text-slate-700 dark:text-slate-300"
          >
            SOS Pasado ya disputado (0–100 · Media NBA {avgX.toFixed(1)})
          </text>
          <text
            x={18}
            y={chartData.padT + chartData.plotH / 2}
            textAnchor="middle"
            fontSize={12}
            fontWeight={600}
            fill="currentColor"
            className="text-slate-700 dark:text-slate-300"
            transform={`rotate(-90 18 ${chartData.padT + chartData.plotH / 2})`}
          >
            {HORIZON_AXIS_LABELS[horizon]}
          </text>

          {/* 30 NBA Team Nodes */}
          {chartData.points.map((pt) => {
            const isMatched = filteredAbbrSet.has(pt.team.abbr);
            const isSelected = selectedTeamAbbr === pt.team.abbr;
            const isHovered = hoveredAbbr === pt.team.abbr;
            const logoUrl = getTeamLogoUrls(pt.team.abbr).primarySvg;
            const radius = isSelected || isHovered ? 16 : 13;
            const imgSize = isSelected || isHovered ? 24 : 20;
            const opacity = isMatched ? 1 : 0.22;

            return (
              <g
                key={pt.team.abbr}
                transform={`translate(${pt.cx}, ${pt.cy})`}
                opacity={opacity}
                className="cursor-pointer transition-opacity duration-150"
                onMouseEnter={() => setHoveredAbbr(pt.team.abbr)}
                onMouseLeave={() => setHoveredAbbr((prev) => (prev === pt.team.abbr ? null : prev))}
                onClick={() =>
                  onSelectTeam(selectedTeamAbbr === pt.team.abbr ? null : pt.team.abbr)
                }
              >
                <circle
                  r={radius}
                  fill="currentColor"
                  className={
                    isSelected
                      ? 'text-orange-500/20'
                      : 'text-white/95 dark:text-[#131C2E]/95'
                  }
                  stroke={
                    isSelected
                      ? '#F97316'
                      : isHovered
                      ? '#38BDF8'
                      : 'rgba(148, 163, 184, 0.45)'
                  }
                  strokeWidth={isSelected ? 2.4 : isHovered ? 1.8 : 1}
                />
                {logoUrl ? (
                  <image
                    href={logoUrl}
                    data-team-abbr={pt.team.abbr}
                    x={-imgSize / 2}
                    y={-imgSize / 2}
                    width={imgSize}
                    height={imgSize}
                    preserveAspectRatio="xMidYMid meet"
                  />
                ) : (
                  <text
                    textAnchor="middle"
                    dy="0.35em"
                    fontSize={9}
                    fontWeight={700}
                    fill="currentColor"
                    className="text-slate-800 dark:text-slate-100"
                  >
                    {pt.team.abbr}
                  </text>
                )}
                {(isSelected || isHovered) && (
                  <text
                    y={radius + 11}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={700}
                    fontFamily="JetBrains Mono, monospace"
                    fill="currentColor"
                    className="text-slate-900 dark:text-white"
                  >
                    {pt.team.abbr}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Live Focus Detail Bar below Radar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs border-t border-[#D5E0EC] dark:border-[#1E293B]">
        {activePoint ? (
          <>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-700 dark:text-slate-300">
              <span className="font-bold text-slate-900 dark:text-white">
                {activePoint.team.name} ({activePoint.team.record})
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                SOS Pasado {activePoint.team.pastSos.hybridSos.toFixed(1)}
                {activePoint.team.pastSos.rank ? ` (#${activePoint.team.pastSos.rank})` : ''}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                SOS {HORIZON_SHORT_LABELS[horizon]}{' '}
                {activePoint.hasFuture
                  ? `${activePoint.future.hybridSos.toFixed(1)} (#${activePoint.future.rank})`
                  : '0 PJ'}
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={`font-mono tabular-nums font-semibold ${
                  activePoint.delta > 1
                    ? 'text-rose-600 dark:text-rose-400'
                    : activePoint.delta < -1
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Δ {activePoint.delta > 0 ? '+' : ''}
                {activePoint.delta.toFixed(1)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-500 dark:text-slate-400">
                {SOS_QUADRANT_META[activePoint.team.quadrantByHorizon[horizon]].label}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onInspectTeam(activePoint.team.teamId)}
              className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline whitespace-nowrap"
            >
              Ver ficha de {activePoint.team.abbr} →
            </button>
          </>
        ) : (
          <p className="text-slate-500 dark:text-slate-400">
            Pasa el ratón o haz clic en cualquier escudo para inspeccionar su posición exacta en SOS Pasado, SOS Futuro y Δ SOS.
          </p>
        )}
      </div>
    </section>
  );
}
