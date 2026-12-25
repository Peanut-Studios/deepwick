// Every number and name of Deepwick. No DOM, no logic.
export const TILE = 16;
export const LAST_FLOOR = 21;   // the bottom: z asked for a cap with one really hard boss
export const AREA = 3;          // floors per area; the third has its boss, and after it everything looks different

// ---------------------------------------------------------------- areas
// ambient: colour of the dark. patch: colour and share of the stains on the floor. air: what drifts through it.
export const BIOMES = [
  { id: 'crypt', name: 'The Old Crypt', sub: 'Someone keeps lighting the candles', ambient: [38, 38, 66], fog: '#0b0a14', accent: '#8fb4ff', banner: 'blue', patch: ['#8fa0d0', 0.05], air: 'dust',
    foes: { tinyzombie: 5, skelet: 4, bat: 3, zombie: 2, wisp: 2 }, boss: 'rattle' },
  { id: 'garden', name: 'The Moss Graves', sub: 'Nobody has weeded here since the war', ambient: [40, 52, 34], fog: '#0a0f08', accent: '#c6e06a', banner: 'green', patch: ['#7fae3a', 0.3], air: 'leaves',
    foes: { mosser: 4, gourd: 3, sporebat: 3, goblin: 3, slug: 2, wisp: 1 }, boss: 'mossback' },
  { id: 'sewers', name: 'Drowned Sewers', sub: 'It smells like Tuesday', ambient: [24, 50, 58], fog: '#050d14', accent: '#7fe6ff', banner: 'blue', patch: ['#3fc0d8', 0.26], air: 'drips', goo: true,
    foes: { hopper: 4, slug: 3, swampy: 3, sump: 2, broodling: 2, goblin: 2, idol: 1 }, boss: 'gulper', other: 'queen' },
  { id: 'warrens', name: 'Orc Warrens', sub: 'Mind the drums', ambient: [56, 40, 34], fog: '#120b0a', accent: '#ffce7a', banner: 'yellow', patch: ['#e0a050', 0.12], air: 'sand',
    foes: { orc: 5, maskedorc: 4, shaman: 2, goblin: 2, ogre: 2 }, boss: 'twins' },
  { id: 'frost', name: 'Frozen Barracks', sub: 'They never got the order to go home', ambient: [40, 54, 84], fog: '#070d1a', accent: '#bfe8ff', banner: 'blue', patch: ['#e8faff', 0.3], air: 'snow',
    foes: { icezombie: 3, frostbat: 4, orc: 3, maskedorc: 2, shaman: 1, ogre: 1, idol: 2 }, boss: 'warchief' },
  { id: 'chapel', name: 'The Fallen Chapel', sub: 'Heroes come here. They do not leave', ambient: [66, 60, 62], fog: '#0f0d12', accent: '#fff0b8', banner: 'yellow', patch: ['#fff2c0', 0.07], air: 'motes', checks: true,
    foes: { lostknight: 4, lostarcher: 3, lostmage: 3, wogol: 2, necro: 2, idol: 2 }, boss: 'ashwing' },
  { id: 'hell', name: 'Hell', sub: 'The stairs do not go any further', ambient: [74, 22, 22], fog: '#170304', accent: '#ff6a3c', banner: 'red', patch: ['#ff7a1e', 0.2], air: 'embers', lava: true,
    foes: { imp: 4, chort: 4, cinderling: 4, wogol: 2, pumpkin: 3, necro: 1 }, boss: 'cinder' },
];
export const biomeOf = (floor) => Math.min(BIOMES.length - 1, Math.floor((floor - 1) / AREA));
export const isBossFloor = (floor) => floor % AREA === 0;
export const campOf = (area) => area * AREA + 1;
export const bossesOf = (area) => [BIOMES[area].boss, BIOMES[area].other].filter(Boolean);   // the sewers have two, and you meet one of them

// ---------------------------------------------------------------- the bosses wake up
// The longer a delve lasts, the stronger every boss in it. One step per STIR seconds in the dungeon: more health when
// it appears, less rest between attacks (also while you fight it). Warnings never get shorter. From some steps on it
// changes its mood: it gets angry earlier, and in the last mood it hits half a heart harder.
export const STIR = 45;
export const STIR_HP = 0.1;
export const STIR_HASTE = 0.035;
export const MOODS = [
  { at: 0, name: 'Drowsy', color: '#8fb4ff', rage: 0.5, text: 'Bosses are at their weakest.' },
  { at: 3, name: 'Awake', color: '#ffe28a', rage: 0.62, text: 'Bosses get angry sooner.' },
  { at: 6, name: 'Furious', color: '#ff9a4a', rage: 0.78, text: 'Bosses are angry almost from the start.' },
  { at: 10, name: 'Nightmare', color: '#ff5a6a', rage: 0.9, dmg: 1, text: 'Bosses hit half a heart harder.' },
];
export const moodOf = (rank) => MOODS.reduce((a, m, i) => (rank >= m.at ? i : a), 0);

// Growth per floor. Gold grows faster than health, so every purchase counts again deeper down.
export const HP_GROWTH = 1.242;
export const GOLD_GROWTH = 1.218;
// How crowded rooms are in each area, on top of the growth per floor: the last areas must still ask something of a strong hero.
export const CROWD = [1, 1, 1, 1.05, 1.15, 1.3, 1.5];

