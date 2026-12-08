# Design: stats, gear level, combat

Target design. Nothing here is implemented unless marked **(live)**.
Numbers marked *placeholder* get tuned with the Full Test Suite.
Open decisions are listed at the end of each section.

Planned PR order:
1. This document.
2. Remove body-part targeting and Grip. Armor sums; hit location is flavor.
3. Attributes ×10 and bodies.
4. Derived stats and weapon scaling.
5. Abilities: wind-up, wind-down, cooldowns, instants. Hybrid swings.

---

## 1. Numbers

- Stats are integers.
- Multipliers may be decimals; results are rounded after the math.
- Move speed is a decimal, in ft/s.
- Simulation internals (positions, timers) stay fractional and are never shown.

## 2. Units: base + body + gear

- Every unit starts at **1** in each attribute.
- The **body** is an item in its own slot. It holds the template's natural attributes
  (a rat's speed, an ogre's strength). One body per template ("Bandit Body", "Rat Body").
- Bodies can't be changed in-game; only in the template editor.
- Every other change comes from gear, literal ("Iron Short Sword", "Plate Mail") or
  descriptive ("Sharp Claws", "Thick Fur").
- **Size** is visual only. Radius scales attack reach and nothing else.

## 3. Attributes

- A human is **25** in every attribute. 25 is the zero point: modifier 0.
- Scores are open-ended. Late-game numbers will be high.

| Attribute | Abbr | Drives |
|---|---|---|
| Strength | Str | Weapon damage (by weapon scaling), offsets weapon Weight |
| Dexterity | Dex | Hit (attack roll), offsets weapon Balance, weapon damage (by scaling) |
| Finesse | Fin | Ranged accuracy, crit chance and crit damage, passive parry, weapon damage (by scaling) |
| Agility | Agi | Dodge, move speed (% modifier) |
| Endurance | End | Max Stamina, Stamina regen, Stance loss while Shield Raised |
| Constitution | Con | Max HP, resistance to effects |
| Intelligence | Int | Max Mana, lead targeting, magic later, weapon damage (by scaling) |

Dodge is no longer its own stat; Agility absorbs it.

Not attributes:
- **Experience:** overall skill multiplier and target judgement (as today).
- **Size:** visual, scales reach.

### Modifiers

Each attribute gives a **modifier**: a range rolled whenever that attribute is rolled.
It runs on the distance *k* from 25, stepping through *k* = 1, 2, 3, …:

- Multiple of 10: floor +1 and ceiling +1.
- Otherwise multiple of 5: floor +1.
- Otherwise even: ceiling +1.

Below 25 the same steps apply as subtractions (mirrored).

| Score | Modifier | Score | Modifier |
|---|---|---|---|
| 5 | −10 to −4 | 30 | +1 to +2 |
| 10 | −7 to −3 | 35 | +2 to +5 |
| 15 | −5 to −2 | 40 | +3 to +7 |
| 20 | −2 to −1 | 50 | +5 to +12 |
| **25** | **0** | 75 | +10 to +25 |
| | | 100 | +15 to +37 |

The range widens as scores grow. Late-game swing is intended; gear modifiers offset it.

Gear can change a modifier:
- Add a die: "+1d2 Strength".
- Raise the floor: "+1 to Strength rolls, −1 Strength dice sides".
- Raise the ceiling: "+1 Strength dice sides".
- Raise both: "+1 to Strength rolls".

### Monsters

- Bodies set monster attributes so each template keeps today's HP, damage and feel.
  Small creatures need natural weapons and attributes that still hit for their usual damage
  after negative modifiers.
- A landed hit always deals at least **1** damage.

## 4. Derived stats

Fixed values come from the score. Rolled values roll the modifier each time.

| Stat | Rule | Human (25) |
|---|---|---|
| Max HP | from Con: 10 per 2 points | **100** |
| Max Stamina | from End: 5 per 2 points | **100** |
| Max Mana | from Int: 3 per 2 points | **50** |
| Max Stance | flat for everyone | **100** |
| Unarmed damage | fist 1d2+1 + Str modifier | **2–3** |
| Dodge | Agi, minus armor hindrance | *placeholder* |
| Move speed | body base speed (ft/s) × Agi % modifier | body base |
| Stamina regen | from End | 20/s |
| Stance regen | flat; effects change it | *placeholder* |
| Effect resistance | from Con | *placeholder* |
| Lead targeting | Int above a threshold | *placeholder* |

**Stance** is a flat 100 for every unit. Effects lower Stance damage taken or raise recovery.
Str no longer sets Stance.

