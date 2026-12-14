import { useCallback, useEffect, useRef, useState } from 'react';
import type { ActiveSection } from '../types/nba';
import {
  GLOBAL_CHORD_BY_KEY,
  isEditableKeyboardTarget,
} from '../utils/keyboardShortcuts';

interface UseAppShortcutsOptions {
  mobileMenuOpen: boolean;
  setMobileMenuOpen: (open: boolean) => void;
  hasActiveModal: boolean;
  onNavigateSection: (section: ActiveSection) => void;
  preloadCommandPalette: () => void;
}

export function useAppShortcuts({
  mobileMenuOpen,
  setMobileMenuOpen,
  hasActiveModal,
  onNavigateSection,
  preloadCommandPalette,
}: UseAppShortcutsOptions) {
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [shortcutsHelpOpen, setShortcutsHelpOpen] = useState(false);
  const [chordPending, setChordPending] = useState(false);
  const chordTimerRef = useRef<number | null>(null);

  const clearChord = useCallback(() => {
    if (chordTimerRef.current !== null) {
      window.clearTimeout(chordTimerRef.current);
      chordTimerRef.current = null;
    }
    setChordPending(false);
  }, []);

  useEffect(() => {
    return () => {
      if (chordTimerRef.current !== null) {
        window.clearTimeout(chordTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        clearChord();
        setShortcutsHelpOpen(false);
        preloadCommandPalette();
        setCommandPaletteOpen((prev) => !prev);
        return;
      }

      if (e.defaultPrevented) return;

      if (e.key === 'Escape') {
        if (chordPending) {
          e.preventDefault();
          clearChord();
          return;
        }
        if (commandPaletteOpen) {
          e.preventDefault();
          setCommandPaletteOpen(false);
          return;
        }
        if (mobileMenuOpen) {
          e.preventDefault();
          setMobileMenuOpen(false);
          return;
        }
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableKeyboardTarget(e.target)) return;

      if (e.key === '?') {
        if (!commandPaletteOpen) {
          e.preventDefault();
          clearChord();
          setShortcutsHelpOpen((prev) => !prev);
        }
        return;
      }

      if (shortcutsHelpOpen || commandPaletteOpen) return;

      if (e.key === '/' && !hasActiveModal) {
        e.preventDefault();
        clearChord();
        preloadCommandPalette();
        setCommandPaletteOpen(true);
        return;
      }

      if (chordPending) {
        const dest = GLOBAL_CHORD_BY_KEY[e.key.toLowerCase()];
        clearChord();
        if (dest) {
          e.preventDefault();
          onNavigateSection(dest.section);
        }
        return;
      }

      if ((e.key === 'g' || e.key === 'G') && !e.shiftKey && !hasActiveModal) {
        e.preventDefault();
        if (chordTimerRef.current !== null) {
          window.clearTimeout(chordTimerRef.current);
        }
        setChordPending(true);
        chordTimerRef.current = window.setTimeout(() => {
          setChordPending(false);
          chordTimerRef.current = null;
        }, 1250);
      }
    };

    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [
    chordPending,
    clearChord,
    commandPaletteOpen,
    shortcutsHelpOpen,
    mobileMenuOpen,
    setMobileMenuOpen,
    hasActiveModal,
    onNavigateSection,
    preloadCommandPalette,
  ]);

  return {
    commandPaletteOpen,
    setCommandPaletteOpen,
    shortcutsHelpOpen,
    setShortcutsHelpOpen,
    chordPending,
    clearChord,
  };
}
