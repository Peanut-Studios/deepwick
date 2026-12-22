// What monsters do. Every attack goes through 'wind' first, with a shape on the floor (foe.tele)
// that shows exactly what will be hit. Pure rules, no DOM.
import { FOES } from './data.js';

const TAU = Math.PI * 2;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const toward = (f, p) => Math.atan2(p.y - f.y, p.x - f.x);

function walk(run, f, a, speed, dt) {
  const v = speed * (f.chill > 0 ? 0.62 : 1);
  f.moving = v > 1;
  if (Math.abs(Math.cos(a)) > 0.15) f.face = Math.cos(a) > 0 ? 1 : -1;
  const hit = run.move(f, Math.cos(a) * v * dt, Math.sin(a) * v * dt);
  // Slide around columns.
  if (hit) { f.wob += dt * 3; const s = Math.sin(f.id) > 0 ? 1 : -1; run.move(f, Math.cos(a + s * 1.5) * v * dt, Math.sin(a + s * 1.5) * v * dt); }
  return hit;
}
function begin(f, wind, tele, then) { f.state = 'wind'; f.t = 0; f.windT = wind; f.tele = tele; f.then = then; }
function rest(f, t, state = 'move') { f.state = state; f.t = 0; f.restT = t; f.tele = null; f.moving = false; }

export function stepFoe(run, f, dt) {
  if (f.dead) return;
  const p = run.p;
  // Knockback fades fast.
  if (Math.abs(f.kx) + Math.abs(f.ky) > 4) { run.move(f, f.kx * dt, f.ky * dt); const k = Math.exp(-10 * dt); f.kx *= k; f.ky *= k; }
  f.moving = false;
  if (f.frozen > 0 && !f.boss) return;
  if (f.stun > 0) { f.stun -= dt; if (f.state === 'wind') { f.state = 'move'; f.tele = null; f.cd = Math.max(f.cd, 0.4); } return; }
  const slow = f.chill > 0 || f.frozen > 0 ? 0.65 : 1;
  f.cd -= dt * slow;
  f.t += dt * (f.state === 'wind' ? slow : 1);

  if (f.state === 'wind') {
    f.tele?.track?.(f);
    if (f.t >= f.windT) { f.tele = null; const go = f.then; f.then = null; f.state = 'move'; f.cd = f.d.cd * (0.85 + run.rng.next() * 0.4); go(); }
    return;
  }
  if (f.state === 'act') { f.act(dt); return; }
  if (f.state === 'tired' || f.state === 'rest') { if (f.t >= f.restT) f.state = 'move'; return; }
  if (f.boss) { bossMove(run, f, dt); return; }

  const d = dist(f, p), a = toward(f, p), D = f.d;
  // Get around: keep a distance, flutter, or walk up to the hero.
  let dir = a, speed = D.speed;
  if (D.keep) {
    if (d < D.keep * 0.75) dir = a + Math.PI; else if (d < D.keep * 1.15) { dir = a + (Math.sin(f.id * 7) > 0 ? 1.5 : -1.5); speed *= 0.7; }
  }
  if (D.erratic) { f.wob += dt; dir += Math.sin(f.wob * 5 + f.id) * 1.1; }
  if (!D.keep && d < f.r + p.r + 3) speed = 0;
  if (D.act === 'fuse' && d < 30) speed *= 0.5;
  if (speed) walk(run, f, dir, speed, dt);
  f.face = p.x >= f.x ? 1 : -1;
  if (f.cd <= 0) ACTS[D.act](run, f, d, a);
}

const lungeAct = (run, f, a, v, time, dmg, after) => {
  f.state = 'act'; f.t = 0; f.tele = null;
  let struck = false;
  f.act = (dt) => {
    f.moving = true;
    const wall = run.move(f, Math.cos(a) * v * dt, Math.sin(a) * v * dt);
    if (!struck && dist(f, run.p) < f.r + run.p.r) struck = run.hurt(dmg, f.x, f.y, f.kind);
    if (f.t >= time || wall) after(wall);
  };
};

