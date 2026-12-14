import { describe, expect, it, vi } from 'vitest';
import { appLogger } from '../logger';
import {
  classifyAbsenceOrDnp,
  translateMedicalDetailEs,
} from '../../server/scouting/scoutingMedicalEs';
import {
  buildShortPlayerName,
  computeNextGameFatigue,
  normalizeEspnTeamAbbr,
  parseIsoMinutes,
  parsePbpClockRemaining,
} from '../../server/scouting/scoutingConstants';

describe('Fase 31B — Client Logger & Strictly Typed Scouting Helpers', () => {
  it('suppresses console.warn and console.error inside automated Vitest runs', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      appLogger.warn('TestScope', 'warning message', { code: 1 });
      appLogger.error('TestScope', 'error message', new Error('boom'));
      expect(warnSpy).not.toHaveBeenCalled();
      expect(errSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
      errSpy.mockRestore();
    }
  });

  it('translates medical injury details cleanly into Spanish', () => {
    expect(translateMedicalDetailEs('Left ankle sprain')).toBe(
      'esguince de tobillo izquierdo'
    );
    expect(translateMedicalDetailEs('Right knee soreness')).toBe(
      'molestias en rodilla derecha'
    );
    expect(translateMedicalDetailEs('Concussion protocol')).toBe(
      'protocolo de conmoción cerebral'
    );
  });

  it('classifies absences and DNP reasons accurately', () => {
    const coach = classifyAbsenceOrDnp(true, 'DNP - Coach Decision', '', null);
    expect(coach.statusType).toBe('coach_decision');

    const rest = classifyAbsenceOrDnp(false, 'INACTIVE_REST', 'Rest', null);
    expect(rest.statusType).toBe('rest');

    const injury = classifyAbsenceOrDnp(false, 'INACTIVE_INJURY', 'Left knee sprain', null);
    expect(injury.statusType).toBe('injury');
    expect(injury.note).toContain('esguince de rodilla izquierda');
  });

  it('parses ISO minutes, PBP clocks, short names, team abbrs, and fatigue', () => {
    expect(parseIsoMinutes('PT34M12.00S')).toEqual({
      decimal: 34.2,
      formatted: '34:12',
    });
    expect(parsePbpClockRemaining('PT01M05.40S', 4)).toBe('1:05');
    expect(parsePbpClockRemaining('PT06M00.00S', 5)).toBe(''); // OT max 5:00
    expect(buildShortPlayerName('Victor Wembanyama')).toBe('V. Wembanyama');
    expect(normalizeEspnTeamAbbr('sa')).toBe('SAS');
    expect(normalizeEspnTeamAbbr('gs')).toBe('GSW');

    const b2b = computeNextGameFatigue('2026-12-10', '2026-12-11');
    expect(b2b.isBackToBackNext).toBe(true);
    expect(b2b.restDays).toBe(0);
  });
});
