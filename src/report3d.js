/* OpenSees Studio — figures of the structural report: a small 3D renderer (mode shapes, deformed shapes, member force
   diagrams, plastic-hinge maps) and interactive charts. The same drawing code makes the static PNGs of the Word report
   and runs inside the HTML report (embedded with Function.toString), so it uses nothing from outside its own body.
   Units: m for coordinates; displacements in m (mode shapes are normalised, no unit); forces kN, moments kNm. */
(function (G) {
  const OS = G.OS;
  const V = OS.Report3D = {};
  const r4 = (x) => (x === 0 || !isFinite(x)) ? 0 : +x.toPrecision(4);

  // ---------- scene from the results model ----------
  // S = { N: {tag: [x,y,z]}, F: [[i, j, kind, tag, gid, yx,yy,yz, zx,zy,zz]], A: [[n1..n4]], B: [base tags], size }
  V.scene = (R) => {
    const md = R && R.model; if (!md || !md.nodes) return null;
    const N = {}; md.nodes.forEach(n => { N[n[0]] = [n[1], n[2], n[3]]; });
    const K = { Column: 0, Beam: 1, Brace: 2 }, gid = {}; let g = 0;
    const F = (md.frames || []).filter(f => N[f.i] && N[f.j]).map(f => { const ax = f.axes || { y: [0, 0, 1], z: [0, 1, 0] }; const k = f.fid || ('e' + f.tag); if (!(k in gid)) gid[k] = g++;
      return [f.i, f.j, K[f.kind] ?? 3, f.tag, gid[k], ...ax.y.map(r4), ...ax.z.map(r4)]; });
    const A = (md.shells || []).map(s => s.nodes).filter(a => a && a.every(t => N[t]));
    const xs = Object.values(N); let size = 1;
    if (xs.length) { const lo = [0, 1, 2].map(i => Math.min(...xs.map(p => p[i]))), hi = [0, 1, 2].map(i => Math.max(...xs.map(p => p[i]))); size = Math.max(1e-6, ...hi.map((h, i) => h - lo[i])); }
    return { N, F, A, B: md.baseNodes || [], size };
  };
  // displacement map {tag: [ux,uy,uz]} (rounded) from {tag: [..6]} or a flat snapshot array in node order
  V.dmap = (src, order) => { const d = {}; if (!src) return d;
    if (Array.isArray(src)) (order || []).forEach((t, i) => { d[t] = [r4(src[3 * i]), r4(src[3 * i + 1]), r4(src[3 * i + 2])]; });
    else Object.entries(src).forEach(([t, v]) => { d[t] = [r4(v[0]), r4(v[1]), r4(v[2])]; });
    return d; };
  const COMP = ['N', 'V2', 'V3', 'T', 'M2', 'M3'];
  V.comp = (forces, comp, nst) => { const out = {}, k = COMP.indexOf(comp); if (!forces || k < 0) return out;
    Object.entries(forces).forEach(([t, F]) => { const n = nst || Math.round(F.length / 6); out[t] = F.slice(k * n, k * n + n).map(r4); }); return out; };

  // ---------- the renderer (self-contained) ----------
  // v = { az, el (rad), zoom, px, py, d: disp map | null, sc: m per unit of d, ph: phase (−1..1), diag: { vals: {tag: []}, z: bool, sgn, dsc, unit },
  //       hg: [[eleTag, 'i'|'j', colour]], fc: {eleTag: colour} (frame colour per element), title, sub, legend: [[colour, label]], light: true }
  // returns { pts: {tag: [sx, sy]}, k } for hover tests
  V.draw = function draw(ctx, W, H, S, v) {
    const az = v.az ?? -0.6, el = v.el ?? 0.45, ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el);
    const N = S.N, tags = Object.keys(N); let cx = 0, cy = 0, cz = 0; tags.forEach(t => { cx += N[t][0]; cy += N[t][1]; cz += N[t][2]; }); const nT = tags.length || 1; cx /= nT; cy /= nT; cz /= nT;
    const P = (p) => { const x = p[0] - cx, y = p[1] - cy, z = p[2] - cz; return [x * ca + y * sa, z * ce + (-x * sa + y * ca) * se]; };
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; tags.forEach(t => { const q = P(N[t]); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
    const fz0 = v.fs || 1, top = v.title ? (v.sub ? 46 : 30) * fz0 : 14, bot = v.legend || v.d || v.diag ? 40 * fz0 : 14, mg = 0.10 * Math.min(W, H);
    const k = Math.min((W - 2 * mg) / Math.max(x1 - x0, 1e-6), (H - top - bot - mg) / Math.max(y1 - y0, 1e-6)) * (v.zoom || 1);
    const ox = W / 2 + (v.px || 0) - k * (x0 + x1) / 2, oy = top + (H - top - bot) / 2 + (v.py || 0) + k * (y0 + y1) / 2;
    const S2 = (p) => { const q = P(p); return [ox + k * q[0], oy - k * q[1]]; };
    const d = v.d, f = (v.sc || 0) * (v.ph ?? 1);
    const pos = (t) => { const p = N[t], u = d && d[t]; return u ? [p[0] + u[0] * f, p[1] + u[1] * f, p[2] + u[2] * f] : p; };
    ctx.save(); ctx.fillStyle = v.light === false ? '#0f1722' : '#ffffff'; ctx.fillRect(0, 0, W, H);
    const fz = v.fs || 1, ink = v.light === false ? '#e8edf5' : '#1d2530', faint = v.light === false ? 'rgba(200,210,225,0.35)' : 'rgba(120,130,145,0.45)';
    // colour of |u|
    let umax = 0; if (d) Object.values(d).forEach(u => { umax = Math.max(umax, Math.hypot(u[0], u[1], u[2])); });
    const pal = (r) => { const s = [[0, [40, 80, 220]], [0.25, [0, 170, 220]], [0.5, [40, 180, 80]], [0.75, [235, 190, 20]], [1, [220, 40, 40]]]; r = Math.max(0, Math.min(1, r || 0));
      for (let i = 1; i < s.length; i++) if (r <= s[i][0]) { const a = s[i - 1], b = s[i], t = (r - a[0]) / (b[0] - a[0]); return `rgb(${a[1].map((c, j) => Math.round(c + (b[1][j] - c) * t)).join(',')})`; } return 'rgb(220,40,40)'; };
    const um = (t) => { const u = d && d[t]; return u && umax ? Math.hypot(u[0], u[1], u[2]) / umax : 0; };
    // shells
    (S.A || []).forEach(a => { const q = a.map(t => S2(pos(t))); ctx.beginPath(); q.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath();
      ctx.fillStyle = d ? 'rgba(150,190,230,0.16)' : 'rgba(120,180,160,0.20)'; ctx.fill(); ctx.strokeStyle = 'rgba(90,130,170,0.25)'; ctx.lineWidth = 0.6; ctx.stroke(); });
    // undeformed outline when something is drawn on top
    const KC = ['#b02a4a', '#2a5db0', '#2b8a3e', '#6b7280'];
    if (d || v.diag) S.F.forEach(e => { const a = S2(N[e[0]]), b = S2(N[e[1]]); ctx.strokeStyle = faint; ctx.lineWidth = d ? 0.8 : 1.4; ctx.setLineDash(d ? [3, 3] : []); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); });
    ctx.setLineDash([]);
    if (!v.diag) S.F.forEach(e => { const a = S2(pos(e[0])), b = S2(pos(e[1]));
      if (d) { const g = ctx.createLinearGradient(a[0], a[1], b[0], b[1]); g.addColorStop(0, pal(um(e[0]))); g.addColorStop(1, pal(um(e[1]))); ctx.strokeStyle = g; ctx.lineWidth = 2.4 * Math.sqrt(fz); }
      else if (v.fc) { const c = v.fc[e[3]]; ctx.strokeStyle = c || faint; ctx.lineWidth = (c ? 3.2 : 1.2) * Math.sqrt(fz); }
      else { ctx.strokeStyle = KC[e[2]] || KC[3]; ctx.lineWidth = 1.8 * Math.sqrt(fz); }
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); });
    // force diagrams
    let dmax = 0;
    if (v.diag) { const D = v.diag, vals = D.vals || {}; S.F.forEach(e => { const a = vals[e[3]]; if (a) a.forEach(x => { dmax = Math.max(dmax, Math.abs(x)); }); });
      if (dmax > 0) { const fs = 0.075 * S.size / dmax * (D.dsc || 1), sg = D.sgn || 1, best = {};
        S.F.forEach(e => { const a = vals[e[3]]; if (!a) return; const n = a.length, A = N[e[0]], B = N[e[1]], dir = D.z ? [e[8], e[9], e[10]] : [e[5], e[6], e[7]], base = [], tp = [];
          for (let i = 0; i < n; i++) { const t = n > 1 ? i / (n - 1) : 0, p = [0, 1, 2].map(j => A[j] + (B[j] - A[j]) * t), o = a[i] * fs * sg; base.push(S2(p)); tp.push(S2([p[0] + dir[0] * o, p[1] + dir[1] * o, p[2] + dir[2] * o]));
            const g = best[e[4]]; if (!g || Math.abs(a[i]) > Math.abs(g[0])) best[e[4]] = [a[i], tp[i]]; }
          ctx.beginPath(); base.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); for (let i = n - 1; i >= 0; i--) ctx.lineTo(tp[i][0], tp[i][1]); ctx.closePath();
          const posv = a.reduce((s, x) => s + x, 0) >= 0; ctx.fillStyle = posv ? 'rgba(230,120,20,0.45)' : 'rgba(30,110,220,0.45)'; ctx.fill();
          ctx.strokeStyle = posv ? '#c25e00' : '#1b5fc4'; ctx.lineWidth = 1; ctx.beginPath(); tp.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.stroke(); });
        S.F.forEach(e => { const a = S2(N[e[0]]), b = S2(N[e[1]]); ctx.strokeStyle = ink; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); });
        const L = Object.values(best).filter(g => Math.abs(g[0]) >= 0.3 * dmax); if (L.length < 160) { ctx.font = `${Math.round(10 * fz)}px Arial`; ctx.fillStyle = ink; ctx.textAlign = 'center';
          L.forEach(g => ctx.fillText((Math.abs(g[0]) >= 100 ? g[0].toFixed(0) : g[0].toFixed(1)), g[1][0], g[1][1] - 3)); } } }
    // plastic hinges
    if (v.hg && v.hg.length) { const byTag = {}; S.F.forEach(e => { byTag[e[3]] = e; });
      v.hg.forEach(h => { const e = byTag[h[0]]; if (!e) return; const a = S2(pos(e[0])), b = S2(pos(e[1])), u = h[1] === 'j' ? 0.88 : 0.12, p = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
        ctx.fillStyle = h[2]; ctx.strokeStyle = ink; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(p[0], p[1], (h[3] ? 5.5 : 3) * fz, 0, 7); ctx.fill(); ctx.stroke(); }); }
    // supports
    ctx.fillStyle = '#2b8a3e'; (S.B || []).forEach(t => { if (!N[t]) return; const p = S2(N[t]); ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] - 5, p[1] + 8); ctx.lineTo(p[0] + 5, p[1] + 8); ctx.closePath(); ctx.fill(); });
    // axes triad
    const o0 = [28, H - (bot > 14 ? bot + 18 : 26)], ax = [[1, 0, 0, 'X', '#d9480f'], [0, 1, 0, 'Y', '#2b8a3e'], [0, 0, 1, 'Z', '#1663c7']];
    ax.forEach(a => { const q = P([cx + a[0], cy + a[1], cz + a[2]]), l = Math.hypot(q[0], q[1]) || 1, e = [o0[0] + 18 * q[0] / l, o0[1] - 18 * q[1] / l]; ctx.strokeStyle = a[4]; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(o0[0], o0[1]); ctx.lineTo(e[0], e[1]); ctx.stroke(); ctx.fillStyle = a[4]; ctx.font = `${Math.round(10 * fz)}px Arial`; ctx.fillText(a[3], e[0] + 2, e[1] - 2); });
    // title, subtitle
    ctx.textAlign = 'left'; ctx.fillStyle = ink; if (v.title) { ctx.font = `bold ${Math.round(14 * fz)}px Arial`; ctx.fillText(v.title, 12, 20 * fz); }
    if (v.sub) { ctx.font = `${Math.round(11 * fz)}px Arial`; ctx.fillStyle = v.light === false ? '#aab4c3' : '#555'; ctx.fillText(v.sub, 12, 38 * fz); }
    // colour bar for |u| or legend
    if (d && umax > 0) { const w = Math.min(220 * fz, W * 0.4), x = W - w - 14, y = H - 30 * fz; for (let i = 0; i < w; i++) { ctx.fillStyle = pal(i / w); ctx.fillRect(x + i, y, 1, 9 * fz); }
      ctx.font = `${Math.round(10 * fz)}px Arial`; ctx.fillStyle = ink; ctx.textAlign = 'left'; ctx.fillText('0', x, y + 22 * fz); ctx.textAlign = 'right'; ctx.fillText(v.uLabel || ('|u| max ' + (+umax.toPrecision(3))), x + w, y + 22 * fz); }
    if (v.diag && dmax > 0) { ctx.font = `${Math.round(11 * fz)}px Arial`; ctx.fillStyle = ink; ctx.textAlign = 'right'; ctx.fillText(`max |${v.diag.name || ''}| = ${(+dmax.toPrecision(4))} ${v.diag.unit || ''}`, W - 14, H - 14); }
    if (v.legend) { let x = 12; ctx.font = `${Math.round(10.5 * fz)}px Arial`; ctx.textAlign = 'left'; v.legend.forEach(l => { ctx.fillStyle = l[0]; ctx.beginPath(); ctx.arc(x + 5 * fz, H - 18 * fz, 5 * fz, 0, 7); ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 0.6; ctx.stroke(); ctx.fillStyle = ink; ctx.fillText(l[1], x + 14 * fz, H - 14 * fz); x += 22 * fz + ctx.measureText(l[1]).width; }); }
    const pts = {}; tags.forEach(t => { pts[t] = S2(pos(t)); });
    ctx.restore(); return { pts, k };
  };
  // scale so that the largest displacement is 8 % of the model size
  V.autoScale = (S, d) => { let m = 0; Object.values(d || {}).forEach(u => { m = Math.max(m, Math.hypot(u[0], u[1], u[2])); }); return m > 0 ? 0.08 * S.size / m : 0; };

  // composite PNG: panels of views, cols per row (browser only)
  V.png = (S, views, o = {}) => {
    if (typeof document === 'undefined' || !S || !views.length) return null;
    const cols = Math.min(o.cols || 3, views.length), rows = Math.ceil(views.length / cols), pw = o.pw || (cols === 1 ? 1500 : cols === 2 ? 800 : 620), ph = o.ph || Math.round(pw * 0.78);
    const cv = document.createElement('canvas'); cv.width = cols * pw; cv.height = rows * ph; const g = cv.getContext('2d'); if (!g) return null;
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
    views.forEach((v, i) => { g.save(); g.translate((i % cols) * pw, Math.floor(i / cols) * ph); g.beginPath(); g.rect(0, 0, pw, ph); g.clip();
      try { V.draw(g, pw, ph, S, Object.assign({ light: true, fs: o.fs || pw / 330 }, v)); } catch (e) { /* skip a bad panel */ } g.strokeStyle = '#c9d1db'; g.lineWidth = 1; g.strokeRect(0.5, 0.5, pw - 1, ph - 1); g.restore(); });
    try { return cv.toDataURL('image/png'); } catch (e) { return null; }
  };

  // ---------- runtime of the HTML report (self-contained; gets DATA and draw) ----------
  V.runtime = function runtime(D, draw) {
    const $ = (s, r) => (r || document).querySelectorAll(s);
    const tip = document.createElement('div'); tip.className = 'tip'; document.body.appendChild(tip);
    const showTip = (x, y, html) => { tip.innerHTML = html; tip.style.display = 'block'; tip.style.left = (x + 14) + 'px'; tip.style.top = (y + 12) + 'px'; };
    const hideTip = () => { tip.style.display = 'none'; };
    const fmt = (x) => (x === 0 ? '0' : Math.abs(x) >= 1000 || Math.abs(x) < 0.001 ? x.toExponential(3) : (+x.toPrecision(4)).toString());
    // 3D viewers
    $('.v3d').forEach(box => {
      const F = D.figs[box.dataset.id]; if (!F) return; const S = D.S;
      const st = { i: 0, az: -0.6, el: 0.45, zoom: 1, px: 0, py: 0, anim: !!F.anim, amp: 1, t0: performance.now(), drag: null, hit: null, dsc: 1 };
      const bar = document.createElement('div'); bar.className = 'vbar';
      const btns = F.views.map((v, i) => { const b = document.createElement('button'); b.textContent = v.label; b.onclick = () => { st.i = i; btns.forEach((x, j) => x.classList.toggle('on', j === i)); paint(); }; bar.appendChild(b); return b; });
      btns[0] && btns[0].classList.add('on');
      const ctl = document.createElement('div'); ctl.className = 'vctl';
      const mk = (html) => { const s = document.createElement('label'); s.innerHTML = html; ctl.appendChild(s); return s; };
      if (F.anim) { const a = mk('<input type="checkbox" checked> animate'); a.querySelector('input').onchange = (e) => { st.anim = e.target.checked; paint(); }; }
      if (F.scale) { const a = mk('scale <input type="range" min="0.2" max="4" step="0.1" value="1">'); a.querySelector('input').oninput = (e) => { st.amp = +e.target.value; st.dsc = +e.target.value; paint(); }; }
      const rs = document.createElement('button'); rs.textContent = 'Reset view'; rs.onclick = () => { Object.assign(st, { az: -0.6, el: 0.45, zoom: 1, px: 0, py: 0 }); paint(); }; ctl.appendChild(rs);
      [['3D', -0.6, 0.45], ['X–Z', 0, 0], ['Y–Z', -Math.PI / 2, 0], ['Plan', 0, Math.PI / 2 - 1e-3]].forEach(([n, a, e]) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { Object.assign(st, { az: a, el: e, zoom: 1, px: 0, py: 0 }); paint(); }; ctl.appendChild(b); });
      const hint = document.createElement('span'); hint.className = 'hint'; hint.textContent = 'drag: rotate · shift/right-drag: pan · wheel: zoom · hover: values'; ctl.appendChild(hint);
      const cv = document.createElement('canvas'); box.append(bar, cv, ctl); const g = cv.getContext('2d'); let last = null, raf = 0;
      const size = () => { const w = box.clientWidth || 700, h = Math.round(Math.min(560, Math.max(320, w * 0.62))), r = window.devicePixelRatio || 1; cv.width = w * r; cv.height = h * r; cv.style.width = w + 'px'; cv.style.height = h + 'px'; return [w, h, r]; };
      let dim = size();
      const paint = () => { const v = F.views[st.i] || {}, ph = st.anim && v.d ? Math.sin((performance.now() - st.t0) / 1000 * Math.PI * 1.1) : 1;
        g.setTransform(dim[2], 0, 0, dim[2], 0, 0);
        const diag = v.diag ? Object.assign({}, v.diag, { dsc: st.dsc }) : null;
        last = draw(g, dim[0], dim[1], S, Object.assign({}, v, { az: st.az, el: st.el, zoom: st.zoom, px: st.px, py: st.py, ph, sc: (v.sc || 0) * st.amp, diag }));
        if (st.anim && v.d && !raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); };
      cv.addEventListener('contextmenu', e => e.preventDefault());
      cv.addEventListener('mousedown', e => { st.drag = { x: e.clientX, y: e.clientY, pan: e.shiftKey || e.button !== 0 }; });
      window.addEventListener('mouseup', () => { st.drag = null; });
      cv.addEventListener('mousemove', e => { const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
        if (st.drag) { const dx = e.clientX - st.drag.x, dy = e.clientY - st.drag.y; st.drag.x = e.clientX; st.drag.y = e.clientY; hideTip();
          if (st.drag.pan) { st.px += dx; st.py += dy; } else { st.az -= dx * 0.008; st.el = Math.max(-1.55, Math.min(1.55, st.el + dy * 0.008)); } paint(); return; }
        if (!last) return; let best = null, bd = 64; Object.entries(last.pts).forEach(([t, p]) => { const dd = (p[0] - mx) ** 2 + (p[1] - my) ** 2; if (dd < bd) { bd = dd; best = t; } });
        if (!best) return hideTip(); const v = F.views[st.i] || {}, p = S.N[best], u = v.d && v.d[best];
        showTip(e.clientX, e.clientY, `<b>Joint ${best}</b><br>x, y, z = ${p.map(x => (+x.toFixed(3))).join(', ')} m` + (u ? `<br>${v.uName || 'u'}: ${u.map(fmt).join(', ')}${v.uUnit ? ' ' + v.uUnit : ''}` : '')); });
      cv.addEventListener('mouseleave', hideTip);
      cv.addEventListener('wheel', e => { e.preventDefault(); st.zoom *= e.deltaY < 0 ? 1.12 : 1 / 1.12; paint(); }, { passive: false });
      window.addEventListener('resize', () => { dim = size(); paint(); });
      window.addEventListener('beforeprint', () => { st.anim = false; paint(); });
      paint();
    });
    // interactive charts (SVG)
    const NS = 'http://www.w3.org/2000/svg', col = ['#1663c7', '#d9480f', '#2b8a3e', '#7048e8', '#c2255c', '#495057', '#0b7285', '#e67700'];
    const el = (n, a, p) => { const e = document.createElementNS(NS, n); Object.entries(a || {}).forEach(([k, v]) => e.setAttribute(k, v)); if (p) p.appendChild(e); return e; };
    const ticks = (a, b) => { const s = Math.pow(10, Math.floor(Math.log10((b - a) / 5 || 1))), m = [1, 2, 5, 10].find(k => (b - a) / (s * k) <= 7) * s, o = []; for (let v = Math.ceil(a / m) * m; v <= b + 1e-9 * m; v += m) o.push(+v.toPrecision(6)); return o; };
    $('.ich').forEach(box => {
      const C = D.charts[box.dataset.id]; if (!C) return; const W = 760, H = 430, pd = { l: 70, r: 18, t: 18, b: 50 };
      const all = C.series.flatMap(s => s.x.map((x, i) => [x, s.y[i]])).filter(p => isFinite(p[0]) && isFinite(p[1])); if (!all.length) return;
      const full = [Math.min(0, ...all.map(p => p[0])), Math.max(...all.map(p => p[0])) * 1.04, Math.min(0, ...all.map(p => p[1])), Math.max(...all.map(p => p[1])) * 1.05];
      if (full[1] <= full[0]) full[1] = full[0] + 1; if (full[3] <= full[2]) full[3] = full[2] + 1;
      let vw = full.slice(); const off = new Set();
      const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart' }); box.appendChild(svg);
      const leg = document.createElement('div'); leg.className = 'legend'; box.appendChild(leg);
      C.series.forEach((s, k) => { const b = document.createElement('span'); b.innerHTML = `<i style="background:${s.color || col[k % col.length]}"></i>${s.name || 'series ' + (k + 1)}`; b.onclick = () => { off.has(k) ? off.delete(k) : off.add(k); b.classList.toggle('off'); paint(); }; leg.appendChild(b); });
      const X = x => pd.l + (x - vw[0]) / (vw[1] - vw[0]) * (W - pd.l - pd.r), Y = y => H - pd.b - (y - vw[2]) / (vw[3] - vw[2]) * (H - pd.t - pd.b);
      const Xi = px => vw[0] + (px - pd.l) / (W - pd.l - pd.r) * (vw[1] - vw[0]), Yi = py => vw[2] + (H - pd.b - py) / (H - pd.t - pd.b) * (vw[3] - vw[2]);
      let hov = null;
      const paint = () => { svg.innerHTML = ''; el('rect', { x: 0, y: 0, width: W, height: H, fill: '#fff' }, svg);
        ticks(vw[0], vw[1]).forEach(v => { el('line', { x1: X(v), x2: X(v), y1: pd.t, y2: H - pd.b, stroke: '#e1e5eb' }, svg); el('text', { x: X(v), y: H - pd.b + 17, 'text-anchor': 'middle', class: 'tk' }, svg).textContent = v; });
        ticks(vw[2], vw[3]).forEach(v => { el('line', { x1: pd.l, x2: W - pd.r, y1: Y(v), y2: Y(v), stroke: '#e1e5eb' }, svg); el('text', { x: pd.l - 6, y: Y(v) + 4, 'text-anchor': 'end', class: 'tk' }, svg).textContent = v; });
        el('rect', { x: pd.l, y: pd.t, width: W - pd.l - pd.r, height: H - pd.t - pd.b, fill: 'none', stroke: '#444' }, svg);
        el('text', { x: (pd.l + W - pd.r) / 2, y: H - 12, 'text-anchor': 'middle', class: 'ax' }, svg).textContent = C.xl || '';
        el('text', { x: 16, y: (pd.t + H - pd.b) / 2, 'text-anchor': 'middle', class: 'ax', transform: `rotate(-90 16 ${(pd.t + H - pd.b) / 2})` }, svg).textContent = C.yl || '';
        const clip = el('clipPath', { id: 'c' + box.dataset.id }, el('defs', {}, svg)); el('rect', { x: pd.l, y: pd.t, width: W - pd.l - pd.r, height: H - pd.t - pd.b }, clip);
        const gg = el('g', { 'clip-path': `url(#c${box.dataset.id})` }, svg);
        C.series.forEach((s, k) => { if (off.has(k)) return; const c = s.color || col[k % col.length];
          el('polyline', { points: s.x.map((x, i) => `${X(x).toFixed(1)},${Y(s.y[i]).toFixed(1)}`).join(' '), fill: 'none', stroke: c, 'stroke-width': s.width || 2.2, 'stroke-dasharray': s.dash ? s.dash.join(',') : '' }, gg);
          if (s.mark || s.x.length <= 40) s.x.forEach((x, i) => el('circle', { cx: X(x), cy: Y(s.y[i]), r: 2.8, fill: c }, gg)); });
        if (hov) { el('circle', { cx: X(hov[1]), cy: Y(hov[2]), r: 5.5, fill: 'none', stroke: '#111', 'stroke-width': 1.5 }, svg); el('line', { x1: X(hov[1]), x2: X(hov[1]), y1: pd.t, y2: H - pd.b, stroke: '#888', 'stroke-dasharray': '3,3' }, svg); el('line', { x1: pd.l, x2: W - pd.r, y1: Y(hov[2]), y2: Y(hov[2]), stroke: '#888', 'stroke-dasharray': '3,3' }, svg); } };
      const loc = (e) => { const r = svg.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
      let drag = null;
      svg.addEventListener('mousemove', e => { const [mx, my] = loc(e);
        if (drag) { const dx = Xi(drag[0]) - Xi(mx), dy = Yi(drag[1]) - Yi(my); vw = [vw[0] + dx, vw[1] + dx, vw[2] + dy, vw[3] + dy]; drag = [mx, my]; paint(); return; }
        let best = null, bd = 900; C.series.forEach((s, k) => { if (off.has(k)) return; s.x.forEach((x, i) => { const dd = (X(x) - mx) ** 2 + (Y(s.y[i]) - my) ** 2; if (dd < bd) { bd = dd; best = [k, x, s.y[i]]; } }); });
        hov = best; paint(); if (best) { const s = C.series[best[0]]; showTip(e.clientX, e.clientY, `<b>${s.name || ''}</b><br>${C.xs || 'x'} = ${fmt(best[1])}<br>${C.ys || 'y'} = ${fmt(best[2])}${s.tips && s.tips[s.x.indexOf(best[1])] ? '<br>' + s.tips[s.x.indexOf(best[1])] : ''}`); } else hideTip(); });
      svg.addEventListener('mouseleave', () => { hov = null; drag = null; hideTip(); paint(); });
      svg.addEventListener('mousedown', e => { drag = loc(e); }); window.addEventListener('mouseup', () => { drag = null; });
      svg.addEventListener('wheel', e => { e.preventDefault(); const [mx, my] = loc(e), f = e.deltaY < 0 ? 0.8 : 1.25, cx = Xi(mx), cy = Yi(my); vw = [cx + (vw[0] - cx) * f, cx + (vw[1] - cx) * f, cy + (vw[2] - cy) * f, cy + (vw[3] - cy) * f]; paint(); }, { passive: false });
      svg.addEventListener('dblclick', () => { vw = full.slice(); paint(); });
      paint();
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
