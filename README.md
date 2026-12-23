# Adventurers-of-Grelth
An autobattler idle game inpired by Clickpocalypse 2.


**Version:** shown at the bottom of Settings. Set in `js/version.js` (semantic, bumped every PR) and as `?v=` on the script/stylesheet tags in `index.html` so browsers fetch fresh files.

**Sides:** templates have no side. A unit is friendly or enemy by the party it's in; Edit Party lists every template for both parties, and the enemy roll uses the location's encounter pool.

## Scenarios (Settings → Scenario)

- `CONFIG.scenarios` lists the playable scenarios; each carries its own location (rooms, encounters, chests). The first is the default.
- **Test Scenario 01_rooms**: the hub (Room 0) with four half-size side rooms.
- Switching keeps each scenario's edited location in the save (`scenarioLocations`) and starts a new battle.

## Map Generator (`/map-generator/`)

Standalone tools, linked from Settings → Tools. Data lives in the browser.

### Instance Editor (`/map-generator/instance/`)

An instance (dungeon, temple, castle, …) is a set of rooms on a 1 ft grid. Saved in `grelth.instances.v1`; the old Room Creator URL redirects here and its rooms become blueprints.

- **Tools:** Select (drag rooms, doors, spawns, chests; drag a selected room's corner to resize; drag empty space to pan; wheel or pinch to zoom), Room (drag to draw), Door, Spawn, Chest. Fit frames the instance. Delete removes the selection.
- **Rooms:** outer bounds in ft, 2 ft walls inside (as in the game). Name, position, size, themes, enemy party (power + template pool), start room (★), Save as blueprint.
- **Doors:** sit on a room wall. A door links two rooms when the other room's wall touches that wall across the whole gap. Unlinked doors show red. **Locked** doors need a key.
- **Chests:** melee or ranged contents.
- **Distance / Depth** (Depth toggle): rDistance = fewest doors from the start room; rDepth = fewest locked doors from the start (a room takes the lowest neighbor rDepth, +1 through a locked door, repeated until nothing changes).
- **Checks:** unreachable rooms, overlapping rooms, doors that lead nowhere, locked doors with no chest on the near side (generation will add one).
- **Blueprints:** drag from the list onto the grid. Default: Bedroom, Hallway. × deletes.
- **Furniture:** search + label filter; each piece has labels, themes (none = any), size and an image slot (upload, scaled to 128 px).
- **Tags:** shared Labels (what a spawn takes) and Themes (what fits a room); × removes everywhere.
- **Themes:** the instance has themes; a room uses its own if set, otherwise the instance's. Preview fills each spawn with a piece whose label fits and whose themes match the room; a spawn's specific items override themes.
- **Export / Import JSON** (`grelth-instances`, v1). Import merges by id and accepts old Room Creator files.
- Default instance: **Test Scenario 01_rooms** (Room 0 + four side rooms).

## Design docs

- `docs/design.md`: target design for stats, gear level and combat (not yet implemented), with the planned PR order and open decisions.
- `docs/todo.md`: backlog of planned work.
- `docs/codex.md`: player-facing reference templates (attributes, stats, effects, abilities, items, bestiary, zones).

## Scenarios (Debug → Scenarios)
- **Test Room:** normal play, player party vs the encounter.
- **Full Test Suite:** 1–4 Adventurers vs each other template, searching for the enemy count where the Adventurers win half the time. Each step runs *Battles/step* fights (default 10; no chests; 300 s cap = loss). At 100% wins the count doubles; at 50–99% it adds 1 enemy per full 10 points above 50; below 50% it bisects back toward the last winning count. Stops at *Max enemies* (default 64). Break-even is interpolated between the last winning and first losing count. *Power ratio* view: enemy power ÷ Adventurer power at break-even (power = template cost for now; 1 = cost matches strength). CSV adds power_adv, power_enemy and power_ratio.
  - **Background:** runs off-screen in slices (page stays usable). **Watch:** plays each battle in the main view at a chosen speed.
  - Results table: rows = enemy, columns = 1–4 Adventurers, cell = enemies for 50% (`<1` = loses 1-on-1, `≥N` = still winning at the cap). Tap a cell for the tested counts, win %, and average battle time. Export CSV. Last results are saved.
  - Uses your current templates and items. Scenario battles don't go into Stats history.
- Command line (base data): `node tools/run-suite.js [battlesPerStep] [maxEnemies]`.
## Run
Open `index.html` in a browser. No build step or dependencies.
Live on GitHub Pages from `main`.

## Concepts
- **Template**: a unit definition (stats, look, power cost). Editing a template changes every unit made from it.
- **Member**: one unit in a party: a template + only the fields changed on that unit + its spawn point.
- **Party**: a list of members. The hero party ignores power. Enemy parties fill an encounter's power allowance.
- **Location → Encounters**: one location, one encounter for now. An encounter = one enemy party, randomly filled from its pool up to its allowance. Victory = every enemy party defeated and every chest open.
- **Items**: weapons and armor in a shared library (Items tab). Units equip 1 weapon + 5 armor slots (head, torso, hands, legs, feet).
- **Enemies** (temporary costs): Rat 1, Imp 5, Grunt 10, Ogre 20. Default encounter allowance 10.
- **Spawn points**: one per unit. Auto layout = centered rows, highest cost in the back line. Drag in Edit Mode to place by hand.

## Rooms and chests
- A location holds a list of rooms (`location.rooms`). Room 0 is the hub (100 × 100 ft). Rooms 1–4 are numbered clockwise from the left (west, north, east, south); each sits against that side of the hub, half size (50 × 50), with a door in the shared wall.
- Each side room has its own enemy party, rolled from its `encounter` (allowance 5, rats and imps only: 5 rats or 1 imp).
- Enemy units wait until a player unit enters their room. Units only fight units in their own room; shots stop at the shooter's room walls.
- When the party's room is done (enemy party down, chests open, floor clear), every player unit heads to the same door: a random closed one, or with none left, the door the party came in through. The first unit to touch a closed door opens it. Units gather on spots in rows of up to 3 facing the door (`gatherSpacing` 9 ft between rows), nearest units in front. A row of n units spaces them `gatherRowWidth` (27 ft) ÷ n apart, centered on the door. Once all living units are on their spots, they all walk through at once, each on a slight sideways lane, and keep walking into the new room (no stop) until the whole party is through. A room with `regroup: true` (e.g. a future boss room) instead has the party line up just inside its door, the same rows, and its enemies wait until everyone is in place. No room uses it yet.
- Out of combat, allies drift apart when their bodies overlap (`ai.spreadSpeed` 4 ft/s, until centers are `spreadGap` 0.9 × radii apart). No collision. A unit in combat (has a living target) ignores the rule: it isn't pushed, and an ally out of combat steps away from it. A looting, opening, waiting or stunned unit holds its spot.
- A hidden count tracks enemy parties still standing plus closed chests (`game.state.remaining`). At 0 with the floor clear: victory.
- The camera follows the player party.
- Enemies tab: one collapsible group per room's party (room order), showing power/allowance and living/total. Settings → View room numbers: group headers read "Room N" (0 = hub) and each room shows its number on the floor; off: room names.
- Each chest spawns at the start of a battle with its own `chance` (0–1). The test room uses 1 for both: Melee Chest (top left), Ranged Chest (top right).
- Units and projectiles pass through chests.
- Once every enemy is dead, heroes head for chests: closest hero–chest pairs claim unclaimed chests first; any other hero heads for its nearest claimed chest. A hero walking to a closed chest ignores loot on the way and opens the chest on touch, claimer or not. A claim drops if its hero can't act.
- When a chest opens, a helper walking to someone else's closed chest switches to the new loot only if some of it lands closer than that chest. A hero that claimed a chest always keeps walking to it.
- Opened chests throw their items out one at a time in an arc; they land 4–10 units away, toward the room's center.
- A hero with no chest to walk to clears the floor by nearest landed item, then picks the next chest. Within `grabRange` (3) of an item, a hero stops and grabs it; the item arcs in over `grabTime` (0.2 s) and the hero stays put another `pickupTime` (0.2 s). First grab wins; a grabber that can't act drops the item.
- Victory comes when every enemy party is down, every chest is open and the floor is empty.
- `contents: 'melee'` = every melee weapon (Teeth and Claws excluded); `'ranged'` = every ranged weapon, read from the Items library when opened.
- Picked-up items go to that hero's **Loot** (card section, saved on the member). The Party tab **Stash** shows the total across members. **Reset Loot** on the Debug tab empties every member's loot.
- Chest size, touch distance, and drop arc: `CONFIG.loot`.

## Item quality
- Each item dropped from a chest rolls a quality tier, lowest to highest: Grey, White, Green, Blue, Yellow, Orange, Purple, Pink, Crimson, Cyan, Gold.
- Grey = negative: one random prefix (Broken, Worn, Damaged, Rusty, Cracked, Chipped, Dull, Bent). White = no bonuses. Each bonus moves one tier up (Gold = 9). Negative and positive never mix. Bonuses have no stat effects yet.
- Odds per chest: `rarityWeights` (one weight per tier). A room with `qualitySpread` drops each tier exactly once across its chests (shuffled); extra items use the weights. The test room uses `qualitySpread`.
- Bonuses are placeholders named `Bonus 1`…`Bonus 9` (hover a loot line to see them).
- Saved rooms and chests get settings added later from the defaults at the same position.
- Items leave a trail in their tier color while flying or being pulled in, hop once on landing, and glow on the floor.
- Loot stacks by name + tier (`itemId|tier|prefix`), each line with a color swatch. Loot from before quality counts as White.
- Colors and prefixes: `CONFIG.rarity`.

## Camera
- Distances are in feet (1 world unit = 1 ft); the room is 100 × 100 ft.
- At zoom 1, 100 ft fit the screen's shorter side (`CONFIG.camera.fitUnits`).
- If the room fits on screen at the current zoom, the camera centers on it; otherwise it glides to the center of the standing heroes (all heroes if none are standing).
- Zoom with the mouse wheel or a pinch (0.5×–4×); the **1×** button resets. Zoom is saved.

## Human units
| Template | Cost | HP | Str/Dex/Fin | Dodge | Move | Melee | Ranged | Armor |
|---|---|---|---|---|---|---|---|---|
| Adventurer | 3 | 100 | 5/6/6 | 8 | 18 | Short Sword | Bow | Leather |
| Bandit | 10 | 100 | 5/7/6 | 9 | 19 | Hand Axe + Buckler | Flintlock | Cloth + leather |
| Warrior | 18 | 120 | 8/5/4 | 5 | 15 | Battle Axe | Javelin | Full plate |
| Guard | 15 | 110 | 6/6/6 | 6 | 16 | Short Sword + Round Shield | Crossbow | Mail + leather |
| Thief | 8 | 85 | 3/8/8 | 12 | 22 | Dagger + Buckler | Bow | Cloth |
| Blaster | 12 | 95 | 4/5/5 | 7 | 17 | Short Sword | Blunderbuss | Leather + cloth |
| Sentry | 14 | 110 | 6/6/7 | 6 | 16 | Spear | Crossbow | Full mail |

- All are in the default enemy pool. With the default 10 Power allowance, only those costing 10 or less roll.
- **Shields** go in the Off-hand armor slot. Passive flat DR on torso and arms. **Raise Shield**: when a foe targeting the unit is about to attack it (within `ai.shieldTell` s), spend 10 Stamina for +100 flat DR on every zone for 1 s or until the next hit lands (`raiseDr`, `raiseTime` on the shield).
- **Bucklers** (off-hand): +1 flat DR on arms. **Parry** instead of Raise Shield: when a foe targeting the unit is about to hit it in melee, spend 30 Stamina; the next melee hit within 0.5 s is caught (no damage, stance, grip or build-up) and the attacker takes 50 stance damage. A kick isn't caught: it breaks the parry and deals 70 stance damage to the parrier. Ranged hits aren't parried. (`parryTime`, `parryCost`, `parryStance`, `parryKickStance` on the item.)
- Armor sets: Cloth (hood, shirt, sleeves, wraps, pants, shoes), Mail (coif, hauberk, sleeves, gloves, chausses, boots), Plate (helm, cuirass, vambraces, gauntlets, greaves, sabatons). Heavier sets have more DR and more hindrance (less dodge).

## Combat
- **Inspect:** tap a unit for a mini card (bottom on phones, top-right on screens 760 px and wider): name, status, HP / Stamina / Stance bars, weapons with damage. Its range circles show even with Ranges off. Tap empty floor or × to close. Off in Edit Mode.
- **Range circles** (Settings → View → Ranges, on by default): a thin line at the unit's current melee max range and a shaded band from ranged min to max, both measured from the body's edge (radius + range).
- **Stamina:** 100 for every unit. Every attack (melee, shove, kick, ranged) costs 10; a unit without 10 waits (`winded`). Regenerates 20/s starting 0.5 s after the last attack. Bar under health (blue), above stance. `CONFIG.meters.staminaMax / attackStamina / staminaRegen / staminaDelay`.
- Units have no body collision: they overlap and walk straight through each other. Only abilities (shove, kick) push. Bodies still block projectiles.
- Units attack once a foe is within max range, and keep closing to the farther of 90% of max range and max range − 1 ft (`CONFIG.ai.stopFraction / stopMargin`).
Each attack targets one of 14 body locations (head, torso, left/right hand, forearm, upper arm, thigh, shin, foot).

| | Formula |
|---|---|
| Attack | weapon AV + Dex + attack AV |
| Defense | effective dodge + weapon deflect (no deflect from behind / when disarmed or down) |
| Hit chance | Attack / (Attack + Defense × zone hit difficulty) |
| Raw damage | (Str + weapon base + NdS) × attack power × zone damage × arm weakness |
| Damage taken | max(1, round((raw − zone flat DR) × (1 − zone %DR vs damage type))) |
| Stance damage | raw × attack stance × zone stance × (attacker size / defender size)² |

| Zone | Effect |
|---|---|
| Head | ×1.5 damage, stun + concussion build-up (Stun tag), hard to hit |
| Torso | ×2 crit from behind |
| Hand | big grip loss → disarmed (fists) for a few seconds |
| Arm | weakens damage for the battle, small grip loss |
| Thigh / shin | Slow build-up, stance damage |
| Foot | more Slow build-up, heavy stance damage, hard to hit |

- **Build-up effects** (`CONFIG.effects`): hidden meters (0–100) fill from hits and drain 10/s after 3 s without build-up. A full meter applies the effect and empties.
  - **Slow:** leg/foot hits (thigh 20, shin 25, foot 35). Each stack: −15% Agility (multiplies; floor 40%), own 60 s timer. Move speed scales with Agility. Chevrons under the unit, one per stack (max 3).
  - **Bleed:** attacks with the Bleed tag (Claws), +25 per damaging hit. Each stack deals 5 over 10 s; a new stack resets the timer; all stacks end when it runs out. Kills count for the last bleeder. Red droplet on the unit's upper-right corner.
  - **Stun:** attacks with the Stun tag (every blunt weapon attack, incl. Rock/Slingshot) to head or torso: max(20, 4 × damage), torso half. Full: stunned 1 s. Head-filled also adds Concussed (60 s each, −2 Finesse and Intelligence per stack); at 3+ stacks the stun lasts 5 s.
  - Shove and kick carry no tags. Cards show active effects (`Slow ×2 · Bleed ×1 6s · Conc ×1`).
- **New stats:** Agility (10 for every template; drives move speed), Intelligence (Adventurer 5, Rat 1, Imp 3, Grunt 3, Ogre 1; for magic later). Constitution stays but has no effect yet.

- **Stance** (max 40 + 4 × Str): no effect until it hits 0. Then it's broken: the unit is down (×2 damage taken) until stance refills completely. Hits on a downed unit do no stance damage, so recovery isn't interrupted.
- **Endurance**: stance regen = 4 × Endurance per second (× Experience); starts 2 s after the last stance hit, immediately while down.
- **Grip** (max 100 + 10 × Str): hand/arm hits drain it (`meters.gripRef` sets how fast); at 20 the unit is disarmed (fists) for 3 s, then re-grips at 60%.
- **Attacks** come from the weapon archetype (`CONFIG.archetypes`): slash / thrust / strike with range bands; plus shove and kick for everyone (`CONFIG.bodyAttacks`).
- **Armor** protects only the zones in its `coverage`; `resist` adds to %DR per damage type (sharp / pierce / blunt).
- **AI** scores each usable (attack, zone) by hit chance × value (damage + grip / stance / stun / slow / weaken effects) × personality `tendencies`, then picks by softmax (`CONFIG.ai.temperature`).
- **Movement**: units press toward 60% of their main attack's range band; spears back off and shove to keep thrust range.

All constants live in `CONFIG.body`, `archetypes`, `bodyAttacks`, `combat`, `meters`, `ai`.

## Ranged weapons
Units carry a **melee** weapon (`weapon`) and a **ranged** weapon (`ranged`). Defaults: Adventurer Bow, Imp Rock, Grunt Javelin.

| Weapon | Damage / projectile | Range | Speed | Attack | Accuracy |
|---|---|---|---|---|---|
| Bow | 3–6 + ½ Str | 20–50 | 120 | 1.5 s | 7 |
| Crossbow | 7–12 | 20–120 | 240 | 3 s | 9 |
| Flintlock | 11–18 | 20–90 | 500 | 3.5 s | 5 |
| Blunderbuss | 1 × 10 pellets, 10° cone | 10–30 | 60 | 4 s | 3 |
| Rock | 2–4 + Str | 20–70 | 50 | 1 s | 4 |
| Slingshot | 2–4 + ½ Str | 20–60 | 180 | 1.3 s | 6 |
| Javelin | 5–10 + Str | 20–60 | 100 | 2 s | 6 |

- **Accuracy** = weapon accuracy + unit **Finesse** (Adventurer 6, Rat 2, Imp 5, Grunt 4, Ogre 1).
  - Aim error: each shot leaves within ±`aimError × aimRef / (aimRef + accuracy)` degrees of the target (20° at 0; Adventurer with Bow 6.3°), triangular so most land near center. Blunderbuss pellets fan out around the aimed line. Off-line shots go wide or hit whoever is in the way.
  - Hit roll: +0.5 attack value per accuracy point (`accuracyHit`).
  - The AI counts the chance of staying on line when it weighs a shot.
- **Minimum range:** each ranged weapon's own minimum (20 ft for most, Blunderbuss 10 ft; new ranged items default to 20), and never inside the unit's melee reach. Too close with ranged the better option: the unit backs off to the minimum + 6 ft (`CONFIG.ai.kiteMargin`), shooting whenever it can; if blocked for 1 s (cornered), it fights in melee for 3 s first (`CONFIG.ai.kiteStuckTime / kiteBlockTime`). With melee as strong or the foe in melee reach, it closes and fights. The ranged-or-melee choice is held for 1 s (`CONFIG.ai.modeHold`).
- **Leading:** units with Intelligence above 8 (`CONFIG.combat.leadInt`) aim where a moving target will be when the shot arrives, from its observed velocity and the projectile's speed. Others aim at where it is now.
- Projectiles fly at the target's position when fired. The first **enemy** on the path rolls to dodge (allies are passed through); defense × (1 + 0.5 × seconds of flight). A dodged shot keeps flying. A target that moves off the line isn't hit.
- A unit holds at ~90% of its max range and shoots if its ranged DPS ≥ its melee DPS; otherwise it advances to melee and fires on the way whenever ranged is ready and in reach. Inside the minimum range it fights in melee.
- Focus mod **Ranged / Physical** now filters by whether a foe holds a ranged weapon.
- Constants: `CONFIG.combat.aimError / aimRef / accuracyHit / projectileDodge / projectileHitPad / projectileOvershoot`, `CONFIG.ai.rangedPreference`.

## Targeting
Each unit has a **Focus** and a **Mod** (template default; heroes override per member, also from their Party card).
| Focus | Picks |
|---|---|
| Optimal | highest DPS-to-us ÷ time-to-kill: removes the most incoming damage per second of effort (minimizes damage taken) |
| Lifetime damage | highest DPS-to-us × time-to-kill: the most damage it would deal while alive |
| Healthiest / Weakest | most / least current HP |
| Most / Least dangerous | highest / lowest expected damage per second against this unit |
| Incapacitated | down first, then stunned; none → Optimal |

Mod **Physical / Ranged** filters candidates first (all foes if none match; no ranged archetypes yet). Focus is strict: distance only breaks ties. A target is kept unless another is >10% better; a unit stuck for 1 s still tries another foe. Constant: `CONFIG.targeting.stickiness`.

## Experience
- **Experience (E)**, ~1.0, multiplies attack, defense, damage and stance recovery, speeds learning and sharpens AI choices. It grows with battles fought and kills: `E = base + 0.03 × ln(1 + battleXp / 30)`.
- **Familiarity** per weapon archetype, armor material, enemy template and creature family, stored as xp: `m = 0.5 + 0.12 × ln(1 + xp × E / 150)` (9700 xp ≈ 1.0, fully trained). Counts as `m ^ 0.25`. Enemy familiarity uses template xp + 0.5 × family xp.
- Gains: attacking with a weapon, being hit in armor, every exchange with an enemy, and kills (large). Rises forever, ever slower.
- Heroes keep all progress after every battle, won or knocked out. Enemies use template values each encounter.
- Constants: `CONFIG.experience`. Template `familiarity` sets starting xp; members store `progress`.

## Stats charts
The Stats tab records every finished battle (last N kept, default 50; stored under `grelth.stats.v1`, apart from the main save).
- **Scope**: History (per battle across the window) or Battle (one battle).
- **Group**: Parties (Party vs Enemies) or Units (heroes by name and enemy types in History; every unit in Battle).
- **Chart**: Line, Bar, or Table. Tap the legend to show/hide series; hover or tap the chart for values.
- **Stats**: damage dealt/taken/blocked, crits, kills, attacks, hits, misses, hit rate, knockdowns, stuns, disarms, time down, hits by location, attacks by type; History + Parties also has win rate (last 10) and battle length.

## Saves
Saves store only fields changed from the base templates/items (data version 3), so base updates reach existing saves. Older saves are compared against `js/legacy.js` (the previous base values) to keep only real edits.

## Files
| File | Purpose |
|---|---|
| `js/config.js` | Tunable values: room, base unit + item templates, combat constants, defaults, formation, sim, fx |
| `js/combat.js` | Body locations, attack lists, hit/damage formulas, item sanitize/export (no DOM) |
| `js/targeting.js` | Target choice by focus (no DOM) |
| `js/ai.js` | Attack + location choice (no DOM) |
| `js/experience.js` | Experience, familiarity, learning (no DOM) |
| `js/legacy.js` | Old base values for migrating pre-v3 saves |
| `js/party.js` | Templates, members, random encounter fill, spawn layout, import/export (no DOM) |
| `js/game.js` | Simulation core incl. AoE damage (no DOM; runs under Node for testing) |
| `js/camera.js` | Camera target, glide, wheel/pinch zoom |
| `js/render.js` | Canvas drawing. Uses a unit's `sprite` image if set, otherwise its `shape`/`color` |
| `js/ui.js` | Menu, tabs, swipe, end popup, Party/Enemies/Log/Stats tabs |
| `js/editor.js` | Edit Party: members, templates, allowance/pool, Save/Import/Export |
| `js/items.js` | Items tab: weapon/armor library |
| `js/stats.js` | Battle recorder + chart series (no DOM) |
| `js/charts.js` | Canvas line/bar chart with tooltip |
| `js/statsui.js` | Stats tab controls, legend, table |
| `js/debug.js` | Debug tab: controls, Edit Mode controls, auto-generated editor for every value |
| `js/editmode.js` | Edit Mode: drag spawn points, Add/Edit/Remove taps, inspector |
| `js/main.js` | Data + saving (localStorage), encounters, game loop, auto-restart, log hooks |

## Export / Import JSON
Unit (embeds the items it uses):
```json
{ "format": "grelth-unit", "version": 2, "id": "grunt",
  "name": "Grunt", "shape": "square", "color": "#e05555", "sprite": "", "weapon": "hand-axe",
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
