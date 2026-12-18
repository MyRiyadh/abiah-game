// End-to-end: a host laptop, two phones that register through join.html,
// a third waiting team and a play.html spare buzzer, all over a local PeerJS server.
import { test, expect } from '@playwright/test';

// Contexts opened by hand are not closed by Playwright: close them so no host
// from one test keeps its PeerJS id into the next.
const opened = [];
test.afterEach(async () => { while (opened.length) await opened.pop().close().catch(() => {}); });
import { readFile } from 'node:fs/promises';

const LOCAL = "window.ABIAH_CONFIG = { PEER_SERVER: 'local' };";
const bank = JSON.parse(await readFile(new URL('../site/questions.json', import.meta.url), 'utf8'));
const byText = (t) => bank.find((q) => q.q === t.trim());

/** Every device gets its own context (own localStorage) and the 'local' flag. */
async function device(browser, kind) {
  const opts = kind === 'tv'
    ? { viewport: { width: 1920, height: 1080 } }
    : { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
  const ctx = await browser.newContext(opts);
  opened.push(ctx);
  await ctx.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: LOCAL }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`[${kind}] pageerror:`, e.message));
  return page;
}
async function register(page, n, p1, p2) {
  await page.goto('/join.html');
  await page.fill('#tn', n);
  await page.fill('#p1', p1);
  await page.fill('#p2', p2);
  await page.click('#rf button[type=submit]');
}
const queuePos = (page) => page.locator('.done strong');
const score = (host, t) => host.locator(`.team.t${t} span`);
/** The buzzer pulses forever, so Playwright never sees it as "stable": tap it like a finger. */
async function press(page) {
  const b = page.locator('#buzz');
  await expect(b).toBeEnabled();
  await b.tap({ force: true });
}

async function currentQuestion(host) {
  const q = byText(await host.locator('.qt').textContent());
  expect(q, 'question on screen is in the bank').toBeTruthy();
  return q;
}
async function answerRight(host) {
  const q = await currentQuestion(host);
  await host.locator(`.opt[data-k="${q.a}"]`).click();
}
async function answerWrong(host) {
  const q = await currentQuestion(host);
  await host.locator(`.opt[data-k="${(q.a + 1) % 4}"]`).click();
}

test('config ships on the public PeerJS server', async () => {
  const cfg = await readFile(new URL('../site/js/config.js', import.meta.url), 'utf8');
  expect(cfg).toMatch(/PEER_SERVER:\s*'public'/);
});

