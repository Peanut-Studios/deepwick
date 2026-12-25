// Rules, fairness and balance, without a browser. Run: node tests/playtest.mjs
import * as D from '../game/js/data.js';
import { ATLAS } from '../game/js/atlas.js';
import { makeRng } from '../game/js/rng.js';
import { makeFloor, tileAt, WALL, COLUMN } from '../game/js/gen.js';
import { Run } from '../game/js/run.js';
import { Game } from '../game/js/meta.js';
import { Bot, playRun } from '../game/js/bot.js';
import { playGame } from '../tools/balance.mjs';

let fails = 0, checks = 0;
const check = (ok, what) => { checks++; if (!ok) { fails++; console.log(`FAIL ${what}`); } };
const part = (name) => console.log(`-- ${name}`);
const DT = 1 / 60;
const kitOf = (o = {}) => ({ ...new Game().kit(), ...o });
// An open boss hall without its boss: a quiet place to test one thing.
function arena(kit = {}, floor = 6) {
  const run = new Run(kitOf({ torch: 9999, ...kit }), { seed: 4, floor });
  while (run.offer) run.choose(run.offer.picks[0]);
  const room = run.map.rooms.find((r) => r.type === 'boss'); room.state = 'fight'; run.fight = { room, waves: [['zombie']], t: 0 }; run.spawns.length = 0; run.nextWave = () => {};
  run.p.x = room.cx * 16 + 8; run.p.y = room.cy * 16 + 40; run.p.safe = 0; run.torch = run.torchMax = 9999;
  run.drain(); return run;
}

part('data');
for (const [id, w] of Object.entries(D.WEAPONS)) check(ATLAS[w.spr] && D.CLASSES[w.cls] && D.RARITY[w.rarity], `weapon ${id} has a sprite, a class and a rarity`);
for (const [id, f] of Object.entries(D.FOES)) check(ATLAS[`${f.spr}_idle`] || ATLAS[f.spr] || id === 'mimic', `foe ${id} has a sprite`);
for (const [id, h] of Object.entries(D.HEROES)) check(D.WEAPONS[h.start] && h.looks.every((l) => ATLAS[`${l}_idle`] && ATLAS[`${l}_run`]), `hero ${id} has looks and a weapon`);
for (const [id, b] of Object.entries(D.BOONS)) { check(ATLAS[b.icon], `boon ${id} has an icon`); for (let n = 1; n <= b.max; n++) check(b.text(n).length > 5 && !/undefined|NaN/.test(b.text(n)), `boon ${id} text at level ${n}`); }
for (const [id, f] of Object.entries(D.FUSIONS)) check(f.from.length === 2 && f.from.every((x) => D.BOONS[x]), `fusion ${id} is made of two boons`);
const cells = new Set();
for (const [id, n] of Object.entries(D.TREE)) { check(ATLAS[n.icon], `tree node ${id} has an icon`); check(!n.need || D.TREE[n.need], `tree node ${id} opens after a real node`); cells.add(n.pos.join()); check(D.nodeCost(id, 1) >= D.nodeCost(id, 0), `tree node ${id} never gets cheaper`); }
check(cells.size === D.TREE_IDS.length, 'no two tree nodes share a cell');

part('floors');
for (let floor = 1; floor <= D.LAST_FLOOR; floor++) for (let s = 1; s <= 25; s++) {
  const m = makeFloor(floor, makeRng(s * 101 + floor), { extraChest: 0.4 });
  const open = (x, y) => { const t = tileAt(m, x, y); return t !== WALL && t !== COLUMN; };
  const seen = new Set(), todo = [[Math.floor(m.start.x / 16), Math.floor(m.start.y / 16)]]; seen.add(todo[0].join());
  while (todo.length) { const [x, y] = todo.pop(); for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (open(a, b) && !seen.has(`${a},${b}`)) { seen.add(`${a},${b}`); todo.push([a, b]); } }
  const lost = m.rooms.filter((r) => { for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (open(x, y) && !seen.has(`${x},${y}`)) return true; return false; });
  check(!lost.length, `floor ${floor} seed ${s}: every tile can be reached`);
  check(m.props.filter((p) => p.kind === 'stairs').length === 1, `floor ${floor} seed ${s}: one staircase`);
  for (const p of m.props) if (['stairs', 'chest', 'angel', 'shop'].includes(p.kind)) check([[1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]].some(([a, b]) => seen.has(`${Math.floor(p.x / 16) + a},${Math.floor(p.y / 16) + b}`)), `floor ${floor} seed ${s}: the ${p.kind} can be reached`);
  if (!D.isBossFloor(floor)) check(m.props.some((p) => p.kind === 'angel') && m.props.some((p) => p.kind === 'chest'), `floor ${floor} seed ${s}: an angel and a chest`);
}