// ---------------------------------------------------------------- monsters
// move: how it moves; act: what it does when ready. wind = seconds of warning before the attack lands.
// Every attack is announced: a white flash plus a line, circle or cone on the floor.
export const FOES = {
  tinyzombie: { name: 'Shambler', spr: 'tiny_zombie', r: 5, hp: 20, speed: 34, gold: 2, act: 'bite', range: 17, wind: 0.42, cd: 0.9, lore: 'Slow, sad and very many. Winds up before it bites.' },
  skelet: { name: 'Bone Thrower', spr: 'skelet', r: 5, hp: 17, speed: 30, gold: 3, act: 'shoot', shots: 1, bspeed: 92, keep: 78, wind: 0.6, cd: 1.7, lore: 'Aims where you stand. So stand somewhere else.' },
  bat: { name: 'Cellar Bat', spr: 'bat', r: 7, hp: 11, speed: 52, gold: 2, act: 'lunge', range: 62, lunge: 190, wind: 0.42, cd: 1.6, fly: true, erratic: true, lore: 'Flutters, freezes, then dives in a straight line.' },
  zombie: { name: 'Grave Digger', spr: 'zombie', r: 6, hp: 48, speed: 22, gold: 5, act: 'slam', range: 30, area: 27, wind: 0.8, cd: 1.6, heavy: true, lore: 'Hits the whole circle on the floor. Step out, hit back.' },
  goblin: { name: 'Goblin Cutter', spr: 'goblin', r: 5, hp: 20, speed: 50, gold: 3, act: 'lunge', range: 54, lunge: 210, wind: 0.38, cd: 1.3, lore: 'Dashes along the line it shows you.' },
  slug: { name: 'Split Slug', spr: 'slug', r: 6, hp: 40, speed: 24, gold: 3, act: 'bite', range: 18, wind: 0.45, cd: 1.1, split: ['slugling', 3], lore: 'Cut it and you have three smaller problems.' },
  slugling: { name: 'Slugling', spr: 'tiny_slug', r: 4, hp: 11, speed: 44, gold: 1, act: 'bite', range: 14, wind: 0.36, cd: 0.9, minor: true, lore: 'A smaller problem.' },
  swampy: { name: 'Bog Spitter', spr: 'swampy', r: 6, hp: 30, speed: 16, gold: 4, act: 'lob', range: 130, area: 20, wind: 0.35, flight: 0.85, cd: 2.1, keep: 70, puddle: 3, lore: 'Lobs a blob at your feet. The puddle stays and burns.' },
  sump: { name: 'Sump Thing', spr: 'muddy', r: 6, hp: 34, speed: 0, gold: 4, act: 'burrow', range: 26, area: 24, wind: 0.75, cd: 1.9, lore: 'Sinks, picks a spot under you, comes up. Watch for bubbles.' },
  orc: { name: 'Orc Rusher', spr: 'orc_warrior', r: 6, hp: 40, speed: 38, gold: 4, act: 'charge', range: 110, lunge: 175, wind: 0.6, cd: 1.9, lore: 'Charges until it hits a wall, then sees stars. Hit it then.' },
  maskedorc: { name: 'Masked Archer', spr: 'masked_orc', r: 5, hp: 26, speed: 34, gold: 4, act: 'shoot', bullet: 'arrow', shots: 3, spread: 0.3, bspeed: 108, keep: 92, wind: 0.62, cd: 1.9, lore: 'Three arrows in a fan. The gaps are real.' },
  shaman: { name: 'Orc Shaman', spr: 'orc_shaman', r: 5, hp: 30, speed: 28, gold: 6, act: 'shield', range: 90, keep: 100, wind: 0.7, cd: 3.4, lore: 'Shields its friends. Kill this one first.' },
  icezombie: { name: 'Frozen One', spr: 'ice_zombie', r: 6, hp: 48, speed: 20, gold: 5, act: 'ring', shots: 10, bspeed: 66, wind: 0.8, cd: 2.5, range: 150, lore: 'Bursts into a ring of ice shards. Slip between them.' },
  imp: { name: 'Blink Imp', spr: 'imp', r: 5, hp: 21, speed: 46, gold: 4, act: 'blink', shots: 1, bspeed: 126, wind: 0.48, cd: 1.7, keep: 66, lore: 'Vanishes, appears, throws fire. Rude.' },
  chort: { name: 'Horned Brute', spr: 'chort', r: 6, hp: 46, speed: 42, gold: 5, act: 'combo', range: 62, lunge: 200, wind: 0.42, cd: 1.7, lore: 'Lunges three times in a row. Count to three.' },
  wogol: { name: 'Bone Priest', spr: 'wogol', r: 6, hp: 38, speed: 28, gold: 5, act: 'spiral', shots: 14, bspeed: 80, wind: 0.7, cd: 2.7, keep: 84, range: 170, lore: 'Spins out a spiral of embers. Walk with the turn.' },
  pumpkin: { name: 'Powder Pumpkin', spr: 'pumpkin_dude', r: 6, hp: 28, speed: 66, gold: 5, act: 'fuse', range: 24, area: 34, wind: 0.75, cd: 9, lore: 'Runs at you and blows up. Hurts its friends too.' },
  necro: { name: 'Necromancer', spr: 'necromancer', r: 6, hp: 42, speed: 24, gold: 8, act: 'summon', keep: 110, wind: 1, cd: 4.2, calls: ['tinyzombie', 2], lore: 'Raises the dead for as long as you let it.' },
  thief: { name: 'Lamp Thief', spr: 'goblin', r: 5, hp: 58, speed: 88, gold: 6, act: 'flee', wind: 0.4, cd: 2, lore: 'Stole somebody\'s light and runs with it. Catch it before it digs itself out, and the light is yours.' },
  mimic: { name: 'Mimic', spr: 'mimic', r: 7, hp: 70, speed: 46, gold: 22, act: 'combo', range: 56, lunge: 190, wind: 0.42, cd: 1.3, lore: 'That chest had teeth.' },
  wisp: { name: 'Grave Wisp', spr: 'skull', r: 5, hp: 13, speed: 30, gold: 3, act: 'ring', shots: 5, bspeed: 56, wind: 0.75, cd: 2.4, range: 120, bullet: 'orb', fly: true, erratic: true, glow: '90,120,230', lore: 'A lonely skull with five opinions, one in each direction.' },
  mosser: { name: 'Moss Walker', spr: 'mosser', r: 6, hp: 34, speed: 26, gold: 4, act: 'slam', range: 28, area: 25, wind: 0.75, cd: 1.7, puddle: 2.6, heavy: true, lore: 'Stamps on the ground and leaves it rotten. Fight it somewhere you do not need.' },
  gourd: { name: 'Rotten Gourd', spr: 'gourd', r: 6, hp: 27, speed: 24, gold: 4, act: 'lob', shots: 3, range: 150, area: 17, wind: 0.45, flight: 0.95, cd: 2.6, keep: 82, lore: 'Throws three seeds around you. The gap moves, so should you.' },
  hopper: { name: 'Drain Hopper', spr: 'hopper', r: 6, hp: 27, speed: 18, gold: 3, act: 'leap', range: 120, area: 21, wind: 0.32, flight: 0.7, cd: 1.5, lore: 'Jumps on your shadow. Watch the circle, not the frog.' },
  broodling: { name: 'Brood Nurse', spr: 'broodling', r: 6, hp: 44, speed: 20, gold: 6, act: 'summon', keep: 96, wind: 0.9, cd: 3.4, calls: ['slugling', 2], lore: 'Calls her children. She has a lot of children.' },
  sporebat: { name: 'Spore Bat', spr: 'sporebat', r: 7, hp: 19, speed: 50, gold: 3, act: 'lunge', range: 62, lunge: 190, wind: 0.42, cd: 1.7, fly: true, erratic: true, pop: 24, lore: 'Bursts into poison when it dies. Kill it over there.' },
  ogre: { name: 'Cave Ogre', spr: 'ogre', r: 10, hp: 105, speed: 24, gold: 9, act: 'pound', range: 105, area: 26, wind: 0.8, cd: 2.2, heavy: true, lore: 'Pounds a line of holes toward you. Step sideways.' },
  idol: { name: 'Stone Idol', spr: 'idol', r: 7, hp: 46, speed: 0, gold: 5, act: 'gaze', range: 230, wind: 0.95, cd: 2.4, heavy: true, lore: 'Cannot walk. Does not need to: its stare crosses the whole room.' },
  frostbat: { name: 'Frost Bat', spr: 'frostbat', r: 7, hp: 20, speed: 54, gold: 4, act: 'lunge', range: 64, lunge: 200, wind: 0.42, cd: 1.9, fly: true, erratic: true, shards: 4, lore: 'Dives, then shatters the air around it into four shards.' },
  lostknight: { name: 'Lost Knight', spr: 'lostknight', r: 6, hp: 44, speed: 40, gold: 6, act: 'combo', range: 54, lunge: 185, wind: 0.5, cd: 1.6, guard: true, lore: 'Blocks everything while it walks. Hit it when it winds up, or when it is out of breath.' },
  lostarcher: { name: 'Lost Archer', spr: 'lostarcher', r: 5, hp: 28, speed: 38, gold: 6, act: 'shoot', shots: 2, spread: 0.16, bspeed: 122, keep: 98, wind: 0.6, cd: 1.7, lead: true, bullet: 'arrow', lore: 'Aims at where you are going. Change your mind.' },
  lostmage: { name: 'Lost Wizard', spr: 'lostmage', r: 5, hp: 32, speed: 26, gold: 7, act: 'orbs', shots: 3, bspeed: 78, keep: 100, wind: 0.75, cd: 2.7, lore: 'Its orbs bounce off the walls. Twice.' },
  cinderling: { name: 'Cinderling', spr: 'cinderling', r: 5, hp: 24, speed: 60, gold: 4, act: 'lunge', range: 58, lunge: 215, wind: 0.38, cd: 1.4, trail: true, glow: '220,110,40', lore: 'Leaves fire where it runs. Small, fast and on a schedule.' },
  mirage: { name: 'Mirage', spr: 'ashwing', r: 6, hp: 16, speed: 30, gold: 1, act: 'shoot', shots: 1, bspeed: 84, keep: 80, wind: 0.8, cd: 2.2, minor: true, lore: 'Looks like Sister Ember, breaks like glass.' },
  // bosses: one at the end of each area
  rattle: { name: 'Rattlebones', title: 'He lost his head. It bounces', spr: 'skelet', scale: 2, r: 11, hp: 310, speed: 34, gold: 38, boss: true, cd: 1.3, lore: 'Throws skulls that bounce off the walls, and walls of bones with one gap.' },
  gulper: { name: 'Old Gulper', title: 'He drinks the whole room', spr: 'swampy', scale: 3, r: 14, hp: 520, speed: 18, gold: 85, boss: true, cd: 1.3, lore: 'Floods the hall except for a few dry stones. Breathes in, and you with it.' },
  twins: { name: 'Mog and Grog', title: 'Two of them, one brain', spr: 'orc_warrior', spr2: 'masked_orc', scale: 2, r: 11, hp: 780, speed: 34, gold: 150, boss: true, cd: 1.7, lore: 'One charges while the other throws saw blades. The last one standing takes it personally.' },
  ashwing: { name: 'Sister Ember', title: 'The angel who stopped giving', spr: 'ashwing', scale: 2, r: 11, hp: 960, speed: 36, gold: 240, boss: true, cd: 1.15, lore: 'Turns beams of fire through the hall and hides among her own reflections.' },
  mossback: { name: 'Mossback', title: 'Keeper of the Crypt', spr: 'big_zombie', r: 12, hp: 600, speed: 26, gold: 70, boss: true, cd: 1.25, lore: 'Slams, stomps and throws gravestones. Always tired after the third slam.' },
  queen: { name: 'The Slug Queen', title: 'Mother of the Drains', spr: 'queen', scale: 2, r: 13, hp: 760, speed: 22, gold: 110, boss: true, cd: 1.3, lore: 'Leaves slime, spits slime, is slime. Splits in two when she gets angry.' },
  warchief: { name: 'Warchief Grubnak', title: 'Loudest of the Warrens', spr: 'warchief', r: 12, hp: 960, speed: 34, gold: 170, boss: true, cd: 1.15, lore: 'Charges from wall to wall and calls his drummers.' },
  cinder: { name: 'Cinder Maw', title: 'The First Flame, King of Hell', spr: 'big_demon', scale: 1.5, r: 16, hp: 3400, speed: 32, gold: 2600, boss: true, cd: 0.95, lore: 'It lit the first torch. It would like it back. Three fights in one, and the last one is in the dark.' },
};
export const BESTIARY = Object.keys(FOES);

