import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  BellOff,
  BellRing,
  CalendarDays,
  CheckCircle2,
  Clock,
  Gamepad2,
  Moon,
  RefreshCw,
  Send,
  Smartphone,
  Sparkles,
  Star,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { BrowserNotificationsCheckResult } from '../../hooks/useBrowserNotifications';
import {
  formatHourLabelEs,
  type BrowserMilestoneSeverityFilter,
  type BrowserNotificationChannel,
  type BrowserNotificationHistoryEntry,
  type BrowserNotificationPermissionState,
  type BrowserNotificationTarget,
  type BrowserNotificationsPrefs,
} from '../../utils/browserNotificationsEngine';
import {
  computeGlobalHubSummary,
  getGamesTodayIso,
  loadGamesStorageState,
} from '../../utils/gamesStorage';
import { loadScoutingRules } from '../../utils/scoutingRulesEngine';

export interface BrowserNotificationsModalProps {
  open: boolean;
  onClose: () => void;
  supported: boolean;
  isIOSNonStandalone: boolean;
  permission: BrowserNotificationPermissionState;
  prefs: BrowserNotificationsPrefs;
  isActive: boolean;
  gamesEnabled: boolean;
  watchlistCount: number;
  history: BrowserNotificationHistoryEntry[];
  onUpdatePrefs: (patch: Partial<BrowserNotificationsPrefs>) => void;
  onRequestPermissionAndEnable: () => Promise<BrowserNotificationPermissionState>;
  onSendTest: () => Promise<boolean>;
  onCheckNow: (opts?: {
    forceFetchMilestones?: boolean;
  }) => Promise<BrowserNotificationsCheckResult>;
  onClearHistory: () => void;
  onNavigateTarget: (target: BrowserNotificationTarget) => void;
}

const HOURS_0_23 = Array.from({ length: 24 }, (_, i) => i);
const GAMES_HOURS = Array.from({ length: 16 }, (_, i) => i + 8); // 08:00..23:00

function formatRelativeTimeEs(ts: number): string {
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'ahora mismo';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `hace ${diffMin} min`;
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) return `hace ${diffHours} h`;
  const diffDays = Math.round(diffHours / 24);
  return `hace ${diffDays} d`;
}

function getChannelLabel(channel: BrowserNotificationChannel): string {
  switch (channel) {
    case 'daily_games':
      return 'Juegos NBA';
    case 'scouting_rules':
      return 'Reglas Mi NBA';
    case 'milestones':
      return 'Hitos NBA';
    case 'new_gameday':
      return 'Jornadas';
    case 'test':
      return 'Prueba';
  }
}

