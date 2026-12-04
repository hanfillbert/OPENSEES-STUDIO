/* OpenSees Studio — post-processor in the style of ATENA: banded contours with a stepped legend, crack patterns,
   rebar yield / concrete crushing markers, principal vectors, load-step slider with monitors, tables and charts */
(function (G) {
  const OS = G.OS, h = OS.h, $ = OS.$;
  const A = () => OS.App;
  const COMP = ['N', 'V2', 'V3', 'T', 'M2', 'M3'];
  const COMP_LBL = { N: 'Axial N (kN)', V2: 'Shear V2 (kN)', V3: 'Shear V3 (kN)', T: 'Torsion T (kNm)', M2: 'Moment M2 (kNm)', M3: 'Moment M3 (kNm)' };
  const LOBATTO = { 2: [0, 1], 3: [0, 0.5, 1], 4: [0, 0.2764, 0.7236, 1], 5: [0, 0.1727, 0.5, 0.8273, 1], 6: [0, 0.1175, 0.3574, 0.6426, 0.8825, 1], 7: [0, 0.0849, 0.2656, 0.5, 0.7344, 0.9151, 1] };
  const QS = [
    ['Utot', 'Displacement', '|U| total', 'mm', 'node'], ['Ux', 'Displacement', 'Ux', 'mm', 'node'], ['Uy', 'Displacement', 'Uy', 'mm', 'node'], ['Uz', 'Displacement', 'Uz', 'mm', 'node'],
    ['S1', 'Shell — stress', 'Max principal σ1 (critical face)', 'MPa', 'shell'], ['S2', 'Shell — stress', 'Min principal σ2 (compression)', 'MPa', 'shell'],
    ['Sxx', 'Shell — stress', 'Membrane σxx', 'MPa', 'shell'], ['Syy', 'Shell — stress', 'Membrane σyy', 'MPa', 'shell'], ['Sxy', 'Shell — stress', 'Membrane τxy', 'MPa', 'shell'],
    ['N11', 'Shell — forces', 'N11', 'kN/m', 'shell'], ['N22', 'Shell — forces', 'N22', 'kN/m', 'shell'], ['N12', 'Shell — forces', 'N12', 'kN/m', 'shell'],
    ['M11', 'Shell — forces', 'M11', 'kNm/m', 'shell'], ['M22', 'Shell — forces', 'M22', 'kNm/m', 'shell'], ['M12', 'Shell — forces', 'M12', 'kNm/m', 'shell'],
    ['E1', 'Shell — strain & cracking', 'Max principal ε1', '‰', 'shell'], ['W', 'Shell — strain & cracking', 'Crack width (estimate)', 'mm', 'shell'],
    ['CrR', 'Damage levels', 'Shell: cracking ε1/εcr (25/50/80% · cracked)', '', 'shell', [0.25, 0.5, 0.8, 1], ['< 25% εcr', '25–50% εcr', '50–80% εcr', '80–100% εcr', 'Already cracked']],
    ['YR', 'Damage levels', 'Shell: rebar tensile yield εs/εy (25/50/80% · yielded)', '', 'shell', [0.25, 0.5, 0.8, 1], ['< 25% εy', '25–50% εy', '50–80% εy', '80–100% εy', 'Already yielded']],
    ['FCrR', 'Damage levels', 'Frame: concrete cracking ε/εcr', '', 'frame', [0.25, 0.5, 0.8, 1], ['< 25% εcr', '25–50% εcr', '50–80% εcr', '80–100% εcr', 'Already cracked']],
    ['FYR', 'Damage levels', 'Frame: rebar yield εs/εy', '', 'frame', [0.25, 0.5, 0.8, 1], ['< 25% εy', '25–50% εy', '50–80% εy', '80–100% εy', 'Already yielded']],
    ['A41', 'Damage levels', 'Frame: ASCE 41 acceptance per member (target level of Design › ASCE 41)', '', 'frameA41', [1, 2, 3], ['OK — elastic or ≤ IO', 'OK — inelastic', 'NG — flexure (θp > target)', 'NG — shear / axial / joint']],
    ['PADI', 'Damage levels', 'Frame: Park–Ang damage index per member', '', 'framePA', [0.1, 0.25, 0.4, 1], ['None (< 0.1)', 'Slight (0.1–0.25)', 'Moderate (0.25–0.4)', 'Severe (0.4–1)', 'Collapse (≥ 1)']],
    ['DCP', 'Damage levels', 'Frame: design D/C vs nonlinear status', '', 'frameDC', [1, 2, 3, 4], ['Consistent: D/C ≤ 1, ≤ IO', 'D/C > 1, ≤ IO', 'Consistent: D/C > 1, ≥ LS', 'Mismatch: D/C ≤ 1, LS', 'Mismatch: D/C ≤ 1, ≥ CP']],
    ['FcT', 'Frame — fibers', 'Max concrete tensile strain', '‰', 'frame'], ['FcC', 'Frame — fibers', 'Min concrete compressive strain', '‰', 'frame'],
    ['FsT', 'Frame — fibers', 'Max rebar/steel strain', '‰', 'frame'], ['FsR', 'Frame — fibers', 'Yield ratio εs/εy', '', 'frame'],
    ['SgT', 'Frame — stress (elastic estimate)', 'Max tension σ = N/A + |M3|/S3 + |M2|/S2', 'MPa', 'frameF'], ['SgC', 'Frame — stress (elastic estimate)', 'Max compression σ = N/A − |M3|/S3 − |M2|/S2', 'MPa', 'frameF'],
    ['fN', 'Frame — forces', 'Axial N (+ tension)', 'kN', 'frameF'], ['fV2', 'Frame — forces', 'Shear V2', 'kN', 'frameF'], ['fV3', 'Frame — forces', 'Shear V3', 'kN', 'frameF'],
    ['fT', 'Frame — forces', 'Torsion T', 'kNm', 'frameF'], ['fM2', 'Frame — forces', 'Moment M2', 'kNm', 'frameF'], ['fM3', 'Frame — forces', 'Moment M3', 'kNm', 'frameF'],
  ].map(([id, g, lbl, unit, on, lv, lvl]) => ({ id, g, lbl, unit, on, lv, lvl }));
  const QM = Object.fromEntries(QS.map(q => [q.id, q]));
  const PAL = {
    atena: [[0, [0, 0, 160]], [0.15, [0, 60, 255]], [0.35, [0, 200, 255]], [0.5, [0, 220, 90]], [0.65, [200, 240, 0]], [0.8, [255, 170, 0]], [1, [220, 0, 0]]],
    diverging: [[0, [33, 76, 180]], [0.5, [245, 245, 245]], [1, [190, 30, 45]]],
    grey: [[0, [235, 235, 235]], [1, [40, 40, 40]]],
    damage: [[0, [225, 230, 236]], [0.2, [225, 230, 236]], [0.2001, [90, 170, 255]], [0.4, [90, 170, 255]], [0.4001, [250, 215, 40]], [0.6, [250, 215, 40]], [0.6001, [255, 140, 0]], [0.8, [255, 140, 0]], [0.8001, [215, 20, 30]], [1, [215, 20, 30]]],
  };
  const pcol = (pal, t, a = 1) => { const S = PAL[pal] || PAL.atena; t = Math.max(0, Math.min(1, t)); let i = 0; while (i < S.length - 2 && t > S[i + 1][0]) i++; const [t0, c0] = S[i], [t1, c1] = S[i + 1]; const u = (t - t0) / ((t1 - t0) || 1); const c = c0.map((v, k) => Math.round(v + (c1[k] - v) * u)); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; };

  const P = OS.Post = {
    R: null, charts: [], dockTab: 'charts', picked: null, cache: {},
    st: { key: null, src: 'cases', mode: 'contour', q: 'Utot', comp: 'M3', side: 'max', step: -1, scale: 0, auto: true, deformed: true, mesh: true, cracks: true, crackMin: 0.0, yieldMk: true, hinges: true, hingeAll: false, hingeEnv: false, vectors: false, minmax: true,
      bands: 12, rangeMode: 'auto', vmin: 0, vmax: 1, smooth: true, pal: 'atena', bg: 'light', vis: { Column: true, Beam: true, Brace: true, Slab: true, Wall: true }, zlo: 0, zhi: 1e9, modeNo: 1, anim: false, play: false, monitor: true, diagScale: 1, labels: true },
    load(R) {
      this.R = R; this.nst = R.nst || 5; this.cache = {}; this.picked = null;
      this.coord = {}; R.model.nodes.forEach(([t, x, y, z]) => { this.coord[t] = [x, y, z]; });
      this.fr = R.model.frames; this.sh = R.model.shells.filter(s => s.tag); this.shM = R.model.shells.filter(s => !s.tag); this.lk = R.model.links || [];
      this.sp = R.model.secPost || {}; this.shInfo = R.model.shellInfo || {}; this.fnp = R.model.fiberNp || {};
      this.mv = R.model.mvlem || []; this.inf = R.model.infills || []; this.hg = R.model.hinges || []; this.frTag = new Map(this.fr.map(f => [f.tag, f])); this.hgOf = new Map(); this.hg.forEach((g, i) => { const a = this.hgOf.get(g.ele) || []; a.push(i); this.hgOf.set(g.ele, a); });
      const ord = R.model.order || {}; this.ord = { nodes: ord.nodes || [], shells: ord.shells || [], fibers: ord.fibers || [], frames: ord.frames || [] };
      this.ordIdx = {}; ['nodes', 'shells', 'fibers'].forEach(k => { const m = new Map(); this.ord[k].forEach((t, i) => m.set(t, i)); this.ordIdx[k] = m; });
      this.fibOff = new Map(); let off = 0; this.ord.fibers.forEach(t => { this.fibOff.set(t, off); off += 6 * (this.fnp[t] || 5); });
      this.shAxes = {}; this.sh.forEach(s => { this.shAxes[s.tag] = this.axesOf(s.nodes.map(t => this.coord[t])); });
      const v = Object.values(this.coord); const lo = [0, 1, 2].map(k => Math.min(...v.map(p => p[k]))), hi = [0, 1, 2].map(k => Math.max(...v.map(p => p[k])));
      this.size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1; this.zmin = lo[2]; this.zmax = hi[2];
      const st = this.st; st.zlo = this.zmin - 1; st.zhi = this.zmax + 1;
      const all = this.allKeys(); const first = all.find(k => this.res(k) && (this.res(k).snaps || this.res(k).disp)) || all[0];
      if (first) { st.key = first.k; st.src = first.src; }
      st.step = -1; st.mode = this.res() && this.res().modes && !this.res().disp ? 'mode' : 'contour';
      this.charts = []; this.autoCharts();
    },
    axesOf(c) { const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nz = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); }; const n = nz(c.length === 4 ? cr(sub(c[2], c[0]), sub(c[3], c[1])) : cr(sub(c[1], c[0]), sub(c[2], c[0]))); const e1 = nz(sub(c[1], c[0])); return { e1, e2: cr(n, e1), n }; },
    allKeys() { const R = this.R; if (!R) return []; return [...Object.keys(R.cases).map(k => ({ k, src: 'cases' })), ...Object.keys(R.combos || {}).map(k => ({ k, src: 'combos' }))]; },
    res(o) { o = o || { k: this.st.key, src: this.st.src }; return this.R && this.R[o.src] && this.R[o.src][o.k]; },
    cur() { return this.res(); },
    setCase(k) { const it = this.allKeys().find(x => x.k === k); if (!it) return; const st = this.st; st.key = k; st.src = it.src; st.step = -1; st.play = false; const r = this.cur(); if (r && r.modes) st.mode = 'mode'; else if (st.mode === 'mode') st.mode = 'contour'; st.auto = true; this.cache = {}; this.refresh(); this.stepBar(); },
    // ---------- data for the current case / side / step ----------
    stepsOf(r) { return (r && r.snaps) ? r.snaps.length : 0; },
    data() {
      const st = this.st, r = this.cur(); if (!r) return null;
      const key = `${st.src}|${st.key}|${st.side}|${st.step}|${st.tw || 0}|${st.mode}|${st.modeNo}`; if (this.cache.key === key) return this.cache.d;
      const d = { disp: new Map(), shell: new Map(), fib: new Map(), forces: null, label: '' };
      if (st.mode === 'mode' && r.modes) { const md = r.modes[st.modeNo - 1]; if (md) Object.entries(md.shape).forEach(([t, v]) => d.disp.set(+t, v)); d.label = md ? `Mode ${md.mode} · T = ${md.T.toFixed(4)} s` : ''; }
      else if (st.step >= 0 && r.snaps && r.snaps[st.step]) {
        // smooth playback / video: st.tw (0..1) blends the displacements towards the next stored step;
        // the other quantities (forces, hinges, fibers, cracks) are taken from the nearest stored step
        const O = this.ord, tw = st.tw > 0 && r.snaps[st.step + 1] ? st.tw : 0, s0 = r.snaps[st.step], s1 = tw ? r.snaps[st.step + 1] : s0;
        const sn = tw >= 0.5 ? s1 : s0, lerp = (a, b) => a + (b - a) * tw;
        O.nodes.forEach((t, i) => d.disp.set(t, [lerp(s0.disp[3 * i], s1.disp[3 * i]), lerp(s0.disp[3 * i + 1], s1.disp[3 * i + 1]), lerp(s0.disp[3 * i + 2], s1.disp[3 * i + 2])]));
        const sw = O.shells.length ? Math.round(sn.shell.length / O.shells.length) : 10;
        O.shells.forEach((t, i) => { const a = sn.shell.slice(sw * i, sw * i + sw); d.shell.set(t, { N: a.slice(0, 3), M: a.slice(3, 6), ep: [a[6], a[7]], th: [a[8], a[9]], es: sw > 10 ? a[10] : null }); });
        d.hp = sn.hp || null; d.inf = sn.inf || null; d.mv = sn.mv || null;
        if (sn.frc && sn.frc.length && O.frames.length) { const nn = 6 * this.nst; d.forces = {}; O.frames.forEach((t, i) => { d.forces[t] = sn.frc.slice(nn * i, nn * i + nn); }); } // internal forces at this step
        O.fibers.forEach(t => { const o = this.fibOff.get(t), n = 6 * (this.fnp[t] || 5); d.fib.set(t, sn.fib.slice(o, o + n)); });
        d.label = `Step ${tw ? Math.round(lerp(s0.step, s1.step)) : sn.step} · ${r.mon ? r.mon.xname : 'x'} = ${OS.fmt(tw ? lerp(s0.x, s1.x) : sn.x)}`;
      } else {
        const side = st.side === 'env' ? 'max' : st.side;
        const pick = (o) => o ? (o[side] || o.max) : null;
        const dd = pick(r.disp); if (dd) Object.entries(dd).forEach(([t, v]) => d.disp.set(+t, v));
        const ss = pick(r.shell); if (ss) Object.entries(ss).forEach(([t, a]) => d.shell.set(+t, this.shellFrom16(a, +t)));
        if (r.fib && st.src === 'cases') Object.entries(r.fib).forEach(([t, a]) => d.fib.set(+t, a));
        d.mv = r.mvlem || null;
        d.inf = (st.hingeEnv || st.side === 'env') && r.infMin ? r.infMin : (r.snaps && r.snaps.length && r.snaps[r.snaps.length - 1].inf) || r.inf || null;
        d.hp = (st.hingeEnv || st.side === 'env') && r.hingeMax ? r.hingeMax : (r.snaps && r.snaps.length && r.snaps[r.snaps.length - 1].hp) || r.hinge || null;
        d.forces = st.side === 'env' && r.forcesEnv ? r.forcesEnv : pick(r.forces);
        d.label = r.snaps ? 'Final state' : (r.type === 'env' && r.disp && r.disp.min ? (side === 'max' ? 'Max values' : 'Min values') : '');
      }
      this.cache = { key, d }; return d;
    },
    shellFrom16(a, tag) {
      const t = (this.shInfo[tag] || {}).t || 0.2, ep = [], th = [];
      [t / 2, -t / 2].forEach(z => { const ex = a[8] + z * a[11], ey = a[9] + z * a[12], g = a[10] + z * a[13]; ep.push((ex + ey) / 2 + Math.hypot((ex - ey) / 2, g / 2)); th.push(0.5 * Math.atan2(g, ex - ey)); });
      const zc = Math.max(0, t / 2 - 0.04); let es = -1e9; [zc, -zc].forEach(z => { es = Math.max(es, a[8] + z * a[11], a[9] + z * a[12]); });
      return { N: a.slice(0, 3), M: a.slice(3, 6), Q: a.slice(6, 8), ep, th, es };
    },
    shellStress(sd, tag) { // principal stresses on both faces (MPa) and angle
      const t = (this.shInfo[tag] || {}).t || 0.2, out = [];
      [t / 2, -t / 2].forEach(z => { const sx = (sd.N[0] / t + 12 * sd.M[0] * z / t ** 3) / 1000, sy = (sd.N[1] / t + 12 * sd.M[1] * z / t ** 3) / 1000, sxy = (sd.N[2] / t + 12 * sd.M[2] * z / t ** 3) / 1000; const c = (sx + sy) / 2, R = Math.hypot((sx - sy) / 2, sxy); out.push({ s1: c + R, s2: c - R, th: 0.5 * Math.atan2(2 * sxy, sx - sy) }); });
      return out;
    },
    shellVal(id, sd, tag) {
      if (!sd) return null; const inf = this.shInfo[tag] || {}, t = inf.t || 0.2;
      switch (id) {
        case 'S1': { const f = this.shellStress(sd, tag); return Math.max(f[0].s1, f[1].s1); }
        case 'S2': { const f = this.shellStress(sd, tag); return Math.min(f[0].s2, f[1].s2); }
        case 'Sxx': return sd.N[0] / t / 1000; case 'Syy': return sd.N[1] / t / 1000; case 'Sxy': return sd.N[2] / t / 1000;
        case 'N11': return sd.N[0]; case 'N22': return sd.N[1]; case 'N12': return sd.N[2]; case 'M11': return sd.M[0]; case 'M22': return sd.M[1]; case 'M12': return sd.M[2];
        case 'E1': return Math.max(...sd.ep) * 1000;
        case 'CrR': { const ecr = (inf.ft || 3000) / (inf.E || 3e7); return Math.max(...sd.ep) / ecr; }
        case 'YR': { if (sd.es == null) return null; const ey = (inf.fy || 4.2e5) / (inf.Es || 2e8); return Math.max(0, sd.es) / ey; }
        case 'W': { const ecr = (inf.ft || 3000) / (inf.E || 3e7); return Math.max(0, Math.max(...sd.ep) - ecr) * (inf.Le || 0.5) * 1000; }
      }
      return null;
    },
    // frame stations: [{x: 0..1, f: [e+y, e-y, e+z, e-z, esMax, esMin]}]
    frameStations(fr, d) {
      const sp = this.sp[fr.sec] || {}; const fb = d.fib.get(fr.tag);
      if (fb) { const np = this.fnp[fr.tag] || 5, xs = LOBATTO[np] || Array.from({ length: np }, (_, k) => k / (np - 1)); return xs.map((x, k) => ({ x, f: fb.slice(6 * k, 6 * k + 6) })); }
      if (!d.forces || !d.forces[fr.tag] || !sp.A) return null;
      const F = d.forces[fr.tag], n = this.nst, E = sp.mat === 'Concrete' ? sp.E : (sp.Es || sp.E);
      return Array.from({ length: n }, (_, k) => {
        const N = F[k], M2 = F[4 * n + k], M3 = F[5 * n + k];
        const a = N / sp.A, by = sp.I3 ? M3 * sp.hy / sp.I3 : 0, bz = sp.I2 ? M2 * sp.bz / sp.I2 : 0;
        const fc = [(a - by) / E, (a + by) / E, (a + bz) / E, (a - bz) / E];
        return { x: k / (n - 1), f: [...fc, Math.max(...fc), Math.min(...fc)] };
      });
    },
    frameVal(id, s, fr) {
      const sp = this.sp[fr.sec] || {}; const f = s.f;
      if (id === 'FcT') return Math.max(f[0], f[1], f[2], f[3]) * 1000;
      if (id === 'FcC') return Math.min(f[0], f[1], f[2], f[3]) * 1000;
      if (id === 'FsT') return f[4] * 1000;
      if (id === 'FCrR') { if (sp.mat !== 'Concrete') return 0; const ecr = (sp.ft || 3000) / (sp.E || 3e7); return Math.max(f[0], f[1], f[2], f[3]) / ecr; }
      if (id === 'FYR') { const ey = (sp.fy || 4.2e5) / (sp.Es || 2e8); return Math.max(0, f[4]) / ey; }
      if (id === 'FsR') { const ey = (sp.fy || 4.2e5) / (sp.Es || 2e8); return Math.max(Math.abs(f[4]), Math.abs(f[5])) / ey; }
      return null;
    },
    nodeVal(id, t, d) { const v = d.disp.get(t); if (!v) return null; const s = this.st.mode === 'mode' ? 1 : 1000; return id === 'Ux' ? v[0] * s : id === 'Uy' ? v[1] * s : id === 'Uz' ? v[2] * s : Math.hypot(v[0], v[1], v[2]) * s; },
    visible(kind, pts) { const st = this.st; if (st.vis[kind] === false) return false; return pts.every(p => p[2] >= st.zlo - 1e-6 && p[2] <= st.zhi + 1e-6); },
    // ---------- scalar field for the current quantity ----------
    field(d) {
      const st = this.st, q = QM[st.q] || QM.Utot; const fkey = this.cache.key + '|' + st.q + '|' + JSON.stringify(st.vis) + st.zlo + st.zhi + st.smooth;
      if (this.cache.fkey === fkey) return this.cache.field;
      const F = { q, node: new Map(), ele: new Map(), frame: new Map(), min: Infinity, max: -Infinity, minAt: null, maxAt: null };
      const upd = (v, p) => { if (v == null || !isFinite(v)) return; if (v < F.min) { F.min = v; F.minAt = p; } if (v > F.max) { F.max = v; F.maxAt = p; } };
      const C = this.coord;
      if (q.on === 'node') {
        d.disp.forEach((_, t) => { const v = this.nodeVal(q.id, t, d); F.node.set(t, v); });
        this.sh.forEach(s => { const ps = s.nodes.map(t => C[t]); if (this.visible(s.kind, ps)) s.nodes.forEach(t => upd(F.node.get(t), C[t])); });
        this.fr.forEach(f => { const ps = [C[f.i], C[f.j]]; if (this.visible(f.kind, ps)) { upd(F.node.get(f.i), C[f.i]); upd(F.node.get(f.j), C[f.j]); } });
      } else if (q.on === 'shell') {
        const acc = new Map();
        this.sh.forEach(s => { const v = this.shellVal(q.id, d.shell.get(s.tag), s.tag); if (v == null) return; F.ele.set(s.tag, v); const ps = s.nodes.map(t => C[t]); if (!this.visible(s.kind, ps)) return; upd(v, ps.reduce((a, p) => a.map((x, k) => x + p[k] / ps.length), [0, 0, 0])); s.nodes.forEach(t => { const a = acc.get(t) || [0, 0]; a[0] += v; a[1]++; acc.set(t, a); }); });
        acc.forEach((a, t) => F.node.set(t, a[0] / a[1]));
      } else if (q.on === 'frameA41') { // per object: ASCE 41-17 member acceptance (OS.A41), category value 0.5 … 3.5
        let m = new Map(); try { m = OS.A41 ? OS.A41.byTag(OS.App.M, this.R, st.key) : m; } catch (e) { m = new Map(); }
        this.fr.forEach(f => { const v = m.get(f.tag); if (v == null) return; F.frame.set(f.tag, { ss: [{ x: 0 }, { x: 1 }], vals: [v, v] }); const a = C[f.i], b = C[f.j]; if (!this.visible(f.kind, [a, b])) return; upd(v, a); });
      } else if (q.on === 'framePA') { // per object: Park–Ang DI of its worst hinge (OS.PostX.memberDamage)
        const r = this.R.cases[st.key], d = OS.PostX && OS.PostX.memberDamage ? OS.PostX.memberDamage(this.R, r) : null, m = new Map(d ? d.members.map(o => [o.fid, o.DI]) : []);
        this.fr.forEach(f => { const v = m.get(f.fid); if (v == null) return; F.frame.set(f.tag, { ss: [{ x: 0 }, { x: 1 }], vals: [v, v] }); const a = C[f.i], b = C[f.j]; if (!this.visible(f.kind, [a, b])) return; upd(v, a); });
      } else if (q.on === 'frameDC') { // per object: agreement of the code D/C with the worst nonlinear state of this case (OS.DCPerf)
        let m = new Map(); try { m = OS.DCPerf ? OS.DCPerf.byTag(this.R, st.key) : m; } catch (e) { m = new Map(); }
        this.fr.forEach(f => { const v = m.get(f.tag); if (v == null) return; const ss = [{ x: 0 }, { x: 1 }]; F.frame.set(f.tag, { ss, vals: [v, v] }); const a = C[f.i], b = C[f.j]; if (!this.visible(f.kind, [a, b])) return; upd(v, a); });
      } else if (q.on === 'frameF') { // from the element end/station forces (final state, envelope or linear cases)
        const n = this.nst, k = { fN: 0, fV2: 1, fV3: 2, fT: 3, fM2: 4, fM3: 5 }[q.id];
        this.fr.forEach(f => { const Fo = d.forces && d.forces[f.tag], sp = this.sp[f.sec] || {}; if (!Fo) return;
          const vals = Array.from({ length: n }, (_, i) => {
            if (k !== undefined) return Fo[k * n + i];
            const N = Fo[i], M2 = Fo[4 * n + i], M3 = Fo[5 * n + i], a = sp.A ? N / sp.A : 0, by = sp.I3 ? Math.abs(M3) * sp.hy / sp.I3 : 0, bz = sp.I2 ? Math.abs(M2) * sp.bz / sp.I2 : 0;
            return (q.id === 'SgT' ? a + by + bz : a - by - bz) / 1000; });
          const ss = vals.map((_, i) => ({ x: i / (n - 1) })); F.frame.set(f.tag, { ss, vals }); const a = C[f.i], b = C[f.j]; if (!this.visible(f.kind, [a, b])) return;
          ss.forEach((s_, i) => upd(vals[i], a.map((x, j) => x + (b[j] - x) * s_.x))); });
        if (!F.frame.size) this.noForces = true; else this.noForces = false;
      } else {
        this.fr.forEach(f => { const ss = this.frameStations(f, d); if (!ss) return; const vals = ss.map(s => this.frameVal(q.id, s, f)); F.frame.set(f.tag, { ss, vals }); const a = C[f.i], b = C[f.j]; if (!this.visible(f.kind, [a, b])) return; ss.forEach((s, k) => upd(vals[k], a.map((x, i) => x + (b[i] - x) * s.x))); });
      }
      if (!isFinite(F.min)) { F.min = 0; F.max = 0; }
      this.cache.fkey = fkey; this.cache.field = F; return F;
    },
    range(F) { const st = this.st; if (st.rangeMode === 'manual') return [st.vmin, st.vmax]; let lo = F.min, hi = F.max; if (hi - lo < 1e-12) { hi = lo + 1; } return [lo, hi]; },
    band(v, lo, hi) { const L = this.lvq; if (L) { let c = 0; while (c < L.length && v >= L[c]) c++; return (c + 0.5) / (L.length + 1); } const n = this.st.bands; const t = (v - lo) / (hi - lo); if (!this.st.bands) return t; return (Math.min(n - 1, Math.max(0, Math.floor(t * n))) + 0.5) / n; },
    // ---------- drawing ----------
    draw(ctx, vw) {
      const st = this.st, r = this.cur(), d = this.data(); if (!r || !d) return;
      const light = st.bg === 'light', C = this.coord;
      const md = (() => { let m = 0; d.disp.forEach(v => { m = Math.max(m, Math.hypot(v[0], v[1], v[2])); }); return m; })();
      if (st.auto || !st.scale) { st.scale = md > 0 ? 0.06 * this.size / md : 1; st.auto = false; if (this.scaleInput) this.scaleInput.value = +st.scale.toPrecision(3); }
      const anim = vw.overlay.animating && st.mode === 'mode' ? Math.sin(performance.now() / 1000 * Math.PI * 1.2) : 1;
      const sc = (st.deformed || st.mode === 'mode') && st.mode !== 'diagram' ? st.scale * anim : 0;
      const XY = (t) => { const p = C[t]; if (!p) return null; const v = sc ? d.disp.get(t) : null; return v ? [p[0] + v[0] * sc, p[1] + v[1] * sc, p[2] + v[2] * sc] : p; };
      const contour = st.mode === 'contour' || st.mode === 'mode';
      const qid = st.mode === 'mode' ? 'Utot' : st.q, q = QM[qid];
      if (st.mode === 'mode') st.q = st.q;
      this.lvq = st.mode === 'contour' && q && q.lv ? q.lv : null; this.palNow = this.lvq ? 'damage' : st.pal;
      const F = contour ? this.field(d) : null; const [lo, hi] = F ? this.range(F) : [0, 1];
      this.F = F; this.lohi = [lo, hi];
      const prims = [];
      const meshCol = light ? 'rgba(30,30,30,0.55)' : 'rgba(210,225,245,0.35)';
      this.sh.forEach(s => {
        const ps0 = s.nodes.map(t => C[t]); if (ps0.some(p => !p) || !this.visible(s.kind, ps0)) return;
        const ps = s.nodes.map(XY), q2 = ps.map(p => vw.proj(p)); prims.push({ t: 'shell', o: s, s: q2, w: ps, depth: q2.reduce((a, b) => a + b[2], 0) / q2.length });
      });
      this.shM.forEach(s => { const ps0 = s.nodes.map(t => C[t]); if (ps0.some(p => !p) || !this.visible(s.kind, ps0)) return; const q2 = s.nodes.map(t => vw.proj(XY(t))); prims.push({ t: 'mem', o: s, s: q2, depth: q2.reduce((a, b) => a + b[2], 0) / q2.length + 0.001 }); });
      this.fr.forEach(f => { const a0 = C[f.i], b0 = C[f.j]; if (!a0 || !b0 || !this.visible(f.kind, [a0, b0])) return; const a = XY(f.i), b = XY(f.j), s = [vw.proj(a), vw.proj(b)]; prims.push({ t: 'frame', o: f, s, w: [a, b], depth: (s[0][2] + s[1][2]) / 2 - 0.02 }); });
      this.lk.forEach(l => { const a = XY(l.nodes[0]), b = XY(l.nodes[1]); if (!a || !b) return; prims.push({ t: 'link', o: l, s: [vw.proj(a), vw.proj(b)], depth: -1e9 }); });
      prims.sort((p, q_) => q_.depth - p.depth);
      const fv = (t) => F ? F.node.get(t) : null;
      for (const p of prims) {
        if (p.t === 'shell') {
          const ev = F && q.on === 'shell' ? F.ele.get(p.o.tag) : null;
          const hasNode = F && (q.on === 'node' || (q.on === 'shell' && st.smooth));
          if (contour && F && (hasNode || ev != null)) {
            if (hasNode && p.s.length >= 3) this.fillInterp(ctx, p.s, p.o.nodes.map(fv), lo, hi);
            else { ctx.beginPath(); p.s.forEach((q_, i) => i ? ctx.lineTo(q_[0], q_[1]) : ctx.moveTo(q_[0], q_[1])); ctx.closePath(); ctx.fillStyle = pcol(this.palNow || st.pal, this.band(ev, lo, hi)); ctx.fill(); }
          } else { ctx.beginPath(); p.s.forEach((q_, i) => i ? ctx.lineTo(q_[0], q_[1]) : ctx.moveTo(q_[0], q_[1])); ctx.closePath(); ctx.fillStyle = light ? (p.o.kind === 'Wall' ? 'rgba(230,200,170,0.9)' : 'rgba(215,222,232,0.9)') : (p.o.kind === 'Wall' ? 'rgba(255,150,70,0.25)' : 'rgba(150,165,185,0.2)'); ctx.fill(); }
          if (st.mesh) { ctx.beginPath(); p.s.forEach((q_, i) => i ? ctx.lineTo(q_[0], q_[1]) : ctx.moveTo(q_[0], q_[1])); ctx.closePath(); ctx.strokeStyle = this.picked && this.picked.tag === p.o.tag ? '#ff00aa' : meshCol; ctx.lineWidth = this.picked && this.picked.tag === p.o.tag ? 2 : 0.5; ctx.stroke(); }
        } else if (p.t === 'mem') {
          ctx.beginPath(); p.s.forEach((q_, i) => i ? ctx.lineTo(q_[0], q_[1]) : ctx.moveTo(q_[0], q_[1])); ctx.closePath(); ctx.fillStyle = light ? 'rgba(200,220,210,0.35)' : 'rgba(120,200,160,0.12)'; ctx.fill(); ctx.strokeStyle = meshCol; ctx.setLineDash([4, 3]); ctx.lineWidth = 0.6; ctx.stroke(); ctx.setLineDash([]);
        } else if (p.t === 'frame') {
          const f = p.o, sel = this.picked && this.picked.tag === f.tag;
          const fd = F && /^frame/.test(q.on) ? F.frame.get(f.tag) : null;
          const lw = f.kind === 'Column' ? 4 : 3.2;
          if (contour && F && q.on === 'node') { const va = fv(f.i), vb = fv(f.j); const n = 6; for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n, v = va != null && vb != null ? va + (vb - va) * (t0 + t1) / 2 : null; this.seg(ctx, p.s, t0, t1, v == null ? '#888' : pcol(this.palNow || st.pal, this.band(v, lo, hi)), lw); } }
          else if (contour && fd) { const ss = fd.ss; for (let k = 0; k < ss.length; k++) { const t0 = k ? (ss[k - 1].x + ss[k].x) / 2 : 0, t1 = k < ss.length - 1 ? (ss[k].x + ss[k + 1].x) / 2 : 1; this.seg(ctx, p.s, t0, t1, pcol(this.palNow || st.pal, this.band(fd.vals[k], lo, hi)), lw); } }
          else this.seg(ctx, p.s, 0, 1, light ? (f.kind === 'Column' ? '#5a6b85' : '#7d8aa0') : (OS.COL[f.kind] || '#ddd'), f.kind === 'Column' ? 2.4 : 2);
          if (sel) this.seg(ctx, p.s, 0, 1, 'rgba(255,0,170,0.8)', 1.5);
        } else { ctx.strokeStyle = '#c99a00'; ctx.lineWidth = 2; vw.zigzag(ctx, p.s[0], p.s[1]); }
      }
      if (vw === A().viewer) this.prims = prims;
      if (st.mode === 'diagram') this.drawDiagrams(ctx, vw);
      if (st.mode === 'reac') this.drawReactions(ctx, vw);
      if (st.mode !== 'mode' && st.vectors) this.drawVectors(ctx, vw, d, XY);
      if (st.mode !== 'mode' && st.cracks) this.drawCracks(ctx, vw, d, XY);
      if (st.mode !== 'mode' && st.yieldMk) this.drawYield(ctx, vw, d, XY);
      if (st.mode !== 'mode' && st.hinges) this.drawHinges(ctx, vw, d, XY); else this.hgCount = null;
      if (st.mode !== 'mode' && this.inf.length) this.drawInfill(ctx, vw, d, XY); else this.infCount = null;
      if (this.mv.length) this.drawMvlem(ctx, vw, d, XY, contour && q && (q.id === 'CrR' || q.id === 'YR') ? q.id : null);
      if (contour && F && st.minmax) this.drawMinMax(ctx, vw, F);
      if (vw !== A().viewer && !vw.dash) return; // auxiliary views: model only (legend, title and monitor in the main view and the dashboard)
      if (contour && F) this.drawLegend(ctx, vw, F, lo, hi, d);
      else { this.drawTitle(ctx, vw, d); if (this.hgCount || this.infCount) this.drawHingeLegend(ctx, 14, 64, light); }
      if (st.monitor && r.mon && !vw.dash) this.drawMonitor(ctx, vw, r);
    },
    seg(ctx, s, t0, t1, col, lw) { const a = s[0], b = s[1]; ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0); ctx.lineTo(a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1); ctx.stroke(); },
    fillInterp(ctx, s, vals, lo, hi) { // banded fill of a quad/triangle by subdividing with interpolated values
      const st = this.st, n = 4; const ok = vals.every(v => v != null);
      const fillPoly = (pts, v) => { ctx.beginPath(); pts.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath(); ctx.fillStyle = v == null ? '#999' : pcol(this.palNow || st.pal, this.band(v, lo, hi)); ctx.fill(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 0.6; ctx.stroke(); };
      if (!ok) { fillPoly(s, null); return; }
      if (s.length === 4) {
        const L = (u, v) => { const w = [(1 - u) * (1 - v), u * (1 - v), u * v, (1 - u) * v]; return [w.reduce((a, x, i) => a + x * s[i][0], 0), w.reduce((a, x, i) => a + x * s[i][1], 0), w.reduce((a, x, i) => a + x * vals[i], 0)]; };
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const c = [L(i / n, j / n), L((i + 1) / n, j / n), L((i + 1) / n, (j + 1) / n), L(i / n, (j + 1) / n)]; fillPoly(c, (c[0][2] + c[1][2] + c[2][2] + c[3][2]) / 4); }
      } else {
        const B = (a, b) => { const c = 1 - a - b; return [a * s[0][0] + b * s[1][0] + c * s[2][0], a * s[0][1] + b * s[1][1] + c * s[2][1], a * vals[0] + b * vals[1] + c * vals[2]]; };
        for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) {
          const p1 = B(i / n, j / n), p2 = B((i + 1) / n, j / n), p3 = B(i / n, (j + 1) / n); fillPoly([p1, p2, p3], (p1[2] + p2[2] + p3[2]) / 3);
          if (j < n - i - 1) { const p4 = B((i + 1) / n, (j + 1) / n); fillPoly([p2, p4, p3], (p2[2] + p4[2] + p3[2]) / 3); }
        }
      }
    },
    drawCracks(ctx, vw, d, XY) {
      const st = this.st, light = st.bg === 'light';
      this.crackCount = 0; let wmax = 0;
      // shells: crack line through the centroid, perpendicular to the principal tensile strain (smeared-crack view)
      this.sh.forEach(s => {
        const inf = this.shInfo[s.tag] || {}; const sd = d.shell.get(s.tag); if (!sd) return;
        const ps0 = s.nodes.map(t => this.coord[t]); if (!this.visible(s.kind, ps0)) return;
        const ecr = (inf.ft || 3000) / (inf.E || 3e7); const k = sd.ep[0] >= sd.ep[1] ? 0 : 1; const e1 = sd.ep[k]; if (!(e1 > ecr)) return;
        const w = (e1 - ecr) * (inf.Le || 0.5) * 1000; if (w < st.crackMin) return; wmax = Math.max(wmax, w); this.crackCount++;
        const ax = this.shAxes[s.tag], th = sd.th[k] + Math.PI / 2; const dir = [0, 1, 2].map(i => ax.e1[i] * Math.cos(th) + ax.e2[i] * Math.sin(th));
        const ps = s.nodes.map(XY), c = [0, 1, 2].map(i => ps.reduce((a, p) => a + p[i], 0) / ps.length), Lh = 0.42 * (inf.Le || 0.5);
        const a = vw.proj(c.map((x, i) => x - dir[i] * Lh)), b = vw.proj(c.map((x, i) => x + dir[i] * Lh));
        ctx.strokeStyle = light ? (k === 0 ? '#111' : '#7a1010') : (k === 0 ? '#ffffff' : '#ffb3b3'); ctx.lineWidth = Math.min(4, 0.8 + w * 6); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      });
      // frames: ticks across the cracked face at each station / integration point
      this.fr.forEach(f => {
        const sp = this.sp[f.sec] || {}; if (sp.mat !== 'Concrete') return; const a0 = this.coord[f.i], b0 = this.coord[f.j]; if (!this.visible(f.kind, [a0, b0])) return;
        const ss = this.frameStations(f, d); if (!ss) return; const ecr = (sp.ft || 3000) / (sp.E || 3e7);
        const a = XY(f.i), b = XY(f.j), sa = vw.proj(a), sb = vw.proj(b); const dx = sb[0] - sa[0], dy = sb[1] - sa[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
        const axes = f.axes || { y: [0, 0, 1], z: [1, 0, 0] };
        ss.forEach(s => {
          const pos = [sa[0] + dx * s.x, sa[1] + dy * s.x];
          [[0, axes.y, 1], [1, axes.y, -1], [2, axes.z, 1], [3, axes.z, -1]].forEach(([fi, dirv, sg]) => {
            const e = s.f[fi]; if (!(e > ecr)) return; this.crackCount++;
            const tip = vw.proj(a.map((x, i) => x + (b[i] - x) * s.x + dirv[i] * sg * 0.25)); const ox = tip[0] - pos[0], oy = tip[1] - pos[1]; const ol = Math.hypot(ox, oy) || 1;
            const side = (ox * nx + oy * ny) >= 0 ? 1 : -1; const len = Math.min(9, 3 + (e - ecr) * 3000);
            ctx.strokeStyle = light ? 'rgba(20,20,20,0.85)' : 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(pos[0] + nx * side * 2, pos[1] + ny * side * 2); ctx.lineTo(pos[0] + nx * side * (2 + len), pos[1] + ny * side * (2 + len)); ctx.stroke(); void ol;
          });
        });
      });
      this.wmax = wmax;
    },
    drawYield(ctx, vw, d, XY) {
      this.yieldCount = 0; this.crushCount = 0;
      this.fr.forEach(f => {
        const sp = this.sp[f.sec] || {}; const a0 = this.coord[f.i], b0 = this.coord[f.j]; if (!this.visible(f.kind, [a0, b0])) return;
        const ss = this.frameStations(f, d); if (!ss) return; const ey = (sp.fy || 4.2e5) / (sp.Es || 2e8), ecu = sp.ecu || 0.0035;
        const sa = vw.proj(XY(f.i)), sb = vw.proj(XY(f.j));
        ss.forEach(s => {
          const p = [sa[0] + (sb[0] - sa[0]) * s.x, sa[1] + (sb[1] - sa[1]) * s.x];
          if (Math.max(Math.abs(s.f[4]), Math.abs(s.f[5])) > ey) { this.yieldCount++; ctx.fillStyle = '#e8008a'; ctx.beginPath(); ctx.arc(p[0], p[1], 4.5, 0, 7); ctx.fill(); }
          if (sp.mat === 'Concrete' && Math.min(s.f[0], s.f[1], s.f[2], s.f[3]) < -ecu) { this.crushCount++; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p[0] - 5, p[1] - 5); ctx.lineTo(p[0] + 5, p[1] + 5); ctx.moveTo(p[0] + 5, p[1] - 5); ctx.lineTo(p[0] - 5, p[1] + 5); ctx.stroke(); }
        });
      });
    },
    drawVectors(ctx, vw, d, XY) {
      let smax = 0; const list = [];
      this.sh.forEach(s => { const sd = d.shell.get(s.tag); if (!sd) return; const ps0 = s.nodes.map(t => this.coord[t]); if (!this.visible(s.kind, ps0)) return; const t = (this.shInfo[s.tag] || {}).t || 0.2; const sx = sd.N[0] / t / 1000, sy = sd.N[1] / t / 1000, sxy = sd.N[2] / t / 1000, c = (sx + sy) / 2, R = Math.hypot((sx - sy) / 2, sxy); const th = 0.5 * Math.atan2(2 * sxy, sx - sy); list.push([s, c + R, c - R, th]); smax = Math.max(smax, Math.abs(c + R), Math.abs(c - R)); });
      if (!smax) return;
      list.forEach(([s, s1, s2, th]) => {
        const ax = this.shAxes[s.tag], ps = s.nodes.map(XY), c = [0, 1, 2].map(i => ps.reduce((a, p) => a + p[i], 0) / ps.length), Le = (this.shInfo[s.tag] || {}).Le || 0.5;
        [[s1, th], [s2, th + Math.PI / 2]].forEach(([sv, ang]) => { const L = 0.45 * Le * Math.abs(sv) / smax; if (L < 1e-6) return; const dir = [0, 1, 2].map(i => ax.e1[i] * Math.cos(ang) + ax.e2[i] * Math.sin(ang)); const a = vw.proj(c.map((x, i) => x - dir[i] * L)), b = vw.proj(c.map((x, i) => x + dir[i] * L)); ctx.strokeStyle = sv >= 0 ? '#d00000' : '#0040d0'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); });
      });
    },
    drawMinMax(ctx, vw, F) {
      const st = this.st, light = st.bg === 'light', u = F.q.unit;
      [[F.maxAt, 'Max', F.max], [F.minAt, 'Min', F.min]].forEach(([p, t, v]) => { if (!p) return; const s = vw.proj(p); const txt = `${t} ${OS.fmt(v)} ${u}`; ctx.font = 'bold 11px Segoe UI, sans-serif'; const w = ctx.measureText(txt).width + 8; ctx.fillStyle = light ? 'rgba(255,255,255,0.92)' : 'rgba(15,23,34,0.9)'; ctx.strokeStyle = light ? '#222' : '#ccc'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(s[0], s[1]); ctx.lineTo(s[0] + 14, s[1] - 18); ctx.stroke(); ctx.fillRect(s[0] + 14, s[1] - 30, w, 16); ctx.strokeRect(s[0] + 14, s[1] - 30, w, 16); ctx.fillStyle = light ? '#111' : '#fff'; ctx.textAlign = 'left'; ctx.fillText(txt, s[0] + 18, s[1] - 18); ctx.beginPath(); ctx.arc(s[0], s[1], 3, 0, 7); ctx.fill(); });
    },
    drawLegend(ctx, vw, F, lo, hi, d) {
      const st = this.st, light = st.bg === 'light', n = st.bands || 24, x = 14, y0 = 58, bw = 18, bh = Math.min(16, (vw.H - 140) / n);
      const q = st.mode === 'mode' ? { lbl: 'Mode shape |φ|', unit: '' } : F.q;
      ctx.font = 'bold 12px Segoe UI, sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = light ? '#111' : '#eef';
      ctx.fillText(`${q.lbl}${q.unit ? ' [' + q.unit + ']' : ''}`, x, 22); ctx.font = '11px Segoe UI, sans-serif'; ctx.fillStyle = light ? '#333' : '#bcd';
      ctx.fillText(`${this.st.key} · ${d.label || ''}`, x, 38);
      if (this.lvq && F.q.lvl) { // discrete damage levels 
        const lv = F.q.lvl, cnt = (this.mvCnt || []).slice(0, lv.length).concat(new Array(lv.length).fill(0)).slice(0, lv.length); F.ele.forEach(v => { cnt[Math.round(this.band(v, 0, 1) * lv.length - 0.5)]++; }); if (!F.ele.size && F.frame) F.frame.forEach(fd => { const v = Math.max(...fd.vals.filter(x => x != null && isFinite(x))); if (!isFinite(v)) return; cnt[Math.round(this.band(v, 0, 1) * lv.length - 0.5)]++; });
        lv.slice().reverse().forEach((lab, k) => { const i = lv.length - 1 - k; ctx.fillStyle = pcol('damage', (i + 0.5) / lv.length); ctx.fillRect(x, y0 + k * 20, bw, 16); ctx.strokeStyle = light ? '#222' : '#aab'; ctx.strokeRect(x, y0 + k * 20, bw, 16); ctx.fillStyle = light ? '#111' : '#dde'; ctx.fillText(`${lab}  (${cnt[i]})`, x + bw + 6, y0 + k * 20 + 12); });
        let yy = y0 + lv.length * 20 + 14; ctx.fillStyle = light ? '#333' : '#bcd'; ctx.fillText(`max ${OS.fmt(F.max)} ×`, x, yy); yy += 15; this.drawHingeLegend(ctx, x, yy, light); return;
      }
      for (let k = 0; k < n; k++) { const t = 1 - (k + 0.5) / n; ctx.fillStyle = pcol(this.palNow || st.pal, t); ctx.fillRect(x, y0 + k * bh, bw, bh); }
      ctx.strokeStyle = light ? '#222' : '#aab'; ctx.lineWidth = 0.6; ctx.strokeRect(x, y0, bw, n * bh);
      ctx.fillStyle = light ? '#111' : '#dde'; ctx.font = '10.5px Segoe UI, sans-serif';
      const every = Math.max(1, Math.ceil(n / 13));
      for (let k = 0; k <= n; k += every) { let v = hi - (hi - lo) * k / n; if (Math.abs(v) < Math.abs(hi - lo) * 1e-6) v = 0; ctx.fillText(OS.fmt(v), x + bw + 5, y0 + k * bh + 4); ctx.beginPath(); ctx.moveTo(x + bw, y0 + k * bh); ctx.lineTo(x + bw + 3, y0 + k * bh); ctx.stroke(); }
      const yb = y0 + n * bh + 18; ctx.fillStyle = light ? '#333' : '#bcd';
      ctx.fillText(`min ${OS.fmt(F.min)} · max ${OS.fmt(F.max)}`, x, yb);
      let yy = yb + 15;
      if (st.cracks && this.crackCount) { ctx.fillText(`Cracks: ${this.crackCount} points${this.wmax ? ' · w max ≈ ' + this.wmax.toFixed(3) + ' mm' : ''}`, x, yy); yy += 15; }
      if (st.yieldMk && (this.yieldCount || this.crushCount)) { ctx.fillStyle = '#e8008a'; ctx.fillText(`● Rebar yield: ${this.yieldCount}`, x, yy); yy += 15; if (this.crushCount) { ctx.fillStyle = light ? '#000' : '#fff'; ctx.fillText(`✕ Concrete crushing: ${this.crushCount}`, x, yy); yy += 15; } }
      this.drawHingeLegend(ctx, x, yy + 4, light);
    },
    drawHingeLegend(ctx, x, y, light) {
      if (this.infCount) { ctx.font = 'bold 11px Segoe UI, sans-serif'; ctx.fillStyle = light ? '#111' : '#eef'; ctx.fillText('Infill wall damage (struts)', x, y); ctx.font = '11px Segoe UI, sans-serif';
        ['Slight', 'Moderate', 'Extensive', 'Complete'].forEach(k => { y += 15; ctx.fillStyle = this.infCol[k]; ctx.fillRect(x, y - 8, 14, 4); ctx.fillStyle = light ? '#111' : '#dde'; ctx.fillText(`${k}  ${this.infCount[k] || 0}`, x + 20, y); }); y += 20; }
      if (!this.hgCount || !this.st.hinges) return; ctx.font = 'bold 11px Segoe UI, sans-serif'; ctx.fillStyle = light ? '#111' : '#eef'; ctx.fillText('Plastic hinges (θp)', x, y); y += 6; ctx.font = '11px Segoe UI, sans-serif';
      OS.Hinge.levels.forEach(([k, col]) => { if (k === 'A' && !this.st.hingeAll) return; y += 15; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x + 6, y - 4, 5, 0, 7); ctx.fill(); ctx.fillStyle = light ? '#111' : '#dde'; ctx.fillText(`${k === 'A' ? 'A–B' : k}  ${this.hgCount[k] || 0}`, x + 16, y); });
    },
    drawMvlem(ctx, vw, d, XY, mode) {
      this.mvCnt = mode ? [0, 0, 0, 0, 0] : null;
      // MVLEM_3D wall panels: neutral fill, or the damage level of the most strained macro-fiber (cracking ε/εcr or yield ε/εy)
      this.mv.forEach((w, k) => {
        const ps0 = w.nodes.map(t => this.coord[t]); if (ps0.some(p => !p) || !this.visible('Wall', ps0)) return;
        const q2 = w.nodes.map(t => vw.proj(XY(t))); let col = this.st.bg === 'light' ? 'rgba(214,190,160,0.55)' : 'rgba(190,160,120,0.35)';
        const e = d.mv && d.mv[k] ? d.mv[k][0] : null;
        if (mode && e != null) { const ratio = Math.max(0, e) / (mode === 'CrR' ? (w.ecr || 1e-4) : (w.ey || 2.1e-3)); this.lvq = [0.25, 0.5, 0.8, 1]; const tb = this.band(ratio, 0, 1); this.mvCnt[Math.round(tb * 5 - 0.5)]++; col = pcol('damage', tb); }
        ctx.beginPath(); q2.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = '#7a5c3a'; ctx.lineWidth = 1.2; ctx.stroke();
        // macro-fiber lines
        ctx.strokeStyle = 'rgba(90,60,30,0.45)'; ctx.lineWidth = 0.6; for (let f = 1; f < w.m; f++) { const u = f / w.m, a = [q2[0][0] + (q2[1][0] - q2[0][0]) * u, q2[0][1] + (q2[1][1] - q2[0][1]) * u], b = [q2[3][0] + (q2[2][0] - q2[3][0]) * u, q2[3][1] + (q2[2][1] - q2[3][1]) * u]; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
      });
    },
    infLv(s, e) { const c = -Math.min(0, e || 0); return c >= s.eu ? 'Complete' : c >= (s.em + s.eu) / 2 ? 'Extensive' : c >= s.em ? 'Moderate' : c >= 0.5 * s.em ? 'Slight' : 'None'; },
    drawInfill(ctx, vw, d, XY) {
      const col = { None: 'rgba(120,130,145,0.55)', Slight: '#2f9e44', Moderate: '#f2c200', Extensive: '#f76707', Complete: '#e03131' }, cnt = {};
      this.inf.forEach((s, k) => { const a0 = this.coord[s.i], b0 = this.coord[s.j]; if (!a0 || !b0 || !this.visible('Wall', [a0, b0])) return;
        const lv = this.infLv(s, d.inf ? d.inf[k] : 0); cnt[lv] = (cnt[lv] || 0) + 1; const a = vw.proj(XY(s.i)), b = vw.proj(XY(s.j));
        ctx.strokeStyle = col[lv]; ctx.lineWidth = lv === 'None' ? 1.5 : 4; ctx.setLineDash(lv === 'None' ? [4, 3] : []); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]); });
      this.infCount = cnt; this.infCol = col;
    },
    hingeLv(i, tp) { const g = this.hg[i]; return OS.Hinge.classify(tp, g && g.ac); },
    drawHinges(ctx, vw, d, XY) {
      this.hgCount = null; if (!this.hg.length || !d.hp) return; const cnt = {}; const st = this.st;
      this.hg.forEach((g, i) => {
        const f = this.frTag.get(g.ele); if (!f) return; const a0 = this.coord[f.i], b0 = this.coord[f.j]; if (!this.visible(f.kind, [a0, b0])) return;
        const tp = d.hp[i] || 0, lv = this.hingeLv(i, tp); cnt[lv] = (cnt[lv] || 0) + 1; if (lv === 'A' && !st.hingeAll) return;
        const a = vw.proj(XY(f.i)), b = vw.proj(XY(f.j)), u = g.end === 'i' ? 0.09 : 0.91, p = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
        ctx.fillStyle = OS.Hinge.color[lv]; ctx.strokeStyle = st.bg === 'light' ? '#111' : '#fff'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(p[0], p[1], lv === 'A' ? 3 : 5.5, 0, 7); ctx.fill(); ctx.stroke();
      });
      this.hgCount = cnt;
    },
    drawTitle(ctx, vw, d) {
      const st = this.st, light = st.bg === 'light'; ctx.font = 'bold 12px Segoe UI, sans-serif'; ctx.fillStyle = light ? '#111' : '#eef'; ctx.textAlign = 'left';
      ctx.fillText(st.mode === 'diagram' ? `${COMP_LBL[st.comp]} · ${st.key}` : st.mode === 'reac' ? `Support reactions · ${st.key}` : `Deformed shape · ${st.key}`, 14, 22);
      ctx.font = '11px Segoe UI, sans-serif'; ctx.fillStyle = light ? '#333' : '#bcd'; ctx.fillText(d.label || '', 14, 38);
      if (st.mode === 'diagram' && this.diagMax) ctx.fillText(`max |${st.comp}| = ${OS.fmt(this.diagMax)}`, 14, 54);
    },
    drawMonitor(ctx, vw, r) {
      const m = r.mon, light = this.st.bg === 'light'; if (!m || m.x.length < 2) return;
      const W = 270, H = 160, x0 = vw.W - W - 12, y0 = vw.H - H - 64;
      const di = { X: 0, Y: 1, Z: 2 }[r.dir || 'X'] ?? 0;
      let series = Object.entries(m.series || {}).map(([nm, u]) => ({ nm, x: u, y: m.V.map(v => Math.abs(v[di])) }));
      if (!series.length) series = [{ nm: m.xname, x: m.x, y: m.V.map(v => Math.abs(v[di])) }];
      if (r.caseType === 'TimeHistory') series = [{ nm: 'roof', x: m.x, y: (r.hist ? null : null) || m.V.map(v => v[di]) }];
      ctx.fillStyle = light ? 'rgba(255,255,255,0.95)' : 'rgba(15,23,34,0.92)'; ctx.strokeStyle = light ? '#555' : '#567'; ctx.lineWidth = 1; ctx.fillRect(x0, y0, W, H); ctx.strokeRect(x0, y0, W, H);
      const all = series.flatMap(s => s.x.map((x, i) => [x, s.y[i]])); let ax = Math.min(...all.map(p => p[0])), bx = Math.max(...all.map(p => p[0])), ay = Math.min(0, ...all.map(p => p[1])), by = Math.max(...all.map(p => p[1])); if (bx - ax < 1e-12) bx = ax + 1; if (by - ay < 1e-12) by = ay + 1;
      const X = v => x0 + 34 + (v - ax) / (bx - ax) * (W - 44), Y = v => y0 + H - 22 - (v - ay) / (by - ay) * (H - 40);
      ctx.font = 'bold 10.5px Segoe UI, sans-serif'; ctx.fillStyle = light ? '#111' : '#eef'; ctx.textAlign = 'left'; ctx.fillText(r.caseType === 'TimeHistory' ? 'Monitor: base shear vs time' : 'Monitor: base shear vs displacement', x0 + 8, y0 + 13);
      ctx.font = '9.5px sans-serif'; ctx.fillStyle = light ? '#555' : '#9ab'; ctx.fillText(OS.fmt(by) + ' kN', x0 + 4, y0 + 26); ctx.textAlign = 'right'; ctx.fillText(OS.fmt(bx), x0 + W - 6, y0 + H - 8);
      const pal = ['#1663c7', '#d9480f', '#2b8a3e', '#7048e8'];
      series.forEach((s, k) => { ctx.strokeStyle = pal[k % 4]; ctx.lineWidth = 1.5; ctx.beginPath(); s.x.forEach((x, i) => i ? ctx.lineTo(X(x), Y(s.y[i])) : ctx.moveTo(X(x), Y(s.y[i]))); ctx.stroke(); });
      if (this.st.step >= 0 && r.snaps && r.snaps[this.st.step]) {
        const sn = r.snaps[this.st.step], s1 = r.snaps[this.st.step + 1], kf = sn.step + (this.st.tw && s1 ? (s1.step - sn.step) * this.st.tw : 0), s0 = series[0], n = s0.x.length, i = Math.min(n - 1, Math.floor(kf)), j = Math.min(n - 1, i + 1), t = kf - Math.floor(kf);
        const px = X(s0.x[i] + (s0.x[j] - s0.x[i]) * t), py = Y(s0.y[i] + (s0.y[j] - s0.y[i]) * t);
        
        ctx.fillStyle = '#e00'; ctx.beginPath(); ctx.arc(px, py, 4, 0, 7); ctx.fill();
      }
    },
    drawDiagrams(ctx, vw) {
      const st = this.st, comp = st.comp, C = this.coord, n = this.nst, d = this.data(); const light = st.bg === 'light';
      let mx = 0; const vals = {};
      this.fr.forEach(f => { const F = d.forces && d.forces[f.tag]; if (!F || !this.visible(f.kind, [C[f.i], C[f.j]])) return; const k = COMP.indexOf(comp); const v = F.slice(k * n, k * n + n); vals[f.tag] = v; v.forEach(x => { mx = Math.max(mx, Math.abs(x)); }); });
      this.diagMax = mx; if (!mx) return;
      const fs = 0.06 * this.size / mx * st.diagScale, useZ = comp === 'V3' || comp === 'M2', labels = [];
      this.fr.forEach(f => {
        const v = vals[f.tag]; if (!v || !f.axes) return; const a = C[f.i], b = C[f.j], dir = useZ ? f.axes.z : f.axes.y, sgn = (comp === 'M3' || comp === 'M2') ? -1 : 1;
        const base = [], top = [];
        for (let k = 0; k < n; k++) { const t = k / (n - 1); const p = [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * t); base.push(vw.proj(p)); const off = v[k] * fs * sgn; top.push(vw.proj([p[0] + dir[0] * off, p[1] + dir[1] * off, p[2] + dir[2] * off])); }
        ctx.beginPath(); base.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); for (let k = n - 1; k >= 0; k--) ctx.lineTo(top[k][0], top[k][1]); ctx.closePath();
        const pos = v.reduce((s, x) => s + x, 0) >= 0; ctx.fillStyle = pos ? 'rgba(230,120,20,0.45)' : 'rgba(30,110,220,0.45)'; ctx.fill(); ctx.strokeStyle = pos ? '#c25e00' : '#1b5fc4'; ctx.lineWidth = 1; ctx.beginPath(); top.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.stroke();
        if (st.labels) { let ki = 0; v.forEach((x, k) => { if (Math.abs(x) > Math.abs(v[ki])) ki = k; }); if (Math.abs(v[ki]) > 0.25 * mx) labels.push([top[ki], v[ki]]); }
      });
      if (labels.length < 400) { ctx.font = '10px sans-serif'; ctx.fillStyle = light ? '#111' : '#fff'; ctx.textAlign = 'center'; labels.forEach(([q, x]) => ctx.fillText(x.toFixed(1), q[0], q[1] - 3)); }
    },
    drawReactions(ctx, vw) {
      const r = this.cur(); if (!r || !r.reac) return; const R = r.reac[this.st.side] || r.reac.max; const C = this.coord, light = this.st.bg === 'light';
      const idx = { N: 2, V2: 0, V3: 1, T: 5, M2: 3, M3: 4 }[this.st.comp] ?? 2; ctx.font = '10px sans-serif'; ctx.textAlign = 'left';
      Object.entries(R).forEach(([t, v]) => { const p = C[t]; if (!p) return; const s = vw.proj(p); ctx.fillStyle = '#2b8a3e'; ctx.beginPath(); ctx.moveTo(s[0], s[1]); ctx.lineTo(s[0] - 6, s[1] + 10); ctx.lineTo(s[0] + 6, s[1] + 10); ctx.fill(); ctx.fillStyle = light ? '#111' : '#fff'; ctx.fillText((v[idx] || 0).toFixed(1), s[0] + 8, s[1] + 12); });
    },
    // ---------- interaction ----------
    pick(x, y) {
      let best = null, bd = 7;
      (this.prims || []).forEach(p => { if (p.t !== 'frame') return; const dd = segD([x, y], p.s[0], p.s[1]); if (dd < bd) { bd = dd; best = { t: 'rframe', o: p.o }; } });
      if (best) return best;
      for (let k = (this.prims || []).length - 1; k >= 0; k--) { const p = this.prims[k]; if (p.t === 'shell' && inPoly([x, y], p.s)) return { t: 'rshell', o: p.o }; }
      return null;
    },
    onPick(p) { this.picked = p && p.o ? Object.assign({ kindPick: p.t }, p.o) : null; A().refreshProps(); A().dirtyAll(); },
    hover(hv, cx, cy) {
      const tip = $('#tip'); if (!hv) { tip.style.display = 'none'; return; }
      const d = this.data(), o = hv.o; let t = '';
      if (hv.t === 'rframe') { const fd = this.F && this.F.frame.get(o.tag); t = `${o.kind} ${o.sec} · e${o.tag}` + (fd ? ` · ${this.F.q.lbl}: ${OS.fmt(Math.max(...fd.vals))}` : ''); }
      else { const v = this.F && this.F.ele.get(o.tag); t = `${o.kind} shell e${o.tag}` + (v != null ? ` · ${this.F.q.lbl}: ${OS.fmt(v)} ${this.F.q.unit}` : ''); }
      void d; tip.textContent = t; tip.style.display = 'block'; tip.style.left = (cx + 14) + 'px'; tip.style.top = (cy + 10) + 'px';
    },
    enter() {
      const v = A().viewer; v.overlay = { replace: true, noGrid: true, bg: this.st.bg === 'light' ? '#ffffff' : '#0f1722', draw: (ctx, vw) => this.draw(ctx, vw), pick: (x, y) => this.pick(x, y), animating: false };
      const dk = $('#dock'); dk.classList.add('show'); A().setLeftTab(A().leftTab || 'explorer'); this.layoutBar(); this.renderDock(); this.stepBar(); this.refresh(); $('#legend').style.display = 'none'; $('#vptitle').style.display = 'none';
      setTimeout(() => { v.resize(); v.fit(); }, 120);
    },
    exit() { this.setLayout(1); const lb = $('#vlayout'); lb && lb.remove(); $('#main').classList.remove('post'); $('#center').append($('#dock')); const lt = $('#lefttabs'); lt && lt.remove(); $('#tree').style.display = ''; const v = A().viewer; v.overlay = null; $('#vptitle').style.display = ''; this.st.play = false; $('#dock').classList.remove('show'); $('#legend').style.display = 'none'; const sb = $('#stepbar'); sb && sb.remove(); v.dirty = true; },
    // ---------- several views of the model side by side (post-processing) ----------
    views: [],
    layoutBar() {
      let lb = $('#vlayout'); if (lb) lb.remove();
      lb = h('div', { id: 'vlayout' }, h('span', {}, 'Views'), ...[[1, '1'], [2, '2'], [4, '4']].map(([n, t]) => h('button', { class: (this.nViews || 1) === n ? 'on' : '', onclick: () => { this.setLayout(n); this.layoutBar(); } }, t)));
      $('#vpwrap').append(lb);
    },
    setLayout(n) {
      const wrap = $('#vpwrap'); this.views.forEach(v => { v.dead = true; v.cv.parentElement.remove(); }); this.views = []; this.nViews = n;
      wrap.classList.remove('v2', 'v4'); if (n > 1) wrap.classList.add('v' + n);
      const P = { top: [0, -Math.PI / 2 + 1e-4, 'Top (XY)'], front: [0, 0, 'Front (XZ)'], side: [Math.PI / 2, 0, 'Side (YZ)'] };
      let after = $('#vcell0');
      (n === 2 ? ['front'] : n === 4 ? ['top', 'front', 'side'] : []).forEach(k => {
        const cv = h('canvas', { class: 'vpx' }), cell = h('div', { class: 'vcell' }, cv, h('div', { class: 'vlab' }, P[k][2])); after.after(cell); after = cell;
        const v = new OS.Viewer(cv, A()); v.cam.yaw = P[k][0]; v.cam.pitch = P[k][1];
        const ov = A().viewer.overlay; if (ov) v.overlay = Object.assign(Object.create(ov), { pick: () => null });
        this.views.push(v); setTimeout(() => { v.resize(); v.fit(); v.dirty = true; }, 30);
      });
      setTimeout(() => { A().viewer.resize(); A().viewer.fit(); A().dirtyAll(); }, 40);
    },
    // red marker on the step-based charts (pushover curve, time histories) at the step shown in the viewport
    redrawStepCharts() {
      if (this._rsc) return; this._rsc = setTimeout(() => { this._rsc = null; if (this.dockTab !== 'charts') return; (this.charts || []).forEach(c => { if (c._cv && document.body.contains(c._cv)) this.drawChart(c); }); }, 60);
    },
    refresh() { const v = A().viewer; if (v.overlay) { v.overlay.animating = this.st.anim && this.st.mode === 'mode'; v.overlay.bg = this.st.bg === 'light' ? '#ffffff' : '#0f1722'; } v.dirty = true; A().refreshProps(); this.syncStepBar(); },
    // ATENA-like load step bar at the bottom of the viewport
    stepBar() {
      let sb = $('#stepbar'); if (sb) sb.remove(); const r = this.cur(); const n = this.stepsOf(r); if (!n) return;
      const st = this.st;
      const sl = h('input', { type: 'range', min: 0, max: n, step: 1, value: st.step < 0 ? n : st.step, style: { flex: '1' }, oninput: e => { const k = +e.target.value; st.step = k >= n ? -1 : k; st.tw = 0; this.cache = {}; A().dirtyAll(); this.syncStepBar(); } });
      const lab = h('span', { id: 'steplab', style: { minWidth: '210px', fontSize: '12px' } });
      const go = (k) => { st.step = k >= n || k < 0 ? -1 : k; st.tw = 0; sl.value = st.step < 0 ? n : st.step; this.cache = {}; A().dirtyAll(); this.syncStepBar(); };
      const play = h('button', { class: 'btn', onclick: () => { st.play = !st.play; play.textContent = st.play ? '❚❚' : '▶'; if (st.play) { // smooth: interpolated frames at the display rate, total duration = st.playSec (s)
          if (st.step < 0) go(0); const p0 = st.step, t0 = performance.now(), dur = 1000 * (st.playSec || 8);
          const tick = (now) => { if (!st.play) { st.tw = 0; this.cache = {}; A().dirtyAll(); return; }
            const p = p0 + (now - t0) / dur * (n - 1);
            if (p >= n - 1) { st.play = false; play.textContent = '▶'; go(-1); return; }
            st.step = Math.floor(p); st.tw = p - st.step; sl.value = st.step; this.cache = {}; A().dirtyAll(); this.syncStepBar(); requestAnimationFrame(tick); };
          requestAnimationFrame(tick); } } }, '▶');
      sb = h('div', { id: 'stepbar', style: { position: 'absolute', left: '10px', right: '10px', bottom: '8px', display: 'flex', gap: '6px', alignItems: 'center', background: 'rgba(255,255,255,0.94)', border: '1px solid #9aa7b8', borderRadius: '6px', padding: '4px 8px', zIndex: 5 } },
        h('b', { style: { fontSize: '12px' } }, 'Step'), h('button', { class: 'btn', onclick: () => go(0) }, '⏮'), h('button', { class: 'btn', onclick: () => go(Math.max(0, (st.step < 0 ? n : st.step) - 1)) }, '◀'), play, h('select', { title: 'Playback duration (smooth, interpolated)', style: { fontSize: '11px' }, onchange: e => { st.playSec = +e.target.value; } }, ...[4, 8, 15, 30].map(v => h('option', { value: v, selected: (st.playSec || 8) === v }, v + ' s'))), h('button', { class: 'btn', onclick: () => go((st.step < 0 ? n : st.step) + 1) }, '▶▏'), sl, lab);
      $('#vpwrap').append(sb); this.syncStepBar();
    },
    syncStepBar() { this.redrawStepCharts(); const lab = $('#steplab'); if (!lab) return; const r = this.cur(), n = this.stepsOf(r), st = this.st; if (st.step < 0) lab.textContent = `Final (${n} stored steps)`; else { const sn = r.snaps[st.step]; lab.textContent = `${st.step + 1}/${n} · step ${sn.step} · ${r.mon ? r.mon.xname : 'x'} = ${OS.fmt(sn.x)}`; } },
    // ---------- side panel (ATENA-like result tree) ----------
    panel(Pn) {
      Pn.innerHTML = ''; const R = this.R; if (!R) { Pn.append(h('div', { class: 'muted' }, 'No results yet.')); return; }
      const st = this.st, r = this.cur(), re = () => { this.cache = {}; this.refresh(); };
      const sec = (t) => Pn.append(h('h4', {}, t));
      const cs = h('select', { onchange: e => this.setCase(e.target.value) });
      const g1 = h('optgroup', { label: 'Load Case' }), g2 = h('optgroup', { label: 'Combinations' });
      Object.entries(R.cases).forEach(([k, c]) => g1.append(h('option', { value: k }, `${k} — ${c.caseType}${c.ok === false ? ' ⚠' : ''}`)));
      Object.keys(R.combos || {}).forEach(k => g2.append(h('option', { value: k }, k)));
      cs.append(g1); if (g2.children.length) cs.append(g2); cs.value = st.key;
      Pn.append(A().row('Case / Combination', cs)); if (!r) return;
      if (r.ida) {
        const n = Object.values(r.ida.records).reduce((a, x) => a + x.pts.length, 0), nc = Object.values(r.ida.records).reduce((a, x) => a + x.pts.filter(p => p[3]).length, 0);
        Pn.append(h('div', { class: 'okbox' }, `IDA: ${Object.keys(r.ida.records).length} records × ${r.ida.levels.length} levels = ${n} analyses · ${nc} collapses · T1 = ${r.ida.T1} s · IM = ${r.ida.im === 'Sa' ? 'Sa(T1)' : 'PGA'}`),
          h('div', { class: 'btns' }, h('button', { class: 'btn pri', onclick: () => this.addChart({ type: 'custom', kind: 'ida', key: st.key }) }, '+ IDA curves'), h('button', { class: 'btn', onclick: () => this.addChart({ type: 'custom', kind: 'fragility', key: st.key }) }, '+ Fragility curves')),
          h('div', { class: 'small muted' }, 'Fragility: the IM capacity of each record is the IM at which the max drift first exceeds the DS limit (linear interpolation on the IDA curve; collapse counts as exceeding). Lognormal fit θ = exp(mean ln IM), β = std. dev. of ln IM. Records that never reach the limit within the IM range are not counted (n/N in the legend): add IM levels if many are missing.'));
        return;
      }
      if (r.curve && r.protocol !== 'cyclic') Pn.append(h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => OS.Dlg.performancePoint() }, 'Performance point (ASCE 41)…')));
      const modes = []; if (r.modes) modes.push(['mode', 'Mode shape']); if (r.disp || r.snaps) modes.push(['deformed', 'Deformed shape + plastic hinges (no contour)'], ['contour', 'Scalar contour'], ['diagram', 'Frame force diagrams'], ['reac', 'Support reactions']);
      if (!modes.find(m => m[0] === st.mode)) st.mode = modes[0] ? modes[0][0] : 'contour';
      Pn.append(A().row('Display', A().sel_(modes.map(m => m[1]), (modes.find(m => m[0] === st.mode) || [0, ''])[1], v => { st.mode = modes.find(m => m[1] === v)[0]; st.auto = true; re(); })));
      if (st.mode === 'mode') { const ms = h('select', { onchange: e => { st.modeNo = +e.target.value; st.auto = true; re(); } }); r.modes.forEach(m => ms.append(h('option', { value: m.mode }, `Mode ${m.mode} — T=${m.T.toFixed(3)} s`))); ms.value = st.modeNo; Pn.append(A().row('Mode', ms), A().row('Animate', h('input', { type: 'checkbox', checked: st.anim, onchange: e => { st.anim = e.target.checked; re(); } }))); }
      if (st.mode === 'contour') {
        const qs = h('select', { onchange: e => { st.q = e.target.value; st.rangeMode = 'auto'; re(); } }); let grp = null, og = null;
        QS.forEach(q => { if (q.g !== grp) { grp = q.g; og = h('optgroup', { label: q.g }); qs.append(og); } og.append(h('option', { value: q.id }, q.lbl + (q.unit ? ` [${q.unit}]` : ''))); }); qs.value = st.q;
        Pn.append(A().row('Scalar', qs));
      }
      if (st.mode === 'diagram' || st.mode === 'reac') Pn.append(A().row('Component', A().sel_(COMP, st.comp, v => { st.comp = v; re(); })));
      if (st.mode === 'diagram') Pn.append(A().row('Diagram scale', h('input', { type: 'range', min: 0.2, max: 4, step: 0.1, value: st.diagScale, oninput: e => { st.diagScale = +e.target.value; A().dirtyAll(); } })));
      if (r.type === 'env' && r.disp && r.disp.min) { const sides = [['max', 'Max'], ['min', 'Min']]; if (r.forcesEnv) sides.push(['env', 'NLTHA envelope']); Pn.append(A().row('Value', A().sel_(sides.map(s => s[1]), (sides.find(s => s[0] === st.side) || sides[0])[1], v => { st.side = sides.find(s => s[1] === v)[0]; st.step = -1; st.auto = true; re(); }))); }
      sec('Model display');
      // only the options that apply to this model / case, grouped; one per line in two columns
      const ck = (lbl, key, fn, tip) => h('label', { class: 'ckit', title: tip || '' }, h('input', { type: 'checkbox', checked: !!st[key], onchange: e => { st[key] = e.target.checked; (fn || re)(); if (key === 'hinges' || key === 'cracks') this.panel(Pn); } }), lbl);
      const grp = (title, items) => { items = items.filter(Boolean); if (items.length) Pn.append(h('div', { class: 'ckgrp' }, h('div', { class: 'ckh' }, title), h('div', { class: 'ckgrid' }, ...items))); };
      const hasShell = this.sh.length > 0, hasFib = (this.ord.fibers || []).length > 0, hasHinge = this.hg.length > 0, hasDamage = hasShell || hasFib || this.mv.length > 0;
      grp('Shape', [ck('Deformed shape', 'deformed', () => { st.auto = true; re(); }), hasShell ? ck('Shell mesh lines', 'mesh') : null]);
      this.scaleInput = h('input', { type: 'number', step: 'any', value: +(+st.scale).toPrecision(3), onchange: e => { st.scale = parseFloat(e.target.value) || 1; A().dirtyAll(); } });
      if (st.deformed || st.mode === 'mode') Pn.append(A().row('Deformation scale', h('div', { style: { display: 'flex', gap: '4px' } }, this.scaleInput, h('button', { class: 'btn', onclick: () => { st.auto = true; A().dirtyAll(); } }, 'Auto'))));
      if (st.mode !== 'mode') {
        grp('Plastic hinges', hasHinge ? [ck('Show hinges', 'hinges', null, 'B / IO / LS / CP / C / E markers at the member ends'), st.hinges ? ck('Include elastic (A)', 'hingeAll') : null, st.hinges ? ck('Max over the history', 'hingeEnv', re, 'Worst state reached at any step instead of the current step') : null] : []);
        grp('Damage', hasDamage ? [ck('Cracks', 'cracks', null, 'Crack pattern from concrete strains'), ck('Yield / crushing', 'yieldMk', null, 'Rebar yield and concrete crushing markers'), hasShell ? ck('Principal vectors', 'vectors') : null] : []);
        if (st.cracks && hasDamage) Pn.append(A().row('Min. crack (mm)', h('input', { type: 'number', step: 0.01, value: st.crackMin, onchange: e => { st.crackMin = parseFloat(e.target.value) || 0; A().dirtyAll(); } })));
        grp('Overlays', [st.mode === 'contour' ? ck('Min / Max labels', 'minmax') : null, r.mon ? ck('Monitor chart', 'monitor', null, 'Small base shear chart in the corner of the view') : null]);
      }
      if (st.mode === 'contour') {
        sec('Color scale');
        Pn.append(A().row('Number of bands', h('input', { type: 'number', min: 0, max: 40, value: st.bands, onchange: e => { st.bands = Math.max(0, Math.min(40, parseInt(e.target.value) || 0)); A().dirtyAll(); } })),
          A().row('Palette', A().sel_(['atena', 'diverging', 'grey'], st.pal, v => { st.pal = v; A().dirtyAll(); })),
          A().row('Nodal smoothing', h('input', { type: 'checkbox', checked: st.smooth, onchange: e => { st.smooth = e.target.checked; re(); } })),
          A().row('Range', A().sel_(['auto', 'manual'], st.rangeMode, v => { st.rangeMode = v; if (v === 'manual' && this.F) { st.vmin = +this.F.min.toPrecision(3); st.vmax = +this.F.max.toPrecision(3); } re(); })));
        if (st.rangeMode === 'manual') Pn.append(A().row('Min / Max', h('div', { style: { display: 'flex', gap: '4px' } }, h('input', { type: 'number', step: 'any', value: st.vmin, onchange: e => { st.vmin = parseFloat(e.target.value); A().dirtyAll(); } }), h('input', { type: 'number', step: 'any', value: st.vmax, onchange: e => { st.vmax = parseFloat(e.target.value); A().dirtyAll(); } }))));
      }
      sec('Visibility');
      Pn.append(h('div', {}, ...['Column', 'Beam', 'Brace', 'Slab', 'Wall'].map(k => h('label', { style: { display: 'inline-flex', gap: '4px', marginRight: '8px', fontSize: '12px' } }, h('input', { type: 'checkbox', checked: st.vis[k] !== false, onchange: e => { st.vis[k] = e.target.checked; re(); } }), { Column: 'Columns', Beam: 'Beams', Brace: 'Braces', Slab: 'Slabs', Wall: 'Walls' }[k]))));
      const stories = (R.model.stories || []).map(s => s.z); const zo = [this.zmin, ...stories, this.zmax].filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b);
      const zsel = (val, on) => { const s = h('select', { onchange: e => on(+e.target.value) }); zo.forEach(z => s.append(h('option', { value: z }, 'Z = ' + z.toFixed(2)))); s.value = zo.reduce((b, z) => Math.abs(z - val) < Math.abs(b - val) ? z : b, zo[0]); return s; };
      Pn.append(A().row('Z cut from/to', h('div', { style: { display: 'flex', gap: '4px' } }, zsel(Math.max(st.zlo, this.zmin), v => { st.zlo = v; re(); }), zsel(Math.min(st.zhi, this.zmax), v => { st.zhi = v; re(); }))));
      Pn.append(A().row('Background', A().sel_(['light', 'dark'], st.bg, v => { st.bg = v; this.refresh(); })));
      const info = h('div', { class: r.ok === false ? 'note' : 'okbox' }, (r.ok === false ? '⚠ ' : '✓ ') + (r.msg || '') + (r.time != null ? ` · ${r.time} s` : ''));
      if (r.conv && r.conv.how.length) { const hw = r.conv.how, nOk = hw.filter(x => x === 0).length, nAlt = hw.filter(x => x > 0).length, nBad = hw.filter(x => x < 0).length;
        Pn.append(h('div', { class: nBad ? 'note' : 'okbox', style: { marginTop: '4px' } }, `Convergence: ${hw.length} steps · ${nOk} Newton · ${nAlt} other algorithm / substeps · ${nBad} not converged`,
          h('div', { class: 'btns', style: { marginTop: '4px' } }, h('button', { class: 'btn', onclick: () => this.addChart({ type: 'custom', kind: 'conv', cases: [st.key], q: 'it', title: 'Convergence: iterations per step — ' + st.key }) }, '+ Iterations chart'),
            h('button', { class: 'btn', onclick: () => this.addChart({ type: 'custom', kind: 'conv', cases: [st.key], q: 'norm', title: 'Convergence: residual norm — ' + st.key }) }, '+ Norm chart')))); }
      Pn.append(info);
      if (r.modes && st.mode === 'mode') { const tb = h('table', { class: 't', style: { marginTop: '6px', fontSize: '11px' } }, h('tr', {}, ...['Mode', 'T (s)', 'Ux', 'Uy', 'ΣUx', 'ΣUy'].map(t => h('th', {}, t)))); r.modes.slice(0, 15).forEach(m => tb.append(h('tr', { style: { cursor: 'pointer' }, onclick: () => { st.modeNo = m.mode; st.auto = true; re(); } }, h('td', {}, String(m.mode)), h('td', {}, m.T.toFixed(4)), h('td', {}, (m.Ux * 100).toFixed(1) + '%'), h('td', {}, (m.Uy * 100).toFixed(1) + '%'), h('td', {}, (m.SumUx * 100).toFixed(1) + '%'), h('td', {}, (m.SumUy * 100).toFixed(1) + '%')))); Pn.append(tb); }
      if (this.picked) Pn.append(this.pickedInfo());
      if (r.snaps && r.snaps.length > 1) Pn.append(h('div', { class: 'btns' }, h('button', { class: 'btn pri', onclick: () => OS.Dash.open() }, '▶ Response dashboard'), h('button', { class: 'btn', onclick: () => OS.PostX.animate() }, 'Video of the view')));
      if (Object.values(R.cases).some(c => c.modes)) Pn.append(h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => this.modalWindow() }, '▦ Modal results: periods, frequencies, mass participation')));
      Pn.append(h('div', { class: 'btns' }, h('button', { class: 'btn', title: 'All step series, capacity curve + backbone, histories, story results, modes, convergence and hinges of this case in one .xlsx', onclick: () => this.exportAllXLSX() }, '⤓ Export all data to Excel')));
      sec('Charts & tables');
      Pn.append(h('div', { class: 'btns' }, h('button', { class: 'btn pri', onclick: () => this.chartDialog() }, '+ Add Chart'), h('button', { class: 'btn', onclick: () => { this.dockTab = 'tables'; this.renderDock(); } }, 'Tables')),
        h('div', { class: 'small muted' }, `Run ${R.meta.date} · OpenSees ${R.meta.opensees} · ${R.meta.runtime} s`));
      if (R.log) Pn.append(h('details', {}, h('summary', { class: 'small' }, 'Log runner'), h('div', { class: 'code', style: { maxHeight: '220px', overflow: 'auto' } }, R.log.join('\n'))));
    },
    pickedInfo() {
      const o = this.picked, d = this.data(), st = this.st, box = h('div');
      if (o.kindPick === 'rframe') {
        box.append(h('h4', {}, `Element e${o.tag} · ${o.kind} · ${o.sec}`), h('div', { class: 'small muted' }, `Length ${o.L} m`));
        const F = d.forces && d.forces[o.tag];
        if (F) { const n = this.nst, tb = h('table', { class: 't' }, h('tr', {}, h('th', {}, 'x/L'), ...COMP.map(c => h('th', {}, c)))); for (let k = 0; k < n; k++) tb.append(h('tr', {}, h('td', {}, (k / (n - 1)).toFixed(2)), ...COMP.map((c, ci) => h('td', {}, OS.fmt(F[ci * n + k]))))); box.append(h('div', { style: { overflowX: 'auto', fontSize: '11px' } }, tb)); }
        const hi = this.hgOf.get(o.tag);
        if (hi && hi.length) { const tb = h('table', { class: 't', style: { fontSize: '11px' } }, h('tr', {}, ...['End', 'θp (rad)', 'Status', 'IO', 'LS', 'CP', 'a', 'b'].map(t => h('th', {}, t))));
          hi.forEach(i => { const g = this.hg[i], tp = d.hp ? d.hp[i] || 0 : 0, lv = this.hingeLv(i, tp), ac = g.ac || {}; tb.append(h('tr', {}, h('td', {}, g.end.toUpperCase() + (g.kind === 'lumped' ? ' (terpusat)' : ' (fiber)')), h('td', {}, tp.toFixed(5)), h('td', { style: { color: OS.Hinge.color[lv], fontWeight: 'bold' } }, lv), ...['IO', 'LS', 'CP', 'a', 'b'].map(k => h('td', {}, (+ac[k] || 0).toFixed(4))))); });
          box.append(h('div', { class: 'small muted' }, 'Plastic hinges · criteria: ' + ((this.hg[hi[0]].ac || {}).src || '-')), tb);
          const rr = this.cur(); if (rr && rr.mon && rr.mon.hingeHist) box.append(h('div', { class: 'btns' }, ...hi.map(i => h('button', { class: 'btn', onclick: () => this.addChart({ type: 'hingeMT', key: st.key, hinge: i }) }, `+ M–θp curve, end ${this.hg[i].end.toUpperCase()}`)))); }
        const ss = this.frameStations(o, d);
        if (ss) { const tb = h('table', { class: 't', style: { fontSize: '11px' } }, h('tr', {}, ...['x/L', 'ε+y', 'ε−y', 'ε+z', 'ε−z', 'εs max', 'εs min'].map(t => h('th', {}, t)))); ss.forEach(s => tb.append(h('tr', {}, h('td', {}, s.x.toFixed(2)), ...s.f.map(v => h('td', {}, (v * 1000).toFixed(3) + '‰'))))); box.append(h('div', { class: 'small muted' }, 'Extreme fiber & rebar strains'), h('div', { style: { overflowX: 'auto' } }, tb)); if (d.fib.get(o.tag) && OS.FiberView) box.append(h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => OS.FiberView.open(this, o) }, 'Fiber section viewer…'))); }
        if (F) box.append(h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => this.addChart({ type: 'diagram', key: st.key, src: st.src, tag: o.tag, comp: st.comp, side: st.side }) }, '+ Chart of this element’s diagram')));
      } else {
        const sd = d.shell.get(o.tag); box.append(h('h4', {}, `Shell e${o.tag} · ${o.kind}`));
        if (sd) { const tb = h('table', { class: 't', style: { fontSize: '11px' } }); const f = this.shellStress(sd, o.tag); const inf = this.shInfo[o.tag] || {};
          [['N11 / N22 / N12 (kN/m)', sd.N.map(OS.fmt).join(' / ')], ['M11 / M22 / M12 (kNm/m)', sd.M.map(OS.fmt).join(' / ')], ['σ1 / σ2 face +z (MPa)', `${OS.fmt(f[0].s1)} / ${OS.fmt(f[0].s2)}`], ['σ1 / σ2 face −z (MPa)', `${OS.fmt(f[1].s1)} / ${OS.fmt(f[1].s2)}`], ['ε1 +z / −z (‰)', sd.ep.map(v => (v * 1000).toFixed(3)).join(' / ')], ['Est. crack width (mm)', OS.fmt(this.shellVal('W', sd, o.tag))], ['Thickness / ft', `${(inf.t * 1000).toFixed(0)} mm / ${((inf.ft || 0) / 1000).toFixed(2)} MPa`]].forEach(([a, b]) => tb.append(h('tr', {}, h('td', {}, a), h('td', {}, b))));
          box.append(tb); }
      }
      return box;
    },
    // ---------- dock ----------
    renderDock() {
      const d = $('#dock'); d.innerHTML = '';
      const tab = (k, t) => h('button', { class: 'tb' + (this.dockTab === k ? ' on' : ''), onclick: () => { this.dockTab = k; this.renderDock(); } }, t);
      d.append(h('div', { class: 'docktabs' }, tab('charts', `Charts (${this.charts.length})`), tab('tables', 'Tables'), h('span', { class: 'sp' }),
        h('button', { class: 'btn', onclick: () => this.chartDialog() }, '+ Add Chart'), h('button', { class: 'btn', title: 'All model and result tables, Excel export (Ctrl+T)', onclick: () => OS.Tables.open('Story drifts') }, 'Show Tables…'), h('button', { class: 'tb', title: 'Shrink/enlarge panel', onclick: () => { d.style.maxHeight = d.style.maxHeight === '30vh' ? '55vh' : d.style.maxHeight === '55vh' ? '7vh' : '30vh'; A().viewer.resize(); } }, '⇕')));
      if (this.dockTab === 'charts') { const g = h('div', { class: 'cards' }); this.charts.forEach(c => g.append(this.card(c))); if (!this.charts.length) g.append(h('div', { class: 'muted' }, 'No charts yet. Click "+ Add Chart".')); d.append(g); setTimeout(() => this.charts.forEach(c => this.drawChart(c)), 30); }
      else d.append(this.tables());
      setTimeout(() => A().viewer.resize(), 40);
    },
    forcesOf(tag) { const d = this.data(); return d && d.forces ? d.forces[tag] : null; },
    compVals(F, c) { const n = this.nst, k = COMP.indexOf(c); return F ? F.slice(k * n, k * n + n) : null; },
    // ---------- chart data catalogue (everything the runner records per step) ----------
    topStory() { const st = (this.R.model.stories || []); return st.length ? st.reduce((a, b) => b.z > a.z ? b : a).name : null; },
    seriesCat(r) {
      const out = []; if (!r) return out; const m = r.mon, B = this.R.building || {}, W = B.W || 1, H = B.H || 1;
      if (m) {
        out.push(['step', 'Step no.', () => m.x.map((_, i) => i)], ['x', m.xname, () => m.x]);
        ['X', 'Y', 'Z'].forEach((d, i) => out.push(['V' + d, `Base shear V${d} (kN)`, () => m.V.map(v => v[i])]));
        out.push(['VWx', 'Base shear coefficient Vx/W', () => m.V.map(v => v[0] / W)], ['VWy', 'Base shear coefficient Vy/W', () => m.V.map(v => v[1] / W)]);
        const top = this.topStory(), ts = m.stories && m.stories[top];
        if (ts) out.push(['roofUx', 'Roof displacement Ux (m)', () => ts.ux], ['roofUy', 'Roof displacement Uy (m)', () => ts.uy], ['roofRx', 'Roof drift Ux/H', () => ts.ux.map(v => v / H)], ['roofRy', 'Roof drift Uy/H', () => ts.uy.map(v => v / H)]);
        Object.entries(m.stories || {}).forEach(([nm, sv]) => { if (!sv.vx.some(v => v)) { if (!sv.ux.some(v => v)) return; } [['ux', 'Ux (m)'], ['uy', 'Uy (m)'], ['dx', 'drift X'], ['dy', 'drift Y'], ['vx', 'story shear X (kN)'], ['vy', 'story shear Y (kN)']].forEach(([k, l]) => out.push([`st:${nm}:${k}`, `${nm} — ${l}`, () => sv[k]])); });
        Object.entries(m.series || {}).forEach(([nm, u]) => out.push(['mon:' + nm, `Monitor ${nm} (${(m.dof || {})[nm] || ''}) (m)`, () => u]));
        { const ge = OS.PostX.globalEnergy(r); if (ge) out.push(['Eglob', 'Cumulative energy ∫V·du (kNm)', () => ge]); }
        if (m.hinge) Object.keys(m.hinge).filter(k => k !== 'A').forEach(k => out.push(['h:' + k, `Hinges at state ${k}`, () => m.hinge[k]]));
        if (r.hist && r.caseType === 'TimeHistory') out.push(['ag', 'Ground acceleration (g)', () => m.x.map(t => lerp(r.hist.time, r.hist.ag, t))]);
      }
      return out;
    },
    profile(r, q, mode, amp) {
      const st = (this.R.model.stories || []).slice().sort((a, b) => a.z - b.z); if (!st.length || !r) return null;
      const map = { ux: 'ux', uy: 'uy', dx: 'driftX', dy: 'driftY', vx: 'vx', vy: 'vy' };
      let vals = null;
      if (mode === 'env' && r.mon && r.mon.stories) vals = st.map(s => { const a = (r.mon.stories[s.name] || {})[q] || []; return a.reduce((m, v) => Math.max(m, Math.abs(v)), 0); });
      else if (r.stories) { const byN = Object.fromEntries(r.stories.map(x => [x.name, x])); vals = st.map(s => Math.abs((byN[s.name] || {})[map[q]] || 0)); }
      else return null;
      if (amp && (q === 'ux' || q === 'uy' || q === 'dx' || q === 'dy')) vals = vals.map(v => v * amp);
      return { st, vals };
    },
    chartCustom(c) {
      const R = this.R, sers = [], marks = [], pal = ['#1663c7', '#d9480f', '#2b8a3e', '#7048e8', '#c2255c', '#0c8599', '#e67700', '#495057'];
      const getR = (k) => R.cases[k] || (R.combos || {})[k];
      const QL = { ux: 'Displacement X (m)', uy: 'Displacement Y (m)', dx: 'Story drift X', dy: 'Story drift Y', vx: 'Story shear X (kN)', vy: 'Story shear Y (kN)' };
      const multi = (c.cases || []).length > 1;
      if (c.kind === 'conv') { // convergence per analysis step: iterations or residual norm; colour = how the step converged
        const r = getR((c.cases || [])[0]), cv = r && r.conv; if (!cv || !cv.it.length) return null;
        const idx = cv.it.map((_, i) => i + 1), val = c.q === 'norm' ? cv.norm.map(v => v > 0 ? Math.log10(v) : null) : cv.it;
        const cat = (f) => { const x = [], y = []; cv.how.forEach((hw, i) => { if (f(hw) && val[i] != null) { x.push(idx[i]); y.push(val[i]); } }); return { x, y }; };
        const ok = cat(hw => hw === 0), alt = cat(hw => hw > 0), bad = cat(hw => hw < 0), na = cv.how.length;
        const ser = [{ name: c.q === 'norm' ? 'log10 residual norm' : 'Iterations', x: idx, y: val.map(v => v == null ? 0 : v), color: '#9aa7b8' }];
        if (ok.x.length) ser.push(Object.assign({ name: `Converged — Newton (${ok.x.length})`, color: '#2b8a3e', pts: true }, ok));
        if (alt.x.length) ser.push(Object.assign({ name: `Converged — other algorithm / substeps (${alt.x.length})`, color: '#e67700', pts: true }, alt));
        if (bad.x.length) ser.push(Object.assign({ name: `NOT converged (${bad.x.length})`, color: '#c92a2a', pts: true }, bad));
        return { title: c.title || `Convergence — ${c.cases[0]} (${na} steps)`, xl: 'Analysis step', yl: c.q === 'norm' ? 'log10 (last residual norm)' : 'Iterations per step', series: ser, refs: c.refs || [] };
      }
      if (c.kind === 'profile') {
        const amp = c.amp ? (+c.Cd || 1) / (+c.Ie || 1) : 0;
        (c.cases || []).forEach(k => (c.q || []).forEach(q => {
          const p = this.profile(getR(k), q, c.pmode, amp); if (!p) return; const x = [], y = [];
          const stepQ = q === 'dx' || q === 'dy' || q === 'vx' || q === 'vy';
          if (stepQ) { for (let i = 1; i < p.st.length; i++) { x.push(p.vals[i], p.vals[i]); y.push(p.st[i - 1].z, p.st[i].z); } }
          else p.st.forEach((s, i) => { x.push(p.vals[i]); y.push(s.z); });
          sers.push({ name: (multi ? k + ': ' : '') + QL[q] + (amp && q !== 'vx' && q !== 'vy' ? ` ×${amp.toFixed(2)}` : ''), x: x.map(v => v * (+c.sx || 1)), y, color: pal[sers.length % pal.length] });
        }));
        // profile at the step shown in the viewport (step bar / playback), drawn over the final / envelope profile
        const st = this.st, rk = (c.cases || []).includes(st.key) ? getR(st.key) : null;
        if (rk && st.step >= 0 && rk.snaps && rk.snaps[st.step] && rk.mon && rk.mon.stories) {
          const s0 = rk.snaps[st.step], s1 = rk.snaps[st.step + 1], kf = s0.step + (st.tw && s1 ? (s1.step - s0.step) * st.tw : 0), k0 = Math.floor(kf), t = kf - k0;
          const rows = (rk.stories || []).slice().sort((a, b) => a.z - b.z);
          (c.q || []).forEach(q => { const x = [], y = [], at = (nm) => { const a = (rk.mon.stories[nm] || {})[q]; if (!a || !a.length) return 0; const i = Math.min(a.length - 1, k0), j = Math.min(a.length - 1, k0 + 1); return (a[i] + (a[j] - a[i]) * t) * (amp && q !== 'vx' && q !== 'vy' ? amp : 1); };
            const v = rows.map(r_ => at(r_.name)), stepQ = q === 'dx' || q === 'dy' || q === 'vx' || q === 'vy';
            if (stepQ) { for (let i = 1; i < rows.length; i++) { x.push(v[i], v[i]); y.push(rows[i - 1].z, rows[i].z); } } else rows.forEach((r_, i) => { x.push(v[i]); y.push(r_.z); });
            sers.push({ name: `${QL[q]} — step ${Math.round(kf)}`, x: x.map(w => w * (+c.sx || 1)), y, color: '#c92a2a', dash: [6, 3] }); });
        }
        return { title: c.title || `Story profile — ${(c.cases || []).join(', ')}`, xl: c.xl || (c.q || []).map(q => QL[q]).join(' / '), yl: c.yl || 'Elevation (m)', series: sers, profile: true, refs: c.refs || [] };
      }
      (c.cases || []).forEach(k => {
        const r = getR(k), cat = Object.fromEntries(this.seriesCat(r).map(([id, l, g]) => [id, [l, g]])); const xs = cat[c.x]; if (!xs) return;
        const X = xs[1]().map(v => (c.absX ? Math.abs(v) : v) * (+c.sx || 1));
        (c.ys || []).forEach(yid => { const ys = cat[yid]; if (!ys) return; const Y = ys[1]().map(v => (c.absY ? Math.abs(v) : v) * (+c.sy || 1)); sers.push({ name: (multi ? k + ': ' : '') + ys[0], x: X, y: Y, color: pal[sers.length % pal.length] });
          if (c.hingeMarks !== false && r && r.mon && r.mon.hingeFirst) Object.entries(r.mon.hingeFirst).forEach(([lv, o]) => { if (o.i < X.length) marks.push({ x: X[o.i], y: Y[o.i], lv }); }); });
      });
      const first = getR((c.cases || [])[0]), cat0 = Object.fromEntries(this.seriesCat(first).map(([id, l]) => [id, l]));
      return { marks, title: c.title || `${(c.ys || []).map(y => cat0[y] || y).join(', ')} vs ${cat0[c.x] || c.x}`, xl: c.xl || cat0[c.x] || c.x, yl: c.yl || (c.ys || []).map(y => cat0[y] || y).join(' / '), series: sers, refs: c.refs || [], scatter: c.style === 'scatter' };
    },
    presets() {
      const R = this.R, ks = Object.keys(R.cases), has = (f) => ks.filter(k => f(R.cases[k]));
      const lin = has(c => c.stories && c.stories.length > 1 && ['ResponseSpectrum', 'LinearStatic'].includes(c.caseType)), rs = has(c => c.caseType === 'ResponseSpectrum');
      const nl = has(c => c.mon), th = has(c => c.caseType === 'TimeHistory'), po = has(c => c.caseType === 'Pushover');
      const top = this.topStory(), s1 = (R.model.stories || []).find(s => s.z > Math.min(...R.model.stories.map(t => t.z)))?.name;
      return [
        ['Story shear (profile)', { kind: 'profile', cases: rs.length ? rs : lin.slice(0, 2), q: ['vx', 'vy'], pmode: 'final' }],
        ['Story drift + SNI limit (Cd/Ie)', { kind: 'profile', cases: rs.length ? rs : lin.slice(0, 2), q: ['dx', 'dy'], pmode: 'final', amp: true, Cd: 5.5, Ie: 1.0, refs: [{ axis: 'x', v: 0.02, label: 'Δa/hsx = 0.020' }] }],
        ['Story displacement (profile)', { kind: 'profile', cases: rs.length ? rs : lin.slice(0, 2), q: ['ux', 'uy'], pmode: 'final' }],
        ['Max story drift — NLTHA/pushover (envelope)', { kind: 'profile', cases: nl, q: ['dx', 'dy'], pmode: 'env', refs: [{ axis: 'x', v: 0.02, label: '0.020' }] }],
        ['Max story shear — NLTHA/pushover (envelope)', { kind: 'profile', cases: nl, q: ['vx', 'vy'], pmode: 'env' }],
        ['Capacity curve: roof drift vs V/W', { kind: 'xy', cases: po.length ? po : nl, x: 'roofRx', ys: ['VWx'], absX: true, absY: true }],
        ...(() => { const ida = Object.keys(R.cases).filter(k => R.cases[k].ida), th = Object.keys(R.cases).filter(k => R.cases[k].residualDrift); return [
          ...(ida.length ? [['IDA curves (max drift vs IM)', { kind: 'ida', key: ida[0] }], ['Fragility curves (lognormal)', { kind: 'fragility', key: ida[0] }]] : []),
          ...(th.length ? [['Residual story drift (NLTHA)', { kind: 'storyval', cases: th, q: 'residualDrift', refs: [{ axis: 'x', v: 0.005, label: '0.5% (common repairability limit)' }] }], ['Peak floor acceleration (PFA)', { kind: 'storyval', cases: th, q: 'pfa' }], ['Max story drift (NLTHA)', { kind: 'storyval', cases: th, q: 'driftEnv' }]] : [])]; })(),
        ['Convergence: iterations per step', { kind: 'conv', cases: has(c => c.conv).slice(0, 1), q: 'it' }],
        ['Convergence: residual norm per step', { kind: 'conv', cases: has(c => c.conv).slice(0, 1), q: 'norm' }],
        ['Hinges per state vs roof drift (pushover)', { kind: 'xy', cases: (po.length ? po : nl).slice(0, 1), x: 'roofRx', ys: ['h:B', 'h:IO', 'h:LS', 'h:CP', 'h:C', 'h:E'], absX: true, hingeMarks: false }],
        ['Story hysteresis: drift vs shear (story 1)', { kind: 'xy', cases: th.length ? th : nl, x: `st:${s1}:dx`, ys: [`st:${s1}:vx`] }],
        ['Global hysteresis: roof drift vs base shear', { kind: 'xy', cases: th.length ? th : nl, x: 'roofRx', ys: ['VX'] }],
        ...(th.length ? [['Base shear vs time', { kind: 'xy', cases: th.slice(0, 1), x: 'x', ys: ['VX', 'VY'], title: 'Base shear vs time', hingeMarks: false }],
          ['Roof displacement vs time', { kind: 'xy', cases: th.slice(0, 1), x: 'x', ys: ['roofUx', 'roofUy'], title: 'Roof displacement vs time', hingeMarks: false }],
          ['Ground acceleration vs time', { kind: 'xy', cases: th.slice(0, 1), x: 'x', ys: ['ag'], title: 'Ground acceleration vs time', hingeMarks: false }],
          ['Hysteresis: roof displacement vs base shear', { kind: 'xy', cases: th.slice(0, 1), x: 'roofUx', ys: ['VX'], title: 'Hysteresis: roof displacement vs base shear' }],
          ['Energy vs time', { kind: 'xy', cases: th.slice(0, 1), x: 'x', ys: ['Eglob'], title: 'Cumulative energy vs time', hingeMarks: false }]] : []),
        ['Roof drift history', { kind: 'xy', cases: th.length ? th : nl, x: 'x', ys: ['roofRx', 'roofRy'] }],
        ['Base shear history', { kind: 'xy', cases: th.length ? th : nl, x: 'x', ys: ['VX', 'VY'] }],
        ['Monitor: displacement vs base shear', { kind: 'xy', cases: nl, x: Object.keys((R.cases[nl[0]] || {}).mon?.series || {}).map(n => 'mon:' + n)[0] || 'roofUx', ys: ['VX'], absX: true, absY: true }],
      ].filter(([, c]) => c.key || (c.cases || []).length);
    },
    autoCharts() {
      const R = this.R, P_ = this.presets(), want = ['Base shear vs time', 'Roof displacement vs time', 'Convergence: iterations per step', 'IDA curves (max drift vs IM)', 'Fragility curves (lognormal)', 'Residual story drift (NLTHA)', 'Story shear (profile)', 'Story drift + SNI limit (Cd/Ie)', 'Capacity curve: roof drift vs V/W', 'Story hysteresis: drift vs shear (story 1)', 'Max story drift — NLTHA/pushover (envelope)'];
      P_.filter(([n]) => want.includes(n)).sort((a, b) => want.indexOf(a[0]) - want.indexOf(b[0])).forEach(([n, c]) => this.charts.push(Object.assign({ id: OS.uid('c'), type: 'custom', title: n }, OS.clone(c))));
      const modal = Object.entries(R.cases).find(([, c]) => c.modes); if (modal) this.charts.push({ id: OS.uid('c'), type: 'modal', key: modal[0] });
    },
    addChart(c) { c.id = OS.uid('c'); this.charts.push(c); this.dockTab = 'charts'; this.renderDock(); A().toast('Chart added'); },
    chartData(c) {
      if (c.type === 'custom' && ['ida', 'fragility', 'storyval'].includes(c.kind)) return OS.Perf.chartData(c, this.R);
      if (c.type === 'hingeMT') return OS.PostX.hingeChart(c);
      if (c.type === 'custom') return this.chartCustom(c);
      const R = this.R; const r = (c.src === 'combos' ? R.combos : R.cases)[c.key] || R.cases[c.key] || (R.combos || {})[c.key]; if (!r) return null;
      if (c.type === 'mon' && r.mon) { const m = r.mon, di = { X: 0, Y: 1, Z: 2 }[r.dir || 'X'] ?? 0; const ser = Object.entries(m.series || {}).map(([nm, u]) => ({ name: `${nm} (${(m.dof || {})[nm] || ''})`, x: u, y: m.V.map(v => Math.abs(v[di])) })); return { title: `Monitor — ${c.key}`, xl: 'Monitor joint displacement (m)', yl: 'Base shear |V| (kN)', series: ser.length ? ser : [{ name: m.xname, x: m.x, y: m.V.map(v => Math.abs(v[di])) }] }; }
      if (c.type === 'monx' && r.mon) { const m = r.mon; return { title: `Monitor vs ${m.xname} — ${c.key}`, xl: m.xname, yl: 'monitor value (m, rad, kN, kNm, strain)', series: Object.entries(m.series || {}).map(([nm, u]) => ({ name: nm, x: m.x, y: u })) }; }
      if (c.type === 'pushover' && r.curve) return { title: `Pushover curve — ${c.key}`, xl: 'Roof displacement (m)', yl: 'Base shear (kN)', series: [{ name: c.key, x: r.curve.disp, y: r.curve.shear }] };
      if (c.type === 'th' && r.hist) { const lab = { roof: 'Roof displacement (m)', base: 'Base shear (kN)', ag: 'Ground acceleration (g)' }; if (c.y.startsWith('story:')) { const s = c.y.slice(6); return { title: `${s} — ${c.key}`, xl: 'time (s)', yl: 'displacement (m)', series: [{ name: s, x: r.hist.time, y: r.storyHist[s] }] }; } return { title: `${lab[c.y]} — ${c.key}`, xl: 'time (s)', yl: lab[c.y], series: [{ name: c.y, x: r.hist.time, y: r.hist[c.y] }] }; }
      if (c.type === 'hyst' && r.hist) return { title: `Global hysteresis — ${c.key}`, xl: 'Roof displacement (m)', yl: 'Base shear (kN)', series: [{ name: c.key, x: r.hist.roof, y: r.hist.base }] };
      if (c.type === 'story') {
        const rows = (r.stories || []); if (!rows.length) return null; const z = rows.map(s => s.z);
        if (c.q === 'driftEnv' && r.driftEnv) return { title: `Max story drift — ${c.key}`, xl: 'drift ratio', yl: 'elevation (m)', series: [{ name: 'drift ' + (r.dir || ''), x: rows.map(s => r.driftEnv[s.name] || 0), y: z }], step: true };
        if (c.q === 'drift') return { title: `Story drift — ${c.key}`, xl: 'drift ratio', yl: 'elevation (m)', series: [{ name: 'Drift X', x: rows.map(s => Math.abs(s.driftX)), y: z }, { name: 'Drift Y', x: rows.map(s => Math.abs(s.driftY)), y: z }], step: true };
        return { title: `Story displacement — ${c.key}`, xl: 'displacement (m)', yl: 'elevation (m)', series: [{ name: 'Ux', x: rows.map(s => s.ux), y: z }, { name: 'Uy', x: rows.map(s => s.uy), y: z }] };
      }
      if (c.type === 'modal' && r.modes) return { title: `Cumulative mass participation — ${c.key}`, xl: 'Mode', yl: 'Σ mass ratio', series: [{ name: 'ΣUx', x: r.modes.map(m => m.mode), y: r.modes.map(m => m.SumUx) }, { name: 'ΣUy', x: r.modes.map(m => m.mode), y: r.modes.map(m => m.SumUy) }], bars: r.modes.map(m => m.T) };
      if (c.type === 'diagram') { const F = (r.forces && (r.forces[c.side] || r.forces.max) || {})[c.tag]; if (!F) return null; const f = this.fr.find(x => x.tag === c.tag); const xs = Array.from({ length: this.nst }, (_, k) => +(k * f.L / (this.nst - 1)).toFixed(3)); return { title: `${c.comp} element e${c.tag} (${f.sec}) — ${c.key}`, xl: 'x (m)', yl: COMP_LBL[c.comp], series: [{ name: c.comp, x: xs, y: this.compVals(F, c.comp) }] }; }
      if (c.type === 'xy' && r.hist) { const get = (k) => k === 'time' ? r.hist.time : k.startsWith('story:') ? r.storyHist[k.slice(6)] : r.hist[k]; return { title: `${c.yk} vs ${c.xk} — ${c.key}`, xl: c.xk, yl: c.yk, series: [{ name: c.yk, x: get(c.xk), y: get(c.yk) }] }; }
      if (c.type === 'compare') { const ser = c.keys.map(k => { const rr = R.cases[k]; return rr && rr.curve ? { name: k, x: rr.curve.disp, y: rr.curve.shear } : rr && rr.hist ? { name: k, x: rr.hist.time, y: rr.hist.roof } : null; }).filter(Boolean); return { title: 'Comparison', xl: 'x', yl: 'y', series: ser }; }
      return null;
    },
    // chart data + optional backbone (skeleton) of every line series
    chartDataBB(c) {
      const d = this.chartData(c); if (!d || !c.bb) return d;
      const extra = d.series.filter(sr => !sr.pts && sr.x.length > 2).map(sr => { const b = OS.backbone(sr.x, sr.y); return { name: (sr.name || '') + ' backbone', x: b.x, y: b.y, color: '#111111' }; });
      return Object.assign({}, d, { series: d.series.concat(extra) });
    },
    exportXLSX(c) {
      const d = this.chartDataBB(c); if (!d) return;
      OS.XLSX.save(d.title.replace(/[^\w\-]+/g, '_'), [{ name: 'Chart data', rows: OS.XLSX.fromSeries(d.series, d.xl, d.yl) }, { name: 'Info', rows: [['Title', d.title], ['x axis', d.xl], ['y axis', d.yl], ['Case', c.key || (c.cases || []).join(', ')], ['Backbone', c.bb ? 'included (points where the response exceeds its previous maximum excursion)' : 'not included'], ['Units', 'kN, m, s (as in the axis labels)'], ['Program', 'OpenSees Studio ' + (OS.APP_VERSION || '') + ' · OpenSees ' + ((this.R && this.R.meta && this.R.meta.opensees) || '')]] }]);
    },
    // modal results: periods, frequencies, participation factors, effective modal masses and mass participation ratios
    modalTable(key) {
      const R = this.R, mc = key && R.cases[key] && R.cases[key].modes ? [key, R.cases[key]] : Object.entries(R.cases).find(([, c]) => c.modes);
      const head = ['Mode', 'T (s)', 'f (Hz)', 'ω (rad/s)', 'Γx', 'Γy', 'Meff,x (t)', 'Meff,y (t)', 'Meff,z (t)', 'Ux (ratio)', 'Uy (ratio)', 'Uz (ratio)', 'ΣUx', 'ΣUy', 'ΣUz', 'Dominant'];
      if (!mc) return { head, rows: [], key: null };
      const rows = mc[1].modes.map(m => { const d = [['X', m.Ux], ['Y', m.Uy], ['Z', m.Uz]].sort((a, b) => b[1] - a[1])[0];
        return [m.mode, m.T, m.f, m.omega ?? (m.T ? 2 * Math.PI / m.T : ''), m.Gx ?? '', m.Gy ?? '', m.Mx ?? '', m.My ?? '', m.Mz ?? '', m.Ux, m.Uy, m.Uz, m.SumUx, m.SumUy, m.SumUz, d[1] > 0.05 ? 'translation ' + d[0] : 'torsion / local']; });
      return { head, rows, key: mc[0] };
    },
    modalWindow() {
      const t = this.modalTable(); if (!t.key) return OS.say('No modal case in these results. Add a Modal case (Define › Load Cases) and run it.');
      const m = this.R.cases[t.key].modes, W = (this.R.building || {}).W;
      const n90 = (k) => { const i = m.findIndex(q => q[k] >= 0.9); return i >= 0 ? `mode ${m[i].mode}` : `not reached with ${m.length} modes`; };
      const tb = h('table', { class: 't', style: { fontSize: '12px' } }, h('tr', {}, ...t.head.map(x => h('th', {}, x))));
      t.rows.forEach(r => tb.append(h('tr', { style: { cursor: 'pointer' }, title: 'Show this mode shape in the 3D view', onclick: () => { OS.Dlg.close(); this.setCase(t.key); this.st.mode = 'mode'; this.st.modeNo = r[0]; this.st.auto = true; this.cache = {}; this.refresh(); A().refreshProps && A().refreshProps(); } }, ...r.map((v, i) => h('td', { style: i === 15 ? {} : { textAlign: 'right' } }, typeof v === 'number' ? (i === 0 ? String(v) : i >= 9 && i <= 14 ? (v * 100).toFixed(2) + ' %' : OS.fmt(v)) : String(v))))));
      const cv = h('canvas', { style: { width: '100%', height: '240px' } });
      setTimeout(() => OS.Plot(cv, [{ name: 'ΣUx', x: m.map(q => q.mode), y: m.map(q => q.SumUx * 100), color: '#1f77b4' }, { name: 'ΣUy', x: m.map(q => q.mode), y: m.map(q => q.SumUy * 100), color: '#ff7f0e' }, { name: '90 %', x: [1, m.length], y: [90, 90], color: '#c92a2a', dash: [6, 4] }], { xl: 'mode', yl: 'cumulative mass participation (%)' }), 30);
      const sum = h('div', { class: 'okbox' }, `Case ${t.key}: T1 = ${OS.fmt(m[0].T)} s (f1 = ${OS.fmt(m[0].f)} Hz). 90 % mass participation — X: ${n90('SumUx')}, Y: ${n90('SumUy')} (SNI 1726 / ASCE 7 require ≥ 90 % in each direction for response-spectrum analysis).` + (W ? ` Total weight W = ${Math.round(W)} kN.` : ''));
      OS.Dlg._commitOnX = true;
      OS.Dlg.open('Modal Analysis Results — ' + t.key, h('div', {}, sum, h('div', { style: { overflow: 'auto', maxHeight: '46vh', margin: '6px 0' } }, tb), cv,
        h('div', { class: 'small muted' }, 'Γ = modal participation factor (Ln/Mn); Meff = Ln²/Mn (t, mass units of the model); U = Meff / total mass in that direction; Σ = cumulative. Click a row to show that mode shape (animated) in the 3D view. Units: t, s, Hz, rad/s.')),
        [h('button', { class: 'btn', onclick: () => OS.XLSX.save(((A().M && A().M.name) || 'model') + '_modal_' + t.key, [{ name: 'Modal', rows: [t.head].concat(t.rows) }]) }, 'Excel'), h('button', { class: 'btn pri', onclick: () => OS.Dlg.close() }, 'Close')], 'min(1200px,97vw)');
    },
    // every step-indexed series, the capacity curve, histories, story envelopes and modes of the current case → one workbook
    exportAllXLSX() {
      const R = this.R, key = this.st.key, r = R && R.cases[key]; if (!r) return;
      const sheets = [], cat = this.seriesCat(r);
      if (cat.length) { const cols = cat.map(q => [q[1], q[2]()]), n = Math.max(...cols.map(q => q[1].length)); const rows = [cols.map(q => q[0])]; for (let i = 0; i < n; i++) rows.push(cols.map(q => q[1][i] ?? '')); sheets.push({ name: 'Step series', rows }); }
      if (r.curve) { const bb = OS.backbone(r.curve.disp, r.curve.shear); sheets.push({ name: 'Capacity curve', rows: OS.XLSX.fromSeries([{ name: 'Pushover', x: r.curve.disp, y: r.curve.shear }, { name: 'Backbone', x: bb.x, y: bb.y }], 'roof displacement (m)', 'base shear (kN)') }); }
      if (r.hist) { const ks = Object.keys(r.hist).filter(k => Array.isArray(r.hist[k]) && typeof r.hist[k][0] === 'number'); const n = Math.max(...ks.map(k => r.hist[k].length)); const rows = [ks]; for (let i = 0; i < n; i++) rows.push(ks.map(k => r.hist[k][i] ?? '')); sheets.push({ name: 'Time history', rows }); }
      if (r.stories) { const ks = Object.keys(r.stories[0] || {}); sheets.push({ name: 'Story results', rows: [ks].concat(r.stories.map(x => ks.map(k => typeof x[k] === 'object' ? JSON.stringify(x[k]) : x[k]))) }); }
      if (r.modes) { const ks = Object.keys(r.modes[0] || {}); sheets.push({ name: 'Modes', rows: [ks].concat(r.modes.map(x => ks.map(k => x[k]))) }); }
      if (r.conv) sheets.push({ name: 'Convergence', rows: [['step', 'iterations', 'residual norm', 'how (0 Newton, k other algorithm, 9 substeps, -1 failed)']].concat(r.conv.it.map((v, i) => [i + 1, v, r.conv.norm[i], r.conv.how[i]])) });
      if (r.hingeMax && R.model && R.model.hinges) sheets.push({ name: 'Hinges', rows: [['hinge', 'element', 'end', 'max plastic rotation (rad)']].concat(r.hingeMax.map((v, i) => [i + 1, (R.model.hinges[i] || {}).ele, (R.model.hinges[i] || {}).end, v])) });
      else if (r.hingeMax) sheets.push({ name: 'Hinges', rows: [['hinge', 'max plastic rotation (rad)']].concat(r.hingeMax.map((v, i) => [i + 1, v])) });
      if (!sheets.length) return OS.say('No tabular data in this case.');
      sheets.push({ name: 'Info', rows: [['Model', (A().M && A().M.name) || ''], ['Case', key], ['Type', r.caseType || ''], ['Run', R.meta.date], ['OpenSees', R.meta.opensees], ['Units', 'kN, m, s; drift m/m; rotations rad'], ['Program', 'OpenSees Studio ' + (OS.APP_VERSION || '')]] });
      OS.XLSX.save(((A().M && A().M.name) || 'results') + '_' + key, sheets);
    },
    card(c) {
      const d = this.chartDataBB(c); const cv = h('canvas'); c._cv = cv;
      const tip = h('div', { class: 'small muted', style: { minHeight: '16px', padding: '0 6px' } });
      cv.addEventListener('mousemove', (e) => { const r = cv.getBoundingClientRect(); const hit = this.nearest(c, e.clientX - r.left, e.clientY - r.top); tip.textContent = hit ? `${hit.s}: x = ${OS.fmt(hit.x)}, y = ${OS.fmt(hit.y)}` : ''; this.drawChart(c, hit); });
      cv.addEventListener('mouseleave', () => { tip.textContent = ''; this.drawChart(c); });
      return h('div', { class: 'card' }, h('div', { class: 'ch' }, h('span', {}, d ? d.title : '(no data)'), h('div', { class: 'acts' },
        c.type === 'custom' ? h('button', { onclick: () => this.builder(c) }, 'Edit') : null, h('button', { title: 'Add / remove the backbone (skeleton) curve: the points where the response exceeds its previous maximum excursion', style: c.bb ? { fontWeight: 700 } : {}, onclick: () => { c.bb = !c.bb; this.renderDock(); } }, 'Backbone'), h('button', { onclick: () => this.exportXLSX(c) }, 'Excel'), h('button', { onclick: () => this.exportCSV(c) }, 'CSV'), h('button', { onclick: () => cv.toBlob(b => A().download((d ? d.title : 'chart').replace(/[^\w\-]+/g, '_') + '.png', b, 'image/png')) }, 'PNG'),
        h('button', { onclick: () => { this.charts = this.charts.filter(x => x !== c); this.renderDock(); } }, '✕'))), h('div', { class: 'cb' }, cv, tip));
    },
    drawChart(c, hit) {
      const cv = c._cv; if (!cv) return; const d = this.chartDataBB(c); if (!d) return;
      const dpr = G.devicePixelRatio || 1, W = cv.clientWidth || 400, H = cv.clientHeight || 260; cv.width = W * dpr; cv.height = H * dpr;
      const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
      const pts = d.series.flatMap(s => s.x.map((v, i) => [v, s.y[i]])).filter(p => isFinite(p[0]) && isFinite(p[1]));
      if (!pts.length) return;
      let x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1]));
      (d.refs || []).forEach(rf => { if (rf.axis === 'x') { x0 = Math.min(x0, +rf.v); x1 = Math.max(x1, +rf.v); } else { y0 = Math.min(y0, +rf.v); y1 = Math.max(y1, +rf.v); } });
      if (d.profile || c.type === 'story') { x0 = Math.min(0, x0); } else { y0 = Math.min(0, y0); y1 = Math.max(0, y1); }
      if (x1 - x0 < 1e-12) { x1 = x0 + 1; } if (y1 - y0 < 1e-12) { y1 = y0 + 1; }
      const padY = (y1 - y0) * 0.05; y0 -= (c.type === 'story' || d.profile) ? 0 : padY; y1 += padY; x1 += (x1 - x0) * 0.04;
      const L = 58, Rr = 12, T = 12, B = 34, X = v => L + (v - x0) / (x1 - x0) * (W - L - Rr), Y = v => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
      c._map = { X, Y, d };
      x.font = '10px Segoe UI, sans-serif'; x.strokeStyle = '#e3e8ef'; x.fillStyle = '#5d6b7c'; x.lineWidth = 1;
      for (let k = 0; k <= 5; k++) { const yv = y0 + (y1 - y0) * k / 5, yy = Y(yv); x.beginPath(); x.moveTo(L, yy); x.lineTo(W - Rr, yy); x.stroke(); x.textAlign = 'right'; x.fillText(OS.fmt(yv), L - 4, yy + 3); const xv = x0 + (x1 - x0) * k / 5, xx = X(xv); x.beginPath(); x.moveTo(xx, T); x.lineTo(xx, H - B); x.stroke(); x.textAlign = 'center'; x.fillText(OS.fmt(xv), xx, H - B + 13); }
      x.strokeStyle = '#8795a8'; x.beginPath(); if (y0 < 0 && y1 > 0) { x.moveTo(L, Y(0)); x.lineTo(W - Rr, Y(0)); } if (x0 < 0 && x1 > 0) { x.moveTo(X(0), T); x.lineTo(X(0), H - B); } x.stroke();
      x.fillStyle = '#3a4757'; x.textAlign = 'center'; x.fillText(d.xl, (L + W - Rr) / 2, H - 6); x.save(); x.translate(11, (T + H - B) / 2); x.rotate(-Math.PI / 2); x.fillText(d.yl, 0, 0); x.restore();
      const pal = ['#1663c7', '#d9480f', '#2b8a3e', '#7048e8', '#c2255c', '#0c8599'];
      const ckS = c.type === 'custom' ? ((c.cases || []).length === 1 && c.cases[0] === this.st.key && !['profile', 'ida', 'fragility', 'storyval'].includes(c.kind)) : c.key === this.st.key;
      const fade = this.st.step >= 0 && ckS && ['mon', 'monx', 'pushover', 'th', 'hyst', 'xy', 'custom'].includes(c.type); x.globalAlpha = 1; void fade;
      d.series.forEach((s, k) => {
        const col = s.color || pal[k % pal.length]; x.strokeStyle = col; x.lineWidth = 1.8; x.setLineDash(s.dash || []);
        if (s.pts) { x.fillStyle = col; s.x.forEach((v, i) => { x.beginPath(); x.arc(X(v), Y(s.y[i]), 3, 0, 7); x.fill(); }); x.setLineDash([]); if (d.series.length > 1) { x.fillRect(L + 10, T + 6 + k * 13, 10, 3); x.fillStyle = '#3a4757'; x.textAlign = 'left'; x.fillText(s.name, L + 24, T + 10 + k * 13); } return; }
        if (!d.scatter) { x.beginPath(); s.x.forEach((v, i) => { const px = X(v), py = Y(s.y[i]); if (d.step && i) { x.lineTo(px, Y(s.y[i - 1])); } i ? x.lineTo(px, py) : x.moveTo(px, py); }); x.stroke(); }
        if (d.scatter) { x.fillStyle = col; s.x.forEach((v, i) => { x.beginPath(); x.arc(X(v), Y(s.y[i]), 2, 0, 7); x.fill(); }); }
        else if (s.x.length < 40) { x.fillStyle = pal[k % pal.length]; s.x.forEach((v, i) => { x.beginPath(); x.arc(X(v), Y(s.y[i]), 2.5, 0, 7); x.fill(); }); }
        x.setLineDash([]);
        if (d.series.length > 1) { x.fillStyle = s.color || pal[k % pal.length]; x.fillRect(L + 10, T + 6 + k * 13, 10, 3); x.fillStyle = '#3a4757'; x.textAlign = 'left'; x.fillText(s.name, L + 24, T + 10 + k * 13); }
      });
      x.globalAlpha = 1;
      (d.marks || []).forEach((mk, k) => { const px = X(mk.x), py = Y(mk.y); x.fillStyle = OS.Hinge.color[mk.lv] || '#000'; x.strokeStyle = '#111'; x.lineWidth = 1; x.beginPath(); x.arc(px, py, 5.5, 0, 7); x.fill(); x.stroke(); x.fillStyle = '#111'; x.textAlign = 'left'; x.font = 'bold 10px Segoe UI, sans-serif'; x.fillText(mk.lv, px + 7, py - 6 - (k % 2) * 10); });
      (d.refs || []).forEach(rf => { x.strokeStyle = '#c92a2a'; x.fillStyle = '#c92a2a'; x.setLineDash([6, 4]); x.lineWidth = 1.2; x.beginPath(); if (rf.axis === 'x') { x.moveTo(X(+rf.v), T); x.lineTo(X(+rf.v), H - B); } else { x.moveTo(L, Y(+rf.v)); x.lineTo(W - Rr, Y(+rf.v)); } x.stroke(); x.setLineDash([]); x.textAlign = 'left'; if (rf.label) x.fillText(rf.label, rf.axis === 'x' ? X(+rf.v) + 4 : L + 6, rf.axis === 'x' ? T + 10 : Y(+rf.v) - 4); });
      { // current step (step bar / playback): dashed line + dot on every step-indexed series of this case
        const st = this.st, ck_ = c.type === 'custom' ? ((c.cases || []).length === 1 && c.cases[0] === st.key && !['profile', 'ida', 'fragility', 'storyval'].includes(c.kind) ? st.key : null) : c.key, rr = ck_ && this.R && (this.R.cases[ck_] || (this.R.combos || {})[ck_]);
        if (st.step >= 0 && rr && rr.snaps && rr.snaps[st.step] && ['mon', 'monx', 'pushover', 'th', 'hyst', 'xy', 'custom'].includes(c.type)) {
          const s0 = rr.snaps[st.step], s1 = rr.snaps[st.step + 1], kf = s0.step + (st.tw && s1 ? (s1.step - s0.step) * st.tw : 0);
          d.series.forEach((sr, si) => { const n = sr.x.length; if (n < 3 || sr.pts) return; const k = Math.min(n - 1, Math.floor(kf)), t = Math.min(1, kf - k), k2 = Math.min(n - 1, k + 1);
            const xv = sr.x[k] + (sr.x[k2] - sr.x[k]) * t, yv = sr.y[k] + (sr.y[k2] - sr.y[k]) * t; if (!isFinite(xv) || !isFinite(yv)) return;
            // the full curve stays as it is; only the red point moves with the step / time
            x.fillStyle = '#e00'; x.strokeStyle = '#fff'; x.lineWidth = 1.5; x.beginPath(); x.arc(X(xv), Y(yv), 5.5, 0, 7); x.fill(); x.stroke(); });
        }
      }
      if (hit) { x.strokeStyle = '#c92a2a'; x.fillStyle = '#c92a2a'; x.beginPath(); x.arc(X(hit.x), Y(hit.y), 4, 0, 7); x.fill(); x.setLineDash([3, 3]); x.beginPath(); x.moveTo(X(hit.x), T); x.lineTo(X(hit.x), H - B); x.stroke(); x.setLineDash([]); }
    },
    nearest(c, px, py) {
      const m = c._map; if (!m) return null; let best = null, bd = 30;
      m.d.series.forEach(s => s.x.forEach((v, i) => { const d = Math.hypot(m.X(v) - px, m.Y(s.y[i]) - py); if (d < bd) { bd = d; best = { s: s.name, x: v, y: s.y[i] }; } })); return best;
    },
    exportCSV(c) {
      const d = this.chartDataBB(c); if (!d) return; const lines = [];
      d.series.forEach(s => { lines.push(`# ${s.name}`); lines.push(`${d.xl},${d.yl}`); s.x.forEach((v, i) => lines.push(`${v},${s.y[i]}`)); lines.push(''); });
      A().download(d.title.replace(/[^\w\-]+/g, '_') + '.csv', lines.join('\n'), 'text/csv');
    },
    chartDialog() { this.builder(null); },
    // ---------- custom chart builder (live preview) ----------
    builder(edit) {
      const R = this.R, D = OS.Dlg, self = this;
      const c = edit ? edit : { type: 'custom', kind: 'profile', cases: [this.st.key].filter(k => R.cases[k]), q: ['dx'], pmode: 'final', x: 'x', ys: [], sx: 1, sy: 1, refs: [], style: 'line', Cd: 5.5, Ie: 1 };
      const body = h('div', { class: 'cols2', style: { gridTemplateColumns: '360px 1fr' } }), left = h('div'), prevCv = h('canvas', { style: { width: '100%', height: '340px', border: '1px solid #c9d0da', borderRadius: '4px' } });
      const tmp = { _cv: prevCv };
      const preview = () => { Object.assign(tmp, c, { _cv: prevCv }); this.drawChart(tmp); };
      const draw = () => {
        left.innerHTML = '';
        const ps = h('select', { onchange: e => { const p = this.presets().find(([n]) => n === e.target.value); if (p) { Object.keys(c).forEach(k => { if (!['type', 'id'].includes(k)) delete c[k]; }); Object.assign(c, OS.clone(p[1]), { title: p[0], sx: 1, sy: 1, style: 'line' }); c.refs = c.refs || []; } draw(); } });
        ps.append(h('option', { value: '' }, '— choose a template —')); this.presets().forEach(([n]) => ps.append(h('option', { value: n }, n)));
        left.append(A().row('Template', ps), A().row('Type', A().sel_(['profile', 'xy'], c.kind, v => { c.kind = v; draw(); })));
        const avail = Object.keys(R.cases).filter(k => c.kind === 'profile' ? (R.cases[k].stories || R.cases[k].mon) : R.cases[k].mon);
        left.append(h('div', { class: 'small muted' }, c.kind === 'profile' ? 'Profile: one value per story (Y axis = elevation). Several cases can be compared.' : 'X–Y: any quantity recorded by the runner each step (pushover, nonlinear static, NLTHA).'));
        left.append(h('h4', {}, 'Case'), h('div', { style: { maxHeight: '110px', overflow: 'auto' } }, ...avail.map(k => h('label', { style: { display: 'block', fontSize: '12px' } }, h('input', { type: 'checkbox', checked: (c.cases || []).includes(k), onchange: e => { c.cases = (c.cases || []).filter(x => x !== k); if (e.target.checked) c.cases.push(k); draw(); } }), ` ${k} — ${R.cases[k].caseType}`))));
        if (c.kind === 'profile') {
          const QL = { ux: 'Displacement X', uy: 'Displacement Y', dx: 'Drift X', dy: 'Drift Y', vx: 'Story shear X', vy: 'Story shear Y' };
          left.append(h('h4', {}, 'Quantity'), h('div', {}, ...Object.entries(QL).map(([k, l]) => h('label', { style: { display: 'inline-block', width: '48%', fontSize: '12px' } }, h('input', { type: 'checkbox', checked: (c.q || []).includes(k), onchange: e => { c.q = (c.q || []).filter(x => x !== k); if (e.target.checked) c.q.push(k); preview(); } }), ' ' + l))));
          left.append(D.form(c, [['pmode', 'Value', 'select', ['final', 'env']], ['amp', 'Amplify by Cd/Ie (elastic analysis)', 'check'], ['Cd', 'Cd', 'num', '', x => x.amp], ['Ie', 'Ie', 'num', '', x => x.amp], ['sx', 'Value scale factor', 'num']], () => preview()));
        } else {
          const cat = this.seriesCat(R.cases[(c.cases || [])[0]]); const ids = cat.map(q => q[0]), lbl = Object.fromEntries(cat.map(q => [q[0], q[1]]));
          if (!ids.length) left.append(h('div', { class: 'note' }, 'Choose a nonlinear static / pushover / NLTHA case.'));
          else {
            const xs = h('select', { onchange: e => { c.x = e.target.value; preview(); } }); ids.forEach(i => xs.append(h('option', { value: i }, lbl[i]))); if (!ids.includes(c.x)) c.x = ids[1] || ids[0]; xs.value = c.x;
            left.append(A().row('X axis', xs), h('h4', {}, 'Y axis (one or more)'), h('div', { style: { maxHeight: '150px', overflow: 'auto', border: '1px solid #e3e8ef', padding: '4px' } }, ...ids.map(i => h('label', { style: { display: 'block', fontSize: '12px' } }, h('input', { type: 'checkbox', checked: (c.ys || []).includes(i), onchange: e => { c.ys = (c.ys || []).filter(x => x !== i); if (e.target.checked) c.ys.push(i); preview(); } }), ' ' + lbl[i]))));
            left.append(D.form(c, [['absX', '|X| (absolute)', 'check'], ['absY', '|Y| (absolute)', 'check'], ['sx', 'X scale factor', 'num'], ['sy', 'Y scale factor', 'num'], ['style', 'Line forces', 'select', ['line', 'scatter']]], () => preview()));
          }
        }
        left.append(h('h4', {}, 'Judul & label'), D.form(c, [['title', 'Title', 'text'], ['xl', 'Label X', 'text'], ['yl', 'Label Y', 'text']], () => preview()));
        const refs = h('div'); (c.refs || []).forEach((rf, i) => refs.append(h('div', { style: { display: 'flex', gap: '4px', marginBottom: '3px' } }, A().sel_(['x', 'y'], rf.axis, v => { rf.axis = v; preview(); }), h('input', { type: 'number', step: 'any', value: rf.v, style: { width: '80px' }, onchange: e => { rf.v = parseFloat(e.target.value); preview(); } }), h('input', { value: rf.label || '', placeholder: 'label', style: { flex: 1 }, onchange: e => { rf.label = e.target.value; preview(); } }), h('button', { class: 'btn', onclick: () => { c.refs.splice(i, 1); draw(); } }, '✕'))));
        left.append(h('h4', {}, 'Reference lines (e.g. drift limit)'), refs, h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => { c.refs = c.refs || []; c.refs.push({ axis: c.kind === 'profile' ? 'x' : 'y', v: 0.02, label: 'limit' }); draw(); } }, '+ Line')));
        setTimeout(preview, 10);
      };
      body.append(left, h('div', {}, h('div', { class: 'small muted' }, 'Preview (hover to read values)'), prevCv, h('div', { class: 'small muted', style: { marginTop: '6px' } }, 'Data come straight from OpenSees (recorded by the runner each step). Reference lines and scale factors are for display only.')));
      prevCv.addEventListener('mousemove', (e) => { const r = prevCv.getBoundingClientRect(); const hit = this.nearest(tmp, e.clientX - r.left, e.clientY - r.top); this.drawChart(tmp, hit); });
      draw();
      D.open(edit ? 'Edit Chart' : 'Custom Chart', body, [h('button', { class: 'btn', onclick: () => $('#modal').classList.remove('show') }, 'Cancel'), h('button', { class: 'btn pri', onclick: () => { $('#modal').classList.remove('show'); if (edit) { self.renderDock(); } else self.addChart(c); } }, edit ? 'Save' : 'Add to dashboard')], 'min(1150px,97vw)');
    },
    tables() {
      const R = this.R; const wrap = h('div', { style: { padding: '8px' } });
      const sel = h('select'); [['hinges', 'Plastic hinges: θp, energy, Park-Ang DI'], ['scwb', 'Strong column–weak beam check (ACI 318-19)'], ['energy', 'Global energy ∫V·du'], ['modal', 'Modal mass participation'], ['base', 'Reaction resultants per case/combination'], ['story', 'Story displacements & drifts'], ['frames', 'Frame forces (max per element)'], ['joints', 'Joint displacements'], ['reac', 'Support reactions']].forEach(([v, t]) => sel.append(h('option', { value: v }, t)));
      sel.value = this._tsel || 'base'; const out = h('div', { style: { overflow: 'auto', maxHeight: '36vh', marginTop: '6px' } });
      let rows = [], head = [];
      const build = () => {
        this._tsel = sel.value; const r = this.cur(); rows = []; head = [];
        const S = this.st.side === 'env' ? 'max' : this.st.side;
        if (sel.value === 'modal') { const t = this.modalTable(); head = t.head; rows = t.rows; }
        if (sel.value === 'base') { head = ['Case/Combination', 'ΣFx max', 'ΣFx min', 'ΣFy max', 'ΣFy min', 'ΣFz max', 'ΣFz min']; this.allKeys().forEach(({ k, src }) => { const b = R[src][k].base; if (b) rows.push([k, b.max[0], b.min[0], b.max[1], b.min[1], b.max[2], b.min[2]]); }); }
        if (sel.value === 'story' && r && r.stories) { head = ['Story', 'Z (m)', 'Ux (m)', 'Uy (m)', 'Drift X', 'Drift Y', 'Shear X (kN)', 'Shear Y (kN)', ...(r.driftEnv ? ['Max drift (NLTHA)'] : [])]; rows = r.stories.slice().reverse().map(s => [s.name, s.z, s.ux, s.uy, s.driftX, s.driftY, s.vx ?? '', s.vy ?? '', ...(r.driftEnv ? [r.driftEnv[s.name]] : [])]); }
        if (sel.value === 'frames' && r && r.forces) { head = ['Element', 'Type', 'Section', 'L (m)', ...COMP.map(c => '|' + c + '| max')]; this.fr.forEach(f => { const F = this.forcesOf(f.tag); if (!F) return; rows.push([f.tag, f.kind, f.sec, f.L, ...COMP.map(c => Math.max(...this.compVals(F, c).map(Math.abs)))]); }); }
        if (sel.value === 'joints' && r && r.disp) { head = ['Joint', 'X', 'Y', 'Z', 'Ux', 'Uy', 'Uz', 'Rx', 'Ry', 'Rz']; const d = r.disp[S] || r.disp.max; Object.entries(d).forEach(([t, v]) => { const p = this.coord[t]; if (p && +t < 100000) rows.push([+t, ...p, ...v]); }); }
        if (sel.value === 'reac' && r && r.reac) { head = ['Joint', 'X', 'Y', 'Z', 'Fx', 'Fy', 'Fz', 'Mx', 'My', 'Mz']; const d = r.reac[S] || r.reac.max; Object.entries(d).forEach(([t, v]) => { const p = this.coord[t]; if (p) rows.push([+t, ...p, ...v]); }); }
        const xt = OS.PostX.tables(sel.value, r); let note = null; if (xt) { head = xt.head; rows = xt.rows; note = xt.note; }
        out.innerHTML = ''; if (note) out.append(h('div', { class: 'small muted', style: { marginBottom: '4px' } }, note)); if (!rows.length) { out.append(h('div', { class: 'muted' }, 'No data for this selection/case.')); return; }
        const tb = h('table', { class: 't' }, h('tr', {}, ...head.map(t => h('th', {}, t))));
        rows.slice(0, 600).forEach(rw => tb.append(h('tr', {}, ...rw.map(v => h('td', {}, typeof v === 'number' ? OS.fmt(v) : String(v))))));
        out.append(tb); if (rows.length > 600) out.append(h('div', { class: 'small muted' }, `Showing 600 of ${rows.length} rows. Download the CSV or Excel file for all data.`));
      };
      sel.onchange = build; build();
      wrap.append(h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, sel, h('span', { class: 'small muted' }, `Active case: ${this.st.key}`), h('button', { class: 'btn', onclick: () => A().download(`${sel.value}_${this.st.key}.csv`, [head.join(','), ...rows.map(r => r.join(','))].join('\n'), 'text/csv') }, 'Download CSV'), h('button', { class: 'btn', onclick: () => OS.XLSX.save(`${sel.value}_${this.st.key}`, [{ name: sel.value, rows: [head].concat(rows) }]) }, 'Excel (all rows)'), h('button', { class: 'btn', onclick: () => this.exportAllXLSX() }, 'Export all data of the case')), out);
      return wrap;
    },
  };
  function lerp(xs, ys, x) { if (!xs || !xs.length) return 0; if (x <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (x <= xs[i]) { const t = (x - xs[i - 1]) / ((xs[i] - xs[i - 1]) || 1); return ys[i - 1] + t * (ys[i] - ys[i - 1]); } return ys[ys.length - 1]; }
  function segD(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1e-9; let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); }
  function inPoly(p, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
})(window);
