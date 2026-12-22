// Measures every sound and song: audible, not clipping, no silent start, and play() begins at once.
// Usage: node tools/audio_check.mjs
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const server = await serve('.'), browser = await chromium.launch(), page = await browser.newPage(), errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`http://127.0.0.1:${server.address().port}/tools/audio_check.html`); await page.waitForSelector('body[data-ready="1"]');
let fail = 0; const bad = (m) => { console.log(`FAIL ${m}`); fail++; }, f = (x) => x.toFixed(1).padStart(6);
const ms = await page.evaluate(() => window.renderAll()); console.log(`all effects rendered in ${ms.toFixed(0)} ms`);
const names = await page.evaluate(() => window.NAMES), loud = [];
for (const n of names) {
  const r = await page.evaluate((x) => window.measure(x), n); loud.push(r.loud);
  if (r.peak > -0.5 || r.peak < -12) bad(`${n} peaks at ${r.peak.toFixed(1)} dB`); if (r.loud < -34) bad(`${n} is too quiet (${r.loud.toFixed(1)} dB)`);
  if (r.first > (['spawn', 'dark'].includes(n) ? 40 : 15)) bad(`${n} starts with ${r.first.toFixed(0)} ms of silence`);
}
const avg = loud.reduce((a, b) => a + b, 0) / loud.length; console.log(`${names.length} effects, loudest 100 ms: ${f(Math.min(...loud))} to ${f(Math.max(...loud))} dB, average ${f(avg)}`);
for (const n of await page.evaluate(() => window.SONGS)) for (const hot of [false, true]) {
  const r = await page.evaluate(([a, b]) => window.measureSong(a, b), [n, hot]); console.log(`${(n + (hot ? ' fight' : '')).padEnd(15)} peak ${f(r.peak)}  rms ${f(r.rms)}  ${r.sec.toFixed(1)} s, rendered in ${r.ms.toFixed(0)} ms`);
  if (r.peak > -0.5 || r.rms < -36 || r.rms > -10) bad(`${n} level`); if (r.seam > 0.12) bad(`${n} clicks where it loops`);
}
await page.click('#unlock'); await page.waitForFunction(() => window.audio.ctx?.state === 'running', null, { timeout: 5000 }).catch(() => bad('no sound after a click'));
const rows = await page.evaluate(() => window.NAMES.map((n) => { window.__starts.length = 0; const t = performance.now(), ok = window.audio.play(n); return { n, ok, ms: performance.now() - t, lag: window.__starts.length ? Math.max(0, window.__starts[0].when - window.__starts[0].now) : 9 }; }));
for (const r of rows) if (!r.ok || r.lag > 0.002 || r.ms > 15) bad(`${r.n} did not start at once`);
console.log(`slowest play() ${Math.max(...rows.map((r) => r.ms)).toFixed(2)} ms`);
if (errors.length) bad(errors.join('; '));
await browser.close(); server.close(); console.log(fail ? `AUDIO CHECK FAIL (${fail})` : 'AUDIO CHECK PASS'); process.exit(fail ? 1 : 0);
