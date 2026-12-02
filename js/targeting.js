// Target choice by focus. No DOM.
//
// focus: optimal | healthiest | weakest | mostDangerous | leastDangerous | incapacitated
// focusMod: any | physical | ranged  (filters candidates first; all foes if none match)
//
// optimal        = least time to kill; among foes within optimalTie of that, the most dangerous
// healthiest     = most current HP          weakest = least current HP
// most/least dangerous = expected damage per second that foe deals to this unit
// incapacitated  = down first, then stunned; none -> optimal
// Strict: distance is only a tie-break. A target is kept unless another is
// better by more than `stickiness` (avoids flip-flopping between near-equal foes).
(function (root) {
  const req = (name, key) => (typeof window !== 'undefined' ? window.G[key] : require('./' + name)[key]);
  const Combat = () => req('combat.js', 'Combat');
  const Exp = () => req('experience.js', 'Exp');

  const FOCUS = ['optimal', 'healthiest', 'weakest', 'mostDangerous', 'leastDangerous', 'incapacitated'];
  const FOCUS_LABELS = { optimal: 'Optimal', healthiest: 'Healthiest', weakest: 'Weakest', mostDangerous: 'Most dangerous', leastDangerous: 'Least dangerous', incapacitated: 'Incapacitated' };
  const MODS = ['any', 'physical', 'ranged'];
  const MOD_LABELS = { any: 'Any', physical: 'Physical', ranged: 'Ranged' };

  const Targeting = {
    FOCUS, FOCUS_LABELS, MODS, MOD_LABELS,

    // Main attack (highest power weapon attack; fists when disarmed).
    primary(u) {
      const atks = (u.disarmed ? u.fistAttacks : u.attacks) || [];
      const w = atks.filter((a) => a.kind === 'weapon');
      return w.reduce((a, b) => (b.power > a.power ? b : a), w[0]);
    },

    // Expected damage per second attacker `a` deals to `b` with its main attack (torso).
    dps(a, b, cfg) {
      const C = Combat(), X = Exp(), atk = Targeting.primary(a);
      if (!atk) return 0;
      const z = cfg.body.zones.torso;
      const p = C.hitChance(C.attackValue(a, atk) * X.attackFactor(a, b, cfg),
        C.defenseValue(b, false, cfg) * X.defenseFactor(b, a, 'torso', cfg) * z.hitDifficulty);
      const raw = C.expectedRaw(a, atk, 'torso', cfg);
      const za = b.zoneArmor.torso;
      let dmg = Math.max(cfg.combat.minDamage, (raw - za.drFlat) * (1 - za[atk.dtype]));
      if (b.down) dmg *= cfg.combat.downedDamage;
      return (p * dmg) / Math.max(0.05, atk.cooldown);
    },

    ttk(u, f, cfg) { return f.hp / Math.max(0.01, Targeting.dps(u, f, cfg)); },

    // Lower score = better target.
    score(u, f, focus, cfg) {
      switch (focus) {
        case 'healthiest': return -f.hp;
        case 'weakest': return f.hp;
        case 'mostDangerous': return -Targeting.dps(f, u, cfg);
        case 'leastDangerous': return Targeting.dps(f, u, cfg);
        default: return Targeting.ttk(u, f, cfg);
      }
    },

    pick(u, foes, game) {
      const cfg = game.config, t = cfg.targeting;
      let cands = foes;
      // Recently stuck trying to reach a foe: try others for a while.
      if (u.avoidTime > 0 && cands.length > 1) {
        const rest = cands.filter((f) => f.id !== u.avoidId);
        if (rest.length) cands = rest;
      }
      // Modifier filter
      const mod = u.focusMod || 'any';
      if (mod !== 'any') {
        const m = cands.filter((f) => (mod === 'ranged' ? !!f.ranged : !f.ranged));
        if (m.length) cands = m;
      }
      const gap = (f) => Math.max(0, Math.hypot(f.x - u.x, f.y - u.y) - u.radius - f.radius);
      const current = cands.find((f) => f.id === u.targetId);

      let focus = u.focus || 'optimal';
      if (focus === 'incapacitated') {
        const inc = cands.filter((f) => f.down > 0 || f.stunned > 0);
        if (inc.length) {
          const rank = (f) => (f.down > 0 ? 0 : 1);
          inc.sort((a, b) => rank(a) - rank(b) || gap(a) - gap(b));
          if (current && inc.includes(current) && rank(current) === rank(inc[0])) return current;
          return inc[0];
        }
        focus = 'optimal';
      }

      const scored = cands.map((f) => ({ f, s: Targeting.score(u, f, focus, cfg), g: gap(f) }));
      let best;
      if (focus === 'optimal') {
        // Least time to kill; near-ties go to the most dangerous.
        const min = Math.min(...scored.map((o) => o.s));
        const pool = scored.filter((o) => o.s <= min * (1 + t.optimalTie));
        for (const o of pool) o.d = Targeting.dps(o.f, u, cfg);
        pool.sort((a, b) => b.d - a.d || a.g - b.g);
        best = pool[0];
        if (current) {
          const c = scored.find((o) => o.f === current);
          if (c && c.s <= min * (1 + t.stickiness)) return current;
        }
        return best.f;
      }
      scored.sort((a, b) => a.s - b.s || a.g - b.g);
      best = scored[0];
      if (current) {
        const c = scored.find((o) => o.f === current);
        // Keep current unless the best is clearly better.
        const margin = Math.max(Math.abs(best.s), 1) * t.stickiness;
        if (c && c.s <= best.s + margin) return current;
      }
      return best.f;
    },
  };

  root.Targeting = Targeting;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : module.exports);
