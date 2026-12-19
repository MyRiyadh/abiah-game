// Shared by join.html and play.html: the arcade buzzer, the countdown and
// the "lost the screen" banner. Phones never decide anything: they show the
// host's state and send presses.
import { $, esc, pad2, sky, PTS_STEAL } from './common.js';
import { buzzer } from './sound.js';
import { startClient } from './net.js';

export const SKY = sky(1, 'mini-sky');
const HOST_RE = /^myriyadh-abiah-host(-\d{1,2})?$/;

/** Host id from ?h= (the host's own QR adds it when it isn't on the plain id). */
export function hostFromUrl() {
  const h = new URLSearchParams(location.search).get('h');
  return h && HOST_RE.test(h) ? h : null;
}

/** Keeps the latest state and turns the host's "ms left" into a local deadline. */
export function makeClock(onTick) {
  let st = null, at = 0;
  setInterval(() => onTick(), 100);
  return {
    set(s) { st = s; at = performance.now(); },
    get st() { return st; },
    left() { return st && (st.phase === 'open' || st.phase === 'locked') ? Math.max(0, st.left - (performance.now() - at)) : 0; },
  };
}

export function connect({ hostId, onState, onMessage, onOpen }) {
  let offlineSince = Date.now();
  const bar = $('netbar');
  setInterval(() => { bar.hidden = !(offlineSince && Date.now() - offlineSince > 2500); }, 500);
  return startClient({
    hostId,
    onStatus(s) {
      if (s === 'open') offlineSince = 0;
      else if (!offlineSince) offlineSince = Date.now();
      document.body.dataset.net = s;
    },
    onOpen,
    onData(m) {
      if (m && m.t === 'state' && m.s) onState(m.s);
      else onMessage && onMessage(m);
    },
  });
}

/** Status line for team `t` given the host state. */
function status(st, t, sent) {
  const other = 1 - t;
  if (st.i < 0 && st.phase === 'idle') return ['استعدوا، أول سؤال بيطلع على الشاشة', ''];
  if (st.phase === 'end') {
    const a = st.teams[t].s, b = st.teams[other].s;
    return [a === b ? 'تعادل! انتهت المباراة' : a > b ? 'فزتوا! انتهت المباراة' : 'انتهت المباراة، حظ أوفر', 'go'];
  }
  if (st.phase === 'open') {
    if (st.tried.includes(t)) return ['غلطتوا، الفرصة للفريق الثاني', ''];
    if (sent) return ['وصلت ضغطتكم…', 'go'];
    if (st.tried.includes(other)) return [`الفرصة لكم على ${PTS_STEAL} نقاط! اضغطوا`, 'go'];
    return ['اضغطوا!', 'go'];
  }
  if (st.phase === 'locked') return st.buzz === t ? ['ضغطتوا أول! جاوبوا', 'go'] : ['الفريق الثاني سبقكم', ''];
  if (st.phase === 'reveal') return ['شوفوا الجواب على الشاشة', ''];
  return ['انتظروا السؤال الجاي', ''];
}

export const canBuzz = (st, t) => !!st && st.phase === 'open' && !st.tried.includes(t);

export function buzzerHtml(st, t, sent) {
  const me = st.teams[t], them = st.teams[1 - t];
  const [line, go] = status(st, t, sent);
  const won = st.phase === 'locked' && st.buzz === t;
  return `<div class="tn">${esc(me.n)}</div><div class="vs">ضد ${esc(them.n)}</div>` +
    `<div class="st ${go}" id="stline">${line}</div>` +
    `<div class="clock" id="clock"><div class="bar">${'<i></i>'.repeat(20)}</div><span class="sec"></span></div>` +
    `<button type="button" class="buzz s${t}${won ? ' won' : ''}" id="buzz" ${canBuzz(st, t) && !sent ? '' : 'disabled'}>اضغط</button>` +
    `<div class="score"><b class="px">${pad2(me.s)}</b> نقطة<br><span class="dim">${esc(them.n)}: <b class="px">${pad2(them.s)}</b> · سؤال <b class="px" dir="ltr">${Math.max(st.i + 1, 0)}/${st.n}</b></span></div>`;
}

export function drawClock(clock) {
  const el = document.getElementById('clock');
  if (!el) return;
  const st = clock.st, live = st && (st.phase === 'open' || st.phase === 'locked');
  const ms = clock.left(), on = live ? Math.ceil((ms / 1000 / (st.dur || 1)) * 20) : 0;
  const bar = el.querySelector('.bar');
  bar.classList.toggle('low', live && ms <= 3000);
  bar.querySelectorAll('i').forEach((x, i) => x.classList.toggle('on', i < on));
  el.querySelector('.sec').textContent = live ? pad2(Math.ceil(ms / 1000)) : '';
}

/** Fast, single-fire press: pointerdown for fingers and mice, click only for keyboards. */
export function onPress(handler) {
  const fire = (e) => {
    const b = e.target.closest && e.target.closest('#buzz');
    if (!b || b.disabled) return;
    if (e.type === 'click' && e.detail !== 0) return; // the pointerdown already fired
    if (e.type === 'pointerdown') {
      if (e.button > 0) return;
      e.preventDefault();
    }
    if (navigator.vibrate) navigator.vibrate(60);
    buzzer(b.classList.contains('s1') ? 1 : 0);
    handler();
  };
  document.addEventListener('pointerdown', fire);
  document.addEventListener('click', fire);
}
