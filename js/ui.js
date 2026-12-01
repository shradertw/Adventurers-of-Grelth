// Menu, tabs, swipe, popup, and the non-debug tab contents.
(function (G) {
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const fmt = (n, d = 1) => (Number.isInteger(n) ? String(n) : n.toFixed(d));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Order used for swiping. Debug sits in the bottom strip, outside this order.
  const SWIPE_TABS = ['party', 'enemies', 'log', 'stats', 'settings'];

  class UI {
    constructor(app) {
      this.app = app;
      this.menu = $('#menu');
      this.toggle = $('#menu-toggle');
      this.popup = $('#popup');
      this.logList = $('#log-list');
      this.state = { menuOpen: false, tab: 'party', editing: '' };

      this.bindMenu();
      this.bindSwipe();
      this.bindSettings();
      this.bindActions();
      this.setTab(app.settings.lastTab || 'party', 0);
      if (app.settings.menuOpen) this.setMenu(true);
    }

    // ---- menu + tabs -----------------------------------------------------
    bindMenu() {
      this.toggle.addEventListener('click', () => this.setMenu(!this.state.menuOpen));
      $$('.tab', this.menu).forEach((b) => b.addEventListener('click', () => this.setTab(b.dataset.tab)));
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && this.state.menuOpen) this.setMenu(false);
      });
    }

    setMenu(open) {
      this.state.menuOpen = open;
      this.menu.hidden = !open;
      this.toggle.setAttribute('aria-expanded', String(open));
      this.app.settings.menuOpen = open;
      this.app.save();
      if (open) this.refresh(true);
    }

    setTab(tab, dir) {
      const prev = this.state.tab;
      if (dir === undefined) {
        const a = SWIPE_TABS.indexOf(prev), b = SWIPE_TABS.indexOf(tab);
        dir = a < 0 || b < 0 ? 0 : Math.sign(b - a);
      }
      this.state.tab = tab;
      $$('.tab', this.menu).forEach((b) => {
        const on = b.dataset.tab === tab;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', String(on));
      });
      $$('.panel', this.menu).forEach((p) => {
        const on = p.dataset.panel === tab;
        p.classList.toggle('active', on);
        p.classList.toggle('from-right', on && dir > 0);
      });
      $('#tab-body').scrollTop = 0;
      this.app.settings.lastTab = tab;
      this.app.save();
      this.refresh(true);
    }

    bindSwipe() {
      const body = $('#tab-body');
      let start = null;
      body.addEventListener('pointerdown', (e) => {
        if (e.target.closest('input, select, textarea, summary')) { start = null; return; }
        start = { x: e.clientX, y: e.clientY, t: performance.now() };
      });
      body.addEventListener('pointercancel', () => (start = null));
      body.addEventListener('pointerup', (e) => {
        if (!start) return;
        const dx = e.clientX - start.x, dy = e.clientY - start.y, dt = performance.now() - start.t;
        start = null;
        if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5 || dt > 700) return;
        const i = SWIPE_TABS.indexOf(this.state.tab);
        if (i < 0) return; // Debug is outside the swipe order
        const next = SWIPE_TABS[i + (dx < 0 ? 1 : -1)];
        if (next) this.setTab(next);
      });
    }

    // ---- settings (shared by popup + Settings tab) ----------------------
    bindSettings() {
      const s = this.app.settings;
      $$('[data-setting]').forEach((el) => {
        el.addEventListener('change', () => {
          const key = el.dataset.setting;
          if (el.type === 'checkbox') s[key] = el.checked;
          else {
            const v = parseFloat(el.value);
            s[key] = Number.isFinite(v) && v >= 0 ? v : 3;
          }
          this.app.runtime.restartTimer = 0;
          this.app.save();
          this.syncSettings();
        });
      });
      this.syncSettings();
    }

    syncSettings() {
      const s = this.app.settings;
      $$('[data-setting]').forEach((el) => {
        if (el === document.activeElement) return;
        const v = s[el.dataset.setting];
        if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
      });
    }

    bindActions() {
      document.addEventListener('click', (e) => {
        const b = e.target.closest('[data-action]');
        if (!b) return;
        const a = b.dataset.action;
        if (a === 'reset') this.app.resetBattle();
        if (a === 'clear-data') this.app.clearData();
        if (a === 'edit-party') this.app.editor.open(b.dataset.team);
      });
      $('#popup-reset').addEventListener('click', () => this.app.resetBattle());
    }

    // ---- popup -----------------------------------------------------------
    showPopup(result) {
      const st = this.app.game.state;
      const h = $('#popup-title');
      h.textContent = result === 'victory' ? 'Victory' : 'Defeat';
      h.className = result;
      $('#popup-sub').textContent = `Battle ${st.battle} · ${fmt(st.endedAt)}s`;
      this.syncSettings();
      this.popup.hidden = false;
    }

    hidePopup() { this.popup.hidden = true; }

    updateCountdown() {
      const { settings, runtime, game } = this.app;
      const el = $('#popup-countdown');
      if (this.popup.hidden) return;
      if (!settings.autoRestart) { el.textContent = ''; return; }
      const left = Math.max(0, settings.autoRestartDelay - runtime.restartTimer);
      el.textContent = game.state.paused ? 'Paused' : `Restart in ${left.toFixed(1)}s`;
    }

    // ---- log -------------------------------------------------------------
    addLog(entry) {
      const li = document.createElement('li');
      li.innerHTML = `<span class="t">#${entry.battle} ${fmt(entry.time)}s</span><span class="${entry.cls || ''}">${esc(entry.text)}</span>`;
      this.logList.prepend(li);
      while (this.logList.children.length > this.app.game.config.log.maxEntries) this.logList.lastChild.remove();
    }

    clearLog() { this.logList.innerHTML = ''; }

    // ---- tab contents ----------------------------------------------------
    // force=true re-renders immediately; otherwise called on a timer.
    refresh(force) {
      if (!this.state.menuOpen || !this.app.debug) return; // not fully started yet
      const tab = this.state.tab;
      if (tab === 'party') this.renderUnits('party', 'hero');
      else if (tab === 'enemies') this.renderUnits('enemies', 'enemy');
      else if (tab === 'stats') this.renderStats();
      else if (tab === 'debug') this.app.debug.refresh(force);
    }

    renderUnits(panel, team) {
      const { app } = this;
      if (this.state.editing === team) return; // editor is static while open
      const units = app.game.units.filter((u) => u.team === team);
      const title = $(`[data-title="${team}"]`);
      if (team === 'enemy') {
        const enc = app.encounter;
        title.textContent = `Power ${G.Party.cost(app.enemyParty.members, app.templates)}/${enc.allowance}`;
      } else {
        title.textContent = `${app.data.heroParty.name} · ${app.data.heroParty.members.length}`;
      }
      const el = $(`[data-cards="${team}"]`);
      if (!units.length) { el.innerHTML = '<p class="muted">None</p>'; return; }
      el.innerHTML = units.map((u) => {
        const pct = Math.max(0, (u.hp / u.maxHp) * 100);
        return `<div class="card ${team} ${u.alive ? '' : 'dead'}" style="border-left-color:${esc(u.color)}">
          <div class="card-head"><span>${esc(u.name)}</span><span>${u.alive ? esc(u.action) : 'dead'}</span></div>
          <div class="bar"><span style="width:${pct}%"></span></div>
          <dl class="kv">
            <dt>HP</dt><dd>${fmt(u.hp)} / ${u.maxHp}</dd>
            <dt>Cost</dt><dd>${u.cost}</dd>
            <dt>Damage</dt><dd>${u.damageMin}–${u.damageMax}${u.aoeRadius > 0 ? ' AoE ' + u.aoeRadius : ''}</dd>
            <dt>Miss</dt><dd>${Math.round(u.missChance * 100)}%</dd>
            <dt>Range</dt><dd>${u.attackRange}</dd>
            <dt>Cooldown</dt><dd>${u.attackCooldown}s</dd>
            <dt>Speed</dt><dd>${u.moveSpeed}</dd>
            <dt>Kills</dt><dd>${u.kills}</dd>
            <dt>Dealt</dt><dd>${u.damageDealt}</dd>
          </dl>
        </div>`;
      }).join('');
    }

    renderStats() {
      const s = this.app.game.stats;
      const rate = s.battles ? ((s.victories / s.battles) * 100).toFixed(1) + '%' : '–';
      const acc = s.attacks ? (((s.attacks - s.misses) / s.attacks) * 100).toFixed(1) + '%' : '–';
      const rows = [
        ['Battles', s.battles], ['Victories', s.victories], ['Defeats', s.defeats], ['Win rate', rate],
        ['Enemies killed', s.enemiesKilled], ['Hero deaths', s.heroDeaths],
        ['Damage dealt', s.damageDealt], ['Damage taken', s.damageTaken],
        ['Attacks', s.attacks], ['Hit rate', acc], ['Sim time', fmt(s.simTime) + 's'],
      ];
      $('[data-panel="stats"]').innerHTML =
        `<dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
    }
  }

  G.UI = UI;
  G.esc = esc;
})(window.G = window.G || {});
