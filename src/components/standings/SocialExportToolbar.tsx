import { useEffect, useState } from 'react';
import {
  Check,
  Loader2,
  Monitor,
  Moon,
  Smartphone,
  Sun,
  SunMoon,
} from 'lucide-react';
import {
  EXPORT_COLOR_MODE_EVENT,
  cycleExportColorMode,
  downloadPngBlob,
  getExportColorMode,
  setExportColorMode,
  type ExportColorMode,
} from '../../utils/exportImageCard';
import {
  buildSocialCardSnapshotBlob,
  type SocialCardExportConfig,
  type SocialExportFormat,
} from '../../utils/exportSocialCard';

interface SocialExportToolbarProps {
  onBuildConfig: (format: SocialExportFormat) => SocialCardExportConfig;
  disabled?: boolean;
}

export function SocialExportToolbar({
  onBuildConfig,
  disabled = false,
}: SocialExportToolbarProps) {
  const [busyFormat, setBusyFormat] = useState<SocialExportFormat | null>(null);
  const [doneFormat, setDoneFormat] = useState<SocialExportFormat | null>(null);
  const [exportTheme, setExportTheme] = useState<ExportColorMode>(() =>
    getExportColorMode()
  );

  useEffect(() => {
    const handleSync = () => setExportTheme(getExportColorMode());
    window.addEventListener(EXPORT_COLOR_MODE_EVENT, handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener(EXPORT_COLOR_MODE_EVENT, handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  const handleCycleTheme = () => {
    const next = cycleExportColorMode(exportTheme);
    setExportTheme(next);
    setExportColorMode(next);
  };

  const handleExport = async (format: SocialExportFormat) => {
    if (disabled || busyFormat) return;
    setBusyFormat(format);
    try {
      const cfg = onBuildConfig(format);
      const { blob, filename } = await buildSocialCardSnapshotBlob({
        ...cfg,
        colorMode: cfg.colorMode ?? exportTheme,
      });
      downloadPngBlob(blob, filename);
      setDoneFormat(format);
      window.setTimeout(() => setDoneFormat(null), 2200);
    } catch {
      // Ignore export error gracefully
    } finally {
      setBusyFormat(null);
    }
  };

  const themeTooltip =
    exportTheme === 'auto'
      ? 'Tema tarjeta PNG: Automático (sigue el tema actual). Clic para forzar Claro Editorial Paper.'
      : exportTheme === 'light'
      ? 'Tema tarjeta PNG: Claro (Editorial Paper). Clic para forzar Oscuro.'
      : 'Tema tarjeta PNG: Oscuro. Clic para volver a Automático.';

  return (
    <div className="inline-flex items-center rounded-lg overflow-hidden border border-[#1E293B] bg-[#0B1120] shrink-0">
      <button
        type="button"
        disabled={disabled || busyFormat !== null}
        onClick={() => void handleExport('9:16')}
        title="Exportar tarjeta vertical 9:16 (1080×1920) lista para Stories de Instagram, WhatsApp o TikTok"
        className="min-h-[34px] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:text-white hover:bg-[#182338] disabled:opacity-45 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
      >
        {busyFormat === '9:16' ? (
          <Loader2 className="w-3.5 h-3.5 text-orange-400 animate-spin shrink-0" />
        ) : doneFormat === '9:16' ? (
          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        )}
        <span className="font-mono tabular-nums">9:16</span>
      </button>
      <button
        type="button"
        disabled={disabled || busyFormat !== null}
        onClick={() => void handleExport('16:9')}
        title="Exportar tarjeta panorámica 16:9 (1920×1080) lista para X/Twitter, YouTube o presentaciones"
        className="min-h-[34px] px-2.5 py-1.5 border-l border-[#1E293B] text-xs font-medium text-slate-200 hover:text-white hover:bg-[#182338] disabled:opacity-45 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
      >
        {busyFormat === '16:9' ? (
          <Loader2 className="w-3.5 h-3.5 text-orange-400 animate-spin shrink-0" />
        ) : doneFormat === '16:9' ? (
          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        ) : (
          <Monitor className="w-3.5 h-3.5 text-sky-400 shrink-0" />
        )}
        <span className="font-mono tabular-nums">16:9</span>
      </button>
      <button
        type="button"
        disabled={disabled || busyFormat !== null}
        onClick={handleCycleTheme}
        title={themeTooltip}
        aria-label={themeTooltip}
        className={`min-h-[34px] px-2 py-1.5 border-l border-[#1E293B] text-[11px] font-medium transition-colors disabled:opacity-45 inline-flex items-center gap-1 whitespace-nowrap ${
          exportTheme === 'light'
            ? 'bg-amber-500/15 text-amber-300 hover:bg-amber-500/20'
            : exportTheme === 'dark'
            ? 'bg-sky-500/12 text-sky-300 hover:bg-sky-500/20'
            : 'text-slate-400 hover:bg-[#182338] hover:text-slate-200'
        }`}
      >
        {exportTheme === 'light' ? (
          <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        ) : exportTheme === 'dark' ? (
          <Moon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
        ) : (
          <SunMoon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        )}
        <span className="hidden sm:inline font-mono text-[10px]">
          {exportTheme === 'light'
            ? 'Claro'
            : exportTheme === 'dark'
            ? 'Osc.'
            : 'Auto'}
        </span>
      </button>
    </div>
  );
}
