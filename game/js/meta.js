// What stays between delves: gold, upgrades, weapons, heroes, records. Pure rules, no DOM.
import { TREE, TREE_IDS, HEROES, WEAPONS, BASE, FOES, LAST_FLOOR, AREA, BIOMES, LIGHT, nodeCost, biomeOf } from './data.js';
import { Run } from './run.js';

const fresh = () => ({
  v: 2, gold: 0, tree: {}, armory: { regular: 1 }, weapon: 'regular', hero: 'knight', looks: {}, heroes: { knight: 1 },
  best: 0, camps: [1], camp: 1, won: false, seen: {}, bosses: {}, news: {},
  stats: { delves: 0, kills: 0, gold: 0, time: 0, falls: 0, rooms: 0, playTime: 0, wonAt: 0 },
});

export class Game {
  constructor(meta) { this.meta = Game.repair(meta); this.run = null; this.last = null; }
  // Old or damaged saves get the missing parts back.
  static repair(m) {
    const f = fresh();
    if (!m || typeof m !== 'object') return f;
    const o = { ...f, ...m, stats: { ...f.stats, ...(m.stats || {}) } };
    for (const k of ['tree', 'armory', 'looks', 'heroes', 'seen', 'bosses', 'news']) if (!o[k] || typeof o[k] !== 'object') o[k] = f[k];
    for (const id of Object.keys(o.tree)) if (!TREE[id]) delete o.tree[id]; else o.tree[id] = Math.max(0, Math.min(TREE[id].max, o.tree[id] | 0));
    for (const id of Object.keys(o.armory)) if (!WEAPONS[id]) delete o.armory[id];
    o.armory.regular ||= 1; o.heroes.knight = 1;
    if (!o.armory[o.weapon]) o.weapon = 'regular';
    if (!o.heroes[o.hero]) o.hero = 'knight';
    if (!Array.isArray(o.camps) || !o.camps.length) o.camps = [1];
    // Version 1 had areas of five floors: the same strength is now one, two and three floors deeper.
    const old = !(m.v >= 2), move = (f) => (old && f > 1 ? ((f - 1) / 5) * 6 + 1 : f);
    o.camps = [...new Set(o.camps.map(move))].filter((f) => f === 1 || (f > 1 && f < LAST_FLOOR && (f - 1) % AREA === 0));
    if (!o.camps.includes(1)) o.camps.unshift(1);
    // Whoever got this deep has seen everything above it.
    if (old) { const top = Math.max(...o.camps); for (let f = 1; f < top; f += AREA) if (!o.camps.includes(f)) o.camps.push(f); o.camps.sort((a, b) => a - b); }
    o.camp = move(o.camp); o.v = 2; if (o.best > LAST_FLOOR) o.best = LAST_FLOOR;
    if (!o.camps.includes(o.camp)) o.camp = 1;
    if (!Number.isFinite(o.gold) || o.gold < 0) o.gold = 0;
    return o;
  }
  // A delve that is still going on is part of the save.
  toJSON() { const run = this.run?.snapshot(); return run ? { meta: this.meta, run } : { meta: this.meta }; }
  // Goes on with a saved delve. A damaged one is dropped.
  resumeRun(snap) {
    try { this.run = snap ? Run.resume(this.kit(), snap) : null; } catch { this.run = null; }
    return this.run;
  }

  level(id) { return this.meta.tree[id] || 0; }
  open(id) { const n = TREE[id].need; return !n || this.level(n) > 0; }
  cost(id) { return nodeCost(id, this.level(id)); }
  maxed(id) { return this.level(id) >= TREE[id].max; }
  canBuy(id) { return this.open(id) && !this.maxed(id) && this.meta.gold >= this.cost(id); }
  buy(id) {
    if (!TREE[id] || !this.canBuy(id)) return false;
    this.meta.gold -= this.cost(id);
    this.meta.tree[id] = this.level(id) + 1;
    return true;
  }
  buyHero(id) {
    const h = HEROES[id], m = this.meta;
    if (!h || m.heroes[id] || m.gold < h.cost) return false;
    m.gold -= h.cost; m.heroes[id] = 1; m.armory[h.start] ||= 1;
    this.setHero(id); if (!WEAPONS[m.weapon].rarity) m.weapon = h.start;   // a better weapon stays in your hand
    return true;
  }
  setHero(id) { if (this.meta.heroes[id]) { this.meta.hero = id; return true; } return false; }
  setWeapon(id) { if (this.meta.armory[id]) { this.meta.weapon = id; return true; } return false; }
  setCamp(f) { if (this.meta.camps.includes(f)) { this.meta.camp = f; return true; } return false; }

