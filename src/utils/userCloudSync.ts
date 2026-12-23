import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { ExperienceMode, SeasonMode } from '../types/nba';
import type { ColorMode } from '../context/ColorModeContext';
import type { VisualDensity } from '../context/VisualDensityContext';
import type { ThemeStyle } from '../context/ThemeStyleContext';
import {
  loadGamesStorageState,
  saveGamesStorageState,
  type GamesStorageState,
} from './gamesStorage';
import type { ScoutingRule } from './scoutingRulesEngine';

// Blueprint-synchronized validation constants (from firebase-blueprint.json)
export const PROFILE_DISPLAY_NAME_MAX = 80;
export const PROFILE_PHOTO_URL_MAX = 512;
export const PROFILE_TEAM_ABBR_PATTERN = /^(|[A-Z]{2,4})$/;
export const PROFILE_PHOTO_URL_PATTERN = /^(|https:\/\/.+)$/;
export const SEASON_MODE_PATTERN = /^[0-9,+]+$/;
export const VALID_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
export const WATCHLIST_MAX_ITEMS = 100;

export interface UserProfileRecord {
  uid: string;
  displayName: string;
  favoriteTeamAbbr: string;
  photoURL: string;
  role: 'user' | 'admin';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SyncedUserPreferences {
  watchlistIds: string[];
  experienceMode: ExperienceMode;
  colorMode: ColorMode;
  visualDensity: VisualDensity;
  themeStyle: ThemeStyle;
  seasonMode: SeasonMode;
}

export interface SyncedGamesProgressSummary {
  soundEnabled: boolean;
  mysteryPlayed: number;
  mysteryWon: number;
  mysteryCurrentStreak: number;
  mysteryMaxStreak: number;
  gridPlayed: number;
  gridPerfectGrids: number;
  gridTotalCellsSolved: number;
  gridCurrentStreak: number;
  gridMaxStreak: number;
  quinielaSlipsSettled: number;
  quinielaCorrectPicks: number;
  quinielaTotalPoints: number;
  quinielaCurrentStreak: number;
  contractDraftPlayed: number;
  contractDraftTotalCorrect: number;
  contractDraftPerfectRuns: number;
  contractDraftCurrentStreak: number;
  blindShotPlayed: number;
  blindShotWon: number;
  blindShotCurrentStreak: number;
  blindShotMaxStreak: number;
  higherLowerPlayed: number;
  higherLowerBestStreak: number;
  higherLowerTotalCorrect: number;
}

export function sanitizeDisplayName(raw: string | null | undefined, fallback = 'Aficionado NBA'): string {
  const clean = String(raw || '').trim().replace(/\s+/g, ' ').slice(0, PROFILE_DISPLAY_NAME_MAX);
  return clean.length >= 1 ? clean : fallback;
}

export function sanitizeFavoriteTeamAbbr(raw: string | null | undefined): string {
  const upper = String(raw || '').trim().toUpperCase().slice(0, 6);
  return PROFILE_TEAM_ABBR_PATTERN.test(upper) ? upper : '';
}

export function sanitizePhotoUrl(raw: string | null | undefined): string {
  const clean = String(raw || '').trim().slice(0, PROFILE_PHOTO_URL_MAX);
  return PROFILE_PHOTO_URL_PATTERN.test(clean) ? clean : '';
}

export function sanitizeSeasonMode(raw: string | null | undefined): SeasonMode {
  const clean = String(raw || '2027').trim().slice(0, 32);
  if (clean.length >= 4 && SEASON_MODE_PATTERN.test(clean)) {
    return clean as SeasonMode;
  }
  return '2027';
}

export function sanitizeWatchlistIds(ids: Iterable<string>): string[] {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of ids) {
    const clean = String(raw || '').trim().slice(0, 64);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    unique.push(clean);
    if (unique.length >= WATCHLIST_MAX_ITEMS) break;
  }
  return unique;
}

function clampNonNeg(val: unknown, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(max, Math.floor(num));
}