const ACTS = {
  bite(run, f, d, a) {
    if (d > f.d.range) return;
    const R = f.r + 11;
    begin(f, f.d.wind, { k: 'cone', a, r: R + 4, w: 1.5 }, () => {
      const p = run.p, dd = dist(f, p);
      run.emit('bite', { x: f.x, y: f.y, a });
      run.move(f, Math.cos(a) * 5, Math.sin(a) * 5);
      if (dd < R + p.r && Math.abs(((toward(f, p) - a + Math.PI * 3) % TAU) - Math.PI) < 1.05) run.hurt(1, f.x, f.y, f.kind);
      rest(f, 0.3, 'rest');
    });
  },
  lunge(run, f, d, a) {
    if (d > f.d.range || !run.clear(f.x, f.y, run.p.x, run.p.y)) return;
    const len = Math.min(d + 26, f.d.range + 20);
    begin(f, f.d.wind, { k: 'line', a, len, w: f.r * 2 }, () => lungeAct(run, f, a, f.d.lunge, len / f.d.lunge, 1, () => rest(f, 0.45, 'rest')));
  },
  combo(run, f, d, a) {
    if (d > f.d.range) return;
    const go = (n, ang) => {
      const len = 58;
      begin(f, n === 3 ? f.d.wind : 0.3, { k: 'line', a: ang, len, w: f.r * 2 }, () => lungeAct(run, f, ang, f.d.lunge, len / f.d.lunge, 1, () => {
        if (n > 1) go(n - 1, toward(f, run.p)); else rest(f, 0.9, 'tired');
      }));
    };
    go(3, a);
  },
  charge(run, f, d, a) {
    if (d > f.d.range) return;
    const tele = { k: 'line', a, len: 150, w: f.r * 2 };
    begin(f, f.d.wind, tele, () => lungeAct(run, f, a, f.d.lunge, 0.9, 2, (wall) => {
      if (wall) { run.emit('thud', { x: f.x, y: f.y }); rest(f, 1.3, 'tired'); } else rest(f, 0.5, 'rest');
    }));
  },
  shoot(run, f, d, a) {
    const D = f.d;
    if (d > 190 || !run.clear(f.x, f.y, run.p.x, run.p.y)) return;
    begin(f, D.wind, { k: 'aim', a, n: D.shots, spread: D.spread || 0, len: 70, track(me) { if (me.t < me.windT * 0.6) { this.a = toward(me, run.p); me.face = Math.cos(this.a) > 0 ? 1 : -1; } } }, () => {
      const ang = f.lastA;
      for (let i = 0; i < D.shots; i++) run.shoot(f.x, f.y - 3, ang + (i - (D.shots - 1) / 2) * (D.spread || 0), D.bspeed, { kind: f.kind === 'maskedorc' ? 'arrow' : 'bone' });
      run.emit('shoot', { x: f.x, y: f.y });
      rest(f, 0.25, 'rest');
    });
    const t = f.tele, tr = t.track;
    f.lastA = a;
    t.track = (me) => { tr.call(t, me); me.lastA = t.a; };
  },
  slam(run, f, d) {
    if (d > f.d.range) return;
    begin(f, f.d.wind, { k: 'circle', r: f.d.area }, () => {
      run.emit('slam', { x: f.x, y: f.y, r: f.d.area, foe: true });
      if (dist(f, run.p) < f.d.area + run.p.r - 2) run.hurt(2, f.x, f.y, f.kind);
      rest(f, 0.7, 'tired');
    });
  },
  lob(run, f, d) {
    const D = f.d;
    if (d > D.range) return;
    begin(f, D.wind, null, () => {
      const x = run.p.x + run.p.vx * 0.35, y = run.p.y + run.p.vy * 0.35;
      run.zone(x, y, D.area, D.flight, 1, { from: { x: f.x, y: f.y }, el: 'poison', puddle: D.puddle, why: f.kind });
      run.emit('lob', { x: f.x, y: f.y });
    });
  },
  burrow(run, f, d) {
    const D = f.d, p = run.p;
    if (d > D.range + 90 && !run.fight) return;
    f.state = 'act'; f.t = 0; f.hidden = true;
    const x0 = f.x, y0 = f.y;
    run.emit('burrow', { x: x0, y: y0 });
    let placed = false;
    f.act = () => {
      if (!placed && f.t > 0.7) {
        placed = true;
        let x = p.x, y = p.y;
        if (run.solidAt(x, y)) { x = x0; y = y0; }
        f.x = x; f.y = y;
        run.zone(x, y, D.area, D.wind, 1, { el: 'water', why: f.kind, then: () => { if (f.dead) return; f.hidden = false; f.state = 'move'; f.cd = D.cd; run.emit('surface', { x, y }); } });
      }
    };
  },
  shield(run, f, d) {
    const D = f.d;
    const pals = run.foes.filter((o) => o !== f && !o.dead && !o.hidden && o.shield < 1 && dist(o, f) < D.range);
    if (pals.length) {
      begin(f, D.wind, { k: 'cast', r: 12 }, () => { for (const o of pals.slice(0, 3)) if (!o.dead) o.shield = 3; run.emit('shield', { x: f.x, y: f.y, to: pals.slice(0, 3).map((o) => [o.x, o.y]) }); });
    } else if (d < 170) {
      begin(f, D.wind, { k: 'cast', r: 12 }, () => { const a = toward(f, run.p); run.shoot(f.x, f.y - 3, a, 88, { kind: 'orb', turn: 0 }); run.emit('shoot', { x: f.x, y: f.y }); });
      f.cd = 1.8;
    }
  },
  ring(run, f, d) {
    const D = f.d;
    if (d > D.range) return;
    begin(f, D.wind, { k: 'ring', r: 16, n: D.shots, a: run.time % 1 }, () => {
      for (let i = 0; i < D.shots; i++) run.shoot(f.x, f.y - 2, (run.time % 1) + (i * TAU) / D.shots, D.bspeed, { kind: 'ice', life: 2.6 });
      run.emit('shoot', { x: f.x, y: f.y, big: true });
      rest(f, 0.5, 'rest');
    });
  },
  spiral(run, f, d) {
    const D = f.d;
    if (d > D.range) return;
    begin(f, D.wind, { k: 'ring', r: 16, n: 8, a: 0 }, () => {
      f.state = 'act'; f.t = 0; let n = 0; const a0 = toward(f, run.p) + 0.8, s = Math.sin(f.id) > 0 ? 1 : -1;
      f.act = () => {
        while (n < D.shots && f.t > n * 0.075) { run.shoot(f.x, f.y - 2, a0 + s * n * 0.45, D.bspeed, { kind: 'fire', life: 3 }); if (n % 3 === 0) run.emit('shoot', { x: f.x, y: f.y }); n++; }
        if (n >= D.shots) rest(f, 0.6, 'tired');
      };
    });
  },
  blink(run, f) {
    const D = f.d, p = run.p;
    f.state = 'act'; f.t = 0; f.hidden = true;
    run.emit('blink', { x: f.x, y: f.y });
    f.act = () => {
      if (f.t < 0.35) return;
      for (let i = 0; i < 12; i++) {
        const a = run.rng.next() * TAU, r = 62 + run.rng.next() * 30, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r;
        if (run.map.room[Math.floor(y / 16) * run.map.w + Math.floor(x / 16)] === run.fight?.room.id && !run.solidAt(x, y) && !run.solidAt(x - 6, y) && !run.solidAt(x + 6, y)) { f.x = x; f.y = y; break; }
      }
      f.hidden = false;
      run.emit('blink', { x: f.x, y: f.y });
      f.face = p.x > f.x ? 1 : -1;
      const a = toward(f, p);
      begin(f, D.wind, { k: 'aim', a, n: 1, spread: 0, len: 80 }, () => { run.shoot(f.x, f.y - 2, a, D.bspeed, { kind: 'fire' }); run.emit('shoot', { x: f.x, y: f.y }); rest(f, 0.5, 'rest'); });
    };
  },
  fuse(run, f, d) {
    if (d > f.d.range + 8) return;
    begin(f, f.d.wind, { k: 'circle', r: f.d.area }, () => { f.boomed = true; explode(run, f); run.kill(f, 0); });
  },
  summon(run, f) {
    const [kind, n] = f.d.calls;
    if (run.foes.filter((o) => o.summoned).length >= 5) { f.cd = 1.5; return; }
    begin(f, f.d.wind, { k: 'cast', r: 14 }, () => {
      for (let i = 0; i < n; i++) { const at = run.freeSpot(run.fight.room, 40); run.timers.push({ t: 0.6, fn: () => { const o = run.addFoe(kind, at.x, at.y); o.summoned = true; run.emit('appear', at); } }); run.emit('spawn', at); }
      run.emit('summon', { x: f.x, y: f.y });
    });
  },
};
function explode(run, f) {
  run.emit('boom', { x: f.x, y: f.y, r: f.d.area });
  if (dist(f, run.p) < f.d.area + run.p.r - 2) run.hurt(2, f.x, f.y, f.kind);
  for (const o of run.foes) if (o !== f && !o.dead && dist(o, f) < f.d.area + o.r) run.hit(o, 2.5, { src: 'boom', knock: 90 });
}

