import {
  RADARNBA_SIGNATURE_DOMAIN,
  getExportEditorialVerdictEnabled,
  resolveEffectiveExportColorMode,
  type ExportColorMode,
} from './exportImageCard';
import { NBA_TEAMS_MAP, getTeamLogoUrls } from './teamLogos';

export type SocialExportFormat = '9:16' | '16:9';

export interface SocialExportMetricRow {
  rank?: string;
  teamAbbr?: string;
  label: string;
  sublabel?: string;
  primaryValue: string;
  secondaryValue?: string;
  accent?: 'emerald' | 'amber' | 'rose' | 'sky' | 'neutral';
}

export interface SocialCardH2HPlayer {
  name: string;
  teamAbbr: string;
  headshotUrl?: string;
  overallRating: number;
  statLine: string;
  roleLabel?: string;
}

export interface SocialCardH2HDuelConfig {
  playerA: SocialCardH2HPlayer;
  playerB: SocialCardH2HPlayer;
  axes: Array<{ label: string; scoreA: number; scoreB: number }>;
  scoreSummary?: string;
}

export interface SocialCardTradeSideConfig {
  teamAbbr: string;
  teamName: string;
  preTierLabel: string;
  postTierLabel: string;
  tierChanged: boolean;
  salaryDeltaText: string;
  salaryDeltaAccent?: 'emerald' | 'amber' | 'rose' | 'neutral';
  statusLabel: string;
  isValid: boolean;
  incomingLines: string[];
  outgoingSummary: string;
}

export interface SocialCardExportConfig {
  format: SocialExportFormat;
  filename: string;
  kicker: string;
  title: string;
  subtitle?: string;
  highlightLeft?: { label: string; value: string; sub?: string; color?: string };
  highlightRight?: { label: string; value: string; sub?: string; color?: string };
  rows: SocialExportMetricRow[];
  h2hDuel?: SocialCardH2HDuelConfig;
  tradeSides?: SocialCardTradeSideConfig[];
  editorialVerdict?: string;
  footerLeft?: string;
  colorMode?: ExportColorMode;
}

const DARK_ACCENT_HEX: Record<NonNullable<SocialExportMetricRow['accent']>, string> = {
  emerald: '#34D399',
  amber: '#FBBF24',
  rose: '#FB7185',
  sky: '#38BDF8',
  neutral: '#E2E8F0',
};

const LIGHT_ACCENT_HEX: Record<NonNullable<SocialExportMetricRow['accent']>, string> = {
  emerald: '#047857',
  amber: '#B45309',
  rose: '#BE123C',
  sky: '#0369A1',
  neutral: '#0F172A',
};

function calibrateHighlightColorForLight(raw?: string): string {
  if (!raw) return '#0F172A';
  const norm = raw.trim().toLowerCase();
  if (norm === '#f8fafc' || norm === '#f1f5f9' || norm === '#ffffff') return '#0F172A';
  if (norm === '#34d399' || norm === '#10b981') return '#047857';
  if (norm === '#fbbf24' || norm === '#f59e0b') return '#B45309';
  if (norm === '#fb923c' || norm === '#f97316') return '#C2410C';
  if (norm === '#38bdf8' || norm === '#0ea5e9') return '#0369A1';
  if (norm === '#fb7185' || norm === '#f43f5e') return '#BE123C';
  return raw;
}

async function loadImageSafe(url?: string, timeoutMs = 1600): Promise<HTMLImageElement | null> {
  if (!url) return null;
  return new Promise<HTMLImageElement | null>((resolve) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), timeoutMs);
    el.onload = () => {
      window.clearTimeout(timer);
      resolve(el);
    };
    el.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    el.src = url;
  });
}

async function loadTeamLogoImage(abbr?: string): Promise<HTMLImageElement | null> {
  if (!abbr) return null;
  const logoMeta = getTeamLogoUrls(abbr);
  const urls = [logoMeta.primarySvg, logoMeta.espnPng].filter(Boolean);
  for (const url of urls) {
    const img = await loadImageSafe(url, 1600);
    if (img) return img;
  }
  return null;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'NBA';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

function drawCircularAvatar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  img: HTMLImageElement | null,
  fallbackName: string,
  ringColor: string,
  isLight: boolean
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = isLight ? '#E2E8F0' : '#1E293B';
  ctx.fill();
  ctx.clip();

  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const aspect = img.naturalWidth / img.naturalHeight;
    let drawW = radius * 2;
    let drawH = radius * 2;
    if (aspect > 1) {
      drawW = drawH * aspect;
    } else {
      drawH = drawW / aspect;
    }
    ctx.drawImage(img, cx - drawW / 2, cy - drawH / 2 + radius * 0.06, drawW, drawH);
  } else {
    ctx.font = `800 ${Math.round(radius * 0.62)}px "Outfit", system-ui, sans-serif`;
    ctx.fillStyle = isLight ? '#334155' : '#CBD5E1';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(getInitials(fallbackName), cx, cy + 2);
  }
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
}

