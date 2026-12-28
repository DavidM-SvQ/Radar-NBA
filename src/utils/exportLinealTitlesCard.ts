import type {
  GameDayLinealTitlesPayload,
  LinealTitleKind,
  LinealTitleReignSummary,
  LinealTitleTrackState,
  LinealTitleTransfer,
} from '../types/nba';
import {
  RADARNBA_SIGNATURE_DOMAIN,
  buildComparisonSnapshotBlob,
  buildTableSnapshotBlob,
  getExportEditorialVerdictEnabled,
  resolveEffectiveExportColorMode,
  sanitizeExportFilename,
  type ExportColorMode,
  type SnapshotCellTone,
  type TableSnapshotRow,
} from './exportImageCard';
import type {
  SocialCardExportConfig,
  SocialExportFormat,
} from './exportSocialCard';

const MONTHS_ES_SHORT = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

const FONT_SANS =
  '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const FONT_MONO =
  '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

function formatShortDateEs(dateIso: string): string {
  const parts = String(dateIso || '').slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return dateIso;
  const [, month, day] = parts;
  return `${day} ${MONTHS_ES_SHORT[month - 1] || ''}`;
}

function formatDays(days: number): string {
  return days === 1 ? '1 día' : `${days} días`;
}

function formatReignGames(kind: LinealTitleKind, count: number): string {
  if (kind === 'king') return count === 1 ? '1 defensa' : `${count} defensas`;
  return count === 1 ? '1 derrota' : `${count} derrotas`;
}

function formatJourney(
  journey: 'king_to_potato' | 'potato_to_king' | 'both_directions'
): string {
  if (journey === 'both_directions') return 'Ida y vuelta';
  if (journey === 'king_to_potato') return 'Del trono a la patata';
  return 'De la patata al trono';
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('No se pudo generar la imagen PNG.'));
      },
      'image/png',
      1
    );
  });
}

function buildMonthMarkers(
  startIso: string,
  endIso: string
): Array<{ label: string; pct: number }> {
  const [y1, m1, d1] = startIso.slice(0, 10).split('-').map(Number);
  const [y2, m2, d2] = endIso.slice(0, 10).split('-').map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return [];
  const startMs = Date.UTC(y1, m1 - 1, d1);
  const endMs = Date.UTC(y2, m2 - 1, d2);
  const totalDays = Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1);

  const markers: Array<{ label: string; pct: number }> = [
    { label: formatShortDateEs(startIso), pct: 0 },
  ];

  let curY = y1;
  let curM = m1 + 1;
  if (curM > 12) {
    curM = 1;
    curY += 1;
  }

  while (curY < y2 || (curY === y2 && curM <= m2)) {
    const ms = Date.UTC(curY, curM - 1, 1);
    const offsetDays = Math.round((ms - startMs) / 86_400_000);
    if (offsetDays > 3 && offsetDays < totalDays - 3) {
      markers.push({
        label: `1 ${MONTHS_ES_SHORT[curM - 1] || ''}`,
        pct: offsetDays / totalDays,
      });
    }
    curM += 1;
    if (curM > 12) {
      curM = 1;
      curY += 1;
    }
  }

  markers.push({ label: formatShortDateEs(endIso), pct: 1 });
  return markers;
}

/**
 * 1. Resumen / Portadores actuales (PNG panorámico comparativo Rey vs Patata)
 *    Válido tanto para el apartado «Rey y Patata» como para el Analizador de Jornadas.
 */
export async function buildLinealHoldersComparisonPng(
  payload: GameDayLinealTitlesPayload
): Promise<{ blob: Blob; filename: string }> {
  const { kingOfTheCourt: king, hotPotato: potato, seasonLabel, asOfDate, totalSeasonDays } =
    payload;
  const kHolder = king.currentHolder;
  const pHolder = potato.currentHolder;

  const buildSideItems = (track: LinealTitleTrackState) => {
    const isKing = track.kind === 'king';
    const chronological = [...track.currentReignGames].reverse().slice(-5);
    let step = 0;
    const items = chronological.map((g) => {
      let badge: string;
      let tone: SnapshotCellTone;
      if (g.role === 'captured') {
        badge = 'Conquista';
        tone = 'warning';
      } else if (g.role === 'defense') {
        step += 1;
        badge = `Def. #${step}`;
        tone = 'positive';
      } else if (g.role === 'inherited') {
        badge = 'Recibida';
        tone = 'negative';
      } else {
        step += 1;
        badge = `Der. #${step}`;
        tone = 'negative';
      }
      return {
        name: `${formatShortDateEs(g.date)} · ${g.isHome ? 'vs' : '@'} ${g.opponentAbbr}`,
        teamAbbr: g.opponentAbbr,
        detail: `${g.awayAbbr} ${g.awayScore}-${g.homeScore} ${g.homeAbbr}`,
        badgeText: badge,
        badgeTone: tone,
      };
    });

    if (items.length === 0 && track.lastTitleGame) {
      const lg = track.lastTitleGame;
      items.push({
        name: `${formatShortDateEs(lg.date)} · Último en juego`,
        teamAbbr: track.currentHolder.abbr,
        detail: `${lg.awayAbbr} ${lg.awayScore}-${lg.homeScore} ${lg.homeAbbr}`,
        badgeText: isKing ? 'Trono' : 'Patata',
        badgeTone: isKing ? 'warning' : 'negative',
      });
    }
    return items;
  };

  const kShare = totalSeasonDays > 0 ? Math.round((kHolder.totalDaysSeason / totalSeasonDays) * 100) : 0;
  const pShare = totalSeasonDays > 0 ? Math.round((pHolder.totalDaysSeason / totalSeasonDays) * 100) : 0;

  return buildComparisonSnapshotBlob({
    filename: `radarnba-rey-y-patata-${asOfDate}.png`,
    categoryTag: `TÍTULOS LINEALES NBA · ${seasonLabel}`,
    title: 'Rey de la Pista vs Patata Caliente',
    subtitle: `Actualizado al ${formatShortDateEs(asOfDate)} · ${totalSeasonDays} días computados · Rey desde ${king.initialSeed.abbr} · Patata desde ${potato.initialSeed.abbr}`,
    verdictLabel: 'PORTADORES VIGENTES',
    verdictPrimary: `Rey: ${kHolder.abbr} (${formatDays(kHolder.reignDays)})`,
    verdictPrimaryTone: 'warning',
    verdictSecondary: `Patata: ${pHolder.abbr} (${formatDays(pHolder.reignDays)})`,
    verdictSecondaryTone: 'negative',
    sideA: {
      headerLabel: 'REY DE LA PISTA · ACTUAL',
      accentTone: 'orange',
      headlineTitle: `${kHolder.name} (${kHolder.record})`,
      headlineValue: formatDays(kHolder.reignDays),
      headlineSubtext: `${formatReignGames('king', kHolder.reignGames)} · Desde ${formatShortDateEs(kHolder.reignStartDate)} · ${kHolder.totalDaysSeason}d acum. (${kShare}%)`,
      items: buildSideItems(king),
      calloutText: king.nextGame
        ? `Próximo duelo: ${king.nextGame.isHome ? 'vs' : '@'} ${king.nextGame.opponentAbbr} (${formatShortDateEs(king.nextGame.date)})`
        : 'Sin próximo partido regular programado',
      calloutTone: 'warning',
    },
    sideB: {
      headerLabel: 'PATATA CALIENTE · ACTUAL',
      accentTone: 'sky',
      headlineTitle: `${pHolder.name} (${pHolder.record})`,
      headlineValue: formatDays(pHolder.reignDays),
      headlineSubtext: `${formatReignGames('potato', pHolder.reignGames)} · Desde ${formatShortDateEs(pHolder.reignStartDate)} · ${pHolder.totalDaysSeason}d acum. (${pShare}%)`,
      items: buildSideItems(potato),
      calloutText: potato.nextGame
        ? `Próximo duelo: ${potato.nextGame.isHome ? 'vs' : '@'} ${potato.nextGame.opponentAbbr} (${formatShortDateEs(potato.nextGame.date)})`
        : 'Sin próximo partido regular programado',
      calloutTone: 'negative',
    },
    breakdownTitle: 'Pulso comparativo de la temporada',
    colALabel: 'Rey de la Pista',
    colBLabel: 'Patata Caliente',
    colDeltaLabel: 'Referencia',
    rows: [
      {
        label: 'Traspasos en el curso',
        valAText: `${king.totalTransfers}`,
        valBText: `${potato.totalTransfers}`,
        deltaText: `${king.records.uniqueTeamsCount} vs ${potato.records.uniqueTeamsCount} eq.`,
        deltaTone: 'muted',
      },
      {
        label: 'Reinado más largo (días)',
        valAText: king.records.longestReignByDays
          ? `${king.records.longestReignByDays.abbr} · ${king.records.longestReignByDays.days}d`
          : '—',
        valBText: potato.records.longestReignByDays
          ? `${potato.records.longestReignByDays.abbr} · ${potato.records.longestReignByDays.days}d`
          : '—',
        deltaText: '1 reinado',
        deltaTone: 'muted',
      },
      {
        label: 'Más días acumulados',
        valAText: king.records.mostTotalDays
          ? `${king.records.mostTotalDays.abbr} · ${king.records.mostTotalDays.totalDays}d`
          : '—',
        valBText: potato.records.mostTotalDays
          ? `${potato.records.mostTotalDays.abbr} · ${potato.records.mostTotalDays.totalDays}d`
          : '—',
        deltaText: `Sobre ${totalSeasonDays}d`,
        deltaTone: 'muted',
      },
      {
        label: 'Club Doble Título',
        valAText: `${payload.dualTitleTeams.length} equipos`,
        valBText: payload.dualTitleTeams.slice(0, 4).map((t) => t.abbr).join(', ') || 'Ninguno',
        deltaText: 'Ambos títulos',
        deltaTone: 'accent',
      },
    ],
    editorialVerdict: `${kHolder.name} (${formatDays(kHolder.reignDays)}, ${formatReignGames('king', kHolder.reignGames)}) defiende el Rey de la Pista mientras ${pHolder.name} carga la Patata Caliente (${formatDays(pHolder.reignDays)}).`,
    editorialVerdictTone: 'accent',
    footerNote: `RadarNBA · Títulos lineales ${seasonLabel} · ${king.reigns.length} reinados de Rey y ${potato.reigns.length} de Patata.`,
  });
}

