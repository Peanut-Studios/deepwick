// Draws a delve in big pixels: every sprite pixel is a whole number of screen pixels, but things move by single screen pixels. Reads the run, changes nothing in it.
import { BIOMES, FOES, WEAPONS, BASE, fmt } from './data.js';
import { tileAt, WALL, FLOOR, COLUMN, SPIKES } from './gen.js';
import { sheet, canvas, tint, frameOf, stand, tile, disc, ring, sector, text, light, snap, setFine } from './pix.js';

const TAU = Math.PI * 2;
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const BULLET = { bone: ['#fff6e0', '#8d7f9c'], arrow: ['#ffe2a8', '#a8623a'], ice: ['#e8fbff', '#58b4ea'], fire: ['#fff0a0', '#ff6a2a'], slime: ['#eaffb0', '#a350d8'], orb: ['#f1d6ff', '#b04be0'], axe: ['#d9fbff', '#c98a4a'] };
const AIR = {
  dust: ['#a9a4c8', 0.05], leaves: ['#9ac04a', 0.09], drips: ['#8fe4ff', 0.1], sand: ['#e0b070', 0.12], snow: ['#f2fbff', 0.3], motes: ['#fff0b0', 0.1], embers: ['#ff9a3c', 0.26],
};
const FLAME = ['#fff3b0', '#ffd257', '#ff9a3c', '#e8562a'];
const ELCOL = { fire: '#ff8a3c', poison: '#9be64a', bleed: '#ff5a6a', ice: '#8fdcff' };

export class Scene {
  constructor(el) {
    this.el = el; this.ctx = el.getContext('2d', { alpha: false });
    [this.lc, this.lx] = canvas(8, 8);
    this.parts = []; this.nums = []; this.fx = []; this.t = 0; this.shake = 0; this.freeze = 0;
    this.cam = { x: 0, y: 0 }; this.map = null; this.fade = new Map(); this.opts = { shake: true, numbers: true };
    this.lead = { x: 0, y: 0 }; this.gateT = 1; this.punch = 0; this.detail = 99;
    this.resize();
  }
  resize() {
    const vw = innerWidth, vh = innerHeight;
    this.scale = Math.max(1, Math.floor(Math.min(vw / 400, vh / 225) + 0.02));
    this.w = Math.ceil(vw / this.scale) + 1; this.h = Math.ceil(vh / this.scale) + 1;
    // How many canvas pixels one sprite pixel gets. Normally all of them; a slow computer gets fewer (`simpler`) and
    // the page stretches the picture: the sprites look the same, only the steps of moving things are coarser.
    this.Z = Math.min(this.scale, this.detail);
    this.el.width = this.w * this.Z; this.el.height = this.h * this.Z; setFine(this.Z);
    this.el.style.width = `${this.w * this.scale}px`; this.el.style.height = `${this.h * this.scale}px`;
    this.ctx.imageSmoothingEnabled = false;
    [this.lc, this.lx] = canvas(this.w / 2 + 2, this.h / 2 + 2);
  }
  // Draws a quarter to a half of the pixels it did. False when there is nothing left to save.
  simpler() { const z = this.Z > 3 ? 3 : 2; if (z >= this.Z) return false; this.detail = z; this.resize(); return true; }
  // Screen position (CSS pixels) to world.
  toWorld(sx, sy) { return { x: sx / this.scale + this.cam.x, y: sy / this.scale + this.cam.y }; }
  toScreen(x, y) { return { x: (x - this.cam.x) * this.scale, y: (y - this.cam.y) * this.scale }; }

  // ------------------------------------------------------------ the floor, painted once
  paint(run) {
    const m = run.map, b = run.biome, W = m.w * 16, H = m.h * 16;
    this.map = m; this.biome = BIOMES[b]; this.b = b;
    const [g, x] = canvas(W, H), [o, y] = canvas(W, H);
    x.fillStyle = this.biome.fog; x.fillRect(0, 0, W, H);
    const T = (n) => `t${b}_${n}`;
    const isFloor = (tx, ty) => tileAt(m, tx, ty) !== WALL;
    for (let ty = 0; ty < m.h; ty++) for (let tx = 0; tx < m.w; tx++) {
      const X = tx * 16, Y = ty * 16, r = hash(tx + b * 91, ty * 3);
      if (isFloor(tx, ty)) {
        const k = r < 0.84 ? 1 : 2 + Math.floor(((r - 0.84) / 0.16) * 7);
        tile(x, T(`floor_${Math.min(8, k)}`), X, Y);
        if (this.biome.checks && (tx + ty) % 2) { x.fillStyle = 'rgba(30,20,50,.26)'; x.fillRect(X, Y, 16, 16); }
        // Walls throw a soft shadow onto the first row.
        if (!isFloor(tx, ty - 1)) { x.fillStyle = 'rgba(0,0,0,.34)'; x.fillRect(X, Y, 16, 3); x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(X, Y + 3, 16, 3); }
        continue;
      }
      if (isFloor(tx, ty + 1)) {
        const deco = r < 0.05 ? 'wall_hole_1' : r < 0.1 ? 'wall_hole_2' : r < 0.17 ? `wall_banner_${this.biome.banner}` : this.biome.goo && r < 0.28 ? 'wall_goo' : 'wall_mid';
        tile(x, T(deco), X, Y);
        if (deco === 'wall_goo') tile(x, T('wall_goo_base'), X, Y + 16);
        tile(x, T('wall_top_mid'), X, Y - 16);
      }
    }
    this.stains(x, m, b, isFloor);
    // Wall tops along the sides and in front of the lower walls (those cover feet).
    for (let ty = 0; ty < m.h; ty++) for (let tx = 0; tx < m.w; tx++) {
      if (isFloor(tx, ty)) continue;
      const X = tx * 16, Y = ty * 16;
      const face = isFloor(tx, ty + 1);
      const open = (ax, ay) => isFloor(ax, ay) || (isFloor(ax, ay + 1) && !isFloor(ax, ay));
      if (!face) {
        if (isFloor(tx + 1, ty) || (isFloor(tx + 1, ty + 1) && !isFloor(tx + 1, ty))) tile(x, T('wall_outer_mid_left'), X, Y);
        if (isFloor(tx - 1, ty) || (isFloor(tx - 1, ty + 1) && !isFloor(tx - 1, ty))) tile(x, T('wall_outer_mid_right'), X, Y);
      }
      if (isFloor(tx, ty - 1)) {
        if (!face) { tile(x, T('wall_mid'), X, Y); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(X, Y, 16, 16); }
        tile(y, T('wall_top_mid'), X, Y - 16);
      }
      void open;
    }
    this.ground = g; this.over = o;
    this.columns = [];
    for (let ty = 0; ty < m.h; ty++) for (let tx = 0; tx < m.w; tx++) if (tileAt(m, tx, ty) === COLUMN) this.columns.push([tx * 16 + 8, ty * 16 + 16]);
    this.spikes = [];
    for (let ty = 0; ty < m.h; ty++) for (let tx = 0; tx < m.w; tx++) if (tileAt(m, tx, ty) === SPIKES) this.spikes.push([tx * 16, ty * 16]);
    this.fade = new Map(m.rooms.map((r) => [r.id, 1]));
    this.parts.length = 0; this.nums.length = 0; this.fx.length = 0;
    this.snap = true;
    void FLOOR;
  }