function drawSixAxisRadar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  axes: Array<{ label: string; scoreA: number; scoreB: number }>,
  isLight: boolean
) {
  const safeAxes = axes.slice(0, 6);
  if (safeAxes.length < 3) return;
  const count = safeAxes.length;

  const gridStroke = isLight ? 'rgba(100, 116, 139, 0.28)' : 'rgba(148, 163, 184, 0.22)';
  const labelColor = isLight ? '#334155' : '#CBD5E1';
  const strokeA = isLight ? '#EA580C' : '#F97316';
  const fillA = isLight ? 'rgba(234, 88, 12, 0.22)' : 'rgba(249, 115, 22, 0.28)';
  const strokeB = isLight ? '#0284C7' : '#38BDF8';
  const fillB = isLight ? 'rgba(2, 132, 199, 0.20)' : 'rgba(56, 189, 248, 0.25)';

  // Concentric rings
  [0.33, 0.66, 1].forEach((level) => {
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / count;
      const px = cx + Math.cos(angle) * radius * level;
      const py = cy + Math.sin(angle) * radius * level;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = gridStroke;
    ctx.lineWidth = level === 1 ? 2 : 1.25;
    ctx.stroke();
  });

  // Spokes + axis labels
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillStyle = labelColor;
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / count;
    const ox = cx + Math.cos(angle) * radius;
    const oy = cy + Math.sin(angle) * radius;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ox, oy);
    ctx.strokeStyle = gridStroke;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    const lx = cx + Math.cos(angle) * (radius + 26);
    const ly = cy + Math.sin(angle) * (radius + 24);
    ctx.textAlign =
      Math.cos(angle) > 0.25 ? 'left' : Math.cos(angle) < -0.25 ? 'right' : 'center';
    ctx.textBaseline =
      Math.sin(angle) > 0.4 ? 'top' : Math.sin(angle) < -0.4 ? 'bottom' : 'middle';
    ctx.fillText(safeAxes[i].label, lx, ly);
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  const drawPolygon = (scores: number[], fill: string, stroke: string) => {
    ctx.beginPath();
    scores.forEach((raw, i) => {
      const norm = Math.max(0.12, Math.min(1, raw / 100));
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / count;
      const px = cx + Math.cos(angle) * radius * norm;
      const py = cy + Math.sin(angle) * radius * norm;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3;
    ctx.stroke();

    // Vertex dots
    scores.forEach((raw, i) => {
      const norm = Math.max(0.12, Math.min(1, raw / 100));
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / count;
      const px = cx + Math.cos(angle) * radius * norm;
      const py = cy + Math.sin(angle) * radius * norm;
      ctx.beginPath();
      ctx.arc(px, py, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = stroke;
      ctx.fill();
    });
  };

  drawPolygon(
    safeAxes.map((a) => a.scoreB),
    fillB,
    strokeB
  );
  drawPolygon(
    safeAxes.map((a) => a.scoreA),
    fillA,
    strokeA
  );
}

/**
 * Generates high-resolution 9:16 (1080x1920 Stories/Mobile) or 16:9 (1920x1080 X/YouTube) PNG cards
 * in either Dark or Editorial Paper Light theme. Supports generic metric rows, H2H 1v1 (avatars + radar),
 * and multi-team Trade Machine CBA breakdowns.
 */
export async function buildSocialCardSnapshotBlob(
  config: SocialCardExportConfig
): Promise<{ blob: Blob; filename: string }> {
  const isVertical = config.format === '9:16';
  const width = isVertical ? 1080 : 1920;
  const height = isVertical ? 1920 : 1080;
  const isLight = resolveEffectiveExportColorMode(config.colorMode) === 'light';
  const accentHexMap = isLight ? LIGHT_ACCENT_HEX : DARK_ACCENT_HEX;

  const colors = isLight
    ? {
        bgStart: '#FFFFFF',
        bgMid: '#F8FAFC',
        bgEnd: '#F1F5F9',
        brandLeft: '#0F172A',
        brandRight: '#D97706',
        formatTag: '#64748B',
        kicker: '#C2410C',
        title: '#0F172A',
        subtitle: '#475569',
        cardBg: '#FFFFFF',
        cardBorder: '#E2E8F0',
        rowBg: '#FFFFFF',
        rowBgAlt: '#F8FAFC',
        rowBorder: '#E2E8F0',
        rank: '#64748B',
        rowTitle: '#0F172A',
        rowSub: '#64748B',
        highlightSub: '#475569',
        verdictBg: '#FFFFFF',
        verdictBorder: 'rgba(234, 88, 12, 0.42)',
        verdictLabel: '#C2410C',
        verdictText: '#0F172A',
        footerLeft: '#64748B',
        footerDomain: '#C2410C',
        orangeAccent: '#EA580C',
        skyAccent: '#0284C7',
        emeraldAccent: '#047857',
        roseAccent: '#BE123C',
        subtleFill: '#F1F5F9',
      }
    : {
        bgStart: '#070D19',
        bgMid: '#0B1324',
        bgEnd: '#0F172A',
        brandLeft: '#F8FAFC',
        brandRight: '#FBBF24',
        formatTag: '#94A3B8',
        kicker: '#FB923C',
        title: '#F8FAFC',
        subtitle: '#94A3B8',
        cardBg: '#131C2E',
        cardBorder: '#1E293B',
        rowBg: '#111A2C',
        rowBgAlt: '#111A2C',
        rowBorder: '#1E293B',
        rank: '#94A3B8',
        rowTitle: '#F1F5F9',
        rowSub: '#94A3B8',
        highlightSub: '#CBD5E1',
        verdictBg: '#131C2E',
        verdictBorder: 'rgba(249, 115, 22, 0.35)',
        verdictLabel: '#FB923C',
        verdictText: '#E2E8F0',
        footerLeft: '#64748B',
        footerDomain: '#FBBF24',
        orangeAccent: '#F97316',
        skyAccent: '#38BDF8',
        emeraldAccent: '#34D399',
        roseAccent: '#FB7185',
        subtleFill: '#0B1120',
      };

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo de exportación.');
  }

  // Preload unique team logos (rows + h2h + tradeSides) & optional H2H player headshots
  const uniqueAbbrs = Array.from(
    new Set(
      [
        ...config.rows.map((r) => r.teamAbbr),
        ...(config.tradeSides ? config.tradeSides.map((s) => s.teamAbbr) : []),
        ...(config.h2hDuel
          ? [config.h2hDuel.playerA.teamAbbr, config.h2hDuel.playerB.teamAbbr]
          : []),
      ].filter((a): a is string => Boolean(a))
    )
  );
  const logoMap = new Map<string, HTMLImageElement | null>();
  const [avatarA, avatarB] = await Promise.all([
    config.h2hDuel ? loadImageSafe(config.h2hDuel.playerA.headshotUrl, 1600) : Promise.resolve(null),
    config.h2hDuel ? loadImageSafe(config.h2hDuel.playerB.headshotUrl, 1600) : Promise.resolve(null),
    ...uniqueAbbrs.map(async (abbr) => {
      logoMap.set(abbr, await loadTeamLogoImage(abbr));
    }),
  ]);

  // 1. Background editorial canvas
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, colors.bgStart);
  bgGrad.addColorStop(0.55, colors.bgMid);
  bgGrad.addColorStop(1, colors.bgEnd);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle top accent bar
  const accentGrad = ctx.createLinearGradient(0, 0, width, 0);
  accentGrad.addColorStop(0, isLight ? '#EA580C' : '#F97316');
  accentGrad.addColorStop(0.5, isLight ? '#D97706' : '#F59E0B');
  accentGrad.addColorStop(1, isLight ? '#0284C7' : '#38BDF8');
  ctx.fillStyle = accentGrad;
  ctx.fillRect(0, 0, width, 10);

  const padX = isVertical ? 64 : 84;
  let cursorY = isVertical ? 76 : 64;

  // 2. Top Brand Row
  ctx.font = '700 28px "Outfit", system-ui, sans-serif';
  ctx.fillStyle = colors.brandLeft;
  ctx.fillText('Radar', padX, cursorY);
  const radarW = ctx.measureText('Radar').width;
  ctx.fillStyle = colors.brandRight;
  ctx.fillText('NBA', padX + radarW, cursorY);

  ctx.font = '600 20px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = colors.formatTag;
  const formatTag = isVertical ? 'FORMATO 9:16 · MÓVIL' : 'FORMATO 16:9 · PANORÁMICO';
  const tagW = ctx.measureText(formatTag).width;
  ctx.fillText(formatTag, width - padX - tagW, cursorY);

  cursorY += isVertical ? 48 : 38;

  // 3. Kicker + Title + Subtitle
  ctx.font = '600 22px system-ui, sans-serif';
  ctx.fillStyle = colors.kicker;
  ctx.fillText(config.kicker, padX, cursorY);
  cursorY += isVertical ? 54 : 48;

  ctx.font = `800 ${isVertical ? 46 : 42}px "Outfit", system-ui, sans-serif`;
  ctx.fillStyle = colors.title;
  ctx.fillText(truncateText(ctx, config.title, width - padX * 2), padX, cursorY);
  cursorY += isVertical ? 40 : 34;

  if (config.subtitle) {
    ctx.font = '500 23px system-ui, sans-serif';
    ctx.fillStyle = colors.subtitle;
    ctx.fillText(truncateText(ctx, config.subtitle, width - padX * 2), padX, cursorY);
    cursorY += isVertical ? 42 : 30;
  } else {
    cursorY += 14;
  }

  const includeVerdict = Boolean(config.editorialVerdict && getExportEditorialVerdictEnabled());
  const footerReserve = includeVerdict ? (isVertical ? 190 : 152) : isVertical ? 92 : 76;
  const availableH = height - cursorY - footerReserve;

  const drawMetricRowsBlock = (
    rowsToDraw: SocialExportMetricRow[],
    startX: number,
    startY: number,
    blockW: number,
    blockH: number,
    allowTwoCols: boolean
  ) => {
    if (rowsToDraw.length === 0) return;
    const useTwoCols = allowTwoCols && !isVertical && rowsToDraw.length > 6;
    const maxRows = isVertical ? Math.min(rowsToDraw.length, 12) : Math.min(rowsToDraw.length, 16);
    const visibleRows = rowsToDraw.slice(0, maxRows);
    const rowsPerCol = useTwoCols ? Math.ceil(visibleRows.length / 2) : visibleRows.length;
    const rowGap = isVertical ? 14 : 11;
    const rowH = Math.min(
      isVertical ? 94 : 76,
      Math.max(52, Math.floor((blockH - rowGap * Math.max(0, rowsPerCol - 1)) / Math.max(1, rowsPerCol)))
    );
    const colGap = 24;
    const colW = useTwoCols ? (blockW - colGap) / 2 : blockW;

    visibleRows.forEach((row, idx) => {
      const colIndex = useTwoCols && idx >= rowsPerCol ? 1 : 0;
      const rowIndex = useTwoCols ? idx - colIndex * rowsPerCol : idx;
      const rx = startX + colIndex * (colW + colGap);
      const ry = startY + rowIndex * (rowH + rowGap);

      drawRoundedRect(ctx, rx, ry, colW, rowH, 14);
      ctx.fillStyle = rowIndex % 2 === 1 ? colors.rowBgAlt : colors.rowBg;
      ctx.fill();
      ctx.strokeStyle = colors.rowBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      let textX = rx + 22;

      if (row.rank) {
        ctx.font = `700 ${isVertical ? 24 : 20}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.fillStyle = colors.rank;
        ctx.fillText(row.rank, textX, ry + rowH / 2 + 8);
        textX += isVertical ? 54 : 46;
      }

      if (row.teamAbbr) {
        const logo = logoMap.get(row.teamAbbr);
        const logoSize = Math.min(rowH - 22, isVertical ? 46 : 40);
        if (logo) {
          ctx.drawImage(logo, textX, ry + (rowH - logoSize) / 2, logoSize, logoSize);
        } else {
          const meta = NBA_TEAMS_MAP[row.teamAbbr];
          drawRoundedRect(ctx, textX, ry + (rowH - logoSize) / 2, logoSize, logoSize, 8);
          ctx.fillStyle = meta?.primaryColor || '#334155';
          ctx.fill();
          ctx.font = '700 14px ui-monospace, monospace';
          ctx.fillStyle = '#F8FAFC';
          ctx.fillText(row.teamAbbr, textX + 5, ry + rowH / 2 + 5);
        }
        textX += logoSize + 16;
      }

      // Right values
      ctx.font = `800 ${isVertical ? 27 : 23}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillStyle = accentHexMap[row.accent || 'neutral'];
      const valW = ctx.measureText(row.primaryValue).width;
      const rightPad = 22;
      ctx.fillText(
        row.primaryValue,
        rx + colW - rightPad - valW,
        row.secondaryValue ? ry + rowH / 2 - 2 : ry + rowH / 2 + 9
      );

      if (row.secondaryValue) {
        ctx.font = `500 ${isVertical ? 18 : 15}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.fillStyle = colors.rowSub;
        const secW = ctx.measureText(row.secondaryValue).width;
        ctx.fillText(row.secondaryValue, rx + colW - rightPad - secW, ry + rowH / 2 + 22);
      }

      const labelMaxW = Math.max(120, rx + colW - rightPad - Math.max(valW, 130) - textX - 16);
      ctx.font = `700 ${isVertical ? 23 : 20}px system-ui, sans-serif`;
      ctx.fillStyle = colors.rowTitle;
      ctx.fillText(
        truncateText(ctx, row.label, labelMaxW),
        textX,
        row.sublabel ? ry + rowH / 2 - 2 : ry + rowH / 2 + 8
      );

      if (row.sublabel) {
        ctx.font = `500 ${isVertical ? 17 : 15}px system-ui, sans-serif`;
        ctx.fillStyle = colors.rowSub;
        ctx.fillText(truncateText(ctx, row.sublabel, labelMaxW), textX, ry + rowH / 2 + 21);
      }
    });
  };

  // 4A. H2H 1v1 Rich Renderer (Avatars + 6-Axis Radar + Key Categories)
  if (config.h2hDuel) {
    const duel = config.h2hDuel;
    const totalW = width - padX * 2;

    if (isVertical) {
      // Top Players Strip (A vs B)
      const duelCardH = 220;
      const gap = 20;
      const halfW = (totalW - gap) / 2;

      [
        { player: duel.playerA, img: avatarA, x: padX, accent: colors.orangeAccent, tag: 'ESQUINA A' },
        { player: duel.playerB, img: avatarB, x: padX + halfW + gap, accent: colors.skyAccent, tag: 'ESQUINA B' },
      ].forEach(({ player, img, x, accent, tag }) => {
        drawRoundedRect(ctx, x, cursorY, halfW, duelCardH, 18);
        ctx.fillStyle = colors.cardBg;
        ctx.fill();
        ctx.strokeStyle = colors.cardBorder;
        ctx.lineWidth = 2;
        ctx.stroke();

        // Top color stripe
        drawRoundedRect(ctx, x, cursorY, halfW, 7, 4);
        ctx.fillStyle = accent;
        ctx.fill();

        drawCircularAvatar(ctx, x + 64, cursorY + 86, 44, img, player.name, accent, isLight);

        ctx.font = '700 15px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = accent;
        ctx.fillText(`${tag} · ${player.teamAbbr}`, x + 124, cursorY + 46);

        ctx.font = '800 24px "Outfit", system-ui, sans-serif';
        ctx.fillStyle = colors.title;
        ctx.fillText(truncateText(ctx, player.name, halfW - 144), x + 124, cursorY + 78);

        ctx.font = '800 32px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = accent;
        ctx.fillText(`OVR ${player.overallRating}`, x + 124, cursorY + 118);

        ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = colors.rowTitle;
        ctx.fillText(truncateText(ctx, player.statLine, halfW - 44), x + 22, cursorY + 168);

        if (player.roleLabel) {
          ctx.font = '500 16px system-ui, sans-serif';
          ctx.fillStyle = colors.rowSub;
          ctx.fillText(truncateText(ctx, player.roleLabel, halfW - 44), x + 22, cursorY + 196);
        }
      });

      cursorY += duelCardH + 22;

      // 6-Axis Radar Card
      const radarCardH = 420;
      drawRoundedRect(ctx, padX, cursorY, totalW, radarCardH, 18);
      ctx.fillStyle = colors.cardBg;
      ctx.fill();
      ctx.strokeStyle = colors.cardBorder;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = colors.formatTag;
      ctx.fillText('RADAR COMPARATIVO 6 EJES (0–100)', padX + 28, cursorY + 38);

      if (duel.scoreSummary) {
        ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = colors.kicker;
        const sw = ctx.measureText(duel.scoreSummary).width;
        ctx.fillText(duel.scoreSummary, padX + totalW - 28 - sw, cursorY + 38);
      }

      drawSixAxisRadar(ctx, padX + totalW / 2, cursorY + 230, 134, duel.axes, isLight);
      cursorY += radarCardH + 22;

      // Metric comparison rows underneath
      const remH = Math.max(180, height - cursorY - footerReserve);
      drawMetricRowsBlock(config.rows.slice(0, 6), padX, cursorY, totalW, remH, false);
    } else {
      // 16:9 Widescreen Layout: Left = Players + Radar, Right = Top H2H Categories
      const colGap = 32;
      const leftW = 810;
      const rightW = totalW - leftW - colGap;
      const panelH = availableH;

      // Left Panel: Dual Players + 6-Axis Radar
      drawRoundedRect(ctx, padX, cursorY, leftW, panelH, 20);
      ctx.fillStyle = colors.cardBg;
      ctx.fill();
      ctx.strokeStyle = colors.cardBorder;
      ctx.lineWidth = 2;
      ctx.stroke();

      const headerH = 158;
      const halfL = leftW / 2;
      [
        { player: duel.playerA, img: avatarA, x: padX, accent: colors.orangeAccent },
        { player: duel.playerB, img: avatarB, x: padX + halfL, accent: colors.skyAccent },
      ].forEach(({ player, img, x, accent }) => {
        drawCircularAvatar(ctx, x + 64, cursorY + 74, 42, img, player.name, accent, isLight);

        ctx.font = '700 15px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = accent;
        ctx.fillText(`${player.teamAbbr} · OVR ${player.overallRating}`, x + 120, cursorY + 48);

        ctx.font = '800 22px "Outfit", system-ui, sans-serif';
        ctx.fillStyle = colors.title;
        ctx.fillText(truncateText(ctx, player.name, halfL - 136), x + 120, cursorY + 78);

        ctx.font = '600 16px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = colors.rowSub;
        ctx.fillText(truncateText(ctx, player.statLine, halfL - 136), x + 120, cursorY + 106);

        if (player.roleLabel) {
          ctx.font = '500 14px system-ui, sans-serif';
          ctx.fillStyle = colors.formatTag;
          ctx.fillText(truncateText(ctx, player.roleLabel, halfL - 136), x + 120, cursorY + 130);
        }
      });

      // Divider line inside left card
      ctx.beginPath();
      ctx.moveTo(padX + 24, cursorY + headerH);
      ctx.lineTo(padX + leftW - 24, cursorY + headerH);
      ctx.strokeStyle = colors.cardBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const radarCenterY = cursorY + headerH + (panelH - headerH) / 2 + 4;
      const radarRadius = Math.min(168, (panelH - headerH) / 2 - 48);
      drawSixAxisRadar(ctx, padX + leftW / 2, radarCenterY, radarRadius, duel.axes, isLight);

      // Right Panel: Top H2H Categories
      drawMetricRowsBlock(
        config.rows.slice(0, 7),
        padX + leftW + colGap,
        cursorY,
        rightW,
        panelH,
        false
      );
    }
  } else if (config.tradeSides && config.tradeSides.length > 0) {
    // 4B. Multi-Team Trade Machine Renderer
    if (config.highlightLeft && config.highlightRight) {
      const stripH = isVertical ? 132 : 104;
      const gap = 22;
      const boxW = (width - padX * 2 - gap) / 2;
      [
        { item: config.highlightLeft, x: padX },
        { item: config.highlightRight, x: padX + boxW + gap },
      ].forEach(({ item, x }) => {
        drawRoundedRect(ctx, x, cursorY, boxW, stripH, 16);
        ctx.fillStyle = colors.cardBg;
        ctx.fill();
        ctx.strokeStyle = colors.cardBorder;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.font = '600 18px system-ui, sans-serif';
        ctx.fillStyle = colors.formatTag;
        ctx.fillText(item.label, x + 24, cursorY + 34);

        ctx.font = `800 ${isVertical ? 38 : 34}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.fillStyle = isLight
          ? calibrateHighlightColorForLight(item.color)
          : item.color || '#F8FAFC';
        ctx.fillText(truncateText(ctx, item.value, boxW - 48), x + 24, cursorY + (isVertical ? 84 : 74));

        if (item.sub) {
          ctx.font = '500 17px system-ui, sans-serif';
          ctx.fillStyle = colors.highlightSub;
          ctx.fillText(truncateText(ctx, item.sub, boxW - 48), x + 24, cursorY + stripH - 16);
        }
      });
      cursorY += stripH + (isVertical ? 24 : 20);
    }

    const sides = config.tradeSides.slice(0, 4);
    const remH = Math.max(240, height - cursorY - footerReserve);
    const totalW = width - padX * 2;
    const cols = isVertical ? (sides.length >= 4 ? 2 : 1) : sides.length === 3 ? 3 : 2;
    const rowsCount = Math.ceil(sides.length / cols);
    const gapX = 22;
    const gapY = 20;
    const cardW = (totalW - gapX * (cols - 1)) / cols;
    const cardH = (remH - gapY * (rowsCount - 1)) / rowsCount;

    sides.forEach((side, idx) => {
      const colIdx = idx % cols;
      const rowIdx = Math.floor(idx / cols);
      const sx = padX + colIdx * (cardW + gapX);
      const sy = cursorY + rowIdx * (cardH + gapY);

      drawRoundedRect(ctx, sx, sy, cardW, cardH, 18);
      ctx.fillStyle = colors.cardBg;
      ctx.fill();
      ctx.strokeStyle = side.isValid ? colors.cardBorder : colors.roseAccent;
      ctx.lineWidth = side.isValid ? 2 : 2.5;
      ctx.stroke();

      // Team Header
      const logo = logoMap.get(side.teamAbbr);
      const logoSize = 46;
      if (logo) {
        ctx.drawImage(logo, sx + 22, sy + 20, logoSize, logoSize);
      } else {
        const meta = NBA_TEAMS_MAP[side.teamAbbr];
        drawRoundedRect(ctx, sx + 22, sy + 20, logoSize, logoSize, 10);
        ctx.fillStyle = meta?.primaryColor || '#334155';
        ctx.fill();
        ctx.font = '700 15px ui-monospace, monospace';
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(side.teamAbbr, sx + 28, sy + 49);
      }

      // Status pill (right)
      ctx.font = '700 15px ui-monospace, SFMono-Regular, Menlo, monospace';
      const statusW = ctx.measureText(side.statusLabel).width + 20;
      drawRoundedRect(ctx, sx + cardW - 22 - statusW, sy + 24, statusW, 30, 8);
      ctx.fillStyle = side.isValid
        ? isLight
          ? 'rgba(4, 120, 87, 0.12)'
          : 'rgba(16, 185, 129, 0.16)'
        : isLight
        ? 'rgba(190, 18, 60, 0.12)'
        : 'rgba(244, 63, 94, 0.18)';
      ctx.fill();
      ctx.fillStyle = side.isValid ? colors.emeraldAccent : colors.roseAccent;
      ctx.fillText(side.statusLabel, sx + cardW - 22 - statusW + 10, sy + 44);

      const titleMaxW = Math.max(100, cardW - 22 - logoSize - 14 - statusW - 32);
      ctx.font = '800 23px "Outfit", system-ui, sans-serif';
      ctx.fillStyle = colors.title;
      ctx.fillText(truncateText(ctx, `${side.teamAbbr} · ${side.teamName}`, titleMaxW), sx + 80, sy + 42);

      ctx.font = '600 16px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = accentHexMap[side.salaryDeltaAccent || 'neutral'];
      ctx.fillText(`Delta 26-27: ${side.salaryDeltaText}`, sx + 80, sy + 65);

      // CBA Pre -> Post transition bar
      const barY = sy + 82;
      drawRoundedRect(ctx, sx + 22, barY, cardW - 44, 42, 10);
      ctx.fillStyle = colors.subtleFill;
      ctx.fill();
      ctx.font = '700 16px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = colors.rowSub;
      ctx.fillText('CBA:', sx + 36, barY + 27);
      ctx.fillStyle = side.tierChanged ? colors.kicker : colors.rowTitle;
      const tierLine = `${side.preTierLabel}  →  ${side.postTierLabel}`;
      ctx.fillText(truncateText(ctx, tierLine, cardW - 130), sx + 92, barY + 27);

      // Incoming assets list
      let listY = barY + 68;
      ctx.font = '700 14px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = colors.emeraldAccent;
      ctx.fillText('RECIBE', sx + 24, listY);
      listY += 26;

      const maxLines = Math.max(2, Math.floor((sy + cardH - 46 - listY) / 30));
      const lines =
        side.incomingLines.length > 0
          ? side.incomingLines.slice(0, maxLines)
          : ['Sin activos entrantes'];

      lines.forEach((line) => {
        ctx.font = '600 19px system-ui, sans-serif';
        ctx.fillStyle = colors.rowTitle;
        ctx.fillText(truncateText(ctx, `+ ${line}`, cardW - 48), sx + 24, listY);
        listY += 30;
      });

      if (side.incomingLines.length > maxLines) {
        ctx.font = '600 16px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = colors.formatTag;
        ctx.fillText(`+${side.incomingLines.length - maxLines} activo(s) más`, sx + 24, listY);
      }

      // Outgoing footer line
      ctx.font = '500 15px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = colors.rowSub;
      ctx.fillText(
        truncateText(ctx, `Envía: ${side.outgoingSummary}`, cardW - 48),
        sx + 24,
        sy + cardH - 18
      );
    });
  } else {
    // 4C. Default Dual Highlight Strip + Metric Rows (Standings, Playoffs, MyNBA)
    if (config.highlightLeft && config.highlightRight) {
      const stripH = isVertical ? 148 : 118;
      const gap = 24;
      const boxW = (width - padX * 2 - gap) / 2;

      [
        { item: config.highlightLeft, x: padX },
        { item: config.highlightRight, x: padX + boxW + gap },
      ].forEach(({ item, x }) => {
        drawRoundedRect(ctx, x, cursorY, boxW, stripH, 18);
        ctx.fillStyle = colors.cardBg;
        ctx.fill();
        ctx.strokeStyle = colors.cardBorder;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.font = '600 20px system-ui, sans-serif';
        ctx.fillStyle = colors.formatTag;
        ctx.fillText(item.label, x + 28, cursorY + 38);

        ctx.font = `800 ${isVertical ? 46 : 40}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.fillStyle = isLight
          ? calibrateHighlightColorForLight(item.color)
          : item.color || '#F8FAFC';
        ctx.fillText(item.value, x + 28, cursorY + (isVertical ? 96 : 84));

        if (item.sub) {
          ctx.font = '500 19px system-ui, sans-serif';
          ctx.fillStyle = colors.highlightSub;
          ctx.fillText(truncateText(ctx, item.sub, boxW - 56), x + 28, cursorY + stripH - 18);
        }
      });

      cursorY += stripH + (isVertical ? 34 : 26);
    }

    const remH = Math.max(200, height - cursorY - footerReserve);
    drawMetricRowsBlock(config.rows, padX, cursorY, width - padX * 2, remH, true);
  }

  // 6. Optional Editorial Verdict Box + Signature Footer
  if (includeVerdict && config.editorialVerdict) {
    const vH = isVertical ? 94 : 76;
    const vY = height - footerReserve + 18;
    drawRoundedRect(ctx, padX, vY, width - padX * 2, vH, 14);
    ctx.fillStyle = colors.verdictBg;
    ctx.fill();
    ctx.strokeStyle = colors.verdictBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = '700 16px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = colors.verdictLabel;
    ctx.fillText('VEREDICTO EDITORIAL · RADARNBA', padX + 24, vY + 30);

    ctx.font = `600 ${isVertical ? 22 : 20}px system-ui, sans-serif`;
    ctx.fillStyle = colors.verdictText;
    ctx.fillText(
      truncateText(ctx, config.editorialVerdict, width - padX * 2 - 48),
      padX + 24,
      vY + (isVertical ? 68 : 58)
    );
  }

  // Signature Footer
  const footerY = height - 34;
  ctx.font = '500 18px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = colors.footerLeft;
  ctx.fillText(config.footerLeft || 'Datos oficiales NBA · RadarNBA', padX, footerY);

  ctx.fillStyle = colors.footerDomain;
  const sigW = ctx.measureText(RADARNBA_SIGNATURE_DOMAIN).width;
  ctx.fillText(RADARNBA_SIGNATURE_DOMAIN, width - padX - sigW, footerY);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('No se pudo generar la imagen PNG.'))),
      'image/png',
      0.95
    );
  });

  return { blob, filename: config.filename };
}
