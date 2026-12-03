// Battle stats: records per-unit numbers for each battle and keeps the last N
// battles. Aggregates them into chart series. No DOM.
(function (root) {
  const GROUPS = ['head', 'torso', 'arms', 'hands', 'legs', 'feet'];
  const ATTACKS = ['slash', 'thrust', 'strike', 'bite', 'shove', 'kick', 'shoot', 'throw'];
  const ZONE_GROUP = { head: 'head', torso: 'torso', upperArm: 'arms', forearm: 'arms', hand: 'hands', thigh: 'legs', shin: 'legs', foot: 'feet' };
  // 'rightForearm' -> 'arms'
  const zoneGroup = (loc) => {
    const z = String(loc).replace(/^(left|right)/, '');
    return ZONE_GROUP[z[0].toLowerCase() + z.slice(1)] || z;
  };

  // Chartable metrics. kind: sum (add up), rate (num/den), cat (categories).
  // party: only in Parties view (whole-battle numbers).
  const METRICS = [
    { key: 'damageDealt', label: 'Damage dealt', kind: 'sum' },
    { key: 'damageTaken', label: 'Damage taken', kind: 'sum' },
    { key: 'blocked', label: 'Blocked', kind: 'sum' },
    { key: 'crits', label: 'Crits', kind: 'sum' },
    { key: 'kills', label: 'Kills', kind: 'sum' },
    { key: 'attacks', label: 'Attacks', kind: 'sum' },
    { key: 'hits', label: 'Hits', kind: 'sum' },
    { key: 'misses', label: 'Misses', kind: 'sum' },
    { key: 'hitRate', label: 'Hit rate', kind: 'rate', num: 'hits', den: 'attacks', pct: true },
    { key: 'knockdowns', label: 'Knockdowns', kind: 'sum' },
    { key: 'stuns', label: 'Stuns', kind: 'sum' },
    { key: 'disarms', label: 'Disarms', kind: 'sum' },
    { key: 'timeDown', label: 'Time down', kind: 'sum', unit: 's' },
    { key: 'byLocation', label: 'Hits by location', kind: 'cat', cats: GROUPS, field: 'zones' },
    { key: 'byAttack', label: 'Attacks by type', kind: 'cat', cats: ATTACKS, field: 'attackTypes' },
    { key: 'winRate', label: 'Win rate', kind: 'battle', pct: true, history: true },
    { key: 'duration', label: 'Battle length', kind: 'battle', unit: 's', history: true },
  ];

  const blank = () => ({
    damageDealt: 0, damageTaken: 0, blocked: 0, crits: 0, kills: 0, attacks: 0, hits: 0, misses: 0,
    knockdowns: 0, knockedDown: 0, stuns: 0, stunned: 0, disarms: 0, disarmed: 0, timeDown: 0,
    zones: {}, attackTypes: {}, out: 0,
  });

  class Recorder {
    constructor(opts = {}) {
      this.history = opts.history || [];
      this.window = opts.window || 50;
      this.current = null;
    }

    // Series key: friendly units by party member, enemy units by template (for history).
    static seriesKey(u) { return u.team === 'friendly' ? 'friendly:' + (u.memberUid || u.id) : 'enemy:' + (u.templateId || u.name); }

    begin(game, info = {}) {
      this.current = { battle: game.state.battle, info, units: new Map(), downSince: new Map() };
      for (const u of game.units) this.unit(u);
    }

    unit(u) {
      const c = this.current;
      if (!c) return null;
      let r = c.units.get(u.id);
      if (!r) {
        r = Object.assign(blank(), { id: u.id, key: Recorder.seriesKey(u), name: u.name, team: u.team, templateId: u.templateId || '', color: u.color });
        c.units.set(u.id, r);
      }
      return r;
    }

    hit(d, time) {
      const a = this.unit(d.attacker), t = this.unit(d.target);
      if (!a || !t) return;
      if (!d.splash) { a.attacks += 1; a.hits += 1; a.attackTypes[d.atk.name] = (a.attackTypes[d.atk.name] || 0) + 1; }
      a.damageDealt += d.damage;
      if (d.crit) a.crits += 1;
      const z = zoneGroup(d.loc);
      a.zones[z] = (a.zones[z] || 0) + 1;
      t.damageTaken += d.damage;
      t.blocked += Math.max(0, d.raw - d.damage);
    }

    miss(d) {
      const a = this.unit(d.attacker);
      if (!a) return;
      a.attacks += 1; a.misses += 1;
      a.attackTypes[d.atk.name] = (a.attackTypes[d.atk.name] || 0) + 1;
    }

    effect(type, d, time) {
      const t = this.unit(d.unit), by = d.by ? this.unit(d.by) : null;
      if (!t) return;
      if (type === 'down') { t.knockedDown += 1; if (by) by.knockdowns += 1; this.current.downSince.set(d.unit.id, time); }
      if (type === 'getUp') this.closeDown(d.unit.id, time);
      if (type === 'stun') { t.stunned += 1; if (by) by.stuns += 1; }
      if (type === 'disarm') { t.disarmed += 1; if (by) by.disarms += 1; }
    }

    closeDown(id, time) {
      const c = this.current, s = c.downSince.get(id);
      if (s === undefined) return;
      c.units.get(id).timeDown += time - s;
      c.downSince.delete(id);
    }

    death(d) {
      const t = this.unit(d.unit);
      if (t) t.out = 1;
      if (d.killer) { const k = this.unit(d.killer); if (k) k.kills += 1; }
      this.closeDown(d.unit.id, d.time || 0);
    }

    // Finish the battle; returns the stored record.
    end(result, time) {
      const c = this.current;
      if (!c) return null;
      for (const id of [...c.downSince.keys()]) this.closeDown(id, time);
      const rec = {
        battle: c.battle, result, duration: +time.toFixed(2), info: c.info,
        units: [...c.units.values()].map((u) => Object.assign(u, { timeDown: +u.timeDown.toFixed(2) })),
      };
      this.history.push(rec);
      this.trim();
      this.current = null;
      return rec;
    }

    trim() { while (this.history.length > this.window) this.history.shift(); }
    clear() { this.history = []; this.current = null; }

    // ---- aggregation ---------------------------------------------------------
    static metric(key) { return METRICS.find((m) => m.key === key); }

    // Value of a metric over a set of unit records.
    static value(units, m) {
      if (!units.length) return null;
      if (m.kind === 'rate') {
        const den = units.reduce((s, u) => s + u[m.den], 0);
        return den ? units.reduce((s, u) => s + u[m.num], 0) / den : null;
      }
      return units.reduce((s, u) => s + (u[m.key] || 0), 0);
    }

    // Series spec for charts.
    // scope: 'history' | battle number. group: 'parties' | 'units'.
    // Returns { x: [labels], series: [{ key, label, team, values }], m, xTitle }.
    series(metricKey, scope, group, names = {}) {
      const m = Recorder.metric(metricKey);
      const H = this.history;
      const recs = scope === 'history' ? H : H.filter((r) => r.battle === scope);

      // Whole-battle metrics (history only)
      if (m.kind === 'battle') {
        const x = H.map((r) => '#' + r.battle);
        let values;
        if (m.key === 'duration') values = H.map((r) => r.duration);
        else values = H.map((r, i) => { const w = H.slice(Math.max(0, i - 9), i + 1); return w.filter((b) => b.result === 'victory').length / w.length; });
        return { m, x, series: [{ key: 'battle', label: m.key === 'winRate' ? 'Win rate (last 10)' : 'Battle', team: 'friendly', values }], xTitle: 'Battle' };
      }

      // Which series exist (stable order: party first, friendly units, enemy types)
      const keysOf = (r) => r.units.map((u) => (group === 'parties' ? u.team : (scope === 'history' ? u.key : 'u' + u.id)));
      const order = [];
      const meta = {};
      for (const r of recs) {
        r.units.forEach((u, i) => {
          const k = keysOf(r)[i];
          if (!meta[k]) {
            order.push(k);
            meta[k] = { key: k, entity: u.key, team: u.team, label: group === 'parties' ? (u.team === 'friendly' ? 'Party' : 'Enemies') : (names[u.key] || u.name) };
          }
        });
      }
      order.sort((a, b) => (meta[a].team === meta[b].team ? 0 : meta[a].team === 'friendly' ? -1 : 1));
      // More than 8 series: keep 7, fold the rest into "Other" (no invented colors).
      let fold = null;
      if (order.length > 8) {
        fold = new Set(order.splice(7));
        order.push('other');
        meta.other = { key: 'other', team: 'other', label: 'Other' };
      }
      const pick = (r, k) => r.units.filter((u, i) => {
        const kk = keysOf(r)[i];
        return k === 'other' ? !!fold && fold.has(kk) : kk === k;
      });

      if (m.kind === 'cat') {
        const x = m.cats;
        const series = order.map((k) => {
          const us = recs.flatMap((r) => pick(r, k));
          return Object.assign({}, meta[k], { values: x.map((c) => us.reduce((s, u) => s + ((u[m.field] || {})[c] || 0), 0)) });
        });
        return { m, x: x.map((c) => c[0].toUpperCase() + c.slice(1)), series, xTitle: m.key === 'byLocation' ? 'Location' : 'Attack' };
      }

      if (scope === 'history') {
        const x = H.map((r) => '#' + r.battle);
        const series = order.map((k) => Object.assign({}, meta[k], { values: H.map((r) => Recorder.value(pick(r, k), m)) }));
        return { m, x, series, xTitle: 'Battle' };
      }
      // Single battle: one bar per series
      const x = order.map((k) => meta[k].label);
      const series = order.map((k, i) => Object.assign({}, meta[k], { values: x.map((_, j) => (j === i ? Recorder.value(pick(recs[0], k), m) : null)) }));
      return { m, x, series, xTitle: group === 'parties' ? 'Party' : 'Unit', single: true };
    }
  }

  root.Stats = { Recorder, METRICS, GROUPS, ATTACKS, zoneGroup };
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : module.exports);
