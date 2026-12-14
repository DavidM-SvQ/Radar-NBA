import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type {
  SpecialEventDynamicAnchors,
  SpecialEventId,
  SpecialEventOverridesMap,
  SpecialEventResolvedWindow,
  SpecialEventThemeMode,
} from '../types/nba';
import {
  SPECIAL_EVENTS_CATALOG,
  detectAutoSpecialEvent,
  isSpecialEventThemeMode,
  resolveActiveSpecialEvent,
  resolveSpecialEventSchedule,
  sanitizeSpecialEventDynamicAnchors,
  sanitizeSpecialEventOverrides,
  type SpecialEventThemeMeta,
} from '../utils/specialEventsTheme';
import { readLocalWebFeatureFlags } from '../utils/publicConfigClient';

interface SpecialEventContextValue {
  serverMode: SpecialEventThemeMode;
  serverPixelArtEnabled: boolean;
  serverOverrides: SpecialEventOverridesMap;
  dynamicAnchors: SpecialEventDynamicAnchors | undefined;
  resolvedSchedule: Record<SpecialEventId, SpecialEventResolvedWindow>;
  previewMode: SpecialEventThemeMode | null;
  previewPixelArtEnabled: boolean | null;
  previewOverrides: SpecialEventOverridesMap | null;
  isPreviewing: boolean;
  effectiveMode: SpecialEventThemeMode;
  effectivePixelArtEnabled: boolean;
  autoDetectedEventId: SpecialEventId | null;
  activeEventId: SpecialEventId | null;
  activeEvent: SpecialEventThemeMeta | null;
  activeEventWindow: SpecialEventResolvedWindow | null;
  applyServerSpecialEventConfig: (
    mode?: SpecialEventThemeMode,
    pixelArt?: boolean,
    overrides?: SpecialEventOverridesMap,
    dynamicAnchors?: SpecialEventDynamicAnchors
  ) => void;
  startPreview: (
    mode: SpecialEventThemeMode,
    pixelArt: boolean,
    overrides?: SpecialEventOverridesMap
  ) => void;
  clearPreview: () => void;
}

const DEFAULT_RESOLVED_SCHEDULE = resolveSpecialEventSchedule();

const SpecialEventContext = createContext<SpecialEventContextValue>({
  serverMode: 'auto',
  serverPixelArtEnabled: true,
  serverOverrides: {},
  dynamicAnchors: undefined,
  resolvedSchedule: DEFAULT_RESOLVED_SCHEDULE,
  previewMode: null,
  previewPixelArtEnabled: null,
  previewOverrides: null,
  isPreviewing: false,
  effectiveMode: 'auto',
  effectivePixelArtEnabled: true,
  autoDetectedEventId: null,
  activeEventId: null,
  activeEvent: null,
  activeEventWindow: null,
  applyServerSpecialEventConfig: () => {},
  startPreview: () => {},
  clearPreview: () => {},
});

