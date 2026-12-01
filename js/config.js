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
    // cost: power cost. aoeRadius > 0 makes hits splash around the impact point.
    // sprite: path to an image file; leave empty to draw the shape instead.
    unitTemplates: {
      adventurer: {
        name: 'Adventurer', team: 'hero', cost: 3,
        maxHp: 100, damageMin: 9, damageMax: 15, missChance: 0.15,
        attackRange: 6, attackCooldown: 1.0, moveSpeed: 18, aoeRadius: 0,
        radius: 4, shape: 'circle', color: '#4fa3ff', sprite: '',
      },
      imp: {
        name: 'Imp', team: 'enemy', cost: 1,
        maxHp: 36, damageMin: 2, damageMax: 5, missChance: 0.15,
        attackRange: 3, attackCooldown: 0.7, moveSpeed: 26, aoeRadius: 0,
        radius: 2.5, shape: 'square', color: '#c86be0', sprite: '',
      },
      grunt: {
        name: 'Grunt', team: 'enemy', cost: 3,
        maxHp: 100, damageMin: 8, damageMax: 15, missChance: 0.15,
        attackRange: 5, attackCooldown: 1.0, moveSpeed: 14, aoeRadius: 0,
        radius: 4, shape: 'square', color: '#e05555', sprite: '',
      },
      ogre: {
        name: 'Ogre', team: 'enemy', cost: 4,
        maxHp: 138, damageMin: 12, damageMax: 19, missChance: 0.2,
        attackRange: 8, attackCooldown: 1.8, moveSpeed: 8, aoeRadius: 6,
        radius: 6, shape: 'square', color: '#7a9a3a', sprite: '',
      },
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
