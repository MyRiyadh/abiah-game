// Shared bits for every page: constants, Riyadh dates, sound, effects, QR.

export const HOST_ID = 'myriyadh-abiah-host';
export const ROUNDS = 10;
export const T_BUZZ = 15;
export const T_ANSWER = 10;
export const T_STEAL = 8;
export const PTS = 10;
export const PTS_STEAL = 5;
export const MAX_TEAM = 24;
export const MAX_PLAYER = 20;
export const LETTERS = 'أبجد';
export const SITE_URL = 'https://my-riyadh.com/ar?utm_source=abiah&utm_medium=qr&utm_campaign=game';

// Abiah runs 11–15 January 2027. Any other day saves to the "تجربة" board.
export const EVENT_DAYS = [
  { key: '2027-01-11', label: 'الإثنين 11 يناير' },
  { key: '2027-01-12', label: 'الثلاثاء 12 يناير' },
  { key: '2027-01-13', label: 'الأربعاء 13 يناير' },
  { key: '2027-01-14', label: 'الخميس 14 يناير' },
  { key: '2027-01-15', label: 'الجمعة 15 يناير' },
];
export const TRIAL = 'trial';
export const TRIAL_LABEL = 'تجربة';

const riyadhFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' });
/** Calendar date in Riyadh as YYYY-MM-DD, whatever the laptop's own time zone is. */
export const riyadhDate = (d = new Date()) => riyadhFmt.format(d);
export const boardKeyFor = (d = new Date()) => {
  const k = riyadhDate(d);
  return EVENT_DAYS.some((x) => x.key === k) ? k : TRIAL;
};
export const boardLabel = (k) => (EVENT_DAYS.find((x) => x.key === k) || { label: TRIAL_LABEL }).label;

export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const pad2 = (n) => String(n).padStart(2, '0');
const CTRL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
/** Trim, drop control and bidi characters, collapse spaces, cap length. */
export const clean = (s, max) => Array.from(String(s ?? '').replace(CTRL, '').replace(/\s+/g, ' ').trim()).slice(0, max).join('').trim();
export const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function readJSON(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; }
}
export function writeJSON(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage full or blocked: the game still runs */ }
}

