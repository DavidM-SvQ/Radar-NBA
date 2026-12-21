import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { ColorMode } from '../types/nba';
import { syncPwaThemeColorMeta } from '../utils/pwaOfflineSupport';

export type { ColorMode };

export const COLOR_MODE_STORAGE_KEY = 'radarnba_color_mode_v1';
export const SERVER_DEFAULT_COLOR_MODE_KEY = 'radarnba_server_default_color_mode_v1';

interface ColorModeContextValue {
  colorMode: ColorMode;
  serverDefaultColorMode: ColorMode;
  hasLocalOverride: boolean;
  setColorMode: (next: ColorMode) => void;
  toggleColorMode: () => void;
  applyServerDefaultColorMode: (serverDefault: ColorMode) => void;
  resetToServerDefault: () => void;
  isLight: boolean;
  isDark: boolean;
}

const ColorModeContext = createContext<ColorModeContextValue>({
  colorMode: 'dark',
  serverDefaultColorMode: 'dark',
  hasLocalOverride: false,
  setColorMode: () => {},
  toggleColorMode: () => {},
  applyServerDefaultColorMode: () => {},
  resetToServerDefault: () => {},
  isLight: false,
  isDark: true,
});

function readStoredMode(key: string): ColorMode | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = localStorage.getItem(key);
    if (stored === 'light' || stored === 'dark') {
      return stored;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

function applyColorModeToDocument(mode: ColorMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.remove('light', 'dark');
  root.classList.add(mode);
  root.setAttribute('data-color-mode', mode);
  root.style.colorScheme = mode;
  syncPwaThemeColorMeta(mode);
}

export function ColorModeProvider({
  children,
  defaultColorMode = 'dark',
}: {
  children: ReactNode;
  defaultColorMode?: ColorMode;
}) {
  const initialStoredOverride = readStoredMode(COLOR_MODE_STORAGE_KEY);
  const initialCachedServerDefault =
    readStoredMode(SERVER_DEFAULT_COLOR_MODE_KEY) ?? defaultColorMode;

  const [serverDefaultColorMode, setServerDefaultColorMode] = useState<ColorMode>(
    initialCachedServerDefault
  );
  const [hasLocalOverride, setHasLocalOverride] = useState<boolean>(
    initialStoredOverride !== null
  );
  const hasLocalOverrideRef = useRef<boolean>(initialStoredOverride !== null);
  const [colorMode, setColorModeState] = useState<ColorMode>(
    initialStoredOverride ?? initialCachedServerDefault
  );

  const setColorMode = useCallback((next: ColorMode) => {
    setColorModeState(next);
    setHasLocalOverride(true);
    hasLocalOverrideRef.current = true;
    applyColorModeToDocument(next);
    try {
      localStorage.setItem(COLOR_MODE_STORAGE_KEY, next);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const toggleColorMode = useCallback(() => {
    setColorModeState((prev) => {
      const next: ColorMode = prev === 'dark' ? 'light' : 'dark';
      setHasLocalOverride(true);
      hasLocalOverrideRef.current = true;
      applyColorModeToDocument(next);
      try {
        localStorage.setItem(COLOR_MODE_STORAGE_KEY, next);
      } catch {
        // Ignore storage access errors
      }
      return next;
    });
  }, []);

  const applyServerDefaultColorMode = useCallback((serverDefault: ColorMode) => {
    setServerDefaultColorMode(serverDefault);
    try {
      localStorage.setItem(SERVER_DEFAULT_COLOR_MODE_KEY, serverDefault);
    } catch {
      // Ignore storage access errors
    }
    if (!hasLocalOverrideRef.current) {
      setColorModeState(serverDefault);
      applyColorModeToDocument(serverDefault);
    }
  }, []);

  const resetToServerDefault = useCallback(() => {
    setHasLocalOverride(false);
    hasLocalOverrideRef.current = false;
    try {
      localStorage.removeItem(COLOR_MODE_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
    setColorModeState(serverDefaultColorMode);
    applyColorModeToDocument(serverDefaultColorMode);
  }, [serverDefaultColorMode]);

  useEffect(() => {
    applyColorModeToDocument(colorMode);
  }, [colorMode]);

  return (
    <ColorModeContext.Provider
      value={{
        colorMode,
        serverDefaultColorMode,
        hasLocalOverride,
        setColorMode,
        toggleColorMode,
        applyServerDefaultColorMode,
        resetToServerDefault,
        isLight: colorMode === 'light',
        isDark: colorMode === 'dark',
      }}
    >
      {children}
    </ColorModeContext.Provider>
  );
}

export function useColorMode() {
  return useContext(ColorModeContext);
}