// ---------------------------------------------------------------- weapons
// Classes decide how an attack works. Everybody attacks while the button is held.
export const CLASSES = {
  dagger: { name: 'Dagger', how: 'Very fast, short reach', dmg: 5.2, rate: 4.4, reach: 19, arc: 1.5, crit: 0.12, knock: 30, move: 1 },
  sword: { name: 'Sword', how: 'Wide swing, hits everything in front', dmg: 11, rate: 2.25, reach: 27, arc: 2.3, crit: 0, knock: 70, move: 0.9 },
  spear: { name: 'Spear', how: 'Long thrust through a whole line', dmg: 13, rate: 1.75, reach: 46, width: 9, crit: 0.05, knock: 60, move: 0.85 },
  hammer: { name: 'Hammer', how: 'Slow slam that stuns a circle', dmg: 30, rate: 0.98, reach: 22, area: 27, crit: 0, knock: 130, stun: 0.55, move: 0.72 },
  axe: { name: 'Throwing axe', how: 'Flies out and comes back, cutting both ways', dmg: 11.5, rate: 1.5, range: 92, bspeed: 230, size: 8, crit: 0, knock: 40, move: 0.95 },
  bow: { name: 'Bow', how: 'Arrows from far away', dmg: 10.5, rate: 1.9, range: 230, bspeed: 290, size: 4, crit: 0.08, knock: 45, move: 0.82 },
  disc: { name: 'Saw disc', how: 'Bounces off walls and cuts everything on its way', dmg: 9, rate: 1.35, range: 330, bspeed: 215, size: 7, crit: 0.05, knock: 25, move: 0.95 },
  flask: { name: 'Flask', how: 'Flies over everything and bursts where you aim', dmg: 15, rate: 1.15, range: 118, size: 5, area: 27, crit: 0, knock: 60, move: 0.92 },
  staff: { name: 'Staff', how: 'Bolts that burst on hit', dmg: 9.5, rate: 1.45, range: 190, bspeed: 175, size: 5, area: 22, crit: 0, knock: 35, move: 0.88 },
};
// Weapons that send out several at once: how many, and the part of the damage each one does.
const VOLLEY = { split: [3, 0.42], nightfall: [5, 0.6], halo: [3, 0.62], axe: [2, 1], staff: [2, 0.75], disc: [2, 0.7] };
export const volley = (w) => VOLLEY[w.trait] || (w.trait === 'twin' && VOLLEY[w.cls]) || [1, 1];
export const RARITY = [
  { id: 'common', name: 'Common', color: '#c9c4d6', mult: 1, weight: 60 },
  { id: 'rare', name: 'Rare', color: '#6fc3ff', mult: 1.3, weight: 28 },
  { id: 'epic', name: 'Epic', color: '#d98bff', mult: 1.65, weight: 10 },
  { id: 'legend', name: 'Legendary', color: '#ffc14d', mult: 2.1, weight: 2.5 },
  { id: 'mythic', name: 'Mythic', color: '#ff6ab0', mult: 2.9, weight: 0 },   // only behind the last boss
];
// trait: one line of rules, handled in run.js by its id.
export const WEAPONS = {
  knife: { name: 'Bread Knife', cls: 'dagger', rarity: 0, spr: 'weapon_knife' },
  cleaver: { name: 'Butcher\'s Friend', cls: 'dagger', rarity: 1, spr: 'weapon_cleaver', trait: 'bleed', text: 'Crits make the target bleed' },
  duelist: { name: 'The Duelist', cls: 'dagger', rarity: 2, spr: 'weapon_duel_sword', trait: 'duel', text: 'Damage +60% when only one foe is near' },
  regular: { name: 'Village Sword', cls: 'sword', rarity: 0, spr: 'weapon_regular_sword' },
  rusty: { name: 'Rusty Relative', cls: 'sword', rarity: 0, spr: 'weapon_rusty_sword', trait: 'venom', text: 'Hits poison for 35% more over 4 s' },
  saw: { name: 'Sawtooth', cls: 'sword', rarity: 1, spr: 'weapon_saw_sword', trait: 'bleed', text: 'Crits make the target bleed' },
  katana: { name: 'Quiet Katana', cls: 'sword', rarity: 1, spr: 'weapon_katana', trait: 'dashcut', text: 'The first swing after a dash always crits' },
  gem: { name: 'Ruby Edge', cls: 'sword', rarity: 2, spr: 'weapon_red_gem_sword', trait: 'fire', text: 'Hits set foes on fire' },
  golden: { name: 'Tax Collector', cls: 'sword', rarity: 2, spr: 'weapon_golden_sword', trait: 'gold', text: 'Kills drop 50% more gold' },
  lavish: { name: 'Lavish Goodbye', cls: 'sword', rarity: 3, spr: 'weapon_lavish_sword', trait: 'leech', text: 'Every 14 kills heal half a heart' },
  anime: { name: 'Main Character', cls: 'sword', rarity: 3, spr: 'weapon_anime_sword', trait: 'wave', text: 'Every third swing sends a cutting wave' },
  spear: { name: 'Long Point', cls: 'spear', rarity: 0, spr: 'weapon_spear' },
  ember: { name: 'Ember Pike', cls: 'spear', rarity: 2, spr: 'weapon_ember_spear', trait: 'fire', text: 'Hits set foes on fire' },
  hammer: { name: 'Mallet', cls: 'hammer', rarity: 0, spr: 'weapon_hammer' },
  spiked: { name: 'Nail Argument', cls: 'hammer', rarity: 1, spr: 'weapon_baton_with_spikes', trait: 'bleed', text: 'Crits make the target bleed' },
  mace: { name: 'Frost Mace', cls: 'hammer', rarity: 1, spr: 'weapon_mace', trait: 'ice', text: 'Hits chill. Chilled foes freeze' },
  bighammer: { name: 'The Conclusion', cls: 'hammer', rarity: 3, spr: 'weapon_big_hammer', trait: 'quake', text: 'Slams send out a second, wider shockwave' },
  throwing: { name: 'Hatchet', cls: 'axe', rarity: 0, spr: 'weapon_throwing_axe' },
  waraxe: { name: 'War Axe', cls: 'axe', rarity: 1, spr: 'weapon_waraxe', trait: 'big', text: 'Bigger blade, longer flight' },
  double: { name: 'Twin Moon', cls: 'axe', rarity: 3, spr: 'weapon_double_axe', trait: 'twin', text: 'Throws two at once' },
  bow: { name: 'Hunting Bow', cls: 'bow', rarity: 0, spr: 'weapon_bow' },
  bow2: { name: 'Splitstring', cls: 'bow', rarity: 1, spr: 'weapon_bow_2', trait: 'split', text: 'Shoots three arrows in a narrow fan' },
  stormbow: { name: 'Stormcaller', cls: 'bow', rarity: 3, spr: 'weapon_storm_bow', trait: 'storm', text: 'Every fourth hit chains lightning' },
  redstaff: { name: 'Match Staff', cls: 'staff', rarity: 1, spr: 'weapon_red_magic_staff', trait: 'fire', text: 'Bursts set foes on fire' },
  greenstaff: { name: 'Bog Staff', cls: 'staff', rarity: 1, spr: 'weapon_green_magic_staff', trait: 'venom', text: 'Bursts poison' },
  bluestaff: { name: 'Winter Staff', cls: 'staff', rarity: 2, spr: 'weapon_blue_magic_staff', trait: 'ice', text: 'Bursts chill. Chilled foes freeze' },
  machete: { name: 'Weed Whacker', cls: 'dagger', rarity: 1, spr: 'weapon_machete', trait: 'wick', text: 'Kills feed the torch 0.4 s more' },
  icicle: { name: 'Icicle', cls: 'dagger', rarity: 2, spr: 'weapon_icicle', trait: 'ice', text: 'Hits chill. Chilled foes freeze' },
  regret: { name: 'Knight\'s Regret', cls: 'sword', rarity: 1, spr: 'weapon_knight_sword', trait: 'giant', text: 'Bosses and elites take 35% more' },
  boar: { name: 'Boar Spear', cls: 'spear', rarity: 1, spr: 'weapon_boar_spear', trait: 'giant', text: 'Bosses and elites take 35% more' },
  sunlance: { name: 'Sun Lance', cls: 'spear', rarity: 3, spr: 'weapon_sunlance', trait: 'sun', text: 'Damage +70% while the torch is more than half full' },
  headsman: { name: 'Headsman', cls: 'axe', rarity: 2, spr: 'weapon_axe', trait: 'execute', text: 'Foes under a quarter of their health die at once. Not bosses' },
  longbow: { name: 'Long Patience', cls: 'bow', rarity: 2, spr: 'weapon_longbow', trait: 'pierce', text: 'Arrows fly through everything' },
  starstaff: { name: 'Falling Star', cls: 'staff', rarity: 3, spr: 'weapon_starstaff', trait: 'twin', text: 'Casts two bolts at once' },
  sawdisc: { name: 'Borrowed Sawblade', cls: 'disc', rarity: 0, spr: 'saw' },
  whirligig: { name: 'Whirligig', cls: 'disc', rarity: 2, spr: 'shuriken', trait: 'twin', text: 'Throws two at once' },
  bottle: { name: 'Bottle of Something', cls: 'flask', rarity: 0, spr: 'flask_big_yellow' },
  firewater: { name: 'Fire Water', cls: 'flask', rarity: 1, spr: 'flask_big_red', trait: 'fire', text: 'Bursts set foes on fire' },
  swamptea: { name: 'Swamp Tea', cls: 'flask', rarity: 1, spr: 'flask_big_green', trait: 'venom', text: 'Bursts poison' },
  coldbrew: { name: 'Cold Brew', cls: 'flask', rarity: 2, spr: 'flask_big_blue', trait: 'ice', text: 'Bursts chill. Chilled foes freeze' },
  // Mythic: only Cinder Maw has these, one each time it falls.
  dawn: { name: 'Dawnbringer', cls: 'sword', rarity: 4, spr: 'weapon_sunsword', trait: 'dawn', text: 'Every swing sends a wave of fire, and kills feed the torch 0.5 s more' },
  gravity: { name: 'The Last Word', cls: 'hammer', rarity: 4, spr: 'weapon_voidhammer', trait: 'gravity', text: 'Pulls every foe nearby under the hammer, then a second shockwave' },
  nightfall: { name: 'Nightfall', cls: 'bow', rarity: 4, spr: 'weapon_voidbow', trait: 'nightfall', text: 'Five arrows in a fan, and they fly through everything' },
  endless: { name: 'Staff of Too Much', cls: 'staff', rarity: 4, spr: 'weapon_voidstaff', trait: 'toomuch', text: 'Bolts hunt foes, and every third hit chains lightning to five' },
  halo: { name: 'Black Halo', cls: 'disc', rarity: 4, spr: 'shuriken_void', trait: 'halo', text: 'Three discs that bounce twice as often and freeze what they cut' },
};
export const WEAPON_IDS = Object.keys(WEAPONS);
export const MYTHICS = WEAPON_IDS.filter((id) => WEAPONS[id].rarity === 4);

