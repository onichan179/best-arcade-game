// Sound only: every effect is a small WebAudio synth (oscillator sweeps and filtered
// noise), so the game ships no audio files and makes no network request. The context is
// created lazily on the first user gesture; until then every call is a silent no-op.
let context = null;
let master = null;
let muted = false;

export function ensureAudio() {
  if (context !== null) {
    if (context.state === 'suspended') context.resume().catch(() => {});
    return;
  }
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = 0.16;
    master.connect(context.destination);
  } catch {
    context = null;
  }
}

export function toggleMute() {
  muted = !muted;
  if (master !== null) master.gain.value = muted ? 0 : 0.16;
  return muted;
}

function tone(freqFrom, freqTo, duration, type, volume, when) {
  if (context === null || master === null || muted) return;
  try {
    const start = context.currentTime + (when || 0);
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqFrom), start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), start + duration);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  } catch {
    // Audio is decoration: a failure here must never break the game.
  }
}

function noise(duration, volume, cutoff, when) {
  if (context === null || master === null || muted) return;
  try {
    const start = context.currentTime + (when || 0);
    const length = Math.max(1, Math.floor(context.sampleRate * duration));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(start);
  } catch {
    // Audio is decoration: a failure here must never break the game.
  }
}

/** A short laser zap, pitched down slightly each shot so a held trigger stays musical. */
export function playShoot(step) {
  tone(880 - Math.min(step, 12) * 24, 220, 0.09, 'square', 0.5);
}

/** A burst of noise with a low thump underneath. */
export function playExplosion(big) {
  noise(big ? 0.5 : 0.28, big ? 0.9 : 0.6, big ? 900 : 1400);
  tone(big ? 160 : 220, 40, big ? 0.45 : 0.25, 'sine', 0.8);
}

/** The player took a hit: a harsh downward saw. */
export function playHit() {
  tone(320, 60, 0.35, 'sawtooth', 0.7);
  noise(0.2, 0.5, 1000);
}

/** A power-up: two rising notes. */
export function playPowerup() {
  tone(520, 520, 0.09, 'sine', 0.6);
  tone(780, 780, 0.14, 'sine', 0.6, 0.09);
}

/** A new wave: a rising arpeggio. */
export function playWaveStart() {
  tone(330, 330, 0.1, 'triangle', 0.5);
  tone(440, 440, 0.1, 'triangle', 0.5, 0.1);
  tone(660, 660, 0.16, 'triangle', 0.5, 0.2);
}

/** Game over: three slow falling notes. */
export function playGameOver() {
  tone(392, 392, 0.25, 'triangle', 0.6);
  tone(311, 311, 0.25, 'triangle', 0.6, 0.25);
  tone(233, 233, 0.5, 'triangle', 0.6, 0.5);
}

/** The boss warning: a two-tone alarm, twice. */
export function playBossWarning() {
  for (let i = 0; i < 2; i += 1) {
    tone(520, 520, 0.16, 'square', 0.5, i * 0.4);
    tone(392, 392, 0.16, 'square', 0.5, i * 0.4 + 0.18);
  }
  noise(0.5, 0.4, 800, 0);
}

/** A near miss: one quick high blip, for a graze that paid. */
export function playNearMiss() {
  tone(1320, 1760, 0.08, 'sine', 0.5);
}

/** A kill's chime climbs a semitone ladder with the combo, so a hot streak sounds hot. */
export function playComboKill(combo) {
  const base = 440 * Math.pow(2, Math.min(combo - 1, 16) / 12);
  tone(base, base * 1.5, 0.12, 'triangle', 0.55);
}
