// Builds one dungeon floor from a seed: rooms on a grid, corridors, columns, props. Pure, no DOM.
import { isBossFloor, hasBrazier } from './data.js';

export const CELL_W = 23, CELL_H = 16;
export const WALL = 0, FLOOR = 1, COLUMN = 2, SPIKES = 3;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function makeFloor(floor, rng, { extraChest = 0 } = {}) {
  return isBossFloor(floor) ? bossFloor(floor, rng) : roomFloor(floor, rng, extraChest);
}

function blank(cols, rows) {
  const w = cols * CELL_W + 2, h = rows * CELL_H + 2;
  return { w, h, tiles: new Uint8Array(w * h), room: new Int8Array(w * h).fill(-1), rooms: [], gates: [], props: [], halls: [] };
}
const put = (m, x, y, v) => { m.tiles[y * m.w + x] = v; };
export const tileAt = (m, x, y) => (x < 0 || y < 0 || x >= m.w || y >= m.h ? WALL : m.tiles[y * m.w + x]);

function carveRoom(m, room) {
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) { put(m, x, y, FLOOR); m.room[y * m.w + x] = room.id; }
  }
}

function roomFloor(floor, rng, extraChest) {
  const cols = floor < 4 ? 3 : 4, rows = 3;
  const total = Math.min(cols * rows - 1, 5 + hasBrazier(floor) + (floor > 1) + (floor > 3) + (floor > 9) + (floor > 15) + rng.int(0, floor > 2 ? 1 : 0));
  const m = blank(cols, rows);
  // Grow a tree of cells from a random edge cell. Longer branches are preferred, so floors wind.
  const cells = new Map();
  const key = (c, r) => r * 10 + c;
  let first = { c: rng.int(0, cols - 1), r: rng.int(0, rows - 1), links: [], dist: 0 };
  cells.set(key(first.c, first.r), first);
  const list = [first];
  for (let guard = 0; list.length < total && guard < 500; guard++) {
    const from = rng.next() < 0.6 ? list[list.length - 1] : rng.pick(list);
    const [dx, dy] = rng.pick(DIRS);
    const c = from.c + dx, r = from.r + dy;
    if (c < 0 || r < 0 || c >= cols || r >= rows || cells.has(key(c, r))) continue;
    const cell = { c, r, links: [from], dist: from.dist + 1, parent: from };
    from.links.push(cell);
    cells.set(key(c, r), cell);
    list.push(cell);
  }
  // Roles: the furthest room has the stairs, dead ends get the treats, the rest are fights.
  const byDist = list.slice().sort((a, b) => b.dist - a.dist);
  first.type = 'start';
  byDist[0].type = 'stairs';
  const onPath = new Set();
  for (let c = byDist[0]; c; c = c.parent) onPath.add(c);
  const free = () => list.filter((c) => !c.type);
  const take = (type, prefer) => {
    const opts = free();
    if (!opts.length) return;
    const good = opts.filter(prefer);
    rng.pick(good.length ? good : opts).type = type;
  };
  const leaf = (c) => c.links.length === 1;
  take('angel', leaf);
  take('chest', leaf);
  if (hasBrazier(floor)) take('brazier', leaf);
  if (floor > 2 && rng.next() < 0.5 && free().length > 2) take('shop', leaf);
  if (rng.next() < extraChest && free().length > 2) take('chest', leaf);
  for (const c of free()) c.type = 'fight';

  for (const c of list) {
    const small = ['start', 'angel', 'chest', 'shop'].includes(c.type);
    const w = small ? rng.int(8, 11) : rng.int(12, 17), h = small ? rng.int(6, 8) : rng.int(8, 11);
    const cx = 1 + c.c * CELL_W + (CELL_W >> 1), cy = 2 + c.r * CELL_H + (CELL_H >> 1);
    const x = cx - (w >> 1) + rng.int(-1, 1), y = Math.max(3, cy - (h >> 1) + rng.int(-1, 0));
    c.id = m.rooms.length;
    const room = { id: c.id, type: c.type, x, y, w, h, cx, cy, dist: c.dist, links: [], onPath: onPath.has(c), gates: [], state: 'new' };
    c.room = room;
    m.rooms.push(room);
    carveRoom(m, room);
  }
  // Corridors: two tiles wide, straight through the middles both rooms contain.
  const link = (a, b) => {
    a.links.push(b.id); b.links.push(a.id);
    if (a.cy === b.cy) {
      const [l, r] = a.cx < b.cx ? [a, b] : [b, a];
      const y = a.cy - 1;
      for (let x = l.x + l.w; x < r.x; x++) { put(m, x, y, FLOOR); put(m, x, y + 1, FLOOR); }
      l.gates.push([l.x + l.w, y], [l.x + l.w, y + 1]);
      r.gates.push([r.x - 1, y], [r.x - 1, y + 1]);
      m.halls.push({ x: l.x + l.w, y, w: r.x - l.x - l.w, h: 2, a: l.id, b: r.id });
    } else {
      const [t, d] = a.cy < b.cy ? [a, b] : [b, a];
      const x = a.cx - 1;
      for (let y = t.y + t.h; y < d.y; y++) { put(m, x, y, FLOOR); put(m, x + 1, y, FLOOR); }
      t.gates.push([x, t.y + t.h], [x + 1, t.y + t.h]);
      d.gates.push([x, d.y - 1], [x + 1, d.y - 1]);
      m.halls.push({ x, y: t.y + t.h, w: 2, h: d.y - t.y - t.h, a: t.id, b: d.id });
    }
  };
  for (const c of list) if (c.parent) link(c.parent.room, c.room);
  // Sometimes one loop, so floors are not always a tree.
  if (rng.next() < 0.5) {
    const loops = [];
    for (const c of list) {
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        const o = cells.get(key(c.c + dx, c.r + dy));
        if (c.c + dx < cols && o && !c.room.links.includes(o.id)) loops.push([c.room, o.room]);
      }
    }
    if (loops.length) link(...rng.pick(loops));
  }

  for (const room of m.rooms) furnish(m, room, rng, floor);
  const s = first.room;
  m.start = { x: (s.cx) * 16, y: (s.cy + 0.5) * 16 };
  return m;
}

