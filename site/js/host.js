// The host laptop: the one source of truth for the game, the queue and the
// leaderboard. Everything is saved to localStorage, so a reload resumes.
import {
  HOST_ID, ROUNDS, T_BUZZ, T_ANSWER, T_STEAL, PTS, PTS_STEAL, MAX_TEAM, MAX_PLAYER, LETTERS, EVENT_DAYS, TRIAL,
  $, esc, pad2, clean, uid, readJSON, writeJSON, sky, STARS, confetti, plus, shake, qrSvg, pageUrl,
  riyadhDate, boardKeyFor, boardLabel,
} from './common.js';
import { startHost, serverMode } from './net.js';
import { beep, buzzer, jingle, wrong, soundOn } from './sound.js';

const KEY = 'abiah.host.v1';   // match, round and queue
const BKEY = 'abiah.board.v1'; // leaderboard: { 'YYYY-MM-DD' | 'trial': [{ n, p, s, at, m }] }
const UKEY = 'abiah.used.v1';  // questions already shown today: { day, ids }
const MAX_QUEUE = 80;
const MAX_REGS_PER_PHONE = 5;

let BANK = [], BYID = new Map(), bankErr = '';
let S = load();
let B = readJSON(BKEY, {});
let U = readJSON(UKEY, { day: '', ids: [] });
let view = 'game', tab = boardKeyFor();
let hostId = HOST_ID, netState = 'connecting';
const conns = new Map(); // connectionId -> { conn, seen, team, regs }

function blank() {
  return { v: 1, m: null, teams: [], order: [], i: -1, phase: 'idle', buzz: null, tried: [], wrong: [], msg: '', deadline: 0, dur: 0, saved: false, savedKey: null, queue: [] };
}
function load() {
  const d = readJSON(KEY, null);
  return d && d.v === 1 ? { ...blank(), ...d } : blank();
}

