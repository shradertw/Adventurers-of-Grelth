// Target choice by focus. No DOM.
//
// focus: optimal | lifetime | healthiest | weakest | mostDangerous | leastDangerous | incapacitated
// focusMod: any | physical | ranged  (filters candidates first; all foes if none match)
//
// optimal        = highest (its DPS to us / our time to kill it): removes the most incoming
//                  damage per second of effort (Smith's rule; minimizes total damage taken)
// lifetime       = highest (its DPS to us x our time to kill it): most damage it would deal while alive
// healthiest     = most current HP          weakest = least current HP
// most/least dangerous = expected damage per second that foe deals to this unit
// incapacitated  = down first, then stunned; none -> optimal
// Strict: distance is only a tie-break. A target is kept unless another is
// better by more than `stickiness` (avoids flip-flopping between near-equal foes).
(function (root) {
  const req = (name, key) => (typeof window !== 'undefined' ? window.G[key] : require('./' + name)[key]);
  const Combat = () => req('combat.js', 'Combat');
  const Exp = () => req('experience.js', 'Exp');

  const FOCUS = ['optimal', 'lifetime', 'healthiest', 'weakest', 'mostDangerous', 'leastDangerous', 'incapacitated'];
  const FOCUS_LABELS = { optimal: 'Optimal', lifetime: 'Lifetime damage', healthiest: 'Healthiest', weakest: 'Weakest', mostDangerous: 'Most dangerous', leastDangerous: 'Least dangerous', incapacitated: 'Incapacitated' };
  const MODS = ['any', 'physical', 'ranged'];
  const MOD_LABELS = { any: 'Any', physical: 'Physical', ranged: 'Ranged' };

  const Targeting = {
    FOCUS, FOCUS_LABELS, MODS, MOD_LABELS,

    // Main melee attack (highest power weapon attack; fists when disarmed).
    primary(u) {
      const atks = (u.disarmed ? u.fistAttacks : u.attacks) || [];
      const w = atks.filter((a) => a.kind === 'weapon');
      return w.reduce((a, b) => (b.power > a.power ? b : a), w[0]);
    },

    // Expected damage per second attacker `a` deals to `b`: the better of its main
    // melee attack and its ranged attack (torso).
    dps(a, b, cfg) {
      const C = Combat(), AI = req('ai.js', 'AI');
      const atks = [Targeting.primary(a)];
      if (!a.disarmed) { const r = (a.attacks || []).find((x) => x.kind === 'ranged'); if (r) atks.push(r); }
      let best = 0;
      for (const atk of atks) {
        if (!atk) continue;
        const p = AI.hitChance(a, b, atk, 'torso', false, cfg);
        const raw = C.expectedRaw(a, atk, 'torso', cfg);
        const za = b.zoneArmor.torso;
        const per = atk.kind === 'ranged' ? atk.pellets : 1;
        let dmg = Math.max(cfg.combat.minDamage, (raw / per - za.drFlat) * (1 - za[atk.dtype])) * per;
        if (b.down) dmg *= cfg.combat.downedDamage;
        best = Math.max(best, (p * dmg) / Math.max(0.05, atk.cooldown));
      }
      return best;
    },

    ttk(u, f, cfg) { return f.hp / Math.max(0.01, Targeting.dps(u, f, cfg)); },

    // Lower score = better target.
    score(u, f, focus, cfg) {
      switch (focus) {
        case 'healthiest': return -f.hp;
        case 'weakest': return f.hp;
        case 'mostDangerous': return -Targeting.dps(f, u, cfg);
        case 'leastDangerous': return Targeting.dps(f, u, cfg);
        case 'lifetime': return -Targeting.dps(f, u, cfg) * Targeting.ttk(u, f, cfg);
        default: return -Targeting.dps(f, u, cfg) / Targeting.ttk(u, f, cfg); // optimal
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
      scored.sort((a, b) => a.s - b.s || a.g - b.g);
      const best = scored[0];
      if (current) {
        // Keep current unless the best is clearly (stickiness) better.
        const c = scored.find((o) => o.f === current);
        if (c && c.s <= best.s + Math.abs(best.s) * t.stickiness) return current;
      }
      return best.f;
    },
  };

  root.Targeting = Targeting;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : module.exports);