// Keeps the cross through the middle (where corridors enter) and the wall row free.
function furnish(m, room, rng, floor) {
  const X = room.x * 16, Y = room.y * 16;
  const mid = { x: room.cx * 16, y: (room.cy + 0.2) * 16 };
  if (room.type === 'stairs') m.props.push({ kind: 'stairs', room: room.id, x: mid.x + 8, y: mid.y + 8, open: false });
  if (room.type === 'angel') m.props.push({ kind: 'angel', room: room.id, x: mid.x, y: mid.y - 6 });
  if (room.type === 'brazier') m.props.push({ kind: 'brazier', room: room.id, x: mid.x, y: mid.y - 4 });
  if (room.type === 'chest') m.props.push({ kind: 'chest', room: room.id, x: mid.x, y: mid.y - 4 });
  if (room.type === 'shop') m.props.push({ kind: 'shop', room: room.id, x: mid.x, y: mid.y - 8 });

  const big = room.type === 'fight' || room.type === 'stairs';
  if (big) {
    const pattern = rng.int(0, 5);
    const col = (x, y) => {
      if (x <= room.x || y <= room.y || x >= room.x + room.w - 1 || y >= room.y + room.h - 1) return;
      if (Math.abs(x - room.cx) <= 1 || Math.abs(y - room.cy) <= 1) return;
      put(m, x, y, COLUMN);
    };
    const l = room.x + 2, r = room.x + room.w - 3, t = room.y + 2, b = room.y + room.h - 3;
    if (pattern === 1) { col(l, t); col(r, t); col(l, b); col(r, b); }
    if (pattern === 2) { col(room.cx - 3, t); col(room.cx + 3, t); col(room.cx - 3, b); col(room.cx + 3, b); }
    if (pattern === 3) { col(l, t); col(r, b); }
    if (pattern === 4) { col(r, t); col(l, b); col(room.cx + 3, room.cy + 2); }
    if (floor > 4 && pattern === 0) {
      for (let i = 0; i < 6; i++) {
        const x = rng.int(room.x + 1, room.x + room.w - 2), y = rng.int(room.y + 1, room.y + room.h - 2);
        if (Math.abs(x - room.cx) > 1 && Math.abs(y - room.cy) > 1) put(m, x, y, SPIKES);
      }
    }
    // Crates in the corners.
    const n = rng.int(1, 4);
    const corners = [[0, 0, 1, 1], [room.w - 1, 0, -1, 1], [0, room.h - 1, 1, -1], [room.w - 1, room.h - 1, -1, -1]];
    for (let i = 0; i < n; i++) {
      const [ox, oy, sx, sy] = rng.pick(corners);
      const x = room.x + ox + sx * rng.int(0, 1), y = room.y + oy + sy * rng.int(0, 1);
      if (tileAt(m, x, y) === FLOOR && !m.props.some((p) => p.kind === 'crate' && p.tx === x && p.ty === y)) {
        m.props.push({ kind: 'crate', room: room.id, x: x * 16 + 8, y: y * 16 + 10, tx: x, ty: y });
      }
    }
  }
  // Wall torches to relight your own from. Some are out until you touch them.
  const lit = room.type === 'start' || room.type === 'angel' || room.type === 'shop';
  const spots = [];
  for (let x = room.x + 1; x < room.x + room.w - 1; x++) {
    if (tileAt(m, x, room.y - 1) === WALL && tileAt(m, x - 1, room.y - 1) === WALL && tileAt(m, x + 1, room.y - 1) === WALL) spots.push(x);
  }
  if (spots.length > 2) {
    const a = spots[1 + rng.int(0, Math.max(0, Math.floor(spots.length / 2) - 2))];
    const fuel = room.type !== 'start' && rng.next() < (big ? 0.14 : 0.22);
    if (lit || fuel) m.props.push({ kind: 'sconce', room: room.id, x: a * 16 + 8, y: Y + 1, fuel, lit: lit && !fuel });
    if (lit && a !== spots[spots.length - 2]) m.props.push({ kind: 'sconce', room: room.id, x: spots[spots.length - 2] * 16 + 8, y: Y + 1, fuel: false, lit: true });
  }
  void X;
}