export function extractGamesProgressSummary(state: GamesStorageState): SyncedGamesProgressSummary {
  return {
    soundEnabled: Boolean(state.soundEnabled),
    mysteryPlayed: clampNonNeg(state.mysteryStats?.played, 100000),
    mysteryWon: clampNonNeg(state.mysteryStats?.won, 100000),
    mysteryCurrentStreak: clampNonNeg(state.mysteryStats?.currentStreak, 10000),
    mysteryMaxStreak: clampNonNeg(state.mysteryStats?.maxStreak, 10000),
    gridPlayed: clampNonNeg(state.gridStats?.played, 100000),
    gridPerfectGrids: clampNonNeg(state.gridStats?.perfectGrids, 100000),
    gridTotalCellsSolved: clampNonNeg(state.gridStats?.totalCellsSolved, 900000),
    gridCurrentStreak: clampNonNeg(state.gridStats?.currentStreak, 10000),
    gridMaxStreak: clampNonNeg(state.gridStats?.maxStreak, 10000),
    quinielaSlipsSettled: clampNonNeg(state.quinielaStats?.slipsSettled, 100000),
    quinielaCorrectPicks: clampNonNeg(state.quinielaStats?.correctPicks, 1000000),
    quinielaTotalPoints: clampNonNeg(state.quinielaStats?.totalPoints, 10000000),
    quinielaCurrentStreak: clampNonNeg(state.quinielaStats?.currentStreak, 10000),
    contractDraftPlayed: clampNonNeg(state.contractDraftStats?.played, 100000),
    contractDraftTotalCorrect: clampNonNeg(state.contractDraftStats?.totalCorrect, 1000000),
    contractDraftPerfectRuns: clampNonNeg(state.contractDraftStats?.perfectRuns, 100000),
    contractDraftCurrentStreak: clampNonNeg(state.contractDraftStats?.currentStreak, 10000),
    blindShotPlayed: clampNonNeg(state.blindShotStats?.played, 100000),
    blindShotWon: clampNonNeg(state.blindShotStats?.won, 100000),
    blindShotCurrentStreak: clampNonNeg(state.blindShotStats?.currentStreak, 10000),
    blindShotMaxStreak: clampNonNeg(state.blindShotStats?.maxStreak, 10000),
    higherLowerPlayed: clampNonNeg(state.higherLowerStats?.gamesPlayed, 100000),
    higherLowerBestStreak: clampNonNeg(state.higherLowerStats?.bestStreak, 10000),
    higherLowerTotalCorrect: clampNonNeg(state.higherLowerStats?.totalCorrect, 1000000),
  };
}

export function mergeGamesProgressIntoLocal(
  local: GamesStorageState,
  cloud: SyncedGamesProgressSummary
): { merged: GamesStorageState; localChanged: boolean } {
  const next: GamesStorageState = {
    ...local,
    mysteryStats: {
      ...local.mysteryStats,
      played: Math.max(local.mysteryStats.played, cloud.mysteryPlayed),
      won: Math.max(local.mysteryStats.won, cloud.mysteryWon),
      currentStreak: Math.max(local.mysteryStats.currentStreak, cloud.mysteryCurrentStreak),
      maxStreak: Math.max(local.mysteryStats.maxStreak, cloud.mysteryMaxStreak),
    },
    gridStats: {
      ...local.gridStats,
      played: Math.max(local.gridStats.played, cloud.gridPlayed),
      perfectGrids: Math.max(local.gridStats.perfectGrids, cloud.gridPerfectGrids),
      totalCellsSolved: Math.max(local.gridStats.totalCellsSolved, cloud.gridTotalCellsSolved),
      currentStreak: Math.max(local.gridStats.currentStreak, cloud.gridCurrentStreak),
      maxStreak: Math.max(local.gridStats.maxStreak, cloud.gridMaxStreak),
    },
    quinielaStats: {
      ...local.quinielaStats,
      slipsSettled: Math.max(local.quinielaStats.slipsSettled, cloud.quinielaSlipsSettled),
      correctPicks: Math.max(local.quinielaStats.correctPicks, cloud.quinielaCorrectPicks),
      totalPoints: Math.max(local.quinielaStats.totalPoints, cloud.quinielaTotalPoints),
      currentStreak: Math.max(local.quinielaStats.currentStreak, cloud.quinielaCurrentStreak),
    },
    contractDraftStats: {
      ...local.contractDraftStats,
      played: Math.max(local.contractDraftStats.played, cloud.contractDraftPlayed),
      totalCorrect: Math.max(local.contractDraftStats.totalCorrect, cloud.contractDraftTotalCorrect),
      perfectRuns: Math.max(local.contractDraftStats.perfectRuns, cloud.contractDraftPerfectRuns),
      currentStreak: Math.max(local.contractDraftStats.currentStreak, cloud.contractDraftCurrentStreak),
    },
    blindShotStats: {
      ...local.blindShotStats,
      played: Math.max(local.blindShotStats.played, cloud.blindShotPlayed),
      won: Math.max(local.blindShotStats.won, cloud.blindShotWon),
      currentStreak: Math.max(local.blindShotStats.currentStreak, cloud.blindShotCurrentStreak),
      maxStreak: Math.max(local.blindShotStats.maxStreak, cloud.blindShotMaxStreak),
    },
    higherLowerStats: {
      ...local.higherLowerStats,
      gamesPlayed: Math.max(local.higherLowerStats.gamesPlayed, cloud.higherLowerPlayed),
      bestStreak: Math.max(local.higherLowerStats.bestStreak, cloud.higherLowerBestStreak),
      totalCorrect: Math.max(local.higherLowerStats.totalCorrect, cloud.higherLowerTotalCorrect),
    },
  };

  const localChanged =
    JSON.stringify(extractGamesProgressSummary(local)) !==
    JSON.stringify(extractGamesProgressSummary(next));

  return { merged: next, localChanged };
}

