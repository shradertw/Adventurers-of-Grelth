// Small canvas chart: line or grouped bar, one y-axis from 0, hover/tap tooltip.
// spec: { x: [labels], series: [{ key, label, color, values: [number|null] }],
//         fmt(v) -> string, yMax (optional fixed max) }
(function (G) {
  const INK = '#ece3d4', MUTED = '#9c8f7c', GRID = 'rgba(255,255,255,0.07)', SURFACE = '#201b15';
  const FONT = '11px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

  // Round tick step for ~4 gridlines.
  function niceStep(max) {
    const raw = (max > 0 ? max : 1) / 4;
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= raw) return m * p;
    return 10 * p;
  }

  class Chart {
    constructor(host) {
      this.host = host;
      host.classList.add('chart');
      this.canvas = document.createElement('canvas');
      this.tip = document.createElement('div');
      this.tip.className = 'chart-tip';
      this.tip.hidden = true;
      host.append(this.canvas, this.tip);
      this.hover = -1;
      this.bind();
    }

    render(spec, type) {
      this.spec = spec;
      this.type = type;
      this.hover = -1;
      this.tip.hidden = true;
      this.draw();
    }

    layout() {
      const w = Math.max(200, this.host.clientWidth), h = 220;
      const dpr = window.devicePixelRatio || 1;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';
      const visible = this.spec.series;
      const direct = this.type === 'line' && visible.length > 1 && visible.length <= 4;
      const left = 42, right = direct ? 74 : 10, top = 10, bottom = 26;
      return { w, h, dpr, left, right, top, bottom, pw: w - left - right, ph: h - top - bottom, direct };
    }

    draw() {
      if (!this.spec) return;
      const s = this.spec, ctx = this.canvas.getContext('2d');
      const L = (this.L = this.layout());
      ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
      ctx.clearRect(0, 0, L.w, L.h);
      ctx.font = FONT;

      const all = s.series.flatMap((x) => x.values).filter((v) => v != null);
      const dataMax = all.length ? Math.max(...all) : 1;
      const step = s.yMax ? s.yMax / 4 : niceStep(dataMax);
      const yMax = s.yMax || Math.max(step, Math.ceil(dataMax / step) * step);
      this.yMax = yMax;
      const X = (i) => L.left + (s.x.length <= 1 ? L.pw / 2 : this.type === 'bar' ? (i + 0.5) * (L.pw / s.x.length) : (i / (s.x.length - 1)) * L.pw);
      const Y = (v) => L.top + L.ph - (v / yMax) * L.ph;
      this.X = X; this.Y = Y;

      // Grid + y labels (recessive)
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      for (let v = 0; v <= yMax + 1e-9; v += step) {
        const y = Y(v);
        ctx.strokeStyle = GRID; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(L.left, Math.round(y) + 0.5); ctx.lineTo(L.left + L.pw, Math.round(y) + 0.5); ctx.stroke();
        ctx.fillStyle = MUTED; ctx.fillText(s.fmt(v, true), L.left - 6, y);
      }
      // x labels (thinned)
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      const maxLabels = Math.max(2, Math.floor(L.pw / 46));
      const every = Math.max(1, Math.ceil(s.x.length / maxLabels));
      s.x.forEach((lab, i) => {
        if (i % every && i !== s.x.length - 1) return;
        ctx.fillStyle = MUTED;
        ctx.fillText(lab, X(i), L.top + L.ph + 7);
      });

      if (!s.series.length || !all.length) {
        ctx.fillStyle = MUTED; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('No data', L.left + L.pw / 2, L.top + L.ph / 2);
        return;
      }

      if (this.type === 'bar') this.drawBars(ctx, s, L, X, Y);
      else this.drawLines(ctx, s, L, X, Y);
    }

    // Grouped bars: per x, the series with a value share the group; 2px gaps; 4px rounded data end.
    drawBars(ctx, s, L, X, Y) {
      const band = L.pw / s.x.length;
      this.bars = [];
      s.x.forEach((_, i) => {
        const present = s.series.filter((se) => se.values[i] != null);
        if (!present.length) return;
        const groupW = Math.min(band * 0.8, present.length * 28 + (present.length - 1) * 2);
        const gap = present.length > 1 ? 2 : 0;
        const bw = Math.max(1, (groupW - gap * (present.length - 1)) / present.length);
        let x0 = X(i) - groupW / 2;
        for (const se of present) {
          const v = se.values[i], y = Y(v), base = Y(0), h = base - y;
          const r = Math.min(4, bw / 2, h);
          ctx.globalAlpha = this.hover === -1 || this.hover === i ? 1 : 0.45;
          ctx.fillStyle = se.color;
          ctx.beginPath();
          ctx.moveTo(x0, base);
          ctx.lineTo(x0, y + r);
          ctx.quadraticCurveTo(x0, y, x0 + r, y);
          ctx.lineTo(x0 + bw - r, y);
          ctx.quadraticCurveTo(x0 + bw, y, x0 + bw, y + r);
          ctx.lineTo(x0 + bw, base);
          ctx.closePath();
          ctx.fill();
          x0 += bw + gap;
        }
      });
      ctx.globalAlpha = 1;
    }

    // 2px lines, gaps at nulls, end marker; direct labels for 2-4 series.
    drawLines(ctx, s, L, X, Y) {
      const ends = [];
      for (const se of s.series) {
        ctx.strokeStyle = se.color; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        ctx.beginPath();
        let pen = false, last = -1;
        se.values.forEach((v, i) => {
          if (v == null) { pen = false; return; }
          if (pen) ctx.lineTo(X(i), Y(v)); else { ctx.moveTo(X(i), Y(v)); pen = true; }
          last = i;
        });
        ctx.stroke();
        // single points need a visible mark
        se.values.forEach((v, i) => {
          const lone = v != null && se.values[i - 1] == null && se.values[i + 1] == null;
          if (lone) this.marker(ctx, X(i), Y(v), se.color, 3);
        });
        if (last >= 0) ends.push({ se, x: X(last), y: Y(se.values[last]) });
      }
      // hover crosshair + markers
      if (this.hover >= 0) {
        const x = X(this.hover);
        ctx.strokeStyle = 'rgba(236,227,212,0.35)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, L.top); ctx.lineTo(Math.round(x) + 0.5, L.top + L.ph); ctx.stroke();
        for (const se of s.series) { const v = se.values[this.hover]; if (v != null) this.marker(ctx, x, Y(v), se.color, 4); }
      }
      if (L.direct) {
        ends.sort((a, b) => a.y - b.y);
        for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        for (const e of ends) {
          const lx = L.left + L.pw + 6;
          ctx.strokeStyle = e.se.color; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(lx, e.y); ctx.lineTo(lx + 8, e.y); ctx.stroke();
          ctx.fillStyle = INK;
          ctx.fillText(this.clip(ctx, e.se.label, L.right - 18), lx + 12, e.y);
        }
      }
    }

    marker(ctx, x, y, color, r) {
      ctx.fillStyle = color; ctx.strokeStyle = SURFACE; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    clip(ctx, text, max) {
      if (ctx.measureText(text).width <= max) return text;
      while (text.length > 1 && ctx.measureText(text + '…').width > max) text = text.slice(0, -1);
      return text + '…';
    }

    // ---- hover / tap ---------------------------------------------------------
    bind() {
      const pick = (e) => {
        if (!this.spec || !this.L) return;
        const r = this.canvas.getBoundingClientRect();
        const x = e.clientX - r.left, L = this.L, n = this.spec.x.length;
        if (x < L.left - 10 || x > L.left + L.pw + 10) { this.setHover(-1); return; }
        let i;
        if (this.type === 'bar' || n <= 1) i = Math.floor(((x - L.left) / L.pw) * n);
        else i = Math.round(((x - L.left) / L.pw) * (n - 1));
        this.setHover(Math.max(0, Math.min(n - 1, i)), x, e.clientY - r.top);
      };
      this.canvas.addEventListener('pointermove', pick);
      this.canvas.addEventListener('pointerdown', pick);
      this.canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.setHover(-1); });
      document.addEventListener('pointerdown', (e) => { if (!this.host.contains(e.target)) this.setHover(-1); });
    }

    setHover(i, px, py) {
      if (!this.spec) return;
      if (i === this.hover && i !== -1) { this.placeTip(px, py); return; }
      this.hover = i;
      this.draw();
      if (i < 0) { this.tip.hidden = true; return; }
      const s = this.spec;
      const rows = s.series.filter((se) => se.values[i] != null)
        .map((se) => `<div class="tip-row"><span class="tip-key" style="background:${se.color}"></span><span>${G.esc(se.label)}</span><b>${s.fmt(se.values[i])}</b></div>`);
      if (!rows.length) { this.tip.hidden = true; return; }
      this.tip.innerHTML = `<div class="tip-title">${G.esc(s.x[i])}</div>${rows.join('')}`;
      this.tip.hidden = false;
      this.placeTip(px, py);
    }

    placeTip(px, py) {
      if (this.tip.hidden || px === undefined) return;
      const w = this.tip.offsetWidth, hw = this.host.clientWidth;
      let x = px + 12;
      if (x + w > hw) x = px - w - 12;
      this.tip.style.left = Math.max(0, x) + 'px';
      this.tip.style.top = Math.max(0, py - 10) + 'px';
    }
  }

  G.Chart = Chart;
})(window.G = window.G || {});
