// Combat formulas and item handling. No DOM; runs under Node too.
//
//   Attack         = weapon attackValue + dexterity
//   Effective dodge = max(0, dodge - total armor hindrance)
//   Hit chance     = attack / (attack + effective dodge)
//   Damage roll    = strength + weapon damageBase + diceCount d diceSides
//   Damage taken   = max(minDamage, round((roll - drFlat) * (1 - drPct)))
//   Range          = weapon reach * (unit radius / combat.baseSize)
//   Attack speed   = cooldownBase + cooldownWeight * weight / (strength + dexterity * dexWeight)
(function (root) {
  const SLOTS = ['head', 'torso', 'hands', 'legs', 'feet'];

  const WEAPON_NUM = ['damageBase', 'diceCount', 'diceSides', 'attackValue', 'weight', 'reach', 'aoeRadius'];
  const WEAPON_STR = ['name', 'type'];
  const ARMOR_NUM = ['drFlat', 'drPct', 'hindrance'];
  const ARMOR_STR = ['name', 'slot', 'material'];

  // Used when a unit has no weapon (or a missing one).
  const FISTS = { kind: 'weapon', name: 'Fists', type: 'unarmed', damageBase: 0, diceCount: 1, diceSides: 2, attackValue: 2, weight: 0, reach: 1.5, aoeRadius: 0 };

  const Combat = {
    SLOTS, WEAPON_NUM, WEAPON_STR, ARMOR_NUM, ARMOR_STR, FISTS,

    weaponOf(def, items) {
      const w = items[def.weapon];
      return w && w.kind === 'weapon' ? w : FISTS;
    },

    armorOf(def, items) {
      const out = [];
      const a = def.armor || {};
      for (const slot of SLOTS) {
        const it = items[a[slot]];
        if (it && it.kind === 'armor') out.push(Object.assign({ id: a[slot] }, it, { slot }));
      }
      return out;
    },

    damageRange(str, w) {
      return [str + w.damageBase + w.diceCount, str + w.damageBase + w.diceCount * w.diceSides];
    },

    // All combat numbers derived from stats + gear.
    derive(def, items, cfg) {
      const c = cfg.combat;
      const w = Combat.weaponOf(def, items);
      const armor = Combat.armorOf(def, items);
      const sum = (k) => armor.reduce((s, p) => s + (+p[k] || 0), 0);
      const hindrance = +sum('hindrance').toFixed(3);
      const [damageMin, damageMax] = Combat.damageRange(def.strength, w);
      const div = Math.max(0.1, def.strength + def.dexterity * c.dexWeight);
      return {
        weaponData: Object.assign({ id: def.weapon || '' }, w),
        armorData: armor,
        attack: w.attackValue + def.dexterity,
        hindrance,
        dodgeEff: Math.max(0, +(def.dodge - hindrance).toFixed(3)),
        drFlat: sum('drFlat'),
        drPct: Math.min(c.maxDrPct, +sum('drPct').toFixed(3)),
        attackRange: +(w.reach * (def.radius / c.baseSize)).toFixed(2),
        attackCooldown: +Math.max(c.minCooldown, c.cooldownBase + (c.cooldownWeight * w.weight) / div).toFixed(3),
        aoeRadius: w.aoeRadius,
        damageMin,
        damageMax,
      };
    },

    hitChance(attack, dodge) {
      return attack + dodge <= 0 ? 1 : attack / (attack + dodge);
    },

    rollDamage(u, rng) {
      const w = u.weaponData;
      let d = u.strength + w.damageBase;
      for (let i = 0; i < w.diceCount; i++) d += 1 + Math.floor(rng() * w.diceSides);
      return d;
    },

    reduce(raw, target, cfg) {
      return Math.max(cfg.combat.minDamage, Math.round((raw - target.drFlat) * (1 - target.drPct)));
    },

    // ---- items: sanitize / import / export --------------------------------
    sanitizeItem(o) {
      const kind = o.kind === 'armor' ? 'armor' : 'weapon';
      const base = kind === 'weapon' ? FISTS : { name: 'Armor', slot: 'torso', material: 'cloth', drFlat: 0, drPct: 0, hindrance: 0 };
      const num = kind === 'weapon' ? WEAPON_NUM : ARMOR_NUM;
      const str = kind === 'weapon' ? WEAPON_STR : ARMOR_STR;
      const t = { kind };
      for (const k of str) t[k] = typeof o[k] === 'string' ? o[k] : base[k];
      for (const k of num) { const v = Number(o[k]); t[k] = Number.isFinite(v) ? v : base[k]; }
      if (kind === 'armor' && !SLOTS.includes(t.slot)) t.slot = 'torso';
      return t;
    },

    exportItemJSON(item, id) {
      return JSON.stringify(Object.assign({ format: 'grelth-item', version: 1, id }, Combat.sanitizeItem(item)), null, 2);
    },
  };

  root.Combat = Combat;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : module.exports);
