// Wires everything together: game loop, saving, auto-restart, log hooks.
(function (G) {
  const SAVE_KEY = 'grelth.save.v1';

  const DEFAULT_SETTINGS = {
    autoRestart: false,
    autoRestartDelay: 3,
    menuOpen: false,
    lastTab: 'party',
  };

  function load() {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; }
  }

  const saved = load();
  const game = new G.Game(G.CONFIG, {
    stats: Object.assign(G.Game.emptyStats(), saved.stats || {}),
  });

  const app = {
    game,
    settings: Object.assign({}, DEFAULT_SETTINGS, saved.settings || {}),
    runtime: {
      fps: 0,
      frameMs: 0,
      restartTimer: 0,  // real seconds counted since battle end (when auto-restart is on)
      canvasPx: 0,
      dpr: 1,
      fxCount: 0,
      saveKey: SAVE_KEY,
    },

    save() {
      try { localStorage.setItem(SAVE_KEY, JSON.stringify({ settings: app.settings, stats: game.stats })); } catch {}
    },

    resetBattle() {
      app.runtime.restartTimer = 0;
      app.ui.hidePopup();
      game.reset();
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
  app.ui = new G.UI(app);
  app.debug = new G.Debug(app);
  G.app = app; // handy from the browser console

  // ---- log + stats hooks --------------------------------------------------
  const log = (text, cls) => app.ui.addLog({ battle: game.state.battle, time: game.state.time, text, cls });
  game.on((type, d) => {
    switch (type) {
      case 'battleStart': log('Battle start', 'start'); break;
      case 'hit': log(`${d.attacker.name} hits ${d.target.name} for ${d.damage}`); break;
      case 'miss': log(`${d.attacker.name} misses ${d.target.name}`); break;
      case 'death': log(`${d.unit.name} dies`); break;
      case 'error': log(d.message, 'defeat'); break;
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

  game.reset();
  requestAnimationFrame(frame);
})(window.G = window.G || {});
