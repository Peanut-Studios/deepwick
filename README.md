# Deepwick

One torch, one more floor. A top-down pixel art dungeon crawler for the browser, made by Peanut Studios.

- `game/` is the web build: plain JavaScript modules, HTML and CSS, no build step.
- `node tools/serve.mjs game 8080` plays it at http://127.0.0.1:8080/.
- `tools/verify.sh` runs every check (rules, bot runs, browser smoke test).
- `GAME.md` is the design, `docs/ARCHITECTURE.md` how the code fits together, `CREDITS.md` the asset sources.

A green build of a `claude/*` branch merges itself, and `main` ships to itch.io.
