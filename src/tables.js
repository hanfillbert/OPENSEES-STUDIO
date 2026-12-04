/* OpenSees Studio — Show Tables: every model-definition table and every analysis-result table in one window,
   with case / side / story filters, text search, and export of one or many tables to Excel (one sheet per table).
   Units: kN, m, t, s (materials in MPa). */
(function (G) {
  const OS = G.OS, h = OS.h;
  const A = () => OS.App, M = () => OS.App.M;
  const btn = (t, fn, cls) => h('button', { class: 'btn ' + (cls || ''), onclick: fn }, t);
  const T = OS.Tables = { list: [] };
  const COMP = ['N', 'V2', 'V3', 'T', 'M2', 'M3'];
  const TOL = 1e-3;
  const add = (group, name, build, opt = {}) => T.list.push(Object.assign({ group, name, build }, opt));
  const storyName = (m, z) => { const s = m.stories.find(s_ => Math.abs(s_.elev - z) < TOL); return s ? s.name : ''; };
  const topZ = (m, ids) => Math.max(...ids.map(id => (OS.nodeById(m, id) || { z: NaN }).z));
  const ana = () => { if (!T._a || T._aM !== M() || T._aV !== A().undo.length) { T._a = OS.buildAnalysis(OS.clone(M())); T._aM = M(); T._aV = A().undo.length; } return T._a; };
  const num = v => typeof v === 'number' && isFinite(v) ? v : v ?? '';
  T.ana = () => ana(); T.storyName = storyName;

  // ======================= MODEL DEFINITION =======================
  add('Model', 'Story data', ({ m }) => ({ head: ['Story', 'Elevation (m)', 'Height (m)', 'Similar to', 'Rigid diaphragm'],
    rows: m.stories.slice().reverse().map(s => { const i = m.stories.indexOf(s); return [s.name, s.elev, i ? +(s.elev - m.stories[i - 1].elev).toFixed(4) : '', s.similarTo || '', i ? (m.diaphragms && m.diaphragms[s.name] === false ? 'no' : 'yes') : '']; }) }));
  add('Model', 'Grid lines', ({ m }) => ({ head: ['Direction', 'Grid', 'Coordinate (m)'], rows: [...(m.grids.x || []).map(g => ['X', g.id, g.c]), ...(m.grids.y || []).map(g => ['Y', g.id, g.c])] }));
  add('Model', 'Materials (concrete, steel)', ({ m }) => ({ head: ['Name', 'Type', 'OpenSees model', "f'c (MPa)", 'fy (MPa)', 'fu (MPa)', 'E (MPa)', 'ν', 'γ (kN/m³)', 'εc0', 'εcu'],
    rows: m.materials.filter(x => x.type !== 'Uniaxial').map(x => [x.name, x.type, x.model, num(x.fc), num(x.fy), num(x.fu), num(x.E), num(x.nu), num(x.gamma), num(x.ec0), num(x.ecu)]) }));
  add('Model', 'Hinges, springs, gaps & dampers', ({ m }) => {
    const rows = m.materials.filter(x => x.type === 'Uniaxial').map(x => { const ps = Object.entries(x).filter(([k, v]) => typeof v === 'number' && !['E'].includes(k)).slice(0, 8).map(([k, v]) => `${k}=${+v.toPrecision(5)}`).join('  ');
      return [x.name, OS.uniCat ? OS.uniCat(m, x) : '', x.model, num(x.E), x.autoFrom ? 'auto from ' + x.autoFrom : '', ps]; });
    return { head: ['Name', 'Used as', 'OpenSees model', 'E / K', 'Source', 'Main arguments'], rows };
  });
  add('Model', 'Frame sections', ({ m }) => ({ head: ['Name', 'Shape', 'Material', 'Rebar', 'Behavior', 'b (mm)', 'h (mm)', 'D (mm)', 'Cover (mm)', 'Bar Ø', 'Tie Ø', 'Tie s (mm)', 'Hinge', 'A (m²)', 'I33 (m⁴)', 'I22 (m⁴)'],
    rows: m.frameSections.map(s => { const p = OS.secProps ? OS.secProps(s) : {}; return [s.name, s.shape, s.mat || '', s.rebarMat || '', s.behavior || 'Elastic', num(s.b), num(s.h), num(s.D), num(s.cover), num(s.dia), num(s.tie), num(s.sTie), s.behavior === 'Hinge' ? (s.hingeMat || '') : '', num(p.A), num(p.I3), num(p.I2)]; }) }));
  add('Model', 'Shell sections (slab / wall)', ({ m }) => ({ head: ['Name', 'Model', 'Material', 'Thickness (mm)', 'Rebar', 'ρ vertical', 'ρ horizontal'],
    rows: m.shellSections.map(s => [s.name, s.model, s.mat || '', num(s.t), s.rebarMat || '', num(s.rhoV), num(s.rhoH)]) }));
  add('Model', 'Link / spring properties', ({ m }) => ({ head: ['Name', 'Type', 'Properties'], rows: (m.links || []).map(l => [l.name, l.type || l.kind || '', JSON.stringify(Object.fromEntries(Object.entries(l).filter(([k]) => !['name', 'type', 'kind'].includes(k))))]) }));
  add('Model', 'Joints: coordinates & supports', ({ m }) => ({ head: ['Joint', 'X (m)', 'Y (m)', 'Z (m)', 'Story', 'Restraint (Ux Uy Uz Rx Ry Rz)', 'Spring'],
    rows: m.nodes.map(n => [n.id, n.x, n.y, n.z, storyName(m, n.z), (n.restraint || []).join(' '), n.spring || '']) }), { story: (r, st) => r[4] === st });
  add('Model', 'Frame assignments', ({ m }) => ({ head: ['Frame', 'Type', 'Section', 'Story', 'Joint I', 'Joint J', 'Length (m)', 'Angle (°)', 'Releases I', 'Releases J'],
    rows: m.frames.map(f => { const a = OS.nodeById(m, f.i), b = OS.nodeById(m, f.j); return [f.id, f.kind, f.sec, storyName(m, Math.max(a.z, b.z)), f.i, f.j, +Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z).toFixed(4), f.angle || 0, ((f.rel || {}).i || []).join(''), ((f.rel || {}).j || []).join('')]; }) }), { story: (r, st) => r[3] === st });
  add('Model', 'Area assignments (slabs / walls)', ({ m }) => ({ head: ['Area', 'Type', 'Section', 'Story', 'Joints', 'Area (m²)'],
    rows: m.areas.map(a => { const P = a.nodes.map(id => OS.nodeById(m, id));
      // area of a planar polygon in 3D: |Σ p_i × p_{i+1}| / 2
      let cx = 0, cy = 0, cz = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; cx += p.y * q.z - p.z * q.y; cy += p.z * q.x - p.x * q.z; cz += p.x * q.y - p.y * q.x; } const ar = Math.hypot(cx, cy, cz) / 2;
      return [a.id, a.kind, a.sec, storyName(m, topZ(m, a.nodes)), a.nodes.length, +ar.toFixed(4)]; }) }), { story: (r, st) => r[3] === st });
  add('Model', 'Load patterns', ({ m }) => ({ head: ['Pattern', 'Type', 'Self-weight multiplier'], rows: m.patterns.map(p => [p.name, p.type, num(p.sw)]) }));
  add('Model', 'Load cases', ({ m }) => ({ head: ['Case', 'Type', 'Starts from', 'Loads / function', 'Direction', 'Steps', 'Run'],
    rows: m.cases.map(c => [c.name, c.type, c.prev || '', (c.loads || []).map(l => `${l.pat}×${l.sf}`).join(' + ') || c.func || '', c.dir || '', num(c.steps), c.run === false || c.run === 'tidak' ? 'no' : 'yes']) }));
  add('Model', 'Load combinations', ({ m }) => ({ head: ['Combination', 'Type', 'Definition'], rows: m.combos.map(c => [c.name, c.type, (c.items || []).map(i => `${i.sf}·${i.c}`).join(' + ')]) }));
  add('Model', 'Mass source', ({ m }) => ({ head: ['Source', 'Pattern', 'Multiplier'], rows: [['Self mass of elements', '', (m.massSource || {}).self === false ? 0 : 1], ...((m.massSource || {}).patterns || []).map(p => ['Load pattern', p.pat, p.sf])] }));
  add('Model', 'Joint loads', ({ m }) => ({ head: ['Joint', 'Pattern', 'Fx', 'Fy', 'Fz (kN)', 'Mx', 'My', 'Mz (kNm)'], rows: m.loads.nodal.map(l => [l.node, l.pat, ...(l.F || [])]) }));
  add('Model', 'Frame distributed loads', ({ m }) => ({ head: ['Frame', 'Pattern', 'Direction', 'w (kN/m)'], rows: m.loads.frame.map(l => [l.frame, l.pat, l.dir, l.w]) }));
  add('Model', 'Area uniform loads', ({ m }) => ({ head: ['Area', 'Pattern', 'q (kN/m²)'], rows: m.loads.area.map(l => [l.area, l.pat, l.q]) }));
  add('Model', 'Group definitions', ({ m }) => ({ head: ['Group', 'Joints', 'Frames', 'Shells', 'Links'], rows: (m.groups || []).map(g => { const c = l => (l || []).filter(o => (o.groups || []).includes(g.name)).length; return [g.name, c(m.nodes), c(m.frames), c(m.areas), c(m.linkEls)]; }) }));
  add('Model', 'Pier & spandrel labels', ({ m }) => ({ head: ['Label', 'Type', 'Frames', 'Shells'], rows: (m.piers || []).map(p => [p.name, 'Pier', m.frames.filter(f => f.pier === p.name).length, m.areas.filter(a => a.pier === p.name).length]).concat((m.spandrels || []).map(p => [p.name, 'Spandrel', m.frames.filter(f => f.spandrel === p.name).length, m.areas.filter(a => a.spandrel === p.name).length])) }));
  add('Model', 'Section cut definitions', ({ m }) => ({ head: ['Section cut', 'Group', 'Plane', 'Position (m)', 'Side'], rows: (m.sectionCuts || []).map(c => [c.name, c.group, c.plane, c.c, c.side]) }));
  add('Model', 'Mass summary by story', () => {
    const a = ana(), xyz = {}; a.nodes.forEach(n => { xyz[n[0]] = n; });
    let cum = 0; const rows = a.stories.slice().reverse().map(s => {
      let ms = 0, mx = 0, my = 0; (s.nodes || []).forEach(t => { const v = +a.masses[t] || 0, p = xyz[t]; if (!p) return; ms += v; mx += v * p[1]; my += v * p[2]; });
      return [s.name, s.z, +ms.toFixed(3), +(ms * 9.81).toFixed(2), ms ? +(mx / ms).toFixed(3) : '', ms ? +(my / ms).toFixed(3) : ''];
    });
    rows.forEach(r => { cum += r[2]; r.push(+cum.toFixed(3)); });   // rows run from the top story down
    const tot = Object.values(a.masses).reduce((s, v) => s + (+v || 0), 0);
    return { head: ['Story', 'Z (m)', 'Mass (t)', 'Weight (kN)', 'X centre of mass (m)', 'Y centre of mass (m)', 'Mass of this story and all above (t)'], rows,
      note: `Lumped masses from the mass source (Define › Mass Source) as used in the analysis. Total ${tot.toFixed(2)} t = ${(tot * 9.81).toFixed(1)} kN. Mass at joints between stories (e.g. mid-height of long columns) is not listed per story.` };
  }, { story: (r, st) => r[0] === st });
  add('Model', 'Assembled joint masses', () => { const a = ana(), xyz = {}; a.nodes.forEach(n => { xyz[n[0]] = n; });
    return { head: ['Joint (analysis tag)', 'X (m)', 'Y (m)', 'Z (m)', 'Mass (t)'], rows: Object.entries(a.masses).filter(([, v]) => +v > 0).map(([t, v]) => [+t, ...(xyz[t] || ['', '', '', '']).slice(1), +(+v).toFixed(4)]) }; });
  add('Model', 'Material quantities (take-off)', ({ m }) => {
    const acc = {}, matOf = n => m.materials.find(x => x.name === n) || {};
    m.frames.forEach(f => { const s = m.frameSections.find(x => x.name === f.sec); if (!s) return; const a = OS.nodeById(m, f.i), b = OS.nodeById(m, f.j), L = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), p = OS.secProps ? OS.secProps(s) : { A: 0 };
      const e = acc['F|' + s.name] = acc['F|' + s.name] || { kind: 'Frame', sec: s.name, mat: s.mat, n: 0, q: 0, V: 0 }; e.n++; e.q += L; e.V += (p.A || 0) * L; });
    m.areas.forEach(ar => { const s = m.shellSections.find(x => x.name === ar.sec); if (!s) return; const P = ar.nodes.map(id => OS.nodeById(m, id)); let cx = 0, cy = 0, cz = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; cx += p.y * q.z - p.z * q.y; cy += p.z * q.x - p.x * q.z; cz += p.x * q.y - p.y * q.x; }
      const Ar = Math.hypot(cx, cy, cz) / 2, e = acc['A|' + s.name] = acc['A|' + s.name] || { kind: ar.kind || 'Shell', sec: s.name, mat: s.mat, n: 0, q: 0, V: 0 }; e.n++; e.q += Ar; e.V += Ar * (+s.t || 0) / 1000; });
    const rows = Object.values(acc).map(e => { const g = +matOf(e.mat).gamma || (matOf(e.mat).type === 'Concrete' ? 24 : 78.5); return [e.kind, e.sec, e.mat || '', e.n, +e.q.toFixed(3), e.kind === 'Frame' ? 'm' : 'm²', +e.V.toFixed(3), +(e.V * g).toFixed(1)]; });
    return { head: ['Object', 'Section', 'Material', 'Count', 'Length / area', 'Unit', 'Volume (m³)', 'Weight (kN)'], rows, note: 'Gross volumes (overlaps at joints are not deducted). Reinforcement is not included.' };
  });

  // ======================= ANALYSIS RESULTS =======================
  const side = (o, s) => o ? (o[s] || o.max || o[Object.keys(o)[0]]) : null;
  add('Results', 'Analysis summary (cases)', ({ R }) => ({ head: ['Case', 'Type', 'Status', 'Message', 'Run time (s)', 'Kept from an earlier run'],
    rows: Object.entries(R.cases).map(([k, c]) => [k, c.caseType || c.type || '', c.ok ? 'OK' : c.partial ? 'PARTIAL' : 'FAILED', c.msg || '', num(c.time), c.resumedFrom || '']).concat(Object.entries(R.combos || {}).map(([k, c]) => [k, 'Combination', c.ok === false ? 'FAILED' : 'OK', c.msg || '', '', ''])) }), { needsR: true });
  add('Results', 'Modal periods & frequencies', ({ R }) => { const mc = Object.entries(R.cases).find(([, c]) => c.modes); if (!mc) return { head: [], rows: [], note: 'No modal case in these results.' };
    return { head: ['Mode', 'Period T (s)', 'Frequency f (Hz)', 'Circular frequency ω (rad/s)', 'Eigenvalue ω² (rad²/s²)'], rows: mc[1].modes.map(x => { const w = x.omega ?? (x.T ? 2 * Math.PI / x.T : 0); return [x.mode, x.T, x.f, +w.toFixed(4), +(w * w).toFixed(3)]; }), note: 'Case ' + mc[0] }; }, { needsR: true });
  add('Results', 'Modal participating mass ratios', () => { const t = OS.Post.modalTable(); return { head: t.head, rows: t.rows, note: t.key ? 'Case ' + t.key : 'No modal case in these results.' }; }, { needsR: true });
  add('Results', 'Base reactions', ({ R }) => { const rows = []; [['cases', 'Case'], ['combos', 'Combination']].forEach(([src, lab]) => Object.entries(R[src] || {}).forEach(([k, c]) => { const b = c.base; if (!b) return; Object.keys(b).forEach(sd => rows.push([k, lab, sd, ...(b[sd] || []).map(v => +(+v).toFixed(3))])); }));
    return { head: ['Case / combination', 'Kind', 'Value', 'FX (kN)', 'FY (kN)', 'FZ (kN)', 'MX (kNm)', 'MY (kNm)', 'MZ (kNm)'], rows }; }, { needsR: true });
  add('Results', 'Joint reactions', ({ R, r, sd }) => { if (!r || !r.reac) return { head: [], rows: [] }; const xyz = {}; R.model.nodes.forEach(n => { xyz[n[0]] = n; }); const d = side(r.reac, sd);
    return { head: ['Joint', 'X (m)', 'Y (m)', 'Z (m)', 'Fx (kN)', 'Fy (kN)', 'Fz (kN)', 'Mx (kNm)', 'My (kNm)', 'Mz (kNm)'], rows: Object.entries(d).map(([t, v]) => [+t, ...(xyz[t] || ['', '', '', '']).slice(1), ...v]) }; }, { needsR: true, needsCase: true });
  add('Results', 'Joint displacements', ({ R, r, sd }) => { if (!r || !r.disp) return { head: [], rows: [] }; const xyz = {}; R.model.nodes.forEach(n => { xyz[n[0]] = n; }); const d = side(r.disp, sd), st = R.model.stories || [];
    return { head: ['Joint', 'X (m)', 'Y (m)', 'Z (m)', 'Story', 'Ux (m)', 'Uy (m)', 'Uz (m)', 'Rx (rad)', 'Ry (rad)', 'Rz (rad)'],
      rows: Object.entries(d).filter(([t]) => +t < 100000 && xyz[t]).map(([t, v]) => { const p = xyz[t], s = st.find(s_ => Math.abs(s_.z - p[3]) < TOL); return [+t, p[1], p[2], p[3], s ? s.name : '', ...v]; }) }; }, { needsR: true, needsCase: true, story: (r, st) => r[4] === st });
  // story results of a load combination: the runner combines joint/frame results only, so the story rows are combined here
  // from the cases (same rule as the runner: linear add = Σ sf·value, envelope = max/min; an RS case is ±)
  T.comboStoriesHL = (R, key, depth = 0) => {   // → [{ name, z, f: {field: [hi, lo]} }] ; items may be cases or other combinations
    const def = (M().combos || []).find(c => c.name === key); if (!def || depth > 5) return null;
    const F = ['ux', 'uy', 'driftX', 'driftY', 'vx', 'vy'], env = /envelope/i.test(def.type || '');
    const parts = (def.items || []).map(it => { const sf = +it.sf || 1, c = R.cases[it.c];
      if (c && c.stories && c.stories.length) { const rs = /ResponseSpectrum/.test(c.caseType || ''); return c.stories.map(rw => ({ name: rw.name, z: rw.z, f: Object.fromEntries(F.map(f => { const v = rw[f]; if (v == null) return [f, null]; const x = sf * v, y = rs ? -x : x; return [f, [Math.max(x, y), Math.min(x, y)]]; })) })); }
      const sub = R.combos && R.combos[it.c] ? T.comboStoriesHL(R, it.c, depth + 1) : null; if (!sub) return null;
      return sub.map(rw => ({ name: rw.name, z: rw.z, f: Object.fromEntries(F.map(f => { const p = rw.f[f]; if (!p) return [f, null]; const x = sf * p[0], y = sf * p[1]; return [f, [Math.max(x, y), Math.min(x, y)]]; })) }));
    }).filter(Boolean);
    if (!parts.length) return null;
    return parts[0].map(row => ({ name: row.name, z: row.z, f: Object.fromEntries(F.map(f => { let hi = null, lo = null;
      parts.forEach(pt => { const rr = pt.find(x => x.name === row.name), p = rr && rr.f[f]; if (!p) return;
        if (env) { hi = hi == null ? p[0] : Math.max(hi, p[0]); lo = lo == null ? p[1] : Math.min(lo, p[1]); } else { hi = (hi || 0) + p[0]; lo = (lo || 0) + p[1]; } });
      return [f, hi == null ? null : [hi, lo]]; })) }));
  };
  T.comboStories = (R, key, sd) => { const hl = T.comboStoriesHL(R, key); if (!hl) return null;
    return hl.map(rw => Object.assign({ name: rw.name, z: rw.z }, Object.fromEntries(Object.entries(rw.f).map(([f, p]) => [f, p ? +(sd === 'min' ? p[1] : p[0]).toPrecision(6) : null])))); };
  const storyRows = (r, ctx) => { let st = r && r.stories; if (!st && ctx && ctx.R && ctx.R.combos && ctx.R.combos[ctx.key]) st = T.comboStories(ctx.R, ctx.key, ctx.sd); return st ? st.slice().reverse() : []; };
  add('Results', 'Story displacements', (c) => ({ head: ['Story', 'Z (m)', 'Ux (m)', 'Uy (m)'], rows: storyRows(c.r, c).map(s => [s.name, s.z, s.ux, s.uy]), note: 'Displacement of the story (diaphragm master or average of the story joints), at the end of the case / envelope value.' }), { needsR: true, needsCase: true, story: (r, st) => r[0] === st });
  // SNI 1726:2019 §7.8.6 / §7.12.1: design drift δ = Cd·δe/Ie for elastic (linear static, response spectrum, combination) results;
  // allowable Δa/hsx (Table 20) divided by ρ for moment frames in SDC D–F (§7.12.1.1). Nonlinear results are compared as they are.
  T.driftRule = (m, linear) => { const st = (m && m.settings) || {}, Cd = +st.driftCd || 1, Ie = +st.driftIe || 1, rho = +st.driftRho || 1;
    const amp = linear ? Cd / Ie : 1, lim = (+st.driftLimit || 0.02) / rho;
    return { amp, lim: +lim.toPrecision(4), txt: (linear && amp !== 1 ? `×Cd/Ie = ${Cd}/${Ie}` : '') + (rho !== 1 ? ` · limit Δa/ρ = ${st.driftLimit || 0.02}/${rho}` : '') }; };
  T.isLinearResult = (R, key) => { const c = R && R.cases && R.cases[key]; return !c || c.caseType === 'LinearStatic' || c.caseType === 'ResponseSpectrum'; };
  add('Results', 'Story drifts', (cx) => { const { r, m } = cx, lin = T.isLinearResult(cx.R, cx.key) && !(r && (r.driftEnv || r.curve)), dr = T.driftRule(m, lin), lim = dr.lim;
    return { head: ['Story', 'Z (m)', 'Drift X (Δ/h)', 'Drift Y (Δ/h)', 'Max', ...(dr.amp !== 1 ? [`Design drift Cd·Δ/(Ie·h)`] : []), `Check (≤ ${lim})`, ...(r && r.driftEnv ? ['Peak drift in time history'] : []), ...(r && r.residualDrift ? ['Residual drift'] : [])],
      rows: storyRows(r, cx).map(s => { const mx = Math.max(Math.abs(s.driftX || 0), Math.abs(s.driftY || 0)), dd = mx * dr.amp; return [s.name, s.z, s.driftX, s.driftY, +mx.toFixed(6), ...(dr.amp !== 1 ? [+dd.toFixed(6)] : []), dd <= lim ? 'OK' : 'EXCEEDS', ...(r && r.driftEnv ? [r.driftEnv[s.name] ?? ''] : []), ...(r && r.residualDrift ? [r.residualDrift[s.name] ?? ''] : [])]; }),
      note: 'Δ/h from story displacements. Elastic results (linear static, response spectrum, combinations) are multiplied by Cd/Ie (SNI 1726 §7.8.6) and compared with Δa/hsx (Table 20), divided by ρ for moment frames in SDC D–F (§7.12.1.1); set Cd, Ie, ρ and Δa/hsx in Analyze › Analysis Options. Nonlinear results are compared without amplification.' + (dr.txt ? ' Used: ' + dr.txt + '.' : '') }; }, { needsR: true, needsCase: true, story: (r, st) => r[0] === st });
  add('Results', 'Drift check: all cases & combinations', ({ R, m }) => { const rows = [];
    Object.keys(R.cases).concat(Object.keys(R.combos || {})).forEach(k => { const isC = !R.cases[k]; ['max', 'min'].forEach(sd => { if (sd === 'min' && !isC) return;
      const st = isC ? T.comboStories(R, k, sd) : R.cases[k].stories; if (!st || !st.length) return;
      let bx = { v: 0, s: '' }, by = { v: 0, s: '' }; st.forEach(x => { if (Math.abs(x.driftX || 0) > Math.abs(bx.v)) bx = { v: x.driftX, s: x.name }; if (Math.abs(x.driftY || 0) > Math.abs(by.v)) by = { v: x.driftY, s: x.name }; });
      const dr = T.driftRule(m, isC || T.isLinearResult(R, k)), mx = Math.max(Math.abs(bx.v), Math.abs(by.v)) * dr.amp;
      rows.push([k, isC ? 'Combination (' + sd + ')' : (R.cases[k].caseType || ''), +(+bx.v).toPrecision(5), bx.s, +(+by.v).toPrecision(5), by.s, dr.amp === 1 ? '—' : +dr.amp.toFixed(3), +mx.toPrecision(5), dr.lim, +(mx / dr.lim).toFixed(3), mx <= dr.lim ? 'OK' : 'EXCEEDS']); }); });
    return { head: ['Case / combination', 'Kind', 'Max drift X', 'at story', 'Max drift Y', 'at story', 'Cd/Ie', 'Design drift', 'Limit', 'Ratio to limit', 'Check'], rows,
      note: 'Combinations combine the linear cases (static, response spectrum); nonlinear cases (pushover, time history) are checked on their own, without amplification. Elastic drifts are multiplied by Cd/Ie (SNI 1726 §7.8.6); limit = Δa/hsx (Table 20) / ρ (§7.12.1.1). Values from Analyze › Analysis Options.' }; }, { needsR: true });
  add('Results', 'Story forces (story shear)', (cx) => { const rs = storyRows(cx.r, cx); return { head: ['Story', 'Z (m)', 'VX (kN)', 'VY (kN)', 'Story force FX = V(i) − V(i+1) (kN)', 'FY (kN)'],
    rows: rs.map((s, i) => [s.name, s.z, s.vx ?? '', s.vy ?? '', i ? +((s.vx || 0) - (rs[i - 1].vx || 0)).toFixed(3) : s.vx ?? '', i ? +((s.vy || 0) - (rs[i - 1].vy || 0)).toFixed(3) : s.vy ?? '']), note: 'Shear in the columns / walls just below the story level (sum of element end forces at a horizontal cut).' }; }, { needsR: true, needsCase: true, story: (r, st) => r[0] === st });
  add('Results', 'Story stiffness & soft story check', (cx) => {
    const up = storyRows(cx.r, cx).slice().reverse(); const k = up.map((s, i) => { if (!i) return [null, null]; const dx = (s.ux - up[i - 1].ux), dy = (s.uy - up[i - 1].uy); return [Math.abs(dx) > 1e-12 ? Math.abs((s.vx || 0) / dx) : null, Math.abs(dy) > 1e-12 ? Math.abs((s.vy || 0) / dy) : null]; });
    const rows = []; for (let i = up.length - 1; i >= 1; i--) { const s = up[i], above = k[i + 1] || [null, null], avg3 = d => { const v = [1, 2, 3].map(j => (k[i + j] || [])[d]).filter(x => x); return v.length === 3 ? v.reduce((a, b) => a + b) / 3 : null; };
      const rx = above[0] && k[i][0] ? k[i][0] / above[0] : null, ry = above[1] && k[i][1] ? k[i][1] / above[1] : null, ax = avg3(0) && k[i][0] ? k[i][0] / avg3(0) : null, ay = avg3(1) && k[i][1] ? k[i][1] / avg3(1) : null;
      const flag = [rx, ry].some(v => v != null && v < 0.6) || [ax, ay].some(v => v != null && v < 0.7) ? 'Extreme soft story (1b)' : [rx, ry].some(v => v != null && v < 0.7) || [ax, ay].some(v => v != null && v < 0.8) ? 'Soft story (1a)' : 'OK';
      rows.push([s.name, k[i][0] != null ? +k[i][0].toFixed(1) : '', k[i][1] != null ? +k[i][1].toFixed(1) : '', rx != null ? +rx.toFixed(3) : '', ry != null ? +ry.toFixed(3) : '', ax != null ? +ax.toFixed(3) : '', ay != null ? +ay.toFixed(3) : '', flag]); }
    return { head: ['Story', 'kX = VX/ΔX (kN/m)', 'kY (kN/m)', 'kX / kX above', 'kY / kY above', 'kX / avg 3 above', 'kY / avg 3 above', 'SNI 1726 Table 13 (vertical irregularity 1a/1b)'], rows,
      note: 'Use a lateral load case (equivalent static or response spectrum direction X / Y). Δ = story displacement − displacement of the story below. Soft story: k < 70 % of the story above or < 80 % of the average of the 3 above; extreme: 60 % / 70 %.' }; }, { needsR: true, needsCase: true, story: (r, st) => r[0] === st });
  add('Results', 'Torsional irregularity (max / average drift)', ({ R, r, sd }) => {
    if (!r || !r.disp) return { head: [], rows: [] }; const d = side(r.disp, sd), st = (R.model.stories || []).slice().sort((a, b) => a.z - b.z), at = {}; R.model.nodes.forEach(n => { if (+n[0] < 100000) (at[n[3].toFixed(3)] = at[n[3].toFixed(3)] || []).push(n); });
    const rows = []; for (let i = st.length - 1; i >= 1; i--) { const z = st[i].z, zb = st[i - 1].z, hh = z - zb, lo = {}; (at[zb.toFixed(3)] || []).forEach(n => { lo[n[1].toFixed(3) + ',' + n[2].toFixed(3)] = n[0]; });
      const out = [0, 1].map(dir => { const v = []; (at[z.toFixed(3)] || []).forEach(n => { const b = lo[n[1].toFixed(3) + ',' + n[2].toFixed(3)]; if (b == null || !d[n[0]] || !d[b]) return; v.push(Math.abs(d[n[0]][dir] - d[b][dir]) / hh); }); if (!v.length) return null; const mx = Math.max(...v), mn = Math.min(...v); return { mx, avg: (mx + mn) / 2 }; });
      const ratio = out.map(o => o && o.avg > 1e-12 ? o.mx / o.avg : null), worst = Math.max(...ratio.filter(x => x != null), 0);
      rows.push([st[i].name, out[0] ? +out[0].mx.toFixed(6) : '', out[0] ? +out[0].avg.toFixed(6) : '', ratio[0] != null ? +ratio[0].toFixed(3) : '', out[1] ? +out[1].mx.toFixed(6) : '', out[1] ? +out[1].avg.toFixed(6) : '', ratio[1] != null ? +ratio[1].toFixed(3) : '', worst > 1.4 ? 'Extreme torsional (1b)' : worst > 1.2 ? 'Torsional (1a)' : 'OK']); }
    return { head: ['Story', 'Max drift X', 'Avg drift X', 'Ratio X', 'Max drift Y', 'Avg drift Y', 'Ratio Y', 'SNI 1726 Table 13 (horizontal irregularity 1a/1b)'], rows,
      note: 'Drift at every joint that has a joint directly below on the story beneath; average = (max + min)/2 of the story (the two ends). Use the lateral cases incl. accidental eccentricity. Ratio > 1.2: torsional irregularity, > 1.4: extreme.' }; }, { needsR: true, needsCase: true, story: (r, st) => r[0] === st });
  add('Results', 'Torsional amplification Ax (SNI 1726 §7.8.4.3)', ({ R, r }) => { const rows = [];
    [0, 1].forEach(dir => OS.torsionAx(R, r, dir).slice().reverse().forEach(o => rows.push([o.story, dir ? 'Y' : 'X', +o.dmax.toFixed(6), +o.davg.toFixed(6), +o.ratio.toFixed(3), +o.Ax.toFixed(3)])));
    return { head: ['Story', 'Direction', 'δmax (m)', 'δavg (m)', 'δmax/δavg', 'Ax = (δmax/1.2δavg)²'], rows,
      note: 'SNI 1726:2019 §7.8.4.3: structures with torsional irregularity 1a or 1b amplify the accidental torsion at each level by Ax = (δmax/(1.2·δavg))², 1 ≤ Ax ≤ 3. δ from the selected (static lateral) case; δavg = average of the extreme points. ' +
        'Define › Auto Seismic Loads › "Apply Ax" stores these values in the Quake patterns of that direction, and the next run applies e·Ax.' }; }, { needsR: true, needsCase: true, story: (r, st) => r[0] === st });
  add('Results', 'Frame forces (max |value| per element)', ({ R, r, sd }) => { const f = r && (side(r.forces, sd) || r.forcesEnv); if (!f) return { head: [], rows: [] }; const n = R.nst || 3;
    return { head: ['Frame (tag)', 'Object', 'Type', 'Section', 'L (m)', ...COMP.map(c => `|${c}| max ${/M|T/.test(c) ? '(kNm)' : '(kN)'}`)],
      rows: R.model.frames.map(fr => { const F = f[fr.tag]; if (!F) return null; return [fr.tag, fr.fid || '', fr.kind, fr.sec, fr.L, ...COMP.map((c, k) => +Math.max(...F.slice(k * n, k * n + n).map(Math.abs)).toFixed(3))]; }).filter(Boolean) }; }, { needsR: true, needsCase: true });
  add('Results', 'Damage per member (Park–Ang, energy, residual rotation)', ({ R, r }) => { const d = OS.PostX && OS.PostX.memberDamage ? OS.PostX.memberDamage(R, r) : null;
    if (!d) return { head: [], rows: [], note: 'Needs a nonlinear case (pushover / NLTHA) with plastic hinges.' };
    return { head: ['Object', 'Type', 'Section', 'Story', 'Hinges', 'θp max (rad)', 'Residual θp (rad)', 'Eh (kNm·rad)', 'DI max', 'Damage', 'Hinge level'], idCol: 0,
      rows: d.members.sort((a, b) => b.DI - a.DI).map(o => [o.fid, o.kind, o.sec, o.story, o.n, +o.tmax.toFixed(5), +o.tres.toFixed(5), +o.E.toFixed(3), +o.DI.toFixed(3), OS.PostX.diLevel(o.DI), o.lv]),
      note: 'DI = θp,max/θpu + β·Eh/(My·θpu) per hinge (β = 0.05, θpu = b of the hinge criteria — program values, verify); the member takes its worst hinge. Residual θp = plastic rotation at the last recorded sample.' }; }, { needsR: true, needsCase: true });
  add('Results', 'Damage per story and building (Park–Ang)', ({ R, r }) => { const d = OS.PostX && OS.PostX.memberDamage ? OS.PostX.memberDamage(R, r) : null;
    if (!d) return { head: [], rows: [], note: 'Needs a nonlinear case (pushover / NLTHA) with plastic hinges.' };
    const rows = d.stories.slice().reverse().map(q => [q.story, q.n, +q.E.toFixed(3), +q.DImax.toFixed(3), +q.DIw.toFixed(3), OS.PostX.diLevel(q.DIw), q.resid == null ? '' : +q.resid.toFixed(5)]);
    rows.push(['Building', d.stories.reduce((a, q) => a + q.n, 0), +d.E.toFixed(3), +Math.max(0, ...d.stories.map(q => q.DImax)).toFixed(3), +d.DIg.toFixed(3), OS.PostX.diLevel(d.DIg), r && r.residualDrift ? +Math.max(0, ...Object.values(r.residualDrift).map(Math.abs)).toFixed(5) : '']);
    return { head: ['Story', 'Hinges', 'Eh (kNm·rad)', 'DI max', 'DI energy-weighted', 'Damage', 'Residual drift'], rows,
      note: 'Story / building DI = Σ Ei·DIi / Σ Ei over the hinges (Park, Ang & Wen 1987). Residual drift from the end of a time history (FEMA P-58 uses 0.2 / 0.5 / 1 / 2 % as damage-state medians — verify).' }; }, { needsR: true, needsCase: true });
  add('Results', 'Damage per story over time', ({ R, r }) => { const dm = OS.PostX && OS.PostX.damageMap ? OS.PostX.damageMap(R, r) : null;
    if (!dm) return { head: [], rows: [], note: 'Needs a nonlinear case (pushover / NLTHA) with plastic hinges.' };
    const n = dm.t.length, pick = [...new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(q => Math.round(q / 10 * (n - 1))))];
    return { head: ['Story', 'Hinges', ...pick.map(i => (dm.xLabel.startsWith('Time') ? 't=' : 'u=') + (+dm.t[i]).toFixed(3)), 'Peak θp/θCP', 'Level at end'],
      rows: dm.stories.map((s, k) => [s, dm.count[k], ...pick.map(i => +dm.v[i][k].toFixed(3)), +Math.max(...dm.v.map(a => a[k])).toFixed(3), dm.lv[n - 1][k]]).reverse(),
      note: 'Largest hinge plastic rotation divided by its ASCE 41 CP acceptance (0.03 rad if none — verify), per story, at 11 points of the history. ≥ 1 = a hinge past CP.' }; }, { needsR: true, needsCase: true });
  add('Results', 'Plastic hinges', ({ r }) => { const t = OS.PostX && OS.PostX.tables ? OS.PostX.tables('hinges', r) : null; return t || { head: [], rows: [] }; }, { needsR: true, needsCase: true });
  add('Results', 'Design D/C vs nonlinear performance', ({ R }) => OS.DCPerf ? OS.DCPerf.tableAll(R) : { head: [], rows: [] }, { needsR: true });
  add('Results', 'Strong column – weak beam', ({ key }) => { const rows = OS.PostX && OS.PostX.scwb ? OS.PostX.scwb(key) : [];
    return { head: ['Joint', 'X (m)', 'Y (m)', 'Z (m)', 'Direction', 'n beams', 'n columns', 'ΣMnb (kNm)', 'ΣMnc (kNm)', 'ΣMnc/ΣMnb', 'Check'], rows: rows.map(o => [o.node, o.x, o.y, o.z, o.dir, o.nb, o.nc, o.Mnb, o.Mnc, o.ratio ?? '-', o.ok ? 'OK (≥ 1.2)' : 'NOT OK']),
      note: 'Mn from the fiber interaction diagram (εcu = 0.003) — columns at the axial load of the case, beams at P = 0. ACI 318-19 (SNI 2847:2019) §18.7.3.2: ΣMnc ≥ (6/5)·ΣMnb. Slab contribution not included.' }; }, { needsR: true, needsCase: true });
  const cutTable = (kind, head0) => ({ r, sd }) => { const d = r && r.cuts ? side(r.cuts, sd) : null; if (!d) return { head: [], rows: [], note: 'No ' + kind + ' forces in these results (define them before running: Define › Section Cuts / Pier Labels / Spandrel Labels).' };
    const rows = Object.entries(d).map(([k, v]) => { const p = k.split('|'); const isK = kind === 'section cut'; if (isK ? p.length !== 1 : p.length !== 3) return null; if (!isK) { const want = kind === 'pier' ? /^(Top|Bottom)$/ : /^(Left|Right)$/; if (!want.test(p[2])) return null; }
      return (isK ? [p[0]] : [p[1], p[0], p[2]]).concat(v); }).filter(Boolean);
    return { head: head0.concat(['P (kN)', 'V2 (kN)', 'V3 (kN)', 'T (kNm)', 'M2 (kNm)', 'M3 (kNm)', 'FX (kN)', 'FY (kN)', 'FZ (kN)', 'MX (kNm)', 'MY (kNm)', 'MZ (kNm)']), rows,
      note: kind === 'pier' ? 'Pier local axes: 1 vertical, 2 along the wall length (from the plan extent), 3 = 1×2. P + = tension; moments about the centroid of the cut joints; forces acting on the pier from the part beyond the cut. Time history / pushover: envelope (MAX / MIN over the steps).' :
        kind === 'spandrel' ? 'Spandrel axes: 1 along the spandrel, 2 vertical, 3 = 1×2. P + = tension, V2 = vertical shear, M3 = in-plane moment, at the left / right end.' : 'P + tension normal to the plane; V2, V3 in the plane; moments about the centroid of the cut joints; global FX…MZ. Envelope for nonlinear histories.' }; };
  add('Results', 'Section cut forces', cutTable('section cut', ['Section cut']), { needsR: true, needsCase: true });
  add('Results', 'Pier forces', cutTable('pier', ['Story', 'Pier', 'Location']), { needsR: true, needsCase: true, story: (r, st) => r[0] === st });
  add('Results', 'Spandrel forces', cutTable('spandrel', ['Story', 'Spandrel', 'Location']), { needsR: true, needsCase: true, story: (r, st) => r[0] === st });
  add('Results', 'Pushover capacity curve', ({ r }) => (r && r.curve ? { head: ['Step', 'Roof displacement (m)', 'Base shear (kN)'], rows: r.curve.disp.map((x, i) => [i, x, r.curve.shear[i]]) } : { head: [], rows: [], note: 'Choose a pushover case.' }), { needsR: true, needsCase: true });
  add('Results', 'Time history: peak story response', ({ r }) => (r && r.driftEnv ? { head: ['Story', 'Peak drift', 'Residual drift', 'Peak floor acceleration (g)'], rows: Object.keys(r.driftEnv).reverse().map(k => [k, r.driftEnv[k], (r.residualDrift || {})[k] ?? '', (r.pfa || {})[k] ?? '']) } : { head: [], rows: [], note: 'Choose a time-history case.' }), { needsR: true, needsCase: true, story: (r, st) => r[0] === st });

  // ======================= DESIGN (checks with the chosen combinations) =======================
  add('Design', 'Concrete design: beams (ACI 318-19)', ({ R }) => OS.Design.concreteBeams(R), { needsR: true });
  add('Design', 'Concrete design: columns (ACI 318-19)', ({ R }) => OS.Design.concreteColumns(R), { needsR: true });
  add('Design', 'Steel design: frames (AISC 360-16)', ({ R }) => OS.Design.steelFrames(R), { needsR: true });
  add('Design', 'Steel moment connections (AISC 358-16)', ({ R }) => OS.Design.steelConnections(R), { needsR: true });
  // ======================= CATEGORIES =======================
  const CAT = {
    'Story data': 'System Data', 'Grid lines': 'System Data',
    'Materials (concrete, steel)': 'Property Definitions', 'Hinges, springs, gaps & dampers': 'Property Definitions', 'Frame sections': 'Property Definitions', 'Shell sections (slab / wall)': 'Property Definitions', 'Link / spring properties': 'Property Definitions',
    'Load patterns': 'Load Pattern Definitions', 'Joint loads': 'Load Pattern Definitions', 'Frame distributed loads': 'Load Pattern Definitions', 'Area uniform loads': 'Load Pattern Definitions',
    'Load cases': 'Load Case Definitions', 'Load combinations': 'Load Case Definitions', 'Mass source': 'Load Case Definitions',
    'Joints: coordinates & supports': 'Connectivity Data', 'Frame assignments': 'Connectivity Data', 'Area assignments (slabs / walls)': 'Connectivity Data',
    'Mass summary by story': 'Miscellaneous Data', 'Assembled joint masses': 'Miscellaneous Data', 'Material quantities (take-off)': 'Miscellaneous Data',
    'Analysis summary (cases)': 'Run Information',
    'Joint reactions': 'Joint Output', 'Joint displacements': 'Joint Output',
    'Frame forces (max |value| per element)': 'Element Output', 'Plastic hinges': 'Element Output', 'Strong column – weak beam': 'Element Output', 'Pier forces': 'Element Output', 'Spandrel forces': 'Element Output', 'Section cut forces': 'Structure Output',
    'Group definitions': 'Other Definitions', 'Pier & spandrel labels': 'Other Definitions', 'Section cut definitions': 'Other Definitions',
  };
  Object.assign(CAT, { 'Mass source': 'Other Definitions', 'Mass summary by story': 'Other Definitions', 'Assembled joint masses': 'Other Definitions', 'Frame assignments': 'Frame Assignments', 'Area assignments (slabs / walls)': 'Area Assignments',
    'Material quantities (take-off)': 'Miscellaneous Data', 'Section cut forces': 'Element Output', 'Modal periods & frequencies': 'Modal Information', 'Modal participating mass ratios': 'Modal Information',
    'Base reactions': 'Structure Output', 'Story displacements': 'Joint Output', 'Story drifts': 'Joint Output', 'Drift check: all cases & combinations': 'Joint Output', 'Torsional irregularity (max / average drift)': 'Joint Output',
    'Concrete design: beams (ACI 318-19)': 'Concrete Frame Design Output', 'Concrete design: columns (ACI 318-19)': 'Concrete Frame Design Output', 'Steel design: frames (AISC 360-16)': 'Steel Frame Design Output', 'Steel moment connections (AISC 358-16)': 'Steel Frame Design Output' });
  // order of the categories in the chooser (others follow in order of appearance)
  T.CAT_ORDER = ['System Data', 'Property Definitions', 'Load Pattern Definitions', 'Functions', 'Other Definitions', 'Load Case Definitions', 'Connectivity Data', 'Joint Assignments', 'Frame Assignments', 'Area Assignments', 'Options and Preferences Data', 'Miscellaneous Data',
    'Run Information', 'Joint Output', 'Element Output', 'Modal Information', 'Structure Output', 'Time History Output',
    'Design Definition Data', 'Design Forces', 'Steel Frame Design Output', 'Concrete Frame Design Output'];
  // later modules add tables with their category: T.add(group, category, name, build, options)
  T.add = (group, cat, name, build, opt = {}) => { add(group, name, build, opt); T.list[T.list.length - 1].cat = cat; };
  T.list.forEach(t => { t.cat = CAT[t.name] || (t.group === 'Model' ? 'Miscellaneous Data' : t.group === 'Design' ? (/Steel/.test(t.name) ? 'Steel Frame Design' : 'Concrete Frame Design') : 'Structure Output'); });
  const ID_COL = { 'Joints: coordinates & supports': 0, 'Frame assignments': 0, 'Area assignments (slabs / walls)': 0, 'Joint loads': 0, 'Frame distributed loads': 0, 'Area uniform loads': 0, 'Frame forces (max |value| per element)': 2 };
  const PAT_COL = { 'Load patterns': 0, 'Joint loads': 1, 'Frame distributed loads': 1, 'Area uniform loads': 1 };
  const CASE_COL = { 'Analysis summary (cases)': 0, 'Base reactions': 0, 'Drift check: all cases & combinations': 0 };

  const st = () => (T.st = T.st || { tick: new Set(['Story data', 'Analysis summary (cases)', 'Modal participating mass ratios', 'Base reactions', 'Story drifts']), open: new Set(['Structure Output']), pats: null, cases: null, combos: null, selOnly: false, cur: null, story: '', q: '' });
  const allKeys = (R) => ({ cases: R ? Object.keys(R.cases) : [], combos: R ? Object.keys(R.combos || {}) : [] });

  // rows of one table for the chosen cases / combinations (results) or patterns (model), with the case column in front
  T.compute = (t) => {
    const S = st(), R = A().R, m = M();
    if (t.needsR && !R) return { head: [], rows: [], note: 'No analysis results loaded. Run the analysis (or Analyze › Merge / Open Analysis Results) first.' };
    let o;
    try {
      if (t.needsCase) {
        const K = allKeys(R), keys = (S.cases || K.cases).filter(k => K.cases.includes(k)).concat((S.combos || K.combos).filter(k => K.combos.includes(k)));
        let head = null, rows = [], note = '';
        keys.forEach(key => { const isC = !R.cases[key], r = R.cases[key] || R.combos[key]; const sides = isC ? ['max', 'min'] : [null];
          sides.forEach(sd => { const out = t.build({ m, R, r, key, sd: sd || 'max' }) || {}; if (!out.head || !out.head.length) return; const hh = ['Output case', 'Step'].concat(out.head); if (!head || hh.length > head.length) head = hh; note = note || out.note || '';
            (out.rows || []).forEach(rw => rows.push([key, sd ? sd.toUpperCase() : ''].concat(rw))); }); });
        if (head) rows.forEach(rw => { while (rw.length < head.length) rw.push(''); });
        o = { head: head || [], rows, note, shift: 2 };
      } else {
        o = Object.assign({ shift: 0 }, t.build({ m, R, sd: 'max' }) || { head: [], rows: [] });
        if (CASE_COL[t.name] != null && R) { const K = allKeys(R), keep = new Set((S.cases || K.cases).concat(S.combos || K.combos)); o.rows = (o.rows || []).filter(rw => keep.has(rw[CASE_COL[t.name]])); }
      }
    } catch (e) { return { head: [], rows: [], note: 'Could not build this table: ' + e.message }; }
    let rows = o.rows || [];
    const pc = PAT_COL[t.name] ?? t.patCol, ic = ID_COL[t.name] ?? t.idCol;
    if (pc != null && S.pats) rows = rows.filter(rw => S.pats.includes(rw[pc]));
    if (S.selOnly && ic != null) { const sel = A().sel; rows = rows.filter(rw => sel.has(rw[ic + (o.shift || 0)])); }
    if (S.story && t.story) rows = rows.filter(rw => t.story(rw.slice(o.shift || 0), S.story));
    if (S.q) { const q = S.q.toLowerCase(); rows = rows.filter(rw => rw.some(v => String(v).toLowerCase().includes(q))); }
    return Object.assign({}, o, { rows });
  };

  const pickList = (title, all, cur, onOk) => { // small chooser (patterns / cases / combinations)
    const D = OS.Dlg, set = new Set(cur || all), box = h('div', { style: { maxHeight: '50vh', overflow: 'auto', minWidth: '320px' } });
    const draw = () => { box.innerHTML = ''; all.forEach(k => box.append(h('label', { class: 'ck', style: { display: 'block' } }, h('input', { type: 'checkbox', checked: set.has(k), onchange: e => { e.target.checked ? set.add(k) : set.delete(k); } }), ' ' + k))); };
    draw();
    const host = h('div', { style: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,.25)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center' } });
    const close = () => host.remove();
    host.append(h('div', { style: { background: 'var(--panel, #fff)', border: '1px solid var(--line)', borderRadius: '8px', padding: '12px', boxShadow: '0 10px 30px rgba(0,0,0,.25)' } }, h('h4', { style: { margin: '0 0 6px' } }, title), box,
      h('div', { class: 'btns', style: { marginTop: '8px', display: 'flex', gap: '6px', justifyContent: 'flex-end' } }, btn('All', () => { all.forEach(k => set.add(k)); draw(); }), btn('None', () => { set.clear(); draw(); }), btn('Cancel', close), btn('OK', () => { close(); onOk(all.filter(k => set.has(k))); }, 'pri'))));
    document.body.append(host);
  };

  // ---------- 1. choose the tables (tree), patterns, cases, combinations, options ----------
  T.open = (pre) => {
    const D = OS.Dlg, R = A().R, m = M(), S = st();
    if (pre) { S.tick.add(pre); S.cur = pre; }
    const K = allKeys(R);
    const tree = h('div', { style: { overflow: 'auto', height: '62vh', minWidth: '520px', border: '1px solid var(--line)', padding: '6px 8px', fontSize: '13px' } });
    const right = h('div', { style: { width: '300px', display: 'flex', flexDirection: 'column', gap: '10px' } });
    const groupBox = (g) => { const ts = T.list.filter(t => t.group === g), ord = c => { const i = T.CAT_ORDER.indexOf(c); return i < 0 ? 99 : i; }, cats = [...new Set(ts.map(t => t.cat))].sort((a, b) => ord(a) - ord(b));
      const n = ts.filter(t => S.tick.has(t.name)).length, allOn = n === ts.length;
      const head = h('div', { style: { fontWeight: 700, margin: '4px 0' } }, h('input', { type: 'checkbox', checked: allOn, onchange: e => { ts.forEach(t => e.target.checked ? S.tick.add(t.name) : S.tick.delete(t.name)); draw(); } }),
        ` ${g === 'Model' ? 'MODEL DEFINITION' : g === 'Design' ? 'DESIGN DATA' : 'ANALYSIS RESULTS'}  (${n} of ${ts.length} tables selected)` + (g !== 'Model' && !R ? ' — no results loaded' : ''));
      const body = h('div', { style: { marginLeft: '14px' } });
      cats.forEach(c => { const ct = ts.filter(t => t.cat === c), k = ct.filter(t => S.tick.has(t.name)).length, open = S.open.has(c);
        const cb = h('input', { type: 'checkbox', checked: k === ct.length, onchange: e => { ct.forEach(t => e.target.checked ? S.tick.add(t.name) : S.tick.delete(t.name)); draw(); } }); cb.indeterminate = k > 0 && k < ct.length;
        body.append(h('div', {}, h('span', { style: { cursor: 'pointer', display: 'inline-block', width: '16px', fontFamily: 'monospace' }, onclick: () => { open ? S.open.delete(c) : S.open.add(c); draw(); } }, open ? '⊟' : '⊞'), cb, ' ', h('span', { style: { cursor: 'pointer' }, onclick: () => { open ? S.open.delete(c) : S.open.add(c); draw(); } }, c), k ? h('span', { class: 'small muted' }, `  (${k} of ${ct.length})`) : null));
        if (open) ct.forEach(t => body.append(h('div', { style: { marginLeft: '36px', opacity: t.needsR && !R ? 0.5 : 1 } }, h('label', { class: 'ck' }, h('input', { type: 'checkbox', checked: S.tick.has(t.name), onchange: e => { e.target.checked ? S.tick.add(t.name) : S.tick.delete(t.name); draw(); } }), ' ' + t.name))));
      });
      return h('div', {}, head, body); };
    const draw = () => {
      tree.innerHTML = ''; tree.append(groupBox('Model'), groupBox('Results'), groupBox('Design'));
      right.innerHTML = '';
      const sec = (title, ...kids) => h('fieldset', { style: { border: '1px solid var(--line)', borderRadius: '6px', padding: '6px 10px' } }, h('legend', { class: 'small', style: { color: 'var(--acc, #1c5fd1)' } }, title), ...kids);
      const cnt = (sel, all) => `${sel ? sel.filter(x => all.includes(x)).length : all.length} of ${all.length} selected`;
      right.append(
        sec('Load Patterns (Model Def.)', btn('Select Load Patterns…', () => pickList('Load patterns', m.patterns.map(p => p.name), S.pats, v => { S.pats = v; draw(); })), h('div', { class: 'small' }, cnt(S.pats, m.patterns.map(p => p.name)))),
        sec('Load Cases (Results)', btn('Select Load Cases…', () => pickList('Load cases (results)', K.cases, S.cases, v => { S.cases = v; draw(); })), h('div', { class: 'small' }, R ? cnt(S.cases, K.cases) : 'no results'),
          btn('Select Combos…', () => pickList('Load combinations (results)', K.combos, S.combos, v => { S.combos = v; draw(); })), h('div', { class: 'small' }, R ? cnt(S.combos, K.combos) : '')),
        sec('Options', h('label', { class: 'ck', style: { display: 'block' } }, h('input', { type: 'checkbox', checked: S.selOnly, disabled: !A().sel.size, onchange: e => { S.selOnly = e.target.checked; } }), ' Selection only' + (A().sel.size ? ` (${A().sel.size} objects)` : ' (nothing selected)'))),
        h('div', { class: 'small muted' }, 'Results tables list every chosen case and combination (column Output case; combinations as MAX and MIN). Units: kN, m, t, s; materials MPa.'));
    };
    draw();
    D.open('Choose Tables for Display', h('div', { style: { display: 'flex', gap: '12px' } }, tree, right),
      [btn('Cancel', () => D.close()), btn('OK', () => { const names = T.list.filter(t => S.tick.has(t.name)).map(t => t.name); if (!names.length) return OS.say('Tick at least one table.'); D.close(); T.view(names); }, 'pri')], 'min(1000px,98vw)');
  };

  // ---------- display units (tables and their exports; the model and the analysis stay in kN, m, s) ----------
  T.UNITS = { 'kN, m': [1, 'kN', 1, 'm'], 'kN, mm': [1, 'kN', 1000, 'mm'], 'N, mm': [1000, 'N', 1000, 'mm'], 'kgf, cm': [101.9716, 'kgf', 100, 'cm'], 'tonf, m': [0.1019716, 'tonf', 1, 'm'] };
  T.unit = () => { try { return localStorage.getItem('oss-units') || 'kN, m'; } catch (e) { return 'kN, m'; } };
  T.setUnit = (u) => { try { localStorage.setItem('oss-units', u); } catch (e) { /* ignore */ } };
  T.convert = (o) => {
    const u = T.UNITS[T.unit()]; if (!u || T.unit() === 'kN, m' || !o.head) return o;
    const [F, Fl, L, Ll] = u, map = { 'kNm/rad': [F * L, `${Fl}${Ll}/rad`], 'kNm': [F * L, `${Fl}${Ll}`], 'kN/m³': [F / L ** 3, `${Fl}/${Ll}³`], 'kN/m²': [F / L ** 2, `${Fl}/${Ll}²`], 'kN/m': [F / L, `${Fl}/${Ll}`], 'kN': [F, Fl], 'm⁴': [L ** 4, `${Ll}⁴`], 'm³': [L ** 3, `${Ll}³`], 'm²': [L ** 2, `${Ll}²`], 'm': [L, Ll] };
    const re = /\((kNm\/rad|kNm|kN\/m³|kN\/m²|kN\/m|kN|m⁴|m³|m²|m)([,)\s])/;
    const fac = o.head.map(hd => { const mm = String(hd).match(re); return mm ? map[mm[1]][0] : 1; });
    const head = o.head.map(hd => String(hd).replace(re, (all, k, tail) => '(' + map[k][1] + tail));
    const rows = (o.rows || []).map(rw => rw.map((v, i) => typeof v === 'number' && fac[i] !== 1 ? +(v * fac[i]).toPrecision(6) : v));
    return Object.assign({}, o, { head, rows });
  };
  T.unitsDialog = () => {
    const D = OS.Dlg, o = { u: T.unit() };
    D.open('Display Units', h('div', {}, D.form(o, [['u', 'Force, length', 'select', Object.keys(T.UNITS)]]), h('div', { class: 'small muted' }, 'Used by Show Tables, design tables and their Excel / CSV export, and by the number fields of the Define / Assign / Analyze windows whose unit is in kN or m (shown and typed in the chosen units). The model is stored and OpenSees works in kN, m, s (sections mm, materials MPa) whatever is chosen here.')),
      [btn('Cancel', () => D.close()), btn('OK', () => { T.setUnit(o.u); D.close(); A().toast('Display units: ' + o.u); }, 'pri')]);
  };
  // ---------- 2. show the chosen tables (one at a time, switch with the list), export ----------
  T.view = (names) => {
    const D = OS.Dlg, S = st(), m = M();
    names = names.filter(n => T.list.some(t => t.name === n)); if (!names.length) return T.open();
    if (!names.includes(S.cur)) S.cur = names[0];
    const bar = h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '6px' } }), view = h('div', { style: { overflow: 'auto', height: '60vh', border: '1px solid var(--line)' } }), info = h('div', { class: 'small muted', style: { marginTop: '4px' } });
    const draw = () => {
      const t = T.list.find(x => x.name === S.cur); bar.innerHTML = '';
      const ts = h('select', { style: { minWidth: '320px', fontWeight: 600 }, onchange: e => { S.cur = e.target.value; draw(); } }, ...names.map(n => h('option', { value: n }, `${T.list.find(x => x.name === n).group} › ${n}`))); ts.value = S.cur;
      bar.append(ts);
      if (t.story) { const s = h('select', { onchange: e => { S.story = e.target.value; draw(); } }, h('option', { value: '' }, 'All stories'), ...m.stories.slice().reverse().map(x => h('option', { value: x.name }, x.name))); s.value = S.story; bar.append(h('label', { class: 'small' }, 'Story ', s)); }
      bar.append(h('input', { placeholder: 'filter rows…', value: S.q, style: { width: '150px' }, onchange: e => { S.q = e.target.value; draw(); } }));
      const o = T.convert(T.compute(t)), rows = o.rows || [];
      bar.append(btn('Excel', () => OS.XLSX.save(t.name, [{ name: t.name, rows: [o.head, ...rows] }])), btn('CSV', () => A().download(t.name.replace(/\W+/g, '_') + '.csv', OS.XLSX.csv([o.head, ...rows]), 'text/csv')), btn('Copy', () => OS.Dlg.copyText([o.head, ...rows].map(r => r.join('\t')).join('\n'))));
      view.innerHTML = ''; info.textContent = (o.note ? o.note + ' · ' : '') + `${rows.length} rows · display units ${T.unit()}`;
      if (!rows.length) { view.append(h('div', { class: 'muted', style: { padding: '10px' } }, 'No data for this table with the chosen cases / patterns / options.')); return; }
      const tb = h('table', { class: 't', style: { fontSize: '12px' } }, h('tr', {}, ...o.head.map(x => h('th', { style: { position: 'sticky', top: 0, zIndex: 1 } }, x))));
      rows.slice(0, 3000).forEach(rw => tb.append(h('tr', {}, ...rw.map(v => h('td', { style: /EXCEEDS|NOT OK|soft story|Torsional|FAILED|TOO SMALL|NON-COMPACT|ρ [<>]/.test(String(v)) ? { color: '#c92a2a', fontWeight: 600 } : {} }, typeof v === 'number' ? (Number.isInteger(v) ? String(v) : OS.fmt(v)) : String(v ?? ''))))));
      view.append(tb); if (rows.length > 3000) view.append(h('div', { class: 'small muted' }, `Showing 3000 of ${rows.length} rows — Excel / CSV contain all rows.`));
    };
    draw();
    D._commitOnX = true;
    D.open('Tables', h('div', {}, bar, view, info),
      [btn('◂ Choose tables…', () => { D.close(); T.open(); }), btn('Export all shown tables → Excel (one sheet each)', () => OS.XLSX.save(((m.name || 'model') + '_tables').replace(/\W+/g, '_'), names.map(n => { const o = T.convert(T.compute(T.list.find(x => x.name === n))); return { name: n, rows: [o.head, ...(o.rows || [])] }; }))), btn('Close', () => D.close(), 'pri')], 'min(1400px,98vw)');
  };
})(window);
