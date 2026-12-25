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
- `step(input, dt)` with `input = { mx, my, aim, dist, attack, dash }` (`dist` is how far away the mouse is, for flasks). Only runs while `phase` is `play`.
- A choice sets `offer` (`boon`, `weapon`, `shop`, `stairs`, `brazier`) and `phase` to its kind; answer with `choose(id)`. The world waits.
- `drain()` returns what happened since the last call (`{ t: 'hit', ... }`). Drawing and sound listen to these and never change the run.
- `result` is set when `phase` becomes `over`. `Game.endRun()` takes the loot home. `Game.bossDown(floor, boss)` is called the moment a boss falls. `how` is `left`, `fell` or `won` (climbing out of floor `LAST_FLOOR`).
- `rank` counts steps of `STIR` seconds and sets `mood` (`MOODS`); boss health, rest and rage follow them. An area can have two bosses, so the floor picks one as `bossId`.
- `snapshot()` is what a save keeps of a delve that is still going on, `Run.resume(kit, snap)` goes on with it. In a fight it is the moment before the doors shut (`before`), with the hearts, light and time of now, so reloading never wins anything back. New fields of `Run` that matter later belong in `KEPT`. The page saves on every new floor, when hidden and when closed; after a reload the delve opens paused.
- `actor` is the monster whose turn it is; its shots carry it as `by`, so the result can name who got you.
- Saves are version 2. Version 1 camps (1, 6, 11, 16) are turned into the new ones in `meta.js`.

## Frames
- The rules advance by the real time of each drawn frame, split in steps of at most about 1/60 s and rounded to whole screen refreshes. There is no fixed step and no clock-based cap, so motion is even on 60, 75 and 144 Hz screens.
- A delve draws every refresh, or every second one above 170 Hz or when even the simplest drawing takes most of a refresh. Menus and the village draw about 30 a second, a hidden tab nothing.
- Firefox paints the canvas inside our own frame: 6 ms at 1280x720 and 13 ms at 2560x940 here, against under 1 ms of script in Chrome (which paints elsewhere). On a 144 Hz screen that is too slow, so test in Firefox too. When painting takes over half a refresh or frames come late, `learn` calls `scene.simpler()`: the canvas gets 3, then 2 pixels per sprite pixel and the page stretches it. Halving the frame rate is the last resort. The menu shows screen rate, drawn frames, detail and graphics card in one line.
- The canvas has the window's size and draws sprites at a whole-number scale (3 at 1280x720). Positions snap to screen pixels (`snap` in `pix.js`), never to sprite pixels: that made the hero and the floor wobble against each other by up to 3 pixels. The camera is rounded together with the hero. The smoke test checks the steps at three screen rates.
- The floor is painted once; darkness is a half-size light map on the floor's own grid, multiplied on top.
- Hit pauses and camera shake only for elites, bosses and getting hurt: on every hit they read as stutter.

## Page hooks for the smoke test
`window.__pw`: `game`, `run`, `scene`, `screen`, `menu`, `stats`, `opt`, `act`, `start(seed)`, `fast(steps, input)`, `frame(dt, input)`. With `?test` in the address the clock stands still and only `frame` and `fast` move it.