/**
 * 2. Tarjeta Social 9:16 / 16:9 — Resumen general de Rey y Patata
 */
export function buildLinealOverviewSocialConfig(
  payload: GameDayLinealTitlesPayload,
  format: SocialExportFormat
): SocialCardExportConfig {
  const { kingOfTheCourt: king, hotPotato: potato, seasonLabel, asOfDate, totalSeasonDays } =
    payload;
  const kHolder = king.currentHolder;
  const pHolder = potato.currentHolder;

  const topKing = king.daysLeaderboard.slice(0, 5);
  const topPotato = potato.daysLeaderboard.slice(0, 5);

  const rows: SocialCardExportConfig['rows'] = [
    ...topKing.map((r, i) => ({
      rank: `R${i + 1}`,
      teamAbbr: r.abbr,
      label: `${r.name} · Rey`,
      sublabel: `${r.reignsCount} ${r.reignsCount === 1 ? 'reinado' : 'reinados'} · Máx ${r.longestReignDays}d · ${r.totalReignGames} def.${r.isCurrentHolder ? ' · ACTUAL' : ''}`,
      primaryValue: `${r.totalDays}d`,
      secondaryValue: `${Math.round((r.totalDays / Math.max(1, totalSeasonDays)) * 100)}% curso`,
      accent: 'amber' as const,
    })),
    ...topPotato.map((r, i) => ({
      rank: `P${i + 1}`,
      teamAbbr: r.abbr,
      label: `${r.name} · Patata`,
      sublabel: `${r.reignsCount} ${r.reignsCount === 1 ? 'etapa' : 'etapas'} · Máx ${r.longestReignDays}d · ${r.totalReignGames} der.${r.isCurrentHolder ? ' · ACTUAL' : ''}`,
      primaryValue: `${r.totalDays}d`,
      secondaryValue: `${Math.round((r.totalDays / Math.max(1, totalSeasonDays)) * 100)}% curso`,
      accent: 'rose' as const,
    })),
  ];

  return {
    format,
    filename: `radarnba-rey-y-patata-${asOfDate}-${format.replace(':', 'x')}.png`,
    kicker: `TÍTULOS LINEALES NBA · ${seasonLabel}`,
    title: 'Rey de la Pista y Patata Caliente',
    subtitle: `Al ${formatShortDateEs(asOfDate)} (${totalSeasonDays} días) · Top 5 días acumulados por título`,
    highlightLeft: {
      label: 'Rey de la Pista actual',
      value: `${kHolder.abbr} · ${formatDays(kHolder.reignDays)}`,
      sub: `${formatReignGames('king', kHolder.reignGames)} · Desde ${formatShortDateEs(kHolder.reignStartDate)}`,
      color: '#FBBF24',
    },
    highlightRight: {
      label: 'Patata Caliente actual',
      value: `${pHolder.abbr} · ${formatDays(pHolder.reignDays)}`,
      sub: `${formatReignGames('potato', pHolder.reignGames)} · Desde ${formatShortDateEs(pHolder.reignStartDate)}`,
      color: '#FB7185',
    },
    rows,
    editorialVerdict: `${kHolder.abbr} manda como Rey de la Pista y ${pHolder.abbr} carga la Patata Caliente; ${payload.dualTitleTeams.length} equipos ya han tenido ambos títulos.`,
  };
}

/**
 * 3. Línea temporal visual de reinados (PNG Canvas Retina 2× dedicado)
 */
