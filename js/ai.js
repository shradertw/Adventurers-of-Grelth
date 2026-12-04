// Attack choice. Every usable (attack, zone) pair is scored as
//   hit chance * value * tendency[zone group] * tendency[attack]
// where value = expected damage + weighted effects (grip, stance, stun, slow,
// weaken), boosted when the target is close to being disarmed or knocked down.
// The pick is a softmax over scores, so choices are mostly sensible but not perfect.
// No DOM.
(function (root) {
  const Combat = () => (typeof window !== 'undefined' ? window.G.Combat : require('./combat.js').Combat);
  const Exp = () => (typeof window !== 'undefined' ? window.G.Exp : require('./experience.js').Exp);

  const AI = {
    // Is the attacker behind the defender?
    isBehind(attacker, target, cfg) {
      const toAttacker = Math.atan2(attacker.y - target.y, attacker.x - target.x);
      let d = Math.abs(toAttacker - target.facing) % (Math.PI * 2);
      if (d > Math.PI) d = Math.PI * 2 - d;
      return d > (cfg.body.behindAngle * Math.PI) / 180;
    },

    // Side for paired zones: weapon side for arms/hands (bigger effect), random for legs.
    pickSide(zone, cfg, rng) {
      const z = cfg.body.zones[zone];
      if (!z.paired) return '';
      if (z.group === 'arms' || z.group === 'hands') return cfg.body.weaponSide;
      return rng() < 0.5 ? 'left' : 'right';
    },

    // Expected outcome of one (attack, zone) against target.
    evaluate(u, target, atk, zone, side, cfg) {
      const C = Combat(), z = cfg.body.zones[zone], m = cfg.meters, V = cfg.ai.value;
      const behind = AI.isBehind(u, target, cfg);
      const p = AI.hitChance(u, target, atk, zone, behind, cfg);

      let raw = C.expectedRaw(u, atk, zone, cfg);
      if (zone === 'torso' && behind) raw *= z.critBehind;
      // Armor applies per projectile (blunderbuss pellets each lose flat DR).
      const per = atk.kind === 'ranged' ? atk.pellets : 1;
      let dmg = raw > 0 ? Math.max(cfg.combat.minDamage, (raw / per - target.zoneArmor[zone].drFlat - C.raisedDr(target)) * (1 - target.zoneArmor[zone][atk.dtype])) * per : 0;
      if (target.down) dmg *= cfg.combat.downedDamage;

      const offK = side && side !== cfg.body.weaponSide ? cfg.body.offHand : 1;
      const stanceDmg = AI.stanceDamage(u, atk, zone, raw, cfg, target);
      const gripLoss = AI.gripLoss(raw, zone, offK, cfg);
      const E = cfg.effects, tags = atk.tags || [];
      // Build-up toward effects, valued as a fraction of the effect.
      const stun = tags.includes('stun') && z.stunBuild ? z.stunBuild * Math.max(E.stun.min, E.stun.perDamage * dmg) : 0;

      let value = V.damage * dmg;
      if (!target.disarmed && gripLoss) {
        const room = Math.max(1, target.grip - m.disarmAt);
        value += V.grip * gripLoss * (1 + 2 * Math.min(1, gripLoss / room));
      }
      if (stanceDmg && !target.down) { // no stance damage while down
        value += V.stance * stanceDmg * (1 + 2 * (1 - target.stance / target.maxStance));
        if (stanceDmg >= target.stance) value += V.stance * target.maxStance * 0.5; // break stance
      }
      if (stun) value += V.stun * stun;
      if (z.slowBuild && target.slowMult > E.slow.floor) value += V.slow * (z.slowBuild / E.meterMax) * E.slow.perStack;
      if (tags.includes('bleed') && dmg > 0) value += V.bleed * (E.bleed.buildup / E.meterMax) * E.bleed.damage;
      if (z.weaken) value += V.weaken * z.weaken * offK * (target.damageMult > cfg.body.minDamageMult ? 1 : 0);
      return { p, value, dmg, behind };
    },

    // Stance damage scales with hit force and attacker/defender size.
    // Chance one attack (or one projectile) lands. Ranged: slower flight = easier to dodge.
    hitChance(u, target, atk, zone, behind, cfg, flight) {
      const C = Combat(), z = cfg.body.zones[zone];
      let def = C.defenseValue(target, behind, cfg) * Exp().defenseFactor(target, u, zone, cfg) * z.hitDifficulty;
      if (atk.kind === 'ranged') {
        const t = flight !== undefined ? flight : Math.hypot(target.x - u.x, target.y - u.y) / Math.max(1, atk.speed);
        def *= 1 + cfg.combat.projectileDodge * t;
      }
      let p = C.hitChance(C.attackValue(u, atk, cfg) * Exp().attackFactor(u, target, cfg, atk), def);
      // Planning only (no flight given): chance the shot stays on line with the target.
      if (atk.kind === 'ranged' && flight === undefined) p *= AI.onLine(u, target, atk, cfg);
      return p;
    },

    // P(|aim error| < angle the target covers), triangular error within ±E.
    onLine(u, target, atk, cfg) {
      const E = Combat().aimError(u, atk, cfg);
      if (E <= 0) return 1;
      const d = Math.max(0.1, Math.hypot(target.x - u.x, target.y - u.y));
      const half = Math.atan((target.radius + cfg.combat.projectileHitPad) / d);
      return half >= E ? 1 : 1 - (1 - half / E) ** 2;
    },

    stanceDamage(u, atk, zone, raw, cfg, target) {
      const z = cfg.body.zones[zone], m = cfg.meters;
      const size = target ? (u.radius / target.radius) ** m.stanceSizePow : 1;
      let s;
      if (atk.kind === 'shove') {
        const b = cfg.bodyAttacks.shove;
        s = (b.stanceBase + u.strength * b.stanceStr) * atk.stance * size;
      } else {
        s = raw * m.stanceDamage * atk.stance * z.stance * size;
      }
      return s;
    },

    // Grip loss scales with hit force (raw damage before the zone multiplier).
    gripLoss(raw, zone, offK, cfg) {
      const z = cfg.body.zones[zone];
      if (!z.grip || raw <= 0) return 0;
      return z.grip * offK * (raw / z.damage / cfg.meters.gripRef);
    },

    // Pick an (attack, zone) from available attacks. Returns { atk, zone, side, ...eval }.
    choose(u, target, available, game) {
      const cfg = game.config, rng = game.rng;
      const t = u.tendencies || {};
      const opts = [];
      // Experience x familiarity with this foe: sharper choices, better reads.
      const insight = cfg.experience ? Exp().insight(u, target, cfg) : 1;
      const noise = cfg.experience ? cfg.experience.misjudge * Math.max(0, 1.5 - insight) : 0;
      for (const atk of available) {
        for (const zone of atk.zones) {
          const side = AI.pickSide(zone, cfg, rng);
          const e = AI.evaluate(u, target, atk, zone, side, cfg);
          let value = e.value * (1 + noise * (rng() * 2 - 1));
          if (atk.kind === 'shove' && u.wantsSpace) value += cfg.ai.value.space; // make room for a min-range attack
          const group = cfg.body.zones[zone].group;
          const score = e.p * value * (t[group] || 1) * (t[atk.name] || 1);
          if (score > 0) opts.push(Object.assign({ atk, zone, side, score }, e));
        }
      }
      if (!opts.length) return null;
      const max = Math.max(...opts.map((o) => o.score));
      const T = Math.max(0.01, (u.temperature || cfg.ai.temperature) / insight);
      let sum = 0;
      for (const o of opts) { o.w = Math.exp((o.score / max - 1) / T); sum += o.w; }
      let r = rng() * sum;
      for (const o of opts) { r -= o.w; if (r <= 0) return o; }
      return opts[opts.length - 1];
    },
  };

  root.AI = AI;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : module.exports);
