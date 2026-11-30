// All tunable values live here. The Debug tab walks this object automatically,
// so any value added here becomes visible/editable there.
(function (root) {
  const CONFIG = {
    room: {
      size: 100,            // world units; the room is size x size
      wallThickness: 2,
    },

    spawns: {
      // Positions in world units (0..room.size). y grows downward.
      hero: [{ x: 50, y: 88 }],
      enemy: [{ x: 50, y: 12 }, { x: 30, y: 12 }, { x: 70, y: 12 }],
    },

    // Which units spawn each battle (keys into unitTypes).
    party: ['adventurer'],
    enemies: ['grunt'],

    // Unit definitions. Edits apply on the next spawn.
    // sprite: path to an image file; leave empty to draw the shape instead.
    unitTypes: {
      adventurer: {
        name: 'Adventurer',
        team: 'hero',
        maxHp: 100,
        damageMin: 9,
        damageMax: 15,
        missChance: 0.15,
        attackRange: 6,
        attackCooldown: 1.0,
        moveSpeed: 18,
        radius: 4,
        shape: 'circle',
        color: '#4fa3ff',
        sprite: '',
      },
      grunt: {
        name: 'Grunt',
        team: 'enemy',
        maxHp: 100,
        damageMin: 8,
        damageMax: 15,
        missChance: 0.15,
        attackRange: 5,
        attackCooldown: 1.0,
        moveSpeed: 14,
        radius: 4,
        shape: 'square',
        color: '#e05555',
        sprite: '',
      },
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
    },

    log: {
      maxEntries: 300,
    },
  };

  root.CONFIG = CONFIG;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : module.exports);
