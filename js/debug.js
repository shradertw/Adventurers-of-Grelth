// Debug tab: controls + an auto-generated viewer/editor for every value in the
// game. Walks objects recursively, so new values show up here without changes.
(function (G) {
  const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

  class Debug {
    constructor(app) {
      this.app = app;
      this.root = document.getElementById('debug-state');
      this.view = 'state';
      // State / Scenarios switch
      document.querySelectorAll('[data-dbgview]').forEach((b) => b.addEventListener('click', () => this.setView(b.dataset.dbgview)));
      this.bindings = [];        // { input, obj, key, kind }
      this.open = new Set(['controls']); // open <details> paths, kept across rebuilds
      this.signature = '';
      this.root.classList.add('dbg');
    }

    // Sections shown, in order. Each is [label, getter].
    sections() {
      const { app } = this;
      const { game, runtime, settings, ui } = app;
      return [
        ['state', () => game.state],
        ['units', () => game.units],
        ['edit', () => app.edit],
        ['camera', () => app.camera],
        ['playerParty', () => app.data.playerParty],
        ['enemyParty', () => app.enemyParty],
        ['location', () => app.data.location],
        ['chests', () => game.chests],
        ['floor', () => game.floor],
        ['templates', () => app.data.templates],
        ['items', () => app.data.items],
        ['runtime', () => runtime],
        ['settings', () => settings],
        ['stats', () => game.stats],
        ['config', () => game.config],
        ['ui', () => ui.state],
      ];
    }

    structureSignature() {
      const { app } = this, g = app.game;
      // Structure only (keys + array lengths), so value changes don't trigger rebuilds.
      const keys = (v) => (v && typeof v === 'object'
        ? (Array.isArray(v) ? '[' + v.map(keys).join(',') + ']' : '{' + Object.keys(v).map((k) => k + ':' + keys(v[k])).join(',') + '}')
        : '');
      return [
        g.units.map((u) => u.id).join(','),
        keys(app.data), keys(app.enemyParty), keys(g.config), JSON.stringify(app.edit),
      ].join('|');
    }

    setView(v) {
      this.view = v;
      document.querySelectorAll('[data-dbgview]').forEach((b) => b.classList.toggle('on', b.dataset.dbgview === v));
      this.root.hidden = v !== 'state';
      document.getElementById('scenarios-root').hidden = v !== 'scenarios';
      if (v === 'scenarios') this.app.scenarios.render(); else this.refresh(true);
    }

    refresh(force) {
      if (this.view !== 'state') return;
      const sig = this.structureSignature();
      if (force || sig !== this.signature || !this.root.childElementCount) {
        this.signature = sig;
        this.build();
      }
      this.updateValues();
    }

    build() {
      this.bindings = [];
      this.root.innerHTML = '';
      this.root.appendChild(this.buildControls());
      for (const [label, get] of this.sections()) {
        this.root.appendChild(this.buildNode(get(), label, label));
      }
    }

    buildControls() {
      const { app } = this;
      const wrap = document.createElement('div');
      wrap.className = 'dbg-controls';
      const btn = (text, fn, cls = '') => {
        const b = document.createElement('button');
        b.className = 'btn small ' + cls;
        b.textContent = text;
        b.addEventListener('click', () => { fn(); this.updateValues(); });
        wrap.appendChild(b);
        return b;
      };

      this.pauseBtn = btn('Pause', () => app.setPaused(!app.game.state.paused));
      btn('Step', () => app.stepOnce());
      for (const sp of [0.25, 1, 2, 4, 8]) {
        const b = btn(sp + 'x', () => { app.game.state.speed = sp; });
        b.dataset.speed = sp;
      }
      btn('Reset', () => app.resetBattle());
      btn('Kill enemies', () => app.game.killTeam('enemy'));
      btn('Kill party', () => app.game.killTeam('friendly'));
      btn('Reset Loot', () => app.resetLoot());

      return this.buildEditControls(wrap);
    }

    // Edit Mode: toggle + Add/Edit/Remove + team/template for Add.
    buildEditControls(top) {
      const { app } = this, e = app.edit, h = G.h;
      const frag = document.createDocumentFragment();
      frag.append(top);
      const modeBtn = (m, label) => h('button', {
        class: 'btn small' + (e.mode === m ? ' on' : ''),
        onclick: () => { e.mode = m; e.selected = ''; app.editMode.closeInspector(); this.build(); },
      }, label);
      const teamSel = h('select', { onchange: (ev) => { e.addTeam = ev.target.value; e.addTemplate = ''; this.build(); } },
        ['friendly', 'enemy'].map((t) => h('option', { value: t, selected: t === e.addTeam }, t)));
      const tpls = Object.entries(app.templates);
      if (!tpls.some(([id]) => id === e.addTemplate)) e.addTemplate = tpls.length ? tpls[0][0] : '';
      const tplSel = h('select', { onchange: (ev) => { e.addTemplate = ev.target.value; } },
        tpls.map(([id, t]) => h('option', { value: id, selected: id === e.addTemplate }, t.name)));

      frag.append(h('div', { class: 'dbg-controls' },
        h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: e.on, onchange: (ev) => { app.editMode.setOn(ev.target.checked); this.build(); } }),
          'Edit Mode'),
        e.on ? [modeBtn('add', 'Add'), modeBtn('edit', 'Edit'), modeBtn('remove', 'Remove')] : null,
      ));
      if (e.on && e.mode === 'add') frag.append(h('div', { class: 'dbg-controls' }, teamSel, tplSel));
      return frag;
    }

    buildNode(value, label, path) {
      if (value !== null && typeof value === 'object') {
        const d = document.createElement('details');
        const s = document.createElement('summary');
        const n = Array.isArray(value) ? `[${value.length}]` : '';
        s.textContent = label + (n ? ' ' + n : '');
        if (Array.isArray(value)) {
          // Name array items by unit name where possible
          value.forEach((v, i) => {
            const nm = v && typeof v === 'object' && v.name ? `${i}: ${v.name}${v.id ? ' #' + v.id : ''}` : String(i);
            d.appendChild(this.buildNode(v, nm, path + '.' + i));
          });
        } else {
          for (const k of Object.keys(value)) d.appendChild(this.buildNode(value[k], k, path + '.' + k));
        }
        d.prepend(s);
        d.open = this.open.has(path);
        d.addEventListener('toggle', (e) => {
          e.stopPropagation();
          if (d.open) this.open.add(path); else this.open.delete(path);
        });
        return d;
      }
      return this.buildLeaf(label, path);
    }

    buildLeaf(label, path) {
      // Re-resolve the owning object by path so edits hit the live object.
      const parts = path.split('.');
      const key = parts.pop();
      const getObj = () => {
        const sec = this.sections().find(([l]) => l === parts[0]);
        let o = sec[1]();
        for (const p of parts.slice(1)) o = o == null ? o : o[p];
        return o;
      };
      const obj = getObj();
      const v = obj[key];

      const row = document.createElement('div');
      row.className = 'leaf';
      const name = document.createElement('span');
      name.textContent = label;
      name.title = path;
      row.appendChild(name);

      const input = document.createElement('input');
      let kind;
      if (typeof v === 'boolean') { kind = 'bool'; input.type = 'checkbox'; }
      else if (typeof v === 'number') { kind = 'num'; input.type = 'number'; input.step = 'any'; }
      else if (isHex(v)) { kind = 'color'; input.type = 'color'; }
      else { kind = 'str'; input.type = 'text'; }
      row.appendChild(input);

      const b = { input, getObj, key, kind, section: parts[0] };
      input.addEventListener('change', () => this.write(b));
      this.bindings.push(b);
      return row;
    }

    write(b) {
      const obj = b.getObj();
      if (!obj) return;
      let v;
      if (b.kind === 'bool') v = b.input.checked;
      else if (b.kind === 'num') { v = parseFloat(b.input.value); if (!Number.isFinite(v)) return; }
      else v = b.input.value;
      obj[b.key] = v;
      if (b.section === 'settings') { this.app.save(); this.app.ui.syncSettings(); }
      if (['stats', 'playerParty', 'location', 'templates', 'items'].includes(b.section)) this.app.save();
      if (b.section === 'config' && b.key === 'size') this.app.renderer.resize();
    }

    updateValues() {
      const active = document.activeElement;
      for (const b of this.bindings) {
        if (b.input === active) continue;
        const obj = b.getObj();
        if (!obj) continue;
        const v = obj[b.key];
        if (b.kind === 'bool') b.input.checked = !!v;
        else if (b.kind === 'num') {
          const s = Number.isInteger(v) ? String(v) : (+v).toFixed(3).replace(/\.?0+$/, '');
          if (b.input.value !== s) b.input.value = s;
        } else if (b.input.value !== String(v)) b.input.value = v;
      }
      if (this.pauseBtn) this.pauseBtn.textContent = this.app.game.state.paused ? 'Resume' : 'Pause';
      this.root.querySelectorAll('[data-speed]').forEach((el) =>
        el.classList.toggle('on', +el.dataset.speed === this.app.game.state.speed));
    }
  }

  G.Debug = Debug;
})(window.G = window.G || {});