function ToggleSwitch({
  checked,
  disabled = false,
  onChange,
  ariaLabel,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
        checked
          ? 'bg-orange-500 border-orange-400'
          : 'bg-[#0B1120] border-[#334155]'
      } ${disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

export function BrowserNotificationsModal({
  open,
  onClose,
  supported,
  isIOSNonStandalone,
  permission,
  prefs,
  isActive,
  gamesEnabled,
  watchlistCount,
  history,
  onUpdatePrefs,
  onRequestPermissionAndEnable,
  onSendTest,
  onCheckNow,
  onClearHistory,
  onNavigateTarget,
}: BrowserNotificationsModalProps) {
  const [busyAction, setBusyAction] = useState<'enable' | 'test' | 'check' | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'ok' | 'info' | 'warn';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!open) {
      setFeedback(null);
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const liveContext = useMemo(() => {
    if (!open) return { pendingGames: 0, activeRules: 0 };
    const gamesState = loadGamesStorageState();
    const gamesSummary = computeGlobalHubSummary(gamesState, getGamesTodayIso());
    const activeRules = loadScoutingRules().filter((r) => r.enabled).length;
    return {
      pendingGames: gamesSummary.pendingDailyCount,
      activeRules,
    };
  }, [open]);

  if (!open) return null;

  const controlsDisabled = !supported || permission !== 'granted' || !prefs.masterEnabled;

  const handleEnable = async () => {
    setBusyAction('enable');
    setFeedback(null);
    try {
      const next = await onRequestPermissionAndEnable();
      if (next === 'granted') {
        setFeedback({
          tone: 'ok',
          text: 'Permiso concedido. Ya tienes activos los avisos de RadarNBA en este navegador.',
        });
      } else if (next === 'denied') {
        setFeedback({
          tone: 'warn',
          text: 'El navegador bloqueó el permiso. Puedes reactivarlo en la configuración del sitio.',
        });
      } else if (next === 'unsupported') {
        setFeedback({
          tone: 'warn',
          text: 'Este navegador no soporta la API de Notificaciones Web.',
        });
      } else {
        setFeedback({
          tone: 'info',
          text: 'No se confirmó el permiso. Pulsa de nuevo cuando quieras activarlo.',
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleTest = async () => {
    setBusyAction('test');
    setFeedback(null);
    try {
      const ok = await onSendTest();
      setFeedback(
        ok
          ? {
              tone: 'ok',
              text: 'Notificación de prueba enviada al sistema operativo.',
            }
          : {
              tone: 'warn',
              text: 'No se pudo mostrar el aviso. Revisa el modo No Molestar del dispositivo.',
            }
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCheckNow = async () => {
    setBusyAction('check');
    setFeedback(null);
    try {
      const res = await onCheckNow({ forceFetchMilestones: true });
      if (res.reason === 'sent') {
        setFeedback({
          tone: 'ok',
          text: `${res.sentCount} ${
            res.sentCount === 1 ? 'aviso nuevo enviado' : 'avisos nuevos enviados'
          }.`,
        });
      } else if (res.reason === 'quiet_hours') {
        setFeedback({
          tone: 'info',
          text: `Horario silencioso activo (${formatHourLabelEs(
            prefs.quietHoursStart
          )}–${formatHourLabelEs(prefs.quietHoursEnd)}). No se enviaron avisos ahora.`,
        });
      } else if (res.reason === 'disabled' || res.reason === 'no_permission') {
        setFeedback({
          tone: 'warn',
          text: 'Activa primero las notificaciones y el permiso del navegador.',
        });
      } else {
        setFeedback({
          tone: 'info',
          text: 'Todo al día: no hay alertas nuevas pendientes según tus canales activos.',
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const severityOptions: Array<{
    value: BrowserMilestoneSeverityFilter;
    label: string;
  }> = [
    { value: 'epic', label: 'Solo épicos' },
    { value: 'high', label: 'Altos + épicos' },
    { value: 'all', label: 'Todos' },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="browser-notifs-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-[#0F172A] border border-[#283548] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#1E293B] bg-[#0B1120] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                isActive
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                  : 'bg-orange-500/15 border-orange-500/35 text-orange-400'
              }`}
            >
              {isActive ? (
                <BellRing className="w-4 h-4" />
              ) : (
                <Bell className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="browser-notifs-title"
                className="font-display text-base font-bold text-slate-100 truncate"
              >
                Notificaciones del Navegador
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Avisos opt-in locales · Sin cuentas externas · Tú eliges qué activar
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar preferencias de notificaciones"
            className="w-8 h-8 rounded-lg border border-[#1E293B] bg-[#131C2E] text-slate-400 hover:text-white flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {/* Permission / Activation Card */}
          <div className="rounded-xl border border-[#1E293B] bg-[#131C2E] p-3.5 sm:p-4 space-y-3">
            {!supported ? (
              <div className="flex items-start gap-2.5 text-xs text-slate-300">
                <BellOff className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-slate-100">
                    Navegador sin soporte para notificaciones web
                  </p>
                  <p className="text-slate-400 leading-relaxed">
                    {isIOSNonStandalone
                      ? 'En iPhone y iPad (iOS 16.4+), primero instala RadarNBA en tu pantalla de inicio desde Compartir → Añadir a pantalla de inicio y ábrela como app.'
                      : 'Este navegador o ventana incrustada no expone la API nativa de notificaciones.'}
                  </p>
                </div>
              </div>
            ) : isIOSNonStandalone && permission !== 'granted' ? (
              <div className="flex items-start gap-2.5 text-xs text-slate-300">
                <Smartphone className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-slate-100">
                    Paso previo en iOS Safari
                  </p>
                  <p className="text-slate-400 leading-relaxed">
                    Apple exige abrir RadarNBA desde la pantalla de inicio para activar notificaciones web. Pulsa{' '}
                    <strong className="text-slate-200">Compartir → Añadir a pantalla de inicio</strong>{' '}
                    y vuelve aquí desde el icono instalado.
                  </p>
                </div>
              </div>
            ) : permission === 'denied' ? (
              <div className="flex items-start gap-2.5 text-xs text-slate-300">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-rose-300">
                    Permiso bloqueado en este navegador
                  </p>
                  <p className="text-slate-400 leading-relaxed">
                    Para reactivarlo, pulsa el icono de ajustes/candado junto a la dirección web, cambia{' '}
                    <strong className="text-slate-200">Notificaciones</strong> a{' '}
                    <strong className="text-slate-200">Permitir</strong> y recarga la página.
                  </p>
                </div>
              </div>
            ) : permission === 'default' ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-slate-100">
                    Activa los avisos nativos de RadarNBA
                  </p>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    El navegador pedirá tu confirmación una única vez. Podrás pausar o elegir cada canal cuando quieras.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyAction === 'enable'}
                  onClick={() => void handleEnable()}
                  className="px-3.5 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  <span>
                    {busyAction === 'enable' ? 'Solicitando...' : 'Activar avisos'}
                  </span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 ${
                        prefs.masterEnabled ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-100">
                        {prefs.masterEnabled
                          ? 'Avisos del navegador activos'
                          : 'Avisos pausados temporalmente'}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Permiso concedido en este navegador.
                      </p>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={prefs.masterEnabled}
                    onChange={(next) => onUpdatePrefs({ masterEnabled: next })}
                    ariaLabel="Activar o pausar notificaciones del navegador"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#1E293B]">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleTest()}
                    className="px-3 py-1.5 rounded-lg border border-[#283548] bg-[#0B1120] hover:border-orange-500/45 text-xs font-medium text-slate-200 hover:text-white inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5 text-orange-400" />
                    <span>{busyAction === 'test' ? 'Enviando...' : 'Probar aviso'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null || !prefs.masterEnabled}
                    onClick={() => void handleCheckNow()}
                    className="px-3 py-1.5 rounded-lg border border-[#283548] bg-[#0B1120] hover:border-sky-500/45 text-xs font-medium text-slate-200 hover:text-white inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-sky-400 ${
                        busyAction === 'check' ? 'animate-spin' : ''
                      }`}
                    />
                    <span>
                      {busyAction === 'check' ? 'Comprobando...' : 'Comprobar ahora'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {feedback && (
              <div
                role="status"
                className={`rounded-lg px-3 py-2 text-[11px] font-medium border ${
                  feedback.tone === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : feedback.tone === 'warn'
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                    : 'bg-sky-500/10 border-sky-500/30 text-sky-300'
                }`}
              >
                {feedback.text}
              </div>
            )}
          </div>

          {/* Granular Channels */}
          <div className="space-y-2.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-0.5">
              Canales y eventos
            </h3>

            {/* 1. Daily Games Reminder */}
            {gamesEnabled && (
              <div className="rounded-xl border border-[#1E293B] bg-[#131C2E] p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Gamepad2 className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-100">
                        Recordatorio de Juegos NBA diarios
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                        Avisa una vez al día si te quedan retos pendientes (Jugador Misterioso, Rejilla 3×3, Quiniela, Contrato/Draft o Tiro a Ciegas).{' '}
                        <span className="font-mono text-slate-300">
                          Hoy: {liveContext.pendingGames}/5 pendientes.
                        </span>
                      </p>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={prefs.dailyGamesReminder}
                    disabled={controlsDisabled}
                    onChange={(next) => onUpdatePrefs({ dailyGamesReminder: next })}
                    ariaLabel="Activar recordatorio diario de Juegos NBA"
                  />
                </div>

                {prefs.dailyGamesReminder && (
                  <div className="pl-6.5 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1E293B]">
                    <label
                      htmlFor="notif-games-hour"
                      className="text-[11px] text-slate-400 inline-flex items-center gap-1.5"
                    >
                      <Clock className="w-3.5 h-3.5 text-slate-500" />
                      <span>Avisar a partir de las</span>
                    </label>
                    <select
                      id="notif-games-hour"
                      disabled={controlsDisabled}
                      value={prefs.gamesReminderHour}
                      onChange={(e) =>
                        onUpdatePrefs({ gamesReminderHour: Number(e.target.value) })
                      }
                      className="h-8 px-2.5 rounded-lg bg-[#0B1120] border border-[#283548] text-xs font-mono text-slate-100 focus:outline-none focus:border-orange-500 disabled:opacity-50"
                    >
                      {GAMES_HOURS.map((h) => (
                        <option key={h} value={h}>
                          {formatHourLabelEs(h)} (hora local)
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {/* 2. Mi NBA Scouting Rules */}
            <div className="rounded-xl border border-[#1E293B] bg-[#131C2E] p-3.5 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Star className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-100">
                      Alertas de tus Reglas de Scouting (Mi NBA)
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                      Te avisa cuando un jugador o equipo dispara alguna de tus reglas personalizadas de racha, L3/L5/L10 o delta de rol.{' '}
                      <span className="font-mono text-slate-300">
                        {liveContext.activeRules}{' '}
                        {liveContext.activeRules === 1 ? 'regla activa' : 'reglas activas'}.
                      </span>
                    </p>
                  </div>
                </div>
                <ToggleSwitch
                  checked={prefs.scoutingRulesAlerts}
                  disabled={controlsDisabled}
                  onChange={(next) => onUpdatePrefs({ scoutingRulesAlerts: next })}
                  ariaLabel="Activar alertas de reglas de scouting de Mi NBA"
                />
              </div>
              {liveContext.activeRules === 0 && (
                <div className="pl-6.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateTarget({ section: 'my_nba' });
                    }}
                    className="text-[11px] font-semibold text-orange-400 hover:text-orange-300 inline-flex items-center gap-1"
                  >
                    <span>Configurar reglas en Mi NBA</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>

            {/* 3. NBA Milestones */}
            <div className="rounded-xl border border-[#1E293B] bg-[#131C2E] p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Sparkles className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-100">
                      Hitos NBA destacados
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                      Explosiones anotadoras, triples-dobles, buzzer beaters y récords de carrera verificados.
                    </p>
                  </div>
                </div>
                <ToggleSwitch
                  checked={prefs.milestoneAlerts}
                  disabled={controlsDisabled}
                  onChange={(next) => onUpdatePrefs({ milestoneAlerts: next })}
                  ariaLabel="Activar avisos de hitos NBA destacados"
                />
              </div>

              {prefs.milestoneAlerts && (
                <div className="pl-6.5 space-y-2.5 pt-2 border-t border-[#1E293B]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400">Nivel mínimo</span>
                    <div className="inline-flex p-0.5 rounded-lg bg-[#0B1120] border border-[#1E293B]">
                      {severityOptions.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={controlsDisabled}
                          onClick={() =>
                            onUpdatePrefs({ milestonesMinSeverity: opt.value })
                          }
                          className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                            prefs.milestonesMinSeverity === opt.value
                              ? 'bg-orange-500 text-slate-950 font-semibold'
                              : 'text-slate-300 hover:text-white'
                          } disabled:opacity-50`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400">
                      Solo favoritos de Mi NBA ({watchlistCount})
                    </span>
                    <ToggleSwitch
                      checked={prefs.milestonesOnlyFavorites}
                      disabled={controlsDisabled}
                      onChange={(next) =>
                        onUpdatePrefs({ milestonesOnlyFavorites: next })
                      }
                      ariaLabel="Limitar hitos NBA solo a favoritos de Mi NBA"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 4. New Consolidated Gameday */}
            <div className="rounded-xl border border-[#1E293B] bg-[#131C2E] p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <CalendarDays className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-100">
                      Nueva jornada NBA consolidada
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                      Aviso único cuando se incorporan los marcadores cerrados de la última madrugada.
                    </p>
                  </div>
                </div>
                <ToggleSwitch
                  checked={prefs.newGamedayReady}
                  disabled={controlsDisabled}
                  onChange={(next) => onUpdatePrefs({ newGamedayReady: next })}
                  ariaLabel="Activar aviso de nueva jornada NBA consolidada"
                />
              </div>
            </div>
          </div>

          {/* Quiet Hours & Sound */}
          <div className="space-y-2.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-0.5">
              Horario silencioso y sonido
            </h3>

            <div className="rounded-xl border border-[#1E293B] bg-[#131C2E] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Moon className="w-4 h-4 text-indigo-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-100">
                      No molestar (Horario silencioso)
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Silencia los avisos automáticos durante tu franja de descanso.
                    </p>
                  </div>
                </div>
                <ToggleSwitch
                  checked={prefs.quietHoursEnabled}
                  disabled={controlsDisabled}
                  onChange={(next) => onUpdatePrefs({ quietHoursEnabled: next })}
                  ariaLabel="Activar horario silencioso"
                />
              </div>

              {prefs.quietHoursEnabled && (
                <div className="pl-6.5 grid grid-cols-2 gap-2.5 pt-2 border-t border-[#1E293B]">
                  <label className="space-y-1 text-[11px] text-slate-400">
                    <span>Desde</span>
                    <select
                      disabled={controlsDisabled}
                      value={prefs.quietHoursStart}
                      onChange={(e) =>
                        onUpdatePrefs({ quietHoursStart: Number(e.target.value) })
                      }
                      className="w-full h-8 px-2.5 rounded-lg bg-[#0B1120] border border-[#283548] text-xs font-mono text-slate-100 focus:outline-none focus:border-orange-500 disabled:opacity-50"
                    >
                      {HOURS_0_23.map((h) => (
                        <option key={`qs-${h}`} value={h}>
                          {formatHourLabelEs(h)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1 text-[11px] text-slate-400">
                    <span>Hasta</span>
                    <select
                      disabled={controlsDisabled}
                      value={prefs.quietHoursEnd}
                      onChange={(e) =>
                        onUpdatePrefs({ quietHoursEnd: Number(e.target.value) })
                      }
                      className="w-full h-8 px-2.5 rounded-lg bg-[#0B1120] border border-[#283548] text-xs font-mono text-slate-100 focus:outline-none focus:border-orange-500 disabled:opacity-50"
                    >
                      {HOURS_0_23.map((h) => (
                        <option key={`qe-${h}`} value={h}>
                          {formatHourLabelEs(h)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#1E293B]">
                <div className="flex items-center gap-2.5 min-w-0">
                  {prefs.silent ? (
                    <VolumeX className="w-4 h-4 text-slate-400 shrink-0" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-slate-300 shrink-0" />
                  )}
                  <span className="text-xs font-medium text-slate-200">
                    Notificaciones silenciosas (sin sonido)
                  </span>
                </div>
                <ToggleSwitch
                  checked={prefs.silent}
                  disabled={controlsDisabled}
                  onChange={(next) => onUpdatePrefs({ silent: next })}
                  ariaLabel="Enviar notificaciones sin sonido"
                />
              </div>
            </div>
          </div>

          {/* Local Alert Log */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Avisos enviados en este dispositivo ({history.length})
              </h3>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="text-[11px] text-slate-400 hover:text-rose-300 inline-flex items-center gap-1 transition-colors"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Limpiar</span>
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#283548] bg-[#0B1120]/60 px-4 py-4 text-center text-xs text-slate-400">
                Aún no se han enviado avisos en este dispositivo.
              </div>
            ) : (
              <div className="rounded-xl border border-[#1E293B] bg-[#131C2E] divide-y divide-[#1E293B] overflow-hidden">
                {history.slice(0, 8).map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateTarget(entry.target);
                    }}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-[#182338] transition-colors flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-orange-400 font-semibold">
                          {getChannelLabel(entry.channel)}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {formatRelativeTimeEs(entry.sentAt)}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-slate-100 truncate">
                        {entry.title}
                      </p>
                      <p className="text-[11px] text-slate-400 line-clamp-2">
                        {entry.body}
                      </p>
                    </div>
                    <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-1" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-[#1E293B] bg-[#0B1120] flex items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] text-slate-500 leading-snug">
            Se evalúan mientras tengas RadarNBA abierta o instalada como PWA.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#131C2E] hover:bg-[#182338] border border-[#283548] text-xs font-semibold text-slate-200 transition-colors shrink-0"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
