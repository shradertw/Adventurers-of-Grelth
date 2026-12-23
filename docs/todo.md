# To-Do

Backlog of planned work. Design details live in `docs/design.md`.

## Next

- [ ] Game loads instances as scenarios: any room layout, locked doors that need a key,
      a key in a chest the party can reach before each locked door (a chest is added if none),
      party backtracks to rooms with doors it can still open.
- [ ] Themes pick furniture in the game (floors and walls: plain per-theme colors until art exists).

## Instances and generation

- [ ] Strengths and weaknesses: a system where units and gear are better or worse against
      certain things (damage types, enemy families, themes). Then show what an instance is full of,
      so the player can bring the right units and gear.
- [ ] Codex entries for instances and themes, once strengths and weaknesses exist.
- [ ] Exp budget: everything in an instance is worth exp (clearing rooms, opening doors and chests,
      unlocking doors). The generator fills a budget across map size and enemies; the total is split
      across the party at the end.
- [ ] Rulesets for generated instances (dungeon, temple, castle, …).
- [ ] Stairs: like doors, between floors; floor depth.
- [ ] Bestiary unlock thresholds (placeholders: 1 / 5 / 10 / 20 kills).

## Combat and stats (see `docs/design.md`)

- [ ] Remove body-part targeting and Grip; armor sums; hit location is flavor.
- [ ] Attributes on the 25 scale with modifier dice; bodies.
- [ ] Derived stats; weapon scaling dice; weight and balance.
- [ ] Abilities: wind-up, wind-down, cooldowns, instants (Parry, Raise Shield, Shove, Kick); hybrid swings.
- [ ] Gear level: stat costs, slot weights, calibration with the test suite.
- [ ] Skills and Experience.

## Later

- [ ] Unit size adjustments.
- [ ] Art: Diablo 1/2-style pre-rendered sprites (or N64-style low poly).
