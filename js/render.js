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

    resize() {
      const parent = this.canvas.parentElement;
      const cs = getComputedStyle(parent);
      const w = parent.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const h = parent.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const size = Math.max(50, Math.floor(Math.min(w, h)));
      this.dpr = window.devicePixelRatio || 1;
      this.cssSize = size;
      this.canvas.style.width = size + 'px';
      this.canvas.style.height = size + 'px';
      this.canvas.width = Math.round(size * this.dpr);
      this.canvas.height = Math.round(size * this.dpr);
      this.scale = size / this.game.config.room.size;
    }

    // Screen (client) coords -> world units.
    toWorld(clientX, clientY) {
      const r = this.canvas.getBoundingClientRect();
      return { x: (clientX - r.left) / this.scale, y: (clientY - r.top) / this.scale };
    }

    sprite(path) {
      if (!path) return null;
      let img = this.sprites[path];
      if (!img) { img = new Image(); img.src = path; this.sprites[path] = img; }
      return img.complete && img.naturalWidth ? img : null;
    }

    draw() {
      const { ctx, game } = this;
      const cfg = game.config, k = this.scale;
      ctx.setTransform(this.dpr * k, 0, 0, this.dpr * k, 0, 0); // draw in world units

      // Floor + walls
      const S = cfg.room.size, w = cfg.room.wallThickness;
      ctx.fillStyle = '#3a3226';
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = '#26211a';
      ctx.fillRect(w, w, S - 2 * w, S - 2 * w);
      ctx.strokeStyle = 'rgba(255,255,255,0.04)';
      ctx.lineWidth = 0.2;
      for (let i = w; i < S - w; i += 8) {
        ctx.beginPath(); ctx.moveTo(i, w); ctx.lineTo(i, S - w); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(w, i); ctx.lineTo(S - w, i); ctx.stroke();
      }

      // Spawn points: one per unit
      const edit = this.edit || {};
      for (const u of game.units) this.spawnMarker(u, edit.on, edit.selected === u.memberUid);

      // Dead units first, then living on top
      const units = [...game.units].sort((a, b) => a.alive - b.alive);
      for (const u of units) this.unit(u);
      for (const u of units) if (u.alive) this.hpBar(u);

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
      const color = u.team === 'hero' ? '#4fa3ff' : '#e05555';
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

      ctx.globalAlpha = u.alive ? 1 : 0.3;
      const img = this.sprite(u.sprite);
      if (img) {
        ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
      } else {
        ctx.fillStyle = u.hitFlash > 0 ? '#ffffff' : u.color;
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        if (u.shape === 'square') ctx.rect(x - r, y - r, r * 2, r * 2);
        else ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      if (!u.alive) {
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(x - r * 0.6, y - r * 0.6); ctx.lineTo(x + r * 0.6, y + r * 0.6);
        ctx.moveTo(x + r * 0.6, y - r * 0.6); ctx.lineTo(x - r * 0.6, y + r * 0.6);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    hpBar(u) {
      const ctx = this.ctx;
      const w = u.radius * 2.4, h = 1, x = u.x - w / 2, y = u.y - u.radius - 2.2;
      const pct = Math.max(0, u.hp / u.maxHp);
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(x - 0.2, y - 0.2, w + 0.4, h + 0.4);
      ctx.fillStyle = pct > 0.5 ? '#5bd15b' : pct > 0.25 ? '#e0c040' : '#e05050';
      ctx.fillRect(x, y, w * pct, h);
    }
  }

  G.Renderer = Renderer;
})(window.G = window.G || {});
