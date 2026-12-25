// Browser smoke test. The bot plays a whole game, from the first delve to the ending, by pressing the real
// buttons; then real keys and mouse, saving, menus and window sizes. Fails on any script error.
// Screenshots go to build/screens/. Run: node tests/smoke.mjs [dir]
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { serve } from '../tools/serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const dir = process.argv[2] || 'game', OUT = 'build/screens', started = Date.now();
fs.mkdirSync(OUT, { recursive: true });
const server = await serve(dir), base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
const errors = [], failures = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures.push(what); };
async function open(query = '', viewport = { width: 1280, height: 720 }, ctx = null) {
  const page = await (ctx || await browser.newContext({ viewport })).newPage();
  page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('requestfailed', (r) => errors.push(`request failed: ${r.url()}`));
  // The same dice every time, so a failure can be repeated.
  if (query) await page.addInitScript(() => { let a = 12345; Math.random = () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; });
  await page.goto(base + query); await page.waitForSelector('body[data-ready="1"]', { timeout: 20000 });
  return page;
}
// A real mouse click in the middle of the element, only if it is on top there.
async function press(page, sel) {
  for (let i = 0; i < 40; i++) {
    const at = await page.evaluate((s) => { const el = document.querySelector(s); if (!el || el.disabled) return null; el.scrollIntoView({ block: 'nearest' }); const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; return el.contains(document.elementFromPoint(x, y)) ? [x, y] : null; }, sel);
    if (at) { await page.mouse.click(at[0], at[1]); return true; }
    await page.waitForTimeout(25);
  }
  await page.screenshot({ path: `${OUT}/fail.png` }); throw new Error(`cannot press ${sel}: ${JSON.stringify(await page.evaluate(() => [window.peek?.(), __pw.run?.offer, document.querySelector('#modal').innerText.slice(0, 120)]))}`);
}