  // Moss, water, ice or lava on the floor: soft noise, cut into 2 pixel cells with a dithered edge.
  stains(x, m, b, isFloor) {
    const [col, share] = this.biome.patch, W = m.w * 8, H = m.h * 8, [c, q] = canvas(W, H), im = q.createImageData(W, H), lava = this.biome.lava;
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(col.slice(i, i + 2), 16)), at = (i, j) => hash(i + b * 57, j * 7 + b), ease = (v) => v * v * (3 - 2 * v);
    const noise = (u, v) => { const i = Math.floor(u), j = Math.floor(v), s = ease(u - i), t = ease(v - j); return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t; };
    this.pools = [];
    for (let ty = 0; ty < m.h; ty++) for (let tx = 0; tx < m.w; tx++) {
      if (!isFloor(tx, ty)) continue;
      let hot = 0;
      for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
        const X = tx * 8 + i, Y = ty * 8 + j, n = noise(X / 17, Y / 13) * 0.75 + noise(X / 5, Y / 5) * 0.25;
        // Lava runs in cracks (thin bands of the noise), everything else lies in pools.
        const v = lava ? 0.034 - Math.abs(n - 0.5) : n - (0.78 - share * 0.72); if (v <= 0) continue;
        const edge = v < (lava ? 0.012 : 0.035); if (edge && !lava && (X + Y) % 2) continue;
        const p = (Y * W + X) * 4; hot++;
        if (lava) { im.data[p] = edge ? 44 : v > 0.024 ? 122 : 84; im.data[p + 1] = edge ? 10 : v > 0.024 ? 34 : 20; im.data[p + 2] = edge ? 14 : 24; im.data[p + 3] = 255; } else { im.data[p] = r; im.data[p + 1] = g; im.data[p + 2] = bl; im.data[p + 3] = edge ? 46 : 62; }
      }
      if (lava && hot > 16 && hash(tx, ty) < 0.5) this.pools.push([tx * 16 + 8, ty * 16 + 8]);
    }
    q.putImageData(im, 0, 0); x.drawImage(c, 0, 0, W * 2, H * 2);
  }

  // ------------------------------------------------------------ events become particles, numbers and shakes
  puff(x, y, n, col, v = 50, o = {}) {
    for (let i = 0; i < n && this.parts.length < 420; i++) {
      const a = (o.a ?? 0) + (o.a === undefined ? Math.random() * TAU : (Math.random() - 0.5) * (o.cone || 1.2)), s = v * (0.35 + Math.random() * 0.8);
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - (o.up || 0), g: o.g ?? 0, t: 0, life: (o.life || 0.45) * (0.6 + Math.random() * 0.7), c: Array.isArray(col) ? col[Math.floor(Math.random() * col.length)] : col, s: o.s || (Math.random() < 0.35 ? 2 : 1), drag: o.drag ?? 3, glow: o.glow });
    }
  }
  kick(n) { if (this.opts.shake) this.shake = Math.min(7, Math.max(this.shake, n)); }
  handle(e, run) {
    const add = (k, life, o) => this.fx.push({ k, t: 0, life, ...o });
    switch (e.t) {
      case 'hit': {
        this.puff(e.x, e.y - 5, e.crit ? 7 : 3, ['#fff', '#ffe3b0', '#ff8a7a'], e.crit ? 120 : 80, { a: e.a, cone: 1.4, life: 0.25 });
        if (this.opts.numbers) this.num(e.x, e.y - 14, fmt(Math.max(1, e.dmg)).replace(',', '') + (e.crit ? '!' : ''), e.crit ? '#ffd257' : e.src === 'storm' ? '#a8c8ff' : e.src === 'hit' ? '#fff4e0' : '#ffb99a', e.crit ? 2 : 1, `${e.id}${e.src === 'hit' ? '' : e.src}`, e);
        // No pause and no shake for ordinary hits and kills: with a strong build they come many times a second and read as stutter.
        break;
      }
      case 'dot': if (this.opts.numbers) this.num(e.x + 5, e.y - 10, fmt(Math.max(1, e.dmg)).replace(',', ''), ELCOL[e.el], 1); this.puff(e.x, e.y - 6, 1, ELCOL[e.el], 24, { up: 22 }); break;
      case 'kill': {
        const bi = this.b;
        this.puff(e.x, e.y - 5, e.boss ? 90 : e.elite ? 36 : 14, e.kind === 'skelet' || e.kind === 'wogol' ? ['#fff', '#d8cfe0', '#8d7f9c'] : bi === 1 || bi === 2 ? ['#8dff6a', '#3f8f4a', '#d6ffb0'] : ['#ff6a5a', '#a83244', '#ffd0a0'], e.boss ? 190 : 100, { life: 0.6, g: 90, up: 26 });
        add('poof', 0.28, { x: e.x, y: e.y - 4, r: e.boss ? 34 : e.elite ? 18 : 10 });
        if (e.boss || e.elite) { this.freeze = Math.max(this.freeze, e.boss ? 0.3 : 0.05); this.kick(e.boss ? 7 : 3); }
        break;
      }
      case 'hurt': this.kick(5); this.freeze = Math.max(this.freeze, e.dark ? 0 : 0.05); this.puff(e.x, e.y - 6, 16, ['#ff5a6a', '#ffb0a0', '#a81d3a'], 110, { life: 0.5 }); this.punch = 1; break;
      case 'heal': this.puff(e.x, e.y - 8, 10, ['#ff8aa0', '#fff'], 30, { up: 40, life: 0.8 }); break;
      case 'attack': add('swing', e.cls === 'dagger' ? 0.1 : e.cls === 'hammer' ? 0.16 : 0.15, e); break;
      case 'slam': add('wave', 0.26, { x: e.x, y: e.y, r: e.r, c: e.foe ? '#ff9a7a' : '#fff1c0' }); this.puff(e.x, e.y, 12, ['#b9a8c8', '#6d6080'], 90, { life: 0.4 }); this.kick(e.big ? 5 : e.foe ? 2.5 : 1.8); break;
      case 'boom': add('boom', 0.3, { x: e.x, y: e.y, r: e.r, el: e.el }); this.puff(e.x, e.y, 12, e.el === 'poison' ? ['#c6ff6a', '#6fc23a'] : e.el === 'water' ? ['#fff', '#b04be0'] : FLAME, 110, { life: 0.5, glow: true }); this.kick(e.mine ? 1.8 : 3); break;
      case 'burst': add('boom', 0.22, { x: e.x, y: e.y, r: e.r, el: e.el === 'venom' ? 'poison' : e.el }); this.puff(e.x, e.y, 7, e.el === 'ice' ? ['#e8fbff', '#8fdcff'] : e.el === 'venom' ? ['#c6ff6a', '#6fc23a'] : FLAME, 80, { life: 0.35, glow: true }); break;
      case 'steam': add('wave', 0.35, { x: e.x, y: e.y, r: e.r, c: '#e8f4ff' }); this.puff(e.x, e.y, 14, ['#fff', '#c8dcf0'], 70, { up: 20, life: 0.7 }); break;
      case 'bolt': add('bolt', 0.16, { pts: e.pts }); break;
      case 'freeze': this.puff(e.x, e.y - 5, 10, ['#e8fbff', '#8fdcff'], 50, { life: 0.5 }); break;
      case 'block': add('wave', 0.18, { x: e.x, y: e.y - 5, r: 12, c: '#d98bff' }); break;
      case 'shield': for (const [x, y] of e.to) add('beam', 0.3, { x: e.x, y: e.y - 8, x2: x, y2: y - 5, c: '#d98bff' }); break;
      case 'parry': this.puff(e.x, e.y, 6, ['#fff', '#ffe9a8'], 90, { life: 0.25, glow: true }); break;
      case 'fizz': this.puff(e.x, e.y, 3, '#c9b8d8', 34, { life: 0.22 }); break;
      case 'dash': for (let i = 0; i < 4; i++) add('ghost', 0.22 + i * 0.03, { x: e.x + Math.cos(e.a) * i * 12, y: e.y + Math.sin(e.a) * i * 12, wait: i * 0.035 }); this.puff(e.x, e.y, 8, ['#b9a8c8', '#6d6080'], 60, { a: e.a + Math.PI, cone: 1.4, life: 0.35 }); break;
      case 'crate': this.puff(e.x, e.y - 5, 14, ['#c9793a', '#8a4a26', '#5a2e20'], 95, { g: 200, up: 30, life: 0.5 }); break;
      case 'coin': this.puff(e.x, e.y - 8, 2, ['#ffe28a', '#ffb52e'], 40, { life: 0.3, glow: true }); break;
      case 'chest': this.puff(e.x, e.y - 8, 26, ['#ffe28a', '#ffb52e', '#fff'], 90, { up: 40, g: 120, life: 0.8, glow: true }); break;
      case 'sconce': this.puff(e.x, e.y - 6, 22, FLAME, 60, { up: 30, life: 0.7, glow: true }); add('wave', 0.4, { x: run.p.x, y: run.p.y, r: 30, c: '#ffd257' }); break;
      case 'blaze': this.puff(e.x, e.y - 10, 60, FLAME, 130, { up: 50, life: 1, glow: true }); add('wave', 0.7, { x: e.x, y: e.y, r: 120, c: '#ffd257' }); this.kick(3); break;
      case 'trial': this.puff(e.x, e.y - 10, 24, FLAME, 70, { up: 40, life: 0.7, glow: true }); add('wave', 0.4, { x: e.x, y: e.y, r: 50, c: '#ff9a3c' }); this.kick(2); break;
      case 'clean': this.num(e.x, e.y - 24, `+${e.s}`, '#ffd257', 2); this.puff(e.x - run.p.face * 7, e.y - 8, 12, FLAME, 40, { up: 40, life: 0.6, glow: true }); break;
      case 'escape': this.puff(e.x, e.y, 22, ['#b9a8c8', '#6d6080', '#ffd257'], 80, { up: 20, g: 120, life: 0.6 }); break;
      case 'bounce': this.puff(e.x, e.y, e.mine ? 3 : 5, ['#fff', '#d8cfe0'], 60, { life: 0.22 }); break;
      case 'flood': add('flood', 0.4, { el: this.biome.lava ? 'fire' : 'water' }); this.kick(4); break;
      case 'gaze': add('gaze', 0.22, { x: e.x, y: e.y, a: e.a, len: e.len }); this.kick(1); break;
      case 'lastlight': this.kick(7); this.freeze = Math.max(this.freeze, 0.2); add('wave', 0.8, { x: e.x, y: e.y, r: 180, c: '#ff5a1e' }); this.puff(e.x, e.y - 14, 70, FLAME, 190, { life: 1, glow: true }); break;
      case 'spawn': add('rune', e.boss ? 1.3 : 0.75, { x: e.x, y: e.y, r: e.boss ? 22 : 9 }); break;
      case 'appear': this.puff(e.x, e.y, 10, ['#b04be0', '#5a2a80', '#e8b0ff'], 60, { up: 16, life: 0.5 }); break;
      case 'blink': this.puff(e.x, e.y - 5, 12, ['#ff6a5a', '#a83244', '#ffd0a0'], 60, { life: 0.35 }); break;
      case 'burrow': case 'surface': this.puff(e.x, e.y, 12, ['#fff', '#b04be0', '#5a2a80'], 70, { up: 26, g: 140, life: 0.5 }); break;
      case 'thud': this.kick(4); this.puff(e.x, e.y, 16, ['#b9a8c8', '#6d6080'], 100, { life: 0.5 }); break;
      case 'rage': case 'split': this.kick(6); add('wave', 0.5, { x: e.x, y: e.y, r: 70, c: '#ff5a6a' }); this.puff(e.x, e.y - 8, 40, ['#ff5a6a', '#ffb0a0'], 150, { life: 0.7 }); this.freeze = Math.max(this.freeze, 0.12); break;
      case 'ward': add('wave', 0.4, { x: e.x, y: e.y - 5, r: 16, c: '#8fdcff' }); break;
      case 'wardbreak': add('wave', 0.35, { x: e.x, y: e.y - 5, r: 30, c: '#8fdcff' }); this.puff(e.x, e.y - 5, 18, ['#fff', '#8fdcff'], 110, { life: 0.5 }); this.kick(2); break;
      case 'revive': add('wave', 0.8, { x: e.x, y: e.y, r: 90, c: '#ffd257' }); this.puff(e.x, e.y, 50, FLAME, 140, { life: 1, glow: true }); this.kick(5); this.freeze = 0.25; break;
      case 'gates': this.gateT = 0; if (e.shut) this.kick(1.5); break;
      case 'stairs': this.puff(e.x, e.y, 20, ['#ffe28a', '#fff'], 60, { up: 30, life: 0.8, glow: true }); break;
      case 'mimic': this.kick(4); this.puff(e.x, e.y, 20, ['#c9793a', '#ff5a6a'], 100); break;
      case 'bossdown': add('wave', 0.9, { x: run.p.x, y: run.p.y, r: 160, c: '#ffd257' }); break;
      default:
    }
    if (this.fx.length > 90) this.fx.splice(0, this.fx.length - 90);
  }
  // Several hits on the same foe within a moment become one number, else they print over each other.
  num(x, y, s, c, size, key = '', e = null) {
    const o = key && this.nums.find((n) => n.key === key && n.t < 0.16);
    if (o) { o.sum += e.dmg; o.crit ||= e.crit; o.s = fmt(Math.max(1, o.sum)).replace(',', '') + (o.crit ? '!' : ''); if (e.crit) { o.c = c; o.size = 2; } return; }
    if (this.nums.length > 34) this.nums.shift(); this.nums.push({ x: x + (Math.random() - 0.5) * 9, y, s, c, size, t: 0, vx: (Math.random() - 0.5) * 16, key, sum: e?.dmg || 0, crit: !!e?.crit }); }

  update(run, dt, mouse) {
    this.t += dt; this.gateT = Math.min(1, this.gateT + dt * 5); this.shake = Math.max(0, this.shake - dt * 22); this.punch = Math.max(0, this.punch - dt * 3);
    for (const p of this.parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy = p.vy * k + p.g * dt; }
    if (this.parts.some((p) => p.t > p.life)) this.parts = this.parts.filter((p) => p.t <= p.life);
    // Something always drifts through the air, and it is different in every area.
    const air = AIR[this.biome?.air];
    if (air && dt && this.parts.length < 300) for (let n = air[1] * dt * 60; n > 0; n--) if (Math.random() < n) {
      const kind = this.biome.air, X = this.cam.x + Math.random() * this.w, Y = this.cam.y + Math.random() * this.h, o = { x: X, y: Y, vx: 0, vy: 0, g: 0, t: 0, life: 2.6, c: air[0], s: 1, drag: 0 };
      if (kind === 'snow') { o.vx = -14 - Math.random() * 12; o.vy = 22 + Math.random() * 20; o.s = Math.random() < 0.3 ? 2 : 1; } else if (kind === 'embers') { o.vx = (Math.random() - 0.5) * 16; o.vy = -18 - Math.random() * 26; o.c = FLAME[Math.floor(Math.random() * 4)]; } else if (kind === 'leaves') { o.vx = 10 + Math.random() * 12; o.vy = 8 + Math.random() * 10; o.s = 2; o.c = Math.random() < 0.5 ? '#9ac04a' : '#d8c04a'; } else if (kind === 'drips') { o.vy = 150; o.life = 0.3; o.s = 1; } else if (kind === 'sand') { o.vx = 34 + Math.random() * 30; o.vy = 4; o.life = 1.6; } else { o.vx = (Math.random() - 0.5) * 8; o.vy = -4 - Math.random() * 6; }
      this.parts.push(o);
    }
    for (const n of this.nums) { n.t += dt; n.y -= dt * 34 * Math.max(0.1, 1 - n.t * 1.6); n.x += n.vx * dt; }
    this.nums = this.nums.filter((n) => n.t < 0.7);
    for (const f of this.fx) { if (f.wait > 0) f.wait -= dt; else f.t += dt; }
    this.fx = this.fx.filter((f) => f.t < f.life);
    const d = run.discovered; for (const [id, a] of this.fade) if (a > 0 && d.has(id)) this.fade.set(id, Math.max(0, a - dt * 4));
    // The camera follows the hero and leans a little toward the mouse. In a boss fight it also leans toward the boss,
    // so that its warnings are on the screen.
    const p = run.p, near = (v, m) => Math.max(-m, Math.min(m, v));
    let lx = mouse ? near(mouse.x * 0.16, 34) : 0, ly = mouse ? near(mouse.y * 0.16, 24) : 0;
    const big = run.foes.filter((f) => f.boss && !f.dead);
    if (big.length) {
      const mid = (k) => big.reduce((a, f) => a + f[k], 0) / big.length;
      lx = lx * 0.4 + near((mid('x') - p.x) * 0.45, this.w * 0.24); ly = ly * 0.4 + near((mid('y') - 16 - p.y) * 0.5, this.h * 0.27);
    }
    const k = 1 - Math.exp(-(big.length ? 3 : 5) * dt);
    this.lead.x += (lx - this.lead.x) * k; this.lead.y += (ly - this.lead.y) * k;
    const tx = p.x + this.lead.x - this.w / 2 + (this.offX || 0), ty = p.y + this.lead.y - this.h / 2 + (this.offY || 0);
    const q = this.snap ? 1 : 1 - Math.exp(-11 * dt); this.snap = false;
    this.cam.x += (tx - this.cam.x) * q; this.cam.y += (ty - this.cam.y) * q;
  }

  // ------------------------------------------------------------ one frame
  draw(run) {
    if (this.map !== run.map) this.paint(run);
    const c = this.ctx, p = run.p, t = this.t;
    const sh = this.shake, cxf = this.cam.x + (sh ? Math.sin(t * 91) * sh * 0.6 : 0), cyf = this.cam.y + (sh ? Math.cos(t * 77) * sh * 0.6 : 0);
    // Rounded together with the hero, so the hero stands still on the screen while the floor glides past.
    const cx = snap(p.x) - snap(p.x - cxf), cy = snap(p.y) - snap(p.y - cyf), Z = this.Z;
    c.setTransform(Z, 0, 0, Z, 0, 0); c.globalAlpha = 1;
    c.fillStyle = this.biome.fog; c.fillRect(0, 0, this.w, this.h);
    c.translate(-cx, -cy);
    const vis = (x, y, m = 40) => x > cx - m && y > cy - m && x < cx + this.w + m && y < cy + this.h + m;
    const blit = (img) => { const sx = Math.max(0, cx), sy = Math.max(0, cy), w = Math.min(img.width - sx, this.w + Math.min(0, cx) + 1), h = Math.min(img.height - sy, this.h + Math.min(0, cy) + 1); if (w > 0 && h > 0) c.drawImage(img, sx, sy, w, h, sx, sy, w, h); };
    blit(this.ground);
    const sp = (run.time / 1.4) % 2, sf = sp < 1 ? (sp > 0.8 ? 1 : 0) : sp < 1.12 ? 2 : 3;
    for (const [x, y] of this.spikes) if (vis(x, y)) tile(c, `t${this.b}_floor_spikes`, x, y, sf);
    for (const z of run.zones) if (z.kind === 'puddle') this.puddle(c, z);
    for (const pr of run.map.props) if (pr.kind === 'stairs' && vis(pr.x, pr.y)) this.stairs(c, pr);
    for (const f of this.fx) if (f.k === 'rune') this.rune(c, f);
    this.gates(c, run);
    for (const z of run.zones) if (z.dry) this.flood(c, z);

    // Everything that stands, back to front.
    const list = [];
    for (const [x, y] of this.columns) if (vis(x, y, 60)) list.push([y - 2, () => { stand(c, `t${this.b}_column`, 0, x, y + 3); }]);
    for (const pr of run.map.props) if (pr.kind !== 'stairs' && vis(pr.x, pr.y)) list.push([pr.kind === 'sconce' ? pr.y - 14 : pr.y, () => this.prop(c, pr, run)]);
    for (const f of run.foes) if (!f.hidden && vis(f.x, f.y, 60)) list.push([f.y + (f.air ? 40 : 0), () => this.foe(c, f, run)]);
    for (const q of run.coins) if (vis(q.x, q.y)) list.push([q.y, () => this.coin(c, q)]);
    list.push([p.y, () => this.hero(c, run)]);
    for (const f of this.fx) if (f.k === 'ghost' && !(f.wait > 0)) list.push([f.y - 1, () => stand(c, `${this.look}_run`, 1, f.x, f.y + 5, { flip: p.face < 0, img: tint('#8fb4ff'), alpha: 0.45 * (1 - f.t / f.life) })]);
    list.sort((a, b) => a[0] - b[0]);
    for (const [, fn] of list) fn();
    // Whoever stands behind a column, a brazier or somebody else still shows through: you always see yourself and what aims at you.
    const hides = [...this.columns.map(([x, y]) => [x, y, 9, 34]), ...run.map.props.filter((q) => q.kind === 'brazier').map((q) => [q.x, q.y + 12, 16, 40])];
    const covered = (x, y) => hides.some(([X, Y, w, h]) => Y - 2 > y && Math.abs(X - x) < w + 4 && Y - h < y);
    for (const f of run.foes) if (!f.hidden && !f.air && vis(f.x, f.y) && covered(f.x, f.y)) { c.globalAlpha = 0.5; this.foe(c, f, run, 0.5); c.globalAlpha = 1; }
    if (covered(p.x, p.y) || run.foes.some((f) => !f.hidden && f.y > p.y && f.y - p.y < 22 + f.r && Math.abs(f.x - p.x) < f.r + 7)) stand(c, `${this.look}_${p.moving ? 'run' : 'idle'}`, t * (p.moving ? 11 : 6), p.x, p.y + 5, { flip: p.face < 0, alpha: 0.6 });
    blit(this.over);
    this.fogRooms(c, run);
    // The light map lies on the floor's own grid, so its pixels do not swim while the camera moves.
    const gx = Math.floor(cx / 2) * 2, gy = Math.floor(cy / 2) * 2;
    this.lighting(run, gx, gy);
    c.setTransform(Z, 0, 0, Z, 0, 0); c.globalCompositeOperation = 'multiply';
    c.drawImage(this.lc, gx - cx, gy - cy, this.lc.width * 2, this.lc.height * 2);
    c.globalCompositeOperation = 'source-over'; c.translate(-cx, -cy);

    // Things that glow or warn are drawn over the darkness.
    for (const f of run.foes) if (f.tele && !f.hidden) this.tele(c, f); else if (f.lane && f.state === 'act') this.lane(c, f.lane);
    for (const z of run.zones) if (z.kind !== 'puddle' && !z.dry) this.zone(c, z); else if (z.dry) this.flood(c, z, true);
    for (const f of run.foes) if (f.beam) this.beams(c, f); else if (f.breath) this.breath(c, f);
    for (const s of run.shots) { c.globalAlpha = s.kind !== 'arrow' && Math.hypot(s.x - p.x, s.y - p.y) < 17 ? 0.45 : 1; this.shot(c, s); } c.globalAlpha = 1;
    for (const b of run.bullets) this.bullet(c, b);
    for (const f of this.fx) this.effect(c, f, run);
    for (const q of this.parts) { c.fillStyle = q.c; c.globalAlpha = Math.min(1, (1 - q.t / q.life) * 2); c.fillRect(snap(q.x), snap(q.y), q.s, q.s); }
    c.globalAlpha = 1;
    if (run.boon('friend')) for (let i = 0; i < run.boon('friend'); i++) { const q = run.friendPos(i); stand(c, 'skull', 0, q.x, q.y + 4); }
    for (const n of this.nums) { c.globalAlpha = n.t > 0.5 ? (0.7 - n.t) / 0.2 : 1; text(c, n.s, n.x, n.y - (n.t < 0.08 ? 0 : 0), n.c, n.size === 2 && n.t < 0.04 ? 3 : n.size); }
    c.globalAlpha = 1;
    c.setTransform(Z, 0, 0, Z, 0, 0);
    if (this.punch > 0) { c.fillStyle = `rgba(200,20,50,${this.punch * 0.22})`; c.fillRect(0, 0, this.w, this.h); }
  }

  lighting(run, cx, cy) {
    const x = this.lx, p = run.p, t = this.t, boss = run.fight?.room.type === 'boss';
    const [r, g, b] = this.biome.ambient, dark = boss && run.foes.some((f) => f.last), k = dark ? 0.45 : boss ? 2.3 : this.home ? 3.2 : 1.3;
    x.imageSmoothingEnabled = true; x.globalCompositeOperation = 'source-over'; x.fillStyle = `rgb(${r * k},${g * k},${b * k})`; x.fillRect(0, 0, this.lc.width, this.lc.height);
    x.globalCompositeOperation = 'lighter';
    const put = (wx, wy, rad, col, a = 1) => { const X = (wx - cx) / 2, Y = (wy - cy) / 2, R = rad / 2; if (X + R < 0 || Y + R < 0 || X - R > this.lc.width || Y - R > this.lc.height) return; x.globalAlpha = a; x.drawImage(light(col), X - R, Y - R, R * 2, R * 2); };
    const full = run.torch / run.torchMax, low = run.torch < 10 ? 0.5 + run.torch / 20 : 1;
    const flick = 1 + Math.sin(t * 11) * 0.018 + Math.sin(t * 23.7) * 0.014 + (run.torch < 10 && run.torch > 0 ? Math.sin(t * 34) * 0.05 : 0);
    const rad = run.torch > 0 ? run.kit.light * 2.15 * (0.72 + 0.28 * Math.min(1, full * 1.6)) * low * flick : 54;
    put(p.x, p.y - 6, rad, run.torch > 0 ? '255,206,140' : '96,104,170');
    if (run.torch > 0) put(p.x, p.y - 6, rad * 0.55, '150,100,50');
    for (const pr of run.map.props) {
      if (pr.kind === 'brazier') { if (run.discovered.has(pr.room)) put(pr.x, pr.y - 8, pr.fill ? 60 + 90 * pr.fill + Math.sin(t * 9) * 4 : 34 + Math.sin(t * 3) * 4, pr.fill ? '255,170,80' : '120,90,150'); } else if (pr.kind === 'sconce' && dark) continue; else if (pr.kind === 'sconce' && pr.lit && run.discovered.has(pr.room)) put(pr.x, pr.y + 4, 74 + Math.sin(t * 9 + pr.x) * 3, '240,150,70');
      else if (pr.kind === 'sconce' && pr.fuel && run.discovered.has(pr.room)) put(pr.x, pr.y, 26 + Math.sin(t * 3) * 4, '110,90,160');
      else if (pr.kind === 'angel') put(pr.x, pr.y - 6, pr.used ? 30 : 74, '190,200,255', pr.used ? 0.5 : 1);
      else if (pr.kind === 'shop') put(pr.x, pr.y, 70, '220,170,100');
      else if (pr.kind === 'chest' && !pr.used) put(pr.x, pr.y, 44, '200,150,60');
      else if (pr.kind === 'stairs' && pr.open) put(pr.x, pr.y, 64 + Math.sin(t * 4) * 4, '230,210,130');
    }
    for (const q of run.bullets) put(q.x, q.y, 20, q.kind === 'fire' ? '220,110,40' : '130,130,150');
    for (const s of run.shots) if (s.kind === 'bolt') put(s.x, s.y, 44, s.el === 'ice' ? '90,170,230' : s.el === 'venom' ? '110,190,60' : '240,130,50');
    for (const f of this.fx) if (f.k === 'boom' || f.k === 'bolt') put(f.x ?? f.pts[0][0], f.y ?? f.pts[0][1], (f.r || 40) * 2.4 * (1 - f.t / f.life) + 10, f.k === 'bolt' ? '150,180,255' : '230,130,60');
    for (const f of run.foes) { if (f.burnT > 0) put(f.x, f.y, 40, '220,110,40'); if (f.boss) put(f.x, f.y, 110, this.biome.lava ? '230,90,50' : '120,110,130'); if (f.kind === 'thief') put(f.x, f.y - 4, 90, '240,160,80'); if (f.d.glow) put(f.x, f.y - 4, 46, f.d.glow); if (f.beam) for (let i = 0; i < f.beam.n; i++) for (let d = 20; d < 200; d += 34) put(f.x + Math.cos(f.beam.a + (i * TAU) / f.beam.n) * d, f.y + Math.sin(f.beam.a + (i * TAU) / f.beam.n) * d, 34, '230,110,40'); }
    for (const [X, Y] of this.pools || []) put(X, Y, 30, '190,70,20', 0.8);
    x.globalAlpha = 1;
  }
  fogRooms(c, run) {
    c.fillStyle = this.biome.fog;
    for (const r of run.map.rooms) { const a = this.fade.get(r.id); if (a > 0) { c.globalAlpha = a; c.fillRect(r.x * 16 - 8, (r.y - 2) * 16, r.w * 16 + 16, (r.h + 3) * 16); } }
    for (const h of run.map.halls) { const a = Math.min(this.fade.get(h.a), this.fade.get(h.b)); if (a > 0) { c.globalAlpha = a; c.fillRect(h.x * 16 - 4, h.y * 16 - 20, h.w * 16 + 8, h.h * 16 + 28); } }
    c.globalAlpha = 1;
  }

  // ------------------------------------------------------------ pieces
  shadow(c, x, y, r, a = 0.35) { c.fillStyle = `rgba(0,0,0,${a})`; disc(c, x, y, r, 0.42); }
  hero(c, run) {
    const p = run.p, t = this.t, dash = p.dashT > 0;
    this.shadow(c, p.x, p.y + 4, 6);
    const blink = p.safe > 0 && !dash && run.time > 1 && Math.floor(t * 18) % 2 === 0 && p.safe < BASE.hurtTime;
    const w = WEAPONS[p.weapon], prog = p.swing > 0 ? 1 - p.swing / p.swingT : 1;
    const behind = Math.sin(p.aim) < -0.25;
    const arm = () => { if (!dash) this.weaponIn(c, w, p, prog); };
    if (behind) arm();
    if (!blink) stand(c, `${this.look}_${dash ? 'run' : p.hurtPose ? 'hit' : p.moving ? 'run' : 'idle'}`, t * (p.moving ? 11 : 6), p.x, p.y + 5, { flip: p.face < 0 });
    if (!behind) arm();
    // The torch in the other hand.
    if (!dash && run.torch > 0) stand(c, 'torch', t * 10, p.x - p.face * 7, p.y + 1);
    if (p.ward) { c.fillStyle = 'rgba(143,220,255,.75)'; ring(c, p.x, p.y - 6, 13 + Math.sin(t * 4) * 0.7, 1, 3, t * 6); }
  }
  weaponIn(c, w, p, prog) {
    const f = frameOf(w.spr); if (!f) return;
    const cls = w.cls, a = p.aim;
    if ((cls === 'axe') && this.axeOut) return;
    let ang = a + Math.PI / 2, off = 5, hx = p.x + Math.cos(a) * 3, hy = p.y - 2 + Math.sin(a) * 3;
    const ease = 1 - (1 - prog) ** 3;
    if (cls === 'sword' || cls === 'dagger' || cls === 'axe') ang += p.swingDir * (prog < 1 ? -1.5 + 3 * ease : 1.15);
    else if (cls === 'hammer') ang += p.swingDir * (prog < 0.5 ? -1.9 : prog < 1 ? 0.4 : -1.1);
    else if (cls === 'spear') off = prog < 1 ? 5 + Math.sin(prog * Math.PI) * 16 : 2;
    c.save(); c.translate(snap(hx), snap(hy)); c.rotate(ang);
    if (cls === 'bow') { c.rotate(-Math.PI / 2); c.translate(6, 0); c.drawImage(sheet.img, f[0], f[1], f[2], f[3], -f[2] / 2, -f[3] / 2, f[2], f[3]); } else c.drawImage(sheet.img, f[0], f[1], f[2], f[3], -f[2] / 2, -f[3] - off + 4, f[2], f[3]);
    c.restore();
  }
  foe(c, f, run, see = 1) {
    const d = f.d, t = this.t + f.id * 0.37;
    const scale = (d.scale || 1) * (f.small ? 0.75 : 1) * (f.elite ? 1.25 : 1), ghost = (f.kind === 'mirage' ? 0.72 : 1) * see;
    const winding = f.state === 'wind', k = winding ? f.t / f.windT : 0;
    let img = sheet.img;
    if (f.flash > 0) img = tint('#ffffff'); else if (winding && k > 0.55 && Math.floor(this.t * 20) % 2) img = tint('#ffffff', 0.55); else if (f.frozen > 0) img = tint('#8fdcff', 0.62); else if (f.chill > 0) img = tint('#8fdcff', 0.28); else if (f.venomT > 0 && Math.floor(t * 4) % 3 === 0) img = tint('#9be64a', 0.35);
    const air = f.air || 0, fly = d.fly ? 7 + Math.sin(t * 9) * 2 : 0;
    if (see === 1) this.shadow(c, f.x, f.y + f.r - 1, f.r + 1 + (f.boss ? 4 : 0) - air * 0.12, 0.35);
    const mimic = f.kind === 'mimic', name = mimic ? 'chest_mimic_open' : d.spr === 'skull' ? 'skull' : `${f.spr || d.spr}_${f.moving || air ? 'run' : 'idle'}`;
    const frame = mimic ? (Math.floor(t * 7) % 2) + 1 : f.frozen > 0 && !f.boss ? 0 : t * (f.moving ? 10 : 6);
    const shake = winding && k > 0.3 ? Math.round(Math.sin(this.t * 60)) : 0;
    const squash = winding ? 1 - k * 0.12 : f.state === 'tired' ? 0.92 + Math.sin(this.t * 5) * 0.03 : 1;
    const X = f.x + shake, Y = f.y + f.r - air - fly, o = { flip: f.face < 0, scale, sy: squash, alpha: ghost };
    if (f.elite || f.shield > 0 || f.kind === 'cinder') { const col = tint(f.shield > 0 ? '#d98bff' : '#ffc14d'); for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) stand(c, name, frame, X + ox, Y + oy, { ...o, img: col }); }
    stand(c, name, frame, X, Y, { ...o, img });
    if (f.kind === 'thief') { stand(c, 'torch', this.t * 10, X + f.face * 7, Y - 3); c.fillStyle = '#120a18'; c.fillRect(snap(X - 7), snap(Y) + 3, 14, 3); c.fillStyle = '#ffd257'; c.fillRect(snap(X - 6), snap(Y) + 4, Math.max(0, 12 * Math.min(1, (f.left ?? 9) / run.kit.thief)), 1); }
    if (d.guard && f.state === 'move' && !(f.stun > 0)) { c.fillStyle = 'rgba(190,225,255,.85)'; sector(c, f.x, f.y - 3, 10, 12, Math.atan2(run.p.y - f.y, run.p.x - f.x), 0.95); }
    const top = Y - (frameOf(name, frame)?.[3] || 16) * scale;
    if (f.burnT > 0) for (let i = 0; i < 2; i++) { c.fillStyle = FLAME[(Math.floor(this.t * 12) + i) % 4]; c.fillRect(snap(f.x + Math.sin(t * 9 + i * 3) * f.r), snap(f.y - ((t * 20 + i * 7) % 14)), 2, 2); }
    if (f.state === 'tired' || f.stun > 0) for (let i = 0; i < 3; i++) { const a = this.t * 5 + (i * TAU) / 3; c.fillStyle = '#ffe28a'; c.fillRect(snap(f.x + Math.cos(a) * 7), snap(top + 2 + Math.sin(a) * 2), 2, 2); }
    if (!f.boss && f.hp < f.max) { const w = f.elite ? 18 : 12; c.fillStyle = '#120a18'; c.fillRect(snap(f.x - w / 2) - 1, snap(top) - 4, w + 2, 4); c.fillStyle = f.elite ? '#ffc14d' : '#ff5a6a'; c.fillRect(snap(f.x - w / 2), snap(top) - 3, Math.max(1, Math.round((w * f.hp) / f.max)), 2); }
    void run; void FOES;
  }
  prop(c, pr, run) {
    const t = this.t;
    if (pr.kind === 'crate') { this.shadow(c, pr.x, pr.y + 5, 7, 0.3); stand(c, 'crate', 0, pr.x, pr.y + 6); return; }
    if (pr.kind === 'sconce') {
      if (pr.lit) { stand(c, 'torch', t * 10 + pr.x, pr.x, pr.y + 1); if (Math.random() < 0.02) this.puff(pr.x, pr.y - 12, 1, FLAME, 8, { up: 16, life: 0.8, drag: 0 }); } else { const f = frameOf('torch'); c.drawImage(sheet.img, f[0], f[1] + 9, f[2], 7, pr.x - 8, pr.y - 6, 16, 7); if (Math.floor(t * 2) % 2) { c.fillStyle = '#8d7f9c'; c.fillRect(pr.x, pr.y - 9 - (Math.floor(t * 6) % 4), 1, 1); } }
      return;
    }
    if (pr.kind === 'brazier') {
      this.shadow(c, pr.x, pr.y + 9, 14, 0.35); stand(c, 'pot', 0, pr.x, pr.y + 12, { scale: 2 });
      const f = pr.fill || 0;
      if (f) { stand(c, 'torch', t * 10, pr.x, pr.y - 3, { scale: 1 + f }); if (Math.random() < 0.1 + f * 0.25) this.puff(pr.x + (Math.random() - 0.5) * 10, pr.y - 12, 1, FLAME, 8, { up: 22, life: 0.8, drag: 0 }); } else { c.fillStyle = 'rgba(255,210,87,.75)'; ring(c, pr.x, pr.y + 6, 19, 0.5, 3, t * 4); }
      return;
    }
    if (pr.kind === 'chest') { this.shadow(c, pr.x, pr.y + 7, 8, 0.3); stand(c, pr.used ? 'chest_empty_open' : 'chest_full_open', pr.used ? 2 : 0, pr.x, pr.y + 8, { scale: pr.mythic ? 2 : 1, img: pr.mythic && !pr.used && Math.floor(t * 3) % 2 ? tint('#ff6ab0', 0.3) : sheet.img }); return; }
    if (pr.kind === 'angel') { const y = pr.y + Math.sin(t * 2.2) * 2; this.shadow(c, pr.x, pr.y + 9, 6 , 0.3); if (!pr.used) { c.fillStyle = 'rgba(200,215,255,.8)'; ring(c, pr.x, pr.y + 8, 13, 0.45, 3, t * 4); } stand(c, 'angel_idle', t * 6, pr.x, y + 4, { flip: run.p.x < pr.x, alpha: pr.used ? 0.55 : 1 }); return; }
    if (pr.kind === 'shop') { this.shadow(c, pr.x, pr.y + 7, 7, 0.3); stand(c, 'doc_idle', t * 5, pr.x, pr.y + 7, { flip: run.p.x < pr.x }); stand(c, 'crate', 0, pr.x + 18, pr.y + 8); stand(c, 'flask_big_red', 0, pr.x + 18, pr.y - 9); stand(c, 'flask_big_yellow', 0, pr.x - 16, pr.y + 9); }
  }
  stairs(c, pr) {
    const X = pr.x - 8, Y = pr.y - 8;
    c.fillStyle = pr.open ? '#ffe28a' : '#120a18'; c.fillRect(X - 1, Y - 1, 18, 18);
    tile(c, `t${this.b}_floor_stairs`, X, Y);
    if (!pr.open) { c.fillStyle = 'rgba(10,6,16,.55)'; c.fillRect(X, Y, 16, 16); c.fillStyle = '#8d7f9c'; for (let i = 1; i < 16; i += 4) c.fillRect(X + i, Y, 1, 16); c.fillStyle = '#5c5170'; c.fillRect(X, Y + 5, 16, 1); c.fillRect(X, Y + 11, 16, 1); } else if (Math.random() < 0.08) this.puff(pr.x + (Math.random() - 0.5) * 12, pr.y, 1, ['#ffe28a', '#fff'], 4, { up: 18, life: 0.9, drag: 0 });
  }
  gates(c, run) {
    // Iron spikes in the doorways while a fight is on.
    if (!run.gates.size) return;
    const h = Math.round(13 * this.gateT);
    for (const k of run.gates) {
      const X = (k % run.map.w) * 16, Y = Math.floor(k / run.map.w) * 16;
      c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(X, Y + 11, 16, 4);
      for (let i = 0; i < 4; i++) { const x = X + 1 + i * 4; c.fillStyle = '#1a1426'; c.fillRect(x - 1, Y + 13 - h, 4, h); c.fillStyle = '#9a8fb0'; c.fillRect(x, Y + 13 - h, 1, h); c.fillStyle = '#5c5170'; c.fillRect(x + 1, Y + 14 - h, 1, h - 1); c.fillStyle = '#e8e0f4'; c.fillRect(x, Y + 12 - h, 1, 2); }
    }
  }
  coin(c, q) {
    const hop = q.t < 0.35 ? Math.sin((q.t / 0.35) * Math.PI) * 8 : 0;
    if (q.kind === 'coin') stand(c, 'coin', this.t * 9 + q.x, q.x, q.y + 3 - hop); else stand(c, 'ui_heart_full', 0, q.x, q.y + 6 - hop + Math.sin(this.t * 4));
  }
  puddle(c, z) {
    const a = Math.min(1, z.t * 2) * Math.min(1, (z.t0 - z.t) * 6 + 0.2), fire = z.el === 'fire';
    c.globalAlpha = 0.55 * a; c.fillStyle = fire ? '#c2401e' : '#4f9a34'; disc(c, z.x, z.y, z.r, 0.8);
    c.globalAlpha = 0.8 * a; c.fillStyle = fire ? (this.biome.lava ? '#fff0b0' : '#ffb03c') : '#a6e84e'; ring(c, z.x, z.y, z.r, 0.8);
    for (let i = 0; i < 4; i++) { const k = (this.t * 0.9 + i * 0.27 + z.x) % 1; c.fillRect(snap(z.x + Math.sin(i * 2.4 + z.y) * z.r * 0.6), snap(z.y + Math.cos(i * 1.9) * z.r * 0.45 - k * (fire ? 9 : 3)), 2, k < 0.6 ? 2 : 1); }
    c.globalAlpha = 1;
  }
  rune(c, f) {
    const k = f.t / f.life; c.fillStyle = `rgba(176,75,224,${0.25 + 0.35 * k})`; disc(c, f.x, f.y + 3, f.r * k, 0.5);
    c.fillStyle = '#e8b0ff'; ring(c, f.x, f.y + 3, f.r * (1.5 - k * 0.5), 0.5, 3, this.t * 14);
  }
  // Warnings are red. On the red floor of Hell they are pale instead.
  warn(a) { return this.biome.lava ? `rgba(255,244,214,${a})` : `rgba(255,70,60,${a})`; }
  lane(c, L) {
    c.save(); c.translate(snap(L.x), snap(L.y)); c.rotate(L.a);
    c.fillStyle = this.warn(0.2); c.fillRect(0, -L.w / 2, L.len, L.w); c.fillStyle = '#fff0d0'; c.fillRect(0, -L.w / 2, L.len, 1); c.fillRect(0, L.w / 2 - 1, L.len, 1);
    c.restore();
  }
  // Shapes on the floor that show where an attack will land.
  tele(c, f) {
    const T = f.tele, k = Math.min(1, f.t / f.windT), hot = k > 0.8;
    const pale = this.biome.lava, line = hot ? (pale ? '#ffffff' : '#fff0d0') : pale ? '#ffe9b0' : '#ff5a4a', fill = this.warn((pale ? 0.17 : 0.13) + 0.12 * k);
    if (T.k === 'circle') { c.fillStyle = fill; disc(c, f.x, f.y, T.r); c.fillStyle = this.warn(0.25); disc(c, f.x, f.y, T.r * k); c.fillStyle = line; ring(c, f.x, f.y, T.r); } else if (T.k === 'cone') { c.fillStyle = fill; sector(c, f.x, f.y - 1, 4, T.r, T.a, T.w / 2 + 0.25); c.fillStyle = hot ? 'rgba(255,240,208,.8)' : this.warn(0.65); sector(c, f.x, f.y - 1, T.r - 1, T.r, T.a, T.w / 2 + 0.25); } else if (T.k === 'line') {
      c.save(); c.translate(snap(f.x), snap(f.y)); c.rotate(T.a);
      c.fillStyle = fill; c.fillRect(0, -T.w / 2, T.len, T.w); c.fillStyle = this.warn(0.25); c.fillRect(0, -T.w / 2, T.len * k, T.w);
      c.fillStyle = line; c.globalAlpha = 0.8; c.fillRect(0, -T.w / 2, T.len, 1); c.fillRect(0, T.w / 2 - 1, T.len, 1);
      for (let i = 14; i < T.len; i += 18) { c.fillRect(i, -2, 2, 1); c.fillRect(i + 1, -1, 2, 2); c.fillRect(i, 1, 2, 1); }
      c.restore(); c.globalAlpha = 1;
    } else if (T.k === 'aim') {
      const a0 = T.a ?? f.lastA ?? 0;
      c.fillStyle = line; for (let i = 0; i < T.n; i++) { const a = a0 + (i - (T.n - 1) / 2) * T.spread; for (let r = 10; r < 10 + T.len * k; r += 5) c.fillRect(snap(f.x + Math.cos(a) * r), snap(f.y - 3 + Math.sin(a) * r), 2, 1); }
    } else if (T.k === 'beams') {
      for (let i = 0; i < T.n; i++) { const a = T.a + (i * TAU) / T.n; c.save(); c.translate(snap(f.x), snap(f.y - 4)); c.rotate(a); c.fillStyle = fill; c.fillRect(8, -T.w / 2, T.len, T.w); c.fillStyle = line; for (let r = 10; r < T.len; r += 9) c.fillRect(r + ((this.t * 40) % 9), -1, 4, 2); c.restore(); }
      c.fillStyle = line; for (let i = 0; i < 3; i++) sector(c, f.x, f.y - 4, 26, 28, T.a + (i * TAU) / 3 + T.s * k * 2, 0.4);
    } else if (T.k === 'ring' || T.k === 'cast') {
      c.fillStyle = T.k === 'cast' ? '#d98bff' : line; ring(c, f.x, f.y, T.r * (1.7 - 0.7 * k), 0.8, 3, this.t * 16);
      if (T.k === 'ring') for (let i = 0; i < T.n; i++) { const a = T.a + (i * TAU) / T.n; c.fillRect(snap(f.x + Math.cos(a) * (T.r + 5 * k)), snap(f.y + Math.sin(a) * (T.r + 5 * k)), 2, 2); }
    }
  }
  beams(c, f) {
    const B = f.beam, img = sheet.img, r0 = this.map.rooms.find((r) => r.type === 'boss');
    c.save(); if (r0) { c.beginPath(); c.rect(r0.x * 16, r0.y * 16, r0.w * 16, r0.h * 16); c.clip(); }
    for (let i = 0; i < B.n; i++) {
      c.save(); c.translate(snap(f.x), snap(f.y - 4)); c.rotate(B.a + (i * TAU) / B.n);
      c.globalAlpha = 0.5; c.fillStyle = '#ff6a2a'; c.fillRect(8, -B.w / 2, B.len, B.w); c.globalAlpha = 1;
      for (let r = 8, j = 0; r < B.len; r += 13, j++) { const q = frameOf('beam', Math.floor(this.t * 14 + j) % 3); c.drawImage(img, q[0], q[1], q[2], q[3], r, -8, 16, 16); }
      c.restore();
    }
    c.restore();
  }
  breath(c, f) {
    c.fillStyle = 'rgba(200,250,255,.7)';
    for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 150 * (1 - ((this.t * 0.9 + i * 0.137) % 1)); if (r > 14) { const x = f.x + Math.cos(a + r * 0.012) * r, y = f.y + Math.sin(a + r * 0.012) * r * 0.85; c.fillRect(snap(x), snap(y), r > 60 ? 3 : 2, 1); } }
    ring(c, f.x, f.y, 26 + ((this.t * -30) % 14) + 14, 0.85, 3, -this.t * 8);
  }
  // The flood: the whole hall turns, only the dry squares stay. top: their bright frames, drawn over the dark.
  flood(c, z, top = false) {
    const k = 1 - z.t / z.t0, r = z.room, fire = z.el === 'fire', hot = k > 0.8;
    const dry = (tx, ty) => z.dry.some(([a, b]) => Math.abs(a - tx) <= 1 && Math.abs(b - ty) <= 1);
    if (!top) {
      c.fillStyle = fire ? `rgba(255,90,20,${0.18 + 0.45 * k})` : `rgba(70,190,240,${0.16 + 0.42 * k})`;
      for (let ty = r.y; ty < r.y + r.h; ty++) for (let tx = r.x; tx < r.x + r.w; tx++) if (!dry(tx, ty)) c.fillRect(tx * 16, ty * 16, 16, 16);
      return;
    }
    c.fillStyle = fire ? 'rgba(255,200,90,.6)' : 'rgba(200,245,255,.55)';
    for (let i = 0; i < 40; i++) { const x = (r.x + hash(i, 3) * r.w) * 16, y = (r.y + hash(i, 9) * r.h) * 16; if (!dry(Math.floor(x / 16), Math.floor(y / 16))) c.fillRect(snap(x + Math.sin(this.t * 3 + i) * 4), snap(y), 6, 1); }
    c.fillStyle = hot ? '#ffffff' : '#c6ff6a';
    for (const [a, b] of z.dry) { const X = (a - 1) * 16, Y = (b - 1) * 16, g = Math.round(Math.sin(this.t * 7) + 1); for (const [ox, oy, sx, sy] of [[0, 0, 1, 1], [48, 0, -1, 1], [0, 48, 1, -1], [48, 48, -1, -1]]) { const x = X + ox + sx * g, y = Y + oy + sy * g; c.fillRect(Math.min(x, x + sx * 12), Math.min(y, y + sy * 2), 12, 2); c.fillRect(Math.min(x, x + sx * 2), Math.min(y, y + sy * 12), 2, 12); } }
  }
  zone(c, z) {
    const k = 1 - z.t / z.t0;
    if (z.mine) { stand(c, 'bomb', Math.floor(k * 9) % 3, z.x, z.y + 5); c.fillStyle = 'rgba(255,220,140,.5)'; ring(c, z.x, z.y, z.r, 1, 4, this.t * 8); return; }
    const pois = z.el === 'poison', wat = z.el === 'water', hot = k > 0.8;
    c.fillStyle = pois ? `rgba(150,220,60,${0.14 + 0.12 * k})` : wat ? `rgba(176,75,224,${0.18 + 0.14 * k})` : this.warn(0.14 + 0.14 * k);
    disc(c, z.x, z.y, z.r); disc(c, z.x, z.y, z.r * k);
    c.fillStyle = hot ? '#fff0d0' : pois ? '#c6ff6a' : wat ? '#e8b0ff' : this.biome.lava ? '#ffe9b0' : '#ff5a4a'; ring(c, z.x, z.y, z.r);
    if (wat) for (let i = 0; i < 4; i++) c.fillRect(snap(z.x + Math.sin(i * 2 + this.t * 5) * 9), snap(z.y + Math.cos(i * 3 + this.t * 6) * 5), 2, 2);
    if (z.from) {
      const x = z.from.x + (z.x - z.from.x) * k, y = z.from.y + (z.y - z.from.y) * k - Math.sin(k * Math.PI) * 44;
      if (z.rock) { stand(c, 'skull', 0, x, y + 4, { scale: 2 }); } else { c.fillStyle = '#3f7a28'; disc(c, x, y, 4); c.fillStyle = '#a6e84e'; disc(c, x - 1, y - 1, 2); }
    }
  }
  shot(c, s) {
    const f = s.kind === 'axe' ? frameOf(WEAPONS[this.weaponId]?.spr || 'weapon_throwing_axe') : s.kind === 'arrow' ? frameOf('weapon_arrow') : null;
    if (f) { c.save(); c.translate(snap(s.x), snap(s.y)); c.rotate(s.kind === 'axe' ? s.spin || 0 : s.a + Math.PI / 2); c.drawImage(sheet.img, f[0], f[1], f[2], f[3], -f[2] / 2, -f[3] / 2, f[2], f[3]); c.restore(); if (s.kind === 'axe' && Math.random() < 0.4) this.puff(s.x, s.y, 1, '#d9fbff', 8, { life: 0.2 }); return; }
    if (s.kind === 'disc' || s.kind === 'flask') {
      const q = frameOf(WEAPONS[this.weaponId]?.spr || 'saw', this.t * 22), k = s.kind === 'disc' ? s.r / 7 : 1, y = s.y - (s.up || 0);
      if (s.kind === 'flask') { this.shadow(c, s.x, s.y, 4, 0.3); c.fillStyle = 'rgba(255,240,200,.5)'; ring(c, s.tx, s.ty, s.area, 1, 4, this.t * 6); }
      c.save(); c.translate(snap(s.x), snap(y)); c.rotate(this.t * (s.kind === 'disc' ? 17 : 11)); c.drawImage(sheet.img, q[0], q[1], q[2], q[3], -8 * k, -8 * k, 16 * k, 16 * k); c.restore();
      if (Math.random() < 0.4) this.puff(s.x, y, 1, s.kind === 'disc' ? '#d9fbff' : '#ffe2a0', 8, { life: 0.2 }); return;
    }
    if (s.kind === 'wave') { c.fillStyle = s.el === 'fire' ? 'rgba(255,170,60,.9)' : 'rgba(190,240,255,.85)'; sector(c, s.x - Math.cos(s.a) * 10, s.y - Math.sin(s.a) * 10, 11, 15, s.a, 0.95); c.fillStyle = '#fff'; sector(c, s.x - Math.cos(s.a) * 10, s.y - Math.sin(s.a) * 10, 14, 15, s.a, 0.8); return; }
    if (s.kind === 'skull') { c.fillStyle = '#e8e0f4'; disc(c, s.x, s.y, 2); this.puff(s.x, s.y, 1, '#b9a8c8', 4, { life: 0.2 }); return; }
    const col = s.el === 'ice' ? ['#8fdcff', '#fff'] : s.el === 'venom' ? ['#7fd23a', '#eaffb0'] : ['#ff7a2e', '#fff0a0'];
    c.fillStyle = col[0]; disc(c, s.x, s.y, 4 + Math.sin(this.t * 20) * 0.6); c.fillStyle = col[1]; disc(c, s.x, s.y, 2);
    this.puff(s.x, s.y, 1, col, 14, { life: 0.3, glow: true });
  }
  bullet(c, b) {
    const [hi, lo] = BULLET[b.kind] || BULLET.bone, x = snap(b.x), y = snap(b.y);
    if (b.kind === 'arrow') { const f = frameOf('weapon_arrow'); c.save(); c.translate(x, y); c.rotate(b.a + Math.PI / 2); c.drawImage(tint('#ff6a4a', 0.35), f[0], f[1], f[2], f[3], -f[2] / 2, -f[3] / 2, f[2], f[3]); c.restore(); return; }
    if (b.kind === 'axe') { const f = frameOf('weapon_throwing_axe'); c.save(); c.translate(x, y); c.rotate(this.t * 16); c.drawImage(tint('#ff6a4a', 0.3), f[0], f[1], f[2], f[3], -f[2] / 2, -f[3] / 2, f[2], f[3]); c.restore(); return; }
    if (b.kind === 'skull' || b.kind === 'saw') { const f = frameOf(b.kind, this.t * 18), z = b.kind === 'skull' ? 1.25 : 1.15; c.fillStyle = 'rgba(255,90,74,.35)'; disc(c, x, y, b.r + 3); c.save(); c.translate(x, y); c.rotate(this.t * (b.kind === 'saw' ? 20 : 9)); c.drawImage(tint('#ff6a4a', 0.22), f[0], f[1], f[2], f[3], -8 * z, -8 * z, 16 * z, 16 * z); c.restore(); return; }
    c.fillStyle = '#120a18'; disc(c, x, y, b.r + 1.4); c.fillStyle = lo; disc(c, x, y, b.r + 0.4); c.fillStyle = hi; disc(c, x, y, b.r - 1.2);
    if (b.kind === 'fire' && Math.random() < 0.25) this.puff(x, y, 1, FLAME, 8, { life: 0.3 });
  }
  effect(c, f, run) {
    if (f.wait > 0) return;
    const k = f.t / f.life;
    if (f.k === 'swing') {
      const p = run.p, S = run.S;
      if (f.cls === 'sword' || f.cls === 'dagger') {
        const R = (f.cls === 'sword' ? 27 : 19) * S.reach + 2, half = (f.cls === 'sword' ? 1.15 : 0.75), e = 1 - (1 - k) ** 2, mid = f.a + f.dir * (-half + half * 2 * e) * 0.5;
        c.fillStyle = `rgba(255,255,255,${0.75 * (1 - k)})`; sector(c, p.x, p.y - 2, R - 4 - 3 * (1 - k), R, mid, half * (0.35 + 0.5 * e));
        c.fillStyle = `rgba(255,226,170,${0.4 * (1 - k)})`; sector(c, p.x, p.y - 2, R * 0.55, R - 4, mid, half * (0.3 + 0.4 * e));
      } else if (f.cls === 'spear') { const L = 46 * S.reach; c.save(); c.translate(snap(p.x), snap(p.y - 2)); c.rotate(f.a); c.fillStyle = `rgba(255,255,255,${0.7 * (1 - k)})`; c.fillRect(L * k * 0.5, -1, L * (1 - k * 0.4), 2); c.fillStyle = `rgba(255,226,170,${0.35 * (1 - k)})`; c.fillRect(L * k * 0.6, -4, L * (0.9 - k * 0.5), 8); c.restore(); }
    } else if (f.k === 'wave') { c.fillStyle = f.c; c.globalAlpha = 1 - k; ring(c, f.x, f.y, f.r * (0.4 + 0.6 * Math.sqrt(k))); ring(c, f.x, f.y, f.r * (0.4 + 0.6 * Math.sqrt(k)) - 1); c.globalAlpha = 1; } else if (f.k === 'boom') {
      const r = f.r * Math.sqrt(Math.min(1, k * 1.6 + 0.2)), pal = f.el === 'poison' ? ['#eaffb0', '#7fd23a'] : f.el === 'ice' ? ['#fff', '#58b4ea'] : f.el === 'water' ? ['#fff', '#8a3ab8'] : ['#fff0a0', '#ff6a2a'];
      c.globalAlpha = 0.75 * (1 - k); c.fillStyle = pal[1]; disc(c, f.x, f.y, r); c.fillStyle = pal[0]; if (k < 0.45) disc(c, f.x, f.y, r * (0.8 - k)); ring(c, f.x, f.y, r); c.globalAlpha = 1;
    } else if (f.k === 'poof') { c.globalAlpha = 1 - k; c.fillStyle = '#fff'; if (k < 0.3) disc(c, f.x, f.y, f.r * 0.8); c.fillStyle = '#d8cfe0'; ring(c, f.x, f.y, f.r * (0.6 + k)); c.globalAlpha = 1; } else if (f.k === 'bolt') {
      for (let i = 1; i < f.pts.length; i++) { const [ax, ay] = f.pts[i - 1], [bx, by] = f.pts[i], n = Math.max(2, Math.hypot(bx - ax, by - ay) / 3); let ox = 0, oy = 0; for (let j = 0; j <= n; j++) { if (j % 3 === 0) { ox = (Math.random() - 0.5) * 9; oy = (Math.random() - 0.5) * 9; } c.fillStyle = j % 2 ? '#fff' : '#8fb4ff'; c.fillRect(snap(ax + ((bx - ax) * j) / n + ox), snap(ay - 5 + ((by - ay) * j) / n + oy), 2, 2); } }
    } else if (f.k === 'flood') { const r = run.fight?.room; if (r) { c.globalAlpha = 0.6 * (1 - k); c.fillStyle = f.el === 'fire' ? '#ffb03c' : '#bff2ff'; c.fillRect(r.x * 16, r.y * 16, r.w * 16, r.h * 16); c.globalAlpha = 1; } } else if (f.k === 'gaze') {
      c.save(); c.translate(snap(f.x), snap(f.y)); c.rotate(f.a); c.globalAlpha = 1 - k; c.fillStyle = '#ff5a4a'; c.fillRect(6, -5 * (1 - k), f.len, 10 * (1 - k)); c.fillStyle = '#fff'; c.fillRect(6, -2 * (1 - k), f.len, 4 * (1 - k)); c.restore(); c.globalAlpha = 1;
    } else if (f.k === 'beam') { c.fillStyle = f.c; for (let j = 0; j < 14; j++) { const q = (j / 14 + this.t) % 1; c.fillRect(snap(f.x + (f.x2 - f.x) * q), snap(f.y + (f.y2 - f.y) * q), 2, 1); } }
  }
}
