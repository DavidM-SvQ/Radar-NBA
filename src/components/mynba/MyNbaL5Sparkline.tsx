import type { PlayerGameLog } from '../../types/nba';

interface MyNbaL5SparklineProps {
  gamesNewestFirst: PlayerGameLog[];
  seasonPpg: number;
  accentHex?: string;
}

export function MyNbaL5Sparkline({
  gamesNewestFirst,
  seasonPpg,
  accentHex = '#F59E0B',
}: MyNbaL5SparklineProps) {
  // Display oldest -> newest (left -> right) so trend reads naturally chronologically
  const recent = gamesNewestFirst.slice(0, 5).reverse();

  if (recent.length === 0) {
    return (
      <div className="py-3 text-[11px] text-slate-500">
        Sin partidos recientes registrados en esta temporada.
      </div>
    );
  }

  const pts = recent.map((g) => Number(g.points || 0));
  const l5Avg = pts.reduce((a, b) => a + b, 0) / pts.length;
  const delta = l5Avg - seasonPpg;

  const width = 280;
  const height = 74;
  const padX = 24;
  const padTop = 18;
  const padBottom = 18;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const minVal = Math.min(...pts, seasonPpg);
  const maxVal = Math.max(...pts, seasonPpg);
  const span = Math.max(8, maxVal - minVal);
  const yMin = Math.max(0, minVal - span * 0.18);
  const yMax = maxVal + span * 0.18;

  const toX = (i: number) =>
    recent.length === 1 ? width / 2 : padX + (i / (recent.length - 1)) * plotW;
  const toY = (val: number) =>
    padTop + plotH - ((val - yMin) / Math.max(1, yMax - yMin)) * plotH;

  const avgY = toY(seasonPpg);
  const coords = recent.map((g, idx) => ({
    x: toX(idx),
    y: toY(Number(g.points || 0)),
    val: Number(g.points || 0),
    opp: `${g.isHome ? 'vs' : '@'}${g.opponentAbbr}`,
    date: g.date,
    won: g.result === 'W',
  }));

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');

  const deltaLabel =
    delta >= 1.5
      ? `▲ +${delta.toFixed(1)}`
      : delta <= -1.5
      ? `▼ ${delta.toFixed(1)}`
      : `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}`;
  const deltaClass =
    delta >= 1.5
      ? 'text-emerald-300'
      : delta <= -1.5
      ? 'text-rose-300'
      : 'text-slate-300';

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-400">
          Tendencia últimos {recent.length} PJ (PTS)
        </span>
        <span className="font-mono tabular-nums">
          <span className="text-slate-200 font-semibold">{l5Avg.toFixed(1)}</span>
          <span className="text-slate-600 mx-1">·</span>
          <span className={`font-semibold ${deltaClass}`}>{deltaLabel} vs temp.</span>
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Gráfica de puntos en los últimos ${recent.length} partidos: media ${l5Avg.toFixed(1)} frente a ${seasonPpg.toFixed(1)} de temporada`}
        className="w-full h-[74px] overflow-visible"
      >
        {/* Season average dashed baseline */}
        <line
          x1={padX - 8}
          y1={avgY}
          x2={width - padX + 8}
          y2={avgY}
          stroke="#475569"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        <text
          x={width - padX + 8}
          y={avgY - 3}
          textAnchor="end"
          fill="#64748B"
          fontSize="8.5"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          Med {seasonPpg.toFixed(1)}
        </text>

        {/* Trend polyline */}
        {coords.length > 1 && (
          <polyline
            fill="none"
            stroke={accentHex}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyline}
          />
        )}

        {/* Points + values + opponents */}
        {coords.map((c, i) => (
          <g key={`${c.date}-${i}`}>
            <title>{`${c.opp} (${c.won ? 'G' : 'P'}) · ${c.val} PTS (${c.date})`}</title>
            <circle
              cx={c.x}
              cy={c.y}
              r="3.2"
              fill={c.val >= seasonPpg ? '#34D399' : '#FB7185'}
              stroke="#0B1120"
              strokeWidth="1.5"
            />
            <text
              x={c.x}
              y={Math.max(10, c.y - 6)}
              textAnchor="middle"
              fill="#E2E8F0"
              fontSize="9.5"
              fontWeight="600"
              fontFamily="ui-monospace, SFMono-Regular, monospace"
            >
              {c.val}
            </text>
            <text
              x={c.x}
              y={height - 3}
              textAnchor="middle"
              fill="#64748B"
              fontSize="8.5"
              fontFamily="ui-monospace, SFMono-Regular, monospace"
            >
              {c.opp}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