// ---------------------------------------------------------------- heroes
export const HEROES = {
  knight: { name: 'Knight', looks: ['knight_m', 'knight_f'], start: 'regular', cost: 0, text: 'One extra heart', perk: { hearts: 1 } },
  elf: { name: 'Elf', looks: ['elf_f', 'elf_m'], start: 'bow', cost: 400, text: 'Moves 12% faster and has +10% critical chance', perk: { speed: 0.12, crit: 0.1 } },
  dwarf: { name: 'Dwarf', looks: ['dwarf_m', 'dwarf_f'], start: 'throwing', cost: 4000, text: 'Finds 30% more gold, torch burns 10 s longer', perk: { gold: 0.3, torch: 10 } },
  wizard: { name: 'Wizard', looks: ['wizzard_f', 'wizzard_m'], start: 'redstaff', cost: 40000, text: 'Fire, frost, poison and lightning hit 40% harder', perk: { element: 0.4 } },
  lizard: { name: 'Lizard', looks: ['lizard_m', 'lizard_f'], start: 'spear', cost: 250000, text: 'One extra dash and dashes hurt foes', perk: { dash: 1, dashcut: 1 } },
};

// ---------------------------------------------------------------- boons (picked during a delve, gone after it)
export const BOONS = {
  ember: { name: 'Ember', el: 'fire', max: 3, icon: 'flask_big_red', text: (n) => `Hits burn for ${40 * n}% of their damage over 2 s` },
  frost: { name: 'Frost', el: 'ice', max: 2, icon: 'flask_big_blue', text: (n) => (n < 2 ? 'Hits chill. The fourth chill freezes' : 'The third chill freezes, frozen foes take +50%') },
  storm: { name: 'Storm', el: 'storm', max: 3, icon: 'weapon_storm_bow', text: (n) => `Every fourth hit chains lightning to ${n + 1} foes` },
  venom: { name: 'Venom', el: 'poison', max: 3, icon: 'flask_big_green', text: (n) => `Hits poison for ${30 * n}% over 4 s, and it stacks` },
  heavy: { name: 'Heavy Hands', max: 5, icon: 'weapon_big_hammer', text: () => 'Damage +25%' },
  quick: { name: 'Quick Hands', max: 4, icon: 'weapon_knife', text: () => 'Attack speed +18%' },
  long: { name: 'Long Arms', max: 3, icon: 'weapon_spear', text: () => 'Reach, range and blast size +20%' },
  keen: { name: 'Keen Eye', max: 4, icon: 'weapon_arrow', text: () => 'Critical chance +12%' },
  finish: { name: 'Finisher', max: 2, icon: 'weapon_cleaver', text: (n) => `Foes under a third of their health take +${60 * n}%` },
  bright: { name: 'Bright Blood', max: 2, icon: 'torch', text: (n) => `Damage +${35 * n}% while the torch is more than half full` },
  gloom: { name: 'Gloom Pact', max: 2, icon: 'skull', text: (n) => `Damage +${60 * n}% while the torch is under a third` },
  tinder: { name: 'Tinder', max: 3, icon: 'torch', text: () => 'Kills feed the torch 0.5 s more' },
  dashcut: { name: 'Dash Cut', max: 2, icon: 'weapon_katana', text: (n) => `Dashing through foes hits them for ${120 * n}%` },
  decoy: { name: 'Parting Gift', max: 2, icon: 'bomb', text: (n) => `Each dash leaves a bomb (${180 * n}% damage)` },
  second: { name: 'Second Wind', max: 2, icon: 'flask_big_yellow', text: () => 'One more dash in a row' },
  thorns: { name: 'Bad Idea', max: 2, icon: 'weapon_mace', text: (n) => `When you are hit, a shockwave deals ${300 * n}%` },
  ward: { name: 'Ward', max: 1, icon: 'portal_blue', text: () => 'A shield eats one hit, back after 18 s' },
  heart: { name: 'Big Heart', max: 3, icon: 'ui_heart_full', text: () => 'One more heart, filled' },
  corpse: { name: 'Corpse Candle', max: 3, icon: 'pumpkin_dude_idle', text: (n) => `Slain foes explode for ${70 * n}% damage` },
  echo: { name: 'Echo', max: 2, icon: 'weapon_double_axe', text: (n) => `Every ${n < 2 ? 'fourth' : 'third'} attack happens twice` },
  friend: { name: 'Small Friend', max: 3, icon: 'skull', text: (n) => `${n === 1 ? 'A skull circles' : `${n} skulls circle`} you and ${n === 1 ? 'shoots' : 'shoot'} at foes` },
  greed: { name: 'Greed', max: 3, icon: 'coin', text: () => 'Gold +40%' },
  swift: { name: 'Swift Boots', max: 2, icon: 'flask_yellow', text: () => 'Move 12% faster' },
  sip: { name: 'Red Sip', max: 2, icon: 'flask_red', text: (n) => `Every ${n < 2 ? 16 : 10} kills heal half a heart` },
};
export const BOON_IDS = Object.keys(BOONS);
// Two boons that change each other. Active as soon as you own both.
export const FUSIONS = {
  steam: { name: 'Steam Burst', from: ['ember', 'frost'], text: 'Burning foes that freeze burst into steam' },
  superconduct: { name: 'Black Ice', from: ['frost', 'storm'], text: 'Lightning chills everything it touches' },
  plague: { name: 'Plague', from: ['venom', 'corpse'], text: 'Exploding foes poison everyone around them' },
  wildfire: { name: 'Wildfire', from: ['ember', 'corpse'], text: 'Fire jumps to nearby foes when its host dies' },
  thunderstep: { name: 'Thunder Step', from: ['storm', 'dashcut'], text: 'Dashing calls down lightning' },
  vampire: { name: 'Last Supper', from: ['finish', 'sip'], text: 'Finishing blows count as three kills' },
  daynight: { name: 'Dusk', from: ['bright', 'gloom'], text: 'Both light bonuses are always on' },
  minefield: { name: 'Minefield', from: ['decoy', 'second'], text: 'Parting gifts are twice as big' },
  choir: { name: 'Skull Choir', from: ['friend', 'echo'], text: 'Skulls shoot twice as often' },
};

