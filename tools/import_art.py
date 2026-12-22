"""Packs the game's sprites into game/assets/atlas.png and game/js/atlas.js.

Sources (all CC0, see CREDITS.md), as unpacked folders:
  python3 -I tools/import_art.py <0x72_DungeonTilesetII_v1.7> <sBat_strip4.png> <punyworld-dungeon-tileset.png>
Nothing is drawn here: sprites are copied, tiles are recoloured once per biome and a few weapons
and monsters get a palette swap.
"""
import colorsys, glob, os, re, sys
from PIL import Image

DT, BAT, PUNY = sys.argv[1:4]
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
frames = {}  # name -> [Image]


def load(path):
    return Image.open(path).convert('RGBA')


def dt(name, as_name=None):
    fs = glob.glob(os.path.join(DT, 'frames', name + '_f*.png'))
    fs = [f for f in fs if re.fullmatch(re.escape(name) + r'_f\d+\.png', os.path.basename(f))]
    fs.sort(key=lambda f: int(re.search(r'_f(\d+)', f).group(1)))
    if not fs:
        fs = [os.path.join(DT, 'frames', name + '.png')]
    frames[as_name or name] = [load(f) for f in fs]


def recolor(im, fn):
    im = im.copy()
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if a:
                px[x, y] = (*fn(r, g, b), a)
    return im


def hue(shift, sat=1.0, val=1.0, only=None):
    """Turns the hue of saturated pixels. only=(lo, hi) limits it to a range of hues (degrees)."""
    def fn(r, g, b):
        h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
        if s < 0.25 or (only and not only[0] <= h * 360 <= only[1]):
            return r, g, b
        return tuple(round(c * 255) for c in colorsys.hsv_to_rgb((h + shift / 360) % 1, min(1, s * sat), min(1, v * val)))
    return fn


# Stone ramps per biome, dark to light. The pack's stone uses four browns.
RAMPS = [
    [(24, 22, 38), (52, 50, 78), (84, 84, 122), (158, 166, 196)],     # Old Crypt: cold slate
    [(14, 28, 30), (32, 58, 56), (58, 96, 82), (152, 186, 136)],      # Drowned Sewers: moss
    [(34, 24, 28), (78, 56, 48), (126, 90, 66), (214, 172, 122)],     # Orc Warrens: warm clay
    [(28, 14, 24), (66, 32, 46), (112, 48, 56), (222, 128, 92)],      # The Furnace: baked brick
]


def stone(ramp):
    def fn(r, g, b):
        h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
        if s > 0.42 and v > 0.42:   # banners, goo, lava and water keep their own colours
            return r, g, b
        lum = (0.3 * r + 0.59 * g + 0.11 * b)
        stops = [34, 62, 95, 190]
        if lum <= stops[0]:
            return ramp[0]
        for i in range(3):
            if lum <= stops[i + 1]:
                t = (lum - stops[i]) / (stops[i + 1] - stops[i])
                return tuple(round(ramp[i][k] + (ramp[i + 1][k] - ramp[i][k]) * t) for k in range(3))
        return ramp[3]
    return fn


HEROES = ['knight_m', 'knight_f', 'elf_m', 'elf_f', 'wizzard_m', 'wizzard_f', 'dwarf_m', 'dwarf_f', 'lizard_m', 'lizard_f']
for h in HEROES:
    for a in ('idle', 'run', 'hit'):
        dt(f'{h}_{a}_anim', f'{h}_{a}')
for m in ['tiny_zombie', 'goblin', 'imp', 'skelet', 'masked_orc', 'orc_warrior', 'orc_shaman', 'wogol', 'chort', 'angel',
          'pumpkin_dude', 'doc', 'big_zombie', 'ogre', 'big_demon']:
    dt(f'{m}_idle_anim', f'{m}_idle')
    dt(f'{m}_run_anim', f'{m}_run')
for m in ['zombie', 'muddy', 'swampy', 'ice_zombie', 'necromancer', 'slug', 'tiny_slug']:
    dt(f'{m}_anim', f'{m}_idle')
    frames[f'{m}_run'] = frames[f'{m}_idle']
for n in ['chest_empty_open_anim', 'chest_full_open_anim', 'chest_mimic_open_anim', 'coin_anim']:
    dt(n, n.replace('_anim', ''))
for n in ['bomb', 'crate', 'skull', 'column', 'ui_heart_full', 'ui_heart_half', 'ui_heart_empty', 'flask_big_red', 'flask_big_blue',
          'flask_big_green', 'flask_big_yellow', 'flask_red', 'flask_blue', 'flask_green', 'flask_yellow', 'floor_ladder']:
    dt(n)
WEAPONS = ['knife', 'rusty_sword', 'regular_sword', 'red_gem_sword', 'big_hammer', 'hammer', 'baton_with_spikes', 'mace', 'katana',
           'saw_sword', 'anime_sword', 'axe', 'machete', 'cleaver', 'duel_sword', 'knight_sword', 'golden_sword', 'lavish_sword',
           'red_magic_staff', 'green_magic_staff', 'spear', 'double_axe', 'waraxe', 'throwing_axe', 'bow', 'bow_2', 'arrow']
