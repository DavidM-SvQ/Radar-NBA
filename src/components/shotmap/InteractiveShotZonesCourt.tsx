import { useState } from 'react';
import { useColorMode } from '../../context/ColorModeContext';
import type {
  GameShotPoint,
  ShotZoneAggregate,
  ShotZoneId,
} from '../../types/nba';
import {
  SHOT_ZONE_META,
  getShotZoneHeatPalette,
  projectHalfCourtFeetToSvg,
} from '../../utils/shotZonesMapEngine';

export interface ZoneLeaderOverlayItem {
  primaryLabel: string;
  secondaryLabel: string;
  fgPct: number;
  fga: number;
}

interface InteractiveShotZonesCourtProps {
  zones: Record<ShotZoneId, ShotZoneAggregate>;
  shots?: GameShotPoint[];
  showShots?: boolean;
  selectedZoneId?: ShotZoneId | null;
  onSelectZone?: (zoneId: ShotZoneId | null) => void;
  overlayMode?: 'stats' | 'leaders';
  leaderOverlays?: Partial<Record<ShotZoneId, ZoneLeaderOverlayItem>>;
  title?: string;
  subtitle?: string;
  compact?: boolean;
  svgContainerId?: string;
  maxWidthClass?: string;
}

interface ZoneSvgShape {
  id: ShotZoneId;
  pathD: string;
  fillRule?: 'evenodd' | 'nonzero';
  labelX: number;
  labelY: number;
  compactCorner?: boolean;
}

const ZONE_SVG_SHAPES: ZoneSvgShape[] = [
  {
    id: 'aboveBreak3',
    pathD:
      'M 10,95.19 L 28,95.19 A 142.5,142.5 0 0,0 292,95.19 L 310,95.19 L 310,292 L 10,292 Z',
    labelX: 160,
    labelY: 224,
  },
  {
    id: 'leftCorner3',
    pathD: 'M 10,10 H 28 V 95.19 H 10 Z',
    labelX: 19,
    labelY: 53,
    compactCorner: true,
  },
  {
    id: 'rightCorner3',
    pathD: 'M 292,10 H 310 V 95.19 H 292 Z',
    labelX: 301,
    labelY: 53,
    compactCorner: true,
  },
  {
    id: 'midRange',
    pathD:
      'M 28,10 H 292 V 95.19 A 142.5,142.5 0 0,1 28,95.19 Z M 112,10 H 208 V 124 H 112 Z',
    fillRule: 'evenodd',
    labelX: 160,
    labelY: 152,
  },
  {
    id: 'paintNonRa',
    pathD:
      'M 112,10 H 208 V 124 H 112 Z M 136,34 H 184 V 41.5 A 24,24 0 0,1 136,41.5 Z',
    fillRule: 'evenodd',
    labelX: 160,
    labelY: 96,
  },
  {
    id: 'restrictedArea',
    pathD: 'M 136,34 H 184 V 41.5 A 24,24 0 0,1 136,41.5 Z',
    labelX: 160,
    labelY: 54,
  },
];

function formatPeriodEs(period: number): string {
  if (period <= 4) return `${period}ºC`;
  const ot = period - 4;
  return ot === 1 ? 'PR' : `${ot}PR`;
}