part('every weapon hits, every boon and fusion runs');
for (const id of D.WEAPON_IDS) {
  const run = arena({ weapon: id, armory: { [id]: 1 } });
  const f = run.addFoe('zombie', run.p.x + 20, run.p.y - 2, { hpMul: 50 }); f.stun = 99;
  for (let i = 0; i < 180; i++) { f.stun = 99; run.step({ mx: 0, my: 0, aim: Math.atan2(f.y - run.p.y, f.x - run.p.x), dist: 20, attack: true }, DT); }
  check(f.hp < f.max, `${id} damages a foe in front (${(f.max - f.hp).toFixed(0)} in 3 s)`);
}
for (const id of D.BOON_IDS) for (const other of [null, ...D.BOON_IDS.filter((x) => Object.values(D.FUSIONS).some((f) => f.from.includes(id) && f.from.includes(x) && x !== id))]) {
  const run = arena({ weapon: 'anime', armory: { anime: 1 } });
  run.boons[id] = D.BOONS[id].max; if (other) run.boons[other] = 1; run.refresh();
  for (let k = 0; k < 6; k++) run.addFoe('tinyzombie', run.p.x + 22 * Math.cos(k), run.p.y - 20 * Math.sin(k));
  let ok = true;
  for (let i = 0; i < 420; i++) { run.step({ mx: i % 90 < 20 ? 1 : 0, my: 0, aim: i / 9, attack: true, dash: i % 80 === 0 }, DT); if (!Number.isFinite(run.p.x + run.p.hp + run.gold) || run.foes.some((f) => !Number.isFinite(f.hp + f.x))) ok = false; }
  check(ok && run.kills > 0, `boon ${id}${other ? ` with ${other}` : ''} works (${run.kills} kills)`);
}

part('every attack is announced');
for (const [kind, d] of Object.entries(D.FOES)) {
  let worst = 9, hurts = 0;
  for (const side of [-1, 1]) {
    const run = arena({}, d.boss ? 21 : 6); run.p.max = run.p.hp = 1e6;
    run.addFoe(kind, run.p.x + side * (d.keep || 26), run.p.y - 10);
    let warned = 0;
    for (let i = 0; i < 60 * 30; i++) {
      // A warning: a shape on the floor, a bullet in the air, a marked spot.
      const live = run.foes.some((f) => f.tele || f.state === 'wind') || run.bullets.length || run.zones.length || run.spawns.length;
      // The attack itself (a charge, a lunge) keeps the warning it had; it never earns one.
      warned = live ? warned + DT : run.foes.some((f) => f.state === 'act') ? warned : Math.max(0, warned - DT * 4);
      const before = run.p.hp; run.step({ mx: 0, my: 0, aim: 0, attack: false }, DT);
      if (run.p.hp < before) { hurts++; worst = Math.min(worst, warned); }
      run.drain();
    }
  }
  if (kind === 'thief') { check(hurts === 0, 'the lamp thief only runs'); continue; }
  check(hurts > 0, `${kind} is a danger to somebody standing still`);
  check(worst >= 0.25, `${kind} warns at least a quarter second before it hurts (${worst.toFixed(2)} s)`);
}

part('torch, dark, falling, stairs');
{
  const run = new Run(kitOf(), { seed: 2 }); const t = run.torch; run.step({}, 0.5); check(run.torch < t, 'the torch burns down');
  run.torch = 0.2; const hp = run.p.hp; let ev = []; for (let i = 0; i < 60 * 5; i++) { run.step({}, DT); ev = ev.concat(run.drain()); }
  check(ev.some((e) => e.t === 'dark') && run.p.hp < hp, 'without light the Dark bites');
  for (let i = 0; i < 60 * 60 && run.phase === 'play'; i++) run.step({}, DT);
  check(run.result?.how === 'fell', 'somebody who does nothing falls');
  const b = new Run(kitOf({ revive: 1 }), { seed: 2 }); b.p.hp = 0; b.step({}, DT); check(b.phase === 'play' && b.p.hp > 0, 'the spare candle works once'); b.p.hp = 0; b.step({}, DT); check(b.phase === 'over', 'but only once');
  const c = new Run(kitOf(), { seed: 3 }); c.gold = 101; c.open({ kind: 'stairs' }); c.choose('leave'); check(c.result.kept === 101, 'climbing out keeps all the gold');
  const e = new Run(kitOf(), { seed: 3 }); e.gold = 101; e.finish('fell'); check(e.result.kept === 50, 'falling keeps half');
  const f = new Run(kitOf(), { seed: 3 }); f.open({ kind: 'stairs' }); f.choose('deeper'); check(f.floor === 2 && f.phase === 'play', 'one more floor goes down');
}

