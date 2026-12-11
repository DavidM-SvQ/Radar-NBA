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

export interface SocialCardExportConfig {
  format: SocialExportFormat;
  filename: string;
  kicker: string;
  title: string;
  subtitle?: string;
  highlightLeft?: { label: string; value: string; sub?: string; color?: string };
  highlightRight?: { label: string; value: string; sub?: string; color?: string };
  rows: SocialExportMetricRow[];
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

async function loadTeamLogoImage(abbr?: string): Promise<HTMLImageElement | null> {
  if (!abbr) return null;
  const logoMeta = getTeamLogoUrls(abbr);
  const urls = [logoMeta.primarySvg, logoMeta.espnPng].filter(Boolean);
  for (const url of urls) {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      const timer = window.setTimeout(() => resolve(null), 1600);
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

/**
 * Generates high-resolution 9:16 (1080x1920 Stories/Mobile) or 16:9 (1920x1080 X/YouTube) PNG cards
 * in either Dark or Editorial Paper Light theme.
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
      };

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo de exportación.');
  }

  // Preload unique team logos
  const uniqueAbbrs = Array.from(
    new Set(config.rows.map((r) => r.teamAbbr).filter((a): a is string => Boolean(a)))
  );
  const logoMap = new Map<string, HTMLImageElement | null>();
  await Promise.all(
    uniqueAbbrs.map(async (abbr) => {
      logoMap.set(abbr, await loadTeamLogoImage(abbr));
    })
  );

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

  ctx.font = `800 ${isVertical ? 48 : 44}px "Outfit", system-ui, sans-serif`;
  ctx.fillStyle = colors.title;
  ctx.fillText(truncateText(ctx, config.title, width - padX * 2), padX, cursorY);
  cursorY += isVertical ? 40 : 34;

  if (config.subtitle) {
    ctx.font = '500 24px system-ui, sans-serif';
    ctx.fillStyle = colors.subtitle;
    ctx.fillText(truncateText(ctx, config.subtitle, width - padX * 2), padX, cursorY);
    cursorY += isVertical ? 44 : 34;
  } else {
    cursorY += 14;
  }

  // 4. Optional Dual Highlight Strip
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

  // 5. Data Rows (1 column on 9:16, 2 columns on 16:9 when > 6 rows)
  const includeVerdict = Boolean(config.editorialVerdict && getExportEditorialVerdictEnabled());
  const footerReserve = includeVerdict ? (isVertical ? 190 : 152) : isVertical ? 92 : 76;
  const availableH = height - cursorY - footerReserve;

  const useTwoCols = !isVertical && config.rows.length > 6;
  const maxRows = isVertical ? Math.min(config.rows.length, 12) : Math.min(config.rows.length, 16);
  const visibleRows = config.rows.slice(0, maxRows);
  const rowsPerCol = useTwoCols ? Math.ceil(visibleRows.length / 2) : visibleRows.length;
  const rowGap = isVertical ? 14 : 12;
  const rowH = Math.min(
    isVertical ? 98 : 78,
    Math.max(54, Math.floor((availableH - rowGap * Math.max(0, rowsPerCol - 1)) / Math.max(1, rowsPerCol)))
  );
  const colGap = 24;
  const colW = useTwoCols ? (width - padX * 2 - colGap) / 2 : width - padX * 2;

  visibleRows.forEach((row, idx) => {
    const colIndex = useTwoCols && idx >= rowsPerCol ? 1 : 0;
    const rowIndex = useTwoCols ? idx - colIndex * rowsPerCol : idx;
    const rx = padX + colIndex * (colW + colGap);
    const ry = cursorY + rowIndex * (rowH + rowGap);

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
    ctx.font = `800 ${isVertical ? 28 : 24}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = accentHexMap[row.accent || 'neutral'];
    const valW = ctx.measureText(row.primaryValue).width;
    const rightPad = 24;
    ctx.fillText(
      row.primaryValue,
      rx + colW - rightPad - valW,
      row.secondaryValue ? ry + rowH / 2 - 2 : ry + rowH / 2 + 9
    );

    if (row.secondaryValue) {
      ctx.font = `500 ${isVertical ? 19 : 16}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillStyle = colors.rowSub;
      const secW = ctx.measureText(row.secondaryValue).width;
      ctx.fillText(row.secondaryValue, rx + colW - rightPad - secW, ry + rowH / 2 + 23);
    }

    const labelMaxW = Math.max(120, rx + colW - rightPad - Math.max(valW, 130) - textX - 18);
    ctx.font = `700 ${isVertical ? 24 : 21}px system-ui, sans-serif`;
    ctx.fillStyle = colors.rowTitle;
    ctx.fillText(
      truncateText(ctx, row.label, labelMaxW),
      textX,
      row.sublabel ? ry + rowH / 2 - 2 : ry + rowH / 2 + 8
    );

    if (row.sublabel) {
      ctx.font = `500 ${isVertical ? 18 : 15}px system-ui, sans-serif`;
      ctx.fillStyle = colors.rowSub;
      ctx.fillText(truncateText(ctx, row.sublabel, labelMaxW), textX, ry + rowH / 2 + 22);
    }
  });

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
