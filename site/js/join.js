// join.html — what the booth QR opens. Register a team, watch your place in
// the queue, and become the buzzer when your match starts.
import { $, esc, clean, uid, readJSON, writeJSON, MAX_TEAM, MAX_PLAYER, SITE_URL } from './common.js';
import { SKY, hostFromUrl, makeClock, connect, buzzerHtml, drawClock, onPress, canBuzz } from './phone.js';

const KEY = 'abiah.join.v1';
// me = { team: {id,n,p}, host, pending, played: {id, m, n, s, on, os} }
let me = readJSON(KEY, {});
const urlHost = hostFromUrl();
if (urlHost) me.host = urlHost;
const save = () => writeJSON(KEY, me);
save();

let err = '', draft = { n: '', p1: '', p2: '' }, sentFor = null;
const clock = makeClock(() => drawClock(clock));

const MORE = `<div class="more"><b>وأنتم تنتظرون</b><br>قهاوي ومطاعم وأماكن تستاهل الزيارة في الرياض، كلها في مكان واحد.<a class="btn alt" href="${SITE_URL}" target="_blank" rel="noopener">افتح ماي رياض</a></div>`;

function view() {
  const st = clock.st, t = me.team;
  if (!t) return form();
  if (!st) return `<div class="tn">${esc(t.n)}</div><div class="st" style="margin-block:auto">نتصل بشاشة اللعبة…</div>`;
  const slot = st.teams.findIndex((x) => x.id === t.id);
  if (slot >= 0) {
    const other = st.teams[1 - slot];
    me.played = { id: t.id, m: st.m, n: t.n, s: st.teams[slot].s, on: other.n, os: other.s };
    me.pending = false; save();
    return buzzerHtml(st, slot, sentFor === `${st.m}:${st.i}:${st.tried.length}`);
  }
  const pos = st.queue.findIndex((x) => x.id === t.id);
  if (pos >= 0) {
    if (me.pending) { me.pending = false; save(); }
    return `<div class="tn">${esc(t.n)}</div><div class="done">دوركم رقم<strong>${pos + 1}</strong>${pos < 2 ? 'جهّزوا أنفسكم، دوركم قرّب' : 'بننادي فريقكم لما يجي دوركم'}</div>${MORE}<button type="button" class="linkish" id="leave">ألغوا تسجيلنا</button>`;
  }
  if (me.pending) return `<div class="tn">${esc(t.n)}</div><div class="st" style="margin-block:auto">نسجّل فريقكم…</div>`;
  if (me.played && me.played.id === t.id) {
    const p = me.played, res = p.s === p.os ? 'تعادل!' : p.s > p.os ? 'فزتوا!' : 'حظ أوفر المرة الجاية';
    return `<div class="tn">انتهت مباراتكم</div><div class="done">${esc(res)}<strong>${p.s} - ${p.os}</strong>${esc(p.n)} ضد ${esc(p.on)}</div>${MORE}<button type="button" class="btn ghost" id="again">سجّلوا فريق جديد</button>`;
  }
  return `<div class="tn">${esc(t.n)}</div><div class="st">ما لقينا فريقكم بالدور. يمكن انشال من القائمة.</div><button type="button" class="btn" id="again">سجّلوا من جديد</button>`;
}

function form() {
  return `<span class="dots"><i></i><i></i><i></i></span><h1 style="font-size:36px;color:var(--green)">تعرف الرياض؟</h1>` +
    `<div class="st">الفريق شخصين. سجّلوا وانتظروا دوركم.</div>` +
    `<form class="f" id="rf" autocomplete="off" novalidate>` +
    `<label for="tn">اسم الفريق</label><input id="tn" maxlength="${MAX_TEAM}" required value="${esc(draft.n)}">` +
    `<label for="p1">اللاعب الأول</label><input id="p1" maxlength="${MAX_PLAYER}" required value="${esc(draft.p1)}">` +
    `<label for="p2">اللاعب الثاني</label><input id="p2" maxlength="${MAX_PLAYER}" required value="${esc(draft.p2)}">` +
    `<p class="err" id="ferr" role="alert">${esc(err)}</p>` +
    `<button class="btn" type="submit">سجّل فريقنا</button></form>`;
}

let lastHtml = '';
function render() {
  const html = view() + SKY;
  if (html === lastHtml) return;
  // Don't wipe a form the visitor is typing into.
  if ($('rf') && !me.team && lastHtml) return;
  lastHtml = html;
  $('app').innerHTML = html;
  drawClock(clock);
}

const client = connect({
  hostId: me.host,
  onOpen(id) {
    me.host = id; save();
    client.send({ t: 'hi', team: me.team && me.team.id });
    if (me.team && me.pending) client.send({ t: 'reg', id: me.team.id, n: me.team.n, p: me.team.p });
  },
  onState(s) {
    const prev = clock.st;
    clock.set(s);
    if (sentFor && (!prev || prev.i !== s.i || prev.phase !== s.phase || prev.tried.length !== s.tried.length)) sentFor = null;
    render();
  },
  onMessage(m) {
    if (m && m.t === 'reg' && me.team && m.id === me.team.id) {
      if (m.ok) { me.pending = false; save(); render(); return; }
      draft = { n: me.team.n, p1: me.team.p[0], p2: me.team.p[1] };
      err = m.why === 'full' ? 'الدور مليان الحين، جرّبوا بعد شوي.' : m.why === 'many' ? 'سجّلتوا فرق كثير من هالجوال.' : 'تأكدوا من الأسماء وجرّبوا مرة ثانية.';
      me.team = null; me.pending = false; save();
      lastHtml = ''; render();
    }
  },
});

document.addEventListener('submit', (e) => {
  if (e.target.id !== 'rf') return;
  e.preventDefault();
  const n = clean($('tn').value, MAX_TEAM), p = [clean($('p1').value, MAX_PLAYER), clean($('p2').value, MAX_PLAYER)];
  draft = { n, p1: p[0], p2: p[1] };
  if (!n || !p[0] || !p[1]) { $('ferr').textContent = 'اكتبوا اسم الفريق واسم اللاعبين.'; return; }
  err = '';
  me.team = { id: uid('t'), n, p };
  me.pending = true; me.played = null; save();
  client.send({ t: 'reg', id: me.team.id, n, p }, { queue: true });
  lastHtml = ''; render();
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'again') {
    if (me.team && !(me.played && me.played.id === me.team.id)) draft = { n: me.team.n, p1: me.team.p[0], p2: me.team.p[1] };
    else draft = { n: '', p1: '', p2: '' };
    me.team = null; me.pending = false; save(); lastHtml = ''; render();
  } else if (b.id === 'leave') {
    if (!confirm('أكيد تلغون تسجيلكم؟')) return;
    client.send({ t: 'leave', team: me.team.id });
    me.team = null; me.pending = false; draft = { n: '', p1: '', p2: '' }; save(); lastHtml = ''; render();
  }
});
onPress(() => {
  const st = clock.st;
  if (!me.team || !st) return;
  const t = st.teams.findIndex((x) => x.id === me.team.id);
  if (!canBuzz(st, t)) return;
  if (!client.send({ t: 'buzz', team: me.team.id, q: st.i })) { $('stline').textContent = 'مو متصلين بالشاشة، لحظة…'; return; }
  sentFor = `${st.m}:${st.i}:${st.tried.length}`;
  lastHtml = ''; render();
});
render();
