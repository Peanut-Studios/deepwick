// All sound is made here, no files. Effects are rendered to buffers before play starts, so they begin
// the moment they are asked for. Music is two loops per place, calm and fight, that run in sync.
const SR = 44100, TAU = Math.PI * 2;
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

// ---- sound recipes: each fills an array of samples. t in seconds.
const noise = () => Math.random() * 2 - 1;
const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d));
function make(len, fn) { const n = Math.floor(len * SR), b = new Float32Array(n); fn(b, n); const f = Math.min(400, n); for (let i = 0; i < f; i++) b[n - 1 - i] *= i / f; return b; }
// Tone with a pitch slide. shape: 0 sine, 1 triangle, 2 square, 3 saw.
function tone(b, { at = 0, f0, f1 = f0, len = 0.2, a = 0.002, d = 0.1, v = 0.5, shape = 0, vib = 0 }) {
  let ph = 0; const s = Math.floor(at * SR), n = Math.min(b.length - s, Math.floor(len * SR));
  for (let i = 0; i < n; i++) {
    const t = i / SR, k = i / n; ph += (f0 * (f1 / f0) ** k * (1 + vib * Math.sin(TAU * 7 * t))) / SR; const p = ph % 1;
    const w = shape === 0 ? Math.sin(TAU * p) : shape === 1 ? 4 * Math.abs(p - 0.5) - 1 : shape === 2 ? (p < 0.5 ? 0.7 : -0.7) : 1 - 2 * p;
    b[s + i] += w * v * env(t, a, d);
  }
}
// Filtered noise: lowpass from c0 to c1 (Hz), optionally minus its lows.
function hiss(b, { at = 0, len = 0.2, a = 0.001, d = 0.08, v = 0.5, c0 = 6000, c1 = 800, hp = 0 }) {
  let lp = 0, l2 = 0, h = 0; const s = Math.floor(at * SR), n = Math.min(b.length - s, Math.floor(len * SR));
  for (let i = 0; i < n; i++) { const k = i / n, c = 1 - Math.exp((-TAU * c0 * (c1 / c0) ** k) / SR); lp += (noise() - lp) * c; l2 += (lp - l2) * c; let x = l2; if (hp) { h += (x - h) * (1 - Math.exp((-TAU * hp) / SR)); x -= h; } b[s + i] += x * v * 1.7 * env(i / SR, a, d); }
}
const chime = (b, notes, step, o = {}) => notes.forEach((m, i) => { tone(b, { at: i * step, f0: mtof(m), len: 0.7, d: o.d || 0.22, v: o.v || 0.24, shape: 1 }); tone(b, { at: i * step, f0: mtof(m) * 2.01, len: 0.4, d: 0.1, v: (o.v || 0.24) * 0.4 }); });