// ---------- questions ----------
const validQ = (q) => q && typeof q.id === 'string' && typeof q.q === 'string' && Array.isArray(q.o) && q.o.length === 4 && Number.isInteger(q.a) && q.a >= 0 && q.a < 4;
async function loadBank() {
  try {
    const r = await fetch('questions.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    BANK = (await r.json()).filter(validQ);
    BYID = new Map(BANK.map((q) => [q.id, q]));
    if (!BANK.length) throw new Error('empty');
  } catch {
    bankErr = 'ما قدرنا نحمّل الأسئلة. تأكد من النت وحدّث الصفحة.';
  }
}
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function usedToday() {
  const d = riyadhDate();
  if (U.day !== d) { U = { day: d, ids: [] }; writeJSON(UKEY, U); }
  return U;
}
function markUsed(id) {
  const u = usedToday();
  if (!u.ids.includes(id)) { u.ids.push(id); writeJSON(UKEY, U); }
}
// At most 3 from one category in a round, when the pool allows it.
function varied(pool, n) {
  const out = [], per = {};
  for (const q of pool) { if (out.length >= n) break; if ((per[q.c] || 0) < 3) { out.push(q); per[q.c] = (per[q.c] || 0) + 1; } }
  for (const q of pool) { if (out.length >= n) break; if (!out.includes(q)) out.push(q); }
  return out;
}
/** Ten questions nobody has seen today. Once all of them are used, a new cycle starts. */
function pickRound() {
  const u = usedToday(), seen = new Set(u.ids);
  let picks = varied(shuffle(BANK.filter((q) => !seen.has(q.id))), ROUNDS);
  if (picks.length < ROUNDS) {
    u.ids = []; writeJSON(UKEY, U);
    const taken = new Set(picks.map((q) => q.id));
    picks = picks.concat(varied(shuffle(BANK.filter((q) => !taken.has(q.id))), ROUNDS - picks.length));
  }
  return picks.map((q) => q.id);
}
const cur = () => BYID.get(S.order[S.i]);

// ---------- timer ----------
const live = () => S.phase === 'open' || S.phase === 'locked';
const left = () => Math.max(0, S.deadline - Date.now());
function setTimer(sec) { S.dur = sec; S.deadline = Date.now() + sec * 1000; }
setInterval(() => { if (live() && left() <= 0) expire(); drawBar(); }, 100);
function expire() {
  if (S.phase === 'open') {
    S.phase = 'reveal';
    S.msg = S.tried.length ? 'خلص الوقت وما أحد خطف السؤال.' : 'انتهى الوقت وما أحد ضغط.';
    beep(160, 0.4);
    commit();
  } else if (S.phase === 'locked') answer(-1);
}

// ---------- game ----------
function commit() { writeJSON(KEY, S); broadcast(); render(); }
const fx = () => $('fx');

function next() {
  if (!S.teams.length || live() || S.phase === 'end' || !BANK.length) return;
  if (!S.order.length) S.order = pickRound();
  if (S.i + 1 >= S.order.length) {
    S.phase = 'end'; S.buzz = null; S.msg = '';
    commit(); jingle(); confetti(fx(), 90);
    return;
  }
  S.i++;
  if (!cur()) { S.order.splice(S.i, 1); S.i--; return next(); } // question was deleted from the bank
  markUsed(S.order[S.i]);
  S.phase = 'open'; S.buzz = null; S.tried = []; S.wrong = [];
  S.msg = 'اضغطوا الـbuzzer!';
  setTimer(T_BUZZ);
  commit(); beep(440, 0.08);
}
function buzz(t) {
  if (S.phase !== 'open' || !S.teams[t] || S.tried.includes(t)) return false;
  S.buzz = t; S.phase = 'locked';
  S.msg = `<b>${esc(S.teams[t].n)}</b> ضغط أول! جاوبوا خلال ${T_ANSWER} ثواني`;
  setTimer(T_ANSWER);
  buzzer(t); commit();
  return true;
}
function answer(k) {
  if (S.phase !== 'locked') return;
  const q = cur(), t = S.buzz;
  if (!q) return;
  if (k === q.a) {
    const pts = S.tried.length ? PTS_STEAL : PTS;
    S.teams[t].s += pts;
    S.phase = 'reveal';
    S.msg = `صح! <b>+${pts}</b> لـ${esc(S.teams[t].n)}`;
    commit(); jingle(); confetti(fx(), 50); plus(fx(), '+' + pts);
    return;
  }
  S.tried.push(t);
  if (k >= 0) S.wrong.push(k);
  wrong(); shake($('cab'));
  if (S.tried.length > 1) {
    S.phase = 'reveal'; S.buzz = null;
    S.msg = 'ما أحد جاوب صح.';
  } else {
    S.phase = 'open'; S.buzz = null;
    S.msg = `${k < 0 ? 'خلص الوقت. ' : 'غلط! '}الفرصة لـ<b>${esc(S.teams[1 - t].n)}</b> على ${PTS_STEAL} نقاط`;
    setTimer(T_STEAL);
  }
  commit();
}
function newRound(ask = true) {
  if (!S.teams.length) return;
  if (ask && S.i >= 0 && S.phase !== 'end' && !confirm('تبدأ جولة جديدة؟ نتيجة هالجولة بتنمسح.')) return;
  Object.assign(S, { r: uid('r'), order: BANK.length ? pickRound() : [], i: -1, phase: 'idle', buzz: null, tried: [], wrong: [], msg: '', saved: false, savedKey: null, deadline: 0 });
  S.teams.forEach((t) => (t.s = 0));
  commit();
}
function startMatch() {
  if (S.queue.length < 2) return;
  if (S.teams.length && S.i >= 0 && S.phase !== 'end' && !confirm('فيه مباراة شغّالة. تبدأ المباراة الجاية؟')) return;
  const [a, b] = S.queue.splice(0, 2);
  S.teams = [a, b].map((x) => ({ id: x.id, n: x.n, p: x.p || [], s: 0 }));
  S.m = uid('m');
  setView('game');
  newRound(false);
}
function saveBoard() {
  if (S.phase !== 'end' || S.saved || !S.teams.length) return;
  const k = boardKeyFor(), at = Date.now();
  B[k] = B[k] || [];
  if (!B[k].some((e) => e.r === S.r)) S.teams.forEach((t) => B[k].push({ n: t.n, p: t.p || [], s: t.s, at, m: S.m, r: S.r }));
  writeJSON(BKEY, B);
  S.saved = true; S.savedKey = k; tab = k;
  commit(); beep(880, 0.15);
}
function enqueue({ id, n, p }) {
  if (S.queue.some((q) => q.id === id) || S.teams.some((t) => t.id === id)) return 'dup';
  if (S.queue.length >= MAX_QUEUE) return 'full';
  S.queue.push({ id, n, p, at: Date.now() });
  commit(); beep(700, 0.1);
  return 'ok';
}

// ---------- network ----------
const validId = (s) => typeof s === 'string' && /^[a-z0-9]{4,40}$/i.test(s);
function pub() {
  return {
    m: S.m, phase: S.phase, i: S.i, n: S.order.length || ROUNDS,
    teams: S.teams.map((t) => ({ id: t.id, n: t.n, s: t.s })),
    buzz: S.buzz, tried: S.tried,
    queue: S.queue.map((q) => ({ id: q.id, n: q.n })),
    left: live() ? left() : 0, dur: S.dur,
  };
}
function send(c, msg) { try { if (c.open) c.send(msg); } catch { /* dropped; the next broadcast catches up */ } }
function broadcast() {
  const msg = { t: 'state', s: pub() };
  for (const r of conns.values()) send(r.conn, msg);
}
setInterval(broadcast, 3000);

function handle(r, m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'hi') {
    r.team = validId(m.team) ? m.team : null;
    send(r.conn, { t: 'state', s: pub() });
  } else if (m.t === 'reg') {
    const id = validId(m.id) ? m.id : null;
    const n = clean(m.n, MAX_TEAM);
    const p = [clean(m.p && m.p[0], MAX_PLAYER), clean(m.p && m.p[1], MAX_PLAYER)];
    if (!id || !n || !p[0] || !p[1]) return send(r.conn, { t: 'reg', ok: false, why: 'bad' });
    if (r.regs >= MAX_REGS_PER_PHONE && !S.queue.some((q) => q.id === id)) return send(r.conn, { t: 'reg', ok: false, why: 'many' });
    const res = enqueue({ id, n, p });
    if (res === 'ok') r.regs++;
    r.team = id;
    send(r.conn, { t: 'reg', ok: res !== 'full', id, why: res });
    send(r.conn, { t: 'state', s: pub() });
  } else if (m.t === 'buzz') {
    if (m.q != null && m.q !== S.i) return; // a press from an earlier question
    let t = -1;
    if (validId(m.team)) t = S.teams.findIndex((x) => x.id === m.team);
    else if ((m.slot === 0 || m.slot === 1) && m.m === S.m) t = m.slot;
    if (t >= 0) buzz(t);
  } else if (m.t === 'leave') {
    const i = validId(m.team) ? S.queue.findIndex((q) => q.id === m.team) : -1;
    if (i >= 0) { S.queue.splice(i, 1); commit(); }
  }
}
function onConnection(c) {
  const r = { conn: c, seen: Date.now(), team: null, regs: 0 };
  c.on('open', () => { conns.set(c.connectionId, r); r.seen = Date.now(); send(c, { t: 'state', s: pub() }); renderConn(); });
  c.on('data', (m) => { r.seen = Date.now(); handle(r, m); });
  const drop = () => { conns.delete(c.connectionId); renderConn(); };
  c.on('close', drop); c.on('error', drop);
}
const alive = (r) => r.conn.open && Date.now() - r.seen < 15000;