export async function buildLinealTimelineSnapshotBlob(
  payload: GameDayLinealTitlesPayload,
  options: {
    focus: 'both' | 'king' | 'potato';
    highlightTeamAbbr?: string;
    colorMode?: ExportColorMode;
  }
): Promise<{ blob: Blob; filename: string }> {
  const effectiveMode = resolveEffectiveExportColorMode(options.colorMode);
  const isLight = effectiveMode === 'light';
  const includeVerdict = getExportEditorialVerdictEnabled();

  const colors = isLight
    ? {
        bgCanvas: '#F8FAFC',
        bgSurface: '#FFFFFF',
        bgTrack: '#F1F5F9',
        border: '#CBD5E1',
        borderSoft: '#E2E8F0',
        textPrimary: '#0F172A',
        textSecondary: '#334155',
        textMuted: '#64748B',
        orange: '#EA580C',
        amberFillA: 'rgba(217, 119, 6, 0.16)',
        amberFillB: 'rgba(217, 119, 6, 0.26)',
        amberActive: 'rgba(217, 119, 6, 0.38)',
        amberBorder: '#D97706',
        amberText: '#92400E',
        roseFillA: 'rgba(225, 29, 72, 0.14)',
        roseFillB: 'rgba(225, 29, 72, 0.24)',
        roseActive: 'rgba(225, 29, 72, 0.36)',
        roseBorder: '#E11D48',
        roseText: '#9F1239',
        highlightRing: '#0F172A',
      }
    : {
        bgCanvas: '#0B1120',
        bgSurface: '#131C2E',
        bgTrack: '#0B1120',
        border: '#1E293B',
        borderSoft: '#1E293B',
        textPrimary: '#F8FAFC',
        textSecondary: '#CBD5E1',
        textMuted: '#94A3B8',
        orange: '#F97316',
        amberFillA: 'rgba(245, 158, 11, 0.16)',
        amberFillB: 'rgba(245, 158, 11, 0.25)',
        amberActive: 'rgba(251, 191, 36, 0.34)',
        amberBorder: 'rgba(251, 191, 36, 0.55)',
        amberText: '#FDE68A',
        roseFillA: 'rgba(244, 63, 94, 0.16)',
        roseFillB: 'rgba(244, 63, 94, 0.25)',
        roseActive: 'rgba(251, 113, 133, 0.36)',
        roseBorder: 'rgba(251, 113, 133, 0.6)',
        roseText: '#FECDD3',
        highlightRing: '#F8FAFC',
      };

  const lanes: LinealTitleTrackState[] =
    options.focus === 'king'
      ? [payload.kingOfTheCourt]
      : options.focus === 'potato'
      ? [payload.hotPotato]
      : [payload.kingOfTheCourt, payload.hotPotato];

  const W = 1360;
  const PAD = 48;
  const laneHeight = 112;
  const lanesGap = 24;
  const headerH = 128;
  const kpiH = 74;
  const scaleH = 32;
  const lanesTotalH = lanes.length * laneHeight + (lanes.length - 1) * lanesGap;
  const verdictH = includeVerdict ? 64 : 0;
  const footerH = 44;
  const H = PAD + headerH + kpiH + scaleH + lanesTotalH + 28 + verdictH + footerH + 20;

  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Contexto Canvas 2D no disponible.');
  }
  ctx.scale(dpr, dpr);

  // Canvas background
  ctx.fillStyle = colors.bgCanvas;
  ctx.fillRect(0, 0, W, H);

  // Top accent bar
  ctx.fillStyle = colors.orange;
  ctx.fillRect(0, 0, W, 5);

  let y = PAD;

  // Header
  ctx.font = `700 12px ${FONT_MONO}`;
  ctx.fillStyle = colors.orange;
  const focusTag =
    options.focus === 'king'
      ? 'SOLO REY DE LA PISTA'
      : options.focus === 'potato'
      ? 'SOLO PATATA CALIENTE'
      : 'EVOLUCIÓN COMPLETA DE TEMPORADA';
  ctx.fillText(
    `RADARNBA · ${focusTag} · ${payload.seasonLabel}`,
    PAD,
    y + 12
  );

  ctx.font = `700 28px ${FONT_SANS}`;
  ctx.fillStyle = colors.textPrimary;
  ctx.fillText('Línea temporal de reinados · Rey y Patata', PAD, y + 48);

  ctx.font = `500 14px ${FONT_SANS}`;
  ctx.fillStyle = colors.textMuted;
  const hlNote = options.highlightTeamAbbr
    ? ` · Resaltado: ${options.highlightTeamAbbr}`
    : '';
  ctx.fillText(
    `Del ${formatShortDateEs(payload.seasonStartDate)} al ${formatShortDateEs(payload.asOfDate)} (${payload.totalSeasonDays} días) · Anchura proporcional a los días calendario de cada reinado${hlNote}`,
    PAD,
    y + 74
  );

  // Right date pill
  ctx.textAlign = 'right';
  ctx.font = `600 12px ${FONT_MONO}`;
  ctx.fillStyle = colors.textMuted;
  ctx.fillText(`CORTE ${payload.asOfDate}`, W - PAD, y + 12);
  ctx.textAlign = 'left';

  y += headerH - 22;

  // KPI strip
  const kpiCards = [
    {
      label: 'REY ACTUAL',
      value: `${payload.kingOfTheCourt.currentHolder.abbr} · ${formatDays(payload.kingOfTheCourt.currentHolder.reignDays)}`,
      sub: `${formatReignGames('king', payload.kingOfTheCourt.currentHolder.reignGames)} · ${payload.kingOfTheCourt.reigns.length} reinados`,
      accent: colors.amberText,
    },
    {
      label: 'PATATA ACTUAL',
      value: `${payload.hotPotato.currentHolder.abbr} · ${formatDays(payload.hotPotato.currentHolder.reignDays)}`,
      sub: `${formatReignGames('potato', payload.hotPotato.currentHolder.reignGames)} · ${payload.hotPotato.reigns.length} reinados`,
      accent: colors.roseText,
    },
    {
      label: 'REINADO MÁS LARGO (REY)',
      value: payload.kingOfTheCourt.records.longestReignByDays
        ? `${payload.kingOfTheCourt.records.longestReignByDays.abbr} · ${payload.kingOfTheCourt.records.longestReignByDays.days}d`
        : '—',
      sub: payload.kingOfTheCourt.records.longestReignByDays
        ? `${formatReignGames('king', payload.kingOfTheCourt.records.longestReignByDays.reignGames)}`
        : '—',
      accent: colors.amberText,
    },
    {
      label: 'CLUB DOBLE TÍTULO',
      value: `${payload.dualTitleTeams.length} equipos`,
      sub: payload.dualTitleTeams.slice(0, 5).map((t) => t.abbr).join(' · ') || 'Ninguno aún',
      accent: colors.orange,
    },
  ];

  const kpiW = (W - PAD * 2 - 36) / 4;
  kpiCards.forEach((k, idx) => {
    const kx = PAD + idx * (kpiW + 12);
    drawRoundedRect(ctx, kx, y, kpiW, kpiH - 12, 10);
    ctx.fillStyle = colors.bgSurface;
    ctx.fill();
    ctx.strokeStyle = colors.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `700 10px ${FONT_MONO}`;
    ctx.fillStyle = colors.textMuted;
    ctx.fillText(k.label, kx + 14, y + 18);

    ctx.font = `700 17px ${FONT_MONO}`;
    ctx.fillStyle = k.accent;
    ctx.fillText(k.value, kx + 14, y + 40);

    ctx.font = `500 11px ${FONT_SANS}`;
    ctx.fillStyle = colors.textMuted;
    ctx.fillText(k.sub, kx + 14, y + 55);
  });

  y += kpiH + 12;

  // Timeline card container
  const cardInnerPad = 20;
  const cardH = scaleH + lanesTotalH + 34;
  drawRoundedRect(ctx, PAD, y, W - PAD * 2, cardH, 12);
  ctx.fillStyle = colors.bgSurface;
  ctx.fill();
  ctx.strokeStyle = colors.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  const trackX = PAD + cardInnerPad;
  const trackW = W - PAD * 2 - cardInnerPad * 2;
  let innerY = y + 18;

  // Month scale markers
  const markers = buildMonthMarkers(payload.seasonStartDate, payload.asOfDate);
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillStyle = colors.textMuted;
  markers.forEach((m, idx) => {
    const mx = trackX + m.pct * trackW;
    ctx.textAlign =
      idx === 0 ? 'left' : idx === markers.length - 1 ? 'right' : 'center';
    ctx.fillText(m.label, mx, innerY + 11);
  });
  ctx.textAlign = 'left';
  innerY += scaleH;

  // Draw each lane
  lanes.forEach((track, laneIdx) => {
    const isKing = track.kind === 'king';
    const titleColor = isKing ? colors.amberText : colors.roseText;

    ctx.font = `700 14px ${FONT_SANS}`;
    ctx.fillStyle = titleColor;
    ctx.fillText(track.titleLabel, trackX, innerY + 14);

    ctx.font = `500 12px ${FONT_MONO}`;
    ctx.fillStyle = colors.textMuted;
    ctx.textAlign = 'right';
    ctx.fillText(
      `Inicio: ${track.initialSeed.abbr} · ${track.reigns.length} reinados · ${track.totalTransfers} traspasos · ${track.records.uniqueTeamsCount} equipos`,
      trackX + trackW,
      innerY + 14
    );
    ctx.textAlign = 'left';

    const barY = innerY + 24;
    const barH = 68;

    drawRoundedRect(ctx, trackX, barY, trackW, barH, 8);
    ctx.fillStyle = colors.bgTrack;
    ctx.fill();
    ctx.strokeStyle = colors.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    const innerBarX = trackX + 5;
    const innerBarY = barY + 5;
    const innerBarW = trackW - 10;
    const innerBarH = barH - 10;
    const gap = 3;
    const weights = track.reigns.map((r) => Math.max(0.85, r.days));
    const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
    const availableW = Math.max(10, innerBarW - gap * Math.max(0, track.reigns.length - 1));

    let curX = innerBarX;
    track.reigns.forEach((reign, rIdx) => {
      const segW = (weights[rIdx] / totalWeight) * availableW;
      const isHighlighted =
        Boolean(options.highlightTeamAbbr) &&
        reign.abbr === options.highlightTeamAbbr;
      const isDimmed =
        Boolean(options.highlightTeamAbbr) &&
        reign.abbr !== options.highlightTeamAbbr;

      ctx.save();
      if (isDimmed) ctx.globalAlpha = 0.25;

      drawRoundedRect(ctx, curX, innerBarY, Math.max(4, segW), innerBarH, 5);
      ctx.fillStyle = isKing
        ? reign.isActive
          ? colors.amberActive
          : reign.reignNumber % 2 === 0
          ? colors.amberFillA
          : colors.amberFillB
        : reign.isActive
        ? colors.roseActive
        : reign.reignNumber % 2 === 0
        ? colors.roseFillA
        : colors.roseFillB;
      ctx.fill();

      ctx.strokeStyle = isHighlighted
        ? colors.highlightRing
        : isKing
        ? colors.amberBorder
        : colors.roseBorder;
      ctx.lineWidth = isHighlighted || reign.isActive ? 2 : 1;
      ctx.stroke();

      if (segW >= 24) {
        ctx.textAlign = 'center';
        ctx.fillStyle = isKing ? colors.amberText : colors.roseText;
        ctx.font = `700 ${segW >= 42 ? 12 : 10}px ${FONT_MONO}`;
        ctx.fillText(
          reign.abbr,
          curX + segW / 2,
          innerBarY + (segW >= 34 ? 25 : 33)
        );
        if (segW >= 34) {
          ctx.font = `500 10px ${FONT_MONO}`;
          ctx.fillStyle = colors.textSecondary;
          ctx.fillText(`${reign.days}d`, curX + segW / 2, innerBarY + 42);
        }
      }
      ctx.restore();
      curX += segW + gap;
    });

    innerY += laneHeight + (laneIdx < lanes.length - 1 ? lanesGap : 0);
  });

  y += cardH + 18;

  // Editorial verdict band
  if (includeVerdict) {
    drawRoundedRect(ctx, PAD, y, W - PAD * 2, 50, 10);
    ctx.fillStyle = colors.bgSurface;
    ctx.fill();
    ctx.strokeStyle = colors.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = colors.orange;
    drawRoundedRect(ctx, PAD + 12, y + 10, 4, 30, 2);
    ctx.fill();

    ctx.font = `700 10px ${FONT_MONO}`;
    ctx.fillStyle = colors.orange;
    ctx.fillText('VEREDICTO EDITORIAL · RADARNBA', PAD + 26, y + 21);

    const kRec = payload.kingOfTheCourt.records.longestReignByDays;
    const pRec = payload.hotPotato.records.longestReignByDays;
    const verdict = `${payload.kingOfTheCourt.currentHolder.abbr} sostiene el Rey (${formatDays(payload.kingOfTheCourt.currentHolder.reignDays)}) y ${payload.hotPotato.currentHolder.abbr} la Patata (${formatDays(payload.hotPotato.currentHolder.reignDays)}). Récords de un reinado: ${kRec ? `${kRec.abbr} ${kRec.days}d` : '—'} (Rey) y ${pRec ? `${pRec.abbr} ${pRec.days}d` : '—'} (Patata).`;
    ctx.font = `500 12.5px ${FONT_SANS}`;
    ctx.fillStyle = colors.textPrimary;
    ctx.fillText(verdict, PAD + 26, y + 39);

    y += verdictH;
  }

  // Footer
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillStyle = colors.textMuted;
  ctx.fillText(
    `RadarNBA · Títulos lineales ${payload.seasonLabel} · Corte ${payload.asOfDate}`,
    PAD,
    y + 22
  );
  ctx.textAlign = 'right';
  ctx.fillStyle = colors.orange;
  ctx.fillText(RADARNBA_SIGNATURE_DOMAIN, W - PAD, y + 22);
  ctx.textAlign = 'left';

  const blob = await canvasToPngBlob(canvas);
  const filename = sanitizeExportFilename(
    `radarnba-linea-temporal-rey-patata-${payload.asOfDate}.png`
  );
  return { blob, filename };
}

