import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarDays, Check, Save, X } from 'lucide-react';
import { useSpecialEvent } from '../../context/SpecialEventContext';
import type {
  SpecialEventOverridesMap,
  SpecialEventThemeMode,
} from '../../types/nba';
import {
  fetchAdminWebFeatureFlags,
  updateAdminWebFeatureFlags,
} from '../../utils/adminAuthClient';
import {
  getSpecialEventModeLabel,
  isSpecialEventThemeMode,
  sanitizeSpecialEventOverrides,
} from '../../utils/specialEventsTheme';
import { AdminSpecialEventsSection } from './AdminSpecialEventsSection';

interface AdminSpecialEventsPanelProps {
  onLockSession: () => void;
}

export function AdminSpecialEventsPanel({
  onLockSession,
}: AdminSpecialEventsPanelProps) {
  const {
    serverMode: serverSpecialEventMode,
    serverPixelArtEnabled: serverSpecialEventPixelArt,
    serverOverrides: serverSpecialEventOverrides,
    dynamicAnchors: specialEventDynamicAnchors,
    previewMode: previewSpecialEventMode,
    isPreviewing: isPreviewingSpecialEvent,
    applyServerSpecialEventConfig,
    startPreview: startSpecialEventPreview,
    clearPreview: clearSpecialEventPreview,
  } = useSpecialEvent();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [saved, setSaved] = useState<{
    mode: SpecialEventThemeMode;
    pixelArt: boolean;
    overrides: SpecialEventOverridesMap;
  }>(() => ({
    mode: serverSpecialEventMode,
    pixelArt: serverSpecialEventPixelArt,
    overrides: serverSpecialEventOverrides,
  }));

  const [draftMode, setDraftMode] = useState<SpecialEventThemeMode>(
    serverSpecialEventMode
  );
  const [draftPixelArt, setDraftPixelArt] = useState<boolean>(
    serverSpecialEventPixelArt
  );
  const [draftOverrides, setDraftOverrides] =
    useState<SpecialEventOverridesMap>(serverSpecialEventOverrides);

  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    const res = await fetchAdminWebFeatureFlags();
    setLoading(false);
    if (res.unauthorized) {
      onLockSession();
      return;
    }
    if (res.ok && res.flags) {
      const f = res.flags;
      const resolvedMode: SpecialEventThemeMode = isSpecialEventThemeMode(
        f.specialEventMode
      )
        ? f.specialEventMode
        : 'auto';
      const resolvedPixelArt =
        typeof f.specialEventPixelArt === 'boolean'
          ? f.specialEventPixelArt
          : true;
      const resolvedOverrides = sanitizeSpecialEventOverrides(
        f.specialEventOverrides
      );

      setSaved({
        mode: resolvedMode,
        pixelArt: resolvedPixelArt,
        overrides: resolvedOverrides,
      });
      setDraftMode(resolvedMode);
      setDraftPixelArt(resolvedPixelArt);
      setDraftOverrides(resolvedOverrides);
      applyServerSpecialEventConfig(
        resolvedMode,
        resolvedPixelArt,
        resolvedOverrides,
        f.specialEventDynamicAnchors
      );
    } else if (res.error) {
      setFeedback({ kind: 'error', text: res.error });
    }
  }, [onLockSession, applyServerSpecialEventConfig]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const isDirty = useMemo(() => {
    return (
      draftMode !== saved.mode ||
      draftPixelArt !== saved.pixelArt ||
      JSON.stringify(sanitizeSpecialEventOverrides(draftOverrides)) !==
        JSON.stringify(sanitizeSpecialEventOverrides(saved.overrides))
    );
  }, [draftMode, draftPixelArt, draftOverrides, saved]);

  const handleDiscard = () => {
    setDraftMode(saved.mode);
    setDraftPixelArt(saved.pixelArt);
    setDraftOverrides(saved.overrides);
    clearSpecialEventPreview();
    setFeedback(null);
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setFeedback(null);

    const cleanOverrides = sanitizeSpecialEventOverrides(draftOverrides);
    const res = await updateAdminWebFeatureFlags({
      specialEventMode: draftMode,
      specialEventPixelArt: draftPixelArt,
      specialEventOverrides: cleanOverrides,
    });
    setSaving(false);

    if (res.unauthorized) {
      onLockSession();
      return;
    }

    if (res.ok && res.flags) {
      const f = res.flags;
      const savedMode: SpecialEventThemeMode = isSpecialEventThemeMode(
        f.specialEventMode
      )
        ? f.specialEventMode
        : draftMode;
      const savedPixelArt =
        typeof f.specialEventPixelArt === 'boolean'
          ? f.specialEventPixelArt
          : draftPixelArt;
      const savedOverrides = sanitizeSpecialEventOverrides(
        f.specialEventOverrides ?? cleanOverrides
      );

      setSaved({
        mode: savedMode,
        pixelArt: savedPixelArt,
        overrides: savedOverrides,
      });
      setDraftMode(savedMode);
      setDraftPixelArt(savedPixelArt);
      setDraftOverrides(savedOverrides);

      applyServerSpecialEventConfig(
        savedMode,
        savedPixelArt,
        savedOverrides,
        f.specialEventDynamicAnchors
      );
      clearSpecialEventPreview();

      setFeedback({
        kind: 'success',
        text: `Eventos especiales NBA guardados y aplicados (${getSpecialEventModeLabel(savedMode)} · Pixel Art ${savedPixelArt ? 'activo' : 'desactivado'}).`,
      });
    } else {
      setFeedback({
        kind: 'error',
        text:
          res.error ||
          'No se pudo guardar la configuración de eventos especiales.',
      });
    }
  };

  return (
    <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden">
      <div className="p-4 sm:px-5 sm:py-4 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-orange-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-slate-100 truncate">
              Eventos Especiales NBA y Banners Pixel Art
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Calendario dinámico de los 16 eventos NBA, ventanas editables Desde/Hasta, activación individual y vista previa en directo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isDirty && (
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
            <span>{saving ? 'Guardando...' : 'Guardar y aplicar eventos'}</span>
          </button>
        </div>
      </div>

      <div className="p-4 sm:p-5 space-y-4 bg-[#0B1120]/35">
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

        {loading ? (
          <div className="space-y-3 animate-pulse">
            <div className="h-24 bg-[#0B1120] border border-[#1E293B] rounded-lg" />
            <div className="h-64 bg-[#0B1120] border border-[#1E293B] rounded-lg" />
          </div>
        ) : (
          <AdminSpecialEventsSection
            draftMode={draftMode}
            draftPixelArt={draftPixelArt}
            draftOverrides={draftOverrides}
            dynamicAnchors={specialEventDynamicAnchors}
            saving={saving}
            isPreviewing={isPreviewingSpecialEvent}
            previewMode={previewSpecialEventMode}
            onChangeMode={(nextMode) => {
              setDraftMode(nextMode);
              setFeedback(null);
            }}
            onChangePixelArt={(nextPixelArt) => {
              setDraftPixelArt(nextPixelArt);
              setFeedback(null);
            }}
            onChangeOverrides={(nextOverrides) => {
              setDraftOverrides(nextOverrides);
              setFeedback(null);
            }}
            onStartPreview={startSpecialEventPreview}
            onClearPreview={clearSpecialEventPreview}
          />
        )}
      </div>
    </section>
  );
}
