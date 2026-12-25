// The page around the canvas: HUD, village, menus. Builds HTML from the game and the run; main.js handles the clicks.
import { TREE, TREE_IDS, WEAPONS, WEAPON_IDS, CLASSES, RARITY, HEROES, BOONS, FUSIONS, SHOP, FOES, BESTIARY, BIOMES, LAST_FLOOR, MOODS, BASE, volley, MYTHICS, BRAZIER, isBossFloor, campOf, biomeOf, fmt } from './data.js';
import { ATLAS } from './atlas.js';

export const $ = (s) => document.querySelector(s);
const SHEET = { w: 512, h: 445 };
export function setSheetSize(w, h) { SHEET.w = w; SHEET.h = h; }
// A sprite as an HTML element, scaled by a whole number.
export function spr(name, scale = 2, frame = 0, style = '') {
  const f = (ATLAS[name] || ATLAS[`${name}_idle`] || ATLAS.skull)[frame] || [0, 0, 1, 1];
  return `<i class="spr" style="width:${f[2] * scale}px;height:${f[3] * scale}px;background-position:-${f[0] * scale}px -${f[1] * scale}px;background-size:${SHEET.w * scale}px ${SHEET.h * scale}px;${style}"></i>`;
}
// Item sprites sit in a box with empty borders: icons use only the painted part, so they come out big.
const tights = {};
let pixels = null;
export function readPixels(img) { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0); pixels = x.getImageData(0, 0, img.width, img.height); }
function tight(name) {
  if (tights[name]) return tights[name];
  const [X, Y, W, H] = (ATLAS[name] || ATLAS.skull)[0]; let a = W, b = H, c = 0, d = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (pixels.data[((Y + y) * pixels.width + X + x) * 4 + 3] > 20) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x + 1); d = Math.max(d, y + 1); }
  return (tights[name] = [X + a, Y + b, c - a, d - b]);
}
const fit = (name, max) => { const f = (ATLAS[name] || ATLAS.skull)[0]; return Math.max(1, Math.floor(max / Math.max(f[2], f[3]))); };
export const icon = (name, max = 48) => { const f = tight(name), k = Math.max(1, Math.min(5, Math.floor(max / Math.max(f[2], f[3])))); return `<i class="spr" style="width:${f[2] * k}px;height:${f[3] * k}px;background-position:-${f[0] * k}px -${f[1] * k}px;background-size:${SHEET.w * k}px ${SHEET.h * k}px"></i>`; };
const cache = new WeakMap();
// Writes HTML only when it changed, so buttons are never replaced under the mouse.
export function put(el, html) { if (cache.get(el) !== html) { cache.set(el, html); el.innerHTML = html; return true; } return false; }

// What a plain hit really does with your upgrades (kit) and, in a delve, your boons.
export const weaponStats = (id, copies = 1, kit = null, boon = () => 0) => {
  const w = WEAPONS[id], c = CLASSES[w.cls], [n, part] = volley(w);
  return { n, dmg: c.dmg * RARITY[w.rarity].mult * (1 + 0.08 * Math.min(10, copies - 1)) * part * (kit?.might || 1) * (1 + 0.25 * boon('heavy')), rate: c.rate * (1 + (kit?.haste || 0) + 0.18 * boon('quick')) };
};
const hits = (s) => `${fmt(Math.round(s.dmg))}${s.n > 1 ? ` × ${s.n}` : ''}`;