export const SOUNDS = {
  sword: [0.2, (b) => { hiss(b, { len: 0.17, a: 0.02, d: 0.05, v: 0.75, c0: 2600, c1: 7000, hp: 900 }); tone(b, { f0: 520, f1: 240, len: 0.1, d: 0.04, v: 0.1, shape: 1 }); }],
  dagger: [0.12, (b) => hiss(b, { len: 0.1, a: 0.008, d: 0.03, v: 0.75, c0: 4500, c1: 9000, hp: 1800 })],
  spear: [0.18, (b) => { hiss(b, { len: 0.15, a: 0.012, d: 0.045, v: 0.8, c0: 1800, c1: 5200, hp: 600 }); }],
  axe: [0.24, (b) => { for (let i = 0; i < 3; i++) hiss(b, { at: i * 0.06, len: 0.07, a: 0.02, d: 0.03, v: 0.55 - i * 0.12, c0: 2200, c1: 3800, hp: 500 }); }],
  bow: [0.22, (b) => { tone(b, { f0: 190, f1: 120, len: 0.16, d: 0.045, v: 0.5, shape: 1 }); hiss(b, { len: 0.12, d: 0.03, v: 0.55, c0: 7000, c1: 3000, hp: 1500 }); }],
  staff: [0.3, (b) => { tone(b, { f0: 420, f1: 980, len: 0.2, a: 0.01, d: 0.08, v: 0.28, shape: 1 }); hiss(b, { len: 0.24, a: 0.02, d: 0.08, v: 0.35, c0: 1500, c1: 5000 }); }],
  hammer: [0.4, (b) => { tone(b, { f0: 130, f1: 38, len: 0.34, d: 0.11, v: 0.85 }); hiss(b, { len: 0.2, d: 0.045, v: 0.7, c0: 3200, c1: 300 }); }],
  hit: [0.13, (b) => { hiss(b, { len: 0.09, d: 0.022, v: 0.8, c0: 3800, c1: 900 }); tone(b, { f0: 260, f1: 110, len: 0.1, d: 0.03, v: 0.5, shape: 1 }); }],
  crit: [0.26, (b) => { hiss(b, { len: 0.12, d: 0.03, v: 0.8, c0: 7000, c1: 1000 }); tone(b, { f0: 340, f1: 90, len: 0.18, d: 0.05, v: 0.6, shape: 1 }); tone(b, { f0: 1760, len: 0.2, d: 0.06, v: 0.16 }); tone(b, { f0: 2640, len: 0.2, d: 0.05, v: 0.1 }); }],
  kill: [0.28, (b) => { tone(b, { f0: 300, f1: 55, len: 0.2, d: 0.07, v: 0.55, shape: 1 }); hiss(b, { len: 0.22, d: 0.06, v: 0.65, c0: 2600, c1: 350 }); }],
  hurt: [0.45, (b) => { tone(b, { f0: 210, f1: 62, len: 0.38, d: 0.13, v: 0.6, shape: 3 }); hiss(b, { len: 0.2, d: 0.06, v: 0.6, c0: 2500, c1: 300 }); }],
  dash: [0.22, (b) => hiss(b, { len: 0.2, a: 0.03, d: 0.06, v: 0.85, c0: 900, c1: 4200, hp: 300 })],
  coin: [0.2, (b) => { tone(b, { f0: 1318, len: 0.06, d: 0.05, v: 0.22, shape: 2 }); tone(b, { at: 0.045, f0: 1976, len: 0.15, d: 0.05, v: 0.22, shape: 2 }); }],
  heart: [0.6, (b) => chime(b, [72, 76, 79], 0.07)],
  shoot: [0.2, (b) => { tone(b, { f0: 620, f1: 230, len: 0.15, d: 0.05, v: 0.3, shape: 2 }); hiss(b, { len: 0.1, d: 0.03, v: 0.35 }); }],
  wind: [0.2, (b) => tone(b, { f0: 300, f1: 460, len: 0.17, a: 0.03, d: 0.08, v: 0.2, shape: 1 })],
  slam: [0.6, (b) => { tone(b, { f0: 96, f1: 28, len: 0.5, d: 0.17, v: 0.95 }); hiss(b, { len: 0.4, d: 0.09, v: 0.7, c0: 1800, c1: 150 }); }],
  boom: [0.6, (b) => { tone(b, { f0: 120, f1: 30, len: 0.45, d: 0.14, v: 0.7 }); hiss(b, { len: 0.55, d: 0.13, v: 0.95, c0: 4500, c1: 200 }); }],
  burst: [0.3, (b) => { hiss(b, { len: 0.26, d: 0.07, v: 0.8, c0: 5200, c1: 500 }); tone(b, { f0: 210, f1: 80, len: 0.16, d: 0.05, v: 0.4 }); }],
  freeze: [0.5, (b) => { for (let i = 0; i < 6; i++) tone(b, { at: i * 0.022, f0: 1900 + Math.random() * 2600, len: 0.3, d: 0.06, v: 0.12 }); hiss(b, { len: 0.15, d: 0.04, v: 0.45, c0: 9000, c1: 5000, hp: 3000 }); }],
  bolt: [0.3, (b) => { let g = 0; const n = b.length; for (let i = 0; i < n; i++) { if (i % 170 === 0) g = Math.random(); b[i] += noise() * g * 0.65 * Math.exp((-i / SR) * 14); } tone(b, { f0: 1500, f1: 180, len: 0.16, d: 0.05, v: 0.3, shape: 3 }); }],
  parry: [0.2, (b) => { tone(b, { f0: 2350, len: 0.18, d: 0.045, v: 0.22 }); tone(b, { f0: 3520, len: 0.16, d: 0.03, v: 0.16 }); hiss(b, { len: 0.04, d: 0.01, v: 0.5, c0: 9000, c1: 7000, hp: 2500 }); }],
  block: [0.25, (b) => { tone(b, { f0: 720, len: 0.22, d: 0.06, v: 0.3, shape: 1 }); tone(b, { f0: 1090, len: 0.2, d: 0.05, v: 0.2 }); }],
  crate: [0.25, (b) => { for (let i = 0; i < 4; i++) hiss(b, { at: i * 0.024, len: 0.07, d: 0.018, v: 0.7, c0: 2400 + i * 500, c1: 700, hp: 250 }); }],
  chest: [1.2, (b) => { hiss(b, { len: 0.1, d: 0.03, v: 0.45, c0: 1200, c1: 400 }); chime(b, [60, 64, 67, 72, 76, 79], 0.075); }],
  gate: [0.35, (b) => { hiss(b, { len: 0.3, d: 0.07, v: 0.65, c0: 3000, c1: 500, hp: 200 }); tone(b, { f0: 150, f1: 90, len: 0.2, d: 0.07, v: 0.5, shape: 2 }); }],
  open: [0.5, (b) => { hiss(b, { len: 0.3, a: 0.05, d: 0.1, v: 0.4, c0: 700, c1: 2400 }); chime(b, [67, 74], 0.08, { v: 0.18 }); }],
  spawn: [0.4, (b) => tone(b, { f0: 95, f1: 240, len: 0.36, a: 0.1, d: 0.12, v: 0.4, shape: 1, vib: 0.05 })],
  torch: [0.7, (b) => { hiss(b, { len: 0.6, a: 0.04, d: 0.17, v: 0.7, c0: 700, c1: 3000 }); chime(b, [64, 71], 0.09, { v: 0.16 }); }],
  low: [0.5, (b) => { tone(b, { f0: 392, len: 0.16, d: 0.09, v: 0.35, shape: 1 }); tone(b, { at: 0.2, f0: 330, len: 0.26, d: 0.1, v: 0.35, shape: 1 }); }],
  dark: [1.4, (b) => { tone(b, { f0: 110, f1: 41, len: 1.3, a: 0.05, d: 0.5, v: 0.6, shape: 3 }); hiss(b, { len: 1.2, a: 0.1, d: 0.4, v: 0.4, c0: 900, c1: 100 }); }],
  boon: [1.3, (b) => chime(b, [69, 73, 76, 81, 85], 0.09, { d: 0.32, v: 0.2 })],
  fusion: [1.5, (b) => { chime(b, [57, 64, 69, 73, 76, 81, 88], 0.07, { d: 0.35, v: 0.2 }); hiss(b, { len: 0.7, a: 0.2, d: 0.2, v: 0.2, c0: 2000, c1: 8000, hp: 1500 }); }],
  buy: [0.45, (b) => { tone(b, { f0: 523, len: 0.09, d: 0.06, v: 0.3, shape: 1 }); tone(b, { at: 0.06, f0: 784, len: 0.12, d: 0.07, v: 0.3, shape: 1 }); tone(b, { at: 0.12, f0: 1046, len: 0.3, d: 0.1, v: 0.28, shape: 1 }); }],
  no: [0.2, (b) => tone(b, { f0: 170, f1: 120, len: 0.16, d: 0.07, v: 0.4, shape: 2 })],
  click: [0.06, (b) => tone(b, { f0: 880, f1: 620, len: 0.05, d: 0.015, v: 0.4, shape: 1 })],
  stairs: [0.8, (b) => { for (let i = 0; i < 5; i++) { hiss(b, { at: i * 0.12, len: 0.08, d: 0.022, v: 0.6 - i * 0.09, c0: 900 - i * 90, c1: 250 }); tone(b, { at: i * 0.12, f0: 120 - i * 9, f1: 60, len: 0.09, d: 0.035, v: 0.5 - i * 0.07 }); } }],
  roar: [1.1, (b) => { let ph = 0; for (let i = 0; i < b.length; i++) { const t = i / SR; ph += (78 + 30 * Math.sin(t * 5) + 18 * noise()) / SR; b[i] += ((ph % 1) * 2 - 1) * 0.55 * Math.min(1, t * 14) * Math.exp(-t * 2.6); } hiss(b, { len: 1, a: 0.05, d: 0.28, v: 0.55, c0: 1500, c1: 300 }); }],
  disc: [0.22, (b) => { tone(b, { f0: 1250, f1: 1900, len: 0.18, a: 0.004, d: 0.06, v: 0.2, shape: 1, vib: 0.05 }); hiss(b, { len: 0.18, a: 0.004, d: 0.05, v: 0.6, c0: 6000, c1: 3000, hp: 1800 }); }],
  flask: [0.2, (b) => { hiss(b, { len: 0.16, a: 0.006, d: 0.05, v: 0.7, c0: 1400, c1: 3600, hp: 300 }); tone(b, { f0: 520, f1: 760, len: 0.1, d: 0.04, v: 0.2, shape: 1 }); }],
  bounce: [0.12, (b) => { tone(b, { f0: 1500, f1: 1100, len: 0.1, d: 0.025, v: 0.35, shape: 1 }); hiss(b, { len: 0.05, d: 0.012, v: 0.5, c0: 7000, c1: 3000, hp: 1200 }); }],
  flood: [0.9, (b) => { hiss(b, { len: 0.85, a: 0.01, d: 0.25, v: 0.9, c0: 3800, c1: 260 }); tone(b, { f0: 90, f1: 36, len: 0.6, d: 0.2, v: 0.6 }); }],
  breathe: [1.6, (b) => hiss(b, { len: 1.5, a: 0.06, d: 0.8, v: 0.9, c0: 500, c1: 2600 })],
  beam: [0.8, (b) => { tone(b, { f0: 110, f1: 165, len: 0.75, a: 0.01, d: 0.4, v: 0.35, shape: 3, vib: 0.03 }); hiss(b, { len: 0.75, a: 0.01, d: 0.35, v: 0.5, c0: 2200, c1: 900 }); }],
  gaze: [0.35, (b) => { tone(b, { f0: 1400, f1: 220, len: 0.3, d: 0.09, v: 0.35, shape: 3 }); hiss(b, { len: 0.2, d: 0.05, v: 0.4, c0: 6000, c1: 1500 }); }],
  clean: [0.5, (b) => { hiss(b, { len: 0.35, a: 0.02, d: 0.1, v: 0.35, c0: 900, c1: 3200 }); chime(b, [76, 83], 0.06, { d: 0.12, v: 0.2 }); }],
  stir: [1.3, (b) => { tone(b, { f0: 65, f1: 52, len: 1.2, a: 0.01, d: 0.45, v: 0.7, shape: 1 }); tone(b, { at: 0.02, f0: 69, f1: 55, len: 1.1, a: 0.01, d: 0.4, v: 0.45, shape: 3 }); }],
  win: [2.4, (b) => { chime(b, [60, 64, 67, 72, 67, 72, 76, 79, 84], 0.13, { d: 0.45, v: 0.22 }); tone(b, { f0: 131, len: 2.2, a: 0.02, d: 0.8, v: 0.3, shape: 1 }); }],
  fall: [1.5, (b) => { [64, 60, 57, 52].forEach((m, i) => tone(b, { at: i * 0.2, f0: mtof(m), len: 0.7, d: 0.24, v: 0.34, shape: 1 })); tone(b, { f0: 90, f1: 40, len: 0.8, d: 0.25, v: 0.45 }); }],
};
const GAP = { hit: 0.03, kill: 0.04, coin: 0.05, shoot: 0.06, crate: 0.05, parry: 0.05, burst: 0.05, boom: 0.06, block: 0.05, freeze: 0.08, bounce: 0.07, spawn: 0.12, wind: 0.09, bolt: 0.09, slam: 0.06, click: 0.03 };

