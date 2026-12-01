# Adventurers-of-Grelth
An autobattler idle game inpired by Clickpocalypse 2.

## Run
Open `index.html` in a browser. No build step or dependencies.
Live on GitHub Pages from `main`.

## Concepts
- **Template**: a unit definition (stats, look, power cost). Editing a template changes every unit made from it.
- **Member**: one unit in a party: a template + only the fields changed on that unit + its spawn point.
- **Party**: a list of members. The hero party ignores power. Enemy parties fill an encounter's power allowance.
- **Location → Encounters**: one location, one encounter for now. An encounter = one enemy party, randomly filled from its pool up to its allowance. Victory = whole enemy party dead.
- **Spawn points**: one per unit. Auto layout = centered rows, highest cost in the back line. Drag in Edit Mode to place by hand.

## Files
| File | Purpose |
|---|---|
| `js/config.js` | Tunable values: room, base unit templates, defaults, formation, sim, fx |
| `js/party.js` | Templates, members, random encounter fill, spawn layout, import/export (no DOM) |
| `js/game.js` | Simulation core incl. AoE damage (no DOM; runs under Node for testing) |
| `js/render.js` | Canvas drawing. Uses a unit's `sprite` image if set, otherwise its `shape`/`color` |
| `js/ui.js` | Menu, tabs, swipe, end popup, Party/Enemies/Log/Stats tabs |
| `js/editor.js` | Edit Party: members, templates, allowance/pool, Save/Import/Export |
| `js/debug.js` | Debug tab: controls, Edit Mode controls, auto-generated editor for every value |
| `js/editmode.js` | Edit Mode: drag spawn points, Add/Edit/Remove taps, inspector |
| `js/main.js` | Data + saving (localStorage), encounters, game loop, auto-restart, log hooks |

## Unit JSON (Export / Import)
```json
{ "format": "grelth-unit", "version": 1, "id": "grunt",
  "name": "Grunt", "team": "enemy", "shape": "square", "color": "#e05555", "sprite": "",
  "cost": 3, "maxHp": 100, "damageMin": 8, "damageMax": 15, "missChance": 0.15,
  "attackRange": 5, "attackCooldown": 1, "moveSpeed": 14, "aoeRadius": 0, "radius": 4 }
```
Import accepts one unit, an array, or `{ "units": [...] }`. To make an exported unit a base unit, add it to `CONFIG.unitTemplates`.

## Notes
- Set `sprite` to an image path (e.g. `img/grunt.png`) to replace the shape.
- Any value added to config, data, game state, settings or stats shows up in the Debug tab automatically.
- `G.app` is exposed on `window` for console poking.
