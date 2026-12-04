// Combat formulas, body locations, attacks, and item handling. No DOM.
//
//   Attack (per attack)  = weapon AV + dexterity + attack.av
//   Defense              = dodgeEff + deflect (deflect only when armed, not downed, not from behind)
//   Hit chance           = Attack / (Attack + Defense * zone.hitDifficulty)
//   Raw damage           = (strength + weapon damageBase + dice) * attack.power * zone.damage
//   Damage taken         = max(minDamage, round((raw - zone drFlat) * (1 - (drPct + resist[dtype]))))
//   Range                = weapon reach * (size / baseSize) * attack.range
//   Attack speed         = (cooldownBase + cooldownWeight * weight / (str + dex * dexWeight)) * attack.speed
(function (root) {
  const SLOTS = ['head', 'torso', 'arms', 'hands', 'legs', 'feet', 'offhand'];
  const DTYPES = ['sharp', 'pierce', 'blunt'];
  const ZONES = ['head', 'torso', 'upperArm', 'forearm', 'hand', 'thigh', 'shin', 'foot'];
  const DEFAULT_COVERAGE = { head: ['head'], torso: ['torso'], arms: ['forearm', 'upperArm'], hands: ['hand'], legs: ['thigh', 'shin'], feet: ['foot'], offhand: ['torso', 'upperArm', 'forearm'] };

  const WEAPON_NUM = ['damageBase', 'diceCount', 'diceSides', 'attackValue', 'deflect', 'weight', 'reach', 'aoeRadius'];
  const WEAPON_STR = ['name', 'type'];
  // Ranged weapons (ranged: true) add these. Damage per projectile =
  // damageBase + dice + strength * strScale. pellets fan out over spread degrees.
  const RANGED_NUM = ['damageBase', 'diceCount', 'diceSides', 'strScale', 'attackValue', 'accuracy', 'rangeMin', 'rangeMax',
    'projectileSpeed', 'attackTime', 'pellets', 'spread', 'stance', 'weight'];
  const RANGED_STR = ['name', 'type', 'verb', 'dtype', 'projectile'];
  const RANGED_BASE = { name: 'Ranged', type: 'thrown', verb: 'throw', dtype: 'blunt', projectile: 'rock', damageBase: 1, diceCount: 1, diceSides: 2,
    strScale: 0, attackValue: 3, accuracy: 5, rangeMin: 20, rangeMax: 40, projectileSpeed: 60, attackTime: 1.5, pellets: 1, spread: 0, stance: 0.5, weight: 0 };
  // raiseDr / raiseTime: shields only (off-hand): Raise Shield adds raiseDr flat DR everywhere.
  // parryTime / parryCost / parryStance / parryKickStance: parrying off-hand items (bucklers).
  const ARMOR_NUM = ['drFlat', 'drPct', 'hindrance', 'raiseDr', 'raiseTime', 'parryTime', 'parryCost', 'parryStance', 'parryKickStance'];
  const ARMOR_STR = ['name', 'slot', 'material'];

  // Used when a unit has no weapon, a missing one, or is disarmed.
  const FISTS = { kind: 'weapon', name: 'Fists', type: 'unarmed', damageBase: 0, diceCount: 1, diceSides: 2, attackValue: 2, deflect: 0, weight: 0, reach: 1.5, aoeRadius: 0 };

  // 14 locations: head, torso, and left/right of each paired zone.
  const LOCATIONS = [];
  for (const z of ZONES) {
    if (z === 'head' || z === 'torso') LOCATIONS.push({ id: z, zone: z, side: '', label: z });
    else for (const side of ['left', 'right']) {
      LOCATIONS.push({ id: side + z[0].toUpperCase() + z.slice(1), zone: z, side, label: `${side} ${z.replace('Arm', ' arm')}` });
    }
  }

  const Combat = {
    SLOTS, DTYPES, ZONES, LOCATIONS, DEFAULT_COVERAGE, WEAPON_NUM, WEAPON_STR, RANGED_NUM, RANGED_STR, ARMOR_NUM, ARMOR_STR, FISTS,

    location(id) { return LOCATIONS.find((l) => l.id === id); },

    // Melee weapon (ranged items don't count; none = fists).
    weaponOf(def, items) {
      const w = items[def.weapon];
      return w && w.kind === 'weapon' && !w.ranged ? Object.assign({ deflect: 0 }, w) : FISTS;
    },

    // Ranged weapon or null.
    rangedOf(def, items) {
      const w = items[def.ranged];
      return w && w.kind === 'weapon' && w.ranged ? Object.assign({}, RANGED_BASE, w) : null;
    },

    // The ranged attack: one per weapon; range is the gap (edge to edge) to the target.
    // Effect tags an attack carries: its own tags, plus 'stun' for blunt weapon attacks.
    tagsFor(tags, dtype, item) {
      const out = new Set([...(tags || []), ...((item && item.tags) || [])]);
      if (dtype === 'blunt') out.add('stun');
      return [...out];
    },

    rangedAttack(r) {
      return {
        tags: Combat.tagsFor(null, r.dtype, r),
        name: r.verb === 'shoot' ? 'shoot' : 'throw', kind: 'ranged', dtype: r.dtype, power: 1, av: 0,
        stance: r.stance, min: r.rangeMin, max: r.rangeMax, cooldown: r.attackTime, zones: ZONES,
        wtype: r.type, speed: r.projectileSpeed, pellets: Math.max(1, Math.round(r.pellets)), spread: r.spread,
        projectile: r.projectile, strScale: r.strScale, weapon: r,
      };
    },

    // Ranged accuracy = weapon accuracy + finesse. Sets aim error and adds to attack value.
    accuracy(u, atk) { return (+atk.weapon.accuracy || 0) + (+u.finesse || 0); },
    // Max aim error in radians; shots land within ±error (triangular, centered on the aim).
    aimError(u, atk, cfg) {
      const c = cfg.combat, a = Math.max(0, Combat.accuracy(u, atk));
      return (c.aimError * c.aimRef / (c.aimRef + a)) * Math.PI / 180;
    },

    armorOf(def, items) {
      const out = [];
      const a = def.armor || {};
      for (const slot of SLOTS) {
        const it = items[a[slot]];
        if (it && it.kind === 'armor') {
          const p = Combat.sanitizeItem(Object.assign({}, it, { slot }));
          p.id = a[slot];
          out.push(p);
        }
      }
      return out;
    },

    // Per-zone armor: flat DR and percent DR per damage type.
    zoneArmor(armor, cfg) {
      const out = {};
      for (const z of ZONES) {
        const t = { drFlat: 0, sharp: 0, pierce: 0, blunt: 0, pieces: [] };
        for (const p of armor) {
          if (!(p.coverage || []).includes(z)) continue;
          t.drFlat += p.drFlat;
          for (const d of DTYPES) t[d] += p.drPct + ((p.resist || {})[d] || 0);
          t.pieces.push(p.name);
        }
        for (const d of DTYPES) t[d] = +Math.min(cfg.combat.maxDrPct, Math.max(cfg.combat.minDrPct, t[d])).toFixed(3);
        out[z] = t;
      }
      return out;
    },

    damageRange(str, w) {
      return [str + w.damageBase + w.diceCount, str + w.damageBase + w.diceCount * w.diceSides];
    },

    baseCooldown(def, w, cfg) {
      const c = cfg.combat;
      const div = Math.max(0.1, def.strength + def.dexterity * c.dexWeight);
      return Math.max(c.minCooldown, c.cooldownBase + (c.cooldownWeight * w.weight) / div);
    },

    // Attack list for a weapon on a unit: archetype attacks + shove + kick.
    attacksFor(def, w, cfg) {
      const sizeK = def.radius / cfg.combat.baseSize;
      const wRange = w.reach * sizeK;
      const arch = cfg.archetypes[w.type] || cfg.archetypes.unarmed;
      const base = Combat.baseCooldown(def, w, cfg);
      const list = Object.entries(arch).map(([name, a]) => ({
        name, kind: 'weapon', dtype: a.dtype, power: a.power, av: a.av, stance: a.stance, tags: Combat.tagsFor(a.tags, a.dtype, w),
        min: +(a.range[0] * wRange).toFixed(2), max: +(a.range[1] * wRange).toFixed(2),
        cooldown: +Math.max(cfg.combat.minCooldown, base * a.speed).toFixed(3),
        zones: ZONES,
      }));
      const b = cfg.bodyAttacks, bReach = b.bodyReach * sizeK, bodyCd = Combat.baseCooldown(def, FISTS, cfg);
      for (const name of ['shove', 'kick']) {
        const a = b[name];
        list.push({
          name, kind: name, dtype: a.dtype, power: 0, av: a.av, stance: a.stance, tags: [], // body attacks: no effects
          min: +(a.range[0] * bReach).toFixed(2), max: +(a.range[1] * bReach).toFixed(2),
          cooldown: +Math.max(cfg.combat.minCooldown, bodyCd * a.speed).toFixed(3),
          zones: a.zones,
        });
      }
      return list;
    },

    // All combat numbers derived from stats + gear (static for the battle).
    derive(def, items, cfg) {
      const w = Combat.weaponOf(def, items);
      const rw = Combat.rangedOf(def, items);
      const armor = Combat.armorOf(def, items);
      const hindrance = +armor.reduce((s, p) => s + (+p.hindrance || 0), 0).toFixed(3);
      const [damageMin, damageMax] = Combat.damageRange(def.strength, w);
      const attacks = Combat.attacksFor(def, w, cfg);
      if (rw) {
        // Min range: the weapon's own minimum, but never inside melee reach (fists if no weapon).
        const ra = Combat.rangedAttack(rw);
        const meleeMax = Math.max(0, ...attacks.filter((x) => x.kind === 'weapon').map((x) => x.max));
        ra.min = Math.max(ra.min, meleeMax);
        attacks.push(ra);
      }
      const za = Combat.zoneArmor(armor, cfg);
      const main = attacks.find((a) => a.kind === 'weapon') || attacks[0];
      return {
        weaponData: Object.assign({ id: def.weapon || '' }, w),
        armorData: armor,
        attacks,
        rangedData: rw ? Object.assign({ id: def.ranged }, rw) : null,
        ranged: !!rw,
        zoneArmor: za,
        attack: w.attackValue + def.dexterity,
        deflect: w.deflect || 0,
        hindrance,
        dodgeEff: Math.max(0, +(def.dodge - hindrance).toFixed(3)),
        // Torso values shown as the headline armor numbers.
        drFlat: za.torso.drFlat,
        drPct: za.torso.sharp,
        attackRange: main.max,
        attackCooldown: main.cooldown,
        aoeRadius: w.aoeRadius,
        damageMin,
        damageMax,
        maxStance: cfg.meters.stanceBase + def.strength * cfg.meters.stanceStr,
        maxGrip: cfg.meters.gripBase + def.strength * cfg.meters.gripStr,
        stanceRegen: (def.endurance || 0) * cfg.meters.stancePerEnd,
      };
    },

    // ---- per-hit math ------------------------------------------------------
    attackValue(u, atk, cfg) {
      if (atk.kind === 'ranged') return atk.weapon.attackValue + u.dexterity + atk.av + Combat.accuracy(u, atk) * (cfg ? cfg.combat.accuracyHit : 0);
      const w = u.disarmed ? FISTS : u.weaponData;
      return w.attackValue + u.dexterity + atk.av;
    },

    defenseValue(target, behind, cfg) {
      let d = target.dodgeEff;
      if (!target.disarmed && !target.down && !behind) d += target.deflect;
      if (target.down || target.stunned > 0) d *= cfg.combat.downedDefense;
      return d;
    },

    hitChance(attack, defense) {
      return attack + defense <= 0 ? 1 : attack / (attack + defense);
    },

    // Raw damage before armor (weapon attacks + kick); shove deals none.
    rollRaw(u, atk, zone, cfg, rng) {
      if (atk.kind === 'shove') return 0;
      if (atk.kind === 'kick') {
        const k = cfg.bodyAttacks.kick;
        return Math.max(1, Math.round((u.strength * k.damageStr + 1 + Math.floor(rng() * k.diceSides)) * cfg.body.zones[zone].damage));
      }
      if (atk.kind === 'ranged') { // one projectile
        const r = atk.weapon;
        let d = r.damageBase + u.strength * r.strScale;
        for (let i = 0; i < r.diceCount; i++) d += 1 + Math.floor(rng() * r.diceSides);
        return Math.max(1, Math.round(d * cfg.body.zones[zone].damage * (u.damageMult || 1) * (u.E || 1)));
      }
      const w = u.disarmed ? FISTS : u.weaponData;
      let d = u.strength + w.damageBase;
      for (let i = 0; i < w.diceCount; i++) d += 1 + Math.floor(rng() * w.diceSides);
      return Math.max(1, Math.round(d * atk.power * cfg.body.zones[zone].damage * (u.damageMult || 1) * (u.E || 1)));
    },

    // Average raw damage, used by the AI.
    expectedRaw(u, atk, zone, cfg) {
      if (atk.kind === 'shove') return 0;
      if (atk.kind === 'kick') {
        const k = cfg.bodyAttacks.kick;
        return (u.strength * k.damageStr + (k.diceSides + 1) / 2) * cfg.body.zones[zone].damage;
      }
      if (atk.kind === 'ranged') { // all projectiles
        const r = atk.weapon;
        return (r.damageBase + u.strength * r.strScale + r.diceCount * (r.diceSides + 1) / 2) * atk.pellets * cfg.body.zones[zone].damage * (u.damageMult || 1) * (u.E || 1);
      }
      const w = u.disarmed ? FISTS : u.weaponData;
      return (u.strength + w.damageBase + w.diceCount * (w.diceSides + 1) / 2) * atk.power * cfg.body.zones[zone].damage * (u.damageMult || 1) * (u.E || 1);
    },

    reduce(raw, target, zone, dtype, cfg) {
      if (raw <= 0) return 0;
      const za = target.zoneArmor[zone];
      return Math.max(cfg.combat.minDamage, Math.round((raw - za.drFlat - Combat.raisedDr(target)) * (1 - za[dtype])));
    },

    // Extra flat DR from a raised shield (all zones), 0 otherwise.
    raisedDr(target) {
      if (!(target.shieldUp > 0)) return 0;
      const sh = (target.armorData || []).find((p) => p.slot === 'offhand');
      return sh ? +sh.raiseDr || 0 : 0;
    },
    shieldOf(u) {
      const sh = (u.armorData || []).find((p) => p.slot === 'offhand');
      return sh && sh.raiseDr > 0 ? sh : null;
    },
    parryOf(u) {
      const sh = (u.armorData || []).find((p) => p.slot === 'offhand');
      return sh && sh.parryTime > 0 ? sh : null;
    },

    // ---- items: sanitize / import / export --------------------------------
    sanitizeItem(o) {
      const kind = o.kind === 'armor' ? 'armor' : 'weapon';
      const base = kind === 'weapon' ? FISTS : { name: 'Armor', slot: 'torso', material: 'cloth', drFlat: 0, drPct: 0, hindrance: 0, raiseDr: 0, raiseTime: 0, parryTime: 0, parryCost: 0, parryStance: 0, parryKickStance: 0 };
      const num = kind === 'weapon' ? WEAPON_NUM : ARMOR_NUM;
      const str = kind === 'weapon' ? WEAPON_STR : ARMOR_STR;
      const t = { kind };
      if (kind === 'weapon' && o.ranged) {
        t.ranged = true;
        for (const k of RANGED_STR) t[k] = typeof o[k] === 'string' ? o[k] : RANGED_BASE[k];
        for (const k of RANGED_NUM) { const v = Number(o[k]); t[k] = Number.isFinite(v) ? v : RANGED_BASE[k]; }
        if (!DTYPES.includes(t.dtype)) t.dtype = 'pierce';
        return t;
      }
      for (const k of str) t[k] = typeof o[k] === 'string' ? o[k] : base[k];
      for (const k of num) { const v = Number(o[k]); t[k] = Number.isFinite(v) ? v : base[k]; }
      if (kind === 'armor') {
        if (!SLOTS.includes(t.slot)) t.slot = 'torso';
        t.coverage = Array.isArray(o.coverage) ? o.coverage.filter((z) => ZONES.includes(z)) : DEFAULT_COVERAGE[t.slot].slice();
        t.resist = {};
        for (const d of DTYPES) { const v = Number((o.resist || {})[d]); t.resist[d] = Number.isFinite(v) ? v : 0; }
      }
      return t;
    },

    exportItemJSON(item, id) {
      return JSON.stringify(Object.assign({ format: 'grelth-item', version: 2, id }, Combat.sanitizeItem(item)), null, 2);
    },
  };

  root.Combat = Combat;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : module.exports);