/**
 * 4. Inspector de reinado seleccionado (PNG tabla de partidos del reinado)
 */
export async function buildLinealReignInspectorPng(
  kind: LinealTitleKind,
  reign: LinealTitleReignSummary,
  seasonLabel: string
): Promise<{ blob: Blob; filename: string }> {
  const isKing = kind === 'king';
  const rows: TableSnapshotRow[] = [];
  let step = 0;

  for (const g of reign.games) {
    let label: string;
    let tone: SnapshotCellTone;
    if (g.role === 'captured') {
      label = 'Conquista';
      tone = 'warning';
    } else if (g.role === 'defense') {
      step += 1;
      label = `Defensa #${step}`;
      tone = 'positive';
    } else if (g.role === 'inherited') {
      label = 'Recibida';
      tone = 'negative';
    } else {
      step += 1;
      label = `Derrota #${step}`;
      tone = 'negative';
    }
    rows.push({
      teamAbbr: g.opponentAbbr,
      entityName: `${g.isHome ? 'vs' : '@'} ${g.opponentName}`,
      entitySubtext: g.isHome ? 'Local' : 'Visitante',
      cells: {
        fecha: { text: formatShortDateEs(g.date), tone: 'muted' },
        rol: { text: label, tone },
        marcador: {
          text: `${g.awayAbbr} ${g.awayScore}-${g.homeScore} ${g.homeAbbr}`,
          tone: 'neutral',
        },
      },
    });
  }

  if (reign.lostGame) {
    const lg = reign.lostGame;
    rows.push({
      teamAbbr: lg.opponentAbbr,
      entityName: `${lg.isHome ? 'vs' : '@'} ${lg.opponentName}`,
      entitySubtext: lg.isHome ? 'Local' : 'Visitante',
      cells: {
        fecha: { text: formatShortDateEs(lg.date), tone: 'muted' },
        rol: {
          text: isKing ? 'Fin reinado' : 'Liberado',
          tone: isKing ? 'negative' : 'positive',
        },
        marcador: {
          text: `${lg.awayAbbr} ${lg.awayScore}-${lg.homeScore} ${lg.homeAbbr}`,
          tone: 'neutral',
        },
      },
    });
  }

  if (rows.length === 0) {
    rows.push({
      teamAbbr: reign.abbr,
      entityName: reign.name,
      entitySubtext: 'Semilla de temporada',
      cells: {
        fecha: { text: formatShortDateEs(reign.startDate), tone: 'muted' },
        rol: { text: 'Inicio', tone: isKing ? 'warning' : 'negative' },
        marcador: { text: 'Sin partidos', tone: 'muted' },
      },
    });
  }

  return buildTableSnapshotBlob({
    filename: `radarnba-reinado-${kind}-${reign.abbr.toLowerCase()}-${reign.reignNumber}.png`,
    categoryTag: `${isKing ? 'REY DE LA PISTA' : 'PATATA CALIENTE'} · ${seasonLabel}`,
    title: `${reign.name} · Reinado #${reign.reignNumber}`,
    subtitle: `${formatShortDateEs(reign.startDate)} → ${reign.isActive ? 'Actualidad' : formatShortDateEs(reign.endDate)} · ${formatDays(reign.days)} · ${formatReignGames(kind, reign.reignGames)}`,
    entityColumnLabel: 'Rival',
    showRank: false,
    kpis: [
      {
        label: 'Duración',
        value: formatDays(reign.days),
        tone: isKing ? 'warning' : 'negative',
      },
      {
        label: isKing ? 'Defensas' : 'Derrotas',
        value: `${reign.reignGames}`,
        tone: isKing ? 'positive' : 'negative',
      },
      {
        label: 'Estado',
        value: reign.isActive ? 'Vigente' : 'Cerrado',
        sublabel: reign.lostToAbbr
          ? isKing
            ? `Cedido a ${reign.lostToAbbr}`
            : `Pasada a ${reign.lostToAbbr}`
          : undefined,
        tone: reign.isActive ? 'positive' : 'muted',
      },
    ],
    columns: [
      { key: 'fecha', label: 'Fecha', align: 'left', widthWeight: 0.9 },
      { key: 'rol', label: 'Hito', align: 'left', widthWeight: 1.1 },
      { key: 'marcador', label: 'Marcador', align: 'right', widthWeight: 1.4 },
    ],
    rows,
    editorialVerdict: `${reign.name} sostuvo ${isKing ? 'el Rey de la Pista' : 'la Patata Caliente'} durante ${formatDays(reign.days)} con ${formatReignGames(kind, reign.reignGames)}.`,
    editorialVerdictTone: isKing ? 'warning' : 'negative',
    footerNote: `RadarNBA · Reinado #${reign.reignNumber} de ${isKing ? 'Rey de la Pista' : 'Patata Caliente'} (${seasonLabel}).`,
  });
}