export async function bootstrapUserAccount(user: User): Promise<UserProfileRecord> {
  const uid = user.uid;
  const profilePath = `users/${uid}`;
  const privatePath = `users/${uid}/private/account`;
  const profileRef = doc(db, 'users', uid);
  const privateRef = doc(db, 'users', uid, 'private', 'account');

  let existingProfileSnap;
  try {
    existingProfileSnap = await getDoc(profileRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, profilePath);
  }

  let existingPrivateSnap;
  try {
    existingPrivateSnap = await getDoc(privateRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, privatePath);
  }

  const cleanEmail = String(user.email || '').trim().slice(0, 254);
  const providerId = String(user.providerData?.[0]?.providerId || 'google.com').slice(0, 64);

  if (!existingProfileSnap.exists()) {
    const newProfile = {
      uid,
      displayName: sanitizeDisplayName(user.displayName, cleanEmail.split('@')[0] || 'Aficionado NBA'),
      favoriteTeamAbbr: '',
      photoURL: sanitizePhotoUrl(user.photoURL),
      role: 'user' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      const batch = writeBatch(db);
      batch.set(profileRef, newProfile);
      if (cleanEmail.length >= 3) {
        batch.set(privateRef, {
          uid,
          email: cleanEmail,
          providerId,
          lastLoginAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, profilePath);
    }

    return {
      uid,
      displayName: newProfile.displayName,
      favoriteTeamAbbr: '',
      photoURL: newProfile.photoURL,
      role: 'user',
      createdAt: null,
      updatedAt: null,
    };
  }

  // Existing user: refresh private account lastLoginAt if email is available
  if (cleanEmail.length >= 3) {
    try {
      if (!existingPrivateSnap.exists()) {
        await setDoc(privateRef, {
          uid,
          email: cleanEmail,
          providerId,
          lastLoginAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(privateRef, {
          email: cleanEmail,
          providerId,
          lastLoginAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, privatePath);
    }
  }

  const data = existingProfileSnap.data() as Record<string, unknown>;
  return {
    uid,
    displayName: sanitizeDisplayName(String(data.displayName || user.displayName || '')),
    favoriteTeamAbbr: sanitizeFavoriteTeamAbbr(String(data.favoriteTeamAbbr || '')),
    photoURL: sanitizePhotoUrl(String(data.photoURL || user.photoURL || '')),
    role: data.role === 'admin' ? 'admin' : 'user',
    createdAt: (data.createdAt as Timestamp | null) ?? null,
    updatedAt: (data.updatedAt as Timestamp | null) ?? null,
  };
}

export async function updateUserProfileInCloud(
  uid: string,
  updates: { displayName: string; favoriteTeamAbbr: string; photoURL?: string }
): Promise<{ displayName: string; favoriteTeamAbbr: string; photoURL?: string }> {
  const path = `users/${uid}`;
  const cleanDisplayName = sanitizeDisplayName(updates.displayName);
  const cleanFavoriteTeam = sanitizeFavoriteTeamAbbr(updates.favoriteTeamAbbr);
  const payload: Record<string, unknown> = {
    displayName: cleanDisplayName,
    favoriteTeamAbbr: cleanFavoriteTeam,
    updatedAt: serverTimestamp(),
  };
  if (typeof updates.photoURL === 'string') {
    payload.photoURL = sanitizePhotoUrl(updates.photoURL);
  }
  try {
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
  return {
    displayName: cleanDisplayName,
    favoriteTeamAbbr: cleanFavoriteTeam,
    ...(typeof updates.photoURL === 'string'
      ? { photoURL: sanitizePhotoUrl(updates.photoURL) }
      : {}),
  };
}

function toCloudThemeStyle(style: ThemeStyle): 'classic' | 'v2' | 'v3' {
  if (style === 'classic') return 'classic';
  if (style === 'v2_editorial') return 'v2';
  return 'v3';
}

function fromCloudThemeStyle(raw: unknown): ThemeStyle {
  if (raw === 'classic') return 'classic';
  if (raw === 'v2' || raw === 'v2_editorial') return 'v2_editorial';
  return 'v3_broadcast';
}

export async function loadUserPreferencesFromCloud(
  uid: string
): Promise<SyncedUserPreferences | null> {
  const path = `users/${uid}/preferences/settings`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'preferences', 'settings'));
    if (!snap.exists()) return null;
    const d = snap.data() as Record<string, unknown>;
    const rawList = Array.isArray(d.watchlistIds) ? d.watchlistIds.map(String) : [];
    return {
      watchlistIds: sanitizeWatchlistIds(rawList),
      experienceMode: d.experienceMode === 'advanced' ? 'advanced' : 'simple',
      colorMode: d.colorMode === 'light' ? 'light' : 'dark',
      visualDensity: d.visualDensity === 'compact' ? 'compact' : 'editorial',
      themeStyle: fromCloudThemeStyle(d.themeStyle),
      seasonMode: sanitizeSeasonMode(String(d.seasonMode || '2027')),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveUserPreferencesToCloud(
  uid: string,
  prefs: SyncedUserPreferences
): Promise<void> {
  const path = `users/${uid}/preferences/settings`;
  const docRef = doc(db, 'users', uid, 'preferences', 'settings');
  const payload = {
    uid,
    watchlistIds: sanitizeWatchlistIds(prefs.watchlistIds),
    experienceMode: prefs.experienceMode === 'advanced' ? 'advanced' : 'simple',
    colorMode: prefs.colorMode === 'light' ? 'light' : 'dark',
    visualDensity: prefs.visualDensity === 'compact' ? 'compact' : 'editorial',
    themeStyle: toCloudThemeStyle(prefs.themeStyle),
    seasonMode: sanitizeSeasonMode(prefs.seasonMode),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(docRef, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadUserGamesProgressFromCloud(
  uid: string
): Promise<SyncedGamesProgressSummary | null> {
  const path = `users/${uid}/gamesProgress/summary`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'gamesProgress', 'summary'));
    if (!snap.exists()) return null;
    const d = snap.data() as Record<string, unknown>;
    return {
      soundEnabled: Boolean(d.soundEnabled),
      mysteryPlayed: clampNonNeg(d.mysteryPlayed, 100000),
      mysteryWon: clampNonNeg(d.mysteryWon, 100000),
      mysteryCurrentStreak: clampNonNeg(d.mysteryCurrentStreak, 10000),
      mysteryMaxStreak: clampNonNeg(d.mysteryMaxStreak, 10000),
      gridPlayed: clampNonNeg(d.gridPlayed, 100000),
      gridPerfectGrids: clampNonNeg(d.gridPerfectGrids, 100000),
      gridTotalCellsSolved: clampNonNeg(d.gridTotalCellsSolved, 900000),
      gridCurrentStreak: clampNonNeg(d.gridCurrentStreak, 10000),
      gridMaxStreak: clampNonNeg(d.gridMaxStreak, 10000),
      quinielaSlipsSettled: clampNonNeg(d.quinielaSlipsSettled, 100000),
      quinielaCorrectPicks: clampNonNeg(d.quinielaCorrectPicks, 1000000),
      quinielaTotalPoints: clampNonNeg(d.quinielaTotalPoints, 10000000),
      quinielaCurrentStreak: clampNonNeg(d.quinielaCurrentStreak, 10000),
      contractDraftPlayed: clampNonNeg(d.contractDraftPlayed, 100000),
      contractDraftTotalCorrect: clampNonNeg(d.contractDraftTotalCorrect, 1000000),
      contractDraftPerfectRuns: clampNonNeg(d.contractDraftPerfectRuns, 100000),
      contractDraftCurrentStreak: clampNonNeg(d.contractDraftCurrentStreak, 10000),
      blindShotPlayed: clampNonNeg(d.blindShotPlayed, 100000),
      blindShotWon: clampNonNeg(d.blindShotWon, 100000),
      blindShotCurrentStreak: clampNonNeg(d.blindShotCurrentStreak, 10000),
      blindShotMaxStreak: clampNonNeg(d.blindShotMaxStreak, 10000),
      higherLowerPlayed: clampNonNeg(d.higherLowerPlayed, 100000),
      higherLowerBestStreak: clampNonNeg(d.higherLowerBestStreak, 10000),
      higherLowerTotalCorrect: clampNonNeg(d.higherLowerTotalCorrect, 1000000),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveUserGamesProgressToCloud(
  uid: string,
  state?: GamesStorageState
): Promise<SyncedGamesProgressSummary> {
  const path = `users/${uid}/gamesProgress/summary`;
  const source = state ?? loadGamesStorageState();
  const summary = extractGamesProgressSummary(source);
  try {
    await setDoc(doc(db, 'users', uid, 'gamesProgress', 'summary'), {
      uid,
      ...summary,
      updatedAt: serverTimestamp(),
    });
    return summary;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncLocalGamesProgressWithCloud(uid: string): Promise<SyncedGamesProgressSummary> {
  const local = loadGamesStorageState();
  const cloud = await loadUserGamesProgressFromCloud(uid);
  if (!cloud) {
    await saveUserGamesProgressToCloud(uid, local);
    return extractGamesProgressSummary(local);
  }
  const { merged, localChanged } = mergeGamesProgressWithLocal(local, cloud);
  if (localChanged) {
    saveGamesStorageState(merged);
  }
  const mergedSummary = extractGamesProgressSummary(merged);
  if (JSON.stringify(mergedSummary) !== JSON.stringify(cloud)) {
    await saveUserGamesProgressToCloud(uid, merged);
  }
  return mergedSummary;
}

function mergeGamesProgressWithLocal(
  local: GamesStorageState,
  cloud: SyncedGamesProgressSummary
) {
  return mergeGamesProgressIntoLocal(local, cloud);
}

export async function loadUserScoutingRulesCount(uid: string): Promise<number> {
  const path = `users/${uid}/scoutingRules`;
  try {
    const q = query(
      collection(db, 'users', uid, 'scoutingRules'),
      where('uid', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.size;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function syncScoutingRulesToCloud(
  uid: string,
  rules: ScoutingRule[]
): Promise<number> {
  const bounded = rules.slice(0, 25);
  const path = `users/${uid}/scoutingRules`;
  try {
    const existingQuery = query(
      collection(db, 'users', uid, 'scoutingRules'),
      where('uid', '==', uid),
      limit(50)
    );
    const existingSnap = await getDocs(existingQuery);
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const batch = writeBatch(db);
    let writes = 0;

    for (const rule of bounded) {
      const safeId = String(rule.id || '')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 80);
      if (!safeId || !VALID_ID_PATTERN.test(safeId)) continue;
      const ruleRef = doc(db, 'users', uid, 'scoutingRules', safeId);
      const safeMetric = String(rule.metric || 'points')
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 40) || 'points';
      const safeWindow = `L${rule.windowSize === 3 || rule.windowSize === 10 ? rule.windowSize : 5}`;
      const thresholdVal = Number.isFinite(rule.threshold)
        ? Math.max(-500, Math.min(5000, Number(rule.threshold)))
        : 0;
      const minGamesVal = clampNonNeg(rule.minSeasonGames ?? 0, 82);

      if (existingIds.has(safeId)) {
        batch.update(ruleRef, {
          name: sanitizeDisplayName(rule.name, 'Regla de Scouting'),
          enabled: Boolean(rule.enabled),
          scope: rule.entityType === 'team' ? 'team' : 'player',
          metric: safeMetric,
          operator: rule.comparator === 'lte' ? 'lte' : 'gte',
          threshold: thresholdVal,
          window: safeWindow,
          minGames: minGamesVal,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(ruleRef, {
          uid,
          name: sanitizeDisplayName(rule.name, 'Regla de Scouting'),
          enabled: Boolean(rule.enabled),
          scope: rule.entityType === 'team' ? 'team' : 'player',
          metric: safeMetric,
          operator: rule.comparator === 'lte' ? 'lte' : 'gte',
          threshold: thresholdVal,
          window: safeWindow,
          minGames: minGamesVal,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      writes++;
    }

    if (writes > 0) {
      await batch.commit();
    }
    return writes;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteAllUserCloudData(uid: string): Promise<void> {
  // Delete subcollections before parent document so Master Gate remains consistent
  const rulesPath = `users/${uid}/scoutingRules`;
  try {
    const q = query(
      collection(db, 'users', uid, 'scoutingRules'),
      where('uid', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      await deleteDoc(d.ref);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, rulesPath);
  }

  const subDocs: Array<{ path: string; ref: ReturnType<typeof doc> }> = [
    { path: `users/${uid}/preferences/settings`, ref: doc(db, 'users', uid, 'preferences', 'settings') },
    { path: `users/${uid}/gamesProgress/summary`, ref: doc(db, 'users', uid, 'gamesProgress', 'summary') },
    { path: `users/${uid}/private/account`, ref: doc(db, 'users', uid, 'private', 'account') },
    { path: `users/${uid}`, ref: doc(db, 'users', uid) },
  ];

  for (const item of subDocs) {
    try {
      await deleteDoc(item.ref);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, item.path);
    }
  }
}
