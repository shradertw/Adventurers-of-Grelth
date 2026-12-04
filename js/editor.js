// Edit Party: members, templates, encounter allowance/pool, import/export.
(function (G) {
  const { Party, Combat } = G;

  const LABELS = {
    name: 'Name', color: 'Color', shape: 'Shape', sprite: 'Sprite', team: 'Team', cost: 'Cost',
    maxHp: 'HP', strength: 'Str', dexterity: 'Dex', finesse: 'Fin', agility: 'Agi', intelligence: 'Int', constitution: 'Con', endurance: 'End', dodge: 'Dodge', moveSpeed: 'Speed', radius: 'Size',
    experience: 'Exp', family: 'Family', focus: 'Focus', focusMod: 'Mod',
    weapon: 'Melee', ranged: 'Ranged', head: 'Head', torso: 'Torso', arms: 'Arms', hands: 'Hands', legs: 'Legs', feet: 'Feet',
  };
  const pct = (v) => Math.round(v * 100) + '%';

  // One-line combat summary for a resolved unit definition.
  function derivedLine(def, items) {
    const d = Combat.derive(def, items, G.CONFIG);
    const r = d.rangedData;
    const rs = r ? ` · ${r.name} ${Math.round(r.damageBase + def.strength * r.strScale + r.diceCount)}–${Math.round(r.damageBase + def.strength * r.strScale + r.diceCount * r.diceSides)}${r.pellets > 1 ? '×' + r.pellets : ''}` : '';
    return `${d.weaponData.name} ${d.damageMin}–${d.damageMax} · ${+d.attackCooldown.toFixed(2)}s${rs} · Atk ${d.attack} · Def ${+(d.dodgeEff + d.deflect).toFixed(1)} · Stance ${d.maxStance}`;
  }
  const MEMBER_FIELDS = Party.FIELDS.filter((f) => f !== 'team');
  const TEMPLATE_FIELDS = Party.FIELDS;

  // Tiny DOM helper: h('div', { class: 'x', onclick: fn }, child, 'text', ...)
  function h(tag, attrs = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) el.append(c);
    return el;
  }

  class Editor {
    constructor(app) {
      this.app = app;
      this.team = '';
      this.open_ = new Set();   // open <details> keys kept across rebuilds
      this.bindImport();
    }

    open(team) {
      if (this.team && this.team !== team) this.close();
      this.team = team;
      this.app.ui.state.editing = team;
      const panel = document.querySelector(`[data-editor="${team}"]`).parentElement;
      panel.querySelector('.view').hidden = true;
      this.build();
    }

    close() {
      const team = this.team;
      if (!team) return;
      const host = document.querySelector(`[data-editor="${team}"]`);
      host.innerHTML = '';
      host.parentElement.querySelector('.view').hidden = false;
      this.team = '';
      this.app.ui.state.editing = '';
      this.app.ui.refresh(true);
    }

    // Open the editor on one member (from the Edit Mode inspector).
    focusMember(team, uid) {
      const ui = this.app.ui;
      if (!ui.state.menuOpen) ui.setMenu(true);
      ui.setTab(team === 'friendly' ? 'player-party' : 'enemy-party');
      this.open_.add('m:' + uid);
      this.open(team);
      const el = document.querySelector(`[data-key="m:${uid}"]`);
      if (el) el.scrollIntoView({ block: 'start' });
    }

    get party() { return this.app.party(this.team); }
    get templates() { return this.app.templates; }

    changed() {
      this.app.save();
      this.app.debug.signature = ''; // structure may have changed
    }

    status(msg) {
      const el = document.querySelector(`[data-editor="${this.team}"] .ed-status`);
      if (el) { el.textContent = msg; clearTimeout(this.statusT); this.statusT = setTimeout(() => (el.textContent = ''), 2500); }
    }

    // Rebuild after the current event, keeping focus on the same field.
    rebuild() {
      setTimeout(() => {
        const f = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.f : '';
        this.build();
        if (f) { const el = document.querySelector(`[data-f="${f}"]`); if (el) el.focus(); }
      }, 0);
    }

    // ---- build -------------------------------------------------------------
    build() {
      if (!this.team) return;
      const host = document.querySelector(`[data-editor="${this.team}"]`);
      const scroll = document.getElementById('tab-body').scrollTop;
      host.innerHTML = '';
      const { app, team } = this;

      host.append(h('div', { class: 'panel-head' },
        h('b', {}, 'Edit Party'),
        h('span', { class: 'ed-status muted' }),
        h('span', { class: 'spacer' }),
        team === 'enemy' ? h('button', { class: 'btn small', onclick: () => { app.resetBattle(); this.build(); } }, 'Re-roll') : null,
        h('button', { class: 'btn small', onclick: () => app.respawn(true) }, 'Restart'),
        h('button', { class: 'btn small primary', onclick: () => this.close() }, 'Done'),
      ));

      if (team === 'enemy') host.append(this.buildEncounter());
      else host.append(this.buildPartyName());

      // Members
      const cost = Party.cost(this.party.members, this.templates);
      host.append(h('h3', {}, `Members · ${this.party.members.length}` + (team === 'enemy' ? ` · Power ${cost}` : '')));
      for (const m of this.party.members) host.append(this.buildMember(m));
      host.append(this.buildAdd());

      // Templates
      host.append(h('div', { class: 'panel-head sub' },
        h('h3', {}, 'Templates'),
        h('button', { class: 'btn small', onclick: () => this.openImport() }, 'Import'),
      ));
      for (const [id, t] of Object.entries(this.templates)) {
        if (t.team === team) host.append(this.buildTemplate(id, t));
      }
      document.getElementById('tab-body').scrollTop = scroll;
    }

    buildPartyName() {
      const p = this.app.data.playerParty;
      return h('label', { class: 'num row' }, 'Name ',
        h('input', { type: 'text', value: p.name, onchange: (e) => { p.name = e.target.value; this.changed(); } }));
    }

    buildEncounter() {
      const enc = this.app.encounter;
      const input = h('input', { type: 'number', min: 0, step: 1, value: enc.allowance });
      const set = (v) => { enc.allowance = Math.max(0, Math.round(v) || 0); input.value = enc.allowance; this.changed(); };
      input.addEventListener('change', () => set(+input.value));
      const pool = Object.entries(this.templates).filter(([, t]) => t.team === 'enemy');
      return h('div', {},
        h('h3', {}, enc.name),
        h('div', { class: 'row stepper-row' }, 'Power ',
          h('div', { class: 'stepper' },
            h('button', { class: 'btn small', onclick: () => set(enc.allowance - 1) }, '−'),
            input,
            h('button', { class: 'btn small', onclick: () => set(enc.allowance + 1) }, '+'),
          )),
        h('div', { class: 'pool' }, pool.map(([id, t]) => h('label', { class: 'check' },
          h('input', {
            type: 'checkbox', checked: enc.pool.includes(id),
            onchange: (e) => {
              enc.pool = e.target.checked ? [...new Set([...enc.pool, id])] : enc.pool.filter((p) => p !== id);
              this.changed();
            },
          }),
          `${t.name} (${t.cost})`))),
      );
    }

    // A <details> block that remembers its open state.
    details(key, summary, body) {
      const d = h('details', { class: 'ed-item', 'data-key': key }, h('summary', {}, summary), body);
      d.open = this.open_.has(key);
      d.addEventListener('toggle', () => (d.open ? this.open_.add(key) : this.open_.delete(key)));
      return d;
    }

    summary(def, extra) {
      return [h('span', { class: 'swatch ' + def.shape, style: `background:${def.color}` }),
        h('span', { class: 'ed-name' }, def.name), h('span', { class: 'muted' }, extra)];
    }

    buildMember(m) {
      const T = this.templates;
      const def = Party.resolve(m, T);
      const base = T[m.template] || {};
      const tplName = base.name || m.template;
      const nChanged = Object.keys(m.overrides).length;

      const fields = this.fieldGrid('m:' + m.uid, MEMBER_FIELDS, (k) => def[k], (k) => k in m.overrides, (k, v) => {
        if (v === base[k]) delete m.overrides[k]; else m.overrides[k] = v;
        this.changed();
        this.rebuild();
      });
      const ov = m.overrides.armor || {};
      const armor = this.armorGrid('m:' + m.uid, (s) => def.armor[s], (s) => s in ov, (s, v) => {
        const a = Object.assign({}, m.overrides.armor);
        if (v === ((base.armor || {})[s] || '')) delete a[s]; else a[s] = v;
        if (Object.keys(a).length) m.overrides.armor = a; else delete m.overrides.armor;
        this.changed();
        this.rebuild();
      });

      const actions = h('div', { class: 'ed-actions' },
        h('button', { class: 'btn small', onclick: () => this.saveMember(m) }, 'Save'),
        h('button', { class: 'btn small', onclick: () => this.exportDef(Party.resolve(m, T), Party.slug(def.name)) }, 'Export'),
        nChanged ? h('button', { class: 'btn small', onclick: () => { m.overrides = {}; this.changed(); this.build(); } }, 'Clear') : null,
        h('button', { class: 'btn small danger', onclick: () => this.removeMember(m) }, 'Remove'),
      );

      return this.details('m:' + m.uid,
        this.summary(def, `${def.name !== tplName ? ' ' + tplName : ''}${nChanged ? '*' : ''} · ${def.cost}`),
        h('div', { class: 'ed-body' }, h('p', { class: 'derived muted' }, derivedLine(def, this.app.items)), fields, armor,
          this.tendencyGrid('m:' + m.uid, def.tendencies, (k, v) => {
            m.tendencies = Object.assign({}, def.tendencies, { [k]: v });
            this.changed();
            this.rebuild();
          }),
          this.famGrid('m:' + m.uid, def.familiarity, G.Exp.base(def.experience, def.expXp, G.CONFIG), (cat, k, v) => {
            const p = m.progress || (m.progress = { expXp: 0, familiarity: Party.emptyFam() });
            p.familiarity[cat] = p.familiarity[cat] || {};
            p.familiarity[cat][k] = v;
            this.changed();
            this.rebuild();
          }, { value: def.expXp, set: (v) => {
            const p = m.progress || (m.progress = { expXp: 0, familiarity: Party.emptyFam() });
            p.expXp = v;
            this.changed();
            this.rebuild();
          } }),
          actions));
    }

    buildAdd() {
      const opts = Object.entries(this.templates).filter(([, t]) => t.team === this.team);
      const sel = h('select', {}, opts.map(([id, t]) => h('option', { value: id }, `${t.name} (${t.cost})`)));
      return h('div', { class: 'row add-row' }, sel,
        h('button', { class: 'btn small', onclick: () => this.addMember(sel.value) }, 'Add'));
    }

    buildTemplate(id, t) {
      const base = G.CONFIG.unitTemplates[id];
      const modified = base && JSON.stringify(Party.sanitize(base)) !== JSON.stringify(Party.sanitize(t));
      const fields = this.fieldGrid('t:' + id, TEMPLATE_FIELDS, (k) => t[k], () => false, (k, v) => {
        t[k] = v;
        this.changed();
        this.rebuild();
      });
      if (!t.armor) t.armor = Party.emptyArmor();
      const armor = this.armorGrid('t:' + id, (s) => t.armor[s] || '', () => false, (s, v) => {
        t.armor[s] = v;
        this.changed();
        this.rebuild();
      });
      const actions = h('div', { class: 'ed-actions' },
        t.team === this.team ? h('button', { class: 'btn small', onclick: () => this.addMember(id) }, 'Add') : null,
        h('button', { class: 'btn small', onclick: () => this.exportDef(t, id) }, 'Export'),
        base
          ? (modified ? h('button', { class: 'btn small', onclick: () => { this.app.data.templates[id] = Party.clone(base); this.changed(); this.build(); } }, 'Reset') : null)
          : h('button', { class: 'btn small danger', onclick: () => this.deleteTemplate(id) }, 'Delete'),
      );
      return this.details('t:' + id,
        this.summary(t, `${Party.slug(t.name) !== id ? ' ' + id : ''}${modified ? '*' : ''}${t.custom ? ' · saved' : ''} · ${t.cost}`),
        h('div', { class: 'ed-body' }, h('p', { class: 'derived muted' }, derivedLine(Party.resolve({ template: id }, this.templates), this.app.items)), fields, armor,
          this.tendencyGrid('t:' + id, Object.assign(Party.neutralTendencies(), t.tendencies), (k, v) => {
            t.tendencies = Object.assign(Party.neutralTendencies(), t.tendencies, { [k]: v });
            this.changed();
            this.rebuild();
          }),
          this.famGrid('t:' + id, Object.assign(Party.emptyFam(), t.familiarity), t.experience || 1, (cat, k, v) => {
            t.familiarity = Object.assign(Party.emptyFam(), t.familiarity);
            t.familiarity[cat] = Object.assign({}, t.familiarity[cat], { [k]: v });
            this.changed();
            this.rebuild();
          }),
          actions));
    }

    // Grid of inputs. get(k) -> value, isChanged(k) -> bool, set(k, v).
    fieldGrid(prefix, keys, get, isChanged, set) {
      const grid = h('div', { class: 'ed-grid' });
      for (const k of keys) {
        const v = get(k);
        let input;
        if (k === 'shape') {
          input = h('select', {}, ['circle', 'square'].map((s) => h('option', { value: s, selected: s === v }, s)));
        } else if (k === 'team') {
          input = h('select', {}, ['friendly', 'enemy'].map((s) => h('option', { value: s, selected: s === v }, s)));
        } else if (k === 'focus' || k === 'focusMod') {
          const T = G.Targeting, list = k === 'focus' ? T.FOCUS : T.MODS, lab = k === 'focus' ? T.FOCUS_LABELS : T.MOD_LABELS;
          input = h('select', {}, list.map((o) => h('option', { value: o, selected: o === v }, lab[o])));
        } else if (k === 'weapon') {
          input = this.itemSelect((it) => it.kind === 'weapon' && !it.ranged, v);
        } else if (k === 'ranged') {
          input = this.itemSelect((it) => it.kind === 'weapon' && it.ranged, v);
        } else if (k === 'color') {
          input = h('input', { type: 'color', value: v });
        } else if (Party.NUM_FIELDS.includes(k)) {
          input = h('input', { type: 'number', step: 'any', value: v });
        } else {
          input = h('input', { type: 'text', value: v });
        }
        input.dataset.f = prefix + ':' + k;
        input.addEventListener('change', () => {
          let val = input.value;
          if (Party.NUM_FIELDS.includes(k)) { val = parseFloat(val); if (!Number.isFinite(val)) return; }
          set(k, val);
        });
        grid.append(h('label', { class: (isChanged(k) ? 'changed' : '') + (k === 'weapon' || k === 'ranged' ? ' wide' : '') }, h('span', {}, LABELS[k] || k), input));
      }
      return grid;
    }

    // <select> of library items matching filter, with "—" for none.
    itemSelect(filter, value) {
      const opts = Object.entries(this.app.items).filter(([, it]) => filter(it));
      return h('select', { class: 'item-sel' }, h('option', { value: '', selected: !value }, '—'),
        opts.map(([id, it]) => h('option', { value: id, selected: id === value }, it.name)));
    }

    // One dropdown per armor slot.
    armorGrid(prefix, get, isChanged, set) {
      const grid = h('div', { class: 'ed-grid armor-grid' });
      for (const s of Party.SLOTS) {
        const input = this.itemSelect((it) => it.kind === 'armor' && it.slot === s, get(s));
        input.dataset.f = prefix + ':armor.' + s;
        input.addEventListener('change', () => set(s, input.value));
        grid.append(h('label', { class: isChanged(s) ? 'changed' : '' }, h('span', {}, LABELS[s]), input));
      }
      return grid;
    }

    // Personality weights (1 = neutral), collapsed by default.
    tendencyGrid(prefix, values, set) {
      const grid = h('div', { class: 'ed-grid' });
      for (const k of Party.TENDENCY_KEYS) {
        const input = h('input', { type: 'number', step: 0.05, min: 0, value: values[k] });
        input.dataset.f = prefix + ':tend.' + k;
        input.addEventListener('change', () => { const v = parseFloat(input.value); if (Number.isFinite(v) && v >= 0) set(k, v); });
        grid.append(h('label', { class: values[k] !== 1 ? 'tilted' : '' }, h('span', {}, k[0].toUpperCase() + k.slice(1)), input));
      }
      const d = h('details', { class: 'sub tend' }, h('summary', {}, 'Tendencies'), grid);
      const key = prefix + ':tend';
      d.open = this.open_.has(key);
      d.addEventListener('toggle', (e) => { e.stopPropagation(); d.open ? this.open_.add(key) : this.open_.delete(key); });
      return d;
    }

    // Familiarity xp per category (multiplier shown), optional Battle XP, add row.
    famGrid(prefix, fam, E, set, battleXp) {
      const X = G.Exp, cfg = G.CONFIG;
      const grid = h('div', { class: 'ed-grid fam-grid' });
      if (battleXp) {
        const input = h('input', { type: 'number', step: 'any', min: 0, value: battleXp.value });
        input.dataset.f = prefix + ':expXp';
        input.addEventListener('change', () => { const v = parseFloat(input.value); if (Number.isFinite(v) && v >= 0) battleXp.set(v); });
        grid.append(h('label', {}, h('span', {}, `Battle XP · E ${(+E.toFixed(3))}`), input));
      }
      for (const cat of Party.FAM_CATS) {
        for (const [k, xp] of Object.entries(fam[cat] || {})) {
          const input = h('input', { type: 'number', step: 'any', min: 0, value: +(+xp).toFixed(1) });
          input.dataset.f = `${prefix}:fam.${cat}.${k}`;
          input.addEventListener('change', () => { const v = parseFloat(input.value); if (Number.isFinite(v) && v >= 0) set(cat, k, v); });
          grid.append(h('label', {}, h('span', {}, `${cat} · ${k} ×${(+X.mult(xp, E, cfg).toFixed(2))}`), input));
        }
      }
      const catSel = h('select', {}, Party.FAM_CATS.map((c) => h('option', { value: c }, c)));
      const keyIn = h('input', { type: 'text', placeholder: 'key' });
      const add = h('div', { class: 'row add-row' }, catSel, keyIn,
        h('button', { class: 'btn small', onclick: () => { const k = keyIn.value.trim(); if (k) set(catSel.value, k, 0); } }, 'Add'));
      const d = h('details', { class: 'sub tend' }, h('summary', {}, 'Familiarity'), grid, add);
      const key = prefix + ':fam';
      d.open = this.open_.has(key);
      d.addEventListener('toggle', (e) => { e.stopPropagation(); d.open ? this.open_.add(key) : this.open_.delete(key); });
      return d;
    }

    // ---- actions -----------------------------------------------------------
    addMember(templateId) {
      if (!templateId) return;
      const m = Party.newMember(templateId);
      this.party.members.push(m);
      this.open_.add('m:' + m.uid);
      this.changed();
      this.build();
      this.status('Added');
    }

    removeMember(m) {
      this.party.members = this.party.members.filter((x) => x !== m);
      this.changed();
      this.build();
    }

    // Member -> new reusable template; the member then uses it.
    saveMember(m) {
      const T = this.app.data.templates;
      const def = Party.resolve(m, T);
      const id = Party.uniqueId(def.name, T);
      T[id] = Object.assign(Party.sanitize(def, this.team), { team: this.team, custom: true });
      m.template = id;
      m.overrides = {};
      this.changed();
      this.build();
      this.status(`Saved ${id}`);
    }

    deleteTemplate(id) {
      const used = [...this.app.data.playerParty.members, ...this.app.enemyParty.members].some((m) => m.template === id);
      if (used) { this.status('In use'); return; }
      delete this.app.data.templates[id];
      for (const enc of this.app.data.location.encounters) enc.pool = enc.pool.filter((p) => p !== id);
      this.changed();
      this.build();
    }

    async exportDef(def, id) {
      this.status(await this.exportText(Party.exportJSON(def, id, this.app.items), id));
    }

    // Download a .json file and copy the JSON; returns a status string.
    async exportText(json, id) {
      let downloaded = false, copied = false;
      try {
        const a = h('a', { href: URL.createObjectURL(new Blob([json], { type: 'application/json' })), download: `${id}.json` });
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        downloaded = true;
      } catch {}
      try {
        if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(json); copied = true; }
      } catch {}
      return [downloaded && 'Downloaded', copied && 'Copied'].filter(Boolean).join(' + ') || 'Export failed';
    }

    // ---- import dialog -----------------------------------------------------
    bindImport() {
      const dlg = document.getElementById('import');
      const text = document.getElementById('import-text');
      const msg = document.getElementById('import-msg');
      document.getElementById('import-file').addEventListener('change', async (e) => {
        const f = e.target.files[0];
        if (f) text.value = await f.text();
        e.target.value = '';
      });
      dlg.addEventListener('click', (e) => {
        const a = e.target.closest('[data-action]');
        if (!a) return;
        if (a.dataset.action === 'import-cancel') dlg.hidden = true;
        if (a.dataset.action === 'import-go') {
          try {
            const parsed = Party.parseImport(text.value, this.team || 'enemy');
            if (!parsed.units.length && !parsed.items.length) throw new Error('Nothing to import');
            const out = Party.applyImport(parsed, this.app.data.templates, this.app.data.items);
            this.changed();
            dlg.hidden = true;
            const msgText = 'Imported ' + [...out.units, ...out.items].join(', ');
            if (this.team) { this.build(); this.status(msgText); }
            if (this.app.itemsUI) { this.app.itemsUI.build(); this.app.itemsUI.status(msgText); }
          } catch (err) {
            msg.textContent = 'Invalid JSON: ' + err.message;
          }
        }
      });
    }

    openImport() {
      document.getElementById('import-text').value = '';
      document.getElementById('import-msg').textContent = '';
      document.getElementById('import').hidden = false;
    }
  }

  G.Editor = Editor;
  G.h = h;
})(window.G = window.G || {});
