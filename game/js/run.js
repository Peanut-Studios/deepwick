// One delve: the hero, the floor, combat, torch, loot and choices. Pure rules, fixed steps, no DOM.
// Drive it with step(input, dt) and choose(value); read the public fields to draw it.
import {
  TILE, BASE, BIOMES, FOES, WEAPONS, WEAPON_IDS, CLASSES, RARITY, BOONS, BOON_IDS, FUSIONS, SHOP,
  biomeOf, isBossFloor, bossesOf, hasThief, moodOf, MYTHICS, HP_GROWTH, GOLD_GROWTH, LAST_FLOOR, AREA, STIR, STIR_HP, MOODS, BRAZIER, LIGHT, volley, SHOP_GREED, CROWD,
} from './data.js';
import { makeRng } from './rng.js';
import { makeFloor, tileAt, WALL, COLUMN, SPIKES } from './gen.js';
import { stepFoe, foeDies } from './foes.js';

export const STEP = 1 / 60;
const KEEP = new Set(['over', 'bossdown', 'floor', 'offer', 'boss']);
const TAU = Math.PI * 2;
// The fields of a delve that go into a save as they are.
const KEPT = ['seed', 'floor', 'startFloor', 'time', 'gold', 'kills', 'found', 'seen', 'boons', 'rerolls', 'revives', 'torch', 'darkT', 'darkHits', 'mood', 'nextId', 'hitCount', 'swingCount', 'sipCount', 'leechCount', 'stats', 'shirt', 'thiefRoom', 'p', 'startTotal', 'roomId'];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const NO_INPUT = { mx: 0, my: 0, aim: 0, attack: false, dash: false };

export class Run {
  // kit: numbers from the upgrade tree (see meta.js), hero, weapon, armory (copies per weapon)
  constructor(kit, { seed = 1, floor = 1 } = {}) {
    this.kit = kit;
    this.seed = seed;
    this.rng = makeRng(seed * 7919 + 13);
    this.floor = floor;
    this.startFloor = floor;
    this.phase = 'play'; // play | boon | weapon | shop | stairs | over
    this.offer = null;
    this.queue = [];     // offers waiting for their turn
    this.events = [];
    this.time = 0;
    this.gold = 0;
    this.kills = 0;
    this.found = [];     // weapon ids found this delve
    this.seen = {};      // foe kind -> kills
    this.boons = kit.buddy ? { friend: 1 } : {};
    this.fusions = {};
    this.rerolls = kit.rerolls;
    this.revives = kit.revive;
    this.torchMax = kit.torch;
    this.torch = this.torchMax;
    this.darkT = kit.darkBite;
    this.darkHits = 0;
    this.mood = 0;
    this.nextId = 1;
    this.hitCount = 0; this.swingCount = 0; this.sipCount = 0; this.leechCount = 0;
    this.result = null;
    this.stats = { dealt: 0, taken: 0, dashes: 0, bosses: 0, rooms: 0 };
    this.p = {
      x: 0, y: 0, r: 5, vx: 0, vy: 0, face: 1, aim: 0, hp: kit.hearts * 2, max: kit.hearts * 2, weapon: kit.weapon,
      cd: 0, swing: 0, swingDir: 1, dashT: 0, dashA: 0, dashes: 1, dashCd: 0, aimD: 90, safe: 0, moving: false, ward: 0, wardT: 0, afterDash: 0, slow: 0,
    };
    this.refresh();
    this.p.dashes = this.S.dashes;
    this.enterFloor();
    this.startTotal = kit.startBoons;
    for (let i = 0; i < kit.startBoons; i++) this.queue.push({ kind: 'boon', why: 'start' });
    this.nextOffer();
  }

  // Sparks and sounds may be dropped when nobody listens for a while, what changes the game never.
  emit(t, o) { if (this.events.length < 400 || KEEP.has(t)) this.events.push({ t, ...o }); }
  get biome() { return biomeOf(this.floor); }
  // How awake the bosses are: one step per STIR seconds in the dungeon.
  get stir() { return (this.time / STIR) * this.kit.hush; }
  get rank() { return Math.floor(this.stir); }
  boon(id) { return this.boons[id] || 0; }
  get weapon() { return WEAPONS[this.p.weapon]; }
  get cls() { return CLASSES[this.weapon.cls]; }

  // ------------------------------------------------------------ leaving the page in the middle of a delve
  // What it takes to go on later. During a fight that is the moment before the doors shut, but with the hearts and the
  // light of now, so leaving never wins anything back.
  snapshot() {
    if (this.phase === 'over') return null;
    const s = this.fight ? JSON.parse(this.before) : this.pack();
    if (this.fight) { s.p.hp = Math.max(1, Math.min(s.p.hp, this.p.hp)); s.torch = Math.min(s.torch, this.torch); s.time = this.time; s.revives = this.revives; s.shirt = this.shirt; }
    return s;
  }
  pack() {
    const s = {}, m = this.map;
    for (const k of KEPT) s[k] = this[k];
    // Coins on the floor are yours already, they were only on their way.
    s.gold += this.coins.reduce((a, c) => a + c.value, 0);
    s.map = { ...m, tiles: Array.from(m.tiles), room: Array.from(m.room) };
    s.discovered = [...this.discovered];
    s.offers = [this.offer, ...this.queue].filter((o) => o && (o.kind === 'boon' || o.kind === 'weapon'));
    return s;
  }
  static resume(kit, snap) {
    const s = JSON.parse(JSON.stringify(snap)), r = new Run({ ...kit, startBoons: 0 }, { seed: s.seed, floor: s.floor });
    for (const k of KEPT) if (s[k] !== undefined) r[k] = k === 'p' ? { ...r.p, ...s.p } : s[k];
    r.rng = makeRng(s.seed * 31 + Math.floor(s.time * 60) + s.floor);
    r.map = { ...s.map, tiles: Uint8Array.from(s.map.tiles), room: Int8Array.from(s.map.room) };
    for (const pr of r.map.props) pr.wait = false;
    r.discovered = new Set(s.discovered); r.thiefTold = true;
    r.p.safe = 1.5; r.p.cd = r.p.dashT = r.p.swing = 0;
    r.events = []; r.offer = null; r.phase = 'play';
    r.refresh(); r.trackRoom();
    if (r.phase === 'play') { r.queue = (s.offers || []).filter((o) => o.picks || o.kind === 'weapon').map((o) => ({ ...o, back: true })); r.nextOffer(); }
    return r;
  }

  // Everything the hero's numbers depend on, worked out again after each change.
  refresh() {
    const k = this.kit, b = (id) => this.boons[id] || 0, w = this.weapon, c = this.cls, tr = w.trait;
    for (const [id, f] of Object.entries(FUSIONS)) {
      const on = f.from.every((x) => b(x));
      if (on && !this.fusions[id]) this.emit('fusion', { id });
      this.fusions[id] = on;
    }
    const copies = Math.min(10, Math.max(0, (k.armory[this.p.weapon] || 1) - 1));
    const el = k.element + 1, icy = tr === 'ice' || tr === 'halo';
    const reach = (1 + k.reach) * (1 + 0.2 * b('long')) * (tr === 'big' ? 1.3 : 1);
    this.S = {
      base: c.dmg * RARITY[w.rarity].mult * (1 + 0.08 * copies) * k.might * (1 + 0.25 * b('heavy')),
      rate: c.rate * (1 + k.haste + 0.18 * b('quick')),
      reach,
      crit: k.crit + c.crit + 0.12 * b('keen'),
      critDmg: k.critDmg,
      speed: k.speed * (1 + 0.12 * b('swift')),
      dashes: 1 + k.dash + b('second'),
      dashCd: k.dashCd,
      el,
      burn: (0.4 * b('ember') + (tr === 'fire' || tr === 'dawn' ? 0.6 : 0)) * el,
      venom: (0.3 * b('venom') + (tr === 'venom' ? 0.35 : 0)) * el,
      chill: b('frost') || icy ? (b('frost') + (icy ? 1 : 0) >= 2 ? 3 : 4) : 0,
      deepFrost: b('frost') >= 2 || (b('frost') && icy),
      storm: b('storm') + (tr === 'storm' ? 2 : tr === 'toomuch' ? 4 : 0),
      gold: k.gold * (1 + 0.4 * b('greed')) * (tr === 'gold' ? 1.5 : 1),
      killTorch: k.killTorch + 0.5 * b('tinder') + (tr === 'wick' ? 0.4 : tr === 'dawn' ? 0.5 : 0),
      dashcut: 1.2 * b('dashcut') + k.dashcut,
    };
  }
  // Damage of a plain hit right now (percentages in boon texts mean this).
  power() {
    const day = this.fusions.daynight, full = this.torch / this.torchMax;
    let m = 1;
    if (day || full > 0.5) m += 0.35 * this.boon('bright');
    if (day || full < 1 / 3) m += 0.6 * this.boon('gloom');
    if (this.weapon.trait === 'sun' && (day || full > 0.5)) m += 0.7;
    return this.S.base * m;
  }
  hpScale(floor = this.floor) { return HP_GROWTH ** (floor - 1); }
  goldScale(floor = this.floor) { return GOLD_GROWTH ** (floor - 1); }