// Pixel-art sprite from the prototype, injected once per page.
const SPRITE = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<symbol id="sky" viewBox="0 0 200 48" shape-rendering="crispEdges">
<rect x="0" y="44" width="200" height="4"/>
<rect x="8" y="32" width="34" height="12"/><rect x="8" y="24" width="7" height="20"/><rect x="35" y="24" width="7" height="20"/><rect x="9" y="22" width="2" height="2"/><rect x="12" y="22" width="2" height="2"/><rect x="36" y="22" width="2" height="2"/><rect x="39" y="22" width="2" height="2"/><rect x="18" y="30" width="2" height="2"/><rect x="22" y="30" width="2" height="2"/><rect x="26" y="30" width="2" height="2"/><rect x="30" y="30" width="2" height="2"/>
<rect x="54" y="28" width="2" height="16"/><rect x="47" y="26" width="16" height="2"/><rect x="49" y="24" width="12" height="2"/><rect x="45" y="28" width="4" height="2"/><rect x="61" y="28" width="4" height="2"/><rect x="44" y="30" width="2" height="2"/><rect x="64" y="30" width="2" height="2"/>
<rect x="72" y="30" width="20" height="14"/><rect x="72" y="10" width="5" height="20"/><rect x="87" y="10" width="5" height="20"/><rect x="73" y="6" width="4" height="4"/><rect x="87" y="6" width="4" height="4"/><rect x="74" y="3" width="3" height="3"/><rect x="87" y="3" width="3" height="3"/><rect x="77" y="9" width="10" height="2"/><rect x="77" y="26" width="2" height="4"/><rect x="85" y="26" width="2" height="4"/>
<rect x="104" y="34" width="18" height="10"/><rect x="105" y="26" width="16" height="8"/><rect x="107" y="18" width="12" height="8"/><rect x="109" y="12" width="8" height="6"/><rect x="110" y="8" width="6" height="4"/><rect x="111" y="7" width="4" height="6"/><rect x="112" y="1" width="2" height="7"/>
<rect x="136" y="30" width="2" height="14"/><rect x="129" y="28" width="16" height="2"/><rect x="131" y="26" width="12" height="2"/><rect x="127" y="30" width="4" height="2"/><rect x="143" y="30" width="4" height="2"/>
<rect x="150" y="30" width="14" height="14"/><rect x="152" y="26" width="10" height="4"/><rect x="166" y="22" width="10" height="22"/><rect x="178" y="34" width="22" height="10"/><rect x="182" y="28" width="12" height="6"/>
</symbol>
<symbol id="crown" viewBox="0 0 12 9" shape-rendering="crispEdges"><path d="M0 1h2v2h1v-2h2v2h2v-2h2v2h1v-2h2v8h-12z"/></symbol>
<symbol id="star" viewBox="0 0 7 7" shape-rendering="crispEdges"><path d="M3 0h1v2h1v1h2v1h-2v1h-1v2h-1v-2h-1v-1h-2v-1h2v-1h1z"/></symbol>
</defs></svg>`;
document.body.insertAdjacentHTML('afterbegin', SPRITE);

/** Skyline strip; `tiles` repeats the 200×48 tile so wide screens get a long, low skyline. */
export const sky = (tiles = 1, cls = 'sky') =>
  `<svg class="${cls}" viewBox="0 0 ${200 * tiles} 48" aria-hidden="true">${Array.from({ length: tiles }, (_, i) => `<use href="#sky" x="${i * 200}"/>`).join('')}</svg>`;
export const STARS = '<div class="stars">' + [[8, 12], [22, 30], [46, 8], [64, 24], [82, 10], [93, 34]]
  .map(([x, y], i) => `<svg style="left:${x}%;top:${y}%;animation-delay:${i * 0.23}s"><use href="#star"/></svg>`).join('') + '</div>';

// Sound: WebAudio square waves, as in the prototype.
let ac = null;
export function beep(f, d, type = 'square', vol = 0.07) {
  try {
    ac = ac || new AudioContext();
    if (ac.state === 'suspended') ac.resume();
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = f; g.gain.value = vol;
    o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + d);
  } catch { /* no audio: fine */ }
}
export const jingle = () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.12), i * 110));
export const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

export function confetti(fx, n) {
  if (calm() || !fx) return;
  const c = ['#DFAC4A', '#8CCBA8', '#E8643C', '#F7EFDD', '#2F5D44'];
  for (let i = 0; i < n; i++) {
    const e = document.createElement('i');
    e.className = 'cf';
    e.style.cssText = `left:${Math.random() * 100}%;background:${c[i % 5]};--x:${Math.random() * 160 - 80}px;--r:${Math.random() * 720 - 360}deg;--d:${1.1 + Math.random() * 1.2}s;animation-delay:${Math.random() * 0.25}s`;
    fx.appendChild(e);
    setTimeout(() => e.remove(), 2800);
  }
}
export function plus(fx, t) {
  if (!fx) return;
  const e = document.createElement('div');
  e.className = 'plus'; e.textContent = t; fx.appendChild(e);
  setTimeout(() => e.remove(), 1100);
}
export function shake(el) {
  if (!el) return;
  el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
}

/** QR code as crisp SVG (qrcode-generator, loaded from cdnjs as a global). */
export function qrSvg(text, { margin = 2, dark = '#1B2A1F', label = 'QR' } = {}) {
  if (typeof window.qrcode !== 'function') return `<div class="note">${esc(text)}</div>`;
  const qr = window.qrcode(0, 'M');
  qr.addData(text); qr.make();
  const n = qr.getModuleCount(), s = n + margin * 2;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + margin} ${r + margin}h1v1h-1z`;
  return `<svg viewBox="0 0 ${s} ${s}" shape-rendering="crispEdges" role="img" aria-label="${esc(label)}"><rect width="${s}" height="${s}" fill="#fff"/><path d="${d}" fill="${dark}"/></svg>`;
}

/** Absolute URL of a sibling page, so QR codes work wherever the site is hosted. */
export const pageUrl = (file, params) => {
  const u = new URL(file, location.href);
  u.search = ''; u.hash = '';
  if (params) for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, v);
  return u.href;
};
