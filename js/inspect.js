// Inspect: tap a unit to show a mini card (bottom on phones, side on wide screens)
// and its range circles. Tap empty floor or × to close. Off in Edit Mode.
(function (G) {
  const h = (...a) => G.h(...a);

  class Inspect {
    constructor(app) {
      this.app = app;
      this.canvas = app.renderer.canvas;
      this.el = document.getElementById('unit-card');
      this.key = '';          // memberUid for player units, else 'u' + unit id
      this.down = null;
      this.bind();
    }

    keyOf(u) { return u.memberUid && u.team === 'friendly' ? 'm:' + u.memberUid : 'u:' + u.id; }

    unit() {
      if (!this.key) return null;
      return this.app.game.units.find((u) => this.keyOf(u) === this.key) || null;
    }

    bind() {
      const c = this.canvas;
      c.addEventListener('pointerdown', (e) => {
        this.down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now(), n: 1 } : null;
      });
      c.addEventListener('pointerup', (e) => {
        const d = this.down; this.down = null;
        if (!d || this.app.edit.on || !e.isPrimary) return;
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10 || performance.now() - d.t > 450) return; // drag/pan, not a tap
        const p = this.app.renderer.toWorld(e.clientX, e.clientY);
        const u = this.hit(p);
        if (u) this.open(u); else this.close();
      });
      this.el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) this.close(); });
    }

    // Nearest unit under the tap; living units first, small units get some slack.
    hit(p) {
      let best = null, bestD = Infinity;
      for (const u of this.app.game.units) {
        const d = Math.hypot(u.x - p.x, u.y - p.y) - Math.max(u.radius, 2.5);
        const score = d + (u.alive ? 0 : 1.5);
        if (d <= 1 && score < bestD) { best = u; bestD = score; }
      }
      return best;
    }

    open(u) {
      this.key = this.keyOf(u);
      this.build(u);
      this.el.hidden = false;
    }

    close() {
      this.key = '';
      this.el.hidden = true;
      this.el.innerHTML = '';
    }

    build(u) {
      const bar = (cls, label) => h('div', { class: 'uc-row' },
        h('span', { class: 'uc-label' }, label),
        h('div', { class: 'uc-bar' }, h('i', { class: cls, 'data-b': cls })),
        h('span', { class: 'uc-val', 'data-t': cls }));
      this.el.innerHTML = '';
      this.el.append(
        h('div', { class: 'uc-head' },
          h('i', { class: 'uc-dot', style: `background:${u.color}` }),
          h('b', { 'data-t': 'name' }, u.name),
          h('span', { class: 'muted', 'data-t': 'status' }),
          h('button', { class: 'uc-x', 'data-close': '', 'aria-label': 'Close' }, '×')),
        bar('hp', 'HP'), bar('sta', 'Sta'), bar('stance', 'Stance'),
        h('div', { class: 'uc-gear', 'data-t': 'gear' }));
      this.update();
    }

    // Weapon lines: name and damage range.
    gear(u) {
      const lines = [];
      if (u.disarmed > 0) lines.push(`Fists (disarmed)`);
      else lines.push(`${u.weaponData.name} ${u.damageMin}–${u.damageMax}`);
      const sh = G.Combat.shieldOf(u) || G.Combat.parryOf(u);
      if (sh) lines.push(`${sh.name}${u.shieldUp > 0 ? ' · raised' : u.parrying > 0 ? ' · parrying' : ''}`);
      const r = u.rangedData;
      if (r) {
        const lo = Math.round(r.damageBase + u.strength * (r.strScale || 0) + r.diceCount);
        const hi = Math.round(r.damageBase + u.strength * (r.strScale || 0) + r.diceCount * r.diceSides);
        lines.push(`${r.name} ${lo}–${hi}${r.pellets > 1 ? ' ×' + r.pellets : ''}`);
      }
      return lines;
    }

    update() {
      if (!this.key || this.el.hidden) return;
      const u = this.unit();
      if (!u) { this.close(); return; }
      const set = (k, v) => { const n = this.el.querySelector(`[data-t="${k}"]`); if (n && n.textContent !== v) n.textContent = v; };
      const fill = (k, f) => { const n = this.el.querySelector(`[data-b="${k}"]`); if (n) n.style.width = Math.max(0, Math.min(1, f)) * 100 + '%'; };
      set('name', u.name);
      set('status', !u.alive ? (u.team === 'friendly' ? 'out' : 'dead') : u.down > 0 ? 'down' : u.stunned > 0 ? 'stunned' : u.action);
      fill('hp', u.hp / u.maxHp); set('hp', `${Math.ceil(u.hp)}/${u.maxHp}`);
      fill('sta', u.stamina / u.maxStamina); set('sta', `${Math.floor(u.stamina)}/${u.maxStamina}`);
      fill('stance', u.stance / u.maxStance); set('stance', `${Math.round(u.stance)}/${u.maxStance}`);
      const g = this.el.querySelector('[data-t="gear"]');
      const lines = this.gear(u), sig = lines.join('|');
      if (g && g.dataset.sig !== sig) { g.dataset.sig = sig; g.innerHTML = ''; for (const l of lines) g.append(h('div', {}, l)); }
    }
  }

  G.Inspect = Inspect;
})(window.G = window.G || {});