/**
 * 5. Récords de la temporada (PNG comparativo + Social 9:16 / 16:9)
 */
export async function buildLinealRecordsComparisonPng(
  payload: GameDayLinealTitlesPayload
): Promise<{ blob: Blob; filename: string }> {
  const { kingOfTheCourt: king, hotPotato: potato, seasonLabel, asOfDate, totalSeasonDays } =
    payload;
  const kr = king.records;
  const pr = potato.records;

  return buildComparisonSnapshotBlob({
    filename: `radarnba-records-rey-y-patata-${asOfDate}.png`,
    categoryTag: `RÉCORDS DE TEMPORADA · ${seasonLabel}`,
    title: 'Récords · Rey de la Pista vs Patata Caliente',
    subtitle: `Marcas acumuladas hasta el ${formatShortDateEs(asOfDate)} (${totalSeasonDays} días de curso regular)`,
    verdictLabel: 'MARCAS DE REFERENCIA',
    verdictPrimary: kr.longestReignByDays
      ? `Rey: ${kr.longestReignByDays.abbr} (${kr.longestReignByDays.days}d)`
      : 'Rey: —',
    verdictPrimaryTone: 'warning',
    verdictSecondary: pr.longestReignByDays
      ? `Patata: ${pr.longestReignByDays.abbr} (${pr.longestReignByDays.days}d)`
      : 'Patata: —',
    verdictSecondaryTone: 'negative',
    sideA: {
      headerLabel: 'RÉCORDS · REY DE LA PISTA',
      accentTone: 'orange',
      headlineTitle: kr.mostTotalDays ? kr.mostTotalDays.name : king.currentHolder.name,
      headlineValue: kr.mostTotalDays ? `${kr.mostTotalDays.totalDays}d` : '—',
      headlineSubtext: kr.mostTotalDays
        ? `Más días en el trono (${kr.mostTotalDays.reignsCount} reinados · ${Math.round((kr.mostTotalDays.totalDays / Math.max(1, totalSeasonDays)) * 100)}%)`
        : '',
      items: [
        ...(kr.longestReignByDays
          ? [
              {
                name: 'Reinado más largo (días)',
                teamAbbr: kr.longestReignByDays.abbr,
                detail: `${kr.longestReignByDays.name} (${formatShortDateEs(kr.longestReignByDays.startDate)}–${kr.longestReignByDays.isActive ? 'Hoy' : formatShortDateEs(kr.longestReignByDays.endDate)})`,
                badgeText: `${kr.longestReignByDays.days}d`,
                badgeTone: 'warning' as const,
              },
            ]
          : []),
        ...(kr.longestReignByGames
          ? [
              {
                name: 'Racha más larga (defensas)',
                teamAbbr: kr.longestReignByGames.abbr,
                detail: `${kr.longestReignByGames.name} (${kr.longestReignByGames.days}d)`,
                badgeText: `${kr.longestReignByGames.reignGames} def.`,
                badgeTone: 'positive' as const,
              },
            ]
          : []),
        ...(kr.mostReigns
          ? [
              {
                name: 'Más veces poseedor',
                teamAbbr: kr.mostReigns.abbr,
                detail: `${kr.mostReigns.name} · ${kr.uniqueTeamsCount} equipos distintos`,
                badgeText: `${kr.mostReigns.reignsCount}×`,
                badgeTone: 'accent' as const,
              },
            ]
          : []),
      ],
    },
    sideB: {
      headerLabel: 'RÉCORDS · PATATA CALIENTE',
      accentTone: 'sky',
      headlineTitle: pr.mostTotalDays ? pr.mostTotalDays.name : potato.currentHolder.name,
      headlineValue: pr.mostTotalDays ? `${pr.mostTotalDays.totalDays}d` : '—',
      headlineSubtext: pr.mostTotalDays
        ? `Más días con la patata (${pr.mostTotalDays.reignsCount} etapas · ${Math.round((pr.mostTotalDays.totalDays / Math.max(1, totalSeasonDays)) * 100)}%)`
        : '',
      items: [
        ...(pr.longestReignByDays
          ? [
              {
                name: 'Reinado más largo (días)',
                teamAbbr: pr.longestReignByDays.abbr,
                detail: `${pr.longestReignByDays.name} (${formatShortDateEs(pr.longestReignByDays.startDate)}–${pr.longestReignByDays.isActive ? 'Hoy' : formatShortDateEs(pr.longestReignByDays.endDate)})`,
                badgeText: `${pr.longestReignByDays.days}d`,
                badgeTone: 'negative' as const,
              },
            ]
          : []),
        ...(pr.longestReignByGames
          ? [
              {
                name: 'Racha más larga (derrotas)',
                teamAbbr: pr.longestReignByGames.abbr,
                detail: `${pr.longestReignByGames.name} (${pr.longestReignByGames.days}d)`,
                badgeText: `${pr.longestReignByGames.reignGames} der.`,
                badgeTone: 'negative' as const,
              },
            ]
          : []),
        ...(pr.mostReigns
          ? [
              {
                name: 'Más veces poseedor',
                teamAbbr: pr.mostReigns.abbr,
                detail: `${pr.mostReigns.name} · ${pr.uniqueTeamsCount} equipos distintos`,
                badgeText: `${pr.mostReigns.reignsCount}×`,
                badgeTone: 'negative' as const,
              },
            ]
          : []),
      ],
    },
    breakdownTitle: 'Resumen rápido de récords',
    colALabel: 'Rey de la Pista',
    colBLabel: 'Patata Caliente',
    rows: [
      {
        label: 'Reinado más largo (días)',
        valAText: kr.longestReignByDays ? `${kr.longestReignByDays.abbr} (${kr.longestReignByDays.days}d)` : '—',
        valBText: pr.longestReignByDays ? `${pr.longestReignByDays.abbr} (${pr.longestReignByDays.days}d)` : '—',
      },
      {
        label: 'Racha más larga (PJ)',
        valAText: kr.longestReignByGames ? `${kr.longestReignByGames.abbr} (${kr.longestReignByGames.reignGames} def)` : '—',
        valBText: pr.longestReignByGames ? `${pr.longestReignByGames.abbr} (${pr.longestReignByGames.reignGames} der)` : '—',
      },
      {
        label: 'Más días acumulados',
        valAText: kr.mostTotalDays ? `${kr.mostTotalDays.abbr} (${kr.mostTotalDays.totalDays}d)` : '—',
        valBText: pr.mostTotalDays ? `${pr.mostTotalDays.abbr} (${pr.mostTotalDays.totalDays}d)` : '—',
      },
      {
        label: 'Equipos distintos',
        valAText: `${kr.uniqueTeamsCount} franquicias`,
        valBText: `${pr.uniqueTeamsCount} franquicias`,
      },
    ],
    editorialVerdict: `En ${totalSeasonDays} días de ${seasonLabel}, ${kr.uniqueTeamsCount} equipos han sido Rey de la Pista y ${pr.uniqueTeamsCount} han cargado la Patata Caliente.`,
    editorialVerdictTone: 'accent',
    footerNote: `RadarNBA · Récords Rey y Patata (${seasonLabel}) · Corte ${asOfDate}.`,
  });
}

