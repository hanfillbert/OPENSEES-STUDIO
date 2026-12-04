/* OpenSees Studio — canvas viewport (orthographic 3D / plan / elevation), picking, snapping */
(function (G) {
  const OS = G.OS = G.OS || {};
  const COL = { Column: '#ff6bd6', Beam: '#4fd2ff', Brace: '#b8ff5a', Slab: 'rgba(150,165,185,0.28)', SlabE: '#8a98ab', Wall: 'rgba(255,150,70,0.38)', WallE: '#ffa25a',
    node: '#e8eef7', sel: '#ffe14d', grid: 'rgba(120,150,190,0.45)', gridTxt: '#9fc3ff', link: '#ffd23f', support: '#3ddc84', spring: '#ffd23f', load: '#ff6b6b' };
  OS.COL = COL;
  // viewport palettes: light (default, drafting-sheet look) and dark
  const PAL = {
    light: { bg: '#fbfbf9', text: '#2a2f36', Column: '#b02a5b', Beam: '#1c5fa8', Brace: '#2b8a3e', Slab: 'rgba(140,150,140,0.22)', SlabE: '#7b847c', Wall: 'rgba(214,160,100,0.32)', WallE: '#a86a2c',
      node: '#2a2f36', sel: '#e8590c', grid: 'rgba(60,70,85,0.32)', gridTxt: '#33404f', link: '#9c7a00', support: '#1f7a3a', spring: '#9c7a00', load: '#c92a2a', dot: 'rgba(60,70,80,0.18)' },
    dark: { bg: '#0f1722', text: '#cfe1ff', Column: '#ff6bd6', Beam: '#4fd2ff', Brace: '#b8ff5a', Slab: 'rgba(150,165,185,0.28)', SlabE: '#8a98ab', Wall: 'rgba(255,150,70,0.38)', WallE: '#ffa25a',
      node: '#e8eef7', sel: '#ffe14d', grid: 'rgba(120,150,190,0.45)', gridTxt: '#9fc3ff', link: '#ffd23f', support: '#3ddc84', spring: '#ffd23f', load: '#ff6b6b', dot: 'rgba(140,160,190,0.12)' },
  };
  OS.setTheme = (t) => { Object.assign(COL, PAL[t] || PAL.light); OS.theme = t; document.documentElement.dataset.theme = t; try { localStorage.setItem('oss_theme', t); } catch (e) { /* ignore */ } if (OS.App && OS.App.viewer) OS.App.viewer.dirty = true; };
  OS.setTheme((() => { try { return localStorage.getItem('oss_theme') || 'light'; } catch (e) { return 'light'; } })());

  class Viewer {
    constructor(canvas, app) {
      this.cv = canvas; this.ctx = canvas.getContext('2d'); this.app = app;
      this.cam = { yaw: -0.62, pitch: -0.45, scale: 30, tx: 0, ty: 0, tz: 0, ox: 0, oy: 0 };
      this.view = { type: '3D', story: null, line: null }; // type: 3D|Plan|Elev ; line: {axis:'x'|'y', c, id}
      this.snapOpt = { grid: true, node: true, mid: true, quarter: false, gridline: false, ortho: false }; this.nav = null;
      this.prims = []; this.dirty = true; this.hover = null; this.snap = null; this.rubber = null; this.box = null;
      this.overlay = null; // post-processing drawing callback
      this.opts = { labels: false, extrude: false, showLoads: null, colorBy: 'kind', supports: true, grid: true, axes: true };
      this.bind(); this.resize();
      const loop = () => {
        if (this.dead) return; // auxiliary post-processing views are discarded when the layout changes
        requestAnimationFrame(loop);
        if (this.dirty || (this.overlay && this.overlay.animating)) { this.dirty = false; try { this.draw(); } catch (e) { console.error('draw error: ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')); } }
      };
      requestAnimationFrame(loop);
      new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    }
    resize() { const r = this.cv.parentElement.getBoundingClientRect(), d = G.devicePixelRatio || 1; this.W = r.width; this.H = r.height; this.cv.width = r.width * d; this.cv.height = r.height * d; this.ctx.setTransform(d, 0, 0, d, 0, 0); this.dirty = true; }
    // ---------- projection ----------
    proj(p) {
      const c = this.cam, dx = p[0] - c.tx, dy = p[1] - c.ty, dz = p[2] - c.tz;
      const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
      const x1 = dx * cy + dy * sy, y1 = -dx * sy + dy * cy;
      const sx = x1, syy = dz * cp - y1 * sp, depth = y1 * cp + dz * sp;
      return [this.W / 2 + c.ox + sx * c.scale, this.H / 2 + c.oy - syy * c.scale, depth];
    }
    unproj(X, Y, z) { // screen point → world point on the horizontal plane at elevation z
      const c = this.cam, cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch); if (Math.abs(sp) < 1e-6) return null;
      const x1 = (X - this.W / 2 - c.ox) / c.scale, syy = -(Y - this.H / 2 - c.oy) / c.scale, dz = z - c.tz, y1 = (dz * cp - syy) / sp;
      return [c.tx + x1 * cy - y1 * sy, c.ty + x1 * sy + y1 * cy, z];
    }
    bounds() {
      const M = this.app.M; let pts = M.nodes.map(n => [n.x, n.y, n.z]);
      M.grids.x.forEach(gx => M.grids.y.forEach(gy => M.stories.forEach(s => pts.push([gx.c, gy.c, s.elev]))));
      if (!pts.length) pts = [[0, 0, 0], [10, 10, 3]];
      const lo = [0, 1, 2].map(k => Math.min(...pts.map(p => p[k]))), hi = [0, 1, 2].map(k => Math.max(...pts.map(p => p[k])));
      return { lo, hi };
    }
    fit() {
      const { lo, hi } = this.bounds(), c = this.cam;
      c.tx = (lo[0] + hi[0]) / 2; c.ty = (lo[1] + hi[1]) / 2; c.tz = (lo[2] + hi[2]) / 2; c.ox = c.oy = 0;
      if (this.view.type === 'Plan') c.tz = this.view.story != null ? this.app.M.stories[this.view.story].elev : c.tz;
      c.scale = 1; let mx = 1e-9, my = 1e-9;
      for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) {
        const p = this.proj([x, y, z]); mx = Math.max(mx, Math.abs(p[0] - this.W / 2)); my = Math.max(my, Math.abs(p[1] - this.H / 2));
      }
      c.scale = 0.8 * Math.min(this.W / 2 / mx, this.H / 2 / my); this.dirty = true;
    }
    setView(type, extra) {
      const c = this.cam; this.view.type = type;
      if (type === 'Plan') { c.yaw = 0; c.pitch = -Math.PI / 2; this.view.story = extra != null ? extra : (this.view.story ?? this.app.M.stories.length - 1); }
      else if (type === 'Elev') { this.view.line = extra; if (extra.axis === 'y') { c.yaw = 0; c.pitch = 0; } else { c.yaw = Math.PI / 2; c.pitch = 0; } }
      else { if (Math.abs(c.pitch) > 1.5 || Math.abs(c.pitch) < 0.05) { c.yaw = -0.62; c.pitch = -0.45; } }
      this.fit(); this.app.onViewChange && this.app.onViewChange();
    }
    // is object inside current 2D view slice?
    inSlice(pts) {
      const v = this.view, M = this.app.M;
      if (v.type === 'Plan') { const z = M.stories[v.story]?.elev; return pts.every(p => Math.abs(p[2] - z) < 1e-3); }
      if (v.type === 'Elev') { const k = v.line.axis === 'y' ? 1 : 0; return pts.every(p => Math.abs(p[k] - v.line.c) < 1e-3); }
      return true;
    }
    planColumnsAt(pts) { // columns below the plan story show as dots in plan
      const v = this.view, M = this.app.M; if (v.type !== 'Plan') return false;
      const z = M.stories[v.story]?.elev; return pts.length === 2 && Math.abs(pts[0][0] - pts[1][0]) < 1e-6 && Math.abs(pts[0][1] - pts[1][1]) < 1e-6 && Math.abs(Math.max(pts[0][2], pts[1][2]) - z) < 1e-3;
    }
    // ---------- drawing ----------
    draw() {
      const ctx = this.ctx, M = this.app.M, W = this.W, H = this.H; if (!M) return;
      ctx.clearRect(0, 0, W, H); ctx.fillStyle = (this.overlay && this.overlay.bg) || COL.bg; ctx.fillRect(0, 0, W, H);
      if (!this.overlay) { ctx.fillStyle = COL.dot; const sp = 24; for (let x = sp / 2; x < W; x += sp) for (let y = sp / 2; y < H; y += sp) ctx.fillRect(x, y, 1.2, 1.2); }
      const P = {}; M.nodes.forEach(n => { P[n.id] = [n.x, n.y, n.z]; });
      const ov = this.overlay; const dispOf = ov && ov.nodeDisp ? ov.nodeDisp : null; // function(modelNodeId)->[dx,dy,dz]
      const XY = (id) => { const p = P[id]; if (!dispOf) return p; const d = dispOf(id); return d ? [p[0] + d[0], p[1] + d[1], p[2] + d[2]] : p; };
      this.prims = [];
      // grids
      if (this.opts.grid && !(ov && ov.noGrid)) this.drawGrid(ctx);
      if (ov && ov.replace) { ov.draw(ctx, this); if (this.opts.axes) this.drawTriad(ctx); return; }
      const sel = this.app.sel;
      const prims = [], HID = this.app.hidden && this.app.hidden.size ? this.app.hidden : null;   // View › visibility of objects
      M.areas.forEach(a => {
        if (HID && HID.has(a.id)) return;
        const pts = a.nodes.map(id => P[id]); if (pts.some(p => !p)) return;
        const vis = this.inSlice(pts);
        const spts = a.nodes.map(id => this.proj(XY(id)));
        const depth = spts.reduce((s, p) => s + p[2], 0) / spts.length;
        prims.push({ t: 'area', o: a, s: spts, depth: depth - (a.kind === 'Opening' ? 0.005 : 0), faded: !vis });
      });
      M.frames.forEach(f => {
        if (HID && HID.has(f.id)) return;
        const a = P[f.i], b = P[f.j]; if (!a || !b) return;
        const vis = this.inSlice([a, b]); const dot = this.planColumnsAt([a, b]);
        const s = [this.proj(XY(f.i)), this.proj(XY(f.j))];
        prims.push({ t: 'frame', o: f, s, depth: (s[0][2] + s[1][2]) / 2 - 0.01, faded: !vis && !dot, dot });
      });
      M.linkEls.forEach(l => { if (HID && HID.has(l.id)) return; const a = P[l.i], b = P[l.j]; if (!a || !b) return; const s = [this.proj(XY(l.i)), this.proj(XY(l.j))]; prims.push({ t: 'link', o: l, s, depth: (s[0][2] + s[1][2]) / 2 - 0.02, faded: !this.inSlice([a, b]) }); });
      prims.sort((p, q) => q.depth - p.depth);
      const isSel = (o) => sel.has(o.id);
      if (this.opts.extrude && !ov) { this.drawSolid(ctx, prims, P, XY, isSel); this.prims = prims; prims.length = prims.length; }
      for (const p of (this.opts.extrude && !ov ? [] : prims)) {
        ctx.globalAlpha = p.faded ? 0.13 : 1;
        if (p.t === 'area') {
          const sec = M.shellSections.find(s => s.name === p.o.sec); const wall = p.o.kind === 'Wall';
          ctx.beginPath(); p.s.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath();
          if (p.o.kind === 'Opening') { ctx.fillStyle = 'rgba(15,23,34,0.85)'; ctx.fill(); ctx.setLineDash([4, 3]); ctx.lineWidth = isSel(p.o) ? 2.5 : 1.2; ctx.strokeStyle = isSel(p.o) ? COL.sel : '#e8eef7'; ctx.stroke(); ctx.setLineDash([]); continue; }
          ctx.fillStyle = ov && ov.areaFill ? ov.areaFill(p.o) : (this.opts.colorBy === 'section' ? this.secColor(p.o.sec, 0.35) : (wall ? COL.Wall : COL.Slab));
          if (sec && sec.model === 'Membrane' && !wall) ctx.fillStyle = 'rgba(120,200,160,0.22)';
          ctx.fill(); ctx.lineWidth = isSel(p.o) ? 2.5 : 1; ctx.strokeStyle = isSel(p.o) ? COL.sel : (wall ? COL.WallE : COL.SlabE);
          if (isSel(p.o)) ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([]);
          if (isSel(p.o)) { ctx.fillStyle = 'rgba(255,225,77,0.18)'; ctx.fill(); }
        } else if (p.t === 'frame') {
          const f = p.o; const c = ov && ov.frameColor ? ov.frameColor(f) : (this.opts.colorBy === 'section' ? this.secColor(f.sec, 1) : (COL[f.kind] || COL.text));
          if (p.dot && this.view.type === 'Plan') {
            const q = p.s[1]; const sec = M.frameSections.find(s => s.name === f.sec);
            const bw = Math.max(5, (sec?.b || sec?.D || sec?.bf || 300) / 1000 * this.cam.scale), hh = Math.max(5, (sec?.h || sec?.D || sec?.d || 300) / 1000 * this.cam.scale);
            ctx.fillStyle = isSel(f) ? COL.sel : c; ctx.fillRect(q[0] - bw / 2, q[1] - hh / 2, bw, hh); continue;
          }
          ctx.beginPath(); ctx.moveTo(p.s[0][0], p.s[0][1]); ctx.lineTo(p.s[1][0], p.s[1][1]);
          ctx.strokeStyle = isSel(f) ? COL.sel : c; ctx.lineWidth = isSel(f) ? 3.5 : (f.kind === 'Column' ? 2.4 : 2);
          if (isSel(f)) ctx.setLineDash([7, 4]); ctx.stroke(); ctx.setLineDash([]);

          // releases
          if (!ov && f.rel && (f.rel.i.some(v => v) || f.rel.j.some(v => v))) {
            const d = [p.s[1][0] - p.s[0][0], p.s[1][1] - p.s[0][1]]; const L = Math.hypot(d[0], d[1]) || 1;
            ctx.fillStyle = COL.bg; ctx.strokeStyle = COL.support; ctx.lineWidth = 1.5;
            if (f.rel.i.some(v => v)) { ctx.beginPath(); ctx.arc(p.s[0][0] + d[0] / L * 9, p.s[0][1] + d[1] / L * 9, 3.5, 0, 7); ctx.fill(); ctx.stroke(); }
            if (f.rel.j.some(v => v)) { ctx.beginPath(); ctx.arc(p.s[1][0] - d[0] / L * 9, p.s[1][1] - d[1] / L * 9, 3.5, 0, 7); ctx.fill(); ctx.stroke(); }
          }
        } else if (p.t === 'link') {
          ctx.strokeStyle = isSel(p.o) ? COL.sel : COL.link; ctx.lineWidth = 2; this.zigzag(ctx, p.s[0], p.s[1]);
        }
      }
      ctx.globalAlpha = 1;
      this.prims = prims;
      // overlay (post) draws on top: diagrams etc.
      if (ov && ov.draw) ov.draw(ctx, this, P, XY);
      // nodes, supports, springs
      const showNodes = this.view.type !== '3D' || M.nodes.length < 4000;
      this.nodeScr = [];
      M.nodes.forEach(n => {
        if (HID && HID.has(n.id)) return;
        const p = XY(n.id), s = this.proj(p); const vis = this.inSlice([P[n.id]]);
        this.nodeScr.push([n, s, vis]);
        if (!vis && this.view.type !== '3D') return;
        if (n.restraint.some(v => v) && this.opts.supports) this.drawSupport(ctx, s, n.restraint);
        if (n.spring && this.opts.supports) { ctx.strokeStyle = COL.spring; ctx.lineWidth = 1.5; this.zigzag(ctx, [s[0], s[1] + 22], s, 4); }
        if (showNodes && (sel.has(n.id) || this.view.type !== '3D' || M.nodes.length < 600)) {
          ctx.fillStyle = sel.has(n.id) ? COL.sel : COL.node; ctx.globalAlpha = sel.has(n.id) ? 1 : 0.75;
          ctx.fillRect(s[0] - (sel.has(n.id) ? 3 : 1.5), s[1] - (sel.has(n.id) ? 3 : 1.5), sel.has(n.id) ? 6 : 3, sel.has(n.id) ? 6 : 3); ctx.globalAlpha = 1;
        }
      });
      if (this.opts.showLoads && !ov) this.drawLoads(ctx, P);
      if (this.opts.showDist && !ov) this.drawDist(ctx, P);
      (M.monitors || []).forEach(mo => { const p = P[mo.node]; if (!p) return; const s = this.proj(p); ctx.strokeStyle = '#ff9f1c'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(s[0], s[1] - 8); ctx.lineTo(s[0] + 8, s[1]); ctx.lineTo(s[0], s[1] + 8); ctx.lineTo(s[0] - 8, s[1]); ctx.closePath(); ctx.stroke(); ctx.fillStyle = '#ff9f1c'; ctx.font = '10px sans-serif'; ctx.textAlign = 'left'; ctx.fillText(mo.name, s[0] + 10, s[1] - 6); });
      if (this.opts.labels) this.drawLabels(ctx, P);
      if (this.opts.axes) this.drawTriad(ctx);
      // hover + snap + rubber band
      if (this.hover && !this.app.tool.startsWith('draw')) this.drawHover(ctx, this.hover, P);
      if (this.snap) { const s = this.proj(this.snap.p); ctx.strokeStyle = COL.sel; ctx.lineWidth = 1.5; ctx.strokeRect(s[0] - 6, s[1] - 6, 12, 12);
        ctx.font = '11px ' + (getComputedStyle(document.documentElement).getPropertyValue('--mono') || 'monospace'); ctx.fillStyle = COL.sel; ctx.textAlign = 'left';
        ctx.fillText(`${this.snap.kind}  (${this.snap.p.map(v_ => (+v_).toFixed(2)).join(', ')})`, s[0] + 10, s[1] - 8); }
      if (this.poly && this.poly.length) { ctx.strokeStyle = COL.sel; ctx.lineWidth = 1.5; ctx.beginPath(); this.poly.forEach((p, i) => { const q = this.proj(p); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); if (this.snap) { const q = this.proj(this.snap.p); ctx.lineTo(q[0], q[1]); } ctx.stroke(); const f = this.proj(this.poly[0]); ctx.strokeRect(f[0] - 5, f[1] - 5, 10, 10); }
      if (this.rubber && this.snap) { const a = this.proj(this.rubber), b = this.proj(this.snap.p); ctx.strokeStyle = COL.sel; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]); }
      if (this.box) { const b = this.box; ctx.strokeStyle = b.x1 > b.x0 ? '#8fc1ff' : '#7CFF8A'; ctx.setLineDash(b.x1 > b.x0 ? [] : [5, 4]); ctx.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); ctx.fillStyle = 'rgba(143,193,255,0.08)'; ctx.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); ctx.setLineDash([]); }
    }
    // shaded solid view: frames extruded with their real cross-section, shells with their thickness
    outline(sec) {
      const mm = 1e-3; if (!sec) return [[0.15, 0.15], [0.15, -0.15], [-0.15, -0.15], [-0.15, 0.15]];
      const circle = (r, n = 16) => Array.from({ length: n }, (_, k) => [r * Math.cos(2 * Math.PI * k / n), r * Math.sin(2 * Math.PI * k / n)]);
      if (sec.shape === 'PolyRC') { const g = OS.polyGeom(sec); if (g) return g.pts.map(([y, z]) => [y * mm, z * mm]); }
      if (sec.shape === 'RectRC' || sec.shape === 'Rect') { const h = sec.h * mm / 2, b = sec.b * mm / 2; return [[h, b], [h, -b], [-h, -b], [-h, b]]; }
      if (sec.shape === 'CircRC' || sec.shape === 'Circ' || sec.shape === 'Pipe') return circle(sec.D * mm / 2);
      if (sec.shape === 'Box') { const h = sec.d * mm / 2, b = sec.b * mm / 2; return [[h, b], [h, -b], [-h, -b], [-h, b]]; }
      if (sec.shape === 'ISteel') { const d = sec.d * mm / 2, bf = sec.bf * mm / 2, tf = sec.tf * mm, tw = sec.tw * mm / 2; return [[d, bf], [d, -bf], [d - tf, -bf], [d - tf, -tw], [-d + tf, -tw], [-d + tf, -bf], [-d, -bf], [-d, bf], [-d + tf, bf], [-d + tf, tw], [d - tf, tw], [d - tf, bf]]; }
      const g = Math.sqrt(sec.A || 0.09) / 2; return [[g, g], [g, -g], [-g, -g], [-g, g]];
    }
    drawSolid(ctx, prims, P, XY, isSel) {
      const M = this.app.M, c = this.cam, cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
      const view = [-sy * cp, cy * cp, sp]; const faces = [];
      const push = (pts, rgb, sel, faded) => {
        const q = pts.map(p => this.proj(p)); const depth = q.reduce((a, b) => a + b[2], 0) / q.length;
        const u = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]], v = [pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2]];
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], ln = Math.hypot(...n) || 1;
        const lam = 0.35 + 0.65 * Math.abs((n[0] * view[0] + n[1] * view[1] + n[2] * view[2]) / ln);
        faces.push({ q, depth, rgb, lam, sel, faded });
      };
      const hex = (hx) => { const m = /^#?([0-9a-f]{6})/i.exec(hx); if (!m) return [200, 200, 200]; const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
      const RGB = { Column: hex('#ff6bd6'), Beam: hex('#4fd2ff'), Brace: hex('#b8ff5a'), Slab: [165, 178, 196], Wall: [255, 160, 90], Membrane: [130, 205, 165] };
      prims.forEach(p => {
        if (p.t === 'frame') {
          const f = p.o, sec = M.frameSections.find(s => s.name === f.sec), a = XY(f.i), b = XY(f.j); const ax = OS.frameAxes(a, b, f.kind, f.angle);
          const ol = this.outline(sec).map(([yy, zz]) => [0, 1, 2].map(k => ax.y[k] * yy + ax.z[k] * zz));
          const A_ = ol.map(o => [a[0] + o[0], a[1] + o[1], a[2] + o[2]]), B_ = ol.map(o => [b[0] + o[0], b[1] + o[1], b[2] + o[2]]);
          const rgb = this.opts.colorBy === 'section' ? hex(this.secHex(f.sec)) : RGB[f.kind] || [220, 220, 220];
          for (let k = 0; k < ol.length; k++) { const k2 = (k + 1) % ol.length; push([A_[k], A_[k2], B_[k2], B_[k]], rgb, isSel(f), p.faded); }
          push(A_, rgb, isSel(f), p.faded); push(B_, rgb, isSel(f), p.faded);
        } else if (p.t === 'area') {
          const a = p.o; if (a.kind === 'Opening') return; const sec = M.shellSections.find(s => s.name === a.sec); const t = (sec ? sec.t : 150) / 1000;
          const pts = a.nodes.map(id => XY(id)); if (pts.some(q => !q)) return; const B = OS.Geo.basis(pts), off = B.n.map(v => v * t / 2);
          const top = pts.map(q => [q[0] + off[0], q[1] + off[1], q[2] + off[2]]), bot = pts.map(q => [q[0] - off[0], q[1] - off[1], q[2] - off[2]]);
          const rgb = a.kind === 'Wall' ? RGB.Wall : (sec && sec.model === 'Membrane' ? RGB.Membrane : RGB.Slab);
          push(top, rgb, isSel(a), p.faded); push(bot, rgb, isSel(a), p.faded);
          for (let k = 0; k < pts.length; k++) { const k2 = (k + 1) % pts.length; push([top[k], top[k2], bot[k2], bot[k]], rgb, isSel(a), p.faded); }
        }
      });
      faces.sort((f1, f2) => f2.depth - f1.depth);
      faces.forEach(f => {
        const k = f.lam, c0 = f.sel ? [255, 225, 77] : f.rgb;
        ctx.globalAlpha = f.faded ? 0.12 : 1; ctx.beginPath(); f.q.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath();
        ctx.fillStyle = `rgb(${Math.round(c0[0] * k)},${Math.round(c0[1] * k)},${Math.round(c0[2] * k)})`; ctx.fill();
        ctx.strokeStyle = 'rgba(10,15,25,0.35)'; ctx.lineWidth = 0.5; ctx.stroke();
      });
      ctx.globalAlpha = 1;
    }
    secHex(name) { let h = 0; for (const ch of name || '') h = (h * 31 + ch.charCodeAt(0)) % 360; const f = (n) => { const k = (n + h / 30) % 12, a = 0.8 * Math.min(0.62, 1 - 0.62); const v = 0.62 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return Math.round(255 * v).toString(16).padStart(2, '0'); }; return '#' + f(0) + f(8) + f(4); }
    secColor(name, a) { let h = 0; for (const ch of name || '') h = (h * 31 + ch.charCodeAt(0)) % 360; return `hsla(${h},80%,62%,${a})`; }
    zigzag(ctx, a, b, n = 6) {
      const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L * 4, ny = dx / L * 4;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]);
      for (let k = 1; k < n * 2; k++) { const t = k / (n * 2), s = k % 2 ? 1 : -1; ctx.lineTo(a[0] + dx * t + nx * s, a[1] + dy * t + ny * s); }
      ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
    drawSupport(ctx, s, r) {
      ctx.strokeStyle = COL.support; ctx.fillStyle = 'rgba(61,220,132,0.25)'; ctx.lineWidth = 1.5;
      const full = r.every(v => v), pin = r[0] && r[1] && r[2] && !r[3];
      if (full) { ctx.beginPath(); ctx.rect(s[0] - 7, s[1], 14, 6); ctx.fill(); ctx.stroke(); ctx.beginPath(); for (let k = 0; k < 4; k++) { ctx.moveTo(s[0] - 7 + k * 4.5, s[1] + 6); ctx.lineTo(s[0] - 10 + k * 4.5, s[1] + 10); } ctx.stroke(); }
      else { ctx.beginPath(); ctx.moveTo(s[0], s[1]); ctx.lineTo(s[0] - 7, s[1] + 10); ctx.lineTo(s[0] + 7, s[1] + 10); ctx.closePath(); ctx.fill(); ctx.stroke(); if (!pin) { ctx.beginPath(); ctx.arc(s[0] - 4, s[1] + 13, 2.5, 0, 7); ctx.arc(s[0] + 4, s[1] + 13, 2.5, 0, 7); ctx.stroke(); } }
    }
    drawExtrude(ctx, f, XY) {
      const M = this.app.M, sec = M.frameSections.find(s => s.name === f.sec); if (!sec) return;
      const a = XY(f.i), b = XY(f.j), ax = OS.frameAxes(a, b, f.kind, f.angle);
      const h = (sec.h || sec.d || sec.D || 300) / 2000, w = (sec.b || sec.bf || sec.D || 300) / 2000;
      const corners = [[h, w], [h, -w], [-h, -w], [-h, w]].map(([y, z]) => [0, 1, 2].map(k => ax.y[k] * y + ax.z[k] * z));
      ctx.strokeStyle = 'rgba(200,220,255,0.35)'; ctx.lineWidth = 0.8;
      const A = corners.map(c => this.proj([a[0] + c[0], a[1] + c[1], a[2] + c[2]])), B = corners.map(c => this.proj([b[0] + c[0], b[1] + c[1], b[2] + c[2]]));
      ctx.beginPath(); for (let k = 0; k < 4; k++) { ctx.moveTo(A[k][0], A[k][1]); ctx.lineTo(B[k][0], B[k][1]); const k2 = (k + 1) % 4; ctx.moveTo(A[k][0], A[k][1]); ctx.lineTo(A[k2][0], A[k2][1]); ctx.moveTo(B[k][0], B[k][1]); ctx.lineTo(B[k2][0], B[k2][1]); } ctx.stroke();
    }
    drawGrid(ctx) {
      const M = this.app.M, v = this.view; if (!M.grids.x.length && !M.grids.y.length) return;
      const xs = M.grids.x, ys = M.grids.y;
      const x0 = Math.min(...xs.map(g => g.c), 0), x1 = Math.max(...xs.map(g => g.c), 0), y0 = Math.min(...ys.map(g => g.c), 0), y1 = Math.max(...ys.map(g => g.c), 0);
      const ext = 1.2;
      const levels = v.type === 'Plan' ? [M.stories[v.story]?.elev ?? 0] : v.type === 'Elev' ? [] : [M.stories[0]?.elev ?? 0];
      ctx.lineWidth = 1; ctx.font = '11px Segoe UI, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const bubble = (p, t) => { const s = this.proj(p); ctx.fillStyle = COL.bg; ctx.strokeStyle = COL.gridTxt; ctx.beginPath(); ctx.arc(s[0], s[1], 9, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = COL.gridTxt; ctx.fillText(t, s[0], s[1] + 0.5); };
      levels.forEach(z => {
        ctx.strokeStyle = COL.grid; ctx.setLineDash([6, 4]);
        xs.forEach(g => { const a = this.proj([g.c, y0 - ext, z]), b = this.proj([g.c, y1 + ext, z]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); });
        ys.forEach(g => { const a = this.proj([x0 - ext, g.c, z]), b = this.proj([x1 + ext, g.c, z]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); });
        ctx.setLineDash([]);
        xs.forEach(g => bubble([g.c, y0 - ext - 0.5 * 30 / this.cam.scale, z], g.id));
        ys.forEach(g => bubble([x0 - ext - 0.5 * 30 / this.cam.scale, g.c, z], g.id));
      });
      if (v.type === 'Elev') {
        const axis = v.line.axis, list = axis === 'y' ? xs : ys, c = v.line.c;
        const zs = M.stories.map(s => s.elev), zt = Math.max(...zs) + 1;
        ctx.strokeStyle = COL.grid; ctx.setLineDash([6, 4]);
        list.forEach(g => { const p0 = axis === 'y' ? [g.c, c, -0.6] : [c, g.c, -0.6], p1 = axis === 'y' ? [g.c, c, zt] : [c, g.c, zt]; const a = this.proj(p0), b = this.proj(p1); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); });
        const lo = Math.min(...list.map(g => g.c)) - ext, hi = Math.max(...list.map(g => g.c)) + ext;
        M.stories.forEach(s => { const a = this.proj(axis === 'y' ? [lo, c, s.elev] : [c, lo, s.elev]), b = this.proj(axis === 'y' ? [hi, c, s.elev] : [c, hi, s.elev]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.fillStyle = COL.gridTxt; ctx.textAlign = 'left'; ctx.fillText(`${s.name}  ${s.elev.toFixed(2)}`, b[0] + 6, b[1]); });
        ctx.setLineDash([]); ctx.textAlign = 'center';
        list.forEach(g => bubble(axis === 'y' ? [g.c, c, -0.6 - 12 / this.cam.scale] : [c, g.c, -0.6 - 12 / this.cam.scale], g.id));
      }
      if (v.type === '3D') { // story level outlines
        ctx.strokeStyle = 'rgba(120,150,190,0.18)';
        M.stories.slice(1).forEach(s => { const c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => this.proj([x, y, s.elev])); ctx.beginPath(); c.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath(); ctx.stroke(); });
      }
    }
    drawTriad(ctx) {
      const o = [40, this.H - 40], L = 24, c = this.cam;
      const ax = [[1, 0, 0, 'X', '#ff6b6b'], [0, 1, 0, 'Y', '#7CFF8A'], [0, 0, 1, 'Z', '#6bb6ff']];
      ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ax.forEach(([x, y, z, t, col]) => {
        const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
        const x1 = x * cy + y * sy, y1 = -x * sy + y * cy, sx = x1, syy = z * cp - y1 * sp;
        if (Math.hypot(sx, syy) < 0.08) return;
        ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(o[0], o[1]); ctx.lineTo(o[0] + sx * L, o[1] - syy * L); ctx.stroke(); ctx.fillText(t, o[0] + sx * (L + 9), o[1] - syy * (L + 9));
      });
    }
    drawLoads(ctx, P) {
      const M = this.app.M, pn = this.opts.showLoads; ctx.font = '10px sans-serif'; ctx.fillStyle = COL.load; ctx.strokeStyle = COL.load; ctx.lineWidth = 1.2;
      M.loads.nodal.filter(l => l.pat === pn).forEach(l => {
        const p = P[l.node]; if (!p || !this.inSlice([p])) return; const s = this.proj(p);
        const F = l.F; const mag = Math.hypot(F[0], F[1], F[2]); if (mag < 1e-9) return;
        const e = this.proj([p[0] - F[0] / mag, p[1] - F[1] / mag, p[2] - F[2] / mag]); const dx = e[0] - s[0], dy = e[1] - s[1], L = Math.hypot(dx, dy) || 1;
        const t = [s[0] + dx / L * 30, s[1] + dy / L * 30]; ctx.beginPath(); ctx.moveTo(t[0], t[1]); ctx.lineTo(s[0], s[1]); ctx.stroke(); this.arrowHead(ctx, t, s); ctx.fillText(mag.toFixed(1), t[0] + 3, t[1] - 3);
      });
      M.loads.frame.filter(l => l.pat === pn).forEach(l => {
        const f = M.frames.find(x => x.id === l.frame); if (!f || !this.inSlice([P[f.i], P[f.j]])) return; const a = this.proj(P[f.i]), b = this.proj(P[f.j]);
        ctx.globalAlpha = 0.7; for (let k = 0; k <= 4; k++) { const t = k / 4, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; ctx.beginPath(); ctx.moveTo(x, y - 16); ctx.lineTo(x, y - 2); ctx.stroke(); }
        ctx.beginPath(); ctx.moveTo(a[0], a[1] - 16); ctx.lineTo(b[0], b[1] - 16); ctx.stroke(); ctx.globalAlpha = 1; ctx.fillText(`${(+l.w).toFixed(1)} (${l.dir})`, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 20);
      });
      const byArea = {}; M.loads.area.filter(l => l.pat === pn).forEach(l => { byArea[l.area] = (byArea[l.area] || 0) + (+l.q); });
      Object.entries(byArea).forEach(([id, q]) => { const a = M.areas.find(x => x.id === id); if (!a) return; const c = a.nodes.map(n => P[n]); const m = [0, 1, 2].map(k => c.reduce((s, p) => s + p[k], 0) / c.length); const s = this.proj(m); ctx.fillText(q.toFixed(2), s[0], s[1]); });
    }
    drawDist(ctx, P) {
      // yield-line load profile on the edges of membrane slabs (per pattern total q, or unit q)
      const M = this.app.M, pn = this.opts.showLoads;
      M.areas.forEach(a => {
        const sec = M.shellSections.find(s => s.name === a.sec); if (!sec || sec.model !== 'Membrane') return;
        const pts = a.nodes.map(id => P[id]); if (pts.some(p => !p) || !this.inSlice(pts)) return;
        let q = 1; if (pn) q = M.loads.area.filter(l => l.area === a.id && l.pat === pn).reduce((s, l) => s + (+l.q), 0) || 0; if (!q) return;
        const B = OS.Geo.basis(pts), q2 = pts.map(B.to2);
        const holes = M.areas.filter(o => o.kind === 'Opening').map(o => o.nodes.map(id => P[id])).filter(op => OS.Geo.inPoly(OS.Geo.centroid2(op.map(B.to2)), q2)).map(op => op.map(B.to2));
        const key = a.id + '|' + JSON.stringify(q2) + sec.dist + holes.length; this._tc = this._tc || {};
        const tr = this._tc[key] || (this._tc[key] = OS.Geo.tributary(q2, holes, sec.dist === 'one' ? 'one' : 'two', L => Math.max(24, Math.ceil(L / 0.1))));
        const ccw = OS.Geo.area2(q2) >= 0, dmin = Math.min(...[0, 1].map(k => Math.max(...q2.map(p => p[k])) - Math.min(...q2.map(p => p[k]))));
        let wmax = 0; tr.forEach(e => e.bins.forEach(b => { wmax = Math.max(wmax, b / (e.L / e.nb)); }));
        const sc = 0.4 * dmin / (wmax || 1);
        ctx.font = '10px sans-serif'; ctx.textAlign = 'center';
        tr.forEach((e, k) => {
          const a2 = q2[k], b2 = q2[(k + 1) % q2.length]; if (e.L < 1e-9) return;
          const d = [(b2[0] - a2[0]) / e.L, (b2[1] - a2[1]) / e.L], nin = ccw ? [-d[1], d[0]] : [d[1], -d[0]];
          ctx.beginPath(); const s0 = this.proj(B.to3(a2)); ctx.moveTo(s0[0], s0[1]);
          let peak = 0, pk = 0;
          e.bins.forEach((bv, i) => { const w = bv / (e.L / e.nb); if (w > peak) { peak = w; pk = i; } const t = (i + 0.5) / e.nb, off = w * sc; const s1 = this.proj(B.to3([a2[0] + d[0] * e.L * t + nin[0] * off, a2[1] + d[1] * e.L * t + nin[1] * off])); ctx.lineTo(s1[0], s1[1]); });
          const s2 = this.proj(B.to3(b2)); ctx.lineTo(s2[0], s2[1]); ctx.closePath();
          ctx.fillStyle = 'rgba(255,159,28,0.28)'; ctx.fill(); ctx.strokeStyle = '#ff9f1c'; ctx.lineWidth = 1; ctx.stroke();
          if (peak > 0) { const t = (pk + 0.5) / e.nb, off = peak * sc; const sp = this.proj(B.to3([a2[0] + d[0] * e.L * t + nin[0] * off, a2[1] + d[1] * e.L * t + nin[1] * off])); ctx.fillStyle = '#ffd08a'; ctx.fillText((peak * q).toFixed(2) + (pn ? ' kN/m' : ''), sp[0], sp[1] - 3); }
        });
      });
    }
    arrowHead(ctx, from, to) { const a = Math.atan2(to[1] - from[1], to[0] - from[0]); ctx.beginPath(); ctx.moveTo(to[0], to[1]); ctx.lineTo(to[0] - 7 * Math.cos(a - 0.4), to[1] - 7 * Math.sin(a - 0.4)); ctx.lineTo(to[0] - 7 * Math.cos(a + 0.4), to[1] - 7 * Math.sin(a + 0.4)); ctx.closePath(); ctx.fill(); }
    drawLabels(ctx, P) {
      const M = this.app.M; ctx.font = '10px sans-serif'; ctx.fillStyle = COL.text; ctx.textAlign = 'center';
      M.frames.forEach((f, i) => { const a = P[f.i], b = P[f.j]; if (!this.inSlice([a, b])) return; const s = this.proj([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]); ctx.fillText(f.sec, s[0], s[1] - 4); });
      M.areas.forEach(a => { const c = a.nodes.map(n => P[n]); if (!this.inSlice(c)) return; const m = [0, 1, 2].map(k => c.reduce((s, p) => s + p[k], 0) / c.length); const s = this.proj(m); ctx.fillStyle = '#ffd9b8'; ctx.fillText(a.sec, s[0], s[1] + 12); ctx.fillStyle = '#cfe1ff'; });
    }
    drawHover(ctx, h, P) {
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.globalAlpha = 0.5;
      if (h.t === 'frame') { const a = this.proj(P[h.o.i]), b = this.proj(P[h.o.j]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
      if (h.t === 'area') { ctx.beginPath(); h.o.nodes.forEach((n, i) => { const s = this.proj(P[n]); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); }); ctx.closePath(); ctx.stroke(); }
      if (h.t === 'node') { const s = this.proj(P[h.o.id]); ctx.strokeRect(s[0] - 5, s[1] - 5, 10, 10); }
      ctx.globalAlpha = 1;
    }
    // ---------- picking ----------
    pick(x, y) {
      if (this.overlay && this.overlay.replace) return this.overlay.pick ? this.overlay.pick(x, y) : null;
      let best = null, bd = 8;
      (this.nodeScr || []).forEach(([n, s, vis]) => { if (!vis && this.view.type !== '3D') return; const d = Math.hypot(s[0] - x, s[1] - y); if (d < bd) { bd = d; best = { t: 'node', o: n }; } });
      if (best) return best;
      bd = 6;
      for (let k = this.prims.length - 1; k >= 0; k--) {
        const p = this.prims[k]; if (p.faded) continue;
        if (p.t === 'frame' || p.t === 'link') {
          if (p.dot) { const q = p.s[1]; if (Math.abs(q[0] - x) < 8 && Math.abs(q[1] - y) < 8) return { t: 'frame', o: p.o }; continue; }
          const d = segDist([x, y], p.s[0], p.s[1]); if (d < bd) { bd = d; best = { t: p.t, o: p.o }; }
        }
      }
      if (best) return best;
      for (let k = this.prims.length - 1; k >= 0; k--) { const p = this.prims[k]; if (p.faded || p.t !== 'area') continue; if (inPoly([x, y], p.s)) return { t: 'area', o: p.o }; }
      return null;
    }
    boxPick(b) {
      const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1);
      const crossing = b.x1 < b.x0; const inside = (s) => s[0] >= x0 && s[0] <= x1 && s[1] >= y0 && s[1] <= y1;
      const out = [];
      this.prims.forEach(p => { if (p.faded) return; const pts = p.dot ? [p.s[1]] : p.s; if (crossing ? pts.some(inside) : pts.every(inside)) out.push(p.o.id); });
      (this.nodeScr || []).forEach(([n, s, vis]) => { if ((vis || this.view.type === '3D') && inside(s)) out.push(n.id); });
      return out;
    }
    snapPoint(x, y) {
      const M = this.app.M, v = this.view, o = this.snapOpt; let best = null, bd = 14;
      const test = (p, kind, tol) => { const s = this.proj(p); const d = Math.hypot(s[0] - x, s[1] - y) + (tol || 0); if (d < bd) { bd = d; best = { p, kind }; } };
      const levels = v.type === 'Plan' ? [M.stories[v.story]] : M.stories;
      if (o.grid) M.grids.x.forEach(gx => M.grids.y.forEach(gy => levels.forEach(s => { const p = [gx.c, gy.c, s.elev]; if (this.inSlice([p])) test(p, 'grid'); })));
      if (o.node) M.nodes.forEach(n => { const p = [n.x, n.y, n.z]; if (this.inSlice([p])) test(p, 'joint', -0.5); });
      if (o.mid || o.quarter) M.frames.forEach(f => { const a = OS.nodeById(M, f.i), b = OS.nodeById(M, f.j); if (!a || !b) return;
        [o.mid ? [0.5, 'mid'] : null, o.quarter ? [0.25, '1/4'] : null, o.quarter ? [0.75, '3/4'] : null, o.quarter ? [1 / 3, '1/3'] : null, o.quarter ? [2 / 3, '2/3'] : null].filter(Boolean).forEach(([t, k]) => {
          const p = [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t]; if (this.inSlice([p])) test(p, k); }); });
      // on a grid line (any point along it) in Plan views — lowest priority
      if (!best && o.gridline && v.type === 'Plan') { const z = M.stories[v.story].elev; const w = this.unproj ? this.unproj(x, y, z) : null;
        if (w) { M.grids.x.forEach(g => test([g.c, w[1], z], 'on grid ' + g.id, 2)); M.grids.y.forEach(g => test([w[0], g.c, z], 'on grid ' + g.id, 2)); } }
      // orthogonal constraint from the last picked point
      if (best && o.ortho && this.rubber) { const a = this.rubber, d = [0, 1, 2].map(k => Math.abs(best.p[k] - a[k])); const k = d.indexOf(Math.max(...d)); const p = a.slice(); p[k] = best.p[k];
        if (d.filter(v_ => v_ > 1e-6).length > 1) best = { p, kind: best.kind + ' ⊥' }; }
      return best;
    }
    zoomBy(f) { const c = this.cam; c.ox *= f; c.oy *= f; c.scale *= f; this.dirty = true; }
    preset(k) { // standard 3D view directions
      const c = this.cam; this.view.type = '3D';
      if (k === 'top') { c.yaw = 0; c.pitch = -Math.PI / 2 + 1e-4; } else if (k === 'front') { c.yaw = 0; c.pitch = 0; } else if (k === 'side') { c.yaw = Math.PI / 2; c.pitch = 0; } else { c.yaw = -0.62; c.pitch = -0.45; }
      this.fit(); this.app.onViewChange && this.app.onViewChange();
    }
    // ---------- interaction ----------
    bind() {
      const cv = this.cv; let drag = null; const pts = new Map();
      cv.addEventListener('contextmenu', e => e.preventDefault());
      cv.addEventListener('wheel', e => {
        e.preventDefault(); const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
        const f = Math.exp(-e.deltaY * 0.0012), c = this.cam;
        c.ox = mx - this.W / 2 - (mx - this.W / 2 - c.ox) * f; c.oy = my - this.H / 2 - (my - this.H / 2 - c.oy) * f; c.scale *= f; this.dirty = true;
      }, { passive: false });
      cv.addEventListener('pointerdown', e => {
        cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
        const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        const nv = e.button === 0 ? this.nav : null;
        const orbit = e.button === 1 || (e.button === 0 && e.altKey) || e.button === 2 || nv === 'orbit' || nv === 'pan';
        drag = { x, y, x0: x, y0: y, btn: e.button, orbit, pan: e.button === 1 || e.shiftKey && e.button === 2 || nv === 'pan', zoom: nv === 'zoom', moved: false, cam: Object.assign({}, this.cam) };
        if (e.pointerType === 'touch' && pts.size === 1 && this.app.tool === 'select') drag.orbit = true;
        if (pts.size === 2) { const a = [...pts.values()]; drag.pinch = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]); drag.orbit = false; }
      });
      cv.addEventListener('pointermove', e => {
        const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        if (pts.has(e.pointerId)) pts.set(e.pointerId, [e.clientX, e.clientY]);
        this.app.onMouse && this.app.onMouse(x, y);
        if (drag) {
          const dx = x - drag.x, dy = y - drag.y; if (Math.hypot(x - drag.x0, y - drag.y0) > 4) drag.moved = true;
          if (drag.pinch && pts.size === 2) { const a = [...pts.values()]; const d = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]); this.cam.scale *= d / drag.pinch; drag.pinch = d; this.dirty = true; return; }
          if (drag.zoom) { this.zoomBy(Math.exp(-dy * 0.01)); drag.x = x; drag.y = y; this.dirty = true; return; }
          if (drag.orbit && !drag.pan && this.view.type === '3D') { this.cam.yaw -= dx * 0.008; this.cam.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, this.cam.pitch + dy * 0.008)); }
          else if (drag.orbit || drag.pan) { this.cam.ox += dx; this.cam.oy += dy; }
          else if (drag.btn === 0 && this.app.tool === 'select' && drag.moved) { this.box = { x0: drag.x0, y0: drag.y0, x1: x, y1: y }; }
          drag.x = x; drag.y = y; this.dirty = true; return;
        }
        if (this.app.tool.startsWith('draw')) { this.snap = this.snapPoint(x, y); this.hover = null; }
        else { const h = this.pick(x, y); if ((h && h.o) !== (this.hover && this.hover.o)) { this.hover = h; this.app.onHover && this.app.onHover(h, e.clientX, e.clientY); } else if (h) this.app.onHover && this.app.onHover(h, e.clientX, e.clientY); }
        this.dirty = true;
      });
      cv.addEventListener('pointerup', e => {
        pts.delete(e.pointerId);
        const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        const d = drag; drag = null; if (!d) return;
        if (this.box) { const ids = this.boxPick(this.box); this.box = null; this.app.onBoxSelect(ids, e.shiftKey || e.ctrlKey); this.dirty = true; return; }
        if (!d.moved && d.btn === 0 && !d.orbit && !d.zoom) {
          if (this.app.tool.startsWith('draw')) { const s = this.snapPoint(x, y); this.app.onDrawClick(s, x, y, e); }
          else this.app.onPick(this.pick(x, y), e.shiftKey || e.ctrlKey);
        }
        if (!d.moved && d.btn === 2) this.app.onRightClick && this.app.onRightClick(this.pick(x, y), e.clientX, e.clientY);
        if (e.pointerType === 'touch' && !d.moved && this.app.tool === 'select') this.app.onPick(this.pick(x, y), false);
        this.dirty = true;
      });
      cv.addEventListener('dblclick', () => this.app.onDblClick && this.app.onDblClick(this.hover));
      cv.addEventListener('pointerleave', () => { this.hover = null; this.snap = null; this.app.onHover && this.app.onHover(null); this.dirty = true; });
    }
  }
  function segDist(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1e-9; let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); }
  function inPoly(p, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
  OS.Viewer = Viewer;
})(window);