// ---- music: [root note, scale steps, tempo, pattern feel]
const SONGS = {
  village: { root: 50, scale: [0, 2, 3, 5, 7, 9, 10], bpm: 88, chords: [0, 3, 6, 4], warm: true },
  garden: { root: 47, scale: [0, 2, 3, 5, 7, 9, 10], bpm: 96, chords: [0, 3, 4, 3], warm: true },
  frost: { root: 52, scale: [0, 2, 3, 5, 7, 8, 10], bpm: 92, chords: [0, 5, 6, 4] },
  chapel: { root: 48, scale: [0, 2, 3, 5, 7, 8, 11], bpm: 84, chords: [0, 3, 4, 0], warm: true },
  crypt: { root: 45, scale: [0, 2, 3, 5, 7, 8, 10], bpm: 100, chords: [0, 5, 3, 4] },
  sewers: { root: 43, scale: [0, 2, 3, 5, 7, 9, 10], bpm: 104, chords: [0, 3, 0, 6] },
  warrens: { root: 40, scale: [0, 1, 4, 5, 7, 8, 10], bpm: 112, chords: [0, 1, 0, 6] },
  hell: { root: 38, scale: [0, 1, 3, 5, 6, 8, 10], bpm: 126, chords: [0, 1, 4, 3] },
};

