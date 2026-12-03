// Stats tab: scope (History / Battle), group (Parties / Units), chart type
// (Line / Bar / Table), stat chips, legend toggles, history window.
(function (G) {
  const h = (...a) => G.h(...a);
  // Validated categorical order (dark steps) and party colors.
  const PALETTE = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
  const PARTY = { friendly: '#338ced', enemy: '#eb6263' };
  const OTHER = '#8a8070';

  class StatsUI {
    constructor(app) {
      this.app = app;
      this.root = document.getElementById('stats-charts');
      const d = { scope: 'history', battle: 0, group: 'parties', type: 'line', metric: 'damageDealt', hidden: [] };
      this.s = app.settings.statsUi = Object.assign(d, app.settings.statsUi);
      this.root.innerHTML = '';
      this.controls = h('div', { class: 'stats-ctl' });
      this.chips = h('div', { class: 'chips' });
      this.chartHost = h('div', {});
      this.table = h('div', { class: 'stats-table' });
      this.legend = h('div', { class: 'legend' });
      this.footer = h('div', { class: 'row stats-foot' });
      this.root.append(this.controls, this.chips, this.chartHost, this.table, this.legend, this.footer);
      this.chart = new G.Chart(this.chartHost);
      window.addEventListener('resize', () => { if (this.visible()) this.render(); });
    }

    visible() { return this.app.ui.state.menuOpen && this.app.ui.state.tab === 'stats'; }
    get rec() { return this.app.recorder; }
    save() { this.app.save(); }

    seg(options, value, onPick, disabled = []) {
      return h('div', { class: 'seg', role: 'group' }, options.map(([v, label]) => h('button', {
        class: 'seg-btn' + (v === value ? ' on' : ''), 'aria-pressed': String(v === value), disabled: disabled.includes(v) || null,
        onclick: () => { onPick(v); this.render(); },
      }, label)));
    }

    // Labels: player units by current name, enemy units by template name.
    names() {
      const out = {};
      for (const m of this.app.data.playerParty.members) out['friendly:' + m.uid] = G.Party.resolve(m, this.app.templates).name;
      for (const [id, t] of Object.entries(this.app.templates)) out['enemy:' + id] = t.name;
      return out;
    }

    render() {
      const { s, rec } = this;
      const H = rec.history;
      const battles = H.map((r) => r.battle);
      if (s.scope !== 'history' && !battles.includes(s.battle)) s.battle = battles[battles.length - 1] || 0;
      const scope = s.scope === 'history' ? 'history' : s.battle;
      const M = G.Stats.METRICS.filter((m) => !(m.history && (s.scope !== 'history' || s.group !== 'parties')));
      if (!M.some((m) => m.key === s.metric)) s.metric = 'damageDealt';
      const m = G.Stats.Recorder.metric(s.metric);
      const lineOk = s.scope === 'history' && m.kind !== 'cat';
      if (s.type === 'line' && !lineOk) s.type = 'bar';

      // Controls
      this.controls.innerHTML = '';
      const ctl = [
        this.seg([['history', 'History'], ['battle', 'Battle']], s.scope, (v) => { s.scope = v; this.save(); }),
        s.scope === 'battle'
          ? h('select', { class: 'battle-sel', onchange: (e) => { s.battle = +e.target.value; this.save(); this.render(); } },
            [...battles].reverse().map((b) => {
              const r = H.find((x) => x.battle === b);
              return h('option', { value: b, selected: b === s.battle }, `#${b} ${r.result === 'victory' ? 'W' : 'L'}`);
            }))
          : null,
        this.seg([['parties', 'Parties'], ['units', 'Units']], s.group, (v) => { s.group = v; s.hidden = []; this.save(); }),
        this.seg([['line', 'Line'], ['bar', 'Bar'], ['table', 'Table']], s.type, (v) => { s.type = v; this.save(); }, lineOk ? [] : ['line']),
      ];
      this.controls.append(...ctl.filter(Boolean));
      this.chips.innerHTML = '';
      this.chips.append(...M.map((x) => h('button', {
        class: 'chip' + (x.key === s.metric ? ' on' : ''), 'aria-pressed': String(x.key === s.metric),
        onclick: () => { s.metric = x.key; this.save(); this.render(); },
      }, x.label)));

      // Data
      const spec = H.length ? rec.series(s.metric, scope, s.group, this.names()) : { x: [], series: [], m };
      // Colors follow the entity: each player unit / enemy type keeps its slot across views.
      const slots = s.colors || (s.colors = {});
      const slotFor = (k) => {
        if (!(k in slots)) { const used = new Set(Object.values(slots)); let i = 0; while (used.has(i) && i < PALETTE.length) i++; slots[k] = i % PALETTE.length; }
        return PALETTE[slots[k]];
      };
      const dupes = {}, counts = {};
      for (const se of spec.series) counts[se.label] = (counts[se.label] || 0) + 1;
      for (const se of spec.series) {
        if (se.key === 'other') se.color = OTHER;
        else if (s.group === 'parties' || se.key === 'battle') se.color = PARTY[se.team] || PARTY.friendly;
        else se.color = slotFor(se.entity || se.key);
        // Same-name units in one battle: number them
        if (spec.single && s.group === 'units') {
          if (counts[se.label] > 1) { dupes[se.label] = (dupes[se.label] || 0) + 1; se.label = `${se.label} ${dupes[se.label]}`; }
        }
      }
      if (spec.single && s.group === 'units') spec.x = spec.series.map((se) => se.label);
      // Two units of one type in a battle share the type's slot; shift the extras.
      if (spec.single && s.group === 'units') {
        const seen = {};
        for (const se of spec.series) {
          if (se.key === 'other') continue;
          if (seen[se.color]) se.color = PALETTE[(PALETTE.indexOf(se.color) + seen[se.color]) % PALETTE.length];
          seen[se.color] = (seen[se.color] || 0) + 1;
        }
      }
      this.save();
      const fmt = (v, axis) => {
        if (v == null) return '–';
        if (m.pct) return Math.round(v * 100) + '%';
        if (m.unit === 's') return (axis ? Math.round(v) : (+v).toFixed(1)) + 's';
        return Number.isInteger(v) ? String(v) : (+v).toFixed(axis ? 0 : 1);
      };
      const shown = spec.series.filter((se) => !s.hidden.includes(se.key));
      const view = { x: spec.x, series: shown, fmt, yMax: m.pct ? 1 : undefined };

      // Chart or table
      this.chartHost.hidden = s.type === 'table';
      this.table.hidden = s.type !== 'table';
      if (!H.length) {
        this.chartHost.hidden = false; this.table.hidden = true;
        this.chart.render({ x: [], series: [], fmt }, 'bar');
      } else if (s.type === 'table') {
        this.table.innerHTML = '';
        this.table.append(h('table', {},
          h('thead', {}, h('tr', {}, h('th', {}, spec.xTitle || ''), shown.map((se) => h('th', {}, se.label)))),
          h('tbody', {}, spec.x.map((lab, i) => {
            if (spec.single) {
              const se = shown.find((q) => q.values[i] != null);
              return se ? h('tr', {}, h('td', {}, lab), shown.map((q) => h('td', {}, q === se ? fmt(q.values[i]) : ''))) : null;
            }
            return h('tr', {}, h('td', {}, lab), shown.map((se) => h('td', {}, fmt(se.values[i]))));
          }).filter(Boolean))));
      } else {
        this.chart.render(view, s.type);
      }

      // Legend (always for 2+ series): tap to show/hide
      this.legend.innerHTML = '';
      if (spec.series.length > 1) {
        this.legend.append(...spec.series.map((se) => {
          const off = s.hidden.includes(se.key);
          return h('button', {
            class: 'legend-item' + (off ? ' off' : ''), 'aria-pressed': String(!off),
            onclick: () => {
              s.hidden = off ? s.hidden.filter((k) => k !== se.key) : [...s.hidden, se.key];
              this.save(); this.render();
            },
          }, h('span', { class: 'legend-key', style: `background:${se.color}` }), se.label);
        }));
      }

      // Window
      this.footer.innerHTML = '';
      const win = h('input', { type: 'number', min: 5, max: 500, step: 5, value: rec.window });
      win.addEventListener('change', () => {
        const v = Math.max(5, Math.min(500, Math.round(+win.value) || 50));
        rec.window = v; rec.trim(); this.app.saveStats(); this.render();
      });
      this.footer.append(h('span', { class: 'muted' }, `${H.length} battles`), h('span', { class: 'spacer' }), h('label', { class: 'num' }, 'Keep', win));
    }
  }

  G.StatsUI = StatsUI;
})(window.G = window.G || {});
