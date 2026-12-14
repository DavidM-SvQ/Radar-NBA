import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  Moon,
  Palette,
  Rows3,
  Rows4,
  Save,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import { useThemeStyle, type ThemeStyle } from '../../context/ThemeStyleContext';
import { useColorMode, type ColorMode } from '../../context/ColorModeContext';
import {
  useVisualDensity,
  type VisualDensity,
} from '../../context/VisualDensityContext';
import type { SeasonMode } from '../../types/nba';
import {
  fetchAdminWebFeatureFlags,
  updateAdminWebFeatureFlags,
} from '../../utils/adminAuthClient';

interface AdminWebAppearancePanelProps {
  onLockSession: () => void;
  seasonMode?: SeasonMode;
  onSeasonModeChange?: (mode: SeasonMode) => void;
  showHeroicBadges?: boolean;
  onHeroicBadgesChange?: (enabled: boolean) => void;
}

function normalizeSingleSeason(raw?: SeasonMode | string): '2027' | '2026' | '2025' | '2024' {
  const first = String(raw || '2027').split(/[,+]/)[0]?.trim();
  if (first === '2026' || first === '2025' || first === '2024') return first;
  return '2027';
}

function formatUpdatedTimestamp(ts: number): string {
  if (!ts || ts <= 0) return 'Sincronizado con el servidor';
  try {
    const dt = new Date(ts);
    return `Actualizado ${dt.toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'short',
    })} · ${dt.toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  } catch {
    return 'Configuración personalizada activa';
  }
}

export function AdminWebAppearancePanel({
  onLockSession,
  seasonMode,
  onSeasonModeChange,
  showHeroicBadges = false,
  onHeroicBadgesChange,
}: AdminWebAppearancePanelProps) {
  const { themeStyle, setThemeStyle } = useThemeStyle();
  const { serverDefaultColorMode, setColorMode, applyServerDefaultColorMode } =
    useColorMode();
  const { serverDefaultDensity, setDensity, applyServerDefaultDensity } =
    useVisualDensity();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [saved, setSaved] = useState<{
    themeStyle: ThemeStyle;
    defaultVisualDensity: VisualDensity;
    defaultColorMode: ColorMode;
    showHeroicBadges: boolean;
    defaultSeasonMode: '2027' | '2026' | '2025' | '2024';
    updatedAt: number;
  }>(() => ({
    themeStyle,
    defaultVisualDensity: serverDefaultDensity,
    defaultColorMode: serverDefaultColorMode,
    showHeroicBadges: Boolean(showHeroicBadges),
    defaultSeasonMode: normalizeSingleSeason(seasonMode),
    updatedAt: 0,
  }));

  const [draftThemeStyle, setDraftThemeStyle] = useState<ThemeStyle>(themeStyle);
  const [draftVisualDensity, setDraftVisualDensity] =
    useState<VisualDensity>(serverDefaultDensity);
  const [draftColorMode, setDraftColorMode] = useState<ColorMode>(
    serverDefaultColorMode
  );
  const [draftShowHeroicBadges, setDraftShowHeroicBadges] = useState<boolean>(
    Boolean(showHeroicBadges)
  );
  const [draftSeasonMode, setDraftSeasonMode] = useState<
    '2027' | '2026' | '2025' | '2024'
  >(() => normalizeSingleSeason(seasonMode));

  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    const flagsRes = await fetchAdminWebFeatureFlags();
    setLoading(false);
    if (flagsRes.unauthorized) {
      onLockSession();
      return;
    }
    if (flagsRes.ok && flagsRes.flags) {
      const f = flagsRes.flags;
      const resolvedTheme: ThemeStyle =
        f.themeStyle === 'classic' ||
        f.themeStyle === 'v2_editorial' ||
        f.themeStyle === 'v3_broadcast'
          ? f.themeStyle
          : 'v3_broadcast';
      const resolvedDensity: VisualDensity =
        f.defaultVisualDensity === 'compact' ? 'compact' : 'editorial';
      const resolvedColorMode: ColorMode =
        f.defaultColorMode === 'light' ? 'light' : 'dark';
      const resolvedBadges = Boolean(f.showHeroicBadges);
      const resolvedSeason = normalizeSingleSeason(
        f.defaultSeasonMode ?? seasonMode
      );

      setSaved({
        themeStyle: resolvedTheme,
        defaultVisualDensity: resolvedDensity,
        defaultColorMode: resolvedColorMode,
        showHeroicBadges: resolvedBadges,
        defaultSeasonMode: resolvedSeason,
        updatedAt: f.updatedAt ?? 0,
      });
      setDraftThemeStyle(resolvedTheme);
      setDraftVisualDensity(resolvedDensity);
      setDraftColorMode(resolvedColorMode);
      setDraftShowHeroicBadges(resolvedBadges);
      setDraftSeasonMode(resolvedSeason);

      onHeroicBadgesChange?.(resolvedBadges);
      setThemeStyle(resolvedTheme);
      applyServerDefaultDensity(resolvedDensity);
      applyServerDefaultColorMode(resolvedColorMode);
    } else if (flagsRes.error) {
      setFeedback({ kind: 'error', text: flagsRes.error });
    }
  }, [
    onLockSession,
    onHeroicBadgesChange,
    setThemeStyle,
    applyServerDefaultDensity,
    applyServerDefaultColorMode,
    seasonMode,
  ]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const isDirty = useMemo(
    () =>
      draftThemeStyle !== saved.themeStyle ||
      draftVisualDensity !== saved.defaultVisualDensity ||
      draftColorMode !== saved.defaultColorMode ||
      draftShowHeroicBadges !== saved.showHeroicBadges ||
      draftSeasonMode !== saved.defaultSeasonMode,
    [
      draftThemeStyle,
      draftVisualDensity,
      draftColorMode,
      draftShowHeroicBadges,
      draftSeasonMode,
      saved,
    ]
  );

  const handleDiscard = () => {
    setDraftThemeStyle(saved.themeStyle);
    setDraftVisualDensity(saved.defaultVisualDensity);
    setDraftColorMode(saved.defaultColorMode);
    setDraftShowHeroicBadges(saved.showHeroicBadges);
    setDraftSeasonMode(saved.defaultSeasonMode);
    setFeedback(null);
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setFeedback(null);

    const res = await updateAdminWebFeatureFlags({
      themeStyle: draftThemeStyle,
      defaultVisualDensity: draftVisualDensity,
      defaultColorMode: draftColorMode,
      showHeroicBadges: draftShowHeroicBadges,
      defaultSeasonMode: draftSeasonMode,
    });
    setSaving(false);

    if (res.unauthorized) {
      onLockSession();
      return;
    }

    if (res.ok && res.flags) {
      const f = res.flags;
      const savedTheme: ThemeStyle =
        f.themeStyle === 'classic' ||
        f.themeStyle === 'v2_editorial' ||
        f.themeStyle === 'v3_broadcast'
          ? f.themeStyle
          : draftThemeStyle;
      const savedDensity: VisualDensity =
        f.defaultVisualDensity === 'compact' ? 'compact' : 'editorial';
      const savedColorMode: ColorMode =
        f.defaultColorMode === 'light' ? 'light' : 'dark';
      const savedBadges = Boolean(f.showHeroicBadges);
      const savedSeason = normalizeSingleSeason(
        f.defaultSeasonMode ?? draftSeasonMode
      );

      setSaved({
        themeStyle: savedTheme,
        defaultVisualDensity: savedDensity,
        defaultColorMode: savedColorMode,
        showHeroicBadges: savedBadges,
        defaultSeasonMode: savedSeason,
        updatedAt: f.updatedAt ?? Date.now(),
      });
      setDraftThemeStyle(savedTheme);
      setDraftVisualDensity(savedDensity);
      setDraftColorMode(savedColorMode);
      setDraftShowHeroicBadges(savedBadges);
      setDraftSeasonMode(savedSeason);

      setThemeStyle(savedTheme);
      applyServerDefaultDensity(savedDensity);
      setDensity(savedDensity);
      applyServerDefaultColorMode(savedColorMode);
      setColorMode(savedColorMode);
      onHeroicBadgesChange?.(savedBadges);
      onSeasonModeChange?.(savedSeason);

      const styleName =
        savedTheme === 'v3_broadcast'
          ? 'Broadcast 3.0'
          : savedTheme === 'v2_editorial'
          ? 'Pro 2.0'
          : 'Clásico v1';
      const densityName =
        savedDensity === 'compact' ? 'Compacta Pro' : 'Editorial';
      const colorModeName =
        savedColorMode === 'light' ? 'Claro · Editorial Paper' : 'Oscuro';

      setFeedback({
        kind: 'success',
        text: `Diseño y preferencias globales guardadas (${styleName} · ${colorModeName} · ${densityName} · Temp. ${savedSeason}).`,
      });
    } else {
      setFeedback({
        kind: 'error',
        text:
          res.error ||
          'No se pudo guardar la configuración visual en el servidor.',
      });
    }
  };

  return (
    <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden">
      {/* Header Bar */}
      <div className="p-4 sm:px-5 sm:py-4 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-orange-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-slate-100 truncate">
              Diseño y Configuración Global de la Web
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Apariencia general, tema inicial, densidad de tablas, temporada por defecto e insignias públicas de tiros decisivos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isDirty ? (
            <>
              <span className="text-[11px] font-medium text-amber-300">
                Cambios sin guardar
              </span>
              <button
                type="button"
                disabled={saving}
                onClick={handleDiscard}
                className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0B1120] hover:bg-[#182338] text-slate-300 border border-[#1E293B] transition-colors whitespace-nowrap disabled:opacity-50"
              >
                Descartar
              </button>
            </>
          ) : (
            <span className="text-[11px] font-mono tabular-nums text-emerald-400">
              {formatUpdatedTimestamp(saved.updatedAt)}
            </span>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className={`min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap disabled:opacity-60 ${
              isDirty
                ? 'bg-orange-500 hover:bg-orange-400 text-slate-950'
                : 'bg-[#0B1120] hover:bg-[#182338] text-slate-200 border border-orange-500/40'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Guardando...' : 'Guardar y aplicar'}</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="space-y-2 animate-pulse">
              <div className="h-3.5 w-48 bg-[#1E293B] rounded" />
              <div className="h-24 w-full bg-[#0B1120] rounded-lg" />
            </div>
          ))}
        </div>
      ) : (
        <div className="p-4 sm:p-5 space-y-5 bg-[#0B1120]/35">
          {feedback && (
            <div
              role="status"
              className={`rounded-lg px-3.5 py-2.5 text-xs border flex items-center justify-between gap-3 ${
                feedback.kind === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                  : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {feedback.kind === 'success' ? (
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                )}
                <span className="font-medium">{feedback.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="text-slate-400 hover:text-slate-200 p-1 shrink-0"
                aria-label="Cerrar aviso"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* 01. Estilo Visual Global */}
          <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <h3 className="text-xs font-semibold text-slate-100">
                    Estilo Visual Global de la Web
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Define la línea estética de toda la aplicación para todos los visitantes.
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-mono text-amber-300">
                {draftThemeStyle === 'v3_broadcast'
                  ? 'Broadcast 3.0'
                  : draftThemeStyle === 'v2_editorial'
                  ? 'Pro 2.0'
                  : 'Clásico v1'}
                {draftThemeStyle !== saved.themeStyle ? ' · pendiente' : ' · activo'}
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setDraftThemeStyle('v3_broadcast');
                  setFeedback(null);
                }}
                className={`text-left p-3 rounded-lg border transition-colors flex flex-col justify-between gap-2.5 disabled:opacity-60 ${
                  draftThemeStyle === 'v3_broadcast'
                    ? 'bg-[#0D1A2F] border-sky-400/75 ring-1 ring-sky-400/30'
                    : 'bg-[#131C2E]/60 hover:bg-[#131C2E] border-[#1E293B]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-100 truncate">
                    Broadcast 3.0 · Recomendado
                  </span>
                  {draftThemeStyle === 'v3_broadcast' && (
                    <Check className="w-4 h-4 text-sky-400 shrink-0" />
                  )}
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Sidebar agrupado colapsable, cinta superior de marcadores, diseño 60-30-10 aireado, atmósfera de franquicia y micro-barras.
                </p>
                <div className="flex items-center gap-1.5 pt-0.5" aria-hidden="true">
                  <span className="w-4 h-4 rounded bg-[#060A13] border border-slate-700" />
                  <span className="w-4 h-4 rounded bg-[#0D1526] border border-slate-600" />
                  <span className="w-4 h-4 rounded bg-[#F59E0B]" />
                  <span className="w-4 h-4 rounded bg-[#38BDF8]" />
                  <span className="w-4 h-4 rounded bg-[#34D399]" />
                </div>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setDraftThemeStyle('v2_editorial');
                  setFeedback(null);
                }}
                className={`text-left p-3 rounded-lg border transition-colors flex flex-col justify-between gap-2.5 disabled:opacity-60 ${
                  draftThemeStyle === 'v2_editorial'
                    ? 'bg-[#142138] border-amber-400/70 ring-1 ring-amber-400/30'
                    : 'bg-[#131C2E]/60 hover:bg-[#131C2E] border-[#1E293B]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-100">
                    Modo Pro 2.0 · Editorial Deportivo
                  </span>
                  {draftThemeStyle === 'v2_editorial' && (
                    <Check className="w-4 h-4 text-amber-400 shrink-0" />
                  )}
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Lienzo medianoche profundo, tarjetas satinadas con relieve deportivo, tipografía Outfit y acentos vivos de cancha.
                </p>
                <div className="flex items-center gap-1.5 pt-0.5" aria-hidden="true">
                  <span className="w-4 h-4 rounded bg-[#070B14] border border-slate-700" />
                  <span className="w-4 h-4 rounded bg-[#0E1726] border border-slate-600" />
                  <span className="w-4 h-4 rounded bg-amber-400" />
                  <span className="w-4 h-4 rounded bg-emerald-400" />
                  <span className="w-4 h-4 rounded bg-sky-400" />
                </div>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setDraftThemeStyle('classic');
                  setFeedback(null);
                }}
                className={`text-left p-3 rounded-lg border transition-colors flex flex-col justify-between gap-2.5 disabled:opacity-60 ${
                  draftThemeStyle === 'classic'
                    ? 'bg-[#182338] border-orange-400/70 ring-1 ring-orange-400/30'
                    : 'bg-[#131C2E]/60 hover:bg-[#131C2E] border-[#1E293B]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-100">
                    Modo Clásico · RadarNBA v1
                  </span>
                  {draftThemeStyle === 'classic' && (
                    <Check className="w-4 h-4 text-orange-400 shrink-0" />
                  )}
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Preserva la estética analítica original en tonos slate (#0B1120 / #131C2E) y tipografía Plus Jakarta Sans.
                </p>
                <div className="flex items-center gap-1.5 pt-0.5" aria-hidden="true">
                  <span className="w-4 h-4 rounded bg-[#0B1120] border border-slate-700" />
                  <span className="w-4 h-4 rounded bg-[#131C2E] border border-slate-600" />
                  <span className="w-4 h-4 rounded bg-[#1E293B]" />
                  <span className="w-4 h-4 rounded bg-orange-500" />
                </div>
              </button>
            </div>
          </div>

          {/* 02. Densidad y Modo de Color lado a lado */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {/* Default Visual Density */}
            <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {draftVisualDensity === 'compact' ? (
                    <Rows4 className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <Rows3 className="w-4 h-4 text-sky-400 shrink-0" />
                  )}
                  <div>
                    <h3 className="text-xs font-semibold text-slate-100">
                      Densidad Visual por Defecto
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Espaciado inicial de tablas y módulos para nuevos visitantes.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setDraftVisualDensity('editorial');
                    setFeedback(null);
                  }}
                  className={`text-left p-3 rounded-lg border transition-colors flex items-start justify-between gap-2 disabled:opacity-60 ${
                    draftVisualDensity === 'editorial'
                      ? 'bg-[#0D1A2F] border-sky-400/75 ring-1 ring-sky-400/30'
                      : 'bg-[#131C2E]/60 hover:bg-[#131C2E] border-[#1E293B]'
                  }`}
                >
                  <div className="space-y-1">
                    <span className="text-xs font-bold text-slate-100 block">
                      Editorial / Broadcast
                    </span>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      Lectura cómoda y espaciado aireado estándar.
                    </p>
                  </div>
                  {draftVisualDensity === 'editorial' && (
                    <Check className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setDraftVisualDensity('compact');
                    setFeedback(null);
                  }}
                  className={`text-left p-3 rounded-lg border transition-colors flex items-start justify-between gap-2 disabled:opacity-60 ${
                    draftVisualDensity === 'compact'
                      ? 'bg-[#142138] border-amber-400/75 ring-1 ring-amber-400/30'
                      : 'bg-[#131C2E]/60 hover:bg-[#131C2E] border-[#1E293B]'
                  }`}
                >
                  <div className="space-y-1">
                    <span className="text-xs font-bold text-slate-100 block">
                      Compacta Pro
                    </span>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      Alta densidad analítica con ~30% más datos por pantalla.
                    </p>
                  </div>
                  {draftVisualDensity === 'compact' && (
                    <Check className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  )}
                </button>
              </div>
            </div>

            {/* Default Color Mode */}
            <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {draftColorMode === 'light' ? (
                    <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <Moon className="w-4 h-4 text-sky-400 shrink-0" />
                  )}
                  <div>
                    <h3 className="text-xs font-semibold text-slate-100">
                      Modo de Color por Defecto
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Tema inicial antes de que cada visitante use su propio conmutador.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setDraftColorMode('dark');
                    setFeedback(null);
                  }}
                  className={`text-left p-3 rounded-lg border transition-colors flex items-start justify-between gap-2 disabled:opacity-60 ${
                    draftColorMode === 'dark'
                      ? 'bg-[#0D1A2F] border-sky-400/75 ring-1 ring-sky-400/30'
                      : 'bg-[#131C2E]/60 hover:bg-[#131C2E] border-[#1E293B]'
                  }`}
                >
                  <div className="space-y-1">
                    <span className="text-xs font-bold text-slate-100 block">
                      Modo Oscuro
                    </span>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      Lienzo nocturno profundo ideal para jornadas NBA.
                    </p>
                  </div>
                  {draftColorMode === 'dark' && (
                    <Check className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setDraftColorMode('light');
                    setFeedback(null);
                  }}
                  className={`text-left p-3 rounded-lg border transition-colors flex items-start justify-between gap-2 disabled:opacity-60 ${
                    draftColorMode === 'light'
                      ? 'bg-[#142138] border-amber-400/75 ring-1 ring-amber-400/30'
                      : 'bg-[#131C2E]/60 hover:bg-[#131C2E] border-[#1E293B]'
                  }`}
                >
                  <div className="space-y-1">
                    <span className="text-xs font-bold text-slate-100 block">
                      Claro · Editorial Paper
                    </span>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      Blanco limpio y pizarra fría para lectura diurna.
                    </p>
                  </div>
                  {draftColorMode === 'light' && (
                    <Check className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* 03. Temporada por Defecto e Insignias de Tiros Decisivos */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-4 space-y-2.5">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-orange-400 shrink-0" />
                <div>
                  <h3 className="text-xs font-semibold text-slate-100">
                    Temporada por Defecto al Abrir la Web
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Temporada que se carga inicialmente en las tablas y rankings principales.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {[
                  { id: '2027' as const, label: '2026-27 (Actual)' },
                  { id: '2026' as const, label: '2025-26' },
                  { id: '2025' as const, label: '2024-25' },
                  { id: '2024' as const, label: '2023-24' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setDraftSeasonMode(opt.id);
                      setFeedback(null);
                    }}
                    className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors border text-center whitespace-nowrap ${
                      draftSeasonMode === opt.id
                        ? 'bg-orange-500 text-slate-950 border-orange-400 font-bold'
                        : 'bg-[#131C2E] hover:bg-[#182338] text-slate-300 border-[#1E293B]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Zap className="w-4 h-4 text-orange-400 shrink-0" />
                  <h3 className="text-xs font-semibold text-slate-100">
                    Insignias Buzzer Beater (BB) y Game Winner (GW)
                  </h3>
                </div>
                <p className="text-[11px] text-slate-400">
                  Muestra u oculta públicamente las etiquetas de tiros decisivos en tablas y fichas de Jugadores y Equipos.
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={draftShowHeroicBadges}
                disabled={saving}
                onClick={() => {
                  setDraftShowHeroicBadges((prev) => !prev);
                  setFeedback(null);
                }}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
                  draftShowHeroicBadges
                    ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border-emerald-500/40'
                    : 'bg-[#131C2E] hover:bg-[#182338] text-slate-200 border-[#283548]'
                }`}
              >
                <span
                  className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                    draftShowHeroicBadges
                      ? 'bg-emerald-500 justify-end'
                      : 'bg-slate-700 justify-start'
                  }`}
                >
                  <span className="w-3 h-3 rounded-full bg-white shadow-sm" />
                </span>
                <span>{draftShowHeroicBadges ? 'Activadas' : 'Desactivadas'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