export function InteractiveShotZonesCourt({
  zones,
  shots = [],
  showShots = false,
  selectedZoneId = null,
  onSelectZone,
  overlayMode = 'stats',
  leaderOverlays,
  title,
  subtitle,
  compact = false,
  svgContainerId,
  maxWidthClass = 'max-w-[390px]',
}: InteractiveShotZonesCourtProps) {
  const { isLight } = useColorMode();
  const [hoveredZone, setHoveredZone] = useState<ShotZoneId | null>(null);
  const [activeShot, setActiveShot] = useState<GameShotPoint | null>(null);

  const courtBg = isLight ? '#f7f4ec' : '#0b1220';
  const courtLine = isLight ? '#64748b' : '#475569';
  const hoopStroke = isLight ? '#c2410c' : '#fb923c';
  const labelPlateBg = isLight ? 'rgba(255, 253, 248, 0.88)' : 'rgba(15, 23, 42, 0.84)';
  const labelPlateStroke = isLight ? 'rgba(148, 163, 184, 0.45)' : 'rgba(71, 85, 105, 0.55)';
  const selectedStroke = isLight ? '#c2410c' : '#f97316';

  const visibleShots = showShots
    ? selectedZoneId
      ? shots.filter((s) => s.zoneId === selectedZoneId)
      : shots
    : [];

  return (
    <div className="flex flex-col">
      {(title || subtitle) && (
        <div className="mb-2 flex items-baseline justify-between gap-2">
          {title && (
            <h4 className="text-xs font-bold tracking-tight text-slate-100">
              {title}
            </h4>
          )}
          {subtitle && (
            <span className="text-[11px] font-mono tabular-nums text-slate-400">
              {subtitle}
            </span>
          )}
        </div>
      )}

      <div
        id={svgContainerId}
        className={`relative mx-auto w-full ${maxWidthClass} select-none`}
      >
        <svg
          viewBox="0 0 320 302"
          className="w-full h-auto block rounded-xl border border-slate-800/80"
          role="img"
          aria-label={title || 'Mapa de disparos NBA por las 6 zonas oficiales'}
        >
          {/* Base court surface */}
          <rect x="0" y="0" width="320" height="302" rx="12" fill={courtBg} />

          {/* 6 Interactive Official Shot Zones */}
          {ZONE_SVG_SHAPES.map((shape) => {
            const z = zones[shape.id];
            const leader = overlayMode === 'leaders' ? leaderOverlays?.[shape.id] : undefined;
            const heatFgPct = leader ? leader.fgPct : z.fgPct;
            const heatFga = leader ? leader.fga : z.fga;
            const palette = getShotZoneHeatPalette(shape.id, heatFgPct, heatFga, isLight);
            const isSelected = selectedZoneId === shape.id;
            const isHovered = hoveredZone === shape.id;
            const isDimmed = Boolean(selectedZoneId && !isSelected);

            return (
              <path
                key={shape.id}
                d={shape.pathD}
                fillRule={shape.fillRule || 'nonzero'}
                fill={palette.fill}
                fillOpacity={isDimmed ? 0.35 : isHovered || isSelected ? 0.96 : 0.82}
                stroke={isSelected ? selectedStroke : isHovered ? palette.stroke : courtLine}
                strokeWidth={isSelected ? 2.2 : isHovered ? 1.5 : 0.8}
                className={onSelectZone ? 'cursor-pointer transition-opacity duration-150' : ''}
                onMouseEnter={() => setHoveredZone(shape.id)}
                onMouseLeave={() => setHoveredZone((prev) => (prev === shape.id ? null : prev))}
                onClick={() => {
                  if (!onSelectZone) return;
                  onSelectZone(isSelected ? null : shape.id);
                }}
              >
                <title>
                  {`${SHOT_ZONE_META[shape.id].labelEs}: ${z.fgm}/${z.fga} (${z.fgPct.toFixed(1)}%) · ${z.pts} pts`}
                </title>
              </path>
            );
          })}

          {/* Official NBA Court Lines (half-court 50x47 ft at 6px/ft) */}
          <g fill="none" stroke={courtLine} strokeWidth="1.25" pointerEvents="none">
            {/* Outer court rectangle */}
            <rect x="10" y="10" width="300" height="282" />
            {/* Paint / Key (16ft x 19ft) */}
            <rect x="112" y="10" width="96" height="114" />
            {/* Free throw circle (r=6ft = 36px) */}
            <path d="M 124,124 A 36,36 0 0,0 196,124" />
            <path d="M 124,124 A 36,36 0 0,1 196,124" strokeDasharray="4 4" strokeOpacity="0.65" />
            {/* Restricted area arc (r=4ft = 24px around hoop 160,41.5) */}
            <path d="M 136,41.5 A 24,24 0 0,0 184,41.5" />
            {/* 3PT corners + arc */}
            <line x1="28" y1="10" x2="28" y2="95.19" />
            <line x1="292" y1="10" x2="292" y2="95.19" />
            <path d="M 28,95.19 A 142.5,142.5 0 0,0 292,95.19" />
            {/* Center court half-circle at bottom */}
            <path d="M 124,292 A 36,36 0 0,1 196,292" />
            {/* Backboard */}
            <line x1="142" y1="34" x2="178" y2="34" strokeWidth="2.2" />
          </g>

          {/* Rim / Hoop */}
          <circle
            cx="160"
            cy="41.5"
            r="4.5"
            fill="none"
            stroke={hoopStroke}
            strokeWidth="2"
            pointerEvents="none"
          />

          {/* Optional Individual Shots Layer (OFF by default — user toggles on) */}
          {showShots && visibleShots.length > 0 && (
            <g>
              {visibleShots.map((shot, idx) => {
                const { svgX, svgY } = projectHalfCourtFeetToSvg(shot.xFt, shot.yFt);
                const isFocused = activeShot === shot;
                if (shot.made) {
                  return (
                    <circle
                      key={`m-${idx}-${shot.period}-${shot.clock}`}
                      cx={svgX}
                      cy={svgY}
                      r={isFocused ? 5.2 : 3.6}
                      fill={isLight ? '#059669' : '#34d399'}
                      fillOpacity={isFocused ? 1 : 0.88}
                      stroke={isLight ? '#ffffff' : '#0b1220'}
                      strokeWidth={isFocused ? 1.8 : 1.1}
                      className="cursor-pointer transition-all duration-100"
                      onMouseEnter={() => setActiveShot(shot)}
                      onMouseLeave={() => setActiveShot((prev) => (prev === shot ? null : prev))}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveShot((prev) => (prev === shot ? null : shot));
                      }}
                    >
                      <title>{`${shot.playerName} (${shot.teamAbbr}) · Anotado · ${shot.shotTypeEs} · ${formatPeriodEs(shot.period)} ${shot.clock}`}</title>
                    </circle>
                  );
                }
                const s = isFocused ? 4.0 : 2.9;
                return (
                  <g
                    key={`x-${idx}-${shot.period}-${shot.clock}`}
                    className="cursor-pointer"
                    onMouseEnter={() => setActiveShot(shot)}
                    onMouseLeave={() => setActiveShot((prev) => (prev === shot ? null : prev))}
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveShot((prev) => (prev === shot ? null : shot));
                    }}
                  >
                    <circle cx={svgX} cy={svgY} r={5.5} fill="transparent" />
                    <line
                      x1={svgX - s}
                      y1={svgY - s}
                      x2={svgX + s}
                      y2={svgY + s}
                      stroke={isLight ? '#be123c' : '#fb7185'}
                      strokeWidth={isFocused ? 2.1 : 1.45}
                      strokeLinecap="round"
                      strokeOpacity={isFocused ? 1 : 0.85}
                    />
                    <line
                      x1={svgX + s}
                      y1={svgY - s}
                      x2={svgX - s}
                      y2={svgY + s}
                      stroke={isLight ? '#be123c' : '#fb7185'}
                      strokeWidth={isFocused ? 2.1 : 1.45}
                      strokeLinecap="round"
                      strokeOpacity={isFocused ? 1 : 0.85}
                    />
                    <title>{`${shot.playerName} (${shot.teamAbbr}) · Fallado · ${shot.shotTypeEs} · ${formatPeriodEs(shot.period)} ${shot.clock}`}</title>
                  </g>
                );
              })}
            </g>
          )}

          {/* Zone Labels (%TC + FGM/FGA or Night Leader Overlay) */}
          {ZONE_SVG_SHAPES.map((shape) => {
            const z = zones[shape.id];
            const leader = overlayMode === 'leaders' ? leaderOverlays?.[shape.id] : undefined;
            const primaryText = leader
              ? leader.primaryLabel
              : z.fga > 0
              ? `${z.fgPct.toFixed(1)}%`
              : '—';
            const secondaryText = leader
              ? leader.secondaryLabel
              : z.fga > 0
              ? `${z.fgm}/${z.fga}`
              : '0/0';

            // Keep labels unobtrusive when individual dots are visible
            const plateOpacity = showShots ? 0.78 : 0.96;

            if (shape.compactCorner) {
              const boxX = shape.id === 'leftCorner3' ? 12 : 254;
              const boxW = 54;
              const boxY = 38;
              const boxH = 29;
              const cx = boxX + boxW / 2;
              return (
                <g key={`lbl-${shape.id}`} pointerEvents="none" opacity={plateOpacity}>
                  <rect
                    x={boxX}
                    y={boxY}
                    width={boxW}
                    height={boxH}
                    rx="5"
                    fill={labelPlateBg}
                    stroke={labelPlateStroke}
                    strokeWidth="0.7"
                  />
                  <text
                    x={cx}
                    y={boxY + 12.5}
                    textAnchor="middle"
                    fontSize={compact ? '9.5' : '10'}
                    fontWeight="700"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    fill={isLight ? '#0f172a' : '#f8fafc'}
                  >
                    {primaryText}
                  </text>
                  <text
                    x={cx}
                    y={boxY + 23.5}
                    textAnchor="middle"
                    fontSize="8.5"
                    fontWeight="600"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    fill={isLight ? '#475569' : '#cbd5e1'}
                  >
                    {secondaryText}
                  </text>
                </g>
              );
            }

            const boxW = overlayMode === 'leaders' ? 76 : 64;
            const boxH = compact ? 28 : 31;
            const bx = shape.labelX - boxW / 2;
            const by = shape.labelY - boxH / 2;

            return (
              <g key={`lbl-${shape.id}`} pointerEvents="none" opacity={plateOpacity}>
                <rect
                  x={bx}
                  y={by}
                  width={boxW}
                  height={boxH}
                  rx="6"
                  fill={labelPlateBg}
                  stroke={labelPlateStroke}
                  strokeWidth="0.75"
                />
                <text
                  x={shape.labelX}
                  y={by + (compact ? 12.5 : 13.5)}
                  textAnchor="middle"
                  fontSize={compact ? '10' : '11'}
                  fontWeight="700"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  fill={isLight ? '#0f172a' : '#f8fafc'}
                >
                  {primaryText}
                </text>
                <text
                  x={shape.labelX}
                  y={by + (compact ? 23 : 25.5)}
                  textAnchor="middle"
                  fontSize="8.5"
                  fontWeight="600"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  fill={isLight ? '#475569' : '#cbd5e1'}
                >
                  {secondaryText}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Interactive Shot Detail Strip when individual shots are enabled */}
        {showShots && !compact && (
          <div className="mt-2 min-h-[34px] rounded-lg border border-slate-800/80 bg-slate-900/60 px-3 py-1.5 text-[11px] flex items-center justify-between gap-2">
            {activeShot ? (
              <>
                <div className="min-w-0 truncate text-slate-200">
                  <span className="font-bold">{activeShot.playerName}</span>
                  <span className="mx-1.5 text-slate-500">·</span>
                  <span className="font-mono text-slate-300">{activeShot.teamAbbr}</span>
                  <span className="mx-1.5 text-slate-500">·</span>
                  <span className="text-slate-300">{activeShot.shotTypeEs}</span>
                  {activeShot.distanceFt !== null && (
                    <span className="ml-1 font-mono text-slate-400">
                      ({activeShot.distanceFt.toFixed(0)} ft)
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 whitespace-nowrap shrink-0 font-mono tabular-nums">
                  <span className="text-slate-400">
                    {formatPeriodEs(activeShot.period)} {activeShot.clock}
                  </span>
                  <span
                    className={
                      activeShot.made
                        ? 'font-bold text-emerald-400'
                        : 'font-bold text-rose-400'
                    }
                  >
                    {activeShot.made ? `+${activeShot.ptsValue}` : 'FALLO'}
                  </span>
                </div>
              </>
            ) : (
              <div className="flex w-full items-center justify-between gap-2 text-slate-400">
                <span>Pasa o toca cualquier lanzamiento para ver el detalle.</span>
                <span className="flex items-center gap-2.5 whitespace-nowrap shrink-0 font-mono text-[10px]">
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <span className="inline-block h-2 w-2 rounded-full bg-emerald-400" />
                    Anotado
                  </span>
                  <span className="inline-flex items-center gap-1 text-rose-400">
                    × Fallado
                  </span>
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Heat scale footer legend */}
      {!compact && (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-xs bg-blue-500/70" />
            Fría (&lt; media NBA)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-xs bg-slate-500/60" />
            En media
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-xs bg-amber-500/70" />
            Caliente
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-xs bg-orange-500/85" />
            Élite (&ge; +8% vs media)
          </span>
        </div>
      )}
    </div>
  );
}
