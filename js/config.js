// All tunable values live here. The Debug tab walks this object automatically,
// so any value added here becomes visible/editable there.
(function (root) {
  const CONFIG = {
    room: {
      size: 100,            // world units; the room is size x size
      wallThickness: 2,
    },

    // Base unit templates. Edited/saved/imported copies live in the save data;
    // these are the defaults (and what "Reset" restores).
    // cost: power cost. weapon: item id. armor: item id per slot ('' = none).
    // sprite: path to an image file; leave empty to draw the shape instead.
    unitTemplates: {
      adventurer: {
        name: 'Adventurer', team: 'hero', cost: 3,
        maxHp: 100, strength: 5, dexterity: 6, dodge: 8, moveSpeed: 18, radius: 4,
        shape: 'circle', color: '#4fa3ff', sprite: '',
        weapon: 'short-sword',
        armor: { head: 'leather-cap', torso: 'leather-torso', hands: 'leather-gloves', legs: 'leather-pants', feet: 'leather-boots' },
      },
      imp: {
        name: 'Imp', team: 'enemy', cost: 1,
        maxHp: 32, strength: 1, dexterity: 9, dodge: 14, moveSpeed: 26, radius: 2.5,
        shape: 'square', color: '#c86be0', sprite: '',
        weapon: 'claws',
        armor: { head: '', torso: '', hands: '', legs: '', feet: '' },
      },
      grunt: {
        name: 'Grunt', team: 'enemy', cost: 3,
        maxHp: 100, strength: 7, dexterity: 6, dodge: 7, moveSpeed: 14, radius: 4,
        shape: 'square', color: '#e05555', sprite: '',
        weapon: 'hand-axe',
        armor: { head: '', torso: 'leather-torso', hands: '', legs: 'leather-pants', feet: 'leather-boots' },
      },
      ogre: {
        name: 'Ogre', team: 'enemy', cost: 4,
        maxHp: 170, strength: 13, dexterity: 2, dodge: 2, moveSpeed: 8, radius: 6,
        shape: 'square', color: '#7a9a3a', sprite: '',
        weapon: 'log',
        armor: { head: '', torso: 'cloth-shirt', hands: '', legs: 'cloth-pants', feet: '' },
      },
    },

    // Base item templates (weapons + armor). Same edit/save/import/export rules as units.
    // Weapon damage = wielder strength + damageBase + diceCount d diceSides.
    // Armor: drFlat is subtracted per hit, drPct reduces the rest, hindrance lowers dodge.
    itemTemplates: {
      'short-sword': { kind: 'weapon', name: 'Short Sword', type: 'sword', damageBase: 3, diceCount: 1, diceSides: 7, attackValue: 4, weight: 2, reach: 2.5, aoeRadius: 0 },
      claws: { kind: 'weapon', name: 'Claws', type: 'unarmed', damageBase: 0, diceCount: 1, diceSides: 3, attackValue: 5, weight: 0, reach: 1.5, aoeRadius: 0 },
      'hand-axe': { kind: 'weapon', name: 'Hand Axe', type: 'axe', damageBase: 2, diceCount: 1, diceSides: 6, attackValue: 3, weight: 3, reach: 2.5, aoeRadius: 0 },
      log: { kind: 'weapon', name: 'Log', type: 'club', damageBase: 4, diceCount: 1, diceSides: 8, attackValue: 4, weight: 8, reach: 3.5, aoeRadius: 6 },

      'leather-cap': { kind: 'armor', name: 'Leather Cap', slot: 'head', material: 'leather', drFlat: 0, drPct: 0.03, hindrance: 0.4 },
      'leather-torso': { kind: 'armor', name: 'Leather Torso', slot: 'torso', material: 'leather', drFlat: 1, drPct: 0.04, hindrance: 1 },
      'leather-gloves': { kind: 'armor', name: 'Leather Gloves', slot: 'hands', material: 'leather', drFlat: 0, drPct: 0.02, hindrance: 0.3 },
      'leather-pants': { kind: 'armor', name: 'Leather Pants', slot: 'legs', material: 'leather', drFlat: 1, drPct: 0.03, hindrance: 0.8 },
      'leather-boots': { kind: 'armor', name: 'Leather Boots', slot: 'feet', material: 'leather', drFlat: 0, drPct: 0.02, hindrance: 0.4 },
      'cloth-shirt': { kind: 'armor', name: 'Cloth Shirt', slot: 'torso', material: 'cloth', drFlat: 0, drPct: 0.02, hindrance: 0.2 },
      'cloth-pants': { kind: 'armor', name: 'Cloth Pants', slot: 'legs', material: 'cloth', drFlat: 0, drPct: 0.01, hindrance: 0.1 },
    },

    // Combat formulas (see js/combat.js).
    combat: {
      baseSize: 4,          // range = weapon reach * (unit size / baseSize)
      cooldownBase: 0.6,    // seconds between attacks = cooldownBase + cooldownWeight * weight / (str + dex * dexWeight)
      cooldownWeight: 2.5,
      dexWeight: 0.5,
      minCooldown: 0.3,
      maxDrPct: 0.75,       // cap on percent damage reduction
      minDamage: 1,         // a hit always deals at least this much
    },

    // Defaults for a fresh save.
    defaults: {
      heroParty: { name: 'Party', members: [{ template: 'adventurer' }] },
      location: {
        name: 'Cellar',
        encounters: [{ name: 'Encounter 1', allowance: 3, pool: ['imp', 'grunt', 'ogre'] }],
      },
    },

    // Auto spawn layout: centered rows, highest cost in the back line.
    formation: {
      backMargin: 4,   // gap between wall and back line
      colGap: 2,       // gap between units in a row
      rowGap: 3,       // gap between rows
      sideMargin: 4,   // gap from side walls
    },

    sim: {
      tickRate: 60,          // fixed simulation steps per second
      maxStepsPerFrame: 240, // cap so a background tab doesn't freeze on return
      startDelay: 0.5,       // seconds before units start acting
    },

    fx: {
      damageTextLife: 0.8,
      hitFlashTime: 0.12,
      lungeTime: 0.15,
      lungeDistance: 1.5,
      impactLife: 0.35,
    },

    log: {
      maxEntries: 300,
    },
  };

  root.CONFIG = CONFIG;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : module.exports);
