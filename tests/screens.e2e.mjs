// Layout at phone and TV sizes, the printable poster, the host-id fallback
// and the event-day leaderboard tabs.
import { test, expect } from '@playwright/test';

// Contexts opened by hand are not closed by Playwright: close them so no host
// from one test keeps its PeerJS id into the next.
const opened = [];
test.afterEach(async () => { while (opened.length) await opened.pop().close().catch(() => {}); });

const LOCAL = "window.ABIAH_CONFIG = { PEER_SERVER: 'local' };";
const SHOTS = 'test-results/screens';

async function device(browser, kind, extra = {}) {
  const opts = kind === 'tv'
    ? { viewport: { width: 1920, height: 1080 } }
    : { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
  const ctx = await browser.newContext({ ...opts, ...extra });
  opened.push(ctx);
  await ctx.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: LOCAL }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`[${kind}] pageerror:`, e.message));
  return page;
}
/** Nothing may stick out sideways on a phone. */
async function noSideScroll(page, label) {
  const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(sw, `${label}: page is ${sw}px wide in a ${cw}px screen`).toBeLessThanOrEqual(cw);
}
/** Every element must sit inside the screen horizontally. */
async function nothingOffscreen(page, label) {
  const off = await page.evaluate(() => {
    const W = document.documentElement.clientWidth;
    return [...document.querySelectorAll('body *')].filter((el) => {
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      return r.width && r.height && cs.visibility !== 'hidden' && cs.position !== 'fixed' && (r.left < -1 || r.right > W + 1)
        && !el.closest('svg') && !el.closest('.sky') && !el.closest('.stars');
    }).map((el) => `${el.tagName.toLowerCase()}.${el.className}`).slice(0, 5);
  });
  expect(off, `${label}: elements outside the screen`).toEqual([]);
}

test('phone screens fit 360px and the TV fits 1920×1080', async ({ browser }) => {
  const host = await device(browser, 'tv');
  await host.goto('/host.html');
  await expect(host.locator('#conn')).toHaveAttribute('data-state', 'open');

  const a = await device(browser, 'phone');
  await a.goto('/join.html');
  await noSideScroll(a, 'join form'); await nothingOffscreen(a, 'join form');
  await a.screenshot({ path: `${SHOTS}/phone-join-form.png`, fullPage: true });
  await a.fill('#tn', 'فريق عنده اسم طويل شوي هنا');
  await a.fill('#p1', 'عبدالرحمن بن عبدالعزيز');
  await a.fill('#p2', 'محمد');
  await a.click('#rf button[type=submit]');
  await expect(a.locator('.done strong')).toHaveText('1');
  await noSideScroll(a, 'queue'); await nothingOffscreen(a, 'queue');
  await a.screenshot({ path: `${SHOTS}/phone-queue.png`, fullPage: true });

  const b = await device(browser, 'phone');
  await b.goto('/join.html');
  await b.fill('#tn', 'باء'); await b.fill('#p1', 'سارة'); await b.fill('#p2', 'نورة');
  await b.click('#rf button[type=submit]');
  await expect(b.locator('.done strong')).toHaveText('2');

  await host.screenshot({ path: `${SHOTS}/tv-queue.png` });
  await host.click('#startq');
  await expect(a.locator('#buzz')).toBeVisible();
  await noSideScroll(a, 'buzzer'); await nothingOffscreen(a, 'buzzer');
  await a.screenshot({ path: `${SHOTS}/phone-buzzer.png`, fullPage: true });

  const p = await device(browser, 'phone');
  await p.goto('/play.html');
  await expect(p.locator('[data-slot]')).toHaveCount(2);
  await noSideScroll(p, 'play picker'); await nothingOffscreen(p, 'play picker');
  await p.screenshot({ path: `${SHOTS}/phone-play-pick.png`, fullPage: true });

  await host.keyboard.press('KeyN');
  await expect(host.locator('.qt')).toBeVisible();
  const tv = await host.evaluate(() => ({
    sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight,
    opts: [...document.querySelectorAll('.opt')].map((o) => o.getBoundingClientRect().bottom),
  }));
  expect(tv.sw, 'TV has no sideways scroll').toBeLessThanOrEqual(1920);
  expect(Math.max(...tv.opts), 'all four answers are on screen').toBeLessThanOrEqual(1080);
  await host.screenshot({ path: `${SHOTS}/tv-question.png` });

  await host.click('nav [data-view=board]');
  await expect(host.locator('#days [data-d]')).toHaveCount(6);
  await host.screenshot({ path: `${SHOTS}/tv-board.png` });
});

test('the longest question and answers still fit the TV', async ({ browser }) => {
  const host = await device(browser, 'tv');
  // Serve a bank where every question is the longest one, to stress the layout.
  const bank = JSON.parse(await (await fetch('http://localhost:4173/questions.json')).text());
  const longQ = [...bank].sort((x, y) => y.q.length - x.q.length)[0];
  const longO = [...bank].sort((x, y) => Math.max(...y.o.map((s) => s.length)) - Math.max(...x.o.map((s) => s.length)))[0];
  const worst = bank.map((q, i) => ({ ...q, id: `x-${i}`, q: longQ.q, o: longO.o, a: longO.a }));
  await host.route('**/questions.json', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(worst) }));
  await host.goto('/host.html');
  await host.locator('details.add summary').click();
  await host.fill('#an', 'فريق عنده اسم طويل جدًا جدًا'); await host.fill('#ap1', 'لاعب'); await host.fill('#ap2', 'لاعب');
  await host.locator('#addf button[type=submit]').click();
  await host.fill('#an', 'فريق ثاني'); await host.fill('#ap1', 'لاعب'); await host.fill('#ap2', 'لاعب');
  await host.locator('#addf button[type=submit]').click();
  await host.click('#startq');
  await host.keyboard.press('KeyN');
  await expect(host.locator('.qt')).toHaveText(longQ.q);
  const bottom = await host.evaluate(() => Math.max(...[...document.querySelectorAll('.opt')].map((o) => o.getBoundingClientRect().bottom)));
  expect(bottom).toBeLessThanOrEqual(1080);
  await host.screenshot({ path: `${SHOTS}/tv-longest-question.png` });
});

