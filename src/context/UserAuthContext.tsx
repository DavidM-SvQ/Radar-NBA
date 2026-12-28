import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import {
  bootstrapUserAccount,
  deleteAllUserCloudData,
  loadUserPreferencesFromCloud,
  saveUserGamesProgressToCloud,
  saveUserPreferencesToCloud,
  syncLocalGamesProgressWithCloud,
  syncScoutingRulesToCloud,
  updateUserProfileInCloud,
  type SyncedGamesProgressSummary,
  type SyncedUserPreferences,
  type UserProfileRecord,
} from '../utils/userCloudSync';
import { loadScoutingRules } from '../utils/scoutingRulesEngine';

export const USER_CLOUD_PREFS_APPLIED_EVENT = 'radarnba:cloud-prefs-applied';

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

export interface UserAuthContextValue {
  user: User | null;
  profile: UserProfileRecord | null;
  authReady: boolean;
  signingIn: boolean;
  syncStatus: CloudSyncStatus;
  lastSyncedAt: number | null;
  cloudGamesSummary: SyncedGamesProgressSummary | null;
  authError: string | null;
  accountModalOpen: boolean;
  setAccountModalOpen: (open: boolean) => void;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  updateProfileSettings: (updates: {
    displayName: string;
    favoriteTeamAbbr: string;
  }) => Promise<boolean>;
  schedulePreferencesSync: (prefs: SyncedUserPreferences) => void;
  scheduleGamesProgressSync: () => void;
  syncNow: (currentPrefs: SyncedUserPreferences) => Promise<boolean>;
  deleteCloudAccountData: () => Promise<boolean>;
}

const UserAuthContext = createContext<UserAuthContextValue>({
  user: null,
  profile: null,
  authReady: false,
  signingIn: false,
  syncStatus: 'idle',
  lastSyncedAt: null,
  cloudGamesSummary: null,
  authError: null,
  accountModalOpen: false,
  setAccountModalOpen: () => {},
  clearAuthError: () => {},
  signInWithGoogle: async () => false,
  signOutUser: async () => {},
  updateProfileSettings: async () => false,
  schedulePreferencesSync: () => {},
  scheduleGamesProgressSync: () => {},
  syncNow: async () => false,
  deleteCloudAccountData: async () => false,
});

function translateFirebaseAuthErrorEs(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message : String(error || '');

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Inicio de sesión cancelado antes de completar el acceso con Google.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Tu navegador bloqueó la ventana emergente de Google. Permite pop-ups para RadarNBA e inténtalo de nuevo.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Sin conexión para contactar con Google. Comprueba tu red e inténtalo de nuevo.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Este dominio no está autorizado todavía en Firebase Authentication.';
  }
  if (msg.includes('Quota exceeded')) {
    return 'Se ha alcanzado el límite diario de cuota de Firestore. El límite se reinicia mañana (medianoche hora del Pacífico).';
  }
  if (
    msg.includes('client is offline') ||
    msg.includes('Could not reach Cloud Firestore') ||
    code === 'unavailable'
  ) {
    return 'No se pudo conectar con la nube de Firebase en este momento. Se reintentará automáticamente al recuperar la conexión.';
  }
  return 'No se pudo completar la operación con tu cuenta de Google. Inténtalo de nuevo.';
}

