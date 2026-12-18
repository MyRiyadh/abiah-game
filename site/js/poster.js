// poster.html — A3 booth sign. The QR points at join.html next to this file.
import { $, sky, STARS, qrSvg, pageUrl } from './common.js';

const url = pageUrl('join.html');
$('qr').innerHTML = qrSvg(url, { margin: 1, label: 'رمز تسجيل الفريق' });
$('url').textContent = url.replace(/^https?:\/\//, '');
$('skyline').outerHTML = sky(2); // not 'sky': that id belongs to the sprite symbol
$('stars').outerHTML = STARS;

// On screen, scale the 297×420 mm sheet down to fit; print uses true size.
function fit() {
  const mm = 96 / 25.4, w = 297 * mm;
  const k = Math.min(1, (document.documentElement.clientWidth - 24) / w);
  $('frame').style.setProperty('--k', k.toFixed(4));
  $('sheet').style.setProperty('--k', k.toFixed(4));
}
addEventListener('resize', fit);
fit();
$('print').addEventListener('click', async () => { await document.fonts.ready; print(); });
