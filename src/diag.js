/* OpenSees Studio — U5: clear model / analysis error messages with the object's location and a "Go to" button.
   OS.Diag.where(M, id)      → { kind, text } e.g. "Column on Story3, grid B/2 (z 7.50 → 11.00 m)"
   OS.Diag.goTo(id)          → selects the object and zooms the 3D view to it
   OS.Diag.connectivity(M,A) → model-check issues: parts of the structure without a support, columns / braces with a free end
   OS.Diag.failure(M, R, c)  → where a failed case stopped (joints with the largest unbalanced force / displacement)
   OS.Diag.objList / linkify → DOM helpers for the dialogs */
(function (G) {
  const OS = G.OS; const Dg = OS.Diag = {};
  const TOL = 0.01;
  const grid = (M, ax, v) => { const g = ((M.grids || {})[ax] || []).find(q => Math.abs(q.c - v) < TOL); return g ? g.id : null; };
  const story = (M, z) => { const s = (M.stories || []).find(q => Math.abs(q.elev - z) < TOL); return s ? s.name : null; };
  const zs = (z) => `z = ${(+z).toFixed(2)} m`;
  const at = (M, x, y) => { const gx = grid(M, 'x', x), gy = grid(M, 'y', y); return gx && gy ? `grid ${gx}/${gy}` : gx ? `grid ${gx}, y = ${(+y).toFixed(2)} m` : gy ? `grid ${gy}, x = ${(+x).toFixed(2)} m` : `x = ${(+x).toFixed(2)}, y = ${(+y).toFixed(2)} m`; };
  const span = (M, a, b) => { // a horizontal member: "grid 2, B–C" when it runs along a grid line
    const gx = [grid(M, 'x', a.x), grid(M, 'x', b.x)], gy = [grid(M, 'y', a.y), grid(M, 'y', b.y)];
    if (gy[0] && gy[0] === gy[1] && gx[0] && gx[1]) return `grid ${gy[0]}, ${gx[0]}–${gx[1]}`;
    if (gx[0] && gx[0] === gx[1] && gy[0] && gy[1]) return `grid ${gx[0]}, ${gy[0]}–${gy[1]}`;
    return `${at(M, a.x, a.y)} → ${at(M, b.x, b.y)}`;
  };
  Dg.find = (M, id) => {
    let o = M.nodes.find(n => n.id === id); if (o) return { o, t: 'node' };
    o = M.frames.find(f => f.id === id); if (o) return { o, t: 'frame' };
    o = M.areas.find(a => a.id === id); if (o) return { o, t: 'area' };
    o = (M.linkEls || []).find(l => l.id === id); if (o) return { o, t: 'link' };
    return null;
  };
  Dg.where = (M, id) => {
    const x = Dg.find(M, id); if (!x) return { kind: '?', text: `object ${id} (no longer in the model)` };
    const P = (nid) => M.nodes.find(n => n.id === nid), { o, t } = x;
    if (t === 'node') { const s = story(M, o.z); return { kind: 'Joint', text: `Joint ${o.id} at ${s || zs(o.z)}, ${at(M, o.x, o.y)}` }; }
    if (t === 'frame' || t === 'link') {
      const a = P(o.i), b = P(o.j), kind = t === 'link' ? 'Link' : (o.kind || 'Beam'); if (!a || !b) return { kind, text: `${kind} ${o.id} (end joint missing)` };
      const [lo, hi] = a.z <= b.z ? [a, b] : [b, a], vert = Math.hypot(a.x - b.x, a.y - b.y) < TOL;
      if (vert) { const s = story(M, hi.z); return { kind, text: `${kind} ${o.id} on ${s || zs(hi.z)}, ${at(M, a.x, a.y)} (z ${lo.z.toFixed(2)} → ${hi.z.toFixed(2)} m)` }; }
      if (Math.abs(a.z - b.z) < TOL) { const s = story(M, a.z); return { kind, text: `${kind} ${o.id} on ${s || zs(a.z)}, ${span(M, a, b)}` }; }
      const s = story(M, hi.z); return { kind, text: `${kind} ${o.id} below ${s || zs(hi.z)}, ${span(M, lo, hi)} (z ${lo.z.toFixed(2)} → ${hi.z.toFixed(2)} m)` };
    }
    const ps = o.nodes.map(P).filter(Boolean), kind = o.kind || 'Slab'; if (!ps.length) return { kind, text: `${kind} ${o.id}` };
    const zt = Math.max(...ps.map(p => p.z)), cx = ps.reduce((s, p) => s + p.x, 0) / ps.length, cy = ps.reduce((s, p) => s + p.y, 0) / ps.length;
    const s = story(M, zt); return { kind, text: `${kind} ${o.id} on ${s || zs(zt)}, centre at ${at(M, cx, cy)}` };
  };
  Dg.pts = (M, id) => { const x = Dg.find(M, id); if (!x) return []; const P = (nid) => M.nodes.find(n => n.id === nid);
    const ids = x.t === 'node' ? [x.o.id] : x.t === 'area' ? x.o.nodes : [x.o.i, x.o.j]; return ids.map(P).filter(Boolean).map(n => [n.x, n.y, n.z]); };

  // ---------- go to: select, show in a view that contains it, zoom ----------
  Dg.goTo = (ids, opt = {}) => {
    const App = OS.App; if (!App) return; ids = [].concat(ids).filter(Boolean); const M = App.M;
    const pts = [].concat(...ids.map(id => Dg.pts(M, id))); if (!pts.length) return OS.say('The object is no longer in the model.');
    OS.Dlg && OS.Dlg.close && document.querySelector('.dlg') && OS.Dlg.close();
    if (App.mode === 'post' && !opt.stay) App.setMode('model');
    const V = App.viewer; if (V.view.type !== '3D' && V.inSlice && !V.inSlice(pts)) V.setView('3D');
    App.sel.clear(); ids.forEach(i => App.sel.add(i)); App.refreshSel();
    const lo = [0, 1, 2].map(k => Math.min(...pts.map(p => p[k]))), hi = [0, 1, 2].map(k => Math.max(...pts.map(p => p[k]))), c = V.cam;
    c.tx = (lo[0] + hi[0]) / 2; c.ty = (lo[1] + hi[1]) / 2; c.tz = (lo[2] + hi[2]) / 2; c.ox = c.oy = 0;
    const ext = Math.max(10, 2 * Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]));
    c.scale = 0.6 * Math.min(V.W, V.H) / ext; V.dirty = true;
    App.toast && App.toast(ids.length === 1 ? Dg.where(M, ids[0]).text : `${ids.length} objects selected and shown`);
  };

  // ---------- connectivity of the analysis model ----------
  Dg.connectivity = (M, A) => {
    const out = [], add = (level, msg, ids) => out.push({ level, msg, ids: ids || [] });
    const par = new Map(), fnd = (a) => { while (par.get(a) !== a) { par.set(a, par.get(par.get(a))); a = par.get(a); } return a; };
    const un = (a, b) => { if (!par.has(a)) par.set(a, a); if (!par.has(b)) par.set(b, b); const ra = fnd(a), rb = fnd(b); if (ra !== rb) par.set(ra, rb); };
    const deg = {}; const bump = (t) => { deg[t] = (deg[t] || 0) + 1; };
    A.elements.forEach(e => { e.nodes.forEach(t => { un(t, e.nodes[0]); bump(t); }); });
    (A.links || []).forEach(l => { un(l.nodes[0], l.nodes[1]); bump(l.nodes[0]); bump(l.nodes[1]); });
    // a rigid diaphragm ties x, y, rz only: a part hanging on it alone still has no vertical support, so it does not count here
        const masters = new Set((A.diaphragms || []).map(d => d.master)), fixed = new Set(A.fix.filter(f => !masters.has(f[0]) && f.slice(1).some(v => v)).map(f => f[0]));
    // model joints and frames by analysis tag (joints by coordinates — the analysis merges coincident points)
    const key = (x, y, z) => `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`, jByKey = {};
    M.nodes.forEach(n => { (jByKey[key(n.x, n.y, n.z)] = jByKey[key(n.x, n.y, n.z)] || []).push(n.id); });
    const tagXYZ = {}, tagByKey = {}; A.nodes.forEach(r => { tagXYZ[r[0]] = r; const k = key(r[1], r[2], r[3]); if (r[0] < 100000 && !tagByKey[k]) tagByKey[k] = r; });
    const comps = {}; [...par.keys()].forEach(t => { const r = fnd(t); (comps[r] = comps[r] || []).push(t); });
    const fByTag = {}; A.frames.forEach(f => { (fByTag[f.i] = fByTag[f.i] || new Set()).add(f.fid); (fByTag[f.j] = fByTag[f.j] || new Set()).add(f.fid); });
    const aByTag = {}; (A.shells || []).forEach(s => (s.nodes || []).forEach(t => { (aByTag[t] = aByTag[t] || new Set()).add(s.aid); }));
    const loose = Object.values(comps).filter(ts => !ts.some(t => fixed.has(t)));
    if (loose.length && Object.keys(comps).length > 1) loose.forEach(ts => {
      const objs = new Set(); ts.forEach(t => { (fByTag[t] || []).forEach(i => objs.add(i)); (aByTag[t] || []).forEach(i => objs.add(i)); });
      if (!objs.size) ts.forEach(t => { const r = tagXYZ[t]; if (r) (jByKey[key(r[1], r[2], r[3])] || []).forEach(i => objs.add(i)); });
      const ids = [...objs]; if (!ids.length) return;
      add('error', `${ids.length} object(s) form a separate part of the structure that is not connected to any support — it can move freely and the analysis will stop (singular stiffness). First: ${Dg.where(M, ids[0]).text}. Connect it (shared joint, Edit › Merge Coincident Joints) or add a support.`, ids);
    });
    // columns and braces with an end that touches nothing else
    const free = []; M.frames.filter(f => f.kind === 'Column' || f.kind === 'Brace').forEach(f => {
      [f.i, f.j].forEach(nid => { const n = M.nodes.find(q => q.id === nid); if (!n) return;
        const r = tagByKey[key(n.x, n.y, n.z)]; if (!r) return;
        const t = r[0]; if (fixed.has(t) || (deg[t] || 0) > 1) return;
        free.push([f.id, nid]); });
    });
    free.forEach(([fid, nid]) => { const f = M.frames.find(q => q.id === fid), n = M.nodes.find(q => q.id === nid), o = M.nodes.find(q => q.id === (f.i === nid ? f.j : f.i));
      add('warning', `${Dg.where(M, fid).text}: its ${n.z < o.z - TOL ? 'bottom' : n.z > o.z + TOL ? 'top' : ''} end (joint ${nid}) is not connected to a support or any other member.`, [fid, nid]); });
    return out;
  };

  // ---------- a failed case: where did it stop? ----------
  Dg.failure = (M, R, name, cache = {}) => {
    const c = (R.cases || {})[name]; if (!c || c.ok) return null;
    const rm = R.model || {}, xyz = {}; (rm.nodes || []).forEach(r => { xyz[r[0]] = r; });
    const key = (x, y, z) => `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`, jByKey = {};
    M.nodes.forEach(n => { jByKey[key(n.x, n.y, n.z)] = n.id; });
    const jointOf = (t) => { const r = xyz[t]; if (!r) return null; return jByKey[key(r[1], r[2], r[3])] || null; };
    const framesAt = (t) => [...new Set((rm.frames || []).filter(f => f.i === t || f.j === t).map(f => f.fid))];
    const msg = String(c.msg || ''), d = c.diag || {};
    const lin = ['LinearStatic', 'Modal', 'ResponseSpectrum'].includes(c.caseType) || /step 1\/1\b/.test(msg);
    const hint = lin && /no convergence|not conver|fail/i.test(msg) ? 'A linear analysis that fails at its first step almost always means a singular stiffness matrix: a part of the structure can move without resistance (missing support, unconnected member, released ends forming a mechanism, or a joint connected only to trusses).'
      : /no convergence|not conver/i.test(msg) ? 'The solver did not converge: usually a member lost its strength (collapse mechanism) or the step was too large. Look at the objects below, reduce the step / increase the iterations (Analyze › Solver Settings), or stop the case at a smaller target.'
      : /singular|eigen|factor/i.test(msg) ? 'The stiffness matrix is singular: a part of the structure can move without resistance (missing support, unconnected member, released ends forming a mechanism, or a joint connected only to trusses). Run Analyze › Check Model.'
        : /error/i.test(msg) ? 'The analysis stopped with an error in the script or the model. The run log (Analyze › Last Analysis Run Log) shows the OpenSees message.' : '';
    const rows = []; const seen = new Set();
    (d.unbalance || []).forEach(([t, v]) => { const j = jointOf(t); const ids = framesAt(t); if (j) ids.unshift(j); if (!ids.length || seen.has(ids[0])) return; seen.add(ids[0]);
      rows.push({ what: 'largest unbalanced force', val: v >= 1e29 ? 'NaN / ∞' : (+v).toPrecision(3) + ' kN', ids, text: j ? Dg.where(M, j).text : ids[0] ? Dg.where(M, ids[0]).text : 'node ' + t }); });
    (d.disp || []).slice(0, 3).forEach(([t, v]) => { const j = jointOf(t); const ids = framesAt(t); if (j) ids.unshift(j); if (!ids.length || seen.has(ids[0])) return; seen.add(ids[0]);
      rows.push({ what: 'largest displacement', val: v >= 1e29 ? 'NaN / ∞' : (+v).toPrecision(3) + ' m', ids, text: j ? Dg.where(M, j).text : ids[0] ? Dg.where(M, ids[0]).text : 'node ' + t }); });
    if (!rows.length) { // nothing to read from the stopped state (e.g. singular matrix): show what the model checks find
      if (!('chk' in cache)) { cache.chk = null; try { const A = OS.buildAnalysis(OS.clone(M)); cache.chk = OS.modelChecks(M, A); } catch (e) { /* model cannot be built */ } }
      if (cache.chk) cache.chk.filter(q => q.level === 'error' && q.ids.length).forEach(q => rows.push({ what: 'model check', val: '', ids: q.ids, text: q.ids.length > 1 ? `${Dg.where(M, q.ids[0]).text} (+${q.ids.length - 1} more): ${q.msg.split(' — ')[0]}` : `${Dg.where(M, q.ids[0]).text}: ${q.msg.split(' — ')[0]}` }));
    }
    return { name, msg, hint, rows };
  };

  // ---------- DOM helpers ----------
  const h = (...a) => OS.h(...a);
  Dg.goBtn = (ids, label = 'Go to') => h('button', { class: 'btn', style: { padding: '1px 8px' }, onclick: () => Dg.goTo(ids) }, label);
  Dg.objList = (M, ids, max = 12) => {
    const box = h('div', { class: 'small', style: { margin: '2px 0 4px 6px' } });
    ids.slice(0, max).forEach(id => box.append(h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', margin: '1px 0' } }, Dg.goBtn([id]), h('span', {}, Dg.where(M, id).text))));
    if (ids.length > max) box.append(h('div', { class: 'muted' }, `… and ${ids.length - max} more (Select all shows them together)`));
    return box;
  };
  // a warning text: object ids that exist in the model become "Go to" links
  Dg.linkify = (M, txt) => {
    const span = h('span'); const re = /\b([nfal][0-9a-z]{4,})\b/g; let last = 0, m;
    while ((m = re.exec(txt))) { if (!Dg.find(M, m[1])) continue; span.append(document.createTextNode(txt.slice(last, m.index))); const id = m[1];
      span.append(h('a', { href: '#', title: Dg.where(M, id).text, onclick: (e) => { e.preventDefault(); Dg.goTo([id]); } }, id)); last = m.index + id.length; }
    span.append(document.createTextNode(txt.slice(last))); return span;
  };
  // failed cases of the loaded results as a DOM block (Analysis Messages, after a run)
  Dg.failBlock = (M, R) => {
    const cache = {}, fails = Object.keys(R.cases || {}).map(k => Dg.failure(M, R, k, cache)).filter(Boolean); if (!fails.length) return null;
    const box = h('div', { class: 'note' }, h('b', {}, `${fails.length} case(s) did not finish:`));
    fails.forEach(f => { box.append(h('div', { style: { marginTop: '6px' } }, h('b', {}, f.name), ' — ', f.msg || 'failed'), f.hint ? h('div', { class: 'small' }, f.hint) : null);
      f.rows.forEach(r => box.append(h('div', { class: 'small', style: { display: 'flex', gap: '6px', alignItems: 'center', margin: '2px 0 2px 8px' } }, Dg.goBtn(r.ids), h('span', {}, r.val ? `${r.text} — ${r.what} ${r.val}` : r.text)))); });
    return box;
  };
})(typeof window !== 'undefined' ? window : globalThis);
