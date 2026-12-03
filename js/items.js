// Items tab: weapon + armor library. Edit, New, Copy, Import, Export, Reset/Delete.
// Editing an item changes every unit using it (on next restart).
(function (G) {
  const { Party, Combat } = G;
  const h = (...a) => G.h(...a);

  const LABELS = {
    name: 'Name', type: 'Type', damageBase: 'Dmg base', diceCount: 'Dice', diceSides: 'Sides',
    attackValue: 'AV', accuracy: 'Accuracy', deflect: 'Deflect', weight: 'Weight', reach: 'Reach', aoeRadius: 'AoE',
    verb: 'Verb', dtype: 'Damage', projectile: 'Shape', strScale: 'Str ×', rangeMin: 'Min range', rangeMax: 'Max range',
    projectileSpeed: 'Speed', attackTime: 'Attack (s)', pellets: 'Pellets', spread: 'Spread °', stance: 'Stance ×',
    slot: 'Slot', material: 'Material', drFlat: 'DR flat', drPct: 'DR %', hindrance: 'Hindrance',
  };
  const ZONE_LABELS = { head: 'Head', torso: 'Torso', upperArm: 'Upper arm', forearm: 'Forearm', hand: 'Hand', thigh: 'Thigh', shin: 'Shin', foot: 'Foot' };
  const MATERIALS = ['cloth', 'leather', 'chain', 'plate'];
  const pct = (v) => Math.round(v * 100) + '%';

  class ItemsUI {
    constructor(app) {
      this.app = app;
      this.root = document.getElementById('items-panel');
      this.open_ = new Set();
      this.build();
    }

    get items() { return this.app.data.items; }

    status(msg) {
      const el = this.root.querySelector('.ed-status');
      if (el) { el.textContent = msg; clearTimeout(this.t); this.t = setTimeout(() => (el.textContent = ''), 2500); }
    }

    changed() {
      this.app.save();
      this.app.debug.signature = '';
      if (this.app.editor.team) this.app.editor.rebuild(); // dropdowns + derived lines
    }

    rebuild() {
      setTimeout(() => {
        const f = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.f : '';
        this.build();
        if (f) { const el = this.root.querySelector(`[data-f="${f}"]`); if (el) el.focus(); }
      }, 0);
    }

    summaryText(it) {
      if (it.ranged) {
        const lo = it.damageBase + it.diceCount, hi = it.damageBase + it.diceCount * it.diceSides;
        return `${lo}–${hi}${it.pellets > 1 ? ' ×' + it.pellets : ''} · ${it.rangeMin}–${it.rangeMax} · ${it.attackTime}s`;
      }
      if (it.kind === 'weapon') {
        return `${it.damageBase}+${it.diceCount}d${it.diceSides} · AV ${it.attackValue} · Wt ${it.weight}${it.aoeRadius > 0 ? ' · AoE' : ''}`;
      }
      return `DR ${it.drFlat}/${pct(it.drPct)} · Hind ${it.hindrance} · ${(it.coverage || Combat.DEFAULT_COVERAGE[it.slot] || []).length} zones`;
    }

    build() {
      const R = this.root, scroll = document.getElementById('tab-body').scrollTop;
      R.innerHTML = '';
      R.append(
        h('datalist', { id: 'dl-weapon-types' }, Object.keys(G.CONFIG.archetypes).map((t) => h('option', { value: t }))),
        h('datalist', { id: 'dl-materials' }, MATERIALS.map((t) => h('option', { value: t }))),
        h('div', { class: 'panel-head' },
          h('button', { class: 'btn small', onclick: () => this.create('weapon') }, 'New Weapon'),
          h('button', { class: 'btn small', onclick: () => this.create('ranged') }, 'New Ranged'),
          h('button', { class: 'btn small', onclick: () => this.create('armor') }, 'New Armor'),
          h('span', { class: 'spacer' }),
          h('button', { class: 'btn small', onclick: () => this.app.editor.openImport() }, 'Import')),
        h('p', { class: 'ed-status muted' }),
      );

      const entries = Object.entries(this.items);
      R.append(h('h3', {}, 'Weapons'));
      for (const [id, it] of entries) if (it.kind === 'weapon' && !it.ranged) R.append(this.buildItem(id, it));
      R.append(h('h3', {}, 'Ranged'));
      for (const [id, it] of entries) if (it.kind === 'weapon' && it.ranged) R.append(this.buildItem(id, it));
      R.append(h('h3', {}, 'Armor'));
      for (const slot of Combat.SLOTS) {
        for (const [id, it] of entries) if (it.kind === 'armor' && it.slot === slot) R.append(this.buildItem(id, it));
      }
      document.getElementById('tab-body').scrollTop = scroll;
    }

    buildItem(id, it) {
      const base = G.CONFIG.itemTemplates[id];
      const modified = base && JSON.stringify(Combat.sanitizeItem(base)) !== JSON.stringify(Combat.sanitizeItem(it));
      const isW = it.kind === 'weapon';
      const isR = isW && it.ranged;
      const keys = isR ? [...Combat.RANGED_STR, ...Combat.RANGED_NUM] : isW ? [...Combat.WEAPON_STR, ...Combat.WEAPON_NUM] : [...Combat.ARMOR_STR, ...Combat.ARMOR_NUM];
      const num = isR ? Combat.RANGED_NUM : isW ? Combat.WEAPON_NUM : Combat.ARMOR_NUM;

      const grid = h('div', { class: 'ed-grid' });
      for (const k of keys) {
        let input;
        if (k === 'slot') input = h('select', {}, Combat.SLOTS.map((s) => h('option', { value: s, selected: s === it[k] }, s)));
        else if (k === 'dtype') input = h('select', {}, Combat.DTYPES.map((s) => h('option', { value: s, selected: s === it[k] }, s)));
        else if (k === 'verb') input = h('select', {}, ['shoot', 'throw'].map((s) => h('option', { value: s, selected: s === it[k] }, s)));
        else if (k === 'projectile') input = h('select', {}, ['arrow', 'bolt', 'bullet', 'pellet', 'rock', 'stone', 'javelin'].map((s) => h('option', { value: s, selected: s === it[k] }, s)));
        else if (num.includes(k)) input = h('input', { type: 'number', step: 'any', value: it[k] });
        else input = h('input', { type: 'text', value: it[k], list: k === 'type' ? 'dl-weapon-types' : k === 'material' ? 'dl-materials' : null });
        input.dataset.f = id + ':' + k;
        input.addEventListener('change', () => {
          let v = input.value;
          if (num.includes(k)) { v = parseFloat(v); if (!Number.isFinite(v)) return; }
          it[k] = v;
          this.changed();
          this.rebuild();
        });
        grid.append(h('label', {}, h('span', {}, LABELS[k] || k), input));
      }

      if (!isW) {
        // Resist per damage type (added to DR %), then coverage checkboxes.
        if (!it.resist) it.resist = { sharp: 0, pierce: 0, blunt: 0 };
        if (!it.coverage) it.coverage = (Combat.DEFAULT_COVERAGE[it.slot] || []).slice();
        for (const d of Combat.DTYPES) {
          const input = h('input', { type: 'number', step: 'any', value: it.resist[d] || 0 });
          input.dataset.f = id + ':resist.' + d;
          input.addEventListener('change', () => { const v = parseFloat(input.value); if (!Number.isFinite(v)) return; it.resist[d] = v; this.changed(); this.rebuild(); });
          grid.append(h('label', {}, h('span', {}, 'vs ' + d), input));
        }
        grid.append(h('div', { class: 'coverage wide' }, h('span', { class: 'muted' }, 'Covers'),
          Combat.ZONES.map((z) => h('label', { class: 'check' },
            h('input', {
              type: 'checkbox', checked: it.coverage.includes(z), 'data-f': id + ':cov.' + z,
              onchange: (e) => {
                it.coverage = e.target.checked ? [...new Set([...it.coverage, z])] : it.coverage.filter((x) => x !== z);
                this.changed(); this.rebuild();
              },
            }), ZONE_LABELS[z]))));
      }

      const actions = h('div', { class: 'ed-actions' },
        h('button', { class: 'btn small', onclick: async () => this.status(await this.app.editor.exportText(Combat.exportItemJSON(it, id), id)) }, 'Export'),
        h('button', { class: 'btn small', onclick: () => this.copy(id) }, 'Copy'),
        base
          ? (modified ? h('button', { class: 'btn small', onclick: () => { this.items[id] = Party.clone(base); this.changed(); this.build(); } }, 'Reset') : null)
          : h('button', { class: 'btn small danger', onclick: () => this.remove(id) }, 'Delete'),
      );

      const key = 'i:' + id;
      const d = h('details', { class: 'ed-item', 'data-key': key },
        h('summary', {},
          h('span', { class: 'ed-name' }, it.name),
          h('span', { class: 'muted' }, `${!isW ? it.slot + ' · ' : ''}${this.summaryText(it)}${modified ? ' *' : ''}${it.custom ? ' · saved' : ''}`)),
        h('div', { class: 'ed-body' }, grid, actions));
      d.open = this.open_.has(key);
      d.addEventListener('toggle', () => (d.open ? this.open_.add(key) : this.open_.delete(key)));
      return d;
    }

    // ---- actions -----------------------------------------------------------
    create(kind) {
      const it = kind === 'ranged'
        ? Combat.sanitizeItem({ kind: 'weapon', ranged: true, name: 'New Ranged' })
        : kind === 'weapon'
        ? Object.assign(Party.clone(Combat.FISTS), { name: 'New Weapon' })
        : { kind: 'armor', name: 'New Armor', slot: 'torso', material: 'cloth', coverage: ['torso'], drFlat: 0, drPct: 0, resist: { sharp: 0, pierce: 0, blunt: 0 }, hindrance: 0 };
      const id = Party.uniqueId(it.name, this.items);
      this.items[id] = Object.assign(it, { custom: true });
      this.open_.add('i:' + id);
      this.changed();
      this.build();
      this.status(`Added ${id}`);
    }

    copy(id) {
      const it = Object.assign(Party.clone(this.items[id]), { custom: true });
      it.name += ' Copy';
      const nid = Party.uniqueId(it.name, this.items);
      this.items[nid] = it;
      this.open_.add('i:' + nid);
      this.changed();
      this.build();
      this.status(`Added ${nid}`);
    }

    // Blocked while any unit template or party member uses the item.
    inUse(id) {
      const { app } = this;
      const uses = (o) => o && (o.weapon === id || (o.armor && Object.values(o.armor).includes(id)));
      return Object.values(app.data.templates).some(uses) ||
        [...app.data.playerParty.members, ...app.enemyParty.members].some((m) => uses(m.overrides));
    }

    remove(id) {
      if (this.inUse(id)) { this.status('In use'); return; }
      delete this.items[id];
      this.changed();
      this.build();
    }
  }

  G.ItemsUI = ItemsUI;
})(window.G = window.G || {});