export class Audio {
  constructor() { this.ctx = null; this.buf = {}; this.raw = {}; this.last = {}; this.vol = { sfx: 0.8, music: 0.55 }; this.songs = {}; this.now = null; this.want = null; this.heat = 0; }
  // Rendering needs no permission, only playing does.
  render() { for (const [k, [len, fn]] of Object.entries(SOUNDS)) if (!this.raw[k]) { const b = make(len, fn); let p = 0; for (const x of b) p = Math.max(p, Math.abs(x)); const g = 0.82 / (p || 1); for (let i = 0; i < b.length; i++) b[i] *= g; this.raw[k] = b; } }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    try {
      this.render();
      this.ctx = new C({ latencyHint: 'interactive' });
      const c = this.ctx, lim = c.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 6; lim.attack.value = 0.002; lim.release.value = 0.12; lim.connect(c.destination);
      this.out = lim; this.sfx = c.createGain(); this.sfx.connect(lim); this.mus = c.createGain(); this.mus.connect(lim);
      for (const [k, b] of Object.entries(this.raw)) { const q = c.createBuffer(1, b.length, SR); q.copyToChannel(b, 0); this.buf[k] = q; }
      this.volumes(); if (this.want) this.song(this.want);
    } catch { this.ctx = null; }
  }
  volumes(v) { if (v) this.vol = { ...this.vol, ...v }; if (this.ctx) { this.sfx.gain.value = this.vol.sfx ** 1.5 * 0.9; this.mus.gain.value = this.vol.music ** 1.5; } }
  play(k, { v = 1, rate = 1, pan = 0 } = {}) {
    const c = this.ctx; if (!c || c.state !== 'running' || !this.buf[k] || this.vol.sfx <= 0) return false;
    const t = c.currentTime; if (t - (this.last[k] ?? -9) < (GAP[k] ?? 0.02)) return false; this.last[k] = t;
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = this.buf[k]; s.playbackRate.value = rate * (0.95 + Math.random() * 0.1); g.gain.value = v; s.connect(g);
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-0.7, Math.min(0.7, pan)); g.connect(p); p.connect(this.sfx); } else g.connect(this.sfx);
    s.start(); return true;
  }
  async song(name) {
    this.want = name; if (!this.ctx || this.now?.name === name) return;
    this.songs[name] ||= Promise.all([renderSong(SONGS[name], false), renderSong(SONGS[name], true)]);
    const pair = await this.songs[name]; if (this.want !== name || this.now?.name === name) return;
    const c = this.ctx, t = c.currentTime + 0.05, old = this.now;
    if (old) for (const g of old.gains) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.35); } if (old) for (const s of old.src) s.stop(t + 2);
    const gains = [], src = pair.map((b, i) => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; g.gain.setValueAtTime(0.0001, t); s.connect(g); g.connect(this.mus); s.start(t); gains[i] = g; return s; });
    this.now = { name, gains, src }; this.heat = -1; this.fight(this.hot || 0);
  }
  // 0 calm, 1 fight, 1.25 boss: the drums and bass fade in over the same tune.
  fight(h) { this.hot = h; if (!this.now || this.heat === h) return; this.heat = h; const t = this.ctx.currentTime; this.now.gains[0].gain.setTargetAtTime(h ? 0.75 : 1, t, 0.5); this.now.gains[1].gain.setTargetAtTime(h, t, h ? 0.18 : 0.9); }
  sleep(on) { if (!this.ctx) return; if (on) this.ctx.suspend(); else this.ctx.resume(); }

  // Sounds for what happened in a run.
  handle(e, run) {
    const pan = e.x !== undefined ? (e.x - run.p.x) / 230 : 0, P = (k, v = 1, rate = 1) => this.play(k, { v, rate, pan });
    switch (e.t) {
      case 'attack': P(e.cls, e.cls === 'hammer' ? 0 : 0.42); break;
      case 'hit': P(e.crit ? 'crit' : 'hit', e.crit ? 0.7 : e.src === 'hit' ? 0.55 : 0.3); break;
      case 'kill': P('kill', e.boss ? 1 : 0.6, e.boss ? 0.6 : e.elite ? 0.8 : 1); break;
      case 'hurt': P('hurt', 0.95); break; case 'dash': P('dash', 0.55); break;
      case 'coin': this.play('coin', { v: 0.3, rate: 1 + Math.min(0.5, (this.coinRun = this.ctx && this.ctx.currentTime - (this.coinT || 0) < 0.5 ? (this.coinRun || 0) + 0.03 : 0)) }); if (this.ctx) this.coinT = this.ctx.currentTime; break;
      case 'heal': P('heart', 0.6); break; case 'shoot': P('shoot', e.big ? 0.55 : 0.35, e.big ? 0.75 : 1); break;
      case 'slam': P(e.foe ? 'slam' : 'hammer', e.foe ? 0.9 : 0.75); break; case 'thud': P('slam', 0.8, 1.2); break;
      case 'boom': P('boom', e.mine ? 0.5 : 0.75); break; case 'burst': P('burst', 0.5); break; case 'steam': P('burst', 0.6, 1.4); break;
      case 'freeze': P('freeze', 0.5); break; case 'bolt': this.play('bolt', { v: 0.45 }); break; case 'parry': P('parry', 0.5); break; case 'block': P('block', 0.5); break;
      case 'crate': P('crate', 0.6); break; case 'chest': P('chest', 0.7); break; case 'gates': this.play(e.shut ? 'gate' : 'open', { v: 0.65 }); break;
      case 'spawn': P('spawn', e.boss ? 0.8 : 0.4, e.boss ? 0.6 : 1); break; case 'sconce': case 'relight': this.play('torch', { v: 0.75 }); break;
      case 'torchlow': this.play('low', { v: 0.7 }); break; case 'dark': this.play('dark', { v: 0.8 }); break; case 'boon': this.play('boon', { v: 0.6 }); break; case 'fusion': this.play('fusion', { v: 0.7 }); break;
      case 'buy': case 'equip': case 'reroll': this.play('buy', { v: 0.55 }); break; case 'boss': case 'rage': case 'split': case 'lastlight': case 'mimic': this.play('roar', { v: 0.8, rate: e.t === 'mimic' ? 1.4 : 1 }); break;
      case 'bossdown': this.play('win', { v: 0.75 }); break; case 'revive': this.play('torch', { v: 1 }); break; case 'summon': case 'shield': P('spawn', 0.5, 1.4); break;
      case 'clean': this.play('clean', { v: 0.5 }); break; case 'blaze': case 'trial': this.play('torch', { v: 1, rate: e.t === 'blaze' ? 0.8 : 1 }); if (e.t === 'blaze') this.play('boon', { v: 0.5 }); break; case 'escape': P('dash', 0.6, 0.6); break;
      case 'bounce': P('bounce', e.mine ? 0.16 : 0.3); break; case 'flood': this.play('flood', { v: 0.8 }); break; case 'breathe': this.play('breathe', { v: 0.7 }); break; case 'beams': this.play('beam', { v: 0.7 }); break; case 'gaze': P('gaze', 0.5); break; case 'stir': this.play('stir', { v: 0.7 }); break;
      case 'blink': case 'burrow': case 'surface': P('dash', 0.4, 1.4); break; case 'lob': case 'leap': P('dash', 0.45, 0.8); break; case 'bite': P('dagger', 0.35, 0.8); break; case 'ward': P('block', 0.4, 1.3); break; case 'wardbreak': P('freeze', 0.7, 0.7); break;
      case 'over': this.play(e.how === 'fell' ? 'fall' : 'win', { v: 0.8 }); break; case 'floor': this.play('stairs', { v: 0.7 }); break;
      default:
    }
  }
}