export function foeDies(run, f) {
  if (f.kind === 'pumpkin' && !f.boomed) run.zone(f.x, f.y, f.d.area * 0.85, 0.6, 1, { why: 'pumpkin', el: 'fire' });
  if (f.d.split) {
    const [kind, n] = f.d.split;
    for (let i = 0; i < n; i++) {
      const a = (i * TAU) / n, o = run.addFoe(kind, f.x, f.y);
      run.move(o, Math.cos(a) * 9, Math.sin(a) * 9); o.kx = Math.cos(a) * 120; o.ky = Math.sin(a) * 120; o.cd = 0.8;
    }
  }
  if (f.boss) {
    // The Slug Queen's halves count as one boss: the fight ends when both are gone.
    if (run.boss === f) run.boss = run.foes.find((o) => o.boss && !o.dead) || null;
    if (!run.foes.some((o) => o.boss && !o.dead)) { for (const o of run.foes) if (!o.dead && o !== f) run.kill(o, 0); run.spawns.length = 0; run.bullets.length = 0; run.zones.length = 0; run.timers.length = 0; }
  }
}

// ---------------------------------------------------------------- bosses
// Each boss cycles through its list. After a few attacks it is tired and takes 30% more damage.
const BOSS = {
  mossback: { p1: ['stomp', 'graves', 'leap'], p2: ['leap', 'graves', 'stomp', 'leap', 'dead'], tired: 3 },
  queen: { p1: ['spit', 'roll', 'ooze'], p2: ['roll', 'spit', 'rings'], tired: 3 },
  warchief: { p1: ['rush', 'fan', 'rush', 'drums'], p2: ['rush', 'rush', 'axes', 'fan', 'drums'], tired: 4 },
  cinder: { p1: ['fan', 'embers', 'leap', 'wheel'], p2: ['wheel', 'rain', 'rush', 'leap', 'embers', 'horde'], tired: 4 },
};
function bossMove(run, f, dt) {
  const p = run.p, B = BOSS[f.kind], half = f.hp < f.max / 2;
  if (half && !f.angry) {
    f.angry = true; run.emit('rage', { x: f.x, y: f.y, kind: f.kind });
    if (f.kind === 'queen' && !f.halfling) { splitQueen(run, f); return; }
    rest(f, 0.9, 'rest'); return;
  }
  const d = dist(f, p);
  if (d > f.r + 14) walk(run, f, toward(f, p), f.d.speed * (half ? 1.25 : 1), dt);
  f.face = p.x >= f.x ? 1 : -1;
  if (f.cd > 0) return;
  const list = half ? B.p2 : B.p1;
  f.n = (f.n ?? -1) + 1;
  if (f.n > 0 && f.n % B.tired === 0 && !f.rested) { f.rested = true; f.n--; rest(f, half ? 1.5 : 1.9, 'tired'); run.emit('tired', { x: f.x, y: f.y }); return; }
  f.rested = false;
  MOVES[list[f.n % list.length]](run, f, half);
}
function splitQueen(run, f) {
  for (const s of [-1, 1]) {
    const o = run.addFoe('queen', f.x, f.y, { hpMul: 0.5 });
    o.hp = f.hp / 2; o.max = f.max / 2; o.angry = true; o.halfling = true; o.r = 9; o.small = 0.72;
    o.kx = s * 260; o.cd = s > 0 ? 0.9 : 1.6; o.n = s > 0 ? 0 : 1; o.big = 0.5;
  }
  f.dead = true; run.boss = run.foes.find((o) => o.halfling && !o.dead);
  run.emit('split', { x: f.x, y: f.y });
}
const ring = (run, f, n, v, kind, a0 = 0, life = 3) => { for (let i = 0; i < n; i++) run.shoot(f.x, f.y - 2, a0 + (i * TAU) / n, v, { kind, life }); run.emit('shoot', { x: f.x, y: f.y, big: true }); };
const after = (run, f, list) => { for (const [t, fn] of list) run.timers.push({ t, fn: () => { if (!f.dead) fn(); } }); };
const inRoom = (run, x, y) => { const r = run.fight?.room; if (!r) return { x, y }; return { x: Math.min((r.x + r.w - 1) * 16, Math.max((r.x + 1) * 16, x)), y: Math.min((r.y + r.h - 1) * 16, Math.max((r.y + 1) * 16, y)) }; };