// ---------------------------------------------------------------- upgrade tree (gold, permanent)
// pos: grid cell in the tree view. need: opens once that node has a level.
const COST = 2.4;
const g = (base, growth) => ({ base: Math.round(base * COST), growth });
export const TREE = {
  wick: { name: 'Longer Wick', icon: 'torch', max: 10, ...g(8, 1.75), pos: [0, 0], text: 'Torch burns 6 s longer' },
  // might (right)
  might: { name: 'Sharpen', icon: 'weapon_regular_sword', max: 25, ...g(12, 1.55), pos: [1, 0], need: 'wick', text: 'Damage +18%' },
  haste: { name: 'Practice', icon: 'weapon_knife', max: 6, ...g(90, 2.1), pos: [2, -1], need: 'might', text: 'Attack speed +6%' },
  crit: { name: 'Weak Spots', icon: 'weapon_arrow', max: 6, ...g(120, 2.1), pos: [2, 0], need: 'might', text: 'Critical chance +4%' },
  critdmg: { name: 'Twist It', icon: 'weapon_cleaver', max: 5, ...g(900, 2.3), pos: [3, 0], need: 'crit', text: 'Critical damage +30%' },
  reach: { name: 'Longer Handles', icon: 'weapon_spear', max: 4, ...g(400, 2.6), pos: [3, -1], need: 'haste', text: 'Reach, range and blast size +7%' },
  boss: { name: 'Giant Killer', icon: 'weapon_big_hammer', max: 5, ...g(700, 2.4), pos: [2, 1], need: 'might', text: 'Bosses and elites take +15%' },
  element: { name: 'Apothecary', icon: 'flask_big_green', max: 5, ...g(2500, 2.3), pos: [4, 0], need: 'critdmg', text: 'Fire, frost, poison and lightning +20%' },
  // body (left)
  heart: { name: 'Thick Skin', icon: 'ui_heart_full', max: 4, ...g(60, 4.6), pos: [-1, 0], need: 'wick', text: 'One more heart' },
  boots: { name: 'Good Boots', icon: 'flask_yellow', max: 4, ...g(80, 2.4), pos: [-2, -1], need: 'heart', text: 'Move 4% faster' },
  dash: { name: 'Light Feet', icon: 'flask_big_blue', max: 4, ...g(150, 2.4), pos: [-2, 0], need: 'heart', text: 'Dash is ready 10% sooner' },
  dash2: { name: 'Double Dash', icon: 'flask_blue', max: 1, ...g(15000, 1), pos: [-3, 0], need: 'dash', text: 'One more dash in a row' },
  mend: { name: 'Stair Snack', icon: 'flask_red', max: 2, ...g(1200, 5), pos: [-2, 1], need: 'heart', text: 'Each new floor heals half a heart' },
  revive: { name: 'Spare Candle', icon: 'flask_big_red', max: 1, ...g(30000, 1), pos: [-3, 1], need: 'mend', text: 'Once per delve, get up with 2 hearts' },
  // fortune (up)
  gold: { name: 'Deep Pockets', icon: 'coin', max: 20, ...g(20, 1.68), pos: [0, -1], need: 'wick', text: 'Gold +20%' },
  keep: { name: 'Sewn Purse', icon: 'chest_full_open', max: 4, ...g(100, 2.8), pos: [-1, -2], need: 'gold', text: 'Keep 5% more gold when you fall' },
  haggle: { name: 'Haggling', icon: 'doc_idle', max: 3, ...g(200, 2.8), pos: [1, -2], need: 'gold', text: 'The peddler asks 15% less' },
  luck: { name: 'Lucky Charm', icon: 'weapon_golden_sword', max: 5, ...g(500, 2.4), pos: [0, -2], need: 'gold', text: 'Better weapons in chests' },
  chests: { name: 'Treasure Nose', icon: 'chest_empty_open', max: 3, ...g(2000, 3.2), pos: [0, -3], need: 'luck', text: '+15% chance of a second chest on each floor' },
  // light (down)
  kindle: { name: 'Kindling', icon: 'skull', max: 5, ...g(40, 2.1), pos: [0, 1], need: 'wick', text: 'Kills feed the torch 0.1 s more' },
  brazier: { name: 'Oil Flask', icon: 'flask_big_yellow', max: 4, ...g(120, 2.3), pos: [-1, 2], need: 'kindle', text: 'Wall torches and stairs give 3 s more' },
  glow: { name: 'Bright Flame', icon: 'torch', max: 3, ...g(90, 2.6), pos: [1, 2], need: 'kindle', text: 'The torch lights a wider circle' },
  night: { name: 'Night Eyes', icon: 'wogol_idle', max: 3, ...g(300, 2.8), pos: [0, 2], need: 'kindle', text: 'The Dark takes 1.5 s longer to bite' },
  gift: { name: 'Blessing', icon: 'angel_idle', max: 2, ...g(3000, 9), pos: [-1, 3], need: 'brazier', text: 'Start each delve with a boon' },
  reroll: { name: 'Second Thoughts', icon: 'flask_green', max: 3, ...g(800, 3), pos: [0, 3], need: 'night', text: 'One boon reroll per delve' },
  choice: { name: 'Fourth Option', icon: 'key', max: 1, ...g(20000, 1), pos: [1, 3], need: 'glow', text: 'Angels offer four boons instead of three' },
  // the second ring: dearer, and each one changes how a delve goes
  forge: { name: 'Forge', icon: 'weapon_sunsword', max: 20, ...g(30000, 1.75), pos: [4, -1], need: 'critdmg', text: 'Damage +12%' },
  kick: { name: 'Kick Them While Down', icon: 'weapon_mace', max: 4, ...g(1500, 2.5), pos: [3, 1], need: 'boss', text: 'Tired and stunned foes take +15%' },
  trophy: { name: 'Trophy Wall', icon: 'big_demon_idle', max: 5, ...g(1800, 2.2), pos: [3, -2], need: 'haggle', text: 'Bosses and elites drop 30% more gold' },
  forced: { name: 'Quick Study', icon: 'weapon_katana', max: 1, ...g(45000, 1), pos: [2, -3], need: 'chests', text: 'A weapon you find again counts twice' },
  climb: { name: 'Finder\'s Fee', icon: 'floor_ladder', max: 5, ...g(600, 2.3), pos: [-2, -3], need: 'keep', text: 'Climbing out by the stairs pays 6% extra' },
  elbows: { name: 'Elbows', icon: 'weapon_knife', max: 3, ...g(5000, 2.8), pos: [-3, -1], need: 'boots', text: 'Dashing through foes hits them for 50%' },
  shirt: { name: 'Chain Shirt', icon: 'lostknight_idle', max: 1, ...g(60000, 1), pos: [-3, -2], need: 'elbows', text: 'The first hit on every floor does nothing' },
  feast: { name: 'Victory Feast', icon: 'flask_big_red', max: 3, ...g(2500, 3), pos: [-3, 2], need: 'mend', text: 'A dead boss heals one more heart' },
  embers: { name: 'Light Step', icon: 'torch', max: 4, ...g(250, 2.4), pos: [-2, 2], need: 'brazier', text: 'Clearing a room unhurt feeds the torch 1% more' },
  sprint: { name: 'Long Fingers', icon: 'goblin_idle', max: 3, ...g(700, 2.6), pos: [-2, 3], need: 'gift', text: 'The lamp thief needs 1.5 s longer to dig out' },
  hush: { name: 'Soft Soles', icon: 'skull', max: 6, ...g(350, 2.2), pos: [2, 2], need: 'glow', text: 'Bosses wake up 8% slower' },
  buddy: { name: 'Somebody Small', icon: 'skull', max: 1, ...g(80000, 1), pos: [2, 3], need: 'choice', text: 'A Small Friend comes along on every delve' },
};
export const TREE_IDS = Object.keys(TREE);
export const nodeCost = (id, level) => Math.round(TREE[id].base * TREE[id].growth ** level);