**Move speed:** the body sets the gait (dog-like fast, ogre slow). Agility adjusts it by percent
(*placeholder*).

Open:
- **Pools vs. 25.** Is Max HP 100 at Con 25 (±10 per 2 points from 25)?
  Or 10 + 10 per 2 points counted from 0 (130 at Con 25; Con 18 → 100)?
  Same question for Stamina and Mana.

## 5. Weapons
## 5. Weapons

- **Damage** = weapon dice + the modifiers of the attributes it scales with.
  Scaling shows as percentages ("Str 100%, Dex 50%"). Any attribute can scale a weapon.
  (*open*: percent of the modifier roll.)
- **Weight**, offset by Str: lengthens wind-up and wind-down of physical abilities.
- **Balance** (0–100), offset by Dex: low balance lengthens wind-up and wind-down
  of physical abilities.

| Weapon | Weight | Balance | Feel |
|---|---|---|---|
| Rapier | 2 | 95 | fast, precise |
| Dagger | 1 | 90 | fast, precise |
| Short Sword | 3 | 70 | all-round |
| Hand hammer | 3 | 30 | light, clumsy |
| Battle Axe | 7 | 40 | slow, heavy |
| Log | 10 | 15 | very slow |

*Placeholder values.*

## 6. Armor and shields

- Each body slot still wears its own piece of gear.
- All worn pieces' stats add into one total. There is no per-part health or armor.
- Each hit rolls a body part for the log only (flavor, no effect).
- Flat DR stacks across all pieces, so per-piece DR will need to be small.

### Checks

Every chance is a d100 roll:
- **d100 + modifiers > 100 − base chance** → success.
- Example: on-hit Bleed at 5% → d100 > 95.
- Logs show the roll: "Parry: 91 + 4 = 95 ✗".
- Uncapped for now.

### Passive parry

- **A weapon is required.** Unarmed (fist) weapons can't parry; they'll raise dodge later.
- On a landed attack: d100 + defender's Fin modifier − attacker's Fin modifier > 95 → parried.
- Base chance 5%.
- A parry blocks all damage.

### Passive block (shields)

- On a landed attack, roll the shield's **Block Value** against the attack's **Attack Value** roll.
- If Block is higher, damage is reduced by the shield's **Block Efficacy** dice.
- Example: wooden buckler, Block Efficacy 1d2.
- **Raise Shield:** every incoming hit is reduced by **2×** the Block Efficacy dice while active.
- Weapon + shield: passive chance to parry **or** block.

Open:
- Block Value and Attack Value as dice, e.g. "Block 1d20 + Dex modifier"?
- The Parry *ability* used Block Efficacy as a % for Stance damage. With Block Efficacy now dice,
  what sets Parry's Stance damage?

## 7. Gear level

Item level, like WoW and Destiny.

- **Item budget** = Σ over stat lines of (1 + value × stat cost).
- Attribute points cost **5 budget per point**, slightly more for the damage attributes
  (Str, Dex, Int, Fin). *placeholder*
- **Item level** = budget ÷ slot weight.
- Works both ways:
  - stats → level for hand-made items;
  - level → budget → stats for generated loot.

  The numbers must line up so both directions agree.
- **Scaling is linear:** level 20 has 2× the budget of level 10.
- **Rarity:** bonuses spend extra budget, and Grey prefixes refund budget.
- **Unit level** = average item level of its equipped gear, body included.
- **Party level** = average of its units.

Display:

| Screen | Shows |
|---|---|
| Party | Party level; each unit's level |
| Unit card (expanded) | Unit level; each item's level |
| Item (expanded) | Each stat line's budget points |

Zones get a recommended level. Difficulty bands come from the Full Test Suite:

| Band | Win rate |
|---|---|
| Easy | 85–100% |
| Medium | 60–84% |
| Hard | 40–59% |

Open:
- Exact premium for damage attributes; costs for other stat lines; slot weights. Set them by suite runs: a budget point should buy the same
  win-rate gain wherever it's spent.
- (live) The Full Test Suite reports a power ratio using template cost until gear level exists.

## 8. Combat: abilities

Attacks are abilities. Each ability has these phases:

```
use ─▶ [wind-up] ─▶ impact ─▶ [active / channel] ─▶ [wind-down] ─▶ free
        (interruptible)                              (instants allowed)
```

- **Wind-up:** cast time.
  - Getting hit interrupts it (for abilities that can be interrupted).
  - Using another ability also interrupts it.