try {
  const page = await open('?test');
  const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
  await page.evaluate(async (t) => {
    const [{ Bot }, { Game }] = await Promise.all([import('./js/bot.js'), import('./js/meta.js')]); void t;
    window.bot = new Bot({ seed: 2, skill: 0.4 }); window.GameRules = Game;
    // Plays until something needs a click, or 20 seconds have passed.
    window.play = () => { __pw.fast(1200, (r) => bot.input(r, 1 / 60)); __pw.frame(0); return peek(); };
    window.peek = () => ({ screen: __pw.screen, menu: __pw.menu, offer: __pw.run?.offer?.kind || '', pick: __pw.run?.offer ? bot.choice(__pw.run) : '', floor: __pw.run?.floor || 0, won: __pw.game.meta.won });
  });
  await page.evaluate(() => { for (let i = 0; i < 20; i++) __pw.frame(1 / 30); });
  check(await page.isVisible('#home'), 'the village opens'); await shot('01-village');
  await press(page, '[data-act="descend"]'); await page.waitForTimeout(250); await shot('02-help');
  check((await page.evaluate(() => __pw.menu)) === 'help', 'the first delve explains the keys');
  await press(page, '[data-act="helpok"]');

  let delves = 1, clicks = 2, won = false; const saw = {};
  for (let guard = 0; guard < 4000 && !won; guard++) {
    if (Date.now() - started > 240000) throw new Error('the bot run takes too long');
    let s = await page.evaluate(() => peek());
    if (s.screen === 'run' && !s.offer && !s.menu) { await page.evaluate(() => play()); s = await page.evaluate(() => peek()); }
    if (s.menu === 'win') { won = true; await page.waitForTimeout(250); await shot('20-win'); await press(page, '#modal [data-act="home"]'); break; }
    if (s.offer) {
      if (!saw[s.offer]) { saw[s.offer] = 1; await page.waitForTimeout(250); await shot(`10-${s.offer}`); }
      const pick = await page.$(`#modal [data-v="${s.pick}"]`) ? s.pick : 'close';
      await press(page, `#modal [data-v="${pick}"]`); clicks++;
    } else if (s.screen === 'result') {
      if (!saw.result) { saw.result = 1; await page.waitForTimeout(250); await shot('11-result'); }
      await press(page, '#modal [data-act="home"]'); clicks++;
      const buys = await page.evaluate(() => { const g = new GameRules(JSON.parse(JSON.stringify(__pw.game.meta))); return { list: bot.shop(g), weapon: g.meta.weapon, gold: g.meta.gold }; });
      for (const id of buys.list) { await press(page, `.node[data-v="${id}"]`); clicks++; }
      const gold = await page.evaluate(() => __pw.game.meta.gold); if (gold !== buys.gold) check(false, `the upgrade buttons spend what they should (${gold} left, not ${buys.gold})`);
      if (buys.weapon !== await page.evaluate(() => __pw.game.meta.weapon)) { await press(page, '[data-v="armory"]'); await press(page, `.card[data-v="${buys.weapon}"]`); await press(page, '[data-v="tree"]'); clicks += 3; }
      if (delves === 4) { await page.evaluate(() => { for (let i = 0; i < 10; i++) __pw.frame(1 / 30); }); await shot('12-tree'); }
      await press(page, '[data-act="descend"]'); clicks++; delves++;
    }
  }
  if (!won) console.log('     stuck at', await page.evaluate(() => { const r = __pw.run; return JSON.stringify({ ...peek(), phase: r?.phase, fight: r?.fight && { room: r.fight.room.type, t: Math.round(r.fight.t), waves: r.fight.waves.length }, room: r?.roomId, at: r && [r.p.x, r.p.y].map(Math.round), weapon: r?.p.weapon, torch: r && Math.round(r.torch), hp: r?.p.hp, spawns: r?.spawns.length, foes: r?.foes.map((f) => [f.kind, Math.round(f.hp), f.state, Math.round(f.x), Math.round(f.y), !!f.hidden]) }); }));
  check(won, `the bot finishes the game by clicking (${delves} delves, ${clicks} clicks)`);
  check(['boon', 'weapon', 'shop', 'stairs', 'brazier', 'result'].every((k) => saw[k]), 'it met every kind of menu');
  await page.evaluate(() => { __pw.act.home(); for (let i = 0; i < 10; i++) __pw.frame(1 / 30); });
  for (const t of ['armory', 'heroes', 'book']) { await press(page, `[data-v="${t}"]`); await shot(`30-${t}`); }
  // A picture of a fight in every area, drawn frame by frame.
  const scenes = await page.evaluate(async () => { const m = __pw.game.meta; m.camps = [1, 4, 7, 10, 13, 16, 19]; m.weapon = 'regular'; m.tree = { heart: 4, wick: 10 }; return m.camps; });
  for (const f of scenes) {
    const ok = await page.evaluate((floor) => {
      __pw.game.meta.camp = floor; __pw.start(floor + 40);
      for (let i = 0; i < 15000 && __pw.run; i++) { const r = __pw.run; if (r.offer) { __pw.act.choose(r.offer.kind === 'stairs' ? 'deeper' : bot.choice(r)); continue; } r.p.hp = r.p.max; __pw.frame(1 / 60, bot.input(r, 1 / 60)); if (r.foes.length > 2 && r.foes.some((x) => x.tele)) { document.querySelector('#banner').classList.remove('on'); document.querySelector('#toasts').innerHTML = ''; return true; } }
      return false;
    }, f);
    check(ok, `a fight on floor ${f}`); await shot(`40-floor-${String(f).padStart(2, '0')}`);
    await page.evaluate(() => { __pw.act.giveupyes(); __pw.act.home(); });
  }
  const st = await page.evaluate(() => ({ ...__pw.stats })); console.log(`     drawing takes ${(st.draw / st.frames).toFixed(2)} ms a frame here, without a graphics card`);
  check(st.draw / st.frames < 8, 'drawing is light');

  // Smooth motion: walk right at three screen rates and read where the hero and the floor are drawn, in screen
  // pixels. Snapping to big sprite pixels once made both jump back and forth by up to 3 (z: "doesnt feel that smooth").
  for (const hz of [60, 75, 144]) {
    const m = await page.evaluate((rate) => {
      __pw.act.home(); __pw.game.meta.camps = [3]; __pw.game.meta.camp = 3; __pw.start(3); while (__pw.run.offer) __pw.act.choose(__pw.run.offer.picks[0]);
      const r = __pw.run, S = __pw.scene, c = S.ctx, draw = c.drawImage, room = r.map.rooms.find((q) => q.type === 'boss'); room.state = 'done'; r.boons = {}; r.refresh(); r.p.x = room.x * 16 + 60; r.p.y = room.cy * 16 + 30.3;
      let hero = 0, floor = 0; const px = () => S.el.getBoundingClientRect().width / S.el.width, move = () => new DOMMatrix(getComputedStyle(S.el).transform).e;
      c.drawImage = function (img, ...a) { const t = c.getTransform(); if (img === S.ground) floor = (t.e + (a[4] - a[0]) * t.a) * px() + move(); else if (a.length === 8 && a[6] === 16 && a[7] === 28) hero = (t.e + a[4] * t.a) * px() + move(); return draw.call(c, img, ...a); };
      const at = []; for (let i = 0; i < rate * 1.4; i++) { __pw.frame(1 / rate, { mx: 1, my: 0, aim: 0 }); if (i > rate * 0.8) at.push([hero, hero - floor]); }
      delete c.drawImage; const spread = (k) => { const d = at.slice(1).map((v, i) => v[k] - at[i][k]); return Math.max(...d) - Math.min(...d); };
      return { hero: spread(0), floor: spread(1), went: at[at.length - 1][1] - at[0][1] };
    }, hz);
    check(m.went > 100 && m.hero <= 1.01 && m.floor <= 1.01, `walking is even at ${hz} Hz (steps differ by ${m.hero.toFixed(1)} px on the screen, ${m.floor.toFixed(1)} over the floor)`);
  }
  // A slow computer draws fewer pixels: the picture keeps its size and place on the page.
  const less = await page.evaluate(() => { const S = __pw.scene, size = () => [S.el.getBoundingClientRect().width, S.toScreen(10, 10).x]; const a = size(), w = S.el.width, did = S.simpler(), b = size(), v = S.el.width; __pw.frame(1 / 60, { mx: 0, my: 0, aim: 0 }); S.detail = 99; S.resize(); return { did, same: Math.abs(a[0] - b[0]) < 1 && Math.abs(a[1] - b[1]) < 3, share: (v / w) ** 2 }; });
  check(less.did && less.same && less.share < 0.5, `low detail draws ${Math.round(less.share * 100)}% of the pixels at the same size`);
  // The hero in the village is drawn in every frame (it used to flash).
  const seen = await page.evaluate(() => { __pw.act.home(); const S = __pw.scene, c = S.ctx, draw = c.drawImage; let n = 0; c.drawImage = function (img, ...a) { if (a.length === 8 && a[7] === 28) n++; return draw.call(c, img, ...a); }; for (let i = 0; i < 90; i++) __pw.frame(1 / 30); delete c.drawImage; return n; });
  check(seen >= 90, `the hero stands in the village without flashing (${seen} of 90 frames)`);
  await page.context().close();

  // The real clock, real keys, a real mouse; then the save after a reload.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }), live = await open('', undefined, ctx);
  await live.keyboard.press('Enter'); await live.waitForFunction(() => __pw.screen === 'run' && __pw.menu === 'help'); await live.waitForTimeout(300); await live.keyboard.press('Enter');
  const x0 = await live.evaluate(() => __pw.run.p.x);
  await live.keyboard.down('KeyD'); await live.mouse.move(900, 300); await live.mouse.down(); await live.waitForTimeout(500);
  const mid = await live.evaluate(() => ({ x: __pw.run.p.x, swings: __pw.run.swingCount, aim: __pw.run.p.aim }));
  await live.keyboard.up('KeyD'); await live.mouse.up();
  check(mid.x > x0 + 10, 'D walks to the right'); check(mid.swings > 0, 'holding the mouse attacks'); check(mid.aim < 0 && mid.aim > -1.57, 'toward the mouse');
  await live.keyboard.press('Space'); await live.waitForTimeout(150); check((await live.evaluate(() => __pw.run.stats.dashes)) === 1, 'Space dashes');
  await live.keyboard.press('Escape'); await live.waitForTimeout(250); const t0 = await live.evaluate(() => __pw.run.time); await live.screenshot({ path: `${OUT}/31-pause.png` }); await live.waitForTimeout(200);
  check(t0 === await live.evaluate(() => __pw.run.time), 'Escape stops the clock'); await live.keyboard.press('Escape'); await live.waitForTimeout(200); check(t0 < await live.evaluate(() => __pw.run.time), 'and starts it again');
  check((await live.evaluate(() => __pw.audio.ctx?.state)) === 'running', 'sound is on');
  await live.evaluate(() => { __pw.run.gold = 200; }); const was = await live.evaluate(() => [__pw.run.floor, Math.round(__pw.run.p.x)]); await live.reload(); await live.waitForSelector('body[data-ready="1"]');
  const now = await live.evaluate(() => ({ screen: __pw.screen, menu: __pw.menu, gold: __pw.run?.gold, at: [__pw.run?.floor, Math.round(__pw.run?.p.x)] })); await live.waitForTimeout(250); await live.screenshot({ path: `${OUT}/32-welcome-back.png` });
  check(now.screen === 'run' && now.menu === 'pause' && now.gold === 200 && String(now.at) === String(was), 'reloading in a delve goes on where it stopped');
  await press(live, '[data-act="giveup"]'); await press(live, '[data-act="giveupyes"]'); await press(live, '#modal [data-act="home"]'); await live.waitForFunction(() => __pw.screen === 'home');
  check((await live.evaluate(() => __pw.game.meta.gold)) === 100, 'giving up keeps half the gold');
  await live.reload(); await live.waitForSelector('body[data-ready="1"]'); check((await live.evaluate(() => `${__pw.screen} ${__pw.game.meta.gold}`)) === 'home 100', 'and the delve is over after that');
  await live.evaluate(() => __pw.act.node('wick')); await live.reload(); await live.waitForSelector('body[data-ready="1"]'); check((await live.evaluate(() => __pw.game.level('wick'))) === 1, 'a bought upgrade survives a reload');
  await press(live, '[data-act="settings"]'); await press(live, '[data-act="wipe"]'); await press(live, '[data-act="wipeyes"]'); await live.waitForFunction(() => __pw.game.level('wick') === 0 && __pw.screen === 'home' && !__pw.menu); check(true, 'start over works');
  await ctx.close();

  // Nothing may stick out of the window at common sizes.
  for (const [w, h] of [[1280, 720], [1920, 1080], [960, 600]]) {
    const p = await open('?test', { width: w, height: h });
    const out = await p.evaluate(() => { const g = __pw.game.meta; g.camps = [1, 4, 7, 10, 13, 16, 19]; g.gold = 123456; const bad = []; const look = (name) => { for (const el of document.querySelectorAll('#home .btn, #home .tab, #home .bank, #home .camps button, #home .node, #modal .btn, #modal .pick, #modal h2')) { const r = el.getBoundingClientRect(); if (r.width && (r.left < 0 || r.right > innerWidth + 1 || r.top < -1 || (r.bottom > innerHeight + 1 && !el.closest('.scroll')))) bad.push(`${name}: ${el.className} ${Math.round(r.right)},${Math.round(r.bottom)}`); } }; __pw.act.home(); look('village'); __pw.act.pause(); look('menu'); __pw.act.unpause(); __pw.opt.help = true; __pw.start(3); const r = __pw.run; while (r.offer) r.choose(r.offer.picks[0]); for (const o of [{ kind: 'boon', why: 'angel' }, { kind: 'shop', shop: {} }, { kind: 'stairs' }, { kind: 'brazier' }]) { r.open(o); __pw.act.unpause(); look(o.kind); r.choose(o.kind === 'boon' ? r.offer.picks[0] : 'close'); } return bad; });
    check(!out.length, `everything fits at ${w}x${h}${out.length ? `: ${out.slice(0, 4).join(' | ')}` : ''}`); await p.context().close();
  }
} catch (e) { failures.push(String(e)); console.log(`FAIL ${e.stack}`); }
check(!errors.length, `no script errors${errors.length ? `: ${[...new Set(errors)].slice(0, 6).join(' | ')}` : ''}`);
await browser.close(); server.close();
console.log(`smoke took ${((Date.now() - started) / 1000).toFixed(0)} s`);
if (failures.length) { console.log('SMOKE FAIL'); process.exit(1); }
console.log(`SMOKE PASS (screenshots in ${OUT}/)`);
