// Wires it together: input, the frame loop, saving, and what every click does.
import { BIOMES, FOES, HEROES, WEAPONS, FUSIONS, RARITY, MOODS, AREA, biomeOf, isBossFloor, fmt } from './data.js';
import { Game } from './meta.js';
import { Run } from './run.js';
import { Scene } from './scene.js';
import { loadSheet, sheet } from './pix.js';
import { SaveStore } from './save.js';
import { Audio } from './audio.js';
import * as UI from './ui.js';

const { $ } = UI;
const params = new URLSearchParams(location.search);
const TEST = params.has('test');
const audio = new Audio();
const store = new SaveStore({ key: 'deepwick.save.v1', db: 'deepwick' });
const OPT_KEY = 'deepwick.options';
const opt = { sfx: 0.8, music: 0.5, auto: false, shake: true, numbers: true, help: false };
let game, scene, run = null, camp = null, firstWin = false;
let screen = 'boot';   // home | run | result
let paused = false;    // a menu is open over the run
let menu = '';         // which one
const keys = new Set();
const mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false, seen: false };
let dashWanted = 0, homeAt = -1e9;   // when the result screen was left: an Enter too many must not start the next delve

// ------------------------------------------------------------ saving
const save = () => store.write(game.toJSON());
function saveOpt() { try { localStorage.setItem(OPT_KEY, JSON.stringify(opt)); } catch { /* storage may be blocked */ } applyOpt(); }
function applyOpt() { audio.volumes({ sfx: opt.sfx, music: opt.music }); if (scene) { scene.opts.shake = opt.shake; scene.opts.numbers = opt.numbers; } }

// ------------------------------------------------------------ screens
const veil = (fn) => { if (TEST) { fn(); return; } $('#veil').classList.add('on'); setTimeout(() => { fn(); $('#veil').classList.remove('on'); }, 210); };
function look() { const h = game.meta.hero; scene.look = HEROES[h].looks[game.meta.looks[h] || 0]; }
function showHome() {
  screen = 'home'; run = null; paused = false; menu = '';
  UI.modal(''); UI.clearToasts(); $('#hud').hidden = true; $('#home').hidden = false;
  makeCamp(); UI.drawHome(game);
  audio.song('village'); audio.fight(0);
}
// The village screen shows the first room of the chosen camp, with the hero waiting in it.
function makeCamp() {
  const kit = { ...game.kit(), startBoons: 0, armory: {} };
  camp = new Run(kit, { seed: 11 + game.meta.camp, floor: game.meta.camp });
  camp.p.aim = -0.35; camp.p.safe = 0; // else the hero would blink here forever: nothing counts down in the village
  look(); scene.snap = true; scene.lead = { x: 0, y: 0 };
}
function startRun(seed) {
  audio.unlock();
  veil(() => {
    screen = 'run'; paused = false; menu = '';
    run = game.startRun(seed); save(); look();
    UI.modal(''); UI.resetHud(); $('#home').hidden = true; $('#hud').hidden = false; $('#tip').hidden = true;
    scene.map = null; scene.offX = 0; scene.lead = { x: 0, y: 0 };
    events();
    if (!opt.help && game.meta.best < 4) { menu = 'help'; paused = true; UI.modal(UI.helpHtml(run)); } else syncOffer();
  });
}
// The page was closed in the middle of a delve: go on where it stopped, with the menu open.
function resumeRun() {
  screen = 'run'; run = game.run; look(); UI.resetHud(); $('#home').hidden = true; $('#hud').hidden = false;
  scene.map = null; scene.snap = true; run.emit('floor', { floor: run.floor }); events(); UI.clearToasts();
  menu = 'pause'; paused = true; UI.modal(UI.pauseHtml(opt, true, frameInfo(), 'Welcome back')); audio.fight(0);
}
function endRun() {
  const res = game.endRun(); if (!res) return;
  screen = 'result'; save(); audio.fight(0); UI.clearToasts();
  // The ending shows once, also when the hero falls on the way out after beating the last boss.
  const show = () => { if (screen !== 'result') return; if (firstWin) { firstWin = false; menu = 'win'; UI.modal(UI.winHtml(game)); } else UI.modal(UI.resultHtml(res, game)); };
  if (TEST) show(); else setTimeout(show, res.how === 'fell' ? 900 : 300);
}
function syncOffer() { UI.modal(run.offer ? UI.offerHtml(run) : ''); }