const MOVES = {
  stomp(run, f, half) {
    begin(f, 0.85, { k: 'circle', r: 46 }, () => {
      run.emit('slam', { x: f.x, y: f.y, r: 46, foe: true, big: true });
      if (dist(f, run.p) < 46 + 3) run.hurt(2, f.x, f.y, f.kind);
      ring(run, f, half ? 14 : 10, 74, 'bone', run.time);
      rest(f, 0.4, 'rest');
    });
  },
  leap(run, f, half) {
    begin(f, 0.4, null, () => {
      const x0 = f.x, y0 = f.y, to = inRoom(run, run.p.x, run.p.y), T = half ? 0.75 : 0.9, R = 38;
      f.state = 'act'; f.t = 0; f.air = 0;
      run.emit('leap', { x: x0, y: y0 });
      run.zone(to.x, to.y, R, T, 2, { why: f.kind, then: () => { f.air = 0; run.emit('slam', { x: f.x, y: f.y, r: R, foe: true, big: true }); if (half || f.kind === 'cinder') ring(run, f, 12, 82, f.kind === 'cinder' ? 'fire' : 'bone', run.time); rest(f, 0.7, 'rest'); } });
      f.act = () => { const k = Math.min(1, f.t / T); f.x = x0 + (to.x - x0) * k; f.y = y0 + (to.y - y0) * k; f.air = Math.sin(k * Math.PI) * 46; };
    });
  },
  graves(run, f, half) {
    begin(f, 0.6, { k: 'cast', r: 20 }, () => {
      const n = half ? 7 : 5;
      after(run, f, Array.from({ length: n }, (_, i) => [i * 0.22, () => {
        const near = i % 2 === 0, a = run.rng.next() * TAU, r = near ? run.rng.next() * 12 : 30 + run.rng.next() * 50;
        const at = inRoom(run, run.p.x + Math.cos(a) * r, run.p.y + Math.sin(a) * r);
        run.zone(at.x, at.y, 19, 0.85, 1, { from: { x: f.x, y: f.y - 14 }, why: f.kind, rock: true });
        run.emit('lob', { x: f.x, y: f.y });
      }]));
      rest(f, n * 0.22, 'rest');
    });
  },
  dead(run, f) {
    begin(f, 0.8, { k: 'cast', r: 22 }, () => { for (let i = 0; i < 3; i++) { const at = run.freeSpot(run.fight.room, 60); run.spawnFoe('tinyzombie', at.x, at.y); } run.emit('summon', { x: f.x, y: f.y }); });
  },
  spit(run, f, half) {
    const a = toward(f, run.p);
    begin(f, 0.65, { k: 'aim', a, n: 5, spread: 0.26, len: 80 }, () => {
      const n = half ? 5 : 7;
      for (let i = 0; i < n; i++) run.shoot(f.x, f.y - 3, a + (i - (n - 1) / 2) * 0.24, 92, { kind: 'slime' });
      run.emit('shoot', { x: f.x, y: f.y, big: true });
      after(run, f, [[0.4, () => { const b = toward(f, run.p); for (let i = 0; i < n - 1; i++) run.shoot(f.x, f.y - 3, b + (i - (n - 2) / 2) * 0.24, 92, { kind: 'slime' }); run.emit('shoot', { x: f.x, y: f.y }); }]]);
      rest(f, 0.7, 'rest');
    });
  },
  roll(run, f) {
    const a = toward(f, run.p);
    begin(f, 0.7, { k: 'line', a, len: 170, w: f.r * 2 }, () => {
      let drop = 0;
      f.state = 'act'; f.t = 0; let struck = false;
      f.act = (dt) => {
        f.moving = true;
        const wall = run.move(f, Math.cos(a) * 185 * dt, Math.sin(a) * 185 * dt);
        if ((drop -= dt) <= 0) { drop = 0.13; run.zones.push({ kind: 'puddle', x: f.x, y: f.y + 4, r: 15, t: 3.4, t0: 3.4, el: 'poison' }); }
        if (!struck && dist(f, run.p) < f.r + run.p.r) struck = run.hurt(1, f.x, f.y, f.kind);
        if (f.t > 0.95 || wall) { if (wall) run.emit('thud', { x: f.x, y: f.y }); rest(f, wall ? 1 : 0.5, wall ? 'tired' : 'rest'); }
      };
    });
  },
  ooze(run, f) {
    begin(f, 0.5, { k: 'cast', r: 22 }, () => {
      for (let i = 0; i < 6; i++) { const a = (i * TAU) / 6 + run.time, r = 34 + run.rng.next() * 60, at = inRoom(run, run.p.x + Math.cos(a) * r * 0.7, run.p.y + Math.sin(a) * r * 0.7); run.zone(at.x, at.y, 18, 0.9 + i * 0.08, 1, { from: { x: f.x, y: f.y - 10 }, el: 'poison', puddle: 3.5, why: f.kind }); }
      if (run.foes.length < 6) for (let i = 0; i < 2; i++) { const at = run.freeSpot(run.fight.room, 60); run.spawnFoe('slugling', at.x, at.y); }
      run.emit('lob', { x: f.x, y: f.y });
    });
  },
  rings(run, f) {
    begin(f, 0.7, { k: 'ring', r: 22, n: 10, a: 0 }, () => { ring(run, f, 10, 70, 'slime', 0); after(run, f, [[0.5, () => ring(run, f, 10, 70, 'slime', 0.31)]]); rest(f, 0.9, 'rest'); });
  },
  rush(run, f, half) {
    const go = (n) => {
      const a = toward(f, run.p);
      begin(f, n === 2 ? 0.65 : 0.42, { k: 'line', a, len: 240, w: f.r * 2 }, () => lungeAct(run, f, a, half ? 235 : 205, 1.4, 2, (wall) => {
        if (wall) run.emit('thud', { x: f.x, y: f.y });
        if (wall && f.kind === 'cinder') ring(run, f, 9, 80, 'fire', run.time);
        if (n > 1 && half) go(n - 1); else rest(f, wall ? 1.25 : 0.5, wall ? 'tired' : 'rest');
      }));
    };
    go(2);
  },
  fan(run, f, half) {
    const kind = f.kind === 'cinder' ? 'fire' : 'arrow', n = half ? 9 : 7;
    const a = toward(f, run.p);
    begin(f, 0.6, { k: 'aim', a, n: 5, spread: 0.3, len: 90 }, () => {
      const vol = (off, m) => { const b = toward(f, run.p); for (let i = 0; i < m; i++) run.shoot(f.x, f.y - 4, b + off + (i - (m - 1) / 2) * 0.21, 112, { kind }); run.emit('shoot', { x: f.x, y: f.y, big: true }); };
      vol(0, n); after(run, f, [[0.45, () => vol(0.1, n - 1)], ...(half ? [[0.9, () => vol(0, n)]] : [])]);
      rest(f, half ? 1.2 : 0.8, 'rest');
    });
  },
  drums(run, f, half) {
    begin(f, 0.8, { k: 'cast', r: 24 }, () => {
      if (run.foes.length < 5) { for (const k of half ? ['orc', 'shaman', 'goblin'] : ['goblin', 'goblin']) { const at = run.freeSpot(run.fight.room, 60); run.spawnFoe(k, at.x, at.y); } }
      run.emit('summon', { x: f.x, y: f.y });
    });
  },
  axes(run, f) {
    begin(f, 0.7, { k: 'ring', r: 24, n: 6, a: 0 }, () => {
      f.state = 'act'; f.t = 0; let n = 0; const a0 = toward(f, run.p) + 0.5;
      f.act = () => { while (n < 12 && f.t > n * 0.12) { for (const o of [0, Math.PI]) run.shoot(f.x, f.y - 4, a0 + o + n * 0.36, 96, { kind: 'axe', r: 4.5 }); run.emit('shoot', { x: f.x, y: f.y }); n++; } if (n >= 12) rest(f, 0.7, 'tired'); };
    });
  },
  embers(run, f, half) {
    begin(f, 0.6, { k: 'cast', r: 22 }, () => {
      const n = half ? 9 : 6;
      after(run, f, Array.from({ length: n }, (_, i) => [i * 0.2, () => { const at = inRoom(run, run.p.x + run.p.vx * 0.3, run.p.y + run.p.vy * 0.3); run.zone(at.x, at.y, 20, 0.75, 1, { el: 'fire', puddle: half ? 2.2 : 0, why: f.kind }); }]));
      rest(f, n * 0.2, 'rest');
    });
  },
  wheel(run, f, half) {
    begin(f, 0.9, { k: 'ring', r: 26, n: half ? 5 : 4, a: 0 }, () => {
      f.state = 'act'; f.t = 0; let n = 0; const arms = half ? 5 : 4, N = half ? 22 : 18, s = run.rng.next() < 0.5 ? 1 : -1, a0 = toward(f, run.p) + 0.5;
      f.act = () => { while (n < N && f.t > n * 0.13) { for (let i = 0; i < arms; i++) run.shoot(f.x, f.y - 4, a0 + (i * TAU) / arms + s * n * 0.13, 84, { kind: 'fire', life: 3.2 }); if (n % 2 === 0) run.emit('shoot', { x: f.x, y: f.y }); n++; } if (n >= N) rest(f, 1.1, 'tired'); };
    });
  },
  rain(run, f) {
    begin(f, 0.8, { k: 'cast', r: 26 }, () => {
      // Stripes of fire across the hall with safe lanes between them.
      const r = run.fight.room, off = run.rng.int(0, 1);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) if ((i + off) % 2 === 0) run.zone((r.x + 1.7 + i * 3.6) * 16, (r.y + 1.6 + j * 3.3) * 16, 25, 1.15 + j * 0.05, 2, { el: 'fire', why: f.kind });
      after(run, f, [[1.0, () => { for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) if ((i + off) % 2 === 1) run.zone((r.x + 1.7 + i * 3.6) * 16, (r.y + 1.6 + j * 3.3) * 16, 25, 1.15 + j * 0.05, 2, { el: 'fire', why: f.kind }); }]]);
      rest(f, 1.8, 'rest');
    });
  },
  horde(run, f) {
    begin(f, 0.7, { k: 'cast', r: 24 }, () => { if (run.foes.length < 5) for (const k of ['imp', 'imp', 'pumpkin']) { const at = run.freeSpot(run.fight.room, 60); run.spawnFoe(k, at.x, at.y); } run.emit('summon', { x: f.x, y: f.y }); });
  },
};
export const BOSS_MOVES = Object.keys(MOVES);
void FOES;