export function buildLinealRecordsSocialConfig(
  payload: GameDayLinealTitlesPayload,
  format: SocialExportFormat
): SocialCardExportConfig {
  const { kingOfTheCourt: king, hotPotato: potato, seasonLabel, asOfDate, totalSeasonDays } =
    payload;
  const kr = king.records;
  const pr = potato.records;

  const rows: SocialCardExportConfig['rows'] = [];
  if (kr.longestReignByDays) {
    rows.push({
      rank: 'REY',
      teamAbbr: kr.longestReignByDays.abbr,
      label: `Reinado más largo · ${kr.longestReignByDays.name}`,
      sublabel: `${formatShortDateEs(kr.longestReignByDays.startDate)}–${kr.longestReignByDays.isActive ? 'Hoy' : formatShortDateEs(kr.longestReignByDays.endDate)}`,
      primaryValue: `${kr.longestReignByDays.days}d`,
      secondaryValue: formatReignGames('king', kr.longestReignByDays.reignGames),
      accent: 'amber',
    });
  }
  if (kr.longestReignByGames) {
    rows.push({
      rank: 'REY',
      teamAbbr: kr.longestReignByGames.abbr,
      label: `Mayor racha defensas · ${kr.longestReignByGames.name}`,
      sublabel: `En un mismo reinado (${kr.longestReignByGames.days} días)`,
      primaryValue: `${kr.longestReignByGames.reignGames} def`,
      secondaryValue: `${kr.longestReignByGames.days}d`,
      accent: 'emerald',
    });
  }
  if (kr.mostTotalDays) {
    rows.push({
      rank: 'REY',
      teamAbbr: kr.mostTotalDays.abbr,
      label: `Más días acumulados · ${kr.mostTotalDays.name}`,
      sublabel: `${kr.mostTotalDays.reignsCount} reinados en el curso`,
      primaryValue: `${kr.mostTotalDays.totalDays}d`,
      secondaryValue: `${Math.round((kr.mostTotalDays.totalDays / Math.max(1, totalSeasonDays)) * 100)}% curso`,
      accent: 'amber',
    });
  }
  if (pr.longestReignByDays) {
    rows.push({
      rank: 'PAT',
      teamAbbr: pr.longestReignByDays.abbr,
      label: `Etapa más larga · ${pr.longestReignByDays.name}`,
      sublabel: `${formatShortDateEs(pr.longestReignByDays.startDate)}–${pr.longestReignByDays.isActive ? 'Hoy' : formatShortDateEs(pr.longestReignByDays.endDate)}`,
      primaryValue: `${pr.longestReignByDays.days}d`,
      secondaryValue: formatReignGames('potato', pr.longestReignByDays.reignGames),
      accent: 'rose',
    });
  }
  if (pr.longestReignByGames) {
    rows.push({
      rank: 'PAT',
      teamAbbr: pr.longestReignByGames.abbr,
      label: `Mayor racha derrotas · ${pr.longestReignByGames.name}`,
      sublabel: `Cargando la patata (${pr.longestReignByGames.days} días)`,
      primaryValue: `${pr.longestReignByGames.reignGames} der`,
      secondaryValue: `${pr.longestReignByGames.days}d`,
      accent: 'rose',
    });
  }
  if (pr.mostTotalDays) {
    rows.push({
      rank: 'PAT',
      teamAbbr: pr.mostTotalDays.abbr,
      label: `Más días acumulados · ${pr.mostTotalDays.name}`,
      sublabel: `${pr.mostTotalDays.reignsCount} etapas en el curso`,
      primaryValue: `${pr.mostTotalDays.totalDays}d`,
      secondaryValue: `${Math.round((pr.mostTotalDays.totalDays / Math.max(1, totalSeasonDays)) * 100)}% curso`,
      accent: 'rose',
    });
  }

  return {
    format,
    filename: `radarnba-records-rey-patata-${asOfDate}-${format.replace(':', 'x')}.png`,
    kicker: `RÉCORDS DE TEMPORADA · ${seasonLabel}`,
    title: 'Récords · Rey de la Pista y Patata Caliente',
    subtitle: `Corte al ${formatShortDateEs(asOfDate)} (${totalSeasonDays} días de temporada regular)`,
    highlightLeft: {
      label: 'Alcance Rey de la Pista',
      value: `${kr.uniqueTeamsCount} equipos`,
      sub: `${king.totalTransfers} traspasos · ${king.reigns.length} reinados`,
      color: '#FBBF24',
    },
    highlightRight: {
      label: 'Alcance Patata Caliente',
      value: `${pr.uniqueTeamsCount} equipos`,
      sub: `${potato.totalTransfers} traspasos · ${potato.reigns.length} etapas`,
      color: '#FB7185',
    },
    rows,
    editorialVerdict: `Reinado récord: ${kr.longestReignByDays ? `${kr.longestReignByDays.abbr} (${kr.longestReignByDays.days}d)` : '—'} en el Rey y ${pr.longestReignByDays ? `${pr.longestReignByDays.abbr} (${pr.longestReignByDays.days}d)` : '—'} en la Patata.`,
  };
}