// ---------------------------------------------------------------- HUD
let hud = {};
export function resetHud() { hud = {}; $('#bossbar').hidden = true; $('#hint').classList.remove('on'); }
const set = (k, v, fn) => { if (hud[k] !== v) { hud[k] = v; fn(v); } };
export function drawHud(run) {
  const p = run.p, hp = Math.max(0, p.hp);
  set('hp', `${hp}/${p.max}`, () => {
    let h = ''; for (let i = 0; i < p.max; i += 2) h += spr(hp >= i + 2 ? 'ui_heart_full' : hp === i + 1 ? 'ui_heart_half' : 'ui_heart_empty', 2);
    put($('#hearts'), h); $('#hearts').classList.toggle('low', hp <= 2);
  });
  const k = run.torch / run.torchMax;
  set('torch', Math.round(k * 214), (v) => { $('#torchFill').style.transform = `scaleX(${v / 214})`; $('#torchTip').style.left = `${(v / 214) * 100}%`; });
  set('torchN', Math.ceil(run.torch), (v) => { $('#torchNum').textContent = v; });
  set('torchLow', run.torch <= 10, (v) => $('#torch').classList.toggle('low', v));
  set('gold', Math.floor(run.gold), (v) => { $('#gold').textContent = fmt(v); });
  set('boons', JSON.stringify([run.boons, run.fusions]), () => {
    put($('#boons'), Object.entries(run.boons).map(([id, n]) => `<div class="bi" data-tip="boon:${id}">${icon(BOONS[id].icon, 34)}${n > 1 ? `<b>${n}</b>` : ''}</div>`).join('')
      + Object.entries(run.fusions).filter(([, on]) => on).map(([id]) => `<div class="bi fuse" data-tip="fusion:${id}">${icon(BOONS[FUSIONS[id].from[0]].icon, 34)}</div>`).join(''));
  });
  set('floor', run.floor, (f) => put($('#floorName'), `<b>Floor ${f}</b>${BIOMES[biomeOf(f)].name}`));
  set('arms', p.weapon, (id) => { const w = WEAPONS[id]; put($('#arms'), `<span style="color:${RARITY[w.rarity].color}">${w.name}</span><span class="pips"></span>`); hud.pips = null; });
  const S = run.S, part = p.dashes < S.dashes ? 1 - Math.max(0, p.dashCd) / S.dashCd : 0;
  set('pips', `${p.dashes}|${S.dashes}|${Math.round(part * 11)}`, () => put($('#arms .pips'), Array.from({ length: S.dashes }, (_, i) => `<i><b style="width:${i < p.dashes ? 100 : i === p.dashes ? Math.round(part * 11) * 9 : 0}%"></b></i>`).join('')));
  const bosses = run.foes.filter((f) => f.boss), b = bosses[0];
  set('boss', b ? `${b.kind}|${run.mood}` : '', (v) => { $('#bossbar').hidden = !v; if (v) { put($('#bossName'), `${FOES[b.kind].name}<small style="color:${MOODS[run.mood].color}">${MOODS[run.mood].name}</small>`); hud.bossMax = run.bossMax || b.max; } });
  const M = MOODS[run.mood], next = MOODS[run.mood + 1];
  set('mood', run.mood, (v) => { $('#stirName').textContent = M.name; $('#stir').style.setProperty('--c', M.color); if (v && hud.stirOn) { $('#stir').classList.remove('up'); void $('#stir').offsetWidth; $('#stir').classList.add('up'); } hud.stirOn = true; });
  set('stir', next ? Math.floor(((run.stir - M.at) / (next.at - M.at)) * 58) : 58, (v) => { $('#stirFill').style.transform = `scaleX(${Math.max(0, v) / 58})`; });
  if (b) { const sum = bosses.reduce((s, f) => s + Math.max(0, f.hp), 0); set('bossHp', Math.round((sum / hud.bossMax) * 400), (v) => { for (const s of ['#bossFill', '#bossLag']) $(s).style.transform = `scaleX(${v / 400})`; }); }
  minimap(run);
}
function minimap(run) {
  const m = run.map, el = $('#minimap'), key = `${run.floor}|${run.roomId}|${[...run.discovered].join()}|${m.rooms.map((r) => r.state[0]).join('')}|${m.props.filter((q) => q.used || q.open).length}|${run.torch <= 10}`;
  if (hud.map === key) return; hud.map = key;
  const x0 = Math.min(...m.rooms.map((r) => r.x)) - 1, y0 = Math.min(...m.rooms.map((r) => r.y)) - 1, x1 = Math.max(...m.rooms.map((r) => r.x + r.w)) + 1, y1 = Math.max(...m.rooms.map((r) => r.y + r.h)) + 1;
  el.width = x1 - x0; el.height = y1 - y0; const k = m.boss ? 3 : 2;
  el.style.width = `${el.width * k}px`; el.style.height = `${el.height * k}px`;
  const c = el.getContext('2d'); c.translate(-x0, -y0);
  for (const h of m.halls) if (run.discovered.has(h.a) || run.discovered.has(h.b)) { c.fillStyle = '#6b5684'; c.fillRect(h.x, h.y, h.w, h.h); }
  for (const r of m.rooms) {
    const seen = run.discovered.has(r.id), near = r.links.some((l) => run.discovered.has(l));
    const way = run.torch <= 10 && m.props.some((q) => q.room === r.id && q.kind === 'stairs');
    if (!seen && !near && !way) continue;
    c.fillStyle = r.id === run.roomId ? '#ffb03c' : !seen ? '#332844' : r.state === 'done' ? '#7d6898' : '#4f3f66'; c.fillRect(r.x, r.y, r.w, r.h);
    if (!seen && !way) continue;
    const mark = m.props.find((q) => q.room === r.id && ((q.kind === 'stairs') || (['chest', 'angel', 'shop', 'brazier'].includes(q.kind) && !q.used)));
    if (mark) { c.fillStyle = { stairs: '#fff', chest: '#ffd257', angel: '#8fdcff', shop: '#9be64a', brazier: '#ff6a2a' }[mark.kind]; c.fillRect(r.cx - 1, r.cy - 1, 3, 3); }
  }
}
export function banner(title, sub, col = '') { const b = $('#banner'); b.innerHTML = `<h2 style="color:${col || '#f3e9da'}">${title}</h2><p>${sub}</p>`; b.classList.remove('on'); void b.offsetWidth; b.classList.add('on'); }
export function hint(html) { const h = $('#hint'); if (html) put(h, html); h.classList.toggle('on', !!html); }
export function clearToasts() { $('#toasts').innerHTML = ''; }
// key: a newer one with the same key takes the old one's place, and dropToast(key) removes it when it is no longer true.
export const dropToast = (key) => $('#toasts').querySelectorAll(`[data-key="${key}"]`).forEach((d) => d.remove());
export function toast(html, col = '', ms = 2600, key = '') {
  if (key) dropToast(key);
  const box = $('#toasts'); while (box.children.length > 2) box.firstChild.remove();
  const d = document.createElement('div'); d.className = 'toast'; if (key) d.dataset.key = key; if (col) d.style.setProperty('--c', col); d.innerHTML = html; box.append(d);
  setTimeout(() => { d.classList.add('bye'); setTimeout(() => d.remove(), 320); }, ms);
}

