// Pixel helpers: the sprite sheet, its one-colour copies, crisp circles and arcs, and tiny digits.
import { ATLAS } from './atlas.js';

export const sheet = { img: null, tints: new Map(), url: 'assets/atlas.png' };
export function loadSheet(url = sheet.url) {
  return new Promise((ok, no) => { const i = new Image(); i.onload = () => { sheet.img = i; ok(); }; i.onerror = no; i.src = url; });
}
// Positions snap to screen pixels, not to sprite pixels: a sprite pixel is 3 or 4 screen pixels wide,
// and snapping to that makes everything that moves wobble against the camera.
let fine = 1;
export const setFine = (scale) => { fine = scale; };
export const snap = (v) => Math.round(v * fine) / fine;
export function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); const x = c.getContext('2d'); x.imageSmoothingEnabled = false; return [c, x]; }
// The whole sheet in one flat colour (hit flashes, outlines), or mixed with it.
export function tint(color, mix = 1) {
  const k = color + mix;
  if (!sheet.tints.has(k)) {
    const [c, x] = canvas(sheet.img.width, sheet.img.height);
    x.drawImage(sheet.img, 0, 0);
    x.globalCompositeOperation = 'source-atop'; x.globalAlpha = mix; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
    sheet.tints.set(k, c);
  }
  return sheet.tints.get(k);
}
export const frameOf = (name, i = 0) => { const f = ATLAS[name]; return f ? f[Math.floor(i) % f.length] : null; };
// Draws a sprite standing on (x, y): bottom middle.
export function stand(ctx, name, i, x, y, { flip = false, img = sheet.img, scale = 1, alpha = 1, sy = 1 } = {}) {
  const f = frameOf(name, i); if (!f) return;
  const w = f[2] * scale, h = Math.round(f[3] * scale * sy);
  if (alpha !== 1) ctx.globalAlpha = alpha;
  const X = snap(x - w / 2), Y = snap(y - h);
  if (flip) { ctx.save(); ctx.translate(X + w, Y); ctx.scale(-1, 1); ctx.drawImage(img, f[0], f[1], f[2], f[3], 0, 0, w, h); ctx.restore(); } else ctx.drawImage(img, f[0], f[1], f[2], f[3], X, Y, w, h);
  if (alpha !== 1) ctx.globalAlpha = 1;
}
export function tile(ctx, name, x, y, i = 0) { const f = frameOf(name, i); if (f) ctx.drawImage(sheet.img, f[0], f[1], f[2], f[3], x, y, f[2], f[3]); }

export function disc(ctx, cx, cy, r, sy = 1) {
  cx = snap(cx); cy = snap(cy);
  const R = Math.round(r * sy);
  for (let y = -R; y <= R; y++) { const w = Math.round(Math.sqrt(Math.max(0, 1 - (y * y) / (R * R + 0.01))) * r); if (w > 0) ctx.fillRect(cx - w, cy + y, w * 2, 1); }
}
export function ring(ctx, cx, cy, r, sy = 1, gap = 0, turn = 0) {
  cx = snap(cx); cy = snap(cy);
  const n = Math.max(8, Math.round(r * 6.3)); let lx = 1e9, ly = 0;
  for (let i = 0; i < n; i++) {
    if (gap && Math.floor(((i / n) * r * 6.3) / gap + turn) % 2) continue;
    const a = (i / n) * 6.2832, x = cx + Math.round(Math.cos(a) * r), y = cy + Math.round(Math.sin(a) * r * sy);
    if (x !== lx || y !== ly) ctx.fillRect(x, y, 1, 1); lx = x; ly = y;
  }
}
// Filled ring segment between two radii and two angles, pixel by pixel.
export function sector(ctx, cx, cy, r0, r1, a, half) {
  cx = snap(cx); cy = snap(cy);
  const c = Math.cos(a), s = Math.sin(a), k = Math.cos(Math.min(half, 3.1)), R = Math.ceil(r1);
  for (let y = -R; y <= R; y++) {
    let start = null;
    for (let x = -R; x <= R + 1; x++) {
      const d2 = x * x + y * y, d = Math.sqrt(d2);
      const on = x <= R && d2 <= r1 * r1 && d2 >= r0 * r0 && (x * c + y * s) >= k * d;
      if (on && start === null) start = x;
      if (!on && start !== null) { ctx.fillRect(cx + start, cy + y, x - start, 1); start = null; }
    }
  }
}

// 3x5 digits for damage numbers, with a dark outline, drawn once per colour.
const GLYPH = { 0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001011001111', 4: '101101111001001', 5: '111100111001111', 6: '111100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001111', K: '101101110101101', M: '101111111101101', B: '110101110101110', T: '111010010010010', '.': '000000000000010', '!': '010010010000010', '+': '000010111010000', Q: '111101101111001', a: '000011101101011', i: '010000010010010' };
const texts = new Map();
export function text(ctx, str, x, y, color, scale = 1) {
  const k = `${str}|${color}`;
  let c = texts.get(k);
  if (!c) {
    if (texts.size > 400) texts.clear();
    let g; [c, g] = canvas(str.length * 4 + 1, 7);
    for (const [col, off] of [['#120a18', [[0, 1], [2, 1], [1, 0], [1, 2], [0, 0], [2, 2], [0, 2], [2, 0]]], [color, [[1, 1]]]]) {
      g.fillStyle = col;
      for (const [ox, oy] of off) [...str].forEach((ch, i) => { const b = GLYPH[ch]; if (b) for (let p = 0; p < 15; p++) if (b[p] === '1') g.fillRect(i * 4 + (p % 3) + ox, Math.floor(p / 3) + oy, 1, 1); });
    }
    texts.set(k, c);
  }
  ctx.drawImage(c, snap(x - (c.width * scale) / 2), snap(y - 3.5 * scale), c.width * scale, c.height * scale);
}
// Light: warm bands that step down like the rest of the pixels.
const lights = new Map();
export function light(color) {
  if (!lights.has(color)) {
    const [c, x] = canvas(128, 128), [r, g, b] = color.split(',').map(Number), im = x.createImageData(128, 128);
    const BANDS = 9, bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) {
      const d = Math.hypot(i - 63.5, j - 63.5) / 63.5; let v = d >= 1 ? 0 : (1 - d * d) ** 1.35;
      v = Math.floor(v * BANDS + bayer[(j % 4) * 4 + (i % 4)] / 16) / BANDS; v = Math.min(1, v);
      const p = (j * 128 + i) * 4; im.data[p] = r * v; im.data[p + 1] = g * v; im.data[p + 2] = b * v; im.data[p + 3] = 255;
    }
    x.putImageData(im, 0, 0); lights.set(color, c);
  }
  return lights.get(color);
}
