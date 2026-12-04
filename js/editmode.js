// Edit Mode: drag spawn points; tap to Add / Edit (inspect) / Remove.
// Every unit has exactly one spawn point; adding a point adds a unit,
// removing a point removes its unit.
(function (G) {
  const { Party } = G;
  const h = (...a) => G.h(...a);

  class EditMode {
    constructor(app) {
      this.app = app;
      this.canvas = app.renderer.canvas;
      this.drag = null;
      this.inspector = document.getElementById('inspector');
      this.bind();
    }

    get e() { return this.app.edit; }

    setOn(on) {
      const { app } = this;
      this.e.on = on;
      this.e.selected = '';
      this.closeInspector();
      if (on && app.inspect) app.inspect.close();
      this.canvas.classList.toggle('editing', on);
      if (on) {
        app.respawn(false);           // units back on their spawn points
        app.game.state.paused = true;
      } else {
        app.game.state.paused = false;
        app.respawn(true);            // fight from the edited layout
      }
    }

    // ---- lookups -----------------------------------------------------------
    findMember(uid) {
      for (const team of ['friendly', 'enemy']) {
        const p = this.app.party(team);
        const m = p.members.find((x) => x.uid === uid);
        if (m) return { m, team, party: p };
      }
      return null;
    }

    hitTest(p) {
      let best = null, bestD = Infinity;
      for (const u of this.app.game.units) {
        const d = Math.hypot(u.spawnX - p.x, u.spawnY - p.y);
        if (d <= u.radius + 2.5 && d < bestD) { best = u; bestD = d; }
      }
      return best;
    }

    clamp(p, radius) {
      const r = this.app.game.config.room, lo = r.wallThickness + radius, hi = r.size - lo;
      return { x: +Math.min(hi, Math.max(lo, p.x)).toFixed(2), y: +Math.min(hi, Math.max(lo, p.y)).toFixed(2) };
    }

    // ---- pointer -----------------------------------------------------------
    bind() {
      const c = this.canvas;
      c.addEventListener('pointerdown', (ev) => {
        if (!this.e.on) return;
        if (this.app.camera && this.app.camera.pinching) { this.drag = null; return; }
        const p = this.app.renderer.toWorld(ev.clientX, ev.clientY);
        this.drag = { unit: this.hitTest(p), start: p, moved: false };
        c.setPointerCapture(ev.pointerId);
        ev.preventDefault();
      });
      c.addEventListener('pointermove', (ev) => {
        const d = this.drag;
        if (this.app.camera && this.app.camera.pinching) { this.drag = null; return; }
        if (!d || !d.unit) return;
        const p = this.app.renderer.toWorld(ev.clientX, ev.clientY);
        if (!d.moved && Math.hypot(p.x - d.start.x, p.y - d.start.y) < 1) return;
        d.moved = true;
        this.moveTo(d.unit, p);
      });
      c.addEventListener('pointerup', (ev) => {
        const d = this.drag;
        this.drag = null;
        if (!d || !this.e.on) return;
        if (d.moved) { this.app.save(); return; }
        this.tap(d.unit, this.app.renderer.toWorld(ev.clientX, ev.clientY));
      });
      c.addEventListener('pointercancel', () => (this.drag = null));
    }

    moveTo(u, p) {
      const found = this.findMember(u.memberUid);
      if (!found) return;
      const q = this.clamp(p, u.radius);
      found.m.spawn = { x: q.x, y: q.y, manual: true };
      u.x = u.spawnX = q.x;
      u.y = u.spawnY = q.y;
      if (this.e.selected === u.memberUid) this.showInspector(u.memberUid);
    }

    tap(unit, p) {
      const { e } = this;
      if (e.mode === 'add') {
        if (unit || !e.addTemplate) return;
        const party = this.app.party(e.addTeam);
        const def = this.app.templates[e.addTemplate];
        const q = this.clamp(p, def ? def.radius : 3);
        const m = Party.newMember(e.addTemplate, { spawn: { x: q.x, y: q.y, manual: true } });
        party.members.push(m);
        this.app.save();
        this.app.respawn(false);
      } else if (e.mode === 'edit') {
        if (unit) this.showInspector(unit.memberUid); else this.closeInspector();
      } else if (e.mode === 'remove') {
        if (unit) this.remove(unit.memberUid);
      }
    }

    remove(uid) {
      const f = this.findMember(uid);
      if (!f) return;
      f.party.members = f.party.members.filter((m) => m !== f.m);
      if (this.e.selected === uid) this.closeInspector();
      this.app.save();
      this.app.respawn(false);
    }

    // ---- inspector ---------------------------------------------------------
    showInspector(uid) {
      const f = this.findMember(uid);
      if (!f) { this.closeInspector(); return; }
      const { app } = this, { m, team } = f;
      const def = Party.resolve(m, app.templates);
      this.e.selected = uid;

      const coord = (k) => {
        const input = h('input', { type: 'number', step: 'any', value: m.spawn ? m.spawn[k] : '' });
        input.addEventListener('change', () => {
          const v = parseFloat(input.value);
          if (!Number.isFinite(v)) return;
          const u = app.game.units.find((x) => x.memberUid === uid);
          const p = { x: m.spawn.x, y: m.spawn.y, [k]: v };
          if (u) this.moveTo(u, p);
          app.save();
        });
        return h('label', { class: 'num' }, k.toUpperCase(), input);
      };

      this.inspector.innerHTML = '';
      this.inspector.append(
        h('div', { class: 'panel-head' },
          h('span', { class: 'swatch ' + def.shape, style: `background:${def.color}` }),
          h('b', {}, def.name),
          h('span', { class: 'muted' }, `${team} · ${m.template} · ${def.cost}`),
          h('span', { class: 'spacer' }),
          h('button', { class: 'btn small', onclick: () => this.closeInspector() }, '×')),
        h('div', { class: 'row insp-row' }, coord('x'), coord('y'),
          m.spawn && m.spawn.manual
            ? h('button', { class: 'btn small', onclick: () => { m.spawn = null; app.save(); app.respawn(false); this.showInspector(uid); } }, 'Auto')
            : h('span', { class: 'muted' }, 'auto')),
        h('div', { class: 'ed-actions' },
          h('button', { class: 'btn small', onclick: () => app.editor.focusMember(team, uid) }, 'Edit Unit'),
          h('button', { class: 'btn small danger', onclick: () => this.remove(uid) }, 'Remove')),
      );
      this.inspector.hidden = false;
    }

    closeInspector() {
      this.e.selected = '';
      if (this.inspector) { this.inspector.hidden = true; this.inspector.innerHTML = ''; }
    }
  }

  G.EditMode = EditMode;
})(window.G = window.G || {});