// ------------------------------------------------------------ what happened in the run
function events() {
  for (const e of run.drain()) {
    if (e.t === 'floor') scene.paint(run);
    scene.handle(e, run); audio.handle(e, run);
    if (e.t === 'floor') {
      save();
      const b = BIOMES[run.biome]; audio.song(b.id);
      UI.banner(isBossFloor(e.floor) ? `Floor ${e.floor}` : (e.floor - 1) % AREA === 0 || e.floor === run.startFloor ? b.name : `Floor ${e.floor}`, isBossFloor(e.floor) ? 'Something big is breathing down here' : (e.floor - 1) % AREA === 0 || e.floor === run.startFloor ? b.sub : b.name, b.accent);
    }
    if (e.t === 'boss') UI.banner(FOES[e.id].name, FOES[e.id].title, '#ff9a8a');
    if (e.t === 'stir') UI.toast(`<b>The bosses are ${e.mood === 3 ? 'a nightmare' : MOODS[e.mood].name.toLowerCase()} now.</b> ${MOODS[e.mood].text}`, MOODS[e.mood].color, 3800);
    if (e.t === 'lastlight') UI.banner('The last light', 'It puts out every torch in the hall. Not yours', '#ff6a3c');
    if (e.t === 'spawn' && run.thiefRoom === run.fight?.room.id && !run.thiefTold) { run.thiefTold = true; UI.toast('<b>A lamp thief!</b> Catch it before it digs out, and its light is yours', '#ffd257', 4200); }
    if (e.t === 'escape') UI.toast('The lamp thief got away', '#a99bb8');
    if (e.t === 'blaze') UI.toast('<b>The brazier burns.</b> Your torch is as good as new', '#ffd257', 3600);
    if (e.t === 'clean' && (opt.clean || 0) < 3) { opt.clean = (opt.clean || 0) + 1; saveOpt(); UI.toast(`<b>Not a scratch!</b> The torch flares up: ${e.s} s more`, '#ffd257', 3200); }
    if (e.t === 'relight') { UI.dropToast('dark'); UI.dropToast('low'); }
    if (e.t === 'sconce' && e.s && (e.small || (opt.sconce || 0) < 2)) { if (!e.small) { opt.sconce = (opt.sconce || 0) + 1; saveOpt(); } UI.toast(e.small ? `<b>A small flame.</b> ${e.s} s, and this wall torch has no more to give` : `<b>You lit a wall torch.</b> Walking past a cold one feeds yours: ${e.s} s more`, '#ffd257', 3600); }
    if (e.t === 'gates') audio.fight(e.shut ? (run.fight?.room.type === 'boss' ? 1.25 : 1) : 0);
    if (e.t === 'fusion') UI.toast(`<b>${FUSIONS[e.id].name}!</b> ${FUSIONS[e.id].text}`, '#ffd257', 4200);
    if (e.t === 'torchlow') UI.toast('The torch is almost out. <b>The stairs are marked on the map</b>', '#ff5a6a', 3600, 'low');
    if (e.t === 'dark') { UI.dropToast('low'); UI.toast('<b>Darkness.</b> It takes half a heart every few seconds. Any burning torch or the stairs will save you', '#ff5a6a', 5200, 'dark'); }
    if (e.t === 'revive') UI.toast('Your spare candle flares up', '#ffd257');
    if (e.t === 'sconce' || e.t === 'blaze' || e.t === 'clean') { $('#torch').classList.add('gain'); setTimeout(() => $('#torch').classList.remove('gain'), 500); }
    if (e.t === 'offer' && e.kind === 'weapon') game.meta.news[run.offer?.id] = 1;
    if (e.t === 'bossdown') {
      const b = game.bossDown(e.floor, e.boss); save();
      if (b.won) firstWin = true;
      if (b.camp) UI.toast(`${BIOMES[biomeOf(b.camp)].name} is open: you can start from floor ${b.camp} now`, '#9be64a', 4600);
    }
    if (e.t === 'over') endRun();
  }
}

