import { useState } from 'react';
import { Cloud, Loader2, LogIn, User as UserIcon } from 'lucide-react';
import { useUserAuth } from '../../context/UserAuthContext';

interface UserHeaderButtonProps {
  variant?: 'header' | 'drawer';
  onAfterClick?: () => void;
}

export function UserHeaderButton({
  variant = 'header',
  onAfterClick,
}: UserHeaderButtonProps) {
  const {
    user,
    profile,
    authReady,
    signingIn,
    syncStatus,
    setAccountModalOpen,
    signInWithGoogle,
  } = useUserAuth();
  const [imgFailed, setImgFailed] = useState(false);

  const displayName = profile?.displayName || user?.displayName || 'Mi cuenta';
  const photoUrl = !imgFailed ? (profile?.photoURL || user?.photoURL || '') : '';
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'RN';

  if (!authReady) {
    return (
      <div
        aria-hidden="true"
        className={
          variant === 'drawer'
            ? 'h-9 w-28 rounded-lg bg-[#131C2E] border border-[#1E293B] animate-pulse'
            : 'w-9 h-9 rounded-lg bg-[#131C2E] border border-[#1E293B] animate-pulse shrink-0'
        }
      />
    );
  }

  if (!user) {
    if (variant === 'drawer') {
      return (
        <button
          type="button"
          disabled={signingIn}
          onClick={() => {
            void signInWithGoogle().then((ok) => {
              if (ok) onAfterClick?.();
            });
          }}
          className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-sky-500/35 bg-sky-500/12 hover:bg-sky-500/20 text-sky-300 text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
        >
          {signingIn ? (
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          ) : (
            <LogIn className="w-4 h-4 shrink-0" />
          )}
          <span>{signingIn ? 'Conectando con Google…' : 'Iniciar sesión con Google'}</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        disabled={signingIn}
        onClick={() => setAccountModalOpen(true)}
        aria-label="Iniciar sesión con Google"
        title="Iniciar sesión con Google para sincronizar favoritos, juegos y preferencias"
        className="inline-flex items-center justify-center gap-1.5 min-w-[38px] min-h-[38px] sm:min-h-[36px] px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg border bg-[#131C2E] hover:bg-[#182338] border-[#1E293B] hover:border-sky-400/50 text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
      >
        {signingIn ? (
          <Loader2 className="w-3.5 h-3.5 text-sky-400 animate-spin shrink-0" />
        ) : (
          <LogIn className="w-3.5 h-3.5 text-sky-400 shrink-0" />
        )}
        <span className="hidden md:inline">Entrar</span>
      </button>
    );
  }

  if (variant === 'drawer') {
    return (
      <button
        type="button"
        onClick={() => {
          onAfterClick?.();
          setAccountModalOpen(true);
        }}
        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#1E293B] bg-[#131C2E] hover:bg-[#182338] flex items-center justify-between gap-2.5 text-left transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {photoUrl ? (
            <img
              src={photoUrl}
              alt={displayName}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-7 h-7 rounded-full object-cover border border-slate-400/25 shrink-0"
            />
          ) : (
            <span className="w-7 h-7 rounded-full bg-orange-500/20 border border-orange-400/40 text-orange-300 text-[11px] font-bold flex items-center justify-center shrink-0">
              {initials}
            </span>
          )}
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-100 truncate">
              {displayName}
            </p>
            <p className="text-[10.5px] text-slate-400 truncate">
              {profile?.favoriteTeamAbbr
                ? `${profile.favoriteTeamAbbr} · Cuenta sincronizada`
                : 'Cuenta sincronizada con Google'}
            </p>
          </div>
        </div>
        <Cloud
          className={`w-4 h-4 shrink-0 ${
            syncStatus === 'syncing'
              ? 'text-sky-400 animate-pulse'
              : syncStatus === 'error'
              ? 'text-rose-400'
              : 'text-emerald-400'
          }`}
        />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setAccountModalOpen(true)}
      aria-label={`Cuenta de ${displayName}`}
      title={`${displayName} · Gestionar perfil y sincronización en la nube`}
      className="inline-flex items-center gap-2 min-h-[38px] sm:min-h-[36px] pl-1.5 pr-2 sm:pr-2.5 py-1 rounded-lg border bg-[#131C2E] hover:bg-[#182338] border-[#1E293B] hover:border-sky-400/45 text-slate-200 hover:text-white transition-colors shrink-0"
    >
      {photoUrl ? (
        <img
          src={photoUrl}
          alt={displayName}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-6 h-6 rounded-full object-cover border border-slate-400/25 shrink-0"
        />
      ) : (
        <span className="w-6 h-6 rounded-full bg-orange-500/20 border border-orange-400/40 text-orange-300 text-[10px] font-bold inline-flex items-center justify-center shrink-0">
          {initials || <UserIcon className="w-3.5 h-3.5" />}
        </span>
      )}
      <span className="hidden xl:inline text-xs font-medium max-w-[108px] truncate">
        {displayName}
      </span>
    </button>
  );
}
