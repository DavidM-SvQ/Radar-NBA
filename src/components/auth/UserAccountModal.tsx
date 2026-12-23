import { useEffect, useState } from 'react';
import {
  Check,
  Cloud,
  CloudOff,
  Gamepad2,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useUserAuth } from '../../context/UserAuthContext';
import { NBA_TEAMS_MAP } from '../../utils/teamLogos';
import { TeamLogo } from '../NbaVisuals';
import type { SyncedUserPreferences } from '../../utils/userCloudSync';
import {
  PROFILE_DISPLAY_NAME_MAX,
  sanitizeDisplayName,
} from '../../utils/userCloudSync';

interface UserAccountModalProps {
  currentPreferences: SyncedUserPreferences;
  watchlistCount: number;
}

const SORTED_TEAM_OPTIONS = Object.values(NBA_TEAMS_MAP).sort((a, b) =>
  a.name.localeCompare(b.name, 'es')
);

export function UserAccountModal({
  currentPreferences,
  watchlistCount,
}: UserAccountModalProps) {
  const {
    user,
    profile,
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
    syncNow,
    deleteCloudAccountData,
  } = useUserAuth();

  const [displayNameDraft, setDisplayNameDraft] = useState('');
  const [favoriteTeamDraft, setFavoriteTeamDraft] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSavedFlash, setProfileSavedFlash] = useState(false);
  const [confirmDeleteStep, setConfirmDeleteStep] = useState(false);
  const [deletingCloud, setDeletingCloud] = useState(false);
  const [avatarError, setAvatarError] = useState(false);

  useEffect(() => {
    if (!accountModalOpen) {
      setConfirmDeleteStep(false);
      setProfileSavedFlash(false);
      return;
    }
    setDisplayNameDraft(profile?.displayName || user?.displayName || '');
    setFavoriteTeamDraft(profile?.favoriteTeamAbbr || '');
    setAvatarError(false);
  }, [accountModalOpen, profile, user]);

  useEffect(() => {
    if (!accountModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [accountModalOpen, setAccountModalOpen]);

  if (!accountModalOpen) return null;

  const handleSaveProfile = async () => {
    const cleanName = sanitizeDisplayName(displayNameDraft);
    setSavingProfile(true);
    const ok = await updateProfileSettings({
      displayName: cleanName,
      favoriteTeamAbbr: favoriteTeamDraft,
    });
    setSavingProfile(false);
    if (ok) {
      setDisplayNameDraft(cleanName);
      setProfileSavedFlash(true);
      window.setTimeout(() => setProfileSavedFlash(false), 2200);
    }
  };

  const handleManualSync = async () => {
    await syncNow(currentPreferences);
  };

  const handleDeleteCloudData = async () => {
    setDeletingCloud(true);
    await deleteCloudAccountData();
    setDeletingCloud(false);
  };

  const formattedLastSync = lastSyncedAt
    ? new Intl.DateTimeFormat('es-ES', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(new Date(lastSyncedAt))
    : null;

  const photoUrl = !avatarError ? profile?.photoURL || user?.photoURL || '' : '';
  const profileInitials =
    (profile?.displayName || user?.displayName || 'RN')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() || '')
      .join('') || 'RN';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={() => setAccountModalOpen(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Cuenta de usuario y sincronización RadarNBA"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-[#0B1120] border border-[#1E293B] rounded-t-2xl sm:rounded-xl shadow-2xl flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#131C2E] border-b border-[#1E293B] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-slate-100 truncate">
              {user ? 'Tu cuenta en RadarNBA' : 'Inicia sesión en RadarNBA'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {user
                ? 'Perfil personal, favoritos y progreso de juegos sincronizados'
                : 'Accede con Google para guardar tu experiencia entre dispositivos'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar ventana de cuenta"
            onClick={() => setAccountModalOpen(false)}
            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg border border-[#1E293B] bg-[#0B1120] text-slate-300 hover:text-white hover:bg-[#182338] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5">
          {authError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-950/30 border border-rose-500/40 flex items-start justify-between gap-3 text-xs text-rose-200"
            >
              <span>{authError}</span>
              <button
                type="button"
                onClick={clearAuthError}
                aria-label="Cerrar aviso"
                className="text-rose-300 hover:text-white shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {!user ? (
            /* Signed-Out Welcome & Google Sign-In CTA */
            <div className="space-y-5">
              <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
                <p className="text-sm text-slate-200 font-medium">
                  Sincroniza tu radar NBA en móvil y escritorio sin perder tu progreso:
                </p>
                <ul className="space-y-2.5">
                  <li className="flex items-start gap-2.5">
                    <Star className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-slate-100">Mi NBA y Favoritos</strong>: tus
                      equipos, jugadores seguidos y reglas personalizadas de scouting.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Gamepad2 className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-slate-100">Juegos NBA</strong>: conserva tus
                      rachas e hitos en ¿Quién es?, Rejilla 3×3, Quiniela y Tiro Ciego.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-slate-100">Privacidad por defecto</strong>:
                      tus datos son estrictamente privados y puedes borrarlos cuando quieras.
                    </span>
                  </li>
                </ul>
              </div>

              <button
                type="button"
                disabled={signingIn}
                onClick={() => void signInWithGoogle()}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 font-semibold text-sm inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <svg
                    className="w-4 h-4 shrink-0"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.48-1.69 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.88s2.59-5.88 5.76-5.88c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.14 14.69 3.2 12.17 3.2 7.21 3.2 3.2 7.21 3.2 12.17s4.01 8.97 8.97 8.97c5.18 0 8.61-3.64 8.61-8.77 0-.59-.07-1.04-.15-1.27z"
                    />
                  </svg>
                )}
                <span>
                  {signingIn
                    ? 'Abriendo acceso seguro con Google…'
                    : 'Continuar con Google'}
                </span>
              </button>

              <p className="text-[11px] text-slate-400 text-center">
                RadarNBA sigue funcionando al 100 % sin cuenta en modo local.
              </p>
            </div>
          ) : (
            /* Signed-In Account Management */
            <div className="space-y-5">
              {/* Identity Summary Row */}
              <div className="flex items-center gap-3.5 pb-4 border-b border-[#1E293B]">
                {photoUrl ? (
                  <img
                    src={photoUrl}
                    alt={profile?.displayName || user.displayName || 'Avatar'}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarError(true)}
                    className="w-12 h-12 rounded-full object-cover border border-slate-400/25 shrink-0"
                  />
                ) : (
                  <span className="w-12 h-12 rounded-full bg-orange-500/20 border border-orange-400/40 text-orange-300 text-sm font-bold flex items-center justify-center shrink-0">
                    {profileInitials || <UserIcon className="w-5 h-5" />}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <p className="text-sm font-bold text-slate-100 truncate">
                      {profile?.displayName || user.displayName || 'Usuario RadarNBA'}
                    </p>
                    {profile?.favoriteTeamAbbr && (
                      <TeamLogo abbr={profile.favoriteTeamAbbr} size="xs" />
                    )}
                  </div>
                  <p className="text-xs text-slate-400 truncate mt-0.5">
                    {user.email || 'Cuenta Google verificada'}
                    {profile?.role === 'admin' ? ' · Administrador' : ''}
                  </p>
                </div>
              </div>

              {/* Editable Profile Form */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-slate-300">
                  Perfil personalizado
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">
                      Alias en RadarNBA
                    </span>
                    <input
                      type="text"
                      maxLength={PROFILE_DISPLAY_NAME_MAX}
                      value={displayNameDraft}
                      onChange={(e) => setDisplayNameDraft(e.target.value)}
                      placeholder="Tu nombre o alias"
                      className="w-full h-9 px-3 rounded-lg bg-[#131C2E] border border-[#1E293B] text-xs text-slate-100 focus:outline-none focus:border-orange-400"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">
                      Franquicia favorita
                    </span>
                    <select
                      value={favoriteTeamDraft}
                      onChange={(e) => setFavoriteTeamDraft(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-[#131C2E] border border-[#1E293B] text-xs text-slate-100 focus:outline-none focus:border-orange-400"
                    >
                      <option value="">Sin equipo favorito</option>
                      {SORTED_TEAM_OPTIONS.map((t) => (
                        <option key={t.abbr} value={t.abbr}>
                          {t.name} ({t.abbr})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    disabled={savingProfile}
                    onClick={() => void handleSaveProfile()}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    {savingProfile ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : profileSavedFlash ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : null}
                    <span>
                      {savingProfile
                        ? 'Guardando…'
                        : profileSavedFlash
                        ? 'Perfil guardado'
                        : 'Guardar perfil'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Cloud Sync Summary */}
              <div className="pt-4 border-t border-[#1E293B] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                    {syncStatus === 'error' ? (
                      <CloudOff className="w-4 h-4 text-rose-400 shrink-0" />
                    ) : (
                      <Cloud className="w-4 h-4 text-emerald-400 shrink-0" />
                    )}
                    <span>Sincronización en la nube</span>
                  </div>
                  <button
                    type="button"
                    disabled={syncStatus === 'syncing'}
                    onClick={() => void handleManualSync()}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#1E293B] bg-[#131C2E] hover:bg-[#182338] text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-sky-400 ${
                        syncStatus === 'syncing' ? 'animate-spin' : ''
                      }`}
                    />
                    <span>
                      {syncStatus === 'syncing' ? 'Sincronizando…' : 'Sincronizar ahora'}
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2.5 text-center font-mono tabular-nums">
                  <div className="p-2.5 rounded-lg bg-[#131C2E] border border-[#1E293B]">
                    <p className="text-[11px] font-sans text-slate-400">Favoritos</p>
                    <p className="text-base font-bold text-slate-100 mt-0.5">
                      {watchlistCount}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#131C2E] border border-[#1E293B]">
                    <p className="text-[11px] font-sans text-slate-400">¿Quién es?</p>
                    <p className="text-base font-bold text-emerald-400 mt-0.5">
                      {cloudGamesSummary?.mysteryWon ?? 0}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#131C2E] border border-[#1E293B]">
                    <p className="text-[11px] font-sans text-slate-400">Rejilla 3×3</p>
                    <p className="text-base font-bold text-amber-400 mt-0.5">
                      {cloudGamesSummary?.gridTotalCellsSolved ?? 0}
                    </p>
                  </div>
                </div>

                <p className="text-[11px] text-slate-400">
                  {syncStatus === 'syncing'
                    ? 'Actualizando preferencias, favoritos y juegos en Firestore…'
                    : formattedLastSync
                    ? `Última sincronización verificada a las ${formattedLastSync}.`
                    : 'Sincronización automática activa al modificar tus favoritos o ajustes.'}
                </p>
              </div>

              {/* Footer Actions: Sign Out & Delete Cloud Data */}
              <div className="pt-4 border-t border-[#1E293B] flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void signOutUser()}
                    className="min-h-[38px] px-3.5 py-2 rounded-lg border border-[#1E293B] bg-[#131C2E] hover:bg-[#182338] text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5 text-slate-400" />
                    <span>Cerrar sesión</span>
                  </button>

                  {!confirmDeleteStep ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteStep(true)}
                      className="min-h-[38px] px-3 py-2 rounded-lg text-xs font-medium text-rose-400 hover:text-rose-300 hover:bg-rose-950/25 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Borrar datos de la nube</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteStep(false)}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[#1E293B] text-xs text-slate-300 hover:text-white"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={deletingCloud}
                        onClick={() => void handleDeleteCloudData()}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                      >
                        {deletingCloud && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        )}
                        <span>Confirmar borrado</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
