// Parties, members, templates and spawn layout. No DOM; runs under Node too.
//
// Template: a unit definition (stats, look, cost). Editing it affects every
//           member made from it.
// Member:   { uid, template, overrides, spawn }. overrides holds only the
//           fields changed on this member. spawn is { x, y, manual }.
(function (root) {
  const NUM_FIELDS = ['cost', 'maxHp', 'damageMin', 'damageMax', 'missChance', 'attackRange',
    'attackCooldown', 'moveSpeed', 'aoeRadius', 'radius'];
  const STR_FIELDS = ['name', 'team', 'shape', 'color', 'sprite'];
  const FIELDS = [...STR_FIELDS, ...NUM_FIELDS];

  let counter = 0;
  const uid = (p = 'm') => p + Date.now().toString(36) + (counter++).toString(36);
  const clone = (o) => JSON.parse(JSON.stringify(o));

  const FALLBACK = {
    name: 'Unknown', team: 'enemy', cost: 1, maxHp: 50, damageMin: 5, damageMax: 8, missChance: 0.1,
    attackRange: 4, attackCooldown: 1, moveSpeed: 12, aoeRadius: 0, radius: 3, shape: 'circle',
    color: '#888888', sprite: '',
  };

  const Party = {
    NUM_FIELDS, STR_FIELDS, FIELDS, uid, clone,

    newMember(template, extra = {}) {
      return Object.assign({ uid: uid(), template, overrides: {}, spawn: null }, extra);
    },

    // Effective definition for a member: template + its overrides.
    resolve(member, templates) {
      return Object.assign({}, FALLBACK, templates[member.template] || {}, member.overrides);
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
      const dir = team === 'hero' ? -1 : 1;            // toward room center
      let y = team === 'hero' ? S - w - f.backMargin : w + f.backMargin;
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

    // Units for Game.reset().
    spawnList(members, templates, team) {
      return members.map((m) => ({
        def: Object.assign(Party.resolve(m, templates), { team }),
        x: m.spawn ? m.spawn.x : 50,
        y: m.spawn ? m.spawn.y : 50,
        memberUid: m.uid,
      }));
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
      if (t.team !== 'hero' && t.team !== 'enemy') t.team = fallbackTeam || 'enemy';
      if (t.shape !== 'circle' && t.shape !== 'square') t.shape = 'circle';
      if (!/^#[0-9a-f]{6}$/i.test(t.color)) t.color = FALLBACK.color;
      return t;
    },

    exportJSON(def, id) {
      const out = { format: 'grelth-unit', version: 1, id: id || Party.slug(def.name) };
      for (const k of FIELDS) out[k] = def[k];
      return JSON.stringify(out, null, 2);
    },

    // Accepts one unit object, an array, or { units: [...] }. Returns parsed templates.
    parseImport(text, fallbackTeam) {
      const data = JSON.parse(text);
      const list = Array.isArray(data) ? data : Array.isArray(data.units) ? data.units : [data];
      return list.filter((o) => o && typeof o === 'object')
        .map((o) => ({ id: o.id || o.name, def: Party.sanitize(o, fallbackTeam) }));
    },
  };

  root.Party = Party;
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : module.exports);
