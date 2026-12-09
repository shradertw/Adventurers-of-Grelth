// Canvas renderer. Draws a unit's sprite image if `sprite` is set and loaded,
// otherwise falls back to its shape + color.
(function (G) {
  class Renderer {
    constructor(canvas, game) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.game = game;
      this.sprites = {};   // path -> Image
      this.scale = 1;      // px per world unit (CSS px)
      this.dpr = 1;
      this.cssSize = 0;
      this.resize();
    }

    // Canvas fills the stage; the camera decides what part of the world shows.
    resize() {
      const parent = this.canvas.parentElement;
      const cs = getComputedStyle(parent);
      const w = Math.max(50, Math.floor(parent.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)));
      const h = Math.max(50, Math.floor(parent.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)));
      this.dpr = window.devicePixelRatio || 1;
      this.cssW = w;
      this.cssH = h;
      this.cssSize = Math.min(w, h);
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';
      this.canvas.width = Math.round(w * this.dpr);
      this.canvas.height = Math.round(h * this.dpr);
      this.baseScale = this.cssSize / this.game.config.camera.fitUnits;
      this.scale = this.scaleFor(this.camera ? this.camera.zoom : 1);
    }

    // px per world unit at a zoom level.
    scaleFor(zoom) { return this.baseScale * zoom; }

    cam() { return this.camera || { x: this.game.config.room.size / 2, y: this.game.config.room.size / 2, zoom: 1 }; }

    // Screen (client) coords -> world units.
    toWorld(clientX, clientY) {
      const r = this.canvas.getBoundingClientRect(), c = this.cam(), k = this.scaleFor(c.zoom);
      return { x: (clientX - r.left - this.cssW / 2) / k + c.x, y: (clientY - r.top - this.cssH / 2) / k + c.y };
    }

    // World units -> screen (client) coords.
    toScreen(x, y) {
      const r = this.canvas.getBoundingClientRect(), c = this.cam(), k = this.scaleFor(c.zoom);
      return { x: r.left + this.cssW / 2 + (x - c.x) * k, y: r.top + this.cssH / 2 + (y - c.y) * k };
    }

    sprite(path) {
      if (!path) return null;
      let img = this.sprites[path];
      if (!img) { img = new Image(); img.src = path; this.sprites[path] = img; }
      return img.complete && img.naturalWidth ? img : null;
    }

    // Chest: wooden box with a band; open = dark interior with the lid flipped up.
    chest(c) {
      const ctx = this.ctx, x = c.x - c.w / 2, y = c.y - c.h / 2;
      ctx.fillStyle = '#7a4f24';
      ctx.fillRect(x, y, c.w, c.h);
      ctx.strokeStyle = '#3d2710';
      ctx.lineWidth = 0.3;
      ctx.strokeRect(x, y, c.w, c.h);
      if (c.open) {
        ctx.fillStyle = '#1a120a';
        ctx.fillRect(x + 0.5, y + 0.5, c.w - 1, c.h - 1);
        ctx.fillStyle = '#8f6130';
        ctx.fillRect(x, y - c.h * 0.45, c.w, c.h * 0.45);
        ctx.strokeRect(x, y - c.h * 0.45, c.w, c.h * 0.45);
      } else {
        ctx.fillStyle = '#c9a227';
        ctx.fillRect(x, c.y - 0.3, c.w, 0.6);
        ctx.fillRect(c.x - 0.5, c.y - 0.6, 1, 1.2);
      }
    }

    // Dropped item: shadow on the floor, glyph raised by its arc height. Silver = melee, brown = ranged.
    floorItem(f) {
      const ctx = this.ctx, R = this.game.config.rarity;
      const color = (R.tiers[f.tier == null ? 1 : f.tier] || R.tiers[1]).color;
      // Trail while in the air; glow once resting on the floor.
      if (f.trail && f.trail.length > 1) {
        ctx.lineCap = 'round';
        for (let i = 1; i < f.trail.length; i++) {
          const a = f.trail[i - 1], b = f.trail[i], k = i / f.trail.length;
          ctx.globalAlpha = 0.8 * k;
          ctx.strokeStyle = color;
          ctx.lineWidth = 0.4 + 0.9 * k;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.lineCap = 'butt';
      }
      if (f.landed && !f.grabBy) {
        const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, R.glow);
        g.addColorStop(0, color + 'cc');
        g.addColorStop(0.45, color + '66');
        g.addColorStop(1, color + '00');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(f.x, f.y, R.glow, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.ellipse(f.x, f.y + 0.3, 1.3, 0.55, 0, 0, Math.PI * 2); ctx.fill();
      const gy = f.y - f.z, a = f.landed && !f.grabBy ? f.spin % Math.PI : f.spin;
      const dx = Math.cos(a) * 1.4, dy = Math.sin(a) * 1.4;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.moveTo(f.x - dx, gy - dy); ctx.lineTo(f.x + dx, gy + dy); ctx.stroke();
      ctx.strokeStyle = f.ranged ? '#b07a42' : '#cfd4dc';
      ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(f.x - dx, gy - dy); ctx.lineTo(f.x + dx, gy + dy); ctx.stroke();
      ctx.lineCap = 'butt';
    }

    draw() {
      const { ctx, game } = this;
      const cfg = game.config, c = this.cam(), k = (this.scale = this.scaleFor(c.zoom));
      // Outside the room
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#14110d';
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      // World units, centered on the camera
      ctx.setTransform(this.dpr * k, 0, 0, this.dpr * k, this.dpr * (this.cssW / 2 - c.x * k), this.dpr * (this.cssH / 2 - c.y * k));

      // Floor + walls, per room
      const w = cfg.room.wallThickness;
      const rects = game.rects && game.rects.length ? game.rects.filter(Boolean) : [{ x: 0, y: 0, w: cfg.room.size, h: cfg.room.size }];
      for (const r of rects) { ctx.fillStyle = '#3a3226'; ctx.fillRect(r.x, r.y, r.w, r.h); }
      for (const r of rects) {
        ctx.fillStyle = '#26211a';
        ctx.fillRect(r.x + w, r.y + w, r.w - 2 * w, r.h - 2 * w);
        ctx.strokeStyle = 'rgba(255,255,255,0.04)';
        ctx.lineWidth = 0.2;
        for (let i = w; i < r.w - w; i += 8) { ctx.beginPath(); ctx.moveTo(r.x + i, r.y + w); ctx.lineTo(r.x + i, r.y + r.h - w); ctx.stroke(); }
        for (let i = w; i < r.h - w; i += 8) { ctx.beginPath(); ctx.moveTo(r.x + w, r.y + i); ctx.lineTo(r.x + r.w - w, r.y + i); ctx.stroke(); }
      }
      // Room numbers (Settings → View room numbers), top-center of each room's floor.
      if (!this.settings || this.settings.showRoomNumbers !== false) {
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.font = 'bold 5px system-ui, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        (game.rects || []).forEach((r, i) => { if (r) ctx.fillText(String(i + 1), r.x + r.w / 2, r.y + w + 1.5); });
      }
      // Doors: open = floor through the wall; closed = a wooden door in the gap.
      for (const d of game.doors || []) {
        const g = d.gap;
        ctx.fillStyle = '#26211a';
        ctx.fillRect(g.x, g.y, g.w, g.h);
        if (!d.open) {
          ctx.fillStyle = '#7a5230';
          ctx.fillRect(g.x, g.y, g.w, g.h);
          ctx.strokeStyle = '#4a311c'; ctx.lineWidth = 0.4;
          ctx.strokeRect(g.x + 0.2, g.y + 0.2, g.w - 0.4, g.h - 0.4);
        }
      }

      // Spawn points: one per unit
      const edit = this.edit || {};
      for (const u of game.units) this.spawnMarker(u, edit.on, edit.selected === u.memberUid);

      for (const c of game.chests || []) this.chest(c);
      for (const f of game.floor || []) if (f.landed && !f.grabBy) this.floorItem(f);

      // Dead units first, then living on top
      const units = [...game.units].sort((a, b) => a.alive - b.alive);
      const sel = this.inspect && this.inspect.unit();
      const all = !this.settings || this.settings.showRanges !== false;
      for (const u of units) if (u.alive && (all || u === sel)) this.ranges(u);
      // Inspected unit: highlight ring
      if (sel) {
        ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 0.35; ctx.setLineDash([1.2, 0.8]);
        ctx.beginPath(); ctx.arc(sel.x, sel.y, sel.radius + 1.2, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
      for (const u of units) this.unit(u);
      for (const u of units) if (u.alive) this.hpBar(u);

      // Attack visuals
      for (const a of game.attackFx) this.attackFx(a);
      for (const p of game.projectiles || []) this.projectile(p);
      for (const f of game.floor || []) if ((!f.landed && f.t >= 0) || f.grabBy) this.floorItem(f);

      // AoE impact rings
      for (const i of game.impacts) {
        const t = 1 - i.life / i.maxLife;
        ctx.globalAlpha = 1 - t;
        ctx.strokeStyle = i.color;
        ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.arc(i.x, i.y, i.r * (0.4 + 0.6 * t), 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = i.color;
        ctx.globalAlpha = (1 - t) * 0.25;
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Floating text
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 3.2px system-ui, sans-serif';
      for (const f of game.fx) {
        ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
        ctx.fillStyle = '#000';
        ctx.fillText(f.text, f.x + 0.25, f.y + 0.25);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
      }
      ctx.globalAlpha = 1;
    }

    spawnMarker(u, editing, selected) {
      const ctx = this.ctx;
      const color = u.team === 'friendly' ? '#4fa3ff' : '#e05555';
      const r = u.radius + 1.5;
      ctx.strokeStyle = selected ? '#d8a24a' : color;
      ctx.globalAlpha = editing ? 0.9 : 0.35;
      ctx.lineWidth = selected ? 0.8 : 0.5;
      ctx.setLineDash([1.2, 1]);
      ctx.beginPath(); ctx.arc(u.spawnX, u.spawnY, r, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      if (editing) {
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.15;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    unit(u) {
      const ctx = this.ctx;
      const fx = this.game.config.fx;
      const t = u.lunge > 0 ? Math.sin((u.lunge / fx.lungeTime) * Math.PI) * fx.lungeDistance : 0;
      const x = u.x + u.lungeDx * t, y = u.y + u.lungeDy * t, r = u.radius;
      const disabled = u.alive && (u.down > 0 || u.stunned > 0);
      const out = !u.alive;

      // Disabled (down/stunned) living units are squished vertically; dead or
      // knocked-out units return to full shape. Shapes never rotate; only the facing arrow does.
      ctx.save();
      ctx.translate(x, y);
      if (disabled) { ctx.translate(0, r * 0.35); ctx.scale(1, 0.65); }
      ctx.globalAlpha = out ? 0.3 : 1;
      const img = this.sprite(u.sprite);
      if (img) {
        ctx.drawImage(img, -r, -r, r * 2, r * 2);
      } else {
        ctx.fillStyle = u.hitFlash > 0 ? '#ffffff' : u.color;
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        if (u.shape === 'square') ctx.rect(-r, -r, r * 2, r * 2);
        else ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
      if (out) {
        if (u.team === 'enemy') {
          ctx.globalAlpha = 0.3;
          ctx.strokeStyle = '#000';
          ctx.lineWidth = 0.6;
          ctx.beginPath();
          ctx.moveTo(x - r * 0.6, y - r * 0.6); ctx.lineTo(x + r * 0.6, y + r * 0.6);
          ctx.moveTo(x + r * 0.6, y - r * 0.6); ctx.lineTo(x - r * 0.6, y + r * 0.6);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        return;
      }

      // Facing arrow (the only part that rotates; gray while disarmed)
      {
        // Follows the squished outline when disabled.
        const f = u.facing, cy = disabled ? y + r * 0.35 : y, ky = disabled ? 0.65 : 1;
        // Distance from center to the shape's edge in direction a.
        const edge = (a) => (u.shape === 'square' ? r / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) : r);
        const pt = (a, d) => [x + Math.cos(a) * d, cy + Math.sin(a) * d * ky];
        const e = edge(f);
        ctx.fillStyle = u.disarmed > 0 ? '#888' : '#f4ead8';
        ctx.beginPath();
        ctx.moveTo(...pt(f, e + 1.4));
        ctx.lineTo(...pt(f + 0.3, e - 0.3));
        ctx.lineTo(...pt(f - 0.3, e - 0.3));
        ctx.closePath();
        ctx.fill();
      }
      // Raised shield: thick arc on the facing side.
      if (u.shieldUp > 0) {
        ctx.strokeStyle = '#c99a5b'; ctx.lineWidth = 1.1; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(x, y, r + 1.2, u.facing - 0.9, u.facing + 0.9); ctx.stroke();
        ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 0.25;
        ctx.beginPath(); ctx.arc(x, y, r + 1.75, u.facing - 0.9, u.facing + 0.9); ctx.stroke();
        ctx.lineCap = 'butt';
      }
      // Parrying: short bright arc on the facing side.
      if (u.parrying > 0) {
        ctx.strokeStyle = '#e8d27a'; ctx.lineWidth = 0.7; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(x, y, r + 1.1, u.facing - 0.5, u.facing + 0.5); ctx.stroke();
        ctx.lineCap = 'butt';
      }
      // Slowed: down chevrons under the unit, one per Slow stack (max 3 shown).
      const nCh = Math.min(3, (u.slowStacks || []).length);
      if (nCh) {
        const by = y + r + 1.2, w = 0.9, gap = 2.1;
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (let i = 0; i < nCh; i++) {
          const cx = x + (i - (nCh - 1) / 2) * gap;
          for (const [col, lw] of [['rgba(0,0,0,0.7)', 0.75], ['#f0e6d2', 0.4]]) {
            ctx.strokeStyle = col; ctx.lineWidth = lw;
            ctx.beginPath(); ctx.moveTo(cx - w, by - 0.5); ctx.lineTo(cx, by + 0.4); ctx.lineTo(cx + w, by - 0.5); ctx.stroke();
          }
        }
        ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
      }
      // Bleeding: red droplet overlapping the unit's upper-right corner.
      if (u.bleed && u.bleed.stacks > 0) {
        // Upper-right of the unit's shape, following the squish when disabled.
        const ky = disabled ? 0.65 : 1, oy = disabled ? r * 0.35 : 0;
        const dx = x + r * 0.7, dy = y + oy - r * 0.7 * ky;
        ctx.fillStyle = '#d42a2a'; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = 0.25;
        ctx.beginPath();
        ctx.moveTo(dx, dy - 1.3);
        ctx.bezierCurveTo(dx + 0.35, dy - 0.6, dx + 0.85, dy - 0.15, dx + 0.85, dy + 0.35);
        ctx.arc(dx, dy + 0.35, 0.85, 0, Math.PI);
        ctx.bezierCurveTo(dx - 0.85, dy - 0.15, dx - 0.35, dy - 0.6, dx, dy - 1.3);
        ctx.fill(); ctx.stroke();
      }
      // Stunned: dots circling just above the squished unit, under the bars
      if (u.stunned > 0) {
        const now = this.game.state.time * 6;
        ctx.fillStyle = '#ffe066';
        for (let i = 0; i < 3; i++) {
          const a = now + (i * Math.PI * 2) / 3;
          ctx.beginPath(); ctx.arc(x + Math.cos(a) * r * 0.8, y - r * 0.3 - 1 + Math.sin(a) * 0.6, 0.45, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    // Reach circles (radius + range, so a foe whose edge touches the line is in range):
    // thin line = current melee max; band = ranged min..max.
    ranges(u) {
      const ctx = this.ctx, col = u.team === 'friendly' ? '79,163,255' : '224,85,85';
      const atks = u.disarmed ? u.fistAttacks : u.attacks;
      const melee = Math.max(0, ...(atks || []).filter((a) => a.kind === 'weapon').map((a) => a.max));
      const r = u.radius;
      ctx.lineWidth = 0.25;
      ctx.strokeStyle = `rgba(${col},0.55)`;
      ctx.beginPath(); ctx.arc(u.x, u.y, r + melee, 0, Math.PI * 2); ctx.stroke();
      const ra = !u.disarmed && (u.attacks || []).find((a) => a.kind === 'ranged');
      if (ra) {
        ctx.fillStyle = `rgba(${col},0.07)`;
        ctx.beginPath();
        ctx.arc(u.x, u.y, r + ra.max, 0, Math.PI * 2);
        ctx.arc(u.x, u.y, r + ra.min, 0, Math.PI * 2, true);
        ctx.fill('evenodd');
        ctx.strokeStyle = `rgba(${col},0.3)`;
        ctx.beginPath(); ctx.arc(u.x, u.y, r + ra.min, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(u.x, u.y, r + ra.max, 0, Math.PI * 2); ctx.stroke();
      }
    }

    hpBar(u) {
      const ctx = this.ctx;
      const w = u.radius * 2.4, h = 1, x = u.x - w / 2, y = u.y - u.radius - 3.1;
      const pct = Math.max(0, u.hp / u.maxHp);
      const st = u.maxStance ? Math.max(0, u.stance / u.maxStance) : 1;
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(x - 0.2, y - 0.2, w + 0.4, h + 1.4);
      ctx.fillStyle = pct > 0.5 ? '#5bd15b' : pct > 0.25 ? '#e0c040' : '#e05050';
      ctx.fillRect(x, y, w * pct, h);
      // Stamina under health, then stance.
      const sp = u.maxStamina ? Math.max(0, u.stamina / u.maxStamina) : 1;
      ctx.fillStyle = '#4fb6e0';
      ctx.fillRect(x, y + h + 0.1, w * sp, 0.4);
      ctx.fillStyle = u.down > 0 ? '#e05050' : '#d8a24a';
      ctx.fillRect(x, y + h + 0.6, w * st, 0.4);
    }

    // Slash: sweeping arc. Thrust: arrow darting forward. Strike: stars at impact.
    // Shove: chevrons. Kick: small burst at the target.
    attackFx(a) {
      const ctx = this.ctx;
      const t = 1 - a.life / a.maxLife;
      const dx = Math.cos(a.angle), dy = Math.sin(a.angle);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t) * (a.hit ? 1 : 0.55);
      ctx.strokeStyle = '#f4ead8';
      ctx.fillStyle = '#f4ead8';
      ctx.lineCap = 'round';
      if (a.type === 'slash') {
        const start = a.angle - 1.0, sweep = 2.0;
        const head = start + sweep * Math.min(1, t * 1.6);
        ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.arc(a.x, a.y, a.reach, Math.max(start, head - 0.9), head); ctx.stroke();
      } else if (a.type === 'thrust' || a.type === 'bite') {
        const len = Math.hypot(a.tx - a.x, a.ty - a.y);
        const p = Math.min(1, t * 1.8) * len;
        const px = a.x + dx * p, py = a.y + dy * p;
        ctx.lineWidth = 0.5;
        ctx.beginPath(); ctx.moveTo(px - dx * 3, py - dy * 3); ctx.lineTo(px, py); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(px + dx * 1.2, py + dy * 1.2);
        ctx.lineTo(px - dy * 0.8, py + dx * 0.8);
        ctx.lineTo(px + dy * 0.8, py - dx * 0.8);
        ctx.closePath(); ctx.fill();
      } else if (a.type === 'strike') {
        if (a.hit) {
          ctx.fillStyle = '#ffe066';
          for (let i = 0; i < 5; i++) {
            const ang = (i * Math.PI * 2) / 5 + t * 2;
            this.star(a.tx + Math.cos(ang) * (1 + t * 3), a.ty + Math.sin(ang) * (1 + t * 3), 0.7 * (1 - t * 0.5));
          }
        } else {
          ctx.lineWidth = 0.5;
          ctx.beginPath(); ctx.arc(a.x, a.y, a.reach, a.angle - 0.4, a.angle + 0.4); ctx.stroke();
        }
      } else if (a.type === 'shove') {
        ctx.lineWidth = 0.5;
        for (let i = 0; i < 2; i++) {
          const p = (a.reach - 1) * Math.min(1, t * 1.5) + i * 1.2;
          const px = a.x + dx * p, py = a.y + dy * p;
          ctx.beginPath();
          ctx.moveTo(px - dx * 0.8 - dy, py - dy * 0.8 + dx);
          ctx.lineTo(px, py);
          ctx.lineTo(px - dx * 0.8 + dy, py - dy * 0.8 - dx);
          ctx.stroke();
        }
      } else if (a.type === 'kick' && a.hit) {
        ctx.lineWidth = 0.4;
        for (let i = 0; i < 6; i++) {
          const ang = (i * Math.PI) / 3;
          const r0 = 0.5 + t * 1.5, r1 = r0 + 1;
          ctx.beginPath();
          ctx.moveTo(a.tx + Math.cos(ang) * r0, a.ty + 2 + Math.sin(ang) * r0);
          ctx.lineTo(a.tx + Math.cos(ang) * r1, a.ty + 2 + Math.sin(ang) * r1);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Arrows/bolts/javelins: lines along the flight; bullets/pellets: dots; rocks/stones: circles.
    projectile(p) {
      const ctx = this.ctx, dx = Math.cos(p.angle), dy = Math.sin(p.angle);
      ctx.save();
      ctx.lineCap = 'round';
      const line = (len, w, color, head) => {
        ctx.strokeStyle = color; ctx.lineWidth = w;
        ctx.beginPath(); ctx.moveTo(p.x - dx * len, p.y - dy * len); ctx.lineTo(p.x, p.y); ctx.stroke();
        if (head) {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.moveTo(p.x + dx * head, p.y + dy * head);
          ctx.lineTo(p.x - dy * head * 0.6, p.y + dx * head * 0.6);
          ctx.lineTo(p.x + dy * head * 0.6, p.y - dx * head * 0.6);
          ctx.closePath(); ctx.fill();
        }
      };
      const dot = (r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill(); };
      switch (p.kind) {
        case 'arrow': line(2.6, 0.3, '#e8dcc0', 0.6); break;
        case 'bolt': line(1.8, 0.45, '#cfc3a8', 0.6); break;
        case 'javelin': line(4.5, 0.4, '#c9a46a', 0.7); break;
        case 'bullet': dot(0.4, '#f4ead8'); break;
        case 'pellet': dot(0.28, '#f4ead8'); break;
        case 'stone': dot(0.45, '#a89f90'); break;
        default: dot(0.7, '#8f8576'); // rock
      }
      ctx.restore();
    }

    star(x, y, r) {
      const ctx = this.ctx;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r;
        ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  G.Renderer = Renderer;
})(window.G = window.G || {});
