// play.html — a spare buzzer. Pick one of the two teams in the match on screen, then press.
import { $, esc, readJSON, writeJSON } from './common.js';
import { SKY, hostFromUrl, makeClock, connect, buzzerHtml, drawClock, onPress, canBuzz } from './phone.js';

const KEY = 'abiah.play.v1';
let pick = readJSON(KEY, {}); // { m: matchId, slot: 0|1, host }
const urlHost = hostFromUrl();
if (urlHost) pick.host = urlHost;
const save = () => writeJSON(KEY, pick);
let sentFor = null, lastHtml = '';
const clock = makeClock(() => drawClock(clock));

function view() {
  const st = clock.st;
  if (!st) return '<div class="tn" style="margin-top:auto">buzzer احتياطي</div><div class="st">نتصل بشاشة اللعبة…</div>';
  if (st.teams.length < 2) return '<div class="tn" style="margin-top:auto">ما فيه مباراة الحين</div><div class="st">أول ما تبدأ مباراة على الشاشة، تختار فريقك من هنا.</div>';
  if (pick.m !== st.m || (pick.slot !== 0 && pick.slot !== 1)) {
    return `<div class="tn">وش فريقك؟</div><div class="st">اختار فريقك من المباراة اللي على الشاشة</div><div class="pick">` +
      st.teams.map((t, i) => `<button type="button" class="btn${i ? ' alt' : ''}" data-slot="${i}">${esc(t.n)}</button>`).join('') + '</div>';
  }
  return buzzerHtml(st, pick.slot, sentFor === `${st.m}:${st.i}:${st.tried.length}`) +
    '<button type="button" class="btn ghost" id="swap">غيّر الفريق</button>';
}
function render() {
  const html = view() + SKY;
  if (html === lastHtml) return;
  lastHtml = html;
  $('app').innerHTML = html;
  drawClock(clock);
}

const client = connect({
  hostId: pick.host,
  onOpen(id) { pick.host = id; save(); client.send({ t: 'hi' }); },
  onState(s) {
    const prev = clock.st;
    clock.set(s);
    if (sentFor && (!prev || prev.i !== s.i || prev.phase !== s.phase || prev.tried.length !== s.tried.length)) sentFor = null;
    render();
  },
});

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.slot !== undefined && clock.st) { pick.m = clock.st.m; pick.slot = +b.dataset.slot; save(); render(); }
  else if (b.id === 'swap') { pick.slot = null; save(); render(); }
});
onPress(() => {
  const st = clock.st;
  if (!st || pick.m !== st.m || !canBuzz(st, pick.slot)) return;
  if (!client.send({ t: 'buzz', slot: pick.slot, m: st.m, q: st.i })) { $('stline').textContent = 'مو متصلين بالشاشة، لحظة…'; return; }
  sentFor = `${st.m}:${st.i}:${st.tried.length}`;
  render();
});
render();