/**
 * 6. Club Doble Título (PNG tabla + Social 9:16 / 16:9)
 */
export async function buildDualTitleClubPng(
  payload: GameDayLinealTitlesPayload
): Promise<{ blob: Blob; filename: string }> {
  const { dualTitleTeams, seasonLabel, asOfDate, totalSeasonDays } = payload;

  const rows: TableSnapshotRow[] = dualTitleTeams.map((row, idx) => ({
    rank: idx + 1,
    teamAbbr: row.abbr,
    entityName: row.name,
    entitySubtext: `${row.record}${row.isCurrentKing ? ' · Rey actual' : ''}${row.isCurrentPotato ? ' · Patata actual' : ''}`,
    cells: {
      trayectoria: { text: formatJourney(row.journey), tone: 'neutral' },
      rey: {
        text: `${row.kingDays}d`,
        subtext: `${row.kingReigns}r · ${row.kingDefenses} def`,
        tone: 'warning',
      },
      patata: {
        text: `${row.potatoDays}d`,
        subtext: `${row.potatoReigns}r · ${row.potatoLosses} der`,
        tone: 'negative',
      },
      neto: {
        text: row.netDays > 0 ? `+${row.netDays}d` : `${row.netDays}d`,
        tone: row.netDays > 0 ? 'positive' : row.netDays < 0 ? 'negative' : 'muted',
      },
    },
  }));

  return buildTableSnapshotBlob({
    filename: `radarnba-club-doble-titulo-${asOfDate}.png`,
    categoryTag: `CLUB DOBLE TÍTULO · ${seasonLabel}`,
    title: 'Equipos que han tenido Rey de la Pista y Patata Caliente',
    subtitle: `${dualTitleTeams.length} ${dualTitleTeams.length === 1 ? 'franquicia ha' : 'franquicias han'} pasado por ambos títulos en ${totalSeasonDays} días de temporada`,
    entityColumnLabel: 'Equipo',
    showRank: true,
    columns: [
      { key: 'trayectoria', label: 'Trayectoria', align: 'left', widthWeight: 1.3 },
      { key: 'rey', label: 'Rey de la Pista', align: 'right', widthWeight: 1.05 },
      { key: 'patata', label: 'Patata Caliente', align: 'right', widthWeight: 1.05 },
      { key: 'neto', label: 'Balance', align: 'right', widthWeight: 0.8 },
    ],
    rows,
    editorialVerdict:
      dualTitleTeams.length > 0
        ? `${dualTitleTeams.length} franquicias ya pertenecen al Club Doble Título ${seasonLabel}: ${dualTitleTeams.map((t) => t.abbr).join(', ')}.`
        : 'Ninguna franquicia ha pasado todavía por ambos títulos en la temporada.',
    editorialVerdictTone: 'accent',
    footerNote: `RadarNBA · Club Doble Título (${seasonLabel}) · Corte ${asOfDate}.`,
  });
}

export function buildDualTitleClubSocialConfig(
  payload: GameDayLinealTitlesPayload,
  format: SocialExportFormat
): SocialCardExportConfig {
  const { dualTitleTeams, seasonLabel, asOfDate, totalSeasonDays } = payload;

  return {
    format,
    filename: `radarnba-club-doble-titulo-${asOfDate}-${format.replace(':', 'x')}.png`,
    kicker: `CLUB DOBLE TÍTULO · ${seasonLabel}`,
    title: 'Del trono a la patata (y viceversa)',
    subtitle: `Franquicias que han sido Rey de la Pista y Patata Caliente al ${formatShortDateEs(asOfDate)}`,
    highlightLeft: {
      label: 'Miembros del club',
      value: `${dualTitleTeams.length} equipos`,
      sub: `En ${totalSeasonDays} días de curso`,
      color: '#FB923C',
    },
    highlightRight: {
      label: 'Mejor balance días',
      value: dualTitleTeams[0]
        ? `${dualTitleTeams[0].abbr} (${dualTitleTeams[0].netDays > 0 ? '+' : ''}${dualTitleTeams[0].netDays}d)`
        : '—',
      sub: dualTitleTeams[0]
        ? `Rey ${dualTitleTeams[0].kingDays}d · Patata ${dualTitleTeams[0].potatoDays}d`
        : 'Sin datos',
      color: '#34D399',
    },
    rows: dualTitleTeams.slice(0, 10).map((row, idx) => ({
      rank: `#${idx + 1}`,
      teamAbbr: row.abbr,
      label: row.name,
      sublabel: `${formatJourney(row.journey)} · Rey ${row.kingDays}d (${row.kingDefenses} def) · Patata ${row.potatoDays}d (${row.potatoLosses} der)`,
      primaryValue: row.netDays > 0 ? `+${row.netDays}d` : `${row.netDays}d`,
      secondaryValue: row.record,
      accent: row.netDays > 0 ? 'emerald' : row.netDays < 0 ? 'rose' : 'neutral',
    })),
    editorialVerdict:
      dualTitleTeams.length > 0
        ? `Solo ${dualTitleTeams.length} equipos han vivido los dos extremos de la temporada: ${dualTitleTeams.map((t) => t.abbr).join(', ')}.`
        : undefined,
  };
}

/**
 * 7. Ranking acumulado de la temporada (Rey / Patata / Combinado)
 */