{ // Nobody reads the events for a long time: the end of the delve still comes through.
  const r = new Game().startRun(5); for (let i = 0; i < 900; i++) r.emit('hit', { x: 0, y: 0 }); r.finish('fell');
  check(r.drain().some((e) => e.t === 'over'), 'the end of a delve is never dropped');
}
part('leaving the page in the middle of a delve');
{
  const back = (r) => Run.resume(r.kit, JSON.parse(JSON.stringify(r.snapshot())));
  let fights = 0, calm = 0, same = true, fair = true, ends = 0;
  for (let s = 1; s <= 6; s++) {
    let run = new Run(kitOf({ startBoons: 2, hearts: 9 }), { seed: s, floor: s === 6 ? 3 : 1 }); const bot = new Bot({ seed: s, skill: 0.7 });
    for (let i = 0; i < 60 * 240 && run.phase !== 'over'; i++) {
      if (run.phase === 'play') run.step(bot.input(run, DT)); else { const c = bot.choice(run); if (!run.choose(c)) run.choose('close'); }
      run.drain();
      if (i % 400 !== 399 || run.phase === 'over') continue;
      const r = back(run), inFight = !!run.fight; if (inFight) fights++; else calm++;
      if (r.floor !== run.floor || JSON.stringify(r.boons) !== JSON.stringify(run.boons) || r.p.weapon !== run.p.weapon || r.map.tiles.join() !== run.map.tiles.join()) same = false;
      if (r.p.hp > run.p.hp || r.torch > run.torch + 1e-6 || r.gold > run.gold + run.coins.reduce((a, c) => a + c.value, 0) + 1e-6 || r.time < run.time) fair = false;
      run = r; bot.target = null;
    }
    if (run.floor > 1 || run.phase === 'over') ends++;
  }
  check(fights > 2 && calm > 2, `it was closed ${fights} times in a fight and ${calm} times outside one`);
  check(same, 'the delve comes back with its floor, boons and weapon'); check(fair, 'leaving never wins back hearts, light or gold'); check(ends === 6, 'and it can be played on');
  const g = new Game(); g.startRun(4).gold = 77; const h = new Game(JSON.parse(JSON.stringify(g.toJSON())).meta), r = h.resumeRun(g.toJSON().run); check(r?.gold === 77 && h.meta.stats.delves === 1, 'a save holds the delve');
  for (const bad of [null, {}, { floor: 2 }, 'x', { seed: 1, floor: 1, p: null, map: {} }]) check(new Game().resumeRun(bad) === null, 'a damaged delve is dropped');
}
part('what the test players tripped over');
{
  // Walking straight at a doorway a few pixels off slides into it.
  let stuck = 0, tried = 0;
  for (let s = 1; s <= 12; s++) for (const off of [-6, -4, 4, 6]) {
    const r = new Run(kitOf(), { seed: s }); r.torch = 1e6; const h = r.map.halls.find((q) => q.a === r.roomId || q.b === r.roomId), start = r.map.rooms[r.roomId], flat = h.w > h.h;
    const cx = (h.x + h.w / 2) * 16, cy = (h.y + h.h / 2) * 16, dir = flat ? Math.sign(cx - start.cx * 16) : Math.sign(cy - start.cy * 16);
    r.p.x = flat ? start.cx * 16 : cx + Math.sign(off) * (h.w * 8 - r.p.r) + off; r.p.y = flat ? cy + Math.sign(off) * (h.h * 8 - r.p.r) + off : start.cy * 16;
    if (r.solidAt(r.p.x, r.p.y)) continue; tried++;
    for (let i = 0; i < 150 && r.roomId === start.id && !(flat ? r.p.x * dir > (h.x + (dir > 0 ? 1 : h.w - 1)) * 16 * dir : r.p.y * dir > (h.y + (dir > 0 ? 1 : h.h - 1)) * 16 * dir); i++) r.step({ mx: flat ? dir : 0, my: flat ? 0 : dir, aim: 0 }, DT);
    if (!(flat ? r.p.x * dir > (h.x + (dir > 0 ? 1 : h.w - 1)) * 16 * dir : r.p.y * dir > (h.y + (dir > 0 ? 1 : h.h - 1)) * 16 * dir)) stuck++;
  }
  check(tried > 20 && !stuck, `nobody gets stuck on a door edge (${stuck} of ${tried})`);
  // The village sword catches the last archer.
  let worst = 0; for (let s = 1; s <= 6; s++) { const r = arena({}, 3); r.addFoe('skelet', r.p.x + 90, r.p.y); r.p.max = r.p.hp = 1e6; const b = new Bot({ seed: s, skill: 0.4 }); let t = 0; while (r.foes.length && t < 30) { r.step(b.input(r, DT), DT); r.drain(); t += DT; } worst = Math.max(worst, t); }
  check(worst < 8, `the last archer does not run from a sword for long (${worst.toFixed(1)} s at worst)`);
  const dps = (id) => { const w = D.WEAPONS[id], c = D.CLASSES[w.cls], [n, part] = D.volley(w); return c.dmg * c.rate * D.RARITY[w.rarity].mult * n * part; };
  check(dps('bow2') < dps('regular') * 1.6, `the first good bow is better than the sword, not another game (${(dps('bow2') / dps('regular')).toFixed(2)} times)`);
  const top = new Game(); top.meta.tree = Object.fromEntries(D.TREE_IDS.map((id) => [id, D.TREE[id].max])); const k = top.kit(); check(k.keep <= 0.7, `falling always costs something (${Math.round((1 - k.keep) * 100)}% at the very least)`);
  const f = new Run(kitOf(), { seed: 5 }); f.torch = 5; const add = f.stairsLight(); f.descend(); check(Math.abs(f.torch - 5 - add) < 1e-6 && add > 0, `the stairs tell the light they give (${add} s)`);
  const q = new Run(kitOf(), { seed: 5 }), lamp = q.map.props.find((o) => o.kind === 'sconce' && o.lit); q.torch = 0; q.p.x = lamp.x; q.p.y = lamp.y + 14; q.step({}, DT); const got = q.torch; q.torch = 0; q.step({}, DT); check(got > 4 && q.torch === 0, `a burning wall torch helps once when yours is out (${got.toFixed(1)} s, then ${q.torch.toFixed(1)})`);
}
part('saves');
for (const bad of [null, 5, 'x', {}, { gold: NaN, tree: { nope: 3, might: 999 }, armory: null, weapon: 'gone', hero: 'gone', camps: 7, camp: 12 }, { gold: -5, stats: null }]) {
  const g = new Game(bad); check(g.meta.gold >= 0 && g.level('might') <= 25 && g.meta.armory[g.meta.weapon] && g.meta.heroes[g.meta.hero] && g.meta.camps.includes(g.meta.camp), `a damaged save is repaired (${JSON.stringify(bad)?.slice(0, 40)})`); g.startRun(1);
}
{ const g = new Game(); g.meta.gold = 5000; new Bot({ seed: 1 }).shop(g); const h = new Game(JSON.parse(JSON.stringify(g.toJSON())).meta); check(JSON.stringify(h.meta) === JSON.stringify(g.meta), 'a save comes back the same'); }
{ const a = new Run(kitOf(), { seed: 9 }), b = new Run(kitOf(), { seed: 9 }); playRun(a, new Bot({ seed: 5, skill: 0.5 })); playRun(b, new Bot({ seed: 5, skill: 0.5 })); check(JSON.stringify(a.result) === JSON.stringify(b.result), 'the same seed and the same input give the same delve'); }

