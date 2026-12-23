// Prints a bot game from the first delve to the ending. Usage: node tools/balance.mjs [seed] [skill] [maxMinutes] [quiet]
import { Game } from '../game/js/meta.js';
import { Bot, playRun } from '../game/js/bot.js';
import { fmt } from '../game/js/data.js';

export function playGame(seed, skill, maxMin = 240, log = null) {
  const g = new Game(), bot = new Bot({ seed, skill });
  let t = 0, n = 0; const marks = {}, runs = [];
  while (!g.meta.won && t < maxMin * 60) {
    const run = g.startRun(seed * 1000 + n);
    const orig = run.emit.bind(run);
    run.emit = (k, o) => { if (k === 'bossdown') { g.bossDown(o.floor, o.boss); marks[o.floor] ??= (t + run.time) / 60; } if (k === 'hurt') { const why = o.dark ? 'dark' : run.lastHurt; hurts[why] = (hurts[why] || 0) + 1; } orig(k, o); };
    const hurts = {};
    playRun(run, bot);
    t += run.time + 14; n++;
    const from = run.startFloor, boons = Object.values(run.boons).reduce((a, b) => a + b, 0), deaths = Object.entries(hurts).sort((a, b) => b[1] - a[1]).slice(0, 4).map((x) => x.join(':')).join(' ');
    const res = g.endRun() || { how: 'timeout', floor: run.floor, kept: 0 };
    runs.push({ from, floor: res.floor, time: run.time, how: res.how });
    const buys = bot.shop(g);
    log?.(`${String(n).padStart(3)} ${(t / 60).toFixed(1).padStart(6)}m  F${from}>${res.floor} ${res.how.padEnd(5)} ${run.time.toFixed(0).padStart(4)}s torch ${run.torchMax} hp ${run.p.max} kills ${String(run.kills).padStart(3)} boons ${boons} ${run.p.weapon.padEnd(9)} +${fmt(res.kept).padEnd(6)} buys ${buys.length} | ${deaths}`);
  }
  return { g, minutes: t / 60, delves: n, marks, runs };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const [seed = 1, skill = 0.7, max = 240, quiet] = process.argv.slice(2);
  const r = playGame(Number(seed), Number(skill), Number(max), quiet ? null : console.log);
  console.log(`won ${r.g.meta.won} in ${r.minutes.toFixed(0)} min, ${r.delves} delves, bosses at`, Object.entries(r.marks).map(([f, m]) => `F${f} ${m.toFixed(0)}m`).join(', '), 'tree', Object.entries(r.g.meta.tree).map((x) => x.join(':')).join(' '));
}