// ------------------------------------------------------------ input
const KEYMAP = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyJ: 'fire' };
function readInput() {
  const p = run.p, w = scene.toWorld(mouse.x, mouse.y);
  const aimAt = Math.hypot(w.y - p.y, w.x - p.x);
  const out = { dist: aimAt, mx: keys.has('right') - keys.has('left'), my: keys.has('down') - keys.has('up'), aim: Math.atan2(w.y - (p.y - 3), w.x - p.x), attack: mouse.down, dash: dashWanted > 0 };
  if (opt.auto || keys.has('fire')) {
    const c = run.cls, S = run.S, reach = c.range ? c.range * S.reach : c.reach * S.reach + (c.area ? c.area * S.reach : 6);
    const f = run.nearest(p.x, p.y, Math.min(200, reach + 40));
    if (f) { out.dist = Math.hypot(f.y - p.y, f.x - p.x); out.aim = Math.atan2(f.y - p.y, f.x - p.x); if (keys.has('fire') || Math.hypot(f.x - p.x, f.y - p.y) - f.r < reach) out.attack = true; } else if (!mouse.down) { if (out.mx || out.my) out.aim = Math.atan2(out.my, out.mx); else if (!mouse.seen) out.aim = p.aim; if (keys.has('fire')) out.attack = true; }
  }
  return out;
}
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  if (KEYMAP[e.code]) keys.add(KEYMAP[e.code]);
  if (e.repeat) return;
  audio.unlock();
  const m = !$('#modal').hidden, hit = (sel) => { const b = $(sel); if (b && !b.disabled) { b.click(); return true; } return false; };
  if (screen === 'run' && !paused && run.phase === 'play' && (e.code === 'Space' || e.code.startsWith('Shift'))) dashWanted = 0.12;
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (screen === 'run' && run.offer && !menu) hit('#modal [data-v="close"]');
    else if (menu === 'help') act.helpok(); else if (menu) act.unpause(); else if (screen === 'run' || screen === 'home') act.pause();
  } else if (m && /^Digit[1-9]$/.test(e.code)) {
    const list = [...document.querySelectorAll('#modal [data-act="choose"]')].filter((b) => b.querySelector('kbd')?.textContent === e.code[5]); if (list[0] && !list[0].disabled) list[0].click();
  } else if (m && e.code === 'KeyR') { if (!hit('#modal [data-v="reroll"]')) hit('#modal [data-act="again"]'); } else if (e.code === 'Enter') {
    if (m) { if (['help', 'win'].includes(menu)) hit('#modal .btn.go'); else if (screen === 'result') hit('#modal [data-act="home"]'); } else if (screen === 'home' && performance.now() - homeAt > 700) act.descend();
  }
});
addEventListener('keyup', (e) => { if (KEYMAP[e.code]) keys.delete(KEYMAP[e.code]); });
addEventListener('blur', () => { keys.clear(); mouse.down = false; });
addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.seen = true; tip(e); });
addEventListener('pointerdown', (e) => {
  audio.unlock(); mouse.x = e.clientX; mouse.y = e.clientY;
  if (screen !== 'run' || paused || run.phase !== 'play' || e.target.closest('button')) return;
  if (e.button === 0) mouse.down = true;
  if (e.button === 2) dashWanted = 0.12;
});
addEventListener('pointerup', (e) => { if (e.button === 0) mouse.down = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
function tip(e) {
  const el = e.target.closest?.('[data-tip]'), box = $('#tip');
  if (!el) { box.hidden = true; return; }
  UI.put(box, UI.tipHtml(el.dataset.tip, run)); box.hidden = false;
  const r = box.getBoundingClientRect(); box.style.left = `${Math.min(innerWidth - r.width - 12, e.clientX + 16)}px`; box.style.top = `${Math.max(8, Math.min(innerHeight - r.height - 12, e.clientY + 18))}px`;
}

const act = {
  descend() { if (screen === 'home') startRun(); },
  again() { startRun(); },
  home(v) { if (v) UI.view.tab = v; homeAt = performance.now(); veil(showHome); },
  tab(v) { UI.view.tab = v; if (v === 'armory') game.meta.news = {}; UI.view.pop = ''; UI.drawHome(game); },
  node(v) {
    UI.view.node = v; UI.view.pop = '';
    if (game.buy(v)) { UI.view.pop = v; audio.play('buy', { v: 0.6 }); save(); makeCamp(); } else audio.play('no', { v: 0.4 });
    UI.drawHome(game); return true;
  },
  weapon(v) { const at = $('#home .scroll')?.scrollTop || 0; game.setWeapon(v); save(); makeCamp(); UI.drawHome(game); if ($('#home .scroll')) $('#home .scroll').scrollTop = at; },
  hero(v) { game.setHero(v); save(); makeCamp(); UI.drawHome(game); },
  look(v) { game.meta.looks[v] = 1 - (game.meta.looks[v] || 0); save(); look(); UI.drawHome(game); },
  buyhero(v) { if (game.buyHero(v)) { audio.play('boon', { v: 0.6 }); save(); makeCamp(); UI.drawHome(game); } return true; },
  camp(v) { game.setCamp(Number(v)); save(); makeCamp(); UI.drawHome(game); },
  choose(v) {
    if (!run?.offer) return true;
    const kind = run.offer.kind, ok = run.choose(v);
    if (!ok) { audio.play('no', { v: 0.4 }); return true; }
    events(); mouse.down = false;
    if (screen === 'run') syncOffer();
    if (kind === 'weapon' || kind === 'boon') save();
    return true;
  },
  pause() { if (menu) return; menu = 'pause'; paused = true; UI.modal(UI.pauseHtml(opt, screen === 'run', frameInfo())); },
  settings() { act.pause(); },
  unpause() { menu = ''; paused = false; if (screen === 'run' && run.offer) syncOffer(); else UI.modal(''); },
  helpok() { opt.help = true; saveOpt(); act.unpause(); UI.hint('Hold <kbd>left mouse</kbd> to attack, <kbd>Space</kbd> to dash'); setTimeout(() => UI.hint(''), 7000); },
  opt(v) { opt[v] = !opt[v]; saveOpt(); UI.modal(UI.pauseHtml(opt, screen === 'run', frameInfo())); },
  giveup() { UI.modal(UI.confirmHtml('Give up?', `You keep ${fmt(run.gold * run.kit.keep)} of your ${fmt(run.gold)} gold, as if you had fallen.`, 'giveupyes', 'Give up')); },
  giveupyes() { menu = ''; paused = false; UI.modal(''); run.finish('fell', true); events(); },
  wipe() { UI.modal(UI.confirmHtml('Start over?', 'This deletes your gold, upgrades, weapons and heroes. It cannot be undone.', 'wipeyes', 'Delete everything')); },
  async wipeyes() { await store.clear(); game = new Game(); save(); menu = ''; paused = false; showHome(); },
  back() { UI.modal(UI.pauseHtml(opt, screen === 'run', frameInfo())); },
};
addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-act]'); if (!b || b.disabled) return;
  if (!act[b.dataset.act](b.dataset.v)) audio.play('click', { v: 0.4 });
});
addEventListener('mouseover', (e) => {
  const b = e.target.closest?.('.node'); if (!b || UI.view.node === b.dataset.v) return;
  UI.view.node = b.dataset.v; $('#info').outerHTML = UI.nodeInfo(game, b.dataset.v);
});
addEventListener('input', (e) => { const k = e.target.dataset?.opt; if (k) { opt[k] = e.target.value / 100; saveOpt(); if (k === 'sfx') audio.play('coin', { v: 0.4 }); } });
addEventListener('resize', () => { scene?.resize(); });
document.addEventListener('visibilitychange', () => {
  audio.sleep(document.hidden);
  if (document.hidden) { mouse.down = false; keys.clear(); save(); if (screen === 'run' && !paused && run?.phase === 'play' && !TEST) act.pause(); }
});
addEventListener('pagehide', () => { if (game) save(); });   // a delve that is still going on is saved with it

