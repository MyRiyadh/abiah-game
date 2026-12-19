// Every sound in the game, made in the browser: no audio files to load or license.
// Browsers keep a page silent until someone touches it, so the first tap or key
// on the page unlocks the sound (see the bottom of this file).

// One buzzer per team, the same buzz on two notes, so you can tell who pressed.
const BUZZ_HZ = [233, 294];
const BUZZ_SEC = 0.55;
// A sound that couldn't start within this time is dropped, not played late.
const STALE_MS = 600;

/**
 * The classic game-show buzz, as raw samples: one steady electric pulse wave
 * that starts and stops dead. Built from its overtones so it stays clean; keep
 * it undistorted and above ~200 Hz, because deeper and dirtier sounds like an alarm.
 */
export function buzzerSamples(rate, hz) {
  const n = Math.round(rate * BUZZ_SEC), out = new Float32Array(n);
  const tones = [];
  for (let k = 1; k * hz < 6000; k++) {
    const f = k * hz, pulse = Math.sin(Math.PI * k * 0.18) / k;
    const bass = f / Math.hypot(f, 600), treble = 1 / (1 + (f / 3000) ** 2); // less hum, less hiss
    tones.push([k, pulse * bass * treble]);
  }
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    let v = 0;
    for (const [k, level] of tones) v += level * Math.cos(2 * Math.PI * hz * k * t);
    out[i] = v * Math.min(1, t / 0.005) * Math.min(1, (BUZZ_SEC - t) / 0.02);
    peak = Math.max(peak, Math.abs(out[i]));
  }
  for (let i = 0; i < n; i++) out[i] /= peak;
  return out;
}

let ac = null;
const buffers = [];
function audio() {
  if (!ac) {
    ac = new AudioContext({ latencyHint: 'interactive' });
    BUZZ_HZ.forEach((hz, t) => {
      const s = buzzerSamples(ac.sampleRate, hz);
      buffers[t] = ac.createBuffer(1, s.length, ac.sampleRate);
      buffers[t].copyToChannel(s, 0);
    });
  }
  return ac;
}
/** Run `play` now, or as soon as the sound unlocks if that is still in time. */
function whenReady(play) {
  try {
    const a = audio();
    if (a.state === 'running') return play(a);
    const asked = performance.now();
    a.resume().then(() => { if (performance.now() - asked < STALE_MS) play(a); }).catch(() => {});
  } catch { /* no audio: the game still runs */ }
}

/** The buzzer of team 0 or 1. */
export function buzzer(team, vol = 0.45) {
  whenReady((a) => {
    const src = a.createBufferSource(), g = a.createGain();
    src.buffer = buffers[team === 1 ? 1 : 0]; g.gain.value = vol;
    src.connect(g); g.connect(a.destination); src.start();
  });
}
export function beep(f, d, type = 'square', vol = 0.12) {
  whenReady((a) => {
    const o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.value = f; g.gain.value = vol;
    o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + d);
  });
}
export const jingle = () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.12), i * 110));
/** Wrong answer: two falling notes, so nobody mistakes it for a buzzer. */
export const wrong = () => { beep(294, 0.16); setTimeout(() => beep(196, 0.38), 170); };

/** True when this page can make a sound right now. */
export const soundOn = () => !!ac && ac.state === 'running';

// iPhones mute web sound when the side switch is on silent, unless the page says it plays media.
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older Safari */ }

const unlock = () => { try { const a = audio(); if (a.state !== 'running') a.resume().catch(() => {}); } catch { /* no audio */ } };
for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(type, unlock, { capture: true, passive: true });
