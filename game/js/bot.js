// The playtest bot. It plays through the same input the page uses: a direction, an aim, attack, dash,
// and picks from the same menus. skill 0..1 sets how often it looks up and how well it dodges.
import { CLASSES, WEAPONS, RARITY, FUSIONS, TREE, TREE_IDS, HEROES, BRAZIER, LAST_FLOOR, isBossFloor } from './data.js';
import { makeRng } from './rng.js';
import { beamHits } from './foes.js';

const TAU = Math.PI * 2;
// What a class is worth beyond its damage: range and hitting several at once.
const CROWD = { bow: 1.15, axe: 1.35, staff: 1.4, disc: 1.5, flask: 1.35 };
const DIRS = Array.from({ length: 12 }, (_, i) => [Math.cos((i * TAU) / 12), Math.sin((i * TAU) / 12)]).concat([[0, 0]]);

export class Bot {
  constructor({ seed = 1, skill = 0.7 } = {}) {
    this.rng = makeRng(seed * 31 + 7); this.skill = skill;
    this.think = 0; this.out = { mx: 0, my: 0, aim: 0, attack: false, dash: false };
  }

  // One step of input for a run in the 'play' phase.
  input(run, dt) {
    this.think -= dt;
    this.out.dash = false;
    if (this.think <= 0) { this.think = 0.09 + (1 - this.skill) * 0.2 * this.rng.next(); this.plan(run); }
    const p = run.p, foe = this.target;
    if (foe && !foe.dead) { this.out.aim = Math.atan2(foe.y - p.y, foe.x - p.x); this.out.dist = Math.hypot(foe.y - p.y, foe.x - p.x); }
    return this.out;
  }

  plan(run) {
    const p = run.p, o = this.out, cls = CLASSES[WEAPONS[p.weapon].cls], S = run.S;
    const reach = (cls.range ? Math.min(cls.range * S.reach, 150) : cls.reach * S.reach + (cls.area ? cls.area * S.reach * 0.7 : 0));
    let foe = null, bd = 1e9;
    for (const f of run.foes) {
      if (f.hidden) continue;
      let d = Math.hypot(f.x - p.x, f.y - p.y) - f.r;
      if (f.kind === 'shaman' || f.kind === 'necro') d -= 40;
      if (f.shield > 0) d += 30;
      if (f.kind === 'thief') d -= 40;
      if (f.kind === 'mirage') d += 25;
      if (d < bd && (!cls.range || run.clear(p.x, p.y, f.x, f.y) || run.foes.length === 1)) { bd = d; foe = f; }
    }
    this.target = foe;
    if (!run.fight && !run.foes.length) { o.attack = false; this.explore(run); return; }
    const d = foe ? Math.hypot(foe.x - p.x, foe.y - p.y) - foe.r : 999;
    o.attack = !!foe && d < reach + 4;
    const want = cls.range ? Math.min(100, reach * 0.8) : Math.max(8, reach - 6);
    // Look ahead in twelve directions and take the least painful one.
    let best = null, bs = -1e9, here = 0;
    for (const [dx, dy] of DIRS) {
      const v = S.speed * (o.attack ? cls.move : 1);
      let score = 0;
      const free = !(dx || dy) || !run.solidAt(p.x + dx * 14, p.y + dy * 14);
      if (!free) score -= 6;
      if (this.rng.next() < 0.15 + this.skill * 0.85) score -= this.danger(run, dx * v, dy * v);
      if (!dx && !dy) here = score;
      if (foe) { const nd = Math.hypot(foe.x - p.x - dx * 24, foe.y - p.y - dy * 24) - foe.r; score -= Math.abs(nd - want) * (foe.state === 'tired' ? 0.09 : 0.045); }
      const room = run.fight?.room;
      if (room) { const cx = room.cx * 16, cy = room.cy * 16; score -= Math.hypot(p.x + dx * 20 - cx, p.y + dy * 20 - cy) * 0.006; }
      score += this.rng.next() * 0.3;
      if (score > bs) { bs = score; best = [dx, dy]; }
    }
    o.mx = best[0]; o.my = best[1];
    if (here < -5 && p.dashes > 0 && p.safe <= 0 && this.rng.next() < this.skill && (best[0] || best[1])) o.dash = true;
  }
  danger(run, vx, vy) {
    const p = run.p; let s = 0;
    for (const t of [0.12, 0.28, 0.5]) {
      const x = p.x + vx * t, y = p.y + vy * t;
      for (const b of run.bullets) { const bx = b.x + Math.cos(b.a) * b.v * t, by = b.y + Math.sin(b.a) * b.v * t; const d = Math.hypot(bx - x, by - y); if (d < 13) s += (13 - d) * 0.55; }
    }
    const x = p.x + vx * 0.4, y = p.y + vy * 0.4;
    for (const z of run.zones) {
      if (z.mine) continue;
      if (z.dry) { if (!run.isDry(z, x, y + 3)) s += 5 + 0.12 * Math.min(...z.dry.map(([a, b]) => Math.hypot(a * 16 + 8 - x, b * 16 + 8 - y))); continue; }
      const d = Math.hypot(z.x - x, z.y - y);
      if (z.kind === 'puddle') { if (d < z.r) s += 4; } else if (d < z.r + 8) s += (z.t < 0.6 ? 9 : 4) * (1.2 - d / (z.r + 12));
    }
    for (const f of run.foes) {
      if (f.hidden) continue;
      const d = Math.hypot(f.x - x, f.y - y);
      if (d < f.r + 9) s += 2;
      const T = f.tele;
      const B = f.beam || (T?.k === 'beams' ? T : null);
      if (B) for (const k of [0, 0.12, 0.26]) if (beamHits(f, { x, y }, { ...B, a: B.a + B.s * k }, 7)) s += 5;
      if (T) {
        const late = f.windT - f.t < 0.35 ? 2 : 1;
        if (T.k === 'circle' && d < T.r + 8) s += 6 * late * (1.3 - d / (T.r + 12));
        if (T.k === 'cone' && d < T.r + 8) s += 5 * late;
        if (T.k === 'line') { const c = Math.cos(T.a), n = Math.sin(T.a), al = (x - f.x) * c + (y - f.y) * n, sd = Math.abs(-(x - f.x) * n + (y - f.y) * c); if (al > -8 && al < T.len + 14 && sd < T.w / 2 + 9) s += 6 * late * (1.2 - sd / (T.w / 2 + 12)); }
      }
      if (f.state === 'act' && d < f.r + 20) s += 6;
    }
    return s;
  }