function bossFloor(floor, rng) {
  const m = blank(1, 3);
  const cx = 1 + (CELL_W >> 1);
  const arena = { id: 0, type: 'boss', x: cx - 10, y: 5, w: 21, h: 13, cx, cy: 11, dist: 1, links: [1], onPath: true, gates: [[cx - 1, 18], [cx, 18]], state: 'new' };
  const start = { id: 1, type: 'start', x: cx - 4, y: 26, w: 9, h: 7, cx, cy: 29, dist: 0, links: [0], onPath: true, gates: [[cx - 1, 25], [cx, 25]], state: 'new' };
  for (const r of [arena, start]) { m.rooms.push(r); carveRoom(m, r); }
  for (let y = 18; y < 26; y++) { put(m, cx - 1, y, FLOOR); put(m, cx, y, FLOOR); }
  m.halls.push({ x: cx - 1, y: 18, w: 2, h: 8, a: 0, b: 1 });
  for (const [x, y] of [[cx - 7, 7], [cx + 7, 7], [cx - 7, 15], [cx + 7, 15]]) put(m, x, y, COLUMN);
  m.props.push({ kind: 'stairs', room: 0, x: cx * 16 + 8, y: 11 * 16 + 8, open: false });
  for (const dx of [-8, -4, 4, 8]) m.props.push({ kind: 'sconce', room: 0, x: (cx + dx) * 16 + 8, y: 5 * 16 + 1, fuel: false, lit: true });
  for (const dx of [-3, 3]) m.props.push({ kind: 'sconce', room: 1, x: (cx + dx) * 16 + 8, y: 26 * 16 + 1, fuel: dx < 0, lit: dx > 0 });
  m.start = { x: cx * 16, y: 30 * 16 };
  m.boss = true;
  void rng; void floor;
  return m;
}
