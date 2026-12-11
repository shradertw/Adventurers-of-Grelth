// Instance Editor: build instances (dungeons, temples, castles, …) from rooms on a 1 ft grid.
// Rooms hold furniture spawns, doors, chests and an enemy party. Rooms can be saved as
// blueprints and dragged back in. Labels say what a spawn takes (bed, chair…); themes say
// what fits a room (castle, bedroom…). Saved in localStorage; Export/Import JSON.
(function () {
  'use strict';
  const KEY = 'grelth.instances.v1';
  const OLD_KEY = 'grelth.mapgen.v1';   // Room Creator data: rooms become blueprints
  const FORMAT = 'grelth-instances';
  const VERSION = 1;
  const CFG = (window.G && window.G.CONFIG) || {};
  const T = (CFG.room && CFG.room.wallThickness) || 2;   // wall thickness, inside each room
  const SIDES = ['n', 'e', 's', 'w'];
  const SIDE_NAME = { n: 'North', e: 'East', s: 'South', w: 'West' };
  const SPAWN_R = 0.8, CHEST_W = 3, CHEST_H = 2;
  const IMG_MAX = 128;
  const TEMPLATES = Object.keys(CFG.unitTemplates || {});

  const $ = (s) => document.querySelector(s);
  const uid = (p) => p + Math.random().toString(36).slice(2, 8);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null) el.append(c.nodeType ? c : String(c));
    return el;
  };

  // ---- data -----------------------------------------------------------------
  const FURNITURE = () => {
    const f = (id, name, labels, w, d, themes = []) => ({ id, name, labels, themes, w, h: d, image: '' });
    return [
      f('f-bed', 'Bed', ['bed'], 4, 7), f('f-cot', 'Cot', ['bed'], 3, 6, ['dungeon']),
      f('f-chair', 'Chair', ['chair'], 2, 2), f('f-stool', 'Stool', ['chair'], 1.5, 1.5),
      f('f-bench', 'Bench', ['chair'], 5, 1.5), f('f-table', 'Table', ['table'], 5, 3),
      f('f-nightstand', 'Nightstand', ['table', 'storage'], 2, 2), f('f-desk', 'Desk', ['table', 'storage'], 4, 2),
      f('f-shelf', 'Shelf', ['storage'], 4, 1.5), f('f-wardrobe', 'Wardrobe', ['storage'], 4, 2, ['castle']),
      f('f-chest', 'Chest', ['storage'], 3, 2), f('f-crate', 'Crate', ['storage'], 2, 2, ['dungeon']),
    ];
  };
  const enc = (allowance, pool) => ({ allowance, pool });
  const room = (id, name, x, y, w, hh, extra = {}) => Object.assign({ id, name, x, y, w, h: hh, themes: [], spawns: [], doors: [], chests: [], encounter: null, start: false }, extra);
  function testInstance() {
    // Test Scenario 01_rooms as an instance: Room 0 (100 × 100) with four 50 × 50 rooms.
    const R = (n, side, x, y) => room('r' + n, 'Room ' + n, x, y, 50, 50, { encounter: enc(5, ['rat', 'imp']) });
    return {
      id: 'i-test-01', name: 'Test Scenario 01_rooms', themes: ['dungeon'],
      rooms: [
        room('r0', 'Room 0', 0, 0, 100, 100, {
          start: true, encounter: enc(30, ['rat', 'imp', 'grunt', 'ogre', 'bandit', 'warrior', 'guard', 'thief', 'blaster', 'sentry']),
          chests: [{ id: 'c-m', x: 8, y: 6, contents: 'melee' }, { id: 'c-r', x: 92, y: 6, contents: 'ranged' }],
          doors: [
            { id: 'd1', side: 'w', offset: 50, width: 10, locked: false }, { id: 'd2', side: 'n', offset: 50, width: 10, locked: false },
            { id: 'd3', side: 'e', offset: 50, width: 10, locked: false }, { id: 'd4', side: 's', offset: 50, width: 10, locked: false },
          ],
        }),
        R(1, 'w', -50, 25), R(2, 'n', 25, -50), R(3, 'e', 100, 25), R(4, 's', 25, 100),
      ],
    };
  }
  function bedroom() {
    return room('b-bedroom', 'Bedroom', 0, 0, 24, 20, {
      themes: ['bedroom'],
      spawns: [
        { id: 's1', x: 12, y: 8, rot: 0, labels: ['bed'], items: [] },
        { id: 's2', x: 6, y: 3.5, rot: 0, labels: ['storage'], items: [] },
        { id: 's3', x: 18, y: 3.5, rot: 0, labels: ['storage'], items: [] },
        { id: 's4', x: 20.5, y: 10, rot: 90, labels: ['storage', 'table'], items: [] },
        { id: 's5', x: 4, y: 11, rot: 270, labels: ['table'], items: [] },
        { id: 's6', x: 6.5, y: 11, rot: 270, labels: ['chair'], items: [] },
      ],
      doors: [{ id: 'd1', side: 's', offset: 12, width: 4, locked: false }],
    });
  }
  function defaults() {
    return {
      format: FORMAT, version: VERSION,
      labels: ['bed', 'chair', 'table', 'storage'],
      themes: ['castle', 'temple', 'dungeon', 'bedroom'],
      furniture: FURNITURE(),
      blueprints: [bedroom(), room('b-hall', 'Hallway', 0, 0, 10, 40, { doors: [{ id: 'd1', side: 'n', offset: 5, width: 6, locked: false }, { id: 'd2', side: 's', offset: 5, width: 6, locked: false }] })],
      instances: [testInstance()],
    };
  }
  // Room Creator rooms (floor-sized, walls outside) become blueprints (walls inside).
  function fromRoomCreator(old) {
    const d = defaults();
    d.labels = [...new Set([...(old.labels || []), ...d.labels])];
    d.furniture = (old.furniture || d.furniture).map((f) => Object.assign({ themes: [] }, f));
    for (const r of old.rooms || []) {
      d.blueprints.push(room('b-' + r.id, r.name, 0, 0, r.w + 2 * T, r.h + 2 * T, {
        spawns: (r.spawns || []).map((s) => Object.assign({}, s, { x: s.x + T, y: s.y + T })),
        doors: (r.doors || []).map((x) => Object.assign({ locked: false }, x, { offset: x.offset + T })),
      }));
    }
    return d;
  }
  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY));
      if (d && d.format === FORMAT && Array.isArray(d.instances)) return d;
    } catch {}
    try {
      const old = JSON.parse(localStorage.getItem(OLD_KEY));
      if (old && old.format === 'grelth-rooms') return fromRoomCreator(old);
    } catch {}
    return defaults();
  }

  const S = {
    data: load(), instId: '', sel: null, tool: 'select', preview: false, picks: {}, showDepth: true,
    drag: null, place: null, tab: 'blueprints',
    view: { scale: 6, ox: 40, oy: 40, dpr: 1 }, pointers: new Map(),
  };
  S.instId = (S.data.instances[0] || {}).id || '';
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S.data)); } catch (e) { hint('Save failed: ' + e.message); } };
  const inst = () => S.data.instances.find((i) => i.id === S.instId);
  const furn = (id) => S.data.furniture.find((f) => f.id === id);
  const roomById = (id) => (inst() || { rooms: [] }).rooms.find((r) => r.id === id);
  const effThemes = (r) => (r.themes && r.themes.length ? r.themes : (inst() || {}).themes || []);
  function selected() {
    if (!S.sel) return null;
    if (S.sel.kind === 'furniture') return furn(S.sel.id);
    const r = roomById(S.sel.room); if (!r) return null;
    if (S.sel.kind === 'room') return r;
    const list = { spawn: r.spawns, door: r.doors, chest: r.chests }[S.sel.kind];
    return list && list.find((x) => x.id === S.sel.id);
  }

  // ---- geometry: doors link rooms that share a wall ---------------------------
  function doorWorld(r, d) {   // gap center on the room's outer edge + span axis
    if (d.side === 'n') return { x: r.x + d.offset, y: r.y, horiz: true };
    if (d.side === 's') return { x: r.x + d.offset, y: r.y + r.h, horiz: true };
    if (d.side === 'w') return { x: r.x, y: r.y + d.offset, horiz: false };
    return { x: r.x + r.w, y: r.y + d.offset, horiz: false };
  }
  // The room on the other side of a door: its opposite edge lies on the same line and spans the gap.
  function otherRoom(rooms, r, d) {
    const p = doorWorld(r, d), half = d.width / 2;
    return rooms.find((o) => {
      if (o === r) return false;
      if (d.side === 'n') return o.y + o.h === r.y && p.x - half >= o.x + T && p.x + half <= o.x + o.w - T;
      if (d.side === 's') return o.y === r.y + r.h && p.x - half >= o.x + T && p.x + half <= o.x + o.w - T;
      if (d.side === 'w') return o.x + o.w === r.x && p.y - half >= o.y + T && p.y + half <= o.y + o.h - T;
      return o.x === r.x + r.w && p.y - half >= o.y + T && p.y + half <= o.y + o.h - T;
    }) || null;
  }
  function overlaps(a, b) { return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h; }

  // rDistance: fewest doors from the start room. rDepth: fewest locked doors from the start
  // (repeat "neighbor rDepth + 1 if locked" until nothing changes).
  function analyze(I) {
    const rooms = I.rooms, edges = [];
    for (const r of rooms) for (const d of r.doors) {
      const o = otherRoom(rooms, r, d);
      if (o) edges.push({ a: r, b: o, locked: !!d.locked, door: d });
    }
    const start = rooms.find((r) => r.start) || rooms[0];
    const dist = new Map(), depth = new Map();
    if (start) {
      dist.set(start.id, 0);
      const q = [start];
      while (q.length) {
        const r = q.shift();
        for (const e of edges) for (const [x, y] of [[e.a, e.b], [e.b, e.a]]) {
          if (x === r && !dist.has(y.id)) { dist.set(y.id, dist.get(r.id) + 1); q.push(y); }
        }
      }
      depth.set(start.id, 0);
      for (let changed = true, n = 0; changed && n < 1000; n++) {
        changed = false;
        for (const e of edges) for (const [x, y] of [[e.a, e.b], [e.b, e.a]]) {
          if (!depth.has(x.id)) continue;
          const v = depth.get(x.id) + (e.locked ? 1 : 0);
          if (!depth.has(y.id) || v < depth.get(y.id)) { depth.set(y.id, v); changed = true; }
        }
      }
    }
    return { edges, start, dist, depth };
  }

  function checks(I) {
    const out = [], A = analyze(I);
    if (!I.rooms.length) return [['warn', 'Add a room']];
    for (const r of I.rooms) if (!A.dist.has(r.id)) out.push(['bad', `${r.name}: unreachable`]);
    for (let i = 0; i < I.rooms.length; i++) for (let j = i + 1; j < I.rooms.length; j++) {
      if (overlaps(I.rooms[i], I.rooms[j])) out.push(['bad', `${I.rooms[i].name} overlaps ${I.rooms[j].name}`]);
    }
    for (const r of I.rooms) for (const d of r.doors) if (!otherRoom(I.rooms, r, d)) out.push(['warn', `${r.name}: ${SIDE_NAME[d.side]} door leads nowhere`]);
    // Each locked door needs a chest on the near side (a room of lower rDepth); otherwise one is added at generation.
    for (const e of A.edges) {
      if (!e.locked) continue;
      const lo = Math.min(A.depth.get(e.a.id) ?? 1e9, A.depth.get(e.b.id) ?? 1e9);
      const has = I.rooms.some((r) => (A.depth.get(r.id) ?? 1e9) <= lo && r.chests.length);
      if (!has) out.push(['warn', `Locked door ${e.a.name}–${e.b.name}: no chest before it (one is added)`]);
    }
    const locked = A.edges.filter((e) => e.locked).length;
    out.push(['good', `${I.rooms.length} rooms · ${A.edges.length} doors · ${locked} locked`]);
    return out;
  }

  // ---- images -----------------------------------------------------------------
  const COLORS = ['#8a6d3b', '#4f7a5a', '#5a6a8f', '#8f5a6a', '#7a6a4a', '#4f7f84'];
  function placeholder(f) {
    const initials = (f.name || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
    let n = 0; for (const c of f.id) n = (n * 31 + c.charCodeAt(0)) >>> 0;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="8" fill="${COLORS[n % COLORS.length]}"/><rect x="4" y="4" width="56" height="56" rx="6" fill="none" stroke="rgba(255,255,255,.35)" stroke-dasharray="4 3"/><text x="32" y="40" font-family="sans-serif" font-size="22" font-weight="700" text-anchor="middle" fill="#fff">${initials}</text></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  const imgSrc = (f) => f.image || placeholder(f);
  const imgCache = {};
  function imgFor(f) {
    const src = imgSrc(f);
    let im = imgCache[f.id];
    if (!im || im.dataset.src !== src) { im = new Image(); im.dataset.src = src; im.onload = draw; im.src = src; imgCache[f.id] = im; }
    return im.complete && im.naturalWidth ? im : null;
  }
  function readImage(file, cb) {
    const fr = new FileReader();
    fr.onload = () => {
      const im = new Image();
      im.onload = () => {
        const k = Math.min(1, IMG_MAX / Math.max(im.width, im.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        cb(c.toDataURL('image/png'));
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  }

  // ---- preview: label fits the spawn, themes fit the room (or a specific item) ---
  function allowedFor(sp, r) {
    const th = r ? effThemes(r) : [];
    return S.data.furniture.filter((f) => sp.items.includes(f.id) ||
      (f.labels.some((l) => sp.labels.includes(l)) && (!f.themes || !f.themes.length || !th.length || f.themes.some((t) => th.includes(t)))));
  }
  function reroll() {
    S.picks = {};
    const I = inst(); if (!I) return;
    for (const r of I.rooms) for (const sp of r.spawns) {
      const list = allowedFor(sp, r);
      if (list.length) S.picks[r.id + '/' + sp.id] = list[Math.floor(Math.random() * list.length)].id;
    }
  }

  // ---- canvas -------------------------------------------------------------------
  const canvas = $('#canvas'), ctx = canvas.getContext('2d');
  function resize() {
    const rect = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr);
    S.view.dpr = dpr;
  }
  function fitView() {
    const I = inst(), rect = canvas.getBoundingClientRect();
    if (!I || !I.rooms.length) { S.view.scale = 6; S.view.ox = rect.width / 2; S.view.oy = rect.height / 2; return; }
    const x0 = Math.min(...I.rooms.map((r) => r.x)), y0 = Math.min(...I.rooms.map((r) => r.y));
    const x1 = Math.max(...I.rooms.map((r) => r.x + r.w)), y1 = Math.max(...I.rooms.map((r) => r.y + r.h));
    const pad = 30, sc = clamp(Math.min((rect.width - 2 * pad) / (x1 - x0), (rect.height - 2 * pad) / (y1 - y0)), 0.5, 60);
    S.view.scale = sc;
    S.view.ox = (rect.width - (x1 - x0) * sc) / 2 - x0 * sc;
    S.view.oy = (rect.height - (y1 - y0) * sc) / 2 - y0 * sc;
  }
  const toWorld = (px, py) => ({ x: (px - S.view.ox) / S.view.scale, y: (py - S.view.oy) / S.view.scale });
  const evWorld = (e) => { const rect = canvas.getBoundingClientRect(); return toWorld(e.clientX - rect.left, e.clientY - rect.top); };
  const snap = (v) => Math.round(v);
  const snapHalf = (v) => Math.round(v * 2) / 2;

  function gapRect(r, d) {
    const p = doorWorld(r, d), half = d.width / 2;
    return p.horiz ? { x: p.x - half, y: d.side === 'n' ? r.y : r.y + r.h - T, w: d.width, h: T }
      : { x: d.side === 'w' ? r.x : r.x + r.w - T, y: p.y - half, w: T, h: d.width };
  }

  function draw() {
    const I = inst(), { scale: sc, ox, oy, dpr } = S.view;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#14110d'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!I) return;
    ctx.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * ox, dpr * oy);
    const px = 1 / sc, rect = canvas.getBoundingClientRect();
    // grid: 1 ft when zoomed in, 5 / 10 ft lines always
    const w0 = toWorld(0, 0), w1 = toWorld(rect.width, rect.height);
    const step = sc >= 8 ? 1 : sc >= 2 ? 5 : 10;
    for (let x = Math.floor(w0.x / step) * step; x <= w1.x; x += step) {
      ctx.strokeStyle = x % 10 === 0 ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.03)'; ctx.lineWidth = px;
      ctx.beginPath(); ctx.moveTo(x, w0.y); ctx.lineTo(x, w1.y); ctx.stroke();
    }
    for (let y = Math.floor(w0.y / step) * step; y <= w1.y; y += step) {
      ctx.strokeStyle = y % 10 === 0 ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.03)'; ctx.lineWidth = px;
      ctx.beginPath(); ctx.moveTo(w0.x, y); ctx.lineTo(w1.x, y); ctx.stroke();
    }
    const A = analyze(I), bad = new Set();
    for (let i = 0; i < I.rooms.length; i++) for (let j = i + 1; j < I.rooms.length; j++) if (overlaps(I.rooms[i], I.rooms[j])) { bad.add(I.rooms[i].id); bad.add(I.rooms[j].id); }
    for (const r of I.rooms) {
      ctx.fillStyle = '#3a3226'; ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.fillStyle = bad.has(r.id) ? '#3a1d1d' : '#26211a'; ctx.fillRect(r.x + T, r.y + T, r.w - 2 * T, r.h - 2 * T);
    }
    for (const r of I.rooms) {
      const on = S.sel && S.sel.room === r.id;
      // doors
      for (const d of r.doors) {
        const linked = !!otherRoom(I.rooms, r, d), dsel = on && S.sel.kind === 'door' && S.sel.id === d.id;
        const g = Object.assign({}, gapRect(r, d));
        if (linked) { // cut through the neighbor's wall too
          if (d.side === 'n') g.y -= T; if (d.side === 'w') g.x -= T;
          if (d.side === 'n' || d.side === 's') g.h += T; else g.w += T;
        }
        ctx.fillStyle = d.locked ? '#8a3a2a' : linked ? '#26211a' : '#7a5230';
        ctx.fillRect(g.x, g.y, g.w, g.h);
        ctx.strokeStyle = dsel ? '#d8a24a' : linked ? (d.locked ? '#e0a050' : '#6a5a40') : '#e05050'; ctx.lineWidth = (dsel ? 3 : 1.5) * px;
        ctx.strokeRect(g.x, g.y, g.w, g.h);
        if (d.locked) { // padlock mark
          const c = { x: g.x + g.w / 2, y: g.y + g.h / 2 };
          ctx.fillStyle = '#e0a050'; ctx.fillRect(c.x - 0.6, c.y - 0.3, 1.2, 0.9);
          ctx.beginPath(); ctx.arc(c.x, c.y - 0.3, 0.4, Math.PI, 0); ctx.strokeStyle = '#e0a050'; ctx.lineWidth = 0.2; ctx.stroke();
        }
      }
      // preview furniture
      if (S.preview) for (const sp of r.spawns) {
        const f = furn(S.picks[r.id + '/' + sp.id]); if (!f) continue;
        ctx.save(); ctx.translate(r.x + sp.x, r.y + sp.y); ctx.rotate((sp.rot || 0) * Math.PI / 180);
        const im = imgFor(f);
        if (im) ctx.drawImage(im, -f.w / 2, -f.h / 2, f.w, f.h); else { ctx.fillStyle = '#5a4a32'; ctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h); }
        ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = px; ctx.strokeRect(-f.w / 2, -f.h / 2, f.w, f.h);
        ctx.restore();
      }
      // chests
      for (const c of r.chests) {
        const csel = on && S.sel.kind === 'chest' && S.sel.id === c.id;
        ctx.fillStyle = '#8a6a2a'; ctx.fillRect(r.x + c.x - CHEST_W / 2, r.y + c.y - CHEST_H / 2, CHEST_W, CHEST_H);
        ctx.strokeStyle = csel ? '#d8a24a' : '#4a3a1a'; ctx.lineWidth = (csel ? 3 : 1.5) * px;
        ctx.strokeRect(r.x + c.x - CHEST_W / 2, r.y + c.y - CHEST_H / 2, CHEST_W, CHEST_H);
      }
      // spawns
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const sp of r.spawns) {
        const ssel = on && S.sel.kind === 'spawn' && S.sel.id === sp.id, empty = !allowedFor(sp, r).length;
        const x = r.x + sp.x, y = r.y + sp.y;
        ctx.globalAlpha = S.preview && !ssel ? 0.45 : 1;
        ctx.beginPath(); ctx.arc(x, y, SPAWN_R, 0, Math.PI * 2);
        ctx.fillStyle = empty ? 'rgba(224,80,80,0.35)' : 'rgba(111,183,255,0.3)'; ctx.fill();
        ctx.strokeStyle = ssel ? '#d8a24a' : empty ? '#e05050' : '#6fb7ff'; ctx.lineWidth = (ssel ? 3 : 1.5) * px; ctx.stroke();
        const a = ((sp.rot || 0) - 90) * Math.PI / 180;
        ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * SPAWN_R, y + Math.sin(a) * SPAWN_R); ctx.lineTo(x + Math.cos(a) * (SPAWN_R + 0.6), y + Math.sin(a) * (SPAWN_R + 0.6)); ctx.stroke();
        if (sc >= 6) {
          ctx.fillStyle = '#ece3d4'; ctx.font = `600 ${11 * px}px system-ui, sans-serif`;
          ctx.fillText([...sp.labels.map((l) => l[0].toUpperCase()), ...(sp.items.length ? ['+' + sp.items.length] : [])].join('') || '?', x, y);
        }
        ctx.globalAlpha = 1;
      }
      // selection outline + resize handle
      if (on && S.sel.kind === 'room') {
        ctx.strokeStyle = '#d8a24a'; ctx.lineWidth = 2 * px; ctx.strokeRect(r.x, r.y, r.w, r.h);
        ctx.fillStyle = '#d8a24a'; ctx.fillRect(r.x + r.w - 8 * px, r.y + r.h - 8 * px, 8 * px, 8 * px);
      }
    }
    // labels (screen space)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    for (const r of I.rooms) {
      const sx = ox + (r.x + T) * sc + 3, sy = oy + (r.y + T) * sc + 2;
      ctx.fillStyle = '#ece3d4'; ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillText((r.start ? '★ ' : '') + r.name, sx, sy);
      const bits = [];
      if (S.showDepth) bits.push(A.dist.has(r.id) ? `Dist ${A.dist.get(r.id)} · Depth ${A.depth.get(r.id)}` : 'Unreachable');
      if (r.encounter) bits.push(`Power ${r.encounter.allowance}`);
      if (bits.length) { ctx.fillStyle = '#9c8f7c'; ctx.font = '11px system-ui, sans-serif'; ctx.fillText(bits.join(' · '), sx, sy + 14); }
    }
    // blueprint ghost while placing
    if (S.place && S.place.at) {
      const b = S.place.bp, p = S.place.at;
      ctx.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * ox, dpr * oy);
      ctx.globalAlpha = 0.5; ctx.fillStyle = '#d8a24a'; ctx.fillRect(p.x, p.y, b.w, b.h); ctx.globalAlpha = 1;
    }
  }

  // ---- hit tests ------------------------------------------------------------------
  function hit(p) {
    const I = inst(); if (!I) return null;
    for (let i = I.rooms.length - 1; i >= 0; i--) {
      const r = I.rooms[i];
      for (const sp of r.spawns) if (Math.hypot(r.x + sp.x - p.x, r.y + sp.y - p.y) <= SPAWN_R + 0.6) return { kind: 'spawn', room: r.id, id: sp.id };
      for (const c of r.chests) if (Math.abs(r.x + c.x - p.x) <= CHEST_W / 2 + 0.3 && Math.abs(r.y + c.y - p.y) <= CHEST_H / 2 + 0.3) return { kind: 'chest', room: r.id, id: c.id };
      for (const d of r.doors) { const g = gapRect(r, d); if (p.x >= g.x - 0.8 && p.x <= g.x + g.w + 0.8 && p.y >= g.y - 0.8 && p.y <= g.y + g.h + 0.8) return { kind: 'door', room: r.id, id: d.id }; }
    }
    for (let i = I.rooms.length - 1; i >= 0; i--) {
      const r = I.rooms[i];
      if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) {
        const handle = 10 / S.view.scale;
        const corner = p.x >= r.x + r.w - handle && p.y >= r.y + r.h - handle && S.sel && S.sel.kind === 'room' && S.sel.room === r.id;
        return { kind: 'room', room: r.id, corner };
      }
    }
    return null;
  }
  const roomAt = (p) => { const I = inst(); return I && [...I.rooms].reverse().find((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h); };
  function nearestWall(r, p) {
    const dist = { n: Math.abs(p.y - r.y), s: Math.abs(p.y - r.y - r.h), w: Math.abs(p.x - r.x), e: Math.abs(p.x - r.x - r.w) };
    const side = SIDES.reduce((a, b) => (dist[b] < dist[a] ? b : a));
    return { side, offset: side === 'n' || side === 's' ? p.x - r.x : p.y - r.y };
  }
  function clampDoor(r, d) {
    const L = d.side === 'n' || d.side === 's' ? r.w : r.h;
    d.width = clamp(Math.round(d.width), 1, Math.max(1, L - 2 * T));
    d.offset = clamp(snapHalf(d.offset), T + d.width / 2, L - T - d.width / 2);
  }

  // ---- pointer input --------------------------------------------------------------
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect(), mx = e.clientX - rect.left, my = e.clientY - rect.top, w = toWorld(mx, my);
    S.view.scale = clamp(S.view.scale * Math.exp(-e.deltaY * 0.0015), 0.5, 60);
    S.view.ox = mx - w.x * S.view.scale; S.view.oy = my - w.y * S.view.scale;
    draw();
  }, { passive: false });

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    S.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (S.pointers.size === 2) { // pinch
      const [a, b] = [...S.pointers.values()];
      S.drag = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), s0: S.view.scale, ox0: S.view.ox, oy0: S.view.oy, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      return;
    }
    const I = inst(); if (!I) return;
    const p = evWorld(e);
    if (S.tool === 'room') { S.drag = { kind: 'draw', x0: snap(p.x), y0: snap(p.y), room: null }; return; }
    if (S.tool === 'door' || S.tool === 'spawn' || S.tool === 'chest') {
      const r = roomAt(p); if (!r) return;
      if (S.tool === 'door') {
        const w = nearestWall(r, p), d = { id: uid('d-'), side: w.side, offset: w.offset, width: 6, locked: false };
        clampDoor(r, d); r.doors.push(d); S.sel = { kind: 'door', room: r.id, id: d.id };
      } else if (S.tool === 'spawn') {
        const sp = { id: uid('s-'), x: clamp(snapHalf(p.x - r.x), T, r.w - T), y: clamp(snapHalf(p.y - r.y), T, r.h - T), rot: 0, labels: [], items: [] };
        r.spawns.push(sp); S.sel = { kind: 'spawn', room: r.id, id: sp.id };
      } else {
        const c = { id: uid('c-'), x: clamp(snapHalf(p.x - r.x), T + 2, r.w - T - 2), y: clamp(snapHalf(p.y - r.y), T + 1, r.h - T - 1), contents: 'melee' };
        r.chests.push(c); S.sel = { kind: 'chest', room: r.id, id: c.id };
      }
      save(); renderAll(); return;
    }
    const t = hit(p);
    S.sel = t ? { kind: t.kind, room: t.room, id: t.id } : null;
    if (t && t.kind === 'room') {
      const r = roomById(t.room);
      S.drag = t.corner ? { kind: 'resize', room: r.id } : { kind: 'move', room: r.id, dx: p.x - r.x, dy: p.y - r.y };
    } else if (t) S.drag = { kind: t.kind, room: t.room, id: t.id };
    else S.drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, ox: S.view.ox, oy: S.view.oy };
    renderAll();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (S.pointers.has(e.pointerId)) S.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const D = S.drag; if (!D) return;
    if (D.kind === 'pinch') {
      if (S.pointers.size < 2) return;
      const [a, b] = [...S.pointers.values()], rect = canvas.getBoundingClientRect();
      const k = Math.hypot(a.x - b.x, a.y - b.y) / (D.d0 || 1), mx = D.mid.x - rect.left, my = D.mid.y - rect.top;
      const w = { x: (mx - D.ox0) / D.s0, y: (my - D.oy0) / D.s0 };
      S.view.scale = clamp(D.s0 * k, 0.5, 60); S.view.ox = mx - w.x * S.view.scale; S.view.oy = my - w.y * S.view.scale;
      draw(); return;
    }
    if (D.kind === 'pan') { S.view.ox = D.ox + e.clientX - D.sx; S.view.oy = D.oy + e.clientY - D.sy; draw(); return; }
    const p = evWorld(e), I = inst();
    if (D.kind === 'draw') {
      const x = Math.min(D.x0, snap(p.x)), y = Math.min(D.y0, snap(p.y)), w = Math.abs(snap(p.x) - D.x0), hh = Math.abs(snap(p.y) - D.y0);
      if (!D.room && w >= 6 && hh >= 6) {
        D.room = room(uid('r-'), `Room ${I.rooms.length}`, x, y, w, hh, { start: !I.rooms.length });
        I.rooms.push(D.room); S.sel = { kind: 'room', room: D.room.id };
      }
      if (D.room) Object.assign(D.room, { x, y, w: Math.max(6, w), h: Math.max(6, hh) });
      draw(); return;
    }
    const r = roomById(D.room); if (!r) return;
    if (D.kind === 'move') { r.x = snap(p.x - D.dx); r.y = snap(p.y - D.dy); }
    else if (D.kind === 'resize') { resizeRoom(r, Math.max(6, snap(p.x - r.x)), Math.max(6, snap(p.y - r.y))); }
    else if (D.kind === 'spawn') { const sp = r.spawns.find((s) => s.id === D.id); sp.x = clamp(snapHalf(p.x - r.x), T, r.w - T); sp.y = clamp(snapHalf(p.y - r.y), T, r.h - T); }
    else if (D.kind === 'chest') { const c = r.chests.find((s) => s.id === D.id); c.x = clamp(snapHalf(p.x - r.x), T + 2, r.w - T - 2); c.y = clamp(snapHalf(p.y - r.y), T + 1, r.h - T - 1); }
    else if (D.kind === 'door') { const d = r.doors.find((s) => s.id === D.id), w = nearestWall(r, p); d.side = w.side; d.offset = w.offset; clampDoor(r, d); }
    draw(); renderInspector();
  });
  const endPointer = (e) => {
    S.pointers.delete(e.pointerId);
    if (S.drag && S.drag.kind !== 'pan' && S.drag.kind !== 'pinch') { save(); renderAll(); }
    S.drag = null;
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  function resizeRoom(r, w, hh) {
    r.w = w; r.h = hh;
    for (const sp of r.spawns) { sp.x = clamp(sp.x, T, r.w - T); sp.y = clamp(sp.y, T, r.h - T); }
    for (const c of r.chests) { c.x = clamp(c.x, T + 2, r.w - T - 2); c.y = clamp(c.y, T + 1, r.h - T - 1); }
    for (const d of r.doors) clampDoor(r, d);
  }

  document.addEventListener('keydown', (e) => {
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && S.sel && S.sel.kind !== 'furniture') { e.preventDefault(); removeSelected(); }
    if (e.key === 'Escape') { S.sel = null; S.place = null; setTool('select'); }
  });

  function removeSelected() {
    const I = inst(); if (!S.sel || !I) return;
    if (S.sel.kind === 'furniture') {
      if (!confirm('Delete this furniture?')) return;
      const id = S.sel.id;
      S.data.furniture = S.data.furniture.filter((f) => f.id !== id);
      for (const list of [S.data.blueprints, ...S.data.instances.map((i) => i.rooms)]) for (const r of list) for (const sp of r.spawns) sp.items = sp.items.filter((x) => x !== id);
    } else if (S.sel.kind === 'room') {
      const r = roomById(S.sel.room);
      if (!confirm(`Delete ${r.name}?`)) return;
      I.rooms = I.rooms.filter((x) => x.id !== r.id);
      if (r.start && I.rooms[0]) I.rooms[0].start = true;
    } else {
      const r = roomById(S.sel.room), key = { spawn: 'spawns', door: 'doors', chest: 'chests' }[S.sel.kind];
      r[key] = r[key].filter((x) => x.id !== S.sel.id);
    }
    S.sel = null; save(); renderAll();
  }

  // ---- blueprints: drag from the list onto the grid -------------------------------
  function placeBlueprint(bp, at) {
    const I = inst(); if (!I) return;
    const r = clone(bp);
    r.id = uid('r-'); r.x = snap(at.x); r.y = snap(at.y); r.start = !I.rooms.length;
    r.name = bp.name;
    for (const k of ['spawns', 'doors', 'chests']) for (const x of r[k]) x.id = uid(k[0] + '-');
    I.rooms.push(r); S.sel = { kind: 'room', room: r.id };
    save(); reroll(); renderAll();
  }
  function startPlace(bp, e) {
    S.place = { bp, at: null };
    hint('Drop on the grid');
    const move = (ev) => {
      const rect = canvas.getBoundingClientRect();
      const inside = ev.clientX >= rect.left && ev.clientX <= rect.right && ev.clientY >= rect.top && ev.clientY <= rect.bottom;
      S.place.at = inside ? (() => { const w = toWorld(ev.clientX - rect.left, ev.clientY - rect.top); return { x: snap(w.x - bp.w / 2), y: snap(w.y - bp.h / 2) }; })() : null;
      draw();
    };
    const up = (ev) => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      move(ev);
      if (S.place && S.place.at) placeBlueprint(bp, S.place.at);
      S.place = null; hint(''); draw();
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    e.preventDefault();
  }
  function renderBlueprints() {
    const list = $('#bp-list'); list.innerHTML = '';
    if (!S.data.blueprints.length) list.append(h('li', { class: 'muted' }, 'None'));
    for (const bp of S.data.blueprints) {
      const k = 36 / Math.max(bp.w, bp.h);
      const li = h('li', { onpointerdown: (e) => startPlace(bp, e) },
        h('span', { class: 'mini' }, h('i', { style: `left:${(40 - bp.w * k) / 2}px;top:${(32 - bp.h * k) / 2}px;width:${bp.w * k}px;height:${bp.h * k}px` })),
        h('span', { class: 'name' }, bp.name, h('br'), h('span', { class: 'labels' }, `${bp.w}×${bp.h} ft${bp.themes.length ? ' · ' + bp.themes.join(', ') : ''}`)),
        h('button', { class: 'btn small danger', onpointerdown: (e) => e.stopPropagation(), onclick: () => {
          if (!confirm(`Delete blueprint ${bp.name}?`)) return;
          S.data.blueprints = S.data.blueprints.filter((x) => x !== bp); save(); renderBlueprints();
        } }, '×'));
      list.append(li);
    }
  }

  // ---- inspector ----------------------------------------------------------------
  const num = (label, value, onchange, attrs = {}) => h('label', { class: 'row' }, label,
    h('input', Object.assign({ type: 'number', value, step: 1, onchange: (e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) onchange(v); } }, attrs)));
  const toggleTags = (all, on, set) => h('div', { class: 'tags' }, all.map((l) => h('span', { class: 'tag' + (on.includes(l) ? ' on' : ''), onclick: () => set(on.includes(l) ? on.filter((x) => x !== l) : [...on, l]) }, l)));

  function renderInspector() {
    const el = $('#inspector'); el.innerHTML = '';
    const it = selected(), I = inst();
    if (!it) { el.append(h('p', { class: 'muted' }, 'Select a room, door, spawn, chest or furniture')); return; }
    const commit = () => { save(); draw(); renderInspector(); renderLibrary(); renderChecks(); };
    const r = S.sel.room && roomById(S.sel.room);
    if (S.sel.kind === 'room') {
      const A = analyze(I);
      el.append(
        h('label', { class: 'row' }, 'Name', h('input', { type: 'text', value: r.name, onchange: (e) => { r.name = e.target.value.trim() || r.name; commit(); } })),
        h('div', { class: 'row2' }, num('X', r.x, (v) => { r.x = Math.round(v); commit(); }), num('Y', r.y, (v) => { r.y = Math.round(v); commit(); })),
        h('div', { class: 'row2' }, num('W', r.w, (v) => { resizeRoom(r, Math.max(6, Math.round(v)), r.h); commit(); }, { min: 6 }), num('H', r.h, (v) => { resizeRoom(r, r.w, Math.max(6, Math.round(v))); commit(); }, { min: 6 })),
        h('p', { class: 'muted' }, A.dist.has(r.id) ? `Distance ${A.dist.get(r.id)} · Depth ${A.depth.get(r.id)}` : 'Unreachable from start'),
        h('div', { class: 'muted' }, 'Themes' + (r.themes.length ? '' : ` (instance: ${(I.themes || []).join(', ') || 'none'})`)),
        toggleTags(S.data.themes, r.themes, (v) => { r.themes = v; reroll(); commit(); }),
        h('label', { class: 'check row' }, h('input', { type: 'checkbox', checked: !!r.encounter, onchange: (e) => { r.encounter = e.target.checked ? { allowance: 5, pool: ['rat', 'imp'] } : null; commit(); } }), 'Enemy party'),
        r.encounter ? h('div', {},
          num('Power', r.encounter.allowance, (v) => { r.encounter.allowance = Math.max(1, Math.round(v)); commit(); }, { min: 1 }),
          h('div', { class: 'muted' }, 'Pool'),
          toggleTags(TEMPLATES, r.encounter.pool, (v) => { r.encounter.pool = v; commit(); })) : null,
        h('div', { class: 'ins-actions' },
          r.start ? h('span', { class: 'muted' }, '★ Start room') : h('button', { class: 'btn small', onclick: () => { I.rooms.forEach((x) => { x.start = x === r; }); commit(); } }, 'Set as start'),
          h('button', { class: 'btn small', onclick: () => {
            const bp = clone(r); bp.id = uid('b-'); bp.x = 0; bp.y = 0; bp.start = false;
            S.data.blueprints.push(bp); save(); renderBlueprints(); hint(`Saved blueprint ${bp.name}`);
          } }, 'Save as blueprint'),
          h('button', { class: 'btn small danger', onclick: removeSelected }, 'Delete')),
      );
    } else if (S.sel.kind === 'door') {
      const d = it, o = otherRoom(I.rooms, r, d);
      el.append(
        h('div', { class: 'muted' }, `Door · ${r.name} → ${o ? o.name : 'nowhere'}`),
        h('label', { class: 'row' }, 'Wall', h('select', { onchange: (e) => { d.side = e.target.value; clampDoor(r, d); commit(); } }, SIDES.map((s) => h('option', { value: s, selected: d.side === s }, SIDE_NAME[s])))),
        h('div', { class: 'row2' }, num('Center', d.offset, (v) => { d.offset = v; clampDoor(r, d); commit(); }), num('Width', d.width, (v) => { d.width = v; clampDoor(r, d); commit(); }, { min: 1 })),
        h('label', { class: 'check row' }, h('input', { type: 'checkbox', checked: !!d.locked, onchange: (e) => { d.locked = e.target.checked; commit(); } }), 'Locked (needs a key)'),
        h('div', { class: 'ins-actions' }, h('button', { class: 'btn small danger', onclick: removeSelected }, 'Delete')),
      );
    } else if (S.sel.kind === 'chest') {
      const c = it;
      el.append(
        h('div', { class: 'muted' }, `Chest · ${r.name}`),
        h('label', { class: 'row' }, 'Contents', h('select', { onchange: (e) => { c.contents = e.target.value; commit(); } }, ['melee', 'ranged'].map((v) => h('option', { value: v, selected: c.contents === v }, v[0].toUpperCase() + v.slice(1))))),
        h('div', { class: 'ins-actions' }, h('button', { class: 'btn small danger', onclick: removeSelected }, 'Delete')),
      );
    } else if (S.sel.kind === 'spawn') {
      const sp = it;
      el.append(
        h('div', { class: 'muted' }, `Spawn · ${r.name}`),
        h('label', { class: 'row' }, 'Facing', h('select', { onchange: (e) => { sp.rot = +e.target.value; commit(); } }, [0, 90, 180, 270].map((a) => h('option', { value: a, selected: sp.rot === a }, `${a}° ${['N', 'E', 'S', 'W'][a / 90]}`)))),
        h('div', { class: 'muted' }, 'Labels'),
        toggleTags(S.data.labels, sp.labels, (v) => { sp.labels = v; commit(); }),
        h('div', { class: 'muted' }, 'Specific items' + (sp.items.length ? '' : ' (Allow in Furniture)')),
        h('ul', { class: 'allowed-items' }, sp.items.map((id) => { const f = furn(id); return f && h('li', {}, f.name, h('button', { class: 'btn small', onclick: () => { sp.items = sp.items.filter((x) => x !== id); commit(); } }, 'Remove')); })),
        h('p', { class: 'muted' }, `${allowedFor(sp, r).length} furniture fit (themes: ${effThemes(r).join(', ') || 'any'})`),
        h('div', { class: 'ins-actions' }, h('button', { class: 'btn small danger', onclick: removeSelected }, 'Delete')),
      );
    } else {
      const f = it;
      const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: (e) => { const fl = e.target.files[0]; if (fl) readImage(fl, (url) => { f.image = url; commit(); }); } });
      el.append(
        h('div', { class: 'muted' }, 'Furniture'),
        h('label', { class: 'row' }, 'Name', h('input', { type: 'text', value: f.name, onchange: (e) => { f.name = e.target.value.trim() || f.name; commit(); } })),
        h('div', { class: 'row2' }, num('W (ft)', f.w, (v) => { f.w = Math.max(0.5, v); commit(); }, { step: 0.5 }), num('D (ft)', f.h, (v) => { f.h = Math.max(0.5, v); commit(); }, { step: 0.5 })),
        h('div', { class: 'muted' }, 'Labels'), toggleTags(S.data.labels, f.labels, (v) => { f.labels = v; commit(); renderTags(); }),
        h('div', { class: 'muted' }, 'Themes (none = any)'), toggleTags(S.data.themes, f.themes || [], (v) => { f.themes = v; reroll(); commit(); renderTags(); }),
        h('div', { class: 'img-slot' }, h('img', { src: imgSrc(f), alt: f.name }),
          h('div', {}, h('button', { class: 'btn small', onclick: () => file.click() }, f.image ? 'Replace image' : 'Upload image'), ' ',
            f.image ? h('button', { class: 'btn small', onclick: () => { f.image = ''; commit(); } }, 'Use placeholder') : null, file)),
        h('div', { class: 'ins-actions' }, h('button', { class: 'btn small danger', onclick: removeSelected }, 'Delete')),
      );
    }
  }

  // ---- furniture list -------------------------------------------------------------
  function renderFilter() {
    const sel = $('#lib-filter'), cur = sel.value;
    sel.innerHTML = '';
    sel.append(h('option', { value: '' }, 'All'), ...S.data.labels.map((l) => h('option', { value: l, selected: l === cur }, l[0].toUpperCase() + l.slice(1))));
  }
  function renderLibrary() {
    const q = $('#lib-search').value.trim().toLowerCase(), lab = $('#lib-filter').value;
    const list = $('#lib-list'); list.innerHTML = '';
    const sp = S.sel && S.sel.kind === 'spawn' ? selected() : null;
    const rows = S.data.furniture.filter((f) => (!lab || f.labels.includes(lab)) && (!q || f.name.toLowerCase().includes(q) || f.labels.some((l) => l.includes(q)) || (f.themes || []).some((t) => t.includes(q))));
    if (!rows.length) list.append(h('li', { class: 'muted' }, 'None'));
    for (const f of rows) {
      const isSel = S.sel && S.sel.kind === 'furniture' && S.sel.id === f.id, allowed = sp && sp.items.includes(f.id);
      list.append(h('li', { class: isSel ? 'sel' : '', onclick: () => { S.sel = { kind: 'furniture', id: f.id }; renderAll(); } },
        h('img', { src: imgSrc(f), alt: '' }),
        h('span', { class: 'name' }, f.name, h('br'), h('span', { class: 'labels' }, `${f.labels.join(', ') || '–'}${(f.themes || []).length ? ' · ' + f.themes.join(', ') : ''} · ${f.w}×${f.h} ft`)),
        sp ? h('button', { class: 'btn small allow', onclick: (e) => { e.stopPropagation(); sp.items = allowed ? sp.items.filter((x) => x !== f.id) : [...sp.items, f.id]; save(); renderAll(); } }, allowed ? 'Allowed' : 'Allow') : null));
    }
  }

  // ---- labels + themes (shared lists) ---------------------------------------------
  function everyRoom() { return [...S.data.blueprints, ...S.data.instances.flatMap((i) => i.rooms)]; }
  function tagList(kind) {
    const list = S.data[kind], el = $('#' + kind); el.innerHTML = '';
    const used = (t) => kind === 'labels' ? S.data.furniture.filter((f) => f.labels.includes(t)).length
      : S.data.furniture.filter((f) => (f.themes || []).includes(t)).length + everyRoom().filter((r) => r.themes.includes(t)).length;
    if (!list.length) el.append(h('span', { class: 'muted' }, 'None'));
    for (const t of list) el.append(h('span', { class: 'tag' }, t, h('span', { class: 'n' }, used(t)), h('span', { class: 'x', role: 'button', 'aria-label': 'Remove ' + t, onclick: () => removeTag(kind, t, used(t)) }, '×')));
  }
  function addTag(kind, text) {
    const t = String(text || '').trim().toLowerCase();
    if (t && !S.data[kind].includes(t)) S.data[kind].push(t);
    return t;
  }
  function removeTag(kind, t, used) {
    if (used && !confirm(`Remove "${t}" from ${used} uses?`)) return;
    S.data[kind] = S.data[kind].filter((x) => x !== t);
    const drop = (arr) => arr.filter((x) => x !== t);
    if (kind === 'labels') {
      for (const f of S.data.furniture) f.labels = drop(f.labels);
      for (const r of everyRoom()) for (const sp of r.spawns) sp.labels = drop(sp.labels);
      if ($('#lib-filter').value === t) $('#lib-filter').value = '';
    } else {
      for (const f of S.data.furniture) f.themes = drop(f.themes || []);
      for (const r of everyRoom()) r.themes = drop(r.themes);
      for (const i of S.data.instances) i.themes = drop(i.themes || []);
    }
    save(); reroll(); renderAll();
  }
  function renderTags() { tagList('labels'); tagList('themes'); renderFilter(); }
  $('#label-new').addEventListener('keydown', (e) => { if (e.key === 'Enter' && addTag('labels', e.target.value)) { e.target.value = ''; save(); renderAll(); } });
  $('#theme-new').addEventListener('keydown', (e) => { if (e.key === 'Enter' && addTag('themes', e.target.value)) { e.target.value = ''; save(); renderAll(); } });

  // ---- instance panel ---------------------------------------------------------------
  function renderInstance() {
    const sel = $('#inst-select'); sel.innerHTML = '';
    for (const i of S.data.instances) sel.append(h('option', { value: i.id, selected: i.id === S.instId }, i.name));
    const I = inst();
    $('#inst-name').value = I ? I.name : '';
    const box = $('#inst-themes'); box.innerHTML = '';
    if (I) box.append(...[...toggleTags(S.data.themes, I.themes || [], (v) => { I.themes = v; save(); reroll(); renderAll(); }).childNodes]);
    renderChecks();
  }
  function renderChecks() {
    const I = inst(), el = $('#checks'); el.innerHTML = '';
    if (I) for (const [k, t] of checks(I)) el.append(h('li', { class: k }, t));
  }
  $('#inst-select').addEventListener('change', (e) => { S.instId = e.target.value; S.sel = null; reroll(); fitView(); renderAll(); });
  $('#inst-name').addEventListener('change', (e) => { const I = inst(); if (I) { I.name = e.target.value.trim() || I.name; save(); renderAll(); } });

  // ---- toolbar ------------------------------------------------------------------------
  function hint(t) { $('#hint').textContent = t || ''; }
  const HINTS = {
    select: 'Drag to move · drag corner to resize · drag empty space to pan · pinch or wheel to zoom',
    room: 'Drag to draw a room', door: 'Tap a wall to add a door', spawn: 'Tap a room to add a spawn', chest: 'Tap a room to add a chest',
  };
  function setTool(t) {
    S.tool = t;
    document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
    hint(HINTS[t]); draw();
  }
  document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
  document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
    S.tab = b.dataset.tab;
    document.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('on', x === b));
    document.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== S.tab; });
  }));
  $('#preview').addEventListener('change', (e) => { S.preview = e.target.checked; if (S.preview) reroll(); draw(); });
  $('#depth').addEventListener('change', (e) => { S.showDepth = e.target.checked; draw(); });
  $('#lib-search').addEventListener('input', renderLibrary);
  $('#lib-filter').addEventListener('change', renderLibrary);

  const ACTIONS = {
    'new-inst': () => { const i = { id: uid('i-'), name: `Instance ${S.data.instances.length + 1}`, themes: [], rooms: [] }; S.data.instances.push(i); S.instId = i.id; S.sel = null; },
    'dup-inst': () => { const I = inst(); if (!I) return; const i = clone(I); i.id = uid('i-'); i.name = I.name + ' copy'; S.data.instances.push(i); S.instId = i.id; S.sel = null; },
    'del-inst': () => {
      const I = inst(); if (!I || !confirm(`Delete ${I.name}?`)) return;
      S.data.instances = S.data.instances.filter((x) => x !== I);
      if (!S.data.instances.length) S.data.instances.push({ id: uid('i-'), name: 'Instance 1', themes: [], rooms: [] });
      S.instId = S.data.instances[0].id; S.sel = null;
    },
    'new-furniture': () => { const f = { id: uid('f-'), name: 'New furniture', labels: [], themes: [], w: 2, h: 2, image: '' }; S.data.furniture.push(f); S.sel = { kind: 'furniture', id: f.id }; },
    reroll: () => { reroll(); S.preview = true; $('#preview').checked = true; },
    fit: () => {},
    export: () => {
      const blob = new Blob([JSON.stringify(Object.assign({ exported: new Date().toISOString() }, S.data), null, 2)], { type: 'application/json' });
      const a = h('a', { href: URL.createObjectURL(blob), download: 'grelth-instances.json' });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      return false;
    },
  };
  document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => {
    if (ACTIONS[b.dataset.act]() === false) return;
    save(); if (b.dataset.act !== 'reroll') fitView(); renderAll();
  }));

  // Import merges by id. Room Creator exports (grelth-rooms) come in as blueprints.
  $('#import').addEventListener('change', (e) => {
    const fl = e.target.files[0]; if (!fl) return;
    const fr = new FileReader();
    fr.onload = () => {
      try {
        let d = JSON.parse(fr.result);
        if (d.format === 'grelth-rooms') d = fromRoomCreator(d);
        if (d.format !== FORMAT) throw new Error('Not a Grelth instances file');
        const merge = (cur, inc) => { const m = new Map(cur.map((x) => [x.id, x])); for (const x of inc || []) m.set(x.id, x); return [...m.values()]; };
        for (const k of ['furniture', 'blueprints', 'instances']) S.data[k] = merge(S.data[k], d[k]);
        for (const k of ['labels', 'themes']) S.data[k] = [...new Set([...S.data[k], ...(d[k] || [])])];
        if ((d.instances || [])[0]) S.instId = d.instances[0].id;
        S.sel = null; save(); reroll(); fitView(); renderAll();
        hint(`Imported ${(d.instances || []).length} instances, ${(d.blueprints || []).length} blueprints, ${(d.furniture || []).length} furniture`);
      } catch (err) { hint('Import failed: ' + err.message); }
      e.target.value = '';
    };
    fr.readAsText(fl);
  });

  function renderAll() { renderInstance(); renderTags(); renderInspector(); renderLibrary(); renderBlueprints(); draw(); }

  window.addEventListener('resize', () => { resize(); draw(); });
  window.InstanceEditor = Object.assign(S, { analyze, checks, otherRoom }); // debugging and tests
  resize(); reroll(); fitView(); setTool('select'); renderAll();
})();
