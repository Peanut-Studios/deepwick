# Game repo rules

This repo is one small game made from the studio web template (`MiBingy/web-game-template`). Read `GAME.md` first: it is the design and the scope.

## Scope (jam rules)
- One core verb (fight your way down before the torch goes out), delves of 1 to 6 minutes inside about an hour of permanent upgrades with an ending. z lifted the size limit for games.
- Cut features before cutting polish. If it is not in `GAME.md`, it is out of scope.

## Stack and layout
- Plain JavaScript ES modules, HTML and CSS. No bundler, no framework, no build step: `game/` is the web build.
- `game/index.html` the page, `game/css/style.css` the interface, `game/js/` code, `game/assets/` sprites and fonts, `tests/` the playtest, `tools/` scripts.
- Keep the rules pure, seeded and runnable in Node (`data.js`, `gen.js`, `run.js`, `foes.js`, `meta.js`, `bot.js`: no DOM). Drawing lives in `scene.js`, menus in `ui.js`, wiring in `main.js`.
- `docs/ARCHITECTURE.md` is the contract between modules. Change it together with the code.
- Never break old saves: `Game.repair` fills in missing fields, so add new state with a default there.
- `window.__pw` exposes the game for the browser smoke test. Keep it working.

## Look (this game: torchlit 16x16 pixel dungeon; z asked for pixel art on 2026-12-22)
- No nudity or sexualized characters, on the cover and in assets too.
- The play area is a low-resolution canvas scaled by whole numbers: 0x72's DungeonTileset II (CC0), one stone colour per area, warm light against dark. Real pixel art only (z dislikes script-drawn sprites); `tools/import_art.py` packs it. All sprites look right by default.
- The interface is crisp HTML: Jacquard 24 for titles, Jersey 10 for numbers and buttons, Alegreya Sans for text. Pixel-cornered dark panels, orange for the one thing to press. Nothing may cover the middle of the fight.
- Fair fights: no spam clicking (hold to attack) and every attack is announced. The playtest checks both hurt and warning for each monster.
- It must run light: see "Frames" in `docs/ARCHITECTURE.md`. The smoke test prints the drawing time.
- Sound is synthesized in `audio.js` and starts at the moment of the action (`tools/audio_check.mjs`).
- Colors: the `:root` variables in `style.css`, plus `BIOMES` in `data.js`.
- Every asset not made in this repo gets a line in `CREDITS.md` with its source and license. No asset without a known license.

## Balance
- `node tools/balance.mjs [seed] [skill]` prints a bot game delve by delve; `node tools/sweep.mjs [seeds] [skills]` prints ending times. Run the sweep after any change to a number. The playtest pins the pace (35 to 130 minutes for bots of three skills), and the last boss should beat the bots most of the time.

## Done means
- `tools/verify.sh` passes: syntax check, the playtest (rules and bot runs), the web build (under 10 MB) and the browser smoke test, where the bot plays a whole run by clicking the real interface with no script errors.
- Look at the screenshots in `build/screens/` before calling a visual change done.
- The playtest bot (`game/js/bot.js`) still plays the real mechanic. When the mechanic changes, update the bot and keep (or add) checks. Never delete a check to get green.
- `itch/cover.png` (630x500) is up to date: run `node tools/cover.mjs` after art changes. The studio PC uploads it to itch.io by itself within 15 minutes of the change reaching `main`, so never ask the person to upload it.
- `itch/embed.json` holds the itch.io embed size (default 1280x720). Keep it matching the game's layout; the studio PC applies it to the itch.io page automatically.
- `itch/page.json` is the itch.io store page: `tagline`, `genre` (action, adventure, puzzle, platformer, shooter, simulation, strategy, survival, rpg, other, ...), up to 10 `tags` (itch.io tag slugs people search, such as `roguelite` or `pixel-art`; not the genre or platform) and `description` (blank lines split paragraphs, `## ` starts a heading, `- ` lines make a list). Write it from `GAME.md`. The studio PC applies it automatically.
- `itch/devlog/YYYY-MM-DD-short-name.md` tells players about an update. Add one in the same change whenever the game is public on itch.io and a player would notice what is new or fixed. Leave it out for internal, docs or store page work and before the game is public. The studio PC publishes it as an itch.io devlog by itself once that build is live, so never post by hand. The file starts with a `---` line, `title: ...`, `type: general` (`major` only for real new content, never for fixes) and another `---` line, then the text (same markup as the `page.json` description, plus `**bold**`). Keep it short and in plain words for players: what changed and what they had complained about. Only claim what this update contains and you have checked, and name known problems that are still open. One file per update; a posted file is never posted again.
- Work on a `claude/*` branch and push it. A green build of the branch ships it: `automerge.yml` merges its PR, or opens one itself (or merges the branch straight into main) when none is open, and `main` auto-ships to itch.io. Open a PR when your session can; it is fine if it cannot. Never ask the person to click or merge. To keep a branch from shipping, open it as a draft PR or label its PR `hold`.

## Git
- Small commits with plain messages. PR description: what changed, how it was verified (paste the playtest output).
