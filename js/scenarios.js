// Scenarios: scripted test runs. DOM-free core (Node-compatible) + browser UI.
//
// Full Test Suite: for 1-4 Adventurers vs each other template, search for the enemy
// count where the Adventurers win about half the time.
//   Run `battles` fights (default 10) at a count n.
//   n = 1 and win < 50%  -> done (break-even below 1).
//   win = 100%           -> double n (or bisect if a losing count is known).
//   win >= 50%           -> add 1 enemy per full 10 points above 50 (min 1);
//                           50-59% with n+1 already losing, or 0 to add -> done.
//   win < 50%            -> if n-1 won >= 50% done, else bisect between the best
//                           winning count and n.
//   Capped at maxEnemies. Break-even is interpolated between the last winning
//   and first losing count.
(function (root) {
  const isNode = typeof window === 'undefined';
  const G = isNode ? null : (window.G = window.G || {});
  const dep = (name, file) => (isNode ? require('./' + file)[name] : G[name]);

  // One matchup's search.
  class Search {
    constructor(nAdv, enemy, opts) {
      this.nAdv = nAdv; this.enemy = enemy;
      this.battles = opts.battles; this.max = opts.maxEnemies;
      this.tested = {};       // n -> { wins, n, time }
      this.next = 1;
      this.done = false;
    }
    rate(n) { const t = this.tested[n]; return t ? (100 * t.wins) / t.battles : null; }
    report(n, wins, time) {
      this.tested[n] = { wins, battles: this.battles, time };
      const w = this.rate(n);
      const winning = Object.keys(this.tested).map(Number).filter((k) => this.rate(k) >= 50);
      const losing = Object.keys(this.tested).map(Number).filter((k) => this.rate(k) < 50);
      const hi = winning.length ? Math.max(...winning) : 0;           // best count still won
      const lo = losing.length ? Math.min(...losing.filter((k) => k > hi).concat([Infinity])) : Infinity; // first loss above it
      if (n === 1 && w < 50) { this.done = true; return; }
      if (w >= 50 && n >= this.max) { this.done = true; return; }
      let want;
      if (w >= 100) want = n * 2;
      else if (w >= 50) want = n + Math.max(1, Math.floor((w - 50) / 10));
      else want = Math.floor((hi + n) / 2);
      if (w >= 50 && w < 60 && (this.rate(n + 1) !== null && this.rate(n + 1) < 50)) { this.done = true; return; }
      // Stay inside the bracket (hi, lo).
      if (lo !== Infinity && want >= lo) want = Math.floor((hi + lo) / 2);
      want = Math.min(want, this.max);
      if (want <= hi || want === n || this.tested[want] || (lo !== Infinity && lo - hi <= 1)) { this.done = true; return; }
      this.next = want;
    }
    // Interpolated count at 50% (null = below 1; string '>=N' at the cap).
    breakEven() {
      const ks = Object.keys(this.tested).map(Number).sort((a, b) => a - b);
      const win = ks.filter((k) => this.rate(k) >= 50);
      if (!win.length) return null;
      const a = Math.max(...win);
      const loss = ks.filter((k) => k > a && this.rate(k) < 50);
      if (!loss.length) return { at: a, open: true };
      const b = Math.min(...loss), wa = this.rate(a), wb = this.rate(b);
      return { at: +(a + ((wa - 50) / Math.max(1e-9, wa - wb)) * (b - a)).toFixed(1), open: false };
    }
  }

  const Scenarios = {
    Search,
    DEFAULTS: { battles: 10, maxEnemies: 64, maxTime: 300, party: [1, 2, 3, 4], hero: 'adventurer' },

    // Power per unit. Interim: template cost; gear level replaces it later.
    power(templates, id) { const t = templates[id]; return t && t.cost > 0 ? t.cost : 1; },

    // Power ratio at break-even: enemy power / friendly power (1 = cost matches strength).
    // null below 1 enemy; open = lower bound (cap reached).
    ratio(r, templates, hero) {
      const be = r.breakEven; if (!be) return null;
      const v = (be.at * Scenarios.power(templates, r.enemy)) / (r.nAdv * Scenarios.power(templates, hero || Scenarios.DEFAULTS.hero));
      return { at: +v.toFixed(2), open: be.open };
    },

    enemies(templates, hero) { return Object.keys(templates).filter((id) => id !== hero); },

    // Headless battle, no chests. Returns { win, time }.
    battle(config, templates, items, heroId, nAdv, enemyId, nEnemy, maxTime) {
      const Party = dep('Party', 'party.js'), Game = dep('Game', 'game.js');
      const g = new Game(config);
      g.itemLib = items;
      const F = Array.from({ length: nAdv }, () => Party.newMember(heroId));
      const E = Array.from({ length: nEnemy }, () => Party.newMember(enemyId));
      Party.layout(F, 'friendly', templates, config);
      Party.layout(E, 'enemy', templates, config);
      g.reset([...Party.spawnList(F, templates, 'friendly', items, config), ...Party.spawnList(E, templates, 'enemy', items, config)], true, []);
      const dt = 1 / config.sim.tickRate;
      let k = 0;
      const steps = Math.round(maxTime / dt);
      while (g.state.phase !== 'ended' && k < steps) { g.step(dt); k++; }
      return { win: g.state.result === 'victory', time: g.state.time };
    },

    // Suite: iterates matchups and searches; next() gives the next job,
    // report() feeds results back. Jobs = { nAdv, enemy, n, battles }.
    Suite: class {
      constructor(templates, opts = {}) {
        this.opts = Object.assign({}, Scenarios.DEFAULTS, opts);
        this.list = [];
        for (const nAdv of this.opts.party) for (const e of Scenarios.enemies(templates, this.opts.hero)) this.list.push(new Search(nAdv, e, this.opts));
        this.i = 0;
      }
      get current() { return this.list[this.i] || null; }
      job() {
        while (this.current && this.current.done) this.i++;
        const s = this.current;
        return s ? { nAdv: s.nAdv, enemy: s.enemy, n: s.next, battles: this.opts.battles } : null;
      }
      report(job, wins, time) { this.current.report(job.n, wins, time); }
      progress() { return this.list.length ? (this.i + (this.current && this.current.done ? 1 : 0)) / this.list.length : 1; }
      // Plain result data (for saving and the table).
      results() {
        return this.list.map((s) => ({ nAdv: s.nAdv, enemy: s.enemy, done: s.done, breakEven: s.breakEven(),
          tested: Object.keys(s.tested).map(Number).sort((a, b) => a - b).map((n) => ({ n, win: s.rate(n), time: s.tested[n].time })) }));
      }
    },

    // CSV: one row per tested count.
    csv(results, names, templates, hero) {
      const rows = [['adventurers', 'enemy', 'count', 'win_pct', 'avg_time_s', 'break_even', 'power_adv', 'power_enemy', 'power_ratio']];
      const open = (x, d) => (x ? (x.open ? '>=' + x.at : x.at) : d);
      hero = hero || Scenarios.DEFAULTS.hero;
      for (const r of results) for (const t of r.tested) {
        const ratio = templates ? open(Scenarios.ratio(r, templates, hero), '') : '';
        rows.push([r.nAdv, names[r.enemy] || r.enemy, t.n, t.win.toFixed(0), t.time.toFixed(1), open(r.breakEven, '<1'),
          templates ? Scenarios.power(templates, hero) : '', templates ? Scenarios.power(templates, r.enemy) : '', ratio]);
      }
      return rows.map((r) => r.join(',')).join('\n');
    },
  };

  if (isNode) module.exports = { Scenarios };
  else G.Scenarios = Scenarios;
})(this);