part('pace (bots play whole games)');
const games = [[1, 0.1], [2, 0.4], [3, 0.8]].map(([seed, skill]) => {
  const r = playGame(seed, skill, 200), first = r.runs[0], won = r.g.meta.won;
  console.log(`   skill ${skill}: ${won ? 'finished' : 'NOT finished'} in ${r.minutes.toFixed(0)} min and ${r.delves} delves, bosses at ${[3, 6, 9, 12, 15, 18, 21].map((f) => r.marks[f]?.toFixed(0) ?? '-').join(' / ')} min, first delve ${first.time.toFixed(0)} s`);
  check(won, `the bot with skill ${skill} reaches the ending`);
  check(r.minutes > 35 && r.minutes < 130, `in 35 to 130 minutes (${r.minutes.toFixed(0)})`);
  check(r.delves >= 7, `over at least 7 delves (${r.delves})`);
  check(first.time < 260, 'the first delve is short');
  return r;
});
check(games[0].minutes > games[2].minutes * 0.9, 'playing better is not slower');
{ // Upgrades matter: the same bot without a single one never gets past the second boss.
  let deep = 0; for (let s = 1; s <= 8; s++) { const run = new Run(kitOf(), { seed: s }); playRun(run, new Bot({ seed: s, skill: 0.8 })); deep = Math.max(deep, run.floor); }
  console.log(`   without upgrades the best of 8 delves reaches floor ${deep}`); check(deep < 11, 'nobody rushes the game without upgrades');
}
console.log(`${checks - fails} of ${checks} checks passed`);
if (fails) { console.log('PLAYTEST FAIL'); process.exit(1); }
console.log('PLAYTEST PASS');
