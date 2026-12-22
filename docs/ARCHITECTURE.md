# How Deepwick fits together

Rules are pure and seeded and run in Node. The page only draws them and sends input.

| File | Job |
| --- | --- |
| `data.js` | every number and name: areas, monsters, weapons, boons, tree, shop |
| `rng.js`, `gen.js` | seeded random numbers, one floor (rooms, halls, props) |
| `run.js` | `Run`: one delve. Hero, combat, torch, loot, choices |
| `foes.js` | what monsters and bosses do; `foes.js` sets `tele` before every attack |
| `meta.js` | `Game`: gold, tree, armory, heroes, camps, saves (`repair` fills in missing fields) |
| `bot.js` | the playtest bot; plays through the same input and choices as a person |
| `pix.js`, `atlas.js`, `scene.js` | sprites, the packed sheet, drawing |
| `ui.js`, `style.css` | HUD, village, menus (HTML text) |
| `audio.js` | all sound: effects rendered to buffers at start, songs in a calm and a fight layer |
| `save.js` | localStorage and IndexedDB, newest valid copy wins |
| `main.js` | input, frame loop, saving, what each button does |

## Run
- `step(input, dt)` with `input = { mx, my, aim, attack, dash }`. Only runs while `phase` is `play`.
- A choice sets `offer` (`boon`, `weapon`, `shop`, `stairs`) and `phase` to its kind; answer with `choose(id)`. The world waits.
- `drain()` returns what happened since the last call (`{ t: 'hit', ... }`). Drawing and sound listen to these and never change the run.
- `result` is set when `phase` becomes `over`. `Game.endRun()` takes the loot home. `Game.bossDown(floor)` is called the moment a boss falls.

## Frames
- The rules advance by the real time of each drawn frame, split in steps of at most 1/60 s. There is no fixed step and no clock-based cap, so motion is even on 60, 75 and 144 Hz screens.
- Fast screens draw every second or third refresh, never under about 60 a second. Menus and the village draw 30 a second, a hidden tab nothing.
- The canvas is about 400x225 pixels scaled by a whole number. The camera's fraction moves the canvas with CSS, so slow scrolling is smooth. The floor is painted once; darkness is a half-size light map multiplied on top.

## Page hooks for the smoke test
`window.__pw`: `game`, `run`, `scene`, `screen`, `menu`, `stats`, `opt`, `act`, `start(seed)`, `fast(steps, input)`, `frame(dt, input)`. With `?test` in the address the clock stands still and only `frame` and `fast` move it.
