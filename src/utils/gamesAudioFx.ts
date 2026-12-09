// Subtle procedural Web Audio API sound effects for RadarNBA Games (no external assets required)

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType,
  gainPeak: number,
  delaySec = 0
): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  } catch {
    // Ignore Web Audio restrictions
  }
}

export type GameSoundKind = 'tap' | 'close' | 'hit' | 'miss' | 'victory';

export function playGameSound(kind: GameSoundKind, enabled: boolean): void {
  if (!enabled) return;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    // Keep audio quiet unless explicitly unmuted; still allow subtle feedback
  }
  switch (kind) {
    case 'tap':
      playTone(520, 0.055, 'triangle', 0.04);
      break;
    case 'close':
      playTone(440, 0.09, 'sine', 0.055, 0);
      playTone(554.37, 0.11, 'sine', 0.05, 0.065);
      break;
    case 'hit':
      playTone(587.33, 0.09, 'triangle', 0.06, 0);
      playTone(880, 0.14, 'triangle', 0.06, 0.07);
      break;
    case 'miss':
      playTone(230, 0.11, 'sawtooth', 0.03, 0);
      playTone(185, 0.14, 'sawtooth', 0.028, 0.08);
      break;
    case 'victory':
      playTone(523.25, 0.1, 'triangle', 0.06, 0);
      playTone(659.25, 0.1, 'triangle', 0.06, 0.08);
      playTone(783.99, 0.12, 'triangle', 0.065, 0.16);
      playTone(1046.5, 0.24, 'triangle', 0.07, 0.25);
      break;
  }
}