// ------------------------------------------------------------ frames
// Rules advance by the real time of each frame, so motion is even on any screen. A delve draws every refresh
// (every second one above 170 Hz, or when even the simplest drawing takes most of a refresh); menus and the village draw
// about 30 times a second. `share` changes rarely and never flips back and forth.
let last = 0, tick = 0, refresh = 1 / 60, best = 1, share = 1, heavy = 0, slow = 0;
const gaps = [];
// The screen's own rhythm: the middle of the last gaps between refreshes, so one late frame does not count.
function learn(gap) {
  if (gap < 0.002 || gap > 0.2) return;
  gaps.push(gap); if (gaps.length < 40) return;
  gaps.sort((a, b) => a - b); refresh = gaps[20]; const late = gaps[34] > refresh * 1.5; gaps.length = 0;
  best = Math.min(best, refresh); const live = screen === 'run' && !paused; if (!live) return;
  // Too slow: painting takes over half of a refresh (Firefox paints inside our own frame), or the browser calls late or
  // less often than this screen can (`best` is the quickest rhythm seen, and no screen is below 50 Hz). First draw
  // fewer pixels. Only when that is used up draw every second refresh: halving the frame rate is what people notice.
  slow = late || stats.recent > refresh * 0.5 || refresh > Math.min(best * 1.5, 1 / 48) ? slow + 1 : 0;
  if (slow >= 2 && scene.simpler()) { slow = 0; heavy = 0; stats.recent = 0; }
  heavy = stats.recent > refresh * 0.8 ? heavy + 1 : stats.recent < refresh * 0.6 ? Math.max(0, heavy - 0.5) : heavy;
  share = refresh < 1 / 170 || (heavy >= 4 && refresh < 1 / 90) ? 2 : 1;
}
const stats = { frames: 0, draw: 0, worst: 0, recent: 0 };
// One line in the menu for when it feels slow: how often it draws, in how much detail, and with what.
let card = null;
function frameInfo() {
  if (card === null) { card = ''; try { const gl = document.createElement('canvas').getContext('webgl'), x = gl?.getExtension('WEBGL_debug_renderer_info'); card = gl ? String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : 'none'; gl?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* not allowed to ask */ } }
  const soft = /swiftshader|llvmpipe|software|basic render|^none$/i.test(card);
  return { hz: Math.round(1 / best), fps: Math.round(1 / refresh / share), detail: `${scene.Z} of ${scene.scale}`, card: card.replace(/^ANGLE \((.*)\)$/, '$1').slice(0, 70), soft };
}
function advance(dt, input) {
  dashWanted = Math.max(0, dashWanted - dt);
  if (scene.freeze > 0) { scene.freeze -= dt; return; }
  const n = Math.max(1, Math.ceil(dt * 60 - 0.2));
  for (let i = 0; i < n && run && run.phase === 'play'; i++) { run.step(input, dt / n); if (input.dash && run.p.dashT > 0) { dashWanted = 0; input.dash = false; } }
  if (run) { events(); if (run?.offer && !menu) { mouse.down = false; syncOffer(); } }
}
function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden || TEST) { last = now; return; }
  learn((now - (frame.prev || now)) / 1000); frame.prev = now;
  const live = screen === 'run' && !paused && run.phase === 'play';
  const every = live ? share : Math.max(1, Math.floor(1 / 29 / refresh));
  if (++tick % every) return;
  // Frames are shown on whole refreshes, whatever the timer says: its small noise must not move the hero unevenly.
  let dt = (now - last) / 1000; last = now;
  const whole = Math.max(1, Math.round(dt / refresh)) * refresh; if (Math.abs(whole - dt) < refresh * 0.3) dt = whole;
  dt = Math.min(0.05, dt);
  paint(dt, live);
}
function paint(dt, live) {
  const t0 = performance.now();
  if (live) advance(dt, window.__pw.drive?.(run, dt) || readInput());
  const r = run || (screen === 'home' ? camp : null) || paint.lastRun;
  if (!r) return;
  if (run) paint.lastRun = run;
  if (screen === 'home') { camp.time += dt; const w = scene.w; scene.offX = Math.max(0, w / 2 - 175 / scene.scale); camp.p.y = camp.map.start.y; scene.offY = 14; camp.p.face = 1; }
  scene.home = screen === 'home'; if (!scene.home) scene.offX = scene.offY = 0;
  scene.weaponId = r.p.weapon; scene.axeOut = r.shots.some((s) => s.kind === 'axe');
  const w = scene.toScreen(r.p.x, r.p.y);
  scene.update(r, live || screen !== 'run' ? dt : 0, screen === 'run' ? { x: (mouse.x - w.x) / scene.scale, y: (mouse.y - w.y) / scene.scale } : null);
  scene.draw(r);
  if (screen === 'run' && run) UI.drawHud(run);
  const ms = performance.now() - t0; stats.frames++; stats.draw += ms; stats.worst = Math.max(stats.worst, ms); stats.recent += (ms / 1000 - stats.recent) * 0.05;
}

