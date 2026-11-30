// Debug tab: controls + an auto-generated viewer/editor for every value in the
// game. Walks objects recursively, so new values show up here without changes.
(function (G) {
  const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

  class Debug {
    constructor(app) {
      this.app = app;
      this.root = document.getElementById('debug-panel');
      this.bindings = [];        // { input, obj, key, kind }
      this.open = new Set(['controls']); // open <details> paths, kept across rebuilds
      this.signature = '';
      this.root.classList.add('dbg');
    }

    // Sections shown, in order. Each is [label, getter].
    sections() {
      const { game, runtime, settings, ui } = this.app;
      return [
        ['state', () => game.state],
        ['units', () => game.units],
        ['runtime', () => runtime],
        ['settings', () => settings],
        ['stats', () => game.stats],
        ['config', () => game.config],
        ['ui', () => ui.state],
      ];
    }

    structureSignature() {
      const g = this.app.game, c = g.config;
      return [
        g.units.map((u) => u.id).join(','),
        c.party.length, c.enemies.length, c.spawns.hero.length, c.spawns.enemy.length,
        Object.keys(c.unitTypes).join(','),
      ].join('|');
    }

    refresh(force) {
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
      btn('Kill party', () => app.game.killTeam('hero'));

      const sel = document.createElement('select');
      for (const k of Object.keys(app.game.config.unitTypes)) {
        const o = document.createElement('option');
        o.value = k; o.textContent = k;
        sel.appendChild(o);
      }
      wrap.appendChild(sel);
      btn('Spawn', () => { app.game.spawnAt(sel.value); app.ui.hidePopup(); });
      return wrap;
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
      if (b.section === 'stats') this.app.save();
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
