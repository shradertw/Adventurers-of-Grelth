// Camera: centers on the room when it fits on screen at the current zoom,
// otherwise glides to the center of the standing friendly units (all of them if none
// are standing). Zoom with the mouse wheel or a two-finger pinch.
(function (G) {
  class Camera {
    constructor(app) {
      // Internal refs are non-enumerable so the Debug tab shows only camera values.
      const hide = (k, v) => Object.defineProperty(this, k, { value: v, writable: true, enumerable: false });
      hide('app', app);
      hide('pointers', new Map());
      hide('pinchStart', null);
      hide('zoomBtn', null);
      const cfg = app.game.config;
      this.x = cfg.room.size / 2;
      this.y = cfg.room.size / 2;
      this.zoom = app.settings.zoom || 1;
      this.mode = 'room';     // room | party
      this.pinching = false;
      this.bind(app.renderer.canvas);
      this.zoomBtn = document.getElementById('zoom-reset');
      this.zoomBtn.addEventListener('click', () => this.setZoom(1));
      this.syncButton();
    }

    get cfg() { return this.app.game.config.camera; }

    // Where the camera wants to be.
    target() {
      const { game, renderer } = this.app;
      const room = game.config.room.size;
      const scale = renderer.scaleFor(this.zoom);
      const fits = room * scale <= renderer.cssW + 0.5 && room * scale <= renderer.cssH + 0.5;
      if (fits) { this.mode = 'room'; return { x: room / 2, y: room / 2 }; }
      this.mode = 'party';
      const friendlyUnits = game.units.filter((u) => u.team === 'friendly');
      const standing = friendlyUnits.filter((u) => u.alive);
      const set = standing.length ? standing : friendlyUnits;
      if (!set.length) return { x: room / 2, y: room / 2 };
      return {
        x: set.reduce((s, u) => s + u.x, 0) / set.length,
        y: set.reduce((s, u) => s + u.y, 0) / set.length,
      };
    }

    update(dt, snap = false) {
      const t = this.target();
      const k = snap ? 1 : 1 - Math.exp(-this.cfg.glide * dt);
      this.x += (t.x - this.x) * k;
      this.y += (t.y - this.y) * k;
    }

    setZoom(z) {
      const c = this.cfg;
      this.zoom = +Math.min(c.maxZoom, Math.max(c.minZoom, z)).toFixed(3);
      this.app.settings.zoom = this.zoom;
      this.app.save();
      this.syncButton();
    }

    syncButton() {
      if (!this.zoomBtn) return;
      this.zoomBtn.hidden = Math.abs(this.zoom - 1) < 0.01;
      this.zoomBtn.textContent = '1×';
      this.zoomBtn.title = `Zoom ${this.zoom.toFixed(2)}×`;
    }

    bind(canvas) {
      canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        this.setZoom(this.zoom * Math.exp(-e.deltaY * this.cfg.wheelStep));
      }, { passive: false });

      // Pinch: two pointers on the canvas.
      canvas.addEventListener('pointerdown', (e) => {
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.pointers.size === 2) {
          this.pinching = true;
          this.pinchStart = { d: this.spread(), zoom: this.zoom };
        }
      });
      canvas.addEventListener('pointermove', (e) => {
        if (!this.pointers.has(e.pointerId)) return;
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.pinching && this.pointers.size === 2) {
          const d = this.spread();
          if (this.pinchStart.d > 0) this.setZoom(this.pinchStart.zoom * (d / this.pinchStart.d));
        }
      });
      const end = (e) => {
        this.pointers.delete(e.pointerId);
        if (this.pointers.size < 2) this.pinching = false;
      };
      canvas.addEventListener('pointerup', end);
      canvas.addEventListener('pointercancel', end);
      canvas.addEventListener('pointerleave', end);
    }

    spread() {
      const [a, b] = [...this.pointers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    }
  }

  G.Camera = Camera;
})(window.G = window.G || {});
