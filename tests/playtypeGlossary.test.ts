import { describe, expect, it } from 'vitest';
import {
  getPlaytypeGlossaryByKey,
  PLAYTYPE_GLOSSARY_ENTRIES,
  resolvePlaytypeGlossaryTerm,
  splitTextWithPlaytypeTerms,
} from '../src/utils/playtypeGlossary';

describe('playtypeGlossary', () => {
  it('resolves all 11 official Synergy playtype keys with Spanish explanations', () => {
    const synergyKeys = [
      'Spotup',
      'PRBallHandler',
      'PRRollMan',
      'Transition',
      'Isolation',
      'Cut',
      'Handoff',
      'OffRebound',
      'OffScreen',
      'Postup',
      'Misc',
    ];
    for (const key of synergyKeys) {
      const entry = getPlaytypeGlossaryByKey(key);
      expect(entry, `Missing glossary entry for ${key}`).toBeTruthy();
      expect(entry!.shortExplanation.length).toBeGreaterThan(25);
      expect(entry!.howToSpotIt.length).toBeGreaterThan(20);
    }
  });

  it('detects Spanish and English playtype names inline inside chronicle sentences without breaking surrounding text', () => {
    const sentence =
      'Denver basó su ataque en Mano a Mano (DHO) y P&R Continuador / Roll Man, mientras Boston respondió con Spot-Up y Salida de Bloqueo Indirecto.';
    const parts = splitTextWithPlaytypeTerms(sentence);
    const matched = parts.filter((p) => p.entry !== null);

    expect(matched.map((m) => m.text)).toEqual([
      'Mano a Mano (DHO)',
      'P&R Continuador / Roll Man',
      'Spot-Up',
      'Salida de Bloqueo Indirecto',
    ]);
    expect(matched.map((m) => m.entry?.synergyKey)).toEqual([
      'Handoff',
      'PRRollMan',
      'Spotup',
      'OffScreen',
    ]);
    expect(parts.map((p) => p.text).join('')).toBe(sentence);
  });

  it('detects tactical coverages and actions while avoiding false positives on ordinary Spanish words', () => {
    const tactical =
      'Ajustaron con defensa drop ante el Pick & Roll, alternaron con zona 2-3 y castigaron el closeout con un Pull-Up.';
    const matched = splitTextWithPlaytypeTerms(tactical)
      .filter((p) => p.entry !== null)
      .map((p) => p.entry?.id);
    expect(matched).toEqual([
      'defense_drop',
      'pick_and_roll_general',
      'defense_zone_23',
      'closeout',
      'pull_up',
    ]);

    const ordinary =
      'El equipo realizó un corte de luz en la zona norte y cambió el ritmo sin problemas.';
    const ordinaryMatches = splitTextWithPlaytypeTerms(ordinary).filter(
      (p) => p.entry !== null
    );
    expect(ordinaryMatches).toHaveLength(0);
  });

  it('matches longest pattern first and stays case-insensitive', () => {
    expect(resolvePlaytypeGlossaryTerm('pick and roll manejador')?.synergyKey).toBe(
      'PRBallHandler'
    );
    expect(resolvePlaytypeGlossaryTerm('catch & shoot')?.synergyKey).toBe('Spotup');
    expect(resolvePlaytypeGlossaryTerm('dho')?.synergyKey).toBe('Handoff');
    expect(PLAYTYPE_GLOSSARY_ENTRIES.length).toBeGreaterThanOrEqual(20);
  });
});