test('full match: buzz, steal, timeout, host reload, leaderboard', async ({ browser }) => {
  const host = await device(browser, 'tv');
  await host.goto('/host.html');
  await expect(host.locator('#conn')).toHaveAttribute('data-state', 'open');
  await expect(host.locator('#hostId')).toContainText('myriyadh-abiah-host');
  await expect(host.locator('#qr svg')).toBeVisible();

  // Three teams register from their phones; positions update live.
  const A = await device(browser, 'phone');
  const B = await device(browser, 'phone');
  const C = await device(browser, 'phone');
  await register(A, 'فريق ألف', 'سارة', 'نورة');
  await expect(queuePos(A)).toHaveText('1');
  await register(B, 'فريق باء', 'خالد', 'فهد');
  await expect(queuePos(B)).toHaveText('2');
  await register(C, 'فريق جيم', 'ريم', 'لمى');
  await expect(queuePos(C)).toHaveText('3');
  await expect(A.locator('.more a')).toHaveAttribute('href', 'https://my-riyadh.com/ar?utm_source=abiah&utm_medium=qr&utm_campaign=game');
  await expect(host.locator('#queue li')).toHaveCount(3);
  await expect(host.locator('#phones')).toHaveText('3 جوال');

  // Start the match: A and B turn into buzzers, C moves up to 1.
  await host.click('#startq');
  await expect(A.locator('#buzz')).toBeVisible();
  await expect(B.locator('#buzz')).toBeVisible();
  await expect(queuePos(C)).toHaveText('1');
  await expect(host.locator('.team.t0 b')).toHaveText('فريق ألف');

  // A spare play.html phone joins as team B.
  const D = await device(browser, 'phone');
  await D.goto('/play.html');
  await D.getByRole('button', { name: 'فريق باء' }).click();
  await expect(D.locator('#buzz')).toBeVisible();

  // Q1 — a correct buzz from phone A: +10.
  await host.keyboard.press('n');
  await expect(A.locator('#buzz')).toBeEnabled();
  await expect(A.locator('#clock .sec')).not.toHaveText('');
  await press(A);
  await expect(host.locator('.team.t0')).toHaveClass(/\bon\b/);
  await expect(B.locator('#stline')).toHaveText('الفريق الثاني سبقكم');
  await answerRight(host);
  await expect(score(host, 0)).toHaveText('10');
  await expect(A.locator('.score')).toContainText('10 نقطة');

  // Q2 — B buzzes and answers wrong; it passes to A for 8 s at +5.
  await host.keyboard.press('n');
  await press(B);
  await expect(host.locator('.team.t1')).toHaveClass(/\bon\b/);
  await answerWrong(host);
  await expect(host.locator('.ban')).toContainText('الفرصة لـ');
  await expect(B.locator('#buzz')).toBeDisabled();
  await expect(D.locator('#buzz')).toBeDisabled(); // B already tried
  await host.keyboard.press('l'); // manual buzz for B is ignored too
  await expect(host.locator('.team.t1')).not.toHaveClass(/\bon\b/);
  await expect(A.locator('#stline')).toContainText('الفرصة لكم');
  await press(A);
  await expect(host.locator('.team.t0')).toHaveClass(/\bon\b/);
  await answerRight(host);
  await expect(score(host, 0)).toHaveText('15');
  await expect(score(host, 1)).toHaveText('00');

  // Q3 — nobody buzzes: after 15 s it reveals.
  await host.keyboard.press('n');
  await expect(host.locator('.ban')).toContainText('انتهى الوقت وما أحد ضغط', { timeout: 20_000 });
  await expect(host.locator('.opt.ok')).toHaveCount(1);

  // Q4 — A buzzes, then the host laptop reloads mid-answer and resumes.
  await host.keyboard.press('n');
  const q4 = (await host.locator('.qt').textContent()).trim();
  await press(A);
  await expect(host.locator('.team.t0')).toHaveClass(/\bon\b/);
  await host.reload();
  await expect(host.locator('.qt')).toHaveText(q4);
  await expect(host.locator('.team.t0')).toHaveClass(/\bon\b/);
  await expect(score(host, 0)).toHaveText('15');
  await expect(host.locator('#conn')).toHaveAttribute('data-state', 'open', { timeout: 30_000 });
  await answerRight(host);
  await expect(score(host, 0)).toHaveText('25');
  // Phones find the host again on their own.
  await expect(host.locator('#phones')).toHaveText('4 جوال', { timeout: 40_000 });
  await expect(A.locator('.score')).toContainText('25 نقطة');

  // Q5 — the play.html phone buzzes for B after the reload.
  await host.keyboard.press('n');
  await expect(D.locator('#buzz')).toBeEnabled();
  await press(D);
  await expect(host.locator('.team.t1')).toHaveClass(/\bon\b/);
  await answerRight(host);
  await expect(score(host, 1)).toHaveText('10');

  // Q6–Q10 — manual keyboard buzzes for A.
  for (let i = 6; i <= 10; i++) {
    await host.keyboard.press('n');
    await expect(host.locator('.qn strong')).toHaveText(`${i}/10`);
    await host.keyboard.press('a');
    await expect(host.locator('.team.t0')).toHaveClass(/\bon\b/);
    await answerRight(host);
  }
  await expect(score(host, 0)).toHaveText('75');

  // End screen, then save to the leaderboard.
  await host.keyboard.press('n');
  await expect(host.locator('.end h2')).toHaveText('فاز فريق ألف');
  await expect(A.locator('#stline')).toHaveText('فزتوا! انتهت المباراة');
  await host.click('#save');
  await expect(host.locator('.end .btn[disabled]')).toContainText('انضافوا للوحة');
  await host.getByRole('button', { name: 'لوحة الصدارة' }).click();
  await expect(host.locator('.days [aria-selected=true]')).toContainText('تجربة');
  await expect(host.locator('.lb .row')).toHaveCount(2);
  await expect(host.locator('.lb .row.top b')).toHaveText('فريق ألف');
  await expect(host.locator('.lb .row.top .s')).toHaveText('75');

  // No question was repeated in the round, and all ten are logged for today.
  const used = await host.evaluate(() => JSON.parse(localStorage.getItem('abiah.used.v1')));
  expect(new Set(used.ids).size).toBe(10);

  // The waiting team is still first in line; a new round with the same teams resets the score.
  await expect(C.locator('.done strong')).toHaveText('1');
  await host.getByRole('button', { name: 'اللعبة' }).click();
  await host.keyboard.press('r');
  await expect(score(host, 0)).toHaveText('00');
  await expect(host.locator('.end h2')).toHaveText('جاهزين؟');
});
