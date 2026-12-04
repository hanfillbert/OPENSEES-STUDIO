/* OpenSees Studio — H6: two-way slab design and foundations, ACI 318-19 (identical to SNI 2847:2019).
   Slabs: design moments per shell element from the analysis (design combinations), rotated to global X / Y, Wood–Armer moments for the
   top and bottom layers, As per metre (rectangular stress block, φ = 0.9, tension-controlled), minimum As (Table 8.6.1.1) and maximum spacing
   min(2h, 450 mm) (§8.7.2.2); punching shear at columns without beams (§22.6: vc Table 22.6.5.2 with λs §22.5.5.1.3, φ = 0.75).
   Footings (Ch. 13): square isolated footing per supported column — plan size from the service load D + L and the allowable soil
   pressure, depth from two-way (§22.6) and one-way shear (§22.5.5.1, Eq. (c) without shear reinforcement), flexure at the column face (§13.2.7.1), As,min.
   Pile caps: number of piles from the service load and the pile capacity, standard layouts (spacing 3D, edge distance D), punching around
   the column and one-way shear, flexure from the pile reactions beyond the column face. Units: kN, m, kPa in the output; N, mm inside. */
(function (G) {
  const OS = G.OS; const S = OS.SlabD = {}, F = OS.Found = {};
  const matOf = (m, n) => m.materials.find(x => x.name === n) || {}, Ab = d => Math.PI * d * d / 4;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
  const inPoly = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };

  // ---------- ACI helpers ----------
  S.asMin = (fy, t) => (fy < 420 ? 0.0020 : Math.max(0.0018 * 420 / fy, 0.0014)) * 1000 * t;   // mm²/m, Table 8.6.1.1 (Ag per metre width)
  S.asReq = (Mu, d, fc, fy) => { if (!(Mu > 0)) return 0; return OS.Design.asReq(Mu, 1000, d, fc, fy); };   // Mu kNm/m → mm²/m
  S.bars = (As, smax, sizes = [10, 13, 16, 19, 22]) => { for (const db of sizes) { const s = Math.min(smax, Math.floor(1000 * Ab(db) / Math.max(As, 1e-9) / 25) * 25); if (s >= 100) return { db, s, As: 1000 * Ab(db) / s }; } const db = sizes[sizes.length - 1]; return { db, s: 100, As: 1000 * Ab(db) / 100, short: true }; };
  S.lamS = d => Math.min(1, Math.sqrt(2 / (1 + 0.004 * d)));   // §22.5.5.1.3, d in mm
  // two-way shear stress capacity vc (MPa), Table 22.6.5.2: least of 0.33λsλ√fc, 0.17(1 + 2/β)λsλ√fc, 0.083(2 + αs·d/bo)λsλ√fc
  S.vc2 = (fc, d, bo, beta, alphaS) => { const k = S.lamS(d) * Math.sqrt(fc); return Math.min(0.33 * k, 0.17 * (1 + 2 / Math.max(1, beta)) * k, 0.083 * (2 + alphaS * d / bo) * k); };
  // Wood–Armer design moments (sagging +): bottom ≥ 0, top ≤ 0
  S.woodArmer = (mx, my, mxy) => {
    const a = Math.abs(mxy); let bx = mx + a, by = my + a;
    if (bx < 0) { bx = 0; by = mx !== 0 ? my + Math.abs(mxy * mxy / mx) : 0; } else if (by < 0) { by = 0; bx = my !== 0 ? mx + Math.abs(mxy * mxy / my) : 0; }
    let tx = mx - a, ty = my - a;
    if (tx > 0) { tx = 0; ty = mx !== 0 ? my - Math.abs(mxy * mxy / mx) : 0; } else if (ty > 0) { ty = 0; tx = my !== 0 ? mx - Math.abs(mxy * mxy / my) : 0; }
    return { bx: Math.max(0, bx), by: Math.max(0, by), tx: Math.min(0, tx), ty: Math.min(0, ty) };
  };
  // design sets of a result field ('shell' | 'reac'): combinations chosen for design (as the frame design), else the linear cases
  S.sets = (R, field) => {
    const { sets } = OS.Design.loadSets(R), keys = [...new Set(sets.map(s => s.key))], out = [];
    keys.forEach(k => { const r = (R.combos || {})[k] || R.cases[k]; if (!r || !r[field]) return; const f = r[field]; ['max', 'min'].forEach(sd => { if (f[sd]) out.push({ key: k, sd, D: f[sd] }); }); if (!f.max && !f.min) out.push({ key: k, sd: '', D: f }); });
    return out;
  };

  // ---------- slabs ----------
  S.design = (m, R) => {
    if (!R || !R.model || !R.model.shells) return [];
    const nodes = {}; (R.model.nodes || []).forEach(r => { nodes[r[0]] = [r[1], r[2], r[3]]; });
    const sets = S.sets(R, 'shell'), byArea = new Map();
    R.model.shells.forEach(sh => {
      const P = sh.nodes.map(t => nodes[t]); if (P.length < 3 || P.some(p => !p)) return;
      let ar = sh.aid ? m.areas.find(a => a.id === sh.aid) : null;
      if (!ar) { const c = [0, 1, 2].map(k => P.reduce((a, p) => a + p[k], 0) / P.length);   // older results without the area id, or a model rebuilt since: the slab that contains the element centre
        ar = m.areas.find(a => (a.kind || 'Slab') === 'Slab' && a.nodes.every(id => { const n = m.nodes.find(q => q.id === id); return n && Math.abs(n.z - c[2]) < 0.01; }) && inPoly([c[0], c[1]], a.nodes.map(id => m.nodes.find(q => q.id === id)).map(n => [n.x, n.y]))); }
      if (!ar || (ar.kind || 'Slab') !== 'Slab') return; const s = m.shellSections.find(x => x.name === ar.sec); if (!s) return;
      const P4 = P.length === 4 ? P : [P[0], P[1], P[2], P[2]];
      const e1 = unit(sub(add(P4[1], P4[2]), add(P4[0], P4[3]))), v2 = sub(add(P4[2], P4[3]), add(P4[0], P4[1])), n = unit(cross(e1, v2)), e2 = cross(n, e1), sg = n[2] >= 0 ? -1 : 1;   // sagging = −M with the normal up
      const proj = (u, M11, M22, M12) => { const a = dot(u, e1), b = dot(u, e2); return M11 * a * a + M22 * b * b + 2 * M12 * a * b; };
      const X = [1, 0, 0], Y = [0, 1, 0];
      if (!byArea.has(ar.id)) byArea.set(ar.id, { ar, s, el: 0, bx: 0, by: 0, tx: 0, ty: 0, keys: {} });
      const g = byArea.get(ar.id); g.el++;
      sets.forEach(st => { const v = st.D[String(sh.tag)]; if (!v) return; const [M11, M22, M12] = [v[3], v[4], v[5]];
        const mx = sg * proj(X, M11, M22, M12), my = sg * proj(Y, M11, M22, M12);
        const mxy = sg * (M11 * dot(X, e1) * dot(Y, e1) + M22 * dot(X, e2) * dot(Y, e2) + M12 * (dot(X, e1) * dot(Y, e2) + dot(X, e2) * dot(Y, e1)));
        const w = S.woodArmer(mx, my, mxy);
        if (w.bx > g.bx) { g.bx = w.bx; g.keys.bx = st.key; } if (w.by > g.by) { g.by = w.by; g.keys.by = st.key; }
        if (w.tx < g.tx) { g.tx = w.tx; g.keys.tx = st.key; } if (w.ty < g.ty) { g.ty = w.ty; g.keys.ty = st.key; } });
    });
    const out = [];
    byArea.forEach(g => {
      const s = g.s, t = +s.t || 120, fc = +matOf(m, s.mat).fc || 30, fy = +matOf(m, s.rebarMat).fy || 420, cov = +s.cover || 20, db0 = 10;
      const dX = t - cov - db0 / 2, dY = dX - db0, smax = Math.min(2 * t, 450), amin = S.asMin(fy, t) / 2;   // As,min of Table 8.6.1.1 shared by the two faces (each face ≥ half)
      const lay = (Mu, d) => { const req = S.asReq(Math.abs(Mu), d, fc, fy), As = Math.max(req, amin), b = S.bars(As, smax); return { Mu, req, As, bar: b }; };
      const r = { id: g.ar.id, sec: s.name, t, fc, fy, elements: g.el, bx: lay(g.bx, dX), by: lay(g.by, dY), tx: lay(g.tx, dX), ty: lay(g.ty, dY), keys: g.keys };
      r.ok = ['bx', 'by', 'tx', 'ty'].every(k => isFinite(r[k].req) && !r[k].bar.short);
      out.push(r);
    });
    return out;
  };

  // punching shear at columns that carry a slab and no beam (flat plate / flat slab)
  S.punching = (m, R) => {
    const out = [], DS = OS.Design, P = id => m.nodes.find(n => n.id === id);
    m.nodes.forEach(nd => {
      const at = m.frames.filter(f => f.i === nd.id || f.j === nd.id), other = f => P(f.i === nd.id ? f.j : f.i);
      const below = at.find(f => f.kind === 'Column' && other(f) && other(f).z < nd.z - 1e-3), above = at.find(f => f.kind === 'Column' && other(f) && other(f).z > nd.z + 1e-3);
      if (!below || at.some(f => f.kind === 'Beam')) return;
      const slabs = m.areas.filter(a => (a.kind || 'Slab') === 'Slab' && a.nodes.map(P).every(p => p && Math.abs(p.z - nd.z) < 0.01));
      const sl = slabs.find(a => a.nodes.includes(nd.id)) || slabs.find(a => inPoly([nd.x, nd.y], a.nodes.map(P).map(p => [p.x, p.y]))); if (!sl) return;
      const s = m.shellSections.find(x => x.name === sl.sec), cs = m.frameSections.find(x => x.name === below.sec); if (!s || !cs) return;
      const t = +s.t || 200, fc = +matOf(m, s.mat).fc || 30, d = t - (+s.cover || 20) - 10;   // average d of the two layers (D10 assumed)
      const circ = cs.shape === 'CircRC', ax = OS.frameAxes([P(below.i).x, P(below.i).y, P(below.i).z], [P(below.j).x, P(below.j).y, P(below.j).z], 'Column', below.angle);
      const hAlongX = Math.abs(ax.y[0]) > 0.7, cx = circ ? +cs.D : hAlongX ? +(cs.h || cs.d) : +(cs.b || cs.bf), cy = circ ? +cs.D : hAlongX ? +(cs.b || cs.bf) : +(cs.h || cs.d);
      if (!(cx > 0 && cy > 0)) return;
      const has = (dx, dy) => slabs.some(a => inPoly([nd.x + dx, nd.y + dy], a.nodes.map(P).map(p => [p.x, p.y])));
      const ox = (cx / 2 + d) / 1000 + 0.05, oy = (cy / 2 + d) / 1000 + 0.05, e = 0.02, hs = (dx, dy) => has(dx + (dx ? 0 : e), dy + (dy ? 0 : e)) || has(dx - (dx ? 0 : e), dy - (dy ? 0 : e)), sx = [hs(ox, 0), hs(-ox, 0)], sy = [hs(0, oy), hs(0, -oy)];   // just off the axis: a point on a slab edge is ambiguous
      const nX = sx.filter(Boolean).length, nY = sy.filter(Boolean).length, kind = nX === 2 && nY === 2 ? 'interior' : (nX + nY === 3 ? 'edge' : 'corner');
      // critical section at d/2 from the column faces, open towards free edges
      const bx = cx + (nX === 2 ? d : d / 2), by = cy + (nY === 2 ? d : d / 2);
      const boE = kind === 'interior' ? 2 * (bx + by) : kind === 'edge' ? (nX === 2 ? 2 * by + bx : 2 * bx + by) : bx + by;
      const alphaS = kind === 'interior' ? 40 : kind === 'edge' ? 30 : 20, beta = Math.max(cx, cy) / Math.min(cx, cy), boU = circ && kind === 'interior' ? Math.PI * (cx + d) : boE;
      const vc = S.vc2(fc, d, boU, beta, alphaS), phiVc = 0.75 * vc * boU * d / 1000;
      const pB = OS.Cap ? OS.Cap.axial(R, below.id) : null, pA = above && OS.Cap ? OS.Cap.axial(R, above.id) : null;
      const Vu = pB ? Math.max(0, pB[1] - (pA ? pA[1] : 0)) : null;
      const r = { node: nd.id, x: nd.x, y: nd.y, z: nd.z, col: below.id, kind, cx, cy, t, d, bo: boU, beta, alphaS, lamS: S.lamS(d), vc, phiVc, Vu, ratio: Vu == null ? null : Vu / phiVc };
      if (r.ratio != null && r.ratio > 1) { // depth for the same perimeter rule (iterate) and drop panel / capital hint
        let t2 = t; for (let k = 0; k < 40; k++) { t2 += 10; const d2 = t2 - (+s.cover || 20) - 10, b2 = kind === 'interior' ? 2 * (cx + d2 + cy + d2) : kind === 'edge' ? (nX === 2 ? 2 * (cy + d2 / 2) + cx + d2 : 2 * (cx + d2 / 2) + cy + d2) : cx + d2 / 2 + cy + d2 / 2;
          if (0.75 * S.vc2(fc, d2, b2, beta, alphaS) * b2 * d2 / 1000 >= Vu) break; }
        r.fix = `Increase the slab (or a drop panel) to about ${t2} mm, enlarge the column, or add shear reinforcement (stud rails / stirrups, §22.6.7–22.6.8).`;
      }
      out.push(r);
    });
    return out;
  };

  // ---------- foundations ----------
  F.defaults = { type: 'footing', qa: 150, Df: 1.5, gamma: 20, fc: 25, fy: 420, cover: 75, bar: 16, Qa: 500, Dp: 400 };
  F.opts = (m) => Object.assign({}, F.defaults, ((m.settings || {}).found) || {});
  // service (D + L, factors 1) and factored (design sets, max compression) column loads at the supports, kN
  F.loads = (m, R) => {
    const pt = {}; m.patterns.forEach(p => { pt[p.name] = p.type; }); const svc = [];
    m.cases.forEach(c => { if (c.type !== 'LinearStatic' || !R.cases[c.name] || !R.cases[c.name].reac) return; const ty = (c.loads || []).map(l => pt[l.pat]);
      if (ty.length && ty.every(t => t === 'Dead' || t === 'SuperDead' || /Live/.test(t || ''))) svc.push(c.name); });
    const nodes = {}; (R.model.nodes || []).forEach(r => { nodes[r[0]] = r; }); const sets = S.sets(R, 'reac'), out = [];
    const tags = Object.keys((R.cases[svc[0]] || {}).reac ? (R.cases[svc[0]].reac.max || R.cases[svc[0]].reac) : (sets[0] || { D: {} }).D);
    tags.forEach(t => {
      const Ps = svc.reduce((a, k) => { const rr = R.cases[k].reac, v = (rr.max || rr)[t]; return a + (v ? v[2] : 0); }, 0);
      const Pu = Math.max(0, ...sets.map(st => (st.D[t] || [0, 0, 0])[2]));
      const r = nodes[t]; if (!r) return; const j = m.nodes.find(n => Math.abs(n.x - r[1]) < 1e-6 && Math.abs(n.y - r[2]) < 1e-6 && Math.abs(n.z - r[3]) < 1e-6); if (!j) return;
      const col = m.frames.find(f => f.kind === 'Column' && (f.i === j.id || f.j === j.id)); if (!col) return;
      out.push({ node: j.id, x: j.x, y: j.y, z: j.z, col: col.id, sec: m.frameSections.find(s => s.name === col.sec), Ps, Pu });
    });
    return { list: out, svc };
  };
  const colDims = (s) => !s ? [400, 400] : s.shape === 'CircRC' || s.shape === 'Pipe' ? [+s.D * 0.886, +s.D * 0.886] : [+(s.b || s.bf) || 400, +(s.h || s.d) || 400];   // circle → equal-area square
  // one-way shear Vc without shear reinforcement, Eq. 22.5.5.1(c): 0.66λs·λ·ρw^(1/3)·√fc·b·d (N)
  const vc1 = (fc, rho, b, d) => 0.66 * S.lamS(d) * Math.cbrt(Math.max(rho, 1e-6)) * Math.sqrt(fc) * b * d;

  F.footing = (L, o) => {
    const [c1, c2] = colDims(L.sec), c = Math.max(c1, c2), qn = o.qa - o.gamma * o.Df;   // net allowable pressure, kPa
    if (!(qn > 0)) return { fail: 'allowable soil pressure ≤ overburden γ·Df' };
    const B = Math.max(Math.ceil(Math.sqrt(L.Ps / qn) * 10) / 10, (c + 300) / 1000), Bm = B * 1000, qu = L.Pu / (B * B);   // kPa
    for (let h = 300; h <= 2000; h += 50) {
      const d = h - o.cover - o.bar;   // average d of the two layers
      const Mu = qu * B * Math.pow((B - c / 1000) / 2, 2) / 2, As = Math.max(OS.Design.asReq(Mu, Bm, d, o.fc, o.fy), S.asMin(o.fy, h) * B);
      if (!isFinite(As)) continue;
      const bo = 4 * (c + d), Vu2 = Math.max(0, L.Pu - qu * Math.pow((c + d) / 1000, 2)), phiV2 = 0.75 * S.vc2(o.fc, d, bo, Math.max(c1, c2) / Math.min(c1, c2), 40) * bo * d / 1000;
      const arm = (B - c / 1000) / 2 - d / 1000, Vu1 = Math.max(0, qu * B * arm), phiV1 = 0.75 * vc1(o.fc, As / (Bm * d), Bm, d) / 1000;
      if (Vu2 <= phiV2 && Vu1 <= phiV1) { const n = Math.ceil(As / Ab(o.bar)), sp = Math.floor((Bm - 2 * o.cover) / Math.max(1, n - 1));
        return { B, h, d, qu, Mu, As, n, sp, Vu2, phiV2, Vu1, phiV1, bo, qs: L.Ps / (B * B) + o.gamma * o.Df, conc: B * B * h / 1000 }; }
    }
    return { fail: 'no depth up to 2 m passes the shear checks' };
  };

  // pile layouts (multiples of the spacing s, origin at the column): [n, [[x, y], …], cap size in s units [Lx, Ly] without edges]
  F.layouts = { 1: [[0, 0]], 2: [[-0.5, 0], [0.5, 0]], 3: [[-0.5, -Math.sqrt(3) / 6], [0.5, -Math.sqrt(3) / 6], [0, Math.sqrt(3) / 3]], 4: [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]],
    5: [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5], [0, 0]], 6: [[-1, -0.5], [0, -0.5], [1, -0.5], [-1, 0.5], [0, 0.5], [1, 0.5]], 9: [-1, 0, 1].flatMap(y => [-1, 0, 1].map(x => [x, y])) };
  F.pileCap = (L, o) => {
    const [c1, c2] = colDims(L.sec), c = Math.max(c1, c2), Dp = o.Dp, s = 3 * Dp, edge = Dp;
    for (const n of [1, 2, 3, 4, 5, 6, 9]) {
      const pts = F.layouts[n].map(([x, y]) => [x * s, y * s]), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      const Lx = Math.max(...xs) - Math.min(...xs) + 2 * edge, Ly = Math.max(...ys) - Math.min(...ys) + 2 * edge;
      for (let h = Math.max(500, Dp + 150); h <= 2500; h += 50) {
        const W = Lx * Ly * h / 1e9 * 24;   // cap weight, kN
        if ((L.Ps + W) / n > o.Qa) break;   // more piles needed
        const Ru = (L.Pu + 1.2 * W) / n, d = h - o.cover - o.bar - 75;   // piles embedded 75 mm
        // punching around the column: piles whose centre lies outside the critical section
        const half = (c + d) / 2, outP = pts.filter(p => Math.abs(p[0]) > half || Math.abs(p[1]) > half).length;
        const bo = 4 * (c + d), Vu2 = Ru * outP, phiV2 = 0.75 * S.vc2(o.fc, d, bo, Math.max(c1, c2) / Math.min(c1, c2), 40) * bo * d / 1000;
        // flexure and one-way shear per direction from the piles beyond the column face / beyond d from the face
        let ok = Vu2 <= phiV2 || n === 1, Mu = 0, As = 0, Vu1 = 0, phiV1 = 0;
        for (const ax of [0, 1]) { const b = ax === 0 ? Ly : Lx;
          const m_ = pts.filter(p => p[ax] > c / 2).reduce((a, p) => a + Ru * (p[ax] - c / 2) / 1000, 0), v_ = pts.filter(p => p[ax] > c / 2 + d).length * Ru;
          const as = Math.max(OS.Design.asReq(m_, b, d, o.fc, o.fy), S.asMin(o.fy, h) * b / 1000), pv = 0.75 * vc1(o.fc, as / (b * d), b, d) / 1000;
          if (!isFinite(as) || v_ > pv) ok = false; if (m_ >= Mu) { Mu = m_; As = as; Vu1 = v_; phiV1 = pv; } }
        if (ok) return { n, pts, Lx, Ly, h, d, Ru, W, Vu2, phiV2, Mu, As, Vu1, phiV1, conc: Lx * Ly * h / 1e9, nb: Math.ceil(As / Ab(o.bar)) };
      }
    }
    return { fail: 'more than 9 piles needed — use larger piles or a combined cap / raft' };
  };

  // ---------- tables ----------
  const fx = (v, n = 1) => v == null || !isFinite(v) ? '' : +(+v).toFixed(n);
  const story = (m, z) => (OS.Tables && OS.Tables.storyName ? OS.Tables.storyName(m, z) : z);
  S.table = (m, R) => {
    const rows = S.design(m, R).map(r => { const P = r.id && m.areas.find(a => a.id === r.id), z = P ? Math.max(...P.nodes.map(id => (m.nodes.find(n => n.id === id) || { z: 0 }).z)) : 0;
      const L = k => `${fx(r[k].Mu, 1)} → ${fx(r[k].req, 0)} → D${r[k].bar.db}-${r[k].bar.s}`;
      return [r.id, story(m, z), r.sec, r.t, r.elements, L('bx'), L('by'), L('tx'), L('ty'), fx(r.bx.As, 0) === fx(S.asMin(r.fy, r.t) / 2, 0) ? 'As,min governs bottom X' : '', r.ok ? 'OK' : 'CHECK']; });
    return { head: ['Slab', 'Story', 'Section', 't (mm)', 'Elements', 'Bottom X: Mu (kNm/m) → As (mm²/m) → bars', 'Bottom Y', 'Top X', 'Top Y', 'Remarks', 'Check'], rows,
      note: 'ACI 318-19 (identical to SNI 2847:2019), two-way slabs from the shell results of the design combinations: moments rotated to global X / Y, Wood–Armer design moments (sagging +, hogging −) per element, the panel maximum shown. ' +
        'As per metre from the rectangular stress block (φ = 0.9), d = t − cover − 5 mm for X (outer layer) and 10 mm less for Y (D10 assumed); each face ≥ ½ As,min of Table 8.6.1.1 (0.0018·420/fy ≥ 0.0014 of the gross area, 0.0020 for fy < 420 MPa); bar spacing ≤ min(2h, 450 mm) (§8.7.2.2), rounded down to 25 mm. ' +
        'Peak moments over columns and at re-entrant corners depend on the mesh: refine the slab mesh near supports. Deflection (§8.3.1 minimum thickness / §24.2) is not checked here.' };
  };
  S.punchTable = (m, R) => ({ head: ['Joint', 'X', 'Y', 'Z', 'Column', 'Position', 'c1 × c2 (mm)', 'Slab t (mm)', 'd (mm)', 'bo (mm)', 'β', 'αs', 'λs', 'vc (MPa)', 'φVc (kN)', 'Vu (kN)', 'Vu/φVc', 'Check / fix'],
    rows: S.punching(m, R).map(r => [r.node, r.x, r.y, r.z, r.col, r.kind, `${fx(r.cx, 0)} × ${fx(r.cy, 0)}`, r.t, fx(r.d, 0), fx(r.bo, 0), fx(r.beta, 2), r.alphaS, fx(r.lamS, 3), fx(r.vc, 3), fx(r.phiVc), fx(r.Vu), r.ratio == null ? 'no results' : fx(r.ratio, 3), r.ratio == null ? '' : r.ratio <= 1 ? 'OK' : 'NOT OK — ' + r.fix]),
    note: 'ACI 318-19 §22.6 at columns that carry a slab without beams: critical section at d/2 from the faces, open towards free edges (interior / edge / corner from the slab around the column); vc = least of 0.33λs√fc, 0.17(1 + 2/β)λs√fc, 0.083(2 + αs·d/bo)λs√fc (Table 22.6.5.2, λ = 1), λs = √(2/(1 + 0.004d)) ≤ 1 (§22.5.5.1.3), φ = 0.75. ' +
      'Vu = largest axial compression of the column below minus that of the column above (design combinations). The shear stress from unbalanced moment transfer (§8.4.4.2, γv) is NOT included: keep Vu/φVc well below 1 at edge and corner columns.' });
  F.table = (m, R) => {
    const o = F.opts(m), { list, svc } = F.loads(m, R), pc = o.type === 'pilecap';
    const rows = list.map(L => { const r = pc ? F.pileCap(L, o) : F.footing(L, o), [c1, c2] = colDims(L.sec);
      if (r.fail) return [L.node, L.x, L.y, L.col, `${fx(c1, 0)} × ${fx(c2, 0)}`, fx(L.Ps), fx(L.Pu), '', '', '', '', '', '', '', 'NOT FOUND — ' + r.fail];
      return pc ? [L.node, L.x, L.y, L.col, `${fx(c1, 0)} × ${fx(c2, 0)}`, fx(L.Ps), fx(L.Pu), `${r.n} piles Ø${o.Dp}`, `${fx(r.Lx / 1000, 2)} × ${fx(r.Ly / 1000, 2)} × ${fx(r.h / 1000, 2)}`, `${fx(r.Ru)} (Qa ${o.Qa} service)`, `${fx(r.Vu2)} / ${fx(r.phiV2)}`, `${fx(r.Vu1)} / ${fx(r.phiV1)}`, fx(r.Mu), `${fx(r.As, 0)} → ${r.nb}D${o.bar} each way`, 'OK']
        : [L.node, L.x, L.y, L.col, `${fx(c1, 0)} × ${fx(c2, 0)}`, fx(L.Ps), fx(L.Pu), `square, q service ${fx(r.qs, 0)} kPa`, `${fx(r.B, 2)} × ${fx(r.B, 2)} × ${fx(r.h / 1000, 2)}`, `${fx(r.qu, 0)} kPa`, `${fx(r.Vu2)} / ${fx(r.phiV2)}`, `${fx(r.Vu1)} / ${fx(r.phiV1)}`, fx(r.Mu), `${fx(r.As, 0)} → ${r.n}D${o.bar}-${r.sp} each way`, 'OK'];
    });
    return { head: ['Support', 'X (m)', 'Y (m)', 'Column', 'Column (mm)', 'P service D+L (kN)', 'Pu max (kN)', pc ? 'Piles' : 'Type', pc ? 'Cap Lx × Ly × h (m)' : 'B × B × h (m)', pc ? 'Factored pile reaction (kN)' : 'qu (kPa)', 'Two-way shear Vu / φVc (kN)', 'One-way shear Vu / φVc (kN)', 'Mu at column face (kNm)', 'As (mm²) → bars', 'Check'], rows,
      note: `ACI 318-19 Ch. 13 (identical to SNI 2847:2019). Settings (Foundation design window): ${pc ? `pile caps, pile capacity Qa = ${o.Qa} kN (service), pile Ø ${o.Dp} mm, spacing 3Ø, edge distance Ø, piles embedded 75 mm` : `isolated square footings, allowable soil pressure qa = ${o.qa} kPa, depth Df = ${o.Df} m, average soil + concrete γ = ${o.gamma} kN/m³ (net qa − γ·Df)`}; f′c = ${o.fc} MPa, fy = ${o.fy} MPa, cover ${o.cover} mm (cast against earth, Table 20.5.1.3.1), bars D${o.bar}. ` +
        `Service load = D + L from the linear cases ${svc.join(', ') || '(none found)'}; factored load = largest support reaction of the design combinations. Concentric axial load only: moments and uplift at the base are not included. ` +
        'Two-way shear §22.6 (critical section d/2 from the column, Table 22.6.5.2 with λs), one-way shear at d from the face with Eq. 22.5.5.1(c) (no shear reinforcement), flexure at the column face (§13.2.7.1) with As ≥ As,min (Table 8.6.1.1). ' +
        (pc ? 'Pile caps by the sectional method (deep caps may need strut-and-tie, Ch. 23); pile punching and pile design are not checked.' : 'Depth ≥ 300 mm (§13.3.1.2: ≥ 150 mm above the bottom bars); bearing at the column (§22.8) and development of the bars are not checked.') };
  };

  F.dialog = () => {
    const App = OS.App, m = App.M, R = App.R, h = OS.h, D = OS.Dlg; if (!R || !R.cases) return OS.say('Run the analysis first (dead and live load cases and the design combinations).');
    const o = F.opts(m); o.type = o.type === 'pilecap' ? 'pile caps' : 'isolated footings';
    D.open('Foundation Design (ACI 318-19)', h('div', {}, D.form(o, [['type', 'Foundation type', 'select', ['isolated footings', 'pile caps']], ['qa', 'Allowable soil pressure qa (kPa, footings)', 'number'], ['Df', 'Footing depth Df (m)', 'number'], ['gamma', 'Average unit weight soil + concrete (kN/m³)', 'number'],
      ['Qa', 'Pile capacity Qa, service (kN)', 'number'], ['Dp', 'Pile diameter (mm)', 'number'], ['fc', "f′c (MPa)", 'number'], ['fy', 'fy (MPa)', 'number'], ['cover', 'Cover (mm)', 'number'], ['bar', 'Bar diameter (mm)', 'number']]),
      h('div', { class: 'small muted' }, 'Soil and pile capacities come from the geotechnical report. The table lists one foundation per supported column.')),
      [h('button', { class: 'btn', onclick: () => D.close() }, 'Cancel'), h('button', { class: 'btn pri', onclick: () => { App.snapshot && App.snapshot(); m.settings = m.settings || {};
        m.settings.found = { type: o.type === 'pile caps' ? 'pilecap' : 'footing', qa: +o.qa, Df: +o.Df, gamma: +o.gamma, Qa: +o.Qa, Dp: +o.Dp, fc: +o.fc, fy: +o.fy, cover: +o.cover, bar: +o.bar }; D.close(); OS.Tables.view(['Foundation design (ACI 318-19 Ch. 13)']); } }, 'Design')], '640px');
  };

  if (OS.Tables && OS.Tables.add) {
    OS.Tables.add('Design', 'Slab & Foundation Design', 'Two-way slab design (Wood–Armer, ACI 318-19)', ({ R, m }) => S.table(m, R), { needsR: true, idCol: 0, story: (r, st) => r[1] === st });
    OS.Tables.add('Design', 'Slab & Foundation Design', 'Punching shear at slab–column joints (ACI 318-19 §22.6)', ({ R, m }) => S.punchTable(m, R), { needsR: true, idCol: 0 });
    OS.Tables.add('Design', 'Slab & Foundation Design', 'Foundation design (ACI 318-19 Ch. 13)', ({ R, m }) => F.table(m, R), { needsR: true, idCol: 0 });
  }
})(typeof window !== 'undefined' ? window : globalThis);
