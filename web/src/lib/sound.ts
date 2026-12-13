/**
 * Sound, off by default. Everything is synthesised with Web Audio (no files): the dull thump of
 * a rubber stamp, the rustle of a sheet of paper for the page curtain, and a dry tick when a ring
 * of the seal is set. The choice is remembered in localStorage. The AudioContext is only created
 * by the click that turns sound on, so browsers never block it.
 */

export type SoundName = "stamp" | "paper" | "tick";

const KEY = "proofpass.sound";
let on = false;
try {
  on = localStorage.getItem(KEY) === "1";
} catch {
  /* storage blocked: stays off */
}

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
const listeners = new Set<(on: boolean) => void>();

export const soundOn = () => on;

export function onSoundChange(fn: (on: boolean) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function audio(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  // one second of white noise, reused by every sound that needs grain
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}

/** Call from a click: turning sound on needs a user gesture to start the audio context. */
export function setSound(next: boolean) {
  on = next;
  try {
    localStorage.setItem(KEY, next ? "1" : "0");
  } catch {
    /* not remembered */
  }
  if (next) {
    void audio()?.resume();
    play("tick");
  }
  listeners.forEach((fn) => fn(next));
}

function burst(a: AudioContext, at: number, dur: number, type: BiquadFilterType, freq: number, q: number, peak: number, attack = 0.004) {
  const src = a.createBufferSource();
  src.buffer = noise;
  const f = a.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start(at, Math.random() * 0.3, dur + 0.05);
  return f;
}

/** Plays one sound if sound is on. `level` scales it (1 = full). */
export function play(name: SoundName, level = 1) {
  if (!on) return;
  const a = audio();
  if (!a || !noise) return;
  if (a.state === "suspended") void a.resume();
  const t = a.currentTime + 0.01;
  if (name === "stamp") {
    // the body: a low sine that drops in pitch as the rubber flattens
    const o = a.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(44, t + 0.2);
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.9 * level, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + 0.42);
    // the slap of rubber on paper, and a soft papery tail
    burst(a, t, 0.09, "lowpass", 1100, 0.8, 0.55 * level, 0.002);
    burst(a, t + 0.01, 0.22, "bandpass", 2600, 0.9, 0.08 * level, 0.01);
  } else if (name === "paper") {
    // a sheet sliding over another: band-passed noise whose band rises as it moves
    const f = burst(a, t, 0.55, "bandpass", 1400, 0.7, 0.16 * level, 0.14);
    f.frequency.setValueAtTime(1400, t);
    f.frequency.exponentialRampToValueAtTime(4200, t + 0.5);
  } else {
    burst(a, t, 0.035, "bandpass", 4200, 3, 0.12 * level, 0.001);
  }
}