// ------------------------------------------------------------ start
async function boot() {
  const saved = store.load();
  await Promise.all([loadSheet(), document.fonts.load('20px Jacquard'), document.fonts.load('20px Jersey'), document.fonts.load('17px Alegreya')]);
  UI.setSheetSize(sheet.img.width, sheet.img.height); UI.readPixels(sheet.img);
  try { Object.assign(opt, JSON.parse(localStorage.getItem(OPT_KEY) || '{}')); } catch { /* first visit */ }
  const data = await saved; game = new Game(data?.meta); game.resumeRun(data?.run);
  scene = new Scene($('#scene')); applyOpt();
  $('#torchIcon').outerHTML = UI.spr('torch', 2); $('#stirIcon').outerHTML = UI.spr('skull', 1.5); $('#coinIcon').outerHTML = UI.spr('coin', 3);
  const going = !!game.run; showHome(); if (going) resumeRun(); $('#boot').remove();
  setTimeout(() => audio.render(), 60);
  requestAnimationFrame(frame);
  document.body.dataset.ready = '1';
}
// For the browser smoke test: read everything, move the clock by hand.
window.__pw = {
  get game() { return game; }, get run() { return run; }, get scene() { return scene; }, get screen() { return screen; }, get menu() { return menu; }, audio, stats, opt,
  frame(dt = 1 / 60, input = null) { const live = screen === 'run' && !paused && run.phase === 'play'; if (live && input) { advance(dt, input); paint(0, false); if (screen === 'run') scene.update(run, dt, null); } else paint(dt, live); },
  fast(steps, input) { for (let i = 0; i < steps && run?.phase === 'play'; i++) run.step(input(run), 1 / 60); if (run) { events(); if (run?.offer && !menu) syncOffer(); } },
  home: () => UI.drawHome(game), start: (seed) => startRun(seed), act,
};
boot().catch((e) => { console.error(e); $('#boot').textContent = 'Deepwick could not start. Please reload the page.'; });
void WEAPONS; void RARITY; void biomeOf;
