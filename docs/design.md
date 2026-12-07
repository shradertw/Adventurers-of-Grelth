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

Scale: a human is about **50** in each (×10 from today).

| Attribute | Abbr | Drives |
|---|---|---|
| Strength | Str | Weapon damage (by weapon scaling), max Stance, Stance damage dealt, offsets weapon Weight |
| Dexterity | Dex | Hit chance (attack value), offsets weapon Balance, weapon damage (by scaling) |
| Finesse | Fin | Ranged accuracy, weapon damage (by scaling) |
| Agility | Agi | Dodge, move speed (% modifier) |
| Endurance | End | Max Stamina, Stamina regen, Stance regen, Stance loss while Shield Raised |
| Constitution | Con | Max HP, resistance to effects |
| Intelligence | Int | Lead targeting; magic later; weapon damage (by scaling) |

Dodge is no longer its own stat; Agility absorbs it.

Not attributes:
- **Experience:** overall skill multiplier and target judgement (as today).
- **Size:** visual, scales reach.

## 4. Derived stats

| Stat | Rule | Human (attrs 50) |
|---|---|---|
| Max HP | from Con | **100** |
| Unarmed damage | ~5% of Str | **2–3** |
| Dodge | from Agi, minus armor hindrance | *placeholder* |
| Move speed | body base speed (ft/s) × Agi % modifier | body base |
| Max Stamina | from End | 100 |
| Stamina regen | from End | 20/s |
| Max Stance | from Str | *placeholder* |
| Stance regen | from End | *placeholder* |
| Attack value | weapon AV + Dex | *placeholder* |
| Ranged accuracy | weapon accuracy + Fin | *placeholder* |
| Effect resistance | from Con | *placeholder* |
| Lead targeting | Int above a threshold | on at 50 |

Move speed: the body sets the gait (dog-like fast, ogre slow); Agility adjusts it by percent
(*placeholder*: +1% per point above 50).

Open:
- Conversion rates for each row.

## 5. Weapons

- **Damage** = weapon base + dice + Σ(attribute × the weapon's scaling for it).
  Scaling shows as percentages ("Str 10%, Dex 10%"). Any attribute can scale a weapon.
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

Shields have two stats:
- **Block Value:** incoming damage up to this amount is blocked.
- **Block Efficacy (%):** damage above Block Value is reduced by this percent. The rest goes to health.

Example: Block Value 10, Block Efficacy 60%, hit of 30.
10 blocked; the remaining 20 is reduced 60% → 8 to health.

Open:
- Do Block Value/Efficacy apply on every hit, only while Shield Raised, or both?
- What does a buckler's Block Value/Efficacy look like next to a round shield?

## 7. Gear level

Item level, like WoW and Destiny.

- **Item budget** = Σ over stat lines of (1 + value × stat cost).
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
- Stat costs and slot weights. Set them by suite runs: a budget point should buy the same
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

Open:
- Friendly fire (suggested: off).
- Turn speed.
- Melee lead targeting from Int.

### Instants

| Ability | Wind-up | Active | Wind-down | Cooldown | Cost | Effect |
|---|---|---|---|---|---|---|
| Parry | 0 | 0.15 s held | 0.25 s | 5 s | *open* | Blocks all damage of a parried attack. The attacker takes Stance damage = shield Block Efficacy % × the parried attack's damage (90% × 50 = 45). |
| Raise Shield | 0 | until cancelled or broken | 1.5 s | 10 s; 20 s if broken | *open* | Applies **Shield Raised**. |
| Shove | 0.25 s | – | 0.5 s | 5 s | 30 stamina | Push 5 ft; **Slow 75% for 2 s**. |
| Kick | 0.25 s | – | 0.5 s | 5 s | 30 stamina | Push 5 ft; **Interrupt 3 s**. No damage. |

Instants have a 0.5 s wind-down unless listed otherwise.

**Shield Raised** (passive, toggled):
- Damage reduction greatly increased (*placeholder* +75%).
- Damage dealt lowered (*placeholder* −50%).
- More Stance damage taken.
- No ability use except whitelisted ones (auto-attack).
- Each hit taken reduces Stance by an amount based on incoming damage, reduced by
  Block Efficacy, block skill and Endurance.
- Ends when Stance breaks or when Raise Shield is used again.

Open:
- Parry and Raise Shield stamina costs.
- Does Parry need a shield (it uses Block Efficacy)? Units without shields?
- Is "block skill" shield familiarity or a new stat?

## 9. Effects

Effects are applied by abilities, each with its own magnitude and duration.

| Effect | Rule |
|---|---|
| Slow | −X% move speed for a duration, set by the ability. Shove: 75% for 2 s. |
| Interrupt | Can't use anything except auto-attack for a duration. Kick: 3 s. |
| Bleed | (live) claw tag; damage over time. Re-spec after body parts go. |
| Stun | (live) blunt tag. Re-spec after body parts go. |
| Concussed | (live) from head hits. Goes away or changes with body parts. |

Today's build-up Slow from leg hits goes away with body-part targeting.

## 10. Removed

- Body-part targeting, zone damage multipliers, per-zone armor.
- Grip and disarm.
- Zone tendencies (attack tendencies stay).
- Size as a stat multiplier.
- Dodge as a separate stat.
