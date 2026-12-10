// Simulation core. No DOM access, so it also runs under Node for testing.
(function (root) {
  const req = (name, key) => (typeof window !== 'undefined' ? window.G[key] : require('./' + name)[key]);
  const Combat = () => req('combat.js', 'Combat');
  const AI = () => req('ai.js', 'AI');
  const Exp = () => req('experience.js', 'Exp');
  const Targeting = () => req('targeting.js', 'Targeting');
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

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
        looting: false,   // enemy units dead, chests still closed
        speed: 1,         // sim speed multiplier
        paused: false,
        endedAt: 0,       // sim time when battle ended
      };

      this.stats = opts.stats || Game.emptyStats();
      this.units = [];
      this.fx = [];        // floating text
      this.impacts = [];   // AoE impact rings
      this.attackFx = [];  // slash / strike / thrust / shove / kick visuals
      this.projectiles = [];
      this.roomDefs = [];  // location rooms: the first is the hub, others sit on its sides
      this.rooms = [];     // { name, cleared, hasParty, entryDoor }
      this.rects = [];     // room rectangles in world feet, by room index
      this.doors = [];     // { id, a, b, open, at: { [room]: {x, y} }, gap: {x, y, w, h} }
      this.exit = null;    // { door, from, to, through } while the party heads to a door
      this.chests = [];    // { id, room, name, contents, x, y, w, h, open, openedBy }
      this.floor = [];     // dropped items: { id, itemId, ranged, sx, sy, x, y, tx, ty, t, dur, z, spin, landed, grabBy, gx, gy, gt }
      this.itemLib = null; // item library for chest contents (defaults to config.itemTemplates)
      this.nextItemId = 1;
    }

    static emptyStats() {
      return {
        battles: 0,
        victories: 0,
        defeats: 0,
        unitsKilled: 0,
        playerUnitDeaths: 0,
        damageDealt: 0,
        damageTaken: 0,
        attacks: 0,
        misses: 0,
        knockdowns: 0,
        disarms: 0,
        stuns: 0,
        crits: 0,
        simTime: 0,
      };
    }

    on(fn) { this.listeners.push(fn); }
    emit(type, data = {}) { for (const fn of this.listeners) fn(type, data, this); }

    // ---- battle lifecycle ------------------------------------------------
    // spawns: [{ def, x, y, memberUid }]. newBattle=false re-places the same
    // battle (used by Edit Mode) without counting a new battle.
    reset(spawns, newBattle = true, rooms) {
      this.units = [];
      this.fx = [];
      this.impacts = [];
      this.attackFx = [];
      this.projectiles = [];
      if (newBattle) this.state.battle += 1;
      this.state.time = 0;
      this.state.result = '';
      this.state.endedAt = 0;
      this.state.looting = false;
      this.state.lootingSent = false;
      this.state.remaining = 0;
      this.floor = [];

      if (rooms) this.roomDefs = rooms.slice();
      this.rooms = (this.roomDefs.length ? this.roomDefs : [{ name: 'Room' }])
        .map((r) => ({ name: r.name || 'Room', cleared: false, hasParty: false, entryDoor: '' }));
      this.buildLayout();
      this.exit = null;
      // Quality deck: one of each tier, shuffled, when the room spreads quality.
      this.qualityDeck = [];
      if (this.roomDefs[0] && this.roomDefs[0].qualitySpread) {
        const d = this.config.rarity.tiers.map((_, i) => i);
        for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
        this.qualityDeck = d;
      }
      if (newBattle || !this.chestsRolled) this.rollChests();
      else for (const c of this.chests) { c.open = false; c.openedBy = ''; c.openerId = 0; }

      // Side-room spawns are placed in a grid around their room's center.
      const byRoom = {};
      for (const s of spawns) if (s.room) (byRoom[s.room] = byRoom[s.room] || []).push(s);
      for (const [ri, list] of Object.entries(byRoom)) this.placeIn(+ri, list);
      for (const s of spawns) {
        const u = this.spawn(s.def, s.x, s.y, s.memberUid, s.room || 0);
        if (u.team === 'enemy' && this.rooms[u.room]) this.rooms[u.room].hasParty = true;
      }
      this.state.remaining = this.remaining();

      const friendlyUnits = this.units.some((u) => u.team === 'friendly');
      const enemyUnits = this.units.some((u) => u.team === 'enemy');
      if (!friendlyUnits || !enemyUnits) {
        this.state.phase = 'idle';
        this.emit('empty', { friendlyUnits, enemyUnits });
        return;
      }
      this.state.phase = 'starting';
      if (newBattle) this.emit('battleStart', { battle: this.state.battle });
    }

    spawn(def, x, y, memberUid = '', room = 0) {
      const m = this.config.meters;
      const fists = Combat().attacksFor(def, Combat().FISTS, this.config);
      const u = Object.assign({}, def, {
        id: this.nextUnitId++,
        memberUid,
        room: this.rects[room] ? room : 0,
        transit: null,      // { x, y, to, leg } while walking through a door
        hp: def.maxHp,
        x, y,
        spawnX: x,
        spawnY: y,
        facing: def.team === 'friendly' ? -Math.PI / 2 : Math.PI / 2,
        alive: true,
        targetId: 0,
        action: 'idle',     // idle | moving | backing | attacking | down | stunned | dead
        lastAttack: '',
        cooldownLeft: 0,
        fistAttacks: fists,
        // meters
        stance: def.maxStance,
        maxStamina: m.staminaMax,
        stamina: m.staminaMax,
        lastSpend: -99,     // time stamina was last spent
        shieldUp: 0,        // seconds left on a raised shield
        parrying: 0,        // seconds left on a parry
        grip: def.maxGrip,
        // build-up meters (hidden) and active effects
        build: { slow: 0, bleed: 0, stun: 0 },
        buildAt: { slow: -99, bleed: -99, stun: -99 },
        slowStacks: [],     // seconds left per Slow stack
        bleed: { stacks: 0, left: 0, byId: 0, acc: 0 },
        concussed: [],      // seconds left per Concussed stack
        baseAgility: def.agility, baseFinesse: def.finesse, baseIntelligence: def.intelligence,
        down: 0,            // 1 while stance is broken (down until stance is full)
        stunned: 0,         // seconds left stunned
        disarmed: 0,        // seconds left disarmed
        slowMult: 1,        // move speed x (Agility / base Agility), from Slow stacks
        damageMult: 1,      // from arm hits, rest of battle
        lastStanceHit: -99,
        lastGripHit: -99,
        vx: 0, vy: 0,       // knockback
        wantsSpace: false,
        stuckTime: 0, lastGap: Infinity, avoidId: 0, avoidTime: 0,
        grabId: 0,          // floor item this unit is pulling in
        chestId: '',        // chest this unit is walking to
        pickupTime: 0,      // seconds left paused after a pickup
        kills: 0,
        damageDealt: 0,
        hitFlash: 0,        // fx timer
        lunge: 0,           // fx timer
        lungeDx: 0,
        lungeDy: 0,
      });
      this.clampToRoom(u);
      this.units.push(u);
      this.emit('spawn', { unit: u });
      return u;
    }

    // Room rectangles and doors. Room 0 is the hub; a room with side west/east/north/south
    // sits against that side of the hub, centered, with a door in the shared wall.
    buildLayout() {
      const R = this.config.room, S = R.size, w = R.wallThickness, dw = R.doorWidth;
      this.rects = [{ x: 0, y: 0, w: S, h: S }];
      this.doors = [];
      this.roomDefs.forEach((d, ri) => {
        if (!ri) return;
        const n = +d.size || S / 2, mid = S / 2, side = d.side;
        let rect = null, door = null;
        const pad = w + 8;    // door points sit this far inside each room (reachable by radius <= 6)
        if (side === 'west') { rect = { x: -n, y: mid - n / 2, w: n, h: n }; door = { hub: { x: pad, y: mid }, room: { x: -pad, y: mid }, gap: { x: -w, y: mid - dw / 2, w: 2 * w, h: dw } }; }
        else if (side === 'east') { rect = { x: S, y: mid - n / 2, w: n, h: n }; door = { hub: { x: S - pad, y: mid }, room: { x: S + pad, y: mid }, gap: { x: S - w, y: mid - dw / 2, w: 2 * w, h: dw } }; }
        else if (side === 'north') { rect = { x: mid - n / 2, y: -n, w: n, h: n }; door = { hub: { x: mid, y: pad }, room: { x: mid, y: -pad }, gap: { x: mid - dw / 2, y: -w, w: dw, h: 2 * w } }; }
        else if (side === 'south') { rect = { x: mid - n / 2, y: S, w: n, h: n }; door = { hub: { x: mid, y: S - pad }, room: { x: mid, y: S + pad }, gap: { x: mid - dw / 2, y: S - w, w: dw, h: 2 * w } }; }
        this.rects[ri] = rect;
        if (door) this.doors.push({ id: 'd' + ri, a: 0, b: ri, open: false, at: { 0: door.hub, [ri]: door.room }, gap: door.gap });
      });
      const xs = this.rects.filter(Boolean);
      this.bounds = {
        x0: Math.min(...xs.map((r) => r.x)), y0: Math.min(...xs.map((r) => r.y)),
        x1: Math.max(...xs.map((r) => r.x + r.w)), y1: Math.max(...xs.map((r) => r.y + r.h)),
      };
    }

    rectOf(room) {
      const S = this.config.room.size;
      return this.rects[room] || this.rects[0] || { x: 0, y: 0, w: S, h: S };
    }

    // Grid of spawn points around a room's center.
    placeIn(room, list) {
      const r = this.rectOf(room), cols = Math.ceil(Math.sqrt(list.length)), gapX = 7, gapY = 7;
      const rows = Math.ceil(list.length / cols);
      list.forEach((s, i) => {
        const cx = i % cols, cy = Math.floor(i / cols);
        s.x = r.x + r.w / 2 + (cx - (cols - 1) / 2) * gapX;
        s.y = r.y + r.h / 2 + (cy - (rows - 1) / 2) * gapY;
      });
    }

    // Hidden count: enemy parties still standing plus closed chests. 0 = victory.
    remaining() {
      let n = this.chests.filter((c) => !c.open).length;
      this.rooms.forEach((r, ri) => { if (r.hasParty && this.units.some((u) => u.alive && u.team === 'enemy' && u.room === ri)) n += 1; });
      return n;
    }

    // Rooms with a living player unit in them.
    partyRooms() {
      const set = new Set();
      for (const u of this.units) if (u.alive && u.team === 'friendly') set.add(u.room);
      return set;
    }

    // Each chest spawns with its own chance.
    rollChests() {
      const L = this.config.loot;
      this.chestsRolled = true;
      this.chests = [];
      this.roomDefs.forEach((r, ri) => (r.chests || []).forEach((c, ci) => {
        const chance = c.chance == null ? 1 : +c.chance;
        if (!(this.rng() < chance)) return;
        this.chests.push({
          id: `${ri}-${ci}`, room: ri, name: c.name || 'Chest', contents: c.contents || '',
          x: +c.x || 0, y: +c.y || 0, w: L.chestWidth, h: L.chestHeight, open: false, openedBy: '', openerId: 0,
          rarityWeights: Array.isArray(c.rarityWeights) ? c.rarityWeights.slice() : null,
        });
      }));
    }

    // Quality roll: tier index by weight (no weights = White). Tier 0 gets a negative prefix.
    rollQuality(weights) {
      const R = this.config.rarity, n = R.tiers.length;
      let tier = 1;
      if (this.qualityDeck && this.qualityDeck.length) tier = this.qualityDeck.pop();
      else if (weights && weights.length) {
        const w = R.tiers.map((_, i) => Math.max(0, +weights[i] || 0));
        const sum = w.reduce((a, b) => a + b, 0);
        if (sum > 0) {
          let r = this.rng() * sum;
          for (tier = 0; tier < n - 1; tier++) { r -= w[tier]; if (r < 0) break; }
        }
      }
      const prefix = tier === 0 ? R.negativePrefixes[Math.floor(this.rng() * R.negativePrefixes.length)] : '';
      const bonuses = tier === 0 ? -1 : tier - 1;
      const names = Array.from({ length: Math.max(0, bonuses) }, (_, i) => `${R.bonusName} ${i + 1}`);
      return { tier, prefix, bonuses, names };
    }

    // Loot inventory key: stacks by item, tier and prefix. Plain item ids (old saves) = White.
    static lootKey(itemId, tier, prefix) { return `${itemId}|${tier}|${prefix || ''}`; }
    static parseLootKey(key) {
      const [itemId, tier, prefix] = String(key).split('|');
      return { itemId, tier: tier == null ? 1 : +tier || 0, prefix: prefix || '' };
    }

    // Item ids a chest holds: every melee or ranged weapon (natural weapons excluded).
    static chestItems(chest, items) {
      const natural = ['bite', 'claws', 'unarmed'];
      return Object.keys(items).filter((id) => {
        const it = items[id];
        if (!it || it.kind !== 'weapon') return false;
        if (chest.contents === 'ranged') return !!it.ranged;
        if (chest.contents === 'melee') return !it.ranged && !natural.includes(it.type);
        return false;
      });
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

      for (const u of this.units) if (u.alive) this.updateMeters(u, dt);
      for (const u of this.units) if (u.alive) this.think(u, dt);
      this.spread(dt);
      this.updateProjectiles(dt);
      this.updateFloor(dt);
      // Observed velocity (for leading shots).
      for (const u of this.units) {
        if (u.px !== undefined && dt > 0) { u.velX = (u.x - u.px) / dt; u.velY = (u.y - u.py) / dt; }
        u.px = u.x; u.py = u.y;
      }
      this.checkEnd();
    }

    updateMeters(u, dt) {
      const m = this.config.meters, t = this.state.time;
      this.updateEffects(u, dt);
      if (u.shieldUp > 0) u.shieldUp = Math.max(0, u.shieldUp - dt);
      if (u.parrying > 0) u.parrying = Math.max(0, u.parrying - dt);
      // Stamina regen, after a short pause following the last spend.
      if (u.stamina < u.maxStamina && t - u.lastSpend >= m.staminaDelay) u.stamina = Math.min(u.maxStamina, u.stamina + m.staminaRegen * dt);
      // knockback
      if (u.vx || u.vy) {
        u.x += u.vx * dt; u.y += u.vy * dt;
        const k = Math.exp(-m.pushDecay * dt);
        u.vx *= k; u.vy *= k;
        if (Math.hypot(u.vx, u.vy) < 0.2) u.vx = u.vy = 0;
        this.clampToRoom(u);
      }
      const regen = (u.stanceRegen || 0) * (u.E || 1) * dt;
      if (u.down > 0) {
        u.stance = Math.min(u.maxStance, u.stance + regen);
        if (u.stance >= u.maxStance) { u.down = 0; this.emit('getUp', { unit: u }); }
      } else if (t - u.lastStanceHit > m.stanceRegenDelay) {
        u.stance = Math.min(u.maxStance, u.stance + regen);
      }
      if (u.stunned > 0) u.stunned = Math.max(0, u.stunned - dt);
      if (u.disarmed > 0) {
        u.disarmed -= dt;
        if (u.disarmed <= 0) { u.disarmed = 0; u.grip = u.maxGrip * m.gripRecover; u.lastGripHit = t; this.emit('regrip', { unit: u }); }
      } else if (t - u.lastGripHit > m.gripRegenDelay) {
        u.grip = Math.min(u.maxGrip, u.grip + m.gripRegen * dt);
      }
      u.cooldownLeft = Math.max(0, u.cooldownLeft - dt);
    }

    think(u, dt) {
      if (u.down > 0) { u.action = 'down'; return; }
      if (u.stunned > 0) { u.action = 'stunned'; return; }

      if (u.transit) { this.passDoor(u, dt); return; }
      // Enemy units wait until a player unit enters their room.
      if (u.team === 'enemy' && (!this.partyRooms().has(u.room) || this.regrouping(u.room))) { u.targetId = 0; u.action = 'idle'; return; }
      if (u.team === 'friendly' && this.regrouping(u.room)) { u.targetId = 0; this.toExit(u, dt); return; }
      const foes = this.living(u.team === 'friendly' ? 'enemy' : 'friendly').filter((f) => f.room === u.room && !f.transit);
      if (!foes.length) {
        u.targetId = 0;
        if (u.team === 'friendly' && this.state.looting) this.loot(u, dt);
        else u.action = 'idle';
        return;
      }

      const attacks = u.disarmed ? u.fistAttacks : u.attacks;
      const weaponAtks = attacks.filter((a) => a.kind === 'weapon');
      const primary = weaponAtks.reduce((a, b) => (b.power > a.power ? b : a), weaponAtks[0]);
      const ai = this.config.ai;

      // Target by focus (js/targeting.js).
      if (u.avoidTime > 0) u.avoidTime = Math.max(0, u.avoidTime - dt);
      const gapTo = (f) => Math.max(0, dist(u, f) - u.radius - f.radius);
      const target = Targeting().pick(u, foes, this);
      if (target.id !== u.targetId) { u.stuckTime = 0; u.lastGap = Infinity; }
      u.targetId = target.id;
      const best = dist(u, target) || 0.001;

      // Turn toward target
      const want = Math.atan2(target.y - u.y, target.x - u.x);
      const diff = wrap(want - u.facing);
      const turn = this.config.combat.turnRate * dt;
      u.facing = wrap(u.facing + Math.max(-turn, Math.min(turn, diff)));

      // Overlapping units count as touching (gap 0), never negative.
      const gap = gapTo(target);
      const speed = u.moveSpeed * u.slowMult * dt;
      const dx = (target.x - u.x) / best, dy = (target.y - u.y) / best;

      // Movement: with a ranged weapon and the foe beyond its minimum range, close to
      // its max range and hold (shoot). Otherwise hold the main melee attack's band.
      const rAtk = u.disarmed ? null : attacks.find((a) => a.kind === 'ranged');
      // Hold at range only if shooting out-damages the main melee attack; otherwise
      // advance (still firing whenever the ranged attack is ready and in reach).
      // Ranged-or-melee choice is held for modeHold seconds so it doesn't flip every tick.
      if (u.modeHold > 0) u.modeHold -= dt;
      if (!(u.modeHold > 0) || u.modeTarget !== target.id) {
        u.modeRanged = !!rAtk && this.rangedBetter(u, target, rAtk, primary);
        u.modeHold = ai.modeHold; u.modeTarget = target.id;
      }
      const wantRanged = !!rAtk && u.modeRanged;
      const shooting = wantRanged && gap >= rAtk.min;
      const band = shooting ? rAtk : primary;
      u.wantsSpace = !shooting && primary.min > 0 && gap < primary.min;
      // Too close to shoot but outside melee reach, and ranged is better: back off to
      // the ranged minimum. If that fails (cornered), fight in melee for a while.
      if (u.kiteBlock > 0) u.kiteBlock -= dt;
      // Hysteresis: start backing below the minimum, keep backing until kiteMargin past it.
      if (!wantRanged || gap <= (primary ? primary.max : 0) || u.kiteBlock > 0 || gap >= rAtk.min + ai.kiteMargin) u.kiting = false;
      else if (gap < rAtk.min) u.kiting = true;
      // Close to the stop distance: the farther of stopFraction x max range and max range
      // minus stopMargin. Attacks start as soon as the foe is within max range.
      const stopGap = Math.max(band.max * ai.stopFraction, band.max - ai.stopMargin);
      if (u.kiting) {
        u.action = 'backing';
        u.stuckTime = 0;
        const want = Math.min(speed, rAtk.min + ai.kiteMargin - gap + 0.01), x0 = u.x, y0 = u.y;
        u.x -= dx * want;
        u.y -= dy * want;
        this.clampToRoom(u);
        const moved = Math.hypot(u.x - x0, u.y - y0);
        u.kiteStuck = moved < want * 0.5 ? (u.kiteStuck || 0) + dt : 0;
        if (u.kiteStuck > ai.kiteStuckTime) { u.kiteBlock = ai.kiteBlockTime; u.kiteStuck = 0; u.kiting = false; }
        // Still shoot while backing whenever the foe is past the minimum.
      } else if (gap > stopGap) {
        u.action = gap > band.max ? 'moving' : (shooting ? 'shooting' : 'attacking');
        const stepLen = Math.min(speed, gap - stopGap + 0.01);
        u.x += dx * stepLen;
        u.y += dy * stepLen;
        this.clampToRoom(u);
        // Not getting closer? Try another foe for a while.
        if (gap > u.lastGap - speed * ai.stuckProgress) u.stuckTime = (u.stuckTime || 0) + dt;
        else u.stuckTime = 0;
        u.lastGap = gap;
        if (u.stuckTime > ai.stuckTime && foes.length > 1) {
          u.avoidId = target.id; u.avoidTime = ai.avoidTime; u.stuckTime = 0;
        }
      } else if (u.wantsSpace) {
        u.action = 'backing';
        u.stuckTime = 0;
        const stepLen = Math.min(speed * ai.backoffSpeed, primary.min - gap);
        u.x -= dx * stepLen;
        u.y -= dy * stepLen;
        this.clampToRoom(u);
      } else if (shooting) {
        u.action = 'shooting';
        u.stuckTime = 0;
      } else {
        u.action = 'attacking';
        u.stuckTime = 0;
      }

      this.maybeRaiseShield(u, foes);
      this.maybeParry(u, foes);
      if (u.cooldownLeft > 0) return;
      // Range check after this step's movement.
      const gapNow = gapTo(target);
      const available = attacks.filter((a) => gapNow >= a.min && gapNow <= a.max);
      if (!available.length) return;
      // Every attack costs stamina; without enough, wait for it to recover.
      if (u.stamina < this.config.meters.attackStamina) { u.action = 'winded'; return; }
      const choice = AI().choose(u, target, available, this);
      if (choice) this.perform(u, target, choice);
    }

    standing(u) { return u.alive && !(u.down > 0) && !(u.stunned > 0); }

    // Parry: when a foe targeting this unit is about to hit it in melee, pay parryCost
    // for parryTime s; the next melee hit is caught (see perform).
    maybeParry(u, foes) {
      const cfg = this.config, C = Combat(), bk = C.parryOf(u);
      if (!bk || u.parrying > 0 || !this.standing(u) || u.disarmed > 0 || u.stamina < bk.parryCost) return;
      for (const f of foes) {
        if (f.targetId !== u.id || !this.standing(f) || f.cooldownLeft > cfg.ai.shieldTell) continue;
        const gap = Math.max(0, dist(u, f) - u.radius - f.radius);
        const atks = ((f.disarmed ? f.fistAttacks : f.attacks) || []).filter((a) => a.kind !== 'ranged');
        if (!atks.some((a) => gap >= a.min && gap <= a.max)) continue;
        u.parrying = bk.parryTime;
        u.stamina = Math.max(0, u.stamina - bk.parryCost);
        u.lastSpend = this.state.time;
        this.emit('parryReady', { unit: u });
        return;
      }
    }

    // Stance damage (none while down); true if it knocks the unit down.
    stanceHit(target, amount) {
      if (!(amount > 0) || target.down) return false;
      target.stance = Math.max(0, target.stance - amount);
      target.lastStanceHit = this.state.time;
      if (target.stance > 0) return false;
      target.down = 1;
      this.stats.knockdowns += 1;
      return true;
    }

    // A caught melee hit: no effect on the parrier; the attacker takes parryStance stance damage.
    parry(u, target) {
      const cfg = this.config, bk = Combat().parryOf(target);
      target.parrying = 0;
      const stance = bk ? bk.parryStance : 0;
      const down = this.stanceHit(u, stance);
      this.addText(target, 'parry', '#e8d27a');
      this.emit('parry', { unit: target, by: u, stance, down });
    }

    // Raise Shield: when a foe targeting this unit is about to attack it (in range,
    // ready within shieldTell s), spend stamina for +raiseDr flat DR for raiseTime s or one hit.
    maybeRaiseShield(u, foes) {
      const cfg = this.config, C = Combat(), sh = C.shieldOf(u);
      if (!sh || u.shieldUp > 0 || !this.standing(u) || u.stamina < cfg.meters.shieldStamina) return;
      for (const f of foes) {
        if (f.targetId !== u.id || !this.standing(f) || f.cooldownLeft > cfg.ai.shieldTell) continue;
        const gap = Math.max(0, dist(u, f) - u.radius - f.radius);
        const atks = (f.disarmed ? f.fistAttacks : f.attacks) || [];
        if (!atks.some((a) => gap >= a.min && gap <= a.max)) continue;
        u.shieldUp = sh.raiseTime;
        u.stamina = Math.max(0, u.stamina - cfg.meters.shieldStamina);
        u.lastSpend = this.state.time;
        this.emit('raiseShield', { unit: u });
        return;
      }
    }

    // Chest claims: a claim lasts while its unit can act and still walks to that chest.
    validateClaims() {
      for (const c of this.chests) {
        if (!c.openerId) continue;
        const o = this.unitById(c.openerId);
        if (c.open || !o || !this.standing(o) || o.chestId !== c.id) c.openerId = 0;
      }
    }

    // Friendly units with nothing to do and an empty floor pick chests: closest unit-chest
    // pairs claim unclaimed chests first; the rest head for their nearest claimed chest.
    pickChests() {
      const rooms = this.partyRooms();
      const closed = this.chests.filter((c) => !c.open && rooms.has(c.room));
      if (!closed.length) return;
      const free = this.living('friendly').filter((u) => this.standing(u) && !u.chestId && !u.grabId && !(u.pickupTime > 0));
      const open = closed.filter((c) => !c.openerId);
      while (free.length && open.length) {
        let bu = -1, bc = -1, bd = Infinity;
        free.forEach((u, a) => open.forEach((c, b) => { const d = Game.boxDist(u, c); if (d < bd) { bd = d; bu = a; bc = b; } }));
        const u = free.splice(bu, 1)[0], c = open.splice(bc, 1)[0];
        c.openerId = u.id;
        u.chestId = c.id;
        this.emit('opener', { unit: u, chest: c });
      }
      for (const u of free) {
        let best = null, bd = Infinity;
        for (const c of closed) { const d = Game.boxDist(u, c); if (d < bd) { bd = d; best = c; } }
        if (best) u.chestId = best.id;
      }
    }

    // After the fight. A unit walking to a closed chest ignores loot on the way and
    // opens it on touch (claimer or not). Otherwise it clears the floor by nearest
    // landed item (first grab wins), then picks the next chest.
    loot(u, dt) {
      if (u.grabId) { u.action = 'grabbing'; return; }
      if (u.pickupTime > 0) { u.pickupTime = Math.max(0, u.pickupTime - dt); u.action = 'picking up'; return; }
      const L = this.config.loot;
      this.validateClaims();
      let chest = u.chestId ? this.chests.find((c) => c.id === u.chestId) : null;
      if (chest && chest.open) { u.chestId = ''; chest = null; }
      if (chest) {
        const cd = Game.boxDist(u, chest);
        if (cd <= u.radius + L.touchPad) { this.openChest(u, chest); return; }
        u.action = 'opening';
        this.walk(u, chest.x, chest.y, cd - u.radius, dt);
        return;
      }
      if (this.floor.some((f) => !f.grabBy)) {
        let item = null, bd = Infinity;
        for (const f of this.floor) {
          if (!f.landed || f.grabBy) continue;
          const d = dist(u, f);
          if (d < bd) { bd = d; item = f; }
        }
        if (!item) { u.action = 'idle'; return; } // items still in the air
        if (bd - u.radius <= L.grabRange) { this.grab(u, item); return; }
        u.action = 'looting';
        this.walk(u, item.x, item.y, bd - u.radius - L.grabRange, dt);
        return;
      }
      this.pickChests();
      if (u.chestId) return this.loot(u, dt);
      this.toExit(u, dt);
    }

    // Room done (enemy party down, chests open, floor clear): every player unit heads for the
    // same door. A random closed door; with none left, the door the party came in through.
    // The first unit to touch it opens it; once all living units are gathered, they walk through.
    toExit(u, dt) {
      const R = this.config.room;
      // Through the door while others are still crossing.
      if (this.exit && this.exit.through && u.room === this.exit.to) {
        const ex = this.exit, door = this.doors.find((d) => d.id === ex.door);
        if ((this.roomDefs[ex.to] || {}).regroup) {
          // Regroup rooms (e.g. a boss room): line up just inside the door and wait for everyone.
          if (!ex.arrive) ex.arrive = this.doorSlots(door, ex.to, this.living('friendly')).slots;
          const p = ex.arrive[u.id] || door.at[ex.to], d = Math.hypot(p.x - u.x, p.y - u.y);
          if (d > 0.3) { u.action = 'moving'; this.walk(u, p.x, p.y, d, dt); } else u.action = 'waiting';
          this.finishExit();
          return;
        }
        // Otherwise keep walking into the room.
        const ax = this.doorAxes(door, ex.to), far = 1000;
        u.action = 'moving';
        this.walk(u, u.x + ax.nx * far, u.y + ax.ny * far, far, dt);
        return;
      }
      if (!this.remaining() || this.chests.some((c) => !c.open && c.room === u.room) || this.floor.length) { u.action = 'idle'; return; }
      if (this.living('enemy').some((e) => e.room === u.room)) { u.action = 'idle'; return; }
      if (!this.exit) {
        const from = u.room;
        const closed = this.doors.filter((d) => !d.open && (d.a === from || d.b === from));
        let door = closed.length ? closed[Math.floor(this.rng() * closed.length)] : null;
        if (!door && this.rooms[from] && this.rooms[from].entryDoor) door = this.doors.find((d) => d.id === this.rooms[from].entryDoor) || null;
        if (!door) { u.action = 'idle'; return; }
        this.exit = { door: door.id, from, to: door.a === from ? door.b : door.a, through: false };
        this.emit('exitDoor', { door, from, to: this.exit.to });
      }
      const ex = this.exit, door = this.doors.find((d) => d.id === ex.door);
      if (u.room !== ex.from) { u.action = 'idle'; return; }
      if (!ex.slots) Object.assign(ex, this.doorSlots(door, ex.from, this.living('friendly')));
      const dp = door.at[ex.from];
      const p = ex.slots[u.id] || dp, d = Math.hypot(p.x - u.x, p.y - u.y);
      if (!door.open && Math.hypot(dp.x - u.x, dp.y - u.y) <= u.radius + R.doorTouch) {
        door.open = true;
        this.emit('doorOpen', { unit: u, door });
      }
      if (d > 0.3) { u.action = 'moving'; this.walk(u, p.x, p.y, d, dt); } else u.action = 'waiting';
      const party = this.living('friendly');
      if (door.open && party.every((f) => f.room === ex.from && !f.transit && ex.slots[f.id] && Math.hypot(ex.slots[f.id].x - f.x, ex.slots[f.id].y - f.y) <= R.gatherRadius)) {
        ex.through = true;
        const n = this.doorAxes(door, ex.from), half = R.doorWidth / 2;
        // Everyone goes at once, each on a slight sideways lane through the gap.
        for (const f of party) {
          const s0 = ex.slots[f.id], side = (s0.x - dp.x) * n.tx + (s0.y - dp.y) * n.ty;
          const lim = Math.max(0, half - f.radius);
          f.transit = { to: ex.to, leg: 0, lane: Math.max(-lim, Math.min(lim, side * 0.3)) };
        }
      }
    }

    // Door axes: n points from the door into room `room`; t runs along the wall.
    doorAxes(door, room) {
      const other = door.a === room ? door.b : door.a;
      const p = door.at[room], q = door.at[other];
      const L = Math.hypot(p.x - q.x, p.y - q.y) || 1;
      const nx = (p.x - q.x) / L, ny = (p.y - q.y) / L;
      return { nx, ny, tx: -ny, ty: nx };
    }

    // Spots by a door inside `room`: rows of up to 3 facing the door, nearest units in front.
    // A row of n units spaces them gatherRowWidth / n apart, centered on the door.
    doorSlots(door, room, units) {
      const R = this.config.room, rr = this.rectOf(room), p = door.at[room], ax = this.doorAxes(door, room);
      const order = units.slice().sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
      const slots = {}, grid = {};
      order.forEach((u, k) => {
        const row = Math.floor(k / 3), inRow = Math.min(3, order.length - row * 3), c = k % 3;
        const side = (c - (inRow - 1) / 2) * (R.gatherRowWidth / inRow), fwd = row * R.gatherSpacing;
        const x = p.x + ax.nx * fwd + ax.tx * side, y = p.y + ax.ny * fwd + ax.ty * side;
        const m = R.wallThickness + u.radius;
        slots[u.id] = { x: Math.min(rr.x + rr.w - m, Math.max(rr.x + m, x)), y: Math.min(rr.y + rr.h - m, Math.max(rr.y + m, y)) };
        grid[u.id] = { row, col: c };
      });
      return { slots, grid };
    }

    // Allies drift apart when their bodies overlap, out of combat only. No collision.
    // A unit in combat (has a living target) ignores the rule: it isn't pushed, and an ally
    // out of combat steps away from it. A unit looting, opening, waiting or stunned holds its spot.
    spread(dt) {
      const A = this.config.ai, busy = ['stunned', 'down', 'opening', 'picking up', 'grabbing', 'waiting'];
      const inCombat = (u) => !!(u.targetId && this.units.some((x) => x.id === u.targetId && x.alive));
      const move = (u, mx, my) => { u.x += mx; u.y += my; this.clampToRoom(u); };
      const list = this.units.filter((u) => u.alive && !u.transit);
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i], b = list[j];
          if (a.team !== b.team || a.room !== b.room) continue;
          let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
          const want = (a.radius + b.radius) * A.spreadGap;
          if (d >= want) continue;
          if (d < 0.01) { const ang = ((a.id * 7 + b.id * 13) % 360) * Math.PI / 180; dx = Math.cos(ang); dy = Math.sin(ang); d = 1; }
          const ux = dx / d, uy = dy / d;
          const aFight = inCombat(a), bFight = inCombat(b);
          if (aFight && bFight) continue;
          const aHold = aFight || busy.includes(a.action), bHold = bFight || busy.includes(b.action);
          if (aHold && bHold) continue;
          const stepLen = Math.min(A.spreadSpeed * dt, want - Math.hypot(b.x - a.x, b.y - a.y));
          const sa = aHold ? 0 : bHold ? 1 : 0.5, sb = 1 - sa;
          if (sa) move(a, -ux * stepLen * sa, -uy * stepLen * sa);
          if (sb) move(b, ux * stepLen * sb, uy * stepLen * sb);
        }
      }
    }

    // Walking through a door: to the near side of the gap, then straight across.
    passDoor(u, dt) {
      const ex = this.exit, door = ex && this.doors.find((d) => d.id === ex.door);
      if (!door) { u.transit = null; return; }
      const tr = u.transit, ax = this.doorAxes(door, ex.from), lane = tr.lane || 0;
      // Legs: 0 = lane start (near side), 1 = lane end (far side).
      const base = tr.leg === 0 ? door.at[ex.from] : door.at[ex.to];
      const p = { x: base.x + ax.tx * lane, y: base.y + ax.ty * lane };
      const d = Math.hypot(p.x - u.x, p.y - u.y);
      u.action = 'moving';
      if (d > 0.3) { this.walk(u, p.x, p.y, d, dt); return; }
      if (tr.leg === 0) { tr.leg = 1; return; }
      u.room = ex.to;
      u.transit = null;
      u.action = 'idle';
      this.finishExit();
    }

    // The party is through once every living unit is in the new room
    // (and, for a regroup room, lined up by the door).
    finishExit() {
      const ex = this.exit; if (!ex) return;
      const party = this.living('friendly'), def = this.roomDefs[ex.to] || {};
      const lined = !def.regroup || (ex.arrive && party.every((f) => ex.arrive[f.id] && Math.hypot(ex.arrive[f.id].x - f.x, ex.arrive[f.id].y - f.y) <= this.config.room.gatherRadius));
      if (!party.every((f) => f.room === ex.to && !f.transit) || !lined) return;
      const r = this.rooms[ex.to];
      if (r && !r.entryDoor) r.entryDoor = ex.door;
      this.exit = null;
      this.emit('enterRoom', { room: ex.to, name: r ? r.name : '' });
    }

    // True while the party lines up inside a regroup room (enemies there wait too).
    regrouping(room) {
      const ex = this.exit;
      return !!(ex && ex.through && ex.to === room && (this.roomDefs[room] || {}).regroup);
    }

    // A chest just opened: helpers walking to someone else's closed chest switch to
    // its loot only if some of it lands closer. A unit that claimed its chest keeps going.
    divertToLoot(opened, drops) {
      for (const u of this.living('friendly')) {
        if (!u.chestId || u.chestId === opened.id) continue;
        const c = this.chests.find((x) => x.id === u.chestId);
        if (!c || c.open || !drops.length || c.openerId === u.id) continue;
        const cd = Game.boxDist(u, c);
        const ld = Math.min(...drops.map((f) => Math.hypot(f.tx - u.x, f.ty - u.y)));
        if (ld < cd) u.chestId = '';
      }
    }

    // Start pulling an item in; it's locked to this unit.
    grab(u, f) {
      f.grabBy = u.id;
      f.gx = f.x; f.gy = f.y; f.gt = 0;
      u.grabId = f.id;
      u.action = 'grabbing';
    }

    // Step toward a point, stopping `gap` short at most.
    walk(u, x, y, gap, dt) {
      const want = Math.atan2(y - u.y, x - u.x);
      const turn = this.config.combat.turnRate * dt;
      u.facing = wrap(u.facing + Math.max(-turn, Math.min(turn, wrap(want - u.facing))));
      const d = Math.hypot(x - u.x, y - u.y) || 0.001;
      const dx = (x - u.x) / d, dy = (y - u.y) / d;
      const stepLen = Math.min(u.moveSpeed * u.slowMult * dt, Math.max(0, gap) + 0.05);
      u.x += dx * stepLen;
      u.y += dy * stepLen;
      this.clampToRoom(u);
    }

    openChest(u, c) {
      c.open = true;
      c.openedBy = u.name;
      const items = Game.chestItems(c, this.itemLib || this.config.itemTemplates);
      const L = this.config.loot, lib = this.itemLib || this.config.itemTemplates;
      const rr = this.rectOf(c.room), wt = this.config.room.wallThickness + 1.5;
      // Spray toward the room's center.
      const base = Math.atan2(rr.y + rr.h / 2 - c.y, rr.x + rr.w / 2 - c.x);
      const lo = rr.x + wt, hi = rr.x + rr.w - wt, loY = rr.y + wt, hiY = rr.y + rr.h - wt;
      const first = this.floor.length;
      items.forEach((itemId, i) => {
        let tx = c.x, ty = c.y;
        for (let k = 0; k < 10; k++) {
          const a = base + (this.rng() * 2 - 1) * (L.dropSpread * Math.PI / 180);
          const r = L.dropMin + this.rng() * (L.dropMax - L.dropMin);
          const x = c.x + Math.cos(a) * r, y = c.y + Math.sin(a) * r;
          tx = Math.min(hi, Math.max(lo, x));
          ty = Math.min(hiY, Math.max(loY, y));
          if (tx === x && ty === y && !this.chests.some((o) => Game.boxDist({ x: tx, y: ty }, o) < 1)) break;
        }
        this.floor.push({
          ...(() => { const q = this.rollQuality(c.rarityWeights); const base = lib[itemId] ? lib[itemId].name : itemId; return { tier: q.tier, prefix: q.prefix, bonuses: q.bonuses, bonusNames: q.names, name: q.prefix ? q.prefix + ' ' + base : base }; })(),
          id: this.nextItemId++, itemId, ranged: !!(lib[itemId] && lib[itemId].ranged), trail: [], bt: 0,
          sx: c.x, sy: c.y - c.h / 2, x: c.x, y: c.y, tx, ty,
          t: -i * L.dropStagger, dur: L.dropTime, z: 0, spin: this.rng() * Math.PI, landed: false, grabBy: 0, gx: 0, gy: 0, gt: 0,
        });
      });
      u.chestId = '';
      this.divertToLoot(c, this.floor.slice(first));
      this.emit('chestOpen', { unit: u, chest: c, items });
      this.checkEnd();
    }

    // Items in flight: straight line on the floor plus a parabolic height.
    updateFloor(dt) {
      const L = this.config.loot;
      for (const f of this.floor.slice()) {
        if (f.grabBy) {
          // Pulled toward the grabber in a small arc; dropped if the grabber can't act.
          const u = this.unitById(f.grabBy);
          if (!u || !this.standing(u)) {
            f.grabBy = 0; f.z = 0;
            if (u) u.grabId = 0;
            continue;
          }
          f.gt += dt;
          const k = Math.min(1, f.gt / L.grabTime);
          f.x = f.gx + (u.x - f.gx) * k;
          f.y = f.gy + (u.y - f.gy) * k;
          f.z = 4 * L.grabHeight * k * (1 - k);
          f.spin += dt * 12;
          this.trailPoint(f);
          if (k >= 1) this.pickUp(u, f);
          continue;
        }
        if (f.landed) { if (f.trail && f.trail.length) f.trail.shift(); continue; }
        f.t += dt;
        if (f.t < 0) continue;
        if (f.t < f.dur) {
          const k = f.t / f.dur;
          f.x = f.sx + (f.tx - f.sx) * k;
          f.y = f.sy + (f.ty - f.sy) * k;
          f.z = 4 * L.dropHeight * k * (1 - k);
          f.spin += dt * 9;
        } else {
          // Landing hop, then rest.
          f.x = f.tx; f.y = f.ty;
          const k = Math.min(1, (f.t - f.dur) / L.bounceTime);
          f.z = 4 * L.bounceHeight * k * (1 - k);
          f.spin += dt * 4;
          if (k >= 1) { f.landed = true; f.z = 0; }
        }
        this.trailPoint(f);
      }
    }

    trailPoint(f) {
      (f.trail = f.trail || []).push({ x: f.x, y: f.y - f.z });
      if (f.trail.length > this.config.rarity.trailLength) f.trail.shift();
    }

    pickUp(u, f) {
      this.floor = this.floor.filter((x) => x !== f);
      u.grabId = 0;
      u.pickupTime = this.config.loot.pickupTime;
      this.emit('pickup', { unit: u, itemId: f.itemId, name: f.name, tier: f.tier, prefix: f.prefix });
      this.checkEnd();
    }

    // Distance from a unit's center to a chest's box (0 inside).
    static boxDist(u, c) {
      const dx = Math.max(0, Math.abs(u.x - c.x) - c.w / 2);
      const dy = Math.max(0, Math.abs(u.y - c.y) - c.h / 2);
      return Math.hypot(dx, dy);
    }

    perform(u, target, c) {
      const cfg = this.config, C = Combat(), atk = c.atk, z = cfg.body.zones[c.zone];
      u.cooldownLeft = atk.cooldown;
      u.lastAttack = atk.name;
      u.stamina = Math.max(0, u.stamina - cfg.meters.attackStamina);
      u.lastSpend = this.state.time;
      this.stats.attacks += 1;

      const ang = Math.atan2(target.y - u.y, target.x - u.x);
      u.lunge = cfg.fx.lungeTime;
      u.lungeDx = Math.cos(ang); u.lungeDy = Math.sin(ang);
      const loc = (c.side ? c.side + c.zone[0].toUpperCase() + c.zone.slice(1) : c.zone);
      if (atk.kind === 'ranged') {
        // Smart shooters (Intelligence above leadInt) aim where the target is going.
        const aim = (+u.intelligence || 0) > cfg.combat.leadInt ? Game.leadAngle(u, target, atk.speed) : ang;
        this.fire(u, target, c, aim, loc);
        return;
      }

      const behind = AI().isBehind(u, target, cfg);
      const X = Exp(), xg = cfg.experience ? cfg.experience.gain : null;
      const p = C.hitChance(C.attackValue(u, atk) * X.attackFactor(u, target, cfg),
        C.defenseValue(target, behind, cfg) * X.defenseFactor(target, u, c.zone, cfg) * z.hitDifficulty);
      const hit = this.rng() < p;
      // Learning: weapon use, and both sides learn about each other.
      if (xg) {
        const arch = u.disarmed ? 'unarmed' : u.weaponData.type;
        if (atk.kind === 'weapon') X.gain(u, 'weapon', arch, xg.attack + (hit ? xg.hit : 0));
        X.engage(u, target, xg.engage);
        X.engage(target, u, xg.engage);
      }
      this.attackFx.push({ type: atk.name, x: u.x, y: u.y, tx: target.x, ty: target.y, angle: ang, reach: Math.max(atk.max, 1) + u.radius, hit, color: u.color, life: cfg.fx.attackLife, maxLife: cfg.fx.attackLife });

      if (!hit) {
        this.stats.misses += 1;
        this.addText(target, 'miss', '#aaa');
        this.emit('miss', { attacker: u, target, atk, loc });
        return;
      }

      let raw = C.rollRaw(u, atk, c.zone, cfg, this.rng);
      const crit = c.zone === 'torso' && behind && raw > 0;
      if (crit) { raw = Math.round(raw * z.critBehind); this.stats.crits += 1; }
      if (target.parrying > 0) {
        // Kicks get through a parry and break it: parryKickStance stance damage to the parrier.
        if (atk.name === 'kick') { const bk = C.parryOf(target); target.parrying = 0; target.kickedParry = bk ? bk.parryKickStance : 0; }
        else { this.parry(u, target); return; }
      }
      this.applyHit(u, target, atk, c.zone, c.side, loc, raw, crit);

      // Splash (AoE weapons): others near the impact take a torso hit from the same roll.
      if (atk.kind === 'weapon' && u.aoeRadius > 0 && !u.disarmed) {
        const pt = { x: target.x, y: target.y };
        this.impacts.push({ x: pt.x, y: pt.y, r: u.aoeRadius, color: u.color, life: cfg.fx.impactLife, maxLife: cfg.fx.impactLife });
        for (const f of this.living(target.team)) {
          if (f !== target && dist(f, pt) <= u.aoeRadius + f.radius) this.applyHit(u, f, atk, 'torso', '', 'torso', raw, false, true);
        }
      }
    }

    // Expected damage per second of the ranged attack vs the main melee attack.
    rangedBetter(u, target, rAtk, melee) {
      const cfg = this.config, A = AI(), C = Combat();
      const dps = (atk) => {
        if (!atk) return 0;
        const per = atk.kind === 'ranged' ? atk.pellets : 1;
        const za = target.zoneArmor.torso;
        const dmg = Math.max(cfg.combat.minDamage, (C.expectedRaw(u, atk, 'torso', cfg) / per - za.drFlat) * (1 - za[atk.dtype])) * per;
        return (A.hitChance(u, target, atk, 'torso', false, cfg) * dmg) / Math.max(0.05, atk.cooldown);
      };
      return dps(rAtk) >= dps(melee) * cfg.ai.rangedPreference;
    }

    // ---- projectiles -------------------------------------------------------
    // Launch one projectile per pellet toward the target's current position.
    fire(u, target, c, ang, loc) {
      const cfg = this.config, atk = c.atk, xg = cfg.experience ? cfg.experience.gain : null;
      if (xg) { Exp().gain(u, 'weapon', atk.wtype, xg.attack); Exp().engage(u, target, xg.engage); Exp().engage(target, u, xg.engage); }
      this.stats.attacks += atk.pellets - 1;
      const maxDist = (atk.max + u.radius + target.radius) * cfg.combat.projectileOvershoot + 2;
      // Aim error from accuracy: one offset per shot; pellets fan out around it.
      const err = Combat().aimError(u, atk, cfg);
      const aim = ang + (this.rng() + this.rng() - 1) * err;
      for (let i = 0; i < atk.pellets; i++) {
        const a = aim + (atk.spread ? (this.rng() - 0.5) * atk.spread * Math.PI / 180 : 0);
        this.projectiles.push({
          owner: u, team: u.team, targetId: target.id, atk, zone: c.zone, side: c.side, loc,
          x: u.x + Math.cos(a) * u.radius, y: u.y + Math.sin(a) * u.radius,
          vx: Math.cos(a) * atk.speed, vy: Math.sin(a) * atk.speed, angle: a,
          travelled: 0, flight: 0, maxDist, ignore: [], contacted: false, pellet: atk.pellets > 1,
          kind: atk.projectile, color: u.color, room: u.room,
        });
      }
    }

    // Move projectiles; the first enemy unit on the path (allies are passed through)
    // rolls to dodge. A dodged projectile keeps flying.
    updateProjectiles(dt) {
      const cfg = this.config, pad = cfg.combat.projectileHitPad, keep = [];
      for (const p of this.projectiles) {
        let x0 = p.x, y0 = p.y, left = dt, done = false;
        while (left > 0 && !done) {
          const x1 = x0 + p.vx * left, y1 = y0 + p.vy * left;
          const sx = x1 - x0, sy = y1 - y0, len2 = sx * sx + sy * sy || 1e-9;
          let hit = null, ht = Infinity;
          for (const v of this.units) {
            if (!v.alive || v.team === p.team || p.ignore.includes(v.id)) continue;
            const t = Math.max(0, Math.min(1, ((v.x - x0) * sx + (v.y - y0) * sy) / len2));
            const d = Math.hypot(x0 + sx * t - v.x, y0 + sy * t - v.y);
            if (d <= v.radius + pad && t < ht) { ht = t; hit = v; }
          }
          if (!hit) { p.flight += left; p.travelled += Math.sqrt(len2); x0 = x1; y0 = y1; left = 0; break; }
          // Contact
          const used = left * ht;
          p.flight += used; p.travelled += Math.sqrt(len2) * ht; left -= used;
          x0 += sx * ht; y0 += sy * ht;
          p.contacted = p.contacted || hit.id === p.targetId;
          const zone = hit.id === p.targetId ? p.zone : 'torso';
          const loc = hit.id === p.targetId ? p.loc : 'torso';
          const behind = AI().isBehind(p.owner, hit, cfg);
          if (this.rng() < AI().hitChance(p.owner, hit, p.atk, zone, behind, cfg, p.flight)) {
            let raw = Combat().rollRaw(p.owner, p.atk, zone, cfg, this.rng);
            const crit = zone === 'torso' && behind;
            if (crit) { raw = Math.round(raw * cfg.body.zones.torso.critBehind); this.stats.crits += 1; }
            if (cfg.experience) Exp().gain(p.owner, 'weapon', p.atk.wtype, cfg.experience.gain.hit);
            this.applyHit(p.owner, hit, p.atk, zone, hit.id === p.targetId ? p.side : '', loc, raw, crit, false, p.pellet);
            done = true;
          } else {
            this.stats.misses += 1;
            if (!p.pellet) this.addText(hit, 'miss', '#aaa');
            this.emit('miss', { attacker: p.owner, target: hit, atk: p.atk, loc, pellet: p.pellet });
            p.ignore.push(hit.id);
          }
        }
        if (done) continue;
        p.x = x0; p.y = y0;
        const pr = this.rectOf(p.room);
        if (p.travelled > p.maxDist || p.x < pr.x || p.y < pr.y || p.x > pr.x + pr.w || p.y > pr.y + pr.h) {
          // Never reached its target (it moved away or the shot drifted): a miss.
          if (!p.contacted) {
            const tg = this.unitById(p.targetId);
            this.stats.misses += 1;
            if (tg) this.emit('miss', { attacker: p.owner, target: tg, atk: p.atk, loc: p.loc, pellet: p.pellet, wide: true });
          }
          continue;
        }
        keep.push(p);
      }
      this.projectiles = keep;
    }

    // Damage + zone effects from one landed hit.
    applyHit(u, target, atk, zone, side, loc, raw, crit, splash = false, pellet = false) {
      const cfg = this.config, C = Combat(), m = cfg.meters, z = cfg.body.zones[zone], t = this.state.time;
      let dmg = C.reduce(raw, target, zone, atk.dtype, cfg);
      if (target.shieldUp > 0) { target.shieldUp = 0; this.emit('block', { unit: target, by: u }); } // a raised shield takes one hit
      if (target.down && dmg > 0) dmg = Math.round(dmg * cfg.combat.downedDamage);
      const offK = side && side !== cfg.body.weaponSide ? cfg.body.offHand : 1;
      const fx = [];

      // Learning: armor worn on the struck zone.
      if (cfg.experience) {
        for (const pc of target.armorData || []) {
          if ((pc.coverage || []).includes(zone)) Exp().gain(target, 'material', pc.material, cfg.experience.gain.armorHit);
        }
      }

      // Stance (all hits)
      // A kick into a parry breaks it hard: fixed stance damage instead of the usual.
      const stanceDmg = target.kickedParry ? target.kickedParry : AI().stanceDamage(u, atk, zone, raw, cfg, target);
      target.kickedParry = 0;
      if (this.stanceHit(target, stanceDmg)) fx.push('down');
      // Grip (hands/arms)
      if (z.grip && !target.disarmed) {
        target.grip = Math.max(0, target.grip - AI().gripLoss(raw, zone, offK, cfg));
        target.lastGripHit = t;
        if (target.grip <= m.disarmAt) {
          target.disarmed = m.disarmTime;
          target.cooldownLeft = Math.max(target.cooldownLeft, 0.3);
          this.stats.disarms += 1;
          fx.push('disarm');
        }
      }
      // Rest-of-battle injuries
      if (z.weaken) target.damageMult = Math.max(cfg.body.minDamageMult, +(target.damageMult - z.weaken * offK).toFixed(3));
      // Build-up effects
      const E = cfg.effects, tags = atk.tags || [];
      if (z.slowBuild && this.addBuild(target, 'slow', z.slowBuild)) {
        target.slowStacks.push(E.slow.duration);
        this.refreshStats(target);
        fx.push('slow');
      }
      if (tags.includes('bleed') && dmg > 0 && this.addBuild(target, 'bleed', E.bleed.buildup)) {
        const b = target.bleed;
        b.stacks += 1; b.left = E.bleed.duration; b.byId = u.id;
        fx.push('bleed');
      }
      if (tags.includes('stun') && z.stunBuild && this.addBuild(target, 'stun', z.stunBuild * Math.max(E.stun.min, E.stun.perDamage * dmg))) {
        let time = E.stun.stunTime;
        if (z.concuss) {
          target.concussed.push(E.stun.concussTime);
          this.refreshStats(target);
          fx.push('concussed');
          if (target.concussed.length >= E.stun.concussStacks) time = E.stun.concussStun;
        }
        target.stunned = Math.max(target.stunned, time);
        this.stats.stuns += 1;
        fx.push('stun');
      }
      // Shove: push away from attacker
      if (atk.kind === 'shove') {
        const d = dist(u, target) || 1;
        const k = cfg.bodyAttacks.shove.push * (cfg.combat.baseSize / target.radius) * Math.sqrt(Math.max(1, u.strength) / 5);
        target.vx += ((target.x - u.x) / d) * k;
        target.vy += ((target.y - u.y) / d) * k;
      }

      this.emit('hit', { attacker: u, target, damage: dmg, raw, atk, loc, crit, splash, pellet, effects: fx });
      if (dmg > 0) this.applyDamage(u, target, dmg);
      else { target.hitFlash = cfg.fx.hitFlashTime; this.addText(target, atk.name, '#ddd'); }
      for (const e of fx) this.emit(e, { unit: target, by: u });
    }

    // Angle to the intercept point of a target moving at its observed velocity,
    // for a projectile of speed s. Falls back to the target's current position.
    static leadAngle(u, t, s) {
      const rx = t.x - u.x, ry = t.y - u.y, vx = t.velX || 0, vy = t.velY || 0;
      const a = vx * vx + vy * vy - s * s, b = 2 * (rx * vx + ry * vy), c = rx * rx + ry * ry;
      let time = -1;
      if (Math.abs(a) < 1e-9) time = b < 0 ? -c / b : -1;
      else {
        const disc = b * b - 4 * a * c;
        if (disc >= 0) {
          const q = Math.sqrt(disc), t1 = (-b - q) / (2 * a), t2 = (-b + q) / (2 * a);
          time = Math.min(...[t1, t2].filter((x) => x > 0), Infinity);
          if (!isFinite(time)) time = -1;
        }
      }
      if (time <= 0) return Math.atan2(ry, rx);
      return Math.atan2(ry + vy * time, rx + vx * time);
    }

    // Add to a hidden build-up meter; true (and empty it) when it fills.
    addBuild(u, k, amt) {
      const E = this.config.effects;
      u.build[k] += amt;
      u.buildAt[k] = this.state.time;
      if (u.build[k] < E.meterMax) return false;
      u.build[k] = 0;
      return true;
    }

    // Agility from Slow stacks; Finesse and Intelligence from Concussed stacks.
    refreshStats(u) {
      const E = this.config.effects;
      u.slowMult = Math.max(E.slow.floor, (1 - E.slow.perStack) ** u.slowStacks.length);
      u.agility = +(u.baseAgility * u.slowMult).toFixed(2);
      const loss = E.stun.statLoss * u.concussed.length;
      u.finesse = Math.max(0, u.baseFinesse - loss);
      u.intelligence = Math.max(0, u.baseIntelligence - loss);
    }

    // Meters drain; stack timers run; bleed ticks.
    updateEffects(u, dt) {
      const E = this.config.effects, t = this.state.time;
      for (const k in u.build) {
        if (u.build[k] > 0 && t - u.buildAt[k] > E.decayDelay) u.build[k] = Math.max(0, u.build[k] - E.decayRate * dt);
      }
      let changed = false;
      for (const list of [u.slowStacks, u.concussed]) {
        if (!list.length) continue;
        for (let i = 0; i < list.length; i++) list[i] -= dt;
        const n = list.length;
        for (let i = n - 1; i >= 0; i--) if (list[i] <= 0) list.splice(i, 1);
        if (list.length !== n) changed = true;
      }
      if (changed) this.refreshStats(u);
      const b = u.bleed;
      if (b.stacks > 0) {
        b.acc += (b.stacks * E.bleed.damage / E.bleed.duration) * dt;
        b.left -= dt;
        if (b.acc >= 1) {
          const n = Math.floor(b.acc);
          b.acc -= n;
          const by = this.unitById(b.byId);
          this.emit('bleedTick', { unit: u, damage: n, by });
          this.applyDamage(by || null, u, n, '#d33');
        }
        if (b.left <= 0) { b.stacks = 0; b.acc = 0; }
      }
    }

    applyDamage(attacker, target, dmg, color = '#fff') {
      if (!target.alive) return;
      const dealt = Math.min(dmg, target.hp);
      target.hp -= dealt;
      target.hitFlash = this.config.fx.hitFlashTime;
      this.addText(target, String(dmg), color);

      if (attacker) {
        attacker.damageDealt += dealt;
        if (attacker.team === 'friendly') this.stats.damageDealt += dealt;
        else this.stats.damageTaken += dealt;
      }

      if (target.hp <= 0) {
        target.hp = 0;
        target.alive = false;
        target.action = 'dead';
        target.targetId = 0;
        target.down = 0; target.stunned = 0; target.vx = target.vy = 0;
        if (attacker) {
          attacker.kills += 1;
          if (this.config.experience) {
            const g = this.config.experience.gain;
            Exp().gain(attacker, 'unit', target.templateId, g.kill);
            Exp().gain(attacker, 'family', target.family, g.killFamily);
          }
        }
        if (target.team === 'enemy') this.stats.unitsKilled += 1;
        else this.stats.playerUnitDeaths += 1;
        this.emit('death', { unit: target, killer: attacker });
        if (this.state.phase === 'fighting' || this.state.phase === 'starting') this.checkEnd();
      }
    }

    // Victory: every room cleared and every chest open. Defeat: whole friendly party knocked out.
    checkEnd() {
      const s = this.state;
      if (s.phase === 'ended' || s.phase === 'idle') return;
      const friendlyUnits = this.living('friendly').length;
      s.remaining = this.remaining();
      if (friendlyUnits) {
        // Rooms whose enemy party is down count as cleared.
        this.rooms.forEach((r, ri) => {
          if (r.cleared || this.living('enemy').some((e) => e.room === ri)) return;
          r.cleared = true;
          if (r.hasParty) this.emit('roomCleared', { room: ri, name: r.name });
        });
        const here = this.partyRooms();
        s.looting = !this.living('enemy').some((e) => here.has(e.room));
        if (s.looting && !s.lootingSent) { s.lootingSent = true; this.emit('looting', { chests: this.chests.filter((c) => !c.open).length }); }
        if (s.remaining > 0 || this.floor.length) return;
      }
      s.phase = 'ended';
      s.looting = false;
      s.result = friendlyUnits ? 'victory' : 'defeat';
      for (const u of this.living()) if (['looting', 'opening', 'grabbing', 'picking up'].includes(u.action)) u.action = 'idle';
      s.endedAt = s.time;
      this.stats.battles += 1;
      if (friendlyUnits) this.stats.victories += 1; else this.stats.defeats += 1;
      this.emit('battleEnd', { result: s.result, battle: s.battle, time: s.time });
    }

    // Push overlapping living units apart.
    clampToRoom(u) {
      if (u.transit) return;
      const rr = this.rectOf(u.room), m = this.config.room.wallThickness + u.radius;
      u.x = Math.min(rr.x + rr.w - m, Math.max(rr.x + m, u.x));
      u.y = Math.min(rr.y + rr.h - m, Math.max(rr.y + m, u.y));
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
      for (const i of this.impacts) i.life -= dt;
      this.impacts = this.impacts.filter((i) => i.life > 0);
      for (const a of this.attackFx) a.life -= dt;
      this.attackFx = this.attackFx.filter((a) => a.life > 0);
    }
  }

  root.Game = Game;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : module.exports);
