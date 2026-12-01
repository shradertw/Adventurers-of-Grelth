// Wires everything together: data, encounters, game loop, saving, auto-restart, log hooks.
(function (G) {
  const SAVE_KEY = 'grelth.save.v1';
  const { Party } = G;

  const DEFAULT_SETTINGS = {
    autoRestart: false,
    autoRestartDelay: 3,
    menuOpen: false,
    lastTab: 'party',
  };

  function load() {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; }
  }

  // Saved data merged over defaults. Base templates missing from a save are added back.
  function loadData(saved) {
    const cfg = G.CONFIG, d = saved.data || {};
    const templates = Party.clone(cfg.unitTemplates);
    for (const [id, t] of Object.entries(d.templates || {})) {
      // Older saves: drop pre-gear fields; gear comes from the base template or the team's default unit.
      const base = cfg.unitTemplates[id];
      const gearFrom = base || (t.team === 'hero' ? cfg.unitTemplates.adventurer : cfg.unitTemplates.grunt);
      templates[id] = Party.migrate(Object.assign(Party.clone(base || {}), Party.clone(t)), gearFrom);
    }

    const items = Party.clone(cfg.itemTemplates);
    for (const [id, it] of Object.entries(d.items || {})) items[id] = Object.assign(items[id] || {}, it);

    const heroParty = d.heroParty || {
      name: cfg.defaults.heroParty.name,
      members: cfg.defaults.heroParty.members.map((m) => Party.newMember(m.template)),
    };
    heroParty.members.forEach((m) => {
      m.overrides = Party.migrate(m.overrides || {});
      if (!m.uid) m.uid = Party.uid();
    });

    const location = d.location || Party.clone(cfg.defaults.location);
    return { templates, items, heroParty, location };
  }

  const saved = load();
  const game = new G.Game(G.CONFIG, {
    stats: Object.assign(G.Game.emptyStats(), saved.stats || {}),
  });

  const app = {
    game,
    data: loadData(saved),
    enemyParty: { name: 'Enemies', members: [] }, // re-rolled each encounter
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
    party(team) { return team === 'hero' ? app.data.heroParty : app.enemyParty; },

    save() {
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify({ settings: app.settings, stats: game.stats, data: app.data }));
      } catch {}
    },

    // New encounter: re-roll the enemy party, then start a battle.
    resetBattle() {
      app.enemyParty.members = Party.generate(app.encounter, app.templates);
      app.respawn(true);
    },

    // Place both parties at their spawn points. newBattle=false keeps the battle
    // number (Edit Mode re-placing units).
    respawn(newBattle = true) {
      const T = app.templates, cfg = game.config;
      Party.layout(app.data.heroParty.members, 'hero', T, cfg);
      Party.layout(app.enemyParty.members, 'enemy', T, cfg);
      game.reset([
        ...Party.spawnList(app.data.heroParty.members, T, 'hero', app.items, cfg),
        ...Party.spawnList(app.enemyParty.members, T, 'enemy', app.items, cfg),
      ], newBattle);
      app.runtime.restartTimer = 0;
      app.ui.hidePopup();
      app.ui.refresh(true);
    },

    setPaused(p) { game.state.paused = p; },

    stepOnce() {
      game.state.paused = true;
      game.step(1 / game.config.sim.tickRate);
    },

    clearData() {
      Object.assign(game.stats, G.Game.emptyStats());
      app.ui.clearLog();
      app.save();
      app.ui.refresh(true);
    },
  };

  app.renderer = new G.Renderer(document.getElementById('room'), game);
  app.renderer.edit = app.edit;
  app.ui = new G.UI(app);
  app.editor = new G.Editor(app);
  app.itemsUI = new G.ItemsUI(app);
  app.debug = new G.Debug(app);
  app.editMode = new G.EditMode(app);
  G.app = app; // handy from the browser console

  // ---- log + stats hooks --------------------------------------------------
  const log = (text, cls) => app.ui.addLog({ battle: game.state.battle, time: game.state.time, text, cls });
  game.on((type, d) => {
    switch (type) {
      case 'battleStart': log(`${app.data.location.name}: ${app.encounter.name}`, 'start'); break;
      case 'hit': log(`${d.attacker.name} hits ${d.target.name} for ${d.damage}` + (d.raw !== d.damage ? ` (${d.raw}−${d.raw - d.damage})` : '')); break;
      case 'miss': log(`${d.attacker.name} misses ${d.target.name}`); break;
      case 'death': log(`${d.unit.name} dies`); break;
      case 'empty': if (!app.edit.on) log(!d.heroes ? 'Party empty' : 'No enemies', 'defeat'); break;
      case 'battleEnd':
        log(d.result === 'victory' ? 'Victory' : 'Defeat', d.result);
        app.runtime.restartTimer = 0;
        app.save();
        app.ui.showPopup(d.result);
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
      if (st.phase === 'ended' && app.settings.autoRestart) {
        app.runtime.restartTimer += realDt;
        if (app.runtime.restartTimer >= app.settings.autoRestartDelay) app.resetBattle();
      }
    }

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

    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', () => app.renderer.resize());
  document.addEventListener('visibilitychange', () => { last = performance.now(); });

  app.resetBattle();
  app.ui.refresh(true);
  requestAnimationFrame(frame);
})(window.G = window.G || {});
