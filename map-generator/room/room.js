// Room Creator: rectangular rooms with furniture spawn points and door slots, plus a furniture
// library. Saved in localStorage; Export/Import JSON moves data into the game repo.
(function () {
  'use strict';
  const KEY = 'grelth.mapgen.v1';
  const FORMAT = 'grelth-rooms';
  const VERSION = 1;
  const SIDES = ['n', 'e', 's', 'w'];
  const SIDE_NAME = { n: 'North', e: 'East', s: 'South', w: 'West' };
  const WALL = 1;          // ft, drawn outside the room interior
  const SPAWN_R = 0.8;     // ft, spawn marker radius
  const IMG_MAX = 128;     // px, uploaded images are scaled to fit

  const $ = (s) => document.querySelector(s);
  const uid = (p) => p + Math.random().toString(36).slice(2, 8);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null) el.append(c.nodeType ? c : String(c));
    return el;
  };

  // ---- data ---------------------------------------------------------------
  function defaults() {
    const f = (id, name, labels, w, d) => ({ id, name, labels, w, h: d, image: '' });
    return {
      format: FORMAT, version: VERSION,
      labels: ['bed', 'chair', 'table', 'storage'],
      furniture: [
        f('f-bed', 'Bed', ['bed'], 4, 7),
        f('f-cot', 'Cot', ['bed'], 3, 6),
        f('f-chair', 'Chair', ['chair'], 2, 2),
        f('f-stool', 'Stool', ['chair'], 1.5, 1.5),
        f('f-bench', 'Bench', ['chair'], 5, 1.5),
        f('f-table', 'Table', ['table'], 5, 3),
        f('f-nightstand', 'Nightstand', ['table', 'storage'], 2, 2),
        f('f-desk', 'Desk', ['table', 'storage'], 4, 2),
        f('f-shelf', 'Shelf', ['storage'], 4, 1.5),
        f('f-wardrobe', 'Wardrobe', ['storage'], 4, 2),
        f('f-chest', 'Chest', ['storage'], 3, 2),
        f('f-crate', 'Crate', ['storage'], 2, 2),
      ],
      rooms: [{
        id: 'r-bedroom', name: 'Bedroom', w: 20, h: 16,
        spawns: [
          { id: 's-bed', x: 10, y: 6, rot: 0, labels: ['bed'], items: [] },
          { id: 's-n1', x: 4, y: 1.5, rot: 0, labels: ['storage'], items: [] },
          { id: 's-n2', x: 16, y: 1.5, rot: 0, labels: ['storage'], items: [] },
          { id: 's-e1', x: 18.5, y: 8, rot: 90, labels: ['storage', 'table'], items: [] },
          { id: 's-w1', x: 2, y: 9, rot: 270, labels: ['table'], items: [] },
          { id: 's-w2', x: 4.5, y: 9, rot: 270, labels: ['chair'], items: [] },
        ],
        doors: [{ id: 'd-s', side: 's', offset: 10, width: 4 }],
      }],
    };
  }

  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY));
      if (d && d.format === FORMAT && Array.isArray(d.rooms)) return d;
    } catch {}
    return defaults();
  }

  const S = {
    data: load(),
    roomId: '',
    sel: null,              // { kind: 'spawn' | 'door' | 'furniture', id }
    tool: 'select',
    preview: false,
    picks: {},              // spawnId -> furnitureId (preview)
    snap: true,
    drag: null,
    view: { scale: 20, ox: 0, oy: 0 },
  };
  S.roomId = (S.data.rooms[0] || {}).id || '';
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S.data)); } catch (e) { hint('Save failed: ' + e.message); } };
  const room = () => S.data.rooms.find((r) => r.id === S.roomId);
  const furn = (id) => S.data.furniture.find((f) => f.id === id);
  const selected = () => {
    if (!S.sel) return null;
    const r = room();
    if (S.sel.kind === 'spawn') return r && r.spawns.find((s) => s.id === S.sel.id);
    if (S.sel.kind === 'door') return r && r.doors.find((d) => d.id === S.sel.id);
    return furn(S.sel.id);
  };

  // ---- images ---------------------------------------------------------------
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

  // ---- preview --------------------------------------------------------------
  const allowedFor = (sp) => S.data.furniture.filter((f) => sp.items.includes(f.id) || f.labels.some((l) => sp.labels.includes(l)));
  function reroll() {
    S.picks = {};
    const r = room(); if (!r) return;
    for (const sp of r.spawns) {
      const list = allowedFor(sp);
      if (list.length) S.picks[sp.id] = list[Math.floor(Math.random() * list.length)].id;
    }
  }

  // ---- canvas ---------------------------------------------------------------
  const canvas = $('#canvas'), ctx = canvas.getContext('2d');
  function fit() {
    const r = room(), rect = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr);
    if (!r) return;
    const pad = 40, W = rect.width - pad * 2, H = rect.height - pad * 2;
    const sc = Math.max(4, Math.min(W / (r.w + 2 * WALL), H / (r.h + 2 * WALL)));
    S.view = { scale: sc, ox: (rect.width - r.w * sc) / 2, oy: (rect.height - r.h * sc) / 2, dpr };
  }
  const toWorld = (px, py) => ({ x: (px - S.view.ox) / S.view.scale, y: (py - S.view.oy) / S.view.scale });
  function doorRect(r, d) {
    const half = d.width / 2;
    if (d.side === 'n') return { x: d.offset - half, y: -WALL, w: d.width, h: WALL };
    if (d.side === 's') return { x: d.offset - half, y: r.h, w: d.width, h: WALL };
    if (d.side === 'w') return { x: -WALL, y: d.offset - half, w: WALL, h: d.width };
    return { x: r.w, y: d.offset - half, w: WALL, h: d.width };
  }
  const wallLen = (r, side) => (side === 'n' || side === 's' ? r.w : r.h);

  function draw() {
    const r = room(), { scale: sc, ox, oy, dpr = 1 } = S.view;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#14110d'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!r) return;
    ctx.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * ox, dpr * oy);
    const px = 1 / sc;
    // walls + floor
    ctx.fillStyle = '#3a3226'; ctx.fillRect(-WALL, -WALL, r.w + 2 * WALL, r.h + 2 * WALL);
    ctx.fillStyle = '#26211a'; ctx.fillRect(0, 0, r.w, r.h);
    // grid: 1 ft faint, 5 ft stronger
    for (let i = 0; i <= Math.max(r.w, r.h); i++) {
      ctx.strokeStyle = i % 5 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.12)';
      ctx.lineWidth = px;
      if (i <= r.w) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, r.h); ctx.stroke(); }
      if (i <= r.h) { ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(r.w, i); ctx.stroke(); }
    }
    // doors
    for (const d of r.doors) {
      const g = doorRect(r, d), on = S.sel && S.sel.kind === 'door' && S.sel.id === d.id;
      ctx.fillStyle = '#7a5230'; ctx.fillRect(g.x, g.y, g.w, g.h);
      ctx.strokeStyle = on ? '#d8a24a' : '#4a311c'; ctx.lineWidth = (on ? 3 : 1.5) * px;
      ctx.strokeRect(g.x, g.y, g.w, g.h);
    }
    // preview furniture
    if (S.preview) {
      for (const sp of r.spawns) {
        const f = furn(S.picks[sp.id]); if (!f) continue;
        ctx.save(); ctx.translate(sp.x, sp.y); ctx.rotate((sp.rot || 0) * Math.PI / 180);
        const im = imgFor(f);
        ctx.globalAlpha = 0.95;
        if (im) ctx.drawImage(im, -f.w / 2, -f.h / 2, f.w, f.h);
        else { ctx.fillStyle = '#5a4a32'; ctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h); }
        ctx.globalAlpha = 1; ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = px;
        ctx.strokeRect(-f.w / 2, -f.h / 2, f.w, f.h);
        ctx.restore();
      }
    }
    // spawns
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const sp of r.spawns) {
      const on = S.sel && S.sel.kind === 'spawn' && S.sel.id === sp.id;
      const empty = !allowedFor(sp).length;
      ctx.globalAlpha = S.preview && !on ? 0.45 : 1;
      ctx.beginPath(); ctx.arc(sp.x, sp.y, SPAWN_R, 0, Math.PI * 2);
      ctx.fillStyle = empty ? 'rgba(224,80,80,0.35)' : 'rgba(111,183,255,0.3)'; ctx.fill();
      ctx.strokeStyle = on ? '#d8a24a' : empty ? '#e05050' : '#6fb7ff'; ctx.lineWidth = (on ? 3 : 1.5) * px; ctx.stroke();
      // facing tick
      const a = ((sp.rot || 0) - 90) * Math.PI / 180;
      ctx.beginPath(); ctx.moveTo(sp.x + Math.cos(a) * SPAWN_R, sp.y + Math.sin(a) * SPAWN_R);
      ctx.lineTo(sp.x + Math.cos(a) * (SPAWN_R + 0.6), sp.y + Math.sin(a) * (SPAWN_R + 0.6)); ctx.stroke();
      ctx.fillStyle = '#ece3d4'; ctx.font = `600 ${12 * px}px system-ui, sans-serif`;
      const tag = [...sp.labels.map((l) => l[0].toUpperCase()), ...(sp.items.length ? ['+' + sp.items.length] : [])].join('');
      ctx.fillText(tag || '?', sp.x, sp.y);
      ctx.globalAlpha = 1;
    }
    // size label
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#9c8f7c'; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    ctx.fillText(`${r.name} · ${r.w} × ${r.h} ft`, ox - WALL * sc, oy - WALL * sc - 6);
  }

  // ---- hit tests + pointer --------------------------------------------------
  function hitSpawn(r, p) {
    let best = null, bd = SPAWN_R + 0.6;
    for (const sp of r.spawns) { const d = Math.hypot(sp.x - p.x, sp.y - p.y); if (d < bd) { bd = d; best = sp; } }
    return best;
  }
  function hitDoor(r, p) {
    const m = 0.8;
    return r.doors.find((d) => { const g = doorRect(r, d); return p.x >= g.x - m && p.x <= g.x + g.w + m && p.y >= g.y - m && p.y <= g.y + g.h + m; });
  }
  function nearestWall(r, p) {
    const dist = { n: Math.abs(p.y), s: Math.abs(p.y - r.h), w: Math.abs(p.x), e: Math.abs(p.x - r.w) };
    const side = SIDES.reduce((a, b) => (dist[b] < dist[a] ? b : a));
    return { side, offset: side === 'n' || side === 's' ? p.x : p.y };
  }
  const snapV = (v) => (S.snap ? Math.round(v * 2) / 2 : Math.round(v * 100) / 100);
  function clampDoor(r, d) {
    const L = wallLen(r, d.side);
    d.width = clamp(d.width, 1, L);
    d.offset = clamp(d.offset, d.width / 2, L - d.width / 2);
  }

  canvas.addEventListener('pointerdown', (e) => {
    const r = room(); if (!r) return;
    const rect = canvas.getBoundingClientRect(), p = toWorld(e.clientX - rect.left, e.clientY - rect.top);
    if (S.tool === 'spawn') {
      if (p.x < 0 || p.y < 0 || p.x > r.w || p.y > r.h) return;
      const sp = { id: uid('s-'), x: snapV(p.x), y: snapV(p.y), rot: 0, labels: [], items: [] };
      r.spawns.push(sp); S.sel = { kind: 'spawn', id: sp.id };
      save(); renderAll(); return;
    }
    if (S.tool === 'door') {
      const w = nearestWall(r, p), d = { id: uid('d-'), side: w.side, offset: snapV(w.offset), width: 4 };
      clampDoor(r, d); r.doors.push(d); S.sel = { kind: 'door', id: d.id };
      save(); renderAll(); return;
    }
    const sp = hitSpawn(r, p), dr = sp ? null : hitDoor(r, p);
    if (sp) S.sel = { kind: 'spawn', id: sp.id };
    else if (dr) S.sel = { kind: 'door', id: dr.id };
    else S.sel = null;
    if (sp || dr) { S.drag = { kind: sp ? 'spawn' : 'door', id: (sp || dr).id }; canvas.setPointerCapture(e.pointerId); }
    renderAll();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!S.drag) return;
    const r = room(), rect = canvas.getBoundingClientRect(), p = toWorld(e.clientX - rect.left, e.clientY - rect.top);
    if (S.drag.kind === 'spawn') {
      const sp = r.spawns.find((s) => s.id === S.drag.id);
      sp.x = clamp(snapV(p.x), 0, r.w); sp.y = clamp(snapV(p.y), 0, r.h);
    } else {
      const d = r.doors.find((x) => x.id === S.drag.id), w = nearestWall(r, p);
      d.side = w.side; d.offset = snapV(w.offset); clampDoor(r, d);
    }
    draw(); renderInspector();
  });
  const endDrag = () => { if (S.drag) { S.drag = null; save(); } };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  document.addEventListener('keydown', (e) => {
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && S.sel && S.sel.kind !== 'furniture') { e.preventDefault(); removeSelected(); }
    if (e.key === 'Escape') { S.sel = null; setTool('select'); }
  });

  function removeSelected() {
    const r = room(); if (!S.sel) return;
    if (S.sel.kind === 'spawn') r.spawns = r.spawns.filter((s) => s.id !== S.sel.id);
    else if (S.sel.kind === 'door') r.doors = r.doors.filter((d) => d.id !== S.sel.id);
    else {
      if (!confirm('Delete this furniture?')) return;
      const id = S.sel.id;
      S.data.furniture = S.data.furniture.filter((f) => f.id !== id);
      for (const rr of S.data.rooms) for (const sp of rr.spawns) sp.items = sp.items.filter((x) => x !== id);
    }
    S.sel = null; save(); renderAll();
  }

  // ---- inspector --------------------------------------------------------------
  const num = (label, value, onchange, attrs = {}) => h('label', { class: 'row' }, label,
    h('input', Object.assign({ type: 'number', value, step: 0.5, onchange: (e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) onchange(v); } }, attrs)));
  const tagToggle = (label, on, onclick) => h('span', { class: 'tag' + (on ? ' on' : ''), onclick }, label);

  function renderInspector() {
    const el = $('#inspector'); el.innerHTML = '';
    const it = selected(), r = room();
    if (!it) { el.append(h('p', { class: 'muted' }, 'Select a spawn, door or furniture')); return; }
    const commit = () => { save(); draw(); renderInspector(); renderLibrary(); };
    if (S.sel.kind === 'spawn') {
      const sp = it;
      el.append(
        h('div', { class: 'muted' }, 'Spawn'),
        h('div', { class: 'row2' }, num('X', sp.x, (v) => { sp.x = clamp(v, 0, r.w); commit(); }), num('Y', sp.y, (v) => { sp.y = clamp(v, 0, r.h); commit(); })),
        h('label', { class: 'row' }, 'Facing', h('select', { onchange: (e) => { sp.rot = +e.target.value; commit(); } },
          [0, 90, 180, 270].map((a) => h('option', { value: a, selected: sp.rot === a }, `${a}° ${['N', 'E', 'S', 'W'][a / 90]}`)))),
        h('div', { class: 'muted' }, 'Allowed labels'),
        h('div', { class: 'tags' }, S.data.labels.map((l) => tagToggle(l, sp.labels.includes(l), () => {
          sp.labels = sp.labels.includes(l) ? sp.labels.filter((x) => x !== l) : [...sp.labels, l]; commit();
        }))),
        h('div', { class: 'muted' }, 'Allowed items' + (sp.items.length ? '' : ' (add from the list below)')),
        h('ul', { class: 'allowed-items' }, sp.items.map((id) => { const f = furn(id); return f && h('li', {}, f.name, h('button', { class: 'btn small', onclick: () => { sp.items = sp.items.filter((x) => x !== id); commit(); } }, 'Remove')); })),
        h('p', { class: 'muted' }, `${allowedFor(sp).length} furniture can spawn here`),
        h('div', { class: 'ins-actions' }, h('button', { class: 'btn danger', onclick: removeSelected }, 'Delete spawn')),
      );
    } else if (S.sel.kind === 'door') {
      const d = it;
      el.append(
        h('div', { class: 'muted' }, 'Door'),
        h('label', { class: 'row' }, 'Wall', h('select', { onchange: (e) => { d.side = e.target.value; clampDoor(r, d); commit(); } },
          SIDES.map((s) => h('option', { value: s, selected: d.side === s }, SIDE_NAME[s])))),
        h('div', { class: 'row2' },
          num('Center (ft)', d.offset, (v) => { d.offset = v; clampDoor(r, d); commit(); }),
          num('Width (ft)', d.width, (v) => { d.width = v; clampDoor(r, d); commit(); }, { min: 1 })),
        h('div', { class: 'ins-actions' }, h('button', { class: 'btn danger', onclick: removeSelected }, 'Delete door')),
      );
    } else {
      const f = it;
      const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: (e) => {
        const fl = e.target.files[0]; if (!fl) return;
        readImage(fl, (url) => { f.image = url; commit(); });
      } });
      const newLabel = h('input', { type: 'text', placeholder: 'New label', onkeydown: (e) => {
        if (e.key !== 'Enter') return;
        const l = addLabel(e.target.value); if (!l) return;
        if (!f.labels.includes(l)) f.labels.push(l);
        save(); renderAll();
      } });
      el.append(
        h('div', { class: 'muted' }, 'Furniture'),
        h('label', { class: 'row' }, 'Name', h('input', { type: 'text', value: f.name, onchange: (e) => { f.name = e.target.value.trim() || f.name; commit(); } })),
        h('div', { class: 'row2' },
          num('Width (ft)', f.w, (v) => { f.w = Math.max(0.5, v); commit(); }, { min: 0.5 }),
          num('Depth (ft)', f.h, (v) => { f.h = Math.max(0.5, v); commit(); }, { min: 0.5 })),
        h('div', { class: 'muted' }, 'Labels'),
        h('div', { class: 'tags' }, S.data.labels.map((l) => tagToggle(l, f.labels.includes(l), () => {
          f.labels = f.labels.includes(l) ? f.labels.filter((x) => x !== l) : [...f.labels, l]; commit();
        })), newLabel),
        h('div', { class: 'img-slot' }, h('img', { src: imgSrc(f), alt: f.name }),
          h('div', {},
            h('button', { class: 'btn small', onclick: () => file.click() }, f.image ? 'Replace image' : 'Upload image'), ' ',
            f.image ? h('button', { class: 'btn small', onclick: () => { f.image = ''; commit(); } }, 'Use placeholder') : null, file)),
        h('div', { class: 'ins-actions' }, h('button', { class: 'btn danger', onclick: removeSelected }, 'Delete furniture')),
      );
    }
  }

  // ---- labels -------------------------------------------------------------------
  // One shared list: the filter, spawn and furniture inspectors all read it.
  function addLabel(text) {
    const l = String(text || '').trim().toLowerCase();
    if (!l) return '';
    if (!S.data.labels.includes(l)) S.data.labels.push(l);
    return l;
  }
  function removeLabel(l) {
    const used = S.data.furniture.filter((f) => f.labels.includes(l)).length
      + S.data.rooms.reduce((n, r) => n + r.spawns.filter((sp) => sp.labels.includes(l)).length, 0);
    if (used && !confirm(`Remove "${l}" from ${used} furniture/spawns?`)) return;
    S.data.labels = S.data.labels.filter((x) => x !== l);
    for (const f of S.data.furniture) f.labels = f.labels.filter((x) => x !== l);
    for (const r of S.data.rooms) for (const sp of r.spawns) sp.labels = sp.labels.filter((x) => x !== l);
    if ($('#lib-filter').value === l) $('#lib-filter').value = '';
    save(); reroll(); renderAll();
  }
  const useCount = (l) => S.data.furniture.filter((f) => f.labels.includes(l)).length;
  function renderLabels() {
    const el = $('#labels'); el.innerHTML = '';
    if (!S.data.labels.length) el.append(h('span', { class: 'muted' }, 'None'));
    for (const l of S.data.labels) {
      el.append(h('span', { class: 'tag', title: `${useCount(l)} furniture` }, l,
        h('span', { class: 'n' }, useCount(l)),
        h('span', { class: 'x', role: 'button', 'aria-label': 'Remove ' + l, onclick: () => removeLabel(l) }, '×')));
    }
  }
  $('#label-new').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (addLabel(e.target.value)) { e.target.value = ''; save(); renderAll(); }
  });

  // ---- library ----------------------------------------------------------------
  function renderFilter() {
    const sel = $('#lib-filter'), cur = sel.value;
    sel.innerHTML = '';
    sel.append(h('option', { value: '' }, 'All'), ...S.data.labels.map((l) => h('option', { value: l, selected: l === cur }, l[0].toUpperCase() + l.slice(1))));
  }
  function renderLibrary() {
    const q = $('#lib-search').value.trim().toLowerCase(), lab = $('#lib-filter').value;
    const list = $('#lib-list'); list.innerHTML = '';
    const sp = S.sel && S.sel.kind === 'spawn' ? selected() : null;
    const rows = S.data.furniture.filter((f) => (!lab || f.labels.includes(lab)) && (!q || f.name.toLowerCase().includes(q) || f.labels.some((l) => l.includes(q))));
    if (!rows.length) list.append(h('li', { class: 'muted' }, 'None'));
    for (const f of rows) {
      const isSel = S.sel && S.sel.kind === 'furniture' && S.sel.id === f.id;
      const allowed = sp && sp.items.includes(f.id);
      list.append(h('li', { class: isSel ? 'sel' : '', onclick: () => { S.sel = { kind: 'furniture', id: f.id }; renderAll(); } },
        h('img', { src: imgSrc(f), alt: '' }),
        h('span', { class: 'name' }, f.name, h('br'), h('span', { class: 'labels' }, `${f.labels.join(', ') || '–'} · ${f.w}×${f.h} ft`)),
        sp ? h('button', { class: 'btn small allow', onclick: (e) => {
          e.stopPropagation();
          sp.items = allowed ? sp.items.filter((x) => x !== f.id) : [...sp.items, f.id];
          save(); renderAll();
        } }, allowed ? 'Allowed' : 'Allow') : null));
    }
  }

  // ---- rooms ------------------------------------------------------------------
  function renderRooms() {
    const sel = $('#room-select'); sel.innerHTML = '';
    for (const r of S.data.rooms) sel.append(h('option', { value: r.id, selected: r.id === S.roomId }, r.name));
    const r = room();
    $('#room-name').value = r ? r.name : '';
    $('#room-w').value = r ? r.w : '';
    $('#room-h').value = r ? r.h : '';
  }
  $('#room-select').addEventListener('change', (e) => { S.roomId = e.target.value; S.sel = null; reroll(); fit(); renderAll(); });
  $('#room-name').addEventListener('change', (e) => { const r = room(); if (r) { r.name = e.target.value.trim() || r.name; save(); renderAll(); } });
  const resize = (key) => (e) => {
    const r = room(); const v = parseFloat(e.target.value); if (!r || !Number.isFinite(v)) return;
    r[key] = clamp(Math.round(v), 4, 200);
    for (const sp of r.spawns) { sp.x = clamp(sp.x, 0, r.w); sp.y = clamp(sp.y, 0, r.h); }
    for (const d of r.doors) clampDoor(r, d);
    save(); fit(); renderAll();
  };
  $('#room-w').addEventListener('change', resize('w'));
  $('#room-h').addEventListener('change', resize('h'));

  // ---- toolbar ----------------------------------------------------------------
  function setTool(t) {
    S.tool = t;
    document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
    hint({ select: 'Tap a spawn or door to select, drag to move. Delete removes it.', spawn: 'Tap inside the room to add a spawn.', door: 'Tap near a wall to add a door.' }[t]);
    renderAll();
  }
  function hint(t) { $('#hint').textContent = t || ''; }
  document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
  $('#preview').addEventListener('change', (e) => { S.preview = e.target.checked; if (S.preview) reroll(); draw(); });
  $('#snap').addEventListener('change', (e) => { S.snap = e.target.checked; });
  $('#lib-search').addEventListener('input', renderLibrary);
  $('#lib-filter').addEventListener('change', renderLibrary);

  const ACTIONS = {
    'new-room': () => {
      const r = { id: uid('r-'), name: `Room ${S.data.rooms.length + 1}`, w: 20, h: 16, spawns: [], doors: [] };
      S.data.rooms.push(r); S.roomId = r.id; S.sel = null;
    },
    'dup-room': () => {
      const src = room(); if (!src) return;
      const r = JSON.parse(JSON.stringify(src));
      r.id = uid('r-'); r.name = src.name + ' copy';
      r.spawns.forEach((s) => { s.id = uid('s-'); }); r.doors.forEach((d) => { d.id = uid('d-'); });
      S.data.rooms.push(r); S.roomId = r.id; S.sel = null;
    },
    'del-room': () => {
      const r = room(); if (!r || !confirm(`Delete ${r.name}?`)) return;
      S.data.rooms = S.data.rooms.filter((x) => x.id !== r.id);
      if (!S.data.rooms.length) S.data.rooms.push({ id: uid('r-'), name: 'Room 1', w: 20, h: 16, spawns: [], doors: [] });
      S.roomId = S.data.rooms[0].id; S.sel = null;
    },
    'new-furniture': () => {
      const f = { id: uid('f-'), name: 'New furniture', labels: [], w: 2, h: 2, image: '' };
      S.data.furniture.push(f); S.sel = { kind: 'furniture', id: f.id };
    },
    reroll: () => { reroll(); if (!S.preview) { S.preview = true; $('#preview').checked = true; } },
    export: () => {
      const blob = new Blob([JSON.stringify(Object.assign({ exported: new Date().toISOString() }, S.data), null, 2)], { type: 'application/json' });
      const a = h('a', { href: URL.createObjectURL(blob), download: 'grelth-rooms.json' });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      return false;
    },
  };
  document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => {
    if (ACTIONS[b.dataset.act]() === false) return;
    save(); reroll(); fit(); renderAll();
  }));

  // Import merges by id: same id replaces, new ids are added.
  $('#import').addEventListener('change', (e) => {
    const fl = e.target.files[0]; if (!fl) return;
    const fr = new FileReader();
    fr.onload = () => {
      try {
        const d = JSON.parse(fr.result);
        if (d.format !== FORMAT || !Array.isArray(d.rooms) || !Array.isArray(d.furniture)) throw new Error('Not a Grelth rooms file');
        const merge = (cur, inc) => { const m = new Map(cur.map((x) => [x.id, x])); for (const x of inc) m.set(x.id, x); return [...m.values()]; };
        S.data.furniture = merge(S.data.furniture, d.furniture);
        S.data.rooms = merge(S.data.rooms, d.rooms);
        S.data.labels = [...new Set([...S.data.labels, ...(d.labels || []), ...d.furniture.flatMap((f) => f.labels || [])])];
        S.roomId = (d.rooms[0] || room() || {}).id; S.sel = null;
        save(); reroll(); fit(); renderFilter(); renderAll();
        hint(`Imported ${d.rooms.length} rooms, ${d.furniture.length} furniture`);
      } catch (err) { hint('Import failed: ' + err.message); }
      e.target.value = '';
    };
    fr.readAsText(fl);
  });

  function renderAll() { renderRooms(); renderLabels(); renderFilter(); renderInspector(); renderLibrary(); draw(); }

  window.addEventListener('resize', () => { fit(); draw(); });
  window.RoomCreator = S; // for debugging and tests
  renderFilter();
  reroll(); fit(); setTool('select');
})();