  // All upgrades as plain numbers for a delve.
  kit() {
    const L = (id) => this.level(id), h = HEROES[this.meta.hero].perk;
    return {
      hearts: BASE.hearts + L('heart') + (h.hearts || 0),
      torch: BASE.torch + 6 * L('wick') + (h.torch || 0),
      killTorch: BASE.killTorch + 0.1 * L('kindle'),
      brazier: BASE.brazier + 3 * L('brazier'), stairs: BASE.stairs + 3 * L('brazier'),
      darkBite: BASE.darkBite + 1.5 * L('night'), light: BASE.light * (1 + 0.12 * L('glow')),
      might: 1.18 ** L('might') * 1.12 ** L('forge'), haste: 0.06 * L('haste'), crit: BASE.crit + 0.04 * L('crit') + (h.crit || 0),
      critDmg: BASE.critDmg + 0.3 * L('critdmg'), reach: 0.07 * L('reach'), boss: 0.15 * L('boss'), element: 0.2 * L('element') + (h.element || 0),
      speed: BASE.speed * (1 + 0.04 * L('boots') + (h.speed || 0)), dash: L('dash2') + (h.dash || 0), dashCd: BASE.dashCd * 0.9 ** L('dash'), dashcut: (h.dashcut || 0) + 0.5 * L('elbows'),
      mend: L('mend'), revive: L('revive'), gold: 1.2 ** L('gold') * (1 + (h.gold || 0)), keep: BASE.keep + 0.05 * L('keep'),
      luck: L('luck'), chests: 0.15 * L('chests'), haggle: 1 - 0.15 * L('haggle'), rerolls: L('reroll'), choices: 3 + L('choice'),
      startBoons: L('gift') + biomeOf(this.meta.camp),
      hush: 1 - 0.08 * L('hush'), clean: LIGHT.clean + 0.01 * L('embers'), thief: LIGHT.thiefTime + 1.5 * L('sprint'), feast: L('feast'), shirt: L('shirt'),
      kick: 0.15 * L('kick'), trophy: 0.3 * L('trophy'), twice: L('forced'), climb: 0.06 * L('climb'), buddy: L('buddy'),
      weapon: this.meta.weapon, armory: this.meta.armory,
    };
  }
  startRun(seed = Math.floor(Math.random() * 1e9)) {
    this.meta.stats.delves++;
    this.run = new Run(this.kit(), { seed, floor: this.meta.camp });
    return this.run;
  }
  // Takes the loot home. Returns what the results screen shows.
  endRun() {
    const r = this.run, m = this.meta;
    if (!r?.result) return null;
    const res = { ...r.result, best: r.floor > m.best, seconds: r.time };
    m.gold += res.kept; m.stats.gold += res.kept; m.stats.kills += r.kills; m.stats.time += r.time; m.stats.rooms += r.stats.rooms;
    if (res.how === 'fell') m.stats.falls++;
    for (const [k, n] of Object.entries(r.seen)) m.seen[k] = (m.seen[k] || 0) + n;
    m.best = Math.max(m.best, r.floor);
    if (m.armory[r.p.weapon]) m.weapon = r.p.weapon;   // what you chose down there is what you carry
    this.run = null; this.last = res;
    return res;
  }
  // Called the moment a boss falls, so it counts even if the hero dies right after.
  bossDown(floor, b = BIOMES[biomeOf(floor)].boss) {
    const m = this.meta;
    const first = !m.bosses[b];
    m.bosses[b] = (m.bosses[b] || 0) + 1;
    const next = floor + 1;
    const out = { boss: b, first, camp: 0, won: false };
    if (floor < LAST_FLOOR && !m.camps.includes(next)) { m.camps.push(next); m.camp = next; out.camp = next; }
    if (floor === LAST_FLOOR && !m.won) { m.won = true; m.stats.wonAt = m.stats.time + (this.run?.time || 0); out.won = true; }
    return out;
  }
  spent() { return TREE_IDS.reduce((s, id) => { let c = 0; for (let i = 0; i < this.level(id); i++) c += nodeCost(id, i); return s + c; }, 0); }
  progress() { return TREE_IDS.reduce((s, id) => s + this.level(id), 0) / TREE_IDS.reduce((s, id) => s + TREE[id].max, 0); }
}
export const FOE_COUNT = Object.keys(FOES).length;