export function UserAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [signingIn, setSigningIn] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [cloudGamesSummary, setCloudGamesSummary] =
    useState<SyncedGamesProgressSummary | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState<boolean>(false);

  const lastUploadedPrefsSigRef = useRef<string>('');
  const syncTimerRef = useRef<number | null>(null);
  const gamesSyncTimerRef = useRef<number | null>(null);
  const hydratedUidRef = useRef<string | null>(null);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  useEffect(() => {
    const hydrateSignedInUser = (firebaseUser: User) => {
      if (hydratedUidRef.current === firebaseUser.uid) return;
      hydratedUidRef.current = firebaseUser.uid;
      setSyncStatus('syncing');

      void (async () => {
        try {
          const loadedProfile = await bootstrapUserAccount(firebaseUser);
          setProfile(loadedProfile);

          const [cloudPrefs, mergedGames] = await Promise.all([
            loadUserPreferencesFromCloud(firebaseUser.uid),
            syncLocalGamesProgressWithCloud(firebaseUser.uid),
          ]);

          setCloudGamesSummary(mergedGames);

          if (cloudPrefs && typeof window !== 'undefined') {
            lastUploadedPrefsSigRef.current = JSON.stringify(cloudPrefs);
            window.dispatchEvent(
              new CustomEvent<SyncedUserPreferences>(USER_CLOUD_PREFS_APPLIED_EVENT, {
                detail: cloudPrefs,
              })
            );
          }

          setAuthError(null);
          setSyncStatus('synced');
          setLastSyncedAt(Date.now());
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err || '');
          if (
            msg.includes('client is offline') ||
            msg.includes('Could not reach Cloud Firestore') ||
            msg.includes('unavailable')
          ) {
            hydratedUidRef.current = null;
          }
          setSyncStatus('error');
          setAuthError(translateFirebaseAuthErrorEs(err));
        }
      })();
    };

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (!firebaseUser) {
        hydratedUidRef.current = null;
        lastUploadedPrefsSigRef.current = '';
        setProfile(null);
        setCloudGamesSummary(null);
        setSyncStatus('idle');
        setLastSyncedAt(null);
        return;
      }

      hydrateSignedInUser(firebaseUser);
    });

    const handleOnline = () => {
      const currentUser = auth.currentUser;
      if (currentUser && hydratedUidRef.current !== currentUser.uid) {
        hydrateSignedInUser(currentUser);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
    }

    return () => {
      unsubscribe();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
      }
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
      return true;
    } catch (err) {
      setAuthError(translateFirebaseAuthErrorEs(err));
      return false;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async (): Promise<void> => {
    setAuthError(null);
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    try {
      await signOut(auth);
      setAccountModalOpen(false);
    } catch (err) {
      setAuthError(translateFirebaseAuthErrorEs(err));
    }
  }, []);

  const updateProfileSettings = useCallback(
    async (updates: {
      displayName: string;
      favoriteTeamAbbr: string;
    }): Promise<boolean> => {
      if (!user) return false;
      setAuthError(null);
      setSyncStatus('syncing');
      try {
        const clean = await updateUserProfileInCloud(user.uid, updates);
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                displayName: clean.displayName,
                favoriteTeamAbbr: clean.favoriteTeamAbbr,
              }
            : prev
        );
        setSyncStatus('synced');
        setLastSyncedAt(Date.now());
        return true;
      } catch (err) {
        setSyncStatus('error');
        setAuthError(translateFirebaseAuthErrorEs(err));
        return false;
      }
    },
    [user]
  );

  const schedulePreferencesSync = useCallback(
    (prefs: SyncedUserPreferences) => {
      if (!authReady || !user || !profile) return;
      const sig = JSON.stringify(prefs);
      if (sig === lastUploadedPrefsSigRef.current) return;

      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }

      syncTimerRef.current = window.setTimeout(() => {
        syncTimerRef.current = null;
        setSyncStatus('syncing');
        void saveUserPreferencesToCloud(user.uid, prefs)
          .then(() => {
            lastUploadedPrefsSigRef.current = sig;
            setSyncStatus('synced');
            setLastSyncedAt(Date.now());
          })
          .catch((err) => {
            setSyncStatus('error');
            setAuthError(translateFirebaseAuthErrorEs(err));
          });
      }, 1800);
    },
    [authReady, user, profile]
  );

  const scheduleGamesProgressSync = useCallback(() => {
    if (!authReady || !user || !profile) return;
    if (gamesSyncTimerRef.current !== null) {
      window.clearTimeout(gamesSyncTimerRef.current);
    }
    gamesSyncTimerRef.current = window.setTimeout(() => {
      gamesSyncTimerRef.current = null;
      setSyncStatus('syncing');
      void saveUserGamesProgressToCloud(user.uid)
        .then((savedSummary) => {
          setCloudGamesSummary(savedSummary);
          setSyncStatus('synced');
          setLastSyncedAt(Date.now());
        })
        .catch((err) => {
          setSyncStatus('error');
          setAuthError(translateFirebaseAuthErrorEs(err));
        });
    }, 2000);
  }, [authReady, user, profile]);

  const syncNow = useCallback(
    async (currentPrefs: SyncedUserPreferences): Promise<boolean> => {
      if (!authReady || !user) return false;
      setAuthError(null);
      setSyncStatus('syncing');
      try {
        const localRules = loadScoutingRules();
        await Promise.all([
          saveUserPreferencesToCloud(user.uid, currentPrefs),
          saveUserGamesProgressToCloud(user.uid),
          syncScoutingRulesToCloud(user.uid, localRules),
        ]);
        const updatedGames = await syncLocalGamesProgressWithCloud(user.uid);
        setCloudGamesSummary(updatedGames);
        lastUploadedPrefsSigRef.current = JSON.stringify(currentPrefs);
        setSyncStatus('synced');
        setLastSyncedAt(Date.now());
        return true;
      } catch (err) {
        setSyncStatus('error');
        setAuthError(translateFirebaseAuthErrorEs(err));
        return false;
      }
    },
    [authReady, user]
  );

  const deleteCloudAccountData = useCallback(async (): Promise<boolean> => {
    if (!user) return false;
    setAuthError(null);
    setSyncStatus('syncing');
    try {
      await deleteAllUserCloudData(user.uid);
      await signOut(auth);
      setAccountModalOpen(false);
      return true;
    } catch (err) {
      setSyncStatus('error');
      setAuthError(translateFirebaseAuthErrorEs(err));
      return false;
    }
  }, [user]);

  const value = useMemo<UserAuthContextValue>(
    () => ({
      user,
      profile,
      authReady,
      signingIn,
      syncStatus,
      lastSyncedAt,
      cloudGamesSummary,
      authError,
      accountModalOpen,
      setAccountModalOpen,
      clearAuthError,
      signInWithGoogle,
      signOutUser,
      updateProfileSettings,
      schedulePreferencesSync,
      scheduleGamesProgressSync,
      syncNow,
      deleteCloudAccountData,
    }),
    [
      user,
      profile,
      authReady,
      signingIn,
      syncStatus,
      lastSyncedAt,
      cloudGamesSummary,
      authError,
      accountModalOpen,
      clearAuthError,
      signInWithGoogle,
      signOutUser,
      updateProfileSettings,
      schedulePreferencesSync,
      scheduleGamesProgressSync,
      syncNow,
      deleteCloudAccountData,
    ]
  );

  return (
    <UserAuthContext.Provider value={value}>
      {children}
    </UserAuthContext.Provider>
  );
}

export function useUserAuth(): UserAuthContextValue {
  return useContext(UserAuthContext);
}
