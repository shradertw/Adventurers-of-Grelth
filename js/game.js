// Simulation core. No DOM access, so it also runs under Node for testing.
(function (root) {
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  class Game {
    constructor(config, opts = {}) {
      this.config = config;
      this.rng = opts.rng || Math.random;
      this.listeners = [];
      this.nextUnitId = 1;

      this.state = {
        battle: 0,
        time: 0,          // seconds since battle start (sim time)
        phase: 'idle',    // idle | starting | fighting | ended
        result: '',       // '' | victory | defeat
        speed: 1,         // sim speed multiplier
        paused: false,
        endedAt: 0,       // sim time when battle ended
      };

      this.stats = opts.stats || Game.emptyStats();
      this.units = [];
      this.fx = [];
    }

    static emptyStats() {
      return {
        battles: 0,
        victories: 0,
        defeats: 0,
        enemiesKilled: 0,
        heroDeaths: 0,
        damageDealt: 0,
        damageTaken: 0,
        attacks: 0,
        misses: 0,
        simTime: 0,
      };
    }

    on(fn) { this.listeners.push(fn); }
    emit(type, data = {}) { for (const fn of this.listeners) fn(type, data, this); }

    // ---- battle lifecycle ------------------------------------------------
    reset() {
      const c = this.config;
      this.units = [];
      this.fx = [];
      this.state.battle += 1;
      this.state.time = 0;
      this.state.phase = 'starting';
      this.state.result = '';
      this.state.endedAt = 0;

      c.party.forEach((type, i) => this.spawn(type, c.spawns.hero[i % c.spawns.hero.length]));
      c.enemies.forEach((type, i) => this.spawn(type, c.spawns.enemy[i % c.spawns.enemy.length]));

      this.emit('battleStart', { battle: this.state.battle });
    }

    spawn(typeKey, point) {
      const def = this.config.unitTypes[typeKey];
      if (!def) { this.emit('error', { message: `Unknown unit type: ${typeKey}` }); return null; }
      const u = Object.assign(clone(def), {
        id: this.nextUnitId++,
        type: typeKey,
        hp: def.maxHp,
        x: point.x,
        y: point.y,
        alive: true,
        targetId: 0,
        action: 'idle',     // idle | moving | attacking | dead
        cooldownLeft: 0,
        kills: 0,
        damageDealt: 0,
        hitFlash: 0,        // fx timer
        lunge: 0,           // fx timer
        lungeDx: 0,
        lungeDy: 0,
      });
      this.units.push(u);
      this.emit('spawn', { unit: u });
      return u;
    }

    // Debug helpers
    spawnAt(typeKey) {
      const def = this.config.unitTypes[typeKey];
      if (!def) return null;
      const pts = this.config.spawns[def.team] || this.config.spawns.enemy;
      const n = this.units.filter((u) => u.team === def.team).length;
      const u = this.spawn(typeKey, pts[n % pts.length]);
      if (u && this.state.phase === 'ended') { this.state.phase = 'fighting'; this.state.result = ''; }
      return u;
    }

    killTeam(team) {
      for (const u of this.units) if (u.alive && u.team === team) this.applyDamage(null, u, u.hp);
    }

    living(team) { return this.units.filter((u) => u.alive && (!team || u.team === team)); }
    unitById(id) { return this.units.find((u) => u.id === id) || null; }

    // ---- simulation ------------------------------------------------------
    step(dt) {
      const s = this.state;
      if (s.phase === 'idle') return;
      s.time += dt;
      this.stats.simTime += dt;

      this.updateFx(dt);

      if (s.phase === 'starting') {
        if (s.time >= this.config.sim.startDelay) s.phase = 'fighting';
        else return;
      }
      if (s.phase !== 'fighting') return;

      for (const u of this.units) if (u.alive) this.think(u, dt);
      this.separate();
      this.checkEnd();
    }

    think(u, dt) {
      u.cooldownLeft = Math.max(0, u.cooldownLeft - dt);

      const foes = this.living(u.team === 'hero' ? 'enemy' : 'hero');
      if (!foes.length) { u.action = 'idle'; u.targetId = 0; return; }

      // Nearest living foe
      let target = foes[0], best = dist(u, target);
      for (const f of foes) { const d = dist(u, f); if (d < best) { best = d; target = f; } }
      u.targetId = target.id;

      const gap = best - u.radius - target.radius;
      if (gap > u.attackRange) {
        u.action = 'moving';
        const stepLen = Math.min(u.moveSpeed * dt, gap - u.attackRange + 0.01);
        u.x += ((target.x - u.x) / best) * stepLen;
        u.y += ((target.y - u.y) / best) * stepLen;
        this.clampToRoom(u);
        return;
      }

      u.action = 'attacking';
      if (u.cooldownLeft > 0) return;
      u.cooldownLeft = u.attackCooldown;
      this.stats.attacks += 1;

      u.lunge = this.config.fx.lungeTime;
      u.lungeDx = (target.x - u.x) / (best || 1);
      u.lungeDy = (target.y - u.y) / (best || 1);

      if (this.rng() < u.missChance) {
        this.stats.misses += 1;
        this.addText(target, 'miss', '#aaa');
        this.emit('miss', { attacker: u, target });
        return;
      }
      const dmg = Math.round(u.damageMin + this.rng() * (u.damageMax - u.damageMin));
      this.applyDamage(u, target, dmg);
    }

    applyDamage(attacker, target, dmg) {
      if (!target.alive) return;
      const dealt = Math.min(dmg, target.hp);
      target.hp -= dealt;
      target.hitFlash = this.config.fx.hitFlashTime;
      this.addText(target, String(dmg), '#fff');

      if (attacker) {
        attacker.damageDealt += dealt;
        if (attacker.team === 'hero') this.stats.damageDealt += dealt;
        else this.stats.damageTaken += dealt;
        this.emit('hit', { attacker, target, damage: dmg });
      }

      if (target.hp <= 0) {
        target.hp = 0;
        target.alive = false;
        target.action = 'dead';
        target.targetId = 0;
        if (attacker) attacker.kills += 1;
        if (target.team === 'enemy') this.stats.enemiesKilled += 1;
        else this.stats.heroDeaths += 1;
        this.emit('death', { unit: target, killer: attacker });
        if (this.state.phase === 'fighting' || this.state.phase === 'starting') this.checkEnd();
      }
    }

    checkEnd() {
      const s = this.state;
      if (s.phase === 'ended') return;
      const heroes = this.living('hero').length;
      const enemies = this.living('enemy').length;
      if (heroes && enemies) return;
      s.phase = 'ended';
      s.result = heroes ? 'victory' : 'defeat';
      s.endedAt = s.time;
      this.stats.battles += 1;
      if (heroes) this.stats.victories += 1; else this.stats.defeats += 1;
      this.emit('battleEnd', { result: s.result, battle: s.battle, time: s.time });
    }

    // Push overlapping living units apart.
    separate() {
      const alive = this.living();
      for (let i = 0; i < alive.length; i++) {
        for (let j = i + 1; j < alive.length; j++) {
          const a = alive[i], b = alive[j];
          const d = dist(a, b) || 0.001;
          const min = a.radius + b.radius;
          if (d < min) {
            const push = (min - d) / 2;
            const nx = (b.x - a.x) / d, ny = (b.y - a.y) / d;
            a.x -= nx * push; a.y -= ny * push;
            b.x += nx * push; b.y += ny * push;
            this.clampToRoom(a); this.clampToRoom(b);
          }
        }
      }
    }

    clampToRoom(u) {
      const r = this.config.room, lo = r.wallThickness + u.radius, hi = r.size - lo;
      u.x = Math.min(hi, Math.max(lo, u.x));
      u.y = Math.min(hi, Math.max(lo, u.y));
    }

    // ---- fx (visual only) -----------------------------------------------
    addText(unit, text, color) {
      this.fx.push({ text, color, x: unit.x, y: unit.y - unit.radius - 2, life: this.config.fx.damageTextLife, maxLife: this.config.fx.damageTextLife });
    }

    updateFx(dt) {
      for (const u of this.units) {
        u.hitFlash = Math.max(0, u.hitFlash - dt);
        u.lunge = Math.max(0, u.lunge - dt);
      }
      for (const f of this.fx) { f.life -= dt; f.y -= 8 * dt; }
      this.fx = this.fx.filter((f) => f.life > 0);
    }
  }

  root.Game = Game;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : module.exports);