// ---------------------------------------------------------------- the village
export const view = { tab: 'tree', node: 'wick', pop: '' };
const TABS = { tree: 'Upgrades', armory: 'Armory', heroes: 'Heroes', book: 'Bestiary' };
export function drawHome(game) {
  const m = game.meta, h = HEROES[m.hero], w = WEAPONS[m.weapon];
  const can = TREE_IDS.some((id) => game.canBuy(id)), hero = Object.entries(HEROES).some(([id, x]) => !m.heroes[id] && x.cost <= m.gold);
  const dots = { tree: can, armory: Object.values(m.news).some(Boolean), heroes: hero };
  const camps = BIOMES.map((b, i) => { const f = campOf(i), ok = m.camps.includes(f); return `<button data-act="camp" data-v="${f}" class="${m.camp === f ? 'on' : ''}" ${ok ? '' : 'disabled'} data-tip="camp:${f}">${ok ? `Floor<b>${f}</b>` : 'Shut<b>?</b>'}</button>`; }).join('');
  put($('#home'), `<div class="left"><h1 class="logo">Deepwick</h1><p>One torch. One more floor.</p>
    <div class="who"><h3>${h.name} ${m.best ? `<small style="font-size:19px;color:var(--dim)">deepest: floor ${m.best}</small>` : ''}</h3><p>${h.text}. Carries: <b style="color:${RARITY[w.rarity].color}">${w.name}</b></p>
    ${m.camps.length > 1 ? `<div class="camps">${camps}</div>` : '<div style="height:16px"></div>'}<button class="btn go" data-act="descend">Descend<kbd>Enter</kbd></button></div></div>
    <div class="right"><div class="tabs">${Object.entries(TABS).map(([id, n]) => `<button class="tab ${view.tab === id ? 'on' : ''}" data-act="tab" data-v="${id}">${n}${dots[id] && view.tab !== id ? '<i class="dot"></i>' : ''}</button>`).join('')}<div class="bank">${spr('coin', 3)}<span id="bank">${fmt(m.gold)}</span></div><button class="btn small gear" data-act="settings">Menu</button></div>
    <div class="panel sheet">${{ tree, armory, heroes, book }[view.tab](game)}</div></div>`);
}
function tree(game) {
  const X = (c) => ((c + 3.45) / 7.9) * 100, Y = (r) => ((r + 3.42) / 6.95) * 100;
  let lines = '', nodes = '';
  for (const id of TREE_IDS) {
    const n = TREE[id], lv = game.level(id), open = game.open(id);
    if (n.need) { const q = TREE[n.need]; lines += `<line class="${lv || (open && game.level(n.need)) ? 'on' : ''}" x1="${X(q.pos[0])}%" y1="${Y(q.pos[1])}%" x2="${X(n.pos[0])}%" y2="${Y(n.pos[1])}%"/>`; }
    const cls = !open ? 'shut' : game.maxed(id) ? 'max' : `${lv ? 'has' : ''} ${game.canBuy(id) ? 'can' : ''}`;
    nodes += `<button class="node ${cls} ${view.pop === id ? 'pop' : ''}" data-act="node" data-v="${id}" style="left:${X(n.pos[0])}%;top:${Y(n.pos[1])}%">${icon(n.icon, 44)}<span class="lv">${game.maxed(id) ? 'max' : open ? (lv ? `${lv}/${n.max} · ` : '') + fmt(game.cost(id)) : '?'}</span></button>`;
  }
  return `<div class="tree"><svg>${lines}</svg>${nodes}</div>${nodeInfo(game, view.node)}`;
}
export function nodeInfo(game, id) {
  const n = TREE[id], lv = game.level(id), open = game.open(id), max = game.maxed(id);
  const total = max && n.max > 1 ? `, all ${n.max} levels` : '';
  return `<div class="info" id="info">${icon(n.icon, 44)}<div><h3>${n.name} <small style="color:var(--dim)">${lv}/${n.max}</small></h3><p>${open ? n.text + (n.max > 1 ? ' per level' : '') + total : `Opens after ${TREE[n.need].name}`}</p></div><div class="cost ${game.canBuy(id) || max ? '' : 'no'}">${max ? 'Done' : `${fmt(game.cost(id))}<small>${game.canBuy(id) ? 'Click to buy' : open ? 'Not enough gold yet' : 'Locked'}</small>`}</div></div>`;
}
function armory(game) {
  const m = game.meta, kit = game.kit(), own = WEAPON_IDS.filter((id) => m.armory[id]).length;
  // Yours first, the best ones on top.
  const order = WEAPON_IDS.slice().sort((a, b) => !!m.armory[b] - !!m.armory[a] || (m.armory[a] ? WEAPONS[b].rarity - WEAPONS[a].rarity : 0));
  return `<div class="scroll"><p class="lead">Weapons you find in a delve are yours for good. Finding one again makes it 8% stronger. ${own} of ${WEAPON_IDS.length} found.</p><div class="grid">${order.map((id) => {
    const w = WEAPONS[id], n = m.armory[id] || 0, r = RARITY[w.rarity], s = weaponStats(id, n || 1, kit);
    if (!n) return `<div class="card off"><div class="pic">${icon(w.spr, 60)}</div><div><h3>Not found yet</h3><p>${r.name} ${CLASSES[w.cls].name.toLowerCase()}${w.rarity === 4 ? '. Cinder Maw has it' : ''}</p></div></div>`;
    return `<button class="card ${m.weapon === id ? 'on' : ''}" style="--c:${r.color}" data-act="weapon" data-v="${id}"><div class="pic">${icon(w.spr, 60)}</div><div><h3>${w.name}</h3><small>${CLASSES[w.cls].name} · ${hits(s)} dmg, ${s.rate.toFixed(1)}/s${n > 1 ? ` · +${n - 1}` : ''}</small><p>${w.text || CLASSES[w.cls].how}</p></div></button>`;
  }).join('')}</div></div>`;
}
function heroes(game) {
  const m = game.meta;
  return `<div class="scroll"><div class="grid heroes">${Object.entries(HEROES).map(([id, h]) => {
    const own = m.heroes[id], look = h.looks[m.looks[id] || 0];
    return `<div class="card ${m.hero === id ? 'on' : ''}"><div class="pic" style="width:66px;height:92px">${spr(`${look}_idle`, 3, 0)}</div><div><h3>${h.name}</h3><p>${h.text}</p>${own
      ? `<div class="row" style="justify-content:flex-start;gap:12px">${m.hero === id ? '' : `<button class="btn small" data-act="hero" data-v="${id}">Pick</button>`}<button class="btn small" data-act="look" data-v="${id}">Other look</button></div>`
      : `<button class="btn small ${m.gold >= h.cost ? 'go' : ''}" data-act="buyhero" data-v="${id}" ${m.gold >= h.cost ? '' : 'disabled'}>Hire for ${fmt(h.cost)}</button> <small>brings a ${CLASSES[WEAPONS[h.start].cls].name.toLowerCase()}</small>`}</div></div>`;
  }).join('')}</div></div>`;
}
function book(game) {
  const m = game.meta, seen = BESTIARY.filter((k) => m.seen[k]).length;
  return `<div class="scroll"><p class="lead">What lives down there, once you have beaten it. ${seen} of ${BESTIARY.length}. Falls: ${m.stats.falls}. Delves: ${m.stats.delves}. Slain: ${fmt(m.stats.kills)}.</p><div class="grid heroes">${BESTIARY.map((k) => {
    const f = FOES[k], n = m.seen[k] || 0, name = k === 'mimic' ? 'chest_mimic_open' : `${f.spr}_idle`;
    return `<div class="card ${n ? '' : 'off'}" ${f.boss && n ? 'style="--c:#ff7a6a"' : ''}><div class="pic" style="width:70px;height:76px">${spr(name, Math.max(1, Math.min(4, fit(name, 74))), k === 'mimic' ? 2 : 0)}</div><div><h3>${n ? f.name : '???'}</h3><p>${n ? f.lore : 'Not beaten yet'}</p>${n ? `<small>${n} beaten</small>` : ''}</div></div>`;
  }).join('')}</div></div>`;
}

