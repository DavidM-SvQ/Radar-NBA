import type { ActiveSection } from '../types/nba';

export interface GlobalChordDestination {
  key: string;
  section: ActiveSection;
  label: string;
  shortLabel: string;
}

export const GLOBAL_CHORD_DESTINATIONS: GlobalChordDestination[] = [
  { key: 'h', section: 'home', label: 'Resumen del Día', shortLabel: 'Inicio' },
  {
    key: 'j',
    section: 'gameday',
    label: 'Analizador de Jornadas',
    shortLabel: 'Jornadas',
  },
  {
    key: 'c',
    section: 'standings',
    label: 'Clasificación y Playoffs',
    shortLabel: 'Clasif.',
  },
  {
    key: 'p',
    section: 'players',
    label: 'Jugadores NBA',
    shortLabel: 'Jugadores',
  },
  {
    key: 'e',
    section: 'teams',
    label: 'Equipos NBA',
    shortLabel: 'Equipos',
  },
  {
    key: 'd',
    section: 'duel',
    label: 'Duelo Directo 1v1',
    shortLabel: 'Duelo 1v1',
  },
  {
    key: 't',
    section: 'contracts',
    label: 'Contratos y Trade Machine',
    shortLabel: 'Trade',
  },
  {
    key: 'm',
    section: 'my_nba',
    label: 'Mi NBA · Favoritos',
    shortLabel: 'Mi NBA',
  },
  {
    key: 'l',
    section: 'injuries',
    label: 'Parte de Lesiones',
    shortLabel: 'Lesiones',
  },
  {
    key: 'a',
    section: 'anomalies',
    label: 'Radar de Anomalías',
    shortLabel: 'Anomalías',
  },
];

export const GLOBAL_CHORD_BY_KEY: Record<string, GlobalChordDestination> =
  GLOBAL_CHORD_DESTINATIONS.reduce((acc, item) => {
    acc[item.key] = item;
    return acc;
  }, {} as Record<string, GlobalChordDestination>);

/**
 * Returns true if the keyboard event originated from a form control or editable
 * element so single-key / chord shortcuts never hijack user typing.
 */
export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  if (target.isContentEditable) return true;
  const role = target.getAttribute('role');
  if (role === 'textbox' || role === 'searchbox' || role === 'combobox') {
    return true;
  }
  return Boolean(target.closest('[contenteditable="true"]'));
}