test('poster prints as one A3 page with a QR to join.html', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  opened.push(ctx);
  const page = await ctx.newPage();
  await page.goto('/poster.html');
  await expect(page.locator('#qr svg')).toBeVisible();
  await expect(page.locator('#url')).toContainText('join.html');
  // The pixel skyline sits across the bottom of the sheet.
  const sky = await page.locator('.sheet svg.sky').boundingBox();
  const sheet = await page.locator('.sheet').boundingBox();
  expect(sky && sky.height, 'skyline is drawn').toBeGreaterThan(20);
  expect(Math.abs(sky.y + sky.height - (sheet.y + sheet.height)), 'skyline touches the bottom').toBeLessThan(4);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${SHOTS}/poster-screen.png`, fullPage: true });
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.toolbar')).toBeHidden();
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  expect(pages, 'poster PDF pages').toBe(1);
  const box = pdf.toString('latin1').match(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/);
  // A3 = 297 × 420 mm = 841.89 × 1190.55 pt
  expect(Math.round(+box[1])).toBeGreaterThanOrEqual(840); expect(Math.round(+box[1])).toBeLessThanOrEqual(843);
  expect(Math.round(+box[2])).toBeGreaterThanOrEqual(1189); expect(Math.round(+box[2])).toBeLessThanOrEqual(1192);
});

test('a second host falls back to another id and phones can join it with ?h=', async ({ browser }) => {
  const idOf = async (page) => (await page.locator('#hostId').textContent()).split(' ')[0];
  const first = await device(browser, 'tv');
  await first.goto('/host.html');
  await expect(first.locator('#conn')).toHaveAttribute('data-state', 'open');
  const firstId = await idOf(first);

  const second = await device(browser, 'tv');
  await second.goto('/host.html');
  await expect(second.locator('#conn')).toHaveAttribute('data-state', 'open', { timeout: 30_000 });
  const secondId = await idOf(second);
  expect(secondId).toMatch(/^myriyadh-abiah-host-\d+$/);
  expect(secondId).not.toBe(firstId);
  await expect(second.locator('#qrurl')).toContainText(`h=${secondId}`);

  const phone = await device(browser, 'phone');
  await phone.goto(`/join.html?h=${secondId}`);
  await phone.fill('#tn', 'جيم'); await phone.fill('#p1', 'خالد'); await phone.fill('#p2', 'فهد');
  await phone.click('#rf button[type=submit]');
  await expect(phone.locator('.done strong')).toHaveText('1');
  await expect(second.locator('#queue')).toContainText('جيم');
  await expect(first.locator('#queue')).not.toContainText('جيم');
});

test('leaderboard picks the right Abiah day in Riyadh time', async ({ browser }) => {
  const keyAt = async (iso) => {
    const page = await device(browser, 'tv');
    await page.goto('/index.html');
    return page.evaluate(async (t) => {
      const m = await import('/js/common.js');
      return m.boardKeyFor(new Date(t));
    }, iso);
  };
  expect(await keyAt('2027-01-10T20:59:00Z')).toBe('trial');      // 23:59 on 10 Jan in Riyadh
  expect(await keyAt('2027-01-10T21:00:00Z')).toBe('2027-01-11'); // midnight, first day
  expect(await keyAt('2027-01-13T12:00:00Z')).toBe('2027-01-13');
  expect(await keyAt('2027-01-14T22:30:00Z')).toBe('2027-01-15'); // 01:30 on the last day
  expect(await keyAt('2027-01-15T21:00:00Z')).toBe('trial');      // after the event

  // On 13 Jan the host marks that tab as today and shows the daily prize on the leader.
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  opened.push(ctx);
  await ctx.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: LOCAL }));
  await ctx.clock.setFixedTime(new Date('2027-01-13T15:00:00+03:00'));
  await ctx.addInitScript(() => {
    localStorage.setItem('abiah.board.v1', JSON.stringify({
      '2027-01-13': [{ n: 'الصقور', p: ['أ', 'ب'], s: 65, at: 1, m: 'x', r: 'r1' }, { n: 'النخبة', p: [], s: 80, at: 2, m: 'x', r: 'r1' }],
      trial: [{ n: 'تجربة الموظفين', p: [], s: 20, at: 3, m: 'y', r: 'r2' }],
    }));
  });
  const host = await ctx.newPage();
  await host.goto('/host.html');
  await host.click('nav [data-view=board]');
  const today = host.locator('#days [data-d="2027-01-13"]');
  await expect(today).toContainText('اليوم');
  await expect(today).toHaveAttribute('aria-selected', 'true');
  await expect(host.locator('#lb .row').first()).toContainText('النخبة');
  await expect(host.locator('#lb .row.top .prize')).toHaveText('جائزة اليوم');
  await host.click('#days [data-d="trial"]');
  await expect(host.locator('#lb .row')).toHaveCount(1);
  await expect(host.locator('#lb .prize')).toHaveCount(0);
});
