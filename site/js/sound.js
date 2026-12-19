// Sound. The buzzer is a real recording (sounds/buzzer.wav); the small beeps are made here.
// Browsers keep a page silent until someone touches it, so the first tap or key
// on the page unlocks the sound (see the bottom of this file).

// A sound that couldn't start within this time is dropped, not played late.
const STALE_MS = 600;

let ac = null, buzz = null;
const audio = () => (ac = ac || new AudioContext({ latencyHint: 'interactive' }));

// Load the buzzer right away, so the first press has no wait.
(async () => {
  const r = await fetch(new URL('../sounds/buzzer.wav', import.meta.url));
  if (!r.ok) throw new Error(r.status);
  buzz = await audio().decodeAudioData(await r.arrayBuffer());
})().catch(() => { /* buzzer() falls back to a beep */ });

/** Run `play` now, or as soon as the sound unlocks if that is still in time. */
function whenReady(play) {
  try {
    const a = audio();
    if (a.state === 'running') return play(a);
    const asked = performance.now();
    a.resume().then(() => { if (performance.now() - asked < STALE_MS) play(a); }).catch(() => {});
  } catch { /* no audio: the game still runs */ }
}

export function buzzer(vol = 0.6) {
  if (!buzz) return beep(330, 0.5);
  whenReady((a) => {
    const src = a.createBufferSource(), g = a.createGain();
    src.buffer = buzz; g.gain.value = vol;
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