// Renders one 16 bar loop. hot = only the fight layer (drums, driving bass).
export function renderSong(S, hot) {
  const beat = 60 / S.bpm, bars = 8, len = bars * 4 * beat, rate = 32000, tail = 2.2;
  const O = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const c = new O(1, Math.ceil((len + tail) * rate), rate);
  let seed = S.root * 97 + (hot ? 5 : 1); const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const deg = (n, oct = 0) => S.root + 12 * (Math.floor(n / 7) + oct) + S.scale[((n % 7) + 7) % 7];
  const mix = c.createGain(); mix.gain.value = 0.9; mix.connect(c.destination);
  const dl = c.createDelay(1), fb = c.createGain(), wet = c.createGain(), lp = c.createBiquadFilter(); dl.delayTime.value = beat * 0.75; fb.gain.value = 0.34; wet.gain.value = 0.3; lp.frequency.value = 1700; dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(wet); wet.connect(mix);
  const note = (t, m, d, v, type, cut, a = 0.006, send = 0) => {
    const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(); o.type = type; o.frequency.value = mtof(m); f.frequency.setValueAtTime(cut, t); f.frequency.exponentialRampToValueAtTime(Math.max(120, cut * 0.3), t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0006, t + d); o.connect(f); f.connect(g); g.connect(mix); if (send) { const s = c.createGain(); s.gain.value = send; g.connect(s); s.connect(dl); } o.start(t); o.stop(t + d + 0.03);
  };
  const nb = c.createBuffer(1, rate, rate), nd = nb.getChannelData(0); for (let i = 0; i < rate; i++) nd[i] = rnd() * 2 - 1;
  const hit = (t, d, v, type, freq) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = nb; f.type = type; f.frequency.value = freq; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0006, t + d); s.connect(f); f.connect(g); g.connect(mix); s.start(t, rnd() * 0.5, d + 0.02); };
  const drum = (t, f0, f1, d, v) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d * 0.6); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0006, t + d); o.connect(g); g.connect(mix); o.start(t); o.stop(t + d + 0.02); };
  // A tune of eight bars: a motif, its answer, the motif again, an ending.
  const motif = Array.from({ length: 8 }, () => (rnd() < 0.62 ? Math.floor(rnd() * 5) : null)); motif[0] = 0;
  for (let b = 0; b < bars; b++) {
    const t0 = b * 4 * beat, ch = S.chords[Math.floor(b / 2) % 4];
    if (!hot) {
      for (const n of [0, 2, 4]) note(t0, deg(ch + n, 1), 4 * beat, 0.035, 'sawtooth', S.warm ? 900 : 560, 0.5 * beat);
      note(t0, deg(ch, 0), 3.6 * beat, 0.17, 'triangle', 500, 0.03);
      const arp = [0, 2, 4, 7, 4, 2, 4, 2];
      for (let i = 0; i < 8; i++) if (S.warm || rnd() < 0.72) note(t0 + (i * beat) / 2, deg(ch + arp[i], 2), 0.55, 0.075, 'triangle', 2400, 0.003, 0.6);
      if (b % 4 !== 3 || S.warm) motif.forEach((m, i) => { if (m !== null && (b % 2 === 0 || i < 5)) note(t0 + (i * beat) / 2, deg(ch + m + (b % 4 === 1 ? 1 : 0), 3), S.warm ? 0.7 : 0.9, 0.06, S.warm ? 'triangle' : 'square', S.warm ? 3000 : 1300, 0.005, 0.8); });
    } else {
      for (let i = 0; i < 16; i++) {
        const t = t0 + (i * beat) / 4;
        if (i % 8 === 0 || i === 6 || (i === 11 && b % 2)) drum(t, 120, 42, 0.26, 0.55);
        if (i % 8 === 4) { hit(t, 0.16, 0.24, 'bandpass', 1700); drum(t, 210, 130, 0.12, 0.2); }
        if (i % 2 === 0) hit(t, 0.035, i % 4 === 2 ? 0.1 : 0.055, 'highpass', 7000);
        if (b % 4 === 3 && i > 11) drum(t, 260 - i * 9, 90, 0.16, 0.3);
        if ([0, 2, 3, 6, 8, 10, 11, 14].includes(i)) note(t, deg(ch + (i === 14 ? 4 : i === 6 ? 2 : 0), 0), 0.2, 0.17, 'sawtooth', 620, 0.004);
      }
      if (b % 2 === 0) for (const n of [0, 4]) note(t0, deg(ch + n, 2), 0.5, 0.07, 'sawtooth', 1500, 0.01, 0.5);
    }
  }
  return c.startRendering().then((b) => { // fold the ringing end onto the start, so the loop has no seam
    const d = b.getChannelData(0), n = Math.floor(len * rate), out = new Float32Array(n); out.set(d.subarray(0, n)); for (let i = n; i < d.length; i++) out[i - n] += d[i];
    let p = 0; for (const x of out) p = Math.max(p, Math.abs(x)); const g = hot ? Math.min(1, 0.8 / p) : 0.5 / p; for (let i = 0; i < n; i++) out[i] *= g; // the calm layer has no drums: lift it
    const r = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: rate }); r.copyToChannel(out, 0); return r;
  });
}
export const SONG_NAMES = Object.keys(SONGS);
export { SONGS };
