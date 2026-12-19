// The buzzer must be heard: on the phone that pressed and on the TV. These run
// in a browser with Chrome's normal autoplay rules (the shared config turns them off).
import { test, expect } from '@playwright/test';

const LOCAL = "window.ABIAH_CONFIG = { PEER_SERVER: 'local' };";
let chrome;
test.beforeAll(async ({ playwright }) => {
  chrome = await playwright.chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=document-user-activation-required'] });
});
test.afterAll(() => chrome.close());

/** A page that measures what really reaches its speakers: window.heard() is the loudest sample so far. */
async function device(kind) {
  const ctx = await chrome.newContext({
    baseURL: 'http://localhost:4173',
    ...(kind === 'tv' ? { viewport: { width: 1920, height: 1080 } } : { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }),
  });
  await ctx.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: LOCAL }));
  await ctx.addInitScript(() => {
    let meter = null, loudest = 0; window.buzzes = [];
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to instanceof AudioDestinationNode) {
        if (!meter) {
          meter = this.context.createAnalyser(); meter.fftSize = 8192;
          connect.call(meter, to);
          const d = new Float32Array(8192);
          setInterval(() => { meter.getFloatTimeDomainData(d); for (const v of d) loudest = Math.max(loudest, Math.abs(v)); }, 20);
        }
        to = meter;
      }
      return connect.call(this, to, ...rest);
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a) { window.buzzes.push(this.buffer.getChannelData(0)[2000]); return start.apply(this, a); };
    window.heard = () => loudest;
    window.hush = () => { loudest = 0; window.buzzes = []; };
  });
  return ctx.newPage();
}
const heard = (p) => p.evaluate(() => window.heard());
const buzzes = (p) => p.evaluate(() => window.buzzes);
async function register(page, n) {
  await page.goto('/join.html');
  await page.fill('#tn', n); await page.fill('#p1', 'سارة'); await page.fill('#p2', 'نورة');
  await page.tap('#rf button[type=submit]');
}
async function press(page) {
  await expect(page.locator('#buzz')).toBeEnabled();
  await page.locator('#buzz').tap({ force: true });
}

test('a press buzzes loudly on the phone and on the TV, with a different buzzer per team', async () => {
  const host = await device('tv');
  await host.goto('/host.html');
  await expect(host.locator('#conn')).toHaveAttribute('data-state', 'open', { timeout: 30_000 });
  const A = await device('phone'), B = await device('phone');
  await register(A, 'ألف');
  await expect(host.locator('#queue li b')).toHaveCount(1);
  await register(B, 'باء');
  await expect(host.locator('#queue li b')).toHaveCount(2);
  await host.click('#startq');
  await expect(host.locator('#sound')).toHaveAttribute('data-on', 'true');
  await host.keyboard.press('n');
  await expect(A.locator('#buzz')).toBeEnabled();
  await host.waitForTimeout(400); // let the "new question" beep pass
  for (const p of [host, A, B]) await p.evaluate(() => window.hush());

  await press(A);
  await expect.poll(() => heard(A), { message: 'phone A is loud' }).toBeGreaterThan(0.5);
  await expect.poll(() => heard(host), { message: 'TV is loud' }).toBeGreaterThan(0.5);
  expect(await buzzes(host)).toHaveLength(1);
  expect(await heard(B), 'the phone that did not press stays quiet').toBe(0);
  const teamA = (await buzzes(host))[0];

  // Wrong answer passes it to B, whose buzzer is the other one.
  const bank = await (await fetch('http://localhost:4173/questions.json')).json();
  const text = (await host.locator('.qt').textContent()).trim();
  await host.locator(`.opt[data-k="${(bank.find((x) => x.q === text).a + 1) % 4}"]`).click();
  await host.evaluate(() => window.hush());
  await press(B);
  await expect.poll(() => buzzes(host)).toHaveLength(1);
  expect((await buzzes(host))[0]).not.toBe(teamA);
  // The pressing team's box grows; it must not cover the question counter.
  await expect.poll(() => host.evaluate(() => {
    const c = document.querySelector('.qn strong'), r = document.createRange(); r.selectNodeContents(c);
    const n = r.getBoundingClientRect();
    return [...document.querySelectorAll('.team')].some((t) => { const b = t.getBoundingClientRect(); return b.left < n.right && b.right > n.left; });
  })).toBe(false);
  expect((await buzzes(B))[0]).toBe((await buzzes(host))[0]);

  // After a reload Chrome blocks sound: the host page says so, and one click brings it back.
  await host.reload();
  await expect(host.locator('#sound')).toHaveAttribute('data-on', 'false');
  await expect(host.locator('#sound')).toContainText('الصوت مقفّل');
  await host.screenshot({ path: 'test-results/screens/tv-sound-locked.png' });
  await host.click('#sound');
  await expect(host.locator('#sound')).toHaveAttribute('data-on', 'true');
  await expect.poll(() => heard(host)).toBeGreaterThan(0.5);
  await expect.poll(() => buzzes(host), { message: 'the test button plays both buzzers' }).toHaveLength(2);
  await host.screenshot({ path: 'test-results/screens/tv-sound-on.png' });

  // A phone that reloads mid-match still buzzes on its very first touch.
  await A.reload();
  await expect(A.locator('#buzz')).toBeVisible({ timeout: 40_000 });
  if (await host.locator('#next').isDisabled()) await host.keyboard.press('1');
  await expect(host.locator('#next')).toBeEnabled({ timeout: 30_000 });
  await host.keyboard.press('n');
  await press(A);
  await expect.poll(() => heard(A), { message: 'first touch after a reload' }).toBeGreaterThan(0.5);
});