// ---------- rendering ----------
const SKY3 = sky(3);
function tvHtml() {
  if (bankErr) return `${STARS}<div class="end"><h2>لحظة!</h2><p>${esc(bankErr)}</p></div>${SKY3}`;
  if (!S.teams.length) {
    const hint = S.queue.length >= 2 ? 'اضغط «ابدأ مباراة أول فريقين» من لوحة الدور.' : 'سجّلوا فريقكم من الكود اللي جنب الشاشة، وأول فريقين بالدور يلعبون.';
    return `${STARS}<div class="end"><h2>جاهزين؟</h2><p>${hint}</p></div>${SKY3}`;
  }
  const sc = '<div class="sc">' + S.teams.map((t, i) =>
    `<div class="team t${i}${S.buzz === i ? ' on' : ''}${live() && S.tried.includes(i) ? ' out' : ''}"><b>${esc(t.n)}</b><span>${pad2(t.s)}</span></div>`)
    .join(`<div class="qn">سؤال<strong>${Math.max(S.i + 1, 0)}/${S.order.length || ROUNDS}</strong><span class="sec"></span></div>`) + '</div>';
  if (S.phase === 'end') {
    const [a, b] = S.teams, w = a.s === b.s ? null : a.s > b.s ? a : b;
    const label = boardLabel(S.savedKey || boardKeyFor());
    const saveBtn = S.saved
      ? `<button class="btn" disabled>انضافوا للوحة ${esc(label)}</button>`
      : `<button class="btn" id="save" type="button">أضفهم للوحة الصدارة</button>`;
    const nextBtn = S.queue.length >= 2 ? '<button class="btn alt" id="nextMatch" type="button">المباراة الجاية</button>' : '';
    return `${STARS}${sc}<div class="end"><span class="chip">انتهت الجولة</span><h2>${w ? 'فاز ' + esc(w.n) : 'تعادل!'}</h2><div class="big">${a.s} - ${b.s}</div><div class="row-btns">${saveBtn}${nextBtn}</div>${S.saved ? '' : `<p class="note" style="color:var(--mint)">بتنحفظ في لوحة ${esc(label)}</p>`}</div>${SKY3}`;
  }
  if (S.i < 0) return `${STARS}${sc}<div class="end"><h2>جاهزين؟</h2><p>${esc(S.teams[0].n)} ضد ${esc(S.teams[1].n)}. اضغط «ابدأ السؤال» عشان يطلع أول سؤال.</p></div>${SKY3}`;
  const q = cur();
  if (!q) return `${sc}<div class="end"><p>السؤال مو موجود. اضغط «السؤال الجاي».</p></div>${SKY3}`;
  const rev = S.phase === 'reveal';
  return `${sc}<div style="position:relative;z-index:1"><span class="chip">${esc(q.c)}</span><div class="qt">${esc(q.q)}</div></div>` +
    `<div class="bar">${'<i></i>'.repeat(20)}</div><div class="opts">` +
    q.o.map((o, k) => `<button type="button" class="opt${rev && k === q.a ? ' ok' : ''}${S.wrong.includes(k) ? ' no' : ''}" data-k="${k}" ${S.phase === 'locked' ? '' : 'disabled'}><em>${LETTERS[k]}</em>${esc(o)}</button>`).join('') +
    `</div><div class="ban">${S.msg}${rev ? `<span class="site">${esc(q.f || '')}${q.site ? ' تفاصيله وأماكن قريبة منه في ماي رياض.' : ''}</span>` : ''}</div>${SKY3}`;
}
function drawBar() {
  const on = live() ? Math.ceil((left() / 1000 / (S.dur || 1)) * 20) : 0;
  const b = document.querySelector('#tv .bar');
  if (b) { b.classList.toggle('low', live() && left() <= 3000); b.querySelectorAll('i').forEach((x, i) => x.classList.toggle('on', i < on)); }
  const s = document.querySelector('#tv .sec');
  if (s) s.textContent = live() ? pad2(Math.ceil(left() / 1000)) : '';
}
function renderQueue() {
  $('qcount').textContent = S.queue.length ? String(S.queue.length) : '';
  $('queue').innerHTML = S.queue.length
    ? S.queue.map((x) => `<li><div><b>${esc(x.n)}</b>${x.p && x.p.filter(Boolean).length ? `<small>${esc(x.p.filter(Boolean).join(' و'))}</small>` : ''}</div><button class="x" type="button" data-rm="${esc(x.id)}" aria-label="شيل ${esc(x.n)} من الدور">×</button></li>`).join('')
    : '<li class="none">ما فيه أحد بالدور</li>';
  $('startq').disabled = S.queue.length < 2;
}
function renderConn() {
  const el = $('conn');
  el.dataset.state = netState;
  $('connText').textContent = netState === 'open' ? 'متصل' : netState === 'offline' ? 'انقطع الاتصال، نعيد المحاولة…' : 'نتصل…';
  $('hostId').textContent = hostId + (serverMode() === 'local' ? ' (محلي)' : '');
  const all = [...conns.values()].filter(alive);
  $('phones').textContent = `${all.length} جوال`;
  $('teamphones').innerHTML = S.teams.map((t) => {
    const on = all.some((r) => r.team === t.id);
    return `<span class="${on ? 'on' : ''}">${esc(t.n)}: ${on ? 'جوالهم متصل' : 'جوالهم مو متصل'}</span>`;
  }).join('');
}
setInterval(renderConn, 1000);
// Chrome keeps the page silent after a reload until someone clicks it. Say so, or the TV buzzes in silence.
function renderSound() {
  const on = soundOn(), el = $('sound');
  if (el.dataset.on === String(on)) return;
  el.dataset.on = String(on);
  el.textContent = on ? 'جرّب الصوت' : 'الصوت مقفّل، اضغط هنا';
}
setInterval(renderSound, 250);
function renderQr() {
  const url = pageUrl('join.html', hostId !== HOST_ID ? { h: hostId } : null);
  $('qr').innerHTML = qrSvg(url, { label: 'رمز التسجيل' });
  $('qrurl').textContent = url.replace(/^https?:\/\//, '');
}
function renderBoard() {
  const today = boardKeyFor();
  const tabs = [...EVENT_DAYS.map((d) => d.key), TRIAL];
  $('days').innerHTML = tabs.map((k) => `<button type="button" role="tab" data-d="${k}" aria-selected="${tab === k}">${esc(boardLabel(k))} (${(B[k] || []).length})${k === today ? '<span class="today">اليوم</span>' : ''}</button>`).join('');
  const rows = [...(B[tab] || [])].map((x, idx) => ({ ...x, idx })).sort((a, b) => b.s - a.s || a.at - b.at);
  const prize = tab !== TRIAL;
  $('lb').innerHTML = rows.length
    ? rows.map((x, i) => `<div class="row${i ? '' : ' top'}"><span class="r">${i ? i + 1 : '<svg viewBox="0 0 12 9" aria-label="الأول"><use href="#crown"/></svg>'}</span><div><b>${esc(x.n)}</b>${!i && prize ? '<span class="prize blink">جائزة اليوم</span>' : ''}${x.p && x.p.filter(Boolean).length ? `<small>${esc(x.p.filter(Boolean).join(' و'))}</small>` : ''}</div><span class="s">${pad2(x.s)}</span><button class="x" type="button" data-del="${x.idx}" aria-label="احذف ${esc(x.n)}">×</button></div>`).join('')
    : `<div class="empty">ما لعب أحد في ${tab === TRIAL ? 'التجربة' : 'هذا اليوم'} للحين.<br>خلّص جولة وأضفها من شاشة اللعبة.</div>`;
  $('bsky').innerHTML = sky(2);
}
function render() {
  $('tv').innerHTML = tvHtml();
  drawBar();
  const nb = $('next');
  nb.disabled = !S.teams.length || live() || S.phase === 'end' || !BANK.length;
  nb.firstChild.textContent = S.i < 0 ? 'ابدأ السؤال ' : S.i + 1 >= (S.order.length || ROUNDS) ? 'النتيجة ' : 'السؤال الجاي ';
  $('reset').disabled = !S.teams.length;
  renderQueue();
  renderConn();
  if (view === 'board') renderBoard();
}
function setView(v) {
  view = v;
  $('v-game').hidden = v !== 'game';
  $('v-board').hidden = v !== 'board';
  document.querySelectorAll('nav [data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
  if (v === 'board') renderBoard();
}

function downloadCsv() {
  const rows = [...(B[tab] || [])].sort((a, b) => b.s - a.s || a.at - b.at);
  const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit' });
  const lines = [['الترتيب', 'الفريق', 'اللاعبين', 'النقاط', 'الوقت (الرياض)'].map(q).join(',')]
    .concat(rows.map((x, i) => [i + 1, x.n, (x.p || []).filter(Boolean).join(' و'), x.s, fmt.format(new Date(x.at))].map(q).join(',')));
  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `abiah-leaderboard-${tab}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- input ----------
document.addEventListener('click', (e) => {
  const el = e.target.closest('button');
  if (!el) return;
  if (el.dataset.k !== undefined) answer(+el.dataset.k);
  else if (el.dataset.view) setView(el.dataset.view);
  else if (el.dataset.d) { tab = el.dataset.d; renderBoard(); }
  else if (el.dataset.rm) {
    const i = S.queue.findIndex((q) => q.id === el.dataset.rm);
    if (i >= 0 && confirm(`تشيل «${S.queue[i].n}» من الدور؟`)) { S.queue.splice(i, 1); commit(); }
  } else if (el.dataset.del !== undefined) {
    const list = B[tab] || [], x = list[+el.dataset.del];
    if (x && confirm(`تحذف «${x.n}» (${x.s}) من اللوحة؟`)) { list.splice(+el.dataset.del, 1); writeJSON(BKEY, B); renderBoard(); }
  } else if (el.id === 'next') next();
  else if (el.id === 'reset') newRound();
  else if (el.id === 'startq' || el.id === 'nextMatch') startMatch();
  else if (el.id === 'save') saveBoard();
  else if (el.id === 'csv') downloadCsv();
  else if (el.id === 'sound') { buzzer(0); setTimeout(() => buzzer(1), 1000); }
});
$('addf').addEventListener('submit', (e) => {
  e.preventDefault();
  const n = clean($('an').value, MAX_TEAM);
  if (!n) return;
  enqueue({ id: uid('h'), n, p: [clean($('ap1').value, MAX_PLAYER), clean($('ap2').value, MAX_PLAYER)] });
  e.target.reset();
});
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (e.target.closest && e.target.closest('input,textarea,select,summary,details')) return;
  // e.code is the physical key, so A/L/N/R work with the Arabic layout too.
  const k = { KeyA: () => buzz(0), KeyL: () => buzz(1), KeyN: next, KeyR: () => newRound(), Digit1: () => answer(0), Digit2: () => answer(1), Digit3: () => answer(2), Digit4: () => answer(3), Numpad1: () => answer(0), Numpad2: () => answer(1), Numpad3: () => answer(2), Numpad4: () => answer(3) }[e.code];
  if (k) { e.preventDefault(); k(); }
});
addEventListener('storage', (e) => { if (e.key === BKEY) { B = readJSON(BKEY, {}); if (view === 'board') renderBoard(); } });

// ---------- boot ----------
(async function boot() {
  render();
  await loadBank();
  if (S.teams.length && !S.order.length && BANK.length) S.order = pickRound();
  if (live() && left() <= 0) expire();
  render();
  renderQr();
  if (typeof window.Peer !== 'function') { netState = 'offline'; $('connText').textContent = 'مكتبة الاتصال ما تحمّلت. حدّث الصفحة.'; return; }
  startHost({
    onStatus(state, id) { netState = state; if (id && id !== hostId) { hostId = id; renderQr(); } renderConn(); },
    onConnection,
  });
})();
