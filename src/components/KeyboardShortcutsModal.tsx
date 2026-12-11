import { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';
import { GLOBAL_CHORD_DESTINATIONS } from '../utils/keyboardShortcuts';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

function KeyCap({ children }: { children: string }) {
  return (
    <kbd className="inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-md font-mono tabular-nums text-[11px] font-semibold bg-[#EEF3F9] dark:bg-[#0B1120] text-slate-800 dark:text-slate-100 border border-[#CBD5E1] dark:border-slate-600/80 shadow-[0_1px_0_rgba(15,23,42,0.08)] dark:shadow-[0_1px_0_rgba(0,0,0,0.45)] whitespace-nowrap shrink-0">
      {children}
    </kbd>
  );
}

function ShortcutRow({
  keys,
  label,
  separator = '+',
}: {
  keys: string[];
  label: string;
  separator?: '+' | 'then';
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-xs">
      <span className="text-slate-700 dark:text-slate-300 leading-snug">
        {label}
      </span>
      <span className="inline-flex items-center gap-1 shrink-0">
        {keys.map((k, idx) => (
          <span key={`${k}-${idx}`} className="inline-flex items-center gap-1">
            {idx > 0 && (
              <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
                {separator === 'then' ? '→' : '+'}
              </span>
            )}
            <KeyCap>{k}</KeyCap>
          </span>
        ))}
      </span>
    </div>
  );
}

export function KeyboardShortcutsModal({
  open,
  onClose,
}: KeyboardShortcutsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Guía rápida de atajos de teclado"
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-5"
    >
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-3xl max-h-[86vh] bg-white dark:bg-[#0F172A] border border-[#D5E0EC] dark:border-[#283548] rounded-xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 bg-[#F4F7FB] dark:bg-[#0B1120] border-b border-[#D5E0EC] dark:border-[#1E293B] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-orange-500/15 border border-orange-500/35 flex items-center justify-center shrink-0">
              <Keyboard className="w-4 h-4 text-orange-600 dark:text-orange-400" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 leading-tight">
                Atajos de Teclado de RadarNBA
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Navegación rápida en escritorio · Desactivados automáticamente al escribir en campos de texto
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar guía de atajos"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-[#E2EBF5] dark:hover:bg-[#1E293B] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Column 1: Global + GameDay + Scouting */}
          <div className="space-y-5">
            <section className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-orange-600 dark:text-orange-400 border-b border-[#D5E0EC] dark:border-[#1E293B] pb-1.5">
                Globales y Buscador
              </h3>
              <div className="divide-y divide-[#E6EEF8] dark:divide-[#1E293B]/60">
                <ShortcutRow keys={['Ctrl', 'K']} label="Abrir buscador global e historial reciente" />
                <ShortcutRow keys={['/']} label="Acceso rápido al buscador global" />
                <ShortcutRow keys={['?']} label="Abrir o cerrar esta guía de atajos" />
                <ShortcutRow keys={['Esc']} label="Cerrar ventana, modal o ficha activa" />
              </div>
            </section>

            <section className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-orange-600 dark:text-orange-400 border-b border-[#D5E0EC] dark:border-[#1E293B] pb-1.5">
                Analizador de Jornadas
              </h3>
              <div className="divide-y divide-[#E6EEF8] dark:divide-[#1E293B]/60">
                <ShortcutRow keys={['←']} label="Ir a la jornada anterior" />
                <ShortcutRow keys={['→']} label="Ir a la jornada siguiente" />
                <ShortcutRow keys={['C']} label="Desplegar o plegar la crónica global" />
                <ShortcutRow keys={['P']} label="Saltar a la previa de la próxima jornada" />
              </div>
            </section>

            <section className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-orange-600 dark:text-orange-400 border-b border-[#D5E0EC] dark:border-[#1E293B] pb-1.5">
                Acta Oficial de Partido
              </h3>
              <div className="divide-y divide-[#E6EEF8] dark:divide-[#1E293B]/60">
                <ShortcutRow keys={['1']} label="Crónica periodística y scouting" />
                <ShortcutRow keys={['2']} label="Cara a cara: equipos y líderes" />
                <ShortcutRow keys={['3']} label="Box Score oficial completo" />
              </div>
            </section>
          </div>

          {/* Column 2: Inspector + Section Jumps */}
          <div className="space-y-5">
            <section className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-orange-600 dark:text-orange-400 border-b border-[#D5E0EC] dark:border-[#1E293B] pb-1.5">
                Ficha Inspectora (Jugador / Equipo)
              </h3>
              <div className="divide-y divide-[#E6EEF8] dark:divide-[#1E293B]/60">
                <ShortcutRow keys={['1–7']} label="Cambiar directamente de pestaña" />
                <ShortcutRow keys={['[', ']']} label="Pestaña anterior / siguiente" separator="then" />
                <ShortcutRow keys={['S']} label="Añadir o quitar de Favoritos (Mi NBA)" />
                <ShortcutRow keys={['D']} label="Enviar jugador al Duelo Directo 1v1" />
                <ShortcutRow keys={['T']} label="Abrir jugador o equipo en Trade Machine" />
              </div>
            </section>

            <section className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-orange-600 dark:text-orange-400 border-b border-[#D5E0EC] dark:border-[#1E293B] pb-1.5">
                Saltos Directos a Secciones (Pulsa G y luego…)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 divide-y sm:divide-y-0 divide-[#E6EEF8] dark:divide-[#1E293B]/60">
                {GLOBAL_CHORD_DESTINATIONS.map((dest) => (
                  <ShortcutRow
                    key={dest.section}
                    keys={['G', dest.key.toUpperCase()]}
                    label={dest.shortLabel}
                    separator="then"
                  />
                ))}
              </div>
            </section>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 bg-[#F4F7FB] dark:bg-[#0B1120] border-t border-[#D5E0EC] dark:border-[#1E293B] flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            En el buscador <strong className="font-mono text-slate-700 dark:text-slate-200">Ctrl+K</strong> usa{' '}
            <strong className="font-mono text-slate-700 dark:text-slate-200">Shift+Enter</strong> para Duelo 1v1 y{' '}
            <strong className="font-mono text-slate-700 dark:text-slate-200">Alt+Enter</strong> para Tramos.
          </span>
          <span className="font-mono shrink-0">Esc cerrar</span>
        </div>
      </div>
    </div>
  );
}

export function KeyboardChordToast({ visible }: { visible: boolean }) {
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-[65] max-w-md bg-white/95 dark:bg-[#0F172A]/95 border border-orange-500/50 rounded-xl shadow-2xl px-3.5 py-2.5 backdrop-blur-md pointer-events-none"
    >
      <div className="flex items-center gap-2 mb-1.5">
        <KeyCap>G</KeyCap>
        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          Ir a sección…
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono text-slate-600 dark:text-slate-300">
        {GLOBAL_CHORD_DESTINATIONS.map((d) => (
          <span key={d.section} className="inline-flex items-center gap-1">
            <strong className="text-orange-600 dark:text-orange-400">
              {d.key.toUpperCase()}
            </strong>
            <span className="font-sans text-slate-700 dark:text-slate-300">
              {d.shortLabel}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}
