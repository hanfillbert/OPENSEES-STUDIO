/* OpenSees Studio — planar polygon geometry: basis, point-in-polygon, Delaunay mesher, yield-line tributary */
(function (G) {
  const OS = G.OS = G.OS || {};
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const Geo = OS.Geo = {};

  // Newell normal + in-plane basis (e1 along first edge)
  Geo.basis = (P) => {
    let n = [0, 0, 0];
    for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); }
    n = norm(n); const e1 = norm(sub(P[1], P[0])); const e2 = cross(n, e1);
    const o = P[0];
    return { o, n, e1, e2, to2: (p) => { const d = sub(p, o); return [dot(d, e1), dot(d, e2)]; }, to3: (q) => [o[0] + e1[0] * q[0] + e2[0] * q[1], o[1] + e1[1] * q[0] + e2[1] * q[1], o[2] + e1[2] * q[0] + e2[2] * q[1]] };
  };
  Geo.area2 = (Q) => { let s = 0; for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
  Geo.area3 = (P) => { const B = Geo.basis(P); return Math.abs(Geo.area2(P.map(B.to2))); };
  Geo.centroid2 = (Q) => { let A = 0, cx = 0, cy = 0; for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length], c = a[0] * b[1] - b[0] * a[1]; A += c; cx += (a[0] + b[0]) * c; cy += (a[1] + b[1]) * c; } A /= 2; return Math.abs(A) < 1e-12 ? Q[0] : [cx / (6 * A), cy / (6 * A)]; };
  Geo.inPoly = (p, Q) => { let c = false; for (let i = 0, j = Q.length - 1; i < Q.length; j = i++) { const a = Q[i], b = Q[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  Geo.segDist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1e-18; let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2; const tc = Math.max(0, Math.min(1, t)); return { d: Math.hypot(p[0] - a[0] - tc * dx, p[1] - a[1] - tc * dy), t: tc }; };
  Geo.planarity = (P) => { const B = Geo.basis(P); return Math.max(...P.map(p => Math.abs(dot(sub(p, B.o), B.n)))); };
  Geo.isParallelogram = (Q) => Q.length === 4 && Math.hypot(Q[0][0] + Q[2][0] - Q[1][0] - Q[3][0], Q[0][1] + Q[2][1] - Q[1][1] - Q[3][1]) < 1e-4;

  // Bowyer–Watson Delaunay triangulation of 2D points
  Geo.delaunay = (pts) => {
    const n = pts.length; if (n < 3) return [];
    let xmin = Infinity, ymin = Infinity, xmax = -Infinity, ymax = -Infinity;
    pts.forEach(p => { xmin = Math.min(xmin, p[0]); ymin = Math.min(ymin, p[1]); xmax = Math.max(xmax, p[0]); ymax = Math.max(ymax, p[1]); });
    const d = Math.max(xmax - xmin, ymax - ymin) * 20 || 1, mx = (xmin + xmax) / 2, my = (ymin + ymax) / 2;
    const P = pts.concat([[mx - d, my - d], [mx + d, my - d], [mx, my + d]]);
    const circ = (a, b, c) => {
      const A = P[a], B = P[b], C = P[c], D = 2 * (A[0] * (B[1] - C[1]) + B[0] * (C[1] - A[1]) + C[0] * (A[1] - B[1]));
      if (Math.abs(D) < 1e-18) return { x: 0, y: 0, r2: Infinity };
      const a2 = A[0] * A[0] + A[1] * A[1], b2 = B[0] * B[0] + B[1] * B[1], c2 = C[0] * C[0] + C[1] * C[1];
      const x = (a2 * (B[1] - C[1]) + b2 * (C[1] - A[1]) + c2 * (A[1] - B[1])) / D, y = (a2 * (C[0] - B[0]) + b2 * (A[0] - C[0]) + c2 * (B[0] - A[0])) / D;
      return { x, y, r2: (A[0] - x) ** 2 + (A[1] - y) ** 2 };
    };
    let tris = [{ v: [n, n + 1, n + 2], c: circ(n, n + 1, n + 2) }];
    for (let i = 0; i < n; i++) {
      const p = P[i], bad = [], keep = [];
      tris.forEach(t => ((p[0] - t.c.x) ** 2 + (p[1] - t.c.y) ** 2 < t.c.r2 * (1 + 1e-12) ? bad : keep).push(t));
      const edges = new Map();
      bad.forEach(t => { for (let k = 0; k < 3; k++) { const a = t.v[k], b = t.v[(k + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a; edges.set(key, edges.has(key) ? null : [a, b]); } });
      edges.forEach(e => { if (e) keep.push({ v: [e[0], e[1], i], c: circ(e[0], e[1], i) }); });
      tris = keep;
    }
    return tris.filter(t => t.v.every(k => k < n)).map(t => t.v);
  };

  // Mesh a planar polygon (2D, any shape, with holes). Edge subdivision depends only on edge length,
  // so neighbouring areas that share an edge get matching nodes.
  Geo.meshPolygon = (outer, holes, h) => {
    if (Geo.area2(outer) < 0) outer = outer.slice().reverse();
    holes = (holes || []).map(Hh => Geo.area2(Hh) > 0 ? Hh.slice().reverse() : Hh);
    if (!holes.length && Geo.isParallelogram(outer)) {
      const [a, b, , d] = outer, L1 = Math.hypot(b[0] - a[0], b[1] - a[1]), L2 = Math.hypot(d[0] - a[0], d[1] - a[1]);
      const nx = Math.max(1, Math.ceil(L1 / h - 1e-6)), ny = Math.max(1, Math.ceil(L2 / h - 1e-6));
      const pts = [], quads = [];
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) pts.push([a[0] + (b[0] - a[0]) * i / nx + (d[0] - a[0]) * j / ny, a[1] + (b[1] - a[1]) * i / nx + (d[1] - a[1]) * j / ny]);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * (nx + 1) + i; quads.push([k, k + 1, k + nx + 2, k + nx + 1]); }
      return { pts, quads, tris: [] };
    }
    const pts = [], loops = [outer, ...holes];
    loops.forEach(L => L.forEach((p, i) => { const q = L[(i + 1) % L.length]; const len = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(len / h - 1e-6)); for (let k = 0; k < n; k++) pts.push([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]); }));
    const segs = []; loops.forEach(L => L.forEach((p, i) => segs.push([p, L[(i + 1) % L.length]])));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; outer.forEach(p => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); });
    const inside = (p) => Geo.inPoly(p, outer) && !holes.some(Hh => Geo.inPoly(p, Hh));
    for (let y = y0 + h * 0.5; y < y1; y += h * 0.866) {
      const off = (Math.round((y - y0) / (h * 0.866)) % 2) * h * 0.5;
      for (let x = x0 + h * 0.5 + off; x < x1; x += h) { const p = [x, y]; if (inside(p) && segs.every(s => Geo.segDist(p, s[0], s[1]).d > 0.45 * h)) pts.push(p); }
    }
    const tris = Geo.delaunay(pts).filter(t => {
      const a = pts[t[0]], b = pts[t[1]], c = pts[t[2]]; const ar = Geo.area2([a, b, c]);
      if (Math.abs(ar) < 1e-9 * h * h) return false;
      return inside([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3]);
    }).map(t => Geo.area2([pts[t[0]], pts[t[1]], pts[t[2]]]) < 0 ? [t[0], t[2], t[1]] : t);
    return { pts, quads: [], tris };
  };

  // Yield-line (45°) tributary: each point of the slab goes to its nearest supporting edge.
  // Returns per outer edge an array of nb bin loads (area per bin), so a uniform q gives
  // the triangle / trapezoid / general profile along every edge; total = slab area.
  Geo.tributary = (outer, holes, mode, nbFn) => {
    const ccw = Geo.area2(outer) >= 0 ? outer : outer.slice().reverse();
    const flip = ccw !== outer; holes = holes || [];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; ccw.forEach(p => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); });
    const dim = Math.max(x1 - x0, y1 - y0), ds = dim / 800;
    const E = ccw.map((p, i) => { const q = ccw[(i + 1) % ccw.length]; const L = Math.hypot(q[0] - p[0], q[1] - p[1]); return { a: p, b: q, L, d: [(q[0] - p[0]) / (L || 1), (q[1] - p[1]) / (L || 1)], nb: nbFn(L) }; });
    let cand = E.map((_, i) => i);
    if (mode === 'one') {
      const span = (x1 - x0) <= (y1 - y0) ? [1, 0] : [0, 1];
      const c = E.map((e, i) => [i, Math.abs(e.d[0] * span[0] + e.d[1] * span[1])]).filter(([, v]) => v < 0.5).map(([i]) => i);
      if (c.length) cand = c;
    }
    const share = (p, ei) => { // fraction of point p that belongs to edge ei (ties split)
      let bd = Infinity; const ds_ = cand.map(i => { const d = Geo.segDist(p, E[i].a, E[i].b).d; bd = Math.min(bd, d); return [i, d]; });
      const tie = ds_.filter(([, d]) => d <= bd + 1e-9 * dim); return tie.some(([i]) => i === ei) ? 1 / tie.length : 0;
    };
    // strip integration along the inward normal of every edge: w(t) = tributary depth
    E.forEach((e, ei) => {
      e.bins = new Array(e.nb).fill(0);
      if (!cand.includes(ei) || e.L < 1e-9) return;
      const nI = [-e.d[1], e.d[0]];
      for (let k = 0; k < e.nb; k++) {
        const t = (k + 0.5) / e.nb, p0 = [e.a[0] + e.d[0] * e.L * t, e.a[1] + e.d[1] * e.L * t];
        let depth = 0, miss = 0;
        for (let st = ds / 2; st < dim * 1.5; st += ds) {
          const p = [p0[0] + nI[0] * st, p0[1] + nI[1] * st];
          if (!Geo.inPoly(p, ccw)) break;
          if (holes.some(Hh => Geo.inPoly(p, Hh))) continue;
          const f = share(p, ei); if (f > 0) { depth += f * ds; miss = 0; } else if (++miss > 40 && mode !== 'one') break;
        }
        e.bins[k] = depth * e.L / e.nb;
      }
    });
    const tot = E.reduce((a, e) => a + e.bins.reduce((x, y) => x + y, 0), 0), exact = Math.abs(Geo.area2(ccw)) - holes.reduce((a, Hh) => a + Math.abs(Geo.area2(Hh)), 0);
    if (tot > 0) E.forEach(e => { for (let k = 0; k < e.nb; k++) e.bins[k] *= exact / tot; });
    if (flip) { const n = E.length, out = []; for (let i = 0; i < n; i++) { const e = E[(n - 2 - i + n) % n]; out.push({ L: e.L, nb: e.nb, bins: e.bins.slice().reverse() }); } return out; }
    return E.map(e => ({ L: e.L, nb: e.nb, bins: e.bins }));
  };
})(typeof window !== 'undefined' ? window : globalThis);
