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
- **Items**: weapons and armor in a shared library (Items tab). Units equip 1 weapon + 5 armor slots (head, torso, hands, legs, feet).
- **Spawn points**: one per unit. Auto layout = centered rows, highest cost in the back line. Drag in Edit Mode to place by hand.

## Combat
| | Formula |
|---|---|
| Attack | weapon AV + Dex |
| Effective dodge | Dodge − total armor hindrance (min 0) |
| Hit chance | Attack / (Attack + effective dodge) |
| Damage roll | Str + weapon base + NdS |
| Damage taken | max(1, round((roll − flat DR) × (1 − %DR))), %DR capped at 75% |
| Range | weapon reach × (size / 4) |
| Attack speed | 0.6 + 2.5 × weight / (Str + Dex × 0.5) seconds |

Constants live in `CONFIG.combat`.

## Files
| File | Purpose |
|---|---|
| `js/config.js` | Tunable values: room, base unit + item templates, combat constants, defaults, formation, sim, fx |
| `js/combat.js` | Combat formulas, item sanitize/export (no DOM) |
| `js/party.js` | Templates, members, random encounter fill, spawn layout, import/export (no DOM) |
| `js/game.js` | Simulation core incl. AoE damage (no DOM; runs under Node for testing) |
| `js/render.js` | Canvas drawing. Uses a unit's `sprite` image if set, otherwise its `shape`/`color` |
| `js/ui.js` | Menu, tabs, swipe, end popup, Party/Enemies/Log/Stats tabs |
| `js/editor.js` | Edit Party: members, templates, allowance/pool, Save/Import/Export |
| `js/items.js` | Items tab: weapon/armor library |
| `js/debug.js` | Debug tab: controls, Edit Mode controls, auto-generated editor for every value |
| `js/editmode.js` | Edit Mode: drag spawn points, Add/Edit/Remove taps, inspector |
| `js/main.js` | Data + saving (localStorage), encounters, game loop, auto-restart, log hooks |

## Export / Import JSON
Unit (embeds the items it uses):
```json
{ "format": "grelth-unit", "version": 2, "id": "grunt",
  "name": "Grunt", "team": "enemy", "shape": "square", "color": "#e05555", "sprite": "", "weapon": "hand-axe",
  "cost": 3, "maxHp": 100, "strength": 7, "dexterity": 6, "dodge": 7, "moveSpeed": 14, "radius": 4,
  "armor": { "head": "", "torso": "leather-torso", "hands": "", "legs": "leather-pants", "feet": "leather-boots" },
  "items": { "hand-axe": { "kind": "weapon", "...": "..." } } }
```
Item:
```json
{ "format": "grelth-item", "version": 1, "id": "hand-axe", "kind": "weapon", "name": "Hand Axe", "type": "axe",
  "damageBase": 2, "diceCount": 1, "diceSides": 6, "attackValue": 3, "weight": 3, "reach": 2.5, "aoeRadius": 0 }
```
Import accepts one object, an array, or `{ "units": [...], "items": [...] }`. Embedded items with an existing id are reused if identical, otherwise added under a new id. To make an export part of the base game, add it to `CONFIG.unitTemplates` / `CONFIG.itemTemplates`.

## Notes
- Set `sprite` to an image path (e.g. `img/grunt.png`) to replace the shape.
- Any value added to config, data, game state, settings or stats shows up in the Debug tab automatically.
- `G.app` is exposed on `window` for console poking.
