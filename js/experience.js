// Experience and familiarity. No DOM.
//
// Base Experience E (~1.0) multiplies attack, defense, damage and stance
// recovery, speeds up learning, and sharpens attack choices.
// Familiarity: per weapon archetype, armor material, enemy template and creature
// family, stored as xp. Multiplier m rises forever but ever more slowly; it
// counts as m ^ influence.
(function (root) {
  const CATS = ['weapon', 'material', 'enemy', 'family'];
  const emptyFam = () => ({ weapon: {}, material: {}, enemy: {}, family: {} });

  const Exp = {
    CATS, emptyFam,

    // Base Experience from template base + battle xp.
    base(baseExp, expXp, cfg) {
      const x = cfg.experience;
      return +(baseExp + x.expGrowth * Math.log(1 + (expXp || 0) / x.expScale)).toFixed(4);
    },

    // Familiarity multiplier for an xp amount.
    mult(xp, E, cfg) {
      const x = cfg.experience;
      return x.familiarityStart + x.familiarityGrowth * Math.log(1 + Math.max(0, xp || 0) * E / x.familiarityScale);
    },

    // m ^ influence (what actually multiplies stats).
    factor(m, cfg) { return Math.pow(Math.max(0.01, m), cfg.experience.influence); },

    xp(u, cat, key) { return ((u.famXp || {})[cat] || {})[key] || 0; },

    // Familiarity with the weapon an attack uses (ranged attacks use their own type).
    weaponM(u, cfg, atk) {
      const type = atk && atk.kind === 'ranged' ? atk.wtype : (u.disarmed ? 'unarmed' : u.weaponData.type);
      return Exp.mult(Exp.xp(u, 'weapon', type), u.E || 1, cfg);
    },

    enemyM(u, foe, cfg) {
      const xp = Exp.xp(u, 'enemy', foe.templateId) + cfg.experience.familyShare * Exp.xp(u, 'family', foe.family || '');
      return Exp.mult(xp, u.E || 1, cfg);
    },

    // Average familiarity with the materials covering a zone (1 if unarmored there).
    materialM(u, zone, cfg) {
      const mats = (u.armorData || []).filter((p) => (p.coverage || []).includes(zone)).map((p) => p.material);
      if (!mats.length) return 1;
      return mats.reduce((s, m) => s + Exp.mult(Exp.xp(u, 'material', m), u.E || 1, cfg), 0) / mats.length;
    },

    // Multipliers on attack value and defense value.
    attackFactor(u, target, cfg, atk) {
      if (!cfg.experience) return 1;
      return (u.E || 1) * Exp.factor(Exp.weaponM(u, cfg, atk), cfg) * Exp.factor(Exp.enemyM(u, target, cfg), cfg);
    },
    defenseFactor(target, attacker, zone, cfg) {
      if (!cfg.experience) return 1;
      return (target.E || 1) * Exp.factor(Exp.materialM(target, zone, cfg), cfg) * Exp.factor(Exp.enemyM(target, attacker, cfg), cfg);
    },

    // How well the unit reads this foe (E x enemy familiarity factor).
    insight(u, foe, cfg) { return (u.E || 1) * Exp.factor(Exp.enemyM(u, foe, cfg), cfg); },

    // Learning: add xp now (applies within the battle) and record it for saving.
    gain(u, cat, key, amount) {
      if (!key || !amount || !u.famXp) return;
      u.famXp[cat][key] = (u.famXp[cat][key] || 0) + amount;
      u.famGain[cat][key] = (u.famGain[cat][key] || 0) + amount;
    },

    // After a battle: write a hero unit's learning back to its party member.
    // Applies whether the hero won or was knocked out.
    applyProgress(member, u, cfg) {
      const g = cfg.experience.gain;
      const p = member.progress || (member.progress = { expXp: 0, familiarity: emptyFam() });
      for (const c of CATS) {
        p.familiarity[c] = p.familiarity[c] || {};
        for (const k of Object.keys(u.famGain[c] || {})) p.familiarity[c][k] = +u.famXp[c][k].toFixed(2);
      }
      p.expXp = +((p.expXp || 0) + g.battle + u.kills * g.battleKill).toFixed(2);
      return p;
    },

    engage(u, foe, amount) {
      Exp.gain(u, 'enemy', foe.templateId, amount);
      Exp.gain(u, 'family', foe.family, amount);
    },
  };

  root.Exp = Exp;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : module.exports);