export const BASE = {
  hearts: 3, torch: 42, killTorch: 0.2, brazier: 8, stairs: 8, speed: 82, crit: 0.05, critDmg: 1.8, dashCd: 1.0, dashTime: 0.17, dashSpeed: 300,
  keep: 0.5, magnet: 44, light: 92, darkBite: 3, hurtTime: 0.95,
};

// Every ordinary floor has one earned way to a brighter torch: the great brazier on the first floor after a boss, the
// lamp thief on the next one.
// The great brazier: Fight for it or bleed for it, once.
// A full torch costs a fight you did not need, while the clock runs and the bosses wake up.
export const hasBrazier = (floor) => floor % AREA === 1;
export const BRAZIER = { budget: 1.5, blood: 2, bloodTorch: 0.4 };   // blood in half hearts, the torch as a part of a full one
export const LIGHT = {
  clean: 0.07,       // a room cleared without a scratch: part of a full torch
  thief: 0.5,        // catching the lamp thief
  ember: 6,          // seconds from a burning wall torch when yours is out
  thiefTime: 9,      // seconds before it is gone
};
// It hides in one of the rooms on the last floor before each boss.
export const hasThief = (floor) => floor % AREA === AREA - 1;

// The peddler sells for gold you are still carrying.
// Prices follow the gold upgrades too (this power of them), so he never becomes pocket change.
export const SHOP_GREED = 0.8;
export const SHOP = {
  heal: { name: 'Red Flask', icon: 'flask_big_red', text: 'Heals two hearts', cost: 14 },
  oil: { name: 'Lamp Oil', icon: 'flask_big_yellow', text: 'Torch +25 s', cost: 12 },
  boon: { name: 'Bottled Prayer', icon: 'flask_big_blue', text: 'Pick a boon', cost: 34 },
  weapon: { name: 'Mystery Blade', icon: 'chest_empty_open', text: 'A weapon, probably stolen', cost: 26 },
};

const UNITS = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi'];
export function fmt(n) {
  n = Math.floor(n + 1e-6);
  if (n < 10000) return n.toLocaleString('en-US');
  let u = 0;
  while (n >= 1000 && u < UNITS.length - 1) { n /= 1000; u++; }
  return `${n >= 100 ? Math.floor(n) : n.toFixed(n >= 10 ? 1 : 2)}${UNITS[u]}`;
}
