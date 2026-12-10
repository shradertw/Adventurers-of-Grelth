// Menu, tabs, swipe, popup, and the non-debug tab contents.
(function (G) {
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const fmt = (n, d = 1) => (Number.isInteger(n) ? String(n) : n.toFixed(d));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Order used for swiping. Debug sits in the bottom strip, outside this order.
  const SWIPE_TABS = ['player-party', 'enemy-party', 'log', 'stats', 'items', 'settings'];

  class UI {
    constructor(app) {
      this.app = app;
      this.menu = $('#menu');
      this.toggle = $('#menu-toggle');
      this.popup = $('#popup');
      this.logList = $('#log-list');
      this.state = { menuOpen: false, tab: 'player-party', editing: '' };

      this.bindMenu();
      this.bindSwipe();
      this.bindSettings();
      this.bindActions();
      this.setTab(app.settings.lastTab || 'player-party', 0);
      const ver = document.querySelector('[data-version]');
      if (ver) ver.textContent = 'v' + (G.VERSION || '?');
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
        if (e.target.closest('input, select, textarea, summary, .chart')) { start = null; return; }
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
      const sel = $('#scenario-select');
      if (sel) {
        for (const sc of G.CONFIG.scenarios || []) sel.append(G.h('option', { value: sc.id }, sc.name));
        sel.value = this.app.data.scenario;
        sel.addEventListener('change', () => this.app.setScenario(sel.value));
      }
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
      if (tab === 'player-party') this.renderUnits('player-party', 'friendly');
      else if (tab === 'enemy-party') this.renderUnits('enemy-party', 'enemy');
      else if (tab === 'stats') { this.renderStats(); if (force && this.app.statsUI) this.app.statsUI.render(); }
      else if (tab === 'debug') this.app.debug.refresh(force);
    }

    renderUnits(panel, team) {
      const { app } = this;
      if (this.state.editing === team) return; // editor is static while open
      const units = app.game.units.filter((u) => u.team === team);
      const title = $(`[data-title="${team}"]`);
      if (team === 'enemy') {
        const n = new Set(units.map((u) => u.room || 0)).size;
        title.textContent = `${n} ${n === 1 ? 'party' : 'parties'}`;
      } else {
        title.textContent = `${app.data.playerParty.name} · ${app.data.playerParty.members.length}`;
        this.renderStash();
      }
      const el = $(`[data-cards="${team}"]`);
      const sig = units.map((u) => u.id + '@' + (u.room || 0)).join(',');
      if (el.dataset.sig !== sig) {
        el.dataset.sig = sig;
        el.innerHTML = '';
        if (!units.length) el.innerHTML = '<p class="muted">None</p>';
        if (team === 'enemy') this.buildRoomGroups(el, units);
        else for (const u of units) el.append(this.buildCard(u));
      }
      if (team === 'enemy') this.updateRoomGroups(el, units);
      // Live values only; structure (and open/closed state) stays put.
      for (const u of units) {
        const card = el.querySelector(`[data-uid="${u.id}"]`);
        if (!card) continue;
        card.classList.toggle('dead', !u.alive);
        const set = (k, v) => { const n = card.querySelector(`[data-v="${k}"]`); if (n && n.textContent !== String(v)) n.textContent = v; };
        const status = !u.alive ? (u.team === 'friendly' ? 'out' : 'dead')
          : u.down > 0 ? 'down' : u.stunned > 0 ? 'stunned' : u.disarmed > 0 ? 'disarmed' : u.action;
        set('action', status);
        set('hp', `${fmt(u.hp)}/${u.maxHp}`);
        set('sta', `${Math.floor(u.stamina)}/${u.maxStamina}`);
        set('stance', `${Math.round(u.stance)}/${u.maxStance}`);
        set('grip', `${Math.round(u.grip)}/${u.maxGrip}`);
        set('slow', `${Math.round(u.slowMult * 100)}%`);
        set('weak', `${Math.round(u.damageMult * 100)}%`);
        set('fin', u.finesse); set('agi', u.agility); set('int', u.intelligence);
        const fx = [];
        if (u.slowStacks && u.slowStacks.length) fx.push(`Slow ×${u.slowStacks.length}`);
        if (u.bleed && u.bleed.stacks) fx.push(`Bleed ×${u.bleed.stacks} ${Math.ceil(u.bleed.left)}s`);
        if (u.concussed && u.concussed.length) fx.push(`Conc ×${u.concussed.length}`);
        set('fx', fx.join(' · ') || '–');
        set('last', u.lastAttack || '–');
        const tg = u.alive && u.targetId ? app.game.unitById(u.targetId) : null;
        set('target', tg ? tg.name : '–');
        if (G.Exp && u.famXp) set('famw', (+G.Exp.weaponM(u, app.game.config).toFixed(3)).toString());
        set('kills', u.kills);
        if (u.team === 'friendly') this.renderLoot(card, u);
        set('dealt', u.damageDealt);
        const bar = card.querySelector('[data-v="hpbar"]');
        if (bar) bar.style.width = Math.max(0, (u.hp / u.maxHp) * 100) + '%';
      }
    }

    // Enemies tab: one collapsible group per room's enemy party, in room order.
    buildRoomGroups(el, units) {
      const open = (this.state.partyOpen = this.state.partyOpen || {});
      const rooms = [...new Set(units.map((u) => u.room || 0))].sort((a, b) => a - b);
      for (const ri of rooms) {
        const body = G.h('div', { class: 'party-body' });
        const det = G.h('details', { class: 'party-group', 'data-room': ri },
          G.h('summary', {}, G.h('span', { 'data-v': 'pname' }), G.h('span', { class: 'muted', 'data-v': 'pinfo' })), body);
        det.open = open[ri] !== false;
        det.addEventListener('toggle', () => { open[ri] = det.open; });
        for (const u of units) if ((u.room || 0) === ri) body.append(this.buildCard(u));
        el.append(det);
      }
    }

    updateRoomGroups(el, units) {
      const { app } = this, rooms = app.data.location.rooms || [], showNum = app.settings.showRoomNumbers !== false;
      el.querySelectorAll('details.party-group').forEach((det) => {
        const ri = +det.dataset.room, def = rooms[ri] || {};
        const members = ri ? app.roomParties[ri] || [] : app.enemyParty.members;
        const allow = ri ? (def.encounter ? def.encounter.allowance : 0) : app.encounter.allowance;
        const mine = units.filter((u) => (u.room || 0) === ri), alive = mine.filter((u) => u.alive).length;
        const name = showNum ? `Room ${ri}` : (def.name || 'Room');
        const info = `Power ${G.Party.cost(members, app.templates)}/${allow} · ${alive}/${mine.length}`;
        const pn = det.querySelector('[data-v="pname"]'), pi = det.querySelector('[data-v="pinfo"]');
        if (pn.textContent !== name) pn.textContent = name;
        if (pi.textContent !== info) pi.textContent = info;
        det.classList.toggle('dead', !alive);
      });
    }

    // Card Loot section: this member's saved loot.
    renderLoot(card, u) {
      const el = card.querySelector('[data-loot]');
      if (!el) return;
      const m = this.app.data.playerParty.members.find((x) => x.uid === u.memberUid);
      const loot = (m && m.loot) || {};
      const ids = Object.keys(loot).filter((id) => loot[id] > 0);
      const sig = ids.map((id) => id + ':' + loot[id]).join(',');
      if (el.dataset.sig === sig && el.childElementCount) return;
      el.dataset.sig = sig;
      const n = ids.reduce((a, id) => a + loot[id], 0);
      const head = card.querySelector('[data-v="lootn"]');
      if (head) head.textContent = `Loot · ${n}`;
      el.innerHTML = '';
      el.append(ids.length
        ? G.h('ul', { class: 'stash' }, ids.map((id) => this.lootLine(id, loot[id])))
        : G.h('p', { class: 'muted' }, 'None'));
    }

    // One stacked loot line: color swatch, name (with prefix), count.
    lootLine(key, n) {
      const q = G.Game.parseLootKey(key), R = this.app.game.config.rarity;
      const t = R.tiers[Math.max(0, Math.min(R.tiers.length - 1, q.tier))];
      const it = this.app.items[q.itemId], base = it ? it.name : q.itemId;
      const bonus = q.tier >= 2 ? ' · ' + Array.from({ length: q.tier - 1 }, (_, i) => `${R.bonusName} ${i + 1}`).join(', ') : '';
      return G.h('li', { title: t.name + bonus },
        G.h('span', {}, G.h('i', { class: 'swatch', style: `background:${t.color}` }), (q.prefix ? q.prefix + ' ' : '') + base),
        G.h('span', { class: 'muted' }, '×' + n));
    }

    renderStash() {
      const { app } = this, el = $('[data-stash]');
      if (!el) return;
      // Party total = sum of every member's loot.
      const total = {};
      for (const m of app.data.playerParty.members) for (const [id, n] of Object.entries(m.loot || {})) if (n > 0) total[id] = (total[id] || 0) + n;
      const ids = Object.keys(total);
      const sig = ids.map((id) => id + ':' + total[id]).join(',');
      if (el.dataset.sig === sig && el.childElementCount) return;
      el.dataset.sig = sig;
      el.innerHTML = '';
      if (!ids.length) { el.innerHTML = '<p class="muted">Empty</p>'; return; }
      const list = G.h('ul', { class: 'stash' }, ids.map((id) => this.lootLine(id, total[id])));
      el.append(list);
    }

    // Collapsible card: summary = basic info; body = stats, weapon, armor (each collapsible).
    buildCard(u) {
      const h = G.h, w = u.weaponData, pct = (v) => Math.round(v * 100) + '%';
      const open = this.cardOpen || (this.cardOpen = new Set());
      const det = (key, cls, summary, ...body) => {
        const d = h('details', { class: cls }, h('summary', {}, summary), ...body);
        d.open = open.has(key);
        d.addEventListener('toggle', (e) => { e.stopPropagation(); d.open ? open.add(key) : open.delete(key); });
        return d;
      };
      const kv = (rows) => h('dl', { class: 'kv' }, rows.flatMap(([k, v, live]) => [h('dt', {}, k), h('dd', live ? { 'data-v': live } : {}, String(v))]));
      const cd = +u.attackCooldown.toFixed(2);
      const weaponLine = `${w.name} · ${u.damageMin}–${u.damageMax} · ${cd}s`;
      const armorLine = `Armor · DR ${u.drFlat}/${pct(u.drPct)}`;
      const key = u.memberUid || 'u' + u.id;

      const r = u.rangedData;
      const rLo = r ? Math.round(r.damageBase + u.strength * r.strScale + r.diceCount) : 0;
      const rHi = r ? Math.round(r.damageBase + u.strength * r.strScale + r.diceCount * r.diceSides) : 0;
      const rangedLine = r ? `${r.name} · ${rLo}–${rHi}${r.pellets > 1 ? ' ×' + r.pellets : ''} · ${r.attackTime}s` : '';
      const rangedSec = r ? det('r:' + key, 'sub', rangedLine, kv([
        ['Type', r.type], ['Damage', `${r.damageBase}+${r.diceCount}d${r.diceSides}${r.strScale ? ' + Str×' + r.strScale : ''} ${r.dtype}`],
        ['AV', r.attackValue], ['Range', `${r.rangeMin}–${r.rangeMax}`], ['Speed', r.projectileSpeed], ['Attack', `${r.attackTime}s`],
        ['Pellets', r.pellets > 1 ? `${r.pellets} · ${r.spread}°` : '1'],
      ])) : null;
      const weapon = det('w:' + key, 'sub', weaponLine, kv([
        ['Type', w.type],
        ['Damage', `${u.strength}+${w.damageBase}+${w.diceCount}d${w.diceSides}`],
        ['AV', w.attackValue],
        ['Weight', w.weight],
        ['Reach', `${w.reach} → ${u.attackRange}`],
        ['Speed', `${cd}s`],
        ['AoE', w.aoeRadius || '–'],
      ]));

      const pieces = u.armorData.length
        ? u.armorData.map((p) => det(`p:${key}:${p.slot}`, 'sub', `${p.name} · DR ${p.drFlat}/${pct(p.drPct)}`, kv([
          ['Slot', p.slot], ['Material', p.material], ['DR flat', p.drFlat], ['DR %', pct(p.drPct)], ['Hindrance', p.hindrance],
        ])))
        : [h('p', { class: 'muted' }, 'None')];
      pieces.forEach((d, i) => { const p = u.armorData[i]; if (p && d.querySelector) d.querySelector('dl').append(h('dt', {}, 'Covers'), h('dd', {}, (p.coverage || []).join(', ') || '–')); });
      const armor = det('a:' + key, 'sub', `${armorLine} · Hind ${u.hindrance}`, ...pieces);

      const attacks = det('k:' + key, 'sub', `Attacks · ${u.attacks.length}`, kv(u.attacks.map((a) => [
        a.name, `${a.dtype} · ${a.min}–${a.max} · ${+a.cooldown.toFixed(2)}s`,
      ])));

      // Armor per body zone: flat DR and % DR for sharp / pierce / blunt.
      const ZL = { head: 'Head', torso: 'Torso', upperArm: 'Upper arm', forearm: 'Forearm', hand: 'Hand', thigh: 'Thigh', shin: 'Shin', foot: 'Foot' };
      const body = det('b:' + key, 'sub', 'Body', kv(Object.entries(u.zoneArmor).map(([z, a]) => [
        ZL[z] || z, `${a.drFlat} · ${pct(a.sharp)}/${pct(a.pierce)}/${pct(a.blunt)}`,
      ])));

      const card = det('c:' + key, `card ${u.team}`,
        h('div', { class: 'card-sum' },
          h('div', { class: 'card-head' }, h('span', {}, u.name), h('span', { 'data-v': 'action' }, u.action)),
          h('div', { class: 'bar' }, h('span', { 'data-v': 'hpbar' })),
          h('div', { class: 'card-line muted' }, h('span', { 'data-v': 'hp' }), ` · ${weaponLine}${r ? ' · ' + rangedLine : ''} · DR ${u.drFlat}/${pct(u.drPct)}`)),
        h('div', { class: 'card-body' },
          this.focusRow(u),
          kv([
            ['Target', '', 'target'],
            ['Stamina', '', 'sta'], ['Stance', '', 'stance'], ['Grip', '', 'grip'],
            ['Speed', '', 'slow'], ['Damage', '', 'weak'], ['Effects', '', 'fx'],
            ['Str', u.strength], ['Dex', u.dexterity], ['Fin', '', 'fin'], ['Agi', '', 'agi'], ['Int', '', 'int'], ['Con', u.constitution], ['End', `${u.endurance} · ${+(u.stanceRegen * (u.E || 1)).toFixed(1)}/s`],
            ['Attack', u.attack], ['Dodge', `${u.dodge} − ${u.hindrance} = ${u.dodgeEff}`], ['Deflect', u.deflect],
            ['Move', u.moveSpeed], ['Size', u.radius], ['Cost', u.cost],
            ['Last', '', 'last'], ['Kills', u.kills, 'kills'], ['Dealt', u.damageDealt, 'dealt'],
          ]),
          weapon, rangedSec, attacks, armor, body, this.expSection(u, det, kv, key),
          u.team === 'friendly' ? det('l:' + key, 'sub', h('span', { 'data-v': 'lootn' }, 'Loot'), h('div', { 'data-loot': '' })) : null));
      card.dataset.uid = u.id;
      card.style.borderLeftColor = u.color;
      return card;
    }

    // Focus: player units get dropdowns (saved on the member, applied now); enemy units show text.
    focusRow(u) {
      const h = G.h, T = G.Targeting, app = this.app;
      if (u.team !== 'friendly') {
        return h('div', { class: 'focus-row muted' }, `Focus ${T.FOCUS_LABELS[u.focus] || 'Optimal'}${u.focusMod && u.focusMod !== 'any' ? ' · ' + T.MOD_LABELS[u.focusMod] : ''}`);
      }
      const m = app.data.playerParty.members.find((x) => x.uid === u.memberUid);
      const sel = (key, list, labels) => {
        const el = h('select', {}, list.map((o) => h('option', { value: o, selected: o === (u[key] || list[0]) }, labels[o])));
        el.addEventListener('change', () => {
          u[key] = el.value;
          if (m) {
            const base = (app.templates[m.template] || {})[key];
            if (el.value === base) delete m.overrides[key]; else m.overrides[key] = el.value;
            app.save();
          }
        });
        return el;
      };
      return h('div', { class: 'focus-row' }, h('span', { class: 'muted' }, 'Focus'),
        sel('focus', T.FOCUS, T.FOCUS_LABELS), sel('focusMod', T.MODS, T.MOD_LABELS));
    }

    // Experience + familiarity multipliers (m; 1.0 = fully trained).
    expSection(u, det, kv, key) {
      const X = G.Exp, cfg = this.app.game.config;
      if (!X || !u.famXp) return null;
      const f2 = (v) => (+v.toFixed(2)).toString();
      const rows = [['Experience', f2(u.E)], [`Weapon · ${u.weaponData.type}`, '', 'famw']];
      for (const mat of [...new Set((u.armorData || []).map((p) => p.material))]) {
        rows.push([`Material · ${mat}`, f2(X.mult(X.xp(u, 'material', mat), u.E, cfg))]);
      }
      for (const [k, xp] of Object.entries(u.famXp.unit)) rows.push([`Enemy · ${k}`, f2(X.mult(xp, u.E, cfg))]);
      for (const [k, xp] of Object.entries(u.famXp.family)) rows.push([`Family · ${k}`, f2(X.mult(xp, u.E, cfg))]);
      return det('x:' + key, 'sub', `Experience · ${f2(u.E)}`, kv(rows));
    }

    renderStats() {
      const s = this.app.game.stats;
      const rate = s.battles ? ((s.victories / s.battles) * 100).toFixed(1) + '%' : '–';
      const acc = s.attacks ? (((s.attacks - s.misses) / s.attacks) * 100).toFixed(1) + '%' : '–';
      const rows = [
        ['Battles', s.battles], ['Victories', s.victories], ['Defeats', s.defeats], ['Win rate', rate],
        ['Enemies killed', s.unitsKilled], ['Knockouts', s.playerUnitDeaths],
        ['Knockdowns', s.knockdowns || 0], ['Disarms', s.disarms || 0], ['Stuns', s.stuns || 0], ['Crits', s.crits || 0],
        ['Damage dealt', s.damageDealt], ['Damage taken', s.damageTaken],
        ['Attacks', s.attacks], ['Hit rate', acc], ['Sim time', fmt(s.simTime) + 's'],
      ];
      const html = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
      const kv = $('#totals-kv');
      if (kv.innerHTML !== html) kv.innerHTML = html;
    }
  }

  G.UI = UI;
  G.esc = esc;
})(window.G = window.G || {});