- **Wind-down:** no other non-instant ability can start.
  - Each ability has its own.
  - Light weapons have short wind-downs, so the next action follows quickly.
- **Cooldown:** a separate timer per ability, between uses.
- **Instants:** usable any time they're off cooldown, including during other abilities.
- **Weight and Balance** stretch wind-up and wind-down of physical abilities only.
- Abilities can have stamina costs.

### Hybrid swings

1. The AI picks a target, moves into reach, and faces it. The unit keeps turning toward the target during wind-up.
2. At impact, the weapon sweeps a shape in front of the unit:
   - **Slash:** a wide arc at weapon reach (*placeholder* 90°).
   - **Thrust:** a narrow line (*placeholder* 15°), slightly longer.
   - **Strike:** a medium arc.
3. Each enemy in the shape gets the rolls: hit vs dodge, parry, block.
   - If the target left the shape: whiff, no roll.
   - If another enemy stepped in: they're hit.
   - Several enemies in the shape: all can be hit, up to a per-weapon max (*placeholder*).
4. A short visible swing arc shows at impact.
5. Ranged attacks are already physical projectiles.

- **No friendly fire.**
- **Turn speed:** 180° in 0.25 s.
- **No melee lead targeting.** Swings are fast.

### Instants

| Ability | Wind-up | Active | Wind-down | Cooldown | Cost | Effect |
|---|---|---|---|---|---|---|
| Parry | 0 | 0.15 s held | 0.25 s | 5 s | 30 stamina | Blocks all damage of a parried attack. The attacker takes Stance damage = shield Block Efficacy % × the parried attack's damage (90% × 50 = 45). |
| Raise Shield | 0 | until cancelled or broken | 1.5 s | 10 s; 20 s if broken | 20 stamina | Applies **Shield Raised**. |
| Shove | 0.25 s | – | 0.5 s | 5 s | 30 stamina | Push 5 ft; **Slow 75% for 2 s**. |
| Kick | 0.25 s | – | 0.5 s | 5 s | 30 stamina | Push 5 ft; **Interrupt 3 s**. No damage. |

Instants have a 0.5 s wind-down unless listed otherwise.

**Shield Raised** (passive, toggled):
- Damage reduction greatly increased (*placeholder* +75%).
- Damage dealt lowered (*placeholder* −50%).
- More Stance damage taken.
- No ability use except whitelisted ones (auto-attack).
- Each hit taken reduces Stance by an amount based on incoming damage, reduced by
  Block Efficacy, the Block skill (section 11) and Endurance.
- Ends when Stance breaks or when Raise Shield is used again.

- Parry works without a shield. Without one, Block Efficacy comes from the weapon (*open*: value).

## 9. Effects

Effects are applied by abilities, each with its own magnitude and duration.
Weapons carry **on-hit** effects as a chance: "On-hit: 5% chance to apply Bleed."
**Build-up meters go away.**

| Effect | Rule |
|---|---|
| Slow | −X% move speed for a duration, set by the ability. Shove: 75% for 2 s. |
| Interrupt | Can't use anything except auto-attack for a duration. Kick: 3 s. |
| Bleed | On-hit chance (claws). Damage over time. *open*: numbers |
| Stun | On-hit chance (blunt). *open*: numbers |
| Concussed | (live) from head hits. Goes away or changes with body parts. |

Today's build-up Slow from leg hits goes away with body-part targeting.

## 10. Removed (planned)

- Body-part targeting, zone damage multipliers, per-zone armor.
- Grip and disarm.
- Zone tendencies (attack tendencies stay).
- Size as a stat multiplier.
- Dodge as a separate stat.
- Build-up meters.

## 11. Skills and Experience

RuneScape-style skills that grow with use:

| Skill | Grows when |
|---|---|
| Attack | An attack rolls a hit (even if blocked or parried) |
| Defense | Taking damage |
| Block | Blocking or parrying |
| Sword, Knife, Mace, Club, Polearm, Staff, Unarmed, … | Using that weapon family |

- Any XP added to a skill is also added to the general **Experience** meter.
- Today's familiarity system (per weapon archetype and armor material) is the starting point.

Open:
- What each skill level gives.

## 12. Dice vs percentages (decided)

- **Chances** are percents, rolled as d100 + modifiers vs 100 − base chance (section 6).
- **Amounts** are dice: damage, Block Efficacy, attribute modifiers.

## 13. Art direction (future)

- Preferred: Diablo 1/2 style. 3D models rendered at a fixed angle, in animation poses,
  shown as 2D sprites.
- Alternative: Nintendo 64-style low-poly 3D.
