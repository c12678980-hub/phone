let context: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!context) context = new Ctor();
  if (context.state === 'suspended') void context.resume();
  return context;
}

function tone(frequency: number, start: number, duration: number, gain: number): void {
  const ctx = getContext();
  if (!ctx) return;
  const oscillator = ctx.createOscillator();
  const volume = ctx.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(frequency, ctx.currentTime + start);
  volume.gain.setValueAtTime(0, ctx.currentTime + start);
  volume.gain.linearRampToValueAtTime(gain, ctx.currentTime + start + 0.02);
  volume.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + duration);
  oscillator.connect(volume).connect(ctx.destination);
  oscillator.start(ctx.currentTime + start);
  oscillator.stop(ctx.currentTime + start + duration + 0.05);
}

/** Soft two-note chime for incoming requests and connection success. */
export function playChime(): void {
  tone(660, 0, 0.22, 0.05);
  tone(990, 0.14, 0.28, 0.04);
}

/** Alert ring used by the "ring device" remote action. */
export function playRing(): void {
  tone(880, 0, 0.16, 0.09);
  tone(1175, 0.18, 0.16, 0.08);
  tone(880, 0.36, 0.16, 0.09);
  tone(1175, 0.54, 0.24, 0.08);
}

export function vibrate(pattern: number | number[] = 120): boolean {
  try {
    if ('vibrate' in navigator) return navigator.vibrate(pattern);
  } catch {
    /* ignore */
  }
  return false;
}
