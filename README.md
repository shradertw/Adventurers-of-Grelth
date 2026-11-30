# Adventurers-of-Grelth
An autobattler idle game inpired by Clickpocalypse 2.

## Run
Open `index.html` in a browser. No build step or dependencies.
To play on a phone, enable GitHub Pages (Settings → Pages → deploy from `main`, root).

## Files
| File | Purpose |
|---|---|
| `js/config.js` | All tunable values: room, spawn points, unit types, sim, fx |
| `js/game.js` | Simulation core (no DOM; runs under Node for testing) |
| `js/render.js` | Canvas drawing. Uses a unit's `sprite` image if set, otherwise its `shape`/`color` |
| `js/ui.js` | Menu, tabs, swipe, end popup, Party/Enemies/Log/Stats tabs |
| `js/debug.js` | Debug tab: controls + auto-generated editor for every value |
| `js/main.js` | Game loop, save/load (localStorage), auto-restart, log hooks |

## Notes
- Add a unit type in `CONFIG.unitTypes`, then list it in `CONFIG.party` or `CONFIG.enemies`.
- Set `sprite` to an image path (e.g. `img/grunt.png`) to replace the shape.
- Any value added to config, game state, settings or stats shows up in the Debug tab automatically.
- `G.app` is exposed on `window` for console poking.
