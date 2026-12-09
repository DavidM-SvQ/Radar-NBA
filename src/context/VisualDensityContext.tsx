import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { VisualDensity } from '../types/nba';

export type { VisualDensity };

interface VisualDensityContextValue {
  density: VisualDensity;
  serverDefaultDensity: VisualDensity;
  hasLocalOverride: boolean;
  setDensity: (next: VisualDensity) => void;
  toggleDensity: () => void;
  applyServerDefaultDensity: (serverDefault: VisualDensity) => void;
  resetToServerDefault: () => void;
  isCompact: boolean;
}

const VisualDensityContext = createContext<VisualDensityContextValue>({
  density: 'editorial',
  serverDefaultDensity: 'editorial',
  hasLocalOverride: false,
  setDensity: () => {},
  toggleDensity: () => {},
  applyServerDefaultDensity: () => {},
  resetToServerDefault: () => {},
  isCompact: false,
});

const STORAGE_KEY = 'radarnba_visual_density_v1';

function readStoredDensity(): VisualDensity | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'editorial' || stored === 'compact') {
      return stored;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

export function VisualDensityProvider({
  children,
  defaultDensity = 'editorial',
}: {
  children: ReactNode;
  defaultDensity?: VisualDensity;
}) {
  const initialStored = readStoredDensity();
  const [serverDefaultDensity, setServerDefaultDensity] =
    useState<VisualDensity>(defaultDensity);
  const [hasLocalOverride, setHasLocalOverride] = useState<boolean>(
    initialStored !== null
  );
  const hasLocalOverrideRef = useRef<boolean>(initialStored !== null);
  const [density, setDensityState] = useState<VisualDensity>(
    initialStored ?? defaultDensity
  );

  const setDensity = useCallback((next: VisualDensity) => {
    setDensityState(next);
    setHasLocalOverride(true);
    hasLocalOverrideRef.current = true;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const toggleDensity = useCallback(() => {
    setDensityState((prev) => {
      const next: VisualDensity = prev === 'editorial' ? 'compact' : 'editorial';
      setHasLocalOverride(true);
      hasLocalOverrideRef.current = true;
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore storage access errors
      }
      return next;
    });
  }, []);

  const applyServerDefaultDensity = useCallback(
    (serverDefault: VisualDensity) => {
      setServerDefaultDensity(serverDefault);
      if (!hasLocalOverrideRef.current) {
        setDensityState(serverDefault);
      }
    },
    []
  );

  const resetToServerDefault = useCallback(() => {
    setHasLocalOverride(false);
    hasLocalOverrideRef.current = false;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
    setDensityState(serverDefaultDensity);
  }, [serverDefaultDensity]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.classList.remove('density-editorial', 'density-compact');
    if (density === 'compact') {
      root.classList.add('density-compact');
      root.setAttribute('data-density', 'compact');
    } else {
      root.classList.add('density-editorial');
      root.setAttribute('data-density', 'editorial');
    }
  }, [density]);

  return (
    <VisualDensityContext.Provider
      value={{
        density,
        serverDefaultDensity,
        hasLocalOverride,
        setDensity,
        toggleDensity,
        applyServerDefaultDensity,
        resetToServerDefault,
        isCompact: density === 'compact',
      }}
    >
      {children}
    </VisualDensityContext.Provider>
  );
}

export function useVisualDensity() {
  return useContext(VisualDensityContext);
}