for w in WEAPONS:
    dt('weapon_' + w)
frames['weapon_blue_magic_staff'] = [recolor(i, hue(120, only=(60, 180))) for i in frames['weapon_green_magic_staff']]
frames['weapon_ember_spear'] = [recolor(i, lambda r, g, b: (255, min(255, g // 2 + 60), 60) if b > r else (r, g, b)) for i in frames['weapon_spear']]
frames['weapon_storm_bow'] = [recolor(i, hue(200)) for i in frames['weapon_bow_2']]
for n, k in (('idle', 'slug_idle'), ('run', 'slug_run')):
    frames['queen_' + n] = [recolor(i, hue(170, 1.0, 1.05)) for i in frames[k]]
for i in ('idle', 'run'):
    frames['warchief_' + i] = [recolor(f, hue(-110, 1.1, 1.15, only=(90, 200))) for f in frames['ogre_' + i]]

# The bat: grey in the original, here in the dungeon's plum with the dark outline every other monster has.
strip = load(BAT)
def bat(i):
    f = strip.crop((32 * i, 0, 32 * i + 32, 32))
    f = recolor(f, lambda r, g, b: (r, g, b) if r > g * 2 or r < 20 else (r * 150 // 192, g * 92 // 192, b * 138 // 192))
    box = f.getbbox(); f = f.crop((2, box[1], 30, box[3]))
    out = Image.new('RGBA', (f.width + 2, f.height + 2), (0, 0, 0, 0))
    edge = Image.new('RGBA', f.size, (34, 22, 38, 255))
    for ox, oy in ((0, 1), (2, 1), (1, 0), (1, 2)):
        out.paste(edge, (ox, oy), f.getchannel('A'))
    out.paste(f, (1, 1), f.getchannel('A'))
    return out
frames['bat_idle'] = frames['bat_run'] = [bat(i) for i in range(4)]

TILES = [f'floor_{i}' for i in range(1, 9)] + ['floor_stairs', 'floor_spikes_anim', 'hole', 'wall_mid', 'wall_hole_1', 'wall_hole_2',
         'wall_goo', 'wall_goo_base', 'wall_top_mid', 'wall_outer_mid_left', 'wall_outer_mid_right', 'wall_outer_top_left', 'wall_outer_top_right',
         'wall_banner_red', 'wall_banner_blue', 'wall_banner_green', 'wall_banner_yellow', 'column',
         'wall_fountain_top_2', 'wall_fountain_mid_blue_anim', 'wall_fountain_basin_blue_anim', 'wall_fountain_mid_red_anim',
         'wall_fountain_basin_red_anim', 'edge_down']
for t in TILES:
    dt(t, 'tmp')
    src = frames.pop('tmp')
    for b, ramp in enumerate(RAMPS):
        frames[f't{b}_{t.replace("_anim", "")}'] = [recolor(i, stone(ramp)) for i in src]

puny = load(PUNY)
frames['torch'] = [puny.crop((256 + 16 * i, 0, 272 + 16 * i, 16)) for i in range(8)]
for n, y in (('blue', 144), ('green', 160), ('purple', 176)):
    frames['portal_' + n] = [puny.crop((256 + 16 * i, y, 272 + 16 * i, y + 16)) for i in range(4)]
frames['key'] = [puny.crop((320 + 16 * i, 128, 336 + 16 * i, 144)) for i in range(6)]

# ---- pack (shelves), identical images once
W = 512
order = sorted({id(f): f for fs in frames.values() for f in fs}.values(), key=lambda i: (-i.height, -i.width))
seen, place, x, y, shelf = {}, {}, 0, 0, 0
for im in order:
    key = (im.size, im.tobytes())
    if key in seen:
        place[id(im)] = seen[key]
        continue
    if x + im.width + 1 > W:
        x, y, shelf = 0, y + shelf + 1, 0
    seen[key] = place[id(im)] = (x, y, im.width, im.height)
    shelf = max(shelf, im.height)
    x += im.width + 1
sheet = Image.new('RGBA', (W, y + shelf), (0, 0, 0, 0))
for im in order:
    sheet.paste(im, place[id(im)][:2])
sheet.save(os.path.join(ROOT, 'game/assets/atlas.png'), optimize=True)
with open(os.path.join(ROOT, 'game/js/atlas.js'), 'w') as f:
    f.write('// Made by tools/import_art.py. name: [frame, ...], frame: [x, y, w, h] in assets/atlas.png.\nexport const ATLAS = {\n')
    for n in sorted(frames):
        f.write(f"  {n}: {[list(place[id(i)]) for i in frames[n]]},\n".replace(' ', '').replace(':', ': ', 1).join(['  ', '']))
    f.write('};\n')
print(sheet.size, len(frames), 'names')