export function SpecialEventProvider({ children }: { children: ReactNode }) {
  const initialLocal = readLocalWebFeatureFlags();
  const [serverMode, setServerMode] = useState<SpecialEventThemeMode>(() =>
    isSpecialEventThemeMode(initialLocal?.specialEventMode)
      ? initialLocal.specialEventMode
      : 'auto'
  );
  const [serverPixelArtEnabled, setServerPixelArtEnabled] = useState<boolean>(
    () =>
      typeof initialLocal?.specialEventPixelArt === 'boolean'
        ? initialLocal.specialEventPixelArt
        : true
  );
  const [serverOverrides, setServerOverrides] = useState<SpecialEventOverridesMap>(
    () => sanitizeSpecialEventOverrides(initialLocal?.specialEventOverrides)
  );
  const [dynamicAnchors, setDynamicAnchors] = useState<
    SpecialEventDynamicAnchors | undefined
  >(() =>
    sanitizeSpecialEventDynamicAnchors(initialLocal?.specialEventDynamicAnchors)
  );

  const [previewMode, setPreviewMode] = useState<SpecialEventThemeMode | null>(
    null
  );
  const [previewPixelArtEnabled, setPreviewPixelArtEnabled] = useState<
    boolean | null
  >(null);
  const [previewOverrides, setPreviewOverrides] =
    useState<SpecialEventOverridesMap | null>(null);

  const isPreviewing = previewMode !== null;
  const effectiveMode: SpecialEventThemeMode = previewMode ?? serverMode;
  const effectivePixelArtEnabled: boolean =
    previewPixelArtEnabled ?? serverPixelArtEnabled;
  const effectiveOverrides: SpecialEventOverridesMap =
    previewOverrides ?? serverOverrides;

  const resolvedSchedule = useMemo(
    () => resolveSpecialEventSchedule(effectiveOverrides, dynamicAnchors),
    [effectiveOverrides, dynamicAnchors]
  );

  const autoDetectedEventId = useMemo(
    () => detectAutoSpecialEvent(undefined, effectiveOverrides, dynamicAnchors),
    [effectiveOverrides, dynamicAnchors]
  );

  const activeEventId = useMemo(
    () =>
      resolveActiveSpecialEvent(
        effectiveMode,
        undefined,
        effectiveOverrides,
        dynamicAnchors
      ),
    [effectiveMode, effectiveOverrides, dynamicAnchors]
  );

  const activeEvent = activeEventId
    ? SPECIAL_EVENTS_CATALOG[activeEventId]
    : null;
  const activeEventWindow = activeEventId
    ? resolvedSchedule[activeEventId]
    : null;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (activeEventId) {
      root.setAttribute('data-special-event', activeEventId);
    } else {
      root.removeAttribute('data-special-event');
    }
  }, [activeEventId]);

  const applyServerSpecialEventConfig = useCallback(
    (
      mode?: SpecialEventThemeMode,
      pixelArt?: boolean,
      overrides?: SpecialEventOverridesMap,
      anchors?: SpecialEventDynamicAnchors
    ) => {
      if (isSpecialEventThemeMode(mode)) {
        setServerMode(mode);
      }
      if (typeof pixelArt === 'boolean') {
        setServerPixelArtEnabled(pixelArt);
      }
      if (overrides !== undefined) {
        setServerOverrides(sanitizeSpecialEventOverrides(overrides));
      }
      if (anchors !== undefined) {
        setDynamicAnchors(sanitizeSpecialEventDynamicAnchors(anchors));
      }
    },
    []
  );

  const startPreview = useCallback(
    (
      mode: SpecialEventThemeMode,
      pixelArt: boolean,
      overrides?: SpecialEventOverridesMap
    ) => {
      setPreviewMode(mode);
      setPreviewPixelArtEnabled(pixelArt);
      setPreviewOverrides(
        overrides !== undefined ? sanitizeSpecialEventOverrides(overrides) : null
      );
    },
    []
  );

  const clearPreview = useCallback(() => {
    setPreviewMode(null);
    setPreviewPixelArtEnabled(null);
    setPreviewOverrides(null);
  }, []);

  const value = useMemo<SpecialEventContextValue>(
    () => ({
      serverMode,
      serverPixelArtEnabled,
      serverOverrides,
      dynamicAnchors,
      resolvedSchedule,
      previewMode,
      previewPixelArtEnabled,
      previewOverrides,
      isPreviewing,
      effectiveMode,
      effectivePixelArtEnabled,
      autoDetectedEventId,
      activeEventId,
      activeEvent,
      activeEventWindow,
      applyServerSpecialEventConfig,
      startPreview,
      clearPreview,
    }),
    [
      serverMode,
      serverPixelArtEnabled,
      serverOverrides,
      dynamicAnchors,
      resolvedSchedule,
      previewMode,
      previewPixelArtEnabled,
      previewOverrides,
      isPreviewing,
      effectiveMode,
      effectivePixelArtEnabled,
      autoDetectedEventId,
      activeEventId,
      activeEvent,
      activeEventWindow,
      applyServerSpecialEventConfig,
      startPreview,
      clearPreview,
    ]
  );

  return (
    <SpecialEventContext.Provider value={value}>
      {children}
    </SpecialEventContext.Provider>
  );
}

export function useSpecialEvent() {
  return useContext(SpecialEventContext);
}