  // ------------------------------------------------------------ floors
  enterFloor() {
    this.map = makeFloor(this.floor, this.rng, { extraChest: this.kit.chests });
    this.foes = []; this.shots = []; this.bullets = []; this.zones = []; this.coins = []; this.timers = []; this.spawns = [];
    this.gates = new Set();
    this.discovered = new Set();
    this.roomId = -1; this.fight = null; this.boss = null; this.bossMax = 0;
    const p = this.p;
    p.x = this.map.start.x; p.y = this.map.start.y; p.vx = p.vy = 0; p.safe = Math.max(p.safe, 0.6);
    this.shirt = this.kit.shirt;
    const hide = hasThief(this.floor) ? this.map.rooms.filter((r) => r.type === 'fight') : [];
    this.thiefRoom = hide.length ? this.rng.pick(hide).id : -1;
    this.emit('floor', { floor: this.floor });
    this.trackRoom();
  }
  // What the next floor adds to the torch right now.
  stairsLight() { return Math.min(this.kit.stairs, this.torchMax - this.torch); }
  descend() {
    this.floor++;
    this.addTorch(this.stairsLight());
    if (this.kit.mend) this.heal(this.kit.mend);
    this.enterFloor();
  }

  tile(x, y) { return tileAt(this.map, Math.floor(x / TILE), Math.floor(y / TILE)); }
  solidTile(tx, ty) {
    const t = tileAt(this.map, tx, ty);
    return t === WALL || t === COLUMN || this.gates.has(ty * this.map.w + tx);
  }
  solidAt(x, y) { return this.solidTile(Math.floor(x / TILE), Math.floor(y / TILE)); }
  // Moves a body against walls, one axis at a time. Returns true if something stopped it.
  move(e, dx, dy) {
    const r = e.r > 8 ? 8 : e.r, top = 3; // the feet are a little lower than the middle
    let hit = false;
    if (dx) {
      const nx = e.x + dx, ex = nx + Math.sign(dx) * r;
      if (this.solidAt(ex, e.y - top) || this.solidAt(ex, e.y + r - 1)) hit = true; else e.x = nx;
    }
    if (dy) {
      const ny = e.y + dy, ey = dy > 0 ? ny + r - 1 : ny - top;
      if (this.solidAt(e.x - r + 1, ey) || this.solidAt(e.x + r - 1, ey)) hit = true; else e.y = ny;
    }
    return hit;
  }
  // The hero slips around a corner: walking straight at a doorway a few pixels off slides into it instead of stopping.
  slip(p, mx, my, step) {
    const side = Math.abs(mx) > Math.abs(my) * 2 ? 'y' : Math.abs(my) > Math.abs(mx) * 2 ? 'x' : '';
    if (!side) return;
    const dx = side === 'y' ? Math.sign(mx) * 3 : 0, dy = side === 'x' ? Math.sign(my) * 3 : 0;
    for (let off = 1; off <= 7; off++) for (const s of [-1, 1]) {
      const at = { x: p.x, y: p.y, r: p.r }; at[side] += off * s;
      if (this.move(at, dx, dy)) continue;
      this.move(p, side === 'x' ? s * Math.min(off, step) : 0, side === 'y' ? s * Math.min(off, step) : 0);
      return;
    }
  }
  // True when nothing solid lies between two points.
  clear(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 6);
    for (let i = 1; i < n; i++) if (this.solidAt(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n)) return false;
    return true;
  }

  trackRoom() {
    const p = this.p, m = this.map;
    const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
    const id = m.room[ty * m.w + tx];
    // In a corridor you can see both of its ends.
    if (id < 0) { for (const h of m.halls) if (tx >= h.x && ty >= h.y && tx < h.x + h.w && ty < h.y + h.h) { this.discovered.add(h.a); this.discovered.add(h.b); } return; }
    const room = m.rooms[id];
    if (id !== this.roomId) {
      this.roomId = id;
      this.discovered.add(id);
      this.emit('room', { id });
    }
    if (room.state !== 'new') return;
    // Well inside, not on the doorstep: then the doors shut.
    const inside = p.x > room.x * 16 + 12 && p.x < (room.x + room.w) * 16 - 12 && p.y > room.y * 16 + 10 && p.y < (room.y + room.h) * 16 - 8;
    if (!inside) return;
    if (room.type === 'fight' || room.type === 'stairs' || room.type === 'boss') this.startFight(room);
    else room.state = 'done';
  }

  // ------------------------------------------------------------ fights
  startFight(room) {
    this.before = JSON.stringify(this.pack());
    room.state = 'fight';
    for (const [x, y] of room.gates) this.gates.add(y * this.map.w + x);
    this.fight = { room, waves: [], t: 0 };
    this.emit('gates', { room: room.id, shut: true });
    if (room.type === 'boss') {
      const id = this.rng.pick(bossesOf(this.biome)), x = room.cx * 16 + 8, y = (room.y + 4) * 16;
      if (FOES[id].spr2) for (const s of [-1, 1]) this.spawnFoe(id, x + s * 54, y, { delay: 1.3, hpMul: 0.5, alt: s > 0 });
      else this.spawnFoe(id, x, y, { delay: 1.3 });
      this.bossId = id;
      this.emit('boss', { id, mood: this.mood });
      return;
    }
    const f = this.floor;
    let budget = (5 + 0.96 * Math.min(f, 28)) * (room.type === 'stairs' ? 1.25 : 0.9 + 0.2 * this.rng.next());
    if (f === 1) budget = room.type === 'stairs' ? 7 : 5;
    budget *= CROWD[this.biome];
    this.fight.waves = this.makeWaves(budget);
    if (f > 2 && this.rng.next() < 0.14 + 0.01 * Math.min(f, 24)) this.fight.elite = true;
    if (room.id === this.thiefRoom) { const at = this.freeSpot(room, 90); this.spawnFoe('thief', at.x, at.y, { delay: 0.7 }); }
    this.nextWave();
  }
  // The great brazier: a harder fight than any other room of the floor, and a full torch for it.
  startTrial(pr) {
    const room = this.map.rooms[pr.room], f = this.floor;
    this.before = JSON.stringify(this.pack());
    room.state = 'fight';
    for (const [x, y] of room.gates) this.gates.add(y * this.map.w + x);
    const waves = this.makeWaves((f === 1 ? 6 : 5 + 0.96 * Math.min(f, 28)) * BRAZIER.budget);
    this.fight = { room, waves, t: 0, trial: pr, elite: f > 1, all: waves.reduce((s, w) => s + w.length, 0) };
    pr.used = true; pr.fill = 0.08;
    this.emit('gates', { room: room.id, shut: true });
    this.emit('trial', { x: pr.x, y: pr.y });
    this.nextWave();
  }
  // Spends a budget on the monsters of this area, split into waves.
  makeWaves(budget) {
    const f = this.floor, kinds = [], waves = [];
    const pool = Object.entries(BIOMES[this.biome].foes);
    const firstFloor = (f - 1) % AREA === 0;
    while (budget > 1.5 && kinds.length < 14) {
      const allowed = pool.filter(([k]) => FOES[k].gold <= budget + 1 && !(firstFloor && FOES[k].gold > 4)
        && kinds.filter((x) => x === k).length < (k === 'necro' || k === 'shaman' || k === 'icezombie' ? 1 + (f > 16) : k === 'sump' || k === 'wogol' ? 2 : 5));
      if (!allowed.length) break;
      let r = this.rng.next() * allowed.reduce((s, [, w]) => s + w, 0);
      const k = (allowed.find(([, w]) => (r -= w) < 0) || allowed[0])[0];
      kinds.push(k);
      budget -= FOES[k].gold;
    }
    const size = kinds.length > 5 ? Math.ceil(kinds.length / (kinds.length > 9 ? 3 : 2)) : kinds.length;
    while (kinds.length) waves.push(kinds.splice(0, size));
    return waves;
  }
  nextWave() {
    const wave = this.fight.waves.shift();
    if (!wave) return;
    const room = this.fight.room;
    wave.forEach((k, i) => {
      const at = this.freeSpot(room, 64);
      this.spawnFoe(k, at.x, at.y, { delay: 0.75 + i * 0.07, elite: this.fight.elite && i === 0 && !this.fight.waves.length });
    });
  }
  freeSpot(room, away = 50) {
    const p = this.p;
    let best = null, bd = -1;
    for (let i = 0; i < 24; i++) {
      const x = (room.x + this.rng.int(1, room.w - 2)) * 16 + 8, y = (room.y + this.rng.int(1, room.h - 2)) * 16 + 8;
      if (this.solidAt(x, y) || this.solidAt(x - 6, y) || this.solidAt(x + 6, y)) continue;
      const d = Math.hypot(x - p.x, y - p.y);
      if (d >= away) return { x, y };
      if (d > bd) { bd = d; best = { x, y }; }
    }
    return best || { x: room.cx * 16, y: room.cy * 16 };
  }
  spawnFoe(kind, x, y, { delay = 0.6, elite = false, hpMul = 1, quiet = false, alt = false } = {}) {
    this.spawns.push({ kind, x, y, t: delay, t0: delay, elite, hpMul, alt, r: FOES[kind].r });
    if (!quiet) this.emit('spawn', { x, y, boss: !!FOES[kind].boss });
  }
  addFoe(kind, x, y, { elite = false, hpMul = 1, alt = false } = {}) {
    const d = FOES[kind];
    const hp = d.hp * hpMul * this.hpScale() * (elite ? 3.2 : 1) * (d.boss ? 1 + STIR_HP * this.rank : 1);
    const foe = {
      id: this.nextId++, kind, d, x, y, vx: 0, vy: 0, r: d.r * (elite ? 1.3 : 1), hp, max: hp, state: 'move', t: 0, wind: 0, windT: 1,
      cd: 0.4 + this.rng.next() * 0.8, face: 1, flash: 0, elite, boss: !!d.boss, burn: 0, burnT: 0, venom: 0, venomT: 0, chill: 0, chillT: 0, frozen: 0, stun: 0,
      bleed: 0, bleedT: 0, shield: 0, tele: null, kx: 0, ky: 0, wob: this.rng.next() * 6, big: hpMul, moving: false, step: 0, alt, spr: alt ? d.spr2 : d.spr,
    };
    this.foes.push(foe);
    if (foe.boss && !this.boss) this.boss = foe;
    return foe;
  }
  endFight() {
    const { room, trial, hurt } = this.fight;
    this.fight = null;
    room.state = 'done';
    this.stats.rooms++;
    for (const [x, y] of room.gates) this.gates.delete(y * this.map.w + x);
    this.bullets.length = 0;
    this.zones = this.zones.filter((z) => z.mine);
    for (const c of this.coins) c.fly = true;
    this.emit('gates', { room: room.id, shut: false });
    for (const pr of this.map.props) if (pr.kind === 'stairs' && pr.room === room.id) { pr.open = true; this.emit('stairs', { x: pr.x, y: pr.y }); }
    if (trial) { trial.lit = true; trial.fill = 1; this.addTorch(this.torchMax); this.heal(1); this.emit('blaze', { x: trial.x, y: trial.y }); } else if (!hurt && room.type !== 'boss' && room.type !== 'chest') {
      const s = Math.round(this.torchMax * this.kit.clean); this.addTorch(s); this.emit('clean', { x: this.p.x, y: this.p.y, s });
    }
    if (room.type === 'boss') {
      this.stats.bosses++;
      this.heal(2 + 2 * this.kit.feast);
      this.addTorch(20);
      const last = this.floor === LAST_FLOOR;
      this.map.props.push({ kind: 'chest', room: room.id, x: room.cx * 16 - 40, y: room.cy * 16 + 8, weapon: true, good: true, mythic: last });
      if (!last) this.map.props.push({ kind: 'angel', room: room.id, x: room.cx * 16 + 56, y: room.cy * 16 + 4 });
      this.emit('bossdown', { floor: this.floor, boss: this.bossId });
    }
  }

  // ------------------------------------------------------------ one step
  step(input = NO_INPUT, dt = STEP) {
    if (this.phase !== 'play') return;
    this.time += dt;
    const mood = moodOf(this.rank); if (mood !== this.mood) { this.mood = mood; this.emit('stir', { mood }); }
    this.stepTorch(dt);
    this.stepPlayer(input, dt);
    // Timers may add or clear timers while they run.
    for (const t of this.timers.slice()) if ((t.t -= dt) <= 0) { t.done = true; t.fn(); }
    this.timers = this.timers.filter((t) => !t.done);
    for (let i = this.spawns.length - 1; i >= 0; i--) {
      const s = this.spawns[i];
      if (s && (s.t -= dt) <= 0) { this.spawns.splice(i, 1); const o = this.addFoe(s.kind, s.x, s.y, s); if (o.boss) this.bossMax += o.max; this.emit('appear', { x: s.x, y: s.y }); }
    }
    for (const f of this.foes) stepFoe(this, f, dt);
    this.separate();
    this.stepStatus(dt);
    this.stepShots(dt);
    this.stepBullets(dt);
    this.stepZones(dt);
    this.stepCoins(dt);
    if (this.foes.some((f) => f.dead)) this.foes = this.foes.filter((f) => !f.dead);
    if (this.fight && !this.foes.length && !this.spawns.length) {
      if (this.fight.waves.length) this.nextWave(); else this.endFight();
    }
    this.trackRoom();
    this.touchProps();
    if (this.p.hp <= 0 && this.phase !== 'over') this.fall();
  }

  stepTorch(dt) {
    // A boss lights its own hall.
    if (this.fight?.room.type === 'boss') return;
    if (this.torch > 0) {
      const before = this.torch;
      this.torch = Math.max(0, this.torch - dt);
      if (before > 10 && this.torch <= 10) this.emit('torchlow', {});
      if (this.torch === 0) { this.emit('dark', {}); this.darkT = this.kit.darkBite; }
    } else if ((this.darkT -= dt) <= 0) {
      this.darkHits++;
      this.darkT = Math.max(1.2, this.kit.darkBite - this.darkHits * 0.2);
      this.p.hp -= 1; this.stats.taken++; this.lastHurt = 'dark';
      this.emit('hurt', { x: this.p.x, y: this.p.y, dark: true });
    }
  }
  addTorch(s) {
    if (this.torch <= 0 && s > 0) { this.darkHits = 0; this.emit('relight', {}); }
    this.torch = Math.min(this.torchMax, this.torch + s);
  }
  heal(n) { const p = this.p, b = p.hp; p.hp = Math.min(p.max, p.hp + n); if (p.hp > b) this.emit('heal', { x: p.x, y: p.y, n: p.hp - b }); }

  stepPlayer(input, dt) {
    const p = this.p, S = this.S;
    p.safe = Math.max(0, p.safe - dt);
    p.cd = Math.max(0, p.cd - dt);
    p.swing = Math.max(0, p.swing - dt);
    p.afterDash = Math.max(0, p.afterDash - dt);
    p.slow = Math.max(0, p.slow - dt);
    if (this.boon('ward') && !p.ward && (p.wardT -= dt) <= 0) { p.ward = 1; this.emit('ward', { x: p.x, y: p.y }); }
    if (p.dashes < S.dashes && (p.dashCd -= dt) <= 0) { p.dashes++; p.dashCd = S.dashCd; }
    if (Number.isFinite(input.aim)) p.aim = input.aim;
    p.aimD = Number.isFinite(input.dist) ? input.dist : 90;
    p.face = Math.cos(p.aim) >= 0 ? 1 : -1;
    let mx = input.mx || 0, my = input.my || 0;
    const ml = Math.hypot(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; }
    p.moving = ml > 0.1;

    if (input.dash && p.dashes > 0 && p.dashT <= 0) {
      p.dashA = ml > 0.1 ? Math.atan2(my, mx) : p.aim;
      p.dashT = BASE.dashTime; p.safe = Math.max(p.safe, BASE.dashTime + 0.1);
      if (p.dashes === S.dashes) p.dashCd = S.dashCd;
      p.dashes--;
      this.stats.dashes++;
      this.dashId = this.nextId++;
      this.emit('dash', { x: p.x, y: p.y, a: p.dashA });
      if (this.boon('decoy')) {
        const big = this.fusions.minefield ? 2 : 1;
        this.zones.push({ kind: 'bomb', mine: true, x: p.x, y: p.y, r: 28 * S.reach * (big > 1 ? 1.45 : 1), t: 0.7, t0: 0.7, dmg: 1.8 * this.boon('decoy') });
      }
      if (this.fusions.thunderstep) this.lightning(p.x, p.y, 3, 0.9);
    }
    if (p.dashT > 0) {
      p.dashT -= dt;
      const v = BASE.dashSpeed;
      this.move(p, Math.cos(p.dashA) * v * dt, Math.sin(p.dashA) * v * dt);
      p.vx = Math.cos(p.dashA) * S.speed; p.vy = Math.sin(p.dashA) * S.speed;
      if (S.dashcut) for (const f of this.foes) if (f.dashId !== this.dashId && Math.hypot(f.x - p.x, f.y - p.y) < f.r + 11) { f.dashId = this.dashId; this.hit(f, S.dashcut, { a: p.dashA, src: 'dash', knock: 50 }); }
      if (p.dashT <= 0) p.afterDash = 0.7;
    } else {
      const v = S.speed * (input.attack ? this.cls.move : 1) * (p.slow > 0 ? 0.62 : 1);
      const k = 1 - Math.exp(-18 * dt);
      p.vx += (mx * v - p.vx) * k; p.vy += (my * v - p.vy) * k;
      if (this.move(p, p.vx * dt, p.vy * dt) && ml > 0.1) this.slip(p, mx, my, v * dt);
    }
    if (this.tile(p.x, p.y + 3) === SPIKES && Math.floor(this.time / 1.4) % 2 === 1 && (this.time / 1.4) % 1 > 0.12) this.hurt(1, p.x, p.y, 'spikes');
    if (input.attack && p.cd <= 0 && p.dashT <= 0) this.attack();
    if (this.boon('friend')) this.friends(dt);
  }

  friends(dt) {
    const n = this.boon('friend');
    this.friendT = (this.friendT || 0) - dt;
    if (this.friendT > 0) return;
    this.friendT = (this.fusions.choir ? 0.55 : 1.1) / 1;
    for (let i = 0; i < n; i++) {
      const pos = this.friendPos(i);
      const foe = this.nearest(pos.x, pos.y, 130);
      if (foe) this.shots.push({ kind: 'skull', x: pos.x, y: pos.y, a: Math.atan2(foe.y - pos.y, foe.x - pos.x), v: 190, r: 4, life: 0.9, mult: 0.45, src: 'friend', hits: new Set() });
    }
  }
  friendPos(i) { const a = this.time * 2.2 + (i * TAU) / this.boon('friend'); return { x: this.p.x + Math.cos(a) * 20, y: this.p.y - 4 + Math.sin(a) * 13 }; }
  nearest(x, y, max = 1e9, not = null) {
    let best = null, bd = max;
    for (const f of this.foes) { if (f.dead || f.hidden || f === not) continue; const d = Math.hypot(f.x - x, f.y - y) - f.r; if (d < bd) { bd = d; best = f; } }
    return best;
  }

  // ------------------------------------------------------------ attacks
  attack() {
    const p = this.p;
    p.cd = 1 / this.S.rate;
    p.swing = Math.min(0.24, p.cd * 0.75); p.swingT = p.swing;
    p.swingDir = -p.swingDir;
    this.swingCount++;
    this.strike();
    const echo = this.boon('echo');
    if (echo && this.swingCount % (echo < 2 ? 4 : 3) === 0) this.timers.push({ t: Math.min(0.14, p.cd * 0.5), fn: () => this.strike(true) });
  }
  strike(again = false) {
    const p = this.p, c = this.cls, cls = this.weapon.cls, S = this.S, tr = this.weapon.trait, a = p.aim;
    this.emit('attack', { cls, x: p.x, y: p.y, a, dir: p.swingDir, reach: S.reach, again });
    if (cls === 'dagger' || cls === 'sword') {
      const reach = c.reach * S.reach;
      this.arc(a, reach, c.arc, { knock: c.knock });
      if (tr === 'dawn' || (tr === 'wave' && this.swingCount % 3 === 0)) this.shots.push({ kind: 'wave', el: tr === 'dawn' ? 'fire' : '', x: p.x + Math.cos(a) * 12, y: p.y + Math.sin(a) * 12, a, v: 210, r: 13, life: 0.6, pierce: 99, mult: 0.9, src: 'hit', hits: new Set() });
    } else if (cls === 'spear') {
      const len = c.reach * S.reach;
      for (const f of this.foes) if (!f.hidden && this.inLine(f, p.x, p.y, a, len, c.width)) this.hit(f, 1, { a, knock: c.knock });
      this.crates((x, y) => this.inLine({ x, y, r: 7 }, p.x, p.y, a, len, c.width));
    } else if (cls === 'hammer') {
      this.timers.push({ t: 0.13, fn: () => {
        const x = p.x + Math.cos(a) * c.reach * S.reach * 0.9, y = p.y + Math.sin(a) * c.reach * S.reach * 0.9, r = c.area * S.reach;
        if (tr === 'gravity') for (const f of this.foes) { const d = Math.hypot(f.x - x, f.y - y); if (!f.boss && !f.hidden && d < 95 && d > 8) this.move(f, ((x - f.x) / d) * Math.min(d - 6, 46), ((y - f.y) / d) * Math.min(d - 6, 46)); }
        this.emit('slam', { x, y, r });
        this.blast(x, y, r, 1, { src: 'hit', knock: c.knock, stun: c.stun });
        if (tr === 'quake' || tr === 'gravity') this.timers.push({ t: 0.18, fn: () => { this.emit('slam', { x, y, r: r * 1.9 }); this.blast(x, y, r * 1.9, 0.6, { src: 'quake', knock: 60 }); } });
      } });
    } else if (cls === 'axe') {
      for (const off of tr === 'twin' ? [-0.22, 0.22] : [0]) {
        this.shots.push({ kind: 'axe', x: p.x, y: p.y, a: a + off, v: c.bspeed, r: c.size * (1 + (S.reach - 1) * 0.7), far: c.range * S.reach, gone: 0, back: false, life: 4, pierce: 99, mult: 1, src: 'hit', hits: new Set(), knock: c.knock });
      }
    } else if (cls === 'bow') {
      for (const off of tr === 'split' ? [-0.16, 0, 0.16] : tr === 'nightfall' ? [-0.3, -0.15, 0, 0.15, 0.3] : [0]) {
        this.shots.push({ kind: 'arrow', x: p.x + Math.cos(a) * 8, y: p.y - 2 + Math.sin(a) * 8, a: a + off, v: c.bspeed, r: c.size * (1 + (S.reach - 1) * 0.6), life: (c.range * S.reach) / c.bspeed, pierce: tr === 'pierce' || tr === 'nightfall' ? 99 : 0, mult: volley(this.weapon)[1], src: 'hit', hits: new Set(), knock: c.knock });
      }
    } else if (cls === 'staff') {
      for (const off of tr === 'twin' ? [-0.13, 0.13] : [0]) this.shots.push({ kind: 'bolt', el: tr, hunt: tr === 'toomuch', x: p.x + Math.cos(a) * 9, y: p.y - 2 + Math.sin(a) * 9, a: a + off, v: c.bspeed, r: c.size, life: (c.range * S.reach) / c.bspeed, area: c.area * S.reach, pierce: 0, mult: volley(this.weapon)[1], src: 'hit', hits: new Set(), knock: c.knock });
    } else if (cls === 'disc') {
      for (const off of tr === 'twin' ? [-0.22, 0.22] : tr === 'halo' ? [-0.35, 0, 0.35] : [0]) this.shots.push({ kind: 'disc', x: p.x + Math.cos(a) * 6, y: p.y - 1 + Math.sin(a) * 6, a: a + off, v: c.bspeed, r: c.size * (1 + (S.reach - 1) * 0.6), life: (c.range * S.reach * (tr === 'halo' ? 1.5 : 1)) / c.bspeed, bounce: tr === 'halo' ? 6 : 3, pierce: 99, mult: volley(this.weapon)[1], src: 'hit', hits: new Set(), knock: c.knock });
    } else if (cls === 'flask') {
      const d = Math.max(16, Math.min(c.range * S.reach, p.aimD)), x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d, T = 0.12 + d / 330;
      this.shots.push({ kind: 'flask', el: tr, x: p.x, y: p.y, x0: p.x, y0: p.y, tx: x, ty: y, T, life: T, a, v: 0, r: c.size, area: c.area * S.reach, mult: 1, src: 'hit', hits: new Set(), knock: c.knock });
    }
  }
  inLine(f, x, y, a, len, w) {
    const dx = f.x - x, dy = f.y - y, c = Math.cos(a), s = Math.sin(a);
    const along = dx * c + dy * s, side = Math.abs(-dx * s + dy * c);
    return along > -f.r && along < len + f.r && side < w / 2 + f.r;
  }
  arc(a, reach, width, opt) {
    const p = this.p;
    const inside = (x, y, r) => {
      const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy);
      return d < reach + r && (d < r + 6 || Math.abs(angDiff(Math.atan2(dy, dx), a)) < width / 2 + Math.atan2(r, d));
    };
    for (const f of this.foes) if (!f.hidden && inside(f.x, f.y, f.r)) this.hit(f, 1, { a, ...opt });
    // Blades cut shots out of the air.
    for (const b of this.bullets) if (!b.dead && inside(b.x, b.y, 3)) { b.dead = true; this.emit('parry', { x: b.x, y: b.y }); }
    this.crates((x, y) => inside(x, y, 7));
  }
  blast(x, y, r, mult, opt = {}) {
    for (const f of this.foes) {
      if (f.hidden || f.dead) continue;
      const d = Math.hypot(f.x - x, f.y - y);
      if (d < r + f.r) this.hit(f, mult, { a: d > 1 ? Math.atan2(f.y - y, f.x - x) : 0, burst: true, ...opt });
    }
    this.crates((cx, cy) => Math.hypot(cx - x, cy - y) < r + 6);
  }
  crates(test) {
    for (const pr of this.map.props) {
      if (pr.kind !== 'crate' || pr.dead || !test(pr.x, pr.y)) continue;
      pr.dead = true;
      this.emit('crate', { x: pr.x, y: pr.y });
      if (this.rng.next() < 0.55) this.dropGold(pr.x, pr.y, 1, 1);
      else if (this.rng.next() < 0.07) this.coins.push(this.pickup('heart', pr.x, pr.y));
    }
    if (this.map.props.some((q) => q.dead)) this.map.props = this.map.props.filter((q) => !q.dead);
  }

  // The one place where foes lose health.
  hit(f, mult, { a = 0, knock = 0, src = 'hit', stun = 0, flat = 0, crit: forced = false, burst = false } = {}) {
    if (f.dead || f.hidden) return;
    const S = this.S, tr = this.weapon.trait, direct = src === 'hit';
    if (f.shield > 0 && !flat) { f.shield--; f.flash = 0.1; this.emit('block', { x: f.x, y: f.y }); return; }
    // A knight's shield stops blades and arrows, not blasts, slams, fire or poison. It is down while the knight attacks or rests.
    if (f.d.guard && f.state === 'move' && !(f.stun > 0) && !(f.frozen > 0) && !burst && !flat && src !== 'storm') { this.emit('block', { x: f.x, y: f.y }); return; }
    let dmg = flat || this.power() * mult * (0.92 + 0.16 * this.rng.next());
    let crit = false;
    if (!flat) {
      crit = forced || (direct && tr === 'dashcut' && this.p.afterDash > 0) || this.rng.next() < S.crit;
      if (crit) { dmg *= S.critDmg; if (direct && tr === 'dashcut') this.p.afterDash = 0; }
      if (f.hp < f.max / 3) dmg *= 1 + 0.6 * this.boon('finish');
      if (f.boss || f.elite) dmg *= (1 + this.kit.boss) * (tr === 'giant' ? 1.35 : 1);
      if (f.state === 'tired' || f.stun > 0) dmg *= 1.3 + this.kit.kick;
      if (S.deepFrost && f.frozen > 0) dmg *= 1.5;
      if (direct && tr === 'duel' && this.foes.filter((o) => !o.dead && Math.hypot(o.x - this.p.x, o.y - this.p.y) < 70).length === 1) dmg *= 1.6;
    }
    f.hp -= dmg; f.flash = 0.09;
    this.stats.dealt += dmg;
    if (knock && !f.boss) { const k = (knock * 2.2) / (f.d.heavy || f.elite ? 2.2 : 1); f.kx = Math.cos(a) * k; f.ky = Math.sin(a) * k; }
    if (stun && !f.boss) f.stun = Math.max(f.stun, stun);
    this.emit('hit', { x: f.x, y: f.y, dmg, crit, a, src, boss: f.boss, id: f.id });
    if (direct) this.elements(f, dmg, crit);
    if (direct && tr === 'execute' && !f.boss && f.hp < f.max / 4) f.hp = 0;
    if (f.hp <= 0) this.kill(f, a);
  }
  elements(f, dmg, crit) {
    const S = this.S;
    if (S.burn) { f.burn = Math.max(f.burnT > 0 ? f.burn : 0, (this.power() * S.burn) / 2); f.burnT = 2; }
    if (S.venom) { f.venom = Math.min((this.power() * S.venom * 8) / 4, (f.venomT > 0 ? f.venom : 0) + (this.power() * S.venom) / 4); f.venomT = 4; }
    if (S.chill) this.chillFoe(f, this.weapon.trait === 'halo' ? 2 : 1);
    if (crit && this.weapon.trait === 'bleed') { f.bleed = (dmg * 0.7) / 3; f.bleedT = 3; }
    if (S.storm && ++this.hitCount % (this.weapon.trait === 'toomuch' ? 3 : 4) === 0) this.lightning(f.x, f.y, S.storm + 1, 0.6, f);
  }
  chillFoe(f, n) {
    if (f.frozen > 0) return;
    f.chill += n; f.chillT = 2.2;
    if (f.chill >= (this.S.chill || 4) * (f.boss ? 3 : 1)) {
      f.chill = 0; f.frozen = f.boss ? 0.8 : 1.4;
      if (!f.boss) { f.state = 'move'; f.tele = null; f.cd = Math.max(f.cd, 0.5); }
      this.emit('freeze', { x: f.x, y: f.y });
      if (this.fusions.steam && f.burnT > 0) { this.emit('steam', { x: f.x, y: f.y, r: 36 }); this.blast(f.x, f.y, 36 * this.S.reach, 1.6 * this.S.el, { src: 'steam', knock: 40 }); }
    }
  }
  lightning(x, y, jumps, mult, first = null) {
    const done = new Set(); if (first) done.add(first);
    let cx = x, cy = y; const pts = [[x, y]];
    for (let i = 0; i < jumps; i++) {
      let best = null, bd = 90;
      for (const f of this.foes) { if (f.dead || f.hidden || done.has(f)) continue; const d = Math.hypot(f.x - cx, f.y - cy); if (d < bd) { bd = d; best = f; } }
      if (!best) break;
      done.add(best); cx = best.x; cy = best.y; pts.push([cx, cy]);
      this.hit(best, mult * this.S.el, { src: 'storm' });
      if (this.fusions.superconduct && !best.dead) this.chillFoe(best, 2);
    }
    if (pts.length > 1) this.emit('bolt', { pts });
  }
  stepStatus(dt) {
    for (const f of this.foes) {
      if (f.dead) continue;
      f.flash = Math.max(0, f.flash - dt);
      let dps = 0;
      if (f.burnT > 0) { f.burnT -= dt; dps += f.burn; }
      if (f.venomT > 0) { f.venomT -= dt; dps += f.venom; }
      if (f.bleedT > 0) { f.bleedT -= dt; dps += f.bleed; }
      if (f.chillT > 0 && (f.chillT -= dt) <= 0) f.chill = 0;
      if (f.frozen > 0) f.frozen -= dt;
      if (dps) {
        f.dot = (f.dot || 0) + dps * dt; f.dotT = (f.dotT || 0) + dt;
        if (f.dotT >= 0.4 || f.dot >= f.hp) {
          const d = f.dot; f.dot = 0; f.dotT = 0;
          f.hp -= d; this.stats.dealt += d;
          this.emit('dot', { x: f.x, y: f.y, dmg: d, el: f.burnT > 0 ? 'fire' : f.venomT > 0 ? 'poison' : 'bleed' });
          if (f.hp <= 0) this.kill(f, 0);
        }
      }
    }
  }
  kill(f, a) {
    if (f.dead) return;
    f.dead = true;
    this.kills++;
    this.seen[f.kind] = (this.seen[f.kind] || 0) + 1;
    this.emit('kill', { x: f.x, y: f.y, a, kind: f.kind, boss: f.boss, elite: f.elite, face: f.face });
    foeDies(this, f);
    const T = this.fight?.trial; if (T && !f.summoned) T.fill = Math.min(1, T.fill + 0.92 / this.fight.all);
    const minor = f.d.minor || f.summoned;
    if (!f.summoned) this.dropGold(f.x, f.y, f.d.gold * (f.elite ? 4 : 1) * (f.big || 1) * (f.elite || f.boss ? 1 + this.kit.trophy : 1), f.boss ? (this.floor === LAST_FLOOR ? 60 : 14) : f.elite ? 6 : 2);
    this.addTorch(this.S.killTorch * (minor ? 0.4 : 1) * (f.elite ? 5 : 1));
    if ((f.elite && this.rng.next() < 0.5) || (!minor && !f.boss && this.rng.next() < 0.018)) this.coins.push(this.pickup('heart', f.x, f.y));
    const worth = this.fusions.vampire ? 3 : 1;
    if (this.boon('sip') && (this.sipCount += worth) >= (this.boon('sip') < 2 ? 16 : 10)) { this.sipCount = 0; this.heal(1); }
    if (this.weapon.trait === 'leech' && ++this.leechCount >= 14) { this.leechCount = 0; this.heal(1); }
    if (this.fusions.wildfire && f.burnT > 0) for (const o of this.foes) if (!o.dead && Math.hypot(o.x - f.x, o.y - f.y) < 55) { o.burn = Math.max(o.burn, f.burn); o.burnT = 2; }
    const corpse = this.boon('corpse');
    if (corpse) {
      const { x, y } = f;
      this.timers.push({ t: 0.1, fn: () => {
        const r = 27 * this.S.reach;
        this.emit('boom', { x, y, r, mine: true });
        this.blast(x, y, r, 0.7 * corpse, { src: 'corpse', knock: 60 });
        if (this.fusions.plague) for (const o of this.foes) if (!o.dead && Math.hypot(o.x - x, o.y - y) < r + 10) { o.venom = Math.min(this.power() * 3, (o.venomT > 0 ? o.venom : 0) + this.power() * 0.4 * this.S.el); o.venomT = 4; }
      } });
    }
  }

  // ------------------------------------------------------------ getting hurt
  hurt(n, x, y, why = '') {
    const p = this.p;
    if (p.safe > 0 || p.hp <= 0) return false;
    if (p.ward) {
      p.ward = 0; p.wardT = 18; p.safe = 0.7;
      this.emit('wardbreak', { x: p.x, y: p.y });
      return false;
    }
    // Deeper monsters hit harder: half a heart more from the Warrens on, and again past the Furnace.
    if (this.fight) this.fight.hurt = true;
    if (this.fight?.room.type === 'boss' && why !== 'puddle') n += MOODS[this.mood].dmg || 0;
    if (this.shirt && why !== 'puddle') { this.shirt = 0; p.safe = 0.9; this.emit('wardbreak', { x: p.x, y: p.y }); return false; }
    n += (this.floor > 12 && why !== 'puddle' && why !== 'spikes');
    p.hp -= n; p.safe = BASE.hurtTime; this.stats.taken += n; this.lastHurt = why;
    const a = Math.atan2(p.y - y, p.x - x);
    if (x !== p.x || y !== p.y) { p.vx += Math.cos(a) * 150; p.vy += Math.sin(a) * 150; }
    this.emit('hurt', { x: p.x, y: p.y, n });
    const th = this.boon('thorns');
    if (th) { this.emit('boom', { x: p.x, y: p.y, r: 62, mine: true }); this.blast(p.x, p.y, 62 * this.S.reach, 3 * th, { src: 'thorns', knock: 180 }); }
    return true;
  }
  fall() {
    if (this.revives > 0) {
      this.revives--; this.p.hp = 4; this.p.safe = 2.2; this.bullets.length = 0;
      this.addTorch(20);
      this.emit('revive', { x: this.p.x, y: this.p.y });
      return;
    }
    this.finish('fell');
  }
  // gaveUp: the player stopped from the menu. It pays like a fall.
  finish(how, gaveUp = false) {
    if (this.phase === 'over') return;
    this.phase = 'over'; this.offer = null;
    const kept = Math.floor(this.gold * (how === 'fell' ? this.kit.keep : 1 + this.kit.climb));
    this.result = { how, gaveUp, floor: this.floor, gold: this.gold, kept, kills: this.kills, time: this.time, why: this.lastHurt, found: this.found.slice() };
    this.emit('over', this.result);
  }
  leave() { this.finish(this.floor === LAST_FLOOR ? 'won' : 'left'); }

  // ------------------------------------------------------------ shots and bullets
  stepShots(dt) {
    const p = this.p;
    for (const s of this.shots) {
      s.life -= dt;
      if (s.kind === 'axe') {
        s.spin = (s.spin || 0) + dt * 18;
        if (!s.back) {
          s.gone += s.v * dt;
          if (s.gone > s.far || this.solidAt(s.x + Math.cos(s.a) * 5, s.y + Math.sin(s.a) * 5)) { s.back = true; s.hits.clear(); }
        } else {
          s.a = Math.atan2(p.y - s.y, p.x - s.x);
          if (Math.hypot(p.x - s.x, p.y - s.y) < 10) { s.dead = true; this.emit('catch', {}); p.cd = Math.min(p.cd, 0.06); continue; }
        }
      }
      if (s.kind === 'flask') {
        // In the air it touches nothing. It stops short of walls.
        const k = 1 - Math.max(0, s.life) / s.T, x = s.x0 + (s.tx - s.x0) * k, y = s.y0 + (s.ty - s.y0) * k;
        if (this.solidAt(x, y)) s.life = 0; else { s.x = x; s.y = y; }
        s.up = Math.sin(k * Math.PI) * 26;
        if (s.life <= 0) this.popShot(s);
        continue;
      }
      if (s.hunt) { const q = this.nearest(s.x, s.y, 110); if (q) s.a += clamp(angDiff(Math.atan2(q.y - 3 - s.y, q.x - s.x), s.a), -5 * dt, 5 * dt); }
      if (s.kind === 'disc') {
        const nx = s.x + Math.cos(s.a) * s.v * dt, ny = s.y + Math.sin(s.a) * s.v * dt;
        if (this.solidAt(nx, ny + 2)) {
          if (s.bounce-- <= 0) { this.popShot(s); continue; }
          const wx = this.solidAt(nx, s.y + 2), wy = this.solidAt(s.x, ny + 2);
          s.a = wx === wy ? s.a + Math.PI : wx ? Math.PI - s.a : -s.a; s.hits.clear(); this.emit('bounce', { x: s.x, y: s.y, mine: true });
        }
      }
      s.x += Math.cos(s.a) * s.v * dt; s.y += Math.sin(s.a) * s.v * dt;
      if (s.kind !== 'axe' && s.kind !== 'disc' && (s.life <= 0 || this.solidAt(s.x, s.y + 2))) { this.popShot(s); continue; }
      if (s.life <= 0) { s.dead = true; continue; }
      for (const f of this.foes) {
        if (f.dead || f.hidden || s.hits.has(f) || Math.hypot(f.x - s.x, f.y - 3 - s.y) > f.r + s.r) continue;
        s.hits.add(f);
        if (s.area) { this.popShot(s); break; }
        this.hit(f, s.mult, { a: s.a, src: s.src, knock: s.knock || 0 });
        if (!(s.pierce-- > 0)) { s.dead = true; break; }
      }
      if (!s.dead && s.src === 'hit') this.crates((x, y) => Math.hypot(x - s.x, y - s.y) < s.r + 6);
    }
    this.shots = this.shots.filter((s) => !s.dead);
  }
  popShot(s) {
    s.dead = true;
    if (s.area) { this.emit('burst', { x: s.x, y: s.y, r: s.area, el: s.el }); this.blast(s.x, s.y, s.area, s.mult, { src: 'hit', knock: s.knock }); } else this.emit('fizz', { x: s.x, y: s.y });
  }
  // Foes shoot through this.
  shoot(x, y, a, v, o = {}) { if (this.bullets.length < 160) this.bullets.push({ x, y, a, v, r: o.r || 3.2, life: o.life || 4, by: this.actor, kind: o.kind || 'bone', dmg: o.dmg || 1, turn: o.turn || 0, bounce: o.bounce || 0 }); }
  stepBullets(dt) {
    const p = this.p;
    for (const b of this.bullets) {
      if (b.dead) continue;
      b.life -= dt; b.a += b.turn * dt;
      const nx = b.x + Math.cos(b.a) * b.v * dt, ny = b.y + Math.sin(b.a) * b.v * dt;
      if (b.bounce > 0 && this.solidAt(nx, ny + 2)) {
        // Off a wall: mirror the direction that is blocked.
        const wx = this.solidAt(nx, b.y + 2), wy = this.solidAt(b.x, ny + 2);
        b.a = wx === wy ? b.a + Math.PI : wx ? Math.PI - b.a : -b.a; b.bounce--; this.emit('bounce', { x: b.x, y: b.y });
        continue;
      }
      b.x = nx; b.y = ny;
      if (b.life <= 0 || this.solidAt(b.x, b.y + 2)) { b.dead = true; this.emit('fizz', { x: b.x, y: b.y }); continue; }
      if (Math.hypot(b.x - p.x, b.y - (p.y - 2)) < b.r + p.r - 1.5 && p.safe <= 0) { b.dead = true; this.hurt(b.dmg, b.x, b.y, b.by || 'shot'); }
    }
    this.bullets = this.bullets.filter((b) => !b.dead);
  }

  // Zones: announced circles (they hit when t runs out), puddles and the hero's own bombs.
  zone(x, y, r, t, dmg, o = {}) { const z = { kind: 'warn', x, y, r, t, t0: t, dmg, ...o }; this.zones.push(z); return z; }
  stepZones(dt) {
    const p = this.p;
    for (const z of this.zones) {
      z.t -= dt;
      if (z.kind === 'puddle') {
        if (z.t <= 0) z.dead = true;
        else if (Math.hypot(p.x - z.x, (p.y - z.y) * 1.25) < z.r - 1) { p.slow = 0.2; if (z.hot !== false && p.safe <= 0 && (z.on = (z.on || 0) + dt) > 0.55) { z.on = 0; this.hurt(1, p.x, p.y, 'puddle'); } }
      } else if (z.t <= 0) {
        z.dead = true;
        if (z.dry) { this.emit('flood', { x: z.x, y: z.y }); if (!this.isDry(z, p.x, p.y + 3)) this.hurt(z.dmg, p.x, p.y, z.why); z.then?.(); continue; }
        this.emit('boom', { x: z.x, y: z.y, r: z.r, mine: !!z.mine, el: z.el });
        if (z.mine) this.blast(z.x, z.y, z.r, z.dmg, { src: 'bomb', knock: 90 });
        else {
          if (Math.hypot(p.x - z.x, p.y - z.y) < z.r + 2) this.hurt(z.dmg, z.x, z.y, z.why || 'slam');
          if (z.puddle) this.zones.push({ kind: 'puddle', x: z.x, y: z.y, r: z.r * 0.85, t: z.puddle, t0: z.puddle, el: z.el, hot: z.hot });
          z.then?.();
        }
      }
    }
    if (this.zones.some((z) => z.dead)) this.zones = this.zones.filter((z) => !z.dead);
  }
  // The flood hits the whole hall except the dry squares (middle tiles of 3x3 blocks).
  isDry(z, x, y) { return z.dry.some(([tx, ty]) => Math.abs(x - tx * 16 - 8) <= 25 && Math.abs(y - ty * 16 - 8) <= 25); }
  separate() {
    const F = this.foes;
    for (let i = 0; i < F.length; i++) {
      for (let j = i + 1; j < F.length; j++) {
        const a = F[i], b = F[j];
        if (a.hidden || b.hidden || a.state === 'act' || b.state === 'act') continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.1, min = (a.r + b.r) * 0.95;
        if (d >= min) continue;
        const push = (min - d) * 0.25, ux = dx / d, uy = dy / d;
        if (!a.boss && a.d.speed) this.move(a, -ux * push, -uy * push);
        if (!b.boss && b.d.speed) this.move(b, ux * push, uy * push);
      }
    }
  }

  // ------------------------------------------------------------ loot
  pickup(kind, x, y, value = 0) {
    const a = this.rng.next() * TAU, v = 30 + this.rng.next() * 60;
    return { kind, x, y, value, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, fly: false };
  }
  dropGold(x, y, amount, coins) {
    const total = Math.max(1, amount * this.goldScale() * this.S.gold * (0.85 + 0.3 * this.rng.next()));
    for (let i = 0; i < coins; i++) this.coins.push(this.pickup('coin', x, y, total / coins));
  }
  stepCoins(dt) {
    const p = this.p;
    for (const c of this.coins) {
      c.t += dt;
      const d = Math.hypot(p.x - c.x, p.y - c.y);
      const want = c.kind !== 'heart' || p.hp < p.max;
      if (c.t > 0.35 && want && (c.fly || !this.fight || d < BASE.magnet)) {
        const v = Math.min(420, 90 + c.t * 260);
        c.x += ((p.x - c.x) / (d || 1)) * v * dt; c.y += ((p.y - c.y) / (d || 1)) * v * dt;
        if (d < 9) {
          c.dead = true;
          if (c.kind === 'coin') { this.gold += c.value; this.emit('coin', { x: p.x, y: p.y, v: c.value }); } else this.heal(2);
        }
      } else {
        const k = Math.exp(-6 * dt);
        this.move({ r: 2, get x() { return c.x; }, set x(v) { c.x = v; }, get y() { return c.y; }, set y(v) { c.y = v; } }, c.vx * dt, c.vy * dt);
        c.vx *= k; c.vy *= k;
      }
    }
    if (this.coins.some((c) => c.dead)) this.coins = this.coins.filter((c) => !c.dead);
  }

  // ------------------------------------------------------------ things to walk up to
  touchProps() {
    const p = this.p;
    for (const pr of this.map.props) {
      if (pr.kind === 'crate' || pr.used) continue;
      const d = Math.hypot(pr.x - p.x, pr.y - p.y);
      if (pr.kind === 'sconce') {
        if (pr.fuel && !pr.lit && d < 26) { pr.lit = pr.spent = true; const s = Math.min(this.kit.brazier, this.torchMax - this.torch); this.addTorch(this.kit.brazier); this.emit('sconce', { x: pr.x, y: pr.y, s: Math.round(s) }); }
        // With the torch out, any burning wall torch gives you a small flame, once.
        else if (pr.lit && !pr.spent && this.torch <= 0 && d < 26 && this.phase === 'play') { pr.spent = true; this.addTorch(LIGHT.ember); this.emit('sconce', { x: pr.x, y: pr.y, s: LIGHT.ember, small: true }); }
        continue;
      }
      const near = d < (pr.kind === 'stairs' ? 11 : pr.kind === 'brazier' ? 21 : 17);
      if (!near) { if (d > 30) pr.wait = false; continue; }
      if (pr.wait || this.fight || this.phase !== 'play') continue;
      if (pr.kind === 'stairs' && pr.open) { pr.wait = true; this.open({ kind: 'stairs' }); }
      if (pr.kind === 'angel') { pr.used = true; this.open({ kind: 'boon', why: 'angel' }); }
      if (pr.kind === 'shop') { pr.wait = true; this.open({ kind: 'shop', shop: pr }); }
      if (pr.kind === 'brazier') { pr.wait = true; this.open({ kind: 'brazier', brazier: pr }); }
      if (pr.kind === 'chest') this.openChest(pr);
    }
  }
  openChest(pr) {
    this.before = JSON.stringify(this.pack());
    pr.used = true;
    if (!pr.good && this.floor > 2 && this.rng.next() < 0.14) {
      pr.gone = true;
      this.map.props = this.map.props.filter((q) => q !== pr);
      const room = this.map.rooms[pr.room];
      for (const [x, y] of room.gates) this.gates.add(y * this.map.w + x);
      this.fight = { room, waves: [], t: 0 };
      this.emit('mimic', { x: pr.x, y: pr.y });
      this.emit('gates', { room: room.id, shut: true });
      const m = this.addFoe('mimic', pr.x, pr.y); m.cd = 0.7; m.stun = 0.5;
      return;
    }
    this.emit('chest', { x: pr.x, y: pr.y });
    if (pr.weapon || this.rng.next() < 0.6) this.open({ kind: 'weapon', id: pr.mythic ? this.rollMythic() : this.rollWeapon(pr.good) });
    else this.dropGold(pr.x, pr.y + 8, 22, 12);
  }
  // One you do not have yet, as long as there is one.
  rollMythic() { const miss = MYTHICS.filter((id) => !this.kit.armory[id]); return this.rng.pick(miss.length ? miss : MYTHICS); }
  rollWeapon(good = false) {
    const luck = 1 + this.kit.luck * 0.35 + this.floor * 0.06 + (good ? 1.2 : 0);
    const w = RARITY.map((r, i) => r.weight * luck ** i * (good && i === 0 ? 0 : 1));
    let r = this.rng.next() * w.reduce((a, b) => a + b, 0);
    const rar = Math.max(0, w.findIndex((x) => (r -= x) < 0));
    const pool = WEAPON_IDS.filter((id) => WEAPONS[id].rarity === rar && id !== this.p.weapon);
    // New ones first, two times out of three.
    const fresh = pool.filter((id) => !this.kit.armory[id] && !this.found.includes(id));
    return this.rng.pick(fresh.length && this.rng.next() < 0.67 ? fresh : pool);
  }
  rollBoons() {
    const n = this.kit.choices;
    const pool = BOON_IDS.filter((id) => this.boon(id) < BOONS[id].max);
    const picks = this.rng.pickDistinct(pool, Math.min(n, pool.length));
    // Half of the time one card completes or continues something you have.
    const own = Object.values(FUSIONS).filter((f) => f.from.filter((x) => this.boon(x)).length === 1).map((f) => f.from.find((x) => !this.boon(x))).filter((x) => pool.includes(x) && !picks.includes(x));
    if (own.length && this.rng.next() < 0.5) picks[picks.length - 1] = this.rng.pick(own);
    return picks;
  }

  // ------------------------------------------------------------ choices (the world waits)
  open(offer) { this.queue.push(offer); this.nextOffer(); }
  nextOffer() {
    if (this.phase === 'over') return;
    const o = this.queue.shift();
    if (!o) { this.phase = 'play'; this.offer = null; return; }
    if (o.kind === 'boon') {
      if (!o.back) o.picks = this.rollBoons();
      if (!o.picks.length) { this.nextOffer(); return; }
    }
    if (o.kind === 'weapon' && !o.back && !this.found.includes(o.id)) { o.fresh = !this.kit.armory[o.id]; }
    if (o.kind === 'weapon' && !o.back) { this.found.push(o.id); this.kit.armory[o.id] = (this.kit.armory[o.id] || 0) + (this.kit.twice && this.kit.armory[o.id] ? 2 : 1); }
    if (o.kind === 'shop' && !o.shop.stock) o.shop.stock = Object.keys(SHOP).map((id) => ({ id, cost: Math.round(SHOP[id].cost * this.goldScale() * this.kit.gold ** SHOP_GREED * this.kit.haggle), sold: false }));
    this.offer = o; this.phase = o.kind;
    this.emit('offer', { kind: o.kind });
  }
  choose(v) {
    const o = this.offer;
    if (!o) return false;
    const p = this.p;
    if (o.kind === 'boon') {
      if (v === 'reroll') { if (this.rerolls < 1) return false; this.rerolls--; o.picks = this.rollBoons(); this.emit('reroll', {}); return true; }
      if (!o.picks.includes(v)) return false;
      this.boons[v] = this.boon(v) + 1;
      if (v === 'heart') { p.max += 2; p.hp += 2; }
      if (v === 'ward') p.wardT = 0;
      this.refresh();
      if (v === 'second') p.dashes++;
      this.emit('boon', { id: v });
    } else if (o.kind === 'weapon') {
      if (v === 'take') { p.weapon = o.id; this.emit('equip', { id: o.id }); }
      this.refresh();
    } else if (o.kind === 'stairs') {
      if (v === 'deeper' && this.floor < LAST_FLOOR) { this.offer = null; this.phase = 'play'; this.descend(); this.nextOffer(); return true; }
      if (v === 'leave') { this.leave(); return true; }
    } else if (o.kind === 'brazier') {
      if (v === 'blood') {
        if (p.hp <= BRAZIER.blood) return false;
        p.hp -= BRAZIER.blood; this.stats.taken += BRAZIER.blood; o.brazier.used = o.brazier.lit = true; o.brazier.fill = 0.4;
        this.addTorch(this.torchMax * BRAZIER.bloodTorch); this.emit('hurt', { x: p.x, y: p.y, n: BRAZIER.blood }); this.emit('sconce', { x: o.brazier.x, y: o.brazier.y });
      } else if (v === 'fight') { this.offer = null; this.phase = 'play'; p.safe = Math.max(p.safe, 0.4); this.startTrial(o.brazier); this.nextOffer(); return true; }
    } else if (o.kind === 'shop') {
      const it = o.shop.stock.find((s) => s.id === v);
      if (it) {
        if (it.sold || this.gold < it.cost) return false;
        this.gold -= it.cost; it.sold = true;
        this.emit('buy', { id: v });
        if (v === 'heal') this.heal(4);
        if (v === 'oil') this.addTorch(25);
        if (v === 'boon') this.queue.push({ kind: 'boon', why: 'shop' });
        if (v === 'weapon') this.queue.push({ kind: 'weapon', id: this.rollWeapon() });
        if (v === 'boon' || v === 'weapon') this.nextOffer();
        return true;
      }
    }
    this.offer = null; this.phase = 'play';
    this.p.safe = Math.max(this.p.safe, 0.4);
    this.nextOffer();
    return true;
  }
  drain() { const e = this.events; this.events = []; return e; }
}
export { clamp, isBossFloor, LAST_FLOOR };