  // Outside fights: walk to the next interesting place.
  explore(run) {
    const p = run.p, o = this.out, m = run.map;
    const goal = this.goal(run);
    if (!goal) { o.mx = o.my = 0; return; }
    const next = this.path(run, goal);
    const tx = next ? next[0] : goal.x, ty = next ? next[1] : goal.y;
    const a = Math.atan2(ty - p.y, tx - p.x);
    o.mx = Math.cos(a); o.my = Math.sin(a); o.aim = a;
    void m;
  }
  goal(run) {
    const m = run.map, low = run.torch < 12 && run.torch / run.torchMax < 0.5;
    const props = m.props;
    const stairs = props.find((q) => q.kind === 'stairs');
    const lit = (q) => q.kind === 'sconce' && q.fuel && !q.lit && run.discovered.has(q.room);
    if (run.torch < run.torchMax - 8) { const s = props.find(lit); if (s) return { x: s.x, y: s.y + 14 }; }
    const here = m.rooms[run.roomId];
    // Treats first in the room we are in, then unexplored rooms, nearest first, then the stairs.
    const treat = props.find((q) => ((q.kind === 'chest' || q.kind === 'angel') && !q.used && run.discovered.has(q.room)) || (q.kind === 'shop' && !q.wait && !q.visited && run.discovered.has(q.room)));
    if (treat) { if (treat.kind === 'shop' && Math.hypot(treat.x - run.p.x, treat.y - run.p.y) < 20) treat.visited = true; return { x: treat.x, y: treat.y + 6 }; }
    const br = props.find((q) => q.kind === 'brazier' && !q.used && !q.wait && run.discovered.has(q.room));
    if (br && run.torch < run.torchMax * (run.p.hp >= 5 ? 0.55 : 0.3) && run.p.hp >= 3) return { x: br.x, y: br.y + 6 };
    if (stairs.open && low) return stairs;
    const todo = m.rooms.filter((r) => r.state === 'new').sort((a, b) => (a.type === 'stairs') - (b.type === 'stairs') || Math.abs(a.cx - here.cx) + Math.abs(a.cy - here.cy) * 1.4 - Math.abs(b.cx - here.cx) - Math.abs(b.cy - here.cy) * 1.4);
    if (low && todo.some((r) => r.type === 'stairs')) { const r = todo.find((q) => q.type === 'stairs'); return { x: r.cx * 16, y: r.cy * 16 }; }
    if (todo.length) return { x: todo[0].cx * 16, y: todo[0].cy * 16 };
    if (stairs.open) { stairs.wait = false; return stairs; }
    return null;
  }
  path(run, goal) {
    const m = run.map, W = m.w, sx = Math.floor(run.p.x / 16), sy = Math.floor(run.p.y / 16), gx = Math.floor(goal.x / 16), gy = Math.floor(goal.y / 16);
    if (sx === gx && sy === gy) return null;
    const from = new Int32Array(W * m.h).fill(-1), q = [gy * W + gx]; from[q[0]] = q[0];
    for (let i = 0; i < q.length; i++) {
      const c = q[i], x = c % W, y = (c - x) / W;
      if (x === sx && y === sy) { const n = from[c]; return [(n % W) * 16 + 8, Math.floor(n / W) * 16 + 8]; }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = (y + dy) * W + x + dx; if (from[n] < 0 && !run.solidTile(x + dx, y + dy)) { from[n] = c; q.push(n); } }
    }
    return null;
  }

  // Menus. Returns the value for run.choose().
  choice(run) {
    const o = run.offer, p = run.p;
    if (o.kind === 'boon') {
      const good = { heavy: 6, quick: 5.5, heart: p.hp < 5 ? 7 : 5, keen: 5, corpse: 4.5, ember: 4.5, storm: 4.5, venom: 4, ward: 5, echo: 4.5, friend: 4, finish: 3.5, long: 4, sip: 3.8, bright: 4, frost: 4, greed: 3, tinder: 3, swift: 2.5, second: 2.5, thorns: 2, dashcut: 2, decoy: 2.5, gloom: 1 };
      const val = (id) => good[id] + Object.values(FUSIONS).some((f) => f.from.includes(id) && f.from.some((x) => x !== id && run.boon(x))) * 1.5 + this.rng.next();
      return o.picks.slice().sort((a, b) => val(b) - val(a))[0];
    }
    if (o.kind === 'weapon') {
      const val = (id) => { const w = WEAPONS[id], c = CLASSES[w.cls]; return c.dmg * c.rate * RARITY[w.rarity].mult * (1 + 0.08 * Math.min(10, (run.kit.armory[id] || 1) - 1)) * (w.trait ? 1.15 : 1) * (CROWD[w.cls] || 1); };
      return val(o.id) > val(p.weapon) ? 'take' : 'keep';
    }
    if (o.kind === 'shop') {
      const can = (id) => o.shop.stock.some((s) => s.id === id && !s.sold && s.cost <= run.gold);
      if (p.hp <= 3 && can('heal')) return 'heal';
      if (run.torch < run.torchMax * 0.4 && can('oil')) return 'oil';
      if (can('boon') && run.gold > 3 * o.shop.stock[2].cost) return 'boon';
      return 'close';
    }
    if (o.kind === 'brazier') return p.hp >= 5 && run.torch > 8 ? 'fight' : p.hp > BRAZIER.blood + 1 ? 'blood' : 'close';
    if (o.kind === 'stairs') {
      if (run.p.hp <= 2 && run.gold > 0) return 'leave';
      if (run.torch < 8) return 'leave';
      if (run.floor >= LAST_FLOOR) return 'leave';
      if (isBossFloor(run.floor + 1) && run.p.hp < 4) return 'leave';
      return 'deeper';
    }
    return 'close';
  }

  // Between delves: spends gold on the cheapest useful thing.
  shop(game) {
    const buys = [], m = game.meta;
    const want = { might: 0.55, wick: 0.8, heart: 0.8, gold: 0.75, haste: 0.8, crit: 0.8, critdmg: 0.8, boss: 0.9, element: 1.6, mend: 0.9, gift: 0.7, revive: 0.7, dash2: 1.6, choice: 1.4, forge: 0.6, kick: 1, trophy: 1, climb: 1.2, shirt: 0.8, feast: 0.9, hush: 0.9, elbows: 1.8, buddy: 1.2 };
    for (let guard = 0; guard < 200; guard++) {
      const open = TREE_IDS.filter((id) => game.open(id) && !game.maxed(id)).sort((a, b) => game.cost(a) * (want[a] || 1.3) - game.cost(b) * (want[b] || 1.3));
      if (!open.length || !game.canBuy(open[0])) break;
      game.buy(open[0]); buys.push(open[0]);
    }
    const val = (id) => { const w = WEAPONS[id], c = CLASSES[w.cls]; return c.dmg * c.rate * RARITY[w.rarity].mult * (1 + 0.08 * Math.min(10, m.armory[id] - 1)) * (w.trait ? 1.15 : 1) * (CROWD[w.cls] || 1); };
    game.setWeapon(Object.keys(m.armory).sort((a, b) => val(b) - val(a))[0]);
    return buys;
  }
}
// Plays one delve to its end. Returns seconds used.
export function playRun(run, bot, max = 1800) {
  let t = 0;
  while (run.phase !== 'over' && t < max) {
    if (run.phase === 'play') { run.step(bot.input(run, 1 / 60)); t += 1 / 60; } else { const c = bot.choice(run); if (!run.choose(c)) run.choose('close'); }
    run.drain();
  }
  return t;
}
void TREE; void HEROES;