export async function buildLinealRankingPng(
  payload: GameDayLinealTitlesPayload,
  mode: 'king' | 'potato' | 'combined',
  rowsInput:
    | Array<{
        abbr: string;
        name: string;
        record: string;
        totalDays: number;
        reignsCount: number;
        longestReignDays: number;
        totalReignGames: number;
        isCurrentHolder: boolean;
      }>
    | Array<{
        abbr: string;
        name: string;
        record: string;
        kingDays: number;
        potatoDays: number;
        isCurrentKing: boolean;
        isCurrentPotato: boolean;
      }>
): Promise<{ blob: Blob; filename: string }> {
  const { seasonLabel, asOfDate, totalSeasonDays } = payload;

  if (mode === 'combined') {
    const combined = rowsInput as Array<{
      abbr: string;
      name: string;
      record: string;
      kingDays: number;
      potatoDays: number;
      isCurrentKing: boolean;
      isCurrentPotato: boolean;
    }>;

    const rows: TableSnapshotRow[] = combined.slice(0, 20).map((r, idx) => {
      const net = r.kingDays - r.potatoDays;
      return {
        rank: idx + 1,
        teamAbbr: r.abbr,
        entityName: r.name,
        entitySubtext: `${r.record}${r.isCurrentKing ? ' · Rey' : ''}${r.isCurrentPotato ? ' · Patata' : ''}`,
        cells: {
          rey: { text: r.kingDays > 0 ? `${r.kingDays}d` : '—', tone: r.kingDays > 0 ? 'warning' : 'muted' },
          patata: { text: r.potatoDays > 0 ? `${r.potatoDays}d` : '—', tone: r.potatoDays > 0 ? 'negative' : 'muted' },
          neto: {
            text: net > 0 ? `+${net}d` : `${net}d`,
            tone: net > 0 ? 'positive' : net < 0 ? 'negative' : 'muted',
          },
        },
      };
    });

    return buildTableSnapshotBlob({
      filename: `radarnba-ranking-combinado-rey-patata-${asOfDate}.png`,
      categoryTag: `RANKING COMBINADO · ${seasonLabel}`,
      title: 'Balance neto de días · Rey vs Patata',
      subtitle: `Corte al ${formatShortDateEs(asOfDate)} (${totalSeasonDays} días computados) · Top ${rows.length} franquicias`,
      entityColumnLabel: 'Equipo',
      showRank: true,
      columns: [
        { key: 'rey', label: 'Días Rey', align: 'right', widthWeight: 0.9 },
        { key: 'patata', label: 'Días Patata', align: 'right', widthWeight: 0.9 },
        { key: 'neto', label: 'Neto', align: 'right', widthWeight: 0.9 },
      ],
      rows,
      footerNote: `RadarNBA · Ranking combinado Rey y Patata (${seasonLabel}).`,
    });
  }

  const single = rowsInput as Array<{
    abbr: string;
    name: string;
    record: string;
    totalDays: number;
    reignsCount: number;
    longestReignDays: number;
    totalReignGames: number;
    isCurrentHolder: boolean;
  }>;
  const isKing = mode === 'king';

  const rows: TableSnapshotRow[] = single.slice(0, 20).map((r, idx) => ({
    rank: idx + 1,
    teamAbbr: r.abbr,
    entityName: r.name,
    entitySubtext: `${r.record}${r.isCurrentHolder ? ' · Actual' : ''}`,
    cells: {
      dias: { text: `${r.totalDays}d`, tone: isKing ? 'warning' : 'negative' },
      reinados: { text: `${r.reignsCount}`, tone: 'neutral' },
      max: { text: `${r.longestReignDays}d`, tone: 'muted' },
      partidos: { text: `${r.totalReignGames}`, tone: isKing ? 'positive' : 'negative' },
    },
  }));

  return buildTableSnapshotBlob({
    filename: `radarnba-ranking-${mode}-${asOfDate}.png`,
    categoryTag: `${isKing ? 'REY DE LA PISTA' : 'PATATA CALIENTE'} · ${seasonLabel}`,
    title: isKing
      ? 'Ranking de días · Rey de la Pista'
      : 'Ranking de días · Patata Caliente',
    subtitle: `Corte al ${formatShortDateEs(asOfDate)} (${totalSeasonDays} días computados) · ${single.length} franquicias`,
    entityColumnLabel: 'Equipo',
    showRank: true,
    columns: [
      { key: 'dias', label: 'Días', align: 'right', widthWeight: 0.85 },
      { key: 'reinados', label: 'Reinados', align: 'right', widthWeight: 0.85 },
      { key: 'max', label: 'Máx.', align: 'right', widthWeight: 0.85 },
      { key: 'partidos', label: isKing ? 'Def.' : 'Der.', align: 'right', widthWeight: 0.8 },
    ],
    rows,
    editorialVerdict: single[0]
      ? `${single[0].name} lidera ${isKing ? 'el Rey de la Pista' : 'la Patata Caliente'} con ${single[0].totalDays} días acumulados en ${single[0].reignsCount} ${single[0].reignsCount === 1 ? 'reinado' : 'reinados'}.`
      : undefined,
    editorialVerdictTone: isKing ? 'warning' : 'negative',
    footerNote: `RadarNBA · Ranking acumulado ${isKing ? 'Rey de la Pista' : 'Patata Caliente'} (${seasonLabel}).`,
  });
}

/**
 * 8. Historial de traspasos filtrado (PNG tabla)
 */
export async function buildLinealTransfersPng(
  payload: GameDayLinealTitlesPayload,
  transfers: Array<LinealTitleTransfer & { kind: LinealTitleKind }>,
  filterLabel: string
): Promise<{ blob: Blob; filename: string }> {
  const { seasonLabel, asOfDate } = payload;

  const rows: TableSnapshotRow[] = transfers.slice(0, 22).map((tr) => {
    const isKing = tr.kind === 'king';
    return {
      teamAbbr: tr.toAbbr,
      entityName: `${tr.fromAbbr} → ${tr.toAbbr}`,
      entitySubtext: `${tr.toName}`,
      cells: {
        fecha: { text: formatShortDateEs(tr.date), tone: 'muted' },
        titulo: {
          text: `${isKing ? 'Rey' : 'Patata'} #${tr.transferNumber}`,
          tone: isKing ? 'warning' : 'negative',
        },
        marcador: {
          text: `${tr.awayAbbr} ${tr.awayScore}-${tr.homeScore} ${tr.homeAbbr}`,
          tone: 'neutral',
        },
        saliente: {
          text: `${tr.outgoingReignDays}d · ${tr.outgoingReignGames} ${isKing ? 'def' : 'der'}`,
          tone: 'muted',
        },
      },
    };
  });

  return buildTableSnapshotBlob({
    filename: `radarnba-traspasos-rey-patata-${asOfDate}.png`,
    categoryTag: `HISTORIAL DE TRASPASOS · ${seasonLabel}`,
    title: `Cambios de dueño · ${filterLabel}`,
    subtitle: `${transfers.length} traspasos registrados hasta el ${formatShortDateEs(asOfDate)}${transfers.length > 22 ? ' (mostrando los 22 más recientes)' : ''}`,
    entityColumnLabel: 'Traspaso',
    showRank: false,
    columns: [
      { key: 'fecha', label: 'Fecha', align: 'left', widthWeight: 0.8 },
      { key: 'titulo', label: 'Título', align: 'left', widthWeight: 0.95 },
      { key: 'marcador', label: 'Marcador', align: 'right', widthWeight: 1.25 },
      { key: 'saliente', label: 'Saliente', align: 'right', widthWeight: 1.05 },
    ],
    rows,
    footerNote: `RadarNBA · Historial de traspasos Rey y Patata (${seasonLabel}).`,
  });
}
