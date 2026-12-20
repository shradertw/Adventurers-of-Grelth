// Wires everything together: data, encounters, game loop, saving, auto-restart, log hooks.
(function (G) {
  const SAVE_KEY = 'grelth.save.v1';
  const STATS_KEY = 'grelth.stats.v1'; // per-battle chart history, kept apart from the main save
  const { Party } = G;

  const DEFAULT_SETTINGS = {
    autoRestart: false,
    autoRestartDelay: 3,
    showRanges: true,
    showRoomNumbers: true,
    menuOpen: false,
    lastTab: 'player-party',
  };

  // Older saves use old terms (team 'hero', heroParty, ...); renamed on load.
  function load() {
    try { return G.Party.migrateTerms(JSON.parse(localStorage.getItem(SAVE_KEY)) || {}); } catch { return {}; }
  }

  // 3: saves store diffs from base. 4: power costs x5-ish (Rat 1, Imp 5, Grunt 10, Ogre 20).
  // 5: 'hero' team -> 'friendly', heroParty -> playerParty, familiarity 'enemy' -> 'unit'.
  // 6: human templates (Bandit, Warrior, Guard, Thief, Blaster, Sentry) added to encounter pools.
  // 7: side rooms (west, east, north, south) added to the location.
  // 8: side rooms reordered clockwise from the left (west, north, east, south).
  const DATA_VERSION = 8;

  // Saved data merged over defaults. Saves (v3+) store only fields changed from
  // the base templates/items, so base updates reach existing saves. Older saves
  // stored full copies; those are compared against the old base (G.LEGACY_BASE)
  // to keep only the fields the user actually edited.
  function loadData(saved) {
    const cfg = G.CONFIG, d = saved.data || {};
    const legacy = (d.version || 0) < 3 ? Party.migrateTerms(G.LEGACY_BASE || { unitTemplates: {}, itemTemplates: {} }) : null;
    const delta = (oldBase, entry) => (legacy ? Party.diff(oldBase || {}, entry) : entry);

    const templates = Party.clone(cfg.unitTemplates);
    for (const [id, t] of Object.entries(d.templates || {})) {
      const base = cfg.unitTemplates[id];
      if (base) templates[id] = Party.migrate(Party.merge(base, delta(legacy && legacy.unitTemplates[id], t)), base);
      else templates[id] = Party.migrate(Party.clone(t), t.team === 'friendly' ? cfg.unitTemplates.adventurer : cfg.unitTemplates.grunt);
    }

    const items = Party.clone(cfg.itemTemplates);
    for (const [id, it] of Object.entries(d.items || {})) {
      const base = cfg.itemTemplates[id];
      items[id] = base ? Party.merge(base, delta(legacy && legacy.itemTemplates[id], it)) : Party.clone(it);
    }

    const playerParty = d.playerParty || {
      name: cfg.defaults.playerParty.name,
      members: cfg.defaults.playerParty.members.map((m) => Party.newMember(m.template)),
    };
    playerParty.members.forEach((m) => {
      m.overrides = Party.migrate(m.overrides || {});
      if (!m.uid) m.uid = Party.uid();
    });

    const location = d.location || Party.clone(cfg.defaults.location);
    // v4 raised power costs (Grunt 3 -> 10): scale old allowances so they still afford the same fights.
    if (d.location && (d.version || 0) < 4) {
      for (const enc of location.encounters) enc.allowance = Math.round(enc.allowance * 10 / 3);
    }
    if (!Array.isArray(location.rooms)) location.rooms = Party.clone(cfg.defaults.location.rooms);
    // v7: add the default side rooms to saves that only had the first room.
    if ((d.version || 0) < 7) {
      for (let i = location.rooms.length; i < cfg.defaults.location.rooms.length; i++) location.rooms.push(Party.clone(cfg.defaults.location.rooms[i]));
    }
    // v8: room order = Room 0, then sides clockwise from the left.
    if ((d.version || 0) < 8) {
      const ORDER = { west: 1, north: 2, east: 3, south: 4 };
      const [hub, ...rest] = location.rooms;
      rest.sort((a, b) => (ORDER[a.side] || 9) - (ORDER[b.side] || 9));
      location.rooms = hub ? [hub, ...rest] : rest;
    }
    // Fill settings added after a room or chest was saved from the default at the same index.
    if ((d.version || 0) < 6 && d.location) {
      const added = ['bandit', 'warrior', 'guard', 'thief', 'blaster', 'sentry'];
      for (const enc of location.encounters || []) if (Array.isArray(enc.pool)) for (const id of added) if (!enc.pool.includes(id)) enc.pool.push(id);
    }
    location.rooms.forEach((r, ri) => {
      const dr = cfg.defaults.location.rooms[ri];
      if (!dr) return;
      for (const [k, v] of Object.entries(dr)) if (k !== 'chests' && r[k] === undefined) r[k] = Party.clone(v);
      (r.chests || []).forEach((c, ci) => {
        const dc = (dr.chests || [])[ci];
        if (dc) for (const [k, v] of Object.entries(dc)) if (c[k] === undefined) c[k] = Party.clone(v);
      });
    });
    // Looted items: { itemId: count }, kept across battles.
    // Personal loot per member: { itemId: count }. The old party stash moves to the first member.
    playerParty.members.forEach((m) => { if (!m.loot || typeof m.loot !== 'object') m.loot = {}; });
    if (d.stash && playerParty.members[0]) {
      const l = playerParty.members[0].loot;
      for (const [id, n] of Object.entries(d.stash)) if (n > 0) l[id] = (l[id] || 0) + Math.floor(n);
    }
    // Plain item-id keys (before quality) become White stacks.
    for (const m of playerParty.members) {
      for (const k of Object.keys(m.loot)) {
        if (k.includes('|')) continue;
        const key = G.Game.lootKey(k, 1, '');
        m.loot[key] = (m.loot[key] || 0) + m.loot[k];
        delete m.loot[k];
      }
    }
    // Scenarios: `location` is the active one's; others keep their own saved location.
    const scenarios = cfg.scenarios || [];
    const scenario = scenarios.some((x) => x.id === d.scenario) ? d.scenario : (scenarios[0] || {}).id || '';
    const scenarioLocations = d.scenarioLocations || {};
    let active = location;
    // A saved scenario that no longer exists: fall back to the first one's location.
    if (d.scenario && d.scenario !== scenario) {
      active = scenarioLocations[scenario] || Party.clone((scenarios[0] || {}).location || cfg.defaults.location);
      delete scenarioLocations[scenario];
    }
    return { templates, items, playerParty, location: active, scenario, scenarioLocations };
  }

  // Base entries saved as diffs; custom entries in full.
  function serializeData(data) {
    const cfg = G.CONFIG, out = {
      version: DATA_VERSION, templates: {}, items: {}, playerParty: data.playerParty, location: data.location,
      scenario: data.scenario, scenarioLocations: data.scenarioLocations,
    };
    for (const [id, t] of Object.entries(data.templates)) {
      const base = cfg.unitTemplates[id];
      const v = base ? Party.diff(base, t) : t;
      if (!base || Object.keys(v).length) out.templates[id] = v;
    }
    for (const [id, it] of Object.entries(data.items)) {
      const base = cfg.itemTemplates[id];
      const v = base ? Party.diff(base, it) : it;
      if (!base || Object.keys(v).length) out.items[id] = v;
    }
    return out;
  }

  const saved = load();
  let savedStats = {};
  try { savedStats = Party.migrateTerms(JSON.parse(localStorage.getItem(STATS_KEY)) || {}); } catch {}
  const game = new G.Game(G.CONFIG, {
    stats: Object.assign(G.Game.emptyStats(), saved.stats || {}),
  });

  const app = {
    game,
    data: loadData(saved),
    enemyParty: { name: 'Enemies', members: [] }, // re-rolled each encounter
    roomParties: [],                              // enemy members per side room (index = room)
    settings: Object.assign({}, DEFAULT_SETTINGS, saved.settings || {}),
    edit: { on: false, mode: 'edit', addTeam: 'enemy', addTemplate: 'grunt', selected: '' },
    runtime: {
      fps: 0,
      frameMs: 0,
      restartTimer: 0,  // real seconds counted since battle end (when auto-restart is on)
      encounterIndex: 0,
      canvasPx: 0,
      dpr: 1,
      fxCount: 0,
      saveKey: SAVE_KEY,
    },

    get templates() { return app.data.templates; },
    get items() { return app.data.items; },
    get encounter() {
      const list = app.data.location.encounters;
      return list[Math.min(app.runtime.encounterIndex, list.length - 1)];
    },
    party(team) { return team === 'friendly' ? app.data.playerParty : app.enemyParty; },

    save() {
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify({ settings: app.settings, stats: game.stats, data: serializeData(app.data) }));
      } catch {}
    },

    // New encounter: re-roll the enemy party, then start a battle.
    // Switch scenario: keep the current location's edits, load the other's (saved or default).
    setScenario(id) {
      const list = G.CONFIG.scenarios || [], next = list.find((x) => x.id === id);
      if (!next || id === app.data.scenario) return;
      app.data.scenarioLocations[app.data.scenario] = app.data.location;
      app.data.location = app.data.scenarioLocations[id] || Party.clone(next.location);
      delete app.data.scenarioLocations[id];
      app.data.scenario = id;
      app.runtime.encounterIndex = 0;
      app.save();
      app.resetBattle();
    },

    resetBattle() {
      app.enemyParty.members = Party.generate(app.encounter, app.templates);
      app.roomParties = app.data.location.rooms.map((r, ri) => (ri && r.encounter ? Party.generate(r.encounter, app.templates) : []));
      app.respawn(true);
    },

    // Place both parties at their spawn points. newBattle=false keeps the battle
    // number (Edit Mode re-placing units).
    respawn(newBattle = true) {
      const T = app.templates, cfg = game.config;
      game.itemLib = app.items;
      Party.layout(app.data.playerParty.members, 'friendly', T, cfg);
      Party.layout(app.enemyParty.members, 'enemy', T, cfg);
      game.reset([
        ...Party.spawnList(app.data.playerParty.members, T, 'friendly', app.items, cfg),
        ...Party.spawnList(app.enemyParty.members, T, 'enemy', app.items, cfg),
        ...app.roomParties.flatMap((members, ri) => (ri ? Party.spawnList(members, T, 'enemy', app.items, cfg).map((s) => ({ ...s, room: ri })) : [])),
      ], newBattle, app.data.location.rooms);
      if (!newBattle) app.recorder.current = null; // Edit Mode re-placements aren't recorded
      app.runtime.restartTimer = 0;
      app.ui.hidePopup();
      app.ui.refresh(true);
    },

    setPaused(p) { game.state.paused = p; },

    stepOnce() {
      game.state.paused = true;
      game.step(1 / game.config.sim.tickRate);
    },

    saveStats() {
      try { localStorage.setItem(STATS_KEY, JSON.stringify({ window: app.recorder.window, history: app.recorder.history })); } catch {}
    },

    resetLoot() {
      for (const m of app.data.playerParty.members) m.loot = {};
      app.save();
      app.ui.refresh(true);
    },

    clearData() {
      Object.assign(game.stats, G.Game.emptyStats());
      app.recorder.clear();
      app.saveStats();
      app.ui.clearLog();
      app.save();
      app.ui.refresh(true);
    },
  };

  app.recorder = new G.Stats.Recorder({ window: savedStats.window || 50, history: Array.isArray(savedStats.history) ? savedStats.history : [] });
  app.recorder.trim();

  app.renderer = new G.Renderer(document.getElementById('room'), game);
  app.renderer.edit = app.edit;
  app.renderer.settings = app.settings;
  app.camera = new G.Camera(app);
  app.renderer.camera = app.camera;
  app.renderer.resize();
  app.ui = new G.UI(app);
  app.editor = new G.Editor(app);
  app.itemsUI = new G.ItemsUI(app);
  app.statsUI = new G.StatsUI(app);
  app.debug = new G.Debug(app);
  app.scenario = null; // active scenario run (suppresses popup, auto-restart, stats history)
  app.scenarios = new G.ScenariosUI(app);
  app.editMode = new G.EditMode(app);
  app.inspect = new G.Inspect(app);
  app.renderer.inspect = app.inspect;
  G.app = app; // handy from the browser console

  // ---- log + stats hooks --------------------------------------------------
  const log = (text, cls) => app.ui.addLog({ battle: game.state.battle, time: game.state.time, text, cls });
  // Chart history
  game.on((type, d) => {
    const R = app.recorder, t = game.state.time;
    switch (type) {
      case 'battleStart': R.begin(game, { location: app.data.location.name, encounter: app.encounter.name, power: G.Party.cost(app.enemyParty.members, app.templates) }); break;
      case 'hit': if (R.current) R.hit(d, t); break;
      case 'miss': if (R.current) R.miss(d); break;
      case 'down': case 'getUp': case 'stun': case 'disarm': if (R.current) R.effect(type, d, t); break;
      case 'death': if (R.current) R.death(Object.assign({ time: t }, d)); break;
      case 'empty': R.current = null; break;
      case 'battleEnd':
        if (R.current && !app.scenario) { R.end(d.result, d.time); app.saveStats(); if (app.statsUI.visible()) app.statsUI.render(); }
        if (app.scenario) R.current = null;
        break;
    }
  });

  const VERB = { slash: 'slashes', thrust: 'thrusts at', strike: 'strikes', shove: 'shoves', kick: 'kicks', bite: 'bites', shoot: 'shoots', throw: 'throws at' };
  const where = (d) => (d.atk.kind === 'shove' ? d.target.name : `${d.target.name}'s ${(G.Combat.location(d.loc) || { label: d.loc }).label}`);
  game.on((type, d) => {
    switch (type) {
      case 'battleStart': log(`${app.data.location.name}: ${app.encounter.name}`, 'start'); break;
      case 'hit': {
        const blocked = d.raw - d.damage;
        let t = `${d.attacker.name} ${VERB[d.atk.name] || d.atk.name} ${where(d)}`;
        if (d.atk.kind === 'ranged') t = `${d.attacker.name}'s ${d.atk.weapon.name.toLowerCase()}${d.pellet ? ' pellet' : ''} hits ${where(d)}`;
        if (d.damage > 0) t += ` for ${d.damage}` + (blocked > 0 ? ` (${d.raw}−${blocked})` : '');
        if (d.crit) t += ' · crit';
        if (d.splash) t += ' · splash';
        log(t, d.crit ? 'crit' : '');
        break;
      }
      case 'miss': if (d.pellet) break; log(`${d.attacker.name} ${VERB[d.atk.name] || d.atk.name} ${where(d)} · miss`, 'miss'); break;
      case 'down': log(`${d.unit.name} is down`, 'status'); break;
      case 'getUp': log(`${d.unit.name} gets up`); break;
      case 'disarm': log(`${d.unit.name} is disarmed`, 'status'); break;
      case 'regrip': log(`${d.unit.name} regrips`); break;
      case 'stun': log(`${d.unit.name} is stunned`, 'status'); break;
      case 'block': log(`${d.unit.name} blocks`, 'status'); break;
      case 'parry': log(`${d.unit.name} parries ${d.by.name}${d.down ? ' · down' : ''}`, 'status'); break;
      case 'slow': log(`${d.unit.name} is slowed`, 'status'); break;
      case 'bleed': log(`${d.unit.name} is bleeding`, 'status'); break;
      case 'concussed': log(`${d.unit.name} is concussed`, 'status'); break;
      case 'looting': log('Enemies cleared', 'start'); break;
      case 'roomCleared': if (d.room) log(`${d.name} cleared`, 'start'); break;
      case 'doorOpen': log(`${d.unit.name} opens the door`, 'loot'); break;
      case 'enterRoom': log(`Enter ${d.name}`, 'start'); break;
      case 'chestOpen': log(`${d.unit.name} opens ${d.chest.name}` + (d.items.length ? '' : ' · empty'), 'loot'); break;
      case 'pickup': {
        const m = app.data.playerParty.members.find((x) => x.uid === d.unit.memberUid);
        if (m) {
          m.loot = m.loot || {};
          const key = G.Game.lootKey(d.itemId, d.tier, d.prefix);
          m.loot[key] = (m.loot[key] || 0) + 1;
          app.save();
        }
        log(`${d.unit.name} picks up ${d.name}`, 'loot');
        break;
      }
      case 'death': log(d.unit.team === 'friendly' ? `${d.unit.name} is knocked out` : `${d.unit.name} dies`, d.unit.team === 'friendly' ? 'defeat' : ''); break;
      case 'empty': if (!app.edit.on) log(!d.friendlyUnits ? 'Party empty' : 'No enemies', 'defeat'); break;
      case 'battleEnd':
        log(d.result === 'victory' ? 'Victory' : 'Defeat', d.result);
        // Player units keep everything they learned, won or knocked out.
        for (const u of game.units) {
          if (u.team !== 'friendly') continue;
          const m = app.data.playerParty.members.find((x) => x.uid === u.memberUid);
          if (m) G.Exp.applyProgress(m, u, game.config);
        }
        app.runtime.restartTimer = 0;
        app.save();
        if (!app.scenario) app.ui.showPopup(d.result);
        break;
    }
  });

  // ---- loop ---------------------------------------------------------------
  let last = performance.now(), acc = 0, fpsFrames = 0, fpsTime = 0, uiTime = 0;

  function frame(now) {
    const realDt = Math.min(0.25, (now - last) / 1000);
    last = now;

    const st = game.state, cfg = game.config.sim;
    const tick = 1 / cfg.tickRate;

    if (!st.paused) {
      acc += realDt * st.speed;
      let steps = 0;
      while (acc >= tick && steps < cfg.maxStepsPerFrame) { game.step(tick); acc -= tick; steps++; }
      if (steps >= cfg.maxStepsPerFrame) acc = 0;

      // Auto-restart counts real seconds so the delay means what it says at any speed.
      if (st.phase === 'ended' && app.settings.autoRestart && !app.scenario) {
        app.runtime.restartTimer += realDt;
        if (app.runtime.restartTimer >= app.settings.autoRestartDelay) app.resetBattle();
      }
    }

    app.camera.update(realDt);
    app.renderer.draw();

    // Runtime numbers for Debug
    fpsFrames++; fpsTime += realDt;
    if (fpsTime >= 0.5) { app.runtime.fps = Math.round(fpsFrames / fpsTime); fpsFrames = 0; fpsTime = 0; }
    app.runtime.frameMs = +(realDt * 1000).toFixed(1);
    app.runtime.canvasPx = app.renderer.cssSize;
    app.runtime.dpr = app.renderer.dpr;
    app.runtime.fxCount = game.fx.length;

    app.ui.updateCountdown();
    uiTime += realDt;
    if (uiTime >= 0.2) { uiTime = 0; app.ui.refresh(false); }
    app.inspect.update();

    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', () => app.renderer.resize());
  document.addEventListener('visibilitychange', () => { last = performance.now(); });

  app.resetBattle();
  app.camera.update(0, true);
  app.ui.refresh(true);
  requestAnimationFrame(frame);
})(window.G = window.G || {});
