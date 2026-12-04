// Parties, members, templates and spawn layout. No DOM; runs under Node too.
//
// Template: a unit definition (stats, look, cost). Editing it affects every
//           member made from it.
// Member:   { uid, template, overrides, spawn }. overrides holds only the
//           fields changed on this member (overrides.armor holds only changed
//           slots). spawn is { x, y, manual }.
(function (root) {
  const Combat = () => (typeof window !== 'undefined' ? window.G.Combat : require('./combat.js').Combat);
  const Exp = () => (typeof window !== 'undefined' ? window.G.Exp : require('./experience.js').Exp);
  const FAM_CATS = ['weapon', 'material', 'unit', 'family'];
  const emptyFam = () => ({ weapon: {}, material: {}, unit: {}, family: {} });

  const NUM_FIELDS = ['cost', 'maxHp', 'strength', 'dexterity', 'finesse', 'agility', 'intelligence', 'endurance', 'constitution', 'dodge', 'moveSpeed', 'radius', 'experience'];
  const STR_FIELDS = ['name', 'team', 'family', 'shape', 'color', 'sprite', 'weapon', 'ranged', 'focus', 'focusMod'];
  const FIELDS = [...STR_FIELDS, ...NUM_FIELDS];
  // Fields from before weapons/armor; stripped from old saves.
  const OBSOLETE = ['damageMin', 'damageMax', 'missChance', 'attackRange', 'attackCooldown', 'aoeRadius'];
  const SLOTS = ['head', 'torso', 'arms', 'hands', 'legs', 'feet'];
  const emptyArmor = () => ({ head: '', torso: '', arms: '', hands: '', legs: '', feet: '' });
  const TENDENCY_KEYS = ['head', 'torso', 'arms', 'hands', 'legs', 'feet', 'slash', 'thrust', 'strike', 'bite', 'shove', 'kick', 'shoot', 'throw'];
  const neutralTendencies = () => Object.fromEntries(TENDENCY_KEYS.map((k) => [k, 1]));

  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  let counter = 0;
  const uid = (p = 'm') => p + Date.now().toString(36) + (counter++).toString(36);
  const clone = (o) => JSON.parse(JSON.stringify(o));

  const FALLBACK = {
    name: 'Unknown', team: 'enemy', cost: 1, maxHp: 50, strength: 3, dexterity: 3, finesse: 3, agility: 10, intelligence: 3, endurance: 4, constitution: 3, dodge: 3,
    moveSpeed: 12, radius: 3, shape: 'circle', color: '#888888', sprite: '', weapon: '', ranged: '',
    experience: 1, family: '', focus: 'optimal', focusMod: 'any',
  };
  const FOCUS = ['optimal', 'lifetime', 'healthiest', 'weakest', 'mostDangerous', 'leastDangerous', 'incapacitated'];
  const MODS = ['any', 'physical', 'ranged'];

  const Party = {
    NUM_FIELDS, STR_FIELDS, FIELDS, OBSOLETE, SLOTS, TENDENCY_KEYS, FAM_CATS, uid, clone, emptyArmor, neutralTendencies, emptyFam,

    newMember(template, extra = {}) {
      return Object.assign({ uid: uid(), template, overrides: {}, spawn: null }, extra);
    },

    // Effective definition for a member: template + its overrides.
    resolve(member, templates) {
      const t = templates[member.template] || {};
      const o = member.overrides || {};
      const r = Object.assign({}, FALLBACK, t, o);
      r.armor = Object.assign(emptyArmor(), t.armor, o.armor);
      r.tendencies = Object.assign(neutralTendencies(), t.tendencies, member.tendencies);
      // Familiarity xp: template defaults, replaced per key by this member's own progress.
      const pf = (member.progress && member.progress.familiarity) || {};
      r.familiarity = emptyFam();
      for (const c of FAM_CATS) Object.assign(r.familiarity[c], (t.familiarity || {})[c], pf[c]);
      r.expXp = (member.progress && member.progress.expXp) || 0;
      return r;
    },

    // Personality: template tendencies +/- variation, rolled once per member.
    rollTendencies(member, templates, variation, rng = Math.random) {
      const base = Object.assign(neutralTendencies(), (templates[member.template] || {}).tendencies);
      member.tendencies = {};
      for (const k of TENDENCY_KEYS) member.tendencies[k] = +(base[k] * (1 + (rng() * 2 - 1) * variation)).toFixed(2);
      return member.tendencies;
    },

    cost(members, templates) {
      return members.reduce((s, m) => s + (+Party.resolve(m, templates).cost || 0), 0);
    },

    // Random fill of an encounter's power allowance from its template pool.
    generate(encounter, templates, rng = Math.random) {
      const pool = (encounter.pool || []).filter((id) => templates[id] && templates[id].cost > 0);
      const members = [];
      let left = encounter.allowance;
      for (let guard = 0; guard < 500; guard++) {
        const fits = pool.filter((id) => templates[id].cost <= left);
        if (!fits.length) break;
        const id = fits[Math.floor(rng() * fits.length)];
        members.push(Party.newMember(id));
        left -= templates[id].cost;
      }
      return members;
    },

    // Assign auto spawn points to members without a manual one.
    // Centered rows; highest cost in the back line (nearest own wall).
    layout(members, team, templates, config) {
      const S = config.room.size, w = config.room.wallThickness, f = config.formation;
      const dir = team === 'friendly' ? -1 : 1;            // toward room center
      let y = team === 'friendly' ? S - w - f.backMargin : w + f.backMargin;
      const avail = S - 2 * (w + f.sideMargin);

      const auto = members
        .map((m, i) => ({ m, i, d: Party.resolve(m, templates) }))
        .filter((o) => !(o.m.spawn && o.m.spawn.manual))
        .sort((a, b) => b.d.cost - a.d.cost || a.i - b.i);

      // Rows: a new row per cost tier, wrapping when a row is full.
      const rows = [];
      let row = null;
      for (const o of auto) {
        const width = o.d.radius * 2;
        if (!row || row.cost !== o.d.cost || row.width + f.colGap + width > avail) {
          row = { cost: o.d.cost, items: [], width: -f.colGap, depth: 0 };
          rows.push(row);
        }
        row.items.push(o);
        row.width += f.colGap + width;
        row.depth = Math.max(row.depth, width);
      }

      for (const r of rows) {
        const cy = y + (dir * r.depth) / 2;
        let x = S / 2 - r.width / 2;
        for (const o of r.items) {
          o.m.spawn = { x: +(x + o.d.radius).toFixed(2), y: +cy.toFixed(2), manual: false };
          x += o.d.radius * 2 + f.colGap;
        }
        y += dir * (r.depth + f.rowGap);
      }
      return members;
    },

    // Units for Game.reset(): resolved stats + derived combat numbers.
    spawnList(members, templates, team, items, config) {
      for (const m of members) if (!m.tendencies) Party.rollTendencies(m, templates, config.ai.tendencyVariation);
      return members.map((m) => ({
        def: (() => {
          const d = Object.assign(Party.resolve(m, templates), { team, templateId: m.template });
          Object.assign(d, Combat().derive(d, items, config));
          d.E = config.experience ? Exp().base(d.experience, d.expXp, config) : 1;
          d.famXp = clone(d.familiarity);
          d.famGain = emptyFam();
          return d;
        })(),
        x: m.spawn ? m.spawn.x : 50,
        y: m.spawn ? m.spawn.y : 50,
        memberUid: m.uid,
      }));
    },

    // ---- save diffs ----------------------------------------------------------
    // Fields of obj that differ from base (recursing into plain objects).
    diff(base, obj) {
      const out = {};
      for (const k of Object.keys(obj || {})) {
        const b = base ? base[k] : undefined, v = obj[k];
        if (isObj(v) && isObj(b)) { const d = Party.diff(b, v); if (Object.keys(d).length) out[k] = d; }
        else if (JSON.stringify(v) !== JSON.stringify(b)) out[k] = clone(v);
      }
      return out;
    },

    // base with diff applied (recursing into plain objects).
    merge(base, d) {
      const out = clone(base || {});
      for (const k of Object.keys(d || {})) {
        out[k] = isObj(d[k]) && isObj(out[k]) ? Party.merge(out[k], d[k]) : clone(d[k]);
      }
      return out;
    },

    // ---- templates: import / export --------------------------------------
    slug(name) {
      return String(name || 'unit').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'unit';
    },

    uniqueId(base, templates) {
      let id = Party.slug(base), n = 2;
      while (templates[id]) id = Party.slug(base) + '-' + n++;
      return id;
    },

    // Keep only known fields with sane types.
    sanitize(obj, fallbackTeam) {
      const t = {};
      for (const k of STR_FIELDS) t[k] = typeof obj[k] === 'string' ? obj[k] : FALLBACK[k];
      for (const k of NUM_FIELDS) {
        const v = Number(obj[k]);
        t[k] = Number.isFinite(v) ? v : FALLBACK[k];
      }
      t.armor = emptyArmor();
      if (obj.armor && typeof obj.armor === 'object') {
        for (const s of SLOTS) if (typeof obj.armor[s] === 'string') t.armor[s] = obj.armor[s];
      }
      t.familiarity = emptyFam();
      if (obj.familiarity && typeof obj.familiarity === 'object') {
        for (const c of FAM_CATS) for (const [k, v] of Object.entries(obj.familiarity[c] || {})) {
          if (Number.isFinite(Number(v))) t.familiarity[c][k] = Number(v);
        }
      }
      t.tendencies = neutralTendencies();
      if (obj.tendencies && typeof obj.tendencies === 'object') {
        for (const k of TENDENCY_KEYS) { const v = Number(obj.tendencies[k]); if (Number.isFinite(v)) t.tendencies[k] = v; }
      }
      if (t.team !== 'friendly' && t.team !== 'enemy') t.team = fallbackTeam || 'enemy';
      if (t.shape !== 'circle' && t.shape !== 'square') t.shape = 'circle';
      if (!FOCUS.includes(t.focus)) t.focus = 'optimal';
      if (!MODS.includes(t.focusMod)) t.focusMod = 'any';
      if (!/^#[0-9a-f]{6}$/i.test(t.color)) t.color = FALLBACK.color;
      return t;
    },

    // Update a template/override object from an older save in place.
    // gearFrom: template whose weapon/armor fill in when missing.
    // Rename old terms in saved/imported data: hero -> friendly (team), heroParty ->
    // playerParty, familiarity 'enemy' -> 'unit', old stat and tab names. Safe to rerun.
    migrateTerms(v, parentKey) {
      if (Array.isArray(v)) return v.map((x) => Party.migrateTerms(x, parentKey));
      if (!v || typeof v !== 'object') return v;
      const KEYS = { heroParty: 'playerParty', enemiesKilled: 'unitsKilled', heroDeaths: 'playerUnitDeaths' };
      const TABS = { party: 'player-party', enemies: 'enemy-party' };
      const out = {};
      for (const [k, x] of Object.entries(v)) {
        let nk = KEYS[k] || k;
        if (k === 'enemy' && ['familiarity', 'famXp', 'famGain'].includes(parentKey)) nk = 'unit';
        let nx = Party.migrateTerms(x, nk);
        if ((nk === 'team' || nk === 'addTeam') && nx === 'hero') nx = 'friendly';
        if (nk === 'key' && typeof nx === 'string' && nx.startsWith('hero:')) nx = 'friendly:' + nx.slice(5);
        if (nk === 'lastTab' && TABS[nx]) nx = TABS[nx];
        out[nk] = nx;
      }
      return out;
    },

    migrate(obj, gearFrom) {
      for (const k of OBSOLETE) delete obj[k];
      if (gearFrom) {
        if (typeof obj.weapon !== 'string') obj.weapon = gearFrom.weapon || '';
        if (!obj.armor || typeof obj.armor !== 'object') obj.armor = clone(gearFrom.armor || emptyArmor());
        obj.armor = Object.assign(emptyArmor(), obj.armor);
        if (!obj.tendencies) obj.tendencies = clone(gearFrom.tendencies || neutralTendencies());
        if (!obj.familiarity) obj.familiarity = clone(gearFrom.familiarity || emptyFam());
        if (typeof obj.experience !== 'number') obj.experience = gearFrom.experience || 1;
        if (typeof obj.endurance !== 'number') obj.endurance = gearFrom.endurance || 4;
        if (typeof obj.focus !== 'string') obj.focus = gearFrom.focus || 'optimal';
        if (typeof obj.focusMod !== 'string') obj.focusMod = gearFrom.focusMod || 'any';
        if (typeof obj.family !== 'string') obj.family = gearFrom.family || '';
      }
      return obj;
    },

    // Unit JSON includes the items it uses so it can be imported anywhere.
    exportJSON(def, id, items) {
      const out = { format: 'grelth-unit', version: 2, id: id || Party.slug(def.name) };
      Object.assign(out, Party.sanitize(def));
      out.items = {};
      for (const iid of [def.weapon, def.ranged, ...SLOTS.map((s) => (def.armor || {})[s])]) {
        if (iid && items[iid]) out.items[iid] = Combat().sanitizeItem(items[iid]);
      }
      return JSON.stringify(out, null, 2);
    },

    // Accepts one unit or item object, an array of them, or { units: [...], items: [...] }.
    parseImport(text, fallbackTeam) {
      const data = Party.migrateTerms(JSON.parse(text));
      let list;
      if (Array.isArray(data)) list = data;
      else if (Array.isArray(data.units) || Array.isArray(data.items)) list = [...(data.units || []), ...(Array.isArray(data.items) ? data.items : [])];
      else list = [data];
      const units = [], items = [];
      for (const o of list) {
        if (!o || typeof o !== 'object') continue;
        if (o.format === 'grelth-item' || o.kind === 'weapon' || o.kind === 'armor') {
          items.push({ id: o.id || o.name, item: Combat().sanitizeItem(o) });
        } else {
          const embedded = o.items && typeof o.items === 'object' && !Array.isArray(o.items) ? o.items : {};
          const its = Object.entries(embedded).map(([iid, it]) => ({ id: iid, item: Combat().sanitizeItem(it) }));
          units.push({ id: o.id || o.name, def: Party.sanitize(o, fallbackTeam), items: its });
        }
      }
      return { units, items };
    },

    // Add parsed imports to the library. Items with an existing id are reused
    // when identical, otherwise added under a new id (and units re-pointed).
    applyImport(parsed, templates, items) {
      const same = (a, b) => JSON.stringify(Combat().sanitizeItem(a)) === JSON.stringify(Combat().sanitizeItem(b));
      const addItem = (id, item) => {
        const key = Party.slug(id || item.name);
        if (items[key] && same(items[key], item)) return key;
        const nid = items[key] ? Party.uniqueId(key, items) : key;
        items[nid] = Object.assign(item, { custom: true });
        return nid;
      };
      const out = { units: [], items: [] };
      for (const { id, item } of parsed.items) out.items.push(addItem(id, item));
      for (const { id, def, items: its } of parsed.units) {
        const remap = {};
        for (const it of its) remap[it.id] = addItem(it.id, it.item);
        if (def.weapon && remap[def.weapon]) def.weapon = remap[def.weapon];
        if (def.ranged && remap[def.ranged]) def.ranged = remap[def.ranged];
        for (const s of SLOTS) if (def.armor[s] && remap[def.armor[s]]) def.armor[s] = remap[def.armor[s]];
        const nid = Party.uniqueId(id || def.name, templates);
        templates[nid] = Object.assign(def, { custom: true });
        out.units.push(nid);
      }
      return out;
    },
  };

  root.Party = Party;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : module.exports);