// ---------------------------------------------------------------- choices
export function modal(html) { const m = $('#modal'); if (!html) { m.hidden = true; cache.delete(m); m.innerHTML = ''; return; } put(m, `<div class="panel box">${html}</div>`); m.hidden = false; $('#banner').classList.remove('on'); }
const weaponCard = (id, copies, tag, run) => {
  const w = WEAPONS[id], c = CLASSES[w.cls], r = RARITY[w.rarity], s = weaponStats(id, copies, run.kit, (b) => run.boon(b));
  return `<div class="pick" style="--c:${r.color}"><div class="lvl">${tag}</div><div class="pic">${icon(w.spr, 72)}</div><h3>${w.name}</h3><div class="lvl">${r.name} ${c.name.toLowerCase()}</div><p>${c.how}${w.text ? `.<br>${w.text}` : ''}</p><div class="lvl">${hits(s)} damage, ${s.rate.toFixed(1)} a second</div></div>`;
};
export function offerHtml(run) {
  const o = run.offer;
  if (o.kind === 'boon') {
    const cards = o.picks.map((id, i) => {
      const b = BOONS[id], n = run.boon(id) + 1;
      const fu = Object.values(FUSIONS).find((f) => f.from.includes(id) && !run.boon(id) && f.from.some((x) => x !== id && run.boon(x)));
      return `<button class="pick" data-act="choose" data-v="${id}" ${fu ? 'style="--c:#ffd257"' : ''}><kbd>${i + 1}</kbd><div class="pic">${icon(b.icon, 64)}</div><h3>${b.name}</h3><div class="lvl">${b.max > 1 ? `Level ${n} of ${b.max}` : 'One of a kind'}</div><p>${b.text(n)}</p>${fu ? `<div class="fuse"><b>${fu.name}:</b> ${fu.text}</div>` : ''}</button>`;
    }).join('');
    return `<h2>${o.why === 'start' ? 'Before you go' : o.why === 'shop' ? 'Bottled Prayer' : 'An angel, slightly lost'}</h2><p class="sub">${o.why === 'start' ? `Take something for the road.${run.startTotal > 1 ? ` <b>${run.startTotal - run.queue.filter((q) => q.why === 'start').length} of ${run.startTotal}</b>` : ''}` : 'Pick one. It stays with you until this delve ends.'}</p><div class="picks">${cards}</div>${run.rerolls > 0 ? `<button class="btn small" data-act="choose" data-v="reroll">Other boons (${run.rerolls} left)<kbd>R</kbd></button>` : ''}`;
  }
  if (o.kind === 'weapon') {
    const A = run.kit.armory, worth = (id) => { const s = weaponStats(id, A[id] || 1); return s.dmg * s.n * s.rate; }, up = WEAPONS[o.id].rarity - WEAPONS[run.p.weapon].rarity, more = worth(o.id) / worth(run.p.weapon);
    // Orange only for a plain better one. When the kinds differ it is a matter of taste.
    const take = up >= 0 && more >= 0.98, keep = up <= 0 && more < 0.98;
    return `<h2>${WEAPONS[o.id].name}</h2><p class="sub">${o.fresh ? '<span class="badge">New</span> It is in your armory now, whatever you choose.' : `You had one already: it is stronger for good now (+${A[o.id] - 1}).`}</p><div class="versus">${weaponCard(run.p.weapon, A[run.p.weapon] || 1, 'In your hand', run)}${weaponCard(o.id, A[o.id], 'Found', run)}</div><div class="row"><button class="btn ${keep ? 'go' : ''}" data-act="choose" data-v="keep">Keep mine<kbd>1</kbd></button><button class="btn ${take ? 'go' : ''}" data-act="choose" data-v="take">Use the new one<kbd>2</kbd></button></div>`;
  }
  if (o.kind === 'brazier') {
    const hurt = run.p.hp > BRAZIER.blood, now = Math.ceil(run.torch), max = Math.round(run.torchMax), blood = Math.min(max, Math.round(run.torch + run.torchMax * BRAZIER.bloodTorch));
    return `<h2>The great brazier</h2><p class="sub">It could light your torch again. It wants something for it, and it burns only once. It waits for you if you walk on.</p><div class="picks">
      <button class="pick" style="--c:#ffd257" data-act="choose" data-v="fight"><kbd>1</kbd><div class="pic">${icon('torch', 72)}</div><h3>Fight for it</h3><div class="lvl">Torch ${now} to ${max} s</div><p>The doors shut and the hardest fight of this floor begins. Every kill feeds the fire. Win, and your torch burns like new.</p></button>
      <button class="pick" style="--c:#ff5a6a" data-act="choose" data-v="blood" ${hurt ? '' : 'disabled'}><kbd>2</kbd><div class="pic">${icon('ui_heart_full', 72)}</div><h3>Bleed for it</h3><div class="lvl">Torch ${now} to ${blood} s</div><p>${hurt ? 'Costs one heart, right now. No fight.' : 'You do not have a heart to spare.'}</p></button></div>
      <button class="btn" data-act="choose" data-v="close">Walk on<kbd>Esc</kbd></button>`;
  }
  if (o.kind === 'shop') {
    return `<h2>The Peddler</h2><p class="sub">"Gold weighs you down. Allow me." You carry <b style="color:var(--gold)">${fmt(run.gold)}</b>.</p><div class="picks">${o.shop.stock.map((s, i) => { const d = SHOP[s.id]; return `<button class="pick" data-act="choose" data-v="${s.id}" ${s.sold || run.gold < s.cost ? 'disabled style="opacity:.5"' : ''}><kbd>${i + 1}</kbd><div class="pic">${icon(d.icon, 64)}</div><h3>${d.name}</h3><p>${d.text}</p><div class="fuse" style="font:600 23px Jersey">${s.sold ? 'Sold' : fmt(s.cost)}</div></button>`; }).join('')}</div><button class="btn" data-act="choose" data-v="close">Walk on<kbd>Esc</kbd></button>`;
  }
  if (o.kind === 'stairs') {
    const f = run.floor + 1, boss = isBossFloor(f), last = run.floor === LAST_FLOOR, left = run.map.rooms.filter((r) => r.state === 'new').length;
    if (last) return `<h2>The way out</h2><p class="sub">There is no floor below this one. ${run.map.props.some((q) => q.kind === 'chest' && !q.used) ? 'The last chest is still shut, though.' : 'You have everything it had.'}</p><div class="tally"><span>In your purse</span><b>${fmt(run.gold)}</b></div><div class="row"><button class="btn go" data-act="choose" data-v="leave">Climb all the way up<kbd>1</kbd></button></div><p class="sub" style="margin:16px 0 0"><button class="btn small" data-act="choose" data-v="close">Look around first<kbd>Esc</kbd></button></p>`;
    return `<h2>The stairs</h2><p class="sub">${left ? `You have not looked into ${left} ${left === 1 ? 'room' : 'rooms'} on this floor.` : 'This floor is empty now.'}</p>
      <div class="tally"><span>In your purse</span><b>${fmt(run.gold)}</b><span>If you fall, you keep</span><b style="color:#ff9a8a">${fmt(run.gold * run.kit.keep)}</b><span>Torch</span><b>${Math.ceil(run.torch)} s</b><span>Going down feeds it</span><b style="color:var(--flame)">+${Math.round(run.stairsLight())} s</b><span>Hearts</span><b>${run.p.hp / 2} of ${run.p.max / 2}</b></div>
      <div class="row"><button class="btn" data-act="choose" data-v="leave">Climb out with ${fmt(run.gold * (1 + run.kit.climb))}<kbd>1</kbd></button><button class="btn go" data-act="choose" data-v="deeper">${boss ? `Floor ${f}: something big` : `One more floor`}<kbd>2</kbd></button></div><p class="sub" style="margin:16px 0 0"><button class="btn small" data-act="choose" data-v="close">Look around first<kbd>Esc</kbd></button></p>`;
  }
  return '';
}
const BLAME = { spikes: 'The spikes got you', puddle: 'You stood in it too long' };
export function resultHtml(res, game) {
  const fell = res.how === 'fell', won = res.how === 'won', why = res.gaveUp ? 'You gave up' : res.why === 'dark' ? 'The Dark got you' : BLAME[res.why] || (FOES[res.why] ? `${FOES[res.why].name} got you` : 'You fell');
  const lost = res.gold - res.kept, t = `${Math.floor(res.seconds / 60)}:${String(Math.floor(res.seconds % 60)).padStart(2, '0')}`;
  const can = TREE_IDS.filter((id) => game.canBuy(id)).length;
  return `<h2>${fell ? why : won ? 'All the way up from Hell' : 'Back in daylight'}</h2><p class="sub">${fell ? `${FOES[res.why] && !res.gaveUp ? `${FOES[res.why].lore}<br>` : ''}${res.gaveUp ? 'You leave the hard way.' : 'Somebody from the village pulls you out by the boots.'}${lost > 0 ? ` ${fmt(lost)} gold stays below.` : ''}` : 'You climb out with everything you found.'}</p>
    <div class="big">+${fmt(res.kept)}</div><div class="tally"><span>Reached</span><b>Floor ${res.floor}${res.best ? ' (record)' : ''}</b><span>Slain</span><b>${res.kills}</b><span>Time</span><b>${t}</b>${res.found.length ? `<span>Weapons</span><b>${res.found.map((id) => icon(WEAPONS[id].spr, 34)).join(' ')}</b>` : ''}</div>
    <div class="row"><button class="btn ${can ? 'go' : ''}" data-act="home" data-v="${can ? 'tree' : ''}">${can ? `Spend it (${can === 1 ? 'one upgrade' : `${can} upgrades`} in reach)` : 'To the village'}<kbd>Enter</kbd></button><button class="btn ${can ? '' : 'go'}" data-act="again">Descend again<kbd>R</kbd></button></div>`;
}
export function winHtml(game) {
  const s = game.meta.stats, min = Math.round(s.time / 60);
  return `<h2>The First Flame is out</h2><p class="sub">Cinder Maw goes dark, Hell goes quiet, and every torch in Deepwick lights up on its own.</p><div class="tally"><span>Time in the dungeon</span><b>${min} min</b><span>Brought home</span><b style="color:var(--gold)">${fmt(game.last?.kept || 0)}</b><span>Delves</span><b>${s.delves}</b><span>Slain</span><b>${fmt(s.kills)}</b><span>Weapons found</span><b>${Object.keys(game.meta.armory).length} of ${WEAPON_IDS.length}</b></div><p class="sub">You finished Deepwick. Cinder Maw will be back, though, and it has ${MYTHICS.length} mythic weapons to lose. You have ${MYTHICS.filter((id) => game.meta.armory[id]).length}.</p><button class="btn go" data-act="home">To the village<kbd>Enter</kbd></button>`;
}
export function pauseHtml(opt, inRun, f = null, title = '') {
  return `<h2>${title || (inRun ? 'Paused' : 'Menu')}</h2>${title ? '<p class="sub">Your delve waited for you.</p>' : ''}<div class="set"><span>Sound</span><input type="range" min="0" max="100" value="${Math.round(opt.sfx * 100)}" data-opt="sfx"><span>Music</span><input type="range" min="0" max="100" value="${Math.round(opt.music * 100)}" data-opt="music">
    <span>Aim for me<br><small style="color:var(--dim)">Attacks the nearest foe by itself. Good for trackpads.</small></span><button class="btn small" data-act="opt" data-v="auto">${opt.auto ? 'On' : 'Off'}</button>
    <span>Screen shake</span><button class="btn small" data-act="opt" data-v="shake">${opt.shake ? 'On' : 'Off'}</button><span>Damage numbers</span><button class="btn small" data-act="opt" data-v="numbers">${opt.numbers ? 'On' : 'Off'}</button></div>
    ${keysHtml()}${f ? `<p class="frames">${f.soft ? '<b>Your browser is not using the graphics card, so the game may run slowly.</b><br>' : ''}${f.hz > 1 ? `Screen ${f.hz} Hz, game ${f.fps}, detail` : 'Screen not measured yet, detail'} ${f.detail}. ${f.card}</p>` : ''}<div class="row">${inRun ? '<button class="btn" data-act="giveup">Give up this delve</button>' : '<button class="btn" data-act="wipe">Start over</button>'}<button class="btn go" data-act="unpause">${inRun ? 'Back to the dungeon' : 'Close'}<kbd>Esc</kbd></button></div>`;
}
const keysHtml = () => `<div class="keys"><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span><span>Move</span><span><kbd>Hold left mouse</kbd></span><span>Attack toward the mouse. Keep it held, no need to click fast</span><span><kbd>Space</kbd> or <kbd>right mouse</kbd></span><span>Dash. You cannot be hurt while dashing</span></div>`;
export function helpHtml(run) {
  return `<h2>Your first delve</h2><p class="sub">Your torch burns down while you explore. Beat every monster in a room, then find the stairs.</p>${keysHtml()}<p class="sub">Marked shapes on the floor show where an attack will land. When the torch goes out you do not die at once: the Dark takes half a heart every few seconds until you find light.<br>At the stairs you choose: climb out with all your gold, or try one more floor. If you fall, you keep ${Math.round((run?.kit.keep ?? BASE.keep) * 100)}%.</p><button class="btn go" data-act="helpok">Light the torch<kbd>Enter</kbd></button>`;
}
export function confirmHtml(title, text, act, yes) { return `<h2>${title}</h2><p class="sub">${text}</p><div class="row"><button class="btn bad" data-act="${act}">${yes}</button><button class="btn go" data-act="back">No, go back</button></div>`; }
export function tipHtml(key, run) {
  const [k, id] = key.split(':');
  if (k === 'boon') return `<h3>${BOONS[id].name}${run ? ` ${run.boon(id)}` : ''}</h3><p>${BOONS[id].text(run?.boon(id) || 1)}</p>`;
  if (k === 'stir') { const M = MOODS[run?.mood || 0]; return `<h3>Bosses: ${M.name}</h3><p>${M.text} The longer this delve takes, the stronger every boss gets: more health and less rest. They also get stronger with every floor.</p>`; }
  if (k === 'fusion') return `<h3>${FUSIONS[id].name}</h3><p>${FUSIONS[id].text}</p>`;
  if (k === 'camp') { const i = biomeOf(Number(id)); return `<h3>${BIOMES[i].name}</h3><p>${i ? `Start here with ${i} ${i === 1 ? 'boon' : 'boons'}. Beat the boss of floor ${i * 3} to open it.` : 'Start at the top.'}</p>`; }
  return '';
}
