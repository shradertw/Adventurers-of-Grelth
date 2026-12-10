// All tunable values live here. The Debug tab walks this object automatically,
// so any value added here becomes visible/editable there.
(function (root) {
  const CONFIG = {
    room: {
      size: 100,            // feet (1 world unit = 1 ft); the room is size x size
      wallThickness: 2,
      doorWidth: 10,        // gap in the wall between rooms
      doorTouch: 1,         // a player unit this close to a closed door opens it
      gatherRadius: 1.5,    // units this close to their spot by the exit door count as gathered
      gatherSpacing: 9,     // ft between rows of gather spots facing the door
      gatherRowWidth: 27,   // ft; a row of n units (max 3) spaces them rowWidth / n apart, centered
    },

    // Base unit templates. Edited/saved/imported copies live in the save data;
    // these are the defaults (and what "Reset" restores).
    // cost: power cost. weapon: melee item id. ranged: ranged item id ('' = none).
    // armor: item id per slot ('' = none).
    // focus / focusMod: who to attack (see targeting). Player party members can override it.
    // endurance: stance recovery (see meters.stancePerEnd).
    // experience: base Experience (see experience block). family: creature family.
    // familiarity: starting xp per weapon archetype / armor material / unit template / family
    //   (9700 xp = multiplier 1.0, i.e. fully trained; none = 0.5).
    // tendencies: personality weights (1 = neutral) on target zones and attacks;
    //   each unit rolls +/- ai.tendencyVariation around these.
    // sprite: path to an image file; leave empty to draw the shape instead.
    unitTemplates: {
      adventurer: {
        name: 'Adventurer', cost: 3,
        maxHp: 100, strength: 5, dexterity: 6, finesse: 6, dodge: 8, agility: 10, intelligence: 5, endurance: 5, constitution: 5, moveSpeed: 18, radius: 4,
        shape: 'circle', color: '#4fa3ff', sprite: '',
        weapon: 'short-sword', ranged: 'bow',
        armor: { head: 'leather-cap', torso: 'leather-torso', arms: '', hands: 'leather-gloves', legs: 'leather-pants', feet: 'leather-boots' },
        focus: 'optimal', focusMod: 'any',
        experience: 1, family: 'human',
        familiarity: { weapon: { sword: 9700, bow: 9700 }, material: { leather: 9700 }, unit: {}, family: {} },
        tendencies: { head: 1, torso: 1, arms: 1, hands: 1, legs: 1, feet: 1, slash: 1, thrust: 1, strike: 1, shove: 1, kick: 1 },
      },
      bandit: {
        name: 'Bandit', cost: 10,
        maxHp: 100, strength: 5, dexterity: 7, finesse: 6, dodge: 9, agility: 10, intelligence: 4, endurance: 5, constitution: 5, moveSpeed: 19, radius: 4,
        shape: 'circle', color: '#a07a4a', sprite: '',
        weapon: 'hand-axe', ranged: 'flintlock',
        armor: { head: 'cloth-hood', torso: 'leather-torso', arms: '', hands: 'cloth-wraps', legs: 'cloth-pants', feet: 'leather-boots', offhand: 'buckler' },
        focus: 'optimal', focusMod: 'any',
        experience: 1, family: 'human',
        familiarity: { weapon: { axe: 9700, firearm: 9700 }, material: { leather: 9700, cloth: 9700, wood: 9700 }, unit: {}, family: {} },
        tendencies: { head: 1, torso: 1, arms: 1, hands: 1.2, legs: 1, feet: 1, slash: 1, thrust: 1, strike: 1, shove: 1, kick: 1.2 },
      },
      warrior: {
        name: 'Warrior', cost: 18,
        maxHp: 120, strength: 8, dexterity: 5, finesse: 4, dodge: 5, agility: 10, intelligence: 3, endurance: 7, constitution: 7, moveSpeed: 15, radius: 4,
        shape: 'circle', color: '#b6bcc6', sprite: '',
        weapon: 'battle-axe', ranged: 'javelin',
        armor: { head: 'plate-helm', torso: 'plate-cuirass', arms: 'plate-vambraces', hands: 'plate-gauntlets', legs: 'plate-greaves', feet: 'plate-sabatons', offhand: '' },
        focus: 'optimal', focusMod: 'any',
        experience: 1, family: 'human',
        familiarity: { weapon: { axe: 9700, thrown: 9700 }, material: { plate: 9700 }, unit: {}, family: {} },
        tendencies: { head: 1.2, torso: 1.1, arms: 1, hands: 0.8, legs: 1, feet: 0.8, slash: 1, thrust: 1, strike: 1, shove: 1.3, kick: 1 },
      },
      guard: {
        name: 'Guard', cost: 15,
        maxHp: 110, strength: 6, dexterity: 6, finesse: 6, dodge: 6, agility: 10, intelligence: 4, endurance: 6, constitution: 6, moveSpeed: 16, radius: 4,
        shape: 'circle', color: '#5f8fc4', sprite: '',
        weapon: 'short-sword', ranged: 'crossbow',
        armor: { head: 'mail-coif', torso: 'mail-hauberk', arms: '', hands: 'leather-gloves', legs: 'leather-pants', feet: 'leather-boots', offhand: 'round-shield' },
        focus: 'optimal', focusMod: 'any',
        experience: 1, family: 'human',
        familiarity: { weapon: { sword: 9700, crossbow: 9700 }, material: { chain: 9700, leather: 9700, wood: 9700 }, unit: {}, family: {} },
        tendencies: { head: 1, torso: 1, arms: 1, hands: 1, legs: 1, feet: 1, slash: 1, thrust: 1, strike: 1, shove: 1, kick: 1 },
      },
      thief: {
        name: 'Thief', cost: 8,
        maxHp: 85, strength: 3, dexterity: 8, finesse: 8, dodge: 12, agility: 10, intelligence: 6, endurance: 4, constitution: 4, moveSpeed: 22, radius: 4,
        shape: 'circle', color: '#7a72a0', sprite: '',
        weapon: 'dagger', ranged: 'bow',
        armor: { head: 'cloth-hood', torso: 'cloth-shirt', arms: 'cloth-sleeves', hands: 'cloth-wraps', legs: 'cloth-pants', feet: 'cloth-shoes', offhand: 'buckler' },
        focus: 'optimal', focusMod: 'any',
        experience: 1, family: 'human',
        familiarity: { weapon: { dagger: 9700, bow: 9700 }, material: { cloth: 9700, wood: 9700 }, unit: {}, family: {} },
        tendencies: { head: 0.9, torso: 1, arms: 1, hands: 1.3, legs: 1.2, feet: 1, slash: 1, thrust: 1.2, strike: 1, shove: 0.6, kick: 0.8 },
      },
      blaster: {
        name: 'Blaster', cost: 12,
        maxHp: 95, strength: 4, dexterity: 5, finesse: 5, dodge: 7, agility: 10, intelligence: 4, endurance: 5, constitution: 5, moveSpeed: 17, radius: 4,
        shape: 'circle', color: '#d48a3c', sprite: '',
        weapon: 'short-sword', ranged: 'blunderbuss',
        armor: { head: 'leather-cap', torso: 'leather-torso', arms: 'cloth-sleeves', hands: 'cloth-wraps', legs: 'cloth-pants', feet: 'leather-boots', offhand: '' },
        focus: 'optimal', focusMod: 'any',
        experience: 1, family: 'human',
        familiarity: { weapon: { firearm: 9700, sword: 9700 }, material: { leather: 9700, cloth: 9700 }, unit: {}, family: {} },
        tendencies: { head: 1, torso: 1, arms: 1, hands: 1, legs: 1, feet: 1, slash: 1, thrust: 1, strike: 1, shove: 1, kick: 1 },
      },
      sentry: {
        name: 'Sentry', cost: 14,
        maxHp: 110, strength: 6, dexterity: 6, finesse: 7, dodge: 6, agility: 10, intelligence: 4, endurance: 6, constitution: 6, moveSpeed: 16, radius: 4,
        shape: 'circle', color: '#7fa892', sprite: '',
        weapon: 'spear', ranged: 'crossbow',
        armor: { head: 'mail-coif', torso: 'mail-hauberk', arms: 'mail-sleeves', hands: 'mail-gloves', legs: 'mail-chausses', feet: 'mail-boots', offhand: '' },
        focus: 'optimal', focusMod: 'any',
        experience: 1, family: 'human',
        familiarity: { weapon: { spear: 9700, crossbow: 9700 }, material: { chain: 9700 }, unit: {}, family: {} },
        tendencies: { head: 1, torso: 1, arms: 1, hands: 1, legs: 1, feet: 1, slash: 1, thrust: 1, strike: 1, shove: 1, kick: 1 },
      },
      rat: {
        name: 'Rat', cost: 1,
        maxHp: 10, strength: 0, dexterity: 4, finesse: 2, endurance: 2, agility: 10, intelligence: 1, constitution: 2, dodge: 3, moveSpeed: 22, radius: 2,
        shape: 'circle', color: '#8a6a4a', sprite: '',
        weapon: 'teeth',
        armor: { head: '', torso: '', arms: '', hands: '', legs: '', feet: '' },
        focus: 'optimal', focusMod: 'any',
        experience: 1, family: 'beast',
        familiarity: { weapon: { bite: 9700 }, material: {}, unit: {}, family: {} },
        tendencies: { head: 0.5, torso: 0.8, arms: 1, hands: 1.2, legs: 1.4, feet: 1.4, slash: 1, thrust: 1, strike: 1, shove: 0.2, kick: 0.2 },
      },
      imp: {
        name: 'Imp', cost: 5,
        maxHp: 18, strength: 1, dexterity: 7, finesse: 5, dodge: 10, agility: 10, intelligence: 3, endurance: 3, constitution: 3, moveSpeed: 26, radius: 2.5,
        shape: 'square', color: '#c86be0', sprite: '',
        weapon: 'claws', ranged: 'rock',
        armor: { head: '', torso: '', arms: '', hands: '', legs: '', feet: '' },
        focus: 'optimal', focusMod: 'any',
        experience: 1, family: 'demon',
        familiarity: { weapon: { claws: 9700, thrown: 9700 }, material: {}, unit: {}, family: {} },
        tendencies: { head: 0.6, torso: 0.9, arms: 1.1, hands: 1.3, legs: 1.3, feet: 1, slash: 1, thrust: 1, strike: 1, shove: 0.4, kick: 0.6 },
      },
      grunt: {
        name: 'Grunt', cost: 10,
        maxHp: 115, strength: 7, dexterity: 6, finesse: 4, dodge: 7, agility: 10, intelligence: 3, endurance: 6, constitution: 6, moveSpeed: 14, radius: 4,
        shape: 'square', color: '#e05555', sprite: '',
        weapon: 'hand-axe', ranged: 'javelin',
        armor: { head: '', torso: 'leather-torso', arms: '', hands: '', legs: 'leather-pants', feet: 'leather-boots' },
        focus: 'optimal', focusMod: 'any',
        experience: 1, family: 'goblinoid',
        familiarity: { weapon: { axe: 9700, thrown: 9700 }, material: { leather: 9700 }, unit: {}, family: {} },
        tendencies: { head: 1.1, torso: 1.2, arms: 1, hands: 0.8, legs: 1, feet: 0.9, slash: 1, thrust: 1, strike: 1, shove: 1, kick: 1 },
      },
      ogre: {
        name: 'Ogre', cost: 20,
        maxHp: 150, strength: 13, dexterity: 2, finesse: 1, dodge: 2, agility: 10, intelligence: 1, endurance: 8, constitution: 8, moveSpeed: 8, radius: 6,
        shape: 'square', color: '#7a9a3a', sprite: '',
        weapon: 'log',
        armor: { head: '', torso: 'cloth-shirt', arms: '', hands: '', legs: 'cloth-pants', feet: '' },
        focus: 'optimal', focusMod: 'any',
        experience: 1, family: 'giant',
        familiarity: { weapon: { club: 9700 }, material: { cloth: 9700 }, unit: {}, family: {} },
        tendencies: { head: 1.3, torso: 1.1, arms: 0.8, hands: 0.5, legs: 0.9, feet: 0.5, slash: 1, thrust: 1, strike: 1, shove: 1.5, kick: 0.8 },
      },
    },

    // Base item templates (weapons + armor). Same edit/save/import/export rules as units.
    // Weapon: damage = wielder strength + damageBase + diceCount d diceSides.
    //   type = archetype (see archetypes). deflect adds to the wielder's defense (parry).
    // Armor: protects only the zones in coverage. drFlat is subtracted per hit;
    //   drPct + resist[damage type] reduces the rest; hindrance lowers dodge everywhere.
    itemTemplates: {
      'short-sword': { kind: 'weapon', name: 'Short Sword', type: 'sword', damageBase: 3, diceCount: 1, diceSides: 7, attackValue: 4, deflect: 4, weight: 2, reach: 2.5, aoeRadius: 0 },
      teeth: { kind: 'weapon', name: 'Teeth', type: 'bite', damageBase: 0, diceCount: 1, diceSides: 2, attackValue: 3, deflect: 0, weight: 0, reach: 1.2, aoeRadius: 0 },
      claws: { kind: 'weapon', name: 'Claws', type: 'claws', damageBase: 0, diceCount: 1, diceSides: 3, attackValue: 4, deflect: 1, weight: 0, reach: 1.5, aoeRadius: 0 },
      'hand-axe': { kind: 'weapon', name: 'Hand Axe', type: 'axe', damageBase: 2, diceCount: 1, diceSides: 6, attackValue: 3, deflect: 2, weight: 3, reach: 2.5, aoeRadius: 0 },
      dagger: { kind: 'weapon', name: 'Dagger', type: 'dagger', damageBase: 1, diceCount: 1, diceSides: 4, attackValue: 5, deflect: 1, weight: 1, reach: 1.5, aoeRadius: 0 },
      'battle-axe': { kind: 'weapon', name: 'Battle Axe', type: 'axe', damageBase: 5, diceCount: 1, diceSides: 10, attackValue: 2, deflect: 2, weight: 7, reach: 3, aoeRadius: 0 },
      log: { kind: 'weapon', name: 'Log', type: 'club', damageBase: 4, diceCount: 1, diceSides: 8, attackValue: 4, deflect: 1, weight: 8, reach: 3.5, aoeRadius: 6 },
      spear: { kind: 'weapon', name: 'Spear', type: 'spear', damageBase: 2, diceCount: 1, diceSides: 8, attackValue: 4, deflect: 3, weight: 3, reach: 4.5, aoeRadius: 0 },

      // Ranged (kind weapon, ranged: true). Damage per projectile = damageBase + dice + str * strScale.
      // Range is the gap to the target. attackTime = seconds per attack. spread in degrees.
      bow: { kind: 'weapon', ranged: true, name: 'Bow', type: 'bow', verb: 'shoot', dtype: 'pierce', projectile: 'arrow', damageBase: 2, diceCount: 1, diceSides: 4, strScale: 0.5, attackValue: 4, accuracy: 7, rangeMin: 20, rangeMax: 50, projectileSpeed: 120, attackTime: 1.5, pellets: 1, spread: 0, stance: 0.5, weight: 1 },
      crossbow: { kind: 'weapon', ranged: true, name: 'Crossbow', type: 'crossbow', verb: 'shoot', dtype: 'pierce', projectile: 'bolt', damageBase: 6, diceCount: 1, diceSides: 6, strScale: 0, attackValue: 5, accuracy: 9, rangeMin: 20, rangeMax: 120, projectileSpeed: 240, attackTime: 3, pellets: 1, spread: 0, stance: 0.6, weight: 3 },
      flintlock: { kind: 'weapon', ranged: true, name: 'Flintlock', type: 'firearm', verb: 'shoot', dtype: 'pierce', projectile: 'bullet', damageBase: 10, diceCount: 1, diceSides: 8, strScale: 0, attackValue: 4, accuracy: 5, rangeMin: 20, rangeMax: 90, projectileSpeed: 500, attackTime: 3.5, pellets: 1, spread: 0, stance: 0.8, weight: 2 },
      blunderbuss: { kind: 'weapon', ranged: true, name: 'Blunderbuss', type: 'firearm', verb: 'shoot', dtype: 'pierce', projectile: 'pellet', damageBase: 1, diceCount: 0, diceSides: 1, strScale: 0, attackValue: 3, accuracy: 3, rangeMin: 10, rangeMax: 30, projectileSpeed: 60, attackTime: 4, pellets: 10, spread: 10, stance: 0.4, weight: 4 },
      rock: { kind: 'weapon', ranged: true, name: 'Rock', type: 'thrown', verb: 'throw', dtype: 'blunt', projectile: 'rock', damageBase: 1, diceCount: 1, diceSides: 3, strScale: 1, attackValue: 3, accuracy: 4, rangeMin: 20, rangeMax: 70, projectileSpeed: 50, attackTime: 1, pellets: 1, spread: 0, stance: 0.6, weight: 0 },
      slingshot: { kind: 'weapon', ranged: true, name: 'Slingshot', type: 'sling', verb: 'shoot', dtype: 'blunt', projectile: 'stone', damageBase: 1, diceCount: 1, diceSides: 3, strScale: 0.5, attackValue: 4, accuracy: 6, rangeMin: 20, rangeMax: 60, projectileSpeed: 180, attackTime: 1.3, pellets: 1, spread: 0, stance: 0.5, weight: 0 },
      javelin: { kind: 'weapon', ranged: true, name: 'Javelin', type: 'thrown', verb: 'throw', dtype: 'pierce', projectile: 'javelin', damageBase: 4, diceCount: 1, diceSides: 6, strScale: 1, attackValue: 4, accuracy: 6, rangeMin: 20, rangeMax: 60, projectileSpeed: 100, attackTime: 2, pellets: 1, spread: 0, stance: 0.7, weight: 2 },

      'leather-cap': { kind: 'armor', name: 'Leather Cap', slot: 'head', material: 'leather', coverage: ['head'], drFlat: 1, drPct: 0.1, resist: { sharp: 0.05, pierce: -0.05, blunt: 0 }, hindrance: 0.4 },
      'leather-torso': { kind: 'armor', name: 'Leather Torso', slot: 'torso', material: 'leather', coverage: ['torso', 'upperArm'], drFlat: 2, drPct: 0.15, resist: { sharp: 0.05, pierce: -0.05, blunt: 0 }, hindrance: 1 },
      'leather-gloves': { kind: 'armor', name: 'Leather Gloves', slot: 'hands', material: 'leather', coverage: ['hand'], drFlat: 1, drPct: 0.1, resist: { sharp: 0.05, pierce: -0.05, blunt: 0 }, hindrance: 0.3 },
      'leather-pants': { kind: 'armor', name: 'Leather Pants', slot: 'legs', material: 'leather', coverage: ['thigh', 'shin'], drFlat: 2, drPct: 0.12, resist: { sharp: 0.05, pierce: -0.05, blunt: 0 }, hindrance: 0.8 },
      'leather-boots': { kind: 'armor', name: 'Leather Boots', slot: 'feet', material: 'leather', coverage: ['foot'], drFlat: 1, drPct: 0.15, resist: { sharp: 0.05, pierce: -0.05, blunt: 0 }, hindrance: 0.4 },
      'leather-bracers': { kind: 'armor', name: 'Leather Bracers', slot: 'arms', material: 'leather', coverage: ['forearm'], drFlat: 1, drPct: 0.12, resist: { sharp: 0.05, pierce: -0.05, blunt: 0 }, hindrance: 0.3 },
      'cloth-shirt': { kind: 'armor', name: 'Cloth Shirt', slot: 'torso', material: 'cloth', coverage: ['torso', 'upperArm'], drFlat: 0, drPct: 0.05, resist: { sharp: 0, pierce: 0, blunt: 0.03 }, hindrance: 0.2 },
      'cloth-pants': { kind: 'armor', name: 'Cloth Pants', slot: 'legs', material: 'cloth', coverage: ['thigh', 'shin'], drFlat: 0, drPct: 0.04, resist: { sharp: 0, pierce: 0, blunt: 0.03 }, hindrance: 0.1 },
      'cloth-hood': { kind: 'armor', name: 'Cloth Hood', slot: 'head', material: 'cloth', coverage: ['head'], drFlat: 0, drPct: 0.04, resist: { sharp: 0, pierce: 0, blunt: 0.03 }, hindrance: 0.1 },
      'cloth-sleeves': { kind: 'armor', name: 'Cloth Sleeves', slot: 'arms', material: 'cloth', coverage: ['forearm'], drFlat: 0, drPct: 0.04, resist: { sharp: 0, pierce: 0, blunt: 0.03 }, hindrance: 0.1 },
      'cloth-wraps': { kind: 'armor', name: 'Cloth Wraps', slot: 'hands', material: 'cloth', coverage: ['hand'], drFlat: 0, drPct: 0.03, resist: { sharp: 0, pierce: 0, blunt: 0.03 }, hindrance: 0.05 },
      'cloth-shoes': { kind: 'armor', name: 'Cloth Shoes', slot: 'feet', material: 'cloth', coverage: ['foot'], drFlat: 0, drPct: 0.04, resist: { sharp: 0, pierce: 0, blunt: 0.03 }, hindrance: 0.1 },
      'mail-coif': { kind: 'armor', name: 'Mail Coif', slot: 'head', material: 'chain', coverage: ['head'], drFlat: 2, drPct: 0.15, resist: { sharp: 0.15, pierce: 0.05, blunt: -0.05 }, hindrance: 0.6 },
      'mail-hauberk': { kind: 'armor', name: 'Mail Hauberk', slot: 'torso', material: 'chain', coverage: ['torso', 'upperArm'], drFlat: 3, drPct: 0.25, resist: { sharp: 0.15, pierce: 0.05, blunt: -0.05 }, hindrance: 1.8 },
      'mail-sleeves': { kind: 'armor', name: 'Mail Sleeves', slot: 'arms', material: 'chain', coverage: ['forearm'], drFlat: 2, drPct: 0.2, resist: { sharp: 0.15, pierce: 0.05, blunt: -0.05 }, hindrance: 0.6 },
      'mail-gloves': { kind: 'armor', name: 'Mail Gloves', slot: 'hands', material: 'chain', coverage: ['hand'], drFlat: 1, drPct: 0.15, resist: { sharp: 0.15, pierce: 0.05, blunt: -0.05 }, hindrance: 0.4 },
      'mail-chausses': { kind: 'armor', name: 'Mail Chausses', slot: 'legs', material: 'chain', coverage: ['thigh', 'shin'], drFlat: 3, drPct: 0.2, resist: { sharp: 0.15, pierce: 0.05, blunt: -0.05 }, hindrance: 1.4 },
      'mail-boots': { kind: 'armor', name: 'Mail Boots', slot: 'feet', material: 'chain', coverage: ['foot'], drFlat: 1, drPct: 0.15, resist: { sharp: 0.15, pierce: 0.05, blunt: -0.05 }, hindrance: 0.6 },
      'plate-helm': { kind: 'armor', name: 'Plate Helm', slot: 'head', material: 'plate', coverage: ['head'], drFlat: 4, drPct: 0.3, resist: { sharp: 0.1, pierce: 0.1, blunt: 0 }, hindrance: 1.2 },
      'plate-cuirass': { kind: 'armor', name: 'Plate Cuirass', slot: 'torso', material: 'plate', coverage: ['torso', 'upperArm'], drFlat: 5, drPct: 0.35, resist: { sharp: 0.1, pierce: 0.1, blunt: 0 }, hindrance: 3 },
      'plate-vambraces': { kind: 'armor', name: 'Plate Vambraces', slot: 'arms', material: 'plate', coverage: ['forearm'], drFlat: 3, drPct: 0.3, resist: { sharp: 0.1, pierce: 0.1, blunt: 0 }, hindrance: 1 },
      'plate-gauntlets': { kind: 'armor', name: 'Plate Gauntlets', slot: 'hands', material: 'plate', coverage: ['hand'], drFlat: 2, drPct: 0.25, resist: { sharp: 0.1, pierce: 0.1, blunt: 0 }, hindrance: 0.8 },
      'plate-greaves': { kind: 'armor', name: 'Plate Greaves', slot: 'legs', material: 'plate', coverage: ['thigh', 'shin'], drFlat: 4, drPct: 0.3, resist: { sharp: 0.1, pierce: 0.1, blunt: 0 }, hindrance: 2.4 },
      'plate-sabatons': { kind: 'armor', name: 'Plate Sabatons', slot: 'feet', material: 'plate', coverage: ['foot'], drFlat: 2, drPct: 0.25, resist: { sharp: 0.1, pierce: 0.1, blunt: 0 }, hindrance: 1 },
      // Shield: off-hand armor. Passive DR on torso and arms; Raise Shield adds raiseDr everywhere for raiseTime s or one hit.
      // Buckler: off-hand, small arm DR. Parry: catch the next melee hit within parryTime s; the attacker
      // takes parryStance stance damage. A kick breaks the parry: parryKickStance to the parrier.
      buckler: { kind: 'armor', name: 'Buckler', slot: 'offhand', material: 'wood', coverage: ['upperArm', 'forearm'], drFlat: 1, drPct: 0, resist: { sharp: 0, pierce: 0, blunt: 0 }, hindrance: 0.3, parryTime: 0.5, parryCost: 30, parryStance: 50, parryKickStance: 70 },
      'round-shield': { kind: 'armor', name: 'Round Shield', slot: 'offhand', material: 'wood', coverage: ['torso', 'upperArm', 'forearm'], drFlat: 2, drPct: 0, resist: { sharp: 0, pierce: 0, blunt: 0 }, hindrance: 0.8, raiseDr: 100, raiseTime: 1 },
    },

    // Body zones (each arm/leg zone exists left + right = 14 locations).
    // hitDifficulty multiplies the defender's defense; damage multiplies HP damage;
    // stance multiplies stance damage. grip/slow/weaken are per-hit effects
    // (off-hand side gets body.offHand of grip/weaken).
    body: {
      zones: {
        head: { group: 'head', paired: false, hitDifficulty: 2.0, damage: 1.5, stance: 1.0, stunBuild: 1, concuss: true },
        torso: { group: 'torso', paired: false, hitDifficulty: 0.8, damage: 1.0, stance: 1.0, critBehind: 2.0, stunBuild: 0.5 },
        upperArm: { group: 'arms', paired: true, hitDifficulty: 1.3, damage: 0.6, stance: 0.5, grip: 4, weaken: 0.04 },
        forearm: { group: 'arms', paired: true, hitDifficulty: 1.3, damage: 0.6, stance: 0.5, grip: 8, weaken: 0.05 },
        hand: { group: 'hands', paired: true, hitDifficulty: 2.0, damage: 0.4, stance: 0.3, grip: 30 },
        thigh: { group: 'legs', paired: true, hitDifficulty: 1.0, damage: 0.7, stance: 1.4, slowBuild: 20 },
        shin: { group: 'legs', paired: true, hitDifficulty: 1.0, damage: 0.7, stance: 1.6, slowBuild: 25 },
        foot: { group: 'feet', paired: true, hitDifficulty: 1.5, damage: 0.5, stance: 2.5, slowBuild: 35 },
      },
      weaponSide: 'right',
      offHand: 0.4,
      behindAngle: 120,     // degrees from the defender's facing that count as "behind"
      minDamageMult: 0.5,   // floor for arm weakening
    },

    // Attacks per weapon archetype. power: x weapon damage. av: + attack.
    // range: [min, max] x weapon range. speed: x attack cooldown. stance: x stance damage.
    // tags: effect build-ups the attack carries (e.g. 'bleed'); blunt weapon attacks
    // also carry 'stun'. dtype: sharp | pierce | blunt.
    // An archetype with ranged: true makes its wielder "Ranged" for focus modifiers (none yet).
    archetypes: {
      sword: {
        slash: { dtype: 'sharp', power: 1.0, av: 0, range: [0, 1], speed: 1.0, stance: 0.6 },
        thrust: { dtype: 'pierce', power: 0.9, av: 1, range: [0.3, 1.1], speed: 0.9, stance: 0.7 },
        strike: { dtype: 'blunt', power: 0.35, av: 1, range: [0, 0.5], speed: 0.8, stance: 1.2 },
      },
      spear: {
        thrust: { dtype: 'pierce', power: 1.0, av: 1, range: [0.55, 1.0], speed: 1.0, stance: 0.8 },
        strike: { dtype: 'blunt', power: 0.5, av: 0, range: [0, 0.55], speed: 0.9, stance: 1.2 },
      },
      axe: {
        slash: { dtype: 'sharp', power: 1.0, av: 0, range: [0, 1], speed: 1.0, stance: 0.7 },
        strike: { dtype: 'blunt', power: 0.4, av: 0, range: [0, 0.5], speed: 0.9, stance: 1.2 },
      },
      club: {
        strike: { dtype: 'blunt', power: 1.0, av: 0, range: [0, 1], speed: 1.0, stance: 1.3 },
        thrust: { dtype: 'blunt', power: 0.5, av: 0, range: [0.3, 1], speed: 0.9, stance: 1.0 },
      },
      mace: {
        strike: { dtype: 'blunt', power: 1.0, av: 0, range: [0, 1], speed: 1.0, stance: 1.2 },
      },
      dagger: {
        thrust: { dtype: 'pierce', power: 1.0, av: 1, range: [0, 1], speed: 0.9, stance: 0.5 },
        slash: { dtype: 'sharp', power: 0.7, av: 0, range: [0, 1], speed: 0.9, stance: 0.4 },
      },
      staff: {
        strike: { dtype: 'blunt', power: 1.0, av: 0, range: [0, 1], speed: 1.0, stance: 1.3 },
        thrust: { dtype: 'blunt', power: 0.6, av: 1, range: [0.3, 1], speed: 0.9, stance: 1.1 },
      },
      bite: {
        bite: { dtype: 'pierce', power: 1.0, av: 0, range: [0, 1], speed: 1.0, stance: 0.4 },
      },
      claws: {
        slash: { tags: ['bleed'], dtype: 'sharp', power: 1.0, av: 0, range: [0, 1], speed: 1.0, stance: 0.5 },
      },
      unarmed: {
        strike: { dtype: 'blunt', power: 1.0, av: 0, range: [0, 1], speed: 1.0, stance: 1.0 },
      },
    },

    // Attacks every unit has. Range is x body reach (bodyReach * size / baseSize).
    // shove: no HP damage, pushes back. kick: legs/feet only.
    bodyAttacks: {
      bodyReach: 1.5,
      shove: { dtype: 'blunt', av: 2, range: [0, 1.2], speed: 1.2, stance: 1.0, stanceBase: 8, stanceStr: 1.5, push: 9, zones: ['torso'] },
      kick: { dtype: 'blunt', av: 0, range: [0, 1.3], speed: 1.1, stance: 2.0, damageStr: 0.5, diceSides: 3, zones: ['thigh', 'shin', 'foot'] },
    },

    // Combat formulas (see js/combat.js).
    combat: {
      baseSize: 4,          // range = weapon reach * (unit size / baseSize)
      cooldownBase: 0.6,    // seconds between attacks = cooldownBase + cooldownWeight * weight / (str + dex * dexWeight)
      cooldownWeight: 2.5,
      dexWeight: 0.5,
      minCooldown: 0.3,
      maxDrPct: 0.75,       // cap on percent damage reduction
      minDrPct: -0.5,       // floor (resist can make armor worse than nothing)
      minDamage: 1,         // a hit always deals at least this much
      projectileDodge: 0.5, // defense x (1 + this x seconds of flight): slow shots are easier to dodge
      projectileHitPad: 0.3, // extra radius for projectile contact
      aimError: 20,          // max aim error (degrees) at 0 accuracy; accuracy = weapon accuracy + finesse
      aimRef: 6,             // error = aimError * aimRef / (aimRef + accuracy), triangular within ±error
      accuracyHit: 0.5,      // accuracy added to a ranged attack value, per point
      leadInt: 8,             // Intelligence above this: ranged shots lead moving targets
      projectileOvershoot: 1.3, // projectiles fly this x max range before vanishing
      downedDamage: 2.0,    // damage multiplier vs a downed unit
      downedDefense: 0.2,   // defense multiplier while downed
      turnRate: 7,          // radians per second
    },

    // Stance / grip / stun meters.
    meters: {
      stanceBase: 40, stanceStr: 4,   // max stance = base + str * stanceStr
      stanceDamage: 1.2,              // stance damage per point of raw damage, x zone/attack multipliers,
                                      // x (attacker size / defender size) ^ stanceSizePow
      stanceSizePow: 2,
      // Stance regen per second = endurance * stancePerEnd (x Experience).
      // Normally starts stanceRegenDelay after the last stance hit. At 0 the stance
      // is broken: the unit is down (x combat.downedDamage damage taken) and
      // regenerates at once; hits do no stance damage while down; it gets up when stance is full.
      stancePerEnd: 4, stanceRegenDelay: 2,
      gripRef: 7.5,                   // grip loss = zone.grip * (pre-zone raw damage / gripRef)
      gripBase: 100, gripStr: 10,     // max grip = gripBase + str * gripStr
      gripRegenDelay: 2, gripRegen: 6, disarmAt: 20, disarmTime: 3,
      gripRecover: 0.6,               // fraction of max grip after re-gripping
      pushDecay: 6,                   // knockback velocity decay per second
      // Stamina: every attack costs attackStamina; regen staminaRegen/s starting
      // staminaDelay s after the last spend. A unit waits when it can't pay.
      staminaMax: 100, attackStamina: 10, staminaRegen: 20, staminaDelay: 0.5,
      shieldStamina: 10,              // Raise Shield cost
    },

    // Build-up effects. Hidden meters (0-meterMax) fill from hits and drain after
    // decayDelay seconds without build-up; a full meter applies the effect and empties.
    effects: {
      meterMax: 100, decayDelay: 3, decayRate: 10,
      // Slow: leg/foot hits (zone slowBuild). Each stack: -perStack Agility (multiplies), own timer.
      slow: { perStack: 0.15, duration: 60, floor: 0.4 },
      // Bleed: 'bleed' tag, +buildup per hit. Each stack adds damage over duration;
      // a new stack resets the timer; at expiry all stacks end.
      bleed: { buildup: 25, damage: 5, duration: 10 },
      // Stun: 'stun' tag on head/torso hits (zone stunBuild x max(min, perDamage x damage)).
      // Full: stunned stunTime. Head-filled: also +1 Concussed (-statLoss Int and Finesse,
      // concussTime each); at concussStacks or more, stunned concussStun instead.
      stun: { perDamage: 4, min: 20, stunTime: 1, concussTime: 60, statLoss: 2, concussStacks: 3, concussStun: 5 },
    },

    // Experience. Base Experience E multiplies attack, defense, damage and stance
    // recovery, speeds up learning, and sharpens choices. It grows with battles:
    //   E = base + expGrowth * ln(1 + expXp / expScale)
    // Familiarity multiplier from xp (keeps rising, ever slower):
    //   m = familiarityStart + familiarityGrowth * ln(1 + xp * E / familiarityScale)
    // and counts as m ^ influence. Unit familiarity uses template xp + familyShare * family xp.
    experience: {
      familiarityStart: 0.5,
      familiarityGrowth: 0.12,
      familiarityScale: 150,
      influence: 0.25,
      familyShare: 0.5,
      expGrowth: 0.03,
      expScale: 30,
      gain: {
        attack: 1,          // weapon archetype xp per attack made
        hit: 0.5,           // extra weapon xp when it lands
        armorHit: 1,        // material xp per hit taken on covered zones
        engage: 0.3,        // unit (template + family) xp per attack made or received
        kill: 10,           // unit template xp for a kill
        killFamily: 5,      // family xp for a kill
        battle: 1,          // expXp per battle fought (win or knocked out)
        battleKill: 2,      // expXp per kill
      },
      misjudge: 0.4,        // AI value noise, shrinks as E x unit familiarity grows
    },

    // Target choice (js/targeting.js).
    targeting: {
      stickiness: 0.1,   // keep the current target unless another is >10% better
    },

    // Attack choice. score = hit chance * value * tendencies; pick by softmax.
    ai: {
      temperature: 0.35,      // higher = more random choices
      tendencyVariation: 0.25,
      value: { damage: 1, grip: 0.25, stance: 0.35, stun: 0.15, slow: 40, bleed: 1, weaken: 40, space: 12 },
      backoffSpeed: 0.75,      // x move speed when stepping back to preferred range
      stopFraction: 0.9,      // units stop closing at the farther of stopFraction x max range...
      stopMargin: 1,          // ...and max range - stopMargin (ft)
      rangedPreference: 1.0,  // hold and shoot if ranged DPS >= melee DPS x this; else advance to melee
      kiteMargin: 6,          // ft; back off to ranged minimum + this, not just to the line
      shieldTell: 0.3,        // raise a shield when a foe targeting this unit is this close to attacking
      modeHold: 1,            // seconds a ranged-vs-melee choice is kept
      spreadSpeed: 4,         // ft/s allies drift apart when their bodies overlap
      spreadGap: 0.9,         // ...until centers are this fraction of their radii sum apart
      kiteStuckTime: 1,       // backing off to ranged distance but blocked this long...
      kiteBlockTime: 3,       // ...fight in melee this long before trying again
      stuckTime: 1.0,         // seconds without getting closer before trying another foe
      stuckProgress: 0.25,    // fraction of a step that counts as progress
      avoidTime: 2.5,         // seconds to prefer other foes after getting stuck
    },

    // Defaults for a fresh save.
    defaults: {
      playerParty: { name: 'Party', members: [{ template: 'adventurer' }] },
      location: {
        name: 'Cellar',
        encounters: [{ name: 'Encounter 1', allowance: 10, pool: ['rat', 'imp', 'grunt', 'ogre', 'bandit', 'warrior', 'guard', 'thief', 'blaster', 'sentry'] }],
        // Goal: clear every room and open every chest. Each chest spawns with its chance (0-1).
        // contents: 'melee' or 'ranged' = every item of that kind when opened.
        // rarityWeights: chance weight per quality tier (Grey..Gold); equal = even spread for testing.
        // qualitySpread: each tier drops exactly once across the room's chests (shuffled);
        // items beyond the 11 tiers fall back to rarityWeights.
        rooms: [{
          name: 'Room 1',
          qualitySpread: true,
          chests: [
            { name: 'Melee Chest', contents: 'melee', x: 8, y: 6, chance: 1, rarityWeights: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] },
            { name: 'Ranged Chest', contents: 'ranged', x: 92, y: 6, chance: 1, rarityWeights: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] },
          ],
        },
        // Side rooms: half size, one per side of Room 0, each with its own enemy party.
        // Numbered clockwise from the left: Room 1 west, 2 north, 3 east, 4 south.
        { name: 'West Room', side: 'west', size: 50, encounter: { allowance: 5, pool: ['rat', 'imp'] } },
        { name: 'North Room', side: 'north', size: 50, encounter: { allowance: 5, pool: ['rat', 'imp'] } },
        { name: 'East Room', side: 'east', size: 50, encounter: { allowance: 5, pool: ['rat', 'imp'] } },
        { name: 'South Room', side: 'south', size: 50, encounter: { allowance: 5, pool: ['rat', 'imp'] } },
        ],
      },
    },

    // Chests: size in ft; the opener opens one on touch (within touchPad) once enemy units are dead.
    // Items fly out in an arc and land nearby; friendly units grab them from grabRange and pull them in.
    loot: {
      chestWidth: 6,
      chestHeight: 4,
      touchPad: 0.5,
      dropMin: 4,          // items land this far from the chest's center...
      dropMax: 10,         // ...up to this far
      dropSpread: 70,      // degrees either side of the direction to the room's center
      dropTime: 0.4,       // seconds in the air
      dropHeight: 8,       // arc peak height (visual)
      dropStagger: 0.08,   // seconds between items leaving the chest
      bounceHeight: 0.8,   // landing hop height (visual)
      bounceTime: 0.15,    // landing hop duration
      grabRange: 3,        // a unit starts a grab this far from an item (from its body's edge)
      grabTime: 0.2,       // seconds the item takes to arc into the unit
      grabHeight: 1.5,     // grab arc peak height (visual)
      pickupTime: 0.2,     // seconds a unit stays stopped after the item arrives
    },

    // Item quality. Tier 0 = negative (one random prefix); tier 1 = no bonuses;
    // each bonus moves one tier up (max 9 bonuses). Bonuses have no stat effects yet.
    rarity: {
      tiers: [
        { name: 'Grey', color: '#8c8c8c' },
        { name: 'White', color: '#f2f2f2' },
        { name: 'Green', color: '#45c25a' },
        { name: 'Blue', color: '#3d8bfd' },
        { name: 'Yellow', color: '#f2dc3a' },
        { name: 'Orange', color: '#ff9634' },
        { name: 'Purple', color: '#a45cf0' },
        { name: 'Pink', color: '#ff6fbf' },
        { name: 'Crimson', color: '#c8102e' },
        { name: 'Cyan', color: '#2fe3ee' },
        { name: 'Gold', color: '#e6b422' },
      ],
      bonusName: 'Bonus',  // placeholder bonus names: 'Bonus 1', 'Bonus 2', ...
      negativePrefixes: ['Broken', 'Worn', 'Damaged', 'Rusty', 'Cracked', 'Chipped', 'Dull', 'Bent'],
      trailLength: 8,      // trail points kept while an item flies
      glow: 2.2,           // floor glow radius
    },

    // Auto spawn layout: centered rows, highest cost in the back line.
    formation: {
      backMargin: 4,   // gap between wall and back line
      colGap: 2,       // gap between units in a row
      rowGap: 3,       // gap between rows
      sideMargin: 4,   // gap from side walls
    },

    // Camera: at zoom 1, fitUnits world units fit the screen's shorter side.
    // Rooms that fit at the current zoom stay centered; larger ones follow the party.
    camera: {
      fitUnits: 100,
      glide: 4,          // higher = snappier follow
      minZoom: 0.5,
      maxZoom: 4,
      wheelStep: 0.0015, // zoom per wheel delta unit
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
      attackLife: 0.25,
    },

    log: {
      maxEntries: 300,
    },
  };

  // Scenarios (Settings → Scenario). Each carries its own location; the first is the default.
  CONFIG.scenarios = [
    { id: 'test-01-rooms', name: 'Test Scenario 01_rooms', location: CONFIG.defaults.location },
  ];

  root.CONFIG = CONFIG;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : module.exports);
