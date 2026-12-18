#!/usr/bin/env node
// Validates site/questions.json. Run: npm run check   (add --online to also check every source URL loads)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FILE = fileURLToPath(new URL('../site/questions.json', import.meta.url));
const TOTAL = 200;
const CATS = { 'تاريخ': 45, 'معالم': 45, 'أماكن': 50, 'طبيعة': 20, 'المدينة': 40 };
// Words the booth must never show (MyRiyadh's content rules plus the brief's no-slang list).
const BANNED = [/شلة/, /(^|\s)ربع(ي|ك|كم)?($|[\s؟.،!])/, /عيال/, /موسيقى|أغاني|أغنية|غناء|حفلة غنائية|(^|\s)دي جي($|\s)/, /رومانسي|موعد غرامي/,
  /عيد الحب|فالنتاين|هالوين|الكريسماس|رأس السنة/];

const errors = [];
const warn = [];
const err = (q, msg) => errors.push(`${q?.id ?? '?'}: ${msg}`);

let bank;
try {
  bank = JSON.parse(readFileSync(FILE, 'utf8'));
} catch (e) {
  console.error(`✗ cannot read ${FILE}: ${e.message}`);
  process.exit(1);
}
if (!Array.isArray(bank)) { console.error('✗ questions.json must be an array'); process.exit(1); }
if (bank.length !== TOTAL) errors.push(`expected exactly ${TOTAL} questions, found ${bank.length}`);

const ids = new Set();
const texts = new Map();
const perCat = {};
const spread = [0, 0, 0, 0];
const norm = (s) => String(s).replace(/[\s\u064B-\u0652ـ«»"'؟?،]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');

for (const q of bank) {
  if (!q || typeof q !== 'object') { err(q, 'not an object'); continue; }
  if (typeof q.id !== 'string' || !/^[a-z]+-\d{2,3}$/.test(q.id)) err(q, 'id must look like "hist-01"');
  else if (ids.has(q.id)) err(q, 'duplicate id');
  ids.add(q.id);

  if (!(q.c in CATS)) err(q, `unknown category "${q.c}"`);
  perCat[q.c] = (perCat[q.c] || 0) + 1;

  if (typeof q.q !== 'string' || q.q.trim().length < 8) err(q, 'question text missing or too short');
  else {
    const k = norm(q.q);
    if (texts.has(k)) err(q, `same question as ${texts.get(k)}`);
    texts.set(k, q.id);
    if (q.q.length > 140) warn.push(`${q.id}: question is long (${q.q.length} chars), check it fits the TV`);
  }

  if (!Array.isArray(q.o) || q.o.length !== 4) err(q, 'needs exactly 4 options');
  else {
    if (q.o.some((o) => typeof o !== 'string' || !o.trim())) err(q, 'empty option');
    if (new Set(q.o.map(norm)).size !== 4) err(q, 'two options are the same');
    q.o.forEach((o) => { if (o.length > 48) warn.push(`${q.id}: option "${o}" is long`); });
  }

  if (!Number.isInteger(q.a) || q.a < 0 || q.a > 3) err(q, 'answer index "a" must be 0, 1, 2 or 3');
  else spread[q.a]++;

  if (typeof q.f !== 'string' || !q.f.trim()) err(q, 'missing fact "f" shown after the answer');
  if (typeof q.source !== 'string' || !/^https:\/\/[^\s]+\.[^\s]+/.test(q.source) || /example\.(org|com)/.test(q.source))
    err(q, 'missing or invalid source URL');
  if ('site' in q && q.site !== 1) err(q, '"site" must be 1 or left out');

  const all = [q.q, q.f, ...(q.o || [])].join(' ');
  for (const re of BANNED) if (re.test(all)) err(q, `banned wording (${re})`);
}

for (const [c, n] of Object.entries(CATS)) {
  if ((perCat[c] || 0) !== n) errors.push(`category ${c}: expected ${n}, found ${perCat[c] || 0}`);
}
const lo = Math.min(...spread), hi = Math.max(...spread);
if (hi - lo > TOTAL * 0.04) warn.push(`correct answers are unevenly placed across positions 1–4: ${spread.join(' / ')}`);

if (process.argv.includes('--online')) {
  const urls = [...new Set(bank.map((q) => q.source).filter(Boolean))];
  console.log(`checking ${urls.length} source URLs…`);
  for (const u of urls) {
    try {
      const r = await fetch(u, { method: 'GET', redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 (abiah-game source check)' } });
      if (!r.ok) errors.push(`source ${u} answered ${r.status}`);
    } catch (e) {
      errors.push(`source ${u} failed: ${e.message}`);
    }
    await new Promise((res) => setTimeout(res, 400));
  }
}

for (const w of warn) console.warn(`! ${w}`);
if (errors.length) {
  for (const e of errors) console.error(`✗ ${e}`);
  console.error(`\n${errors.length} problem(s) in questions.json`);
  process.exit(1);
}
console.log(`✓ ${bank.length} questions · ${Object.entries(perCat).map(([c, n]) => `${c} ${n}`).join(' · ')} · answers by position ${spread.join('/')}`);
