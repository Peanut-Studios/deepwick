// Ending times over several seeds and skills. Usage: node tools/sweep.mjs [seeds] [skills, comma separated] [maxMinutes]
import { playGame } from './balance.mjs';
const [n = 4, skills = '0.3,0.6,0.9', max = 240] = process.argv.slice(2);
for (const sk of skills.split(',').map(Number)) {
  for (let s = 1; s <= Number(n); s++) {
    const r = playGame(s, sk, Number(max));
    const first = r.runs.slice(0, 6).map((x) => `${x.from}>${x.floor}(${x.time.toFixed(0)}s${x.how === 'fell' ? ' fell' : ''})`).join(' ');
    console.log(`skill ${sk} seed ${s}: ${r.g.meta.won ? 'won' : 'NOT'} ${r.minutes.toFixed(0)}m ${r.delves} delves, bosses ${[3, 6, 9, 12, 15, 18, 21].map((f) => (r.marks[f] ? r.marks[f].toFixed(0) : '-')).join('/')}m, fell ${r.runs.filter((x) => x.how === 'fell').length} | ${first}`);
  }
}
