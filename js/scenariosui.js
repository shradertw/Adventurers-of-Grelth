// Debug → Scenarios: list of scripted runs. Full Test Suite runs in the background
// (headless, time-sliced) or on screen (Watch).
(function (G) {
  const h = (...a) => G.h(...a);
  const KEY = 'grelth.scenarios.v1';

  class ScenariosUI {
    constructor(app) {
      this.app = app;
      this.root = document.getElementById('scenarios-root');
      this.opts = Object.assign({ battles: 10, view: 'count', maxEnemies: 64, mode: 'background', speed: 8, party: [1, 2, 3, 4] }, this.loadOpts());
      // Default battles per step: 10 -> 40 (opts v2) -> 10 (v3).
      if (!this.opts.v) { if (this.opts.battles === 10) this.opts.battles = 40; this.opts.v = 2; }
      if (this.opts.v === 2) { if (this.opts.battles === 40) this.opts.battles = 10; this.opts.v = 3; }
      this.suite = null;       // running Suite
      this.job = null;         // { nAdv, enemy, n, battles, wins, done, time }
      this.results = this.loadResults();
      this.open = '';          // expanded cell key
      this.watchTimer = 0;
      app.game.on((type, d) => { if (type === 'battleEnd' && this.watching()) this.watchEnded(d); });
    }

    loadOpts() { try { return (JSON.parse(localStorage.getItem(KEY)) || {}).opts || {}; } catch { return {}; } }
    loadResults() { try { return (JSON.parse(localStorage.getItem(KEY)) || {}).results || null; } catch { return null; } }
    persist() { try { localStorage.setItem(KEY, JSON.stringify({ opts: this.opts, results: this.results })); } catch {} }

    running() { return !!this.suite; }
    watching() { return this.running() && this.opts.mode === 'watch'; }

    // ---- control ----------------------------------------------------------
    start() {
      if (this.running()) return;
      const app = this.app;
      this.suite = new G.Scenarios.Suite(app.templates, { battles: this.opts.battles, maxEnemies: this.opts.maxEnemies, party: this.opts.party });
      this.results = null;
      this.started = performance.now();
      app.scenario = { name: 'suite', watch: this.opts.mode === 'watch' };
      this.nextJob();
      if (this.opts.mode === 'watch') this.watchBattle(); else this.tick();
      this.render();
    }

    stop(finished) {
      if (!this.running()) return;
      this.results = this.suite.results();
      this.finished = !!finished;
      this.suite = null; this.job = null;
      clearTimeout(this.tickTimer); clearTimeout(this.watchTimer);
      this.app.scenario = null;
      this.app.game.state.speed = 1;
      this.app.resetBattle();
      this.persist();
      this.render();
    }

    testRoom() { if (this.running()) this.stop(); else { this.app.scenario = null; this.app.resetBattle(); } }

    nextJob() {
      const j = this.suite.job();
      this.job = j ? Object.assign(j, { wins: 0, done: 0, time: 0 }) : null;
      if (!this.job) this.stop(true);
    }

    record(win, time) {
      const j = this.job;
      j.done++; if (win) j.wins++; j.time += time;
      if (j.done >= j.battles) {
        this.suite.report(j, j.wins, j.time / j.done);
        this.results = this.suite.results();
        this.nextJob();
      }
    }

    // Background: run battles in slices so the page stays responsive.
    tick() {
      if (!this.running() || this.opts.mode !== 'background') return;
      const app = this.app, t0 = performance.now();
      while (this.job && performance.now() - t0 < 30) {
        const j = this.job;
        const r = G.Scenarios.battle(app.game.config, app.templates, app.items, 'adventurer', j.nAdv, j.enemy, j.n, G.Scenarios.DEFAULTS.maxTime);
        this.record(r.win, r.time);
      }
      this.renderProgress();
      if (this.running()) this.tickTimer = setTimeout(() => this.tick(), 0);
    }

    // Watch: play each battle in the main view.
    watchBattle() {
      if (!this.watching() || !this.job) return;
      const app = this.app, game = app.game, j = this.job, T = app.templates, cfg = game.config, P = G.Party;
      const F = Array.from({ length: j.nAdv }, () => P.newMember('adventurer'));
      const E = Array.from({ length: j.n }, () => P.newMember(j.enemy));
      P.layout(F, 'friendly', T, cfg); P.layout(E, 'enemy', T, cfg);
      game.itemLib = app.items;
      game.reset([...P.spawnList(F, T, 'friendly', app.items, cfg), ...P.spawnList(E, T, 'enemy', app.items, cfg)], true, []);
      game.state.speed = this.opts.speed;
      app.ui.hidePopup();
      this.renderProgress();
      this.watchCheck();
    }

    // Time cap while watching.
    watchCheck() {
      clearTimeout(this.watchTimer);
      if (!this.watching()) return;
      const game = this.app.game;
      if (game.state.phase !== 'ended' && game.state.time >= G.Scenarios.DEFAULTS.maxTime) { game.state.phase = 'ended'; this.watchEnded({ result: 'defeat', time: game.state.time }); return; }
      this.watchTimer = setTimeout(() => this.watchCheck(), 250);
    }

    watchEnded(d) {
      clearTimeout(this.watchTimer);
      this.record(d.result === 'victory', d.time || this.app.game.state.time);
      if (this.watching()) this.watchTimer = setTimeout(() => this.watchBattle(), 300);
    }

    // ---- view -------------------------------------------------------------
    names() { const n = {}; for (const [id, t] of Object.entries(this.app.templates)) n[id] = t.name; return n; }

    render() {
      const r = this.root; if (!r) return;
      r.innerHTML = '';
      const o = this.opts, run = this.running();
      const num = (k, min, max) => h('input', { type: 'number', min, max, step: 1, value: o[k], disabled: run,
        onchange: (e) => { o[k] = Math.max(min, Math.min(max, Math.round(+e.target.value) || min)); this.persist(); } });
      r.append(
        h('div', { class: 'sc-item' },
          h('div', { class: 'sc-head' }, h('b', {}, 'Test Room'), h('button', { class: 'btn small', onclick: () => this.testRoom() }, 'Start')),
          h('p', { class: 'muted' }, 'Player party vs the encounter.')),
        h('div', { class: 'sc-item' },
          h('div', { class: 'sc-head' }, h('b', {}, 'Full Test Suite'),
            run ? h('button', { class: 'btn small danger', onclick: () => this.stop() }, 'Stop')
              : h('button', { class: 'btn small', onclick: () => this.start() }, 'Run')),
          h('p', { class: 'muted' }, '1–4 Adventurers vs each template; find the count for 50% wins.'),
          h('div', { class: 'sc-opts' },
            h('label', {}, 'Battles/step ', num('battles', 1, 200)),
            h('label', {}, 'Max enemies ', num('maxEnemies', 1, 200)),
            h('label', {}, 'Mode ', h('select', { disabled: run, onchange: (e) => { o.mode = e.target.value; this.persist(); this.render(); } },
              [['background', 'Background'], ['watch', 'Watch']].map(([v, l]) => h('option', { value: v, selected: o.mode === v }, l)))),
            o.mode === 'watch' ? h('label', {}, 'Speed ', h('select', { onchange: (e) => { o.speed = +e.target.value; if (this.watching()) this.app.game.state.speed = o.speed; this.persist(); } },
              [1, 2, 4, 8, 16, 32].map((s) => h('option', { value: s, selected: o.speed === s }, s + 'x')))) : null),
          h('div', { class: 'sc-progress', 'data-sc': 'progress' }),
          h('div', { 'data-sc': 'table' })),
      );
      this.renderProgress();
      this.renderTable();
    }

    renderProgress() {
      const el = this.root && this.root.querySelector('[data-sc="progress"]'); if (!el) return;
      if (!this.running()) {
        el.textContent = this.results ? (this.finished === false ? 'Stopped' : 'Done') : '';
        this.renderTable();
        return;
      }
      const j = this.job, names = this.names(), p = this.suite.progress();
      el.innerHTML = '';
      el.append(h('div', { class: 'sc-bar' }, h('i', { style: `width:${(p * 100).toFixed(1)}%` })),
        h('span', {}, j ? `${j.nAdv} Adv vs ${j.n} ${names[j.enemy] || j.enemy} · ${j.done}/${j.battles} · ${j.wins} won` : ''));
      this.results = this.suite.results();
      this.renderTable();
    }

    renderTable() {
      const el = this.root && this.root.querySelector('[data-sc="table"]'); if (!el) return;
      const res = this.results;
      el.innerHTML = '';
      if (!res || !res.length) return;
      const names = this.names();
      const sizes = [...new Set(res.map((r) => r.nAdv))].sort();
      const enemies = [...new Set(res.map((r) => r.enemy))];
      const by = {}; for (const r of res) by[r.nAdv + ':' + r.enemy] = r;
      const ratio = this.opts.view === 'ratio';
      const cellText = (r) => {
        if (!r || !r.tested.length) return '·';
        const be = ratio ? G.Scenarios.ratio(r, this.app.templates, 'adventurer') : r.breakEven;
        const txt = !be ? (ratio ? '–' : '<1') : be.open ? '≥' + be.at : String(be.at);
        return r.done ? txt : txt + '…';
      };
      const seg = (v, label) => h('button', { class: 'seg-btn' + (this.opts.view === v ? ' on' : ''),
        onclick: () => { this.opts.view = v; this.persist(); this.renderTable(); } }, label);
      const table = h('table', { class: 'sc-table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Enemy'), ...sizes.map((n) => h('th', {}, n + ' Adv')))),
        h('tbody', {}, ...enemies.map((e) => h('tr', {}, h('th', {}, names[e] || e), ...sizes.map((n) => {
          const k = n + ':' + e, r = by[k];
          return h('td', { class: this.open === k ? 'open' : '', onclick: () => { this.open = this.open === k ? '' : k; this.renderTable(); } }, cellText(r));
        })))));
      el.append(h('div', { class: 'seg' }, seg('count', 'Count'), seg('ratio', 'Power ratio')),
        h('p', { class: 'muted' }, ratio ? 'Enemy power ÷ Adventurer power at 50% wins.' : 'Enemies for 50% wins.'), table);
      if (this.open && by[this.open]) {
        const r = by[this.open];
        el.append(h('div', { class: 'sc-curve' },
          h('b', {}, `${r.nAdv} Adventurer${r.nAdv > 1 ? 's' : ''} vs ${names[r.enemy] || r.enemy}`),
          h('div', {}, r.tested.map((t) => `${t.n}: ${t.win.toFixed(0)}% (${t.time.toFixed(0)}s)`).join(' · '))));
      }
      if (!this.running()) {
        el.append(h('div', { class: 'row' },
          h('button', { class: 'btn small', onclick: () => this.exportCsv() }, 'Export CSV'),
          h('button', { class: 'btn small', onclick: () => { this.results = null; this.persist(); this.render(); } }, 'Clear')));
      }
    }

    exportCsv() {
      const csv = G.Scenarios.csv(this.results || [], this.names(), this.app.templates, 'adventurer');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = 'grelth-test-suite.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  }

  G.ScenariosUI = ScenariosUI;
})(window.G = window.G || {});
